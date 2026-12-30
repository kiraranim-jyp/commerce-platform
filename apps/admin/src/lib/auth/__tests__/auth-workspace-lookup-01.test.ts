/**
 * AUTH-WORKSPACE-LOOKUP-01 — 조회 실패를 「workspace 없음」으로 읽어 빈 workspace 를
 * 새로 만들던 결함의 계약. 네트워크 0 · DB 0(메모리 가짜 클라이언트).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveDefaultWorkspace, type WorkspaceAdminClient } from "../default-workspace";

type Member = { workspace_id: string; user_id: string; created_at: number };
type Fault = { code: string; message: string };

/** workspace_members / workspaces 두 표만 흉내 내는 가짜. 실패를 주입할 수 있다. */
function fakeDb(opts: { members?: Member[]; lookupFaults?: Array<Fault | null>; memberInsertFault?: Fault } = {}) {
  const members: Member[] = [...(opts.members ?? [])];
  const workspaces: string[] = [];
  const faults = [...(opts.lookupFaults ?? [])];
  let clock = 1000;
  let seq = 0;
  const writes = { workspaces: 0, members: 0 };

  const client: WorkspaceAdminClient = {
    from(table: string) {
      if (table === "workspace_members") {
        return {
          select: () => {
            let uid = "";
            const q = {
              eq: (_c: string, v: string) => ((uid = v), q),
              order: () => q,
              limit: () => q,
              maybeSingle: async () => {
                const fault = faults.length ? faults.shift() : null;
                if (fault) return { data: null, error: fault };
                const mine = members.filter((m) => m.user_id === uid).sort((a, b) => a.created_at - b.created_at);
                return { data: mine[0] ? { workspace_id: mine[0].workspace_id } : null, error: null };
              },
            };
            return q;
          },
          insert: async (row: { workspace_id: string; user_id: string }) => {
            if (opts.memberInsertFault) return { error: opts.memberInsertFault };
            writes.members++;
            members.push({ ...row, created_at: clock++ });
            return { error: null };
          },
        };
      }
      if (table === "workspaces") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => {
                const id = `ws-new-${++seq}`;
                workspaces.push(id);
                writes.workspaces++;
                return { data: { id }, error: null };
              },
            }),
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  return { client, members, workspaces, writes };
}

const USER = "user-1";
const EXISTING: Member = { workspace_id: "ws-original", user_id: USER, created_at: 1 };

describe("AUTH-WORKSPACE-LOOKUP-01 · resolveDefaultWorkspace", () => {
  it("1. 기존 workspace 정상 조회 → 그 workspace · 신규 생성 0", async () => {
    const db = fakeDb({ members: [EXISTING] });
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toEqual({ ok: true, workspaceId: "ws-original", created: false });
    expect(db.writes).toEqual({ workspaces: 0, members: 0 });
  });

  it("2. membership 조회 일시 오류 → LOOKUP_FAILED · 신규 생성 0", async () => {
    const db = fakeDb({ members: [EXISTING], lookupFaults: [{ code: "57014", message: "statement timeout" }] });
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toMatchObject({ ok: false, reason: "LOOKUP_FAILED", detail: "57014" });
    expect(db.writes).toEqual({ workspaces: 0, members: 0 });
    // 다음 요청은 원래 workspace 를 그대로 받는다
    const again = await resolveDefaultWorkspace(db.client, USER);
    expect(again).toEqual({ ok: true, workspaceId: "ws-original", created: false });
  });

  it("3. membership 조회 권한 오류 → LOOKUP_FAILED · 신규 생성 0", async () => {
    const db = fakeDb({ members: [EXISTING], lookupFaults: [{ code: "42501", message: "permission denied" }] });
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toMatchObject({ ok: false, reason: "LOOKUP_FAILED", detail: "42501" });
    expect(db.writes).toEqual({ workspaces: 0, members: 0 });
  });

  it("3-b. admin 클라이언트 없음 → NO_ADMIN · 신규 생성 0", async () => {
    expect(await resolveDefaultWorkspace(null, USER)).toEqual({ ok: false, reason: "NO_ADMIN" });
  });

  it("4. 실제로 workspace 가 없는 신규 사용자 → 1개 생성 · OWNER membership", async () => {
    const db = fakeDb();
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toEqual({ ok: true, workspaceId: "ws-new-1", created: true });
    expect(db.writes).toEqual({ workspaces: 1, members: 1 });
  });

  it("4-b. 생성 직후 재조회가 실패하면 성공으로 단정하지 않는다", async () => {
    const db = fakeDb({ lookupFaults: [null, { code: "08006", message: "connection failure" }] });
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toMatchObject({ ok: false, reason: "LOOKUP_FAILED" });
  });

  it("5. 동시 요청 → 모두 «같은» 기본 workspace 로 수렴(가장 오래된 membership)", async () => {
    const db = fakeDb();
    const [a, b] = await Promise.all([resolveDefaultWorkspace(db.client, USER), resolveDefaultWorkspace(db.client, USER)]);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.workspaceId).toBe(b.workspaceId);
    // 🔴 정직하게 적는다 — 경합 창에서 행 자체는 2개 생길 수 있다(DB 제약 없이는 0 보장 불가)
    expect(db.writes.workspaces).toBeLessThanOrEqual(2);
    // 이후 로그인은 추가 생성 없이 같은 workspace 를 받는다
    const before = { ...db.writes };
    const later = await resolveDefaultWorkspace(db.client, USER);
    expect(later.ok && a.ok && later.workspaceId === a.workspaceId).toBe(true);
    expect(db.writes).toEqual(before);
  });

  it("5-b. membership 삽입이 실패해도 이미 있는 기본 workspace 로 수렴한다", async () => {
    const db = fakeDb({ memberInsertFault: { code: "23505", message: "duplicate" } });
    db.members.push(EXISTING); // 다른 요청이 그사이 만든 상황
    const r = await resolveDefaultWorkspace(db.client, USER);
    // 첫 조회 시점엔 비어 있지 않았으므로 생성 자체가 없다
    expect(r).toEqual({ ok: true, workspaceId: "ws-original", created: false });
  });

  it("5-c. membership 삽입 실패 + 다른 membership 없음 → CREATE_FAILED(성공으로 단정하지 않는다)", async () => {
    const db = fakeDb({ memberInsertFault: { code: "23503", message: "fk" } });
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toMatchObject({ ok: false, reason: "CREATE_FAILED", detail: "23503" });
  });

  it("6. 기존 사용자에 다른 workspace 가 여러 개 있어도 «가장 오래된» 것(스냅샷이 있는 원래 것)을 유지", async () => {
    const db = fakeDb({
      members: [
        { workspace_id: "ws-dup-2", user_id: USER, created_at: 30 },
        EXISTING,
        { workspace_id: "ws-dup-1", user_id: USER, created_at: 20 },
        { workspace_id: "ws-other-user", user_id: "user-2", created_at: 0 },
      ],
    });
    const r = await resolveDefaultWorkspace(db.client, USER);
    expect(r).toEqual({ ok: true, workspaceId: "ws-original", created: false });
    expect(db.writes).toEqual({ workspaces: 0, members: 0 });
  });
});

// ── requireUser 배선 — 조회 실패가 503 으로 나가고 insert 가 일어나지 않는다 ──
const adminRef: { client: WorkspaceAdminClient | null } = { client: null };
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => adminRef.client }));
vi.mock("@/lib/supabase-server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: USER, email: "u@example.test" } }, error: null }) },
  }),
}));
vi.mock("../impersonation", () => ({ readImpersonation: async () => null }));

describe("AUTH-WORKSPACE-LOOKUP-01 · requireUser 배선", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("W-1. 조회 오류 → 503 · 새 workspace 0", async () => {
    const db = fakeDb({ members: [EXISTING], lookupFaults: [{ code: "57014", message: "timeout" }] });
    adminRef.client = db.client as never;
    const { requireUser } = await import("../require-user");
    const r = await requireUser();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(503);
    expect(db.writes).toEqual({ workspaces: 0, members: 0 });
  });

  it("W-2. 정상 조회 → 원래 workspace", async () => {
    const db = fakeDb({ members: [EXISTING] });
    adminRef.client = db.client as never;
    const { requireUser } = await import("../require-user");
    const r = await requireUser();
    expect(r.ok && r.user.workspaceId).toBe("ws-original");
    expect(db.writes).toEqual({ workspaces: 0, members: 0 });
  });
});
