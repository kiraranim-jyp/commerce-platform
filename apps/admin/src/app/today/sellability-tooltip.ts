/**
 * 🔵 CPO 후속 지시 A(2026-12-31) — /today 툴팁의 「예상 마진 N%」는 `computeSellability` 의
 *    (국내 시장 평균가 − 구매원가) ÷ 평균가 이고, 수수료·해외물류비·도착원가 차감 «전» 이다.
 *    상품 상세 「판매 판단 카드」의 순이익률(권장 판매가 · 도착원가 · 수수료 차감 후)과 기준이 다르다.
 *    🔴 계산식은 바꾸지 않는다 — 셀러가 두 숫자를 같은 수익성으로 읽지 않도록 기준만 밝힌다.
 */
export const TODAY_GROSS_MARGIN_NOTE =
  "이 %는 국내 시장 평균가 대비 구매원가 차이(수수료·배송·도착원가 차감 전 총마진)입니다 — 실제로 남는 돈(수수료 차감 후 순이익)은 상품 상세의 「판매 판단 카드」에서 확인하세요.";

export function todaySellabilityTooltip(reason: string, estimatedMarginPercent: number | null): string {
  return estimatedMarginPercent == null ? reason : `${reason}\n${TODAY_GROSS_MARGIN_NOTE}`;
}
