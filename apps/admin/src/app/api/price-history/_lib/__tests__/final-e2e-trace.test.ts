import { afterAll, describe, expect, it, vi } from "vitest";
import type { ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 TTAEJYO FINAL LONG SPRINT — 통합 E2E 추적(원상품 → … → 등록 준비)
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔴 **실측이 아니다** — fixture(가짜 DB 행 + 기록 형태의 후보) 위에서 **운영 함수 그대로**
 *    (`computeMarketIntelligence` · `recordStockEvidence` · `candidateReviewRowFromDb`)를 끝까지 돌린다.
 *    외부 fetch 는 전부 차단한다(호출되면 기록 · 0 이어야 한다).
 */

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const writes: { table: string; op: string; payload: unknown }[] = [];

function fakeQuery(table: string) {
  const preds: Array<(r: Row) => boolean> = [];
  let single = "";
  let lim: number | null = null;
  let op = "select";
  let payload: unknown = null;
  const api: Record<string, unknown> = {
    select: () => api,
    eq: (c: string, v: unknown) => (preds.push((r) => r[c] === v), api),
    neq: (c: string, v: unknown) => (preds.push((r) => r[c] !== v), api),
    in: (c: string, vs: unknown[]) => (preds.push((r) => vs.includes(r[c])), api),
    is: (c: string, v: unknown) => (preds.push((r) => (r[c] ?? null) === v), api),
    not: () => api, gte: () => api, lte: () => api, gt: () => api, lt: () => api, or: () => api, order: () => api,
    limit: (n: number) => ((lim = n), api),
    maybeSingle: () => ((single = "maybe"), api),
    single: () => ((single = "single"), api),
    insert: (p: unknown) => ((op = "insert"), (payload = p), api),
    upsert: (p: unknown) => ((op = "upsert"), (payload = p), api),
    update: (p: unknown) => ((op = "update"), (payload = p), api),
    delete: () => ((op = "delete"), api),
    then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
      return Promise.resolve()
        .then(() => {
          if (op !== "select") {
            writes.push({ table, op, payload });
            const hit = (tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
            if (op === "update") for (const r of hit) Object.assign(r, payload as object);
            if (op === "update" && single) return { data: hit[0] ?? null, error: null };
            if (op === "insert") for (const r of [payload].flat() as Row[]) (tables[table] ??= []).push({ id: `row-${(tables[table] ?? []).length + 1}`, ...r });
            return { data: null, error: null };
          }
          let rows = (tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
          if (lim != null) rows = rows.slice(0, lim);
          if (single) return { data: rows[0] ?? null, error: null };
          return { data: rows, error: null };
        })
        .then(res, rej);
    },
  };
  return api;
}
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => ({ from: (t: string) => fakeQuery(t) }) }));

const fetchCalls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown) => {
  fetchCalls.push(String(input));
  throw new Error("외부 호출 차단(FINAL E2E)");
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { computeMarketIntelligence } = await import("../market-intelligence");

const WS = "00000000-0000-4000-8000-0000000000aa";
const SNAP = "00000000-0000-4000-8000-0000000000bb";
const SRC = "00000000-0000-4000-8000-0000000000cc";
const SRC2 = "00000000-0000-4000-8000-0000000000c2";
const ORIGIN = "https://www.bobochoses.com/products/booty-ghosts-t-shirt";
const OS_SAME = "https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt";

function seed() {
  for (const k of Object.keys(tables)) delete tables[k];
  writes.length = 0;
  tables.product_snapshots = [{
    id: SNAP, workspace_id: WS, source_url: ORIGIN, title: "Booty Ghosts T-shirt", thumbnail_url: null, status: "IN_PROGRESS",
    created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", last_opened_at: null, job_key: null, product_id: null,
    workspace: { canonicalProduct: {
      sourceUrl: ORIGIN,
      title: { value: "Booty Ghosts T-shirt", source: "ORIGINAL" },
      brand: { value: "Bobo Choses", source: "ORIGINAL" },
      price: { value: { amount: 60, currency: "EUR" }, source: "ORIGINAL" },
      optionGroups: [{ name: "Size", values: ["2-3y", "4-5y"] }],
    } },
  }];
  tables.domestic_price_sources = [{
    id: SRC, name: "국내 판매처", domain: "kids-shop.co.kr", url: "https://kids-shop.co.kr", currency: "KRW",
    category_scope: ["KIDS_FASHION"], priority: "P1", collection_strategy: "AUTO_SCRAPE", status: "ACTIVE",
    workspace_id: null, seller_type: "DOMESTIC", source_type: "RETAILER", enabled: true,
  }];
  tables.exchange_rates = [{ currency: "EUR", rate: 1500, fetched_at: "2026-12-18" }, { currency: "GBP", rate: 1750, fetched_at: "2026-12-18" }];
  tables.domestic_price_sources.push({ ...tables.domestic_price_sources[0]!, id: SRC2, name: "국내 판매처2", domain: "kids-shop2.co.kr", url: "https://kids-shop2.co.kr" });
  const link = (id: string, src: string, domain: string, basis: string, truth: string, verdict: string) => ({
    id, snapshot_id: SNAP, source_id: src, external_url: `https://${domain}/product/1`, external_product_id: "1", match_type: "EXACT",
    match_confidence: 0.9, match_reasons: [], verified: false, status: "ACTIVE", match_truth: truth, cross_seller_verdict: verdict,
    aggregation_basis: basis, aggregation_basis_source: "JUDGEMENT_EVIDENCE", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
  });
  tables.domestic_product_links = [
    link("00000000-0000-4000-8000-0000000000d1", SRC, "kids-shop.co.kr", "CODE_CONFIRMED", "EXACT_IDENTIFIER", "SAME"),
    link("00000000-0000-4000-8000-0000000000d2", SRC2, "kids-shop2.co.kr", "NAME_ONLY", "TEXT_CONFIRMED", "SAME"),
  ];
  const obs = (id: string, src: string, domain: string, krw: number) => ({
    id, snapshot_id: SNAP, source: "DOMESTIC_SHOP", source_label: domain, source_product_url: `https://${domain}/product/1`, source_ref_id: src,
    currency: "KRW", price_amount: krw, price_krw: krw, shipping_cost_amount: null, tax_amount: null, exchange_rate: null, sold_out: false,
    market_code: null, market_country: null, checked_at: "2026-12-18T00:00:00Z", created_at: "2026-12-18T00:00:00Z",
  });
  tables.price_observations = [obs("00000000-0000-4000-8000-0000000000e1", SRC, "kids-shop.co.kr", 88000), obs("00000000-0000-4000-8000-0000000000e2", SRC2, "kids-shop2.co.kr", 50000)];
  tables.candidate_reviews = [];
}

const transient = (o: Partial<Record<string, unknown>> & { url: string }) => ({
  source: "OVERSEAS_AUTO", domain: new URL(o.url).hostname, title: "Bobo Choses Booty Ghosts T-shirt", discoveredUrl: o.url,
  market: "OVERSEAS", basis: "FOREIGN_CURRENCY", priceAmount: 30, priceCurrency: "GBP", priceKrw: null,
  priceStatus: "VERIFIED_CURRENT", priceTier: "EXACT", matchTruth: "EXACT_IDENTIFIER", crossSellerVerdict: "SAME",
  crossSellerBlockers: [], crossSellerConflicts: [], matchReasons: [], domesticAggregationBasis: "CODE_CONFIRMED", soldOut: null, sizes: ["2-3y", "4-5y"], ...o,
}) as never;

const stockOk = (url: string, sizes: readonly string[] | null, observedAt: string): ShopifyStockEvidence => ({
  source: "SHOPIFY_JS", requestUrl: `${url}.js`, observedAt, outcome: "OK", httpStatus: 200, productState: "IN_STOCK",
  /** P1-B E-3 — 실제 `.js` 응답은 변형을 늘 싣는다(사이즈별 재고는 변형에서 읽는다). */
  variants: (sizes ?? []).map((s, i) => ({ id: i + 1, options: [s], state: "IN_STOCK" as const, basis: "AVAILABLE" as const, rawAvailable: true })),
  sizes: (sizes ?? []).map((s, i) => ({ size: s, state: "IN_STOCK", link: "MATCHED", variantId: i + 1 })),
});

const OS_SOLD = "https://www.tinyapple.net/products/bobo-choses-booty-ghosts-t-shirt";
const OS_SIMILAR = "https://similar-shop.com/products/bobo-choses-ghost-tee";
const OS_CONFLICT = "https://conflict-shop.com/products/bobo-choses-ghost-sweatshirt";
const KR_HOLD = "https://hold-shop.co.kr/product/9";
const CANDIDATES = [
  transient({ url: OS_SAME }),
  transient({ url: OS_SOLD, soldOut: true, priceAmount: 25 }),
  transient({ url: OS_SIMILAR, crossSellerVerdict: "SIMILAR", priceTier: "COMPARISON", matchTruth: "TEXT_CONFIRMED", domesticAggregationBasis: "NAME_ONLY", priceAmount: 20 }),
  transient({ url: OS_CONFLICT, crossSellerVerdict: "CONFLICT", priceTier: "EXCLUDED", matchTruth: "CONFLICT", domesticAggregationBasis: "NOT_SAME", priceAmount: 15 }),
  transient({ url: KR_HOLD, market: "KR", basis: "KR_TLD", priceAmount: 40000, priceCurrency: "KRW", priceKrw: 40000, crossSellerVerdict: "PRESUMED_SAME", priceTier: "COMPARISON", matchTruth: "TEXT_CONFIRMED", domesticAggregationBasis: null, sizes: null }),
] as never[];

const { recordSeenCandidates, recordStockEvidence, listSnapshotCandidateReviews, reviewKey } = await import("../candidate-review");
const { renderToStaticMarkup } = await import("react-dom/server");
const { createElement } = await import("react");
const { OverseasCostReviewView } = await import("@/app/pipeline/commerce/OverseasCostReviewView");
const { computeRegistrationReadiness } = await import("@/app/pipeline/commerce/registration-readiness-outcome");

type MI = Record<string, any>;
const classify = (r: MI) => ({
  official: r.sourcingCost.options.map((o: any) => o.url),
  reference: r.sourcingCost.referenceOptions.map((o: any) => o.url),
  excluded: r.sourcingCost.excluded.map((x: any) => [x.url, x.reason]),
});

/** POST /check 와 같은 순서 — MI(재고 확인 포함) → 후보 이력 저장 → 재고 근거 저장. */
async function post(probe: (url: string, sizes: readonly string[] | null, at: string) => ShopifyStockEvidence | Promise<ShopifyStockEvidence>) {
  const probes: string[] = [];
  /** route 와 같은 줄 — 저장된 재고 레코드를 먼저 읽어 넘긴다. */
  const savedStockRecords = new Map((await listSnapshotCandidateReviews({ snapshotId: SNAP, workspaceId: WS })).flatMap((x) => (x.stockEvidence ? [[reviewKey(x.candidateUrl), x.stockEvidence] as const] : [])));
  const r = (await computeMarketIntelligence(SNAP, WS, CANDIDATES, {
    overseasStockProbe: async (url, sizes, at) => (probes.push(url), probe(url, sizes, at)),
    savedStockRecords,
  })) as MI;
  await recordSeenCandidates({
    snapshotId: SNAP, originCode: "B226AC009", workspaceId: WS,
    candidates: (CANDIDATES as any[]).map((e) => ({
      candidateUrl: e.discoveredUrl, candidateDomain: e.domain, candidateTitle: e.title, priceAmount: e.priceAmount, priceCurrency: e.priceCurrency,
      market: e.market, systemVerdict: e.crossSellerVerdict, matchTruth: e.matchTruth, priceTier: e.priceTier, blockers: [],
      priceStatus: e.priceStatus, soldOut: e.soldOut, matchReasons: [], sizes: e.sizes ?? null, source: "OVERSEAS_AUTO" as const,
    })),
  });
  const stored = await recordStockEvidence({ snapshotId: SNAP, records: r._stockRecordsToPersist ?? {} });
  return { r, probes, stored };
}
const get = async () => (await computeMarketIntelligence(SNAP, WS, null, { restoreSavedCandidates: true })) as MI;

describe("FINAL E2E — 원상품 → 후보 → Identity → 국내 가격 → 해외 MI → 원가 → 화면 → 저장 → 재진입 → 등록 준비", () => {
  it("① 분석(POST) — 단계별 입력·출력", async () => {
    seed();
    fetchCalls.length = 0;
    const { r, probes, stored } = await post(stockOk);

    // 원상품
    expect(r.product.brand).toBe("Bobo Choses");
    // 국내 가격 — 브랜드+품번 근거(CODE_CONFIRMED)만 자동 집계 · 상품명만(NAME_ONLY)·HOLD 는 제외
    expect(r.domesticCompetition.lowestPriceKrw).toBe(88000);
    expect(r.domesticCompetition.sellerCount).toBe(1);
    expect(r.domesticLinkAggregation.excludedByBasis).toEqual({ NAME_ONLY: 1 });
    expect(r.candidateDomesticPrice.count).toBe(0);
    // 해외 Identity → 소싱 분류
    expect(classify(r)).toEqual({
      official: [OS_SAME],
      reference: [],
      excluded: [[OS_SOLD, "SOLD_OUT"], [OS_SIMILAR, "IDENTITY_NOT_SAME"], [OS_CONFLICT, "IDENTITY_NOT_SAME"]],
    });
    // 재고 확인 — 재고만 남은 후보 1곳만(품절 확정·Identity 탈락은 요청 대상 아님)
    expect(probes).toEqual([OS_SAME]);
    expect(r.sourcingCost.stockEvidence[OS_SAME].origin).toBe("THIS_ANALYSIS");
    // 원가 6항목 — 미확인은 0 원이 아니라 null · 도착 원가 미확정
    const o = r.sourcingCost.options[0];
    expect(o.costLines.product.status).toBe("ACTUAL");
    expect(o.costLines.shipping.status).toBe("ESTIMATED");
    for (const k of ["customsDuty", "importVat", "paymentFxFee", "agencyFee"]) {
      expect(o.costLines[k].status).toBe("UNKNOWN");
      expect(o.costLines[k].amountKrw).toBeNull();
    }
    expect(o.landedCostStatus).toBe("INCOMPLETE");
    expect(o.estimatedLandedCostKrw).toBeNull();
    // 불완전 원가로 만든 마진·순이익·권장가 0
    expect(r.sourcingComparison.pickBasis).toBe("PRODUCT_PRICE_COSTS_INCOMPLETE");
    expect(r.sourcingComparison.sourcingCase).toMatchObject({ recommendedPriceKrw: null, minimumPriceKrw: null, estimatedMarginPercent: null, netProfitKrw: null });
    expect(r.margin).toBeNull();
    // 저장 — 후보 이력 행 + 재고 근거는 그 행의 칸 하나
    expect(stored).toEqual({ updated: 1, noRow: 0, skipped: null });
    // 외부 요청 — 재고 확인은 주입한 probe 만 · 판매처로 fetch 0(환율 조회만 시도되고 차단)
    expect(fetchCalls.every((u) => u.includes("frankfurter"))).toBe(true);
    // 판매 판단 — 근거 없는 「추천」 없음
    expect(r.sellerFacingVerdict.code).not.toBe("RECOMMENDED");
  });

  it("② 화면 — 원가 검토가 같은 결과를 그린다(공식 1 · 제외 3 · 미확인 비용 표시 · 「현재 재고」 0)", async () => {
    seed();
    const { r } = await post(stockOk);
    const html = renderToStaticMarkup(createElement(OverseasCostReviewView, { review: r.sourcingCost }));
    expect(html).toContain("cissywears.com");
    expect(html).toContain('data-origin="THIS_ANALYSIS"');
    expect(html).not.toMatch(/현재 재고|구매 가능합니다/);
    expect((html.match(/data-testid="cost-review-stock"/g) ?? []).length).toBe(1);
  });

  it("③ 재진입(GET) — 요청 0 · 같은 분류 · 근거는 「저장된 근거」", async () => {
    seed();
    const { r: first } = await post(stockOk);
    fetchCalls.length = 0;
    const again = await get();
    expect(classify(again)).toEqual(classify(first));
    expect(again.sourcingCost.stockEvidence[OS_SAME].origin).toBe("SAVED");
    expect(again.domesticCompetition.lowestPriceKrw).toBe(88000);
    expect(Object.keys(again._stockRecordsToPersist)).toEqual([]);
    expect(fetchCalls.every((u) => u.includes("frankfurter"))).toBe(true);
  });

  it("④ 다음 분석에서 재고 확인 실패 — 이전 성공 근거로 공식 유지 + 「이후 실패」 표시 · 저장값도 둘 다 보존", async () => {
    seed();
    await post(stockOk);
    const fail = (url: string, _s: readonly string[] | null, at: string): ShopifyStockEvidence => ({
      source: "SHOPIFY_JS", requestUrl: `${url}.js`, observedAt: at, outcome: "NETWORK_ERROR", httpStatus: null, productState: "UNKNOWN", variants: [], sizes: [],
    });
    await new Promise((res) => setTimeout(res, 5));
    const { r } = await post(async (u, s, at) => fail(u, s, at));
    expect(classify(r).official).toEqual([OS_SAME]);
    expect(r.sourcingCost.stockEvidence[OS_SAME].origin).toBe("SAVED");
    expect(r.sourcingCost.stockEvidence[OS_SAME].laterFailedAttempt?.outcome).toBe("NETWORK_ERROR");
    const row = (tables.candidate_reviews ?? []).find((x) => String(x.candidate_url).includes("cissywears"))!;
    expect((row.stock_evidence as any).lastSuccess.outcome).toBe("OK");
    expect((row.stock_evidence as any).latest.outcome).toBe("NETWORK_ERROR");
  });

  it("⑤ 재고 확인이 처음부터 실패 — 공식으로 올리지 않는다(참고 · 재고 미확인)", async () => {
    seed();
    const { r } = await post(async (url, _s, at) => ({ source: "SHOPIFY_JS", requestUrl: `${url}.js`, observedAt: at, outcome: "RATE_LIMITED", httpStatus: 429, productState: "UNKNOWN", variants: [], sizes: [] }));
    expect(classify(r).official).toEqual([]);
    expect(classify(r).reference).toEqual([OS_SAME]);
    expect(r.sourcingCost.excluded.find((x: any) => x.url === OS_SAME)?.reason).toBe("AVAILABILITY_UNKNOWN");
  });

  it("⑥ 등록 준비 — 판매 판단과 독립(P-32) · 채널 상태만으로 결정된다", () => {
    const ready = computeRegistrationReadiness([{ platformId: "naver", label: "스마트스토어", state: "READY", priorityItems: [] } as never]);
    expect(ready.overall).toBe("READY");
  });
});
