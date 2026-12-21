/**
 * LOTTEON-COOKIE — 앞단이 `302 → 같은 주소 + Set-Cookie` 를 주면 쿠키를 싣고 다시 간다.
 * 🔴 쿠키는 그 요청 안에서만 쓰고, 다른 호스트로는 보내지 않는다.
 * 🔴 301/302/303 에서 POST 는 GET 으로 바뀐다(fetch 기본 의미와 같다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Call = { url: string; init: any };
const calls: Call[] = [];
let script: Array<(c: Call) => Response> = [];

vi.mock("undici", async () => {
  const actual = await vi.importActual<any>("undici");
  return {
    ...actual,
    fetch: vi.fn(async (url: string, init: any) => {
      const c = { url, init };
      calls.push(c);
      const step = script.shift();
      if (!step) throw new Error("unexpected call");
      return step(c);
    }),
  };
});

vi.mock("@/lib/outbound-proxy", async () => {
  const actual = await vi.importActual<any>("@/lib/outbound-proxy");
  return { ...actual, createOutboundProxyDispatcherAsync: async () => undefined };
});

import { Headers, Response } from "undici";
import { callLotteOnApi, LOTTEON_READ_PATHS, LOTTEON_WRITE_PATHS } from "../_lib/client";

const IDENTITY = "https://openapi.lotteon.com" + LOTTEON_READ_PATHS.identity;

function challenge(location: string, cookies: string[]) {
  return () => {
    const h = new Headers();
    h.set("location", location);
    for (const c of cookies) h.append("set-cookie", c);
    return new Response(null, { status: 302, headers: h }) as any;
  };
}
const ok = () => new Response(JSON.stringify({ returnCode: "0000", message: "ok", data: [] }), { status: 200 }) as any;

describe("롯데ON 쿠키 유지 리다이렉트", () => {
  beforeEach(() => {
    calls.length = 0;
    script = [];
    vi.stubEnv("ALLOW_EXTERNAL_COMMERCE_API", "1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("302 + Set-Cookie 를 받으면 그 쿠키를 싣고 같은 주소로 다시 가서 성공한다", async () => {
    script = [challenge(IDENTITY, ["visid_incap_1=AAA; path=/", "incap_ses_2=BBB; path=/; HttpOnly"]), ok];
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok && res.returnOk).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.init.headers.Cookie).toBeUndefined();
    expect(calls[1]!.init.headers.Cookie).toBe("visid_incap_1=AAA; incap_ses_2=BBB");
    expect(calls[1]!.url).toBe(IDENTITY);
    expect(calls[1]!.init.headers.Authorization).toBe("Bearer KEY");
  });

  it("다른 호스트로 가는 리다이렉트에는 쿠키를 보내지 않는다", async () => {
    script = [challenge("https://other.example.com/x", ["s=SECRET; path=/"]), ok];
    await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(calls[1]!.url).toBe("https://other.example.com/x");
    expect(calls[1]!.init.headers.Cookie).toBeUndefined();
  });

  it("302 에서 POST 는 GET 으로 바뀌고 본문을 버린다", async () => {
    const path = Object.values(LOTTEON_WRITE_PATHS)[0] as string;
    script = [challenge(IDENTITY, ["s=1"]), ok];
    await callLotteOnApi("KEY", { method: "POST", path, body: { a: 1 } });
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[1]!.init.method).toBe("GET");
    expect(calls[1]!.init.body).toBeUndefined();
    expect(calls[1]!.init.headers["Content-Type"]).toBeUndefined();
  });

  it("307 은 메서드와 본문을 유지한다", async () => {
    const path = Object.values(LOTTEON_WRITE_PATHS)[0] as string;
    script = [
      () => {
        const h = new Headers();
        h.set("location", "https://openapi.lotteon.com" + path);
        return new Response(null, { status: 307, headers: h }) as any;
      },
      ok,
    ];
    await callLotteOnApi("KEY", { method: "POST", path, body: { a: 1 } });
    expect(calls[1]!.init.method).toBe("POST");
    expect(calls[1]!.init.body).toBe(JSON.stringify({ a: 1 }));
  });

  it("쿠키는 요청마다 새로 시작한다(전역 저장 없음)", async () => {
    script = [challenge(IDENTITY, ["s=1"]), ok, ok];
    await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(calls[2]!.init.headers.Cookie).toBeUndefined();
  });
});
