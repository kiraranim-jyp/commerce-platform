import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { backfillCanonicalProduct, buildProductIdentityDna } from "@commerce/shared";
import { getSnapshot } from "../../../snapshots/_lib/snapshot";
import {
  listCeoJudgmentsForReuse,
  listSnapshotCandidateReviews,
  recordSeenCandidates,
} from "../../_lib/candidate-review";
import { MAX_SUPPLIED_CANDIDATE_URLS, runDomesticPriceCheck } from "../../_lib/run-domestic-price-check";
import {
  releaseRecheck,
  selectRecheckObservations,
  selectSavedRecheckUrls,
  tryAcquireRecheck,
} from "../../_lib/saved-candidate-recheck";
import {
  judgeTransientDomainDomesticMarketEligibility,
  loadDomesticSourceEligibility,
} from "../../../domestic-price-sources/_lib/domestic-price-source";

/**
 * 🔵 SAVED-CANDIDATE-RECHECK (CPO 제한 승인 2026-12-25) — **상품 한 개** 의 저장된 국내 후보 URL 만 다시 확인한다.
 *
 * 🔴 수동 실행 전용 — 한 번에 스냅샷 하나. /today 일괄·자동·예약 실행에 연결하지 않는다.
 * 🔴 검색 0회(국내 등록부·해외 자동·Gemini 전부 꺼짐) · 영구 링크 재조회 0 · 영구 링크 생성 0.
 * 🔴 사람 판정은 쓰지 않는다 — 관측 기록(`recordSeenCandidates`)은 human_* 칸을 갖지 않는다.
 * 🔴 가격이 확인된 후보만 기록한다 — 실패·미확인이면 기존 가격과 관측 시각을 보존한다.
 * 🟢 상품별 요청 URL 과 실제 호출 수를 `[SAVED-RECHECK]` 로그로 남긴다(URL 원문은 남기지 않는다 · 도메인만).
 */
export async function POST(_request: Request, { params }: { params: Promise<{ snapshotId: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { snapshotId } = await params;

  const snapshot = await getSnapshot(snapshotId, auth.user.workspaceId);
  if (!snapshot) {
    return NextResponse.json({ ok: false, error: "스냅샷을 찾을 수 없습니다." }, { status: 404 });
  }

  /**
   * 🔴 중복 실행 방지(CPO 2026-12-25) — 같은 workspace·스냅샷의 재확인이 진행 중이면 409.
   *    프로세스 안 잠금이다(DB 구조 변경 0). 🔴 서버리스 인스턴스가 다르면 막지 못한다 — 한계는 PR 에 적었다.
   */
  const lockKey = `${auth.user.workspaceId}:${snapshotId}`;
  if (!tryAcquireRecheck(lockKey)) {
    return NextResponse.json({ ok: false, inProgress: true, error: "이 상품은 이미 다시 확인 중입니다." }, { status: 409 });
  }
  try {
    return await runRecheck(snapshotId, auth.user.workspaceId, snapshot);
  } finally {
    releaseRecheck(lockKey);
  }
}

async function runRecheck(
  snapshotId: string,
  workspaceId: string,
  snapshot: NonNullable<Awaited<ReturnType<typeof getSnapshot>>>,
) {
  const product = backfillCanonicalProduct(snapshot.workspace.canonicalProduct);
  const dna = buildProductIdentityDna(product);
  const originCode = dna.brandModelCode ? dna.brandModelCode.toUpperCase() : null;

  const [rows, reuse, eligibility] = await Promise.all([
    listSnapshotCandidateReviews({ snapshotId, workspaceId }),
    listCeoJudgmentsForReuse({ snapshotId, originCode, workspaceId }),
    loadDomesticSourceEligibility(),
  ]);

  const selection = selectSavedRecheckUrls(rows, {
    differentKeys: new Set(reuse.differentKeys),
    conflictKeys: new Set(reuse.conflictKeys),
    isEligibleSeller: (domain) => judgeTransientDomainDomesticMarketEligibility(eligibility, domain) === "ELIGIBLE",
    max: MAX_SUPPLIED_CANDIDATE_URLS,
  });

  if (selection.urls.length === 0) {
    console.log(`[SAVED-RECHECK] ${JSON.stringify({ snapshot: snapshotId, requested: 0, skipped: selection.skipped })}`);
    return NextResponse.json({ ok: true, requested: 0, observed: 0, notObserved: 0, recorded: 0, skipped: selection.skipped });
  }

  const result = await runDomesticPriceCheck({
    snapshotId,
    workspaceId,
    dna,
    description: product.description.value || undefined,
    candidateUrls: selection.urls,
    savedRecheckOnly: true,
    ceoSameUrlKeys: reuse.sameKeys.length > 0 ? reuse.sameKeys : undefined,
    ceoDifferentUrlKeys: reuse.differentKeys.length > 0 ? reuse.differentKeys : undefined,
  });

  const evidence = result.urlCandidateEvidence ?? [];
  const { observed, notObserved, rejected } = selectRecheckObservations(evidence, selection);
  const recorded =
    observed.length > 0
      ? await recordSeenCandidates({
          snapshotId,
          originCode,
          workspaceId,
          candidates: observed.map((e) => ({
            candidateUrl: e.discoveredUrl,
            candidateDomain: e.domain,
            candidateTitle: e.title,
            priceAmount: e.priceAmount,
            priceCurrency: e.priceCurrency,
            market: e.market,
            systemVerdict: e.crossSellerVerdict,
            matchTruth: e.matchTruth,
            priceTier: e.priceTier,
            blockers: [...e.crossSellerBlockers, ...e.crossSellerConflicts],
            priceStatus: e.priceStatus,
            soldOut: e.soldOut,
            matchReasons: e.matchReasons,
            sizes: e.sizes ?? null,
            /** 🔴 출처를 덮지 않는다 — 저장 행의 원래 출처를 그대로 쓴다. */
            source: e.source,
          })),
        })
      : 0;

  const fetchCalls = result.urlCandidateMetrics?.fetchCalls ?? null;
  console.log(
    `[SAVED-RECHECK] ${JSON.stringify({
      snapshot: snapshotId,
      requested: selection.urls.length,
      domains: [...new Set(selection.urls.map((u) => { try { return new URL(u).hostname; } catch { return "(unparsed)"; } }))],
      fetchCalls,
      observed: observed.length,
      notObserved,
      rejected,
      recorded,
      skipped: selection.skipped,
    })}`,
  );
  return NextResponse.json({
    ok: true,
    requested: selection.urls.length,
    fetchCalls,
    observed: observed.length,
    notObserved,
    rejected,
    recorded,
    skipped: selection.skipped,
  });
}
