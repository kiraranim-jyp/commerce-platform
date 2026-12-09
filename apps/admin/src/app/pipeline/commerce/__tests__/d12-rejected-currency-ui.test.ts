import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * D12-C(CPO 지시 2026-12-09) — **「통화 때문에 안 썼다」를 셀러가 화면에서 본다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **마운트한 DOM 으로만 판정한다**(헌장 §5 — 「Render PASS ≠ 소스 PASS」).
 *    이 저장소에서 소스 문자열 단언이 화면을 통과시킨 적이 반복됐다.
 *
 * 재는 것은 여섯이다.
 *   ① `REJECTED_CURRENCY` 에서만 새 문구가 선다
 *   ② 그 화면에 **INVALID 문구(「숫자로 인식하지 못했습니다」)가 없다** — 혼동 금지
 *   ③ 원문이 없으면 **원문 줄을 만들지 않는다**(지어내지 않는다)
 *   ④ 기존 네 상태의 화면이 **한 글자도 바뀌지 않는다**
 *   ⑤ 🔴 **거부된 금액이 계산에 들어가지 않는다** — 그 금액의 환산값이 화면에 없다
 *   ⑥ VALID 은 배너 자체가 없고 숫자가 그대로 그려진다
 */

let dom: JSDOM;
let container: HTMLDivElement;

const field = <T,>(value: T) => ({ value, source: "ORIGINAL" as const, confidence: 0.9 });

type Price = { amount: number; currency: string };

function product(over: {
  priceValidity: CanonicalProduct["priceValidity"];
  price?: Price;
  priceRawText?: string;
  rejectedPrice?: { amount: number; currency: string; rawText?: string };
}): CanonicalProduct {
  return {
    sourceUrl: "https://www.smallable.com/en/product/pop-t-shirt-430651",
    title: field("Pop T-shirt"),
    brand: field("Bobo Choses"),
    /* 🔴 운영 `canonical-product` 가 가격이 없을 때 넣는 그 값 그대로 — 지어내지 않는다. */
    price: { value: over.price ?? { amount: 0, currency: "" }, source: "ORIGINAL", confidence: 0.9 },
    priceValidity: over.priceValidity,
    priceRawText: over.priceRawText,
    rejectedPrice: over.rejectedPrice,
    priceBreakdown: { shippingKrw: 12000, feePercent: 10, marginPercent: 20 },
    images: [],
    optionGroups: [],
    breadcrumbPath: [],
  } as unknown as CanonicalProduct;
}

beforeEach(() => {
  dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost/pipeline",
  });
  const w = dom.window as unknown as Window & typeof globalThis;
  Object.defineProperty(globalThis, "navigator", { value: w.navigator, configurable: true, writable: true });
  Object.assign(globalThis, {
    window: w,
    document: w.document,
    HTMLElement: w.HTMLElement,
    Element: w.Element,
    Node: w.Node,
    Event: w.Event,
    getComputedStyle: w.getComputedStyle.bind(w),
    requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  container = w.document.getElementById("root") as HTMLDivElement;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function mount(p: CanonicalProduct) {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { act } = await import("react");
  const { PriceCalculationDetail } = await import("../PriceCalculationDetail");

  const root = createRoot(container);
  await act(async () => {
    root.render(
      React.createElement(PriceCalculationDetail, {
        product: p,
        onUpdatePriceBreakdown: () => {},
        exchangeRates: {
          rates: { EUR: 1480, KRW: 1 },
          fetchedAt: "2026-12-09T00:00:00.000Z",
          rateDate: "2026-12-08",
          source: "frankfurter" as const,
        },
        exchangeRatesLoading: false,
        onRefreshExchangeRates: () => {},
        priceRoundingUnit: 10,
      }),
    );
  });
  return { root, act };
}

const text = () => container.textContent ?? "";

/** CPO 가 지정한 문구 — 글자를 **직접** 단언한다(상수 동어반복 금지 · WU-145 교훈). */
const HEAD = "가격 추출 완료 · 통화 정책으로 가격 채택 제외";
const BODY = "추출 금액과 통화는 확인할 수 있지만, 현재 가격 및 원가 계산에는 사용되지 않습니다.";
const INVALID_LINE = "숫자로 인식하지 못했습니다";

describe("D12-C — 통화 거부 사유가 화면에 선다", () => {
  it("🔴 U-1 REJECTED_CURRENCY — 새 문구 두 줄 + 추출된 값 + 원본 표기가 실제로 그려진다", async () => {
    const { root, act } = await mount(
      product({
        priceValidity: "REJECTED_CURRENCY",
        rejectedPrice: { amount: 98784, currency: "KRW", rawText: "98784" },
      }),
    );
    const t = text();
    expect(t).toContain(HEAD);
    expect(t).toContain(BODY);
    /* 🔴 금액·통화는 `rejectedPrice` 에서 온다 — `price` 에 넣지 않는다. */
    expect(t).toContain("98784 KRW");
    expect(t).toContain("원본 표기");
    await act(async () => root.unmount());
  });

  it("🔴🔴 U-2 그 화면에 INVALID 문구가 «없다» — 두 「모른다」를 섞지 않는다", async () => {
    const { root, act } = await mount(
      product({
        priceValidity: "REJECTED_CURRENCY",
        rejectedPrice: { amount: 98784, currency: "KRW", rawText: "98784" },
      }),
    );
    expect(text()).not.toContain(INVALID_LINE);
    await act(async () => root.unmount());
  });

  it("🔴 U-3 원문이 없으면 «원본 표기» 줄을 만들지 않는다 — 숫자로 재구성하지 않는다", async () => {
    const { root, act } = await mount(
      product({ priceValidity: "REJECTED_CURRENCY", rejectedPrice: { amount: 73, currency: "KRW" } }),
    );
    const t = text();
    expect(t).toContain(HEAD);
    expect(t).toContain("73 KRW");
    expect(t).not.toContain("원본 표기");
    await act(async () => root.unmount());
  });

  it("🔴🔴 U-4 거부된 금액이 «계산에 들어가지 않는다» — 그 금액의 환산값이 화면에 없다", async () => {
    const { root, act } = await mount(
      product({
        priceValidity: "REJECTED_CURRENCY",
        rejectedPrice: { amount: 98784, currency: "KRW", rawText: "98784" },
      }),
    );
    const t = text();
    /* 거부 금액(₩98,784)이나 그것 + 배송비(₩110,784)가 가격처럼 서면 규칙 3 위반이다. */
    expect(t).not.toContain("₩98,784");
    expect(t).not.toContain("₩110,784");
    /* 🟢 대신 「확인할 수 없습니다」 경고가 그대로 선다(기존 동작). */
    expect(t).toContain("원본 상품 가격을 확인할 수 없습니다");
    await act(async () => root.unmount());
  });

  it("🟢 U-5 기존 네 상태의 화면은 바뀌지 않는다 — 새 문구 0", async () => {
    for (const [validity, raw] of [
      ["MISSING", undefined],
      ["INVALID", "가격 문의"],
      ["UNRESOLVED", undefined],
    ] as const) {
      const { root, act } = await mount(
        product({ priceValidity: validity, priceRawText: raw ?? undefined }),
      );
      const t = text();
      expect(t, validity).toContain("원본 상품 가격을 확인할 수 없습니다");
      expect(t, validity).not.toContain(HEAD);
      expect(t, validity).not.toContain(BODY);
      if (raw) {
        /* 🔴 INVALID 의 기존 두 조각이 그대로 있어야 한다. */
        expect(t).toContain("가격 문의");
        expect(t).toContain(INVALID_LINE);
      }
      await act(async () => root.unmount());
    }
  });

  it("🟢 U-6 VALID — 배너가 없고 숫자가 그대로 그려진다(기존 판정 불변)", async () => {
    const { root, act } = await mount(
      product({ priceValidity: "VALID", price: { amount: 75, currency: "EUR" } }),
    );
    const t = text();
    expect(t).not.toContain("원본 상품 가격을 확인할 수 없습니다");
    expect(t).not.toContain(HEAD);
    /* €75 × 1480 = ₩111,000 + ₩12,000 배송 = ₩123,000 (기존 회귀 기준선) */
    expect(t).toContain("₩123,000");
    await act(async () => root.unmount());
  });
});
