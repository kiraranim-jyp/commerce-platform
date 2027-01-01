/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { buildSellerPriceBoard, SELLER_BOARD_OVERSEAS_MAX } from "../seller-price-board";
import { SellerPriceBoard } from "../SellerPriceBoard";

const row = (domain: string, priceKrw: number | null, soldOut: boolean | null): { row: GeminiTransientRow } => ({
  row: { domain, discoveredUrl: `https://${domain}/p/1`, priceAmount: priceKrw ? priceKrw / 1400 : null, priceCurrency: "EUR", priceKrwDerived: priceKrw, soldOut } as GeminiTransientRow,
});
const purchase = {
  amount: 45.5, currency: "EUR", exchangeRate: 1413, costKrw: 64_292, landedKrw: 76_292,
  unresolvedReason: null, originStock: "AVAILABLE" as const, sellerDomain: "coscia.store", sellerSoldOut: null,
};

/** 🔵 SELLER-PRICE-BOARD-01 — 셀러 2~3단계 가격 비교 최소 화면(CEO 2026-12-31). */
describe("SELLER-PRICE-BOARD-01", () => {
  it("B-1 해외 추천 = 서버 원가 구매처 · 기타는 추천 제외 · 판매중→싼 순 · 최대 10", () => {
    const cands = [row("coscia.store", 64_292, null), row("a.com", 90_000, null), row("b.com", 95_000, false), row("c.com", 80_000, true)];
    for (let i = 0; i < 12; i++) cands.push(row(`x${i}.com`, 100_000 + i, null));
    const b = buildSellerPriceBoard({ purchase, overseasCandidates: cands, domesticEvidence: [] });
    expect(b.overseasPick).toMatchObject({ sellerDomain: "coscia.store", costKrw: 64_292, stock: "재고 미확인", url: "https://coscia.store/p/1" });
    expect(b.overseasOthers.map((r) => r.label)).not.toContain("coscia.store");
    expect(b.overseasOthers[0].label).toBe("b.com");
    expect(b.overseasOthers[1].label).toBe("a.com");
    expect(b.overseasOthers.length).toBe(SELLER_BOARD_OVERSEAS_MAX);
    expect(b.overseasOthers.map((r) => r.label)).not.toContain("c.com");
  });
  it("B-2 원본 판매처 원가면 「원본 판매처」 · 원본 재고", () => {
    const b = buildSellerPriceBoard({ purchase: { ...purchase, sellerDomain: null }, overseasCandidates: [], domesticEvidence: [], originUrl: "https://bobochoses.com/p" });
    expect(b.overseasPick).toMatchObject({ isOrigin: true, stock: "판매중", url: "https://bobochoses.com/p" });
  });
  it("B-3 원가 미확정이면 해외 추천 없음", () => {
    const b = buildSellerPriceBoard({ purchase: { ...purchase, unresolvedReason: "SOURCE_SOLD_OUT" as never }, overseasCandidates: [], domesticEvidence: [] });
    expect(b.overseasPick).toBeNull();
  });
  it("B-4 국내 = 서버 집계 판매처를 싼 순으로 · 최저가", () => {
    const b = buildSellerPriceBoard({
      purchase: null, overseasCandidates: [],
      domesticEvidence: [
        { sellerLabel: "B몰", url: "https://b.kr/1", priceKrw: 129_000, checkedAt: null, ageDays: 0, origin: "CANDIDATE" },
        { sellerLabel: "A몰", url: "https://a.kr/1", priceKrw: 125_500, checkedAt: null, ageDays: 0, origin: "CANDIDATE" },
      ],
    });
    expect(b.domestic.map((d) => d.label)).toEqual(["A몰", "B몰"]);
    expect(b.domesticLowestKrw).toBe(125_500);
  });
  it("B-5 화면 — 판정 · 권장가 · 남는 돈 · 해외 추천 · 국내 목록이 보이고 적용 버튼은 없다", async () => {
    const board = buildSellerPriceBoard({
      purchase, overseasCandidates: [row("coscia.store", 64_292, null), row("a.com", 90_000, false)],
      domesticEvidence: [{ sellerLabel: "A몰", url: "https://a.kr/1", priceKrw: 125_500, checkedAt: null, ageDays: 0, origin: "CANDIDATE" }],
    });
    // @ts-expect-error act flag
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const c = document.createElement("div");
    const r = createRoot(c);
    await act(async () => r.render(createElement(SellerPriceBoard, { board, verdictLabel: "판매 추천", recommendedPriceKrw: 124_200, expectedFeePercent: 10 })));
    const t = c.textContent ?? "";
    expect(t).toContain("판매 추천");
    expect(t).toContain("₩124,200");
    expect(t).toContain("순이익");
    expect(t).toContain("coscia.store");
    expect(t).toContain("재고 미확인");
    expect(t).toContain("동일상품 1곳");
    expect(t).toContain("₩125,500");
    expect(t).toContain("기타 해외 판매처 1곳");
    expect(c.querySelector("button")).toBeNull();
    await act(async () => r.unmount());
  });
  it("B-6 배선 — 가격 비교가 맨 위, 기존 요약·후보는 「상세 근거 보기」 안", () => {
    const src = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8");
    const board = src.indexOf("<SellerPriceBoard");
    const fold = src.indexOf('data-testid="seller-detail-fold"');
    const summary = src.indexOf('data-testid="seller-judgement-summary-slot"');
    const anchor = src.indexOf("<div id={PRICE_COMPARISON_ANCHOR_ID}");
    const foldEnd = src.indexOf("</details>", anchor);
    expect(board).toBeGreaterThan(0);
    expect(board).toBeLessThan(fold);
    expect(fold).toBeLessThan(summary);
    expect(summary).toBeLessThan(anchor);
    expect(foldEnd).toBeGreaterThan(anchor);
    expect(src).toContain("setSellerDetailOpen(true)");
  });
});
