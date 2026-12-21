import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractOfferAvailability, normalizeAvailability } from "@commerce/crawler/src/comparison-search/offer-availability";
import { soldOutFromAvailability } from "../overseas-sourcing-cost";

/**
 * 🔵 KIDS MI SPRINT 14 — 저장된 HTML 에서 schema.org Product/Offer 재고 근거 복원(추가 HTTP 0).
 * 성공 기준: 「availability 문자열을 몇 개 찾았나」가 아니라 «이 상품에 연결된 Offer» 의 재고를 얼마나 정확히 복원했나.
 */
const REPO = join(__dirname, "../../../../../../../..");
const T = "2026-12-17T00:00:00.000Z";
const ex = (html: string, target: { url?: string | null; sku?: string | null } = {}) => extractOfferAvailability(html, { ...target, observedAt: T });
const ld = (o: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body></body></html>`;
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** 🔵 SPRINT 14 조사에서 쓴 저장 HTML 24개와 같은 집합(23 명시 + 나머지 littleluna 검색 페이지 1 — 영구 제외 브랜드 가드 때문에 파일명을 쓰지 않는다). */
const STORED_23 = [
  "apps/admin/src/app/api/price-history/_lib/__tests__/fixtures/browser-fallback-03-farfetch.html",
  "packages/crawler/src/__tests__/fixtures/foretforet-shopdetail-10226592.html",
  "packages/crawler/src/__tests__/fixtures/littleluna-product-4117-head.html",
  "packages/crawler/src/__tests__/fixtures/littleluna-product-4118-head.html",
  "packages/crawler/src/__tests__/fixtures/littleluna-product-4119-head.html",
  "packages/crawler/src/__tests__/fixtures/littleluna-product-4120-head.html",
  "packages/crawler/src/__tests__/fixtures/littleluna-search-only-choco.html",
  "packages/crawler/src/__tests__/fixtures/looxloo-search-bobo.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430632-fr.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430632-kr.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430632-product.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430632-redirect.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430651-fr.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430651-kr.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430700-product.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430701-product.html",
  "packages/crawler/src/__tests__/fixtures/smallable-430705-fr.html",
  "packages/crawler/src/__tests__/fixtures/tennis-warehouse-magro-offers.html",
  "packages/crawler/src/comparison-search/__tests__/fixtures/foretforet-jasmina-0300.html",
  "packages/crawler/src/comparison-search/__tests__/fixtures/skysport-search.html",
  "packages/crawler/src/site-strategies/__tests__/fixtures/lillamode-product.html",
  "packages/crawler/src/site-strategies/__tests__/fixtures/lojadada-product.html",
  "packages/crawler/src/strategies/__tests__/fixtures/tennis-warehouse-product.html"
];
function storedHtml(): string[] {
  const dir = "packages/crawler/src/__tests__/fixtures";
  const extra = readdirSync(join(REPO, dir)).filter((n) => /^littleluna-.+-search\.html$/.test(n) && !STORED_23.some((x) => x.endsWith(`/${n}`))).map((n) => `${dir}/${n}`);
  return [...STORED_23, ...extra];
}

describe("SPRINT 14 — 저장 HTML 24개 오프라인 복원", () => {
  const files = storedHtml();
  const results = files.map((f) => ({ f: f.replace(/.*\//, ""), e: ex(readFileSync(join(REPO, f), "utf8")) }));
  const by = (s: string) => results.filter((r) => r.e.status === s).map((r) => r.f);

  it("24개 중 상품 연결 + 재고 판정 16 · UNKNOWN 8(오탐 0)", () => {
    expect(files).toHaveLength(24);
    expect(by("IN_STOCK")).toHaveLength(16);
    expect(by("OUT_OF_STOCK")).toHaveLength(0);
    expect(by("UNKNOWN")).toHaveLength(8);
    /** 🔴 검색 결과 페이지는 단 하나도 재고 근거를 내지 않는다(페이지 전체 문자열 검색 금지의 증거). */
    for (const r of results.filter((x) => /search/.test(x.f))) expect(r.e.status).toBe("UNKNOWN");
  });

  it("UNKNOWN 8건의 사유 — 검색/리다이렉트/조각은 Product 없음 · 관련상품 섞인 페이지는 AMBIGUOUS", () => {
    const reasons = Object.fromEntries(results.filter((r) => r.e.status === "UNKNOWN").map((r) => [r.f, r.e.reason]));
    expect(reasons["lojadada-product.html"]).toBe("AMBIGUOUS_PRODUCT");
    expect(reasons["foretforet-shopdetail-10226592.html"]).toBe("NO_PRODUCT");
    expect(reasons["looxloo-search-bobo.html"]).toBe("NO_PRODUCT");
    expect(reasons["skysport-search.html"]).toBe("NO_PRODUCT");
  });

  it("판정된 16건은 전부 단일 Product 연결 · 출처 보존(JSON-LD 14 · microdata 2) · 원본 값 보존", () => {
    const linked = results.filter((r) => r.e.status !== "UNKNOWN");
    expect(new Set(linked.map((r) => r.e.link))).toEqual(new Set(["SINGLE_PRODUCT"]));
    const prov = linked.reduce<Record<string, number>>((o, r) => ((o[r.e.provenance!] = (o[r.e.provenance!] ?? 0) + 1), o), {});
    expect(prov).toEqual({ JSON_LD: 14, MICRODATA: 2 });
    for (const r of linked) {
      expect(r.e.rawValues.length).toBeGreaterThan(0);
      expect(r.e.observedAt).toBe(T);
      expect(r.e.scope).toBe("PRODUCT_ANY_OFFER");
    }
  });

  it("옵션 섞인 페이지(littleluna 4118·4120: InStock+OutOfStock) — 상품 단위 판매중 · 원본에 품절 옵션이 남는다", () => {
    for (const f of ["littleluna-product-4118-head.html", "littleluna-product-4120-head.html"]) {
      const r = results.find((x) => x.f === f)!;
      expect(r.e.status).toBe("IN_STOCK");
      expect(r.e.rawValues).toContain("https://schema.org/OutOfStock");
    }
  });
});

describe("SPRINT 14 — 규칙 단위", () => {
  it("값 정규화", () => {
    expect(normalizeAvailability("https://schema.org/InStock")).toBe("IN_STOCK");
    expect(normalizeAvailability("http://schema.org/OutOfStock")).toBe("OUT_OF_STOCK");
    expect(normalizeAvailability("SoldOut")).toBe("OUT_OF_STOCK");
    expect(normalizeAvailability("https://schema.org/Discontinued")).toBe("OUT_OF_STOCK");
    for (const v of ["PreOrder", "LimitedAvailability", "BackOrder", "", null]) expect(normalizeAvailability(v)).toBe("UNKNOWN");
  });

  it("전 Offer 품절 → OUT_OF_STOCK · 하나라도 해석 불가면 UNKNOWN", () => {
    const p = (avs: string[]) => ld({ "@context": "https://schema.org", "@type": "Product", offers: avs.map((a) => ({ "@type": "Offer", availability: a })) });
    expect(ex(p(["OutOfStock", "SoldOut"])).status).toBe("OUT_OF_STOCK");
    expect(ex(p(["OutOfStock", "PreOrder"])).status).toBe("UNKNOWN");
  });

  it("SKU 지정 — 일치 Offer 만 본다 · 불일치는 UNKNOWN(옵션을 섞지 않는다)", () => {
    const html = ld({ "@type": "Product", offers: [{ "@type": "Offer", sku: "A-S", availability: "OutOfStock" }, { "@type": "Offer", sku: "A-M", availability: "InStock" }] });
    expect(ex(html, { sku: "A-S" })).toMatchObject({ status: "OUT_OF_STOCK", scope: "VARIANT_SKU", matchedSku: "A-S" });
    expect(ex(html, { sku: "A-XL" })).toMatchObject({ status: "UNKNOWN", reason: "SKU_MISMATCH" });
    expect(ex(html)).toMatchObject({ status: "IN_STOCK", scope: "PRODUCT_ANY_OFFER" });
  });

  it("Product 여럿 — URL 로 연결되면 그 Product · 못 하면 AMBIGUOUS(다른 상품 Offer 를 쓰지 않는다)", () => {
    const html = ld([
      { "@type": "Product", url: "https://shop.test/products/a", offers: { "@type": "Offer", availability: "OutOfStock" } },
      { "@type": "Product", url: "https://shop.test/products/b", offers: { "@type": "Offer", availability: "InStock" } },
    ]);
    expect(ex(html, { url: "https://shop.test/products/a?variant=1" })).toMatchObject({ status: "OUT_OF_STOCK", link: "URL_MATCH" });
    expect(ex(html, { url: "https://shop.test/products/zzz" })).toMatchObject({ status: "UNKNOWN", link: "AMBIGUOUS" });
    expect(ex(html)).toMatchObject({ status: "UNKNOWN", link: "AMBIGUOUS" });
  });

  it("ProductGroup 은 변형을 묶은 하나의 상품 · AggregateOffer 를 편다", () => {
    const html = ld({ "@type": "ProductGroup", hasVariant: [{ "@type": "Product", sku: "V1", offers: { "@type": "Offer", availability: "OutOfStock" } }, { "@type": "Product", sku: "V2", offers: { "@type": "Offer", availability: "InStock" } }] });
    expect(ex(html, { sku: "V1" })).toMatchObject({ status: "OUT_OF_STOCK", matchedSku: "V1" });
    const agg = ld({ "@type": "Product", offers: { "@type": "AggregateOffer", offers: [{ "@type": "Offer", availability: "InStock" }] } });
    expect(ex(agg).status).toBe("IN_STOCK");
  });

  it("Product 밖의 availability 문자열은 근거가 아니다 · 깨진 JSON-LD 도 아니다", () => {
    expect(ex(`<script>var x = {"availability":"https://schema.org/InStock"}</script>`)).toMatchObject({ status: "UNKNOWN", link: "NO_PRODUCT" });
    expect(ex(`<script type="application/ld+json">{"@type":"Product", broken</script>`)).toMatchObject({ status: "UNKNOWN", link: "NO_PRODUCT" });
    expect(ex(ld({ "@type": "Organization", offers: { availability: "InStock" } })).status).toBe("UNKNOWN");
  });

  it("microdata — Product 하나일 때만 · 둘 이상은 AMBIGUOUS", () => {
    const one = `<div itemscope itemtype="https://schema.org/Product"><div itemprop="offers" itemscope itemtype="https://schema.org/Offer"><link itemprop="availability" href="https://schema.org/OutOfStock"/></div></div>`;
    expect(ex(one)).toMatchObject({ status: "OUT_OF_STOCK", provenance: "MICRODATA" });
    expect(ex(one + one).link).toBe("AMBIGUOUS");
  });
});

describe("SPRINT 14 — 배선 경계", () => {
  const FACTS = strip(readFileSync(join(REPO, "packages/crawler/src/comparison-search/product-url-facts.ts"), "utf8"));
  const MI = strip(readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8"));

  it("수량 근거 우선 · HTML 근거는 null 일 때만 · UNKNOWN 은 null", () => {
    /** 🔴 WEEK-CLOSE(CPO 2026-12-21) 재고 정책으로 의미가 바뀌었다 — 수량 우선 · HTML 보조는 그대로이고, 상품 단위 «판매중» 은 원상품 사이즈가 있으면 사이즈 미확인(null)이 된다. */
    expect(MI).toContain("const productLevel = e.soldOut ?? soldOutFromAvailability(e.availabilityEvidence);");
    expect(MI).toContain("productLevel === false && originSizeList.length > 0 ? null : productLevel");
    expect(soldOutFromAvailability({ status: "IN_STOCK" })).toBe(false);
    expect(soldOutFromAvailability({ status: "OUT_OF_STOCK" })).toBe(true);
    expect(soldOutFromAvailability({ status: "UNKNOWN" })).toBeNull();
    expect(soldOutFromAvailability(null)).toBeNull();
  });

  it("후보 수집은 `soldOut` 을 HTML 근거로 세우지 않는다 — 국내 가격 집계(soldOut 필터) 불변", () => {
    expect(FACTS).toContain("extractOfferAvailability(html, { url: crawlerUrl, sku: null, observedAt: new Date().toISOString() })");
    expect(FACTS).toContain('(a.status === "UNKNOWN" ? {} : { availabilityEvidence: a })');
    expect(FACTS).not.toMatch(/soldOut:\s*a\.status/);
    /** 🔴 Shopify JSON 경로는 HTML 을 받지 않는다 — 추가 요청 0(이번 승인 범위 밖). */
    expect(FACTS.split("extractOfferAvailability(").length - 1).toBe(1);
  });
});
