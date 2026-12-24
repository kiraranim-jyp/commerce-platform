/**
 * 🔵🔵 MI-CODE-05(CPO 승인 2026-12-24) — 해외 소싱 원가 비교의 사람 DIFFERENT 직접 차단.
 *
 * 사람(셀러)이 「다른 상품」으로 확정한 후보는 시스템 SAME 이어도 소싱 원가 비교에서 뺀다(사유 SELLER_DIFFERENT).
 * 🔴 POST(이번 분석)와 GET(재방문)이 같은 결과를 낸다 · 사람 SAME 은 시스템 차단을 풀지 않는다 ·
 *    판정 없는 레거시는 기존 동작 · 해외 참고가격·국내 집계·원가 계산식 불변 · 차단 사유 복원 변경 0.
 *
 * 하니스: 운영 computeMarketIntelligence 를 가짜 DB 로 실호출(mi-code-04 와 같은 방식 · 외부 호출 0).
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
  throw new Error("외부 호출 차단(MI-CODE-05 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { computeMarketIntelligence } = await import("../market-intelligence");
import { readFileSync } from "node:fs";
import path from "node:path";
import { evaluateOverseasSourcing, type SourcingCandidateInput } from "../overseas-sourcing-cost";
import { SOURCING_REASON_LABEL } from "../../../../pipeline/commerce/OverseasCostReviewView";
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


/** candidate_reviews 저장 행(운영 칸 이름 그대로). 기본값 = 3073691b junioredition 행 모양. */
function review(o: {
  url?: string;
  domain?: string;
  amount?: number | null;
  currency?: string | null;
  human?: string | null;
  verdict?: string | null;
  reasons?: string[];
  status?: string | null;
  truth?: string | null;
  soldOut?: boolean | null;
}) {
  const domain = o.domain ?? "junioredition.com";
  (tables.candidate_reviews ??= []).push({
    id: `cr-${tables.candidate_reviews?.length ?? 0}`,
    workspace_id: WS,
    snapshot_id: SNAP,
    origin_code: null,
    candidate_url: o.url ?? `https://${domain}/products/x`,
    candidate_domain: domain,
    candidate_title: "x",
    image_url: null,
    price_amount: o.amount === undefined ? 29.7 : o.amount,
    price_currency: o.currency === undefined ? "GBP" : o.currency,
    market: "OVERSEAS",
    system_verdict: o.verdict === undefined ? "PRESUMED_SAME" : o.verdict,
    match_truth: o.truth === undefined ? "STRONG_IDENTIFIER" : o.truth,
    price_tier: "COMPARISON",
    blockers: o.reasons ?? [],
    human_verdict: o.human === undefined ? "DIFFERENT" : o.human,
    human_note: null,
    source: "OVERSEAS_AUTO",
    first_seen_at: "2026-11-05T03:24:05Z",
    last_seen_at: "2026-11-05T03:24:05Z",
    reviewed_at: o.human ? "2026-11-06T00:00:00Z" : null,
    price_status: o.status === undefined ? "VERIFIED_CURRENT" : o.status,
    sold_out: o.soldOut === undefined ? false : o.soldOut,
    match_reasons: [],
    candidate_sizes: null,
    stock_evidence: null,
  });
}

/** 이번 분석(POST) 후보 — 생산자(sink)가 싣는 칸 그대로. */
function liveCandidate(o: { different?: boolean; same?: boolean; verdict?: string; blockers?: string[]; conflicts?: string[]; amount?: number; basis?: string | null }) {
  return {
    source: "OVERSEAS_AUTO",
    domain: "shop.example.com",
    title: "x",
    discoveredUrl: `https://shop.example.com/products/${o.amount ?? 30}`,
    market: "OVERSEAS",
    basis: "FOREIGN_CURRENCY",
    priceAmount: o.amount ?? 30,
    priceCurrency: "GBP",
    priceKrw: null,
    priceStatus: "VERIFIED_CURRENT",
    priceTier: "COMPARISON",
    matchTruth: "STRONG_IDENTIFIER",
    crossSellerVerdict: o.verdict ?? "SAME",
    crossSellerBlockers: o.blockers ?? [],
    crossSellerConflicts: o.conflicts ?? [],
    ceoConfirmedDifferent: o.different ?? false,
    ceoConfirmedSame: o.same ?? false,
    domesticAggregationBasis: o.basis === undefined ? (o.different ? "SELLER_DIFFERENT" : "CODE_CONFIRMED") : o.basis,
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  seed();
});
afterAll(() => {
  vi.useRealTimers();
});


const reasonOf = (r: Record<string, any>, url: string) => r.sourcingCost?.excluded?.find((x: any) => x.url === url)?.reason ?? null;
const officialUrls = (r: Record<string, any>) => (r.sourcingCost?.options ?? []).map((o: any) => o.url);
const JE = "https://junioredition.com/products/x";

const inSourcing = (r: Record<string, any>, url: string) =>
  [...(r.sourcingCost?.options ?? []), ...(r.sourcingCost?.referenceOptions ?? [])].some((o: any) => o.url === url);
const LIVE = "https://shop.example.com/products/30";

describe("A — 사람 DIFFERENT 직접 차단(소싱 원가)", () => {
  it("A-1 재방문(GET) · 시스템 SAME + 사람 DIFFERENT → SELLER_DIFFERENT 로 제외 · 후보 기록은 남는다", async () => {
    review({ verdict: "SAME", human: "DIFFERENT" });
    const r = await getRun();
    expect(reasonOf(r, JE)).toBe("SELLER_DIFFERENT");
    expect(inSourcing(r, JE)).toBe(false);
    expect(r.sourcingCost.lowestProductPrice?.url ?? null).not.toBe(JE);
    /** 🔴 후보·사람 판정 보존 — 삭제 0 · DB 쓰기 0. */
    expect(r.savedCandidateRows).toHaveLength(1);
    expect(r.savedCandidateRows[0].ceoConfirmedDifferent).toBe(true);
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
  });

  it("A-2 이번 분석(POST) · 시스템 SAME + 사람 DIFFERENT → SELLER_DIFFERENT 로 제외", async () => {
    const r = await postRun([liveCandidate({ different: true })]);
    expect(reasonOf(r, LIVE)).toBe("SELLER_DIFFERENT");
    expect(inSourcing(r, LIVE)).toBe(false);
  });

  it("A-3 POST 와 GET 의 결과가 같다(사람 DIFFERENT · 사람 판정 없음 둘 다)", async () => {
    review({ verdict: "SAME", human: "DIFFERENT", url: LIVE, domain: "shop.example.com", amount: 30 });
    const g1 = await getRun();
    seed();
    const p1 = await postRun([liveCandidate({ different: true })]);
    expect(reasonOf(g1, LIVE)).toBe("SELLER_DIFFERENT");
    expect(reasonOf(p1, LIVE)).toBe(reasonOf(g1, LIVE));
    expect(inSourcing(p1, LIVE)).toBe(inSourcing(g1, LIVE));

    seed();
    review({ verdict: "SAME", human: null, url: LIVE, domain: "shop.example.com", amount: 30 });
    const g2 = await getRun();
    seed();
    const p2 = await postRun([liveCandidate({})]);
    expect(inSourcing(g2, LIVE)).toBe(true);
    expect(inSourcing(p2, LIVE)).toBe(true);
    expect(reasonOf(p2, LIVE)).toBe(reasonOf(g2, LIVE));
  });

  it("A-4 화면 사유 문구 = 「셀러 판단: 다른 상품」", () => {
    expect(SOURCING_REASON_LABEL.SELLER_DIFFERENT).toBe("셀러 판단: 다른 상품");
  });

  it("A-5 판정 변경 → 다음 GET 이 다시 계산한다(DIFFERENT → 판정 취소 시 복귀)", async () => {
    review({ verdict: "SAME", human: "DIFFERENT" });
    expect(reasonOf(await getRun(), JE)).toBe("SELLER_DIFFERENT");
    tables.candidate_reviews![0]!.human_verdict = null;
    expect(inSourcing(await getRun(), JE)).toBe(true);
  });
});

describe("B — 불변(사람 SAME · 레거시 · 비 SAME)", () => {
  it("B-1 사람 SAME 은 시스템 차단을 풀지 않는다(GET · POST · 순수 함수)", async () => {
    review({ verdict: "PRESUMED_SAME", human: "SAME", reasons: ["BRAND_MISMATCH"] });
    expect(reasonOf(await getRun(), JE)).toBe("IDENTITY_NOT_SAME");
    seed();
    const p = await postRun([liveCandidate({ same: true, verdict: "PRESUMED_SAME", blockers: ["BRAND_MISMATCH"], basis: "SELLER_CONFIRMED" })]);
    expect(reasonOf(p, LIVE)).toBe("IDENTITY_NOT_SAME");
    const out = evaluateOverseasSourcing({
      origin: null,
      candidates: [pureCandidate({ blockers: ["BRAND_MISMATCH"], aggregationBasis: "SELLER_CONFIRMED" })],
      quote: pureQuote,
      observedAt: "x",
    });
    expect(out.excluded[0]!.reason).toBe("DISQUALIFYING_BLOCKER");
  });

  it("B-2 사람 판정 없는 레거시 · 사람 SAME + 시스템 SAME → 기존 결과 그대로(참고 후보)", async () => {
    review({ verdict: "SAME", human: null });
    const a = await getRun();
    expect(inSourcing(a, JE)).toBe(true);
    expect(reasonOf(a, JE)).toBe("SIZE_COMPATIBILITY_UNCONFIRMED");
    seed();
    review({ verdict: "SAME", human: "SAME" });
    const b = await getRun();
    expect(inSourcing(b, JE)).toBe(true);
  });

  it("B-3 시스템 SAME 이 아닌 후보는 기존 제외 사유 그대로(IDENTITY_NOT_SAME)", async () => {
    review({ verdict: "PRESUMED_SAME", human: null });
    expect(reasonOf(await getRun(), JE)).toBe("IDENTITY_NOT_SAME");
  });

  it("B-4 순수 함수 · sellerDifferent 를 넘기지 않거나 false 면 결과가 바이트 동일", () => {
    const base = { origin: null, quote: pureQuote, observedAt: "x" } as const;
    for (const c of [pureCandidate({}), pureCandidate({ verdict: "PRESUMED_SAME" }), pureCandidate({ soldOut: true }), pureCandidate({ market: "KR" })]) {
      const a = evaluateOverseasSourcing({ ...base, candidates: [c] });
      const b = evaluateOverseasSourcing({ ...base, candidates: [{ ...c, sellerDifferent: false }] });
      const n = evaluateOverseasSourcing({ ...base, candidates: [{ ...c, sellerDifferent: null }] });
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      expect(JSON.stringify(n)).toBe(JSON.stringify(a));
    }
  });

  it("B-5 순수 함수 · sellerDifferent 는 다른 모든 사유보다 먼저 본다", () => {
    for (const c of [pureCandidate({}), pureCandidate({ market: "KR" }), pureCandidate({ verdict: "PRESUMED_SAME" }), pureCandidate({ amount: null })]) {
      const out = evaluateOverseasSourcing({ origin: null, candidates: [{ ...c, sellerDifferent: true }], quote: pureQuote, observedAt: "x" });
      expect(out.excluded).toEqual([{ domain: c.domain, url: c.url, reason: "SELLER_DIFFERENT" }]);
      expect(out.options).toEqual([]);
      expect(out.referenceOptions).toEqual([]);
    }
  });
});

describe("C — 회귀(해외 참고가격 · 원가 계산식 · 국내)", () => {
  it("C-1 해외 참고가격 집계는 MI-CODE-04 그대로(사람 DIFFERENT 1곳 제외 · 레거시는 포함)", async () => {
    review({ verdict: "SAME", human: "DIFFERENT" });
    const a = await getRun();
    expect(a.candidateOverseasPrice.byCurrency).toEqual({});
    expect(a.candidateOverseasPrice.sellerDifferentCount).toBe(1);
    seed();
    review({ verdict: "SAME", human: null });
    const b = await getRun();
    expect(b.candidateOverseasPrice.byCurrency.GBP.lowestAmount).toBe(29.7);
    expect(b.candidateOverseasPrice.sellerDifferentCount).toBeUndefined();
  });

  it("C-2 원가 계산식 불변 — 레거시 후보의 상품가 원화 = 29.7 × 1800", async () => {
    review({ verdict: "SAME", human: null });
    const r = await getRun();
    const opt = r.sourcingCost.referenceOptions.find((o: any) => o.url === JE);
    expect(opt.productKrw).toBe(53460);
    expect(opt.currency).toBe("GBP");
  });

  it("C-3 배선 — 소싱 후보 매핑이 MI-CODE-04 의 사람 판정 맵을 읽는다 · 국내 축은 읽지 않는다", () => {
    const src = readFileSync(path.resolve(__dirname, "../market-intelligence.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const at = src.indexOf("evaluateOverseasSourcing({");
    const block = src.slice(at, src.indexOf("observedAt: sourcingObservedAt", at));
    expect(block).toMatch(/sellerDifferent:\s*overseasAggregationGuardByUrl\.get\(r\.url\)\?\.sellerDifferent === true/);
    /** 🔴 소싱 매핑은 «한 줄» 만 더한다 — 기존 MI-CODE-04 의 맵 타입·맵 기록·참고가격 입력 셋 + 이번 1. */
    expect(src.match(/sellerDifferent:/g)!.length).toBe(4);
  });
});

function pureCandidate(o: Partial<SourcingCandidateInput>): SourcingCandidateInput {
  return {
    domain: "shop.example.com",
    url: "https://shop.example.com/products/p",
    market: "OVERSEAS",
    currency: "GBP",
    amount: 30,
    verdict: "SAME",
    aggregationBasis: "CODE_CONFIRMED",
    priceTier: "EXACT",
    priceStatus: "VERIFIED_CURRENT",
    blockers: [],
    soldOut: false,
    sizes: null,
    ...o,
  };
}
const pureQuote = () => null;
