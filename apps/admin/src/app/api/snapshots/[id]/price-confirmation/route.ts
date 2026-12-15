import { NextResponse } from "next/server";
import { backfillCanonicalProduct } from "@commerce/shared";
import { requireUser } from "@/lib/auth/require-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { fetchLiveExchangeRates } from "@/lib/exchange-rates";
import { getDefaultSellerProfile } from "@/app/api/coupang/_lib/seller-profile";
import { getSnapshotRaw } from "../../_lib/snapshot";
import { computeServerPricing, type ConfirmationChannel, type ConfirmationScope } from "@/lib/registration/price-confirmation";
import { loadServerCostStatus } from "@/lib/registration/price-confirmation-server";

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

  const rateSnapshot = await fetchLiveExchangeRates();
  const profile = await getDefaultSellerProfile();
  const pricing = computeServerPricing(product, price, rateSnapshot.rates, profile?.priceRoundingUnit);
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
    p_fx: { source: rateSnapshot.source ?? null, fetchedAt: rateSnapshot.fetchedAt ?? null },
    p_evidence: cost.evidenceObservationIds,
  });
  if (error) {
    const equals = /PC_PRICE_EQUALS_RECOMMENDED|pc_unresolved_not_equal_a/.test(error.message ?? "");
    console.warn("[price-confirmation] 기록 실패:", error.code ?? "", error.message);
    return NextResponse.json(
      equals
        ? { ok: false, code: "PRICE_EQUALS_RECOMMENDED", message: "원가가 확인되지 않은 상품은 권장 판매가격과 같은 금액으로 확정할 수 없습니다." }
        : { ok: false, code: "CONFIRMATION_FAILED", message: "가격 확정을 기록하지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: equals ? 409 : 503 },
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
  });
}
