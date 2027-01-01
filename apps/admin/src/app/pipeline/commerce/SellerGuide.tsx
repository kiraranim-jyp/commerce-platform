"use client";

/**
 * 🔵 SELLER-PRICE-GUIDE-01(CEO 2027-01-01) — 가격 비교 카드 아래 가이드 두 줄. 접힘 없이 바로 보인다.
 *    「가져오면 얼마?」 · 「이 가격에 팔아도 될까?」
 */
import type { SellerGuideItem } from "./seller-guide";

const TONE = { ok: "border-green-200 bg-green-50", warn: "border-amber-200 bg-amber-50", bad: "border-red-200 bg-red-50" } as const;

export function SellerGuide({ items }: { items: SellerGuideItem[] }) {
  if (items.length === 0) return null;
  return (
    <div data-testid="seller-guide" className="mb-3 grid gap-2 md:grid-cols-2">
      {items.map((it) => (
        <div key={it.key} data-testid={`seller-guide-${it.key}`} className={`rounded-lg border p-3 ${TONE[it.tone]}`}>
          <p className="text-xs font-semibold text-gray-600">{it.question}</p>
          <p className="mt-1 text-sm text-gray-900">{it.answer}</p>
        </div>
      ))}
    </div>
  );
}
