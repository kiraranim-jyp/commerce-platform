/**
 * 🔵 MI-ORIGIN-PRODUCT-LEVEL-CODE(CPO 조건부 승인 2026-12-13) — 브랜드별 «상품 단위 식별 코드» 인정 규칙.
 *
 * 🔴 규칙이 있는 브랜드에만 적용한다(다른 브랜드로 일반화하지 않는다).
 * 🔴 「제조사 공식 모델 코드」라고 부르지 않는다 — 운영 근거로 인정한 «브랜드별 상품 단위 코드» 다.
 * 🔴 사이즈별 SKU·바코드로 대체하지 않는다(그것은 variant 식별자다).
 *
 * Louise Misha 근거(전체 카탈로그 946상품 실측): FM- 태그 928 · 상품당 1개 · 상품 간 중복 0 ·
 * 사이즈별 SKU 가 그 코드로 시작 927/928 · KID(GRI)/BABY(FRI) 를 구분한다.
 */
import type { ProductLevelCode } from "@commerce/shared";

interface ProductLevelCodeRule {
  id: string;
  hosts: readonly string[];
  /** 태그 하나가 상품 단위 코드인지 판별하고 코드를 돌려준다. */
  codeFromTag: (tag: string) => string | null;
}

const FM_TAG_RE = /^FM-([A-Z]{3}-[A-Z]\d{2}-[A-Z]{1,2}\d{3,4})$/;

export const PRODUCT_LEVEL_CODE_RULES: readonly ProductLevelCodeRule[] = [
  { id: "LOUISE_MISHA_FM_TAG", hosts: ["louisemisha.com"], codeFromTag: (t) => FM_TAG_RE.exec(t.trim())?.[1] ?? null },
];

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/** 원본 URL 에 적용되는 규칙(없으면 null — 그 브랜드에는 상품 단위 코드 게이트를 걸지 않는다). */
export function productLevelCodeRuleFor(sourceUrl: string): ProductLevelCodeRule | null {
  const host = hostOf(sourceUrl);
  if (!host) return null;
  return PRODUCT_LEVEL_CODE_RULES.find((r) => r.hosts.includes(host)) ?? null;
}

/**
 * Shopify `tags`(쉼표 문자열)에서 상품 단위 코드를 읽는다.
 *   규칙 없음 → null · 정확히 1개 → CAPTURED · 0개 → ABSENT · 2개 이상(서로 다름) → AMBIGUOUS(자동 선택 안 함)
 */
export function resolveProductLevelCode(sourceUrl: string, shopifyTags: string | null | undefined): ProductLevelCode | null {
  const rule = productLevelCodeRuleFor(sourceUrl);
  if (!rule) return null;
  const tags = (shopifyTags ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const hits = tags.map((t) => ({ raw: t, code: rule.codeFromTag(t) })).filter((h): h is { raw: string; code: string } => h.code !== null);
  const distinct = [...new Map(hits.map((h) => [h.code, h])).values()];
  if (distinct.length === 1) return { status: "CAPTURED", value: distinct[0].code, raw: distinct[0].raw, source: "SHOPIFY_TAGS", ruleId: rule.id };
  if (distinct.length === 0) return { status: "ABSENT", value: null, raw: null, source: "SHOPIFY_TAGS", ruleId: rule.id };
  return { status: "AMBIGUOUS", value: null, raw: distinct.map((h) => h.raw).join(", "), source: "SHOPIFY_TAGS", ruleId: rule.id };
}
