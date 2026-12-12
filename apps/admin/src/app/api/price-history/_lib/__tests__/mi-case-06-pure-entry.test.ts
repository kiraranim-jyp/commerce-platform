/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-CASE-ACCURACY-06 — **운영과 테스트가 «같은 함수» 를 지난다**(CPO 선택지 A)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 파일이 생긴 이유 — fixture 가 거짓 기준이었다.**
 * ```
 * `product-tab-composition.ts` 의 `recommendation` 은 **손으로 쓴 정적 스텁** 이다
 * (MI-CASE-04 가 확정). 그 스텁은 운영 로직과 «실제로» 달랐다 —
 *    fixture referencePriceKrw **84,459**(= brandMedian 원값)
 *    운영   referencePriceKrw **80,236**(= round(brandMedian × 0.95))
 * 🔴 그런데 `computeMarketIntelligence` 는 머리에서 **DB 를 세 번** 부르므로
 *    테스트가 가격 계산 지점에 **도달조차 못 했다**(MI-CASE-05) ⟹ 그 차이를 잡을 계약이 없었다.
 * ```
 * 🟢 그래서 입력 구성부를 `buildRecommendationFromInput`(순수)으로 꺼냈고, **운영 호출부가
 *    그 함수를 쓴다.** 이 파일은 **같은 함수** 에 fixture 입력을 넣어 실제 산출을 고정한다.
 * 🔴 테스트 전용 계산식을 만들지 않았다 — 그러면 또 「거짓 기준」이 하나 늘어난다.
 *
 * 🔴 **DB 0 · HTTP 0 · 환율 0** — 순수 함수라 그렇다(그것이 이 분리의 목적이다).
 */
import { describe, expect, it } from "vitest";
import {
  buildRecommendationFromInput,
  MI_MINIMUM_MARGIN_PERCENT,
  type RecommendationInput,
} from "../recommendation-input";

/**
 * 🟢 **운영 fixture 에서 그대로 가져온 입력** — `product-tab-composition.ts` 의
 *    `cost.landedCostKrw` · `priceBreakdown` · `brandMarketProfile` 값이다.
 * 🔴 지어낸 값이 **없다**. 🔴 `domesticBasis` 도 그 fixture 의 `"NONE"` 그대로다.
 */
const GT_FIXTURE_INPUT: RecommendationInput = {
  landedCostKrw: 89828,
  currentSellingPriceKrw: null,
  domesticLowestPriceKrw: null,
  domesticAveragePriceKrw: null,
  domesticBasis: "NONE",
  targetMarginPercent: 12,
  expectedFeePercent: 10,
  brandMedianPriceKrw: 84459,
};

/**
 * 🔵 MI-CASE-INPUT(임시 관측 로그)과 그 계약 4건은 **실제 입력값을 확보한 뒤 제거했다**
 *    (CPO 완료 조건 · 2026-11-18). 확보한 운영 입력 —
 *    landedCostKrw **95,443** · domesticBasis COMPARISON/NONE · targetMargin 12% · fee 10%
 *    ⟹ CASE **D** · minimumPrice **106,048** · targetPrice **108,458**(산술 검산 일치).
 * 🔴 원가·판매가·수수료 조합은 상품명이 없어도 **영업상 민감** 하므로 관측이 끝나면 남기지 않는다.
 * 🟢 아래 A-1~A-5 는 **영구 자산** 이다 — 순수 진입점과 ×0.95 상한을 잠근다.
 */
describe("MI-CASE-06 — 추천 입력의 순수 진입점", () => {
  it("A-1 🟢 fixture 입력으로 **실제 계산 결과** 를 낸다(DB 0 · HTTP 0)", () => {
    const r = buildRecommendationFromInput(GT_FIXTURE_INPUT);
    /**
     * ════════════════════════════════════════════════════════════════════════
     * 🔵🔵 **D5 갱신(CPO 확정 2026-12-08) — 의도된 변경이다. 약화가 아니다.**
     * ════════════════════════════════════════════════════════════════════════
     *
     * 🔴 전 식 `round(cost / (1 − m/100))` 은 **수수료를 빼지 않았다** ⟹ 99,809 · 102,077.
     * 🟢 새 식 `priceForNetMargin = round(cost / (1 − f/100 − m/100))` ⟹ **112,285 · 115,164**.
     *    (89,828 / 0.80 = 112,285 · 89,828 / 0.78 = 115,164 — fee 10% · min 10% · target 12%)
     * 🔴 목표 마진은 **순마진** 기준이므로 이 값이 「수수료를 뺀 뒤에도 그 마진이
     *    남는 판매가」다. 전 값은 수수료만큼 **부족한 가격** 이었다.
     */
    expect(r.minimumPrice).toBe(112285); // 89,828 / (1 − 0.10 − 0.10)
    expect(r.targetPrice).toBe(115164); // 89,828 / (1 − 0.10 − 0.12)
    /**
     * 🔴🔴 **수수료가 실제로 들어갔다는 것을 «대조» 로 잠근다** — 숫자만 바꾸면
     *    누군가 역산에서 수수료를 다시 빼도 이 테스트를 숫자만 고쳐 통과시킬 수 있다.
     * 🟢 fee 를 0 으로 주면 **옛 값이 그대로** 나온다 ⟹ ⒜ 하위호환이 살아 있고
     *    ⒝ 두 값의 차이가 **정확히 수수료 축** 임이 증명된다.
     */
    const noFee = buildRecommendationFromInput({ ...GT_FIXTURE_INPUT, expectedFeePercent: 0 });
    expect(noFee.minimumPrice).toBe(99809); // 🟢 옛 산술 = 89,828 / 0.90
    expect(noFee.targetPrice).toBe(102077); // 🟢 옛 산술 = 89,828 / 0.88
    expect(r.targetPrice, "🔴 역산이 수수료를 무시하면 둘이 같아진다").toBeGreaterThan(
      noFee.targetPrice,
    );
    expect(r.marketCase).toBe("D"); // domesticBasis !== "EXACT"
    /** 🔴 CASE D 는 **억지 추천가를 만들지 않는다**. */
    expect(r.recommendedPrice).toBeNull();
  });

  /**
   * 🔴🔴🔴 **이 단언이 이 파일의 핵심이다 — fixture 스텁이 틀렸다는 것을 «계약» 으로 잠근다.**
   *
   * fixture 는 `referencePriceKrw: 84459`(brandMedian **원값**)로 적혀 있었다.
   * 운영 로직은 `min(targetPrice, round(brandMedian × 0.95))` 다 ⟹ **80,236**.
   * 🟢 그 차이가 **4,223원** 이고, 그만큼 fixture 는 셀러에게 **더 비싼 참고가** 를 말했다.
   * 🔴 ×0.95 를 지우면 이 단언이 FAIL 한다(= 그 상한이 살아 있다는 증거).
   */
  it("A-2 🔴🔴 `referencePriceKrw` 는 **brandMedian × 0.95 상한** 을 받는다(fixture 스텁과 다르다)", () => {
    const r = buildRecommendationFromInput(GT_FIXTURE_INPUT);
    expect(r.referencePriceKrw).toBe(80236); // round(84,459 × 0.95)
    expect(r.referencePriceKrw).not.toBe(84459); // 🔴 fixture 의 그 값이 아니다
    expect(r.competitiveBasis).toBe("BRAND_MEDIAN");
  });

  it("A-3 🔴 최소 마진은 **운영에 있던 10%** 그대로다(옮기면서 바꾸지 않았다)", () => {
    expect(MI_MINIMUM_MARGIN_PERCENT).toBe(10);
    const r = buildRecommendationFromInput(GT_FIXTURE_INPUT);
    /**
     * 🟢 10% 가 아니면 이 값이 나오지 않는다 — 값으로 되묶는다(동어반복 금지).
     * 🔵 D5 — 분모가 `1 − fee − minMargin` 이 됐다(수수료 10% · 최소 마진 10%).
     *    🔴 **두 10% 를 한 상수로 합치지 않는다** — 우연히 같은 값이고 의미가 다르다.
     */
    expect(r.minimumPrice).toBe(
      Math.round(
        GT_FIXTURE_INPUT.landedCostKrw /
          (1 - (GT_FIXTURE_INPUT.expectedFeePercent + MI_MINIMUM_MARGIN_PERCENT) / 100),
      ),
    );
  });

  /**
   * 🔵🔵 **운영 경로가 이 함수를 «실제로» 쓰는지** 를 소스로 잠근다.
   *
   * 🔴 순수 함수만 단언하면 **배선이 끊겨도 통과한다** — 이 트랙이 WU-110 에서 그 함정을
   *    밟았다(「판정 함수를 직접 부르는 테스트는 배선을 못 본다」). 🟢 그래서 소스 앵커를 같이 둔다.
   */
  it("A-4 🔴🔴 **운영 호출부가 이 순수 함수를 쓴다**(배선이 끊기면 FAIL)", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const src = readFileSync(
      path.join(process.cwd(), "src", "app", "api", "price-history", "_lib", "market-intelligence.ts"),
      "utf8",
    );
    expect(src).toContain('from "./recommendation-input"');
    expect(src).toContain("recommendation = buildRecommendationFromInput({");
    /** 🔴 옛 직접 호출이 되살아나면 FAIL — 그러면 운영과 테스트가 다시 갈린다. */
    expect(src).not.toContain("recommendation = computePriceRecommendation({");
    /** 🔴 환율 게이트는 **호출부에 남아 있어야** 한다(정책이고 입력 구성이 아니다). */
    expect(src).toContain("if (!cost.isRateEstimate)");
  });

  it("A-5 🟢 같은 입력 → 같은 결과(순수성)", () => {
    const a = buildRecommendationFromInput(GT_FIXTURE_INPUT);
    const b = buildRecommendationFromInput({ ...GT_FIXTURE_INPUT });
    expect(a).toEqual(b);
  });
});
