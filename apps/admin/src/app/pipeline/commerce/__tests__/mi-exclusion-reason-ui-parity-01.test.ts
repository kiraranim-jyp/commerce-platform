// @vitest-environment jsdom
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * MI-EXCLUSION-REASON-UI-PARITY-01 (CPO 승인 2026-12-27)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Production(Hug 1b480412 · 2026-12-27) — 서버는 donokids.com ₩88,000 을 `BASIS_NAME_ONLY`
 * (상품명만 일치 · 판매자 확인 전 제외)로 뺐는데 화면은 기본 문구 「식별 근거가 부족해」를 적었다.
 * ⟹ 셀러가 「확인하면 반영된다」는 사실을 알 수 없었다.
 *
 * 🔴 고치는 것은 «문장» 뿐이다 — 근거 판정·집계 자격·계산·DB 는 그대로다(아래 A 가 그 불변을 잠근다).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DomesticAggregationBasis } from "@commerce/shared";
import {
  DOMESTIC_AGGREGATION_EXCLUSION_REASON,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationProvenance,
  resolveStoredLinkAggregationBasis,
} from "../../../api/price-history/_lib/domestic-price-aggregation-basis";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { MarketPriceComparison } from "../MarketPriceComparison";
import {
  SELLER_CONFIRM_OPENS_TEXT,
  domesticPriceExclusionText,
  type DomesticPriceEligibility,
} from "../mi-same-candidates";

const DEFAULT_TEXT = "식별 근거가 부족해 국내 최저가 계산에서 제외했습니다";
const ALL_BASES = Object.keys(DOMESTIC_AGGREGATION_EXCLUSION_REASON) as DomesticAggregationBasis[];
const EXCLUDED_BASES = ALL_BASES.filter((b) => !qualifiesForDomesticPriceAggregation(b));
/** 서버 사유와 화면 문구가 «같은 뜻» 인지 대조하는 핵심 어구(근거별 하나). */
const CORE_PHRASE: Record<string, string> = {
  NAME_ONLY: "상품명만 일치",
  AXIS_SCORE: "여러 특징이 일치",
  NOT_SAME: "동일상품 근거가 확인되지 않",
  SELLER_DIFFERENT: "판매자가 다른 상품으로 확정",
};
/** 판매자 확인으로 자격이 열리는 근거 — owner `domesticAggregationEligibility` 의 SELLER_CONFIRMATION_REQUIRED. */
const SELLER_OPENABLE = new Set(["NAME_ONLY", "AXIS_SCORE"]);

describe("A. 서버 사유 ↔ 화면 문구 매핑", () => {
  it("A-1 집계에서 빠지는 근거 넷 전부에 전용 문구가 있다(기본 문구로 떨어지지 않는다)", () => {
    expect(EXCLUDED_BASES.sort()).toEqual(["AXIS_SCORE", "NAME_ONLY", "NOT_SAME", "SELLER_DIFFERENT"]);
    for (const b of EXCLUDED_BASES) {
      expect(domesticPriceExclusionText(`BASIS_${b}`), b).not.toBe(DEFAULT_TEXT);
    }
  });

  it("A-2 화면 문구와 서버 사유가 같은 핵심 어구를 쓴다", () => {
    for (const b of EXCLUDED_BASES) {
      const phrase = CORE_PHRASE[b];
      expect(DOMESTIC_AGGREGATION_EXCLUSION_REASON[b], `서버 ${b}`).toContain(phrase);
      expect(domesticPriceExclusionText(`BASIS_${b}`), `화면 ${b}`).toContain(phrase);
    }
  });

  it("A-3 판매자 확인으로 열리는 근거에만 「확정하면 반영될 수 있습니다」를 붙인다", () => {
    for (const b of EXCLUDED_BASES) {
      const text = domesticPriceExclusionText(`BASIS_${b}`);
      if (SELLER_OPENABLE.has(b)) expect(text, b).toContain(SELLER_CONFIRM_OPENS_TEXT);
      else expect(text, b).not.toContain(SELLER_CONFIRM_OPENS_TEXT);
    }
  });

  it("A-4 🔴 내부 코드를 노출하지 않고, 모르는 근거는 기존 문구 그대로다", () => {
    for (const b of EXCLUDED_BASES) expect(domesticPriceExclusionText(`BASIS_${b}`)).not.toMatch(/BASIS_|[A-Z]{4,}_/);
    expect(domesticPriceExclusionText("BASIS_TEXT_ONLY")).toBe(DEFAULT_TEXT);
    expect(domesticPriceExclusionText("BASIS_toString")).toBe(DEFAULT_TEXT);
    expect(domesticPriceExclusionText("NOT_REGISTERED")).toContain("등록부에 없는 판매처");
    expect(domesticPriceExclusionText("STALE_OVER_30_DAYS")).toContain("30일");
  });
});

describe("B. 정책 불변 — 문장이 바뀌어도 자격은 그대로다", () => {
  const nameOnly = { matchTruth: "TEXT_CONFIRMED" as const, crossSellerVerdict: "SAME" as const, identityBasis: "BRAND_NAME" as const };

  it("B-1 브랜드+상품명 SAME 은 판매자 확인 전 집계 제외(NAME_ONLY)", () => {
    const b = resolveDomesticAggregationProvenance(nameOnly).basis;
    expect(b).toBe("NAME_ONLY");
    expect(qualifiesForDomesticPriceAggregation(b)).toBe(false);
  });

  it("B-2 판매자가 동일상품으로 확정하면 그때만 자격(SELLER_CONFIRMED)", () => {
    const b = resolveDomesticAggregationProvenance({ ...nameOnly, ceoConfirmedSame: true }).basis;
    expect(b).toBe("SELLER_CONFIRMED");
    expect(qualifiesForDomesticPriceAggregation(b)).toBe(true);
  });

  it("B-3 🔴 사람 DIFFERENT 가 사람 SAME 보다 먼저다", () => {
    expect(resolveDomesticAggregationProvenance({ ...nameOnly, ceoConfirmedSame: true, ceoConfirmedDifferent: true }).basis).toBe(
      "SELLER_DIFFERENT",
    );
  });

  it("B-4 재방문(저장 행) 경로도 같다 — 확인 전 NAME_ONLY · 이 스냅샷 행의 확인 후 SELLER_CONFIRMED", () => {
    expect(resolveStoredLinkAggregationBasis({ matchTruth: "TEXT_CONFIRMED", crossSellerVerdict: "SAME" })).toBe("NAME_ONLY");
    expect(
      resolveStoredLinkAggregationBasis({ matchTruth: "TEXT_CONFIRMED", crossSellerVerdict: "SAME", ceoConfirmedSame: true }),
    ).toBe("SELLER_CONFIRMED");
  });
});

const row = (over: Partial<GeminiTransientRow>): GeminiTransientRow =>
  ({
    source: "DOMESTIC_LISTING",
    domain: "a.example",
    title: "t",
    imageUrl: null,
    soldOut: null,
    discoveredUrl: "https://a.example/p/1",
    matchTruth: "TEXT_CONFIRMED",
    priceTier: "COMPARISON",
    crossSellerVerdict: "SAME",
    confidence: 1,
    matchReasons: [],
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    priceAmount: null,
    priceCurrency: null,
    priceStatus: "VERIFIED_CURRENT",
    market: "KR",
    basis: "TLD",
    ...over,
  }) as GeminiTransientRow;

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

describe("C. 화면(마운트 DOM) — Production 모양 그대로", () => {
  it("C-1 브랜드+상품명 SAME 의 제외 줄은 「상품명만 일치」와 확정 안내를 적는다", () => {
    const DK = row({
      domain: "shop-kr.example",
      discoveredUrl: "https://shop-kr.example/p/1",
      priceAmount: 88_000,
      priceCurrency: "KRW",
    });
    const ELIG: DomesticPriceEligibility = {
      eligibleUrls: [],
      excluded: [{ url: DK.discoveredUrl, domain: DK.domain, reason: "BASIS_NAME_ONLY" }],
    };
    act(() => root.render(createElement(MarketPriceComparison, { rows: [DK], domesticPriceEligibility: ELIG })));
    const ex = container.querySelector('[data-testid="price-excluded-domestic"]');
    expect(ex).not.toBeNull();
    const t = ex!.textContent ?? "";
    expect(t).toContain("₩88,000");
    expect(t).toContain("상품명만 일치");
    expect(t).toContain(SELLER_CONFIRM_OPENS_TEXT);
    expect(t).not.toContain("식별 근거가 부족");
    expect(t).not.toContain("BASIS_");
  });
});
