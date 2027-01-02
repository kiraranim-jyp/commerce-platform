import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 🔵 EGRESS-WORKSPACE-01(CEO 2027-01-02) — 「나는 잘 되는데 셀러는 연결 실패」.
 *
 * 운영 실측: 다른 셀러 workspace(df50fd5e)는 외부 연결 경로를 한 번도 고르지 않아 env 폴백(OCI 먼저)으로
 * 나갔고, OCI 가 죽어 있어 롯데ON 조회가 21초 타임아웃으로 끝났다(Vercel 로그 proxy=OCI).
 * 커머스 계정은 workspace 구분 없이 하나라 출구도 하나다 ⟹ 운영자가 최근 고른 값을 따른다.
 */

type Row = { workspace_id: string | null; egress_provider: string | null; updated_at: string };
let rows: Row[] = [];

function query() {
  const filters: Array<(r: Row) => boolean> = [];
  let ordered = false;
  const q = {
    select: () => q,
    eq: (col: string, val: unknown) => {
      if (col === "workspace_id") filters.push((r) => r.workspace_id === val);
      return q;
    },
    is: (col: string, val: unknown) => {
      if (col === "workspace_id" && val === null) filters.push((r) => r.workspace_id === null);
      return q;
    },
    not: (col: string) => {
      if (col === "egress_provider") filters.push((r) => r.egress_provider !== null);
      return q;
    },
    order: () => {
      ordered = true;
      return q;
    },
    limit: () => q,
    maybeSingle: async () => {
      let hit = rows.filter((r) => filters.every((f) => f(r)));
      if (ordered) hit = [...hit].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      return { data: hit[0] ?? null, error: null };
    },
  };
  return q;
}

vi.mock("../supabase-admin", () => ({ getSupabaseAdmin: () => ({ from: () => query() }) }));

import { readEgressSelection } from "../egress-settings";
import { describeOutboundFailure } from "../outbound-proxy";

beforeEach(() => {
  rows = [
    { workspace_id: null, egress_provider: null, updated_at: "2026-09-23T00:00:00Z" },
    { workspace_id: "ws-seller", egress_provider: null, updated_at: "2026-09-29T00:00:00Z" },
    { workspace_id: "ws-ceo", egress_provider: "FIXIE", updated_at: "2027-01-01T10:42:00Z" },
  ];
});

describe("① 선택을 안 한 workspace 는 운영자가 최근 고른 경로로 나간다", () => {
  it("🔴 셀러 workspace(값 없음) → FIXIE (전에는 null → env 폴백 OCI)", async () => {
    expect(await readEgressSelection("ws-seller")).toEqual({ provider: "FIXIE", store: "READY" });
  });

  it("자기 값이 있으면 그 값이 이긴다", async () => {
    rows.push({ workspace_id: "ws-own", egress_provider: "OCI", updated_at: "2026-10-01T00:00:00Z" });
    expect((await readEgressSelection("ws-own")).provider).toBe("OCI");
  });

  it("아무도 고르지 않았으면 null — env 폴백(기존 계약) 그대로", async () => {
    rows = rows.map((r) => ({ ...r, egress_provider: null }));
    expect((await readEgressSelection("ws-seller")).provider).toBeNull();
  });
});

describe("② 연결 실패가 «어느 홉» 인지 셀러 화면에 한 줄로 선다", () => {
  const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });

  it("🔴 프록시 경유 타임아웃 → 따져 외부 연결 경로 · 셀러 계정 문제가 아님", () => {
    const m = describeOutboundFailure("롯데ON", "OCI", timeout);
    expect(m).toContain("외부 연결 경로(OCI)");
    expect(m).toContain("셀러 계정·API 키 문제가 아닙니다");
  });

  it("프록시 407 → 운영자 확인", () => {
    const e = new TypeError("fetch failed", { cause: new Error("Proxy response (407) !== 200 when HTTP Tunneling") });
    expect(describeOutboundFailure("쿠팡", "FIXIE", e)).toContain("인증이 거부됐습니다");
  });

  it("프록시 없이 타임아웃이면 채널 응답 지연이라고 말한다(홉을 지어내지 않는다)", () => {
    const m = describeOutboundFailure("네이버", "NONE", timeout);
    expect(m).not.toContain("외부 연결 경로");
    expect(m).toContain("네이버 응답이 제한 시간 안에 오지 않았습니다");
  });

  it("세 채널 호출부가 이 문장을 쓴다", () => {
    const read = (p: string) => readFileSync(join(__dirname, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(read("../../app/api/coupang/_lib/client.ts")).toContain('describeOutboundFailure("쿠팡", provider, error)');
    expect(read("../../app/api/naver/_lib/client.ts").match(/message: await naverNetworkMessage\(error\)/g)?.length).toBe(3);
    expect(read("../../app/api/lotteon/_lib/request.ts")).toContain('describeOutboundFailure("롯데ON", proxyProvider');
  });
});
