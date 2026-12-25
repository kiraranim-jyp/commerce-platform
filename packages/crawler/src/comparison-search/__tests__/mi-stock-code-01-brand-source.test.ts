import { afterEach, describe, expect, it, vi } from "vitest";
import { brandWithSourceFromHtml, factsFromProductUrl } from "../product-url-facts";
import { productFactsFromListing } from "../seller-facts";
import { withConfidence } from "../match";
import { brandForCodeNormalization, STRUCTURED_BRAND_NORMALIZATION_MARKER } from "../domestic-identifiers";
import type { ComparisonCandidate } from "../types";

/**
 * 🔵🔵 MI-STOCK-CODE-01 브랜드 출처 복원(CPO 결정 ① 2026-12-25)
 * 12-13 조건: 앞 B 정규화는 후보 페이지의 **구조화 브랜드 칸** 으로 브랜드가 확인될 때만.
 * 12-16(CORE SPRINT 3 STEP 4)부터 제목/h1 별칭이 그 칸을 대신해 donokids 18건이 정규화를 통과했다.
 * 🔴 네트워크 0 — 전역 fetch 는 donokids 실페이지 «모양» 을 돌려준다(구조화 브랜드 칸 없음 · 제목에 [보보쇼즈] … #226AC036).
 */

const DONO_TITLE = "[보보쇼즈] Mush Monster Duo sweatshirt #226AC036";
const DONO_URL = "https://www.donokids.com/shop/shopdetail.html?branduid=3362797&special=1";
const ORIGIN_URL = "https://bobochoses.com/en-kr/products/b226ac036-mush-monster-duo-sweatshirt";
const origin = {
  ...productFactsFromListing({ title: "Mush Monster Duo sweatshirt", url: ORIGIN_URL, brand: "Bobo Choses" }),
  brandModelCode: "B226AC036",
};
const query = { title: "Mush Monster Duo sweatshirt", brand: "Bobo Choses", sourceUrl: ORIGIN_URL, sku: "B226AC036", facts: origin };
const cand = (o: { title?: string; brand: string | null; source?: ComparisonCandidate["brandEvidenceSource"] }): ComparisonCandidate =>
  ({
    title: o.title ?? DONO_TITLE,
    url: DONO_URL,
    price: { amount: 138000, currency: "KRW" },
    brand: o.brand ?? undefined,
    ...(o.source ? { brandEvidenceSource: o.source } : {}),
    facts: productFactsFromListing({ title: o.title ?? DONO_TITLE, url: DONO_URL, brand: o.brand }),
  }) as ComparisonCandidate;
const judge = (c: ComparisonCandidate) => withConfidence(query as never, [c])[0]!;

afterEach(() => vi.unstubAllGlobals());

describe("A. 브랜드 출처 — 같은 값, 출처만 같이 돌려준다", () => {
  it("A-1 og:brand · JSON-LD brand → STRUCTURED", () => {
    expect(brandWithSourceFromHtml(`<meta property="og:brand" content="Bobo Choses"><title>${DONO_TITLE}</title>`)).toEqual({
      brand: "Bobo Choses",
      source: "STRUCTURED",
    });
    expect(
      brandWithSourceFromHtml(`<script type="application/ld+json">{"@type":"Product","brand":{"@type":"Brand","name":"Bobo Choses"}}</script>`),
    ).toEqual({ brand: "Bobo Choses", source: "STRUCTURED" });
  });
  it("A-2 <title> 별칭만 · <h1> 별칭만 → TITLE_ALIAS(브랜드 값은 예전 그대로 읽는다)", () => {
    expect(brandWithSourceFromHtml(`<title>${DONO_TITLE}</title>`)).toEqual({ brand: "Bobo Choses", source: "TITLE_ALIAS" });
    expect(brandWithSourceFromHtml(`<title>도노키즈</title><h1><span>[보보쇼즈]</span> Mush Monster Duo sweatshirt</h1>`)).toEqual({
      brand: "Bobo Choses",
      source: "TITLE_ALIAS",
    });
  });
  it("A-3 gate 헬퍼 — STRUCTURED·출처 미기록만 통과", () => {
    expect(brandForCodeNormalization("Bobo Choses", "STRUCTURED")).toBe("Bobo Choses");
    expect(brandForCodeNormalization("Bobo Choses", undefined)).toBe("Bobo Choses");
    expect(brandForCodeNormalization("Bobo Choses", "TITLE_ALIAS")).toBeNull();
    expect(brandForCodeNormalization("Bobo Choses", "SITE_NAME")).toBeNull();
  });
});

describe("B. 정규화 gate(CPO 계약 1~5)", () => {
  it("B-1 구조화 브랜드 + 앞 B 정규화 품번 일치 → 기존 승인 규칙대로 정규화(근거에 출처 표기)", () => {
    const c = judge(cand({ brand: "Bobo Choses", source: "STRUCTURED" }));
    expect(c.modelCodeNormalization).toEqual({ rule: "LEADING_B", originCode: "B226AC036", candidateToken: "226AC036" });
    expect(c.facts?.brandModelCode).toBe("B226AC036");
    expect(c.matchReasons?.some((m) => m.startsWith("품번 정규화:") && m.includes(STRUCTURED_BRAND_NORMALIZATION_MARKER))).toBe(true);
  });
  it("B-2 제목 브랜드 + 정규화 품번 → 정규화 불허 · 품번 근거 0(브랜드+상품명 근거만)", () => {
    const c = judge(cand({ brand: "Bobo Choses", source: "TITLE_ALIAS" }));
    expect(c.modelCodeNormalization).toBeUndefined();
    expect(c.facts?.brandModelCode ?? null).toBeNull();
    expect(c.matchReasons?.some((m) => m.startsWith("품번 정규화:")) ?? false).toBe(false);
    /** 🟢 남는 것은 기존 D1 의 «브랜드+상품명» 근거뿐이다(품번 근거 0) — 집계 자격은 NAME_ONLY 로 갈린다(admin 계약). */
    expect(c.crossSellerIdentityBasis).toBe("BRAND_NAME");
    expect(c.crossSellerAxes?.some((a) => a.axis === "MODEL_CODE") ?? false).toBe(false);
  });
  it("B-3 H1 브랜드(같은 TITLE_ALIAS 출처) + 정규화 품번 → 정규화 불허", () => {
    const brand = brandWithSourceFromHtml(`<title>도노키즈</title><h1>[보보쇼즈] Mush Monster Duo sweatshirt #226AC036</h1>`);
    const c = judge(cand({ brand: brand.brand, source: brand.source ?? undefined }));
    expect(brand.source).toBe("TITLE_ALIAS");
    expect(c.modelCodeNormalization).toBeUndefined();
  });
  it("B-4 제목 브랜드와 구조화 브랜드가 충돌 → 구조화 값(다른 브랜드)이 이기고 정규화 불허", () => {
    const b = brandWithSourceFromHtml(
      `<script type="application/ld+json">{"@type":"Product","brand":{"@type":"Brand","name":"Mini Rodini"}}</script><title>${DONO_TITLE}</title>`,
    );
    expect(b).toEqual({ brand: "Mini Rodini", source: "STRUCTURED" });
    const c = judge(cand({ brand: b.brand, source: "STRUCTURED" }));
    expect(c.modelCodeNormalization).toBeUndefined();
    expect(c.crossSellerVerdict).not.toBe("SAME");
  });
  it("B-5 정규화해도 품번이 일치하지 않으면 → 정규화·SAME 승격 없음", () => {
    const c = judge(cand({ title: "[보보쇼즈] Mush Monster Duo sweatshirt #226AC0367", brand: "Bobo Choses", source: "STRUCTURED" }));
    expect(c.modelCodeNormalization).toBeUndefined();
    expect(c.facts?.brandModelCode ?? null).toBeNull();
  });
});

describe("C. 실제 donokids 페이지 모양 — 운영 facts 경로(factsFromProductUrl → withConfidence)", () => {
  const html = `<html><head><title>${DONO_TITLE}</title></head><body><h1>${DONO_TITLE}</h1>
    <script type="application/ld+json">{"@type":"Product","name":"${DONO_TITLE}","offers":{"@type":"Offer","price":"138000","priceCurrency":"KRW"}}</script></body></html>`;
  const stub = (h: string) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: RequestInfo | URL) => {
        const res = new Response(h, { status: 200, headers: { "content-type": "text/html" } });
        Object.defineProperty(res, "url", { value: String(u) });
        return res;
      }),
    );
  it("C-1 구조화 브랜드 칸이 없는 donokids 페이지 → brand 는 읽되 출처 TITLE_ALIAS · 정규화 불허", async () => {
    stub(html);
    const r = await factsFromProductUrl(DONO_URL);
    expect(r.status).toBe("OK");
    expect(r.candidate?.brand).toBe("Bobo Choses");
    expect(r.candidate?.brandEvidenceSource).toBe("TITLE_ALIAS");
    const c = judge(r.candidate!);
    expect(c.modelCodeNormalization).toBeUndefined();
    expect(c.facts?.brandModelCode ?? null).toBeNull();
    expect(c.crossSellerIdentityBasis).toBe("BRAND_NAME");
    expect(c.crossSellerAxes?.some((a) => a.axis === "MODEL_CODE") ?? false).toBe(false);
  });
  it("C-2 같은 페이지에 og:brand 가 있으면 STRUCTURED · 정규화 허용", async () => {
    stub(html.replace("<head>", `<head><meta property="og:brand" content="Bobo Choses">`));
    const r = await factsFromProductUrl(DONO_URL);
    expect(r.candidate?.brandEvidenceSource).toBe("STRUCTURED");
    expect(judge(r.candidate!).modelCodeNormalization?.rule).toBe("LEADING_B");
  });
});
