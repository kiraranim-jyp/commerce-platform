/**
 * 🔵🔵 MI-ORIGIN-ONLY-RECHECK-01 — 원본가 전용 재확인 계약(네트워크 0 · 가짜 DB).
 *
 * CPO 필수 12항: ① 원본 URL 만 ② 국내 검색 0 ③ 해외 자동 검색 0 ④ 재고 조회 0 ⑤ 유료 검색 0
 * ⑥ 같은 URL 한 번 ⑦ 옵션·저장값이 다른 상품끼리 오염 0 ⑧ 품절/UNKNOWN 구분 ⑨ 실패 시 유효 원가 보존
 * ⑩ 사람 DIFFERENT 제외 ⑪ 실제 MI 계산 경로 연결 ⑫ 기본 `/check` 불변.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
const writes: string[] = [];

function fakeQuery(table: string) {
  const preds: Array<(r: Row) => boolean> = [];
  let orderBy: { col: string; asc: boolean } | null = null;
  let lim: number | null = null;
  let single: "" | "maybe" | "single" = "";
  let mode: "select" | "insert" | "write" = "select";
  let inserted: Row[] = [];
  const api: Record<string, any> = {
    select: () => api,
    eq: (c: string, v: unknown) => (preds.push((r) => r[c] === v), api),
    neq: (c: string, v: unknown) => (preds.push((r) => r[c] !== v), api),
    in: (c: string, vs: unknown[]) => (preds.push((r) => vs.includes(r[c])), api),
    is: (c: string, v: unknown) => (preds.push((r) => (r[c] ?? null) === v), api),
    not: () => api, gte: () => api, lte: () => api, gt: () => api, lt: () => api,
    or: (expr: string) => {
      const alts = expr.split(",").map((p) => {
        const [col, op, ...rest] = p.split(".");
        return (r: Row) => op === "eq" && String(r[col] ?? "") === rest.join(".");
      });
      preds.push((r) => alts.some((f) => f(r)));
      return api;
    },
    order: (col: string, o?: { ascending?: boolean }) => ((orderBy = { col, asc: o?.ascending !== false }), api),
    limit: (n: number) => ((lim = n), api),
    maybeSingle: () => ((single = "maybe"), api),
    single: () => ((single = "single"), api),
    insert: (rows: Row | Row[]) => {
      mode = "insert";
      inserted = (Array.isArray(rows) ? rows : [rows]).map((r, i) => ({
        id: `ins-${table}-${(tables[table] ?? []).length + i}`,
        checked_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        ...r,
      }));
      writes.push(`insert ${table}`);
      return api;
    },
    upsert: () => ((mode = "write"), writes.push(`upsert ${table}`), api),
    update: () => ((mode = "write"), writes.push(`update ${table}`), api),
    delete: () => ((mode = "write"), writes.push(`delete ${table}`), api),
    then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
      return Promise.resolve()
        .then(() => {
          if (mode === "insert") {
            (tables[table] ??= []).push(...inserted);
            return { data: inserted, error: null, count: inserted.length };
          }
          if (mode === "write") return { data: null, error: null };
          let rows = (tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
          if (orderBy) {
            const { col, asc } = orderBy;
            rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
          }
          if (lim != null) rows = rows.slice(0, lim);
          if (single) return { data: rows[0] ?? null, error: single === "single" && !rows[0] ? { message: "no rows" } : null };
          return { data: rows, error: null };
        })
        .then(res, rej);
    },
  };
  return api;
}

vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => ({ from: (t: string) => fakeQuery(t) }) }));

const RATES = { KRW: 1, GBP: 1800, EUR: 1500 };
vi.mock("@/lib/exchange-rates", () => ({
  fetchLiveExchangeRates: vi.fn(async () => ({ rates: RATES, fetchedAt: "2026-12-26T00:00:00Z", rateDate: "2026-12-24", source: "frankfurter" })),
  readLastKnownRates: vi.fn(async () => null),
}));

/** 🔴 금지 경로 — 불리면 즉시 기록된다(③④⑤ 의 증거). */
const forbidden = {
  runDomesticPriceCheck: vi.fn(),
  searchDomesticShops: vi.fn(),
  searchComparisonShops: vi.fn(),
  fetchShopifyJsStock: vi.fn(),
};
vi.mock("../run-domestic-price-check", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  runDomesticPriceCheck: (...a: unknown[]) => forbidden.runDomesticPriceCheck(...a),
}));
vi.mock("@commerce/crawler/src/shopify-js-stock", () => ({ fetchShopifyJsStock: (...a: unknown[]) => forbidden.fetchShopifyJsStock(...a) }));
vi.mock("@commerce/crawler", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return {
    ...real,
    searchDomesticShops: (...a: unknown[]) => forbidden.searchDomesticShops(...a),
    searchComparisonShops: (...a: unknown[]) => forbidden.searchComparisonShops(...a),
    /** 기본 네트워크로 새면 안 된다 — 테스트는 항상 주입한다. */
    verifySourcePriceDirect: vi.fn(async () => { throw new Error("기본 네트워크 호출 금지(테스트)"); }),
    probeOriginAndKrMarkets: vi.fn(async () => { throw new Error("기본 네트워크 호출 금지(테스트)"); }),
    probeAdditionalMarkets: vi.fn(async () => { throw new Error("기본 네트워크 호출 금지(테스트)"); }),
  };
});

const fetchCalls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown) => {
  fetchCalls.push(String(input));
  throw new Error("외부 호출 차단(MI-ORIGIN-ONLY-RECHECK-01 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
  vi.useRealTimers();
});

const { runOriginOnlyRecheck, resolveOriginPriceInput, shouldPreserveExistingCost } = await import("../origin-only-recheck");

const NOW = new Date("2026-12-26T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const WS = "00000000-0000-4000-8000-0000000000aa";
const URL_A = "https://shop.example.com/en-kr/products/hug-tee";
const URL_V1 = "https://shop.example.com/products/hug-tee?variant=111";
const URL_V2 = "https://shop.example.com/products/hug-tee?variant=222";
const KR_DOMAIN = "seller-test.co.kr";

function snapshot(id: string, url: string, stored: { amount: number; currency: string } = { amount: 25.9, currency: "GBP" }) {
  return {
    id, workspace_id: WS, source_url: url, title: "Hug Tee B226AC009", thumbnail_url: null, status: "IN_PROGRESS",
    created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z", last_opened_at: "2026-11-01T00:00:00Z",
    job_key: null, product_id: null,
    workspace: {
      canonicalProduct: {
        sourceUrl: url,
        title: { value: "Hug Tee B226AC009", source: "ORIGINAL" },
        brand: { value: "Bobo Choses", source: "ORIGINAL" },
        sku: { value: "B226AC009", source: "ORIGINAL" },
        price: { value: stored, source: "ORIGINAL" },
        description: { value: "", source: "ORIGINAL" },
        descriptionKo: { value: "", source: "ORIGINAL" },
      },
    },
  };
}
function probe(url: string, o: { amount?: number; currency?: string; available?: boolean | undefined; country?: string } = {}) {
  const mk = (marketCode: string, amount: number, currency: string) => ({
    marketCode, amount, currency, sourceUrl: url,
    shopMeta: { country: o.country ?? "GB", currency: o.currency ?? "GBP" },
    regularPrice: null, available: "available" in o ? o.available : true,
  });
  return { origin: mk("", o.amount ?? 30, o.currency ?? "GBP"), kr: mk("en-kr", 60000, "KRW") };
}
function originObs(id: string, snapshotId: string, o: { label?: string | null; currency?: string; amount?: number; krw?: number; soldOut?: boolean | null; at: string }) {
  return {
    id, snapshot_id: snapshotId, source: "SELLER_ORIGIN", source_label: o.label === undefined ? "ORIGIN_FX" : o.label,
    source_product_url: null, source_ref_id: null, currency: o.currency ?? "GBP", price_amount: o.amount ?? 25.9,
    price_krw: o.krw ?? 46620, sale_price_krw: null, original_price_krw: null, shipping_cost_amount: null, tax_amount: null,
    exchange_rate: 1800, sold_out: o.soldOut ?? false, market_code: "", market_country: "GB",
    shipping_policy_status: null, shipping_policy_note: null, checked_at: o.at, created_at: o.at,
  };
}

type Net = { verify: ReturnType<typeof vi.fn>; probe: ReturnType<typeof vi.fn>; extra: ReturnType<typeof vi.fn>; rates: ReturnType<typeof vi.fn> };
function network(o: { verify?: (url: string) => unknown; probe?: (url: string) => unknown } = {}) {
  const n: Net = {
    verify: vi.fn(async (url: string) => (o.verify ? o.verify(url) : { status: "VERIFIED_CURRENT", price: { amount: 30, currency: "GBP" }, regularPrice: null })),
    probe: vi.fn(async (url: string) => (o.probe ? o.probe(url) : probe(url))),
    extra: vi.fn(async () => []),
    rates: vi.fn(async () => ({ rates: RATES, fetchedAt: "2026-12-26T00:00:00Z", rateDate: "2026-12-24", source: "frankfurter" })),
  };
  return {
    n,
    base: {
      verifySourcePriceDirect: n.verify as never,
      probeOriginAndKrMarkets: n.probe as never,
      probeAdditionalMarkets: n.extra as never,
      fetchLiveExchangeRates: n.rates as never,
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const k of Object.keys(tables)) delete tables[k];
  writes.length = 0;
  fetchCalls.length = 0;
  Object.values(forbidden).forEach((f) => f.mockClear());
  tables.product_snapshots = [];
  tables.price_observations = [];
  tables.candidate_reviews = [];
  tables.domestic_product_links = [];
  tables.domestic_price_sources = [
    { id: "src-1", name: "테스트 판매처", domain: KR_DOMAIN, url: `https://${KR_DOMAIN}`, currency: "KRW", category_scope: ["KIDS_FASHION"],
      priority: "P1", collection_strategy: "AUTO_SCRAPE", status: "ACTIVE", workspace_id: null, seller_type: "DOMESTIC", source_type: "RETAILER", enabled: true },
  ];
  tables.exchange_rates = [];
  tables.price_alerts = [];
});

const originRows = (id: string) => tables.price_observations.filter((r) => r.snapshot_id === id && r.source === "SELLER_ORIGIN");

describe("①~⑤ 원본 URL 만 부른다 · 금지 경로 0", () => {
  it("요청 URL 은 대상 원본 URL 뿐 · 국내/해외 검색 · 재고 · 전역 fetch 0", async () => {
    tables.product_snapshots.push(snapshot("s1", URL_A), snapshot("s2", URL_V1));
    const { base, n } = network();
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["s1", "s2"], network: base });
    expect(new Set(r.counts.requestedUrls)).toEqual(new Set([URL_A, URL_V1]));
    for (const c of [...n.verify.mock.calls, ...n.probe.mock.calls, ...n.extra.mock.calls]) expect([URL_A, URL_V1]).toContain(c[0]);
    expect(forbidden.runDomesticPriceCheck).not.toHaveBeenCalled();
    expect(forbidden.searchDomesticShops).not.toHaveBeenCalled();
    expect(forbidden.searchComparisonShops).not.toHaveBeenCalled();
    expect(forbidden.fetchShopifyJsStock).not.toHaveBeenCalled();
    expect(fetchCalls).toEqual([]);
  });

  it("소스 계약 — 이 경로는 검색·목록·재고·후보 저장·알림 모듈을 import 하지 않는다(주석 제외)", () => {
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const mod = strip(readFileSync(path.resolve(__dirname, "../origin-only-recheck.ts"), "utf8"));
    const route = strip(readFileSync(path.resolve(__dirname, "../../origin-recheck/route.ts"), "utf8"));
    for (const src of [mod, route]) {
      for (const banned of [
        "run-domestic-price-check", "searchDomesticShops", "searchComparisonShops", "overseas-auto-pool", "domestic-listing-pool",
        "shopify-js-stock", "fetchShopifyJsStock", "recordSeenCandidates", "listReviewedSameUrls", "openAlertIfNotActive",
        "resolveAlertsNotIn", "web-search", "webSearch", "upsertDomesticProductLink", "getSnapshot(",
      ]) expect(src, banned).not.toContain(banned);
    }
    expect(mod).toContain("getSnapshotRaw(");
    expect(mod).not.toMatch(/overseasStockProbe/);
  });
});

describe("⑥ 같은 URL 은 한 번만", () => {
  it("같은 원본 URL 상품 3개 → 검증 1 · 원본 조회 1 · 추가 시장 1 · 환율 1 · 관측은 상품별 3벌", async () => {
    tables.product_snapshots.push(snapshot("s1", URL_A), snapshot("s2", URL_A), snapshot("s3", URL_A));
    const { base, n } = network();
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["s1", "s2", "s3"], network: base });
    expect(n.verify).toHaveBeenCalledTimes(1);
    expect(n.probe).toHaveBeenCalledTimes(1);
    expect(n.extra).toHaveBeenCalledTimes(1);
    expect(n.rates).toHaveBeenCalledTimes(1);
    expect(r.counts.requestedUrls).toEqual([URL_A]);
    for (const id of ["s1", "s2", "s3"]) expect(originRows(id).some((x) => x.source_label === "ORIGIN_FX")).toBe(true);
  });

  it("중복 id 는 한 번만 처리하고 상한 15를 넘기지 않는다", async () => {
    tables.product_snapshots.push(snapshot("s1", URL_A));
    const { base } = network();
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["s1", "s1"], network: base });
    expect(r.items).toHaveLength(1);
    const many = Array.from({ length: 20 }, (_, i) => `x${i}`);
    const r2 = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: many, network: network().base });
    expect(r2.items).toHaveLength(15);
  });
});

describe("⑦ 옵션·저장값이 다른 상품의 오염 0", () => {
  it("?variant= 가 다르면 다른 URL 이다 — 따로 부르고 각자의 가격을 쓴다", async () => {
    tables.product_snapshots.push(snapshot("v1", URL_V1), snapshot("v2", URL_V2));
    const { base, n } = network({
      verify: (url) => ({ status: "VERIFIED_CURRENT", price: { amount: url === URL_V1 ? 30 : 45, currency: "GBP" }, regularPrice: null }),
      probe: (url) => probe(url, { amount: url === URL_V1 ? 30 : 45 }),
    });
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["v1", "v2"], network: base });
    expect(n.verify).toHaveBeenCalledTimes(2);
    expect(n.probe).toHaveBeenCalledTimes(2);
    const fx = (id: string) => originRows(id).find((x) => x.source_label === "ORIGIN_FX")!;
    expect(Number(fx("v1").price_amount)).toBe(30);
    expect(Number(fx("v2").price_amount)).toBe(45);
  });

  it("같은 URL 이라도 상품별 저장 금액은 공유하지 않는다(기준 시장 미선언 → 각자의 저장값으로 폴백)", async () => {
    tables.product_snapshots.push(snapshot("p1", URL_A, { amount: 25.9, currency: "GBP" }), snapshot("p2", URL_A, { amount: 40, currency: "GBP" }));
    const { base } = network({
      verify: () => ({ status: "NOT_APPLICABLE", price: null, regularPrice: null }),
      probe: () => null,
    });
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p1", "p2"], network: base });
    const fx = (id: string) => originRows(id).find((x) => x.source_label === "ORIGIN_FX")!;
    expect(Number(fx("p1").price_amount)).toBe(25.9);
    expect(Number(fx("p2").price_amount)).toBe(40);
  });
});

describe("⑧ 품절 / UNKNOWN 구분", () => {
  it("품절 → SOLD_OUT · 재고 신호 없음 → 원가 확정 + soldOut null(UNKNOWN)", async () => {
    tables.product_snapshots.push(snapshot("so", URL_V1), snapshot("un", URL_V2));
    const { base } = network({ probe: (url) => probe(url, { available: url === URL_V1 ? false : undefined }) });
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["so", "un"], network: base });
    const by = Object.fromEntries(r.items.map((i) => [i.snapshotId, i]));
    expect(by.so.after?.state).toBe("SOLD_OUT");
    expect(by.so.after?.soldOut).toBe(true);
    expect(by.un.after?.state).toBe("ELIGIBLE");
    expect(by.un.after?.soldOut).toBeNull();
  });
});

describe("⑨ 재검증 실패 시 유효 원가 보존", () => {
  it("유효 원가(5일 전 ORIGIN_FX) + 재검증 실패 → 아무것도 쓰지 않는다 · 원가 그대로", async () => {
    tables.product_snapshots.push(snapshot("keep", URL_A));
    tables.price_observations.push(originObs("o1", "keep", { at: daysAgo(5) }));
    const { base, n } = network({ verify: () => ({ status: "PRICE_UNAVAILABLE", price: null, regularPrice: null }) });
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["keep"], network: base });
    expect(r.items[0].outcome).toBe("PRESERVED_EXISTING");
    expect(originRows("keep")).toHaveLength(1);
    expect(n.probe).not.toHaveBeenCalled();
    expect(r.items[0].after?.state).toBe("ELIGIBLE");
    expect(r.items[0].after?.costKrw).toBe(r.items[0].before?.costKrw);
  });

  it("유효 원가가 없으면(30일 초과) 기존 /check 규칙대로 시장 관측만 남기고 ORIGIN_FX 는 만들지 않는다", async () => {
    tables.product_snapshots.push(snapshot("old", URL_A));
    tables.price_observations.push(originObs("o2", "old", { at: daysAgo(45) }));
    const { base } = network({ verify: () => ({ status: "PRICE_UNAVAILABLE", price: null, regularPrice: null }) });
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["old"], network: base });
    expect(r.items[0].before?.state).toBe("STALE");
    const fresh = originRows("old").filter((x) => x.id !== "o2");
    expect(fresh.some((x) => x.source_label === "ORIGIN_FX")).toBe(false);
    expect(r.items[0].after?.state).toBe("UNVERIFIED");
  });

  it("보존 술어 단위 계약", () => {
    expect(shouldPreserveExistingCost({ state: "ELIGIBLE" }, "PRICE_UNAVAILABLE")).toBe(true);
    expect(shouldPreserveExistingCost({ state: "ELIGIBLE" }, "NOT_APPLICABLE")).toBe(true);
    expect(shouldPreserveExistingCost({ state: "ELIGIBLE" }, "VERIFIED_CURRENT")).toBe(false);
    expect(shouldPreserveExistingCost({ state: "STALE" }, "PRICE_UNAVAILABLE")).toBe(false);
  });

  it("원본가 입력 규칙은 /check 와 같다", () => {
    const stored = { amount: 25.9, currency: "GBP" };
    expect(resolveOriginPriceInput({ status: "VERIFIED_CURRENT", price: { amount: 30, currency: "GBP" } }, stored)).toEqual({ amount: 30, currency: "GBP", skipOriginFxObservation: false });
    expect(resolveOriginPriceInput({ status: "PRICE_UNAVAILABLE", price: null }, stored)).toEqual({ ...stored, skipOriginFxObservation: true });
    expect(resolveOriginPriceInput({ status: "NOT_APPLICABLE", price: null }, stored)).toEqual({ ...stored, skipOriginFxObservation: false });
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const check = strip(readFileSync(path.resolve(__dirname, "../../check/route.ts"), "utf8"));
    expect(check).toContain('originVerification.status === "VERIFIED_CURRENT" && originVerification.price');
    expect(check).toContain('const skipOriginFxObservation = originVerification.status === "PRICE_UNAVAILABLE";');
  });
});

describe("⑩⑪ 실제 MI 계산 경로 · 사람 DIFFERENT 제외", () => {
  function kr(url: string, price: number, human: string | null) {
    tables.candidate_reviews.push({
      id: `cr-${url}`, workspace_id: WS, snapshot_id: "mi", origin_code: null, candidate_url: url, candidate_domain: KR_DOMAIN,
      candidate_title: "[보보쇼즈] Hug Tee B226AC009", image_url: null, price_amount: price, price_currency: "KRW", market: "KR",
      system_verdict: "SAME", match_truth: "STRONG_IDENTIFIER", price_tier: "EXACT", blockers: [], human_verdict: human, human_note: null,
      source: "SELLER_URL", first_seen_at: daysAgo(3), last_seen_at: daysAgo(3), reviewed_at: human ? daysAgo(1) : null,
      price_status: "VERIFIED_CURRENT", sold_out: false, match_reasons: [], candidate_sizes: null, stock_evidence: null,
    });
  }

  it("새 원가가 MI 에 들어가고 · 사람 SAME 국내가는 집계 · 사람 DIFFERENT 국내가는 제외", async () => {
    tables.product_snapshots.push(snapshot("mi", URL_A));
    kr(`https://${KR_DOMAIN}/p/same`, 138000, "SAME");
    kr(`https://${KR_DOMAIN}/p/diff`, 90000, "DIFFERENT");
    const { base } = network();
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["mi"], network: base });
    const mi = r.items[0].mi!;
    expect(r.items[0].outcome).toBe("RECORDED");
    expect(mi.costKrw).toBe(54000); // GBP 30 × 1,800
    expect(mi.domesticSellerCount).toBe(1);
    expect(mi.domesticLowestPriceKrw).toBe(138000); // 90,000(사람 DIFFERENT)이 들어오지 않는다
    expect(mi.recommendedPriceKrw).not.toBeNull();
    /** 🔴 열람 시각·후보·링크·알림 쓰기 0 — 쓰기는 관측 추가뿐. */
    expect(new Set(writes)).toEqual(new Set(["insert price_observations"]));
    expect(tables.product_snapshots[0].last_opened_at).toBe("2026-11-01T00:00:00Z");
  });
});

describe("⑫ 기본 /check 불변", () => {
  it("/check 는 새 모듈을 쓰지 않고 runPriceCheck 에 network 를 넘기지 않는다", () => {
    const check = readFileSync(path.resolve(__dirname, "../../check/route.ts"), "utf8");
    expect(check).not.toContain("origin-only-recheck");
    const call = check.slice(check.indexOf("await runPriceCheck({"), check.indexOf("});", check.indexOf("await runPriceCheck({")));
    expect(call).not.toContain("network");
  });

  it("runPriceCheck 는 network 가 없으면 기존 import 를 그대로 부른다", () => {
    const src = readFileSync(path.resolve(__dirname, "../run-price-check.ts"), "utf8");
    expect(src).toContain("(input.network?.probeOriginAndKrMarkets ?? probeOriginAndKrMarkets)(input.sourceUrl)");
    expect(src).toContain("(input.network?.fetchLiveExchangeRates ?? fetchLiveExchangeRates)()");
    expect(src).toContain("(input.network?.probeAdditionalMarkets ?? probeAdditionalMarkets)(input.sourceUrl, BASIC_PROBE_MARKET_CODES)");
  });
});
