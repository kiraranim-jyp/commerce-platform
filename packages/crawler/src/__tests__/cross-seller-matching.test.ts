import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ProductFacts } from "@commerce/shared";
import { describe, expect, it } from "vitest";
import {
  compareCrossSellerProducts,
  CROSS_SELLER_IMAGE_STRONG_MAX_DISTANCE,
  type CrossSellerMatch,
  type CrossSellerVerdict,
} from "../comparison-search/cross-seller";
import { withConfidence } from "../comparison-search/match";
import { deriveMatchTruth } from "../comparison-search/match-truth";
import { compareModelCode } from "../comparison-search/model-code";
import { deriveProductMatchTruth } from "../comparison-search/product-identity";
import {
  productFactsFromShopifyProduct,
  productFactsFromSmallableHtml,
  type ShopifyProductLike,
} from "../comparison-search/seller-facts";
import type { ComparisonCandidate, ComparisonQuery } from "../comparison-search/types";

/**
 * MATCHING-2.0-CORE(CEO 지시, 2026-09-13) — 고정 인수 테스트.
 *
 * 픽스처는 손으로 쓰지 않았다. smallable.com과 bobochoses.com이 2026-09-13에
 * 실제로 내려준 응답을 그대로 저장한 것이고(HTML의 JSON-LD와 Shopify 상품
 * JSON), 테스트는 운영 코드가 쓰는 바로 그 파서로 그 파일을 읽는다. 손으로 만든
 * 모양을 넣으면 실제 응답에만 있는 경로(예: 색상 변형이 있는 상품은 Product가
 * ProductGroup.hasVariant 안에 들어온다)를 통째로 못 보고 지나간다 — 이 저장소가
 * 한 번 겪은 사고다. 그래서 430651은 ProductGroup 형태의 실측 픽스처를 일부러
 * 그대로 쓴다.
 */
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

function smallable(file: string, productId: string): ProductFacts {
  const facts = productFactsFromSmallableHtml(readFileSync(path.join(FIXTURES, file), "utf8"), productId);
  if (!facts) throw new Error(`smallable fixture를 읽지 못했다: ${file}`);
  return facts;
}

function bobo(code: string): ProductFacts {
  const raw = JSON.parse(readFileSync(path.join(FIXTURES, `bobochoses-${code.toLowerCase()}.json`), "utf8")) as ShopifyProductLike;
  return productFactsFromShopifyProduct(raw, "bobochoses.com");
}

/** junioredition.com `/products/{handle}.js` 응답 원문. 운영 경로(shopify-suggest.ts)와
 * 같은 모양으로 `url`에 "/products/{handle}"을 넘긴다. */
function junior(handle: string): ProductFacts {
  const raw = JSON.parse(readFileSync(path.join(FIXTURES, `junioredition-${handle}.json`), "utf8")) as Record<string, unknown>;
  return productFactsFromShopifyProduct(
    {
      title: raw.title as string,
      handle: raw.handle as string,
      url: `/products/${raw.handle as string}`,
      description: raw.description as string,
      vendor: raw.vendor as string,
      type: raw.type as string,
      tags: raw.tags as string[],
      options: raw.options as { name?: string; values?: string[] }[],
      images: raw.images as string[],
    },
    "junioredition.com",
  );
}

const SMALLABLE_430701 = () => smallable("smallable-430701-product.html", "430701");
const SMALLABLE_430700 = () => smallable("smallable-430700-product.html", "430700");
const SMALLABLE_430632 = () => smallable("smallable-430632-product.html", "430632");
const SMALLABLE_430651 = () => smallable("smallable-430651-fr.html", "430651");

/** 양방향으로 돌려보고, 두 답이 완전히 같을 때만 그 답을 돌려준다. 테스트가
 * 우연히 한 방향만 통과하는 일을 구조적으로 막는다. */
function verdictBothWays(a: ProductFacts, b: ProductFacts): CrossSellerVerdict {
  const forward = compareCrossSellerProducts(a, b);
  const backward = compareCrossSellerProducts(b, a);
  expect(backward).toEqual(forward);
  return forward.verdict;
}

/**
 * MATCHING-FIX-01 Phase B(CEO 지시, 2026-09-16) — 삭제된 isSameProductForPricing()
 * 대신 **실제로 가격 등급을 정하는 경로**에 같은 질문을 한다.
 *
 *   verdict + modelCode  →  deriveMatchTruth  →  match_truth  →  priceTierFromLink
 *
 * 마지막 칸(priceTierFromLink)은 apps/admin 에 있으므로 여기서는 그 함수의 입력이
 * 되는 등급까지만 본다 — EXACT_IDENTIFIER/STRONG_IDENTIFIER 가 곧 EXACT tier 다
 * (domestic-product-link.ts:52). 끝까지 이어 붙인 회귀는 apps/admin 의
 * match-truth-to-price-tier.test.ts 에 있다.
 *
 * 🔴 modelCode 를 손으로 적지 않고 **픽스처에서 읽는다**. 예전 함수는 verdict 만
 *    보면 됐지만 실제 경로는 modelCode 도 같이 보고, 그 차이가 이 작업이 드러낸
 *    사고다(identifier-safety.test.ts 의 「🔴 미해결」 참고).
 */
function goesIntoSameProductPrice(
  a: ProductFacts,
  b: ProductFacts,
  level: "low" | "medium" | "high" | "very_high" = "low",
): boolean {
  const match: CrossSellerMatch = compareCrossSellerProducts(a, b);
  const truth = deriveMatchTruth(level, compareModelCode(a.brandModelCode, b.brandModelCode), match.verdict);
  return truth === "EXACT_IDENTIFIER" || truth === "STRONG_IDENTIFIER";
}

describe("MATCHING-2.0-CORE 인수 테스트 A~E", () => {
  it("A: Smallable 430701 ↔ Bobo B226AC114 = 동일상품", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430701(), bobo("B226AC114"));
    expect(match.verdict).toBe("SAME");
    expect(match.conflicts).toEqual([]);
    // 어느 하나의 신호로 올라간 것이 아니라는 사실을 고정한다 — 서로 다른 축이
    // 동시에 맞았기 때문에 동일상품이다.
    const axes = match.axes.map((a) => a.axis).sort();
    expect(axes).toEqual(expect.arrayContaining(["AUDIENCE", "CATEGORY", "COLOR", "FIT", "MATERIAL", "TITLE"]));
  });

  it("B: Bobo B226AC114 ↔ Smallable 430701 = 동일상품 (방향 대칭)", () => {
    expect(verdictBothWays(bobo("B226AC114"), SMALLABLE_430701())).toBe("SAME");
  });

  it("C: Bobo B226AC114 ↔ Bobo B226AD013 = 다른 상품 가능성", () => {
    const match = compareCrossSellerProducts(bobo("B226AC114"), bobo("B226AD013"));
    expect(match.verdict).toBe("CONFLICT");
    const kinds = match.conflicts.map((c) => c.conflict).sort();
    expect(kinds).toContain("AUDIENCE");
    expect(kinds).toContain("COLOR");
    expect(kinds).toContain("MODEL_CODE");
    // 반증이 있으면 점수 축은 아예 세지 않는다 — 점수로 뒤집을 자리가 없다.
    expect(match.axes).toEqual([]);
  });

  it("D: Smallable 430632 ↔ Bobo B226AC018 = 동일상품", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430632(), bobo("B226AC018"));
    expect(match.verdict).toBe("SAME");
    expect(match.conflicts).toEqual([]);
  });

  it("E: Smallable 430632 ↔ Bobo B226AD013 = 다른 상품 가능성", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430632(), bobo("B226AD013"));
    expect(match.verdict).toBe("CONFLICT");
    const kinds = match.conflicts.map((c) => c.conflict);
    expect(kinds).toContain("AUDIENCE");
    expect(kinds).toContain("COLOR");
  });

  it("A~E 전부가 방향을 바꿔도 같은 판정과 같은 근거를 낸다", () => {
    const pairs: [ProductFacts, ProductFacts, CrossSellerVerdict][] = [
      [SMALLABLE_430701(), bobo("B226AC114"), "SAME"],
      [bobo("B226AC114"), SMALLABLE_430701(), "SAME"],
      [bobo("B226AC114"), bobo("B226AD013"), "CONFLICT"],
      [SMALLABLE_430632(), bobo("B226AC018"), "SAME"],
      [SMALLABLE_430632(), bobo("B226AD013"), "CONFLICT"],
    ];
    for (const [left, right, expected] of pairs) {
      expect(verdictBothWays(left, right)).toBe(expected);
    }
  });
});

describe("판매처가 서로 다른 SKU를 쓰는 것은 반증이 아니다", () => {
  it("Smallable은 Bobo 품번을 싣지 않는다 — 그래서 품번 비교는 '불가'이지 '충돌'이 아니다", () => {
    const smallableFacts = SMALLABLE_430701();
    const boboFacts = bobo("B226AC114");
    expect(smallableFacts.sellerSku).toBe("AAA1804922");
    expect(smallableFacts.brandModelCode).toBeNull();
    expect(boboFacts.brandModelCode).toBe("B226AC114");
    expect(compareModelCode(smallableFacts.brandModelCode, boboFacts.brandModelCode)).toBe("unavailable");
  });

  it("판매처 SKU는 ProductFacts의 품번 칸에 절대 들어가지 않는다", () => {
    for (const facts of [SMALLABLE_430632(), SMALLABLE_430700(), SMALLABLE_430651()]) {
      expect(facts.brandModelCode).toBeNull();
      expect(facts.sellerSku).toMatch(/^AAA\d+$/);
    }
  });
});

describe("강한 반증은 점수로 뒤집을 수 없다", () => {
  it("제목·소재·상품군이 전부 같아도 색상이 충돌하면 CONFLICT다 (P-10-F 회귀)", () => {
    const left = bobo("B226AC042");
    const right = bobo("B226AC043");
    // 두 상품은 제목이 글자 하나까지 같다 — 텍스트로는 원리상 구분되지 않는다.
    expect(left.title).toBe(right.title);
    const match = compareCrossSellerProducts(left, right);
    expect(match.verdict).toBe("CONFLICT");
    expect(match.conflicts.map((c) => c.conflict)).toEqual(expect.arrayContaining(["COLOR", "MODEL_CODE"]));
    // 실제 품번(B226AC042/B226AC043)을 그대로 넣어도 동일상품 가격에 들어가지 않는다.
    expect(goesIntoSameProductPrice(left, right)).toBe(false);
    expect(goesIntoSameProductPrice(left, right, "very_high")).toBe(false);
  });

  it("compareModelCode의 접두사 규칙 자체가 그대로 살아 있다", () => {
    expect(compareModelCode("B226AC042", "B226AC043")).toBe("conflict");
    expect(compareModelCode("B226AC114", "B226AD013")).toBe("conflict");
    expect(compareModelCode("B126AI018", "B126AI01831152")).toBe("partial");
    expect(compareModelCode("01195-VERNICE-NERO", "PP24KASHE1195NER")).toBe("partial");
  });

  it("색상이 충돌하면 나머지 근거가 아무리 많아도 동일상품이 되지 않는다", () => {
    // 430651(네이비)과 B226AC042(라벤더)는 브랜드·상품군·소재·핏·대상·사이즈가
    // 전부 같다. 오직 색만 다르다.
    const match = compareCrossSellerProducts(SMALLABLE_430651(), bobo("B226AC042"));
    expect(match.verdict).toBe("CONFLICT");
    expect(match.conflicts.map((c) => c.conflict)).toContain("COLOR");
  });
});

describe("가격 정책", () => {
  /**
   * MATCHING-FIX-01 Phase B — 세 쌍 다 **판매처마다 SKU 가 다른** 실제 조건이다
   * (Smallable 쪽 brandModelCode 가 null → compareModelCode = "unavailable").
   * 그래서 이 세 쌍에서는 교차판매처 판정이 등급을 혼자 정하고, 삭제된
   * isSameProductForPricing 과 같은 답이 나온다:
   *   SAME → STRONG_IDENTIFIER(EXACT tier) · PRESUMED_SAME → TEXT_CONFIRMED
   *   · CONFLICT → CONFLICT. 같은 답이 «같은 경로 하나»에서 나온다는 것이
   *   이번 변경의 전부다.
   */
  it("🟢 동일상품만 동일상품 가격에 들어간다 — 판정 하나로 이어서 확인한다", () => {
    expect(goesIntoSameProductPrice(SMALLABLE_430701(), bobo("B226AC114"))).toBe(true);
    expect(goesIntoSameProductPrice(SMALLABLE_430632(), bobo("B226AD013"))).toBe(false);
    expect(goesIntoSameProductPrice(SMALLABLE_430700(), bobo("B226AC112"))).toBe(false);
  });

  it("그 세 쌍의 판정과 품번 증거를 사실 그대로 적는다", () => {
    const rows: [ProductFacts, ProductFacts, CrossSellerVerdict][] = [
      [SMALLABLE_430701(), bobo("B226AC114"), "SAME"],
      [SMALLABLE_430632(), bobo("B226AD013"), "CONFLICT"],
      [SMALLABLE_430700(), bobo("B226AC112"), "PRESUMED_SAME"],
    ];
    for (const [a, b, verdict] of rows) {
      expect(compareCrossSellerProducts(a, b).verdict).toBe(verdict);
      // Smallable 은 브랜드 품번을 싣지 않는다 — 품번 축이 애초에 없는 쌍이다.
      expect(compareModelCode(a.brandModelCode, b.brandModelCode)).toBe("unavailable");
    }
  });
});

describe("이미지 증거는 합산되되 혼자 결론을 내지 못한다", () => {
  it("실측 거리(동일 86 < 다른 상품 107/119)를 가르는 자리에 선이 있다", () => {
    const pair = () => [SMALLABLE_430700(), bobo("B226AC112")] as const;
    const near = compareCrossSellerProducts(...pair(), { minDistance: 86 });
    const far = compareCrossSellerProducts(...pair(), { minDistance: 107 });
    expect(near.axes.map((a) => a.axis)).toContain("IMAGE");
    expect(far.axes.map((a) => a.axis)).not.toContain("IMAGE");
    expect(CROSS_SELLER_IMAGE_STRONG_MAX_DISTANCE).toBeGreaterThan(86);
    expect(CROSS_SELLER_IMAGE_STRONG_MAX_DISTANCE).toBeLessThan(107);
  });

  it("이미지가 아무리 가까워도 그것만으로 동일상품 등급을 만들지 못한다", () => {
    // 실측 표본이 3쌍뿐이라, 이 축은 가격에 쓰이는 등급의 정원에 들어가지 않는다.
    const withImage = compareCrossSellerProducts(SMALLABLE_430700(), bobo("B226AC112"), { minDistance: 0 });
    expect(withImage.axes.map((a) => a.axis)).toContain("IMAGE");
    expect(withImage.verdict).not.toBe("SAME");
  });

  it("반증이 있으면 이미지가 완벽히 일치해도 CONFLICT다", () => {
    const match = compareCrossSellerProducts(bobo("B226AC042"), bobo("B226AC043"), { minDistance: 0 });
    expect(match.verdict).toBe("CONFLICT");
  });
});

describe("파이프라인 배선 — 판정이 실제 검색 경로를 타고 나온다", () => {
  /** Shopify `/search/suggest.json`이 실제로 주는 칸들(실측). 지금까지 type/tags를
   * 그대로 버리고 있었고, 그래서 대상 연령/상품군이 매칭에 도달한 적이 없다. */
  function suggestPayload(code: string): ShopifyProductLike {
    const raw = JSON.parse(readFileSync(path.join(FIXTURES, `bobochoses-${code.toLowerCase()}.json`), "utf8")) as Record<
      string,
      unknown
    >;
    return {
      title: raw.title as string,
      url: raw.url as string,
      handle: raw.handle as string,
      body: raw.description as string,
      vendor: raw.vendor as string,
      type: raw.type as string,
      tags: raw.tags as string[],
      options: raw.options as { name?: string; values?: string[] }[],
    };
  }

  it("withConfidence가 양쪽 facts를 짝지어 판정을 얹는다 — confidence는 건드리지 않는다", () => {
    const query: ComparisonQuery = {
      title: "Bobo Choses Zipped Sweat Organic Cotton | Heather grey",
      brand: "Bobo Choses",
      sku: "AAA1804922",
      sourceUrl: "https://www.smallable.com/en/product/bobo-choses-zipped-sweat-organic-cotton-heather-grey-bobo-choses-430701",
      facts: SMALLABLE_430701(),
    };
    const candidates: ComparisonCandidate[] = [
      {
        title: "Bobo Choses Bolder half zipped sweatshirt",
        url: "https://bobochoses.com/products/b226ac114-bobo-choses-bolder-half-zipped-sweatshirt",
        price: null,
        imageUrl: null,
        confidence: 0,
        facts: productFactsFromShopifyProduct(suggestPayload("B226AC114"), "bobochoses.com"),
      },
      {
        title: "All About Monsters oversize T-shirt",
        url: "https://bobochoses.com/products/b226ad013-all-about-monsters-oversize-t-shirt",
        price: null,
        imageUrl: null,
        confidence: 0,
        facts: productFactsFromShopifyProduct(suggestPayload("B226AD013"), "bobochoses.com"),
      },
    ];

    const scored = withConfidence(query, candidates);
    const bolder = scored.find((c) => c.url.includes("b226ac114"))!;
    const womens = scored.find((c) => c.url.includes("b226ad013"))!;

    expect(bolder.crossSellerVerdict).toBe("SAME");
    expect(womens.crossSellerVerdict).toBe("CONFLICT");
    // 기존 텍스트 점수는 그대로 계산돼 남는다 — 새 판정이 그것을 덮어쓰지 않는다.
    expect(typeof bolder.confidence).toBe("number");
    expect(bolder.matchLevel).toBeDefined();
  });

  it("화면과 가격 정책이 읽는 값(productMatchTruth / matchTruth)까지 이어진다", () => {
    const same: ComparisonCandidate = {
      title: "x",
      url: "https://bobochoses.com/products/b226ac114-bobo-choses-bolder-half-zipped-sweatshirt",
      price: null,
      imageUrl: null,
      confidence: 0.2,
      matchLevel: "low",
      crossSellerVerdict: "SAME",
    };
    const conflict: ComparisonCandidate = { ...same, crossSellerVerdict: "CONFLICT", confidence: 0.99, matchLevel: "very_high" };
    const query: ComparisonQuery = { title: "x" };

    // 해외 축: 🟢 동일상품으로 표시되고 동일상품 가격으로 쓰이는 값.
    expect(deriveProductMatchTruth(query, same, same.confidence)).toBe("CONFIRMED_PRODUCT");
    // 텍스트 점수가 99%여도 반증이 있으면 올라가지 못한다.
    expect(deriveProductMatchTruth(query, conflict, conflict.confidence)).toBe("CONFLICT");

    // 기존 해외 계층이 "같은 모델 · 옵션 다름"이라고 더 구체적으로 말할 수 있으면
    // 그 말을 잃지 않는다 — 가격 정책상으로는 CONFLICT와 똑같이 동일상품 가격에
    // 쓰이지 않으면서, 셀러에게는 더 쓸모 있는 설명이 남는다.
    const variantQuery: ComparisonQuery = { title: "Lulu T Bar Shoes in Vernice Nero by PèPè" };
    const variantCandidate: ComparisonCandidate = {
      title: "Lulu T Bar Shoes in Vernice Bianco by PèPè",
      url: "https://junioredition.com/products/lulu-t-bar-shoes-bianco",
      price: null,
      imageUrl: null,
      confidence: 0.9,
      matchLevel: "high",
    };
    expect(deriveProductMatchTruth(variantQuery, variantCandidate, 0.9)).toBe("SAME_MODEL_VARIANT");
    expect(
      deriveProductMatchTruth(variantQuery, { ...variantCandidate, crossSellerVerdict: "CONFLICT" }, 0.9),
    ).toBe("SAME_MODEL_VARIANT");

    // 국내 축: 같은 규칙.
    expect(deriveMatchTruth("low", "unavailable", "SAME")).toBe("STRONG_IDENTIFIER");
    expect(deriveMatchTruth("very_high", "exact", "CONFLICT")).toBe("CONFLICT");
    // 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — PRESUMED 의 matchTruth 는 SIMILAR(TEXT_CONFIRMED 는 «정확한 상품명» 전용) · 식별자 등급이 아니라는 성질은 그대로.
    expect(deriveMatchTruth("very_high", "unavailable", "PRESUMED_SAME")).toBe("SIMILAR");
    // 판정이 없으면(하위호환) 기존 경로 그대로다.
    expect(deriveMatchTruth("very_high", "exact")).toBe("EXACT_IDENTIFIER");
  });
});

/**
 * MATCHING-2.0-INTEGRATION-3(CEO 지시, 2026-09-13) — 0.09짜리 오판정 회귀.
 *
 * ── 무엇이 잘못돼 있었나 ────────────────────────────────────────────────────
 * Smallable 430701(하프집업 스웨트셔츠)과 B226AC049(전면 프린트 후드집업)는 서로
 * 다른 상품인데 SAME으로 올라왔고, SAME은 deriveMatchTruth에서 STRONG_IDENTIFIER가
 * 되어 priceTierFromLink의 EXACT — 즉 **동일상품 가격 집계**에 들어간다. 다른
 * 상품의 가격이 이 상품의 가격으로 쓰이고 있었다는 뜻이다.
 *
 * ── 왜 점수로는 구분되지 않았나(라이브 실측) ────────────────────────────────
 * 정답 쌍(430701↔B226AC114)과 오판정 쌍(430701↔B226AC049)은 판정기가 세는 **모든
 * 축에서 글자 하나까지 같은 답**을 냈다 — TITLE 1(겹치는 말은 "zipped" 하나) ·
 * CATEGORY 1 · COLOR 1 · MATERIAL 1 · FIT 1 · AUDIENCE 1 · SIZE 1, 합 7점,
 * 충돌 없음, 보류 없음, identifierConfirmed 둘 다 false. 그래서 개수를 세는
 * 규칙(SAME_MIN_AXES)으로는 둘을 가를 방법이 원리적으로 없었다.
 *
 * 색상·소재·핏이 셋 다 같았던 이유도 실측으로 확인했다: bobochoses.com 카탈로그
 * 3,000건 중 **여섯 상품이 글자 하나까지 같은 설명문을 공유**한다("Light heather
 * grey sweatshirt. Organic Cotton 100%. Loose fit. Responsibly made in
 * Portugal." — B226AC114/B226AC049/B226AC027/B226AC036/B226AB055/B226AB058).
 * 세 축이 아니라 한 문장을 세 번 센 것이고, 그 문장은 후드집업에 대해서는 사실도
 * 아니다.
 *
 * ── 그래서 무엇을 고쳤나 ────────────────────────────────────────────────────
 * 상품을 실제로 구별하는 말은 제목에 있었다("sweatshirt" ↔ "hoodie"). 그런데 그
 * 말은 두 축 사이의 틈으로 사라지고 있었다 — 제목 축은 "상품군 축이 세고 있으니"
 * 유형어를 지우고, 상품군 축은 판매처 자신의 분류만 보고 제목을 보지 않는다.
 * Bobo는 후드집업도 type="Sweatshirts"에 넣으므로 판매처 분류로는 원리상 구분되지
 * 않는다. 그 틈을 GarmentForm 축으로 메웠다(product-facts.ts).
 */
describe("MATCHING-2.0-INTEGRATION-3 회귀 — 다른 상품이 동일상품 가격에 들어오지 않는다", () => {
  const B226AC049 = () => bobo("B226AC049");

  it("쌍 B: Smallable 430701 ↔ B226AC049 는 SAME이 아니다", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430701(), B226AC049());
    expect(match.verdict).not.toBe("SAME");
    expect(match.identifierConfirmed).toBe(false);
    expect(match.blockers.map((b) => b.blocker)).toContain("GARMENT_FORM");
  });

  it("쌍 B는 동일상품 가격에 쓰이지 않는다 — 이 사고의 실제 피해가 막혔는지", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430701(), B226AC049());
    // SAME만이 STRONG_IDENTIFIER로 승격되고, STRONG_IDENTIFIER만 EXACT(동일상품
    // 가격)가 된다. 그 승격이 더 이상 일어나지 않는다는 것을 여기서 못박는다.
    expect(deriveMatchTruth("low", "unavailable", match.verdict)).not.toBe("STRONG_IDENTIFIER");
    // 손으로 적은 "unavailable" 이 아니라 픽스처의 실제 품번으로도 같은 답인지.
    expect(goesIntoSameProductPrice(SMALLABLE_430701(), B226AC049())).toBe(false);
    expect(goesIntoSameProductPrice(SMALLABLE_430701(), B226AC049(), "very_high")).toBe(false);
  });

  it("쌍 A: Smallable 430701 ↔ B226AC114 는 여전히 SAME이다 — 수정이 정답을 죽이지 않았다", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430701(), bobo("B226AC114"));
    expect(match.verdict).toBe("SAME");
    expect(match.blockers).toEqual([]);
    expect(deriveMatchTruth("low", "unavailable", match.verdict)).toBe("STRONG_IDENTIFIER");
  });

  it("쌍 C: B226AC114 ↔ B226AC049 는 서로 다른 상품이다", () => {
    const match = compareCrossSellerProducts(bobo("B226AC114"), B226AC049());
    expect(match.verdict).toBe("CONFLICT");
    expect(match.conflicts.map((c) => c.conflict)).toContain("MODEL_CODE");
  });

  it("세 쌍 전부 방향을 바꿔도 같은 답이다", () => {
    expect(verdictBothWays(SMALLABLE_430701(), bobo("B226AC114"))).toBe("SAME");
    expect(verdictBothWays(SMALLABLE_430701(), B226AC049())).not.toBe("SAME");
    expect(verdictBothWays(bobo("B226AC114"), B226AC049())).toBe("CONFLICT");
  });

  it("판정을 가른 것은 점수가 아니다 — 두 쌍의 점수 축은 완전히 같다", () => {
    // 이 단언이 깨지면 "숫자를 올려서 고쳤다"는 뜻이다. 실측 그대로, 정답 쌍과
    // 오판정 쌍은 점수로는 구분되지 않는다.
    const good = compareCrossSellerProducts(SMALLABLE_430701(), bobo("B226AC114"));
    const bad = compareCrossSellerProducts(SMALLABLE_430701(), B226AC049());
    const points = (m: typeof good) =>
      m.axes.filter((a) => a.axis !== "IMAGE").reduce((sum, a) => sum + a.points, 0);
    expect(points(bad)).toBe(points(good));
    expect(bad.axes.map((a) => a.axis).sort()).toEqual(good.axes.map((a) => a.axis).sort());
  });

  it("옷의 형태가 같으면 보류하지 않는다 — 이 규칙이 아무 데나 발화하지 않는다는 것", () => {
    // 430632(티셔츠)↔B226AC018(티셔츠), 430651(스웨트셔츠)↔B226AC043(스웨트셔츠).
    for (const [left, right] of [
      [SMALLABLE_430632(), bobo("B226AC018")],
      [SMALLABLE_430651(), bobo("B226AC043")],
    ] as const) {
      const match = compareCrossSellerProducts(left, right);
      expect(match.blockers.map((b) => b.blocker)).not.toContain("GARMENT_FORM");
    }
  });

  it("한쪽이 두 형태를 함께 말하면 보류하지 않는다 — 'hooded sweatshirt'는 둘 다다", () => {
    const hooded = { ...B226AC049(), title: "Pixel Abduction all over hooded sweatshirt" };
    const match = compareCrossSellerProducts(SMALLABLE_430701(), hooded);
    expect(match.blockers.map((b) => b.blocker)).not.toContain("GARMENT_FORM");
  });
});

/**
 * MATCHING-2.0-REGRESSION(CEO 지시, 2026-09-14) — 430632 SAME 오탐.
 *
 * ── 무엇이 잘못돼 있었나(라이브 전수 실측, 2026-09-14) ──────────────────────
 * Smallable 430632("All About Monsters Washed T-shirt", 2/3~12/13 years)를
 * bobochoses.com 카탈로그 4,015건 + junioredition.com 18,236건 **전부**와 붙이면
 * SAME이 6건 나왔다. 정답은 B226AC018 하나이고 **나머지 다섯은 전부 아기옷**이다
 * (3M~24M). 여섯 살 아이 티셔츠와 6개월 아기 티셔츠가 동일상품 가격에 들어가고
 * 있었다는 뜻이다.
 *
 * ── 왜 점수로는 구분되지 않았나 ─────────────────────────────────────────────
 * 오답 쌍이 얻은 6점은 TITLE+1 CATEGORY+1 COLOR+1 MATERIAL+1 FIT+1 AUDIENCE+1이고,
 * 그중 어느 한 점을 빼도 5점이라 SAME_MIN_AXES(5)를 그대로 통과한다. 숫자로는
 * 고칠 수 없는 자리였다. 뒤의 다섯 축은 상품을 구별하지 않는다 — bobochoses.com
 * 카탈로그에서 AUDIENCE는 KIDS가 86.4%(0.39 bit), FIT은 loose fit이 55.1%,
 * junioredition.com에서 SIZE 체계는 판독된 2,193건이 **100% AGE 하나**(0.00 bit)다.
 * TITLE 1점을 사 준 공유 토큰도 "all" 하나뿐인데, 이 말은 bobochoses.com 제목에서
 * 가장 흔한 토큰이다(4,015건 중 433건 = 10.78%).
 *
 * ── 그런데 구분하는 축이 데이터에 실제로 있었다 ────────────────────────────
 * 사이즈다. 정답 쌍만 양쪽이 연령형이고, 오답 다섯은 전부 개월형이다. 판정기가
 * 그것을 못 본 이유는 `normalizeSizeLabel`이 개월 표기를 통째로 버렸기 때문이다
 * (실측: 읽지 못한 사이즈 라벨이 bobochoses.com 29.8%, junioredition.com 54.7%).
 * 그 한 칸을 메우자 다섯 건이 전부 SIZE_SYSTEM 보류로 내려가고, 정답 쌍과 기존
 * SAME은 한 건도 움직이지 않았다(원본 18건 × 카탈로그 22,251건 = 400,518쌍 전이
 * 시뮬레이션: SAME→SAME 20 / SAME→PRESUMED_SAME 5 / 그 외 → SAME 0).
 *
 * 임계값은 한 칸도 옮기지 않았고 어휘 목록도 늘리지 않았다.
 */
describe("MATCHING-2.0-REGRESSION 회귀 — 아기옷이 아동복의 동일상품 가격에 들어오지 않는다", () => {
  /** 실측 거짓 SAME 5건 — [상대, 그 상대의 사이즈 표기] */
  const BABY_FALSE_SAME: [() => ProductFacts, string][] = [
    [() => bobo("B226AB043"), "bobochoses.com Mush Monster Duo all over T-shirt (3M~24M)"],
    [() => bobo("B226AB048"), "bobochoses.com Softpaw Monster all over T-shirt (3M~24M)"],
    [() => junior("mush-monster-duo-all-over-baby-t-shirt-by-bobo-choses"), "Junior Edition Mush Monster Duo All Over Baby T-Shirt (6~24 Months)"],
    [() => junior("juicy-tomatoes-all-over-baby-t-shirt-by-bobo-choses"), "Junior Edition Juicy Tomatoes All Over Baby T-Shirt (6·18 Months)"],
    [() => junior("bobo-choses-color-all-over-baby-t-shirt-by-bobo-choses"), "Junior Edition Bobo Choses Color All Over Baby T-Shirt (6~18 Months)"],
  ];

  it.each(BABY_FALSE_SAME)("430632 ↔ %#: 아기옷은 SAME이 아니다", (other) => {
    const match = compareCrossSellerProducts(SMALLABLE_430632(), other());
    expect(match.verdict).not.toBe("SAME");
    /**
     * 🔴🔴 **WU-045 에서 갱신했다 — 계약이 아니라 «축 이름» 을 단언하고 있었다.**
     *
     * CPO 가 제품 정의를 확정했다(2026-10-16): 「같은 모델에서 **사이즈만 다르면**
     * SAME_PRODUCT」. 그래서 `SIZE_SYSTEM` 은 보류에서 빠졌다.
     *
     * 🟢 **이 테스트의 계약은 한 글자도 약해지지 않았다** — 이 다섯 쌍은
     *    `AUDIENCE_LINE`(연령 라인: 아기 ↔ 아동)이 **그대로 막는다**. 위 `verdict` 와
     *    아래 `goesIntoSameProductPrice` 단언이 그것을 직접 증명한다.
     * 🔴 즉 막는 축이 **사이즈 체계 → 연령 라인** 으로 옮겨간 것이고,
     *    「아기옷이 아동복의 동일상품 가격에 들어오지 않는다」는 그대로다.
     */
    expect(match.blockers.map((b) => b.blocker)).toContain("AUDIENCE_LINE");
    // 이 사고의 실제 피해 — 다른 상품의 가격이 이 상품의 가격으로 쓰이는 것.
    expect(deriveMatchTruth("low", "unavailable", match.verdict)).not.toBe("STRONG_IDENTIFIER");
    expect(goesIntoSameProductPrice(SMALLABLE_430632(), other())).toBe(false);
  });

  it("다섯 건 전부 방향을 바꿔도 같은 답이다", () => {
    for (const [other] of BABY_FALSE_SAME) {
      expect(verdictBothWays(SMALLABLE_430632(), other())).not.toBe("SAME");
    }
  });

  it("정답 쌍 430632 ↔ B226AC018 은 여전히 SAME이다 — 이번 수정에서 가장 깨지기 쉬운 자리", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430632(), bobo("B226AC018"));
    expect(match.verdict).toBe("SAME");
    expect(match.blockers).toEqual([]);
    // 양쪽 다 연령형이라 사이즈가 오히려 **근거**로 남는다.
    expect(match.axes.find((a) => a.axis === "SIZE")).toBeDefined();
    expect(deriveMatchTruth("low", "unavailable", match.verdict)).toBe("STRONG_IDENTIFIER");
  });

  it("판정을 가른 것은 점수가 아니다 — 오답 쌍은 어느 한 점을 빼도 여전히 문턱을 넘었다", () => {
    // 이 단언이 깨지면 "숫자를 올려서 고쳤다"는 뜻이다. 개월을 읽기 전의 오답 쌍은
    // 6점이었고 SAME_MIN_AXES는 5다 — 한 점을 빼도 통과한다. 숫자로는 고칠 수 없었다.
    const baby = bobo("B226AB043");
    const points = (facts: ProductFacts) =>
      compareCrossSellerProducts(SMALLABLE_430632(), facts)
        .axes.filter((a) => a.axis !== "IMAGE")
        .reduce((sum, a) => sum + a.points, 0);
    // 보류가 걸린 지금도 축 점수 자체는 5점 이상으로 남아 있다(점수로 막은 것이 아니다).
    expect(points(baby)).toBeGreaterThanOrEqual(5);
    expect(compareCrossSellerProducts(SMALLABLE_430632(), baby).verdict).toBe("PRESUMED_SAME");
  });

  it("개월↔개월끼리는 막지 않는다 — 이 규칙이 아무 데나 발화하지 않는다는 것", () => {
    const left = bobo("B226AB043");
    const right = bobo("B226AB048");
    const match = compareCrossSellerProducts(left, right);
    expect(match.blockers.map((b) => b.blocker)).not.toContain("SIZE_SYSTEM");
  });
});

/**
 * MATCHING-3.2-B(CEO 지시, 2026-09-14) — 아기옷/아동복을 `KIDS` 하나로 뭉개던
 * 자리를 가른다.
 *
 * ── 왜 872defc(사이즈)만으로는 부족했나 ─────────────────────────────────────
 * 바로 위 MATCHING-2.0-REGRESSION 회귀는 **후보에 사이즈가 있는 픽스처**로 고정돼
 * 있다(`/products/{handle}.js` 원문). 그런데 운영이 후보를 만드는 경로는
 * `/search/suggest.json`이고 그 응답에는 `options` 칸이 아예 없다 — 즉
 * `shopifySizeLabels()`가 언제나 빈 배열을 돌려주고 `SIZE_SYSTEM` 보류는
 * **운영에서 한 번도 발화할 수 없다**(2026-09-14 라이브 실측, 후보 경로 18개
 * 전부. docs/matching-2.0-regression-430632.md §10).
 *
 * 그래서 여기서는 같은 픽스처의 **사이즈를 지운 채** — 운영 후보와 똑같은 모양으로
 * — 같은 다섯 쌍을 다시 잰다. 사이즈가 없으면 872defc의 보류는 사라지고, 남는
 * 것은 원문이 직접 말한 "Baby"뿐이다.
 *
 * ── 무엇이 그 말을 듣게 했나 ────────────────────────────────────────────────
 * `resolveAudienceGroup`은 baby/newborn을 이미 어휘로 갖고 있었지만 결과를 `KIDS`
 * 한 값으로 환원했다. 그래서 `type="Baby T Shirt"`라고 적힌 상품이 아동복과 같은
 * 값이 되고, 오탐에 `AUDIENCE +1`까지 보태고 있었다. 이제 라인(BABY/CHILD/JUNIOR)을
 * 따로 읽고, 서로 다른 라인이면 **보류**한다 — 충돌이 아니다.
 */
describe("MATCHING-3.2-B 회귀 — 운영 후보 모양(사이즈 없음)에서도 아기옷이 막힌다", () => {
  /** 운영 후보와 같은 모양 — `/search/suggest.json` 응답에는 `options`가 없다. */
  const asSearchSuggest = (facts: ProductFacts): ProductFacts => ({ ...facts, sizeLabels: [] });

  const BABY_FALSE_SAME: [string, () => ProductFacts][] = [
    ["bobochoses.com Mush Monster Duo all over T-shirt", () => bobo("B226AB043")],
    ["bobochoses.com Softpaw Monster all over T-shirt", () => bobo("B226AB048")],
    [
      "Junior Edition Mush Monster Duo All Over Baby T-Shirt",
      () => junior("mush-monster-duo-all-over-baby-t-shirt-by-bobo-choses"),
    ],
    [
      "Junior Edition Juicy Tomatoes All Over Baby T-Shirt",
      () => junior("juicy-tomatoes-all-over-baby-t-shirt-by-bobo-choses"),
    ],
    [
      "Junior Edition Bobo Choses Color All Over Baby T-Shirt",
      () => junior("bobo-choses-color-all-over-baby-t-shirt-by-bobo-choses"),
    ],
  ];

  it.each(BABY_FALSE_SAME)("430632 ↔ %s: 사이즈를 지워도 SAME이 아니다", (_label, other) => {
    const candidate = asSearchSuggest(other());
    // 전제 확인 — 이 모양에서는 872defc의 보류가 발화할 자리가 없다.
    expect(candidate.sizeLabels).toEqual([]);
    const match = compareCrossSellerProducts(SMALLABLE_430632(), candidate);
    expect(match.blockers.map((b) => b.blocker)).not.toContain("SIZE_SYSTEM");
    // 남은 근거는 원문이 직접 말한 연령 라인뿐이다.
    expect(match.blockers.map((b) => b.blocker)).toContain("AUDIENCE_LINE");
    expect(match.verdict).not.toBe("SAME");
    expect(deriveMatchTruth("low", "unavailable", match.verdict)).not.toBe("STRONG_IDENTIFIER");
    expect(goesIntoSameProductPrice(SMALLABLE_430632(), candidate)).toBe(false);
  });

  it("보류이지 충돌이 아니다 — 아기옷과 아동복을 '다른 상품'이라고 확정하지 않는다", () => {
    for (const [, other] of BABY_FALSE_SAME) {
      const match = compareCrossSellerProducts(SMALLABLE_430632(), asSearchSuggest(other()));
      expect(match.conflicts).toEqual([]);
      expect(match.verdict).not.toBe("CONFLICT");
    }
  });

  it("다섯 건 전부 방향을 바꿔도 같은 답이다", () => {
    for (const [, other] of BABY_FALSE_SAME) {
      expect(verdictBothWays(SMALLABLE_430632(), asSearchSuggest(other()))).not.toBe("SAME");
    }
  });

  it("정답 쌍 430632 ↔ B226AC018 은 사이즈를 지워도 SAME이다", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430632(), asSearchSuggest(bobo("B226AC018")));
    expect(match.verdict).toBe("SAME");
    expect(match.blockers).toEqual([]);
    expect(deriveMatchTruth("low", "unavailable", match.verdict)).toBe("STRONG_IDENTIFIER");
  });

  it("같은 라인끼리는 막지 않는다 — 이 규칙이 아무 데나 발화하지 않는다는 것", () => {
    // 아기↔아기(B226AB043 ↔ B226AB048), 아동↔아동(430632 ↔ B226AC018).
    for (const [left, right] of [
      [asSearchSuggest(bobo("B226AB043")), asSearchSuggest(bobo("B226AB048"))],
      [SMALLABLE_430632(), asSearchSuggest(bobo("B226AC018"))],
    ] as const) {
      expect(compareCrossSellerProducts(left, right).blockers.map((b) => b.blocker)).not.toContain("AUDIENCE_LINE");
    }
  });

  it("한쪽이 연령을 말하지 않으면 보류도 가점도 없다 — 증거 없이 채우지 않는다", () => {
    // 라인을 읽을 말이 하나도 없는 후보(실측: junioredition.com 아동 상품의 태그는
    // 연령 낱말이 아니라 사이즈 목록이라 라인이 읽히지 않는다). 모름은 반증이 아니다.
    const silent: ProductFacts = {
      ...asSearchSuggest(bobo("B226AB043")),
      audienceSignals: [],
      categoryText: null,
      title: "All over T-shirt",
    };
    const match = compareCrossSellerProducts(SMALLABLE_430632(), silent);
    expect(match.blockers.map((b) => b.blocker)).not.toContain("AUDIENCE_LINE");
  });

  it("성인↔아동은 여전히 CONFLICT다 — 이번 변경이 그 규칙을 약화시키지 않았다", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430632(), asSearchSuggest(bobo("B226AD013")));
    expect(match.verdict).toBe("CONFLICT");
    expect(match.conflicts.map((c) => c.conflict)).toContain("AUDIENCE");
  });
});

/**
 * 이전부터 쌓아 온 미매칭 쌍. 답이 확정된 인수 테스트가 아니라 **계속 추적하기
 * 위한** 항목이라, 지금 어떤 등급에 서는지와 그 이유를 그대로 고정해 둔다 —
 * 다음에 누가 무엇을 바꾸든 이 두 쌍의 상태 변화가 테스트로 드러난다.
 */
describe("추적 중인 미매칭 쌍", () => {
  it("430651 ↔ B226AC043: 근거가 여섯 축에서 맞아 동일상품으로 올라온다", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430651(), bobo("B226AC043"));
    expect(match.conflicts).toEqual([]);
    expect(match.verdict).toBe("SAME");
    expect(match.axes.map((a) => a.axis).sort()).toEqual(
      ["AUDIENCE", "CATEGORY", "COLOR", "FIT", "MATERIAL", "TITLE"].sort(),
    );
  });

  it("430700 ↔ B226AC112: 상품명에 겹치는 말이 없어 동일상품으로 올리지 않는다", () => {
    const match = compareCrossSellerProducts(SMALLABLE_430700(), bobo("B226AC112"));
    expect(match.conflicts).toEqual([]);
    expect(match.verdict).not.toBe("SAME");
    expect(match.blockers.map((b) => b.blocker)).toContain("NO_TITLE_OVERLAP");
  });
});
