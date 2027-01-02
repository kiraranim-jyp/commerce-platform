// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { extractWisaChipOptions, wisaChipsToOptions } from "../wisa-chip-options";

/** 🔵 WISA-CHIP-OPTIONS-01 — fixture 는 kr.wilson.com 실측 마크업 그대로다(에어매치 경량 다운 자켓). */
const WILSON = `
<input type="hidden" name="option_necessary1" value="Y">
<input type="hidden" name="option_name1" value="Size">
<ul class="text_option">
  <li><a href="#" class="optChipSet1 optChipItem34537 " data="34537">M</a></li>
  <li><a href="#" class="optChipSet1 optChipItem34538 " data="34538">L</a></li>
  <li><a href="#" class="optChipSet1 optChipItem34539 " data="34539">XL</a></li>
  <li><a href="#" class="optChipSet1 optChipItem34540 soldout" data="34540">2XL</a></li>
</ul>`;

const page = { evaluate: (fn: () => unknown) => Promise.resolve(fn()) } as never;

describe("실측 마크업에서 사이즈 칩을 읽는다", () => {
  it("M·L·XL·2XL → 사이즈 축 4개, 2XL 만 품절(재고 0)", async () => {
    document.body.innerHTML = WILSON;
    const o = await extractWisaChipOptions(page);
    expect(o!.optionGroups).toEqual([{ name: "사이즈", values: ["M", "L", "XL", "2XL"] }]);
    expect(o!.variants.find((v) => v.id === "2XL")!.stockQuantity).toBe(0);
    expect(o!.variants.find((v) => v.id === "M")).not.toHaveProperty("stockQuantity");
  });
  it("🔴 option_name 없는 칩은 만들지 않는다", async () => {
    document.body.innerHTML = WILSON.replace('name="option_name1" value="Size"', 'name="x" value="Size"');
    expect(await extractWisaChipOptions(page)).toBeNull();
  });
});

describe("경계", () => {
  it("🔴 축 이름이 사이즈/색상이 아니면 만들지 않는다", () => {
    expect(wisaChipsToOptions([{ name: "각인", chips: [{ label: "A", soldOut: false }, { label: "B", soldOut: false }] }])).toBeNull();
  });
  it("🔴 값이 1개면 옵션이 아니다", () => {
    expect(wisaChipsToOptions([{ name: "Size", chips: [{ label: "F", soldOut: false }] }])).toBeNull();
  });
  it("그립 사이즈도 사이즈 축이다", () => {
    expect(wisaChipsToOptions([{ name: "Grip Size", chips: [{ label: "G2", soldOut: false }, { label: "G3", soldOut: false }] }])!.optionGroups[0].name).toBe("사이즈");
  });
});
