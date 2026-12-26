import type { AsyncLocalStorage } from "node:async_hooks";

/**
 * 🔵 MI-ORIGIN-REQUEST-BOUND-01(CPO 2026-12-26) — **실제 HTTP 시도 수** 를 세고 상한에서 막는 «요청 범위» 예산.
 *
 * 왜 필요한가: 원본가 재확인 한 번이 «함수 호출» 몇 번이 아니라 **HTTP 요청 수십 번** 을 만든다
 *   (상품 정보 + 스토어 정보 + 시장별 조회 + 429 재요청 + 우회 경로 + 헤더 초과 재요청 + 리다이렉트 홉).
 *   승인 상한은 «실제 outbound HTTP 시도» 기준이라 함수 호출을 세서는 지킬 수 없다.
 *
 * 🟢 **범위가 열려 있을 때만** 동작한다(`runWithOutboundBudget` 안에서만).
 *    범위 밖의 모든 요청 — 일반 수집 · `/check` · 등록 · 재고 확인 — 은 **한 글자도 바뀌지 않는다**.
 * 🔴 범위 안에서는:
 *   ① 실제 `fetch` 직전에 1회를 센다(리다이렉트 홉도 각각 1회 · 실패해도 1회)
 *   ② 상한에 닿으면 **요청을 보내지 않고** `OutboundBudgetExceededError` 를 던진다
 *   ③ 429 재요청 · 우회 경로(직접 스택) 재요청 · 헤더 초과 재요청을 **하지 않는다**(호출부가 범위를 보고 끈다)
 *   ④ 같은 범위 안의 같은 키(예: 스토어 정보 `origin`)는 한 번만 요청한다 — 범위가 끝나면 버린다
 * 🔴 범위는 `AsyncLocalStorage` 로 요청마다 따로 산다 — 동시에 도는 다른 요청과 숫자·캐시를 공유하지 않는다.
 */
export interface OutboundAttemptRecord {
  /** 요청 대상(호스트+경로 · 쿼리 제외). */
  target: string;
  /** 응답 상태. 연결 실패 등으로 응답이 없으면 null. */
  status: number | null;
}

export interface OutboundBudget {
  readonly limit: number;
  /** 실제로 보낸(보내려고 시도한) HTTP 요청 수. */
  attempts: number;
  /** 상한 때문에 보내지 않은 요청 수. */
  blocked: number;
  readonly records: OutboundAttemptRecord[];
  /** 범위 안 한정 메모(키 → 진행 중/완료된 결과). */
  readonly memo: Map<string, Promise<unknown>>;
}

export class OutboundBudgetExceededError extends Error {
  readonly code = "OUTBOUND_BUDGET_EXCEEDED";
  constructor(readonly limit: number, readonly target: string) {
    super(`outbound HTTP budget exceeded (limit ${limit})`);
    this.name = "OutboundBudgetExceededError";
  }
}

/**
 * 🔴 모듈 최상위에서 만들지 않는다 — 최상위 `new AsyncLocalStorage()` 는 부수효과라 번들러가 이 모듈을
 *    떼어 내지 못하고, 클라이언트 번들이 `node:async_hooks` 를 요구하게 된다(Preview 빌드 실패 실측).
 */
let budgetStoreInstance: AsyncLocalStorage<OutboundBudget> | undefined;
function budgetStore(): AsyncLocalStorage<OutboundBudget> {
  if (budgetStoreInstance) return budgetStoreInstance;
  /**
   * 🔴 정적 import 를 두지 않는다 — `node:async_hooks` 는 브라우저 대체가 없어 클라이언트 번들 그래프에 닿기만 해도
   *    빌드가 실패한다(Preview 실측 2회). 서버 런타임(Node 24.x)에서 내장 모듈을 직접 받는다.
   * 🔴 받지 못하면 조용히 예산 없이 돌지 않고 **던진다** — 상한 없는 요청보다 요청 0 이 안전하다.
   */
  const mod = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process?.getBuiltinModule?.("node:async_hooks") as
    | { AsyncLocalStorage: new <T>() => AsyncLocalStorage<T> }
    | undefined;
  if (!mod?.AsyncLocalStorage) throw new Error("outbound budget requires node:async_hooks (server runtime)");
  budgetStoreInstance = new mod.AsyncLocalStorage<OutboundBudget>();
  return budgetStoreInstance;
}

export function createOutboundBudget(limit: number): OutboundBudget {
  if (!Number.isInteger(limit) || limit < 0) throw new Error("outbound budget limit must be a non-negative integer");
  return { limit, attempts: 0, blocked: 0, records: [], memo: new Map() };
}

export function runWithOutboundBudget<T>(budget: OutboundBudget, fn: () => Promise<T>): Promise<T> {
  return budgetStore().run(budget, fn);
}

export function currentOutboundBudget(): OutboundBudget | undefined {
  /** 범위가 한 번도 열리지 않았으면 저장소를 만들 필요가 없다 — 일반 경로는 내장 모듈을 건드리지 않는다. */
  return budgetStoreInstance?.getStore();
}

export function remainingOutboundAttempts(budget: OutboundBudget): number {
  return Math.max(0, budget.limit - budget.attempts);
}

function targetLabel(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`;
  } catch {
    return "(unparsed)";
  }
}

/**
 * 실제 요청 직전에 부른다. 범위 밖이면 아무것도 하지 않는다(null).
 * 범위 안이면 1회를 세고 기록 칸을 돌려준다 — 상한이면 세지 않고 던진다.
 */
export function chargeOutboundAttempt(url: string): OutboundAttemptRecord | null {
  const budget = budgetStoreInstance?.getStore();
  if (!budget) return null;
  if (budget.attempts >= budget.limit) {
    budget.blocked += 1;
    throw new OutboundBudgetExceededError(budget.limit, targetLabel(url));
  }
  budget.attempts += 1;
  const record: OutboundAttemptRecord = { target: targetLabel(url), status: null };
  budget.records.push(record);
  return record;
}

/** 범위 안이면 같은 키를 한 번만 실행한다. 범위 밖이면 매번 그대로 실행한다(기존 동작). */
export function memoizeInOutboundBudget<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const budget = budgetStoreInstance?.getStore();
  if (!budget) return fn();
  const hit = budget.memo.get(key);
  if (hit) return hit as Promise<T>;
  const p = fn();
  budget.memo.set(key, p);
  return p;
}
