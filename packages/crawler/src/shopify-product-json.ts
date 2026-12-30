import type { CanonicalProductOptionGroup, CanonicalProductVariant } from "@commerce/shared";
import type { ExtractedProductData, SelectedVariantResolution } from "./product-data-extractor";
import { fetchWithDomainRateLimit } from "./rate-limit/domain-rate-limiter";
import { memoizeInOutboundBudget } from "./rate-limit/outbound-budget";
import type { ImageCandidate } from "./strategies/types";
import { hasRealOptionAxes } from "./utils/real-option-axes";

const FETCH_TIMEOUT_MS = 10000;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** 상품 URL(/products/{handle} 또는 /ko/products/{handle} 등 로케일 프리픽스 포함)에서
 * handle을 뽑는다. Shopify의 공개 상품 JSON/JS 엔드포인트는 항상 이 handle 하나로만
 * 접근할 수 있어서, 이 정규식이 URL 기반 Shopify 판별의 유일한 근거가 된다. */
export function extractShopifyHandle(url: string): string | null {
  const match = /\/products\/([a-z0-9-]+)/i.exec(new URL(url).pathname);
  return match ? match[1] : null;
}

/**
 * P0-A.29-E ㉮(CEO 지시, 2026-09-20) — 상품 URL 이 «어느 옵션» 을 가리키는가.
 *
 * Shopify 상품 페이지에서 사이즈를 고르면 주소창이 `?variant=40096037535807` 로
 * 바뀐다. 지금까지 이 저장소는 URL 에서 handle 과 origin 만 뽑았고(둘 다
 * pathname 만 읽는다) 쿼리는 통째로 버렸다. 그래서 「UK 11 을 골라서 준 URL」이
 * 「가장 싼 UK 4」의 가격으로 바뀌어 있었다.
 *
 * 🔴 숫자만 받는다. Shopify variant id 는 항상 숫자이고, 그 밖의 값을 받아주면
 *    「지정했는데 못 찾았다」와 「애초에 지정이 없었다」가 섞인다 — 앞은 가격을
 *    내놓으면 안 되는 상태이고 뒤는 예전 동작을 그대로 써야 하는 상태다.
 */
export function extractShopifySelectedVariantId(url: string): string | null {
  try {
    const raw = new URL(url).searchParams.get("variant");
    return raw && /^\d+$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

function toAbsoluteUrl(src: string): string {
  return src.startsWith("//") ? `https:${src}` : src;
}

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

interface ShopifyJsonImage {
  id?: number;
  src: string;
  width?: number;
  height?: number;
  /** 이 이미지가 연결된 variant id 목록 — 매장이 옵션별(주로 색상) 대표컷을
   * 지정해뒀을 때만 값이 있다. */
  variant_ids?: number[];
}
interface ShopifyJsonVariant {
  id?: number;
  title?: string;
  price?: string;
  price_currency?: string;
  /** N-4.18-Q2 P0-1(대표님 지시, 2026-08-26) — 실측 확인(2026-08-26, curl로
   * `/products/{handle}.json` 직접 조회): 할인 없는 상품은 빈 문자열("")
   * — null/undefined가 아니다 —, 실제 할인 상품(60s Headband by Ketiketa,
   * junioredition.com)은 할인 전 정가 문자열("29600", 현재가는
   * "8900")이 그대로 들어있다. */
  compare_at_price?: string;
  compare_at_price_currency?: string;
  sku?: string;
  option1?: string | null;
  option2?: string | null;
  option3?: string | null;
  inventory_quantity?: number;
  /** inventory_management가 없으면(null) 매장이 재고 추적을 안 한다는 뜻이라
   * inventory_quantity 숫자를 신뢰할 수 없다 — 이 경우 stockQuantity를 채우지
   * 않는다("모른다"를 "0이다"로 취급하지 않는다). */
  inventory_management?: string | null;
  /** N-4.18-Q2 P0-3 — 실측 확인(2026-08-26): `/products/{handle}.json`
   * (이 파일이 실제로 호출하는 엔드포인트)에는 `available` 불리언이 없다
   * (컬렉션 목록 `/collections/{handle}/products.json`에만 있음 — 다른
   * 엔드포인트, 혼동 금지). "재고 추적 안 함(inventory_management=null)이면
   * 항상 구매 가능", "inventory_policy=continue면 품절이어도 계속 판매",
   * 그 외엔 inventory_quantity>0"이라는 Shopify 공식 판매 가능 여부 공식을
   * 그대로 쓴다(추측이 아니라 위 inventory_management 주석과 동일 전제). */
  inventory_policy?: string | null;
  image_id?: number | null;
}

/**
 * N-4.18-Q2 P0-3 — Shopify 공식 "구매 가능" 판정 공식(위 inventory_policy 주석
 * 참고): 재고추적 안 함 또는 backorder 허용 또는 실재고>0.
 *
 * 🔴🔴 MI-STOCK-CODE-01 STEP 1(CPO 승인 2026-12-13) — **재고 칸이 없으면 `null`**.
 *    예전 식은 `inventory_quantity ?? 0` 이라 수량을 «주지 않는» 매장을 전부
 *    「품절」로 적었다. 실측: bobochoses.com 원본 관측 9~12월 **942/942 품절**
 *    (junioredition 603 · smallable 248 은 0). WU-136 이 후보 경로에서 같은 함정을
 *    이미 막아 두었고(`shopifyVariantAvailability`), 원본 경로만 남아 있었다.
 *
 *   true   판매 가능이 «확인됨»(재고추적 안 함 · backorder · 수량 > 0)
 *   false  품절이 «확인됨»(수량을 «주고» 0 이하)
 *   null   확인 불가(수량 칸이 없다) — 🔴 품절로도 판매중으로도 만들지 않는다
 *
 * 🔴 이 파일이 판정 owner 다 — 후보 경로(`product-url-facts.ts`)도 이것을 쓴다.
 */
export function shopifyVariantStockState(variant: {
  inventory_management?: string | null;
  inventory_policy?: string | null;
  inventory_quantity?: number;
  available?: boolean;
}): boolean | null {
  /**
   * 🔴 WEEK-CLOSE(CPO 2026-12-21) — **재고 관리 칸이 «없다» 는 이유만으로 판매중이라 하지 않는다.**
   *    전에는 `!inventory_management → true` 였다 — 칸이 «아예 없는» 응답(재고 정보 없음)과
   *    명시적 null(재고 추적 안 함)을 둘 다 판매중으로 읽었다. `.js` 판정(judgeVariantStock)은
   *    `available` 이 있을 때만 판매중으로 본다 ⟹ 두 owner 가 같은 의미를 내도록 맞춘다.
   *    판매중을 입증할 수 없으면 null(UNKNOWN) · `soldOut` 의 의미(true=품절 확인)는 불변.
   */
  if (variant.inventory_policy === "continue") return true;
  const tracked = typeof variant.inventory_management === "string" && variant.inventory_management !== "";
  if (tracked && typeof variant.inventory_quantity === "number" && Number.isFinite(variant.inventory_quantity)) {
    return variant.inventory_quantity > 0;
  }
  if (typeof variant.available === "boolean") {
    /** `.js` 와 같다 — 추적 안 함 + available:false 는 품절로 단정하지 않는다(UNTRACKED_UNAVAILABLE). */
    if (!variant.available && !tracked) return null;
    return variant.available;
  }
  return null;
}

/**
 * 상품 단위 판매여부 — 「구매 가능 variant 가 하나라도 있으면 판매중」(P-12A).
 *   variants 없음 → null · 하나라도 true → true · 확인 불가가 남아 있으면 null ·
 *   전부 «확인된» 품절 → false
 */
export function shopifyVariantsAvailability(
  variants: readonly Parameters<typeof shopifyVariantStockState>[0][] | undefined,
): boolean | null {
  if (!variants || variants.length === 0) return null;
  let sawUnknown = false;
  for (const v of variants) {
    const s = shopifyVariantStockState(v);
    if (s === true) return true;
    if (s === null) sawUnknown = true;
  }
  return sawUnknown ? null : false;
}

/** 지정 옵션의 재고 상태 → `SelectedVariantResolution.status`. */
function stockStatusOf(state: boolean | null): "RESOLVED" | "SOLD_OUT" | "STOCK_UNKNOWN" {
  if (state === true) return "RESOLVED";
  if (state === false) return "SOLD_OUT";
  return "STOCK_UNKNOWN";
}

/**
 * 가격 variant 선택용 — 예전 선택 결과와 같다.
 * 🔴 WEEK-CLOSE — 재고 «판정» 규칙이 보수적으로 바뀌어도 **가격용 변형 선택은 바꾸지 않는다**
 *    (가격 산정 경로 불변 · 재고 판정과 별개 축). 그래서 예전 술어를 그대로 둔다.
 */
function isVariantAvailable(variant: ShopifyJsonVariant): boolean {
  if (!variant.inventory_management) return true;
  if (variant.inventory_policy === "continue") return true;
  return typeof variant.inventory_quantity === "number" && Number.isFinite(variant.inventory_quantity)
    ? variant.inventory_quantity > 0
    : false;
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 MI-P0-05-A3 ①(CPO 승인, 2026-12-06) — **canonical 요청의 응답 통화가
 *        매장 기준 통화와 다르면 그 가격을 «쓰지 않는다».**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측 사고(louisemisha.com `girl-coat-dalila…`, 2026-11-10 · DB 전수 1/498):
 * canonical 요청(`localePrefix = ""`)에 **KRW 270,400** 이 돌아왔는데 아래 통화
 * 결정식이 그것을 `shopCurrency`(EUR)로 **덮어써서** `270400 EUR` 가 됐다.
 * 그 값이 `canonicalProduct.price` → `run-price-check` 폴백 → `ORIGIN_FX` 로
 * 들어가 원가가 **407,617,184원**(환율 1507.46)이 됐다. 같은 스냅샷의
 * `en-de` 관측은 **EUR 135** 였다 — 통화 라벨 하나가 원가를 2003배 틀리게 만든다.
 *
 * 🔴 그래서 「라벨을 고쳐 정상처럼 보이게」 하지 않고 **값을 내놓지 않는다**
 *    (CPO 원칙: 원본가격을 못 얻으면 **UNKNOWN** 이 맞다).
 * 🔴🔴 **통화만 비우는 방식은 금지다.** `fillMissingCurrency`(shopify.site-strategy)가
 *    통화가 빈 가격을 보면 JSON-LD/og 에서 통화를 **다시 채운다** — 같은 잘못된
 *    라벨이 다른 문으로 돌아온다.
 *
 * 🟢 **발화하지 않는 경우(기존 동작 그대로)**:
 *    ⒜ 로케일 요청(`/en-kr/` 등) — 그 응답은 방문자가 보는 통화 그대로가 맞다
 *       (그것이 `KR_MARKET` 관측이 정확한 이유다)
 *    ⒝ 매장 기준 통화를 모른다(`/meta.json` 실패) — 판단 근거가 없다
 *    ⒞ 응답에 통화가 **없다** — 그때 `shopCurrency` 를 쓰는 것은 **설계된 폴백** 이다
 *       (N-4.19 / PRICE-ACCURACY-REGRESSION-1.1 이 세운 그 동작)
 */
function canonicalCurrencyConflict(
  responseCurrency: string | undefined,
  localePrefix: string,
  shopCurrency: string | null,
  pinnedCountryCurrency: string | null = null,
): boolean {
  if (localePrefix) return false;
  if (!shopCurrency) return false;
  const declared = responseCurrency?.trim().toUpperCase();
  if (!declared) return false;
  if (pinnedCountryCurrency && declared === pinnedCountryCurrency) return false;
  return declared !== shopCurrency.trim().toUpperCase();
}

/**
 * 🔵 ORIGIN-COUNTRY-CURRENCY-01 — 매장 국가로 «고정한» 요청이 그 나라의 공식 통화로 답하면
 *    그것이 원본 국가 가격이다(CEO 2026-09-10 「원본 사이트 국가 기준」).
 *
 * 실측(2026-12-30 · liewood.com · houseofkids.com): `/meta.json` = {country: DK, currency: EUR}.
 * `?country=DK` 요청은 **DKK** 가격을 준다(Shopify Markets — 덴마크 시장 통화). 그런데 A3 는
 * 기준 통화(EUR)와만 비교해 그 가격을 거부했고, 100개 배치에서 두 매장 17/17 상품의
 * 원가가 비었다.
 * 🔴 A3 가 막는 것(접속 지역 통화 · KRW)은 그대로 막힌다 — 허용은 «우리가 고정한 그 나라의
 *    공식 통화» 하나뿐이다. 표에 없는 나라는 예전처럼 거부한다(추정하지 않는다).
 * 🔴 라벨은 응답이 밝힌 통화 그대로다 — DKK 금액에 EUR 라벨을 붙이지 않는다.
 */
const COUNTRY_CURRENCY: Readonly<Record<string, string>> = {
  DK: "DKK", SE: "SEK", NO: "NOK", IS: "ISK", GB: "GBP", CH: "CHF", PL: "PLN", CZ: "CZK",
  HU: "HUF", RO: "RON", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", JP: "JPY",
  AT: "EUR", BE: "EUR", DE: "EUR", EE: "EUR", ES: "EUR", FI: "EUR", FR: "EUR", GR: "EUR",
  HR: "EUR", IE: "EUR", IT: "EUR", LT: "EUR", LU: "EUR", LV: "EUR", MT: "EUR", NL: "EUR",
  PT: "EUR", SI: "EUR", SK: "EUR", CY: "EUR",
};

export function pinnedCountryCurrencyFor(country: string | null, localePrefix: string): string | null {
  if (localePrefix || !country) return null;
  return COUNTRY_CURRENCY[country.trim().toUpperCase()] ?? null;
}

/** 로케일 없는 요청의 가격 라벨 — 고정 국가 통화로 답했을 때만 응답 통화, 그 외 기존 규칙. */
function canonicalPriceLabel(
  declaredRaw: string | undefined,
  localePrefix: string,
  shopCurrency: string | null,
  pinnedCountryCurrency: string | null,
): string {
  const declared = declaredRaw?.trim().toUpperCase();
  if (localePrefix && declared) return declared;
  if (
    !localePrefix &&
    pinnedCountryCurrency &&
    declared === pinnedCountryCurrency &&
    declared !== shopCurrency?.trim().toUpperCase()
  ) {
    return declared;
  }
  return shopCurrency ?? (declaredRaw ?? "").toUpperCase();
}

/**
 * 🔵 MI-P0-05-A3 Gate 3 — **거부 사유와 빈도만** 남긴다.
 *
 * 🔴 기록하지 않는 것: 전체 URL · 상품명 · handle · variant id · **가격 원문** ·
 *    개인정보. 🟢 로그는 가격 거부를 **대체하지 않는다** — 거부가 먼저이고 로그는
 *    그 결과를 관측하는 보조 수단이다(CPO 명시).
 * 🟢 모양은 같은 파일의 `recordPlainHtmlFailure` 선례를 그대로 따른다.
 */
function recordCanonicalCurrencyMismatch(
  url: string,
  shopCurrency: string,
  responseCurrency: string,
): void {
  let host = "(unparsed)";
  try {
    host = new URL(url).hostname;
  } catch {
    /* 🔴 못 파싱해도 **조용히 버리지 않는다** — 사유는 남긴다. */
  }
  console.warn(
    `[ORIGIN-FX-CURRENCY-MISMATCH] ${JSON.stringify({
      host,
      shopCurrency,
      responseCurrency,
      reason: "RESPONSE_CURRENCY_NOT_SHOP_CURRENCY",
      stage: "CANONICAL_PRODUCT_JSON",
      priceEmitted: false,
    })}`,
  );
}

/**
 * 🔵 CURRENCY-FALLBACK-FIX — 「응답에 통화가 없어 상점 통화를 붙였다」 관측. 기록하지 않는 것:
 *    전체 URL · 상품명 · handle · 가격 원문(`recordCanonicalCurrencyMismatch` 와 같은 원칙).
 */
function recordShopifyCurrencyFallback(url: string, localePrefix: string, shopCurrency: string | null): void {
  let host = "(unparsed)";
  try {
    host = new URL(url).hostname;
  } catch {
    /* 못 파싱해도 사유는 남긴다. */
  }
  console.warn(
    `[SHOPIFY-CURRENCY-FALLBACK] ${JSON.stringify({
      host,
      stage: localePrefix ? "LOCALE_JSON" : "CANONICAL_JSON",
      locale: localePrefix || null,
      labeledAs: shopCurrency ?? "",
      reason: "RESPONSE_CURRENCY_MISSING",
    })}`,
  );
}

/** N-4.18-Q2 P0-1(대표님 지시: "정상가와 현재 판매가가 같으면 중복 표시 안 함") —
 * compare_at_price가 있어도 현재가보다 크지 않으면(할인이 실제로 없으면) null.
 * 통화는 로케일 프리픽스가 있으면 compare_at_price_currency를, 없으면 매장
 * 고정통화(shopCurrency)를 price와 동일한 규칙으로 우선한다. */
function resolveRegularPrice(
  variant: ShopifyJsonVariant,
  currentAmount: number | undefined,
  localePrefix: string,
  shopCurrency: string | null,
  pinnedCountryCurrency: string | null = null,
): { amount: number; currency: string } | undefined {
  const raw = variant.compare_at_price;
  if (!raw) return undefined;
  /**
   * 🔴 MI-P0-05-A3 ① — **정가도 같은 덮어쓰기를 쓴다.** 불일치면 내놓지 않는다.
   *    여기를 열어 두면 거부한 가격이 `probe.regularPrice` → `original_price_krw`
   *    로 되돌아온다(= 「잘못된 가격이 canonicalProduct 에 남지 않아야 한다」 위반).
   */
  if (canonicalCurrencyConflict(variant.compare_at_price_currency, localePrefix, shopCurrency, pinnedCountryCurrency)) {
    return undefined;
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  if (currentAmount != null && amount <= currentAmount) return undefined;
  const currency = canonicalPriceLabel(variant.compare_at_price_currency, localePrefix, shopCurrency, pinnedCountryCurrency);
  return { amount, currency };
}
interface ShopifyJsonOption {
  name?: string;
  values?: string[];
}
interface ShopifyJsonProduct {
  title?: string;
  body_html?: string;
  vendor?: string;
  images?: ShopifyJsonImage[];
  variants?: ShopifyJsonVariant[];
  options?: ShopifyJsonOption[];
  /** Sprint A-2.5(Category Resolver 2.0) — Shopify 상품은 breadcrumbPath/
   * jsonLdCategory 경로를 안 타므로(fillMissingCurrency만 HTML을 보강 조회한다)
   * vendor에 시즌코드("SS26")가 들어오는 등 브랜드 필드가 신뢰 안 될 때도
   * tags/product_type이 유일하게 남는 나이·성별·상품유형 신호인 경우가 실측으로
   * 확인됐다(bobochoses.com: vendor="SS26"이지만 tags에 "children","Kid" 포함). */
  tags?: string;
  product_type?: string;
}

/** variants[].option1/2/3 + options[].name을 CanonicalProductVariant.optionValues
 * (옵션명 -> 선택값 맵)로 합친다 — Shopify는 옵션을 이름이 아니라 순서(1/2/3)로
 * variant에 연결하기 때문에 options 배열의 순서와 맞춰서 읽어야 한다. */
function buildOptionValues(
  variant: ShopifyJsonVariant,
  optionNames: string[],
): Record<string, string> {
  const positions = [variant.option1, variant.option2, variant.option3];
  const optionValues: Record<string, string> = {};
  optionNames.forEach((name, index) => {
    const value = positions[index];
    if (value) optionValues[name] = value;
  });
  return optionValues;
}

interface ShopifyJsMedia {
  src: string;
  width?: number;
  height?: number;
  media_type?: string;
}
interface ShopifyJsVariant {
  price?: number;
}
interface ShopifyJsOption {
  name?: string;
}
interface ShopifyJsProduct {
  title?: string;
  description?: string;
  vendor?: string;
  price?: number;
  images?: string[];
  media?: ShopifyJsMedia[];
  variants?: ShopifyJsVariant[];
  options?: ShopifyJsOption[];
}

export interface ShopifyProductResult {
  images: ImageCandidate[];
  productData: Partial<ExtractedProductData>;
  /** N-3.7 — 이 요청이 내부적으로 이미 가져온 판매처 메타(country/name/currency).
   * shopify-market-probe.ts가 별도로 /meta.json을 다시 fetch하지 않고 이 값을
   * 그대로 재사용하도록 노출한다. */
  shopMeta: ShopifyShopMeta | null;
  /**
   * 🔵 ORIGIN-STOCK-JS-01(CPO 승인 2026-12-28) — 이미 받은 `.json` 변형의 «재고 관리» 칸만 옮긴다.
   *    `.js` 응답에는 `inventory_management` 가 없어서, `.js` 의 `available:false` 가 «품절» 인지
   *    «재고 추적 안 함» 인지 가를 근거가 이 값뿐이다. 🔴 칸이 «없던» 변형은 키를 만들지 않는다
   *    (없음 ↔ 명시적 null 은 `judgeVariantStock` 에서 의미가 다르다). 추가 요청 0.
   */
  stockVariants?: ShopifyJsonStockFields[];
}

export interface ShopifyJsonStockFields {
  id: number | null;
  inventory_management?: string | null;
  inventory_policy?: string | null;
}

export interface ShopifyShopMeta {
  currency: string | null;
  /** N-3.7 — 판매처(편집샵) 원본 시장 국가. `/meta.json`이 실제로 그 매장의
   * 등록 국가를 돌려준다(실측 확인, 2026-08-11: junioredition.com/meta.json →
   * country: "GB"). URL locale이나 브랜드 국가로 추정하지 않고 이 값을 그대로
   * 쓴다 — 지금까지는 currency만 뽑고 이 필드를 버리고 있었다. */
  country: string | null;
  /** 매장 표시명(예: "Junior Edition") — 있으면 UI에 그대로 쓴다. */
  name: string | null;
  /**
   * GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — 이 매장이 **실제로
   * 배송하는 국가 목록**. `/meta.json`이 이미 돌려주던 값인데 여태 버리고 있었다.
   *
   * 실측(2026-09-13):
   *   bobochoses.com   KR·US·GB·FR·DE… 있음, **JP 없음**
   *   junioredition.com  맨 앞이 `"*"`(전 세계) + JP·KR 포함
   *
   * `"*"`는 Shopify가 "나머지 전부"를 뜻하는 데 쓰는 와일드카드다(실측으로 확인한
   * 실제 응답 값이다 — 추측이 아니다). 그래서 목록을 그대로 두고 읽는 쪽이 이
   * 값을 해석한다(shipsToCountry).
   *
   * 목록을 못 읽었으면 빈 배열이 아니라 **null**이다. "배송 국가가 없다"와
   * "배송 국가를 확인하지 못했다"는 다른 사실이고, 이 구분이 곧 시장 관측을
   * 저장할지 말지를 가른다.
   */
  shipsToCountries: string[] | null;
}

/**
 * 이 매장이 그 나라로 배송하는가. **모르면 null이다**(false가 아니다).
 *
 * GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — 이 함수가 막는 사고는
 * 실측으로 확인된 것이다: Bobo Choses는 일본에 배송하지 않는데, `?country=JP`나
 * `/en-jp/` 프리픽스로 요청하면 **404가 아니라 본국(스페인) 가격을 그대로**
 * 돌려준다. 즉 응답만 봐서는 "일본 시장 가격"과 "일본이 아닌 값"을 구별할 수
 * 없고, 그대로 저장하면 존재하지 않는 일본 시장이 DB와 화면에 생긴다.
 */
export function shipsToCountry(shopMeta: ShopifyShopMeta | null, countryCode: string): boolean | null {
  const list = shopMeta?.shipsToCountries;
  if (!list || list.length === 0) return null;
  if (list.includes("*")) return true;
  return list.includes(countryCode.trim().toUpperCase());
}

/** 실측 확인(2026-08-03, CEO 리포트) — Shopify Markets를 쓰는 스토어는
 * `/products/{handle}.json`의 `variants[].price_currency`가 "요청이 어느
 * 지역에서 왔는지"에 따라 달라진다(presentment currency, 지오 기반). 영국
 * 매장(junioredition.com, GB)을 로컬에서 curl하면 GBP가 오지만 Vercel(미국
 * 리전) 서버에서 같은 요청을 보내면 USD로 바뀌는 걸 실측으로 확인했다 —
 * 상품 원가가 실제와 다른 통화로 잘못 표시/환산되는 심각한 버그였다.
 * `/meta.json`(모든 Shopify 스토어가 공개하는 매장 메타데이터)의 `currency`
 * 필드는 매장 관리자가 설정한 고정 기준 통화라 지역에 관계없이 항상 같다 —
 * 이 값을 always-authoritative override로 쓴다(있으면 무조건 우선, 없을 때만
 * variant.price_currency로 폴백). */
export async function fetchShopifyShopMeta(origin: string): Promise<ShopifyShopMeta | null> {
  /** 🔵 MI-ORIGIN-REQUEST-BOUND-01 — 요청 범위 예산 안에서는 같은 스토어(origin) 정보를 한 번만 받는다. 범위 밖이면 기존과 같이 매번 받는다. */
  return memoizeInOutboundBudget(`shopify-shop-meta:${origin}`, () => fetchShopifyShopMetaUncached(origin));
}

async function fetchShopifyShopMetaUncached(origin: string): Promise<ShopifyShopMeta | null> {
  try {
    const response = await fetchWithDomainRateLimit(`${origin}/meta.json`, {
      headers: { Accept: "application/json", "User-Agent": CHROME_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const meta = (await response.json()) as {
      currency?: string;
      country?: string;
      name?: string;
      ships_to_countries?: unknown;
    };
    // 배열이고 문자열만 들어 있을 때만 받는다. 모양이 다르면 null(=확인 못 함)이다 —
    // 반쯤 읽은 목록으로 "이 나라엔 배송 안 한다"고 단정하면 실제로 있는 시장이 사라진다.
    const shipsTo = Array.isArray(meta.ships_to_countries)
      ? meta.ships_to_countries.filter((c): c is string => typeof c === "string").map((c) => c.trim().toUpperCase())
      : null;
    return {
      currency: meta.currency ? meta.currency.toUpperCase() : null,
      country: meta.country ? meta.country.toUpperCase() : null,
      name: meta.name ? meta.name.trim() : null,
      shipsToCountries: shipsTo && shipsTo.length > 0 ? shipsTo : null,
    };
  } catch {
    return null;
  }
}

/** URL에 Shopify Markets 로케일 프리픽스(/en-kr/products/... 등)가 있으면 그대로
 * 돌려준다("/en-kr") — 없으면 "". 이 프리픽스가 붙은 상품 JSON 요청은 방문자의
 * 실제 로케일로 고정된 가격(예: KRW 직접 표시가)을 돌려주므로, 프리픽스 없는
 * 기본 요청과 섞어 쓰면 안 된다(아래 shopCurrency 오버라이드 분기 참고).
 *
 * 로케일 세그먼트만 뽑는다(경로 시작 바로 뒤, xx-xx 형태) — "/products/" 앞의 전체
 * 문자열을 취하면 "/en-kr/collections/pepe-shoes/products/handle"처럼 중간에 다른
 * 경로 세그먼트가 낀 실제 URL(컬렉션 경유 상품 링크)에서 "/en-kr/collections/pepe-shoes"를
 * 통째로 잘못 붙잡아 존재하지 않는 경로를 만들고 404가 나는 버그가 있었다(Sprint B-1.5
 * 실측 확인). */
export function extractShopifyLocalePrefix(url: string): string {
  const pathname = new URL(url).pathname;
  const match = /^\/([a-z]{2}-[a-z]{2})\//i.exec(pathname);
  return match ? `/${match[1]}` : "";
}

/** P-4-DATA-6 P0-2(CPO 지시, 2026-08-29: "Shopify locale 가격을 일반 환산가로
 * 혼용하지 않는다") — extractShopifyLocalePrefix()와 짝을 이루는 유일한 "벗기기"
 * 구현. 원래 site-strategies/shopify.site-strategy.ts에만 있었지만(원본 가격
 * 추출용), comparison-search도 실측으로 같은 문제를 겪었다(F5: 실제 저장된
 * sourceUrl은 전부 /en-kr/ 프리픽스가 붙어 있고, 그 로케일로 후보 상세가를
 * 재조회하면 Shopify Markets 자체 환산 KRW가 나와 우리 앱의 Frankfurter 환율과
 * 최대 6% 어긋났다) — 중복 구현 대신 여기로 옮겨 두 호출부가 공유한다. */
/**
 * 🔵 MI-ORIGIN-VERIFY-LOCALE(CPO 승인 2026-12-13) — **언어만 있는 경로**(`/en/products/…`).
 * 🔴 `/xx-yy/`(지역 포함 · 시장이 바뀐다)는 여기서 잡지 않는다 — 그쪽은 `extractShopifyLocalePrefix` 다.
 * 실측: louisemisha.com 은 `/en/products/{handle}.json` 만 200 이고 `/products/{handle}.json` 은 404 다
 * (handle 이 언어별로 다르다) ⟹ 언어 경로를 버리면 원본가 검증 기회를 잃는다.
 */
export function extractShopifyLanguagePrefix(url: string): string {
  const pathname = new URL(url).pathname;
  const match = /^\/([a-z]{2})\/products\//i.exec(pathname);
  return match ? `/${match[1].toLowerCase()}` : "";
}

export function stripShopifyLocalePrefix(url: string): string {
  const localePrefix = extractShopifyLocalePrefix(url);
  if (!localePrefix) return url;
  const parsed = new URL(url);
  if (parsed.pathname.startsWith(localePrefix)) {
    parsed.pathname = parsed.pathname.slice(localePrefix.length) || "/";
  }
  return parsed.toString();
}

/** Shopify 공개 REST 엔드포인트 — 인증 불필요, 모든 스토어에서 동작한다.
 * .json은 variants[].price_currency까지 포함해서 통화까지 한 번에 확정할 수 있어
 * 1순위로 쓴다(.js는 가격이 센트 단위 정수로만 있고 통화 코드가 없다).
 *
 * 이 함수는 "요청받은 URL 그대로"를 신뢰한다(로케일 프리픽스가 있으면 그 로케일의
 * presentment 가격을 그대로 돌려준다) — shopify-market-probe.ts(N-3.2, 여러
 * market의 실제 표시가를 비교하는 기능)와 comparison-search(해외 가격비교, 같은
 * 로케일끼리 비교)가 의도적으로 이 동작에 의존한다. "원본 가격"(CanonicalProduct
 * 추출) 목적으로 호출하는 곳(shopify.site-strategy.ts)은 호출 전에 로케일
 * 프리픽스를 직접 벗겨서 넘겨야 한다 — 그 이유는 그 파일의 주석 참고
 * (N-3.76 2차, en-kr URL이 실제 통화를 KRW로 잘못 표시한 버그). */
export async function fetchShopifyProductJson(
  url: string,
  options?: {
    forceCanonicalMarket?: boolean;
    /**
     * 🔵 MI-ORIGIN-VERIFY-LOCALE — 언어만 있는 경로(`/en`)를 요청 경로에 **보존** 한다.
     * 🔴 지역 프리픽스가 없을 때만 쓰인다 — 시장(국가·통화)은 기존처럼 `?country=` 로 기준 시장에 고정된다.
     */
    languagePrefix?: string;
  },
): Promise<ShopifyProductResult | null> {
  const handle = extractShopifyHandle(url);
  if (!handle) return null;
  const origin = new URL(url).origin;
  // PRICE-ACCURACY-REGRESSION-1.1(CPO 결정, 2026-09-11) — forceCanonicalMarket은
  // "로케일을 벗긴다"가 아니라 "매장 기준 market으로 고정한다"는 뜻이다. 벗기기
  // 방식(stripShopifyLocalePrefix)은 정규식이 /xx-xx/만 알아서 Shopify가 실제로
  // 쓰는 다른 형태를 통과시킨다 — 실측(bobochoses.com, B226AC043): /en-int/는
  // 지역이 3글자라 벗겨지지 않고, 그 market 가격 €84.00이 매장 기준가 €75.00
  // 대신 나온다. 통화가 EUR 그대로라 "KRW면 버린다" 가드에도 걸리지 않는다.
  // handle은 매장 전체에서 유일하므로 프리픽스를 아예 붙이지 않으면 어떤 형태든
  // 안전하다(/en/, /es/, /en-eur/ 포함). 다른 호출부(comparison-search,
  // shopify-market-probe)는 로케일 가격을 의도적으로 쓰므로 기본값은 그대로 둔다.
  const localePrefix = options?.forceCanonicalMarket ? "" : extractShopifyLocalePrefix(url);

  // N-4.19(대표님 지시, 2026-08-26: "원본 가격이 £37.00인데 가격도 잘못가져와") —
  // 실측으로 확인(junioredition.com, Booty Ghosts T-Shirt): 로케일 프리픽스가
  // 없는 기본 요청은 Vercel 서버리스 IP가 Shopify에 의해 실제와 다른 국가로
  // 지오로케이션되면(예: US로 추정) 그 국가 통화로 자동환산된 "숫자" 자체가
  // 돌아온다 — `?currency=USD`로 직접 요청하면 63.00 USD가 나오는데, 이게 바로
  // Vercel이 지오프리픽스 없이 요청했을 때 그대로 받던 숫자였다(실제 정가는
  // 37.00 GBP). 기존 코드는 통화 "라벨"만 shopMeta.currency로 강제 교정했지만
  // 숫자 자체는 손대지 않아서, 환산된 숫자에 잘못된 원래 라벨(GBP)을 붙이는
  // 결과가 됐다 — 라벨은 맞는데 값은 틀린, 더 위험한 형태의 오류.
  // `?currency=<매장 기준통화>` 쿼리파라미터는 실측 확인(2026-08-26): 요청자
  // 지오로케이션과 무관하게 그 통화로 고정된 숫자를 돌려준다(`?currency=GBP` →
  // 항상 37.00 GBP). 그래서 shopMeta(기준통화)를 먼저 가져와 쿼리파라미터로
  // 강제한 뒤에만 상품 JSON을 요청한다 — 병렬(Promise.all)에서 순차로 바꾼
  // 이유가 바로 이 순서 의존성이다. 로케일 프리픽스가 있는 요청(/en-kr/ 등)은
  // 이미 그 자체로 지오로케이션 무관하게 고정된 가격을 돌려주는 것으로 실측
  // 확인되어 있어(위 함수 설명 참고) currency 파라미터를 붙이지 않는다.
  //
  // PRICE-ACCURACY-REGRESSION-1.1 정정(CPO 결정, 2026-09-11) — 위 N-4.19가 고른
  // 축(`?currency=`)이 틀렸다. 그 파라미터는 "이 가격을 그 통화로 표시해 달라"가
  // 아니라 **그 통화를 쓰는 market을 고르라**는 뜻이라, 같은 통화를 쓰는 market이
  // 둘 이상이면 매장 기준 market이 아닌 쪽이 걸린다. 실측(bobochoses.com,
  // B226AC043, /meta.json = {country: ES, currency: EUR}):
  //
  //     루트                →  €75.00   ← 매장(스페인) 기준가
  //     루트?currency=EUR   →  €84.00   ← International market
  //     루트?country=ES     →  €75.00
  //
  // 즉 €84는 사용자 URL(/en-kr/)에도 없고 원본 URL(루트)에도 없었다 — 우리가
  // 붙인 `?currency=EUR`이 만들어낸 값이다. 통화가 EUR 그대로라 "KRW면 버린다"
  // 가드도 통과했다. 그래서 축을 국가로 바꾼다: /meta.json의 country는 그 매장이
  // 실제로 서 있는 나라이므로, 그 나라로 고정하면 매장 기준가가 나오고 요청자
  // 지오로케이션과도 무관해진다(N-4.19가 원래 얻으려던 성질은 그대로 유지).
  // junioredition(대표님 보호 지정)으로 회귀 없음을 확인했다 — 파라미터 없음/
  // ?country=GB/?currency=GBP 세 경우 모두 33.00으로 동일하다.
  const shopMeta = await fetchShopifyShopMeta(origin);
  const shopCountry = shopMeta?.country ?? null;
  const shopCurrency = shopMeta?.currency ?? null;
  const marketParam = shopCountry
    ? `?country=${shopCountry}`
    : shopCurrency
      ? `?currency=${shopCurrency}`
      : "";
  const currencyParam = !localePrefix ? marketParam : "";
  /** 🔵 ORIGIN-COUNTRY-CURRENCY-01 — 로케일 없이 `?country=` 로 고정한 요청(위 marketParam)에만 값이 있다. */
  const pinnedCountryCurrency = pinnedCountryCurrencyFor(shopCountry, localePrefix);

  let response: Response;
  try {
    response = await fetchWithDomainRateLimit(
      `${origin}${localePrefix || (options?.languagePrefix ?? "")}/products/${handle}.json${currencyParam}`,
      {
        headers: { Accept: "application/json", "User-Agent": CHROME_UA },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );
  } catch {
    return null;
  }
  if (!response.ok) return null;

  let product: ShopifyJsonProduct | undefined;
  try {
    product = ((await response.json()) as { product?: ShopifyJsonProduct }).product;
  } catch {
    return null;
  }
  if (!product) return null;

  const images: ImageCandidate[] = (product.images ?? [])
    .filter((img) => Boolean(img.src))
    .map((img) => ({
      url: toAbsoluteUrl(img.src),
      width: img.width,
      height: img.height,
      source: "shopify" as const,
    }));

  // 로케일 프리픽스가 있는 요청(/en-kr/products/...)은 방문자가 실제로 보는
  // 로케일에 고정된 가격+통화 쌍을 돌려준다(예: 248200 KRW) — 이 경우
  // price_currency를 그대로 믿는다. 로케일이 없는 기본 요청만 shopCurrency
  // 오버라이드를 쓴다(요청 서버 위치에 따라 presentment currency가 흔들리는
  // 문제를 막기 위한 기존 처리, 로케일이 명시된 요청에는 적용 대상이 아니다).
  // N-4.18-Q2 P0-3(대표님 지시: "판매 가능한 variant 우선 → 그 variant의 현재
  // 판매가 사용") — 첫 variant를 무조건 쓰지 않고, 구매 가능한 첫 variant를
  // 우선한다(전부 품절이면 기존처럼 variants[0]로 폴백 — 그래도 가격 자체는
  // 보여줘야 한다).
  //
  // P0-A.29-E ㉮(CEO 지시, 2026-09-20) — **URL 이 특정 옵션을 가리키고 있으면
  // 그 옵션이 이 상품의 가격이다.**
  //
  // 실측(junioredition, Lulu T Bar Shoes): 한 상품이 사이즈마다 £115/£119/£123 로
  // 값이 다르고, 신발 카테고리의 45%가 그렇다. 사장님이 준 URL 은
  // `?variant=40096037535807`(29 EUR / UK 11 / £119)을 가리키고 있었는데 우리는
  // 그 파라미터를 버리고 «구매 가능한 첫 variant»(21 EUR / UK 4 / £115)를
  // 가격으로 썼다. 같은 페이지의 og:price 는 파라미터를 존중해 £119 를 내놓는다 —
  // 사이트는 정확히 답하고 있었고 우리가 묻지 않았다.
  //
  // 🔴 조용한 갈아타기 금지. variant 를 지정했는데 그게 품절이면 «다른 사이즈
  //    가격» 으로 대체하지 않는다(그게 지금 고치는 문제 그 자체다). 지정했는데
  //    찾지 못하면 가격을 «내놓지 않는다» — 임의 선택이 곧 오답이다.
  const optionNames = (product.options ?? []).map((o) => o.name).filter((n): n is string => Boolean(n));
  const requestedVariantId = extractShopifySelectedVariantId(url);
  const requestedVariant = requestedVariantId
    ? product.variants?.find((v) => v.id != null && String(v.id) === requestedVariantId)
    : undefined;
  const selectedVariant: SelectedVariantResolution | undefined = requestedVariantId
    ? {
        requestedId: requestedVariantId,
        status: !requestedVariant
          ? "NOT_FOUND"
          : stockStatusOf(shopifyVariantStockState(requestedVariant)),
        optionValues: requestedVariant ? buildOptionValues(requestedVariant, optionNames) : undefined,
      }
    : undefined;

  const availableVariant = product.variants?.find(isVariantAvailable);
  // variant 지정이 없을 때의 동작은 예전 그대로다 — 기존 상품 전체의 가격 결정
  // 방식이 이번 변경으로 흔들리지 않는다(CEO §3).
  const variant = requestedVariantId ? requestedVariant : (availableVariant ?? product.variants?.[0]);
  /**
   * 🔴🔴 MI-P0-05-A3 ① — 대표 가격. 응답이 **스스로 선언한** 통화가 매장 기준
   *    통화와 다르면 **가격 객체 전체를 내놓지 않는다**(통화만 비우면 안 된다 —
   *    `canonicalCurrencyConflict` 주석 참고). 🟢 로그는 **그 결과를 관측** 할 뿐이다.
   */
  const representativeCurrencyConflict =
    variant != null && canonicalCurrencyConflict(variant.price_currency, localePrefix, shopCurrency, pinnedCountryCurrency);
  if (representativeCurrencyConflict && shopCurrency && variant?.price_currency) {
    recordCanonicalCurrencyMismatch(url, shopCurrency, variant.price_currency.trim().toUpperCase());
  }
  const price =
    variant?.price != null && !representativeCurrencyConflict
      ? {
          amount: Number(variant.price),
          currency: canonicalPriceLabel(variant.price_currency, localePrefix, shopCurrency, pinnedCountryCurrency),
        }
      : undefined;
  /**
   * 🔵 CURRENCY-FALLBACK-FIX(CPO 승인 2026-12-20) — **계측만** 한다(동작 불변).
   *    응답이 통화를 밝히지 않아 상점 기준 통화(또는 빈 값)를 붙인 순간을 남긴다.
   *    조사 표본(12곳)에서는 0 회였다 — 운영 빈도를 재고 나서 처리 여부를 정한다.
   */
  if (price && variant?.price != null && !variant.price_currency?.trim()) {
    recordShopifyCurrencyFallback(url, localePrefix, shopCurrency);
  }
  const regularPrice = variant ? resolveRegularPrice(variant, price?.amount, localePrefix, shopCurrency, pinnedCountryCurrency) : undefined;
  // P-12A(대표님/CPO 지시, 2026-08-31) — "구매 가능 variant가 하나라도 있으면
  // 판매중"(availableVariant가 이미 이 기준으로 골라져 있다, 위 참고). variants가
  // 아예 없으면(이론상 발생 안 하지만) undefined로 남긴다 — "판매중"을 지어내지
  // 않는다.
  // P0-A.29-E — 🔴 옵션을 «지정한» 경우에는 「아무 사이즈나 살 수 있다」가 아니라
  //    「그 사이즈를 살 수 있다」가 답이다. 지정이 없으면 예전 기준 그대로.
  // 🔴 MI-STOCK-CODE-01 — 확인 불가(null)는 `undefined` 로 내보낸다(「모른다」).
  //    소비자(run-price-check)가 undefined → soldOut null 로 적는다.
  const available = requestedVariantId
    ? requestedVariant
      ? (shopifyVariantStockState(requestedVariant) ?? undefined)
      : undefined
    : (shopifyVariantsAvailability(product.variants) ?? undefined);

  const optionGroups: CanonicalProductOptionGroup[] = (product.options ?? [])
    .filter((o): o is Required<Pick<ShopifyJsonOption, "name" | "values">> => Boolean(o.name && o.values))
    .map((o) => ({ name: o.name, values: o.values }));
  // 옵션이 하나뿐이고 값도 하나뿐이면(사실상 "옵션 없음"과 같은 Shopify 기본
  // 상태 — 매장이 옵션을 안 쓰면 항상 {name:"Title", values:["Default Title"]}
  // 하나만 온다) variant를 별도로 만들 필요가 없다.
  /* 🔴 P5.5-B B-3 — 판정을 «여기서 다시 쓰지 않는다». JSON-LD 경로가 같은
     판정을 써야 해서 공용으로 옮겼다(utils/real-option-axes.ts). 의미는 그대로다. */
  const hasRealOptions = hasRealOptionAxes(optionGroups);
  const variants: CanonicalProductVariant[] = hasRealOptions
    ? (product.variants ?? [])
        .filter((v) => v.id != null)
        .map((v) => {
          /**
           * 🔴 MI-P0-05-A3 ① — **옵션별 가격도 같은 덮어쓰기를 쓴다.** 불일치면
           *    이 옵션의 가격을 내놓지 않는다 — 열어 두면 거부한 가격이
           *    `canonicalProduct.variants[].price` 로 되돌아온다.
           * 🟢 세 칸(`price`·`priceSource`·`priceMode`)이 **같은 술어** 를 보게 해서
           *    한쪽만 채워진 「가격은 없는데 출처는 ORIGINAL」 상태를 만들지 않는다.
           * 🔴 로그는 **대표 variant 에서 한 번만** 남긴다(옵션마다 찍으면 소음이다).
           */
          const priceUsable =
            v.price != null && !canonicalCurrencyConflict(v.price_currency, localePrefix, shopCurrency, pinnedCountryCurrency);
          return {
          id: String(v.id),
          optionValues: buildOptionValues(v, optionNames),
          sku: v.sku || undefined,
          skuSource: v.sku ? "ORIGINAL" : undefined,
          price: priceUsable
            ? {
                amount: Number(v.price),
                currency: canonicalPriceLabel(v.price_currency, localePrefix, shopCurrency, pinnedCountryCurrency),
              }
            : undefined,
          priceSource: priceUsable ? "ORIGINAL" : undefined,
          // Sprint A-4(CPO 지시: "값이 있으면 어떤 의미인지 명시한다") — Shopify
          // variants[].price는 Shopify 스키마상 항상 그 variant의 절대 판매가다
          // (차액 필드가 아니다). computeVariantFinalPriceKrw의 암묵적 기본값에
          // 기대지 않고 여기서 직접 명시한다.
          priceMode: priceUsable ? "ABSOLUTE" : undefined,
          // inventory_management가 없으면(재고 추적 꺼진 매장) 숫자를 신뢰할 수
          // 없어서 채우지 않는다 — "모른다"를 "0개"로 잘못 전달하지 않기 위함.
          stockQuantity: v.inventory_management ? v.inventory_quantity : undefined,
          stockQuantitySource: v.inventory_management ? "ORIGINAL" : undefined,
          // TODO(P1-6): image_id는 Shopify 내부 이미지 id라 파이프라인이 다운로드 후
          // 새로 부여하는 CanonicalProductImage.id와 다르다 — URL 기준 매칭이
          // 필요하다(canonical-product.ts가 원본 URL을 알고 있을 때만 가능).
          // 지금은 채우지 않는다(빈 값 = "모른다", 지어내지 않는다).
          };
        })
    : [];

  return {
    images,
    shopMeta,
    stockVariants: (product.variants ?? []).map((v) => ({
      id: typeof v.id === "number" ? v.id : null,
      ...("inventory_management" in v ? { inventory_management: v.inventory_management ?? null } : {}),
      ...("inventory_policy" in v ? { inventory_policy: v.inventory_policy ?? null } : {}),
    })),
    productData: {
      title: product.title,
      brand: product.vendor,
      description: product.body_html ? stripHtmlTags(product.body_html) : undefined,
      price,
      regularPrice,
      available,
      options: optionNames,
      optionGroups,
      variants,
      selectedVariant,
      shopifyTags: product.tags,
      shopifyProductType: product.product_type,
    },
  };
}

/** .json이 실패했을 때(커스텀 테마가 응답 스키마를 바꿨거나 일시적 오류인 경우)의
 * 2차 시도. .js는 통화 코드가 없으므로 호출부(shopify.site-strategy.ts)가 필요하면
 * plain HTML fetch로 별도 보강한다. */
export async function fetchShopifyProductJs(url: string): Promise<ShopifyProductResult | null> {
  const handle = extractShopifyHandle(url);
  if (!handle) return null;
  const origin = new URL(url).origin;

  // N-4.19 — .json 경로와 같은 이유(위 fetchShopifyProductJson 주석 참고)로
  // shopMeta를 먼저 가져와 `?currency=` 쿼리파라미터로 강제한다. .js는 통화
  // 코드 필드 자체가 없어서(주석대로) 지오 기반 환산 여부를 사후 검증할 방법이
  // 아예 없다 — 그래서 요청 시점에 확정하는 이 방식이 .json보다 오히려 더
  // 필요하다.
  const shopMeta = await fetchShopifyShopMeta(origin);
  const shopCurrency = shopMeta?.currency ?? null;
  const currencyParam = shopCurrency ? `?currency=${shopCurrency}` : "";

  let response: Response;
  try {
    response = await fetchWithDomainRateLimit(`${origin}/products/${handle}.js${currencyParam}`, {
      headers: { Accept: "application/json", "User-Agent": CHROME_UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;

  let product: ShopifyJsProduct;
  try {
    product = (await response.json()) as ShopifyJsProduct;
  } catch {
    return null;
  }

  // media[]가 있으면 width/height가 붙어 있어 images[](문자열 배열, 해상도 정보
  // 없음)보다 낫다 — 있을 때만 우선 사용한다.
  const mediaImages = (product.media ?? []).filter((m) => !m.media_type || m.media_type === "image");
  const images: ImageCandidate[] =
    mediaImages.length > 0
      ? mediaImages
          .filter((m) => Boolean(m.src))
          .map((m) => ({
            url: toAbsoluteUrl(m.src),
            width: m.width,
            height: m.height,
            source: "shopify" as const,
          }))
      : (product.images ?? [])
          .filter(Boolean)
          .map((src) => ({ url: toAbsoluteUrl(src), source: "shopify" as const }));

  const centsAmount = product.variants?.[0]?.price ?? product.price;

  return {
    images,
    shopMeta,
    productData: {
      title: product.title,
      brand: product.vendor,
      description: product.description ? stripHtmlTags(product.description) : undefined,
      price: centsAmount != null ? { amount: centsAmount / 100, currency: shopCurrency ?? "" } : undefined,
      options: (product.options ?? []).map((o) => o.name).filter((n): n is string => Boolean(n)),
    },
  };
}

/**
 * 🔴🔴 WU-075 — **최종 도착 URL 을 같이 돌려준다.**
 *
 * `fetch` 는 **이미 리다이렉트를 따라간다**(기본값 `redirect: "follow"`). 그런데
 * 기존 `fetchPlainHtml` 은 `response.url` 을 **버렸다.** 그래서 호출부가
 * 「`/products/X` 를 요청했는데 **홈이 왔다**」를 구분할 **수단이 없었다.**
 *
 * 🔴 실측(WU-074): CEO 가 「404」라고 판정한 4건이 **전부 HTTP 200** 이었고,
 *    비상품 6건은 최종 경로가 **정확히 `/`** 였다. `!response.ok` 가드는
 *    soft-404 에 구조적으로 무력하다.
 *
 * 🟢 **추가 HTTP 0** — 같은 응답에서 한 칸을 더 읽을 뿐이다.
 * 🔴 여기서 «판별» 하지 않는다. 이 함수는 받아오기만 하고, 상품 여부는
 *    `product-url-facts.ts` 가 `classifyUrlShape` 로 정한다(규칙 소유자를 늘리지 않는다).
 */
export type PlainHtmlFetchOutcome =
  | { ok: true; html: string; finalUrl: string }
  /**
   * 🔴 `reason` 은 **지어내지 않는다** — 아래 두 실패 경로가 **이미 계산해서 로그로만
   *    버리던 그 값** 이다(`HTTP_429` · `HTTP_404` · `TimeoutError` · undici code).
   */
  | { ok: false; reason: string };

/**
 * 🔵🔵🔵 범용 MI — **실패 사유를 «돌려준다».** (추가 HTTP 0 · 새 값 0)
 *
 * 🔴🔴 **왜 필요했나**(실측 · 분모 22 · 호스트 12곳): PLAIN_HTML 수집 실패 14건 중
 *    **HTTP_429 가 12 · TimeoutError 2** 다. 그런데 호출부가 받는 것은 `null` 하나뿐이라
 *    `UNREACHABLE` 로 뭉개졌다 — 「그 판매처가 **우리를 막는다**(4xx)」와 「우리가
 *    **닿지 못했다**(타임아웃·DNS)」가 **같은 글자** 가 된다(WU-105 가 이미 관측한 자리).
 *
 * 🟢 **값을 만드는 작업이 아니라 「버리는 것을 멈추는」 작업이다** — 사유는
 *    `recordPlainHtmlFailure` 가 **이미** 만들고 있었고 `console.warn` 으로만 나갔다.
 *    (운영 로그는 CTO 가 과거 이력을 꺼낼 수 없다 — `vercel logs` 는 라이브 테일이다.)
 *
 * 🔴 **정책은 한 글자도 바꾸지 않았다** — UA 하나·고정 · `FETCH_TIMEOUT_MS` 10000 ·
 *    재시도 추가 0 · 429 우회 0 · 실패는 **그대로 실패** 다(`ok: false`).
 * 🔴 여기서 «판별» 하지 않는다(상품 여부는 `product-url-facts.ts` 소관 · 규칙 owner 불변).
 */
export async function fetchPlainHtmlWithFinalUrlDetailed(
  url: string,
): Promise<PlainHtmlFetchOutcome> {
  try {
    const response = await fetchWithDomainRateLimit(url, {
      /**
       * 🔵 SEARCH-SINGLE-01(CPO 2026-12-23) — **일반 브라우저 요청 헤더** 를 같이 보낸다.
       *    실측: posty.kr 상품 페이지는 `Accept-Language` 가 없으면 **200 + 빈 본문** 을 준다 ⟹
       *    검색이 찾아온 동일상품 후보(B226AC009 2건)가 「상품 정보 없음(NO_FACTS)」으로 Identity 앞에서 사라졌다.
       * 🟢 값은 이 저장소의 다른 HTML 수집기(`direct-html-fetch` · `universal-extractor`)와 **같다**.
       * 🔴 차단 우회가 아니다 — UA 는 하나·고정 그대로, 재시도·쿠키·보안 확인 처리 0.
       */
      headers: {
        "User-Agent": CHROME_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      const reason = `HTTP_${response.status}`;
      recordPlainHtmlFailure(url, reason);
      return { ok: false, reason };
    }
    const html = await response.text();
    // 🔴 `response.url` 이 빈 문자열인 구현도 있다. 그때는 요청 URL 로 둔다 —
    //    「모른다」를 「다른 곳에 도착했다」로 읽지 않는다.
    return { ok: true, html, finalUrl: response.url || url };
  } catch (error) {
    /**
     * 🔴 **예외 «종류» 를 보존한다.** `TypeError: fetch failed` 는 DNS 실패·연결 거부·
     *    타임아웃이 **전부 같은 문구** 라 문구로 가르지 않는다(WU-084 가 적어 둔 함정).
     *    `cause.code`(undici) → `name`(`TimeoutError`) 순으로 읽는다.
     */
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
    const name = (error as { name?: unknown } | null)?.name;
    const reason =
      typeof cause === "string" ? cause : typeof name === "string" ? name : "UNKNOWN_ERROR";
    recordPlainHtmlFailure(url, reason);
    return { ok: false, reason };
  }
}

/**
 * 🔴 **fetch 규칙의 owner 는 위 `…Detailed` 하나다.** 이 함수는 기존 호출부
 *    (site-strategy · 브랜드 회수 · 라이브 하니스 여럿)를 위해 **모양만 맞춰 주는
 *    얇은 껍데기** 다 — WU-075 가 `fetchPlainHtml` 에 쓴 그 패턴이다.
 *    🔴 여기에 헤더·타임아웃·상태코드 규칙을 **다시 적지 않는다**(둘로 갈리면
 *       한쪽만 고쳐져 조용히 달라진다).
 */
export async function fetchPlainHtmlWithFinalUrl(
  url: string,
): Promise<{ html: string; finalUrl: string } | null> {
  const outcome = await fetchPlainHtmlWithFinalUrlDetailed(url);
  return outcome.ok ? { html: outcome.html, finalUrl: outcome.finalUrl } : null;
}

/**
 * 🔵🔵🔵 CASE-01 실행단위 4 — **`UNREACHABLE` 이 «왜» 났는지 보존한다.**
 *
 * 🔴🔴 **실측으로 확정된 사실**(AC033 · 2026-11-18): `global.trenbe.com` 은 이 파일의
 *    `CHROME_UA` 를 보내면 **HTTP 429** 를 돌려준다(UA 없이는 **200 · 690KB · 582ms**).
 *    그러면 도메인 limiter 가 429 backoff 재시도를 반복하고(실측 **65초**) 끝내
 *    `!response.ok` 로 `null` 이 되어 호출부가 **`UNREACHABLE`** 을 적는다.
 *    ⟹ 그 상품은 **국내 상세 URL · 품번 · JSON-LD 를 다 갖고도** MI 판정에 **도달하지
 *       못했다.** 그런데 「닿지 못했다」로만 적혀 **원인을 볼 수 없었다** — WU-105 가
 *       「`UNREACHABLE` 은 거부(4xx)와 미도달을 뭉갠다」로 이미 관측한 그 자리다.
 *
 * 🔴 **하지 않은 것 — UA 를 바꿔 429 를 피하지 않는다.** 그것은 접근 차단 «우회» 이고
 *    제품 정책 결정 사안이다(CTO 가 임의로 열지 않는다 · 포털 약관 메모와 같은 축).
 * 🔴 **`status` union 을 바꾸지 않는다** — 소비자 영향 0. 「이름만 바꿔 완료」 금지.
 * 🔴 **재시도를 늘리지도 타임아웃을 늘리지도 않는다** — 실패는 그대로 실패다.
 * 🔴 로그에 **URL 원문 · 인증정보 · 개인정보를 넣지 않는다** — **host 와 사유** 까지다.
 * 🟢 **임시 계측이 아니다** — WU-141-R1 이 같은 이유로 「실패 사유를 더는 삼키지
 *    않는다」를 영구 코드로 남겼다(그 전까지 쓰기 실패가 조용히 살아 있었다).
 */
function recordPlainHtmlFailure(url: string, reason: string): void {
  let host = "(unparsed)";
  try {
    host = new URL(url).hostname;
  } catch {
    /* 🔴 못 파싱해도 **조용히 버리지 않는다** — 사유는 남긴다. */
  }
  console.warn(`[PLAIN-HTML-FAIL] ${JSON.stringify({ host, reason })}`);
}

/**
 * Playwright 없이 plain fetch로만 HTML을 가져온다 — 통화처럼 Shopify JSON에
 * 빠져 있는 필드를 JSON-LD/OpenGraph 메타에서 보강할 때만 쓰는 best-effort 헬퍼다.
 *
 * 🔴 fetch 규칙의 owner 는 위 `fetchPlainHtmlWithFinalUrl` **하나** 다. 이 함수는
 *    기존 호출부(site-strategy)를 위해 HTML 만 꺼내 주는 **얇은 껍데기** 다 —
 *    헤더/타임아웃/상태코드 규칙이 둘로 갈리면 한쪽만 고쳐져 조용히 달라진다.
 */
export async function fetchPlainHtml(url: string): Promise<string | null> {
  return (await fetchPlainHtmlWithFinalUrl(url))?.html ?? null;
}
