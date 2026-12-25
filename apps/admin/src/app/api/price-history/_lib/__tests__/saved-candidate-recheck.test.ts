/**
 * 🔵 SAVED-CANDIDATE-RECHECK (CPO 제한 승인 2026-12-25) — 저장된 국내 후보 URL 만 다시 확인한다.
 *
 * CPO 필수 테스트 9:
 *  1 저장 URL 만 호출 · 검색 함수 0회        → R-1 (러너 실제 실행)
 *  2 사람 DIFFERENT 제외                      → S-1·S-2 · P-1
 *  3 사람 SAME 판정 보존                       → P-3
 *  4 시스템 재판정이 사람 판정을 덮지 않음      → P-3
 *  5 가격 확인 성공 시에만 관측 시각 갱신       → P-2 · O-1
 *  6 실패 시 기존 가격·시각 불변                → P-2 · O-2 · O-3
 *  7 UNKNOWN 재고를 품절로 바꾸지 않음          → P-4
 *  8 영구 링크 생성 0                          → R-1
 *  9 상품별 호출 수 ≤ 실제 URL 수               → R-1 · S-4
 * 🔴 네트워크 0 · DB 0(전부 mock · 전역 fetch 차단).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CandidateReviewRow } from "../candidate-review";
import { selectRecheckObservations, selectSavedRecheckUrls } from "../saved-candidate-recheck";

const WS = "11111111-1111-1111-1111-111111111111";
const SNAP = "22222222-2222-2222-2222-222222222222";
const A = "https://donokids.com/shop/shopdetail.html?branduid=101";
const B = "https://donokids.com/shop/shopdetail.html?branduid=202";
const C = "https://croket.co.kr/product/x/1";
const D = "https://donokids.com/shop/shopdetail.html?branduid=303";

const row = (url: string, o: Partial<CandidateReviewRow> = {}): CandidateReviewRow =>
  ({
    id: url, workspaceId: WS, snapshotId: SNAP, originCode: "B226AC009", candidateUrl: url,
    candidateDomain: new URL(url).hostname, candidateTitle: "x", imageUrl: null, priceAmount: 88_000,
    priceCurrency: "KRW", market: "KR", systemVerdict: "SAME", matchTruth: "STRONG_IDENTIFIER", priceTier: "EXACT",
    blockers: [], priceStatus: "VERIFIED_CURRENT", soldOut: null, matchReasons: [], humanVerdict: null, humanNote: null,
    source: "DOMESTIC_LISTING", firstSeenAt: "2026-10-01T00:00:00Z", lastSeenAt: "2026-10-01T00:00:00Z", reviewedAt: null,
    ...o,
  }) as CandidateReviewRow;


const f = <T,>(value: T) => ({ value, source: "ORIGINAL" as const, confident: true });
const PRODUCT = {
  sourceUrl: "https://www.bobochoses.com/en-kr/products/b226ac009-hug-hairy-monster-t-shirt",
  title: f("Hug Hairy Monster T-shirt"),
  brand: f("Bobo Choses"),
  sku: f(""),
  modelName: f(""),
  color: f(""),
  material: f(""),
  description: f(""),
  recommendedAge: f(""),
  price: f({ amount: 88_000, currency: "KRW" }),
  images: [],
  optionGroups: [],
  breadcrumbPath: [],
};

const eligibleDonokids = (d: string | null) => d === "donokids.com";

describe("S — 무엇을 다시 여는가(순수 함수)", () => {
  it("S-1 사람 DIFFERENT(행) · S-2 사람 DIFFERENT(재사용 키)는 다시 열지 않는다", () => {
    const s = selectSavedRecheckUrls([row(A, { humanVerdict: "DIFFERENT" }), row(B), row(D)], {
      differentKeys: new Set([D.toLowerCase()].map((u) => u)), conflictKeys: new Set(), isEligibleSeller: eligibleDonokids, max: 20,
    });
    expect(s.urls).not.toContain(A);
    expect(s.skipped.humanDifferent).toBeGreaterThanOrEqual(1);
  });

  it("S-3 국내가 아니거나 등록·활성 판매처가 아니면 열지 않는다(미등록 판매처 네트워크 0)", () => {
    const s = selectSavedRecheckUrls([row(C, { candidateDomain: "croket.co.kr" }), row(B, { market: "OVERSEAS" })], {
      differentKeys: new Set(), conflictKeys: new Set(), isEligibleSeller: eligibleDonokids, max: 20,
    });
    expect(s.urls).toEqual([]);
    expect(s.skipped).toMatchObject({ notEligibleSeller: 1, notDomestic: 1 });
  });

  it("S-4 상한을 넘기지 않는다 · 같은 URL 은 한 번만", () => {
    const s = selectSavedRecheckUrls([row(A), row(A), row(B), row(D)], {
      differentKeys: new Set(), conflictKeys: new Set(), isEligibleSeller: eligibleDonokids, max: 2,
    });
    expect(s.urls).toEqual([A, B]);
    expect(s.skipped.overLimit).toBe(1);
  });

  it("S-5 사람 SAME 은 다시 연다(판정과 무관하게 가격만 다시 본다) · 원래 출처를 기억한다", () => {
    const s = selectSavedRecheckUrls([row(A, { humanVerdict: "SAME", source: "SELLER_URL" })], {
      differentKeys: new Set(), conflictKeys: new Set(), isEligibleSeller: eligibleDonokids, max: 20,
    });
    expect(s.urls).toEqual([A]);
    expect([...s.sourceByKey.values()]).toEqual(["SELLER_URL"]);
  });
});

const ok = (url: string) => ({
  discoveredUrl: url, priceAmount: 90_000, priceStatus: "VERIFIED_CURRENT" as string | null, priceCurrency: "KRW", market: "KR",
  crossSellerVerdict: "SAME", priceTier: "EXACT", ceoConfirmedDifferent: false,
});
describe("O — 무엇을 «관측됨» 으로 기록하는가(순수 함수)", () => {
  const sel = selectSavedRecheckUrls([row(A), row(B)], { differentKeys: new Set(), conflictKeys: new Set(), isEligibleSeller: eligibleDonokids, max: 20 });
  it("O-1 금액 + VERIFIED_CURRENT 만 기록한다", () => {
    const r = selectRecheckObservations([{ ...ok(A) }], sel);
    expect(r.observed.map((e) => e.discoveredUrl)).toEqual([A]);
  });
  it("O-2 금액 없음 · 미확인 가격은 기록하지 않는다(기존 가격·시각 보존)", () => {
    const r = selectRecheckObservations(
      [
        { ...ok(A), priceAmount: null },
        { ...ok(B), priceStatus: "UNVERIFIED_SEARCH" },
      ],
      sel,
    );
    expect(r.observed).toEqual([]);
    expect(r.notObserved).toBe(2);
  });
  it("O-4 통화 확인 실패(KRW 아님 · 시장 KR 아님) → 기록 0", () => {
    const r = selectRecheckObservations([{ ...ok(A), priceCurrency: "USD" }, { ...ok(B), market: "OVERSEAS" }], sel);
    expect(r.observed).toEqual([]);
    expect(r.rejected).toEqual({ PRICE: 0, CURRENCY: 2, IDENTITY: 0 });
  });
  it("O-5 상품 식별 실패(CONFLICT · EXCLUDED · 사람 DIFFERENT 재사용) → 기록 0", () => {
    const sel3 = selectSavedRecheckUrls([row(A), row(B), row(D)], { differentKeys: new Set(), conflictKeys: new Set(), isEligibleSeller: eligibleDonokids, max: 20 });
    const r = selectRecheckObservations(
      [{ ...ok(A), crossSellerVerdict: "CONFLICT" }, { ...ok(B), priceTier: "EXCLUDED" }, { ...ok(D), ceoConfirmedDifferent: true }],
      sel3,
    );
    expect(r.observed).toEqual([]);
    expect(r.rejected).toEqual({ PRICE: 0, CURRENCY: 0, IDENTITY: 3 });
  });
  it("O-3 다시 열지 않은 URL 은 기록하지 않는다", () => {
    const r = selectRecheckObservations([{ ...ok(D) }], sel);
    expect(r.observed).toEqual([]);
  });
});

/* ───────────── R — 러너 실제 실행: 저장 URL 만 연다 · 검색 0 · 링크 0 ───────────── */
const hoisted = vi.hoisted(() => ({ searchCalls: 0, overseasCalls: 0, factsCalls: [] as string[], upserts: 0, linkReads: 0, refresh: 0 }));

vi.mock("@commerce/crawler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@commerce/crawler")>();
  return {
    ...actual,
    searchDomesticShops: vi.fn(async () => {
      hoisted.searchCalls += 1;
      return [];
    }),
    /** 🔴 접속 실패로 돌려준다 — 「실패 시 기록 0」과 「호출 수 = URL 수」를 같이 본다. */
    factsFromProductUrl: vi.fn(async (url: string) => {
      hoisted.factsCalls.push(url);
      return { status: "UNREACHABLE", crawlerUrl: null, dedupeKey: null, candidate: null, httpCalls: 1, fetchPath: "NONE" };
    }),
    refreshDomesticProductPrice: vi.fn(async () => {
      hoisted.refresh += 1;
      return { status: "OK" as const, price: null };
    }),
  };
});
vi.mock("../overseas-auto-pool", () => ({
  collectOverseasAutoPool: vi.fn(async () => {
    hoisted.overseasCalls += 1;
    return null;
  }),
}));
vi.mock("../../../domestic-price-sources/_lib/domestic-price-source", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../domestic-price-sources/_lib/domestic-price-source")>();
  return {
    ...actual,
    listDomesticPriceSources: vi.fn(async () => []),
    recordDomesticSourceCheckAttempt: vi.fn(async () => undefined),
    loadDomesticSourceEligibility: vi.fn(async () => actual.buildDomesticSourceEligibility([], true)),
  };
});
vi.mock("../../../domestic-price-sources/_lib/domestic-product-link", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../domestic-price-sources/_lib/domestic-product-link")>();
  return {
    ...actual,
    upsertDomesticProductLink: vi.fn(async () => {
      hoisted.upserts += 1;
      return { ok: true as const, link: {} as never };
    }),
    listDomesticProductLinks: vi.fn(async () => {
      hoisted.linkReads += 1;
      return [];
    }),
  };
});
vi.mock("../price-observations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../price-observations")>();
  return { ...actual, hasObservationToday: vi.fn(async () => false), recordPriceObservations: vi.fn(async () => ({ ok: true as const, count: 0 })) };
});

beforeEach(() => {
  Object.assign(hoisted, { searchCalls: 0, overseasCalls: 0, factsCalls: [], upserts: 0, linkReads: 0, refresh: 0 });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in test"); }));
});

describe("R — 러너(savedRecheckOnly)", () => {
  it("R-1 저장 URL 만 연다 · 국내/해외 검색 0 · 영구 링크 재조회·생성 0 · 호출 수 = URL 수", async () => {
    const { runDomesticPriceCheck } = await import("../run-domestic-price-check");
    const { buildProductIdentityDna, backfillCanonicalProduct } = await import("@commerce/shared");
    const dna = buildProductIdentityDna(backfillCanonicalProduct(PRODUCT as never));
    const r = await runDomesticPriceCheck({ snapshotId: SNAP, workspaceId: WS, dna, candidateUrls: [A, B], savedRecheckOnly: true });
    expect(hoisted.searchCalls).toBe(0);
    expect(hoisted.overseasCalls).toBe(0);
    expect(hoisted.linkReads).toBe(0);
    expect(hoisted.refresh).toBe(0);
    expect(hoisted.upserts).toBe(0);
    expect(hoisted.factsCalls.length).toBe(2);
    expect(hoisted.factsCalls.every((u) => u === A || u === B)).toBe(true);
    /** 🔴 실패한 URL 은 관측 증거가 되지 않는다 ⟹ 호출부가 기록할 것이 0 이다. */
    expect(r.urlCandidateEvidence ?? []).toEqual([]);
  });

  it("R-2 플래그가 없으면 기존 동작 그대로 — 국내 검색이 돈다", async () => {
    const { runDomesticPriceCheck } = await import("../run-domestic-price-check");
    const { buildProductIdentityDna, backfillCanonicalProduct } = await import("@commerce/shared");
    const dna = buildProductIdentityDna(backfillCanonicalProduct(PRODUCT as never));
    await runDomesticPriceCheck({ snapshotId: SNAP, workspaceId: WS, dna });
    expect(hoisted.searchCalls).toBeGreaterThan(0);
  });
});

/* ───────────── P — 라우트: 무엇을 기록하는가 ───────────── */
const route = vi.hoisted(() => ({ gate: null as Promise<void> | null, runnerCalls: 0, runnerThrows: false, authOk: true, snapshotFound: true, recordCalls: 0, rows: [] as unknown[], recorded: [] as Array<Record<string, unknown>>, runnerInput: null as Record<string, unknown> | null, evidence: [] as unknown[] }));

describe("P — 라우트(러너는 mock)", () => {
  async function callRoute(snapshotId = SNAP, loadOnly = false) {
    vi.resetModules();
    vi.doMock("@/lib/auth/require-user", () => ({
      requireUser: async () =>
        route.authOk ? { ok: true, user: { id: "u", workspaceId: WS } } : { ok: false, response: new Response(JSON.stringify({ ok: false }), { status: 401 }) },
    }));
    vi.doMock("../../../snapshots/_lib/snapshot", () => ({
      getSnapshot: async (id: string, ws: string) =>
        route.snapshotFound && id === SNAP && ws === WS ? { id: SNAP, workspace: { canonicalProduct: PRODUCT } } : null,
    }));
    vi.doMock("../candidate-review", async (orig) => ({
      ...(await orig<typeof import("../candidate-review")>()),
      listSnapshotCandidateReviews: async () => route.rows,
      listCeoJudgmentsForReuse: async () => ({ sameKeys: [], differentKeys: [], conflictKeys: [] }),
      recordSeenCandidates: async (i: { candidates: Array<Record<string, unknown>> }) => {
        route.recordCalls += 1;
        route.recorded.push(...i.candidates);
        return i.candidates.length;
      },
    }));
    vi.doMock("../../../domestic-price-sources/_lib/domestic-price-source", async (orig) => ({
      ...(await orig<typeof import("../../../domestic-price-sources/_lib/domestic-price-source")>()),
      loadDomesticSourceEligibility: async () => ({ available: true, byId: new Map(), byDomain: new Map() }),
      judgeTransientDomainDomesticMarketEligibility: (_e: unknown, d: string | null) => (d === "donokids.com" ? "ELIGIBLE" : "NOT_REGISTERED"),
    }));
    vi.doMock("../run-domestic-price-check", async (orig) => ({
      ...(await orig<typeof import("../run-domestic-price-check")>()),
      runDomesticPriceCheck: async (input: Record<string, unknown>) => {
        route.runnerCalls += 1;
        route.runnerInput = input;
        if (route.gate) await route.gate;
        if (route.runnerThrows) throw new Error("runner failed");
        return { urlCandidateEvidence: route.evidence, urlCandidateMetrics: { fetchCalls: (input.candidateUrls as string[]).length } };
      },
    }));
    const mod = await import("../../[snapshotId]/recheck-saved-candidates/route");
    if (loadOnly) return mod as never;
    const res = await mod.POST(new Request("http://x"), { params: Promise.resolve({ snapshotId }) });
    lastStatus = res.status;
    return res.json();
  }
  let lastStatus = 0;
  const ev = (url: string, o: Record<string, unknown> = {}) => ({
    discoveredUrl: url, domain: "donokids.com", title: "t", priceAmount: 90_000, priceCurrency: "KRW", market: "KR",
    crossSellerVerdict: "SAME", matchTruth: "STRONG_IDENTIFIER", priceTier: "EXACT", crossSellerBlockers: [], crossSellerConflicts: [],
    priceStatus: "VERIFIED_CURRENT", soldOut: null, matchReasons: [], ...o,
  });

  beforeEach(() => {
    route.gate = null;
    route.runnerCalls = 0;
    route.runnerThrows = false;
    route.authOk = true;
    route.snapshotFound = true;
    route.recordCalls = 0;
    route.rows = [];
    route.recorded = [];
    route.runnerInput = null;
    route.evidence = [];
  });

  it("P-1 러너에 저장 URL 만 · savedRecheckOnly 로 넘긴다 · 사람 DIFFERENT 는 빠진다", async () => {
    route.rows = [row(A), row(B, { humanVerdict: "DIFFERENT" })];
    const body = await callRoute();
    expect(route.runnerInput?.savedRecheckOnly).toBe(true);
    expect(route.runnerInput?.candidateUrls).toEqual([A]);
    expect(body.requested).toBe(1);
  });

  it("P-2 성공한 후보만 기록 · 실패/미확인은 기록 0(기존 가격·시각 보존)", async () => {
    route.rows = [row(A), row(B)];
    route.evidence = [ev(A), ev(B, { priceStatus: "UNVERIFIED_SEARCH" })];
    const body = await callRoute();
    expect(route.recorded.map((c) => c.candidateUrl)).toEqual([A]);
    expect(body).toMatchObject({ observed: 1, notObserved: 1, recorded: 1 });
  });

  it("P-3 기록 입력에 사람 판정 칸이 없다 · 원래 출처를 쓴다(시스템 재판정이 사람 판정을 덮지 않는다)", async () => {
    route.rows = [row(A, { humanVerdict: "SAME", source: "SELLER_URL" })];
    route.evidence = [ev(A, { crossSellerVerdict: "PRESUMED_SAME" })];
    await callRoute();
    const c = route.recorded[0];
    for (const k of ["humanVerdict", "human_verdict", "humanNote", "reviewedAt"]) expect(c).not.toHaveProperty(k);
    expect(c.source).toBe("SELLER_URL");
  });

  it("P-4 재고 UNKNOWN(null)은 null 그대로 — 품절로 바꾸지 않는다", async () => {
    route.rows = [row(A)];
    route.evidence = [ev(A, { soldOut: null })];
    await callRoute();
    expect(route.recorded[0].soldOut).toBeNull();
  });

  it("P-5 다시 열 URL 이 없으면 러너를 부르지 않는다(네트워크 0)", async () => {
    route.rows = [row(C, { candidateDomain: "croket.co.kr" })];
    const body = await callRoute();
    expect(route.runnerInput).toBeNull();
    expect(body.requested).toBe(0);
  });

  it("P-6 인증 실패 → 401 · 러너 0 · 기록 0", async () => {
    route.authOk = false;
    route.rows = [row(A)];
    await callRoute();
    expect(lastStatus).toBe(401);
    expect(route.runnerInput).toBeNull();
    expect(route.recordCalls).toBe(0);
  });

  it("P-7 다른 workspace 의 snapshotId · 잘못된 snapshotId → 404 · 러너 0 · 기록 0", async () => {
    route.rows = [row(A)];
    for (const id of ["33333333-3333-3333-3333-333333333333", "not-a-uuid"]) {
      await callRoute(id);
      expect(lastStatus).toBe(404);
    }
    expect(route.runnerInput).toBeNull();
    expect(route.recordCalls).toBe(0);
  });

  it("P-8 서버 측 상한 — 저장 행 25개여도 러너에는 20개만", async () => {
    route.rows = Array.from({ length: 25 }, (_, i) => row(`https://donokids.com/shop/shopdetail.html?branduid=${1000 + i}`));
    const body = await callRoute();
    expect((route.runnerInput?.candidateUrls as string[]).length).toBe(20);
    expect(body.skipped.overLimit).toBe(5);
  });

  it("P-9 접속 실패(증거 0) → 기록 호출 0", async () => {
    route.rows = [row(A)];
    route.evidence = [];
    const body = await callRoute();
    expect(route.recordCalls).toBe(0);
    expect(body).toMatchObject({ observed: 0, recorded: 0 });
  });

  it("P-10 같은 상품 반복 호출 — 같은 URL 키로만 기록(새 URL·새 출처 0)", async () => {
    route.rows = [row(A, { source: "DOMESTIC_LISTING" })];
    route.evidence = [ev(A)];
    await callRoute();
    await callRoute();
    expect(route.recorded.map((c) => [c.candidateUrl, c.source])).toEqual([
      [A, "DOMESTIC_LISTING"],
      [A, "DOMESTIC_LISTING"],
    ]);
  });

  it("P-11 같은 상품 동시 POST — 두 번째는 409 · 러너 1회 · 끝나면 잠금이 풀린다", async () => {
    route.rows = [row(A)];
    route.evidence = [ev(A)];
    let open!: () => void;
    route.gate = new Promise<void>((r) => (open = r));
    const mod = (await callRoute(SNAP, true)) as { POST: (r: Request, c: unknown) => Promise<Response> };
    const ctx = () => ({ params: Promise.resolve({ snapshotId: SNAP }) });
    const first = mod.POST(new Request("http://x"), ctx());
    await vi.waitFor(() => expect(route.runnerCalls).toBe(1));
    const second = await mod.POST(new Request("http://x"), ctx());
    expect(second.status).toBe(409);
    expect(route.runnerCalls).toBe(1);
    open();
    expect((await first).status).toBe(200);
    route.gate = null;
    expect((await mod.POST(new Request("http://x"), ctx())).status).toBe(200);
    expect(route.runnerCalls).toBe(2);
  });

  it("P-12 러너가 실패해도 잠금이 풀린다(다음 호출 가능)", async () => {
    route.rows = [row(A)];
    route.runnerThrows = true;
    const mod = (await callRoute(SNAP, true)) as { POST: (r: Request, c: unknown) => Promise<Response> };
    const ctx = () => ({ params: Promise.resolve({ snapshotId: SNAP }) });
    await expect(mod.POST(new Request("http://x"), ctx())).rejects.toThrow("runner failed");
    route.runnerThrows = false;
    route.evidence = [ev(A)];
    expect((await mod.POST(new Request("http://x"), ctx())).status).toBe(200);
  });
});
