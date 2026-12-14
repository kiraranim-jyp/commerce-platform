/** @vitest-environment jsdom */
/**
 * TRUST-01E 추가(CPO 2026-12-14) — 원가 검증 전에는 권장 판매가격 A 를 보여주지 않는다(fail-closed).
 *
 * A 는 등록 어댑터의 기본 판매가와 같은 계산이다. 화면 표시 조건은
 * «이 상품의 MI 응답이 원가 검증을 명시적으로 마쳤다» 하나뿐이다.
 * - A. 순수 owner(deriveCostVerification · recommendedPriceGate)
 * - B. 상품 전환·늦은 응답·오류 시나리오(상태 순서대로)
 * - C. 판매가격 편집기 마운트 DOM
 * - D. 배선 — 가드가 A 변수 «안» 에 있고, 네 자리가 그 변수 하나를 쓴다
 * 🔴 화면 보호만 본다. 등록 경로(listingPrice · 채널 어댑터)는 이 파일의 대상이 아니다.
 */
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PriceEditor } from "../PriceEditor";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { COST_SOURCE_UNVERIFIED_NOTE } from "../mi-same-candidates";
import {
  RECOMMENDED_PRICE_WITHHELD_COPY,
  deriveCostVerification,
  recommendedPriceGate,
  type CostVerification,
} from "../price-axis-status";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";

const COST = { landedCostKrw: 80_000 };

describe("A. owner — 긍정 증거가 있을 때만 verified", () => {
  it("A-1 응답 없음(로딩·오류) → null", () => {
    expect(deriveCostVerification(null)).toBeNull();
    expect(deriveCostVerification(undefined)).toBeNull();
  });
  it("A-2 원본 가격 미검증 → verified=false · 사유 보존", () => {
    expect(
      deriveCostVerification({ snapshotId: "s1", currentPrice: { costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED" }, cost: COST }),
    ).toEqual({ snapshotId: "s1", verified: false, reason: "SOURCE_PRICE_NOT_VERIFIED" });
  });
  it("A-3 사유 칸이 없는 구버전 응답(undefined) → 증거 아님", () => {
    expect(deriveCostVerification({ snapshotId: "s1", currentPrice: {}, cost: COST })?.verified).toBe(false);
  });
  it("A-4 사유 null 이어도 MI 가 원가를 계산하지 않았으면(cost null) → 증거 아님", () => {
    expect(deriveCostVerification({ snapshotId: "s1", currentPrice: { costUnresolvedReason: null }, cost: null })).toEqual({
      snapshotId: "s1",
      verified: false,
      reason: "COST_UNRESOLVED",
    });
  });
  it("A-5 상품 id 가 없는 응답 → 증거 아님(어느 상품 것인지 모른다)", () => {
    expect(deriveCostVerification({ currentPrice: { costUnresolvedReason: null }, cost: COST })?.verified).toBe(false);
  });
  it("A-6 사유 null + 원가 계산됨 + 상품 id → verified", () => {
    expect(deriveCostVerification({ snapshotId: "s1", currentPrice: { costUnresolvedReason: null }, cost: COST })).toEqual({
      snapshotId: "s1",
      verified: true,
      reason: null,
    });
  });
  it("A-7 게이트 — SHOW 는 «같은 상품 + verified» 하나뿐", () => {
    const ok: CostVerification = { snapshotId: "s1", verified: true, reason: null };
    expect(recommendedPriceGate(ok, "s1")).toBe("SHOW");
    expect(recommendedPriceGate(ok, "s2")).toBe("PENDING");
    expect(recommendedPriceGate(ok, null)).toBe("PENDING");
    expect(recommendedPriceGate(null, "s1")).toBe("PENDING");
    expect(recommendedPriceGate({ snapshotId: "s1", verified: false, reason: "SOURCE_PRICE_NOT_VERIFIED" }, "s1")).toBe(
      "SOURCE_PRICE_NOT_VERIFIED",
    );
    expect(recommendedPriceGate({ snapshotId: "s1", verified: false, reason: "COST_UNRESOLVED" }, "s1")).toBe(
      "COST_UNRESOLVED",
    );
  });
});

describe("B. 상태 순서 — 상품 전환 · 늦은 응답 · 오류", () => {
  const verifiedFor = (id: string) =>
    deriveCostVerification({ snapshotId: id, currentPrice: { costUnresolvedReason: null }, cost: COST });

  it("B-1 상품 A(확인됨) → 상품 B 로 이동, B 응답 전에는 A 의 결과가 남아 있어도 숨김", () => {
    expect(recommendedPriceGate(verifiedFor("A"), "A")).toBe("SHOW");
    expect(recommendedPriceGate(verifiedFor("A"), "B")).toBe("PENDING");
  });
  it("B-2 B 응답이 늦게 도착하면 그때 SHOW", () => {
    expect(recommendedPriceGate(verifiedFor("B"), "B")).toBe("SHOW");
  });
  it("B-3 B 조회 실패(응답 null) → 숨김", () => {
    expect(recommendedPriceGate(deriveCostVerification(null), "B")).toBe("PENDING");
  });
  it("B-4 B 로 넘어간 뒤 A 의 성공 응답이 늦게 도착 → 숨김", () => {
    expect(recommendedPriceGate(verifiedFor("A"), "B")).toBe("PENDING");
  });
  it("B-5 B 가 원가 미검증으로 도착 → 숨김(국내 시장가 유무와 무관)", () => {
    const v = deriveCostVerification({ snapshotId: "B", currentPrice: { costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED" }, cost: null });
    expect(recommendedPriceGate(v, "B")).toBe("SOURCE_PRICE_NOT_VERIFIED");
  });
});

function render(node: ReturnType<typeof createElement>) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act(() => {
    createRoot(host).render(node);
  });
  return host;
}
const product = (over: Record<string, unknown> = {}) =>
  ({ priceValidity: "VALID", priceOverrideKrw: null, ...over }) as never;

describe("C. 판매가격 편집기 — 게이트가 닫히면 A 와 적용 버튼이 없고 셀러 입력칸만 남는다", () => {
  for (const gate of ["PENDING", "SOURCE_PRICE_NOT_VERIFIED", "COST_UNRESOLVED"] as const) {
    it(`C-1 ${gate} — 권장가 행·적용 버튼·A 금액이 없다`, () => {
      const onUpdate = vi.fn();
      const h = render(
        createElement(PriceEditor, {
          product: product(),
          recommendedPriceKrw: null,
          recommendedPriceGate: gate,
          onUpdateSalePriceKrw: onUpdate,
        }),
      );
      expect(h.querySelector('[data-testid="price-editor-recommendation-withheld"]')).not.toBeNull();
      /** 안내 문장을 뺀 나머지 화면에 권장가 행이 없다(안내 문장은 「표시하지 않는다」를 말한다) */
      const note = h.querySelector('[data-testid="price-editor-withheld-note"]')?.textContent ?? "";
      const rest = (h.textContent ?? "").replace(note, "");
      expect(rest).not.toContain("권장 판매가격");
      expect(rest).not.toMatch(/\d{1,3},\d{3}/);
      expect(h.textContent).not.toContain("최종 판매가격에 적용");
      expect(h.querySelectorAll("button").length).toBe(0);
      expect(h.querySelector('[data-testid="price-editor-withheld-note"]')?.textContent).toBe(
        RECOMMENDED_PRICE_WITHHELD_COPY[gate],
      );
      /** 입력칸은 비어 있다 — 0 이나 A 로 채우지 않는다 */
      expect((h.querySelector("input") as HTMLInputElement).value).toBe("");
    });
  }

  it("C-2 원본 가격 미검증 문장은 승인된 기존 문장 그대로다(사본 0)", () => {
    expect(RECOMMENDED_PRICE_WITHHELD_COPY.SOURCE_PRICE_NOT_VERIFIED).toBe(COST_SOURCE_UNVERIFIED_NOTE);
  });

  it("C-3 셀러가 이미 정한 최종 판매가격은 그대로 보인다(셀러 입력 provenance 보존)", () => {
    const h = render(
      createElement(PriceEditor, {
        product: product({ priceOverrideKrw: { value: 99_000, source: "USER_EDITED", confidence: 1 } }),
        recommendedPriceKrw: null,
        recommendedPriceGate: "SOURCE_PRICE_NOT_VERIFIED",
        onUpdateSalePriceKrw: () => {},
      }),
    );
    expect((h.querySelector("input") as HTMLInputElement).value).toBe("99000");
  });

  it("C-4 빈칸·0·숫자 아님은 저장하지 않는다(빈칸이 0원 판매가가 되지 않는다)", () => {
    const onUpdate = vi.fn();
    const h = render(
      createElement(PriceEditor, {
        product: product(),
        recommendedPriceKrw: null,
        recommendedPriceGate: "PENDING",
        onUpdateSalePriceKrw: onUpdate,
      }),
    );
    const input = h.querySelector("input") as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    for (const v of ["0", "abc", " "]) {
      act(() => {
        setValue.call(input, v);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      act(() => {
        input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
    }
    expect(onUpdate).not.toHaveBeenCalled();
    act(() => {
      setValue.call(input, "88000");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(onUpdate).toHaveBeenCalledWith(88_000);
  });

  it("C-5 게이트를 안 넘기면(SHOW 기본) 기존 화면 그대로 — 권장가·적용 버튼", () => {
    const h = render(
      createElement(PriceEditor, { product: product(), recommendedPriceKrw: 101_000, onUpdateSalePriceKrw: () => {} }),
    );
    expect(h.textContent).toContain("권장 판매가격");
    expect(h.textContent).toContain("101,000");
    expect(h.textContent).toContain("최종 판매가격에 적용");
  });

  it("C-6 원본 가격 자체가 VALID 가 아니면 기존 「원본 가격 확인 불가」 분기 그대로", () => {
    const h = render(
      createElement(PriceEditor, {
        product: product({ priceValidity: "MISSING" }),
        recommendedPriceKrw: null,
        recommendedPriceGate: "PENDING",
        onUpdateSalePriceKrw: () => {},
      }),
    );
    expect(h.querySelector('[data-testid="price-editor-recommendation-withheld"]')).toBeNull();
    expect(h.textContent).toContain("원본 상품 가격을 확인할 수 없어");
  });
});

describe("C'. 시장 판매 판단 — A 가 null 이면 권장가와 적용 버튼이 서지 않는다", () => {
  it("C'-1 recommendedPriceKrw null → 권장가 블록·적용 버튼 없음", () => {
    const row = {
      domain: "sc.com", discoveredUrl: "https://sc.com/1", title: "T", imageUrl: null, soldOut: false,
      matchTruth: "EXACT_IDENTIFIER", crossSellerVerdict: "SAME", priceStatus: "VERIFIED_CURRENT", confidence: 0.9,
      matchReasons: [], crossSellerBlockers: [], crossSellerConflicts: [], market: "OVERSEAS", priceAmount: 37, priceCurrency: "GBP",
    } as unknown as GeminiTransientRow;
    const h = render(
      createElement(MarketPriceComparison, {
        rows: [row],
        recommendedPriceKrw: null,
        costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED",
        onApplyRecommendedPrice: undefined,
      } as never),
    );
    expect(h.querySelector('[data-testid="market-recommended-price"]')).toBeNull();
    expect(h.querySelector('[data-testid="market-cost-unresolved"]')?.textContent).toBe(COST_SOURCE_UNVERIFIED_NOTE);
  });
});

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (p: string) => strip(readFileSync(join(__dirname, p), "utf8"));

describe("D. 배선 — 가드는 A 변수 «안» 에 있고 네 자리가 그 변수를 쓴다", () => {
  const ws = read("../../CommerceWorkspace.tsx");
  const panel = read("../DomesticPriceIntelligencePanel.tsx");
  const memoStart = ws.indexOf("const recommendedPriceKrw = useMemo(");
  const memo = ws.slice(memoStart, ws.indexOf(");", ws.indexOf("[product, exchangeRates, priceRoundingUnit, recommendedPriceGateState]", memoStart)));

  it("D-1 게이트가 SHOW 가 아니면 resolveListingPrice 를 부르기 «전» 에 null", () => {
    expect(memoStart).toBeGreaterThan(-1);
    const gate = memo.indexOf('recommendedPriceGateState !== "SHOW"');
    const calc = memo.indexOf("resolveListingPrice(");
    expect(gate).toBeGreaterThan(-1);
    expect(calc).toBeGreaterThan(gate);
    expect(memo).toContain("[product, exchangeRates, priceRoundingUnit, recommendedPriceGateState]");
  });

  it("D-2 게이트 입력은 패널의 costVerification 과 현재 snapshotId", () => {
    expect(ws).toContain("recommendedPriceGate(marketComparison?.costVerification ?? null, snapshotId ?? null)");
    expect(panel).toContain("costVerification: deriveCostVerification(data ?? null)");
    expect(panel).toContain("data?.snapshotId,");
    expect(panel).toContain("data?.cost,");
  });

  it("D-3 A 를 다시 만드는 다른 경로가 없다 — `priceOverrideKrw: null` 계산은 게이트 안의 하나뿐", () => {
    expect((ws.match(/priceOverrideKrw: null/g) ?? []).length).toBe(1);
  });

  it("D-4 요약 · 결론 · 편집기가 같은 변수 하나를 받고, 적용 버튼도 그 변수다", () => {
    expect((ws.match(/recommendedPriceKrw=\{recommendedPriceKrw\}/g) ?? []).length).toBe(3);
    expect((ws.match(/recommendedPriceKrw=\{/g) ?? []).length).toBe(3);
    expect(ws).toContain("recommendedPriceKrw != null ? () => updateSalePriceKrw(recommendedPriceKrw) : undefined");
    expect(ws).toContain("recommendedPriceGate={recommendedPriceGateState}");
  });
});
