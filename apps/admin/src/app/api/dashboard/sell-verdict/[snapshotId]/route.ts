import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { computeMarketIntelligence } from "../../../price-history/_lib/market-intelligence";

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
export async function GET(_request: Request, { params }: { params: Promise<{ snapshotId: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { snapshotId } = await params;
  const data = await computeMarketIntelligence(snapshotId, auth.user.workspaceId, null, {
    restoreSavedCandidates: true,
    readOnlySnapshot: true,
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
  });
}
