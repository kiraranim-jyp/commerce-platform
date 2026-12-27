import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-153 — **국내 사람 판정 «저장 경로» 검증** (비파괴 · DB 쓰기 0)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO 기준선: DB 쓰기 **0** · 분석 실행 **0** · 외부 호출 **0** · migration **0** ·
 *    운영 코드 변경 **0**. ⟹ 저장 동작은 **supabase 를 stub 으로 바꿔** 운영 함수를
 *    «직접» 불러 확인한다(네트워크·DB 에 닿지 않는다).
 *
 * 🔴🔴 **왜 stub 인가** — 이 트랙이 반복해 밟은 함정은 「소스에 그 문자열이 있다」를
 *    「그 동작을 한다」로 읽은 것이다. 특히 WU-131 의 핵심 계약(사람 판단 ↔ 시스템 판정이
 *    서로 덮지 않는다)은 **UPDATE payload 의 칸 목록** 으로만 증명된다 ⟹ 행동으로 잰다.
 *
 * 🔴 운영 실측 분모는 **읽기 전용 덤프** 다(`mmse01-baseline.json` · 운영
 *    `candidate_reviews` 381행 / 122 스냅샷 · 수집 상한 **2026-11-19**).
 *    🔴 그 날짜 이후의 운영 상태는 이 하니스로 **측정할 수 없다**.
 */

type Op = {
  table: string;
  kind: "select" | "insert" | "update";
  cols?: string;
  filters: Array<[string, unknown]>;
  or?: string;
  payload?: unknown;
};

const hoisted = vi.hoisted(() => {
  const state = {
    ops: [] as Op[],
    /** candidate_url → id. 비어 있으면 「기존 행 없음」(INSERT 경로). */
    existing: new Map<string, string>(),
    /** select(*) 결과 — `listSnapshotVerifiedSameKeys` 용. */
    selectRows: [] as Array<Record<string, unknown>>,
    /** INSERT 가 돌려줄 오류(경쟁 삽입 재현용). */
    insertError: null as null | { code: string; message: string },
    /** 경쟁 삽입 재현 — INSERT 실패 «뒤» 조회에서 행이 보인다. */
    appearAfterInsert: null as null | { key: string; id: string },
  };
  return state;
});

vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => ({
    from(table: string) {
      const op: Op = { table, kind: "select", filters: [] };
      hoisted.ops.push(op);
      const chain: Record<string, unknown> = {
        select: (cols?: string) => {
          op.cols = cols;
          return chain;
        },
        insert: (p: unknown) => {
          op.kind = "insert";
          op.payload = p;
          return chain;
        },
        update: (p: unknown) => {
          op.kind = "update";
          op.payload = p;
          return chain;
        },
        eq: (c: string, v: unknown) => {
          op.filters.push([c, v]);
          return chain;
        },
        in: (c: string, v: unknown) => {
          op.filters.push([c, v]);
          return chain;
        },
        or: (s: string) => {
          op.or = s;
          return chain;
        },
        order: () => chain,
        maybeSingle: () => chain,
        then: (resolve: (x: { data: unknown; error: unknown }) => unknown) => {
          /* ── 기존 행 조회(findReviewId) ───────────────────────────────── */
          if (op.kind === "select" && op.cols === "id") {
            const urlFilter = op.filters.find(([c]) => c === "candidate_url");
            const key = String(urlFilter?.[1] ?? "");
            const id = hoisted.existing.get(key);
            return resolve({ data: id ? { id } : null, error: null });
          }
          /* ── 가격 자격 조회(listSnapshotVerifiedSameKeys) ─────────────── */
          if (op.kind === "select") {
            return resolve({ data: hoisted.selectRows, error: null });
          }
          if (op.kind === "insert") {
            if (hoisted.insertError) {
              /** 🔴 경쟁 삽입 재현 — 실패 뒤 조회에서는 행이 «보인다». */
              if (hoisted.appearAfterInsert) {
                hoisted.existing.set(hoisted.appearAfterInsert.key, hoisted.appearAfterInsert.id);
              }
              return resolve({ data: null, error: hoisted.insertError });
            }
            return resolve({ data: { id: "new-row", ...(op.payload as object) }, error: null });
          }
          /* ── UPDATE ──────────────────────────────────────────────────── */
          return resolve({ data: { id: "r1", ...(op.payload as object) }, error: null });
        },
      };
      return chain;
    },
  }),
}));

const {
  HUMAN_VERDICTS,
  isHumanVerdict,
  reviewKey,
  saveHumanVerdict,
  listSnapshotVerifiedSameKeys,
  candidateReviewRowFromDb,
} = await import("../candidate-review");
const { priceTierWithVerifiedSame } = await import("../run-domestic-price-check");
const { toSavedCandidateRows } = await import("../saved-candidate-rows");
const { evaluateCandidateEligibility, isCandidateInMiList } = await import(
  "../../../../pipeline/commerce/candidate-eligibility",
);
const { selectReviewQueue } = await import("../../../../pipeline/commerce/mi-same-candidates");
const { buildProductIdentityDna, backfillCanonicalProduct } = await import("@commerce/shared");

/* ═════════════════════════ 입력 — 전부 실측값이다 ═════════════════════════ */

const DUMP = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures/mmse01-baseline.json"), "utf8"),
) as {
  totals: Array<{ rows: number; snapshots: number; human_labeled: number }>;
  bySnapshot: Array<Record<string, unknown>>;
  rows: Array<Record<string, unknown>>;
};

const RAW = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures/search-provider-05-raw.json"), "utf8"),
) as unknown;

/** 🔴 국내 생산자 둘 — migration 082 가 승인한 그 이름 그대로다. */
const DOMESTIC_SOURCES = new Set(["WEB_SEARCH", "DOMESTIC_LISTING"]);
const domesticRows = DUMP.rows.filter((r) => DOMESTIC_SOURCES.has(String(r.source)));
const krRows = DUMP.rows.filter((r) => r.market === "KR");

const strip = (p: string) =>
  readFileSync(p, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

const LIB = __dirname;
const SRC = {
  route: strip(path.join(LIB, "..", "..", "[snapshotId]", "candidate-reviews", "route.ts")),
  hook: strip(path.join(LIB, "../../../../pipeline/commerce/use-candidate-review.ts")),
  screen: strip(path.join(LIB, "../../../../pipeline/commerce/MarketPriceComparison.tsx")),
  workspace: strip(path.join(LIB, "../../../../pipeline/CommerceWorkspace.tsx")),
  saved: strip(path.join(LIB, "..", "saved-candidate-rows.ts")),
};
const SQL082 = readFileSync(
  path.join(LIB, "../../../../../../../../packages/database/prisma/migrations_manual/082_candidate_reviews_domestic_sources.sql"),
  "utf8",
);

/** 🔵 화면이 실제로 보내는 맥락 여섯 칸(`reviewContextOf` 와 같은 모양). */
const SCREEN_CONTEXT = {
  domain: "www.donokids.com",
  title: "[보보쇼즈] Hug Hairy Monster T-shirt #226AC009",
  market: "KR",
  imageUrl: "https://www.donokids.com/img/1.jpg",
  priceAmount: 44000,
  priceCurrency: "KRW",
};

const SNAP = "snap-153";
const WS = "ws-153";
/** 🔴 실제 국내 후보 URL 이다(덤프 1행). */
const KR_URL = String(krRows[0]!.candidate_url);

beforeEach(() => {
  hoisted.ops = [];
  hoisted.existing = new Map();
  hoisted.selectRows = [];
  hoisted.insertError = null;
  hoisted.appearAfterInsert = null;
});

const lastOp = (kind: Op["kind"]) => [...hoisted.ops].reverse().find((o) => o.kind === kind);

/* ══════════════════ A. 저장 경로 — 운영 함수를 «직접» 부른다 ══════════════════ */

describe("A. 🔴 사람 판정 저장(비파괴 · stub)", () => {
  it("A-1 기존 행이 있으면 **UPDATE** 이고 payload 는 **사람 칸 넷뿐** 이다 — 시스템 판정을 덮지 않는다", async () => {
    hoisted.existing.set(reviewKey(KR_URL), "r1");
    const saved = await saveHumanVerdict({
      snapshotId: SNAP,
      originCode: "B226AC009",
      workspaceId: WS,
      candidateUrl: KR_URL,
      humanVerdict: "SAME",
      humanNote: "품번 표기만 다르다",
      candidate: SCREEN_CONTEXT,
    });
    expect(saved).not.toBeNull();

    const up = lastOp("update");
    expect(up?.table).toBe("candidate_reviews");
    /**
     * 🔴🔴 **정확히 셋** — 하나라도 더 실리면 WU-131 양방향 계약이 깨진다.
     * 🔵 LAST-SEEN-AT-VERDICT-GUARD(#72) — `last_seen_at`(가격 관측 시각)은 판정이 쓰지 않는다(넷 → 셋).
     */
    expect(Object.keys(up?.payload as object).sort()).toEqual([
      "human_note",
      "human_verdict",
      "reviewed_at",
    ]);
    /** 🔴 UPDATE 경로에는 **맥락을 쓰지 않는다** — 기존 행의 운영 산출이 정답이다. */
    for (const col of [
      "system_verdict",
      "match_truth",
      "price_tier",
      "blockers",
      "match_reasons",
      "price_status",
      "sold_out",
      "candidate_title",
      "source",
      "market",
    ]) {
      expect(Object.keys(up?.payload as object)).not.toContain(col);
    }
    /** 🔴 INSERT 가 **돌지 않았다**(행이 둘이 되지 않는다). */
    expect(lastOp("insert")).toBeUndefined();
  });

  it("A-2 기존 행이 없으면 **INSERT** 이고 키는 `reviewKey` 로 접힌다 · `source` 기본값은 SELLER_URL", async () => {
    /**
     * 🔴🔴 **추적 파라미터를 붙여서 부른다.** 1차 단언이 저장된 국내 URL 을 그대로 썼는데
     *    그 값은 **이미 정규화형** 이라(D-1) 정규화를 떼는 변이(M2)가 **통과했다** —
     *    동어반복이었다. 🟢 그래서 「접혀야 하는 입력」으로 바꿨다.
     */
    const RAW_CLICK = KR_URL + "&srsltid=AYCX9v_WU153";
    expect(reviewKey(RAW_CLICK)).not.toBe(RAW_CLICK);
    const saved = await saveHumanVerdict({
      snapshotId: SNAP,
      originCode: "B226AC009",
      workspaceId: WS,
      candidateUrl: RAW_CLICK,
      humanVerdict: "SAME",
      candidate: SCREEN_CONTEXT,
    });
    expect(saved).not.toBeNull();

    const ins = lastOp("insert")!.payload as Record<string, unknown>;
    expect(ins.candidate_url).toBe(reviewKey(RAW_CLICK));
    expect(String(ins.candidate_url)).not.toContain("srsltid");
    expect(ins.snapshot_id).toBe(SNAP);
    expect(ins.workspace_id).toBe(WS);
    expect(ins.origin_code).toBe("B226AC009");
    expect(ins.human_verdict).toBe("SAME");
    /** 🔴 **출처를 위장하지 않는다** — 호출부가 안 주면 기본값이고 국내로 둔갑하지 않는다. */
    expect(ins.source).toBe("SELLER_URL");
  });

  it("A-3 🔴 INSERT 행은 **반쪽이다** — 화면이 보내는 맥락이 여섯 칸뿐이라 복원 재료 넷이 비어 있다", async () => {
    await saveHumanVerdict({
      snapshotId: SNAP,
      originCode: null,
      workspaceId: WS,
      candidateUrl: KR_URL,
      humanVerdict: "SAME",
      candidate: SCREEN_CONTEXT,
    });
    const ins = lastOp("insert")!.payload as Record<string, unknown>;
    /** 🟢 화면이 준 여섯은 실린다. */
    for (const col of [
      "candidate_domain",
      "candidate_title",
      "market",
      "image_url",
    ]) {
      expect(Object.keys(ins)).toContain(col);
    }
    /** 🔵 LAST-SEEN-AT-VERDICT-GUARD v2(#72) — 판정이 만든 새 행은 가격 관측 행이 아니다(가격 칸 0 · 관측 시각 0). */
    for (const col of ["price_amount", "price_currency", "last_seen_at"]) {
      expect(Object.keys(ins)).not.toContain(col);
    }
    /**
     * 🔴🔴 **이 넷은 실리지 않는다** — `reviewContextOf`(MarketPriceComparison)가
     *    보내지 않기 때문이다. migration 081 이 「재진입 복원에 필요하다」고 적은 칸이
     *    그 안에 있다(`price_status` · `match_reasons`) ⟹ 이 경로로 «처음 생긴» 행은
     *    재진입에서 **P2·판정 미상** 으로 떨어진다.
     * 🟢 단 운영에서는 `recordSeenCandidates` 가 먼저 행을 만들어 두므로 보통
     *    A-1(UPDATE) 경로다 — 그 사실은 F-1 이 운영 덤프로 잰다.
     */
    for (const col of ["price_status", "match_reasons", "price_tier", "system_verdict", "match_truth"]) {
      expect(Object.keys(ins)).not.toContain(col);
    }
    /** 🔴 `sold_out` 은 **보낼 칸 자체가 없다**(`CandidateContextInput` 에 없다). */
    expect(Object.keys(ins)).not.toContain("sold_out");
  });

  it("A-4 경쟁 삽입(23505)이면 **다시 찾아 갱신** 한다 — 셀러의 클릭을 잃지 않는다", async () => {
    hoisted.insertError = { code: "23505", message: "duplicate key" };
    hoisted.appearAfterInsert = { key: reviewKey(KR_URL), id: "raced-1" };
    const saved = await saveHumanVerdict({
      snapshotId: SNAP,
      originCode: null,
      workspaceId: WS,
      candidateUrl: KR_URL,
      humanVerdict: "DIFFERENT",
    });
    expect(saved).not.toBeNull();
    const up = lastOp("update")!;
    expect(up.filters).toEqual([["id", "raced-1"]]);
    expect((up.payload as Record<string, unknown>).human_verdict).toBe("DIFFERENT");
  });

  it("A-5 호출부가 국내 출처를 주면 **그대로** 쓴다 — migration 082 가 그 값을 승인했다", async () => {
    await saveHumanVerdict({
      snapshotId: SNAP,
      originCode: null,
      workspaceId: WS,
      candidateUrl: KR_URL,
      humanVerdict: "SAME",
      source: "DOMESTIC_LISTING",
    });
    expect((lastOp("insert")!.payload as Record<string, unknown>).source).toBe("DOMESTIC_LISTING");
    /** 🔴 DB 제약과 **같은 집합** 이어야 한다 — 갈라지면 저장이 23514 로 터진다. */
    expect(SQL082).toContain("'WEB_SEARCH'::text");
    expect(SQL082).toContain("'DOMESTIC_LISTING'::text");
  });
});

/* ══════════════════ B. 화면 → 요청 (CandidateSelect) ══════════════════ */

describe("B. 🔴 화면이 요청을 «구성» 하는가", () => {
  it("B-1 버튼은 후보 URL 과 맥락을 같이 보낸다 — 맥락은 **여섯 칸** 이고 판정 칸은 없다", () => {
    expect(SRC.screen).toContain("api.onReview(row.discoveredUrl, v, { candidate: reviewContextOf(row) })");
    const body = SRC.screen.slice(
      SRC.screen.indexOf("function reviewContextOf"),
      SRC.screen.indexOf("function reviewContextOf") + 400,
    );
    for (const k of ["domain:", "title:", "market:", "imageUrl:", "priceAmount:", "priceCurrency:"]) {
      expect(body).toContain(k);
    }
    /** 🔴 화면이 판정 칸을 **만들어 보내지 않는다**(그 값의 owner 는 운영 산출이다). */
    for (const k of ["systemVerdict", "matchTruth", "priceTier", "blockers", "matchReasons", "priceStatus"]) {
      expect(body).not.toContain(k);
    }
  });

  it("B-2 식별자가 없으면 **저장했다고 말하지 않는다** · 실패하면 **되돌린다**", () => {
    const i = SRC.hook.indexOf("if (!snapshotId) return;");
    const f = SRC.hook.indexOf("method: \"POST\"");
    expect(i).toBeGreaterThan(0);
    /** 🔴 가드가 fetch «앞» 이다 — 뒤면 식별자 없이도 요청이 나간다. */
    expect(i).toBeLessThan(f);
    expect(SRC.hook).toContain("candidateUrl: url");
    expect(SRC.hook).toContain("humanVerdict: verdict");
    expect(SRC.hook).toContain('setSaveState((prev) => ({ ...prev, [url]: "ERROR" }))');
  });

  it("B-3 운영 배선 — 워크스페이스가 식별자를 내려보내고 결론 영역이 그 훅을 **켠 채** 쓴다", () => {
    expect(SRC.workspace).toContain("<MarketPriceComparison");
    expect(SRC.workspace).toContain("snapshotId={snapshotId}");
    /** 🔴 `enabled: false` 로 꺼져 있으면 이력 GET 이 돌지 않아 복원이 죽는다. */
    expect(SRC.screen).toContain("const reviewApi = useCandidateReview(snapshotId);");
    expect(SRC.screen).toContain("<ReviewQueueSection rows={rows} originIdentity={originIdentity} api={reviewApi} />");
  });
});

/* ══════════════════ C. POST 입력 검증 ══════════════════ */

describe("C. 🔴 API 입력 검증", () => {
  it("C-1 네 상태 밖의 값은 애플리케이션이 먼저 막는다", () => {
    expect([...HUMAN_VERDICTS]).toEqual(["SAME", "SIMILAR", "DIFFERENT", "UNDECIDED"]);
    for (const v of HUMAN_VERDICTS) expect(isHumanVerdict(v)).toBe(true);
    for (const v of ["same", "EXACT", "", null, undefined, 1, {}]) expect(isHumanVerdict(v)).toBe(false);
  });

  it("C-2 두 400 게이트가 **저장 호출 앞** 에 있다", () => {
    const g1 = SRC.route.indexOf("candidateUrl이 필요합니다");
    const g2 = SRC.route.indexOf("humanVerdict는");
    const save = SRC.route.indexOf("await saveHumanVerdict(");
    expect(g1).toBeGreaterThan(0);
    expect(g2).toBeGreaterThan(0);
    expect(save).toBeGreaterThan(g2);
    expect(g1).toBeLessThan(g2);
  });
});

/* ══════════════════ D. 키 축 — 복원이 어긋나는 자리 ══════════════════ */

describe("D. 🔴 저장 키와 화면 키", () => {
  it("D-1 운영에 저장된 국내 URL 은 **이미 정규화형** 이다(멱등 41/41)", () => {
    expect(krRows.length).toBe(41);
    const idempotent = krRows.filter((r) => reviewKey(String(r.candidate_url)) === String(r.candidate_url));
    expect(idempotent.length).toBe(41);
  });

  it("D-2 🔴 provider 원시 URL 은 정규화형과 **다르다** — 그 차이가 라이브 화면의 복원 키를 어긋나게 한다", () => {
    const urls = [...JSON.stringify(RAW).matchAll(/https?:\/\/[^"\\ ]+/g)].map((m) => m[0]);
    const uniq = [...new Set(urls)];
    const differs = uniq.filter((u) => reviewKey(u) !== u);
    /**
     * 🔴 분모를 적는다 — provider 원시 산출 **고유 URL** 기준이다.
     * 🔴 「라이브 행이 실제로 어느 꼴을 들고 있는가」는 분석 실행 없이 **측정 불가** 다
     *    ⟹ 이 수는 **어긋날 수 있는 상한** 이고 발생 건수가 아니다.
     */
    expect(uniq.length).toBeGreaterThan(500);
    expect(differs.length).toBeGreaterThan(0);
    /** 🟢 차이의 실체 — 추적 파라미터다(식별 파라미터는 보존된다). */
    const sample = differs.find((u) => u.includes("srsltid"));
    expect(sample).toBeTruthy();
    expect(reviewKey(sample!)).not.toContain("srsltid");
  });

  it("D-3 저장분 경로는 어긋나지 않는다 — 표시 행의 키가 **저장 키 그대로** 다", () => {
    const row = candidateReviewRowFromDb({ ...krRows[0], human_verdict: "SAME" });
    const [out] = toSavedCandidateRows([row]);
    expect(out!.discoveredUrl).toBe(row.candidateUrl);
    expect(reviewKey(out!.discoveredUrl)).toBe(out!.discoveredUrl);
  });
});

/* ══════════════════ E. 사람 판정 → 가격 자격(EXACT) ══════════════════ */

describe("E. 🔴 EXACT 승격 경로", () => {
  it("E-1 자격 집합이 비면 **오늘 동작 그대로** 이고, 들어 있으면 EXACT 다 · **내리지 않는다**", () => {
    expect(priceTierWithVerifiedSame({ url: KR_URL, autoTier: "COMPARISON" })).toBe("COMPARISON");
    expect(
      priceTierWithVerifiedSame({ url: KR_URL, autoTier: "COMPARISON", verifiedSameUrlKeys: [] }),
    ).toBe("COMPARISON");
    expect(
      priceTierWithVerifiedSame({ url: KR_URL, autoTier: "COMPARISON", verifiedSameUrlKeys: [reviewKey(KR_URL)] }),
    ).toBe("EXACT");
    /** 🔴 자격이 없는 후보는 **자동값 그대로** 다(감점 0). */
    expect(
      priceTierWithVerifiedSame({ url: KR_URL, autoTier: "EXACT", verifiedSameUrlKeys: ["https://other/x"] }),
    ).toBe("EXACT");
  });

  it("E-2 원시 URL 을 넘겨도 **같은 정규화기** 로 접혀서 맞는다", () => {
    const raw = `${KR_URL}&srsltid=AYCX9v_TEST`;
    expect(raw).not.toBe(reviewKey(raw));
    expect(
      priceTierWithVerifiedSame({ url: raw, autoTier: "COMPARISON", verifiedSameUrlKeys: [reviewKey(raw)] }),
    ).toBe("EXACT");
  });

  it("E-3 🔴 **재진입 경로는 승격하지 않는다** — tier 는 저장된 값 그대로다(다음 분석까지)", () => {
    const row = candidateReviewRowFromDb({ ...krRows[0], human_verdict: "SAME", price_tier: "COMPARISON" });
    const [out] = toSavedCandidateRows([row]);
    /**
     * 🔴🔴 **cast 하는 이유를 적는다 — 타입에 그 칸이 «없다».** typecheck 가 잡았다:
     *    `SavedCandidateRow`(saved-candidate-rows.ts:31)에 `ceoConfirmedSame` /
     *    `ceoConfirmedDifferent` 선언이 **없는데** 변환기가 그 칸을 **쓴다**.
     *    🟢 응답이 JSON 이라 값은 화면까지 **살아서 간다**(클라이언트 타입
     *    `GeminiTransientRow` 가 그 칸을 안다 · 소비자 `mi-same-candidates.ts:100`).
     * 🔴 그러나 생산자 타입이 모르므로, 누군가 `SavedCandidateRow` 로 타입을 적고
     *    `.map()` 으로 칸을 옮기면 **사람 판정이 조용히 사라진다**(WU-137 의 그 함정).
     *    ⟹ 아래 G-2 가 그 간극을 **사실로 잠근다**(지금은 선언이 없다).
     */
    const restored = out as unknown as { ceoConfirmedSame?: boolean; priceTier: string | null };
    expect(restored.ceoConfirmedSame).toBe(true);
    /** 🔴 그러나 가격 tier 는 **올라가지 않는다** — `priceTierWithVerifiedSame` 이 안 돈다. */
    expect(restored.priceTier).toBe("COMPARISON");
    expect(SRC.saved).not.toContain("priceTierWithVerifiedSame");
  });

  it("E-4 가격 자격 조회는 **snapshot + SAME** 으로만 좁힌다 · 다른 workspace 는 버린다", async () => {
    hoisted.selectRows = [
      { candidate_url: KR_URL, human_verdict: "SAME", workspace_id: WS, snapshot_id: SNAP },
      { candidate_url: "https://a.example/p?srsltid=X", human_verdict: "SAME", workspace_id: null, snapshot_id: SNAP },
      { candidate_url: "https://b.example/p", human_verdict: "SAME", workspace_id: "other-ws", snapshot_id: SNAP },
    ];
    const keys = await listSnapshotVerifiedSameKeys({ snapshotId: SNAP, workspaceId: WS });
    /** 🟢 내 workspace + 운영 공용(null) 둘만. 🔴 키는 정규화형이다. */
    expect(keys).toEqual([reviewKey(KR_URL), "https://a.example/p"]);
    const sel = lastOp("select")!;
    expect(sel.filters).toEqual([
      ["snapshot_id", SNAP],
      ["human_verdict", "SAME"],
    ]);
    /** 🔴 `origin_code` 축을 쓰지 않는다 — 그것이 「URL 전역 SAME」이다(CPO 금지). */
    expect(sel.or).toBeUndefined();
  });
});

/* ══════════════════ F. 운영 실측 — 덤프(읽기 전용) ══════════════════ */

describe("F. 🔴 운영 실측(2026-11-19 상한)", () => {
  it("F-1 국내 후보 행은 **존재하고 복원 재료도 전부 있다** — migration 082 가 적용돼 있다", () => {
    expect(domesticRows.length).toBe(88);
    const have = (k: string) => domesticRows.filter((r) => r[k] != null).length;
    expect(have("candidate_title")).toBe(88);
    expect(have("candidate_domain")).toBe(88);
    expect(have("system_verdict")).toBe(88);
    expect(have("price_tier")).toBe(88);
    expect(have("price_status")).toBe(88);
    expect(domesticRows.filter((r) => Array.isArray(r.match_reasons) && r.match_reasons.length > 0).length).toBe(88);
  });

  it("F-2 🔴🔴 그런데 **사람 판정이 국내 후보에 저장된 적이 없다** — 0/88 · 0/41", () => {
    expect(domesticRows.filter((r) => r.human_verdict != null).length).toBe(0);
    expect(krRows.filter((r) => r.human_verdict != null).length).toBe(0);
  });

  it("F-3 판정 39건의 출처·시장 — **KR 은 0** 이다", () => {
    const labeled = DUMP.rows.filter((r) => r.human_verdict != null);
    expect(labeled.length).toBe(39);
    const bySource: Record<string, number> = {};
    const byMarket: Record<string, number> = {};
    for (const r of labeled) {
      bySource[String(r.source)] = (bySource[String(r.source)] ?? 0) + 1;
      byMarket[String(r.market)] = (byMarket[String(r.market)] ?? 0) + 1;
    }
    expect(bySource).toEqual({ OVERSEAS_AUTO: 17, SELLER_URL: 5, GT_IMPORT: 17 });
    expect(byMarket).toEqual({ OVERSEAS: 17, null: 22 });
    expect(byMarket.KR).toBeUndefined();
  });

  it("F-4 🔴 분모의 시한을 적는다 — 이 덤프는 **2026-11-19** 까지다", () => {
    const stamps = DUMP.rows.map((r) => String(r.last_seen_at)).filter(Boolean).sort();
    expect(stamps[0]!.slice(0, 10)).toBe("2026-10-20");
    expect(stamps[stamps.length - 1]!.slice(0, 10)).toBe("2026-11-19");
    expect(DUMP.totals[0]!.rows).toBe(381);
    expect(DUMP.totals[0]!.human_labeled).toBe(39);
  });
});

/* ══════════════════ G. 구조적 위험 — 원상품 해석 ══════════════════ */

describe("G. 🔵 원상품 해석이 던져도 저장·복원이 산다(WU-154 에서 막았다)", () => {
  it("G-1 `color` 칸이 없는 레거시 스냅샷에서 `buildProductIdentityDna` 가 **던진다** · 🔵 라우트가 그것을 감싼다(WU-154)", () => {
    const legacy = backfillCanonicalProduct({
      sourceUrl: "https://x.example/p",
      title: { value: "t", source: "ORIGINAL" },
      brand: { value: "b", source: "ORIGINAL" },
      price: { value: { amount: 1, currency: "KRW" }, source: "ORIGINAL" },
      description: { value: "", source: "ORIGINAL" },
    } as never);
    expect(() => buildProductIdentityDna(legacy)).toThrow();
    /**
     * 🔵🔵 **[WU-154 에서 갱신됨 — 이 단언은 «뒤집혔고» 그것이 수정의 증거다]**
     *
     * 🔴 WU-153 은 여기서 「`resolveOrigin` 이 그 호출을 **감싸지 않는다**」를 사실로
     *    잠갔다 ⟹ 그런 스냅샷에서 GET/POST 가 500 이 되어 **저장과 복원이 동시에
     *    죽었다**. 🟢 CPO 가 ③ 을 좁은 범위로 승인해 WU-154 가 그 자리를 막았다.
     * 🔴 **owner 는 그대로** 다 — 위 `toThrow()` 가 여전히 참이다(식별 정책 변경 0).
     * 🟢 행동 증거는 운영 route 를 직접 부르는 `wu154-resolve-origin-defense.test.ts` 다
     *    (여기는 **배선** 만 본다 — 소스 앵커는 행동을 증명하지 못한다 · WU-110 교훈).
     */
    const fn = SRC.route.slice(
      SRC.route.indexOf("async function resolveOrigin"),
      SRC.route.indexOf("export async function GET"),
    );
    expect(fn).toContain("buildProductIdentityDna(product)");
    /** 🟢 감싼다. */
    expect(fn).toContain("try {");
    /** 🔴 **조용히 삼키지 않는다** — 스냅샷 id 와 사유를 남긴다. */
    expect(fn).toContain("console.warn(");
    expect(fn).toContain("원상품 품번 해석 실패");
    /** 🔴 **「모른다」로 두고 다른 원상품으로 대체하지 않는다**(DB `sku` 폴백 금지). */
    expect(fn).toContain("return { originCode: null };");
    expect(fn).not.toContain("sku");
    /** 🔴 스냅샷 없음은 **여전히 404 축** 이다(방어로 뭉개지 않는다). */
    expect(fn).toContain("if (!snapshot) return null;");
  });
});

describe("G-2. 🔵 생산자 타입이 사람 판정 칸을 «안다»(MI-CODE-04 에서 뒤집힘)", () => {
  it("G-2 `SavedCandidateRow` 선언에 `ceoConfirmed*` 가 있다 — 값은 변환기 그대로", () => {
    const decl = SRC.saved.slice(
      SRC.saved.indexOf("export interface SavedCandidateRow"),
      SRC.saved.indexOf("export type SavedCandidateSource"),
    );
    /** 🔴 변환기는 **쓴다**. */
    expect(SRC.saved).toContain("ceoConfirmedSame: r.humanVerdict === \"SAME\"");
    /** 🔵 MI-CODE-04 — **뒤집혔다**(예고대로): 집계가 그 칸을 읽게 되어 선언을 더했다. 값은 변환기 그대로다. */
    expect(decl).toContain("ceoConfirmedSame?: boolean;");
    expect(decl).toContain("ceoConfirmedDifferent?: boolean;");
    /** 🟢 소비자는 클라이언트 타입으로 읽는다 — 그 쪽에는 칸이 있다. */
    const client = strip(path.join(LIB, "../../../../pipeline/commerce/mi-same-candidates.ts"));
    expect(client).toContain("row.ceoConfirmedSame === true");
  });
});

/* ════════ H. 🔴🔴 검토 대기 — **화면이 실제로 쓰는 원상품 축으로 다시 센다** ════════ */

/**
 * 🔴🔴🔴 **WU-152 의 축이 운영 화면의 축과 달랐다. 그래서 숫자가 바뀐다.**
 * ```
 * 저장·이력 축   candidate-reviews/route.ts `resolveOrigin`
 *                → buildProductIdentityDna(product).brandModelCode
 *                  (resolveBrandModelCode: 설명 라벨 → 제목 → URL slug)
 * 화면 자격 축   CommerceWorkspace `originIdentity.modelCode = product.sku?.value`
 *                → MarketPriceComparison `originForEligibility.modelCode`
 *                → selectReviewQueue → evaluateCandidateEligibility(originModelCode)
 * ```
 * 🔴 `sku` 가 비어 있으면 화면 축은 **null** 이고, 그때 `CODE_LINK` 게이트가 발화하지
 *    않는다 — **후보 제목에 원상품 품번이 그대로 적혀 있어도** 그렇다.
 * 🔴 **CTO 가 고치지 않았다** — 선택기에 넘기는 칸을 바꾸는 것은 자격 산출을 바꾸므로
 *    CPO 결정 사안이다(§5 「판정 정책 변경 금지」와 인접하다).
 */
const screenOrigin = (s: Record<string, unknown>) => ({
  brand: (s.origin_brand as string) ?? null,
  modelCode: (s.origin_sku as string) ?? null,
  title: (s.origin_title as string) ?? null,
});

describe("H. 🔴 화면 축으로 다시 센 검토 대기", () => {
  const bySnap = new Map(DUMP.bySnapshot.map((x) => [x.snapshot_id as string, x]));

  it("H-1 🔴 화면 축에서는 **41/41 이 아니다** — ELIGIBLE 40 · EXCLUDED 1", () => {
    const tally: Record<string, number> = {};
    const why: Record<string, number> = {};
    for (const r of krRows) {
      const snap = bySnap.get(r.snapshot_id as string);
      if (!snap) continue;
      const o = screenOrigin(snap);
      const e = evaluateCandidateEligibility({
        originBrand: o.brand,
        originModelCode: o.modelCode,
        originTitle: o.title,
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: (r.candidate_title as string) ?? null,
        candidateUrl: (r.candidate_url as string) ?? null,
        candidateDescription: null,
        conflicts: (r.blockers as string[]) ?? null,
      });
      tally[e.eligibility] = (tally[e.eligibility] ?? 0) + 1;
      why[e.reasons.join("+")] = (why[e.reasons.join("+")] ?? 0) + 1;
    }
    /**
     * 🔴🔴 WU-152 는 **dna 축** 으로 `{ELIGIBLE: 41}` 을 적었다. 🔴 두 숫자를
     *    **합쳐 적지 않는다** — 축이 다르면 분모가 다르다. 운영 화면의 값은 이쪽이다.
     */
    expect(tally).toEqual({ ELIGIBLE: 40, EXCLUDED: 1 });
    expect(why).toEqual({
      NAME_LINK: 35,
      "CODE_LINK+NAME_LINK": 5,
      /** 🔴 **브랜드만 맞는 것으로 읽힌다** — 제목에 품번이 있는데도 그렇다(H-3). */
      "BRAND_ONLY_NO_IDENTITY+BRAND_LINK": 1,
    });
  });

  it("H-2 🔴 그래서 검토 대기가 **40 이 아니라 39** 다", () => {
    const bySnapRows = new Map<string, Array<Record<string, unknown>>>();
    for (const r of DUMP.rows) {
      const k = r.snapshot_id as string;
      if (!bySnapRows.has(k)) bySnapRows.set(k, []);
      bySnapRows.get(k)!.push(r);
    }
    let screenAxis = 0;
    let noOrigin = 0;
    let snapshots = 0;
    for (const [sid, rows] of bySnapRows) {
      const snap = bySnap.get(sid);
      if (!snap || !rows.some((r) => r.market === "KR")) continue;
      snapshots++;
      const restored = toSavedCandidateRows(rows.map((r) => candidateReviewRowFromDb(r))) as never[];
      screenAxis += selectReviewQueue(restored, "KR", screenOrigin(snap)).length;
      noOrigin += selectReviewQueue(restored, "KR").length;
    }
    expect(snapshots).toBe(35);
    /**
     * 🔵 WEAK-EVIDENCE-KEEP(CPO 2026-12-27 · D ④) — **방향 전환: 39 → 40.**
     *    자격 «술어» 는 그 1건을 여전히 EXCLUDED 로 본다(H-1 불변). 그런데 그 후보는 한글 제목에
     *    원상품 품번이 그대로 있다(H-3) — 술어가 판단하지 못한 국내 행이라 이제 검토 대기에 남는다.
     */
    expect(screenAxis).toBe(40);
    /** 🟢 자격 인자를 아예 안 넘기면 40 이다 ⟹ 그 1건의 owner 는 **자격 입력** 이다. */
    expect(noOrigin).toBe(40);
  });

  it("H-3 🔴 빠진 그 후보의 제목에는 원상품 품번이 **그대로 있다**", () => {
    const victim = krRows.find((r) =>
      String(r.candidate_title ?? "").includes("미니부띠끄"),
    );
    expect(victim).toBeTruthy();
    const snap = bySnap.get(victim!.snapshot_id as string)!;
    /** 🔴 화면이 읽는 칸은 **비어 있다**. */
    expect(String(snap.origin_sku ?? "")).toBe("");
    /** 🟢 그런데 운영 Identity owner 는 같은 스냅샷에서 품번을 찾는다. */
    const dna = buildProductIdentityDna(
      backfillCanonicalProduct({
        title: { value: snap.origin_title as string },
        brand: { value: snap.origin_brand as string },
        color: { value: "" },
        description: { value: (snap.origin_desc as string) ?? "" },
        sku: { value: "" },
        price: { value: { amount: 1, currency: "KRW" } },
        images: [],
        sourceUrl: (snap.source_url as string) ?? "",
      } as never),
    );
    expect(dna.brandModelCode?.toUpperCase()).toBe("B226AC009");
    /** 🔴🔴 그리고 **후보 제목에도 그 품번이 있다** — 사람이 보면 바로 아는 근거다. */
    expect(String(victim!.candidate_title)).toContain("B226AC009");
  });

  it("H-4 🔴 분모를 적는다 — `origin_sku` 가 비어 있는 스냅샷이 **122 중 79** 다", () => {
    const emptySku = DUMP.bySnapshot.filter((x) => String(x.origin_sku ?? "").trim() === "");
    expect(DUMP.bySnapshot.length).toBe(122);
    expect(emptySku.length).toBe(79);
    const krSnapIds = new Set(krRows.map((r) => r.snapshot_id as string));
    const krSnaps = DUMP.bySnapshot.filter((x) => krSnapIds.has(x.snapshot_id as string));
    expect(krSnaps.length).toBe(35);
    expect(krSnaps.filter((x) => String(x.origin_sku ?? "").trim() === "").length).toBe(9);
    /**
     * 🔴 **그러나 현재 피해는 1건이다** — 그 9개 스냅샷의 KR 행 10건 중 9건은
     *    `NAME_LINK`(영문 상품명)로 통과한다. 🔴 「64.8% 가 막힌다」로 적지 않는다.
     */
    const emptyIds = new Set(emptySku.map((x) => x.snapshot_id as string));
    expect(krRows.filter((r) => emptyIds.has(r.snapshot_id as string)).length).toBe(10);
  });
});
