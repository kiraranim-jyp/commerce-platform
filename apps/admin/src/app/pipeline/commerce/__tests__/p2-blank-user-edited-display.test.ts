import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldSource } from "@commerce/shared";
import { displayFieldSource, extractionSourceLabel, isBlankFieldValue } from "../provenance";
import { FieldRow } from "../registration-fields";

/**
 * 🔴 P2(CPO 승인 2026-12-21) — 빈 값인데 「사용자 입력」으로 표시되는 문제.
 *
 * 셀러가 칸을 비우면 저장값이 `{ value: "", source: "USER_EDITED", confidence: 1 }` 가 되고
 * 화면은 「사용자 입력 · 사용자 확정 · 100%」를 그렸다(운영 479칸 중 11칸 · 스냅샷 10개).
 * 결정: **저장값(출처 메타데이터)은 바꾸지 않고 표시 단계에서** 빈 값이면 「입력 필요」.
 * 실제 값이 있는 사용자 입력은 그대로 「사용자 입력」이다.
 */

const userEdited = (value: unknown) => ({ value, source: "USER_EDITED" as FieldSource, confidence: 1 });

describe("① 표시 술어", () => {
  it.each([[""], ["   "], [null], [undefined], [[]]])("빈 값 %j → 입력 필요(REQUIRED)", (v) => {
    expect(isBlankFieldValue(v)).toBe(true);
    expect(displayFieldSource(userEdited(v))).toBe("REQUIRED");
    expect(extractionSourceLabel(userEdited(v))).toBe("—");
  });

  it("실제 값이 있는 사용자 입력은 그대로 USER_EDITED · 「사용자 입력」(회귀)", () => {
    expect(displayFieldSource(userEdited("모자"))).toBe("USER_EDITED");
    expect(extractionSourceLabel(userEdited("모자"))).toBe("사용자 입력");
    expect(displayFieldSource(userEdited(0))).toBe("USER_EDITED"); // 숫자 0 은 비어 있지 않다
  });

  it("다른 출처는 값이 비어도 표시를 바꾸지 않는다(원본·참조·기본값)", () => {
    for (const source of ["ORIGINAL", "DETAIL_PAGE_REFERENCE", "DEFAULT", "AI_GENERATED"] as FieldSource[]) {
      expect(displayFieldSource({ value: "", source })).toBe(source);
    }
  });

  it("값을 모르는 호출(value 키 없음)은 기존처럼 그린다", () => {
    expect(displayFieldSource({ source: "USER_EDITED" })).toBe("USER_EDITED");
  });

  it("저장값은 바꾸지 않는다 — 입력 객체를 변경하지 않는다", () => {
    const f = userEdited("");
    displayFieldSource(f);
    extractionSourceLabel(f);
    expect(f).toEqual({ value: "", source: "USER_EDITED", confidence: 1 });
  });
});

describe("② 실제 마운트 — 등록 화면 FieldRow", () => {
  const render = (value: string) =>
    renderToStaticMarkup(
      createElement(
        FieldRow,
        {
          label: "품명",
          field: { value, source: "USER_EDITED" as FieldSource, confidence: 1 },
          children: createElement("input", { defaultValue: value }),
        },
      ),
    );

  it("빈 사용자 입력 → 「입력 필요」 · 「사용자 입력/사용자 확정」 없음", () => {
    const html = render("");
    expect(html).toContain("입력 필요");
    expect(html).not.toContain("사용자 입력");
    expect(html).not.toContain("사용자 확정");
  });

  it("값이 있는 사용자 입력 → 「사용자 입력 · 사용자 확정」(회귀)", () => {
    const html = render("모자");
    expect(html).toContain("사용자 입력");
    expect(html).toContain("사용자 확정");
    expect(html).not.toContain("입력 필요");
  });
});

describe("③ 원본 데이터 표(SourceDataView Row)도 같은 술어를 쓴다", () => {
  const src = readFileSync(resolve(__dirname, "../SourceDataView.tsx"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const row = src.slice(src.indexOf("function Row("));

  it("배지는 displayFieldSource 로 그린다", () => {
    expect(row).toContain("<ProvenanceBadge source={displayFieldSource(field)} />");
  });
  it("빈 사용자 입력에는 신뢰도 숫자를 그리지 않는다", () => {
    expect(row).toContain('displayFieldSource(field) === "REQUIRED" ? "—"');
  });
});
