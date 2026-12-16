import { describe, expect, it } from "vitest";
import type { ProductFacts } from "@commerce/shared";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import { decideCandidateEvidence } from "@commerce/crawler/src/comparison-search/decision";
import {
  domesticAggregationEligibility,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationProvenance,
} from "../domestic-price-aggregation-basis";
import { selectMiSameCandidates } from "../../../../pipeline/commerce/mi-same-candidates";
import { domesticMatchDisplay, identityMatchDisplay } from "../../../../pipeline/commerce/match-display";
import type { GeminiTransientRow } from "../../../../pipeline/commerce/GeminiTransientCandidates";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CORE SPRINT 3 STEP 4-E/4-F(CPO 결정 A·B · 2026-12-16) — 핵심 식별 조합 SAME 과 집계 자격 분리
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 판정 순서: ① 키즈↔성인 제외 ② 단품↔세트/N팩 제외 ③ 브랜드+품번 ④ 브랜드+상품명 ⑤ 하나라도 → SAME.
 * 집계: 브랜드+품번(+상품명) ⟹ 포함 · 브랜드+상품명 ⟹ 셀러 확인 전 제외 · HOLD/EXCLUDE ⟹ 제외.
 * 🔴 네트워크 0 · 운영 판정 함수를 **직접** 부른다(복제 산식 0).
 */

const facts = (over: Partial<ProductFacts>): ProductFacts =>
  ({
    sourceUrl: "https://bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt",
    urlSlug: null,
    brand: "Bobo Choses",
    brandModelCode: null,
    sellerSku: null,
    title: "Hug Hairy Monster T-shirt",
    coreTitleTokens: ["hug", "hairy", "monster", "shirt"],
    categoryText: "t-shirts",
    colorText: "light blue",
    materialText: null,
    fitText: null,
    ageRangeText: null,
    sizeLabels: [],
    audienceSignals: ["kids"],
    imageUrls: [],
    ...over,
  }) as ProductFacts;

const ORIGIN = facts({ brandModelCode: "B226AC009" });
const cand = (over: Partial<ProductFacts>) =>
  facts({ sourceUrl: "https://shop.example.kr/goods/1", ...over });
const kinds = (xs: { blocker: string }[] | undefined) => (xs ?? []).map((b) => b.blocker);

describe("A. SAME 정책 — 핵심 조합", () => {
  it("A-1 브랜드+품번 ⟹ SAME(BRAND_CODE) — 상품명 표기가 달라도", () => {
    const m = compareCrossSellerProducts(
      ORIGIN,
      cand({ brandModelCode: "B226AC009", title: "보보쇼즈 아동 티셔츠", coreTitleTokens: ["아동", "티셔츠"] }),
    );
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_CODE");
  });

  it("A-2 브랜드+상품명 ⟹ SAME(BRAND_NAME) — 품번 미수집", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({}));
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_NAME");
  });

  it("A-3 브랜드+품번+상품명 ⟹ SAME(BRAND_CODE_NAME)", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ brandModelCode: "B226AC009" }));
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_CODE_NAME");
  });

  it("A-4 품번이 달라도 브랜드+상품명이면 SAME — 품번 차이는 conflicts 에 보존", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ brandModelCode: "B226AB040" }));
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_NAME");
    expect(m.conflicts.map((c) => c.conflict)).toContain("MODEL_CODE");
    expect(m.reasons.some((r) => r.includes("품번 차이는 근거로 보존"))).toBe(true);
  });

  it("A-5 상품명 안의 브랜드 별칭·#품번 토큰은 상품명 비교에서 걷어낸다(donokids 모양)", () => {
    const m = compareCrossSellerProducts(
      ORIGIN,
      cand({
        title: "[보보쇼즈] Hug Hairy Monster T-shirt #226AC009",
        coreTitleTokens: ["보보쇼즈", "hug", "hairy", "monster", "shirt", "226ac009"],
      }),
    );
    expect(m.verdict).toBe("SAME");
  });

  it("A-6 소재 차이 단독으로 EXCLUDE/HOLD 하지 않는다 — 관측으로 보존", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", materialText: "organic cotton 100%" }),
      cand({ materialText: "100% polyester" }),
    );
    expect(m.verdict).toBe("SAME");
    expect(kinds(m.observedDifferences)).toContain("MATERIAL");
    expect(kinds(m.blockers)).not.toContain("MATERIAL");
  });

  it("A-7 사이즈·시즌은 일치 조건이 아니다 — 사이즈 표기·시즌 코드가 달라도 SAME", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", sizeLabels: ["2Y", "4Y"] }),
      cand({ sizeLabels: ["6-12M"], title: "Hug Hairy Monster T-shirt AW26" }),
    );
    expect(m.verdict).toBe("SAME");
  });
});

describe("B. 제외 우선 · 보호 유지(Negative)", () => {
  it("B-1 키즈↔성인 ⟹ CONFLICT(상품명이 같아도)", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ audienceSignals: ["women"] }));
    expect(m.verdict).toBe("CONFLICT");
    expect(m.identityBasis ?? null).toBeNull();
  });

  it("B-2 단품↔세트/N팩 ⟹ SAME 이 아니다(상품명이 같아도)", () => {
    const m = compareCrossSellerProducts(
      ORIGIN,
      cand({ title: "Hug Hairy Monster T-shirt 3 Pack", coreTitleTokens: ["hug", "hairy", "monster", "shirt", "3", "pack"] }),
    );
    expect(m.verdict).not.toBe("SAME");
  });

  it("B-3 상품명이 한 토큰이라도 다르면 브랜드+상품명 조합이 아니다(부분 일치 금지)", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ coreTitleTokens: ["hug", "hairy", "monster", "shirt", "long", "sleeve"] }));
    expect(m.identityBasis ?? null).toBeNull();
    /** 🔴 기존 «축 합계» SAME 경로는 이 WU 가 바꾸지 않았다(이 입력은 그 경로로 SAME 이다 · 보고서 잔여 위험). */
  });

  it("B-4 상품군 낱말만 같으면 상품명 확인이 아니다", () => {
    const m = compareCrossSellerProducts(
      facts({ coreTitleTokens: ["shirt"], title: "T-shirt" }),
      cand({ coreTitleTokens: ["shirt"], title: "T-shirt" }),
    );
    expect(m.identityBasis ?? null).toBeNull();
  });

  it("B-5 브랜드 미확인 ⟹ 조합 불가(검색 스니펫·추정 브랜드를 쓰지 않는다)", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ brand: null }));
    expect(m.verdict).not.toBe("SAME");
    /* 🔵 KIDS 필수정보 흐름(CPO 승인 2026-12-16) — 「브랜드 미확인」이 원본/후보로 갈렸다. 진단만 바뀌고 verdict 는 같다. */
    expect(kinds(m.blockers)).toContain("CANDIDATE_BRAND_UNCONFIRMED");
  });

  /**
   * 🔵 세션 4(CPO 최종 판정 1) — **색상은 필수 동일성 조건이 아니다.** 세션 3 의 B-6·B-7 은 「색상 보호 유지」를
   *    단언했고 CPO 가 그 유지를 반려했다 ⟹ 기대를 «새 정책» 으로 갱신하고, 색상 차이가 **사라지지 않고 관측으로
   *    남는다** 는 단언을 더했다(옵션 정보 보존).
   */
  it("B-6 🔵 색상 한쪽만 확인돼도 브랜드+품번이면 조합이 선다(색상은 필수 조건이 아니다)", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ colorText: null, brandModelCode: "B226AC009" }));
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_CODE_NAME");
  });

  it("B-7 🔵 색상 이름이 다르면(COLOR_VARIANT) SAME 이지만 그 차이는 관측으로 남는다(옵션 차이)", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", colorText: "grey melange" }),
      cand({ brandModelCode: "B226AC009", colorText: "graystone" }),
    );
    expect(m.verdict).toBe("SAME");
    expect(kinds(m.blockers)).not.toContain("COLOR_VARIANT");
    expect((m.observedDifferences ?? []).map((o) => o.blocker), "🔴 색상 차이가 사라졌다 — 옵션 정보 보존 위반").toContain("COLOR_VARIANT");
  });

  it("B-7b 🔴 핵심 조합이 아니면 COLOR_VARIANT 는 그대로 SAME 을 막는다(조합 밖 색상 보호는 불변)", () => {
    const m = compareCrossSellerProducts(
      facts({ colorText: "grey melange" }),
      cand({ brandModelCode: null, coreTitleTokens: ["hug", "hairy", "monster"], colorText: "graystone" }),
    );
    expect(m.identityBasis ?? null).toBeNull();
    expect(m.verdict).not.toBe("SAME");
    expect(kinds(m.blockers)).toContain("COLOR_VARIANT");
  });

  it("B-8 🔴 조합이 SAME 을 못 세우면 내렸던 보류가 그대로 돌아온다(차단 축 = 같은 판매처의 다른 리스팅)", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", colorText: "grey melange", materialText: "cotton 100%" }),
      cand({ sourceUrl: "https://bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt-other-listing", brandModelCode: "B226AC009", colorText: "graystone", materialText: "polyester 100%" }),
    );
    expect(m.verdict).not.toBe("SAME");
    expect(kinds(m.blockers)).toEqual(expect.arrayContaining(["SAME_SELLER_DISTINCT_LISTING", "COLOR_VARIANT", "MATERIAL"]));
    expect(m.observedDifferences ?? []).toEqual([]);
  });
});

describe("C. Identity(표시 SAME) 와 집계 자격의 분리", () => {
  const truthOf = (m: ReturnType<typeof compareCrossSellerProducts>, codeEv: "exact" | "conflict" | "unavailable") =>
    deriveMatchTruth("medium", codeEv, m.verdict, m.blockers, m.conflicts, false, m.identityBasis);

  it("C-1 브랜드+품번 SAME ⟹ 식별자 등급 · CODE_CONFIRMED · INCLUDED", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ brandModelCode: "B226AC009" }));
    const truth = truthOf(m, "exact");
    const p = resolveDomesticAggregationProvenance({ matchTruth: truth, verified: true, identityBasis: m.identityBasis });
    expect(p.basis).toBe("CODE_CONFIRMED");
    expect(domesticAggregationEligibility(p.basis)).toBe("INCLUDED");
  });

  it("C-2 브랜드+상품명 SAME(품번 다름) ⟹ 표시는 SAME 등급 · 근거 NAME_ONLY · 셀러 확인 필요", () => {
    const m = compareCrossSellerProducts(ORIGIN, cand({ brandModelCode: "B226AB040" }));
    const truth = truthOf(m, "conflict");
    /**
     * 🔵 세션 3(CPO 판정 2-2) — matchTruth 는 «근거» 라 TEXT_CONFIRMED(품번 근거 아님 · 의미 불변)이고,
     *    화면 등급은 Identity(crossSellerVerdict) 를 먼저 읽어 SAME 이다(HOLD 처럼 보이지 않는다).
     */
    expect(truth).toBe("TEXT_CONFIRMED");
    expect(identityMatchDisplay(truth, m.verdict).tier).toBe("SAME");
    expect(domesticMatchDisplay(truth).tier).toBe("PRESUMED_SAME");
    const decision = decideCandidateEvidence({
      match: { confidence: 0.5, level: "medium", reasons: [] },
      modelCode: "conflict",
      options: "unavailable",
      image: "unavailable",
      crossSeller: m.verdict,
      crossSellerBlockers: m.blockers,
      crossSellerConflicts: m.conflicts,
      crossSellerIdentityBasis: m.identityBasis,
    });
    expect(decision.decision).not.toBe("auto_confirm");
    const p = resolveDomesticAggregationProvenance({ matchTruth: truth, verified: false, identityBasis: m.identityBasis });
    expect(p.basis).toBe("NAME_ONLY");
    expect(domesticAggregationEligibility(p.basis)).toBe("SELLER_CONFIRMATION_REQUIRED");
    expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(false);
  });

  it("C-3 브랜드+상품명 SAME 은 엔진 자동확정(verified) 으로도 자격을 얻지 않는다", () => {
    const p = resolveDomesticAggregationProvenance({ matchTruth: "STRONG_IDENTIFIER", verified: true, identityBasis: "BRAND_NAME" });
    expect(p.basis).toBe("NAME_ONLY");
  });

  it("C-4 셀러가 확인하면 포함된다", () => {
    const p = resolveDomesticAggregationProvenance({
      matchTruth: "STRONG_IDENTIFIER",
      ceoConfirmedSame: true,
      identityBasis: "BRAND_NAME",
    });
    expect(p.basis).toBe("SELLER_CONFIRMED");
    expect(domesticAggregationEligibility(p.basis)).toBe("INCLUDED");
  });

  it("C-5 HOLD(TEXT_CONFIRMED) · EXCLUDE(CONFLICT) 는 제외", () => {
    expect(domesticAggregationEligibility(resolveDomesticAggregationProvenance({ matchTruth: "TEXT_CONFIRMED" }).basis)).not.toBe("INCLUDED");
    expect(domesticAggregationEligibility(resolveDomesticAggregationProvenance({ matchTruth: "CONFLICT", axes: [] }).basis)).toBe("EXCLUDED");
  });

  it("C-6 🔴 판정기가 품번 충돌을 «보지 못한» SAME 은 여전히 CONFLICT(호출부 품번이 다르면)", () => {
    expect(deriveMatchTruth("medium", "conflict", "SAME", [], [], false)).toBe("CONFLICT");
  });

  it("C-7 화면 가격 선별기 — 국내 NAME_ONLY SAME 은 «셀러 확인 필요» 로 빠지고 SAME 행으로 남는다", () => {
    const row = {
      domain: "shop.example.kr",
      discoveredUrl: "https://shop.example.kr/goods/1",
      market: "KR",
      matchTruth: "TEXT_CONFIRMED",
      crossSellerVerdict: "SAME",
      domesticAggregationBasis: "NAME_ONLY",
      priceAmount: 88000,
      priceCurrency: "KRW",
      priceStatus: "VERIFIED_CURRENT",
      soldOut: false,
    } as unknown as GeminiTransientRow;
    const sel = selectMiSameCandidates([row], "KR");
    expect(sel.priced).toHaveLength(0);
    expect(sel.sameButExcluded.map((x) => x.reason)).toEqual(["SELLER_CONFIRMATION_REQUIRED"]);
    const code = { ...row, matchTruth: "STRONG_IDENTIFIER", domesticAggregationBasis: "CODE_CONFIRMED" } as GeminiTransientRow;
    expect(selectMiSameCandidates([code], "KR").sameButExcluded.map((x) => x.reason)).not.toContain(
      "SELLER_CONFIRMATION_REQUIRED",
    );
  });
});

describe("D. 세션 3·4(CPO 판정) — FIT 비차단 · 하드 제외는 D2 둘뿐(색상 해제 · 세션 4)", () => {
  it("D-1 FIT 차이 + 핵심 조합 ⟹ SAME · 핏 차이는 관측으로 보존(비교 자체는 그대로)", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", fitText: "slim fit" }),
      cand({ fitText: "oversized fit" }),
    );
    expect(m.verdict).toBe("SAME");
    expect(kinds(m.observedDifferences)).toContain("FIT");
    expect(m.reasons.some((r) => r.startsWith("관측: ") && r.includes("핏"))).toBe(true);
  });

  it("D-2 핵심 조합이 아니면 FIT 차이는 그대로 보류다", () => {
    const m = compareCrossSellerProducts(
      facts({ fitText: "slim fit" }),
      cand({ fitText: "oversized fit", coreTitleTokens: ["hug", "monster", "shirt"] }),
    );
    expect(kinds(m.blockers)).toContain("FIT");
  });

  it("D-3 상품군 충돌 + 핵심 조합 ⟹ SAME(하드 제외 아님) · 충돌은 conflicts 에 근거로 보존", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", categoryText: "t-shirts" }),
      cand({ brandModelCode: "B226AC009", categoryText: "dresses" }),
    );
    expect(m.conflicts.map((c) => c.conflict), "🔴 입력이 상품군 충돌을 만들지 못했다 — 이 단언이 측정하지 못한다").toContain("CATEGORY");
    expect(m.verdict).toBe("SAME");
    expect(m.reasons.some((r) => r.startsWith("관측: ") && r.includes("하드 제외 아님"))).toBe(true);
  });

  it("D-4 🔵 색상 충돌 + 핵심 조합 ⟹ SAME(세션 4 · 색상은 하드 제외가 아니다) · 충돌은 근거로 보존", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", colorText: "light blue" }),
      cand({ brandModelCode: "B226AC009", colorText: "red" }),
    );
    expect(m.verdict).toBe("SAME");
    expect(m.conflicts.map((c) => c.conflict), "🔴 색상 충돌 근거가 사라졌다").toContain("COLOR");
    expect(m.reasons.some((r) => r.startsWith("관측: 색상") && r.includes("하드 제외 아님"))).toBe(true);
  });

  it("D-4b 🔴 색상 충돌 + 핵심 조합 없음 ⟹ 기존 그대로 CONFLICT", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", colorText: "light blue" }),
      cand({ brandModelCode: null, coreTitleTokens: ["hug", "hairy"], colorText: "red" }),
    );
    expect(m.verdict).toBe("CONFLICT");
  });

  it("D-5 🔴 핵심 조합이 아니면 상품군·품번 충돌은 기존 그대로 CONFLICT", () => {
    const m = compareCrossSellerProducts(
      ORIGIN,
      cand({ brandModelCode: "B226AB040", coreTitleTokens: ["booty", "ghosts", "shirt"], title: "Booty Ghosts T-shirt" }),
    );
    expect(m.verdict).toBe("CONFLICT");
  });

  it("D-6 🔴 조합 후보여도 SAME 을 못 세우면(같은 판매처의 다른 리스팅) SAME 이 아니다", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", colorText: "grey melange" }),
      cand({ sourceUrl: "https://bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt-other-listing", brandModelCode: "B226AB040", colorText: "graystone" }),
    );
    expect(m.verdict).not.toBe("SAME");
    expect(m.identityBasis ?? null).toBeNull();
    expect(kinds(m.blockers)).toContain("SAME_SELLER_DISTINCT_LISTING");
  });

  it("D-7 🔴 조합 후보인데 SAME 을 못 세우면 «상품군» 충돌은 원래대로 CONFLICT 로 돌아온다", () => {
    const m = compareCrossSellerProducts(
      facts({ brandModelCode: "B226AC009", categoryText: "t-shirts" }),
      cand({ sourceUrl: "https://bobochoses.com/products/b226ac009-hug-hairy-monster-t-shirt-other-listing", brandModelCode: "B226AC009", categoryText: "dresses" }),
    );
    expect(m.verdict).toBe("CONFLICT");
    expect(m.conflicts.map((c) => c.conflict)).toContain("CATEGORY");
  });
});
