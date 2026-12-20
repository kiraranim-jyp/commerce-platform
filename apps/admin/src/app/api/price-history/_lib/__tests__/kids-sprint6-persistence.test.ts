import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS MI SPRINT 6 — 소싱 판단 근거(후보 사이즈) 영속화 · 재조회 복원
 * ════════════════════════════════════════════════════════════════════════════════
 * 저장소: `candidate_reviews.candidate_sizes`(migration 086 · 원문 배열만 · 정규화/판정은 재계산).
 * 🔴 086 이 적용되지 않은 DB 에서도 이력 쓰기가 실패하지 않는다(그 칸만 빼고 다시 쓴다).
 * 🔴 판정·가격 집계 입력이 아니다 — 소싱 평가의 사이즈 호환 축만 읽는다.
 */

type Sent = { op: string; payload?: unknown };
let sent: Sent[];
let failSizesColumn: boolean;
let otherInsertError: { code: string; message: string } | null;
let existing: boolean;

const MISSING = { code: "PGRST204", message: "Could not find the 'candidate_sizes' column of 'candidate_reviews' in the schema cache" };

function fakeClient() {
  const make = (op: string, payload?: unknown) => {
    sent.push({ op, payload });
    const hasSizes = (p: unknown) =>
      Array.isArray(p) ? p.some((r) => "candidate_sizes" in (r as object)) : !!p && typeof p === "object" && "candidate_sizes" in (p as object);
    const result = () => {
      if (op === "select") {
        return { data: existing ? [{ id: "row-1", candidate_url: "https://shop.test/p" }] : [], error: null };
      }
      if ((op === "insert" || op === "update") && failSizesColumn && hasSizes(payload)) return { data: null, error: MISSING };
      if (op === "insert" && otherInsertError) return { data: null, error: otherInsertError };
      return { data: null, error: null };
    };
    const builder: Record<string, unknown> = {
      eq: () => builder,
      in: () => builder,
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

const { recordSeenCandidates, candidateReviewRowFromDb, isMissingSizesColumn, withoutSizesColumn } = await import("../candidate-review");
const { toSavedCandidateRows } = await import("../saved-candidate-rows");
const { evaluateOverseasSourcing } = await import("../overseas-sourcing-cost");

const base = {
  snapshotId: "11111111-1111-1111-1111-111111111111",
  originCode: "B226AC009",
  workspaceId: "22222222-2222-2222-2222-222222222222",
};
const seen = (sizes: string[] | null | undefined) => ({
  candidateUrl: "https://shop.test/p",
  candidateDomain: "shop.test",
  priceAmount: 30,
  priceCurrency: "GBP",
  market: "OVERSEAS",
  systemVerdict: "SAME",
  matchTruth: "EXACT_IDENTIFIER",
  priceTier: "EXACT",
  blockers: [],
  priceStatus: "VERIFIED_CURRENT",
  soldOut: false,
  sizes,
  source: "OVERSEAS_AUTO" as const,
});

beforeEach(() => {
  sent = [];
  failSizesColumn = false;
  otherInsertError = null;
  existing = false;
});

describe("P — 저장(쓰기)", () => {
  it("P-1 사이즈 선택지는 candidate_sizes 로 그대로 저장된다", async () => {
    const n = await recordSeenCandidates({ ...base, candidates: [seen(["2-3 Years", "4-5 Years"])] });
    expect(n).toBe(1);
    const ins = sent.find((s) => s.op === "insert")!.payload as Record<string, unknown>[];
    expect(ins[0]!.candidate_sizes).toEqual(["2-3 Years", "4-5 Years"]);
  });

  it("P-2 없으면 null — 빈 배열로 만들지 않는다", async () => {
    await recordSeenCandidates({ ...base, candidates: [seen([]), { ...seen(undefined), candidateUrl: "https://shop.test/q" }] });
    const ins = sent.find((s) => s.op === "insert")!.payload as Record<string, unknown>[];
    expect(ins.map((r) => r.candidate_sizes)).toEqual([null, null]);
  });

  it("P-3 086 미적용 DB(신규 행) — 사이즈 칸만 빼고 다시 써서 이력은 남는다", async () => {
    failSizesColumn = true;
    const n = await recordSeenCandidates({ ...base, candidates: [seen(["2Y"])] });
    expect(n).toBe(1);
    const inserts = sent.filter((s) => s.op === "insert");
    expect(inserts).toHaveLength(2);
    const retry = (inserts[1]!.payload as Record<string, unknown>[])[0]!;
    expect("candidate_sizes" in retry).toBe(false);
    expect(retry.price_amount).toBe(30);
    expect(retry.sold_out).toBe(false);
  });

  it("P-4 086 미적용 DB(기존 행 갱신) — 같은 폴백", async () => {
    failSizesColumn = true;
    existing = true;
    const n = await recordSeenCandidates({ ...base, candidates: [seen(["2Y"])] });
    expect(n).toBe(1);
    const updates = sent.filter((s) => s.op === "update");
    expect(updates).toHaveLength(2);
    expect("candidate_sizes" in (updates[1]!.payload as object)).toBe(false);
  });

  it("P-5 다른 오류는 재시도하지 않는다(실패는 실패)", async () => {
    otherInsertError = { code: "23505", message: "duplicate key value violates unique constraint" };
    const n = await recordSeenCandidates({ ...base, candidates: [seen(["2Y"])] });
    expect(n).toBe(0);
    expect(sent.filter((s) => s.op === "insert")).toHaveLength(1);
  });

  it("P-6 폴백 판별은 «그 칸 이름» 일 때만", () => {
    expect(isMissingSizesColumn(MISSING)).toBe(true);
    expect(isMissingSizesColumn({ code: "42703", message: 'column "candidate_sizes" of relation "candidate_reviews" does not exist' })).toBe(true);
    expect(isMissingSizesColumn({ code: "PGRST204", message: "Could not find the 'price_status' column" })).toBe(false);
    expect(isMissingSizesColumn({ code: "23505", message: "candidate_sizes duplicate" })).toBe(false);
    expect(isMissingSizesColumn(null)).toBe(false);
    expect(withoutSizesColumn({ a: 1, candidate_sizes: ["x"], b: null })).toEqual({ a: 1, b: null });
  });
});

describe("G — 재조회(GET) 복원", () => {
  const dbRow = (sizes: unknown) => ({
    candidate_url: "https://shop.test/p",
    candidate_domain: "shop.test",
    price_amount: "30",
    price_currency: "GBP",
    market: "OVERSEAS",
    system_verdict: "SAME",
    match_truth: "EXACT_IDENTIFIER",
    price_tier: "EXACT",
    blockers: [],
    price_status: "VERIFIED_CURRENT",
    sold_out: false,
    match_reasons: [],
    ...(sizes === undefined ? {} : { candidate_sizes: sizes }),
    source: "OVERSEAS_AUTO",
    first_seen_at: "2026-12-17T00:00:00Z",
    last_seen_at: "2026-12-17T00:00:00Z",
  });

  it.each([
    [["2-3 Years"], ["2-3 Years"]],
    [null, null],
    [undefined, null],
    [[], null],
    [[1, 2], null],
    ["2Y", null],
  ] as [unknown, string[] | null][])("G-1 DB 값 %j → 복원 %j (모르면 null)", (stored, want) => {
    expect(candidateReviewRowFromDb(dbRow(stored)).sizes ?? null).toEqual(want);
    expect(toSavedCandidateRows([candidateReviewRowFromDb(dbRow(stored))])[0]!.sizes ?? null).toEqual(want);
  });

  const AT = "2026-12-17T00:00:00.000Z";
  const origin = { url: "https://o.test/p", currency: "GBP", amount: 37, costComputable: true, soldOut: false, sizes: ["2-3 yrs"] };
  const quote = (amount: number) => ({
    productKrw: amount * 1800,
    isRateEstimate: false,
    lines: Object.fromEntries(
      ["product", "shipping", "customsDuty", "importVat", "paymentFxFee", "agencyFee"].map((k) => [
        k,
        { amountKrw: k === "product" ? amount * 1800 : 1000, status: "ESTIMATED", basis: "t" },
      ]),
    ) as never,
  });
  const classify = (sizes: string[] | null) =>
    evaluateOverseasSourcing({
      origin,
      candidates: [{ domain: "shop.test", url: "https://shop.test/p", market: "OVERSEAS", currency: "GBP", amount: 30, verdict: "SAME", aggregationBasis: "CODE_CONFIRMED", priceTier: "EXACT", priceStatus: "VERIFIED_CURRENT", blockers: [], soldOut: false, sizes }],
      quote,
      observedAt: AT,
    });

  it("G-2 POST → 저장 → GET 왕복: 공식 후보 분류·사이즈 판정이 같다", async () => {
    const posted = ["2-3 Years", "4-5 Years"];
    await recordSeenCandidates({ ...base, candidates: [seen(posted)] });
    const stored = (sent.find((s) => s.op === "insert")!.payload as Record<string, unknown>[])[0]!;
    const restored = toSavedCandidateRows([candidateReviewRowFromDb({ ...dbRow(undefined), candidate_sizes: stored.candidate_sizes })])[0]!.sizes ?? null;
    const a = classify(posted);
    const b = classify(restored);
    expect(b.options.map((o) => [o.domain, o.sizeCompatibility])).toEqual(a.options.map((o) => [o.domain, o.sizeCompatibility]));
    expect(b.options.map((o) => o.sizeCompatibility)).toEqual(["COMPATIBLE"]);
  });

  it("G-3 086 이전에 저장된 행(사이즈 없음)은 GET 에서 참고 후보 — 공식으로 «추정» 하지 않는다", () => {
    const restored = toSavedCandidateRows([candidateReviewRowFromDb(dbRow(undefined))])[0]!.sizes ?? null;
    const r = classify(restored);
    expect(r.options).toEqual([]);
    expect(r.referenceOptions.map((o) => o.sizeCompatibility)).toEqual(["UNKNOWN"]);
  });
});

describe("B — 재조회 근거 등급", () => {
  it("B-1 공식 후보 3건의 저장값(SAME · STRONG_IDENTIFIER)은 GET 에서도 CODE_CONFIRMED — 소싱 자격이 유지된다", async () => {
    const { resolveStoredLinkAggregationBasis } = await import("../domestic-price-aggregation-basis");
    expect(resolveStoredLinkAggregationBasis({ matchTruth: "STRONG_IDENTIFIER", crossSellerVerdict: "SAME", judgementBlockers: [] })).toBe("CODE_CONFIRMED");
  });
});

describe("W — 배선(소스)", () => {
  const strip = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const route = strip(readFileSync(join(__dirname, "../../check/route.ts"), "utf8"));
  const mi = strip(readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8"));
  it("W-1 POST 이력 저장이 sink 의 사이즈를 넘긴다", () => {
    /** 🔵 E-5 — 행 변환이 `toSeenInput` 하나로 모였다(일반 기록·재투입 이어쓰기 공용). */
    expect(route).toMatch(/const toSeenInput = \(e: GeminiTransientEvidence\) => \(\{[\s\S]*?sizes: e\.sizes \?\? null,\s*\}\);/);
    expect(route).toContain("candidates: seen.map(({ e, source }) => ({ ...toSeenInput(e), source })),");
  });
  it("W-2 GET 복원기가 저장분 사이즈를 판정 입력이 아닌 소싱 맵으로 되돌린다", () => {
    expect(mi).toMatch(/soldOut: r\.soldOut,\s*sizes: r\.sizes \?\? null,\s*basis: null,/);
    expect(mi.match(/e\.sizes/g)?.length).toBe(1);
  });
});
