import { describe, expect, it } from "vitest";
import { resolveProductSignals } from "../product-resolver";

/**
 * 🔵 CATEGORY-SHELF-01(CEO 2027-01-02) — 「Wilson Women's Winter On The Daily Brami」가 쿠팡에서
 * 「가구/홈데코 > 가구 > 의자 > 인테리어의자」로 추천됐다. 근거가 「상품 유형 키워드 "shelf" → 가구」였다 —
 * 설명의 「shelf bra」(민소매 탑 안의 내장 브라)를 선반으로 읽었다.
 */
const f = <T,>(value: T) => ({ value, source: "ORIGINAL" as const, confidence: 1 });
const signals = (title: string, description = "") =>
  resolveProductSignals({
    title: f(title),
    description: f(description),
    brand: f(""),
    recommendedAge: f(""),
    sourceUrl: "https://www.tennis-warehouse.com/p",
  } as never);

const BRAMI_DESC = "A brami with a built-in shelf bra for light support. Moisture-wicking fabric.";

describe("① 실측 상품 — 브라미는 가구가 아니다", () => {
  it("🔴 상품명의 「Brami」로 상의(티셔츠 키)로 잡힌다", () => {
    expect(signals("Wilson Women's Winter On The Daily Brami", BRAMI_DESC).productType).toBe("티셔츠");
  });

  it("🔴 상품명에 유형이 없어도 설명의 「shelf bra」가 가구가 되지 않는다", () => {
    expect(signals("Wilson Women's Daily Piece", "Built-in shelf bra for light support.").productType).not.toBe("가구");
  });
});

describe("② 상품명이 설명보다 먼저다", () => {
  it("상품명에 폴로가 있으면 설명의 「backpack pocket」에 끌려가지 않는다", () => {
    expect(signals("Men's Court Polo", "Fits in any backpack.").productType).toBe("티셔츠");
  });

  it("상품명에 유형이 없으면 설명을 본다(기존 동작)", () => {
    expect(signals("Daily Piece", "A cotton t-shirt.").productType).toBe("티셔츠");
  });
});

describe("③ 진짜 가구는 그대로 가구다", () => {
  it("bookshelf · wall shelf · chair", () => {
    expect(signals("Oak Bookshelf").productType).toBe("가구");
    expect(signals("Floating Wall Shelf").productType).toBe("가구");
    expect(signals("Dining Chair").productType).toBe("가구");
  });
});
