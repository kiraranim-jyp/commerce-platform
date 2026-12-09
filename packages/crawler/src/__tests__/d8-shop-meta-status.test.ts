import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 D8(CPO 승인, 2026-12-09) — `/meta.json` 관측 «시도» 상태를 가른다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 이 파일이 잠그는 것은 하나다 — **「모른다」를 네 가지로 가른다.**
 *   지금까지 `fetchShopifyShopMeta` 는 ⒜ HTTP 오류 ⒝ 파싱 실패 ⒞ 네트워크 실패를
 *   전부 같은 `null` 로 돌려줬고, ⒟ 「200 인데 통화를 선언하지 않았다」만 구분됐다.
 *
 * 🔴 CPO 조건 — `NOT_ATTEMPTED` 는 **요청을 시도하지 않았음이 «명확한» 경우만** 쓴다.
 *    `shopMeta === null` 하나로 미시도를 추정하지 않는다. 그래서 아래 A-5 가
 *    「이 함수는 그 값을 스스로 내지 않는다」를 전수로 단언한다.
 */

const fetchMock = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("../rate-limit/domain-rate-limiter", () => ({
  fetchWithDomainRateLimit: (...args: unknown[]) => fetchMock.fn(...args),
}));

const {
  fetchShopifyShopMeta,
  fetchShopifyShopMetaWithStatus,
  SHOP_META_FETCH_STATUSES,
} = await import("../shopify-product-json");

const ORIGIN = "https://junioredition.com";

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as unknown as Response;
}

/** 🔴 주석 안의 문자열이 계약을 통과시키는 함정을 막는다(헌장 §5 — 여덟 번 걸린 자리). */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}
function read(rel: string): string {
  return stripComments(readFileSync(path.join(__dirname, rel), "utf8"));
}

beforeEach(() => {
  fetchMock.fn.mockReset();
});

/* ═══════════════ A. 네 결말을 가른다 ═══════════════ */

describe("D8 A — /meta.json 의 결말 네 가지가 서로 다른 값이 된다", () => {
  it("A-1 200 + 통화 선언 → OK · 통화는 대문자", async () => {
    fetchMock.fn.mockResolvedValue(jsonResponse({ currency: "gbp", country: "gb", name: "Junior Edition" }));

    const r = await fetchShopifyShopMetaWithStatus(ORIGIN);

    expect(r.status).toBe("OK");
    expect(r.meta?.currency).toBe("GBP");
    expect(r.meta?.country).toBe("GB");
  });

  it("A-2 200 + 통화 «미선언» → NO_CURRENCY · meta 는 살아 있고 currency 만 null", async () => {
    fetchMock.fn.mockResolvedValue(jsonResponse({ country: "GB", name: "Junior Edition" }));

    const r = await fetchShopifyShopMetaWithStatus(ORIGIN);

    // 🔴 「매장을 못 읽었다」가 아니다 — 매장은 읽었고 통화를 «안 적어 뒀다».
    expect(r.status).toBe("NO_CURRENCY");
    expect(r.meta).not.toBeNull();
    expect(r.meta?.currency).toBeNull();
    expect(r.meta?.country).toBe("GB");
  });

  it("A-3 !ok(404/403) → HTTP_ERROR · meta null", async () => {
    fetchMock.fn.mockResolvedValue(jsonResponse({}, false, 404));

    const r = await fetchShopifyShopMetaWithStatus(ORIGIN);

    expect(r.status).toBe("HTTP_ERROR");
    expect(r.meta).toBeNull();
  });

  it("A-4 예외(타임아웃·네트워크·파싱) → REQUEST_FAILED · meta null", async () => {
    fetchMock.fn.mockRejectedValue(new Error("TimeoutError"));
    expect(await fetchShopifyShopMetaWithStatus(ORIGIN)).toEqual({ meta: null, status: "REQUEST_FAILED" });

    // 파싱 실패도 같은 칸이다 — 둘 다 「시도했고 끝내지 못했다」다.
    fetchMock.fn.mockReset();
    fetchMock.fn.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error("not json");
      },
    } as unknown as Response);
    expect(await fetchShopifyShopMetaWithStatus(ORIGIN)).toEqual({ meta: null, status: "REQUEST_FAILED" });
  });

  it("A-5 🔴 이 함수는 NOT_ATTEMPTED 를 «스스로 내지 않는다» — 항상 시도하기 때문이다", async () => {
    const outcomes: string[] = [];
    for (const setup of [
      () => fetchMock.fn.mockResolvedValue(jsonResponse({ currency: "EUR" })),
      () => fetchMock.fn.mockResolvedValue(jsonResponse({})),
      () => fetchMock.fn.mockResolvedValue(jsonResponse({}, false, 500)),
      () => fetchMock.fn.mockRejectedValue(new Error("boom")),
    ]) {
      fetchMock.fn.mockReset();
      setup();
      outcomes.push((await fetchShopifyShopMetaWithStatus(ORIGIN)).status);
    }

    expect(outcomes).toEqual(["OK", "NO_CURRENCY", "HTTP_ERROR", "REQUEST_FAILED"]);
    expect(outcomes).not.toContain("NOT_ATTEMPTED");
    // 🔴 그 값은 /meta.json 을 애초에 부르지 않는 생산자만 적는다(B-1).
    expect(read("../shopify-product-json.ts")).not.toMatch(/status:\s*"NOT_ATTEMPTED"/);
  });

  it("A-6 위임은 동작이 불변이다 — 기존 호출부는 meta 만 본다", async () => {
    fetchMock.fn.mockResolvedValue(jsonResponse({ currency: "EUR", country: "ES" }));
    expect(await fetchShopifyShopMeta(ORIGIN)).toEqual({
      currency: "EUR",
      country: "ES",
      name: null,
      shipsToCountries: null,
    });

    fetchMock.fn.mockReset();
    fetchMock.fn.mockResolvedValue(jsonResponse({}, false, 404));
    expect(await fetchShopifyShopMeta(ORIGIN)).toBeNull();

    // 🔴 구현이 두 벌로 갈리지 않는다 — 위임은 한 줄이어야 한다.
    const src = read("../shopify-product-json.ts");
    expect(src).toMatch(
      /export async function fetchShopifyShopMeta\(origin: string\): Promise<ShopifyShopMeta \| null> \{\s*return \(await fetchShopifyShopMetaWithStatus\(origin\)\)\.meta;\s*\}/,
    );
  });

  it("A-7 요청 수가 늘지 않았다 — 한 번 부르면 HTTP 1회다(불변조건 ⑦)", async () => {
    fetchMock.fn.mockResolvedValue(jsonResponse({ currency: "EUR" }));

    await fetchShopifyShopMetaWithStatus(ORIGIN);

    expect(fetchMock.fn).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.fn.mock.calls[0]![0])).toBe(`${ORIGIN}/meta.json`);
  });
});

/* ═══════════════ B. 생산자와 어휘 ═══════════════ */

describe("D8 B — 생산자가 상태를 빠뜨릴 수 없다", () => {
  it("B-1 🔴 smallable probe 가 NOT_ATTEMPTED 를 적는 근거는 «호출이 0» 이라는 사실이다", () => {
    const src = read("../smallable-market-probe.ts");

    // 그 파일에는 /meta.json 을 부르는 코드가 한 건도 없다 — 그래서 「미시도」가 확정된다.
    expect(src).not.toContain("meta.json");
    expect(src).not.toContain("fetchShopifyShopMeta");
    // 그리고 실제로 그 값을 적는다.
    expect(src).toMatch(/shopMetaStatus:\s*"NOT_ATTEMPTED"/);
  });

  it("B-2 🔴 shopMetaStatus 는 «필수» 칸이다 — optional 로 두면 조용히 빠진다(WU-137)", () => {
    const src = read("../market-probe-result.ts");

    expect(src).toMatch(/shopMetaStatus:\s*ShopMetaFetchStatus \| null;/);
    // `?` 가 붙으면 새 생산자가 칸을 빠뜨려도 typecheck 가 통과한다.
    expect(src).not.toMatch(/shopMetaStatus\?/);
  });

  it("B-3 🔴 Shopify probe 는 «꾸며낸» 상태를 적지 않는다 — 모르면 null 이다", () => {
    const src = read("../shopify-market-probe.ts");

    expect(src).toMatch(/shopMetaStatus:\s*result\?\.shopMetaStatus \?\? null,/);
    // 🔴 `?? "NOT_ATTEMPTED"` 로 메우면 「안 물었다」는 없는 사실이 생긴다.
    expect(src).not.toMatch(/shopMetaStatus:[^\n]*NOT_ATTEMPTED/);
  });

  it("B-4 어휘는 다섯 개이고 이 배열 하나가 소유한다", () => {
    expect([...SHOP_META_FETCH_STATUSES]).toEqual([
      "OK",
      "NO_CURRENCY",
      "HTTP_ERROR",
      "REQUEST_FAILED",
      "NOT_ATTEMPTED",
    ]);
  });
});
