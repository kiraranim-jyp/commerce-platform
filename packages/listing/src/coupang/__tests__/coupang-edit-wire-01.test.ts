import { afterEach, describe, expect, it, vi } from "vitest";
import { coupangExecutor } from "../../executors/coupang.executor";

/**
 * 🔵 COUPANG-EDIT-WIRE-01(CEO 2027-01-02) — 화면의 「등록된 상품 수정 → [상품 수정]」이 쿠팡에서 한 번도
 * UPDATE 로 가지 못했다. 실행기가 `editedFields` 를 안 보내 서버가 CREATE 경로로 판단했다.
 */
afterEach(() => vi.unstubAllGlobals());

async function sentBody(context: Record<string, unknown>) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "SUBMITTED", platform: "coupang" })));
  vi.stubGlobal("fetch", fetchMock);
  await coupangExecutor.execute({} as never, { validations: [] } as never, "LIVE" as never, context as never);
  const init = fetchMock.mock.calls[0][1] as RequestInit;
  return JSON.parse(String(init.body));
}

describe("실행기가 수정 정보를 서버에 싣는다", () => {
  it("🔴 editedFields · expectedExternalProductId 를 보낸다", async () => {
    const body = await sentBody({ snapshotId: "s1", editedFields: ["name"], expectedExternalProductId: "16522711037" });
    expect(body.editedFields).toEqual(["name"]);
    expect(body.expectedExternalProductId).toBe("16522711037");
  });
  it("새 등록이면 editedFields 가 없다 — 서버는 CREATE 경로 그대로", async () => {
    const body = await sentBody({ snapshotId: "s1" });
    expect("editedFields" in body).toBe(false);
  });
});
