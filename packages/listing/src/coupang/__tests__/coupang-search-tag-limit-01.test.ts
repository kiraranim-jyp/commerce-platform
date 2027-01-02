import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COUPANG_SEARCH_TAG_MAX_LENGTH, coupangSearchTags } from "../build-payload";

/**
 * 🔴 COUPANG-SEARCH-TAG-LIMIT-01 — 운영 실측: 쿠팡 16522023188 승인반려
 * 「검색태그는 20자 이하로 입력해주세요.」 · 원인 태그 「Sergio Tacchini 남성 셔츠」(21자).
 */
describe("쿠팡 검색태그 20자 제한", () => {
  it("운영 실측 태그 다섯 중 21자짜리 하나만 빠진다", () => {
    const sent = [
      "Sergio Tacchini",
      "남성 셔츠",
      "Sergio Tacchini 셔츠",
      "Sergio Tacchini 남성 셔츠",
      "폴리에스터 셔츠",
    ];
    expect(coupangSearchTags(sent)).toEqual([
      "Sergio Tacchini",
      "남성 셔츠",
      "Sergio Tacchini 셔츠",
      "폴리에스터 셔츠",
    ]);
  });

  it("정확히 20자는 남고 21자는 빠진다 — 자르지 않는다", () => {
    const twenty = "가".repeat(20);
    const twentyOne = "가".repeat(21);
    const out = coupangSearchTags([twenty, twentyOne]);
    expect(out).toEqual([twenty]);
    expect(out.some((t) => t.startsWith("가".repeat(20)) && t !== twenty)).toBe(false);
    expect(COUPANG_SEARCH_TAG_MAX_LENGTH).toBe(20);
  });

  it("기존 중복 제거는 그대로 — 빈 입력은 빈 배열", () => {
    expect(coupangSearchTags(["a", "a", " b "])).toEqual(["a", "b"]);
    expect(coupangSearchTags(undefined)).toEqual([]);
  });

  it("등록 payload 가 이 함수를 거친다", () => {
    const src = readFileSync(join(__dirname, "../build-payload.ts"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    expect(src).toContain(
      "searchTags: dedupeSellerTagTexts(product.keywords.value).filter(isCoupangSearchTagLength)",
    );
  });
});
