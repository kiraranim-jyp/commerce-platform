// @vitest-environment jsdom
/**
 * MI-UI-CONSISTENCY-02 — 첫 화면이 「해외에서 얼마에 · 실제 구매 가능한가」를 답하고,
 * 국내 동일상품 후보를 «찾았지만 쓰지 않은» 경우를 「찾지 못했다」로 말하지 않는다.
 * 판정·원가·집계 계산 변경 0. 네트워크 0.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NO_DOMESTIC_SAME_FOUND_REASON, domesticSameExcludedReason } from "@commerce/pricing";
import { purchaseLine, ORIGIN_STOCK_TEXT, type PurchaseFacts } from "../judgement-summary";
import { COST_UNRESOLVED_TEXT } from "../cost-basis";
import { ProductJudgementSummary } from "../ProductJudgementSummary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (rel: string) => strip(readFileSync(path.resolve(__dirname, rel), "utf8"));

/** Production 실측(JOB-261114-005 · 2026-12-31) 모양. */
const MEASURED: PurchaseFacts = {
  amount: 22.2,
  currency: "GBP",
  costKrw: 37776,
  landedKrw: 49776,
  unresolvedReason: null,
  originStock: "AVAILABLE",
};

describe("P — purchaseLine(첫 화면 구매 줄)", () => {
  it("P-1 실측 원가 · 도착원가 · 원본 재고를 서버 값 그대로 말한다", () => {
    expect(purchaseLine(MEASURED)).toBe("해외 구매원가 GBP 22.2 (₩37,776) · 도착원가 ₩49,776 · 원본 재고 판매중 확인");
  });
  it("P-2 원본 재고 미확인이면 그렇게 말한다(판매중으로 읽히지 않는다)", () => {
    expect(purchaseLine({ ...MEASURED, originStock: "UNCONFIRMED" })).toContain(ORIGIN_STOCK_TEXT.UNCONFIRMED);
    expect(purchaseLine({ ...MEASURED, originStock: "UNCONFIRMED" })).not.toContain("판매중");
  });
  it("N-1 원본 품절이면 금액을 만들지 않고 미확정 사유만 말한다", () => {
    const line = purchaseLine({ ...MEASURED, amount: null, currency: null, costKrw: null, landedKrw: null, unresolvedReason: "SOURCE_SOLD_OUT", originStock: "SOLD_OUT" })!;
    expect(line).toBe(`해외 구매원가 미확정 — ${COST_UNRESOLVED_TEXT.SOURCE_SOLD_OUT}`);
    expect(line).not.toMatch(/₩|\d{1,3},\d{3}/);
  });
  it("N-2 원가 확인 30일 초과 — 과거 가격을 현재 원가처럼 쓰지 않는다", () => {
    const line = purchaseLine({ amount: 140, currency: "EUR", costKrw: 198716, landedKrw: null, unresolvedReason: "SOURCE_PRICE_STALE", originStock: "UNCONFIRMED" })!;
    expect(line).toContain(COST_UNRESOLVED_TEXT.SOURCE_PRICE_STALE);
    expect(line).toContain(ORIGIN_STOCK_TEXT.UNCONFIRMED);
    expect(line).not.toMatch(/₩|EUR 140/);
  });
  it("N-3 실측 원가 입력이 없으면 금액을 만들지 않는다(재고만)", () => {
    expect(purchaseLine({ ...MEASURED, amount: null, currency: null })).toBe(ORIGIN_STOCK_TEXT.AVAILABLE);
    expect(purchaseLine({ ...MEASURED, amount: null, currency: null, originStock: null })).toBeNull();
    expect(purchaseLine(null)).toBeNull();
  });
});

describe("D — 마운트 DOM", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("D-1 요약 블록에 구매 줄이 실제로 그려진다", async () => {
    await act(async () =>
      root.render(
        createElement(ProductJudgementSummary, {
          verdictLabel: "판매 추천",
          domestic: null,
          overseas: null,
          purchase: MEASURED,
        }),
      ),
    );
    const el = container.querySelector('[data-testid="judgement-summary-purchase"]');
    expect(el?.textContent).toBe(purchaseLine(MEASURED));
  });
  it("D-2 구매 재료가 없으면 줄이 DOM 에 없다", async () => {
    await act(async () =>
      root.render(createElement(ProductJudgementSummary, { verdictLabel: "판매 추천", domestic: null, overseas: null })),
    );
    expect(container.querySelector('[data-testid="judgement-summary-purchase"]')).toBeNull();
  });
});

describe("W — 배선(주석 제외 소스)", () => {
  const panel = read("../DomesticPriceIntelligencePanel.tsx");
  const mi = read("../../../api/price-history/_lib/market-intelligence.ts");

  it("W-1 요약 조립이 서버 원가·재고 칸을 그대로 넘긴다(계산 0)", () => {
    expect(panel).toContain("amount: currentPrice.costInput?.amount ?? null,");
    expect(panel).toContain("costKrw: currentPrice.costPriceKrw,");
    expect(panel).toContain("unresolvedReason: currentPrice.costUnresolvedReason ?? null,");
    expect(panel).toContain("originStock: currentPrice.originStock ?? null,");
  });
  it("W-2 originStock 은 ORIGIN-STOCK-GATE 와 같은 관측(latestOrigin.soldOut)에서 나온다", () => {
    expect(mi).toContain("isOriginStockUnconfirmed({ hasCost: cost != null, latestOriginSoldOut: latestOrigin?.soldOut })");
    expect(mi).toMatch(/originStock: \(latestOrigin\?\.soldOut === false\s*\? "AVAILABLE"\s*: latestOrigin\?\.soldOut === true\s*\? "SOLD_OUT"\s*: "UNCONFIRMED"\)/);
  });
  it("W-3 제외된 동일상품 후보는 «동일상품 등급» 일 때만 센다(세 제외 지점 모두)", () => {
    const adds = mi.split('if (e.priceTier === "EXACT" || e.priceTier === "COMPARISON") excludedDomesticSameDomains.add(e.domain);').length - 1;
    expect(adds).toBe(3);
  });
  it("W-4 사유 교체는 «찾지 못했다» 문장일 때 · 제외 후보가 있을 때만이고 응답·셀러 판정이 같은 결과를 쓴다", () => {
    expect(mi).toContain("excludedDomesticSameDomains.size > 0 && representativeVerdict.reasons.includes(NO_DOMESTIC_SAME_FOUND_REASON)");
    expect(mi).toContain("r === NO_DOMESTIC_SAME_FOUND_REASON ? domesticSameExcludedReason(excludedDomesticSameDomains.size) : r");
    expect(mi).toContain("const sellerFacingVerdict = toSellerFacingVerdict(representativeVerdictWorded);");
    expect(mi).toContain("representativeVerdict: representativeVerdictWorded,");
  });
});

describe("R — 사유 문장", () => {
  it("R-1 「찾았지만 쓰지 않았다」는 「찾지 못했다」와 다른 문장이고 개수를 말한다", () => {
    const r = domesticSameExcludedReason(3);
    expect(r).not.toBe(NO_DOMESTIC_SAME_FOUND_REASON);
    expect(r).toContain("후보 3곳을 찾았지만");
    expect(r).not.toContain("확인하지 못했습니다");
  });
});
