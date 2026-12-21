/**
 * WEEK-CLOSE 진단 — 롯데ON 이 리다이렉트를 끝없이 돌려줄 때 «첫 응답 모양» 만 남긴다.
 * 🔴 쿠키 값·쿼리 문자열은 로그에 남지 않는다 · POST 는 다시 보내지 않는다 ·
 *    반환값(실패 결과)은 바뀌지 않는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<{ url: string; init: any }> = [];
let mode: "loop" | "ok" = "loop";

vi.mock("undici", async () => {
  const actual = await vi.importActual<any>("undici");
  return {
    ...actual,
    fetch: vi.fn(async (url: string, init: any) => {
      calls.push({ url, init });
      if (mode === "ok") return new actual.Response(JSON.stringify({ returnCode: "0000" }), { status: 200 });
      if (init?.redirect === "manual") {
        const h = new actual.Headers();
        h.set("location", "https://openapi.lotteon.com/v1/openapi/common/v1/identity?secret=abc");
        h.append("set-cookie", "incap_ses_1=SECRETVALUE; path=/");
        h.append("set-cookie", "visid_incap_2=OTHERSECRET; path=/");
        h.set("x-cdn", "Imperva");
        return new actual.Response(null, { status: 302, headers: h });
      }
      throw new TypeError("fetch failed", { cause: new Error("redirect count exceeded") });
    }),
  };
});

vi.mock("@/lib/outbound-proxy", async () => {
  const actual = await vi.importActual<any>("@/lib/outbound-proxy");
  return { ...actual, createOutboundProxyDispatcherAsync: async () => undefined };
});

import { callLotteOnApi, LOTTEON_READ_PATHS, LOTTEON_WRITE_PATHS } from "../_lib/client";

describe("롯데ON 리다이렉트 진단 로그", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    calls.length = 0;
    mode = "loop";
    // fetch 는 위에서 모의 응답으로 바꿨다 — 실제 롯데ON 호출은 나가지 않는다.
    vi.stubEnv("ALLOW_EXTERNAL_COMMERCE_API", "1");
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it("GET 이 redirect count exceeded 로 실패하면 첫 응답 모양을 한 줄 남긴다 · 결과는 그대로 실패", async () => {
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok).toBe(false);
    expect(res.ok ? null : res.step).toBe("NETWORK_ERROR");
    // 쿠키를 실어도 계속 302 면 상한(20)까지 따라간 뒤 실패하고, 진단 요청이 1회 더 나간다.
    expect(calls).toHaveLength(21);
    expect(calls.every((c) => c.init.redirect === "manual")).toBe(true);
    const line = warn.mock.calls.map((c) => String(c[0])).find((s) => s.startsWith("[LOTTEON-REDIRECT-DIAG]"));
    expect(line).toBeDefined();
    const j = JSON.parse(line!.slice(line!.indexOf("{")));
    expect(j.status).toBe(302);
    expect(j.sameTarget).toBe(true);
    expect(j.setCookieNames).toEqual(["incap_ses_1", "visid_incap_2"]);
    expect(j.xCdn).toBe("Imperva");
    expect(line).not.toContain("SECRETVALUE");
    expect(line).not.toContain("OTHERSECRET");
    expect(line).not.toContain("secret=abc");
    expect(line).not.toContain("KEY");
  });

  it("POST 가 실패해도 진단 요청은 보내지 않는다", async () => {
    const res = await callLotteOnApi("KEY", { method: "POST", path: Object.values(LOTTEON_WRITE_PATHS)[0] as string, body: {} });
    expect(res.ok).toBe(false);
    expect(warn.mock.calls.some((c) => String(c[0]).startsWith("[LOTTEON-REDIRECT-DIAG]"))).toBe(false);
  });

  it("정상 응답이면 진단 요청이 없다", async () => {
    mode = "ok";
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });
});

