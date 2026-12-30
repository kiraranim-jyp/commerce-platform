import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { readImpersonation } from "./impersonation";
import { resolveDefaultWorkspace, type DefaultWorkspaceResult } from "./default-workspace";

/**
 * BETA-SECURITY-2 §5/§13 — 서버에서 "지금 누구인가"를 정하는 단 하나의 경로.
 *
 * 절대 규칙: 요청 body/query의 userId·ownerId·workspaceId를 권한 근거로
 * 쓰지 않는다. 그런 값이 들어와도 무시한다 — 최종 권한 기준은 세션의
 * 사용자뿐이다. 이 파일 밖에서 사용자 신원을 다시 판단하지 않는다.
 *
 * Next 문서(01-app/02-guides/authentication.md)가 명시하듯 proxy(구
 * middleware)는 authorization solution이 아니다. proxy는 쿠키만 보는
 * optimistic check이고, 실제 권한 검사는 반드시 이 함수를 통해 라우트
 * 안에서 이뤄져야 한다.
 */
export interface AuthedUser {
  userId: string;
  email: string | null;
  workspaceId: string;
  /** BETA-SECURITY-2 FINAL §5 — Admin 사용자 전환 중이면 true.
   *
   * 감사 로그가 "user3이 삭제했다"가 아니라 "admin이 user3 계정으로 전환해
   * 삭제했다"로 남아야 하므로, 데이터 접근 주체(userId)와 실제 행위자를
   * 구분해서 호출부에 넘긴다. */
  impersonated: boolean;
}

/** 인증 실패를 라우트가 그대로 반환할 수 있는 형태로 돌려준다. 예외를
 * 던지지 않는 이유: 기존 67개 라우트가 전부 try/catch 없이 NextResponse를
 * 반환하는 스타일이라, 예외 방식으로 바꾸면 라우트마다 래퍼가 필요하다. */
export type RequireUserResult = { ok: true; user: AuthedUser } | { ok: false; response: NextResponse };

function unauthorized(): { ok: false; response: NextResponse } {
  return {
    ok: false,
    response: NextResponse.json({ ok: false, error: "로그인이 필요합니다." }, { status: 401 }),
  };
}

/**
 * 현재 세션 사용자 + 그 사용자의 Default Workspace를 돌려준다.
 *
 * workspace가 없으면(신규 가입 직후) 만들어 준다 — §7의 idempotent 요구를
 * workspace_members의 unique(workspace_id, user_id) 제약과 "있으면 재사용"
 * 조회로 보장한다. 로그인할 때마다 workspace가 새로 생기지 않는다.
 */
export async function requireUser(): Promise<RequireUserResult> {
  // BETA-SECURITY-2 FINAL §3 — Admin 사용자 전환을 먼저 확인한다.
  // readImpersonation()은 유효한 Admin 세션이 함께 있을 때만 값을 돌려준다.
  // 여기서 처리해야 인가 경로가 하나로 유지된다(§13) — 라우트마다 "전환
  // 중인가?"를 따로 묻기 시작하면 빠뜨리는 곳이 반드시 생긴다.
  const impersonation = await readImpersonation();
  if (impersonation) {
    const resolved = await resolveDefaultWorkspaceId(impersonation.targetUserId);
    if (!resolved.ok && resolved.reason === "LOOKUP_FAILED") return workspaceLookupFailed();
    const workspaceId = resolved.ok ? resolved.workspaceId : null;
    if (!workspaceId) {
      return {
        ok: false,
        response: NextResponse.json({ ok: false, error: "대상 사용자의 워크스페이스를 찾지 못했습니다." }, { status: 404 }),
      };
    }
    const email = await lookupUserEmail(impersonation.targetUserId);
    return { ok: true, user: { userId: impersonation.targetUserId, email, workspaceId, impersonated: true } };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return unauthorized();

  // getUser()는 로컬 쿠키를 신뢰하지 않고 Auth 서버에 토큰을 검증시킨다.
  // getSession()은 쿠키 내용을 그대로 믿으므로 인가 판단에 쓰면 안 된다.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return unauthorized();

  const resolved = await resolveDefaultWorkspaceId(data.user.id);
  // 🔴 AUTH-WORKSPACE-LOOKUP-01 — 조회 실패는 「workspace 없음」이 아니다.
  // 새로 만들지 않았으므로 일시 오류로 돌려준다(다시 시도하면 원래 workspace 가 온다).
  if (!resolved.ok && resolved.reason === "LOOKUP_FAILED") return workspaceLookupFailed();
  const workspaceId = resolved.ok ? resolved.workspaceId : null;
  if (!workspaceId) {
    // 사용자는 인증됐는데 workspace를 확보하지 못한 상태다. 데이터를
    // 보여줄 근거가 없으므로 통과시키지 않는다(빈 목록을 주지 않는다 —
    // "내 데이터가 사라졌다"로 보이는 것보다 명시적 실패가 낫다).
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "워크스페이스를 준비하지 못했습니다." }, { status: 500 }),
    };
  }

  return {
    ok: true,
    user: { userId: data.user.id, email: data.user.email ?? null, workspaceId, impersonated: false },
  };
}

/** 전환 중일 때 화면 배너와 감사 로그에 쓸 대상 이메일. 실패해도 전환
 * 자체를 막지 않는다(표시용 값이라 null이면 UUID로 대체된다). */
async function lookupUserEmail(userId: string): Promise<string | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) return null;
  return data.user.email ?? null;
}

/** 조회 실패 응답 — 새 workspace 를 만들지 않았다는 뜻이다. */
function workspaceLookupFailed(): { ok: false; response: NextResponse } {
  return {
    ok: false,
    response: NextResponse.json(
      { ok: false, error: "워크스페이스 정보를 잠시 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 503 },
    ),
  };
}

/** 사용자의 기본 workspace. 없으면 생성한다(§7) — 규칙은 default-workspace.ts 가 소유한다. */
async function resolveDefaultWorkspaceId(userId: string): Promise<DefaultWorkspaceResult> {
  const result = await resolveDefaultWorkspace(getSupabaseAdmin(), userId);
  if (!result.ok) {
    // 원인을 추적할 수 있게 코드만 남긴다(사용자 식별값·토큰은 남기지 않는다).
    console.error(`[AUTH-WORKSPACE] ${result.reason}${result.detail ? ` (${result.detail})` : ""}`);
  } else if (result.created) {
    console.info("[AUTH-WORKSPACE] CREATED default workspace");
  }
  return result;
}
