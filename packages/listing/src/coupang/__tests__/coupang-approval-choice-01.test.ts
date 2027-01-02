import { afterEach, describe, expect, it, vi } from "vitest";
import { UNRESOLVED_CATEGORY } from "@commerce/category";
import type { ListingModel } from "@commerce/marketplace";
import type { CanonicalProduct, FieldSource, ProvenanceField } from "@commerce/shared";
import { buildCoupangPayload } from "../build-payload";
import { coupangExecutor } from "../../executors/coupang.executor";

/** 🔵 COUPANG-APPROVAL-CHOICE-01(CEO 2027-01-02) — 임시저장(기본) ↔ 바로 승인 요청. */
function field<T>(value: T, source: FieldSource = "ORIGINAL"): ProvenanceField<T> {
  return { value, source, confidence: source === "ORIGINAL" ? 0.9 : 1 };
}

function makeMockProduct(overrides: Partial<CanonicalProduct> = {}): CanonicalProduct {
  return {
    sourceUrl: "https://example.com/products/test-item",
    title: field("Test Item"),
    brand: field("TestBrand"),
    price: field({ amount: 10000, currency: "KRW" }),
    priceValidity: "VALID",
    sku: field("TEST-SKU-1"),
    description: field("A test product for regression tests."),
    material: field(""),
    color: field(""),
    recommendedAge: field(""),
    manufacturer: field(""),
    careInstructions: field(""),
    options: field([]),
    optionGroups: [],
    variants: [],
    images: [
      {
        id: "img-1",
        originalUrl: "https://example.com/images/test.jpg",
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
    itemName: field(""),
    modelName: field(""),
    weight: field(""),
    certificationType: field(""),
    ...overrides,
  };
}

function makeListing(product: CanonicalProduct): ListingModel {
  return {
    platform: "coupang",
    platformLabel: "쿠팡",
    representativeImage: product.images[0].originalUrl,
    additionalImages: [],
    title: product.title.value,
    brand: product.brand.value,
    priceKrw: 10000,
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

/* NEXT-04d Phase B-2 — 쿠팡 채널 바인딩은 «필수 인자» 다. 빠뜨리면 셀러가
   화면에서 채운 구매옵션·고시 값이 조용히 사라지기 때문이다. 이 테스트들은
   override 가 없는 상태를 재는 것이라 빈 바인딩을 «명시» 한다. */
const NO_BINDING = { binding: {} } as const;

describe("① 빌더 — requested 는 셀러가 고른 경우에만 true", () => {
  const p = makeMockProduct();
  it("기본(선택 없음) → 임시저장(requested:false)", () => {
    expect(buildCoupangPayload(p, makeListing(p), NO_BINDING).requested).toBe(false);
  });
  it("requestApproval:true → requested:true", () => {
    expect(buildCoupangPayload(p, makeListing(p), { ...NO_BINDING, requestApproval: true }).requested).toBe(true);
  });
  it("requestApproval:false → requested:false", () => {
    expect(buildCoupangPayload(p, makeListing(p), { ...NO_BINDING, requestApproval: false }).requested).toBe(false);
  });
});

describe("② 실행기 — 서버로 보내는 본문", () => {
  afterEach(() => vi.unstubAllGlobals());
  const sent = async (context: Record<string, unknown>) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "SUBMITTED" })));
    vi.stubGlobal("fetch", fetchMock);
    const p = makeMockProduct();
    await coupangExecutor.execute(p, makeListing(p), "LIVE", context as never);
    const call = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    return JSON.parse(call[1].body) as Record<string, unknown>;
  };
  it("바로 승인 요청을 고르면 requestApproval:true 가 실린다", async () => {
    expect((await sent({ requestApproval: true })).requestApproval).toBe(true);
  });
  it("고르지 않으면 본문에 없다(서버는 임시저장)", async () => {
    expect((await sent({})).requestApproval).toBeUndefined();
    expect((await sent({ requestApproval: false })).requestApproval).toBeUndefined();
  });
});
