import { type CrossSellerAxis, type MatchTruth } from "@commerce/crawler";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 S2-1 — **국내 가격 집계 «자격» 의 owner**(CPO 작업지시서 v5 PART 3)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 파일은 동일상품 판정을 하지 않는다.** `matchTruth`·`priceTier`·`verdict` 를
 *    한 글자도 바꾸지 않고, 그 산출을 **읽어서** 「이 후보의 금액을 국내 시장가격의
 *    근거로 쓸 수 있는가」 하나만 답한다. CPO ①: 「동일상품 판정 결과와 가격 집계
 *    자격을 **별도 값** 으로 관리한다」.
 *
 * 🔴 **왜 tier 로 대신할 수 없는가**(CPO 가 지목한 결함):
 * ```
 * priceTierFromLink   TEXT_CONFIRMED → **COMPARISON**
 * market-intelligence tier ∈ {EXACT, COMPARISON} ⟹ 국내 금액 집계 **투입**
 * ⟹ 🔴 「브랜드+상품명」만으로 확인된 후보가 «단순히 COMPARISON 이라는 이유로»
 *      국내 시장가격의 근거가 된다. 그것이 전략 D1 이 금지한 자리다.
 * ```
 *
 * 🔵 **전략 D1 표를 그대로 옮긴다**(해석을 추가하지 않는다):
 * ```
 * 브랜드 + 품번            동일상품 100%  →  집계 **포함**
 * 브랜드 + 상품명          동일상품 100%  →  🔴 셀러 확인 전까지 집계 **제외**
 * 브랜드 + 품번 + 상품명    동일상품 100%  →  집계 **포함**
 * 셀러 확정                확정           →  집계 **포함**
 * ```
 * 🔴 **「제외」는 「동일상품이 아니다」가 아니다** — 판정은 그대로 두고 **금액 근거로만**
 *    쓰지 않는다. 그래서 후보는 화면에 그대로 남는다(CPO ⑦: 「제외된 상품은 삭제하지
 *    않는다」).
 *
 * 🔴 **근거를 문자열로 추정하지 않는다**(v5 PART 5 금지 · v4 PART 5 와 같은 금지) —
 *    `matchReasons` 를 읽지 않고 **판정기가 낸 값** 만 본다:
 * ```
 * matchTruth            식별자 확인 여부의 owner (`attach-match-truth`)
 * crossSellerAxes       근거축의 owner (`compareCrossSellerProducts.axes` · D-SAME-02 배선)
 * verified / ceoConfirmed*  사람 확정의 owner (등록부 승인 · CEO 판단 리더)
 * ```
 *
 * 🔴🔴 **가격 축의 다섯 자격(표준 §5.2)을 여기서 다시 만들지 않는다.** 금액·통화·
 *    `priceStatus`·`PRICE_DISQUALIFYING_BLOCKERS` 는 기존 owner
 *    (`summarizeCandidateOverseasPrices` · `passesPriceEligibility`)가 그대로 본다.
 *    이 파일이 더하는 축은 **식별 근거 하나** 다 — 중복 상태를 만들지 않는다(§4-D).
 *
 * 🔵🔵 **기존 `candidate-eligibility.ts`(MI-CANDIDATE-ELIGIBILITY-01)와 다른 문이다.**
 * ```
 * candidate-eligibility   **표시/진입** 자격 — 「사람이 비교할 가치가 있는가」
 *                         🔴 그 파일 머리가 「가격·집계·등록에 닿지 않는다 ·
 *                            소비처가 표시 게이트 둘뿐이다」를 계약으로 잠가 뒀다
 * 이 파일                  **국내 금액 집계** 자격 — 「그 금액을 시장가격의 근거로
 *                         쓸 수 있는가」
 * ```
 * 🔴 그러므로 **둘을 합치지 않는다.** 합치면 그 계약이 깨지고, 「보여줘도 되는 후보」와
 *    「가격 근거로 써도 되는 후보」가 같은 값이 된다 — D1 이 가른 바로 그 둘이다.
 *    🟢 실제로 두 답이 갈린다 — 영문 제목·품번 없는 해외 후보는 그쪽에서 `ELIGIBLE`
 *       (`NAME_LINK`)이고 이쪽에서는 `NAME_ONLY`(금액 제외)다.
 */
export type DomesticAggregationBasis =
  /** 🟢 품번(제조사 품번) 근거가 **확인됐다** — D1 「브랜드+품번」·「브랜드+품번+상품명」. */
  | "CODE_CONFIRMED"
  /** 🟢 사람이 **확정했다** — CEO 판단 또는 등록부 승인. D1 「셀러 확정」. */
  | "SELLER_CONFIRMED"
  /** 🔴 상품명 근거만 있다 — D1 「브랜드+상품명」 ⟹ **셀러 확인 전까지 집계 제외**. */
  | "NAME_ONLY"
  /** 🔴 동일상품 근거 자체가 없다(유사·충돌·증거부족·미판정) ⟹ 집계 제외. */
  | "NOT_SAME"
  /** 🔴 사람이 **다른 상품이라 확정** 했다 ⟹ 집계 제외(자동 판정보다 우선). */
  | "SELLER_DIFFERENT";

/** 🔵 셀러에게 보여줄 **제외 사유** — 🔴 내부 토큰을 화면에 그대로 내보내지 않는다. */
export const DOMESTIC_AGGREGATION_EXCLUSION_REASON: Readonly<Record<DomesticAggregationBasis, string | null>> = {
  CODE_CONFIRMED: null,
  SELLER_CONFIRMED: null,
  NAME_ONLY: "상품명만 일치 — 품번 확인 또는 판매자 확정 전에는 가격 근거로 쓰지 않습니다",
  NOT_SAME: "동일상품 근거가 확인되지 않았습니다",
  SELLER_DIFFERENT: "판매자가 다른 상품으로 확정했습니다",
};

/**
 * 🔴 **품번 근거의 판별은 두 자리에서만 온다**:
 * ```
 * ① matchTruth EXACT_IDENTIFIER / STRONG_IDENTIFIER   식별자 경로가 확인한 것
 * ② crossSellerAxes 에 MODEL_CODE 축이 **있다**        근거축이 품번을 들고 있는 것
 * ```
 * 🔴 ②가 필요한 이유 — 운영 보류(`PRESUMED_SAME` · tier COMPARISON) 중 **품번 근거를
 *    들고 있는 후보가 실재** 한다(S1 실측: 보류 275건 중 「품번+상품명」 **66건 · 24.0%**).
 *    ①만 보면 D1 의 「브랜드+품번+상품명 → 포함」이 그 66건에서 깨진다.
 * 🔴 축이 **없는 경우**(복원분 등)는 **「품번 없음」이 아니라 「모른다」** 이고, 모르면
 *    자격을 주지 않는다(CPO ③: 「실제 근거가 확인된 조합에만 자격을 부여한다」).
 */
const CODE_CONFIRMING_TRUTHS: ReadonlySet<MatchTruth> = new Set<MatchTruth>([
  "EXACT_IDENTIFIER",
  "STRONG_IDENTIFIER",
]);

const MODEL_CODE_AXIS: CrossSellerAxis = "MODEL_CODE";

export interface DomesticAggregationBasisInput {
  matchTruth: MatchTruth | null;
  /** 등록부 승인(사람). 🔴 GT 라벨이 아니다 — 승인 축이다. */
  verified?: boolean;
  /** CEO 가 동일상품으로 확정했다. */
  ceoConfirmedSame?: boolean;
  /** CEO 가 다른 상품으로 확정했다. 🔴 자동 판정보다 **우선** 한다. */
  ceoConfirmedDifferent?: boolean;
  /** 판정기가 낸 근거축. 🔴 `undefined` 는 **「모른다」** 이고 「없다」가 아니다. */
  axes?: readonly { axis: CrossSellerAxis; points: number }[] | null;
}

/** 🔵 판정 산출 → **집계 자격 근거**. 🔴 순수 함수 · 네트워크 0 · 판정 변경 0. */
export function resolveDomesticAggregationBasis(input: DomesticAggregationBasisInput): DomesticAggregationBasis {
  /** 🔴 사람의 「다른 상품」이 가장 먼저다 — 기존 형성대 술어와 같은 순서다. */
  if (input.ceoConfirmedDifferent === true) return "SELLER_DIFFERENT";
  if (input.ceoConfirmedSame === true || input.verified === true) return "SELLER_CONFIRMED";

  const truth = input.matchTruth;
  if (truth != null && CODE_CONFIRMING_TRUTHS.has(truth)) return "CODE_CONFIRMED";

  if (truth === "TEXT_CONFIRMED") {
    /** 🟢 D1 「브랜드+품번+상품명」 — 보류여도 품번 축을 들고 있으면 포함이다. */
    const hasCodeAxis = (input.axes ?? []).some((a) => a.axis === MODEL_CODE_AXIS);
    return hasCodeAxis ? "CODE_CONFIRMED" : "NAME_ONLY";
  }

  /** 🔴 SIMILAR · CONFLICT · INSUFFICIENT_EVIDENCE · null 은 근거가 없다. */
  return "NOT_SAME";
}

/** 🔵 **집계 자격** — 🔴 이 술어가 금액 집계 투입의 유일한 식별 근거 게이트다. */
export function qualifiesForDomesticPriceAggregation(basis: DomesticAggregationBasis): boolean {
  return basis === "CODE_CONFIRMED" || basis === "SELLER_CONFIRMED";
}
