/**
 * 🔵 MI-D1-P3-ALIGN(CPO 승인 2026-12-13) — D1 집계 자격이 판정 엔진의 «보류» 를 되살리지 않는다.
 *
 * 🔴 네트워크 0 · DB 0. 입력 모양은 MI-CATEGORY-CF-01 / MI-D1-CODE-REUSE-01 / MI-D1-P3-ALIGN-02
 *    측정에서 실제로 관측된 판정 산출(matchTruth · 차단 사유 · 판매자 확정)을 그대로 옮겼다.
 * 🟢 바뀐 것은 `TEXT_CONFIRMED + MODEL_CODE 축 → CODE_CONFIRMED` 분기 하나다. 나머지 분기
 *    (판매자 DIFFERENT 우선 · 판매자 SAME · verified · NAME_ONLY · NOT_SAME)는 그대로다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  type DomesticAggregationBasis,
  type DomesticAggregationBasisSource,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationProvenance,
} from "../domestic-price-aggregation-basis";

const CODE_AXIS = [
  { axis: "TITLE" as const, points: 2 },
  { axis: "MODEL_CODE" as const, points: 3 },
];

const expectBasis = (
  input: Parameters<typeof resolveDomesticAggregationProvenance>[0],
  basis: DomesticAggregationBasis,
  source: DomesticAggregationBasisSource,
  eligible: boolean,
) => {
  const p = resolveDomesticAggregationProvenance(input);
  expect(p.basis).toBe(basis);
  expect(p.source).toBe(source);
  expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(eligible);
};

describe("MI-D1-P3-ALIGN — 판정 엔진이 보류한 TEXT 등급은 품번 축이 있어도 자동 집계하지 않는다", () => {
  it("C3 형태 — TEXT_CONFIRMED · 차단 사유 없음 · MODEL_CODE 축 → NAME_ONLY(집계 불가)", () => {
    /* donokids 3362912 · Main Story AW26MS185 · CEO DIFFERENT — category 반사실에서 차단 사유가 비었다. */
    expectBasis({ matchTruth: "TEXT_CONFIRMED", axes: CODE_AXIS, judgementBlockers: [] }, "NAME_ONLY", "JUDGEMENT_EVIDENCE", false);
  });

  it("T6 형태 — TEXT_CONFIRMED · NO_TITLE_OVERLAP · MODEL_CODE 축 → NAME_ONLY(집계 불가)", () => {
    expectBasis(
      { matchTruth: "TEXT_CONFIRMED", axes: CODE_AXIS, judgementBlockers: ["NO_TITLE_OVERLAP"] },
      "NAME_ONLY",
      "JUDGEMENT_EVIDENCE",
      false,
    );
  });

  it("T4 형태 — SIMILAR(품번 축이 있어도) → NOT_SAME(집계 불가)", () => {
    expectBasis({ matchTruth: "SIMILAR", axes: CODE_AXIS, judgementBlockers: [] }, "NOT_SAME", "JUDGEMENT_EVIDENCE", false);
  });

  it("T5 형태 — STRONG_IDENTIFIER · 차단 없음 → CODE_CONFIRMED 유지", () => {
    expectBasis({ matchTruth: "STRONG_IDENTIFIER", axes: CODE_AXIS, judgementBlockers: [] }, "CODE_CONFIRMED", "JUDGEMENT_EVIDENCE", true);
  });

  it("골든 Pèpè 형태 — STRONG_IDENTIFIER (교차판매처 SIMILAR · 축 없음, 레거시 폴백 입력) → CODE_CONFIRMED 유지", () => {
    /* foretforet PP24KASHE1195NER — market-intelligence 레거시 폴백은 { matchTruth, verified } 만 넘긴다. */
    expectBasis({ matchTruth: "STRONG_IDENTIFIER", verified: true }, "CODE_CONFIRMED", "JUDGEMENT_EVIDENCE", true);
    /* 새 판정 경로 입력(교차판매처 SIMILAR 는 STRONG 의 차단 사유가 아니다). */
    expectBasis({ matchTruth: "STRONG_IDENTIFIER", verified: true, axes: CODE_AXIS, judgementBlockers: [] }, "CODE_CONFIRMED", "JUDGEMENT_EVIDENCE", true);
  });

  it("EXACT_IDENTIFIER → CODE_CONFIRMED 유지", () => {
    expectBasis({ matchTruth: "EXACT_IDENTIFIER", verified: true }, "CODE_CONFIRMED", "JUDGEMENT_EVIDENCE", true);
  });

  it("C2 형태 — 판매자 SAME(SELLER_REVIEW) · 판정 보류 + 브랜드 미확인 → SELLER_CONFIRMED 유지", () => {
    expectBasis(
      { matchTruth: "TEXT_CONFIRMED", axes: CODE_AXIS, judgementBlockers: ["BRAND_UNCONFIRMED"], ceoConfirmedSame: true },
      "SELLER_CONFIRMED",
      "SELLER_REVIEW",
      true,
    );
  });

  it("브랜드 미확인·불일치 → STRONG 이어도 자동 집계 불가(기존 차단 유지)", () => {
    for (const b of ["BRAND_UNCONFIRMED", "BRAND_MISMATCH"]) {
      expectBasis({ matchTruth: "STRONG_IDENTIFIER", axes: CODE_AXIS, judgementBlockers: [b] }, "NOT_SAME", "JUDGEMENT_EVIDENCE", false);
    }
  });

  it("판매자 DIFFERENT → 식별자 근거보다 먼저(기존 우선 차단 유지)", () => {
    expectBasis(
      { matchTruth: "EXACT_IDENTIFIER", verified: true, ceoConfirmedDifferent: true, ceoConfirmedSame: true },
      "SELLER_DIFFERENT",
      "SELLER_REVIEW",
      false,
    );
  });

  it("verified 분기 — 결과 유지(SELLER_CONFIRMED / JUDGEMENT_AUTO_CONFIRM)", () => {
    expectBasis({ matchTruth: null, verified: true }, "SELLER_CONFIRMED", "JUDGEMENT_AUTO_CONFIRM", true);
    /* TEXT + verified(레거시 고정값 등) 도 이전과 같다 — 이번 변경은 verified 분기를 건드리지 않았다. */
    expectBasis({ matchTruth: "TEXT_CONFIRMED", verified: true, axes: CODE_AXIS }, "SELLER_CONFIRMED", "JUDGEMENT_AUTO_CONFIRM", true);
  });

  it("소스 잠금 — CODE_CONFIRMED 조건에 MODEL_CODE 축 / TEXT_CONFIRMED 경로가 다시 들어오지 않는다(주석 제외)", () => {
    const src = readFileSync(path.resolve(__dirname, "../domestic-price-aggregation-basis.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/MODEL_CODE/);
    expect(src).not.toMatch(/hasCodeAxis/);
    const fn = src.slice(src.indexOf("export function resolveDomesticAggregationProvenance"), src.indexOf("export function resolveDomesticAggregationBasis"));
    const codeConfirmed = fn.slice(0, fn.indexOf('basis: "CODE_CONFIRMED"'));
    const lastIf = codeConfirmed.slice(codeConfirmed.lastIndexOf("if ("));
    expect(lastIf).not.toMatch(/TEXT_CONFIRMED/);
  });
});
