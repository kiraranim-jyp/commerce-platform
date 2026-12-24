/**
 * 🔵🔵 MI-COST-FRESHNESS-FALLBACK-02(CPO 지시 · CEO 결정 A 연장) — 스냅샷 저장가 원가에도 같은 30일 기준.
 * 관측 기록이 없으면 저장가로 원가를 만들던 경로가 날짜를 보지 않았다(Production 실측 93일 GBP 119).
 * 하니스: 운영 computeMarketIntelligence 를 가짜 DB 로 실호출(identity-mi-consistency-01 과 같은 방식 · 외부 호출 0).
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
    /** 🔵 `a.eq.x,b.eq.y` 모양만 해석한다(listCeoJudgmentsForReuse 가 쓰는 OR 축). */
    or(expr: string) {
      const alts = expr.split(",").map((p) => {
        const [col, op, ...rest] = p.split(".");
        const val = rest.join(".");
        return (r: Row) => op === "eq" && String(r[col] ?? "") === val;
      });
      preds.push((r) => alts.some((f) => f(r)));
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
  throw new Error("외부 호출 차단(IDENTITY-MI-CONSISTENCY-01 테스트)");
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





import { isOriginPriceFresh, resolveOriginCostQuote, staticSnapshotPriceObservedAt } from "../price-observations";

function setSnapshot(o: { createdDaysAgo: number; source?: string; createdAt?: string | null }) {
  const s = tables.product_snapshots[0] as any;
  s.created_at = o.createdAt === undefined ? daysAgo(o.createdDaysAgo) : o.createdAt;
  s.workspace.canonicalProduct.price = { value: { amount: 119, currency: "GBP" }, source: o.source ?? "ORIGINAL" };
  s.workspace.canonicalProduct.priceValidity = "VALID";
}
function originObs(o: { daysAgo: number; soldOut?: boolean | null; amount?: number }) {
  tables.price_observations.push({
    id: `po-${tables.price_observations.length}`,
    snapshot_id: SNAP,
    source: "SELLER_ORIGIN",
    source_label: null,
    shop_name: null,
    url: "https://brand.example.com/products/x",
    currency: "GBP",
    price_amount: o.amount ?? 100,
    price_krw: (o.amount ?? 100) * 1800,
    sale_price_krw: null,
    exchange_rate: 1800,
    sold_out: o.soldOut ?? false,
    checked_at: daysAgo(o.daysAgo),
  });
}
async function get() {
  return (await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true })) as Record<string, any>;
}

describe("MI-COST-FRESHNESS-FALLBACK-02 — 스냅샷 저장가 신선도", () => {
  beforeEach(() => {
    seed();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  it.each([29, 30])("저장가 관측 %i일 → 현재 원가로 사용(STATIC_SNAPSHOT)", async (d) => {
    setSnapshot({ createdDaysAgo: d });
    const r = await get();
    expect(r.costSource).toBe("STATIC_SNAPSHOT");
    expect(r.currentPrice.costUnresolvedReason).toBeNull();
    expect(r.currentPrice.staleOriginReference).toBeNull();
  });

  it.each([31, 93])("저장가 관측 %i일 → 현재 원가 제외 · 과거 참고가 보존", async (d) => {
    setSnapshot({ createdDaysAgo: d });
    const r = await get();
    expect(r.costSource).toBeNull();
    expect(r.cost).toBeNull();
    expect(r.margin).toBeNull();
    expect(r.currentPrice.costPriceKrw).toBeNull();
    expect(r.currentPrice.costUnresolvedReason).toBe("SOURCE_PRICE_STALE");
    expect(r.currentPrice.costInput).toBeNull();
    expect(r.currentPrice.staleOriginReference).toEqual({ amount: 119, currency: "GBP", observedAt: daysAgo(d) });
    expect(r.recommendation?.minimumPrice ?? null).toBeNull();
    expect(r.recommendation?.targetPrice ?? null).toBeNull();
    expect(r.recommendation?.recommendedPrice ?? null).toBeNull();
    expect(r.sellerFacingVerdict?.code).not.toBe("RECOMMENDED");
  });

  it("관측 시각을 알 수 없으면(셀러 수정 가격) 현재 원가가 아니다", async () => {
    setSnapshot({ createdDaysAgo: 1, source: "USER_EDITED" });
    const r = await get();
    expect(r.currentPrice.costUnresolvedReason).toBe("SOURCE_PRICE_STALE");
    expect(r.cost).toBeNull();
  });

  it("최신 원본 관측이 있으면 관측이 우선(저장가 날짜와 무관)", async () => {
    setSnapshot({ createdDaysAgo: 93 });
    originObs({ daysAgo: 2, amount: 100 });
    const r = await get();
    expect(["LATEST_PRICE", "LATEST_SALE"]).toContain(r.costSource);
    expect(r.currentPrice.costUnresolvedReason).toBeNull();
    expect(r.currentPrice.costInput).toMatchObject({ amount: 100, currency: "GBP" });
  });

  it("최신 원본 관측이 품절이면 저장가로 대체하지 않는다(저장가가 신선해도)", async () => {
    setSnapshot({ createdDaysAgo: 1 });
    originObs({ daysAgo: 2, soldOut: true });
    const r = await get();
    expect(r.currentPrice.costUnresolvedReason).toBe("SOURCE_SOLD_OUT");
    expect(r.cost).toBeNull();
  });

  it("재고 UNKNOWN(soldOut null)은 품절이 아니다 — 신선하면 원가로 쓴다", async () => {
    setSnapshot({ createdDaysAgo: 93 });
    originObs({ daysAgo: 2, soldOut: null, amount: 100 });
    const r = await get();
    expect(r.currentPrice.costUnresolvedReason).toBeNull();
    expect(r.currentPrice.costInput).toMatchObject({ amount: 100 });
  });

  it("원본 관측 31일 → 저장가로 넘어가지 않고 STALE(기존 FRESHNESS-01 동작)", async () => {
    setSnapshot({ createdDaysAgo: 1 });
    originObs({ daysAgo: 31, amount: 100 });
    const r = await get();
    expect(r.currentPrice.costUnresolvedReason).toBe("SOURCE_PRICE_STALE");
    expect(r.cost).toBeNull();
    expect(r.currentPrice.staleOriginReference).toMatchObject({ amount: 100, currency: "GBP" });
  });

  it("도착원가 = 원가 × 분석 시점 환율 + 배송비(신선한 관측 · 회귀)", async () => {
    setSnapshot({ createdDaysAgo: 93 });
    originObs({ daysAgo: 2, amount: 100 });
    const r = await get();
    const ci = r.currentPrice.costInput;
    if (r.cost) expect(r.cost.landedCostKrw).toBe(Math.round(ci.amount * ci.exchangeRate) + (ci.shippingKrw ?? 0));
    expect(r.currentPrice.costPriceKrw).toBe(Math.round(100 * ci.exchangeRate));
  });
});

describe("MI-COST-FRESHNESS-FALLBACK-02 — 술어 단일화", () => {
  it("두 경로가 같은 술어를 쓴다", () => {
    const now = NOW.getTime();
    expect(isOriginPriceFresh(daysAgo(30), now)).toBe(true);
    expect(isOriginPriceFresh(daysAgo(30, 1000), now)).toBe(false);
    expect(isOriginPriceFresh(null, now)).toBe(false);
    expect(isOriginPriceFresh("not-a-date", now)).toBe(false);
    const q = (d: number) =>
      resolveOriginCostQuote(
        [{ soldOut: false, currency: "GBP", priceAmount: 1, priceKrw: 1800, salePriceKrw: null, exchangeRate: 1800, checkedAt: daysAgo(d) }],
        { GBP: 1800 },
        now,
      ).status;
    expect(q(30)).toBe("ELIGIBLE");
    expect(q(31)).toBe("STALE");
  });
  it("저장가 관측 시각 — ORIGINAL 만 생성 시각 · 그 외 null", () => {
    expect(staticSnapshotPriceObservedAt("ORIGINAL", "2026-09-22T00:00:00Z")).toBe("2026-09-22T00:00:00Z");
    expect(staticSnapshotPriceObservedAt("USER_EDITED", "2026-09-22T00:00:00Z")).toBeNull();
    expect(staticSnapshotPriceObservedAt("ORIGINAL", null)).toBeNull();
  });
  it("MI 소스 — 저장가 경로가 같은 술어를 쓰고 updated_at 을 쓰지 않는다", () => {
    const src = readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8");
    expect(src).toMatch(/staticSnapshotPriceObservedAt\(product\.price\.source, snapshot\.createdAt\)/);
    expect(src).toMatch(/!isOriginPriceFresh\(staticPriceObservedAt\)/);
    expect(src).not.toMatch(/staticSnapshotPriceObservedAt\([^)]*updatedAt/);
  });
});
