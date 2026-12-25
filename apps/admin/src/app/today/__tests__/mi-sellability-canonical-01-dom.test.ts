// @vitest-environment jsdom
/**
 * 🔵🔵 MI-SELLABILITY-CANONICAL-01 — /today 마운트 DOM.
 * 최종 「판매판단」은 상세와 같은 서버 판단(`/api/dashboard/sell-verdict/[id]`)을 그대로 그리고,
 * 평균가 기준 배지는 「시장가격 경쟁력」으로 분리되어 「판매 추천」이라는 말을 쓰지 않는다.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { default: TodayPage } = await import("../page");

const PRODUCT = (id: string, level: "GREEN" | "YELLOW" | "RED" | "UNKNOWN") => ({
  id,
  sourceUrl: `https://brand.example.com/products/${id}`,
  title: `상품 ${id}`,
  thumbnailUrl: null,
  status: "IN_PROGRESS",
  priorityTier: 3,
  jobKey: null,
  readiness: {
    priceValid: true,
    priceLevel: "UNKNOWN",
    price: {
      level: "UNKNOWN",
      marginPercent: null,
      currentSellingPriceKrw: null,
      domesticLowestPriceKrw: null,
      lastCheckedAt: null,
      reason: "",
      sellability: { level, title: "x", reason: "평균가 기준", estimatedMarginPercent: level === "GREEN" ? 37.5 : null },
    },
    platforms: [],
  },
});

let verdicts: Record<string, unknown>;
let sellVerdictCalls: string[];

function mockFetch() {
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    const json = (body: unknown, status = 200) =>
      ({ ok: status < 400, status, json: async () => body }) as unknown as Response;
    if (url.startsWith("/api/dashboard/readiness")) {
      return json({
        totalCount: 3,
        tierCounts: {},
        tierMeta: {},
        headline: "",
        products: [PRODUCT("a", "GREEN"), PRODUCT("b", "GREEN"), PRODUCT("c", "YELLOW")],
      });
    }
    if (url.startsWith("/api/dashboard/sell-verdict/")) {
      const id = url.split("/").pop()!;
      sellVerdictCalls.push(id);
      const v = verdicts[id];
      return v === "ERROR" ? json({ ok: false }, 500) : json(v);
    }
    return json({ ok: false });
  }) as typeof fetch;
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  sellVerdictCalls = [];
  verdicts = {
    a: { ok: true, finalVerdict: "NOT_RECOMMENDED", representativeCode: "HOLD", reason: "수수료 차감 후 남지 않습니다" },
    b: { ok: true, finalVerdict: "RECOMMENDED", representativeCode: "READY", reason: "수수료 차감 후 예상 마진 30.3%" },
    c: "ERROR",
  };
  mockFetch();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render() {
  await act(async () => {
    root.render(createElement(TodayPage));
  });
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

const cardOf = (id: string) => {
  const title = [...container.querySelectorAll("p")].find((p) => p.textContent === `상품 ${id}`)!;
  let el: HTMLElement | null = title;
  while (el && !el.textContent?.includes("판매판단")) el = el.parentElement;
  return el?.textContent ?? "";
};

describe("/today — 최종 판매판단은 상세와 같은 서버 판단이다", () => {
  it("평균가 🟢 이어도 상세가 비추천이면 대시보드 판매판단은 🔴 판매 비추천", async () => {
    await render();
    const a = cardOf("a");
    expect(a).toContain("판매판단 🔴 판매 비추천");
    expect(a).toContain("시장가격 경쟁력 🟢 평균가 대비 여유");
    expect(a).not.toContain("판매판단 🟢");
  });
  it("상세 판매 추천이면 대시보드도 🟢 판매 추천", async () => {
    await render();
    expect(cardOf("b")).toContain("판매판단 🟢 판매 추천");
  });
  it("판단을 못 읽으면 「확인 실패」 — 평균가 배지로 대신하지 않는다", async () => {
    await render();
    const c = cardOf("c");
    expect(c).toContain("판매판단 확인 실패");
    expect(c).toContain("시장가격 경쟁력 🟡 국내 동일상품 확인 필요");
  });
  it("시장가격 경쟁력 배지는 「판매 추천」·「판매 비추천」이라는 말을 쓰지 않는다", async () => {
    await render();
    const badges = [...container.querySelectorAll("span")]
      .map((s) => s.textContent ?? "")
      .filter((t) => t.startsWith("시장가격 경쟁력"));
    expect(badges.length).toBe(3);
    for (const b of badges) {
      expect(b).not.toContain("판매 추천");
      expect(b).not.toContain("판매 비추천");
    }
  });
  it("카드마다 판단 API 를 한 번씩 부른다(목록 20개 범위 그대로 · 화면이 판정을 계산하지 않는다)", async () => {
    await render();
    expect([...sellVerdictCalls].sort()).toEqual(["a", "b", "c"]);
  });
});
