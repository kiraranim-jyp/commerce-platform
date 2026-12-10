import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **S1 — Shopify probe 가 «왜» null 인지 적는다** (CPO 작업지시 2026-12-10)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이것은 관측성 계약이고 복구 계약이 아니다.** 실패한 URL 을 다른 URL 로
 *    바꿔 다시 부르는 동작이 **생기지 않았다** 는 것도 같이 단언한다(§C).
 *
 * ── 🔴 외부 HTTP 0 ────────────────────────────────────────────────────────
 * `fetchWithDomainRateLimit` **하나만** mock 한다. 🟢 그 아래(상태코드·JSON 파싱·
 * `/meta.json`·가격 선택)는 **운영 코드 그대로** 돈다 ⟹ 분류가 운영 분기에서 난다.
 * 🔴 `fetchShopifyProductJson` 을 mock 하면 **분류기 자체를 건너뛴다**(그러면 이
 *    계약이 아무것도 보지 못한다 — WU-110 이 적어 둔 그 함정).
 */

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("../rate-limit/domain-rate-limiter", () => ({
  fetchWithDomainRateLimit: fetchMock,
  retryThroughDirectStack: vi.fn(),
}));

const HOST = "https://www.louisemisha.com";
const HANDLE = "astrid-jacket";
const URL_IN = `${HOST}/products/${HANDLE}`;

/** 🟢 응답 하나를 만든다. `url` 은 **도착지** 다(리다이렉트 관측의 입력). */
function res(opts: {
  ok?: boolean;
  status?: number;
  json?: unknown;
  url?: string;
  jsonThrows?: boolean;
}): Response {
  const status = opts.status ?? 200;
  return {
    ok: opts.ok ?? (status >= 200 && status < 300),
    status,
    url: opts.url ?? "",
    json: async () => {
      if (opts.jsonThrows) throw new Error("invalid json");
      return opts.json ?? {};
    },
  } as unknown as Response;
}

const PRODUCT = {
  product: {
    id: 1,
    title: "Astrid Jacket",
    vendor: "Louise Misha",
    images: [],
    options: [],
    variants: [{ id: 11, price: "120.00", price_currency: "EUR", available: true }],
  },
};

/** `/meta.json` 은 항상 정상으로 돌려준다 — 이 계약의 대상이 아니다. */
const META = { currency: "EUR", country: "FR" };

function route(handler: (url: string) => Response | Promise<Response>) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/meta.json")) return res({ json: META, url });
    return handler(url);
  });
}

async function load() {
  return await import("../shopify-market-probe");
}
async function loadJson() {
  return await import("../shopify-product-json");
}

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  vi.restoreAllMocks();
});

// ════════════════════════════════════════════════════════════════════════════
// §A  원본 probe — 사유 일곱 가지 (CPO §7-A)
// ════════════════════════════════════════════════════════════════════════════
describe("§A 원본 Shopify probe — null 사유가 구분된다", () => {
  it("A-1 정상 응답 — ok=true · failure=null · 관측값이 나온다", async () => {
    route((url) => res({ json: PRODUCT, url }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { probeOriginAndKrMarkets } = await load();
    const r = await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN", ref: "snap-1" });
    expect(r?.origin?.amount).toBe(120);
    expect(r?.origin?.currency).toBe("EUR");
    /** 🔴 전건 성공이면 로그를 **적지 않는다** — S1 의 「계측 비용 0」 전제. */
    expect(warn).not.toHaveBeenCalled();
  });

  it("A-2 HTTP 오류 — HTTP_ERROR + 상태코드", async () => {
    route((url) => res({ status: 404, url }));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN", ref: "snap-1" });
    expect(r?.origin).toBeNull();
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.markets[0].failure).toBe("HTTP_ERROR");
    expect(line.markets[0].httpStatus).toBe(404);
  });

  it("A-3 리다이렉트 관측 — 도착지가 다르고 상품이 없으면 REDIRECT", async () => {
    route((url) => (url.includes("/products/") ? res({ json: {}, url: `${HOST}/` }) : res({ json: META, url })));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN" });
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.markets[0].failure).toBe("REDIRECT");
    expect(line.markets[0].redirected).toBe(true);
  });

  it("A-4 상품 데이터 누락 — PRODUCT_DATA_MISSING (도착지가 같을 때)", async () => {
    route((url) => (url.includes("/products/") ? res({ json: { product: undefined }, url }) : res({ json: META, url })));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN" });
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.markets[0].failure).toBe("PRODUCT_DATA_MISSING");
  });

  it("A-4b JSON 파싱 실패도 PRODUCT_DATA_MISSING 이다", async () => {
    route((url) => (url.includes("/products/") ? res({ jsonThrows: true, url }) : res({ json: META, url })));
    const { fetchShopifyProductJsonWithOutcome } = await loadJson();
    const a = await fetchShopifyProductJsonWithOutcome(URL_IN);
    expect(a.result).toBeNull();
    expect(a.failure).toBe("PRODUCT_DATA_MISSING");
  });

  it("A-4c 도착지를 «확인 못 할» 때는 REDIRECT 가 아니다 — 모르는 것을 안다고 적지 않는다", async () => {
    /**
     * 🔴 음성 대조 M6(`redirected !== false` 로 완화)이 **0 FAIL** 이었다 —
     *    `redirected === null` 인 표본이 내 계약에 **없었다**. 그 구멍을 메운다.
     * 🟢 `response.url` 이 빈 문자열이면 도착지를 확인할 수 없다(`null`).
     */
    route((url) => (url.includes("/products/") ? res({ json: {}, url: "" }) : res({ json: META, url })));
    const { fetchShopifyProductJsonWithOutcome } = await loadJson();
    const a = await fetchShopifyProductJsonWithOutcome(URL_IN);
    expect(a.redirected).toBeNull();
    expect(a.failure).toBe("PRODUCT_DATA_MISSING");
  });

  it("A-5 가격 데이터 누락 — PRICE_DATA_MISSING (상품은 있다)", async () => {
    const noPrice = { product: { ...PRODUCT.product, variants: [{ id: 11, available: true }] } };
    route((url) => (url.includes("/products/") ? res({ json: noPrice, url }) : res({ json: META, url })));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN" });
    expect(r?.origin).toBeNull();
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.markets[0].failure).toBe("PRICE_DATA_MISSING");
    /** 🔴 **아래 층 사유를 덮지 않는다** — 조회는 성공했으므로 상태코드가 남는다. */
    expect(line.markets[0].httpStatus).toBe(200);
  });

  it("A-6 요청 예외 — REQUEST_EXCEPTION · 리다이렉트는 «확인 못 함»(null)", async () => {
    route(() => {
      throw new Error("ETIMEDOUT");
    });
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN" });
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.markets[0].failure).toBe("REQUEST_EXCEPTION");
    expect(line.markets[0].httpStatus).toBeNull();
    /** 🔴 `false` 가 아니라 `null` 이다 — 응답이 없으면 확인할 수 없다. */
    expect(line.markets[0].redirected).toBeNull();
  });

  it("A-7 분류 불가 — Shopify handle 이 없으면 UNCLASSIFIED (일곱 번째 사유를 만들지 않는다)", async () => {
    route((url) => res({ json: PRODUCT, url }));
    const { fetchShopifyProductJsonWithOutcome } = await loadJson();
    const a = await fetchShopifyProductJsonWithOutcome("https://example.com/not-a-shopify-path");
    expect(a.result).toBeNull();
    expect(a.failure).toBe("UNCLASSIFIED");
    /** 🟢 probe 경로에서는 도달하지 않는다 — handle 을 먼저 보고 probe 자체를 안 한다. */
    const { probeOriginAndKrMarkets } = await load();
    await expect(probeOriginAndKrMarkets("https://example.com/x")).resolves.toBeNull();
  });
});

// ════════════════════════════════════════════════════════════════════════════
// §B  기록의 불변식
// ════════════════════════════════════════════════════════════════════════════
describe("§B 기록 불변식", () => {
  it("B-1 역할은 호출부가 말한다 — 주지 않으면 UNSPECIFIED 다(추정 금지)", async () => {
    route((url) => res({ status: 404, url }));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(URL_IN);
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    /** 🔴 도메인이 Shopify 라고 ORIGIN 으로 **올리지 않는다**. */
    expect(line.role).toBe("UNSPECIFIED");
    expect(line.ref).toBeNull();
  });

  it("B-2 CANDIDATE 를 선언하면 그대로 기록된다 — 역할 칸이 두 값을 구분한다", async () => {
    route((url) => res({ status: 404, url }));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(URL_IN, { role: "CANDIDATE", ref: "cand-9" });
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.role).toBe("CANDIDATE");
    expect(line.ref).toBe("cand-9");
  });

  it("B-3 성공·실패가 «같은 줄» 에 남는다 — 「성공 ↔ null」 구분이 보존된다", async () => {
    /** origin(프리픽스 없음)은 성공, en-kr 은 404. */
    route((url) => (url.includes("/en-kr/") ? res({ status: 404, url }) : res({ json: PRODUCT, url })));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN", ref: "snap-7" });
    expect(r?.origin?.amount).toBe(120);
    expect(r?.kr).toBeNull();
    /** 🔴 호출 한 번에 **한 줄** 이다(시장마다 한 줄이 아니다). */
    expect(warn).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(warn.mock.calls[0][0]).replace("[PROBE-OUTCOME] ", ""));
    expect(line.markets).toHaveLength(2);
    expect(line.markets.map((m: { ok: boolean }) => m.ok)).toEqual([true, false]);
    expect(line.markets[0].failure).toBeNull();
    expect(line.markets[1].failure).toBe("HTTP_ERROR");
  });

  it("B-4 로그에 전체 URL·상품명·handle·가격이 들어가지 않는다 (host 까지만)", async () => {
    route((url) => res({ status: 404, url }));
    const { probeOriginAndKrMarkets } = await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(`${URL_IN}?variant=11`, { role: "ORIGIN", ref: "snap-1" });
    const raw = String(warn.mock.calls[0][0]);
    expect(raw).toContain("www.louisemisha.com");
    expect(raw).not.toContain(HANDLE);
    expect(raw).not.toContain("/products/");
    expect(raw).not.toContain("Astrid");
    expect(raw).not.toContain("variant");
  });

  it("B-5 result 와 failure 는 서로 배타다 — 한쪽만 채워진 상태가 없다", async () => {
    const cases: Array<() => void> = [
      () => route((url) => res({ json: PRODUCT, url })),
      () => route((url) => res({ status: 500, url })),
      () => route((url) => (url.includes("/products/") ? res({ json: {}, url }) : res({ json: META, url }))),
    ];
    const { fetchShopifyProductJsonWithOutcome } = await loadJson();
    for (const setup of cases) {
      fetchMock.mockReset();
      setup();
      const a = await fetchShopifyProductJsonWithOutcome(URL_IN);
      expect(a.result === null).toBe(a.failure !== null);
    }
  });

  it("B-6 리다이렉트했지만 상품·가격이 있으면 «성공» 이다 — 차단하지 않는다", async () => {
    route((url) =>
      url.includes("/products/") ? res({ json: PRODUCT, url: `${HOST}/products/other-handle` }) : res({ json: META, url }),
    );
    const { fetchShopifyProductJsonWithOutcome } = await loadJson();
    const a = await fetchShopifyProductJsonWithOutcome(URL_IN);
    expect(a.result).not.toBeNull();
    expect(a.failure).toBeNull();
    /** 🟢 리다이렉트 **사실은 보존** 된다 — 성공했다고 지우지 않는다. */
    expect(a.redirected).toBe(true);
  });

  it("B-7 쿼리스트링 차이는 리다이렉트가 아니다 (우리가 붙인 market 파라미터)", async () => {
    const { probeRedirected } = await import("../market-probe-outcome");
    expect(probeRedirected("https://a.com/products/x.json?country=FR", "https://a.com/products/x.json")).toBe(false);
    expect(probeRedirected("https://a.com/products/x.json", "https://a.com/")).toBe(true);
    expect(probeRedirected("https://a.com/products/x.json", null)).toBeNull();
    expect(probeRedirected("https://a.com/products/x.json", "")).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════════════════════
// §C  🔴 변경 없음 — 우회 수집이 «생기지 않았다»
// ════════════════════════════════════════════════════════════════════════════
describe("§C 우회·복구 동작이 추가되지 않았다", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const SRC_JSON = strip(readFileSync(new URL("../shopify-product-json.ts", import.meta.url), "utf8"));
  const SRC_PROBE = strip(readFileSync(new URL("../shopify-market-probe.ts", import.meta.url), "utf8"));

  it("C-1 실패해도 재요청하지 않는다 — fetch 호출 수가 시장 수 + meta 1 을 넘지 않는다", async () => {
    route((url) => res({ status: 404, url }));
    const { probeOriginAndKrMarkets } = await load();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await probeOriginAndKrMarkets(URL_IN, { role: "ORIGIN" });
    const productCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes("/products/"));
    /** 🔴 시장 둘 ⟹ 상품 요청은 **정확히 2** 다. 폴백·재시도가 있으면 늘어난다. */
    expect(productCalls).toHaveLength(2);
  });

  it("C-2 로케일을 떼거나 붙여 재요청하는 코드가 없다", async () => {
    for (const src of [SRC_JSON, SRC_PROBE]) {
      expect(src).not.toContain("stripShopifyLocalePrefix(requestedUrl");
      expect(src).not.toContain("retryWithoutLocale");
      expect(src).not.toContain("fallbackUrl");
    }
  });

  it("C-3 사유 분류가 «차단» 으로 쓰이지 않는다 — failure 로 분기해 결과를 바꾸지 않는다", async () => {
    /** 🔴 분류값을 읽어 결과를 거르는 코드가 있으면 그것은 관측이 아니라 정책이다. */
    expect(SRC_PROBE).not.toContain('=== "REDIRECT"');
    expect(SRC_PROBE).not.toContain('=== "HTTP_ERROR"');
    expect(SRC_JSON).not.toContain('=== "REDIRECT"');
  });

  it("C-4 기존 서명이 살아 있다 — 호출부가 그대로 쓸 수 있다", async () => {
    expect(SRC_JSON).toContain("return (await fetchShopifyProductJsonWithOutcome(url, options)).result;");
    expect(SRC_PROBE).toContain(
      "return (await probeMarketWithOutcome(origin, handle, marketCode, selectedVariantId)).result;",
    );
  });

  it("C-5 실패한 시장은 결과에서 빠진다 — 사유를 적는 것이 「넣는다」가 되지 않았다", async () => {
    expect(SRC_PROBE).toContain(
      "return attempts.map((a) => a.result).filter((r): r is ShopifyMarketProbeResult => r !== null);",
    );
  });

  it("C-6 사이트별 probe(smallable)에는 계측을 넘기지 않는다 — 「계측된다」는 거짓을 만들지 않는다", () => {
    const SRC_DISPATCH = strip(readFileSync(new URL("../market-probe.ts", import.meta.url), "utf8"));
    expect(SRC_DISPATCH).toContain("probeAdditionalShopifyMarkets(sourceUrl, excludeMarketCodes, context)");
    expect(SRC_DISPATCH).toContain("site.probe(sourceUrl, excludeMarketCodes)");
    expect(SRC_DISPATCH).not.toContain("site.probe(sourceUrl, excludeMarketCodes, context)");
  });
});
