/**
 * 🔵 KR-BUYER-PRICE-COST-ISOLATION-01(CPO 결정 2026-12-28 · PR#93 후속)
 * 「한국 가격을 알아냈다고 해외 소싱 원가를 알아낸 것은 아니다.」
 *
 * 한국 구매자 표시 가격(Shopify `?country=KR` · `/en-kr/` · 라벨 KR_MARKET / MARKET_PROBE)이
 * MI 원가·마진·순이익·권장가 계산 경로에 들어가지 않음을 운영 computeMarketIntelligence 실호출로 잠근다.
 * Houseofkids/Liewood 모양: 원본 요청 `?country=DK` → DKK → 상점 통화 EUR 검증이 거부 → 원가 미확정.
 * 하니스: human-same-rescue-02-mi 와 같은 가짜 DB(외부 호출 0 · DB 쓰기 0).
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
  throw new Error("외부 호출 차단(HUMAN-SAME-RESCUE-01 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { computeMarketIntelligence } = await import("../market-intelligence");
import { readFileSync } from "node:fs";
import path from "node:path";
/** 🔴 「지금」 고정 — 신선도 계약이 날짜에 따라 흔들리면 그 계약은 거짓이다. */
const NOW = new Date("2026-12-24T00:00:00Z");
const daysAgo = (d: number, extraMs = 0) => new Date(NOW.getTime() - d * 86_400_000 - extraMs).toISOString();

const WS = "00000000-0000-4000-8000-0000000000aa";
const SNAP = "00000000-0000-4000-8000-0000000000bb";
const SRC = "00000000-0000-4000-8000-0000000000cc";
const SRC2 = "00000000-0000-4000-8000-0000000000c2";
const DOMAIN = "seller-test.co.kr";
const DOMAIN2 = "seller-two.co.kr";
const UNREG = "unregistered-shop.co.kr";

function source(id: string, domain: string, name: string) {
  return {
    id,
    name,
    domain,
    url: `https://${domain}`,
    currency: "KRW",
    category_scope: ["KIDS_FASHION"],
    priority: "P1",
    collection_strategy: "AUTO_SCRAPE",
    status: "ACTIVE",
    workspace_id: null,
    seller_type: "DOMESTIC",
    source_type: "RETAILER",
    enabled: true,
  };
}

function seed() {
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
  tables.domestic_price_sources = [source(SRC, DOMAIN, "테스트 판매처"), source(SRC2, DOMAIN2, "두번째 판매처")];
  tables.exchange_rates = [
    { currency: "EUR", rate: 1500, fetched_at: "2026-12-01" },
    { currency: "GBP", rate: 1800, fetched_at: "2026-12-01" },
  ];
  tables.domestic_product_links = [];
  tables.price_observations = [];
}



const KR_URL = `https://${DOMAIN}/p/KR`;

/** candidate_reviews 저장 행 — 국내(KR) 후보(운영 칸 이름 그대로). */
function krReview(o: {
  url?: string;
  domain?: string;
  amount?: number | null;
  tier?: string | null;
  human?: string | null;
  verdict?: string | null;
  truth?: string | null;
  seen?: string;
  market?: string;
  currency?: string;
}) {
  const domain = o.domain ?? DOMAIN;
  (tables.candidate_reviews ??= []).push({
    id: `cr-${tables.candidate_reviews?.length ?? 0}`,
    workspace_id: WS,
    snapshot_id: SNAP,
    origin_code: null,
    candidate_url: o.url ?? `https://${domain}/p/KR`,
    candidate_domain: domain,
    candidate_title: "Test Tee",
    image_url: null,
    price_amount: o.amount === undefined ? 88000 : o.amount,
    price_currency: o.currency ?? "KRW",
    market: o.market ?? "KR",
    system_verdict: o.verdict === undefined ? "SAME" : o.verdict,
    match_truth: o.truth === undefined ? "STRONG_IDENTIFIER" : o.truth,
    price_tier: o.tier === undefined ? "EXACT" : o.tier,
    blockers: [],
    human_verdict: o.human === undefined ? "DIFFERENT" : o.human,
    human_note: null,
    source: "SELLER_URL",
    first_seen_at: o.seen ?? daysAgo(3),
    last_seen_at: o.seen ?? daysAgo(3),
    reviewed_at: o.human ? daysAgo(2) : null,
    price_status: "VERIFIED_CURRENT",
    sold_out: false,
    match_reasons: [],
    candidate_sizes: null,
    stock_evidence: null,
  });
}

/** 이번 분석(POST) 국내 후보 — 생산자(sink)가 싣는 칸 그대로(POST provenance 가 낸 근거 포함). */
function krLive(o: { different?: boolean; amount?: number; domain?: string } = {}) {
  const domain = o.domain ?? DOMAIN;
  return {
    source: "SELLER_URL",
    domain,
    title: "Test Tee",
    discoveredUrl: `https://${domain}/p/KR`,
    market: "KR",
    basis: "KR_TLD",
    priceAmount: o.amount ?? 88000,
    priceCurrency: "KRW",
    priceKrw: o.amount ?? 88000,
    priceStatus: "VERIFIED_CURRENT",
    priceTier: "EXACT",
    matchTruth: "STRONG_IDENTIFIER",
    crossSellerVerdict: "SAME",
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    ceoConfirmedDifferent: o.different ?? false,
    ceoConfirmedSame: false,
    domesticAggregationBasis: o.different ? "SELLER_DIFFERENT" : "CODE_CONFIRMED",
    soldOut: false,
  };
}

async function getRun() {
  return (await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true })) as Record<string, any>;
}
async function postRun(evidence: unknown[]) {
  return (await computeMarketIntelligence(SNAP, WS, evidence as never)) as Record<string, any>;
}

beforeEach(() => {
  registryReadFails = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  seed();
});
afterAll(() => {
  vi.useRealTimers();
});

function hk(observations: Row[]) {
  const snap = tables.product_snapshots[0] as Row & { workspace: Record<string, any> };
  snap.source_url = "https://houseofkids.com/products/mp-denmark-julia-socks-cream";
  snap.workspace.canonicalProduct.sourceUrl = snap.source_url;
  snap.workspace.canonicalProduct.price = { value: { amount: 0, currency: "" }, source: "ORIGINAL" };
  tables.price_observations = observations;
}
function obs(o: Partial<Row>): Row {
  return {
    id: `po-${Math.random()}`,
    snapshot_id: SNAP,
    source: "SELLER_ORIGIN",
    source_label: null,
    source_product_url: "https://houseofkids.com/products/mp-denmark-julia-socks-cream.json?country=KR",
    currency: "EUR",
    price_amount: 4.79,
    shipping_cost_amount: null,
    tax_amount: null,
    exchange_rate: 1500,
    price_krw: 7185,
    checked_at: daysAgo(1),
    created_at: daysAgo(1),
    source_ref_id: null,
    sale_price_krw: null,
    original_price_krw: null,
    sold_out: false,
    market_code: "kr",
    market_country: "DK",
    shipping_policy_status: null,
    shipping_policy_note: null,
    ...o,
  };
}

const costOf = (r: Record<string, any>) => ({
  cost: r.cost ?? null,
  costPriceKrw: r.currentPrice?.costPriceKrw ?? null,
  costBasis: r.currentPrice?.costBasis ?? null,
  margin: r.margin ?? null,
});

describe("K — 한국 구매자 표시 가격은 원가가 아니다", () => {
  it("K-0 CONTROL — 검증된 원본가(ORIGIN_FX) 행은 원가가 된다(하니스가 원가를 만들 수 있다는 증거)", async () => {
    hk([obs({ source_label: "ORIGIN_FX", market_code: null, source_product_url: "https://houseofkids.com/products/x.json?country=DK" })]);
    const r = await getRun();
    expect(costOf(r).costPriceKrw).toBe(7185);
    expect(costOf(r).costBasis).toBe("ORIGIN_FX");
  });
  it("K-1 KR_MARKET(한국 표시가 · EUR 4.79)만 있으면 원가·마진 미확정", async () => {
    hk([obs({ source_label: "KR_MARKET" })]);
    const r = await getRun();
    expect(costOf(r)).toEqual({ cost: null, costPriceKrw: null, costBasis: null, margin: null });
    expect(r.currentPrice.costUnresolvedReason).toBe("SOURCE_PRICE_NOT_VERIFIED");
  });
  it("K-2 MARKET_PROBE kr(추가 시장 관측)만 있어도 원가·마진 미확정", async () => {
    hk([obs({ source_label: "MARKET_PROBE" })]);
    const r = await getRun();
    expect(costOf(r)).toEqual({ cost: null, costPriceKrw: null, costBasis: null, margin: null });
  });
  it("K-3 원가 미확정 상품은 판매 추천을 받지 않는다", async () => {
    hk([obs({ source_label: "KR_MARKET" }), obs({ source_label: "MARKET_PROBE", market_code: "de", price_amount: 5.99, price_krw: 8985 })]);
    const r = await getRun();
    expect(r.recommendation ?? null).toBeNull();
    const fv = r.sellerDecision?.finalVerdict ?? null;
    expect(fv).not.toBe("RECOMMENDED");
  });
  it("K-4 한국 표시가 행은 지우거나 고치지 않는다(관측 보존 · DB 쓰기 0)", async () => {
    hk([obs({ source_label: "KR_MARKET" })]);
    await getRun();
    expect(writes.filter((w) => /price_observations/.test(w))).toEqual([]);
  });
});

describe("U — 원가 시계열 선택기(소유 함수 직접)", () => {
  it("U-1 KR_MARKET·MARKET_PROBE 는 외화(EUR)여도 원가 후보에서 빠진다", async () => {
    const { selectCostBasisOriginObservations } = await import("../price-observations");
    const rows = [
      { sourceLabel: "KR_MARKET", currency: "EUR" },
      { sourceLabel: "MARKET_PROBE", currency: "EUR" },
    ];
    expect(selectCostBasisOriginObservations(rows)).toEqual([]);
    expect(selectCostBasisOriginObservations([...rows, { sourceLabel: "ORIGIN_FX", currency: "EUR" }])).toEqual([
      { sourceLabel: "ORIGIN_FX", currency: "EUR" },
    ]);
  });
});
