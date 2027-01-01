"use client";

/**
 * 🔵 SELLER-PRICE-CARDS-01(CEO 2027-01-01) — 「상세 근거 보기」의 첫 화면. 필수 근거 네 줄만.
 *    원가 · 남는 돈 · 국내 기준 · 원가 제외. 나머지 전체 분석은 그 아래 접힘 안에 그대로 있다.
 */
import type { EvidenceLine } from "./seller-evidence-brief";

export function SellerEvidenceBrief({ lines }: { lines: EvidenceLine[] }) {
  if (lines.length === 0) return null;
  return (
    <dl data-testid="seller-evidence-brief" className="mt-2 mb-3 rounded-lg border border-gray-200 bg-white p-3 text-sm">
      {lines.map((l) => (
        <div key={l.key} data-testid={`seller-evidence-${l.key}`} className="flex gap-3 py-1">
          <dt className="w-16 shrink-0 text-xs font-medium leading-5 text-gray-500">{l.label}</dt>
          <dd className={l.tone === "bad" ? "text-red-600" : l.tone === "ok" ? "text-gray-900" : "text-gray-700"}>{l.text}</dd>
        </div>
      ))}
    </dl>
  );
}
