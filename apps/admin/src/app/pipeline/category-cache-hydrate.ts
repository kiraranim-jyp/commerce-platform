import { CATEGORY_RULES_VERSION, type CategoryCandidate } from "@commerce/category";
import type { CanonicalProduct } from "@commerce/shared";

/**
 * P-13C-2 STEP3-B-UI 버그수정(2026-09-01) — CommerceWorkspace의 쿠팡 탭 자동
 * 하이드레이트 effect 안에 있던 "캐시를 보고 무엇을 할지" 판단 로직을 순수
 * 함수로 뽑았다. React effect 안에 남아있으면 실제 버그(page.tsx가 fetch
 * 응답을 버려서 캐시가 계속 undefined였던 문제)와 이 판단 로직 자체의 버그를
 * 구분해서 테스트할 방법이 없었다 — 특히 CPO가 최우선으로 의심한
 * "READY + REJECT + candidates:[]를 캐시 없음으로 오판하는지"는 조건문
 * 순서만 봐서는 확신할 수 없어 직접 실행해서 검증해야 했다.
 */
export type CategoryCacheHydrateAction =
  | {
      kind: "hydrate";
      candidates: CategoryCandidate[];
      resolverDecision: { decision: "AUTO_SELECT" | "RECOMMEND" | "REJECT"; score: number } | null;
      traceLine: string;
    }
  | { kind: "pending"; traceLine: string }
  | { kind: "failed"; traceLine: string }
  | { kind: "fetch" }
  | { kind: "waiting" };

/**
 * P-13C-2 NEXT Sprint 2(CPO 지시, 2026-09-01) — `priming`이 true면 캐시가
 * 아직 `undefined`인지 "정말 없음"인지 알 수 없는 상태다(page.tsx의 백그라운드
 * 확보 요청이 아직 안 끝남). 이때 "fetch"로 오판해서 실 API를 부르면, 곧
 * 도착할 캐시를 무시하고 중복 호출을 만든다 — 실제로 이렇게 재현됐다
 * (STEP3-B-UI 1차 수정만으로는 못 닫힌 잔여 레이스). `waiting`은 아무 것도
 * 하지 않고 다음 렌더(priming이 false로 바뀌는 시점)를 기다리라는 신호다.
 */
export function resolveCategoryCacheAction(
  cache: CanonicalProduct["categoryRecommendationCache"] | undefined,
  priming?: boolean,
): CategoryCacheHydrateAction {
  if (priming) {
    return { kind: "waiting" };
  }
  /** 🔵 CATEGORY-QUALITY-02 — 이전 규칙으로 만든 추천은 쓰지 않고 새 규칙으로 다시 추천한다. */
  if (cache && cache.rulesVersion !== CATEGORY_RULES_VERSION) {
    return { kind: "fetch" };
  }
  if (cache?.status === "READY") {
    return {
      kind: "hydrate",
      candidates: (cache.candidates ?? []).map((c) => ({
        id: String(c.categoryCode),
        name: c.categoryName,
        path: c.path && c.path.length > 0 ? c.path : [c.categoryName],
        hierarchy: c.hierarchy,
        platform: "coupang",
        confidence: c.score / 100,
        reason: cache.evidence ?? [],
        source: "ai",
        isVerifiedPlatformCode: c.metaVerified === true,
      })),
      resolverDecision: cache.resolverDecision ? { decision: cache.resolverDecision, score: cache.similarityScore ?? 0 } : null,
      traceLine: "→ 사전 확보된 추천 결과를 재사용합니다(외부 API 재호출 없음).",
    };
  }
  if (cache?.status === "PENDING") {
    return { kind: "pending", traceLine: "→ 추천 결과를 확보하는 중입니다..." };
  }
  /* 🔵 CATEGORY-CACHE-NETWORK-01 — 사전 조회가 연결 실패로 끝났으면 탭에 들어올 때 한 번
     다시 묻는다(탭 진입당 1회 · autoFetchedForRef 가 반복을 막는다). 연결 문제가 아닌
     실패는 지금처럼 셀러 검색으로 넘긴다. */
  if (cache?.status === "FAILED" && /연결|네트워크|network|timeout|fetch failed/i.test(cache.failureReason ?? "")) {
    return { kind: "fetch" };
  }
  if (cache?.status === "FAILED") {
    return {
      kind: "failed",
      traceLine: `→ 사전 확보 실패: ${cache.failureReason ?? "알 수 없는 오류"} — 아래에서 직접 검색해 주세요.`,
    };
  }
  return { kind: "fetch" };
}
