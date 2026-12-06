import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fetchShopifyProductJson } from "../shopify-product-json";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **MI-P0-05-A3 Gate 2 — canonical 통화 불일치 차단 계약**
 *        (CPO 승인 2026-12-06 · P0 안전 결함)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **네트워크 0** — `fetchWithDomainRateLimit` 를 모킹한다.
 * 🟢 모킹 방식은 **기존 계약** `shopify-selected-variant-price.test.ts` 를 그대로
 *    베꼈다(새 방식을 만들지 않았다). 그 11건은 **보호 대상** 이고 손대지 않았다.
 *
 * 지키는 불변식 —
 * ```
 * canonical 요청(localePrefix = "")에서 응답이 **스스로 선언한** 통화가
 * 매장 기준 통화와 다르면 → **가격 객체 전체를 내놓지 않는다**.
 * 🔴 통화만 비우면 `fillMissingCurrency` 가 JSON-LD/og 에서 **다시 채운다**.
 * ```
 */

/** 🔴 통화·금액·정가를 바꿔 끼운다. 픽스처 **구조** 는 실제 Shopify 응답 모양 그대로다. */
let responseCurrency: string | null = "EUR";
let responseAmount = "135.00";
let compareAtPrice: string | null = null;
let compareAtCurrency: string | null = null;
let shopMetaBody: unknown = { currency: "EUR", country: "FR", name: "Louise Misha" };
/** 🟢 옵션축이 «진짜» 일 때만 variants 배열이 만들어진다 — 그 경로도 같이 잠근다. */
let withRealOptions = false;

const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;

vi.mock("../rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    const parsed = new URL(url);
    if (parsed.pathname === "/meta.json") return jsonResponse(shopMetaBody);
    if (parsed.pathname.endsWith(".json")) {
      /**
       * 🔴 `hasRealOptionAxes` 는 「그룹 1개 + 값 1개」를 **진짜 축으로 보지 않는다**
       *    (real-option-axes.ts:30). 그래서 variants 배열 경로를 재현하려면
       *    **옵션 값이 둘 이상** 이어야 한다 — 제 1차 픽스처가 그것을 빠뜨렸다.
       */
      const mk = (id: number, option1: string) => ({
        id,
        option1,
        price: responseAmount,
        ...(responseCurrency ? { price_currency: responseCurrency } : {}),
        ...(compareAtPrice ? { compare_at_price: compareAtPrice } : {}),
        ...(compareAtCurrency ? { compare_at_price_currency: compareAtCurrency } : {}),
        inventory_management: "shopify",
        inventory_policy: "deny",
        inventory_quantity: 1,
      });
      const variants = withRealOptions ? [mk(1111, "4Y"), mk(1112, "6Y")] : [mk(1111, "Default Title")];
      return jsonResponse({
        product: {
          title: "Dalila Coat",
          vendor: "Louise Misha",
          options: [{ name: withRealOptions ? "Size" : "Title", values: variants.map((v) => v.option1) }],
          variants,
        },
      });
    }
    throw new Error(`픽스처에 없는 경로다: ${parsed.pathname}`);
  },
}));

const URL_WITH_LOCALE = "https://louisemisha.com/en-kr/products/girl-coat-dalila-cream-carnation-vale";

interface RunOpts {
  amount?: string;
  currency?: string | null;
  compareAt?: string | null;
  compareAtCur?: string | null;
  meta?: unknown;
  realOptions?: boolean;
  forceCanonical?: boolean;
}
async function run(o: RunOpts) {
  responseAmount = o.amount ?? "135.00";
  responseCurrency = o.currency === undefined ? "EUR" : o.currency;
  compareAtPrice = o.compareAt ?? null;
  compareAtCurrency = o.compareAtCur ?? null;
  shopMetaBody = o.meta === undefined ? { currency: "EUR", country: "FR", name: "Louise Misha" } : o.meta;
  withRealOptions = o.realOptions ?? false;
  const r = await fetchShopifyProductJson(
    URL_WITH_LOCALE,
    (o.forceCanonical ?? true) ? { forceCanonicalMarket: true } : undefined,
  );
  return {
    price: r?.productData.price ?? null,
    regularPrice: r?.productData.regularPrice ?? null,
    variants: r?.productData.variants ?? null,
    title: r?.productData.title ?? null,
  };
}

/** 🔴 주석을 벗기고 본다(이 리포에서 여덟 번 걸린 함정). */
function sourceWithoutComments(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1 ")
    .replace(/\s+/g, " ");
}

describe("MI-P0-05-A3 Gate 2 — canonical 통화 불일치 차단", () => {
  it("C1 🔴🔴 **통화 불일치 → 가격 전체가 반환되지 않는다**(shop EUR · 응답 KRW)", async () => {
    const r = await run({ amount: "270400", currency: "KRW" });
    /** 🔴 이것이 운영 오염 행(`270400 EUR` → 4억원)을 만든 그 모양이다. */
    expect(r.price, "🔴 불일치 응답의 가격이 살아 있다 — 덮어쓰기가 되돌아왔다").toBeNull();
    /** 🟢 상품 자체는 살아 있다 — 「가격만」 내놓지 않는다(상품을 버리지 않는다). */
    expect(r.title).toBe("Dalila Coat");
  });

  it("C1-b 🔴 USD 응답도 같다 — 배수가 작아도 거부다", async () => {
    const r = await run({ amount: "168.80", currency: "USD" });
    expect(r.price).toBeNull();
  });

  it("C2 🟢 **통화 일치 → 정상 가격 유지**(shop EUR · 응답 EUR)", async () => {
    const r = await run({ amount: "135.00", currency: "EUR" });
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
  });

  it("C3 🟢 **응답 통화 없음 → 기존 폴백 유지**(shopCurrency 로 라벨)", async () => {
    const r = await run({ amount: "135.00", currency: null });
    /** 🟢 이것은 **설계된 폴백** 이다(N-4.19 / PRICE-ACCURACY-REGRESSION-1.1). */
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
  });

  it("C3-b 🟢 **매장 기준 통화를 모르면 판단하지 않는다** — 기존 동작", async () => {
    const r = await run({ amount: "270400", currency: "KRW", meta: {} });
    /** 🔴 shopCurrency 가 없으면 응답 통화를 그대로 쓴다(지어내지 않는다). */
    expect(r.price).toEqual({ amount: 270400, currency: "KRW" });
  });

  it("C4 🟢 **locale 경로 보존** — 응답 KRW 를 그대로 쓴다", async () => {
    const r = await run({ amount: "270400", currency: "KRW", forceCanonical: false });
    /** 🟢 `KR_MARKET` 관측이 정확한 이유다 — 이 분기를 바꾸지 않았다. */
    expect(r.price).toEqual({ amount: 270400, currency: "KRW" });
  });

  it("C8 🔴 **정가(compare_at_price)도 불일치면 내놓지 않는다**", async () => {
    const r = await run({ amount: "270400", currency: "KRW", compareAt: "338000", compareAtCur: "KRW" });
    expect(r.price, "🔴 가격이 살아 있다").toBeNull();
    /** 🔴 여기를 열어 두면 거부한 값이 `original_price_krw` 로 되돌아온다.
     *  🟢 `null` 로 단언한다 — 위 `run()` 헬퍼가 `?? null` 로 정규화한다. */
    expect(r.regularPrice, "🔴 정가가 살아 있다 — 할인 표시로 되돌아온다").toBeNull();
  });

  it("C8-b 🟢 정가 통화가 일치하면 정가는 유지된다", async () => {
    const r = await run({ amount: "135.00", currency: "EUR", compareAt: "200.00", compareAtCur: "EUR" });
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
    expect(r.regularPrice).toEqual({ amount: 200, currency: "EUR" });
  });

  it("C8-c 🔴 **옵션별 가격(variants[].price)도 불일치면 비운다** — 세 칸이 같이 비어야 한다", async () => {
    const r = await run({ amount: "270400", currency: "KRW", realOptions: true });
    expect(Array.isArray(r.variants), "🔴 variants 배열이 만들어지지 않았다 — 픽스처 전제 확인").toBe(true);
    expect(r.variants!.length).toBeGreaterThan(0);
    for (const v of r.variants!) {
      expect(v.price, "🔴 옵션 가격이 살아 있다 — canonicalProduct.variants 로 되돌아온다").toBeUndefined();
      /** 🔴 「가격은 없는데 출처는 ORIGINAL」 같은 반쪽 상태를 만들지 않는다. */
      expect(v.priceSource).toBeUndefined();
      expect(v.priceMode).toBeUndefined();
    }
  });

  it("C8-d 🟢 옵션별 가격은 통화가 일치할 때 그대로 산다", async () => {
    const r = await run({ amount: "135.00", currency: "EUR", realOptions: true });
    expect(r.variants!.length).toBeGreaterThan(0);
    expect(r.variants![0]!.price).toEqual({ amount: 135, currency: "EUR" });
    expect(r.variants![0]!.priceSource).toBe("ORIGINAL");
    expect(r.variants![0]!.priceMode).toBe("ABSOLUTE");
  });

  /* ══════════════════════════════════════════════════════════════════════════
   * 🔵 소스 앵커 — 「판정 함수를 직접 부르는 테스트는 «배선» 을 못 본다」(WU-110)
   * ══════════════════════════════════════════════════════════════════════════ */
  const SHOPIFY_JSON = "packages/crawler/src/shopify-product-json.ts";
  const SITE_STRATEGY = "packages/crawler/src/site-strategies/shopify.site-strategy.ts";
  const RUN_PRICE_CHECK = "apps/admin/src/app/api/price-history/_lib/run-price-check.ts";
  const repoRoot = process.cwd().replace(/[\\/]apps[\\/]admin$/, "");
  const at = (rel: string) => `${repoRoot}/${rel}`;

  it("C8-e 🔴 **술어가 세 자리 전부에 걸려 있다**(대표가·정가·옵션가)", () => {
    const src = sourceWithoutComments(at(SHOPIFY_JSON));
    /** 🔴 하나만 걸면 나머지 두 문으로 같은 라벨이 돌아온다. */
    const hits = src.split("canonicalCurrencyConflict(").length - 1;
    expect(hits, "🔴 술어 호출이 3곳(+정의 1) 미만이다 — 한 자리가 열려 있다").toBeGreaterThanOrEqual(3);
    expect(src).toContain("representativeCurrencyConflict");
    expect(src).toContain("const priceUsable");
    /** 🔴 **통화만 비우는 방식 금지** — 거부는 `price` 자체를 undefined 로 만든다. */
    expect(src).toContain("variant?.price != null && !representativeCurrencyConflict");
  });

  it("C8-f 🟢 **`fillMissingCurrency` 가 거부한 가격을 되살릴 수 없다**(소스 조건)", () => {
    const src = sourceWithoutComments(at(SITE_STRATEGY));
    /**
     * 🟢 그 함수의 첫 줄이 `!result.productData.price` 면 **즉시 반환** 한다 ⟹
     *    price 가 undefined 인 결과에는 **손대지 않는다**(HTML 도 받지 않는다).
     * 🔴 그래서 「통화만 비우기」가 금지인 것이다 — 통화가 빈 price 는 **채워진다**.
     */
    expect(src).toContain("if (!result.productData.price || result.productData.price.currency)");
  });

  it("C5 🟢 **새 추출 UNKNOWN 전환** — 금액/통화가 없으면 ORIGIN_FX 가 생기지 않는다", () => {
    const src = sourceWithoutComments(at(RUN_PRICE_CHECK));
    /** 🟢 그 블록 «안에서만» ORIGIN_FX 가 만들어진다 — 조건이 false 면 관측 0. */
    expect(src).toContain("else if (input.originalPriceAmount > 0 && input.originalCurrency)");
    const gateAt = src.indexOf("input.originalPriceAmount > 0 && input.originalCurrency");
    const labelAt = src.indexOf("sourceLabel: ORIGIN_FX_SOURCE_LABEL");
    expect(gateAt, "🔴 자격 게이트를 찾지 못했다").toBeGreaterThan(-1);
    expect(labelAt, "🔴 ORIGIN_FX 생성 자리를 찾지 못했다").toBeGreaterThan(-1);
    /** 🔴 게이트가 생성보다 **앞** 에 있어야 한다. */
    expect(gateAt).toBeLessThan(labelAt);
  });

  it("C6 🔴🔴 **한계를 숨기지 않는다** — 이미 저장된 값은 자동 정정되지 않는다", () => {
    const src = sourceWithoutComments(at(RUN_PRICE_CHECK));
    /**
     * 🔴 `input.originalPriceAmount` 는 `check/route.ts` 가 **DB 의
     *    `canonicalProduct.price`** 에서 넣는다 — 이 시점에 재추출하지 않는다.
     * ⟹ 🔴 **이미 저장된 오염값(270400 EUR)은 폴백으로 «재유입된다».**
     *    통화 불일치 차단은 **새 추출의 발생** 을 막을 뿐이고,
     *    기존 1건은 **재추출로만** 복구된다(CPO ⒝ 보류 사항).
     * 🟢 이 단언은 그 사실을 계약으로 **고정** 한다 — 나중에 저장값 검증을
     *    넣으면 이 줄이 FAIL 로 뒤집히고 그것이 수정의 증거가 된다.
     */
    expect(src).toContain("amount: siteDeclaredBaseMarket ? siteDeclaredBaseMarket.amount : input.originalPriceAmount");
    expect(src).toContain("currency: siteDeclaredBaseMarket ? siteDeclaredBaseMarket.currency : input.originalCurrency");
  });

  it("C7 🟢 **비-Shopify 폴백 보존** — 폴백 자체를 제거하지 않았다", () => {
    const src = sourceWithoutComments(at(RUN_PRICE_CHECK));
    /** 🔴 폴백을 없애면 smallable 124 · tennis-warehouse 27 등의 원본가격이 사라진다. */
    expect(src).toContain("input.originalPriceAmount");
    /** 🟢 그리고 그 경로에 **로그만** 더했다 — 동작은 바뀌지 않는다. */
    expect(src).toContain("recordOriginFxFallback(input.sourceUrl, input.originalCurrency, marketProbe, originProbe)");
    const logAt = src.indexOf("recordOriginFxFallback(input.sourceUrl");
    const buildAt = src.indexOf("const origin = buildCostBasisObservation(");
    expect(logAt).toBeGreaterThan(-1);
    expect(buildAt).toBeGreaterThan(-1);
    /** 🔴 로그가 관측 생성을 **대체하지 않는다**(로그 뒤에도 생성이 온다). */
    expect(logAt).toBeLessThan(buildAt);
  });

  it("Gate 3·4 🟢 **두 로그 이벤트가 규정된 필드만 싣는다**", () => {
    const a = sourceWithoutComments(at(SHOPIFY_JSON));
    const b = sourceWithoutComments(at(RUN_PRICE_CHECK));
    expect(a).toContain("[ORIGIN-FX-CURRENCY-MISMATCH]");
    expect(a).toContain("reason: \"RESPONSE_CURRENCY_NOT_SHOP_CURRENCY\"");
    expect(a).toContain("stage: \"CANONICAL_PRODUCT_JSON\"");
    expect(a).toContain("priceEmitted: false");
    expect(b).toContain("[ORIGIN-FX-FALLBACK-USED]");
    expect(b).toContain("reason: \"NO_VALID_SITE_DECLARED_BASE_MARKET\"");
    expect(b).toContain("stage: \"RUN_PRICE_CHECK\"");
    expect(b).toContain("fallbackUsed: true");
    /**
     * 🔴 **가격 원문·handle·variant id·전체 URL 을 싣지 않는다.**
     * 🔴 1차에 `+420` 자로 잘라 **다음 함수까지** 포함돼 거짓 FAIL 이 났다
     *    (이 트랙의 「단언 좌표」 함정 재발). 🟢 템플릿 리터럴 **안쪽만** 자른다 —
     *    `JSON.stringify({` 부터 그것을 닫는 `})}` 까지.
     */
    const payloadOf = (src: string, marker: string): string => {
      const start = src.indexOf(marker);
      expect(start, `🔴 ${marker} 를 찾지 못했다`).toBeGreaterThan(-1);
      const open = src.indexOf("JSON.stringify({", start);
      const close = src.indexOf("})}", open);
      expect(open, "🔴 payload 시작을 찾지 못했다").toBeGreaterThan(-1);
      expect(close, "🔴 payload 끝을 찾지 못했다").toBeGreaterThan(open);
      return src.slice(open, close);
    };
    const mismatchLog = payloadOf(a, "[ORIGIN-FX-CURRENCY-MISMATCH]");
    for (const banned of ["price_amount", "sourceUrl", "handle", "variant", "amount"]) {
      expect(mismatchLog, `🔴 통화 로그가 ${banned} 를 싣는다`).not.toContain(banned);
    }
    const fallbackLog = payloadOf(b, "[ORIGIN-FX-FALLBACK-USED]");
    for (const banned of ["originalPriceAmount", "amount", "handle", "title"]) {
      expect(fallbackLog, `🔴 폴백 로그가 ${banned} 를 싣는다`).not.toContain(banned);
    }
  });

  it("Gate 3 🔵 **로그는 불일치일 때만 찍힌다**(일치·통화없음에서 침묵)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      warn.mockClear();
      await run({ amount: "135.00", currency: "EUR" });
      const okCalls = warn.mock.calls.filter((c) => String(c[0]).includes("ORIGIN-FX-CURRENCY-MISMATCH"));
      expect(okCalls.length, "🔴 통화가 일치하는데 로그가 찍혔다").toBe(0);

      warn.mockClear();
      await run({ amount: "135.00", currency: null });
      const noneCalls = warn.mock.calls.filter((c) => String(c[0]).includes("ORIGIN-FX-CURRENCY-MISMATCH"));
      expect(noneCalls.length, "🔴 응답 통화가 없는데 로그가 찍혔다").toBe(0);

      warn.mockClear();
      await run({ amount: "270400", currency: "KRW" });
      const badCalls = warn.mock.calls.filter((c) => String(c[0]).includes("ORIGIN-FX-CURRENCY-MISMATCH"));
      expect(badCalls.length, "🔴 불일치인데 로그가 없다").toBe(1);
      const payload = JSON.parse(String(badCalls[0]![0]).replace("[ORIGIN-FX-CURRENCY-MISMATCH] ", "")) as Record<string, unknown>;
      expect(payload.host).toBe("louisemisha.com");
      expect(payload.shopCurrency).toBe("EUR");
      expect(payload.responseCurrency).toBe("KRW");
      expect(payload.priceEmitted).toBe(false);
      /** 🔴 금액이 로그에 없다. */
      expect(JSON.stringify(payload)).not.toContain("270400");
    } finally {
      warn.mockRestore();
    }
  });
});
