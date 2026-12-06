import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **MI-P0-05-A3B-R1 — 원가만 UNKNOWN · 시장 관측은 보존**
 *        (CPO 결정 2026-12-06 · 1차 구현의 부작용 불수용)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **네트워크 0 · DB 0** — `recordPriceObservations` 를 모킹해 **실제 payload** 를
 *    캡처한다. 🟢 「probe 가 호출됐다」로 PASS 하지 않는다(CPO 명시) —
 *    **저장 경로에 어떤 observation 이 실제로 들어가는지** 를 본다.
 *
 * 완료 기준(CPO) —
 * ```
 * 원본가 검증 실패 → ORIGIN_FX **미생성** · KR_MARKET/MARKET_PROBE **정상 생성**
 *                    · 원가 판단 **UNKNOWN**
 * ```
 */

/** 🔵 저장 경로로 넘어간 observation 전수. 이것이 persistence 증거다. */
let persisted: Record<string, unknown>[] = [];
let originProbeResult: Record<string, unknown> | null = null;
let krProbeResult: Record<string, unknown> | null = null;
let additionalProbes: Record<string, unknown>[] = [];
let probeCalls = 0;

vi.mock("../price-observations", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    /**
     * 🔴 **반환 모양을 추측하지 않는다** — 운영 타입을 읽고 그대로 맞춘다.
     *    1차에 `getObservedMarketKeysToday` 를 배열로 돌려줘 `recordedKeys.add is not
     *    a function` 이 났다(실제는 `Promise<Set<string>>`).
     *    `recordPriceObservations` 는 `{ ok: true; count } | { ok: false; error }` 다.
     */
    recordPriceObservations: async (rows: Record<string, unknown>[]) => {
      persisted.push(...rows);
      return { ok: true as const, count: rows.length };
    },
    hasObservationToday: async () => false,
    getObservedMarketKeysToday: async () => new Set<string>(),
  };
});

vi.mock("@/lib/exchange-rates", () => ({
  fetchLiveExchangeRates: async () => ({ rates: { EUR: 1507.46, USD: 1346.78, KRW: 1 }, fetchedAt: "" }),
}));

vi.mock("@commerce/crawler", () => ({
  probeOriginAndKrMarkets: async () => {
    probeCalls += 1;
    return { origin: originProbeResult, kr: krProbeResult };
  },
  probeAdditionalMarkets: async () => additionalProbes,
  supportsSiteMarketProbe: () => false,
}));

const { runPriceCheck } = await import("../run-price-check");

const SNAP = "680131b2-109e-4be2-8fb1-689575affa5d";
const SHOPIFY_URL = "https://louisemisha.com/en-kr/products/girl-coat-dalila-cream-carnation-vale";
const NON_SHOPIFY_URL = "https://www.tennis-warehouse.com/x/descpageMASGT-STMMLS.html";

/** 🟢 실측 probe 모양(MI-P0-05-A 의 DB 행과 같은 값) — 지어내지 않았다. */
const KR_PROBE = {
  marketCode: "en-kr",
  amount: 270400,
  currency: "KRW",
  sourceUrl: "https://louisemisha.com/en-kr/products/girl-coat-dalila…json",
  shopMeta: { country: "FR", currency: "EUR" },
  regularPrice: { amount: 338000, currency: "KRW" },
  available: false,
};
const EN_DE_PROBE = {
  marketCode: "en-de",
  amount: 135,
  currency: "EUR",
  sourceUrl: "https://louisemisha.com/en-de/products/girl-coat-dalila…json",
  shopMeta: { country: "FR", currency: "EUR" },
  regularPrice: { amount: 165, currency: "EUR" },
  available: false,
};

beforeEach(() => {
  persisted = [];
  probeCalls = 0;
  originProbeResult = null;
  krProbeResult = KR_PROBE;
  additionalProbes = [EN_DE_PROBE];
});

const labelsOf = () => persisted.map((o) => String(o.sourceLabel ?? "(null)"));
const byLabel = (l: string) => persisted.filter((o) => String(o.sourceLabel) === l);

/** 🔴 주석을 벗기고 본다(이 리포에서 여덟 번 걸린 함정). */
function src(rel: string): string {
  const root = process.cwd().replace(/[\\/]apps[\\/]admin$/, "");
  return readFileSync(`${root}/${rel}`, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1 ")
    .replace(/\s+/g, " ");
}
const ROUTE = "apps/admin/src/app/api/price-history/check/route.ts";
const RPC = "apps/admin/src/app/api/price-history/_lib/run-price-check.ts";
const SHOPIFY_JSON = "packages/crawler/src/shopify-product-json.ts";

describe("MI-P0-05-A3B-R1 — ORIGIN_FX 만 차단 · 시장 관측 보존", () => {
  it("C1 🟢 **검증 성공 → ORIGIN_FX 정상 생성**(플래그 끔)", async () => {
    /* eslint-disable no-console */
    await runPriceCheck({ snapshotId: SNAP, sourceUrl: SHOPIFY_URL, originalPriceAmount: 135, originalCurrency: "EUR" });
    console.log(`\n[C1] 저장된 라벨 ${JSON.stringify(labelsOf())}`);
    const fx = byLabel("ORIGIN_FX");
    expect(fx.length, "🔴 ORIGIN_FX 가 생성되지 않았다").toBe(1);
    expect(fx[0]!.currency).toBe("EUR");
    expect(fx[0]!.priceAmount).toBe(135);
  });

  it("C2 🔴🔴 **검증 실패(통화 불일치) → ORIGIN_FX 미생성**", async () => {
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
      /** 🔴 오염된 저장값을 **그대로** 넘긴다 — 0 으로 바꾸지 않는다. */
      originalPriceAmount: 270400, originalCurrency: "EUR",
      skipOriginFxObservation: true,
    });
    console.log(`\n[C2] 저장된 라벨 ${JSON.stringify(labelsOf())}`);
    expect(byLabel("ORIGIN_FX").length, "🔴 오염 ORIGIN_FX 가 생성됐다").toBe(0);
    /** 🔴 4억원이 저장 경로에 **한 건도** 없어야 한다. */
    const krws = persisted.map((o) => Number(o.priceKrw ?? 0));
    expect(Math.max(...krws, 0), "🔴 4억원대 금액이 저장됐다").toBeLessThan(10_000_000);
  });

  it("C3 🔴 **404(원본가 확인 실패) → ORIGIN_FX 미생성**", async () => {
    /** 🟢 호출부가 `PRICE_UNAVAILABLE` 로 판정한 상태를 그대로 재현한다. */
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
      originalPriceAmount: 270400, originalCurrency: "EUR",
      skipOriginFxObservation: true,
    });
    expect(byLabel("ORIGIN_FX").length).toBe(0);
  });

  it("C4 🟢🟢 **그 상황에서 KR_MARKET 이 «정상 생성» 된다**(payload 검증)", async () => {
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
      originalPriceAmount: 270400, originalCurrency: "EUR",
      skipOriginFxObservation: true,
    });
    const kr = byLabel("KR_MARKET");
    console.log(`\n[C4] KR_MARKET ${kr.length}건 — ${JSON.stringify(kr[0] ?? null).slice(0, 190)}`);
    expect(kr.length, "🔴 KR_MARKET 이 사라졌다 — 1차 구현의 부작용이 되돌아왔다").toBe(1);
    /** 🔴 payload 까지 본다 — 「행이 있다」가 아니라 「그 값이 맞다」. */
    expect(kr[0]!.currency).toBe("KRW");
    expect(kr[0]!.priceAmount).toBe(270400);
    expect(kr[0]!.priceKrw).toBe(270400);
    expect(kr[0]!.marketCode).toBe("en-kr");
    expect(kr[0]!.soldOut).toBe(true);
  });

  it("C5 🟢🟢 **그 상황에서 MARKET_PROBE 가 «정상 생성» 된다**(payload 검증)", async () => {
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
      originalPriceAmount: 270400, originalCurrency: "EUR",
      skipOriginFxObservation: true,
    });
    const probes = byLabel("MARKET_PROBE");
    console.log(`\n[C5] MARKET_PROBE ${probes.length}건 — ${JSON.stringify(probes[0] ?? null).slice(0, 190)}`);
    expect(probes.length, "🔴 MARKET_PROBE 가 사라졌다").toBe(1);
    expect(probes[0]!.marketCode).toBe("en-de");
    expect(probes[0]!.currency).toBe("EUR");
    expect(probes[0]!.priceAmount).toBe(135);
    /** 🟢 그 행은 원가 자격이 **없다**(기존 정책 그대로). */
    expect(probes[0]!.sourceLabel).toBe("MARKET_PROBE");
  });

  it("C6 🟢 **원가 판단 UNKNOWN** — 원가 자격 행이 저장 경로에 하나도 없다", async () => {
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
      originalPriceAmount: 270400, originalCurrency: "EUR",
      skipOriginFxObservation: true,
    });
    /**
     * 🔵 원가 자격 = `isCostBasisOriginObservation`(sourceLabel !== MARKET_PROBE).
     *    🔴 KR_MARKET 은 ORIGIN_FX 가 **없을 때** 폴백으로 원가가 될 수 있다 —
     *    그래서 그 행의 `soldOut === true` 를 같이 단언한다(그 경우
     *    `latestOrigin.soldOut !== true` 가 false ⟹ STATIC_SNAPSHOT 으로 간다).
     */
    expect(byLabel("ORIGIN_FX").length).toBe(0);
    const kr = byLabel("KR_MARKET")[0]!;
    expect(kr.soldOut, "🔴 품절이 아니면 KR_MARKET 이 원가로 승격될 수 있다").toBe(true);
  });

  it("C7 🟢 **비-Shopify → 기존 fallback 보존**(플래그 끔 · probe 결과 없음)", async () => {
    originProbeResult = null;
    krProbeResult = null;
    additionalProbes = [];
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: NON_SHOPIFY_URL,
      originalPriceAmount: 120, originalCurrency: "USD",
    });
    const fx = byLabel("ORIGIN_FX");
    console.log(`\n[C7] 비-Shopify ORIGIN_FX ${fx.length}건 — ${JSON.stringify(fx[0] ?? null).slice(0, 160)}`);
    /** 🔴 192건 폴백이 그 경로다 — 사라지면 그들의 원본가격이 전부 없어진다. */
    expect(fx.length, "🔴 비-Shopify 폴백이 깨졌다").toBe(1);
    expect(fx[0]!.priceAmount).toBe(120);
    expect(fx[0]!.currency).toBe("USD");
    /** 🟢 probe 근거가 없으므로 market 칸은 비어 있다(기존 동작). */
    expect(fx[0]!.marketCode ?? null).toBeNull();
  });

  it("C8 🟢 **일반 Shopify 정상 동작 보존** — probe 가 기준 시장을 선언하면 그 값을 쓴다", async () => {
    originProbeResult = {
      marketCode: "", amount: 135, currency: "EUR",
      sourceUrl: "https://louisemisha.com/products/x.json",
      shopMeta: { country: "FR", currency: "EUR" },
      regularPrice: null, available: true,
    };
    await runPriceCheck({ snapshotId: SNAP, sourceUrl: SHOPIFY_URL, originalPriceAmount: 999, originalCurrency: "EUR" });
    const fx = byLabel("ORIGIN_FX")[0]!;
    console.log(`\n[C8] probe 선언 EUR 135 / input 999 → 저장 ${fx.priceAmount} ${fx.currency}`);
    /** 🟢 probe 가 이긴다(기존 규칙) — 플래그가 그 우선순위를 바꾸지 않는다. */
    expect(fx.priceAmount).toBe(135);
    expect(fx.marketCountry).toBe("FR");
  });

  it("C9 🔴 **반복 /check 에서도 재생성되지 않는다** — 3회 호출", async () => {
    for (let i = 0; i < 3; i += 1) {
      await runPriceCheck({
        snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
        originalPriceAmount: 270400, originalCurrency: "EUR",
        skipOriginFxObservation: true,
      });
    }
    console.log(`\n[C9] 3회 호출 후 라벨 ${JSON.stringify(labelsOf())}`);
    expect(byLabel("ORIGIN_FX").length, "🔴 반복 호출에서 오염이 다시 생겼다").toBe(0);
    /** 🟢 시장 관측은 매번 생긴다(3회 × 각 1건). */
    expect(byLabel("KR_MARKET").length).toBe(3);
    expect(byLabel("MARKET_PROBE").length).toBe(3);
  });

  it("C10 🟢 **persistence 경로 검증** — 저장 함수에 실제로 넘어간다", async () => {
    await runPriceCheck({
      snapshotId: SNAP, sourceUrl: SHOPIFY_URL,
      originalPriceAmount: 270400, originalCurrency: "EUR",
      skipOriginFxObservation: true,
    });
    /** 🔴 「probe 가 호출됐다」가 아니라 **저장 경로에 들어갔다** 를 본다(CPO 명시). */
    expect(probeCalls, "🔴 probe 가 돌지 않았다").toBe(1);
    expect(persisted.length, "🔴 저장 경로에 아무것도 넘어가지 않았다").toBe(2);
    for (const row of persisted) {
      expect(row.snapshotId).toBe(SNAP);
      expect(row.source).toBe("SELLER_ORIGIN");
      expect(Number(row.priceKrw)).toBeGreaterThan(0);
    }
    expect(labelsOf().sort()).toEqual(["KR_MARKET", "MARKET_PROBE"]);
  });

  it("C11 🔴 **A3 가드 의존성 유지** — 그것이 사라지면 전제가 깨진다", () => {
    const s = src(SHOPIFY_JSON);
    expect(s, "🔴 A3 술어가 사라졌다").toContain("canonicalCurrencyConflict");
    expect(s).toContain("variant?.price != null && !representativeCurrencyConflict");
  });

  it("C-flag 🔵 **플래그가 ORIGIN_FX push «한 곳» 에만 걸렸다**(코드 위치)", () => {
    const s = src(RPC);
    /** 🔴 호출 횟수가 1 이어야 한다 — 다른 블록에 걸리면 시장 관측이 또 죽는다. */
    const uses = s.split("input.skipOriginFxObservation").length - 1;
    expect(uses, "🔴 플래그가 두 곳 이상에 걸렸다").toBe(1);
    expect(s).toContain("if (!input.skipOriginFxObservation) { if (origin.observation)");
    /** 🟢 자격 게이트는 **그대로** — 0 으로 막는 방식이 아니다. */
    expect(s).toContain("else if (input.originalPriceAmount > 0 && input.originalCurrency)");
  });

  it("C-route 🔵 **라우트가 0 을 넘기지 않는다** — 1차 구현의 그 모양이 사라졌다", () => {
    const s = src(ROUTE);
    /** 🔴🔴 이 문자열이 되돌아오면 시장 관측 중단 부작용이 재발한다. */
    expect(s, "🔴 금액 0 을 넘기는 1차 구현이 남아 있다").not.toContain('{ amount: 0, currency: "" }');
    /** 🟢 저장값 또는 검증값을 넘기고 플래그로만 가른다. */
    expect(s).toContain(": storedPrice;");
    expect(s).toContain('const skipOriginFxObservation = originVerification.status === "PRICE_UNAVAILABLE"');
    expect(s).toContain("skipOriginFxObservation,");
    /** 🟢 검증 흐름은 유지된다. */
    expect(s).toContain("verifySourcePriceDirect(product.sourceUrl)");
  });
});
