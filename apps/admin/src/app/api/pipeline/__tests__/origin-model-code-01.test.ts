/**
 * 🔵 ORIGIN-MODEL-CODE-01(CPO 승인 2026-12-20) — 공식몰 사이즈별 SKU 공통부 → 원상품 품번.
 * 실측 근거: louisemisha.com Jasmina Coat(HTML ShopifyAnalytics meta 의 변형 8개) ·
 * junioredition(일반 판매처 · SKU `DB1-2`). 네트워크 0.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { buildCanonicalProduct } from "../canonical-product";
import type { ExtractedProductData } from "@commerce/crawler";
import { extractShopifyMetaVariants } from "@commerce/crawler/src/shopify-meta-variants";
import { buildProductIdentityDna, deriveOfficialVariantModelCode } from "@commerce/shared";

const LM = "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel";
const LM_SIZES = ["03Y-103939", "04Y-103921", "05Y-103903", "06Y-103890", "07Y-103887", "08Y-103885", "10Y-103883", "12Y-103881"];
const LM_VARIANTS = LM_SIZES.map((s) => ({
  sku: `GRI-W26-R0300-CR.PINK-S-CR.FLOW-B.-${s}`,
  optionTitle: `${s.slice(0, 3)} / Cr.pink S-cr.flow B.`,
}));
const LM_HTML = `<html><script>var meta = {"product":{"id":15748604789118,"vendor":"LM KID GIRLS","variants":${JSON.stringify(
  LM_VARIANTS.map((v, i) => ({ id: i + 1, price: 33300000, name: "Jasmina Coat", public_title: v.optionTitle, sku: v.sku })),
)}},"page":{"pageType":"product"}};\nfor (var attr in meta) {}</script></html>`;

const build = (url: string, productData: Partial<ExtractedProductData>) =>
  buildCanonicalProduct(url, { options: [], ...productData } as ExtractedProductData, {} as never, []);

describe("A. 공통부 추출 — 순수 함수", () => {
  it("A-1 Louise Misha: 공식몰 · 색상 접미사 분리 → GRI-W26-R0300", () => {
    const r = deriveOfficialVariantModelCode({ brand: "Louise Misha", siteBrandName: "Louise Misha", variants: LM_VARIANTS });
    expect(r).toEqual({ code: "GRI-W26-R0300", basis: "COMMON_SKU_PREFIX", variantCount: 8 });
  });
  it("A-2 🔴 일반 판매처(사이트 이름 ≠ 브랜드) → 품번 미확인", () => {
    const r = deriveOfficialVariantModelCode({ brand: "Louise Misha", siteBrandName: "Junior Edition", variants: LM_VARIANTS });
    expect(r).toEqual({ code: null, reason: "NOT_OFFICIAL_SITE" });
  });
  it("A-3 🔴 사이트 이름이 없으면 공식몰로 보지 않는다", () => {
    expect(deriveOfficialVariantModelCode({ brand: "Louise Misha", siteBrandName: null, variants: LM_VARIANTS }).code).toBeNull();
  });
  it("A-4 🔴 junioredition 자체 SKU(DB1-2 반복) → 서로 다른 SKU 가 1개 → 미확인", () => {
    const v = Array.from({ length: 8 }, () => ({ sku: "DB1-2", optionTitle: "22 EUR (UK 5)" }));
    expect(deriveOfficialVariantModelCode({ brand: "PèPè", siteBrandName: "Pepe", variants: v })).toEqual({ code: null, reason: "TOO_FEW_VARIANTS" });
  });
  it("A-5 🔴 하이픈 없는 SKU(Bobo B226AC00945101…) → 구획을 나눌 수 없어 미확인", () => {
    const v = ["01", "02", "03"].map((s) => ({ sku: `B226AC009451${s}`, optionTitle: null }));
    expect(deriveOfficialVariantModelCode({ brand: "Bobo Choses", siteBrandName: "Bobo Choses", variants: v })).toEqual({ code: null, reason: "NO_COMMON_PREFIX" });
  });
  it("A-6 🔴 색상 옵션 정보가 없어 색상 단어로 끝나면 → 미확인(추정 분리 금지)", () => {
    const v = LM_VARIANTS.map((x) => ({ sku: x.sku, optionTitle: null }));
    expect(deriveOfficialVariantModelCode({ brand: "Louise Misha", siteBrandName: "Louise Misha", variants: v })).toEqual({ code: null, reason: "COLOR_SUFFIX_UNRESOLVED" });
  });
  it("A-7 🔴 SKU 전체를 품번으로 쓰지 않는다 — 공통부가 SKU 전체면 미확인", () => {
    const v = [{ sku: "ABC-123", optionTitle: "S" }, { sku: "ABC-123-X", optionTitle: "M" }];
    expect(deriveOfficialVariantModelCode({ brand: "Acme", siteBrandName: "Acme", variants: v }).code).toBeNull();
  });
  it("A-8 악센트·대소문자 차이는 같은 이름(Pèpè ↔ PEPE)", () => {
    const v = ["21", "22"].map((s) => ({ sku: `01195-NEVADA-T1-${s}`, optionTitle: `${s} EUR` }));
    expect(deriveOfficialVariantModelCode({ brand: "Pèpè", siteBrandName: "PEPE", variants: v }).code).toBe("01195-NEVADA-T1");
  });
});

describe("B. HTML 메타 읽기 — 추가 HTTP 0", () => {
  it("B-1 ShopifyAnalytics meta 에서 변형 8개의 sku·옵션 표기", () => {
    const v = extractShopifyMetaVariants(LM_HTML);
    expect(v).toHaveLength(8);
    expect(v[0]).toEqual({ sku: LM_VARIANTS[0].sku, optionTitle: "03Y / Cr.pink S-cr.flow B." });
  });
  it("B-2 meta 가 없거나 깨지면 빈 목록", () => {
    expect(extractShopifyMetaVariants("<html></html>")).toEqual([]);
    expect(extractShopifyMetaVariants('var meta = {"product":{"variants":[{')).toEqual([]);
  });
});

describe("C. 수집 → 원상품 품번(DNA) 연결", () => {
  it("C-1 공식몰 + HTML 변형 → canonical 근거 칸 + DNA 품번 GRI-W26-R0300", () => {
    const p = build(LM, { brand: "LM KID GIRLS", title: "Jasmina Coat", siteBrandName: "Louise Misha", variantSkuEntries: LM_VARIANTS });
    expect(p.officialVariantModelCode).toEqual({ value: "GRI-W26-R0300", basis: "COMMON_SKU_PREFIX", variantCount: 8 });
    expect(buildProductIdentityDna(p).brandModelCode).toBe("GRI-W26-R0300");
  });
  it("C-2 🔴 일반 판매처면 칸이 없고 DNA 품번도 없다", () => {
    const p = build("https://www.junioredition.com/en-kr/products/jasmina", { brand: "Louise Misha", title: "Jasmina Coat", siteBrandName: "Junior Edition", variantSkuEntries: LM_VARIANTS });
    expect(p.officialVariantModelCode).toBeUndefined();
    expect(buildProductIdentityDna(p).brandModelCode).toBeNull();
  });
  it("C-3 🔴 기존 경로가 값을 내면 덮지 않는다(설명문 라벨이 이긴다)", () => {
    const p = build(LM, { brand: "LM KID GIRLS", title: "Jasmina Coat", description: "Article code: 01195-NEVADA-TOBACCO", siteBrandName: "Louise Misha", variantSkuEntries: LM_VARIANTS });
    expect(buildProductIdentityDna(p).brandModelCode).toBe("01195-NEVADA-TOBACCO");
  });
  it("C-4 Pèpè(junioredition 원상품) — 설명문 라벨 품번은 기존 경로 그대로", () => {
    const p = build("https://www.junioredition.com/en-kr/products/lulu-t-bar-shoes-in-tobacco-by-pepe", {
      brand: "Pèpè Shoes",
      title: "Lulu T Bar Shoes in Tobacco by PèPè",
      description: "Lulu T bar by PèPè shoes. Article code: 01195-NEVADA-TOBACCO.",
      siteBrandName: "Junior Edition",
      variants: Array.from({ length: 8 }, (_, i) => ({ id: String(i), optionValues: { Size: `${21 + i} EUR` }, sku: "DB1-2" })),
    });
    expect(p.officialVariantModelCode).toBeUndefined();
    expect(buildProductIdentityDna(p).brandModelCode).toBe("01195-NEVADA-TOBACCO");
  });
  it("C-5 Shopify JSON 경로의 variants(sku+옵션값)도 같은 규칙을 쓴다", () => {
    const variants = LM_VARIANTS.map((v, i) => ({ id: String(i), optionValues: { Size: v.optionTitle.slice(0, 3), Color: "Cr.pink S-cr.flow B." }, sku: v.sku }));
    const p = build(LM, { brand: "LM KID GIRLS", title: "Jasmina Coat", siteBrandName: "Louise Misha", variants });
    expect(p.officialVariantModelCode?.value).toBe("GRI-W26-R0300");
  });
});

describe("D. 배선 — 수집기가 HTML 메타를 싣는다", () => {
  it("D-1 extractProductData 가 variantSkuEntries 를 채운다(주석 제외 소스)", () => {
    const src = readFileSync(new URL("../../../../../../../packages/crawler/src/product-data-extractor.ts", import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*/g, "");
    expect(src).toMatch(/variantSkuEntries:\s*\(\(v\)\s*=>\s*\(v\.length >= 2 \? v : undefined\)\)\(extractShopifyMetaVariants\(html\)\)/);
  });
});
