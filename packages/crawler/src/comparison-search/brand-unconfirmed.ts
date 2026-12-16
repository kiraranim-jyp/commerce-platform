/**
 * 🔵 KIDS 필수정보 흐름(CPO 승인 2026-12-16) — 「브랜드를 확인하지 못했다」 부류.
 *
 * ```
 * SOURCE_BRAND_UNCONFIRMED      원본 브랜드 미확인(입력 문제 · 원본 상품정보 확보)
 * CANDIDATE_BRAND_UNCONFIRMED   후보 브랜드 미확인(증거 문제 · 후보 페이지 수집·추출)
 * BRAND_UNCONFIRMED             옛 이름 — 저장된 과거 기록·fixture 가 쓴다(지우지 않는다)
 * ```
 * 🔴 **진단 정보만** 이다. 셋은 verdict(보류)·가격 집계 자격·셀러 확률에서 **같은 부류** 로
 *    읽혀야 한다 — 소비자는 이 술어 하나를 쓴다(토큰 문자열을 직접 비교하지 않는다).
 * 🔴 의존성 0 — 화면 모듈이 무거운 `cross-seller` 를 끌어오지 않도록 따로 둔다.
 */
export const BRAND_UNCONFIRMED_BLOCKERS: readonly string[] = [
  "BRAND_UNCONFIRMED",
  "SOURCE_BRAND_UNCONFIRMED",
  "CANDIDATE_BRAND_UNCONFIRMED",
];

/** 🔵 이 토큰이 「브랜드 미확인」 부류인가(원본 누락 · 후보 누락 · 옛 이름). */
export function isBrandUnconfirmedBlocker(token: string | null | undefined): boolean {
  return token != null && BRAND_UNCONFIRMED_BLOCKERS.includes(token);
}
