import { describe, expect, it } from "vitest";
import { normalizeGtin, offerRowsToOptions } from "../../../../crawler/src/product-data-extractor";
import { buildCoupangCompliance, COUPANG_GTIN_ATTRIBUTE } from "../build-payload";

/**
 * 🔵 COUPANG-GTIN-01(CEO 2027-01-02) — 윌슨 폴로(JOB-270102-008) 쿠팡 등록이
 * 「MPN/GTIN 속성이 누락되었거나 유효하지 않습니다」로 실패했다.
 * 원본 페이지(tennis-warehouse)는 사이즈별 Offer 에 `itemprop="gtin13"` 을 싣고 있었는데 읽지 않았다.
 */
const L = "0199073087077";
const XXL = "0199073087053";

describe("① 바코드 정규화 — 형식과 체크디지트가 맞을 때만", () => {
  it("실측 값 둘은 유효하다", () => {
    expect(normalizeGtin(L)).toBe(L);
    expect(normalizeGtin(XXL)).toBe(XXL);
  });
  it("🔴 체크디지트가 틀리거나 형식이 아니면 버린다", () => {
    expect(normalizeGtin("0199073087054")).toBeNull();
    expect(normalizeGtin("WMWCTPGR3")).toBeNull();
    expect(normalizeGtin("12345")).toBeNull();
    expect(normalizeGtin(undefined)).toBeNull();
  });
});

describe("② Offer 행의 바코드가 사이즈 조합에 붙는다", () => {
  it("L·XXL 각자의 바코드", () => {
    const r = offerRowsToOptions([
      { name: "Wilson Men's Winter Challengers Tech Polo L", sku: "WMWCTPGR3", gtin: L },
      { name: "Wilson Men's Winter Challengers Tech Polo XXL", sku: "WMWCTPGR5", gtin: XXL },
    ])!;
    expect(r.variants.map((v) => v.gtin)).toEqual([L, XXL]);
  });
  it("🔴 틀린 바코드는 싣지 않는다", () => {
    const r = offerRowsToOptions([
      { name: "Polo L", gtin: "0199073087054" },
      { name: "Polo XL" },
    ])!;
    expect(r.variants.every((v) => v.gtin === undefined)).toBe(true);
  });
});

describe("③ 쿠팡 payload — 카테고리가 그 속성을 가질 때만 바코드를 싣는다", () => {
  const attr = (name: string, required: "MANDATORY" | "OPTIONAL") =>
    ({ attributeTypeName: name, required, dataType: "STRING", inputValues: [], basicUnit: "없음" }) as never;
  const meta = (withGtin: boolean) =>
    ({
      attributes: [attr("색상", "MANDATORY"), ...(withGtin ? [attr(COUPANG_GTIN_ATTRIBUTE, "OPTIONAL")] : [])],
      noticeCategories: [],
    }) as never;
  const variant = (gtin?: string) => ({ id: "L", optionValues: { 사이즈: "L" }, ...(gtin ? { gtin } : {}) });
  const run = (withGtin: boolean, gtin?: string) =>
    buildCoupangCompliance(meta(withGtin), { productName: "Polo", contactNumber: "010", color: "Green" }, {
      optionGroups: [{ name: "사이즈", values: ["L"] }],
      variant: variant(gtin),
    }).attributes;

  it("🔴 메타에 바코드 속성이 있고 바코드가 있으면 싣는다", () => {
    expect(run(true, L)).toContainEqual({ attributeTypeName: COUPANG_GTIN_ATTRIBUTE, attributeValueName: L });
  });
  it("메타에 없으면 싣지 않는다(채널이 모르는 속성을 만들지 않는다)", () => {
    expect(run(false, L).some((a) => a.attributeTypeName === COUPANG_GTIN_ATTRIBUTE)).toBe(false);
  });
  it("바코드가 없으면 싣지 않는다(지어내지 않는다)", () => {
    expect(run(true).some((a) => a.attributeTypeName === COUPANG_GTIN_ATTRIBUTE)).toBe(false);
  });
});
