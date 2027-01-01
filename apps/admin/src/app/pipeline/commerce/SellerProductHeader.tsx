"use client";

/**
 * 🔵 SELLER-PRODUCT-HEADER-01(CEO 2027-01-01) — 가격 비교 위 «원본 상품» 한 장.
 *    「최초 상품정보에 원본 URL 과 이미지, 기본정보(가격, 상품명, 품번) 정도는 보여주면 좋겠어」(CEO)
 *    🟢 새 값 0 — 수집된 상품(`CanonicalProduct`) 칸을 그대로 그린다. 없으면 「확인 안 됨」.
 */
import type { CanonicalProduct } from "@commerce/shared";

export interface ProductHeaderView {
  imageUrl: string | null;
  title: string | null;
  brand: string | null;
  sku: string | null;
  priceText: string | null;
  sourceUrl: string | null;
  sourceHost: string | null;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * `codeFallback` — 🔴 원상품 품번은 칸이 둘이다(화면 `sku` ↔ 판정 `buildProductIdentityDna().brandModelCode`).
 *    `sku` 가 비면 판정이 실제로 쓰는 품번을 보여준다(값을 만들지 않는다).
 */
export function productHeaderView(
  p: Pick<CanonicalProduct, "images" | "title" | "brand" | "sku" | "price" | "sourceUrl">,
  codeFallback?: string | null,
): ProductHeaderView {
  const rep = p.images?.find((i) => i.isRepresentative) ?? p.images?.[0] ?? null;
  const amount = p.price?.value?.amount;
  const currency = p.price?.value?.currency;
  let host: string | null = null;
  try {
    host = p.sourceUrl ? new URL(p.sourceUrl).hostname.replace(/^www\./, "") : null;
  } catch {
    host = null;
  }
  return {
    imageUrl: rep ? (rep.processedUrl ?? rep.originalUrl ?? null) : null,
    title: text(p.title?.value),
    brand: text(p.brand?.value),
    sku: text(p.sku?.value) ?? text(codeFallback),
    priceText:
      typeof amount === "number" && amount > 0 && currency
        ? currency === "KRW"
          ? `₩${Math.round(amount).toLocaleString("ko-KR")}`
          : `${currency} ${amount.toLocaleString("en-US")}`
        : null,
    sourceUrl: text(p.sourceUrl),
    sourceHost: host,
  };
}

export function SellerProductHeader({ view }: { view: ProductHeaderView }) {
  return (
    <section data-testid="seller-product-header" className="mb-3 flex gap-3 rounded-lg border border-gray-200 bg-white p-3">
      {view.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={view.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-md border border-gray-100 object-cover" />
      ) : (
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-gray-100 text-[11px] text-gray-400">이미지 없음</div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs text-gray-500">원본 상품{view.brand ? ` · ${view.brand}` : ""}</p>
        <p data-testid="seller-product-header-title" className="truncate text-sm font-semibold text-gray-900">
          {view.title ?? "상품명 확인 안 됨"}
        </p>
        <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
          <div className="flex gap-1">
            <dt className="text-gray-500">원본 가격</dt>
            <dd data-testid="seller-product-header-price" className="font-medium text-gray-900">{view.priceText ?? "확인 안 됨"}</dd>
          </div>
          <div className="flex gap-1">
            <dt className="text-gray-500">품번</dt>
            <dd data-testid="seller-product-header-sku" className="font-medium text-gray-900">{view.sku ?? "확인 안 됨"}</dd>
          </div>
        </dl>
        {view.sourceUrl && (
          <a
            data-testid="seller-product-header-url"
            href={view.sourceUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-1 block truncate text-xs text-blue-600 underline"
            title={view.sourceUrl}
          >
            {view.sourceHost ?? view.sourceUrl} 원본 보기
          </a>
        )}
      </div>
    </section>
  );
}
