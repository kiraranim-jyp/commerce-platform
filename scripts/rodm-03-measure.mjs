/**
 * ════════════════════════════════════════════════════════════════════════════
 * RODM — 운영 측정 (CPO 승인: RODM-03 읽기 전용 세션 방식 · 2026-12-11)
 * ════════════════════════════════════════════════════════════════════════════
 * 실행   cd <주 체크아웃>/packages/database
 *        PG_DIR=<pg 설치 경로> OUT_DIR=<scratchpad> \
 *          node --env-file=.env <이 파일의 절대경로>
 *
 * 🔴 CPO 추가 조건 6항을 코드로 강제한다:
 *   ① 연결 직후 `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`
 *   ② 측정 트랜잭션마다 `SHOW transaction_read_only` 확인 · `on` 아니면 **중단**
 *   ③ 승인된 14개 질의 «이름 허용목록» 만 실행
 *   ④ `SET … READ WRITE` · COMMIT · 임의 SQL **차단**(COMMIT 을 아예 보내지 않는다)
 *   ⑤ 종료 시 연결 닫고 자격증명·연결문자열을 로그·산출물에 **남기지 않는다**
 *   ⑥ 주 작업 디렉터리의 소스·env 파일을 **수정하지 않는다**(쓰기는 OUT_DIR 뿐)
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve, join, isAbsolute } from "node:path";
import { readFileSync } from "node:fs";

const PG_DIR = process.env.PG_DIR;
const OUT_DIR = process.env.OUT_DIR;
const SQL_PATH = process.env.SQL_PATH;
if (!PG_DIR || !OUT_DIR || !SQL_PATH) {
  console.log("🔴 PG_DIR · OUT_DIR · SQL_PATH 가 모두 필요하다");
  process.exit(2);
}
if (!isAbsolute(OUT_DIR)) { console.log("🔴 OUT_DIR 는 절대경로여야 한다"); process.exit(2); }

const pg = (await import(pathToFileURL(resolve(PG_DIR, "node_modules/pg/lib/index.js")).href)).default;

/** ⑤ 자격증명이 메시지에 섞여도 지운다. */
const scrub = (s) => String(s).replace(/postgres(?:ql)?:\/\/[^\s"'`]*/gi, "<연결문자열 가림>");

/** ③ 승인된 질의 이름 — 이 목록 밖은 실행하지 않는다. */
const APPROVED = ["Q0", "Q0b", "Q1", "Q2", "Q3", "Q3b", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10", "Q11"];

function loadApprovedStatements(p) {
  const raw = readFileSync(p, "utf8");
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
  const names = [...raw.matchAll(/^--\s+(Q[0-9]+b?)\s+(?:측정 질문|🔴)/gm)].map((m) => m[1]);
  const sts = stripped.split(";").map((s) => s.trim()).filter(Boolean);
  if (sts.length !== names.length) throw new Error(`질의 수(${sts.length}) ≠ 이름 수(${names.length})`);
  const unknown = names.filter((n) => !APPROVED.includes(n));
  if (unknown.length) throw new Error(`🔴 승인목록 밖 질의: ${unknown.join(",")}`);
  const missing = APPROVED.filter((n) => !names.includes(n));
  if (missing.length) throw new Error(`🔴 승인된 질의가 빠졌다: ${missing.join(",")}`);
  for (const s of sts) {
    if (!/^(select|with)\b/i.test(s)) throw new Error(`🔴 SELECT/WITH 아님: ${s.slice(0, 50)}`);
    for (const kw of ["insert", "update", "delete", "truncate", "grant", "revoke", "merge", "copy", "commit", "begin"]) {
      if (new RegExp(`\\b${kw}\\b`, "i").test(s)) throw new Error(`🔴 금지 어휘(${kw})`);
    }
    for (const kw of ["create", "alter", "drop", "set"]) {
      if (new RegExp(`\\b${kw}\\s+\\w`, "i").test(s)) throw new Error(`🔴 금지 구문(${kw})`);
    }
  }
  return names.map((n, i) => [n, sts[i]]);
}

const TABLES = ["product_snapshots", "domestic_product_links", "price_observations", "domestic_price_sources"];
const out = { probe: {}, gate: {}, queries: {}, notes: [] };
const log = (s) => console.log(scrub(s));

/** ① 세션 모드 연결이 필요하다 — 풀러(6543)는 세션 설정을 버린다. */
const direct = process.env.DIRECT_URL;
const pooled = process.env.DATABASE_URL;
const url = direct ?? pooled;
if (!url) { log("🔴 DIRECT_URL·DATABASE_URL 둘 다 없다"); process.exit(2); }
out.notes.push(direct ? "DIRECT_URL(세션 모드) 사용" : "🔴 DIRECT_URL 없음 — DATABASE_URL 사용(풀러일 수 있다)");
log(`[conn] ${out.notes[0]}`);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, statement_timeout: 180000 });
let exitCode = 0;
try {
  await client.connect();

  /* ① 연결 직후 세션 고정 */
  await client.query("set session characteristics as transaction read only");
  /* ② 세션 수준 확인 */
  const ro0 = (await client.query("show transaction_read_only")).rows[0].transaction_read_only;
  log(`[ro] 세션 transaction_read_only = ${ro0}`);
  out.gate.sessionReadOnly = ro0;
  if (ro0 !== "on") {
    log("🔴🔴 **중단** — 세션이 읽기 전용이 아니다(풀러 가능성). 측정하지 않는다.");
    process.exit(3);
  }

  /** 읽기 전용 트랜잭션 안에서만 질의한다 — ② 를 매 트랜잭션에서 재확인한다. */
  const roQuery = async (sql, params) => {
    await client.query("begin read only");
    try {
      const ro = (await client.query("show transaction_read_only")).rows[0].transaction_read_only;
      if (ro !== "on") throw new Error(`🔴 트랜잭션이 읽기 전용이 아니다(${ro}) — 중단`);
      const r = await client.query(sql, params);
      return r;
    } finally {
      /* ④ COMMIT 을 «보내지 않는다** — 항상 ROLLBACK 이다. */
      await client.query("rollback");
    }
  };

  /* ───── 지시 §1 PROBE — 카탈로그 읽기만 ───── */
  log("\n=== PROBE (지시 §1) ===");
  const v = (await roQuery("select current_user, session_user, current_setting('server_version_num') AS ver, version() AS full")).rows[0];
  out.probe.role = { current_user: v.current_user, session_user: v.session_user };
  out.probe.version = { num: Number(v.ver), text: String(v.full).split(" on ")[0] };
  log(`[probe] current_user=${v.current_user} · session_user=${v.session_user}`);
  log(`[probe] server_version_num=${v.ver} · ${out.probe.version.text}`);
  const pg16 = Number(v.ver) >= 160000;
  log(`[probe] pg_input_is_valid(Q0b) → ${pg16 ? "🟢 사용 가능" : "🔴 PG15 이하 — Q0b 건너뛴다"}`);

  const rls = await roQuery(
    `select c.relname AS tbl, c.relrowsecurity AS rls_on,
            (select count(*)::int from pg_policies p where p.schemaname='public' and p.tablename=c.relname) AS policies,
            has_table_privilege(current_user, 'public.'||quote_ident(c.relname), 'SELECT') AS can_select
       from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname = any($1) order by 1`, [TABLES]);
  out.probe.tables = rls.rows;
  log("[probe] 표 · RLS · 정책 수 · SELECT 가능");
  for (const r of rls.rows) log(`   ${r.tbl.padEnd(24)} rls=${r.rls_on} policies=${r.policies} select=${r.can_select}`);
  const blocked = rls.rows.filter((r) => r.can_select !== true);
  if (rls.rows.length !== TABLES.length || blocked.length) {
    log(`🔴🔴 **중단** — 접근 불가 표가 있다(${blocked.map((b) => b.tbl).join(",") || "표 누락"})`);
    process.exit(4);
  }
  const byp = (await roQuery(`select rolsuper, rolbypassrls from pg_roles where rolname=current_user`)).rows[0];
  out.probe.roleAttrs = byp;
  log(`[probe] 🔴 접속 역할 속성 — superuser=${byp.rolsuper} · bypassrls=${byp.rolbypassrls} (읽기 전용 «신원» 이 아니다)`);

  /* ───── 측정 SQL 14 ───── */
  const statements = loadApprovedStatements(SQL_PATH);
  log(`\n=== 측정 SQL — 승인목록 ${statements.length}개 확인 통과 ===`);

  const i0 = statements.findIndex(([n]) => n === "Q0");
  const q0 = (await roQuery(statements[i0][1])).rows[0];
  out.queries.Q0 = [q0];
  log(`\n[Q0] ${JSON.stringify(q0)}`);
  const bad = Number(q0.at_other ?? 0) + Number(q0.at_not_string ?? 0);
  out.gate.q0 = { at_other: q0.at_other, at_not_string: q0.at_not_string, bad };
  log(`[gate] 시각 형식을 모르는 행 = ${bad}`);
  if (bad > 0) {
    log("🔴🔴 **중단** — 기간 질의를 돌리지 않는다. 그 행들은 「P1 밖」이 아니라 «시각 불명» 이다.");
    writeFileSync(join(OUT_DIR, "rodm-measurement.json"), JSON.stringify(out, null, 2));
    process.exit(5);
  }

  for (const [n, sql] of statements) {
    if (n === "Q0") continue;
    if (n === "Q0b" && !pg16) { log(`\n[${n}] 🔴 PG15 이하 — 건너뛴다(측정불가)`); out.queries[n] = "SKIPPED_PG15"; continue; }
    try {
      const r = await roQuery(sql);
      out.queries[n] = r.rows;
      log(`\n[${n}] 행 ${r.rows.length}`);
      for (const row of r.rows.slice(0, 30)) log(`   ${JSON.stringify(row)}`);
      if (r.rows.length > 30) log(`   … (+${r.rows.length - 30})`);
    } catch (e) {
      out.queries[n] = { error: scrub(e.message).split("\n")[0] };
      log(`\n[${n}] 🔴 FAIL — ${scrub(e.message).split("\n")[0]}`);
    }
  }
  writeFileSync(join(OUT_DIR, "rodm-measurement.json"), JSON.stringify(out, null, 2));
  log(`\n[out] ${join(OUT_DIR, "rodm-measurement.json")} (집계 숫자만)`);
} catch (e) {
  log(`🔴 중단 — ${scrub(e.message)}`);
  exitCode = 1;
} finally {
  /* ⑤ 연결 종료 */
  try { await client.end(); log("[conn] 🟢 연결 종료"); } catch {}
}
process.exit(exitCode);
