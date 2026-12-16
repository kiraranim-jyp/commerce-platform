import { describe, expect, it } from "vitest";
import { isSystemSame, SAME05_BASELINE, SAME05_PAIRS, same05Judge, same05Tally } from "./core-same05-gt";
import { resolveDomesticAggregationProvenance, domesticAggregationEligibility } from "../domestic-price-aggregation-basis";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CORE SPRINT 3 세션 3(CPO 판정 ②) — **Current Policy Evaluation + Delta Report**
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 과거 기준선을 재현하는 계약(Historical CONTROL — `core-same05-gt-baseline` · `mdcp-01` A-2 등)은
 *    **기대값을 바꾸지 않는다**. 새 정책의 결과는 **이 파일이 따로** 잰다.
 * 🔴 네트워크 0 · 운영 판정 함수 직접 호출 · 파일 쓰기 0(보호 산출물을 건드리지 않는다).
 *
 * 과거 정책 기준선(SAME05_BASELINE): TP 6 · FP 1 · FN 12 (33쌍 · SAME 18 · DIFFERENT 9 · UNCERTAIN 6)
 */

const current = same05Tally((p) => same05Judge(p.origin, p.facts).cross.verdict);

describe("Current Policy Evaluation — 핵심 조합 정책(브랜드+품번 / 브랜드+상품명 · FIT 비차단 · D2 하드 제외)", () => {
  it("CP-1 🔴 사람 DIFFERENT 를 SAME 으로 만든 수가 과거 기준선보다 늘지 않는다", () => {
    expect(current.falsePositive).toBe(SAME05_BASELINE.fp);
  });

  it("CP-2 새 정책 결과를 숫자로 고정한다 — TP 7 · FN 11(과거 6 · 12)", () => {
    expect(current.truePositive).toBe(7);
    expect(current.falseNegative).toBe(11);
  });
});

describe("Delta Report — 과거 기준선 대비 변화", () => {
  const changed = SAME05_PAIRS.map((p) => {
    const j = same05Judge(p.origin, p.facts);
    return { id: p.id, human: p.human, verdict: j.cross.verdict, basis: j.cross.identityBasis ?? null, cross: j.cross };
  });

  it("DR-1 새로 SAME 이 된 사람 SAME 은 S2-3 하나이고 근거는 브랜드+상품명이다", () => {
    const newlySame = changed.filter((c) => c.human === "SAME" && isSystemSame(c.verdict) && c.basis === "BRAND_NAME");
    expect(newlySame.map((c) => c.id)).toEqual(["S2-3"]);
  });

  it("DR-2 🔴 사람 DIFFERENT 인데 «핵심 조합 브랜드+상품명» 으로 SAME 이 된 사례는 0", () => {
    expect(changed.filter((c) => c.human === "DIFFERENT" && c.basis === "BRAND_NAME")).toEqual([]);
  });

  it("DR-3 새로 SAME 이 된 브랜드+상품명 사례는 셀러 확인 전 국내 집계에서 제외된다", () => {
    for (const c of changed.filter((x) => x.basis === "BRAND_NAME")) {
      const truth = deriveMatchTruth("medium", "conflict", c.cross.verdict, c.cross.blockers, c.cross.conflicts, false, c.basis);
      const basis = resolveDomesticAggregationProvenance({ matchTruth: truth, identityBasis: c.basis }).basis;
      expect(basis, c.id).toBe("NAME_ONLY");
      expect(domesticAggregationEligibility(basis), c.id).toBe("SELLER_CONFIRMATION_REQUIRED");
    }
  });
});
