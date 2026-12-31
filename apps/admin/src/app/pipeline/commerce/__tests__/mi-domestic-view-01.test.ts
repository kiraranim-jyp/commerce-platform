// @vitest-environment jsdom
/**
 * MI-DOMESTIC-VIEW-01(CPO 2026-12-31) — «국내 동일상품 비교» 판매처별 보기.
 * 확보한 후보 전체와 실제 가격 비교 대상을 가르고, 판매처마다 가격·확인 시점·판매 상태·사유를 보여준다.
 * 사례는 Production 상품(b573a11c · c27d4727 · 1b480412)의 모양 그대로다. 집계·판정 계산 변경 0. 네트워크 0.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildDecisionCard,
  buildDomesticComparisonView,
  DOMESTIC_SELLER_STATUS_TEXT,
  sellerStockText,
  type DomesticFacts,
  type JudgementSummaryInput,
} from "../judgement-summary";
import { ProductJudgementSummary } from "../ProductJudgementSummary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 관측 시각은 «지금» 기준 상대값이다 — 30일 정책이 시간이 지나도 같은 판정을 내게 한다. */
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (rel: string) => strip(readFileSync(path.resolve(__dirname, rel), "utf8"));

/** b573a11c — 포함 0 · 가격 있는 제외 3(등록부 외 2 · 판매자 확인 전 1). */
const B573: DomesticFacts = {
  includedCount: 0,
  lowestKrw: null,
  basis: "NONE",
  excluded: [
    { domain: "posty.kr", reason: "NOT_REGISTERED", url: "https://posty.kr/p/1", priceKrw: 68400, checkedAt: daysAgo(7), soldOut: false },
    { domain: "donokids.com", reason: "BASIS_AXIS_SCORE", url: "https://donokids.com/p/2", priceKrw: 88000, checkedAt: daysAgo(5), soldOut: null },
    { domain: "beaumonde.co.kr", reason: "NOT_REGISTERED", url: null, priceKrw: 61600, checkedAt: null, soldOut: null },
  ],
  withoutPrice: [],
  included: [],
};
/** c27d4727 — 포함 0 · 제외 1 · 접근 제한 1. */
const C27: DomesticFacts = {
  includedCount: 0,
  lowestKrw: null,
  basis: "NONE",
  excluded: [{ domain: "donokids.com", reason: "BASIS_AXIS_SCORE", priceKrw: 138000, checkedAt: daysAgo(8) }],
  withoutPrice: [{ domain: "littleluna.co.kr", state: "ACCESS_BLOCKED", url: "https://littleluna.co.kr/p/3" }],
  included: [],
};
/** 1b480412 — 포함 1(₩88,000). */
const B148: DomesticFacts = {
  includedCount: 1,
  lowestKrw: 88000,
  basis: "EXACT",
  excluded: [],
  withoutPrice: [],
  included: [{ mallName: "도노키즈", priceKrw: 88000, productUrl: "https://donokids.com/p/9", checkedAt: daysAgo(5) }],
};

describe("V — 판매처별 분류(서버 목록을 가르기만 한다)", () => {
  it("V-1 후보가 하나도 없으면 블록을 세우지 않는다(카드가 「찾지 못했습니다」를 말한다)", () => {
    expect(buildDomesticComparisonView({ includedCount: 0, lowestKrw: null, basis: "NONE", excluded: [], withoutPrice: [] })).toBeNull();
    expect(buildDomesticComparisonView(null)).toBeNull();
  });
  it("V-2 b573a11c — 후보 3 · 가격 확인 3 · 비교 포함 0 · 검토 필요 1 · 최저가 없음", () => {
    const v = buildDomesticComparisonView(B573)!;
    expect([v.candidateCount, v.pricedCount, v.includedCount, v.unpricedCount, v.reviewCount]).toEqual([3, 3, 0, 0, 1]);
    expect(v.lowestKrw).toBeNull();
    expect(v.rows.map((r) => r.status)).toEqual(["POLICY_EXCLUDED", "REVIEW", "POLICY_EXCLUDED"]);
    expect(v.rows[0]).toMatchObject({ name: "posty.kr", priceKrw: 68400, labels: ["정책상 가격 비교 제외(등록부 외 판매처)"] });
    expect(v.rows[1].labels).toEqual(["동일상품 검토 필요(품번 미확인 · 판매자 확인 전)"]);
  });
  it("V-3 c27d4727 — 접근 제한은 「가격 확인 불가」로 센다(후보 없음 아님)", () => {
    const v = buildDomesticComparisonView(C27)!;
    expect([v.candidateCount, v.pricedCount, v.includedCount, v.unpricedCount, v.reviewCount]).toEqual([2, 1, 0, 1, 1]);
    const blocked = v.rows.find((r) => r.status === "ACCESS_BLOCKED")!;
    expect(blocked).toMatchObject({ name: "littleluna.co.kr", priceKrw: null, url: "https://littleluna.co.kr/p/3" });
  });
  it("V-4 1b480412 — 포함 판매처가 가격·URL 과 함께 서고 최저가는 서버 값 그대로", () => {
    const v = buildDomesticComparisonView(B148)!;
    expect([v.candidateCount, v.pricedCount, v.includedCount]).toEqual([1, 1, 1]);
    expect(v.lowestKrw).toBe(88000);
    expect(v.rows[0]).toMatchObject({ status: "INCLUDED", name: "도노키즈", priceKrw: 88000, labels: ["가격 비교 포함"] });
  });
  it("V-5 가격 없는 제외(관측가 null)는 「가격 확인」으로 세지 않는다 — 추정 0", () => {
    const v = buildDomesticComparisonView({ ...B573, excluded: [{ domain: "x.kr", reason: "NOT_REGISTERED", priceKrw: null }] })!;
    expect([v.pricedCount, v.unpricedCount]).toEqual([0, 1]);
  });
  it("V-6 30일 지난 가격·판정 아님도 각자 상태로 가른다", () => {
    const v = buildDomesticComparisonView({
      ...B573,
      excluded: [
        { domain: "a.kr", reason: "STALE_OVER_30_DAYS", priceKrw: 1000 },
        { domain: "b.kr", reason: "NOT_SAME_VERDICT", priceKrw: 2000 },
      ],
    })!;
    expect(v.rows.map((r) => r.status)).toEqual(["STALE", "REVIEW"]);
  });
  it("V-7 포함 판매처가 서버 표본(5)보다 많으면 남은 수를 말한다", () => {
    const v = buildDomesticComparisonView({ ...B148, includedCount: 7 })!;
    expect(v.includedNotListed).toBe(6);
  });
  it("V-8 판매 상태는 세 문장뿐 — 모르면 모른다", () => {
    expect([sellerStockText(true), sellerStockText(false), sellerStockText(null)]).toEqual(["품절", "판매중", "판매 상태 확인 안 됨"]);
  });
  it("V-9 카드 문장은 바뀌지 않는다(이 블록은 카드 «아래» 상세다)", () => {
    const input = { verdictLabel: "확인 중", verdictCode: null, domestic: null, overseas: null, domesticFacts: C27 } as unknown as JudgementSummaryInput;
    expect(buildDecisionCard(input).find((r) => r.key === "domestic")!.value).toBe(
      "후보 1곳 찾음 · 가격 비교 0곳 — 제외: 품번 미확인 · 판매자 확인 전 / 국내 동일상품 확인 · 판매처 접근 제한으로 가격 확인 불가(littleluna.co.kr)",
    );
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
      root.render(
        createElement(ProductJudgementSummary, { verdictLabel: "확인 중", verdictCode: null, domestic: null, overseas: null, domesticFacts: d } as unknown as JudgementSummaryInput),
      ),
    );

  it("R-1 c27d4727 — 수 · 최저가 없음 · 판매처별 사유가 화면에 선다", () => {
    render(C27);
    const block = container.querySelector('[data-testid="domestic-comparison"]')!;
    expect(block).not.toBeNull();
    expect(block.querySelector('[data-testid="domestic-comparison-counts"]')!.textContent).toBe(
      "국내 동일상품 비교 — 확보한 후보 2곳 · 가격 확인 1곳 · 가격 비교 포함 0곳 · 가격 확인 불가 1곳 · 검토 필요 1곳",
    );
    expect(block.querySelector('[data-testid="domestic-comparison-lowest"]')!.textContent).toContain("가격 비교에 쓸 국내 가격이 아직 없습니다");
    const rows = [...block.querySelectorAll('[data-testid="domestic-seller-row"]')].map((r) => r.textContent);
    expect(rows[0]).toContain("donokids.com · ₩138,000");
    expect(rows[0]).toContain(`${DOMESTIC_SELLER_STATUS_TEXT.REVIEW}(품번 미확인 · 판매자 확인 전)`);
    expect(DOMESTIC_SELLER_STATUS_TEXT.REVIEW).toBe("동일상품 검토 필요");
    expect(rows[1]).toContain("littleluna.co.kr · 가격 확인 안 됨");
    expect(rows[1]).toContain(DOMESTIC_SELLER_STATUS_TEXT.ACCESS_BLOCKED);
    expect(rows.join("")).not.toContain("찾지 못했습니다");
  });
  it("R-2 1b480412 — 확인된 국내 최저가와 포함 판매처 링크", () => {
    render(B148);
    expect(container.querySelector('[data-testid="domestic-comparison-lowest"]')!.textContent).toContain("확인된 국내 최저가 ₩88,000");
    const a = container.querySelector('[data-testid="domestic-seller-row"] a') as HTMLAnchorElement;
    expect(a.href).toBe("https://donokids.com/p/9");
    expect(container.querySelector('[data-testid="domestic-seller-row"]')!.getAttribute("data-status")).toBe("INCLUDED");
  });
  it("R-3 후보 0 이면 블록이 DOM 에 없다", () => {
    render({ includedCount: 0, lowestKrw: null, basis: "NONE", excluded: [], withoutPrice: [] });
    expect(container.querySelector('[data-testid="domestic-comparison"]')).toBeNull();
  });
});

describe("W — 배선(서버가 판매처별 사실을 싣는다 · 표시 전용)", () => {
  const mi = read("../../../api/price-history/_lib/market-intelligence.ts");
  const panel = read("../DomesticPriceIntelligencePanel.tsx");
  it("W-1 제외 목록에 사유를 고른 그 관측의 값(URL·가격·시점·판매 상태)을 싣는다", () => {
    expect(mi).toContain("...(domesticSameDetail.get(domain) ?? { url: null, priceKrw: null, checkedAt: null, soldOut: null })");
    expect(mi).toContain("noteDomesticSameDetail(d, record.sourceProductUrl, record.priceKrw, record.checkedAt, record.soldOut)");
  });
  it("W-2 가격 없는 링크는 URL 을 싣는다", () => {
    expect(mi).toContain("url: domesticSameWithoutPriceUrl.get(domain) ?? null");
  });
  it("W-3 패널은 포함 판매처를 서버 표본 그대로 넘긴다", () => {
    expect(panel).toMatch(/included: \(domesticCompetition\.sampleListings \?\? \[\]\)\.map/);
  });
  it("W-4 상세 기록이 집계·판정 입력으로 쓰이지 않는다(읽는 곳은 응답 한 줄뿐)", () => {
    const uses = mi.match(/domesticSameDetail\.get\(/g) ?? [];
    expect(uses.length).toBe(1);
  });
});
