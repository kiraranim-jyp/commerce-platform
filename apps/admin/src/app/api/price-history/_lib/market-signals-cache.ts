import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { fetchNaverSearchTrendRatio, type SearchTrendStatus } from "@commerce/crawler";
import { isSearchInterestCacheFresh, type SearchInterestCacheValue } from "./market-signals-cache-policy";

/**
 * P-29 Sprint 7(CPO 지시, 2026-09-03) — Naver DataLab 검색어트렌드는 월
 * 50,000회 무료 한도가 있는 외부 API다(대표님 앱 발급, Vercel env 등록).
 * Vercel 서버리스 함수는 요청마다 새 프로세스라 인메모리 캐시가 불가능하므로,
 * 브랜드 단위로 market_signal_cache 테이블(마이그레이션 042)에 캐싱해서
 * "같은 브랜드 상품을 반복 조회해도 API를 매번 새로 부르지 않는다."
 *
 * CEO API 비용/호출량 보호 정책(2026-09-03) 준수:
 * - 실패 시 재시도하지 않는다(fetchNaverSearchTrendRatio 자체가 1회 시도,
 *   여기서도 재시도 로직을 추가하지 않는다).
 * - 캐시가 있으면(TTL 이내) 절대 API를 다시 부르지 않는다 — 상품 1건 조회
 *   과정에서 이 함수가 여러 번 불려도(브랜드가 같으면) 실제 API 호출은
 *   TTL 만료 전까지 0회다.
 * - 테이블이 없거나(마이그레이션 전) DB 오류가 나면 API를 부르지 않고
 *   조용히 null을 반환한다(호출량을 함부로 늘리지 않는다 — "확인 불가"로
 *   처리, 에러로 전체 요청을 막지 않는다).
 */
export function normalizeBrandKey(brand: string): string {
  return brand.trim().toLowerCase();
}

export interface SearchInterestResult {
  /** OK일 때만 숫자 — 실패/데이터없음은 항상 null("낮음 0"과 구분). */
  ratio: number | null;
  status: SearchTrendStatus;
}

interface CacheRow {
  cache_key: string;
  value_json: SearchInterestCacheValue;
  fetched_at: string;
}

/**
 * PHASE 0 §4(CPO 지시, 2026-09-09) — 로그에 남기는 것은 자격증명 "값"이 아니라
 * "어느 체계의 키를 골랐는가"다. NONE은 키가 하나도 없어 외부 호출 자체를
 * 하지 않은 경우이므로 resolve 결과에는 담기지 않고 호출부에서만 쓴다.
 */
/** NAVER-PHASE0-AUTH-FIX(2026-09-10) — 실증 후 후보가 하나로 줄었다.
 * 이전에는 API_HUB/DATALAB_FALLBACK 중 어느 쪽을 골랐는지가 401 원인 추적의
 * 핵심 단서였는데, 이제 정답이 확정돼 고를 것이 없다. 그래도 로그 필드는
 * 남겨둔다 — "자격증명을 못 찾음(NONE)"과 "찾았음(DATALAB)"은 여전히 다른
 * 상태이고, 그 구분이 무음이면 배포 실패와 env 누락을 가려낼 수 없다. */
export type SearchTrendCredentialSource = "DATALAB" | "NONE";

export interface ResolvedSearchTrendCredentials {
  clientId: string;
  clientSecret: string;
  /** 값 노출 없이 "공백/개행이 섞여 있었다"만 알리기 위한 플래그. */
  idTrimmed: boolean;
  secretTrimmed: boolean;
  /** 로그·NO-GO 원인분류(§12 ①)용. key-id 헤더에 넣은 값의 출처 기준이다. */
  source: Exclude<SearchTrendCredentialSource, "NONE">;
  /**
   * id와 secret이 서로 다른 체계에서 왔다. 두 키는 발급처가 다른 별개 체계라
   * 짝이 섞이면 인증은 반드시 실패한다 — 이 조합 자체는 허용하되(설정 실수
   * 구제, search-trend-credentials.test.ts에서 고정) 401의 원인이 자격증명
   * 유효성이 아니라 "반쪽 설정"임을 로그만 보고 가려낼 수 있게 표시한다.
   */
  mixedPair: boolean;
}

/**
 * PHASE 0-B(CPO 지시, 2026-09-09) — NAVER API HUB 이관의 마지막 조각.
 *
 * NAVER-API-HUB-2에서 endpoint와 헤더 이름(X-NCP-APIGW-API-KEY-ID/KEY)은
 * API HUB로 옮겼는데, 그 헤더에 넣을 **값**은 여전히 구 개발자센터 DataLab
 * 자격증명(NAVER_DATALAB_CLIENT_ID/SECRET)에서 읽고 있었다. 두 키는 발급처가
 * 다른 별개 체계라 인증이 통과할 수 없다 — 계속 잡히지 않던 401(errorCode
 * 024 "NID AUTH Result Invalid")의 실제 원인이다. 그동안 헤더 이름, request
 * schema, 공백 혼입까지 의심했지만 값의 출처가 틀려 있었다.
 *
 * 그래서 API HUB 키를 **우선** 쓰고, 구 DataLab 키는 fallback으로만 남긴다.
 * fallback을 남기는 이유는 회귀 위험 제거다 — API HUB env가 어떤 환경에서
 * 비어 있어도 이전과 똑같이 동작할 뿐 새로 깨지지 않는다.
 *
 * env 객체를 인자로 받는 순수 함수인 이유는 process.env를 건드리지 않고
 * 우선순위를 테스트하기 위해서다. 반환값에 자격증명 **값**이 담기므로
 * 이 결과를 로그/에러 메시지에 넣지 않는다.
 */
export function resolveSearchTrendCredentials(
  env: Record<string, string | undefined>,
): ResolvedSearchTrendCredentials | null {
  // NAVER-PHASE0-AUTH-FIX(CPO 지시, 2026-09-10) — 네 조합을 Production에서
  // 각각 실제 호출해 가른 결과다. NAVER_DATALAB_CLIENT_ID + CLIENT_SECRET만
  // 200/OK/ratio를 돌려줬고, NAVER_API_ACCESS_KEY가 들어간 조합은 셋 다 401이었다
  // (교차 조합 포함). 즉 ACCESS_KEY/SECRET_KEY는 Search Trend의 자격증명이
  // 아니다 — 4d619fc가 그걸 우선하게 만든 것이 401의 직접 원인이었고, 그
  // 우선순위는 실증이 아니라 추정에 기대고 있었다.
  //
  // 그래서 폴백을 두지 않는다. 어느 쪽이 맞는지 이제 알기 때문에, 틀린 키로
  // 조용히 넘어가는 경로를 남겨두면 같은 401을 원인 모르게 되풀이할 뿐이다.
  const rawId = env.NAVER_DATALAB_CLIENT_ID;
  const rawSecret = env.NAVER_DATALAB_CLIENT_SECRET;
  const clientId = rawId?.trim();
  const clientSecret = rawSecret?.trim();
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    idTrimmed: rawId!.length !== clientId.length,
    secretTrimmed: rawSecret!.length !== clientSecret.length,
    source: "DATALAB",
    mixedPair: false,
  };
}

/** 외부 호출을 하지 않고 끝난 이유. "로그가 없다 = API 실패"로 오판할 수 없게
 * 무음 경로를 전부 없앤다(PHASE 0 §5). 값은 어떤 필드에도 담지 않는다. */
type NoCallReason = "EMPTY_BRAND" | "NO_SUPABASE" | "CACHE_HIT" | "NOT_CONFIGURED";

function logNoCall(
  brandKey: string,
  reason: NoCallReason,
  credentialSource: SearchTrendCredentialSource,
  extra?: Record<string, unknown>,
): void {
  console.log("[market-signals] search-trend 외부 호출 안 함", {
    brandKey,
    reason,
    credentialSource,
    ...extra,
  });
}

/** brand(정규화 키) 기준 검색 관심 상대지수를 상태와 함께 반환한다. 캐시가
 * 신선하면 DB만 읽고 API를 부르지 않는다 — DataLab 자격증명이 없으면(env
 * 미설정) 애초에 캐시 miss여도 API를 시도하지 않는다. */
/** 🔵 READONLY-VERIFY-01 — `persist:false` 면 캐시(`market_signal_cache`)에 저장하지 않는다(기본값 저장 · 반환값 동일). */
export async function getSearchInterestRatio(brand: string, options?: { persist?: boolean }): Promise<SearchInterestResult> {
  const brandKey = normalizeBrandKey(brand);
  if (!brandKey) {
    logNoCall(brandKey, "EMPTY_BRAND", "NONE");
    return { ratio: null, status: "NOT_CONFIGURED" };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    logNoCall(brandKey, "NO_SUPABASE", "NONE");
    return { ratio: null, status: "NOT_CONFIGURED" };
  }

  const { data: cached, error: readErr } = await supabase
    .from("market_signal_cache")
    .select("cache_key, value_json, fetched_at")
    .eq("signal_type", "SEARCH_INTEREST")
    .eq("cache_key", brandKey)
    .maybeSingle();

  if (!readErr && cached) {
    const row = cached as CacheRow;
    const age = Date.now() - new Date(row.fetched_at).getTime();
    if (isSearchInterestCacheFresh(row.value_json, age)) {
      // 캐시 HIT은 "API가 실패한 것"이 아니다. PHASE 0 실측에서 호출 로그가
      // 안 보일 때 배포 실패와 구분하려면 이 줄이 있어야 한다(§5).
      logNoCall(brandKey, "CACHE_HIT", "NONE", { cachedStatus: row.value_json.status ?? "OK" });
      return { ratio: row.value_json.ratio, status: row.value_json.status ?? "OK" };
    }
  }

  // Beta-P2(2026-09-04) — 실측에서 DataLab이 HTTP 401을 돌려줬다
  // (errorCode 024 "NID AUTH Result Invalid"). 헤더 이름/요청 형식은 Naver
  // OpenAPI 규격과 일치하므로, 남는 흔한 원인은 대시보드에서 값을 붙여넣을 때
  // 섞여 들어간 앞뒤 공백/개행이다. 값이 깨끗하면 아무 것도 바뀌지 않고,
  // 공백이 섞여 있었다면 그것만으로 인증이 통과한다 — 위험 없는 방어 조치다.
  const resolved = resolveSearchTrendCredentials(process.env);
  if (!resolved) {
    // §5 — 여기가 그동안 완전히 무음이던 경로다. env 미설정과 캐시 HIT가
    // 둘 다 "로그 없음"으로 보여서 NO-GO 원인을 가릴 수 없었다.
    logNoCall(brandKey, "NOT_CONFIGURED", "NONE");
    return { ratio: null, status: "NOT_CONFIGURED" };
  }
  const { clientId, clientSecret, idTrimmed, secretTrimmed, source, mixedPair } = resolved;

  // 값은 절대 남기지 않는다 — trim으로 길이가 변했는지(=공백 혼입 여부)만
  // 기록해서 다음 자연 호출 때 401 원인을 값 노출 없이 확정할 수 있게 한다.
  if (idTrimmed || secretTrimmed) {
    console.warn("[market-signals] DataLab 자격증명에 공백/개행이 포함돼 있었다(trim 적용)", {
      idTrimmed,
      secretTrimmed,
    });
  }

  const outcome = await fetchNaverSearchTrendRatio({ clientId, clientSecret }, brand);
  // CEO 호출량 보호 정책(2026-09-03) — 실제 외부 API 호출마다 로그를 남겨
  // 월 호출량을 나중에라도 Vercel 함수 로그에서 추적할 수 있게 한다.
  // P-30부터 status/httpStatus도 남긴다(ratio:null만으로는 원인 추적 불가).
  // PHASE 0 §4 — credentialSource는 "값"이 아니라 "출처"다. fallback이 조용히
  // 동작하면 "새 키가 틀림"과 "새 키가 아예 없음"이 로그상 구분되지 않아
  // GO/NO-GO를 판정할 수 없다(§12 ①이 이 필드로 갈린다).
  console.log("[market-signals] Naver DataLab search-trend 호출", {
    brandKey,
    credentialSource: source,
    mixedPair,
    status: outcome.status,
    httpStatus: outcome.httpStatus,
    ratio: outcome.ratio,
  });

  if (options?.persist === false) return { ratio: outcome.ratio, status: outcome.status };
  // 캐시 저장 실패(마이그레이션 전/DB 오류)는 조용히 무시 — 이번 요청
  // 결과는 그대로 반환하되, 다음 요청이 다시 API를 부르게 될 뿐 전체
  // 요청을 막지 않는다.
  await supabase
    .from("market_signal_cache")
    .upsert(
      {
        signal_type: "SEARCH_INTEREST",
        cache_key: brandKey,
        value_json: { ratio: outcome.ratio, keyword: brand, status: outcome.status },
        fetched_at: new Date().toISOString(),
      },
      { onConflict: "signal_type,cache_key" },
    )
    .then(
      () => undefined,
      () => undefined,
    );

  return { ratio: outcome.ratio, status: outcome.status };
}
