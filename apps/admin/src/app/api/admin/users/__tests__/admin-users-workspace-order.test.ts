import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * 🔵 CPO 지시 E(2026-12-31) — 관리자 사용자 목록의 workspace 는 로그인 선택 규칙(가장 오래된 멤버십)과 같다.
 *    DB 는 정렬을 보장하지 않는다 — 모의 클라이언트는 `.order()` 를 받았을 때만 오래된 순으로 돌려준다.
 */
const U = "2c95783d-f4f3-41bb-9a9e-599373fa0385";
const rows = [
  { user_id: U, workspace_id: "dupe-1231", created_at: "2026-12-30T15:27:42Z" },
  { user_id: U, workspace_id: "b60b0ad7-real", created_at: "2026-09-07T12:07:51Z" },
  { user_id: U, workspace_id: "dupe-0913", created_at: "2026-09-13T00:59:13Z" },
];
let orderCalls: unknown[][] = [];
vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => ({
    auth: { admin: { listUsers: async () => ({ data: { users: [{ id: U, email: null, identities: [], created_at: "2026-09-07" }] }, error: null }) } },
    from: () => {
      const q = {
        select: () => q,
        order: (...a: unknown[]) => {
          orderCalls.push(a);
          return Promise.resolve({ data: [...rows].sort((x, y) => x.created_at.localeCompare(y.created_at)) });
        },
        then: (res: (v: { data: typeof rows }) => unknown) => res({ data: rows }),
      };
      return q;
    },
  }),
}));

describe("E — 관리자 목록 workspace 는 가장 오래된 멤버십", () => {
  beforeEach(() => {
    orderCalls = [];
  });
  it("E-1 정렬 순서와 무관하게 실사용 workspace 를 표시한다", async () => {
    const { GET } = await import("../route");
    const res = await GET();
    const j = (await res.json()) as { users: { id: string; workspaceId: string | null }[] };
    expect(j.users[0].workspaceId).toBe("b60b0ad7-real");
    expect(orderCalls).toEqual([["created_at", { ascending: true }]]);
  });
});
