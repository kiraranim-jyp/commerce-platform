/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CategoryCandidate } from "@commerce/category";
import { CATEGORY_TOP_N, pickAutoCategory } from "../category-auto-pick";

const c = (id: string, confidence: number, verified = true): CategoryCandidate =>
  ({ id, name: id, path: ["출산/육아", "유아동의류", id], confidence, isVerifiedPlatformCode: verified }) as CategoryCandidate;

/** 🔵 CATEGORY-AUTO-PICK-01 — 자동 추천 → 비슷한 후보 5개 → 직접 선택(CEO 2027-01-01). */
describe("CATEGORY-AUTO-PICK-01", () => {
  it("P-1 스마트스토어 — 검증된 1순위가 2순위보다 분명히 높으면 자동 추천", () => {
    expect(pickAutoCategory([c("맨투맨", 0.95), c("니트", 0.8)], { isCoupang: false })?.id).toBe("맨투맨");
    expect(pickAutoCategory([c("맨투맨", 0.95)], { isCoupang: false })?.id).toBe("맨투맨");
  });
  it("P-2 동점 · 미검증 · 후보 없음이면 자동 추천하지 않는다", () => {
    expect(pickAutoCategory([c("니트", 1), c("골프니트", 1)], { isCoupang: false })).toBeNull();
    expect(pickAutoCategory([c("니트", 0.95, false), c("x", 0.1)], { isCoupang: false })).toBeNull();
    expect(pickAutoCategory([], { isCoupang: false })).toBeNull();
  });
  it("P-3 쿠팡 — resolver 가 AUTO_SELECT 일 때만", () => {
    expect(pickAutoCategory([c("a", 0.9), c("b", 0.1)], { isCoupang: true, resolverDecision: "AUTO_SELECT" })?.id).toBe("a");
    expect(pickAutoCategory([c("a", 0.9), c("b", 0.1)], { isCoupang: true, resolverDecision: "RECOMMEND" })).toBeNull();
    expect(pickAutoCategory([c("a", 0.9)], { isCoupang: true, resolverDecision: null })).toBeNull();
  });
  it("P-4 배선 — 후보 5개 · 자동 추천 칸 · 못 고르면 직접 찾기 안내 · 트리 브라우저 유지", () => {
    expect(CATEGORY_TOP_N).toBe(5);
    const src = readFileSync(join(__dirname, "../CategoryRecommendationPanel.tsx"), "utf8");
    expect(src).toContain(".slice(0, CATEGORY_TOP_N)");
    expect(src).toContain('data-testid="category-auto-pick"');
    expect(src).toContain("onClick={() => onSelect(autoPick)}");
    expect(src).toContain('data-testid="category-auto-pick-none"');
    expect(src.split("<CategoryTreeBrowser").length - 1).toBeGreaterThanOrEqual(2);
  });
});
