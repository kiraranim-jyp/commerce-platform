/**
 * 🔵 P1 E-6 — 「새 상품 분석」·새로고침 때 직전 상품의 빈 스냅샷이 하나 더 생겼다(2026-12-20).
 *
 * 운영 실측(12-19 23:45~12-20 00:02): 분석이 끝난 상품마다 약 3분 뒤 **같은 URL** 의 스냅샷이
 * 하나 더 생겼다 — 검색 기록 없음 · JOB 번호·product_id 새로 발급(4건 반복).
 * 원인: 세션 저장소 복원이 화면(product/result)만 되살리고 **스냅샷 ID 를 되살리지 않았다**
 *       ⟹ 2초 자동 저장이 `snapshotIdRef === null` 로 보고 insert 했다.
 * 🔴 페이지를 마운트하지 않고 소스 성질로 잠근다(주석 제거 후).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raw = readFileSync(join(__dirname, "..", "page.tsx"), "utf8");
const src = raw.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/[^\n]*$/gm, " ");

describe("E-6 복원은 «기존 스냅샷» 으로 돌아간다", () => {
  it("R-1 🔴 세션 저장소에 스냅샷 ID 를 같이 남긴다", () => {
    const at = src.indexOf("sessionStorage.setItem(");
    const block = src.slice(at, src.indexOf("sessionStorage.removeItem(WORKSPACE_STORAGE_KEY)", at));
    expect(block).toContain("snapshotId: snapshotIdRef.current ?? snapshotId ?? undefined");
    expect(block).toContain("jobKey: jobKey ?? undefined");
  });

  it("R-2 🔴 복원 때 snapshotIdRef 를 «hydrated 전에» 세운다 — 첫 저장이 update 가 된다", () => {
    const restoreAt = src.indexOf("sessionStorage.getItem(WORKSPACE_STORAGE_KEY)");
    const hydratedAt = src.indexOf("setHydrated(true)", restoreAt);
    const block = src.slice(restoreAt, hydratedAt);
    expect(block).toContain("snapshotIdRef.current = saved.snapshotId;");
    expect(block).toContain("setSnapshotId(saved.snapshotId);");
  });

  it("R-3 🔴 저장 effect 가 스냅샷 ID 변화에도 다시 쓴다(첫 insert 응답 뒤 ID 가 남는다)", () => {
    /** 🔵 STALE-SAVE-LOCK(2026-12-20) — 저장된 내용 버전(savedRevision)도 같은 캐시에 남는다. */
    expect(src).toMatch(/detailOverride, snapshotId, productId, jobKey, savedRevision\]\);/);
  });

  it("R-4 🟢 「새 상품 분석」은 여전히 세션 저장소를 비운다(B 가 A 의 ID 를 물려받지 않는다)", () => {
    const at = src.indexOf("function resetWorkspace()");
    const block = src.slice(at, at + 800);
    expect(block).toContain("sessionStorage.removeItem(WORKSPACE_STORAGE_KEY)");
    expect(block).toContain("snapshotIdRef.current = null;");
  });
});
