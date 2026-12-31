import { sellerDecisionStateFromUnifiedDecision, type UnifiedPriceDecision } from "./unified-price-decision";
import type { SellabilityResult } from "./sellability";

/**
 * 🔵 MI-CONSISTENCY-02 ② — 마진이 «어느 판매가격» 에서 계산됐는지 같이 적는다.
 * 🔴 셀러 화면의 등록 가격(권장 판매가격)과 다른 가격이므로 기준 없이 두면 그 옆 금액의 마진으로 읽힌다.
 */
function marginReason(r: {
  recommendedPrice: number | null;
  estimatedMarginPercent: number | null;
  netMarginPercent?: number | null;
}): string {
  /** 🔵 MI-MARGIN-01 — 수수료 차감 후 값이 있으면 그것이 기본 예상 마진이다. */
  const base =
    r.netMarginPercent != null ? `수수료 차감 후 예상 마진 ${r.netMarginPercent}%` : `예상 마진 ${r.estimatedMarginPercent}%`;
  return r.recommendedPrice != null && r.recommendedPrice > 0
    ? `${base} (국내 최저가에 맞춘 판매가 기준)`
    : base;
}

/**
 * P-8(대표님 지시, 2026-08-30) — "서로 독립된 판단 엔진이 같은 화면에서 각자
 * 결론을 표시하면서 상반된 메시지가 동시에 노출되는 문제"를 고친다. 이 파일은
 * 새 가격/매칭 판정을 만들지 않는다 — sellerDecisionStateFromUnifiedDecision과
 * computeSellability가 이미 계산해 낸 값을 어떤 우선순위로 "대표 판단 하나"로
 * 노출할지만 정하는 순수 Presentation Layer다.
 *
 * 왜 두 엔진 중 하나를 우선순위로 고르는가 — market-intelligence.ts 실측 확인:
 * decision/sellerAction/unifiedDecision은 전부 currentSellingPriceKrw(셀러가
 * 확정한 판매가)가 있어야만 값을 낸다. 하지만 현재 프로덕션에는 이 값이 채워진
 * 스냅샷이 사실상 없다(등록 완료 상품도 null) — 그래서 computeSellability(국내
 * 평균가를 잠정 기준으로 참고하는, 판매가 없이도 동작하는 유일한 엔진)가 실제로는
 * 대부분의 경우 유일하게 쓸 수 있는 신호다. sellingPriceKrw가 있으면(드묾) 더
 * 정밀한 unifiedDecision을 우선한다 — 있는 정보를 무시하지 않는다.
 *
 * P-9-B(대표님 지시, 2026-08-30) — "국내 동일상품 없음 = 판단 불가"라는 철학을
 * 버린다. computeSellability()는 costPriceKrw가 없으면 UNKNOWN을, costPriceKrw는
 * 있는데 국내 동일상품만 없으면 YELLOW를 낸다(sellability.ts 44행 이후 순서:
 * cost 없음을 먼저 걸러내므로 YELLOW에 도달했다는 것 자체가 "비용은 이미
 * 안다"는 뜻) — 이 두 갈래는 지금까지 이 파일에서 똑같이 NEEDS_INFO로
 * 뭉뚱그려져 있었다(P-9 STEP 2 조사에서 확인된 실제 버그). 이제 명확히
 * 분리한다: YELLOW → MARKET_OPPORTUNITY(경쟁 데이터는 없지만 비용 계산은
 * 가능 = 신규/독점 판매 기회일 수 있음), UNKNOWN → NEEDS_INFO(비용 자체를
 * 모름 = 정말 계산할 수 없음). "국내에 없어서 기회"와 "수요가 없어서 없는
 * 것"을 시스템이 구분할 수 없다는 점은 문구에서 단정하지 않는다("독점
 * 상품입니다" 같은 표현 금지, "확인하지 못했습니다" 정도로만 표현).
 */
/**
 * P-23(CPO 지시, 2026-09-02) — P-22에서 "동일상품"/"비교상품" 문구는 basis에
 * 따라 갈랐지만, 코드/아이콘(🟢 READY)은 그대로 두었다. CPO 지적: COMPARISON
 * (식별자 없이 상품명만 유사) 기준으로도 마진만 맞으면 여전히 🟢 "판매
 * 추천"으로 보인다 — "동일상품 검증 완료"와 "시장 참고가만 있음"의 신뢰도
 * 차이를 화면이 구분하지 않는다. basis가 EXACT가 아니면(COMPARISON/NONE)
 * READY로 확정하지 않고 REVIEW_MATCH(🟡)로 낮춘다 — 마진 계산 자체는
 * 그대로 두고 "동일상품 근거가 약하다"는 사실만 등급에 반영한다(새 마진
 * 판정 아님).
 */
export type RepresentativeVerdictCode = "READY" | "REVIEW_MATCH" | "REVIEW_PRICE" | "MARKET_OPPORTUNITY" | "NEEDS_INFO" | "HOLD";

export interface RepresentativeVerdict {
  code: RepresentativeVerdictCode;
  icon: "🟢" | "🟡" | "🟣" | "🟠" | "🔴";
  title: string;
  description: string;
  /** 최소 1개 이상 — 새 문구를 지어내지 않고 기존 엔진의 reason/margin 값을
   * 그대로 재사용해서 만든다(단, MARKET_OPPORTUNITY는 컨설팅 톤으로 재서술 —
   * 판정 자체(YELLOW라는 사실)는 그대로 두고 표현만 바꾼다). */
  reasons: string[];
}

export interface RepresentativeVerdictInput {
  /** null이거나 verdict가 없으면(=판매가 미확정) Priority 2(sellability)로 폴백한다. */
  unifiedDecision: Pick<UnifiedPriceDecision, "verdict" | "dataCompleteness" | "marginPercent" | "missingComponents"> | null;
  sellability: Pick<SellabilityResult, "level" | "estimatedMarginPercent" | "reason">;
  /** domesticCompetition.sellerCount > 0 — summarizeDomesticMarket이 이미 낸 값,
   * 새로 판정하지 않는다. */
  domesticMatched: boolean;
  domesticSellerCount: number;
  /** P-22(CPO 지시, 2026-09-02) — 실측(Bobo Choses: COMPARISON만 있는데 화면
   * 문구는 "동일상품 가격을 확인했다"고 표시되는 버그)으로 발견. domesticMatched만
   * 보고 문구를 정하면 EXACT/COMPARISON을 구분하지 못한다. summarizeDomesticMarketSplit()이
   * 이미 계산한 basis를 그대로 받아 문구만 분기한다 — 새 판정 로직 아님. */
  domesticBasis: "EXACT" | "COMPARISON" | "NONE";
  /** P-26(CPO 지시, 2026-09-03) — computePriceRecommendation()이 이미 CASE
   * A/B/C/D를 계산해 낸다(packages/pricing/src/price-recommendation.ts). 이
   * 파일(대표 판단 압축 레이어)이 recommendedPrice/domesticLowestPriceKrw/
   * landedCostKrw를 다시 비교해서 같은 판정을 중복 계산하지 않는다 — marketCase
   * 하나만 받아서 그대로 신뢰한다("추천가와 컨설팅 문구 단일화", CPO Sprint 6). */
  marketCase?: "A" | "B" | "C" | "D" | null;
  /** 판정 이유 문장에 실제 숫자를 넣기 위한 값들 — 새 계산 없이 이미 계산된
   * recommendation 결과와 원본 원가/시장가를 그대로 재사용한다. */
  recommendation?: { recommendedPrice: number | null; estimatedMarginPercent: number | null; netMarginPercent?: number | null } | null;
  domesticLowestPriceKrw?: number | null;
  landedCostKrw?: number | null;
}

const VERDICT_COPY: Record<RepresentativeVerdictCode, { icon: RepresentativeVerdict["icon"]; title: string; description: string }> = {
  READY: {
    icon: "🟢",
    title: "판매 진행 추천",
    description: "국내 시장에서 동일상품 가격을 확인했습니다. 현재 비용 기준으로 예상 수익성이 확보됩니다.",
  },
  REVIEW_MATCH: {
    icon: "🟡",
    title: "조건부 판매 검토",
    description: "동일상품은 확인되지 않았습니다. 비교상품(참고용) 시장가격을 참고한 예상 판매가입니다.",
  },
  REVIEW_PRICE: {
    icon: "🟡",
    title: "가격 전략 재검토 추천",
    description: "국내 경쟁 가격은 확인됐지만 현재 비용 기준으로 목표 수익성이 부족합니다.",
  },
  MARKET_OPPORTUNITY: {
    icon: "🟣",
    title: "시장 진입 기회",
    description:
      "국내에서 동일상품 판매 사례를 아직 확인하지 못했습니다. 경쟁 가격 데이터는 부족하지만, 현재 원가와 예상 비용 기준으로 수익성은 계산할 수 있습니다.",
  },
  NEEDS_INFO: {
    icon: "🟠",
    title: "추가 정보가 필요합니다",
    // MI-COST-POLICY-1(대표님 결정, 2026-09-12) — "관세/부가세"를 뺐다. 구매자
    // 부담이라 계산에 들어가지 않는 값을 "필요한 정보"라고 말하면, 셀러는
    // 이제 아무도 요구하지 않는 숫자를 찾아 헤매게 된다.
    description: "원가, 국제 배송비, 국내 배송원가 등 실제 계산에 필요한 정보가 없습니다.",
  },
  HOLD: {
    icon: "🔴",
    title: "판매 조건 재검토 필요",
    description: "현재 비용과 가격 조건에서는 예상 수익이 마이너스입니다. 판매가 또는 매입 조건을 조정한 뒤 다시 검토하는 것을 권장합니다.",
  },
};

function domesticReason(input: RepresentativeVerdictInput): string {
  if (!input.domesticMatched) return "국내 동일상품을 자동으로 찾지 못함";
  if (input.domesticBasis === "EXACT") return `국내 동일상품 ${input.domesticSellerCount}곳에서 가격 확인됨`;
  // COMPARISON(식별자 근거 없이 상품명/브랜드만 유사한 후보) 기준이면 "동일상품"이라고
  // 말하지 않는다 — 참고용 시장가격이라는 사실을 그대로 전달한다.
  return `국내 동일상품은 확인되지 않음 — 비교상품(참고용) ${input.domesticSellerCount}곳 시장가격 기준`;
}

/** P-23 — REVIEW_MATCH는 basis===EXACT가 아닐 때만 등장하므로(마진 자체는
 * READY와 동일하게 통과) COMPARISON과 NONE을 구분해서 설명한다. NONE인데
 * "비교상품(참고용)"이라고 말하면 존재하지 않는 비교가격을 있는 것처럼
 * 말하는 것이므로(도메스틱 매칭이 아예 없는 경우) 절대 같은 문구를 쓰지
 * 않는다. */
function reviewMatchDescription(basis: RepresentativeVerdictInput["domesticBasis"]): string {
  if (basis === "COMPARISON") return VERDICT_COPY.REVIEW_MATCH.description;
  return "국내 시장가격을 확인하지 못했습니다. 원가 기준으로만 계산된 예상값이니 등록 전 시장가격을 직접 확인하는 것을 권장합니다.";
}

/** P-24 Sprint 5-7 / P-25 Sprint 4/6 / P-26(CPO 지시, 2026-09-03) — 🟢로
 * 확정되려는 판정(READY/MARKET_OPPORTUNITY)만 마지막에 한 번 더 검사한다.
 * computePriceRecommendation()이 이미 계산한 marketCase(A/B/C/D)를 그대로
 * 신뢰한다 — 이 파일에서 가격을 다시 비교하지 않는다(P-26 핵심: 추천가
 * 계산과 판매 판단이 서로 다른 곳에서 각자 판정을 내지 않게 단일화). */
function applyMarketCaseGuard(verdict: RepresentativeVerdict, input: RepresentativeVerdictInput): RepresentativeVerdict {
  if (verdict.code !== "READY" && verdict.code !== "MARKET_OPPORTUNITY") return verdict;
  if (input.marketCase == null) return verdict;

  // CASE A — 시장가에서도 목표마진 확보 가능. 그대로 🟢 유지.
  // CASE D — EXACT 시장가 자체가 없다. 이 분기에 도달했다는 것 자체가 이미
  // domesticBasis===EXACT(READY 경로)이거나 MARKET_OPPORTUNITY(NONE, 이미
  // CONDITIONAL로 매핑됨)이므로 별도 처리가 필요 없다.
  if (input.marketCase === "A" || input.marketCase === "D") return verdict;

  if (input.marketCase === "C") {
    /**
     * ════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 MI-SELLER-PRICE-RECOMMENDATION-VALIDATION-1 — **이 문장이 거짓이었다**
     * ════════════════════════════════════════════════════════════════════════
     *
     * 🔴🔴 **운영 실데이터에서 숫자가 문장을 반증했다**(읽기 전용 측정 2026-11-11):
     * ```
     * Bobo Choses(원상품 ₩177,900 KRW) 착지원가 **189,900** · 국내 최저가 **202,000** → CASE C
     * 전 문장: 「국내 최저가 ₩202,000가 착지원가 ₩189,900보다 **낮아** …」  🔴 **202,000 > 189,900**
     * ```
     * 🔴 원인은 **CASE C 의 경계가 옮겨졌는데 이 문장이 안 따라온 것** 이다 —
     *    `MI-P0-COST-02` 가 손익 경계를 `marketPrice <= landedCost` 에서
     *    **`netProfitAt(marketPrice) <= 0`**(= 수수료까지 뺀 값)으로 바꿨다.
     *    ⟹ 최저가가 원가보다 **높아도** CASE C 가 될 수 있고, 그때 이 문장은 거짓이다.
     * 🟢 그래서 **두 모양을 가른다.** 🔴 판정·CASE·추천가는 **한 글자도** 바뀌지 않는다 —
     *    바뀌는 것은 **셀러가 읽는 사유 한 줄** 이다.
     * 🔴 수수료 **금액을 적지 않는다** — 이 입력에 그 값이 없다(CASE C 는 `netProfitKrw`
     *    가 `null` 이다). 없는 숫자를 만들지 않고 **사실만** 적는다.
     */
    const lossReason =
      input.domesticLowestPriceKrw != null && input.landedCostKrw != null
        ? input.domesticLowestPriceKrw <= input.landedCostKrw
          ? `국내 최저가 ₩${input.domesticLowestPriceKrw.toLocaleString()}가 착지원가 ₩${input.landedCostKrw.toLocaleString()}보다 낮아 시장가로 팔면 손해입니다`
          : `국내 최저가 ₩${input.domesticLowestPriceKrw.toLocaleString()}에서 착지원가 ₩${input.landedCostKrw.toLocaleString()}와 예상 수수료를 빼면 남지 않습니다`
        : "국내 시장가로 판매하면 착지원가를 회수하지 못합니다";
    return {
      ...VERDICT_COPY.HOLD,
      code: "HOLD",
      reasons: [...verdict.reasons, lossReason],
    };
  }

  /**
   * ════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-SELLER-POLICY-A — **목표마진 미달이면 «판매 비추천» 이다**(CEO 승인 2026-11-08)
   * ════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **정책이 바뀐 자리다. 문자열 교체가 아니라 제품 정책 변경이다.**
   * ```
   * 전   CASE B → REVIEW_PRICE → **CONDITIONAL**(조건부 판매)
   *      근거: 「손실 없이 판매 가능」 — 즉 **손실 여부** 만으로 판매 가능성을 판단했다
   * 후   CASE B → **HOLD** → **NOT_RECOMMENDED**(판매 비추천)
   *      근거: 「현재 시장가격으로는 **목표마진을 달성할 수 없다**」
   * ```
   * 🔴 CEO: 「손실이 없더라도 목표마진을 달성할 수 없다면 판매를 추천하지 않는다」.
   *
   * 🔴🔴 **`VERDICT_COPY.HOLD.description` 을 그대로 쓰지 않는다.** 그 문장은
   *    「예상 수익이 **마이너스**입니다」인데 CASE B 는 **손실이 아니다**(C 가 손실이다).
   *    그대로 쓰면 **화면이 거짓말한다** ⟹ 🟢 B 전용 설명으로 **덮어쓴다**
   *    (`REVIEW_MATCH` 가 `description` 을 덮는 것과 **같은 선례** 다).
   * 🔴 바뀌지 않는 것 — `targetPrice`·`landedCost`·`netProfitAt` **공식 0** ·
   *    CASE **A · C · D 판정 0** · 추천 판매가격 **A(원가 역산)의 계산·표시·적용 경로 0**.
   * 🔴 **추천가를 시장 최저가로 낮춰 표시하지 않는다**(CEO 명시 금지).
   */
  const marketPriceText = input.domesticLowestPriceKrw != null ? `₩${input.domesticLowestPriceKrw.toLocaleString()}` : "국내 시장가";
  const marginText =
    input.recommendation?.netMarginPercent != null
      ? ` — 수수료 차감 후 예상 마진 약 ${input.recommendation.netMarginPercent}%`
      : input.recommendation?.estimatedMarginPercent != null
        ? ` — 예상 마진 약 ${input.recommendation.estimatedMarginPercent}%`
        : "";
  const gapReason = `${MARGIN_SHORTFALL_REASON_PREFIX} ${marketPriceText}${marginText}`;
  return {
    ...VERDICT_COPY.HOLD,
    /** 🔴 손실 문장을 쓰지 않는다 — B 는 손실이 아니라 **목표마진 미달** 이다. */
    description: MARGIN_SHORTFALL_DESCRIPTION,
    code: "HOLD",
    reasons: [...verdict.reasons, gapReason],
  };
}

/** 🔴 정책 A 의 어휘 owner — 화면·계약이 **이 상수** 를 쓴다(사본 0 · 문구 드리프트 0). */
export const MARGIN_SHORTFALL_DESCRIPTION =
  "현재 시장가격으로는 목표마진을 달성하기 어렵습니다. 손실은 나지 않지만 목표 수익성에 미치지 못해 판매를 추천하지 않습니다.";
export const MARGIN_SHORTFALL_REASON_PREFIX = "현재 시장가격으로는 목표마진을 달성하기 어렵습니다 — 국내 최저가";

/**
 * 🔴🔴 **MI-SELLER-POLICY-A — 여기 있던 CASE B 의 `REVIEW_PRICE` 반환을 «지웠다».**
 *    남겨 두면 다음 사람이 그 분기를 **되살릴 자리** 가 된다(WU-141-R3 가
 *    「계산해 두고 아무도 읽지 않는 자리」를 지운 것과 같은 이유).
 * 🟢 `REVIEW_PRICE` 코드 자체는 **살아 있다** — `deriveBaseVerdict` 의
 *    `ADJUST`/`RED` 경로가 쓴다(그 경로의 의미는 바뀌지 않았다).
 */

/** YELLOW 사유 — 국내 동일상품 후보를 «찾지 못했을 때» 의 문장. */
export const NO_DOMESTIC_SAME_FOUND_REASON = "국내 자동 검색 기준 동일상품 판매 사례를 확인하지 못했습니다";

/**
 * 🔵 MI-UI-CONSISTENCY-02 — 국내 동일상품 후보를 찾았지만 가격 집계 조건(등록 판매처 · 식별 근거 ·
 *    30일 이내 관측)을 충족하지 못해 국내 가격 비교에서 뺀 경우의 문장. 찾지 못한 것과 다르다.
 */
export function domesticSameExcludedReason(count: number): string {
  return `국내 동일상품 후보 ${count}곳을 찾았지만 가격 집계 조건을 충족하지 않아 국내 가격 비교에는 쓰지 않았습니다 — 제외 사유는 국내 판매처 목록에서 확인하세요`;
}

/**
 * 🔵 MI-DOMESTIC-STATE-01(CPO 2026-12-31) — 국내 동일상품 링크는 있는데 가격을 확인하지 못한 경우의 문장.
 *    접근 제한(보안 확인 페이지)이면 그 사실을 말한다. 찾지 못한 것과도, 집계에서 뺀 것과도 다르다.
 */
export function domesticSameWithoutPriceReason(count: number, accessBlocked: boolean): string {
  return accessBlocked
    ? `국내 동일상품 ${count}곳을 확인했지만 판매처 접근 제한으로 가격을 확인하지 못해 국내 가격 비교에는 쓰지 않았습니다`
    : `국내 동일상품 ${count}곳을 확인했지만 가격 정보가 없어 국내 가격 비교에는 쓰지 않았습니다`;
}

export function deriveRepresentativeSellerVerdict(input: RepresentativeVerdictInput): RepresentativeVerdict {
  return applyMarketCaseGuard(deriveBaseVerdict(input), input);
}

function deriveBaseVerdict(input: RepresentativeVerdictInput): RepresentativeVerdict {
  // Priority 1 — 판매가가 확정된 경우 sellerDecisionStateFromUnifiedDecision()의
  // 기존 5-state 판단을 그대로 옮긴다(재계산 없음).
  if (input.unifiedDecision?.verdict != null) {
    const state = sellerDecisionStateFromUnifiedDecision(input.unifiedDecision);
    const reasons = [domesticReason(input)];
    if (input.unifiedDecision.marginPercent.value != null) {
      reasons.push(`예상 마진 ${input.unifiedDecision.marginPercent.value}%`);
    }
    if (input.unifiedDecision.dataCompleteness === "INCOMPLETE" && input.unifiedDecision.missingComponents.length > 0) {
      reasons.push(`확인되지 않은 비용: ${input.unifiedDecision.missingComponents.join(", ")}`);
    }
    let code: RepresentativeVerdictCode =
      state.code === "READY"
        ? "READY"
        : state.code === "ADJUST"
          ? "REVIEW_PRICE"
          : state.code === "NOT_RECOMMENDED"
            ? "HOLD"
            : "NEEDS_INFO"; // NEEDS_COST_INFO | UNKNOWN — 여기선 여전히 "비용 계산 자체가 불완전"이라는 뜻
    // P-23 — 마진이 통과해도(READY) basis가 EXACT가 아니면 동일상품이
    // 검증된 게 아니므로 REVIEW_MATCH로 낮춘다.
    if (code === "READY" && input.domesticBasis !== "EXACT") code = "REVIEW_MATCH";
    const description = code === "REVIEW_MATCH" ? reviewMatchDescription(input.domesticBasis) : VERDICT_COPY[code].description;
    return { ...VERDICT_COPY[code], description, code, reasons };
  }

  // Priority 2 — 판매가 미확정(현재 프로덕션 대부분) 시 computeSellability()의
  // 국내 평균가 잠정 기준 판단을 그대로 옮긴다.
  if (input.sellability.level === "GREEN") {
    const reasons = [domesticReason(input)];
    // P-29(CPO 지시, 2026-09-03) — "예상 마진" 표시는 recommendation.estimatedMarginPercent
    // 하나만 쓴다. sellability.estimatedMarginPercent(국내 평균가 기준, 국제배송비
    // 미포함)를 그대로 노출하면 같은 화면의 Market Intelligence 카드(recommendation
    // 기준, 배송비 포함)와 서로 다른 "예상 마진" 숫자가 동시에 보이는 실측 버그가
    // 있었다(Curious Turnip: 30.6% vs 46.6%). recommendation이 없거나 marketCase가
    // C/D면 computePriceRecommendation()이 이미 estimatedMarginPercent:null을
    // 돌려주므로 여기서 마진 숫자를 별도로 만들어내지 않는다(자동으로 안전).
    if (input.recommendation?.estimatedMarginPercent != null) reasons.push(marginReason(input.recommendation));
    const code: RepresentativeVerdictCode = input.domesticBasis === "EXACT" ? "READY" : "REVIEW_MATCH";
    const description = code === "REVIEW_MATCH" ? reviewMatchDescription(input.domesticBasis) : VERDICT_COPY.READY.description;
    return { ...VERDICT_COPY[code], description, code, reasons };
  }
  if (input.sellability.level === "RED") {
    const reasons = [domesticReason(input)];
    // P-29 — 위 GREEN 분기와 동일 원칙(recommendation 단일 소스, sellability의
    // 숫자를 화면에 노출하지 않음). RED 여부 자체(sellability.level)와 code
    // 분기(HOLD/REVIEW_PRICE) 판정은 기존 그대로 sellability를 쓴다 — 이번
    // 작업은 "표시되는 숫자"만 단일화하는 것이지 판정 로직 자체를 바꾸지 않는다.
    if (input.recommendation?.estimatedMarginPercent != null) reasons.push(marginReason(input.recommendation));
    // sellability.ts가 이미 계산해 돌려준 estimatedMarginPercent의 부호만 본다
    // (새 마진 계산 없음) — 음수(원가가 판매가보다 높음)는 가격을 아무리
    // 조정해도 구조적으로 회복 불가능하므로 보류, 0 이상~기준(10%) 미만은
    // 가격 조정으로 회복 가능성이 있으므로 재검토로 구분한다.
    const code: RepresentativeVerdictCode = (input.sellability.estimatedMarginPercent ?? 0) < 0 ? "HOLD" : "REVIEW_PRICE";
    return { ...VERDICT_COPY[code], code, reasons };
  }
  if (input.sellability.level === "YELLOW") {
    // P-9-B — 국내 동일상품이 없어도(sellability가 이 분기에 도달했다는 것
    // 자체가 costPriceKrw는 이미 확인됐다는 뜻, sellability.ts 참고) "판단
    // 불가"로 끝내지 않는다. "독점 상품"이라고 단정하지 않고, 시스템이 아직
    // 확인하지 못했다는 사실만 정직하게 전달한다.
    return {
      ...VERDICT_COPY.MARKET_OPPORTUNITY,
      code: "MARKET_OPPORTUNITY",
      reasons: [
        NO_DOMESTIC_SAME_FOUND_REASON,
        "상품 원가와 예상 비용은 확인되었습니다",
      ],
    };
  }
  // UNKNOWN — 원가 자체를 모른다. sellability.reason이 이미 정확히 설명하므로
  // 그 문장을 그대로 쓴다(새 문구를 지어내지 않는다).
  return { ...VERDICT_COPY.NEEDS_INFO, code: "NEEDS_INFO", reasons: [input.sellability.reason] };
}

/**
 * P-19-B Sprint 8(CPO 지시, 2026-09-02) — 기존 내부 판정(READY/MARKET_OPPORTUNITY/
 * REVIEW_PRICE/NEEDS_INFO/HOLD)은 그대로 유지한다(재계산 없음, 새 판정 로직
 * 아님) — 판매자에게 최종적으로 보여주는 화면만 3단계로 압축하는 순수
 * Presentation Layer. CPO가 확정한 매핑:
 * READY/MARKET_OPPORTUNITY → 🟢 판매 추천, REVIEW_PRICE/NEEDS_INFO → 🟡
 * 조건부 판매, HOLD → 🔴 판매 비추천. 내부 코드 용어는 화면에 노출하지
 * 않는다 — reasons는 deriveRepresentativeSellerVerdict()가 이미 만든 값을
 * 그대로 재사용한다.
 *
 * P-23(CPO 지시, 2026-09-02) — REVIEW_MATCH(신설, P-23 참고)도 여기 추가:
 * 🟡 조건부 판매. "동일상품 미검증"이 곧 마진 문제인 REVIEW_PRICE와 원인은
 * 다르지만, 판매자에게 "바로 등록해도 되는 상태가 아니다"를 전달한다는
 * 목적은 같으므로 같은 3단계 CONDITIONAL로 묶는다(신규 4단계 노출 안 함).
 */
export type SellerFacingVerdictCode = "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED";

export interface SellerFacingVerdict {
  code: SellerFacingVerdictCode;
  icon: "🟢" | "🟡" | "🔴";
  title: string;
  reasons: string[];
}

const SELLER_FACING_MAP: Record<RepresentativeVerdictCode, SellerFacingVerdictCode> = {
  READY: "RECOMMENDED",
  // P-25 Sprint 8(CPO 지시, 2026-09-02) — P-9-B(2026-08-30)는 "국내 동일상품
  // 없음=판단불가" 철학을 버리고 MARKET_OPPORTUNITY를 READY와 동일하게 🟢
  // 판매 추천으로 묶었다. CPO가 이번에 명시적으로 그 매핑을 뒤집는다: "국내
  // 동일상품과 비교상품 모두 없는 경우... 절대 🟢 판매 추천으로 자동 확정되면
  // 안 된다." MARKET_OPPORTUNITY 내부 판정(🟣 시장 진입 기회, description/
  // reasons)은 그대로 유지한다 — 판매자에게 보여줄 3단계 압축에서만 CONDITIONAL로
  // 낮춘다(시장 데이터가 아예 없다는 사실을 헤드라인에서 놓치지 않게 한다).
  MARKET_OPPORTUNITY: "CONDITIONAL",
  // P-23 — REVIEW_MATCH(동일상품 미검증 + 마진은 통과)는 "판매 추천"으로
  // 뭉뚱그리지 않는다. "조건부 판매"로 낮춰 판매자가 시장가격을 직접
  // 확인해야 한다는 사실을 화면에서 놓치지 않게 한다.
  REVIEW_MATCH: "CONDITIONAL",
  REVIEW_PRICE: "CONDITIONAL",
  NEEDS_INFO: "CONDITIONAL",
  HOLD: "NOT_RECOMMENDED",
};

/**
 * MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — export로 바꿨다. 값도 의미도 그대로다.
 *
 * ③ 수익성의 판정 배지가 CASE A/B/C를 셀러 어휘로 옮길 때 이 표를 그대로 쓴다.
 * 화면 쪽에서 "판매 추천"을 다시 타이핑하면 같은 판정에 어휘가 둘이 되고,
 * 한쪽만 고쳐지는 날 같은 상품이 카드 위아래에서 다른 말을 한다 — 이 저장소가
 * FINAL_VERDICT_COPY를 한 벌만 유지하는 이유와 정확히 같다.
 */
export const SELLER_FACING_COPY: Record<
  SellerFacingVerdictCode,
  { icon: SellerFacingVerdict["icon"]; title: string }
> = {
  RECOMMENDED: { icon: "🟢", title: "판매 추천" },
  CONDITIONAL: { icon: "🟡", title: "조건부 판매" },
  NOT_RECOMMENDED: { icon: "🔴", title: "판매 비추천" },
};

export function toSellerFacingVerdict(verdict: RepresentativeVerdict): SellerFacingVerdict {
  const code = SELLER_FACING_MAP[verdict.code];
  return { ...SELLER_FACING_COPY[code], code, reasons: verdict.reasons };
}
