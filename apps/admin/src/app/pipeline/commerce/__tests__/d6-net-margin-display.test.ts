/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D6 — 순이익·순마진이 «화면까지» 간다**(CPO 확정 2026-12-08)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **원장 D6 의 「응답 칸 0」은 정정됐다** — `market-intelligence.ts` 가
 *    `recommendation` 을 **객체 통째로** 싣기 때문에 `netProfitKrw`·`netMarginPercent`
 *    는 **처음부터 JSON 응답에 있었다**. 빠져 있던 것은 ⒜ **타입 선언**(그래서 TS 가
 *    읽을 수 없고 `.tsx` 전수 등장이 **0** 이었다) ⒝ **화면 표시** ⒞ **수수료율**
 *    (23.3% 가 «무엇을 뺀» 값인지 말할 근거가 없었다) ⒟ **문구의 축**.
 *
 * 🔴🔴🔴 **D5 가 만든 모순을 여기서 닫는다** — CASE B 문구가
 *    `gap = targetMarginPercent(net) − estimatedMarginPercent(gross)` 를 계산했고,
 *    목표가 순마진 기준이 된 뒤에는 그 값이 **음수** 가 되어 「목표 미달」 줄이
 *    **사라졌다**. 🔴 목표를 못 채웠는데 화면이 아무 말도 하지 않는 상태다.
 *
 * 🔴 이 파일이 잠그는 것 — ⒜ 엔진이 기준을 내보낸다 ⒝ 배선이 끊기지 않는다
 *    ⒞ gross ↔ net 이 **갈려서** 보인다 ⒟ **기준이 섞이지 않는다**
 *    ⒠ 수수료율이 명시된다 ⒡ 거짓 문구가 되살아나지 않는다 ⒢ 보존 계약.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildSellingGuidance,
  computePriceRecommendation,
  deriveMarketSignals,
  type PriceRecommendationInput,
} from "@commerce/pricing";
import { buildHeadlineNumbers, type HeadlineNumbersInput } from "../mi-headline";
import { marketPriceBasisLine } from "../recommended-price-copy";

const strip = (p: string) =>
  readFileSync(p, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/.*$/gm, " ");

const COST = 150_000;
const FEE = 10;
const TARGET = 20;

const recInput = (market: number | null): PriceRecommendationInput => ({
  totalCostKrw: COST,
  domesticLowestPriceKrw: market,
  domesticAveragePriceKrw: null,
  domesticBasis: market == null ? "NONE" : "EXACT",
  minimumMarginPercent: 10,
  targetMarginPercent: TARGET,
  expectedFeePercent: FEE,
});

describe("D6-A 엔진이 «계산 기준» 을 내보낸다", () => {
  it("A-1 🔴🔴 네 CASE 전부에서 수수료율과 기준이 나온다(한 곳도 빠지지 않는다)", () => {
    /** 🔴 CASE 분기 5곳을 손으로 적으면 한 곳을 빠뜨린다 — 그 CASE 만 기준을 못 말한다. */
    const cases = [
      computePriceRecommendation(recInput(250_000)), // A
      computePriceRecommendation(recInput(170_000)), // B
      computePriceRecommendation(recInput(COST)), // C
      computePriceRecommendation(recInput(null)), // D (brandMedian 없음)
      computePriceRecommendation({ ...recInput(null), brandMedianPriceKrw: 200_000 }), // D (있음)
    ];
    expect(cases.map((r) => r.marketCase)).toEqual(["A", "B", "C", "D", "D"]);
    for (const r of cases) {
      expect(r.appliedFeePercent, "🔴 적용 수수료율이 빠진 CASE 가 있다").toBe(FEE);
      expect(r.marginBasis, "🔴 계산 기준이 빠진 CASE 가 있다").toBe("NET_AFTER_FEE");
    }
  });

  it("A-2 🟢 수수료를 주지 않으면 0 으로 보고한다(지어내지 않는다)", () => {
    const r = computePriceRecommendation({ ...recInput(250_000), expectedFeePercent: undefined });
    expect(r.appliedFeePercent).toBe(0);
    expect(r.marginBasis).toBe("NET_AFTER_FEE");
  });

  /**
   * 🔵 **CPO 추가 확인 ①** — 수수료율 + 목표 마진율 **100% 이상** 입력의 안전 처리.
   * 🔴 역산이 성립하지 않는 구간이다(분모 ≤ 0). 🟢 원가를 돌려주고 **음수·무한을 만들지 않는다**.
   */
  it("A-3 🔴 `fee + margin >= 100` 에서 가격이 음수·무한이 되지 않는다", () => {
    for (const [fee, margin] of [
      [10, 90],
      [50, 50],
      [60, 60],
      [0, 100],
      [100, 0],
    ]) {
      const r = computePriceRecommendation({
        ...recInput(250_000),
        expectedFeePercent: fee,
        targetMarginPercent: margin,
        minimumMarginPercent: Math.min(margin, 10),
      });
      expect(Number.isFinite(r.targetPrice), `🔴 targetPrice 가 유한하지 않다(${fee}/${margin})`).toBe(true);
      expect(r.targetPrice, `🔴 targetPrice 가 음수다(${fee}/${margin})`).toBeGreaterThan(0);
      expect(Number.isFinite(r.minimumPrice)).toBe(true);
      expect(r.minimumPrice).toBeGreaterThan(0);
      /** 🔴 그 구간에서 **원가 미만 가격을 추천하지 않는다**. */
      expect(r.targetPrice).toBeGreaterThanOrEqual(COST);
    }
  });
});

describe("D6-B 배선 — 끊기면 조용히 옛 동작으로 돌아간다", () => {
  const MI = strip(join(__dirname, "../../../api/price-history/_lib/market-intelligence.ts"));

  it("B-1 🔴🔴 `guidanceFacts` 가 순마진과 수수료율을 받는다", () => {
    const start = MI.indexOf("const guidanceFacts = {");
    expect(start, "🔴 guidanceFacts 가 사라졌다").toBeGreaterThan(0);
    const FACTS = MI.slice(start, MI.indexOf("};", start));
    expect(FACTS, "🔴 순마진 배선이 끊겼다 — 문구가 gross 로 되돌아간다").toContain(
      "netMarginPercent: recommendation?.netMarginPercent",
    );
    expect(FACTS, "🔴 수수료율 배선이 끊겼다 — 「N% 차감 후」를 말할 수 없다").toContain(
      "appliedFeePercent: recommendation?.appliedFeePercent",
    );
    /**
     * 🔴🔴 **`breakdownInput.feePercent` 로 다시 읽지 않는다** — 그러면 「추천에
     *    실제로 적용된 요율」과 「폼 기본값」이 어긋날 수 있다(추천이 null 인데
     *    수수료율만 뜨는 모양도 생긴다).
     */
    expect(FACTS, "🔴 수수료율의 출처가 추천이 아니다").not.toContain(
      "appliedFeePercent: breakdownInput",
    );
  });

  it("B-2 🔴 Panel 타입이 그 두 칸을 선언한다(선언이 없으면 TS 가 읽지 못한다)", () => {
    const PANEL = strip(join(__dirname, "../DomesticPriceIntelligencePanel.tsx"));
    const start = PANEL.indexOf("interface Recommendation {");
    expect(start).toBeGreaterThan(0);
    const DECL = PANEL.slice(start, PANEL.indexOf("}", start));
    for (const field of ["netProfitKrw", "netMarginPercent", "appliedFeePercent", "marginBasis"]) {
      expect(DECL, `🔴 응답에 있는 칸을 타입이 선언하지 않는다: ${field}`).toContain(field);
    }
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **순마진이 «실제로» 화면에 서는 경로는 둘이다**(CPO 결정 ③ 반영)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 1차에는 세 구간을 단언했다 — 그중 셋째(Workspace → `MarketPriceComparison`)는
   *    **도착지가 죽어 있었다**(`marketBasis` 선언의 소비처가 0). 🟢 CPO 가 그 선언을
   *    **제거** 하기로 결정했고, 그래서 그 구간의 배선도 되돌렸다.
   * 🟢 남은 둘은 **실제로 렌더된다** — ① 서버 `guidanceFacts` → CASE A/B 문구(D6-C)
   *    ② Panel → 헤드라인 「예상 마진」 칸(D6-D).
   */
  it("B-3 🔴🔴 순마진이 서는 **두 경로** 가 이어져 있다(배선 축)", () => {
    const PANEL = strip(join(__dirname, "../DomesticPriceIntelligencePanel.tsx"));
    /** ① 헤드라인 입력 — 「25.0% → 순 15.0%」의 입력이다. */
    expect(PANEL, "🔴 헤드라인이 순마진을 받지 못한다").toContain(
      "recommendedNetMarginPercent: recommendation?.netMarginPercent",
    );
    expect(PANEL).toContain("appliedFeePercent: recommendation?.appliedFeePercent");
    /**
     * 🔴 ② 는 B-1 이 본다(`guidanceFacts`). 여기서는 **죽은 배선이 되살아나지
     *    않았는지** 를 같이 잠근다 — 도착지(`marketBasis`)가 없는데 전달만 하면
     *    다음 사람이 「전달되는데 왜 안 보이나」로 같은 혼동을 한다.
     */
    const WS = strip(join(__dirname, "../../CommerceWorkspace.tsx"));
    expect(WS, "🔴 도착지 없는 배선이 되살아났다 — 렌더를 같이 만들었는지 확인하라").not.toContain(
      "marketPriceNetMarginPercent={",
    );
  });
});

describe("D6-C 문구 — gross 와 net 이 «갈려서» 보인다", () => {
  /** 🔴 입력 칸을 **운영 타입에서 읽어** 쓴다(추측하면 로드 자체가 깨진다 — 실제로 깨졌다). */
  const signals = deriveMarketSignals({
    domesticSellerCount: 1,
    searchInterestRatio: null,
    titleText: "Bobo Choses Pop T-shirt",
    nowMonth: 6,
  }).signals;
  const facts = (over: Record<string, unknown> = {}) => ({
    recommendedPriceKrw: 200_000,
    targetPriceKrw: 214_286,
    estimatedMarginPercent: 25,
    netMarginPercent: 15,
    appliedFeePercent: FEE,
    targetMarginPercent: TARGET,
    landedCostKrw: COST,
    domesticLowestPriceKrw: 200_000,
    brandMedianPriceKrw: null,
    sellerCount: 1,
    ...over,
  });

  it("C-1 🔴🔴 CASE B 가 gross · net · 목표(순)를 **셋 다** 적는다", () => {
    const g = buildSellingGuidance("B", signals, facts()).join("\n");
    expect(g).toContain("예상 마진 25%(수수료 전)");
    expect(g).toContain("순마진 15%(수수료 10% 차감 후)");
    expect(g).toContain("목표 마진(순) 20%");
  });

  /**
   * 🔴🔴🔴 **D5 가 만든 모순의 핵심 단언.** 축을 섞으면(target 20 − gross 25 = −5)
   *    gap 이 음수가 되어 이 줄이 **사라진다**. 🟢 같은 축이면 20 − 15 = **5p**.
   */
  it("C-2 🔴🔴 격차는 **순마진** 과의 차이다(gross 와 비교하면 줄이 사라진다)", () => {
    const g = buildSellingGuidance("B", signals, facts()).join("\n");
    expect(g, "🔴 목표 미달인데 화면이 아무 말도 하지 않는다").toContain("5%p 부족");
    expect(g).toContain("손실은 아닙니다");
    /**
     * 🔴🔴 **동어반복을 막는다** — 이 케이스는 gross(25) > 목표(20) 이므로 gross 로
     *    계산하면 gap 이 **음수** 가 되어 줄이 **사라진다**. 즉 위 단언이 통과한다는
     *    사실 자체가 net 을 썼다는 증거다. 🟢 그 전제를 **값으로** 고정한다 —
     *    두 값이 목표를 **서로 다른 방향** 으로 지나야 이 단언이 유효하다.
     */
    const f = facts();
    expect(f.estimatedMarginPercent, "🔴 gross 가 목표를 넘지 않으면 이 케이스가 무의미해진다").toBeGreaterThan(
      f.targetMarginPercent,
    );
    expect(f.netMarginPercent, "🔴 net 이 목표 미만이어야 격차가 생긴다").toBeLessThan(f.targetMarginPercent);
  });

  it("C-3 🔴 순마진을 모르면 **침묵한다**(gross 로 대신하지 않는다)", () => {
    const g = buildSellingGuidance("B", signals, facts({ netMarginPercent: null })).join("\n");
    expect(g).not.toContain("순마진");
    expect(g).not.toContain("%p 부족");
  });

  /**
   * 🔴🔴 **CASE A 도 net 을 적어야 한다.** CASE A 는 「목표 마진을 확보한다」고 말하고
   *    그 「확보」의 기준은 **순마진** 이다(D5). 🔴 gross 만 보여주면 그 말이 **검증
   *    불가능한 주장** 이 된다 — 셀러는 수수료 뒤에 얼마가 남는지 모른 채 「확보」를 읽는다.
   */
  it("C-5 🔴🔴 CASE A 가 gross · net 을 둘 다 적고 「차감 후」를 밝힌다", () => {
    const g = buildSellingGuidance(
      "A",
      signals,
      facts({ recommendedPriceKrw: 247_500, estimatedMarginPercent: 39.4, netMarginPercent: 29.4 }),
    ).join("\n");
    expect(g).toContain("예상 마진 39.4%(수수료 전)");
    expect(g).toContain("순마진 29.4%(수수료 10% 차감 후)");
    expect(g, "🔴 「확보」의 기준이 순마진임을 말하지 않는다").toContain("목표 마진(수수료 차감 후)을 확보");
  });

  it("C-6 🔴 CASE A 도 net 이 없으면 침묵한다", () => {
    const g = buildSellingGuidance(
      "A",
      signals,
      facts({ recommendedPriceKrw: 247_500, estimatedMarginPercent: 39.4, netMarginPercent: null }),
    ).join("\n");
    expect(g).toContain("예상 마진 39.4%(수수료 전)");
    expect(g).not.toContain("순마진");
  });

  it("C-4 🟢 수수료율이 없으면 괄호를 만들지 않는다(0 도 적지 않는다)", () => {
    const g = buildSellingGuidance("B", signals, facts({ appliedFeePercent: null })).join("\n");
    expect(g).toContain("순마진 15%");
    expect(g).not.toContain("차감 후");
    const zero = buildSellingGuidance("B", signals, facts({ appliedFeePercent: 0 })).join("\n");
    expect(zero).not.toContain("수수료 0");
  });
});

describe("D6-D 기준을 섞지 않는다 (CPO 필수 확인)", () => {
  const base: HeadlineNumbersInput = {
    originPrice: { amount: 100, currency: "EUR" },
    targetMarketAveragePriceKrw: 200_000,
    targetMarketLowestPriceKrw: 200_000,
    targetMarketBasis: "EXACT",
    targetMarketUnresolved: false,
    landedCostKrw: COST,
    recommendedMarginPercent: 25,
    currentMarginPercent: null,
    recommendedNetMarginPercent: 15,
    appliedFeePercent: FEE,
  };
  const margin = (input: HeadlineNumbersInput) =>
    buildHeadlineNumbers(input).find((n) => n.key === "estimatedMargin")!;

  it("D-1 🟢 추천가 기준이면 gross → 순 을 한 칸에서 말한다", () => {
    const m = margin(base);
    expect(m.value).toBe("25.0% → 순 15.0%");
    expect(m.basis).toBe("추천 판매가 기준 · 수수료 10.0% 차감 전 → 차감 후");
  });

  /**
   * 🔴🔴🔴 **이것이 CPO 가 지목한 혼동이다** — `netMarginPercent` 는 **추천가** 기준이다.
   *    `recommendedMarginPercent` 가 null 이면 gross 는 **현재 판매가** 기준으로 폴백하는데,
   *    거기에 추천가 기준 net 을 붙이면 **다른 두 가격의 마진** 을 한 줄에 적는다.
   */
  it("D-2 🔴🔴 현재 판매가로 폴백하면 **순마진을 붙이지 않는다**", () => {
    const m = margin({ ...base, recommendedMarginPercent: null, currentMarginPercent: 30 });
    expect(m.value, "🔴 현재가 기준 gross 에 추천가 기준 net 을 붙였다").toBe("30.0%");
    expect(m.basis).toBe("현재 판매가 기준");
  });

  it("D-3 🟢 순마진이 없으면 gross 만 적는다", () => {
    const m = margin({ ...base, recommendedNetMarginPercent: null });
    expect(m.value).toBe("25.0%");
    expect(m.basis).toBe("추천 판매가 기준");
  });

  it("D-4 🔴 **거짓 문구가 되살아나지 않는다** — 착지원가에 수수료는 없다", () => {
    const landed = buildHeadlineNumbers(base).find((n) => n.key === "landedCost")!;
    expect(landed.basis, "🔴 「수수료 포함 매입 원가」는 거짓이다").not.toContain("수수료 포함");
    expect(landed.basis).toContain("수수료 제외");
  });
});

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 **이 describe 는 «순수 함수» 축이다 — 운영 호출부가 0 이다.**
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🟢 `marketPriceBasisLine` 의 산출을 담던 `marketBasis` 선언이 **제거됐다**
 *    (CPO 결정 ③ · 소비처 0 이었다) ⟹ 🔴 **이 함수의 결과는 현재 화면에 뜨지 않는다.**
 * 🟢 그래도 계약을 남기는 이유 — ⒜ 기존 계약(`core-next-step4-recommended-price`)이
 *    이 함수를 이미 단언한다 ⒝ D6 가 고친 **거짓 주체**(「국내 시장가격에 맞추면」 →
 *    「추천가 기준」)가 **되살아나는 것을 막는다**. 🔴 되살릴 때는 **렌더를 같이** 만들어야
 *    하고 그것은 새 화면 요소이므로 **CPO 판정 사안** 이다.
 * 🔴 **이 축을 「화면 표시 완료」로 보고하지 않는다**(CPO 명시).
 */
describe("D6-E 근거 한 줄 — 순수 함수 축(운영 호출부 0)", () => {
  it("E-1 🟢 gross 와 net 을 같이 적고 기준을 밝힌다", () => {
    const line = marketPriceBasisLine({
      marketPriceKrw: 200_000,
      marketPriceMarginPercent: 25,
      marketPriceNetMarginPercent: 15,
      appliedFeePercent: FEE,
      recommendedPriceKrw: 214_286,
    });
    expect(line).toContain("예상 마진 25.0%(수수료 전)");
    expect(line).toContain("순마진 15.0%(수수료 10.0% 차감 후)");
    /**
     * 🔴🔴 **CPO 지시 2** — 이 줄의 마진은 **추천가 기준** 이다. 「국내 시장가격에
     *    맞추면」이라고 적으면 추천가 기준 수익성을 **시장가 기준인 것처럼** 말한다.
     */
    expect(line).toContain("추천가 기준");
    expect(line, "🔴 추천가 기준 값을 시장가 기준이라고 말한다").not.toContain("국내 시장가격");
  });

  it("E-2 🔴 net 이 없으면 gross 만 — 없는 숫자를 만들지 않는다", () => {
    const line = marketPriceBasisLine({ marketPriceKrw: 200_000, marketPriceMarginPercent: 25 });
    expect(line).toBe("추천가 기준 예상 마진 25.0%(수수료 전) 입니다.");
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **E-3 — 죽은 선언이 «제거됐다». 그리고 다시 생기면 검출한다.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 전에는 `const marketBasis = marketPriceBasisLine(...)` 가 **선언만** 있고
   *    **아무도 읽지 않았다**(파일 전체 등장 1회) ⟹ 계산 결과가 화면에 뜨지 않는데
   *    코드만 보면 **구현 완료처럼 읽혔다.** 🔴 실제로 D6 1차에서 내가 그 줄에
   *    순마진을 붙이고 「화면까지 연결」로 보고하려 했다.
   * 🟢 **CPO 결정 ③ — 선언을 제거했다.** 이 계약은 세 가지를 잠근다:
   *    ⒜ 그 선언이 **없다**(미렌더 상태를 완료 기능으로 되살리지 않는다)
   *    ⒝ 도착지 없는 배선이 **되살아나지 않는다**(B-3 이 Workspace 쪽을 본다)
   *    ⒞ 죽은 경로가 **다시 생기면 검출** 된다 — 되살리려면 **렌더를 같이** 만들어야
   *       하고 그것은 새 화면 요소이므로 **CPO 판정** 이다.
   * 🔴 `pending`(`pendingNote` 산출)은 **같은 모양이지만 D6 범위 밖** 이라 손대지
   *    않았다(CPO 명시) — 그래서 이 계약은 그것을 **검사하지 않는다.**
   */
  it("E-3 🔴🔴 죽은 `marketBasis` 선언이 **없다**(되살아나면 FAIL)", () => {
    const SRC = strip(join(__dirname, "../MarketPriceComparison.tsx"));
    expect(
      SRC,
      "🔴 죽은 선언이 되살아났다 — 되살리려면 «렌더» 를 같이 만들고 화면 증거를 보고에 넣어라",
    ).not.toContain("const marketBasis");
    /** 🔴 import 도 같이 죽는다 — 남아 있으면 다음 사람이 다시 호출을 깐다. */
    expect(SRC, "🔴 미사용 import 가 남았다").not.toContain("marketPriceBasisLine,");
    /**
     * 🟢 **비교군 — 실제로 쓰이는 변수는 2회 이상 등장한다**(선언 + 사용).
     *    🔴 이 두 단언이 깨지면 「죽은 변수를 판별하는 기준」 자체가 흔들린 것이다.
     */
    expect((SRC.match(/\bpriceBasisVerdict\b/g) ?? []).length).toBeGreaterThan(1);
    expect((SRC.match(/\bsellingGuidance\b/g) ?? []).length).toBeGreaterThan(1);
  });
});

describe("D6-F 보존 — 건드리지 않은 것들", () => {
  it("F-1 🔴🔴 「가격 계산 기준」 행의 **숫자 금지 계약** 이 그대로다", () => {
    const SRC = strip(join(__dirname, "../judgement-summary.ts"));
    /** 🟢 그 행은 boolean 만 받는다 — D6 가 거기에 마진을 넣지 않았다. */
    expect(SRC).toContain("priceBasisApplied");
    expect(SRC, "🔴 요약 행에 순마진을 넣었다(숫자 금지 계약 위반)").not.toContain("netMarginPercent");
    expect(SRC, "🔴 금액 검사 술어가 사라졌다").toContain("containsMoney");
  });

  it("F-2 🔴 등록 판매가와 추천가의 **분리** 가 그대로다(P-32)", () => {
    const LP = strip(join(__dirname, "../../../../../../../packages/pricing/src/listing-price.ts"));
    for (const banned of ["recommendedPrice", "netMarginPercent", "marketCase"]) {
      expect(LP, `🔴 등록 판매가가 추천 축을 읽기 시작했다: ${banned}`).not.toContain(banned);
    }
  });

  it("F-3 🟢 CASE A/B/C/D 의 의미가 바뀌지 않았다", () => {
    expect(computePriceRecommendation(recInput(250_000)).marketCase).toBe("A");
    expect(computePriceRecommendation(recInput(170_000)).marketCase).toBe("B");
    expect(computePriceRecommendation(recInput(COST)).marketCase).toBe("C");
    expect(computePriceRecommendation(recInput(null)).marketCase).toBe("D");
    /** 🔴 CASE C/D 는 순이익도 null 이다 — 0 으로 바꾸지 않는다. */
    expect(computePriceRecommendation(recInput(COST)).netProfitKrw).toBeNull();
    expect(computePriceRecommendation(recInput(null)).netMarginPercent).toBeNull();
  });

  /**
   * 🔵 **CPO 추가 확인 ②** — 호출부별 라운딩 «단위» 차이가 CASE 경계를 흔드는가.
   * 🟢 `computePriceRecommendation` 은 **단위 1 고정** 이다(역산에 unit 을 넘기지 않는다)
   *    ⟹ CASE 경계는 라운딩 단위와 **무관** 하다. 등록 판매가(`resolveListingPrice`)만
   *    10 단위 등을 쓰고, 그 값은 CASE 판정에 **들어가지 않는다**.
   */
  it("F-4 🔴 CASE 경계는 라운딩 단위에 흔들리지 않는다", () => {
    const PR = strip(join(__dirname, "../../../../../../../packages/pricing/src/price-recommendation.ts"));
    const calls = PR.match(/priceForNetMargin\([^)]*\)/g) ?? [];
    expect(calls.length, "🔴 역산 호출 수가 바뀌었다").toBe(2);
    for (const c of calls) {
      /** 🔴 인자가 셋이어야 한다(cost, margin, fee) — 넷이면 단위를 넘긴 것이다. */
      expect(c.split(",").length, `🔴 역산에 라운딩 단위를 넘겼다: ${c}`).toBe(3);
    }
  });
});
