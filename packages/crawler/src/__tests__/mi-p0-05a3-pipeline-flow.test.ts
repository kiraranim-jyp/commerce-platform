import { describe, expect, it, vi } from "vitest";
import { shopifySiteStrategy } from "../site-strategies/shopify.site-strategy";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **MI-P0-05-A3 Gate 5 — 통합 데이터 흐름**(CPO 승인 2026-12-06)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **네트워크 0.** 🔴 운영 코드·기존 테스트 변경 0.
 *
 * 🔴🔴 **왜 `fetchShopifyProductJson` 만으로는 부족한가**(WU-110 교훈) —
 *    판정 함수를 직접 부르는 테스트는 **배선** 을 못 본다. 원상품 추출이 실제로
 *    쓰는 것은 `shopifySiteStrategy.extract` 이고 그 안에서 **`fillMissingCurrency`
 *    와 `fillRejectedBrand` 가 가격을 한 번 더 만질 기회** 를 갖는다.
 *    ⟹ 여기서는 **그 전략을 그대로 불러** canonicalProduct 로 가는 값을 본다.
 *
 * 검증하는 네 시나리오(CPO Gate 5) —
 * ```
 * ① Shopify 정상    응답 통화 일치 → 정상 가격이 전략 산출까지 살아 있다
 * ② Shopify 불일치  응답 통화 불일치 → **가격이 전략 산출에 없다**
 *                   🔴 그리고 `fillMissingCurrency` 가 **HTML 을 받지 않는다**
 * ③ 비-Shopify      `supports()` 가 false ⟹ 이 전략을 **타지 않는다**
 * ④ 기존 저장 오염  🔴 이 축은 **코드로 막히지 않는다** — 재추출만이 복구 수단이고
 *                   그 사실은 Gate 2 의 C6 계약이 고정한다(여기서 중복하지 않는다)
 * ```
 */

let responseCurrency: string | null = "EUR";
let responseAmount = "135.00";
/** 🔵 HTML 요청 횟수 — `fillMissingCurrency` 가 가격을 **되살리려 했는지** 의 직접 증거다. */
let htmlFetchCount = 0;

const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;
const htmlResponse = (html: string): Response =>
  ({ ok: true, status: 200, url: "", headers: { get: () => "text/html" }, text: async () => html }) as unknown as Response;

/**
 * 🔴 **HTML 에 «다른 통화의» 가격을 심어 둔다.** 재충전이 일어나면 그 값이 나타난다 —
 *    「일어나지 않았다」를 **값으로** 증명할 수 있게 하는 함정이다.
 */
const HTML_WITH_OTHER_CURRENCY = `<html><head>
<meta property="og:price:amount" content="99.99" />
<meta property="og:price:currency" content="GBP" />
<script type="application/ld+json">
{"@type":"Product","name":"Dalila Coat","offers":{"@type":"Offer","price":"77.77","priceCurrency":"USD"}}
</script>
</head><body></body></html>`;

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    const parsed = new URL(url);
    if (parsed.pathname === "/meta.json") {
      return jsonResponse({ currency: "EUR", country: "FR", name: "Louise Misha" });
    }
    if (parsed.pathname.endsWith(".json")) {
      return jsonResponse({
        product: {
          title: "Dalila Coat",
          vendor: "Louise Misha",
          options: [{ name: "Title", values: ["Default Title"] }],
          variants: [
            {
              id: 1111,
              option1: "Default Title",
              price: responseAmount,
              ...(responseCurrency ? { price_currency: responseCurrency } : {}),
              inventory_management: "shopify",
              inventory_policy: "deny",
              inventory_quantity: 1,
            },
          ],
        },
      });
    }
    /** 🔵 .json 이 아닌 요청 = HTML 보강 시도다. 센다. */
    htmlFetchCount += 1;
    return htmlResponse(HTML_WITH_OTHER_CURRENCY);
  },
}));

const CANONICAL_URL = "https://louisemisha.com/en-kr/products/girl-coat-dalila-cream-carnation-vale";

async function viaStrategy(amount: string, currency: string | null) {
  responseAmount = amount;
  responseCurrency = currency;
  htmlFetchCount = 0;
  const r = await shopifySiteStrategy.extract(CANONICAL_URL);
  return { price: r?.productData.price ?? null, title: r?.productData.title ?? null, htmlFetchCount };
}

describe("MI-P0-05-A3 Gate 5 — 운영 전략 경로 통합 흐름", () => {
  it("① 🟢 Shopify 정상 — 통화 일치면 가격이 전략 산출까지 산다", async () => {
    /* eslint-disable no-console */
    const r = await viaStrategy("135.00", "EUR");
    console.log(`\n[①] 응답 135.00 EUR → **${JSON.stringify(r.price)}** · HTML 요청 ${r.htmlFetchCount}`);
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
    /** 🟢 통화가 있으므로 `fillMissingCurrency` 는 HTML 을 받지 않는다(기존 동작). */
    expect(r.htmlFetchCount).toBe(0);
  });

  it("② 🔴🔴 Shopify 불일치 — **가격이 전략 산출에 없다** · HTML 보강도 돌지 않는다", async () => {
    const r = await viaStrategy("270400", "KRW");
    console.log(`\n[②] 응답 270400 KRW → **${JSON.stringify(r.price)}** · HTML 요청 ${r.htmlFetchCount}`);
    console.log(`   🟢 HTML 에는 GBP 99.99 / USD 77.77 이 심겨 있다 — 그 값이 **나타나지 않는다**`);
    /** 🔴🔴 그 오염 값(270400 EUR)이 canonicalProduct 로 가지 않는다. */
    expect(r.price, "🔴 거부한 가격이 전략 산출에 살아 있다").toBeNull();
    /** 🟢 상품 자체는 보존된다 — 「가격만」 내놓지 않는다. */
    expect(r.title).toBe("Dalila Coat");
    /** 🔴🔴 **재충전 방지의 직접 증거** — HTML 을 **받지 않았다**. */
    expect(r.htmlFetchCount, "🔴 `fillMissingCurrency` 가 HTML 을 받았다 — 재충전 경로가 열렸다").toBe(0);
  });

  it("②-b 🔴 재충전이 «값으로도» 없다 — HTML 의 GBP/USD 가 나타나지 않는다", async () => {
    const r = await viaStrategy("270400", "KRW");
    const asText = JSON.stringify(r.price);
    for (const ghost of ["GBP", "USD", "99.99", "77.77"]) {
      expect(asText, `🔴 HTML 의 ${ghost} 가 가격으로 되살아났다`).not.toContain(ghost);
    }
  });

  it("③ 🟢 응답 통화가 «없으면» 기존 폴백이 그대로 돈다(HTML 보강 포함)", async () => {
    const r = await viaStrategy("135.00", null);
    console.log(`\n[③] 응답 통화 없음 → **${JSON.stringify(r.price)}** · HTML 요청 ${r.htmlFetchCount}`);
    /**
     * 🟢 `fetchShopifyProductJson` 이 `shopCurrency`(EUR)로 라벨을 채우므로
     *    `fillMissingCurrency` 는 **첫 줄에서 반환** 한다(통화가 이미 있다).
     * 🔴 그래서 이 경로는 **바뀌지 않았다** — 설계된 폴백이다.
     */
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
    expect(r.htmlFetchCount).toBe(0);
  });

  it("④ 🟢 비-Shopify 는 이 전략을 «타지 않는다» — 폴백 경로가 보존된다", async () => {
    /**
     * 🔴 멤버 이름은 **`detect()`** 이고 **async** 다 — 제가 1차에 `supports()` 로
     *    추측해 `TypeError` 가 났다(이 트랙의 「칸 이름 추측」 함정 재발).
     * 🟢 `detect` 는 handle 로만 판별한다(HTML 을 보지 않는다 · types.ts:19 주석).
     */
    expect(await shopifySiteStrategy.detect("https://www.tennis-warehouse.com/x/descpageMASGT-STMMLS.html")).toBe(false);
    expect(await shopifySiteStrategy.detect("https://www.smallable.com/en/product/x-430632")).toBe(false);
    /** 🟢 그래서 이번 변경은 smallable 124 · tennis-warehouse 27 건에 **닿지 않는다**. */
    expect(await shopifySiteStrategy.detect(CANONICAL_URL)).toBe(true);
  });
});
