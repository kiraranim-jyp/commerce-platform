/**
 * 🔵 MI-BRAND-ALIAS-LMKID(CPO 승인 2026-12-13) — 공식몰 vendor 「LM KID GIRLS」 → 표준 브랜드 「Louise Misha」.
 * 🔴 정확 일치만 · 원문 보존 · 근거 기록 · 다른 라인/브랜드/사이트 일반화 0 · WU-134 AW26 복구 회귀 0.
 */
import { describe, expect, it } from "vitest";
import { buildCanonicalProduct } from "../canonical-product";
import {
  resolveVendorLineBrandAlias,
  VENDOR_LINE_ALIAS_RULE,
  VENDOR_LINE_BRAND_ALIASES,
} from "../vendor-line-brand-alias";
import type { ExtractedProductData } from "@commerce/crawler";
import { resolveBrandName } from "@commerce/crawler/src/brand-resolver";

const LM = "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel";
const build = (url: string, productData: Partial<ExtractedProductData>) =>
  buildCanonicalProduct(url, { options: [], ...productData } as ExtractedProductData, {} as never, []);

describe("정확 별칭 — LM KID GIRLS(louisemisha.com) → Louise Misha", () => {
  it("vendor LM KID GIRLS → 표준 브랜드 Louise Misha · 원문은 raw 로 보존 · 규칙 기록", () => {
    const p = build(LM, { brand: "LM KID GIRLS", title: "Reversible Coat Jasmina" });
    expect(p.brand.value).toBe("Louise Misha");
    expect(p.brandResolution).toEqual({ raw: "LM KID GIRLS", ruleApplied: [VENDOR_LINE_ALIAS_RULE], confidence: "HIGH" });
  });
  it("www. 와 대소문자 차이는 같은 값으로 본다", () => {
    expect(resolveVendorLineBrandAlias("lm kid girls", "https://www.louisemisha.com/x")?.brand).toBe("Louise Misha");
  });
  it("실제 Louise Misha vendor → 그대로 Louise Misha(별칭 미발화)", () => {
    const p = build(LM, { brand: "Louise Misha" });
    expect(p.brand.value).toBe("Louise Misha");
    expect(p.brandResolution).toBeUndefined();
  });
  it("근거가 표에 기록돼 있다", () => {
    expect(VENDOR_LINE_BRAND_ALIASES).toHaveLength(4);
    expect(VENDOR_LINE_BRAND_ALIASES[0].basis).toMatch(/CPO 승인/);
  });
});

describe("2차 승인 — 아동 라인 셋도 정확 일치로 Louise Misha(원문 보존)", () => {
  it.each(["LM BABY GIRLS", "LM KID BOYS", "LM BABY BOYS"])("%s", (v) => {
    const p = build(LM, { brand: v });
    expect(p.brand.value).toBe("Louise Misha");
    expect(p.brandResolution).toEqual({ raw: v, ruleApplied: [VENDOR_LINE_ALIAS_RULE], confidence: "HIGH" });
  });
});

describe("일반화 금지 — 다른 라인·다른 사이트·다른 브랜드는 기존 값 유지", () => {
  it.each([
    ["같은 공식몰의 여성 라인(LM WOMEN) — CPO 미승인", LM, "LM WOMEN"],
    ["같은 공식몰의 LM LIFESTYLE — CPO 미승인", LM, "LM LIFESTYLE"],
    ["같은 공식몰의 LM SERVICE — CPO 미승인", LM, "LM SERVICE"],
    ["LM 접두어만 같은 값(LM KIDS) — 일반화 금지", LM, "LM KIDS"],
    ["같은 vendor 문자열이라도 다른 사이트", "https://www.smallable.com/en/product/x", "LM KID GIRLS"],
    ["부분 일치(접두어)는 발화하지 않는다", LM, "LM KID GIRLS 2"],
    ["다른 브랜드 vendor", LM, "Bobo Choses"],
  ])("%s", (_l, url, vendor) => {
    const p = build(url, { brand: vendor });
    /* 🔴 기존 정제기 결과 그대로(예: LM BABY GIRLS → 「LM」 은 기존 동작이다 · 이번 변경과 무관) */
    expect(p.brand.value).toBe(resolveBrandName(vendor)?.cleaned ?? vendor);
    expect(p.brand.value).not.toBe("Louise Misha");
    expect(p.brandResolution?.ruleApplied ?? []).not.toContain(VENDOR_LINE_ALIAS_RULE);
  });
});

describe("WU-134 AW26 복구 회귀", () => {
  it("bobochoses vendor AW26 + 사이트 이름 → Bobo Choses(기존 그대로)", () => {
    const p = build("https://bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt", { brand: "AW26", siteBrandName: "Bobo Choses" });
    expect(p.brand.value).toBe("Bobo Choses");
    expect(p.brandResolution?.ruleApplied).toContain("SEASON_CODE");
  });
});
