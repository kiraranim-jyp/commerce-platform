/**
 * 🔵 ORIGIN-STOCK-GATE(CPO 확정 2026-12-27 · PRODUCT_NORTH_STAR 원칙 3)
 *
 * 「실제 구매 가능 여부가 확인되지 않으면 판매 추천을 확정하지 않는다.」
 *
 * 원가는 «재고 불명(soldOut === null)» 이어도 계산한다 — 그것은 기존 UNKNOWN 정책 그대로다
 * (`resolveOriginCostQuote`). 바뀌는 것은 **최종 판정 표시 한 칸** 뿐이다:
 *   🟢 판매 추천(READY) → 🟡 조건부 판매(NEEDS_INFO)
 * 🔴 원가·권장가·마진·수수료·판매 추천 «계산식» 은 건드리지 않는다(입력 불변).
 * 🔴 품절(true)은 이 게이트의 대상이 아니다 — 이미 `SOURCE_SOLD_OUT` 으로 원가가 막힌다.
 */
export const ORIGIN_STOCK_UNKNOWN_REASON =
  "원본 판매처의 재고(구매 가능 여부)가 확인되지 않아 판매 추천을 확정하지 않습니다";

/**
 * 원가가 계산됐는데 그 원가의 원본 관측이 «판매 중(soldOut === false)» 으로 확인되지 않았는가.
 * 관측이 없는 경우(스냅샷 저장가로 만든 원가)도 재고는 확인되지 않은 것이다.
 */
export function isOriginStockUnconfirmed(input: {
  hasCost: boolean;
  latestOriginSoldOut: boolean | null | undefined;
}): boolean {
  if (!input.hasCost) return false;
  return input.latestOriginSoldOut !== false;
}
