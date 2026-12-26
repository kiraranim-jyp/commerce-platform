import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 🔵 MI-ORIGIN-REQUEST-BOUND-01 — 요청 범위 예산(네트워크 0).
 * 🔴 범위 밖 동작은 한 글자도 바뀌지 않는다(429 재요청 · 우회 경로 · 헤더 초과 재요청 그대로).
 * 🔴 범위 안에서는 실제 시도를 세고 · 상한에서 막고 · 재요청을 하지 않고 · 같은 범위 안에서만 메모한다.
 */
const direct = vi.fn();
vi.mock("../../utils/direct-html-fetch", () => ({ fetchHtmlDirect: (...a: unknown[]) => direct(...a) }));

/** 운영 가드의 DNS 단계만 대신한다(샌드박스는 이름을 풀지 못한다) — URL 모양 검사는 실제 함수 그대로. */
vi.mock("../../utils/outbound-guard", async (orig) => {
  const actual = await orig<typeof import("../../utils/outbound-guard")>();
  return {
    ...actual,
    assertPublicOutboundTarget: async (raw: string) => {
      const shape = actual.classifyOutboundUrl(raw);
      return shape.ok ? { ok: true, url: shape.url, addresses: ["203.0.113.10"] } : shape;
    },
  };
});

const { fetchWithDomainRateLimit } = await import("../domain-rate-limiter");
const { createOutboundBudget, runWithOutboundBudget, memoizeInOutboundBudget, OutboundBudgetExceededError } = await import("../outbound-budget");
const { fetchShopifyShopMeta } = await import("../../shopify-product-json");

let n = 0;
/** 테스트마다 다른 호스트 — 도메인 간격·429 차단 상태가 테스트 사이에 새지 않게. */
const host = () => `t${++n}.example.com`;
const overflow = () => {
  const e = new TypeError("fetch failed");
  (e as { cause?: unknown }).cause = { code: "UND_ERR_HEADERS_OVERFLOW" };
  return e;
};
afterEach(() => {
  vi.unstubAllGlobals();
  direct.mockReset();
});

describe("범위 밖 — 기존 동작 불변", () => {
  it("429 → 1회 재요청 후 우회 경로까지 간다(기존 그대로)", async () => {
    const f = vi.fn(async () => new Response("", { status: 429 }));
    vi.stubGlobal("fetch", f);
    direct.mockResolvedValue({ status: 200, html: "ok", finalUrl: "" });
    const r = await fetchWithDomainRateLimit(`https://${host()}/a`);
    expect(f).toHaveBeenCalledTimes(2);
    expect(direct).toHaveBeenCalledTimes(1);
    expect(r.status).toBe(200);
  }, 20_000);

  it("헤더 초과 → 우회 경로로 다시 받는다(기존 그대로)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw overflow(); }));
    direct.mockResolvedValue({ status: 200, html: "big", finalUrl: "" });
    const r = await fetchWithDomainRateLimit(`https://${host()}/a`);
    expect(r.status).toBe(200);
    expect(direct).toHaveBeenCalledTimes(1);
  });

  it("스토어 정보는 매번 받는다(범위 밖 메모 없음)", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ currency: "GBP", country: "GB" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const h = host();
    await fetchShopifyShopMeta(`https://${h}`);
    await fetchShopifyShopMeta(`https://${h}`);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("범위 안 — 재요청 0 · 실제 시도 계수 · 상한 차단", () => {
  it("429 → 그 1회로 끝난다(재요청 0 · 우회 0) · 시도 1", async () => {
    const f = vi.fn(async () => new Response("", { status: 429 }));
    vi.stubGlobal("fetch", f);
    const b = createOutboundBudget(10);
    const r = await runWithOutboundBudget(b, () => fetchWithDomainRateLimit(`https://${host()}/a`));
    expect(r.status).toBe(429);
    expect(f).toHaveBeenCalledTimes(1);
    expect(direct).not.toHaveBeenCalled();
    expect(b.attempts).toBe(1);
    expect(b.records[0].status).toBe(429);
  });

  it("헤더 초과 → 우회하지 않고 원래 오류 · 실패도 1회로 센다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw overflow(); }));
    const b = createOutboundBudget(10);
    await expect(runWithOutboundBudget(b, () => fetchWithDomainRateLimit(`https://${host()}/a`))).rejects.toThrow("fetch failed");
    expect(direct).not.toHaveBeenCalled();
    expect(b.attempts).toBe(1);
    expect(b.records[0].status).toBeNull();
  });

  it("리다이렉트 홉은 각각 1회", async () => {
    const h = host();
    const f = vi.fn(async (u: string) =>
      String(u).endsWith("/a") ? new Response(null, { status: 302, headers: { location: `https://${h}/b` } }) : new Response("ok", { status: 200 }),
    );
    vi.stubGlobal("fetch", f);
    const b = createOutboundBudget(10);
    await runWithOutboundBudget(b, () => fetchWithDomainRateLimit(`https://${h}/a`));
    expect(b.attempts).toBe(2);
    expect(b.records.map((x) => x.target)).toEqual([`${h}/a`, `${h}/b`]);
  });

  it("상한에 닿으면 보내지 않고 던진다 — 전역 fetch 호출 수 == 상한", async () => {
    const f = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", f);
    const b = createOutboundBudget(2);
    const h = host();
    await runWithOutboundBudget(b, async () => {
      await fetchWithDomainRateLimit(`https://${h}/1`);
      await fetchWithDomainRateLimit(`https://${h}/2`);
      await expect(fetchWithDomainRateLimit(`https://${h}/3`)).rejects.toBeInstanceOf(OutboundBudgetExceededError);
    });
    expect(f).toHaveBeenCalledTimes(2);
    expect([b.attempts, b.blocked]).toEqual([2, 1]);
  }, 20_000);

  it("스토어 정보는 같은 범위 안에서 origin 마다 1회 · 다른 origin 은 따로 · 범위가 다르면 공유 0", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ currency: "GBP", country: "GB" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const h1 = host();
    const h2 = host();
    const b = createOutboundBudget(10);
    await runWithOutboundBudget(b, async () => {
      await fetchShopifyShopMeta(`https://${h1}`);
      await fetchShopifyShopMeta(`https://${h1}`);
      await fetchShopifyShopMeta(`https://${h2}`);
    });
    expect(f).toHaveBeenCalledTimes(2);
    await runWithOutboundBudget(createOutboundBudget(10), () => fetchShopifyShopMeta(`https://${h1}`));
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("동시에 도는 두 범위는 숫자·메모를 공유하지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok", { status: 200 })));
    const a = createOutboundBudget(5);
    const c = createOutboundBudget(5);
    await Promise.all([
      runWithOutboundBudget(a, () => fetchWithDomainRateLimit(`https://${host()}/x`)),
      runWithOutboundBudget(c, async () => {
        await fetchWithDomainRateLimit(`https://${host()}/y`);
        await fetchWithDomainRateLimit(`https://${host()}/z`);
      }),
    ]);
    expect([a.attempts, c.attempts]).toEqual([1, 2]);
    expect(await runWithOutboundBudget(a, () => memoizeInOutboundBudget("k", async () => 1))).toBe(1);
    expect(await runWithOutboundBudget(c, () => memoizeInOutboundBudget("k", async () => 2))).toBe(2);
  });
});

describe("상한 경계 — 31 · 32 · 33", () => {
  it("31회 뒤 1회 허용(32번째) · 33번째는 보내지 않는다 · 실패 응답(500)도 1회로 센다", async () => {
    const f = vi.fn(async (u: string) => new Response("x", { status: String(u).endsWith("/fail") ? 500 : 200 }));
    vi.stubGlobal("fetch", f);
    const b = createOutboundBudget(32);
    await runWithOutboundBudget(b, async () => {
      for (let i = 0; i < 30; i++) await fetchWithDomainRateLimit(`https://${host()}/ok`);
      const failed = await fetchWithDomainRateLimit(`https://${host()}/fail`);
      expect(failed.status).toBe(500);
      expect(b.attempts).toBe(31);
      await fetchWithDomainRateLimit(`https://${host()}/ok`);
      expect(b.attempts).toBe(32);
      await expect(fetchWithDomainRateLimit(`https://${host()}/ok`)).rejects.toBeInstanceOf(OutboundBudgetExceededError);
    });
    expect(f).toHaveBeenCalledTimes(32);
    expect([b.attempts, b.blocked]).toEqual([32, 1]);
    expect(b.records.filter((x) => x.status === 500)).toHaveLength(1);
  });
});
