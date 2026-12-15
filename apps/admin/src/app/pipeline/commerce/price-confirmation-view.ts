/**
 * 🔴🔴 TRUST-01F STEP 7 — 가격 확정 화면의 «순수» 판정(렌더와 분리해 계약으로 잠근다).
 *
 * 화면은 서버 GET(`/api/snapshots/[id]/price-confirmation`)이 준 상태만 읽는다. 여기서 원가·A·옵션가를
 * 다시 계산하지 않는다. 하는 일은 둘뿐이다:
 *   ① 지금 등록하려는 가격이 ACTIVE 확정 기록과 «같은가» 를 말한다(등록 게이트와 같은 비교 함수).
 *   ② 확정 API/등록 게이트의 실패 코드를 셀러가 할 일로 바꿔 말한다 — 실패를 성공으로 보이지 않게.
 */
import {
  compareFxBasis,
  matchOutgoingOptions,
  type ActiveConfirmation,
  type ConfirmedOptionPrice,
  type PriceSelectionMethod,
} from "@/lib/registration/price-confirmation";

export interface PriceConfirmationStatus {
  ok: true;
  snapshotId: string;
  scope: "PRODUCT" | "CHANNEL";
  channel: "smartstore" | "coupang" | null;
  originalPrice: { amount: number | null; currency: string | null; validity: string };
  costStatus: "VERIFIED" | "UNRESOLVED";
  costUnresolvedReason: string | null;
  serverRecommendedPrice: number | null;
  priceEqualsRecommended: boolean;
  optionPrices: ConfirmedOptionPrice[] | null;
  unresolvedOptionIds: string[] | null;
  pricingBasis: { rateSource: string; emergency?: boolean; rateDate: string | null; roundingUnit: number; rates?: Record<string, number> };
  /** 옵션 가격 계산에 환율이 개입하는 통화 — 비면 환율 재확정 대상 아님 */
  fxCurrencies?: string[];
  activeConfirmation: ActiveConfirmation | null;
}

export type ConfirmationState =
  /** 원가가 확인된 상품 — 등록에 별도 확정이 필요 없다(기존 동작). */
  | "NOT_REQUIRED"
  /** 원가 미확정 + 확정 기록 없음 */
  | "REQUIRED"
  /** 확정 기록이 지금 가격·옵션과 정확히 같다 */
  | "CONFIRMED"
  /** 확정 뒤 기본가가 바뀌었다 */
  | "PRICE_CHANGED"
  /** 확정 뒤 옵션 구성 또는 옵션별 가격이 바뀌었다(환율 변동 포함) */
  | "OPTIONS_CHANGED"
  /** 🔴 CPO ④ — 가격은 같아도 확정 당시 환율(또는 출처)과 지금 서버 환율이 다르다 ⟹ 자동 승인하지 않는다 */
  | "FX_CHANGED";

/** 🔴 등록 게이트와 «같은» 옵션 비교 함수(matchOutgoingOptions)를 쓴다 — 화면과 서버가 다른 기준을 갖지 않는다. */
export function resolveConfirmationState(status: PriceConfirmationStatus, currentPriceKrw: number | null): ConfirmationState {
  if (status.costStatus === "VERIFIED") return "NOT_REQUIRED";
  const active = status.activeConfirmation;
  if (!active) return "REQUIRED";
  if (currentPriceKrw == null || active.confirmedPrice !== currentPriceKrw) return "PRICE_CHANGED";
  const current = status.optionPrices ?? [];
  if (current.length !== active.optionPrices.length) return "OPTIONS_CHANGED";
  const matched = matchOutgoingOptions(
    current.map((o) => ({ variantId: o.variantId, optionValues: o.optionValues, priceKrw: o.finalKrw })),
    active.optionPrices,
  );
  if (!matched.ok) return "OPTIONS_CHANGED";
  if (matched.pairs.some((p) => p.outgoing.priceKrw !== p.confirmed.finalKrw)) return "OPTIONS_CHANGED";
  const fx = compareFxBasis(
    active.fx ?? null,
    {
      source: status.pricingBasis.rateSource,
      emergency: status.pricingBasis.emergency === true,
      rateDate: status.pricingBasis.rateDate,
      rates: status.pricingBasis.rates ?? {},
    },
    status.fxCurrencies ?? [],
  );
  if (fx !== "SAME") return "FX_CHANGED";
  return "CONFIRMED";
}

export const CONFIRMATION_STATE_COPY: Record<ConfirmationState, string> = {
  NOT_REQUIRED: "원가가 확인된 상품입니다. 별도 가격 확정 없이 등록할 수 있습니다.",
  REQUIRED: "원가가 확인되지 않은 상품입니다. 판매가격을 직접 확정해야 등록할 수 있습니다.",
  CONFIRMED: "확정한 판매가격과 지금 등록할 가격이 같습니다.",
  PRICE_CHANGED: "확정한 뒤 판매가격이 바뀌었습니다. 다시 확정해야 등록할 수 있습니다.",
  OPTIONS_CHANGED: "확정한 뒤 옵션 구성이나 옵션별 가격(환율 변동 포함)이 바뀌었습니다. 다시 확정해야 등록할 수 있습니다.",
  FX_CHANGED: "확정한 뒤 환율(또는 환율 출처)이 바뀌었습니다. 가격이 같아 보여도 다시 확정해야 등록할 수 있습니다.",
};

/**
 * 🔴 CPO ① — 가격 선택 방식(감사 이력). 「권장가 적용」은 원가가 확인돼 A 가 보이고, 확정하려는 금액이 그 A 와
 * 같을 때만 그 이름을 쓴다(서버·DB 가 같은 조건을 다시 검증한다). 그 외는 모두 직접 입력.
 * 🔴 「적용」 버튼(PriceEditor)은 입력란을 채울 뿐이고 확정이 아니다 — 확정은 이 화면의 POST 하나뿐이다.
 */
export function resolveSelectionMethod(status: Pick<PriceConfirmationStatus, "costStatus" | "serverRecommendedPrice">, priceKrw: number | null): PriceSelectionMethod {
  return status.costStatus === "VERIFIED" && status.serverRecommendedPrice != null && priceKrw === status.serverRecommendedPrice
    ? "RECOMMENDED_APPLIED"
    : "MANUAL_ENTERED";
}

export const SELECTION_METHOD_LABEL: Record<PriceSelectionMethod, string> = {
  MANUAL_ENTERED: "직접 입력",
  RECOMMENDED_APPLIED: "권장가 적용",
};

/** 실패 분류(§4-4) — 오류를 성공·확정 완료로 표시하지 않는다. */
export type ConfirmationFailureKind =
  | "COST_UNRESOLVED_ACK"
  | "PRICE_EQUALS_RECOMMENDED"
  | "SNAPSHOT_MISMATCH"
  | "CONFIRMATION_INVALID"
  | "OPTION_SET_MISMATCH"
  | "OPTION_PRICE_MISMATCH"
  | "EXCHANGE_RATE_UNAVAILABLE"
  | "EXCHANGE_RATE_CHANGED"
  | "SELLER_PROFILE_UNAVAILABLE"
  | "INVALID_INPUT"
  | "SERVER_ERROR";

const FAILURE_BY_CODE: Record<string, ConfirmationFailureKind> = {
  ACKNOWLEDGEMENT_REQUIRED: "COST_UNRESOLVED_ACK",
  PRICE_EQUALS_RECOMMENDED: "PRICE_EQUALS_RECOMMENDED",
  SNAPSHOT_NOT_FOUND: "SNAPSHOT_MISMATCH",
  SNAPSHOT_REQUIRED: "SNAPSHOT_MISMATCH",
  CONFIRMATION_REQUIRED: "CONFIRMATION_INVALID",
  CONFIRMATION_SCOPE_MISMATCH: "CONFIRMATION_INVALID",
  CONFIRMED_PRICE_MISMATCH: "CONFIRMATION_INVALID",
  OPTION_SET_MISMATCH: "OPTION_SET_MISMATCH",
  OUTGOING_PRICE_UNREADABLE: "OPTION_SET_MISMATCH",
  OPTION_PRICE_MISMATCH: "OPTION_PRICE_MISMATCH",
  FX_BASIS_CHANGED: "EXCHANGE_RATE_CHANGED",
  FX_BASIS_UNVERIFIABLE: "EXCHANGE_RATE_CHANGED",
  SELECTION_METHOD_INVALID: "INVALID_INPUT",
  SELECTION_METHOD_INCONSISTENT: "INVALID_INPUT",
  OPTION_PRICE_UNRESOLVED: "EXCHANGE_RATE_UNAVAILABLE",
  EXCHANGE_RATE_UNAVAILABLE: "EXCHANGE_RATE_UNAVAILABLE",
  SELLER_PROFILE_UNAVAILABLE: "SELLER_PROFILE_UNAVAILABLE",
  INVALID_REQUEST: "INVALID_INPUT",
  INVALID_SCOPE: "INVALID_INPUT",
};

export const CONFIRMATION_FAILURE_TITLE: Record<ConfirmationFailureKind, string> = {
  COST_UNRESOLVED_ACK: "원가 미확정 안내 확인 필요",
  PRICE_EQUALS_RECOMMENDED: "권장가와 같은 금액은 확정 불가",
  SNAPSHOT_MISMATCH: "저장된 상품과 일치하지 않음",
  CONFIRMATION_INVALID: "가격 확정 기록이 없거나 더 이상 유효하지 않음",
  OPTION_SET_MISMATCH: "옵션 구성 불일치",
  OPTION_PRICE_MISMATCH: "옵션 가격 불일치",
  EXCHANGE_RATE_UNAVAILABLE: "환율 조회 실패",
  EXCHANGE_RATE_CHANGED: "환율 근거 변경 — 다시 확정 필요",
  SELLER_PROFILE_UNAVAILABLE: "판매자 프로필 조회 실패",
  INVALID_INPUT: "입력값 확인 필요",
  SERVER_ERROR: "서버 오류 — 확정되지 않았습니다",
};

export function classifyConfirmationFailure(code: string | null | undefined): ConfirmationFailureKind {
  return (code && FAILURE_BY_CODE[code]) || "SERVER_ERROR";
}
