/**
 * 🔵 MI-ORIGIN-MARKET-PERSIST(CPO 2026-12-13) — 원본 probe 가 언어 전용 경로로 매장 기준 시장(FR·EUR)을 남긴다.
 * 실측 원인: 로케일을 벗긴 요청이 한국 IP 에서 KRW → 매장 통화(EUR)와 어긋나 거부 → probe null →
 * ORIGIN_FX 관측 행의 market_country 가 비었다(기존 칸이 있는데 못 채웠다).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let responder: (url: string) => unknown = () => null;
vi.mock("../shopify-product-json", async (orig) => {
  const real = await orig<typeof import("../shopify-product-json")>();
  return { ...real, fetchShopifyProductJson: vi.fn(async (url: string) => { calls.push(url); return responder(url); }) };
});
import { probeOriginAndKrMarkets } from "../shopify-market-probe";

const meta = { currency: "EUR", country: "FR", name: "Louise Misha" };
const ok = (amount: number, currency: string) => ({ productData: { price: { amount, currency } }, shopMeta: meta });

beforeEach(() => { calls.length = 0; });

describe("원본 probe — 언어 전용 경로 보조", () => {
  it("벗긴 요청이 실패하고 /en/ 이 EUR 를 주면 그것을 원본 관측으로 쓴다(국가 FR 보존)", async () => {
    responder = (u) => (u.includes("/en/products/") ? ok(163, "EUR") : null);
    const r = await probeOriginAndKrMarkets("https://louisemisha.com/en/products/girl-coat-jasmina");
    expect(r?.origin).toMatchObject({ marketCode: "", amount: 163, currency: "EUR", shopMeta: { country: "FR" } });
    expect(calls.some((u) => u.startsWith("https://louisemisha.com/en/products/"))).toBe(true);
  });
  it("🔴 /en/ 이 매장 통화와 다른 통화를 주면 채택하지 않는다", async () => {
    responder = (u) => (u.includes("/en/products/") ? ok(333000, "KRW") : null);
    const r = await probeOriginAndKrMarkets("https://louisemisha.com/en/products/girl-coat-jasmina");
    expect(r?.origin).toBeNull();
  });
  it("벗긴 요청이 성공하면 추가 요청을 하지 않는다(기존 동작 불변)", async () => {
    responder = (u) => (u.includes("/en-kr/") ? null : ok(52.5, "EUR"));
    const r = await probeOriginAndKrMarkets("https://louisemisha.com/en/products/bolder");
    expect(r?.origin?.amount).toBe(52.5);
    expect(calls.filter((u) => u.includes("/en/products/")).length).toBe(0);
  });
  it("지역 로케일(/en-kr/) 원본은 언어 경로를 시도하지 않는다", async () => {
    responder = () => null;
    await probeOriginAndKrMarkets("https://www.junioredition.com/en-kr/products/x");
    expect(calls.length).toBe(2);
  });
});
