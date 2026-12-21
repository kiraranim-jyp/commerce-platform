import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { arrivalCostGateReason, listUnresolvedArrivalCosts } from "../arrival-cost-gate";

/**
 * WEEK-CLOSE(CPO 2026-12-21) — 필수 도착원가 하나라도 미확정이면 확정 판매 추천·마진·권장가를 내지 않는다.
 * 회귀 사례: Bobo B226AC009(795ef121 · 4e0c7f12) — 관세·수입부가세·결제환전·구매대행 UNKNOWN 인데 🟢 판매 추천 · 마진 40%.
 */
const axes = (known: boolean) => [
  { id: "DESTINATION", known: true },
  { id: "IMPORT_MODE", known },
  { id: "DELIVERY_TERMS", known },
];

describe("listUnresolvedArrivalCosts", () => {
  it("수입 상품 · 세율 없음 · 부담주체 미확인 → 네 항목 전부 미확정", () => {
    const r = listUnresolvedArrivalCosts({
      hasCost: true,
      domesticSourced: false,
      buyerImportCharge: { axes: axes(false), duty: { amountKrw: null }, vat: { amountKrw: null } },
    });
    expect(r.map((i) => i.id)).toEqual(["customsDuty", "importVat", "paymentFxFee", "agencyFee"]);
  });
  it("🔴 세액이 있어도 부담 주체(수입 형태·배송 조건)가 미확인이면 미확정이다 — 「별도」 문구로 해결 간주 금지", () => {
    const r = listUnresolvedArrivalCosts({
      hasCost: true,
      domesticSourced: false,
      buyerImportCharge: { axes: axes(false), duty: { amountKrw: 3000 }, vat: { amountKrw: 5000 } },
    });
    expect(r.find((i) => i.id === "customsDuty")?.reason).toContain("부담 주체");
    expect(r).toHaveLength(4);
  });
  it("부담 주체·세액이 확인되면 관세·부가세는 빠진다(수수료 두 항목은 수집 경로가 없어 남는다)", () => {
    const r = listUnresolvedArrivalCosts({
      hasCost: true,
      domesticSourced: false,
      buyerImportCharge: { axes: axes(true), duty: { amountKrw: 3000 }, vat: { amountKrw: 5000 } },
    });
    expect(r.map((i) => i.id)).toEqual(["paymentFxFee", "agencyFee"]);
  });
  it("대조군 — 국내 소싱(수입 없음)은 게이트가 서지 않는다", () => {
    expect(listUnresolvedArrivalCosts({ hasCost: true, domesticSourced: true, buyerImportCharge: null })).toEqual([]);
  });
  it("원가 자체가 없으면 게이트 대상이 아니다(이미 수익성 미확정)", () => {
    expect(listUnresolvedArrivalCosts({ hasCost: false, domesticSourced: false, buyerImportCharge: null })).toEqual([]);
  });
  it("사유 문장이 항목 이름을 구체적으로 적는다", () => {
    const r = listUnresolvedArrivalCosts({ hasCost: true, domesticSourced: false, buyerImportCharge: null });
    expect(arrivalCostGateReason(r)).toBe(
      "필수 도착원가 미확정: 관세 · 수입부가세 · 결제·환전 수수료 · 구매대행 수수료 — 확정 마진·권장가를 계산하지 않습니다",
    );
  });
});

describe("운영 배선(market-intelligence) — 주석 제외 소스", () => {
  const code = readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  it("게이트 입력은 기존 owner(domesticSourced · buyerImportCharge)", () => {
    expect(code).toContain("listUnresolvedArrivalCosts({ hasCost: cost != null, domesticSourced, buyerImportCharge })");
  });
  it("READY 는 NEEDS_INFO 로 낮추고 셀러 판정은 기존 매핑을 지난다", () => {
    expect(code).toContain('representativeVerdictRaw.code === "READY"');
    expect(code).toContain('code: "NEEDS_INFO" as const');
    expect(code).toContain("const sellerFacingVerdict = toSellerFacingVerdict(representativeVerdict);");
  });
  it("응답에서 확정 권장가·참고 마진을 비운다", () => {
    expect(code).toContain("recommendation: arrivalCostGated ? null : recommendation,");
    expect(code).toContain("landedCostKrw: arrivalCostGated ? null : (cost?.landedCostKrw ?? null),");
    expect(code).toContain("arrivalCostGate: { blocked: arrivalCostGated, items: unresolvedArrivalCosts },");
  });
  it("🔴 대표 판정 «입력» 은 원본(sellability · recommendation)을 그대로 쓴다", () => {
    const i = code.indexOf("const representativeVerdictRaw = deriveRepresentativeSellerVerdict({");
    const call = code.slice(i, code.indexOf("});", i));
    expect(call).toContain("    sellability,\n");
    expect(call).not.toContain("arrivalCostGated");
  });
});

let container: HTMLDivElement;
beforeEach(() => {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
  const w = dom.window as unknown as Window & typeof globalThis;
  Object.assign(globalThis, { window: w, document: w.document, HTMLElement: w.HTMLElement, Node: w.Node, IS_REACT_ACT_ENVIRONMENT: true });
  container = w.document.getElementById("root") as HTMLDivElement;
});
async function mountSummary(unresolved: string[]) {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { act } = await import("react");
  const { ProductJudgementSummary } = await import("../../../../pipeline/commerce/ProductJudgementSummary");
  const root = createRoot(container);
  await act(async () => {
    root.render(
      React.createElement(ProductJudgementSummary, {
        verdictLabel: "조건부 판매",
        domestic: null,
        overseas: null,
        decisionReason: "x",
        recommendedPriceKrw: 87120,
        unresolvedArrivalCosts: unresolved,
      } as never),
    );
  });
  return { root, act };
}

describe("결론 요약(마운트 DOM)", () => {
  it("미확정 도착원가가 있으면 권장가를 그리지 않고 항목을 말한다", async () => {
    const { root, act } = await mountSummary(["관세", "수입부가세", "결제·환전 수수료", "구매대행 수수료"]);
    expect(container.querySelector('[data-testid="judgement-summary-recommended-price"]')).toBeNull();
    expect(container.textContent).not.toContain("87,120");
    expect(container.querySelector('[data-testid="judgement-summary-unresolved-costs"]')?.textContent).toContain(
      "관세 · 수입부가세 · 결제·환전 수수료 · 구매대행 수수료",
    );
    await act(async () => root.unmount());
  });
  it("대조군 — 미확정이 없으면 권장가가 그대로 나온다", async () => {
    const { root, act } = await mountSummary([]);
    expect(container.querySelector('[data-testid="judgement-summary-recommended-price"]')?.textContent).toContain("87,120");
    expect(container.querySelector('[data-testid="judgement-summary-unresolved-costs"]')).toBeNull();
    await act(async () => root.unmount());
  });
});
