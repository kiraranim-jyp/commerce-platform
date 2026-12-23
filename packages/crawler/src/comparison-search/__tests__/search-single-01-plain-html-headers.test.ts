/**
 * SEARCH-SINGLE-01(CPO 2026-12-23) — 검색이 찾아온 동일상품 후보가 Identity 앞에서 «빈 본문» 으로 사라졌다.
 *
 * 실측(Production · Bobo B226AC009 단일 검색 1회 · organic 8):
 *   posty.kr/products/173676170 · 173691336 → `NO_FACTS`
 *   원인 — posty 는 `Accept-Language` 가 없으면 **200 + 빈 본문** 을 준다(로컬 재현 · 헤더만 바꾸면 24KB 상품 페이지).
 *   우리 HTML 수집기는 `User-Agent` 하나만 보냈다. 같은 저장소의 다른 수집기는 이미 브라우저 헤더를 보낸다.
 *
 * 🔴 차단 우회가 아니다 — UA 하나·고정 · 재시도 0 · 쿠키 0 · 보안 확인 처리 0(계약 C-3 그대로).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPlainHtmlWithFinalUrlDetailed } from "../../shopify-product-json";
import { factsFromProductUrl } from "../product-url-facts";

const POSTY_LIKE_HTML = `<!doctype html><html><head>
<title>보보쇼즈 B226AC009 허그 헤어리 몬스터 주니어 긴팔티 | 포스티</title>
<meta property="og:title" content="보보쇼즈 B226AC009 허그 헤어리 몬스터 주니어 긴팔티 | 포스티">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"보보쇼즈 B226AC009 허그 헤어리 몬스터 주니어 긴팔티","brand":{"@type":"Brand","name":"Bobo Choses"},"offers":{"@type":"Offer","price":"68400","priceCurrency":"KRW"}}</script>
</head><body></body></html>`;

/** 🟢 posty 실측 동작 그대로 — Accept-Language 가 없으면 200 + 빈 본문. */
function postyLikeServer() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith(".json")) return new Response("not found", { status: 404 });
    const h = new Headers(init?.headers);
    const body = h.get("accept-language") ? POSTY_LIKE_HTML : "";
    const res = new Response(body, { status: 200, headers: { "content-type": "text/html" } });
    Object.defineProperty(res, "url", { value: url });
    return res;
  });
}

describe("SEARCH-SINGLE-01 — HTML 수집기가 일반 브라우저 헤더를 보낸다", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("H-1 요청에 Accept · Accept-Language 가 실린다 · UA 는 하나 그대로", async () => {
    const f = postyLikeServer();
    vi.stubGlobal("fetch", f);
    const out = await fetchPlainHtmlWithFinalUrlDetailed("https://posty.kr/goods/173691336");
    expect(out.ok).toBe(true);
    const init = f.mock.calls.at(-1)?.[1] as RequestInit;
    const h = new Headers(init.headers);
    expect(h.get("accept-language")).toBe("en-US,en;q=0.9");
    expect(h.get("accept")).toContain("text/html");
    expect(h.get("user-agent")).toMatch(/^Mozilla\/5\.0/);
  });

  it("H-2 🔴 재현 — posty 형 페이지에서 후보 facts 가 생긴다(전에는 NO_FACTS 로 Identity 앞에서 사라졌다)", async () => {
    vi.stubGlobal("fetch", postyLikeServer());
    const r = await factsFromProductUrl("https://posty.kr/products/173691336");
    expect(r.status).toBe("OK");
    expect(r.candidate?.title).toContain("B226AC009");
    expect(r.candidate?.brand).toBe("Bobo Choses");
    expect(r.candidate?.price).toEqual({ amount: 68400, currency: "KRW" });
  });
});
