/**
 * ══════════════════════════════════════════════════════════════════════════════
 * MI-SELLER-VERDICT-TO-PRICE-01 (CPO 2026-12-27) — 판매자 SAME 확정 → 국내 가격 집계 → 판매 판단
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Production Hug(1b480412)의 국내 후보 모양 그대로: 판정 SAME · 근거 브랜드+상품명(TEXT_CONFIRMED) ·
 * 등록 국내 판매처 · ₩88,000 · 관측 1일 전. 운영 computeMarketIntelligence(GET 재진입 경로)를 가짜 DB 로 실호출한다.
 * 🔴 판정·자격·계산 로직은 바꾸지 않는다 — 이 파일은 «이미 있는 연결» 을 끝까지 잠근다. 외부 호출 0 · DB 쓰기 0.
 * (가짜 DB 하니스는 mi-code-06 과 같은 모양이다.)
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
  throw new Error("외부 호출 차단(MI-SELLER-VERDICT-TO-PRICE-01)");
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
  amount?: number;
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
    price_amount: o.amount ?? 88000,
    price_currency: o.currency ?? "KRW",
    market: o.market ?? "KR",
    system_verdict: o.verdict === undefined ? "SAME" : o.verdict,
    match_truth: o.truth === undefined ? "STRONG_IDENTIFIER" : o.truth,
    price_tier: "EXACT",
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

/** Hug 국내 후보 모양 — 상품명 근거 SAME(품번 없음) · COMPARISON · 국내 목록 생산자. */
function nameOnly(o: { human?: string | null; seen?: string; snapshotId?: string | null; domain?: string } = {}) {
  krReview({ human: o.human ?? null, truth: "TEXT_CONFIRMED", seen: o.seen ?? daysAgo(1), domain: o.domain });
  const r = tables.candidate_reviews![tables.candidate_reviews!.length - 1];
  r.price_tier = "COMPARISON";
  r.source = "DOMESTIC_LISTING";
  r.match_reasons = ["근거: 핵심 조합 브랜드+상품명 일치"];
  if (o.snapshotId !== undefined) r.snapshot_id = o.snapshotId;
}
const includedUrls = (r: Record<string, any>) => (r.domesticPriceEvidence?.included ?? []).map((x: any) => x.url);

describe("P — 판매자 확정 전후(재진입 GET)", () => {
  it("P-1 확정 전 — 판정 SAME 이어도 BASIS_NAME_ONLY 로 국내 가격 집계 0", async () => {
    nameOnly();
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("BASIS_NAME_ONLY");
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
    expect(includedUrls(r)).not.toContain(KR_URL);
  });

  it("P-2 판매자 SAME 확정 후 — 국내 가격 Evidence 로 들어가고 ₩88,000 이 국내 최저가가 된다", async () => {
    nameOnly({ human: "SAME" });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBeNull();
    expect(inDomestic(r, KR_URL)).toBe(true);
    expect(domLowest(r)).toBe(88000);
    expect(includedUrls(r)).toContain(KR_URL);
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
  });

  it("P-3 판매 판단까지 이어진다 — 국내 근거가 EXACT 로 서고 판단 요인 「동일상품 국내 가격」이 확인됨이 된다", async () => {
    nameOnly();
    const before = await getRun();
    seed();
    nameOnly({ human: "SAME" });
    const after = await getRun();
    const dom = (r: Record<string, any>) => r.sellerDecision?.factors?.find((f: any) => f.key === "domesticPrice")?.level;
    expect(dom(before)).toBe("unknown");
    expect(dom(after)).toBe("high");
    expect(before.domesticCompetition?.sellerCount ?? 0).toBe(0);
    expect(after.domesticCompetition?.sellerCount).toBe(1);
    expect(after.domesticCompetition?.lowestPriceKrw).toBe(88000);
  });

  it("P-4 🔴 관측 시각은 판정 시각이 아니라 가격을 본 시각이다(재관측 0)", async () => {
    nameOnly({ human: "SAME" });
    const r = await getRun();
    expect(r.domesticCompetition?.lowestPriceCheckedAt).toBe(new Date(daysAgo(1)).toISOString());
  });

  it("P-5 재진입(GET)과 같은 확정이 있는 새 분석(POST)이 같은 국내 결과를 낸다", async () => {
    nameOnly({ human: "SAME" });
    const g = await getRun();
    const live = { ...krLive(), priceTier: "EXACT", matchTruth: "TEXT_CONFIRMED", ceoConfirmedSame: true, domesticAggregationBasis: "SELLER_CONFIRMED" };
    seed();
    const p = await postRun([live]);
    expect(elig(g)).toEqual(elig(p));
    expect(domLowest(g)).toBe(domLowest(p));
    expect(g.domesticCompetition?.tier).toBe(p.domesticCompetition?.tier);
  });
});

describe("N — 막혀야 하는 것", () => {
  it("N-1 판매자 DIFFERENT — 집계 제외(SELLER_DIFFERENT)", async () => {
    nameOnly({ human: "DIFFERENT" });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("BASIS_SELLER_DIFFERENT");
    expect(domLowest(r)).toBeNull();
  });

  it("N-2 판매자 SAME 이어도 관측 30일 초과면 현재 집계 제외(STALE)", async () => {
    nameOnly({ human: "SAME", seen: daysAgo(31) });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("STALE_OVER_30_DAYS");
    expect(domLowest(r)).toBeNull();
  });

  it("N-3 판매자 SAME 이어도 등록부에 없는 판매처는 집계 제외", async () => {
    nameOnly({ human: "SAME", domain: UNREG });
    const r = await getRun();
    expect(inDomestic(r, `https://${UNREG}/p/KR`)).toBe(false);
    expect(domLowest(r)).toBeNull();
  });

  it("N-4 다른 스냅샷의 판매자 SAME 은 이 스냅샷으로 전파되지 않는다", async () => {
    nameOnly({ human: null });
    nameOnly({ human: "SAME", snapshotId: "00000000-0000-4000-8000-0000000000dd" });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("BASIS_NAME_ONLY");
    expect(domLowest(r)).toBeNull();
  });
});
