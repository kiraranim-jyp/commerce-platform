import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ProductEvidence, ProductFacts, ProductIdentityDna } from "@commerce/shared";
import {
  attachPageEvidence,
  attachProductEvidence,
  extractOptionEvidence,
  extractPageEvidence,
  mergeProductEvidence,
  resolveEvidenceStatus,
} from "@commerce/crawler/src/comparison-search/product-evidence";
import { originFactsFromIdentityDna } from "@commerce/crawler/src/comparison-search/origin-facts";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-D — **공통 페이지 Evidence**(원상품·후보 같은 추출기)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 판정 입력이 아니다(계약 P2) · 기존 칸을 덮지 않는다(P3) · 상충은 지우지 않는다(AMBIGUOUS).
 * 🔴 snippet · AI 추정은 페이지 확인값이 아니다 · 변형 SKU 를 상품 품번과 섞지 않는다.
 * 🔴 fixture 는 실제 운영 페이지 구조를 흉내 낸 **합성 HTML** 이다(이 세션은 쇼핑몰 접속이 막혀 있다).
 */
const OBS = "2026-12-16T00:00:00.000Z";
const PAGE = `<!doctype html><html><head>
<title>[보보쇼즈] Hug Hairy Monster T-shirt B226AC009 | 도노키즈</title>
<meta property="og:title" content="[보보쇼즈] Hug Hairy Monster T-shirt B226AC009">
<meta property="og:description" content="Color : Off White · 100% organic cotton">
<meta name="description" content="보보쇼즈 키즈 티셔츠">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Hug Hairy Monster T-shirt","brand":{"@type":"Brand","name":"Bobo Choses"},"sku":"DK-00123","mpn":"","description":"Product code B226AC009. 100% organic cotton.","offers":{"@type":"Offer","price":"88000","priceCurrency":"KRW"}}</script>
<script type="application/json" id="product-data">{"product":{"vendor":"Bobo Choses","styleCode":"B226AC009"}}</script>
</head><body>
<nav aria-label="breadcrumb"><a href="/">홈</a><a href="/kids">키즈</a><a href="/kids/bobo">보보쇼즈</a></nav>
<h1>Hug Hairy Monster T-shirt</h1>
<img src="/a.jpg" alt="보보쇼즈 Hug Hairy Monster T-shirt off white">
<select name="size"><option>사이즈 선택</option><option>2Y</option><option>4Y</option><option>6Y</option></select>
</body></html>`;
const URL_ = "https://donokids.example.com/product/detail.html?product_no=123";

const values = (e: ProductEvidence | null | undefined, axis: keyof ProductEvidence) => (e?.[axis] ?? []).map((i) => i.value);

describe("4-D ① 추출 영역 — title·H1·og·meta·JSON-LD·breadcrumb·img alt·embedded JSON·옵션·URL", () => {
  const r = extractPageEvidence({ html: PAGE, url: URL_ });
  const ev = r.evidence!;

  it("E-1 제목 계열 셋(HTML_TITLE·OG_TITLE·H1)이 각자 위치로 남는다", () => {
    const locs = (ev.PRODUCT_NAME ?? []).map((i) => i.location);
    expect(locs).toEqual(expect.arrayContaining(["HTML_TITLE", "OG_TITLE", "H1", "JSON_LD"]));
    for (const i of ev.PRODUCT_NAME ?? []) {
      expect(i.origin).toBe("PAGE");
      expect(i.method).toBeTruthy();
      /** 🔴 항목별 시각 칸 없음(계약 uied02 A-3) — 시각은 수집 스냅샷에 하나. */
      expect("observedAt" in i).toBe(false);
    }
  });
  it("E-2 브랜드 — 제목 alias · JSON-LD · 내장 JSON · breadcrumb · img alt 출처가 갈린다", () => {
    const byLoc = new Set((ev.BRAND ?? []).map((i) => i.location));
    for (const loc of ["HTML_TITLE", "JSON_LD", "EMBEDDED_JSON", "BREADCRUMB", "IMAGE_ALT"]) expect(byLoc.has(loc as never)).toBe(true);
    expect(values(ev, "BRAND")).toContain("Bobo Choses");
  });
  it("E-3 품번 — 제목·JSON-LD 설명·내장 JSON 의 승인 패턴만 MODEL_CODE", () => {
    expect(values(ev, "MODEL_CODE")).toContain("B226AC009");
    const locs = new Set((ev.MODEL_CODE ?? []).map((i) => i.location));
    expect(locs.has("EMBEDDED_JSON")).toBe(true);
    expect(locs.has("JSON_LD")).toBe(true);
  });
  it("E-4 🔴 판매처 sku(DK-00123)는 OPTION_SKU 로만 — MODEL_CODE 로 섞지 않는다", () => {
    expect(values(ev, "OPTION_SKU")).toContain("DK-00123");
    expect(values(ev, "MODEL_CODE")).not.toContain("DK-00123");
  });
  it("E-5 breadcrumb → CATEGORY 경로 · AUDIENCE(KIDS)", () => {
    expect(values(ev, "CATEGORY")).toEqual(expect.arrayContaining(["키즈", "보보쇼즈"]));
    expect(values(ev, "AUDIENCE")).toContain("KIDS");
  });
  it("E-6 옵션 → SIZE 목록(선택 안내 문구는 버린다)", () => {
    expect(values(ev, "SIZE")).toEqual(["2Y", "4Y", "6Y"]);
  });
  it("E-7 소재 · 색상 라벨(og:description)", () => {
    expect(values(ev, "MATERIAL").length).toBeGreaterThan(0);
    expect(values(ev, "COLOR").length).toBeGreaterThan(0);
  });
  it("E-8 JSON-LD 에 mpn «자리» 가 있으면 슬롯으로 기록된다(값을 못 읽어도)", () => {
    expect(r.slots).toContain("MODEL_CODE");
  });
});

describe("4-D ② 속성 상태 — 실제 페이지 · snippet · AI · 수집 실패 · 자리 없음 · 미추출 · 상충", () => {
  it("S-1 받은 페이지 · 값 하나 → PRESENT_AND_CAPTURED", () => {
    const st = resolveEvidenceStatus({ BRAND: [{ value: "Bobo Choses", source: "TITLE", origin: "PAGE" }] }, { fetched: true });
    expect(st.BRAND).toBe("PRESENT_AND_CAPTURED");
  });
  it("S-2 🔴 서로 다른 브랜드 둘 → AMBIGUOUS · 둘 다 보존(지우지 않는다)", () => {
    const html = `<title>보보쇼즈 티셔츠</title><meta property="product:brand" content="Other Brand">`;
    const r = extractPageEvidence({ html });
    const st = resolveEvidenceStatus(r.evidence, { fetched: true, slots: r.slots });
    expect(st.BRAND).toBe("AMBIGUOUS");
    expect(values(r.evidence, "BRAND")).toEqual(expect.arrayContaining(["Bobo Choses", "Other Brand"]));
  });
  it("S-3 🔴 페이지를 못 받음 → NOT_FETCHED(「없다」가 아니다)", () => {
    expect(resolveEvidenceStatus(null, { fetched: false }).BRAND).toBe("NOT_FETCHED");
  });
  it("S-4 🔴 snippet 에서만 → SNIPPET_ONLY · AI 추정만 → AI_ESTIMATED (페이지 확인값으로 세지 않는다)", () => {
    const snip = resolveEvidenceStatus({ MODEL_CODE: [{ value: "B226AC009", source: "DESCRIPTION", origin: "SEARCH_SNIPPET" }] }, { fetched: true });
    expect(snip.MODEL_CODE).toBe("SNIPPET_ONLY");
    const ai = resolveEvidenceStatus({ MODEL_CODE: [{ value: "B226AC009", source: "DESCRIPTION", origin: "AI_ESTIMATE" }] }, { fetched: false });
    expect(ai.MODEL_CODE).toBe("AI_ESTIMATED");
  });
  it("S-5 받은 페이지에 자리 자체가 없음 → SOURCE_ABSENT · 자리는 있는데 못 읽음 → COLLECTOR_MISSED", () => {
    expect(resolveEvidenceStatus({}, { fetched: true }).MODEL_CODE).toBe("SOURCE_ABSENT");
    expect(resolveEvidenceStatus({}, { fetched: true, slots: ["MODEL_CODE"] }).MODEL_CODE).toBe("COLLECTOR_MISSED");
  });
  it("S-6 옵션 색상 여러 개는 상충이 아니다(변형 목록) · 사이즈 여러 개도", () => {
    const r = extractOptionEvidence({ options: [{ name: "Color", values: ["Red", "Blue"] }, { name: "Size", values: ["2Y", "4Y"] }] });
    const st = resolveEvidenceStatus(r.evidence, { fetched: true, slots: r.slots });
    expect(st.COLOR).toBe("PRESENT_AND_CAPTURED");
    expect(st.SIZE).toBe("PRESENT_AND_CAPTURED");
  });
  it("S-7 상품명 — 사이트 꼬리표 차이(포함 관계)는 같은 값", () => {
    const st = resolveEvidenceStatus(
      {
        PRODUCT_NAME: [
          { value: "Hug Hairy Monster T-shirt", source: "TITLE", origin: "PAGE", location: "H1" },
          { value: "Hug Hairy Monster T-shirt | 도노키즈", source: "TITLE", origin: "PAGE", location: "HTML_TITLE" },
        ],
      },
      { fetched: true },
    );
    expect(st.PRODUCT_NAME).toBe("PRESENT_AND_CAPTURED");
  });
});

describe("4-D ③ 계약 — 판정 입력 아님(P2) · 기존 칸 불변(P3) · 기존 항목 모양 불변", () => {
  const origin: ProductFacts = productFactsFromListing({ title: "Bobo Choses Hug Hairy Monster T-shirt B226AC009", url: "https://bobochoses.com/products/b226ac009", brand: "Bobo Choses" });
  const cand0 = productFactsFromListing({ title: "[보보쇼즈] Hug Hairy Monster T-shirt", url: URL_, brand: null });

  it("C-1 🔴 P3 — 페이지 증거를 붙여도 brand·brandModelCode·colorText·materialText·title 불변", () => {
    const base = attachProductEvidence(cand0);
    const withPage = attachPageEvidence(base, { result: extractPageEvidence({ html: PAGE, url: URL_ }), fetched: true });
    for (const k of ["brand", "brandModelCode", "colorText", "materialText", "title", "coreTitleTokens", "sellerSku"] as const) {
      expect(withPage[k]).toEqual(base[k]);
    }
    expect(withPage.evidenceStatus?.BRAND).toBeDefined();
  });
  it("C-2 🔴 P2 — 판정(compareCrossSellerProducts)이 증거·상태 유무와 무관하게 같다", () => {
    const base = attachProductEvidence(cand0);
    const withPage = attachPageEvidence(base, { result: extractPageEvidence({ html: PAGE, url: URL_ }), fetched: true });
    const a = compareCrossSellerProducts(origin, base);
    const b = compareCrossSellerProducts(origin, withPage);
    expect(b.verdict).toBe(a.verdict);
    expect(b.blockers).toEqual(a.blockers);
    expect(b.conflicts).toEqual(a.conflicts);
  });
  it("C-3 기존 추출기 항목은 합쳐도 앞에 그대로(모양 불변) · 같은 값은 중복으로 넣지 않는다", () => {
    const base = attachProductEvidence(cand0).evidence!;
    const merged = mergeProductEvidence(base, extractPageEvidence({ html: PAGE, url: URL_ }).evidence)!;
    for (const [axis, items] of Object.entries(base)) {
      expect((merged as Record<string, unknown[]>)[axis].slice(0, (items ?? []).length)).toEqual(items);
    }
  });
});

describe("4-D ④ 원상품 경로 — 같은 추출기 · 기록 있을 때만", () => {
  const dnaBase = {
    sourceUrl: "https://bobochoses.com/products/b226ac009",
    brand: { value: "Bobo Choses", confident: true },
    identifier: null,
    title: "Hug Hairy Monster T-shirt",
    coreTitleTokens: ["hug", "hairy", "monster"],
    color: null,
    category: null,
    representativeImageUrl: null,
    brandModelCode: "B226AC009",
    material: null,
    fit: null,
    ageRange: null,
    sizeRange: [],
    audienceSignals: [],
    urlSlug: "b226ac009",
    koreanTitle: null,
    imageUrls: [],
  } as unknown as ProductIdentityDna;

  it("O-1 페이지 증거 기록이 없으면 기존 결과 그대로(상태 칸 없음 — 지어내지 않는다)", () => {
    const f = originFactsFromIdentityDna(dnaBase);
    expect(f.evidenceStatus).toBeUndefined();
  });
  it("O-2 기록이 있으면 후보와 같은 함수로 합치고 상태를 단다", () => {
    const page = extractPageEvidence({ html: PAGE, url: dnaBase.sourceUrl });
    const f = originFactsFromIdentityDna({ ...dnaBase, pageEvidence: { evidence: page.evidence, slots: page.slots, observedAt: OBS } });
    expect(f.evidenceStatus?.MODEL_CODE).toBe("PRESENT_AND_CAPTURED");
    expect(f.brandModelCode).toBe("B226AC009");
  });
  it("O-3 배선 — 수집기 · canonical · DNA 가 pageEvidence 를 그대로 옮긴다(소스 계약)", () => {
    const root = join(__dirname, "../../../../../../../..");
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const ux = strip(readFileSync(join(root, "packages/crawler/src/universal-extractor.ts"), "utf8"));
    expect(ux).toContain("extractPageEvidence({ html, url })");
    const cp = strip(readFileSync(join(root, "apps/admin/src/app/api/pipeline/canonical-product.ts"), "utf8"));
    expect(cp).toContain("pageEvidence: productData.pageEvidence");
    const dna = strip(readFileSync(join(root, "packages/shared/src/product-identity-dna.ts"), "utf8"));
    expect(dna).toContain("pageEvidence: product.pageEvidence");
    const puf = strip(readFileSync(join(root, "packages/crawler/src/comparison-search/product-url-facts.ts"), "utf8"));
    expect(puf).toContain("extractPageEvidence({ html, url: finalUrl })");
    expect(puf).toContain("extractOptionEvidence({");
  });
});

describe("4-D ⑤ Shopify JSON 경로 — 옵션·변형 SKU", () => {
  it("J-1 변형 SKU 는 OPTION_SKU · 승인 패턴일 때만 MODEL_CODE(위치 OPTION)", () => {
    const r = extractOptionEvidence({ options: [{ name: "Size", values: ["2Y"] }], variantSkus: ["AAA1804922", "B226AC009-2Y"] });
    expect(values(r.evidence, "OPTION_SKU")).toEqual(["AAA1804922", "B226AC009-2Y"]);
    expect(values(r.evidence, "MODEL_CODE")).toEqual(["B226AC009"]);
    expect(r.evidence?.MODEL_CODE?.[0].location).toBe("OPTION");
  });
});
