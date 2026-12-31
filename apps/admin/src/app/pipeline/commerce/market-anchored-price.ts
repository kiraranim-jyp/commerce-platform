/**
 * 🔵 MI-PRICE-MARKET-ANCHOR-01(CEO 지시 2026-12-31) — **권장 판매가는 국내 최저가 근처다.**
 *
 * > 「권장 판매가는 국내최저가 근처지. 그래야 이익이 많은거니, 최저를 찾는게 목표지」(CEO)
 *
 * 🟢 새 계산식을 만들지 않는다 — 시장 기준 가격은 서버 `computePriceRecommendation` 이 이미 낸다
 *    (CASE A: max(목표가, 국내 최저가 × 0.99) · CASE B: 국내 최저가 · 손실(C)·근거 없음(D) 이면 null).
 *    여기서는 그 값이 있으면 그것을, 없으면 기존 원가 역산 값을 쓴다.
 * 🔴 원가 미확정으로 원가 기준 값이 null 이면 시장 값도 쓰지 않는다(이익을 셀 수 없는 가격을 권장하지 않는다).
 * 🔴 반올림은 «내림» 이다 — 국내 최저가보다 비싸지지 않게.
 */
export function marketAnchoredRecommendedPrice(
  costBasedPriceKrw: number | null,
  marketPriceKrw: number | null | undefined,
  roundingUnit?: number | null,
): number | null {
  if (costBasedPriceKrw == null) return null;
  if (typeof marketPriceKrw !== "number" || !(marketPriceKrw > 0)) return costBasedPriceKrw;
  const unit = typeof roundingUnit === "number" && roundingUnit > 0 ? roundingUnit : 1;
  const floored = Math.floor(marketPriceKrw / unit) * unit;
  return floored > 0 ? floored : costBasedPriceKrw;
}
