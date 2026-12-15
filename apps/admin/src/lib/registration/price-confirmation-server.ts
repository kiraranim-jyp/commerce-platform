/**
 * 🔴 TRUST-01F — 가격 확정·등록 게이트의 «서버 조회» 부분. 판정 규칙은 `price-confirmation.ts`(순수)에 있다.
 * 🔴 조회 실패는 전부 fail-closed 다(빈 결과로 바꾸지 않는다).
 */
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getPriceHistoryResult, resolveOriginCostStatus } from "@/app/api/price-history/_lib/price-observations";
import { getSnapshotRaw } from "@/app/api/snapshots/_lib/snapshot";
import { backfillCanonicalProduct, type CanonicalProduct } from "@commerce/shared";
import type { OutgoingPrices } from "./outgoing-prices";
import {
  evaluateRegistrationPrice,
  requiredConfirmationScope,
  REGISTRATION_PRICE_MESSAGES,
  type ActiveConfirmation,
  type ConfirmationChannel,
  type ConfirmationScope,
  type ConfirmedOptionPrice,
  type FxBasis,
  pickFxRates,
  relevantFxCurrencies,
  type RegistrationPriceVerdict,
  type ServerCostStatus,
} from "./price-confirmation";

/** 원가 판정 — MI · 대시보드와 같은 owner. */
export async function loadServerCostStatus(snapshotId: string): Promise<ServerCostStatus> {
  const result = await getPriceHistoryResult(snapshotId, "SELLER_ORIGIN");
  const s = resolveOriginCostStatus({ records: result.records, lookupFailed: !result.ok });
  return { status: s.status, reason: s.reason, evidenceObservationIds: s.evidenceObservationIds };
}

type ConfirmationRow = {
  id: string;
  scope: ConfirmationScope;
  channel: ConfirmationChannel | null;
  confirmed_price: number;
  option_prices: ConfirmedOptionPrice[] | null;
  confirmed_at?: string | null;
  fx_snapshot?: unknown;
  price_selection_method?: string | null;
};

/** 086 fx_snapshot(jsonb) → FxBasis. 모양이 맞지 않으면 null(판정은 UNVERIFIABLE 로 막는다). */
export function parseFxSnapshot(raw: unknown): FxBasis | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.source !== "string" || !o.rates || typeof o.rates !== "object") return null;
  const rates: Record<string, number> = {};
  for (const [k, v] of Object.entries(o.rates as Record<string, unknown>)) if (typeof v === "number" && Number.isFinite(v)) rates[k] = v;
  return { source: o.source, emergency: o.emergency === true, rateDate: typeof o.rateDate === "string" ? o.rateDate : null, rates };
}

/** 그 범위의 ACTIVE 확정 1건. 🔴 조회 실패(테이블 없음 포함)는 `ok:false` — 「확정 없음」과 다르다. */
export async function loadActiveConfirmation(
  snapshotId: string,
  scope: ConfirmationScope,
  channel: ConfirmationChannel | null,
): Promise<{ ok: true; confirmation: ActiveConfirmation | null } | { ok: false }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false };
  let query = supabase
    .from("price_confirmations")
    .select("id, scope, channel, confirmed_price, option_prices, confirmed_at, fx_snapshot, price_selection_method")
    .eq("snapshot_id", snapshotId)
    .eq("scope", scope)
    .eq("validity_status", "ACTIVE")
    .limit(2);
  query = scope === "CHANNEL" && channel ? query.eq("channel", channel) : query.is("channel", null);
  const { data, error } = await query;
  if (error || !Array.isArray(data)) return { ok: false };
  if (data.length > 1) return { ok: false }; // 유일 인덱스가 깨진 상태 — 판정하지 않는다
  const row = data[0] as ConfirmationRow | undefined;
  return {
    ok: true,
    confirmation: row
      ? {
          id: row.id,
          scope: row.scope,
          channel: row.channel,
          confirmedPrice: row.confirmed_price,
          optionPrices: Array.isArray(row.option_prices) ? row.option_prices : [],
          confirmedAt: row.confirmed_at ?? null,
          fx: parseFxSnapshot(row.fx_snapshot),
          priceSelectionMethod:
            row.price_selection_method === "MANUAL_ENTERED" || row.price_selection_method === "RECOMMENDED_APPLIED" ? row.price_selection_method : null,
        }
      : null,
  };
}

/**
 * 등록·수정 route 공통 게이트. 🔴 입력은 «실제 전송 payload» 에서 꺼낸 가격(outgoing-prices.ts)이다.
 * 🔴 snapshotId 필수 · 소유권은 `id + workspace_id` 쿼리로 확인 · 원가는 서버 재판정 ·
 *    확정 범위(PRODUCT/CHANNEL)는 클라이언트 product 가 아니라 «DB 스냅샷» 의 채널 가격으로 정한다.
 */
export async function checkRegistrationPriceGate(input: {
  snapshotId: string | null | undefined;
  workspaceId: string;
  channel: ConfirmationChannel;
  outgoing: OutgoingPrices;
  /**
   * 🔴 CPO ④ — 이번 payload 가격 계산에 «실제로 쓴» 서버 환율(route 가 빌더에 넘긴 그 값).
   * 환율을 쓰지 않고 등록된 가격을 그대로 되보내는 전송(쿠팡 UPDATE)은 null.
   */
  fx: { source: string; rates: Record<string, number>; rateDate?: string | null } | null;
}): Promise<RegistrationPriceVerdict> {
  const fail = (code: keyof typeof REGISTRATION_PRICE_MESSAGES): RegistrationPriceVerdict => ({
    ok: false,
    code,
    message: REGISTRATION_PRICE_MESSAGES[code],
  });
  if (!input.snapshotId) return fail("SNAPSHOT_REQUIRED");
  const snapshot = await getSnapshotRaw(input.snapshotId, input.workspaceId);
  if (!snapshot) return fail("SNAPSHOT_NOT_FOUND");
  /* 🔴 CPO ② — 가격을 전송하지 않는 수정 요청에는 가격 확인을 강제하지 않는다(스냅샷·소유권 검증은 위에서 유지). */
  if (input.outgoing.ok && input.outgoing.pricesInPayload === false) return { ok: true, basis: "NO_PRICE_IN_PAYLOAD" };
  const cost = await loadServerCostStatus(input.snapshotId);
  if (cost.status === "VERIFIED") return { ok: true, basis: "COST_VERIFIED" };
  if (cost.reason === "LOOKUP_FAILED") return fail("COST_LOOKUP_FAILED");
  if (!input.outgoing.ok) return fail("OUTGOING_PRICE_UNREADABLE");
  const dbProduct = backfillCanonicalProduct(snapshot.workspace?.canonicalProduct as CanonicalProduct);
  const scope = requiredConfirmationScope(dbProduct, input.channel);
  const loaded = await loadActiveConfirmation(input.snapshotId, scope, scope === "CHANNEL" ? input.channel : null);
  if (!loaded.ok) return fail("CONFIRMATION_LOOKUP_FAILED");
  return evaluateRegistrationPrice({
    cost,
    requiredScope: scope,
    channel: input.channel,
    confirmation: loaded.confirmation,
    outgoingBasePriceKrw: input.outgoing.basePriceKrw,
    basePriceInPayload: input.outgoing.basePriceInPayload,
    outgoingOptions: input.outgoing.options,
    outgoingFx: input.fx
      ? {
          source: input.fx.source,
          emergency: input.fx.source === "fallback",
          rateDate: input.fx.rateDate ?? null,
          rates: pickFxRates(input.fx.rates, relevantFxCurrencies(dbProduct)),
        }
      : null,
    fxCurrencies: relevantFxCurrencies(dbProduct),
  });
}
