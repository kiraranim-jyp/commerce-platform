/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 STALE-SAVE-LOCK(CPO 승인 2026-12-20) — 화면 쪽 순수 도구
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측 사고 — 2026-12-20 10:22 `8e87f985`. DB 에서 정리한 원상품 가격이, 브라우저
 * 세션에 남아 있던 예전 화면이 복원되며 돈 2초 자동 저장으로 **되돌아갔다.**
 *
 * 화면이 지키는 것 셋:
 *   ① 저장할 때 «보고 고친» 내용 버전(`baseRevision`)을 같이 보낸다 — 서버가 그 값이
 *      지금 DB 와 같을 때만 저장한다(`api/snapshots/_lib/snapshot.ts`).
 *   ② 복원 직후 **바뀐 것이 없으면 저장하지 않는다** — 마지막으로 저장(또는 불러온)
 *      내용의 서명과 같으면 건너뛴다.
 *   ③ 충돌이면 자동 저장을 멈추고, 지금 화면 내용을 이 탭에 백업한 뒤 셀러가 고르게 한다.
 *
 * 🔴 서버 파일(`snapshot.ts`)을 import 하지 않는다 — 그쪽은 서버 전용 모듈을 끌어온다.
 */

/** 충돌 때 지금 화면의 저장 내용을 이 탭에 남겨 두는 자리(유실 방지 백업). */
export const SAVE_CONFLICT_BACKUP_KEY = "cartpilot-pipeline-save-conflict-v1";

/** 내용 버전. 없거나 이상하면 0(이 기능 이전 스냅샷)이다 — 서버 규칙과 같다. */
export function revisionFromWorkspace(workspace: unknown): number {
  const r = (workspace as { revision?: unknown } | null | undefined)?.revision;
  return typeof r === "number" && Number.isInteger(r) && r >= 0 ? r : 0;
}

/**
 * 저장 내용의 서명. 같은 내용이면 같은 문자열이다.
 * 🔴 `revision` 은 서명에서 뺀다 — 버전이 바뀌었다고 «내용이 바뀐» 것은 아니다.
 */
export function snapshotPayloadSignature(payload: unknown): string {
  return JSON.stringify(payload, (key, value) => (key === "revision" ? undefined : value));
}

/** ② — 마지막으로 저장(또는 불러온) 내용과 같으면 저장하지 않는다. */
export function isUnchangedSincePersisted(signature: string, persistedSignature: string | null): boolean {
  return persistedSignature !== null && signature === persistedSignature;
}

export interface SaveConflictState {
  snapshotId: string;
  /** 서버가 돌려준 DB 의 최신 스냅샷의 내용 버전 — 「지금 화면으로 저장」이 이 위에 쓴다. */
  latestRevision: number;
  /** 서버가 왜 막았는가(화면 문구는 이것과 무관하게 같다 · 관측용). */
  at: string;
}
