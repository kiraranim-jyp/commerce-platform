import { describe, expect, it, vi } from "vitest";
import { fetchShopifyProductJson } from "../shopify-product-json";

/**
 * 🔵 KR-BUYER-PRICE-COST-ISOLATION-01(CPO 결정 2026-12-28 · PR#93 후속) — Houseofkids/Liewood 모양.
 *
 * /meta.json = { country: DK, currency: EUR }. 원본 요청은 상점 국가로 고정(`?country=DK`)되고 Shopify 는
 * 덴마크 시장 가격표(DKK)를 돌려준다 ⟹ 상점 통화(EUR)와 달라 기존 검증이 **거부** 한다(원가 미확정).
 * 🔴 이 계약이 지키는 것: ⒜ 거부 유지(통화 검증 완화 0) ⒝ 다른 국가(`?country=KR`)로 «갈아타서» 원가를 채우지 않는다.
 * 🔴 네트워크 0 — `fetchWithDomainRateLimit` 모킹(mi-p0-05a3 계약과 같은 방식).
 */
const asked: string[] = [];
const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    asked.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === "/meta.json") return jsonResponse({ country: "DK", currency: "EUR", ships_to_countries: ["DK", "KR"] });
    if (parsed.pathname.endsWith(".json")) {
      /** 실측(2026-12-28): ?country=DK → 41.97 DKK · ?country=KR → 4.79 EUR. */
      const dk = parsed.searchParams.get("country") === "DK";
      return jsonResponse({
        product: {
          title: "MP Denmark Julia socks",
          vendor: "MP Denmark",
          options: [{ name: "Title", values: ["Default Title"] }],
          variants: [
            { id: 1, option1: "Default Title", price: dk ? "41.97" : "4.79", price_currency: dk ? "DKK" : "EUR", inventory_management: "shopify", inventory_policy: "deny", inventory_quantity: 3 },
          ],
        },
      });
    }
    throw new Error(`픽스처에 없는 경로다: ${parsed.pathname}`);
  },
}));

describe("DK 시장 가격표(DKK) ≠ 상점 통화(EUR)", () => {
  it("D-1 원본 요청은 상점 국가 ?country=DK 로 묻는다", async () => {
    asked.length = 0;
    await fetchShopifyProductJson("https://hk-test.example/products/mp-denmark-julia-socks-cream");
    expect(asked.some((u) => u.endsWith("/products/mp-denmark-julia-socks-cream.json?country=DK"))).toBe(true);
  });
  it("D-2 🔴 DKK 응답은 거부된다 — 가격을 내놓지 않는다(DKK 를 EUR 로 간주하지 않는다)", async () => {
    const r = await fetchShopifyProductJson("https://hk-test.example/products/mp-denmark-julia-socks-cream");
    expect(r?.productData.price ?? null).toBeNull();
  });
  it("D-3 🔴 다른 국가(?country=KR)로 갈아타 원가를 채우지 않는다", async () => {
    asked.length = 0;
    await fetchShopifyProductJson("https://hk-test.example/products/mp-denmark-julia-socks-cream");
    expect(asked.some((u) => /country=KR/i.test(u))).toBe(false);
  });
});
