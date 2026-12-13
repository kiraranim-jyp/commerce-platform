/**
 * 🔵 MI-CANDIDATE-IDENTIFIER-EVIDENCE(CPO 승인 2026-12-13) — 후보 식별자를 출처별로 보존한다.
 * fixture = 실제 포레포레 Jasmina 0300 상세의 JSON-LD 블록(2026-12-13 수집).
 * 🔴 판정 입력이 아니다 — 보존만 증명한다.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractPageIdentifierEvidence, mergeIdentifierEvidence, titleCodeEvidence } from "../candidate-identifier-evidence";

const URL = "https://www.foretforet.com/shop/shopdetail.html?branduid=10274608";
const AT = "2026-12-13T00:00:00.000Z";
const html = readFileSync(resolve(__dirname, "fixtures/foretforet-jasmina-0300.html"), "utf8");

describe("A. 실제 포레포레 상세 — MPN 과 내부 SKU 를 다른 칸으로", () => {
  const ev = extractPageIdentifierEvidence(html, URL, AT);
  it("MPN = LM26KACOA0300CRM (JSONLD_PRODUCT.mpn)", () => {
    expect(ev.find((e) => e.kind === "CANDIDATE_PAGE_MPN")).toEqual({ kind: "CANDIDATE_PAGE_MPN", value: "LM26KACOA0300CRM", raw: "LM26KACOA0300CRM", sourceUrl: URL, method: "JSONLD_PRODUCT.mpn", observedAt: AT });
  });
  it("내부 SKU = 040000077813 · MPN 과 섞이지 않는다", () => {
    const sku = ev.filter((e) => e.kind === "CANDIDATE_PAGE_SKU");
    expect(sku.map((e) => e.value)).toEqual(["040000077813"]);
    expect(sku.some((e) => e.value === "LM26KACOA0300CRM")).toBe(false);
  });
  it("🔴 바코드는 페이지에 없으므로 만들지 않는다", () => {
    expect(ev.some((e) => e.kind === "CANDIDATE_PAGE_BARCODE")).toBe(false);
  });
});

describe("B. 제목 코드는 «제목 코드» 로만", () => {
  it("제목 끝 -CODE → CANDIDATE_TITLE_CODE", () => {
    const e = titleCodeEvidence("AW26[루이스미샤]자스미나 리버서블 코트 Cream Pink Sorrel - Cream Flower Beds-LM26KACOA0300CRM", URL, AT);
    expect(e).toMatchObject({ kind: "CANDIDATE_TITLE_CODE", value: "LM26KACOA0300CRM", method: "TITLE_TRAILING_CODE" });
  });
  it("코드가 없으면 null", () => expect(titleCodeEvidence("자스미나 코트", URL, AT)).toBeNull());
});

describe("C. 안전 조건", () => {
  const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  it("🔴 Product 노드가 둘이면(목록·추천 섞임) 아무것도 읽지 않는다", () => {
    expect(extractPageIdentifierEvidence(ld({ "@type": "Product", mpn: "A1" }) + ld({ "@type": "Product", mpn: "B2" }), URL, AT)).toEqual([]);
  });
  it("gtin13 은 BARCODE 로 · @graph 안 Product 도 읽는다", () => {
    const ev = extractPageIdentifierEvidence(ld({ "@graph": [{ "@type": "Product", gtin13: "3664368594549" }] }), URL, AT);
    expect(ev).toEqual([{ kind: "CANDIDATE_PAGE_BARCODE", value: "3664368594549", raw: "3664368594549", sourceUrl: URL, method: "JSONLD_PRODUCT.gtin13", observedAt: AT }]);
  });
  it("빈 값·Product 없음 → 비어 있다", () => {
    expect(extractPageIdentifierEvidence(ld({ "@type": "Product", mpn: "  " }), URL, AT)).toEqual([]);
    expect(extractPageIdentifierEvidence(ld({ "@type": "Organization", mpn: "X" }), URL, AT)).toEqual([]);
  });
  it("병합은 kind+value 중복만 지우고 출처가 다른 같은 값은 둘 다 남긴다", () => {
    const t = titleCodeEvidence("x-LM26KACOA0300CRM", URL, AT)!;
    const page = extractPageIdentifierEvidence(html, URL, AT);
    const m = mergeIdentifierEvidence([t], [...page, ...page])!;
    expect(m.filter((e) => e.value === "LM26KACOA0300CRM").map((e) => e.kind).sort()).toEqual(["CANDIDATE_PAGE_MPN", "CANDIDATE_TITLE_CODE"]);
    expect(m.length).toBe(3);
  });
});

describe("D. 🔴 판정 입력이 아니다", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  it.each(["match.ts", "cross-seller.ts", "match-truth.ts", "domestic-identifiers.ts"])("%s 가 identifierEvidence 를 읽지 않는다", (f) => {
    expect(strip(readFileSync(resolve(__dirname, "..", f), "utf8"))).not.toContain("identifierEvidence");
  });
});
