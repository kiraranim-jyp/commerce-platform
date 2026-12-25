/**
 * 🔵🔵 MI-DASHBOARD-DETAIL-PARITY-01(CPO 승인 2026-12-25) — 대시보드와 상품 상세가 «같은» 국내 가격 근거를 읽는다.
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
  throw new Error("외부 호출 차단(MI-DASHBOARD-DETAIL-PARITY-01 테스트)");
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

describe("P-1 등록 판매처 · SAME 저장 후보 — 양쪽 모두 집계", () => {
  it("저장 후보 ₩88,000(EXACT · SAME · 등록) → 상세·대시보드 모두 국내 동일상품 1곳 · 판매 판단 일치", async () => {
    origin();
    review({});
    const { detail, dash, ready } = await both();
    expect(detail.domesticMarketSplit.exact.sellerCount).toBe(1);
    expect(dash.split.exact.lowestPriceKrw).toBe(88000);
    expect(dash.restoredIncluded).toBe(1);
    expect(ready.price.sellability.title).not.toBe("국내 동일상품 확인 필요");
  });
});

describe("P-2 등록부·Identity 게이트 — 양쪽 모두 제외", () => {
  it("미등록 판매처 저장 후보는 양쪽 모두 0", async () => {
    origin();
    review({ domain: UNREG, url: `https://${UNREG}/p/KR` });
    const { detail, ready } = await both();
    expect(detail.domesticMarketSplit.basis).toBe("NONE");
    expect(ready.price.sellability.title).toBe("국내 동일상품 확인 필요");
  });
  it("SAME 이 아닌 후보(SIMILAR · 상품명만 일치)는 양쪽 모두 0", async () => {
    origin();
    review({ verdict: "SIMILAR", truth: "TEXT_CONFIRMED", tier: "COMPARISON" });
    const { detail } = await both();
    expect(detail.domesticMarketSplit.basis).toBe("NONE");
  });
});

describe("P-3 사람 DIFFERENT — 양쪽 모두 제외", () => {
  it("스냅샷 단위 사람 DIFFERENT", async () => {
    origin();
    review({ human: "DIFFERENT" });
    const { detail } = await both();
    expect(detail.domesticMarketSplit.basis).toBe("NONE");
  });
  it("상품코드 단위 사람 DIFFERENT(listCeoJudgmentsForReuse)", async () => {
    origin();
    review({});
    review({ url: KR_URL, human: "DIFFERENT", origin: true });
    const { detail } = await both();
    expect(detail.domesticMarketSplit.basis).toBe("NONE");
  });
  it("영속 링크에 분석 뒤 내린 사람 DIFFERENT — 대시보드도 뺀다(전에는 넣었다)", async () => {
    origin();
    link();
    review({ url: LINK_URL, domain: DOMAIN2, human: "DIFFERENT", origin: true });
    const { detail, dash } = await both();
    expect(detail.domesticMarketSplit.basis).toBe("NONE");
    expect(dash.exactShopRecords).toHaveLength(0);
  });
});

describe("P-4 30일 경계 — 양쪽 같은 술어", () => {
  it("저장 후보 30일째 포함 · 31일 제외", async () => {
    origin();
    review({ seenDaysAgo: 30 });
    expect((await both()).detail.domesticMarketSplit.exact.sellerCount).toBe(1);
    seed();
    withOriginCode();
    origin();
    review({ seenDaysAgo: 31 });
    expect((await both()).detail.domesticMarketSplit.exact.sellerCount).toBe(0);
  });
  it("영속 링크 31일 초과 관측은 현재 집계에서 빠지고 상세의 과거 참고가격으로만 남는다", async () => {
    origin();
    link({ checkedAt: daysAgo(31) });
    const { detail, dash } = await both();
    expect(dash.split.basis).toBe("NONE");
    expect((detail.domesticPriceEvidence.linkReference as unknown[]).length).toBe(1);
  });
  it("영속 링크 신선 관측(SAME · 등록)은 양쪽 모두 집계", async () => {
    origin();
    link();
    const { dash } = await both();
    expect(dash.split.exact.lowestPriceKrw).toBe(99000);
  });
});

describe("P-5 판매처 수 ≠ Identity 후보 수 · 혼합 근거", () => {
  it("영속 링크 + 저장 후보 + 제외 후보가 섞여도 집계 판매처 수가 상세와 같다", async () => {
    origin();
    link();
    review({});
    review({ domain: UNREG, url: `https://${UNREG}/p/KR` });
    review({ url: `https://${DOMAIN}/p/OTHER`, human: "DIFFERENT" });
    const { detail, dash } = await both();
    expect(dash.split.resolved.sellerCount).toBe(2);
    /** Identity 쪽(화면 후보 행)은 판매처 수와 다른 숫자다 — 둘을 합치지 않는다. */
    expect((detail.savedCandidateRows as unknown[]).length).toBeGreaterThan(dash.split.resolved.sellerCount);
  });
});

describe("P-6 변경하지 않은 것", () => {
  it("대시보드는 판매가(priceOverrideKrw)를 바꾸지 않고 그대로 읽는다 · DB 쓰기 0", async () => {
    origin();
    review({});
    (tables.product_snapshots[0] as any).workspace.canonicalProduct.priceOverrideKrw = { value: 120000, source: "USER" };
    const ready = await dashReadiness();
    expect(ready.price.currentSellingPriceKrw).toBe(120000);
    expect(ready.price.domesticLowestPriceKrw).toBe(88000);
    expect(writes).toEqual([]);
  });
  it("대시보드 계산 범위(최근 20개 · 최대 30개)는 그대로다", () => {
    const route = readFileSync(path.join(__dirname, "..", "..", "..", "dashboard", "readiness", "route.ts"), "utf8");
    expect(route).toContain('Math.min(Number(searchParams.get("limit")) || 20, 30)');
    expect(route).toContain("listRecentSnapshotsFull(auth.user.workspaceId, limit)");
  });
});
