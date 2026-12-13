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
/** 🔵 D5 — 역산 owner 는 하나다(사본 금지 · breakdown.ts 의 그 함수를 그대로 쓴다). */
import { priceForNetMargin } from "./breakdown";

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
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **D6 — 「계산 기준」을 값으로 내보낸다**(CPO 확정 2026-12-08)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **고치는 결함** — 화면이 「수수료 차감 후」를 말할 수 없었다. `netProfitKrw`·
   *    `netMarginPercent` 는 이미 응답에 실리는데 **그 수수료율이 어디에도 없어서**
   *    셀러는 23.3% 가 «무엇을 뺀» 값인지 알 수 없었다.
   * 🟢 그래서 **적용된 수수료율을 그대로 되돌려준다**(새 계산 0 · 입력의 반사).
   * 🔴 「특정 채널의 실제 요율」이 아니다 — `expectedFeePercent` 라는 이름 그대로 «예상» 이다.
   */
  appliedFeePercent: number;
  /**
   * 🔴🔴 **목표/최소 마진이 어느 기준인지** — D5 로 **순마진(수수료 차감 후)** 으로 통일됐다.
   *    🟢 화면이 이 값을 읽어 「수수료 차감 후 기준」이라고 말한다.
   * 🔴 상수처럼 보이지만 **칸으로 내보낸다** — 기준이 바뀌면 화면이 **같이** 바뀌어야 하고,
   *    문구 쪽에 기준을 **복제해 적으면** 둘이 어긋난다(이 리포가 반복해 밟은 함정).
   * 🔴 `estimatedMarginPercent` 는 이 기준이 **아니다** — 그 값은 **gross** 다(위 주석).
   */
  marginBasis: "NET_AFTER_FEE";
}

/**
 * 🔵🔵 D5(CPO 확정 2026-12-08) — **`priceForMargin`(수수료 미포함 역산)을 지웠다.**
 *
 * 🔴 그 함수가 `minimumPrice`·`targetPrice` 를 **수수료 없이** 역산해서,
 *    같은 패키지의 `suggestedPriceKrw`(수수료 포함)와 **₩26,786 어긋났다**.
 *    목표 마진은 **순마진 기준** 으로 통일됐으므로 역산 owner 는
 *    `priceForNetMargin`(breakdown.ts) **하나** 다.
 * 🔴 **되살리지 않는다** — 남겨 두면 다음 사람이 다시 수수료 없는 역산을 쓴다.
 *    gross 마진이 필요하면 `marginPercentAt`(아래)을 쓴다(역산이 아니라 정산이다).
 */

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

export function computePriceRecommendation(
  input: PriceRecommendationInput,
): PriceRecommendationResult {
  /**
   * 🔵🔵 D5 — 수수료율을 **역산보다 먼저** 확정한다. 전에는 이 값을 CASE C 직전
   *    (`netProfitAt` 바로 위)에서야 읽었고, 그래서 그 위의 두 역산이 수수료를
   *    **볼 수 없었다**. 🔴 `?? 0` 이라 수수료를 주지 않는 호출부는 기존과 동일하다.
   */
  const feePercent = input.expectedFeePercent ?? 0;
  /**
   * 🔵🔵 **D6 — 계산 기준을 결과에 싣는다**(CPO 확정 2026-12-08).
   *
   * 🔴 본문은 **D5 그대로** 다(`computeCaseResult`). 두 칸을 여기서 더하므로
   *    **CASE 분기 5곳을 각각 고치지 않는다** — 손으로 다섯 번 적으면 한 곳을
   *    빠뜨리고, 그 CASE 만 기준을 말하지 못한다.
   */
  return {
    ...computeCaseResult(input, feePercent),
    appliedFeePercent: feePercent,
    marginBasis: "NET_AFTER_FEE",
  };
}

/**
 * 🔴 D6 — **D5 의 본문 그대로** 다. 반환에서 기준 두 칸만 빠져 있고, 그 둘은
 *    위 래퍼가 더한다. 🔴 CASE 판정·금액·마진 계산은 **한 글자도 바뀌지 않았다**.
 */
function computeCaseResult(
  input: PriceRecommendationInput,
  feePercent: number,
): Omit<PriceRecommendationResult, "appliedFeePercent" | "marginBasis"> {
  /**
   * 🔴 **둘 다 「순마진」 기준이다**(CPO 정책) — 수수료를 뺀 뒤에도 그 마진이 남는
   *    판매가다. `minimumPrice` 는 최소 순마진, `targetPrice` 는 목표 순마진.
   * 🔴 그래서 `targetPrice` 에서 팔면 `netMarginPercent == targetMarginPercent` 가
   *    «정확히» 성립한다 — 「목표 20% 인데 실제로는 10%」가 더 이상 나오지 않는다.
   */
  const minimumPrice = priceForNetMargin(input.totalCostKrw, input.minimumMarginPercent, feePercent);
  const targetPrice = priceForNetMargin(input.totalCostKrw, input.targetMarginPercent, feePercent);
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
  /**
   * 🔵 D5 — `feePercent` 선언을 함수 머리로 **옮겼다**(중복 선언 제거). 같은 값을
   *    역산과 손익이 **함께** 쓴다 ⟹ 수수료 정의가 갈릴 자리가 없다.
   * 🔴 MI-P0-COST-02 — 수수료까지 뺀 실제 손익. 「손실」은 이 값으로 판단한다.
   *    🔴 수수료는 **여기서 한 번만** 차감된다(역산은 가격을 올리는 쪽이고 이중
   *       차감이 아니다 — `netProfitAt(targetPrice)/targetPrice == targetMargin`).
   */
  const netProfitAt = (priceKrw: number) =>
    priceKrw - landedCost - platformFeeKrwAt(priceKrw, feePercent);
  const netMarginAt = (priceKrw: number) =>
    Number(((netProfitAt(priceKrw) / priceKrw) * 100).toFixed(1));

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
