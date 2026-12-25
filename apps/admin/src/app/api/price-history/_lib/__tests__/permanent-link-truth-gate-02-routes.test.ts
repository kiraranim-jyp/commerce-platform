import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";
import type { ComparisonCandidate, ComparisonQuery } from "@commerce/crawler";

/**
 * 🔵 PERMANENT-LINK-TRUTH-GATE-02(CPO 지시 2026-12-25) — PR #68 관문을 «라우트 핸들러» 에서 검증한다.
 *
 * PR #68 의 테스트는 runner(`runDomesticPriceCheck`)를 직접 불렀다. 여기서는 운영이 실제로 받는
 * 두 생성 경로의 `POST` 핸들러를 그대로 부른다:
 *   ① POST /api/price-history/check          — `check/route.ts` → runner
 *   ② POST /api/snapshots (새 분석, id 없음)  — `snapshots/route.ts` → after() →
 *      `runDomesticPriceCheckForNewSnapshot` → runner
 *
 * 🟢 가짜로 둔 것: 로그인 · DB 읽기/쓰기(스냅샷·링크·관측·리뷰·알림) · 검색 «응답» · 국내 상세 품번 «응답».
 *    🔴 점수·판정·최종 matchTruth·관문·저장 «호출» 은 운영 함수 그대로다.
 * 🔴 네트워크는 전부 막는다(`fetch` 가 즉시 실패) — 외부 호출·운영 DB 접근이 0 이다.
 */

const WORKSPACE_ID = "11111111-1111-1111-1111-111111111111";
const SNAPSHOT_ID = "0767b19b-0000-0000-0000-0000000000cc";
const BOBO_DOMAIN = "bobochoses.com";
const BOBO_KRW = 168000;
const CANDIDATE_VARIANT = "99001";
const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../../../../../packages/crawler/src/__tests__/fixtures",
);

const hoisted = vi.hoisted(() => ({
  candidatesForSearch: [] as ComparisonCandidate[],
  domesticModelCodeOverride: null as string | null,
  upserts: [] as Array<Record<string, unknown>>,
  observations: [] as Array<Record<string, unknown>>,
  afterCallbacks: [] as Array<() => unknown>,
  snapshotProduct: null as unknown,
  verifiedSameKeys: [] as string[],
  ceoSameKeys: [] as string[],
  ceoDifferentKeys: [] as string[],
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: (fn: () => unknown) => void hoisted.afterCallbacks.push(fn) };
});

vi.mock("@/lib/auth/require-user", () => ({
  requireUser: async () => ({ ok: true, user: { id: "user-1", workspaceId: WORKSPACE_ID } }),
}));

vi.mock("@commerce/crawler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@commerce/crawler")>();
  return {
    ...actual,
    searchDomesticShops: vi.fn(async (query: ComparisonQuery) => [
      {
        shopId: "bobo-kr",
        shopName: "Bobo Choses 공식몰",
        domain: BOBO_DOMAIN,
        status: "ok" as const,
        candidates: actual.withConfidence(query, hoisted.candidatesForSearch),
      },
    ]),
    fetchDomesticModelCode: vi.fn(async (domain: string, url: string) =>
      hoisted.domesticModelCodeOverride ?? actual.fetchDomesticModelCode(domain, url),
    ),
    refreshDomesticProductPrice: vi.fn(async () => ({
      status: "OK" as const,
      price: { amount: BOBO_KRW, currency: "KRW" },
      salePriceKrw: null,
      originalPriceKrw: null,
      soldOut: false,
    })),
  };
});

vi.mock("../../../domestic-price-sources/_lib/domestic-price-source", () => ({
  listDomesticPriceSources: vi.fn(async () => [
    {
      id: "bobo-kr",
      name: "Bobo Choses 공식몰",
      domain: BOBO_DOMAIN,
      url: `https://${BOBO_DOMAIN}`,
      currency: "KRW",
      categoryScope: [],
      priority: "P0",
      collectionStrategy: "AUTO_API",
      status: "ACTIVE",
      lastErrorCode: null,
      lastErrorMessage: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      source: "SYSTEM",
      sourceType: "VERTICAL",
      enabled: true,
      catalogEnabled: true,
      workspaceEnabled: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]),
  recordDomesticSourceCheckAttempt: vi.fn(async () => undefined),
}));

vi.mock("../../../domestic-price-sources/_lib/domestic-product-link", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../domestic-price-sources/_lib/domestic-product-link")>();
  return {
    ...actual,
    upsertDomesticProductLink: vi.fn(async (input: Record<string, unknown>) => {
      hoisted.upserts.push(input);
      return { ok: true as const, link: { id: `link-${hoisted.upserts.length}`, ...input } as never };
    }),
    listDomesticProductLinks: vi.fn(async () => []),
  };
});

vi.mock("../price-observations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../price-observations")>();
  return {
    ...actual,
    hasObservationToday: vi.fn(async () => false),
    recordPriceObservations: vi.fn(async (rows: Array<Record<string, unknown>>) => {
      hoisted.observations.push(...rows);
      return { ok: true as const, count: rows.length };
    }),
  };
});

vi.mock("../../../snapshots/_lib/snapshot", () => ({
  getSnapshot: vi.fn(async () => ({
    id: SNAPSHOT_ID,
    workspace: { canonicalProduct: hoisted.snapshotProduct, marketCategoryProfileId: null },
  })),
  saveSnapshotSearchRun: vi.fn(async () => undefined),
  listRecentSnapshots: vi.fn(async () => []),
  saveSnapshot: vi.fn(async () => ({ ok: true as const, snapshot: { id: SNAPSHOT_ID, sourceUrl: "", title: null } })),
}));

vi.mock("../../../snapshots/_lib/attempts-summary", () => ({ getAttemptsSummaryBySnapshot: async () => ({}) }));

vi.mock("../candidate-review", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../candidate-review")>();
  return {
    ...actual,
    listReviewedSameUrls: vi.fn(async () => []),
    listSnapshotVerifiedSameKeys: vi.fn(async () => hoisted.verifiedSameKeys),
    listCeoJudgmentsForReuse: vi.fn(async () => ({
      sameKeys: hoisted.ceoSameKeys,
      differentKeys: hoisted.ceoDifferentKeys,
      conflictKeys: [],
    })),
    recordSeenCandidates: vi.fn(async () => undefined),
  };
});

vi.mock("../run-price-check", () => ({ runPriceCheck: vi.fn(async () => ({ ok: true })) }));
vi.mock("../market-intelligence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../market-intelligence")>();
  return { ...actual, computeMarketIntelligence: vi.fn(async () => null) };
});
vi.mock("../price-alerts", () => ({
  openAlertIfNotActive: vi.fn(async () => undefined),
  resolveAlertsNotIn: vi.fn(async () => undefined),
}));

const { POST: checkPOST } = await import("../../check/route");
const { POST: snapshotsPOST } = await import("../../../snapshots/route");
const { reviewKey } = await import("../candidate-review");
const { priceTierFromLink } = await import("../../../domestic-price-sources/_lib/domestic-product-link");
const { productFactsFromShopifyProduct } = await import("@commerce/crawler/src/comparison-search/seller-facts");

/* ─────────────── 실측 픽스처 → 입력 ─────────────── */

interface BoboFixture {
  title: string;
  handle: string;
  url: string;
  description: string;
  vendor: string;
  type: string;
  tags: string[];
  options: { name?: string; values?: string[] }[];
}
const boboFixture = (code: string): BoboFixture =>
  JSON.parse(readFileSync(path.join(FIXTURES, `bobochoses-${code.toLowerCase()}.json`), "utf8")) as BoboFixture;
const field = <T,>(value: T) => ({ value, source: "ORIGINAL", confidence: 0.9 });

/** 원상품 — 다른 판매처(리테일러) 페이지 · 품번 B226AC043(URL). */
function retailerOrigin(): CanonicalProduct {
  const p = boboFixture("B226AC043");
  return {
    sourceUrl: "https://www.junioredition.com/en-kr/products/b226ac043-mystery-bc-half-zipped-sweatshirt",
    title: field(p.title),
    brand: field("Bobo Choses"),
    sku: field(""),
    modelName: field(""),
    color: field(""),
    material: field(""),
    description: field(p.description.replace(/<[^>]+>/g, " ")),
    recommendedAge: field(""),
    price: field({ amount: 120, currency: "EUR" }),
    images: [],
    optionGroups: p.options.map((o) => ({ name: o.name ?? "Size", values: o.values ?? [] })),
    breadcrumbPath: [p.type, ...p.tags],
  } as unknown as CanonicalProduct;
}

function candidate(code: string, codeSwap?: string): ComparisonCandidate {
  const p = boboFixture(code);
  const swap = (s: string) =>
    codeSwap ? s.replace(new RegExp(code, "gi"), (m) => (m === m.toUpperCase() ? codeSwap.toUpperCase() : codeSwap.toLowerCase())) : s;
  return {
    title: p.title,
    url: `https://${BOBO_DOMAIN}${swap(p.url)}?variant=${CANDIDATE_VARIANT}`,
    price: { amount: BOBO_KRW, currency: "KRW" },
    imageUrl: null,
    confidence: 0,
    priceSource: "detail",
    facts: productFactsFromShopifyProduct(
      { title: p.title, handle: swap(p.handle), url: swap(p.url), body: swap(p.description), vendor: p.vendor, type: p.type, tags: p.tags, options: p.options },
      BOBO_DOMAIN,
    ),
  };
}

/* ─────────────── 두 POST 경로 ─────────────── */

type RunnerResult = {
  linksCreatedOrUpdated: number;
  pricesRecorded: number;
  weakCandidateEvidence?: Array<{ discoveredUrl: string; crossSellerVerdict: string | null; dropGate: string }> | null;
  sellerConfirmationEvidence?: Array<{ discoveredUrl: string; linkStatus: string; identityStatus: string }> | null;
};

async function viaCheckRoute(): Promise<RunnerResult> {
  const res = await checkPOST(
    new Request("http://localhost/api/price-history/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshotId: SNAPSHOT_ID }),
    }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { domesticShop: RunnerResult };
  return body.domesticShop;
}

async function viaSnapshotsRoute(): Promise<RunnerResult> {
  const res = await snapshotsPOST(
    new Request("http://localhost/api/snapshots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceUrl: (hoisted.snapshotProduct as CanonicalProduct).sourceUrl,
        workspace: { canonicalProduct: hoisted.snapshotProduct, marketCategoryProfileId: null },
      }),
    }),
  );
  expect(res.status).toBe(200);
  expect(hoisted.afterCallbacks).toHaveLength(1);
  const result = (await hoisted.afterCallbacks[0]!()) as RunnerResult | null;
  expect(result).not.toBeNull();
  return result!;
}

/** 세 번째 칸 — 그 경로가 사람 판정(스냅샷 확인 · CEO 판정 재사용)을 runner 에 넘기는가(기존 설계). */
const ROUTES = [
  ["POST /api/price-history/check", viaCheckRoute, true],
  ["POST /api/snapshots(새 분석 → after 트리거)", viaSnapshotsRoute, false],
] as const;

const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async () => {
    throw new Error("network disabled in PERMANENT-LINK-TRUTH-GATE-02 test");
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

beforeEach(() => {
  hoisted.candidatesForSearch = [];
  hoisted.domesticModelCodeOverride = null;
  hoisted.upserts.length = 0;
  hoisted.observations.length = 0;
  hoisted.afterCallbacks.length = 0;
  hoisted.snapshotProduct = retailerOrigin();
  hoisted.verifiedSameKeys = [];
  hoisted.ceoSameKeys = [];
  hoisted.ceoDifferentKeys = [];
});

const ofUrl = (code: string) => <T extends { discoveredUrl: string }>(rows: readonly T[] | null | undefined) =>
  (rows ?? []).filter((r) => r.discoveredUrl.toLowerCase().includes(code.toLowerCase()));

describe.each(ROUTES)("PERMANENT-LINK-TRUTH-GATE-02 · %s", (_name, run, readsHumanVerdicts) => {
  it("🔴 판정 SAME + 최종 CONFLICT — upsert 0 · 확인 대기 0 · EXCLUDE 행 1 · 가격 기록 0", async () => {
    hoisted.candidatesForSearch = [candidate("B226AC043")];
    hoisted.domesticModelCodeOverride = "B226AB043";
    const r = await run();
    const weak = ofUrl("b226ac043")(r.weakCandidateEvidence);
    expect(weak.map((w) => [w.crossSellerVerdict, w.dropGate])).toEqual([["SAME", "EXCLUDE_NOT_LINKED"]]);
    expect(hoisted.upserts).toHaveLength(0);
    expect(r.linksCreatedOrUpdated).toBe(0);
    expect(ofUrl("b226ac043")(r.sellerConfirmationEvidence)).toHaveLength(0);
    expect(r.pricesRecorded).toBe(0);
    expect(hoisted.observations.filter((o) => o.source === "DOMESTIC_SHOP")).toHaveLength(0);
  }, 60_000);

  it.runIf(readsHumanVerdicts)("🔴 사람 SAME 키(스냅샷·상품코드)가 있어도 최종 CONFLICT 면 upsert 0 · 확인 대기 0", async () => {
    hoisted.candidatesForSearch = [candidate("B226AC043")];
    hoisted.domesticModelCodeOverride = "B226AB043";
    const key = reviewKey(hoisted.candidatesForSearch[0]!.url);
    hoisted.verifiedSameKeys = [key];
    hoisted.ceoSameKeys = [key];
    const r = await run();
    expect(hoisted.upserts).toHaveLength(0);
    expect(ofUrl("b226ac043")(r.sellerConfirmationEvidence)).toHaveLength(0);
    expect(ofUrl("b226ac043")(r.weakCandidateEvidence).map((w) => w.dropGate)).toEqual(["EXCLUDE_NOT_LINKED"]);
  }, 60_000);

  it("🟢 정상 SAME(품번 일치) — 회귀 없음: upsert 1 · tier EXACT · 확인 대기/EXCLUDE 없음", async () => {
    hoisted.candidatesForSearch = [candidate("B226AC043")];
    const r = await run();
    expect(hoisted.upserts).toHaveLength(1);
    expect(hoisted.upserts[0]!.crossSellerVerdict).toBe("SAME");
    expect(priceTierFromLink(hoisted.upserts[0] as never)).toBe("EXACT");
    expect(r.linksCreatedOrUpdated).toBe(1);
    expect(ofUrl("b226ac043")(r.weakCandidateEvidence)).toHaveLength(0);
    expect(ofUrl("b226ac043")(r.sellerConfirmationEvidence).filter((c) => c.linkStatus === "NOT_LINKED")).toHaveLength(0);
  }, 60_000);

  it("🟢 HOLD(같은 판매처 다른 연령 라인 · PRESUMED_SAME) — 회귀 없음: upsert 0 · 확인 대기 «보류» 행 그대로", async () => {
    /** 원상품도 공식몰이면 같은 판매처 두 리스팅 보류 + 연령 라인 보류 ⟹ PRESUMED_SAME(HOLD). */
    hoisted.snapshotProduct = {
      ...retailerOrigin(),
      sourceUrl: `https://${BOBO_DOMAIN}/en-kr${boboFixture("B226AC043").url}`,
    };
    hoisted.candidatesForSearch = [candidate("B226AC043", "b226ab043")];
    const r = await run();
    expect(hoisted.upserts).toHaveLength(0);
    const weak = ofUrl("b226ab043")(r.weakCandidateEvidence);
    const confirm = ofUrl("b226ab043")(r.sellerConfirmationEvidence);
    expect([...weak.map((w) => w.crossSellerVerdict), ...confirm.map((c) => c.identityStatus)]).not.toContain("SAME");
    expect(weak.length + confirm.length).toBeGreaterThan(0);
  }, 60_000);

  it.runIf(readsHumanVerdicts)("🟢 사람 DIFFERENT — 회귀 없음: 링크는 SELLER_DIFFERENT 근거로만 남고 국내 가격 관측 0", async () => {
    hoisted.candidatesForSearch = [candidate("B226AC043")];
    hoisted.ceoDifferentKeys = [reviewKey(hoisted.candidatesForSearch[0]!.url)];
    const r = await run();
    expect(hoisted.upserts.map((u) => u.aggregationBasis)).toEqual(["SELLER_DIFFERENT"]);
    expect(r.pricesRecorded).toBe(0);
  }, 60_000);
});

describe("PERMANENT-LINK-TRUTH-GATE-02 · 기존 설계 고정 — 새 분석 트리거는 사람 판정을 읽지 않는다", () => {
  it("trigger-domestic-price-check 의 runner 입력에 사람 판정 키가 없다(변경 0 · 관찰만)", () => {
    const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../trigger-domestic-price-check.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    const call = src.slice(src.indexOf("runDomesticPriceCheck({"), src.indexOf("});", src.indexOf("runDomesticPriceCheck({")));
    for (const k of ["verifiedSameUrlKeys", "ceoSameUrlKeys", "ceoDifferentUrlKeys", "reviewedSameUrls"]) expect(call).not.toContain(k);
  });
});
