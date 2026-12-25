/**
 * 🔵🔵 MI-CODE-04(CPO 승인 2026-12-24) — 해외 참고가격의 사람 DIFFERENT 직접 차단 + 재방문 복원 사유 반영.
 *
 * ① 사람(셀러)이 「다른 상품」으로 확정한 후보는 해외 금액 집계에서 뺀다(사람 DIFFERENT > 시스템 SAME).
 * ② 저장 사유가 blockers·conflicts 어느 칸으로 복원되든 금액 차단 판단에 넣는다.
 * 🔴 후보·이력·사람 판정은 보존 · 판정 없는 레거시는 기존 동작 · 해외 소싱 원가·국내 집계 입력 불변.
 *
 * 하니스: 운영 computeMarketIntelligence 를 가짜 DB 로 실호출(mi-code-03 과 같은 방식 · 외부 호출 0).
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
  throw new Error("외부 호출 차단(MI-CODE-04 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { computeMarketIntelligence } = await import("../market-intelligence");
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { summarizeCandidateOverseasPrices } from "../candidate-market";
import { buildOverseasReference, sellerDifferentNoteText } from "../../../../pipeline/commerce/overseas-reference";
import { OverseasReferencePrice } from "../../../../pipeline/commerce/OverseasReferencePrice";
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
    system_verdict: o.verdict === undefined ? /* 🔵 MI-QUALITY-STEP4-A — 기본 verdict SAME(대표 금액 자격). 이 파일의 축은 verdict 가 아니다. */ "SAME" : o.verdict,
    match_truth: "TEXT_CONFIRMED",
    price_tier: "COMPARISON",
    blockers: o.reasons ?? [],
    human_verdict: o.human === undefined ? "DIFFERENT" : o.human,
    human_note: null,
    source: "OVERSEAS_AUTO",
    first_seen_at: "2026-11-05T03:24:05Z",
    last_seen_at: "2026-11-05T03:24:05Z",
    reviewed_at: o.human ? "2026-11-06T00:00:00Z" : null,
    price_status: o.status === undefined ? "VERIFIED_CURRENT" : o.status,
    sold_out: null,
    match_reasons: [],
    candidate_sizes: null,
    stock_evidence: null,
  });
}

/** 이번 분석(POST) 후보 — 생산자(sink)가 싣는 칸 그대로. */
function liveCandidate(o: { different?: boolean; verdict?: string; blockers?: string[]; conflicts?: string[]; amount?: number }) {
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
    matchTruth: "TEXT_CONFIRMED",
    crossSellerVerdict: o.verdict ?? /* 🔵 MI-QUALITY-STEP4-A — 기본 verdict SAME(대표 금액 자격). 이 파일의 축은 verdict 가 아니다. */ "SAME",
    crossSellerBlockers: o.blockers ?? [],
    crossSellerConflicts: o.conflicts ?? [],
    ceoConfirmedDifferent: o.different ?? false,
    ceoConfirmedSame: false,
    soldOut: null,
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

describe("A — 사람 DIFFERENT 직접 차단", () => {
  it("A-1 재방문(GET) · 3073691b 실제 저장 행 4건(전부 사람 DIFFERENT) → GBP 29.7 이 해외 최저 확인가에서 빠진다", async () => {
    review({ url: "https://junioredition.com/products/exclusive-handsmock-dress-in-pink-tapestry-by-bonjour", reasons: ["SAME_SELLER_DISTINCT_LISTING"] });
    review({ domain: "villagekids.co.uk", amount: 20, reasons: ["BRAND_MISMATCH", "NO_TITLE_OVERLAP"], status: "UNVERIFIED_SEARCH" });
    review({ domain: "designerkidswear.com", amount: 345, currency: "CAD", reasons: ["BRAND_MISMATCH", "NO_TITLE_OVERLAP"], status: "UNVERIFIED_SEARCH" });
    review({ domain: "kidbizkid.com", amount: null, currency: null, reasons: ["BRAND_MISMATCH", "NO_TITLE_OVERLAP"], status: "UNVERIFIED_SEARCH" });
    const r = await getRun();
    expect(r.candidateOverseasPrice.byCurrency).toEqual({});
    expect(r.candidateOverseasPrice.lowestKrw).toBeNull();
    expect(r.candidateOverseasPrice.sellerDifferentCount).toBe(3);
    /** 🔴 관측은 남는다 — 후보·이력 삭제 0. */
    expect(r.candidateOverseasPrice.count).toBe(3);
    expect(r.candidateOverseasEvidence).toHaveLength(3);
    expect(r.savedCandidateRows).toHaveLength(4);
    expect(r.savedCandidateRows.every((x: any) => x.ceoConfirmedDifferent === true)).toBe(true);
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
  });

  it("A-2 이번 분석(POST) · 사람 DIFFERENT 표시 + 차단 사유 없음 + 확인가 → 금액 집계 제외", async () => {
    const r = await postRun([liveCandidate({ different: true })]);
    expect(r.candidateOverseasPrice.byCurrency).toEqual({});
    expect(r.candidateOverseasPrice.sellerDifferentCount).toBe(1);
    expect(r.candidateOverseasEvidence).toHaveLength(1);
  });

  it("A-3 시스템 SAME + 사람 DIFFERENT → 사람 판정이 이긴다(GET · POST 둘 다)", async () => {
    review({ verdict: "SAME" });
    expect((await getRun()).candidateOverseasPrice.byCurrency).toEqual({});
    seed();
    expect((await postRun([liveCandidate({ different: true, verdict: "SAME" })])).candidateOverseasPrice.byCurrency).toEqual({});
  });

  it("A-4 사람 판정 없는 레거시 후보는 기존 동작 그대로(GET 포함 · POST 포함)", async () => {
    review({ human: null });
    const g = await getRun();
    expect(g.candidateOverseasPrice.byCurrency.GBP).toMatchObject({ count: 1, lowestAmount: 29.7 });
    expect(g.candidateOverseasPrice).not.toHaveProperty("sellerDifferentCount");
    seed();
    const p = await postRun([liveCandidate({ different: false })]);
    expect(p.candidateOverseasPrice.byCurrency.GBP).toMatchObject({ count: 1, lowestAmount: 30 });
  });

  it("A-5 사람 SAME · SIMILAR · 미정(UNDECIDED)은 DIFFERENT 로 취급하지 않는다", async () => {
    for (const h of ["SAME", "SIMILAR", "UNDECIDED"]) {
      seed();
      review({ human: h });
      const r = await getRun();
      expect(r.candidateOverseasPrice.byCurrency.GBP?.lowestAmount, h).toBe(29.7);
    }
  });

  it("A-6 판정 변경 → 다음 GET 이 바뀐 판정으로 다시 집계한다(저장 0)", async () => {
    review({ human: "DIFFERENT" });
    expect((await getRun()).candidateOverseasPrice.byCurrency).toEqual({});
    (tables.candidate_reviews[0] as Row).human_verdict = "SAME";
    expect((await getRun()).candidateOverseasPrice.byCurrency.GBP.lowestAmount).toBe(29.7);
    (tables.candidate_reviews[0] as Row).human_verdict = "DIFFERENT";
    expect((await getRun()).candidateOverseasPrice.byCurrency).toEqual({});
  });

  it("A-7 다른 후보는 남는다 — 사람 DIFFERENT 만 빠지고 최저가가 다음 확인가로 간다", async () => {
    review({ domain: "villagekids.co.uk", amount: 21.2, human: "DIFFERENT" });
    review({ domain: "junioredition.com", amount: 37, human: "SAME" });
    const r = await getRun();
    expect(r.candidateOverseasPrice.byCurrency.GBP).toMatchObject({ count: 1, lowestAmount: 37 });
    expect(r.candidateOverseasPrice.sellerDifferentCount).toBe(1);
  });
});

describe("B — 재방문 복원 사유(blockers · conflicts) 반영", () => {
  it("B-1 GET · 판정 없는 후보의 저장 사유 SAME_SELLER_DISTINCT_LISTING → 금액 제외(관측된 차이로 센다)", async () => {
    review({ human: null, reasons: ["SAME_SELLER_DISTINCT_LISTING"] });
    const r = await getRun();
    expect(r.candidateOverseasPrice.byCurrency).toEqual({});
    expect(r.candidateOverseasPrice.observedDifferenceCount).toBe(1);
  });

  it("B-2 GET · 차단 집합 셋 각각(BRAND_MISMATCH · NO_TITLE_OVERLAP · SAME_SELLER_DISTINCT_LISTING)", async () => {
    for (const reason of ["BRAND_MISMATCH", "NO_TITLE_OVERLAP", "SAME_SELLER_DISTINCT_LISTING"]) {
      seed();
      review({ human: null, reasons: ["MATERIAL", reason] });
      expect((await getRun()).candidateOverseasPrice.byCurrency, reason).toEqual({});
    }
  });

  it("B-3 차단 집합 밖 사유(MATERIAL · AUDIENCE_LINE · BRAND_UNCONFIRMED)는 기존대로 금액에 남는다", async () => {
    review({ human: null, reasons: ["MATERIAL", "AUDIENCE_LINE", "BRAND_UNCONFIRMED"] });
    expect((await getRun()).candidateOverseasPrice.byCurrency.GBP.lowestAmount).toBe(29.7);
  });

  it("B-4 POST · 사유가 blockers 에 있든 conflicts 에 있든 같은 판단", async () => {
    expect((await postRun([liveCandidate({ blockers: ["NO_TITLE_OVERLAP"] })])).candidateOverseasPrice.byCurrency).toEqual({});
    seed();
    expect((await postRun([liveCandidate({ conflicts: ["NO_TITLE_OVERLAP"] })])).candidateOverseasPrice.byCurrency).toEqual({});
    seed();
    expect((await postRun([liveCandidate({ conflicts: ["COLOR", "MODEL_CODE"] })])).candidateOverseasPrice.byCurrency.GBP.lowestAmount).toBe(30);
  });
});

describe("C — 다른 축은 바뀌지 않는다", () => {
  it("C-1 응답 원본(candidateOverseasEvidence)은 그대로 — 해외 소싱 원가 입력 불변(blockers 덮어쓰기 0 · 새 칸 0)", async () => {
    review({ human: "DIFFERENT", reasons: ["SAME_SELLER_DISTINCT_LISTING"] });
    const r = await getRun();
    expect(r.candidateOverseasEvidence[0].blockers).toEqual([]);
    expect(r.candidateOverseasEvidence[0]).not.toHaveProperty("sellerDifferent");
  });

  it("C-2 집계기 — 칸을 넘기지 않으면 결과·모양이 전과 같다(국내 축 호출부)", () => {
    const rec = { market: "KR", currency: "KRW", amount: 100000, priceTier: "COMPARISON" };
    const s = summarizeCandidateOverseasPrices([rec]);
    expect(s.byCurrency.KRW).toMatchObject({ count: 1, lowestAmount: 100000 });
    expect(s).not.toHaveProperty("sellerDifferentCount");
    expect(summarizeCandidateOverseasPrices([{ ...rec, sellerDifferent: true }]).byCurrency).toEqual({});
  });

  it("C-3 국내 참고가격 집계에는 사람 DIFFERENT 칸이 들어가지 않는다(소스)", () => {
    const SRC_MI = readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8");
    const i = SRC_MI.indexOf("domesticTransientRecords.push({");
    const block = SRC_MI.slice(i, SRC_MI.indexOf("});", i));
    expect(block).not.toContain("sellerDifferent");
  });
});

describe("D — 화면 문구(셀러 판단: 다른 상품)", () => {
  it("D-1 문구 owner — 0 이면 null", () => {
    expect(sellerDifferentNoteText(2)).toBe("2곳은 셀러 판단: 다른 상품이라 해외 동일상품 가격에 넣지 않았습니다.");
    expect(sellerDifferentNoteText(0)).toBeNull();
    expect(sellerDifferentNoteText(undefined)).toBeNull();
  });

  it("D-2 금액 블록이 서면 그 안에 사람 판정 제외 줄이 선다(관측된 차이 줄과 분리)", () => {
    const summary = {
      count: 2,
      byCurrency: { GBP: { count: 1, lowestAmount: 37, highestAmount: 37 } },
      byMarket: { OVERSEAS: 2 },
      byPriceTier: { COMPARISON: 2 },
      unverifiedCount: 0,
      observedDifferenceCount: 0,
      sellerDifferentCount: 1,
    };
    expect(buildOverseasReference(summary)?.sellerDifferentNote).toBe(
      "1곳은 셀러 판단: 다른 상품이라 해외 동일상품 가격에 넣지 않았습니다.",
    );
    const html = renderToStaticMarkup(createElement(OverseasReferencePrice, { summary }));
    expect(html).toContain('data-testid="reference-seller-different"');
    expect(html).toContain("셀러 판단: 다른 상품");
  });

  it("D-3 금액 블록이 서지 않아도 요약 칸이 사유를 말한다 · 빈 화면 문구도 그 수를 센다(소스 배선)", () => {
    const MPC = readFileSync(
      path.join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "MarketPriceComparison.tsx"),
      "utf8",
    );
    expect(MPC).toContain("market-seller-different-");
    expect(MPC).toContain("sellerDifferentNoteText(reference?.sellerDifferentCount)");
    expect(MPC).toContain("(reference?.sellerDifferentCount ?? 0)");
  });
});
