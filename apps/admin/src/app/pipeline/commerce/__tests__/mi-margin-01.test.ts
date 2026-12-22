// @vitest-environment jsdom
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * MI-MARGIN-01 (CPO 2026-12-23) — 셀러에게 보이는 「예상 마진」을 수수료 차감 후 값 하나로 통일한다
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 실측(Production B226AC009 · 도착원가 ₩51,971 · 예상 수수료 10%)
 *   권장 판매가격 ₩67,000   차감 전 22.4% → 🟢 차감 후 12.4%
 *   국내 최저가에 맞춘 ₩87,120  차감 전 40.3% → 🟢 차감 후 30.3%(MI 가 이미 낸 netMarginPercent)
 *   참고가격 ₩88,000       차감 전 40.9% → 🟢 차감 후 30.9%
 *
 * 🔴 판정 계산식(CASE A~D · targetPrice · 추천가 · Identity)은 바꾸지 않는다 — 문장·표시만 바뀐다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildSellerDecision,
  buildSellingGuidance,
  buildSellingSummary,
  computePriceRecommendation,
  computeReferenceProfitability,
  marginPercentAt,
  netMarginPercentAt,
  sellerMarginAt,
} from "@commerce/pricing";
import { ProductJudgementSummary } from "../ProductJudgementSummary";
import { marketPriceBasisLine } from "../recommended-price-copy";

const LANDED = 51_971;
const FEE = 10;

const strip = (s: string) => s.split(String.fromCharCode(13)).join("");
const MI = strip(readFileSync(join(__dirname, "../../../api/price-history/_lib/market-intelligence.ts"), "utf8"));
const PANEL = strip(readFileSync(join(__dirname, "../DomesticPriceIntelligencePanel.tsx"), "utf8"));
const MPC = strip(readFileSync(join(__dirname, "../MarketPriceComparison.tsx"), "utf8"));
const WORKSPACE = strip(readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8"));

describe("1 계산식 — 수수료 차감 후 마진 owner 하나", () => {
  it("1-1 실측 세 가격의 차감 전/후", () => {
    expect(marginPercentAt(67_000, LANDED)).toBe(22.4);
    expect(netMarginPercentAt(67_000, LANDED, FEE)).toBe(12.4);
    expect(marginPercentAt(87_120, LANDED)).toBe(40.3);
    expect(netMarginPercentAt(87_120, LANDED, FEE)).toBe(30.3);
    expect(netMarginPercentAt(88_000, LANDED, FEE)).toBe(30.9);
  });

  it("1-2 추천 계산의 netMarginPercent 와 «같은 식» 이다 · 판정(CASE·추천가·Gross)은 그대로", () => {
    const r = computePriceRecommendation({
      totalCostKrw: LANDED,
      domesticLowestPriceKrw: 88_000,
      domesticAveragePriceKrw: 88_000,
      domesticBasis: "EXACT",
      minimumMarginPercent: 10,
      targetMarginPercent: 12,
      expectedFeePercent: FEE,
    });
    expect(r.marketCase).toBe("A");
    expect(r.recommendedPrice).toBe(87_120);
    expect(r.estimatedMarginPercent).toBe(40.3);
    expect(r.netMarginPercent).toBe(30.3);
    expect(r.netMarginPercent).toBe(netMarginPercentAt(87_120, LANDED, FEE));
  });

  it("1-3 sellerMarginAt — 수수료율을 알면 차감 후 · 모르면 기존 값과 그 사실", () => {
    expect(sellerMarginAt(67_000, LANDED, FEE)).toEqual({ percent: 12.4, feeDeducted: true });
    expect(sellerMarginAt(67_000, LANDED, null)).toEqual({ percent: 22.4, feeDeducted: false });
  });

  it("1-4 참고가격 기준 수익성도 차감 후 — 차감 전은 참고값으로 보존 · 목표 충족 판정은 차감 후로", () => {
    const base = {
      referencePriceKrw: 88_000,
      landedCostKrw: LANDED,
      targetMarginPercent: 12,
      sellerCount: 1,
      excludedUnverified: 0,
      excludedObservedDifference: 0,
    };
    const net = computeReferenceProfitability({ ...base, expectedFeePercent: FEE });
    expect(net.marginPercent).toBe(30.9);
    expect(net.grossMarginPercent).toBe(40.9);
    expect(net.feeDeducted).toBe(true);
    const legacy = computeReferenceProfitability(base);
    expect(legacy.marginPercent, "🔴 음성 — 수수료율이 없으면 기존 값 그대로").toBe(40.9);
    expect(legacy.feeDeducted).toBe(false);
  });
});

describe("2 MI 문장 — 기본 예상 마진은 수수료 차감 후", () => {
  const facts = {
    recommendedPriceKrw: 87_120,
    targetPriceKrw: 59_058,
    estimatedMarginPercent: 40.3,
    netMarginPercent: 30.3,
    targetMarginPercent: 12,
    landedCostKrw: LANDED,
    domesticLowestPriceKrw: 88_000,
    brandMedianPriceKrw: null,
    sellerCount: 1,
    domesticBasis: "EXACT" as const,
  };

  it("2-1 판매 요약·가이드 — 30.3% 를 «수수료 차감 후» 로 · 40.3% 는 나오지 않는다", () => {
    const opt = { registerPriceOwnedElsewhere: true };
    const s = buildSellingSummary("A", facts as never, { ...opt, marginBasisPriceKrw: 87_120 } as never);
    const g = buildSellingGuidance("A", [], facts as never, opt).join("\n");
    const text = [s.numbers, s.action, g].join(" ");
    expect(text).toContain("수수료 차감 후 예상 마진 30.3%");
    expect(text).not.toContain("40.3");
    expect(text, "🔴 B 금액 비노출 동결 유지").not.toContain("87,120");
  });

  it("2-2 🔴 음성 — 차감 후 값이 없으면 기존 문장 그대로", () => {
    const { netMarginPercent: _n, ...legacy } = facts;
    void _n;
    const g = buildSellingGuidance("A", [], legacy as never).join("\n");
    expect(g).toContain("예상 마진 40.3%");
    expect(g).not.toContain("수수료 차감 후");
  });

  it("2-3 B 의 목표 마진 격차도 차감 후 값으로 센다", () => {
    const b = { ...facts, recommendedPriceKrw: 56_000, estimatedMarginPercent: 7.2, netMarginPercent: -2.8 };
    const g = buildSellingGuidance("B", [], b as never).join("\n");
    expect(g).toContain("수수료 차감 후 예상 마진 -2.8%");
    expect(g).toContain("목표 마진보다 14.8%p 부족");
  });

  it("2-4 핵심 판단 이유 — 차감 후 값 · 🔴 판정(finalVerdict)은 마진 값과 무관하게 같다", () => {
    const base = { priceVerdict: "RECOMMENDED", marketCase: "A", estimatedMarginPercent: 40.3, marginBasisPriceKrw: 87_120, signals: [] };
    const withNet = buildSellerDecision({ ...base, netMarginPercent: 30.3 } as never);
    const legacy = buildSellerDecision(base as never);
    expect(withNet.reasons.join(" ")).toContain("국내 최저가에 맞춘 판매가 기준 수수료 차감 후 예상 마진 30.3%");
    expect(withNet.reasons.join(" ")).not.toContain("40.3");
    expect(withNet.finalVerdict).toBe(legacy.finalVerdict);
  });

  it("2-5 서버가 세 문장 자리 모두에 차감 후 값을 넘긴다 · 참고 수익성에 예상 수수료를 넘긴다", () => {
    expect(MI).toContain("netMarginPercent: recommendation.netMarginPercent,");
    expect(MI).toContain("netMarginPercent: recommendation?.netMarginPercent ?? null,");
    expect(MI).toContain("netMarginPercent: arrivalCostGated ? null : (recommendation?.netMarginPercent ?? null),");
    expect(MI).toContain("expectedFeePercent: breakdownInput.feePercent,\n      sellerCount:");
  });

  it("2-6 🔴 판정 입력은 그대로 — CASE·판매판정은 Gross/marketCase 를 쓴다(마진 문장만 바뀐다)", () => {
    expect(MI).toContain("estimatedMarginPercent: arrivalCostGated ? null : (recommendation?.estimatedMarginPercent ?? null),");
    expect(MI).toContain("marketCase: recommendation?.marketCase ?? null,");
  });
});

describe("3 화면 — 권장가·시장가·참고가 마진이 같은 정의", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("3-1 요약 카드 — ₩67,000 기준 수수료 차감 후 12.4%", () => {
    act(() =>
      root.render(
        createElement(ProductJudgementSummary, {
          verdictLabel: "판매 추천",
          decisionReason: null,
          domestic: null,
          overseas: null,
          recommendedPriceKrw: 67_000,
          landedCostKrw: LANDED,
          expectedFeePercent: FEE,
        } as never),
      ),
    );
    const line = host.querySelector('[data-testid="judgement-summary-recommended-margin"]');
    expect(line?.textContent).toContain("₩67,000 기준 수수료 차감 후 예상 마진 12.4%");
    expect(host.textContent).not.toContain("22.4");
  });

  it("3-2 🔴 음성 — 수수료율이 없으면 이름을 «수수료 차감 후» 로 붙이지 않는다", () => {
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
    const line = host.querySelector('[data-testid="judgement-summary-recommended-margin"]');
    expect(line?.textContent).toContain("기준 예상 마진 22.4%");
    expect(line?.textContent).not.toContain("수수료 차감 후");
  });

  it("3-3 시장가 근거 한 줄 — 차감 후 이름", () => {
    expect(
      marketPriceBasisLine({
        marketPriceKrw: 87_120,
        marketPriceMarginPercent: 30.3,
        marketPriceMarginFeeDeducted: true,
        recommendedPriceKrw: 67_000,
      }),
    ).toContain("국내 시장가격에 맞추면 수수료 차감 후 예상 마진 30.3% 입니다");
  });

  it("3-4 배선 — 패널이 서버 수수료율·차감 후 마진을 넘기고 영역이 그것으로 그린다", () => {
    expect(PANEL).toContain("expectedFeePercent: data?.cost?.feePercent ?? null,");
    expect(PANEL).toContain("expectedFeePercent: cost?.feePercent ?? null,");
    expect(PANEL).toContain("data?.recommendation?.netMarginPercent ?? data?.recommendation?.estimatedMarginPercent ?? null");
    expect(PANEL).toContain("marketPriceMarginFeeDeducted: data?.recommendation?.netMarginPercent != null,");
    expect(WORKSPACE).toContain("expectedFeePercent={marketComparison?.expectedFeePercent ?? null}");
    expect(WORKSPACE).toContain("marketPriceMarginFeeDeducted={marketComparison?.marketPriceMarginFeeDeducted ?? false}");
    expect(MPC).toContain("sellerMarginAt(recommendedPriceKrw, landedCostKrw, expectedFeePercent)");
    expect(MPC).toContain("referenceProfitability.feeDeducted ? NET_MARGIN_LABEL");
  });
});
