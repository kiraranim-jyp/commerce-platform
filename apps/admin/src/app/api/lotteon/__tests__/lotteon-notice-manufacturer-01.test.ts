import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 🔵 LOTTEON-NOTICE-MANUFACTURER-01(CEO 2027-01-01) — 고시 0070(제조자)은 payload mfcrNm 과
 * «같은» 공통 판정을 쓴다. 운영 실측(Sergio Tacchini Racchetto Polo): ①기본정보는 제조사
 * 「Sergio Tacchini」(브랜드 자동 적용)인데 고시는 「제조자/수입자 없음」으로 등록을 막았다.
 * 🔴 실제 buildLotteOnContext 를 부른다(registration01-notice-flows 와 같은 흉내 의존성).
 */

const fetchLotteOnIdentity = vi.fn();
const getDefaultSellerProfile = vi.fn();
const loadSellerSettings = vi.fn();
const getDefaultDescriptionTemplate = vi.fn();
const findBrandProfileByName = vi.fn();
const loadLotteOnSellerSettings = vi.fn();

vi.mock("../_lib/identity", () => ({ fetchLotteOnIdentity: () => fetchLotteOnIdentity() }));
vi.mock("../../coupang/_lib/seller-profile", () => ({ getDefaultSellerProfile: () => getDefaultSellerProfile() }));
vi.mock("@/lib/seller-settings", () => ({
  SELLER_SETTINGS_UNAVAILABLE_MESSAGE: "판매자 설정을 읽지 못했습니다.",
  loadSellerSettings: () => loadSellerSettings(),
}));
vi.mock("../../coupang/_lib/description-template", () => ({
  getDefaultDescriptionTemplate: () => getDefaultDescriptionTemplate(),
}));
vi.mock("../../coupang/_lib/brand-profile", () => ({
  findBrandProfileByName: (name: string) => findBrandProfileByName(name),
}));
vi.mock("../_lib/seller-settings", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, loadLotteOnSellerSettings: () => loadLotteOnSellerSettings() };
});

function field<T>(value: T) {
  return { value, source: "USER_EDITED", confidence: 1 } as never;
}

/** 지금 실제로 등록하려는 아동 반바지. */
function product(overrides: Record<string, unknown> = {}) {
  return {
    sourceUrl: "https://example.com/p",
    title: field("Watercolor All Over Cropped Sweatshirt"),
    brand: field("Bobo Choses"),
    price: field({ amount: 50, currency: "EUR" }),
    priceValidity: "VALID",
    sku: field("B226AC040"),
    description: field("d"),
    material: field("17% Recycled Cotton"),
    color: field("Lavender"),
    recommendedAge: field(""),
    manufacturer: field("Bobo Choses S.L."),
    careInstructions: field("30도 손세탁"),
    options: field([]),
    optionGroups: [{ name: "Size", values: ["2-3 Years", "4-5 Years", "6-7 Years"] }],
    variants: [],
    images: [],
    titleKo: field("수채화 크롭 스웨트셔츠"),
    descriptionKo: field("설명"),
    keywords: field([]),
    seoTitle: field(""),
    seoDescription: field(""),
    countryOfOrigin: field("Spain"),
    returnPolicy: field("반품 가능"),
    shippingFee: field(0),
    stockQuantity: field(30),
    certification: field(""),
    importer: field(""),
    childCertification: field(null),
    itemName: field(""),
    modelName: field(""),
    weight: field(""),
    certificationType: field("안전확인대상"),
    priceBreakdown: { shippingKrw: 12000, feePercent: 10, marginPercent: 12 },
    priceOverrideKrw: field(128000),
    ...overrides,
  } as never;
}

function form(overrides: Record<string, unknown> = {}) {
  return {
    standardCategoryNo: "BC63080300",
    displayCategoryNos: ["FC11130203"],
    originCode: "ES",
    taxTypeCode: "01",
    brandNo: "",
    externalProductNo: "",
    noticeItemCode: "23",
    /* 🔴 폼은 «비어 있다». 이 파일이 재는 것은 공통에서 오는 값이다. */
    noticeArticles: [],
    safetyCertifications: [],
    importProxyCode: "",
    outboundPlaceNo: "PLO3837441",
    returnPlaceNo: "PLO3837441",
    deliveryCostPolicyNo: "4279402",
    deliveryRegionGroupCode: "GN101",
    courierCode: "0004",
    returnCourierCode: "0004",
    weekdayCloseTime: "1400",
    ...overrides,
  } as never;
}

beforeEach(() => {
  vi.resetModules();
  for (const m of [
    fetchLotteOnIdentity,
    getDefaultSellerProfile,
    loadSellerSettings,
    getDefaultDescriptionTemplate,
    findBrandProfileByName,
    loadLotteOnSellerSettings,
  ]) {
    m.mockReset();
  }
  fetchLotteOnIdentity.mockResolvedValue({ ok: true, identity: { trGrpCd: "SR", trNo: "LO10179008" } });
  getDefaultSellerProfile.mockResolvedValue(null);
  loadSellerSettings.mockResolvedValue({
    source: "SELLER_SETTINGS",
    failed: false,
    manufacturer: null,
    importer: null,
    asContactNumber: "+821046458306",
    qualityGuarantee: "소비자분쟁해결기준에 따름",
    kcExemptionText: null,
    defaultCountryOfOrigin: null,
  });
  getDefaultDescriptionTemplate.mockResolvedValue(null);
  findBrandProfileByName.mockResolvedValue(null);
  loadLotteOnSellerSettings.mockResolvedValue({});
});

async function articles(p = product(), f = form()) {
  const { buildLotteOnContext } = await import("../_lib/build-context");
  const context = await buildLotteOnContext(p, f);
  return context.input.channel.noticeArticles;
}


async function ctx(p = product(), f = form()) {
  const { buildLotteOnContext } = await import("../_lib/build-context");
  return buildLotteOnContext(p, f);
}
const maker = (c: Awaited<ReturnType<typeof ctx>>) =>
  c.input.channel.noticeArticles.find((a) => a.pdArtlCd === "0070")?.pdArtlCnts;

describe("LOTTEON-NOTICE-MANUFACTURER-01", () => {
  it("상품에 제조사가 없으면 브랜드명이 고시 제조자로 간다(mfcrNm 과 같은 값)", async () => {
    const c = await ctx(product({ manufacturer: field("") }));
    expect(maker(c)).toBe("Bobo Choses");
  });

  it("브랜드 프로필 제조자가 있으면 그것이 브랜드명보다 먼저다", async () => {
    findBrandProfileByName.mockResolvedValue({ manufacturer: "Bobo Choses S.L.U.", brandIntro: "" });
    const c = await ctx(product({ manufacturer: field("") }));
    expect(maker(c)).toBe("Bobo Choses S.L.U.");
  });

  it("상품 제조사 값이 있으면 그대로다(회귀)", async () => {
    const c = await ctx();
    expect(maker(c)).toBe("Bobo Choses S.L.");
  });

  it("🔴 판매 사업자(판매자 설정 제조사)는 고시 제조자가 되지 않는다", async () => {
    loadSellerSettings.mockResolvedValue({
      source: "SELLER_SETTINGS",
      failed: false,
      manufacturer: "규하맘샵",
      importer: null,
      asContactNumber: "+821046458306",
      qualityGuarantee: "소비자분쟁해결기준에 따름",
      kcExemptionText: null,
      defaultCountryOfOrigin: null,
    });
    const c = await ctx(product({ manufacturer: field(""), brand: field("") }));
    expect(maker(c)).toBeUndefined();
    expect(JSON.stringify(c.input.channel.noticeArticles)).not.toContain("규하맘샵");
  });

  it("「상세페이지 참조」로 정한 제조사는 브랜드로 바뀌지 않는다", async () => {
    const c = await ctx(
      product({ manufacturer: { value: "", source: "DETAIL_PAGE_REFERENCE", confidence: 1 } as never }),
    );
    expect(maker(c)).not.toBe("Bobo Choses");
  });
});
