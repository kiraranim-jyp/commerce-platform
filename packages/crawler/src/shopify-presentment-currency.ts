/**
 * 🔴 P0 ORIGIN-PRICE-CURRENCY(CPO 2026-12-20) — Shopify 페이지가 스스로 밝힌 «방문자 표시 통화».
 * 순수 함수 · 추가 HTTP 0.
 *
 * 실측(louisemisha.com Jasmina Coat · 2026-12-20):
 *   한국 접속  JSON-LD offers `333000.0` + `priceCurrency: "EUR"` · `Shopify.currency = {"active":"KRW"}`
 *   운영(일본 출구) 저장값 `37200 EUR` — en-jp 관측 `37200 JPY` 와 같은 금액 · 실제 EUR 가격은 163
 * ⟹ 이 테마는 JSON-LD 금액을 방문자 통화로 적으면서 통화 라벨은 상점 기본 통화로 «고정» 한다.
 *    라벨을 믿으면 원가가 수백 배 틀어진다(추천 판매가 ₩68,680,000).
 */
export function extractShopifyActiveCurrency(html: string | null | undefined): string | null {
  if (!html) return null;
  const m = /Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Za-z]{3})"/.exec(html);
  return m ? m[1].toUpperCase() : null;
}

/**
 * 가격 라벨이 페이지의 방문자 표시 통화와 «다르면» 그 금액의 통화를 확인할 수 없다.
 * 🔴 표시 통화를 모르면(Shopify 아님 등) 판단하지 않는다 — 기존 동작 그대로.
 */
export function priceCurrencyConflictsWithPresentment(
  priceCurrency: string | null | undefined,
  presentmentCurrency: string | null,
): boolean {
  if (!presentmentCurrency) return false;
  const label = priceCurrency?.trim().toUpperCase();
  if (!label) return false;
  return label !== presentmentCurrency;
}
