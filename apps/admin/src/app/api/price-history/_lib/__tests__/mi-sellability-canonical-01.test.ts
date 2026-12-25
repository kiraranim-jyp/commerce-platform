/**
 * 🔵🔵 MI-SELLABILITY-CANONICAL-01(CPO 확정 2026-12-25) — 대시보드 최종 판매 판단 == 상품 상세 최종 판매 판단.
 * (하니스는 MI-DASHBOARD-DETAIL-PARITY-01 과 같다 — 아래 설명은 그 하니스의 것이다.)
 *
 * 하니스: 운영 `computeMarketIntelligence`(상세 GET · restoreSavedCandidates)와 운영 `computeSnapshotReadiness`
 * (대시보드)를 «같은» 가짜 DB 에서 실호출해 국내 가격 집계를 대조한다(외부 호출 0 · DB 쓰기 0).
 * 🔴 한쪽만 바뀌면 이 계약이 FAIL 한다 — 국내 가격 규칙의 owner 는 둘이 아니라 하나여야 한다.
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
    /** 🔵 `a.eq.x,b.eq.y` 모양만 해석한다(listCeoJudgmentsForReuse 가 쓰는 OR 축). */
    or(expr: string) {
      const alts = expr.split(",").map((p) => {
        const [col, op, ...rest] = p.split(".");
        const val = rest.join(".");
        return (r: Row) => op === "eq" && String(r[col] ?? "") === val;
      });
      preds.push((r) => alts.some((f) => f(r)));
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
  throw new Error("외부 호출 차단(MI-SELLABILITY-CANONICAL-01 테스트)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

/** 대시보드의 SmartStore 준비도는 Naver API 를 부른다 — 이 계약의 축이 아니므로 «미설정» 으로 고정한다. */
vi.mock("../../../naver/_lib/resolve-context", () => ({
  resolveNaverContext: async () => ({ status: "NOT_CONFIGURED", message: "test" }),
}))
const { computeMarketIntelligence } = await import("../market-intelligence");
const { computeSnapshotReadiness } = await import("../../../snapshots/_lib/compute-readiness");
const { loadDomesticCurrentPriceBuckets } = await import("../domestic-current-price-buckets");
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




const ORIGIN = "B226AC009";
const KR_URL = `https://${DOMAIN}/p/KR`;
const LINK_URL = `https://${DOMAIN2}/product/1`;
const OV_URL = "https://thefrontshop.com/products/hug-tee";

function withOriginCode() {
  const s = tables.product_snapshots[0] as any;
  s.title = `Hug Tee ${ORIGIN}`;
  s.workspace.canonicalProduct.title = { value: `Hug Tee ${ORIGIN}`, source: "ORIGINAL" };
  s.workspace.canonicalProduct.sku = { value: ORIGIN, source: "ORIGINAL" };
  s.workspace.canonicalProduct.color = { value: "Light Blue", source: "ORIGINAL" };
}

/** candidate_reviews 저장 행 — snapshot 단위(기본) 또는 상품코드 단위(origin: true). */
function review(o: {
  url?: string;
  domain?: string;
  human?: string | null;
  origin?: boolean;
  market?: string;
  currency?: string;
  amount?: number;
  verdict?: string;
  truth?: string;
  soldOut?: boolean | null;
  seenDaysAgo?: number;
  tier?: string;
}) {
  const domain = o.domain ?? DOMAIN;
  (tables.candidate_reviews ??= []).push({
    id: `cr-${tables.candidate_reviews?.length ?? 0}`,
    workspace_id: WS,
    snapshot_id: o.origin ? null : SNAP,
    origin_code: o.origin ? ORIGIN : null,
    candidate_url: o.url ?? `https://${domain}/p/KR`,
    candidate_domain: domain,
    candidate_title: "Hug Tee",
    image_url: null,
    price_amount: o.origin ? null : (o.amount ?? 88000),
    price_currency: o.origin ? null : (o.currency ?? "KRW"),
    market: o.origin ? null : (o.market ?? "KR"),
    system_verdict: o.origin ? null : (o.verdict ?? "SAME"),
    match_truth: o.origin ? null : (o.truth ?? "STRONG_IDENTIFIER"),
    price_tier: o.origin ? null : (o.tier ?? "EXACT"),
    blockers: [],
    human_verdict: o.human === undefined ? null : o.human,
    human_note: null,
    source: "SELLER_URL",
    first_seen_at: daysAgo(o.seenDaysAgo ?? 3),
    last_seen_at: daysAgo(o.seenDaysAgo ?? 3),
    reviewed_at: o.human ? daysAgo(1) : null,
    price_status: "VERIFIED_CURRENT",
    sold_out: o.soldOut === undefined ? false : o.soldOut,
    match_reasons: [],
    candidate_sizes: null,
    stock_evidence: null,
  });
}

/** 영속 링크 + DOMESTIC_SHOP 관측 1건(최근 · 근거 칸 비어 있는 레거시). */
function link(o: { checkedAt?: string; basis?: string | null } = {}) {
  const checkedAt = o.checkedAt ?? daysAgo(2);
  tables.domestic_product_links.push({
    id: "link-2",
    snapshot_id: SNAP,
    source_id: SRC2,
    external_url: LINK_URL,
    external_product_id: "1",
    match_type: "EXACT",
    match_confidence: 0.95,
    match_reasons: [],
    verified: true,
    status: "ACTIVE",
    match_truth: "STRONG_IDENTIFIER",
    cross_seller_verdict: "SAME",
    aggregation_basis: o.basis ?? null,
    aggregation_basis_source: null,
    created_at: daysAgo(10),
    updated_at: daysAgo(10),
  });
  tables.price_observations.push({
    id: "obs-link-2",
    snapshot_id: SNAP,
    source: "DOMESTIC_SHOP",
    source_label: "두번째 판매처",
    source_product_url: LINK_URL,
    source_ref_id: SRC2,
    currency: "KRW",
    price_amount: 99000,
    price_krw: 99000,
    shipping_cost_amount: null,
    tax_amount: null,
    exchange_rate: null,
    sold_out: false,
    market_code: null,
    market_country: null,
    checked_at: checkedAt,
    created_at: checkedAt,
  });
}

async function getRun() {
  return (await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true })) as Record<string, any>;
}
async function postRun(evidence: unknown[] = []) {
  return (await computeMarketIntelligence(SNAP, WS, evidence as never)) as Record<string, any>;
}

beforeEach(() => {
  registryReadFails = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  seed();
  withOriginCode();
});
afterAll(() => {
  vi.useRealTimers();
});

const elig = (r: Record<string, any>) => r.domesticPriceEligibility as { eligibleUrls: string[]; excluded: Array<{ url: string; reason: string }> };
const reasonOf = (r: Record<string, any>, url: string) => elig(r).excluded.find((x) => x.url === url)?.reason ?? null;
const inDomestic = (r: Record<string, any>, url: string) => elig(r).eligibleUrls.includes(url);
/** 영속 링크 축만 본다(저장 후보 축과 섞지 않는다). */
const linkEligible = (r: Record<string, any>) => r.domesticLinkAggregation.eligible as number;

void reasonOf;
void inDomestic;
void linkEligible;
void postRun;

const { backfillCanonicalProduct } = await import("@commerce/shared");
const { getPriceHistory } = await import("../price-observations");
const { listDomesticProductLinks } = await import("../../../domestic-price-sources/_lib/domestic-product-link");
const RATES = { EUR: 1500, GBP: 1800 };
/** 대시보드의 채널 준비도 계산(마켓 어댑터)은 설명 칸을 읽는다 — 국내 가격 축과 무관한 빈 값만 채운다. */
const product = () =>
  backfillCanonicalProduct({
    description: { value: "", source: "ORIGINAL" },
    descriptionKo: { value: "", source: "ORIGINAL" },
    ...(tables.product_snapshots[0] as any).workspace.canonicalProduct,
  });

/** 신선한 원본가(ORIGIN_FX) 1건 — 상세와 대시보드가 같은 원가를 쓰게 한다(정적 fallback 축을 배제). */
function origin(daysOld = 1) {
  tables.price_observations.push({
    id: `obs-origin-${daysOld}`,
    snapshot_id: SNAP,
    source: "SELLER_ORIGIN",
    source_label: "ORIGIN_FX",
    source_product_url: "https://brand.example.com/products/x",
    source_ref_id: null,
    currency: "EUR",
    price_amount: 50,
    price_krw: 75000,
    shipping_cost_amount: null,
    tax_amount: null,
    exchange_rate: 1500,
    sold_out: false,
    market_code: null,
    market_country: null,
    checked_at: daysAgo(daysOld),
    created_at: daysAgo(daysOld),
  });
}

type Split = { basis: string; exact: any; comparison: any; resolved: any };
const shape = (s: Split) => ({
  basis: s.basis,
  exact: [s.exact.sellerCount, s.exact.lowestPriceKrw, s.exact.averagePriceKrw],
  comparison: [s.comparison.sellerCount, s.comparison.lowestPriceKrw, s.comparison.averagePriceKrw],
  resolvedSellers: s.resolved.sellerCount,
});

/** 대시보드 쪽 버킷 — compute-readiness 가 부르는 그대로의 입력으로 부른다. */
async function dashBuckets() {
  const [domesticShopHistory, naverShoppingHistory, domesticLinks] = await Promise.all([
    getPriceHistory(SNAP, "DOMESTIC_SHOP"),
    getPriceHistory(SNAP, "NAVER_SHOPPING"),
    listDomesticProductLinks(SNAP),
  ]);
  return loadDomesticCurrentPriceBuckets({ snapshotId: SNAP, workspaceId: WS, product: product(), domesticShopHistory, naverShoppingHistory, domesticLinks });
}
async function dashReadiness() {
  return computeSnapshotReadiness(SNAP, WS, product(), undefined, null, RATES);
}

/** 상세·대시보드 버킷·대시보드 판매판단을 함께 뽑아 «같다» 를 단언한다. */
async function both() {
  const detail = await getRun();
  const dash = await dashBuckets();
  const ready = await dashReadiness();
  expect(shape(dash.split as Split)).toEqual(shape(detail.domesticMarketSplit as Split));
  /** 집계 Evidence 수 == 실제 집계 판매처 수(상세의 단일 근거 목록과 같다). */
  expect(dash.split.resolved.sellerCount).toBe((detail.domesticPriceEvidence.included as unknown[]).length);
  /** 대시보드 판매 판단 == 상세 판매 판단(같은 원가 · 같은 국내 근거). */
  expect(ready.price.sellability).toEqual(detail.sellability);
  return { detail, dash, ready };
}


const interest = vi.hoisted(() => ({ v: { ratio: null as number | null, status: "NOT_CONFIGURED" } }));
vi.mock("../market-signals-cache", async (orig) => ({ ...(await orig<object>()), getSearchInterestRatio: async () => interest.v }));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ ok: true, user: { workspaceId: WS } }) }));
function originRow(cost: number, o: { soldOut?: boolean; days?: number } = {}) {
  tables.price_observations.push({ id: "o"+Math.random(), snapshot_id: SNAP, source: "SELLER_ORIGIN", source_label: "ORIGIN_FX", source_product_url: "https://brand.example.com/products/x", source_ref_id: null, currency: "EUR", price_amount: cost/1500, price_krw: cost, shipping_cost_amount: null, tax_amount: null, exchange_rate: 1500, sold_out: o.soldOut ?? false, market_code: null, market_country: null, checked_at: daysAgo(o.days ?? 1), created_at: daysAgo(o.days ?? 1) });
}
const { GET: detailGET } = await import("../../[snapshotId]/route");
const { GET: dashGET } = await import("../../../dashboard/sell-verdict/[snapshotId]/route");
const { resolveSellVerdictCopy } = await import("../../../../pipeline/commerce/DomesticPriceIntelligencePanel");

const params = () => ({ params: Promise.resolve({ snapshotId: SNAP }) });
/** 상세 GET 과 대시보드 판단 GET 을 같은 DB 에서 부르고, 최종 판단이 «같다» 를 먼저 단언한다. */
async function bothVerdict() {
  writes.length = 0;
  const detail = (await (await detailGET(new Request("http://t/"), params())).json()) as Record<string, any>;
  const detailWrites = [...writes];
  writes.length = 0;
  const dash = (await (await dashGET(new Request("http://t/"), params())).json()) as Record<string, any>;
  const dashWrites = [...writes];
  expect(detail.ok).toBe(true);
  expect(dash.ok).toBe(true);
  expect(dash.finalVerdict).toBe(detail.sellerDecision.finalVerdict);
  expect(dash.representativeCode).toBe(detail.representativeVerdict?.code ?? null);
  /** 화면 문구도 같은 함수 · 같은 입력이다. */
  const dCopy = resolveSellVerdictCopy(detail.sellerDecision.finalVerdict, detail.representativeVerdict?.code ?? null);
  const bCopy = resolveSellVerdictCopy(dash.finalVerdict, dash.representativeCode);
  expect(bCopy).toEqual(dCopy);
  /** 시장가격 경쟁력(평균가 기준)은 그대로 보존되어 따로 나간다. */
  expect(dash.marketCompetitiveness).toEqual(detail.sellability);
  return { detail, dash, title: bCopy?.title ?? null, market: dash.marketCompetitiveness.level as string, detailWrites, dashWrites };
}

beforeEach(() => {
  interest.v = { ratio: null, status: "NOT_CONFIGURED" };
});

describe("MI-SELLABILITY-CANONICAL-01 — 대시보드 최종 판매 판단 == 상세", () => {
  it("1 평균가 🟢 / 상세 🔴 비추천 — 대시보드도 비추천(평균가 🟢 는 시장가격 경쟁력으로만)", async () => {
    originRow(60000);
    review({});
    const r = await bothVerdict();
    expect(r.market).toBe("GREEN");
    expect(r.dash.finalVerdict).toBe("NOT_RECOMMENDED");
    expect(r.title).toBe("판매 비추천");
  });
  it("2 평균가 🟢 / 상세 🟡 조건부(검색 관심도 낮음 → 시장 신호 강등)", async () => {
    interest.v = { ratio: 0.05, status: "OK" };
    originRow(40000);
    review({});
    const r = await bothVerdict();
    expect(r.market).toBe("GREEN");
    expect(r.detail.sellerDecision.downgradedByMarket).toBe(true);
    expect(r.dash.finalVerdict).toBe("CONDITIONAL");
    expect(r.title).toBe("조건부 판매");
  });
  it("3 평균가 🟢 / 상세 🟢 판매 추천", async () => {
    originRow(40000);
    review({});
    const r = await bothVerdict();
    expect(r.market).toBe("GREEN");
    expect(r.title).toBe("판매 추천");
  });
  it("4 평균가 🟡 이면 상세도 판매 추천이 될 수 없다(READY 는 국내 EXACT 필요) — 동일상품 근거가 비교 등급뿐인 저가 원가", async () => {
    originRow(20000);
    review({ tier: "COMPARISON" });
    const r = await bothVerdict();
    expect(r.market).toBe("YELLOW");
    expect(r.dash.finalVerdict).not.toBe("RECOMMENDED");
  });
  it("5 원가 미확정(원본 관측 없음 · 정적 가격만)", async () => {
    review({});
    const r = await bothVerdict();
    expect(r.market).toBe("UNKNOWN");
    expect(r.dash.finalVerdict).not.toBe("RECOMMENDED");
  });
  it("6 국내 SAME 근거 없음", async () => {
    originRow(40000);
    const r = await bothVerdict();
    expect(r.market).toBe("YELLOW");
    expect(r.dash.finalVerdict).not.toBe("RECOMMENDED");
  });
  it("7 국내 가격 30일 초과(31일)", async () => {
    originRow(40000);
    review({ seenDaysAgo: 31 });
    const r = await bothVerdict();
    expect(r.detail.domesticMarketSplit.basis).toBe("NONE");
    expect(r.dash.finalVerdict).not.toBe("RECOMMENDED");
  });
  it("8 사람 DIFFERENT", async () => {
    originRow(40000);
    review({ human: "DIFFERENT" });
    const r = await bothVerdict();
    expect(r.detail.domesticMarketSplit.basis).toBe("NONE");
    expect(r.dash.finalVerdict).not.toBe("RECOMMENDED");
  });
  it("9 최신 원본 품절", async () => {
    originRow(40000, { soldOut: true });
    review({});
    const r = await bothVerdict();
    expect(r.market).toBe("UNKNOWN");
    expect(r.dash.finalVerdict).not.toBe("RECOMMENDED");
  });
  it("10 수수료 차감 전후 마진 — 평균가 기준 마진은 높아도 판단은 수수료 차감 후 기준을 따른다", async () => {
    originRow(55000);
    review({});
    const r = await bothVerdict();
    /** 평균가 기준(수수료·물류비 차감 전) 37.5% · 상세(수수료 차감 후) 13.9% · 판정은 후자다. */
    expect(r.dash.marketCompetitiveness.estimatedMarginPercent).toBeGreaterThan(30);
    expect(r.detail.recommendation.netMarginPercent).toBeLessThan(20);
    expect(r.dash.finalVerdict).toBe("NOT_RECOMMENDED");
  });
  it("대시보드 판단 조회는 «최근 열람 시각» 을 바꾸지 않는다(상세 GET 은 바꾼다)", async () => {
    originRow(40000);
    review({});
    const r = await bothVerdict();
    expect(r.detailWrites).toContain("update product_snapshots");
    expect(r.dashWrites).not.toContain("update product_snapshots");
  });
});
