/**
 * 🔵 PR #22 CPO 4차 — 원본 태그 수집 경로(언어 경로 404 보완 · .js 태그 전달). 네트워크 0.
 *
 * 2026-12-13 실측(읽기 전용 · 실제 HTTP): louisemisha.com 은 handle 이 언어별이다
 *   /products/{영문 handle}.json?country=FR → 404 · .js → 404
 *   /en/products/{handle}.json?country=FR   → 200 · tags 에 FM 태그
 * fixture = 같은 날 받은 Jasmina · Dalila 실제 상품 JSON(본문·이미지만 축약).
 * 요청 수는 «요청 계층 대체(mock)» 로 센 값이다 — 운영 HTTP 실측이 아니다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveProductLevelCode } from "../../../../apps/admin/src/app/api/pipeline/product-level-code-rules";

const fx = (name: string) => JSON.parse(readFileSync(resolve(__dirname, `fixtures/${name}`), "utf8"));
const JAS = fx("louise-misha-jasmina-product.json");
const DAL = fx("louise-misha-dalila-product.json");
const H_JAS = "girl-coat-jasmina-cream-pink-sorrel";
const H_DAL = "girl-coat-dalila-cream-carnation-vale";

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
import { shopifyUrlLanguagePath } from "../shopify-product-json";

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const st = (n: number) => new Response("", { status: n });
const meta = () => ok({ currency: "EUR", country: "FR" });
const jsonCalls = () => calls.filter((c) => c.includes("/products/") && c.includes(".json"));
const jsCalls = () => calls.filter((c) => c.includes("/products/") && c.includes(".js?"));
/** 루트는 rootStatus · `/en/` JSON 은 enStatus 로 응답하는 상점 */
const shop = (rootStatus: number, enStatus: number, body = JAS, handle = H_JAS): Route => (p) => {
  if (p.startsWith("/meta.json")) return meta();
  if (p.startsWith(`/products/${handle}.json`)) return rootStatus === 200 ? ok(body) : st(rootStatus);
  if (p.startsWith(`/en/products/${handle}.json`)) return enStatus === 200 ? ok(body) : st(enStatus);
  return st(404);
};

beforeEach(() => {
  calls.length = 0;
});

describe("A. URL 구성", () => {
  it("언어 경로는 원본 URL 에 적힌 것만 — /en/ · /en-kr/ → /en · 없으면 없음", () => {
    expect(shopifyUrlLanguagePath(`https://louisemisha.com/en/products/${H_JAS}`)).toBe("/en");
    expect(shopifyUrlLanguagePath(`https://louisemisha.com/en-kr/products/${H_DAL}`)).toBe("/en");
    expect(shopifyUrlLanguagePath(`https://louisemisha.com/products/${H_JAS}`)).toBe("");
    expect(shopifyUrlLanguagePath(`https://www.bobochoses.com/collections/x/products/y`)).toBe("");
  });
  it("/en/ 입력 → 404 뒤 `/en/products/{handle}.json?country=FR` (시장 FR · handle 그대로 · 언어 중복 없음)", async () => {
    route = shop(404, 200);
    await trySiteStrategies(`https://louisemisha.com/en/products/${H_JAS}`);
    expect(jsonCalls()).toEqual([`/products/${H_JAS}.json?country=FR`, `/en/products/${H_JAS}.json?country=FR`]);
  });
  it("/en-kr/ 입력도 같은 /en 경로 · 시장은 여전히 FR(국가 경로를 시장으로 쓰지 않는다)", async () => {
    route = shop(404, 200, DAL, H_DAL);
    await trySiteStrategies(`https://louisemisha.com/en-kr/products/${H_DAL}`);
    expect(jsonCalls()).toEqual([`/products/${H_DAL}.json?country=FR`, `/en/products/${H_DAL}.json?country=FR`]);
  });
  it("언어 경로 없는 URL → 404 여도 언어 재요청 없음", async () => {
    route = shop(404, 200);
    await trySiteStrategies(`https://louisemisha.com/products/${H_JAS}`);
    expect(jsonCalls()).toEqual([`/products/${H_JAS}.json?country=FR`]);
  });
});

describe("B. HTTP 동작 — JSON 요청 수(mock)", () => {
  const U = `https://louisemisha.com/en/products/${H_JAS}`;
  it("루트 200 → JSON 1회 · 언어 재요청 없음 · .js 없음 (다른 Shopify 상점의 기존 모양)", async () => {
    route = shop(200, 200);
    expect(await trySiteStrategies(U)).not.toBeNull();
    expect(jsonCalls()).toHaveLength(1);
    expect(jsCalls()).toHaveLength(0);
  });
  it("루트 404 + 언어 200 → JSON 2회 · .js 없음", async () => {
    route = shop(404, 200);
    expect(await trySiteStrategies(U)).not.toBeNull();
    expect(jsonCalls()).toHaveLength(2);
    expect(jsCalls()).toHaveLength(0);
  });
  it("루트 404 + 언어 404 → JSON 2회 후 종료(기존 .js 폴백 1회) · 결과 null", async () => {
    route = shop(404, 404);
    expect(await trySiteStrategies(U)).toBeNull();
    expect(jsonCalls()).toHaveLength(2);
    expect(jsCalls()).toHaveLength(1);
  });
  it("🔴 루트 429 → JSON 1회 · 재시도 0 · 언어 재요청 0", async () => {
    route = shop(429, 200);
    expect(await trySiteStrategies(U)).toBeNull();
    expect(jsonCalls()).toHaveLength(1);
  });
  it("루트 500 → JSON 1회 · 기존 처리(언어 재요청 없음)", async () => {
    route = shop(500, 200);
    expect(await trySiteStrategies(U)).toBeNull();
    expect(jsonCalls()).toHaveLength(1);
  });
});

describe("C. 실제 Louise Misha 상품 JSON", () => {
  it.each([
    [JAS, H_JAS, `https://louisemisha.com/en/products/${H_JAS}`, "FM-GRI-W26-R0300", "Jasmina Coat"],
    [DAL, H_DAL, `https://louisemisha.com/en-kr/products/${H_DAL}`, "FM-GRI-W26-R0181", "Dalila Coat"],
  ])("%#: 루트 404 → 언어 경로로 FM 태그·브랜드·상품명·가격·variant 확보", async (body, handle, url, fm, title) => {
    route = shop(404, 200, body, handle);
    const r = (await trySiteStrategies(url))!;
    const d = r.productData;
    expect(d.shopifyTags).toContain(fm);
    expect(d.brand).toBe("LM KID GIRLS");
    expect(d.title).toBe(title);
    expect(d.price?.currency).toBe("EUR");
    expect(d.price?.amount).toBe(Number(body.product.variants[0].price));
    for (const src of body.product.variants) {
      const v = d.variants!.find((x) => x.id === String(src.id))!;
      expect(v.sku).toBe(src.sku);
      expect(v.barcode).toBe(src.barcode);
    }
    const code = resolveProductLevelCode(url, d.shopifyTags);
    expect(code).toMatchObject({ status: "CAPTURED", value: fm.slice(3), raw: fm });
  });
});

describe("D. .js 폴백 태그", () => {
  const jsBody = (tags: string[] | undefined) => ({ title: "Jasmina Coat", vendor: "LM KID GIRLS", price: 16300, images: ["//cdn/x.jpg"], media: [], variants: [{ price: 16300 }], ...(tags ? { tags } : {}) });
  const jsShop = (tags: string[] | undefined): Route => (p) => (p.startsWith("/meta.json") ? meta() : p.includes(".js?") ? ok(jsBody(tags)) : st(404));
  const U = `https://louisemisha.com/products/${H_JAS}`;
  it("tags 포함 응답 → 쉼표 문자열로 전달 · FM CAPTURED", async () => {
    route = jsShop(["FW26", "FM-GRI-W26-R0300"]);
    const r = (await trySiteStrategies(U))!;
    expect(r.productData.shopifyTags).toBe("FW26, FM-GRI-W26-R0300");
    expect(resolveProductLevelCode(U, r.productData.shopifyTags)).toMatchObject({ status: "CAPTURED" });
  });
  it("tags 없는 응답 → 칸 없음 = NOT_FETCHED(ABSENT 로 뭉개지 않는다)", async () => {
    route = jsShop(undefined);
    const r = (await trySiteStrategies(U))!;
    expect(r.productData.shopifyTags).toBeUndefined();
    expect(resolveProductLevelCode(U, r.productData.shopifyTags)).toMatchObject({ status: "NOT_FETCHED" });
  });
  it("빈 배열 → 받았는데 없음 = ABSENT", async () => {
    route = jsShop([]);
    expect(resolveProductLevelCode(U, (await trySiteStrategies(U))!.productData.shopifyTags)).toMatchObject({ status: "ABSENT" });
  });
  it("FM 태그 복수 → AMBIGUOUS", async () => {
    route = jsShop(["FM-GRI-W26-R0300", "FM-FRI-W26-R0300"]);
    expect(resolveProductLevelCode(U, (await trySiteStrategies(U))!.productData.shopifyTags)).toMatchObject({ status: "AMBIGUOUS" });
  });
  it("다른 브랜드 → 태그는 전달되지만 상품 단위 코드 규칙은 없다(null)", async () => {
    route = jsShop(["FM-GRI-W26-R0300"]);
    const other = "https://www.bobochoses.com/products/x";
    const r = (await trySiteStrategies(other))!;
    expect(resolveProductLevelCode(other, r.productData.shopifyTags)).toBeNull();
  });
});
