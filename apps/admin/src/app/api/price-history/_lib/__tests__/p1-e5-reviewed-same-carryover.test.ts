/**
 * 🔵 P1 E-5 — 사람이 확정한 동일상품(REVIEWED_SAME)이 새 스냅샷에서 사라졌다(2026-12-20).
 *
 * 원인: 재투입 URL 은 «다른 스냅샷» 의 사람 SAME 기록에서 오는데, 저장은 「그 행은 이미 이 표에
 * 있다」는 전제로 건너뛰었다 ⟹ 새 스냅샷에는 행이 없어 GET 재진입이 근거를 덜 보였다.
 * 수정: 그 스냅샷에 «없는 행만» · 원래 출처로 · 사람 판정은 복사하지 않고 넣는다.
 * 🔴 DB 0 — supabase 클라이언트를 흉내 낸다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Sent = { op: string; payload?: unknown };
let sent: Sent[];
let existingUrls: string[];

function fakeClient() {
  const make = (op: string, payload?: unknown) => {
    sent.push({ op, payload });
    const result = () =>
      op === "select"
        ? { data: existingUrls.map((u, i) => ({ id: `row-${i}`, candidate_url: u })), error: null }
        : { data: null, error: null };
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

const { recordReviewedSameCarryover, reviewKey } = await import("../candidate-review");

const base = {
  snapshotId: "11111111-1111-1111-1111-111111111111",
  originCode: "B226AC009",
  workspaceId: "22222222-2222-2222-2222-222222222222",
};
const cand = (url: string, systemVerdict: string) => ({
  candidateUrl: url,
  candidateDomain: new URL(url).hostname,
  priceAmount: 25.9,
  priceCurrency: "GBP",
  market: "OVERSEAS",
  systemVerdict,
  matchTruth: null,
  priceTier: systemVerdict === "SAME" ? "EXACT" : "COMPARISON",
  blockers: [],
  priceStatus: "VERIFIED_CURRENT",
  soldOut: false,
  sizes: ["2-3Y"],
});
const J = "https://www.junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses";
const T = "https://thefrontshop.com/products/hug";

beforeEach(() => {
  sent = [];
  existingUrls = [];
});

const inserted = () => sent.filter((s) => s.op === "insert").flatMap((s) => s.payload as Record<string, unknown>[]);

describe("E-5 재투입 후보 이어쓰기", () => {
  it("R-1 🟢 새 스냅샷에 없는 행은 원래 출처로 넣는다", async () => {
    const n = await recordReviewedSameCarryover({
      ...base,
      candidates: [cand(J, "SAME")],
      entries: [{ url: J, source: "OVERSEAS_AUTO" }],
    });
    expect(n).toBe(1);
    const rows = inserted();
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("OVERSEAS_AUTO");
    expect(rows[0].system_verdict).toBe("SAME");
    expect(rows[0].candidate_sizes).toEqual(["2-3Y"]);
  });

  it("R-2 🔴 사람 판정은 복사하지 않는다 — 시스템이 PRESUMED 면 그대로 PRESUMED(승격 0)", async () => {
    await recordReviewedSameCarryover({
      ...base,
      candidates: [cand(J, "PRESUMED_SAME")],
      entries: [{ url: J, source: "OVERSEAS_AUTO" }],
    });
    const row = inserted()[0];
    expect(row).not.toHaveProperty("human_verdict");
    expect(row).not.toHaveProperty("human_note");
    expect(row.system_verdict).toBe("PRESUMED_SAME");
  });

  it("R-3 🔴 이미 있는 행은 갱신하지 않는다(원래 출처를 덮지 않는다)", async () => {
    existingUrls = [reviewKey(J)];
    const n = await recordReviewedSameCarryover({
      ...base,
      candidates: [cand(J, "SAME")],
      entries: [{ url: J, source: "SELLER_URL" }],
    });
    expect(n).toBe(0);
    expect(sent.some((s) => s.op === "update")).toBe(false);
    expect(sent.some((s) => s.op === "insert")).toBe(false);
  });

  it("R-4 🔴 출처를 모르는 후보는 적지 않는다(지어내지 않는다)", async () => {
    const n = await recordReviewedSameCarryover({
      ...base,
      candidates: [cand(T, "SAME")],
      entries: [{ url: J, source: "OVERSEAS_AUTO" }],
    });
    expect(n).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("R-5 🟢 URL 표기 차이(쿼리·대소문자)는 같은 후보로 본다", async () => {
    const n = await recordReviewedSameCarryover({
      ...base,
      candidates: [cand(J + "?_pos=1&_sid=x", "SAME")],
      entries: [{ url: J.toUpperCase().replace("HTTPS://", "https://"), source: "OVERSEAS_AUTO" }],
    });
    expect(n).toBe(1);
  });

  it("R-6 🔴 배선 — 일반 기록 «뒤» · 재고 근거 저장 «앞» 에서 이어쓴다(재고는 행이 있어야 저장된다)", () => {
    const route = readFileSync(join(__dirname, "..", "..", "check", "route.ts"), "utf8");
    const seenAt = route.indexOf("candidates: seen.map(({ e, source }) => ({ ...toSeenInput(e), source })),");
    const carryAt = route.indexOf("await recordReviewedSameCarryover({");
    const stockAt = route.indexOf("await recordStockEvidence({");
    expect(seenAt).toBeGreaterThan(0);
    expect(carryAt).toBeGreaterThan(seenAt);
    expect(stockAt).toBeGreaterThan(carryAt);
    expect(route).toContain("candidates: reviewed.map((e) => toSeenInput(e)),");
  });
});
