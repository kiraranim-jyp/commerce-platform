import { mergeIdentifierEvidence, type CandidateIdentifierEvidence } from "./candidate-identifier-evidence";
import { extractShopifyHandle, fetchShopifyProductJson } from "../shopify-product-json";
import { searchBoboChosesKorea } from "./bobochoses-kr";
import { searchChildrensalon } from "./childrensalon";
import { fetchChocoelProductPrice, searchChocoel } from "./chocoel";
import { fetchDeuxbebeProductPrice, searchDeuxbebe } from "./deuxbebe";
import { fetchForetforetProductPrice, searchForetforet } from "./foretforet";
import { searchLittleluna } from "./littleluna";
import { fetchLooxlooProductPrice, searchLooxloo } from "./looxloo";
import { selectCandidatesForDetailConfirmation } from "./price-confirmation";
import { missingRakutenCredentials, searchRakutenIchiba } from "./rakuten-ichiba";
import { fetchRuliiProductPrice, searchRulii } from "./rulii";
import { searchSkysport } from "./skysport";
import { searchShopifySuggest } from "./shopify-suggest";
import type { CanonicalProductVariant } from "@commerce/shared";
import type { ComparisonCandidate, ComparisonQuery } from "./types";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * GOLF-01.5 축 C — 가격소스 수집 표준 (CEO 지시, 2026-09-16)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * CEO 원문: **"MI 는 수집 방법을 몰라야 합니다."** MI 입장에서는 그냥
 * 상품·가격·통화·판매처·URL·수집시간·재고/상태 를 받으면 된다. Rakuten 이
 * API 든, 다른 사이트가 HTML 이든 MI 는 동일하게 처리할 수 있어야 한다.
 *
 * ── 이 파일이 «새로 만드는 것»은 없다 ───────────────────────────────────────
 * 이 저장소에는 이미 어댑터가 있었다. index.ts 의 searchOneShop 이 도메인으로
 * 분기해 파서를 고르고, 전부 같은 ComparisonCandidate[] 를 돌려주는 구조가
 * 그것이다. 다만 그 «등록부»가 세 군데에 흩어져 있었다:
 *
 *     SHOPIFY_SUGGEST_DOMAINS (Set)        ─┐
 *     searchOneShop 의 if 분기              ─┼─ 해외: 세 벌이 같은 목록을 적는다
 *     supportsComparisonShopSearch (함수)  ─┘
 *     DOMESTIC_SEARCH_DOMAINS (Set)        ─┐
 *     searchDomesticShopCandidates 의 if   ─┼─ 국내: 또 세 벌
 *     soldOutDetailFetcher 의 if           ─┘
 *
 * 목록을 여러 벌 적으면 언젠가 한쪽만 고쳐지고, 그 순간 화면이 "수집 가능"이라고
 * 말하는데 실제로는 unsupported 가 된다 — Rakuten 이 정확히 그 상태였다
 * (comparison-shops/route.ts 의 GOLF-01.5 축 A 주석 참고).
 *
 * 그래서 이 파일은 **목록을 하나로 모으고 약속을 이름 붙인 것**이지, 옆에 세운
 * 두 번째 수집 경로가 아니다. 수집 경로는 여전히 index.ts 의
 * searchComparisonShops / searchDomesticShops 두 함수뿐이고, 둘 다 이제
 * 이 등록부 하나만 읽는다.
 *
 * ── 🔴 왜 «가격비교 포털» 어댑터가 하나도 없는가 (P1 조사, 2026-10-04) ──────
 * 등록된 어댑터 여덟은 전부 **개별 판매처** 다 — 편집샵(looxloo·chocoel·
 * deuxbebe·foretforet·rulii) · 브랜드 공식(bobochoses) · 해외 쇼핑몰
 * (childrensalon) · 마켓플레이스 공식 API(rakuten-ichiba). 가격비교 포털을
 * 긁는 어댑터는 **0개** 이고, 그것은 우연이 아니다.
 *
 * CEO 지시로 「테니스 시장조사에서 최소 1개 국내 소스를 자동수집 가능하게」를
 * 조사했다. 다나와·에누리를 실측했다(2026-10-04):
 *
 *     robots.txt   다나와  7경로만 금지 — 검색/상품 경로는 «허용»
 *                  에누리  Allow: / · Disallow: /api/* · Crawl-delay: 1 — «허용»
 *     응답         둘 다 봇 요청으로 검색 페이지가 열리고 테니스 라켓 가격이
 *                  HTML 에 그대로 보였다(다나와 176,210원 등 3건 · 에누리 3건)
 *
 * 🔴 **그런데 약관이 막는다.** robots 는 「기술적 접근」이고 약관은 「이용 목적」
 * 이다 — 둘은 다르고, 053 이 kakaku.com 에 같은 판단을 적어 뒀다.
 *
 *     다나와 이용약관 제24조(저작권 및 게시물의 관리)
 *       "이용자는 '회사'를 이용함으로써 얻은 정보 중 '회사'에게 지적재산권이
 *        귀속된 정보를 '회사'의 사전 승낙 없이 복제, 송신, 출판, 배포, 방송
 *        기타 방법에 의하여 영리목적으로 이용하거나 제3자에게 이용하게 하여서는
 *        안됩니다."
 *       https://www.danawa.com/info/provision.html
 *
 *     에누리 이용약관 제10조(이용자의 의무) — 금지행위
 *       "서비스를 이용자의 영리 목적으로 활용하는 행위"
 *     에누리 제12조(저작권의 귀속 및 이용제한)
 *       "복제, 송신, 출판, 배포, 방송 기타 방법에 의하여 영리목적으로 이용하거나"
 *       https://www.enuri.com/etc/provision.jsp
 *
 * ── 🔴 정정 — 이 조항 «하나만» 으로 STOP 하지 않는다 (CPO 확정 2026-10-04) ──
 * 처음에 「약관 제24조/제12조가 있으니 자동수집 금지」로 적었다. **그 일반화는
 * 틀렸다.** 위 두 인용은 공정위 «표준 전자상거래 약관» 문구이고 거의 모든 한국
 * 쇼핑몰에 글자까지 같이 들어 있다 — 테니스스퀘어(제22조)도 동일했다.
 * 그 기준이면 **이미 운영 중인 어댑터 여덟이 전부 STOP 대상** 이 되어 일관성이
 * 깨진다. 030 이 looxloo 를 AUTO_SCRAPE 로 넣은 실제 근거는 약관이 아니라
 * *「robots.txt가 검색/상품 경로를 막지 않고 ClaudeBot도 명시적으로 허용」* 이었다.
 *
 * 053 이 STOP 한 기준은 그보다 «강한» 것이었다:
 *     kakaku.com   약관이 「보관」 자체를 명시적으로 금지(제13조)
 *     Yahoo!       공식 API 가 「비상용 목적만」을 명시
 *
 * 🔴 그래서 채택 기준을 하나로 통일한다(기존 여덟과 신규 후보에 같이 적용):
 *     STOP      자동수집/크롤링 금지 명시 · 상업적 데이터 수집·복제 금지 명시 ·
 *               제휴 없이 이용 제한 명시 · robots 가 해당 경로 차단
 *     계속 검토  표준 전자상거래 약관 · 일반 저작권 귀속 조항 ·
 *               robots 가 검색/상품 경로 허용
 *     애매하면   AUTO 로 만들지 않고 «보류» 한다
 *
 * ── 🔴 그러면 포털을 왜 제외하는가 — «전략» 이다 ─────────────────────────
 * CPO 확정: *「가격비교 포털 자동스크래핑은 하지 않는다. 실제 판매처 자동조사를
 * 확보한다.」* 포털은 「가격 정보 집계」 자체가 상품이고, 판매처는 가격이 판매
 * 조건이다 — 그 차이가 이 저장소에 포털 어댑터가 0개인 이유와 맞는다.
 * 에누리는 추가로 제10조가 *「서비스를 이용자의 영리 목적으로 활용하는 행위」* 를
 * «별도» 금지해 표준 조항보다 넓다 — 그쪽은 독립적인 STOP 근거가 된다.
 *
 * 그래서 둘 다 파서를 만들지 «않는다».
 * 그 둘은 `collection_strategy='MANUAL'` 로 남는다: 셀러가 직접 열어 보는
 * 참고 소스이고, 우리가 긁어 저장하는 소스가 아니다.
 *
 * 🔴 **그러므로 자동수집을 늘리는 길은 포털이 아니라 「판매처」 다.** 위 여덟 개가
 * 전부 그 길이었다. 테니스 자동수집을 만들려면 테니스를 «파는» 국내 쇼핑몰의
 * robots·약관을 확인해 어댑터를 하나 더 붙인다 — 포털을 긁는 쪽으로 가지 않는다.
 * 공식 API·제휴는 CEO 결정 사항이다(CTO 가 제휴를 신청하지 않는다).
 *
 * ── 어댑터가 약속하는 것 (입력 · 출력 · 실패) ───────────────────────────────
 *   입력  PriceSourceSearchInput — 검색어 한 개와, 카탈로그가 «선언한» 통화.
 *         어댑터는 통화를 지어내지 않는다(응답에 통화 필드가 없는 소스가 있다 —
 *         Rakuten 이 그렇다). 카탈로그가 통화를 모르면 null 이 그대로 온다.
 *   출력  ComparisonCandidate[] — 이 저장소가 이미 쓰던 공통 형태 그대로다.
 *         🔴 이 형태 어디에도 «어떻게 수집했는가»를 적는 칸이 없다. 그것이
 *            MI 가 수집 방법을 모른다는 뜻이고, 이번 표준의 전부다.
 *   실패  던진다(throw). 호출부가 status="error" 로 옮긴다 — 기존 동작 그대로.
 *         🔴 단, «자격증명이 없다»는 실패가 아니다. readiness() 가 호출 전에
 *            NOT_CONFIGURED 로 답하고, 호출부는 요청 자체를 보내지 않는다.
 *            그래야 "키가 없다"와 "찾은 게 없다"가 화면에서 구분된다.
 *
 * ── 왜 이 «최소» 형태인가 ───────────────────────────────────────────────────
 * 오늘 필요한 종류는 둘뿐이다: API 하나(Rakuten) · 기존 WEB 파서 여럿.
 * FEED 는 값만 정의해 두고 구현체를 만들지 않는다 — 공식 피드를 쓰는 소스가
 * 아직 한 곳도 없다. 없는 소스를 위해 추상을 미리 넓히지 않는다(CEO 명시).
 */
export type PriceSourceCollectionMethod = "API" | "FEED" | "WEB";

/**
 * 🔴 «자격증명이 없다»를 «결과가 없다»와 구분하기 위한 유일한 자리.
 *
 * 빈 배열을 돌려주면 화면은 "그 사이트에 그 상품이 없다"고 말한다. 키가 없어서
 * 아예 물어보지도 못한 것을 그렇게 말하면 거짓말이다 — 이 저장소가 반복해서
 * 고쳐 온 실패(unsupported vs NO_RESULT, BLOCKED vs 결과없음)와 같은 종류다.
 */
export type PriceSourceReadiness =
  | { state: "READY" }
  /** missing: 비어 있는 환경변수 «이름»만 담는다. 🔴 값은 절대 담지 않는다. */
  | { state: "NOT_CONFIGURED"; missing: string[] };

export interface PriceSourceSearchInput {
  /** 이번에 실제로 보낼 검색어 한 개. 여러 검색어를 차례로 시도하는 정책은
   * 호출부(searchOneDomesticShop)의 몫이지 어댑터의 몫이 아니다. */
  term: string;
  /** comparison_shops.currency / domestic_price_sources.currency 가 선언한 통화.
   * 소스 응답에 통화가 들어 있지 않을 때 이 값을 쓴다 — 국가나 도메인에서
   * 통화를 «추론»하지 않는다. */
  currency: string | null;
}

export interface PriceSourceAdapter {
  domain: string;
  /**
   * 이 도메인이 어느 카탈로그 테이블에 사는가. comparison_shops 와
   * domestic_price_sources 는 029 가 분리를 결정했고 FK 가 물려 있어 합치지
   * 않는다(051 주석) — 등록부는 하나로 모으되 어느 테이블 소속인지는 사실대로
   * 적어 둔다. supportsComparisonShopSearch / supportsDomesticShopSearch 가
   * 서로의 도메인을 잘못 "지원한다"고 답하지 않게 하는 것이 유일한 용도다.
   */
  catalog: "OVERSEAS" | "DOMESTIC";
  /** 🔴 표시·감사용이다. 호출부가 이 값으로 분기하지 않는다(검증:
   * price-source-adapter-contract.test.ts). 분기하는 순간 수집 방법이 다시
   * 위로 새어 나간다. */
  method: PriceSourceCollectionMethod;
  /** 자격증명이 필요 없는 어댑터는 항상 READY 다. */
  readiness(): PriceSourceReadiness;
  search(input: PriceSourceSearchInput): Promise<ComparisonCandidate[]>;
  /**
   * 점수(withConfidence)가 매겨진 «뒤에만» 할 수 있는 추가 확인. 상세 재조회는
   * matchLevel 이 very_high/high 인 후보만 대상이라(비용 상한,
   * selectCandidatesForDetailConfirmation) search() 안에서는 할 수 없다.
   * 없으면 이 단계를 건너뛴다.
   */
  enrichScored?(candidates: ComparisonCandidate[], query?: ComparisonQuery): Promise<ComparisonCandidate[]>;
}

/** 자격증명이 필요 없는 어댑터(=기존 WEB 파서 전부)가 쓰는 readiness. */
const ALWAYS_READY = (): PriceSourceReadiness => ({ state: "READY" });

/**
 * P0-A.29-E ㉮(CEO 지시, 2026-09-20) — **원상품이 고른 옵션과 «같은» 옵션의
 * 가격을 고른다.**
 *
 * 실측(junioredition, 2026-09-20): 한 상품이 사이즈마다 £115/£119/£123 이고
 * 신발 카테고리의 45%가 그렇다. 지금까지 후보 가격은 「구매 가능한 첫 옵션」
 * 이었으므로, 원상품이 UK 11 을 골랐어도 후보는 UK 4 가격과 비교되고 있었다.
 *
 * 🔴 사이즈를 «환산» 하지 않는다. 문자열이 똑같을 때만 같은 옵션으로 본다 —
 *    실측에서 샵마다 표기가 전부 달랐다(`29 EUR (UK 11)` / `29 EU (11 Little
 *    Kid US)` / `22` / `35`). 같은 샵 안에서는 옵션 값 문자열의 89%가 상품끼리
 *    재사용되어 문자열 일치가 안전하다. 샵 간 환산은 별건이다(CEO §11 금지).
 *
 * 🔴 옵션 값이 하나뿐인 상품(SINGLE_PRICE)은 애초에 어긋날 수가 없다. 그런
 *    상품까지 「확인 필요」로 만들면, 실측상 절반이 넘는 멀쩡한 가격이 이유
 *    없이 사라진다.
 */
function resolveSameOptionPrice(
  variants: CanonicalProductVariant[] | undefined,
  selected: Record<string, string> | undefined,
): {
  price?: { amount: number; currency: string };
  match?: ComparisonCandidate["priceOptionMatch"];
  optionValues?: Record<string, string>;
} {
  const priced = (variants ?? []).filter((v) => v.price != null);
  if (priced.length === 0) return {};
  const distinct = new Set(priced.map((v) => `${v.price?.amount} ${v.price?.currency}`));
  // 값이 하나면 어느 옵션을 고르든 같은 숫자다 — 판단할 것이 없다.
  if (distinct.size === 1) return { match: "SINGLE_PRICE", optionValues: priced[0].optionValues };
  if (!selected || Object.keys(selected).length === 0) return { match: "OPTION_MISMATCH" };

  const hit = priced.find((v) =>
    Object.entries(selected).every(([name, value]) => v.optionValues?.[name] === value),
  );
  if (!hit) return { match: "OPTION_MISMATCH" };
  return { price: hit.price, match: "SAME_OPTION", optionValues: hit.optionValues };
}

/** Sprint B-1.5/B-1.8 — search-suggest.json 의 가격은 신뢰하지 않는다(B-1.4 실측:
 * Vercel 에서 로케일 프리픽스를 줘도 기본 통화 숫자가 그대로 돌아옴). 검색은
 * "후보 발견"까지만 담당하고, 실제 판매가/통화는 이미 검증된 상품 상세 JSON
 * 엔드포인트(fetchShopifyProductJson, B-1.1 에서 /meta.json 기준으로 정확성
 * 확인됨)에서 다시 확정한다.
 *
 * B-1.8 — "동일상품일 가능성"(matchLevel)과 "가격을 확인했는지"(priceSource)는
 * 별개 상태다. matchLevel 이 very_high/high 인 후보만 상세 확인 대상으로 삼고,
 * 그중에서도 최대 MAX_DETAIL_CONFIRMATIONS_PER_SHOP 건까지만 실제로 요청한다.
 *
 * P-4-DATA-6 P0-2(CPO 지시, 2026-08-29) — candidate 상세조회는 항상 로케일 없는
 * 기본 URL(=매장 기준통화)만 쓴다. Shopify Markets 자체 환산 KRW 가 price 필드에
 * 섞이면 우리 앱의 Frankfurter/ECB 환율과 최대 6% 차이가 난다(실측 P-4-DATA-5).
 *
 * P-4-DATA-4(CPO 지시, 2026-08-29: "조용한 실패를 금지한다") — 검증을 시도한
 * 후보는 성공/실패 여부와 무관하게 verificationAttempted=true 를 남긴다. 실패
 * 시에는 price 필드를 건드리지 않는다(priceStatus 가 PRICE_UNAVAILABLE 이면 UI 가
 * 숫자를 절대 보여주지 않으므로 안전).
 *
 * 🔴 이 함수는 GOLF-01.5 축 C 에서 index.ts 로부터 «그대로» 옮겨 왔다. 한 줄도
 *    바꾸지 않았다 — 옮긴 이유는 Shopify 어댑터가 자기 후처리를 자기 안에
 *    숨기게 하기 위해서다. index.ts 는 계속 이 이름을 re-export 한다. */
export async function enrichCandidatePrices(
  candidates: ComparisonCandidate[],
  shopDomain: string,
  /** P0-A.29-D ㉯ — 주면 「동일 모델 · 옵션 다름」이 상세확인 슬롯에 들어온다.
   *  안 주면 예전 동작 그대로다(국내 경로). 호출 상한은 어느 쪽이든 같다. */
  query?: ComparisonQuery,
): Promise<ComparisonCandidate[]> {
  /**
   * 🔴🔴 WU-055 — **이미 «상세 페이지에서» 읽은 가격을 되돌리지 않는다.**
   *
   * 이 함수의 전제는 「후보 가격은 **검색 목록** 에서 왔으므로 아직 미검증」이고, 그래서
   * 전부 `UNVERIFIED_SEARCH` 로 시작한 뒤 Shopify 상세를 열어 승격했다.
   * 🔴 그 전제가 **transient URL 경로에서는 거짓** 이다 — 거기서는 후보가 애초에
   *    상세 페이지를 열어서 만들어진다(`factsFromProductUrl`).
   *
   * 🟢 판정 기준을 **새로 만들지 않는다** — 이 리포의 단일 규칙(`derivePriceStatus` ·
   *    match.ts:537)이 이미 `priceSource === "detail"` 을 검증된 가격으로 정의한다.
   *    여기서는 그 값을 **덮어쓰지 않을** 뿐이다.
   *
   * 🔴 영향 범위가 transient 경로로 **한정된다**(전수 확인):
   * ```
   * 이 함수의 호출부는 둘뿐 — shopifySuggestAdapter(:345) · transient 루프(runner:1078)
   * shopify-suggest 후보는 priceSource 를 세우지 않는다 → 이 분기에 들어오지 않는다
   * priceSource "detail" 을 세우는 bobochoses.com 어댑터는 **enrichScored 가 없다**
   *   → 이 함수를 애초에 타지 않는다
   * ```
   */
  const withDefaultSource: ComparisonCandidate[] = candidates.map((c) =>
    c.priceSource === "detail"
      ? { ...c, priceStatus: "VERIFIED_CURRENT" as const, verificationAttempted: true }
      : { ...c, priceSource: "search" as const, priceStatus: "UNVERIFIED_SEARCH" as const, verificationAttempted: false },
  );
  const eligibleIndexes = selectCandidatesForDetailConfirmation(withDefaultSource, query);
  if (eligibleIndexes.length === 0) return withDefaultSource;

  const origin = `https://www.${shopDomain.replace(/^www\./, "")}`;

  await Promise.all(
    eligibleIndexes.map(async (i) => {
      const candidate = withDefaultSource[i];
      const handle = extractShopifyHandle(candidate.url);
      if (!handle) return;
      try {
        const detail = await fetchShopifyProductJson(`${origin}/products/${handle}`);
        if (detail?.productData.price) {
          const onOption = resolveSameOptionPrice(detail.productData.variants, query?.selectedOptionValues);
          withDefaultSource[i] = {
            ...candidate,
            price: onOption.price ?? detail.productData.price,
            regularPrice: detail.productData.regularPrice ?? null,
            priceSource: "detail",
            priceStatus: "VERIFIED_CURRENT",
            verificationAttempted: true,
            priceOptionMatch: onOption.match,
            priceOptionValues: onOption.optionValues,
          };
        } else {
          withDefaultSource[i] = { ...candidate, priceStatus: "PRICE_UNAVAILABLE", verificationAttempted: true };
        }
      } catch {
        withDefaultSource[i] = { ...candidate, priceStatus: "PRICE_UNAVAILABLE", verificationAttempted: true };
      }
    }),
  );

  return withDefaultSource;
}

/** N-4.18-Q3 PART E-2/E-10(대표님 지시, 2026-08-27) — RULII/FORETFORET 둘 다 검색
 * 목록 HTML/AJAX 응답 자체에는 품절 신호가 없다(실측 확인). 반면 상세페이지에는
 * 각자 실측 검증된 soldOut 신호가 있다. 그래서 매칭 신뢰도가 높은
 * (very_high/high) 후보만, Sprint B-1.8 과 같은 상한으로 상세페이지를 재확인해
 * soldOut 을 채운다. 실패해도 매칭 결과 자체는 지우지 않고 soldOut 만 비워둔다
 * (추측 금지).
 *
 * 🔴 index.ts 에서 그대로 옮겨 왔다(enrichCandidatePrices 와 같은 이유·같은 방식). */
export async function enrichSoldOutViaDetail(
  candidates: ComparisonCandidate[],
  fetchDetail: (url: string) => Promise<{ soldOut: boolean | null; identifierEvidence?: CandidateIdentifierEvidence[] }>,
  query?: ComparisonQuery,
): Promise<ComparisonCandidate[]> {
  const eligible = selectCandidatesForDetailConfirmation(candidates, query);
  if (eligible.length === 0) return candidates;
  const result = [...candidates];
  await Promise.all(
    eligible.map(async (i) => {
      try {
        const detail = await fetchDetail(candidates[i].url);
        result[i] = {
          ...candidates[i],
          soldOut: detail.soldOut,
          /** 🔵 MI-CANDIDATE-IDENTIFIER-EVIDENCE — 같은 상세 응답의 페이지 식별자를 출처별로 덧붙인다(판정 입력 아님). */
          identifierEvidence: mergeIdentifierEvidence(candidates[i].identifierEvidence, detail.identifierEvidence),
          detailFetchStatus: "FETCHED",
        };
      } catch {
        /** 🔵 MI-CANDIDATE-FIRST-PASS — 요청 실패를 «원천 부재» 와 구분해 남긴다(재시도하지 않는다). */
        result[i] = { ...candidates[i], detailFetchStatus: "FAILED" };
        // soldOut 미채움 유지 — 검색 매칭 결과 자체는 그대로 둔다
      }
    }),
  );
  return result;
}

/** N-3.11/N-3.12 Part A — 실제로 /search/suggest.json 이 표준 Shopify 응답
 * 구조를 준다고 «직접 fetch 로 확인한» 도메인만 여기 있다(2026-08-12 실측,
 * /cart.json 의 currency 필드까지 재확인). searchShopifySuggest 는 도메인에
 * 종속되지 않으므로 사이트마다 파서를 만들지 않는다. */
const SHOPIFY_SUGGEST_DOMAINS = [
  "junioredition.com",
  "nickis.com",
  "isolabellakids.com",
  "petitemaisonkids.com",
  "shoppiccoliandco.com",
  "kidswearcollective.com",
  "kidsatelier.com",
  "designerkidswear.com",
  "kidbizkid.com",
  "villagekids.co.uk",
  "folkberlin.com",
] as const;

function shopifySuggestAdapter(domain: string): PriceSourceAdapter {
  return {
    domain,
    catalog: "OVERSEAS",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term, currency }) => searchShopifySuggest(domain, currency, term),
    enrichScored: (candidates, query) => enrichCandidatePrices(candidates, domain, query),
  };
}

/**
 * ── 등록부 (이 배열이 "우리가 자동으로 읽을 수 있는 소스"의 유일한 진실) ──────
 *
 * 🔴 여기에 없는 도메인은 자동으로 unsupported 가 된다. 하드코딩된 사이트
 *    «허용 목록»이 아니라 «파서 존재 여부»다 — comparison_shops 28행 ·
 *    domestic_price_sources 18행 중 실제 구현체가 있는 것만 여기 있다.
 */
const PRICE_SOURCE_ADAPTERS: PriceSourceAdapter[] = [
  ...SHOPIFY_SUGGEST_DOMAINS.map(shopifySuggestAdapter),
  {
    // Childrensalon 은 검색 HTML 자체에서 실제 판매가를 직접 파싱한다(상세
    // 페이지를 따로 조회하지 않음). P-4-DATA-4 이후 그 값도 예외 없이
    // UNVERIFIED_SEARCH 로 남는다 — 별도의 상세 조회 경로가 이 사이트에 아직
    // 없으므로 enrichScored 가 없다(withConfidence 의 derivePriceStatus 가
    // priceSource!=="detail" 이면 자동으로 그렇게 분류한다).
    domain: "childrensalon.com",
    catalog: "OVERSEAS",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term, currency }) => searchChildrensalon(currency, term),
  },
  {
    // GOLF-01.5 축 C — 이 표준의 «첫 번째 실제 수집 어댑터»(CEO 지시).
    // 🔴 자격증명이 저장소·환경에 없다. readiness() 가 그 사실을 정직하게
    //    말하고, 호출부는 요청을 보내지 않는다. 키가 들어오는 순간 배선은
    //    이미 끝나 있으므로 값이 그대로 흐른다.
    domain: "rakuten.co.jp",
    catalog: "OVERSEAS",
    method: "API",
    readiness: () => {
      const missing = missingRakutenCredentials();
      return missing.length === 0 ? { state: "READY" } : { state: "NOT_CONFIGURED", missing };
    },
    search: ({ term, currency }) => searchRakutenIchiba(term, currency),
  },
  {
    domain: "looxloo.com",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchLooxloo(term),
  },
  {
    // bobochoses.com 만 priceSource 를 "detail" 로 강제한다 — 검색 결과 자체가
    // 상세 가격이기 때문이다(다른 도메인은 검색 목록 가격을 그대로 쓰므로 이
    // 필드를 건드리지 않는다). index.ts 에 있던 규칙 그대로 옮겼다.
    domain: "bobochoses.com",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: async ({ term }) => {
      const candidates = await searchBoboChosesKorea(term);
      return candidates.map((c) => ({ ...c, priceSource: "detail" as const }));
    },
  },
  {
    domain: "rulii.co.kr",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchRulii(term),
    enrichScored: (candidates, query) => enrichSoldOutViaDetail(candidates, fetchRuliiProductPrice, query),
  },
  /* ══ TENNIS AUTO 1호 (CPO 확정 2026-10-04) ══════════════════════════════
     스카이스포츠 — 국내 테니스 전문점. 후보 11곳을 같은 기준으로 재서 통과한
     곳이다(skysport.ts 주석에 robots·약관·실측 근거). 🔴 `enrichScored` 를
     붙이지 «않았다» — 목록의 `data-price` 가 이미 판매가·소비자가를 주므로
     상세 재조회가 필요 없다. 필요 없는 요청을 사이트에 보내지 않는다. */
  {
    domain: "skysport.co.kr",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchSkysport(term),
  },
  {
    domain: "deuxbebe.com",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchDeuxbebe(term),
  },
  /** MI-DISCOVERY-P5.2 Step 3 — 상품명에 브랜드 품번을 그대로 적는 판매처다
   *  (littleluna.ts 주석의 실측). enrichScored 를 달지 않는다 — 목록에서 품절을
   *  이미 읽으므로(`<span class="soldOut">`) 상세 재조회가 필요 없다. */
  {
    domain: "littleluna.co.kr",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchLittleluna(term),
  },
  {
    domain: "chocoel.co.kr",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchChocoel(term),
  },
  {
    domain: "foretforet.com",
    catalog: "DOMESTIC",
    method: "WEB",
    readiness: ALWAYS_READY,
    search: ({ term }) => searchForetforet(term),
    enrichScored: (candidates, query) => enrichSoldOutViaDetail(candidates, fetchForetforetProductPrice, query),
  },
];

/** 실측으로 확인되지 않은 사이트(chocoel/deuxbebe)에 enrichScored 를 달지
 * 않은 것은 «아직 신호를 못 찾았다»는 뜻이지 «판매중»이라는 뜻이 아니다 —
 * soldOut 은 그대로 null 로 남는다(추측 금지, 038 주석의 원칙 그대로). */
const ADAPTER_BY_DOMAIN = new Map(PRICE_SOURCE_ADAPTERS.map((a) => [a.domain, a]));

export function findPriceSourceAdapter(
  domain: string,
  catalog: "OVERSEAS" | "DOMESTIC",
): PriceSourceAdapter | null {
  const adapter = ADAPTER_BY_DOMAIN.get(domain);
  return adapter && adapter.catalog === catalog ? adapter : null;
}

/** 테스트/감사용 — 등록부 전체를 읽기 전용으로 노출한다. */
export function listPriceSourceAdapters(): readonly PriceSourceAdapter[] {
  return PRICE_SOURCE_ADAPTERS;
}
