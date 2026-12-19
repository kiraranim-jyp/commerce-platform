import { describe, expect, it } from "vitest";
import { withConfidence } from "@commerce/crawler/src/comparison-search/match";
import { deriveMatchTruth, isColorUnverified } from "@commerce/crawler/src/comparison-search/match-truth";
import { compareModelCode } from "@commerce/crawler/src/comparison-search/model-code";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";
import type { ComparisonCandidate, ComparisonQuery } from "@commerce/crawler/src/comparison-search/types";
import {
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationProvenance,
} from "../domestic-price-aggregation-basis";

/**
 * 🔴🔴 MI-STOCK-CODE-01 — CPO 보완 지시(2026-12-13) §3-A 의 네 조건 표.
 *
 *   브랜드   품번                   기대
 *   확인     완전 일치              CODE_CONFIRMED
 *   확인     B 정규화 후 완전 일치   CODE_CONFIRMED
 *   미확인   B 정규화 후 완전 일치   집계 제외
 *   불일치   B 정규화 후 완전 일치   집계 제외
 *
 * 「브랜드 확인」 = 후보 «페이지 브랜드 칸». 제목에 브랜드가 있는 것은 확인이 아니다.
 * 판정은 운영 함수 순서 그대로다 — withConfidence → deriveMatchTruth → D1 provenance.
 */
function d1(originCode: string, originTitle: string, candTitle: string, pageBrand: string | null) {
  const ou = `https://bobochoses.com/en-kr/products/${originCode.toLowerCase()}-x`;
  const query: ComparisonQuery = {
    title: originTitle,
    brand: "Bobo Choses",
    sourceUrl: ou,
    facts: { ...productFactsFromListing({ title: originTitle, url: ou, brand: "Bobo Choses" }), brandModelCode: originCode },
  };
  const cu = "https://www.donokids.com/shop/shopdetail.html?branduid=1";
  const cand = {
    title: candTitle,
    url: cu,
    price: { amount: 1, currency: "KRW" },
    facts: productFactsFromListing({ title: candTitle, url: cu, brand: pageBrand }),
  } as unknown as ComparisonCandidate;
  const [r] = withConfidence(query, [cand]);
  const truth = deriveMatchTruth(
    r!.matchLevel!,
    compareModelCode(originCode, r!.facts?.brandModelCode ?? null),
    r!.crossSellerVerdict,
    r!.crossSellerBlockers,
    r!.crossSellerConflicts,
    isColorUnverified(query.facts!.colorText, r!.facts?.colorText),
  );
  /* 🔴 운영(run-domestic-price-check)과 같은 입력 — 판정기의 보류 사유를 함께 넘긴다. */
  const prov = resolveDomesticAggregationProvenance({ matchTruth: truth, axes: r!.crossSellerAxes, judgementBlockers: r!.crossSellerBlockers });
  return { basis: prov.basis, included: qualifiesForDomesticPriceAggregation(prov.basis), normalized: r!.modelCodeNormalization ?? null, truth, blockers: (r!.crossSellerBlockers ?? []).map((b) => b.blocker) };
}

const OT = "Bobo Choses Bolder half zipped sweatshirt";

describe("CPO §3-A 네 조건", () => {
  it("① 브랜드 확인 + 완전 일치 → CODE_CONFIRMED", () => {
    const r = d1("B226AC114", OT, "Bobo Choses Bolder half zipped sweatshirt B226AC114", "Bobo Choses");
    expect(r.basis).toBe("CODE_CONFIRMED");
    expect(r.included).toBe(true);
    expect(r.normalized).toBeNull();
  });
  it("② 브랜드 확인 + B 정규화 후 완전 일치 → CODE_CONFIRMED", () => {
    const r = d1("B226AC114", OT, "Bobo Choses Bolder half zipped sweatshirt #226AC114", "Bobo Choses");
    expect(r.basis).toBe("CODE_CONFIRMED");
    expect(r.included).toBe(true);
    expect(r.normalized?.candidateToken).toBe("226AC114");
  });
  it("③ 🔴 브랜드 미확인(페이지 칸 없음 · 제목엔 있음) + B 정규화 → 집계 제외", () => {
    const r = d1("B226AC114", OT, "[[보보쇼즈] Bobo Choses Bolder half zipped sweatshirt #226AC114 #branded]", null);
    expect(r.included).toBe(false);
    expect(r.normalized).toBeNull();
  });
  it("④ 🔴 브랜드 불일치 + B 정규화 → 집계 제외", () => {
    const r = d1("B226AC114", OT, "Bolder half zipped sweatshirt #226AC114", "Mini Rodini");
    expect(r.included).toBe(false);
    expect(r.normalized).toBeNull();
  });
});

describe("CPO 최종 보완 — 이미 배포된 D1 의 «브랜드 미확인 + 품번 완전 일치» 경로 차단", () => {
  it("⑤ 🔴 브랜드 미확인 + 품번 완전 일치 → 집계 제외(전에는 CODE_CONFIRMED 였다)", () => {
    const r = d1("B226AC009", "Hug Hairy Monster T-shirt", "[보보쇼즈] Hug Hairy Monster T-shirt B226AC009", null);
    /* 🔵 KIDS 필수정보 흐름(CPO 승인 2026-12-16) — 「브랜드 미확인」이 원본/후보로 갈렸다. 진단만 바뀌고 verdict 는 같다. */
    expect(r.blockers).toContain("CANDIDATE_BRAND_UNCONFIRMED");
    /** 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — 보류(PRESUMED)의 matchTruth 는 SIMILAR(TEXT_CONFIRMED 위장 제거) · 식별자 등급이 아니다. */
    expect(r.truth).toBe("SIMILAR");
    expect(["EXACT_IDENTIFIER", "STRONG_IDENTIFIER"]).not.toContain(r.truth);
    expect(r.basis).not.toBe("CODE_CONFIRMED");
    expect(r.included).toBe(false);
  });
  it("⑥ 🔴 브랜드 불일치 + 품번 완전 일치 → 집계 제외", () => {
    const r = d1("B226AC009", "Hug Hairy Monster T-shirt", "Hug Hairy Monster T-shirt B226AC009", "Mini Rodini");
    expect(r.included).toBe(false);
  });
  it("사람이 동일상품으로 확정하면(셀러 확인) 브랜드 미확인이어도 자격 — 판매자 확인 축", () => {
    const p = resolveDomesticAggregationProvenance({ matchTruth: "TEXT_CONFIRMED", judgementBlockers: ["BRAND_UNCONFIRMED"], ceoConfirmedSame: true });
    expect(p).toEqual({ basis: "SELLER_CONFIRMED", source: "SELLER_REVIEW" });
  });
  it("엔진 자동확정(verified)도 브랜드 미확인이면 자격이 아니다", () => {
    const p = resolveDomesticAggregationProvenance({ matchTruth: "STRONG_IDENTIFIER", verified: true, judgementBlockers: [{ blocker: "BRAND_MISMATCH" }] });
    expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(false);
  });
  it("사유를 모르는 과거 행(판정기 이전)은 예전 그대로 — 저장된 식별자 링크를 지우지 않는다", () => {
    expect(resolveDomesticAggregationProvenance({ matchTruth: "EXACT_IDENTIFIER", verified: true }).basis).toBe("CODE_CONFIRMED");
  });
});

describe("donokids 4쌍(Production candidate_reviews 실제 제목 · 페이지 브랜드 칸 없음) — 전부 집계 제외", () => {
  const PAIRS: [string, string, string][] = [
    ["B226AC114", "Bobo Choses Bolder half zipped sweatshirt", "[[보보쇼즈] Bobo Choses Bolder half zipped sweatshirt #226AC114 #branded]"],
    ["B226AC009", "Hug Hairy Monster T-shirt", "[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]"],
    ["B226AC038", "Hidden Monster sweatshirt", "[[보보쇼즈] Hidden Monster sweatshirt #226AC038]"],
    ["B226AC036", "Mush Monster Duo sweatshirt", "[[보보쇼즈] Mush Monster Duo sweatshirt #226AC036]"],
  ];
  for (const [code, ot, ct] of PAIRS) {
    it(`${code} → 정규화 없음 · 집계 제외`, () => {
      const r = d1(code, ot, ct, null);
      expect(r.normalized).toBeNull();
      expect(r.included).toBe(false);
    });
  }
});
