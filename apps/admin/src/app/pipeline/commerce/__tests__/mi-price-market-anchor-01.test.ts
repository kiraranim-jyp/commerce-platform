import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computePriceRecommendation } from "@commerce/pricing";
import { marketAnchoredRecommendedPrice } from "../market-anchored-price";

/** 🔵 MI-PRICE-MARKET-ANCHOR-01 — 권장 판매가는 국내 최저가 근처(CEO 2026-12-31). */
describe("MI-PRICE-MARKET-ANCHOR-01", () => {
  it("A-1 국내 최저가 기준 가격이 있으면 그 값(단위 내림)을 권장한다 — 644db3b8 실측 입력", () => {
    const rec = computePriceRecommendation({
      totalCostKrw: 76_292,
      domesticLowestPriceKrw: 125_500,
      domesticAveragePriceKrw: 125_500,
      domesticBasis: "EXACT",
      minimumMarginPercent: 10,
      targetMarginPercent: 12,
      expectedFeePercent: 10,
      brandMedianPriceKrw: null,
    });
    expect(rec.marketCase).toBe("A");
    expect(marketAnchoredRecommendedPrice(98_000, rec.recommendedPrice, 100)).toBe(124_200);
    expect(marketAnchoredRecommendedPrice(98_000, rec.recommendedPrice, 100)!).toBeLessThanOrEqual(125_500);
  });
  it("A-2 시장 기준 가격이 없으면(CASE C/D) 원가 기준 값 그대로", () => {
    expect(marketAnchoredRecommendedPrice(98_000, null, 100)).toBe(98_000);
    expect(marketAnchoredRecommendedPrice(98_000, undefined, 100)).toBe(98_000);
  });
  it("A-3 원가 미확정이면 시장 값이 있어도 권장하지 않는다", () => {
    expect(marketAnchoredRecommendedPrice(null, 124_245, 100)).toBeNull();
  });
  it("A-4 화면 권장가 owner 가 시장 기준 가격을 받는다(배선)", () => {
    const src = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8");
    expect(src).toContain("marketAnchoredRecommendedPrice(costBased, marketComparison?.marketPriceKrw ?? null, priceRoundingUnit)");
  });
});
