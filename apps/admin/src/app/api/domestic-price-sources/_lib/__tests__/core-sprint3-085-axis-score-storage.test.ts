import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 — 085(AXIS_SCORE) 저장 계약 · **085 미적용 환경 폴백**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🟢 085 적용 DB  → AXIS_SCORE 를 **그대로** 저장한다(위장 0).
 * 🟢 085 미적용 DB → 084 check 위반(23514 · 제약 이름) ⟹ **그 칸만 null** 로 재시도(085 이전 동작).
 * 🔴 관계없는 check 위반 · 다른 basis 는 폴백이 삼키지 않는다(실패를 그대로 돌려준다).
 * 🔴 NAME_ONLY·NOT_SAME 으로 위장하지 않는다.
 */
const hoisted = vi.hoisted(() => ({
  upsertRows: [] as Record<string, unknown>[],
  /** 085 미적용 DB 흉내 — 084 check 에 AXIS_SCORE 가 없다. */
  pre085: false,
  /** 관계없는 check 위반 흉내. */
  otherCheckViolation: false,
}));

vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: (row: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            hoisted.upsertRows.push({ ...row });
            if (hoisted.otherCheckViolation) {
              return { data: null, error: { message: 'new row for relation "domestic_product_links" violates check constraint "domestic_product_links_match_truth_check"' } };
            }
            if (hoisted.pre085 && row.aggregation_basis === "AXIS_SCORE") {
              return { data: null, error: { message: 'new row for relation "domestic_product_links" violates check constraint "domestic_product_links_aggregation_basis_check"' } };
            }
            return { data: { ...row, id: "l1", created_at: "t", updated_at: "t" }, error: null };
          },
        }),
      }),
    }),
  }),
}));

const { upsertDomesticProductLink } = await import("../domestic-product-link");
const { storableAggregationBasis, STORABLE_AGGREGATION_BASES } = await import(
  "../../../price-history/_lib/domestic-price-aggregation-basis"
);

const base = {
  snapshotId: "s1",
  sourceId: "src1",
  externalUrl: "https://example.com/p",
  matchType: "REVIEW_REQUIRED" as const,
  matchConfidence: 0.7,
  matchReasons: ["관측: 축 합계 SAME"],
  matchTruth: "TEXT_CONFIRMED" as const,
  verified: false,
  crossSellerVerdict: "SAME" as const,
};

beforeEach(() => {
  hoisted.upsertRows = [];
  hoisted.pre085 = false;
  hoisted.otherCheckViolation = false;
});

describe("085 저장 계약", () => {
  it("X-1 🟢 저장 경계가 AXIS_SCORE 를 그대로 통과시킨다(위장 0)", () => {
    expect(storableAggregationBasis("AXIS_SCORE")).toBe("AXIS_SCORE");
    expect(STORABLE_AGGREGATION_BASES.has("AXIS_SCORE")).toBe(true);
  });

  it("X-2 🟢 085 적용 DB — AXIS_SCORE 1회 저장 · 재시도 0", async () => {
    const r = await upsertDomesticProductLink({ ...base, aggregationBasis: "AXIS_SCORE", aggregationBasisSource: "JUDGEMENT_EVIDENCE" });
    expect(r.ok).toBe(true);
    expect(hoisted.upsertRows).toHaveLength(1);
    expect(hoisted.upsertRows[0].aggregation_basis).toBe("AXIS_SCORE");
  });

  it("X-3 🟢 085 미적용 DB — 그 칸만 null 로 재시도 · 링크 저장은 성공(085 이전 동작)", async () => {
    hoisted.pre085 = true;
    const r = await upsertDomesticProductLink({ ...base, aggregationBasis: "AXIS_SCORE", aggregationBasisSource: "JUDGEMENT_EVIDENCE" });
    expect(r.ok).toBe(true);
    expect(hoisted.upsertRows).toHaveLength(2);
    expect(hoisted.upsertRows[1].aggregation_basis).toBeNull();
    // 🔴 위장 0 — 다른 근거 값으로 바꾸지 않는다
    expect(hoisted.upsertRows[1].aggregation_basis).not.toBe("NAME_ONLY");
    // 나머지 칸은 그대로(판정·근거 문장 보존)
    for (const k of ["match_truth", "cross_seller_verdict", "match_reasons", "aggregation_basis_source"]) {
      expect(hoisted.upsertRows[1][k]).toEqual(hoisted.upsertRows[0][k]);
    }
  });

  it("X-4 🔴 관계없는 check 위반은 폴백이 삼키지 않는다(실패 그대로)", async () => {
    hoisted.otherCheckViolation = true;
    const r = await upsertDomesticProductLink({ ...base, aggregationBasis: "AXIS_SCORE", aggregationBasisSource: "JUDGEMENT_EVIDENCE" });
    expect(r.ok).toBe(false);
    expect(hoisted.upsertRows).toHaveLength(1);
  });

  it("X-5 🔴 다른 basis 는 폴백 대상이 아니다(085 미적용 DB 에서도 그대로 저장)", async () => {
    hoisted.pre085 = true;
    const r = await upsertDomesticProductLink({ ...base, aggregationBasis: "CODE_CONFIRMED", aggregationBasisSource: "JUDGEMENT_EVIDENCE" });
    expect(r.ok).toBe(true);
    expect(hoisted.upsertRows).toHaveLength(1);
    expect(hoisted.upsertRows[0].aggregation_basis).toBe("CODE_CONFIRMED");
  });
});
