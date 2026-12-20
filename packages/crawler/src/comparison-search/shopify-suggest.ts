import { fetchWithDomainRateLimit } from "../rate-limit/domain-rate-limiter";
import { productFactsFromShopifyProduct } from "./seller-facts";
import type { ComparisonCandidate } from "./types";

const FETCH_TIMEOUT_MS = 10000;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface ShopifySuggestResponse {
  resources?: {
    results?: {
      // 실측(junioredition.com) 응답 기준 — price/currency 코드 필드는 응답에 없음. 통화는
      // comparison_shops.currency(DB)를 그대로 쓴다.
      //
      // Sprint B-1.3에서 sourceUrl의 로케일 프리픽스(/en-kr/ 등)로 이 엔드포인트를 다시
      // 요청하면 로컬 curl 테스트에서는 로케일화된 가격이 나왔지만, 배포된 Vercel
      // 서버리스 환경에서 동일 요청을 재현하면 로케일 프리픽스 유무와 무관하게 항상 같은
      // (기본 통화) 숫자가 돌아왔다(실측 확인, 2회 재현) — 이 엔드포인트는
      // `/products/{handle}.json`(B-1.1에서 고친 것, `/meta.json` 기준 통화를 함께 반환)과
      // 달리 URL 로케일 프리픽스만으로 신뢰성 있게 로케일 가격을 주지 않는 것으로 보인다.
      // 확실하지 않은 통화 라벨을 붙이는 것이 더 위험해서(예: "210 KRW" 같은 말이 안 되는
      // 값), 이 엔드포인트는 로케일 추정을 하지 않고 항상 DB 기준 통화만 쓴다.
      products?: Array<{
        title?: string;
        handle?: string;
        url?: string;
        price?: string;
        image?: string;
        vendor?: string;
        body?: string;
        /** MATCHING-2.0-CORE(실측 확인, 2026-09-13) — 이 엔드포인트는 상품유형과
         * 태그도 함께 준다("type":"Sweatshirts", "tags":["children","Kid",…]).
         * 지금까지 응답에서 그냥 버리고 있었는데, 이 두 칸이 바로 아동복과
         * 성인복을 가르는 신호다(제목에는 그 말이 없다). */
        type?: string;
        tags?: string[];
      }>;
    };
  };
}

/**
 * 🔵🔵 E-4(2026-12-20) — **검색 목록 가격의 통화는 응답이 «스스로» 말한다.**
 *
 * 🔴 원인(실측) — 운영 DB 의 단위 오류 금액(kidbizkid CAD 26,400 · petitemaisonkids USD 34,500 …)이
 *    같은 상품의 실제 가격(CAD 230 · USD 210)과 **엔화 환산 비율** 로 맞는다. Shopify Markets 는
 *    방문 지역 통화로 값을 주는데(운영 출구가 그 지역이었다), 위 주석이 적은 대로 우리는
 *    **등록부 통화(CAD/USD)를 붙였다** ⟹ 「×100 단위 오류」처럼 보인 것은 **통화 오표기** 였다.
 * 🟢 Shopify 는 응답 헤더 `Set-Cookie: cart_currency=XXX` 로 그 응답의 표시 통화를 알려 준다
 *    (실측: junioredition GBP · petitemaisonkids USD · kidbizkid CAD · nickis EUR).
 * 🔴 그래서 — 쿠키가 있으면 **그 통화로** 적고, 없으면 **금액을 싣지 않는다**(추정 통화 금지).
 *    🔴 등록부 통화와 다르면 금액은 그대로 두되 «그 통화» 로 남긴다(환산 0) — 이 값은 어차피
 *    `UNVERIFIED_SEARCH` 라 금액 집계에 들어가지 않는다. 확정 가격은 상세(`.json`) 경로가
 *    `price_currency` 와 대조해서 만든다.
 */
export function presentmentCurrencyFromHeaders(headers: Headers | null | undefined): string | null {
  if (!headers) return null;
  const list =
    typeof (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === "function"
      ? (headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
      : [headers.get("set-cookie") ?? ""];
  for (const line of list) {
    const m = /(?:^|[;,\s])cart_currency=([A-Za-z]{3})(?:;|,|\s|$)/.exec(line ?? "");
    if (m) return m[1].toUpperCase();
  }
  return null;
}

/** junioredition.com 등 Shopify 기반 사이트의 공개 검색 제안 API. 인증 불필요, plain fetch. */
export async function searchShopifySuggest(
  domain: string,
  currency: string | null,
  query: string,
): Promise<ComparisonCandidate[]> {
  const url = `https://${domain}/search/suggest.json?q=${encodeURIComponent(query)}&resources[type]=product&resources[limit]=5`;
  const response = await fetchWithDomainRateLimit(url, {
    headers: { Accept: "application/json", "User-Agent": CHROME_UA },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Shopify suggest API ${response.status}`);

  const data = (await response.json()) as ShopifySuggestResponse;
  /** 🔵 E-4 — 등록부 통화가 아니라 응답의 표시 통화. 없으면 금액을 싣지 않는다. */
  const shownCurrency = currency ? presentmentCurrencyFromHeaders(response.headers) : null;
  const products = data.resources?.results?.products ?? [];

  return products.map((p) => ({
    title: p.title ?? "",
    url: p.url ? `https://${domain}${p.url}` : `https://${domain}`,
    price: p.price && shownCurrency ? { amount: Number(p.price), currency: shownCurrency } : null,
    imageUrl: p.image ?? null,
    confidence: 0,
    brand: p.vendor || undefined,
    sku: extractArticleCode(p.body),
    // 응답에 실제로 들어 있는 칸만 넘긴다. 이 어댑터가 없으면 상품유형/태그/
    // 설명문이 그대로 버려지고, 그 결과 색상·소재·핏·대상 연령이 매칭에 한 번도
    // 도달하지 못한다 — 이번에 고치는 파이프라인 누락이 바로 그 지점이다.
    facts: productFactsFromShopifyProduct(
      { title: p.title, handle: p.handle, url: p.url, body: p.body, vendor: p.vendor, type: p.type, tags: p.tags, image: p.image },
      domain,
    ),
  }));
}

/** 상품 설명(body)에 "Article code: XXX" 형식으로 적혀 있는 경우만 뽑는다 —
 * 없는 상품에서 억지로 만들지 않는다. */
function extractArticleCode(body: string | undefined): string | undefined {
  if (!body) return undefined;
  const match = /Article code:\s*([^.<\n]+)/i.exec(body);
  return match ? match[1].trim().slice(0, 100) : undefined;
}
