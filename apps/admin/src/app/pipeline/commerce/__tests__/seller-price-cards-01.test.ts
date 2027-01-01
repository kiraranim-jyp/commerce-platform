/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { buildSellerEvidenceBrief, costLabelOnly } from "../seller-evidence-brief";
import { SellerEvidenceBrief } from "../SellerEvidenceBrief";
import { buildSellerPriceBoard } from "../seller-price-board";
import { SellerPriceBoard, verdictTone } from "../SellerPriceBoard";

const purchase = {
  amount: 45.5, currency: "EUR", exchangeRate: 1406.06, costKrw: 63_976, landedKrw: 75_976,
  unresolvedReason: null, originStock: "AVAILABLE" as const, sellerDomain: "coscia.store", sellerSoldOut: null,
};
const NOW = Date.parse("2027-01-01T00:00:00Z");
const domesticFacts = {
  includedCount: 2, lowestKrw: 125_500, basis: "EXACT" as const, excluded: [],
  included: [
    { mallName: "croket", priceKrw: 125_500, productUrl: "https://web.croket.co.kr/1", checkedAt: "2026-12-24T00:00:00Z" },
    { mallName: "donokids", priceKrw: 138_000, productUrl: "https://donokids.com/1", checkedAt: "2026-12-24T00:00:00Z" },
  ],
};
const unreflected = ["관세(기존 정책상 구매자 부담)", "수입부가세(구매자 부담)", "결제·환전 수수료(근거 없음)"];

/** 🔵 SELLER-PRICE-CARDS-01 — 가격 비교 카드 · 상세 근거 필수 네 줄(CEO 2027-01-01). */
describe("SELLER-PRICE-CARDS-01", () => {
  it("E-1 필수 근거 네 줄 — 원가 계산식 · 남는 돈 계산식 · 국내 기준 · 원가 제외 이름만", () => {
    const lines = buildSellerEvidenceBrief({
      purchase, domesticFacts, recommendedPriceKrw: 124_000, expectedFeePercent: 10, unreflectedArrivalCosts: unreflected, now: NOW,
    });
    expect(lines.map((l) => l.key)).toEqual(["cost", "profit", "domestic", "excluded"]);
    expect(lines[0].text).toBe("EUR 45.5 × 1,406.06 = ₩63,976 → 도착원가 ₩75,976 · coscia.store");
    expect(lines[1].text).toBe("₩124,000 − 수수료 ₩12,400 − 도착원가 ₩75,976 = ₩35,624 (28.7%)");
    expect(lines[1].tone).toBe("ok");
    expect(lines[2].text).toBe("동일상품 2곳 · 최저 ₩125,500 (8일 전 확인) · 권장가는 최저가보다 ₩1,500 낮음");
    expect(lines[3].text).toBe("관세 · 수입부가세 · 결제·환전 수수료");
  });
  it("E-2 없는 값은 줄을 만들지 않는다 — 원가 미확정이면 원가·남는 돈 없음 · 국내 없음은 한 줄로", () => {
    const lines = buildSellerEvidenceBrief({
      purchase: { ...purchase, unresolvedReason: "SOURCE_SOLD_OUT" as never },
      domesticFacts: { includedCount: 0, lowestKrw: null, basis: "NONE", excluded: [] },
      recommendedPriceKrw: 124_000, expectedFeePercent: 10, now: NOW,
    });
    expect(lines.map((l) => l.key)).toEqual(["domestic"]);
    expect(lines[0].text).toContain("국내 동일상품 판매가 없음");
  });
  it("E-3 손해면 bad 톤", () => {
    const lines = buildSellerEvidenceBrief({ purchase, domesticFacts: null, recommendedPriceKrw: 70_000, expectedFeePercent: 10, now: NOW });
    expect(lines.find((l) => l.key === "profit")?.tone).toBe("bad");
    expect(costLabelOnly("관세(a(b))")).toBe("관세");
  });
  it("E-4 카드 셋 — 판정 · 해외 · 국내 카드가 따로 서고 버튼은 없다", async () => {
    const board = buildSellerPriceBoard({
      purchase, overseasCandidates: [],
      domesticEvidence: [{ sellerLabel: "croket", url: "https://web.croket.co.kr/1", priceKrw: 125_500, checkedAt: null, ageDays: 0, origin: "CANDIDATE" }],
    });
    // @ts-expect-error act flag
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const c = document.createElement("div");
    const r = createRoot(c);
    await act(async () => r.render(createElement(SellerPriceBoard, { board, verdictLabel: "판매 추천", recommendedPriceKrw: 124_000, expectedFeePercent: 10 })));
    const head = c.querySelector('[data-testid="seller-price-board-headline"]')?.textContent ?? "";
    const os = c.querySelector('[data-testid="seller-price-board-overseas-card"]')?.textContent ?? "";
    const dm = c.querySelector('[data-testid="seller-price-board-domestic-card"]')?.textContent ?? "";
    expect(head).toContain("판매 추천");
    expect(head).toContain("₩124,000");
    expect(head).toContain("순이익 ₩35,624");
    expect(os).toContain("coscia.store");
    expect(os).toContain("₩75,976");
    expect(os).toContain("배송 등 ₩12,000");
    expect(dm).toContain("₩125,500");
    expect(dm).not.toContain("coscia");
    expect(c.querySelector("button")).toBeNull();
    await act(async () => r.unmount());
    expect(verdictTone("판매 추천")).toBe("ok");
    expect(verdictTone("조건부 추천")).toBe("warn");
    expect(verdictTone("판매 비추천")).toBe("bad");
  });
  it("E-5 근거 화면 마운트 — 네 줄이 dl 로 선다", async () => {
    const lines = buildSellerEvidenceBrief({ purchase, domesticFacts, recommendedPriceKrw: 124_000, expectedFeePercent: 10, now: NOW });
    const c = document.createElement("div");
    const r = createRoot(c);
    await act(async () => r.render(createElement(SellerEvidenceBrief, { lines })));
    expect(c.querySelectorAll("dt").length).toBe(3);
    expect(c.textContent).toContain("남는 돈");
    await act(async () => r.unmount());
  });
  it("E-6 배선 — 상세 근거 안: 필수 근거 → 「전체 분석 보기」 접힘(기존 요약·가격 계산은 그 안) · 근거 이동 버튼은 둘 다 연다", () => {
    const src = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8");
    const fold = src.indexOf('data-testid="seller-detail-fold"');
    const brief = src.indexOf("<SellerEvidenceBrief");
    const full = src.indexOf('data-testid="seller-full-analysis"');
    const summary = src.indexOf('data-testid="seller-judgement-summary-slot"');
    const anchor = src.indexOf("<div id={PRICE_COMPARISON_ANCHOR_ID}");
    expect(fold).toBeGreaterThan(0);
    expect(fold).toBeLessThan(brief);
    expect(brief).toBeLessThan(full);
    expect(full).toBeLessThan(summary);
    expect(summary).toBeLessThan(anchor);
    const opens = src.split("setSellerDetailOpen(true);\n    setSellerFullOpen(true);").length - 1;
    expect(opens).toBe(src.split("setSellerDetailOpen(true);").length - 1);
    expect(opens).toBeGreaterThanOrEqual(3);
  });
});
