/**
 * 🔵🔵 MI-ORIGIN-ONLY-RECHECK-01(CPO 승인 2026-12-26 · 구현·테스트 범위) — **원본가만** 다시 확인한다.
 *
 * 하는 일(이것뿐이다):
 *   ① 원본 URL 가격 재검증(`verifySourcePriceDirect` — `/check` 와 같은 함수)
 *   ② 원본·한국·기본 시장 조회(`runPriceCheck` — `/check` 와 같은 함수) → `price_observations` 추가
 *   ③ 실제 MI 계산 경로(`computeMarketIntelligence` · 상세 GET 과 같은 복원 경로 · 열람 시각 갱신 없음)
 *
 * 🔴 하지 않는 일 — 국내 등록부 검색 · 국내 목록 확장 · 해외 자동 검색 · 사람 SAME URL 재조회 ·
 *    해외 재고 조회 · 유료 검색 · 후보 저장(candidate_reviews) · 영속 링크 변경 · 알림 열기/닫기.
 *    이 파일은 그 경로들의 모듈을 **import 하지 않는다**(계약 테스트가 잠근다).
 *
 * 🔵 같은 URL 은 한 번만 부른다 — 원본 조회 함수의 결과는 **요청 URL 문자열 하나로 결정된다**
 *    (옵션은 URL 의 `?variant=` 로만 고른다 · `resolveRequestedVariant(sourceUrl)`). 그래서 키는
 *    **정규화하지 않은 URL 문자열 그대로** 다. 옵션이 다른 URL 은 다른 키라 결과를 섞지 않는다.
 *    상품마다 다른 입력(저장된 판매 통화·금액)은 공유하지 않는다 — 관측은 상품별로 따로 만든다.
 *
 * 🔴 기존 Evidence 보존 — 지금 유효한 원가(확정·30일 이내)가 있는 상품에서 원본가 재검증이
 *    실패하면 **아무것도 쓰지 않는다**(실패 묶음이 최신이 되어 유효 원가를 밀어내지 않게).
 */
import { backfillCanonicalProduct } from "@commerce/shared";
import {
  verifySourcePriceDirect,
  probeOriginAndKrMarkets,
  probeAdditionalMarkets,
  type SourcePriceVerification,
} from "@commerce/crawler";
/** 🔴 barrel 이 아니라 하위 경로로 가져온다 — `node:async_hooks` 가 클라이언트 번들 그래프에 들어가지 않게 한다. */
import {
  createOutboundBudget,
  runWithOutboundBudget,
  remainingOutboundAttempts,
  type OutboundAttemptRecord,
} from "@commerce/crawler/src/rate-limit/outbound-budget";
import { fetchLiveExchangeRates } from "@/lib/exchange-rates";
import { getSnapshotRaw } from "../../snapshots/_lib/snapshot";
import { runPriceCheck, type OriginCheckNetwork } from "./run-price-check";
import {
  getPriceHistory,
  isLatestOriginCheckUnverified,
  resolveOriginCostQuote,
  selectCostBasisOriginObservations,
} from "./price-observations";
import { computeMarketIntelligence } from "./market-intelligence";

/** 한 번에 받는 상품 수 상한(파일럿 승인 범위 15). */
export const MAX_ORIGIN_RECHECK_SNAPSHOTS = 15;

/**
 * 🔵 MI-ORIGIN-REQUEST-BOUND-01(CPO 2026-12-26) — 실행 1회의 **실제 outbound HTTP 시도** 상한(원본 사이트 요청).
 *    리다이렉트 홉 · 실패한 요청도 1회로 센다. 상한에 닿으면 그 뒤 요청은 **보내지 않는다**(crawler 예산이 막는다).
 *    🔴 환율 API 는 이 예산이 아니다 — 별도 상한(1 + 처리 상품 수)으로 승인된다.
 */
export const MAX_ORIGIN_RECHECK_HTTP_ATTEMPTS = 32;
/**
 * 아직 부르지 않은 원본 URL 하나를 처리하는 데 필요한 최악의 요청 수.
 *   원본가 검증 ≤2(언어 유지 경로 + 로케일 제거 경로) + 원본·한국 시장 ≤3(+ 언어 경로 보조 1) + 스토어 정보 ≤1(같은 스토어면 0)
 *   = 6 + 1. 남은 예산이 이보다 적으면 **그 상품을 시작하지 않는다** — 중간에 막혀 실패 묶음이 기록되지 않게.
 */
export const ORIGIN_RECHECK_PER_URL_RESERVE = 7;
/** 검증 뒤 원본·한국 시장 조회를 시작하기 전에 남아 있어야 하는 최소 요청 수(원본 시장 + 한국 시장 + 언어 경로 보조). */
export const ORIGIN_RECHECK_PROBE_RESERVE = 3;

export interface OriginRecheckNetworkBase extends OriginCheckNetwork {
  verifySourcePriceDirect: typeof verifySourcePriceDirect;
}

export const DEFAULT_ORIGIN_RECHECK_NETWORK: OriginRecheckNetworkBase = {
  verifySourcePriceDirect: (url) => verifySourcePriceDirect(url),
  probeOriginAndKrMarkets: (url) => probeOriginAndKrMarkets(url),
  /**
   * 🔴 MI-ORIGIN-REQUEST-BOUND-01 — 이 경로에서는 **추가 시장(8개) 조회를 하지 않는다**(HTTP 0 · 관측 행 0).
   *    추가 시장 관측(MARKET_PROBE)은 원가 계산에 쓰이지 않는다(`selectCostBasisOriginObservations` 가 원가 후보에서 뺀다).
   *    🟢 /check 와 일반 수집의 추가 시장 조회는 그대로다(이 기본 네트워크는 이 경로만 쓴다).
   */
  probeAdditionalMarkets: async () => [],
  fetchLiveExchangeRates: () => fetchLiveExchangeRates(),
};

export interface OriginRecheckCallCounts {
  verify: number;
  originProbe: number;
  additionalProbe: number;
  exchangeRates: number;
  requestedUrls: string[];
}

/**
 * 같은 URL 문자열은 한 번만 부르는 네트워크. 🔴 키 = URL 문자열 그대로(정규화 없음).
 * 환율은 실행 1회에 한 번만 읽는다.
 */
export function createSharedOriginNetwork(base: OriginRecheckNetworkBase): {
  network: OriginRecheckNetworkBase;
  counts: OriginRecheckCallCounts;
} {
  const counts: OriginRecheckCallCounts = { verify: 0, originProbe: 0, additionalProbe: 0, exchangeRates: 0, requestedUrls: [] };
  const verifyMemo = new Map<string, ReturnType<typeof verifySourcePriceDirect>>();
  const probeMemo = new Map<string, ReturnType<typeof probeOriginAndKrMarkets>>();
  const extraMemo = new Map<string, ReturnType<typeof probeAdditionalMarkets>>();
  let ratesMemo: ReturnType<typeof fetchLiveExchangeRates> | null = null;
  const seen = (url: string) => {
    if (!counts.requestedUrls.includes(url)) counts.requestedUrls.push(url);
  };
  const network: OriginRecheckNetworkBase = {
    verifySourcePriceDirect: (url) => {
      seen(url);
      let p = verifyMemo.get(url);
      if (!p) {
        counts.verify += 1;
        p = base.verifySourcePriceDirect(url);
        verifyMemo.set(url, p);
      }
      return p;
    },
    probeOriginAndKrMarkets: (url) => {
      seen(url);
      let p = probeMemo.get(url);
      if (!p) {
        counts.originProbe += 1;
        p = base.probeOriginAndKrMarkets(url);
        probeMemo.set(url, p);
      }
      return p;
    },
    probeAdditionalMarkets: (url, codes) => {
      seen(url);
      const key = `${url}\u0000${[...codes].join(",")}`;
      let p = extraMemo.get(key);
      if (!p) {
        counts.additionalProbe += 1;
        p = base.probeAdditionalMarkets(url, codes);
        extraMemo.set(key, p);
      }
      return p;
    },
    fetchLiveExchangeRates: () => {
      if (!ratesMemo) {
        counts.exchangeRates += 1;
        ratesMemo = base.fetchLiveExchangeRates();
      }
      return ratesMemo;
    },
  };
  return { network, counts };
}

/** `/check` 와 같은 규칙 — 재검증된 원본가가 있으면 그 값, 없으면 저장값 + ORIGIN_FX 생략. */
export function resolveOriginPriceInput(
  verification: Pick<SourcePriceVerification, "status" | "price">,
  storedPrice: { amount: number; currency: string },
): { amount: number; currency: string; skipOriginFxObservation: boolean } {
  const verified = verification.status === "VERIFIED_CURRENT" && verification.price;
  return {
    ...(verified && verification.price
      ? { amount: verification.price.amount, currency: verification.price.currency }
      : storedPrice),
    skipOriginFxObservation: verification.status === "PRICE_UNAVAILABLE",
  };
}

export type OriginCostState = "ELIGIBLE" | "UNVERIFIED" | "SOLD_OUT" | "STALE" | "NONE" | "PRICE_UNRESOLVED";

/** MI 와 같은 술어로 지금 원가 상태를 읽는다(계산식 변경 0). */
export async function readOriginCostState(
  snapshotId: string,
  rates: Record<string, number> | undefined,
): Promise<{ state: OriginCostState; costKrw: number | null; checkedAt: string | null; soldOut: boolean | null }> {
  const records = await getPriceHistory(snapshotId, "SELLER_ORIGIN");
  if (records.length === 0) return { state: "NONE", costKrw: null, checkedAt: null, soldOut: null };
  const latest = records.reduce((m, r) => (r.checkedAt > m.checkedAt ? r : m), records[0]);
  if (isLatestOriginCheckUnverified(records)) {
    return { state: "UNVERIFIED", costKrw: null, checkedAt: latest.checkedAt, soldOut: latest.soldOut ?? null };
  }
  const quote = resolveOriginCostQuote(selectCostBasisOriginObservations(records), rates);
  const at = (quote.observation as { checkedAt?: string } | null)?.checkedAt ?? latest.checkedAt;
  const soldOut = (quote.observation as { soldOut?: boolean | null } | null)?.soldOut ?? null;
  if (quote.status === "ELIGIBLE")
    return { state: quote.costKrw == null ? "PRICE_UNRESOLVED" : "ELIGIBLE", costKrw: quote.costKrw, checkedAt: at, soldOut };
  return { state: quote.status as OriginCostState, costKrw: null, checkedAt: at, soldOut };
}

/** 🔴 보존 가드 — 유효 원가가 있는데 재검증이 실패했으면 쓰지 않는다. */
export function shouldPreserveExistingCost(before: { state: OriginCostState }, verificationStatus: SourcePriceVerification["status"]): boolean {
  return before.state === "ELIGIBLE" && verificationStatus !== "VERIFIED_CURRENT";
}

export interface OriginRecheckItem {
  snapshotId: string;
  sourceUrl: string | null;
  /** `BUDGET_STOPPED` — HTTP 상한 때문에 시작하지 않았거나(요청 0 · 쓰기 0) 검증 중 막혀 기록하지 않았다. */
  outcome: "RECORDED" | "PRESERVED_EXISTING" | "NO_RESULT" | "ERROR" | "NOT_FOUND" | "BUDGET_STOPPED";
  verification: SourcePriceVerification["status"] | null;
  savedCount: number;
  errors: string[];
  before: Awaited<ReturnType<typeof readOriginCostState>> | null;
  after: Awaited<ReturnType<typeof readOriginCostState>> | null;
  mi: {
    costKrw: number | null;
    landedCostKrw: number | null;
    recommendedPriceKrw: number | null;
    marketCase: string | null;
    estimatedMarginPercent: number | null;
    netMarginPercent: number | null;
    priceDecision: string | null;
    marginPercent: number | null;
    finalVerdict: string | null;
    sellability: string | null;
    domesticSellerCount: number;
    domesticLowestPriceKrw: number | null;
  } | null;
}

export interface OriginRecheckHttpSummary {
  limit: number;
  /** 실제로 보낸 원본 사이트 HTTP 요청 수(리다이렉트 홉 · 실패 포함). */
  attempts: number;
  /** 상한 때문에 보내지 않은 요청 수. */
  blocked: number;
  /** 요청별 대상(호스트+경로)과 응답 상태. */
  records: OutboundAttemptRecord[];
}

export async function runOriginOnlyRecheck(input: {
  workspaceId: string;
  snapshotIds: readonly string[];
  network?: OriginRecheckNetworkBase;
  /** 테스트 전용 — 기본은 승인 상한 `MAX_ORIGIN_RECHECK_HTTP_ATTEMPTS`. */
  httpLimit?: number;
}): Promise<{ items: OriginRecheckItem[]; counts: OriginRecheckCallCounts; http: OriginRecheckHttpSummary }> {
  const budget = createOutboundBudget(input.httpLimit ?? MAX_ORIGIN_RECHECK_HTTP_ATTEMPTS);
  const result = await runWithOutboundBudget(budget, () => runWithinBudget(input, budget));
  return {
    ...result,
    http: { limit: budget.limit, attempts: budget.attempts, blocked: budget.blocked, records: [...budget.records] },
  };
}

async function runWithinBudget(
  input: { workspaceId: string; snapshotIds: readonly string[]; network?: OriginRecheckNetworkBase },
  budget: ReturnType<typeof createOutboundBudget>,
): Promise<{ items: OriginRecheckItem[]; counts: OriginRecheckCallCounts }> {
  const { network, counts } = createSharedOriginNetwork(input.network ?? DEFAULT_ORIGIN_RECHECK_NETWORK);
  /** 원본·한국 시장 조회까지 끝난 URL — 같은 URL 의 다음 상품은 메모를 쓰므로 요청이 0 이다. */
  const probedUrls = new Set<string>();
  const ids = [...new Set(input.snapshotIds)].slice(0, MAX_ORIGIN_RECHECK_SNAPSHOTS);
  const items: OriginRecheckItem[] = [];
  for (const snapshotId of ids) {
    const item: OriginRecheckItem = {
      snapshotId, sourceUrl: null, outcome: "NOT_FOUND", verification: null, savedCount: 0, errors: [], before: null, after: null, mi: null,
    };
    items.push(item);
    try {
      /** 🔴 열람 시각을 바꾸지 않는 읽기(`getSnapshotRaw`). */
      const snapshot = await getSnapshotRaw(snapshotId, input.workspaceId);
      if (!snapshot) continue;
      const product = backfillCanonicalProduct(snapshot.workspace.canonicalProduct);
      item.sourceUrl = product.sourceUrl;
      /** 🔴 아직 부르지 않은 URL 인데 남은 예산이 최악 요청 수보다 적으면 시작하지 않는다(요청 0 · 쓰기 0). */
      if (!counts.requestedUrls.includes(product.sourceUrl) && remainingOutboundAttempts(budget) < ORIGIN_RECHECK_PER_URL_RESERVE) {
        item.outcome = "BUDGET_STOPPED";
        item.errors.push("HTTP_BUDGET_RESERVE");
        continue;
      }
      const blockedBefore = budget.blocked;
      const { rates } = await network.fetchLiveExchangeRates();
      item.before = await readOriginCostState(snapshotId, rates);
      const verification = await network
        .verifySourcePriceDirect(product.sourceUrl)
        .catch((): SourcePriceVerification => ({ status: "PRICE_UNAVAILABLE", price: null, regularPrice: null }));
      item.verification = verification.status;
      if (budget.blocked > blockedBefore) {
        /** 🔴 검증 요청이 상한에 막혔다 — 결과를 믿을 수 없으므로 아무것도 기록하지 않는다. */
        item.outcome = "BUDGET_STOPPED";
        item.errors.push("HTTP_BUDGET_BLOCKED_DURING_VERIFY");
      } else if (!probedUrls.has(product.sourceUrl) && remainingOutboundAttempts(budget) < ORIGIN_RECHECK_PROBE_RESERVE) {
        /** 🔴 검증은 끝났지만 시장 조회에 쓸 예산이 없다 — 조회가 막혀 실패 묶음이 기록되지 않게 시작하지 않는다. */
        item.outcome = "BUDGET_STOPPED";
        item.errors.push("HTTP_BUDGET_RESERVE_BEFORE_PRICE_CHECK");
      } else if (shouldPreserveExistingCost(item.before, verification.status)) {
        item.outcome = "PRESERVED_EXISTING";
      } else {
        const priceInput = resolveOriginPriceInput(verification, {
          amount: product.price.value.amount,
          currency: product.price.value.currency,
        });
        const result = await runPriceCheck({
          snapshotId,
          sourceUrl: product.sourceUrl,
          originalPriceAmount: priceInput.amount,
          originalCurrency: priceInput.currency,
          sourceMarketCountry: product.sourceMarketCountry ?? null,
          skipOriginFxObservation: priceInput.skipOriginFxObservation,
          network,
        });
        probedUrls.add(product.sourceUrl);
        item.savedCount = result.savedCount;
        item.errors = result.errors;
        item.outcome = result.status === "SUCCESS" ? "RECORDED" : result.status === "NO_RESULT" ? "NO_RESULT" : "ERROR";
        if (budget.blocked > blockedBefore) item.errors.push("HTTP_BUDGET_BLOCKED_DURING_PRICE_CHECK");
      }
      item.after = await readOriginCostState(snapshotId, rates);
      /** 실제 MI 계산 경로 — 상세 GET 과 같은 복원 경로 · 재고 조회 없음 · 열람 시각 갱신 없음. */
      const mi = (await computeMarketIntelligence(snapshotId, input.workspaceId, null, {
        restoreSavedCandidates: true,
        readOnlySnapshot: true,
      })) as Record<string, any> | null;
      if (mi) {
        const rec = mi.recommendation ?? null;
        item.mi = {
          costKrw: mi.cost?.costKrw ?? null,
          landedCostKrw: mi.cost?.landedCostKrw ?? null,
          recommendedPriceKrw: rec?.recommendedPrice ?? null,
          marketCase: rec?.marketCase ?? null,
          estimatedMarginPercent: rec?.estimatedMarginPercent ?? null,
          netMarginPercent: rec?.netMarginPercent ?? null,
          priceDecision: mi.decision?.verdict ?? null,
          marginPercent: mi.decision?.marginPercent ?? null,
          finalVerdict: mi.sellerDecision?.finalVerdict ?? null,
          sellability: mi.sellability?.level ?? null,
          domesticSellerCount: mi.domesticMarketSplit?.resolved?.sellerCount ?? 0,
          domesticLowestPriceKrw: mi.domesticMarketSplit?.resolved?.lowestPriceKrw ?? null,
        };
      }
    } catch (error) {
      item.outcome = "ERROR";
      item.errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { items, counts };
}
