/** @vitest-environment jsdom */
/**
 * TRUST-01E — 국내 시장가 · 해외 원가 · 해외 판매처 가격을 «서로 다른 상태» 로 말한다.
 *
 * 확인하는 것
 * - A. 순수 owner(`derivePriceAxes`) — 실데이터 사례를 본뜬 고정 입력
 * - B. 화면(마운트 DOM) — 네 줄이 서고, 금액을 쓰지 않고, 권장가 옆 문장이 «비어 있는 쪽» 을 말한다
 * - C. 배선 — 패널이 서버 칸을 고르고, 워크스페이스가 그대로 넘긴다
 */
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { RECOMMENDED_PRICE_UNVERIFIED_NOTE } from "../recommended-price-copy";
import {
  COST_AXIS_COPY,
  DOMESTIC_MARKET_AXIS_COPY,
  OVERSEAS_SELLER_AXIS_COPY,
  PROFITABILITY_AXIS_COPY,
  RECOMMENDED_PRICE_BOTH_UNCONFIRMED_NOTE,
  RECOMMENDED_PRICE_COST_UNCONFIRMED_NOTE,
  derivePriceAxes,
  recommendedPriceNoteKind,
  type PriceAxisInput,
  type PriceAxisStatus,
} from "../price-axis-status";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";

const BASE: PriceAxisInput = {
  costPriceKrw: null,
  costUnresolvedReason: null,
  domesticBasis: "NONE",
  domesticReference: null,
  referenceMarginAvailable: false,
  sourceIneligibleExcludedCount: 0,
  sellerGlobalMarkets: null,
  overseasReference: null,
};
const axes = (over: Partial<PriceAxisInput>) => derivePriceAxes({ ...BASE, ...over });

describe("A. 순수 owner — 사례별 상태", () => {
  it("A-1 Bobo Choses 사례 — GLOBAL 판매처의 KRW 가격이 제외되면 국내 시장가는 «자격 미달로 없음», 해외 판매처 가격은 확인", () => {
    const a = axes({
      costPriceKrw: 75_000,
      domesticBasis: "NONE",
      sourceIneligibleExcludedCount: 4,
      /** 원상품 판매처의 en-kr 시장 관측(KRW) — 국내 시장가가 아니다 */
      sellerGlobalMarkets: [{ priceAmount: 258_000 }],
    });
    expect(a).toEqual<PriceAxisStatus>({
      cost: "CONFIRMED",
      domesticMarket: "SOURCE_INELIGIBLE",
      overseasSeller: "CONFIRMED",
      profitability: "HOLD_MARKET",
    });
  });

  it("A-2 포레포레 사례 — 국내 동일상품 가격(EXACT)과 원가가 모두 있으면 수익성 판단 가능", () => {
    const a = axes({ costPriceKrw: 75_000, domesticBasis: "EXACT" });
    expect(a.domesticMarket).toBe("AVAILABLE");
    expect(a.profitability).toBe("JUDGEABLE");
  });

  it("A-3 원가 미검증 + 국내 시장가 있음 — 국내 시장가를 «없음» 으로 말하지 않는다", () => {
    const a = axes({ costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED", domesticBasis: "EXACT" });
    expect(a.cost).toBe("SOURCE_PRICE_NOT_VERIFIED");
    expect(a.domesticMarket).toBe("AVAILABLE");
    expect(a.profitability).toBe("HOLD_COST");
  });

  it("A-4 원가 확인 + 국내 시장가 없음 — 원가를 «미확인» 으로 말하지 않는다", () => {
    const a = axes({ costPriceKrw: 75_000 });
    expect(a.cost).toBe("CONFIRMED");
    expect(a.domesticMarket).toBe("UNAVAILABLE");
    expect(a.profitability).toBe("HOLD_MARKET");
  });

  it("A-5 둘 다 없음 — 보류 사유가 «둘 다» 다", () => {
    expect(axes({}).profitability).toBe("HOLD_BOTH");
  });

  it("A-6 참고가격만 있음 — 마진 근거(SAME 확정분)가 없으면 시장 근거로 치지 않는다", () => {
    const ref = { byCurrency: { KRW: { count: 2 } } };
    expect(axes({ costPriceKrw: 75_000, domesticReference: ref })).toMatchObject({
      domesticMarket: "REFERENCE_ONLY",
      profitability: "HOLD_MARKET",
    });
    expect(axes({ costPriceKrw: 75_000, domesticReference: ref, referenceMarginAvailable: true }).profitability).toBe(
      "JUDGEABLE",
    );
  });

  it("A-7 해외 판매처 가격은 KRW 로 표시돼도 국내 시장가를 세우지 않는다", () => {
    const a = axes({
      costPriceKrw: 75_000,
      sellerGlobalMarkets: [{ priceAmount: 258_000 }],
      overseasReference: { byCurrency: { KRW: { count: 3 }, GBP: { count: 1 } } },
    });
    expect(a.overseasSeller).toBe("CONFIRMED");
    expect(a.domesticMarket).toBe("UNAVAILABLE");
    expect(a.profitability).toBe("HOLD_MARKET");
  });

  it("A-8 국내 참고가격 집계에 KRW 가 없으면 참고가격으로 치지 않는다(외화 혼입 금지)", () => {
    expect(axes({ domesticReference: { byCurrency: { USD: { count: 2 } } } }).domesticMarket).toBe("UNAVAILABLE");
  });

  it("A-9 0원·null 은 값이 아니다 — 원가 0, 가격 null 관측", () => {
    const a = axes({ costPriceKrw: 0, sellerGlobalMarkets: [{ priceAmount: null }] });
    expect(a.cost).toBe("UNCONFIRMED");
    expect(a.overseasSeller).toBe("UNCONFIRMED");
  });

  it("A-10 제외 건수가 있어도 국내 시장가가 섰으면 «있음» 이 이긴다", () => {
    expect(axes({ domesticBasis: "COMPARISON", sourceIneligibleExcludedCount: 3 }).domesticMarket).toBe("AVAILABLE");
  });

  it("A-11 문구는 금액을 만들지 않는다(숫자 0)", () => {
    const all = [
      ...Object.values(COST_AXIS_COPY),
      ...Object.values(DOMESTIC_MARKET_AXIS_COPY),
      ...Object.values(OVERSEAS_SELLER_AXIS_COPY),
      ...Object.values(PROFITABILITY_AXIS_COPY),
      RECOMMENDED_PRICE_COST_UNCONFIRMED_NOTE,
      RECOMMENDED_PRICE_BOTH_UNCONFIRMED_NOTE,
    ];
    for (const s of all) {
      expect(s).not.toMatch(/\d/);
      for (const banned of ["시장 평균", "적정가", "권장 원가", "차액", "최저가"]) expect(s).not.toContain(banned);
    }
  });
});

const ROW = {
  domain: "sc.com",
  discoveredUrl: "https://sc.com/1",
  title: "T",
  imageUrl: null,
  soldOut: false,
  matchTruth: "EXACT_IDENTIFIER",
  crossSellerVerdict: "SAME",
  priceStatus: "VERIFIED_CURRENT",
  confidence: 0.9,
  matchReasons: [],
  crossSellerBlockers: [],
  crossSellerConflicts: [],
  market: "OVERSEAS",
  priceAmount: 37,
  priceCurrency: "GBP",
} as unknown as GeminiTransientRow;

function mount(extra: Record<string, unknown>) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act(() => {
    createRoot(host).render(
      createElement(MarketPriceComparison, { rows: [ROW], recommendedPriceKrw: 101_000, ...extra } as never),
    );
  });
  return host;
}
const q = (h: HTMLElement, id: string) => h.querySelector(`[data-testid="${id}"]`);

describe("B. 화면 — 네 줄 · 금액 0 · 권장가 옆 문장", () => {
  const bobo = axes({ costPriceKrw: 75_000, sourceIneligibleExcludedCount: 4, sellerGlobalMarkets: [{ priceAmount: 258_000 }] });

  it("B-1 축이 있으면 네 줄이 서고 각 줄이 상태를 들고 있다", () => {
    const h = mount({ priceAxes: bobo });
    expect(q(h, "market-price-axes")).not.toBeNull();
    expect(q(h, "market-price-axis-cost")?.getAttribute("data-status")).toBe("CONFIRMED");
    expect(q(h, "market-price-axis-domestic")?.getAttribute("data-status")).toBe("SOURCE_INELIGIBLE");
    expect(q(h, "market-price-axis-overseas")?.getAttribute("data-status")).toBe("CONFIRMED");
    expect(q(h, "market-price-axis-profitability")?.getAttribute("data-status")).toBe("HOLD_MARKET");
    expect(q(h, "market-price-axis-domestic")?.textContent).toContain(DOMESTIC_MARKET_AXIS_COPY.SOURCE_INELIGIBLE);
    expect(q(h, "market-price-axis-overseas")?.textContent).toContain("국내 시장가로 쓰지 않음");
  });

  it("B-2 축 블록에는 금액이 한 글자도 없다(가격 owner 를 둘로 만들지 않는다)", () => {
    const h = mount({ priceAxes: bobo });
    const text = q(h, "market-price-axes")?.textContent ?? "";
    expect(text).not.toMatch(/\d|₩|KRW|원\b/);
  });

  it("B-3 축이 없으면(구 호출부·응답 전) 블록을 세우지 않는다", () => {
    const h = mount({});
    expect(q(h, "market-price-axes")).toBeNull();
  });

  it("B-4 원가만 비었으면 «원가» 를 말하고 «시장 가격 근거가 없어» 를 말하지 않는다", () => {
    const h = mount({
      priceAxes: axes({ costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED", domesticBasis: "EXACT" }),
      referenceProfitability: null,
    });
    const note = q(h, "market-recommended-price-unverified");
    expect(note?.getAttribute("data-reason")).toBe("cost");
    expect(note?.textContent).toBe(RECOMMENDED_PRICE_COST_UNCONFIRMED_NOTE);
    expect(note?.textContent).not.toContain("시장 가격 근거가 없어");
  });

  it("B-5 시장 근거만 비었으면 기존 문장 그대로", () => {
    const h = mount({ priceAxes: axes({ costPriceKrw: 75_000 }), referenceProfitability: null });
    expect(q(h, "market-recommended-price-unverified")?.textContent).toBe(RECOMMENDED_PRICE_UNVERIFIED_NOTE);
  });

  it("B-6 둘 다 비었으면 둘 다 말한다", () => {
    const h = mount({ priceAxes: axes({}), referenceProfitability: null });
    expect(q(h, "market-recommended-price-unverified")?.textContent).toBe(RECOMMENDED_PRICE_BOTH_UNCONFIRMED_NOTE);
  });

  it("B-7 원가와 국내 시장가가 모두 있으면 「시장 가격 근거가 없어」를 말하지 않는다(GET 의 참고마진 null 이어도)", () => {
    const h = mount({ priceAxes: axes({ costPriceKrw: 75_000, domesticBasis: "EXACT" }), referenceProfitability: null });
    expect(q(h, "market-recommended-price-unverified")).toBeNull();
    /** 권장가 자체는 그대로 보인다 — 숨기는 방향으로 해결하지 않았다 */
    expect(q(h, "market-recommended-price-amount")?.textContent ?? "").toContain("101,000");
  });

  it("B-8 축이 없을 때는 기존 조건(참고마진 null → 시장 문장) 그대로", () => {
    const h = mount({ referenceProfitability: null });
    expect(q(h, "market-recommended-price-unverified")?.textContent).toBe(RECOMMENDED_PRICE_UNVERIFIED_NOTE);
  });

  it("B-9 recommendedPriceNoteKind 는 수익성 상태와 1:1", () => {
    const k = (p: PriceAxisStatus["profitability"]) =>
      recommendedPriceNoteKind({ cost: "CONFIRMED", domesticMarket: "AVAILABLE", overseasSeller: "UNCONFIRMED", profitability: p });
    expect([k("JUDGEABLE"), k("HOLD_COST"), k("HOLD_MARKET"), k("HOLD_BOTH")]).toEqual([null, "cost", "market", "both"]);
  });
});

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (p: string) => strip(readFileSync(join(__dirname, p), "utf8"));

describe("C. 배선 — 패널이 서버 칸을 고르고 워크스페이스가 넘긴다", () => {
  const panel = read("../DomesticPriceIntelligencePanel.tsx");
  const workspace = read("../../CommerceWorkspace.tsx");

  it("C-1 패널이 derivePriceAxes 로 축을 만들고, 국내 근거는 domesticMarketSplit.basis 와 TRUST-01D 제외 건수다", () => {
    expect(panel).toContain("priceAxes: data");
    expect(panel).toContain("derivePriceAxes({");
    expect(panel).toContain("domesticBasis: data.domesticMarketSplit?.basis ?? null");
    expect(panel).toContain("data.domesticLinkAggregation?.excludedBySourceEligibility ?? 0");
    expect(panel).toContain("data.geminiPricedCount?.domesticAggregationExcludedBySourceEligibility ?? 0");
  });

  it("C-2 축 입력이 memo deps 에 있다(빠지면 응답이 와도 갱신되지 않는다)", () => {
    for (const dep of [
      "data?.currentPrice?.costUnresolvedReason,",
      "data?.domesticMarketSplit?.basis,",
      "data?.domesticLinkAggregation?.excludedBySourceEligibility,",
      "data?.sellerGlobalMarkets,",
    ]) {
      expect(panel).toContain(dep);
    }
  });

  it("C-3 워크스페이스가 패널 값을 그대로 넘긴다", () => {
    expect(workspace).toContain("priceAxes={marketComparison?.priceAxes ?? null}");
  });
});
