/**
 * 🔵 MI-ORIGIN-VERIFY-LOCALE(CPO 승인 2026-12-13) — 원본가 검증이 언어 경로(/en/)를 보존한다.
 * 채택 = 응답 통화 == 매장 기준 통화(/meta.json). 아니면 기존 보조 경로(로케일 제거) · 둘 다 실패면 PRICE_UNAVAILABLE.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifySourcePriceDirect } from "../index";
import { extractShopifyLanguagePrefix } from "../../shopify-product-json";

type Route = { status: number; body?: unknown };
function mockFetch(routes: Record<string, Route>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input); calls.push(url);
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key] : { status: 404 };
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  }));
  return calls;
}
const product = (price: string, currency: string) => ({ product: { title: "Jasmina Coat", vendor: "LM KID GIRLS", handle: "girl-coat-jasmina-cream-pink-sorrel", images: [], options: [], variants: [{ id: 1, title: "04Y", price, price_currency: currency, compare_at_price: null, inventory_management: "shopify", inventory_policy: "deny" }] } });
const META = { "/meta.json": { status: 200, body: { country: "FR", currency: "EUR", name: "Louise Misha" } } };
const EN = "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel";
afterEach(() => vi.unstubAllGlobals());

describe("언어 경로 판별", () => {
  it("/en/products/ 는 언어 경로 · /en-kr/ 와 루트는 아니다", () => {
    expect(extractShopifyLanguagePrefix(EN)).toBe("/en");
    expect(extractShopifyLanguagePrefix("https://x.com/en-kr/products/a")).toBe("");
    expect(extractShopifyLanguagePrefix("https://x.com/products/a")).toBe("");
  });
});

describe("CPO 필수 테스트 6", () => {
  it("① /en/ 정상 응답(EUR = 기준 통화) + ② 루트 404 → VERIFIED_CURRENT EUR 163", async () => {
    const calls = mockFetch({ ...META, "/en/products/girl-coat-jasmina-cream-pink-sorrel.json": { status: 200, body: product("163.00", "EUR") } });
    const v = await verifySourcePriceDirect(EN);
    expect(v.status).toBe("VERIFIED_CURRENT");
    expect(v.price).toEqual({ amount: 163, currency: "EUR" });
    expect(v.attempts?.[0]).toMatchObject({ path: "LANGUAGE_PRESERVED", accepted: true, shopCountry: "FR", shopCurrency: "EUR", reason: "ACCEPTED" });
    expect(calls.some((c) => c.includes("/en/products/"))).toBe(true);
  });
  it("③ 언어 경로가 KRW(기준 통화 아님) → 채택 안 함 · 루트도 404 → PRICE_UNAVAILABLE", async () => {
    mockFetch({ ...META, "/en/products/": { status: 200, body: product("333000", "KRW") } });
    const v = await verifySourcePriceDirect(EN);
    expect(v.status).toBe("PRICE_UNAVAILABLE");
    /* 🟢 기존 파서가 기준 통화와 다른 가격을 먼저 버린다(NO_PRICE) — 어느 쪽이든 «채택 0» 이다. */
    expect(v.attempts?.[0].accepted).toBe(false);
    expect(["NO_PRICE", "CURRENCY_NOT_BASE_MARKET"]).toContain(v.attempts?.[0].reason);
  });
  it("④ 언어 경로가 USD(다른 시장) → 채택 안 함", async () => {
    mockFetch({ ...META, "/en/products/": { status: 200, body: product("209.00", "USD") } });
    const v = await verifySourcePriceDirect(EN);
    expect(v.status).toBe("PRICE_UNAVAILABLE");
    expect(v.attempts?.[0].accepted).toBe(false);
    expect(["NO_PRICE", "CURRENCY_NOT_BASE_MARKET"]).toContain(v.attempts?.[0].reason);
  });
  it("⑤ 기준 통화를 모르면(meta 실패) 언어 경로 가격도 채택 안 함", async () => {
    mockFetch({ "/en/products/": { status: 200, body: product("163.00", "EUR") } });
    const v = await verifySourcePriceDirect(EN);
    expect(v.attempts?.[0].reason).toBe("BASE_CURRENCY_UNKNOWN");
    expect(v.status).toBe("PRICE_UNAVAILABLE");
  });
  it("⑥ 로케일을 보존해도 실패(404) → PRICE_UNAVAILABLE(대체 0)", async () => {
    mockFetch({ ...META });
    const v = await verifySourcePriceDirect(EN);
    expect(v.status).toBe("PRICE_UNAVAILABLE");
    expect(v.price).toBeNull();
    expect(v.attempts?.map((a) => a.path)).toEqual(["LANGUAGE_PRESERVED", "LOCALE_STRIPPED"]);
  });
});

describe("기존 경로 회귀", () => {
  it("/en-kr/(지역 프리픽스)는 언어 경로를 타지 않고 기존처럼 로케일을 벗겨 기준 시장으로 조회", async () => {
    const calls = mockFetch({ "/meta.json": { status: 200, body: { country: "ES", currency: "EUR" } }, "bobochoses.com/products/b226ac114.json": { status: 200, body: product("52.50", "EUR") } });
    const v = await verifySourcePriceDirect("https://bobochoses.com/en-kr/products/b226ac114");
    expect(v.status).toBe("VERIFIED_CURRENT");
    expect(v.price).toEqual({ amount: 52.5, currency: "EUR" });
    expect(v.attempts?.map((a) => a.path)).toEqual(["LOCALE_STRIPPED"]);
    expect(calls.some((c) => c.includes("/en-kr/products/"))).toBe(false);
  });
  it("Shopify 가 아니면 NOT_APPLICABLE(HTTP 0)", async () => {
    const calls = mockFetch({});
    const v = await verifySourcePriceDirect("https://www.smallable.com/en/product/x-434534");
    expect(v.status).toBe("NOT_APPLICABLE");
    expect(calls).toHaveLength(0);
  });
});
