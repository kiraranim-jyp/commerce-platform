/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { computeReferenceProfitability } from "@commerce/pricing";
import {
  isAllPriceBasisIdentityConfirmed,
  summarizeCandidateOverseasPrices,
} from "../../../api/price-history/_lib/candidate-market";
import { sellerSurfaceElement, SNAPSHOT_ID } from "./seller-surface-composition";
import { productionData } from "./product-tab-composition";
import type { PriceHistoryResponse } from "../DomesticPriceIntelligencePanel";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵 MI-REFERENCE-PROFITABILITY-TRUTH-PARITY-01
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 Production 실측(Hug · 판매자 SAME 확정 뒤) — 같은 화면이
 *    「🇰🇷 국내 동일상품 확인 가격 KRW 88,000 · 동일상품 확정 1건」과
 *    「참고가격 기준 예상 수익성 — 동일상품으로 확정된 가격이 아닙니다」를 **같이** 말했다.
 *    두 칸의 근거는 **같은 레코드 하나**(donokids ₩88,000 · 사람 SAME → tier EXACT)였다.
 * 🟢 수정 — 근거가 **전부** 동일상품 확정일 때만 전제 문구를 바꾼다. 비율·판정·집계 변경 0.
 */

const AREA_SRC = readFileSync(join(__dirname, "..", "MarketPriceComparison.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/.*$/gm, " ");
const MI_SRC = readFileSync(
  join(__dirname, "..", "..", "..", "api", "price-history", "_lib", "market-intelligence.ts"),
  "utf8",
)
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/.*$/gm, " ");

const BASE = {
  referencePriceKrw: 88_000,
  landedCostKrw: 49_896,
  targetMarginPercent: 12,
  expectedFeePercent: 10,
  sellerCount: 1,
  excludedUnverified: 0,
  excludedObservedDifference: 0,
};

function rec(priceTier: "EXACT" | "COMPARISON", over: Record<string, unknown> = {}) {
  return {
    market: "KR",
    currency: "KRW",
    amount: 88_000,
    priceTier,
    sellerKey: "donokids.com",
    priceStatus: "VERIFIED_CURRENT",
    blockers: [],
    ...over,
  } as Parameters<typeof summarizeCandidateOverseasPrices>[0][number];
}

describe("U. 순수 — 전제 상태와 비율은 서로 독립이다", () => {
  it("U-1 근거가 전부 확정이면 basisIdentityConfirmed true · 비율은 그대로", () => {
    const off = computeReferenceProfitability(BASE);
    const on = computeReferenceProfitability({ ...BASE, allBasisIdentityConfirmed: true });
    expect(on.basisIdentityConfirmed).toBe(true);
    expect(off.basisIdentityConfirmed).toBe(false);
    expect(on.marginPercent).toBe(off.marginPercent);
    expect(on.grossMarginPercent).toBe(off.grossMarginPercent);
    expect(on.meetsTargetMargin).toBe(off.meetsTargetMargin);
    expect(on.referencePriceKrw).toBe(off.referencePriceKrw);
  });

  it("U-2 비율이 없거나 근거 0곳이면 확정이라 말하지 않는다", () => {
    expect(
      computeReferenceProfitability({ ...BASE, landedCostKrw: null, allBasisIdentityConfirmed: true })
        .basisIdentityConfirmed,
    ).toBe(false);
    expect(
      computeReferenceProfitability({ ...BASE, sellerCount: 0, allBasisIdentityConfirmed: true })
        .basisIdentityConfirmed,
    ).toBe(false);
  });

  it("U-3 집계 술어 — EXACT 만 있을 때만 true", () => {
    expect(isAllPriceBasisIdentityConfirmed(summarizeCandidateOverseasPrices([rec("EXACT")]))).toBe(true);
    expect(
      isAllPriceBasisIdentityConfirmed(
        summarizeCandidateOverseasPrices([rec("EXACT"), rec("COMPARISON", { sellerKey: "b.kr" })]),
      ),
    ).toBe(false);
    expect(isAllPriceBasisIdentityConfirmed(summarizeCandidateOverseasPrices([rec("COMPARISON")]))).toBe(false);
    expect(isAllPriceBasisIdentityConfirmed(summarizeCandidateOverseasPrices([]))).toBe(false);
  });

  it("U-4 🔴 금액에서 빠진 COMPARISON 레코드가 있어도 확정이라 말하지 않는다(보수적)", () => {
    const s = summarizeCandidateOverseasPrices([
      rec("EXACT"),
      rec("COMPARISON", { sellerKey: "x.kr", priceStatus: "UNVERIFIED_SEARCH" }),
    ]);
    expect(s.byCurrency.KRW?.count).toBe(1);
    expect(isAllPriceBasisIdentityConfirmed(s)).toBe(false);
  });

  it("U-5 운영 배선 — 마진 근거 집계로 술어를 부른다", () => {
    expect(MI_SRC).toContain("allBasisIdentityConfirmed: isAllPriceBasisIdentityConfirmed(marginBasisSummary)");
  });
});

let container: HTMLDivElement;
let root: Root;

function stubFetch(data: PriceHistoryResponse): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: unknown) => {
      const url = String(input);
      if (url === `/api/price-history/${SNAPSHOT_ID}`) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
      }
      if (url.startsWith("/api/domestic-price-sources/links")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, links: [] }) });
      }
      if (url.includes("/alerts")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, alerts: [] }) });
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    }),
  );
}

beforeEach(() => {
  // @ts-expect-error — act() 안의 업데이트를 동기 처리하게 하는 전역 플래그.
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount(confirmed: boolean | undefined): Promise<string> {
  stubFetch(productionData());
  const rp = computeReferenceProfitability({ ...BASE, allBasisIdentityConfirmed: confirmed });
  await act(async () => {
    root.render(sellerSurfaceElement({ marketDone: true, autoCheckResult: { referenceProfitability: rp } }));
  });
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
  return container.querySelector('[data-testid="reference-profitability-basis-note"]')?.textContent ?? "";
}

describe("M. 마운트 DOM — 같은 근거에 서로 다른 Identity 상태를 말하지 않는다", () => {
  it("M-1 근거가 전부 확정이면 「확정된 판매처 가격 기준」 · 「확정된 가격이 아닙니다」 0", async () => {
    const note = await mount(true);
    expect(note).toBe("동일상품으로 확정된 판매처 가격 기준입니다.");
    expect(note).not.toContain("확정된 가격이 아닙니다");
    const box = container.querySelector('[data-testid="reference-profitability"]')?.textContent ?? "";
    expect(box).toContain("판매 여부 판단에 반영되지 않습니다");
    expect(box).toContain("33%");
  });

  it("M-2 확정이 아니면(또는 구버전 응답) 기존 전제 그대로", async () => {
    expect(await mount(false)).toContain("동일상품으로 확정된 가격이 아닙니다");
  });

  it("M-3 칸이 없는 구버전 응답도 기존 전제 그대로", async () => {
    expect(await mount(undefined)).toContain("동일상품으로 확정된 가격이 아닙니다");
  });

  it("M-4 영역 파일은 상수를 고르기만 한다(copy owner 하나)", () => {
    expect(AREA_SRC).toContain("REFERENCE_PROFITABILITY_BASIS_NOTE_CONFIRMED");
    expect(AREA_SRC).not.toContain("동일상품으로 확정된 판매처 가격 기준입니다");
  });
});

describe("B. 마진 기준 판매가 — 같은 근거 · 같은 식 · 다른 판매가", () => {
  it("B-1 Hug 실측 재현 — 판매처 가격 88,000 → 33.3% · 국내 최저가 99%(87,120) → 32.8%", async () => {
    const { netMarginPercentAt } = await import("@commerce/pricing");
    expect(netMarginPercentAt(88_000, 49_854, 10)).toBe(33.3);
    expect(netMarginPercentAt(Math.round(88_000 * 0.99), 49_854, 10)).toBe(32.8);
  });

  it("B-2 영역이 기준 판매가 차이를 말한다 · 금액·판정 어휘는 없다", async () => {
    await mount(true);
    const box = container.querySelector('[data-testid="reference-profitability"]')?.textContent ?? "";
    const line = container.querySelector('[data-testid="reference-profitability-price-basis"]')?.textContent ?? "";
    expect(line).toContain("판매처 가격을 그대로 판매가로 놓고 계산한 비율입니다");
    expect(line).toContain("기준 판매가가 달라");
    expect(box).not.toContain("₩");
    expect(box).not.toContain("88,000");
  });
});
