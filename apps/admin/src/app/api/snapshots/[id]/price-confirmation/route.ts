import { NextResponse } from "next/server";
import { backfillCanonicalProduct } from "@commerce/shared";
import { requireUser } from "@/lib/auth/require-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { loadServerPricingContext } from "@/lib/registration/server-pricing-context";
import { getSnapshotRaw } from "../../_lib/snapshot";
import {
  computeServerPricing,
  pickFxRates,
  relevantFxCurrencies,
  validateSelectionMethod,
  type ConfirmationChannel,
  type ConfirmationScope,
} from "@/lib/registration/price-confirmation";
import { loadActiveConfirmation, loadServerCostStatus } from "@/lib/registration/price-confirmation-server";

/**
 * 🔴🔴 TRUST-01F(CPO 승인 2026-12-15) — 셀러의 «가격 확정» 을 서버가 기록한다(086 `confirm_price`).
 *
 * 클라이언트가 보낼 수 있는 값: price · currency · scope · channel · acknowledgeCostUnresolved
 * 서버가 정하는 값: 소유권(id + workspace_id) · 사용자 · 원가 상태(단일 owner) · 근거 관측 id ·
 *                   A(서버 환율 · 셀러 프로필 반올림) · 옵션별 최종가 · 시각
 * 🔴 클라이언트가 보낸 costVerified · costUnresolvedReason · serverRecommendedPrice 는 «읽지 않는다».
 * 🔴 원가 미확인 상태에서 확정가 = 서버 A 이면 기록하지 않는다(A 의 위장 차단 · DB 제약이 두 번째 방어선).
 */
const CHANNELS: readonly ConfirmationChannel[] = ["smartstore", "coupang", "lotteon"];

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const body = (await request.json().catch(() => null)) as {
    price?: unknown;
    currency?: unknown;
    scope?: unknown;
    channel?: unknown;
    acknowledgeCostUnresolved?: unknown;
    /** CPO ① — 가격 선택 방식(감사 이력). 서버가 값과 금액·A 의 정합을 다시 검증한다. */
    priceSelectionMethod?: unknown;
  } | null;
  const price = typeof body?.price === "number" && Number.isInteger(body.price) && body.price > 0 ? body.price : null;
  const scope: ConfirmationScope | null = body?.scope === "PRODUCT" || body?.scope === "CHANNEL" ? body.scope : null;
  const channel =
    scope === "CHANNEL" && CHANNELS.includes(body?.channel as ConfirmationChannel) ? (body!.channel as ConfirmationChannel) : null;
  if (price == null || body?.currency !== "KRW" || !scope || (scope === "CHANNEL" && !channel) || (scope === "PRODUCT" && body?.channel != null)) {
    return NextResponse.json({ ok: false, code: "INVALID_REQUEST", message: "확정할 판매가격(원)과 범위를 확인해 주세요." }, { status: 400 });
  }
  if (scope === "CHANNEL" && channel === "lotteon") {
    return NextResponse.json(
      { ok: false, code: "INVALID_SCOPE", message: "롯데ON 은 상품 판매가격으로 등록합니다. 상품 판매가격을 확정해 주세요." },
      { status: 400 },
    );
  }

  const snapshot = await getSnapshotRaw(id, auth.user.workspaceId);
  if (!snapshot) return NextResponse.json({ ok: false, code: "SNAPSHOT_NOT_FOUND", message: "저장된 상품을 찾지 못했습니다." }, { status: 404 });
  const product = backfillCanonicalProduct(snapshot.workspace.canonicalProduct);

  const cost = await loadServerCostStatus(id);
  if (cost.reason === "LOOKUP_FAILED") {
    return NextResponse.json(
      { ok: false, code: "COST_LOOKUP_FAILED", message: "원가 확인 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 503 },
    );
  }
  if (cost.status === "UNRESOLVED" && body?.acknowledgeCostUnresolved !== true) {
    return NextResponse.json(
      { ok: false, code: "ACKNOWLEDGEMENT_REQUIRED", message: "원가가 확인되지 않았다는 안내를 확인한 뒤 확정해 주세요." },
      { status: 400 },
    );
  }

  /* 🔴 TRUST-01F STEP 6 — 롯데ON 미리보기·등록과 «같은» 서버 가격 입력 owner. 비상 고정 환율·프로필 부재는 fail-closed. */
  /* 🟡 CPO ③ — 스마트스토어·쿠팡의 기존 서버 비상 고정 환율은 유지하되(명시 허용) 기록·표시한다. 출처 불명·조회 실패는 차단. */
  const serverPricing = await loadServerPricingContext({ allowEmergencyFallback: true });
  if (!serverPricing.ok) {
    return NextResponse.json({ ok: false, code: serverPricing.code, message: serverPricing.message }, { status: 503 });
  }
  const pricing = computeServerPricing(product, price, serverPricing.rates, serverPricing.roundingUnit);
  /* 🔴 CPO ① — 선택 방식은 «확정» 이 아니라 감사 이력이다. 클라이언트 주장 그대로 믿지 않고 금액·A 와 맞춰 본다. */
  const selection = validateSelectionMethod(body?.priceSelectionMethod, {
    costStatus: cost.status,
    price,
    serverRecommendedKrw: pricing.recommendedKrw,
  });
  if (!selection.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: selection.code,
        message:
          selection.code === "SELECTION_METHOD_INVALID"
            ? "가격을 어떻게 정했는지(직접 입력/권장가 적용)를 확인하지 못했습니다. 화면을 새로 고친 뒤 다시 확정해 주세요."
            : "「권장가 적용」은 원가가 확인된 상품에서 권장 판매가격과 같은 금액일 때만 기록할 수 있습니다.",
      },
      { status: 400 },
    );
  }
  const fxCurrencies = relevantFxCurrencies(product);
  if (pricing.unresolvedOptionIds.length > 0) {
    return NextResponse.json(
      { ok: false, code: "OPTION_PRICE_UNRESOLVED", message: "환율을 확인하지 못해 옵션별 가격을 계산할 수 없습니다. 잠시 후 다시 시도해 주세요." },
      { status: 503 },
    );
  }
  if (cost.status === "UNRESOLVED" && pricing.recommendedKrw != null && pricing.recommendedKrw === price) {
    return NextResponse.json(
      {
        ok: false,
        code: "PRICE_EQUALS_RECOMMENDED",
        message: "원가가 확인되지 않은 상품은 권장 판매가격과 같은 금액으로 확정할 수 없습니다. 판매가격을 직접 정해 주세요.",
      },
      { status: 409 },
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ ok: false, code: "UNAVAILABLE", message: "저장소에 연결하지 못했습니다." }, { status: 503 });
  const { data, error } = await supabase.rpc("confirm_price", {
    p_snapshot_id: id,
    p_workspace_id: auth.user.workspaceId,
    p_user_id: auth.user.userId,
    p_actor_user_id: auth.user.userId,
    p_impersonated: auth.user.impersonated,
    p_scope: scope,
    p_channel: channel,
    p_price: price,
    p_option_prices: pricing.optionPrices,
    p_cost_status: cost.status,
    p_cost_reason: cost.reason,
    p_server_a: pricing.recommendedKrw,
    p_a_computed_at: new Date().toISOString(),
    /* 🔴 CPO ③·④ — 실제 사용 환율(관련 통화)과 출처·비상 여부를 보존한다. 등록 때 이 근거와 대조한다. */
    p_fx: {
      source: serverPricing.rateSource,
      emergency: serverPricing.emergency,
      fetchedAt: serverPricing.rateFetchedAt,
      rateDate: serverPricing.rateDate,
      roundingUnit: serverPricing.roundingUnit,
      rates: pickFxRates(serverPricing.rates, fxCurrencies),
    },
    p_evidence: cost.evidenceObservationIds,
    p_selection_method: selection.method,
  });
  if (error) {
    const equals = /PC_PRICE_EQUALS_RECOMMENDED|pc_unresolved_not_equal_a/.test(error.message ?? "");
    const selectionRejected = /PC_SELECTION_METHOD_(INVALID|INCONSISTENT)|pc_recommended_applied_equals_a/.test(error.message ?? "");
    console.warn("[price-confirmation] 기록 실패:", error.code ?? "", error.message);
    return NextResponse.json(
      equals
        ? { ok: false, code: "PRICE_EQUALS_RECOMMENDED", message: "원가가 확인되지 않은 상품은 권장 판매가격과 같은 금액으로 확정할 수 없습니다." }
        : selectionRejected
          ? { ok: false, code: "SELECTION_METHOD_INCONSISTENT", message: "가격 선택 방식이 확정 금액과 맞지 않아 기록하지 않았습니다." }
          : { ok: false, code: "CONFIRMATION_FAILED", message: "가격 확정을 기록하지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: equals ? 409 : selectionRejected ? 400 : 503 },
    );
  }
  return NextResponse.json({
    ok: true,
    confirmationId: data,
    scope,
    channel,
    confirmedPrice: price,
    optionPrices: pricing.optionPrices,
    costStatus: cost.status,
    costUnresolvedReason: cost.reason,
    serverRecommendedPrice: pricing.recommendedKrw,
    priceSelectionMethod: selection.method,
    pricingBasis: {
      rateSource: serverPricing.rateSource,
      emergency: serverPricing.emergency,
      rateDate: serverPricing.rateDate,
      roundingUnit: serverPricing.roundingUnit,
      rates: pickFxRates(serverPricing.rates, fxCurrencies),
    },
  });
}

/**
 * 🔴 TRUST-01F STEP 7 — 가격 확정 화면이 읽는 «서버 판정 상태».
 *
 * 화면은 원가 상태·권장가(A)·옵션별 가격·환율/반올림 기준·현재 ACTIVE 확정을 «여기서만» 받는다.
 * 🔴 A 는 원가가 VERIFIED 일 때만 내려준다(원가 미확정이면 A 를 화면에 내놓지 않는다 — TRUST-01E 게이트와 같은 축).
 * 🔴 이 응답은 확정이 아니다. 확정은 POST(서버 재검증 → confirm_price RPC)만 만든다.
 * 쿼리: scope=PRODUCT|CHANNEL · channel=smartstore|coupang · price=확정하려는 금액(옵션별 가격 미리 계산용, 선택)
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const url = new URL(request.url);
  const scopeParam = url.searchParams.get("scope");
  const scope: ConfirmationScope = scopeParam === "CHANNEL" ? "CHANNEL" : "PRODUCT";
  const channelParam = url.searchParams.get("channel") as ConfirmationChannel | null;
  const channel = scope === "CHANNEL" && channelParam && CHANNELS.includes(channelParam) && channelParam !== "lotteon" ? channelParam : null;
  if (scope === "CHANNEL" && !channel) {
    return NextResponse.json({ ok: false, code: "INVALID_REQUEST", message: "확인할 채널을 지정해 주세요." }, { status: 400 });
  }
  const priceRaw = Number(url.searchParams.get("price"));
  const price = Number.isInteger(priceRaw) && priceRaw > 0 ? priceRaw : null;

  const snapshot = await getSnapshotRaw(id, auth.user.workspaceId);
  if (!snapshot) return NextResponse.json({ ok: false, code: "SNAPSHOT_NOT_FOUND", message: "저장된 상품을 찾지 못했습니다." }, { status: 404 });
  const product = backfillCanonicalProduct(snapshot.workspace.canonicalProduct);

  const cost = await loadServerCostStatus(id);
  if (cost.reason === "LOOKUP_FAILED") {
    return NextResponse.json(
      { ok: false, code: "COST_LOOKUP_FAILED", message: "원가 확인 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 503 },
    );
  }
  const serverPricing = await loadServerPricingContext({ allowEmergencyFallback: true });
  if (!serverPricing.ok) {
    return NextResponse.json({ ok: false, code: serverPricing.code, message: serverPricing.message }, { status: 503 });
  }
  const fxCurrencies = relevantFxCurrencies(product);
  const pricing = price != null ? computeServerPricing(product, price, serverPricing.rates, serverPricing.roundingUnit) : null;
  const recommended = computeServerPricing(product, 1, serverPricing.rates, serverPricing.roundingUnit).recommendedKrw;
  const active = await loadActiveConfirmation(id, scope, channel);
  /* 원가가 확인된 상품은 확정 기록 없이 등록되므로(게이트 COST_VERIFIED) 조회 실패가 그 상품의 화면을 막지 않게 한다.
     🔴 원가 미확인 상품은 그대로 503 — 확정 상태를 모르면 「확정됨」·「필요 없음」 어느 쪽도 말하지 않는다. */
  if (!active.ok && cost.status === "UNRESOLVED") {
    return NextResponse.json(
      { ok: false, code: "CONFIRMATION_LOOKUP_FAILED", message: "가격 확정 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 503 },
    );
  }
  return NextResponse.json({
    ok: true,
    snapshotId: id,
    scope,
    channel,
    originalPrice: { amount: product.price.value.amount, currency: product.price.value.currency, validity: product.priceValidity },
    costStatus: cost.status,
    costUnresolvedReason: cost.reason,
    /** 🔴 원가가 확인된 경우에만 A 를 내려준다. */
    serverRecommendedPrice: cost.status === "VERIFIED" ? recommended : null,
    /** 원가 미확정일 때 「입력한 금액이 A 와 같아 확정할 수 없다」만 알려 준다(A 자체는 숨긴다). */
    priceEqualsRecommended: cost.status === "UNRESOLVED" && price != null && recommended != null && recommended === price,
    optionPrices: pricing?.optionPrices ?? null,
    unresolvedOptionIds: pricing?.unresolvedOptionIds ?? null,
    pricingBasis: {
      rateSource: serverPricing.rateSource,
      /** 🟡 CPO ③ — 비상 고정 환율이면 true(화면이 식별 가능하게 표시한다) */
      emergency: serverPricing.emergency,
      rateDate: serverPricing.rateDate,
      roundingUnit: serverPricing.roundingUnit,
      rates: pickFxRates(serverPricing.rates, fxCurrencies),
    },
    /** 이 상품의 옵션 가격 계산에 환율이 개입하는 통화(비면 환율 재확정 대상 아님) */
    fxCurrencies,
    activeConfirmation: active.ok ? active.confirmation : null,
    confirmationLookupFailed: !active.ok,
  });
}
