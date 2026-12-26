/**
 * 🔵🔵 MI-ORIGIN-ONLY-RECHECK-01 — `POST /api/price-history/origin-recheck` · 원본가만 다시 확인한다.
 *
 * body `{ snapshotIds: string[] }` (1~15개 · 같은 workspace 의 상품만 · 다른 workspace id 는 NOT_FOUND).
 * 🔴 국내·해외 검색 · 목록 확장 · 사람 SAME 재조회 · 재고 조회 · 유료 검색 · 후보 저장 · 알림 변경 **0**.
 * 🔴 기존 `/check` 는 바뀌지 않는다(이 라우트는 별도 경로다).
 * 🔴 같은 workspace 의 동시 실행은 막는다(프로세스 안 단일 실행 — 인스턴스 사이 공유는 하지 않는다).
 */
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { MAX_ORIGIN_RECHECK_SNAPSHOTS, runOriginOnlyRecheck } from "../_lib/origin-only-recheck";

const running = new Set<string>();

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as { snapshotIds?: unknown } | null;
  const raw = body?.snapshotIds;
  if (!Array.isArray(raw) || raw.length === 0) {
    return NextResponse.json({ ok: false, error: "snapshotIds 배열이 필요합니다." }, { status: 400 });
  }
  const snapshotIds = [...new Set(raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim()))];
  if (snapshotIds.length === 0 || snapshotIds.length > MAX_ORIGIN_RECHECK_SNAPSHOTS) {
    return NextResponse.json(
      { ok: false, error: `snapshotIds 는 1~${MAX_ORIGIN_RECHECK_SNAPSHOTS}개여야 합니다.` },
      { status: 400 },
    );
  }

  const lockKey = auth.user.workspaceId;
  if (running.has(lockKey)) {
    return NextResponse.json({ ok: false, inProgress: true, error: "원본가 재확인이 이미 진행 중입니다." }, { status: 409 });
  }
  running.add(lockKey);
  try {
    const { items, counts, http } = await runOriginOnlyRecheck({ workspaceId: auth.user.workspaceId, snapshotIds });
    const summary = {
      snapshots: items.length,
      uniqueUrls: counts.requestedUrls.length,
      calls: { verify: counts.verify, originProbe: counts.originProbe, additionalProbe: counts.additionalProbe, exchangeRates: counts.exchangeRates },
      /** 🔵 MI-ORIGIN-REQUEST-BOUND-01 — 실제 원본 사이트 HTTP 시도 수(상한 · 보낸 수 · 막은 수 · 요청별 대상/상태). */
      http,
      outcomes: items.reduce<Record<string, number>>((m, i) => ((m[i.outcome] = (m[i.outcome] ?? 0) + 1), m), {}),
      saved: items.reduce((s, i) => s + i.savedCount, 0),
    };
    console.log(`[ORIGIN-ONLY-RECHECK] ${JSON.stringify(summary)}`);
    return NextResponse.json({ ok: true, summary, items });
  } finally {
    running.delete(lockKey);
  }
}
