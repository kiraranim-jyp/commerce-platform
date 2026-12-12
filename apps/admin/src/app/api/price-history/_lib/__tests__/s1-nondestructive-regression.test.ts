/**
 * ════════════════════════════════════════════════════════════════════════════
 * S1 / D-TEST-01 — **비파괴 회귀 체계의 계약** (CPO 지시 6 · 「최우선」)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 지키려는 사실 하나 — **「테스트를 돌리는 행위」가 저장소를 바꾸면 안 된다.**
 *    S0 실측: 전수 `vitest run` 1회가 보호 artifact **29건을 전부 다시 썼다**.
 *
 * 🟢 그래서 러너 `scripts/regression-safe.mjs` 가 ①실행 전 clean 확인 ②실행
 *    ③바뀐 산출물 **목록 보고 + HEAD 복원** 을 한다. 이 파일은 그 세 성질을 잠근다.
 *
 * 🔴 **테스트를 고쳐 쓰지 않았다** — 179개 테스트의 `writeFileSync` 를 건드리지 않고
 *    「쓰더라도 되돌린다」로 막는다. 쓰기 자체를 없애는 것은 하니스 179개의 설계
 *    변경이고 S1 범위가 아니다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..");
const RUNNER = path.join(ROOT, "scripts", "regression-safe.mjs");
const PROTECTED = path.join(ROOT, "docs", "WU-152-RESTORE-HASHES.txt");

const runner = (): string => readFileSync(RUNNER, "utf8");
/** 🔴 주석을 벗기고 본다 — 주석에 든 낱말로 통과하는 가드를 만들지 않는다. */
const bare = (): string => runner().replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");

describe("S1 / D-TEST-01 — 비파괴 회귀 러너", () => {
  it("A-1 🔴 러너가 **복원** 한다 — `git checkout --` 가 사라지면 FAIL", () => {
    const b = bare();
    expect(b, "🔴🔴 복원 단계가 사라졌다 — 산출물이 그대로 남는다").toContain('"checkout"');
    expect(b, "🔴 복원 뒤 재확인이 사라졌다").toMatch(/dirtyGuarded\(\)[\s\S]{0,400}복원 실패/);
  });

  it("A-2 🔴 실행 **전** clean 을 요구한다 — 사람의 편집과 섞이지 않는다", () => {
    const b = bare();
    expect(b).toMatch(/const before = dirtyGuarded\(\)/);
    expect(b, "🔴 더러운 상태에서 그냥 돌리면 복원이 사람 편집을 지운다").toMatch(
      /before\.length > 0[\s\S]{0,400}process\.exit\(2\)/,
    );
  });

  it("A-3 🔴 보호 목록의 **owner 를 복제하지 않는다** — 숫자를 러너에 적지 않는다", () => {
    const b = bare();
    expect(b, "🔴 보호 목록 파일을 읽지 않는다 — 숫자가 두 곳에 생긴다").toContain("WU-152-RESTORE-HASHES.txt");
    expect(b, "🔴 보호 건수를 러너에 하드코딩했다").not.toMatch(/\b29\b/);
  });

  it("A-4 🔴 테스트 결과를 **만들지 않는다** — 종료코드는 vitest 의 것이다", () => {
    const b = bare();
    expect(b).toMatch(/process\.exit\(run\.status \?\? 1\)/);
    expect(b, "🔴 복원했다는 이유로 0 을 돌려주면 안 된다").not.toMatch(/process\.exit\(0\);\s*$/);
  });

  it("B-1 🟢 보호 목록 **전건** 이 가드 글롭 범위에 들어온다", () => {
    const paths = readFileSync(PROTECTED, "utf8")
      .split("\n")
      .filter((l) => !l.startsWith("#") && l.includes("\t"))
      .map((l) => l.split("\t")[2]?.trim())
      .filter((v): v is string => Boolean(v));
    expect(paths.length).toBeGreaterThan(0);

    /**
     * 🔴 글롭 엔진을 다시 구현하지 않는다 — 러너가 선언한 **접두/모양** 만 본다.
     *    (실제 매칭 확인은 러너 자신이 `git ls-files` 로 매 실행마다 한다 ·
     *     `assertProtectedCovered`)
     */
    const shapes = [
      (p: string) => p.includes("/__tests__/preserved/"),
      (p: string) => p.includes("/__tests__/fixtures/"),
      (p: string) => p.includes("/__tests__/baselines/"),
      (p: string) => /^docs\/[^/]+\.json$/.test(p),
    ];
    const uncovered = paths.filter((p) => !shapes.some((f) => f(p)));
    expect(uncovered, "🔴🔴 가드 글롭이 보호 파일을 덮지 못한다").toEqual([]);

    /**
     * 🔴 글롭 문자열은 **원본 소스** 에서 본다 — `bare()` 는 주석을 벗기는데
     *    글롭 문자열 안에 버별하게 별표·슬래시가 붙어 있어서 그 문자열이 주석처럼
     *    읽힌다(이 파일을 쓰면서 실제로 한 번 걸렸다). 그래서 **GUARDED 배열
     *    부분만** 잘라내 거기에 있는지를 본다 — 주석에 적어낼 수 없다.
     */
    const src = runner();
    const block = src.slice(src.indexOf("const GUARDED = ["), src.indexOf("];", src.indexOf("const GUARDED = [")));
    expect(block.length).toBeGreaterThan(20);
    for (const g of ["__tests__/preserved/**", "__tests__/fixtures/**", "__tests__/baselines/**", "docs/*.json"]) {
      expect(block, `🔴 가드 글롭에서 빠졌다: ${g}`).toContain(g);
    }
    expect(bare(), "🔴 실행마다 커버리지를 확인하는 게이트가 사라졌다").toContain("assertProtectedCovered");
  });
});
