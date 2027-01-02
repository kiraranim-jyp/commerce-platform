import type { Page } from "playwright-core";
import type { CanonicalProductOptionGroup, CanonicalProductVariant, PageEvidenceSnapshot } from "@commerce/shared";
import { resolveSourcePrice, type PriceValidity } from "@commerce/pricing";
/* 🔴 P5.5-B B-3 — 옵션 축 판정을 복제하지 않는다. Shopify 경로와 «같은» 함수다. */
import { hasRealOptionAxes } from "./utils/real-option-axes";
import { normalizeOptionModel } from "./common-option-model";
import { extractSmallableSizeOptions } from "./smallable-size-options";
import { extractWisaChipOptions } from "./wisa-chip-options";
/** 🔴 WU-134 — 사이트가 «두 자리에 같이» 밝힌 이름. 🔴 브랜드 «결정» 은 호출부가 한다. */
import { extractSiteBrandName } from "./site-brand-name";
import { extractShopifyMetaVariants } from "./shopify-meta-variants";
import { extractShopifyActiveCurrency, priceCurrencyConflictsWithPresentment } from "./shopify-presentment-currency";

export type ProductDataSource = "json-ld" | "microdata" | "open-graph" | "dom" | "shopify-json";

/**
 * URL 이 지정한 옵션을 실제로 찾아냈는가. 🔴 세 상태를 하나로 뭉개지 않는다 —
 * 셀러가 해야 할 행동이 셋 다 다르다.
 *
 *   RESOLVED   그 옵션을 찾았고 살 수 있다        → 그 가격이 이 상품의 가격
 *   SOLD_OUT   그 옵션을 찾았지만 품절이다        → 가격은 그대로, 「선택 옵션 품절」
 *   NOT_FOUND  그 옵션이 이 상품에 없다           → 🔴 가격을 내놓지 않는다
 */
export interface SelectedVariantResolution {
  requestedId: string;
  /** 🔴 STOCK_UNKNOWN(MI-STOCK-CODE-01) — 찾았지만 재고를 확인할 수 없다 · 가격은 그대로 · 품절로 적지 않는다. */
  status: "RESOLVED" | "SOLD_OUT" | "STOCK_UNKNOWN" | "NOT_FOUND";
  /** 찾았을 때만. 예: `{ Size: "29 EUR (UK 11)" }` */
  optionValues?: Record<string, string>;
}


export interface ExtractedProductData {
  title?: string;
  /**
   * 🔵 DOMESTIC-SOURCE-SHIPPING-01 — 원본이 «국내 쇼핑몰» 이라고 판정됐을 때만 "KR"(한국어 페이지 + 해외 시장 경로
   * 아님 + 등록 해외 소스 아님 — universal-extractor 의 DOMESTIC-SOURCE-KRW-01 판정). 모르면 비운다.
   */
  sourceMarketCountry?: "KR";
  brand?: string;
  /**
   * 🔴🔴 WU-134 — **사이트가 «두 자리에 같이» 적어 둔 자기 이름**
   *    (`og:site_name` == JSON-LD `Organization.name`).
   *
   * 🔴 **이것은 브랜드가 아니다.** 브랜드로 쓸지는 `canonical-product.ts` 가
   *    훨씬 좁은 조건에서만 정한다 — 「원상품이 brand 를 적어 뒀는데 그 값이
   *    **시즌코드로 거부된** 경우」. 🔴 도메인에서 만들지 않는다(site-brand-name.ts).
   * 🔴 후보(교차판매처) 경로는 이 칸을 **쓰지 않는다** — WU-080 이 REJECT 한 축이다.
   */
  siteBrandName?: string;
  /**
   * 🔵 ORIGIN-MODEL-CODE-01 — 페이지 HTML(ShopifyAnalytics `meta`)에 실린 변형별 SKU·옵션 표기.
   * 🔴 판정 입력이 아니다 — 공식몰 품번 추출(`deriveOfficialVariantModelCode`)의 재료다.
   */
  variantSkuEntries?: Array<{ sku: string; optionTitle: string | null }>;
  price?: { amount: number; currency: string };
  /** N-4.18-Q2 P0-1(대표님 지시, 2026-08-26: "정상가와 할인가를 분리한다") —
   * Shopify variants[].compare_at_price(할인 전 정가)에서만 채워진다(실측
   * 확인: junioredition.com). price보다 클 때만 값이 있다(같거나 작으면
   * "실제 할인 아님"으로 보고 undefined) — 지어내지 않는다. Shopify가 아닌
   * 소스(json-ld/microdata/open-graph/dom)는 정가/할인가 분리 마크업을 아직
   * 실측 확인하지 못해 항상 undefined다. */
  regularPrice?: { amount: number; currency: string };
  /** P-12A(대표님/CPO 지시, 2026-08-31) — Shopify variants[]의 공식 구매가능
   * 판정(isVariantAvailable, inventory_management/policy/quantity 기준)을
   * 그대로 노출한다. variants가 하나도 없으면(이론상 발생 안 함) undefined —
   * "품절 아님"을 지어내지 않는다. Shopify가 아닌 소스는 항상 undefined. */
  available?: boolean;
  /** N-3.54(CPO 지시: "원본 가격을 못 읽었으면 가격을 계산하지 말고") — price가
   * undefined인 이유를 구분한다. MISSING은 가격 필드 자체를 못 찾은 경우,
   * INVALID는 가격 텍스트/값은 찾았지만 숫자로 해석 불가하거나 0 이하인
   * 경우다(예: "가격 확인 필요" 같은 텍스트, 또는 price:"0") — 화면이 "원본
   * 가격을 확인할 수 없습니다" 경고를 보여줄 때 이 구분으로 근거를 남긴다.
   * price가 정의돼 있으면 항상 VALID다. */
  priceValidity?: PriceValidity;
  /** priceValidity가 INVALID일 때만 채운다 — 파싱에 실패한 원본 텍스트
   * 그대로(지어내지 않는다, UI가 "이 텍스트를 찾았지만 인식하지 못했습니다"로
   * 보여줄 수 있게). */
  priceRawText?: string;
  sku?: string;
  description?: string;
  /** @deprecated optionGroups[].name으로 대체됐다 — Shopify처럼 값 목록/Variant까지
   * 나오는 소스는 optionGroups/variants를 채운다. 이 필드는 이름만 필요한 기존
   * 코드(검색태그 등) 하위호환용으로 남겨뒀다. */
  options: string[];
  /** Shopify처럼 옵션 값 목록까지 구조화 데이터로 주는 소스에서만 채워진다 —
   * DOM 드롭다운만 있는 사이트는 사이트마다 구조가 너무 달라 이번 범위에서
   * 다루지 않는다(빈 배열). */
  optionGroups?: CanonicalProductOptionGroup[];
  variants?: CanonicalProductVariant[];
  /**
   * P0-A.29-E ㉮(CEO 지시, 2026-09-20) — 원본 URL 이 «특정 옵션» 을 가리키고
   * 있었는가, 그리고 그것을 찾아냈는가. URL 에 옵션 지정이 없으면 undefined 이고
   * 그때의 동작은 예전 그대로다.
   *
   * 🔴 이 값이 있으면 price 는 «그 옵션의» 가격이다. 「가장 싼 옵션」도
   *    「구매 가능한 첫 옵션」도 아니다.
   */
  selectedVariant?: SelectedVariantResolution;
  material?: string;
  /**
   * REWORK-13A(CEO 지시, 2026-09-15) — **원본 URL 이 명시한 제조사(제조사 5단계의 ①).**
   *
   * 지금까지 CartPilot 은 제조사를 설명문 정규식 하나로만 찾았다
   * (description-facts.ts:extractManufacturer — "Manufactured by X" / "제조자: X").
   * 그런데 구조화 데이터가 `Product.manufacturer` 를 **직접** 들고 있는 사이트가
   * 있고, 그 값은 문장에서 긁어낸 것보다 명백히 신뢰도가 높다 — 그런데도 이
   * extractor 는 그 필드를 아예 읽지 않아 버리고 있었다.
   *
   * 🔴 `brand` 는 절대 이 자리에 오지 않는다. 브랜드명을 제조사로 복사하는 것은
   * CEO 금지 항목이다("Bobo Choses" → "Bobo Choses S.L." 같은 추론 금지) —
   * 원본이 **제조사라고 이름 붙여 적어 둔 값**만 여기에 들어온다.
   */
  manufacturer?: string;
  /** Sprint A-2(Category Resolver 보강) — JSON-LD BreadcrumbList가 있으면
   * ["Home", "Kids", "Shoes", "Sneakers"]처럼 사이트가 자체적으로 분류해둔
   * 카테고리 경로를 그대로 담는다. title/description에 나이·성별 신호가 전혀
   * 없는 상품(예: Veja 스니커즈 — 성인/키즈 라인이 이름만으로 구분 안 됨)도
   * 사이트 자신의 분류(예: "Kids Shoes" 섹션)는 갖고 있는 경우가 많아서,
   * 쿠팡 predict API의 오분류를 잡아내는 추가 신호로 쓴다. */
  breadcrumbPath?: string[];
  /** 🔵 CORE SPRINT 3 STEP 4-D — 공통 추출기로 만든 원상품 페이지 증거(있을 때만 · 판정 입력 아님). */
  pageEvidence?: PageEvidenceSnapshot;
  /** Sprint A-2.5(Category Resolver 2.0) — schema.org Product.category(있으면).
   * "Apparel > Shoes" 처럼 슬래시/화살표로 구분된 문자열이거나 단일 카테고리명
   * 문자열이다. 사이트가 자체적으로 붙인 값이라 breadcrumbPath와 같은 급의
   * 신호다(둘 다 없는 사이트도 많다). */
  jsonLdCategory?: string;
  /** Sprint A-2.5(Category Resolver 2.0) — Shopify 전용 신호. Shopify 상품은
   * fast-path(shopify-product-json.ts)로 처리되어 breadcrumbPath/jsonLdCategory를
   * 채우는 JSON-LD 파싱을 안 타는 경우가 많다 — vendor 필드에 시즌코드가 들어오는
   * 매장(bobochoses.com 실측: vendor="SS26")도 있어 tags/product_type이 나이·성별·
   * 상품유형을 판단할 유일한 신호가 되는 경우가 있다. Shopify가 아닌 소스는 항상
   * undefined. */
  shopifyTags?: string;
  shopifyProductType?: string;
}

/**
 * N-3.17(CPO 지시: "27.200000 문제") + N-3.54(CPO 지시: "원본 가격을 못
 * 읽었으면 가격을 계산하지 말고, 계산했으면 그 가격의 근거가 무엇인지
 * 보여줘야 한다") — 실제 파싱/반올림/통화 추측/유럽식 콤마 소수점 처리는
 * packages/pricing의 resolveSourcePrice() 하나로 통일한다(크롤러 파싱과
 * canonical-product.ts 조립, PriceEditor.tsx 등록 게이트가 전부 같은 함수를
 * 쓴다 — 여기서만 다른 규칙을 쓰지 않는다). explicitCurrency는 schema.org
 * Offer의 형제 필드(priceCurrency)에서 온 값이다 — price 자체는 "2450"처럼
 * 통화 기호 없는 순수 숫자인 경우가 흔해서, 있으면 이걸 최우선으로 신뢰한다.
 * VALID/INVALID/MISSING 전체 판정을 돌려준다 — extractProductData()가 price
 * 소스 여러 개(json-ld/microdata/open-graph) 중 VALID를 우선하고, 전부
 * 실패하면 INVALID(원문 있음) vs MISSING(원문 자체 없음)을 구분해서 고를 때
 * 쓴다. */
function resolvePriceField(
  raw: unknown,
  explicitCurrency?: string,
): ReturnType<typeof resolveSourcePrice> {
  if (raw != null && typeof raw !== "number" && typeof raw !== "string") {
    return { validity: "MISSING", amount: null, currency: null };
  }
  return resolveSourcePrice(raw as number | string | null | undefined, explicitCurrency);
}

/**
 * REWORK-13A — schema.org `Product.manufacturer` 는 문자열일 수도 있고
 * Organization 노드(`{ "@type":"Organization", "name":"…" }`)일 수도 있다.
 * 둘 다 **원본이 제조사라고 명시한 값**이므로 그대로 읽는다. 그 외 형태
 * (배열·중첩 등 실측으로 확인하지 못한 구조)는 추측하지 않고 버린다.
 */
function readManufacturerNode(raw: unknown): string | undefined {
  if (typeof raw === "string") return raw.trim() || undefined;
  if (raw && typeof raw === "object") {
    const name = (raw as Record<string, unknown>).name;
    if (typeof name === "string") return name.trim() || undefined;
  }
  return undefined;
}

/**
 * REWORK-13A — `additionalProperty` 에 「제조사」/「manufacturer」라고 **이름을
 * 붙여** 적어 둔 값도 원본의 명시적 제조사다(readAdditionalProperties 가 이미
 * 같은 배열을 옵션 축으로 읽고 있다 — 새 파싱이 아니라 같은 데이터의 다른 칸).
 * 이름이 정확히 이 목록과 맞을 때만 읽는다 — "제조국"/"manufacturerCountry"
 * 처럼 다른 뜻인 칸을 제조사로 끌어오면 안 된다.
 */
const MANUFACTURER_PROPERTY_NAMES = ["제조사", "제조자", "제조원", "manufacturer", "manufactured by"];

function readManufacturerProperty(obj: Record<string, unknown>): string | undefined {
  const props = Array.isArray(obj.additionalProperty) ? obj.additionalProperty : [];
  for (const p of props) {
    const name = typeof (p as Record<string, unknown>)?.name === "string"
      ? ((p as Record<string, unknown>).name as string).trim().toLowerCase()
      : "";
    if (!MANUFACTURER_PROPERTY_NAMES.includes(name)) continue;
    const value = (p as Record<string, unknown>)?.value;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-053 — **HTML 문자열에서 읽는 schema.org Microdata** (순수 · Playwright 0)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 왜 «또» 하나인가 — 아래 `extractFromMicrodata(page: Page)` 는 `page.evaluate()`
 *    를 쓴다. 그래서 **Playwright 가 있는 경로에서만** 쓸 수 있고, 후보 경로
 *    (`factsFromProductUrl` → `fetchPlainHtml`)는 **HTML 문자열만** 들고 있다.
 *    🟢 WU-020 이 microdata 를 보류한 사유가 정확히 그것이었다(「가치 없음」이 아니다).
 *
 * 🔴🔴 **그래서 둘은 «같은 규약» 을 따라야 한다** — selector 를 추측하지 않고
 *    `[itemprop="…"]` 의 **문서 순서 첫 요소** 를 쓰고, 값은 `content` 속성이 있으면
 *    그것, 없으면 텍스트다. 아래 DOM 판과 같은 순서다. 🔴 사이트 전용 class 를
 *    적지 않는다.
 *
 * ── 🔴 안전 게이트 하나 (이것이 이 함수의 핵심이다) ─────────────────────────
 * ```
 * schema.org/Product scope 가 **정확히 1개** 일 때만 읽는다.
 *   0개  → 읽을 것이 없다
 *   2개+ → **목록 페이지** 다(ItemList 안에 Product 가 여럿) → 첫 상품을 읽으면
 *          그 페이지의 상품 증거가 «거짓» 이 된다 → 읽지 않는다
 * ```
 * 🟢 WU-053 실측: JSON-LD 상품 4건은 Product scope **0** 이라 이 함수가 아무것도
 *    바꾸지 않고, 목록 2건은 microdata 가 **전무** 하며, microdata-only 상품 2건만
 *    scope **1** 이었다 → 읽는 페이지 2 · 목록 오인 **0**.
 *
 * 🔴 **한계를 적는다**(정규식이므로): 중첩 scope 를 추적하지 않고, 텍스트는
 *    태그가 끼면 비게 된다(그때는 `undefined` — 지어내지 않는다). 가격은
 *    `itemprop="offers"` 뒤를 **먼저** 보고, 없으면 문서 전체에서 찾는다(DOM 판과 같다).
 */
const MICRODATA_PRODUCT_SCOPE = /itemtype\s*=\s*["']https?:\/\/schema\.org\/Product\/?["']/gi;

function microdataValue(html: string, prop: string, fromIndex = 0): string | undefined {
  const re = new RegExp(`<[^>]*itemprop\\s*=\\s*["']${prop}["'][^>]*>`, "i");
  const slice = html.slice(fromIndex);
  const m = re.exec(slice);
  if (!m) return undefined;
  /** `content="…"` 가 있으면 그것이 정규값이다(DOM 판의 `attr(el,"content")` 와 같다). */
  const content = /content\s*=\s*["']([^"']*)["']/i.exec(m[0]);
  if (content?.[1]?.trim()) return content[1].trim();
  /** 🔴 태그가 끼면 비는 것이 맞다 — 억지로 긁지 않는다. */
  const text = new RegExp(`${m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^<]*)`, "i").exec(slice);
  return text?.[1]?.trim() || undefined;
}

export function extractMicrodataFromHtml(html: string): Partial<ExtractedProductData> | null {
  const scopes = html.match(MICRODATA_PRODUCT_SCOPE);
  /** 🔴 0개는 「없음」, 2개 이상은 「목록」이다. 둘 다 읽지 않는다. */
  if (!scopes || scopes.length !== 1) return null;

  const offersAt = html.search(/<[^>]*itemprop\s*=\s*["']offers["']/i);
  const from = offersAt >= 0 ? offersAt : 0;
  const priceRaw = microdataValue(html, "price", from) ?? microdataValue(html, "price");
  const currency = microdataValue(html, "priceCurrency", from) ?? microdataValue(html, "priceCurrency");
  const priceResolution = priceRaw
    ? resolvePriceField(priceRaw, currency)
    : ({ validity: "MISSING" as const, amount: null, currency: null });

  return {
    title: microdataValue(html, "name"),
    brand: microdataValue(html, "brand"),
    sku: microdataValue(html, "sku"),
    price:
      priceResolution.validity === "VALID"
        ? { amount: priceResolution.amount as number, currency: priceResolution.currency as string }
        : undefined,
    priceValidity: priceRaw ? priceResolution.validity : undefined,
    priceRawText: priceResolution.rawText,
  };
}

/** JSON-LD Product 노드에서 name/brand/offers/sku/description을 뽑는다.
 * 이미지 추출용 json-ld.strategy.ts와 같은 스크립트 태그를 다시 파싱하지만, 여기서는
 * 이미지가 아니라 상품 정보 필드가 관심사라 별도 파서로 둔다(관심사 분리).
 * shopify.site-strategy.ts가 통화(currency) 보강용으로 재사용하므로 export한다. */
export function extractFromJsonLd(html: string): ExtractedProductData | null {
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let productResult: ExtractedProductData | null = null;
  let breadcrumbPath: string[] | undefined;
  for (const match of html.matchAll(scriptRe)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of nodes) {
      if (!productResult) {
        const product = findProductNode(node);
        if (product) {
          const offers = Array.isArray(product.offers) ? product.offers[0] : product.offers;
          const brand = typeof product.brand === "string" ? product.brand : product.brand?.name;
          const offerCurrency = offers?.priceCurrency ?? offers?.priceSpecification?.priceCurrency;
          const priceResolution = offers
            ? resolvePriceField(
                offers.price ?? offers.priceSpecification?.price,
                typeof offerCurrency === "string" ? offerCurrency : undefined,
              )
            : { validity: "MISSING" as const, amount: null, currency: null };
          productResult = {
            title: typeof product.name === "string" ? product.name : undefined,
            brand: typeof brand === "string" ? brand : undefined,
            price:
              priceResolution.validity === "VALID"
                ? { amount: priceResolution.amount as number, currency: priceResolution.currency as string }
                : undefined,
            priceValidity: priceResolution.validity,
            priceRawText: priceResolution.rawText,
            sku: typeof product.sku === "string" ? product.sku : undefined,
            description: typeof product.description === "string" ? product.description : undefined,
            options: [],
            material: typeof product.material === "string" ? product.material : undefined,
            /* REWORK-13A ① — 원본이 명시한 제조사. brand 는 여기 오지 않는다. */
            manufacturer: readManufacturerNode(product.manufacturer) ?? readManufacturerProperty(product),
            jsonLdCategory: typeof product.category === "string" ? product.category : undefined,
          };
        }
      }
      // BreadcrumbList는 보통 Product와 같은 @graph 안에 형제로 있다 — Product를
      // 찾았다고 바로 끝내지 않고 나머지 노드도 계속 훑어서 같이 챙긴다.
      if (!breadcrumbPath) {
        breadcrumbPath = findBreadcrumbPath(node) ?? undefined;
      }
    }
  }
  if (!productResult) return null;
  return breadcrumbPath ? { ...productResult, breadcrumbPath } : productResult;
}

/**
 * SmartStore 플로우 개선 STEP3(CPO 지시 — "ProductGroup/hasVariant 구조를 옵션
 * extractor가 놓치고 있지 않은지 확인") — findProductNode()는 ProductGroup을
 * 찾으면 offers가 있는 variant 하나만 뽑아 가격 계산에만 썼다(N-3.54).
 * hasVariant[] 안의 나머지 variant들(색상/사이즈별 개별 Product, 각자
 * color/size/offers를 가짐)은 그동안 완전히 버려졌다 — 옵션이 실제로 여러
 * 개인 상품(예: Smallable의 색상+사이즈 조합)에서 optionGroups/variants가
 * 항상 비어 있던 근본 원인이다. 여기서는 하나만 고르지 않고 hasVariant
 * 전체를 순회해서 실제 옵션축(색상/사이즈)과 조합별 실제 가격/SKU/재고를
 * 그대로 옮긴다 — 축 이름이 없는 값은 절대 지어내지 않는다(값이 없으면
 * 그 축 자체를 만들지 않는다).
 */
function findProductGroupNode(node: unknown): Record<string, any> | null {
  if (!node || typeof node !== "object") return null;
  const obj = node as Record<string, any>;
  if (Array.isArray(obj["@graph"])) {
    for (const child of obj["@graph"]) {
      const found = findProductGroupNode(child);
      if (found) return found;
    }
    return null;
  }
  const type = obj["@type"];
  const isProductGroup = type === "ProductGroup" || (Array.isArray(type) && type.includes("ProductGroup"));
  if (isProductGroup && Array.isArray(obj.hasVariant)) return obj;
  return null;
}

/** additionalProperty는 schema.org의 PropertyValue[] 형태(name/value)로 색상/
 * 사이즈 외 임의 축을 표현하는 표준 방식이다 — 사이트가 실제로 이 형식을 쓸
 * 때만 읽는다(형식이 다르면 그 축은 그냥 비운다, 추측하지 않는다). */
function readAdditionalProperties(obj: Record<string, any>): Record<string, string> {
  const result: Record<string, string> = {};
  const props = Array.isArray(obj.additionalProperty) ? obj.additionalProperty : [];
  for (const p of props) {
    const name = typeof p?.name === "string" ? p.name.trim() : "";
    const value = typeof p?.value === "string" ? p.value.trim() : typeof p?.value === "number" ? String(p.value) : "";
    if (name && value) result[name] = value;
  }
  return result;
}

export function extractProductGroupOptions(
  html: string,
): { optionGroups: CanonicalProductOptionGroup[]; variants: CanonicalProductVariant[] } | null {
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let groupNode: Record<string, any> | null = null;
  for (const match of html.matchAll(scriptRe)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of nodes) {
      groupNode = findProductGroupNode(node);
      if (groupNode) break;
    }
    if (groupNode) break;
  }
  if (!groupNode) return null;

  // 각 variant Product에서 축(color/size/additionalProperty)을 그대로 읽는다 —
  // 값을 정규화/추론하지 않고 원문 그대로 보존한다.
  type RawVariant = { axes: Record<string, string>; sku?: string; price?: { amount: number; currency: string }; availability?: string };
  const rawVariants: RawVariant[] = [];
  for (const variant of groupNode.hasVariant) {
    if (!variant || typeof variant !== "object") continue;
    const v = variant as Record<string, any>;
    const axes: Record<string, string> = {};
    if (typeof v.color === "string" && v.color.trim()) axes["Color"] = v.color.trim();
    if (typeof v.size === "string" && v.size.trim()) axes["Size"] = v.size.trim();
    Object.assign(axes, readAdditionalProperties(v));
    if (Object.keys(axes).length === 0) continue; // 축을 하나도 못 찾으면 이 variant는 옵션 조합에 못 쓴다 — 건너뛴다(지어내지 않는다).

    const offers = Array.isArray(v.offers) ? v.offers[0] : v.offers;
    const offerCurrency = offers?.priceCurrency ?? offers?.priceSpecification?.priceCurrency;
    const priceResolution = offers
      ? resolvePriceField(offers.price ?? offers.priceSpecification?.price, typeof offerCurrency === "string" ? offerCurrency : undefined)
      : null;
    const availabilityRaw = typeof offers?.availability === "string" ? offers.availability : undefined;
    // "https://schema.org/InStock" → "InStock" (원문 마지막 세그먼트만, 지어내지 않는다).
    const availability = availabilityRaw ? availabilityRaw.split("/").pop() : undefined;

    rawVariants.push({
      axes,
      sku: typeof v.sku === "string" ? v.sku : undefined,
      price: priceResolution?.validity === "VALID" ? { amount: priceResolution.amount as number, currency: priceResolution.currency as string } : undefined,
      availability,
    });
  }
  if (rawVariants.length === 0) return null;

  // 축 이름별로 실제 등장한 값만 순서대로 모은다(중복 제거) — 등장하지 않은
  // 조합을 채워넣지 않는다.
  const axisNames: string[] = [];
  const axisValues = new Map<string, string[]>();
  for (const rv of rawVariants) {
    for (const [axisName, value] of Object.entries(rv.axes)) {
      if (!axisValues.has(axisName)) {
        axisValues.set(axisName, []);
        axisNames.push(axisName);
      }
      const values = axisValues.get(axisName)!;
      if (!values.includes(value)) values.push(value);
    }
  }
  const optionGroups: CanonicalProductOptionGroup[] = axisNames.map((name) => ({
    name,
    values: axisValues.get(name)!,
  }));

  /* ══ 🔴 P5.5-B B-3(CPO 승인 ㉯, 2026-10-08) ═══════════════════════════════
     **1 축 × 1 값은 「고를 수 있는 옵션」이 아니다.**

     실측: Smallable 116건 중 21건이 여기서 `Color=["Pink"]` + variant 1개로
     저장됐다. 고를 것이 없는데 화면에는 «옵션이 있는 것처럼» 보였고, 그 가짜
     신호가 롯데ON 고시정보까지 내려갈 수 있었다. 사이즈 축은 116건 중 0건이다.

     🔴 새 기준이 아니다 — Shopify 경로가 쓰던 그 판정을 «같은 함수로» 쓴다.
        1×N · N×1 · N×M 은 전부 그대로 통과한다(완화도 강화도 아니다).
     🔴 「옵션 없음」을 null 로 내는 것은 이 함수의 기존 계약이다(호출부가
        그때 다른 경로로 간다) — 새 상태를 만들지 않는다.
  ═══════════════════════════════════════════════════════════════════════════ */
  if (!hasRealOptionAxes(optionGroups)) return null;

  const variants: CanonicalProductVariant[] = rawVariants.map((rv, i) => ({
    id: `variant-${i}`,
    optionValues: rv.axes,
    sku: rv.sku,
    price: rv.price,
    // Sprint A-4(CPO 지시: "값이 있으면 어떤 의미인지 명시한다") — 여기서
    // 읽는 offers.price는 schema.org 표준상 항상 그 variant의 절대 판매가다
    // (기본가 대비 차액을 표현하는 필드가 아니다). computeVariantFinalPriceKrw의
    // `mode ?? "ABSOLUTE"` 기본값에 암묵적으로 기대지 않고 이 추출 지점에서
    // 직접 명시한다.
    priceMode: rv.price ? "ABSOLUTE" : undefined,
    stockQuantity: rv.availability === "InStock" ? undefined : rv.availability === "OutOfStock" ? 0 : undefined,
    skuSource: rv.sku ? "ORIGINAL" : undefined,
    priceSource: rv.price ? "ORIGINAL" : undefined,
  }));

  return { optionGroups, variants };
}

function findProductNode(node: unknown): Record<string, any> | null {
  if (!node || typeof node !== "object") return null;
  const obj = node as Record<string, any>;
  if (Array.isArray(obj["@graph"])) {
    for (const child of obj["@graph"]) {
      const found = findProductNode(child);
      if (found) return found;
    }
    return null;
  }
  const type = obj["@type"];
  const isProduct = type === "Product" || (Array.isArray(type) && type.includes("Product"));
  if (isProduct) return obj;
  // N-3.54 STEP1(CPO 지시, 실측: Smallable) — 다색상/다변형 상품은 최상위
  // JSON-LD 노드가 schema.org 표준 패턴대로 ProductGroup이고, 실제 가격은
  // 그 노드 자체가 아니라 hasVariant[] 안의 개별 Product(각자 offers를
  // 가짐)에 있다. 지금까지 이 함수가 ProductGroup을 전혀 인식하지 못해
  // extractFromJsonLd()가 페이지 전체에서 null을 반환했다 — "가격이
  // 0.00"이 아니라 "JSON-LD를 아예 못 읽었다"가 진짜 원인이었다. offers가
  // 있는(=실제 가격 정보가 있는) variant를 우선하고, 없으면 이름/설명이라도
  // 쓸 수 있게 첫 Product 후보로 폴백한다.
  const isProductGroup = type === "ProductGroup" || (Array.isArray(type) && type.includes("ProductGroup"));
  if (isProductGroup && Array.isArray(obj.hasVariant)) {
    let fallback: Record<string, any> | null = null;
    for (const variant of obj.hasVariant) {
      const found = findProductNode(variant);
      if (!found) continue;
      if (found.offers) return found;
      if (!fallback) fallback = found;
    }
    if (fallback) return fallback;
  }
  return null;
}

/** schema.org BreadcrumbList — itemListElement를 position 순으로 정렬해서
 * 이름만 뽑는다("item": {"name": ...}} 형태와 바로 "name" 형태 둘 다 흔하다). */
function findBreadcrumbPath(node: unknown): string[] | null {
  if (!node || typeof node !== "object") return null;
  const obj = node as Record<string, any>;
  if (Array.isArray(obj["@graph"])) {
    for (const child of obj["@graph"]) {
      const found = findBreadcrumbPath(child);
      if (found) return found;
    }
    return null;
  }
  const type = obj["@type"];
  const isBreadcrumb = type === "BreadcrumbList" || (Array.isArray(type) && type.includes("BreadcrumbList"));
  if (!isBreadcrumb || !Array.isArray(obj.itemListElement)) return null;
  const items = [...obj.itemListElement]
    .sort((a: any, b: any) => (a?.position ?? 0) - (b?.position ?? 0))
    .map((item: any) => {
      const name = item?.name ?? item?.item?.name;
      return typeof name === "string" ? name.trim() : undefined;
    })
    .filter((name): name is string => !!name);
  return items.length > 0 ? items : null;
}

/** OpenGraph 메타 태그 — JSON-LD가 없거나 일부 필드가 비어 있을 때 보강용으로 쓴다.
 * shopify.site-strategy.ts가 통화(currency) 보강용으로 재사용하므로 export한다. */
export function extractFromOpenGraph(html: string): Partial<ExtractedProductData> {
  const get = (property: string): string | undefined => {
    const re = new RegExp(
      `<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`,
      "i",
    );
    return re.exec(html)?.[1];
  };
  const title = get("og:title");
  const description = get("og:description");
  const priceAmount = get("product:price:amount") ?? get("og:price:amount");
  const priceCurrency = get("product:price:currency") ?? get("og:price:currency");
  const brand = get("product:brand") ?? get("og:brand");

  const priceResolution = resolvePriceField(priceAmount, priceCurrency);

  return {
    title,
    description,
    brand,
    price: priceResolution.validity === "VALID" ? { amount: priceResolution.amount as number, currency: priceResolution.currency as string } : undefined,
    priceValidity: priceAmount != null ? priceResolution.validity : undefined,
    priceRawText: priceResolution.rawText,
  };
}

/**
 * schema.org Microdata(itemprop 속성) — JSON-LD가 없는 사이트에서 흔히 이 방식으로
 * 구조화 데이터를 노출한다(PrestaShop 계열이 대표적: LillaMode/LojaDada 등 이미
 * 검증된 사이트도 실제로 이 형식을 쓴다 — JSON-LD가 아예 없고 OpenGraph에도 가격이
 * 없어서, 개선 전에는 price가 항상 0으로 빠졌다). price/priceCurrency는 반드시
 * itemprop="offers" 범위 안에서 우선 찾는다 — 그래야 같은 페이지의 관련상품 가격과
 * 섞이지 않는다.
 */
async function extractFromMicrodata(page: Page): Promise<Partial<ExtractedProductData>> {
  const raw = await page.evaluate(() => {
    const text = (el: Element | null | undefined) => el?.textContent?.trim() || undefined;
    const attr = (el: Element | null | undefined, name: string) =>
      el?.getAttribute(name)?.trim() || undefined;

    const offerScope = document.querySelector('[itemprop="offers"]');
    const priceEl =
      offerScope?.querySelector('[itemprop="price"]') ?? document.querySelector('[itemprop="price"]');
    const currencyEl =
      offerScope?.querySelector('[itemprop="priceCurrency"]') ??
      document.querySelector('[itemprop="priceCurrency"]');
    const nameEl = document.querySelector('[itemprop="name"]');
    const brandEl = document.querySelector('[itemprop="brand"]');
    const skuEl = document.querySelector('[itemprop="sku"]');
    /* REWORK-13A ① — schema.org Microdata 의 제조사. Organization 을 중첩한
       사이트는 그 안의 itemprop="name" 이 회사명이라 그것을 먼저 본다. */
    const manufacturerEl = document.querySelector('[itemprop="manufacturer"]');
    const manufacturerNameEl = manufacturerEl?.querySelector('[itemprop="name"]');
    /* ══ P2-2 ② (CPO 지시, 2026-10-04 — 실측에서 역산) ═════════════════════════
       🔴 이 함수는 name·brand·sku·price·manufacturer 를 읽으면서 **description 만
       읽지 않았다.** 그래서 구조화 데이터가 «아예 없는» 사이트에서 상세설명이
       항상 비었다.

       실측(tennis-warehouse, Magro Long Sleeve):
         JSON-LD 블록 0개 · og:* meta 0개 → 그 두 경로는 줄 것이 없다
         그런데 본문은 schema.org microdata 로 있다:
           <div class="fixed-width" itemprop="description">
             <span id="product_chars"><h2>Overview</h2> …
               <p>This Sergio Tacchini Men's Magro Long Sleeve has sporty style…</p>
               <ul><li><b>Content: </b>96% Polyester, 4% Elastane</li>…
       즉 **공통 extractor 로 처리된다** — 사이트 전용 전략이 필요하지 않다.

       🔴 selector 를 추측하지 않는다. 같은 함수가 이미 쓰는 microdata 규약
       (`[itemprop="…"]` 첫 요소)을 그대로 따른다 — `class="product-description"`
       같은 사이트 전용 class 를 여기 적지 «않는다».

       🔴 「상세설명이 비었다」를 AI 생성으로 덮지 않는다. 원본에 있으면 원본을
       가져오고, 없으면 없는 채로 둔다(그때 비로소 자동 작성이 답할 차례다). */
    const descEl = document.querySelector('[itemprop="description"]');
    /* innerText 를 쓴다 — textContent 는 <li>·<p> 경계가 붙어 한 덩어리가 된다
       (「Crewneck」「Pique construction」이 「CrewneckPique construction」이 됐다).
       사람이 읽을 글이므로 줄바꿈이 의미다. */
    const descriptionRaw = (descEl as HTMLElement | null)?.innerText?.trim() || undefined;

    return {
      title: text(nameEl),
      brand: attr(brandEl, "content") || text(brandEl),
      priceRaw: attr(priceEl, "content") || text(priceEl),
      currency: attr(currencyEl, "content") || text(currencyEl),
      sku: attr(skuEl, "content") || text(skuEl),
      description: attr(descEl, "content") || descriptionRaw,
      manufacturer:
        attr(manufacturerEl, "content") || text(manufacturerNameEl) || text(manufacturerEl),
    };
  });

  const priceResolution = raw.priceRaw
    ? resolvePriceField(raw.priceRaw, raw.currency)
    : ({ validity: "MISSING" as const, amount: null, currency: null });

  return {
    title: raw.title,
    brand: raw.brand,
    sku: raw.sku,
    /* P2-2 ② — microdata 가 description 을 들고 있으면 그대로 올린다. `pick()` 이
       json-ld → microdata → open-graph → dom 순으로 고르므로, JSON-LD 가 있는
       기존 사이트(아동의류 포함)에서는 **이 값이 선택되지 않는다** — 회귀 없음. */
    description: raw.description,
    manufacturer: raw.manufacturer,
    price: priceResolution.validity === "VALID" ? { amount: priceResolution.amount as number, currency: priceResolution.currency as string } : undefined,
    priceValidity: raw.priceRaw ? priceResolution.validity : undefined,
    priceRawText: priceResolution.rawText,
  };
}

/** <title>/<h1> 같은 아주 기본적인 DOM 요소 — 구조화 데이터가 전혀 없는 사이트를 위한
 * 최후의 보루. 신뢰도가 가장 낮으므로(Confidence 계산에서 낮게 잡는다) 다른 소스가
 * 있으면 절대 우선순위를 뺏지 않는다. */
async function extractFromDom(page: Page): Promise<Partial<ExtractedProductData>> {
  return page.evaluate(() => {
    const h1 = document.querySelector("h1")?.textContent?.trim();
    const title = h1 || document.title.trim();
    return { title: title || undefined };
  });
}

/** Sprint A-9(작업3 — CEO 실측: "Size 2-3 Years/3-5 Years/5-7 Years가 실제
 * 상세페이지에 있는데 옵션이 비어있다") — 이 파일 상단 주석에 "DOM 드롭다운만
 * 있는 사이트는 이번 범위에서 다루지 않는다"고 명시돼 있었는데, 실제로는
 * Shopify(shopify-product-json.ts)가 아닌 사이트는 옵션 추출 경로 자체가
 * 없었다(구조화 데이터에 옵션값 목록이 있는 경우가 거의 없어서). `<select>`
 * 드롭다운은 대부분의 비-Shopify 쇼핑몰(WooCommerce/Cafe24/PrestaShop 등)이
 * 실제로 쓰는 표준 HTML 폼 컨트롤이라, 여기서부터 좁게 시작한다 — "사이즈"류
 * 키워드로 이름이 명확한 select만 채택해서, 언어선택/정렬옵션 같은 무관한
 * select를 옵션으로 잘못 채우는 오탐을 막는다. */
async function extractOptionsFromDom(page: Page): Promise<CanonicalProductOptionGroup[]> {
  return page.evaluate(() => {
    // SmartStore 플로우 개선 STEP3(CPO 지시 — "Color 옵션도 원인 조사에 포함")
    // 실측 확인: 이 함수는 "사이즈"류 키워드만 인식했고 색상 select는 전혀
    // 잡히지 않았다(COLOR_KEYWORD_PATTERN 자체가 없었다) — Color 단일 축
    // 상품에서 옵션이 통째로 비어있던 근본 원인 중 하나다.
    const AXIS_PATTERNS: { name: string; pattern: RegExp }[] = [
      { name: "사이즈", pattern: /size|사이즈|taille|größe|grösse|misura|maat|talla|tamanho/i },
      { name: "색상", pattern: /colou?r|색상|couleur|farbe|colore|kleur|色/i },
    ];
    const PLACEHOLDER_PATTERN = /^(select|choose|please|선택|고르|--|—|-)/i;
    // 실측(lojadada.com "8-9Y - Sold Out"): 재고 상태 표시가 select option 텍스트에
    // 그대로 붙어나오는 사이트가 있다 — 사이즈 값 자체("8-9Y")는 진짜 원문이니
    // 지어내는 게 아니라, 뒤에 붙은 재고 상태 문구만 걷어내는 정제(trim)다.
    const SOLD_OUT_SUFFIX_PATTERN = /\s*[-–(]\s*(sold\s*out|out\s*of\s*stock|품절|매진)\s*\)?\s*$/i;

    function labelFor(select: HTMLSelectElement): string {
      if (select.id) {
        const byFor = document.querySelector(`label[for="${CSS.escape(select.id)}"]`);
        if (byFor?.textContent?.trim()) return byFor.textContent.trim();
      }
      const wrappingLabel = select.closest("label");
      if (wrappingLabel?.textContent?.trim()) return wrappingLabel.textContent.trim();
      const prevLabel = select.previousElementSibling;
      if (prevLabel?.tagName === "LABEL" && prevLabel.textContent?.trim()) {
        return prevLabel.textContent.trim();
      }
      return [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ");
    }

    const groups: { name: string; values: string[] }[] = [];
    document.querySelectorAll("select").forEach((select) => {
      const label = labelFor(select);
      const axis = AXIS_PATTERNS.find((a) => a.pattern.test(label));
      if (!axis) return;
      if (groups.some((g) => g.name === axis.name)) return; // 같은 축을 두 번 채택하지 않는다(중복 select 방지).
      const values = Array.from(select.querySelectorAll("option"))
        .map((opt) => (opt.textContent?.trim() ?? "").replace(SOLD_OUT_SUFFIX_PATTERN, "").trim())
        .filter((v) => v.length > 0 && !PLACEHOLDER_PATTERN.test(v));
      // 값이 하나도 안 남거나 딱 1개뿐이면(선택지가 아니라 사실상 고정값) 굳이
      // "옵션"으로 만들 필요가 없다 — 진짜 여러 값 중 고르는 select만 채택한다.
      if (values.length < 2) return;
      groups.push({ name: axis.name, values });
    });
    return groups;
  });
}

/** Sprint A-10(작업3 — CEO 실측: "본문에 2-3 Years/3-5 Years/5-7 Years, Dress
 * length 53cm/56cm 전부 있는데 옵션이 비어있다") — A-9의 extractOptionsFromDom은
 * `<select>` 드롭다운만 본다. 이 값들이 select가 아니라 상세설명 본문에 그냥
 * 텍스트로 나열된 사이트도 있어서, select 스캔이 아무것도 못 찾았을 때만
 * (폴백 — DOM select가 더 구조화된 신호라 항상 우선) 상세 영역 텍스트에서 같은
 * 패턴을 정규식으로 찾는다. 없는 값을 추론하지 않는다 — 실제 본문 문자열만
 * 그대로 추출하고, 애매하면(패턴이 1개만 매칭되면) 채택하지 않는다. */
async function extractOptionsFromDescriptionText(page: Page): Promise<CanonicalProductOptionGroup[]> {
  return page.evaluate(() => {
    const DETAIL_SELECTOR =
      '[class*="description" i], [class*="detail" i], [id*="description" i], [id*="detail" i], [class*="product-info" i], [class*="product-details" i]';
    const seenText = new Set<string>();
    const chunks: string[] = [];
    document.querySelectorAll(DETAIL_SELECTOR).forEach((el) => {
      const t = (el as HTMLElement).innerText?.trim();
      if (t && !seenText.has(t)) {
        seenText.add(t);
        chunks.push(t);
      }
    });
    const text = chunks.join("\n");
    if (!text) return [];

    const groups: { name: string; values: string[] }[] = [];

    // "2-3 Years", "3-5 Years", "6-12 Months" 류 나이/사이즈 범위 나열.
    const AGE_RANGE_PATTERN = /\b\d{1,2}\s*[-–]\s*\d{1,2}\s*(?:years?|yrs?|months?|mo)\b/gi;
    const ageMatches = Array.from(new Set((text.match(AGE_RANGE_PATTERN) ?? []).map((m) => m.trim())));
    if (ageMatches.length >= 2) {
      groups.push({ name: "사이즈", values: ageMatches });
    }

    // "Dress length: 53cm/56cm", "Waist - 30cm, 32cm" 류 "라벨: 값(cm) 목록" —
    // 옵션값별 상세 스펙(CEO 지시: "옵션별 상세정보도 함께 매핑").
    const SPEC_LINE_PATTERN = /([A-Za-z][A-Za-z ]{2,24}?)\s*[:\-]\s*((?:\d+(?:\.\d+)?\s*cm\s*[/,]?\s*){2,})/gi;
    let specMatch: RegExpExecArray | null;
    while ((specMatch = SPEC_LINE_PATTERN.exec(text)) != null) {
      const label = specMatch[1].trim();
      const values = specMatch[2]
        .split(/[/,]/)
        .map((v) => v.trim())
        .filter((v) => /^\d+(\.\d+)?\s*cm$/.test(v));
      if (values.length >= 2 && !groups.some((g) => g.name.toLowerCase() === label.toLowerCase())) {
        groups.push({ name: label, values });
      }
    }

    return groups;
  });
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * P2-3 A (CPO 확정, 2026-10-04) — **schema.org `Offer` 단위 옵션/재고/SKU**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측 사고: 성인 테니스 의류(Magro Long Sleeve)의 사이즈가 `[]` 였다. 기존
 * `extractOptionsFromDom` 은 `<select>` «전용» 인데, 이 페이지의 `<select>` 는
 * 사이트 내비게이션 하나뿐이고 사이즈는 **행마다 하나의 Offer** 로 있다:
 *
 *   <tr itemprop="offers" itemscope itemtype="http://schema.org/Offer">
 *     <strong itemprop="itemOffered">… Magro Long Sleeve White S</strong>
 *     <strong>In Stock:</strong> <span>1</span>
 *     <meta itemprop="sku" content="STMMLSWH1">
 *     <meta itemprop="availability" content="InStock">
 *
 * 🔴 **기존 경로를 대체하지 않는다**(CPO A). `<select>` 추출이 먼저이고, 그것이
 * 0건일 때 이 경로가 답한다 — select 가 있는 사이트의 동작은 한 점도 바뀌지 않는다.
 *
 * 🔴 **사이트 전용 selector 를 쓰지 않는다.** 읽는 것은 전부 schema.org 규약
 * (`[itemprop="offers"]` · `itemOffered` · `sku` · `availability`)이고, 재고만
 * 규약에 없어서 **Offer 범위 «안» 의 텍스트 패턴**(`In Stock: 1`)으로 읽는다 —
 * `.js-ordering-available` 같은 사이트 class 를 박는 것보다 이식 가능하다.
 *
 * 🔴 **옵션값을 지어내지 않는다.** itemOffered 들의 «최장 공통 접두사» 를 지운
 * 나머지가 옵션값이다 — 데이터에서 파생된다. 접두사가 안 잡히면(한 행뿐이거나
 * 이름이 제각각) 아무것도 돌려주지 않는다.
 */
interface OfferRow {
  name: string;
  sku?: string;
  /** 🔵 COUPANG-GTIN-01 — schema.org Offer 의 gtin13/12/14/8/gtin. */
  gtin?: string;
  availability?: string;
  stock?: number;
}

/**
 * 🔵 COUPANG-GTIN-01 — GTIN 정규화. 숫자 8·12·13·14 자리이고 GS1 체크디지트가 맞을 때만 돌려준다.
 * 🔴 틀린 바코드를 채널에 보내느니 안 보낸다(쿠팡이 「유효하지 않습니다」로 거절한다).
 */
export function normalizeGtin(raw: string | undefined | null): string | null {
  const digits = (raw ?? "").replace(/\s+/g, "");
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits)) return null;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const d = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]) ? digits : null;
}

/** 의류 사이즈 토큰. 🔴 이 집합에 «전부» 맞을 때만 축 이름을 「사이즈」로 붙인다. */
const APPAREL_SIZE_TOKENS = new Set([
  "xxs", "xs", "s", "m", "l", "xl", "xxl", "xxxl",
  "2xl", "3xl", "4xl",
  "free", "onesize", "one size",
]);

/** 모든 값이 의류 사이즈 토큰인가. 하나라도 아니면 false — 억지로 사이즈로 분류하지 않는다. */
export function looksLikeApparelSizes(values: string[]): boolean {
  if (values.length === 0) return false;
  return values.every((v) => APPAREL_SIZE_TOKENS.has(v.trim().toLowerCase()));
}

/** 최장 공통 접두사 — 옵션값은 「이름에서 공통부를 뺀 나머지」다. */
export function longestCommonPrefix(values: string[]): string {
  if (values.length < 2) return "";
  let prefix = values[0];
  for (const v of values.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < v.length && prefix[i] === v[i]) i++;
    prefix = prefix.slice(0, i);
    if (!prefix) break;
  }
  return prefix;
}

/**
 * Offer 행들을 옵션 그룹 + variant 로 바꾼다.
 *
 * 🔴 순수 함수다 — 네트워크도 DOM 도 쓰지 않는다. 그래서 실제 응답에서 떠 온
 * 행으로 테스트할 수 있다.
 */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * P5.5-B ㉠(CPO 승인, 2026-10-08) — **왜 옵션이 0 이 됐는지 «기록» 한다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측: tennis-warehouse 18 snapshot 중 6건이 옵션 축 0 인데, 같은 상품
 * (STMMLS)이 축 «있는» snapshot 과 «없는» snapshot 을 둘 다 가진다. SKU·가격·
 * 재고는 살아 있었으므로 저장 경로 문제가 아니고, `offerRowsToOptions` 가
 * `null` 을 낸 것이다 — 그런데 **셋 중 어느 조건인지 남는 곳이 없어서** DB 로는
 * 증명할 수 없었다(snapshot 에 provenance 가 저장되지 않는다).
 *
 * 🔴 **무엇을 고르는지는 한 글자도 바꾸지 않는다.** 반환값도 그대로 `| null` 이다.
 *    더하는 것은 「왜 null 인가」 하나다.
 * 🔴 과거 snapshot 에 소급해 사유를 채우지 «않는다»(CPO 금지). 다음 수집부터
 *    증명 가능해지는 것이 이 작업의 전부다.
 */
export type OptionExtractionFailure =
  /**
   * 🔴 ㉠ 보강(CPO 승인, 2026-10-08) — **접근 거부를 「옵션 없음」으로 적지 않는다.**
   *
   * 실측: tennis-warehouse 를 Playwright 로 열었더니 **406 · 본문 171B** 였고,
   * microdata offer 가 0이라 `INSUFFICIENT_NAMED_OFFERS` 가 떴다. 그 값은
   * 「이 상품에 offer 가 2개 미만」과 «완전히 같아서» 다음 실패도 오진하게 된다.
   * 이 저장소는 다른 곳에서 바로 이 함정을 피한다(`resolveCandidate` 는
   * 네트워크 실패를 「상품 없음」으로 적지 않고 UNUSABLE 로 적는다).
   *
   * 🔴 판정 결과는 바뀌지 않는다 — 막힌 페이지는 어차피 옵션이 없다.
   *    바뀌는 것은 «무엇을 보고 그렇게 됐는지» 하나다.
   */
  | "SOURCE_ACCESS_BLOCKED"
  /** ① 이름 있는 offer 가 2개 미만 — 고를 축이 성립하지 않는다. */
  | "INSUFFICIENT_NAMED_OFFERS"
  /** ② 공통 접두사가 이름 전체를 먹었다 — 빈 옵션값은 채널이 거절한다. */
  | "EMPTY_OPTION_VALUE"
  /** ③ 옵션값이 중복이다 — 같은 값 둘을 조합으로 보낼 수 없다. */
  | "DUPLICATE_OPTION_VALUE";

/** 🔴 기록 전용. 기본은 로그 한 줄 — Vercel 런타임 로그에서 grep 할 수 있게
 *  접두사를 고정한다(이 저장소에서 런타임 로그는 실제로 읽을 수 있다). */
function reportOptionFailure(
  reason: OptionExtractionFailure,
  rows: OfferRow[],
  onFailure?: (reason: OptionExtractionFailure, rows: OfferRow[]) => void,
): null {
  if (onFailure) onFailure(reason, rows);
  else console.warn(`[option-extraction] null 사유=${reason} offers=${rows.length}`);
  return null;
}

export function offerRowsToOptions(
  rows: OfferRow[],
  /** 🔴 선택 인자다 — 기존 호출부는 한 곳도 고치지 않는다. */
  onFailure?: (reason: OptionExtractionFailure, rows: OfferRow[]) => void,
): {
  optionGroups: CanonicalProductOptionGroup[];
  variants: CanonicalProductVariant[];
} | null {
  const named = rows.filter((r) => r.name.trim().length > 0);
  if (named.length < 2) return reportOptionFailure("INSUFFICIENT_NAMED_OFFERS", rows, onFailure);

  const prefix = longestCommonPrefix(named.map((r) => r.name));
  const values = named.map((r) => r.name.slice(prefix.length).trim());
  /* 빈 값이 섞이면 공통 접두사가 이름 전체를 먹은 것이다 — 그때는 포기한다
     (빈 옵션값을 등록 payload 에 넣으면 채널이 거절한다). */
  if (values.some((v) => v.length === 0)) return reportOptionFailure("EMPTY_OPTION_VALUE", rows, onFailure);
  if (new Set(values).size !== values.length) return reportOptionFailure("DUPLICATE_OPTION_VALUE", rows, onFailure);

  /* 🔴 축 이름의 근거. 전부 사이즈 토큰이면 「사이즈」다 — 그러면
     resolveSizeFromOptions(/size|사이즈/i)가 치수 고시를 채운다. 아니면
     「옵션」으로 둔다: 틀린 이름을 붙이는 대신 치수 고시가 비는 쪽으로
     안전하게 실패한다(그 실패는 readiness 가 셀러에게 말한다). */
  const name = looksLikeApparelSizes(values) ? "사이즈" : "옵션";

  return {
    optionGroups: [{ name, values }],
    variants: named.map((row, i) => ({
      /* 🔴 id 는 지어내지 않는다 — Offer 가 준 SKU 가 가장 안정적인 식별자이고,
         없으면 옵션값 자체를 쓴다(값은 위에서 중복이 없음을 확인했다). */
      id: row.sku ?? values[i],
      optionValues: { [name]: values[i] },
      ...(row.sku ? { sku: row.sku } : {}),
      /* 🔵 COUPANG-GTIN-01 — 형식·체크디지트가 맞는 바코드만 싣는다. */
      ...(normalizeGtin(row.gtin) ? { gtin: normalizeGtin(row.gtin)! } : {}),
      /* 🔴 재고 0 은 「품절」이라는 정보다 — falsy 라고 지우지 않는다.
         못 읽었으면 «넣지 않는다»(수량을 지어내지 않는다). */
      ...(typeof row.stock === "number" && Number.isFinite(row.stock) ? { stockQuantity: row.stock } : {}),
    })),
  };
}

async function extractOffersFromMicrodata(page: Page): Promise<OfferRow[]> {
  return page.evaluate(() => {
    const scopes = Array.from(document.querySelectorAll('[itemprop="offers"][itemscope]'));
    const read = (scope: Element, prop: string) => {
      const el = scope.querySelector(`[itemprop="${prop}"]`);
      return el?.getAttribute("content")?.trim() || el?.textContent?.trim() || undefined;
    };
    return scopes.map((scope) => {
      /* 재고는 schema.org 규약에 없어서 Offer 범위 «안» 의 문구로 읽는다.
         범위 밖을 보면 다른 상품의 숫자를 집어온다. */
      const text = (scope as HTMLElement).innerText ?? scope.textContent ?? "";
      const stockMatch = /(?:in\s*stock|available|재고)\s*:?\s*(\d{1,5})\b/i.exec(text);
      return {
        name: read(scope, "itemOffered") ?? "",
        sku: read(scope, "sku"),
        gtin:
          read(scope, "gtin13") ??
          read(scope, "gtin12") ??
          read(scope, "gtin14") ??
          read(scope, "gtin8") ??
          read(scope, "gtin"),
        availability: read(scope, "availability"),
        stock: stockMatch ? Number.parseInt(stockMatch[1], 10) : undefined,
      };
    });
  });
}

/** JSON-LD → Microdata → OpenGraph → DOM 순으로 시도하고, 필드 단위로 부족한 부분을
 * 다음 소스로 보강한다(예: JSON-LD에 title은 있는데 price가 없으면 Microdata의
 * price로 채운다). Microdata를 OpenGraph보다 앞에 두는 이유: 둘 다 "구조화 데이터"로
 * 신뢰도가 비슷하지만, 실제로 많은 사이트가 og:price를 아예 안 넣는 반면 상품
 * 페이지의 itemprop="offers"는 결제 흐름에 실제로 쓰이는 값이라 더 정확하다. */
/** 🔴 「정상 상품 HTML 을 받았는가」. 2xx 만 성공으로 본다 — 3xx 는 추적이
 *  끝난 뒤 최종 상태여야 하고, 4xx/5xx 는 본문이 상품이 아니다. */
export function isSuccessfulHttpStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

export async function extractProductData(
  html: string,
  page: Page,
  /** 🔴 선택 인자다 — 기존 호출부를 한 곳도 고치지 않는다. 주면 사유가 정확해진다. */
  options?: { httpStatus?: number },
): Promise<{
  data: ExtractedProductData;
  sources: Record<string, ProductDataSource>;
}> {
  const jsonLd = extractFromJsonLd(html);
  const microdata = await extractFromMicrodata(page);
  const og = extractFromOpenGraph(html);
  const dom = await extractFromDom(page);
  // SmartStore 플로우 개선 STEP3 — ProductGroup/hasVariant가 있으면 조합별
  // 실제 색상/사이즈/가격/SKU까지 나온다(DOM select 스캔보다 훨씬 정확한
  // 소스라 있으면 최우선). 없으면 기존 DOM select → 본문 텍스트 순으로
  // 폴백한다(회귀 없음, 우선순위만 추가).
  const productGroupOptions = extractProductGroupOptions(html);
  const domOptionGroups = productGroupOptions ? [] : await extractOptionsFromDom(page);
  /* ══ P2-3 A — Offer microdata 경로 (CPO 확정) ═══════════════════════════════
     🔴 **기존 경로를 대체하지 않는다.** ProductGroup 도 없고 `<select>` 도 0건일
     때만 묻는다. 그래서 select 가 있는 사이트(아동의류 포함)의 동작은 한 점도
     바뀌지 않는다 — 우선순위만 «더한» 것이다.

     🔴 본문 텍스트 스캔(textOptionGroups)보다 «앞» 이다. Offer 는 상품이 실제로
     파는 단위이고 sku·재고·availability 가 함께 오는 구조화 데이터인데, 본문
     스캔은 문장에서 패턴을 긁는 가장 약한 신호다. 그리고 이 순서가 중요한
     실제 이유가 있다 — 이 페이지의 본문에는 「Small / True to Size / Large」
     라는 **핏 척도** 가 있어서, 본문 스캔이 먼저 답하면 그것이 사이즈로
     들어갈 길이 생긴다(아래 회귀 테스트가 그 길을 막는다). */
  const offerOptions =
    !productGroupOptions && domOptionGroups.length === 0
      ? offerRowsToOptions(
          await extractOffersFromMicrodata(page),
          /* 🔴 ㉠ — 사유만 바꿔 적는다. 반환값·분기는 그대로다(막힌 페이지는
             어차피 옵션이 없으므로 결과가 달라질 수 없다). 상태를 모르면
             (= httpStatus 미전달) 기존 사유를 그대로 쓴다 — 지어내지 않는다. */
          (reason, rows) => {
            const blocked = options?.httpStatus != null && !isSuccessfulHttpStatus(options.httpStatus);
            const finalReason: OptionExtractionFailure = blocked ? "SOURCE_ACCESS_BLOCKED" : reason;
            console.warn(
              `[option-extraction] null 사유=${finalReason} offers=${rows.length}` +
                (options?.httpStatus != null ? ` status=${options.httpStatus}` : ""),
            );
          },
        )
      : null;
  const textOptionGroups =
    domOptionGroups.length === 0 && !productGroupOptions && !offerOptions
      ? await extractOptionsFromDescriptionText(page)
      : [];
  /* ══ 🔴 P5.5-B(CPO 승인, 2026-10-08) — **마지막 칸 뒤의 fallback** ════════
     Smallable 은 어떤 site-strategy 에도 걸리지 않고(실측: shopify 0 ·
     prestashop 0 · tennis-warehouse 0) 위 네 경로가 전부 빈다 —
     JSON-LD hasVariant 없음 · itemprop="offers" 0 · <select> 아님 ·
     본문 텍스트도 아님. 그런데 사이즈는 «화면에 있다»(실측 4상품).

     🔴 기존 우선순위를 «건드리지 않는다». 네 경로 중 하나라도 답하면 이 줄은
        돌지 않는다 — 다른 사이트의 결과가 바뀔 수 없는 위치다.
     🔴 안전장치는 extractSmallableSizeOptions 안에 있다: listbox 가 정확히
        1개이고 `aria-labelledby*=productSize` 일 때만 만든다(기프트카드 금액
        listbox 는 그래서 배제된다). 값이 2개 미만이거나 중복이면 만들지 않는다. */
  const smallableOptions =
    !productGroupOptions && domOptionGroups.length === 0 && !offerOptions && textOptionGroups.length === 0
      ? await extractSmallableSizeOptions(page)
      : null;
  /* 🔵 WISA-CHIP-OPTIONS-01 — 그 «다음» 칸. 위 다섯 경로가 전부 비었을 때만 묻는다(우선순위 불변). */
  const wisaChipOptions =
    !productGroupOptions && domOptionGroups.length === 0 && !offerOptions && textOptionGroups.length === 0 && !smallableOptions
      ? await extractWisaChipOptions(page)
      : null;
  const resolvedOptionGroups =
    productGroupOptions?.optionGroups ??
    (domOptionGroups.length > 0
      ? domOptionGroups
      : (offerOptions?.optionGroups ?? (textOptionGroups.length > 0 ? textOptionGroups : (smallableOptions?.optionGroups ?? wisaChipOptions?.optionGroups ?? []))));

  const sources: Record<string, ProductDataSource> = {};
  const pick = <K extends keyof ExtractedProductData>(
    field: K,
  ): ExtractedProductData[K] | undefined => {
    if (jsonLd?.[field] != null) {
      sources[field as string] = "json-ld";
      return jsonLd[field];
    }
    if (microdata[field] != null) {
      sources[field as string] = "microdata";
      return microdata[field] as ExtractedProductData[K];
    }
    if (og[field] != null) {
      sources[field as string] = "open-graph";
      return og[field] as ExtractedProductData[K];
    }
    if (dom[field] != null) {
      sources[field as string] = "dom";
      return dom[field] as ExtractedProductData[K];
    }
    return undefined;
  };

  // N-3.54(CPO 지시) — price는 일반 pick()과 다른 규칙이 필요하다: 소스가
  // "값 없음"(undefined)이 아니라 "값은 찾았는데 파싱 실패"(priceValidity:
  // INVALID)일 수도 있기 때문이다. json-ld → microdata → open-graph 순으로
  // VALID를 우선 채택하고, VALID가 하나도 없으면 원문이라도 있는 첫 INVALID를
  // 채택해(UI에 원문을 보여주기 위해) MISSING과 구분한다.
  const priceCandidates: Array<{
    source: ProductDataSource;
    price?: { amount: number; currency: string };
    priceValidity?: PriceValidity;
    priceRawText?: string;
  }> = [
    { source: "json-ld", price: jsonLd?.price, priceValidity: jsonLd?.priceValidity, priceRawText: jsonLd?.priceRawText },
    { source: "microdata", price: microdata.price, priceValidity: microdata.priceValidity, priceRawText: microdata.priceRawText },
    { source: "open-graph", price: og.price, priceValidity: og.priceValidity, priceRawText: og.priceRawText },
  ];
  /**
   * 🔴 P0 ORIGIN-PRICE-CURRENCY(CPO 2026-12-20) — 페이지가 밝힌 방문자 표시 통화(`Shopify.currency.active`)와
   *    가격 라벨이 다르면 그 금액의 통화는 «확인되지 않았다». 그 후보를 쓰지 않는다(값을 고쳐 쓰지도 않는다).
   *    실측: louisemisha JSON-LD 가 일본 출구에서 37200(JPY 금액)에 `EUR` 라벨 → 추천 판매가 ₩68,680,000.
   *    🔴 표시 통화를 모르는 페이지(Shopify 아님)는 기존 동작 그대로다.
   */
  const presentmentCurrency = extractShopifyActiveCurrency(html);
  const conflicted = priceCandidates.filter(
    (c) => c.price != null && priceCurrencyConflictsWithPresentment(c.price.currency, presentmentCurrency),
  );
  if (conflicted.length > 0) {
    console.warn(
      `[product-data-extractor] 가격 통화 미확정 — 표시 통화 ${presentmentCurrency} ≠ 라벨 ${conflicted
        .map((c) => `${c.source}:${c.price!.amount} ${c.price!.currency}`)
        .join(", ")} · 그 가격을 쓰지 않는다`,
    );
  }
  const validPriceCandidate = priceCandidates.find(
    (c) => c.price != null && !priceCurrencyConflictsWithPresentment(c.price.currency, presentmentCurrency),
  );
  const invalidPriceCandidate = priceCandidates.find((c) => c.priceValidity === "INVALID");
  if (validPriceCandidate) sources.price = validPriceCandidate.source;
  else if (invalidPriceCandidate) sources.price = invalidPriceCandidate.source;

  const data: ExtractedProductData = {
    title: pick("title"),
    brand: pick("brand"),
    /**
     * 🔴 WU-134 — 사이트가 밝힌 이름. **추가 HTTP 0**(이미 받은 `html` 을 읽는다) ·
     *    **브랜드 결정 0**(호출부가 정한다 · 위 타입 주석).
     */
    siteBrandName: extractSiteBrandName(html)?.value,
    /** 🔵 ORIGIN-MODEL-CODE-01 — 이미 받은 `html` 을 읽는다(추가 HTTP 0). 2개 미만이면 싣지 않는다. */
    variantSkuEntries: ((v) => (v.length >= 2 ? v : undefined))(extractShopifyMetaVariants(html)),
    price: validPriceCandidate?.price,
    priceValidity: validPriceCandidate ? "VALID" : invalidPriceCandidate ? "INVALID" : "MISSING",
    priceRawText: validPriceCandidate ? undefined : invalidPriceCandidate?.priceRawText,
    sku: pick("sku"),
    description: pick("description"),
    material: pick("material"),
    /* REWORK-13A ① — json-ld → microdata → dom 순으로 «원본이 제조사라고 적어
       둔 값»만 고른다. 어디서도 안 적어 뒀으면 undefined로 남고, 그때 비로소
       ②(설명문 문구)가 답할 차례가 된다(canonical-product.ts). */
    manufacturer: pick("manufacturer"),
    options: jsonLd?.options ?? [],
    // Sprint A-9(작업3) — Shopify가 아닌 사이트는 이 DOM select 스캔이 우선
    // 옵션 소스다. jsonLd?.optionGroups는 이 함수 안에서 절대 채워지지 않으므로
    // (extractFromJsonLd가 options:[]만 세팅) domOptionGroups를 우선 쓴다.
    // Sprint A-10(작업3) — select가 없으면 상세설명 본문 텍스트 스캔(textOptionGroups)으로
    // 폴백한다.
    /* 🔴 P5.6 Phase 1 — 아래 variants 와 «함께» 한 문을 지난다(두 칸이 서로를
       참조하므로 따로 거르면 축에 없는 값을 가리키는 조합이 남는다). */
    ...normalizeOptionModel(resolvedOptionGroups, productGroupOptions?.variants ?? offerOptions?.variants ?? smallableOptions?.variants ?? wisaChipOptions?.variants ?? []),
    // SmartStore 플로우 개선 STEP3 — DOM select 스캔은 이름/값만 알 뿐 조합별
    // 가격/SKU는 절대 모른다(그런 정보가 select 옵션 텍스트에 없다) — variants는
    // ProductGroup/hasVariant처럼 실제 조합별 데이터가 있을 때만 채운다. 없으면
    // 빈 배열로 둔다(CanonicalProductVariant 주석의 "옵션은 있는데 조합 정보를
    // 못 가져옴" 상태 — 임의로 만들어내지 않는다).
    /* P2-3 A — Offer 행은 조합별 sku·재고를 «실제로» 들고 있다. 그래서 variants 를
       채운다(select 스캔은 여전히 못 채운다 — 그 사실은 바뀌지 않았다).
       🔴 「4+」처럼 모호한 값과는 다른 경로다: 여기 들어오는 수량은 Offer 가
       숫자로 적어 둔 값이고, 못 읽은 행은 stockQuantity 를 «넣지 않는다». */

    breadcrumbPath: jsonLd?.breadcrumbPath,
    jsonLdCategory: jsonLd?.jsonLdCategory,
  };
  if (resolvedOptionGroups.length > 0) {
    sources.optionGroups = productGroupOptions ? "json-ld" : offerOptions ? "microdata" : "dom";
  }

  return { data, sources };
}
