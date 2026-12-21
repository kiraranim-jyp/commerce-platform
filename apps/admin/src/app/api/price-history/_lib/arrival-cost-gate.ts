import { DELIVERY_TERMS_LABEL, IMPORT_MODE_LABEL } from "@commerce/pricing";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 WEEK-CLOSE — 도착원가 항목별 분류 (CPO 2026-12-21 · 2차 지시로 수정)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 1차 구현은 「부담 주체를 모른다」를 곧 「미확정」으로 읽어 해외 수입 상품 «전부» 를
 * 조건부 판매로 낮췄다 — 기존 CEO 정책(MI-COST-POLICY-1 · GOLF-01-TAX 2026-09-15:
 * 관세·부가세는 모든 카테고리에서 판매자 원가가 아니라 «예상 구매자 부담»)과 충돌한다.
 * 그래서 항목마다 «존재 · 부담 주체 · 계산 포함 · 판정 영향» 을 따로 가른다.
 *
 * | 항목            | 기본(현재 데이터)                           | 판정을 막는 경우(BLOCKING)                  |
 * |-----------------|---------------------------------------------|---------------------------------------------|
 * | 관세·수입부가세  | 구매자 부담 — 정책상 원가 제외(구매대행 기준) | 수입 형태 = 사업자 정식수입(셀러 부담) 이고   |
 * |                 | 수입 형태 미확인은 «미반영» 으로 알린다       | 금액이 없을 때                              |
 * |                 | DDP = 판매처 선납 → 추가 부담 없음            |                                             |
 * | 결제·환전 수수료 | 존재(외화 결제) · 셀러 부담 · 금액 근거 없음   | 막지 않는다 — 🔴 필수 원가로 볼지는 CPO 결정  |
 * |                 | → 현재 계산에 없다는 사실을 «미반영» 으로 알림 |                                             |
 * | 구매대행 수수료  | 이용 여부 미확인 → «미반영» 으로 알림          | 막지 않는다(이용 여부 미확인만으로 차단 금지)  |
 *
 * 🔴 금액을 추정하거나 0 으로 채우지 않는다 · 원가 계산식 · 대표 판정 입력 ·
 *    Commerce 등록 payload 는 바꾸지 않는다(표시·판단 단계 전용).
 * 🔴 국내에서 사오는 상품(수입 없음)은 네 항목 모두 «해당 없음» 이다.
 */

export type ArrivalCostId = "customsDuty" | "importVat" | "paymentFxFee" | "agencyFee";

export type ArrivalCostBurden = "SELLER" | "BUYER" | "OVERSEAS_SELLER" | "UNKNOWN" | "NONE";

export interface ArrivalCostItem {
  id: ArrivalCostId;
  label: string;
  /** 이 비용이 이 거래에 존재하는가. */
  exists: "YES" | "NO" | "UNKNOWN";
  burden: ArrivalCostBurden;
  /** 현재 원가 계산(착지원가)에 들어가 있는가 — 지금은 네 항목 모두 false 다. */
  included: boolean;
  /** 이 항목 때문에 «확정» 판매 추천·마진·권장가를 막는가. */
  blocking: boolean;
  /** 셀러에게 보이는 한 줄. */
  reason: string;
}

/** 1차 구현의 반환 모양 — 화면·응답 계약이 이 이름을 쓴다. */
export type UnresolvedArrivalCost = Pick<ArrivalCostItem, "id" | "label" | "reason">;

/** `resolveBuyerImportCharge` 결과 중 이 모듈이 읽는 칸만 — 모양을 복제하지 않는다. */
export interface BuyerImportChargeLike {
  axes: ReadonlyArray<{ id: string; known: boolean; value?: string | null }>;
  duty: { amountKrw: number | null };
  vat: { amountKrw: number | null };
}

function axisValue(charge: BuyerImportChargeLike | null, id: string): string | null {
  const a = charge?.axes.find((x) => x.id === id);
  return a && a.known ? (a.value ?? null) : null;
}

export function assessArrivalCosts(input: {
  /** 원가를 계산하지 못했으면 대상이 아니다(그때는 이미 「수익성 미확정」이다). */
  hasCost: boolean;
  /** 국내에서 사오는 상품 — 수입이 없다. */
  domesticSourced: boolean;
  buyerImportCharge: BuyerImportChargeLike | null;
}): ArrivalCostItem[] {
  if (!input.hasCost || input.domesticSourced) return [];
  const charge = input.buyerImportCharge;
  const mode = axisValue(charge, "IMPORT_MODE");
  const terms = axisValue(charge, "DELIVERY_TERMS");
  const ddp = terms === DELIVERY_TERMS_LABEL.DDP;
  const commercial = mode === IMPORT_MODE_LABEL.COMMERCIAL_IMPORT;

  const tax = (id: "customsDuty" | "importVat", label: string, amount: number | null): ArrivalCostItem => {
    if (ddp)
      return { id, label, exists: "NO", burden: "OVERSEAS_SELLER", included: false, blocking: false, reason: "DDP — 해외 판매처가 선납해 추가 부담이 없습니다" };
    if (commercial)
      return amount == null
        ? { id, label, exists: "YES", burden: "SELLER", included: false, blocking: true, reason: "사업자 정식수입(셀러 부담)인데 금액 근거(품목 세율·과세표준)가 없습니다" }
        : { id, label, exists: "YES", burden: "SELLER", included: false, blocking: true, reason: "사업자 정식수입(셀러 부담) 세금이 착지원가에 들어가 있지 않습니다" };
    return {
      id,
      label,
      exists: "UNKNOWN",
      burden: "BUYER",
      included: false,
      blocking: false,
      reason:
        mode === IMPORT_MODE_LABEL.PERSONAL_CLEARANCE
          ? "구매대행(개인통관) — 기존 정책상 구매자 부담이라 원가에 넣지 않습니다"
          : "기존 정책상 구매자 부담으로 원가에 넣지 않습니다 — 수입 형태 미확인(사업자 정식수입이면 셀러 부담)",
    };
  };

  return [
    tax("customsDuty", "관세", charge?.duty.amountKrw ?? null),
    tax("importVat", "수입부가세", charge?.vat.amountKrw ?? null),
    { id: "paymentFxFee", label: "결제·환전 수수료", exists: "YES", burden: "SELLER", included: false, blocking: false, reason: "외화 결제 수수료 — 금액 근거가 없어 원가에 반영하지 않았습니다" },
    { id: "agencyFee", label: "구매대행 수수료", exists: "UNKNOWN", burden: "UNKNOWN", included: false, blocking: false, reason: "구매대행 이용 여부 미확인 — 원가에 반영하지 않았습니다" },
  ];
}

/** 판정을 막는 항목 — 셀러 부담이 «확인» 됐는데 원가에 없는 비용. */
export function listUnresolvedArrivalCosts(input: Parameters<typeof assessArrivalCosts>[0]): UnresolvedArrivalCost[] {
  return assessArrivalCosts(input)
    .filter((i) => i.blocking)
    .map(({ id, label, reason }) => ({ id, label, reason }));
}

/** 막지는 않지만 «원가에 반영되지 않았다» 고 알려야 하는 항목(구매자 부담 제외분 포함). */
export function listUnreflectedArrivalCosts(input: Parameters<typeof assessArrivalCosts>[0]): UnresolvedArrivalCost[] {
  return assessArrivalCosts(input)
    .filter((i) => !i.blocking && !i.included && i.exists !== "NO")
    .map(({ id, label, reason }) => ({ id, label, reason }));
}

/** 판정 사유 한 줄 — 막는 항목을 «구체적으로» 적는다. */
export function arrivalCostGateReason(items: readonly UnresolvedArrivalCost[]): string {
  return `셀러 부담 도착원가 미확정: ${items.map((i) => i.label).join(" · ")} — 확정 마진·권장가를 계산하지 않습니다`;
}

/** 마진 수치를 «확정» 처럼 말하는 사유 줄 — 게이트가 서면 내린다. */
export const MARGIN_REASON_RE = /마진/;
