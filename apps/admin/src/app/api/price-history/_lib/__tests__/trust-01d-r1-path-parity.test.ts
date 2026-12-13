/**
 * ════════════════════════════════════════════════════════════════════════════
 * TRUST-01D-R1 — **영속 링크와 일시 후보가 «같은» 국내 시장가 자격 정책을 쓴다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 01D 1차 구현은 일시 후보에서 **미등록 도메인을 통과**시켰다(fail-open) — CPO 반려.
 * 🟢 이 파일은 소스 문자열이 아니라 **운영 `computeMarketIntelligence` 를 실제로 호출** 해서
 *    두 경로의 결과를 비교한다. DB 는 메모리 위의 가짜 표(쓰기는 기록만)이고,
 *    외부 `fetch` 는 **차단**(호출 수 0 을 단언)한다.
 *
 * 한 시나리오 = 같은 판매처를 ⒜ 영속 링크(관측 1행) ⒝ 일시 후보(국내 KR · KRW) 로 각각 넣고
 * 국내 시장가에 들어갔는지 본다. 두 경로의 판정이 **항상 같아야** 한다.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let registryReadFails = false;
const writes: string[] = [];

function fakeQuery(table: string) {
  const preds: Array<(r: Row) => boolean> = [];
  let orderBy: { col: string; asc: boolean } | null = null;
  let lim: number | null = null;
  let single: "" | "maybe" | "single" = "";
  let isWrite = false;
  let selectCols = "*";
  const api: Record<string, unknown> = {
    select(c?: string) {
      if (c) selectCols = c;
      return api;
    },
    eq(c: string, v: unknown) {
      preds.push((r) => r[c] === v);
      return api;
    },
    neq(c: string, v: unknown) {
      preds.push((r) => r[c] !== v);
      return api;
    },
    in(c: string, vs: unknown[]) {
      preds.push((r) => vs.includes(r[c]));
      return api;
    },
    is(c: string, v: unknown) {
      preds.push((r) => (r[c] ?? null) === v);
      return api;
    },
    not() {
      return api;
    },
    gte() {
      return api;
    },
    lte() {
      return api;
    },
    gt() {
      return api;
    },
    lt() {
      return api;
    },
    or() {
      return api;
    },
    order(col: string, o?: { ascending?: boolean }) {
      orderBy = { col, asc: o?.ascending !== false };
      return api;
    },
    limit(n: number) {
      lim = n;
      return api;
    },
    maybeSingle() {
      single = "maybe";
      return api;
    },
    single() {
      single = "single";
      return api;
    },
    insert() {
      isWrite = true;
      writes.push(`insert ${table}`);
      return api;
    },
    upsert() {
      isWrite = true;
      writes.push(`upsert ${table}`);
      return api;
    },
    delete() {
      isWrite = true;
      writes.push(`delete ${table}`);
      return api;
    },
    /** getSnapshot 은 `update(last_opened_at).select().single()` 로 읽는다 — 갱신은 기록만 한다. */
    update() {
      writes.push(`update ${table}`);
      return api;
    },
    then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
      return Promise.resolve()
        .then(() => {
          if (isWrite) return { data: null, error: null };
          if (
            table === "domestic_price_sources" &&
            registryReadFails &&
            selectCols.includes("seller_type")
          ) {
            return { data: null, error: { message: "simulated registry failure" } };
          }
          let rows = (tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
          if (orderBy) {
            const { col, asc } = orderBy;
            rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
          }
          if (lim != null) rows = rows.slice(0, lim);
          if (single) {
            return {
              data: rows[0] ?? null,
              error: single === "single" && !rows[0] ? { message: "no rows" } : null,
            };
          }
          return { data: rows, error: null };
        })
        .then(res, rej);
    },
  };
  return api;
}

vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => ({ from: (t: string) => fakeQuery(t) }),
}));

const fetchCalls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown) => {
  fetchCalls.push(String(input));
  throw new Error("외부 호출 차단(TRUST-01D-R1 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { computeMarketIntelligence } = await import("../market-intelligence");

const WS = "00000000-0000-4000-8000-0000000000aa";
const SNAP = "00000000-0000-4000-8000-0000000000bb";
const SRC = "00000000-0000-4000-8000-0000000000cc";
const DOMAIN = "seller-test.co.kr";

interface Registry {
  seller_type: string;
  source_type: string;
  enabled: boolean;
}

function seed(registry: Registry | null) {
  for (const k of Object.keys(tables)) delete tables[k];
  writes.length = 0;
  tables.product_snapshots = [
    {
      id: SNAP,
      workspace_id: WS,
      source_url: "https://brand.example.com/products/x",
      title: "Test Tee",
      thumbnail_url: null,
      status: "IN_PROGRESS",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
      last_opened_at: null,
      job_key: null,
      product_id: null,
      workspace: {
        canonicalProduct: {
          sourceUrl: "https://brand.example.com/products/x",
          title: { value: "Test Tee", source: "ORIGINAL" },
          brand: { value: "TestBrand", source: "ORIGINAL" },
          price: { value: { amount: 50, currency: "EUR" }, source: "ORIGINAL" },
        },
      },
    },
  ];
  tables.domestic_price_sources = registry
    ? [
        {
          id: SRC,
          name: "테스트 판매처",
          domain: DOMAIN,
          url: `https://${DOMAIN}`,
          currency: "KRW",
          category_scope: ["KIDS_FASHION"],
          priority: "P1",
          collection_strategy: "AUTO_SCRAPE",
          status: "ACTIVE",
          workspace_id: null,
          ...registry,
        },
      ]
    : [];
  tables.exchange_rates = [{ currency: "EUR", rate: 1500, fetched_at: "2026-12-01" }];
}

function seedPersistedLink() {
  tables.domestic_product_links = [
    {
      id: "00000000-0000-4000-8000-0000000000dd",
      snapshot_id: SNAP,
      source_id: SRC,
      external_url: `https://${DOMAIN}/product/1`,
      external_product_id: "1",
      match_type: "EXACT",
      match_confidence: 0.9,
      match_reasons: [],
      verified: false,
      status: "ACTIVE",
      match_truth: "EXACT_IDENTIFIER",
      cross_seller_verdict: "SAME",
      aggregation_basis: "CODE_CONFIRMED",
      aggregation_basis_source: "JUDGEMENT_EVIDENCE",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];
  tables.price_observations = [
    {
      id: "00000000-0000-4000-8000-0000000000ee",
      snapshot_id: SNAP,
      source: "DOMESTIC_SHOP",
      source_label: "테스트 판매처",
      source_product_url: `https://${DOMAIN}/product/1`,
      source_ref_id: SRC,
      currency: "KRW",
      price_amount: 88000,
      price_krw: 88000,
      shipping_cost_amount: null,
      tax_amount: null,
      exchange_rate: null,
      sold_out: false,
      market_code: null,
      market_country: null,
      checked_at: "2026-12-10T00:00:00Z",
      created_at: "2026-12-10T00:00:00Z",
    },
  ];
}

function transient(domain: string, market: "KR" | "OVERSEAS", currency = market === "KR" ? "KRW" : "EUR") {
  const amount = market === "KR" ? 77000 : 45;
  return {
    source: "SELLER_URL",
    domain,
    title: "Test Tee",
    discoveredUrl: `https://${domain}/p/${market}`,
    market,
    basis: market === "KR" ? "KR_TLD" : "FOREIGN_CURRENCY",
    priceAmount: amount,
    priceCurrency: currency,
    priceKrw: currency === "KRW" ? amount : null,
    priceStatus: "VERIFIED_CURRENT",
    priceTier: "EXACT",
    matchTruth: "EXACT_IDENTIFIER",
    crossSellerVerdict: "SAME",
    crossSellerBlockers: [],
    domesticAggregationBasis: "CODE_CONFIRMED",
    soldOut: null,
  } as never;
}

async function runPersisted(registry: Registry | null) {
  seed(registry);
  seedPersistedLink();
  const r = (await computeMarketIntelligence(SNAP, WS, null)) as Record<string, any>;
  expect(r).not.toBeNull();
  return {
    included: (r.domesticCompetition?.sellerCount ?? 0) > 0,
    reason: r.domesticLinkAggregation.excludedBySourceEligibilityReason as Record<string, number>,
  };
}

async function runTransient(registry: Registry | null, domain = DOMAIN) {
  seed(registry);
  const r = (await computeMarketIntelligence(SNAP, WS, [transient(domain, "KR")])) as Record<string, any>;
  expect(r).not.toBeNull();
  return {
    included: r.geminiPricedCount.domesticAggregationEligible > 0,
    reason: r.geminiPricedCount.domesticAggregationExcludedBySourceEligibilityReason as Record<string, number>,
  };
}

const DOMESTIC: Registry = { seller_type: "DOMESTIC", source_type: "RETAILER", enabled: true };

beforeEach(() => {
  registryReadFails = false;
});

describe("R1 — 두 경로 동일성 (운영 computeMarketIntelligence 실호출)", () => {
  it("R1-0 대조: 정상 국내 판매처는 두 경로 «모두» 국내 시장가에 들어간다", async () => {
    const p = await runPersisted(DOMESTIC);
    const t = await runTransient(DOMESTIC);
    expect(p.included).toBe(true);
    expect(t.included).toBe(true);
  });

  it("R1-1 영속 링크: 등록부 미확인 판매처는 제외된다(NOT_REGISTERED)", async () => {
    const p = await runPersisted(null);
    expect(p.included).toBe(false);
    expect(p.reason.NOT_REGISTERED).toBe(1);
  });

  it("R1-2 일시 후보: 등록부 미확인 판매처는 제외된다(NOT_REGISTERED)", async () => {
    const t = await runTransient(null);
    expect(t.included).toBe(false);
    expect(t.reason.NOT_REGISTERED).toBe(1);
  });

  it("R1-3 GLOBAL(seller_type) · GLOBAL(source_type) — 두 경로 판정이 같다", async () => {
    for (const reg of [
      { seller_type: "GLOBAL", source_type: "RETAILER", enabled: true },
      { seller_type: "DOMESTIC", source_type: "GLOBAL", enabled: true },
    ]) {
      const p = await runPersisted(reg);
      const t = await runTransient(reg);
      expect([p.included, t.included]).toEqual([false, false]);
      expect([p.reason.GLOBAL, t.reason.GLOBAL]).toEqual([1, 1]);
    }
  });

  it("R1-4 비활성(enabled=false) — 두 경로 판정이 같다", async () => {
    const reg = { seller_type: "DOMESTIC", source_type: "RETAILER", enabled: false };
    const p = await runPersisted(reg);
    const t = await runTransient(reg);
    expect([p.included, t.included]).toEqual([false, false]);
    expect([p.reason.DISABLED, t.reason.DISABLED]).toEqual([1, 1]);
  });

  it("R1-5 정상 국내 판매처 — 두 경로 판정이 같다(제외 사유 0)", async () => {
    const p = await runPersisted(DOMESTIC);
    const t = await runTransient(DOMESTIC);
    expect([p.included, t.included]).toEqual([true, true]);
    expect(p.reason).toEqual({});
    expect(t.reason).toEqual({});
  });

  it("R1-6 일시 후보로 GLOBAL 판매처가 재진입하지 못한다(www·대소문자 변형 포함)", async () => {
    const reg = { seller_type: "GLOBAL", source_type: "GLOBAL", enabled: false };
    const t = await runTransient(reg, `WWW.${DOMAIN.toUpperCase()}`);
    expect(t.included).toBe(false);
    expect(t.reason.GLOBAL).toBe(1);
  });

  it("R1-7 일시 후보로 미등록 도메인이 재진입하지 못한다(등록부에 다른 정상 판매처가 있어도)", async () => {
    const t = await runTransient(DOMESTIC, "unregistered-shop.co.kr");
    expect(t.included).toBe(false);
    expect(t.reason.NOT_REGISTERED).toBe(1);
  });

  it("R1-8 등록부 «조회 실패» 는 «미등록» 과 구분되고, 두 경로 모두 국내 판매처로 취급하지 않는다", async () => {
    registryReadFails = true;
    const p = await runPersisted(DOMESTIC);
    const t = await runTransient(DOMESTIC);
    expect([p.included, t.included]).toEqual([false, false]);
    expect([p.reason.REGISTRY_UNAVAILABLE, t.reason.REGISTRY_UNAVAILABLE]).toEqual([1, 1]);
    expect(p.reason.NOT_REGISTERED).toBeUndefined();
    expect(t.reason.NOT_REGISTERED).toBeUndefined();
  });
});

describe("R1 — 해외 경로 불변", () => {
  it("R1-9 해외 시장 축: GLOBAL·미등록 판매처의 해외 후보 가격은 그대로 해외 참고가격에 남는다", async () => {
    for (const reg of [null, { seller_type: "GLOBAL", source_type: "GLOBAL", enabled: false }]) {
      seed(reg);
      const r = (await computeMarketIntelligence(SNAP, WS, [transient(DOMAIN, "OVERSEAS")])) as Record<string, any>;
      expect(r.geminiPricedCount.overseas).toBe(1);
      expect(JSON.stringify(r.candidateOverseasPrice)).toContain("EUR");
      expect(r.geminiPricedCount.domesticAggregationExcludedBySourceEligibility).toBe(0);
    }
  });

  it("R1-10 해외 원가(SELLER_ORIGIN) 경로: 등록부 상태와 무관하게 원가가 같다", async () => {
    const costs: unknown[] = [];
    for (const reg of [DOMESTIC, null, { seller_type: "GLOBAL", source_type: "GLOBAL", enabled: false }]) {
      seed(reg);
      tables.price_observations = [
        {
          id: "00000000-0000-4000-8000-0000000000f1",
          snapshot_id: SNAP,
          source: "SELLER_ORIGIN",
          source_label: "ORIGIN_FX",
          source_product_url: "https://brand.example.com/products/x",
          source_ref_id: null,
          currency: "EUR",
          price_amount: 50,
          price_krw: 75000,
          exchange_rate: 1500,
          shipping_cost_amount: null,
          tax_amount: null,
          sold_out: false,
          market_code: "",
          market_country: null,
          checked_at: "2026-12-10T00:00:00Z",
          created_at: "2026-12-10T00:00:00Z",
        },
      ];
      registryReadFails = reg === null;
      const r = (await computeMarketIntelligence(SNAP, WS, null)) as Record<string, any>;
      /** 🔴 동어반복 방지 — 원가가 «실제로 계산된» 상태에서 비교한다(null 끼리 같다로 통과하지 않는다). */
      expect(r.currentPrice.costPriceKrw).toBe(75000);
      expect(r.priceHistory.origin.records).toHaveLength(1);
      costs.push(JSON.stringify([r.currentPrice, r.cost, r.priceHistory.origin.records]));
    }
    expect(new Set(costs).size).toBe(1);
  });
});

describe("R1 — 안전", () => {
  it("R1-11 외부 fetch 0 · DB 쓰기는 기록만(스냅샷 열람 시각 · 환율 캐시 외 0)", () => {
    expect(fetchCalls.filter((u) => !u.includes("api.frankfurter.dev"))).toEqual([]);
    const unexpected = writes.filter((w) => w !== "update product_snapshots" && w !== "upsert exchange_rates");
    expect(unexpected).toEqual([]);
  });
});
