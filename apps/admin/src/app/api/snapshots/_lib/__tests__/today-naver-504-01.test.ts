import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 🔵 TODAY-NAVER-504-01 — `/today` 목록이 Naver 토큰 지연(20초 × 상품 수)으로 120초를 넘겨 504 가 나던 장애.
 * 세션이 ① 토큰 1회 ② 실패 공유 ③ 요청 전체 시간 상한 을 지키는지 가짜 시계로 잰다.
 */
vi.mock("../../../naver/_lib/env", () => ({ getNaverCredentials: async () => null }));
vi.mock("../../../naver/_lib/client", () => ({ issueNaverAccessToken: async () => ({ ok: false, step: "NETWORK_ERROR", message: "x" }) }));
vi.mock("../../../naver/_lib/resolve-context", () => ({ resolveNaverContext: async () => ({ status: "NOT_CONFIGURED", message: "x" }) }));

const { createNaverReadinessSession, NAVER_READINESS_BUDGET_STEP, NAVER_READINESS_BUDGET_MS } = await import("../naver-readiness-session");

const CREDS = { clientId: "id", clientSecret: "secret" } as never;
const PARAMS = { categoryId: null, countryOfOrigin: null, brand: "b", detailOverride: null };
const OK = { status: "OK" } as never;
const TOKEN_MS = 20_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** 운영 라우트와 같은 모양 — 상품 N개를 3개씩 묶어 차례로 처리한다. */
async function runLikeRoute(session: ReturnType<typeof createNaverReadinessSession>, n: number) {
  const out: unknown[] = [];
  for (let i = 0; i < n; i += 3) {
    const chunk = Array.from({ length: Math.min(3, n - i) }, () => session.resolve(PARAMS));
    out.push(...(await Promise.all(chunk)));
  }
  return out;
}

describe("Naver 목록 세션", () => {
  it("N-1 정상 — 토큰은 «한 번» 발급되고 20개 상품이 같은 토큰으로 기존 조회를 그대로 한다", async () => {
    const issue = vi.fn(async () => ({ ok: true as const, accessToken: "tok", expiresIn: 3600, raw: null }));
    const resolveContext = vi.fn(async (p: { accessToken?: string }) => ({ ...(OK as object), token: p.accessToken }) as never);
    const s = createNaverReadinessSession({ credentials: async () => CREDS, issue, resolveContext });
    const res = await runLikeRoute(s, 20);
    expect(issue).toHaveBeenCalledTimes(1);
    expect(resolveContext).toHaveBeenCalledTimes(20);
    expect(res.every((r) => (r as { status: string; token: string }).status === "OK" && (r as { token: string }).token === "tok")).toBe(true);
  });

  it("N-2 🔴 토큰이 20초 뒤 실패 — 20개 상품 전체가 «20초» 안에 끝나고 모두 같은 실패(성공 위장 0)", async () => {
    const issue = vi.fn(
      () => new Promise<never>((r) => setTimeout(() => r({ ok: false, step: "NETWORK_ERROR", message: "The operation was aborted due to timeout" } as never), TOKEN_MS)),
    );
    const resolveContext = vi.fn();
    const s = createNaverReadinessSession({ credentials: async () => CREDS, issue, resolveContext });
    const t0 = Date.now();
    const p = runLikeRoute(s, 20);
    await vi.advanceTimersByTimeAsync(TOKEN_MS);
    const res = (await p) as Array<{ status: string; debug?: { step: string } }>;
    expect(Date.now() - t0).toBeLessThanOrEqual(TOKEN_MS);
    expect(issue).toHaveBeenCalledTimes(1);
    expect(resolveContext).not.toHaveBeenCalled();
    expect(res).toHaveLength(20);
    expect(res.every((r) => r.status === "AUTH_FAILED" && r.debug?.step === "NETWORK_ERROR")).toBe(true);
  });

  it("N-3 인증 정보 없음 → NOT_CONFIGURED 그대로 · 발급 시도 0", async () => {
    const issue = vi.fn();
    const s = createNaverReadinessSession({ credentials: async () => null, issue, resolveContext: vi.fn() });
    const res = (await runLikeRoute(s, 4)) as Array<{ status: string }>;
    expect(issue).not.toHaveBeenCalled();
    expect(res.every((r) => r.status === "NOT_CONFIGURED")).toBe(true);
  });

  it("N-4 🔴 조회가 멈추면 요청 전체 상한에서 «확인 불가» 로 끝난다(무한 대기 0)", async () => {
    const issue = vi.fn(async () => ({ ok: true as const, accessToken: "tok", expiresIn: 3600, raw: null }));
    const resolveContext = vi.fn(() => new Promise<never>(() => {}));
    const s = createNaverReadinessSession({ credentials: async () => CREDS, issue, resolveContext, budgetMs: 60_000 });
    const p = runLikeRoute(s, 20);
    await vi.advanceTimersByTimeAsync(60_000);
    const res = (await p) as Array<{ status: string; debug?: { step: string } }>;
    expect(res).toHaveLength(20);
    expect(res.every((r) => r.status === "AUTH_FAILED" && r.debug?.step === NAVER_READINESS_BUDGET_STEP)).toBe(true);
  });

  it("N-5 상한이 지난 뒤 들어온 상품은 Naver 를 부르지 않는다", async () => {
    let t = 0;
    const issue = vi.fn();
    const s = createNaverReadinessSession({ credentials: async () => CREDS, issue, resolveContext: vi.fn(), budgetMs: 1_000, now: () => t });
    t = 1_001;
    const r = (await s.resolve(PARAMS)) as { status: string; debug?: { step: string } };
    expect(r.debug?.step).toBe(NAVER_READINESS_BUDGET_STEP);
    expect(issue).not.toHaveBeenCalled();
  });

  it("N-6 상한은 함수 제한(120초)보다 충분히 작다", () => {
    expect(NAVER_READINESS_BUDGET_MS).toBeLessThanOrEqual(60_000);
  });
});

describe("배선 — 목록 라우트가 세션 하나를 모든 상품에 넘긴다", () => {
  const SRC = (p: string) =>
    readFileSync(resolve(__dirname, "../../../../..", p), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
  it("N-7 라우트는 루프 «밖» 에서 세션을 한 번 만들고 각 상품에 넘긴다", () => {
    const s = SRC("app/api/dashboard/readiness/route.ts");
    const made = s.indexOf("const naverSession = createNaverReadinessSession();");
    const loop = s.indexOf("for (let i = 0; i < snapshots.length; i += concurrency)");
    expect(made).toBeGreaterThan(-1);
    expect(made).toBeLessThan(loop);
    expect(s).toMatch(/rates,\s*naverSession,\s*\)/);
  });
  it("N-8 🔴 스마트스토어 준비도는 세션이 있으면 세션을 거치고, 실패는 기존 «확인 불가» 분기로 간다", () => {
    const s = SRC("app/api/snapshots/_lib/compute-readiness.ts");
    expect(s).toMatch(/naverSession \? await naverSession\.resolve\(contextParams\) : await resolveNaverContext\(contextParams\)/);
    expect(s).toMatch(/computeSmartstoreReadiness\(product, category, registered, detailOverride, naverSession\)/);
    expect(s).toMatch(/if \(context\.status !== "OK"\) \{[\s\S]{0,200}state: "BLOCKED"/);
  });
});
