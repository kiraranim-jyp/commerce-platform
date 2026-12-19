/**
 * 🔵 KIDS MI SPRINT 14 — 이미 받은 상품 HTML 에서 schema.org Product/Offer 의 재고 근거를 읽는다.
 *
 * 🔴 원칙(CPO 지시 2026-12-17)
 * - 페이지 어딘가의 `availability` 문자열을 재고로 쓰지 않는다 — **이 상품에 연결된 Product 의 Offer** 에서만 읽는다.
 * - Product 가 여럿이고 이 상품과 연결을 입증하지 못하면 UNKNOWN 이다.
 * - 원하는 SKU 가 주어졌는데 Offer 들의 SKU 가 모두 다르면 UNKNOWN 이다(옵션을 섞지 않는다).
 * - 값 규칙: InStock → IN_STOCK · OutOfStock/SoldOut/Discontinued → OUT_OF_STOCK · 그 외 → UNKNOWN.
 * - 「InStock」은 수량이 아니다 — 수량을 만들지 않는다. 결과는 **수집 시점의 근거** 다(현재 재고 아님).
 * - 추가 HTTP 0 · 순수 함수.
 */
export type OfferStockStatus = "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";

export type OfferAvailabilityLink =
  /** 페이지에 Product 가 하나뿐이다. */
  | "SINGLE_PRODUCT"
  /** 여러 Product 중 URL 이 이 상품과 같은 하나. */
  | "URL_MATCH"
  /** 여러 Product 중 SKU 가 이 상품과 같은 하나. */
  | "SKU_MATCH"
  /** Product 가 여럿인데 연결을 입증하지 못했다. */
  | "AMBIGUOUS"
  /** 구조화된 Product 가 없다. */
  | "NO_PRODUCT";

export interface OfferAvailabilityEvidence {
  status: OfferStockStatus;
  /** 상품 단위(어느 Offer 든) ↔ 지정 SKU 의 Offer. 판정할 수 없으면 null. */
  scope: "PRODUCT_ANY_OFFER" | "VARIANT_SKU" | null;
  provenance: "JSON_LD" | "MICRODATA" | null;
  link: OfferAvailabilityLink;
  /** 연결된 Product 의 Offer 들에서 읽은 원본 값(정규화 전 · 중복 제거). */
  rawValues: string[];
  /** 연결된 Product 의 Offer 수. */
  offerCount: number;
  /** VARIANT_SKU 일 때 일치한 SKU. */
  matchedSku: string | null;
  /** UNKNOWN 의 이유(사람이 읽는 코드). */
  reason: "OK" | "NO_PRODUCT" | "AMBIGUOUS_PRODUCT" | "NO_AVAILABILITY" | "SKU_MISMATCH" | "UNRECOGNIZED_VALUE";
  observedAt: string;
}

export interface OfferAvailabilityTarget {
  /** 이 상품의 페이지 URL(여러 Product 중 연결 근거). */
  url?: string | null;
  /** 원하는 옵션의 SKU(있을 때만 옵션 단위로 본다). */
  sku?: string | null;
  observedAt: string;
}

type Offer = { availability: string | null; sku: string | null; url: string | null };
type ProductNode = { sku: string | null; url: string | null; offers: Offer[] };

export function normalizeAvailability(raw: string | null | undefined): OfferStockStatus {
  if (!raw) return "UNKNOWN";
  const token = raw.trim().replace(/^https?:\/\/schema\.org\//i, "").replace(/^schema:/i, "").toLowerCase();
  if (token === "instock") return "IN_STOCK";
  if (token === "outofstock" || token === "soldout" || token === "discontinued") return "OUT_OF_STOCK";
  return "UNKNOWN";
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const types = (n: Record<string, unknown>): string[] => {
  const t = n["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string").map((x) => x.replace(/^.*[/#:]/, ""));
};
const pathOf = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    return new URL(u, "https://x.invalid").pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return null;
  }
};

function offersOf(raw: unknown): Offer[] {
  const out: Offer[] = [];
  const visit = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(visit);
    if (!o || typeof o !== "object") return;
    const n = o as Record<string, unknown>;
    if (types(n).includes("AggregateOffer") && n.offers) return visit(n.offers);
    out.push({ availability: str(n.availability), sku: str(n.sku), url: str(n.url) });
  };
  visit(raw);
  return out;
}

/** JSON-LD 의 Product 노드 목록. ProductGroup 은 변형을 묶어 «하나의 상품» 으로 본다. */
function jsonLdProducts(html: string): ProductNode[] {
  const products: ProductNode[] = [];
  const blocks = html.match(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (n["@graph"]) visit(n["@graph"]);
    const t = types(n);
    if (t.includes("ProductGroup")) {
      const variants = Array.isArray(n.hasVariant) ? (n.hasVariant as Record<string, unknown>[]) : [];
      const offers = [...offersOf(n.offers), ...variants.flatMap((v) => offersOf(v?.offers).map((o) => ({ ...o, sku: o.sku ?? str(v?.sku) })))];
      products.push({ sku: str(n.sku) ?? str(n.productGroupID), url: str(n.url), offers });
      return;
    }
    if (t.includes("Product")) products.push({ sku: str(n.sku), url: str(n.url) ?? str(n["@id"]), offers: offersOf(n.offers) });
  };
  for (const b of blocks) {
    const body = b.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
    try {
      visit(JSON.parse(body));
    } catch {
      /* 깨진 JSON-LD 는 근거가 아니다 — 건너뛴다. */
    }
  }
  return products;
}

const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"));
  return m ? m[1]!.trim() || null : null;
};

/** microdata — Product 범위가 정확히 하나일 때만 읽는다(둘 이상은 목록 · `extractMicrodataFromHtml` 과 같은 규칙). */
function microdataProduct(html: string): ProductNode | "MULTIPLE" | null {
  const scopes = html.match(/itemtype\s*=\s*["']https?:\/\/schema\.org\/Product["']/gi) ?? [];
  if (scopes.length === 0) return null;
  if (scopes.length > 1) return "MULTIPLE";
  const starts: number[] = [];
  const re = /<[^>]*itemprop\s*=\s*["']offers["'][^>]*>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) starts.push(m.index);
  const tagsIn = (seg: string, prop: string) => (seg.match(new RegExp(`<[^>]*itemprop\\s*=\\s*["']${prop}["'][^>]*>`, "gi")) ?? []);
  const valueOf = (tag: string) => attr(tag, "content") ?? attr(tag, "href");
  const offers: Offer[] = starts.map((s, i) => {
    const seg = html.slice(s, starts[i + 1] ?? html.length);
    const av = tagsIn(seg, "availability")[0];
    const sku = tagsIn(seg, "sku")[0];
    return { availability: av ? valueOf(av) : null, sku: sku ? valueOf(sku) : null, url: null };
  });
  return { sku: null, url: null, offers };
}

function decide(
  product: ProductNode,
  link: OfferAvailabilityLink,
  provenance: "JSON_LD" | "MICRODATA",
  target: OfferAvailabilityTarget,
): OfferAvailabilityEvidence {
  const rawValues = [...new Set(product.offers.map((o) => o.availability).filter((v): v is string => Boolean(v)))];
  const base = { provenance, link, rawValues, offerCount: product.offers.length, observedAt: target.observedAt };
  const withValue = product.offers.filter((o) => o.availability);
  if (withValue.length === 0) return { ...base, status: "UNKNOWN", scope: null, matchedSku: null, reason: "NO_AVAILABILITY" };

  const wantSku = target.sku?.trim().toLowerCase() || null;
  if (wantSku && withValue.some((o) => o.sku)) {
    const hit = withValue.find((o) => o.sku?.toLowerCase() === wantSku);
    if (!hit) return { ...base, status: "UNKNOWN", scope: null, matchedSku: null, reason: "SKU_MISMATCH" };
    const s = normalizeAvailability(hit.availability);
    return { ...base, status: s, scope: s === "UNKNOWN" ? null : "VARIANT_SKU", matchedSku: hit.sku, reason: s === "UNKNOWN" ? "UNRECOGNIZED_VALUE" : "OK" };
  }

  const states = withValue.map((o) => normalizeAvailability(o.availability));
  if (states.includes("IN_STOCK")) return { ...base, status: "IN_STOCK", scope: "PRODUCT_ANY_OFFER", matchedSku: null, reason: "OK" };
  /** 🔴 모든 Offer 가 확실히 품절일 때만 품절이다 — 하나라도 해석 불가면 UNKNOWN. */
  if (states.every((s) => s === "OUT_OF_STOCK")) return { ...base, status: "OUT_OF_STOCK", scope: "PRODUCT_ANY_OFFER", matchedSku: null, reason: "OK" };
  return { ...base, status: "UNKNOWN", scope: null, matchedSku: null, reason: "UNRECOGNIZED_VALUE" };
}

export function extractOfferAvailability(html: string, target: OfferAvailabilityTarget): OfferAvailabilityEvidence {
  const none = (link: OfferAvailabilityLink, reason: OfferAvailabilityEvidence["reason"], provenance: OfferAvailabilityEvidence["provenance"] = null): OfferAvailabilityEvidence => ({
    status: "UNKNOWN", scope: null, provenance, link, rawValues: [], offerCount: 0, matchedSku: null, reason, observedAt: target.observedAt,
  });

  const products = jsonLdProducts(html);
  if (products.length === 1) return decide(products[0]!, "SINGLE_PRODUCT", "JSON_LD", target);
  if (products.length > 1) {
    const wantPath = pathOf(target.url);
    const byUrl = wantPath ? products.filter((p) => pathOf(p.url) === wantPath || p.offers.some((o) => pathOf(o.url) === wantPath)) : [];
    if (byUrl.length === 1) return decide(byUrl[0]!, "URL_MATCH", "JSON_LD", target);
    const wantSku = target.sku?.trim().toLowerCase();
    const bySku = wantSku ? products.filter((p) => p.sku?.toLowerCase() === wantSku) : [];
    if (bySku.length === 1) return decide(bySku[0]!, "SKU_MATCH", "JSON_LD", target);
    return none("AMBIGUOUS", "AMBIGUOUS_PRODUCT", "JSON_LD");
  }

  const micro = microdataProduct(html);
  if (micro === "MULTIPLE") return none("AMBIGUOUS", "AMBIGUOUS_PRODUCT", "MICRODATA");
  if (micro) return decide(micro, "SINGLE_PRODUCT", "MICRODATA", target);
  return none("NO_PRODUCT", "NO_PRODUCT");
}
