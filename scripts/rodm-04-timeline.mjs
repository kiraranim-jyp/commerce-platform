/**
 * RODM-04 — Q12·Q13 전용 실행기 (CPO 승인 2질의 · 2026-12-11)
 *
 * 실행  cd <주 체크아웃>/packages/database
 *       PG_DIR=… OUT_DIR=… node --env-file=.env <이 파일의 절대경로>
 *
 * 🔴 CPO 조건을 코드로 강제한다 (RODM-03 실행기와 같은 장치, 범위만 좁혔다):
 *   ① 연결 직후 `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`
 *   ② 트랜잭션마다 `SHOW transaction_read_only` 재확인 · `on` 아니면 중단
 *   ③ **Q12·Q13 만** 실행 — 이름 허용목록 · PROBE 없음 · 다른 SQL 없음
 *   ④ COMMIT 을 보내지 않는다(항상 ROLLBACK) · `SET`·DDL·쓰기 어휘 거부
 *   ⑤ 연결 종료 · 자격증명을 로그·산출물에 남기지 않는다
 *   ⑥ 주 작업 디렉터리에 쓰지 않는다 — 산출물은 OUT_DIR(scratchpad) 뿐
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve, join, isAbsolute } from "node:path";

const { PG_DIR, OUT_DIR } = process.env;
const SQL_PATH = process.env.SQL_PATH ?? "C:/wta3/docs/rodm-04-timeline.sql";
if (!PG_DIR || !OUT_DIR || !isAbsolute(OUT_DIR)) {
  console.log("🔴 PG_DIR 와 절대경로 OUT_DIR 가 필요하다");
  process.exit(2);
}
const pg = (await import(pathToFileURL(resolve(PG_DIR, "node_modules/pg/lib/index.js")).href)).default;
const scrub = (s) => String(s).replace(/postgres(?:ql)?:\/\/[^\s"'`]*/gi, "<연결문자열 가림>");
const log = (s) => console.log(scrub(s));

/** ③ 이 실행이 허용하는 질의는 둘뿐이다. */
const APPROVED = ["Q12", "Q13"];

function load() {
  const raw = readFileSync(SQL_PATH, "utf8");
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
  const names = [...raw.matchAll(/^--\s+(Q[0-9]+b?)\s+측정 질문/gm)].map((m) => m[1]);
  const sts = stripped.split(";").map((s) => s.trim()).filter(Boolean);
  if (sts.length !== names.length) throw new Error(`질의 ${sts.length} ≠ 이름 ${names.length}`);
  if (names.join(",") !== APPROVED.join(",")) throw new Error(`🔴 허용목록 불일치: ${names.join(",")}`);
  for (const s of sts) {
    if (!/^(select|with)\b/i.test(s)) throw new Error(`🔴 SELECT/WITH 아님: ${s.slice(0, 48)}`);
    for (const kw of ["insert", "update", "delete", "truncate", "grant", "revoke", "merge", "copy", "commit", "begin"]) {
      if (new RegExp(`\b${kw}\b`, "i").test(s)) throw new Error(`🔴 금지 어휘(${kw})`);
    }
    for (const kw of ["create", "alter", "drop", "set"]) {
      if (new RegExp(`\b${kw}\s+\w`, "i").test(s)) throw new Error(`🔴 금지 구문(${kw})`);
    }
  }
  return names.map((n, i) => [n, sts[i]]);
}

const direct = process.env.DIRECT_URL;
const url = direct ?? process.env.DATABASE_URL;
if (!url) { log("🔴 연결 문자열이 없다"); process.exit(2); }
log(`[conn] ${direct ? "DIRECT_URL(세션 모드)" : "🔴 DATABASE_URL(풀러 가능)"}`);

const out = { queries: {}, gate: {} };
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, statement_timeout: 180000 });
let code = 0;
try {
  await client.connect();
  await client.query("set session characteristics as transaction read only");
  const ro0 = (await client.query("show transaction_read_only")).rows[0].transaction_read_only;
  out.gate.sessionReadOnly = ro0;
  log(`[ro] 세션 transaction_read_only = ${ro0}`);
  if (ro0 !== "on") { log("🔴🔴 중단 — 세션이 읽기 전용이 아니다"); process.exit(3); }

  const roQuery = async (sql) => {
    await client.query("begin read only");
    try {
      const ro = (await client.query("show transaction_read_only")).rows[0].transaction_read_only;
      if (ro !== "on") throw new Error(`🔴 트랜잭션이 읽기 전용이 아니다(${ro})`);
      return await client.query(sql);
    } finally {
      await client.query("rollback"); /* ④ COMMIT 을 보내지 않는다 */
    }
  };

  for (const [n, sql] of load()) {
    try {
      const r = await roQuery(sql);
      out.queries[n] = r.rows;
      log(`\n[${n}] 행 ${r.rows.length}`);
      for (const row of r.rows) log(`   ${JSON.stringify(row)}`);
    } catch (e) {
      out.queries[n] = { error: scrub(e.message).split("\n")[0] };
      log(`\n[${n}] 🔴 FAIL — ${scrub(e.message).split("\n")[0]}`);
    }
  }
  writeFileSync(join(OUT_DIR, "rodm-04-timeline.json"), JSON.stringify(out, null, 2));
  log(`\n[out] ${join(OUT_DIR, "rodm-04-timeline.json")} (집계 숫자만)`);
} catch (e) {
  log(`🔴 중단 — ${scrub(e.message)}`);
  code = 1;
} finally {
  try { await client.end(); log("[conn] 🟢 연결 종료"); } catch {}
}
process.exit(code);
