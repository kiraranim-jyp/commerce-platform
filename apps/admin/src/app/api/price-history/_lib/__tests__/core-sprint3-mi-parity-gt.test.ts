import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProductIdentityDna, productFactsFromIdentityDna, type ProductFacts } from "@commerce/shared";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { compareModelCode } from "@commerce/crawler/src/comparison-search/model-code";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import { SAME05_PAIRS } from "./core-same05-gt";
import {
  domesticAggregationEligibility,
  isPermanentLinkAllowed,
  resolveDomesticAggregationBasis,
} from "../domestic-price-aggregation-basis";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 — **GT 66쌍 · 운영 경로 그대로** 의 저장·집계 parity
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 운영 호출 순서를 그대로 베낀다(§5-B) — `compareCrossSellerProducts` → `identityBasis` 를
 *    **7번째 인자로** `deriveMatchTruth` 에 넘긴다(attach-match-truth.ts:118 · decision.ts:124).
 *    🔴 `same05Judge` 는 그 인자를 넘기지 않아(레거시 경로) 축 합계 SAME 을 STRONG 으로 읽는다 —
 *       그 헬퍼로 집계 자격을 재면 «거짓 CODE_CONFIRMED» 가 나온다(이 세션 실측 S1-6).
 * 🟢 기대: 정식 링크 = verdict SAME 뿐 · 자동 포함(INCLUDED) = 실제 품번 근거(BRAND_CODE*) 뿐 ·
 *    AXIS_SCORE/NAME_ONLY 자동 포함 0.
 */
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

const judged = rows.map((r) => {
  const cross = compareCrossSellerProducts(r.o, r.c);
  const ib = (cross as { identityBasis?: "BRAND_CODE" | "BRAND_NAME" | "BRAND_CODE_NAME" | null }).identityBasis ?? null;
  const truth = deriveMatchTruth("low", compareModelCode(r.o.brandModelCode, r.c.brandModelCode), cross.verdict, cross.blockers, cross.conflicts, !r.c.colorText, ib);
  const basis = resolveDomesticAggregationBasis({ matchTruth: truth, verified: false, crossSellerVerdict: cross.verdict, identityBasis: ib } as never);
  return { ...r, verdict: cross.verdict, ib, truth, basis, eligibility: domesticAggregationEligibility(basis) };
});

describe("GT parity — 운영 경로", () => {
  it("G-0 분모 고정(WU-059 14 · WU-068 19 · same05 33)", () => {
    expect(judged.filter((j) => j.set === "WU-059")).toHaveLength(14);
    expect(judged.filter((j) => j.set === "WU-068")).toHaveLength(19);
    expect(judged.filter((j) => j.set === "same05")).toHaveLength(33);
  });
  it("G-1 🔴 정식 링크 자격 ⟺ 최종 verdict SAME", () => {
    for (const j of judged) expect(isPermanentLinkAllowed({ crossSellerVerdict: j.verdict })).toBe(j.verdict === "SAME");
  });
  it("G-2 🔴 자동 집계(INCLUDED)는 실제 품번 근거(BRAND_CODE·BRAND_CODE_NAME)가 있는 SAME 뿐", () => {
    for (const j of judged.filter((x) => x.eligibility === "INCLUDED")) {
      expect(j.verdict, j.id).toBe("SAME");
      expect(["BRAND_CODE", "BRAND_CODE_NAME"], j.id).toContain(j.ib);
    }
  });
  it("G-3 🔴 AXIS_SCORE · NAME_ONLY 는 자동 집계 0 · 판매자 확인 필요", () => {
    for (const j of judged.filter((x) => x.basis === "AXIS_SCORE" || x.basis === "NAME_ONLY")) {
      expect(j.eligibility, j.id).toBe("SELLER_CONFIRMATION_REQUIRED");
    }
    expect(judged.filter((x) => x.basis === "AXIS_SCORE").length).toBeGreaterThan(0);
  });
  it("G-4 🔴 축 합계 SAME(identityBasis null)은 CODE_CONFIRMED 가 아니다", () => {
    for (const j of judged.filter((x) => x.verdict === "SAME" && x.ib === null)) expect(j.basis, j.id).toBe("AXIS_SCORE");
  });
  it("G-5 B226AC141(S1-5 · human DIFFERENT)은 실제 상세 근거(Long Sleeve ↔ T-Shirt)로 CONFLICT · 링크 0", () => {
    for (const j of judged.filter((x) => x.id === "S1-5")) {
      expect(j.verdict).toBe("CONFLICT");
      expect(j.human).toBe("DIFFERENT");
    }
  });
});
