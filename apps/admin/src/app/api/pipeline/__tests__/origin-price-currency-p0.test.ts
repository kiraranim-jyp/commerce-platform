/**
 * 🔴 P0 ORIGIN-PRICE-CURRENCY(CPO 2026-12-20) — 방문자 통화 금액에 상점 기본 통화 라벨이 붙은
 * JSON-LD 가격을 원상품 가격으로 쓰지 않는다. 실측 근거: louisemisha Jasmina Coat
 * (일본 출구 저장값 37200 EUR · en-jp 관측 37200 JPY · 실제 EUR 163). 네트워크 0.
 */
import { describe, expect, it } from "vitest";
import { extractProductData } from "@commerce/crawler/src/product-data-extractor";
import {
  extractShopifyActiveCurrency,
  priceCurrencyConflictsWithPresentment,
} from "@commerce/crawler/src/shopify-presentment-currency";
import { buildCanonicalProduct } from "../canonical-product";
import { resolveListingPrice } from "@commerce/pricing";

/** microdata·dom 은 이 계약의 대상이 아니다 — 비어 있는 페이지로 둔다. */
const blankPage = { evaluate: async () => ({}) } as never;

const page = (offer: { price: string; currency: string }, active: string | null) => `<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Jasmina Coat","brand":{"@type":"Brand","name":"LM KID GIRLS"},"sku":"GRI-W26-R0300-CR.PINK-S-CR.FLOW-B.-04Y-103921","offers":[{"@type":"Offer","price":"${offer.price}","priceCurrency":"${offer.currency}","availability":"http://schema.org/InStock"}]}</script>
${active ? `<script>Shopify.currency = {"active":"${active}","rate":"1.0"};</script>` : ""}
</head><body><h1>Jasmina Coat</h1></body></html>`;

describe("A. 표시 통화 읽기·충돌 판단 — 순수 함수", () => {
  it("A-1 Shopify.currency.active 를 읽는다", () => {
    expect(extractShopifyActiveCurrency('Shopify.currency = {"active":"KRW","rate":"1468.42911"};')).toBe("KRW");
    expect(extractShopifyActiveCurrency("<html></html>")).toBeNull();
  });
  it("A-2 라벨 ≠ 표시 통화 → 충돌 · 같으면 · 표시 통화를 모르면 → 충돌 아님", () => {
    expect(priceCurrencyConflictsWithPresentment("EUR", "JPY")).toBe(true);
    expect(priceCurrencyConflictsWithPresentment("eur", "EUR")).toBe(false);
    expect(priceCurrencyConflictsWithPresentment("EUR", null)).toBe(false);
  });
});

describe("B. 원상품 추출 — 운영 함수 extractProductData", () => {
  it("B-1 🔴 Louise Misha 일본 출구 모양: 37200 + EUR 라벨 + 표시 통화 JPY → 가격을 쓰지 않는다", async () => {
    const { data } = await extractProductData(page({ price: "37200.0", currency: "EUR" }, "JPY"), blankPage);
    expect(data.price).toBeUndefined();
    expect(data.priceValidity).toBe("MISSING");
  });
  it("B-2 🔴 한국 접속 모양: 333000 + EUR 라벨 + 표시 통화 KRW → 쓰지 않는다", async () => {
    const { data } = await extractProductData(page({ price: "333000.0", currency: "EUR" }, "KRW"), blankPage);
    expect(data.price).toBeUndefined();
  });
  it("B-3 🟢 표시 통화가 라벨과 같으면(163 EUR · active EUR) 기존대로 쓴다", async () => {
    const { data, sources } = await extractProductData(page({ price: "163.0", currency: "EUR" }, "EUR"), blankPage);
    expect(data.price).toEqual({ amount: 163, currency: "EUR" });
    expect(sources.price).toBe("json-ld");
  });
  it("B-4 🟢 표시 통화를 밝히지 않는 페이지(Shopify 아님)는 기존 동작 그대로", async () => {
    const { data } = await extractProductData(page({ price: "163.0", currency: "EUR" }, null), blankPage);
    expect(data.price).toEqual({ amount: 163, currency: "EUR" });
  });
  it("B-5 🔴 37200 을 163 이나 JPY 로 «고쳐» 쓰지 않는다 — 값 자체가 없다", async () => {
    const { data } = await extractProductData(page({ price: "37200.0", currency: "EUR" }, "JPY"), blankPage);
    expect(JSON.stringify(data.price ?? null)).not.toMatch(/163|JPY|37200/);
  });
});

describe("C. 추천 판매가격 — 통화 미확정 가격으로 계산하지 않는다", () => {
  const LM = "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel";
  it("C-1 🔴 충돌 가격 → canonical 가격 미확정 → 권장가 UNRESOLVED(수천만 원이 나오지 않는다)", async () => {
    const { data, sources } = await extractProductData(page({ price: "37200.0", currency: "EUR" }, "JPY"), blankPage);
    const p = buildCanonicalProduct(LM, { ...data, options: data.options ?? [] }, sources, []);
    expect(p.priceValidity).not.toBe("VALID");
    const r = resolveListingPrice({ priceOverrideKrw: null, originalAmount: p.price.value.amount, originalCurrency: p.price.value.currency, priceBreakdown: { feePercent: 10, marginPercent: 30, shippingKrw: 12000 }, priceValidity: (p.priceValidity ?? "MISSING") as never }, { EUR: 1439.74, KRW: 1 });
    expect(r.priceKrw).toBeNull();
    expect(r.source).toBe("UNRESOLVED");
  });
  it("C-2 🟢 정상 163 EUR 은 권장가가 정상 범위로 계산된다(수백만 원 미만)", async () => {
    const { data, sources } = await extractProductData(page({ price: "163.0", currency: "EUR" }, "EUR"), blankPage);
    const p = buildCanonicalProduct(LM, { ...data, options: data.options ?? [] }, sources, []);
    const r = resolveListingPrice({ priceOverrideKrw: null, originalAmount: p.price.value.amount, originalCurrency: p.price.value.currency, priceBreakdown: { feePercent: 10, marginPercent: 30, shippingKrw: 12000 }, priceValidity: (p.priceValidity ?? "MISSING") as never }, { EUR: 1439.74, KRW: 1 });
    expect(r.priceKrw).not.toBeNull();
    expect(r.priceKrw!).toBeLessThan(1_000_000);
  });
});
