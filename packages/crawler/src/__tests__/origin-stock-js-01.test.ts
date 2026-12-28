import { beforeEach, describe, expect, it, vi } from "vitest";
import { probeOriginAndKrMarkets } from "../shopify-market-probe";
import { resolveOriginStockFromJs, type ShopifyStockEvidence } from "../shopify-js-stock";

/**
 * 🔵 ORIGIN-STOCK-JS-01(CPO 승인 2026-12-28) — 원본 재고 `.js` 보조 판정.
 *
 * 실측: Shopify 매장 6곳(louisemisha · minirodini · TAO · repetto · tennis-point · kidbizkid)이 `.json` 변형에
 * `inventory_management:"shopify"` 는 주면서 `inventory_quantity` 를 숨긴다 ⟹ 원본 재고가 전부 UNKNOWN.
 * `.js` 는 변형별 `available` 을 준다. 이 계약이 지키는 것:
 *   ⒜ `.json` 이 이미 답했으면 `.js` 를 묻지 않는다  ⒝ 원본 확인당 `.js` 최대 1회 · 재시도 없음
 *   ⒞ 지정 옵션은 그 변형 하나로만 답한다(다른 옵션 재고를 빌리지 않는다)  ⒟ 옵션 불일치 → 모른다
 *   ⒠ 재고 추적 안 함 + available:false → 품절이 아니다(모른다)  ⒡ 실패·형식 오류 → 모른다
 *   ⒢ `.js` 응답이 «있다» 는 것만으로 판매 가능이 아니다
 * 🔴 네트워크 0 — 두 fetch 경로를 모두 모킹한다.
 */
type JsonVariant = Record<string, unknown>;
const scene: {
  jsonVariants: JsonVariant[];
  js: { status: number; body: string } | "throw";
} = { jsonVariants: [], js: { status: 200, body: "" } };
const asked: string[] = [];
const jsAsked: string[] = [];
const H = "kids-tee";

const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    asked.push(url);
    const p = new URL(url);
    if (p.pathname === "/meta.json") return jsonResponse({ country: "DE", currency: "EUR", ships_to_countries: ["DE", "KR"] });
    if (p.pathname.endsWith(`/products/${H}.json`)) {
      const kr = p.pathname.startsWith("/en-kr/");
      return jsonResponse({
        product: {
          handle: H,
          title: "Kids Tee",
          vendor: "Brand",
          options: [{ name: "Size", values: ["4Y", "6Y", "8Y"] }],
          variants: scene.jsonVariants.map((v) => ({
            price: kr ? "50000" : "40.00",
            price_currency: kr ? "KRW" : "EUR",
            ...v,
          })),
        },
      });
    }
    throw new Error(`픽스처에 없는 경로다: ${p.pathname}`);
  },
  fetchOnceWithDomainRateLimit: async (url: string) => {
    jsAsked.push(url);
    if (scene.js === "throw") throw new Error("network");
    const { status, body } = scene.js;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => null },
      text: async () => body,
    } as unknown as Response;
  },
}));

/** 재고 칸 «없이» 관리만 하는 `.json` 변형(실측 모양). */
const tracked = (id: number, size: string) => ({ id, option1: size, inventory_management: "shopify", inventory_policy: "deny" });
const jsBody = (variants: Array<{ id: number; size: string; available: boolean }>, handle = H) =>
  JSON.stringify({
    handle,
    options: ["Size"],
    variants: variants.map((v) => ({ id: v.id, option1: v.size, options: [v.size], available: v.available })),
  });
const URL0 = `https://shop.example/products/${H}`;

beforeEach(() => {
  asked.length = 0;
  jsAsked.length = 0;
  scene.jsonVariants = [tracked(1, "4Y"), tracked(2, "6Y"), tracked(3, "8Y")];
  scene.js = { status: 200, body: jsBody([{ id: 1, size: "4Y", available: false }, { id: 2, size: "6Y", available: true }, { id: 3, size: "8Y", available: false }]) };
});

describe("ORIGIN-STOCK-JS-01 — `.json` 이 답하면 `.js` 를 묻지 않는다", () => {
  it("S-1 `.json` 수량이 있으면 그 답을 쓰고 `.js` 요청 0", async () => {
    scene.jsonVariants = [{ ...tracked(1, "4Y"), inventory_quantity: 3 }, { ...tracked(2, "6Y"), inventory_quantity: 0 }];
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBe(true);
    expect(jsAsked).toHaveLength(0);
  });
  it("S-1b `.json` 이 품절을 확정해도 `.js` 요청 0", async () => {
    scene.jsonVariants = [{ ...tracked(1, "4Y"), inventory_quantity: 0 }];
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBe(false);
    expect(jsAsked).toHaveLength(0);
  });
});

describe("`.json` 이 모를 때만 `.js` 1회", () => {
  it("S-2 일부 옵션 판매 가능 → 판매 가능 확인 · `.js` 정확히 1회 · 원본에만", async () => {
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBe(true);
    expect(jsAsked).toEqual([`https://shop.example/products/${H}.js`]);
  });
  it("S-2b 🔴 한국(en-kr) 결과는 바꾸지 않는다 — 원본만 보조 판정", async () => {
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.kr?.available).toBeUndefined();
  });
  it("S-3 모든 옵션 품절(재고 관리 중) → 품절 확인", async () => {
    scene.js = { status: 200, body: jsBody([{ id: 1, size: "4Y", available: false }, { id: 2, size: "6Y", available: false }, { id: 3, size: "8Y", available: false }]) };
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBe(false);
  });
  it("S-4 🔴 지정 옵션이 품절이면 다른 옵션이 팔려도 품절이다", async () => {
    const r = await probeOriginAndKrMarkets(`${URL0}?variant=1`);
    expect(r?.origin?.available).toBe(false);
  });
  it("S-5 지정 옵션이 판매 가능이면 판매 가능", async () => {
    const r = await probeOriginAndKrMarkets(`${URL0}?variant=2`);
    expect(r?.origin?.available).toBe(true);
  });
  it("S-6 🔴 지정 옵션이 `.js` 에 없으면(옵션 불일치) 모른다", async () => {
    scene.js = { status: 200, body: jsBody([{ id: 9, size: "4Y", available: true }]) };
    scene.jsonVariants = [tracked(1, "4Y")];
    const r = await probeOriginAndKrMarkets(`${URL0}?variant=1`);
    expect(r?.origin?.available).toBeUndefined();
  });
  it("S-7 🔴 재고 추적 안 함(inventory_management:null) + available:false → 품절이 아니다", async () => {
    scene.jsonVariants = [{ id: 1, option1: "4Y", inventory_management: null, inventory_policy: "deny" }];
    scene.js = { status: 200, body: jsBody([{ id: 1, size: "4Y", available: false }]) };
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBeUndefined();
  });
});

describe("`.js` 실패는 «모른다» 그대로 · 재시도 없음", () => {
  for (const [name, js] of [
    ["404", { status: 404, body: "" }],
    ["429", { status: 429, body: "" }],
    ["500", { status: 500, body: "" }],
    ["파싱 실패", { status: 200, body: "<html>not json</html>" }],
    ["빈 응답", { status: 200, body: "" }],
  ] as const) {
    it(`S-8 ${name} → 모른다 · \`.js\` 1회`, async () => {
      scene.js = { ...js };
      const r = await probeOriginAndKrMarkets(URL0);
      expect(r?.origin?.available).toBeUndefined();
      expect(jsAsked).toHaveLength(1);
    });
  }
  it("S-8b 네트워크 오류 → 모른다", async () => {
    scene.js = "throw";
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBeUndefined();
  });
  it("S-9 🔴 `.js` 응답이 있어도 다른 상품(handle 불일치)이면 모른다", async () => {
    scene.js = { status: 200, body: jsBody([{ id: 2, size: "6Y", available: true }], "other-product") };
    const r = await probeOriginAndKrMarkets(URL0);
    expect(r?.origin?.available).toBeUndefined();
  });
});

describe("판정 함수(순수) — 기존 `judgeVariantStock` 재사용", () => {
  const ev = (variants: ShopifyStockEvidence["variants"], outcome: ShopifyStockEvidence["outcome"] = "OK"): ShopifyStockEvidence => ({
    source: "SHOPIFY_JS",
    requestUrl: "x",
    observedAt: "t",
    outcome,
    httpStatus: 200,
    productState: "UNKNOWN",
    variants,
    sizes: [],
  });
  const v = (id: number, rawAvailable: boolean | null) => ({ id, options: [], state: "UNKNOWN" as const, basis: "MISSING" as const, rawAvailable });
  it("U-1 🔴 `.json` 에 없는 변형 id 는 판정하지 않는다(모른다)", () => {
    expect(resolveOriginStockFromJs(ev([v(7, true)]), [{ id: 1, inventory_management: "shopify" }], null).available).toBeUndefined();
  });
  it("U-2 outcome 이 OK 가 아니면 변형이 있어도 모른다", () => {
    expect(resolveOriginStockFromJs(ev([v(1, true)], "HTTP_ERROR"), [{ id: 1, inventory_management: "shopify" }], null).reason).toBe("JS_NOT_OK");
  });
  it("U-3 backorder(inventory_policy continue) + available:true → 판매 가능", () => {
    expect(resolveOriginStockFromJs(ev([v(1, true)]), [{ id: 1, inventory_management: "shopify", inventory_policy: "continue" }], null).available).toBe(true);
  });
  it("U-3b backorder 인데 `.js` 가 available:false → 기존 규칙대로 충돌 = 모른다(지어내지 않는다)", () => {
    expect(resolveOriginStockFromJs(ev([v(1, false)]), [{ id: 1, inventory_management: "shopify", inventory_policy: "continue" }], null).available).toBeUndefined();
  });
  it("U-4 🔴 available 칸이 없는 변형은 판매중으로 만들지 않는다", () => {
    expect(resolveOriginStockFromJs(ev([v(1, null)]), [{ id: 1, inventory_management: "shopify" }], null).available).toBeUndefined();
  });
});
