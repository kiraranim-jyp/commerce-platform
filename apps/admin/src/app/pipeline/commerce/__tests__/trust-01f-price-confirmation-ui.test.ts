/** @vitest-environment jsdom */
/**
 * 🔴🔴 TRUST-01F STEP 7 — 가격 확정 화면(마운트 DOM).
 * A. 순수 판정(resolveConfirmationState · classifyConfirmationFailure)
 * B. 마운트 — 원가 미확정이면 A 숨김 · 안내 확인 전 확정 불가 · 성공한 가격만 반영 · 실패를 성공으로 보이지 않음
 * C. 배선 — CommerceWorkspace 가 확정 성공 콜백으로만 가격을 바꾸고, 「적용」은 RECOMMENDED_APPLIED 출처
 */
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceConfirmationPanel } from "../PriceConfirmationPanel";
import { classifyConfirmationFailure, resolveConfirmationState, resolveSelectionMethod, type PriceConfirmationStatus } from "../price-confirmation-view";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTS = [
  { variantId: "v1", optionValues: { 사이즈: "4Y" }, finalKrw: 100000 },
  { variantId: "v2", optionValues: { 사이즈: "6Y" }, finalKrw: 110000 },
];
const status = (o: Partial<PriceConfirmationStatus> = {}): PriceConfirmationStatus => ({
  ok: true,
  snapshotId: "s1",
  scope: "PRODUCT",
  channel: null,
  originalPrice: { amount: 100, currency: "EUR", validity: "VALID" },
  costStatus: "UNRESOLVED",
  costUnresolvedReason: "LATEST_SOLD_OUT",
  serverRecommendedPrice: null,
  priceEqualsRecommended: false,
  optionPrices: OPTS,
  unresolvedOptionIds: [],
  pricingBasis: { rateSource: "frankfurter", rateDate: "2026-12-14", roundingUnit: 100 },
  activeConfirmation: null,
  ...o,
});

describe("A. 순수 판정", () => {
  const active = { id: "c1", scope: "PRODUCT" as const, channel: null, confirmedPrice: 100000, optionPrices: OPTS };
  it("A-1 원가 확인 → NOT_REQUIRED · 기록 없음 → REQUIRED", () => {
    expect(resolveConfirmationState(status({ costStatus: "VERIFIED", costUnresolvedReason: null }), 100000)).toBe("NOT_REQUIRED");
    expect(resolveConfirmationState(status(), 100000)).toBe("REQUIRED");
  });
  it("A-2 정확히 같음 → CONFIRMED", () => expect(resolveConfirmationState(status({ activeConfirmation: active }), 100000)).toBe("CONFIRMED"));
  it("A-3 가격 변경 → PRICE_CHANGED", () => expect(resolveConfirmationState(status({ activeConfirmation: active }), 99000)).toBe("PRICE_CHANGED"));
  it("A-4 옵션 변경(가격·구성) → OPTIONS_CHANGED", () => {
    expect(resolveConfirmationState(status({ activeConfirmation: active, optionPrices: [OPTS[0], { ...OPTS[1], finalKrw: 111000 }] }), 100000)).toBe("OPTIONS_CHANGED");
    expect(resolveConfirmationState(status({ activeConfirmation: active, optionPrices: [OPTS[0]] }), 100000)).toBe("OPTIONS_CHANGED");
    expect(resolveConfirmationState(status({ activeConfirmation: active, optionPrices: [OPTS[0], { ...OPTS[1], optionValues: { 사이즈: "8Y" } }] }), 100000)).toBe("OPTIONS_CHANGED");
  });
  it("A-5 실패 분류 — 알 수 없는 코드는 서버 오류(성공으로 보이지 않는다)", () => {
    expect(classifyConfirmationFailure("ACKNOWLEDGEMENT_REQUIRED")).toBe("COST_UNRESOLVED_ACK");
    expect(classifyConfirmationFailure("SNAPSHOT_NOT_FOUND")).toBe("SNAPSHOT_MISMATCH");
    expect(classifyConfirmationFailure("CONFIRMATION_REQUIRED")).toBe("CONFIRMATION_INVALID");
    expect(classifyConfirmationFailure("OPTION_SET_MISMATCH")).toBe("OPTION_SET_MISMATCH");
    expect(classifyConfirmationFailure("OPTION_PRICE_MISMATCH")).toBe("OPTION_PRICE_MISMATCH");
    expect(classifyConfirmationFailure("EXCHANGE_RATE_UNAVAILABLE")).toBe("EXCHANGE_RATE_UNAVAILABLE");
    expect(classifyConfirmationFailure("SELLER_PROFILE_UNAVAILABLE")).toBe("SELLER_PROFILE_UNAVAILABLE");
    expect(classifyConfirmationFailure(undefined)).toBe("SERVER_ERROR");
    expect(classifyConfirmationFailure("WHATEVER")).toBe("SERVER_ERROR");
  });
});

/* ════════ B. 마운트 ════════ */
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let getStatus: PriceConfirmationStatus | { ok: false; code: string; message: string };
let postReply: { status: number; body: Record<string, unknown> };
const posts: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  getStatus = status();
  postReply = { status: 200, body: { ok: true, confirmedPrice: 123400 } };
  posts.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify(postReply.body), { status: postReply.status });
      }
      const ok = (getStatus as { ok: boolean }).ok;
      return new Response(JSON.stringify(getStatus), { status: ok ? 200 : 503 });
    }),
  );
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(props: Partial<Parameters<typeof PriceConfirmationPanel>[0]> = {}) {
  const onConfirmed = vi.fn();
  await act(async () => {
    root.render(createElement(PriceConfirmationPanel, { snapshotId: "s1", scope: "PRODUCT", currentPriceKrw: 123400, onConfirmed, ...props }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  return onConfirmed;
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const click = async (el: HTMLElement | null) => {
  await act(async () => {
    el!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
};

describe("B. 마운트 DOM", () => {
  it("B-1 원가 미확정 — A 를 그리지 않고, 원본가·원가상태·옵션가·환율/반올림·대상 상품을 구분해 보여준다", async () => {
    // 🔴 서버가 실수로 A 를 실어 보내도 화면이 원가 미확정이면 그리지 않는다(두 겹 방어).
    getStatus = status({ serverRecommendedPrice: 150000 });
    await mount();
    expect(q("pc-recommended")).toBeNull();
    expect(q("pc-cost-status")?.dataset.status).toBe("UNRESOLVED");
    expect(q("pc-original-price")?.textContent).toContain("EUR 100");
    expect(q("pc-option-prices")?.textContent).toContain("110,000");
    expect(q("pc-pricing-basis")?.textContent).toContain("100원 단위");
    expect(q("pc-snapshot")?.textContent).toBe("s1");
    expect(q("price-confirmation-state")?.dataset.state).toBe("REQUIRED");
  });
  it("B-2 원가 확인 — A 를 보여주고 상태는 NOT_REQUIRED", async () => {
    getStatus = status({ costStatus: "VERIFIED", costUnresolvedReason: null, serverRecommendedPrice: 150000 });
    await mount();
    expect(q("pc-recommended")?.textContent).toContain("150,000");
    expect(q("price-confirmation-state")?.dataset.state).toBe("NOT_REQUIRED");
  });
  it("B-3 안내 확인 전에는 확정 버튼이 비활성 → 확인 후 POST → 서버 성공일 때만 onConfirmed", async () => {
    const onConfirmed = await mount();
    const btn = q("pc-confirm") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await click(q("pc-ack"));
    expect((q("pc-confirm") as HTMLButtonElement).disabled).toBe(false);
    await click(q("pc-confirm"));
    expect(posts).toEqual([{ price: 123400, currency: "KRW", scope: "PRODUCT", acknowledgeCostUnresolved: true, priceSelectionMethod: "MANUAL_ENTERED" }]);
    expect(onConfirmed).toHaveBeenCalledWith(123400);
    expect(q("price-confirmation-success")).not.toBeNull();
  });
  it("B-4 확정 실패 — 가격을 반영하지 않고 실패 종류를 말한다", async () => {
    postReply = { status: 409, body: { ok: false, code: "PRICE_EQUALS_RECOMMENDED", message: "같은 금액" } };
    const onConfirmed = await mount();
    await click(q("pc-ack"));
    await click(q("pc-confirm"));
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(q("price-confirmation-failure")?.dataset.kind).toBe("PRICE_EQUALS_RECOMMENDED");
    expect(q("price-confirmation-success")).toBeNull();
  });
  it("B-5 서버가 다른 금액을 돌려주면 성공으로 보지 않는다", async () => {
    postReply = { status: 200, body: { ok: true, confirmedPrice: 1 } };
    const onConfirmed = await mount();
    await click(q("pc-ack"));
    await click(q("pc-confirm"));
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(q("price-confirmation-failure")?.dataset.kind).toBe("SERVER_ERROR");
  });
  it.each(["EXCHANGE_RATE_UNAVAILABLE", "SELLER_PROFILE_UNAVAILABLE", "SNAPSHOT_NOT_FOUND", "COST_LOOKUP_FAILED"])(
    "B-6 상태 조회 실패(%s) — 실패 종류를 말하고 확정 버튼을 내지 않는다",
    async (code) => {
      getStatus = { ok: false, code, message: "x" };
      await mount();
      expect(q("price-confirmation-load-failure")?.dataset.kind).toBe(classifyConfirmationFailure(code));
      expect(q("pc-confirm")).toBeNull();
    },
  );
  it("B-7 확정 기록이 있고 가격이 바뀌었으면 PRICE_CHANGED", async () => {
    getStatus = status({ activeConfirmation: { id: "c1", scope: "PRODUCT", channel: null, confirmedPrice: 100000, optionPrices: OPTS } });
    await mount({ currentPriceKrw: 123400 });
    expect(q("price-confirmation-state")?.dataset.state).toBe("PRICE_CHANGED");
  });
  it("B-8 스냅샷이 없으면 확정 화면 대신 저장 안내", async () => {
    await mount({ snapshotId: null });
    expect(q("price-confirmation-no-snapshot")).not.toBeNull();
    expect(q("pc-confirm")).toBeNull();
  });
  it("B-9 채널 범위 확정은 channel 을 함께 보낸다", async () => {
    await mount({ scope: "CHANNEL", channel: "coupang" });
    await click(q("pc-ack"));
    await click(q("pc-confirm"));
    expect(posts[0]).toMatchObject({ scope: "CHANNEL", channel: "coupang" });
  });
});

/* ════════ C. 배선 ════════ */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
describe("C. 배선", () => {
  const ws = strip(readFileSync(join(__dirname, "..", "..", "CommerceWorkspace.tsx"), "utf8"));
  const pe = strip(readFileSync(join(__dirname, "..", "PriceEditor.tsx"), "utf8"));
  it("C-1 상품·채널 확정 패널이 있고 성공 콜백으로만 가격을 바꾼다", () => {
    expect(ws).toMatch(/<PriceConfirmationPanel[\s\S]{0,200}scope="PRODUCT"[\s\S]{0,200}onConfirmed=\{\(price\) => updateSalePriceKrw\(price\)\}/);
    expect(ws).toMatch(/scope="CHANNEL"[\s\S]{0,300}onConfirmed=\{\(price\) => updateChannelPriceKrw\(ch, price\)\}/);
  });
  it("C-2 「적용」·입력칸 값(priceOverrideKrw)은 확정이 아니다 — 등록 게이트는 그 출처를 읽지 않는다", () => {
    const gate = strip(readFileSync(join(__dirname, "..", "..", "..", "..", "lib", "registration", "price-confirmation-server.ts"), "utf8"));
    expect(gate).not.toMatch(/priceOverrideKrw/);
    // 판정 함수 본문은 선택 방식(감사 이력)도 읽지 않는다 — 기록은 조회 결과로 화면에만 나간다.
    const body = gate.slice(gate.indexOf("export async function checkRegistrationPriceGate"));
    expect(body.length).toBeGreaterThan(100);
    expect(body).not.toMatch(/USER_EDITED|RECOMMENDED_APPLIED|priceSelectionMethod/);
    // 「적용」은 상태만 바꾼다 — 확정 API 를 부르지 않는다(확정은 패널의 POST 하나뿐).
    expect(ws).not.toMatch(/price-confirmation/);
  });
});

/* ════════ D. 마감(CPO ①③④) ════════ */
describe("D. 선택 방식 · 비상 환율 · 환율 변경 재확정", () => {
  const active = (fx: Record<string, unknown> | null) => ({
    id: "c1",
    scope: "PRODUCT" as const,
    channel: null,
    confirmedPrice: 123400,
    optionPrices: OPTS,
    fx: fx as never,
  });
  const withFx = (o: Partial<PriceConfirmationStatus> = {}) =>
    status({ fxCurrencies: ["EUR"], pricingBasis: { rateSource: "frankfurter", emergency: false, rateDate: "2026-12-14", roundingUnit: 100, rates: { EUR: 1500 } }, ...o });
  it("D-1 가격·옵션이 같아도 환율이 바뀌면 FX_CHANGED(자동 승인 없음)", () => {
    expect(resolveConfirmationState(withFx({ activeConfirmation: active({ source: "frankfurter", rates: { EUR: 1500 } }) }), 123400)).toBe("CONFIRMED");
    expect(resolveConfirmationState(withFx({ activeConfirmation: active({ source: "frankfurter", rates: { EUR: 1499 } }) }), 123400)).toBe("FX_CHANGED");
    expect(resolveConfirmationState(withFx({ activeConfirmation: active({ source: "fallback", emergency: true, rates: { EUR: 1500 } }) }), 123400)).toBe("FX_CHANGED");
    expect(resolveConfirmationState(withFx({ activeConfirmation: active(null) }), 123400)).toBe("FX_CHANGED");
  });
  it("D-2 선택 방식 — 원가 확인 + 금액 = A 일 때만 「권장가 적용」, 원가 미확인이면 항상 직접 입력", () => {
    expect(resolveSelectionMethod({ costStatus: "VERIFIED", serverRecommendedPrice: 150000 }, 150000)).toBe("RECOMMENDED_APPLIED");
    expect(resolveSelectionMethod({ costStatus: "VERIFIED", serverRecommendedPrice: 150000 }, 150010)).toBe("MANUAL_ENTERED");
    expect(resolveSelectionMethod({ costStatus: "UNRESOLVED", serverRecommendedPrice: 150000 }, 150000)).toBe("MANUAL_ENTERED");
  });
  it("D-3 권장가 적용(입력란 반영)만으로는 확정되지 않는다 — POST 전 상태는 REQUIRED/CHANGED", async () => {
    getStatus = status({ costStatus: "VERIFIED", costUnresolvedReason: null, serverRecommendedPrice: 150000 });
    await mount({ currentPriceKrw: 150000 });
    expect(posts).toHaveLength(0);
    expect(q("pc-selection-method")?.dataset.method).toBe("RECOMMENDED_APPLIED");
    await click(q("pc-confirm"));
    expect(posts[0]).toMatchObject({ price: 150000, priceSelectionMethod: "RECOMMENDED_APPLIED" });
  });
  it("D-4 비상 고정 환율이면 화면이 식별 가능하게 표시", async () => {
    getStatus = status({ pricingBasis: { rateSource: "fallback", emergency: true, rateDate: null, roundingUnit: 100 } });
    await mount();
    expect(q("pc-emergency-rate")).not.toBeNull();
    expect(q("pc-pricing-basis")?.textContent).toContain("비상 고정 환율");
  });
  it("D-5 환율 근거 변경 실패 코드는 재확정 안내로 분류", () => {
    expect(classifyConfirmationFailure("FX_BASIS_CHANGED")).toBe("EXCHANGE_RATE_CHANGED");
    expect(classifyConfirmationFailure("FX_BASIS_UNVERIFIABLE")).toBe("EXCHANGE_RATE_CHANGED");
    expect(classifyConfirmationFailure("SELECTION_METHOD_INCONSISTENT")).toBe("INVALID_INPUT");
  });
});
