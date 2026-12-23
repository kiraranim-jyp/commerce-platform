/**
 * N-4.03 Part 8(대표님 지시: "가격을 자동 변경하지 않는다. 추천만 한다") —
 * 4가지 기준가격을 계산한다. 이 함수는 값을 계산만 하고, 실제 판매가를
 * 바꾸는 어떤 부수효과도 없다(호출부가 UI에 "추천"으로만 보여주고, 실제
 * 적용은 PART 19 원칙대로 사람이 승인해야 한다).
 *
 * P-26(CPO 지시, 2026-09-03) — "10% 최소마진은 더 이상 절대 판매가 하한선이
 * 아니다"로 정책이 바뀌었다(CEO 승인 옵션 1). 기존에는 minimumPrice가
 * recommendedPrice의 강제 하한선이었다 — 시장가가 아무리 낮아도
 * `max(minimumPrice, ...)`로 항상 최소마진 이상을 추천했다. 실측(PèPè)에서
 * 이게 "국내 최저가 ₩258,000인데 ₩269,333을 추천"하는 비현실적 컨설팅을
 * 만들었다. 이제 세 기준가격의 역할을 분리한다:
 *  - targetPrice: 이상적인 목표(참고용, 하한선 아님)
 *  - domesticLowestPriceKrw(marketPrice): 실제 판매 가능 가격의 근거
 *  - totalCostKrw(landedCostKrw): 절대 손실 판단 기준(0% 마진 = 손익분기)
 * CASE A/B/C/D로 EXACT 동일상품 시장가와 착지원가를 비교해 실제로 "얼마에
 * 팔 수 있는지"를 판단한다 — COMPARISON/NONE(EXACT 아님)일 때는 시장경쟁
 * 추천 자체를 하지 않는다(CASE D, "시장 경쟁력 있음" 같은 확정적 표현 금지).
 *
 * ── MI-P0-COST-02(CEO 확정, 2026-09-21) — 손익은 Net, 마진 정보는 Gross 보존 ──
 *
 * 실측(Vernice, snapshot 6e2fa9a2): 착지원가 ₩232,424 · 국내 EXACT 최저가
 * ₩258,000 → CASE B 「손실 없이 판매 가능」 · 예상 마진 9.9%.
 * 그런데 예상 수수료 10% 를 빼면 **−₩224** 다. 손실이다.
 *
 * 원인은 CASE B/C 의 경계가 `landedCost`(수수료 미포함)였기 때문이다.
 * 「손실」은 셀러가 돈을 잃는지를 말하는 말이므로 **수수료를 뺀 뒤** 판단해야 한다.
 *
 * 🔴 그래서 바꾼 것은 «경계» 와 «추가 정보» 뿐이다:
 *    · 경계  marketPrice − 예상수수료 <= landedCost  →  CASE C(손실)
 *    · 추가  netProfitKrw · netMarginPercent
 *    · 보존  estimatedMarginPercent 는 여전히 Gross 다 — 덮어쓰지 않았다.
 *
 * 🔴 `expectedFeePercent` 를 주지 않으면 0 으로 동작한다 = 기존과 완전히 동일하다.
 *    (기존 호출부·테스트 무회귀)
 */
import { platformFeeKrwAt } from "./landed-cost";

export type MarketCaseCode = "A" | "B" | "C" | "D";

export interface PriceRecommendationInput {
  totalCostKrw: number;
  /** P-24(CPO 지시, 2026-09-02) — 이 함수 본문 어디에서도 실제로 쓰이지 않는
   * 필드였다. optional로 유지(기존 호출부 호환). */
  currentSellingPriceKrw?: number;
  domesticLowestPriceKrw: number | null;
  domesticAveragePriceKrw: number | null;
  /** P-26 — "동일상품 판별 근거"가 EXACT일 때만 domesticLowestPriceKrw를
   * 시장경쟁 판단(CASE A/B/C)에 쓴다. COMPARISON/NONE이면 CASE D(판단 보류) —
   * 검증되지 않은 유사상품 가격으로 "판매 가능/비추천"을 확정하지 않는다. */
  domesticBasis: "EXACT" | "COMPARISON" | "NONE";
  /** 참고용 목표 마진율(%) — 더 이상 추천가의 하한선이 아니다(P-26). */
  minimumMarginPercent: number;
  /** 목표로 삼는 마진율(%) — CASE A/D 계산과 참고 목표가에 쓰인다. */
  targetMarginPercent: number;
  /** P-13A(대표님/CPO 지시, 2026-08-31) — EXACT 시장가가 없을 때(CASE D)만
   * 참고치로 쓰는 2차 기준. "시장 경쟁 추천"이라고 부르지 않는다(CASE D). */
  brandMedianPriceKrw?: number | null;
  /**
   * MI-P0-COST-02 — «예상» 수수료율(%). 손익 경계와 Net 마진에만 쓴다.
   * 🔴 특정 채널의 실제 요율이 아니다. 생략하면 0 = 기존 동작 그대로.
   */
  expectedFeePercent?: number;
}

export interface PriceRecommendationResult {
  /** 참고용 — 최소 마진율 기준가(더 이상 recommendedPrice의 하한선이 아니다). */
  minimumPrice: number;
  /** 목표 마진율 기준 판매가(참고용 — 시장가와 무관하게 계산된 이상적 목표). */
  targetPrice: number;
  /** P-26 — CASE A/B/C/D 중 어느 경우인지. EXACT 시장가 vs 착지원가/목표가
   * 비교 결과. UI/판매판단 양쪽이 이 값 하나만 보고 일관되게 분기한다. */
  marketCase: MarketCaseCode;
  /** 최종 추천가 — CASE C(시장가 손실)/CASE D(EXACT 데이터 없음)에서는 억지
   * 추천가를 만들지 않고 null이다. CASE A는 목표마진 확보하며 시장가보다
   * 살짝 낮은 가격, CASE B는 시장가 그대로(목표마진 미달이어도 손실은 아님). */
  recommendedPrice: number | null;
  /** recommendedPrice 기준 실제 마진율(%) — CASE B처럼 목표(targetMarginPercent)에
   * 못 미쳐도 하드코딩하지 않고 항상 실제 계산값이다. CASE C/D는 null.
   *
   * 🔴 MI-P0-COST-02 — 이 값은 **Gross** 다(수수료 차감 «전»).
   *    (recommendedPrice − landedCost) / recommendedPrice. 의미를 바꾸지 않았다. */
  estimatedMarginPercent: number | null;
  /** MI-P0-COST-02 — 예상 수수료를 뺀 실제 손익(원). 손실이면 음수. CASE C/D는 null. */
  netProfitKrw: number | null;
  /** MI-P0-COST-02 — Net 마진율(%). (recommendedPrice − landedCost − 예상수수료) / recommendedPrice.
   * 🔴 「손실 없이 판매 가능」은 이 값(정확히는 netProfitKrw >= 0)으로 판단한다. */
  netMarginPercent: number | null;
  /** recommendedPrice가 실제로 어느 근거로 계산됐는지. */
  competitiveBasis: "DOMESTIC_LOWEST" | "BRAND_MEDIAN" | null;
  /** CASE D 전용 — brandMedianPriceKrw가 있을 때만 채워지는 참고치(확정
   * 추천가 아님, "시장 경쟁력 기반 추천"이라고 부르지 않는다). recommendedPrice와
   * 구분되는 별도 필드라 CASE A/B/C에서는 항상 null이다. */
  referencePriceKrw: number | null;
}

function priceForMargin(costKrw: number, marginPercent: number): number {
  const retainedRatio = 1 - marginPercent / 100;
  return retainedRatio > 0 ? Math.round(costKrw / retainedRatio) : costKrw;
}

/** 🔵 MI-CODE-01 ③ — 수수료 차감 후 마진이 `marginPercent` 가 되는 판매가. */
export function priceForNetMargin(costKrw: number, marginPercent: number, feePercent: number): number {
  const retainedRatio = 1 - (feePercent + marginPercent) / 100;
  return retainedRatio > 0 ? Math.round(costKrw / retainedRatio) : costKrw;
}

/** 판매가 기준 마진율 — packages/pricing 전역에서 쓰는 공식과 동일
 * ((판매가-원가)/판매가*100, price-decision.ts와 동일 분모).
 *
 * ══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **`export` 만 더했다**(CPO 승인 ②)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **바뀐 것은 가시성 한 글자다.** 공식 · 반환값 · 호출부 · CASE A~D **전부 변경 0**.
 * 🟢 왜 열었나 — 신규 「참고가격 기준 예상 마진율」 축이 **같은 공식** 을 써야 하는데
 *    `packages/pricing` 전체에 **export 된 마진 함수가 0** 이었다(전수 grep).
 *    🔴 CPO 가 「임의로 새 공식을 만들지 말라」 했으므로 **사본을 만들지 않고** 재사용한다 —
 *       그것이 그 지시를 지키는 **유일한 길** 이다(설계 문서 §2).
 * 🔴 **이 함수를 고치면 두 축이 같이 움직인다** — 고치기 전에 그 사실을 먼저 본다.
 */
export function marginPercentAt(priceKrw: number, costKrw: number): number {
  return Number((((priceKrw - costKrw) / priceKrw) * 100).toFixed(1));
}

/**
 * 🔵 MI-MARGIN-01(CPO 2026-12-23) — **수수료 차감 후** 마진율. 셀러 화면의 「기본 예상 마진」 owner.
 *    (판매가 − 착지원가 − 예상수수료) / 판매가. 수수료는 `platformFeeKrwAt` 그대로(사본 0).
 * 🔴 `computePriceRecommendation` 의 `netMarginPercent` 와 **같은 식** 이다 — 그 함수도 이것을 부른다.
 */
export function netMarginPercentAt(priceKrw: number, costKrw: number, feePercent: number): number {
  return Number((((priceKrw - costKrw - platformFeeKrwAt(priceKrw, feePercent)) / priceKrw) * 100).toFixed(1));
}

/**
 * 🔵 MI-MARGIN-01 — 셀러 화면이 쓰는 「예상 마진」 하나. 수수료율을 알면 수수료 차감 후,
 *    모르면 기존(차감 전) 값이다 — 어느 쪽인지 `feeDeducted` 로 같이 돌려준다(이름을 거짓으로 붙이지 않게).
 */
export function sellerMarginAt(
  priceKrw: number,
  costKrw: number,
  feePercent: number | null | undefined,
): { percent: number; feeDeducted: boolean } {
  return feePercent != null
    ? { percent: netMarginPercentAt(priceKrw, costKrw, feePercent), feeDeducted: true }
    : { percent: marginPercentAt(priceKrw, costKrw), feeDeducted: false };
}

export function computePriceRecommendation(
  input: PriceRecommendationInput,
): PriceRecommendationResult {
  const minimumPrice = priceForMargin(input.totalCostKrw, input.minimumMarginPercent);
  /**
   * 🔵🔵 MI-CODE-01 ③ / D5(CPO 확정 2026-12-24) — **목표 판매가 = 도착원가 / (1 − 수수료 − 목표마진).**
   *    셀러 화면의 마진은 «수수료 차감 후» 다 ⟹ 목표 판매가도 같은 기준이어야 그 가격에서 계산한
   *    순마진이 목표 마진과 같다(예전 `C/(1−m)` 은 수수료 10% 에서 순마진 ≈ 2% 였다).
   *    CASE A/B 경계(`marketPrice >= targetPrice`)도 이 값을 쓴다. 수수료율·CASE 정책 자체는 불변.
   *    🟢 `computePriceBreakdown.suggestedPriceKrw` 와 **같은 식** 이다.
   */
  const targetPrice = priceForNetMargin(input.totalCostKrw, input.targetMarginPercent, input.expectedFeePercent ?? 0);
  const landedCost = input.totalCostKrw;

  // CASE D — EXACT 동일상품 시장가가 없다(COMPARISON만 있거나 아예 없음).
  // 검증되지 않은 유사상품 가격으로 "시장 경쟁력 있음/판매 비추천"을 확정하지
  // 않는다 — brandMedianPriceKrw가 있으면 참고치만 낸다(competitiveBasis로
  // "BRAND_MEDIAN"임을 명시해 시장가 기반 추천과 구분).
  if (input.domesticBasis !== "EXACT" || input.domesticLowestPriceKrw == null) {
    if (input.brandMedianPriceKrw != null) {
      const brandCeiling = Math.round(input.brandMedianPriceKrw * 0.95);
      return {
        minimumPrice,
        targetPrice,
        marketCase: "D",
        recommendedPrice: null,
        estimatedMarginPercent: null,
        netProfitKrw: null,
        netMarginPercent: null,
        competitiveBasis: "BRAND_MEDIAN",
        referencePriceKrw: Math.min(targetPrice, brandCeiling),
      };
    }
    return {
      minimumPrice,
      targetPrice,
      marketCase: "D",
      recommendedPrice: null,
      estimatedMarginPercent: null,
      netProfitKrw: null,
      netMarginPercent: null,
      competitiveBasis: null,
      referencePriceKrw: null,
    };
  }

  const marketPrice = input.domesticLowestPriceKrw;
  const feePercent = input.expectedFeePercent ?? 0;
  /** MI-P0-COST-02 — 수수료까지 뺀 실제 손익. 「손실」은 이 값으로 판단한다. */
  const netProfitAt = (priceKrw: number) =>
    priceKrw - landedCost - platformFeeKrwAt(priceKrw, feePercent);
  const netMarginAt = (priceKrw: number) => netMarginPercentAt(priceKrw, landedCost, feePercent);

  // CASE C — 시장가로 팔면 손실이다. 억지 추천가를 만들지 않는다(recommendedPrice: null).
  //
  // 🔴 MI-P0-COST-02 — 경계가 `marketPrice <= landedCost` 였다. 수수료를 빼지
  //    않았기 때문에 Vernice(₩258,000 vs 착지원가 ₩232,424)가 CASE B 로 가서
  //    「손실 없이 판매 가능」이라고 말했다. 실제로는 수수료 ₩25,800 을 빼면
  //    −₩224 다. 셀러가 돈을 잃는지가 「손실」의 뜻이므로 수수료를 뺀 뒤 판단한다.
  //    expectedFeePercent 가 0(미지정)이면 이 식은 예전 경계와 «완전히 동일» 하다.
  if (netProfitAt(marketPrice) <= 0) {
    return {
      minimumPrice,
      targetPrice,
      marketCase: "C",
      recommendedPrice: null,
      estimatedMarginPercent: null,
      netProfitKrw: null,
      netMarginPercent: null,
      competitiveBasis: "DOMESTIC_LOWEST",
      referencePriceKrw: null,
    };
  }

  // CASE A — 시장가에서도 목표마진을 확보할 수 있다. 목표가를 하한으로,
  // 시장가보다 살짝(1%) 낮은 값을 상한 기준으로 잡는다(불필요한 덤핑 금지 —
  // 시장가 근접까지만 내려간다).
  if (marketPrice >= targetPrice) {
    const recommendedPrice = Math.max(targetPrice, Math.round(marketPrice * 0.99));
    return {
      minimumPrice,
      targetPrice,
      marketCase: "A",
      recommendedPrice,
      estimatedMarginPercent: marginPercentAt(recommendedPrice, landedCost),
      netProfitKrw: netProfitAt(recommendedPrice),
      netMarginPercent: netMarginAt(recommendedPrice),
      competitiveBasis: "DOMESTIC_LOWEST",
      referencePriceKrw: null,
    };
  }

  // CASE B — 착지원가 < 시장가 < 목표가. 시장가로 팔면 목표마진에는 못
  // 미치지만 손실은 아니다. 10% 최소마진 하한선 때문에 시장가보다 비싼
  // 가격을 추천하지 않는다(P-26 핵심 정책 변경) — 시장가를 그대로 권장한다.
  const recommendedPrice = marketPrice;
  return {
    minimumPrice,
    targetPrice,
    marketCase: "B",
    recommendedPrice,
    estimatedMarginPercent: marginPercentAt(recommendedPrice, landedCost),
    netProfitKrw: netProfitAt(recommendedPrice),
    netMarginPercent: netMarginAt(recommendedPrice),
    competitiveBasis: "DOMESTIC_LOWEST",
    referencePriceKrw: null,
  };
}
