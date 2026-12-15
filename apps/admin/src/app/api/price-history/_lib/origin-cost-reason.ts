/**
 * 🔴🔴 TRUST-01F(CPO 확정 2026-12-15) — 원가 미확인 사유. **import 0 인 파일** 이다.
 *    화면(`import type`)과 서버가 같은 어휘를 보게 하려고 판정 owner
 *    (`resolveOriginCostStatus` · price-observations.ts)와 떼어 둔다.
 *
 * 최종 정책: **실제 최신 원가 관측으로 검증되지 않은 상품은 모두 UNRESOLVED.**
 * 정적 스냅샷 가격으로 VERIFIED 를 만드는 경로는 없다.
 */
export const ORIGIN_COST_UNRESOLVED_REASONS = [
  /** 정상 조회 · 원본 관측 0건 */
  "NO_OBSERVATION",
  /** 최신 원가 행이 품절 — 품절가는 지금 살 수 있는 원가가 아니다 */
  "LATEST_SOLD_OUT",
  /** 최신 확인 묶음에 검증된 원본가(ORIGIN_FX)가 없다 */
  "SOURCE_PRICE_NOT_VERIFIED",
  /** 최신 원가 행에 가격이 없다 */
  "LATEST_NO_PRICE",
  /** 관측은 있으나 원가 근거 행이 없다(MARKET_PROBE / KR_MARKET / 과거 KRW 행뿐) */
  "NO_COST_BASIS_ROW",
  /** 관측 DB 조회 실패 — 「0건」과 다르다 */
  "LOOKUP_FAILED",
] as const;

export type OriginCostUnresolvedReason = (typeof ORIGIN_COST_UNRESOLVED_REASONS)[number];
export type OriginCostVerificationStatus = "VERIFIED" | "UNRESOLVED";
