import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 🔵 READONLY-VERIFY-02(CPO 승인 2026-12-29 · P0 읽기 전용 검증 완성) — 상세 화면(`/pipeline?resume=`)을
 * `?verify=readonly` 로 열면 DB 에 쓰지 않는다. 표시가 없으면 동작이 바뀌지 않는다.
 *
 * 상세 화면 진입이 DB 에 쓰던 자리(조사 결과) —
 *   ① GET /api/snapshots/[id]                      → 열람 시각(last_opened_at) UPDATE
 *   ② GET /api/price-history/[id]                  → 열람 시각 + 환율·관심도 캐시 저장
 *   ③ GET /api/price-history/[id]/candidate-reviews → 원상품 해석(resolveOrigin) 중 열람 시각 UPDATE
 *   ④ GET /api/exchange-rates                      → 환율 저장
 *   ⑤ 화면 자동 저장(saveSnapshotToServer)          → 스냅샷 저장(내용이 바뀌었을 때)
 */

const WS = "11111111-1111-1111-1111-111111111111";
const ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROW = {
  id: ID,
  workspace_id: WS,
  source_url: "https://example.com/p",
  title: "t",
  thumbnail_url: null,
  status: "IN_PROGRESS",
  workspace: {},
  created_at: "2026-12-22T00:00:00.000Z",
  updated_at: "2026-12-22T00:00:00.000Z",
  last_opened_at: "2026-12-22T00:00:00.000Z",
  job_key: null,
  product_id: null,
};
let modes: string[] = [];
function stub() {
  return {
    from: () => {
      let mode = "select";
      const result = async () => ({ data: mode === "update" ? { ...ROW, last_opened_at: "2026-12-29T00:00:00.000Z" } : ROW, error: null });
      const chain = {
        select: () => chain,
        update: () => {
          mode = "update";
          return chain;
        },
        eq: () => chain,
        maybeSingle: async () => {
          modes.push(mode);
          return result();
        },
        single: async () => {
          modes.push(mode);
          return result();
        },
      };
      return chain;
    },
  };
}
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => stub() }));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ ok: true, user: { workspaceId: WS } }) }));

const { GET } = await import("../../[id]/route");
const { withReadonlyVerify, isReadonlyVerifySearch } = await import("@/lib/readonly-verify");
const { reviewQueueHref } = await import("@/app/pipeline/commerce/review-pending-count");

const call = (q: string) => GET(new Request(`https://x.test/api/snapshots/${ID}${q}`), { params: Promise.resolve({ id: ID }) });
beforeEach(() => {
  modes = [];
});

const SRC = (p: string) =>
  readFileSync(resolve(__dirname, "../../../../..", p), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

describe("① 스냅샷 조회", () => {
  it("V2-1 대조군 — 기본 모드는 열람 시각을 갱신한다(이 하니스가 쓰기를 «볼 수 있다»)", async () => {
    const res = await call("");
    expect(res.status).toBe(200);
    expect(modes).toContain("update");
  });
  it("V2-2 🔴 검증 모드 — UPDATE 0 · 같은 스냅샷을 돌려준다", async () => {
    const res = await call("?verify=readonly");
    expect(res.status).toBe(200);
    expect(modes).not.toContain("update");
    const body = (await res.json()) as { snapshot: { id: string } };
    expect(body.snapshot.id).toBe(ID);
  });
});

describe("②③④ 서버 경로 — 검증 표시가 있으면 쓰기 없는 조회를 쓴다", () => {
  it("V2-3 가격 이력 GET — 검증 모드에서 readOnlySnapshot + persistCaches:false", () => {
    const s = SRC("app/api/price-history/[snapshotId]/route.ts");
    expect(s).toMatch(/isReadonlyVerify\(request\)/);
    expect(s).toMatch(/readOnlySnapshot: true, persistCaches: false/);
  });
  it("V2-4 후보 검토 GET — 검증 모드에서 원상품 해석이 getSnapshotRaw", () => {
    const s = SRC("app/api/price-history/[snapshotId]/candidate-reviews/route.ts");
    expect(s).toMatch(/readonly \? await getSnapshotRaw\(snapshotId, workspaceId\) : await getSnapshot\(snapshotId, workspaceId\)/);
    expect(s).toMatch(/resolveOrigin\(snapshotId, auth\.user\.workspaceId, isReadonlyVerify\(request\)\)/);
  });
  it("V2-5 환율 GET — 검증 모드에서 저장 생략", () => {
    expect(SRC("app/api/exchange-rates/route.ts")).toMatch(/fetchLiveExchangeRates\(\{ persist: !isReadonlyVerify\(request\) \}\)/);
  });
});

describe("⑤ 화면 — 표시를 API 로 넘기고 자동 저장을 끈다", () => {
  it("V2-6 상세 화면이 부르는 네 API 에 표시가 실린다", () => {
    expect(SRC("app/pipeline/page.tsx")).toMatch(/fetch\(withReadonlyVerify\(`\/api\/snapshots\/\$\{resumeId\}`, window\.location\.search\)\)/);
    const panel = SRC("app/pipeline/commerce/DomesticPriceIntelligencePanel.tsx");
    expect(panel.match(/fetch\(withReadonlyVerify\(`\/api\/price-history\/\$\{snapshotId\}`, window\.location\.search\)\)/g)?.length).toBe(2);
    expect(panel).not.toMatch(/fetch\(`\/api\/price-history\/\$\{snapshotId\}`\)/);
    expect(SRC("app/pipeline/commerce/use-candidate-review.ts")).toMatch(
      /fetch\(withReadonlyVerify\(`\/api\/price-history\/\$\{snapshotId\}\/candidate-reviews`, window\.location\.search\)\)/,
    );
    expect(SRC("app/pipeline/CommerceWorkspace.tsx")).toMatch(/fetch\(withReadonlyVerify\("\/api\/exchange-rates", window\.location\.search\)\)/);
  });
  it("V2-7 🔴 검증 모드에서 자동 저장 함수가 맨 앞에서 끝난다", () => {
    const s = SRC("app/pipeline/page.tsx");
    const at = s.indexOf("async function saveSnapshotToServer(");
    const head = s.slice(at, at + 300);
    expect(head).toMatch(/if \(isReadonlyVerifySearch\(window\.location\.search\)\) return;/);
  });
  it("V2-8 배지 주소 — 검증 표시는 해시 «앞» 에 붙는다 · 표시 없으면 그대로", () => {
    expect(withReadonlyVerify(reviewQueueHref(ID), "?verify=readonly")).toBe(`/pipeline?resume=${ID}&verify=readonly#mi-review-queue`);
    expect(withReadonlyVerify(reviewQueueHref(ID), "")).toBe(reviewQueueHref(ID));
    expect(isReadonlyVerifySearch("?verify=readonly")).toBe(true);
    expect(isReadonlyVerifySearch("?verify=x")).toBe(false);
    expect(SRC("app/today/page.tsx")).toMatch(/router\.push\(withReadonlyVerify\(reviewQueueHref\(product\.id\), window\.location\.search\)\)/);
  });
});
