"use client";

import { blockerText } from "./blocker-text";
import {
  HUMAN_REVIEW_BUTTON,
  HUMAN_REVIEW_VALUES,
  SAVE_STATE_TEXT,
  type HumanReview,
  type ReviewSaveState,
} from "./GeminiTransientCandidates";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-G — **「판매자 확인 필요」 구역**(일반 검토 화면 · 진단 접힘 아님)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 서버(`run-domestic-price-check` `sellerConfirmationEvidence`)가 낸 후보를 **그대로** 그린다.
 *   NOT_LINKED                    서버 판정 보류 — 정식 동일상품 링크를 만들지 않았다
 *   LINKED_PENDING_CONFIRMATION   서버 판정 동일상품 — 근거(상품명/여러 특징)만 있어 국내 시장가 제외
 *
 * 🔴 판정·집계 계산 **0** — 모든 칸은 서버 값이다.
 * 🔴 셀러 버튼은 **기존 저장 경로**(`useCandidateReview` → `candidate-reviews` POST) 하나다.
 *    눌러도 화면이 링크를 만들지 않는다 — **다음 서버 조회가 재수집·재판정** 하고, SAME 일 때만 링크가 생긴다.
 */
export interface SellerConfirmationRow {
  domain: string;
  discoveredUrl: string;
  title: string | null;
  brand: string | null;
  modelCode: string | null;
  linkStatus: "NOT_LINKED" | "LINKED_PENDING_CONFIRMATION";
  identityStatus: "SAME" | "HOLD";
  crossSellerBlockers: string[];
  crossSellerConflicts: string[];
  matchReasons: string[];
  exclusionReason: string;
  sellerConfirmedSame: boolean;
  verifiedAt: string;
  priceAmount: number | null;
  priceCurrency: string | null;
}

export const SELLER_CONFIRMATION_HEADING = "판매자 확인 필요";
export const SELLER_CONFIRMATION_SCOPE =
  "아래 후보는 국내 시장가 계산에 아직 들어가지 않았습니다. 확인을 누르면 다음 분석에서 서버가 상품 페이지를 다시 확인하고, 동일상품으로 판정될 때만 반영합니다.";
export const IDENTITY_STATUS_TEXT: Record<SellerConfirmationRow["identityStatus"], string> = {
  SAME: "동일상품(근거 확인 대기)",
  HOLD: "판정 보류",
};
export const LINK_STATUS_TEXT: Record<SellerConfirmationRow["linkStatus"], string> = {
  NOT_LINKED: "정식 동일상품으로 등록되지 않음",
  LINKED_PENDING_CONFIRMATION: "동일상품으로 연결됨 · 시장가 반영 대기",
};

/** 🔴 판정 근거 문장 중 «상품명» 근거만 고른다(서버 문장 그대로 · 새로 만들지 않는다). */
function nameEvidence(reasons: readonly string[]): string | null {
  return reasons.find((r) => r.includes("핵심 상품명") || r.includes("브랜드+상품명")) ?? null;
}

export function SellerConfirmationSection({
  rows,
  originTitle = null,
  originUrl = null,
  review = {},
  saveState = {},
  onReview,
}: {
  rows: readonly SellerConfirmationRow[] | null | undefined;
  originTitle?: string | null;
  originUrl?: string | null;
  review?: Record<string, HumanReview>;
  saveState?: Record<string, ReviewSaveState>;
  onReview?: (url: string, verdict: HumanReview) => void;
}) {
  if (!rows || rows.length === 0) return null;
  return (
    <div data-testid="seller-confirmation" className="mt-3 rounded-md border border-border bg-surface p-3">
      <p className="text-[12px] font-medium text-text-primary">{SELLER_CONFIRMATION_HEADING}</p>
      <p data-testid="seller-confirmation-scope" className="mt-0.5 text-[11px] text-text-tertiary">
        {SELLER_CONFIRMATION_SCOPE}
      </p>
      <p data-testid="seller-confirmation-origin" className="mt-1 text-[11px] text-text-secondary">
        원상품: {originTitle ?? "확인 불가"}
        {originUrl ? (
          <>
            {" · "}
            <a href={originUrl} target="_blank" rel="noreferrer" className="underline">
              원상품 페이지
            </a>
          </>
        ) : null}
      </p>
      <ul className="mt-2 space-y-2">
        {rows.map((row) => {
          const differences = [...row.crossSellerConflicts, ...row.crossSellerBlockers];
          const saved = saveState[row.discoveredUrl];
          return (
            <li key={row.discoveredUrl} data-testid="seller-confirmation-row" className="rounded border border-border-subtle p-2">
              <a href={row.discoveredUrl} target="_blank" rel="noreferrer" className="text-[12px] text-text-primary underline">
                {row.title ?? row.domain}
              </a>
              <span className="ml-1 text-[11px] text-text-tertiary">{row.domain}</span>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-[11px] text-text-secondary">
                <dt>브랜드</dt>
                <dd data-testid="seller-confirmation-brand">{row.brand ?? "확인 불가"}</dd>
                <dt>품번</dt>
                <dd data-testid="seller-confirmation-code">{row.modelCode ?? "확인 불가"}</dd>
                <dt>상품명</dt>
                <dd data-testid="seller-confirmation-name">{nameEvidence(row.matchReasons) ?? "일치 근거 없음"}</dd>
                <dt>판정</dt>
                <dd data-testid="seller-confirmation-identity">
                  {IDENTITY_STATUS_TEXT[row.identityStatus]} · {LINK_STATUS_TEXT[row.linkStatus]}
                </dd>
                <dt>차이</dt>
                <dd data-testid="seller-confirmation-differences">
                  {differences.length > 0 ? differences.map((d) => blockerText(d)).join(" · ") : "관찰된 차이 없음"}
                </dd>
                <dt>시장가</dt>
                <dd data-testid="seller-confirmation-exclusion">{row.exclusionReason}</dd>
                <dt>재검증</dt>
                <dd data-testid="seller-confirmation-verified">
                  {new Date(row.verifiedAt).toLocaleString("ko-KR")} 서버 재확인
                  {row.sellerConfirmedSame ? " · 판매자 확인 기록 있음" : ""}
                </dd>
              </dl>
              {onReview ? (
                <div data-testid="seller-confirmation-actions" className="mt-1 flex flex-wrap gap-1">
                  {HUMAN_REVIEW_VALUES.map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={review[row.discoveredUrl] === v}
                      onClick={() => onReview(row.discoveredUrl, v)}
                      className="rounded border border-border px-2 py-0.5 text-[11px]"
                    >
                      {HUMAN_REVIEW_BUTTON[v]}
                    </button>
                  ))}
                  {saved ? (
                    <span data-testid="seller-confirmation-save" className="text-[11px] text-text-tertiary">
                      {SAVE_STATE_TEXT[saved]}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
