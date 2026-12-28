/**
 * 🔵 READONLY-VERIFY-01(CPO 승인 범위 · P0 Production 읽기 전용 검증) — `?verify=readonly`.
 *
 * /today 와 그 화면이 부르는 대시보드 API 는 평소 «조회 중에» 캐시를 저장한다
 *   ⒜ 실시간 환율 → `exchange_rates`   ⒝ 검색 관심도 → `market_signal_cache`
 * 이 표시가 있으면 계산은 그대로 하고 «저장만» 건너뛴다. 표시가 없으면 동작이 한 글자도 바뀌지 않는다.
 * 🔴 판정·후보·가격 관측·열람 시각에는 닿지 않는다(그 경로는 원래 쓰기가 없다 — 대시보드는 getSnapshotRaw).
 */
export const READONLY_VERIFY_PARAM = "verify";
export const READONLY_VERIFY_VALUE = "readonly";

export function isReadonlyVerify(request: Request): boolean {
  try {
    return new URL(request.url).searchParams.get(READONLY_VERIFY_PARAM) === READONLY_VERIFY_VALUE;
  } catch {
    return false;
  }
}

/** 화면이 자기 주소에 표시가 있으면 API 호출에도 같은 표시를 붙인다. */
export function withReadonlyVerify(apiPath: string, pageSearch: string): string {
  const on = new URLSearchParams(pageSearch).get(READONLY_VERIFY_PARAM) === READONLY_VERIFY_VALUE;
  if (!on) return apiPath;
  return `${apiPath}${apiPath.includes("?") ? "&" : "?"}${READONLY_VERIFY_PARAM}=${READONLY_VERIFY_VALUE}`;
}
