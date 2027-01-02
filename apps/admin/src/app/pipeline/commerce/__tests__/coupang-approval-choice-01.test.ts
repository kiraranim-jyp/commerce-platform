// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ListingConfirmationModal } from "../ListingConfirmationModal";

/**
 * 🔵 COUPANG-APPROVAL-CHOICE-01(CEO 2027-01-02) — 「최종은 셀러가 확인하고 보낸다」.
 * 쿠팡 등록 직전 확인 창에서 임시저장(기본) ↔ 바로 승인 요청을 고른다.
 */
function mount(coupangApproval?: { requestApproval: boolean; onChange: (v: boolean) => void }) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  act(() => {
    createRoot(host).render(
      createElement(ListingConfirmationModal, {
        listing: { platformLabel: "쿠팡", title: "Polo", priceKrw: 107000, priceSource: "ESTIMATED" },
        coupangApproval,
        onCancel: () => {},
        onConfirm: () => {},
      } as never),
    );
  });
  return host;
}

describe("① 확인 창 — 마운트 DOM", () => {
  it("쿠팡이면 선택지가 서고 기본은 임시저장이다", () => {
    const host = mount({ requestApproval: false, onChange: () => {} });
    const box = host.querySelector('[data-testid="coupang-approval-choice"]');
    expect(box?.textContent).toContain("임시저장");
    expect(box?.textContent).toContain("바로 승인 요청");
    expect((host.querySelector('[data-coupang-approval="saved"]') as HTMLInputElement).checked).toBe(true);
    expect((host.querySelector('[data-coupang-approval="request"]') as HTMLInputElement).checked).toBe(false);
  });

  it("「바로 승인 요청」을 누르면 true 를 알린다", () => {
    const onChange = vi.fn();
    const host = mount({ requestApproval: false, onChange });
    act(() => {
      (host.querySelector('[data-coupang-approval="request"]') as HTMLInputElement).click();
    });
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("쿠팡이 아니면(prop 없음) 선택지가 없다", () => {
    expect(mount(undefined).querySelector('[data-testid="coupang-approval-choice"]')).toBeNull();
  });
});

describe("② 배선 — 화면 → 실행기 → 서버 → 빌더", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const read = (p: string) => strip(readFileSync(join(__dirname, p), "utf8"));
  const ws = read("../../CommerceWorkspace.tsx");
  const route = read("../../../api/coupang/register/route.ts");

  it("화면이 쿠팡 등록에만 선택값을 싣는다", () => {
    expect(ws).toContain('requestApproval: platform === "coupang" ? coupangRequestApproval : undefined');
  });

  it("🔴 상품이 바뀌면 임시저장으로 되돌린다", () => {
    expect(ws).toMatch(/useEffect\(\(\) => \{\s*setCoupangRequestApproval\(false\);\s*\}, \[snapshotId\]\)/);
  });

  it("두 확인 창(단일·다중) + 쿠팡 탭 등록 카드(COUPANG-APPROVAL-CHOICE-02) 모두 선택지를 넘긴다", () => {
    expect(ws.match(/coupangApproval=\{/g)?.length).toBe(3);
  });

  it("서버가 true 일 때만 빌더에 넘긴다", () => {
    expect(route).toContain("requestApproval: body.requestApproval === true");
  });
});
