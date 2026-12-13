/**
 * 🔵 MI-ORIGIN-OPTION-COLOR(CPO 승인 2026-12-13) — 원본 Shopify 옵션의 «색상» 을 원본 색상 증거로 공급한다.
 *
 * 실측(Jasmina · louisemisha.com): 제목은 「Jasmina Coat」뿐이고 options 에
 * `Color: ["Cream Pink Sorrel"]` 가 있다 ⟹ 기존 추출(설명문 → 제목)은 색상을 못 찾았다.
 *
 * 🔴 발화 조건(셋 다):
 *   ① 옵션 이름이 색상 옵션으로 «명시» 된다(Color · Colour · 색상 · 컬러 · Couleur · Farbe · Colore)
 *   ② 그런 옵션이 «정확히 하나»
 *   ③ 그 옵션의 값이 «정확히 하나»(여러 색을 파는 상품은 어느 색인지 모른다 → 쓰지 않는다)
 * 🔴 값은 원문 그대로 · 출처(옵션 이름·원문)를 함께 돌려준다 · 판정 기준은 바꾸지 않는다.
 */
const COLOR_OPTION_NAME_RE = /^(colou?rs?|색상|컬러|색깔|couleurs?|farbe|colore|color\s*name)$/i;

export interface OptionColorEvidence {
  value: string;
  optionName: string;
}

export function resolveColorFromOptions(
  optionGroups: readonly { name: string; values: readonly string[] }[] | null | undefined,
): OptionColorEvidence | null {
  const colorGroups = (optionGroups ?? []).filter((g) => COLOR_OPTION_NAME_RE.test(g.name.trim()));
  if (colorGroups.length !== 1) return null;
  const values = colorGroups[0].values.map((v) => v.trim()).filter(Boolean);
  if (values.length !== 1) return null;
  return { value: values[0], optionName: colorGroups[0].name };
}
