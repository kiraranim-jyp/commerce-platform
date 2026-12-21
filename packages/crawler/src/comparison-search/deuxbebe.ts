import { fetchWithDomainRateLimit } from "../rate-limit/domain-rate-limiter";
import type { ProductOption } from "./evidence";
import { decodeHtmlEntities } from "./html-entities";
import { productFactsFromListing } from "./seller-facts";
import type { ComparisonCandidate } from "./types";
import { observeEmptySearchPage } from "./empty-search-observer";

const FETCH_TIMEOUT_MS = 10000;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const DOMAIN = "www.deuxbebe.com";

// N-4.18-C STEP4 — 실측 확인(2026-08-25, curl로 직접 확인). RULII/LOOXLOO와 같은 구형
// Cafe24 스킨 계열이지만 세부 마크업이 또 다르다: 상품 블록 class가
// "item_list xans-record-"(RULII는 "item xans-record-"), 상품명이 <p class="name">이
// 아니라 <strong class="name"><a>제목</a></strong>, 이미지 id가 "eListPrdImageNNNN_"
// (RULII와 동일), 가격은 rel="판매가"/rel="할인판매가"(할인 없으면 할인판매가 필드
// 자체가 없음 — 실측 확인: 3개 샘플 중 1개는 할인 없음), SKU는 rel="자체 상품코드"
// (모델코드 대괄호 추출이 아니라 실제 필드로 제공 — RULII보다 신뢰도 높음). 이
// 도메인만의 고유한 신호로 브랜드도 확인됐다: 검색결과 블록의 첫 xans-search
// 필드(rel="", 브랜드 라벨 자체가 없음)가 실제로는 상품마다 다른 브랜드명이다
// (실측 3개: "Sissel"/"MSGM"/"MSGM") — 이 매장은 멀티브랜드 편집샵이라 각 rel="" 첫
// 필드를 브랜드로 쓴다(추정이 아니라 3개 샘플로 직접 확인).
const ITEM_SPLIT_RE = /<li id="anchorBoxId_\d+" class="item_list xans-record-">/;
const NAME_RE = /<strong class="name"><a href="([^"]+)"[^>]*>([^<]*)<\/a>/;
const IMG_RE = /<img src="([^"]+)" id="eListPrdImage/;
const FIRST_FIELD_RE = /xans-search-listitem xans-record-"><span class="item_content " rel=""><span[^>]*>([^<]*)</;

/** N-4.18-C STEP4 버그 수정(실측 tsx 검증에서 발견, 2026-08-25) — RULII/LOOXLOO에서
 * 그대로 가져온 "마지막 non-empty span" 추출 방식을 처음 썼더니 할인 상품에서
 * "86,100원"이 아니라 중첩된 "<span>70%</span>"의 "70%"가 잡히는 실제 버그가 났다.
 * 이 도메인의 필드 구조는 `rel="필드"><span ...>텍스트 [<span>부가정보</span>]</span>`
 * 형태(실측 확인, RULII처럼 앞에 빈 placeholder span이 없다) — 그래서 "마지막 span"이
 * 아니라 "여는 span 태그 바로 다음, 첫 '<' 전까지의 텍스트"를 잡아야 한다. */
function extractField(block: string, rel: string): string | null {
  const match = new RegExp(`rel="${rel}"><span[^>]*>([^<]*)`).exec(block);
  const text = match?.[1]?.trim();
  return text ? decodeHtmlEntities(text) : null;
}

function parsePrice(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9]/g, "");
  const amount = Number(cleaned);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/**
 * 🔴🔴🔴 CANDIDATE-SYNC-01 §13 — **콤마를 받는다**(Production 실측 결함 수정)
 *
 * ```
 * 전  ([0-9]+)      → `117,000` 에서 **`117` 만** 집고 멈춘다
 * 후  ([0-9][0-9,]*) → `117,000` 을 통째로 집고 `parsePrice` 가 콤마를 지운다
 * ```
 * 🔴 **실측** — `price_observations` 의 같은 상품(product_no=18285) 같은 URL 에서
 *    2026-10-08 `117,000` · 2026-10-28 **`117`** 이 저장됐다. 그 117 이
 *    `summarizeDomesticMarketSplit` 의 **최저가** 가 되어 `domesticLowestPriceKrw`
 *    를 117 로 만들었다(CEO 가 본 그 숫자의 출처).
 * 🟢 아래 `parsePrice` 가 **이미** `[^0-9]` 를 전부 지우므로 **새 정규화 0** 이다 —
 *    고치는 것은 **캡처 범위 하나** 뿐이다.
 * 🔴 이 파일의 주석(아래 :139)이 「이 도메인만 콤마가 없다」고 적고 있었다 —
 *    **그 전제가 깨졌다**. 그래서 둘 다 받는다(`117000` 도 그대로 통과한다).
 */
const DETAIL_PRICE_RE = /id="span_product_price_text"[^>]*>\s*([0-9][0-9,]*)/;

/** N-4.18-Q3 PART E-2 — 실측 확인(2026-08-27, 실제 검색결과 HTML 바이트 단위
 * 재확인): 검색 목록 각 상품 블록 안에 `<div class="soldout_area ..."` 마커가
 * 상세페이지 재조회 없이 이미 들어있다. 품절 상품(product_no=18052)은
 * `class="soldout_area "`(trailing space, displaynone 없음), 판매중 상품
 * (product_no=18047)은 `class="soldout_area displaynone"` — 두 실측 사례가
 * 정확히 반대로 나와 신뢰할 수 있음을 재확인했다. 블록 분리 지점(다음
 * anchorBoxId까지의 거리)보다 이 마커까지의 거리가 항상 짧아 같은 상품
 * 블록 안에 있다는 것도 바이트 오프셋으로 확인했다. */
const LISTING_SOLDOUT_RE = /class="soldout_area\s*(displaynone)?"/;

/** N-4.18-Q3 PART E-2(대표님 지시, 2026-08-27) — 실측 확인(2026-08-27, 실제
 * fetchWithDomainRateLimit 응답으로 재검증): 상세 페이지에 구매 버튼 하나가
 * 항상 `class="ec-base-button gColumn soldout ..."` 형태로 존재하는데, 품절이
 * 아니면 뒤에 "displaynone"이 붙어 숨겨지고(구매 가능한 실제 상품,
 * product_no=18047에서 확인: `soldout displaynone`), 진짜 품절이면 displaynone
 * 없이 트레일링 공백만 남은 채 노출된다(product_no=18052 — DEUXBEBE 검색결과
 * 목록에 뜬 실제 "SOLD OUT" 배지 상품, 실측 재확인: `soldout "` — 첫 raw curl
 * 확인 때는 이 트레일링 공백을 놓쳐서 정규식이 매칭 안 되는 버그가 있었다,
 * fetchWithDomainRateLimit로 다시 받아 직접 찾아서 수정). 이 버튼 class 자체가
 * 없으면(마크업이 달라졌거나 예외 상황) 판정 불가로 null — 지어내지 않는다. */
const DETAIL_SOLDOUT_RE = /class="ec-base-button gColumn soldout\s*(displaynone)?\s*"/;

/** N-4.18-Q3 PART H-3-3(대표님 지시, 2026-08-27) — 실측 확인(2026-08-27, product_no=18052
 * "완전 품절" 실사례 + product_no=18047 "일부 품절" 실사례): RULII/LOOXLOO와 동일하게
 * JSON-LD Product.offers가 옵션(사이즈)별 배열이고, 각 원소가 name/price/
 * availability(InStock|OutOfStock)/url(?item_code=P000BASI000A 쿼리파라미터)을 담는다.
 * 18052는 6개 옵션 전부 OutOfStock — 기존 LISTING_SOLDOUT_RE/DETAIL_SOLDOUT_RE도 이
 * 상품을 true(품절)로 판정해 모순 없음. 18047은 7개 중 3개만 OutOfStock — 기존 판정도
 * false(전체 품절 아님)라 역시 모순 없음. offers가 없거나 배열이 아니면 null(옵션
 * 정보를 못 가져온 것 — 빈 배열과 구분, evidence.ts ProductOption 계약). */
const JSON_LD_RE = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
const ITEM_CODE_RE = /[?&]item_code=([A-Za-z0-9]+)/;

interface JsonLdOffer {
  name?: unknown;
  price?: unknown;
  availability?: unknown;
  url?: unknown;
}

function toProductOption(offer: JsonLdOffer): ProductOption {
  const name = typeof offer.name === "string" ? offer.name : "";
  const price = typeof offer.price === "number" ? offer.price : null;
  const availability =
    typeof offer.availability === "string"
      ? offer.availability.includes("InStock")
        ? true
        : offer.availability.includes("OutOfStock")
          ? false
          : null
      : null;
  const itemCode = typeof offer.url === "string" ? (ITEM_CODE_RE.exec(offer.url)?.[1] ?? undefined) : undefined;
  return { name, price, availability, itemCode };
}

export function extractDeuxbebeOptions(html: string): ProductOption[] | null {
  for (const match of html.matchAll(JSON_LD_RE)) {
    try {
      const data = JSON.parse(match[1]) as { "@type"?: string; offers?: unknown };
      if (data["@type"] === "Product" && Array.isArray(data.offers)) {
        return (data.offers as JsonLdOffer[]).map(toProductOption);
      }
    } catch {
      // 유효 JSON이 아닌 블록은 건너뜀
    }
  }
  return null;
}

export interface DeuxbebeProductPrice {
  price: { amount: number; currency: "KRW" } | null;
  available: boolean;
  /** null=판정 불가, true=실제 품절 확인, false=실제 판매 가능 확인. */
  soldOut: boolean | null;
}

/** N-4.18-C STEP4 — domestic_product_links로 이미 연결된 상품의 "지금" 가격을 재조회할
 * 때 쓴다. 실측 확인(2026-08-25): 상세 페이지는 검색결과와 달리 콤마 없는 raw 숫자를
 * span_product_price_text에 담는다(RULII/LOOXLOO는 콤마 포함 — 이 도메인만 다름).
 *
 * N-4.18-Q3 PART E-2 — 품절이어도 가격 자체는 그대로 표시되는 걸 실측으로 확인해서
 * (rulii.ts와 동일 원칙), price/available은 soldOut과 별개로 계속 채운다. */
export async function fetchDeuxbebeProductPrice(url: string): Promise<DeuxbebeProductPrice> {
  const response = await fetchWithDomainRateLimit(url, {
    headers: { Accept: "text/html", "User-Agent": CHROME_UA },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) return { price: null, available: false, soldOut: null };
  const html = await response.text();
  const amount = parsePrice(DETAIL_PRICE_RE.exec(html)?.[1] ?? null);
  const soldoutMatch = DETAIL_SOLDOUT_RE.exec(html);
  const soldOut = soldoutMatch ? !soldoutMatch[1] : null;
  return amount ? { price: { amount, currency: "KRW" }, available: true, soldOut } : { price: null, available: false, soldOut };
}

export async function searchDeuxbebe(query: string): Promise<ComparisonCandidate[]> {
  const url = `https://${DOMAIN}/product/search.html?keyword=${encodeURIComponent(query)}`;
  const response = await fetchWithDomainRateLimit(url, {
    headers: { Accept: "text/html", "User-Agent": CHROME_UA },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`deuxbebe search ${response.status}`);

  const html = await response.text();
  const blocks = html.split(ITEM_SPLIT_RE).slice(1);
  const candidates: ComparisonCandidate[] = [];

  for (const block of blocks) {
    if (candidates.length >= 5) break;
    const nameMatch = NAME_RE.exec(block);
    if (!nameMatch) continue;
    const href = nameMatch[1];
    const title = decodeHtmlEntities(nameMatch[2].trim());
    if (!title) continue;

    const rawBrand = FIRST_FIELD_RE.exec(block)?.[1]?.trim();
    const brand = rawBrand ? decodeHtmlEntities(rawBrand) : undefined;
    const salePrice = parsePrice(extractField(block, "할인판매가"));
    const regularPrice = parsePrice(extractField(block, "판매가"));
    const amount = salePrice ?? regularPrice;
    const img = IMG_RE.exec(block)?.[1];
    const sku = extractField(block, "자체 상품코드") ?? undefined;
    const soldoutMatch = LISTING_SOLDOUT_RE.exec(block);
    const soldOut = soldoutMatch ? !soldoutMatch[1] : null;

    const url = href.startsWith("http") ? href : `https://${DOMAIN}${href}`;
    const imageUrl = img ? (img.startsWith("//") ? `https:${img}` : img) : null;

    candidates.push({
      title,
      url,
      price: amount ? { amount, currency: "KRW" } : null,
      // N-4.18-Q2 P0-4 — 할인판매가/정가가 둘 다 있고 정가가 더 클 때만 노출.
      regularPrice:
        salePrice && regularPrice && regularPrice > salePrice
          ? { amount: regularPrice, currency: "KRW" }
          : null,
      imageUrl,
      confidence: 0,
      brand,
      sku,
      soldOut,
      // MI-MATCHING-3.0 — 위에서 이미 읽은 값을 판정기가 보는 칸에도 담는다.
      facts: productFactsFromListing({ title, url, brand, sellerSku: sku, imageUrl }),
    });
  }

  observeEmptySearchPage({ domain: DOMAIN, requestUrl: url, response, html, candidateCount: candidates.length });
  return candidates;
}
