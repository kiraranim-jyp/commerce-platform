/** @vitest-environment jsdom */
/**
 * 🔵 READINESS-EXTERNAL-UNAVAILABLE-01(CPO 승인 2026-12-29)
 *
 * 「상품 결함으로 등록 불가」 ↔ 「외부 서비스 응답 실패로 확인 불가」를 화면에서 가른다.
 * 🔴 **표시만** 바뀐다 — state(BLOCKED) · tier · 등록 차단 조건은 그대로다(아래 X-3·X-4 가 잠근다).
 * 🔴 마운트 DOM 으로 본다(Render PASS ≠ 소스 PASS). JSX 없이 createElement(`.test.ts` 수집 규칙).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const {
  isExternalCheckUnavailable,
  EXTERNAL_CHECK_UNAVAILABLE_META,
  externalCheckUnavailableReason,
} = await import("../../pipeline/commerce/readiness-state");
const { classifyPriorityTier } = await import("../../api/dashboard/readiness/_lib/priority");
const TodayPage = (await import("../page")).default;

/** 운영 compute-readiness 의 Naver 비-OK 분기가 내는 항목 모양 그대로(AUTH_FAILED). */
const NAVER_TEMP_ITEM = {
  key: "naver-account",
  label: "네이버 서버 응답 확인",
  detail: "네이버 서버 응답이 없어 일시적으로 확인할 수 없습니다 — 상품 정보에는 문제가 없습니다. 잠시 후 다시 시도해주세요.",
  sourceItems: [],
  retryable: true,
};
/** NOT_CONFIGURED(계정 설정 문제) — retryable:false 다. 이것은 «셀러가 고칠» 문제다. */
const NAVER_NOT_CONFIGURED_ITEM = { ...NAVER_TEMP_ITEM, label: "네이버 계정 연결 확인", retryable: false };
const DATA_DEFECT_ITEM: { key: string; label: string; sourceItems: never[]; retryable?: boolean } = { key: "originArea", label: "원산지", sourceItems: [] };

function platform(state: string, items: object[]) {
  return { platform: "smartstore", supported: true, categoryConfirmed: true, state, priorityItems: items, registered: false };
}

function product(id: string, title: string, p: ReturnType<typeof platform>) {
  return {
    id,
    title,
    sourceUrl: "https://shop.example/p",
    thumbnailUrl: null,
    status: "IN_PROGRESS",
    priorityTier: 4,
    updatedAt: "2026-12-29T00:00:00Z",
    jobKey: null,
    readiness: { priceValid: true, priceLevel: "UNKNOWN", price: null, platforms: [p] },
  };
}

describe("표시 술어", () => {
  it("X-1 Naver 일시 실패(전부 retryable) → 확인 불가 · 상세 사유 「네이버 서버 응답 확인 실패 / 다시 시도」", () => {
    expect(isExternalCheckUnavailable("BLOCKED", [NAVER_TEMP_ITEM])).toBe(true);
    expect(EXTERNAL_CHECK_UNAVAILABLE_META).toEqual({ icon: "🟡", label: "확인 불가(일시적 외부 서비스 응답 오류)" });
    expect(externalCheckUnavailableReason([NAVER_TEMP_ITEM])).toBe("네이버 서버 응답 확인 실패 / 다시 시도");
  });

  it("X-2 🔴 상품 결함 · 계정 미설정 · 섞임 · 항목 0 · BLOCKED 아님 → 확인 불가가 «아니다»", () => {
    expect(isExternalCheckUnavailable("BLOCKED", [DATA_DEFECT_ITEM])).toBe(false);
    expect(isExternalCheckUnavailable("BLOCKED", [NAVER_NOT_CONFIGURED_ITEM])).toBe(false);
    expect(isExternalCheckUnavailable("BLOCKED", [NAVER_TEMP_ITEM, DATA_DEFECT_ITEM])).toBe(false);
    expect(isExternalCheckUnavailable("BLOCKED", [])).toBe(false);
    expect(isExternalCheckUnavailable("NEEDS_REVIEW", [NAVER_TEMP_ITEM])).toBe(false);
  });

  it("X-3 🔴 등록 차단은 그대로 — Naver 실패 상품의 tier 는 여전히 「등록 가능」(1)이 아니다", () => {
    const r = { platforms: [platform("BLOCKED", [NAVER_TEMP_ITEM])] } as never;
    expect(classifyPriorityTier("IN_PROGRESS", r)).toBe(4);
  });

  it("X-4 🔴 운영 분기 — Naver 비-OK 는 여전히 state BLOCKED 이고 일시 실패만 retryable 이다(성공 위장 0)", () => {
    const src = readFileSync(resolve(__dirname, "../../api/snapshots/_lib/compute-readiness.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const branch = src.slice(src.indexOf('if (context.status !== "OK")'), src.indexOf("const releaseAddressBookNo"));
    expect(branch).toMatch(/state:\s*"BLOCKED"/);
    expect(branch).toMatch(/retryable:\s*!notConfigured/);
    expect(branch).not.toMatch(/state:\s*"(READY|NEEDS_REVIEW|SELLER_REVIEW)"/);
  });
});

describe("/today 마운트 DOM", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const dashboard = {
      totalCount: 2,
      tierCounts: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 0 },
      tierMeta: { 4: { icon: "🔴", label: "핵심 정보 부족" } },
      headline: "",
      products: [
        product("p-naver", "외부실패상품", platform("BLOCKED", [NAVER_TEMP_ITEM])),
        product("p-defect", "결함상품", platform("BLOCKED", [DATA_DEFECT_ITEM])),
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const body = String(url).startsWith("/api/dashboard/readiness") ? dashboard : { ok: false };
        return { ok: String(url).startsWith("/api/dashboard/readiness"), json: async () => body } as Response;
      }),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function mount() {
    await act(async () => {
      root.render(createElement(TodayPage));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }

  function cardOf(title: string): HTMLElement {
    const el = [...container.querySelectorAll("*")].find((n) => n.textContent === title);
    let card = el as HTMLElement | null;
    while (card && !card.textContent?.includes("스마트스토어")) card = card.parentElement;
    if (!card) throw new Error(`card not found: ${title}`);
    return card;
  }

  it("D-1 Naver 일시 실패 상품 → 「🟡 확인 불가(일시적 외부 서비스 응답 오류)」 + 사유 · 「등록 불가」 없음", async () => {
    await mount();
    const card = cardOf("외부실패상품");
    const badge = card.querySelector('[data-testid="today-platform-external-unavailable"]');
    expect(badge?.textContent).toContain("🟡 확인 불가(일시적 외부 서비스 응답 오류)");
    expect(badge?.textContent).toContain("네이버 서버 응답 확인 실패 / 다시 시도");
    expect(card.textContent).not.toContain("등록 불가");
  });

  it("D-2 🔴 실제 상품 결함 상품 → 기존 「🔴 등록 불가」 그대로 · 확인 불가 표시 없음", async () => {
    await mount();
    const card = cardOf("결함상품");
    expect(card.textContent).toContain("🔴 등록 불가");
    expect(card.querySelector('[data-testid="today-platform-external-unavailable"]')).toBeNull();
    expect(card.textContent).not.toContain("확인 불가");
  });
});
