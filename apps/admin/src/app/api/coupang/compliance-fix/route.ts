import { NextResponse, type NextRequest } from "next/server";
import { resolveProductSignals } from "@commerce/category";
import type { CoupangRegisteredItem } from "@commerce/listing";
import { requireRegistrationAccess } from "@/lib/auth/require-registration-access";
import { findChannelProductBySnapshot } from "../../_lib/channel-product";
import { getSnapshotRaw } from "../../snapshots/_lib/snapshot";
import { getCoupangCredentials } from "../_lib/env";
import { planCoupangComplianceFix } from "../_lib/compliance-fix-plan";
import { fetchCoupangBaseline, updateCoupangProduct } from "../_lib/update-product";

/**
 * 🔵 COUPANG-DENIED-FIX-01(CEO 2027-01-02) — **이미 등록된 쿠팡 상품에서 «등록 규칙 위반» 만 바로잡는다.**
 *
 * 고치는 것은 둘뿐이고 둘 다 «지금 등록 빌더가 쓰는 규칙과 같은 함수» 로 판정한다:
 *   ① 20자를 넘는 검색태그를 뺀다(`isCoupangSearchTagLength` · COUPANG-SEARCH-TAG-LIMIT-01)
 *   ② 성인 상품의 KC 고시에 실린 「어린이제품」 인증 주장을 코드 기본 면제 문구로 바꾼다
 *      (`kcSettingsTextConflictsWithProduct` · COUPANG-KC-CHILD-CLAIM-01)
 *
 * 🔴 셀러가 입력하지 않은 값을 «새로» 만들지 않는다 — 어긋난 것을 규칙의 기본값으로 되돌릴 뿐이다.
 * 🔴 고칠 것이 없으면 PUT 하지 않는다. 상태 게이트·손실 검사는 `updateCoupangProduct` 가 그대로 본다.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { snapshotId?: string } | null;
  const snapshotId = body?.snapshotId ?? null;
  const access = await requireRegistrationAccess(snapshotId, { platform: "coupang" });
  if (!access.ok) return access.response;

  const link = await findChannelProductBySnapshot(snapshotId, "coupang");
  if (!link) {
    return NextResponse.json({ ok: false, reason: "NOT_LINKED", message: "쿠팡에 연결된 상품이 없습니다." });
  }
  const credentials = await getCoupangCredentials();
  if (!credentials) {
    return NextResponse.json({ ok: false, reason: "NOT_CONFIGURED", message: "쿠팡 인증 정보가 없습니다." });
  }
  const snapshot = snapshotId ? await getSnapshotRaw(snapshotId, access.user.workspaceId) : null;
  const product = snapshot?.workspace?.canonicalProduct;
  if (!product) {
    return NextResponse.json({ ok: false, reason: "NO_PRODUCT", message: "상품 정보를 읽지 못했습니다." });
  }
  const ageGroup = resolveProductSignals(product).ageGroup;

  const fetched = await fetchCoupangBaseline(credentials, link.externalProductId);
  if (!fetched.ok) {
    return NextResponse.json({ ok: false, reason: "FETCH_FAILED", message: fetched.message });
  }
  const baseline = fetched.baseline;

  const { edits, changes } = planCoupangComplianceFix(
    Array.isArray(baseline.items) ? (baseline.items as CoupangRegisteredItem[]) : [],
    ageGroup,
  );
  if (changes.length === 0) {
    return NextResponse.json({ ok: true, changed: [], message: "바로잡을 항목이 없습니다." });
  }

  const result = await updateCoupangProduct(credentials, link.externalProductId, edits, baseline);
  if (!result.ok) {
    return NextResponse.json({ ok: false, reason: result.step, message: result.message, risks: result.risks, changes });
  }
  return NextResponse.json({ ok: true, sellerProductId: result.sellerProductId, changed: changes });
}
