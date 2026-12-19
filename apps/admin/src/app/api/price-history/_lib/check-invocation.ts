/**
 * 🔵 KIDS MI SPRINT 12 — `/api/price-history/check` 를 «누가» 불렀는지와 유료 검색 허용 여부.
 *
 * 🔴🔴 CPO 결정(2026-12-17) — `/today` 일괄 확인에서는 **유료 Apify 웹 검색을 실행하지 않는다.**
 *    상품 수만큼 과금이 곱해지고(캐시 0 · 당일 가드 0) 그 비용에 대한 승인 기록이 없다.
 * 🟢 유지 — 개별 상품 분석 자동 1회 · 「지금 확인」 · 해외 등록부 · 국내 목록 탐색 · 판정 · 가격 집계.
 *
 * 🔴 **차단은 «명시한 호출자만» 이다(opt-out).** 태그가 없거나 모르는 값이면 기존 동작(검색 실행) 그대로다
 *    ⟹ 다른 호출 경로가 우발적으로 검색을 잃지 않는다.
 * 🔴 이 파일은 클라이언트(`today/page.tsx`)도 import 한다 — 서버 의존성을 넣지 않는다.
 */
export const BULK_RECHECK_INVOCATION = "BULK_RECHECK" as const;

export function isPaidWebSearchAllowed(invocation: unknown): boolean {
  return invocation !== BULK_RECHECK_INVOCATION;
}

/**
 * 🔵 검색을 «돌리지 않은» 이유 — `workspace.searchRun.searchSkipReason` 에 **새 기록부터** 남긴다.
 *
 * 🔴 `NO_QUERY_MATERIAL` — 웹 검색 풀의 내부 사유 `NO_MODEL_CODE` 를 «저장할 때» 실제 조건에 맞는 이름으로 쓴다.
 *    실제 조건은 「브랜드·품번·디자인어·사실 **전부** 없음」이다(`query-planner.ts` — 품번만 없으면 질의는 만들어진다).
 *    🔴 내부 enum 은 바꾸지 않는다(기존 계약 · 테스트가 그 값을 본다).
 * 🔴 과거 기록에는 이 칸이 없다 — 소급하지 않는다. 칸이 없으면 「미기록」이다(0 이 아니다).
 */
export type SearchSkipReason = "DISABLED_FOR_BULK_RECHECK" | "NO_QUERY_MATERIAL" | "NOT_CONFIGURED";

export function resolveSearchSkipReason(input: {
  paidWebSearchAllowed: boolean;
  poolSkipped: string | null | undefined;
}): SearchSkipReason | null {
  if (!input.paidWebSearchAllowed) return "DISABLED_FOR_BULK_RECHECK";
  if (input.poolSkipped === "NO_MODEL_CODE") return "NO_QUERY_MATERIAL";
  if (input.poolSkipped === "NOT_CONFIGURED") return "NOT_CONFIGURED";
  return null;
}
