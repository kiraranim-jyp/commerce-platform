/**
 * 🔵 MATERIAL-DIRECTION-01(CEO 승인 2026-12-24) — 쉼표 없는 「66% A 22% B 12% C」를 두 방향으로 엇갈려 읽어
 *    없는 성분(「A 22%」)을 만들던 결함. 그 유령 성분 때문에 같은 소재가 MATERIAL 불일치로 보류됐다.
 * 🔴 실제 비율 차이는 그대로 불일치다 · 두 소재가 따로 적힌 글(리버시블 등)은 성분을 잃지 않는다.
 */
import { describe, expect, it } from "vitest";
import { materialCompositionKey, parseMaterialComposition } from "../product-facts";

const key = (t: string) => materialCompositionKey(parseMaterialComposition(t));
const OFFICIAL = "Organic Cotton 66%, Recycled Cotton 22%, Cotton 12%";

describe("MATERIAL-DIRECTION-01 — 엇갈려 읽기 제거", () => {
  it("junioredition 쉼표 없는 표기 = 공식몰 표기(같은 소재)", () => {
    expect(key("Colour - Midnight Blue. 66% Organic Cotton 22% Recycled Cotton 12% Cotton. Product code B226AC033")).toBe(
      key(OFFICIAL),
    );
  });
  it("유령 성분을 만들지 않는다 — 66/17/17", () => {
    expect(parseMaterialComposition("66% Organic Cotton 17% Recycled Cotton 17% Cotton")).toEqual([
      { fabric: "cotton", percent: 17 },
      { fabric: "organic cotton", percent: 66 },
      { fabric: "recycled cotton", percent: 17 },
    ]);
  });
  it("두 성분 — 66% Cotton 34% Organic Cotton", () => {
    expect(key("66% Cotton 34% Organic Cotton")).toBe(key("Cotton 66%, Organic Cotton 34%"));
  });
  it("반대 방향도 — 쉼표 없는 「Cotton 60% Polyester 40%」에 polyester 60 유령이 없다", () => {
    expect(key("Cotton 60% Polyester 40%")).toBe("cotton:60,polyester:40");
  });
  it("95% cotton 5% Elastane → cotton 95 · elastane 5(cotton 5 유령 없음)", () => {
    expect(key("95% cotton 5% Elastane Made in Italy")).toBe(key("cotton 95%, elastane 5%"));
  });
});

describe("MATERIAL-DIRECTION-01 — 보호", () => {
  it("🔴 실제 비율 차이는 그대로 불일치", () => {
    expect(key("66% Organic Cotton 17% Recycled Cotton 17% Cotton")).not.toBe(key(OFFICIAL));
    expect(key("100% Organic Cotton")).not.toBe(key(OFFICIAL));
  });
  it("🔴 두 소재가 따로 적힌 글은 성분을 잃지 않는다(리버시블)", () => {
    const k = key("made of 100% polyamide in one face and 100% polyester polar fleece");
    expect(k).toContain("polyamide:100");
    expect(k).toContain("polyester:100");
  });
  it("쉼표·뒤-비율 표기는 기존 그대로", () => {
    expect(parseMaterialComposition(OFFICIAL)).toEqual([
      { fabric: "cotton", percent: 12 },
      { fabric: "organic cotton", percent: 66 },
      { fabric: "recycled cotton", percent: 22 },
    ]);
    expect(key("Cotton 100%")).toBe("cotton:100");
    expect(key("100% Cotton")).toBe("cotton:100");
  });
  it("🔴 어느 방향인지 가를 수 없으면(쌍 수 같음) 기존 합집합 그대로 — 성분을 버리지 않는다", () => {
    const k = key("Cotton 50% Wool");
    expect(k).toContain("cotton:50");
    expect(k).toContain("wool:50");
  });
  it("🔴 뒤-비율 방향에 «자기» 성분이 하나라도 있으면 버리지 않는다(안감 표기)", () => {
    expect(key("80% cotton 15% polyester 5% elastane, lining polyester 100%, trim 100% nylon")).toContain("polyester:100");
  });
  it("소재 없음은 빈 배열", () => {
    expect(parseMaterialComposition("no material here")).toEqual([]);
    expect(parseMaterialComposition(null)).toEqual([]);
  });
});
