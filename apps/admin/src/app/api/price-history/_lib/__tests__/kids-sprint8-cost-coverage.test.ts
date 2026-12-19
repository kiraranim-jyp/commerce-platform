import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_BREAKDOWN_INPUT, FIXED_RATES_TO_KRW, computePriceBreakdown, resolveBuyerImportCharge, resolveOverseasShipping, type ImportMode } from "@commerce/pricing";
import { COST_LINE_IDS, evaluateOverseasSourcing, sizeCompatibility, type CostLineStatus } from "../overseas-sourcing-cost";
import { buildSourcingCostQuote } from "../sourcing-cost-quote";
import { PRODUCT_TO_ORIGIN, originInput, recordedCandidates } from "./kids-recorded-sourcing-data";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS MI SPRINT 8 — 비용 근거 커버리지(저장된 수집 기록 기준 · 측정 전용)
 * ════════════════════════════════════════════════════════════════════════════════
 * 표본: 원본 5개(S1·S2·S3·S5·S6) + 그 상품의 기록된 후보 전부(영구 제외 브랜드 제외 · 같은 키 중복 제거).
 * 견적: 운영과 같은 `buildSourcingCostQuote` · 배송비는 운영 사다리(`resolveOverseasShipping`) 그대로
 *       (기록에 셀러 입력 배송비가 없다 ⟹ LEGACY_FALLBACK) · 카테고리 KIDS_FASHION.
 * 🔴 환율은 고정표(`FIXED_RATES_TO_KRW`) — 금액 크기는 의미가 없고 «있다/없다·상태» 만 잰다.
 * 🔴 기록 시점 가격이다 — 현재 가격이 아니다.
 */

const ship = resolveOverseasShipping({ overseasInbound: true, legacyFallbackKrw: DEFAULT_PRICE_BREAKDOWN_INPUT.shippingKrw });
const quote = (amount: number, currency: string) =>
  buildSourcingCostQuote({
    amount,
    currency,
    breakdownInput: DEFAULT_PRICE_BREAKDOWN_INPUT,
    shippingKrw: ship.amountKrw!,
    shippingBasis: ship.basis as never,
    shippingLabel: ship.label,
    categoryProfileId: "KIDS_FASHION",
    rates: FIXED_RATES_TO_KRW,
  });

type Tally = Record<string, number>;
const bump = (t: Tally, k: string) => (t[k] = (t[k] ?? 0) + 1);

function measure() {
  const candidates = Object.keys(PRODUCT_TO_ORIGIN).flatMap((pid) => recordedCandidates(pid).map((c) => ({ ...c, pid })));
  const origins = Object.values(PRODUCT_TO_ORIGIN).map((sid) => ({ sid, ...originInput(sid) }));

  const priceStatus: Tally = {};
  const currency: Tally = {};
  const market: Tally = {};
  const verdict: Tally = {};
  const size: Tally = {};
  const lineStatus: Record<string, Tally> = Object.fromEntries(COST_LINE_IDS.map((id) => [id, {}]));
  let quotable = 0;
  let productAndShipping = 0;
  let allSix = 0;
  for (const c of candidates) {
    bump(priceStatus, c.priceStatus ?? "(없음)");
    bump(currency, c.amount == null ? "(가격 없음)" : (c.currency ?? "(통화 없음)"));
    bump(market, c.market);
    bump(verdict, c.verdict ?? "(없음)");
    const o = origins.find((x) => PRODUCT_TO_ORIGIN[c.pid] === x.sid)!;
    bump(size, c.sizes ? `수집됨 · ${sizeCompatibility(o.sizes ?? null, c.sizes)}` : "미수집");
    if (c.amount == null || !c.currency) continue;
    const q = quote(c.amount, c.currency);
    if (q.isRateEstimate) continue;
    quotable += 1;
    for (const id of COST_LINE_IDS) bump(lineStatus[id]!, q.lines[id].status as CostLineStatus);
    if (q.lines.product.amountKrw != null && q.lines.shipping.amountKrw != null) productAndShipping += 1;
    if (COST_LINE_IDS.every((id) => q.lines[id].amountKrw != null && q.lines[id].status !== "UNKNOWN")) allSix += 1;
  }

  const classification: Tally = {};
  let landedComputable = 0;
  let cheaperProductPrice = 0;
  for (const [pid, sid] of Object.entries(PRODUCT_TO_ORIGIN)) {
    const r = evaluateOverseasSourcing({ origin: originInput(sid), candidates: recordedCandidates(pid), quote, observedAt: "2026-12-17T00:00:00.000Z" });
    classification["공식"] = (classification["공식"] ?? 0) + r.options.length;
    classification["참고"] = (classification["참고"] ?? 0) + r.referenceOptions.length;
    const ref = new Set(r.referenceOptions.map((o) => o.url));
    for (const x of r.excluded) if (!ref.has(x.url)) bump(classification, `제외:${x.reason}`);
    landedComputable += [...r.options, ...r.referenceOptions].filter((o) => o.estimatedLandedCostKrw != null).length;
    if (r.origin) cheaperProductPrice += r.options.filter((o) => o.productKrw < r.origin!.productKrw).length;
  }

  const originRows = origins.map((o) => ({
    sid: o.sid,
    currency: o.currency,
    soldOut: o.soldOut,
    sizes: o.sizes ? "수집됨" : "미수집",
  }));

  return {
    sample: { origins: origins.length, candidates: candidates.length, quotable },
    candidate: { priceStatus, currency, market, verdict, size },
    costLineStatus: lineStatus,
    productAndShipping,
    allSixKnown: allSix,
    landedComputable,
    classification,
    officialCheaperThanOriginByProductPrice: cheaperProductPrice,
    originRows,
  };
}

/**
 * 🔵 반사실(운영 아님) — 수입 형태(`importMode`)가 정해졌다면 관세·부가세가 어떻게 되는가.
 *    🔴 운영 MI 는 이 값을 넘기지 않는다(생산자 0) — 그래서 현재는 전부 「확인 필요」다.
 */
function importModeCounterfactual() {
  const candidates = Object.keys(PRODUCT_TO_ORIGIN).flatMap((pid) => recordedCandidates(pid));
  const out: Record<string, Tally> = {};
  for (const mode of ["PERSONAL_CLEARANCE", "COMMERCIAL_IMPORT"] as ImportMode[]) {
    const t: Tally = {};
    for (const c of candidates) {
      if (c.amount == null || !c.currency) continue;
      const q = computePriceBreakdown({ originalAmount: c.amount, originalCurrency: c.currency, ...DEFAULT_PRICE_BREAKDOWN_INPUT, shippingKrw: ship.amountKrw! }, FIXED_RATES_TO_KRW);
      if (q.isRateEstimate) continue;
      const tax = resolveBuyerImportCharge({ categoryProfileId: "KIDS_FASHION", destinationCountry: "KR", customsValueKrw: q.landedCostKrw, goodsValueKrw: q.costKrw, liveRates: FIXED_RATES_TO_KRW, importMode: mode });
      bump(t, `관세 ${tax.duty.applicability}${tax.duty.amountKrw == null ? "(금액 없음)" : ""} / 부가세 ${tax.vat.applicability}${tax.vat.amountKrw == null ? "(금액 없음)" : ""}`);
    }
    out[mode] = t;
  }
  return out;
}

describe("C8 — 비용 근거 커버리지(기록 기준)", () => {
  it("C8-4 반사실: 수입 형태별 관세·부가세 판정 분포(운영 아님)", () => {
    expect(importModeCounterfactual()).toMatchSnapshot();
  });

  const m = measure();

  it("C8-1 측정 결과 스냅샷(기록 데이터 · 고정 환율)", () => {
    expect(m).toMatchSnapshot();
  });

  it("C8-2 KIDS 현행: 관세·결제수수료·구매대행 수수료는 근거 없음 · 6항목 모두 확보 0 · 도착원가 산출 0", () => {
    expect(m.costLineStatus.customsDuty).toEqual({ UNKNOWN: m.sample.quotable });
    expect(m.costLineStatus.paymentFxFee).toEqual({ UNKNOWN: m.sample.quotable });
    expect(m.costLineStatus.agencyFee).toEqual({ UNKNOWN: m.sample.quotable });
    expect(m.allSixKnown).toBe(0);
    expect(m.landedComputable).toBe(0);
  });

  it("C8-3 배송비는 판매처별 실측이 아니라 사다리 기본값(추정)이다 — 실제 확인 0", () => {
    expect(ship.basis).toBe("LEGACY_FALLBACK");
    expect(m.costLineStatus.shipping).toEqual({ ESTIMATED: m.sample.quotable });
  });
});
