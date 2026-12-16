/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-026 — `MatchTruth` 어휘와 **순위표** 만 담는 leaf (의존 0)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **왜 쪼갰나 — 화면이 crawler 의 fetch 스택을 통째로 끌고 있었다.**
 *
 * 실측(WU-026): 클라이언트 컴포넌트가 정렬 함수 하나(`sortDomesticCandidatesByTrust`)를
 * 쓰는데, 그 **값 import 사슬** 이 이렇게 이어져 있었다:
 * ```
 * display-priority → match-truth → cross-seller → match → domestic-identifiers
 *                  → foretforet → **domain-rate-limiter**(= fetch 스택)
 * ```
 * 🔴 그래서 브라우저 번들에 `node:net`/`node:dns`/`undici` 같은 **서버 전용 것들이
 *    끌려 들어왔다** — WU-026 이 dispatcher 를 붙이자 그 사슬로 **undici 전체(약 1MB)**
 *    가 클라이언트 청크에 들어가는 것이 측정됐다(기준선 0 → 1파일).
 *
 * 🟢 그런데 화면이 실제로 필요한 것은 **이 파일에 있는 두 개** 뿐이다 — 어휘와 순위표.
 *    둘 다 **순수 데이터** 이고 아무것도 import 하지 않는다.
 *
 * 🔴 **로직은 한 줄도 바뀌지 않았다.** `match-truth.ts` 가 이 둘을 **그대로 re-export**
 *    하므로 기존 import 경로(`./match-truth` · 배럴 · 화면의 깊은 import)는 전부 그대로다.
 * 🔴 이 파일에 **판정 로직을 넣지 않는다.** 넣는 순간 다시 같은 사슬이 생긴다 —
 *    그것이 이 파일이 존재하는 이유다(테스트가 「의존 0」을 단언한다).
 */

/** 서로 다른 판매처의 후보가 「같은 상품인가」에 대한 **근거 등급**. */
export type MatchTruth =
  | "EXACT_IDENTIFIER"
  | "STRONG_IDENTIFIER"
  | "TEXT_CONFIRMED"
  | "SIMILAR"
  | "CONFLICT"
  | "INSUFFICIENT_EVIDENCE";

/**
 * 값이 클수록 "더 신뢰할 수 있는 동일상품 근거".
 * 🔴 이 표의 숫자는 **판정 임계값이 아니다** — 정렬/비교에만 쓰인다.
 */
export const MATCH_TRUTH_RANK: Record<MatchTruth, number> = {
  EXACT_IDENTIFIER: 5,
  STRONG_IDENTIFIER: 4,
  TEXT_CONFIRMED: 3,
  SIMILAR: 2,
  INSUFFICIENT_EVIDENCE: 1,
  CONFLICT: 0,
};

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 후속 — **증거 등급(Match Evidence Class)** — 단일 owner
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * CPO 확정(2026-12-16): 다섯 축을 «따로» 둔다.
 *
 *    Identity Verdict          `crossSellerVerdict`  SAME / PRESUMED_SAME / … / CONFLICT
 *    matchTruth                **식별자·상품명 증거의 뜻** — TEXT_CONFIRMED 는 «정확한 상품명» 전용
 *    aggregation_basis         CODE_CONFIRMED / NAME_ONLY / AXIS_SCORE / …(저장 칸 · 084/085)
 *    Price Tier                이 함수가 내는 **증거 등급** 에서 파생한다(matchTruth 단독 아님)
 *    Aggregation Eligibility   `domesticAggregationEligibility(basis)` — 변경 없음
 *
 * 🔴 왜 필요한가 — matchTruth 여섯 값만으로는 「축 합계 SAME」 과 「PRESUMED_SAME」 을 말할 자리가 없어서
 *    둘 다 `TEXT_CONFIRMED` 로 «위장» 돼 있었다. 이제 matchTruth 는 둘을 `SIMILAR`(식별자·정확 상품명 근거 없음)로
 *    정직하게 적고, 「SAME 인가 · 추정인가」는 **verdict 와 저장된 근거** 가 말한다 — 그것을 합쳐 읽는 곳이 여기 하나다.
 * 🔴 판정(verdict)은 이 등급에 **종속되지 않는다** — 이 함수는 판정 «결과» 를 읽기만 한다.
 * 🔴 브라우저 번들 안전 leaf 다(값 import 0 · 순수 함수).
 */
export type MatchEvidenceClass =
  | "CODE_CONFIRMED"
  | "NAME_ONLY"
  | "AXIS_SCORE"
  | "PRESUMED_SAME"
  /**
   * 🟡 판정 SIMILAR·UNKNOWN 인데 텍스트 등급이 high 이상이라 matchTruth 가 `TEXT_CONFIRMED` 인 칸(기존 정책 P0-A.29-F R1 보존).
   *    🔴 «정확한 상품명» 근거가 아니다 — NAME_ONLY 로 부르지 않는다(정렬에서 축 합계 SAME 위로 올라가는 역전 방지).
   */
  | "TEXT_SCORE"
  | "SIMILAR"
  | "INSUFFICIENT_EVIDENCE"
  | "CONFLICT";

/** 🔴 신뢰 순서 — 판정 SAME(축 합계) 이 PRESUMED_SAME 아래로 내려가는 **역전이 구조적으로 불가능** 하다. */
export const MATCH_EVIDENCE_CLASS_RANK: Record<MatchEvidenceClass, number> = {
  CODE_CONFIRMED: 7,
  NAME_ONLY: 6,
  AXIS_SCORE: 5,
  PRESUMED_SAME: 4,
  TEXT_SCORE: 3,
  SIMILAR: 2,
  INSUFFICIENT_EVIDENCE: 1,
  CONFLICT: 0,
};

export interface MatchEvidenceClassInput {
  matchTruth: MatchTruth | null | undefined;
  /** 저장 칸 `cross_seller_verdict` 또는 실시간 판정값. 문자열로 받는다(leaf 라 판정기 타입을 import 하지 않는다). */
  crossSellerVerdict?: string | null;
  /** 저장 칸 `aggregation_basis`(있으면 그것이 근거 분류의 1차 출처다). */
  aggregationBasis?: string | null;
}

/**
 * 🔴 `matchTruth == null`(마이그레이션 030 이전 레거시 · 판정 산출 없음)은 **null** — 호출부가 기존 레거시 규칙을 쓴다.
 *
 *    ① 반증 우선      CONFLICT → CONFLICT
 *    ② 식별자         EXACT/STRONG_IDENTIFIER → CODE_CONFIRMED
 *    ③ 저장된 근거    aggregation_basis AXIS_SCORE / NAME_ONLY → 그대로
 *    ④ 판정 SAME      TEXT_CONFIRMED(=브랜드+정확 상품명) → NAME_ONLY · 그 외(식별자·상품명 근거 없음) → AXIS_SCORE
 *    ⑤ 판정 PRESUMED  → PRESUMED_SAME(🔴 SAME 과 같은 등급이 아니다)
 *    ⑥ 판정 SIMILAR·UNKNOWN + TEXT_CONFIRMED(텍스트 점수 high · R1 보존) → TEXT_SCORE
 *    ⑥-b 판정 없음 TEXT_CONFIRMED(레거시 텍스트 등급) → NAME_ONLY — `resolveDomesticAggregationProvenance` ⑤-b 와 같은 분류
 *    ⑦ 나머지는 matchTruth 그대로
 */
export function matchEvidenceClass(input: MatchEvidenceClassInput): MatchEvidenceClass | null {
  const truth = input.matchTruth;
  if (truth == null) return null;
  if (truth === "CONFLICT") return "CONFLICT";
  if (truth === "EXACT_IDENTIFIER" || truth === "STRONG_IDENTIFIER") return "CODE_CONFIRMED";
  if (input.aggregationBasis === "AXIS_SCORE") return "AXIS_SCORE";
  if (input.aggregationBasis === "NAME_ONLY") return "NAME_ONLY";
  if (input.crossSellerVerdict === "SAME") return truth === "TEXT_CONFIRMED" ? "NAME_ONLY" : "AXIS_SCORE";
  if (input.crossSellerVerdict === "PRESUMED_SAME") return "PRESUMED_SAME";
  if (truth === "TEXT_CONFIRMED") {
    return input.crossSellerVerdict === "SIMILAR" || input.crossSellerVerdict === "UNKNOWN" ? "TEXT_SCORE" : "NAME_ONLY";
  }
  return truth;
}
