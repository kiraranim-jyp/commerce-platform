import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-154 STEP 4 — **`resolveOrigin` 방어** (운영 route 를 «직접» 부른다)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 DB 0 · 네트워크 0 · 분석 실행 0 · migration 0. 인증·스냅샷·데이터 계층만 stub 이고
 *    **route 핸들러와 `resolveOrigin` 은 운영 코드 그대로** 다.
 *
 * 🔴🔴 **왜 route 를 부르는가** — 이 결함의 본질은 「한 함수가 던지면 **GET 과 POST 가
 *    같이** 죽는다」다. 함수를 따로 부르면 그 «동시성» 을 증명하지 못한다.
 *
 * 🔴 재현 근거는 추정이 아니다 — IPES-D §2 실측(2026-11-06): 운영 스냅샷 **619건 중
 *    `modelName` 키가 아예 없는 것 44건** 에서 `buildProductIdentityDna` 가 TypeError 로
 *    던졌다. 🟢 그 칸은 고쳐졌고 🔴 `brand`·`color`·`title`·`price` 는 **남아 있다**.
 */

const hoisted = vi.hoisted(() => ({
  snapshot: null as unknown,
  listCalls: [] as Array<Record<string, unknown>>,
  saveCalls: [] as Array<Record<string, unknown>>,
  warns: [] as string[],
}));

vi.mock("@/lib/auth/require-user", () => ({
  requireUser: async () => ({ ok: true, user: { userId: "u1", email: "a@b.c", workspaceId: "w1" } }),
}));

vi.mock("../../../snapshots/_lib/snapshot", () => ({
  getSnapshot: async () => hoisted.snapshot,
}));

vi.mock("../candidate-review", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../candidate-review")>();
  return {
    ...actual,
    listCandidateReviews: async (input: Record<string, unknown>) => {
      hoisted.listCalls.push(input);
      return [];
    },
    saveHumanVerdict: async (input: Record<string, unknown>) => {
      hoisted.saveCalls.push(input);
      return { candidateUrl: String(input.candidateUrl), humanVerdict: input.humanVerdict };
    },
  };
});

const { GET, POST } = await import("../../[snapshotId]/candidate-reviews/route");
const { candidateReviewRowFromDb } = await import("../candidate-review");
const { toSavedCandidateRows } = await import("../saved-candidate-rows");
const { selectReviewQueue } = await import("../../../../pipeline/commerce/mi-same-candidates");

/* ═══════════════════════ 입력 — 실제 운영 값으로 만든다 ═══════════════════════ */

const field = <T,>(value: T) => ({ value, source: "ORIGINAL" as const, confidence: 0.9 });

/** 🟢 실제 원상품 — 제목에 품번이 있다(운영 덤프의 그 상품). */
const healthy = (): Record<string, unknown> => ({
  sourceUrl: "https://www.bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt",
  title: field("Hug Hairy Monster T-Shirt B226AC009"),
  brand: field("Bobo Choses"),
  color: field("heather grey"),
  description: field(""),
  price: field({ amount: 44000, currency: "KRW" }),
  /** 🔴 **DB `sku` 칸에 «다른» 값을 둔다** — 폴백 금지(G-8)를 재려면 달라야 한다. */
  sku: field("SHOP-SKU-0001"),
  images: [],
});

/** 🔴 레거시 — `backfillCanonicalProduct` 가 **메우지 않는** 칸을 뺀다. */
const legacyMissing = (key: "color" | "brand" | "title" | "price"): Record<string, unknown> => {
  const p = healthy();
  delete p[key];
  return p;
};

const snapOf = (product: Record<string, unknown>) => ({
  id: "snap-154",
  workspace: { canonicalProduct: product as unknown as CanonicalProduct },
});

const params = Promise.resolve({ snapshotId: "snap-154" });
const postBody = (body: unknown) =>
  new Request("http://localhost/api/price-history/snap-154/candidate-reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const KR_URL = "https://www.donokids.com/shop/shopdetail.html?branduid=3362785";

beforeEach(() => {
  hoisted.snapshot = snapOf(healthy());
  hoisted.listCalls = [];
  hoisted.saveCalls = [];
  hoisted.warns = [];
  vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
    hoisted.warns.push(args.map((a) => String(a)).join(" "));
  });
});

/* ══════════════════ A. 정상 입력 — 동작이 바뀌지 않는다 ══════════════════ */

describe("A. 🟢 정상 입력은 한 글자도 바뀌지 않는다", () => {
  it("A-1 GET 200 · 품번은 **대문자 운영 값** 이고 조회에 그대로 넘어간다", async () => {
    const res = await GET(new Request("http://localhost/x"), { params });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; originCode: string | null };
    expect(json.ok).toBe(true);
    /** 🟢 운영 owner 가 **제목에서** 찾은 품번이다(DB `sku` 가 아니다). */
    expect(json.originCode).toBe("B226AC009");
    expect(hoisted.listCalls).toHaveLength(1);
    expect(hoisted.listCalls[0]!.originCode).toBe("B226AC009");
    expect(hoisted.warns).toHaveLength(0);
  });

  it("A-2 POST 는 **같은 품번** 으로 저장한다", async () => {
    const res = await POST(postBody({ candidateUrl: KR_URL, humanVerdict: "SAME" }), { params });
    expect(res.status).toBe(200);
    expect(hoisted.saveCalls).toHaveLength(1);
    expect(hoisted.saveCalls[0]!.originCode).toBe("B226AC009");
    expect(hoisted.saveCalls[0]!.humanVerdict).toBe("SAME");
    expect(hoisted.warns).toHaveLength(0);
  });

  it("A-3 스냅샷이 없으면 **그대로 404** 이고 데이터 계층을 부르지 않는다", async () => {
    hoisted.snapshot = null;
    const g = await GET(new Request("http://localhost/x"), { params });
    expect(g.status).toBe(404);
    const p = await POST(postBody({ candidateUrl: KR_URL, humanVerdict: "SAME" }), { params });
    expect(p.status).toBe(404);
    expect(hoisted.listCalls).toHaveLength(0);
    expect(hoisted.saveCalls).toHaveLength(0);
    /** 🔴 「스냅샷 없음」은 **오류가 아니다** — 경고를 남기지 않는다. */
    expect(hoisted.warns).toHaveLength(0);
  });
});

/* ══════════════════ B. 레거시 입력 — 저장과 복원이 «둘 다» 산다 ══════════════════ */

describe("B. 🔴 칸이 없는 스냅샷에서 두 경로가 모두 살아야 한다", () => {
  /** 🔴 네 칸 전부를 돈다 — 하나만 재면 「그 칸만 막았다」가 된다. */
  for (const key of ["color", "brand", "title", "price"] as const) {
    it(`B-1 \`${key}\` 가 없어도 **GET 200** 이고 품번은 「모른다」(null) 다`, async () => {
      hoisted.snapshot = snapOf(legacyMissing(key));
      const res = await GET(new Request("http://localhost/x"), { params });
      /** 🔴🔴 방어 «전» 에는 이 자리가 **500**(unhandled TypeError)이었다. */
      expect(res.status).toBe(200);
      const json = (await res.json()) as { ok: boolean; originCode: string | null };
      expect(json.ok).toBe(true);
      expect(json.originCode).toBeNull();
      /** 🔴 조회는 **snapshot 축만** 쓴다 — 그 대가를 숨기지 않는다. */
      expect(hoisted.listCalls[0]!.originCode).toBeNull();
    });

    it(`B-2 \`${key}\` 가 없어도 **판정 저장이 된다**(origin_code 는 null)`, async () => {
      hoisted.snapshot = snapOf(legacyMissing(key));
      const res = await POST(postBody({ candidateUrl: KR_URL, humanVerdict: "SAME" }), { params });
      expect(res.status).toBe(200);
      expect((await res.json()) as { ok: boolean }).toMatchObject({ ok: true });
      expect(hoisted.saveCalls).toHaveLength(1);
      expect(hoisted.saveCalls[0]!.originCode).toBeNull();
      expect(hoisted.saveCalls[0]!.candidateUrl).toBe(KR_URL);
    });
  }

  it("B-3 🔴 오류를 **조용히 삼키지 않는다** — 스냅샷 id 와 사유를 로그에 남긴다", async () => {
    hoisted.snapshot = snapOf(legacyMissing("color"));
    await GET(new Request("http://localhost/x"), { params });
    expect(hoisted.warns).toHaveLength(1);
    expect(hoisted.warns[0]).toContain("snapshot=snap-154");
    expect(hoisted.warns[0]).toContain("원상품 품번 해석 실패");
    /** 🔴 원인 메시지를 지우지 않는다(무엇이 없었는지 로그에서 가려야 한다). */
    expect(hoisted.warns[0]!.length).toBeGreaterThan("원상품 품번 해석 실패".length + 20);
  });

  it("B-4 🔴🔴 **다른 원상품으로 대체하지 않는다** — DB `sku` 가 있어도 폴백하지 않는다", async () => {
    const p = legacyMissing("color");
    /** 🔴 `sku` 는 **있다**(값 `SHOP-SKU-0001`). 그걸 품번으로 끌어오면 거짓이 된다. */
    expect(p.sku).toBeTruthy();
    hoisted.snapshot = snapOf(p);
    const res = await GET(new Request("http://localhost/x"), { params });
    const json = (await res.json()) as { originCode: string | null };
    expect(json.originCode).toBeNull();
    expect(json.originCode).not.toBe("SHOP-SKU-0001");
  });
});

/* ══════════════════ C. 입력 검증은 그대로다 ══════════════════ */

describe("C. 🔴 400 게이트 불변", () => {
  it("C-1 레거시 스냅샷에서도 잘못된 입력은 **여전히 400** 이고 저장을 부르지 않는다", async () => {
    hoisted.snapshot = snapOf(legacyMissing("color"));
    const a = await POST(postBody({ humanVerdict: "SAME" }), { params });
    expect(a.status).toBe(400);
    const b = await POST(postBody({ candidateUrl: KR_URL, humanVerdict: "EXACT" }), { params });
    expect(b.status).toBe(400);
    expect(hoisted.saveCalls).toHaveLength(0);
    /** 🔴 그 둘은 `resolveOrigin` **앞** 에서 끊기므로 경고도 남지 않는다. */
    expect(hoisted.warns).toHaveLength(0);
  });
});

/* ════════ D. 🔵 STEP 1 — **CEO 테스트 대상 1건을 특정하고 잠근다** ════════ */

/**
 * 🔴 CPO 승인 범위는 **운영 DB 에 판정 1건** 이다. 그 1건을 CTO 가 «말로» 지정하면
 *    다음 사람이 어느 행이었는지 확인할 수 없다 ⟹ **계약으로 고정** 한다.
 * 🔴 분모: 읽기 전용 덤프(2026-11-19 상한). 🔴 그 뒤 운영이 바뀌었으면 이 단언이
 *    FAIL 하고 **그것이 「지시서가 낡았다」는 신호** 다.
 */
describe("D. 🔵 CEO 테스트 대상(1건)", () => {
  const DUMP = JSON.parse(
    readFileSync(path.join(__dirname, "fixtures/mmse01-baseline.json"), "utf8"),
  ) as { bySnapshot: Array<Record<string, unknown>>; rows: Array<Record<string, unknown>> };
  const TARGET_SNAPSHOT = "4b55fdf3-68e1-4ced-b0b9-edcfeb25bf66";
  const TARGET_URL =
    "https://www.donokids.com/shop/shopdetail.html?branduid=3362785&type=x&current_category=058";

  it("D-1 대상 행의 사실을 고정한다 — KR · 미판정 · 가격 확인됨", () => {
    const rows = DUMP.rows.filter((r) => r.snapshot_id === TARGET_SNAPSHOT);
    const target = rows.find((r) => r.candidate_url === TARGET_URL);
    expect(target).toBeTruthy();
    expect(target!.market).toBe("KR");
    /** 🔴 **기존 판정이 없다** — 있으면 이 테스트는 「새 저장」을 증명하지 못한다. */
    expect(target!.human_verdict).toBeNull();
    expect(target!.candidate_domain).toBe("donokids.com");
    /** 🔴 numeric 칸은 **문자열로 온다** — 그래서 변환기를 거쳐 읽는다(리포가 적어 둔 함정). */
    expect(target!.price_amount).toBe("88000");
    expect(candidateReviewRowFromDb(target!).priceAmount).toBe(88000);
    expect(target!.price_currency).toBe("KRW");
    expect(target!.price_status).toBe("VERIFIED_CURRENT");
    expect(target!.system_verdict).toBe("PRESUMED_SAME");
    expect(target!.match_truth).toBe("TEXT_CONFIRMED");
    expect(target!.price_tier).toBe("COMPARISON");
    expect(target!.blockers).toEqual(["BRAND_UNCONFIRMED"]);
    expect(target!.source).toBe("DOMESTIC_LISTING");
    /** 🔵 ①(표기 차이)의 그 후보다 — 제목에 생략형 품번이 있다. */
    expect(String(target!.candidate_title)).toContain("#226AC009");

    const snap = DUMP.bySnapshot.find((x) => x.snapshot_id === TARGET_SNAPSHOT)!;
    expect(snap.origin_brand).toBe("Bobo Choses");
    /** 🟢 화면 자격 축(`sku`)이 **채워져 있다** ⟹ WU-153 F1 과 섞이지 않는다. */
    expect(snap.origin_sku).toBe("B226AC009");
  });

  it("D-2 그 행은 **화면 축 검토 대기에 실제로 선다**(운영 선택기)", () => {
    const rows = DUMP.rows.filter((r) => r.snapshot_id === TARGET_SNAPSHOT);
    const snap = DUMP.bySnapshot.find((x) => x.snapshot_id === TARGET_SNAPSHOT)!;
    const restored = toSavedCandidateRows(rows.map((r) => candidateReviewRowFromDb(r))) as never[];
    const queue = selectReviewQueue(restored, "KR", {
      brand: snap.origin_brand as string,
      /** 🔴 화면이 넘기는 칸은 `sku` 다(WU-153 §2) — dna 축을 쓰지 않는다. */
      modelCode: snap.origin_sku as string,
      title: snap.origin_title as string,
    });
    expect(queue.length).toBeGreaterThan(0);
    expect(queue.map((e) => (e as { row: { discoveredUrl: string } }).row.discoveredUrl)).toContain(
      TARGET_URL,
    );
  });

  it("D-3 🔴 `?resume=` 만으로는 **분석이 돌지 않는다** — 두 `/check` 호출이 모두 게이트 뒤다", () => {
    const page = readFileSync(path.join(__dirname, "../../../../pipeline/page.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const calls = [...page.matchAll(/fetch\("\/api\/price-history\/check"/g)];
    /** 🔴 호출이 **둘** 이다 — 늘어나면 이 단언이 FAIL 하고 다시 봐야 한다. */
    expect(calls).toHaveLength(2);
    /** ⒜ 북마크릿 핸드오프 — `candidateUrls` 가 있을 때만. */
    expect(page).toContain("if (suppliedUrls.length > 0) {");
    /** ⒝ 최초 스냅샷 1회차 — `isFirstInsert` 블록 안이다. */
    expect(page).toContain("isFirstInsert");
    /** 🟢 그리고 복원은 GET 이 한다 — 분석 없이 후보가 선다. */
    const getRoute = readFileSync(
      path.join(__dirname, "../../[snapshotId]/route.ts"),
      "utf8",
    );
    expect(getRoute).toContain("restoreSavedCandidates: true");
  });
});
