import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  summarizeFrom,
  DOMESTIC_ANALYSIS_MARKET_COUNTRY,
  type PriceObservationRecord,
} from "@commerce/pricing";
import type { ShopifyMarketProbeResult } from "@commerce/crawler";

/**
 * GLOBAL-MARKET ③(CPO 지시, 2026-09-11) — 화면에서만 보이던 추가 시장 가격이
 * 실제로 DB(price_observations)에 저장되는지를 고정한다.
 *
 * 실측(Bobo Choses B226AC043, 2026-09-11): 같은 상품이 /en-kr ₩162,000 ·
 * /en-de €75.00 · /en-int €84.00 · 루트 €75.00로 서로 다른 값을 내고,
 * /meta.json은 country=ES다. €75(DE)와 €84(INT)는 통화까지 같으므로
 * "통화가 같으면 같은 시장"이 성립하지 않는다는 근거이기도 하다.
 *
 * 여기서 검증하는 계약:
 *   A) 시장이 셋이어도 판매처(Source)는 하나다.
 *   B) 시장별 가격은 절대 섞이지 않는다(옛 혼합값 117,000/136,667이 안 나온다).
 *   C) 분석 시장이 KR이면 KR 관측만 가격 판단을 만든다.
 *   D) market_code의 NULL/""는 "시장 미확인"으로 남는다 — 국가로 채우지 않는다.
 *   E) 같은 날 재실행해도 source+market_code가 중복 저장되지 않는다.
 *   F) 추가 시장이 없는(또는 Shopify가 아닌) 기존 상품은 예전과 완전히 동일하다.
 */

const RATES = vi.hoisted(() => ({
  // 실측 환산 비교를 단순하게 하려고 고정한 환율(1 EUR = ₩1,560).
  // €75 → ₩117,000, €84 → ₩131,040 — 둘이 서로 다른 값이라는 점이 핵심이다.
  EUR: 1560,
  GBP: 1887,
}));

const crawler = vi.hoisted(() => ({
  probeOriginAndKrMarkets: vi.fn(),
  probeAdditionalMarkets: vi.fn(),
  // SMALLABLE-MARKET-PROBE-1 — 확장 조회 게이트가 보는 두 번째 조건. 기본값은
  // "등록된 사이트가 아니다"라 이 파일의 기존 Shopify 시나리오는 전부 예전과
  // 같은 경로를 탄다(게이트가 marketProbe 하나로 결정된다).
  supportsSiteMarketProbe: vi.fn(() => false),
}));

const supabaseRef = vi.hoisted(() => ({ current: null as ReturnType<typeof makeSupabaseStub> | null }));

vi.mock("@commerce/crawler", () => crawler);
vi.mock("@/lib/exchange-rates", () => ({
  fetchLiveExchangeRates: async () => ({ rates: RATES, isEstimate: false }),
}));
vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => supabaseRef.current,
}));

const { runPriceCheck, buildAdditionalMarketObservations } = await import("../run-price-check");
const {
  MARKET_PROBE_SOURCE_LABEL,
  isCostBasisOriginObservation,
  selectCostBasisOriginObservations,
  normalizeMarketKey,
} = await import("../price-observations");

/** price_observations 한 테이블만 흉내내는 최소 Supabase 스텁. insert는 실제로
 * 행을 쌓고, select+eq/gte 필터도 실제로 적용한다 — 멱등성(E)을 "쿼리 결과"가
 * 아니라 "실제 쌓인 행"으로 검증하기 위함이다. */
function makeSupabaseStub() {
  const rows: Array<Record<string, unknown>> = [];

  function builder() {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let pending: Array<Record<string, unknown>> | null = null;
    let take = Number.POSITIVE_INFINITY;

    const chain = {
      insert: (payload: Array<Record<string, unknown>>) => {
        pending = payload;
        return chain;
      },
      select: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push((row) => row[col] === val);
        return chain;
      },
      gte: (col: string, val: string) => {
        filters.push((row) => String(row[col]) >= val);
        return chain;
      },
      limit: (n: number) => {
        take = n;
        return chain;
      },
      then: (resolve: (value: { data: unknown; error: null; count: number }) => unknown) => {
        if (pending) {
          for (const row of pending) {
            rows.push({ id: `row-${rows.length + 1}`, checked_at: new Date().toISOString(), ...row });
          }
          return resolve({ data: null, error: null, count: pending.length });
        }
        const data = rows.filter((row) => filters.every((f) => f(row))).slice(0, take);
        return resolve({ data, error: null, count: data.length });
      },
    };
    return chain;
  }

  return { from: () => builder(), rows };
}

const BOBO = "https://bobochoses.com";
const HANDLE = "b226ac043";
/** 실측 /meta.json — 모든 시장에서 country=ES다(= "판매처가 선언한 국가"이지
 * "그 시장의 국가"가 아니다).
 *
 * GLOBAL-SOURCE-PRICE-POLICY-FINAL(2026-09-13) — ships_to_countries가 늘었다.
 * 실제 응답에는 JP가 없고(그래서 en-jp probe가 걸러진다) KR/US/DE는 있다. */
const SHOP_META = {
  name: "Bobo Choses",
  country: "ES",
  currency: "EUR",
  shipsToCountries: ["ES", "FR", "DE", "GB", "US", "KR", "CA", "AU"],
};

function probe(marketCode: string, amount: number, currency: string): ShopifyMarketProbeResult {
  const prefix = marketCode ? `/${marketCode}` : "";
  return {
    marketCode,
    amount,
    currency,
    sourceUrl: `${BOBO}${prefix}/products/${HANDLE}.json`,
    shopMeta: SHOP_META,
    regularPrice: null,
    available: true,
  };
}

const BOBO_ORIGIN = probe("", 75, "EUR");
const BOBO_KR = probe("en-kr", 162000, "KRW");
const BOBO_DE = probe("en-de", 75, "EUR");
const BOBO_INT = probe("en-int", 84, "EUR");

const SNAPSHOT = "snap-bobo";

function baseInput() {
  return {
    snapshotId: SNAPSHOT,
    sourceUrl: `${BOBO}/products/${HANDLE}`,
    originalPriceAmount: 75,
    originalCurrency: "EUR",
  };
}

/** 저장된 행을 집계가 읽는 형태(PriceObservationRecord)로 되돌린다 — 화면/판정이
 * 실제로 보게 될 값 그대로 검증하기 위함(새 변환 규칙을 만들지 않는다). */
function toRecords(rows: Array<Record<string, unknown>>): PriceObservationRecord[] {
  return rows.map((row, index) => ({
    id: String(row.id ?? index),
    snapshotId: String(row.snapshot_id),
    source: row.source as PriceObservationRecord["source"],
    sourceLabel: (row.source_label as string | null) ?? null,
    sourceProductUrl: (row.source_product_url as string | null) ?? null,
    sourceRefId: (row.source_ref_id as string | null) ?? null,
    currency: String(row.currency),
    priceAmount: (row.price_amount as number | null) ?? null,
    shippingCostAmount: null,
    taxAmount: null,
    exchangeRate: (row.exchange_rate as number | null) ?? null,
    priceKrw: (row.price_krw as number | null) ?? null,
    salePriceKrw: (row.sale_price_krw as number | null) ?? null,
    originalPriceKrw: (row.original_price_krw as number | null) ?? null,
    soldOut: (row.sold_out as boolean | null) ?? null,
    marketCode: (row.market_code as string | null) ?? null,
    marketCountry: (row.market_country as string | null) ?? null,
    shippingPolicyStatus: (row.shipping_policy_status as PriceObservationRecord["shippingPolicyStatus"]) ?? null,
    shippingPolicyNote: (row.shipping_policy_note as string | null) ?? null,
    checkedAt: String(row.checked_at),
  }));
}

beforeEach(() => {
  supabaseRef.current = makeSupabaseStub();
  crawler.probeOriginAndKrMarkets.mockReset();
  crawler.probeAdditionalMarkets.mockReset();
  crawler.supportsSiteMarketProbe.mockReset();
  crawler.supportsSiteMarketProbe.mockReturnValue(false);
  crawler.probeOriginAndKrMarkets.mockResolvedValue({ origin: BOBO_ORIGIN, kr: BOBO_KR });
  crawler.probeAdditionalMarkets.mockResolvedValue([BOBO_DE, BOBO_INT]);
});

describe("GLOBAL-MARKET ③ — 추가 시장 관측이 실제로 저장된다", () => {
  it("Bobo Choses 한 상품이 SELLER_ORIGIN 4행(원본/en-kr/en-de/en-int)으로 저장된다", async () => {
    const result = await runPriceCheck(baseInput());
    expect(result.status).toBe("SUCCESS");

    const rows = supabaseRef.current!.rows;
    // GLOBAL-ORIGIN-PRICE-WIRING-1 — 원본가 행("")이 하나 늘었다. 예전에는
    // en-kr이 KRW를 주는 순간 원본가 행이 아예 만들어지지 않았다.
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.source))).toEqual(new Set(["SELLER_ORIGIN"]));

    const byMarket = new Map(rows.map((r) => [r.market_code, r]));
    expect([...byMarket.keys()].sort()).toEqual(["", "en-de", "en-int", "en-kr"]);
    // 실측값이 그대로 들어간다(원문 통화/금액은 건드리지 않는다).
    expect(byMarket.get("")).toMatchObject({
      source_label: "ORIGIN_FX",
      currency: "EUR",
      price_amount: 75,
      price_krw: 117000,
    });
    expect(byMarket.get("en-kr")).toMatchObject({
      source_label: "KR_MARKET",
      currency: "KRW",
      price_amount: 162000,
      price_krw: 162000,
    });
    expect(byMarket.get("en-de")).toMatchObject({ currency: "EUR", price_amount: 75, price_krw: 117000 });
    expect(byMarket.get("en-int")).toMatchObject({ currency: "EUR", price_amount: 84, price_krw: 131040 });

    // 확장 조회는 이미 확인한 두 시장을 다시 찌르지 않는다.
    /**
     * 🔵 **S1 이후** — 세 번째 인자로 **역할/식별자** 를 선언한다(계측용).
     * 🔴 **단언을 느슨하게 하지 않았다** — URL 과 제외 목록은 그대로 보고, 거기에
     *    「원본이라고 선언했는가」를 **더** 본다. 🔴 `CANDIDATE` 가 오면 FAIL 한다.
     */
    expect(crawler.probeAdditionalMarkets).toHaveBeenCalledWith(baseInput().sourceUrl, ["", "en-kr"], {
      role: "ORIGIN",
      ref: baseInput().snapshotId,
    });
  });

  /**
   * GLOBAL-ORIGIN-PRICE-WIRING-1(CEO 지시, 2026-09-13) — **핵심 회귀.**
   *
   * Production 실측(B226AC114, 2026-09-13 SELECT): ORIGIN_FX 0건 · KR_MARKET
   * ₩168,000 한 행. 그 한 행이 원가로 읽히면 착지원가→마진→CASE→레이더가 전부
   * 틀린다. 이제 둘이 동시에 존재하고, 원가는 원본가 쪽을 읽는다.
   */
  it("핵심 회귀: 원본가(ORIGIN_FX)와 한국 표시가(KR_MARKET)가 동시에 저장된다", async () => {
    await runPriceCheck(baseInput());
    const records = toRecords(supabaseRef.current!.rows);

    const originFx = records.find((r) => r.sourceLabel === "ORIGIN_FX");
    const krMarket = records.find((r) => r.sourceLabel === "KR_MARKET");
    // 원본가는 사이트가 /meta.json에 선언한 기준 시장(country=ES) 조회 결과다.
    expect(originFx).toMatchObject({ currency: "EUR", priceAmount: 75, marketCountry: "ES" });
    // 한국 표시가는 지워지지도 바뀌지도 않는다 — 시장 관측으로 그대로 남는다.
    expect(krMarket).toMatchObject({ currency: "KRW", priceAmount: 162000, marketCode: "en-kr" });

    // 원가로 읽히는 것은 원본가 한 행뿐이다.
    const costBasis = selectCostBasisOriginObservations(records);
    expect(costBasis).toHaveLength(1);
    expect(costBasis[0].sourceLabel).toBe("ORIGIN_FX");
    expect(costBasis[0].priceKrw).toBe(117000);
    // ₩162,000(실 Production은 ₩168,000)이 원가 계산에 들어가지 않는다.
    expect(costBasis.map((r) => r.priceKrw)).not.toContain(162000);
  });

  it("원본가 행은 사이트가 기준 국가를 선언했을 때만 probe 값을 쓴다 — 없으면 기존 폴백 그대로", async () => {
    // /meta.json에 country가 없는 매장: 프리픽스 없는 요청은 지오로케이션에
    // 흔들릴 수 있으므로 probe 금액을 원본가로 승격하지 않는다(N-4.19).
    crawler.probeOriginAndKrMarkets.mockResolvedValue({
      origin: { ...BOBO_ORIGIN, amount: 99, currency: "USD", shopMeta: { ...SHOP_META, country: null } },
      kr: BOBO_KR,
    });
    crawler.probeAdditionalMarkets.mockResolvedValue([]);
    await runPriceCheck(baseInput());

    const originRow = supabaseRef.current!.rows.find((r) => r.source_label === "ORIGIN_FX")!;
    // 크롤링 시점에 확정된 원본 통화 금액(EUR 75)이 그대로 남는다 — USD 99가 아니다.
    expect(originRow).toMatchObject({ currency: "EUR", price_amount: 75, market_country: null });
  });

  it("selectCostBasisOriginObservations — ORIGIN_FX가 없는 과거 스냅샷은 예전 그대로 KR_MARKET이 원가다", () => {
    const legacy = [
      { sourceLabel: "KR_MARKET" as string | null },
      { sourceLabel: MARKET_PROBE_SOURCE_LABEL as string | null },
      { sourceLabel: null as string | null },
    ];
    expect(selectCostBasisOriginObservations(legacy)).toEqual([
      { sourceLabel: "KR_MARKET" },
      { sourceLabel: null },
    ]);
  });

  it("A) sellerCount === 1 — 시장이 셋이어도 판매처는 Bobo Choses 한 곳이다", async () => {
    await runPriceCheck(baseInput());
    const summary = summarizeFrom(toRecords(supabaseRef.current!.rows), "PRIMARY", {
      analysisMarketCountry: DOMESTIC_ANALYSIS_MARKET_COUNTRY,
    });
    expect(summary.sellerCount).toBe(1);
    expect(summary.sellers).toHaveLength(1);
    // 원본가 행(market_code="")까지 4개 — 시장 셋 + "시장 미확인" 하나다.
    expect(summary.sellers[0].markets).toHaveLength(4);
  });

  it("B) DE €75 / INT €84 / KR ₩162,000은 절대 섞이지 않는다 — 옛 혼합값이 나오지 않는다", async () => {
    await runPriceCheck(baseInput());
    const summary = summarizeFrom(toRecords(supabaseRef.current!.rows), "PRIMARY", {
      analysisMarketCountry: DOMESTIC_ANALYSIS_MARKET_COUNTRY,
    });
    const byCode = new Map(summary.markets.map((m) => [m.marketCode, m]));
    // 시장 셋 + 원본가 행의 "시장 미확인"(marketCode null) 하나.
    expect(summary.markets).toHaveLength(4);
    expect(byCode.get("en-kr")!.lowestPriceKrw).toBe(162000);
    expect(byCode.get("en-de")!.lowestPriceKrw).toBe(117000);
    expect(byCode.get("en-int")!.lowestPriceKrw).toBe(131040);
    // DE 시장에 KR/INT가 흘러들어갔다면 최고가/평균이 달라졌을 것이다.
    expect(byCode.get("en-de")!.highestPriceKrw).toBe(117000);
    expect(byCode.get("en-de")!.averagePriceKrw).toBe(117000);
    // 예전 뭉개진 집계가 내던 값들(min=117,000, 평균=136,667)이 어디에도 없다.
    expect(summary.lowestPriceKrw).not.toBe(117000);
    expect(summary.averagePriceKrw).not.toBe(136667);
    expect(summary.markets.map((m) => m.averagePriceKrw)).not.toContain(136667);
  });

  it("C) 분석 시장이 KR이면 KR 관측(₩162,000)만 가격 판단을 만든다", async () => {
    await runPriceCheck(baseInput());
    const summary = summarizeFrom(toRecords(supabaseRef.current!.rows), "PRIMARY", {
      analysisMarketCountry: DOMESTIC_ANALYSIS_MARKET_COUNTRY,
    });
    expect(summary.priceMarketBasis).toBe("ANALYSIS");
    expect(summary.priceMarketCode).toBe("en-kr");
    expect(summary.lowestPriceKrw).toBe(162000);
    expect(summary.averagePriceKrw).toBe(162000);
    expect(summary.highestPriceKrw).toBe(162000);
    expect(summary.sampleListings).toHaveLength(1);
  });

  it("C-2) 원가 판단은 원본가 관측 1건이다 — 추가 시장 행도 한국 표시가도 원가로 읽히지 않는다", async () => {
    await runPriceCheck(baseInput());
    const records = toRecords(supabaseRef.current!.rows);
    // market-intelligence/compute-readiness/brand-market이 쓰는 선택 규칙 그대로.
    const costBasisRecords = selectCostBasisOriginObservations(records);
    expect(costBasisRecords).toHaveLength(1);
    expect(costBasisRecords[0].sourceLabel).toBe("ORIGIN_FX");
    expect(costBasisRecords[0].priceKrw).toBe(117000);
    // 규칙이 없었다면 €84(₩131,040)나 한국 표시가(₩162,000)가 원가가 될 수 있었다.
    expect(records.some((r) => r.priceKrw === 131040)).toBe(true);
    expect(records.some((r) => r.priceKrw === 162000)).toBe(true);
  });

  it("D) market_code의 NULL과 \"\"는 시장 미확인으로 남는다 — 국가로 채우지 않는다", async () => {
    // 추가 시장 probe가 로케일 없는 기본 요청("")을 돌려줘도 추가 시장으로
    // 저장하지 않는다 — 저장하면 origin 관측과 구분이 불가능해진다.
    crawler.probeAdditionalMarkets.mockResolvedValue([probe("", 75, "EUR"), BOBO_DE]);
    await runPriceCheck(baseInput());
    const marketCodes = supabaseRef.current!.rows.map((r) => r.market_code);
    // ""는 원본가(ORIGIN_FX) 행 자신이고, 확장 조회가 되돌려준 ""는 버려진다.
    expect(marketCodes).toEqual(["", "en-kr", "en-de"]);

    // NULL/""가 섞인 관측은 한 그룹("시장 미확인")으로만 묶이고 국가가 생기지 않는다.
    const built = buildAdditionalMarketObservations({
      snapshotId: SNAPSHOT,
      probes: [probe("", 75, "EUR"), probe("   ", 75, "EUR")],
      rates: RATES,
      alreadyRecordedMarketKeys: new Set<string>(),
    });
    expect(built.observations).toHaveLength(0);
    expect(normalizeMarketKey(null)).toBe("");
    expect(normalizeMarketKey("")).toBe("");
    expect(normalizeMarketKey("  ")).toBe("");

    const unknownMarket = summarizeFrom(
      [
        {
          ...toRecords(supabaseRef.current!.rows)[0],
          id: "null-market",
          marketCode: null,
          marketCountry: null,
          sourceProductUrl: "https://a.example/p",
          priceKrw: 30000,
        },
        {
          ...toRecords(supabaseRef.current!.rows)[0],
          id: "empty-market",
          marketCode: "",
          marketCountry: null,
          sourceProductUrl: "https://b.example/p",
          priceKrw: 20000,
        },
      ],
      "PRIMARY",
      { analysisMarketCountry: DOMESTIC_ANALYSIS_MARKET_COUNTRY },
    );
    expect(unknownMarket.markets).toHaveLength(1);
    expect(unknownMarket.markets[0].marketCode).toBeNull();
    expect(unknownMarket.markets[0].marketCountry).toBeNull();
    // 실제 시장으로 승격되지 않는다 — 판단 근거는 "시장이 하나뿐"(SINGLE)이다.
    expect(unknownMarket.priceMarketBasis).toBe("SINGLE");
    expect(unknownMarket.priceMarketCode).toBeNull();
  });

  it("D-2) market_country는 /meta.json이 선언한 값만 쓴다 — en-int는 어떤 국가도 되지 않는다", async () => {
    await runPriceCheck(baseInput());
    const rows = supabaseRef.current!.rows;
    // Bobo는 모든 시장에서 country=ES를 선언한다 — DE 시장이라고 "DE"로 적지 않는다.
    expect(rows.map((r) => r.market_country)).toEqual(["ES", "ES", "ES", "ES"]);

    // 선언이 없으면 null이다(통화 EUR에서 국가를 지어내지 않는다).
    const noMeta = buildAdditionalMarketObservations({
      snapshotId: SNAPSHOT,
      probes: [{ ...BOBO_DE, shopMeta: null }],
      rates: RATES,
      alreadyRecordedMarketKeys: new Set<string>(),
    });
    expect(noMeta.observations[0].marketCountry).toBeNull();
    expect(noMeta.observations[0].marketCode).toBe("en-de");

    // en-int는 저장에서도 집계에서도 국가가 생기지 않는다.
    const intRow = rows.find((r) => r.market_code === "en-int")!;
    expect(intRow.market_country).toBe("ES"); // 판매처 선언 국가일 뿐, "INT 국가"가 아니다
    const summary = summarizeFrom(toRecords(rows), "PRIMARY", { analysisMarketCountry: "INT" });
    // "INT"라는 국가는 없으므로 판단 시장을 고르지 못한다 — 아무 시장이나 고르지 않는다.
    expect(summary.priceMarketBasis).toBe("UNRESOLVED");
    expect(summary.priceMarketCode).toBeNull();
  });

  it("E) 같은 날 재실행해도 snapshot+source+market_code가 중복 저장되지 않는다", async () => {
    await runPriceCheck(baseInput());
    expect(supabaseRef.current!.rows).toHaveLength(4);

    // cron 재실행(skipIfCheckedToday) — 기존대로 아무것도 추가하지 않는다.
    const cron = await runPriceCheck({ ...baseInput(), skipIfCheckedToday: true });
    expect(cron.savedCount).toBe(0);
    expect(supabaseRef.current!.rows).toHaveLength(4);

    // 수동 "지금 확인" 재실행 — 원가 관측은 기존 동작대로 시계열로 한 번 더
    // 쌓이지만, 추가 시장(en-de/en-int)은 오늘 이미 저장돼 있으므로 다시
    // 쌓이지 않는다(시장당 하루 한 행).
    await runPriceCheck(baseInput());
    const rows = supabaseRef.current!.rows;
    const marketProbeRows = rows.filter((r) => r.source_label === MARKET_PROBE_SOURCE_LABEL);
    expect(marketProbeRows.map((r) => r.market_code).sort()).toEqual(["en-de", "en-int"]);

    const dedupeKey = (r: Record<string, unknown>) => `${r.source}|${r.market_code}`;
    const marketProbeKeys = marketProbeRows.map(dedupeKey);
    expect(new Set(marketProbeKeys).size).toBe(marketProbeKeys.length);
  });

  it("E-2) 같은 실행 안에서도 en-kr은 두 번 저장되지 않는다(KR_MARKET 관측과 중복)", async () => {
    // 확장 조회가 어떤 이유로 en-kr을 되돌려줘도(제외 목록이 무시된 경우)
    // 이미 담긴 시장이므로 버린다.
    crawler.probeAdditionalMarkets.mockResolvedValue([BOBO_KR, BOBO_DE]);
    await runPriceCheck(baseInput());
    const rows = supabaseRef.current!.rows;
    expect(rows.filter((r) => r.market_code === "en-kr")).toHaveLength(1);
    expect(rows.filter((r) => r.market_code === "en-kr")[0].source_label).toBe("KR_MARKET");
    expect(rows.map((r) => r.market_code)).toEqual(["", "en-kr", "en-de"]);
  });

  it("F) 추가 시장이 없어도 원가 근거 2행(원본가 + 한국 표시가)은 남는다", async () => {
    crawler.probeAdditionalMarkets.mockResolvedValue([]);
    const result = await runPriceCheck(baseInput());
    expect(result.status).toBe("SUCCESS");
    const rows = supabaseRef.current!.rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      source: "SELLER_ORIGIN",
      source_label: "ORIGIN_FX",
      market_code: "",
      currency: "EUR",
      price_krw: 117000,
    });
    expect(rows[1]).toMatchObject({
      source: "SELLER_ORIGIN",
      source_label: "KR_MARKET",
      market_code: "en-kr",
      price_krw: 162000,
    });
  });

  it("F-2) Shopify가 아닌 상품(probe 실패)은 확장 조회 자체를 하지 않고 예전 동작 그대로다", async () => {
    crawler.probeOriginAndKrMarkets.mockResolvedValue(null);
    const result = await runPriceCheck({
      snapshotId: SNAPSHOT,
      sourceUrl: "https://not-shopify.example/product/1",
      originalPriceAmount: 120,
      originalCurrency: "GBP",
    });
    expect(result.status).toBe("SUCCESS");
    expect(crawler.probeAdditionalMarkets).not.toHaveBeenCalled();
    const rows = supabaseRef.current!.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source_label: "ORIGIN_FX",
      currency: "GBP",
      price_amount: 120,
      market_code: null,
      market_country: null,
      source_product_url: null,
    });
  });

  it("F-3) 확장 조회가 실패해도 기존 원가 저장은 그대로 성공한다", async () => {
    crawler.probeAdditionalMarkets.mockRejectedValue(new Error("network"));
    const result = await runPriceCheck(baseInput());
    expect(result.status).toBe("SUCCESS");
    expect(supabaseRef.current!.rows).toHaveLength(2);
    expect(supabaseRef.current!.rows.map((r) => r.source_label)).toEqual(["ORIGIN_FX", "KR_MARKET"]);
  });

  it("환율을 모르는 통화의 시장은 값을 지어내지 않고 건너뛴다(사유는 errors에 남는다)", () => {
    const built = buildAdditionalMarketObservations({
      snapshotId: SNAPSHOT,
      probes: [probe("en-zz", 499, "ZZZ"), BOBO_DE],
      rates: RATES,
      alreadyRecordedMarketKeys: new Set<string>(),
    });
    expect(built.observations.map((o) => o.marketCode)).toEqual(["en-de"]);
    expect(built.errors[0]).toContain("환율 정보 없음(ZZZ)");
  });

  it("isCostBasisOriginObservation — 과거 관측(sourceLabel=null)과 KR_MARKET/ORIGIN_FX는 원가 근거로 남는다", () => {
    expect(isCostBasisOriginObservation({ sourceLabel: null })).toBe(true);
    expect(isCostBasisOriginObservation({ sourceLabel: "KR_MARKET" })).toBe(true);
    expect(isCostBasisOriginObservation({ sourceLabel: "ORIGIN_FX" })).toBe(true);
    expect(isCostBasisOriginObservation({ sourceLabel: MARKET_PROBE_SOURCE_LABEL })).toBe(false);
  });
});

/**
 * SMALLABLE-MARKET-PROBE-1(CPO 지시, 2026-09-13) — **비-Shopify 판매처도 시장
 * 관측이 DB까지 간다.**
 *
 * 여기서 검증하는 것은 "API가 200을 돌려줬다"가 아니라 실제 저장 함수
 * (recordPriceObservations)가 만든 **행의 내용**이다 — 위 Bobo Choses 시나리오와
 * 같은 Supabase 스텁을 쓰고, 쌓인 행을 그대로 읽는다.
 *
 * 실측 근거(2026-09-13, smallable.com 실제 HTTP 응답의 JSON-LD):
 *   430632(sku AAA1804532)  FR €45 · KR €44 · US €47 · JP €49
 *   430651(sku AAA1804641)  FR €75 · KR €73 · US €79 · JP €81
 */
describe("SMALLABLE-MARKET-PROBE-1 — 비-Shopify 판매처의 시장 관측이 저장된다", () => {
  const SMALLABLE = "https://www.smallable.com/en/product/all-about-monsters-washed-t-shirt-organic-cotton-blue-bobo-choses-430632";

  /** 실제 probe가 돌려주는 모양 그대로 — shopMeta는 null이다(smallable에는 매장
   * 기준 국가를 선언하는 엔드포인트가 없다). */
  function smallableProbe(country: string, amount: number, available?: boolean): ShopifyMarketProbeResult {
    return {
      marketCode: country.toLowerCase(),
      amount,
      currency: "EUR",
      sourceUrl: `${SMALLABLE}?currency=EUR&country=${country}`,
      shopMeta: null,
      regularPrice: null,
      available,
    };
  }

  function smallableInput() {
    return { snapshotId: "snap-smallable", sourceUrl: SMALLABLE, originalPriceAmount: 45, originalCurrency: "EUR" };
  }

  beforeEach(() => {
    // smallable은 Shopify가 아니라 기본 조회가 언제나 null이다 — 예전에는 이
    // null 하나 때문에 확장 조회에 도달조차 못 했다.
    crawler.probeOriginAndKrMarkets.mockResolvedValue(null);
    crawler.supportsSiteMarketProbe.mockReturnValue(true);
    crawler.probeAdditionalMarkets.mockResolvedValue([
      smallableProbe("FR", 45, true),
      smallableProbe("KR", 44, true),
      smallableProbe("US", 47, true),
      smallableProbe("JP", 49, true),
    ]);
  });

  it("핵심 회귀: 430632이 원가 1행 + 시장 4행(fr/kr/us/jp)으로 저장된다", async () => {
    const result = await runPriceCheck(smallableInput());
    expect(result.status).toBe("SUCCESS");
    /** 🔵 **S1** — 비-Shopify 경로도 **같은 선언** 을 지난다(디스패처가 Shopify 에만 넘긴다). */
    expect(crawler.probeAdditionalMarkets).toHaveBeenCalledWith(SMALLABLE, ["", "en-kr"], {
      role: "ORIGIN",
      ref: expect.any(String),
    });

    const rows = supabaseRef.current!.rows;
    expect(rows).toHaveLength(5);

    // 원가 행은 예전과 똑같다 — 시장이 생겼다고 원가 근거가 바뀌지 않는다.
    expect(rows[0]).toMatchObject({
      source: "SELLER_ORIGIN",
      source_label: "ORIGIN_FX",
      currency: "EUR",
      price_amount: 45,
      price_krw: 70200,
      market_code: null,
    });

    const markets = rows.filter((r) => r.source_label === MARKET_PROBE_SOURCE_LABEL);
    expect(markets.map((r) => r.market_code)).toEqual(["fr", "kr", "us", "jp"]);
    const byMarket = new Map(markets.map((r) => [r.market_code, r]));
    expect(byMarket.get("fr")).toMatchObject({ currency: "EUR", price_amount: 45, price_krw: 70200 });
    expect(byMarket.get("kr")).toMatchObject({ currency: "EUR", price_amount: 44, price_krw: 68640 });
    expect(byMarket.get("us")).toMatchObject({ currency: "EUR", price_amount: 47, price_krw: 73320 });
    expect(byMarket.get("jp")).toMatchObject({ currency: "EUR", price_amount: 49, price_krw: 76440 });
  });

  it("market_country는 NULL이다 — 요청한 배송국가를 판매처 신고 국가로 적지 않는다", async () => {
    await runPriceCheck(smallableInput());
    const markets = supabaseRef.current!.rows.filter((r) => r.source_label === MARKET_PROBE_SOURCE_LABEL);
    expect(markets.map((r) => r.market_country)).toEqual([null, null, null, null]);
    // market_code(요청한 시장)와 market_country(판매처가 선언한 국가)는 끝까지
    // 다른 칸이다 — EUR이라고 FR을 적지도, country=KR이라고 KR을 적지도 않는다.
    expect(markets.every((r) => r.currency === "EUR")).toBe(true);
  });

  it("원가 판단 입력은 그대로다 — 시장 4행은 원가 근거에서 빠진다", async () => {
    await runPriceCheck(smallableInput());
    const costBasis = toRecords(supabaseRef.current!.rows).filter(isCostBasisOriginObservation);
    expect(costBasis).toHaveLength(1);
    expect(costBasis[0].sourceLabel).toBe("ORIGIN_FX");
    expect(costBasis[0].priceKrw).toBe(70200);
  });

  /**
   * GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — **한국 관측(€73)이
   * 원본가가 되는 경로가 없다.**
   *
   * Production DB 실측(430701, 최신 스냅샷, 2026-09-13 SELECT):
   *   ORIGIN_FX     market_code NULL  EUR 75  ₩116,742   ← 원본가 카드가 읽는 행
   *   MARKET_PROBE  fr                EUR 75  ₩116,742
   *   MARKET_PROBE  kr                EUR 73  ₩113,629
   *   MARKET_PROBE  us                EUR 79  ₩122,968
   *   MARKET_PROBE  jp                EUR 81  ₩126,081
   *
   * CEO §F 금지 조항: "가장 싼 시장을 자동으로 원본가로 선택". €73은 이 상품에서
   * 가장 싼 값이고, 그래서 하필 원본가 자리로 새기 가장 쉬운 값이다.
   */
  it("핵심 회귀: 430701의 kr 관측 €73은 원본가 후보에 들어오지 못한다", async () => {
    crawler.probeAdditionalMarkets.mockResolvedValue([
      smallableProbe("FR", 75, true),
      smallableProbe("KR", 73, true),
      smallableProbe("US", 79, true),
      smallableProbe("JP", 81, true),
    ]);
    await runPriceCheck({ ...smallableInput(), originalPriceAmount: 75 });

    const records = toRecords(supabaseRef.current!.rows);
    const costBasis = records.filter(isCostBasisOriginObservation);
    // 원가 근거는 정확히 한 행이고, 그 행은 FR로 고정된 원본가 조회의 결과다.
    expect(costBasis).toHaveLength(1);
    expect(costBasis[0].sourceLabel).toBe("ORIGIN_FX");
    expect(costBasis[0].priceAmount).toBe(75);
    // 다른 나라 값은 하나도 원가 근거에 없다 — €73도, 가장 비싼 €81도.
    expect(costBasis.map((r) => r.priceAmount)).not.toContain(73);
    expect(costBasis.map((r) => r.priceAmount)).not.toContain(81);
    // 그렇다고 €73이 사라지는 것도 아니다. 시장 관측으로 그대로 남아
    // 🌐 글로벌 시장 카드의 🇰🇷 줄(€73.00 ≈ ₩113,629)이 된다.
    const kr = records.find((r) => r.marketCode === "kr");
    expect(kr?.sourceLabel).toBe(MARKET_PROBE_SOURCE_LABEL);
    expect(kr?.priceAmount).toBe(73);
    expect(isCostBasisOriginObservation(kr!)).toBe(false);
  });

  it("KR 관측은 집계에서 한국 시장으로만 쓰인다 — FR/US/JP와 섞이지 않는다", async () => {
    await runPriceCheck(smallableInput());
    const summary = summarizeFrom(toRecords(supabaseRef.current!.rows), "PRIMARY", {
      analysisMarketCountry: DOMESTIC_ANALYSIS_MARKET_COUNTRY,
    });
    expect(summary.priceMarketBasis).toBe("ANALYSIS");
    expect(summary.priceMarketCode).toBe("kr");
    expect(summary.lowestPriceKrw).toBe(68640);
    expect(summary.highestPriceKrw).toBe(68640);
  });

  it("재고를 확인하지 못한 시장은 sold_out=NULL이다 — '판매중'으로 바꿔 적지 않는다", async () => {
    crawler.probeAdditionalMarkets.mockResolvedValue([smallableProbe("KR", 44, undefined)]);
    await runPriceCheck(smallableInput());
    const market = supabaseRef.current!.rows.find((r) => r.source_label === MARKET_PROBE_SOURCE_LABEL)!;
    expect(market.sold_out).toBeNull();
  });

  it("같은 날 다시 확인해도 시장 4행은 한 번씩만 쌓인다", async () => {
    await runPriceCheck(smallableInput());
    await runPriceCheck(smallableInput());
    const markets = supabaseRef.current!.rows.filter((r) => r.source_label === MARKET_PROBE_SOURCE_LABEL);
    expect(markets.map((r) => r.market_code).sort()).toEqual(["fr", "jp", "kr", "us"]);
  });

  it("등록되지 않은 사이트는 확장 조회를 시도조차 하지 않는다(HTTP 요청 0건)", async () => {
    crawler.supportsSiteMarketProbe.mockReturnValue(false);
    const result = await runPriceCheck({
      snapshotId: "snap-unknown",
      sourceUrl: "https://unknown-shop.example/p/1",
      originalPriceAmount: 45,
      originalCurrency: "EUR",
    });
    expect(result.status).toBe("SUCCESS");
    expect(crawler.probeAdditionalMarkets).not.toHaveBeenCalled();
    expect(supabaseRef.current!.rows).toHaveLength(1);
  });
});
