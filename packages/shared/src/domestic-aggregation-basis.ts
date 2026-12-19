/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 국내 가격 집계 «자격 근거» 의 **어휘**(타입 전용 · 로직 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **판단은 여기 없다.** 해석기는
 *    `apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis.ts`
 *    하나이고, 그 파일이 이 어휘를 import 해서 쓴다(그리고 그대로 re-export 한다).
 *
 * 🔵 **왜 이 어휘만 `packages/shared` 로 왔는가**(V8 PART 6):
 * ```
 * 저장 계층(`apps/admin/.../domestic-product-link.ts`)이 이 어휘를 칸 타입으로 쓴다.
 * 그런데 그 파일을 `packages/crawler` 의 테스트가 import 하고, crawler 프로젝트의
 * `rootDir` 은 `packages/crawler/src` 다 ⟹ app 파일을 직접 가리키면 **TS6059** 가 난다.
 * 🟢 `@commerce/shared` 는 crawler 의 workspace 의존이라 패키지 경로로 해결된다.
 * 🔴 그래서 **어휘를 복제하지 않고 한 자리로 올렸다** — 두 벌을 만들면 갈라진다(§4-D).
 * ```
 * 🔴 `MatchTruth` 가 `@commerce/crawler` 에 사는 것과 **같은 모양** 이다 — 어휘는
 *    공유 패키지에, 판단은 owner 에.
 */

/**
 * 🔵 전략 D1 표의 다섯 상태 + 🔵 세션 5 `AXIS_SCORE`(CPO 최종 판정 A-5).
 * 🔵 `AXIS_SCORE` 는 migration **085**(`migrations_manual/085_domestic_product_links_aggregation_basis_axis_score.sql`)
 *    가 check 에 더한다 — 그 이름 그대로 저장한다(위장 0). 🔴 085 미적용 DB 에서는 저장 계층이 그 칸만 null 로 폴백한다.
 *    🟢 집계 자격은 판매자 확인 전 제외(SELLER_CONFIRMATION_REQUIRED) — NAME_ONLY 와 같고 사유만 다르다.
 */
export type DomesticAggregationBasis =
  /** 🟢 품번(제조사 품번) 근거가 **확인됐다** — D1 「브랜드+품번」·「브랜드+품번+상품명」. */
  | "CODE_CONFIRMED"
  /** 🟢 **확정됐다** — 사람(CEO/셀러) 또는 엔진 자동확정. 🔴 출처는 아래 축이 말한다. */
  | "SELLER_CONFIRMED"
  /** 🔴 상품명 근거만 있다 — D1 「브랜드+상품명」 ⟹ **셀러 확인 전까지 집계 제외**. */
  | "NAME_ONLY"
  /**
   * 🔴 동일상품(SAME)이지만 근거가 **축 점수 합계뿐** 이다 — 실제 품번도 정확한 상품명도 확인되지 않았다
   *    ⟹ 셀러 확인 전 국내 시장가 집계 제외(CPO 세션 5 · Identity 는 SAME 유지 · 헌장 §12).
   */
  | "AXIS_SCORE"
  /** 🔴 동일상품 근거 자체가 없다(유사·충돌·증거부족·미판정) ⟹ 집계 제외. */
  | "NOT_SAME"
  /** 🔴 사람이 **다른 상품이라 확정** 했다 ⟹ 집계 제외(자동 판정보다 우선). */
  | "SELLER_DIFFERENT";

/**
 * 🔵 그 근거가 **어디서 왔는가**. 🔴 자격을 바꾸지 않는다 — **기록** 이다.
 * 🔴🔴 `SELLER_CONFIRMED` 하나로는 「사람이 확인했다」와 「엔진이 자동확정했다」를
 *    구분할 수 없었다(운영 `verified = true` 는 전건 엔진이 세운 값이다 · 실측 54/54).
 */
export type DomesticAggregationBasisSource =
  /** 🟢 판정기의 **근거** 에서 나왔다 — `matchTruth` 식별자 경로 또는 `MODEL_CODE` 축. */
  | "JUDGEMENT_EVIDENCE"
  /** 🟡 **엔진이 자동 확정** 했다(`verified = true` · `auto_confirm`) — 사람이 아니다. */
  | "JUDGEMENT_AUTO_CONFIRM"
  /** 🟢 **사람** 이 확정했다 — CEO 판단·셀러 검토. */
  | "SELLER_REVIEW"
  /** 🔴 볼 것이 없었다 — 판정 산출도 승인도 없다(「없다」가 아니라 **「모른다」**). */
  | "UNRESOLVED";
