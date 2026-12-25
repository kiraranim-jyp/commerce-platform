import { type CrossSellerAxis, type MatchTruth } from "@commerce/crawler";
import { BRAND_UNCONFIRMED_BLOCKERS } from "@commerce/crawler/src/comparison-search/brand-unconfirmed";
import type {
  DomesticAggregationBasis,
  DomesticAggregationBasisSource,
} from "@commerce/shared";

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
/**
 * 🔵 V8 PART 6 — **어휘는 `@commerce/shared` 가 소유한다**(타입 전용 · 로직 0).
 * 🔴 여기서 다시 선언하지 않는다 — 저장 계층과 crawler 테스트가 같은 어휘를 봐야 하고,
 *    crawler 의 `rootDir` 이 app 파일 직접 참조를 거부한다(TS6059).
 * 🟢 기존 소비처가 그대로 돌도록 **여기서 re-export** 한다(판단은 아래 함수가 소유).
 */
export type { DomesticAggregationBasis, DomesticAggregationBasisSource };

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 V8 PART 5 — **근거의 «출처» 를 basis 와 따로 적는다**(CPO 결정 ③)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **고치는 결함(v7 에서 CTO 가 스스로 찾아 보고한 것)** — v6 보고서는 식별자 근거
 *    행을 `CODE_CONFIRMED` 로 적었는데, 실제 해석기는 `verified` 를 **먼저** 보아
 *    `SELLER_CONFIRMED` 를 돌려줬다. 그런데 운영의 `verified = true` 는 **사람이 누른
 *    것이 아니다** — `decideCandidateEvidence` 의 `auto_confirm`(엔진)이 세운다
 *    (운영 실측 54/54). ⟹ 🔴 **「엔진이 자동 확정했다」가 「판매자가 확정했다」로
 *    기록되고 있었다.** 그 둘은 신뢰 수준이 다르다.
 *
 * 🔵 그래서 **축을 둘로 가른다** — `basis`(무엇을 근거로 쓰는가) ·
 *    `source`(그 근거가 **어디서 왔는가**). 🔴 basis 어휘를 늘려서 섞지 않는다.
 */


export interface DomesticAggregationProvenance {
  basis: DomesticAggregationBasis;
  source: DomesticAggregationBasisSource;
}

/** 🔵 셀러에게 보여줄 **제외 사유** — 🔴 내부 토큰을 화면에 그대로 내보내지 않는다. */
export const DOMESTIC_AGGREGATION_EXCLUSION_REASON: Readonly<Record<DomesticAggregationBasis, string | null>> = {
  CODE_CONFIRMED: null,
  SELLER_CONFIRMED: null,
  NAME_ONLY: "상품명만 일치 — 품번 확인 또는 판매자 확정 전에는 가격 근거로 쓰지 않습니다",
  AXIS_SCORE: "여러 특징이 일치(품번·정확한 상품명 미확인) — 판매자 확인 전에는 국내 시장가에 반영하지 않습니다",
  NOT_SAME: "동일상품 근거가 확인되지 않았습니다",
  SELLER_DIFFERENT: "판매자가 다른 상품으로 확정했습니다",
};

/**
 * 🔴 **품번 근거의 판별은 한 자리에서만 온다** — matchTruth `EXACT_IDENTIFIER` /
 *    `STRONG_IDENTIFIER`(판정 엔진의 식별자 등급).
 *
 * 🔵 MI-D1-P3-ALIGN(CPO 승인 2026-12-13) — **S1 D-SAME-02 ⒜ 를 변경했다.**
 * ```
 * 이전  ② `TEXT_CONFIRMED` + crossSellerAxes 에 MODEL_CODE 축 → CODE_CONFIRMED
 *       (보류 275건 중 「품번+상품명」 66건을 집계에 남기려던 분기)
 * 지금  그 분기를 뺐다 — 판정 엔진(match-truth.ts)이 품번 일치에도 식별자 등급을
 *       «보류» 한 후보(관측 차이 · PRESUMED_SAME 보류 · 색상 미확인)를 D1 이 다시
 *       집계로 들이지 않는다.
 * 근거  MI-D1-CODE-REUSE-01 — 스타일 단위 품번(Main Story AW26MS185: Grey Melange ·
 *       Rose Shadow · Conker Stripe)에서 CEO DIFFERENT 후보가 그 분기로 집계 자격을 얻었다.
 * 유지  STRONG + 교차판매처 SIMILAR(골든 Pèpè)는 엔진이 보류하지 않은 등급이라 그대로 자격이다.
 * ```
 * 🔴 축이 **없는 경우**(복원분 등)는 **「품번 없음」이 아니라 「모른다」** 이고, 모르면
 *    자격을 주지 않는다(CPO ③: 「실제 근거가 확인된 조합에만 자격을 부여한다」).
 */
const CODE_CONFIRMING_TRUTHS: ReadonlySet<MatchTruth> = new Set<MatchTruth>([
  "EXACT_IDENTIFIER",
  "STRONG_IDENTIFIER",
]);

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
  /**
   * 🔴🔴 MI-STOCK-CODE-01 CPO 최종 보완(2026-12-13) — 판정기가 낸 **보류·충돌 사유**.
   *    문자열(`"BRAND_UNCONFIRMED"`)이든 `{ blocker }` 객체든 받는다(저장분은 문자열이다).
   *    여기에 `BRAND_UNCONFIRMED` · `BRAND_MISMATCH` 가 있으면 **후보 페이지에서 브랜드가
   *    확인되지 않은 것** 이고, 품번이 완전히 일치해도 `CODE_CONFIRMED` 를 주지 않는다.
   * 🔴 `undefined` 는 「사유를 모른다」 — 판정기가 돌지 않은 과거 행(교차판매처 판정 이전)이다.
   */
  judgementBlockers?: readonly unknown[] | null;
  /**
   * 🔵🔵 CORE SPRINT 3 STEP 4-F(CPO 결정 B) — 동일상품 판정이 **어느 핵심 조합** 으로 섰는가
   *    (`compareCrossSellerProducts` · `crossSellerIdentityBasis` 그대로).
   * 🔴 `BRAND_NAME` 이면 matchTruth 가 식별자 등급이어도 **품번 근거가 아니다** ⟹ CODE_CONFIRMED 금지 ·
   *    엔진 자동확정 자격 금지 ⟹ 셀러 확인 전에는 NAME_ONLY. 🔴 없으면(null/undefined) 예전과 같다.
   */
  identityBasis?: "BRAND_CODE" | "BRAND_NAME" | "BRAND_CODE_NAME" | null;
  /**
   * 🔵 CORE SPRINT 3 세션 4(CPO 최종 판정 2) — 교차판매처 판정이 «실제로 돌았다» 는 표지(그 verdict 그대로).
   *    🔴 이 칸이 있으면 `NAME_ONLY` 는 **정확한 상품명 근거(identityBasis BRAND_NAME)** 가 있을 때만 준다 —
   *       축 합계 HOLD · 텍스트 점수만의 `TEXT_CONFIRMED` 를 「상품명만 일치」로 적지 않는다.
   *    🔴 `undefined`(판정 산출을 받지 못한 호출부 · 저장분 복원)는 **기존 매핑 그대로** 다.
   */
  crossSellerVerdict?: string | null;
}

/**
 * 🔵 KIDS 필수정보 흐름 — 「브랜드 미확인」 부류(원본 누락 · 후보 누락 · 옛 이름)는
 *    `BRAND_UNCONFIRMED_BLOCKERS` 가 owner 다. 🔴 집계 자격은 셋 모두 **같다**(진단만 갈렸다).
 */
const BRAND_NOT_VERIFIED_BLOCKERS: ReadonlySet<string> = new Set([...BRAND_UNCONFIRMED_BLOCKERS, "BRAND_MISMATCH"]);

/** 🔵 판정 사유 목록에 «브랜드 미확인/불일치» 가 있는가(문자열·객체 둘 다 읽는다). */
export function hasBrandNotVerifiedBlocker(blockers: readonly unknown[] | null | undefined): boolean {
  for (const b of blockers ?? []) {
    const name = typeof b === "string" ? b : (b as { blocker?: unknown } | null)?.blocker;
    if (typeof name === "string" && BRAND_NOT_VERIFIED_BLOCKERS.has(name)) return true;
  }
  return false;
}

/**
 * 🔵 판정 산출 → **집계 자격 근거 + 그 출처**. 🔴 순수 함수 · 네트워크 0 · 판정 변경 0.
 *
 * ── 🔵 V8 PART 5 — 판단 **순서** 가 바뀌었다(CPO 결정 ③) ──────────────────────
 * ```
 * ① 사람의 「다른 상품」      SELLER_DIFFERENT / SELLER_REVIEW     ← 자동 판정보다 우선
 * ② 🔵 **품번 근거**          CODE_CONFIRMED  / JUDGEMENT_EVIDENCE ← **여기가 올라왔다**
 * ③ 사람의 「동일상품」        SELLER_CONFIRMED/ SELLER_REVIEW
 * ④ 엔진 자동확정(`verified`) SELLER_CONFIRMED/ **JUDGEMENT_AUTO_CONFIRM**
 * ⑤ 상품명만                  NAME_ONLY       / JUDGEMENT_EVIDENCE
 * ⑥ 근거 없음                 NOT_SAME        / JUDGEMENT_EVIDENCE | **UNRESOLVED**
 * ```
 * 🔴 **왜 ②를 올렸는가** — 전에는 `verified`(엔진 자동확정)가 식별자 근거를 **가려서**
 *    품번으로 확인된 행이 「판매자 확정」으로 기록됐다. 근거가 있으면 **근거를 적는다.**
 * 🟢 **자격 결과는 바뀌지 않는다** — `CODE_CONFIRMED` 와 `SELLER_CONFIRMED` 가 둘 다
 *    자격이므로 포함/제외 집합이 동일하다(계약으로 잠근다). 바뀌는 것은 **기록의 정확도** 다.
 * 🔴 `verified = true` 단독을 **「판매자 확인」으로 적지 않는다**(CPO 명시).
 */
export function resolveDomesticAggregationProvenance(
  input: DomesticAggregationBasisInput,
): DomesticAggregationProvenance {
  /** ① 🔴 사람의 「다른 상품」이 가장 먼저다 — 기존 형성대 술어와 같은 순서다. */
  if (input.ceoConfirmedDifferent === true) return { basis: "SELLER_DIFFERENT", source: "SELLER_REVIEW" };

  const truth = input.matchTruth;

  /**
   * 🔴🔴 MI-STOCK-CODE-01 CPO 최종 보완 — D1 은 **브랜드와 품번이 «모두» 확인된** 동일상품만
   *    집계한다. 판정기가 「브랜드 미확인/불일치」를 적었으면 품번이 완전히 일치해도 ②④ 의
   *    자동 자격을 주지 않는다. 🟢 후보는 지우지 않는다 — 이 함수는 **집계 자격** 만 가른다.
   *    🟢 사람이 동일상품으로 확정한 것(③)은 그대로 자격이다(판매자 확인).
   */
  const brandNotVerified = hasBrandNotVerifiedBlocker(input.judgementBlockers);

  /** ② 🔵 **근거 우선** — 판정 엔진이 식별자 등급(EXACT/STRONG)을 준 것만 근거다.
   *    🔴 MI-D1-P3-ALIGN — `TEXT_CONFIRMED` 는 품번 축이 있어도 여기서 자격을 얻지 않는다. */
  /** 🔵 CORE SPRINT 3 STEP 4-F — 브랜드+상품명 SAME 은 품번 근거가 아니다(위 칸 주석). */
  const nameOnlyIdentity = input.identityBasis === "BRAND_NAME";

  if (!nameOnlyIdentity && !brandNotVerified && truth != null && CODE_CONFIRMING_TRUTHS.has(truth)) {
    return { basis: "CODE_CONFIRMED", source: "JUDGEMENT_EVIDENCE" };
  }

  /** ③ 사람이 동일상품으로 확정했다. */
  if (input.ceoConfirmedSame === true) return { basis: "SELLER_CONFIRMED", source: "SELLER_REVIEW" };

  /** ④ 🔴 엔진 자동확정 — 자격은 주지만 **출처를 사람으로 적지 않는다**.
   *    🔴 브랜드 미확인이면 엔진 자동확정도 자격이 아니다(위와 같은 이유). */
  if (input.verified === true && !brandNotVerified && !nameOnlyIdentity) {
    return { basis: "SELLER_CONFIRMED", source: "JUDGEMENT_AUTO_CONFIRM" };
  }

  /** ⑤ 🔴 상품명 근거만 — D1 「브랜드+상품명」 ⟹ 셀러 확인 전까지 제외. */
  if (nameOnlyIdentity) return { basis: "NAME_ONLY", source: "JUDGEMENT_EVIDENCE" };
  /**
   * ⑤-a 🔵 세션 5(CPO 최종 판정 A) — **판정 SAME · 핵심 조합 없음 = 축 점수 근거.** Identity 는 SAME 으로 두고(헌장 §12)
   *    근거 유형만 `AXIS_SCORE` 로 가른다 ⟹ CODE_CONFIRMED·NAME_ONLY 어느 쪽도 아니다 · 셀러 확인 전 집계 제외.
   */
  if (input.crossSellerVerdict === "SAME" && input.identityBasis == null) {
    return { basis: "AXIS_SCORE", source: "JUDGEMENT_EVIDENCE" };
  }
  /** ⑤-b 🔵 세션 4 — 판정이 돌았는데 핵심 조합이 없다 ⟹ 「상품명만 일치」가 **아니다**(근거 부족 · 제외). */
  if (truth === "TEXT_CONFIRMED" && input.crossSellerVerdict == null) {
    return { basis: "NAME_ONLY", source: "JUDGEMENT_EVIDENCE" };
  }

  /**
   * ⑥ 🔴 SIMILAR · CONFLICT · INSUFFICIENT_EVIDENCE · null 은 근거가 없다.
   * 🔴 그중 **볼 것이 아예 없었던 경우**(판정 산출도 축도 승인도 없다)는 `UNRESOLVED` 다 —
   *    「근거를 보고 없다고 판단했다」와 「볼 것이 없었다」를 같은 말로 적지 않는다.
   */
  /**
   * 🟢 `verified`·`ceoConfirmedSame` 은 **여기 도달하면 이미 참이 아니다**(위 ③④가 돌려준다)
   *    — typecheck 가 그 중복 비교를 잡았다. 그래서 두 칸만 본다.
   */
  const sawNothing = truth == null && input.axes == null;
  return { basis: "NOT_SAME", source: sawNothing ? "UNRESOLVED" : "JUDGEMENT_EVIDENCE" };
}

/** 🔵 기존 소비처가 쓰는 얇은 껍데기 — 🔴 판단은 위 함수 **하나** 가 소유한다(사본 금지). */
export function resolveDomesticAggregationBasis(input: DomesticAggregationBasisInput): DomesticAggregationBasis {
  return resolveDomesticAggregationProvenance(input).basis;
}

/**
 * 🔵🔵 CORE SPRINT 3 후속 — **저장된 행(근거 칸 null)의 읽기 쪽 재계산.**
 *
 *    저장 칸에는 `identityBasis` 가 없다. 그런데 후속 계약으로 판정 SAME 의 matchTruth 가 뜻을 «하나씩» 갖게 됐다 —
 *    `TEXT_CONFIRMED` = 브랜드+정확 상품명(BRAND_NAME) · 식별자 등급 = 품번 · `SIMILAR` = 축 합계. 그래서 저장된
 *    `cross_seller_verdict === "SAME"` 만 넘기면 위 owner 가 같은 근거(NAME_ONLY / AXIS_SCORE / CODE_CONFIRMED)를 낸다.
 *    🔴 SAME 이 아닌 저장 verdict(PRESUMED_SAME 등 · 4-G 이전 저장분)는 **넘기지 않는다** — 그 행들의 결과가 바뀌지 않는다.
 *    🔴 저장 행을 고치지 않는다(읽는 쪽 재계산 · backfill 0). 🔴 판단은 위 owner 하나(사본 금지).
 */
export function resolveStoredLinkAggregationBasis(input: {
  matchTruth: MatchTruth | null;
  verified?: boolean;
  crossSellerVerdict?: string | null;
  judgementBlockers?: readonly unknown[] | null;
  /**
   * 🔵 HUMAN-SAME-GET-01(CPO 2026-12-25) — **이 스냅샷 행에 저장된** 사람 SAME(DB human_verdict).
   *    지어낸 값이 아니다 — POST 의 `verifiedSameUrlKeys`(snapshot_id + URL)와 같은 사실이다.
   *    판단 순서는 owner(`resolveDomesticAggregationProvenance`) 그대로다.
   */
  ceoConfirmedSame?: boolean;
}): DomesticAggregationBasis {
  const judgedSame = input.crossSellerVerdict === "SAME";
  return resolveDomesticAggregationBasis({
    matchTruth: input.matchTruth,
    verified: input.verified,
    ...(input.ceoConfirmedSame === true ? { ceoConfirmedSame: true } : {}),
    judgementBlockers: input.judgementBlockers,
    ...(judgedSame
      ? {
          crossSellerVerdict: "SAME" as const,
          identityBasis: input.matchTruth === "TEXT_CONFIRMED" ? ("BRAND_NAME" as const) : null,
        }
      : {}),
  });
}

/** 🔵 **집계 자격** — 🔴 이 술어가 금액 집계 투입의 유일한 식별 근거 게이트다. */
/**
 * 🔵🔵 CORE SPRINT 3 STEP 4-F(CPO 결정 B) — **국내 가격 집계 자격** 을 판정·근거와 «다른 칸» 으로 말한다.
 *
 *    Identity verdict          `cross_seller_verdict`(SAME / PRESUMED_SAME …) — 동일상품 판정
 *    Match basis               `aggregation_basis`(CODE_CONFIRMED / NAME_ONLY …) — 판정 근거
 *    Aggregation eligibility   이 함수 — INCLUDED / EXCLUDED / SELLER_CONFIRMATION_REQUIRED
 *
 * 🟢 세 값 모두 **기존 칸** 으로 표현된다(migration 0). 자격은 저장하지 않고 근거에서 «파생» 한다 —
 *    `qualifiesForDomesticPriceAggregation` 와 같은 결과(INCLUDED ⟺ 자격)다.
 */
export type DomesticAggregationEligibility = "INCLUDED" | "EXCLUDED" | "SELLER_CONFIRMATION_REQUIRED";

export function domesticAggregationEligibility(basis: DomesticAggregationBasis): DomesticAggregationEligibility {
  if (qualifiesForDomesticPriceAggregation(basis)) return "INCLUDED";
  if (basis === "NAME_ONLY" || basis === "AXIS_SCORE") return "SELLER_CONFIRMATION_REQUIRED";
  return "EXCLUDED";
}

/**
 * 🔴🔴 **저장 경계** — migration **085** check 제약에 있는 여섯 값만 `domestic_product_links.aggregation_basis` 에 쓴다
 *    (CPO 확정 2026-12-16 · 085 를 정식 저장 계약으로 포함). 🔴 다른 값으로 위장하지 않는다(NOT_SAME/NAME_ONLY 로 바꿔 적지 않는다).
 *    🟢 085 가 **아직 적용되지 않은 DB** 에서는 저장 계층(`domestic-product-link.ts`)이 check 위반을 보고
 *       그 칸만 `null` 로 바꿔 재시도한다 — 결과는 085 이전 동작과 같다(가격 공급 경로를 끊지 않는다).
 */
export const STORABLE_AGGREGATION_BASES: ReadonlySet<DomesticAggregationBasis> = new Set<DomesticAggregationBasis>([
  "CODE_CONFIRMED",
  "SELLER_CONFIRMED",
  "NAME_ONLY",
  "AXIS_SCORE",
  "NOT_SAME",
  "SELLER_DIFFERENT",
]);
export function storableAggregationBasis(basis: DomesticAggregationBasis): DomesticAggregationBasis | null {
  return STORABLE_AGGREGATION_BASES.has(basis) ? basis : null;
}

/**
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-G — **정식 링크(`domestic_product_links`) 생성 자격** — 이 술어 하나가 owner 다.
 *    🟢 **서버의 최종 `crossSellerVerdict === "SAME"` 일 때만** 참이다(CPO 확정 2026-12-16 · 4-G 검수).
 *    🔴🔴 품번 근거(EXACT/STRONG_IDENTIFIER)는 SAME 판정의 «근거» 이지 최종 판정을 우회하는 저장 허가가 아니다 —
 *       D2 제외 등으로 최종이 HOLD/EXCLUDE 면 품번이 맞아도 링크를 만들지 않는다.
 *    🔴 HOLD(PRESUMED_SAME · SIMILAR · UNKNOWN · 판정 없음)·EXCLUDE(CONFLICT) ⟹ 거짓 — 셀러 확인이 있어도 같다
 *       (셀러 확인은 «재판정 SAME» 뒤의 집계 자격을 연다 · 링크 생성 근거가 아니다).
 *    🔴 입력은 **서버가 계산한 값** 만 받는다(클라이언트 판정·근거 위조 경로 없음).
 *
 * 🔵🔵 PERMANENT-LINK-TRUTH-GATE-01(CPO 승인 2026-12-25) — **최종 `matchTruth` 는 «막는 방향» 으로만** 입력이다.
 *    🔴 `crossSellerVerdict` 는 중간 판정이고 최종 Identity 는 `matchTruth` 다 — 품번 충돌이 있으면
 *       판정이 SAME 이어도 최종은 `CONFLICT` 다(S2-3 유형). 그 후보를 정식 링크로 저장하지 않는다.
 *    🔴 `matchTruth` 는 링크를 «열지» 못한다 — EXACT/STRONG 이어도 판정이 SAME 이 아니면 그대로 거짓이다(4-G 검수 유지).
 */
export function isPermanentLinkAllowed(input: { crossSellerVerdict: string | null; matchTruth?: string | null }): boolean {
  if (input.matchTruth === "CONFLICT") return false;
  return input.crossSellerVerdict === "SAME";
}

export function qualifiesForDomesticPriceAggregation(basis: DomesticAggregationBasis): boolean {
  return basis === "CODE_CONFIRMED" || basis === "SELLER_CONFIRMED";
}
