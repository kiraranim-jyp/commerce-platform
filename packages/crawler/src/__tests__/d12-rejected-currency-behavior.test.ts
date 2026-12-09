/**
 * 🔴🔴 **D12 B-7 (CPO 지시 2026-12-09) — 통화 거부를 «실제 `universalExtract` 경로» 로 확인한다.**
 *
 * 왜 이 파일이 따로 있는가:
 * ```
 * 기존 D12 계약 34건은 `resolveSourcePrice` · `extractFromJsonLd` · `buildCanonicalProduct`
 * 를 부르고 **`universalExtract` 를 한 번도 부르지 않았다**. 그래서 변이 P1
 * (`if (wrongForRegisteredSource || localizedToMarketplace) {` → `if (false) {`)이
 * **75건 전부를 통과** 했다 — 문장은 남고 그것을 일으키는 조건만 사라지기 때문이다.
 * ```
 * 🔴 소스 문자열 단언(B-6)은 그 구멍을 좁히지만 **동작 검증을 대체하지 않는다**(CPO 명시).
 * 이 파일이 그 행동 축이다 — 느린 경로를 실제로 타서 산출물을 본다.
 *
 * 🔴 **거부 로직은 느린 경로에만 있다**(`tryFastPath` 밖). 빠른 경로에 통화 가드를
 *    두지 않는 결정은 D13 에서 CPO 가 확정했고 **이 파일은 그것을 바꾸지 않는다** —
 *    단지 느린 경로의 기존 동작을 잠근다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

/** 느린 경로로 내려가게 한다 — 어떤 SiteStrategy 에도 안 걸리는 상태. */
vi.mock("../site-strategies/registry", () => ({
  trySiteStrategies: async () => null,
}));

/** 🔴 Playwright 를 켜지 않는다 — 느린 경로의 **형태만** 세운다. */
const PAGE = {
  addInitScript: async () => {},
  goto: async () => ({ status: () => 200, allHeaders: async () => ({}) }),
  waitForTimeout: async () => {},
  evaluate: async () => {},
  content: async () => "<html><body><h1>t</h1></body></html>",
  close: async () => {},
};
vi.mock("../browser-launcher", () => ({
  launchChromium: async () => ({
    newPage: async () => PAGE,
    close: async () => {},
  }),
}));

/** 🔴 가격을 **이 함수가 만든다** — 거부 판단의 입력이다. 통화만 바꿔 두 경우를 만든다. */
const extractProductData = vi.fn();
vi.mock("../product-data-extractor", async (importOriginal) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return { ...real, extractProductData: (...a: unknown[]) => extractProductData(...a) };
});

import { universalExtract } from "../universal-extractor";

const URL_ = "https://shop.example.com/products/some-product";

function withPrice(currency: string) {
  extractProductData.mockResolvedValue({
    data: {
      title: "Some Product",
      price: { amount: 73000, currency },
      priceValidity: "VALID",
      priceSourceRawText: `${currency} 73,000`,
      options: [],
    },
    sources: {},
  });
}

beforeEach(() => {
  extractProductData.mockReset();
});

describe("D12 B-7 통화 거부 — 실제 universalExtract 경로", () => {
  it("🔴🔴 B-7-a KRW 가격이 실제로 거부된다 — 상태·관찰·빈 가격이 «한 번에» 성립한다", async () => {
    withPrice("KRW");
    const r = await universalExtract(URL_);
    const d = r.productData;
    /** 🔴 넷을 같이 단언한다 — 하나만 보면 변이가 다른 칸으로 빠져나간다. */
    expect(d.priceValidity).toBe("REJECTED_CURRENCY");
    expect(d.rejectedPrice).toEqual({
      amount: 73000,
      currency: "KRW",
      rawText: "KRW 73,000",
    });
    /** 🔴🔴 거부한 금액이 **가격으로 남지 않는다** — 소비처가 집으면 원가가 오염된다. */
    expect(d.price).toBeUndefined();
  });

  it("🟢 B-7-b 정상 통화는 **건드리지 않는다** — 거부가 전역 정책이 되지 않는다", async () => {
    withPrice("EUR");
    const d = (await universalExtract(URL_)).productData;
    expect(d.priceValidity).toBe("VALID");
    expect(d.price).toEqual({ amount: 73000, currency: "EUR" });
    expect(d.rejectedPrice).toBeUndefined();
  });

  it("🔴 B-7-c `rawText` 가 없으면 **지어내지 않는다** — 숫자 원본이면 문자열이 없다", async () => {
    extractProductData.mockResolvedValue({
      data: { title: "T", price: { amount: 73000, currency: "KRW" }, priceValidity: "VALID", options: [] },
      sources: {},
    });
    const d = (await universalExtract(URL_)).productData;
    expect(d.priceValidity).toBe("REJECTED_CURRENCY");
    expect(d.rejectedPrice).toEqual({ amount: 73000, currency: "KRW" });
    expect(d.rejectedPrice?.rawText).toBeUndefined();
  });
});
