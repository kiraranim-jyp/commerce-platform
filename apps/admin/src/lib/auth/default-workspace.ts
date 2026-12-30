/**
 * 사용자의 기본 workspace 를 정한다 — 없으면 만든다(BETA-SECURITY-2 §7).
 *
 * 🔴 AUTH-WORKSPACE-LOOKUP-01 — **「조회 실패」와 「데이터 없음」은 다른 상태다.**
 *
 * 이전 구현은 membership 조회의 `error` 를 읽지 않았다. 조회가 일시적으로
 * 실패하면 `data` 가 null 이 되고, 그것을 「workspace 가 없다」로 읽어 **기존
 * 사용자에게 빈 workspace 를 새로 만들었다**(운영 실측: 한 사용자에게 9월부터
 * 하루 1~2개씩 흩어져 42개 — 몰림이 없어 동시 로그인이 아니라 간헐 조회
 * 실패의 모양이다). 데이터는 잃지 않았다 — 기본 workspace 는 가장 오래된
 * membership 이라 원래 것이 계속 선택됐다.
 *
 * 그래서 규칙은 셋이다:
 *   ① 조회가 «오류» 면 아무것도 만들지 않고 실패를 돌려준다(LOOKUP_FAILED)
 *   ② 조회가 «성공했고 0건» 일 때만 새로 만든다(신규 사용자 최초 흐름)
 *   ③ 만든 뒤에는 **가장 오래된 membership** 을 다시 읽어 돌려준다 —
 *      동시 요청이 각자 만들었더라도 모두 같은 기본 workspace 로 수렴한다
 *
 * 🔴 ③ 은 「중복 생성 0」을 보장하지 않는다. 그 보장은 DB 제약(사용자당 기본
 *    workspace 1개)이 필요하고 schema 변경이라 이 수정 범위가 아니다.
 * 🔴 권한은 넓히지 않는다 — 이 사용자의 membership 만 읽고, 다른 workspace 를
 *    골라 붙이지 않는다.
 */

export type DefaultWorkspaceFailure = "NO_ADMIN" | "LOOKUP_FAILED" | "CREATE_FAILED";

export type DefaultWorkspaceResult =
  | { ok: true; workspaceId: string; created: boolean }
  | { ok: false; reason: DefaultWorkspaceFailure; detail?: string };

/** 이 함수가 쓰는 Supabase 클라이언트의 최소 모양(테스트가 이 모양으로 흉내 낸다). */
export interface WorkspaceAdminClient {
  from(table: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

type Lookup = { ok: true; workspaceId: string | null } | { ok: false; detail: string };

async function lookupOldestMembership(admin: WorkspaceAdminClient, userId: string): Promise<Lookup> {
  const { data, error } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, detail: String(error.code ?? error.message ?? "unknown") };
  const id = (data as { workspace_id?: unknown } | null)?.workspace_id;
  return { ok: true, workspaceId: typeof id === "string" && id.length > 0 ? id : null };
}

export async function resolveDefaultWorkspace(
  admin: WorkspaceAdminClient | null,
  userId: string,
): Promise<DefaultWorkspaceResult> {
  if (!admin) return { ok: false, reason: "NO_ADMIN" };

  const first = await lookupOldestMembership(admin, userId);
  // ① 조회 오류 — 만들지 않는다.
  if (!first.ok) return { ok: false, reason: "LOOKUP_FAILED", detail: first.detail };
  if (first.workspaceId) return { ok: true, workspaceId: first.workspaceId, created: false };

  // ② 조회 성공 + 0건 — 신규 사용자의 최초 생성.
  const { data: created, error: createError } = await admin
    .from("workspaces")
    .insert({ name: "기본 워크스페이스", created_by: userId })
    .select("id")
    .single();
  if (createError || !created) {
    return { ok: false, reason: "CREATE_FAILED", detail: String(createError?.code ?? "no-row") };
  }

  const { error: memberError } = await admin
    .from("workspace_members")
    .insert({ workspace_id: (created as { id: string }).id, user_id: userId, role: "OWNER" });

  // ③ 생성 성공이든 membership 실패든 «가장 오래된 membership» 으로 수렴한다.
  const settled = await lookupOldestMembership(admin, userId);
  if (!settled.ok) return { ok: false, reason: "LOOKUP_FAILED", detail: settled.detail };
  if (!settled.workspaceId) {
    // membership 삽입이 «성공» 했는데 재조회에 아직 안 보이면 방금 만든 것이 답이다.
    // 삽입이 실패했고 다른 membership 도 없으면 확보 실패다.
    if (!memberError) return { ok: true, workspaceId: (created as { id: string }).id, created: true };
    return { ok: false, reason: "CREATE_FAILED", detail: String(memberError.code ?? "no-membership") };
  }
  return { ok: true, workspaceId: settled.workspaceId, created: settled.workspaceId === (created as { id: string }).id };
}
