/**
 * 🔵 MI-QUALITY-STEP4-A (CPO 승인 2026-12-25) — 해외 대표 참고가격은 SAME 만으로 만든다.
 *
 * 근거: Production 사람 판정 표본에서 해외 PRESUMED_SAME 36건 중 30건이 사람 DIFFERENT.
 * 🔴 판정·tier·후보 노출은 바꾸지 않는다 — 바뀌는 것은 대표 금액(`byCurrency`·`lowestKrw`) 자격 하나.
 * 🔴 국내 축(verdict 를 싣지 않는다)·사람 DIFFERENT 우선·CASE B(SAME 전용)는 그대로.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeCandidateOverseasPrices, type CandidateOverseasPriceRecord } from "../candidate-market";
import { candidatePriceUse } from "../../../../pipeline/commerce/mi-same-candidates";
import { presumedSameNoteText } from "../../../../pipeline/commerce/overseas-reference";
import { isExcludedFromRepresentativeOverseasPrice } from "@/lib/price-eligible-verdicts";

const os = (o: Partial<CandidateOverseasPriceRecord> & { verdict?: string | null }): CandidateOverseasPriceRecord =>
  ({
    market: "OVERSEAS",
    currency: "GBP",
    amount: 40,
    priceTier: "COMPARISON",
    priceStatus: "VERIFIED_CURRENT",
    ...o,
  }) as CandidateOverseasPriceRecord;

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("STEP4-A — 집계", () => {
  it("P-1 SAME 은 대표 금액에 들어가고 PRESUMED_SAME 은 빠진다(관측은 남는다)", () => {
    const s = summarizeCandidateOverseasPrices([
      os({ verdict: "SAME", amount: 45, sellerKey: "a.com" }),
      os({ verdict: "PRESUMED_SAME", amount: 19.8, sellerKey: "b.com" }),
    ]);
    expect(s.byCurrency.GBP).toEqual({ count: 1, lowestAmount: 45, highestAmount: 45 });
    expect(s.lowestSellerByCurrency?.GBP).toBe("a.com");
    expect(s.presumedSameExcludedCount).toBe(1);
    expect(s.count).toBe(2);
    expect(s.byPriceTier).toEqual({ COMPARISON: 2 });
  });

  it("P-2 원화 최저(lowestKrw)도 PRESUMED_SAME 이 정하지 않는다", () => {
    const s = summarizeCandidateOverseasPrices([
      os({ verdict: "SAME", amount: 64, currency: "EUR", priceKrwDerived: 100_000 }),
      os({ verdict: "PRESUMED_SAME", amount: 50, currency: "EUR", priceKrwDerived: 80_000 }),
    ]);
    expect(s.lowestKrw?.amountKrw).toBe(100_000);
    const only = summarizeCandidateOverseasPrices([os({ verdict: "PRESUMED_SAME", priceKrwDerived: 80_000 })]);
    expect(only.lowestKrw).toBeNull();
    expect(only.byCurrency).toEqual({});
  });

  it("N-1 사람 DIFFERENT 가 먼저다 — 추정 칸이 아니라 셀러 판단 칸으로 센다", () => {
    const s = summarizeCandidateOverseasPrices([os({ verdict: "PRESUMED_SAME", sellerDifferent: true })]);
    expect(s.sellerDifferentCount).toBe(1);
    expect(s.presumedSameExcludedCount).toBeUndefined();
  });

  it("N-2 순서 — 차이·미확인 사유가 이긴다(기존 칸의 의미 불변)", () => {
    const s = summarizeCandidateOverseasPrices([
      os({ verdict: "PRESUMED_SAME", blockers: ["BRAND_MISMATCH"] }),
      os({ verdict: "PRESUMED_SAME", priceStatus: "UNVERIFIED_SEARCH" }),
    ]);
    expect(s.observedDifferenceCount).toBe(1);
    expect(s.unverifiedCount).toBe(1);
    expect(s.presumedSameExcludedCount).toBeUndefined();
  });

  it("N-3 국내 축(verdict 없음)은 한 글자도 바뀌지 않는다", () => {
    const s = summarizeCandidateOverseasPrices([
      { market: "KR", currency: "KRW", amount: 88_000, priceTier: "COMPARISON", sellerKey: "a.kr" },
    ]);
    expect(s.byCurrency.KRW).toEqual({ count: 1, lowestAmount: 88_000, highestAmount: 88_000 });
    expect(s.presumedSameExcludedCount).toBeUndefined();
  });

  it("N-4 0 이면 칸이 없다 — 기존 응답 모양 불변", () => {
    const s = summarizeCandidateOverseasPrices([os({ verdict: "SAME" })]);
    expect("presumedSameExcludedCount" in s).toBe(false);
  });

  it("N-5 다른 verdict 는 기존 자격 그대로(SIMILAR·UNKNOWN 은 이미 빠지고 · null 은 막지 않는다)", () => {
    expect(isExcludedFromRepresentativeOverseasPrice("SAME")).toBe(false);
    expect(isExcludedFromRepresentativeOverseasPrice(null)).toBe(false);
    expect(isExcludedFromRepresentativeOverseasPrice(undefined)).toBe(false);
    expect(summarizeCandidateOverseasPrices([os({ verdict: null })]).byCurrency.GBP?.count).toBe(1);
  });
});

describe("STEP4-A — 화면", () => {
  const row = (market: string, verdict: string) => ({
    priceAmount: 40,
    priceStatus: "VERIFIED_CURRENT",
    priceTier: "COMPARISON",
    market,
    crossSellerVerdict: verdict,
    crossSellerBlockers: [],
  });

  it("U-1 해외 추정 후보 카드는 「미반영」 — 집계와 같은 말을 한다", () => {
    expect(candidatePriceUse(row("OVERSEAS", "PRESUMED_SAME"))).toBe("SAME_AXIS_ONLY");
    expect(candidatePriceUse(row("OVERSEAS", "SAME"))).toBe("USED");
  });

  it("U-2 국내 추정 후보 카드는 기존 동작 그대로(국내 집계는 verdict 를 보지 않는다)", () => {
    expect(candidatePriceUse(row("KR", "PRESUMED_SAME"))).toBe("USED");
  });

  it("U-3 안내 문장 — 「다른 상품」이라 단정하지 않고 0 이면 서지 않는다", () => {
    const t = presumedSameNoteText(2);
    expect(t).toContain("2곳");
    expect(t).toContain("추정 단계");
    expect(t).not.toContain("확정");
    expect(t).not.toContain("다른 상품");
    expect(presumedSameNoteText(0)).toBeNull();
    expect(presumedSameNoteText(undefined)).toBeNull();
  });

  it("U-4 화면은 그 칸을 «읽는다» — 금액 0 판단 합계와 안내 줄 둘 다", () => {
    const src = strip(
      readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "MarketPriceComparison.tsx"), "utf8"),
    );
    expect(src).toContain("(reference?.presumedSameExcludedCount ?? 0)");
    expect(src).toContain("presumedSameNoteText(reference?.presumedSameExcludedCount)");
  });
});
