/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D5 — 수수료 포함 역산식 통일**(CPO 확정 2026-12-08)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **고친 결함** — 역산식이 «둘» 이었다:
 * ```
 * suggestedPriceKrw = landed / (1 − fee − margin)   🟢 수수료 포함   214,286
 * targetPrice       = landed / (1 − margin)         🔴 수수료 미포함 187,500
 *                                      (원가 150,000 · fee 10% · margin 20% · 차 ₩26,786)
 * ```
 * 🔴 그리고 **CASE A 경계가 `targetPrice`** 다 ⟹ 시장가가 187,500 이면 CASE A 가
 *    되어 화면이 **「목표 마진 20% 달성」** 이라고 말하는데 실제 순마진은 **10%** 였다.
 *    🔴 CPO: 「그 구조를 허용하지 않습니다.」
 *
 * 🟢 **CPO 정책** — 목표 마진은 **수수료 차감 후 순마진** 기준으로 통일한다:
 *    `P = C / (1 − f − m)` ⟹ `netMargin(P) == m` 이 **정확히** 성립한다.
 *
 * 🔴 이 파일이 잠그는 것 — ⒜ 역산 owner 가 **하나** ⒝ 자기일관성(net == 목표)
 *    ⒞ CASE 경계 이동 ⒟ 손실 경계 **불변** ⒠ 수수료 **한 번만** 차감
 *    ⒡ fee 0 하위호환 ⒢ gross ↔ net **분리** ⒣ 운영 배선.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  computePriceBreakdown,
  computePriceRecommendation,
  priceForNetMargin,
  type PriceRecommendationInput,
} from "@commerce/pricing";

/** 🔴 운영 기본값 그대로다(`DEFAULT_PRICE_BREAKDOWN_INPUT` fee 10 · margin 20). */
const COST = 150_000;
const FEE = 10;
const TARGET = 20;
const MIN = 10;

/** 🔴 수수료 포함 역산 기대값 — 150,000 / (1 − 0.10 − 0.20) = 214,285.7 → 214,286 */
const TARGET_PRICE_WITH_FEE = 214_286;
/** 🔴 **옛** 값(수수료 미포함) — 150,000 / 0.80 = 187,500. 경계 이동을 재는 기준이다. */
const TARGET_PRICE_WITHOUT_FEE = 187_500;

function input(over: Partial<PriceRecommendationInput> = {}): PriceRecommendationInput {
  return {
    totalCostKrw: COST,
    domesticLowestPriceKrw: null,
    domesticAveragePriceKrw: null,
    domesticBasis: "EXACT",
    minimumMarginPercent: MIN,
    targetMarginPercent: TARGET,
    expectedFeePercent: FEE,
    ...over,
  };
}

describe("D5-A 역산 owner 는 하나다", () => {
  it("A-1 🟢 `priceForNetMargin` 이 CPO 공식 `C/(1−f−m)` 을 그대로 낸다", () => {
    expect(priceForNetMargin(COST, TARGET, FEE)).toBe(TARGET_PRICE_WITH_FEE);
    /** 🔴 fee 를 빼면 옛 값이 된다 — 둘의 차이가 **정확히 수수료 축** 이다. */
    expect(priceForNetMargin(COST, TARGET, 0)).toBe(TARGET_PRICE_WITHOUT_FEE);
    expect(TARGET_PRICE_WITH_FEE - TARGET_PRICE_WITHOUT_FEE).toBe(26_786);
  });

  /**
   * 🔴🔴🔴 **이 단언이 D5 의 핵심이다 — 두 식이 «하나» 가 됐다.**
   *
   * 전에는 같은 입력에서 `suggestedPriceKrw`(214,286) 와 `targetPrice`(187,500)가
   * **다른 금액** 이었다. 🟢 지금은 같은 owner 를 쓰므로 **일치한다**.
   * 🔴 둘 중 하나가 사본으로 갈라지면 이 단언이 FAIL 한다.
   */
  it("A-2 🔴🔴 `suggestedPriceKrw` == `targetPrice` — 같은 입력에서 금액이 갈리지 않는다", () => {
    const b = computePriceBreakdown(
      {
        originalAmount: COST,
        originalCurrency: "KRW",
        shippingKrw: 0,
        feePercent: FEE,
        marginPercent: TARGET,
      },
      { KRW: 1 },
      /** 🔴 라운딩 **단위 1** 로 맞춰 비교한다 — 단위를 통일하는 것은 D5 범위가 아니다. */
      1,
    );
    const r = computePriceRecommendation(input());
    expect(b.suggestedPriceKrw).toBe(TARGET_PRICE_WITH_FEE);
    expect(r.targetPrice).toBe(b.suggestedPriceKrw);
  });

  it("A-3 🔴 수수료 미포함 역산이 **되살아나지 않는다**(사본 금지)", () => {
    const SRC = readFileSync(
      join(__dirname, "../../../../../../../../packages/pricing/src/price-recommendation.ts"),
      "utf8",
    );
    /** 🔴 **주석을 벗기고** 본다 — 이 리포가 여덟 번 밟은 함정이다. */
    const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
    expect(CODE, "🔴 수수료 없는 역산 함수가 돌아왔다").not.toContain("function priceForMargin");
    expect(CODE, "🔴 역산 owner 를 쓰지 않는다").toContain("priceForNetMargin(");
    /** 🔴 역산을 손으로 다시 적은 흔적(분모에 수수료가 빠진 모양). */
    expect(CODE, "🔴 역산식 사본이 생겼다").not.toContain("1 - marginPercent / 100");
  });
});

describe("D5-B 자기일관성 — 목표가에서 «순» 마진이 정확히 목표와 같다", () => {
  /**
   * 🔴🔴 이것이 「목표 20% 인데 실제 10%」를 영구히 막는 단언이다.
   * `P = C/(1−f−m)` ⟹ `P − C − P·f = P·m` ⟹ `netMargin == m`.
   */
  it("B-1 🔴🔴 시장가 == targetPrice 면 `netMarginPercent` == `targetMarginPercent`", () => {
    const r = computePriceRecommendation(input({ domesticLowestPriceKrw: TARGET_PRICE_WITH_FEE }));
    expect(r.marketCase).toBe("A");
    expect(r.recommendedPrice).toBe(TARGET_PRICE_WITH_FEE);
    expect(r.netMarginPercent, "🔴 목표 순마진이 그대로 나오지 않는다").toBe(TARGET);
  });

  it("B-2 🔴 `minimumPrice` 도 같은 성질이다 — 최소 순마진이 정확히 남는다", () => {
    const r = computePriceRecommendation(
      input({ domesticLowestPriceKrw: priceForNetMargin(COST, MIN, FEE) }),
    );
    expect(r.netMarginPercent).toBe(MIN);
    expect(r.minimumPrice).toBe(priceForNetMargin(COST, MIN, FEE));
  });

  /**
   * 🔴🔴 **수수료는 한 번만 차감된다.** 역산이 가격을 올리는 것과 `netProfitAt` 가
   *    수수료를 빼는 것은 **같은 수수료를 두 번 세는 것이 아니다**.
   * 🟢 이중 차감이면 netMargin 이 목표보다 **낮게** 나온다 ⟹ B-1 이 FAIL 한다.
   *    여기서는 산술로 직접 확인한다.
   */
  it("B-3 🔴 이중 차감 없음 — netProfit == P × m 이 산술로 성립한다", () => {
    const r = computePriceRecommendation(input({ domesticLowestPriceKrw: TARGET_PRICE_WITH_FEE }));
    const expectedNetProfit = Math.round(TARGET_PRICE_WITH_FEE * (TARGET / 100));
    /** 🔴 라운딩 때문에 ±2원 안이면 같은 값으로 본다(금액을 반올림한다). */
    expect(Math.abs((r.netProfitKrw ?? 0) - expectedNetProfit)).toBeLessThanOrEqual(2);
  });

  it("B-4 🔴🔴 gross 와 net 은 **다른 값** 이다 — 같은 값으로 취급하지 않는다", () => {
    const r = computePriceRecommendation(input({ domesticLowestPriceKrw: TARGET_PRICE_WITH_FEE }));
    /** 🔴 `estimatedMarginPercent` 는 **매출총이익률**(수수료 차감 «전»). */
    expect(r.estimatedMarginPercent).toBeGreaterThan(r.netMarginPercent ?? 0);
    /** 🟢 차이가 «정확히» 수수료율이다(gross − net == f). */
    expect(
      Math.abs((r.estimatedMarginPercent ?? 0) - (r.netMarginPercent ?? 0) - FEE),
    ).toBeLessThanOrEqual(0.2);
  });
});

describe("D5-C CASE 경계", () => {
  /**
   * 🔴🔴 **경계가 올라갔고 그것이 목적이다.** 옛 targetPrice(187,500)는 수수료를
   *    빼면 목표 미달이므로 **CASE A 가 아니다** ⟹ CASE B(손실은 아니지만 목표 미달).
   */
  it("C-1 🔴🔴 옛 목표가(수수료 미포함)는 더 이상 CASE A 가 아니다", () => {
    const r = computePriceRecommendation(
      input({ domesticLowestPriceKrw: TARGET_PRICE_WITHOUT_FEE }),
    );
    expect(r.marketCase, "🔴 수수료를 무시한 목표가가 「목표 달성」으로 돌아갔다").toBe("B");
    /** 🟢 그 가격의 실제 순마진은 목표(20%)보다 낮다 — 화면이 그것을 숨기지 않아야 한다. */
    expect(r.netMarginPercent).toBeLessThan(TARGET);
    expect(r.netMarginPercent).toBeGreaterThan(0); // 🟢 손실은 아니다
  });

  it("C-2 🟢 목표가 **이상** 이면 CASE A 다(경계 포함)", () => {
    for (const market of [TARGET_PRICE_WITH_FEE, TARGET_PRICE_WITH_FEE + 10_000]) {
      expect(computePriceRecommendation(input({ domesticLowestPriceKrw: market })).marketCase).toBe(
        "A",
      );
    }
    expect(
      computePriceRecommendation(input({ domesticLowestPriceKrw: TARGET_PRICE_WITH_FEE - 1 }))
        .marketCase,
    ).toBe("B");
  });

  /**
   * 🔴🔴 **손실 경계는 D5 가 건드리지 않았다** — CASE C 는 이미 수수료를 포함해
   *    판단했다(MI-P0-COST-02). 🔴 「역산을 고치면서 손실 판단도 같이 움직였다」가
   *    되지 않도록 그 사실을 잠근다.
   */
  it("C-3 🟢 손실 경계 **불변** — 수수료 뺀 손익이 0 이하면 CASE C", () => {
    /** 원가 150,000 · fee 10% ⟹ 손익 0 이 되는 가격 = 150,000/0.9 = 166,667 */
    const breakEven = Math.ceil(COST / (1 - FEE / 100));
    expect(
      computePriceRecommendation(input({ domesticLowestPriceKrw: breakEven - 2_000 })).marketCase,
    ).toBe("C");
    expect(
      computePriceRecommendation(input({ domesticLowestPriceKrw: breakEven + 2_000 })).marketCase,
    ).toBe("B");
  });

  it("C-4 🔴 CASE C/D 는 추천가·순이익을 **만들지 않는다**(억지 추천 금지)", () => {
    const c = computePriceRecommendation(input({ domesticLowestPriceKrw: COST }));
    expect(c.marketCase).toBe("C");
    expect(c.recommendedPrice).toBeNull();
    expect(c.netProfitKrw).toBeNull();
    expect(c.netMarginPercent).toBeNull();

    const d = computePriceRecommendation(input({ domesticBasis: "COMPARISON" }));
    expect(d.marketCase).toBe("D");
    expect(d.recommendedPrice).toBeNull();
    expect(d.netMarginPercent).toBeNull();
  });
});

describe("D5-D 하위호환 — 수수료를 모르면 기존 동작 그대로", () => {
  it("D-1 🟢 `expectedFeePercent` 미지정이면 옛 금액이 나온다", () => {
    const r = computePriceRecommendation(input({ expectedFeePercent: undefined }));
    expect(r.targetPrice).toBe(TARGET_PRICE_WITHOUT_FEE);
    expect(r.minimumPrice).toBe(Math.round(COST / (1 - MIN / 100)));
  });

  it("D-2 🟢 fee 0 과 미지정이 같다", () => {
    expect(computePriceRecommendation(input({ expectedFeePercent: 0 })).targetPrice).toBe(
      computePriceRecommendation(input({ expectedFeePercent: undefined })).targetPrice,
    );
  });

  it("D-3 🔴 `f + m >= 100` 이면 역산을 만들지 않고 원가를 돌려준다", () => {
    expect(priceForNetMargin(COST, 95, 5)).toBe(COST);
    expect(priceForNetMargin(COST, 90, 20)).toBe(COST);
  });

  it("D-4 🟢 라운딩 **단위** 는 호출부가 정한다(통일하지 않았다)", () => {
    expect(priceForNetMargin(COST, TARGET, FEE, 1)).toBe(TARGET_PRICE_WITH_FEE);
    expect(priceForNetMargin(COST, TARGET, FEE, 10)).toBe(214_290);
  });
});

describe("D5-E 운영 배선 — 수수료가 실제로 역산까지 간다", () => {
  /**
   * 🔴🔴 순수 함수만 단언하면 **배선이 끊겨도 통과한다**(WU-110 의 함정).
   *    `expectedFeePercent` 를 넘기는 줄이 사라지면 fee 가 0 이 되어 **조용히 옛
   *    동작으로 돌아간다** — 그래서 소스 앵커를 같이 둔다.
   */
  /**
   * 🔴🔴🔴 **내 1차 단언이 뚫렸고 그 사실을 적는다**(음성 대조 M3 가 통과했다).
   *
   * 1차는 파일 «전체» 에서 `toContain("expectedFeePercent: breakdownInput.feePercent")`
   * 를 봤다. 🔴 그런데 그 문자열이 **두 곳** 에 있다 — ⒜ 추천 입력 호출(:983)
   * ⒝ `[MI-REAL-12]` **로그** 객체(:1393). ⟹ 🔴 추천 배선을 끊고 **로그만 남겨도
   * 통과했다.** 로그는 화면·판정에 아무 영향이 없으므로 그 통과는 거짓이다.
   * 🟢 그래서 **호출 인자 목록으로 범위를 좁혔다** — 이제 M3 가 FAIL 한다.
   */
  it("E-1 🔴🔴 `market-intelligence` 가 수수료율을 **추천 입력 호출** 로 넘긴다", () => {
    const SRC = readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8");
    const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
    const start = CODE.indexOf("buildRecommendationFromInput({");
    expect(start, "🔴 추천 입력 호출이 사라졌다").toBeGreaterThan(0);
    const ARGS = CODE.slice(start, CODE.indexOf("});", start));
    /** 🟢 범위가 «그 호출» 임을 먼저 확인한다 — 로그 객체의 칸이 섞여 있으면 범위가 틀렸다. */
    expect(ARGS, "🔴 slice 범위가 호출을 넘어섰다").not.toContain("sellability");
    expect(ARGS, "🔴 수수료 배선이 끊겼다 — 역산이 조용히 옛 동작으로 돌아간다").toContain(
      "expectedFeePercent: breakdownInput.feePercent",
    );
    /**
     * 🔴 수수료와 목표 마진이 **같은 출처**(`breakdownInput`)에서 와야 한다 —
     *    갈리면 「셀러가 설정한 마진」과 「다른 수수료」로 역산하게 된다.
     */
    expect(ARGS).toContain("targetMarginPercent: breakdownInput.marginPercent");
  });

  it("E-2 🔴 추천 입력 경계가 수수료 칸을 **필수** 로 들고 있다", () => {
    const SRC = readFileSync(join(__dirname, "../recommendation-input.ts"), "utf8");
    const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
    expect(CODE).toContain("expectedFeePercent: number;");
    expect(CODE).toContain("expectedFeePercent: input.expectedFeePercent");
  });
});
