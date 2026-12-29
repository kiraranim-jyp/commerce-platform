import { getNaverCredentials } from "../../naver/_lib/env";
import { issueNaverAccessToken } from "../../naver/_lib/client";
import { resolveNaverContext, type NaverResolveResult } from "../../naver/_lib/resolve-context";

/**
 * 🔵 TODAY-NAVER-504-01(CPO 긴급 지시 2026-12-29) — `/today` 목록 한 번에 Naver 를 «한 번» 인증한다.
 *
 * 장애(Production 실측) — 외부 연결 프록시가 응답을 늦게 주자 Naver 토큰 발급이 20초 제한에 걸렸다
 * (`AUTH_FAILED · NETWORK_ERROR`). 목록 API 는 상품마다 토큰을 «새로» 발급했으므로
 *   20개 상품 ÷ 동시 3개 = 7회차 × 20초 ≥ 140초  ⟹  함수 제한 120초 초과 → 504 → 목록 전체가 안 뜬다.
 *
 * 🟢 고친 것 — 요청 하나에서
 *   ① 토큰은 한 번만 발급하고 모든 상품이 같이 쓴다(정상일 때도 Naver 인증 호출 20 → 1)
 *   ② 발급이 실패하면 남은 상품은 기다리지 않고 «같은 실패» 를 받는다(20초 × N 누적 제거)
 *   ③ 요청 전체의 Naver 확인 시간에 상한을 둔다 — 넘으면 그 상품은 「확인 불가」(재시도 가능)
 * 🔴 성공을 지어내지 않는다 — 실패는 원래 경로와 같은 `NaverResolveResult` 실패 값이고,
 *    화면은 그것을 「네이버 서버 응답 확인 · 다시 시도」로 막는다(compute-readiness 의 기존 분기).
 * 🔴 재시도 0 · 병렬 증가 0 · 인증/프록시 우회 0 · 판매판단 값 변경 0(Naver 는 등록 준비 축이다).
 */
export const NAVER_READINESS_BUDGET_MS = 60_000;
export const NAVER_READINESS_BUDGET_STEP = "REQUEST_BUDGET_EXCEEDED";

export interface NaverReadinessSession {
  resolve(params: Omit<Parameters<typeof resolveNaverContext>[0], "accessToken">): Promise<NaverResolveResult>;
}

type TokenOutcome = { ok: true; accessToken: string } | { ok: false; result: NaverResolveResult };

export function createNaverReadinessSession(options?: {
  budgetMs?: number;
  now?: () => number;
  credentials?: typeof getNaverCredentials;
  issue?: typeof issueNaverAccessToken;
  resolveContext?: typeof resolveNaverContext;
}): NaverReadinessSession {
  const now = options?.now ?? Date.now;
  const credentials = options?.credentials ?? getNaverCredentials;
  const issue = options?.issue ?? issueNaverAccessToken;
  const resolveContext = options?.resolveContext ?? resolveNaverContext;
  const deadline = now() + (options?.budgetMs ?? NAVER_READINESS_BUDGET_MS);
  const budgetExceeded: NaverResolveResult = {
    status: "AUTH_FAILED",
    message: "네이버 확인 시간이 초과되었습니다 — 잠시 후 다시 시도해 주세요.",
    debug: { step: NAVER_READINESS_BUDGET_STEP },
  };

  let tokenOnce: Promise<TokenOutcome> | null = null;
  const token = () =>
    (tokenOnce ??= (async (): Promise<TokenOutcome> => {
      const creds = await credentials();
      if (!creds) return { ok: false, result: { status: "NOT_CONFIGURED", message: "네이버 인증 정보가 설정되어 있지 않습니다." } };
      const t = await issue(creds);
      return t.ok
        ? { ok: true, accessToken: t.accessToken }
        : { ok: false, result: { status: "AUTH_FAILED", message: t.message, debug: { step: t.step } } };
    })());

  return {
    async resolve(params) {
      const remaining = deadline - now();
      if (remaining <= 0) return budgetExceeded;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const capped = new Promise<NaverResolveResult>((r) => {
        timer = setTimeout(() => r(budgetExceeded), remaining);
      });
      const work = (async (): Promise<NaverResolveResult> => {
        const t = await token();
        if (!t.ok) return t.result;
        return resolveContext({ ...params, accessToken: t.accessToken });
      })();
      try {
        return await Promise.race([work, capped]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
