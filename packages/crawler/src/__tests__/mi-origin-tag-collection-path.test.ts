/**
 * 🔵 PR #22 CPO 3차 — 원본 태그 수집 경로 «현재 동작» 고정 (운영 코드 변경 0 · 네트워크 0).
 *
 * 2026-12-13 실측(읽기 전용 · 실제 HTTP):
 *   /products/{영문 handle}.json?country=FR → 404 · /products/{handle}.js → 404
 *   /en/products/{handle}.json?country=FR   → 200 · tags 에 FM-GRI-W26-R0300
 * ⟹ louisemisha.com 의 handle 은 «언어별» 이라 루트 경로에 없다. 빠른 경로가 언어 경로를 버려서
 *    404 → 사이트 전략 null → 느린(Playwright) 경로 → 태그 칸 없음 → NOT_FETCHED.
 * 🔴 이 파일은 그 결함을 «현재 동작» 으로 고정한다 — 수집 경로를 고치면 B-1 이 FAIL 로 뒤집힌다(그것이 수정 증거다).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const raw = JSON.parse(readFileSync(resolve(__dirname, "fixtures/louise-misha-jasmina-product.json"), "utf8"));
const HANDLE = "girl-coat-jasmina-cream-pink-sorrel";
type Route = (path: string) => Response;
let route: Route = () => new Response("", { status: 404 });
const calls: string[] = [];

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  fetchWithDomainRateLimit: vi.fn(async (url: string) => {
    const path = url.replace(/^https:\/\/[^/]+/, "");
    calls.push(path);
    return route(path);
  }),
}));

import { trySiteStrategies } from "../site-strategies/registry";
import { fetchShopifyProductJson } from "../shopify-product-json";

const meta = () => new Response(JSON.stringify({ currency: "EUR", country: "FR" }), { status: 200 });
const json = () => new Response(JSON.stringify(raw), { status: 200 });
const productCalls = () => calls.filter((c) => c.includes(`/products/${HANDLE}`));

beforeEach(() => {
  calls.length = 0;
});

describe("A. 빠른 경로(JSON)", () => {
  it("루트 JSON 이 열리는 상점이면 FM 태그를 확보한다 · 상품 요청 1회", async () => {
    route = (p) => (p.startsWith("/meta.json") ? meta() : p.startsWith(`/products/${HANDLE}.json`) ? json() : new Response("", { status: 404 }));
    const r = await trySiteStrategies(`https://louisemisha.com/products/${HANDLE}`);
    expect(r?.productData.shopifyTags).toContain("FM-GRI-W26-R0300");
    expect(productCalls()).toHaveLength(1);
  });
});

describe("B. Louise Misha 실측 모양 — 언어별 handle", () => {
  const lmRoute: Route = (p) => (p.startsWith("/meta.json") ? meta() : p.startsWith(`/en/products/${HANDLE}.json`) ? json() : new Response("", { status: 404 }));
  it("B-1 🔴 현재: /en/ URL 인데 루트 .json·.js 가 404 → 사이트 전략 null(느린 경로로 넘어간다) · 상품 요청 2회", async () => {
    route = lmRoute;
    const r = await trySiteStrategies(`https://louisemisha.com/en/products/${HANDLE}`);
    expect(r).toBeNull();
    expect(productCalls()).toEqual([`/products/${HANDLE}.json?country=FR`, `/products/${HANDLE}.js?currency=EUR`]);
  });
  it("B-2 🟢 기존 languagePrefix 옵션(PR #18)이면 같은 응답 모양에서 FM 태그를 확보한다 · 상품 요청 1회", async () => {
    route = lmRoute;
    const r = await fetchShopifyProductJson(`https://louisemisha.com/en/products/${HANDLE}`, { forceCanonicalMarket: true, languagePrefix: "/en" });
    expect(r?.productData.shopifyTags).toContain("FM-GRI-W26-R0300");
    expect(productCalls()).toEqual([`/en/products/${HANDLE}.json?country=FR`]);
  });
});

describe("C. 실패 모양", () => {
  it("C-1 .json 429 + .js 404 → 사이트 전략 null · 재시도 없이 2회에서 멈춘다", async () => {
    route = (p) => (p.startsWith("/meta.json") ? meta() : p.includes(".json?") ? new Response("", { status: 429 }) : new Response("", { status: 404 }));
    expect(await trySiteStrategies(`https://louisemisha.com/products/${HANDLE}`)).toBeNull();
    expect(productCalls()).toHaveLength(2);
  });
  it("C-2 🔴 .json 실패 + .js 성공 → 사이트 전략은 성공하지만 태그 칸이 «없다»(.js 응답 매핑이 태그를 옮기지 않는다)", async () => {
    const js = { ...raw.product, tags: raw.product.tags.split(", "), price: 16300, images: ["//cdn/x.jpg"], media: [], variants: [{ price: 16300 }] };
    route = (p) => (p.startsWith("/meta.json") ? meta() : p.includes(".js?") ? new Response(JSON.stringify(js), { status: 200 }) : new Response("", { status: 404 }));
    const r = await trySiteStrategies(`https://louisemisha.com/products/${HANDLE}`);
    expect(r).not.toBeNull();
    expect(r!.productData.shopifyTags).toBeUndefined();
  });
});
