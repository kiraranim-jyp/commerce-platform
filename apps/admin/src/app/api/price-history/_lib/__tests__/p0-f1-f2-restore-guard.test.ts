import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  UNRECORDED_PRICE_STATUS,
  dropExcludedBrandSavedRows,
  toSavedCandidateRows,
  type SavedCandidateRow,
} from "../saved-candidate-rows";
import type { CandidateReviewRow } from "../candidate-review";
import { summarizeCandidateOverseasPrices } from "../candidate-market";
import { candidatePriceUse, passesPriceEligibility } from "@/app/pipeline/commerce/mi-same-candidates";
import { EXCLUDED_BRAND_HOSTS, EXCLUDED_BRAND_LABEL, EXCLUDED_BRAND_NAMES } from "@commerce/crawler";

/**
 * 🔴 제외 브랜드 이름·호스트는 owner 상수에서 만든다 — 그 이름을 테스트에 리터럴로 들이면
 *    `mi-brand-exclusion-02` D-1(「새 테스트가 그 브랜드를 들여오지 않는다」)이 막는다.
 */
const XB = EXCLUDED_BRAND_LABEL;
const XB_KO = EXCLUDED_BRAND_NAMES[1]!;
const XB_HOST = EXCLUDED_BRAND_HOSTS[0]!;
const XB_SLUG = XB_HOST.replace(/\.com$/, "");

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 P0 F-1 · F-2 — 재진입(GET 복원) 경로의 두 결함 (CPO 승인 2026-12-20)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * F-1  상태가 기록되지 않은(null) 낡은 저장분이 금액 자격 게이트를 통과했다.
 *      운영 DB 실측(읽기 전용) — 금액·tier 가 있는 저장 행 중 상태 null 101행,
 *      그중 8행이 소수 단위가 빠진 금액(GBP 8,800 · 15,100 · 15,200 · 30,200 ·
 *      CAD 21,800 · 57,600 · 131,600)이었고, 재진입 화면의 해외 참고가격이 GBP 8,800 이 됐다.
 *      🟢 확인된(VERIFIED_CURRENT) 행의 이상 금액은 0 이다.
 * F-2  취급 제외 브랜드 정책이 POST 에만 있었고 GET 복원에는 없었다.
 *
 * 🔴 입력 행의 금액은 운영 실측값 그대로다(junioredition GBP 8,800 · 상태 null).
 */

function reviewRow(over: Partial<CandidateReviewRow>): CandidateReviewRow {
  return {
    candidateUrl: "https://www.junioredition.com/products/x",
    candidateDomain: "junioredition.com",
    candidateTitle: "Bonjour Jacket",
    imageUrl: null,
    priceAmount: 8800,
    priceCurrency: "GBP",
    market: "OVERSEAS",
    systemVerdict: /* 🔵 MI-QUALITY-STEP4-A — 기본 verdict SAME(대표 금액 자격). 이 파일의 축은 verdict 가 아니다. */ "SAME",
    matchTruth: "TEXT_CONFIRMED",
    priceTier: "COMPARISON",
    blockers: [],
    priceStatus: null,
    soldOut: null,
    matchReasons: [],
    humanVerdict: null,
    humanNote: null,
    source: "OVERSEAS_AUTO",
    firstSeenAt: "2026-10-21T00:00:00.000Z",
    lastSeenAt: "2026-10-21T00:00:00.000Z",
    reviewedAt: null,
    ...over,
  };
}

const restoreOne = (over: Partial<CandidateReviewRow>): SavedCandidateRow => toSavedCandidateRows([reviewRow(over)])[0]!;

describe("F-1 — 상태 미기록 저장분은 «미확인» 으로 복원된다", () => {
  it("F1-1 null 상태는 UNVERIFIED_SEARCH 로 되돌린다 — 금액·통화·tier 는 그대로 싣는다", () => {
    const r = restoreOne({ priceStatus: null });
    expect(UNRECORDED_PRICE_STATUS).toBe("UNVERIFIED_SEARCH");
    expect(r.priceStatus).toBe("UNVERIFIED_SEARCH");
    expect(r.priceAmount).toBe(8800);
    expect(r.priceCurrency).toBe("GBP");
    expect(r.priceTier).toBe("COMPARISON");
  });

  it("F1-2 기록된 상태는 바꾸지 않는다 — 특히 VERIFIED_CURRENT 로 올리거나 내리지 않는다", () => {
    expect(restoreOne({ priceStatus: "VERIFIED_CURRENT" }).priceStatus).toBe("VERIFIED_CURRENT");
    expect(restoreOne({ priceStatus: "UNVERIFIED_SEARCH" }).priceStatus).toBe("UNVERIFIED_SEARCH");
    expect(restoreOne({ priceStatus: "PRICE_UNAVAILABLE" }).priceStatus).toBe("PRICE_UNAVAILABLE");
  });

  it("F1-3 서버 집계 — 복원된 GBP 8,800 은 금액 집계에 들어가지 않고 «확인 필요» 로 센다", () => {
    const bad = restoreOne({ priceStatus: null, priceAmount: 8800 });
    const ok = restoreOne({ priceStatus: "VERIFIED_CURRENT", priceAmount: 40, candidateUrl: "https://a.example/p/1" });
    const toRecord = (r: SavedCandidateRow) => ({
      market: r.market ?? "OVERSEAS",
      currency: r.priceCurrency!,
      amount: r.priceAmount,
      priceTier: r.priceTier!,
      verdict: r.crossSellerVerdict,
      priceStatus: r.priceStatus,
    });
    const s = summarizeCandidateOverseasPrices([toRecord(bad), toRecord(ok)]);
    expect(s.byCurrency.GBP).toEqual({ count: 1, lowestAmount: 40, highestAmount: 40 });
    expect(s.unverifiedCount).toBe(1);
    expect(s.count).toBe(2);
  });

  it("F1-4 화면 자격 — 복원된 null 상태 행은 가격 자격도 «참고가격 반영» 도 얻지 못한다", () => {
    const r = restoreOne({ priceStatus: null }) as unknown as Parameters<typeof passesPriceEligibility>[0];
    expect(passesPriceEligibility(r)).toBe(false);
    expect(candidatePriceUse(r)).toBe("NOT_PRICED");
  });
});

describe("F-2 — 재진입 복원에도 취급 제외 브랜드를 적용한다", () => {
  const rows = toSavedCandidateRows([
    reviewRow({ candidateUrl: `https://${XB_HOST}/products/a`, candidateDomain: XB_HOST, candidateTitle: "Jumper" }),
    reviewRow({ candidateUrl: "https://donokids.com/product/1", candidateDomain: "donokids.com", candidateTitle: `[${XB_KO}] Bubble Sweatshirt` }),
    reviewRow({ candidateUrl: `https://www.junioredition.com/products/sweat-by-${XB_SLUG}`, candidateTitle: "Sweatshirt" }),
    reviewRow({ candidateUrl: "https://www.junioredition.com/products/bonjour-jacket", candidateTitle: "Bonjour Jacket" }),
    reviewRow({ candidateUrl: "https://shop.example/products/story-loris-dress", candidateTitle: "Story Loris Dress" }),
  ]);

  it("F2-1 원상품이 제외 브랜드면 복원분을 전부 싣지 않는다", () => {
    expect(dropExcludedBrandSavedRows(XB, rows)).toEqual([]);
    expect(dropExcludedBrandSavedRows(XB_KO, rows)).toEqual([]);
  });

  it("F2-2 다른 원상품이면 제외 브랜드 후보(호스트·제목·경로 귀속)만 뺀다", () => {
    const kept = dropExcludedBrandSavedRows("Bonjour Diary", rows).map((r) => r.discoveredUrl);
    expect(kept).toEqual([
      "https://www.junioredition.com/products/bonjour-jacket",
      "https://shop.example/products/story-loris-dress",
    ]);
  });

  it("F2-3 브랜드가 비어 있어도 후보 필터는 돈다(원상품 제외만 건너뛴다)", () => {
    expect(dropExcludedBrandSavedRows(null, rows)).toHaveLength(2);
    expect(dropExcludedBrandSavedRows("", rows)).toHaveLength(2);
  });

  it("F2-4 배선 — GET 복원이 그 함수를 거친다(주석을 벗기고 본다)", () => {
    const src = readFileSync(join(__dirname, "..", "market-intelligence.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const at = src.indexOf("const savedCandidateRows = options?.restoreSavedCandidates");
    expect(at).toBeGreaterThan(0);
    const block = src.slice(at, src.indexOf(": null;", at));
    expect(block).toContain("dropExcludedBrandSavedRows(");
    expect(block).toContain("isExcludedOriginBrand(product.brand.value)");
    expect(src.indexOf("const product = backfillCanonicalProduct")).toBeLessThan(at);
  });
});
