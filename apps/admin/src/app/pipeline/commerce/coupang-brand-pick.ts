/**
 * 🔵 COUPANG-BRAND-PICK-01(CEO 2027-01-01) — 쿠팡 브랜드 연결 상태를 «하나의 순수 함수» 로 정한다.
 *
 * 운영 실측: Sergio Tacchini 폴로가 준비도 🟢 였는데 쿠팡이 「브랜드 ID가 필요합니다」로 거절했다.
 * 쿠팡 목록엔 한글 「세르지오타키니」(KR-22190)만 있어 영어 이름 검색이 0건이었다.
 *
 *   PICKED        셀러가 고른 값이 있다                       → 통과
 *   AUTO          전체 이름 검색으로 자동 연결된다(기존 동작) → 통과
 *   REMEMBERED    같은 브랜드에 전에 고른 값이 있다           → 자동 적용 후 통과
 *   NEEDS_PICK    후보는 있는데 자동 연결이 안 된다           → 🔴 막음(셀러가 고른다)
 *   NOT_FOUND     후보도 없다                                 → 🔴 막음(WING 브랜드 등록 필요)
 *   CHECK_FAILED  검색 자체가 실패했다                        → 🔴 막음(다시 확인)
 *   LOADING / NOT_APPLICABLE(브랜드 없음·쿠팡 미연결)        → 막지 않음(판단 근거 없음)
 */
export type CoupangBrandMatch = { brandId: string; brandName: string };

export type CoupangBrandCandidatesResponse =
  | { status: "OK"; autoMatch: CoupangBrandMatch | null; candidates: CoupangBrandMatch[]; remembered: CoupangBrandMatch | null }
  | { status: "NETWORK_ERROR"; error?: string; remembered: CoupangBrandMatch | null }
  | { status: "NO_BRAND" | "NOT_CONFIGURED" };

export type CoupangBrandStatus =
  | { kind: "PICKED"; match: CoupangBrandMatch }
  | { kind: "AUTO"; match: CoupangBrandMatch }
  | { kind: "REMEMBERED"; match: CoupangBrandMatch }
  | { kind: "NEEDS_PICK"; candidates: CoupangBrandMatch[] }
  | { kind: "NOT_FOUND" }
  | { kind: "CHECK_FAILED"; error?: string }
  | { kind: "LOADING" }
  | { kind: "NOT_APPLICABLE" };

export function resolveCoupangBrandStatus(
  pick: CoupangBrandMatch | undefined | null,
  response: CoupangBrandCandidatesResponse | null,
): CoupangBrandStatus {
  if (pick?.brandId) return { kind: "PICKED", match: pick };
  if (!response) return { kind: "LOADING" };
  if (response.status !== "OK" && response.status !== "NETWORK_ERROR") return { kind: "NOT_APPLICABLE" };
  if (response.remembered?.brandId) return { kind: "REMEMBERED", match: response.remembered };
  if (response.status === "NETWORK_ERROR") return { kind: "CHECK_FAILED", error: response.error };
  if (response.autoMatch) return { kind: "AUTO", match: response.autoMatch };
  if (response.candidates.length > 0) return { kind: "NEEDS_PICK", candidates: response.candidates };
  return { kind: "NOT_FOUND" };
}

/** 등록을 막는 상태인가. 🔴 LOADING·NOT_APPLICABLE 은 막지 않는다(근거 없이 막지 않는다). */
export function isCoupangBrandBlocking(status: CoupangBrandStatus): boolean {
  return status.kind === "NEEDS_PICK" || status.kind === "NOT_FOUND" || status.kind === "CHECK_FAILED";
}

export function coupangBrandBlockingHint(status: CoupangBrandStatus): string | undefined {
  if (status.kind === "NEEDS_PICK") return "쿠팡 브랜드 목록에서 이 상품의 브랜드를 골라 주세요.";
  if (status.kind === "NOT_FOUND")
    return "쿠팡 브랜드 목록에 이 브랜드가 없습니다 — WING 브랜드 관리에서 브랜드를 등록해야 합니다.";
  if (status.kind === "CHECK_FAILED") return "쿠팡 브랜드를 확인하지 못했습니다 — 다시 확인해 주세요.";
  return undefined;
}
