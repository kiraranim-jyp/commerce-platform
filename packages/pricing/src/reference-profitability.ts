import { marginPercentAt, netMarginPercentAt } from "./price-recommendation";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **참고가격 기준 예상 수익성**(CPO 승인)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * ── 무엇인가 ────────────────────────────────────────────────────────────────
 * 「수집된 후보 가격(참고가격)으로 팔면 **예상 마진이 몇 %인가**」만 낸다.
 * 🔴 **그 이상은 하지 않는다.**
 *
 * ── 🔴🔴 왜 «별도 축» 인가 — 기존 정책과의 경계(CPO 확정 2026-11-09) ────────────
 * ```
 * 기존 `computePriceDecision`   COMPARISON 가격으로 **판매 verdict 를 만들지 않는다** → 유지
 * 신규 이 함수                   COMPARISON 가격으로 **예상 마진율만** 계산한다       → 허용
 * ```
 * 🔴 그 분리에는 **실측 근거** 가 있다(`price-decision.ts:16-40` · CEO 명시) —
 *    EXACT 없이 COMPARISON 만 있는 **6건 중 4건이 `CONSIDER_LOWER`** 였고, 그것은
 *    「같은 상품이 아닌 물건의 가격으로 **가격을 낮추라고 권한** 것」이었다.
 * 🟢 그래서 이 함수는 **행동 권고를 구조적으로 만들 수 없다** — 아래 타입에
 *    `verdict`·`recommendation`·`action` 칸이 **없다**(계약이 그것을 문다).
 *
 * ── 🔴 하지 않는 것(전부 CPO 금지 조항) ──────────────────────────────────────
 * ```
 * ❌ 판매 추천/비추천 · 가격 인하 권고 · 「경쟁력」 판정
 * ❌ `marketCase`(CASE A~D) · `finalVerdict` · `recommendedPriceKrw` 에 영향
 * ❌ `PRESUMED_SAME` → `EXACT` 승격 · tier 변경
 * ❌ **새 공식** — 마진율은 `marginPercentAt`(기존 owner)를 **그대로** 부른다
 * ❌ 통화 환산 — 입력은 **이미 KRW 로 좁혀진** 참고가격이다(호출부 책임)
 * ```
 */

export interface ReferenceProfitabilityInput {
  /**
   * 🔴 **참고가격(KRW).** 호출부가 `candidateDomesticPrice.byCurrency.KRW.lowestAmount`
   *    를 그대로 넘긴다 — 이 함수는 **집계하지 않는다**.
   *    🔴 `null` 이면 계산하지 않는다(없는 가격으로 수익성을 지어내지 않는다).
   */
  referencePriceKrw: number | null;
  /** 🔴 착지원가(KRW). `cost.landedCostKrw` 그대로 · 여기서 다시 계산하지 않는다. */
  landedCostKrw: number | null;
  /** 목표 마진(%). `priceBreakdown.marginPercent` 그대로. */
  targetMarginPercent: number | null;
  /**
   * 🔵 MI-MARGIN-01 — 예상 수수료율(%). 주면 `marginPercent` 가 **수수료 차감 후** 값이 된다.
   * 🔴 생략하면 기존과 완전히 같다(수수료 차감 전).
   */
  expectedFeePercent?: number | null;
  /** 🟢 근거가 된 **판매처 수**(집계기가 이미 센 값). */
  sellerCount: number;
  /** 🔴 「가격 미확인」으로 금액에서 빠진 수(집계기의 `unverifiedCount`). */
  excludedUnverified: number;
  /** 🔴 「관측된 차이」로 금액에서 빠진 수(집계기의 `observedDifferenceCount`). */
  excludedObservedDifference: number;
  /**
   * 🔵 MI-REFERENCE-PROFITABILITY-TRUTH-PARITY-01 — 근거 레코드가 **전부** 동일상품 확정
   *    등급(`EXACT`)인가. 호출부가 집계기의 `byPriceTier` 로 판단해 넘긴다.
   * 🔴 생략하면 `false` — 기존 전제(「동일상품 미검증」)를 그대로 둔다. 판정·계산 변경 0.
   */
  allBasisIdentityConfirmed?: boolean;
}

export interface ReferenceProfitabilityResult {
  /**
   * 🔴 **이 축이 무엇에 근거하는가.** 값이 하나뿐인 이유는 그것이 **사실** 이기 때문이다 —
   *    이 축은 **언제나** 「참고가격 기준 · 동일상품 미검증」이다.
   */
  basis: "REFERENCE_PRICE";
  /** 참고가격으로 팔 때의 예상 마진율(%). 🔴 입력이 모자라면 `null`.
   *  🔵 MI-MARGIN-01 — `expectedFeePercent` 가 있으면 수수료 차감 후 값이다(`feeDeducted`). */
  marginPercent: number | null;
  /** 🔵 MI-MARGIN-01 — `marginPercent` 가 수수료를 뺀 값인가. */
  feeDeducted?: boolean;
  /** 🔵 MI-MARGIN-01 — 수수료 차감 «전» 참고값. 🔴 기본 표시값이 아니다. */
  grossMarginPercent?: number | null;
  /** 🟢 목표마진 충족 여부. 🔴 **권고가 아니다** — 사실 비교 하나다. */
  meetsTargetMargin: boolean | null;
  /**
   * 🔴 그대로 되돌려 준다 — 화면이 목표마진을 **다른 경로에서 다시 찾지 않게** 한다.
   *    🔴 받는 쪽이 `priceBreakdown` 을 따로 읽으면 **두 값이 갈릴 수 있는 구조** 가 된다.
   */
  targetMarginPercent: number | null;
  /** 화면이 「근거 N곳」으로 쓰는 값. */
  sellerCount: number;
  /** 화면이 「제외 M곳」으로 쓰는 값(두 사유의 합). */
  excludedCount: number;
  excludedUnverified: number;
  excludedObservedDifference: number;
  /** 🔴 그대로 되돌려 준다 — 화면이 금액을 **다시 찾지 않게** 한다(owner 하나). */
  referencePriceKrw: number | null;
  /**
   * 🔵 MI-REFERENCE-PROFITABILITY-TRUTH-PARITY-01 — 비율이 섰고 근거가 **전부** 동일상품
   *    확정일 때만 `true`. 화면은 이 값으로 전제 문구 하나만 고른다(비율·계산은 그대로).
   */
  basisIdentityConfirmed?: boolean;
}

/**
 * 🔴 **순수 함수.** 네트워크 0 · DB 0 · 집계 0 · 환산 0.
 * 🔴 입력이 모자라면 **계산하지 않고 `null`** 을 낸다(「0%」로 적지 않는다 — 측정불가다).
 */
export function computeReferenceProfitability(
  input: ReferenceProfitabilityInput,
): ReferenceProfitabilityResult {
  const { referencePriceKrw, landedCostKrw, targetMarginPercent } = input;
  const computable =
    referencePriceKrw != null && referencePriceKrw > 0 && landedCostKrw != null && landedCostKrw >= 0;
  /** 🔴 **기존 공식 그대로** — 사본 0(`marginPercentAt` 가 유일한 owner). */
  const grossMarginPercent = computable ? marginPercentAt(referencePriceKrw, landedCostKrw) : null;
  const feeDeducted = input.expectedFeePercent != null;
  const marginPercent =
    computable && feeDeducted
      ? netMarginPercentAt(referencePriceKrw, landedCostKrw, input.expectedFeePercent as number)
      : grossMarginPercent;
  return {
    basis: "REFERENCE_PRICE",
    marginPercent,
    feeDeducted,
    grossMarginPercent,
    meetsTargetMargin:
      marginPercent == null || targetMarginPercent == null ? null : marginPercent >= targetMarginPercent,
    targetMarginPercent,
    sellerCount: input.sellerCount,
    excludedCount: input.excludedUnverified + input.excludedObservedDifference,
    excludedUnverified: input.excludedUnverified,
    excludedObservedDifference: input.excludedObservedDifference,
    referencePriceKrw: computable ? referencePriceKrw : null,
    basisIdentityConfirmed:
      marginPercent != null && input.sellerCount > 0 && input.allBasisIdentityConfirmed === true,
  };
}
