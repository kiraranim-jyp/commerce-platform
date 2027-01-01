/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveWorkflow, type MarketSignal, type PrepareSignal, type WorkflowInput } from "../workflow";

const MARKET: MarketSignal = {
  notStarted: false, priceProbeDone: true, domesticProbeDone: true, domesticDataFound: true, demandProbeDone: true,
  demandDataFound: false, profitabilityDone: true, profitabilityFound: true, verdictKnown: true, verdictLabel: "판매 추천", loadFailed: false,
};
const PREPARED: PrepareSignal = {
  productInfoOk: true, productInfoMissing: null, optionGroupCount: 1, imageCount: 7, detailReady: true,
  priceResolved: true, priceKrw: 133_000, requiredFieldBlockingCount: 0,
};
const wf = (prepare: Partial<PrepareSignal>, collectionDone = true): WorkflowInput =>
  ({
    collection: { running: false, percent: collectionDone ? 100 : 30, productReady: collectionDone, imageCount: 7, failedImageCount: 0 },
    market: MARKET,
    prepare: { ...PREPARED, ...prepare },
    register: { channels: [{ id: "coupang", label: "쿠팡", availability: "AVAILABLE", registered: false }] },
  }) as WorkflowInput;
const price = (i: WorkflowInput) => resolveWorkflow(i).steps.flatMap((s) => s.subSteps).find((s) => s.key === "price")!;

/** 🔵 SELLER-PRICE-APPLY-01 — 판매가격 항목에서 권장가를 전 커머스에 한 번에 적용(CEO 2027-01-01). */
describe("SELLER-PRICE-APPLY-01", () => {
  it("A-1 판매가 ≠ 권장가 → 「권장가 … 전 커머스 적용」 + 메시지에 권장가", () => {
    const s = price(wf({ recommendedPriceKrw: 124_000 }));
    expect(s.quickAction).toEqual({ label: "권장가 ₩124,000 전 커머스 적용", amountKrw: 124_000 });
    expect(s.message).toBe("₩133,000 · 모든 채널 동일 · 권장 ₩124,000");
  });
  it("A-2 이미 권장가면 버튼 없음 · 권장가 없으면 버튼 없음 · 수집 전이면 버튼 없음", () => {
    expect(price(wf({ recommendedPriceKrw: 133_000 })).quickAction).toBeUndefined();
    expect(price(wf({ recommendedPriceKrw: null })).quickAction).toBeUndefined();
    expect(price(wf({ recommendedPriceKrw: 124_000 }, false)).quickAction).toBeUndefined();
  });
  it("A-3 판매가 미정(⚠)이어도 권장가 적용 버튼이 선다", () => {
    const s = price(wf({ priceResolved: false, priceKrw: null, recommendedPriceKrw: 124_000 }));
    expect(s.status).toBe("ATTENTION");
    expect(s.quickAction?.amountKrw).toBe(124_000);
  });
  it("A-4 배선 — 버튼은 상품 판매가(updateSalePriceKrw)로 간다 · 커머스별 가격 수정은 그대로", () => {
    const ws = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8");
    expect(ws).toContain("onApplyPrice={updateSalePriceKrw}");
    const sb = readFileSync(join(__dirname, "../StageBody.tsx"), "utf8");
    expect(sb).toContain("onClick={() => onApplyPrice(sub.quickAction!.amountKrw)}");
    expect(sb).toContain("onApplyPrice={onApplyPrice}");
    const pp = readFileSync(join(__dirname, "../PlatformPreview.tsx"), "utf8");
    expect(pp).toContain("onUpdateChannelPrice={onUpdateChannelPrice}");
  });
});
