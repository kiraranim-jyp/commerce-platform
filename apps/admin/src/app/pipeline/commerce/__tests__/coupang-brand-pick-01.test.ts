// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isCoupangBrandBlocking,
  resolveCoupangBrandStatus,
  type CoupangBrandCandidatesResponse,
} from "../coupang-brand-pick";
import { CoupangBrandPicker } from "../CoupangBrandPicker";
import { computeChecklistReadiness, withExtraReadinessItems } from "../readiness";

/**
 * 🔵 COUPANG-BRAND-PICK-01(CEO 2027-01-01)
 * 운영 실측: Sergio Tacchini 폴로 — 준비도 🟢 인데 쿠팡이 「브랜드 ID가 필요합니다」로 거절.
 * 쿠팡 목록엔 한글 「세르지오타키니」(KR-22190)만 있어 영어 전체 이름 검색이 0건이었다.
 */

vi.mock("../../../api/coupang/_lib/client", () => ({ callCoupangApi: vi.fn() }));

const SERGIO = { brandId: "KR-22190", brandName: "세르지오타키니" };
const ok = (over: Partial<Extract<CoupangBrandCandidatesResponse, { status: "OK" }>> = {}): CoupangBrandCandidatesResponse => ({
  status: "OK",
  autoMatch: null,
  candidates: [],
  remembered: null,
  ...over,
});

describe("상태 판정", () => {
  it("전체 이름으로 못 찾고 후보만 있으면 NEEDS_PICK — 등록을 막는다", () => {
    const s = resolveCoupangBrandStatus(undefined, ok({ candidates: [SERGIO] }));
    expect(s.kind).toBe("NEEDS_PICK");
    expect(isCoupangBrandBlocking(s)).toBe(true);
  });
  it("셀러가 고른 값이 있으면 PICKED — 막지 않는다", () => {
    const s = resolveCoupangBrandStatus(SERGIO, ok({ candidates: [SERGIO] }));
    expect(s.kind).toBe("PICKED");
    expect(isCoupangBrandBlocking(s)).toBe(false);
  });
  it("전체 이름 검색 1순위가 있으면 AUTO(기존 동작 그대로) — 막지 않는다", () => {
    const s = resolveCoupangBrandStatus(undefined, ok({ autoMatch: { brandId: "KR-435093", brandName: "MAISON BOBO CHOSES" } }));
    expect(s.kind).toBe("AUTO");
    expect(isCoupangBrandBlocking(s)).toBe(false);
  });
  it("같은 브랜드에 전에 고른 값이 있으면 REMEMBERED", () => {
    expect(resolveCoupangBrandStatus(undefined, ok({ remembered: SERGIO, candidates: [SERGIO] })).kind).toBe("REMEMBERED");
  });
  it("후보도 없으면 NOT_FOUND · 검색 실패는 CHECK_FAILED — 둘 다 막는다", () => {
    expect(isCoupangBrandBlocking(resolveCoupangBrandStatus(undefined, ok()))).toBe(true);
    expect(resolveCoupangBrandStatus(undefined, ok()).kind).toBe("NOT_FOUND");
    const failed = resolveCoupangBrandStatus(undefined, { status: "NETWORK_ERROR", remembered: null });
    expect(failed.kind).toBe("CHECK_FAILED");
    expect(isCoupangBrandBlocking(failed)).toBe(true);
  });
  it("확인 중·쿠팡 미연결은 막지 않는다(근거 없이 막지 않는다)", () => {
    expect(isCoupangBrandBlocking(resolveCoupangBrandStatus(undefined, null))).toBe(false);
    expect(isCoupangBrandBlocking(resolveCoupangBrandStatus(undefined, { status: "NOT_CONFIGURED" }))).toBe(false);
  });
});

describe("준비도에 반영", () => {
  it("추가 필수 항목이 실패면 allRequiredPassed=false · 인자 수 계약(5)은 그대로", () => {
    expect(computeChecklistReadiness.length).toBe(5);
    const base = computeChecklistReadiness([], { state: "NONE" } as never);
    const blocked = withExtraReadinessItems(base, [
      { label: "쿠팡 브랜드", passed: false, required: true, sectionId: "section-basic", group: "PRODUCT_INFO" },
    ]);
    expect(blocked.required.some((i) => i.label === "쿠팡 브랜드" && !i.passed)).toBe(true);
    expect(blocked.required.length).toBe(base.required.length + 1);
    expect(blocked.allRequiredPassed).toBe(false);
  });
});

describe("후보 검색(searchBrandCandidates)", () => {
  beforeEach(() => vi.resetAllMocks());
  it("전체 이름이 0건이면 단어로 다시 찾아 후보를 만든다 · 자동 선택은 없다", async () => {
    const { callCoupangApi } = await import("../../../api/coupang/_lib/client");
    vi.mocked(callCoupangApi).mockImplementation(async (_c, req) => {
      const q = (req.body as { brandName: string }).brandName;
      const items = q === "Sergio" ? [SERGIO, { brandId: "KR-1", brandName: "세르지오로씨" }] : [];
      return { status: 200, ok: true, body: { data: { items } } };
    });
    const { searchBrandCandidates } = await import("../../../api/coupang/_lib/brand");
    const r = await searchBrandCandidates({} as never, "Sergio Tacchini");
    expect(r.autoMatch).toBeNull();
    expect(r.candidates.map((c) => c.brandId)).toEqual(["KR-22190", "KR-1"]);
  });
  it("전체 이름이 찾아지면 1순위가 autoMatch(기존 resolveBrand 와 같은 값)", async () => {
    const { callCoupangApi } = await import("../../../api/coupang/_lib/client");
    vi.mocked(callCoupangApi).mockResolvedValue({
      status: 200,
      ok: true,
      body: { data: { items: [{ brandId: "KR-435093", brandName: "MAISON BOBO CHOSES" }] } },
    });
    const { searchBrandCandidates } = await import("../../../api/coupang/_lib/brand");
    const r = await searchBrandCandidates({} as never, "Bobo Choses");
    expect(r.autoMatch?.brandId).toBe("KR-435093");
  });
  it("연결 실패는 던진다 — 「후보 없음」으로 바꾸지 않는다", async () => {
    const { callCoupangApi } = await import("../../../api/coupang/_lib/client");
    vi.mocked(callCoupangApi).mockRejectedValue(new TypeError("fetch failed"));
    const { searchBrandCandidates } = await import("../../../api/coupang/_lib/brand");
    await expect(searchBrandCandidates({} as never, "Sergio Tacchini")).rejects.toThrow();
  });
});

describe("등록 라우트", () => {
  it("셀러가 고른 브랜드가 resolveBrand 보다 먼저다", () => {
    const src = readFileSync(join(__dirname, "../../../api/coupang/register/route.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(src).toMatch(/const resolvedBrand = pickedBrand \?\? /);
    expect(src).toMatch(/product\.coupangBrandPick/);
  });
});

describe("화면(마운트 DOM)", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("NEEDS_PICK: 후보 버튼을 누르면 그 브랜드를 고른다", () => {
    const onPick = vi.fn();
    act(() =>
      root.render(
        createElement(CoupangBrandPicker, { status: { kind: "NEEDS_PICK", candidates: [SERGIO] }, onPick, onRetry: () => {} }),
      ),
    );
    const btn = host.querySelector<HTMLButtonElement>('[data-coupang-brand-candidate="KR-22190"]');
    expect(btn?.textContent).toContain("세르지오타키니");
    act(() => btn!.click());
    expect(onPick).toHaveBeenCalledWith(SERGIO);
  });

  it("REMEMBERED: 화면이 알아서 그 값을 셀러 선택으로 저장한다", () => {
    const onPick = vi.fn();
    act(() =>
      root.render(createElement(CoupangBrandPicker, { status: { kind: "REMEMBERED", match: SERGIO }, onPick, onRetry: () => {} })),
    );
    expect(onPick).toHaveBeenCalledWith(SERGIO);
  });

  it("NOT_FOUND: WING 브랜드 등록 안내", () => {
    act(() => root.render(createElement(CoupangBrandPicker, { status: { kind: "NOT_FOUND" }, onPick: () => {}, onRetry: () => {} })));
    expect(host.textContent).toContain("WING 브랜드 관리");
  });
});
