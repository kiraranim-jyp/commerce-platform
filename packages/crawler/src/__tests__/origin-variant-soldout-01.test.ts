import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { markConfirmedSoldOutVariants } from "../shopify-variant-sold-out";
import type { ShopifyStockEvidence } from "../shopify-js-stock";

/** 🔵 ORIGIN-VARIANT-SOLDOUT-01 — 값은 sergiotacchini.com Spacco Track Jacket 실측(2027-01-02)이다. */
const SIZES = ["S", "M", "L", "XL", "2XL", "3XL", "4XL"];
const AVAILABLE = [false, true, true, false, false, false, false];
const variants = SIZES.map((s, i) => ({ id: String(100 + i), optionValues: { Size: s } }));
const stockFields = SIZES.map((_, i) => ({ id: 100 + i, inventory_management: "shopify", inventory_policy: "deny" }));
const evidence = (outcome: ShopifyStockEvidence["outcome"] = "OK"): ShopifyStockEvidence => ({
  source: "SHOPIFY_JS", requestUrl: "x", observedAt: "t", outcome, httpStatus: 200, productState: "IN_STOCK", sizes: [],
  variants: SIZES.map((s, i) => ({ id: 100 + i, options: [s], state: "UNKNOWN", basis: "MISSING", rawAvailable: AVAILABLE[i] })),
});

describe("품절이 확인된 사이즈만 재고 0", () => {
  it("M·L 은 비워 두고(수량 모름) 나머지 5 사이즈는 0", () => {
    const out = markConfirmedSoldOutVariants(variants, stockFields, evidence());
    expect(out.filter((v) => v.stockQuantity === 0).map((v) => v.optionValues.Size)).toEqual(["S", "XL", "2XL", "3XL", "4XL"]);
    expect(out.find((v) => v.optionValues.Size === "M")!.stockQuantity).toBeUndefined();
  });
  it("🔴 재고 추적 안 함 + available:false 는 품절로 단정하지 않는다", () => {
    const untracked = stockFields.map((f) => ({ ...f, inventory_management: null }));
    expect(markConfirmedSoldOutVariants(variants, untracked, evidence()).some((v) => v.stockQuantity === 0)).toBe(false);
  });
  it("🔴 .js 가 OK 가 아니면(429 등) 아무것도 바꾸지 않는다", () => {
    expect(markConfirmedSoldOutVariants(variants, stockFields, evidence("RATE_LIMITED")).some((v) => v.stockQuantity === 0)).toBe(false);
  });
  it("🔴 이미 수량이 있는 변형은 건드리지 않는다", () => {
    const withQty = variants.map((v) => ({ ...v, stockQuantity: 3 }));
    expect(markConfirmedSoldOutVariants(withQty, stockFields, evidence()).every((v) => v.stockQuantity === 3)).toBe(true);
  });
});

describe("배선", () => {
  it("Shopify 원본 추출이 .js 판정을 변형에 반영한다", () => {
    const src = readFileSync(new URL("../site-strategies/shopify.site-strategy.ts", import.meta.url), "utf8");
    expect(src).toContain("markConfirmedSoldOutVariants(variants, result.stockVariants, evidence)");
  });
});
