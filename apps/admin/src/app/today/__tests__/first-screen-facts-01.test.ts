/** @vitest-environment jsdom */
/**
 * 🔵 FIRST-SCREEN-FACTS-01(CPO 최종 작업지시 §4-2) — /today 카드가 상품을 열기 전에
 * 국내 동일상품 · 해외 도착원가 · 원본 재고 · 미확정 사유를 말한다.
 * 🔴 새 계산 0 — MI 결과 칸을 옮긴다. 근거 없는 숫자 0 · 미확인을 어느 쪽으로도 바꾸지 않는다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { buildFirstScreenFacts, firstScreenLines, originStockState } = await import("../../api/dashboard/_lib/first-screen-facts");
const TodayPage = (await import("../page")).default;

/** 운영 MI 결과의 그 칸 모양(실측 JOB-261228-059 · 2026-12-30): 국내 NONE · ORIGIN_FX 원가 · 재고 false. */
const MI_NONE = {
  domesticMarketSplit: { basis: "NONE", exact: { sellerCount: 0, lowestPriceKrw: null }, comparison: { sellerCount: 0, lowestPriceKrw: null } },
  cost: { landedCostKrw: 75130 },
  currentPrice: { costUnresolvedReason: null },
  priceHistory: { origin: { records: [{ soldOut: false }] } },
};

describe("buildFirstScreenFacts — 순수", () => {
  it("F-1 국내 근거 없음 · 원가 확정 · 구매 가능 → 그대로 옮긴다", () => {
    const f = buildFirstScreenFacts(MI_NONE);
    expect(f).toEqual({ domestic: { kind: "NONE" }, landedCostKrw: 75130, costUnresolvedReason: null, originStock: "AVAILABLE" });
    expect(firstScreenLines(f)).toEqual({ domestic: "국내 동일상품 미확인", cost: "해외 도착원가 ₩75,130", stock: "원본 구매 가능 확인" });
  });

  it("F-2 동일상품(EXACT) 가격이 있을 때만 국내 숫자를 낸다", () => {
    const f = buildFirstScreenFacts({
      ...MI_NONE,
      domesticMarketSplit: { basis: "EXACT", exact: { sellerCount: 2, lowestPriceKrw: 88000, lowestPriceCheckedAt: "2026-12-28T00:00:00Z" }, comparison: { sellerCount: 3, lowestPriceKrw: 50000 } },
    });
    expect(f.domestic).toEqual({ kind: "SAME_PRICED", sellerCount: 2, lowestPriceKrw: 88000, checkedAt: "2026-12-28T00:00:00Z" });
    expect(firstScreenLines(f).domestic).toBe("국내 동일상품 2곳 · 최저 ₩88,000");
  });

  it("F-3 🔴 유사상품만 있으면 «가격 숫자를 내지 않는다»(후보 존재 ≠ 동일상품 확정)", () => {
    const f = buildFirstScreenFacts({
      ...MI_NONE,
      domesticMarketSplit: { basis: "COMPARISON", exact: { sellerCount: 0, lowestPriceKrw: null }, comparison: { sellerCount: 3, lowestPriceKrw: 50000 } },
    });
    expect(f.domestic).toEqual({ kind: "SIMILAR_ONLY", sellerCount: 3 });
    const line = firstScreenLines(f).domestic;
    expect(line).toBe("국내 동일상품 미확정 · 유사상품 3곳(가격 비교 제외)");
    expect(line).not.toMatch(/₩/);
  });

  it("F-4 🔴 원가 미확정이면 도착원가 숫자를 내지 않고 사유를 셀러 말로 적는다", () => {
    const f = buildFirstScreenFacts({ ...MI_NONE, currentPrice: { costUnresolvedReason: "SOURCE_PRICE_STALE" } });
    expect(f.landedCostKrw).toBeNull();
    const cost = firstScreenLines(f).cost;
    expect(cost).toBe("해외 원가 미확정 — 원본 가격 확인이 30일을 넘어 현재 원가를 확정하지 않았습니다");
    expect(cost).not.toMatch(/₩|SOURCE_/);
  });

  it("F-5 🔴 재고 셋 — 미확인은 품절도 구매 가능도 아니다", () => {
    expect(originStockState(false)).toBe("AVAILABLE");
    expect(originStockState(true)).toBe("SOLD_OUT");
    expect(originStockState(null)).toBe("UNKNOWN");
    expect(originStockState(undefined)).toBe("UNKNOWN");
    expect(buildFirstScreenFacts({ ...MI_NONE, priceHistory: { origin: { records: [] } } }).originStock).toBe("UNKNOWN");
    expect(firstScreenLines(buildFirstScreenFacts({ ...MI_NONE, priceHistory: { origin: { records: [{ soldOut: null }] } } })).stock).toBe("원본 재고 미확인");
  });

  it("F-6 🔴 판정 불변 — 라우트는 기존 칸을 그대로 두고 firstScreen 만 더한다", () => {
    const src = readFileSync(resolve(__dirname, "../../api/dashboard/sell-verdict/[snapshotId]/route.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).toMatch(/finalVerdict:\s*data\.sellerDecision\.finalVerdict/);
    expect(src).toMatch(/firstScreen:\s*buildFirstScreenFacts\(data/);
  });
});

describe("/today 마운트 DOM", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const dashboard = {
      totalCount: 1,
      tierCounts: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
      tierMeta: { 4: { icon: "🔴", label: "핵심 정보 부족" } },
      headline: "",
      products: [
        {
          id: "p1",
          title: "상품하나",
          sourceUrl: "https://shop.example/p",
          thumbnailUrl: null,
          status: "IN_PROGRESS",
          priorityTier: 4,
          updatedAt: "2026-12-29T00:00:00Z",
          jobKey: null,
          readiness: { priceValid: true, priceLevel: "UNKNOWN", price: null, platforms: [] },
        },
      ],
    };
    const verdict = {
      ok: true,
      finalVerdict: "CONDITIONAL",
      representativeCode: "MARKET_OPPORTUNITY",
      reason: "가격 수익성: 확인 불가 — 국내 동일상품 가격 근거가 없어 수익성을 판단할 수 없습니다",
      reviewPendingKr: 0,
      firstScreen: buildFirstScreenFacts({ ...MI_NONE, priceHistory: { origin: { records: [{ soldOut: null }] } } }),
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        const body = u.startsWith("/api/dashboard/readiness") ? dashboard : u.startsWith("/api/dashboard/sell-verdict/") ? verdict : { ok: false };
        return { ok: !u.startsWith("/api/price-alerts"), json: async () => body } as Response;
      }),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("D-1 사유가 «보이는 글자» 로 서고, 국내·원가·재고 한 줄이 같은 카드에 선다", async () => {
    await act(async () => {
      root.render(createElement(TodayPage));
    });
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
    }
    const reason = container.querySelector('[data-testid="today-first-screen-reason"]');
    expect(reason?.textContent).toBe("가격 수익성: 확인 불가 — 국내 동일상품 가격 근거가 없어 수익성을 판단할 수 없습니다");
    const facts = container.querySelector('[data-testid="today-first-screen-facts"]');
    expect(facts?.textContent).toBe("국내 동일상품 미확인 · 해외 도착원가 ₩75,130 · 원본 재고 미확인");
    expect(container.querySelector('[data-testid="today-sell-verdict"]')?.textContent).toContain("판매판단");
  });
});
