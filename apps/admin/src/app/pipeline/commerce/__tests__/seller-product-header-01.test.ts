/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { CHANNEL_PRICE_ORIGIN_LABEL } from "@commerce/marketplace";
import { productHeaderView, SellerProductHeader } from "../SellerProductHeader";

const f = <T,>(value: T) => ({ value, source: "ORIGINAL", confidence: 1 }) as never;
const product = {
  sourceUrl: "https://www.bobochoses.com/en-kr/products/mush-monster-duo-sweatshirt",
  title: f("Bobo Choses Mush Monster Duo sweatshirt"),
  brand: f("Bobo Choses"),
  sku: f("B226AC042"),
  price: f({ amount: 95, currency: "EUR" }),
  images: [
    { id: "a", originalUrl: "https://cdn/a.jpg", isRepresentative: false },
    { id: "b", originalUrl: "https://cdn/b.jpg", processedUrl: "https://cdn/b-p.jpg", isRepresentative: true },
  ] as never,
};

/** 🔵 SELLER-PRODUCT-HEADER-01 — 가격 비교 위 원본 상품 카드(CEO 2027-01-01). */
describe("SELLER-PRODUCT-HEADER-01", () => {
  it("H-1 대표 이미지 · 상품명 · 브랜드 · 품번 · 원본 가격 · 원본 URL", () => {
    expect(productHeaderView(product)).toEqual({
      imageUrl: "https://cdn/b-p.jpg",
      title: "Bobo Choses Mush Monster Duo sweatshirt",
      brand: "Bobo Choses",
      sku: "B226AC042",
      priceText: "EUR 95",
      sourceUrl: "https://www.bobochoses.com/en-kr/products/mush-monster-duo-sweatshirt",
      sourceHost: "bobochoses.com",
    });
  });
  it("H-2 없는 값은 지어내지 않는다", () => {
    const v = productHeaderView({ ...product, sku: f(""), price: f({ amount: 0, currency: "EUR" }), images: [] as never });
    expect(v.sku).toBeNull();
    expect(v.priceText).toBeNull();
    expect(v.imageUrl).toBeNull();
    expect(productHeaderView({ ...product, price: f({ amount: 88000, currency: "KRW" }) }).priceText).toBe("₩88,000");
    expect(productHeaderView({ ...product, sku: f("") }, "B226AC042").sku).toBe("B226AC042");
    expect(productHeaderView({ ...product, sku: f("") }, null).sku).toBeNull();
  });
  it("H-3 마운트 — 「확인 안 됨」과 원본 링크", async () => {
    // @ts-expect-error act flag
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const c = document.createElement("div");
    const r = createRoot(c);
    await act(async () => r.render(createElement(SellerProductHeader, { view: productHeaderView({ ...product, sku: f("") }) })));
    expect(c.querySelector('[data-testid="seller-product-header-sku"]')?.textContent).toBe("확인 안 됨");
    expect(c.querySelector('[data-testid="seller-product-header-price"]')?.textContent).toBe("EUR 95");
    expect(c.querySelector('[data-testid="seller-product-header-url"]')?.getAttribute("href")).toBe(product.sourceUrl);
    expect(c.querySelector("img")?.getAttribute("src")).toBe("https://cdn/b-p.jpg");
    await act(async () => r.unmount());
  });
  it("H-4 배선 — 원본 상품 카드가 가격 비교보다 먼저", () => {
    const src = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8");
    const h = src.indexOf("<SellerProductHeader");
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThan(src.indexOf("<SellerPriceBoard"));
  });
  it("H-5 커머스 화면 가격 출처 — 원가 계산값을 「권장 판매가격」이라 부르지 않는다", () => {
    expect(CHANNEL_PRICE_ORIGIN_LABEL.PRODUCT_SUGGESTED).toBe("원가 기준 계산가");
    const cps = readFileSync(join(__dirname, "../ChannelPriceSection.tsx"), "utf8");
    expect(cps).toContain("「권장가 전 커머스 적용」");
  });
});
