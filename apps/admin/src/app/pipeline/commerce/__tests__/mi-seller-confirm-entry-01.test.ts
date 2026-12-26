// @vitest-environment jsdom
/**
 * MI-SELLER-VERDICT-TO-PRICE-01 (CPO 2026-12-27) — 「판매자가 확정하면 반영」의 **입구**.
 *
 * Production Hug(1b480412): 서버가 donokids.com 을 BASIS_NAME_ONLY(판매자 확인 대기)로 뺐고 화면이
 * 「확정하면 반영될 수 있습니다」라고 안내하는데, 그 후보에 확정 버튼이 **어디에도 없었다**
 * (검토 대기는 판정 SAME 을 넣지 않고, 「판매자 확인 필요」 구역은 POST 응답의 등록부 후보만 그린다).
 * 🔴 판정·자격·저장 경로는 그대로다 — 기존 검토 대기(같은 버튼·같은 POST)에 그 후보를 세울 뿐이다.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { MarketPriceComparison } from "../MarketPriceComparison";
import {
  REVIEW_REASON_LABEL,
  applyDomesticPriceEligibility,
  awaitsSellerConfirmation,
  selectReviewQueue,
  type DomesticPriceEligibility,
} from "../mi-same-candidates";

const row = (over: Partial<GeminiTransientRow>): GeminiTransientRow =>
  ({
    source: "DOMESTIC_LISTING",
    domain: "shop-kr.example",
    title: "Hug Hairy Monster T-Shirt",
    imageUrl: null,
    soldOut: null,
    discoveredUrl: "https://shop-kr.example/p/1",
    matchTruth: "TEXT_CONFIRMED",
    priceTier: "COMPARISON",
    crossSellerVerdict: "SAME",
    confidence: 1,
    matchReasons: ["근거: 핵심 조합 브랜드+상품명 일치", "브랜드 일치"],
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    priceAmount: 88_000,
    priceCurrency: "KRW",
    priceStatus: "VERIFIED_CURRENT",
    market: "KR",
    basis: "TLD",
    ...over,
  }) as GeminiTransientRow;

const KR = row({});
const elig = (reason: string): DomesticPriceEligibility => ({
  eligibleUrls: [],
  excluded: [{ url: KR.discoveredUrl, domain: KR.domain, reason }],
});
const withReason = (reason: string) => applyDomesticPriceEligibility([KR], elig(reason))!;

describe("E. 검토 대기 입구", () => {
  it("E-1 판정 SAME + 판매자 확인 대기(상품명/여러 특징) → 검토 대기에 선다 · 사유 「판매자 확인 필요」", () => {
    for (const reason of ["BASIS_NAME_ONLY", "BASIS_AXIS_SCORE"]) {
      const q = selectReviewQueue(withReason(reason), "KR");
      expect(q.map((e) => e.row.discoveredUrl), reason).toEqual([KR.discoveredUrl]);
      expect(q[0].reasons).toContain("SELLER_CONFIRMATION");
    }
    expect(REVIEW_REASON_LABEL.SELLER_CONFIRMATION).toContain("판매자 확인 필요");
  });

  it("E-2 🔴 판정 SAME 이고 집계에 들어간 후보·다른 사유로 빠진 후보는 넣지 않는다(기존 규칙 그대로)", () => {
    expect(selectReviewQueue(applyDomesticPriceEligibility([KR], { eligibleUrls: [KR.discoveredUrl], excluded: [] }), "KR")).toEqual([]);
    for (const reason of ["STALE_OVER_30_DAYS", "NOT_REGISTERED", "GLOBAL", "BASIS_SELLER_DIFFERENT", "BASIS_NOT_SAME", "NOT_EVALUATED"]) {
      expect(selectReviewQueue(withReason(reason), "KR"), reason).toEqual([]);
    }
    expect(selectReviewQueue([KR], "KR"), "자격 정보 없음(구 응답)").toEqual([]);
  });

  it("E-3 🔴 해외 행은 국내 확인 대기가 아니다", () => {
    expect(awaitsSellerConfirmation({ ...KR, market: "OVERSEAS", domesticPriceExclusion: "BASIS_NAME_ONLY" } as GeminiTransientRow)).toBe(false);
  });
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // @ts-expect-error — act() 동기 처리 플래그.
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("D. 화면(마운트 DOM)", () => {
  it("D-1 확인 대기 후보에 기존 판정 버튼(동일상품/다른 상품)이 검토 대기 안에 선다", () => {
    act(() => root.render(createElement(MarketPriceComparison, { rows: [KR], domesticPriceEligibility: elig("BASIS_NAME_ONLY") })));
    const queue = container.querySelector('[data-testid="mi-review-queue"]');
    expect(queue).not.toBeNull();
    const t = queue!.textContent ?? "";
    expect(t).toContain("shop-kr.example");
    expect(t).toContain("판매자 확인 필요");
    const buttons = [...queue!.querySelectorAll("button")].map((b) => (b.textContent ?? "").trim());
    expect(buttons.some((b) => b.includes("동일상품"))).toBe(true);
    expect(buttons.some((b) => b.includes("다른 상품"))).toBe(true);
  });

  it("D-2 🔴 집계에 들어간 판정 SAME 후보에는 검토 대기 행이 서지 않는다", () => {
    act(() =>
      root.render(createElement(MarketPriceComparison, { rows: [KR], domesticPriceEligibility: { eligibleUrls: [KR.discoveredUrl], excluded: [] } })),
    );
    const queue = container.querySelector('[data-testid="mi-review-queue"]');
    expect(queue?.textContent ?? "").not.toContain("shop-kr.example");
  });
});
