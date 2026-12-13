import { getSupabaseAdmin } from "@/lib/supabase-admin";
import type { MarketSourceAccessStatus, MarketSourceRole } from "../../comparison-shops/_lib/comparison-shop";

/**
 * N-4.07(대표님 지시: "후보군 리스트는 추가로 관리할수 있게 해줘") —
 * domestic_price_sources(마이그레이션 029/030) CRUD. comparison-shop.ts와
 * 완전히 같은 패턴(SYSTEM=조사 완료 후 seed된 후보, USER=관리자가 직접
 * 추가 — SYSTEM은 비활성화만, USER는 삭제도 가능)을 그대로 따른다 — 이
 * 프로젝트에서 이미 검증된 편집샵 관리 UX를 새로 발명하지 않는다.
 */
export type DomesticSourcePriority = "P0" | "P1" | "P2";
export type DomesticSourceCollectionStrategy = "AUTO_API" | "AUTO_SCRAPE" | "MANUAL" | "NOT_AVAILABLE";
export type DomesticSourceStatus = "ACTIVE" | "PAUSED" | "NOT_AVAILABLE" | "ERROR";
/**
 * TTAEJYO 2.0(CEO 지시, 2026-09-12) — "이 판매처는 어떤 종류의 판매처인가".
 * collection_strategy(긁을 수 있는가)와 섞지 않는다 — 쿠팡은 MARKETPLACE이면서
 * MANUAL이고, 보보쇼즈 공식은 GLOBAL이면서 AUTO_API다. 마이그레이션 049가
 * 실행되기 전에는 전부 null이다(값을 지어내지 않는다). */
export type DomesticSourceType = "MARKETPLACE" | "RETAILER" | "VERTICAL" | "GLOBAL";

export interface DomesticPriceSource {
  id: string;
  name: string;
  domain: string;
  url: string;
  currency: string;
  categoryScope: string[];
  priority: DomesticSourcePriority;
  collectionStrategy: DomesticSourceCollectionStrategy;
  status: DomesticSourceStatus;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  /** N-4.07 2차(마이그레이션 032) — cron/수동 확인이 이 소스를 마지막으로 "시도"한
   * 시각(성공 여부 무관)과 마지막으로 "성공"한 시각을 분리해서 기록한다. Settings
   * 목록의 "마지막 확인" 컬럼이 이 값을 그대로 보여준다. */
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  source: "SYSTEM" | "USER";
  /** 마이그레이션 049 실행 전에는 null이다 — "분류되지 않음"이지 "일반 소매몰"이
   * 아니다. 오늘 이 값으로 검색 대상을 가르지 않는다(카테고리 적합도는
   * categoryScope가 맡는다). */
  sourceType: DomesticSourceType | null;
  /** GOLF-01 축 A(마이그레이션 051) — 사람이 직접 열어 본 결과. null은 "이번에
   * 확인하지 않았다"이지 "수집 가능"이 아니다. comparison_shops와 같은 어휘를
   * 쓴다(국내/해외가 같은 사실을 다른 말로 부르지 않는다). */
  accessStatus: MarketSourceAccessStatus | null;
  accessNote: string | null;
  /** GOLF-01.5 축 A(마이그레이션 053) — 이 소스가 해 주는 일. 해외(comparison_shops)와
   * **같은 어휘**를 쓴다(국내/해외가 같은 사실을 다른 말로 부르지 않는다).
   * 네이버 쇼핑이 여기서 DEMAND_DATA가 되면서 가격 수집 소스에서 빠졌다. */
  role: MarketSourceRole | null;
  /** GOLF-01 축 A(마이그레이션 051) — null이면 중앙 기본 카탈로그(모든 셀러가
   * 본다), 값이 있으면 그 워크스페이스만 보는 추가분이다. 🔴 이 값이 다른
   * 워크스페이스에게 새어 나가면 셀러 A의 사이트가 셀러 B 목록에 뜬다 —
   * 걸러내는 자리는 listDomesticPriceSources() 한 곳뿐이다. */
  workspaceId: string | null;
  /** GLOBAL-MARKET ③-2(CPO 확정, 2026-09-11) — 이 워크스페이스에서의 실효 노출.
   * catalogEnabled && workspaceEnabled로 이미 합쳐진 값이다. 호출부(검색/일일
   * 확인/화면)가 두 플래그를 각자 AND하기 시작하면 한 곳에서 반드시 빠뜨린다 —
   * 합치는 자리를 listDomesticPriceSources() 한 곳으로 고정한다. */
  enabled: boolean;
  /** 운영자가 이 편집샵을 서비스에서 내렸는지(전역 kill switch).
   * domestic_price_sources.enabled 원본 값. */
  catalogEnabled: boolean;
  /** 이 판매자가 자기 목록에서 쓰는지. 설정 행이 없으면 true(=ON)다 —
   * 카탈로그에 새로 추가된 편집샵이 기존 판매자에게 안 보이면 안 되기 때문
   * (마이그레이션 047 주석 참고). 설정 화면의 체크박스가 쓰는 값. */
  workspaceEnabled: boolean;
  createdAt: string;
}

interface DomesticPriceSourceRow {
  id: string;
  name: string;
  domain: string;
  url: string;
  currency: string;
  category_scope: string[];
  priority: DomesticSourcePriority;
  collection_strategy: DomesticSourceCollectionStrategy;
  status: DomesticSourceStatus;
  last_error_code: string | null;
  last_error_message: string | null;
  /** 마이그레이션 032 이전 세션(컬럼 미반영)에서도 select("*")가 크래시하지
   * 않도록 optional로 받는다(price-observations.ts의 source_ref_id와 같은 이유). */
  last_checked_at?: string | null;
  last_success_at?: string | null;
  source: "SYSTEM" | "USER";
  enabled: boolean;
  /** 마이그레이션 049. 아직 실행 전인 세션에서도 select("*")가 깨지지 않도록
   * optional로 받는다(last_checked_at과 정확히 같은 이유). */
  source_type?: DomesticSourceType | null;
  /** 마이그레이션 051. 미실행 세션에서도 select("*")가 깨지지 않도록 optional
   * (source_type / last_checked_at과 정확히 같은 패턴). */
  access_status?: MarketSourceAccessStatus | null;
  access_note?: string | null;
  workspace_id?: string | null;
  /** 마이그레이션 053. 051의 세 컬럼과 같은 이유로 optional이다. */
  source_role?: MarketSourceRole | null;
  created_at: string;
}

function toSource(row: DomesticPriceSourceRow, workspaceEnabled: boolean): DomesticPriceSource {
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    url: row.url,
    currency: row.currency,
    categoryScope: row.category_scope ?? [],
    priority: row.priority,
    collectionStrategy: row.collection_strategy,
    status: row.status,
    lastErrorCode: row.last_error_code,
    lastErrorMessage: row.last_error_message,
    lastCheckedAt: row.last_checked_at ?? null,
    lastSuccessAt: row.last_success_at ?? null,
    source: row.source,
    sourceType: row.source_type ?? null,
    accessStatus: row.access_status ?? null,
    accessNote: row.access_note ?? null,
    role: row.source_role ?? null,
    workspaceId: row.workspace_id ?? null,
    enabled: row.enabled && workspaceEnabled,
    catalogEnabled: row.enabled,
    workspaceEnabled,
    createdAt: row.created_at,
  };
}

/** GLOBAL-MARKET ③-2 — 마이그레이션 047(workspace_domestic_shop_settings)이 아직
 * 실행되지 않은 세션에서도 편집샵 목록이 통째로 비지 않게 하는 감지기.
 * price-observations.ts의 isMissingColumnError와 같은 원칙(코드는 우아하게
 * 저하, 마이그레이션 전까지는 새 기능만 비어 있음)이고, 대상이 컬럼이 아니라
 * 테이블이라 PostgREST가 내는 문구(schema cache / relation does not exist)와
 * Postgres 코드(42P01), PostgREST 코드(PGRST205)를 함께 본다. */
function isMissingTableError(error: { message: string; code?: string }): boolean {
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  return /schema cache|relation .* does not exist|could not find the table/i.test(error.message);
}

/**
 * GLOBAL-MARKET ③-2(CPO 확정, 2026-09-11) — 이 워크스페이스가 보는 편집샵 목록.
 *
 * workspaceId를 선택 인자로 두지 않는다. 선택 인자로 두면 "여기선 안 넘겨도
 * 되겠지"가 한 번만 생겨도 한 판매자의 설정이 다른 판매자에게 새어 나간다 —
 * 스냅샷 소유권(snapshot.ts)과 동일하게 경계를 인자 자체로 강제한다.
 *
 * GOLF-01 축 A(CEO 지시, 2026-09-15) — 이제 **목록 자체**도 판매자별이다:
 *   중앙 기본 사이트(workspace_id is null) + 이 판매자가 추가한 사이트
 * 🔴 다른 판매자가 추가한 사이트는 여기서 걸러진다. 합치는 자리가 예나 지금이나
 *    이 함수 하나뿐이라(047이 on/off를 여기로 모은 이유와 같다) 이 한 줄이
 *    격리의 전부다 — 호출부가 각자 거르기 시작하면 한 곳에서 반드시 빠뜨린다.
 */
export async function listDomesticPriceSources(workspaceId: string): Promise<DomesticPriceSource[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("domestic_price_sources")
    .select("*")
    .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`)
    .order("priority", { ascending: true })
    .order("name", { ascending: true });
  if (error) {
    // 마이그레이션 051 미실행이면 workspace_id 컬럼이 없어 이 필터가 통째로
    // 실패한다. 목록이 비면 "편집샵이 전부 사라졌다"가 되므로, 그때는 필터
    // 없이 한 번 더 읽는다(loadWorkspaceShopSettings의 fail-open과 같은 원칙 —
    // 051 이전에는 셀러 추가분이라는 개념 자체가 없으므로 결과도 동일하다).
    const fallback = await supabase
      .from("domestic_price_sources")
      .select("*")
      .order("priority", { ascending: true })
      .order("name", { ascending: true });
    if (fallback.error) {
      console.warn("[domestic-price-source] 목록 조회 실패:", error.message);
      return [];
    }
    const settingsFallback = await loadWorkspaceShopSettings(workspaceId);
    return (fallback.data as DomesticPriceSourceRow[]).map((row) =>
      toSource(row, settingsFallback.get(row.id) ?? true),
    );
  }

  const settings = await loadWorkspaceShopSettings(workspaceId);
  // 설정 행이 없으면 ON이다(마이그레이션 047 주석) — Map에 없으면 true.
  return (data as DomesticPriceSourceRow[]).map((row) => toSource(row, settings.get(row.id) ?? true));
}

/** 판매자별 ON/OFF를 source_id → enabled 맵으로 읽는다. 테이블이 아직 없으면
 * (마이그레이션 047 미실행) 빈 맵을 돌려준다 — 전부 "설정 없음 = ON"으로
 * 처리되어 실효 노출이 카탈로그 상태와 정확히 같아진다(= 오늘의 동작 그대로).
 * 목록을 비우는 쪽으로 실패하면 "편집샵이 전부 사라졌다"로 보이므로, 여기서는
 * 카탈로그 상태로 열리는 쪽(fail open)이 맞다. */
async function loadWorkspaceShopSettings(workspaceId: string): Promise<Map<string, boolean>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return new Map();
  const { data, error } = await supabase
    .from("workspace_domestic_shop_settings")
    .select("source_id, enabled")
    .eq("workspace_id", workspaceId);
  if (error) {
    if (!isMissingTableError(error)) {
      console.warn("[domestic-price-source] 판매자별 설정 조회 실패:", error.message);
    }
    return new Map();
  }
  return new Map((data as { source_id: string; enabled: boolean }[]).map((r) => [r.source_id, r.enabled]));
}

/**
 * GLOBAL-MARKET ③-2 — 설정 화면 체크박스가 쓰는 판매자별 토글.
 *
 * domestic_price_sources.enabled는 절대 건드리지 않는다. 그게 이번 작업이
 * 고치는 버그 그 자체다 — 한 판매자의 선택이 카탈로그를 바꾸면 모두의 목록이
 * 같이 바뀐다. 여기서는 (workspace_id, source_id) PK 위에 upsert만 한다.
 */
export async function setWorkspaceDomesticShopEnabled(
  workspaceId: string,
  sourceId: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase가 설정되어 있지 않습니다." };
  const { error } = await supabase
    .from("workspace_domestic_shop_settings")
    .upsert(
      { workspace_id: workspaceId, source_id: sourceId, enabled, updated_at: new Date().toISOString() },
      { onConflict: "workspace_id,source_id" },
    );
  if (!error) return { ok: true };
  // 목록 조회와 달리 여기서는 조용히 넘어가지 않는다 — 저장이 안 됐는데
  // 성공으로 보이면 판매자는 껐다고 믿고 화면은 다시 켜진 상태로 돌아온다.
  if (isMissingTableError(error)) {
    return { ok: false, error: "편집샵 개인 설정 테이블이 아직 없습니다(마이그레이션 047 필요)." };
  }
  return { ok: false, error: error.message };
}

function parseShopUrl(raw: string): { url: string; domain: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (const candidate of [trimmed, `https://${trimmed}`]) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const domain = parsed.hostname.replace(/^www\./, "").toLowerCase();
      if (!domain) continue;
      return { url: parsed.toString(), domain };
    } catch {
      continue;
    }
  }
  return null;
}

export interface CreateDomesticPriceSourceInput {
  url: string;
  name?: string;
  categoryScope?: string[];
  priority?: DomesticSourcePriority;
  /** 대표님 지시(N-4.06 Track 1): "임의로 AUTO_SCRAPE로 확정하지 않는다" —
   * 실제 사이트 구조를 조사하기 전까지는 기본값을 MANUAL로 둔다(추정 금지 원칙,
   * 이 함수는 검증 없이 호출부가 준 값을 그대로 저장만 한다). */
  collectionStrategy?: DomesticSourceCollectionStrategy;
  /**
   * GOLF-01 축 A(CEO 지시, 2026-09-15) — **이 사이트를 추가한 판매자.**
   *
   * 이 인자가 없던 시절의 버그가 정확히 이것이다: 셀러 A가 추가한 사이트가
   * workspace_id 없이 공용 카탈로그에 들어가서 셀러 B·C의 목록에도 즉시
   * 나타났다(실측: source='USER' 국내 소스가 0행이라 아직 터지지 않았을 뿐).
   * 선택 인자로 두지 않는다 — 한 번만 빠뜨려도 전역 오염이 되살아난다.
   * 중앙 기본 카탈로그를 seed하는 길은 마이그레이션(SQL)뿐이고, 화면에서
   * 들어오는 추가는 언제나 임자가 있다.
   */
  workspaceId: string;
}

export async function createDomesticPriceSource(
  input: CreateDomesticPriceSourceInput,
): Promise<{ ok: true; source: DomesticPriceSource } | { ok: false; error: string }> {
  const parsed = parseShopUrl(input.url);
  if (!parsed) {
    return { ok: false, error: "올바른 URL이 아닙니다(http/https만 허용됩니다)." };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase가 설정되어 있지 않습니다." };

  // 중복 판정도 소유자 안에서 한다(051이 unique를 (소유자, domain)으로 바꾼
  // 것과 같은 범위). 전역으로 보면 셀러 B가 자기 목록에 보이지도 않는 도메인
  // 때문에 "이미 등록된 도메인입니다"를 받고 영문을 모른다.
  const { data: existing } = await supabase
    .from("domestic_price_sources")
    .select("id")
    .eq("domain", parsed.domain)
    .or(`workspace_id.is.null,workspace_id.eq.${input.workspaceId}`)
    .maybeSingle();
  if (existing) {
    return { ok: false, error: "이미 등록된 도메인입니다." };
  }

  const { data, error } = await supabase
    .from("domestic_price_sources")
    .insert({
      name: input.name?.trim() || parsed.domain,
      domain: parsed.domain,
      url: parsed.url,
      currency: "KRW",
      category_scope: input.categoryScope ?? [],
      priority: input.priority ?? "P2",
      collection_strategy: input.collectionStrategy ?? "MANUAL",
      status: "ACTIVE",
      source: "USER",
      enabled: true,
      workspace_id: input.workspaceId,
    })
    .select()
    .single();
  if (error) return { ok: false, error: error.message };
  // GLOBAL-MARKET ③-2 — 방금 만든 카탈로그 행에는 판매자 설정이 아직 없다.
  // "설정 행 없음 = ON"이므로 workspaceEnabled=true로 돌려준다(추가하자마자
  // 꺼진 것처럼 보이면 안 된다).
  return { ok: true, source: toSource(data as DomesticPriceSourceRow, true) };
}

/** GLOBAL-MARKET ③-2 — enabled가 여기서 빠졌다. 판매자별 ON/OFF는
 * setWorkspaceDomesticShopEnabled()만 쓴다 — 이 입력 타입에 enabled가 남아
 * 있으면 언젠가 누군가 그 경로로 카탈로그를 꺼서 모든 판매자의 목록에서
 * 편집샵이 사라진다(이번에 고치는 버그 그 자체). 타입에서 지워 구조적으로
 * 막는다. 나머지 필드(priority/collectionStrategy/status/categoryScope)는
 * 원래부터 공용 카탈로그 메타데이터라 그대로 둔다. */
export interface UpdateDomesticPriceSourceInput {
  priority?: DomesticSourcePriority;
  collectionStrategy?: DomesticSourceCollectionStrategy;
  status?: DomesticSourceStatus;
  categoryScope?: string[];
}

export async function updateDomesticPriceSource(
  id: string,
  input: UpdateDomesticPriceSourceInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase가 설정되어 있지 않습니다." };
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.collectionStrategy !== undefined) patch.collection_strategy = input.collectionStrategy;
  if (input.status !== undefined) patch.status = input.status;
  if (input.categoryScope !== undefined) patch.category_scope = input.categoryScope;
  const { error } = await supabase.from("domestic_price_sources").update(patch).eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** SYSTEM(조사 완료 후 seed된) 후보는 삭제하지 않는다 — 비활성화만 지원
 * (comparison_shops와 동일 원칙, deleteComparisonShop 참고). */
export async function deleteDomesticPriceSource(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase가 설정되어 있지 않습니다." };

  const { data: existing, error: fetchError } = await supabase
    .from("domestic_price_sources")
    .select("source")
    .eq("id", id)
    .maybeSingle();
  if (fetchError) return { ok: false, error: fetchError.message };
  if (!existing) return { ok: false, error: "Source를 찾을 수 없습니다." };
  if ((existing as { source: string }).source === "SYSTEM") {
    return { ok: false, error: "조사 완료 후보는 삭제할 수 없습니다 — 비활성화해주세요." };
  }

  const { error } = await supabase.from("domestic_price_sources").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** N-4.18-M STEP M-8(대표님 지시, 2026-08-26: "실제로 구분 가능한 상태만 추가.
 * 현재 구분할 수 없다면 새로운 status를 추측해서 만들지 않는다") — last_error_code/
 * last_error_message 컬럼은 마이그레이션 032부터 있었지만 이 함수가 한 번도
 * 값을 쓴 적이 없어(success: boolean만 받음) 항상 null이었다(Settings 화면의
 * "최근 오류" 표시가 계속 비어있던 이유). 지금 코드가 실제로 구분할 수 있는
 * 상태만 기록한다:
 *  - "OK": 검색이 성공하고 후보를 찾음
 *  - "NO_RESULT": 검색 요청 자체는 성공했지만 후보가 0건(에러 아님 — 검색은 됐다)
 *  - { code, message }: 검색 중 실제 예외 발생(현재 코드는 fetch 실패와 parser
 *    실패를 같은 try/catch로 묶어서 서로 구분 못 한다 — CEO가 예시로 든
 *    FETCH_FAILED/PARSER_EMPTY/SOURCE_BLOCKED/INVALID_URL로 세분화하려면 파서마다
 *    별도 에러 타입을 던지게 고쳐야 하는데, 이건 "모니터링 스프린트"의 범위를
 *    넘는 구조 변경이라 하지 않는다 — 대신 실제 예외 메시지를 그대로 저장해서
 *    최소한 "왜"는 사람이 읽을 수 있게 한다). */
export type DomesticSourceCheckOutcome = "OK" | "NO_RESULT" | { code: string; message: string };

export async function recordDomesticSourceCheckAttempt(
  sourceId: string,
  outcome: DomesticSourceCheckOutcome,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { last_checked_at: now };
  if (outcome === "OK") {
    patch.last_success_at = now;
    patch.last_error_code = null;
    patch.last_error_message = null;
  } else if (outcome === "NO_RESULT") {
    patch.last_error_code = "NO_RESULT";
    patch.last_error_message = null;
  } else {
    patch.last_error_code = outcome.code;
    patch.last_error_message = outcome.message;
  }
  const { error } = await supabase.from("domestic_price_sources").update(patch).eq("id", sourceId);
  if (error) console.warn("[domestic-price-source] 확인 시각 갱신 실패:", error.message);
}

/**
 * 🔵🔵 TRUST-01D · 01D-R1 — **국내 시장가 자격**(CPO 결정 A·B · 2026-12-13 / fail-closed 통일 2026-12-14).
 *
 * 🔴 국내 시장가 = **등록부에서 확인된 국내 판매처의 실제 판매가격** 이다. 다음 중 하나라도
 *    참이면 그 가격은 국내 시장가 후보가 될 수 없다(OR):
 *      ⒜ 등록부에서 판매처를 확인할 수 없다(미등록 · 등록부 조회 실패)
 *      ⒝ `seller_type = GLOBAL`  ⒞ `source_type = GLOBAL`  ⒟ 등록부 `enabled = false`
 *    ⒝⒞ 를 둘 다 본다 — 지금 데이터에선 두 칸이 같이 움직이지만 등록부는 바뀔 수 있다.
 * 🔴🔴 **영속 링크와 일시 후보가 «같은» 판정 함수를 쓴다**(`judgeDomesticMarketEligibility`).
 *    두 경로가 찾는 «키» 만 다르다 — 링크는 `source_id`, 일시 후보는 도메인.
 *    01D 1차 구현은 일시 후보에서 미등록 도메인을 통과시켰다(fail-open) — CPO 가 반려했다.
 * 🔴 이것은 **집계 자격** 이지 상품 상태가 아니다. 비활성 판매처 ≠ 상품 삭제·품절.
 *    가격 관측·원가·해외 공식몰 가격·Identity·aggregation_basis 는 **읽지도 고치지도 않는다**.
 */
export function isDomesticMarketEligibleSource(
  row: { seller_type?: string | null; source_type?: string | null; enabled?: boolean | null } | null | undefined,
): boolean {
  return row != null && domesticMarketIneligibility(row) === null;
}

/** 한 등록부 행의 부적격 사유(없으면 null). 🔴 두 GLOBAL 칸은 OR 다. */
function domesticMarketIneligibility(row: {
  seller_type?: string | null;
  source_type?: string | null;
  enabled?: boolean | null;
}): "GLOBAL" | "DISABLED" | null {
  if (row.seller_type === "GLOBAL" || row.source_type === "GLOBAL") return "GLOBAL";
  if (row.enabled === false) return "DISABLED";
  return null;
}

export type DomesticMarketEligibility =
  | "ELIGIBLE"
  /** 등록부를 읽지 못했다(클라이언트 없음·조회 오류) — 🔴 국내 판매처로 취급하지 않는다. */
  | "REGISTRY_UNAVAILABLE"
  /** 등록부는 읽었는데 그 판매처 행이 없다 — 🔴 국내 판매처로 승격하지 않는다. */
  | "NOT_REGISTERED"
  | "GLOBAL"
  | "DISABLED";

export interface DomesticSourceRegistryRow {
  id: string;
  domain: string | null;
  seller_type?: string | null;
  source_type?: string | null;
  enabled?: boolean | null;
}

export interface DomesticSourceEligibility {
  /** 🔴 등록부를 실제로 읽었는가. false 면 **모든** 판매처가 `REGISTRY_UNAVAILABLE` 이다. */
  available: boolean;
  /** 등록부 id → 행. 영속 링크(`source_id`)가 이 키로 찾는다. */
  byId: Map<string, DomesticSourceRegistryRow>;
  /** 정규화 도메인 → 그 도메인의 등록부 행 전부. 일시 후보가 이 키로 찾는다. */
  byDomain: Map<string, DomesticSourceRegistryRow[]>;
}

/** 도메인 비교용 — 소문자 · 앞뒤 공백 · 선행 `www.` 만 뗀다(그 외 변형 0). */
export function normalizeSourceDomain(domain: string | null | undefined): string {
  return (domain ?? "").trim().toLowerCase().replace(/^www\./, "");
}

export function buildDomesticSourceEligibility(
  rows: readonly DomesticSourceRegistryRow[],
  available = true,
): DomesticSourceEligibility {
  const byId = new Map<string, DomesticSourceRegistryRow>();
  const byDomain = new Map<string, DomesticSourceRegistryRow[]>();
  for (const row of rows) {
    byId.set(row.id, row);
    const d = normalizeSourceDomain(row.domain);
    if (d) byDomain.set(d, [...(byDomain.get(d) ?? []), row]);
  }
  return { available, byId, byDomain };
}

/**
 * 🔴🔴 **두 경로의 유일한 판정 함수** — 찾은 등록부 행들로 자격을 정한다.
 *    한 도메인에 행이 여럿이면 **하나라도** 부적격이면 부적격이다(GLOBAL 이 DISABLED 보다 앞).
 */
export function judgeDomesticMarketEligibility(
  eligibility: DomesticSourceEligibility,
  rows: readonly DomesticSourceRegistryRow[],
): DomesticMarketEligibility {
  if (!eligibility.available) return "REGISTRY_UNAVAILABLE";
  if (rows.length === 0) return "NOT_REGISTERED";
  const reasons = rows.map(domesticMarketIneligibility);
  if (reasons.includes("GLOBAL")) return "GLOBAL";
  if (reasons.includes("DISABLED")) return "DISABLED";
  return "ELIGIBLE";
}

/** 영속 링크 — `source_id` 로 등록부 행을 찾는다. */
export function judgeLinkSourceDomesticMarketEligibility(
  eligibility: DomesticSourceEligibility,
  sourceId: string | null | undefined,
): DomesticMarketEligibility {
  const row = sourceId != null ? eligibility.byId.get(sourceId) : undefined;
  return judgeDomesticMarketEligibility(eligibility, row ? [row] : []);
}

/** 일시 후보 — 도메인으로 등록부 행을 찾는다. 🔴 미등록 도메인은 `NOT_REGISTERED`(제외). */
export function judgeTransientDomainDomesticMarketEligibility(
  eligibility: DomesticSourceEligibility,
  domain: string | null | undefined,
): DomesticMarketEligibility {
  const d = normalizeSourceDomain(domain);
  return judgeDomesticMarketEligibility(eligibility, d ? (eligibility.byDomain.get(d) ?? []) : []);
}

/** 등록부 전 행을 한 번 읽는다(읽기 전용). 🔴 실패하면 `available=false` — 전부 제외된다. */
export async function loadDomesticSourceEligibility(): Promise<DomesticSourceEligibility> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return buildDomesticSourceEligibility([], false);
  const { data, error } = await supabase
    .from("domestic_price_sources")
    .select("id, domain, seller_type, source_type, enabled");
  if (error || !data) {
    console.warn("[domestic-price-source] 국내 시장가 자격 조회 실패:", error?.message ?? "no data");
    return buildDomesticSourceEligibility([], false);
  }
  return buildDomesticSourceEligibility(data as DomesticSourceRegistryRow[], true);
}
