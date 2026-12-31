// @vitest-environment jsdom
/**
 * MI-DOMESTIC-VIEW-02(CPO 2026-12-31) — PR #114 후속 표시 보완.
 * ① 30일 초과 가격은 「과거 확인 가격 · 현재 가격 확인 필요」로 먼저 말하고, 다른 사유를 숨기지 않는다.
 * ② 가격 비교 포함 판매처의 판매 상태는 저장 관측값(price_observations.sold_out)이 있을 때만 말한다.
 * 🔴 표시 전용 — 가격 집계·적격성·Identity·DB 변경 0. 네트워크 0.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { summarizeDomesticMarketSplit, type PriceObservationRecord } from "@commerce/pricing";
import {
  buildDomesticComparisonView,
  DOMESTIC_SELLER_STATUS_TEXT,
  type DomesticFacts,
  type JudgementSummaryInput,
} from "../judgement-summary";
import { ProductJudgementSummary } from "../ProductJudgementSummary";
import { DOMESTIC_PRICE_FRESHNESS_DAYS } from "../../../api/price-history/_lib/domestic-price-freshness";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse("2026-12-31T00:00:00Z");
const DAY = 86_400_000;
const at = (daysAgo: number, extraMs = 0) => new Date(NOW - daysAgo * DAY - extraMs).toISOString();
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (rel: string) => strip(readFileSync(path.resolve(__dirname, rel), "utf8"));
const facts = (over: Partial<DomesticFacts>): DomesticFacts => ({ includedCount: 0, lowestKrw: null, basis: "NONE", excluded: [], withoutPrice: [], included: [], ...over });

describe("F — 가격 freshness 표시(30일 정책 owner 그대로)", () => {
  it("F-1 c27d4727 deuxbebe — 10-29 가격 + 품번 미확인 → 과거 가격을 먼저, 검토 필요도 함께", () => {
    const v = buildDomesticComparisonView(
      facts({ excluded: [{ domain: "deuxbebe.com", reason: "BASIS_AXIS_SCORE", priceKrw: 117000, checkedAt: "2026-10-29T03:00:00Z" }] }),
      NOW,
    )!;
    expect(v.rows[0].statuses).toEqual(["STALE", "REVIEW"]);
    expect(v.rows[0].labels).toEqual(["과거 확인 가격 · 현재 가격 확인 필요", "동일상품 검토 필요(품번 미확인 · 판매자 확인 전)"]);
    expect([v.pricedCount, v.stalePriceCount, v.reviewCount]).toEqual([0, 1, 1]);
  });
  it("F-2 경계 — 정확히 30일은 현재 가격 · 30일+1ms 는 과거 가격", () => {
    expect(DOMESTIC_PRICE_FRESHNESS_DAYS).toBe(30);
    const row = (checkedAt: string) =>
      buildDomesticComparisonView(facts({ excluded: [{ domain: "a.kr", reason: "BASIS_AXIS_SCORE", priceKrw: 1000, checkedAt }] }), NOW)!.rows[0].statuses;
    expect(row(at(30))).toEqual(["REVIEW"]);
    expect(row(at(30, 1))).toEqual(["STALE", "REVIEW"]);
  });
  it("F-3 서버 사유가 STALE 이면 과거 가격 하나만(중복 0 · 정책 제외로 오분류 0)", () => {
    const v = buildDomesticComparisonView(facts({ excluded: [{ domain: "a.kr", reason: "STALE_OVER_30_DAYS", priceKrw: 1000, checkedAt: at(40) }] }), NOW)!;
    expect(v.rows[0].statuses).toEqual(["STALE"]);
  });
  it("F-4 우선순위 — 유효기간 → 접근 제한 → 가격 확인 실패 → 검토 필요 · 문장은 CPO 지시 그대로", () => {
    expect(DOMESTIC_SELLER_STATUS_TEXT.STALE).toBe("과거 확인 가격 · 현재 가격 확인 필요");
    expect(DOMESTIC_SELLER_STATUS_TEXT.ACCESS_BLOCKED).toBe("판매처 접근 제한");
    expect(DOMESTIC_SELLER_STATUS_TEXT.NO_PRICE).toBe("가격 확인 실패");
    expect(DOMESTIC_SELLER_STATUS_TEXT.REVIEW).toBe("동일상품 검토 필요");
    const v = buildDomesticComparisonView(facts({ excluded: [{ domain: "a.kr", reason: "NOT_SAME_VERDICT", priceKrw: null }] }), NOW)!;
    expect(v.rows[0].statuses).toEqual(["NO_PRICE", "REVIEW"]);
  });
  it("F-5 정책 제외 + 과거 가격도 함께", () => {
    const v = buildDomesticComparisonView(facts({ excluded: [{ domain: "posty.kr", reason: "NOT_REGISTERED", priceKrw: 68400, checkedAt: at(45) }] }), NOW)!;
    expect(v.rows[0].labels).toEqual(["과거 확인 가격 · 현재 가격 확인 필요", "정책상 가격 비교 제외(등록부 외 판매처)"]);
  });
  it("F-6 네 케이스 — 후보 없음 · 가격 없음 · 집계 제외 · 집계 포함", () => {
    expect(buildDomesticComparisonView(facts({}), NOW)).toBeNull();
    expect(buildDomesticComparisonView(facts({ withoutPrice: [{ domain: "x.kr", state: "NO_PRICE" }] }), NOW)!.rows[0].labels).toEqual(["가격 확인 실패"]);
    expect(buildDomesticComparisonView(facts({ excluded: [{ domain: "p.kr", reason: "NOT_REGISTERED", priceKrw: 1, checkedAt: at(1) }] }), NOW)!.pricedCount).toBe(1);
    const inc = buildDomesticComparisonView(
      facts({ includedCount: 1, lowestKrw: 88000, basis: "EXACT", included: [{ mallName: "도노키즈", priceKrw: 88000, productUrl: null, checkedAt: at(4), soldOut: false }] }),
      NOW,
    )!;
    expect([inc.pricedCount, inc.includedCount, inc.lowestKrw]).toEqual([1, 1, 88000]);
  });
});

describe("S — 판매 상태 데이터 출처(저장 관측값만)", () => {
  const rec = (over: Partial<PriceObservationRecord>): PriceObservationRecord =>
    ({
      source: "DOMESTIC_SHOP",
      sourceLabel: "도노키즈",
      sourceProductUrl: "https://donokids.com/p/1",
      sourceRefId: "s1",
      priceKrw: 88000,
      salePriceKrw: null,
      originalPriceKrw: null,
      soldOut: false,
      checkedAt: at(3),
      marketCode: null,
      ...over,
    }) as PriceObservationRecord;
  it("S-1 집계 표본(sampleListings)이 관측의 판매 상태를 그대로 싣는다 — false/null 구분", () => {
    const split = summarizeDomesticMarketSplit([rec({}), rec({ sourceLabel: "B", sourceProductUrl: "https://b.kr/1", sourceRefId: "s2", priceKrw: 90000, soldOut: null })], []);
    expect(split.resolved.sampleListings.map((l) => l.soldOut)).toEqual([false, null]);
  });
  it("S-2 패널이 그 값을 표시 계층에 넘긴다(추정 없이 ?? null)", () => {
    expect(read("../DomesticPriceIntelligencePanel.tsx")).toContain("soldOut: l.soldOut ?? null,");
  });
});

describe("R — 마운트 DOM", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  const render = (d: DomesticFacts) =>
    act(() =>
      root.render(createElement(ProductJudgementSummary, { verdictLabel: "확인 중", verdictCode: null, domestic: null, overseas: null, domesticFacts: d } as unknown as JudgementSummaryInput)),
    );
  it("R-1 과거 가격과 검토 필요가 한 줄에 함께 서고 수에 「과거 확인 가격」이 선다", () => {
    render(
      facts({
        excluded: [{ domain: "deuxbebe.com", reason: "BASIS_AXIS_SCORE", priceKrw: 117000, checkedAt: new Date(Date.now() - 63 * DAY).toISOString() }],
        withoutPrice: [{ domain: "littleluna.co.kr", state: "ACCESS_BLOCKED" }],
      }),
    );
    const counts = container.querySelector('[data-testid="domestic-comparison-counts"]')!.textContent!;
    expect(counts).toBe("국내 동일상품 비교 — 확보한 후보 2곳 · 가격 확인 0곳 · 가격 비교 포함 0곳 · 과거 확인 가격 1곳 · 가격 확인 불가 1곳 · 검토 필요 1곳");
    const labels = [...container.querySelectorAll('[data-testid="domestic-seller-labels"]')].map((x) => x.textContent);
    expect(labels).toEqual(["과거 확인 가격 · 현재 가격 확인 필요 · 동일상품 검토 필요(품번 미확인 · 판매자 확인 전)", "판매처 접근 제한"]);
  });
  it("R-2 포함 판매처 — 저장값 false 면 「판매중」, 없으면 「판매 상태 확인 안 됨」", () => {
    render(
      facts({
        includedCount: 2,
        lowestKrw: 88000,
        basis: "EXACT",
        included: [
          { mallName: "A", priceKrw: 88000, productUrl: null, checkedAt: new Date().toISOString(), soldOut: false },
          { mallName: "B", priceKrw: 90000, productUrl: null, checkedAt: new Date().toISOString(), soldOut: null },
        ],
      }),
    );
    const rows = [...container.querySelectorAll('[data-testid="domestic-seller-row"]')].map((r) => r.textContent!);
    expect(rows[0]).toContain("· 판매중 —");
    expect(rows[1]).toContain("· 판매 상태 확인 안 됨 —");
  });
});
