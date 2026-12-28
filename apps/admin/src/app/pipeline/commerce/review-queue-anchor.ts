"use client";

import { useEffect, useRef } from "react";
import { REVIEW_QUEUE_ANCHOR_ID } from "./review-pending-count";

/**
 * 🔵 REVIEW-ENTRY-01(CPO 승인 2026-12-28) — 목록 배지(`#mi-review-queue`)로 들어온 경우에만 검토 영역을 펼치고 그 자리로 간다.
 *
 * 🔴 비교목록표(`MarketPriceComparison`)는 «상태·효과를 만들지 않는다» 는 계약이 있다(REV-02 C-1 · E-3 · UX-06-d).
 *    그 계약을 풀지 않고 이 동작만 이 파일로 옮겼다 — 화면 데이터·판정·저장에는 닿지 않는다(DOM 의 open 한 칸).
 * 🔴 평소에는 접힘 그대로다(JSX 에 열림 속성을 붙이지 않는다 — 보류 후보가 「유력 후보」로 읽히는 2026-09-19 사고 기전).
 */
export function useReviewQueueAnchor(mounted: boolean) {
  const ref = useRef<HTMLDetailsElement | null>(null);
  useEffect(() => {
    if (!mounted || typeof window === "undefined") return;
    if (window.location.hash !== `#${REVIEW_QUEUE_ANCHOR_ID}`) return;
    const el = ref.current;
    if (!el) return;
    el.open = true;
    el.scrollIntoView?.({ block: "start" });
  }, [mounted]);
  return ref;
}
