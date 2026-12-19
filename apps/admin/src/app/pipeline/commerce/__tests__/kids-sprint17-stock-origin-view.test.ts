/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_PRICE_BREAKDOWN_INPUT, FIXED_RATES_TO_KRW, resolveOverseasShipping } from "@commerce/pricing";
import { OverseasCostReviewView } from "../OverseasCostReviewView";
import { evaluateOverseasSourcing, type SourcingCostResult } from "@/app/api/price-history/_lib/overseas-sourcing-cost";
import { buildSourcingCostQuote } from "@/app/api/price-history/_lib/sourcing-cost-quote";
import { mergeStockEvidenceRecord, soldOutFromShopifyStock, stockEvidenceForScreen, stockRecordBasis, type StockEvidenceRecord } from "@/app/api/price-history/_lib/overseas-stock-probe";
import type { ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";
import { PRODUCT_TO_ORIGIN, originInput, recordedCandidates } from "@/app/api/price-history/_lib/__tests__/kids-recorded-sourcing-data";

/** 🔵 KIDS MI SPRINT 17 — 저장된 재고 근거와 이번 분석 근거를 화면이 구분한다(마운트 DOM). */
const D1 = "2026-12-18T06:00:00.000Z";
const D2 = "2026-12-19T06:00:00.000Z";
const CISSY = "https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt";
const ship = resolveOverseasShipping({ overseasInbound: true, legacyFallbackKrw: DEFAULT_PRICE_BREAKDOWN_INPUT.shippingKrw });
const quote = (amount: number, currency: string) =>
  buildSourcingCostQuote({ amount, currency, breakdownInput: DEFAULT_PRICE_BREAKDOWN_INPUT, shippingKrw: ship.amountKrw!, shippingBasis: ship.basis as never, shippingLabel: ship.label, categoryProfileId: "KIDS_FASHION", rates: FIXED_RATES_TO_KRW });
const ev = (observedAt: string, outcome: ShopifyStockEvidence["outcome"] = "OK"): ShopifyStockEvidence => ({
  source: "SHOPIFY_JS",
  requestUrl: `${CISSY}.js`,
  observedAt,
  outcome,
  httpStatus: outcome === "OK" ? 200 : null,
  productState: outcome === "OK" ? "IN_STOCK" : "UNKNOWN",
  variants: [],
  sizes: outcome === "OK" ? [{ size: "2-3y", state: "IN_STOCK", link: "MATCHED", variantId: 1 }] : [],
});

function review(rec: StockEvidenceRecord, analysisAt: string | null): SourcingCostResult {
  const cands = recordedCandidates("PRODUCT-03").map((c) => (c.url === CISSY ? { ...c, soldOut: c.soldOut ?? soldOutFromShopifyStock(stockRecordBasis(rec)) } : c));
  const r = evaluateOverseasSourcing({ origin: originInput(PRODUCT_TO_ORIGIN["PRODUCT-03"]!), candidates: cands, quote, observedAt: D2 });
  return { ...r, stockEvidence: { [CISSY]: stockEvidenceForScreen(rec, analysisAt) } };
}

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = async (s: SourcingCostResult) => {
  await act(async () => root.render(createElement(OverseasCostReviewView, { review: s })));
};
const stock = () => host.querySelector('[data-testid="cost-review-official"] [data-testid="cost-review-stock"]')!;

describe("SPRINT 17 — 재고 근거 출처 구분", () => {
  it("이번 분석에서 확인 → 「이번 분석에서 확인」 · 이후 실패 줄 없음", async () => {
    await render(review(mergeStockEvidenceRecord(null, ev(D2)), D2));
    expect(stock().getAttribute("data-origin")).toBe("THIS_ANALYSIS");
    expect(stock().querySelector('[data-testid="cost-review-stock-origin"]')!.textContent).toContain("이번 분석에서 확인");
    expect(stock().querySelector('[data-testid="cost-review-stock-later-failure"]')).toBeNull();
  });

  it("재진입(GET) → 「이전 분석에서 저장된 근거」 · 수집 시각은 저장 당시 값", async () => {
    await render(review(mergeStockEvidenceRecord(null, ev(D1)), null));
    expect(stock().getAttribute("data-origin")).toBe("SAVED");
    expect(stock().textContent).toContain("이전 분석에서 저장된 근거");
    expect(stock().textContent).toContain(`수집 당시 ${D1}`);
  });

  it("이번 시도 실패 + 이전 성공 → 판매중 근거는 유지하되 «이후 확인 실패» 를 같이 적는다", async () => {
    const rec = mergeStockEvidenceRecord(mergeStockEvidenceRecord(null, ev(D1)), ev(D2, "NETWORK_ERROR"));
    await render(review(rec, D2));
    expect(stock().getAttribute("data-state")).toBe("IN_STOCK");
    expect(stock().getAttribute("data-origin")).toBe("SAVED");
    const late = stock().querySelector('[data-testid="cost-review-stock-later-failure"]')!;
    expect(late.textContent).toContain(D2);
    expect(late.textContent).toContain("그보다 이전 값");
  });

  it("어떤 경우에도 「현재 재고」·「구매 가능」 표현 0", async () => {
    await render(review(mergeStockEvidenceRecord(mergeStockEvidenceRecord(null, ev(D1)), ev(D2, "NETWORK_ERROR")), D2));
    expect(host.textContent).not.toMatch(/현재 재고|구매 가능/);
  });
});
