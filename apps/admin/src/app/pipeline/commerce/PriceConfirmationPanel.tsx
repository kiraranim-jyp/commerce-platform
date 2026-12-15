"use client";

import { useCallback, useEffect, useState } from "react";
import { formatKrw } from "@commerce/pricing";
import {
  CONFIRMATION_FAILURE_TITLE,
  CONFIRMATION_STATE_COPY,
  SELECTION_METHOD_LABEL,
  classifyConfirmationFailure,
  resolveSelectionMethod,
  resolveConfirmationState,
  type ConfirmationFailureKind,
  type PriceConfirmationStatus,
} from "./price-confirmation-view";

/**
 * 🔴🔴 TRUST-01F STEP 7 — 판매자가 «실제 등록 가격» 을 보고 명시적으로 확정하는 화면.
 *
 * 흐름: 서버 상태 조회(GET) → 원가 미확정 안내 확인 → 확정 API(POST · 서버가 다시 검증·기록)
 *       → **성공한 가격만** `onConfirmed` 로 넘긴다(호출부가 priceOverrideKrw/채널 가격에 반영 → 자동 스냅샷 저장).
 * 🔴 클라이언트 상태만 바꿔 「확정 완료」로 보이게 하는 길이 없다 — 확정 표시는 서버가 돌려준 ACTIVE 기록에서만 온다.
 * 🔴 원가 미확정이면 권장가(A)를 그리지 않는다(서버도 내려주지 않는다). A 와 셀러 입력값을 한 칸에 섞지 않는다.
 */
export function PriceConfirmationPanel({
  snapshotId,
  scope,
  channel = null,
  channelLabel,
  currentPriceKrw,
  onConfirmed,
}: {
  snapshotId: string | null | undefined;
  scope: "PRODUCT" | "CHANNEL";
  channel?: "smartstore" | "coupang" | null;
  channelLabel?: string;
  /** 지금 등록에 쓰일 가격(상품 최종 판매가격 또는 채널 가격). 셀러가 입력칸에서 바꿀 수 있다. */
  currentPriceKrw: number | null;
  onConfirmed: (priceKrw: number) => void;
}) {
  const [draft, setDraft] = useState<string>(currentPriceKrw != null ? String(currentPriceKrw) : "");
  const [status, setStatus] = useState<PriceConfirmationStatus | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ kind: ConfirmationFailureKind; message: string } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitFailure, setSubmitFailure] = useState<{ kind: ConfirmationFailureKind; message: string } | null>(null);
  const [lastConfirmed, setLastConfirmed] = useState<{ price: number; at: string } | null>(null);

  useEffect(() => {
    setDraft(currentPriceKrw != null ? String(currentPriceKrw) : "");
  }, [currentPriceKrw]);

  const draftPrice = (() => {
    const n = Number(draft);
    return Number.isInteger(n) && n > 0 ? n : null;
  })();

  const load = useCallback(async () => {
    if (!snapshotId) return;
    const qs = new URLSearchParams({ scope });
    if (channel) qs.set("channel", channel);
    if (draftPrice != null) qs.set("price", String(draftPrice));
    try {
      const res = await fetch(`/api/snapshots/${snapshotId}/price-confirmation?${qs.toString()}`);
      const json = (await res.json().catch(() => null)) as (PriceConfirmationStatus | { ok: false; code?: string; message?: string }) | null;
      if (!res.ok || !json || json.ok !== true) {
        const fail = json as { code?: string; message?: string } | null;
        setStatus(null);
        setLoadFailure({ kind: classifyConfirmationFailure(fail?.code), message: fail?.message ?? "가격 확정 상태를 불러오지 못했습니다." });
        return;
      }
      setLoadFailure(null);
      setStatus(json);
    } catch {
      setStatus(null);
      setLoadFailure({ kind: "SERVER_ERROR", message: "가격 확정 상태를 불러오지 못했습니다." });
    }
  }, [snapshotId, scope, channel, draftPrice]);

  useEffect(() => {
    // 입력 중 매 글자마다 서버를 부르지 않는다(옵션별 가격 미리보기는 잠깐 멈춘 뒤 다시 계산).
    const timer = setTimeout(() => void load(), 400);
    return () => clearTimeout(timer);
  }, [load]);

  if (!snapshotId) {
    return (
      <p data-testid="price-confirmation-no-snapshot" className="mt-2 text-xs text-text-secondary">
        상품을 저장한 뒤 판매가격을 확정할 수 있습니다.
      </p>
    );
  }

  const state = status ? resolveConfirmationState(status, currentPriceKrw) : null;
  const unresolved = status?.costStatus === "UNRESOLVED";
  const selectionMethod = status ? resolveSelectionMethod(status, draftPrice) : "MANUAL_ENTERED";

  async function confirm() {
    if (draftPrice == null) {
      setSubmitFailure({ kind: "INVALID_INPUT", message: "확정할 판매가격(원)을 입력해 주세요." });
      return;
    }
    setSubmitting(true);
    setSubmitFailure(null);
    try {
      const res = await fetch(`/api/snapshots/${snapshotId}/price-confirmation`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          price: draftPrice,
          currency: "KRW",
          scope,
          ...(scope === "CHANNEL" ? { channel } : {}),
          acknowledgeCostUnresolved: acknowledged,
          priceSelectionMethod: selectionMethod,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; code?: string; message?: string; confirmedPrice?: number } | null;
      // 🔴 서버가 ok:true 와 확정 금액을 돌려준 경우에만 성공이다.
      if (!res.ok || json?.ok !== true || json.confirmedPrice !== draftPrice) {
        setSubmitFailure({ kind: classifyConfirmationFailure(json?.code), message: json?.message ?? "가격 확정을 기록하지 못했습니다." });
        return;
      }
      setLastConfirmed({ price: draftPrice, at: new Date().toISOString() });
      setAcknowledged(false);
      onConfirmed(draftPrice);
      await load();
    } catch {
      setSubmitFailure({ kind: "SERVER_ERROR", message: "가격 확정을 기록하지 못했습니다(네트워크 오류)." });
    } finally {
      setSubmitting(false);
    }
  }

  const title = scope === "CHANNEL" ? `${channelLabel ?? channel} 채널 판매가격 확정` : "상품 판매가격 확정";

  return (
    <section data-testid="price-confirmation-panel" data-scope={scope} data-channel={channel ?? ""} className="mt-2 rounded-lg border border-border px-4 py-3 text-sm">
      <p className="text-sm font-medium text-text-primary">{title}</p>

      {loadFailure && (
        <p data-testid="price-confirmation-load-failure" data-kind={loadFailure.kind} className="mt-1.5 rounded border border-error/30 bg-error-soft px-2 py-1 text-xs text-error">
          {CONFIRMATION_FAILURE_TITLE[loadFailure.kind]} — {loadFailure.message}
        </p>
      )}

      {status && state && (
        <>
          <p data-testid="price-confirmation-state" data-state={state} className="mt-1.5 text-xs text-text-secondary">
            {CONFIRMATION_STATE_COPY[state]}
          </p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-text-secondary">해외 원본 상품 가격</dt>
            <dd data-testid="pc-original-price">
              {status.originalPrice.amount != null && status.originalPrice.currency
                ? `${status.originalPrice.currency} ${status.originalPrice.amount}`
                : "확인 불가"}
            </dd>
            <dt className="text-text-secondary">원가 확인 상태</dt>
            <dd data-testid="pc-cost-status" data-status={status.costStatus}>
              {unresolved ? `미확정(${status.costUnresolvedReason ?? "사유 미상"}) — 확인된 소싱 원가가 없습니다` : "확인됨"}
            </dd>
            {/* 🔴 A 는 원가가 확인된 경우에만 그린다(서버도 미확정이면 null). */}
            {!unresolved && status.serverRecommendedPrice != null && (
              <>
                <dt className="text-text-secondary">시스템 권장가격(A)</dt>
                <dd data-testid="pc-recommended">{formatKrw(status.serverRecommendedPrice)}</dd>
              </>
            )}
            <dt className="text-text-secondary">판매자 입력 가격</dt>
            <dd>
              <span className="text-text-secondary">₩</span>
              <input
                data-testid="pc-price-input"
                inputMode="numeric"
                value={draft}
                onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
                className="ml-1 w-28 rounded border border-border px-1.5 py-0.5 text-sm font-semibold"
              />
            </dd>
            <dt className="text-text-secondary">환율·반올림 기준</dt>
            <dd data-testid="pc-pricing-basis">
              {status.pricingBasis.emergency ? (
                <span data-testid="pc-emergency-rate" className="font-medium text-warning">
                  ⚠️ 비상 고정 환율(실시간·최근 환율 조회 실패)
                </span>
              ) : status.pricingBasis.rateSource === "frankfurter" ? (
                "실시간 환율"
              ) : (
                "마지막 정상 환율"
              )}
              {status.pricingBasis.rateDate ? `(${status.pricingBasis.rateDate})` : ""} · {status.pricingBasis.roundingUnit.toLocaleString()}원 단위
            </dd>
            <dt className="text-text-secondary">확인 대상 상품</dt>
            <dd data-testid="pc-snapshot" className="truncate font-mono">{status.snapshotId}</dd>
            <dt className="text-text-secondary">현재 확정 기록</dt>
            <dd data-testid="pc-active-confirmation">
              {status.activeConfirmation
                ? `${formatKrw(status.activeConfirmation.confirmedPrice)}${status.activeConfirmation.confirmedAt ? ` · ${status.activeConfirmation.confirmedAt.slice(0, 16).replace("T", " ")}` : ""}`
                : "없음"}
              {status.activeConfirmation?.priceSelectionMethod
                ? ` · ${SELECTION_METHOD_LABEL[status.activeConfirmation.priceSelectionMethod]}`
                : ""}
              {status.activeConfirmation?.fx?.emergency ? " · 비상 고정 환율로 확정됨" : ""}
            </dd>
            <dt className="text-text-secondary">이번 확정의 선택 방식</dt>
            <dd data-testid="pc-selection-method" data-method={selectionMethod}>
              {SELECTION_METHOD_LABEL[selectionMethod]}
            </dd>
          </dl>

          {status.optionPrices && status.optionPrices.length > 0 && (
            <table data-testid="pc-option-prices" className="mt-2 w-full text-xs">
              <thead>
                <tr className="text-text-secondary">
                  <th className="text-left font-normal">옵션</th>
                  <th className="text-right font-normal">옵션별 판매가격</th>
                </tr>
              </thead>
              <tbody>
                {status.optionPrices.map((o) => (
                  <tr key={o.variantId}>
                    <td>{Object.entries(o.optionValues).map(([k, v]) => `${k}: ${v}`).join(" / ") || o.variantId}</td>
                    <td className="text-right">{formatKrw(o.finalKrw)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {status.unresolvedOptionIds && status.unresolvedOptionIds.length > 0 && (
            <p data-testid="pc-option-unresolved" className="mt-1 text-xs text-error">
              환율을 확인하지 못한 옵션이 {status.unresolvedOptionIds.length}개 있어 확정할 수 없습니다.
            </p>
          )}
          {status.priceEqualsRecommended && (
            <p data-testid="pc-equals-recommended" className="mt-1 text-xs text-error">
              원가가 확인되지 않은 상품은 시스템 권장가격과 같은 금액으로 확정할 수 없습니다. 판매가격을 직접 정해 주세요.
            </p>
          )}

          {unresolved && (
            <label className="mt-2 flex items-start gap-1.5 text-xs text-warning">
              <input
                data-testid="pc-ack"
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5"
              />
              원가가 확인되지 않았다는 것을 알고, 이 가격으로 판매하겠습니다.
            </label>
          )}
          <button
            type="button"
            data-testid="pc-confirm"
            disabled={submitting || draftPrice == null || (unresolved && !acknowledged)}
            onClick={() => void confirm()}
            className="mt-2 rounded border border-primary px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
          >
            {submitting ? "확정 중…" : "이 가격으로 확정"}
          </button>
        </>
      )}

      {submitFailure && (
        <p data-testid="price-confirmation-failure" data-kind={submitFailure.kind} className="mt-1.5 rounded border border-error/30 bg-error-soft px-2 py-1 text-xs text-error">
          {CONFIRMATION_FAILURE_TITLE[submitFailure.kind]} — {submitFailure.message}
        </p>
      )}
      {lastConfirmed && !submitFailure && (
        <p data-testid="price-confirmation-success" className="mt-1.5 text-xs text-success">
          {formatKrw(lastConfirmed.price)}으로 확정했습니다.
        </p>
      )}
    </section>
  );
}
