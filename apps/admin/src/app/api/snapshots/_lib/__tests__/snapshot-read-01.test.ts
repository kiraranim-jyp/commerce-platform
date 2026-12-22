import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SNAPSHOT-READ-01(CPO 2026-12-23) — 「스냅샷을 찾을 수 없습니다」(404)가 «있는» 스냅샷에 나던 결함.
 *
 * 원인(코드) — `getSnapshot` 의 조회가 곧 `last_opened_at` UPDATE 였다. 그 쓰기가 일시적으로
 * 실패하면(DB 역할 설정 `statement_timeout=8s` · `lock_timeout=8s` · 네트워크) 조회 실패로 처리되어
 * 라우트가 404 를 냈다. Production 실측 — 두 상품 동시 분석 중 1건 · 같은 요청을 다시 보내면 200.
 *
 * 🟢 고친 뒤 — 존재 판단은 SELECT 하나 · 읽기 오류는 1회 재시도 · 열람 시각 갱신 실패는 조회를 막지 않는다.
 * 🔴 소유권(`id` AND `workspace_id`) 조건은 그대로다.
 */

const WS = "11111111-1111-1111-1111-111111111111";
const OTHER_WS = "22222222-2222-2222-2222-222222222222";
const ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROW = {
  id: ID,
  workspace_id: WS,
  source_url: "https://example.com/p",
  title: "t",
  thumbnail_url: null,
  status: "IN_PROGRESS",
  workspace: {},
  created_at: "2026-12-22T00:00:00.000Z",
  updated_at: "2026-12-22T00:00:00.000Z",
  last_opened_at: "2026-12-22T00:00:00.000Z",
  job_key: null,
  product_id: null,
};

type Fault = { selectErrors: number; updateError: boolean; emptyReads?: number };
let fault: Fault;
let calls: { mode: string; eqs: Array<[string, unknown]> }[];

function stub() {
  return {
    from: () => {
      const q = { mode: "select", eqs: [] as Array<[string, unknown]> };
      calls.push(q);
      const matched = () => (q.eqs.every(([c, v]) => (ROW as Record<string, unknown>)[c] === v) ? ROW : null);
      const result = async () => {
        if (q.mode === "update") {
          return fault.updateError
            ? { data: null, error: { message: "canceling statement due to lock timeout", code: "55P03" } }
            : { data: matched() ? { ...ROW, last_opened_at: "2026-12-23T00:00:00.000Z" } : null, error: null };
        }
        if ((fault.emptyReads ?? 0) > 0) {
          /** postgrest-js 가 「본문 없는 404」를 바꾼 모양 — 오류 없이 0행 */
          fault.emptyReads = (fault.emptyReads ?? 0) - 1;
          return { data: null, error: null, status: 204 };
        }
        if (fault.selectErrors > 0) {
          fault.selectErrors -= 1;
          return { data: null, error: { message: "TypeError: fetch failed", code: "" } };
        }
        return { data: matched(), error: null };
      };
      const chain = {
        select: () => chain,
        update: () => {
          q.mode = "update";
          return chain;
        },
        eq: (c: string, v: unknown) => {
          q.eqs.push([c, v]);
          return chain;
        },
        maybeSingle: result,
        single: result,
      };
      return chain;
    },
  };
}

vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => stub() }));
vi.mock("../job-key", () => ({ generateJobKey: async () => "JOB-TEST-001" }));

describe("SNAPSHOT-READ-01 — 열람 시각 쓰기 실패가 404 가 되지 않는다", () => {
  beforeEach(() => {
    vi.resetModules();
    fault = { selectErrors: 0, updateError: false };
    calls = [];
  });

  it("R-1 정상 — 스냅샷을 돌려주고 열람 시각을 갱신한다", async () => {
    const { getSnapshot } = await import("../snapshot");
    const s = await getSnapshot(ID, WS);
    expect(s?.id).toBe(ID);
    expect(s?.lastOpenedAt).toBe("2026-12-23T00:00:00.000Z");
    expect(calls.some((c) => c.mode === "update")).toBe(true);
  });

  it("R-2 🔴 재현 — 열람 시각 갱신이 잠금 대기 시간 초과로 실패해도 스냅샷을 돌려준다(예전에는 null → 404)", async () => {
    fault.updateError = true;
    const { getSnapshot } = await import("../snapshot");
    const s = await getSnapshot(ID, WS);
    expect(s?.id).toBe(ID);
    expect(s?.lastOpenedAt, "갱신 실패 시에는 읽은 값 그대로").toBe("2026-12-22T00:00:00.000Z");
  });

  it("R-3 읽기 오류가 한 번 나면 다시 읽어 돌려준다", async () => {
    fault.selectErrors = 1;
    const { getSnapshot } = await import("../snapshot");
    expect((await getSnapshot(ID, WS))?.id).toBe(ID);
  });

  it("R-4 🔴 음성 — 읽기 오류가 계속되면 null(없는 것을 있다고 하지 않는다)", async () => {
    fault.selectErrors = 2;
    const { getSnapshot } = await import("../snapshot");
    expect(await getSnapshot(ID, WS)).toBeNull();
  });

  it("R-6 🔴 재현(Production 16건 동시 조회) — 오류 없는 「0행」이 한 번 와도 다시 읽어 돌려준다", async () => {
    fault.emptyReads = 1;
    const { getSnapshot } = await import("../snapshot");
    expect((await getSnapshot(ID, WS))?.id).toBe(ID);
  });

  it("R-7 🔴 음성 — 「0행」이 계속되면 null(진짜 없는 스냅샷)", async () => {
    fault.emptyReads = 2;
    const { getSnapshot } = await import("../snapshot");
    expect(await getSnapshot(ID, WS)).toBeNull();
    expect(calls.some((c) => c.mode === "update")).toBe(false);
  });

  it("R-5 🔴 음성 — 다른 워크스페이스는 여전히 «없음» · 열람 시각도 쓰지 않는다", async () => {
    const { getSnapshot } = await import("../snapshot");
    expect(await getSnapshot(ID, OTHER_WS)).toBeNull();
    expect(calls.some((c) => c.mode === "update"), "남의 스냅샷에 쓰기 시도 0").toBe(false);
    expect(calls.every((c) => c.eqs.some(([col, v]) => col === "workspace_id" && v === OTHER_WS))).toBe(true);
  });
});
