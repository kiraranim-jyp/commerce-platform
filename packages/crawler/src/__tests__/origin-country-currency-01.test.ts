import { describe, expect, it, vi } from "vitest";
import { fetchShopifyProductJson, pinnedCountryCurrencyFor } from "../shopify-product-json";

/**
 * 🔵 ORIGIN-COUNTRY-CURRENCY-01 — 매장 국가로 고정한 요청이 그 나라 공식 통화로 답하면 원본가다.
 * 실측(2026-12-30): liewood.com · houseofkids.com `/meta.json` = {country: DK, currency: EUR},
 * `?country=DK` 응답 = DKK. A3 가 그것을 거부해 100개 배치 두 매장 17/17 원가가 비었다.
 * 🔴 네트워크 0 — 기존 A3 계약과 같은 방식으로 `fetchWithDomainRateLimit` 를 모킹한다.
 */
let meta: unknown = { country: "DK", currency: "EUR" };
let cur: string | null = "DKK";
let amount = "170.00";
let compareAt: string | null = null;
const requested: string[] = [];

const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    requested.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === "/meta.json") return jsonResponse(meta);
    const v = (id: number, option1: string) => ({
      id,
      option1,
      price: amount,
      ...(cur ? { price_currency: cur } : {}),
      ...(compareAt ? { compare_at_price: compareAt, compare_at_price_currency: cur } : {}),
      inventory_management: "shopify",
      inventory_policy: "deny",
      inventory_quantity: 1,
    });
    const variants = [v(1, "S"), v(2, "M")];
    return jsonResponse({ product: { title: "Kai Cup", vendor: "Liewood", options: [{ name: "Size", values: ["S", "M"] }], variants } });
  },
}));

async function run(o: { meta?: unknown; cur?: string | null; amount?: string; compareAt?: string | null; url?: string }) {
  meta = o.meta ?? { country: "DK", currency: "EUR" };
  cur = o.cur === undefined ? "DKK" : o.cur;
  amount = o.amount ?? "170.00";
  compareAt = o.compareAt ?? null;
  requested.length = 0;
  return fetchShopifyProductJson(o.url ?? "https://liewood.com/products/kai-cup");
}

describe("ORIGIN-COUNTRY-CURRENCY-01", () => {
  it("P-1 DK 고정 요청의 DKK 응답은 원본가로 쓴다 — 라벨도 DKK", async () => {
    const r = await run({});
    expect(requested.some((u) => u.includes("?country=DK"))).toBe(true);
    expect(r?.productData.price).toEqual({ amount: 170, currency: "DKK" });
  });
  it("P-2 옵션 가격·정가도 같은 규칙(세 자리 같은 술어)", async () => {
    const r = await run({ compareAt: "200.00" });
    expect(r?.productData.regularPrice).toEqual({ amount: 200, currency: "DKK" });
    const vs = r?.productData.variants ?? [];
    expect(vs.length).toBe(2);
    for (const v of vs) expect(v.price).toEqual({ amount: 170, currency: "DKK" });
  });
  it("P-3 기준 통화로 답하는 매장은 기존 그대로(EUR)", async () => {
    const r = await run({ cur: "EUR", amount: "20.00" });
    expect(r?.productData.price).toEqual({ amount: 20, currency: "EUR" });
  });
  it("N-1 KRW(접속 지역 통화)는 DK 고정이어도 거부한다", async () => {
    const r = await run({ cur: "KRW", amount: "270400" });
    expect(r?.productData.price).toBeUndefined();
    for (const v of r?.productData.variants ?? []) expect(v.price).toBeUndefined();
  });
  it("N-2 고정 국가와 다른 제3 통화는 거부한다", async () => {
    const r = await run({ cur: "SEK" });
    expect(r?.productData.price).toBeUndefined();
  });
  it("N-3 표에 없는 나라는 추정하지 않는다(기존 거부 유지)", async () => {
    const r = await run({ meta: { country: "ZZ", currency: "EUR" } });
    expect(r?.productData.price).toBeUndefined();
  });
  it("N-4 국가 없이 통화로 고정한 요청은 허용 규칙이 없다", async () => {
    const r = await run({ meta: { currency: "EUR" } });
    expect(requested.some((u) => u.includes("?currency=EUR"))).toBe(true);
    expect(r?.productData.price).toBeUndefined();
  });
  it("N-5 로케일 요청에는 고정 국가 통화가 없다", () => {
    expect(pinnedCountryCurrencyFor("DK", "/en-kr")).toBeNull();
    expect(pinnedCountryCurrencyFor(null, "")).toBeNull();
    expect(pinnedCountryCurrencyFor("dk", "")).toBe("DKK");
    /** 🔴 매핑에 없는 나라는 통화를 추정하지 않는다 — 응답에 통화 코드가 있다는 것만으로 허용하지 않는다. */
    expect(pinnedCountryCurrencyFor("ZZ", "")).toBeNull();
    expect(pinnedCountryCurrencyFor("KR", "")).toBeNull();
  });
});
