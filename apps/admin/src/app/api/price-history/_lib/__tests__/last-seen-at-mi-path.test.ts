/**
 * 🔵 LAST-SEEN-AT-VERDICT-GUARD(#72) — CPO 병합 전 확인 4조건을 «실제 MI 집계 경로» 로 본다.
 *  ① 신규 판정 행에 가격 칸이 없다(단위 테스트 V-SAME·V-DIFFERENT)
 *  ② 가격 칸이 없는 행은 MI 국내 가격 집계에서 빠진다              → M-1
 *  ③ last_seen_at 만 신선한 행도 가격 근거가 되지 않는다            → M-1 · M-2
 *  ④ 기존 가격 행에서 사람 판정 → last_seen_at 불변(단위 T-1·T-2) → M-3(그 결과 30일 초과면 계속 과거)
 * 하니스: mi-code-03 과 같은 가짜 DB(외부 호출 0 · DB 쓰기 0) + 저장 후보 복원 경로(GET).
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


function review(o: { url?: string; amount?: number | null; status?: string | null; tier?: string | null; seen: string; human?: string | null }) {
  (tables.candidate_reviews ??= []).push({
    id: `cr-${tables.candidate_reviews.length}`,
    workspace_id: WS,
    snapshot_id: SNAP,
    origin_code: null,
    candidate_url: o.url ?? `https://${DOMAIN}/p/KR`,
    candidate_domain: DOMAIN,
    candidate_title: "Test Tee",
    image_url: null,
    price_amount: o.amount === undefined ? 88_000 : o.amount,
    price_currency: o.amount === null ? null : "KRW",
    market: "KR",
    system_verdict: "SAME",
    match_truth: "EXACT_IDENTIFIER",
    price_tier: o.tier === undefined ? "EXACT" : o.tier,
    blockers: [],
    human_verdict: o.human ?? null,
    human_note: null,
    source: "SELLER_URL",
    first_seen_at: o.seen,
    last_seen_at: o.seen,
    reviewed_at: o.human ? o.seen : null,
    price_status: o.status === undefined ? "VERIFIED_CURRENT" : o.status,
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

describe("#72 — 실제 MI 국내 집계 경로", () => {
  it("CONTROL 가격이 있고 확인됐고 신선한 저장 행은 국내 가격에 들어간다(하니스가 살아 있다)", async () => {
    review({ seen: daysAgo(2) });
    const r = await restore();
    expect(r.domesticPriceEvidence.included.map((x: { priceKrw: number }) => x.priceKrw)).toEqual([88_000]);
  });

  it("M-1 판정이 만든 새 행 모양(가격 칸 없음 · tier 없음 · last_seen_at = 지금) → 집계 0", async () => {
    review({ amount: null, status: null, tier: null, seen: NOW.toISOString(), human: "SAME" });
    const r = await restore();
    expect(r.domesticPriceEvidence.included).toEqual([]);
    expect(r.domesticCompetition.sellerCount).toBe(0);
  });

  it("M-2 last_seen_at 만 신선하고 가격이 없으면(tier 가 남아 있어도) 집계 0", async () => {
    review({ amount: null, status: null, seen: NOW.toISOString(), human: "SAME" });
    const r = await restore();
    expect(r.domesticPriceEvidence.included).toEqual([]);
  });

  it("M-3 기존 가격 행이 40일 전 관측이면, 사람 판정 뒤에도(#72: last_seen_at 불변) 현재 가격이 아니다", async () => {
    review({ seen: daysAgo(40), human: "SAME" });
    const r = await restore();
    expect(r.domesticPriceEvidence.included).toEqual([]);
  });
});
