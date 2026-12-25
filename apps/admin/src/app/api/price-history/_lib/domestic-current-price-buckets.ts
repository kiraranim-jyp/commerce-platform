/**
 * 🔵🔵 MI-DASHBOARD-DETAIL-PARITY-01(CPO 승인 2026-12-25) — 대시보드 국내 가격 집계.
 *
 * 🔴 왜 필요한가 — 대시보드(`compute-readiness`)는 **영속 링크 관측만** 읽었다. 상품 상세 GET
 *    (`computeMarketIntelligence(..., { restoreSavedCandidates: true })`)은 그 위에 **저장 후보
 *    (`candidate_reviews`)의 국내가** 를 같은 자격 게이트로 집계한다 ⟹ Production 감사(AUDIT-02)에서
 *    상세 🟢 판매 추천 17개가 대시보드에서는 「국내 동일상품 확인 필요」로 보였다.
 *
 * 🟢 **새 규칙이 없다.** 판정 술어는 전부 상세와 «같은 함수» 를 부른다:
 *    등록부 자격(`judgeLinkSource…` · `judgeTransientDomain…`) · 근거 자격(`qualifiesForDomesticPriceAggregation`)
 *    · 레거시 판정(`isLegacyLinkVerdictBlocked`) · 30일(`isDomesticObservationFresh`) · 사람 DIFFERENT
 *    (`listCeoJudgmentsForReuse` + 저장 행) · 저장분 복원(`savedCandidateRowsToEvidence`) · 집계
 *    (`summarizeDomesticMarketSplit`).
 * 🔴 상세의 같은 구간은 **손대지 않았다**(계약 테스트가 그 소스를 잠근다). 두 경로가 같은 레코드를
 *    고르는지는 `mi-dashboard-detail-parity-01.test.ts` 가 운영 `computeMarketIntelligence` 를 **실호출**
 *    해 대조한다 — 한쪽만 바뀌면 그 계약이 FAIL 한다.
 * 🔴 읽기만 한다(DB 쓰기 0 · 외부 호출 0 · 환율 0 — 국내 축은 KRW 만 쓴다).
 */
import { buildProductIdentityDna, type CanonicalProduct } from "@commerce/shared";
import { isExcludedOriginBrand } from "@commerce/crawler";
import { summarizeDomesticMarketSplit, type PriceObservationRecord } from "@commerce/pricing";
import { priceTierFromLink, type DomesticProductLink } from "../../domestic-price-sources/_lib/domestic-product-link";
import {
  judgeLinkSourceDomesticMarketEligibility,
  judgeTransientDomainDomesticMarketEligibility,
  loadDomesticSourceEligibility,
} from "../../domestic-price-sources/_lib/domestic-price-source";
import { qualifiesForDomesticPriceAggregation, resolveStoredLinkAggregationBasis } from "./domestic-price-aggregation-basis";
import { isDomesticObservationFresh, isLegacyLinkVerdictBlocked } from "./domestic-price-freshness";
import { listCeoJudgmentsForReuse, listSnapshotCandidateReviews, reviewKey, type CeoJudgmentReuse } from "./candidate-review";
import { dropExcludedBrandSavedRows, toSavedCandidateRows } from "./saved-candidate-rows";
import { dedupeEvidenceByUrl, savedCandidateRowsToEvidence } from "./market-intelligence";

export interface DomesticCurrentPriceBuckets {
  exactShopRecords: PriceObservationRecord[];
  comparisonShopRecords: PriceObservationRecord[];
  split: ReturnType<typeof summarizeDomesticMarketSplit>;
  /** 저장 후보 중 국내 집계에 들어간 수(진단용 · 판매처 수와 다르다). */
  restoredIncluded: number;
}

export async function loadDomesticCurrentPriceBuckets(input: {
  snapshotId: string;
  workspaceId: string;
  product: CanonicalProduct;
  domesticShopHistory: readonly PriceObservationRecord[];
  naverShoppingHistory: readonly PriceObservationRecord[];
  domesticLinks: readonly DomesticProductLink[];
  now?: number;
}): Promise<DomesticCurrentPriceBuckets> {
  const { snapshotId, workspaceId, product } = input;
  const freshnessNow = input.now ?? Date.now();

  /** 상세와 같은 리더 — 실패하면 빈 집합(상세와 같은 동작). */
  let humanReuse: CeoJudgmentReuse = { sameKeys: [], differentKeys: [], conflictKeys: [] };
  try {
    const originDna = buildProductIdentityDna(product);
    humanReuse = await listCeoJudgmentsForReuse({
      snapshotId,
      originCode: originDna.brandModelCode ? originDna.brandModelCode.toUpperCase() : null,
      workspaceId,
    });
  } catch {
    /* 상세와 같다 — 재사용 조회 실패는 감점이 아니다. */
  }
  const humanDifferentKeys = new Set(humanReuse.differentKeys);
  const humanConflictKeys = new Set(humanReuse.conflictKeys);
  const isHumanDifferent = (url: string, rowDifferent: boolean) => {
    const key = reviewKey(url);
    return humanDifferentKeys.has(key) || (rowDifferent && !humanConflictKeys.has(key));
  };

  const savedCandidateRows = dropExcludedBrandSavedRows(
    product.brand.value,
    isExcludedOriginBrand(product.brand.value)
      ? []
      : toSavedCandidateRows(await listSnapshotCandidateReviews({ snapshotId, workspaceId })),
  ).map((r) => ({ ...r, ceoConfirmedDifferent: isHumanDifferent(r.discoveredUrl, r.ceoConfirmedDifferent === true) }));

  const eligibility = await loadDomesticSourceEligibility();
  const tierBySourceId = new Map(input.domesticLinks.map((l) => [l.sourceId, priceTierFromLink(l)]));
  const linkBasisBySourceId = new Map(
    input.domesticLinks.map((l) => [
      l.sourceId,
      (isHumanDifferent(l.externalUrl, false) ? "SELLER_DIFFERENT" : null) ??
        l.aggregationBasis ??
        resolveStoredLinkAggregationBasis({
          matchTruth: l.matchTruth,
          verified: l.verified,
          crossSellerVerdict: l.crossSellerVerdict,
        }),
    ]),
  );
  const linkVerdictBySourceId = new Map(input.domesticLinks.map((l) => [l.sourceId, l.crossSellerVerdict ?? null]));

  const exactShopRecords: PriceObservationRecord[] = [];
  const comparisonShopRecords: PriceObservationRecord[] = [];

  /** ① 영속 링크 관측 — 상세 `computeMarketIntelligence` 의 같은 루프와 같은 순서의 게이트. */
  for (const record of input.domesticShopHistory) {
    const tier = record.sourceRefId ? tierBySourceId.get(record.sourceRefId) : undefined;
    const linkBasis = record.sourceRefId ? linkBasisBySourceId.get(record.sourceRefId) : undefined;
    if (tier === "EXACT" || tier === "COMPARISON") {
      if (judgeLinkSourceDomesticMarketEligibility(eligibility, record.sourceRefId) !== "ELIGIBLE") continue;
      if (linkBasis == null || !qualifiesForDomesticPriceAggregation(linkBasis)) continue;
      const legacyVerdict = record.sourceRefId ? (linkVerdictBySourceId.get(record.sourceRefId) ?? null) : null;
      if (isLegacyLinkVerdictBlocked(legacyVerdict) || !isDomesticObservationFresh(record.checkedAt, freshnessNow)) continue;
    }
    if (tier === "EXACT") exactShopRecords.push(record);
    else if (tier === "COMPARISON") comparisonShopRecords.push(record);
  }

  /** ② 저장 후보(국내 · KRW) — 상세 GET 의 복원 경로와 같은 게이트. */
  let restoredIncluded = 0;
  for (const e of dedupeEvidenceByUrl(savedCandidateRowsToEvidence(savedCandidateRows))) {
    if (e.market !== "KR" || e.priceKrw == null) continue;
    if (judgeTransientDomainDomesticMarketEligibility(eligibility, e.domain) !== "ELIGIBLE") continue;
    if (!qualifiesForDomesticPriceAggregation(e.domesticAggregationBasis)) continue;
    if (e.observedAt != null && !isDomesticObservationFresh(e.observedAt, freshnessNow)) continue;
    if (e.priceTier !== "EXACT" && e.priceTier !== "COMPARISON") continue;
    const record: PriceObservationRecord = {
      id: `gemini-transient:${e.domain}:${e.discoveredUrl}`,
      snapshotId,
      source: "DOMESTIC_SHOP",
      sourceLabel: e.domain,
      sourceProductUrl: e.discoveredUrl,
      sourceRefId: null,
      currency: "KRW",
      priceAmount: e.priceAmount,
      shippingCostAmount: null,
      taxAmount: null,
      exchangeRate: null,
      priceKrw: e.priceKrw,
      salePriceKrw: null,
      originalPriceKrw: null,
      soldOut: null,
      marketCode: null,
      marketCountry: null,
      shippingPolicyStatus: null,
      shippingPolicyNote: null,
      checkedAt: e.observedAt ?? new Date(freshnessNow).toISOString(),
    };
    restoredIncluded += 1;
    if (e.priceTier === "EXACT") exactShopRecords.push(record);
    else comparisonShopRecords.push(record);
  }

  /** ③ 네이버 쇼핑 — 비교 버킷 · 30일(상세와 같다). */
  const split = summarizeDomesticMarketSplit(exactShopRecords, [
    ...comparisonShopRecords,
    ...input.naverShoppingHistory.filter((r) => isDomesticObservationFresh(r.checkedAt, freshnessNow)),
  ]);
  return { exactShopRecords, comparisonShopRecords, split, restoredIncluded };
}
