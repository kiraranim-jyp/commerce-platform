/**
 * 🔴🔴 TRUST-01F(CPO 승인 2026-12-15) — **가격 확정 기록과 등록 가격 게이트의 단일 owner.**
 *
 * 세 가지를 분리한다:
 *   ① 가격 계산 — 시스템이 A(권장 판매가격)를 계산했는가      → `computeServerPricing`
 *   ② 가격 확정 — 셀러가 어떤 가격을 확정했는가              → `price_confirmations`(086) · `confirm_price` RPC
 *   ③ 가격 등록 — 서버가 어떤 근거로 외부 전송을 허용했는가   → `evaluateRegistrationPrice` / `checkRegistrationPriceGate`
 *
 * 🔴 원가 판정은 `resolveOriginCostStatus`(price-observations.ts) 하나만 쓴다(MI · 대시보드와 같은 owner).
 * 🔴 클라이언트가 보낸 원가 판정값·권장가·출처는 읽지 않는다. 서버가 DB 스냅샷 + 서버 환율 + 셀러 프로필로 다시 계산한다.
 * 🔴 확정 기록은 **존재만으로 등록 허가증이 아니다** — 범위 · 기본가 · 옵션 구성(id) · 옵션별 가격이 실제 전송값과
 *    정확히 같아야 하고, 기록이 ACTIVE 여야 한다.
 */
import { computeVariantFinalPriceKrw, resolveListingPrice, DEFAULT_PRICE_ROUNDING_UNIT } from "@commerce/pricing";
import type { CanonicalProduct } from "@commerce/shared";
import type { OriginCostUnresolvedReason, OriginCostVerificationStatus } from "@/app/api/price-history/_lib/origin-cost-reason";

export type ConfirmationChannel = "smartstore" | "coupang" | "lotteon";
export type ConfirmationScope = "PRODUCT" | "CHANNEL";

/** 옵션 하나의 확정 가격. 🔴 옵션은 «순서» 가 아니라 `variantId` 로 식별한다. */
export interface ConfirmedOptionPrice {
  variantId: string;
  optionValues: Record<string, string>;
  finalKrw: number;
}

export interface ServerCostStatus {
  status: OriginCostVerificationStatus;
  reason: OriginCostUnresolvedReason | null;
  evidenceObservationIds: string[];
}

export interface ActiveConfirmation {
  id: string;
  scope: ConfirmationScope;
  channel: ConfirmationChannel | null;
  confirmedPrice: number;
  optionPrices: ConfirmedOptionPrice[];
  /** 확정 시각(화면 표시용) — 판정에는 쓰지 않는다. */
  confirmedAt?: string | null;
}

/* ════════ ① 가격 계산(순수) ════════ */

/** 옵션 구성 비교용 정규형 — 키 순서와 무관하게 같은 값이면 같다.
 *  🔴 STEP 5 — 정규화는 trim + 유니코드 NFC 까지만 한다(대소문자·부분일치·유사도 없음).
 *  서로 다른 원문이 같은 정규형이 되면 그것은 «충돌» 이고 매칭 단계가 막는다. */
export function normalizeOptionValues(values: Record<string, string>): Record<string, string> {
  const norm = (s: unknown) => String(s ?? "").normalize("NFC").trim();
  return Object.fromEntries(
    Object.entries(values ?? {})
      .map(([k, v]) => [norm(k), norm(v)] as const)
      .filter(([k, v]) => k && v)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/**
 * 서버 A(권장가)와 «확정하려는 기본가» 에서 파생되는 옵션별 최종가.
 * 🔴 A 는 셀러 override 를 «무시» 하고 계산한다(override 가 있으면 그것이 A 로 보이는 위장을 막지 못한다).
 * 🔴 옵션가는 채널 builder 가 쓰는 바로 그 함수(`computeVariantFinalPriceKrw`)로 만든다.
 *    환율을 몰라 계산하지 못하면(null) 그 옵션은 확정할 수 없다 ⟹ `unresolvedOptionIds` 로 돌려준다.
 */
export function computeServerPricing(
  product: CanonicalProduct,
  basePriceKrw: number,
  rates: Record<string, number> | undefined,
  roundingUnit: number | undefined,
): { recommendedKrw: number | null; optionPrices: ConfirmedOptionPrice[]; unresolvedOptionIds: string[] } {
  const recommended = resolveListingPrice(
    {
      priceOverrideKrw: null,
      originalAmount: product.price.value.amount,
      originalCurrency: product.price.value.currency,
      priceBreakdown: product.priceBreakdown,
      priceValidity: product.priceValidity,
    },
    rates,
    roundingUnit ?? DEFAULT_PRICE_ROUNDING_UNIT,
  );
  const optionPrices: ConfirmedOptionPrice[] = [];
  const unresolvedOptionIds: string[] = [];
  for (const variant of product.variants ?? []) {
    const finalKrw = variant.price
      ? computeVariantFinalPriceKrw(
          { amount: product.price.value.amount, currency: product.price.value.currency, finalKrw: basePriceKrw },
          { amount: variant.price.amount, currency: variant.price.currency, mode: variant.priceMode },
          rates,
        ).finalKrw
      : basePriceKrw;
    if (finalKrw == null) unresolvedOptionIds.push(variant.id);
    else optionPrices.push({ variantId: variant.id, optionValues: normalizeOptionValues(variant.optionValues), finalKrw });
  }
  return { recommendedKrw: recommended.priceKrw ?? null, optionPrices, unresolvedOptionIds };
}

/* ════════ ③ 등록 가격 판정(순수) ════════ */

export type RegistrationPriceVerdict =
  | { ok: true; basis: "COST_VERIFIED" | "SELLER_CONFIRMED" }
  | { ok: false; code: RegistrationPriceBlock; message: string };

export type RegistrationPriceBlock =
  | "SNAPSHOT_REQUIRED"
  | "SNAPSHOT_NOT_FOUND"
  | "COST_LOOKUP_FAILED"
  | "CONFIRMATION_LOOKUP_FAILED"
  | "CONFIRMATION_REQUIRED"
  | "CONFIRMATION_SCOPE_MISMATCH"
  | "CONFIRMED_PRICE_MISMATCH"
  | "OPTION_SET_MISMATCH"
  | "OPTION_PRICE_MISMATCH"
  | "OUTGOING_PRICE_UNREADABLE";

export const REGISTRATION_PRICE_MESSAGES: Record<RegistrationPriceBlock, string> = {
  SNAPSHOT_REQUIRED: "상품을 먼저 저장해야 등록할 수 있습니다.",
  SNAPSHOT_NOT_FOUND: "저장된 상품을 찾지 못했습니다. 상품을 다시 열어 주세요.",
  COST_LOOKUP_FAILED: "원가 확인 기록을 불러오지 못해 등록을 진행하지 않았습니다. 잠시 후 다시 시도해 주세요.",
  CONFIRMATION_LOOKUP_FAILED: "가격 확정 기록을 불러오지 못해 등록을 진행하지 않았습니다. 잠시 후 다시 시도해 주세요.",
  CONFIRMATION_REQUIRED: "원가가 확인되지 않은 상품은 판매가격을 직접 확정한 뒤 등록할 수 있습니다.",
  CONFIRMATION_SCOPE_MISMATCH: "이 채널에 보낼 가격을 직접 확정한 기록이 없습니다. 채널 판매가격을 확정해 주세요.",
  CONFIRMED_PRICE_MISMATCH: "확정한 판매가격과 등록하려는 가격이 다릅니다. 판매가격을 다시 확정해 주세요.",
  OPTION_SET_MISMATCH: "확정한 뒤 옵션 구성이 바뀌었습니다. 판매가격을 다시 확정해 주세요.",
  OPTION_PRICE_MISMATCH: "확정한 옵션별 가격과 등록하려는 옵션 가격이 다릅니다. 판매가격을 다시 확정해 주세요.",
  OUTGOING_PRICE_UNREADABLE: "등록하려는 가격을 옵션별로 확인하지 못해 등록을 진행하지 않았습니다. 상품을 다시 열어 주세요.",
};

const block = (code: RegistrationPriceBlock): RegistrationPriceVerdict => ({
  ok: false,
  code,
  message: REGISTRATION_PRICE_MESSAGES[code],
});

/**
 * 실제 전송값 기준 판정.
 * - 원가 VERIFIED ⟹ 기존 동작(확정 불필요).
 * - 원가 UNRESOLVED ⟹ 그 «범위» 의 ACTIVE 확정이 있어야 하고, 기본가·옵션 id 집합·옵션별 가격이 정확히 같아야 한다.
 * 🔴 조회 실패는 호출부가 `CONFIRMATION_LOOKUP_FAILED`/`COST_LOOKUP_FAILED` 로 먼저 막는다(fail-closed).
 */
export function evaluateRegistrationPrice(input: {
  cost: ServerCostStatus;
  requiredScope: ConfirmationScope;
  channel: ConfirmationChannel;
  confirmation: ActiveConfirmation | null;
  /**
   * payload 에 실린 «기본가». 스마트스토어 `salePrice` · 옵션 없는 쿠팡/롯데ON 의 단일 item 가격.
   * 🔴 옵션 상품의 쿠팡·롯데ON payload 에는 기본가 칸이 없다 — 그때는 `basePriceInPayload: false` 로
   *    넘기고 옵션별 절대가만 검증한다(옵션이 하나도 없으면 검증할 가격이 없으므로 막는다).
   */
  outgoingBasePriceKrw: number | null;
  basePriceInPayload?: boolean;
  /** 실제 전송되는 옵션(단품이면 빈 배열). variantId 는 payload→variant 대응을 아는 채널만 준다(쿠팡). */
  outgoingOptions: OutgoingOptionPrice[];
}): RegistrationPriceVerdict {
  if (input.cost.status === "VERIFIED") return { ok: true, basis: "COST_VERIFIED" };
  if (input.cost.reason === "LOOKUP_FAILED") return block("COST_LOOKUP_FAILED");
  const c = input.confirmation;
  if (!c) return block("CONFIRMATION_REQUIRED");
  if (c.scope !== input.requiredScope || (c.scope === "CHANNEL" && c.channel !== input.channel)) {
    return block("CONFIRMATION_SCOPE_MISMATCH");
  }
  const outgoing = input.outgoingOptions;
  if (input.basePriceInPayload === false) {
    if (outgoing.length === 0) return block("CONFIRMED_PRICE_MISMATCH");
  } else if (input.outgoingBasePriceKrw == null || input.outgoingBasePriceKrw !== c.confirmedPrice) {
    return block("CONFIRMED_PRICE_MISMATCH");
  }
  const matched = matchOutgoingOptions(outgoing, c.optionPrices);
  if (!matched.ok) return block("OPTION_SET_MISMATCH");
  for (const { outgoing: o, confirmed: k } of matched.pairs) {
    if (o.priceKrw == null || o.priceKrw !== k.finalKrw) return block("OPTION_PRICE_MISMATCH");
  }
  return { ok: true, basis: "SELLER_CONFIRMED" };
}

export interface OutgoingOptionPrice {
  variantId?: string | null;
  optionValues: Record<string, string>;
  priceKrw: number | null;
}

const tupleKey = (values: Record<string, string>) => JSON.stringify(normalizeOptionValues(values));

/**
 * 🔴 STEP 5 — 실제 전송 옵션 ↔ 확정 기록 옵션의 «일대일» 대응.
 *  - 옵션 tuple(정규화) 이 «정확히» 같은 확정 옵션이 하나일 때만 대응한다. 0개·2개 이상(정규화 충돌)은 막는다.
 *  - payload 가 variantId 를 알면(쿠팡) id 도 같아야 한다 — 「id 우선」이 tuple 검증을 «우회» 하지 않는다.
 *  - 같은 확정 옵션에 두 전송 옵션이 대응하면 막는다(중복으로 개수 맞추기).
 *  - 빈 tuple(옵션 값이 하나도 없는 옵션 행)은 식별할 수 없으므로 막는다.
 *  - 🟢 확정 기록에만 있고 payload 에서 빠진 옵션(재고 미확인으로 제외 등)은 허용한다 — 팔지 않는 옵션이다.
 *  - 유사 문자열·부분 일치로 «추정» 하지 않는다.
 */
export function matchOutgoingOptions(
  outgoing: OutgoingOptionPrice[],
  confirmed: ConfirmedOptionPrice[],
): { ok: true; pairs: { outgoing: OutgoingOptionPrice; confirmed: ConfirmedOptionPrice }[] } | { ok: false } {
  const used = new Set<ConfirmedOptionPrice>();
  const pairs: { outgoing: OutgoingOptionPrice; confirmed: ConfirmedOptionPrice }[] = [];
  for (const o of outgoing) {
    const key = tupleKey(o.optionValues);
    if (key === "{}") return { ok: false };
    const hits = confirmed.filter((k) => tupleKey(k.optionValues) === key && (o.variantId ? k.variantId === o.variantId : true));
    if (hits.length !== 1) return { ok: false };
    // 정규화 충돌 — id 로 하나만 골랐더라도 같은 tuple 의 확정 옵션이 둘 이상이면 신뢰하지 않는다.
    if (confirmed.filter((k) => tupleKey(k.optionValues) === key).length !== 1) return { ok: false };
    if (used.has(hits[0])) return { ok: false };
    used.add(hits[0]);
    pairs.push({ outgoing: o, confirmed: hits[0] });
  }
  return { ok: true, pairs };
}

/** 채널 등록가가 어느 범위에서 오는가 — 채널 가격이 있으면 CHANNEL, 없으면 PRODUCT. 롯데ON 은 채널 가격을 쓰지 않는다. */
export function requiredConfirmationScope(product: CanonicalProduct, channel: ConfirmationChannel): ConfirmationScope {
  if (channel === "lotteon") return "PRODUCT";
  return product.channelPriceOverrides?.[channel]?.value != null ? "CHANNEL" : "PRODUCT";
}
