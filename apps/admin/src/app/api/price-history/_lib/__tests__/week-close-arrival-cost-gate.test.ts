import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { DELIVERY_TERMS_LABEL, IMPORT_MODE_LABEL } from "@commerce/pricing";
import { arrivalCostGateReason, assessArrivalCosts, listUnreflectedArrivalCosts, listUnresolvedArrivalCosts } from "../arrival-cost-gate";

/**
 * WEEK-CLOSE 2차(CPO 2026-12-21) — 도착원가를 항목별로 가른다. 기존 CEO 정책(MI-COST-POLICY-1 ·
 * GOLF-01-TAX: 관세·부가세는 구매자 부담)을 «미확정» 으로 뒤집지 않는다.
 * 대조군 넷: ① 기존 정책으로 정상 계산 ② 셀러 부담 확인 ③ 구매자 부담 제외 ④ 실제 추가 비용 미확정.
 */
type Ax = { id: string; known: boolean; value: string | null };
const charge = (over: { mode?: string | null; terms?: string | null; duty?: number | null; vat?: number | null } = {}) => {
  const axes: Ax[] = [
    { id: "DESTINATION", known: true, value: "대한민국" },
    { id: "IMPORT_MODE", known: over.mode != null, value: over.mode ?? null },
    { id: "DELIVERY_TERMS", known: over.terms != null, value: over.terms ?? null },
  ];
  return { axes, duty: { amountKrw: over.duty ?? null }, vat: { amountKrw: over.vat ?? null } };
};
const base = { hasCost: true, domesticSourced: false };

describe("도착원가 항목 분류 — 대조군 넷", () => {
  it("① 현재 데이터(수입 형태·배송 조건 미확인) — 판정을 막지 않는다 · 미반영 항목은 알린다", () => {
    const input = { ...base, buyerImportCharge: charge() };
    expect(listUnresolvedArrivalCosts(input)).toEqual([]);
    expect(listUnreflectedArrivalCosts(input).map((i) => i.id)).toEqual(["customsDuty", "importVat", "paymentFxFee", "agencyFee"]);
    const duty = assessArrivalCosts(input).find((i) => i.id === "customsDuty")!;
    expect(duty.burden).toBe("BUYER");
    expect(duty.reason).toContain("사업자 정식수입이면 셀러 부담");
  });
  it("② 셀러 부담 확인(사업자 정식수입) · 세액 없음 → 관세·부가세가 판정을 막는다", () => {
    const input = { ...base, buyerImportCharge: charge({ mode: IMPORT_MODE_LABEL.COMMERCIAL_IMPORT }) };
    expect(listUnresolvedArrivalCosts(input).map((i) => i.id)).toEqual(["customsDuty", "importVat"]);
    expect(arrivalCostGateReason(listUnresolvedArrivalCosts(input))).toBe(
      "셀러 부담 도착원가 미확정: 관세 · 수입부가세 — 확정 마진·권장가를 계산하지 않습니다",
    );
  });
  it("②-b 셀러 부담 · 세액이 있어도 원가에 들어가 있지 않으면 막는다(무시하지 않는다)", () => {
    const input = { ...base, buyerImportCharge: charge({ mode: IMPORT_MODE_LABEL.COMMERCIAL_IMPORT, duty: 3000, vat: 5000 }) };
    expect(listUnresolvedArrivalCosts(input)).toHaveLength(2);
  });
  it("③ 구매자 부담(구매대행 개인통관) — 정책상 원가 제외 · 막지 않는다", () => {
    const input = { ...base, buyerImportCharge: charge({ mode: IMPORT_MODE_LABEL.PERSONAL_CLEARANCE, duty: 3000, vat: 5000 }) };
    expect(listUnresolvedArrivalCosts(input)).toEqual([]);
    expect(assessArrivalCosts(input).find((i) => i.id === "importVat")!.reason).toContain("구매자 부담");
  });
  it("③-b DDP — 판매처 선납이라 관세·부가세는 존재하지 않는 추가 비용(미반영 목록에서도 빠진다)", () => {
    const input = { ...base, buyerImportCharge: charge({ terms: DELIVERY_TERMS_LABEL.DDP }) };
    expect(listUnreflectedArrivalCosts(input).map((i) => i.id)).toEqual(["paymentFxFee", "agencyFee"]);
  });
  it("④ 결제·환전 / 구매대행 수수료 — 금액·이용 여부 미확인 → 막지 않고 «원가 미반영» 으로 알린다(금액 추정 0)", () => {
    const items = assessArrivalCosts({ ...base, buyerImportCharge: charge() });
    const fx = items.find((i) => i.id === "paymentFxFee")!;
    const ag = items.find((i) => i.id === "agencyFee")!;
    expect([fx.blocking, fx.included, fx.burden]).toEqual([false, false, "SELLER"]);
    expect([ag.blocking, ag.exists, ag.burden]).toEqual([false, "UNKNOWN", "UNKNOWN"]);
  });
  it("국내 소싱 · 원가 없음 → 해당 없음", () => {
    expect(assessArrivalCosts({ hasCost: true, domesticSourced: true, buyerImportCharge: null })).toEqual([]);
    expect(assessArrivalCosts({ hasCost: false, domesticSourced: false, buyerImportCharge: null })).toEqual([]);
  });
});

describe("운영 배선(market-intelligence) — 주석 제외 소스", () => {
  const code = readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  it("게이트 입력은 기존 owner(domesticSourced · buyerImportCharge)", () => {
    expect(code).toContain("listUnresolvedArrivalCosts({ hasCost: cost != null, domesticSourced, buyerImportCharge })");
  });
  it("READY 는 NEEDS_INFO 로 낮추고 셀러 판정은 기존 매핑을 지난다", () => {
    expect(code).toContain('representativeVerdictRaw.code === "READY"');
    expect(code).toContain('code: "NEEDS_INFO" as const');
    /** 🔵 MI-UI-CONSISTENCY-02 — 사유 «문장» 한 줄만 바꾸는 단계가 사이에 들어왔다. 게이트를 거친 판정이
     *    그대로 그 단계의 입력이고, 셀러 판정은 그 결과를 매핑한다(성질 불변). */
    expect(code).toContain("const representativeVerdictWorded: typeof representativeVerdict =");
    expect(code).toContain(": representativeVerdict;");
    expect(code).toContain("const sellerFacingVerdict = toSellerFacingVerdict(representativeVerdictWorded);");
  });
  it("응답에서 확정 권장가·참고 마진을 비운다", () => {
    expect(code).toContain("recommendation: arrivalCostGated ? null : recommendation,");
    /**
     * 🔴 병합 순서와 무관하게 «같은 의미» 를 본다 — 참고 마진 원가 인자 한 줄이 «셀러 부담 도착원가 미확정이면
     *    비운다» 로 시작하는가. 그 뒤 원가 표현(#34 의 추정 환율 배제 등)은 이 계약의 관심이 아니다.
     */
    const rp = code.indexOf("referenceProfitability: computeReferenceProfitability(");
    expect(rp).toBeGreaterThan(0);
    const landed = code
      .slice(rp, code.indexOf("})", rp))
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("landedCostKrw:"));
    expect(landed).toHaveLength(1);
    expect(landed[0].startsWith("landedCostKrw: arrivalCostGated ? null : ")).toBe(true);
    expect(code).toContain("arrivalCostGate: { blocked: arrivalCostGated, items: unresolvedArrivalCosts, unreflected: unreflectedArrivalCosts },");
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
async function mountSummary(unresolved: string[], unreflected: string[] = []) {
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
        unreflectedArrivalCosts: unreflected,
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
  it("미반영 항목만 있으면 권장가는 그대로이고 «원가에 반영되지 않은 비용» 을 함께 말한다", async () => {
    const { root, act } = await mountSummary([], ["결제·환전 수수료(외화 결제 수수료 — 금액 근거가 없어 원가에 반영하지 않았습니다)"]);
    expect(container.querySelector('[data-testid="judgement-summary-recommended-price"]')?.textContent).toContain("87,120");
    expect(container.querySelector('[data-testid="judgement-summary-unreflected-costs"]')?.textContent).toContain("원가에 반영되지 않은 비용: 결제·환전 수수료");
    await act(async () => root.unmount());
  });
});
