import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getCoupangCredentials } from "../_lib/env";
import { searchBrandCandidates, type BrandMatch } from "../_lib/brand";

/**
 * 🔵 COUPANG-BRAND-PICK-01 — 쿠팡 탭의 「쿠팡 브랜드」 칸이 읽는다(읽기 전용 · 등록 0).
 *
 *   autoMatch   등록 때 자동으로 붙는 브랜드(전체 이름 검색 1순위) — 있으면 고를 필요 없다
 *   candidates  전체 이름으로 못 찾았을 때 셀러가 고를 후보
 *   remembered  같은 workspace 에서 «같은 브랜드» 상품에 셀러가 이미 고른 값(다음부터 자동)
 */
function normalizeBrand(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

async function findRememberedPick(workspaceId: string, brand: string): Promise<BrandMatch | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("product_snapshots")
    .select("brand:workspace->canonicalProduct->brand->>value, pick:workspace->canonicalProduct->coupangBrandPick")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (error || !data) return null;
  const key = normalizeBrand(brand);
  const row = (data as unknown as { brand: string | null; pick: BrandMatch | null }[]).find(
    (r) => r.pick?.brandId && r.brand && normalizeBrand(r.brand) === key,
  );
  return row?.pick ? { brandId: row.pick.brandId, brandName: row.pick.brandName } : null;
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const brand = new URL(request.url).searchParams.get("brand")?.trim() ?? "";
  if (!brand) return NextResponse.json({ status: "NO_BRAND" });

  const credentials = await getCoupangCredentials();
  if (!credentials) return NextResponse.json({ status: "NOT_CONFIGURED" });

  const remembered = await findRememberedPick(auth.user.workspaceId, brand).catch(() => null);
  try {
    const { autoMatch, candidates } = await searchBrandCandidates(credentials, brand);
    return NextResponse.json({ status: "OK", autoMatch, candidates, remembered });
  } catch (error) {
    return NextResponse.json({
      status: "NETWORK_ERROR",
      error: error instanceof Error ? error.message : "쿠팡 브랜드 검색에 실패했습니다.",
      remembered,
    });
  }
}
