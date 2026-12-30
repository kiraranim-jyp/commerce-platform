/**
 * 🔵🔵 MI-CODE-03(CPO 정책 확정 2026-12-24) — 국내 가격 Evidence 의 «현재성» 과 레거시 링크 판정.
 *
 * 결정 A — 국내 가격 신선도
 *   관측 시점으로부터 30일 이내인 가격만 현재 국내 가격 집계·마진 계산에 쓴다.
 *   30일 초과 가격은 현재 집계에서 빼고 «과거 참고가격» 으로 보존한다(이력 삭제 0).
 *   🔴 국내 가격에만 적용한다 — 해외 원가의 환율·재고 정책과 섞지 않는다.
 *
 * 결정 B — 레거시 링크 Identity
 *   저장 링크에 명시적 판정(`cross_seller_verdict`)이 있고 그것이 SAME 이 아니면(SIMILAR ·
 *   PRESUMED_SAME(보류) · CONFLICT(제외)) 동일상품 가격 집계에 넣지 않는다.
 *   🔴 과거 `verified=true` · `STRONG_IDENTIFIER` 만으로 명시적 SIMILAR 를 덮어쓰지 않는다.
 *   🔴 판정 칸이 비어 있는(`null`) 레거시 링크는 기존 식별자 근거 규칙 그대로다 — 이 함수가
 *      새로 «승격» 하지도, 새로 «강등» 하지도 않는다(기존 Identity 정책 변경 금지).
 *
 * 🟢 순수 함수 — 상품 상세(market-intelligence)와 대시보드(compute-readiness)가 같은 술어를 쓴다.
 */

/** 결정 A 의 유효기간(일). */
export const DOMESTIC_PRICE_FRESHNESS_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 관측 경과일(내림). 관측 시각이 없거나 읽을 수 없으면 null — 추정하지 않는다. */
export function domesticObservationAgeDays(checkedAt: string | null | undefined, now: number = Date.now()): number | null {
  if (!checkedAt) return null;
  const t = new Date(checkedAt).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / DAY_MS));
}

/**
 * 30일 «이내»(경계 포함)면 현재 가격이다.
 * 🔴 관측 시각을 모르면 현재 가격으로 보지 않는다 — 「관측 시점 기준」 정책은 시점이 있어야 선다.
 */
export function isDomesticObservationFresh(checkedAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!checkedAt) return false;
  const t = new Date(checkedAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now - t <= DOMESTIC_PRICE_FRESHNESS_DAYS * DAY_MS;
}

/** 결정 B — 저장 링크의 명시적 판정이 SAME 이 아니면 동일상품 가격 집계 불가. */
export function isLegacyLinkVerdictBlocked(crossSellerVerdict: string | null | undefined): boolean {
  return crossSellerVerdict != null && crossSellerVerdict !== "SAME";
}

/**
 * 현재 집계에서 빠진 저장 링크 가격(과거 참고가격) — 사유는 해당하는 것을 전부 적는다.
 * 🔵 DOMESTIC-EVIDENCE-RECOVERY-01 — 기존 자격 판정 결과를 «화면 사유» 로 옮긴 둘을 더했다(새 판정 0):
 *   SELLER_INELIGIBLE  등록부 자격(`judgeLinkSourceDomesticMarketEligibility`)이 ELIGIBLE 이 아니다(비활성·미등록·GLOBAL·조회 불가)
 *   BASIS_INSUFFICIENT 식별 근거(`qualifiesForDomesticPriceAggregation`)가 가격 집계 자격에 못 미친다
 *   🔴 전에는 이 둘이 응답에서 «통째로» 사라져 화면이 「국내 후보가 없습니다」로 읽혔다(실측: Stamp Bloom 저장 링크 ₩202,000).
 *   🔴 집계 자격은 그대로다 — 이 줄은 현재 시장가격·마진에 들어가지 않는다.
 */
export type DomesticLinkReferenceReason = "STALE" | "NOT_SAME_VERDICT" | "SELLER_INELIGIBLE" | "BASIS_INSUFFICIENT";

export interface DomesticPriceEvidenceItem {
  sellerLabel: string;
  url: string | null;
  priceKrw: number;
  checkedAt: string | null;
  ageDays: number | null;
  /** SAVED_LINK = 저장 링크 관측 · CANDIDATE = 이번/저장된 후보 · NAVER = 네이버 쇼핑 관측 */
  origin: "SAVED_LINK" | "CANDIDATE" | "NAVER";
}

export interface DomesticLinkReferenceItem extends DomesticPriceEvidenceItem {
  reasons: DomesticLinkReferenceReason[];
  crossSellerVerdict: string | null;
  /** SELLER_INELIGIBLE 일 때 등록부 자격 값 그대로(DISABLED · NOT_REGISTERED · GLOBAL · REGISTRY_UNAVAILABLE). */
  sourceEligibility?: string | null;
}

/**
 * 🔵 DOMESTIC-EVIDENCE-CONTINUITY-01 — 마지막 후보 검색 기록(스냅샷 `workspace.searchRun`)의 요약.
 *    「후보 없음」 과 「검색 실패」·「수집했지만 저장되지 않음」·「기록 없음」 을 가르기 위한 «관측» 이다.
 *    🔴 판정·집계 입력이 아니다 — 화면 문장에만 쓴다. 기록이 없으면 null(지어내지 않는다).
 */
export interface LastSearchSummary {
  at: string | null;
  /** AI 후보 검색 호출이 실패했다(`search.failed === true`). */
  failed: boolean;
  /**
   * 🔵 SEARCH-INCOMPLETE-01 — 검색이 시간 안에 끝나지 않아 일부만 실행됐다(`search.timeout` · `search.partial`).
   *    실측(2026-12-27~28 배치 92건 중 45건): failed=false 라 「정상 실행 · 후보 없음」으로 읽혔다.
   */
  incomplete: boolean;
  httpStatus: number | null;
  /** 그 실행에서 모든 생산자가 모은 후보 수(시장별 · 판정 전). */
  candidates: { KR: number; OVERSEAS: number };
  /** 🔵 ACCESS-STATE — 접근 제한(CAPTCHA 등)으로 검색하지 못한 국내 판매처 수. 기록이 없던 과거 실행은 0. */
  domesticAccessBlocked: number;
}

export function summarizeLastSearchRun(searchRun: unknown): LastSearchSummary | null {
  if (!searchRun || typeof searchRun !== "object") return null;
  const r = searchRun as {
    at?: unknown;
    search?: { failed?: unknown; errorStatus?: unknown; timeout?: unknown; partial?: unknown } | null;
    funnel?: Record<string, { candidates?: unknown } | undefined> | null;
    domesticAccess?: { blockedShops?: unknown } | null;
  };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
  const status = r.search?.errorStatus;
  return {
    at: typeof r.at === "string" ? r.at : null,
    failed: r.search?.failed === true,
    incomplete: r.search?.timeout === true || r.search?.partial === true,
    httpStatus: status == null ? null : Number(status) || null,
    candidates: { KR: num(r.funnel?.KR?.candidates), OVERSEAS: num(r.funnel?.OVERSEAS?.candidates) },
    domesticAccessBlocked: Array.isArray(r.domesticAccess?.blockedShops) ? r.domesticAccess!.blockedShops.length : 0,
  };
}

/** URL 당 최신 관측 하나만 남긴다(같은 링크의 과거 행을 여러 줄로 세지 않는다). */
export function latestPerUrl<T extends { url: string | null; checkedAt: string | null }>(items: readonly T[]): T[] {
  const byKey = new Map<string, T>();
  for (const it of items) {
    const key = it.url ?? "";
    const prev = byKey.get(key);
    if (!prev || (it.checkedAt ?? "") > (prev.checkedAt ?? "")) byKey.set(key, it);
  }
  return [...byKey.values()].sort((a, b) => (b.checkedAt ?? "").localeCompare(a.checkedAt ?? ""));
}
