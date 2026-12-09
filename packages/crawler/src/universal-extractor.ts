import { normalizeOptionModel } from "./common-option-model";
import type { Page } from "playwright-core";
import type { ExtractedImage } from "@commerce/shared";
import { launchChromium } from "./browser-launcher";
import { loadCrawlerConfig } from "./config";
import {
  extractProductData,
  type ExtractedProductData,
  type ProductDataSource,
} from "./product-data-extractor";
import { acquireDomainSlot, recordRateLimitResponse } from "./rate-limit/domain-rate-limiter";
import { scoreAndFilter, type ExtractionTrace } from "./scoring";
import { findSourceRepresentativeImageUrl } from "./source-representative";
import { fetchHtmlDirect } from "./utils/direct-html-fetch";
import { expectedCurrencyFor, withSourceCurrency } from "./source-currency-policy";
import { trySiteStrategies } from "./site-strategies/registry";
import { jsonLdStrategy } from "./strategies/json-ld.strategy";
import { openGraphStrategy } from "./strategies/open-graph.strategy";
import { shopifyStrategy } from "./strategies/shopify.strategy";
import { nextDataStrategy } from "./strategies/next-data.strategy";
import { domScanStrategy } from "./strategies/dom-scan.strategy";
import { tennisWarehouseStrategy } from "./strategies/tennis-warehouse.strategy";
import type { ExtractionContext, ExtractionStrategy, ImageCandidate, StrategySource } from "./strategies/types";
import { withTimeout } from "./with-timeout";

const STRATEGIES: ExtractionStrategy[] = [
  jsonLdStrategy,
  openGraphStrategy,
  shopifyStrategy,
  nextDataStrategy,
  /* P2-1 C — 사이트 전용 갤러리. 🔴 `canHandle()` 이 호스트+마커를 둘 다 보므로
     다른 사이트에서는 돌지 않는다. 범용 전략을 «대체하지» 않고 후보를 더한다
     (제목·가격·옵션은 그대로 범용 경로가 만든다 — tryFastPath 처럼 파이프라인을
     단축하지 않는 것이 이 자리를 고른 이유다). */
  tennisWarehouseStrategy,
  domScanStrategy,
];

export interface UniversalExtractOptions {
  /** true면 각 후보의 점수/제외사유를 담은 trace를 함께 반환한다(Extractor Test 페이지용). */
  debug?: boolean;
}

export interface UniversalExtractResult {
  images: ExtractedImage[];
  trace?: ExtractionTrace[];
  strategyCounts?: Record<StrategySource, number>;
  productData: ExtractedProductData;
  productDataSources: Record<string, ProductDataSource>;
  /**
   * A-1 — 원소스가 **명시한** 대표 이미지 URL. 없으면 `null`/`undefined`.
   *
   * 🔴 조건은 「schema.org Product 의 image 가 «단일 선언»」 하나다 — 근거와
   * 한계는 `findSourceRepresentativeImageUrl` 주석에 있다. 배열 · 0개 · 2개 이상
   * · og:image 는 **대표로 확정하지 않는다**. 그때 이 값은 비고, 호출부는 기존
   * 선정 로직(PRODUCT+해상도 → images[0])을 그대로 쓴다.
   *
   * 🔴 `images[]` 와 «짝지을» 값이다. 호출부가 이 URL 의 인덱스를 찾아 다운로드
   * 파일명(`0000`·`0001`…)과 맞춘다 — `downloader.service.ts` 가 배열 인덱스를
   * 파일명으로 쓰고 그것이 그대로 이미지 id 가 되므로, 레이어마다 플래그를 들고
   * 다니는 구조를 만들 필요가 없다.
   *
   * 🔴 site-strategy 빠른 경로(아래 첫 `return`)에서는 채우지 않는다 — 그 경로는
   * 원문 HTML 을 들고 있지 않다. 비면 기존 로직으로 내려가므로 회귀가 아니라
   * «적용 범위» 의 차이다.
   */
  sourceRepresentativeUrl?: string | null;
}

async function autoScroll(page: Page, passes: number): Promise<void> {
  for (let i = 0; i < passes; i++) {
    await page.evaluate(async () => {
      await new Promise<void>((resolve) => {
        let scrolled = 0;
        const step = 400;
        const timer = setInterval(() => {
          window.scrollBy(0, step);
          scrolled += step;
          if (scrolled >= document.body.scrollHeight) {
            clearInterval(timer);
            resolve();
          }
        }, 150);
      });
    });
  }
}

async function runStrategies(ctx: ExtractionContext): Promise<ImageCandidate[]> {
  const results = await Promise.all(
    STRATEGIES.filter((strategy) => strategy.canHandle(ctx)).map((strategy) =>
      strategy.extract(ctx).catch(() => [] as ImageCandidate[]),
    ),
  );
  return results.flat();
}

function countBySource(candidates: ImageCandidate[]): Record<StrategySource, number> {
  const counts: Record<StrategySource, number> = {
    "json-ld": 0,
    "open-graph": 0,
    shopify: 0,
    "next-data": 0,
    "dom-scan": 0,
    "tennis-warehouse": 0,
    prestashop: 0,
  };
  for (const candidate of candidates) counts[candidate.source]++;
  return counts;
}

/** SiteStrategy(Partial<ExtractedProductData>)가 채운 필드를 전부 "shopify-json"
 * 출처로 표시한다 — canonical-product.ts의 confidence 계산이 이 값을 읽는다. */
function buildSiteStrategySources(
  data: Partial<ExtractedProductData>,
): Record<string, ProductDataSource> {
  const sources: Record<string, ProductDataSource> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value == null) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    sources[key] = "shopify-json";
  }
  return sources;
}

/**
 * Playwright를 아예 켜지 않고 등록된 SiteStrategy(현재는 Shopify)만으로 이미지+
 * 상품데이터를 확정할 수 있는지 시도한다. URL이 어떤 전략에도 안 걸리거나, 걸려도
 * 실제 fetch가 실패하면 null을 반환해 호출부가 기존 Playwright 파이프라인을
 * 그대로 타게 한다 — 이 경로를 타지 않는 사이트는 동작이 전혀 바뀌지 않는다.
 */
async function tryFastPath(
  url: string,
  config: ReturnType<typeof loadCrawlerConfig>,
  debug: boolean,
): Promise<UniversalExtractResult | null> {
  const siteResult = await trySiteStrategies(url);
  if (!siteResult) return null;

  const { images, trace } = scoreAndFilter(siteResult.images, config);
  if (images.length === 0) return null;

  /**
   * 🔴🔴🔴 WU-137 류 재발 방지 — **칸을 손으로 옮기지 않는다.**
   *
   * WU-137 은 이 리터럴이 `siteBrandName` 을 빠뜨려 운영 브랜드 복구가 한 번도
   * 발화하지 못한 것을 고쳤다. 🔴 그런데 **고친 방식이 칸 하나를 더 적는 것** 이어서
   * 같은 구멍이 그대로 남아 있었다 — `ExtractedProductData` 칸 20 중 **다섯 칸**
   * (`available` · `priceValidity` · `priceRawText` · `manufacturer` ·
   * `selectedVariant`)이 여기서 버려지고 있었다. 🔴 그중 **넷은 전략이 실제로 채운다**:
   * ```
   * shopify   (.json)  available · selectedVariant   (shopify-product-json.ts:617·624)
   * prestashop         available · priceValidity · priceRawText
   *                    (prestashop.site-strategy.ts:259·264·269)
   * manufacturer       🟢 현재 어느 전략도 채우지 않는다(느린 경로 전용) — 선제 복구다
   * ```
   *
   * 🔴 그중 **피해가 확정된 것은 가격 두 칸** 이다 — 가격 텍스트는 찾았는데 파싱에
   *    실패한 경우(`priceValidity = "INVALID"` + 원문 `priceRawText`)가 이 경로를
   *    지나면 `canonical-product.ts:370` 의 폴백이 그것을 **`"MISSING"`(값이 없다)**
   *    으로 바꾸고 **원문이 사라진다.** 표준 §0.3 의 ③「누락 ↔ 불일치 구분」과
   *    ④「원본 + 정규화 둘 다 보존」이 정확히 그 자리에서 깨진다.
   * 🔴 나머지 둘은 **피해를 측정하지 않았다**(「없다」로 적지 않는다) —
   *    `available` 은 `canonical-product` 가 읽지 않고(소비처 0),
   *    `selectedVariant` 는 canonical 이 읽지만(:435) 거기서 화면이
   *    `selectedOptionValues` 로 넘기는 배선이 **없다**(그 계약은 살아 있다:
   *    `comparison/search/route.ts:16` → `price-source-adapter.ts:288`).
   *
   * 🟢 전개(spread)로 바꾼다 — 전략이 채운 칸은 **전부** 그대로 지나고, 새 칸이
   *    생겨도 이 함수를 고칠 필요가 없다(= 같은 버그가 구조적으로 재발하지 않는다).
   * 🔴 **아래 두 줄은 반드시 전개보다 아래** 여야 한다 — `options` 는 필수 칸이라
   *    `?? []` 가 필요하고, 옵션 축은 P5.6 Phase 1 의 「같은 문」
   *    (`normalizeOptionModel`)이 소유한다. 그 함수는 **모든 경로에서 두 칸을 함께
   *    반환** 하므로 전개가 들여보낸 원본 축이 남는 일은 없다.
   * 🟢 `productDataSources` 는 바뀌지 않는다 — `buildSiteStrategySources` 가
   *    `siteResult.productData`(원본)를 받는다.
   * 🟢 `UniversalExtractResult.sourceRepresentativeUrl` 은 이 타입의 칸이 **아니다** —
   *    이 경로에서 그 칸을 채우지 않는다는 기존 결정은 그대로다.
   */
  const productData: ExtractedProductData = {
    ...siteResult.productData,
    options: siteResult.productData.options ?? [],
    /* 🔴 P5.6 Phase 1 — 사이트 전략 결과도 «같은 문» 을 지난다(common-option-model.ts). */
    ...normalizeOptionModel(siteResult.productData.optionGroups, siteResult.productData.variants),
  };

  return {
    images,
    trace: debug ? trace : undefined,
    strategyCounts: countBySource(siteResult.images),
    productData,
    productDataSources: buildSiteStrategySources(siteResult.productData),
  };
}

/**
 * 구조화 데이터 계열(JSON-LD/OpenGraph/Shopify/Next) Strategy를 전부 병렬로 시도해서
 * 후보 풀에 합치고, DOM 스캔은 항상 함께 돌려 안전망 역할을 하게 한다(구조화 데이터는
 * 보통 대표 이미지 1장뿐이라 이것만으로는 갤러리 전체를 못 채운다). 후보가 하나도 없으면
 * (완전 실패) 스크롤/대기를 늘려 한 번만 재시도한다.
 */
export async function universalExtract(
  url: string,
  options: UniversalExtractOptions = {},
): Promise<UniversalExtractResult> {
  const config = loadCrawlerConfig();

  // Epic 1-3: Shopify처럼 Playwright 없이도 신뢰도 높은 데이터를 얻을 수 있는
  // 사이트는 브라우저를 켜기 전에 먼저 시도한다 — 이 URL이 어떤 SiteStrategy에도
  // 안 걸리면 fastResult는 null이고, 그 아래 기존 Playwright 파이프라인이 지금까지와
  // 완전히 동일하게 실행된다(회귀 없음).
  const fastResult = await tryFastPath(url, config, options.debug ?? false);
  if (fastResult) return fastResult;

  const browser = await launchChromium();

  try {
    // 기본 Playwright 컨텍스트는 navigator.webdriver=true 등 자동화 신호를 그대로
    // 노출해서 일부 사이트(Zalando/Babyshop처럼 엔터프라이즈급 봇 차단이 걸린 곳)가
    // 페이지 콘텐츠 자체를 안 내려준다. 실제 Chrome처럼 보이도록 UA/locale/헤더를
    // 맞춘다 — 강력한 지문 인식(Cloudflare/Akamai 등)까지 뚫는다는 보장은 없지만
    // 비용 없이 시도할 가치가 있는 최소한의 개선이다.
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      locale: "en-US",
      timezoneId: "Europe/Amsterdam",
      extraHTTPHeaders: {
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    // 채팅 위젯/분석 스크립트가 계속 폴링하는 사이트(특히 Shopify)는 네트워크가 절대
    // idle 상태가 안 돼서 networkidle 대기가 타임아웃난다. 그런 경우 페이지 자체는
    // 이미 렌더링됐을 가능성이 높으니 domcontentloaded로 한 번 더 시도해서 살린다.
    //
    // Epic 4: 이 네비게이션도 도메인별 속도 제어를 거친다 — 같은 인스턴스에서 같은
    // 도메인으로 짧은 시간에 여러 번 재시도/재검증할 때 요청이 몰리는 걸 줄인다.
    // 429를 받으면 recordRateLimitResponse가 그 도메인을 blockedUntil까지 쉬게
    // 기록해서, 다음 요청(같은 URL의 재시도든 다른 이미지 다운로드든)이 곧바로
    // 같은 벽에 다시 부딪히지 않게 한다.
    // OVERSEAS-PRICE-ORIGINAL-FALLBACK-1(CPO 지시, 2026-09-10) — page.goto가 4xx/5xx를
    // 받아도 여태 아무도 확인하지 않았다. 오류 페이지를 정상 HTML처럼 파싱해서
    // 상품 정보가 통째로 비는데도 조용히 지나갔다(실측: smallable.com 403).
    let navigationStatus: number | null = null;
    let usedDirectFallback = false;
    // OVERSEAS-CURRENCY-POLICY-1 — 등록된 source만 원본 통화를 요청하는 URL로 바꾼다.
    // 등록되지 않은 사이트는 원본 URL 그대로다(모든 사이트에 파라미터를 붙이지 않는다).
    // 저장/상대경로 해석에 쓰는 url은 건드리지 않고, 실제 가져오기에만 쓴다.
    const fetchUrl = withSourceCurrency(url);
    const releaseDomainSlot = await acquireDomainSlot(url);
    try {
      let response;
      try {
        response = await page.goto(fetchUrl, {
          waitUntil: "networkidle",
          timeout: config.navigationTimeoutMs,
        });
      } catch (error) {
        console.warn(
          `[universal-extractor] networkidle 대기 타임아웃, domcontentloaded로 재시도: ${url}`,
          error,
        );
        response = await page.goto(fetchUrl, {
          waitUntil: "domcontentloaded",
          timeout: config.navigationTimeoutMs,
        });
        await page.waitForTimeout(2000);
      }
      if (response) {
        const headers = await response.allHeaders().catch(() => ({}) as Record<string, string>);
        recordRateLimitResponse(url, response.status(), headers["retry-after"] ?? null);
        navigationStatus = response.status();
      }
    } finally {
      releaseDomainSlot();
    }
    // autoScroll()은 document.body.scrollHeight가 안정될 때까지 페이지 내부에서
    // 폴링하는데, Playwright의 page.evaluate()에는 자체 timeout이 없어서 스크롤
    // 높이가 계속 늘어나는 사이트(무한 캐러셀/지연 로딩 등)에서는 영원히 안 끝날 수
    // 있다. navigationTimeoutMs를 그대로 재사용해 같은 한도로 묶는다.
    await withTimeout(autoScroll(page, 1), config.navigationTimeoutMs, "autoScroll(pass=1)");
    await page.waitForTimeout(500);

    let html = await page.content();

    // 차단당한 경우에만 평범한 HTTP 요청으로 한 번 더 시도한다. headless 브라우저는
    // 막지만 일반 User-Agent 요청은 통과시키는 WAF가 실제로 있다(실측: smallable은
    // Playwright에 403 + 923자 오류 페이지, 같은 URL을 HTTP로 받으면 200 + 668KB에
    // JSON-LD로 상품명/브랜드/가격/SKU가 전부 들어 있다).
    //
    // 정상 응답(2xx)일 때는 절대 타지 않으므로 기존 사이트의 추출 결과는 바뀌지
    // 않는다 — 지금 아무것도 못 얻는 경우에만 값이 생긴다.
    if (navigationStatus !== null && (navigationStatus < 200 || navigationStatus >= 300)) {
      const direct = await fetchHtmlDirect(fetchUrl);
      if (direct && direct.status >= 200 && direct.status < 300 && direct.html.length > html.length) {
        usedDirectFallback = true;
        console.warn(
          `[universal-extractor] 브라우저 네비게이션 ${navigationStatus} → HTTP 폴백 사용: ${url} (${direct.html.length}자)`,
        );
        html = direct.html;
      } else {
        console.warn(`[universal-extractor] 브라우저 네비게이션 ${navigationStatus}, HTTP 폴백도 실패: ${url}`);
      }
    }

    let candidates = await runStrategies({ url, html, page });
    let strategyCounts = countBySource(candidates);
    let { images, trace } = scoreAndFilter(candidates, config);

    // 후보가 있어도 전부 로고/추천상품/저해상도로 걸러져 최종 0장이면(예: 갤러리가 아직
    // 로드 안 된 경우) 스크롤/대기를 늘려 한 번만 재시도한다.
    if (images.length === 0) {
      await withTimeout(autoScroll(page, 2), config.navigationTimeoutMs, "autoScroll(pass=2)");
      await page.waitForTimeout(1500);
      html = await page.content();
      candidates = await runStrategies({ url, html, page });
      strategyCounts = countBySource(candidates);
      ({ images, trace } = scoreAndFilter(candidates, config));
    }

    // 이미지 추출에 쓴 것과 같은 page/html을 재사용한다 — 상품 정보만 보려고
    // 페이지를 한 번 더 열 필요가 없다.
    const { data: productData, sources: productDataSources } = await withTimeout(
      extractProductData(html, page),
      config.navigationTimeoutMs,
      "extractProductData",
    );

    // OVERSEAS-PRICE-ORIGINAL-FALLBACK-1 후속(CEO 지시, 2026-09-10: "해외 원본가격은
    // 원본 사이트 국가 기준으로 형성한다 — 이건 바뀌면 안 된다").
    //
    // 폴백은 서버에서 직접 HTTP 요청을 보내는데, 접속 IP로 통화를 바꾸는 사이트가
    // 있다. 실측(smallable): 서울 리전에서 받으면 JSON-LD가 KRW 98,784를 준다.
    // 이건 원본 국가 가격이 아니라 **한국 현지 판매가**라 이미 현지 세금/마진이
    // 들어 있다. 그대로 원본가격으로 쓰면 착지원가에 수입비용을 이중으로 얹는다.
    // 쿠키·로케일 경로로 원본 국가 통화를 강제하는 방법은 실측으로 없음을 확인했다.
    //
    // 그래서 폴백으로 받은 HTML에서 나온 가격이 KRW면 가격만 버린다. 제목·브랜드·
    // SKU·이미지는 통화와 무관하므로 그대로 쓴다 — 지금까지는 이것들도 전부 없었다.
    // 값을 지어내지 않고 "가격 확인 불가"로 남기는 쪽이 틀린 가격보다 낫다.
    const expectedCurrency = expectedCurrencyFor(url);
    if (productData.price) {
      const got = productData.price.currency;
      // ① 등록된 source인데 원본 통화가 아닌 값이 왔다 — smallable은 인식할 수 없는
      //    파라미터를 받으면 조용히 지역 기본값으로 돌아가므로 응답을 반드시 확인한다.
      // ② 등록되지 않은 source라도 해외 원상품 가격이 KRW로 오면 그건 사이트가 접속
      //    지역을 보고 환산해 보여주는 값이지 원본 국가 가격이 아니다. 실측으로
      //    smallable(KRW 98,784)뿐 아니라 Shopify 매장 JSON-LD에서도 확인됐다
      //    (junioredition KRW 52,400 — fast path를 타면 meta.json 권위로 GBP 27.60이
      //    나오지만, 이미지가 0장이면 fast path를 포기하고 이 경로로 내려온다).
      //
      // 어느 쪽이든 금액을 되돌릴 방법이 없으므로 가격만 버린다. 제목·브랜드·SKU·
      // 이미지는 통화와 무관하니 그대로 쓴다. 값을 지어내지 않고 "가격 확인 불가"로
      // 남기는 쪽이 틀린 금액보다 낫다.
      const wrongForRegisteredSource = expectedCurrency !== null && got !== expectedCurrency;
      const localizedToMarketplace = got === "KRW";
      if (wrongForRegisteredSource || localizedToMarketplace) {
        console.warn(
          `[universal-extractor] 원본 국가 통화가 아니라 가격만 버린다: ${url} (받은 통화=${got}${expectedCurrency ? `, 기대=${expectedCurrency}` : ""}${usedDirectFallback ? ", HTTP 폴백" : ""})`,
        );
        /**
         * 🔴🔴 **D12(CPO 확정 2026-12-09) — 「버렸다」를 「없었다」로 적지 않는다.**
         *
         * 여태 이 줄은 `price` 만 비웠고 `priceValidity` 를 세우지 않았다. 그러면
         * `canonical-product.ts` 의 폴백(`priceValidity ?? (price ? "VALID" : "MISSING")`)
         * 이 그것을 **`"MISSING"`(가격 데이터 자체가 없다)** 으로 적는다 — 진실은
         * 「값이 있었고 숫자로도 읽혔지만 **우리가** 통화 때문에 채택하지 않았다」다.
         * 🔴 표준 §0.3 의 ③「누락 ↔ 불일치 구분」·④「원본 보존」이 그 자리에서 깨졌다.
         *
         * 🔴 `price` 는 **계속 비운다** — 거부한 통화의 금액을 정상 가격이나 원가로
         *    쓰지 않는다(규칙 3). 그래서 기존 소비처 전수(`=== "VALID"` 비교 18곳)의
         *    판정이 **한 글자도 바뀌지 않는다**(규칙 4).
         * 🔴 `priceRawText` 는 쓰지 않는다 — 그 칸의 화면 문구는 「숫자로 인식하지
         *    못했습니다」이고 여기서는 **인식에 성공했다.** 거짓이 된다.
         * 🔴🔴 **D12-B(CPO 지시 2026-12-09) — 숫자 «그리고» 원본 텍스트를 보존한다.**
         *    이 줄의 직전 판에는 「원본 텍스트는 이 시점에 남아 있지 않다」고 적혀
         *    있었다. **그 진단이 좁았다** — `resolveSourcePrice` 는 VALID 에서도
         *    `rawText` 를 돌려주고 있었고, 버리는 자리는 여기가 아니라
         *    `product-data-extractor` 의 병합 한 줄이었다. 그 칸(`priceSourceRawText`)을
         *    이어 **읽은 그대로** 옮긴다.
         * 🔴 **숫자·통화를 조합해 원문을 재구성하지 않는다** — 원본이 JSON 숫자였으면
         *    문자열이 없고, 그때는 `rawText` 가 **없는 것이 사실** 이다.
         */
        productData.priceValidity = "REJECTED_CURRENCY";
        productData.rejectedPrice = {
          amount: productData.price.amount,
          currency: got,
          rawText: productData.priceSourceRawText,
        };
        productData.price = undefined;
      }
    }

    return {
      images,
      trace: options.debug ? trace : undefined,
      strategyCounts,
      productData,
      productDataSources,
      /* A-1 — 원소스가 «명시한» 대표가 있으면 그 URL 을 같이 올린다. 없으면 null
         이고, 그때 호출부는 기존 선정 로직을 그대로 쓴다(여기서 «고르지» 않는다). */
      sourceRepresentativeUrl: findSourceRepresentativeImageUrl(html, url),
    };
  } finally {
    await browser.close();
  }
}
