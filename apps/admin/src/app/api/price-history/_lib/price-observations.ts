import { getSupabaseAdmin } from "@/lib/supabase-admin";
import type { PriceObservationRecord, PriceObservationSource, ShippingPolicyStatus } from "@commerce/pricing";
import { convertToKrwStrict, isShippingPolicyStatus, resolveShippingPolicy } from "@commerce/pricing";

/**
 * N-4.01 Part E/I(대표님 지시) — price_observations(마이그레이션
 * 027_price_observations.sql) CRUD. comparison-shop.ts와 같은 패턴(supabase
 * admin 없으면 조용히 빈 배열/실패 반환, 에러는 throw하지 않고 warn만) —
 * 가격 수집 실패가 등록/파이프라인 다른 기능을 절대 막으면 안 된다(PART U
 * "가격 수집 실패 로그" 요구사항과 같은 이유).
 */
interface PriceObservationRow {
  id: string;
  snapshot_id: string;
  source: PriceObservationSource;
  source_label: string | null;
  source_product_url: string | null;
  /** N-4.06 — 마이그레이션 029에서 추가. 컬럼이 아직 반영 안 된 세션(스키마
   * 캐시 지연)에서도 select("*")가 이 필드를 그냥 undefined로 주므로 optional로
   * 받는다 — 없으면 null로 취급한다(크래시 방지). */
  source_ref_id?: string | null;
  currency: string;
  /** N-4.18-Q3 PART E-1 — migration 040 이후 nullable(완전 품절+가격없음). */
  price_amount: number | null;
  shipping_cost_amount: number | null;
  tax_amount: number | null;
  exchange_rate: number | null;
  price_krw: number | null;
  /** N-4.18-G STEP G-1 — 마이그레이션 038에서 추가. source_ref_id와 같은
   * 이유로 optional(스키마 캐시 지연 세션에서도 크래시 방지). */
  sale_price_krw?: number | null;
  original_price_krw?: number | null;
  sold_out?: boolean | null;
  /** GLOBAL-MARKET ②(CPO 지시, 2026-09-11) — 마이그레이션 046에서 추가. 지금까지
   * 쓰기만 하고 한 번도 읽지 않던 컬럼이라 집계가 시장을 구분할 수 없었다.
   * source_ref_id와 같은 이유로 optional(스키마 캐시 지연 세션 크래시 방지) —
   * 없으면 null, 즉 "시장 미확인"이다(기존 행은 전부 null이고 backfill하지 않는다). */
  market_code?: string | null;
  market_country?: string | null;
  /** DOMESTIC-SHIPPING-02 1단계 — 마이그레이션 054에서 추가. source_ref_id/038과
   * 같은 이유로 optional(스키마 캐시 지연 세션 크래시 방지). 없으면 null이고,
   * 🔴 그 null은 UNREAD가 아니라 "상태 데이터 없음"이다 — 054는 기존 행을
   * backfill하지 않는다. */
  shipping_policy_status?: string | null;
  shipping_policy_note?: string | null;
  checked_at: string;
}

/** DB에는 054의 CHECK 제약이 있지만, 코드 쪽도 알 수 없는 문자열을 상태로
 * 승격시키지 않는다(제약이 아직 없는 세션·롤백 직후를 위한 두 번째 문).
 * 알 수 없는 값은 null로 떨어뜨리되 조용히 넘기지 않는다 — 조용히 null이 되면
 * "어휘가 어긋났다"는 사실 자체가 사라진다. */
function toShippingPolicyStatus(value: unknown): ShippingPolicyStatus | null {
  if (value == null) return null;
  if (isShippingPolicyStatus(value)) return value;
  console.warn("[price-observations] 알 수 없는 배송비 상태값을 무시합니다:", value);
  return null;
}

function toRecord(row: PriceObservationRow): PriceObservationRecord {
  return {
    id: row.id,
    snapshotId: row.snapshot_id,
    source: row.source,
    sourceLabel: row.source_label,
    sourceProductUrl: row.source_product_url,
    sourceRefId: row.source_ref_id ?? null,
    currency: row.currency,
    priceAmount: row.price_amount,
    shippingCostAmount: row.shipping_cost_amount,
    taxAmount: row.tax_amount,
    exchangeRate: row.exchange_rate,
    priceKrw: row.price_krw,
    salePriceKrw: row.sale_price_krw ?? null,
    originalPriceKrw: row.original_price_krw ?? null,
    soldOut: row.sold_out ?? null,
    // 저장된 관측 근거를 해석 없이 그대로 올린다 — ""(로케일 없는 기본 요청)도
    // ""로 둔다. 어떤 시장/국가로 바꿔 적는 일은 여기서도 하지 않는다.
    marketCode: row.market_code ?? null,
    marketCountry: row.market_country ?? null,
    // 저장된 배송비 «상태»를 해석 없이 그대로 올린다. null을 UNREAD로도,
    // FREE로도, 0원으로도 바꿔 적지 않는다(CEO §②).
    shippingPolicyStatus: toShippingPolicyStatus(row.shipping_policy_status),
    shippingPolicyNote: row.shipping_policy_note ?? null,
    checkedAt: row.checked_at,
  };
}

export interface NewPriceObservation {
  snapshotId: string;
  source: PriceObservationSource;
  sourceLabel?: string | null;
  sourceProductUrl?: string | null;
  /** N-4.06 — DOMESTIC_SHOP일 때 domestic_price_sources.id. */
  sourceRefId?: string | null;
  currency: string;
  /** GLOBAL-SELLER/MARKET 1단계(CPO 확정, 2026-09-11) — 관측 근거와 해석을 나눠
   * 보존한다. 통화만 남기면 같은 통화의 다른 시장 가격을 구분할 수 없다(실측:
   * bobochoses.com /en-de €75.00 vs /en-int €84.00).
   *
   *  marketCode    : 실제로 요청/확인된 시장 코드 그대로. ""(로케일 없는 기본
   *                  요청)도 그대로 둔다 — 임의의 시장으로 바꿔 적지 않는다.
   *  marketCountry : source가 스스로 선언한 기준 국가(/meta.json의 country 등).
   *                  국가에서 통화를 추론하거나 그 반대로 하지 않는다. */
  marketCode?: string | null;
  marketCountry?: string | null;
  /** N-4.18-Q3 PART E-1(대표님 지시, 2026-08-27) — 완전 품절이라 가격 자체를
   * 못 찾았을 때(soldOut===true) null. 0원을 지어내지 않는다. */
  priceAmount: number | null;
  /** 🔴 DOMESTIC-SHIPPING-02 — 이 칸을 채울 수 있는 것은 shippingPolicyStatus가
   * FREE(=0) 또는 FLAT(=N)일 때뿐이다. 그 밖의 상태나 상태 없음(null)에 숫자를
   * 넣으면 recordPriceObservations가 «저장 전에» 거절한다 — 틀린 배송비 한 칸이
   * 들어가는 것보다 그 배치가 실패하는 편이 낫다(45885bf `?? 0` 회귀). */
  shippingCostAmount?: number | null;
  /** DOMESTIC-SHIPPING-02 1단계(CEO 지시, 2026-09-16) — 마이그레이션 054.
   *  shippingPolicyStatus : FREE · FLAT · CONDITIONAL_FREE · ORDER_TIME · UNREAD
   *                         또는 null(= 상태 데이터 없음, UNREAD와 다르다).
   *  shippingPolicyNote   : 판매처 원문 그대로(해석 금지). */
  shippingPolicyStatus?: ShippingPolicyStatus | null;
  shippingPolicyNote?: string | null;
  taxAmount?: number | null;
  exchangeRate?: number | null;
  priceKrw: number | null;
  /** N-4.18-G STEP G-1 — 실측된 사이트(RULII 등)만 채운다, 없으면 undefined→null. */
  salePriceKrw?: number | null;
  originalPriceKrw?: number | null;
  soldOut?: boolean | null;
}

/** 한 번의 확인(수동 "지금 확인" 또는 daily cron)에서 나온 관측치 여러 개를
 * 한 번에 append한다 — 국내 시장가는 리스팅마다 1행이라 배치 insert가 기본. */
function toBaseRow(o: NewPriceObservation) {
  return {
    snapshot_id: o.snapshotId,
    source: o.source,
    source_label: o.sourceLabel ?? null,
    source_product_url: o.sourceProductUrl ?? null,
    source_ref_id: o.sourceRefId ?? null,
    // 관측 근거 그대로 — ""(기본 요청)는 ""로, 모르면 null로 간다. 빈 값을
    // 어떤 시장으로 바꿔 적지 않는다(CPO 지시).
    market_code: o.marketCode ?? null,
    market_country: o.marketCountry ?? null,
    currency: o.currency,
    price_amount: o.priceAmount,
    // DOMESTIC-SHIPPING-02 — 이 값은 recordPriceObservations가 resolveShippingPolicy로
    // 이미 검증한 뒤에만 여기 도달한다(FREE는 0으로 정규화됨).
    shipping_cost_amount: o.shippingCostAmount ?? null,
    tax_amount: o.taxAmount ?? null,
    exchange_rate: o.exchangeRate ?? null,
    price_krw: o.priceKrw,
  };
}

/** 038이 추가한 3컬럼. 마이그레이션 반영 전 세션에서는 이 층이 통째로 벗겨진다. */
function to038Columns(o: NewPriceObservation) {
  return {
    sale_price_krw: o.salePriceKrw ?? null,
    original_price_krw: o.originalPriceKrw ?? null,
    sold_out: o.soldOut ?? null,
  };
}

/** 054가 추가한 2컬럼. 위와 같은 이유로 «독립된 층»이다 — 054만 아직 반영이
 * 안 된 세션에서 038의 값(할인가/품절)까지 같이 버리지 않기 위해서다. */
function to054Columns(o: NewPriceObservation) {
  return {
    shipping_policy_status: o.shippingPolicyStatus ?? null,
    shipping_policy_note: o.shippingPolicyNote ?? null,
  };
}

/** N-4.18-G STEP G-1(대표님 명시: "기존 가격비교/마진 계산 회귀가 발생하면
 * 안 됩니다") — 마이그레이션 038(sale_price_krw/original_price_krw/sold_out)이
 * 아직 반영 안 된 세션에서는 이 3개 컬럼을 포함한 insert가 "column not
 * found" 에러로 통째로 실패한다 — RULII뿐 아니라 모든 소스의 가격 저장이
 * 막히는 회귀였다(2026-08-25 프로덕션에서 실측 확인). 그 에러를 감지하면
 * 새 컬럼 없이 base row로 즉시 재시도해 기존 동작을 보존한다 — 마이그레이션
 * 013/014/017과 같은 "코드는 우아하게 저하, 마이그레이션 실행 전까지 새
 * 필드만 비어있음" 원칙. */
function isMissingColumnError(message: string): boolean {
  return /schema cache|column .* does not exist|could not find the .* column/i.test(message);
}

/**
 * DOMESTIC-SHIPPING-02 ③(CEO 지시, 2026-09-16: "이거 빠뜨리면 프로덕션이 멈춘다")
 * — 054의 두 컬럼을 «독립된 폴백 층»으로 둔다.
 *
 * 038 때 실제로 난 회귀: 새 컬럼을 insert row에 넣었는데 마이그레이션이 아직
 * 반영되지 않은 세션에서 "column not found"가 나면서 RULII뿐 아니라 «모든
 * 소스의 가격 저장»이 통째로 막혔다(2026-08-25 프로덕션 실측). 054에서 같은
 * 일이 다시 나지 않게 하는 것이 이 배열이다.
 *
 * 🔴 왜 038과 054를 «한 층»으로 합치지 않는가 — 합치면 054만 미반영인 세션에서
 *    폴백이 038의 값(할인가·정가·품절)까지 같이 버린다. 그건 알고 있던 사실을
 *    스키마 지연 때문에 잃는 것이고, "모르는 것은 null" 원칙과 반대로 "아는
 *    것을 null로 만드는" 일이다. 그래서 넓은 것부터 좁은 것으로 한 층씩 벗는다:
 *
 *      ① base + 038 + 054   (054까지 반영된 정상 세션)
 *      ② base + 038         (054 미반영 — 배송비 상태만 비어 있음)
 *      ③ base               (038도 미반영 — 038 당시의 동작과 완전히 동일)
 *
 * 마지막 층은 027/031의 컬럼만 쓰므로 이보다 더 벗을 것이 없다.
 */
const OBSERVATION_ROW_LAYERS: ReadonlyArray<(o: NewPriceObservation) => Record<string, unknown>> = [
  (o) => ({ ...toBaseRow(o), ...to038Columns(o), ...to054Columns(o) }),
  (o) => ({ ...toBaseRow(o), ...to038Columns(o) }),
  (o) => ({ ...toBaseRow(o) }),
];

export async function recordPriceObservations(
  observations: NewPriceObservation[],
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (observations.length === 0) return { ok: true, count: 0 };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase가 설정되어 있지 않습니다." };

  /**
   * 🔴 DOMESTIC-SHIPPING-02 ② — 저장 «전에» 상태와 금액의 모순을 막는다.
   * 여기서 막지 않으면 "UNREAD인데 배송비 0원" 같은 행이 DB에 들어가고, 그
   * 0원은 다음 단계에서 «확인된 무료배송»과 구분되지 않는다. 그 구분이
   * 이번 작업의 전부이므로, 어기는 배치는 한 행도 쓰지 않고 거절한다.
   * (오늘 shippingCostAmount를 넘기는 호출부는 0곳이라 기존 동작은 그대로다.)
   */
  const normalized: NewPriceObservation[] = [];
  for (const [index, o] of observations.entries()) {
    const policy = resolveShippingPolicy({
      status: o.shippingPolicyStatus,
      amount: o.shippingCostAmount,
      note: o.shippingPolicyNote,
    });
    if (!policy.ok) return { ok: false, error: `관측 #${index + 1} 배송비 정책이 올바르지 않습니다 — ${policy.error}` };
    normalized.push({
      ...o,
      shippingPolicyStatus: policy.value.status,
      shippingCostAmount: policy.value.amount,
      shippingPolicyNote: policy.value.note,
    });
  }

  let lastError = "";
  for (const buildRow of OBSERVATION_ROW_LAYERS) {
    const { error, count } = await supabase
      .from("price_observations")
      .insert(normalized.map(buildRow), { count: "exact" });
    if (!error) return { ok: true, count: count ?? normalized.length };
    lastError = error.message;
    // 컬럼 부재가 아닌 진짜 실패(FK 위반·RLS 등)는 층을 벗어도 해결되지 않는다.
    if (!isMissingColumnError(error.message)) return { ok: false, error: error.message };
  }
  return { ok: false, error: lastError };
}

/** GLOBAL-MARKET ③(CPO 지시, 2026-09-11) — 한 SELLER_ORIGIN 소스 안에서 "원가
 * 근거로 쓰는 관측"과 "추가로 확인만 해 둔 다른 시장 관측"을 구분하는 라벨.
 *
 * 왜 필요한가: 원가/마진/CASE 판정은 지금까지도 originHistory[0](= 최신
 * SELLER_ORIGIN 관측 1건)을 그대로 원가로 읽는다(market-intelligence.ts,
 * compute-readiness.ts). 여기에 다른 시장 행이 섞이면 실측(Bobo Choses
 * B226AC043: /en-kr ₩162,000 · /en-de €75 · /en-int €84) 기준으로 원가가
 * ₩162,000에서 €84 환산값으로 조용히 바뀐다 — 같은 배치로 insert되면
 * checked_at까지 같아 어느 행이 [0]이 될지도 보장되지 않는다. 그래서 추가
 * 시장 행에는 이 라벨을 박고, 원가를 읽는 쪽은 아래 필터로 기존 동작을
 * 그대로 유지한다(판정 로직 자체는 한 줄도 바꾸지 않는다). */
export const MARKET_PROBE_SOURCE_LABEL = "MARKET_PROBE";

/** N-4.18-Q3 P0-2 이후 run-price-check.ts가 원가 근거 행에 남기는 두 라벨.
 * 문자열을 세 파일(run-price-check/market-intelligence/brand-market)이 각자
 * 적어 두면 한 곳만 고쳤을 때 필터가 조용히 어긋난다. */
export const ORIGIN_FX_SOURCE_LABEL = "ORIGIN_FX";
export const KR_MARKET_SOURCE_LABEL = "KR_MARKET";

/** 원가 근거로 쓸 수 있는 SELLER_ORIGIN 관측인가. 과거 관측은 sourceLabel이
 * null(=ORIGIN_FX였던 시절)이라 null을 제외하면 안 된다 — 새로 생긴 추가
 * 시장 행만 정확히 걸러낸다. */
export function isCostBasisOriginObservation(record: { sourceLabel: string | null }): boolean {
  return record.sourceLabel !== MARKET_PROBE_SOURCE_LABEL;
}

/**
 * GLOBAL-ORIGIN-PRICE-WIRING-1(CEO 지시, 2026-09-13) — **원가 계산이 읽을
 * SELLER_ORIGIN 시계열**을 고른다.
 *
 * ── 왜 필터 하나로 부족해졌나 ────────────────────────────────────────────
 * 지금까지 원가 근거 행은 한 번의 확인마다 정확히 한 행이었다(KR_MARKET
 * **또는** ORIGIN_FX). 이제는 둘 다 저장된다 — 원본가(사이트 기준 시장)와
 * 한국 표시가는 서로 다른 사실이고, CEO 확정 정책상 **동시에 존재하는 것이
 * 정상**이기 때문이다. 그런데 두 행은 같은 insert 배치라 checked_at까지 같아서,
 * `originHistory[0]`만 읽던 기존 코드는 어느 쪽이 원가가 될지 보장할 수 없다.
 * 시계열에 둘이 섞이면 computePriceChange가 같은 시점의 €75와 ₩168,000을
 * "가격 변동"으로 읽어 없던 급락 알림까지 만든다.
 *
 * ── 고르는 규칙 ──────────────────────────────────────────────────────────
 * ORIGIN_FX 행이 하나라도 있으면 KR_MARKET 행을 뺀다. 원가는 원본 시장 가격
 * 기준이어야 하고(₩168,000은 한국 방문자에게 보여주는 판매처 자체 환산가라
 * 사이트 스프레드가 이미 들어 있다), 한 시장으로만 이뤄진 시계열이어야
 * 가격 변동이 실제 변동을 뜻한다.
 *
 * ── 기존 데이터는 그대로다 ───────────────────────────────────────────────
 * ORIGIN_FX가 한 건도 없는 스냅샷(이 변경 이전에만 확인된 상품)은 반환값이
 * 예전 필터 결과와 **완전히 동일**하다 — KR_MARKET/null 행이 그대로 원가로
 * 남는다. 과거 행을 지우거나 다시 계산하지 않는다(읽는 쪽만 달라진다).
 */
/**
 * 🔴🔴 MI-ORIGIN-KRW-LEGACY(CPO 2026-12-13) — **라벨 이전(null) 행 중 KRW** 는 원본가가 아니다.
 * 실측(Production 전수): 그 모양은 junioredition `/en-kr/` 크롤(08-23~26) **20 스냅샷 · 47 행뿐** 이고,
 * 원본가 필드에 한국 표시가가 저장된 것이다. 🟢 행은 지우지도 고치지도 않는다 — 원가 자격만 뺀다.
 * 🟢 라벨이 붙은 ORIGIN_FX(예: luksusbaby.kr · 한국 매장의 기준 통화 KRW)는 그대로다.
 */
export function isLegacyKrwOriginRow(record: { sourceLabel: string | null; currency?: string | null }): boolean {
  return record.sourceLabel == null && (record.currency ?? "").toUpperCase() === "KRW";
}

/** 원가로 인정되는 원본가 행인가 — ORIGIN_FX 이거나 라벨 이전(null)의 비-KRW 행. */
function isVerifiedOriginCostRow(record: { sourceLabel: string | null; currency?: string | null }): boolean {
  return record.sourceLabel === ORIGIN_FX_SOURCE_LABEL || (record.sourceLabel == null && !isLegacyKrwOriginRow(record));
}

export function selectCostBasisOriginObservations<T extends { sourceLabel: string | null; currency?: string | null }>(
  records: T[],
): T[] {
  /**
   * 🔴🔴 MI-COST-BASIS-GUARD(CPO 결정 2026-12-13) — **KR_MARKET(한국 표시가)은 소싱 원가가 아니다.**
   *    예전에는 ORIGIN_FX 가 없으면 KR_MARKET 을 원가로 «대체» 했다 ⟹ 원본가 검증 실패
   *    (`skipOriginFxObservation`)로 ORIGIN_FX 를 막아도 원가가 UNKNOWN 이 되지 않고
   *    한국 표시가(Jasmina ₩333,000)가 원가가 됐다. 🟢 KR_MARKET 행은 지우지 않는다 —
   *    국내 시장 관측으로 남고 원가 시계열에서만 빠진다(GLOBAL-ORIGIN-PRICE-WIRING-1 의
   *    「원가는 원본 시장 가격 기준」 CEO 확정과 같은 방향).
   */
  return records.filter(
    (r) => isCostBasisOriginObservation(r) && r.sourceLabel !== KR_MARKET_SOURCE_LABEL && !isLegacyKrwOriginRow(r),
  );
}

/**
 * 🔴🔴 MI-COST-BASIS-GUARD — **가장 최근 원본 확인에서 원본가(ORIGIN_FX)가 만들어지지 않았는가.**
 *
 * 한 번의 확인은 같은 `checkedAt` 으로 여러 행(ORIGIN_FX · KR_MARKET · MARKET_PROBE)을 남긴다.
 * 그 «마지막 묶음» 에 ORIGIN_FX(과거 행은 라벨 null)가 없으면 그 확인은 원본가를 검증하지
 * 못한 것이다(`skipOriginFxObservation` · 또는 원본가 저장 이전 시절의 KR 단독 관측).
 * 🔴 그때 원가는 **미확정** 이다 — 예전 원본가나 스냅샷 정적 가격으로 «대체» 하지 않는다.
 * 🟢 관측이 아예 없으면 false(기존 정적 경로 그대로 · 검증 실패의 증거가 없다).
 */
export function isLatestOriginCheckUnverified<
  T extends { sourceLabel: string | null; checkedAt: string; currency?: string | null },
>(
  records: T[],
): boolean {
  if (records.length === 0) return false;
  const latest = records.reduce((m, r) => (r.checkedAt > m ? r.checkedAt : m), records[0].checkedAt);
  const batch = records.filter((r) => r.checkedAt === latest);
  return !batch.some(isVerifiedOriginCostRow);
}

/**
 * 🔵🔵 MI-CODE-01(CPO 확정 2026-12-24) — **원가로 쓸 최신 원본 관측과 그 원가(원화)를 한 곳에서 정한다.**
 *
 * ① **최신 관측이 품절이면 원가가 아니다**(`SOLD_OUT`). 더 오래된 비품절 관측이나 스냅샷 정적 가격으로
 *    대체하지 않는다 — 호출부는 원가·착지원가·권장가·마진·순이익을 전부 미확정으로 둔다.
 *    🔴 `soldOut === null`(재고 확인 실패·미지원)은 품절이 **아니다** — UNKNOWN 정책 그대로 원가로 쓴다.
 * ② **환율은 분석 시점 환율 하나다.** 관측의 `priceKrw` 는 «관측 당시» 환율로 고정된 값이라 원가에 쓰지 않는다.
 *    원래 통화 금액을 `rates`(같은 분석에서 착지원가·권장가·마진이 쓰는 그 환율표)로 바꾼다.
 *    🔴 환율을 모르는 통화는 원화를 지어내지 않는다(`costKrw: null`).
 * 🟢 관측이 없으면 `NONE` — 기존 정적 경로(스냅샷 가격 + priceValidity 게이트)가 그대로 답한다.
 */
/**
 * 🔵🔵 ORIGIN-COST-FRESHNESS-01(CEO 결정 A · 2026-12-24) — **최신 원본 관측이 30일을 넘으면 현재 원가가 아니다**(`STALE`).
 *    국내 가격의 30일 기준(`DOMESTIC_PRICE_FRESHNESS_DAYS`)과 같은 경계다(30일 «이내» 는 현재 · 경계 포함).
 *    🔴 과거 가격으로 대체하지 않는다 — 원가·착지원가·권장가·마진·순이익을 미확정으로 둔다.
 *    🟢 과거 관측은 지우지 않는다 — `observation`·`amount`·`currency` 로 «과거 참고가격» 을 돌려준다(`costKrw` 는 null).
 *    🔴 관측 시각이 없으면 판단하지 않는다(운영 `checked_at` 은 NOT NULL 이다).
 *    🔴 품절이 먼저다 — 오래된 품절 관측은 `SOLD_OUT` 그대로(기존 동작 불변).
 */
export const ORIGIN_COST_FRESHNESS_DAYS = 30;

/**
 * 🔵🔵 MI-COST-FRESHNESS-FALLBACK-02 — **원가 신선도 판정은 이 술어 하나다**(관측 경로 · 스냅샷 저장가 경로 공통).
 *    30일 «이내»(경계 포함)면 현재 가격이다. 🔴 관측 시각이 없거나 읽을 수 없으면 **현재 가격이 아니다**.
 */
export function isOriginPriceFresh(observedAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!observedAt) return false;
  const t = new Date(observedAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now - t <= ORIGIN_COST_FRESHNESS_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * 🔵🔵 MI-COST-FRESHNESS-FALLBACK-02 — 스냅샷 저장가의 **관측 시각**.
 *    원본 사이트에서 추출한 값(`ORIGINAL`)만 스냅샷 생성 시각을 관측 시각으로 본다.
 *    🔴 그 외(셀러 수정 등)는 언제 확인된 가격인지 알 수 없다 → null(= 현재 원가 아님).
 *    🔴 `updated_at` 을 쓰지 않는다 — 셀러 편집·서버 칸 저장으로도 바뀌어 가격 관측 시각이 아니다.
 */
export function staticSnapshotPriceObservedAt(
  priceSource: string | null | undefined,
  snapshotCreatedAt: string | null | undefined,
): string | null {
  return priceSource === "ORIGINAL" && snapshotCreatedAt ? snapshotCreatedAt : null;
}
export type OriginCostQuoteStatus = "ELIGIBLE" | "SOLD_OUT" | "STALE" | "NONE";
export interface OriginCostQuote<T> {
  status: OriginCostQuoteStatus;
  observation: T | null;
  /** 원래 통화 금액(분석 시점 환율로 바꿀 입력). */
  amount: number | null;
  currency: string | null;
  /** `amount` × 분석 시점 환율. */
  costKrw: number | null;
}
export function resolveOriginCostQuote<
  T extends {
    soldOut: boolean | null;
    currency: string;
    priceAmount: number | null;
    priceKrw: number | null;
    salePriceKrw: number | null;
    exchangeRate: number | null;
    checkedAt?: string | null;
  },
>(history: T[], rates: Record<string, number> | undefined, now: number = Date.now()): OriginCostQuote<T> {
  const head = history[0];
  if (head == null) return { status: "NONE", observation: null, amount: null, currency: null, costKrw: null };
  if (head.soldOut === true) return { status: "SOLD_OUT", observation: head, amount: null, currency: null, costKrw: null };
  const currency = (head.currency ?? "").toUpperCase();
  const num = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  /** 관측 행은 `checked_at` 이 NOT NULL 이다 — 시각이 있을 때 같은 술어로 판정한다. */
  if (head.checkedAt && !isOriginPriceFresh(head.checkedAt, now)) {
    return { status: "STALE", observation: head, amount: num(head.priceAmount), currency: currency || null, costKrw: null };
  }
  const priceKrw = num(head.priceKrw);
  const saleKrw = num(head.salePriceKrw);
  const obsRate = num(head.exchangeRate);
  let amount: number | null;
  if (currency === "KRW") amount = saleKrw ?? priceKrw ?? num(head.priceAmount);
  else if (saleKrw != null && priceKrw != null && saleKrw !== priceKrw && obsRate != null && obsRate > 0)
    /** 할인가는 원화로만 저장된다 — 관측 당시 환율로 «원래 통화 금액» 을 되돌린 뒤 분석 시점 환율을 다시 곱한다. */
    amount = Math.round((saleKrw / obsRate) * 100) / 100;
  else amount = num(head.priceAmount);
  if (amount == null || amount <= 0 || !currency)
    return { status: "ELIGIBLE", observation: head, amount: null, currency: currency || null, costKrw: null };
  const converted = convertToKrwStrict(amount, currency, rates);
  return { status: "ELIGIBLE", observation: head, amount, currency, costKrw: converted?.amountKrw ?? null };
}

/** market_code는 null과 ""(로케일 프리픽스 없는 기본 요청) 두 형태로 "시장
 * 미확인"이 들어온다 — 둘을 같은 키 ""로 본다(집계 쪽 price-history.ts의
 * marketKeyOf와 정확히 같은 규칙). ""를 어떤 시장으로 바꿔 적지 않는다. */
export function normalizeMarketKey(marketCode: string | null | undefined): string {
  return marketCode?.trim().toLowerCase() ?? "";
}

/** GLOBAL-MARKET ③ — 멱등성이 시장까지 알아야 한다. hasObservationToday는
 * snapshot+source+날짜만 보므로 "한 소스에 시장이 여러 개"가 된 뒤로는
 * "en-kr은 저장됐고 en-de는 아직"을 구분할 수 없다. 오늘 이미 저장된
 * market_code 집합을 그대로 돌려줘서, 호출부가 snapshot+source+market_code+
 * 날짜 단위로 중복을 막게 한다.
 *
 * hasObservationToday를 고치지 않고 함수를 따로 둔 이유: 기존 호출부
 * (run-domestic-price-check.ts의 DOMESTIC_SHOP — 시장 개념이 없어 항상
 * market_code=NULL이다)의 동작과 실패 시 폴백 의미를 건드리지 않기 위함이다.
 *
 * 조회 실패는 "오늘 저장된 시장 없음"(빈 집합)으로 취급한다 — 확인 실패가
 * 정상적인 가격 수집을 막으면 안 된다(hasObservationToday와 같은 원칙). */
export async function getObservedMarketKeysToday(
  snapshotId: string,
  source: PriceObservationSource,
  now: Date = new Date(),
): Promise<Set<string>> {
  const keys = new Set<string>();
  const supabase = getSupabaseAdmin();
  if (!supabase) return keys;
  const startOfDay = new Date(now);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from("price_observations")
    .select("market_code")
    .eq("snapshot_id", snapshotId)
    .eq("source", source)
    .gte("checked_at", startOfDay.toISOString());
  if (error) {
    console.warn("[price-observations] 오늘자 시장별 관측 확인 실패:", error.message);
    return keys;
  }
  for (const row of (data ?? []) as Array<{ market_code?: string | null }>) {
    keys.add(normalizeMarketKey(row.market_code));
  }
  return keys;
}

/** N-4.03 Part 22(대표님 지시) — daily cron이 같은 날 재실행(재시도/재배포 등)돼도
 * 같은 snapshot+source에 대해 중복 관측치를 쌓지 않도록 하는 멱등성 체크.
 * 조회 자체가 실패하면 "오늘 아직 없음"으로 취급한다 — 확인 실패 때문에
 * 정상적인 가격 수집까지 막으면 안 된다(PART U와 같은 원칙). */
export async function hasObservationToday(
  snapshotId: string,
  source: PriceObservationSource,
  now: Date = new Date(),
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const startOfDay = new Date(now);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from("price_observations")
    .select("id")
    .eq("snapshot_id", snapshotId)
    .eq("source", source)
    .gte("checked_at", startOfDay.toISOString())
    .limit(1);
  if (error) {
    console.warn("[price-observations] 오늘자 관측 확인 실패:", error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

/** source를 지정하면 그 소스만, 지정하지 않으면 전체 이력을 최신순으로 돌려준다. */
export async function getPriceHistory(
  snapshotId: string,
  source?: PriceObservationSource,
  limit = 60,
): Promise<PriceObservationRecord[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  let query = supabase
    .from("price_observations")
    .select("*")
    .eq("snapshot_id", snapshotId)
    .order("checked_at", { ascending: false })
    .limit(limit);
  if (source) query = query.eq("source", source);
  const { data, error } = await query;
  if (error) {
    console.warn("[price-observations] 이력 조회 실패:", error.message);
    return [];
  }
  return (data as PriceObservationRow[]).map(toRecord);
}

/**
 * 🔴🔴 MI-ORIGIN-KRW-LEGACY ②(CPO 2026-12-13) — **관측이 없는 스냅샷의 정적 원본가** 도 같은 모양이면 원가가 아니다.
 * 실측: junioredition `/en-kr/` 27 스냅샷 중 관측 0 인 6건 — 그중 5건이 priceValidity VALID 라
 * 정적 경로(STATIC_SNAPSHOT)로 한국 표시가 ₩177,900 을 원가로 썼다.
 * 🔴 좁은 조건: 정적 원본가 통화가 KRW **이고** 원본 URL 이 지역 KR 로케일(`/xx-kr/`)이다
 *    ⟹ 그 값은 매장 기준 시장 가격이 아니라 한국 방문자 표시가다. 행·스냅샷은 수정하지 않는다.
 */
export function isKrLocaleStaticOriginPrice(sourceUrl: string | null | undefined, currency: string | null | undefined): boolean {
  if ((currency ?? "").toUpperCase() !== "KRW" || !sourceUrl) return false;
  try {
    return /^\/[a-z]{2}-kr\//i.test(new URL(sourceUrl).pathname);
  } catch {
    return false;
  }
}

/**
 * 🔵 MI-QUALITY-STEP4-B(CPO 승인 2026-12-25) — **원가 미확정의 «모든» 사실을 표시용으로 모은다.**
 *
 * 🔴 판정·계산을 바꾸지 않는다 — `costUnresolvedReason`(대표 사유 하나)은 그대로 두고, 이 목록은
 *    화면이 「미검증」 한 줄로 덮던 나머지 사실(30일 초과 · 최근 품절)과 사유 없는 미확정(원본 가격 없음)을 말하게 한다.
 * 🔴 첫 원소는 항상 대표 사유(있으면) · 중복 0 · 원가가 확정됐으면 빈 배열.
 * 🔴 재고 `null`(확인 실패)은 품절이 아니다 — UNKNOWN 정책 그대로 사실 목록에 넣지 않는다.
 * 🔴 다른 시장 확인 행(MARKET_PROBE)은 원본 상품의 재고 사실로 쓰지 않는다.
 */
export type CostUnresolvedFact =
  | "SOURCE_PRICE_NOT_VERIFIED"
  | "SOURCE_SOLD_OUT"
  | "SOURCE_PRICE_STALE"
  | "SOURCE_PRICE_MISSING";

export function listCostUnresolvedFacts(input: {
  primary: CostUnresolvedFact | null;
  costResolved: boolean;
  originRecords: readonly { sourceLabel: string | null; checkedAt: string; soldOut: boolean | null }[];
  staticStale: boolean;
  now?: number;
}): CostUnresolvedFact[] {
  if (input.primary == null && input.costResolved) return [];
  const out: CostUnresolvedFact[] = input.primary ? [input.primary] : [];
  const add = (f: CostUnresolvedFact) => {
    if (!out.includes(f)) out.push(f);
  };
  const own = input.originRecords.filter((r) => r.sourceLabel !== MARKET_PROBE_SOURCE_LABEL);
  if (own.length > 0) {
    const latest = own.reduce((m, r) => (r.checkedAt > m ? r.checkedAt : m), own[0].checkedAt);
    if (own.some((r) => r.checkedAt === latest && r.soldOut === true)) add("SOURCE_SOLD_OUT");
    if (!isOriginPriceFresh(latest, input.now)) add("SOURCE_PRICE_STALE");
  }
  if (input.staticStale) add("SOURCE_PRICE_STALE");
  if (out.length === 0) add("SOURCE_PRICE_MISSING");
  return out;
}
