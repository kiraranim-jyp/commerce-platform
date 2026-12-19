/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SNAPSHOT_ID } from "./seller-surface-composition";
import { DomesticPriceIntelligencePanel } from "../DomesticPriceIntelligencePanel";
import { productionData } from "./product-tab-composition";
import type { PriceHistoryResponse } from "../DomesticPriceIntelligencePanel";
import { OverseasCostReviewView } from "../OverseasCostReviewView";
import {
  evaluateOverseasSourcing,
  type CostLine,
  type CostQuote,
  type SourcingCandidateInput,
  type SourcingCostResult,
} from "@/app/api/price-history/_lib/overseas-sourcing-cost";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS MI SPRINT 7 — 소싱 결과 화면(마운트 DOM)
 * ════════════════════════════════════════════════════════════════════════════════
 * 입력은 운영 평가기(`evaluateOverseasSourcing`)가 «실제로 낸» 결과다 — 화면용 가짜 모양을 손으로 만들지 않는다.
 * 🔴 판매처 이름은 테스트용 도메인이다(영구 제외 브랜드 미사용).
 */

const AT = "2026-12-17T00:00:00.000Z";
const RATE = 1800;
const line = (amountKrw: number | null, status: CostLine["status"], basis = "t"): CostLine => ({ amountKrw, status, basis });

/** 운영 MI 와 같은 모양 — 관세·부가세·수수료는 근거 없음(KIDS 현행 정책). */
const kidsQuote = (amount: number): CostQuote => ({
  productKrw: amount * RATE,
  isRateEstimate: false,
  lines: {
    product: line(amount * RATE, "ACTUAL"),
    shipping: line(15000, "ESTIMATED", "셀러 기본 배송비"),
    customsDuty: line(null, "UNKNOWN", "관세 계산 불가"),
    importVat: line(null, "UNKNOWN", "부가세 계산 불가"),
    paymentFxFee: line(null, "UNKNOWN", "근거 없음"),
    agencyFee: line(null, "UNKNOWN", "구매 방식 미확정"),
  },
});
/** 6항목이 모두 금액을 가진 경우(규칙 확인용). */
const fullQuote = (amount: number): CostQuote => ({
  ...kidsQuote(amount),
  lines: {
    ...kidsQuote(amount).lines,
    customsDuty: line(Math.round(amount * RATE * 0.05), "ESTIMATED"),
    importVat: line(Math.round(amount * RATE * 0.1), "ESTIMATED"),
    paymentFxFee: line(Math.round(amount * RATE * 0.01), "ESTIMATED"),
    agencyFee: line(0, "SELLER_PROVIDED", "직구"),
  },
});

const cand = (over: Partial<SourcingCandidateInput>): SourcingCandidateInput => ({
  domain: "a.test", url: "https://a.test/p", market: "OVERSEAS", currency: "GBP", amount: 30,
  verdict: "SAME", aggregationBasis: "CODE_CONFIRMED", priceTier: "EXACT", priceStatus: "VERIFIED_CURRENT",
  blockers: [], soldOut: false, sizes: ["2-3 Years", "4-5 Years"], ...over,
});
const origin = { url: "https://origin.test/p", currency: "GBP", amount: 37, costComputable: true, soldOut: false, sizes: ["2-3 yrs"] };
const sample = (quote: (a: number) => CostQuote): SourcingCostResult =>
  evaluateOverseasSourcing({
    origin,
    candidates: [
      cand({}),
      cand({ domain: "b.test", url: "https://b.test/p", soldOut: null }),
      cand({ domain: "c.test", url: "https://c.test/p", sizes: null }),
      cand({ domain: "d.test", url: "https://d.test/p", verdict: "PRESUMED_SAME" }),
    ],
    quote,
    observedAt: AT,
  });

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // @ts-expect-error — act() 환경 플래그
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
const render = async (s: SourcingCostResult | null) => {
  await act(async () => root.render(createElement(OverseasCostReviewView, { review: s })));
};
const q = (sel: string) => [...container.querySelectorAll(sel)] as HTMLElement[];
const text = () => container.textContent ?? "";

describe("V — 분류·사이즈·비용 표시", () => {
  it("V-1 공식·참고·제외가 갈라진다 · 제외 목록에 참고 후보가 다시 서지 않는다", async () => {
    await render(sample(kidsQuote));
    const ids = (sel: string) => q(`${sel} [data-testid="cost-review-option"] a, ${sel} [data-testid="cost-review-excluded-row"]`).map((e) => e.textContent?.split(" ")[0]);
    expect(ids('[data-testid="cost-review-official"]')).toEqual(["origin.test", "a.test"]);
    expect(ids('[data-testid="cost-review-reference"]')).toEqual(["b.test", "c.test"]);
    expect(q('[data-testid="cost-review-excluded-row"]').map((e) => e.dataset.reason)).toEqual(["IDENTITY_NOT_SAME"]);
    expect(q('[data-testid="cost-review-reference-reason"]').map((e) => e.textContent)).toEqual(["참고 사유: 재고 미확인", "참고 사유: 사이즈 호환 미확인"]);
  });

  it("V-2 사이즈: 원본·후보 원문과 판정을 보여주고, 없으면 「미확인」 — 호환으로 쓰지 않는다", async () => {
    await render(sample(kidsQuote));
    const sizes = q('[data-testid="cost-review-size"]').map((e) => e.textContent);
    expect(sizes[1]).toContain("원본 2-3 yrs / 이 판매처 2-3 Years · 4-5 Years");
    expect(sizes[1]).toContain("원본과 같은 사이즈 표기가 있음");
    const c = q('[data-testid="cost-review-reference"] [data-testid="cost-review-option"]')[1]!;
    expect(c.querySelector('[data-testid="cost-review-size"]')!.textContent).toContain("이 판매처 미확인");
    expect(c.querySelector('[data-testid="cost-review-size-verdict"]')!.textContent).toBe("사이즈 미확인");
  });

  it("V-3 비용 6항목이 각각 서고 금액 없는 항목은 「금액 없음」 — 0원으로 쓰지 않는다", async () => {
    await render(sample(kidsQuote));
    const rows = q('[data-testid="cost-review-official"] [data-testid="cost-review-option"]')[1]!.querySelectorAll('[data-testid="cost-review-cost-line"]');
    expect([...rows].map((r) => (r as HTMLElement).dataset.line)).toEqual(["product", "shipping", "customsDuty", "importVat", "paymentFxFee", "agencyFee"]);
    const byLine = Object.fromEntries([...rows].map((r) => [(r as HTMLElement).dataset.line, r.textContent]));
    expect(byLine.product).toContain("실제 확인");
    expect(byLine.shipping).toContain("추정");
    for (const k of ["customsDuty", "importVat", "paymentFxFee", "agencyFee"]) {
      expect(byLine[k]).toContain("금액 없음");
      expect(byLine[k]).toContain("근거 없음");
      expect(byLine[k]).not.toMatch(/₩0\b/);
    }
  });

  it("V-4 도착원가 미산출 — 사유(확인 안 된 항목)와 부분 비용을 쓰고, 최저 소싱처·절감을 말하지 않는다", async () => {
    await render(sample(kidsQuote));
    expect(q('[data-testid="cost-review-landed"]')).toHaveLength(0);
    const miss = q('[data-testid="cost-review-landed-missing"]')[0]!.textContent!;
    expect(miss).toContain("확인 안 된 항목: 관세 · 부가세 · 결제·환전 수수료 · 구매대행 수수료");
    expect(miss).toContain("부분 비용(상품가+배송비만)");
    expect(q('[data-testid="cost-review-conclusion"]')[0]!.textContent).toContain("확정할 수 없습니다");
    expect(text()).not.toMatch(/가장 낮은 곳|낮음|절감|최저 소싱처/);
  });

  it("V-5 6항목이 모두 금액을 가질 때만 도착원가와 비교 결론을 쓴다", async () => {
    await render(sample(fullQuote));
    expect(q('[data-testid="cost-review-landed"]').length).toBeGreaterThan(0);
    expect(q('[data-testid="cost-review-landed"]')[0]!.textContent).toContain("추정 포함");
    expect(q('[data-testid="cost-review-conclusion"]')[0]!.textContent).toContain("가장 낮은 곳: a.test");
  });

  it("V-6 기록 기준임을 적고 기본은 접혀 있다 · 값이 없으면 아무것도 렌더하지 않는다", async () => {
    await render(sample(kidsQuote));
    const d = q('[data-testid="cost-review-result"]')[0] as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(q('[data-testid="cost-review-scope"]')[0]!.textContent).toContain("저장된 수집 기록 기준");
    expect(q('[data-testid="cost-review-scope"]')[0]!.textContent).toContain("현재 가격·재고를 다시 확인한 값이 아닙니다");
    await render(null);
    expect(container.innerHTML).toBe("");
  });
});

describe("V7 — 화면 문구", () => {
  it("V-7 화면 문구에 「소싱」이 없다(WU-058 「소싱 단계 제거」 가드와 같은 기준 · 표시 데이터 있음)", async () => {
    await render(sample(kidsQuote));
    expect(text().length).toBeGreaterThan(0);
    expect(text()).not.toMatch(/소싱/);
  });
});

describe("M — 운영 배선: 실제 패널(HIDDEN) → 콜백 → Workspace", () => {
  function stubFetch(data: PriceHistoryResponse): void {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: unknown) => {
        const url = String(input);
        if (url === `/api/price-history/${SNAPSHOT_ID}`) return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
        if (url.startsWith("/api/domestic-price-sources/links")) return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, links: [] }) });
        if (url.includes("/alerts")) return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, alerts: [] }) });
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
      }),
    );
  }
  async function mountPanel(data: PriceHistoryResponse) {
    stubFetch(data);
    const got: (SourcingCostResult | null)[] = [];
    await act(async () =>
      root.render(
        createElement(DomesticPriceIntelligencePanel, {
          snapshotId: SNAPSHOT_ID,
          presentation: "HIDDEN",
          onOverseasCostReviewChange: (v: SourcingCostResult | null) => got.push(v),
        } as Parameters<typeof DomesticPriceIntelligencePanel>[0]),
      ),
    );
    for (let i = 0; i < 5; i += 1) await act(async () => Promise.resolve());
    return got;
  }

  it("M-1 운영과 같은 HIDDEN 패널이 GET 응답의 sourcingCost 를 가공 없이 올린다(패널 자신은 아무것도 그리지 않는다)", async () => {
    const s = sample(kidsQuote);
    const got = await mountPanel({ ...productionData(), sourcingCost: s });
    expect(got.at(-1)).toEqual(s);
    expect(q('[data-testid="cost-review-result"]')).toHaveLength(0);
  });

  it("M-2 구버전 응답(칸 없음)이면 null 을 올린다 — 받는 쪽은 구역을 그리지 않는다", async () => {
    const got = await mountPanel(productionData());
    expect(got.at(-1)).toBeNull();
  });

  it("M-3 재조회: 같은 GET 응답을 다시 받으면 화면 결과가 처음과 같다", async () => {
    const s = sample(kidsQuote);
    await render(s);
    const first = container.innerHTML;
    await render(JSON.parse(JSON.stringify(s)));
    expect(container.innerHTML).toBe(first);
  });

  const W = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  it("M-4 Workspace 가 콜백을 받아 state 로 들고 시장 판단 영역 아래에 그린다", () => {
    expect(W).toMatch(/const \[overseasCostReview, setOverseasCostReview\] = useState<OverseasCostReview \| null>\(null\);/);
    expect(W).toMatch(/onOverseasCostReviewChange=\{setOverseasCostReview\}/);
    expect(W).toMatch(/<OverseasCostReviewView review=\{overseasCostReview\} \/>/);
    /** WU-058 가드와 같은 조건 — Workspace 에 `sourcing` 단어를 들이지 않았다. */
    expect(W).not.toMatch(/sourcing/i);
    expect(W.indexOf("<OverseasCostReviewView")).toBeGreaterThan(W.indexOf("<MarketPriceComparison"));
  });
});
