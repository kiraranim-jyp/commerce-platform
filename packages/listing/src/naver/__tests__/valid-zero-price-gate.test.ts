import { describe, expect, it } from "vitest";
import type { CanonicalProduct, FieldSource, ProvenanceField } from "@commerce/shared";
import { isOriginalPriceUsable } from "@commerce/shared";
import type { ListingModel } from "@commerce/marketplace";
import { UNRESOLVED_CATEGORY } from "@commerce/category";
import { buildNaverProductPayload } from "../build-payload";
import { validateNaverPayload } from "../validate-payload";
import { BLANK_COUPANG_SELLER_CONFIG, buildCoupangPayload, validateCoupangPricing } from "../../coupang/build-payload";

/**
 * 🔴 VALID-ZERO-PRICE-01(CPO 승인 2026-12-21) — 등록 검증은 「VALID」 문자열만 믿지 않는다.
 *
 * 운영에 `priceValidity="VALID"` 인데 `price={amount:0,currency:""}` 인 스냅샷이 7건
 * 있었다(foretforet 3 · donokids 2 · kurate 1 · fruitsfamily 1). 저장 쪽도 고쳤지만
 * 등록 게이트는 그 표시를 그대로 믿었으므로, 같은 모양이 다른 경로로 다시 들어와도
 * 쿠팡·네이버에서 막히는지를 여기서 잠근다.
 */
function field<T>(value: T, source: FieldSource = "ORIGINAL"): ProvenanceField<T> {
  return { value, source, confidence: source === "ORIGINAL" ? 0.9 : 1 };
}

function makeProduct(overrides: Partial<CanonicalProduct> = {}): CanonicalProduct {
  return {
    sourceUrl: "https://example.com/products/kc-guard-test",
    title: field("KC Guard Test Product"),
    brand: field("TestBrand"),
    price: field({ amount: 30000, currency: "KRW" }),
    priceValidity: "VALID",
    sku: field("KC-GUARD-1"),
    // N-3.71 — naverShoppingSearchInfo.modelName(KIDS 카테고리 필수, 실제
    // 등록에서 확인)이 resolveModelNameFromDescription으로 원문의
    // "Product code XXXX" 패턴을 읽으므로, 이 테스트 파일의 모든 KIDS
    // 시나리오가 그 패턴을 갖도록 기본값에 포함한다(개별 테스트가 KC
    // 필드 자체와 무관한 이유로 BLOCKED 되는 걸 막는다).
    description: field("KC 가드 테스트용 상품. Product code MODEL-1."),
    material: field("면 100%"),
    color: field("Navy"),
    recommendedAge: field("3세"),
    manufacturer: field("Test Manufacturer"),
    careInstructions: field("찬물 세탁"),
    options: field([]),
    optionGroups: [],
    variants: [],
    images: [
      {
        id: "img-1",
        originalUrl: "https://example.com/images/product.jpg",
        selectedVariant: "ORIGINAL",
        isRepresentative: true,
        useInProductGallery: true,
        useInDescription: false,
        classification: "PRODUCT",
      },
    ],
    titleKo: field(""),
    descriptionKo: field(""),
    keywords: field([]),
    seoTitle: field(""),
    seoDescription: field(""),
    countryOfOrigin: field("대한민국"),
    returnPolicy: field("반품 가능"),
    shippingFee: field(0, "DEFAULT"),
    stockQuantity: field(999, "DEFAULT"),
    certification: field(""),
    importer: field(""),
    childCertification: field(null),
    itemName: field("모자"),
    modelName: field("MODEL-1"),
    weight: field("100g"),
    certificationType: field(""),
    ...overrides,
  };
}

function makeListing(product: CanonicalProduct): ListingModel {
  return {
    platform: "smartstore",
    platformLabel: "네이버 스마트스토어",
    representativeImage: product.images[0].originalUrl,
    additionalImages: [],
    title: product.title.value,
    brand: product.brand.value,
    priceKrw: 30000,
    priceIsEstimate: false,
    priceSource: "SELLER_OVERRIDE",
    // PHASE 3.2 — 채널 최종 등록가격이 없는 상태(= 상품정보 최종 판매가격을 그대로 쓴다).
    priceOrigin: "PRODUCT_OVERRIDE",
    options: [],
    shippingInfo: "",
    description: product.description.value,
    category: UNRESOLVED_CATEGORY,
    validations: [],
    registrableScore: 0,
  };
}

const COMMON_INPUT = {
  releaseAddressBookNo: 900000001,
  refundAddressBookNo: 900000002,
  primaryReturnDeliveryCompanyPriorityType: "PRIMARY",
  returnDeliveryFee: 3000,
  exchangeDeliveryFee: 5000,
  originAreaCode: "00",
  deliveryCompany: "CJGLS",
  warrantyPolicy: "구매일로부터 1년",
  afterServiceDirector: "02-1234-5678",
  afterServiceTelephoneNumber: "+821012345678",
};

function naverPriceCheck(product: CanonicalProduct) {
  const listing = makeListing(product);
  const payload = buildNaverProductPayload({
    product,
    listing,
    leafCategoryId: "50000535",
    ...COMMON_INPUT,
    sellerDeliveryFee: null,
    childCertificationInfoId: null,
    categoryRequiresChildCertification: false,
    originAreaRequiresContent: false,
  });
  const validation = validateNaverPayload(
    payload,
    { product, ...COMMON_INPUT, childCertificationInfoId: null, returnCompaniesFetchFailed: false, originAreaRequiresImporter: false },
    false,
  );
  return validation.fields.find((f) => f.field === "originProduct.salePrice");
}

function coupangPriceIssues(product: CanonicalProduct) {
  const listing = { ...makeListing(product), platform: "coupang" as const, platformLabel: "쿠팡" };
  const payload = buildCoupangPayload(product, listing, { sellerConfig: BLANK_COUPANG_SELLER_CONFIG, binding: {} });
  return validateCoupangPricing(payload, product);
}

/** 운영 7건과 같은 모양 — 표시는 VALID, 값은 비어 있다. */
const VALID_BUT_ZERO = { priceValidity: "VALID" as const, price: field({ amount: 0, currency: "" }) };

describe("① 술어 isOriginalPriceUsable — 표시와 값이 둘 다 맞아야 쓸 수 있다", () => {
  it("정상 가격은 쓸 수 있다", () => {
    expect(isOriginalPriceUsable(makeProduct())).toBe(true);
  });
  it.each([
    ["VALID · 금액 0 · 통화 빈칸(운영 7건 모양)", { priceValidity: "VALID", price: field({ amount: 0, currency: "" }) }],
    ["VALID · 금액 양수 · 통화 빈칸", { priceValidity: "VALID", price: field({ amount: 30000, currency: "" }) }],
    ["VALID · 금액 0 · 통화 있음", { priceValidity: "VALID", price: field({ amount: 0, currency: "KRW" }) }],
    ["VALID · 금액 NaN", { priceValidity: "VALID", price: field({ amount: Number.NaN, currency: "EUR" }) }],
    ["MISSING · 정상 금액", { priceValidity: "MISSING", price: field({ amount: 30000, currency: "KRW" }) }],
    ["INVALID", { priceValidity: "INVALID", price: field({ amount: 30000, currency: "KRW" }) }],
  ] as const)("%s → 쓸 수 없다", (_label, overrides) => {
    expect(isOriginalPriceUsable(makeProduct(overrides as Partial<CanonicalProduct>))).toBe(false);
  });
});

describe("② 네이버 등록 검증", () => {
  it("정상 가격이면 PRICE_UNRESOLVED 로 막지 않는다(회귀)", () => {
    expect(naverPriceCheck(makeProduct())?.code).not.toBe("PRICE_UNRESOLVED");
  });
  it("VALID · 금액 0 · 통화 빈칸 → BLOCKED · PRICE_UNRESOLVED (판매가가 따로 있어도)", () => {
    const check = naverPriceCheck(makeProduct(VALID_BUT_ZERO));
    expect(check?.status).toBe("BLOCKED");
    expect(check?.code).toBe("PRICE_UNRESOLVED");
  });
});

describe("③ 쿠팡 등록 검증", () => {
  it("정상 가격이면 PRICE_UNRESOLVED 가 없다(회귀)", () => {
    expect(coupangPriceIssues(makeProduct()).some((i) => i.code === "PRICE_UNRESOLVED")).toBe(false);
  });
  it("VALID · 금액 0 · 통화 빈칸 → PRICE_UNRESOLVED", () => {
    expect(coupangPriceIssues(makeProduct(VALID_BUT_ZERO)).some((i) => i.code === "PRICE_UNRESOLVED")).toBe(true);
  });
});
