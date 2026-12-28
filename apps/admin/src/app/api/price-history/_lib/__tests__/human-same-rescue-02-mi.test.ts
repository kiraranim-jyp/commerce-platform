/**
 * 🔵🔵 MI-CODE-06(CPO 승인 2026-12-24) — 국내 가격 집계의 재방문(GET) 사람 DIFFERENT 정합성.
 *
 * 저장된 국내 후보에 사람(셀러)이 「다른 상품」 판정을 내렸으면, 시스템 SAME 이어도 재방문(GET)에서
 * POST 와 같은 근거 `SELLER_DIFFERENT` 로 국내 집계에서 뺀다(사유 BASIS_SELLER_DIFFERENT).
 * 🔵 사람 SAME(이 스냅샷)은 POST 와 같이 SELLER_CONFIRMED(HUMAN-SAME-GET-01 · CPO 2026-12-25) · 판정 없는 레거시는 기존 동작 · 30일 신선도 · 미등록 판매처 제외 ·
 *    해외 참고가격 · 해외 소싱 원가 결과 불변 · DB 쓰기 0.
 *
 * 하니스: 운영 computeMarketIntelligence 를 가짜 DB 로 실호출(mi-code-05 와 같은 방식 · 외부 호출 0).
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

const elig = (r: Record<string, any>) => r.domesticPriceEligibility as { eligibleUrls: string[]; excluded: Array<{ url: string; reason: string }> };
const reasonOf = (r: Record<string, any>, url: string) => elig(r).excluded.find((x) => x.url === url)?.reason ?? null;
const domLowest = (r: Record<string, any>) => r.candidateDomesticPrice?.byCurrency?.KRW?.lowestAmount ?? null;

const inDomestic = (r: Record<string, any>, url: string) => elig(r).eligibleUrls.includes(url);

/**
 * 🔵 HUMAN-SAME-RESCUE-01(CPO 2026-12-28 ③) — **사람 SAME 은 Identity 를 보완할 뿐 가격 적격성을 자동 부여하지 않는다.**
 * 약한 후보(등급·판정 칸 없음 · D 로 보존된 행)에 대해 운영 `computeMarketIntelligence`(GET 복원 경로)를 실호출한다.
 */
const weak = (o: Parameters<typeof krReview>[0] = {}) =>
  krReview({ verdict: "UNKNOWN", truth: null, tier: null, human: null, ...o });

describe("W — 약한 후보 + 사람 판정 → 국내 가격 집계 경계", () => {
  it("W-1 사람 판정 없음 → 집계 0(미확정 후보 가격 차단)", async () => {
    weak();
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
  });
  it("W-2 🟢 사람 SAME + 국내(KR) + KRW 가격 + 등록 판매처 + 30일 이내 → 국내 가격으로 집계된다", async () => {
    weak({ human: "SAME" });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(true);
    expect(domLowest(r)).toBe(88000);
  });
  it("W-3 사람 SAME + 가격 Evidence 없음 → 후보 보존 · 집계 0", async () => {
    weak({ human: "SAME", amount: null });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
    expect(r.savedCandidateRows).toHaveLength(1);
  });
  it("W-4 사람 SAME + 시장 미확정(UNKNOWN) → 국내 집계 0", async () => {
    weak({ human: "SAME", market: "UNKNOWN" });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
  });
  it("W-5 사람 SAME + 등록되지 않은 판매처 → 국내 집계 0(판매처 적격성 불변)", async () => {
    weak({ human: "SAME", domain: UNREG });
    const r = await getRun();
    expect(inDomestic(r, `https://${UNREG}/p/KR`)).toBe(false);
    expect(domLowest(r)).toBeNull();
  });
  it("W-6 사람 SAME + 30일 초과 관측 → STALE 로 집계 0(신선도 불변)", async () => {
    weak({ human: "SAME", seen: daysAgo(40) });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("STALE_OVER_30_DAYS");
    expect(domLowest(r)).toBeNull();
  });
  it("W-7 사람 DIFFERENT → 집계 0", async () => {
    weak({ human: "DIFFERENT" });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
  });
  it("W-8 사람 SAME + 외화 가격(국내 시장 아님) → 국내 집계 0", async () => {
    weak({ human: "SAME", market: "OVERSEAS", currency: "EUR", amount: 50 });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
  });
  it("W-9 판매 판단까지 이어진다 — 사람 SAME 국내 가격이 MI 의 국내 판매 사례로 잡힌다", async () => {
    weak();
    const before = await getRun();
    seed();
    weak({ human: "SAME" });
    const after = await getRun();
    expect(before.domesticCompetition?.sellerCount ?? 0).toBe(0);
    expect(after.domesticCompetition?.sellerCount).toBe(1);
    expect(after.domesticCompetition?.lowestPriceKrw).toBe(88000);
    const factor = (r: Record<string, any>) =>
      (r.sellerDecision?.factors ?? []).find((f: { key: string }) => f.key === "domesticPrice")?.level ?? null;
    expect(factor(before)).not.toBe("high");
    expect(factor(after)).toBe("high");
  });
});
