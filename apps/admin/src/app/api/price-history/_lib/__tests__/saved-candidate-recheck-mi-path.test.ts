/**
 * 🔵 SAVED-CANDIDATE-RECHECK(#73) — CPO STEP 2-A·C 를 «실제 MI 국내 집계 경로» 로 본다.
 *  재관측이 기록한 행 = candidate_reviews 갱신(가격·last_seen_at·system_*). 그 행이 MI 에 어떻게 들어가는가:
 *  computeMarketIntelligence(restoreSavedCandidates) → toSavedCandidateRows → savedCandidateRowsToEvidence
 *  → 국내 집계(신선도 30일 · 판매처 적격성 · SAME 만 · VERIFIED_CURRENT · 사람 DIFFERENT 차단).
 *  🔴 재관측은 이 규칙 어느 것도 바꾸지 않는다 — 아래는 «기록된 행» 이 기존 규칙을 우회하지 못함을 본다.
 * 하니스: mi-code-03 과 같은 가짜 DB(외부 호출 0 · DB 쓰기 0).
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
  throw new Error("외부 호출 차단(MI-CODE-03 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { computeMarketIntelligence } = await import("../market-intelligence");
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  DOMESTIC_PRICE_FRESHNESS_DAYS,
  isDomesticObservationFresh,
  isLegacyLinkVerdictBlocked,
} from "../domestic-price-freshness";
import {
  applyDomesticPriceEligibility,
  domesticLinkReferenceText,
  domesticPriceExclusionText,
  domesticSavedLinkIncludedText,
} from "../../../../pipeline/commerce/mi-same-candidates";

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
  tables.exchange_rates = [{ currency: "EUR", rate: 1500, fetched_at: "2026-12-01" }];
  tables.domestic_product_links = [];
  tables.price_observations = [];
}


function review(o: { domain?: string; status?: string; verdict?: string; human?: string | null; seen: string; amount?: number }) {
  const domain = o.domain ?? DOMAIN;
  (tables.candidate_reviews ??= []).push({
    id: `cr-${tables.candidate_reviews.length}`,
    workspace_id: WS,
    snapshot_id: SNAP,
    origin_code: null,
    candidate_url: `https://${domain}/p/${tables.candidate_reviews.length}`,
    candidate_domain: domain,
    candidate_title: "Test Tee",
    image_url: null,
    price_amount: o.amount ?? 88_000,
    price_currency: "KRW",
    market: "KR",
    system_verdict: o.verdict ?? "SAME",
    match_truth: "EXACT_IDENTIFIER",
    price_tier: "EXACT",
    blockers: [],
    human_verdict: o.human ?? null,
    human_note: null,
    source: "DOMESTIC_LISTING",
    first_seen_at: daysAgo(60),
    last_seen_at: o.seen,
    reviewed_at: o.human ? daysAgo(50) : null,
    price_status: o.status ?? "VERIFIED_CURRENT",
    sold_out: null,
    match_reasons: [],
    candidate_sizes: null,
    stock_evidence: null,
  });
}

async function restore() {
  const r = (await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true })) as Record<string, any>;
  expect(r).not.toBeNull();
  return r;
}
const included = (r: Record<string, any>) => r.domesticPriceEvidence.included.map((x: { priceKrw: number }) => x.priceKrw);

beforeEach(() => {
  registryReadFails = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  seed();
  tables.candidate_reviews = [];
  tables.ceo_judgments = [];
});
afterAll(() => {
  vi.useRealTimers();
});

describe("C — 재관측이 기록한 행의 MI 반영", () => {
  it("C-1 재관측 성공 행(오늘 · VERIFIED_CURRENT · KRW · SAME · 등록 판매처) → 국내 집계에 들어간다", async () => {
    review({ seen: daysAgo(0), amount: 91_000 });
    const r = await restore();
    expect(included(r)).toEqual([91_000]);
    expect(r.domesticCompetition.lowestPriceKrw).toBe(91_000);
  });
  it("C-2 🔴 기존 정책 기록 — 저장 행의 국내 집계 게이트는 priceTier 이고 priceStatus 가 아니다(UNVERIFIED 도 들어간다) · 재관측은 UNVERIFIED 를 «쓰지 않으므로» 이 범위를 넓히지 않는다", async () => {
    review({ seen: daysAgo(0), status: "UNVERIFIED_SEARCH" });
    expect(included(await restore())).toEqual([88_000]);
  });
  it("C-3 신선도 규칙 우회 없음 — 실패해 시각이 보존된 31일 행은 집계 0", async () => {
    review({ seen: daysAgo(31) });
    expect(included(await restore())).toEqual([]);
  });
  it("C-4 판매처 적격성 우회 없음 — 미등록 판매처 행은 신선·확인돼도 집계 0", async () => {
    review({ domain: UNREG, seen: daysAgo(0) });
    expect(included(await restore())).toEqual([]);
  });
});

describe("A — Identity 보호", () => {
  it("A-1 사람 DIFFERENT 행은 신선·확인·SAME 이어도 국내 집계 0", async () => {
    review({ seen: daysAgo(0), human: "DIFFERENT" });
    expect(included(await restore())).toEqual([]);
  });
  it("A-2 식별 실패 행(tier EXCLUDED)은 신선·확인돼도 국내 집계 0 — 재관측은 그런 결과를 기록하지도 않는다(O-5)", async () => {
    review({ seen: daysAgo(0), verdict: "CONFLICT" });
    (tables.candidate_reviews as Record<string, unknown>[])[0].price_tier = "EXCLUDED";
    expect(included(await restore())).toEqual([]);
  });
});
