import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";
import { resolveListingPrice } from "@commerce/pricing";
import { resolveDisplayCostBasis, type DisplayCostBasis, type ServerCostInput } from "../cost-basis";
import { computeProfitabilityNumbers } from "../profitability";

/**
 * 🔵 MI-COST-BASIS-PARITY-01(CPO 2026-12-26) — **한 화면에 원가 기준은 하나다.**
 *
 * Production 실측(snapshot 1b480412, 2026-12-26 원본가 재확인 직후):
 *   상단 「상품 판단 요약」  최신 원본가 GBP 22.2 · 도착원가 ₩49,854 · 권장 ₩64,000 · 마진 12.1%
 *   「가격 계산 기준」 패널  스냅샷 GBP 37      · 착지원가 ₩75,091 · 권장 ₩96,000 · 예상 이익 +₩5,009
 * 같은 상품·같은 화면에서 원가가 둘이었다. 이 계약은 **마운트한 DOM** 으로 두 영역이 같은 숫자를 내는지 본다.
 */

let dom: JSDOM;
let container: HTMLDivElement;
const field = <T,>(value: T) => ({ value, source: "ORIGINAL" as const, confidence: 0.9 });

/** 1b480412 의 스냅샷 — 저장된 가격은 옛 값 GBP 37, 셀러 확정가 ₩89,000, 배송비 입력 없음(기본값 사용). */
function snapshotProduct(amount = 37, currency = "GBP"): CanonicalProduct {
  return {
    sourceUrl: "https://www.junioredition.com/en-kr/collections/bobo-choses/products/hug-hairy-monster-t-shirt-by-bobo-choses",
    title: field("Hug Hairy Monster T-Shirt by Bobo Choses"),
    brand: field("Bobo Choses"),
    price: { value: { amount, currency }, source: "ORIGINAL", confidence: 0.9 },
    priceValidity: "VALID",
    priceBreakdown: { shippingKrw: 12000, feePercent: 10, marginPercent: 12 },
    priceOverrideKrw: { value: 89000, source: "SELLER", confidence: 1 },
    images: [],
    optionGroups: [],
    breadcrumbPath: [],
  } as unknown as CanonicalProduct;
}

/** Production 서버 응답 `currentPrice.costInput`(재확인 관측 그대로). */
const GBP_RATE = 1705.1530136888123;
const SERVER_GBP: ServerCostInput = { amount: 22.2, currency: "GBP", exchangeRate: GBP_RATE, observedAt: "2026-12-26T07:26:33.728Z", shippingKrw: 12000 };
/** 79a09cfb — 재고 UNKNOWN(null) 이지만 서버가 원가를 확정했다(3상태 정책: 품절일 때만 막는다). */
const SERVER_EUR: ServerCostInput = { amount: 28, currency: "EUR", exchangeRate: 1427.52, observedAt: "2026-12-26T07:26:01.494Z", shippingKrw: 12000 };
/** 클라이언트가 따로 받은 환율 — 서버 기준이 있으면 쓰지 않아야 한다(다른 값으로 둬서 섞이면 드러나게). */
const CLIENT_RATES = { rates: { GBP: 1800, EUR: 1500 }, fetchedAt: "2026-12-26T07:30:22.797Z", rateDate: "2026-12-24", source: "frankfurter" as const };
const ROUNDING = 1000;

beforeEach(() => {
  dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/pipeline" });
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
  container.innerHTML = "";
});

async function mount(product: CanonicalProduct, costBasis: DisplayCostBasis | undefined) {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { act } = await import("react");
  const { PriceCalculationDetail } = await import("../PriceCalculationDetail");
  const root = createRoot(container);
  await act(async () => {
    root.render(
      React.createElement(PriceCalculationDetail, {
        product,
        onUpdateOriginalPrice: () => {},
        onUpdatePriceBreakdown: () => {},
        exchangeRates: CLIENT_RATES,
        exchangeRatesLoading: false,
        onRefreshExchangeRates: () => {},
        priceRoundingUnit: ROUNDING,
        costBasis,
      }),
    );
  });
  return { unmount: () => act(async () => root.unmount()) };
}
const text = () => container.textContent ?? "";

/** CommerceWorkspace 의 상단 권장가(MI-CODE-02)와 같은 호출 — 같은 owner 를 같은 입력으로 부른다. */
function summaryRecommended(product: CanonicalProduct, basis: DisplayCostBasis): number | null {
  if (basis.kind === "UNRESOLVED") return null;
  if (basis.kind !== "SERVER") throw new Error("SERVER 기준만 대조한다");
  return resolveListingPrice(
    {
      priceOverrideKrw: null,
      originalAmount: basis.amount,
      originalCurrency: basis.currency,
      priceBreakdown: { feePercent: product.priceBreakdown!.feePercent, marginPercent: product.priceBreakdown!.marginPercent, shippingKrw: basis.shippingKrw },
      priceValidity: "VALID",
    },
    basis.rates,
    ROUNDING,
  ).priceKrw;
}

describe("A. 원가 기준 owner — 우선순위", () => {
  it("A-1 서버가 원가를 확정 못 했으면 UNRESOLVED — 서버 관측이 있어도, 스냅샷이 있어도 되돌아가지 않는다", () => {
    expect(resolveDisplayCostBasis(SERVER_GBP, "SOURCE_PRICE_STALE")).toEqual({ kind: "UNRESOLVED", reason: "SOURCE_PRICE_STALE" });
    expect(resolveDisplayCostBasis(null, "SOURCE_SOLD_OUT")).toEqual({ kind: "UNRESOLVED", reason: "SOURCE_SOLD_OUT" });
  });
  it("A-2 서버 실측 원가(환율 포함)면 SERVER — 환율표는 그 통화 하나와 KRW", () => {
    const b = resolveDisplayCostBasis(SERVER_GBP, null);
    expect(b).toMatchObject({ kind: "SERVER", amount: 22.2, currency: "GBP", exchangeRate: GBP_RATE, shippingKrw: 12000 });
    expect(b.kind === "SERVER" && b.rates).toEqual({ KRW: 1, GBP: GBP_RATE });
  });
  it("A-3 서버가 «관측 없음» 일 때만 SNAPSHOT — 환율 없는 관측도 SNAPSHOT(기존 MI-CODE-02 규칙)", () => {
    expect(resolveDisplayCostBasis(null, null)).toEqual({ kind: "SNAPSHOT" });
    expect(resolveDisplayCostBasis({ ...SERVER_GBP, exchangeRate: null }, null)).toEqual({ kind: "SNAPSHOT" });
  });
});

describe("B. 1b480412 — 최신 원본가 GBP 22.2 · 도착원가 ₩49,854 (마운트 DOM)", () => {
  it("B-1 패널이 최신 원본가·원화환산·착지원가·권장가·수수료·예상 이익을 서버 원가로 그린다", async () => {
    const m = await mount(snapshotProduct(), resolveDisplayCostBasis(SERVER_GBP, null));
    const t = text();
    expect(t).toContain("£22.20");
    expect(t).toContain("₩37,854"); // 22.2 × 1705.153 (원화 환산)
    expect(t).toContain("₩49,854"); // + 배송비 12,000 (착지원가)
    expect(t).toContain("₩64,000"); // 49,854 / (1 − 10% − 12%) → 1,000 단위
    expect(t).toContain("₩8,900"); // 최종 판매가 89,000 × 10%
    expect(t).toContain("₩30,246"); // 89,000 − 8,900 − 49,854 (서버 MI 예상 이익과 같다)
    expect(t).toContain("분석 시점 환율");
    expect(t).toContain("관측 2026-12-26 16:26 KST");
    await m.unmount();
  });

  it("B-2 🔴 스냅샷 GBP 37 이 최신 원본가를 덮지 않는다 — 옛 숫자 셋이 화면에 없다", async () => {
    const m = await mount(snapshotProduct(), resolveDisplayCostBasis(SERVER_GBP, null));
    const t = text();
    expect(t).not.toContain("₩75,091");
    expect(t).not.toContain("₩96,000");
    expect(t).not.toContain("₩5,009");
    /** 클라이언트 환율(1,800)도 섞이지 않는다 — 서버 계산과 같은 환율만 쓴다. */
    expect(t).not.toContain("₩39,960");
    await m.unmount();
  });

  it("B-3 🔴 과거 스냅샷 가격은 «과거 참고» 로만 보인다 — 편집 입력칸으로 서지 않는다", async () => {
    const m = await mount(snapshotProduct(), resolveDisplayCostBasis(SERVER_GBP, null));
    const ref = container.querySelector('[data-testid="cost-basis-snapshot-reference"]');
    expect(ref?.textContent).toContain("과거 참고");
    expect(ref?.textContent).toContain("£37.00");
    expect(ref?.textContent).toContain("계산에 쓰지 않습니다");
    /** 원본 가격 줄은 읽기 전용 — 옛 값 37 이 입력칸에 남지 않는다. */
    const inputs = Array.from(container.querySelectorAll("input")).map((i) => (i as HTMLInputElement).value);
    expect(inputs).not.toContain("37");
    await m.unmount();
  });

  it("B-4 🔴🔴 두 영역 일치 — 패널 권장가 == 상단 권장가 · 패널 착지원가/이익 == 같은 owner 계산", async () => {
    const product = snapshotProduct();
    const basis = resolveDisplayCostBasis(SERVER_GBP, null);
    const summary = summaryRecommended(product, basis);
    expect(summary).toBe(64000);
    const p = computeProfitabilityNumbers(
      {
        originalAmount: 22.2,
        originalCurrency: "GBP",
        breakdownInput: { shippingKrw: 12000, feePercent: 10, marginPercent: 12 },
        priceResolved: true,
        priceOverrideKrw: 89000,
      },
      { KRW: 1, GBP: GBP_RATE },
      ROUNDING,
    );
    expect(p?.landedCostKrw).toBe(49854);
    expect(p?.recommendedPriceKrw).toBe(summary);
    expect(p?.expectedProfitKrw).toBe(30246);
    const m = await mount(product, basis);
    expect(text()).toContain(`₩${summary!.toLocaleString("ko-KR")}`);
    await m.unmount();
  });
});

describe("C. 원가 미확정 — 과거 가격을 현재 원가처럼 쓰지 않는다", () => {
  it("C-1 Lulu 404 · 30일 초과(SOURCE_PRICE_STALE) — 숫자 0개 · 사유 · 과거 참고만", async () => {
    const m = await mount(snapshotProduct(119, "GBP"), resolveDisplayCostBasis(null, "SOURCE_PRICE_STALE"));
    const t = text();
    expect(container.querySelector('[data-testid="cost-basis-unresolved"]')).not.toBeNull();
    expect(t).toContain("현재 원가 미확정");
    expect(t).toContain("30일");
    expect(t).toContain("과거 참고");
    expect(t).toContain("£119.00");
    /** 착지원가·권장가·이익 숫자가 하나도 없다 — 원화 금액 자체가 없다. */
    expect(t).not.toMatch(/₩\d/);
    await m.unmount();
  });

  it("C-2 원본 품절(SOURCE_SOLD_OUT) — 서버 관측이 있어도 숫자를 만들지 않는다", async () => {
    const m = await mount(snapshotProduct(), resolveDisplayCostBasis(SERVER_GBP, "SOURCE_SOLD_OUT"));
    expect(text()).toContain("품절");
    expect(text()).not.toMatch(/₩\d/);
    await m.unmount();
  });
});

describe("D. 재고 UNKNOWN — 서버가 원가를 확정했으면 그 원가로 계산한다(79a09cfb)", () => {
  it("D-1 EUR 28 × 1,427.52 + 12,000 = 착지원가 ₩51,971 · 품절로 추정하지 않는다", async () => {
    const m = await mount(snapshotProduct(), resolveDisplayCostBasis(SERVER_EUR, null));
    const t = text();
    expect(t).toContain("€28.00");
    expect(t).toContain("₩51,971");
    expect(t).not.toContain("미확정");
    await m.unmount();
  });
});

describe("E. 기존 동작 불변 — 서버 관측이 없으면 스냅샷 기준 그대로", () => {
  it("E-1 costBasis 없음(기존 호출) · SNAPSHOT — 스냅샷 GBP 37 · 클라이언트 환율 1,800 으로 계산(37 × 1,800 + 12,000 = ₩78,600)", async () => {
    for (const basis of [undefined, { kind: "SNAPSHOT" } as const]) {
      const m = await mount(snapshotProduct(), basis);
      expect(text()).toContain("₩78,600");
      expect(container.querySelector('[data-testid="cost-basis-server-note"]')).toBeNull();
      await m.unmount();
    }
  });
});

describe("F. 배선 — 세 자리가 같은 owner 를 읽는다(소스 · 주석 제외)", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const ws = strip(readFileSync(path.join(__dirname, "..", "..", "CommerceWorkspace.tsx"), "utf8"));
  it("F-1 원가 기준은 owner 한 번 호출로 만든다", () => {
    expect(ws.match(/resolveDisplayCostBasis\(/g)?.length).toBe(1);
  });
  it("F-2 상세 계산 패널이 그 기준을 받는다", () => {
    expect(ws).toContain("costBasis={displayCostBasis}");
  });
  it("F-3 예상 이익(요약 슬롯)도 그 기준을 쓴다 — 미확정이면 null", () => {
    const at = ws.indexOf("const profitability = useMemo(");
    const body = ws.slice(at, ws.indexOf("}, [product, exchangeRates, priceRoundingUnit, displayCostBasis]);", at));
    expect(body).toContain('if (displayCostBasis.kind === "UNRESOLVED" || displayCostBasis.kind === "LOADING") return null;');
    expect(body).toContain("originalAmount: displayCostBasis.amount");
    expect(body).toContain("displayCostBasis.rates");
  });
  it("F-4 상단 권장가도 같은 기준(서버 환율표)을 쓴다", () => {
    expect(ws).toContain('const fromServer = displayCostBasis.kind === "SERVER" ? displayCostBasis : null;');
    expect(ws).toContain("fromServer ? fromServer.rates : exchangeRates?.rates");
  });
});

/**
 * 🔵 MI-COST-BASIS-LOADING-01(CEO 2026-12-26) — **서버 결과 전에는 숫자를 그리지 않는다.**
 * Production 실측: 로딩 몇 초 동안 1b480412 가 ₩96,000(스냅샷 GBP 37) · Lulu 가 ₩276,000 을 보였다가 바뀌었다.
 */
describe("G. 로딩 중 — 스냅샷 옛 가격으로 숫자를 채우지 않는다", () => {
  it("G-1 owner — 로딩이면 서버 관측이 있어도 LOADING(미확정·서버·스냅샷보다 먼저)", async () => {
    const { isCostBasisLoading } = await import("../cost-basis");
    expect(resolveDisplayCostBasis(SERVER_GBP, null, { loading: true })).toEqual({ kind: "LOADING" });
    expect(resolveDisplayCostBasis(null, "SOURCE_PRICE_STALE", { loading: true })).toEqual({ kind: "LOADING" });
    expect(resolveDisplayCostBasis(SERVER_GBP, null, { loading: false }).kind).toBe("SERVER");
    /** 스냅샷이 있으면: 결과 전(null) · 조사 중 → 로딩 / 완료 · 실패 → 로딩 아님. 스냅샷이 없으면 결과가 올 수 없다 → 로딩 아님. */
    expect(isCostBasisLoading("snap", null)).toBe(true);
    expect(isCostBasisLoading("snap", "INVESTIGATING")).toBe(true);
    expect(isCostBasisLoading("snap", "READY")).toBe(false);
    expect(isCostBasisLoading("snap", "FAILED")).toBe(false);
    expect(isCostBasisLoading(null, null)).toBe(false);
  });

  it("G-2 상세 계산 패널 — 확인 중 문장만 · 원화 숫자 0 · 옛 가격 입력칸 없음", async () => {
    const m = await mount(snapshotProduct(), resolveDisplayCostBasis(SERVER_GBP, null, { loading: true }));
    expect(container.querySelector('[data-testid="cost-basis-loading"]')).not.toBeNull();
    expect(text()).toContain("최신 원가를 확인하고 있습니다");
    expect(text()).not.toMatch(/₩\d/);
    expect(Array.from(container.querySelectorAll("input")).map((i) => (i as HTMLInputElement).value)).not.toContain("37");
    await m.unmount();
  });

  it("G-3 확정 카드(PriceEditor) — 권장가 null 이어도 「확인할 수 없어」가 아니라 «확인 중» 이다", async () => {
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const { PriceEditor } = await import("../PriceEditor");
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(PriceEditor, { product: snapshotProduct(), recommendedPriceKrw: null, onUpdateSalePriceKrw: () => {}, costLoading: true }));
    });
    expect(container.querySelector('[data-testid="price-editor-cost-loading"]')).not.toBeNull();
    expect(text()).toContain("최신 원가를 확인하고 있습니다");
    expect(text()).not.toContain("확인할 수 없어");
    expect(text()).not.toMatch(/₩\d/);
    await act(async () => root.unmount());
  });

  it("G-4 확정 카드 — 로딩이 아니면 기존 동작 그대로(권장가 null → 기존 경고)", async () => {
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const { PriceEditor } = await import("../PriceEditor");
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(PriceEditor, { product: snapshotProduct(), recommendedPriceKrw: null, onUpdateSalePriceKrw: () => {} }));
    });
    expect(container.querySelector('[data-testid="price-editor-cost-loading"]')).toBeNull();
    expect(text()).toContain("확인할 수 없어");
    await act(async () => root.unmount());
  });

  it("G-5 배선 — 로딩 판정은 스냅샷 id 와 조사 상태 · 권장가·예상 이익·확정 카드가 같은 기준을 본다(주석 제외)", () => {
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const ws = strip(readFileSync(path.join(__dirname, "..", "..", "CommerceWorkspace.tsx"), "utf8"));
    expect(ws).toContain("const costBasisLoading = isCostBasisLoading(snapshotId, marketComparison?.investigation ?? null);");
    expect(ws).toContain("{ loading: costBasisLoading }");
    expect(ws).toContain('if (displayCostBasis.kind === "LOADING") return null;');
    expect(ws).toContain('if (displayCostBasis.kind === "UNRESOLVED" || displayCostBasis.kind === "LOADING") return null;');
    expect(ws).toContain('costLoading={displayCostBasis.kind === "LOADING"}');
  });
});

/** 🔵 DOMESTIC-EVIDENCE-RECOVERY-01 — 원가 미확정이면 확정 카드가 «서버 사유» 를 말한다(Lulu 실측: 30일 초과). */
describe("H. 확정 카드 — 원가 미확정 사유", () => {
  async function mountEditor(props: Record<string, unknown>) {
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const { PriceEditor } = await import("../PriceEditor");
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(PriceEditor, { product: snapshotProduct(119), recommendedPriceKrw: null, onUpdateSalePriceKrw: () => {}, onOpenPriceCalculation: () => {}, ...props }));
    });
    return () => act(async () => root.unmount());
  }
  it("H-1 30일 초과 — 「30일」 사유 · 「원본 상품 가격을 확인할 수 없어」 아님 · 없는 입구로 안내하지 않는다 · 숫자 0", async () => {
    const un = await mountEditor({ costUnresolvedReason: "SOURCE_PRICE_STALE" });
    expect(container.querySelector('[data-testid="price-editor-cost-unresolved"]')).not.toBeNull();
    expect(text()).toContain("30일");
    expect(text()).not.toContain("원본 상품 가격을 확인할 수 없어");
    expect(text()).not.toContain("가격 계산 기준");
    expect(text()).not.toMatch(/₩\d/);
    await un();
  });
  it("H-2 품절 사유", async () => {
    const un = await mountEditor({ costUnresolvedReason: "SOURCE_SOLD_OUT" });
    expect(text()).toContain("품절");
    await un();
  });
  it("H-3 사유가 없으면 기존 경고 그대로", async () => {
    const un = await mountEditor({});
    expect(text()).toContain("원본 상품 가격을 확인할 수 없어");
    await un();
  });
  it("H-4 배선 — 워크스페이스가 미확정 사유를 확정 카드에 넘긴다(주석 제외)", () => {
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const ws = strip(readFileSync(path.join(__dirname, "..", "..", "CommerceWorkspace.tsx"), "utf8"));
    expect(ws).toContain('costUnresolvedReason={displayCostBasis.kind === "UNRESOLVED" ? displayCostBasis.reason : null}');
  });
});
