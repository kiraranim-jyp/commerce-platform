/**
 * 🔵 MI-ORIGIN-OPTION-COLOR(CPO 승인 2026-12-13) — 원본 «단일 색상 옵션» 을 원본 색상 증거로 공급한다.
 * 🔴 판정 기준은 바꾸지 않는다 · 색상 옵션임이 명시되고 값이 하나일 때만 · 원문·옵션 이름 보존.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveColorFromOptions, type ExtractedProductData } from "@commerce/crawler";
import { buildCanonicalProduct } from "../canonical-product";

const URL = "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel";
const base = (over: Partial<ExtractedProductData>): ExtractedProductData =>
  ({ title: "Jasmina Coat", brand: "Louise Misha", options: [], ...over }) as ExtractedProductData;

describe("A. resolveColorFromOptions — 발화 조건", () => {
  it.each([["Color"], ["Colour"], ["colors"], ["색상"], ["컬러"], ["Couleur"], ["Farbe"]])("「%s」 단일 값 → 원문 그대로", (name) => {
    expect(resolveColorFromOptions([{ name, values: ["Cream Pink Sorrel"] }])).toEqual({ value: "Cream Pink Sorrel", optionName: name });
  });
  it("색상 축 + 사이즈 축 → 색상만 고른다", () => {
    expect(resolveColorFromOptions([{ name: "Size", values: ["4Y", "6Y"] }, { name: "Color", values: ["Cream"] }])?.value).toBe("Cream");
  });
  it.each([
    ["색상 값이 여럿", [{ name: "Color", values: ["Cream", "Pink"] }]],
    ["색상 축이 둘", [{ name: "Color", values: ["Cream"] }, { name: "Colour", values: ["Pink"] }]],
    ["비색상 옵션(Size)", [{ name: "Size", values: ["Cream"] }]],
    ["불명확한 이름(Style · Print · Title)", [{ name: "Style", values: ["Cream"] }, { name: "Print", values: ["Flower"] }, { name: "Title", values: ["Default Title"] }]],
    ["「Color Size」 같은 복합 이름", [{ name: "Color Size", values: ["Cream 4Y"] }]],
    ["값이 비어 있음", [{ name: "Color", values: [" "] }]],
    ["옵션 없음", []],
  ])("%s → null(자동 적용 안 함)", (_l, groups) => {
    expect(resolveColorFromOptions(groups as never)).toBeNull();
  });
});

describe("B. canonical — 출처 구분 · 기존 우선순위 불변", () => {
  it("제목·설명문에 색이 없고 단일 색상 옵션이 있으면 그 원문을 쓰고 출처를 남긴다", () => {
    const cp = buildCanonicalProduct(URL, base({ sourceOptionColor: { value: "Cream Pink Sorrel", optionName: "Color" } }), {}, []);
    expect(cp.color.value).toBe("Cream Pink Sorrel");
    expect(cp.colorEvidence).toEqual({ kind: "SOURCE_OPTION", optionName: "Color", raw: "Cream Pink Sorrel" });
  });
  it("🔴 제목에서 색을 찾으면 옵션은 쓰지 않는다(TEXT 우선 · 회귀 0)", () => {
    const cp = buildCanonicalProduct(URL, base({ title: "Jasmina Coat - Navy", sourceOptionColor: { value: "Cream Pink Sorrel", optionName: "Color" } }), {}, []);
    expect(cp.color.value).not.toBe("Cream Pink Sorrel");
    expect(cp.colorEvidence?.kind).toBe("TEXT");
  });
  it("옵션도 없으면 기존처럼 REQUIRED · 출처 칸 없음", () => {
    const cp = buildCanonicalProduct(URL, base({}), {}, []);
    expect(cp.color).toEqual({ value: "", source: "REQUIRED", confidence: 0 });
    expect(cp.colorEvidence).toBeUndefined();
  });
});

describe("C. 배선 — 옵션 정규화 «전» 에 읽는다", () => {
  const src = readFileSync(resolve(__dirname, "../../../../../../../packages/crawler/src/universal-extractor.ts"), "utf8");
  it("빠른 경로가 정규화 전 원본 축에서 색상을 읽는다", () => {
    expect(src).toMatch(/sourceOptionColor: resolveColorFromOptions\(siteResult\.productData\.optionGroups\)/);
  });
});
