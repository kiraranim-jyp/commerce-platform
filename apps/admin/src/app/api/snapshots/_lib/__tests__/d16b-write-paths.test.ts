/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D16-B ⑤⑥ — «행동» 테스트** (3층 폴백 실동작 · NULL 한 건 → UNKNOWN)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 소스 앵커로는 **「폴백이 실제로 내려가는가」** 를 못 본다 — 그래서 여기서는
 *    Supabase 를 흉내내 **문장 단위로 몇 번 어떤 payload 가 갔는지** 를 센다.
 * 🔴 스텁을 no-op 으로 두지 않는다 — `insert` 실패를 **조건부** 로 만들어야
 *    「L1 만 실패」와 「L1·L2 실패」가 갈린다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  snapInserts: [] as Record<string, unknown>[],
  snapUpdates: [] as Record<string, unknown>[],
  /** payload 가 이 술어를 만족하면 그 insert 는 «실패» 한다. */
  failInsertIf: null as null | ((p: Record<string, unknown>) => boolean),
  failUpdateIf: null as null | ((p: Record<string, unknown>) => boolean),
  /** update 가 0행을 갱신했는가(= 그 스냅샷이 없다). */
  updateReturnsNoRow: false,
  /** 복합 키 조회용 */
  subjectRow: null as null | Record<string, unknown>,
  subjectSelectError: false,
  missingKeyRows: [] as Record<string, unknown>[],
  missingKeySelectError: false,
  siblingRows: [] as Record<string, unknown>[],
  siblingSelectError: false,
}));

vi.mock("@/lib/supabase-admin", () => {
  type State = {
    table: string;
    op: "select" | "insert" | "update" | null;
    payload: Record<string, unknown>;
    eq: Record<string, unknown>;
    is: Record<string, unknown>;
    limit: number | null;
  };

  const make = (s: State) => {
    const self: Record<string, unknown> = {};
    const chain = (fn: (st: State) => void) => (...args: unknown[]) => {
      fn(s);
      void args;
      return self;
    };
    self.select = chain(() => {
      if (!s.op) s.op = "select";
    });
    self.insert = (p: Record<string, unknown>) => {
      s.op = "insert";
      s.payload = p;
      if (s.table === "product_snapshots") hoisted.snapInserts.push(p);
      return self;
    };
    self.update = (p: Record<string, unknown>) => {
      s.op = "update";
      s.payload = p;
      if (s.table === "product_snapshots") hoisted.snapUpdates.push(p);
      return self;
    };
    self.eq = (col: string, val: unknown) => {
      s.eq[col] = val;
      return self;
    };
    self.is = (col: string, val: unknown) => {
      s.is[col] = val;
      return self;
    };
    self.order = chain(() => {});
    self.limit = (n: number) => {
      s.limit = n;
      return self;
    };

    const resolveRows = (): { data: unknown; error: { message: string } | null } => {
      if (s.op === "insert") {
        const fail = hoisted.failInsertIf?.(s.payload) ?? false;
        if (fail) return { data: null, error: { message: "column does not exist" } };
        return { data: { ...s.payload, id: "NEW", created_at: "t", updated_at: "t", last_opened_at: "t" }, error: null };
      }
      if (s.op === "update") {
        const fail = hoisted.failUpdateIf?.(s.payload) ?? false;
        if (fail) return { data: null, error: { message: "column does not exist" } };
        if (hoisted.updateReturnsNoRow) return { data: null, error: null };
        return { data: { ...s.payload, id: "EXISTING", created_at: "t", updated_at: "t", last_opened_at: "t" }, error: null };
      }
      /* select — 세 질의를 «모양» 으로 가른다 */
      if ("source_url_key" in s.is) {
        if (hoisted.missingKeySelectError) return { data: null, error: { message: "boom" } };
        return { data: hoisted.missingKeyRows, error: null };
      }
      if ("id" in s.eq) {
        if (hoisted.subjectSelectError) return { data: null, error: { message: "boom" } };
        return { data: hoisted.subjectRow, error: null };
      }
      if (hoisted.siblingSelectError) return { data: null, error: { message: "boom" } };
      return { data: hoisted.siblingRows, error: null };
    };

    self.single = async () => resolveRows();
    self.maybeSingle = async () => resolveRows();
    self.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve(resolveRows()).then(res, rej);
    return self;
  };

  const client = {
    from: (table: string) => make({ table, op: null, payload: {}, eq: {}, is: {}, limit: null }),
    rpc: async () => ({ data: 7, error: null }),
  };
  return { getSupabaseAdmin: () => client };
});

import { duplicateSnapshot, saveSnapshot } from "../snapshot";
import { resolveSameSourceSnapshotIdsByCompositeKey } from "../attempts-summary";
import { buildSiblingKeys } from "../snapshot-sibling-keys";

const WS = "ws-1";
const URL_A = "https://a.com/products/x";
const CANON_A = "https://a.com/products/x";
const workspace = { canonicalProduct: { sourceUrl: CANON_A } } as never;
const ROW_FIELDS = ["source_url", "title", "thumbnail_url", "workspace", "workspace_id"];

function reset() {
  hoisted.snapInserts = [];
  hoisted.snapUpdates = [];
  hoisted.failInsertIf = null;
  hoisted.failUpdateIf = null;
  hoisted.updateReturnsNoRow = false;
  hoisted.subjectRow = null;
  hoisted.subjectSelectError = false;
  hoisted.missingKeyRows = [];
  hoisted.missingKeySelectError = false;
  hoisted.siblingRows = [];
  hoisted.siblingSelectError = false;
}

/* ════════════════════════════════════════════════════════════════════════════
   ⑤ 3층 폴백 — 실동작
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ⑤ insert 3층 폴백", () => {
  beforeEach(reset);

  it("E-1 정상이면 L1 한 번에 끝나고 두 키가 «같이» 실린다", async () => {
    const r = await saveSnapshot({ sourceUrl: URL_A, title: null, thumbnailUrl: null, workspace, workspaceId: WS });
    expect(r.ok).toBe(true);
    expect(hoisted.snapInserts).toHaveLength(1);
    const k = buildSiblingKeys(URL_A, workspace);
    expect(hoisted.snapInserts[0].source_url_key).toBe(k.sourceUrlKey);
    expect(hoisted.snapInserts[0].canonical_url_key).toBe(k.canonicalUrlKey);
    expect(hoisted.snapInserts[0].job_key).toBe("JOB-" + String(hoisted.snapInserts[0].job_key).split("-")[1] + "-007");
  });

  it("E-2 🔴 키 컬럼이 없으면 L2 로 내려가고 **job_key·product_id 를 잃지 않는다**", async () => {
    hoisted.failInsertIf = (p) => "source_url_key" in p;
    const r = await saveSnapshot({ sourceUrl: URL_A, title: null, thumbnailUrl: null, workspace, workspaceId: WS });
    expect(r.ok).toBe(true);
    expect(hoisted.snapInserts).toHaveLength(2);
    expect(hoisted.snapInserts[1]).not.toHaveProperty("source_url_key");
    expect(hoisted.snapInserts[1]).toHaveProperty("job_key");
    expect(hoisted.snapInserts[1]).toHaveProperty("product_id");
  });

  it("E-3 🔴 job_key 컬럼까지 없으면 L3(바닥 층)으로 내려가고 필드가 `row` «그대로» 다", async () => {
    hoisted.failInsertIf = (p) => "source_url_key" in p || "job_key" in p;
    const r = await saveSnapshot({ sourceUrl: URL_A, title: null, thumbnailUrl: null, workspace, workspaceId: WS });
    expect(r.ok).toBe(true);
    expect(hoisted.snapInserts).toHaveLength(3);
    expect(Object.keys(hoisted.snapInserts[2]).sort()).toEqual([...ROW_FIELDS].sort());
  });

  it("E-4 세 층이 다 실패하면 오류를 돌려준다 (조용히 성공으로 적지 않는다)", async () => {
    hoisted.failInsertIf = () => true;
    const r = await saveSnapshot({ sourceUrl: URL_A, title: null, thumbnailUrl: null, workspace, workspaceId: WS });
    expect(r.ok).toBe(false);
    expect(hoisted.snapInserts).toHaveLength(3);
  });

  it("E-5 update(W1)는 2층 — 키 컬럼이 없으면 키 없이 다시 쓴다", async () => {
    hoisted.failUpdateIf = (p) => "source_url_key" in p;
    hoisted.subjectRow = { workspace: {} };
    const r = await saveSnapshot({
      id: "EXISTING",
      sourceUrl: URL_A,
      title: null,
      thumbnailUrl: null,
      workspace,
      workspaceId: WS,
    });
    expect(r.ok).toBe(true);
    expect(hoisted.snapUpdates).toHaveLength(2);
    expect(hoisted.snapUpdates[0]).toHaveProperty("source_url_key");
    expect(hoisted.snapUpdates[1]).not.toHaveProperty("source_url_key");
  });

  it("E-6 🔴 「그 스냅샷이 없다」는 **재시도하지 않는다** — 컬럼 부재가 아니다", async () => {
    hoisted.updateReturnsNoRow = true;
    hoisted.subjectRow = { workspace: {} };
    const r = await saveSnapshot({
      id: "GONE",
      sourceUrl: URL_A,
      title: null,
      thumbnailUrl: null,
      workspace,
      workspaceId: WS,
    });
    expect(r.ok).toBe(false);
    expect(hoisted.snapUpdates).toHaveLength(1);
  });

  it("E-7 duplicate(W4)는 키를 **재계산** 해 싣고, 컬럼이 없으면 키 없이 복제한다", async () => {
    hoisted.subjectRow = {
      id: "SRC",
      source_url: URL_A,
      title: "t",
      thumbnail_url: null,
      workspace,
      workspace_id: WS,
      /* 🔴 원본의 «저장된» 키가 오염돼 있어도 복제되지 않아야 한다 */
      source_url_key: "STALE",
      canonical_url_key: "STALE",
    };
    const r = await duplicateSnapshot("SRC", WS);
    expect(r.ok).toBe(true);
    const k = buildSiblingKeys(URL_A, workspace);
    expect(hoisted.snapInserts[0].source_url_key).toBe(k.sourceUrlKey);
    expect(hoisted.snapInserts[0].source_url_key).not.toBe("STALE");
    expect(hoisted.snapInserts[0].status).toBe("IN_PROGRESS");

    reset();
    hoisted.subjectRow = { id: "SRC", source_url: URL_A, title: "t", thumbnail_url: null, workspace, workspace_id: WS };
    hoisted.failInsertIf = (p) => "source_url_key" in p;
    const r2 = await duplicateSnapshot("SRC", WS);
    expect(r2.ok).toBe(true);
    expect(hoisted.snapInserts).toHaveLength(2);
    expect(hoisted.snapInserts[1]).not.toHaveProperty("source_url_key");
  });
});

/* ════════════════════════════════════════════════════════════════════════════
   ⑥ NULL 한 건이라도 있으면 그 workspace 는 UNKNOWN
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ⑥ NULL 사전 검사 → UNKNOWN", () => {
  beforeEach(reset);
  const K = buildSiblingKeys(URL_A, workspace);

  it("F-1 🔴🔴 키가 비어 있는 행이 **한 건** 있으면 UNKNOWN 이다 (부분 집합으로 판정하지 않는다)", async () => {
    hoisted.subjectRow = { workspace_id: WS, source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey };
    hoisted.missingKeyRows = [{ id: "other" }];
    hoisted.siblingRows = [{ id: "sib", source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey }];
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
  });

  it("F-2 비어 있는 행이 없으면 복합 키로 형제를 낸다", async () => {
    hoisted.subjectRow = { workspace_id: WS, source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey };
    hoisted.missingKeyRows = [];
    hoisted.siblingRows = [
      { id: "same", source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey },
      /* 🔴 KEY 1 은 같고 KEY 2 가 다르다 = D15 B 사례 ⟹ 형제가 아니다 */
      { id: "other-product", source_url_key: K.sourceUrlKey, canonical_url_key: "https://a.com/products/zz" },
      /* 🟡 비대칭 — 묶는다 */
      { id: "asym", source_url_key: K.sourceUrlKey, canonical_url_key: null },
    ];
    const r = await resolveSameSourceSnapshotIdsByCompositeKey("S");
    expect(r.state).toBe("RESOLVED");
    expect(r.state === "RESOLVED" && r.snapshotIds.sort()).toEqual(["S", "asym", "same"]);
  });

  it("F-3 사전 검사 질의가 «실패» 하면 UNKNOWN 이다", async () => {
    hoisted.subjectRow = { workspace_id: WS, source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey };
    hoisted.missingKeySelectError = true;
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
  });

  it("F-4 창이 포화하면 UNKNOWN 이다 (한도 규약 그대로)", async () => {
    hoisted.subjectRow = { workspace_id: WS, source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey };
    hoisted.siblingRows = Array.from({ length: 1000 }, (_, i) => ({
      id: `s${i}`,
      source_url_key: K.sourceUrlKey,
      canonical_url_key: K.canonicalUrlKey,
    }));
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
  });

  it("F-5 주체 자신의 키가 없으면 UNKNOWN 이다 (「형제 없음」으로 읽지 않는다)", async () => {
    hoisted.subjectRow = { workspace_id: WS, source_url_key: null, canonical_url_key: null };
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
  });

  it("F-6 주체 조회가 실패하거나 행이 없으면 UNKNOWN 이다", async () => {
    hoisted.subjectSelectError = true;
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
    reset();
    hoisted.subjectRow = null;
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
  });

  it("F-7 형제 조회가 실패하면 UNKNOWN 이다", async () => {
    hoisted.subjectRow = { workspace_id: WS, source_url_key: K.sourceUrlKey, canonical_url_key: K.canonicalUrlKey };
    hoisted.siblingSelectError = true;
    await expect(resolveSameSourceSnapshotIdsByCompositeKey("S")).resolves.toEqual({ state: "UNKNOWN" });
  });
});
