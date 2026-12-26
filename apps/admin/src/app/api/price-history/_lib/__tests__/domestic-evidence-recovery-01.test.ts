/**
 * 🔵 DOMESTIC-EVIDENCE-RECOVERY-01 — 「후보 없음」과 「후보는 있으나 집계 제외」를 가른다.
 * 테스트 인프라(가짜 supabase · 외부 호출 차단)는 mi-code-03 과 같은 모양이다.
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

/** 저장 링크 1건 + 그 관측 1건. 기본값 = 32f7b651 의 포레포레 모양(SIMILAR · STRONG · verified · basis 없음). */
function link(o: {
  src?: string;
  domain?: string;
  verdict?: string | null;
  matchTruth?: string;
  verified?: boolean;
  checkedAt: string;
  price?: number;
  basis?: string | null;
}) {
  const src = o.src ?? SRC;
  const domain = o.domain ?? DOMAIN;
  const url = `https://${domain}/product/1`;
  tables.domestic_product_links.push({
    id: `link-${src}`,
    snapshot_id: SNAP,
    source_id: src,
    external_url: url,
    external_product_id: "1",
    match_type: "REVIEW_REQUIRED",
    match_confidence: 0.38,
    match_reasons: [],
    verified: o.verified ?? true,
    status: "ACTIVE",
    match_truth: o.matchTruth ?? "STRONG_IDENTIFIER",
    cross_seller_verdict: o.verdict === undefined ? "SIMILAR" : o.verdict,
    aggregation_basis: o.basis ?? null,
    aggregation_basis_source: null,
    created_at: "2026-09-22T00:00:00Z",
    updated_at: "2026-09-22T00:00:00Z",
  });
  tables.price_observations.push({
    id: `obs-${src}-${o.checkedAt}`,
    snapshot_id: SNAP,
    source: "DOMESTIC_SHOP",
    source_label: domain === DOMAIN ? "테스트 판매처" : "두번째 판매처",
    source_product_url: url,
    source_ref_id: src,
    currency: "KRW",
    price_amount: o.price ?? 258000,
    price_krw: o.price ?? 258000,
    shipping_cost_amount: null,
    tax_amount: null,
    exchange_rate: null,
    sold_out: false,
    market_code: null,
    market_country: null,
    checked_at: o.checkedAt,
    created_at: o.checkedAt,
  });
}

function candidate(domain: string, price: number, observedAt?: string) {
  return {
    source: "SELLER_URL",
    domain,
    title: "Test Tee",
    discoveredUrl: `https://${domain}/p/KR`,
    market: "KR",
    basis: "KR_TLD",
    priceAmount: price,
    priceCurrency: "KRW",
    priceKrw: price,
    priceStatus: "VERIFIED_CURRENT",
    priceTier: "EXACT",
    matchTruth: "EXACT_IDENTIFIER",
    crossSellerVerdict: "SAME",
    crossSellerBlockers: [],
    domesticAggregationBasis: "CODE_CONFIRMED",
    soldOut: null,
    ...(observedAt ? { observedAt } : {}),
  } as never;
}

async function run(evidence: unknown[] | null = null) {
  const r = (await computeMarketIntelligence(SNAP, WS, evidence as never)) as Record<string, any>;
  expect(r).not.toBeNull();
  return r;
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

/** 43c96068(Stamp Bloom) 모양 — 등록부에서 «꺼 둔» 공식 판매처의 EXACT 저장 링크. */
function disableSource(id: string) {
  for (const s of tables.domestic_price_sources) if (s.id === id) s.enabled = false;
}

describe("R — 집계에서 빠진 저장 링크도 응답에서 사라지지 않는다", () => {
  it("R-1 Stamp 모양: 비활성 판매처 · EXACT · 122일 전 ₩202,000 → 집계 0 · 참고 줄 1(SELLER_INELIGIBLE + STALE · DISABLED)", async () => {
    disableSource(SRC);
    link({ verdict: null, matchTruth: "EXACT_IDENTIFIER", basis: "CODE_CONFIRMED", checkedAt: daysAgo(122), price: 202000 });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(r.domesticCompetition.lowestPriceKrw).toBeNull();
    expect(r.domesticPriceEvidence.included).toEqual([]);
    expect(r.domesticPriceEvidence.linkReference).toHaveLength(1);
    expect(r.domesticPriceEvidence.linkReference[0]).toMatchObject({
      priceKrw: 202000,
      ageDays: 122,
      origin: "SAVED_LINK",
      reasons: ["SELLER_INELIGIBLE", "STALE"],
      sourceEligibility: "DISABLED",
    });
    /** 🔴 집계 카운트는 전과 같다 — 판매처 자격으로 빠진 1건. */
    expect(r.domesticLinkAggregation.excludedBySourceEligibility).toBe(1);
    expect(r.domesticLinkAggregation.excludedBySourceEligibilityReason).toEqual({ DISABLED: 1 });
    expect(r.domesticLinkAggregation.excludedStale).toBe(0);
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
    /** 외부 요청은 기존 MI 의 환율 조회(차단됨) 하나뿐 — 국내 판매처·검색 요청 0. */
    expect(fetchCalls.filter((u) => !u.includes("frankfurter"))).toEqual([]);
  });

  it("R-2 비활성 판매처의 «신선한» SAME 가격도 집계하지 않는다 — 사유는 SELLER_INELIGIBLE 하나(과거 아님)", async () => {
    disableSource(SRC);
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(3), price: 88000 });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(r.domesticPriceEvidence.linkReference).toHaveLength(1);
    expect(r.domesticPriceEvidence.linkReference[0].reasons).toEqual(["SELLER_INELIGIBLE"]);
    expect(domesticLinkReferenceText(r.domesticPriceEvidence.linkReference[0])).toMatch(/^참고가격 /);
  });

  it("R-3 등록부에 없는 판매처(NOT_REGISTERED)도 같은 방식 — 국내 판매처로 승격하지 않고 사유를 남긴다", async () => {
    tables.domestic_price_sources = tables.domestic_price_sources.filter((s) => s.id !== SRC);
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(5), price: 91000 });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(r.domesticPriceEvidence.linkReference[0]).toMatchObject({ reasons: ["SELLER_INELIGIBLE"], sourceEligibility: "NOT_REGISTERED" });
  });

  it("R-4 식별 근거가 가격 집계 기준에 못 미치는 링크 — BASIS_INSUFFICIENT 로 남고 집계 0(SAME 승격 0)", async () => {
    link({ verdict: null, matchTruth: "TEXT_CONFIRMED", basis: "TEXT_ONLY", checkedAt: daysAgo(4), price: 77000 });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    const refs = r.domesticPriceEvidence.linkReference;
    expect(refs).toHaveLength(1);
    expect(refs[0].reasons).toContain("BASIS_INSUFFICIENT");
    expect(refs[0].reasons).not.toContain("SELLER_INELIGIBLE");
  });

  it("R-5 품절 관측은 참고 줄로도 남기지 않는다(기존 규칙과 같다)", async () => {
    disableSource(SRC);
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(3), price: 88000 });
    tables.price_observations[0].sold_out = true;
    const r = await run();
    expect(r.domesticPriceEvidence.linkReference).toEqual([]);
  });

  it("R-6 회귀 — Lulu 모양(적격 판매처 · SIMILAR · 92일)은 이전과 같은 사유 둘", async () => {
    link({ checkedAt: daysAgo(92) });
    const r = await run();
    expect(r.domesticPriceEvidence.linkReference[0].reasons).toEqual(["NOT_SAME_VERDICT", "STALE"]);
    expect(r.domesticPriceEvidence.linkReference[0].sourceEligibility).toBeUndefined();
  });

  it("R-7 회귀 — 적격 SAME 신선 링크는 그대로 집계에 들어가고 참고 줄이 생기지 않는다", async () => {
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(2), price: 88000 });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(1);
    expect(r.domesticCompetition.lowestPriceKrw).toBe(88000);
    expect(r.domesticPriceEvidence.linkReference).toEqual([]);
  });

  it("R-8 적격 판매처 하나 + 비활성 판매처 하나 — 집계는 적격 하나만 · 비활성은 참고 줄", async () => {
    link({ src: SRC, domain: DOMAIN, verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(2), price: 88000 });
    link({ src: SRC2, domain: DOMAIN2, verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(2), price: 70000 });
    disableSource(SRC2);
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(1);
    expect(r.domesticCompetition.lowestPriceKrw).toBe(88000);
    expect(r.domesticPriceEvidence.linkReference.map((x: { priceKrw: number }) => x.priceKrw)).toEqual([70000]);
  });
});

describe("U — 같은 판매처 관측이 여러 건이면 한 줄(Production 실측: 쿼리만 다른 URL 14건)", () => {
  it("U-1 비활성 판매처 · 관측 3건(URL 쿼리 상이) → 참고 줄 1 · 가장 최근 관측", async () => {
    disableSource(SRC);
    link({ verdict: null, matchTruth: "EXACT_IDENTIFIER", basis: "CODE_CONFIRMED", checkedAt: daysAgo(123), price: 202000 });
    const extra = (d: number, q: string, price: number) =>
      tables.price_observations.push({ ...tables.price_observations[0], id: "o" + q, source_product_url: "https://" + DOMAIN + "/product/1?_psid=" + q, price_amount: price, price_krw: price, checked_at: daysAgo(d), created_at: daysAgo(d) });
    extra(122, "a", 202000);
    extra(130, "b", 199000);
    const r = await run();
    expect(r.domesticPriceEvidence.linkReference).toHaveLength(1);
    expect(r.domesticPriceEvidence.linkReference[0]).toMatchObject({ ageDays: 122, priceKrw: 202000 });
    expect(r.domesticLinkAggregation.excludedBySourceEligibility).toBe(3);
  });
  it("U-2 서로 다른 두 판매처는 각자 한 줄", async () => {
    link({ src: SRC, domain: DOMAIN, verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(2), price: 88000 });
    link({ src: SRC2, domain: DOMAIN2, verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(2), price: 70000 });
    disableSource(SRC);
    disableSource(SRC2);
    const r = await run();
    expect(r.domesticPriceEvidence.linkReference).toHaveLength(2);
  });
});

describe("S — 화면 문구(내부 토큰 노출 0)", () => {
  const base = { sellerLabel: "Bobo Choses Korea(공식)", url: "u", priceKrw: 202000, checkedAt: null, ageDays: 122, origin: "SAVED_LINK" as const };
  it("S-1 비활성 + 30일 초과 — 「과거 참고가격」 · 꺼 둔 판매처 · 30일 · 반영 안 됨", () => {
    const t = domesticLinkReferenceText({ ...base, reasons: ["SELLER_INELIGIBLE", "STALE"], sourceEligibility: "DISABLED" });
    expect(t).toBe(
      "과거 참고가격 Bobo Choses Korea(공식) ₩202,000 · 122일 전 확인 — 국내 가격 비교에 쓰지 않도록 꺼 둔 판매처라 관측 후 30일이 지나 현재 시장가격·마진에는 반영되지 않습니다",
    );
    expect(t).not.toMatch(/DISABLED|SELLER_INELIGIBLE|STALE/);
  });
  it("S-2 미등록 · 근거 부족 문장", () => {
    expect(domesticLinkReferenceText({ ...base, ageDays: 3, reasons: ["SELLER_INELIGIBLE"], sourceEligibility: "NOT_REGISTERED" })).toContain("등록되지 않은 판매처라");
    expect(domesticLinkReferenceText({ ...base, ageDays: 3, reasons: ["BASIS_INSUFFICIENT"] })).toContain("동일상품 근거가 가격 비교 기준에 못 미쳐");
  });
  it("S-3 기존 문장 불변 — Lulu(NOT_SAME + STALE)", () => {
    expect(domesticLinkReferenceText({ ...base, sellerLabel: "포레포레", priceKrw: 258000, ageDays: 95, reasons: ["NOT_SAME_VERDICT", "STALE"] })).toBe(
      "과거 참고가격 포레포레 ₩258,000 · 95일 전 확인 — 동일상품으로 확정되지 않았고 관측 후 30일이 지나 현재 시장가격·마진에는 반영되지 않습니다",
    );
  });
});

describe("T — 범위 경계(소스 · 주석 제외)", () => {
  const mi = readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  it("T-1 판매처 자격·근거 제외의 continue 는 그대로 — 참고 줄은 제외 분기 안에서 쌓고 그 분기가 끊는다(집계 진입 0)", () => {
    for (const [call, gate] of [
      ["pushIneligibleLinkReference(record, \"SELLER_INELIGIBLE\", linkEligibility);", "if (linkEligibility !== \"ELIGIBLE\") {"],
      ["pushIneligibleLinkReference(record, \"BASIS_INSUFFICIENT\", null);", "if (linkBasis == null || !qualifiesForDomesticPriceAggregation(linkBasis)) {"],
    ] as const) {
      const g = mi.indexOf(gate);
      const at = mi.indexOf(call, g);
      const cont = mi.indexOf("continue;", g);
      expect(g).toBeGreaterThan(0);
      /** 참고 줄은 그 제외 분기 «안» 에서 쌓고, 같은 분기는 continue 로 집계 루프를 끊는다. */
      expect(at).toBeGreaterThan(g);
      expect(cont).toBeGreaterThan(at);
      expect(mi.slice(g, cont)).not.toContain("exactShopRecords.push");
    }
  });
  it("T-2 검색·외부 호출 경로를 건드리지 않았다 — 이 파일에 fetch 호출 0", () => {
    expect(mi).not.toMatch(/\bfetch\(/);
  });
});
