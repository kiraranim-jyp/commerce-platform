/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 SAVED-CANDIDATE-RECHECK (CPO 제한 승인 2026-12-25) — 저장된 국내 후보 URL 만 다시 확인한다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 목적: 이미 찾은 국내 후보의 가격 근거를 «검색 없이» 다시 관측해 30일 신선도를 회복한다.
 *
 * 🔴 허용 범위(CPO):
 *    - 입력은 `candidate_reviews` 에 저장된 URL 뿐 · 검색 0회 · 신규 provider 0 · 후보 확장 0
 *    - 영구 링크 생성 0 · 사람 판정 변경 0
 *    - 가격이 «확인된»(VERIFIED_CURRENT + 금액 있음) 후보만 관측으로 기록한다 —
 *      실패·접속 불가·가격 미확인이면 기존 가격과 관측 시각을 그대로 둔다
 *    - 사람 DIFFERENT 후보는 다시 열지 않는다
 *    - 상품 하나씩 수동 실행만 — 자동·예약·일괄(/today) 연결 금지
 *
 * 이 파일은 «무엇을 다시 열고, 무엇을 기록하는가» 를 정하는 순수 함수만 둔다(네트워크·DB 0).
 */
import { reviewKey, type CandidateReviewRow, type ReviewSource } from "./candidate-review";

/** 🟢 한 상품에서 다시 여는 URL 의 상한 — 기존 셀러 URL 입력 상한과 같은 값을 호출부가 넘긴다. */
export interface SavedRecheckSelection {
  urls: string[];
  /** 저장 행의 원래 출처 — 관측 기록이 출처를 덮지 않도록 그대로 돌려준다. */
  sourceByKey: Map<string, ReviewSource>;
  skipped: { humanDifferent: number; notDomestic: number; notEligibleSeller: number; overLimit: number };
}

export function selectSavedRecheckUrls(
  rows: readonly CandidateReviewRow[],
  opts: {
    /** 사람 DIFFERENT 재사용 키(ceo_judgments) — 행의 판정과 같이 본다(MI 복원과 같은 규칙). */
    differentKeys: ReadonlySet<string>;
    /** 사람 판정이 엇갈린 키 — 행의 DIFFERENT 를 무효로 하지 않는다(MI 복원과 같은 규칙). */
    conflictKeys: ReadonlySet<string>;
    /** 등록·활성 국내 판매처인가 — MI 의 국내 집계 자격과 같은 술어를 호출부가 넘긴다. */
    isEligibleSeller: (domain: string | null) => boolean;
    max: number;
  },
): SavedRecheckSelection {
  const skipped = { humanDifferent: 0, notDomestic: 0, notEligibleSeller: 0, overLimit: 0 };
  const urls: string[] = [];
  const sourceByKey = new Map<string, ReviewSource>();
  for (const r of rows) {
    const key = reviewKey(r.candidateUrl);
    if (sourceByKey.has(key)) continue;
    const humanDifferent =
      opts.differentKeys.has(key) || (r.humanVerdict === "DIFFERENT" && !opts.conflictKeys.has(key));
    if (humanDifferent) {
      skipped.humanDifferent += 1;
      continue;
    }
    if (r.market !== "KR") {
      skipped.notDomestic += 1;
      continue;
    }
    if (!opts.isEligibleSeller(r.candidateDomain)) {
      skipped.notEligibleSeller += 1;
      continue;
    }
    if (urls.length >= opts.max) {
      skipped.overLimit += 1;
      continue;
    }
    urls.push(r.candidateUrl);
    sourceByKey.set(key, r.source);
  }
  return { urls, sourceByKey, skipped };
}

/**
 * 🔴 «가격 관측 성공» 만 기록 대상으로 남긴다.
 *    금액이 없거나 확인되지 않은 가격(VERIFIED_CURRENT 아님)은 기록하지 않는다 —
 *    기록하면 관측 시각이 새로 찍혀 확인되지 않은 가격이 신선해진다.
 *    고른 URL 이 아닌 후보(다시 연 URL 이 아닌 것)도 기록하지 않는다.
 */
/**
 * 🔴 기록 조건(CPO STEP 2-B · 넷 중 하나라도 실패면 기록 0 ⟹ 기존 가격·last_seen_at 보존):
 *  ① 접속    — 증거가 없다(UNREACHABLE·상품 페이지 아님 등은 생산자가 이미 떨군다)
 *  ② 가격    — 금액 없음 · VERIFIED_CURRENT 아님
 *  ③ 통화    — KRW 가 아니거나 시장이 KR 이 아니다(국내 행을 외화·해외로 덮지 않는다)
 *  ④ 식별    — 재판정이 CONFLICT · tier EXCLUDED · 사람 DIFFERENT 재사용 키
 */
export type RecheckRejectReason = "PRICE" | "CURRENCY" | "IDENTITY";

export function recheckRejectReason(e: {
  priceAmount: number | null;
  priceStatus?: string | null;
  priceCurrency?: string | null;
  market?: string | null;
  crossSellerVerdict?: string | null;
  priceTier?: string | null;
  ceoConfirmedDifferent?: boolean;
}): RecheckRejectReason | null {
  if (e.priceAmount == null || !Number.isFinite(e.priceAmount) || e.priceStatus !== "VERIFIED_CURRENT") return "PRICE";
  if ((e.priceCurrency ?? "").trim().toUpperCase() !== "KRW" || e.market !== "KR") return "CURRENCY";
  if (e.ceoConfirmedDifferent === true || e.crossSellerVerdict === "CONFLICT" || e.priceTier === "EXCLUDED") return "IDENTITY";
  return null;
}

export function selectRecheckObservations<
  T extends Parameters<typeof recheckRejectReason>[0] & { discoveredUrl: string },
>(
  evidence: readonly T[],
  selection: Pick<SavedRecheckSelection, "sourceByKey">,
): { observed: (T & { source: ReviewSource })[]; notObserved: number; rejected: Record<RecheckRejectReason, number> } {
  const observed: (T & { source: ReviewSource })[] = [];
  const rejected: Record<RecheckRejectReason, number> = { PRICE: 0, CURRENCY: 0, IDENTITY: 0 };
  let notObserved = 0;
  for (const e of evidence) {
    const source = selection.sourceByKey.get(reviewKey(e.discoveredUrl));
    if (!source) continue;
    const reason = recheckRejectReason(e);
    if (reason) {
      rejected[reason] += 1;
      notObserved += 1;
      continue;
    }
    observed.push({ ...e, source });
  }
  return { observed, notObserved, rejected };
}

/**
 * 🔴 상품별 단일 실행(프로세스 안). 같은 키가 진행 중이면 false — 호출부가 409 로 돌려준다.
 *    🔴 인스턴스 간 보장은 없다(그러려면 DB 잠금 = 구조 변경).
 */
const inFlightRechecks = new Set<string>();
export function tryAcquireRecheck(key: string): boolean {
  if (inFlightRechecks.has(key)) return false;
  inFlightRechecks.add(key);
  return true;
}
export function releaseRecheck(key: string): void {
  inFlightRechecks.delete(key);
}
