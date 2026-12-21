import { describe, expect, it, vi } from "vitest";
import {
  fetchShopifyProductJson,
  shopifyVariantStockState,
  shopifyVariantsAvailability,
} from "../shopify-product-json";
import { shopifyVariantAvailability } from "../comparison-search/product-url-facts";

/**
 * 🔴🔴 MI-STOCK-CODE-01 STEP 1(CPO 승인 2026-12-13) — **재고 칸이 없으면 «모른다»**.
 *
 * 실측: Production `price_observations` · source=SELLER_ORIGIN · 2026-09~12
 *   bobochoses.com      942건 → sold_out=true **942**(100%)
 *   junioredition.com   603건 → sold_out=true 0
 *   smallable.com       248건 → sold_out=true 0
 * 예전 식 `inventory_quantity ?? 0` 은 수량을 «주지 않는» 매장을 전부 품절로 적었다.
 *
 * 🔴 세 상태를 섞지 않는다(CPO):
 *   true  판매 가능이 «확인됨» · false 품절이 «확인됨» · null 확인 불가
 * 🔴 확인 불가를 판매중으로 바꾸지 않는다.
 */

const NO_QTY = { inventory_management: "shopify", inventory_policy: "deny" } as const;

describe("① variant 하나의 재고 상태", () => {
  it("재고추적 안 함 → available 근거가 없으면 null · available:true 면 true", () => {
    /** 🔴 WEEK-CLOSE(CPO 2026-12-21) 재고 정책으로 의미가 바뀌었다 — 재고 추적 안 함만으로는 판매중 근거가 아니다(.js judgeVariantStock 과 같은 의미). */
    expect(shopifyVariantStockState({ inventory_management: null })).toBeNull();
    expect(shopifyVariantStockState({ inventory_management: null, available: true })).toBe(true);
  });
  it("backorder 허용 → true (수량 0 이어도)", () => {
    expect(shopifyVariantStockState({ inventory_management: "shopify", inventory_policy: "continue", inventory_quantity: 0 })).toBe(true);
  });
  it("수량 > 0 → true", () => {
    expect(shopifyVariantStockState({ ...NO_QTY, inventory_quantity: 2 })).toBe(true);
  });
  it("수량을 «주고» 0 → false (품절 확인)", () => {
    expect(shopifyVariantStockState({ ...NO_QTY, inventory_quantity: 0 })).toBe(false);
  });
  it("🔴 수량 칸이 없다 → null (품절이 아니다)", () => {
    expect(shopifyVariantStockState(NO_QTY)).toBeNull();
  });
});

describe("② 상품 단위 판매여부", () => {
  it("variants 없음 → null", () => {
    expect(shopifyVariantsAvailability(undefined)).toBeNull();
    expect(shopifyVariantsAvailability([])).toBeNull();
  });
  it("하나라도 판매 가능 확인 → true", () => {
    expect(shopifyVariantsAvailability([{ ...NO_QTY, inventory_quantity: 0 }, { ...NO_QTY, inventory_quantity: 1 }])).toBe(true);
  });
  it("전부 품절 확인 → false", () => {
    expect(shopifyVariantsAvailability([{ ...NO_QTY, inventory_quantity: 0 }, { ...NO_QTY, inventory_quantity: 0 }])).toBe(false);
  });
  it("🔴 확인 불가가 남아 있으면 null — 품절로 확정하지 않는다", () => {
    expect(shopifyVariantsAvailability([{ ...NO_QTY, inventory_quantity: 0 }, NO_QTY])).toBeNull();
    expect(shopifyVariantsAvailability([NO_QTY, NO_QTY])).toBeNull();
  });
  it("후보 경로(WU-136)와 원본 경로가 «같은» 판정을 낸다 — owner 하나", () => {
    const cases = [[NO_QTY], [{ ...NO_QTY, inventory_quantity: 0 }], [{ inventory_management: null }], []];
    for (const variants of cases) {
      expect(shopifyVariantAvailability({ variants })).toBe(shopifyVariantsAvailability(variants));
    }
  });
});

/** bobochoses.com 모양 — inventory_management "shopify" · 수량 칸 없음. */
const BOBO_VARIANTS = [
  { id: 1, option1: "4-5Y", price: "52.50", ...NO_QTY },
  { id: 2, option1: "6-7Y", price: "52.50", ...NO_QTY },
];
const QTY_VARIANTS = [
  { id: 11, option1: "S", price: "40.00", ...NO_QTY, inventory_quantity: 0 },
  { id: 12, option1: "M", price: "41.00", ...NO_QTY, inventory_quantity: 0 },
];
let current: unknown[] = BOBO_VARIANTS;

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => body } as unknown as Response;
}
vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    const parsed = new URL(url);
    if (parsed.pathname === "/meta.json") return jsonResponse({ currency: "EUR", country: "ES", name: "Bobo Choses" });
    if (parsed.pathname.endsWith(".json"))
      return jsonResponse({ product: { title: "Beast sweatshirt", vendor: "Bobo Choses", options: [{ name: "Size", values: ["a", "b"] }], variants: current } });
    throw new Error(`픽스처에 없는 경로: ${parsed.pathname}`);
  },
}));

const URL0 = "https://bobochoses.com/products/b226ac035-beast-sweatshirt";

describe("③ 원본 파서 — bobochoses 모양", () => {
  it("🔴 수량 칸이 없으면 available 은 undefined(모름) — false(품절)가 아니다", async () => {
    current = BOBO_VARIANTS;
    const r = await fetchShopifyProductJson(URL0, { forceCanonicalMarket: true });
    expect(r?.productData.available).toBeUndefined();
  });
  it("가격은 그대로다 — 재고 판정이 가격 선택을 바꾸지 않는다", async () => {
    current = BOBO_VARIANTS;
    const r = await fetchShopifyProductJson(URL0, { forceCanonicalMarket: true });
    expect(r?.productData.price).toEqual({ amount: 52.5, currency: "EUR" });
  });
  it("지정 옵션의 재고를 모르면 STOCK_UNKNOWN — SOLD_OUT 이 아니다", async () => {
    current = BOBO_VARIANTS;
    const r = await fetchShopifyProductJson(`${URL0}?variant=2`, { forceCanonicalMarket: true });
    expect(r?.productData.selectedVariant?.status).toBe("STOCK_UNKNOWN");
    expect(r?.productData.available).toBeUndefined();
    expect(r?.productData.price).toEqual({ amount: 52.5, currency: "EUR" });
  });
  it("수량을 «주고» 전부 0 이면 여전히 품절(false) — 확인된 품절은 지우지 않는다", async () => {
    current = QTY_VARIANTS;
    const r = await fetchShopifyProductJson(URL0, { forceCanonicalMarket: true });
    expect(r?.productData.available).toBe(false);
    expect(r?.productData.price).toEqual({ amount: 40, currency: "EUR" });
  });
});

describe("④ 관측 저장 — 확인 불가를 판매중(false)으로 적지 않는다", () => {
  it("run-price-check 의 두 경로가 모두 `available == null → null` 이다", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(
      join(__dirname, "../../../../apps/admin/src/app/api/price-history/_lib/run-price-check.ts"),
      "utf8",
    )
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(src).not.toMatch(/soldOut\s*=\s*probe\.available\s*===\s*false\s*;/);
    expect(src.match(/probe\.available\s*==\s*null\s*\?\s*null\s*:\s*probe\.available\s*===\s*false/g)?.length).toBe(2);
  });
});
