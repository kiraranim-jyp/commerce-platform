/**
 * 🔵🔵 MI-CODE-03(CPO 정책 확정 2026-12-24) — 국내 가격 Evidence 정합성.
 *
 * 결정 A  관측 후 30일 이내만 현재 국내 가격 집계·마진. 초과는 과거 참고가격(삭제 0).
 * 결정 B  저장 링크의 명시적 판정이 SAME 이 아니면(SIMILAR·보류·제외) 동일상품 가격 집계 불가.
 * 결정 C  국내 가격 숫자는 서버 집계 Evidence 하나(`domesticPriceEvidence.included` = `domesticCompetition`).
 *
 * 하니스: 운영 `computeMarketIntelligence` 를 가짜 DB 로 실호출(trust-01d-r1 과 같은 방식 · 외부 호출 0).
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

describe("A — 30일 신선도(국내 가격만)", () => {
  it("A-1 32f7b651 — 92일 전 포레포레 ₩258,000(SIMILAR) → 현재 최저가·판매처·마진 근거 0 · 과거 참고가격으로 보존", async () => {
    link({ checkedAt: daysAgo(92) });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(r.domesticCompetition.lowestPriceKrw).toBeNull();
    expect(r.domesticMarketSplit.basis).toBe("NONE");
    expect(r.domesticPriceEvidence.included).toEqual([]);
    expect(r.domesticPriceEvidence.linkReference).toHaveLength(1);
    expect(r.domesticPriceEvidence.linkReference[0]).toMatchObject({
      priceKrw: 258000,
      ageDays: 92,
      origin: "SAVED_LINK",
      reasons: ["NOT_SAME_VERDICT", "STALE"],
    });
    expect(r.domesticLinkAggregation.excludedByLegacyVerdict).toBe(1);
    /** 🔴 가격 이력은 지우지도 고치지도 않는다(스냅샷 갱신은 기존 GET 동작). */
    expect(writes.filter((w) => !w.startsWith("update product_snapshots"))).toEqual([]);
  });

  it("A-2 SAME 링크라도 30일 초과면 현재 집계에서 빠지고 과거 참고가격(STALE)으로만 남는다", async () => {
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(31), price: 88000 });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(r.domesticLinkAggregation.excludedStale).toBe(1);
    expect(r.domesticPriceEvidence.linkReference[0]).toMatchObject({ priceKrw: 88000, reasons: ["STALE"] });
  });

  it("A-3 경계 — 정확히 30일은 현재 가격 · 30일 + 1분은 아니다", async () => {
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(30), price: 88000 });
    expect((await run()).domesticCompetition.sellerCount).toBe(1);
    seed();
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(30, 60_000), price: 88000 });
    expect((await run()).domesticCompetition.sellerCount).toBe(0);
    expect(isDomesticObservationFresh(daysAgo(30), NOW.getTime())).toBe(true);
    expect(isDomesticObservationFresh(daysAgo(30, 1), NOW.getTime())).toBe(false);
    expect(isDomesticObservationFresh(null, NOW.getTime())).toBe(false);
    expect(DOMESTIC_PRICE_FRESHNESS_DAYS).toBe(30);
  });

  it("A-4 재관측 성공 → 새 관측 기준으로 다시 집계(과거 행은 참고가격으로도 중복되지 않는다)", async () => {
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(92), price: 99000 });
    tables.price_observations.push({ ...tables.price_observations[0], id: "obs-new", price_amount: 91000, price_krw: 91000, checked_at: daysAgo(1), created_at: daysAgo(1) });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(1);
    expect(r.domesticCompetition.lowestPriceKrw).toBe(91000);
    expect(r.domesticPriceEvidence.linkReference).toEqual([]);
  });

  it("A-5 저장 후보(재진입)도 마지막 관측 시각으로 판정 — 40일 → 제외(STALE_OVER_30_DAYS) · 10일 → 포함", async () => {
    const stale = await run([candidate(DOMAIN, 77000, daysAgo(40))]);
    expect(stale.domesticCompetition.sellerCount).toBe(0);
    expect(stale.domesticPriceEligibility.excluded).toEqual([
      { url: `https://${DOMAIN}/p/KR`, domain: DOMAIN, reason: "STALE_OVER_30_DAYS" },
    ]);
    const fresh = await run([candidate(DOMAIN, 77000, daysAgo(10))]);
    expect(fresh.domesticCompetition.lowestPriceKrw).toBe(77000);
  });

  it("A-6 이번 분석 후보(관측 시각 없음 = 지금)는 그대로 포함", async () => {
    const r = await run([candidate(DOMAIN, 77000)]);
    expect(r.domesticCompetition.lowestPriceKrw).toBe(77000);
    expect(r.domesticPriceEvidence.included[0]).toMatchObject({ origin: "CANDIDATE", ageDays: 0 });
  });
});

describe("B — 레거시 링크 Identity", () => {
  it("B-1 명시적 SIMILAR(verified·STRONG_IDENTIFIER)는 30일 이내여도 동일상품 가격 집계 불가", async () => {
    link({ checkedAt: daysAgo(3) });
    const r = await run();
    expect(r.domesticCompetition.sellerCount).toBe(0);
    expect(r.domesticPriceEvidence.linkReference[0].reasons).toEqual(["NOT_SAME_VERDICT"]);
  });

  it("B-2 보류(PRESUMED_SAME)·제외(CONFLICT) 판정도 집계 불가", async () => {
    for (const verdict of ["PRESUMED_SAME", "CONFLICT"]) {
      seed();
      link({ verdict, checkedAt: daysAgo(3), matchTruth: "EXACT_IDENTIFIER" });
      expect((await run()).domesticCompetition.sellerCount).toBe(0);
    }
    expect(isLegacyLinkVerdictBlocked("SIMILAR")).toBe(true);
    expect(isLegacyLinkVerdictBlocked("SAME")).toBe(false);
    expect(isLegacyLinkVerdictBlocked(null)).toBe(false);
  });

  it("B-3 SAME 링크의 기존 적격성 유지(30일 이내 · 등록부 국내 판매처)", async () => {
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(5), price: 88000 });
    const r = await run();
    expect(r.domesticCompetition).toMatchObject({ sellerCount: 1, lowestPriceKrw: 88000 });
    expect(r.domesticPriceEvidence.included).toEqual([
      expect.objectContaining({ priceKrw: 88000, origin: "SAVED_LINK", ageDays: 5 }),
    ]);
  });

  it("B-4 판정 칸이 비어 있는 레거시 링크는 기존 식별자 규칙 그대로(새로 승격·강등 0)", async () => {
    link({ verdict: null, matchTruth: "EXACT_IDENTIFIER", checkedAt: daysAgo(5), price: 88000 });
    expect((await run()).domesticCompetition.sellerCount).toBe(1);
  });
});

describe("C — 단일 Evidence: 저장 링크만 · 후보만 · 둘 다", () => {
  it("C-1 후보만(644db3b8 모양) — 등록 판매처 SAME 포함 · 미등록 판매처 SAME 제외 유지", async () => {
    const r = await run([candidate(DOMAIN, 138000), candidate(UNREG, 125500)]);
    expect(r.domesticCompetition).toMatchObject({ sellerCount: 1, lowestPriceKrw: 138000 });
    expect(r.domesticPriceEligibility.excluded).toEqual([
      expect.objectContaining({ domain: UNREG, reason: "NOT_REGISTERED" }),
    ]);
    expect(r.domesticPriceEvidence.included.map((x: { origin: string }) => x.origin)).toEqual(["CANDIDATE"]);
  });

  it("C-2 둘 다 — 집계 Evidence 수 == 요약 판매처 수 · 출처가 갈려 적힌다", async () => {
    link({ src: SRC2, domain: DOMAIN2, verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(2), price: 90000 });
    const r = await run([candidate(DOMAIN, 95000)]);
    expect(r.domesticCompetition.sellerCount).toBe(2);
    expect(r.domesticPriceEvidence.included).toHaveLength(r.domesticCompetition.sellerCount);
    expect(r.domesticPriceEvidence.included.map((x: { origin: string }) => x.origin).sort()).toEqual(["CANDIDATE", "SAVED_LINK"]);
    expect(r.domesticCompetition.lowestPriceKrw).toBe(90000);
  });

  it("C-3 저장 링크만(신선 SAME) — 요약과 근거 목록이 같은 판매처 하나", async () => {
    link({ verdict: "SAME", basis: "CODE_CONFIRMED", checkedAt: daysAgo(1), price: 88000 });
    const r = await run();
    expect(r.domesticPriceEvidence.included).toHaveLength(r.domesticCompetition.sellerCount);
  });
});

describe("D — 화면 문구(가공 0)", () => {
  it("D-1 과거 참고가격 줄은 «현재 시장가격·마진 계산에서 제외» 를 같은 줄에 적는다", () => {
    const base = { sellerLabel: "포레포레", url: "u", priceKrw: 258000, checkedAt: null, ageDays: 92, origin: "SAVED_LINK" as const };
    expect(domesticLinkReferenceText({ ...base, reasons: ["NOT_SAME_VERDICT", "STALE"] })).toBe(
      "과거 참고가격 포레포레 ₩258,000 · 92일 전 확인 — 동일상품으로 확정되지 않았고 관측 후 30일이 지나 현재 시장가격·마진에는 반영되지 않습니다",
    );
    expect(domesticLinkReferenceText({ ...base, reasons: ["STALE"] })).toContain("관측 후 30일이 지나 현재 시장가격·마진에는 반영되지 않습니다");
    expect(domesticSavedLinkIncludedText({ ...base, ageDays: 0 })).toBe("저장된 판매처 포레포레 ₩258,000 · 오늘 확인 — 국내 가격 집계에 포함");
  });

  it("D-2 오래된 후보 가격은 국내 가격대에서 빠지고 제외 사유가 적힌다", () => {
    const rows = applyDomesticPriceEligibility(
      [{ market: "KR", discoveredUrl: "https://a.co.kr/p" } as never],
      { eligibleUrls: [], excluded: [{ url: "https://a.co.kr/p", domain: "a.co.kr", reason: "STALE_OVER_30_DAYS" }] },
    )!;
    expect((rows[0] as { domesticPriceExclusion: string }).domesticPriceExclusion).toBe("STALE_OVER_30_DAYS");
    expect(domesticPriceExclusionText("STALE_OVER_30_DAYS")).toContain("30일");
  });
});

const strip = (src: string) =>
  src
    .split(String.fromCharCode(13)).join("")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");
const flat = (s: string) => s.replace(/\s+/g, " ");

describe("E — 배선(소스 앵커 · 주석 제외)", () => {
  it("E-1 대시보드(compute-readiness)도 같은 두 술어로 링크·네이버 관측을 거른다", () => {
    /** 🔵 MI-DASHBOARD-DETAIL-PARITY-01 — 대시보드 국내 집계는 공통 모듈로 옮겼다. 대시보드가 그 모듈에 위임하고,
     *  두 술어는 그 모듈(owner)에 있어야 한다. 동작 대조는 mi-dashboard-detail-parity-01 이 실호출로 한다. */
    const dash = flat(strip(readFileSync(path.join(__dirname, "..", "..", "..", "snapshots", "_lib", "compute-readiness.ts"), "utf8")));
    expect(dash).toContain("await loadDomesticCurrentPriceBuckets({");
    const src = flat(strip(readFileSync(path.join(__dirname, "..", "domestic-current-price-buckets.ts"), "utf8")));
    expect(src).toContain("if (isLegacyLinkVerdictBlocked(legacyVerdict) || !isDomesticObservationFresh(record.checkedAt, freshnessNow)) continue;");
    expect(src).toContain("input.naverShoppingHistory.filter((r) => isDomesticObservationFresh(r.checkedAt, freshnessNow)),");
  });

  it("E-2 저장 후보 복원은 last_seen_at 을 관측 시각으로 넘긴다", () => {
    const src = flat(strip(readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8")));
    expect(src).toContain("observedAt: r.collectedAt ?? null,");
    expect(src).toContain("checkedAt: e.observedAt ?? new Date(freshnessNow).toISOString(),");
  });

  it("E-3 화면: 국내 블록이 서버 근거 목록을 받아 저장 링크·과거 참고가격 줄을 그린다", () => {
    const mpc = flat(strip(readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "MarketPriceComparison.tsx"), "utf8")));
    expect(mpc).toContain('domesticPriceEvidence={mk === "KR" ? (domesticPriceEvidence ?? null) : null}');
    expect(mpc).toContain('data-testid="domestic-link-reference"');
    const ws = flat(strip(readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "CommerceWorkspace.tsx"), "utf8")));
    expect(ws).toContain("domesticPriceEvidence={marketComparison?.domesticPriceEvidence ?? null}");
  });
});
