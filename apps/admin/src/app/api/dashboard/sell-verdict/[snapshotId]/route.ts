import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { computeMarketIntelligence } from "../../../price-history/_lib/market-intelligence";
import { isReadonlyVerify } from "@/lib/readonly-verify";
import { backfillCanonicalProduct } from "@commerce/shared";
import { getSnapshotRaw } from "../../../snapshots/_lib/snapshot";
import { buildFirstScreenFacts, type FirstScreenSource } from "../../_lib/first-screen-facts";
import { countDomesticReviewPending } from "@/app/pipeline/commerce/review-pending-count";
import type { GeminiTransientRow } from "@/app/pipeline/commerce/GeminiTransientCandidates";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * 🔵🔵 MI-SELLABILITY-CANONICAL-01(CPO 확정 2026-12-25) — 대시보드의 «최종 판매 판단» 은 상품 상세와 같은 값이다.
 *
 * 🔴 대시보드가 판정을 따로 계산하지 않는다. 상품 상세 GET(`/api/price-history/[id]`)과 **같은 호출**
 *    (`computeMarketIntelligence(..., { restoreSavedCandidates: true })`)의 `sellerDecision.finalVerdict` 와
 *    `representativeVerdict.code` 를 그대로 내보낸다 ⟹ 두 화면이 다른 결론을 낼 자리가 없다.
 * 🔴 차이는 하나 — `readOnlySnapshot` 으로 열람 시각(`last_opened_at`)을 갱신하지 않는다
 *    (대시보드를 보는 것만으로 「최근 작업」 순서가 바뀌면 안 된다). 판정 계산은 같다.
 * 🔴 카드마다 따로 부른다 — 목록 API(`/api/dashboard/readiness`)에 넣으면 상품 20개의 MI 를
 *    한 함수 실행 시간 안에 계산해야 한다.
 * 🟢 `marketCompetitiveness` 는 국내 «평균가» 기준 참고 지표(`computeSellability`)다 — 판매 판단이 아니다.
 */
export async function GET(request: Request, { params }: { params: Promise<{ snapshotId: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { snapshotId } = await params;
  const data = await computeMarketIntelligence(snapshotId, auth.user.workspaceId, null, {
    restoreSavedCandidates: true,
    readOnlySnapshot: true,
    /** 🔵 READONLY-VERIFY-01 — `?verify=readonly` 일 때만 캐시를 저장하지 않는다(기본 동작 불변). */
    persistCaches: !isReadonlyVerify(request),
  });
  if (!data) {
    return NextResponse.json({ ok: false, error: "스냅샷을 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    finalVerdict: data.sellerDecision.finalVerdict,
    representativeCode: data.representativeVerdict?.code ?? null,
    reason: data.sellerDecision.reasons?.[0] ?? null,
    marketCompetitiveness: data.sellability,
    reviewPendingKr: await reviewPendingKr(snapshotId, auth.user.workspaceId, data),
    /** 🔵 FIRST-SCREEN-FACTS-01 — 같은 MI 결과의 칸을 옮긴다(판정·계산 불변 · 위 칸들도 그대로). */
    firstScreen: buildFirstScreenFacts(data as unknown as FirstScreenSource),
  });
}

/**
 * 🔵 REVIEW-ENTRY-01(CPO 승인 2026-12-28) — 「국내 검토 대기 N건」. 위 판정 값은 «그대로» 두고 칸 하나만 더한다.
 * 🔴 상세 화면과 같은 입력(저장 후보 행 · 국내 가격 적격성 · 원상품 브랜드/품번/제목)으로 같은 선택 함수를 부른다.
 * 🔴 읽기 전용 — 스냅샷은 `getSnapshotRaw`(열람 시각을 갱신하지 않는다)로만 읽는다 · 계산이 실패해도 판정 응답은 막지 않는다(null).
 */
async function reviewPendingKr(
  snapshotId: string,
  workspaceId: string,
  data: { savedCandidateRows?: unknown; domesticPriceEligibility?: unknown },
): Promise<number | null> {
  try {
    const snapshot = await getSnapshotRaw(snapshotId, workspaceId);
    const product = snapshot ? backfillCanonicalProduct(snapshot.workspace.canonicalProduct) : null;
    const origin = product
      ? { brand: product.brand?.value ?? null, modelCode: product.sku?.value ?? null, title: product.title?.value ?? null }
      : null;
    return countDomesticReviewPending(
      (data.savedCandidateRows ?? null) as GeminiTransientRow[] | null,
      (data.domesticPriceEligibility ?? null) as Parameters<typeof countDomesticReviewPending>[1],
      origin,
    );
  } catch (error) {
    console.warn("[sell-verdict] 검토 대기 집계 실패:", error instanceof Error ? error.message : String(error));
    return null;
  }
}
