import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 🔵 KIDS MI SPRINT 11 — Apify 웹 검색 「후보 0」 실행의 원인 분류기(테스트 전용 · 운영 코드 0).
 *
 * 입력은 운영이 이미 저장하는 `workspace.searchRun` 한 건이다(check/route.ts `saveSnapshotSearchRun`).
 * 🔴 운영 DB 를 읽지 않는다 — 승인되면 이 분류기를 그 행들에 그대로 돌린다.
 * 🔴 저장 칸에 `skipped` 가 **없다** ⟹ 「질의 생성 실패」와 「토큰 없음」은 `query`·`searches` 로 가른다
 *    (web-search-pool.ts: 질의가 null 이면 NO_MODEL_CODE · 질의는 있는데 토큰이 없으면 NOT_CONFIGURED, 둘 다 searches 0).
 */
type SearchRun = {
  at?: string;
  search: { query: string | null; searches: number | null; organic: number | null; failed: boolean | null; errorName?: string | null; errorStatus?: number | null; timeout?: boolean | null } | null;
  producers?: { WEB_SEARCH?: number };
  candidatePool?: { byProducer?: Record<string, { supplied?: number; usable?: number; miEligible?: number; dropReasons?: Record<string, number> }> } | null;
};

export type ZeroRunCause =
  | "NOT_ZERO"
  | "SEARCH_NOT_RUN"
  | "QUERY_NOT_BUILT"
  | "NOT_CONFIGURED"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_HTTP_ERROR"
  | "PROVIDER_OTHER_FAILURE"
  | "NO_SEARCH_RESULTS"
  | "DROPPED_AFTER_SEARCH_UNSPLIT"
  | "DROPPED_AT_URL_POOL"
  | "DROPPED_AT_JUDGEMENT";

export function classifyWebSearchZeroRun(r: SearchRun): ZeroRunCause {
  if ((r.producers?.WEB_SEARCH ?? 0) > 0) return "NOT_ZERO";
  const s = r.search;
  if (!s) return "SEARCH_NOT_RUN";
  if (!s.searches) return s.query ? "NOT_CONFIGURED" : "QUERY_NOT_BUILT";
  if (s.failed) {
    if (s.timeout) return "PROVIDER_TIMEOUT";
    if (typeof s.errorStatus === "number") return "PROVIDER_HTTP_ERROR";
    return "PROVIDER_OTHER_FAILURE";
  }
  if (!s.organic) return "NO_SEARCH_RESULTS";
  /** 🔴 12-07 이전 실행에는 생산자별 풀 계측이 없다 — 검색 «뒤» 어디서 빠졌는지 가를 수 없다. */
  const pool = r.candidatePool?.byProducer?.WEB_SEARCH;
  if (!pool) return "DROPPED_AFTER_SEARCH_UNSPLIT";
  if (!pool.usable && !pool.miEligible) return "DROPPED_AT_URL_POOL";
  return "DROPPED_AT_JUDGEMENT";
}

const base = (o: Partial<NonNullable<SearchRun["search"]>>): SearchRun => ({
  search: { query: "q", searches: 1, organic: 10, failed: false, errorName: null, errorStatus: null, timeout: false, ...o },
  producers: { WEB_SEARCH: 0 },
});

describe("SPRINT 11 — 웹 검색 0건 실행 분류", () => {
  it("단계별로 하나씩 가른다", () => {
    expect(classifyWebSearchZeroRun({ ...base({}), producers: { WEB_SEARCH: 3 } })).toBe("NOT_ZERO");
    expect(classifyWebSearchZeroRun({ search: null, producers: { WEB_SEARCH: 0 } })).toBe("SEARCH_NOT_RUN");
    expect(classifyWebSearchZeroRun(base({ query: null, searches: 0, organic: 0 }))).toBe("QUERY_NOT_BUILT");
    expect(classifyWebSearchZeroRun(base({ searches: 0, organic: 0 }))).toBe("NOT_CONFIGURED");
    expect(classifyWebSearchZeroRun(base({ failed: true, timeout: true, organic: 0 }))).toBe("PROVIDER_TIMEOUT");
    expect(classifyWebSearchZeroRun(base({ failed: true, errorStatus: 402, organic: 0 }))).toBe("PROVIDER_HTTP_ERROR");
    expect(classifyWebSearchZeroRun(base({ failed: true, errorName: "TypeError", organic: 0 }))).toBe("PROVIDER_OTHER_FAILURE");
    expect(classifyWebSearchZeroRun(base({ organic: 0 }))).toBe("NO_SEARCH_RESULTS");
    expect(classifyWebSearchZeroRun(base({}))).toBe("DROPPED_AFTER_SEARCH_UNSPLIT");
    expect(classifyWebSearchZeroRun({ ...base({}), candidatePool: { byProducer: { WEB_SEARCH: { supplied: 10, usable: 0, miEligible: 0 } } } })).toBe("DROPPED_AT_URL_POOL");
    expect(classifyWebSearchZeroRun({ ...base({}), candidatePool: { byProducer: { WEB_SEARCH: { supplied: 10, usable: 4, miEligible: 4 } } } })).toBe("DROPPED_AT_JUDGEMENT");
  });

  it("실패를 「결과 0」으로 세지 않는다 — failed 가 organic 0 보다 먼저다", () => {
    expect(classifyWebSearchZeroRun(base({ failed: true, organic: 0 }))).not.toBe("NO_SEARCH_RESULTS");
  });

  it("분류기가 기대는 저장 칸이 운영 저장 코드에 실제로 있다(skipped 는 없다)", () => {
    const src = readFileSync(join(__dirname, "../../check/route.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const k of ["query: m.query", "searches: m.searches", "organic: m.organicResults", "failed: m.failed", "errorStatus: m.errorStatus", "timeout: m.timeout", "WEB_SEARCH: count(\"webSearchEvidence\")", "candidatePool: candidatePoolStats(shop)"]) {
      expect(src).toContain(k);
    }
    expect(src).not.toContain("skipped: m.skipped");
  });
});
