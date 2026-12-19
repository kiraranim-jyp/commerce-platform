import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { EvidenceItem, ProductEvidence } from "@commerce/shared";
import { extractPageEvidence, resolveEvidenceStatus } from "@commerce/crawler/src/comparison-search/product-evidence";
import { brandFromHtml } from "@commerce/crawler/src/comparison-search/product-url-facts";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 C27-EVIDENCE-CLASSIFICATION-01 — 브랜드 근거의 «출처» 를 가른다(CPO 2026-12-16)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * CPO 결정: C27(beaumonde)의 SAME 회복 1건을 인정한다. 단 그 브랜드 근거는
 * **`PAGE_TITLE_ALIAS`**(상품명 자리의 등록 별칭)이고 **`PAGE_BRAND_FIELD`**(브랜드 칸)와 다르다.
 *
 * 🟢 새 필드·enum 을 만들지 않았다 — 기존 `EvidenceItem` 의 세 칸으로 이미 갈린다:
 * ```
 * PAGE_BRAND_FIELD   origin PAGE · location JSON_LD | META_BRAND | EMBEDDED_JSON
 * PAGE_TITLE_ALIAS   origin PAGE · location OG_TITLE | HTML_TITLE | H1 · method "alias:*"
 * SEARCH_SNIPPET     origin SEARCH_SNIPPET   (🔴 페이지 확인값 아님)
 * AI_ESTIMATE        origin AI_ESTIMATE      (🔴 페이지 확인값 아님)
 * ```
 * 그래서 이 파일의 `classifyBrandEvidence` 는 **읽기 전용 해석** 이고 운영 코드가 아니다.
 *
 * 🔴 지키는 것 — ① 빈 원본 브랜드를 제목 별칭으로 채우지 않는다
 *    ② 제목 기반 브랜드와 브랜드 칸을 섞지 않는다 ③ snippet/AI 를 페이지로 세지 않는다
 *    ④ 판정·SAME·가격 정책 변경 0(이 파일은 운영 동작을 바꾸지 않는다).
 */

type BrandEvidenceClass =
  | "PAGE_BRAND_FIELD"
  | "PAGE_TITLE_ALIAS"
  | "PAGE_OTHER"
  | "SEARCH_SNIPPET"
  | "AI_ESTIMATE"
  | "UNRECORDED";

const BRAND_FIELD_LOCATIONS = new Set(["JSON_LD", "META_BRAND", "EMBEDDED_JSON"]);
const TITLE_LOCATIONS = new Set(["OG_TITLE", "HTML_TITLE", "H1"]);

function classifyBrandEvidence(i: EvidenceItem): BrandEvidenceClass {
  if (i.origin === "SEARCH_SNIPPET") return "SEARCH_SNIPPET";
  if (i.origin === "AI_ESTIMATE") return "AI_ESTIMATE";
  if (i.origin !== "PAGE") return "UNRECORDED";
  const method = i.method ?? "";
  if (TITLE_LOCATIONS.has(i.location ?? "") && method.startsWith("alias:")) return "PAGE_TITLE_ALIAS";
  if (BRAND_FIELD_LOCATIONS.has(i.location ?? "") && !method.startsWith("alias:")) return "PAGE_BRAND_FIELD";
  return "PAGE_OTHER";
}

/** 🔴 추출 결과가 null 이면 그 자체로 실패다(값을 지어내지 않는다). */
function pageEvidence(html: string, url: string): ProductEvidence {
  const { evidence } = extractPageEvidence({ html, url });
  expect(evidence).not.toBeNull();
  return evidence as ProductEvidence;
}

const classesOf = (ev: ProductEvidence) => [...new Set((ev.BRAND ?? []).map(classifyBrandEvidence))].sort();

/** C27 의 실측 기록(STEP 4) — og:title 원문 그대로. */
const STEP4 = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../../../../../docs/identity-gt-master/STEP4-EVIDENCE.json"), "utf8"),
) as { rows: { domain: string; url: string; fields: Record<string, { state: string; collected: unknown; via: string | null }> }[] };
const keyOf = (url: string) => url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
/** 🔴 도메인으로 찾지 않는다 — beaumonde 행은 둘(목록 페이지 1 · C27 상품 페이지 1)이다. */
const C27_PAIR = ACTIVE_SAME05_PAIRS.find((p) => p.id === "C27")!;
const C27_ROW = STEP4.rows.find((r) => keyOf(r.url) === keyOf(C27_PAIR.url))!;
const C27_OG_TITLE = String(C27_ROW.fields.title!.collected);

/** 기록된 og:title «만» 으로 다시 세운 페이지(브랜드 칸 0). */
const C27_TITLE_ONLY_HTML = `<html><head><meta property="og:title" content="${C27_OG_TITLE}"></head><body></body></html>`;

describe("C27 근거 출처 분류 — PAGE_TITLE_ALIAS ↔ PAGE_BRAND_FIELD", () => {
  it("C-0 실측 기록: C27 브랜드는 브랜드 칸이 아니라 og:title 에서 왔다", () => {
    expect(C27_ROW.fields.brand!.state.startsWith("A")).toBe(true);
    expect(C27_ROW.fields.brand!.collected).toBe("Bobo Choses");
    /** 🔴 브랜드 칸 경로(shopify.vendor · jsonld.brand)가 아니다. */
    expect(C27_ROW.fields.brand!.via).toBeNull();
    expect(C27_ROW.fields.title!.via).toBe("og:title");
    expect(C27_OG_TITLE).toContain("보보쇼즈");
    expect(C27_OG_TITLE).toContain("B226AC010");
  });

  it("C-1 운영 추출기: C27 og:title 은 PAGE_TITLE_ALIAS 로만 잡히고 PAGE_BRAND_FIELD 는 0", () => {
    const evidence = pageEvidence(C27_TITLE_ONLY_HTML, C27_ROW.url);
    const brand = evidence.BRAND ?? [];
    expect(brand.length).toBeGreaterThan(0);
    expect(brand.every((i) => i.value === "Bobo Choses")).toBe(true);
    expect(classesOf(evidence)).toEqual(["PAGE_TITLE_ALIAS"]);
    expect(brand[0]).toMatchObject({ location: "OG_TITLE", method: "alias:og:title", origin: "PAGE" });
    /** 판정 입력(facts.brand) 생산자도 같은 값을 «제목 자리» 에서 읽는다. */
    expect(brandFromHtml(C27_TITLE_ONLY_HTML)).toBe("Bobo Choses");
  });

  it("C-2 브랜드 칸(JSON-LD · meta)은 PAGE_BRAND_FIELD 로만 잡힌다", () => {
    const jsonLd = `<html><head><script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Booty Ghosts T-shirt",
      brand: { "@type": "Brand", name: "Bobo Choses" },
    })}</script></head></html>`;
    expect(classesOf(pageEvidence(jsonLd, "https://x.test/p/1"))).toEqual(["PAGE_BRAND_FIELD"]);

    const metaBrand = `<html><head><meta property="og:brand" content="Bobo Choses"></head></html>`;
    const ev = pageEvidence(metaBrand, "https://x.test/p/2");
    expect(classesOf(ev)).toEqual(["PAGE_BRAND_FIELD"]);
    expect(ev.BRAND![0]).toMatchObject({ location: "META_BRAND", method: "meta:og:brand" });
  });

  it("C-3 둘 다 있으면 섞지 않고 «따로» 보존하며, 판정 입력은 브랜드 칸이 이긴다", () => {
    const both = `<html><head><meta property="og:title" content="${C27_OG_TITLE}"><meta property="og:brand" content="BOBO CHOSES"></head></html>`;
    const ev = pageEvidence(both, "https://x.test/p/3");
    expect(classesOf(ev)).toEqual(["PAGE_BRAND_FIELD", "PAGE_TITLE_ALIAS"]);
    const field = ev.BRAND!.filter((i) => classifyBrandEvidence(i) === "PAGE_BRAND_FIELD").map((i) => i.value);
    const alias = ev.BRAND!.filter((i) => classifyBrandEvidence(i) === "PAGE_TITLE_ALIAS").map((i) => i.value);
    expect(field).toEqual(["BOBO CHOSES"]);
    expect(alias).toEqual(["Bobo Choses"]);
    expect(brandFromHtml(both)).toBe("BOBO CHOSES");
  });

  it("C-4 snippet · AI 기원은 페이지 근거로 세지 않는다", () => {
    const snippet: ProductEvidence = { BRAND: [{ value: "Bobo Choses", source: "TITLE", origin: "SEARCH_SNIPPET" } as EvidenceItem] };
    const ai: ProductEvidence = { BRAND: [{ value: "Bobo Choses", source: "TITLE", origin: "AI_ESTIMATE" } as EvidenceItem] };
    expect(classesOf(snippet)).toEqual(["SEARCH_SNIPPET"]);
    expect(classesOf(ai)).toEqual(["AI_ESTIMATE"]);
    expect(resolveEvidenceStatus(snippet, { fetched: true }).BRAND).toBe("SNIPPET_ONLY");
    expect(resolveEvidenceStatus(ai, { fetched: true }).BRAND).toBe("AI_ESTIMATED");
    /** 대조: 같은 값이 페이지 제목 별칭이면 PRESENT 다. */
    const page = pageEvidence(C27_TITLE_ONLY_HTML, C27_ROW.url);
    expect(resolveEvidenceStatus(page, { fetched: true }).BRAND).toBe("PRESENT_AND_CAPTURED");
  });

  it("C-5 빈 원본 브랜드는 원본 제목의 별칭으로 채워지지 않는다(원본 공백 우회 0)", () => {
    const c27 = C27_PAIR;
    const originBase = SAME05_ORIGIN_FACTS.get(c27.searchId)!;
    const origin = { ...originBase, brand: null, title: `보보쇼즈 ${originBase.title}` };
    const cand = { ...c27.facts, brand: "Bobo Choses" };
    const cmp = compareCrossSellerProducts(origin, cand) as { blockers: { blocker: string }[] };
    expect(cmp.blockers.map((b) => b.blocker)).toContain("SOURCE_BRAND_UNCONFIRMED");
    expect(origin.brand).toBeNull();
  });
});
