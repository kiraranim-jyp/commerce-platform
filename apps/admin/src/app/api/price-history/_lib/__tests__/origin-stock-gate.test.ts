import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { isOriginStockUnconfirmed, ORIGIN_STOCK_UNKNOWN_REASON } from "../origin-stock-gate";

/**
 * 🔵 ORIGIN-STOCK-GATE(CPO 확정 2026-12-27 · NORTH_STAR 원칙 3)
 * 원본 재고가 «판매 중» 으로 확인되지 않으면 판매 추천을 확정하지 않는다.
 * 원가·권장가·마진 «계산» 은 건드리지 않는다(표시 판정만 낮춘다).
 */
describe("술어 — 판매 중(false)만 확인된 재고다", () => {
  it("판매 중 확인 → 막지 않는다", () => {
    expect(isOriginStockUnconfirmed({ hasCost: true, latestOriginSoldOut: false })).toBe(false);
  });
  it("재고 불명(null) → 막는다", () => {
    expect(isOriginStockUnconfirmed({ hasCost: true, latestOriginSoldOut: null })).toBe(true);
  });
  it("원본 관측 없음(스냅샷 저장가 원가) → 막는다", () => {
    expect(isOriginStockUnconfirmed({ hasCost: true, latestOriginSoldOut: undefined })).toBe(true);
  });
  it("원가가 없으면 이 게이트의 대상이 아니다(이미 판정이 막힌다)", () => {
    expect(isOriginStockUnconfirmed({ hasCost: false, latestOriginSoldOut: null })).toBe(false);
    expect(isOriginStockUnconfirmed({ hasCost: false, latestOriginSoldOut: true })).toBe(false);
  });
  it("사유 문장은 «추천을 확정하지 않는다» 를 말한다", () => {
    expect(ORIGIN_STOCK_UNKNOWN_REASON).toContain("재고");
    expect(ORIGIN_STOCK_UNKNOWN_REASON).toContain("판매 추천을 확정하지 않습니다");
  });
});

describe("운영 배선(market-intelligence) — 주석 제외 소스", () => {
  const code = readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  it("게이트 입력은 원가 유무 + 원가를 낸 판매처의 soldOut(원본이면 최신 원본 관측)", () => {
    /** 🔵 MI-SIMPLE-SAME-01 — 원가가 해외 동일 판매처에서 오면 그 판매처의 «판매중» 이 재고 근거다. */
    expect(code).toContain("const costStockSoldOut: boolean | null | undefined = simpleCostPick");
    expect(code).toContain("simpleCostPick.soldOut === false || latestOrigin?.soldOut === false");
    expect(code).toContain("isOriginStockUnconfirmed({ hasCost: cost != null, latestOriginSoldOut: costStockSoldOut })");
  });
  it("READY → NEEDS_INFO 로 낮추고 셀러 판정은 기존 매핑을 지난다", () => {
    expect(code).toContain('representativeVerdictCostGated.code === "READY"');
    expect(code).toContain("description: ORIGIN_STOCK_UNKNOWN_REASON");
    const gate = code.indexOf("const representativeVerdict: typeof representativeVerdictRaw = originStockGated");
    /** 🔵 MI-UI-CONSISTENCY-02 — 사유 문장 한 줄을 맞추는 단계가 사이에 있다(게이트 결과가 그 입력 · 성질 불변). */
    expect(code).toContain("const representativeVerdictWorded: typeof representativeVerdict =");
    const map = code.indexOf("const sellerFacingVerdict = toSellerFacingVerdict(representativeVerdictWorded);");
    expect(gate).toBeGreaterThan(0);
    expect(map).toBeGreaterThan(gate);
  });
  it("판단 사유 첫 줄 · 대시보드 판매 가능성 배지도 같은 게이트를 따른다", () => {
    expect(code).toContain("reasons: [ORIGIN_STOCK_UNKNOWN_REASON, ...sellerDecisionCostGated.reasons]");
    expect(code).toMatch(/: originStockGated\s*\?\s*\{\s*\.\.\.sellability,/);
  });
  it("원가·권장가 계산 입력은 바꾸지 않는다 — recommendation 은 도착원가 게이트만 비운다", () => {
    expect(code).toContain("recommendation: arrivalCostGated ? null : recommendation,");
    expect(code).not.toMatch(/originStockGated\s*\?\s*null\s*:\s*recommendation/);
  });
});
