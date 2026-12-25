/**
 * 🔵🔵 MI-STOCK-CODE-01 브랜드 출처 복원(CPO 결정 ① 2026-12-25) — admin 쪽 계약.
 *  6 판정·설명 근거 일치(selectDomesticCandidate 가 match.ts 가 확인한 품번을 같이 쓴다)
 *  7 사람 SAME/DIFFERENT 우선순위 유지
 *  8 저장 행 보호 — 출처 표기 없는 앞 B 정규화(제목/h1 브랜드였을 수 있다)는 CODE_CONFIRMED 로 세지 않는다
 *    (독립 품번 근거가 있으면 기존 그대로) · 기존 국내 집계·freshness 회귀
 *  + 후보 목록 자격(candidate-eligibility)도 같은 gate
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



import { selectDomesticCandidate } from "../run-domestic-price-check";
import { resolveDomesticAggregationProvenance } from "../domestic-price-aggregation-basis";
import { isUnverifiedLeadingBNormalization } from "@commerce/crawler";
import { evaluateCandidateEligibility } from "../../../../pipeline/commerce/candidate-eligibility";

const NORM_LEGACY = "품번 정규화: 원본 B226AC036 ↔ 후보 226AC036 (앞 B 한 글자 표기 차이 · 후보 페이지 브랜드 확인)";
const NORM_STRUCT = `${NORM_LEGACY.slice(0, -1)} · 브랜드 출처=구조화)`;
const DONO_TITLE = "[보보쇼즈] Mush Monster Duo sweatshirt #226AC036";

function review(o: { reasons?: string[]; title?: string; url?: string; human?: string | null; seen?: string; truth?: string; verdict?: string }) {
  (tables.candidate_reviews ??= []).push({
    id: `cr-${tables.candidate_reviews.length}`,
    workspace_id: WS,
    snapshot_id: SNAP,
    origin_code: "B226AC036",
    candidate_url: o.url ?? `https://${DOMAIN}/shop/shopdetail.html?branduid=${3362797 + tables.candidate_reviews.length}`,
    candidate_domain: DOMAIN,
    candidate_title: o.title ?? DONO_TITLE,
    image_url: null,
    price_amount: 138_000,
    price_currency: "KRW",
    market: "KR",
    system_verdict: o.verdict ?? "SAME",
    match_truth: o.truth ?? "STRONG_IDENTIFIER",
    price_tier: "EXACT",
    blockers: [],
    human_verdict: o.human ?? null,
    human_note: null,
    source: "DOMESTIC_LISTING",
    first_seen_at: daysAgo(10),
    last_seen_at: o.seen ?? daysAgo(1),
    reviewed_at: o.human ? daysAgo(1) : null,
    price_status: "VERIFIED_CURRENT",
    sold_out: null,
    match_reasons: o.reasons ?? [NORM_LEGACY],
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

describe("8 — 저장 행 보호(실제 MI 국내 집계 경로)", () => {
  it("8-1 출처 표기 없는 앞 B 정규화 행(B226AC036 모양) → 국내 집계 0 · 저장 행은 그대로", async () => {
    review({});
    const before = JSON.stringify(tables.candidate_reviews);
    const r = await restore();
    expect(included(r)).toEqual([]);
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(JSON.stringify(tables.candidate_reviews)).toBe(before);
    expect(writes.filter((w) => w.includes("candidate_reviews"))).toEqual([]);
  });
  it("8-2 구조화 출처 표기가 있는 정규화 행 → 기존 규칙대로 집계", async () => {
    review({ reasons: [NORM_STRUCT] });
    expect(included(await restore())).toEqual([138_000]);
  });
  it("8-3 독립 품번 근거(제목에 원본 품번이 그대로) 가 있으면 → 기존 정책대로 집계", async () => {
    review({ title: "[보보쇼즈] Mush Monster Duo sweatshirt B226AC036" });
    expect(included(await restore())).toEqual([138_000]);
  });
  it("8-4 정규화 기록이 없는 행 → 영향 0(기존 집계 그대로)", async () => {
    review({ reasons: ["근거: 브랜드 품번 일치"], title: "Bobo Choses B226AC036 sweatshirt" });
    expect(included(await restore())).toEqual([138_000]);
  });
  it("8-5 freshness 회귀 — 31일 지난 정상 행은 여전히 제외", async () => {
    review({ reasons: [NORM_STRUCT], seen: daysAgo(31) });
    expect(included(await restore())).toEqual([]);
  });
  it("8-6 사람 DIFFERENT 는 그대로 차단", async () => {
    review({ reasons: [NORM_STRUCT], human: "DIFFERENT" });
    expect(included(await restore())).toEqual([]);
  });
  it("8-7 판정 순수함수 — 세 갈래", () => {
    expect(isUnverifiedLeadingBNormalization({ matchReasons: [NORM_LEGACY], title: DONO_TITLE, url: "https://x/1" })).toBe(true);
    expect(isUnverifiedLeadingBNormalization({ matchReasons: [NORM_STRUCT], title: DONO_TITLE, url: "https://x/1" })).toBe(false);
    expect(isUnverifiedLeadingBNormalization({ matchReasons: [NORM_LEGACY], title: "x B226AC036", url: "https://x/1" })).toBe(false);
    expect(isUnverifiedLeadingBNormalization({ matchReasons: [], title: DONO_TITLE, url: null })).toBe(false);
  });
});

describe("7 — 사람 판정 우선순위", () => {
  it("7-1 사람 SAME(이번 분석)은 브랜드 미확인 사유가 있어도 SELLER_CONFIRMED — 시스템이 대체하지 않는다", () => {
    expect(
      resolveDomesticAggregationProvenance({ matchTruth: "TEXT_CONFIRMED", ceoConfirmedSame: true, judgementBlockers: ["BRAND_UNCONFIRMED"] } as never).basis,
    ).toBe("SELLER_CONFIRMED");
  });
  it("7-2 사람 DIFFERENT 가 가장 먼저", () => {
    expect(
      resolveDomesticAggregationProvenance({ matchTruth: "EXACT_IDENTIFIER", ceoConfirmedDifferent: true } as never).basis,
    ).toBe("SELLER_DIFFERENT");
  });
});

describe("6 — 판정과 설명이 같은 품번 근거를 쓴다(selectDomesticCandidate)", () => {
  const base = { title: DONO_TITLE, url: "https://www.donokids.com/p/1", price: { amount: 138000, currency: "KRW" }, imageUrl: null, confidence: 0.9, matchLevel: "high" };
  it("6-1 구조화 gate 를 통과한 정규화가 있으면 → 설명 근거도 exact(「unavailable」 동시 기록 없음)", async () => {
    const c = { ...base, modelCodeNormalization: { rule: "LEADING_B", originCode: "B226AC036", candidateToken: "226AC036" }, facts: { brandModelCode: "B226AC036" } };
    const r = await selectDomesticCandidate([c as never], "donokids.com", "B226AC036", async () => null);
    expect(r.modelCodeEvidence).toBe("exact");
    expect(r.domesticModelCode).toBe("B226AC036");
  });
  it("6-2 정규화가 없으면(제목 브랜드 → gate 불통과) → 설명 근거 unavailable · 판정에도 품번 축 없음", async () => {
    const c = { ...base, facts: { brandModelCode: null } };
    const r = await selectDomesticCandidate([c as never], "donokids.com", "B226AC036", async () => null);
    expect(r.modelCodeEvidence).toBe("unavailable");
  });
});

describe("목록 자격 — 같은 gate", () => {
  const input = { originBrand: "Bobo Choses", originModelCode: "B226AC036", originTitle: "Mush Monster Duo sweatshirt", candidateBrand: "Bobo Choses", candidateModelCode: null, candidateTitle: DONO_TITLE, candidateUrl: "https://www.donokids.com/p/1" };
  it("E-1 출처 미기록 → 기존처럼 CODE_LINK", () => {
    expect(evaluateCandidateEligibility(input).reasons).toContain("CODE_LINK");
  });
  it("E-2 TITLE_ALIAS → 정규화 CODE_LINK 없음", () => {
    expect(evaluateCandidateEligibility({ ...input, candidateBrandSource: "TITLE_ALIAS" }).reasons).not.toContain("CODE_LINK");
  });
});

describe("HUMAN-SAME-GET-01 — 사람 SAME 우선순위(CPO 계약 1~6 · 실제 MI 경로)", () => {
  it("H-1 제목 브랜드 정규화(사람 판정 없음) → 시스템 CODE_CONFIRMED 불인정 · 셀러 확인 필요로 빠진다", async () => {
    review({});
    const r = await restore();
    expect(included(r)).toEqual([]);
  });
  it("H-2 같은 스냅샷의 사람 SAME → 제목 정규화가 막혀도 사람 판정으로 집계(가격·관측 시각 그대로)", async () => {
    review({ human: "SAME" });
    const before = JSON.stringify(tables.candidate_reviews);
    const r = await restore();
    expect(included(r)).toEqual([138_000]);
    expect(JSON.stringify(tables.candidate_reviews)).toBe(before);
    expect(writes.filter((w) => w.includes("candidate_reviews"))).toEqual([]);
  });
  it("H-3 사람 SAME 은 스냅샷 범위 — 다른 스냅샷의 같은 URL 사람 SAME 은 이 스냅샷에 적용되지 않는다", async () => {
    review({ url: "https://seller-test.co.kr/shop/shopdetail.html?branduid=1" });
    (tables.candidate_reviews ??= []).push({
      ...(tables.candidate_reviews[0] as Record<string, unknown>),
      id: "other-snap",
      snapshot_id: "00000000-0000-4000-8000-0000000000ff",
      human_verdict: "SAME",
    });
    expect(included(await restore())).toEqual([]);
  });
  it("H-4 사람 DIFFERENT → 기존대로 차단", async () => {
    review({ human: "DIFFERENT" });
    expect(included(await restore())).toEqual([]);
  });
  it("H-5 GET(재방문)과 POST(새 분석)의 사람 판정 결과가 같다", async () => {
    review({ human: "SAME" });
    const get = included(await restore());
    seed();
    tables.candidate_reviews = [];
    const basis = resolveDomesticAggregationProvenance({
      matchTruth: "TEXT_CONFIRMED",
      crossSellerVerdict: "SAME",
      identityBasis: "BRAND_NAME",
      ceoConfirmedSame: true,
      judgementBlockers: [],
    } as never).basis;
    expect(basis).toBe("SELLER_CONFIRMED");
    const post = (await computeMarketIntelligence(SNAP, WS, [
      {
        source: "DOMESTIC_LISTING", domain: DOMAIN, title: DONO_TITLE, discoveredUrl: `https://${DOMAIN}/p/KR`, market: "KR", basis: "KR_TLD",
        priceAmount: 138_000, priceCurrency: "KRW", priceKrw: 138_000, priceStatus: "VERIFIED_CURRENT", priceTier: "COMPARISON",
        matchTruth: "TEXT_CONFIRMED", crossSellerVerdict: "SAME", crossSellerBlockers: [], domesticAggregationBasis: basis,
        ceoConfirmedSame: true, soldOut: null,
      },
    ] as never)) as Record<string, any>;
    expect(included(post)).toEqual(get);
  });
});
