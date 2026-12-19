import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { DomesticAggregationBasis } from "@commerce/shared";
import {
  DOMESTIC_AGGREGATION_EXCLUSION_REASON,
  domesticAggregationEligibility,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationProvenance,
  STORABLE_AGGREGATION_BASES,
  storableAggregationBasis,
} from "../domestic-price-aggregation-basis";
import { selectMiSameCandidates, MI_SAME_EXCLUSION_TEXT } from "../../../../pipeline/commerce/mi-same-candidates";
import type { GeminiTransientRow } from "../../../../pipeline/commerce/GeminiTransientCandidates";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CORE SPRINT 3 세션 5(CPO 최종 판정 A·B·D) — **축 점수 근거 `AXIS_SCORE`**
 * ═══════════════════════════════════════════════════════════════════════════
 * Identity SAME 유지(헌장 §12) · CODE_CONFIRMED 금지 · 근거 유형 별도 · 셀러 확인 전 국내 시장가 제외 ·
 * 화면과 서버 집계가 **같은 근거 칸** 으로 같은 결론을 낸다 · 084 check 밖 값은 **저장하지 않는다**(위장 금지).
 */

const axisInput = {
  matchTruth: "TEXT_CONFIRMED" as const,
  crossSellerVerdict: "SAME",
  identityBasis: null,
  judgementBlockers: [],
};

describe("AX-A 근거 해석 — 축 점수 SAME 은 AXIS_SCORE", () => {
  it("AX-1 판정 SAME · 핵심 조합 없음 ⟹ AXIS_SCORE(JUDGEMENT_EVIDENCE)", () => {
    expect(resolveDomesticAggregationProvenance(axisInput)).toEqual({ basis: "AXIS_SCORE", source: "JUDGEMENT_EVIDENCE" });
  });

  it("AX-2 🔴 CODE_CONFIRMED · NAME_ONLY 로 분류되지 않는다", () => {
    const b = resolveDomesticAggregationProvenance(axisInput).basis;
    expect(b).not.toBe("CODE_CONFIRMED");
    expect(b).not.toBe("NAME_ONLY");
  });

  it("AX-3 셀러가 동일상품으로 확인하면(서버 재판정 경로) SELLER_CONFIRMED ⟹ 포함", () => {
    const p = resolveDomesticAggregationProvenance({ ...axisInput, ceoConfirmedSame: true });
    expect(p).toEqual({ basis: "SELLER_CONFIRMED", source: "SELLER_REVIEW" });
    expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(true);
  });

  it("AX-4 셀러가 다른 상품으로 확인하면 SELLER_DIFFERENT 가 우선한다", () => {
    expect(resolveDomesticAggregationProvenance({ ...axisInput, ceoConfirmedDifferent: true }).basis).toBe("SELLER_DIFFERENT");
  });

  it("AX-5 근거 표 — CODE_CONFIRMED 포함 · NAME_ONLY/AXIS_SCORE 셀러 확인 필요 · NOT_SAME 제외", () => {
    expect(domesticAggregationEligibility("CODE_CONFIRMED")).toBe("INCLUDED");
    expect(domesticAggregationEligibility("SELLER_CONFIRMED")).toBe("INCLUDED");
    expect(domesticAggregationEligibility("NAME_ONLY")).toBe("SELLER_CONFIRMATION_REQUIRED");
    expect(domesticAggregationEligibility("AXIS_SCORE")).toBe("SELLER_CONFIRMATION_REQUIRED");
    expect(domesticAggregationEligibility("NOT_SAME")).toBe("EXCLUDED");
    expect(qualifiesForDomesticPriceAggregation("AXIS_SCORE")).toBe(false);
  });

  it("AX-6 제외 사유 문구가 NAME_ONLY 와 구별된다(SAME 과 제외 사유 구분 표시)", () => {
    expect(DOMESTIC_AGGREGATION_EXCLUSION_REASON.AXIS_SCORE).toBeTruthy();
    expect(DOMESTIC_AGGREGATION_EXCLUSION_REASON.AXIS_SCORE).not.toBe(DOMESTIC_AGGREGATION_EXCLUSION_REASON.NAME_ONLY);
    expect(MI_SAME_EXCLUSION_TEXT.AXIS_SCORE_SELLER_CONFIRMATION_REQUIRED).not.toBe(MI_SAME_EXCLUSION_TEXT.SELLER_CONFIRMATION_REQUIRED);
  });
});

/**
 * 🔵 CPO 확정(2026-12-16) — 085 를 정식 저장 계약으로 포함한다 ⟹ 저장 경계의 기준이 084 → **085** check 로 옮겨졌다.
 *    🔴 계약의 성질(「check 밖 값을 저장하지 않는다 · 다른 값으로 위장하지 않는다」)은 그대로다 —
 *       기준 SQL 과 기대 집합만 085 로 바뀌었고, 084 다섯 값이 085 에 전부 남는지까지 더 단언한다.
 */
describe("AX-B 저장 경계 — 085 check 밖 값은 저장하지 않는다(위장 금지)", () => {
  const MDIR = join(__dirname, "../../../../../../../../packages/database/prisma/migrations_manual");
  const checkOf = (file: string) =>
    (readFileSync(join(MDIR, file), "utf8").match(/aggregation_basis in \(([^)]*)\)/)?.[1] ?? "")
      .match(/'([A-Z_]+)'/g)!
      .map((v) => v.slice(1, -1));
  const checkValues = checkOf("085_domestic_product_links_aggregation_basis_axis_score.sql");
  const values084 = checkOf("084_domestic_product_links_aggregation_basis.sql");

  it("AX-7 저장 가능한 값 집합 == 085 check 값(1:1) · 084 다섯 값 전부 보존", () => {
    expect([...STORABLE_AGGREGATION_BASES].sort()).toEqual([...checkValues].sort());
    expect(checkValues).toContain("AXIS_SCORE");
    for (const v of values084) expect(checkValues).toContain(v);
    expect(checkValues).toHaveLength(values084.length + 1);
  });

  it("AX-8 🔴 AXIS_SCORE 는 AXIS_SCORE 로 저장된다 — NOT_SAME·NAME_ONLY 로 위장하지 않는다", () => {
    expect(storableAggregationBasis("AXIS_SCORE")).toBe("AXIS_SCORE");
    for (const v of checkValues) expect(storableAggregationBasis(v as DomesticAggregationBasis)).toBe(v);
  });

  it("AX-9 런너가 저장 경계 함수를 거쳐 aggregation_basis 를 넘긴다", () => {
    const src = readFileSync(join(__dirname, "../run-domestic-price-check.ts"), "utf8");
    expect(src).toContain("aggregationBasis: storableAggregationBasis(aggregationProvenance.basis),");
    expect(src).not.toContain("aggregationBasis: aggregationProvenance.basis,");
  });
});

describe("AX-C 🔴 화면 ↔ 서버 집계 일치(D) — 같은 근거 칸 · 같은 결론", () => {
  const row = (basis: DomesticAggregationBasis, ceo = false) =>
    ({
      domain: "shop.example.kr",
      discoveredUrl: "https://shop.example.kr/goods/1",
      market: "KR",
      matchTruth: basis === "CODE_CONFIRMED" ? "STRONG_IDENTIFIER" : "TEXT_CONFIRMED",
      crossSellerVerdict: "SAME",
      domesticAggregationBasis: basis,
      ceoConfirmedSame: ceo,
      priceAmount: 88000,
      priceCurrency: "KRW",
      priceStatus: "VERIFIED_CURRENT",
      soldOut: false,
    }) as unknown as GeminiTransientRow;

  it("AX-10 국내 SAME 행: 화면 가격 반영 ⟺ 서버 집계 자격", () => {
    for (const b of ["CODE_CONFIRMED", "NAME_ONLY", "AXIS_SCORE"] as const) {
      const sel = selectMiSameCandidates([row(b)], "KR");
      expect(sel.priced.length > 0, b).toBe(qualifiesForDomesticPriceAggregation(b));
    }
  });

  it("AX-11 축 점수 SAME 은 «SAME 이지만 제외» 로 남고 사유가 축 점수다", () => {
    const sel = selectMiSameCandidates([row("AXIS_SCORE")], "KR");
    expect(sel.priced).toHaveLength(0);
    expect(sel.sameButExcluded.map((x) => x.reason)).toEqual(["AXIS_SCORE_SELLER_CONFIRMATION_REQUIRED"]);
  });
});
