/**
 * 🔴🔴 STALE-SAVE-LOCK — 화면 쪽 계약 (CPO 승인 2026-12-20)
 *
 * 순수 도구는 직접 부르고, `page.tsx` 배선은 **주석을 벗긴 소스** 로 본다
 * (메모 source-scan-must-strip-comments). 서버 쪽 동작은
 * `api/snapshots/_lib/__tests__/stale-save-lock.test.ts` 가 실제 조건 적용으로 잠근다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isUnchangedSincePersisted, revisionFromWorkspace, snapshotPayloadSignature } from "../stale-save-lock";

function codeOnly(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}
/** 🟢 REGRESSION-BASELINE-CLEANUP-01 — 체크아웃 줄바꿈(CRLF/LF)과 무관하게 같은 문자열을 본다. 단언은 그대로다. */
const PAGE = codeOnly(readFileSync(join(__dirname, "../page.tsx"), "utf8").replace(/\r\n/g, "\n"));
const fn = (start: string, end: string) => {
  const a = PAGE.indexOf(start);
  expect(a, start).toBeGreaterThan(-1);
  const b = PAGE.indexOf(end, a + start.length);
  expect(b, end).toBeGreaterThan(a);
  return PAGE.slice(a, b);
};
const SAVE = () => fn("async function saveSnapshotToServer(", "const saveLatestRef = useRef");

describe("A. 순수 도구", () => {
  it("A-1 버전 읽기 — 숫자가 아니면 0(서버 규칙과 같다)", () => {
    expect(revisionFromWorkspace({ revision: 4 })).toBe(4);
    expect(revisionFromWorkspace({})).toBe(0);
    expect(revisionFromWorkspace(undefined)).toBe(0);
    expect(revisionFromWorkspace({ revision: 1.5 })).toBe(0);
  });

  it("A-2 서명은 내용만 본다 — revision 이 달라도 같은 내용이면 같다", () => {
    const a = snapshotPayloadSignature({ workspace: { url: "u", revision: 1 } });
    const b = snapshotPayloadSignature({ workspace: { url: "u", revision: 9 } });
    expect(a).toBe(b);
    expect(snapshotPayloadSignature({ workspace: { url: "v" } })).not.toBe(a);
  });

  it("A-3 무변경 판정 — 기록이 없으면(null) «바뀌었다» 로 본다", () => {
    expect(isUnchangedSincePersisted("x", "x")).toBe(true);
    expect(isUnchangedSincePersisted("x", "y")).toBe(false);
    expect(isUnchangedSincePersisted("x", null)).toBe(false);
  });
});

describe("B. 저장 요청은 «보고 고친» 버전을 같이 보낸다", () => {
  it("B-1 update 에 baseRevision 을 싣는다(insert 에는 싣지 않는다)", () => {
    expect(SAVE()).toMatch(/baseRevision:\s*isFirstInsert\s*\?\s*undefined\s*:\s*\(revisionRef\.current\s*\?\?\s*undefined\)/);
  });

  it("B-2 성공 응답의 버전과 보낸 내용의 서명을 새 기준으로 삼는다", () => {
    const save = SAVE();
    expect(save).toContain("setRevision(revisionFromWorkspace(data.snapshot.workspace))");
    expect(save).toContain("persistedSigRef.current = signature");
  });

  it("B-3 세션 복원 캐시에 버전을 같이 남긴다(새로고침 뒤 자기 저장과 충돌하지 않게)", () => {
    expect(PAGE).toMatch(/revision:\s*savedRevision\s*\?\?\s*undefined/);
    expect(PAGE).toMatch(/productId, jobKey, savedRevision\]\);/);
  });
});

describe("C. 복원 직후 무변경 자동 저장 금지", () => {
  it("C-1 DB 복원(?resume)과 세션 복원 둘 다 «기준 서명 기록» 을 켠다", () => {
    expect(PAGE.split("captureBaselineRef.current = true").length - 1).toBe(2);
    expect(PAGE).toContain("setRevision(revisionFromWorkspace(ws))");
    expect(PAGE).toMatch(/setRevision\(typeof saved\.revision === "number" \? saved\.revision : null\)/);
  });

  it("C-2 hydrated 직후 복원된 화면의 서명을 기록한다", () => {
    const eff = fn("if (!hydrated || !captureBaselineRef.current) return;", "}, [hydrated]);");
    expect(eff).toContain("persistedSigRef.current = snapshotPayloadSignature(payload)");
  });

  it("C-3 update 는 서명이 같으면 보내지 않는다(fetch «앞» 에서 끊는다)", () => {
    const save = SAVE();
    const skip = save.indexOf("isUnchangedSincePersisted(signature, persistedSigRef.current)");
    expect(skip).toBeGreaterThan(-1);
    expect(skip).toBeLessThan(save.indexOf('fetch("/api/snapshots"'));
    expect(save).toMatch(/!isFirstInsert && !options\?\.force && isUnchangedSincePersisted/);
  });
});

describe("D. 충돌 — 자동 저장을 멈추고 지금 화면을 백업한 뒤 셀러가 고른다", () => {
  it("D-1 409 면 이 탭에 백업하고 충돌 상태로 들어간다(덮어쓰지 않는다)", () => {
    const save = SAVE();
    const at = save.indexOf("res.status === 409 && data.conflict");
    expect(at).toBeGreaterThan(-1);
    const block = save.slice(at, save.indexOf("return;", at));
    expect(block).toContain("SAVE_CONFLICT_BACKUP_KEY");
    expect(block).toContain("setSaveConflict(nextConflict)");
  });

  it("D-2 충돌 중에는 자동 저장이 아무것도 보내지 않는다(셀러가 고른 저장만 통과)", () => {
    const save = SAVE();
    expect(save.slice(0, 400)).toMatch(/if \(saveConflictRef\.current && !options\?\.force\) return;/);
  });

  it("D-3 복구 두 갈래 — 최신 저장본 불러오기 / 지금 화면으로 저장", () => {
    const load = fn("function loadLatestAfterConflict()", "function overwriteAfterConflict()");
    expect(load).toContain("/pipeline?resume=");
    expect(load).not.toContain("SAVE_CONFLICT_BACKUP_KEY");
    const over = fn("function overwriteAfterConflict()", "\n  }\n");
    expect(over).toContain("setRevision(conflict.latestRevision)");
    expect(over).toContain("force: true");
    expect(PAGE).toContain('data-testid="save-conflict"');
  });
});

describe("E. 같은 탭의 저장은 한 번에 하나", () => {
  it("E-1 update 가 떠 있으면 큐에 넣고, 끝난 뒤 «최신 렌더의 함수» 로 다시 저장한다", () => {
    const save = SAVE();
    expect(save).toMatch(/if \(!isFirstInsert && updateInFlightRef\.current\) \{\s*pendingSaveRetryRef\.current = true;\s*return;/);
    expect(save).toContain("void saveLatestRef.current?.()");
    expect(PAGE).toContain("saveLatestRef.current = saveSnapshotToServer");
  });

  it("E-2 「새 상품 분석」은 버전·잠금·서명·충돌을 새로 시작한다", () => {
    const reset = fn("function resetWorkspace()", "setCategoryCachePriming(false);");
    for (const s of ["setRevision(null)", "updateInFlightRef.current = false", "persistedSigRef.current = null", "setSaveConflict(null)"]) {
      expect(reset, s).toContain(s);
    }
  });
});
