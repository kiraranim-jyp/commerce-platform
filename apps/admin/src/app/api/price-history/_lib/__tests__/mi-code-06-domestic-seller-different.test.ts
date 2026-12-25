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
  throw new Error("외부 호출 차단(MI-CODE-06 테스트)");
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

describe("A — 사람 DIFFERENT 는 GET 에서도 국내 집계에서 빠진다", () => {
  it("A-1 재방문(GET) · 시스템 SAME + 사람 DIFFERENT → BASIS_SELLER_DIFFERENT 로 제외 · 후보 기록 보존 · DB 쓰기 0", async () => {
    krReview({ human: "DIFFERENT" });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("BASIS_SELLER_DIFFERENT");
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(domLowest(r)).toBeNull();
    expect(r.savedCandidateRows).toHaveLength(1);
    expect(r.savedCandidateRows[0].ceoConfirmedDifferent).toBe(true);
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
  });

  it("A-2 이번 분석(POST) · 같은 후보 → 같은 사유로 제외", async () => {
    const r = await postRun([krLive({ different: true })]);
    expect(reasonOf(r, KR_URL)).toBe("BASIS_SELLER_DIFFERENT");
    expect(domLowest(r)).toBeNull();
  });

  it("A-3 POST 와 GET 의 국내 결과가 같다(사람 DIFFERENT 와 판정 없음 둘 다)", async () => {
    krReview({ human: "DIFFERENT" });
    const g1 = await getRun();
    const p1 = await postRun([krLive({ different: true })]);
    expect(elig(g1)).toEqual(elig(p1));
    expect(domLowest(g1)).toEqual(domLowest(p1));
    seed();
    krReview({ human: null });
    const g2 = await getRun();
    const p2 = await postRun([krLive()]);
    expect(elig(g2)).toEqual(elig(p2));
    expect(domLowest(g2)).toBe(88000);
    expect(domLowest(p2)).toBe(88000);
  });

  it("A-4 두 후보 중 사람 DIFFERENT 만 빠지고 나머지가 최저가가 된다", async () => {
    krReview({ human: "DIFFERENT", amount: 70000 });
    krReview({ human: null, domain: DOMAIN2, amount: 95000 });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(false);
    expect(inDomestic(r, `https://${DOMAIN2}/p/KR`)).toBe(true);
    expect(domLowest(r)).toBe(95000);
  });
});

describe("B — 바뀌지 않아야 하는 것", () => {
  it("B-1 판정 없는 레거시 · 사람 SAME → 기존 그대로 집계", async () => {
    krReview({ human: null });
    expect(inDomestic(await getRun(), KR_URL)).toBe(true);
    seed();
    krReview({ human: "SAME" });
    const r = await getRun();
    expect(inDomestic(r, KR_URL)).toBe(true);
    expect(reasonOf(r, KR_URL)).toBeNull();
  });

  it("B-2 🔵 HUMAN-SAME-GET-01(CPO 2026-12-25) — 이 스냅샷의 사람 SAME 은 POST 와 같이 SELLER_CONFIRMED · 상품명 근거(TEXT_CONFIRMED)도 집계된다", async () => {
    krReview({ human: null, truth: "TEXT_CONFIRMED" });
    const before = reasonOf(await getRun(), KR_URL);
    seed();
    krReview({ human: "SAME", truth: "TEXT_CONFIRMED" });
    const after = reasonOf(await getRun(), KR_URL);
    expect(before).not.toBeNull();
    expect(before).not.toBe("BASIS_SELLER_DIFFERENT");
    /** 🔴 예전 단언(after === before)은 MI-CODE-06 의 범위 제한이었고 POST 와 어긋났다 — CPO 계약 5 로 뒤집는다. */
    expect(after).toBeNull();
  });

  it("B-3 30일 신선도 · 미등록 판매처 제외는 그대로(사람 판정 없음)", async () => {
    krReview({ human: null, seen: daysAgo(40) });
    expect(reasonOf(await getRun(), KR_URL)).toBe("STALE_OVER_30_DAYS");
    seed();
    krReview({ human: null, domain: UNREG });
    const r = await getRun();
    expect(inDomestic(r, `https://${UNREG}/p/KR`)).toBe(false);
    expect(reasonOf(r, `https://${UNREG}/p/KR`)).not.toBe("BASIS_SELLER_DIFFERENT");
  });

  it("B-4 해외 후보 · 사람 DIFFERENT — 해외 참고가격 · 소싱 원가 결과 불변(MI-CODE-04/05 유지)", async () => {
    const OV = "https://junioredition.com/products/x";
    krReview({ human: "DIFFERENT", url: OV, domain: "junioredition.com", market: "OVERSEAS", currency: "GBP", amount: 29.7 });
    const r = await getRun();
    expect(r.sourcingCost?.excluded?.find((x: any) => x.url === OV)?.reason).toBe("SELLER_DIFFERENT");
    expect(r.candidateOverseasPrice?.sellerDifferentCount ?? 0).toBe(1);
    expect(elig(r).excluded.find((x) => x.url === OV)).toBeUndefined();
  });

  it("B-5 배선 — 복원 매퍼가 사람 DIFFERENT 를 SELLER_DIFFERENT 근거로 둔다", () => {
    const src = readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    expect(src).toMatch(/domesticAggregationBasis:\s*r\.ceoConfirmedDifferent === true\s*\?\s*"SELLER_DIFFERENT"/);
  });
});
