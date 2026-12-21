import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";
import { computeProfitabilityNumbers } from "../profitability";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WEEK-CLOSE R2/R3(CPO 2026-12-21) — 환율이 확인되지 않은 원가로 수익성을 만들지 않는다.
 * ════════════════════════════════════════════════════════════════════════════
 * R2  환율표(실시간·고정표)에 없는 통화 → 착지원가·권장가·예상이익 null + 화면 「환율 미확정」
 * R3  추정 환율 원가(isRateEstimate) → 참고가격 기준 마진에 들어가지 않는다
 * 🔴 대조군 — 환율을 아는 통화(EUR·KRW)는 숫자가 그대로 나온다.
 */

const BREAKDOWN = { shippingKrw: 12000, feePercent: 10, marginPercent: 20 };
const src = (currency: string, amount = 75) => ({
  originalAmount: amount,
  originalCurrency: currency,
  breakdownInput: BREAKDOWN,
  priceResolved: true,
  priceOverrideKrw: null,
});

describe("R2 — computeProfitabilityNumbers", () => {
  it("환율표에 없는 통화(XYZ)는 수익성을 만들지 않는다", () => {
    expect(computeProfitabilityNumbers(src("XYZ", 499), { EUR: 1480 }, 10)).toBeNull();
  });
  it("실시간 환율에만 있는 통화는 계산한다(실시간 표가 근거)", () => {
    const r = computeProfitabilityNumbers(src("XYZ", 10), { XYZ: 100 }, 10);
    expect(r).not.toBeNull();
    expect(r!.landedCostKrw).toBe(10 * 100 + 12000);
  });
  it("대조군 — EUR(실시간) 은 그대로 계산된다", () => {
    const r = computeProfitabilityNumbers(src("EUR"), { EUR: 1480 }, 10);
    expect(r!.landedCostKrw).toBe(75 * 1480 + 12000);
  });
  it("대조군 — KRW 는 환산 없이 계산된다", () => {
    const r = computeProfitabilityNumbers(src("KRW", 50000), undefined, 10);
    expect(r!.landedCostKrw).toBe(50000 + 12000);
  });
  it("🔴 원화 1:1 금액(₩499 + 배송비)이 착지원가로 나오지 않는다", () => {
    const r = computeProfitabilityNumbers(src("XYZ", 499), undefined, 10);
    expect(r?.landedCostKrw).not.toBe(499 + 12000);
  });
});

const field = <T,>(value: T) => ({ value, source: "ORIGINAL" as const, confidence: 0.9 });
function product(currency: string, amount: number): CanonicalProduct {
  return {
    sourceUrl: "https://example.com/products/x",
    title: field("Test Dress"),
    brand: field("Brand"),
    price: { value: { amount, currency }, source: "ORIGINAL", confidence: 0.9 },
    priceValidity: "VALID",
    priceBreakdown: BREAKDOWN,
    images: [],
    optionGroups: [],
    breadcrumbPath: [],
  } as unknown as CanonicalProduct;
}

let container: HTMLDivElement;
beforeEach(() => {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/pipeline" });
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

async function mount(currency: string, amount: number) {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { act } = await import("react");
  const { PriceCalculationDetail } = await import("../PriceCalculationDetail");
  const root = createRoot(container);
  await act(async () => {
    root.render(
      React.createElement(PriceCalculationDetail, {
        product: product(currency, amount),
        onUpdatePriceBreakdown: () => {},
        exchangeRates: { rates: { EUR: 1480 }, fetchedAt: "2026-12-21T00:00:00.000Z", rateDate: "2026-12-20", source: "frankfurter" as const },
        exchangeRatesLoading: false,
        onRefreshExchangeRates: () => {},
        priceRoundingUnit: 10,
      }),
    );
  });
  return { root, act };
}
const text = () => container.textContent ?? "";

describe("R2 — 상세 화면(마운트 DOM)", () => {
  it("환율 없는 통화 → 「환율 미확정」을 말하고 원화 숫자를 그리지 않는다", async () => {
    const { root, act } = await mount("XYZ", 499);
    expect(container.querySelector('[data-testid="fx-rate-unavailable"]')).not.toBeNull();
    expect(text()).toContain("환율 미확정");
    expect(text()).toContain("XYZ");
    // 🔴 배송비 문장으로 원인을 거짓 설명하지 않는다
    expect(text()).not.toContain("배송비가 없는 상품이면 0을 입력");
    // 🔴 1:1 환산 금액이 원화로 나오지 않는다
    expect(text()).not.toContain("₩12,499");
    expect(text()).not.toContain("₩499");
    await act(async () => root.unmount());
  });
  it("대조군 — EUR 는 착지원가 숫자를 그린다", async () => {
    const { root, act } = await mount("EUR", 75);
    expect(container.querySelector('[data-testid="fx-rate-unavailable"]')).toBeNull();
    expect(text()).toContain((75 * 1480 + 12000).toLocaleString("ko-KR"));
    await act(async () => root.unmount());
  });
});

describe("R3 — 참고가격 기준 마진은 추정 환율 원가를 쓰지 않는다(운영 배선)", () => {
  const code = readFileSync(join(__dirname, "../../../api/price-history/_lib/market-intelligence.ts"), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  it("computeReferenceProfitability 의 원가 인자가 isRateEstimate 를 본다", () => {
    const i = code.indexOf("referenceProfitability: computeReferenceProfitability(");
    expect(i).toBeGreaterThan(0);
    const call = code.slice(i, code.indexOf("})", i));
    /**
     * 🔴 병합 순서와 무관하게 «같은 의미» 를 본다 — 원가 인자 한 줄(landedCostKrw)이 추정 환율 원가를
     *    배제하는가. #36(도착원가)이 같은 줄 앞에 자기 게이트를 붙여도 이 의미는 그대로여야 한다.
     */
    const landed = call.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("landedCostKrw:"));
    expect(landed).toHaveLength(1);
    expect(landed[0]).toContain("cost && !cost.isRateEstimate ? cost.landedCostKrw : null");
  });
  it("추천가 게이트(isRateEstimate)는 그대로 살아 있다", () => {
    expect(code).toContain("if (!cost.isRateEstimate)");
  });
});
