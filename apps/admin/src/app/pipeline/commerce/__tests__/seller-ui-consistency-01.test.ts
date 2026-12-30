import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";
import {
  hasDomesticMarketData,
  PRICE_FROM_UNVERIFIED_COST_NOTE,
  resolveWorkflow,
  type MarketSignal,
  type PrepareSignal,
  type WorkflowInput,
} from "../workflow";

/**
 * 🔵 SELLER-UI-CONSISTENCY-01 — 첫 화면과 근거·등록 준비가 «서로 다른 말» 을 하던 세 자리(Production 실측 2026-12-31).
 *
 * ① JOB-261222-001  「🇰🇷 국내 동일상품 확정 3건」 ↔ ② 시장 판단 「국내 시장 검색 ⚪ 검색 데이터 없음」
 * ② JOB-261220-017  첫 화면 「추천 판매가 ₩312,000」 ↔ 판매가격 확정 「원본 상품 가격을 확인할 수 없어」
 * ③ JOB-261228-044  시장 판단 「원가 정보 필요(원본 품절)」 ↔ 등록 준비 「판매가격 ₩264,000 ✓」(설명 없음)
 *
 * 🔴 판정 · 가격 집계 · 등록가(`listingPrice`) · MI 계산 **변경 0** — 말과 표시 조건만 고친다.
 */

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (rel: string) => strip(readFileSync(path.join(__dirname, "..", rel), "utf8"));

const MARKET: MarketSignal = {
  notStarted: false,
  priceProbeDone: true,
  domesticProbeDone: true,
  domesticDataFound: false,
  demandProbeDone: true,
  demandDataFound: false,
  profitabilityDone: true,
  profitabilityFound: false,
  verdictKnown: true,
  verdictLabel: "국내 판매 사례 확인 필요",
  loadFailed: false,
};
const PREPARED: PrepareSignal = {
  productInfoOk: true,
  productInfoMissing: null,
  optionGroupCount: 1,
  imageCount: 4,
  detailReady: true,
  priceResolved: true,
  priceKrw: 264000,
  requiredFieldBlockingCount: 0,
};
function wf(prepare: Partial<PrepareSignal>, market: Partial<MarketSignal> = {}): WorkflowInput {
  return {
    collection: { running: false, percent: 100, productReady: true, imageCount: 4, failedImageCount: 0 },
    market: { ...MARKET, ...market },
    prepare: { ...PREPARED, ...prepare },
    register: { channels: [{ id: "coupang", label: "쿠팡", availability: "AVAILABLE", registered: false }] },
  } as WorkflowInput;
}
const sub = (input: WorkflowInput, key: string) =>
  resolveWorkflow(input).steps.flatMap((s) => s.subSteps).find((s) => s.key === key)!;

describe("① 국내 시장 검색 칩 — 화면이 그리는 국내 후보 행도 «데이터» 다", () => {
  it("P-1 시장 KR 후보 행이 있으면 링크·tier 가 비어도 true", () => {
    expect(hasDomesticMarketData({ competitionTier: "NONE", linkCount: 0, rows: [{ market: "OVERSEAS" }, { market: "KR" }] })).toBe(true);
  });
  it("P-2 기존 두 근거(tier · 저장 링크)는 그대로 true", () => {
    expect(hasDomesticMarketData({ competitionTier: "EXACT", linkCount: 0, rows: null })).toBe(true);
    expect(hasDomesticMarketData({ competitionTier: undefined, linkCount: 2, rows: [] })).toBe(true);
  });
  it("N-1 해외·시장 미확정 행만 있으면 false(국내가 «있다» 로 부풀리지 않는다)", () => {
    expect(hasDomesticMarketData({ competitionTier: "NONE", linkCount: 0, rows: [{ market: "OVERSEAS" }, { market: null }, {}] })).toBe(false);
    expect(hasDomesticMarketData({ competitionTier: null, linkCount: 0, rows: undefined })).toBe(false);
  });
  it("W-1 배선 — 패널의 칩이 그 owner 를 화면 후보 행과 함께 부른다(주석 제외)", () => {
    const panel = read("DomesticPriceIntelligencePanel.tsx");
    expect(panel).toContain("const hasDomestic = hasDomesticMarketData({");
    expect(panel).toContain("rows: marketComparisonInput.rows,");
    expect(panel).not.toContain('const hasDomestic = (data?.domesticCompetition?.tier ?? "NONE") !== "NONE" || candidates.length > 0;');
  });
});

describe("② 권장가가 있으면 「원본 가격을 확인할 수 없어」가 아니다", () => {
  it("P-3 등록 준비 — 권장가가 있으면 할 일(적용·직접 입력)을 말한다", () => {
    const s = sub(wf({ priceResolved: false, priceKrw: null, recommendedPriceKrw: 312000 }), "price");
    expect(s.status).toBe("ATTENTION");
    expect(s.message).toBe("권장 판매가격 ₩312,000을 적용하거나 판매가격을 직접 정해 주세요");
  });
  it("N-2 권장가도 없으면 기존 문구 그대로", () => {
    const s = sub(wf({ priceResolved: false, priceKrw: null, recommendedPriceKrw: null }), "price");
    expect(s.message).toBe("원본 가격을 확인할 수 없어 판매가격을 정하지 못했습니다");
  });
});

describe("③ 원가 미확정인데 스냅샷 가격으로 계산된 등록가는 «검증된 값» 으로 읽히지 않는다", () => {
  it("P-4 표시만 붙는다 — 상태(✓)와 금액은 그대로(등록 준비 허용 · 원칙 5)", () => {
    const s = sub(wf({ priceFromUnverifiedCost: true }), "price");
    expect(s.status).toBe("DONE");
    expect(s.message).toBe(`₩264,000 · 모든 채널 동일 · ${PRICE_FROM_UNVERIFIED_COST_NOTE}`);
  });
  it("N-3 원가가 확정됐거나 셀러가 정한 값이면 붙지 않는다", () => {
    expect(sub(wf({ priceFromUnverifiedCost: false }), "price").message).toBe("₩264,000 · 모든 채널 동일");
    expect(sub(wf({}), "price").message).toBe("₩264,000 · 모든 채널 동일");
  });
  it("W-2 배선 — 원가 미확정 + 셀러 값 없음일 때만 · 등록가(listingPrice) 입력은 그대로(MI-CODE-02 보존)", () => {
    const ws = read("../CommerceWorkspace.tsx");
    expect(ws).toContain('priceFromUnverifiedCost: displayCostBasis.kind === "UNRESOLVED" && product.priceOverrideKrw == null,');
    expect(ws).toContain('priceResolved: listingPrice.source !== "UNRESOLVED",');
    const lp = ws.slice(ws.indexOf("const listingPrice = useMemo("), ws.indexOf("const listingPrice = useMemo(") + 600);
    expect(lp).toContain("priceValidity: product.priceValidity,");
    expect(lp).toContain("originalAmount: product.price.value.amount,");
    expect(lp).not.toContain("displayCostBasis");
  });
});

describe("② PriceEditor — 마운트 DOM", () => {
  let dom: JSDOM;
  let container: HTMLDivElement;
  beforeEach(() => {
    dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/pipeline" });
    const w = dom.window as unknown as Window & typeof globalThis;
    Object.defineProperty(globalThis, "navigator", { value: w.navigator, configurable: true, writable: true });
    Object.assign(globalThis, {
      window: w,
      document: w.document,
      HTMLElement: w.HTMLElement,
      Element: w.Element,
      Node: w.Node,
      Event: w.Event,
      getComputedStyle: w.getComputedStyle.bind(w),
      requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number,
      cancelAnimationFrame: (id: number) => clearTimeout(id),
      IS_REACT_ACT_ENVIRONMENT: true,
    });
    container = w.document.getElementById("root") as HTMLDivElement;
  });
  afterEach(() => {
    container.innerHTML = "";
  });

  /** Jasmina 모양 — 스냅샷 원본가 0 · MISSING · 셀러 값 없음. */
  const missingProduct = () =>
    ({
      sourceUrl: "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel",
      title: { value: "Jasmina Coat", source: "ORIGINAL", confidence: 0.9 },
      brand: { value: "Louise Misha", source: "ORIGINAL", confidence: 0.9 },
      price: { value: { amount: 0, currency: "" }, source: "ORIGINAL", confidence: 0.9 },
      priceValidity: "MISSING",
      priceBreakdown: { shippingKrw: 12000, feePercent: 10, marginPercent: 12 },
      images: [],
      optionGroups: [],
      breadcrumbPath: [],
    }) as unknown as CanonicalProduct;

  async function render(recommendedPriceKrw: number | null) {
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const { PriceEditor } = await import("../PriceEditor");
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(PriceEditor, { product: missingProduct(), recommendedPriceKrw, onUpdateSalePriceKrw: () => {} }));
    });
    return { text: container.textContent ?? "", unmount: () => act(async () => root.unmount()) };
  }

  it("P-5 스냅샷가 MISSING 이어도 권장가가 있으면 편집 화면 — 자동 적용이 아니라고 말한다", async () => {
    const m = await render(312000);
    expect(m.text).not.toContain("원본 상품 가격을 확인할 수 없어");
    expect(m.text).toContain("₩312,000");
    expect(m.text).toContain("[최종 판매가격에 적용]을 눌러야 실제 등록가가 됩니다");
    await m.unmount();
  });
  it("N-4 권장가가 없으면 기존 경고 그대로", async () => {
    const m = await render(null);
    expect(m.text).toContain("원본 상품 가격을 확인할 수 없어 판매가격을 확정할 수 없습니다");
    expect(m.text).not.toMatch(/₩\d/);
    await m.unmount();
  });
});
