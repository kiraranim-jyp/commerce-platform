/**
 * 🔵 P1 E-2 — AI Search 시간 초과(2026-12-20)
 *
 * 운영 searchRun 실측: 12-19 실행 9건 중 4건이 `SearchTimeoutError`(우리 60초 절단).
 * 🔴 run-sync 엔드포인트는 우리가 끊어도 Apify 실행이 끝까지 돌아 **비용은 나가고 결과는 버려졌다.**
 * 🟢 비동기 실행 → 같은 실행 대기 → 예산 초과 시 abort + 부분 회수.
 *
 * 🔴 네트워크 0 — fetch 를 주입해 Apify 응답 모양만 흉내 낸다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { collectWebSearchUrls } from "../web-search-pool";

const identity = {
  brand: "Bobo Choses",
  productName: "Hug Hairy Monster T-Shirt",
  productType: null,
  genderAge: null,
  color: "Light Blue",
  size: null,
  season: null,
  productCode: "B226AC009",
  facts: [],
  sourceUrl: "https://example.com/p",
  sourceSite: null,
  sourceCountry: null,
  market: null,
} as never;

type Call = { method: string; path: string; query: URLSearchParams };
let calls: Call[];
let clock: number;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** 각 단계 응답을 시나리오로 정한다. 대기 요청은 시계를 waitForFinish 만큼 앞당긴다. */
function stub(opts: {
  statuses: string[];
  items: { organicResults: { url: string }[] }[];
  startStatus?: number;
}) {
  let i = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const u = new URL(input);
      const method = init?.method ?? "GET";
      calls.push({ method, path: u.pathname, query: u.searchParams });
      const wait = Number(u.searchParams.get("waitForFinish") ?? 0);
      if (u.pathname.endsWith("/runs") && method === "POST") {
        if (opts.startStatus && opts.startStatus !== 201) return json({ error: { type: "x" } }, opts.startStatus);
        clock += wait * 1000;
        vi.setSystemTime(clock);
        return json({ data: { id: "run1", status: opts.statuses[i++] ?? "RUNNING", defaultDatasetId: "ds1" } }, 201);
      }
      if (u.pathname.endsWith("/abort")) return json({ data: { id: "run1", status: "ABORTING" } });
      if (u.pathname.includes("/actor-runs/")) {
        clock += wait * 1000;
        vi.setSystemTime(clock);
        return json({ data: { id: "run1", status: opts.statuses[i++] ?? "RUNNING", defaultDatasetId: "ds1" } });
      }
      if (u.pathname.includes("/datasets/")) return json(opts.items);
      return json({}, 404);
    }),
  );
}

beforeEach(() => {
  /** 🔴 fetch 는 주입이라 네트워크 0 — 정책 opt-in 은 그 주입 경로를 타기 위해서만 켠다. */
  vi.stubEnv("ALLOW_EXTERNAL_APIFY", "1");
  vi.stubEnv("VERCEL_ENV", "");
  calls = [];
  clock = Date.UTC(2026, 11, 20);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(clock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const page = (n: number, prefix: string) => ({
  organicResults: Array.from({ length: n }, (_, k) => ({ url: `https://${prefix}.com/p${k}` })),
});

describe("E-2 검색 예산 · 부분 회수 · 비용 중단", () => {
  it("S-1 🟢 첫 대기 안에 끝나면 결과를 그대로 돌려준다(검색 1회)", async () => {
    stub({ statuses: ["SUCCEEDED"], items: [page(3, "a"), page(2, "b")] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(r.metrics.failed).toBe(false);
    expect(r.metrics.timeout).toBe(false);
    expect(r.metrics.partial).toBe(false);
    expect(r.metrics.runStatus).toBe("SUCCEEDED");
    expect(r.urls).toHaveLength(5);
    expect(r.metrics.organicPerPage).toEqual([3, 2]);
    expect(calls.filter((c) => c.path.endsWith("/runs") && c.method === "POST")).toHaveLength(1);
    expect(calls.some((c) => c.path.endsWith("/abort"))).toBe(false);
  });

  it("S-2 🟢 60초를 넘겨도 «같은 실행» 을 더 기다려 결과를 받는다(새 검색 0)", async () => {
    stub({ statuses: ["RUNNING", "SUCCEEDED"], items: [page(4, "a")] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(r.metrics.failed).toBe(false);
    expect(r.metrics.timeout).toBe(false);
    expect(r.urls).toHaveLength(4);
    expect(r.metrics.elapsedMs).toBeGreaterThan(60_000);
    expect(calls.filter((c) => c.path.endsWith("/runs"))).toHaveLength(1);
  });

  it("S-3 🔴 예산 초과 — 실행을 중단(abort)하고 쌓인 1페이지는 보존한다", async () => {
    stub({ statuses: ["RUNNING", "RUNNING", "RUNNING"], items: [page(6, "a")] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(calls.some((c) => c.path.endsWith("/abort") && c.method === "POST")).toBe(true);
    expect(r.metrics.timeout).toBe(true);
    expect(r.metrics.partial).toBe(true);
    /** 🔴 결과가 있으면 「실패」가 아니다 — 시간초과 + 부분 결과. */
    expect(r.metrics.failed).toBe(false);
    expect(r.urls).toHaveLength(6);
    expect(r.metrics.elapsedMs).toBeLessThanOrEqual(100_000);
  });

  it("S-4 🔴 예산 초과 + 회수 0 — 「결과 0」이 아니라 시간초과 실패다", async () => {
    stub({ statuses: ["RUNNING", "RUNNING", "RUNNING"], items: [] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(r.metrics.failed).toBe(true);
    expect(r.metrics.timeout).toBe(true);
    expect(r.metrics.errorName).toBe("SearchTimeoutError");
    expect(calls.some((c) => c.path.endsWith("/abort"))).toBe(true);
  });

  it("S-5 🟢 결과 0(정상 종료)은 실패도 시간초과도 아니다", async () => {
    stub({ statuses: ["SUCCEEDED"], items: [page(0, "a")] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(r.metrics.failed).toBe(false);
    expect(r.metrics.timeout).toBe(false);
    expect(r.metrics.organicResults).toBe(0);
  });

  it("S-6 🔴 Apify 실행이 FAILED 로 끝나면 실패 · 상태 이름만 남긴다", async () => {
    stub({ statuses: ["FAILED"], items: [] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(r.metrics.failed).toBe(true);
    expect(r.metrics.errorName).toBe("SearchRunError");
    expect(r.metrics.errorCode).toBe("FAILED");
  });

  it("S-7 🔴 401 은 그대로 HTTP 실패로 남는다(기존 분류 유지)", async () => {
    stub({ statuses: [], items: [], startStatus: 401 });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(r.metrics.failed).toBe(true);
    expect(r.metrics.errorStatus).toBe(401);
    expect(r.metrics.timeout).toBe(false);
  });

  it("S-8 🔴 토큰은 기록 칸 어디에도 없다", async () => {
    stub({ statuses: ["RUNNING", "RUNNING", "RUNNING"], items: [] });
    const r = await collectWebSearchUrls({ identity, token: "SECRET-TOKEN" });
    expect(JSON.stringify(r.metrics)).not.toContain("SECRET-TOKEN");
  });

  it("S-10 🔴 V9 — opt-in 없는 로컬에서는 외부 호출이 0 이고 실패로 남는다", async () => {
    vi.stubEnv("ALLOW_EXTERNAL_APIFY", "");
    stub({ statuses: ["SUCCEEDED"], items: [page(3, "a")] });
    const r = await collectWebSearchUrls({ identity, token: "tok" });
    expect(calls).toHaveLength(0);
    expect(r.metrics.failed).toBe(true);
  });

  it("S-9 🔴 run-sync 엔드포인트로 되돌아가지 않는다 · searchRun 에 소요시간이 저장된다", () => {
    const lib = readFileSync(join(__dirname, "..", "web-search-pool.ts"), "utf8");
    expect(lib).not.toContain("run-sync-get-dataset-items`");
    expect(lib).toContain("/abort?");
    const route = readFileSync(join(__dirname, "..", "..", "check", "route.ts"), "utf8");
    expect(route).toContain("elapsedMs: m.elapsedMs ?? null");
    expect(route).toContain("partial: m.partial ?? null");
  });
});
