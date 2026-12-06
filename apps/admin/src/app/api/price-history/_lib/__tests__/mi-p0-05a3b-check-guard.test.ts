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

  it("S6-b 🟢 **세 분기가 모두 있다** — 확인됨 / 해당없음(저장값 유지) / 확인실패(0)", () => {
    const src = sourceWithoutComments(ROUTE);
    expect(src).toContain('originVerification.status === "VERIFIED_CURRENT"');
    /** 🔴 비-Shopify 는 저장값을 **그대로** 쓴다 — 이 분기가 빠지면 192건이 죽는다. */
    expect(src).toContain('originVerification.status === "NOT_APPLICABLE"');
    expect(src).toContain("? storedPrice");
    /** 🔴 확인 실패는 **폴백하지 않는다** — 0 과 빈 통화로 넘긴다. */
    expect(src).toContain('{ amount: 0, currency: "" }');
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
    expect(src).toContain("priceReused: false");
    /** 🔴 가격 원문·전체 URL·상품명을 싣지 않는다. */
    const open = src.indexOf("JSON.stringify({", src.indexOf("[ORIGIN-FX-STORED-PRICE-REJECTED]"));
    const close = src.indexOf("})}", open);
    const payload = src.slice(open, close);
    for (const banned of ["amount", "sourceUrl", "title", "handle"]) {
      expect(payload, `🔴 로그가 ${banned} 를 싣는다`).not.toContain(banned);
    }
  });

  it("S7 🔴🔴 **부작용을 숨기지 않는다** — 0 을 넘기면 «시장 관측 전체» 가 멈춘다", () => {
    const src = sourceWithoutComments(RUN_PRICE_CHECK);
    /**
     * 🔴🔴 `else if (originalPriceAmount > 0 && originalCurrency)` 블록 **안** 에
     *    세 라벨이 **전부** 들어 있다 — `ORIGIN_FX` · `KR_MARKET` · `MARKET_PROBE`.
     *    ⟹ A3B 가 금액 0 을 넘기면 ORIGIN_FX 만 막는 것이 아니라
     *       **그 상품의 시장 관측이 전부 생성되지 않는다**.
     * 🔴 `KR_MARKET` 은 로케일 경로라 A3 가드를 **타지 않으므로** 정상 생성이
     *    가능한 값인데도 같이 사라진다(실측 대상: 270,400 KRW · MARKET_PROBE 6건).
     * 🟡 더 작은 대안(ORIGIN_FX 만 건너뛰기)은 `run-price-check` 시그니처 변경이라
     *    **CPO 결정 사항** 이고 이번 범위에서 구현하지 않았다.
     * 🟢 이 단언은 그 사실을 **계약으로 고정** 한다 — 나중에 분리하면 FAIL 로 뒤집힌다.
     */
    const gate = src.indexOf("else if (input.originalPriceAmount > 0 && input.originalCurrency)");
    expect(gate, "🔴 자격 게이트를 찾지 못했다").toBeGreaterThan(-1);
    const after = src.slice(gate);
    const originAt = after.indexOf("sourceLabel: ORIGIN_FX_SOURCE_LABEL");
    const krAt = after.indexOf("KR_MARKET_SOURCE_LABEL");
    const probeAt = after.indexOf("buildAdditionalMarketObservations");
    /** 🔴 셋이 모두 게이트 «뒤» 에 있다 = 같은 블록이 그들을 지배한다. */
    expect(originAt, "ORIGIN_FX 생성이 게이트 뒤에 없다").toBeGreaterThan(-1);
    expect(krAt, "KR_MARKET 생성이 게이트 뒤에 없다").toBeGreaterThan(-1);
    expect(probeAt, "MARKET_PROBE 생성이 게이트 뒤에 없다").toBeGreaterThan(-1);
    /** 🔴 그러므로 「ORIGIN_FX 만 막혔다」로 적을 수 없다. */
    expect(Math.min(originAt, krAt, probeAt)).toBeGreaterThan(0);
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
