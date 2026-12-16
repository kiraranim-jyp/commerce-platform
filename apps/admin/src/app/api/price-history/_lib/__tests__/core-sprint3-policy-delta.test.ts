import { readdirSync, readFileSync, statSync } from "node:fs";
import { matchEvidenceClass } from "@commerce/crawler/src/comparison-search/match-truth-rank";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isSystemSame,
  SAME05_BASELINE,
  SAME05_PAIRS,
  same05Judge,
  same05JudgeHistorical,
  same05Tally,
} from "./core-same05-gt";
import {
  resolveDomesticAggregationProvenance,
  domesticAggregationEligibility,
} from "../domestic-price-aggregation-basis";
import { compareModelCode } from "@commerce/crawler/src/comparison-search/model-code";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CORE SPRINT 3 세션 3·4(CPO 판정) — **Historical CONTROL · Current Policy Evaluation · Delta Report**
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Historical CONTROL     과거 판정기 고정 사본(`historical/cross-seller-db00dee4.ts`)으로 과거 기준선을 «재현» 한다.
 *                        🔴 과거 기대값(SAME05_BASELINE: TP 6 · FP 1 · FN 12)은 바꾸지 않는다.
 * Current Policy Eval.   현재 운영 판정기를 **직접** 부른다(`same05Judge`).
 * Delta Report           둘의 차이를 쌍 단위로 고정한다(정책 변화로 기록 · 🔴 FP 증가 0 을 같이 잠근다).
 *
 * 🔴 네트워크 0 · 파일 쓰기 0(보호 산출물을 건드리지 않는다).
 *
 * 세션 4 반영(CPO 최종 판정)
 *   ① 색상 하드 제외 해제 — 색상 차이만으로 SAME 을 막지 않는다(옵션 차이로 관측)
 *   ② 축 합계 SAME 은 품번 근거가 아니다 — CODE_CONFIRMED · 자동 집계 금지
 *   ③ NAME_ONLY 는 정확한 상품명 근거(브랜드+상품명 조합)가 있을 때만
 */

const historical = same05Tally((p) => same05JudgeHistorical(p.origin, p.facts).cross.verdict);
const current = same05Tally((p) => same05Judge(p.origin, p.facts).cross.verdict);

type Pair = (typeof SAME05_PAIRS)[number];
type Truth = Parameters<typeof resolveDomesticAggregationProvenance>[0]["matchTruth"];

/** 🔵 운영 사슬과 같은 모양 — 판정 → 품번 비교 → 근거 등급 → 집계 근거(판정 산출을 넘긴다). */
function currentChain(p: Pair) {
  const c = same05Judge(p.origin, p.facts).cross;
  const code = compareModelCode(p.origin.brandModelCode, p.facts.brandModelCode);
  const truth = deriveMatchTruth("low", code, c.verdict, c.blockers, c.conflicts, !p.facts.colorText, c.identityBasis ?? null);
  const basis = resolveDomesticAggregationProvenance({
    matchTruth: truth,
    identityBasis: c.identityBasis ?? null,
    crossSellerVerdict: c.verdict,
    judgementBlockers: c.blockers,
  }).basis;
  return { cross: c, truth, basis };
}
function historicalChain(p: Pair) {
  const j = same05JudgeHistorical(p.origin, p.facts);
  const basis = resolveDomesticAggregationProvenance({
    matchTruth: j.truth as Truth,
    judgementBlockers: j.cross.blockers,
  }).basis;
  return { cross: j.cross, truth: j.truth, basis };
}

describe("Historical CONTROL — 과거 판정기가 과거 기준선을 그대로 재현한다", () => {
  it("HC-1 🔴 과거 기준선 TP 6 · FP 1 · FN 12 를 재현한다(기대값 불변)", () => {
    expect(historical.truePositive).toBe(6);
    expect(historical.falsePositive).toBe(SAME05_BASELINE.fp);
    expect(historical.falseNegative).toBe(12);
  });
  it("HC-2 🔴 과거 판정기 사본은 운영 코드에서 import 되지 않는다(테스트 전용 격리)", () => {
    const roots = [join(__dirname, "../../../../.."), join(__dirname, "../../../../../../../../packages")];
    const offenders: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        if (n === "node_modules" || n === ".next" || n === "__tests__") continue;
        const f = join(d, n);
        if (statSync(f).isDirectory()) walk(f);
        else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && readFileSync(f, "utf8").includes("cross-seller-db00dee4")) offenders.push(f);
      }
    };
    for (const r of roots) walk(r);
    expect(offenders).toEqual([]);
  });
});

describe("Current Policy Evaluation — 핵심 조합 정책(세션 4)", () => {
  it("CP-1 🔴 사람 DIFFERENT 를 SAME 으로 만든 수가 과거 기준선보다 늘지 않는다", () => {
    expect(current.falsePositive).toBe(SAME05_BASELINE.fp);
  });

  it("CP-2 새 정책 결과를 숫자로 고정한다 — TP 8 · FN 10(과거 6 · 12)", () => {
    expect(current.truePositive).toBe(8);
    expect(current.falseNegative).toBe(10);
  });

  it("CP-3 🔴 CODE_CONFIRMED 는 품번 근거가 있는 쌍에만 남는다(축 합계 SAME 0건)", () => {
    const code = SAME05_PAIRS.map((p) => ({ p, ch: currentChain(p) })).filter((x) => x.ch.basis === "CODE_CONFIRMED");
    for (const x of code) expect(x.ch.cross.identityBasis, x.p.id).toMatch(/^BRAND_CODE/);
    expect(code.map((x) => x.p.id)).toEqual(["C06"]);
  });
});

describe("Delta Report — 과거 기준선 대비 변화(정책 변화로 기록)", () => {
  const rows = SAME05_PAIRS.map((p) => ({ id: p.id, human: p.human, h: historicalChain(p), c: currentChain(p) }));

  it("DR-1 새로 SAME 이 된 사람 SAME 은 S2-3 · S2-4 이고 근거는 브랜드+상품명이다", () => {
    const newly = rows.filter((r) => r.human === "SAME" && !isSystemSame(r.h.cross.verdict) && isSystemSame(r.c.cross.verdict));
    expect(newly.map((r) => r.id)).toEqual(["S2-3", "S2-4"]);
    for (const r of newly) expect(r.c.cross.identityBasis, r.id).toBe("BRAND_NAME");
  });

  it("DR-2 🔴 SAME 에서 빠진 쌍은 0 이다(판정 결과 축소 없음)", () => {
    expect(rows.filter((r) => isSystemSame(r.h.cross.verdict) && !isSystemSame(r.c.cross.verdict)).map((r) => r.id)).toEqual([]);
  });

  it("DR-3 🔴 과거 CODE_CONFIRMED 중 품번 근거가 없던 오분류 6건이 CODE_CONFIRMED 에서 빠진다", () => {
    const misclassified = rows.filter((r) => r.h.basis === "CODE_CONFIRMED" && r.c.basis !== "CODE_CONFIRMED");
    expect(misclassified.map((r) => r.id)).toEqual(["C05", "C42", "S1-2", "S1-3", "S1-6", "S2-2"]);
    /** 그중 사람 DIFFERENT(S1-6)가 국내 자동 집계에 들어가던 경로가 닫힌다. */
    expect(misclassified.filter((r) => r.human === "DIFFERENT").map((r) => r.id)).toEqual(["S1-6"]);
  });

  /**
   * 🔵 세션 5(CPO 최종 판정 A) — Identity 는 SAME 유지 · 근거 유형 `AXIS_SCORE` · 셀러 확인 전 집계 제외.
   *    🔵 CORE SPRINT 3 후속(CPO 확정 2026-12-16) — matchTruth 는 `SIMILAR` 다(TEXT_CONFIRMED 는 «정확한 상품명» 전용 ·
   *       위장 제거 · enum 추가 0 · 030 check 그대로). 「축 합계 SAME」 은 verdict + 근거가 말하고 증거 등급 AXIS_SCORE 다.
   */
  it("DR-4 축 합계 SAME 은 Identity SAME · 근거 AXIS_SCORE · 셀러 확인 전 제외(CODE_CONFIRMED·NAME_ONLY 아님)", () => {
    const axis = rows.filter((r) => r.c.cross.axisSumOnly === true);
    expect(axis.map((r) => r.id)).toEqual(["C05", "C42", "S1-2", "S1-3", "S1-6"]);
    for (const r of axis) {
      expect(r.c.cross.verdict, r.id).toBe("SAME");
      expect(r.c.truth, r.id).toBe("SIMILAR");
      expect(r.c.truth, r.id).not.toBe("TEXT_CONFIRMED");
      expect(matchEvidenceClass({ matchTruth: r.c.truth, crossSellerVerdict: r.c.cross.verdict }), r.id).toBe("AXIS_SCORE");
      expect(r.c.basis, r.id).toBe("AXIS_SCORE");
      expect(domesticAggregationEligibility(r.c.basis), r.id).toBe("SELLER_CONFIRMATION_REQUIRED");
    }
  });

  it("DR-4b 🔴 축 합계 SAME 의 국내 자동 집계 유입 0 · 사람 DIFFERENT S1-6 은 추적 사례로 남는다", () => {
    const axis = rows.filter((r) => r.c.cross.axisSumOnly === true);
    expect(axis.filter((r) => r.c.basis === "CODE_CONFIRMED" || r.c.basis === "SELLER_CONFIRMED")).toEqual([]);
    expect(axis.filter((r) => r.human === "DIFFERENT").map((r) => r.id)).toEqual(["S1-6"]);
  });

  it("DR-5 브랜드+상품명 SAME 은 셀러 확인 전 국내 집계에서 제외된다(NAME_ONLY)", () => {
    const name = rows.filter((r) => r.c.cross.identityBasis === "BRAND_NAME");
    expect(name.map((r) => r.id)).toEqual(["S2-2", "S2-3", "S2-4"]);
    for (const r of name) {
      expect(r.c.basis, r.id).toBe("NAME_ONLY");
      expect(domesticAggregationEligibility(r.c.basis), r.id).toBe("SELLER_CONFIRMATION_REQUIRED");
    }
  });

  it("DR-6 🔴 핵심 조합이 없는 보류(PRESUMED_SAME)는 «상품명만 일치» 로 적히지 않는다(NAME_ONLY → NOT_SAME)", () => {
    const presumed = rows.filter((r) => r.c.cross.verdict === "PRESUMED_SAME");
    expect(presumed.length).toBeGreaterThan(0);
    for (const r of presumed) expect(r.c.basis, r.id).toBe("NOT_SAME");
  });

  it("DR-7 🔴 국내 자동 집계(CODE_CONFIRMED) 진입 수 — 과거 7 → 현재 1", () => {
    expect(rows.filter((r) => r.h.basis === "CODE_CONFIRMED").length).toBe(7);
    expect(rows.filter((r) => r.c.basis === "CODE_CONFIRMED").length).toBe(1);
  });
});
