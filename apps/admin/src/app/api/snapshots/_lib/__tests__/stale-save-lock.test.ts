/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 STALE-SAVE-LOCK 계약 (CPO 승인 2026-12-20)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측 사고 — 2026-12-20 10:22 `8e87f985`: DB 에서 정리한 원상품 가격이 브라우저 세션에
 * 남은 예전 화면의 자동 저장으로 37,200 EUR 로 되돌아갔다.
 *
 * 🔴 가짜 Supabase 는 **조건(eq)을 실제로 적용** 한다 — `updated_at` 조건이 맞지 않으면
 *    0행이다. 그래서 「읽은 뒤 누가 먼저 썼다」를 그대로 재현할 수 있다.
 * DB 접근 0 · 네트워크 0.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Row {
  id: string;
  workspace_id: string;
  source_url: string;
  title: string | null;
  thumbnail_url: string | null;
  status: string;
  workspace: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  last_opened_at: string;
}

let db: Row;
/** 🔴 다음 update «직전» 에 한 번 끼어드는 다른 작성자(경쟁 재현). */
let interleave: (() => void) | null = null;
let updateCalls = 0;

function makeFakeSupabase() {
  return {
    rpc: () => Promise.resolve({ data: null, error: null }),
    from() {
      const filters: Array<[string, unknown]> = [];
      let mode: "select" | "update" = "select";
      let payload: Record<string, unknown> | null = null;
      const matches = () => filters.every(([k, v]) => (db as unknown as Record<string, unknown>)[k] === v);
      const chain: Record<string, unknown> = {
        select() {
          return chain;
        },
        update(p: Record<string, unknown>) {
          mode = "update";
          payload = p;
          return chain;
        },
        insert() {
          return chain;
        },
        eq(k: string, v: unknown) {
          filters.push([k, v]);
          return chain;
        },
        maybeSingle() {
          if (mode === "update" && payload) {
            updateCalls += 1;
            if (interleave) {
              const f = interleave;
              interleave = null;
              f();
            }
            if (!matches()) return Promise.resolve({ data: null, error: null });
            db = { ...db, ...(payload as Partial<Row>) };
            return Promise.resolve({ data: structuredClone(db), error: null });
          }
          return Promise.resolve({ data: matches() ? structuredClone(db) : null, error: null });
        },
        single() {
          return Promise.resolve({ data: structuredClone(db), error: null });
        },
      };
      return chain;
    },
  };
}

vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => makeFakeSupabase() }));

let mod: typeof import("../snapshot");

beforeEach(async () => {
  updateCalls = 0;
  interleave = null;
  db = {
    id: "snap-1",
    workspace_id: "ws-1",
    source_url: "https://louisemisha.com/en/products/x",
    title: "t",
    thumbnail_url: null,
    status: "IN_PROGRESS",
    /** 🟢 정리 직후의 DB — 가격은 미확정이고 내용 버전은 1 이다. */
    workspace: {
      url: "https://louisemisha.com/en/products/x",
      revision: 1,
      canonicalProduct: { price: { value: { amount: 0, currency: "" } }, priceValidity: "MISSING" },
      searchRun: { at: "keep" },
    },
    created_at: "2026-12-20T08:44:00.000000+00:00",
    updated_at: "2026-12-20T10:21:59.123456+00:00",
    last_opened_at: "2026-12-20T10:21:59.123456+00:00",
  };
  vi.resetModules();
  mod = await import("../snapshot");
});

const base = { id: "snap-1", sourceUrl: "https://louisemisha.com/en/products/x", title: "t", thumbnailUrl: null, workspaceId: "ws-1" };
const staleWorkspace = {
  url: "https://louisemisha.com/en/products/x",
  canonicalProduct: { price: { value: { amount: 37200, currency: "EUR" } }, priceValidity: "VALID" },
} as never;
const dbPrice = () => (db.workspace.canonicalProduct as { price: { value: { amount: number } } }).price.value.amount;

describe("A. 과거 세션으로 최신 DB 덮어쓰기 → 차단", () => {
  it("A-1 🔴 예전 버전(0)으로 저장하면 충돌이고 DB 는 그대로다(실측 사고 재현)", async () => {
    const before = structuredClone(db);
    const r = await mod.saveSnapshot({ ...base, workspace: staleWorkspace, baseRevision: 0 });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.conflict).toBe(true);
    expect(db).toEqual(before);
    expect(dbPrice()).toBe(0);
    expect(updateCalls).toBe(0);
  });

  it("A-2 🔴 버전을 모르는 화면(배포 전 세션 · baseRevision 없음)도 충돌이다", async () => {
    const r = await mod.saveSnapshot({ ...base, workspace: staleWorkspace });
    expect(r.ok === false && r.conflict).toBe(true);
    expect(dbPrice()).toBe(0);
  });

  it("A-3 🟢 충돌 응답은 DB 의 최신 스냅샷을 같이 준다(화면 복구용)", async () => {
    const r = await mod.saveSnapshot({ ...base, workspace: staleWorkspace, baseRevision: 0 });
    expect(r.ok === false && r.snapshot?.workspace).toMatchObject({ revision: 1 });
  });
});

describe("B. 두 탭 동시 편집 → 먼저 저장된 변경 보존 · 나중 저장은 충돌", () => {
  it("B-1 순차 — 탭 A 저장 뒤 같은 기준(1)의 탭 B 는 충돌한다", async () => {
    const a = await mod.saveSnapshot({ ...base, workspace: { url: "A" } as never, baseRevision: 1 });
    expect(a.ok).toBe(true);
    expect(db.workspace.revision).toBe(2);
    const b = await mod.saveSnapshot({ ...base, workspace: { url: "B" } as never, baseRevision: 1 });
    expect(b.ok === false && b.conflict).toBe(true);
    expect(db.workspace.url).toBe("A");
  });

  it("B-2 🔴 경쟁 — 읽은 직후 다른 탭이 먼저 쓰면(updated_at 변경) 다시 읽고 충돌한다", async () => {
    interleave = () => {
      db = { ...db, workspace: { ...db.workspace, url: "A", revision: 2 }, updated_at: "2026-12-20T10:30:00.000000+00:00" };
    };
    const b = await mod.saveSnapshot({ ...base, workspace: { url: "B" } as never, baseRevision: 1 });
    expect(b.ok === false && b.conflict).toBe(true);
    expect(db.workspace.url).toBe("A");
    expect(db.workspace.revision).toBe(2);
  });
});

describe("C. 카테고리 추천 · 검색 관측 저장 → 같은 잠금(서버 소유 칸 한 칸만)", () => {
  it("C-1 🔴 추천이 외부 API 를 기다리는 사이 셀러가 저장해도 셀러 편집이 살아남는다", async () => {
    interleave = () => {
      db = {
        ...db,
        workspace: { ...db.workspace, url: "셀러 편집", revision: 2 },
        updated_at: "2026-12-20T10:30:00.000000+00:00",
      };
    };
    const ok = await mod.saveSnapshotCategoryCache("snap-1", "ws-1", { status: "READY", sourceUrlKey: "k" });
    expect(ok).toBe(true);
    expect(db.workspace.url).toBe("셀러 편집");
    expect((db.workspace.canonicalProduct as Record<string, unknown>).categoryRecommendationCache).toEqual({
      status: "READY",
      sourceUrlKey: "k",
    });
    /** 🔴 서버 소유 칸은 내용 버전을 올리지 않는다 — 셀러의 다음 저장이 충돌하지 않는다. */
    expect(db.workspace.revision).toBe(2);
    const next = await mod.saveSnapshot({ ...base, workspace: { url: "셀러 편집2", canonicalProduct: {} } as never, baseRevision: 2 });
    expect(next.ok).toBe(true);
  });

  it("C-2 🔴 추천 캐시 저장은 상품의 다른 칸(가격)을 건드리지 않는다", async () => {
    await mod.saveSnapshotCategoryCache("snap-1", "ws-1", { status: "PENDING", sourceUrlKey: "k" });
    expect(dbPrice()).toBe(0);
    expect((db.workspace.canonicalProduct as Record<string, unknown>).priceValidity).toBe("MISSING");
  });

  it("C-3 🟢 캐시를 지우는 요청(undefined)은 그 칸만 없앤다", async () => {
    await mod.saveSnapshotCategoryCache("snap-1", "ws-1", { status: "PENDING", sourceUrlKey: "k" });
    await mod.saveSnapshotCategoryCache("snap-1", "ws-1", undefined);
    expect(db.workspace.canonicalProduct).not.toHaveProperty("categoryRecommendationCache");
    expect(dbPrice()).toBe(0);
  });

  it("C-4 🔴 검색 관측 저장도 경쟁에서 다른 편집을 덮지 않는다", async () => {
    interleave = () => {
      db = { ...db, workspace: { ...db.workspace, url: "셀러 편집", revision: 2 }, updated_at: "2026-12-20T10:31:00.000000+00:00" };
    };
    const ok = await mod.saveSnapshotSearchRun("snap-1", "ws-1", { at: "new" });
    expect(ok).toBe(true);
    expect(db.workspace.url).toBe("셀러 편집");
    expect(db.workspace.searchRun).toEqual({ at: "new" });
    expect(db.workspace.revision).toBe(2);
  });

  it("C-5 🔴 남의 workspace 스냅샷에는 쓰지 못한다", async () => {
    expect(await mod.saveSnapshotCategoryCache("snap-1", "ws-OTHER", { status: "READY" })).toBe(false);
    expect(await mod.saveSnapshotSearchRun("snap-1", "ws-OTHER", { at: "x" })).toBe(false);
    expect(db.workspace.searchRun).toEqual({ at: "keep" });
  });
});

describe("D. 정상 단일 사용자 저장 → 기존대로 성공", () => {
  it("D-1 🟢 기준이 맞으면 저장되고 버전이 +1 된다", async () => {
    const r = await mod.saveSnapshot({ ...base, workspace: { url: "edit", canonicalProduct: { title: "x" } } as never, baseRevision: 1 });
    expect(r.ok).toBe(true);
    expect(db.workspace.url).toBe("edit");
    expect(db.workspace.revision).toBe(2);
    expect(r.ok && r.snapshot.workspace.revision).toBe(2);
  });

  it("D-2 🟢 연속 저장 — 응답의 버전을 다음 기준으로 쓰면 계속 성공한다", async () => {
    let rev = 1;
    for (const url of ["e1", "e2", "e3"]) {
      const r = await mod.saveSnapshot({ ...base, workspace: { url } as never, baseRevision: rev });
      expect(r.ok).toBe(true);
      rev = r.ok ? (r.snapshot.workspace.revision ?? 0) : -1;
    }
    expect(db.workspace).toMatchObject({ url: "e3", revision: 4 });
  });

  it("D-3 🟢 SEARCHRUN 보존 규칙 그대로 — 수신에 키가 없으면 기존 값을 둔다", async () => {
    await mod.saveSnapshot({ ...base, workspace: { url: "edit" } as never, baseRevision: 1 });
    expect(db.workspace.searchRun).toEqual({ at: "keep" });
  });

  it("D-4 🟢 수신 상품에 추천 캐시가 없으면 DB 의 캐시를 보존한다(같은 규칙)", async () => {
    await mod.saveSnapshotCategoryCache("snap-1", "ws-1", { status: "READY", sourceUrlKey: "k" });
    await mod.saveSnapshot({ ...base, workspace: { url: "edit", canonicalProduct: { title: "x" } } as never, baseRevision: 1 });
    expect((db.workspace.canonicalProduct as Record<string, unknown>).categoryRecommendationCache).toEqual({
      status: "READY",
      sourceUrlKey: "k",
    });
    expect((db.workspace.canonicalProduct as Record<string, unknown>).title).toBe("x");
  });

  it("D-5 🟢 이 기능 이전 스냅샷(revision 없음)은 0 으로 읽는다", async () => {
    db = { ...db, workspace: { url: "legacy" } };
    const r = await mod.saveSnapshot({ ...base, workspace: { url: "edit" } as never, baseRevision: 0 });
    expect(r.ok).toBe(true);
    expect(db.workspace.revision).toBe(1);
  });

  it("D-6 🔴 클라이언트가 보낸 revision 값은 믿지 않는다(서버가 매긴다)", async () => {
    await mod.saveSnapshot({ ...base, workspace: { url: "edit", revision: 999 } as never, baseRevision: 1 });
    expect(db.workspace.revision).toBe(2);
  });
});

describe("E. 시각 정밀도", () => {
  it("E-1 🔴 새 updated_at 은 항상 읽은 값보다 크다(같은 밀리초·마이크로초 값이어도)", () => {
    const future = new Date(Date.now() + 60_000).toISOString().replace("Z", "999+00:00");
    const next = mod.nextUpdatedAt(future);
    expect(Date.parse(next)).toBeGreaterThan(Date.parse(future));
    expect(Date.parse(mod.nextUpdatedAt(null))).toBeGreaterThan(0);
  });

  it("E-2 🟢 버전 읽기 — 숫자가 아니면 0", () => {
    expect(mod.workspaceRevisionOf({ revision: 3 })).toBe(3);
    expect(mod.workspaceRevisionOf({ revision: "3" })).toBe(0);
    expect(mod.workspaceRevisionOf(null)).toBe(0);
    expect(mod.workspaceRevisionOf({ revision: -1 })).toBe(0);
  });
});
