/**
 * 🔵 READONLY-VERIFY-01(CPO 승인 범위 · P0 Production 읽기 전용 검증) — `?verify=readonly` 는 DB 쓰기 0.
 *
 * 대시보드 판정 경로(computeMarketIntelligence · readOnlySnapshot)는 조회 중에 캐시를 저장한다:
 *   ⒜ 실시간 환율 → exchange_rates   ⒝ 검색 관심도 → market_signal_cache
 * 🔴 외부 응답이 «성공» 해야 그 저장이 일어난다 — 그래서 성공 응답을 돌려주는 가짜 fetch 로 잰다(대조군 필수).
 *   V-0 대조군: 기본 모드는 두 캐시를 저장한다(이 하니스가 쓰기를 «볼 수 있다» 는 증거)
 *   V-1 검증 모드: 쓰기 0 · V-2 판정 값은 두 모드가 같다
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
  const url = String(input);
  fetchCalls.push(url);
  if (url.includes("frankfurter")) {
    return new Response(JSON.stringify({ date: "2026-12-24", rates: { KRW: 1500, USD: 1.05, GBP: 0.84, JPY: 160, SEK: 11, CNY: 7.6, HKD: 8.2, AUD: 1.6, CAD: 1.45, CHF: 0.93, DKK: 7.46 } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ results: [{ data: [{ period: "2026-12-01", ratio: 42 }] }] }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});
process.env.NAVER_DATALAB_CLIENT_ID = "test-id";
process.env.NAVER_DATALAB_CLIENT_SECRET = "test-secret";

const { computeMarketIntelligence } = await import("../market-intelligence");
const { isReadonlyVerify, withReadonlyVerify } = await import("@/lib/readonly-verify");
const NOW = new Date("2026-12-24T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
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




function reset() {
  seed();
  tables.market_signal_cache = [];
  tables.price_observations = [
    { id: "po-1", snapshot_id: SNAP, source: "SELLER_ORIGIN", source_label: "ORIGIN_FX", price: 50, currency: "EUR", price_krw: 75000, sold_out: false, checked_at: daysAgo(1), created_at: daysAgo(1), market_code: "", market_country: "DE", source_product_url: "https://brand.example.com/products/x.json" },
  ];
}
beforeEach(reset);

describe("READONLY-VERIFY-01", () => {
  it("V-0 대조군 — 기본 모드는 환율·검색 관심도 캐시를 저장한다(쓰기가 «보이는» 하니스)", async () => {
    await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true, readOnlySnapshot: true });
    expect(writes).toContain("upsert exchange_rates");
    expect(writes).toContain("upsert market_signal_cache");
  });
  it("V-1 🔴 검증 모드(persistCaches:false) — DB 쓰기 0", async () => {
    await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true, readOnlySnapshot: true, persistCaches: false });
    expect(writes).toEqual([]);
  });
  it("V-2 판정 값은 두 모드가 같다(저장만 건너뛴다)", async () => {
    const a = await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true, readOnlySnapshot: true });
    reset();
    const b = await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true, readOnlySnapshot: true, persistCaches: false });
    expect(b?.sellerDecision.finalVerdict).toBe(a?.sellerDecision.finalVerdict);
    expect(b?.representativeVerdict?.code).toBe(a?.representativeVerdict?.code);
    expect(b?.fx).toEqual(a?.fx);
  });
  it("V-3 표시는 정확히 verify=readonly 일 때만 켜진다", () => {
    expect(isReadonlyVerify(new Request("https://x.test/api/dashboard/sell-verdict/1?verify=readonly"))).toBe(true);
    expect(isReadonlyVerify(new Request("https://x.test/api/dashboard/sell-verdict/1"))).toBe(false);
    expect(isReadonlyVerify(new Request("https://x.test/api/dashboard/sell-verdict/1?verify=other"))).toBe(false);
    expect(withReadonlyVerify("/api/dashboard/readiness?limit=20", "?verify=readonly")).toBe("/api/dashboard/readiness?limit=20&verify=readonly");
    expect(withReadonlyVerify("/api/dashboard/sell-verdict/1", "")).toBe("/api/dashboard/sell-verdict/1");
  });
});
