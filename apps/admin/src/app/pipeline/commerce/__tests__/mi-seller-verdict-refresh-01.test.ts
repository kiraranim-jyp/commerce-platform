// @vitest-environment jsdom
/**
 * MI-SELLER-VERDICT-REFRESH-01 (CPO 2026-12-27) — **판정 저장 후 화면 자동 갱신.**
 *
 * 전: 판매자가 판정을 저장해도 화면은 판정 «전» MI 를 계속 보여줬다(새로고침해야 반영).
 * 후: 저장 «성공» → 기존 GET `/api/price-history/[id]`(재진입과 같은 응답) 1회 → 화면 갱신.
 *
 * 🔴 지키는 것 — `/check`(재분석·AI Search) 0 · 판정/자격/계산식 변경 0 · 실패 시 이전 결과 유지 ·
 *    재조회 중·실패에는 「판정 반영 전」이라고 말한다 · 같은 후보 연속 클릭은 POST 1회.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import {
  MarketPriceComparison,
  REVIEW_REFRESH_FAILED_TEXT,
  REVIEW_REFRESH_LOADING_TEXT,
  REVIEW_REFRESH_RETRY_LABEL,
} from "../MarketPriceComparison";
import { DomesticPriceIntelligencePanel } from "../DomesticPriceIntelligencePanel";
import { useCandidateReview, type CandidateReviewApi } from "../use-candidate-review";
import type { DomesticPriceEligibility } from "../mi-same-candidates";

const SNAP = "snap-refresh-01";
const URL1 = "https://shop-kr.example/p/1";

const row = (over: Partial<GeminiTransientRow> = {}): GeminiTransientRow =>
  ({
    source: "DOMESTIC_LISTING",
    domain: "shop-kr.example",
    title: "Hug Hairy Monster T-Shirt",
    imageUrl: null,
    soldOut: null,
    discoveredUrl: URL1,
    matchTruth: "TEXT_CONFIRMED",
    priceTier: "COMPARISON",
    crossSellerVerdict: "SAME",
    confidence: 1,
    matchReasons: ["근거: 핵심 조합 브랜드+상품명 일치"],
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    priceAmount: 88_000,
    priceCurrency: "KRW",
    priceStatus: "VERIFIED_CURRENT",
    market: "KR",
    basis: "TLD",
    ...over,
  }) as GeminiTransientRow;

const BEFORE_ELIG: DomesticPriceEligibility = {
  eligibleUrls: [],
  excluded: [{ url: URL1, domain: "shop-kr.example", reason: "BASIS_NAME_ONLY" }],
};
const AFTER_ELIG: DomesticPriceEligibility = { eligibleUrls: [URL1], excluded: [] };

/** GET 응답(재진입과 같은 모양). 🔴 판정 전/후는 서버가 낸 값 그대로 — 테스트가 계산하지 않는다. */
const competition = () => ({
  tier: "NONE",
  lowestPriceKrw: null,
  highestPriceKrw: null,
  averagePriceKrw: null,
  sellerCount: 0,
  sampleListings: [],
  soldOutListings: [],
  checkedAt: null,
});
const getBody = (phase: "before" | "after") => ({
  ok: true,
  /** 판단 요약 입력이 읽는 최소 칸(값은 테스트 대상이 아니다). */
  representativeVerdict: { code: "READY", icon: "🟢", title: "", description: "", reasons: [] },
  cost: null,
  currentPrice: { sellingPriceKrw: null, costPriceKrw: null, costBasis: null },
  domesticCompetition: competition(),
  domesticMarketSplit: { basis: "NONE", exact: competition(), comparison: competition() },
  sellerDecision: {
    finalVerdict: "CONDITIONAL",
    priceVerdict: "CONDITIONAL",
    downgradedByMarket: false,
    outlook: "UNKNOWN",
    outlookSummary: "",
    knownSignalCount: 0,
    factors: [],
    reasons: [],
  },
  domesticPriceEligibility: phase === "before" ? BEFORE_ELIG : AFTER_ELIG,
  savedCandidateRows: [row({ priceTier: phase === "before" ? "COMPARISON" : "EXACT" })],
  candidateDomesticPrice: phase === "after" ? { count: 1, byCurrency: [] } : null,
  candidateOverseasPrice: null,
  sellingSummary: { headline: phase === "before" ? "판정 전 결론" : "판정 후 결론", numbers: null, action: "" },
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

let container: HTMLDivElement;
let root: Root;
let calls: { url: string; method: string }[];
beforeEach(() => {
  // @ts-expect-error — act() 동기 처리 플래그.
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  calls = [];
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
};

/** 라우터: 경로별 응답. 🔴 모든 호출을 기록한다(재분석·POST 가 없음을 단언하려고). */
function stubFetch(route: (url: string, method: string) => Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ url, method });
      return route(url, method);
    }),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
describe("H. 저장 훅 — 중복 POST 0 · 실패는 되돌린다", () => {
  let api: CandidateReviewApi;
  function Host() {
    api = useCandidateReview(SNAP);
    return null;
  }

  it("H-1 저장 성공 → SAVED · POST 1회", async () => {
    stubFetch((u, m) => (m === "POST" ? json({ ok: true }) : json({ ok: true, reviews: [] })));
    act(() => root.render(createElement(Host)));
    await flush();
    act(() => api.onReview(URL1, "SAME"));
    await flush();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(api.saveState[URL1]).toBe("SAVED");
    expect(api.review[URL1]).toBe("SAME");
  });

  it("H-2 🔴 저장 실패 → 판정 되돌림 · ERROR(이전 상태 보존)", async () => {
    stubFetch((u, m) => (m === "POST" ? json({ ok: false }, 500) : json({ ok: true, reviews: [] })));
    act(() => root.render(createElement(Host)));
    await flush();
    act(() => api.onReview(URL1, "DIFFERENT"));
    await flush();
    expect(api.review[URL1]).toBeUndefined();
    expect(api.saveState[URL1]).toBe("ERROR");
  });

  it("H-3 🔴 저장 중 같은 후보 연속 클릭 → POST 1회", async () => {
    let resolvePost!: (r: Response) => void;
    stubFetch((u, m) =>
      m === "POST" ? new Promise<Response>((res) => (resolvePost = res)) : json({ ok: true, reviews: [] }),
    );
    act(() => root.render(createElement(Host)));
    await flush();
    act(() => api.onReview(URL1, "SAME"));
    act(() => api.onReview(URL1, "SAME"));
    act(() => api.onReview(URL1, "UNDECIDED"));
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    resolvePost(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await flush();
    expect(api.saveState[URL1]).toBe("SAVED");
    expect(api.review[URL1]).toBe("SAME");
  });

  it("H-4 실패 뒤에는 다시 누를 수 있다(잠금이 풀린다)", async () => {
    let n = 0;
    stubFetch((u, m) => (m === "POST" ? json({ ok: ++n > 1 }, n > 1 ? 200 : 500) : json({ ok: true, reviews: [] })));
    act(() => root.render(createElement(Host)));
    await flush();
    act(() => api.onReview(URL1, "SAME"));
    await flush();
    act(() => api.onReview(URL1, "SAME"));
    await flush();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(2);
    expect(api.saveState[URL1]).toBe("SAVED");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("P. MI owner — 재조회는 재진입과 같은 GET 하나", () => {
  type Input = { domesticPriceEligibility: unknown; rows: unknown; sellingSummary: unknown; investigation: string };
  let last: Input | null;
  const render = (request: number, settled: (ok: boolean) => void, extra: Record<string, unknown> = {}) =>
    act(() =>
      root.render(
        createElement(DomesticPriceIntelligencePanel, {
          snapshotId: SNAP,
          presentation: "HIDDEN",
          onMarketComparisonChange: (i: Input) => (last = i),
          reviewRefreshRequest: request,
          onReviewRefreshSettled: settled,
          ...extra,
        } as never),
      ),
    );
  beforeEach(() => (last = null));

  const priceHistoryGets = () => calls.filter((c) => c.method === "GET" && c.url === `/api/price-history/${SNAP}`);

  it("P-1 요청 → GET 1회 · 판정 후 자격/행/결론으로 바뀐다 · settled(true) · /check·POST 0", async () => {
    let phase: "before" | "after" = "before";
    stubFetch((u) => (u === `/api/price-history/${SNAP}` ? json(getBody(phase)) : json({ ok: true, candidates: [], alerts: [] })));
    const settled = vi.fn();
    render(0, settled);
    await flush();
    expect(last!.domesticPriceEligibility).toEqual(BEFORE_ELIG);
    const getsBefore = priceHistoryGets().length;
    calls.length = 0;
    phase = "after";
    render(1, settled);
    await flush();
    expect(priceHistoryGets()).toHaveLength(1);
    expect(calls.every((c) => c.method === "GET" && c.url === `/api/price-history/${SNAP}`)).toBe(true);
    expect(calls.some((c) => c.url.includes("/check"))).toBe(false);
    expect(last!.domesticPriceEligibility).toEqual(AFTER_ELIG);
    expect((last!.rows as GeminiTransientRow[])[0].priceTier).toBe("EXACT");
    expect((last!.sellingSummary as { headline: string }).headline).toBe("판정 후 결론");
    expect(settled).toHaveBeenCalledWith(true);
    expect(getsBefore).toBeGreaterThan(0);
  });

  it("P-2 🔴 재조회 실패 → 이전 결과 유지(지우지 않는다) · settled(false)", async () => {
    let fail = false;
    stubFetch((u) =>
      u === `/api/price-history/${SNAP}` ? (fail ? json({ ok: false }, 500) : json(getBody("before"))) : json({ ok: true, candidates: [], alerts: [] }),
    );
    const settled = vi.fn();
    render(0, settled);
    await flush();
    fail = true;
    render(1, settled);
    await flush();
    expect(settled).toHaveBeenCalledWith(false);
    expect(last!.domesticPriceEligibility).toEqual(BEFORE_ELIG);
    expect(last!.investigation).toBe("READY");
    expect((last!.sellingSummary as { headline: string }).headline).toBe("판정 전 결론");
  });

  it("P-3 🔴 연속 요청 — 늦게 온 옛 응답이 새 응답을 덮지 않는다 · settled 는 마지막 1회", async () => {
    const pending: ((r: Response) => void)[] = [];
    let mode: "plain" | "hold" = "plain";
    stubFetch((u) => {
      if (u !== `/api/price-history/${SNAP}`) return json({ ok: true, candidates: [], alerts: [] });
      if (mode === "plain") return json(getBody("before"));
      return new Promise<Response>((res) => pending.push(res));
    });
    const settled = vi.fn();
    render(0, settled);
    await flush();
    mode = "hold";
    render(1, settled);
    render(2, settled);
    await flush();
    expect(pending).toHaveLength(2);
    pending[1](new Response(JSON.stringify(getBody("after")), { status: 200 }));
    await flush();
    pending[0](new Response(JSON.stringify(getBody("before")), { status: 200 }));
    await flush();
    expect(last!.domesticPriceEligibility).toEqual(AFTER_ELIG);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith(true);
  });

  it("P-4 🔴 이번 세션 POST 값(판정 전 계산)을 비운다 — 갱신 화면 == 재진입 화면", async () => {
    stubFetch((u) => (u === `/api/price-history/${SNAP}` ? json(getBody("after")) : json({ ok: true, candidates: [], alerts: [] })));
    const settled = vi.fn();
    const autoCheckResult = {
      domesticPriceEligibility: BEFORE_ELIG,
      domesticShop: { webSearchEvidence: [row({ priceTier: "COMPARISON", title: "POST 세션 행" })] },
    };
    render(0, settled, { autoCheckResult });
    await flush();
    expect(last!.domesticPriceEligibility).toEqual(BEFORE_ELIG);
    expect((last!.rows as GeminiTransientRow[])[0].title).toBe("POST 세션 행");
    render(1, settled, { autoCheckResult });
    await flush();
    expect(last!.domesticPriceEligibility).toEqual(AFTER_ELIG);
    expect(last!.rows).toEqual(getBody("after").savedCandidateRows);
  });

  it("P-5 요청 0(기본) → 재조회 없음(기존 동작 불변)", async () => {
    stubFetch((u) => (u === `/api/price-history/${SNAP}` ? json(getBody("before")) : json({ ok: true, candidates: [], alerts: [] })));
    const settled = vi.fn();
    render(0, settled);
    await flush();
    expect(settled).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("M. 결론 영역 — 재조회 중/실패를 말한다 · 저장 성공이 재조회를 부른다", () => {
  const base = { rows: [row()], domesticPriceEligibility: BEFORE_ELIG, snapshotId: SNAP };

  it("M-1 LOADING → 「판정 반영 전」 문구", () => {
    stubFetch(() => json({ ok: true, reviews: [] }));
    act(() => root.render(createElement(MarketPriceComparison, { ...base, reviewRefreshStatus: "LOADING" })));
    const s = container.querySelector('[data-testid="review-refresh-status"]');
    expect(s?.textContent).toContain(REVIEW_REFRESH_LOADING_TEXT);
    expect(REVIEW_REFRESH_LOADING_TEXT).toContain("판정 반영 전");
  });

  it("M-2 FAILED → 실패 문구 + 「다시 불러오기」 클릭이 재시도를 부른다", () => {
    stubFetch(() => json({ ok: true, reviews: [] }));
    const retry = vi.fn();
    act(() =>
      root.render(createElement(MarketPriceComparison, { ...base, reviewRefreshStatus: "FAILED", onRetryReviewRefresh: retry })),
    );
    const s = container.querySelector('[data-testid="review-refresh-status"]');
    expect(s?.textContent).toContain(REVIEW_REFRESH_FAILED_TEXT);
    const b = container.querySelector<HTMLButtonElement>('[data-testid="review-refresh-retry"]');
    expect(b?.textContent).toBe(REVIEW_REFRESH_RETRY_LABEL);
    act(() => b!.click());
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("M-3 IDLE(기본) → 문구 없음", () => {
    stubFetch(() => json({ ok: true, reviews: [] }));
    act(() => root.render(createElement(MarketPriceComparison, base)));
    expect(container.querySelector('[data-testid="review-refresh-status"]')).toBeNull();
  });

  it("M-4 검토 대기의 「동일상품」 클릭 → POST 1회 → 성공 뒤 onReviewSaved 1회", async () => {
    stubFetch((u, m) => (m === "POST" ? json({ ok: true }) : json({ ok: true, reviews: [] })));
    const onReviewSaved = vi.fn();
    act(() => root.render(createElement(MarketPriceComparison, { ...base, onReviewSaved })));
    await flush();
    const queue = container.querySelector('[data-testid="mi-review-queue"]');
    const same = [...queue!.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").includes("동일상품"));
    act(() => same!.click());
    act(() => same!.click());
    await flush();
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe(`/api/price-history/${SNAP}/candidate-reviews`);
    expect(onReviewSaved).toHaveBeenCalledTimes(1);
  });
});

describe("M2. 결론 영역 — 실패한 저장은 재조회를 부르지 않는다", () => {
  it("M-5 🔴 저장 실패(→ ERROR) → onReviewSaved 0", async () => {
    stubFetch((u, m) => (m === "POST" ? json({ ok: false }, 500) : json({ ok: true, reviews: [] })));
    const onReviewSaved = vi.fn();
    act(() =>
      root.render(
        createElement(MarketPriceComparison, { rows: [row()], domesticPriceEligibility: BEFORE_ELIG, snapshotId: SNAP, onReviewSaved }),
      ),
    );
    await flush();
    const queue = container.querySelector('[data-testid="mi-review-queue"]');
    const diff = [...queue!.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").includes("다른 상품"));
    act(() => diff!.click());
    await flush();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(onReviewSaved).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("W. 배선 — 저장 owner → 워크스페이스 카운터 → MI owner", () => {
  const strip = (s: string) =>
    s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const WS = strip(readFileSync(path.join(__dirname, "..", "..", "CommerceWorkspace.tsx"), "utf8"));

  it("W-1 결론 영역에 저장 성공 콜백 · 상태 · 재시도, 패널에 요청 카운터 · 완료 콜백이 꽂혀 있다", () => {
    expect(WS).toMatch(/onReviewSaved=\{requestReviewRefresh\}/);
    expect(WS).toMatch(/reviewRefreshStatus=\{reviewRefreshStatus\}/);
    expect(WS).toMatch(/onRetryReviewRefresh=\{requestReviewRefresh\}/);
    expect(WS).toMatch(/reviewRefreshRequest=\{reviewRefresh\.request\}/);
    expect(WS).toMatch(/onReviewRefreshSettled=\{settleReviewRefresh\}/);
  });

  it("W-2 🔴 상태는 스냅샷에 귀속된다(다른 상품에 「반영 중/실패」가 남지 않는다)", () => {
    expect(WS.replace(/\s+/g, " ")).toContain(
      'reviewRefresh.snapshotId === (snapshotId ?? null) ? reviewRefresh.status : "IDLE"',
    );
  });
});
