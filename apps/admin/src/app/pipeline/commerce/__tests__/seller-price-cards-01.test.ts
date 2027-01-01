/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { buildSellerGuide, costLabelOnly } from "../seller-guide";
import { SellerGuide } from "../SellerGuide";
import { buildSellerPriceBoard } from "../seller-price-board";
import { SellerPriceBoard, verdictTone } from "../SellerPriceBoard";

const purchase = {
  amount: 45.5, currency: "EUR", exchangeRate: 1406.06, costKrw: 63_976, landedKrw: 75_976,
  unresolvedReason: null, originStock: "AVAILABLE" as const, sellerDomain: "coscia.store", sellerSoldOut: null,
};
const domesticFacts = {
  includedCount: 2, lowestKrw: 125_500, basis: "EXACT" as const, excluded: [],
  included: [
    { mallName: "croket", priceKrw: 125_500, productUrl: "https://web.croket.co.kr/1", checkedAt: "2026-12-24T00:00:00Z" },
    { mallName: "donokids", priceKrw: 138_000, productUrl: "https://donokids.com/1", checkedAt: "2026-12-24T00:00:00Z" },
  ],
};
const unreflected = ["관세(기존 정책상 구매자 부담)", "수입부가세(구매자 부담)", "결제·환전 수수료(근거 없음)"];

/** 🔵 SELLER-PRICE-CARDS-01 · GUIDE-01 — 가격 비교 카드 · 가이드 두 줄(CEO 2027-01-01). */
describe("SELLER-PRICE-CARDS-01", () => {
  it("G-1 가이드 두 줄 — 가져오면 얼마? · 이 가격에 팔아도 될까?", () => {
    const g = buildSellerGuide({ purchase, domesticFacts, recommendedPriceKrw: 124_000, expectedFeePercent: 10, unreflectedArrivalCosts: unreflected });
    expect(g.map((x) => x.key)).toEqual(["landed", "sell"]);
    expect(g[0].question).toBe("가져오면 얼마?");
    expect(g[0].answer).toBe("coscia.store에서 EUR 45.5(₩63,976) + 배송 등 ₩12,000 → 국내 도착 ₩75,976 (관세·수입부가세 등 제외)");
    expect(g[1].question).toBe("이 가격에 팔아도 될까?");
    expect(g[1].answer).toBe("✅ 팔아도 됩니다 — 국내 최저가 ₩125,500보다 ₩1,500 낮은 ₩124,000에 팔면 수수료 빼고 ₩35,624 남습니다(28.7%)");
    expect(g[1].tone).toBe("ok");
  });
  it("G-2 국내보다 비싸면 경고 · 손해면 손해 · 국내 없음이면 원가 기준", () => {
    const hi = buildSellerGuide({ purchase, domesticFacts, recommendedPriceKrw: 130_000, expectedFeePercent: 10 });
    expect(hi[1].tone).toBe("warn");
    expect(hi[1].answer).toContain("⚠️ 국내보다 비싸");
    expect(hi[1].answer).toContain("₩4,500 비싼");
    const loss = buildSellerGuide({ purchase, domesticFacts, recommendedPriceKrw: 70_000, expectedFeePercent: 10 });
    expect(loss[1].tone).toBe("bad");
    expect(loss[1].answer).toContain("❌ 손해입니다");
    const none = buildSellerGuide({ purchase, domesticFacts: null, recommendedPriceKrw: 124_000, expectedFeePercent: 10 });
    expect(none[1].answer).toContain("국내 비교 판매처가 없어 원가 기준 ₩124,000");
    expect(costLabelOnly("관세(a(b))")).toBe("관세");
  });
  it("G-3 원가 미확정이면 금액을 만들지 않는다", () => {
    const g = buildSellerGuide({ purchase: { ...purchase, unresolvedReason: "SOURCE_SOLD_OUT" as never }, domesticFacts, recommendedPriceKrw: 124_000, expectedFeePercent: 10 });
    expect(g[0].answer).toBe("해외 구매원가를 아직 확인하지 못했습니다.");
    expect(g[1].answer).not.toMatch(/₩/);
  });
  it("G-4 카드 셋 — 판정 · 해외 · 국내 카드가 따로 서고 버튼은 없다", async () => {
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
  it("G-5 가이드 마운트 — 두 칸이 선다", async () => {
    const items = buildSellerGuide({ purchase, domesticFacts, recommendedPriceKrw: 124_000, expectedFeePercent: 10 });
    const c = document.createElement("div");
    const r = createRoot(c);
    await act(async () => r.render(createElement(SellerGuide, { items })));
    expect(c.querySelector('[data-testid="seller-guide-landed"]')?.textContent).toContain("가져오면 얼마?");
    expect(c.querySelector('[data-testid="seller-guide-sell"]')?.textContent).toContain("팔아도 됩니다");
    await act(async () => r.unmount());
  });
  it("G-6 배선 — 카드 → 가이드 → (한 단계) 전체 분석 접힘 · 접힘 안 접힘 없음", () => {
    const src = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8");
    const board = src.indexOf("<SellerPriceBoard");
    const guide = src.indexOf("<SellerGuide");
    const fold = src.indexOf('data-testid="seller-detail-fold"');
    const summary = src.indexOf('data-testid="seller-judgement-summary-slot"');
    expect(board).toBeGreaterThan(0);
    expect(board).toBeLessThan(guide);
    expect(guide).toBeLessThan(fold);
    expect(fold).toBeLessThan(summary);
    expect(src).not.toContain("seller-full-analysis");
    expect(src).not.toContain("SellerEvidenceBrief");
  });
});
