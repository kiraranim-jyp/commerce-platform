import {
  applyDomesticPriceEligibility,
  selectReviewQueue,
  type DomesticPriceEligibility,
} from "./mi-same-candidates";
import type { GeminiTransientRow } from "./GeminiTransientCandidates";

/**
 * 🔵 REVIEW-ENTRY-01(CPO 승인 2026-12-28) — 상품 목록의 「국내 검토 대기 N건」.
 *
 * 🔴 새 선택 규칙을 만들지 않는다 — 상세 화면(`ReviewQueueSection`)이 처음 열릴 때와 «같은 입력» 으로
 *    «같은 선택 함수» 를 부른다: 저장된 후보 행 → 국내 가격 적격성 적용 → `selectReviewQueue(…, "KR", 원상품)`.
 *    두 화면이 다른 숫자를 내면 운영자가 어느 쪽도 믿지 못한다.
 * 🔴 순수 함수다 — 분석·후보 재생성·DB 쓰기·외부 호출 0.
 */
export function countDomesticReviewPending(
  rows: readonly GeminiTransientRow[] | null | undefined,
  eligibility: DomesticPriceEligibility | null | undefined,
  origin: { brand?: string | null; modelCode?: string | null; title?: string | null } | null,
): number {
  const eligible = applyDomesticPriceEligibility(rows ?? null, eligibility);
  if (eligible == null) return 0;
  return selectReviewQueue(eligible, "KR", origin).length;
}

/** 목록 배지 → 상세 검토 영역. 상세의 `<details>` 가 이 id 와 주소의 `#` 을 보고 펼친다. */
export const REVIEW_QUEUE_ANCHOR_ID = "mi-review-queue";

export function reviewQueueHref(snapshotId: string): string {
  return `/pipeline?resume=${encodeURIComponent(snapshotId)}#${REVIEW_QUEUE_ANCHOR_ID}`;
}
