import { describe, expect, it } from "vitest";
import type { CanonicalProduct, FieldSource, ProvenanceField } from "@commerce/shared";
import { generateNaverCategoryCandidates, type NaverLeafCategory } from "../category-match";

/** N-2.9 — 실제 production 응답에서 확인한 형태(GET /v1/categories?last=true)를
 * 그대로 사용한 최소 fixture. 전체 4999건 대신 이 테스트에 필요한 카테고리만
 * 추린다(id는 실제 확인한 값, 관계없는 카테고리 2개는 오탐 방지 확인용). */
const LEAF_CATEGORIES: NaverLeafCategory[] = [
  { id: "50000349", wholeCategoryName: "출산/육아>유아동잡화>모자" },
  { id: "50024239", wholeCategoryName: "패션잡화>모자>야구모자" },
  { id: "50000535", wholeCategoryName: "출산/육아>유아동의류>티셔츠" },
  { id: "50000001", wholeCategoryName: "식품>커피>원두커피믹스" },
  { id: "50000002", wholeCategoryName: "가전디지털>이어폰>블루투스이어폰" },
];

function field<T>(value: T, source: FieldSource = "ORIGINAL"): ProvenanceField<T> {
  return { value, source, confidence: source === "ORIGINAL" ? 0.9 : 1 };
}

function makeProduct(overrides: Partial<CanonicalProduct> = {}): CanonicalProduct {
  return {
    sourceUrl: "https://example.com/products/hamster-kid-cap",
    title: field("Hamster Kid Cap in Navy"),
    brand: field("The Animals Observatory"),
    price: field({ amount: 30000, currency: "KRW" }),
    sku: field(""),
    description: field("A cozy kids hat"),
    material: field(""),
    color: field(""),
    recommendedAge: field(""),
    manufacturer: field(""),
    careInstructions: field(""),
    options: field([]),
    optionGroups: [],
    variants: [],
    images: [],
    titleKo: field(""),
    descriptionKo: field(""),
    keywords: field([]),
    seoTitle: field(""),
    seoDescription: field(""),
    countryOfOrigin: field(""),
    returnPolicy: field(""),
    shippingFee: field(0),
    stockQuantity: field(1),
    certification: field(""),
    breadcrumbPath: ["Kids", "Accessories", "Hats"],
    shopifyTags: "kids,hat,toddler",
    shopifyProductType: "Hats",
    ...overrides,
  } as CanonicalProduct;
}

describe("generateNaverCategoryCandidates", () => {
  it("실제 아동 모자 상품 — 아동 카테고리가 1순위 HIGH, 무관한 카테고리(식품/가전)는 후보에 없음", () => {
    const product = makeProduct();
    const candidates = generateNaverCategoryCandidates(product, LEAF_CATEGORIES, 5);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].categoryId).toBe("50000349");
    expect(candidates[0].confidence).toBe("HIGH");
    expect(candidates.some((c) => c.categoryId === "50000001")).toBe(false);
    expect(candidates.some((c) => c.categoryId === "50000002")).toBe(false);
  });

  it("아동 신호가 있는 상품 — 아동 경로 후보가 있으면 성인 대상 카테고리는 후보에서 빠진다(CATEGORY-QUALITY-01)", () => {
    const product = makeProduct();
    const candidates = generateNaverCategoryCandidates(product, LEAF_CATEGORIES, 5);
    expect(candidates.find((c) => c.categoryId === "50000349")).toBeDefined();
    expect(candidates.find((c) => c.categoryId === "50024239")).toBeUndefined();
  });

  it("전자제품(무선 이어버즈)은 SmartStore 플로우 개선 STEP1 이후 가전/디지털 카테고리로 정확히 매칭된다", () => {
    // SmartStore 플로우 개선(CPO 지시 — "카테고리 추천 실패 원인 분석") 실측
    // 발견: "전자제품"류는 product-resolver.ts PRODUCT_TYPE_KEYWORDS에 항목이
    // 아예 없어 productType이 항상 null로 떨어졌고, generateNaverCategoryCandidates가
    // 그 즉시 빈 배열을 반환했다 — 이 테스트는 원래 그 gap을 문서화하던
    // 테스트였다. "가전/디지털" productType을 추가한 뒤에는 이 상품이 실제
    // Naver 리프 카테고리(가전디지털>이어폰>블루투스이어폰)로 정확히 매칭되는
    // 게 올바른 동작이다 — 빈 배열을 기대하는 건 더 이상 맞지 않다.
    const product = makeProduct({
      sourceUrl: "https://example.com/products/premium-wireless-earbuds-pro",
      title: field("Premium Wireless Earbuds Pro"),
      brand: field("SoundCo"),
      description: field("High quality bluetooth earbuds"),
      breadcrumbPath: ["Electronics", "Audio"],
      shopifyTags: "",
      shopifyProductType: "",
    });
    const candidates = generateNaverCategoryCandidates(product, LEAF_CATEGORIES, 5);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].categoryId).toBe("50000002");
    expect(candidates[0].confidence).toBe("HIGH");
    expect(candidates.some((c) => c.categoryId === "50000001")).toBe(false);
  });

  it("DOMAIN_PROFILES에 정말로 없는 상품유형(도자기 꽃병)은 여전히 임의 후보 대신 빈 배열을 반환한다", () => {
    const product = makeProduct({
      sourceUrl: "https://example.com/products/ceramic-vase",
      title: field("Handmade Ceramic Vase in Sand"),
      brand: field("Clayware Studio"),
      description: field("A beautiful handmade ceramic vase for your living room."),
      breadcrumbPath: [],
      shopifyTags: "",
      shopifyProductType: "",
    });
    const candidates = generateNaverCategoryCandidates(product, LEAF_CATEGORIES, 5);
    expect(candidates).toEqual([]);
  });

  it("limit 파라미터로 후보 개수를 제한한다", () => {
    const product = makeProduct();
    const candidates = generateNaverCategoryCandidates(product, LEAF_CATEGORIES, 1);
    expect(candidates.length).toBeLessThanOrEqual(1);
  });
});

/** 🔵 CATEGORY-QUALITY-01(CEO 2027-01-01) — 운영 실측(644db3b8 아동 맨투맨)에서 나온 엉뚱한 후보를 재현한다. */
describe("CATEGORY-QUALITY-01 — 아동 맨투맨", () => {
  const LEAVES: NaverLeafCategory[] = [
    { id: "k1", wholeCategoryName: "출산/육아>유아동의류>맨투맨/후드티" },
    { id: "k2", wholeCategoryName: "출산/육아>유아동의류>니트/스웨터" },
    { id: "g1", wholeCategoryName: "스포츠/레저>골프>골프의류>니트" },
    { id: "s1", wholeCategoryName: "스포츠/레저>스키/보드>보드복>후드티" },
    { id: "c1", wholeCategoryName: "생활/건강>자동차용품>익스테리어용품>후드핀" },
    { id: "p1", wholeCategoryName: "생활/건강>반려동물>고양이 배변용품>후드형화장실" },
    { id: "w1", wholeCategoryName: "패션의류>여성의류>맨투맨/스웨트셔츠" },
  ];
  const sweat = () =>
    makeProduct({
      sourceUrl: "https://www.bobochoses.com/products/mush-monster-duo-sweatshirt",
      title: field("Mush Monster Duo sweatshirt"),
      brand: field("Bobo Choses"),
      description: field("Kids cotton sweatshirt"),
      breadcrumbPath: ["Kids", "Sweatshirts"],
      shopifyTags: "kids,sweatshirt",
      shopifyProductType: "Sweatshirt",
    } as Partial<CanonicalProduct>);
  it("Q-1 1순위는 유아동 맨투맨 · 니트보다 앞선다", () => {
    const c = generateNaverCategoryCandidates(sweat(), LEAVES, 5);
    expect(c[0]!.categoryId).toBe("k1");
  });
  it("Q-2 후드핀 · 고양이 화장실 · 골프니트 · 보드복 · 성인 여성의류는 후보에 없다", () => {
    const ids = generateNaverCategoryCandidates(sweat(), LEAVES, 5).map((x) => x.categoryId);
    for (const bad of ["g1", "s1", "c1", "p1", "w1"]) expect(ids).not.toContain(bad);
  });
});

/** 🔵 CATEGORY-QUALITY-02 — 운영 실측: 스마트스토어 트리에는 맨투맨 리프가 없다(후보 0개였다). */
describe("CATEGORY-QUALITY-02 — 맨투맨 자리가 없는 트리", () => {
  const LEAVES: NaverLeafCategory[] = [
    { id: "k-tee", wholeCategoryName: "출산/육아>유아동의류>티셔츠" },
    { id: "k-knit", wholeCategoryName: "출산/육아>유아동의류>니트/스웨터" },
    { id: "a-tee", wholeCategoryName: "패션의류>여성의류>티셔츠" },
    { id: "c1", wholeCategoryName: "생활/건강>자동차용품>익스테리어용품>후드핀" },
  ];
  const sweat = () =>
    makeProduct({
      sourceUrl: "https://www.bobochoses.com/products/mush-monster-duo-sweatshirt",
      title: field("Mush Monster Duo sweatshirt"),
      brand: field("Bobo Choses"),
      description: field("Kids cotton sweatshirt"),
      breadcrumbPath: ["Kids", "Sweatshirts"],
      shopifyTags: "kids,sweatshirt",
      shopifyProductType: "Sweatshirt",
    } as Partial<CanonicalProduct>);
  it("Q-3 후보가 0개가 되지 않는다 — 유아동 티셔츠가 가까운 자리로 1순위", () => {
    const c = generateNaverCategoryCandidates(sweat(), LEAVES, 5);
    expect(c[0]?.categoryId).toBe("k-tee");
    expect(c.map((x) => x.categoryId)).not.toContain("a-tee");
    expect(c.map((x) => x.categoryId)).not.toContain("c1");
  });
});
