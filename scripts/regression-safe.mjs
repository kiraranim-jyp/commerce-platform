#!/usr/bin/env node
/**
 * ════════════════════════════════════════════════════════════════════════════
 * S1 / D-TEST-01 — **비파괴 회귀 러너** (CPO 지시 2026-12-12 · 「최우선」)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 왜 필요한가 — 이 저장소의 「평가 전용 하니스」는 통과할 때 측정 산출물을
 *    **파일로 쓴다**(`writeFileSync` 가 테스트 179개에 있다). 그래서 전수 회귀 1회가
 *    보호 artifact **29건을 전부 다시 썼다**(S0 실측 · 2026-12-12).
 *    ⟹ 「테스트 PASS 를 확인하는 행위」 자체가 저장소 상태를 훼손할 수 있었다.
 *
 * 🟢 이 러너가 하는 일은 셋이다.
 *    ① 실행 **전** 가드 범위가 clean 한지 확인한다 — 더럽다면 **돌리지 않는다**
 *       (그래야 「러너가 복원한 것」과 「사람이 편집한 것」이 섞이지 않는다)
 *    ② vitest 를 그대로 실행한다(인자 전달 · 테스트를 한 글자도 바꾸지 않는다)
 *    ③ 실행 **후** 바뀐 산출물을 **목록으로 보고하고 HEAD 로 복원** 한다
 *
 * 🔴 **보호 목록의 owner 를 복제하지 않는다** — `docs/WU-152-RESTORE-HASHES.txt` 를 읽는다.
 *    그 파일이 WU-151/152 가 복원한 29건의 정본이다. 숫자를 여기 적지 않는다.
 *
 * 🔴 이 러너는 **테스트 결과를 바꾸지 않는다.** 종료코드는 vitest 의 것을 그대로 쓴다 —
 *    「복원했으니 PASS」로 만들지 않는다(그것이 CPO 가 금지한 「결과를 만들기 위해
 *    보호 artifact 를 수정하는 행위」의 거울상이다).
 *
 * 사용   node scripts/regression-safe.mjs [vitest 인자...]
 * 예     node scripts/regression-safe.mjs            # 전수
 *        node scripts/regression-safe.mjs src/app/api/price-history   # 일부
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const REPO = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const ADMIN = path.join(REPO, "apps", "admin");
const PROTECTED_LIST = path.join(REPO, "docs", "WU-152-RESTORE-HASHES.txt");

/**
 * 🔴 가드 범위 — **산출물이 사는 곳** 이다. 보호 29건은 이 범위의 **부분집합** 이어야 하고,
 *    `assertProtectedCovered` 가 그것을 매 실행마다 확인한다(목록이 늘어나도 조용히
 *    빠지지 않는다).
 */
const GUARDED = [
  "**/__tests__/preserved/**",
  "**/__tests__/fixtures/**",
  "**/__tests__/baselines/**",
  "docs/*.json",
];

const git = (args) => execFileSync("git", args, { cwd: REPO, encoding: "utf8" });

/** 가드 범위 안에서 작업트리가 바뀐 파일(추적 파일만). */
function dirtyGuarded() {
  const out = git(["status", "--porcelain", "--", ...GUARDED]);
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("??"))
    .map((l) => l.replace(/^\S+\s+/, ""));
}

/** 🔴 보호 29건이 가드 범위에 **실제로** 들어오는지 — 들어오지 않으면 즉시 중단한다. */
function assertProtectedCovered() {
  if (!existsSync(PROTECTED_LIST)) {
    console.error(`🔴 보호 목록이 없다: ${PROTECTED_LIST}`);
    process.exit(2);
  }
  const paths = readFileSync(PROTECTED_LIST, "utf8")
    .split("\n")
    .filter((l) => !l.startsWith("#") && l.includes("\t"))
    .map((l) => l.split("\t")[2]?.trim())
    .filter(Boolean);
  const covered = new Set(
    git(["ls-files", "--", ...GUARDED])
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const missing = paths.filter((p) => !covered.has(p));
  if (missing.length > 0) {
    console.error("🔴🔴 보호 파일이 가드 범위 밖이다 — 러너를 고치기 전에 회귀를 돌리지 않는다:");
    for (const m of missing) console.error(`   ${m}`);
    process.exit(2);
  }
  console.log(`🟢 보호 ${paths.length}건이 가드 범위 안에 있다.`);
}

assertProtectedCovered();

const before = dirtyGuarded();
if (before.length > 0) {
  console.error("🔴 시작 전에 산출물이 이미 더럽다 — 사람의 편집과 섞이지 않도록 중단한다:");
  for (const f of before) console.error(`   ${f}`);
  console.error("   → 의도한 변경이면 커밋하고 다시 돌린다.");
  process.exit(2);
}

const args = process.argv.slice(2);
console.log(`▶ vitest run ${args.join(" ")}`.trim());
const run = spawnSync("npx", ["vitest", "run", ...args], {
  cwd: ADMIN,
  stdio: "inherit",
  shell: process.platform === "win32",
});

const after = dirtyGuarded();
if (after.length > 0) {
  console.log(`\n🔴🔴 이번 실행이 산출물 ${after.length}건을 다시 썼다 — HEAD 로 복원한다:`);
  for (const f of after) console.log(`   ${f}`);
  git(["checkout", "--", ...after]);
  const still = dirtyGuarded();
  if (still.length > 0) {
    console.error("🔴🔴 복원 실패 — 수동 확인이 필요하다:");
    for (const f of still) console.error(`   ${f}`);
    process.exit(3);
  }
  console.log("🟢 복원 완료 — 산출물 변경 0.");
} else {
  console.log("\n🟢 이번 실행은 산출물을 쓰지 않았다.");
}

process.exit(run.status ?? 1);
