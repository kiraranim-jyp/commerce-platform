import type { CanonicalProductVariant } from "@commerce/shared";
import { judgeVariantStock, type ShopifyStockEvidence } from "./shopify-js-stock";
import type { ShopifyJsonStockFields } from "./shopify-product-json";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 ORIGIN-VARIANT-SOLDOUT-01(CEO 2027-01-02) — **품절이 «확인된» 사이즈만 재고 0 으로 적는다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측(sergiotacchini.com Spacco Track Jacket): 7사이즈 중 M·L 만 판매 가능(`.js` available)인데
 * 원본 변형에 재고가 비어(`inventory_quantity` 를 숨기는 매장) 쿠팡에 7사이즈가 전부 재고 999 로
 * 올라갔다 — 품절 5사이즈도 주문을 받을 수 있게 됐다.
 *
 * `.js` 의 변형별 `available` 을 `.json` 의 재고관리 칸과 «변형 id 로» 합쳐 기존 판정
 * (`judgeVariantStock`) 에 넣는다 — ORIGIN-STOCK-JS-01 과 같은 규칙이다.
 * 🔴 OUT_OF_STOCK 으로 «확인된» 변형만 `stockQuantity: 0`. 판매 가능이어도 수량은 모르므로
 *    비운다(지어내지 않는다). 재고 추적 안 함 + available:false 는 품절로 단정하지 않는다.
 * 🔴 이미 수량이 있는 변형은 건드리지 않는다. `.js` 가 OK 가 아니면 아무것도 바꾸지 않는다.
 */
export function markConfirmedSoldOutVariants(
  variants: readonly CanonicalProductVariant[],
  stockFields: readonly ShopifyJsonStockFields[],
  evidence: ShopifyStockEvidence,
): CanonicalProductVariant[] {
  if (evidence.outcome !== "OK") return [...variants];
  return variants.map((v) => {
    if (v.stockQuantity !== undefined) return v;
    const js = evidence.variants.find((e) => e.id != null && String(e.id) === v.id);
    const jf = stockFields.find((f) => f.id != null && String(f.id) === v.id);
    if (!js || !jf) return v;
    const raw: Parameters<typeof judgeVariantStock>[0] = { available: js.rawAvailable ?? undefined };
    if ("inventory_management" in jf) raw.inventory_management = jf.inventory_management;
    if ("inventory_policy" in jf) raw.inventory_policy = jf.inventory_policy;
    return judgeVariantStock(raw).state === "OUT_OF_STOCK"
      ? { ...v, stockQuantity: 0, stockQuantitySource: "ORIGINAL" }
      : v;
  });
}
