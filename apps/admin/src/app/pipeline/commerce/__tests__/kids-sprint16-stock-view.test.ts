/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PRICE_BREAKDOWN_INPUT, FIXED_RATES_TO_KRW, resolveOverseasShipping } from "@commerce/pricing";
import { OverseasCostReviewView } from "../OverseasCostReviewView";
import { evaluateOverseasSourcing, type SourcingCostResult } from "@/app/api/price-history/_lib/overseas-sourcing-cost";
import { buildSourcingCostQuote } from "@/app/api/price-history/_lib/sourcing-cost-quote";
import { soldOutFromShopifyStock } from "@/app/api/price-history/_lib/overseas-stock-probe";
import type { ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";
import { PRODUCT_TO_ORIGIN, originInput, recordedCandidates } from "@/app/api/price-history/_lib/__tests__/kids-recorded-sourcing-data";

/**
 * 🔵 KIDS MI SPRINT 16 — 해외 판매처 원가 검토 화면의 재고 근거(마운트 DOM).
 * 입력: 기록된 S1(PRODUCT-03) 후보 + cissywears 재고 근거(판매중 · 사이즈 2개 연결 · 1개 미연결).
 */
const AT = "2026-12-19T00:00:00.000Z";
const CISSY = "https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt";
const ship = resolveOverseasShipping({ overseasInbound: true, legacyFallbackKrw: DEFAULT_PRICE_BREAKDOWN_INPUT.shippingKrw });
const quote = (amount: number, currency: string) =>
  buildSourcingCostQuote({ amount, currency, breakdownInput: DEFAULT_PRICE_BREAKDOWN_INPUT, shippingKrw: ship.amountKrw!, shippingBasis: ship.basis as never, shippingLabel: ship.label, categoryProfileId: "KIDS_FASHION", rates: FIXED_RATES_TO_KRW });

const evidence = (productState: ShopifyStockEvidence["productState"], outcome: ShopifyStockEvidence["outcome"] = "OK"): ShopifyStockEvidence => ({
  source: "SHOPIFY_JS",
  requestUrl: `${CISSY}.js`,
  observedAt: AT,
  outcome,
  httpStatus: outcome === "OK" ? 200 : 429,
  productState,
  variants: [],
  sizes:
    outcome === "OK"
      ? [
          { size: "2-3y", state: "IN_STOCK", link: "MATCHED", variantId: 1 },
          { size: "4-5y", state: "OUT_OF_STOCK", link: "MATCHED", variantId: 2 },
          { size: "6-7y", state: "UNKNOWN", link: "NO_MATCH", variantId: null },
        ]
      : [],
});

function review(ev: ShopifyStockEvidence): SourcingCostResult {
  const cands = recordedCandidates("PRODUCT-03").map((c) => (c.url === CISSY ? { ...c, soldOut: c.soldOut ?? soldOutFromShopifyStock(ev) } : c));
  const r = evaluateOverseasSourcing({ origin: originInput(PRODUCT_TO_ORIGIN["PRODUCT-03"]!), candidates: cands, quote, observedAt: AT });
  return { ...r, stockEvidence: { [CISSY]: { ...ev, origin: "THIS_ANALYSIS", laterFailedAttempt: null } } };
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
const stockOf = (list: string) => host.querySelector(`[data-testid="${list}"] [data-testid="cost-review-stock"]`);

describe("SPRINT 16 — 재고 근거 표시", () => {
  it("판매중 확인 → 공식 후보 칸에 서고 · 사이즈별 상태 · 수집 시각 · 출처가 같이 보인다", async () => {
    await render(review(evidence("IN_STOCK")));
    const s = stockOf("cost-review-official")!;
    expect(s.getAttribute("data-state")).toBe("IN_STOCK");
    expect(s.textContent).toContain("판매중 확인");
    expect(s.textContent).toContain(`수집 당시 ${AT}`);
    expect(s.textContent).toContain("출처 Shopify 상품 옵션 정보");
    const sizes = [...s.querySelectorAll('[data-testid="cost-review-stock-size"]')].map((n) => [n.getAttribute("data-state"), n.getAttribute("data-link")]);
    expect(sizes).toEqual([["IN_STOCK", "MATCHED"], ["OUT_OF_STOCK", "MATCHED"], ["UNKNOWN", "NO_MATCH"]]);
    expect(s.textContent).toContain("4-5y 품절 확인");
    expect(s.textContent).toContain("6-7y 재고 미확인(옵션 연결 안 됨)");
  });

  it("품절 확인 → 공식·참고에 없고 제외 줄(품절)에 근거가 붙는다", async () => {
    await render(review(evidence("OUT_OF_STOCK")));
    expect(stockOf("cost-review-official")).toBeNull();
    expect(stockOf("cost-review-reference")).toBeNull();
    const row = [...host.querySelectorAll('[data-testid="cost-review-excluded-row"]')].find((n) => n.textContent?.includes("cissywears"))!;
    expect(row.getAttribute("data-reason")).toBe("SOLD_OUT");
    expect(row.querySelector('[data-testid="cost-review-stock-state"]')!.textContent).toBe("품절 확인");
  });

  it("확인 실패(429) → 재고 미확인 · 참고 후보 그대로 · 실패 사유 표시", async () => {
    await render(review(evidence("UNKNOWN", "RATE_LIMITED")));
    expect(stockOf("cost-review-official")).toBeNull();
    const s = stockOf("cost-review-reference")!;
    expect(s.getAttribute("data-state")).toBe("UNKNOWN");
    expect(s.textContent).toContain("재고 미확인");
    expect(s.textContent).toContain("재시도하지 않음");
  });

  it("「현재 재고」·「구매 가능」 이라고 쓰지 않는다", async () => {
    for (const st of ["IN_STOCK", "OUT_OF_STOCK"] as const) {
      await render(review(evidence(st)));
      const text = host.textContent ?? "";
      expect(text).not.toMatch(/현재 재고|구매 가능/);
    }
  });
});

describe("SPRINT 16 — 패널은 이번 분석(POST)의 결과를 우선한다", () => {
  const P = readFileSync(join(__dirname, "../DomesticPriceIntelligencePanel.tsx"), "utf8");
  it("두 소비처(자동 1회차 · 다시 분석)가 같은 칸을 세우고 화면 값은 POST → GET 순", () => {
    expect(P.match(/setPostSourcingCost\(\((?:j|json) as \{ sourcingCost\?: SourcingCostResult \| null \}\)\.sourcingCost \?\? null\);/g)).toHaveLength(2);
    expect(P).toContain("const sourcingCostForScreen = postSourcingCost ?? data?.sourcingCost ?? null;");
  });
});
