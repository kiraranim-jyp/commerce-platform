/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 WEEK-CLOSE — 필수 도착원가가 미확정이면 «확정» 판매 추천을 내지 않는다 (CPO 2026-12-21)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * | 비용 상태                              | 허용 결과                         |
 * | 필수 도착원가 모두 확인                | 권장가·마진·판매 추천 가능          |
 * | 필수 비용 하나 이상 UNKNOWN            | 조건부 판매 · 확정 마진·권장가 차단  |
 * | 셀러 부담이 아님이 «입증» 된 비용       | 제외 근거를 명시하고 계산 가능       |
 *
 * 🔴 「관세·부가세 별도」라는 «문구» 만으로 해결된 것으로 보지 않는다 — 실제 부담 주체
 *    (수입 형태 · 배송 조건)가 확인돼야 한다. 이 저장소는 그 두 값을 아직 저장하지 않는다
 *    (`resolveBuyerImportCharge` 의 IMPORT_MODE · DELIVERY_TERMS 축이 known:false).
 * 🔴 결제·환전 수수료와 구매대행 수수료는 «수집 경로 자체가 없다»(sourcing-cost-quote.ts)
 *    ⟹ 수입 상품은 지금 항상 미확정이다. 그 사실을 숨기지 않는다.
 * 🔴 국내에서 사오는 상품(수입 없음)은 이 네 항목이 «해당 없음» 이다 — 게이트가 서지 않는다.
 *
 * 🟢 이 모듈은 «표시·판단 단계» 에서만 쓴다 — 원가 계산식 · 대표 판정 입력 ·
 *    Commerce 등록 payload 는 바꾸지 않는다. 원가를 0 으로 채우지 않는다.
 */

export type ArrivalCostId = "customsDuty" | "importVat" | "paymentFxFee" | "agencyFee";

export interface UnresolvedArrivalCost {
  id: ArrivalCostId;
  label: string;
  reason: string;
}

/** `resolveBuyerImportCharge` 결과 중 이 게이트가 읽는 칸만 — 모양을 복제하지 않는다. */
export interface BuyerImportChargeLike {
  axes: ReadonlyArray<{ id: string; known: boolean }>;
  duty: { amountKrw: number | null };
  vat: { amountKrw: number | null };
}

const BURDEN_AXES = ["IMPORT_MODE", "DELIVERY_TERMS"] as const;

export function listUnresolvedArrivalCosts(input: {
  /** 원가를 계산하지 못했으면 게이트 대상이 아니다(그때는 이미 「수익성 미확정」이다). */
  hasCost: boolean;
  /** 국내에서 사오는 상품 — 수입이 없다. */
  domesticSourced: boolean;
  buyerImportCharge: BuyerImportChargeLike | null;
}): UnresolvedArrivalCost[] {
  if (!input.hasCost || input.domesticSourced) return [];
  const charge = input.buyerImportCharge;
  const burdenConfirmed = charge != null && BURDEN_AXES.every((id) => charge.axes.some((a) => a.id === id && a.known));
  const taxReason = (amount: number | null): string =>
    amount == null
      ? "금액을 계산할 근거(품목 세율·과세표준)가 없습니다"
      : "부담 주체(수입 형태·배송 조건)가 확인되지 않았습니다";
  const out: UnresolvedArrivalCost[] = [];
  if (charge == null || charge.duty.amountKrw == null || !burdenConfirmed)
    out.push({ id: "customsDuty", label: "관세", reason: taxReason(charge?.duty.amountKrw ?? null) });
  if (charge == null || charge.vat.amountKrw == null || !burdenConfirmed)
    out.push({ id: "importVat", label: "수입부가세", reason: taxReason(charge?.vat.amountKrw ?? null) });
  out.push({ id: "paymentFxFee", label: "결제·환전 수수료", reason: "결제수단·환전 조건 근거가 없습니다" });
  out.push({ id: "agencyFee", label: "구매대행 수수료", reason: "구매 방식(직구·구매대행)이 확정되지 않았습니다" });
  return out;
}

/** 판정 사유 한 줄 — 미확정 항목을 «구체적으로» 적는다. */
export function arrivalCostGateReason(items: readonly UnresolvedArrivalCost[]): string {
  return `필수 도착원가 미확정: ${items.map((i) => i.label).join(" · ")} — 확정 마진·권장가를 계산하지 않습니다`;
}

/** 마진 수치를 «확정» 처럼 말하는 사유 줄 — 게이트가 서면 내린다. */
export const MARGIN_REASON_RE = /마진/;
