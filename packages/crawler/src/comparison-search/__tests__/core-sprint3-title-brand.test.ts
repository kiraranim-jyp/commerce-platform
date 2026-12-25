import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brandFromHtml } from "../product-url-facts";
import { productFactsFromListing } from "../seller-facts";
import { withConfidence } from "../match";
import type { ComparisonCandidate } from "../types";

/**
 * ═══════════════════════════════════════════════════════
 * CORE SPRINT 3 STEP 4 — 상품명 «자리» 셋(og:title · <title> · 첫 <h1>)에서 등록 별칭으로 브랜드를 읽는다
 * ═══════════════════════════════════════════════════════
 *
 * 고친 결함: donokids 후보 34건(`mmse01` candidate_reviews 덤프 2026-12-07)이 전부
 * `BRAND_UNCONFIRMED` 였다. 제목은 `[보보쇼즈] Hug Hairy Monster T-shirt #226AC009` —
 * 브랜드와 품번이 상품명 한 줄에 있다. 별칭 조회가 og:title 만 봐서, og:title 이 없는
 * 페이지에서는 브랜드가 null 이 됐다.
 *
 * 🔴 이 파일은 네트워크를 쓰지 않는다. 실제 donokids 페이지에 og:title 이 «없는지» 는
 *    여기서 증명하지 않는다(실페이지 미확인 — 보고서에 그렇게 적는다).
 */

const DONO_TITLE = "[보보쇼즈] Hug Hairy Monster T-shirt #226AC009";
const DONO_URL = "https://www.donokids.com/shop/shopdetail.html?branduid=3362785&type=x&current_category=058";
const ORIGIN_URL = "https://bobochoses.com/en-kr/products/b226ac009-hug-hairy-monster-t-shirt";

describe("A. 브랜드 자리 — 상품명 세 자리", () => {
  it("A-1 og:title 이 없고 <title> 에만 등록 별칭이 있으면 그 브랜드를 읽는다", () => {
    expect(brandFromHtml(`<title>${DONO_TITLE}</title>`)).toBe("Bobo Choses");
  });

  it("A-2 <title> 에도 없고 첫 <h1> 에만 있으면 그 브랜드를 읽는다(안쪽 태그 허용)", () => {
    expect(brandFromHtml(`<title>도노키즈</title><h1 class="name"><span>[보보쇼즈]</span> Hug Hairy Monster T-shirt</h1>`)).toBe(
      "Bobo Choses",
    );
  });

  it("A-3 구조화 자리(JSON-LD brand)가 있으면 그것이 이긴다(추가 전용)", () => {
    const html = `<script type="application/ld+json">{"@type":"Product","brand":{"@type":"Brand","name":"Mini Rodini"}}</script><title>${DONO_TITLE}</title>`;
    expect(brandFromHtml(html)).toBe("Mini Rodini");
  });

  it("A-4 🔴 본문에만 있으면 여전히 읽지 않는다(상품명 자리가 아니다)", () => {
    expect(brandFromHtml(`<title>아동 긴팔 티셔츠</title><div class="reco">추천 브랜드: 보보쇼즈</div>`)).toBeNull();
  });

  it("A-5 🔴 등록되지 않은 표기·유사품 표기는 읽지 않는다", () => {
    expect(brandFromHtml(`<title>[보보쇼즈st] 티셔츠</title>`)).toBeNull();
    expect(brandFromHtml(`<h1>[모르는브랜드] 티셔츠</h1>`)).toBeNull();
  });

  it("A-6 og:title 이 있으면 기존처럼 og:title 이 먼저다", () => {
    expect(brandFromHtml(`<meta property="og:title" content="${DONO_TITLE}"><title>도노키즈</title>`)).toBe("Bobo Choses");
  });
});

describe("B. 사슬 — 브랜드가 잡히면 기존 품번 정규화가 작동한다(판정 규칙 변경 0)", () => {
  /** 🟢 운영 원상품 facts 는 DNA 가 품번을 채운다 — 여기서는 그 결과 칸만 세운다. */
  const origin = {
    ...productFactsFromListing({ title: "Hug Hairy Monster T-shirt", url: ORIGIN_URL, brand: "Bobo Choses" }),
    brandModelCode: "B226AC009",
  };
  const query = {
    title: "Hug Hairy Monster T-shirt",
    brand: "Bobo Choses",
    sourceUrl: ORIGIN_URL,
    sku: "B226AC009",
    facts: origin,
  };
  const cand = (brand: string | null): ComparisonCandidate =>
    ({
      title: DONO_TITLE,
      url: DONO_URL,
      price: { amount: 88000, currency: "KRW" },
      brand: brand ?? undefined,
      facts: productFactsFromListing({ title: DONO_TITLE, url: DONO_URL, brand }),
    }) as ComparisonCandidate;

  it("B-0 원상품 품번은 B226AC009 다(전제 확인)", () => {
    expect(origin.brandModelCode).toBe("B226AC009");
  });

  it("B-1 🔴 브랜드가 없으면(수정 전 상태) 보류에 머문다", () => {
    const [c] = withConfidence(query as never, [cand(null)]);
    expect(c.crossSellerVerdict).not.toBe("SAME");
    /* 🔵 KIDS 필수정보 흐름(CPO 승인 2026-12-16) — 「브랜드 미확인」이 원본/후보로 갈렸다. 진단만 바뀌고 verdict 는 같다. */
    expect((c.crossSellerBlockers ?? []).map((b) => b.blocker)).toContain("CANDIDATE_BRAND_UNCONFIRMED");
    expect(c.facts?.brandModelCode ?? null).toBeNull();
  });

  it("B-2 🔴 CPO 결정 ①(2026-12-25) — <title> 에서 읽은 브랜드(TITLE_ALIAS)는 앞 B 정규화를 열지 않는다", () => {
    const brand = brandFromHtml(`<title>${DONO_TITLE}</title>`);
    const [c] = withConfidence(query as never, [{ ...cand(brand), brandEvidenceSource: "TITLE_ALIAS" }]);
    expect(brand).toBe("Bobo Choses");
    /** 🟢 브랜드 «값» 은 그대로 읽는다(이 STEP 4 의 목적) — 정규화 gate 에만 쓰지 않는다. */
    expect((c.crossSellerBlockers ?? []).map((b) => b.blocker)).not.toContain("BRAND_UNCONFIRMED");
    expect(c.facts?.brandModelCode ?? null).toBeNull();
    expect(c.modelCodeNormalization).toBeUndefined();
  });
});

describe("C. 배선 계약(주석을 벗긴 소스)", () => {
  const SRC = readFileSync(join(__dirname, "..", "product-url-facts.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  it("C-1 별칭 조회가 세 자리를 돈다 — og:title · <title> · <h1>", () => {
    expect(SRC).toMatch(/const titleSpots = \[OG_TITLE_RE\.exec\(html\)\?\.\[1\], TITLE_RE\.exec\(html\)\?\.\[1\], H1_RE\.exec\(html\)\?\.\[1\]\]/);
  });
  it("C-2 구조화 루프가 별칭 조회보다 먼저다", () => {
    expect(SRC.indexOf("for (const re of BRAND_PATTERNS)")).toBeLessThan(SRC.indexOf("const titleSpots"));
  });
});
