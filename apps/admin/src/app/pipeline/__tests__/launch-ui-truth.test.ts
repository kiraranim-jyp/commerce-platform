/**
 * 출시 정리(2026-12-23) — 셀러 화면이 사실과 다른 것을 보여주지 않는다.
 * ① 「지원 플랫폼」에 미지원 채널(11번가)을 적지 않고, 실제 연결된 롯데ON 을 적는다
 * ② 「개발 로그」는 개발자 모드에서만 보인다(마운트 HTML 로 확인)
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProgressPanel } from "../ProgressPanel";

const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("지원 플랫폼 표시", () => {
  const src = strip(readFileSync(join(__dirname, "../page.tsx"), "utf8"));
  it("세 연결 채널만 적는다", () => {
    expect(src).toContain('["스마트스토어", "쿠팡", "롯데ON"]');
  });
  it("미지원 11번가를 적지 않는다", () => {
    const i = src.indexOf("지원 플랫폼");
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i, i + 400)).not.toContain("11번가");
  });
});

describe("개발 로그는 개발자 모드에서만", () => {
  const props = { current: null, log: [{ timestamp: Date.now(), message: "x", status: "done" }] } as any;
  it("셀러 화면(기본)에는 버튼이 없다", () => {
    expect(renderToStaticMarkup(createElement(ProgressPanel, props))).not.toContain("개발 로그");
  });
  it("개발자 모드면 버튼이 보인다", () => {
    expect(renderToStaticMarkup(createElement(ProgressPanel, { ...props, developerMode: true }))).toContain("개발 로그");
  });
});
