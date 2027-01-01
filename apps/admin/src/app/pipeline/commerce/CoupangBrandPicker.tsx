"use client";

import { useEffect } from "react";
import type { CoupangBrandMatch, CoupangBrandStatus } from "./coupang-brand-pick";

/**
 * 🔵 COUPANG-BRAND-PICK-01 — 쿠팡 탭 ① 기본 상품정보의 「쿠팡 브랜드」 칸.
 * 상태 판정은 resolveCoupangBrandStatus 하나가 한다 — 이 컴포넌트는 그리기만 한다.
 * 🔴 REMEMBERED(같은 브랜드에 전에 고른 값)는 화면이 «셀러 선택» 으로 옮겨 저장한다.
 */
export function CoupangBrandPicker({
  status,
  onPick,
  onRetry,
}: {
  status: CoupangBrandStatus;
  onPick: (match: CoupangBrandMatch | null) => void;
  onRetry: () => void;
}) {
  const remembered = status.kind === "REMEMBERED" ? status.match : null;
  useEffect(() => {
    if (remembered) onPick(remembered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remembered?.brandId]);

  if (status.kind === "NOT_APPLICABLE") return null;

  return (
    <div data-testid="coupang-brand-picker" className="col-span-full rounded-md border border-border px-3 py-2 text-xs">
      <p className="font-medium text-text-secondary">쿠팡 브랜드</p>
      {status.kind === "LOADING" && <p className="mt-1 text-text-tertiary">쿠팡 브랜드 목록을 확인하는 중…</p>}
      {(status.kind === "AUTO" || status.kind === "REMEMBERED") && (
        <p className="mt-1 text-text-primary" data-testid="coupang-brand-auto">
          🟢 {status.match.brandName} ({status.match.brandId}) — 자동 연결됩니다
        </p>
      )}
      {status.kind === "PICKED" && (
        <p className="mt-1 text-text-primary" data-testid="coupang-brand-picked">
          🟢 {status.match.brandName} ({status.match.brandId}) — 선택됨{" "}
          <button type="button" className="ml-1 underline text-text-tertiary" onClick={() => onPick(null)}>
            다시 고르기
          </button>
        </p>
      )}
      {status.kind === "NEEDS_PICK" && (
        <div className="mt-1" data-testid="coupang-brand-needs-pick">
          <p className="text-warning">
            🟠 쿠팡 브랜드 목록에서 브랜드 이름으로 바로 찾지 못했습니다. 이 상품의 브랜드를 골라 주세요 — 쿠팡은 브랜드를
            목록에서 고른 값으로만 등록을 받습니다.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {status.candidates.map((c) => (
              <button
                key={c.brandId}
                type="button"
                data-coupang-brand-candidate={c.brandId}
                className="rounded border border-border px-2 py-0.5 hover:bg-background"
                onClick={() => onPick(c)}
              >
                {c.brandName} <span className="text-text-tertiary">({c.brandId})</span>
              </button>
            ))}
          </div>
          <p className="mt-1 text-text-tertiary">목록에 이 브랜드가 없으면 WING 브랜드 관리에서 먼저 등록해야 합니다.</p>
        </div>
      )}
      {status.kind === "NOT_FOUND" && (
        <p className="mt-1 text-error" data-testid="coupang-brand-not-found">
          🔴 쿠팡 브랜드 목록에 이 브랜드가 없습니다 — WING 브랜드 관리에서 브랜드를 등록해야 쿠팡에 등록할 수 있습니다.
        </p>
      )}
      {status.kind === "CHECK_FAILED" && (
        <p className="mt-1 text-error" data-testid="coupang-brand-check-failed">
          🔴 쿠팡 브랜드를 확인하지 못했습니다.{" "}
          <button type="button" className="underline" onClick={onRetry}>
            다시 확인
          </button>
        </p>
      )}
    </div>
  );
}
