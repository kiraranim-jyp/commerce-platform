// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { BULK_REFERENCE_FIELDS } from "@commerce/listing";
import { MissingFieldsBulkPanel, ORIGIN_DETAIL_REFERENCE_VALUE } from "../MissingFieldsBulkPanel";

/**
 * 🔵 DETAIL-REF-BULK-01(CEO 2027-01-02) — 「상세페이지 참조 전체 적용」에 원산지가 빠져 있었다.
 * 운영 실측: 새 폴로 작업(JOB-270102-002)에서 일괄 적용 뒤에도 스마트스토어가 「원산지 직접입력」을 요구했다.
 */
const empty = () => ({ value: "", source: "REQUIRED", confidence: 0 });
const product = (origin: string) => {
  const p: Record<string, unknown> = { countryOfOrigin: { value: origin, source: origin ? "ORIGINAL" : "REQUIRED", confidence: 1 } };
  for (const k of BULK_REFERENCE_FIELDS) p[k] = empty();
  return p as never;
};
const mount = (p: unknown, onBulkApply: (...a: unknown[]) => void) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  act(() => {
    createRoot(host).render(createElement(MissingFieldsBulkPanel, { product: p, onBulkApply } as never));
  });
  return host;
};
const click = (host: HTMLElement, text: string) =>
  act(() => {
    [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text))!.click();
  });

describe("① 원산지가 비어 있으면 일괄 대상에 선다", () => {
  it("목록에 「원산지」가 서고 개수에 포함된다", () => {
    const host = mount(product(""), () => {});
    expect(host.querySelector('[data-bulk-field="countryOfOrigin"]')?.textContent).toContain("원산지");
    expect(host.textContent).toContain(`불러오지 못한 항목 (${BULK_REFERENCE_FIELDS.length + 1}개)`);
  });

  it("「전체 적용」이 원산지까지 넘긴다", () => {
    const onBulkApply = vi.fn();
    const host = mount(product(""), onBulkApply);
    click(host, "상세페이지 참조 전체 적용");
    expect(onBulkApply).toHaveBeenCalledWith(expect.any(Array), { origin: true });
    expect(host.textContent).toContain("원산지 적용");
  });

  it("원산지만 비어 있어도 패널이 서고 적용된다", () => {
    const p = product("") as unknown as Record<string, unknown>;
    for (const k of BULK_REFERENCE_FIELDS) p[k] = { value: "x", source: "ORIGINAL", confidence: 1 };
    const onBulkApply = vi.fn();
    const host = mount(p, onBulkApply);
    click(host, "상세페이지 참조 전체 적용");
    expect(onBulkApply).toHaveBeenCalledWith([], { origin: true });
  });
});

describe("② 원산지 값이 있으면 건드리지 않는다", () => {
  it("목록에 없고 origin:false 로 넘긴다", () => {
    const onBulkApply = vi.fn();
    const host = mount(product("Portugal"), onBulkApply);
    expect(host.querySelector('[data-bulk-field="countryOfOrigin"]')).toBeNull();
    click(host, "상세페이지 참조 전체 적용");
    expect(onBulkApply).toHaveBeenCalledWith(expect.any(Array), { origin: false });
  });
});

describe("③ 적용 — 셀러가 직접 적어 세 채널 등록이 통과한 그 값", () => {
  const src = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("비어 있을 때만 「상세페이지 참조」를 넣는다", () => {
    expect(ORIGIN_DETAIL_REFERENCE_VALUE).toBe("상세페이지 참조");
    expect(src).toMatch(/if \(options\?\.origin && isOriginMissing\(prev\)\) \{\s*next\.countryOfOrigin = \{ value: ORIGIN_DETAIL_REFERENCE_VALUE/);
  });
});

describe("④ 쿠팡 등록 방식 — [등록 시작] 위에도 선다", () => {
  const pp = readFileSync(join(__dirname, "../PlatformPreview.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const ws = readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("쿠팡 탭 등록 카드에 선택지를 넘긴다(확인 창과 다른 라디오 이름)", () => {
    expect(pp).toMatch(/verifyAction=\{\s*isCoupangTab && coupangApproval \?/);
    expect(pp).toContain('name="coupang-approval-card"');
    expect(ws).toContain("coupangApproval={{ requestApproval: coupangRequestApproval, onChange: setCoupangRequestApproval }}");
  });
});
