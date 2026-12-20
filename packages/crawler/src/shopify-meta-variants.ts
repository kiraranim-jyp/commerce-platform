/**
 * 🔵 ORIGIN-MODEL-CODE-01 — Shopify 상품 페이지 HTML 의 `var meta = {"product":…}`
 * (ShopifyAnalytics)에서 변형별 SKU 와 옵션 표기를 읽는다. 순수 함수 · 추가 HTTP 0.
 *
 * 실측(louisemisha.com): 서버 측 요청에 상품 JSON(`.json`/`.js`)은 내주지 않지만
 * 상품 HTML 본문에는 변형 8개의 `sku` 와 `public_title` 이 그대로 있다.
 * 🔴 판정이 아니다 — 값을 «읽기만» 한다. 품번으로 쓸지는 `deriveOfficialVariantModelCode` 가 정한다.
 */
export interface ShopifyMetaVariant {
  sku: string;
  optionTitle: string | null;
}

function balancedObjectAt(text: string, start: number): string | null {
  if (text[start] !== "{") return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i += 1;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export function extractShopifyMetaVariants(html: string | null | undefined): ShopifyMetaVariant[] {
  if (!html) return [];
  const m = /var\s+meta\s*=\s*\{\s*"product"\s*:/.exec(html);
  if (!m) return [];
  const raw = balancedObjectAt(html, html.indexOf("{", m.index));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { product?: { variants?: Array<{ sku?: unknown; public_title?: unknown }> } };
    const variants = parsed.product?.variants;
    if (!Array.isArray(variants)) return [];
    return variants
      .map((v) => ({
        sku: typeof v.sku === "string" ? v.sku.trim() : "",
        optionTitle: typeof v.public_title === "string" && v.public_title.trim() ? v.public_title.trim() : null,
      }))
      .filter((v) => v.sku.length > 0);
  } catch {
    return [];
  }
}
