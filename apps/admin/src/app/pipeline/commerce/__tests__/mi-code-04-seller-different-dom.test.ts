/** @vitest-environment jsdom */

/**
 * 🔵🔵 MI-CODE-04 — 「셀러 판단: 다른 상품」 제외 사유가 **마운트한 화면** 에 선다.
 *
 * 모양은 Production 7eefab80 그대로다(GET 실측):
 *   villagekids GBP 21.2 · PRESUMED_SAME · 사람 DIFFERENT
 *   junioredition GBP 37 · PRESUMED_SAME · 사람 SAME
 *   서버 집계 = byCurrency {} · sellerDifferentCount 1 · unverifiedCount 1
 * 🔴 후보는 화면에 남는다(삭제 0) · 그룹·등급·순서 불변 · 금액 문구 0.
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { summarizeCandidateOverseasPrices } from "../../../api/price-history/_lib/candidate-market";
import { MarketPriceComparison } from "../MarketPriceComparison";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";

const VILLAGE: GeminiTransientRow = {
  domain: "villagekids.co.uk",
  discoveredUrl: "https://villagekids.co.uk/products/pale-blue-3d-logo-t-shirt",
  title: "Pale Blue 3D Logo T-Shirt",
  priceAmount: 21.2,
  priceCurrency: "GBP",
  priceStatus: "UNVERIFIED_SEARCH",
  market: "OVERSEAS",
  soldOut: null,
  matchTruth: "TEXT_CONFIRMED",
  crossSellerVerdict: "PRESUMED_SAME",
  priceTier: "COMPARISON",
  ceoConfirmedDifferent: true,
  ceoConfirmedSame: false,
} as GeminiTransientRow;
const JUNIOR: GeminiTransientRow = {
  ...VILLAGE,
  domain: "junioredition.com",
  discoveredUrl: "https://junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses",
  title: "Hug Hairy Monster T-Shirt by Bobo Choses",
  priceAmount: 37,
  ceoConfirmedDifferent: false,
  ceoConfirmedSame: true,
} as GeminiTransientRow;

function mount(props: Parameters<typeof MarketPriceComparison>[0]): HTMLDivElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act(() => {
    root.render(createElement(MarketPriceComparison, props));
  });
  return host;
}
const all = (el: HTMLElement, id: string) => [...el.querySelectorAll(`[data-testid="${id}"]`)];

describe("MI-CODE-04 화면 — 셀러 판단: 다른 상품", () => {
  it("S-1 7eefab80 모양 — 해외 블록이 제외 사유를 1차에 말하고, 그 후보 카드에 표시가 선다(후보 유지)", () => {
    const ref = summarizeCandidateOverseasPrices([
      { market: "OVERSEAS", currency: "GBP", amount: 21.2, priceTier: "COMPARISON", priceStatus: "UNVERIFIED_SEARCH", sellerDifferent: true },
      { market: "OVERSEAS", currency: "GBP", amount: 37, priceTier: "COMPARISON", priceStatus: "UNVERIFIED_SEARCH" },
    ]);
    expect(ref.sellerDifferentCount).toBe(1);
    const el = mount({ rows: [VILLAGE, JUNIOR], overseasReference: ref });
    const note = all(el, "market-seller-different-overseas");
    expect(note).toHaveLength(1);
    expect(note[0].textContent).toBe("1곳은 셀러 판단: 다른 상품이라 해외 동일상품 가격에 넣지 않았습니다.");
    /** 🔴 금액을 적지 않는다. */
    expect(note[0].textContent).not.toMatch(/21\.2|GBP/);
    /** 후보 카드 — 사람 DIFFERENT 카드에만 선다 · 후보 자체는 남는다. */
    const marks = all(el, "mi-candidate-seller-different");
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe("셀러 판단: 다른 상품");
    expect(el.textContent).toContain("Pale Blue 3D Logo T-Shirt");
    expect(el.textContent).toContain("Hug Hairy Monster T-Shirt by Bobo Choses");
  });

  it("S-2 서버 금액 블록(1차 compact)이 서도 제외 사유는 화면에 정확히 한 번 선다(중복 0)", () => {
    const ref = summarizeCandidateOverseasPrices([
      { market: "OVERSEAS", currency: "GBP", amount: 45, priceTier: "COMPARISON", priceStatus: "VERIFIED_CURRENT" },
      { market: "OVERSEAS", currency: "GBP", amount: 20, priceTier: "COMPARISON", priceStatus: "VERIFIED_CURRENT", sellerDifferent: true },
    ]);
    const presumedOnly = { ...JUNIOR, ceoConfirmedSame: false } as GeminiTransientRow;
    const el = mount({ rows: [presumedOnly], overseasReference: ref });
    /** 금액은 서버 집계(GBP 45)만 — 사람 DIFFERENT GBP 20 은 금액에 없다. */
    expect(el.textContent).toContain("45");
    const notes = [...all(el, "reference-seller-different"), ...all(el, "market-seller-different-overseas")];
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toContain("1곳은 셀러 판단: 다른 상품");
  });

  it("S-3 사람 판정이 없으면 카드 표시도 1차 문구도 없다 · 국내 후보는 같은 카드 구조로 사람 판정만 적는다", () => {
    const legacy = { ...VILLAGE, ceoConfirmedDifferent: false } as GeminiTransientRow;
    const kr = { ...VILLAGE, ceoConfirmedDifferent: false, market: "KR", priceCurrency: "KRW", priceAmount: 30000, domain: "x.co.kr", discoveredUrl: "https://x.co.kr/p/1" } as GeminiTransientRow;
    const el = mount({ rows: [legacy, kr], overseasReference: summarizeCandidateOverseasPrices([]) });
    expect(all(el, "mi-candidate-seller-different")).toHaveLength(0);
    expect(all(el, "market-seller-different-overseas")).toHaveLength(0);
    const el2 = mount({ rows: [{ ...kr, ceoConfirmedDifferent: true } as GeminiTransientRow], overseasReference: summarizeCandidateOverseasPrices([]) });
    expect(all(el2, "mi-candidate-seller-different")).toHaveLength(1);
    expect(all(el2, "market-seller-different-overseas")).toHaveLength(0);
  });
});
