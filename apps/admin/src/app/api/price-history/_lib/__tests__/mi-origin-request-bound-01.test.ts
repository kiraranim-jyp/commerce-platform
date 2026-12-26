/**
 * 🔵🔵 MI-ORIGIN-REQUEST-BOUND-01 — 원본가 재확인의 **실제 HTTP 시도 수** 계약(네트워크 0 · 가짜 DB · 가짜 Shopify).
 *
 * 이 파일은 기존 계약(mi-origin-only-recheck-01)과 달리 **네트워크 함수를 주입하지 않는다** —
 * 운영과 같은 crawler 함수(`verifySourcePriceDirect` · `probeOriginAndKrMarkets` · 공통 요청 함수)가 그대로 돌고,
 * 전역 `fetch` 하나만 가짜 Shopify 서버로 바꾼다. 그래서 여기서 세는 숫자가 **실제 outbound HTTP 시도 수** 다.
 *
 * CPO 필수 11항: ① 추가 시장 0 ② 스토어 정보 중복 0 ③ 로케일 URL별 요청 수 ④ 429 재요청 0 ⑤ 우회 재요청 0
 * ⑥ 헤더 초과 재요청 0 ⑦ 실제 시도 수 정확 ⑧ 상한 뒤 차단 ⑨ /check 불변 ⑩ 일반 수집 불변 ⑪ 원가 저장·MI 경로 불변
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
const ratesFn = vi.fn(async () => ({ rates: RATES, fetchedAt: "2026-12-26T00:00:00Z", rateDate: "2026-12-24", source: "frankfurter" }));
vi.mock("@/lib/exchange-rates", () => ({ fetchLiveExchangeRates: () => ratesFn(), readLastKnownRates: vi.fn(async () => null) }));

/** 운영 가드의 **DNS 단계만** 대신한다(샌드박스는 이름을 풀지 못한다) — URL 모양 검사는 실제 함수 그대로. */
vi.mock("@commerce/crawler/src/utils/outbound-guard", async (orig) => {
  const actual = await orig<typeof import("@commerce/crawler/src/utils/outbound-guard")>();
  return {
    ...actual,
    assertPublicOutboundTarget: async (raw: string) => {
      const shape = actual.classifyOutboundUrl(raw);
      return shape.ok ? { ok: true, url: shape.url, addresses: ["203.0.113.10"] } : shape;
    },
  };
});
/** 우회 경로(직접 스택) — 불리면 그 자체가 위반이다. */
const direct = vi.fn(async () => ({ status: 200, html: "{}", finalUrl: "" }));
vi.mock("@commerce/crawler/src/utils/direct-html-fetch", () => ({ fetchHtmlDirect: (...a: unknown[]) => direct(...(a as [])) }));

/** 🔴 가짜 Shopify 서버 — 모든 HTTP 시도를 순서대로 기록한다. */
type Mode = { status?: (u: URL) => number | null; throwFor?: (u: URL) => Error | null; redirect?: (u: URL) => string | null };
let mode: Mode = {};
const hits: string[] = [];
const SHOP: Record<string, { currency: string; country: string }> = {
  "shop-a.example.com": { currency: "EUR", country: "ES" },
  "shop-b.example.com": { currency: "GBP", country: "GB" },
};
function product(u: URL): unknown {
  const kr = u.pathname.startsWith("/en-kr/");
  const cur = kr ? "KRW" : SHOP[u.host].currency;
  const price = kr ? "47900" : u.host === "shop-a.example.com" ? "40.00" : "25.90";
  return { product: { title: "Hug Tee", options: [{ name: "Size" }], images: [], variants: [{ id: 1, price, price_currency: cur, available: true, inventory_quantity: 3, inventory_management: "shopify" }] } };
}
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown) => {
  const u = new URL(String(input));
  hits.push(`${u.host}${u.pathname}`);
  const err = mode.throwFor?.(u);
  if (err) throw err;
  const st = mode.status?.(u);
  if (st != null) return new Response("{}", { status: st });
  const loc = mode.redirect?.(u);
  if (loc) return new Response(null, { status: 302, headers: { location: loc } });
  if (u.pathname === "/meta.json") {
    const s = SHOP[u.host];
    return new Response(JSON.stringify({ currency: s.currency, country: s.country, ships_to_countries: ["*"] }), { status: 200 });
  }
  if (u.pathname.endsWith(".json")) return new Response(JSON.stringify(product(u)), { status: 200 });
  return new Response("not found", { status: 404 });
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
  vi.useRealTimers();
});

/** 공통 요청 함수가 도메인마다 500ms 간격을 지키므로(운영 그대로) 한 실행이 수 초 걸린다. */
vi.setConfig({ testTimeout: 120_000 });

const { runOriginOnlyRecheck, MAX_ORIGIN_RECHECK_HTTP_ATTEMPTS, ORIGIN_RECHECK_PER_URL_RESERVE } = await import("../origin-only-recheck");

const NOW = new Date("2026-12-26T00:00:00Z");
const WS = "00000000-0000-4000-8000-0000000000aa";
/** 운영 10개와 같은 모양 — 스토어 2곳 · 로케일(/en-kr/) URL 4개 · 같은 URL 공유(5 · 3). */
const A1 = "https://shop-a.example.com/en-kr/products/hug-hairy-monster-t-shirt";
const B1 = "https://shop-b.example.com/en-kr/collections/bobo-choses/products/stamp-bloom";
const B2 = "https://shop-b.example.com/en-kr/collections/bobo-choses/products/hug-hairy";
const B3 = "https://shop-b.example.com/en-kr/products/lulu-t-bar";
const TEN: Array<[string, string]> = [
  ["p01", A1], ["p02", B1], ["p03", B2], ["p04", B2], ["p05", B2], ["p06", B2], ["p07", B2], ["p08", B3], ["p09", B3], ["p10", B3],
];

function snapshot(id: string, url: string) {
  return {
    id, workspace_id: WS, source_url: url, title: "Hug Tee", thumbnail_url: null, status: "IN_PROGRESS",
    created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z", last_opened_at: "2026-11-01T00:00:00Z",
    job_key: null, product_id: null,
    workspace: {
      canonicalProduct: {
        sourceUrl: url,
        title: { value: "Hug Tee", source: "ORIGINAL" },
        brand: { value: "Bobo Choses", source: "ORIGINAL" },
        sku: { value: "B226AC009", source: "ORIGINAL" },
        price: { value: { amount: 25.9, currency: "GBP" }, source: "ORIGINAL" },
        description: { value: "", source: "ORIGINAL" },
        descriptionKo: { value: "", source: "ORIGINAL" },
      },
    },
  };
}

beforeEach(() => {
  /** 공통 요청 함수의 도메인 간격(500ms)이 Date.now() 로 흐르므로 시계는 실제 시간과 함께 흐르게 둔다. */
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
  for (const k of Object.keys(tables)) delete tables[k];
  writes.length = 0;
  hits.length = 0;
  mode = {};
  direct.mockClear();
  ratesFn.mockClear();
  tables.product_snapshots = TEN.map(([id, url]) => snapshot(id, url));
  tables.price_observations = [];
  tables.candidate_reviews = [];
  tables.domestic_product_links = [];
  tables.domestic_price_sources = [];
  tables.exchange_rates = [];
  tables.price_alerts = [];
});
const ids = TEN.map(([id]) => id);
const productHits = () => hits.filter((h) => h.endsWith(".json") && !h.endsWith("/meta.json"));

describe("①②③⑦ 운영 10개 모양 — 실제 HTTP 시도 수", () => {
  it("스토어 2 · URL 4 → 정확히 14회(스토어 정보 2 + URL당 상품 3) · 상한 32 안 · 막힘 0", async () => {
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ids });
    expect(r.http.limit).toBe(MAX_ORIGIN_RECHECK_HTTP_ATTEMPTS);
    expect(r.http.attempts).toBe(hits.length);
    expect(r.http.attempts).toBe(14);
    expect(r.http.blocked).toBe(0);
    expect(r.http.records.map((x) => x.target)).toEqual(hits);
    expect(r.items.every((i) => i.outcome === "RECORDED")).toBe(true);
  });

  it("① 추가 시장(8개) 경로 요청 0 · MARKET_PROBE 관측 행 0", async () => {
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ids });
    for (const m of ["en-us", "en-gb", "en-fr", "en-de", "en-jp", "en-au", "en-ca", "en-int"]) {
      expect(hits.filter((h) => h.includes(`/${m}/`)), m).toEqual([]);
    }
    expect(tables.price_observations.filter((x) => x.source_label === "MARKET_PROBE")).toEqual([]);
  });

  it("② 스토어 정보(meta.json)는 스토어마다 정확히 1회 — 다른 스토어는 따로", async () => {
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ids });
    expect(hits.filter((h) => h === "shop-a.example.com/meta.json")).toHaveLength(1);
    expect(hits.filter((h) => h === "shop-b.example.com/meta.json")).toHaveLength(1);
  });

  it("②' 스토어 정보 캐시는 요청(실행) 범위 안에서만 산다 — 두 번 실행하면 두 번 받는다", async () => {
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    expect(hits.filter((h) => h === "shop-a.example.com/meta.json")).toHaveLength(2);
  });

  it("③ 시장 로케일(/en-kr/) URL 1개 = 상품 요청 3회(로케일 제거 검증 · 원본 시장 · 한국 시장) + 스토어 정보 1", async () => {
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    expect([...productHits()].sort()).toEqual([
      "shop-a.example.com/en-kr/products/hug-hairy-monster-t-shirt.json",
      "shop-a.example.com/products/hug-hairy-monster-t-shirt.json",
      "shop-a.example.com/products/hug-hairy-monster-t-shirt.json",
    ]);
    expect(hits).toHaveLength(4);
  });

  it("같은 URL 을 공유하는 상품(5 · 3)은 추가 요청 0 — 관측은 상품마다 따로 저장", async () => {
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p03", "p04", "p05", "p06", "p07"] });
    expect(productHits()).toHaveLength(3);
    for (const id of ["p03", "p04", "p05", "p06", "p07"]) {
      expect(tables.price_observations.some((x) => x.snapshot_id === id && x.source_label === "ORIGIN_FX")).toBe(true);
    }
  });
});

describe("④⑤⑥ 재요청 0", () => {
  it("④⑤ 429 — 그 요청 1회로 끝난다(재요청 0 · 우회 경로 0)", async () => {
    mode = { status: (u) => (u.pathname.endsWith(".json") && u.pathname !== "/meta.json" ? 429 : null) };
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    const each = new Map<string, number>();
    for (const h of productHits()) each.set(h, (each.get(h) ?? 0) + 1);
    // 같은 경로가 두 번 나오는 것은 «다른 단계»(검증 · 원본 시장 조회)의 1회씩이다 — 재요청이면 각 단계가 2회가 되어 6이 된다.
    expect(productHits()).toHaveLength(3);
    expect([...each.values()].sort()).toEqual([1, 2]);
    expect(direct).not.toHaveBeenCalled();
    expect(r.http.attempts).toBe(hits.length);
  });

  it("⑥ 헤더 초과 — 우회 경로로 다시 받지 않는다", async () => {
    mode = {
      throwFor: (u) => {
        if (u.pathname === "/meta.json") return null;
        const e = new TypeError("fetch failed");
        (e as { cause?: unknown }).cause = { code: "UND_ERR_HEADERS_OVERFLOW" };
        return e;
      },
    };
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    expect(direct).not.toHaveBeenCalled();
    expect(productHits()).toHaveLength(3);
    expect(r.http.attempts).toBe(hits.length);
  });
});

describe("⑧ 상한 강제 — 예상치가 아니라 실제로 막는다", () => {
  it("리다이렉트 홉도 1회씩 센다 · 상한에 닿으면 그 뒤 요청은 보내지 않는다(전역 fetch 도달 0)", async () => {
    /** 상품 요청마다 302 두 번 → 요청 1건 = 실제 시도 3회. 스토어 정보 1 + 검증 3 + 원본 시장 3 = 7 에서 한국 시장 요청이 막힌다. */
    mode = {
      redirect: (u) => {
        if (!u.pathname.endsWith(".json") || u.pathname === "/meta.json") return null;
        const hop = Number(u.searchParams.get("hop") ?? "0");
        return hop < 2 ? `${u.origin}${u.pathname}?hop=${hop + 1}` : null;
      },
    };
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01", "p02"], httpLimit: ORIGIN_RECHECK_PER_URL_RESERVE });
    expect(hits.length).toBe(ORIGIN_RECHECK_PER_URL_RESERVE);
    expect(r.http.attempts).toBe(ORIGIN_RECHECK_PER_URL_RESERVE);
    expect(r.http.blocked).toBeGreaterThan(0);
    expect(r.items.find((i) => i.snapshotId === "p01")!.errors).toContain("HTTP_BUDGET_BLOCKED_DURING_PRICE_CHECK");
    /** 두 번째 상품은 남은 예산이 최악 요청 수보다 적어 시작하지 않는다(요청 0 · 쓰기 0). */
    const p02 = r.items.find((i) => i.snapshotId === "p02")!;
    expect(p02.outcome).toBe("BUDGET_STOPPED");
    expect(tables.price_observations.filter((x) => x.snapshot_id === "p02")).toEqual([]);
  });

  it("예산이 검증 중 바닥나면 그 상품은 기록하지 않는다(실패 묶음이 최신이 되지 않게)", async () => {
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"], httpLimit: ORIGIN_RECHECK_PER_URL_RESERVE });
    expect(r.items[0].outcome).toBe("RECORDED");
    hits.length = 0;
    tables.price_observations = [];
    mode = { redirect: (u) => (u.pathname.endsWith(".json") && u.pathname !== "/meta.json" ? `${u.origin}${u.pathname}?again=${Math.random()}` : null) };
    const r2 = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"], httpLimit: ORIGIN_RECHECK_PER_URL_RESERVE });
    expect(r2.http.attempts).toBe(ORIGIN_RECHECK_PER_URL_RESERVE);
    expect(r2.items[0].outcome).toBe("BUDGET_STOPPED");
    expect(tables.price_observations).toEqual([]);
  });

  it("남은 예산이 최악 요청 수보다 적으면 첫 상품도 시작하지 않는다(요청 0)", async () => {
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"], httpLimit: ORIGIN_RECHECK_PER_URL_RESERVE - 1 });
    expect(hits).toEqual([]);
    expect(r.items[0].outcome).toBe("BUDGET_STOPPED");
  });
});

describe("⑪ 원가 저장 · MI 경로 불변", () => {
  it("원본 시장 가격(EUR 40)이 ORIGIN_FX 로 저장되고 원가 = 40 × 1500 = 60,000 이 MI 까지 간다", async () => {
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    const fx = tables.price_observations.find((x) => x.snapshot_id === "p01" && x.source_label === "ORIGIN_FX")!;
    expect([fx.price_amount, fx.currency]).toEqual([40, "EUR"]);
    expect(r.items[0].after?.state).toBe("ELIGIBLE");
    expect(r.items[0].after?.costKrw).toBe(60000);
    expect(r.items[0].mi?.costKrw).toBe(60000);
    /** 쓰기는 관측 추가뿐 — 국내 링크 · 후보 검토 · 알림 · 상품 열람 시각 0. */
    expect([...new Set(writes)]).toEqual(["insert price_observations"]);
  });

  it("환율은 원본가 단계 1회 + MI 계산 상품마다 1회(10개 → 11회 이하)", async () => {
    await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ids });
    expect(ratesFn.mock.calls.length).toBeLessThanOrEqual(1 + ids.length);
  });
});

describe("⑨⑩ /check · 일반 수집 불변(소스 계약)", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  it("⑨ /check 라우트와 runPriceCheck 는 요청 예산을 열지 않는다", () => {
    const check = strip(readFileSync(path.resolve(__dirname, "../../check/route.ts"), "utf8"));
    const rpc = strip(readFileSync(path.resolve(__dirname, "../run-price-check.ts"), "utf8"));
    for (const src of [check, rpc]) {
      expect(src).not.toContain("runWithOutboundBudget");
      expect(src).not.toContain("origin-only-recheck");
    }
  });
  it("⑩ 예산을 여는 곳은 원본가 재확인 하나뿐이다(운영 소스 전수)", () => {
    const { execSync } = require("node:child_process") as typeof import("node:child_process");
    const root = path.resolve(__dirname, "../../../../../../../..");
    const out = execSync(`git grep -l "runWithOutboundBudget(" -- "apps/*.ts" "packages/*.ts"`, { cwd: root, encoding: "utf8" });
    const files = out.split(/\r?\n/).filter((f) => f && !f.includes("__tests__"));
    expect(files.sort()).toEqual(["apps/admin/src/app/api/price-history/_lib/origin-only-recheck.ts"]);
  });
});

describe("CPO 추가 경계 4항", () => {
  it("예산 경계 — 첫 URL 이 4회를 쓰고 남은 6회 < 7회 → 두 번째 URL 상품은 시작하지 않는다(요청 0 추가)", async () => {
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01", "p02"], httpLimit: 4 + (ORIGIN_RECHECK_PER_URL_RESERVE - 1) });
    expect(r.items.find((i) => i.snapshotId === "p01")!.outcome).toBe("RECORDED");
    expect(r.http.attempts).toBe(4);
    expect(hits).toHaveLength(4);
    const p02 = r.items.find((i) => i.snapshotId === "p02")!;
    expect(p02.outcome).toBe("BUDGET_STOPPED");
    expect(p02.errors).toContain("HTTP_BUDGET_RESERVE");
  });

  it("부분 실패 보존 — 차단된 상품의 기존 관측(가격·관측 시각)과 상품 행은 한 글자도 바뀌지 않는다", async () => {
    const old = {
      id: "old-1", snapshot_id: "p02", source: "SELLER_ORIGIN", source_label: "ORIGIN_FX", source_product_url: null, source_ref_id: null,
      currency: "GBP", price_amount: 99, price_krw: 178200, sale_price_krw: null, original_price_krw: null, shipping_cost_amount: null,
      tax_amount: null, exchange_rate: 1800, sold_out: false, market_code: "", market_country: "GB", shipping_policy_status: null,
      shipping_policy_note: null, checked_at: "2026-10-01T00:00:00.000Z", created_at: "2026-10-01T00:00:00.000Z",
    };
    tables.price_observations.push({ ...old });
    const snapBefore = JSON.stringify(tables.product_snapshots.find((s) => s.id === "p02"));
    /** p02 의 검증 요청이 상한에 걸리도록 무한 리다이렉트 + 상한 7. */
    mode = { redirect: (u) => (u.host === "shop-b.example.com" && u.pathname.endsWith(".json") && u.pathname !== "/meta.json" ? `${u.origin}${u.pathname}?r=${hits.length}` : null) };
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p02"], httpLimit: ORIGIN_RECHECK_PER_URL_RESERVE });
    expect(r.items[0].outcome).toBe("BUDGET_STOPPED");
    expect(r.http.attempts).toBeLessThanOrEqual(ORIGIN_RECHECK_PER_URL_RESERVE);
    expect(tables.price_observations).toEqual([old]);
    expect(JSON.stringify(tables.product_snapshots.find((s) => s.id === "p02"))).toBe(snapBefore);
    expect(writes).toEqual([]);
  });

  it("실행 범위 종료 — 실행이 끝나면 예산이 남지 않고(범위 밖) 다음 실행은 0부터 센다", async () => {
    const { currentOutboundBudget } = await import("@commerce/crawler/src/rate-limit/outbound-budget");
    const r1 = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    expect(currentOutboundBudget()).toBeUndefined();
    const r2 = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ["p01"] });
    expect([r1.http.attempts, r2.http.attempts]).toEqual([4, 4]);
  });

  it("리다이렉트 연속 — 상한 32 에서 매 홉이 계수되고 전역 fetch 도달은 32회를 넘지 않는다", async () => {
    mode = { redirect: (u) => (u.pathname.endsWith(".json") && u.pathname !== "/meta.json" ? `${u.origin}${u.pathname}?r=${hits.length}` : null) };
    const r = await runOriginOnlyRecheck({ workspaceId: WS, snapshotIds: ids });
    expect(hits.length).toBeLessThanOrEqual(MAX_ORIGIN_RECHECK_HTTP_ATTEMPTS);
    expect(r.http.attempts).toBe(hits.length);
    expect(r.http.records.map((x) => x.target)).toEqual(hits);
    expect(r.items.filter((i) => i.outcome === "RECORDED")).toEqual([]);
  });
});
