/**
 * ════════════════════════════════════════════════════════════════════════════
 * TRUST-01E — 가격 «세 축» 과 수익성 판단 가능 여부
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 셀러 첫 화면이 세 가지 사실을 **따로** 말하게 한다.
 * ```
 * ① 해외 소싱 원가      currentPrice.costPriceKrw / costUnresolvedReason
 * ② 국내 시장가        domesticMarketSplit.basis (TRUST-01D 자격 필터 통과분만)
 *                      + candidateDomesticPrice(일시 참고가격)
 * ③ 해외 판매처 가격    sellerGlobalMarkets(원상품 판매처 관측) + candidateOverseasPrice
 * ④ 수익성 판단 가능    ①과 ②가 «둘 다» 있을 때만
 * ```
 *
 * 새 판정·새 계산·새 금액은 없다. 이미 서버가 낸 칸을 «고르기» 만 한다.
 * - 국내 시장가 자격은 TRUST-01D 의 공통 판정 함수가 이미 정했다. 여기서 다시 판정하지 않는다.
 *   여기서는 그 결과(basis)와 제외 건수만 읽는다.
 * - 해외 판매처 가격은 KRW 로 표시돼 있어도 ③에만 들어간다. ②로 옮기지 않는다.
 * - 국내 시장가가 없다는 것과 원가가 확정되지 않았다는 것은 서로 다른 상태다.
 *   하나가 없다고 다른 하나를 «없음» 으로 말하지 않는다.
 * - 이 파일은 금액을 문구에 넣지 않는다(숫자 0). 금액의 owner 는 기존 가격 블록이다.
 */

export type CostAxisStatus = "CONFIRMED" | "SOURCE_PRICE_NOT_VERIFIED" | "UNCONFIRMED";

export type DomesticMarketAxisStatus =
  /** 자격 필터를 통과한 국내 판매처 가격으로 국내 시장가가 섰다(EXACT/COMPARISON). */
  | "AVAILABLE"
  /** 확정 판매처는 없고, 이번 조사에서 국내 참고가격만 확인됐다. */
  | "REFERENCE_ONLY"
  /** 가격은 관측됐지만 판매처가 국내 시장가 자격(국내 판매처·활성·등록)을 갖추지 못해 제외됐다. */
  | "SOURCE_INELIGIBLE"
  /** 확인 가능한 국내 동일상품 가격이 없다. */
  | "UNAVAILABLE";

export type OverseasSellerAxisStatus = "CONFIRMED" | "UNCONFIRMED";

export type ProfitabilityAxisStatus = "JUDGEABLE" | "HOLD_COST" | "HOLD_MARKET" | "HOLD_BOTH";

export interface PriceAxisInput {
  costPriceKrw: number | null | undefined;
  costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED" | null | undefined;
  /** `domesticMarketSplit.basis` 그대로. 응답에 없으면 null. */
  domesticBasis: "EXACT" | "COMPARISON" | "NONE" | null | undefined;
  /** 일시 국내 참고가격 집계(`candidateDomesticPrice`) — 통화별 건수만 본다. */
  domesticReference: { byCurrency?: Record<string, { count: number }> | null } | null | undefined;
  /** 참고가격 기준 마진이 계산됐는가(`referenceProfitability.marginPercent != null`). */
  referenceMarginAvailable: boolean;
  /** TRUST-01D 가 국내 시장가에서 제외한 건수(영구 링크 + 일시 후보). */
  sourceIneligibleExcludedCount: number;
  /** 원상품 판매처의 시장별 관측(`sellerGlobalMarkets`). */
  sellerGlobalMarkets: ReadonlyArray<{ priceAmount: number | null }> | null | undefined;
  /** 일시 해외 판매처 가격 집계(`candidateOverseasPrice`). */
  overseasReference: { byCurrency?: Record<string, { count: number }> | null } | null | undefined;
}

export interface PriceAxisStatus {
  cost: CostAxisStatus;
  domesticMarket: DomesticMarketAxisStatus;
  overseasSeller: OverseasSellerAxisStatus;
  profitability: ProfitabilityAxisStatus;
}

const hasPricedCurrency = (
  summary: { byCurrency?: Record<string, { count: number }> | null } | null | undefined,
  currency?: string,
): boolean => {
  const by = summary?.byCurrency;
  if (!by) return false;
  return Object.entries(by).some(([c, v]) => (currency ? c === currency : true) && (v?.count ?? 0) > 0);
};

export function derivePriceAxes(input: PriceAxisInput): PriceAxisStatus {
  const cost: CostAxisStatus =
    input.costPriceKrw != null && input.costPriceKrw > 0
      ? "CONFIRMED"
      : input.costUnresolvedReason === "SOURCE_PRICE_NOT_VERIFIED"
        ? "SOURCE_PRICE_NOT_VERIFIED"
        : "UNCONFIRMED";

  const domesticMarket: DomesticMarketAxisStatus =
    input.domesticBasis === "EXACT" || input.domesticBasis === "COMPARISON"
      ? "AVAILABLE"
      : hasPricedCurrency(input.domesticReference, "KRW")
        ? "REFERENCE_ONLY"
        : input.sourceIneligibleExcludedCount > 0
          ? "SOURCE_INELIGIBLE"
          : "UNAVAILABLE";

  const overseasSeller: OverseasSellerAxisStatus =
    (input.sellerGlobalMarkets ?? []).some((m) => m.priceAmount != null && m.priceAmount > 0) ||
    hasPricedCurrency(input.overseasReference)
      ? "CONFIRMED"
      : "UNCONFIRMED";

  /**
   * 수익성의 시장 쪽 근거는 국내 시장가가 «섰거나», 참고가격 기준 마진이 이미 계산된 경우다.
   * 참고가격이 있어도 마진 근거(SAME 확정분)가 없으면 시장 근거로 치지 않는다.
   */
  const marketOk = domesticMarket === "AVAILABLE" || input.referenceMarginAvailable;
  const costOk = cost === "CONFIRMED";
  const profitability: ProfitabilityAxisStatus =
    costOk && marketOk ? "JUDGEABLE" : !costOk && !marketOk ? "HOLD_BOTH" : !costOk ? "HOLD_COST" : "HOLD_MARKET";

  return { cost, domesticMarket, overseasSeller, profitability };
}

/* ── 문구 ─────────────────────────────────────────────────────────────────── */

export const PRICE_AXES_HEADING = "가격 근거 상태";

export const COST_AXIS_LABEL = "해외 원가";
export const DOMESTIC_MARKET_AXIS_LABEL = "국내 시장가";
export const OVERSEAS_SELLER_AXIS_LABEL = "해외 판매처 가격";
export const PROFITABILITY_AXIS_LABEL = "수익성 판단";

export const COST_AXIS_COPY: Record<CostAxisStatus, string> = {
  CONFIRMED: "확인됨",
  SOURCE_PRICE_NOT_VERIFIED: "원본 가격을 검증하지 못해 확정하지 않음",
  UNCONFIRMED: "확인되지 않음",
};

export const DOMESTIC_MARKET_AXIS_COPY: Record<DomesticMarketAxisStatus, string> = {
  AVAILABLE: "확인됨",
  REFERENCE_ONLY: "확정된 국내 판매처 없음 · 참고가격만 확인",
  SOURCE_INELIGIBLE: "확인 가능한 국내 판매처 가격 없음 · 국내 판매처로 확인되지 않은 가격은 제외",
  UNAVAILABLE: "확인 가능한 국내 동일상품 가격 없음",
};

export const OVERSEAS_SELLER_AXIS_COPY: Record<OverseasSellerAxisStatus, string> = {
  CONFIRMED: "확인됨 · 국내 시장가로 쓰지 않음",
  UNCONFIRMED: "확인되지 않음",
};

export const PROFITABILITY_AXIS_COPY: Record<ProfitabilityAxisStatus, string> = {
  JUDGEABLE: "가능 · 원가와 국내 시장가가 모두 확인됨",
  HOLD_COST: "보류 · 해외 원가가 확정되지 않음",
  HOLD_MARKET: "보류 · 국내 시장가가 없어 국내 시장 기준 판단을 하지 않음",
  HOLD_BOTH: "보류 · 해외 원가와 국내 시장가가 모두 확인되지 않음",
};

/** 권장 판매가격 옆 경고 문장 — 원가 쪽이 비었을 때. 기존 문장(시장 쪽)과 나란히 둔다. */
export const RECOMMENDED_PRICE_COST_UNCONFIRMED_NOTE =
  "원본 가격 기준 계산값입니다 — 소싱 원가가 확정되지 않아 수익성은 아직 판단할 수 없습니다.";
/** 권장 판매가격 옆 경고 문장 — 원가와 시장 근거가 둘 다 비었을 때. */
export const RECOMMENDED_PRICE_BOTH_UNCONFIRMED_NOTE =
  "원본 가격 기준 계산값입니다 — 소싱 원가와 국내 시장가가 모두 확인되지 않아 수익성은 아직 판단할 수 없습니다.";

/**
 * 권장 판매가격 옆 경고 문장을 고른다.
 * - `market` : 기존 `RECOMMENDED_PRICE_UNVERIFIED_NOTE`(시장 근거 없음)를 쓴다
 * - `cost` / `both` : 이 파일의 문장을 쓴다
 * - `null` : 줄을 세우지 않는다(수익성을 판단할 근거가 이미 있다)
 */
export function recommendedPriceNoteKind(axes: PriceAxisStatus): "cost" | "market" | "both" | null {
  switch (axes.profitability) {
    case "JUDGEABLE":
      return null;
    case "HOLD_COST":
      return "cost";
    case "HOLD_MARKET":
      return "market";
    case "HOLD_BOTH":
      return "both";
  }
}
