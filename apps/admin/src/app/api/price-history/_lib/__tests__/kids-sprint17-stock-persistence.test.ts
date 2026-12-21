import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS MI SPRINT 17 — 재고 근거 영속화 · 재진입 복원
 * ════════════════════════════════════════════════════════════════════════════════
 * 저장소: `candidate_reviews.stock_evidence`(migration 087 · `{schema:1, latest, lastSuccess}`).
 * 🔴 기존 행에만 update(insert 0 · 다른 칸 0) · 087 미적용 DB 에서도 실패하지 않는다.
 * 🔴 합치기는 «수집 시각» 기준 — 순서 무관 · 중복 실행 멱등 · 실패가 이전 성공을 지우지 않는다.
 * 🔴 GET 재진입은 저장분만 읽는다(요청 0) · 후보 soldOut · Identity · 국내 집계 불변.
 */

type Sent = { op: string; payload?: unknown; eq?: [string, unknown][]; inList?: unknown[] };
let sent: Sent[];
let dbRows: { id: string; candidate_url: string; stock_evidence: unknown }[];
let missingColumn: "select" | "update" | null;

const MISSING = { code: "42703", message: 'column candidate_reviews.stock_evidence does not exist' };

function fakeClient() {
  const make = (op: string, payload?: unknown) => {
    const rec: Sent = { op, payload, eq: [] };
    sent.push(rec);
    const result = () => {
      if (missingColumn === op) return { data: null, error: MISSING };
      if (op === "select") {
        const snap = rec.eq!.find(([k]) => k === "snapshot_id")?.[1];
        return { data: dbRows.filter((r) => snap === "snap-1" && (rec.inList ?? []).includes(r.candidate_url)), error: null };
      }
      if (op === "update") {
        const id = rec.eq!.find(([k]) => k === "id")?.[1];
        const row = dbRows.find((r) => r.id === id);
        if (row) row.stock_evidence = (payload as { stock_evidence: unknown }).stock_evidence;
      }
      return { data: null, error: null };
    };
    const builder: Record<string, unknown> = {
      eq: (k: string, v: unknown) => (rec.eq!.push([k, v]), builder),
      in: (_k: string, v: unknown[]) => ((rec.inList = v), builder),
      then: (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res),
    };
    return builder;
  };
  return {
    from: () => ({
      select: () => make("select"),
      insert: (p: unknown) => make("insert", p),
      update: (p: unknown) => make("update", p),
    }),
  };
}

vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => fakeClient() }));

const { recordStockEvidence, candidateReviewRowFromDb, reviewKey } = await import("../candidate-review");
const { toSavedCandidateRows } = await import("../saved-candidate-rows");
const probe = await import("../overseas-stock-probe");
const { combineStockRecords, mergeStockEvidenceRecord, parseStockEvidenceRecord, stockEvidenceForScreen, stockRecordBasis, soldOutFromShopifyStock } = probe;
type Rec = import("../overseas-stock-probe").StockEvidenceRecord;

const URL_A = "https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt";
const ev = (observedAt: string, outcome: ShopifyStockEvidence["outcome"] = "OK", productState: ShopifyStockEvidence["productState"] = "IN_STOCK"): ShopifyStockEvidence => ({
  source: "SHOPIFY_JS",
  requestUrl: `${URL_A}.js`,
  observedAt,
  outcome,
  httpStatus: outcome === "OK" ? 200 : null,
  productState: outcome === "OK" ? productState : "UNKNOWN",
  variants: [],
  sizes: outcome === "OK" ? [{ size: "2-3y", state: productState, link: "MATCHED", variantId: 1 }] : [],
});
const D1 = "2026-12-18T06:00:00.000Z";
const D2 = "2026-12-19T06:00:00.000Z";
const D3 = "2026-12-20T06:00:00.000Z";
const recOf = (...evs: ShopifyStockEvidence[]): Rec => evs.reduce<Rec | null>((p, e) => mergeStockEvidenceRecord(p, e), null)!;

beforeEach(() => {
  sent = [];
  missingColumn = null;
  dbRows = [{ id: "row-1", candidate_url: reviewKey(URL_A), stock_evidence: null }];
});

describe("① 합치기 — 수집 시각 기준 · 순서 무관 · 멱등", () => {
  it("성공 뒤 실패 → latest 는 실패 · lastSuccess 는 이전 성공 그대로(근거 유지)", () => {
    const r = recOf(ev(D1), ev(D2, "NETWORK_ERROR"));
    expect(r.latest.outcome).toBe("NETWORK_ERROR");
    expect(r.lastSuccess?.observedAt).toBe(D1);
    expect(stockRecordBasis(r).observedAt).toBe(D1);
  });

  it("늦게 도착한 오래된 결과는 최신을 덮지 않는다(역순 적용 == 정순 적용)", () => {
    const forward = recOf(ev(D1, "OK", "OUT_OF_STOCK"), ev(D2, "OK", "IN_STOCK"));
    const backward = recOf(ev(D2, "OK", "IN_STOCK"), ev(D1, "OK", "OUT_OF_STOCK"));
    expect(backward).toEqual(forward);
    expect(stockRecordBasis(backward).productState).toBe("IN_STOCK");
  });

  it("중복 실행(같은 레코드 두 번) → 변화 0 · combine 은 교환법칙", () => {
    const a = recOf(ev(D1), ev(D3, "RATE_LIMITED"));
    const b = recOf(ev(D2, "OK", "OUT_OF_STOCK"));
    expect(combineStockRecords(a, a)).toEqual(a);
    expect(combineStockRecords(a, b)).toEqual(combineStockRecords(b, a));
    expect(combineStockRecords(combineStockRecords(a, b), b)).toEqual(combineStockRecords(a, b));
  });

  it("실패만 있으면 lastSuccess 는 null · 분류 근거는 실패(UNKNOWN → 품절 판단 null)", () => {
    const r = recOf(ev(D1, "NETWORK_ERROR"));
    expect(r.lastSuccess).toBeNull();
    expect(soldOutFromShopifyStock(stockRecordBasis(r))).toBeNull();
  });
});

describe("② 파싱 — 모양이 다르면 근거 없음(추정해서 고치지 않는다)", () => {
  it("격리 DB 에 실제로 저장·조회한 값(087 적용 후 round trip)이 그대로 읽힌다", () => {
    const stored = {
      latest: { sizes: [], source: "SHOPIFY_JS", outcome: "NETWORK_ERROR", variants: [], httpStatus: null, observedAt: D2, requestUrl: `${URL_A}.js`, productState: "UNKNOWN" },
      schema: 1,
      lastSuccess: { sizes: [{ link: "MATCHED", size: "2-3y", state: "IN_STOCK", variantId: 1 }], source: "SHOPIFY_JS", outcome: "OK", variants: [{ id: 1, basis: "AVAILABLE", state: "IN_STOCK", options: ["2-3y"], rawAvailable: true }], httpStatus: 200, observedAt: D1, requestUrl: `${URL_A}.js`, productState: "IN_STOCK" },
    };
    const r = parseStockEvidenceRecord(stored)!;
    expect(r.lastSuccess?.productState).toBe("IN_STOCK");
    expect(r.latest.outcome).toBe("NETWORK_ERROR");
  });

  it.each([
    ["null", null],
    ["배열", []],
    ["schema 없음", { latest: ev(D1), lastSuccess: null }],
    ["schema 2", { schema: 2, latest: ev(D1), lastSuccess: null }],
    ["latest 출처 다름", { schema: 1, latest: { ...ev(D1), source: "HTML" }, lastSuccess: null }],
    ["lastSuccess 가 실패", { schema: 1, latest: ev(D1), lastSuccess: ev(D1, "NETWORK_ERROR") }],
    ["productState 이상값", { schema: 1, latest: { ...ev(D1), productState: "MAYBE" }, lastSuccess: null }],
  ])("%s → null", (_n, raw) => {
    expect(parseStockEvidenceRecord(raw)).toBeNull();
  });
});

describe("③ 화면 구분 — 이번 분석 / 저장된 이전 분석 / 이후 실패", () => {
  it("이번 분석 시각과 근거 시각이 같으면 THIS_ANALYSIS", () => {
    const s = stockEvidenceForScreen(recOf(ev(D2)), D2);
    expect(s.origin).toBe("THIS_ANALYSIS");
    expect(s.laterFailedAttempt).toBeNull();
  });

  it("GET 재진입(분석 시각 없음) → SAVED", () => {
    expect(stockEvidenceForScreen(recOf(ev(D2)), null).origin).toBe("SAVED");
  });

  it("이번 시도가 실패하고 이전 성공으로 판단 → SAVED + 이후 실패 시도가 같이 적힌다", () => {
    const s = stockEvidenceForScreen(recOf(ev(D1), ev(D2, "NETWORK_ERROR")), D2);
    expect(s.origin).toBe("SAVED");
    expect(s.observedAt).toBe(D1);
    expect(s.laterFailedAttempt).toEqual({ observedAt: D2, outcome: "NETWORK_ERROR" });
  });
});

describe("④ 저장 — recordStockEvidence", () => {
  it("기존 행만 update · stock_evidence 칸 하나만 · insert 0 · 스냅샷 범위 조회", async () => {
    const r = await recordStockEvidence({ snapshotId: "snap-1", records: { [URL_A]: recOf(ev(D1)) } });
    expect(r).toEqual({ updated: 1, noRow: 0, skipped: null });
    expect(sent.filter((s) => s.op === "insert")).toHaveLength(0);
    const up = sent.filter((s) => s.op === "update");
    expect(up).toHaveLength(1);
    expect(Object.keys(up[0]!.payload as object)).toEqual(["stock_evidence"]);
    expect(up[0]!.eq).toEqual([["id", "row-1"]]);
    expect(sent[0]!.eq).toContainEqual(["snapshot_id", "snap-1"]);
  });

  it("행이 없는 후보는 만들지 않고 noRow 로 센다", async () => {
    const r = await recordStockEvidence({ snapshotId: "snap-1", records: { "https://other.test/products/x": recOf(ev(D1)) } });
    expect(r).toEqual({ updated: 0, noRow: 1, skipped: null });
    expect(sent.some((s) => s.op === "insert" || s.op === "update")).toBe(false);
  });

  it("저장된 성공 + 새 실패 → DB 값은 둘 다 보존(성공을 지우지 않는다)", async () => {
    dbRows[0]!.stock_evidence = recOf(ev(D1));
    await recordStockEvidence({ snapshotId: "snap-1", records: { [URL_A]: recOf(ev(D2, "NETWORK_ERROR")) } });
    const saved = parseStockEvidenceRecord(dbRows[0]!.stock_evidence)!;
    expect(saved.lastSuccess?.observedAt).toBe(D1);
    expect(saved.latest.outcome).toBe("NETWORK_ERROR");
  });

  it("중복 실행 — 같은 레코드를 두 번 저장해도 DB 값 동일", async () => {
    const rec = recOf(ev(D1), ev(D2, "RATE_LIMITED"));
    await recordStockEvidence({ snapshotId: "snap-1", records: { [URL_A]: rec } });
    const once = JSON.stringify(dbRows[0]!.stock_evidence);
    await recordStockEvidence({ snapshotId: "snap-1", records: { [URL_A]: rec } });
    expect(JSON.stringify(dbRows[0]!.stock_evidence)).toBe(once);
  });

  it("늦게 끝난 오래된 실행이 최신 저장값을 덮지 않는다", async () => {
    dbRows[0]!.stock_evidence = recOf(ev(D3, "OK", "OUT_OF_STOCK"));
    await recordStockEvidence({ snapshotId: "snap-1", records: { [URL_A]: recOf(ev(D1, "OK", "IN_STOCK")) } });
    expect(stockRecordBasis(parseStockEvidenceRecord(dbRows[0]!.stock_evidence)!).observedAt).toBe(D3);
  });

  it("087 미적용 DB(칸 없음) → 실패하지 않고 NO_COLUMN · update 0", async () => {
    missingColumn = "select";
    const r = await recordStockEvidence({ snapshotId: "snap-1", records: { [URL_A]: recOf(ev(D1)) } });
    expect(r.skipped).toBe("NO_COLUMN");
    expect(sent.some((s) => s.op === "update" || s.op === "insert")).toBe(false);
  });

  it("레코드가 비면 DB 호출 0", async () => {
    expect(await recordStockEvidence({ snapshotId: "snap-1", records: {} })).toEqual({ updated: 0, noRow: 0, skipped: null });
    expect(sent).toHaveLength(0);
  });
});

describe("⑤ 복원 — DB 행 → 후보 행 → 재진입 MI 입력", () => {
  const dbRow = (stock: unknown) => ({
    id: "row-1",
    workspace_id: "ws",
    snapshot_id: "snap-1",
    origin_code: null,
    candidate_url: reviewKey(URL_A),
    candidate_domain: "cissywears.com",
    candidate_title: "t",
    image_url: null,
    price_amount: 30,
    price_currency: "GBP",
    market: "OVERSEAS",
    system_verdict: "SAME",
    match_truth: "EXACT_IDENTIFIER",
    price_tier: "EXACT",
    blockers: [],
    price_status: "VERIFIED_CURRENT",
    sold_out: null,
    candidate_sizes: ["2-3y"],
    source: "OVERSEAS_AUTO",
    human_verdict: null,
    human_note: null,
    reviewed_at: null,
    first_seen_at: D1,
    last_seen_at: D1,
    stock_evidence: stock,
  });

  it("유효 레코드 → stockEvidence 로 복원되어 후보 행까지 실린다 · sold_out 은 null 그대로", () => {
    const row = candidateReviewRowFromDb(dbRow(recOf(ev(D1))) as never);
    expect(row.stockEvidence?.lastSuccess?.observedAt).toBe(D1);
    expect(row.soldOut ?? null).toBeNull();
    const saved = toSavedCandidateRows([row]);
    expect(saved[0]?.stockEvidence?.lastSuccess?.observedAt).toBe(D1);
  });

  it("칸 없음(087 미적용) · 잘못된 값 → stockEvidence 필드 자체가 없다", () => {
    for (const v of [undefined, null, { schema: 2 }]) {
      const row = candidateReviewRowFromDb(dbRow(v) as never);
      expect("stockEvidence" in row).toBe(false);
      const saved = toSavedCandidateRows([row]);
      expect(saved.every((s) => !("stockEvidence" in s))).toBe(true);
    }
  });
});

describe("⑥ 경계 — 소스 계약", () => {
  const A = join(__dirname, "..");
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const MI = strip(readFileSync(join(A, "market-intelligence.ts"), "utf8"));
  const CHECK = strip(readFileSync(join(A, "..", "check/route.ts"), "utf8"));
  const GET = strip(readFileSync(join(A, "..", "[snapshotId]/route.ts"), "utf8"));

  it("저장 대상은 «이번에 확인한» 후보뿐 — 복원만 한 레코드를 다시 쓰지 않는다", () => {
    expect(MI.match(/stockRecordsToPersist\[/g)).toHaveLength(1);
    const probeBlock = MI.indexOf("if (options?.overseasStockProbe) {");
    expect(MI.indexOf("stockRecordsToPersist[t.url] = stockRecords[t.url]!;")).toBeGreaterThan(probeBlock);
    expect(MI).toContain("_stockRecordsToPersist: stockRecordsToPersist");
  });

  it("POST /check 만 저장한다 · GET 재진입은 저장·요청 0", () => {
    expect(CHECK).toContain("recordStockEvidence({");
    expect(CHECK).toContain("_stockRecordsToPersist");
    expect(GET).not.toContain("recordStockEvidence");
    expect(GET).not.toContain("overseasStockProbe");
    expect(GET).not.toContain("fetchShopifyJsStock");
  });

  it("후보 soldOut 맵은 덮지 않는다 — 원가 평가 사본에만 빈 칸을 채운다", () => {
    expect(MI).not.toMatch(/overseasSoldOutByUrl\.set\([^)]*(stockRecord|ShopifyStock)/);
    /** 🔴 WEEK-CLOSE(CPO 2026-12-21) 재고 정책으로 의미가 바뀌었다 — 원상품 사이즈와 «정확히» 맞는 3일 이내 근거가 상품 단위 값보다 우선한다(사본 withStock 에만 쓴다). */
    expect(MI).toContain("const sizeVerdict = fresh ? soldOutForOriginSizes(fresh, sourcingCost.originSizes) : null;");
    expect(MI).toContain("if (sizeVerdict !== null) withStock.set(url, sizeVerdict);");
  });

  it("저장 함수는 insert 를 하지 않는다 · 쓰는 칸은 stock_evidence 하나", () => {
    const CR = strip(readFileSync(join(A, "candidate-review.ts"), "utf8"));
    const body = CR.slice(CR.indexOf("export async function recordStockEvidence"), CR.indexOf("export async function recordSeenCandidates"));
    expect(body).not.toContain(".insert(");
    expect(body).not.toContain(".upsert(");
    expect(body).toContain(".update({ [STOCK_COLUMN]: merged })");
  });

  it("Identity · 국내 가격 경로는 재고 레코드를 읽지 않는다", () => {
    const R = join(__dirname, "../../../../../../../../packages");
    for (const f of ["pricing/src/price-history.ts", "crawler/src/comparison-search/match-truth.ts", "crawler/src/comparison-search/cross-seller.ts"]) {
      const src = readFileSync(join(R, f), "utf8");
      expect(src.length).toBeGreaterThan(100);
      expect(src).not.toMatch(/stockEvidence|StockEvidenceRecord|stock_evidence|shopify-js-stock/);
    }
  });

  it("087 migration — nullable · backfill 없음 · schema 1 객체만", () => {
    const sql = readFileSync(join(__dirname, "../../../../../../../../packages/database/prisma/migrations_manual/087_candidate_reviews_stock_evidence.sql"), "utf8");
    const code = sql.replace(/--.*$/gm, "");
    expect(code).toMatch(/add column if not exists stock_evidence jsonb;/);
    expect(code).not.toMatch(/not null/i);
    expect(code).not.toMatch(/\bupdate\s+candidate_reviews\b/i);
    expect(code).toContain("coalesce(stock_evidence ->> 'schema', '') = '1'");
  });
});
