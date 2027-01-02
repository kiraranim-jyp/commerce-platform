import { describe, expect, it } from "vitest";
import { countKeywordMatches } from "../keyword-rules";
import { classifyProductType } from "../classify";

/**
 * 🔵 TITLE-TYPE-WORD-01(CEO 2027-01-02) — 「Wilson Winter On The Daily Brami」의 쿠팡 상품명이
 * 「… 여성 모자」로 나갔다. 설명의 「that」 안의 「hat」을 모자 키워드로 읽었다.
 */
const f = (value: string) => ({ value, source: "ORIGINAL", confidence: 1 });
const top = (title: string, description: string) =>
  classifyProductType({ title: f(title), description: f(description) } as never)[0]?.type;

describe("영문 키워드는 단어로만", () => {
  it("🔴 that·what·chat 은 hat 이 아니다", () => {
    expect(countKeywordMatches("Hat", "A top that keeps you cool. What a fit.").count).toBe(0);
  });
  it("🔴 escape·capacity 는 cap 이 아니다", () => {
    expect(countKeywordMatches("Hat", "Escape the heat with high capacity wicking").count).toBe(0);
  });
  it("진짜 모자는 그대로 모자다", () => {
    expect(countKeywordMatches("Hat", "Tennis Cap").count).toBe(1);
    expect(countKeywordMatches("Hat", "bucket hat, hats").matched).toContain("hat");
  });
  it("한글 키워드는 붙여 써도 잡힌다", () => {
    expect(countKeywordMatches("Hat", "테니스모자").count).toBe(1);
  });
});

describe("실측 상품", () => {
  it("🔴 브라미는 상의(티셔츠)다 — 모자가 아니다", () => {
    expect(top("Wilson Women's Winter On The Daily Brami", "A brami that keeps you cool with a built-in shelf bra.")).toBe(
      "T-Shirt",
    );
  });
  it("T-Shirt 와 Shirt 의 기존 분리는 그대로다", () => {
    expect(countKeywordMatches("Shirt", "Cotton T-Shirt").count).toBe(0);
    expect(countKeywordMatches("T-Shirt", "Cotton T-Shirt").count).toBe(1);
  });
});
