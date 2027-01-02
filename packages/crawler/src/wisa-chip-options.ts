import type { Page } from "playwright-core";
import type { CanonicalProductOptionGroup, CanonicalProductVariant } from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 WISA-CHIP-OPTIONS-01(CEO 2027-01-02) — **WISA 쇼핑몰 플랫폼의 «칩» 옵션.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측(kr.wilson.com 「에어매치 경량 다운 자켓」): 화면에 M·L·XL·2XL 가 있는데 수집은
 * 「단일 상품」이었다. 사이즈가 `<select>` 가 아니라 링크 «칩» 이고, JSON-LD 에도
 * offers 가 하나뿐이라 기존 다섯 경로가 전부 빗나간다.
 *
 *   <input type="hidden" name="option_name1" value="Size">
 *   <a class="optChipSet1 optChipItem34537 " data="34537">M</a>
 *   <a class="optChipSet1 optChipItem34540 soldout" data="34540">2XL</a>
 *
 * 🔴 사이트 class 가 아니라 «플랫폼» 의 폼 규약이다 — `option_nameN` 은 WISA 가 장바구니에
 *    보내는 필드 이름이고, 칩은 같은 N 을 class `optChipSetN` 으로 단다. 둘이 «한 쌍» 일
 *    때만 만든다(이름 없는 칩·칩 없는 이름은 만들지 않는다).
 * 🔴 축 이름이 사이즈/색상이 아니면 만들지 않는다(「그립 사이즈」는 사이즈다).
 * 🔴 `soldout` class 는 그 사이즈 «품절» 이다 → `stockQuantity: 0`. 없으면 수량을 모르므로
 *    비운다(0 이 아니다 — 「모른다」를 「없다」로 적지 않는다).
 */

export interface WisaChipGroupRaw {
  /** `option_nameN` 의 값 그대로. */
  name: string;
  chips: Array<{ label: string; soldOut: boolean }>;
}

const SIZE_AXIS = /size|사이즈/i;
const COLOR_AXIS = /colou?r|색상|컬러/i;

function axisName(raw: string): string | null {
  if (SIZE_AXIS.test(raw)) return "사이즈";
  if (COLOR_AXIS.test(raw)) return "색상";
  return null;
}

/** 순수 함수 — 칩 묶음 → 옵션. 한 축만 만든다(다축 조합은 실측이 없어 만들지 않는다). */
export function wisaChipsToOptions(groups: WisaChipGroupRaw[]): {
  optionGroups: CanonicalProductOptionGroup[];
  variants: CanonicalProductVariant[];
} | null {
  const usable = groups
    .map((g) => ({ axis: axisName(g.name), chips: g.chips.map((c) => ({ ...c, label: c.label.replace(/\s+/g, " ").trim() })).filter((c) => c.label) }))
    .filter((g): g is { axis: string; chips: WisaChipGroupRaw["chips"] } => g.axis !== null);
  if (usable.length !== 1) return null;
  const { axis, chips } = usable[0];
  const values = chips.map((c) => c.label);
  if (values.length < 2 || new Set(values).size !== values.length) return null;
  return {
    optionGroups: [{ name: axis, values }],
    variants: chips.map((c) => ({
      id: c.label,
      optionValues: { [axis]: c.label },
      ...(c.soldOut ? { stockQuantity: 0 } : {}),
    })),
  };
}

export async function extractWisaChipOptions(page: Page): Promise<{
  optionGroups: CanonicalProductOptionGroup[];
  variants: CanonicalProductVariant[];
} | null> {
  const groups = await page
    .evaluate(() => {
      const out: { name: string; chips: { label: string; soldOut: boolean }[] }[] = [];
      document.querySelectorAll('input[type="hidden"][name^="option_name"]').forEach((input) => {
        const n = (input as HTMLInputElement).name.replace("option_name", "");
        if (!/^\d+$/.test(n)) return;
        const chips = [...document.querySelectorAll(`a.optChipSet${n}`)].map((a) => ({
          label: a.textContent ?? "",
          soldOut: a.classList.contains("soldout"),
        }));
        if (chips.length > 0) out.push({ name: (input as HTMLInputElement).value, chips });
      });
      return out;
    })
    .catch(() => null);
  if (!groups) return null;
  return wisaChipsToOptions(groups);
}
