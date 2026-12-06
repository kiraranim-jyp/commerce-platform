import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { verifySourcePriceDirect } from "@commerce/crawler";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **MI-P0-05-A3B — `/check` 가 저장된 오염 원가를 재사용하지 않는다**
 *        (CPO 승인 2026-12-06 · A3 후속 안전장치)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **네트워크 0** — `fetchWithDomainRateLimit` 를 모킹한다.
 * 🟢 모킹 방식은 기존 계약 `shopify-selected-variant-price.test.ts` 를 그대로 베꼈다.
 *
 * 🔴 **왜 `verifySourcePriceDirect` 를 직접 재는가** —
 *    그 함수가 A3 가드 «뒤» 에서 무엇을 돌려주는지가 이 안전장치의 **전제** 다.
 *    그것이 통화 불일치에 `PRICE_UNAVAILABLE` 을 주지 못하면 `/check` 배선은 무의미하다.
 * 🟢 배선 자체(라우트가 그 결과를 쓰는가)는 **소스 앵커** 로 잠근다 —
 *    라우트는 Supabase·인증이 필요해 이 하니스로 호출할 수 없다(WU-110 교훈).
 */

let responseCurrency: string | null = "EUR";
let responseAmount = "135.00";
let shopMetaBody: unknown = { currency: "EUR", country: "FR", name: "Louise Misha" };
let productJsonOk = true;
/** 🔵 HTTP 호출 수 — 비-Shopify 가 **0회** 임을 값으로 증명한다. */
let httpCalls = 0;

const jsonResponse = (body: unknown): Response =>
  ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body }) as unknown as Response;

vi.mock("@commerce/crawler/src/rate-limit/domain-rate-limiter", () => ({
  acquireDomainSlot: async () => () => {},
  recordRateLimitResponse: () => {},
  fetchWithDomainRateLimit: async (url: string) => {
    httpCalls += 1;
    const parsed = new URL(url);
    if (parsed.pathname === "/meta.json") return jsonResponse(shopMetaBody);
    if (parsed.pathname.endsWith(".json")) {
      if (!productJsonOk) return { ok: false, status: 404 } as unknown as Response;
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
    throw new Error(`픽스처에 없는 경로다: ${parsed.pathname}`);
  },
}));

/** 🔴 실제 오염 스냅샷의 URL 이다(지어내지 않았다 · snapshot 680131b2). */
const SHOPIFY_URL = "https://louisemisha.com/en-kr/products/girl-coat-dalila-cream-carnation-vale";
const NON_SHOPIFY_URL =
  "https://www.tennis-warehouse.com/Sergio_Tacchini_Mens_Magro_Long_Sleeve/descpageMASGT-STMMLS.html";

async function verify(o: { amount?: string; currency?: string | null; meta?: unknown; jsonOk?: boolean; url?: string }) {
  responseAmount = o.amount ?? "135.00";
  responseCurrency = o.currency === undefined ? "EUR" : o.currency;
  shopMetaBody = o.meta === undefined ? { currency: "EUR", country: "FR", name: "Louise Misha" } : o.meta;
  productJsonOk = o.jsonOk ?? true;
  httpCalls = 0;
  const r = await verifySourcePriceDirect(o.url ?? SHOPIFY_URL);
  return { ...r, httpCalls };
}

/** 🔴 주석을 벗기고 본다(이 리포에서 여덟 번 걸린 함정). */
function sourceWithoutComments(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1 ")
    .replace(/\s+/g, " ");
}
const ROUTE = `${process.cwd().replace(/[\\/]apps[\\/]admin$/, "")}/apps/admin/src/app/api/price-history/check/route.ts`;
const RUN_PRICE_CHECK = `${process.cwd().replace(/[\\/]apps[\\/]admin$/, "")}/apps/admin/src/app/api/price-history/_lib/run-price-check.ts`;

describe("MI-P0-05-A3B — /check 저장 원가 재사용 차단", () => {
  it("S1 🟢 **Shopify 정상 통화 일치 → 검증된 가격을 그대로 쓴다**", async () => {
    /* eslint-disable no-console */
    const r = await verify({ amount: "135.00", currency: "EUR" });
    console.log(`\n[S1] 응답 135.00 EUR → status **${r.status}** · price ${JSON.stringify(r.price)} · HTTP ${r.httpCalls}`);
    expect(r.status).toBe("VERIFIED_CURRENT");
    expect(r.price).toEqual({ amount: 135, currency: "EUR" });
  });

  it("S2 🔴🔴 **Shopify 통화 불일치 → PRICE_UNAVAILABLE**(A3 가드가 가격을 내놓지 않는다)", async () => {
    const r = await verify({ amount: "270400", currency: "KRW" });
    console.log(`\n[S2] 응답 270400 **KRW** / 매장 EUR → status **${r.status}** · price ${JSON.stringify(r.price)}`);
    console.log(`   🟢 이것이 저장값 재사용을 끊는 **전제** 다`);
    /** 🔴 A3 가 price 를 내놓지 않으므로 이 함수가 PRICE_UNAVAILABLE 로 떨어진다. */
    expect(r.status).toBe("PRICE_UNAVAILABLE");
    expect(r.price).toBeNull();
  });

  it("S3 🔴 **원본 가격 확인 실패(404) → PRICE_UNAVAILABLE** · 저장값으로 폴백하지 않는다", async () => {
    const r = await verify({ jsonOk: false });
    console.log(`\n[S3] product.json 404 → status **${r.status}**`);
    expect(r.status).toBe("PRICE_UNAVAILABLE");
    expect(r.price).toBeNull();
  });

  it("S4 🟢 **비-Shopify → NOT_APPLICABLE · HTTP 0회**(기존 동작 유지)", async () => {
    const r = await verify({ url: NON_SHOPIFY_URL });
    console.log(`\n[S4] tennis-warehouse → status **${r.status}** · HTTP **${r.httpCalls}**`);
    console.log(`   🟢 저장값을 그대로 쓰는 분기다 — DB 전수 192건 폴백이 그 경로다`);
    expect(r.status).toBe("NOT_APPLICABLE");
    /** 🔴🔴 추가 HTTP 비용이 **0** 이어야 한다(CPO 요구). */
    expect(r.httpCalls, "🔴 비-Shopify 에서 HTTP 가 나갔다").toBe(0);
  });

  it("S4-b 🔵 **Shopify 1건당 HTTP 는 최대 2회**(meta.json + product.json)", async () => {
    const r = await verify({ amount: "135.00", currency: "EUR" });
    console.log(`\n[S4-b] Shopify 1건 HTTP **${r.httpCalls}** (meta.json + product.json)`);
    expect(r.httpCalls).toBeLessThanOrEqual(2);
    expect(r.httpCalls).toBeGreaterThan(0);
  });

  it("S5 🟢 **매장 기준 통화를 모르면 기존 동작** — 응답 통화를 그대로 믿는다", async () => {
    const r = await verify({ amount: "270400", currency: "KRW", meta: {} });
    console.log(`\n[S5] shopCurrency 없음 + 응답 KRW → status **${r.status}** · price ${JSON.stringify(r.price)}`);
    console.log(`   🔴 A3 는 기준 통화를 모를 때 **판단하지 않는다** — 그 성질이 여기서도 유지된다`);
    expect(r.status).toBe("VERIFIED_CURRENT");
    expect(r.price).toEqual({ amount: 270400, currency: "KRW" });
  });

  /* ══════════════════════════════════════════════════════════════════════════
   * 🔵 배선 앵커 — 라우트는 Supabase·인증이 필요해 직접 호출할 수 없다(WU-110)
   * ══════════════════════════════════════════════════════════════════════════ */
  it("S6 🔴🔴 **라우트가 저장값을 «그대로» 넘기지 않는다**(배선 앵커)", () => {
    const src = sourceWithoutComments(ROUTE);
    /** 🔴 이 두 줄이 되돌아오면 오염 재생산 경로가 다시 열린다. */
    expect(src, "🔴 저장값을 그대로 넘기는 옛 배선이 남아 있다").not.toContain(
      "originalPriceAmount: product.price.value.amount",
    );
    expect(src).not.toContain("originalCurrency: product.price.value.currency");
    /** 🟢 새 배선 — 검증 결과에서 만든 입력을 넘긴다. */
    expect(src).toContain("originalPriceAmount: originPriceInput.amount");
    expect(src).toContain("originalCurrency: originPriceInput.currency");
    /** 🟢 owner 재사용 — 새 함수를 만들지 않았다. */
    expect(src).toContain("verifySourcePriceDirect(product.sourceUrl)");
  });

  it("S6-b-R1 🟢 **가격은 둘로만 갈린다 · 원가 자격은 «플래그» 가 가른다**", () => {
    const src = sourceWithoutComments(ROUTE);
    /**
     * 🔴🔴 **R1 에서 이 단언이 뒤집혔다**(CPO 결정 2026-12-06).
     *    1차는 확인 실패 시 `{ amount: 0, currency: "" }` 를 넘겼고, 그러면
     *    `run-price-check` 의 자격 게이트가 `KR_MARKET`·`MARKET_PROBE` 까지
     *    **같이 막았다** ⟹ CPO 불수용.
     * 🟢 이제 금액·통화는 **검증값 또는 저장값** 둘뿐이고(0 이 되는 경로 없음),
     *    원가 자격은 `skipOriginFxObservation` 플래그가 가른다.
     */
    expect(src).toContain('originVerification.status === "VERIFIED_CURRENT"');
    /** 🟢 그 밖의 경우는 모두 저장값 — 비-Shopify(NOT_APPLICABLE)도 여기로 온다. */
    expect(src).toContain(": storedPrice;");
    /** 🔴🔴 1차의 그 모양이 되돌아오면 시장 관측 중단 부작용이 재발한다. */
    expect(src, "🔴 금액 0 을 넘기는 1차 구현이 남아 있다").not.toContain('{ amount: 0, currency: "" }');
    /** 🟢 플래그는 **확인 실패일 때만** 켜진다(NOT_APPLICABLE 은 기존 동작). */
    expect(src).toContain('const skipOriginFxObservation = originVerification.status === "PRICE_UNAVAILABLE"');
    expect(src).toContain("skipOriginFxObservation,");
  });

  it("S6-c 🟢 **그 0 이 ORIGIN_FX 를 막는다** — 기존 자격 게이트를 그대로 쓴다", () => {
    const src = sourceWithoutComments(RUN_PRICE_CHECK);
    /** 🟢 새 게이트를 만들지 않았다 — `run-price-check` 의 기존 조건이 그 일을 한다. */
    expect(src).toContain("else if (input.originalPriceAmount > 0 && input.originalCurrency)");
    const gate = src.indexOf("input.originalPriceAmount > 0 && input.originalCurrency");
    const label = src.indexOf("sourceLabel: ORIGIN_FX_SOURCE_LABEL");
    expect(gate).toBeGreaterThan(-1);
    expect(label).toBeGreaterThan(gate);
  });

  it("S6-d 🔵 **거부 로그가 규정된 필드만 싣는다**", () => {
    const src = sourceWithoutComments(ROUTE);
    expect(src).toContain("[ORIGIN-FX-STORED-PRICE-REJECTED]");
    expect(src).toContain('reason: "SOURCE_PRICE_NOT_VERIFIED"');
    expect(src).toContain('stage: "PRICE_HISTORY_CHECK"');
    /**
     * 🔴 R1 에서 필드가 바뀌었다 — `priceReused: false` 는 「가격을 안 썼다」로
     *    읽히는데, 이제는 **가격을 넘기고 ORIGIN_FX 만 건너뛴다**. 그 차이를 적는다.
     * 🟢 그리고 「시장 관측은 유지된다」를 로그에도 남긴다(숨기지 않는다).
     */
    expect(src).toContain("originFxSkipped: true");
    expect(src).toContain("marketObservationsKept: true");
    /** 🔴 가격 원문·전체 URL·상품명을 싣지 않는다. */
    const open = src.indexOf("JSON.stringify({", src.indexOf("[ORIGIN-FX-STORED-PRICE-REJECTED]"));
    const close = src.indexOf("})}", open);
    const payload = src.slice(open, close);
    for (const banned of ["amount", "sourceUrl", "title", "handle"]) {
      expect(payload, `🔴 로그가 ${banned} 를 싣는다`).not.toContain(banned);
    }
  });

  it("S7-R1 🟢🟢 **원가만 막고 시장 관측은 보존한다** — 플래그가 한 곳에만 걸린다", () => {
    const src = sourceWithoutComments(RUN_PRICE_CHECK);
    /**
     * 🔴🔴 **1차 구현의 부작용과 그 해소를 같이 적는다**(CPO 결정 2026-12-06).
     *    자격 게이트 블록 안에 `ORIGIN_FX` · `KR_MARKET` · `MARKET_PROBE` 가
     *    **전부** 있으므로, 금액 0 을 넘기면 **시장 관측이 같이 사라진다**.
     *    🔴 CPO 가 그 손실을 **불수용** 했다 — 「독립적으로 수집 가능한 시장
     *       관측까지 중단해서는 안 된다」.
     * 🟢 그래서 금액·통화는 그대로 넘기고 `skipOriginFxObservation` 로
     *    **ORIGIN_FX push 한 곳만** 막는다.
     * 🔴 그 플래그가 **두 곳 이상**에 걸리면 같은 손실이 되돌아온다 ⟹ 호출 1회를 잠근다.
     * 🟢 payload·persistence 축은 `mi-p0-05a3b-r1-market-preserved.test.ts` 가 본다.
     */
    const uses = src.split("input.skipOriginFxObservation").length - 1;
    expect(uses, "🔴 플래그가 한 곳이 아니다 — 시장 관측이 다시 죽을 수 있다").toBe(1);
    expect(src).toContain("if (!input.skipOriginFxObservation) { if (origin.observation)");
    /** 🟢 자격 게이트는 **손대지 않았다** — 0 으로 막는 방식이 아니다. */
    expect(src).toContain("else if (input.originalPriceAmount > 0 && input.originalCurrency)");
    /** 🔴 세 라벨이 여전히 같은 블록에 있다(구조는 그대로 · 플래그만 추가됐다). */
    const gate = src.indexOf("else if (input.originalPriceAmount > 0 && input.originalCurrency)");
    const after = src.slice(gate);
    expect(after.indexOf("sourceLabel: ORIGIN_FX_SOURCE_LABEL")).toBeGreaterThan(-1);
    expect(after.indexOf("KR_MARKET_SOURCE_LABEL")).toBeGreaterThan(-1);
    expect(after.indexOf("buildAdditionalMarketObservations")).toBeGreaterThan(-1);
  });

  it("S6-e 🔴 **A3 가드가 이 안전장치의 전제다** — 그것이 사라지면 전제가 깨진다", () => {
    const shopifyJson = sourceWithoutComments(
      `${process.cwd().replace(/[\\/]apps[\\/]admin$/, "")}/packages/crawler/src/shopify-product-json.ts`,
    );
    /**
     * 🔴 A3 가 없으면 `verifySourcePriceDirect` 가 오염값을 `VERIFIED_CURRENT` 로
     *    돌려주고, 이 안전장치는 **그 값을 그대로 통과시킨다**.
     *    ⟹ 두 변경은 **같이 있어야** 의미가 있다.
     */
    expect(shopifyJson, "🔴 A3 술어가 사라졌다 — 이 안전장치의 전제가 깨진다").toContain(
      "canonicalCurrencyConflict",
    );
    expect(shopifyJson).toContain("variant?.price != null && !representativeCurrencyConflict");
  });
});
