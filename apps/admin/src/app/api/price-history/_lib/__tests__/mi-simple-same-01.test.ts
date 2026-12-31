/**
 * 🔵 MI-SIMPLE-SAME-01(CEO 결정 2026-12-31) — 최소 동일 규칙: 브랜드 + 품번.
 * 실제 운영 후보 문자열(donokids · croket · luxboy · coscia)을 그대로 쓴다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXCLUDED_BRAND_HOSTS, EXCLUDED_BRAND_NAMES } from "@commerce/crawler";
import { judgeSimpleSame, resolveSimpleOriginCode } from "../simple-same-rule";

const HUG = {
  brand: "Bobo Choses",
  code: null,
  title: "Hug Hairy Monster T-shirt",
  sourceUrl: "https://bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt",
};

describe("S-1 원본 품번", () => {
  it("명시 품번이 있으면 그것", () => {
    expect(resolveSimpleOriginCode({ ...HUG, code: "B226AC009" })).toBe("B226AC009");
  });
  it("없으면 원본 URL 마지막 칸의 품번 모양 토큰", () => {
    expect(resolveSimpleOriginCode(HUG)).toBe("B226AC009");
  });
  it("품번 모양이 없으면 null(동일 판정 불가)", () => {
    expect(resolveSimpleOriginCode({ ...HUG, sourceUrl: "https://x.com/products/hug-hairy-monster-tee" })).toBeNull();
  });
});

describe("S-2 동일", () => {
  it("브랜드 + 품번 그대로(croket · 한글 브랜드 표기)", () => {
    const r = judgeSimpleSame(HUG, { title: "보보쇼즈 26FW Hug Hairy Monster T-shirt B226AC009 | Croket", url: "https://web.croket.co.kr/p/1", domain: "web.croket.co.kr" });
    expect(r).toMatchObject({ same: true, via: "CODE", code: "B226AC009" });
  });
  it("영문 브랜드 + 품번(URL 에만 품번)", () => {
    const r = judgeSimpleSame(HUG, { title: "Bobo Choses Hug Hairy Monster tee", url: "https://shop.com/products/b226ac009", domain: "shop.com" });
    expect(r.same).toBe(true);
  });
  it("앞 1글자 누락 + 상품명 일치(donokids)", () => {
    const r = judgeSimpleSame(HUG, { title: "[보보쇼즈] Hug Hairy Monster T-shirt #226AC009", url: "https://www.donokids.com/shop/shopdetail.html?branduid=3362785", domain: "donokids.com" });
    expect(r).toMatchObject({ same: true, via: "CODE_PREFIX_DROPPED", code: "B226AC009" });
  });
});

describe("S-3 동일 아님", () => {
  it("앞 1글자 누락인데 상품명이 다르면 아님", () => {
    expect(judgeSimpleSame(HUG, { title: "[보보쇼즈] Lake Monster sweatshirt #226AC009", url: "https://d.com/1", domain: "d.com" }).same).toBe(false);
  });
  it("품번이 다르면 아님(같은 이름 다른 품번)", () => {
    expect(judgeSimpleSame(HUG, { title: "Bobo Choses Hug Hairy Monster T-shirt B226AC010", url: "https://s.com/1", domain: "s.com" }).same).toBe(false);
  });
  it("브랜드가 없으면 아님(품번만 일치)", () => {
    expect(judgeSimpleSame(HUG, { title: "T-shirt B226AC009", url: "https://s.com/1", domain: "s.com" }).same).toBe(false);
  });
  it("원본 브랜드가 비어 있으면 아님", () => {
    expect(judgeSimpleSame({ ...HUG, brand: "" }, { title: "Bobo Choses B226AC009", url: "https://s.com/1" }).same).toBe(false);
  });
  it("🔴 제외 브랜드(코드의 제외 목록)는 원본이든 후보든 동일 판정에 쓰지 않는다(CEO 결정)", () => {
    const name = EXCLUDED_BRAND_NAMES[0]!;
    const host = EXCLUDED_BRAND_HOSTS[0]!;
    const ex = { brand: name, code: "XX26AB185", title: "Bubble Sweatshirt", sourceUrl: `https://${host}/products/bubble` };
    expect(judgeSimpleSame(ex, { title: `${name} Bubble Sweatshirt XX26AB185`, url: "https://s.com/1" }).same).toBe(false);
    /** 후보 쪽 — 원본이 정상 브랜드여도 제외 판매처 후보는 동일이 아니다. */
    expect(judgeSimpleSame(HUG, { title: "Bobo Choses B226AC009", url: `https://${host}/products/b226ac009` }).same).toBe(false);
  });
});

describe("S-4 배선", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const MI = strip(readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8"));
  it("국내 — 입력에서 EXACT · CODE_CONFIRMED 로 태깅하고, 등록부 · 30일 차단만 건너뛴다", () => {
    expect(MI).toContain('aggregationEvidence[i] = { ...ev, priceTier: "EXACT", domesticAggregationBasis: "CODE_CONFIRMED" };');
    expect(MI).toContain('const transientEligibility = simpleSameDomesticUrls.has(e.discoveredUrl)');
    expect(MI).toContain("!isDomesticObservationFresh(e.observedAt, freshnessNow) && !simpleSameDomesticUrls.has(e.discoveredUrl)");
    /** 태깅은 집계 루프보다 앞이다. */
    expect(MI.indexOf("simpleSameDomesticUrls.add(ev.discoveredUrl)")).toBeLessThan(MI.indexOf("for (const e of aggregationEvidence)"));
  });
  it("국내·해외 모두 사람 DIFFERENT 를 넘지 않는다", () => {
    expect(MI).toContain("ev.ceoConfirmedDifferent !== true &&");
    expect(MI).toContain("e.ceoConfirmedDifferent !== true &&");
  });
  it("해외 원가 — 품절 확인만 빼고(재고 미확인 포함), 원본보다 쌀 때만", () => {
    expect(MI).toContain("overseasSoldOutByUrl.get(e.discoveredUrl) !== true");
    expect(MI).toContain("return baseKrw == null || cheapest.krw < baseKrw ? cheapest : null;");
  });
});
