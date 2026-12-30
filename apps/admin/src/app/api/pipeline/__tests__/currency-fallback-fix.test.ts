/**
 * 🔴🔴 CURRENCY-FALLBACK-FIX 계약 (CPO 승인 2026-12-20)
 *
 * A. 문자열 통화 추정(`resolveSourcePrice`) — 실측 오판 넷을 막고 정상 USD/CAD/AUD/SEK 는 유지
 * B. 통화 보강(`fillMissingCurrency`) — 붙이기 전에 페이지가 밝힌 방문자 표시 통화와 대조
 * C. `.json` 통화 누락 폴백 — **계측만**(동작 불변)
 * 네트워크 0 — Shopify 응답은 가짜로 끼운다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSourcePrice } from "@commerce/pricing/src/price-validity";

describe("A. 문자열 통화 추정 — 실측 오판 차단", () => {
  it.each([
    ["CA$84.00", "CAD", 84],
    ["C$84", "CAD", 84],
    ["$84.00 CAD", "CAD", 84],
    ["A$ 120", "AUD", 120],
    ["AU$120", "AUD", 120],
    ["NZ$ 50", "NZD", 50],
    ["HK$ 300", "HKD", 300],
    ["S$ 40", "SGD", 40],
    ["DKK 734,96", "DKK", 734.96],
    ["SALE 20 EUR $", "EUR", 20],
  ])("🔴 %s → %s (전에는 USD/SEK 로 오판)", (raw, currency, amount) => {
    expect(resolveSourcePrice(raw, null)).toMatchObject({ validity: "VALID", currency, amount });
  });

  it.each(["734,96 kr.", "8.250 kr", "1.234,56 kr", "¥8,250"])("🔴 모호한 기호 %s 는 근거 없이 추정하지 않는다(MISSING)", (raw) => {
    const r = resolveSourcePrice(raw, null);
    expect(r.validity).toBe("MISSING");
    expect(r.currency).toBeNull();
  });

  it.each([
    ["$20", "USD", 20],
    ["NEW $20", "USD", 20],
    ["35,00 $US", "USD", 35],
    ["US$ 20", "USD", 20],
    ["USD 98.00", "USD", 98],
    ["CAD 84", "CAD", 84],
    ["AUD 120.50", "AUD", 120.5],
    ["299 SEK", "SEK", 299],
    ["29,00 €", "EUR", 29],
    ["£77", "GBP", 77],
  ])("🟢 정상 사례 회귀 — %s → %s", (raw, currency, amount) => {
    expect(resolveSourcePrice(raw, null)).toMatchObject({ validity: "VALID", currency, amount });
  });

  it("🟢 명시 통화가 있으면 문자열 추정을 하지 않는다(기존 그대로)", () => {
    expect(resolveSourcePrice("CA$84", "USD")).toMatchObject({ currency: "USD", amount: 84 });
    expect(resolveSourcePrice("299 kr", "SEK")).toMatchObject({ validity: "VALID", currency: "SEK" });
  });
});

/* ── B. 통화 보강 ─────────────────────────────────────────────────────────── */
let jsResult: unknown = null;
let html = "";
vi.mock("@commerce/crawler/src/shopify-product-json", async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return {
    ...actual,
    fetchShopifyProductJson: async () => null,
    fetchShopifyProductJs: async () => structuredClone(jsResult),
    fetchPlainHtml: async () => html,
  };
});

function pageHtml(ld: { price: number; currency: string } | null, active: string | null): string {
  const ldTag = ld
    ? `<script type="application/ld+json">${JSON.stringify({
        "@type": "Product",
        name: "Girl Coat",
        offers: { "@type": "Offer", price: ld.price, priceCurrency: ld.currency },
      })}</script>`
    : "";
  const activeTag = active ? `<script>Shopify.currency = {"active":"${active}","rate":"1.0"};</script>` : "";
  return `<html><head>${ldTag}${activeTag}</head><body></body></html>`;
}

describe("B. fillMissingCurrency — 방문자 표시 통화와 라벨 대조", () => {
  const url = "https://shop.example/products/girl-coat";
  let strategy: typeof import("@commerce/crawler/src/site-strategies/shopify.site-strategy").shopifySiteStrategy;
  beforeEach(async () => {
    vi.resetModules();
    ({ shopifySiteStrategy: strategy } = await import("@commerce/crawler/src/site-strategies/shopify.site-strategy"));
    /** 🔴 `.js` 는 통화 칸이 없다 — 기준 통화를 몰라 빈 통화로 돌아온 상태. */
    jsResult = {
      images: [],
      shopMeta: null,
      productData: { title: "Girl Coat", brand: "Louise Misha", price: { amount: 333000, currency: "" }, options: [] },
    };
  });

  it("B-1 🔴 KRW 표시 금액 + EUR 고정 라벨(Louise Misha 모양) → 붙이지 않는다(통화 미확정)", async () => {
    html = pageHtml({ price: 333000, currency: "EUR" }, "KRW");
    const r = await strategy.fallback!(url);
    expect(r?.productData.price).toEqual({ amount: 333000, currency: "" });
  });

  it("B-2 🔴 금액을 고쳐 쓰지 않는다 — 163 이나 다른 통화로 바꾸지 않는다", async () => {
    html = pageHtml({ price: 333000, currency: "EUR" }, "KRW");
    const r = await strategy.fallback!(url);
    expect(r?.productData.price?.amount).toBe(333000);
    expect(r?.productData.price?.currency).not.toBe("KRW");
  });

  it("B-3 🟢 라벨과 표시 통화가 같으면 기존대로 채운다", async () => {
    html = pageHtml({ price: 333000, currency: "KRW" }, "KRW");
    const r = await strategy.fallback!(url);
    expect(r?.productData.price).toEqual({ amount: 333000, currency: "KRW" });
  });

  it("B-4 🟢 표시 통화를 밝히지 않는 페이지는 기존 동작 그대로 채운다", async () => {
    html = pageHtml({ price: 163, currency: "EUR" }, null);
    jsResult = { ...(jsResult as object), productData: { title: "t", price: { amount: 163, currency: "" }, options: [] } };
    const r = await strategy.fallback!(url);
    expect(r?.productData.price).toEqual({ amount: 163, currency: "EUR" });
  });

  it("B-5 🟢 이미 통화가 있으면 보강 자체를 하지 않는다(기존 그대로)", async () => {
    html = pageHtml({ price: 1, currency: "KRW" }, "KRW");
    jsResult = { ...(jsResult as object), productData: { title: "t", price: { amount: 163, currency: "EUR" }, options: [] } };
    const r = await strategy.fallback!(url);
    expect(r?.productData.price).toEqual({ amount: 163, currency: "EUR" });
  });
});

/* ── C. .json 폴백 계측(동작 불변) ─────────────────────────────────────────── */
function codeOnly(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}
const JSON_SRC = codeOnly(
  readFileSync(join(__dirname, "../../../../../../../packages/crawler/src/shopify-product-json.ts"), "utf8"),
);

describe("C. .json 통화 누락 폴백 — 계측만", () => {
  it("C-1 🔵 통화가 없는 응답에서 상점 통화를 붙인 순간을 기록한다", () => {
    expect(JSON_SRC).toMatch(/if \(price && variant\?\.price != null && !variant\.price_currency\?\.trim\(\)\) \{\s*recordShopifyCurrencyFallback\(url, localePrefix, shopCurrency\);/);
    expect(JSON_SRC).toContain('stage: localePrefix ? "LOCALE_JSON" : "CANONICAL_JSON"');
  });

  it("C-2 🔴 동작은 그대로 — 통화가 없는 응답은 상점 기준 통화로 폴백한다", () => {
    /** 🔵 ORIGIN-COUNTRY-CURRENCY-01(CPO B안 2026-12-30) — 통화 결정식은 `canonicalPriceLabel` 하나로 모였다.
     *    통화 없는 응답의 폴백(상점 기준 통화)은 그대로이고, 대표가가 그 함수를 쓴다. */
    expect(JSON_SRC).toContain("return shopCurrency ?? (declaredRaw ?? \"\").toUpperCase();");
    expect(JSON_SRC).toContain("currency: canonicalPriceLabel(variant.price_currency, localePrefix, shopCurrency, pinnedCountryCurrency),");
  });

  it("C-3 🔴 로그에 가격 원문·전체 URL·handle 을 남기지 않는다", () => {
    const fnBody = JSON_SRC.slice(
      JSON_SRC.indexOf("function recordShopifyCurrencyFallback("),
      JSON_SRC.indexOf("function resolveRegularPrice("),
    );
    /** 🔴 함수 인자(`url: string`)가 아니라 «로그로 나가는 객체» 만 본다. */
    const logged = fnBody.slice(fnBody.indexOf("JSON.stringify({"), fnBody.indexOf("})}`"));
    expect(logged).toContain("host,");
    for (const banned of ["amount", "handle", "title", "url"]) expect(logged, banned).not.toContain(banned);
  });
});
