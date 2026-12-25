/**
 * 🔵 LAST-SEEN-AT-VERDICT-GUARD (CPO 승인 2026-12-25 · PR #72)
 *
 * `candidate_reviews.last_seen_at` 은 국내 가격 30일 신선도의 입력(가격 관측 시각)이다.
 * 🔴 결함: 사람 판정 클릭(`saveHumanVerdict`)이 가격을 다시 보지 않고 이 칸을 «지금» 으로 바꿨다
 *    ⟹ 오래된 가격이 방금 관측된 것처럼 신선해질 수 있었다(Production 현재 영향 0건 · 판정 클릭 갱신 25행 중 국내 가격 행 0).
 * 🟢 수정: 판정 시각은 `reviewed_at` 하나 · 관측 시각은 가격을 실제로 다시 본 경로(`recordSeenCandidates`)만 바꾼다.
 * 🔴 네트워크 0 · DB 0 (가짜 클라이언트가 «보내는 문장» 만 본다).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isDomesticObservationFresh } from "../domestic-price-freshness";

type Sent = { table: string; op: string; payload?: unknown };
let sent: Sent[];
let existingId: string | null;

function fakeClient() {
  const make = (table: string, op: string, payload?: unknown) => {
    sent.push({ table, op, payload });
    const filters: string[] = [];
    const result = () => {
      if (op === "select" && filters.includes("in")) {
        return { data: existingId ? [{ id: existingId, candidate_url: "k" }] : [], error: null };
      }
      if (op === "select") return { data: existingId ? { id: existingId } : null, error: null };
      return { data: { id: "row-1" }, error: null };
    };
    const builder: Record<string, unknown> = {
      eq: () => builder,
      in: (_c: string, keys: string[]) => {
        filters.push("in");
        /** 🟢 조회한 키를 그대로 돌려준다(키가 맞아야 갱신 경로를 탄다). */
        const r = { data: existingId ? keys.map((k) => ({ id: existingId, candidate_url: k })) : [], error: null };
        return { ...builder, then: (res: (v: unknown) => unknown) => Promise.resolve(r).then(res) };
      },
      select: () => builder,
      maybeSingle: () => Promise.resolve(result()),
      then: (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res),
    };
    return builder;
  };
  return {
    from: (table: string) => ({
      select: (cols: string) => make(table, "select", cols),
      insert: (payload: unknown) => make(table, "insert", payload),
      update: (payload: unknown) => make(table, "update", payload),
    }),
  };
}

vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => fakeClient() }));
const { saveHumanVerdict, recordSeenCandidates } = await import("../candidate-review");
const { toSavedCandidateRows } = await import("../saved-candidate-rows");
const { savedCandidateRowsToEvidence } = await import("../market-intelligence");

const base = { snapshotId: "snap-1", originCode: "B226AC009", workspaceId: "ws-1", candidateUrl: "https://donokids.com/shop/shopdetail.html?branduid=1" };
const writes = () => sent.filter((s) => s.op === "update" || s.op === "insert");

beforeEach(() => {
  sent = [];
  existingId = null;
});

describe("LAST-SEEN-AT — 판정 시각과 가격 관측 시각을 섞지 않는다", () => {
  it("T-1 오래된 가격에서 사람 SAME 판정 → 관측 시각을 쓰지 않는다(판정 시각만 쓴다)", async () => {
    existingId = "row-1";
    await saveHumanVerdict({ ...base, humanVerdict: "SAME" });
    const w = writes();
    expect(w).toHaveLength(1);
    expect(w[0].payload).not.toHaveProperty("last_seen_at");
    expect(w[0].payload).toHaveProperty("reviewed_at");
    expect(w[0].payload).toHaveProperty("human_verdict", "SAME");
  });

  it("T-2 오래된 가격에서 사람 DIFFERENT 판정 → 관측 시각을 쓰지 않는다", async () => {
    existingId = "row-1";
    await saveHumanVerdict({ ...base, humanVerdict: "DIFFERENT" });
    for (const w of writes()) expect(w.payload).not.toHaveProperty("last_seen_at");
  });

  it("T-2b 행이 없어 판정이 새 행을 만들 때도 관측 시각을 «명시» 하지 않는다(DB 기본값만)", async () => {
    existingId = null;
    await saveHumanVerdict({ ...base, humanVerdict: "SAME" });
    const ins = writes().find((w) => w.op === "insert");
    expect(ins).toBeTruthy();
    expect(ins!.payload).not.toHaveProperty("last_seen_at");
  });

  it("T-3 실제 가격 재관측 성공(recordSeenCandidates) → 관측 시각을 갱신한다", async () => {
    existingId = "row-1";
    const before = Date.now();
    await recordSeenCandidates({
      snapshotId: "snap-1",
      originCode: "B226AC009",
      workspaceId: "ws-1",
      candidates: [{ candidateUrl: base.candidateUrl, source: "DOMESTIC_LISTING", priceAmount: 88_000, priceCurrency: "KRW", market: "KR" }],
    });
    const up = writes().find((w) => w.op === "update");
    expect(up).toBeTruthy();
    const seenAt = Date.parse((up!.payload as { last_seen_at: string }).last_seen_at);
    expect(seenAt).toBeGreaterThanOrEqual(before);
    /** 🔴 관측 경로는 사람 판단을 건드리지 않는다(WU-131 성질 유지). */
    expect(up!.payload).not.toHaveProperty("human_verdict");
    expect(up!.payload).not.toHaveProperty("reviewed_at");
  });

  it("T-4 재관측 실패(관측된 후보가 없음) → 아무 행도 쓰지 않는다(관측 시각 불변)", async () => {
    existingId = "row-1";
    const n = await recordSeenCandidates({ snapshotId: "snap-1", originCode: null, workspaceId: "ws-1", candidates: [] });
    expect(n).toBe(0);
    expect(writes()).toHaveLength(0);
  });

  it("T-4b 실패한 URL 은 «관측됨» 목록에 들어가지 않는다 — 라우트는 관측 증거 배열만 기록한다", () => {
    const route = readFileSync(path.join(__dirname, "..", "..", "check", "route.ts"), "utf8");
    const seen = route.slice(route.indexOf("const seen = ["), route.indexOf("await recordSeenCandidates("));
    for (const arr of ["webSearchEvidence", "domesticListingEvidence", "overseasAutoEvidence", "geminiEvidence", "urlCandidateEvidence"]) {
      expect(seen).toContain(`domesticShop.${arr}`);
    }
    /** 🔴 판정 저장 경로는 관측 시각 칸을 다시 들이지 않는다(주석 제외). */
    const lib = readFileSync(path.join(__dirname, "..", "candidate-review.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const save = lib.slice(lib.indexOf("export async function saveHumanVerdict"), lib.indexOf("export async function recordReviewedSameCarryover"));
    expect(save).not.toContain("last_seen_at");
  });

  it("T-5 30일 경계는 기존 그대로 — 30일째 현재 · 31일째부터 과거", () => {
    const now = Date.parse("2026-12-25T00:00:00Z");
    const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
    expect(isDomesticObservationFresh(ago(30), now)).toBe(true);
    expect(isDomesticObservationFresh(ago(31), now)).toBe(false);
    /** 🔴 판정 클릭이 관측 시각을 바꾸지 않으므로, 판정 뒤에도 31일 된 가격은 과거로 남는다. */
    expect(isDomesticObservationFresh(ago(45), now)).toBe(false);
  });
});

describe("LAST-SEEN-AT v2 — 행이 없을 때 판정이 «가격 관측 행» 을 만들지 않는다(CPO 보완)", () => {
  const ctx = { domain: "donokids.com", title: "Hug Hairy Monster", market: "KR", imageUrl: "https://x/i.jpg", priceAmount: 88_000, priceCurrency: "KRW" };
  for (const v of ["SAME", "DIFFERENT"] as const) {
    it(`V-${v} 새 행 + 사람 ${v} → 관측 시각·가격 칸을 싣지 않는다(식별 맥락은 싣는다)`, async () => {
      existingId = null;
      await saveHumanVerdict({ ...base, humanVerdict: v, candidate: ctx });
      const ins = writes().find((w) => w.op === "insert")!.payload as Record<string, unknown>;
      for (const col of ["last_seen_at", "price_amount", "price_currency", "price_status"]) expect(ins, col).not.toHaveProperty(col);
      expect(ins).toHaveProperty("candidate_domain", "donokids.com");
      expect(ins).toHaveProperty("human_verdict", v);
    });
  }

  it("V-DB DB 기본값이 last_seen_at 을 «지금» 으로 채워도 그 행은 가격 근거가 되지 않는다", () => {
    /** 🔴 DB 가 돌려줄 행을 그대로 흉내낸다 — 가격 칸 없음 · last_seen_at = DB 기본값 now(). */
    const dbNow = new Date().toISOString();
    const rows = toSavedCandidateRows([
      {
        id: "r1", workspaceId: "ws-1", snapshotId: "snap-1", originCode: "B226AC009", candidateUrl: base.candidateUrl,
        candidateDomain: "donokids.com", candidateTitle: "Hug Hairy Monster", imageUrl: null,
        priceAmount: null, priceCurrency: null, market: "KR", systemVerdict: null, matchTruth: null, priceTier: null,
        blockers: [], priceStatus: null, soldOut: null, matchReasons: [], humanVerdict: "SAME", humanNote: null,
        source: "SELLER_URL", firstSeenAt: dbNow, lastSeenAt: dbNow, reviewedAt: dbNow,
      } as never,
    ]);
    const ev = savedCandidateRowsToEvidence(rows);
    /** 🟢 가격 tier 가 없어 근거 목록에 들어가지 않거나, 들어가도 원화 가격이 없다(국내 집계는 priceKrw 없으면 버린다). */
    expect(ev.every((e) => e.priceKrw == null)).toBe(true);
  });
});
