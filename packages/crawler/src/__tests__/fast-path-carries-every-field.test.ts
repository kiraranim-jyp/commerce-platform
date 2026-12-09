import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 빠른 경로(`tryFastPath`)는 전략이 채운 칸을 **하나도 잃지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴🔴 **이 계약이 생긴 이유 — WU-137 의 수정이 «같은 모양» 을 남겼다.**
 * ```
 * WU-137 은 `siteBrandName` 한 칸을 더 적어서 고쳤고, 그 계약(A-3)은 스스로
 * 「전략이 채우는 칸 전수가 여기에도 있어야 한다」고 적었는데 실제로는 **손으로 쓴
 * 일곱 칸** 만 검사했다 ⟹ 🔴 **다섯 칸이 버려지는 동안 그 가드는 통과했다.**
 *   버려진 칸 — available · priceValidity · priceRawText · manufacturer · selectedVariant
 *   그중 prestashop 전략이 실제로 채우는 칸 — available · priceValidity · priceRawText
 *     (prestashop.site-strategy.ts:259·264·269)
 * 🔴 실제 피해 — 「가격 텍스트는 찾았는데 파싱 실패」(INVALID + 원문)가 이 경로를
 *    지나면 canonical-product.ts:370 의 폴백이 **MISSING(값이 없다)** 으로 바꾸고
 *    **원문이 사라진다.** 표준 §0.3 ③「누락 ↔ 불일치 구분」·④「원본 보존」 위반이다.
 * ```
 * 🟢 그래서 이 계약은 **소스 모양이 아니라 «경로의 산출»** 을 단언한다 — 전략 결과를
 *    `universalExtract` 에 통과시켜 **값이 반대편에 그대로 나오는지** 본다.
 * 🔴 네트워크 0 · Playwright 0(빠른 경로가 성공하면 브라우저를 켜지 않는다).
 */

const trySiteStrategies = vi.fn();
vi.mock("../site-strategies/registry", () => ({
  trySiteStrategies: (url: string) => trySiteStrategies(url),
}));
/** 🔴 빠른 경로가 실패해 Playwright 로 내려가면 그것을 **실패로 드러낸다** —
 *    조용히 느린 경로를 타서 「통과」가 되면 이 계약이 거짓이 된다. */
vi.mock("../browser-launcher", () => ({
  launchChromium: () => {
    throw new Error("빠른 경로가 성공하지 않았다 — 느린 경로로 내려갔다");
  },
}));

import { universalExtract } from "../universal-extractor";
import { parsePrestaShopHtml } from "../site-strategies/prestashop.site-strategy";
import type { ExtractedProductData } from "../product-data-extractor";
import type { ImageCandidate } from "../strategies/types";

const URL_ = "https://shop.example.com/en/12-some-product.html";

/** 점수 게이트를 확실히 통과하는 후보 하나 — 이 테스트의 축은 이미지가 아니다. */
const IMAGE: ImageCandidate = {
  url: "https://cdn.example.com/12-large_default/some-product.jpg",
  width: 1200,
  height: 1200,
  source: "prestashop",
};

async function runFastPath(productData: Partial<ExtractedProductData>) {
  trySiteStrategies.mockResolvedValue({ images: [IMAGE], productData });
  const result = await universalExtract(URL_);
  /** 🔴 빠른 경로를 실제로 탔는지 먼저 확인한다(이미지가 다 떨어지면 null 이 되어
   *    느린 경로로 내려간다 — 그 경우 위 mock 이 throw 한다). */
  expect(result.images.length).toBeGreaterThan(0);
  return result;
}

/** 전략이 채울 수 있는 칸 전수를 **한 번에** 채운 입력.
 *  🔴 이것은 **전달(transport) fixture** 다 — 「이 조합이 운영에서 난다」는 뜻이 **아니다**
 *  (가격이 있으면서 `priceValidity=INVALID` 인 것부터가 그렇다). 축은 칸마다 독립적인
 *  왕복이고, 조합의 타당성은 이 파일이 주장하지 않는다. 🔴 칸이 늘면 여기도 늘어야
 *  하고, 늘리지 않으면 B-3 이 그 사실을 FAIL 로 알린다(아래 `미검증 칸` 단언). */
const FULL: Required<Omit<ExtractedProductData, never>> = {
  title: "Some Product",
  brand: "Bobo Choses",
  siteBrandName: "Lojadada",
  price: { amount: 12.5, currency: "EUR" },
  regularPrice: { amount: 20, currency: "EUR" },
  available: false,
  priceValidity: "INVALID",
  priceRawText: "1.234,00",
  sku: "SKU-1",
  description: "설명",
  optionGroups: [{ name: "사이즈", values: ["S", "M"] }],
  variants: [
    { id: "v1", optionValues: { 사이즈: "S" } },
    { id: "v2", optionValues: { 사이즈: "M" } },
  ],
  selectedVariant: { requestedId: "v1", status: "RESOLVED", optionValues: { 사이즈: "S" } },
  material: "cotton 100%",
  manufacturer: "제조사",
  breadcrumbPath: ["Home", "Kids"],
  jsonLdCategory: "Kids > Tops",
  shopifyTags: "tag-a,tag-b",
  shopifyProductType: "T-Shirt",
  options: ["S", "M"],
  /* 🔴 D12(PR #8) 가 들여온 두 칸 — 이 fixture 의 주인은 PR #8 이다(CPO 확정).
     🟢 그래서 B-3 이 「통화 거부 관찰 두 칸도 빠른 경로를 통과한다」까지 같이 잠근다. */
  priceSourceRawText: "€12,50",
  rejectedPrice: { amount: 73, currency: "USD", rawText: "$73.00" },
};

beforeEach(() => {
  trySiteStrategies.mockReset();
});

describe("빠른 경로 — 전략이 채운 칸이 산출까지 간다", () => {
  it("🔴🔴 B-1 `priceValidity=INVALID` 와 원문 `priceRawText` 가 살아서 나온다", async () => {
    /** 🔴 이 두 칸이 이전 구현에서 **버려졌다.** 그래서 「파싱 실패」가 「값 없음」이 됐다. */
    const r = await runFastPath({
      title: "Some Product",
      priceValidity: "INVALID",
      priceRawText: "1.234,00",
      options: [],
    });
    expect(r.productData.priceValidity).toBe("INVALID");
    expect(r.productData.priceRawText).toBe("1.234,00");
    /** 🔴 그리고 가격을 **지어내지 않는다** — 값이 없으면 없는 채로 간다. */
    expect(r.productData.price).toBeUndefined();
  });

  it("🔴 B-2 `available=false`(품절)가 살아서 나온다 — 모르는 것으로 바뀌지 않는다", async () => {
    const r = await runFastPath({ title: "T", available: false, options: [] });
    expect(r.productData.available).toBe(false);
  });

  it("🔴🔴 B-3 타입의 **모든 칸** 이 값 그대로 산출에 실린다", async () => {
    const r = await runFastPath({ ...FULL });
    const unchecked: string[] = [];
    for (const key of Object.keys(FULL) as (keyof ExtractedProductData)[]) {
      try {
        expect(r.productData[key], key).toEqual(FULL[key]);
      } catch {
        unchecked.push(key);
      }
    }
    expect(unchecked, `산출에서 바뀌거나 사라진 칸: ${unchecked.join(", ")}`).toEqual([]);
  });

  it("🔴🔴 B-4 옵션 축의 owner 는 여전히 P5.6 의 「같은 문」이다", async () => {
    /** 1축 × 1값은 셀러가 고를 것이 없다 ⟹ `normalizeOptionModel` 이 떨어낸다.
     *  🔴 전개가 그 뒤에 오면 원본 축이 **그 문을 건너뛴다.** 그것을 여기서 막는다. */
    const r = await runFastPath({
      title: "T",
      optionGroups: [{ name: "Color", values: ["Pink"] }],
      variants: [{ id: "v1", optionValues: { Color: "Pink" } }],
      options: [],
    });
    expect(r.productData.optionGroups).toEqual([]);
    expect(r.productData.variants).toEqual([]);
  });

  it("🔴 B-5 `options` 는 필수 칸이다 — 전략이 안 주면 빈 배열이 된다", async () => {
    const r = await runFastPath({ title: "T" });
    expect(r.productData.options).toEqual([]);
  });

  it("🔴🔴 B-7 전략이 안 준 칸은 **지어내지 않는다** — 전개가 값을 만들지 않는다", async () => {
    /**
     * 🔴 전개로 바꿀 때의 반대쪽 위험이다 — 「칸을 전부 옮긴다」가 「칸을 전부 채운다」가
     *    되면 안 된다. `manufacturer` 는 **현재 어느 전략도 채우지 않는 칸**(느린 경로
     *    전용)이라 이 경로에서 값이 생기면 그것은 **없는 사실을 만든 것** 이다.
     * 🔴 `available` 도 같다 — 「모른다」를 `false`(품절)로도 `true`(판매중)로도
     *    바꾸지 않는다(그 구분은 §5 「모른다 ≠ 0」의 자리다).
     * 🟢 `options` 만 예외다 — 타입에서 **필수** 라 빈 배열이 「모른다」의 표현이다(B-5).
     */
    const r = await runFastPath({ title: "T" });
    expect(r.productData.manufacturer).toBeUndefined();
    expect(r.productData.available).toBeUndefined();
    expect(r.productData.selectedVariant).toBeUndefined();
    expect(r.productData.priceValidity).toBeUndefined();
    expect(r.productData.priceRawText).toBeUndefined();
  });

  it("🟢 B-6 `productDataSources` 는 전략이 **실제로 채운 칸** 만 가리킨다", async () => {
    const r = await runFastPath({ title: "T", priceRawText: "RAW", options: [] });
    expect(r.productDataSources.title).toBe("shopify-json");
    expect(r.productDataSources.priceRawText).toBe("shopify-json");
    expect(r.productDataSources.brand).toBeUndefined();
  });
});

describe("실제 파서 → 빠른 경로 — 사슬 양끝을 잇는다", () => {
  /** 🔴 손으로 만든 productData 만 쓰면 「전략이 그 칸을 정말 채우는가」를 못 본다.
   *    그래서 운영 파서(`parsePrestaShopHtml`)의 산출을 그대로 넣는다. */
  const HTML = `<html><head><meta name="generator" content="PrestaShop 1.7.8.7"></head>
<body>
  <h1 itemprop="name">Pop T-shirt</h1>
  <div itemprop="offers">
    <meta itemprop="price" content="1.234,00">
    <link itemprop="availability" href="http://schema.org/OutOfStock">
  </div>
</body></html>`;

  it("🔴🔴 C-1 통화가 없으면 파서가 INVALID + 원문을 내고, 경로가 그것을 보존한다", async () => {
    const parsed = parsePrestaShopHtml(HTML, URL_);
    expect(parsed, "파서가 PrestaShop 으로 인식하지 못했다").not.toBeNull();
    /** ① 파서 쪽 사실 — 통화가 없어서 「값은 찾았는데 쓸 수 없다」가 된다. */
    expect(parsed!.productData.priceValidity).toBe("INVALID");
    expect(parsed!.productData.priceRawText).toBe("1.234,00");
    expect(parsed!.productData.available).toBe(false);

    /** ② 경로 쪽 사실 — 그 셋이 반대편에 그대로 나온다. */
    const r = await runFastPath(parsed!.productData);
    expect(r.productData.priceValidity).toBe("INVALID");
    expect(r.productData.priceRawText).toBe("1.234,00");
    expect(r.productData.available).toBe(false);
  });
});
