import type { CanonicalProduct } from "@commerce/shared";

/**
 * AI가 titleKo/descriptionKo를 생성하면 그 값이 등록 화면에 우선 반영돼야 한다
 * (해외 원문 그대로로는 국내 마켓에 등록할 수 없다) — 아직 생성 전이면 원본
 * title/description으로 자연스럽게 폴백한다. 3개 어댑터가 전부 이 규칙을
 * 써서 "AI 콘텐츠 생성 여부에 따라 플랫폼마다 다르게 보이는" 일이 없게 한다.
 */
export function effectiveTitle(product: CanonicalProduct): string {
  return product.titleKo.value.trim() || product.title.value;
}

/**
 * 🔵 TITLE-EDIT-TARGET-01(CEO 2027-01-02) — 화면의 「상품명」이 «보여주는» 값과 «고치는» 값이 달랐다.
 * 보여주는 것은 `effectiveTitle`(titleKo 우선)인데 고치면 `title`(해외 원문)에 저장돼, 셀러가 상품명을
 * 고쳐도 등록 상품명(titleKo)은 그대로였다(쿠팡 16522711037 「… 여성 모자」를 못 고쳤다).
 * 🟢 보여주는 칸과 같은 칸에 쓴다.
 */
export function effectiveTitleField(product: CanonicalProduct): "titleKo" | "title" {
  return product.titleKo.value.trim() ? "titleKo" : "title";
}

export function effectiveDescription(product: CanonicalProduct): string {
  return product.descriptionKo.value.trim() || product.description.value;
}
