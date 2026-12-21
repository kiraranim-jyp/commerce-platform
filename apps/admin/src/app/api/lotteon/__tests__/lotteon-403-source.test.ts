/**
 * LOTTEON-403-CLASSIFY(CPO 2026-12-23) — 403 을 «누가» 냈는지 가른다.
 * 🔴 Production 실측(2026-12-22): OCI·FIXIE 출구 모두 앞단 보안 서비스(Imperva)가
 *    text/html 차단 페이지로 403 을 냈다 — 「IP 미등록」이 아니다.
 * 🟢 IP 미등록 문구는 롯데ON 본체가 JSON 으로 403 을 냈을 때만 쓴다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let next: (() => Response) | null = null;

vi.mock("undici", async () => {
  const actual = await vi.importActual<any>("undici");
  return {
    ...actual,
    fetch: vi.fn(async () => {
      if (!next) throw new Error("unexpected call");
      return next();
    }),
  };
});

vi.mock("@/lib/outbound-proxy", async () => {
  const actual = await vi.importActual<any>("@/lib/outbound-proxy");
  return { ...actual, createOutboundProxyDispatcherAsync: async () => undefined };
});

import { Headers, Response } from "undici";
import { callLotteOnApi, classifyLotteOn403Source, LOTTEON_READ_PATHS } from "../_lib/client";
import { classifyLotteOnHttpStatus, lotteOn403Step } from "../_lib/connection-error";

const imperva403 = () => {
  const h = new Headers();
  h.set("content-type", "text/html");
  h.set("x-cdn", "Imperva");
  h.set("x-iinfo", "1-2-3");
  return new Response('<html style="height:100%"><head><META NAME="ROBOTS" CONTENT="NOINDEX, NOFOLLOW"></head></html>', {
    status: 403,
    headers: h,
  }) as any;
};
const lotteon403 = () =>
  new Response(JSON.stringify({ returnCode: "9999", message: "허용되지 않은 IP" }), {
    status: 403,
    headers: { "content-type": "application/json" },
  }) as any;
const plain403 = () => new Response("Forbidden", { status: 403 }) as any;

describe("롯데ON 403 출처 분류", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOW_EXTERNAL_COMMERCE_API", "1");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    next = null;
  });

  it("Imperva HTML 차단 페이지 → EDGE_SECURITY · IP 미등록이라고 말하지 않는다", async () => {
    next = imperva403;
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok && res.blockSource).toBe("EDGE_SECURITY");
    const issue = classifyLotteOnHttpStatus(403, res.ok ? res.blockSource : undefined)!;
    expect(issue.userMessage).toContain("보안 서비스");
    expect(issue.userMessage).not.toContain("등록되어 있지 않습니다");
    expect(lotteOn403Step(res.ok ? res.blockSource : undefined)).toBe("EDGE_SECURITY_BLOCKED");
  });

  it("롯데ON 본체 JSON 403 → LOTTEON_API · 기존 IP 미등록 안내 그대로", async () => {
    next = lotteon403;
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok && res.blockSource).toBe("LOTTEON_API");
    expect(classifyLotteOnHttpStatus(403, "LOTTEON_API")!.userMessage).toBe("서버 IP가 롯데ON에 등록되어 있지 않습니다.");
    expect(lotteOn403Step("LOTTEON_API")).toBe("IP_NOT_ALLOWLISTED");
  });

  it("JSON 도 아니고 Imperva 헤더도 없으면 → UNKNOWN · 원인을 단정하지 않는다", async () => {
    next = plain403;
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok && res.blockSource).toBe("UNKNOWN");
    const issue = classifyLotteOnHttpStatus(403, "UNKNOWN")!;
    expect(issue.userMessage).toContain("원인 미확정");
    expect(issue.userMessage).not.toContain("등록되어 있지 않습니다");
  });

  it("출처를 모르면(호출부가 넘기지 않으면) IP 미등록이라고 말하지 않는다", () => {
    expect(classifyLotteOnHttpStatus(403)!.userMessage).not.toContain("등록되어 있지 않습니다");
    expect(lotteOn403Step(undefined)).toBe("ACCESS_DENIED_UNKNOWN");
  });

  it("403 이 아닌 응답에는 blockSource 를 붙이지 않는다 · 다른 상태 문구는 그대로", async () => {
    next = () => new Response(JSON.stringify({ returnCode: "0000", data: [] }), { status: 200 }) as any;
    const res = await callLotteOnApi("KEY", { method: "GET", path: LOTTEON_READ_PATHS.identity });
    expect(res.ok && "blockSource" in res).toBe(false);
    expect(classifyLotteOnHttpStatus(401, "EDGE_SECURITY")!.userMessage).toBe("API 인증키가 올바르지 않거나 만료되었습니다.");
  });

  it("순수 분류기 — JSON 이 Imperva 헤더보다 우선한다", () => {
    expect(classifyLotteOn403Source({ json: true, hasEdgeHeader: true })).toBe("LOTTEON_API");
    expect(classifyLotteOn403Source({ json: false, hasEdgeHeader: true })).toBe("EDGE_SECURITY");
    expect(classifyLotteOn403Source({ json: false, hasEdgeHeader: false })).toBe("UNKNOWN");
  });
});
