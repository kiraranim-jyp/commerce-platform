import { fetchOnceWithDomainRateLimit } from "./rate-limit/domain-rate-limiter";
import { extractShopifyHandle } from "./shopify-product-json";

/**
 * 🔵🔵 KIDS MI SPRINT 16 — Shopify `/products/{handle}.js` 의 **변형별 재고 근거**.
 *
 * 왜 `.js` 인가(SPRINT 15 확정): 후보 경로가 받는 `/products/{handle}.json` 은 재고 수량을 싣지 않는
 * 매장이 많고 `available` 칸이 없다(`shopify-product-json.ts:78` 실측 기록). `.js` 는 변형마다
 * `available` 을 준다.
 *
 * 판정 규칙(CPO 확정 · 순서 고정)
 *   변형  ① backorder(`inventory_policy: "continue"`) → 판매중
 *        ② 수량(`inventory_quantity` 숫자) → >0 판매중 · ≤0 품절
 *        ③ ①② 가 있는데 `available` 이 어긋나면 → UNKNOWN(충돌)
 *        ④ ①② 가 없으면 `available` → true 판매중 · false 품절
 *        ⑤ 재고 추적이 «명시적으로» 꺼져 있고(`inventory_management: null`) `available: false` → UNKNOWN(해석 보류)
 *        ⑥ 값이 없거나 불리언이 아니면 UNKNOWN
 *   상품  판매중 변형 ≥1 → 판매중 · 전부 품절 → 품절 · 그 외 UNKNOWN
 *   사이즈 저장된 사이즈 문자열과 변형 옵션 값이 **정확히** 같은 변형이 **하나** 일 때만 연결.
 *         옵션 축이 1개가 아니면 전부 UNKNOWN(문자열 하나로 변형을 특정할 수 없다). 정규화·추정 매칭 없음.
 * 🔴 상품 단위 값을 사이즈로 넓히지 않는다 · 「현재 재고」가 아니라 «수집 당시» 근거다(`observedAt`).
 * 🔴 실패(HTTP 비정상 · 429 · 3xx · 빈 응답 · 파싱 실패 · 다른 상품)는 전부 UNKNOWN 이고 재시도하지 않는다.
 */
export type ShopifyStockState = "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
export type VariantStockBasis = "BACKORDER" | "QUANTITY" | "AVAILABLE" | "CONFLICT" | "UNTRACKED_UNAVAILABLE" | "MISSING";
export type ShopifyStockOutcome =
  | "OK"
  | "NOT_SHOPIFY_URL"
  | "RATE_LIMITED"
  | "REDIRECTED"
  | "HTTP_ERROR"
  | "NETWORK_ERROR"
  | "EMPTY"
  | "PARSE_ERROR"
  | "HANDLE_MISMATCH"
  | "NO_VARIANTS";

export interface VariantStock {
  id: number | null;
  options: string[];
  state: ShopifyStockState;
  basis: VariantStockBasis;
  /** 원본 `available` 값(불리언이 아니면 null). */
  rawAvailable: boolean | null;
}
export interface SizeStock {
  size: string;
  state: ShopifyStockState;
  link: "MATCHED" | "NO_MATCH" | "MULTIPLE_MATCH" | "MULTI_AXIS";
  variantId: number | null;
}
export interface ShopifyStockEvidence {
  source: "SHOPIFY_JS";
  /** 실제로 요청한 `.js` 주소. */
  requestUrl: string | null;
  observedAt: string;
  outcome: ShopifyStockOutcome;
  httpStatus: number | null;
  productState: ShopifyStockState;
  variants: VariantStock[];
  sizes: SizeStock[];
}

type RawVariant = {
  id?: unknown;
  option1?: unknown;
  option2?: unknown;
  option3?: unknown;
  options?: unknown;
  available?: unknown;
  inventory_management?: unknown;
  inventory_policy?: unknown;
  inventory_quantity?: unknown;
};

function variantOptions(v: RawVariant): string[] {
  if (Array.isArray(v.options)) return v.options.filter((x): x is string => typeof x === "string");
  return [v.option1, v.option2, v.option3].filter((x): x is string => typeof x === "string" && x !== "");
}

export function judgeVariantStock(v: RawVariant): Omit<VariantStock, "id" | "options"> {
  const rawAvailable = typeof v.available === "boolean" ? v.available : null;
  let known: { state: ShopifyStockState; basis: VariantStockBasis } | null = null;
  if (v.inventory_policy === "continue") known = { state: "IN_STOCK", basis: "BACKORDER" };
  else if (typeof v.inventory_quantity === "number" && Number.isFinite(v.inventory_quantity)) {
    known = { state: v.inventory_quantity > 0 ? "IN_STOCK" : "OUT_OF_STOCK", basis: "QUANTITY" };
  }
  if (known) {
    if (rawAvailable != null && rawAvailable !== (known.state === "IN_STOCK")) return { state: "UNKNOWN", basis: "CONFLICT", rawAvailable };
    return { ...known, rawAvailable };
  }
  if (rawAvailable == null) return { state: "UNKNOWN", basis: "MISSING", rawAvailable };
  if (rawAvailable === false && "inventory_management" in v && v.inventory_management === null) {
    return { state: "UNKNOWN", basis: "UNTRACKED_UNAVAILABLE", rawAvailable };
  }
  return { state: rawAvailable ? "IN_STOCK" : "OUT_OF_STOCK", basis: "AVAILABLE", rawAvailable };
}

export function productStockState(variants: readonly Pick<VariantStock, "state">[]): ShopifyStockState {
  if (variants.length === 0) return "UNKNOWN";
  if (variants.some((v) => v.state === "IN_STOCK")) return "IN_STOCK";
  if (variants.every((v) => v.state === "OUT_OF_STOCK")) return "OUT_OF_STOCK";
  return "UNKNOWN";
}

export function linkSizes(
  sizes: readonly string[] | null,
  variants: readonly VariantStock[],
  optionAxes: number,
): SizeStock[] {
  if (!sizes) return [];
  return sizes.map((size) => {
    if (optionAxes !== 1) return { size, state: "UNKNOWN", link: "MULTI_AXIS", variantId: null };
    const hits = variants.filter((v) => v.options.length === 1 && v.options[0] === size);
    if (hits.length === 0) return { size, state: "UNKNOWN", link: "NO_MATCH", variantId: null };
    if (hits.length > 1) return { size, state: "UNKNOWN", link: "MULTIPLE_MATCH", variantId: null };
    return { size, state: hits[0]!.state, link: "MATCHED", variantId: hits[0]!.id };
  });
}

const unknown = (
  base: Pick<ShopifyStockEvidence, "requestUrl" | "observedAt">,
  outcome: ShopifyStockOutcome,
  httpStatus: number | null = null,
): ShopifyStockEvidence => ({ source: "SHOPIFY_JS", ...base, outcome, httpStatus, productState: "UNKNOWN", variants: [], sizes: [] });

/** 응답 본문(파싱 전 문자열) → 근거. 네트워크 없음 · 순수. */
export function judgeShopifyJsStock(
  text: string,
  target: { requestUrl: string; expectedHandle: string; sizes: readonly string[] | null; observedAt: string; httpStatus?: number },
): ShopifyStockEvidence {
  const base = { requestUrl: target.requestUrl, observedAt: target.observedAt };
  const status = target.httpStatus ?? 200;
  if (text.trim() === "") return unknown(base, "EMPTY", status);
  let body: { handle?: unknown; options?: unknown; variants?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return unknown(base, "PARSE_ERROR", status);
  }
  if (!body || typeof body !== "object") return unknown(base, "PARSE_ERROR", status);
  /** 🔴 다른 상품으로 바뀐 응답(리다이렉트 등)에 이 후보의 재고를 붙이지 않는다. */
  if (body.handle !== target.expectedHandle) return unknown(base, "HANDLE_MISMATCH", status);
  const raw = Array.isArray(body.variants) ? (body.variants as RawVariant[]) : [];
  if (raw.length === 0) return unknown(base, "NO_VARIANTS", status);
  const variants: VariantStock[] = raw.map((v) => ({
    id: typeof v.id === "number" ? v.id : null,
    options: variantOptions(v),
    ...judgeVariantStock(v),
  }));
  const optionAxes = Array.isArray(body.options) ? body.options.length : Math.max(0, ...variants.map((v) => v.options.length));
  return {
    source: "SHOPIFY_JS",
    ...base,
    outcome: "OK",
    httpStatus: status,
    productState: productStockState(variants),
    variants,
    sizes: linkSizes(target.sizes, variants, optionAxes),
  };
}

export function shopifyJsUrlFor(productUrl: string): { requestUrl: string; handle: string } | null {
  let u: URL;
  try {
    u = new URL(productUrl);
  } catch {
    return null;
  }
  const handle = extractShopifyHandle(productUrl);
  if (!handle) return null;
  return { requestUrl: `${u.origin}/products/${handle}.js`, handle };
}

const FETCH_TIMEOUT_MS = 10000;

/** 리다이렉트 대상이 «`www.` 만 붙이거나 뗀 같은 호스트 · 같은 경로 · 같은 프로토콜» 이면 그 주소, 아니면 null. 순수. */
export function wwwOnlyRedirect(requestUrl: string, location: string | null): string | null {
  if (!location) return null;
  let from: URL;
  let to: URL;
  try {
    from = new URL(requestUrl);
    to = new URL(location, requestUrl);
  } catch {
    return null;
  }
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
  if (to.protocol !== "https:" || from.protocol !== "https:") return null;
  if (to.hostname.toLowerCase() === from.hostname.toLowerCase()) return null;
  if (bare(to.hostname) !== bare(from.hostname)) return null;
  if (to.pathname !== from.pathname || to.port !== from.port) return null;
  return `${to.origin}${to.pathname}`;
}
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/**
 * 후보 1개 · 요청 1회(재시도 0 · 리다이렉트 따라가지 않음 · `/meta.json` 0).
 * `fetchOnce` 는 테스트 주입용 — 기본은 SSRF·도메인 간격 가드를 지키는 단일 요청 경로.
 */
export async function fetchShopifyJsStock(
  productUrl: string,
  sizes: readonly string[] | null,
  observedAt: string,
  fetchOnce: (url: string, init: RequestInit) => Promise<Response> = fetchOnceWithDomainRateLimit,
): Promise<ShopifyStockEvidence> {
  const t = shopifyJsUrlFor(productUrl);
  if (!t) return unknown({ requestUrl: null, observedAt }, "NOT_SHOPIFY_URL");
  const base = { requestUrl: t.requestUrl, observedAt };
  let res: Response;
  try {
    res = await fetchOnce(t.requestUrl, {
      headers: { Accept: "application/json", "User-Agent": UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return unknown(base, "NETWORK_ERROR");
  }
  if (res.status === 429) return unknown(base, "RATE_LIMITED", 429);
  if (res.status >= 300 && res.status < 400) {
    /**
     * 🔵 P1-B E-3 — 같은 판매처의 `www.` 정규화 리다이렉트(경로 동일)만 «한 번» 따라간다.
     *    실측(2026-12-20): junioredition.com · thefrontshop.com `.js` 가 301 → `www.` 같은 경로.
     *    🔴 그 외(다른 호스트·다른 경로·두 번째 리다이렉트)는 그대로 REDIRECTED(UNKNOWN).
     */
    const next = wwwOnlyRedirect(t.requestUrl, res.headers.get("location"));
    if (!next) return unknown(base, "REDIRECTED", res.status);
    try {
      res = await fetchOnce(next, {
        headers: { Accept: "application/json", "User-Agent": UA },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      return unknown(base, "NETWORK_ERROR");
    }
    if (res.status === 429) return unknown(base, "RATE_LIMITED", 429);
    if (res.status >= 300 && res.status < 400) return unknown(base, "REDIRECTED", res.status);
  }
  if (!res.ok) return unknown(base, "HTTP_ERROR", res.status);
  let text: string;
  try {
    text = await res.text();
  } catch {
    return unknown(base, "NETWORK_ERROR", res.status);
  }
  return judgeShopifyJsStock(text, { requestUrl: t.requestUrl, expectedHandle: t.handle, sizes, observedAt, httpStatus: res.status });
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 ORIGIN-STOCK-JS-01(CPO 승인 2026-12-28) — 원본 상품 재고의 `.js` 보조 판정. 순수.
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 원본 재고는 `.json` 으로 판정한다(`shopifyVariantStockState`). 실측 — Shopify 매장 6곳이
 * `inventory_management:"shopify"` 는 주면서 `inventory_quantity` 를 «숨긴다» ⟹ 전부 UNKNOWN.
 * `.js` 는 변형별 `available` 을 준다. 그 둘을 «변형 id 로» 합쳐 기존 `judgeVariantStock` 에 넣는다.
 *
 * 🔴 지키는 것:
 *   ⒜ `.js` 응답이 «있다» 는 것만으로 판정하지 않는다 — outcome OK + 변형 판정이 필요하다
 *   ⒝ 옵션을 «지정» 했으면 그 변형 하나로만 답한다 — 다른 옵션의 재고를 빌려 오지 않는다
 *   ⒞ 변형 id 가 `.json` 과 맞지 않으면 그 변형은 UNKNOWN(옵션 불일치)
 *   ⒟ `.json` 이 «재고 추적 안 함»(inventory_management:null)이라 한 변형의 `available:false` 는
 *      품절이 아니다 — `judgeVariantStock` 의 UNTRACKED_UNAVAILABLE 이 UNKNOWN 으로 둔다
 *   ⒠ 결과는 true(판매 가능 확인) · false(품절 확인) · undefined(모른다) 셋뿐이다
 */
export type OriginJsStockReason =
  | "RESOLVED"
  | "JS_NOT_OK"
  | "VARIANT_NOT_FOUND"
  | "VARIANT_UNKNOWN"
  | "PRODUCT_UNKNOWN";

export function resolveOriginStockFromJs(
  evidence: ShopifyStockEvidence,
  jsonVariants: ReadonlyArray<{ id: number | null; inventory_management?: string | null; inventory_policy?: string | null }>,
  requestedVariantId: string | null,
): { available: boolean | undefined; reason: OriginJsStockReason } {
  if (evidence.outcome !== "OK") return { available: undefined, reason: "JS_NOT_OK" };
  const merged: VariantStock[] = evidence.variants.map((v) => {
    const jv = v.id == null ? undefined : jsonVariants.find((j) => j.id === v.id);
    if (!jv) return { ...v, state: "UNKNOWN" as const, basis: "MISSING" as const };
    const raw: RawVariant = { available: v.rawAvailable ?? undefined };
    if ("inventory_management" in jv) raw.inventory_management = jv.inventory_management;
    if ("inventory_policy" in jv) raw.inventory_policy = jv.inventory_policy;
    return { ...v, ...judgeVariantStock(raw) };
  });
  const toAvailable = (s: ShopifyStockState) => (s === "IN_STOCK" ? true : s === "OUT_OF_STOCK" ? false : undefined);
  if (requestedVariantId) {
    const hit = merged.find((v) => v.id != null && String(v.id) === requestedVariantId);
    if (!hit) return { available: undefined, reason: "VARIANT_NOT_FOUND" };
    const a = toAvailable(hit.state);
    return { available: a, reason: a === undefined ? "VARIANT_UNKNOWN" : "RESOLVED" };
  }
  const a = toAvailable(productStockState(merged));
  return { available: a, reason: a === undefined ? "PRODUCT_UNKNOWN" : "RESOLVED" };
}
