/**
 * 🔵🔵 IDENTITY-MI-CONSISTENCY-01(CPO 승인 2026-12-24) — 사람 판정의 범위를 POST·GET·영속 링크에서 하나로 맞춘다.
 *
 * ① 영속 링크 — 분석 뒤에 내린 사람 DIFFERENT 를 읽는 쪽에서 반영한다(SELLER_DIFFERENT · 저장 행 수정 0).
 * ② 상품코드(origin_code) 단위 사람 DIFFERENT 를 GET 도 POST 와 같은 리더(listCeoJudgmentsForReuse)로 읽는다.
 * ③ 상품코드 단위 사람 SAME 은 가격 자격 입력이 아니다(가격 자격 SAME 은 스냅샷 한정 · CORE-2AA).
 * 🔴 엇갈리는 판정은 적용하지 않는다 · 사람 SAME 은 근거를 올리지 않는다 · 30일 신선도·해외 계산식 불변 · DB 쓰기 0.
 *
 * 하니스: 운영 computeMarketIntelligence 를 가짜 DB 로 실호출(mi-code-06 과 같은 방식 · 외부 호출 0).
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
  throw new Error("외부 호출 차단(IDENTITY-MI-CONSISTENCY-01 테스트)");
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
    price_tier: o.origin ? null : "EXACT",
    blockers: [],
    human_verdict: o.human === undefined ? null : o.human,
    human_note: null,
    source: "SELLER_URL",
    first_seen_at: daysAgo(3),
    last_seen_at: daysAgo(3),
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

describe("0 — 하니스 전제", () => {
  it("원상품 품번이 DNA 에서 읽힌다(상품코드 단위 판정의 열쇠)", async () => {
    const { buildProductIdentityDna, backfillCanonicalProduct } = await import("@commerce/shared");
    const p = backfillCanonicalProduct((tables.product_snapshots[0] as any).workspace.canonicalProduct);
    expect(buildProductIdentityDna(p).brandModelCode?.toUpperCase()).toBe(ORIGIN);
  });
});

describe("① 영속 링크 — 분석 뒤 사람 DIFFERENT 를 읽는 쪽에서 반영", () => {
  it("①-1 사람 판정 없음 → 링크 가격이 국내 집계에 들어간다(기준)", async () => {
    link();
    const r = await getRun();
    expect(linkEligible(r)).toBe(1);
  });

  it("①-2 스냅샷 단위 사람 DIFFERENT → GET·POST 모두 SELLER_DIFFERENT 로 빠진다 · 저장 행 수정 0", async () => {
    link();
    review({ url: LINK_URL, domain: DOMAIN2, human: "DIFFERENT" });
    for (const r of [await getRun(), await postRun()]) {
      expect(linkEligible(r)).toBe(0);
      expect(r.domesticLinkAggregation.excludedByBasis.SELLER_DIFFERENT).toBe(1);
    }
    expect((tables.domestic_product_links[0] as any).aggregation_basis).toBeNull();
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
  });

  it("①-3 상품코드 단위 사람 DIFFERENT 도 링크에서 빠진다", async () => {
    link();
    review({ url: LINK_URL, domain: DOMAIN2, human: "DIFFERENT", origin: true });
    expect(linkEligible(await getRun())).toBe(0);
  });

  it("①-4 엇갈리는 판정(스냅샷 DIFFERENT · 상품코드 SAME)은 적용하지 않는다(POST 와 같은 규칙)", async () => {
    link();
    review({ url: LINK_URL, domain: DOMAIN2, human: "DIFFERENT" });
    review({ url: LINK_URL, domain: DOMAIN2, human: "SAME", origin: true });
    expect(linkEligible(await getRun())).toBe(1);
  });

  it("①-5 사람 SAME 은 링크 근거를 바꾸지 않는다 · 30일 초과 링크는 그대로 제외", async () => {
    link();
    review({ url: LINK_URL, domain: DOMAIN2, human: "SAME" });
    expect(linkEligible(await getRun())).toBe(1);
    seed();
    withOriginCode();
    link({ checkedAt: daysAgo(40) });
    const r = await getRun();
    expect(linkEligible(r)).toBe(0);
    expect(r.domesticLinkAggregation.excludedStale).toBe(1);
  });
});

describe("② 상품코드 단위 사람 DIFFERENT 를 GET 도 읽는다", () => {
  it("②-1 저장 국내 후보 · 상품코드 단위 DIFFERENT → BASIS_SELLER_DIFFERENT", async () => {
    review({});
    review({ url: KR_URL, human: "DIFFERENT", origin: true });
    const r = await getRun();
    expect(reasonOf(r, KR_URL)).toBe("BASIS_SELLER_DIFFERENT");
    expect(inDomestic(r, KR_URL)).toBe(false);
  });

  it("②-2 저장 해외 후보 · 상품코드 단위 DIFFERENT → 해외 참고가격·소싱 원가에서 SELLER_DIFFERENT", async () => {
    review({ url: OV_URL, domain: "thefrontshop.com", market: "OVERSEAS", currency: "GBP", amount: 30 });
    review({ url: OV_URL, domain: "thefrontshop.com", human: "DIFFERENT", origin: true });
    const r = await getRun();
    expect(r.candidateOverseasPrice?.sellerDifferentCount).toBe(1);
    expect(r.sourcingCost?.excluded?.find((x: any) => x.url === OV_URL)?.reason).toBe("SELLER_DIFFERENT");
  });

  it("②-3 다른 원상품의 상품코드 판정은 읽지 않는다", async () => {
    review({});
    review({ url: KR_URL, human: "DIFFERENT", origin: true });
    (tables.candidate_reviews![1] as any).origin_code = "B999ZZ001";
    expect(inDomestic(await getRun(), KR_URL)).toBe(true);
  });

  it("②-4 엇갈리는 판정(스냅샷 DIFFERENT · 상품코드 SAME)은 적용하지 않는다", async () => {
    review({ human: "DIFFERENT" });
    review({ url: KR_URL, human: "SAME", origin: true });
    expect(inDomestic(await getRun(), KR_URL)).toBe(true);
  });

  it("②-5 스냅샷 단위 DIFFERENT 는 그대로(MI-CODE-06) · 판정 없는 레거시는 그대로", async () => {
    review({ human: "DIFFERENT" });
    expect(reasonOf(await getRun(), KR_URL)).toBe("BASIS_SELLER_DIFFERENT");
    seed();
    withOriginCode();
    review({});
    expect(inDomestic(await getRun(), KR_URL)).toBe(true);
  });
});

describe("③ 상품코드 단위 SAME 은 가격 자격이 아니다(POST 소스 계약)", () => {
  const SRC_RUN = readFileSync(path.join(__dirname, "..", "run-domestic-price-check.ts"), "utf8").replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    "",
  );
  it("③-1 집계 근거에는 스냅샷 한정 SAME(verifiedSameUrlKeys)만 넘긴다", () => {
    expect(SRC_RUN).toMatch(
      /const priceEligibleSameForShop =\s*input\.verifiedSameUrlKeys != null && input\.verifiedSameUrlKeys\.includes\(reviewKey\(best\.url\)\);/,
    );
    const prov = SRC_RUN.slice(SRC_RUN.indexOf("resolveDomesticAggregationProvenance({"));
    expect(prov.slice(0, prov.indexOf("});"))).toMatch(/ceoConfirmedSame: priceEligibleSameForShop,/);
    expect(prov.slice(0, prov.indexOf("});"))).not.toMatch(/ceoSameUrlKeys/);
  });
  it("③-2 상품코드 단위 SAME 은 확인 행·노출 칸에는 그대로 쓰인다", () => {
    expect(SRC_RUN).toMatch(/input\.ceoSameUrlKeys != null && input\.ceoSameUrlKeys\.includes\(reviewKey\(best\.url\)\)/);
    expect(SRC_RUN).toMatch(/sellerConfirmedSame: ceoConfirmedSameForShop,/);
  });
});
