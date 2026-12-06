import { describe, expect, it, vi } from "vitest";
import { fetchShopifyProductJson } from "../shopify-product-json";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **MI-P0-05-A STEP C — 통화 덮어쓰기 분기 재현**(CPO P0 지시 2026-12-06)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **조사용 하니스다.** 운영 코드 변경 **0** · 기존 테스트 변경 **0** ·
 *    DB 쓰기 **0** · **HTTP 0**(`fetchWithDomainRateLimit` 를 모킹한다).
 * 🟢 모킹 방식은 **기존 계약** `shopify-selected-variant-price.test.ts` 를 그대로 베꼈다
 *    (새 방식을 만들지 않았다).
 *
 * 재현 대상 — `shopify-product-json.ts:446-455`
 * ```ts
 * currency:
 *   localePrefix && variant.price_currency
 *     ? variant.price_currency.toUpperCase()          // 로케일 있으면 응답 통화를 믿는다
 *     : (shopCurrency ?? (variant.price_currency ?? "").toUpperCase()),
 *       // 🔴 로케일 없으면 응답 통화를 무시하고 shopCurrency 로 덮어쓴다
 * ```
 *
 * 🔴 **실제 응답이 왜 KRW 였는지는 이 범위에서 확정할 수 없다**(CPO 명시).
 *    여기서 증명하는 것은 **「그 응답이 오면 코드가 무엇을 만드는가」** 하나다.
 */

/** 🔴 통화를 바꿔 끼울 수 있게 모듈 레벨 변수로 둔다(픽스처 구조는 그대로). */
let responseCurrency: string | null = "EUR";
let responseAmount = "135.00";

const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    const parsed = new URL(url);
    /** 🟢 louisemisha 실측 — `market_country = FR` 로 저장돼 있었다(DB). */
    if (parsed.pathname === "/meta.json") {
      return jsonResponse({ currency: "EUR", country: "FR", name: "Louise Misha" });
    }
    if (parsed.pathname.endsWith(".json")) {
      return jsonResponse({
        product: {
          title: "Dalila Coat",
          vendor: "Louise Misha",
          options: [{ name: "Size", values: ["4Y"] }],
          variants: [
            {
              id: 1111, option1: "4Y", price: responseAmount,
              ...(responseCurrency ? { price_currency: responseCurrency } : {}),
              compare_at_price: null,
              inventory_management: "shopify", inventory_policy: "deny", inventory_quantity: 1,
            },
          ],
        },
      });
    }
    throw new Error(`픽스처에 없는 경로다: ${parsed.pathname}`);
  },
}));

const CANONICAL_URL = "https://louisemisha.com/en-kr/products/girl-coat-dalila-cream-carnation-vale";

async function run(opts: { amount: string; currency: string | null; forceCanonical: boolean }) {
  responseAmount = opts.amount;
  responseCurrency = opts.currency;
  const r = await fetchShopifyProductJson(
    CANONICAL_URL,
    opts.forceCanonical ? { forceCanonicalMarket: true } : undefined,
  );
  return { price: r?.productData.price ?? null, shopMeta: r?.shopMeta ?? null };
}

describe("MI-P0-05-A STEP C — canonical 요청의 통화 덮어쓰기", () => {
  it("조건 1 🟢 localePrefix=\"\" · shopCurrency=EUR · 응답 EUR — 정상", async () => {
    /* eslint-disable no-console */
    const r = await run({ amount: "135.00", currency: "EUR", forceCanonical: true });
    console.log(`\n[조건 1] 응답 135.00 EUR → **${JSON.stringify(r.price)}**`);
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
  });

  it("조건 2 🟢🟢 응답 **KRW** / 매장 EUR — **거부된다**(MI-P0-05-A3 에서 뒤집혔다)", async () => {
    const r = await run({ amount: "270400", currency: "KRW", forceCanonical: true });
    console.log(`\n[조건 2] 응답 270400 **KRW** → **${JSON.stringify(r.price)}**`);
    /**
     * 🔴🔴 **수정 전에는 `{ amount: 270400, currency: "EUR" }` 였다**(A2 에서 재현).
     *    그 값이 환율 1507.46 을 타고 원가 **407,617,184원** 을 만들었다.
     * 🟢 MI-P0-05-A3 ①(CPO 승인)이 그 분기를 닫았고 **이 단언이 뒤집힌 것이
     *    수정의 증거** 다 — 그래서 파일을 지우지 않고 **갱신해 강화** 한다.
     */
    expect(r.price, "🔴 덮어쓰기가 되돌아왔다 — 라벨 교체 분기가 다시 열렸다").toBeNull();
    /** 🔴 그 금액이 환율을 타면 4억원이 된다 — 그래서 거부가 맞다. */
    expect(270400 * 1507.46).toBeGreaterThan(400_000_000);
  });

  it("조건 3 🟢 응답 USD / 매장 EUR — **거부된다**(배수가 작아도 같다)", async () => {
    const r = await run({ amount: "168.80", currency: "USD", forceCanonical: true });
    console.log(`\n[조건 3] 응답 168.80 **USD** → **${JSON.stringify(r.price)}**`);
    /** 🔴 수정 전: `{ amount: 168.8, currency: "EUR" }` — 방향은 같고 배수만 작았다. */
    expect(r.price).toBeNull();
  });

  it("조건 4 🟢 로케일이 있는 요청 — 응답 통화를 «그대로» 믿는다", async () => {
    const r = await run({ amount: "270400", currency: "KRW", forceCanonical: false });
    console.log(`\n[조건 4] /en-kr + 응답 270400 KRW → **${JSON.stringify(r.price)}**`);
    console.log(`   🟢 KR_MARKET 경로가 **정확한** 이유다 — 덮어쓰기 분기를 타지 않는다`);
    expect(r.price).toEqual({ amount: 270400, currency: "KRW" });
  });

  it("조건 5 🟡 응답에 통화가 «없으면» shopCurrency 가 폴백이다(원래 의도)", async () => {
    const r = await run({ amount: "135.00", currency: null, forceCanonical: true });
    console.log(`\n[조건 5] 응답에 price_currency 없음 → **${JSON.stringify(r.price)}**`);
    console.log(`   🟢 이 경우의 shopCurrency 사용은 **설계된 폴백** 이다 — 문제는 조건 2·3 이다`);
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
  });

  it("🔵 요약 — canonical 은 **거부**, 로케일은 **보존**(두 경로가 갈린다)", async () => {
    const a = await run({ amount: "100", currency: "GBP", forceCanonical: true });
    const b = await run({ amount: "100", currency: "GBP", forceCanonical: false });
    console.log(`\n[요약] 같은 응답 100 GBP (매장 EUR) —`);
    console.log(`   forceCanonicalMarket=true  → **${JSON.stringify(a.price)}**  🟢 거부`);
    console.log(`   forceCanonicalMarket=false → **${JSON.stringify(b.price)}**  🟢 응답 보존`);
    /**
     * 🔴 수정 전에는 canonical 이 `{ amount: 100, currency: "EUR" }` 를 냈다 —
     *    「통화를 모를 때만 쓰는 폴백」이 아니라 **항상 이겼다**.
     * 🟢 이제 canonical 은 거부하고, **로케일 경로는 그대로** 다(KR_MARKET 보존).
     */
    expect(a.price, "🔴 canonical 덮어쓰기가 되돌아왔다").toBeNull();
    expect(b.price, "🔴 로케일 경로가 망가졌다 — KR_MARKET 이 깨진다").toEqual({ amount: 100, currency: "GBP" });
  });
});
