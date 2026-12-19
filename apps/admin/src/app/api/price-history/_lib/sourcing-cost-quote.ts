import { computePriceBreakdown, resolveBuyerImportCharge, type PriceBreakdownInput } from "@commerce/pricing";
import type { CostLine, CostQuote } from "./overseas-sourcing-cost";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵 KIDS MI SPRINT 8 — 소싱 비용 견적(6항목)의 «단일» 조립 함수
 * ════════════════════════════════════════════════════════════════════════════════
 * 운영 MI(`market-intelligence.ts`)가 쓰던 인라인 클로저를 **같은 동작 그대로** 꺼냈다 —
 * 측정·테스트가 그 식을 복제하지 않게 하려는 것이다(§5-B: 복제식 금지).
 *
 * 항목별 출처(코드 경로):
 *   product      판매처 표시가 × 환율(`computePriceBreakdown`.costKrw)
 *   shipping     배송비 사다리(`resolveOverseasShipping`) — 판매처별 실측이 아니다(모든 판매처 동일 금액)
 *   customsDuty  `resolveBuyerImportCharge().duty` — 품목 세율이 없으면 null
 *   importVat    `resolveBuyerImportCharge().vat`  — 과세표준(관세 포함)을 못 만들면 null
 *   paymentFxFee 수집 경로 없음 — 🔴 `landed-cost.ts` 의 paymentFee 는 «판매 채널» 결제수수료라 다른 축이다
 *   agencyFee    수집 경로 없음 — 구매 방식(직구·구매대행)이 확정되지 않는다
 * 🔴 금액이 없으면 null + UNKNOWN 이다(0 으로 만들지 않는다).
 */

export type ShippingBasisInput = "SELLER_OVERRIDE" | "CATEGORY_DEFAULT" | "LEGACY_FALLBACK" | "NOT_APPLICABLE" | "UNKNOWN";

export function buildSourcingCostQuote(input: {
  amount: number;
  currency: string;
  /** 판매 폼의 가정값(수수료·마진) — 원본 원가와 같은 입력. 배송비는 아래 shippingKrw 가 덮는다. */
  breakdownInput: Pick<PriceBreakdownInput, "feePercent" | "marginPercent">;
  shippingKrw: number;
  shippingBasis: ShippingBasisInput;
  shippingLabel: string;
  categoryProfileId: string | null;
  rates: Record<string, number>;
}): CostQuote {
  const q = computePriceBreakdown(
    { originalAmount: input.amount, originalCurrency: input.currency, ...input.breakdownInput, shippingKrw: input.shippingKrw },
    input.rates,
  );
  /** 🔴 관세·부가세는 원본과 «같은» owner(resolveBuyerImportCharge)로 추정한다 — 계산 불가면 null. */
  const tax = resolveBuyerImportCharge({
    categoryProfileId: input.categoryProfileId,
    destinationCountry: "KR",
    customsValueKrw: q.landedCostKrw,
    goodsValueKrw: q.costKrw,
    liveRates: input.rates,
  });
  /** 관세·부가세는 owner 가 낸 «두 줄» 을 따로 싣는다(합치지 않는다). 금액 없으면 UNKNOWN. */
  const taxLine = (l: { amountKrw: number | null; basis: string; label: string }): CostLine =>
    l.amountKrw == null
      ? { amountKrw: null, status: "UNKNOWN", basis: `${l.label} 계산 불가(${tax.categoryLabel}) — ${l.basis}` }
      : {
          amountKrw: l.amountKrw,
          status: "ESTIMATED",
          basis: `${l.label} 정책 추정(${tax.categoryLabel}${tax.needsReview ? " · 검토 필요" : ""}) — ${l.basis}`,
        };
  return {
    productKrw: q.costKrw,
    isRateEstimate: q.isRateEstimate,
    lines: {
      product: {
        amountKrw: q.costKrw,
        status: q.isRateEstimate ? "ESTIMATED" : "ACTUAL",
        basis: q.isRateEstimate ? "판매처 표시가 × 추정 환율" : "판매처 표시가 × 실시간 환율",
      },
      shipping: {
        amountKrw: input.shippingKrw,
        status: input.shippingBasis === "SELLER_OVERRIDE" ? "SELLER_PROVIDED" : "ESTIMATED",
        /**
         * 🔵 SPRINT 8 — 근거 문구를 배송비 사다리의 «실제 근거 이름» 으로 쓴다.
         *    전에는 기본값(LEGACY_FALLBACK ₩12,000)도 「셀러 기본 배송비」로 적혀 셀러가 입력한 값처럼 읽혔다.
         */
        basis: `${input.shippingLabel} — 판매처별 실제 배송비 아님(모든 판매처 동일 적용)`,
      },
      customsDuty: taxLine(tax.duty),
      importVat: taxLine(tax.vat),
      /** 🔴 수집 근거 없음 — 0 으로 보지 않는다. */
      paymentFxFee: { amountKrw: null, status: "UNKNOWN", basis: "결제·환전 수수료 근거 없음(카드·결제수단 미확정)" },
      agencyFee: { amountKrw: null, status: "UNKNOWN", basis: "구매 방식(직구·구매대행) 미확정" },
    },
  };
}
