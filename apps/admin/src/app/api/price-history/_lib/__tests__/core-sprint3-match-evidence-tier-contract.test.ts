import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProductIdentityDna, productFactsFromIdentityDna, type ProductFacts } from "@commerce/shared";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { compareModelCode } from "@commerce/crawler/src/comparison-search/model-code";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import {
  MATCH_EVIDENCE_CLASS_RANK,
  matchEvidenceClass,
  type MatchTruth,
} from "@commerce/crawler/src/comparison-search/match-truth-rank";
import { sortDomesticCandidatesByTrust } from "@commerce/crawler/src/comparison-search/display-priority";
import { computeRadar } from "@commerce/pricing/src/radar";
import {
  deriveMatchTruth as deriveMatchTruthA732fe50,
  priceTierFromLinkA732fe50,
} from "./historical/match-truth-a732fe50";
import { SAME05_PAIRS, same05Judge } from "./core-same05-gt";
import { priceTierFromLink } from "../../../domestic-price-sources/_lib/domestic-product-link";
import {
  domesticAggregationEligibility,
  isPermanentLinkAllowed,
  resolveDomesticAggregationBasis,
  resolveStoredLinkAggregationBasis,
} from "../domestic-price-aggregation-basis";
import {
  domesticEvidenceNote,
  matchEvidenceNote,
  identityMatchDisplay,
} from "../../../../pipeline/commerce/match-display";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 후속 — Identity / matchTruth / Price Tier **계약 정합성**(CPO 확정 2026-12-16)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *    Identity Verdict · matchTruth · aggregation_basis · Price Tier · Aggregation Eligibility 를 **다섯 칸으로** 가른다.
 *    🔴 TEXT_CONFIRMED = 브랜드+정확 상품명 전용(판정이 돈 경로) · 축 합계 SAME·PRESUMED_SAME 은 `SIMILAR` + 증거 등급으로.
 *    🔴 Price Tier 는 증거 등급(`matchEvidenceClass`)에서 파생 · **기존 집계 보장 불변**(아래 parity 가 잠근다).
 */

const LEVELS = ["low", "medium", "high", "very_high"] as const;
const CODES = ["exact", "partial", "conflict", "unavailable"] as const;
const VERDICTS = [undefined, "SAME", "PRESUMED_SAME", "SIMILAR", "UNKNOWN", "CONFLICT"] as const;
const BLOCKERS = [undefined, [], [{ blocker: "SAME_SELLER_DISTINCT_LISTING" }]] as const;
const CONFLICTS = [undefined, [{ conflict: "COLOR" }]] as const;
type IB = "BRAND_CODE" | "BRAND_NAME" | "BRAND_CODE_NAME" | null | undefined;

/** 🔴 운영이 실제로 내는 조합만 — identityBasis 는 판정 SAME 에서만 값이 있다(판정 없음이면 인자 자체가 없다). */
function basesFor(v: (typeof VERDICTS)[number]): IB[] {
  if (v === undefined) return [undefined];
  if (v === "SAME") return [undefined, null, "BRAND_CODE", "BRAND_NAME", "BRAND_CODE_NAME"];
  return [undefined, null];
}

interface GridCase {
  level: (typeof LEVELS)[number];
  code: (typeof CODES)[number];
  verdict: (typeof VERDICTS)[number];
  ib: IB;
  blockers: (typeof BLOCKERS)[number];
  conflicts: (typeof CONFLICTS)[number];
  colorUnverified: boolean;
}
const GRID: GridCase[] = [];
for (const level of LEVELS)
  for (const code of CODES)
    for (const verdict of VERDICTS)
      for (const ib of basesFor(verdict))
        for (const blockers of BLOCKERS)
          for (const conflicts of CONFLICTS)
            for (const colorUnverified of [false, true]) GRID.push({ level, code, verdict, ib, blockers, conflicts, colorUnverified });

const run = (fn: typeof deriveMatchTruth, g: GridCase): MatchTruth =>
  fn(g.level, g.code, g.verdict as never, g.blockers as never, g.conflicts as never, g.colorUnverified, g.ib);
const newTruth = (g: GridCase) => run(deriveMatchTruth, g);
const oldTruth = (g: GridCase) => run(deriveMatchTruthA732fe50 as typeof deriveMatchTruth, g);
const newTier = (g: GridCase) =>
  priceTierFromLink({ matchTruth: newTruth(g), verified: false, crossSellerVerdict: g.verdict ?? null });
const oldTier = (g: GridCase) => priceTierFromLinkA732fe50({ matchTruth: oldTruth(g), verified: false });
const basisOf = (truth: MatchTruth, g: GridCase) =>
  resolveDomesticAggregationBasis({ matchTruth: truth, verified: false, crossSellerVerdict: g.verdict, identityBasis: g.ib });

describe("A. 판정 규칙(CPO 1~6)", () => {
  it("A-1 브랜드+품번 SAME → 식별자 matchTruth · CODE_CONFIRMED · EXACT · 자동 집계 · 링크 허용", () => {
    const t = deriveMatchTruth("high", "exact", "SAME", [], [], false, "BRAND_CODE");
    expect(t).toBe("EXACT_IDENTIFIER");
    expect(matchEvidenceClass({ matchTruth: t, crossSellerVerdict: "SAME" })).toBe("CODE_CONFIRMED");
    expect(priceTierFromLink({ matchTruth: t, verified: false, crossSellerVerdict: "SAME" })).toBe("EXACT");
    const basis = resolveDomesticAggregationBasis({ matchTruth: t, verified: false, crossSellerVerdict: "SAME", identityBasis: "BRAND_CODE" });
    expect(basis).toBe("CODE_CONFIRMED");
    expect(domesticAggregationEligibility(basis)).toBe("INCLUDED");
    expect(isPermanentLinkAllowed({ crossSellerVerdict: "SAME" })).toBe(true);
  });
  it("A-2 브랜드+정확 상품명 SAME → TEXT_CONFIRMED · NAME_ONLY · COMPARISON · 셀러 확인 필요 · 링크 허용", () => {
    const t = deriveMatchTruth("low", "unavailable", "SAME", [], [], false, "BRAND_NAME");
    expect(t).toBe("TEXT_CONFIRMED");
    expect(matchEvidenceClass({ matchTruth: t, crossSellerVerdict: "SAME" })).toBe("NAME_ONLY");
    expect(priceTierFromLink({ matchTruth: t, verified: false, crossSellerVerdict: "SAME" })).toBe("COMPARISON");
    const basis = resolveDomesticAggregationBasis({ matchTruth: t, verified: false, crossSellerVerdict: "SAME", identityBasis: "BRAND_NAME" });
    expect(basis).toBe("NAME_ONLY");
    expect(domesticAggregationEligibility(basis)).toBe("SELLER_CONFIRMATION_REQUIRED");
  });
  it("A-3 축 합계 SAME → matchTruth SIMILAR(위장 금지) · AXIS_SCORE · COMPARISON · 자동 집계 차단 · 링크 허용", () => {
    for (const level of LEVELS) {
      const t = deriveMatchTruth(level, "unavailable", "SAME", [], [], false, null);
      expect(t, level).toBe("SIMILAR");
      expect(t).not.toBe("TEXT_CONFIRMED");
      expect(t).not.toBe("INSUFFICIENT_EVIDENCE");
      expect(matchEvidenceClass({ matchTruth: t, crossSellerVerdict: "SAME" })).toBe("AXIS_SCORE");
      expect(priceTierFromLink({ matchTruth: t, verified: false, crossSellerVerdict: "SAME" })).toBe("COMPARISON");
      const basis = resolveDomesticAggregationBasis({ matchTruth: t, verified: false, crossSellerVerdict: "SAME", identityBasis: null });
      expect(basis).toBe("AXIS_SCORE");
      expect(domesticAggregationEligibility(basis)).toBe("SELLER_CONFIRMATION_REQUIRED");
    }
  });
  it("A-4 🔴 PRESUMED_SAME 은 SAME 과 같은 신뢰 수준이 아니다 · 역전 없음", () => {
    for (const level of LEVELS) {
      const t = deriveMatchTruth(level, "unavailable", "PRESUMED_SAME", [], [], false, null);
      expect(t, level).toBe("SIMILAR");
      const cls = matchEvidenceClass({ matchTruth: t, crossSellerVerdict: "PRESUMED_SAME" });
      expect(cls).toBe("PRESUMED_SAME");
      const basis = resolveDomesticAggregationBasis({ matchTruth: t, verified: false, crossSellerVerdict: "PRESUMED_SAME", identityBasis: null });
      expect(domesticAggregationEligibility(basis)).toBe("EXCLUDED");
      expect(isPermanentLinkAllowed({ crossSellerVerdict: "PRESUMED_SAME" })).toBe(false);
    }
    expect(MATCH_EVIDENCE_CLASS_RANK.AXIS_SCORE).toBeGreaterThan(MATCH_EVIDENCE_CLASS_RANK.PRESUMED_SAME);
    expect(MATCH_EVIDENCE_CLASS_RANK.NAME_ONLY).toBeGreaterThan(MATCH_EVIDENCE_CLASS_RANK.AXIS_SCORE);
    expect(MATCH_EVIDENCE_CLASS_RANK.CODE_CONFIRMED).toBeGreaterThan(MATCH_EVIDENCE_CLASS_RANK.NAME_ONLY);
    expect(MATCH_EVIDENCE_CLASS_RANK.PRESUMED_SAME).toBeGreaterThan(MATCH_EVIDENCE_CLASS_RANK.TEXT_SCORE);
    expect(MATCH_EVIDENCE_CLASS_RANK.TEXT_SCORE).toBeGreaterThan(MATCH_EVIDENCE_CLASS_RANK.SIMILAR);
  });
  it("A-5 🔴 TEXT_CONFIRMED 의미 보장 — SAME·PRESUMED 판정에서는 「SAME + BRAND_NAME」 일 때만", () => {
    let sameSide = 0;
    let r1 = 0;
    for (const g of GRID) {
      const t = newTruth(g);
      if (g.verdict === undefined || t !== "TEXT_CONFIRMED") continue;
      if (g.verdict === "SAME" || g.verdict === "PRESUMED_SAME") {
        sameSide += 1;
        expect({ v: g.verdict, ib: g.ib }, JSON.stringify(g)).toEqual({ v: "SAME", ib: "BRAND_NAME" });
        expect(matchEvidenceClass({ matchTruth: t, crossSellerVerdict: g.verdict })).toBe("NAME_ONLY");
      } else {
        /** 🟡 판정 SIMILAR·UNKNOWN + 텍스트 high 이상 — 기존 승인 정책 P0-A.29-F R1 보존(CPO 결정 사안 · 등급 TEXT_SCORE). */
        r1 += 1;
        expect(["SIMILAR", "UNKNOWN"], JSON.stringify(g)).toContain(g.verdict);
        expect(["high", "very_high"], JSON.stringify(g)).toContain(g.level);
        expect(matchEvidenceClass({ matchTruth: t, crossSellerVerdict: g.verdict })).toBe("TEXT_SCORE");
      }
    }
    expect(sameSide).toBeGreaterThan(0);
    expect(r1).toBeGreaterThan(0);
    /** 🟢 판정 없음(레거시 텍스트 등급) 경로는 그대로다 — high 이상이면 TEXT_CONFIRMED. */
    expect(deriveMatchTruth("high", "unavailable")).toBe("TEXT_CONFIRMED");
  });
  it("A-6 🔴 D2 우선 — CONFLICT 판정은 품번·상품명이 맞아도 CONFLICT · EXCLUDED · 링크 0", () => {
    for (const ib of [undefined, null] as const) {
      const t = deriveMatchTruth("very_high", "exact", "CONFLICT", [], [{ conflict: "AUDIENCE" } as never], false, ib);
      expect(t).toBe("CONFLICT");
      expect(priceTierFromLink({ matchTruth: t, verified: true, crossSellerVerdict: "CONFLICT" })).toBe("EXCLUDED");
      expect(isPermanentLinkAllowed({ crossSellerVerdict: "CONFLICT" })).toBe(false);
    }
  });
});

describe("B. 기존 집계 보장 parity(그리드 전수)", () => {
  it("B-0 그리드 분모 고정", () => {
    expect(GRID.length).toBe(4 * 4 * (1 + 5 + 2 * 4) * 3 * 2 * 2);
  });
  it("B-1 🔴 Price Tier — 그리드 전수에서 변경 전(a732fe50)과 한 칸도 다르지 않다(기존 집계 보장)", () => {
    for (const g of GRID) expect(newTier(g), JSON.stringify(g)).toBe(oldTier(g));
  });
  it("B-1b 🔴 matchTruth 가 바뀐 칸은 «축 합계 SAME · PRESUMED_SAME 의 TEXT_CONFIRMED» 뿐이다(그 외 변화 0)", () => {
    const changed = GRID.filter((g) => newTruth(g) !== oldTruth(g));
    expect(changed.length).toBeGreaterThan(0);
    for (const g of changed) {
      expect(oldTruth(g), JSON.stringify(g)).toBe("TEXT_CONFIRMED");
      expect(newTruth(g), JSON.stringify(g)).toBe("SIMILAR");
      expect((g.verdict === "SAME" && g.ib === null) || g.verdict === "PRESUMED_SAME", JSON.stringify(g)).toBe(true);
    }
  });
  it("B-2 🔴 집계 근거(aggregation_basis) — 그리드 전수에서 변경 전과 한 칸도 다르지 않다", () => {
    for (const g of GRID) expect(basisOf(newTruth(g), g), JSON.stringify(g)).toBe(basisOf(oldTruth(g), g));
  });
  it("B-3 🔴 위장 제거 — 축 합계 SAME·PRESUMED 의 변경 전 TEXT_CONFIRMED 는 전부 SIMILAR 로 정직해졌다", () => {
    let n = 0;
    for (const g of GRID) {
      const axis = g.verdict === "SAME" && g.ib === null;
      if (!(axis || g.verdict === "PRESUMED_SAME")) continue;
      if (oldTruth(g) !== "TEXT_CONFIRMED") continue;
      n += 1;
      expect(newTruth(g), JSON.stringify(g)).toBe("SIMILAR");
    }
    expect(n).toBeGreaterThan(0);
  });
});

type Row = { set: string; id: string; human: string; o: ProductFacts; c: ProductFacts };
const FIX = join(__dirname, "fixtures");
const g59 = JSON.parse(readFileSync(join(FIX, "wu-059-gt-facts.json"), "utf8"));
const g68 = JSON.parse(readFileSync(join(FIX, "wu-068-new-gt.json"), "utf8"));
const origin: Record<string, ProductFacts> = {};
for (const [k, o] of Object.entries<any>(g59.origins)) origin[k] = productFactsFromIdentityDna(buildProductIdentityDna(o.canonicalProduct));
const rows: Row[] = [];
for (const [id, c] of Object.entries<any>(g59.candidates)) if (origin[c.searchId] && c.facts) rows.push({ set: "WU-059", id, human: c.humanGt, o: origin[c.searchId], c: c.facts });
for (const c of Object.values<any>(g68)) if (origin[c.searchId] && c.facts) rows.push({ set: "WU-068", id: c.id, human: c.gt, o: origin[c.searchId], c: c.facts });
for (const p of SAME05_PAIRS) rows.push({ set: "same05", id: p.id, human: p.human, o: p.origin, c: p.facts });

/** 🔴 운영 호출 순서 그대로(§5-B) — attach-match-truth.ts · decision.ts · run-domestic-price-check(priceTier). */
const table = rows.map((r) => {
  const cross = compareCrossSellerProducts(r.o, r.c);
  const ib = cross.identityBasis ?? null;
  const code = compareModelCode(r.o.brandModelCode, r.c.brandModelCode);
  const truth = deriveMatchTruth("low", code, cross.verdict, cross.blockers, cross.conflicts, !r.c.colorText, ib);
  const truthBefore = deriveMatchTruthA732fe50("low", code, cross.verdict, cross.blockers, cross.conflicts, !r.c.colorText, ib);
  const basis = resolveDomesticAggregationBasis({ matchTruth: truth, verified: false, crossSellerVerdict: cross.verdict, identityBasis: ib });
  return {
    ...r,
    verdict: cross.verdict,
    ib,
    truth,
    truthBefore,
    evidenceClass: matchEvidenceClass({ matchTruth: truth, crossSellerVerdict: cross.verdict, aggregationBasis: basis }),
    basis,
    tier: priceTierFromLink({ matchTruth: truth, verified: false, crossSellerVerdict: cross.verdict, aggregationBasis: basis }),
    tierBefore: priceTierFromLinkA732fe50({ matchTruth: truthBefore, verified: false }),
    eligibility: domesticAggregationEligibility(basis),
    link: isPermanentLinkAllowed({ crossSellerVerdict: cross.verdict }),
  };
});

describe("C. GT 66쌍 — 다섯 축 비교표(운영 경로)", () => {
  it("C-0 분모 고정(WU-059 14 · WU-068 19 · same05 33) + 표 출력", () => {
    expect(table.filter((t) => t.set === "WU-059")).toHaveLength(14);
    expect(table.filter((t) => t.set === "WU-068")).toHaveLength(19);
    expect(table.filter((t) => t.set === "same05")).toHaveLength(33);
    for (const t of table.filter((x) => x.verdict === "SAME" || x.verdict === "PRESUMED_SAME")) {
      // eslint-disable-next-line no-console
      console.log(
        `[CS3-FU-GT] ${t.set.padEnd(7)} ${t.id.padEnd(6)} human=${String(t.human).padEnd(9)} verdict=${String(t.verdict).padEnd(13)} ` +
          `truth ${String(t.truthBefore).padEnd(17)}→ ${String(t.truth).padEnd(17)} basis=${t.basis.padEnd(14)} class=${String(t.evidenceClass).padEnd(14)} ` +
          `tier ${t.tierBefore}→${t.tier} elig=${t.eligibility} link=${t.link}`,
      );
    }
  });
  it("C-1 🔴 Price Tier 는 GT 전 행에서 변경 전과 같다", () => {
    for (const t of table) expect(t.tier, `${t.set}/${t.id}`).toBe(t.tierBefore);
  });
  it("C-2 🔴 TEXT_CONFIRMED ⟺ 판정 SAME + BRAND_NAME (GT 전 행)", () => {
    for (const t of table) expect(t.truth === "TEXT_CONFIRMED", `${t.set}/${t.id}`).toBe(t.verdict === "SAME" && t.ib === "BRAND_NAME");
  });
  it("C-3 🔴 자동 집계(INCLUDED)는 실제 품번 근거 SAME 뿐 · AXIS/NAME 은 셀러 확인 · PRESUMED 는 제외", () => {
    for (const t of table) {
      if (t.eligibility === "INCLUDED") {
        expect(t.evidenceClass, t.id).toBe("CODE_CONFIRMED");
        expect(t.verdict, t.id).toBe("SAME");
      }
      if (t.evidenceClass === "AXIS_SCORE" || (t.evidenceClass === "NAME_ONLY" && t.verdict === "SAME")) {
        expect(t.eligibility, t.id).toBe("SELLER_CONFIRMATION_REQUIRED");
      }
      if (t.verdict === "PRESUMED_SAME") expect(t.eligibility, t.id).toBe("EXCLUDED");
    }
    expect(table.filter((t) => t.evidenceClass === "AXIS_SCORE").length).toBeGreaterThan(0);
    expect(table.filter((t) => t.evidenceClass === "NAME_ONLY" && t.verdict === "SAME").length).toBeGreaterThan(0);
  });
  it("C-4 🔴 하니스(same05Judge) = 운영 복제 — matchTruth·tier 동일(7번째 인자 누락 금지)", () => {
    for (const p of SAME05_PAIRS) {
      const j = same05Judge(p.origin, p.facts);
      const t = table.find((x) => x.set === "same05" && x.id === p.id)!;
      expect({ truth: j.truth, tier: j.tier }, p.id).toEqual({ truth: t.truth, tier: t.tier });
    }
  });
});

describe("D. 저장 → 읽기 일관성(근거 칸 null 포함)", () => {
  it("D-1 저장 verdict SAME 의 matchTruth 가 근거를 하나로 가른다", () => {
    expect(resolveStoredLinkAggregationBasis({ matchTruth: "SIMILAR", verified: false, crossSellerVerdict: "SAME" })).toBe("AXIS_SCORE");
    expect(resolveStoredLinkAggregationBasis({ matchTruth: "TEXT_CONFIRMED", verified: false, crossSellerVerdict: "SAME" })).toBe("NAME_ONLY");
    expect(resolveStoredLinkAggregationBasis({ matchTruth: "STRONG_IDENTIFIER", verified: false, crossSellerVerdict: "SAME" })).toBe("CODE_CONFIRMED");
  });
  it("D-2 🔴 SAME 이 아닌 저장 verdict(4-G 이전 PRESUMED 저장분 등)는 결과가 변경 전과 같다", () => {
    for (const truth of ["TEXT_CONFIRMED", "SIMILAR", "STRONG_IDENTIFIER", "INSUFFICIENT_EVIDENCE", "CONFLICT", null] as const)
      for (const verdict of ["PRESUMED_SAME", "SIMILAR", "UNKNOWN", "CONFLICT", null] as const)
        for (const verified of [false, true])
          expect(resolveStoredLinkAggregationBasis({ matchTruth: truth, verified, crossSellerVerdict: verdict })).toBe(
            resolveDomesticAggregationBasis({ matchTruth: truth, verified }),
          );
  });
  it("D-3 저장 근거 AXIS_SCORE(085 적용) · null(085 미적용 폴백) 모두 Price Tier COMPARISON", () => {
    expect(priceTierFromLink({ matchTruth: "SIMILAR", verified: false, crossSellerVerdict: "SAME", aggregationBasis: "AXIS_SCORE" })).toBe("COMPARISON");
    expect(priceTierFromLink({ matchTruth: "SIMILAR", verified: false, crossSellerVerdict: "SAME", aggregationBasis: null })).toBe("COMPARISON");
    expect(priceTierFromLink({ matchTruth: "SIMILAR", verified: false, crossSellerVerdict: "SIMILAR" })).toBe("REFERENCE");
    /** 레거시(030 이전 · matchTruth null)는 변경 전 그대로. */
    expect(priceTierFromLink({ matchTruth: null, verified: true })).toBe("EXACT");
    expect(priceTierFromLink({ matchTruth: null, verified: false })).toBe("COMPARISON");
  });
});

describe("E. 화면 — 등급·문장·정렬·레이더", () => {
  it("E-1 화면 등급은 Identity 먼저(축 합계 SAME = 🟢 · PRESUMED = 🟡) · CONFLICT 근거는 덮지 않는다", () => {
    expect(identityMatchDisplay("SIMILAR", "SAME").tier).toBe("SAME");
    expect(identityMatchDisplay("SIMILAR", "PRESUMED_SAME").tier).toBe("PRESUMED_SAME");
    expect(identityMatchDisplay("SIMILAR", "SIMILAR").tier).toBe("SIMILAR");
    expect(identityMatchDisplay("CONFLICT", "PRESUMED_SAME").tier).toBe("CONFLICT");
    /** 🔴 식별자 등급은 추정 배지로 깎이지 않는다(회귀가 잡은 결함 · wu-133). */
    expect(identityMatchDisplay("EXACT_IDENTIFIER", "PRESUMED_SAME").tier).toBe("SAME");
    expect(identityMatchDisplay("TEXT_CONFIRMED", "PRESUMED_SAME").tier).toBe("PRESUMED_SAME");
  });
  it("E-2 근거 문장 — 축 합계 SAME 에 「닮았다는 것 말고는 근거가 없음」을 쓰지 않는다", () => {
    const axis = matchEvidenceNote("SIMILAR", "SAME", "AXIS_SCORE");
    expect(axis).toContain("여러 축");
    expect(axis).not.toBe(domesticEvidenceNote("SIMILAR"));
    expect(matchEvidenceNote("SIMILAR", "PRESUMED_SAME")).toContain("추정");
    expect(matchEvidenceNote("TEXT_CONFIRMED", "SAME")).toContain("정확한 상품명");
    expect(matchEvidenceNote("SIMILAR", "SIMILAR")).toBe(domesticEvidenceNote("SIMILAR"));
  });
  it("E-3 🔴 정렬 역전 없음 — 품번 > 상품명 > 축 합계 > 추정 > 유사(점수가 반대여도)", () => {
    const base = { verified: false, matchReasons: [] as string[] };
    const sorted = sortDomesticCandidatesByTrust([
      { ...base, id: "sim", matchTruth: "SIMILAR" as const, crossSellerVerdict: "SIMILAR", matchConfidence: 0.99 },
      { ...base, id: "score", matchTruth: "TEXT_CONFIRMED" as const, crossSellerVerdict: "SIMILAR", matchConfidence: 0.97 },
      { ...base, id: "pre", matchTruth: "SIMILAR" as const, crossSellerVerdict: "PRESUMED_SAME", matchConfidence: 0.95 },
      { ...base, id: "axis", matchTruth: "SIMILAR" as const, crossSellerVerdict: "SAME", aggregationBasis: "AXIS_SCORE", matchConfidence: 0.2 },
      { ...base, id: "name", matchTruth: "TEXT_CONFIRMED" as const, crossSellerVerdict: "SAME", matchConfidence: 0.1 },
      { ...base, id: "code", matchTruth: "STRONG_IDENTIFIER" as const, crossSellerVerdict: "SAME", matchConfidence: 0.05 },
    ]);
    expect(sorted.map((c) => c.id)).toEqual(["code", "name", "axis", "pre", "score", "sim"]);
  });
  it("E-4 레이더 신뢰도 — 증거 등급이 있으면 그것이 먼저(축 합계·추정 = 변경 전과 같은 MEDIUM)", () => {
    const radarLevel = (bestMatchTruth: string | null, bestEvidenceClass?: string | null) =>
      computeRadar({
        marketCase: null,
        landedCostKrw: null,
        recommendedPriceKrw: null,
        domesticLowestPriceKrw: null,
        domesticAveragePriceKrw: null,
        domesticBasis: "NONE",
        searchInterest: "unknown",
        bestMatchTruth: bestMatchTruth as never,
        bestEvidenceClass,
      }).axes.find((a) => a.key === "matchConfidence")!.state;
    expect(radarLevel("SIMILAR", "AXIS_SCORE")).toEqual({ status: "SCORED", level: "MEDIUM" });
    expect(radarLevel("SIMILAR", "PRESUMED_SAME")).toEqual({ status: "SCORED", level: "MEDIUM" });
    expect(radarLevel("SIMILAR", "SIMILAR")).toEqual({ status: "SCORED", level: "LOW" });
    expect(radarLevel("TEXT_CONFIRMED")).toEqual({ status: "SCORED", level: "MEDIUM" });
    expect(radarLevel("STRONG_IDENTIFIER", "CODE_CONFIRMED")).toEqual({ status: "SCORED", level: "HIGH" });
  });
});

/** 🔴 소스 문자열 검사는 주석을 벗기고 한다(헌장 §5). */
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const ROOT = join(__dirname, "../../../../../..");
const read = (p: string) => strip(readFileSync(join(ROOT, p), "utf8"));

describe("F. 운영 배선(소스)", () => {
  it("F-1 링크 API 가 Identity·저장 근거를 화면까지 싣는다", () => {
    const src = read("src/app/api/domestic-price-sources/links/route.ts");
    expect(src).toMatch(/crossSellerVerdict:\s*l\.crossSellerVerdict/);
    expect(src).toMatch(/aggregationBasis:\s*l\.aggregationBasis/);
  });
  it("F-2 실시간 경로의 Price Tier 두 곳이 모두 verdict 를 넘긴다", () => {
    const src = read("src/app/api/price-history/_lib/run-domestic-price-check.ts");
    const calls = src.match(/priceTierFromLink\(\{[\s\S]*?\}\)/g) ?? [];
    expect(calls.length).toBe(2);
    for (const c of calls) expect(c).toMatch(/crossSellerVerdict:\s*best\.crossSellerVerdict/);
  });
  it("F-3 읽기 쪽 재계산은 단일 owner(resolveStoredLinkAggregationBasis) 를 쓴다", () => {
    const src = read("src/app/api/price-history/_lib/market-intelligence.ts");
    expect(src.match(/resolveStoredLinkAggregationBasis\(/g)?.length).toBe(2);
    expect(src).not.toMatch(/resolveDomesticAggregationBasis\(/);
  });
});
