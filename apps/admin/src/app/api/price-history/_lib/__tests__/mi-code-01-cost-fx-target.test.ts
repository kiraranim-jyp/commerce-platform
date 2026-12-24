/**
 * 🔵🔵 MI-CODE-01(CPO 확정 2026-12-24) — 원가·환율·목표가 정합성.
 *
 * ① 최신 원본 관측이 품절이면 원가를 인정하지 않고 과거 가격(더 오래된 관측 · 스냅샷 정적 가격)으로 대체하지 않는다.
 * ② 외화 원가는 «분석 시점 환율» 하나로 만들고, 착지원가·권장가·마진이 같은 원화 원가를 쓴다.
 * ③ 목표 판매가와 CASE A/B 경계는 «수수료 차감 후» 목표 마진을 충족한다: P = C / (1 − f − m).
 *
 * 실측 사례(Production 2026-12-24):
 *   959e4c35 — EUR 52.5 · 12/13 관측 품절 · 화면 「추천 판매가격 ₩112,000 · 마진 12.2%」(정적 가격 대체)
 *   32f7b651 — GBP 119 · 9/22 관측 환율 1,838 고정(₩218,721) ↔ 분석 시점 1,711.849203
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computePriceBreakdown, computePriceRecommendation, netMarginPercentAt } from "@commerce/pricing";
import { resolveOriginCostQuote } from "../price-observations";

const RATES = { KRW: 1, GBP: 1711.849203, EUR: 1431.26 };

function obs(p: Partial<Parameters<typeof resolveOriginCostQuote>[0][number]> & { checkedAt?: string }) {
  return {
    soldOut: false as boolean | null,
    currency: "GBP",
    priceAmount: 119 as number | null,
    priceKrw: 218721 as number | null,
    salePriceKrw: null as number | null,
    exchangeRate: 1838 as number | null,
    ...p,
  };
}

const strip = (src: string) =>
  src
    .split(String.fromCharCode(13)).join("")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");
const MI = strip(readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8"));
const READINESS = strip(
  readFileSync(path.join(__dirname, "..", "..", "..", "snapshots", "_lib", "compute-readiness.ts"), "utf8"),
);

describe("MI-CODE-01 STEP 1 — 최신 원본이 품절이면 원가가 아니다", () => {
  it("1-a 최신 관측 품절 + 과거 정상 가격 → SOLD_OUT · 원가 없음(과거 관측으로 대체하지 않는다)", () => {
    const q = resolveOriginCostQuote(
      [obs({ soldOut: true, currency: "EUR", priceAmount: 52.5, priceKrw: 75295 }), obs({ soldOut: false })],
      RATES,
    );
    expect(q.status).toBe("SOLD_OUT");
    expect(q.costKrw).toBeNull();
    expect(q.amount).toBeNull();
  });

  it("1-b 최신 관측 정상 판매 → ELIGIBLE · 분석 시점 환율 원가", () => {
    const q = resolveOriginCostQuote([obs({ soldOut: false })], RATES);
    expect(q.status).toBe("ELIGIBLE");
    expect(q.amount).toBe(119);
    expect(q.currency).toBe("GBP");
    expect(q.costKrw).toBe(Math.round(119 * RATES.GBP)); // 203,710 — 관측 당시 218,721 이 아니다
  });

  it("1-c 재고 UNKNOWN(soldOut null) 은 품절이 아니다 → 원가로 쓴다", () => {
    expect(resolveOriginCostQuote([obs({ soldOut: null })], RATES).status).toBe("ELIGIBLE");
  });

  it("1-d 재고 조회 실패도 null 로 저장된다 — 품절로 바꿔 읽지 않는다", () => {
    const q = resolveOriginCostQuote([obs({ soldOut: null, priceAmount: 119 })], RATES);
    expect(q.costKrw).not.toBeNull();
  });

  it("1-e 최신 관측이 없으면 NONE — 기존 정적 경로가 답한다(이 함수는 원가를 만들지 않는다)", () => {
    const q = resolveOriginCostQuote([], RATES);
    expect(q.status).toBe("NONE");
    expect(q.costKrw).toBeNull();
  });

  it("1-f MI — 품절이면 SOURCE_SOLD_OUT 이고 그때 원가 계산(착지원가·권장가·마진)을 하지 않는다", () => {
    expect(MI).toContain('originSoldOut\n      ? "SOURCE_SOLD_OUT"');
    expect(MI).toMatch(/costSource === "UNVERIFIED_SOURCE_PRICE"\s*\|\|\s*costSource === "SOURCE_SOLD_OUT"(\s*\|\|\s*costSource === "[A-Z_]+")*\s*\?\s*false/);
    // 정적 가격으로 넘어가는 분기는 STATIC_SNAPSHOT 에서만 시작한다(품절이면 들어가지 않는다)
    expect(MI).toContain('costSource === "STATIC_SNAPSHOT" &&\n    originCostQuote.status === "ELIGIBLE"');
    expect(MI).toContain('"SOURCE_SOLD_OUT" as const');
  });

  it("1-g MI·대시보드 — 판정용 원가(costPriceKrw)가 같은 함수를 읽는다(priceKrw 직접 읽기 0)", () => {
    expect(MI).not.toContain("originHistory[0]?.priceKrw");
    expect(READINESS).not.toContain("originHistory[0]?.priceKrw");
    expect(MI).toContain('originCostQuote.status === "ELIGIBLE" ? originCostQuote.costKrw : null');
    expect(READINESS).toContain('originCostQuote.status === "ELIGIBLE" ? originCostQuote.costKrw : null');
  });
});

describe("MI-CODE-01 STEP 2 — 환율은 분석 시점 하나", () => {
  it("2-a 판정 원가와 착지원가의 원화가 «같은 환율» 이다(32f7b651)", () => {
    const q = resolveOriginCostQuote([obs({})], RATES);
    const cost = computePriceBreakdown(
      { originalAmount: q.amount!, originalCurrency: q.currency!, shippingKrw: 12000, feePercent: 10, marginPercent: 12 },
      RATES,
    );
    expect(cost.costKrw).toBe(q.costKrw);
    expect(cost.exchangeRate).toBeCloseTo(RATES.GBP, 2);
    expect(cost.landedCostKrw).toBe(215710);
  });

  it("2-b 권장가와 마진이 같은 원가 위에 선다 — ₩277,000 은 수수료 차감 후 12.1% (혼합 계산이면 6.7%)", () => {
    const landed = 215710;
    expect(netMarginPercentAt(277000, landed, 10)).toBe(12.1);
    expect(netMarginPercentAt(277000, 230721, 10)).toBe(6.7); // 예전 화면 — 9월 환율 원가
  });

  it("2-c 할인가는 원화로만 저장된다 → 관측 환율로 원래 통화 금액을 되돌린 뒤 분석 시점 환율을 곱한다", () => {
    const q = resolveOriginCostQuote([obs({ priceKrw: 218721, salePriceKrw: 183800, exchangeRate: 1838 })], RATES);
    expect(q.amount).toBe(100);
    expect(q.costKrw).toBe(Math.round(100 * RATES.GBP));
  });

  it("2-d 환율을 모르는 통화는 원화를 지어내지 않는다(null)", () => {
    const q = resolveOriginCostQuote([obs({ currency: "XYZ", priceAmount: 84 })], RATES);
    expect(q.status).toBe("ELIGIBLE");
    expect(q.costKrw).toBeNull();
  });

  it("2-e 원화 관측은 환율을 거치지 않는다", () => {
    const q = resolveOriginCostQuote([obs({ currency: "KRW", priceAmount: 101313, priceKrw: 101313, exchangeRate: 1 })], RATES);
    expect(q.costKrw).toBe(101313);
  });

  it("2-f MI 는 실측 관측의 «원래 통화 금액» 을 착지원가 입력으로 넘긴다(원화 고정값 0)", () => {
    expect(MI).toContain("resolvedOriginalAmount = originCostQuote.amount;");
    expect(MI).toContain("resolvedOriginalCurrency = originCostQuote.currency;");
    expect(MI).not.toContain("resolvedOriginalAmount = latestOrigin.priceKrw");
    expect(MI).not.toContain("resolvedOriginalAmount = latestOrigin.salePriceKrw");
  });
});

describe("MI-CODE-01 STEP 3 — 목표 판매가 = C / (1 − f − m)", () => {
  const base = {
    totalCostKrw: 230721,
    minimumMarginPercent: 10,
    targetMarginPercent: 12,
    expectedFeePercent: 10,
    domesticBasis: "EXACT" as const,
    domesticAveragePriceKrw: null,
  };

  it("3-a 목표가에서 계산한 수수료 차감 후 마진이 목표 마진과 같다", () => {
    const r = computePriceRecommendation({ ...base, domesticLowestPriceKrw: 258000 });
    expect(r.targetPrice).toBe(Math.round(230721 / 0.78)); // 295,796
    expect(netMarginPercentAt(r.targetPrice, 230721, 10)).toBe(12);
  });

  it("3-b CASE A 경계도 같은 기준 — 예전 목표가(₩262,183)는 이제 CASE A 가 아니다", () => {
    expect(computePriceRecommendation({ ...base, domesticLowestPriceKrw: 262183 }).marketCase).toBe("B");
    expect(computePriceRecommendation({ ...base, domesticLowestPriceKrw: 295796 }).marketCase).toBe("A");
    const a = computePriceRecommendation({ ...base, domesticLowestPriceKrw: 320000 });
    expect(a.marketCase).toBe("A");
    expect(a.netMarginPercent!).toBeGreaterThanOrEqual(12);
  });

  it("3-c 수수료가 없으면(0) 예전 식과 같다 — 수수료율·CASE 정책은 바꾸지 않았다", () => {
    const r = computePriceRecommendation({ ...base, expectedFeePercent: 0, domesticLowestPriceKrw: 258000 });
    expect(r.targetPrice).toBe(Math.round(230721 / 0.88));
  });

  it("3-d 목표가는 착지원가 계산의 권장가(suggestedPriceKrw)와 같은 식이다", () => {
    const cost = computePriceBreakdown(
      { originalAmount: 218721, originalCurrency: "KRW", shippingKrw: 12000, feePercent: 10, marginPercent: 12 },
      RATES,
    );
    const r = computePriceRecommendation({ ...base, totalCostKrw: cost.landedCostKrw, domesticLowestPriceKrw: 258000 });
    expect(r.targetPrice).toBe(cost.suggestedPriceKrw);
  });
});

describe("MI-CODE-01 화면 — 원가 미확정이면 권장가를 «확정» 값으로 내세우지 않는다", () => {
  const PIPE = path.join(__dirname, "..", "..", "..", "..", "pipeline");
  const MPC = strip(readFileSync(path.join(PIPE, "commerce", "MarketPriceComparison.tsx"), "utf8"));
  const WS = strip(readFileSync(path.join(PIPE, "CommerceWorkspace.tsx"), "utf8"));

  it("4-a 품절 사유를 말한다", () => {
    expect(MPC).toContain('costUnresolvedReason === "SOURCE_SOLD_OUT"');
    expect(MPC).toContain("COST_SOURCE_SOLD_OUT_NOTE");
  });

  it("4-b 원가 미확정이면 권장가·적용 버튼이 없다(요약·가격 분석·판매가격 확정 세 자리)", () => {
    expect(MPC).toContain("arrivalCostBlocked || costUnresolved ? null : recommendedPriceKrwInput");
    /** 🔴 권장가 owner 는 하나(`resolveListingPrice` 한 번) — 그 자리에서 비워야 세 자리(요약·가격 분석·판매가격 확정)가 같이 비워진다. */
    expect(WS).toContain("const costUnresolvedForRecommendation = marketComparison?.costUnresolvedReason != null;");
    /** 🔵 MI-CODE-02 — 같은 owner 안에서 «먼저» 비운다(그 뒤에 서버 원가/스냅샷 입력을 고른다). */
    expect(WS.replace(/\s+/g, " ")).toContain("if (costUnresolvedForRecommendation) return null;");
  });
});
