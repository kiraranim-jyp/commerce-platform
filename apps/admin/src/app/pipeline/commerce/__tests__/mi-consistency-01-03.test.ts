// @vitest-environment jsdom
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * MI-CONSISTENCY-01·02·03 (CPO 승인 2026-12-22) — 동일상품 비교 ↔ MI 수익성 표시 결함 3건
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * ① 국내 가격대(화면) ↔ MI 국내 최저가가 서로 다른 집합을 썼다
 *    실측(Production B226AC009) — donokids ₩88,000(등록부 O) · beaumonde ₩61,600(SAME · 등록부 X)
 *    MI 최저가 ₩88,000 · 1곳  ↔  화면 「₩61,600 ~ 88,000 · 2곳」
 * ② 권장 판매가격 ₩67,000 옆에 다른 가격(국내 최저가에 맞춘 판매가)의 마진 40.3% 가 섰다
 * ③ 재진입(GET)에서 저장된 수익성 결과를 무시해 「수익성 판단 불가」가 섰다
 *
 * 🔴 판정(SAME)·등록부·원가 계산·Commerce 는 바꾸지 않는다 — 표시와 집계 «집합» 만 맞춘다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildSellingGuidance,
  buildSellingSummary,
  buildSellerDecision,
  marginPercentAt,
} from "@commerce/pricing";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { ProductJudgementSummary } from "../ProductJudgementSummary";
import {
  applyDomesticPriceEligibility,
  buildMarketJudgement,
  buildPriceGuide,
  domesticPriceExclusionText,
  type DomesticPriceEligibility,
} from "../mi-same-candidates";

const row = (over: Partial<GeminiTransientRow>): GeminiTransientRow =>
  ({
    source: "OVERSEAS_AUTO",
    domain: "a.example",
    title: "t",
    imageUrl: null,
    soldOut: null,
    discoveredUrl: "https://a.example/p/1",
    matchTruth: "STRONG_IDENTIFIER",
    priceTier: "EXACT",
    crossSellerVerdict: "SAME",
    confidence: 1,
    matchReasons: [],
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    priceAmount: null,
    priceCurrency: null,
    priceStatus: "VERIFIED_CURRENT",
    market: "KR",
    basis: "TLD",
    ...over,
  }) as GeminiTransientRow;

/** 🟢 Production 실측(B226AC009 · 2026-12-22) 그대로의 국내 SAME 두 곳 + 해외 하나. */
const DONOKIDS = row({
  domain: "donokids.com",
  discoveredUrl: "https://www.donokids.com/shop/shopdetail.html?branduid=3362785",
  priceAmount: 88_000,
  priceCurrency: "KRW",
});
const BEAUMONDE = row({
  domain: "beaumonde.co.kr",
  discoveredUrl: "https://www.beaumonde.co.kr/goods/goods_view.php?goodsno=1000014022",
  priceAmount: 61_600,
  priceCurrency: "KRW",
});
const JUNIOR = row({
  domain: "junioredition.com",
  discoveredUrl: "https://www.junioredition.com/products/hug",
  priceAmount: 22.2,
  priceCurrency: "GBP",
  market: "OVERSEAS",
});
const ROWS = [DONOKIDS, BEAUMONDE, JUNIOR];
/** 🟢 서버 `domesticPriceEligibility` 실측 모양(beaumonde = NOT_REGISTERED). */
const ELIG: DomesticPriceEligibility = {
  eligibleUrls: [DONOKIDS.discoveredUrl],
  excluded: [{ url: BEAUMONDE.discoveredUrl, domain: "beaumonde.co.kr", reason: "NOT_REGISTERED" }],
};

describe("① 국내 가격대 = MI 국내 최저가와 같은 집합", () => {
  it("1-1 🔴 집계 제외 판매처는 가격대·판매처 수에서 빠진다 — SAME 건수는 그대로", () => {
    const g = buildPriceGuide(buildMarketJudgement(applyDomesticPriceEligibility(ROWS, ELIG)), "KR");
    expect(g.sameCount, "SAME 판정 2곳이라는 사실은 보존").toBe(2);
    expect(g.pricedCount).toBe(1);
    expect(g.independentSellerCount).toBe(1);
    expect(g.byCurrency).toHaveLength(1);
    expect(g.byCurrency[0]).toMatchObject({ currency: "KRW", lowest: 88_000, highest: 88_000 });
    expect(g.basis, "1곳뿐이면 가격대가 아니다").toBe("SINGLE");
    /** 🔴 집계 제외는 「가격 미확인」이 아니다. */
    expect(g.unpricedCount).toBe(0);
    expect(g.excludedFromPrice).toEqual([
      {
        domain: "beaumonde.co.kr",
        url: BEAUMONDE.discoveredUrl,
        amount: 61_600,
        currency: "KRW",
        reason: "NOT_REGISTERED",
      },
    ]);
  });

  it("1-2 🔴 음성 — 자격 정보가 없으면(구 응답) 기존 동작 그대로다", () => {
    const g = buildPriceGuide(buildMarketJudgement(applyDomesticPriceEligibility(ROWS, null)), "KR");
    expect(g.byCurrency[0]).toMatchObject({ lowest: 61_600, highest: 88_000 });
    expect(g.excludedFromPrice).toEqual([]);
  });

  it("1-3 🔴 MI 가 평가하지 않은 국내 행은 가격대에 넣지 않는다(NOT_EVALUATED)", () => {
    const g = buildPriceGuide(
      buildMarketJudgement(applyDomesticPriceEligibility(ROWS, { eligibleUrls: [], excluded: [] })),
      "KR",
    );
    expect(g.pricedCount).toBe(0);
    expect(g.excludedFromPrice.map((x) => x.reason)).toEqual(["NOT_EVALUATED", "NOT_EVALUATED"]);
  });

  it("1-4 🟢 해외 행과 판정 칸은 건드리지 않는다", () => {
    const out = applyDomesticPriceEligibility(ROWS, ELIG)!;
    expect(out[2]).toBe(JUNIOR);
    expect(out.map((r) => r.crossSellerVerdict)).toEqual(["SAME", "SAME", "SAME"]);
    const os = buildPriceGuide(buildMarketJudgement(out), "OVERSEAS");
    expect(os.byCurrency[0]).toMatchObject({ currency: "GBP", lowest: 22.2 });
  });

  it("1-5 🟢 사유는 셀러 문장으로 — 내부 코드를 노출하지 않는다", () => {
    expect(domesticPriceExclusionText("NOT_REGISTERED")).toContain("등록부에 없는 판매처");
    expect(domesticPriceExclusionText("BASIS_TEXT_ONLY")).toContain("식별 근거가 부족");
    expect(domesticPriceExclusionText("NOT_REGISTERED")).not.toContain("NOT_REGISTERED");
  });
});

describe("① 서버 — 두 게이트의 결과를 그대로 기록한다(판정 불변)", () => {
  const MI = readFileSync(join(__dirname, "../../../api/price-history/_lib/market-intelligence.ts"), "utf8");
  it("1-S1 등록부 게이트·식별 근거 게이트에서 제외 사유를 기록하고, 집계에 넣는 자리에서만 eligible 을 기록한다", () => {
    const src = MI.split(String.fromCharCode(13)).join("");
    const reg = src.indexOf('if (transientEligibility !== "ELIGIBLE") {');
    const basis = src.indexOf("if (!qualifiesForDomesticPriceAggregation(e.domesticAggregationBasis)) {");
    const push = src.indexOf("domesticTransientRecords.push(");
    expect(reg).toBeGreaterThan(0);
    expect(src.slice(reg, reg + 300)).toContain("domesticPriceEligibility.excluded.push(");
    expect(src.slice(basis, basis + 300)).toContain("domesticPriceEligibility.excluded.push(");
    const eligibleAt = src.indexOf("domesticPriceEligibility.eligibleUrls.push(");
    expect(eligibleAt).toBeGreaterThan(basis);
    expect(eligibleAt).toBeLessThan(push);
    expect(src).toContain("    domesticPriceEligibility,\n");
  });
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // @ts-expect-error — act() 동기 처리 플래그.
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const flat = (): string => (container.textContent ?? "").replace(/\s+/g, " ").trim();
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);

describe("① 화면 — 제외 판매처를 숨기지 않고 사유와 함께 보여준다(마운트 DOM)", () => {
  it("1-D1 🇰🇷 블록은 ₩88,000 단일 · 제외 줄에 beaumonde ₩61,600 과 사유", () => {
    act(() =>
      root.render(createElement(MarketPriceComparison, { rows: ROWS, domesticPriceEligibility: ELIG })),
    );
    const block = q("market-block-domestic");
    expect(block).not.toBeNull();
    const kr = (block!.textContent ?? "").replace(/\s+/g, " ");
    expect(kr).not.toContain("61,600 ─");
    expect(kr).toContain("88,000");
    const ex = q("price-excluded-domestic");
    expect(ex, "제외 판매처가 화면에서 사라지면 셀러가 차이를 모른다").not.toBeNull();
    expect(ex!.textContent).toContain("beaumonde.co.kr");
    expect(ex!.textContent).toContain("₩61,600");
    expect(ex!.textContent).toContain("등록부에 없는 판매처");
  });

  it("1-D2 🔴 음성 — 자격 정보 없이 마운트하면 제외 줄이 서지 않는다(기존 화면 불변)", () => {
    act(() => root.render(createElement(MarketPriceComparison, { rows: ROWS })));
    expect(q("price-excluded-domestic")).toBeNull();
  });
});

describe("② 권장 판매가격 기준 마진 ↔ 국내 최저가에 맞춘 판매가 기준 마진", () => {
  /** 🟢 Production 실측 — 도착원가 ₩51,971 · 권장가 ₩67,000 · 시장 기준 판매가 ₩87,120 · 40.3%. */
  const LANDED = 51_971;

  it("2-1 계산식은 추천 계산의 `marginPercentAt` 그대로 — ₩67,000 은 22.4% · ₩87,120 은 40.3%", () => {
    expect(marginPercentAt(67_000, LANDED)).toBe(22.4);
    expect(marginPercentAt(87_120, LANDED)).toBe(40.3);
  });

  it("2-2 요약 카드 — 권장가 옆 마진은 «그 가격 기준» 이다", () => {
    act(() =>
      root.render(
        createElement(ProductJudgementSummary, {
          verdictLabel: "판매 추천",
          decisionReason: null,
          domestic: null,
          overseas: null,
          recommendedPriceKrw: 67_000,
          landedCostKrw: LANDED,
        } as never),
      ),
    );
    const line = q("judgement-summary-recommended-margin");
    expect(line).not.toBeNull();
    expect(line!.textContent).toContain("₩67,000 기준 예상 마진 22.4%");
    expect(flat()).not.toContain("40.3");
  });

  it("2-3 🔴 음성 — 도착원가가 없으면 마진 줄을 만들지 않는다", () => {
    act(() =>
      root.render(
        createElement(ProductJudgementSummary, {
          verdictLabel: "판매 추천",
          decisionReason: null,
          domestic: null,
          overseas: null,
          recommendedPriceKrw: 67_000,
          landedCostKrw: null,
        } as never),
      ),
    );
    expect(q("judgement-summary-recommended-margin")).toBeNull();
  });

  const facts = {
    recommendedPriceKrw: 87_120,
    targetPriceKrw: 59_058,
    estimatedMarginPercent: 40.3,
    targetMarginPercent: 12,
    landedCostKrw: LANDED,
    domesticLowestPriceKrw: 88_000,
    brandMedianPriceKrw: null,
    sellerCount: 1,
    domesticBasis: "EXACT" as const,
  };

  it("2-4 판매 가이드·요약의 40.3% 는 «국내 최저가에 맞춘 판매가 기준» 으로 적힌다 — 금액(B)은 여전히 비노출", () => {
    const opt = { registerPriceOwnedElsewhere: true };
    const s = buildSellingSummary("A", facts as never, opt);
    const g = buildSellingGuidance("A", [], facts as never, opt).join("\n");
    const text = [s.numbers, s.action, g].join(" ");
    expect(text).toContain("국내 최저가에 맞춘 판매가 기준 예상 마진 40.3%");
    expect(text).not.toContain("87,120");
  });

  it("2-5 🔴 음성 — 옵션이 없으면(다른 소비처) 기존 문장 그대로다", () => {
    const g = buildSellingGuidance("A", [], facts as never).join("\n");
    expect(g).not.toContain("국내 최저가에 맞춘 판매가 기준");
  });

  it("2-6 핵심 판단 이유 — 기준 가격이 오면 기준을 같이 적는다 · 없으면 기존 문장", () => {
    const withBasis = buildSellerDecision({
      priceVerdict: "RECOMMENDED",
      marketCase: "A",
      estimatedMarginPercent: 40.3,
      marginBasisPriceKrw: 87_120,
      signals: [],
    } as never);
    expect(withBasis.reasons.join(" ")).toContain("국내 최저가에 맞춘 판매가 기준 예상 40.3%");
    const without = buildSellerDecision({
      priceVerdict: "RECOMMENDED",
      marketCase: "A",
      estimatedMarginPercent: 40.3,
      signals: [],
    } as never);
    expect(without.reasons.join(" ")).toContain("목표 마진 확보 가능 (예상 40.3%)");
  });

  it("2-7 서버가 그 기준 가격을 판단 이유에 넘긴다", () => {
    const MI = readFileSync(join(__dirname, "../../../api/price-history/_lib/market-intelligence.ts"), "utf8");
    expect(MI).toContain("marginBasisPriceKrw: arrivalCostGated ? null : (recommendation?.recommendedPrice ?? null),");
  });

  it("2-8 화면 판정 사유도 같은 기준을 적는다", () => {
    const SRC = readFileSync(
      join(__dirname, "../../../../../../../packages/pricing/src/representative-seller-decision.ts"),
      "utf8",
    );
    expect(SRC).toContain("(국내 최저가에 맞춘 판매가 기준)");
  });
});

describe("③ 재진입 — 저장된 수익성 결과를 쓴다", () => {
  const PANEL = readFileSync(join(__dirname, "../DomesticPriceIntelligencePanel.tsx"), "utf8")
    .split(String.fromCharCode(13))
    .join("");
  it("3-1 POST 를 받기 전(undefined)이면 GET 값 · 받았으면 POST 값", () => {
    expect(PANEL).toContain("useState<ReferenceProfitabilityResult | null | undefined>(undefined)");
    expect(PANEL.replace(/\s+/g, " ")).toContain(
      "referenceProfitability !== undefined ? referenceProfitability : (data?.referenceProfitability ?? null)",
    );
  });
  it("3-0 🔴 분석(POST) 응답도 국내 가격 집계 자격을 싣는다 — 빠지면 분석 직후 화면이 MI 와 갈린다", () => {
    const ROUTE = readFileSync(join(__dirname, "../../../api/price-history/check/route.ts"), "utf8");
    expect(ROUTE).toContain("domesticPriceEligibility: intelligence?.domesticPriceEligibility ?? null,");
  });
  it("3-2 국내 가격 집계 자격도 같은 규칙으로 영역에 넘긴다", () => {
    expect(PANEL.replace(/\s+/g, " ")).toContain(
      "postDomesticPriceEligibility !== undefined ? postDomesticPriceEligibility : (data?.domesticPriceEligibility ?? null)",
    );
  });
});
