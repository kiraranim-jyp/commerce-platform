/**
 * 🔵 MI-ORIGIN-PRODUCT-LEVEL-CODE — variant 바코드 귀속 (CPO 2차 검토 D).
 * fixture = louisemisha.com `/products/girl-coat-jasmina-cream-pink-sorrel.json` 실제 응답(2026-12-13 · 본문·이미지만 축약).
 * 네트워크 0 — 운영 함수 fetchShopifyProductJson 을 그대로 부르고 요청 계층만 대체한다.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const raw = JSON.parse(readFileSync(resolve(__dirname, "fixtures/louise-misha-jasmina-product.json"), "utf8"));

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  fetchWithDomainRateLimit: vi.fn(async (url: string) => {
    if (url.includes("/meta.json")) return new Response(JSON.stringify({ currency: "EUR", country: "FR" }), { status: 200 });
    if (url.includes("/products/girl-coat-jasmina-cream-pink-sorrel.json")) return new Response(JSON.stringify(raw), { status: 200 });
    return new Response("", { status: 404 });
  }),
}));

import { fetchShopifyProductJson } from "../shopify-product-json";

describe("variant 바코드", () => {
  it("각 variant 의 바코드가 «같은 variant» 에 붙고 SKU 와 별도 칸이다", async () => {
    const r = await fetchShopifyProductJson("https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel");
    const variants = r!.productData.variants!;
    expect(variants).toHaveLength(raw.product.variants.length);
    for (const src of raw.product.variants) {
      const v = variants.find((x) => x.id === String(src.id))!;
      expect(v.barcode).toBe(src.barcode);
      expect(v.sku).toBe(src.sku);
      expect(v.barcode).not.toBe(v.sku);
    }
    expect(variants.find((x) => x.id === "56814065877374")!.barcode).toBe("3664368594549");
  });
  it("🔴 상품 단위 코드와 섞이지 않는다 — 바코드는 FM 코드도 상품 단위 칸도 아니다", async () => {
    const r = await fetchShopifyProductJson("https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel");
    expect(r!.productData.shopifyTags).toContain("FM-GRI-W26-R0300");
    for (const v of r!.productData.variants!) expect(v.barcode).not.toMatch(/GRI-W26-R0300/);
    expect((r!.productData as { sku?: string }).sku).toBeUndefined();
  });
  it("바코드가 없는 variant 는 칸이 없다(기존 sku 와 같은 계약 · 지어내지 않는다)", async () => {
    const saved = raw.product.variants[0].barcode;
    raw.product.variants[0].barcode = "";
    try {
      const r = await fetchShopifyProductJson("https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel");
      expect(r!.productData.variants!.find((x) => x.id === String(raw.product.variants[0].id))!.barcode).toBeUndefined();
    } finally {
      raw.product.variants[0].barcode = saved;
    }
  });
});
