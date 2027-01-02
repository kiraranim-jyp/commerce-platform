import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { effectiveTitle, effectiveTitleField } from "../../../../../../../packages/marketplace/src/content-field";

/**
 * 🔵 TITLE-EDIT-TARGET-01(CEO 2027-01-02) — 상품명 칸이 보여주는 값(titleKo 우선)과 고치는 값(title)이 달라
 * 쿠팡 등록 상품명을 고칠 수 없었다(「Wilson Winter On The Daily Brami 여성 모자」).
 */
const f = (value: string) => ({ value, source: "ORIGINAL", confidence: 1 });
const product = (title: string, titleKo: string) => ({ title: f(title), titleKo: f(titleKo) }) as never;

describe("보여주는 칸에 쓴다", () => {
  it("🔴 한국어 상품명이 있으면 titleKo 를 고친다", () => {
    const p = product("Wilson Women's Winter On The Daily Brami", "Wilson Winter On The Daily Brami 여성 모자");
    expect(effectiveTitle(p)).toContain("여성 모자");
    expect(effectiveTitleField(p)).toBe("titleKo");
  });
  it("한국어 상품명이 없으면 title 을 고친다(기존 동작)", () => {
    expect(effectiveTitleField(product("Polo", "  "))).toBe("title");
  });
  it("채널 화면 상품명 칸이 이 규칙을 쓴다", () => {
    const src = readFileSync(join(__dirname, "../PlatformPreview.tsx"), "utf8");
    expect(src).toContain("onCommit={(v) => onUpdateField(effectiveTitleField(product), v)}");
  });
});
