/**
 * 🔵 P1 E-7 — 권장 판매가 표시 혼선(2026-12-20).
 *
 * 운영 화면(상품 1): 「권장 판매가격 ₩67,000」(A · 원가 기준) 과 판단 요약의
 * 「→ 먼저 ₩87,120로 등록」(B · 국내 최저가 ₩88,000 의 99%)이 함께 섰다.
 * CPO 확정(2026-11-08): A 가 셀러가 설정할 가격 · B 는 근거이고 금액을 내지 않는다.
 * 🔴 계산(CASE · 추천가 · 목표마진가)은 바꾸지 않는다 — 문장만.
 */
import { describe, expect, it } from "vitest";
import { buildSellingGuidance, buildSellingSummary } from "../market-signals";

const base = {
  recommendedPriceKrw: null,
  targetPriceKrw: null,
  estimatedMarginPercent: null,
  targetMarginPercent: null,
  landedCostKrw: null,
  domesticLowestPriceKrw: null,
  brandMedianPriceKrw: null,
  sellerCount: null,
};
const OPT = { registerPriceOwnedElsewhere: true };

describe("E-7 등록 가격 owner 는 「권장 판매가격」 하나", () => {
  const factsA = { ...base, recommendedPriceKrw: 87_120, targetPriceKrw: 66_000, domesticLowestPriceKrw: 88_000, estimatedMarginPercent: 30.1, sellerCount: 1, domesticBasis: "EXACT" as const };

  it("A-1 🔴 운영 재현 — 옵션 없이는 B 금액이 등록 가격으로 선다(기존 동작 보존)", () => {
    const s = buildSellingSummary("A", factsA);
    expect(s.action).toContain("₩87,120로 등록");
  });

  it("A-2 🟢 옵션을 켜면 요약 어디에도 B·목표마진가 금액이 없다 · 권장 판매가격을 가리킨다", () => {
    const s = buildSellingSummary("A", factsA, OPT);
    const text = [s.headline, s.numbers, s.action].join(" ");
    expect(text).not.toContain("87,120");
    expect(text).not.toContain("66,000");
    expect(s.action).toContain("「권장 판매가격」");
    expect(s.actionPriceKrw).toBeNull();
    /** 🟢 관찰된 시장 사실(국내 최저가)은 근거로 남는다. */
    expect(text).toContain("88,000");
    expect(s.tone).toBe("GOOD");
  });

  it("A-3 🟢 상세 설명도 B 금액을 등록 가격처럼 적지 않는다", () => {
    const g = buildSellingGuidance("A", [], factsA, OPT).join("\n");
    expect(g).not.toContain("87,120");
    expect(g).toContain("「권장 판매가격」으로 시작");
    expect(g).not.toContain("추천가로 시작");
  });

  it("B-1 🟢 공급 제한 분기 — 목표마진가 등록 지시를 빼고 같은 판단(여지)을 말한다", () => {
    const f = { ...base, targetPriceKrw: 270_795, domesticLowestPriceKrw: 258_000, sellerCount: 2, domesticBasis: "EXACT" as const };
    const before = buildSellingSummary("B", f);
    expect(before.action).toContain("₩270,795로 먼저 등록");
    const s = buildSellingSummary("B", f, OPT);
    expect([s.numbers, s.action].join(" ")).not.toContain("270,795");
    expect(s.action).toContain("「권장 판매가격」");
    expect(s.tone).toBe(before.tone);
    expect(s.headline).toBe(before.headline);
  });

  it("B-2 🟢 공급 충분 분기는 원래 등록 가격을 제시하지 않는다 — 옵션과 무관하게 같다", () => {
    const f = { ...base, targetPriceKrw: 270_795, domesticLowestPriceKrw: 258_000, estimatedMarginPercent: 7.6, sellerCount: 9, domesticBasis: "EXACT" as const };
    expect(buildSellingSummary("B", f, OPT)).toEqual(buildSellingSummary("B", f));
  });

  it("C/D-1 🟢 C·D 는 옵션과 무관하게 같다(손실·데이터 부족 문장 불변)", () => {
    const c = { ...base, landedCostKrw: 18_500, domesticLowestPriceKrw: 16_900, sellerCount: 1, domesticBasis: "EXACT" as const };
    expect(buildSellingSummary("C", c, OPT)).toEqual(buildSellingSummary("C", c));
    const d = { ...base, brandMedianPriceKrw: 100_000, domesticBasis: "NONE" as const };
    expect(buildSellingSummary("D", d, OPT)).toEqual(buildSellingSummary("D", d));
  });
});
