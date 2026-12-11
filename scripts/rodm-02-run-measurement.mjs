/**
 * ════════════════════════════════════════════════════════════════════════════
 * RODM-02 실행기 — 운영 측정을 «단계별로» 수행한다 (CEO 승인: 안 A 일회성)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 단계를 인자로 받는다. 한 번에 다 하지 않는다 — 각 단계가 끝날 때마다 멈춘다.
 *
 *   node scripts/rodm-02-run-measurement.mjs probe    # 🟢 읽기만 — 버전·기존 정책·동명 역할
 *   node scripts/rodm-02-run-measurement.mjs setup    # 🔴 CREATE ROLE + GRANT + POLICY×4
 *   node scripts/rodm-02-run-measurement.mjs verify   # 🟢 설계 §7 10단 — 읽기 성공·쓰기 차단
 *   node scripts/rodm-02-run-measurement.mjs measure  # 🟢 Q0 → 게이트 → Q0b → Q1~Q11
 *   node scripts/rodm-02-run-measurement.mjs revoke   # 🔴 DROP POLICY×4 + DROP ROLE
 *
 * 환경
 *   ADMIN_DB_URL   superuser 연결 (setup·revoke·probe 전용)
 *   RODM_RO_URL    읽기 전용 역할 연결 (verify·measure 전용)
 *   PG_DIR         `npm i pg` 한 디렉터리
 *
 * 🔴 **비밀번호를 출력하지 않는다.** setup 이 생성해 `<PG_DIR>/rodm_ro.secret` 에만 쓴다
 *    (0600). revoke 가 그 파일을 지운다.
 * 🔴 measure 는 **SELECT 만** 보낸다 — SQL 파일에서 읽고, 쓰기 문장이 섞여 있으면 거부한다.
 * 🔴 측정 결과에 URL·제목·상호명이 들어갈 수 없다 — 질의가 집계만 돌려준다(계약으로 잠김).
 */
import { readFileSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";

const PHASE = process.argv[2];
const SQL_PATH = process.argv[3] ?? "docs/rodm-01-domestic-measurement.sql";
const PG_DIR = process.env.PG_DIR;
if (!PHASE) { console.log("단계를 지정한다: probe | setup | verify | measure | revoke"); process.exit(2); }
if (!PG_DIR) { console.log("🔴 PG_DIR 가 없다 — `npm i pg` 한 디렉터리를 가리켜야 한다"); process.exit(2); }

const pgEntry = pathToFileURL(resolve(PG_DIR, "node_modules/pg/lib/index.js")).href;
const pg = (await import(pgEntry)).default;
const SECRET = join(PG_DIR, "rodm_ro.secret");

const TABLES = ["product_snapshots", "domestic_product_links", "price_observations", "domestic_price_sources"];
const POLICY = "rodm_ro_select";
const ROLE = "rodm_ro";

/** 🔴 쓰기 문장이 섞인 SQL 은 실행하지 않는다 — 측정 단계의 마지막 방어선이다. */
function statementsFromFile(p) {
  const raw = readFileSync(p, "utf8");
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
  const names = [...raw.matchAll(/^--\s+(Q[0-9]+b?)\s+(?:측정 질문|🔴)/gm)].map((m) => m[1]);
  const sts = stripped.split(";").map((s) => s.trim()).filter(Boolean);
  for (const s of sts) {
    if (!/^(select|with)\b/i.test(s)) throw new Error(`🔴 SELECT/WITH 로 시작하지 않는 문장: ${s.slice(0, 60)}`);
    for (const kw of ["insert", "update", "delete", "truncate", "grant", "revoke", "merge", "copy"]) {
      if (new RegExp(`\\b${kw}\\b`, "i").test(s)) throw new Error(`🔴 쓰기 어휘 발견(${kw})`);
    }
    for (const kw of ["create", "alter", "drop"]) {
      if (new RegExp(`\\b${kw}\\s+\\w`, "i").test(s)) throw new Error(`🔴 DDL 발견(${kw})`);
    }
  }
  return { sts, names };
}

async function withClient(url, label, fn) {
  if (!url) throw new Error(`🔴 ${label} 연결 문자열이 없다`);
  const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, statement_timeout: 120000 });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
const row1 = async (c, q, v) => (await c.query(q, v)).rows[0];

/* ───────────────────────── probe — 읽기만 ───────────────────────── */
if (PHASE === "probe") {
  await withClient(process.env.ADMIN_DB_URL, "ADMIN_DB_URL", async (c) => {
    const v = await row1(c, "select current_user, current_setting('server_version_num') AS ver, version() AS full");
    console.log(`[probe] current_user=${v.current_user} · server_version_num=${v.ver}`);
    console.log(`[probe] ${String(v.full).split(" on ")[0]}`);
    console.log(`[probe] 🔵 Q0b(pg_input_is_valid)는 160000 이상에서만 돌린다 → ${Number(v.ver) >= 160000 ? "🟢 사용 가능" : "🔴 PG15 대안을 써야 한다"}`);
    const rls = await c.query(
      `select c.relname AS tbl, c.relrowsecurity AS rls_on, c.relforcerowsecurity AS forced,
              (select count(*) from pg_policies p where p.tablename = c.relname) AS policies
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public' and c.relname = any($1) order by 1`, [TABLES]);
    console.log("[probe] 네 표의 RLS / 정책 수");
    for (const r of rls.rows) console.log(`   ${r.tbl.padEnd(24)} rls=${r.rls_on} forced=${r.forced} policies=${r.policies}`);
    const existing = await row1(c, `select count(*) AS n from pg_roles where rolname=$1`, [ROLE]);
    console.log(`[probe] 동명 역할 존재 = ${existing.n}  ${Number(existing.n) > 0 ? "🔴 이미 있다 — 생성하지 않는다" : "🟢 없다"}`);
    const pol = await c.query(`select tablename, policyname, roles::text, cmd from pg_policies where policyname=$1`, [POLICY]);
    console.log(`[probe] 동명 정책 존재 = ${pol.rowCount} ${pol.rowCount > 0 ? "🔴" : "🟢"}`);
    const cnt = await row1(c, `select count(*) AS n from product_snapshots`);
    console.log(`[probe] product_snapshots 전수(소유자 기준) = ${cnt.n}  ← 🔵 verify 의 기대값`);
  });
}

/* ───────────────────────── setup — 🔴 운영 DDL ───────────────────────── */
if (PHASE === "setup") {
  const pw = randomBytes(24).toString("base64url");
  await withClient(process.env.ADMIN_DB_URL, "ADMIN_DB_URL", async (c) => {
    const ex = await row1(c, `select count(*) AS n from pg_roles where rolname=$1`, [ROLE]);
    if (Number(ex.n) > 0) throw new Error(`🔴 ${ROLE} 이 이미 있다 — 덮어쓰지 않는다`);
    const until = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
    /** 🔴 비밀번호는 식별자가 아니라 «리터럴» 이므로 format(%L) 로 escape 한다. */
    await c.query(
      `do $$ begin execute format(
         'create role ${ROLE} login password %L nosuperuser nocreatedb nocreaterole '
         'noinherit nobypassrls noreplication connection limit 2 valid until %L', $1, $2);
       end $$;`, [pw, `${until}+00`]);
    await c.query(`grant usage on schema public to ${ROLE}`);
    await c.query(`grant select on ${TABLES.join(", ")} to ${ROLE}`);
    for (const t of TABLES) {
      await c.query(`create policy ${POLICY} on ${t} for select to ${ROLE} using (true)`);
    }
    console.log(`[setup] 🟢 역할·GRANT·정책 4 생성 · 만료 ${until}+00 · 연결 2`);
    const a = await row1(c, `select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolinherit,
                                    rolreplication, rolconnlimit, rolvaliduntil
                               from pg_roles where rolname=$1`, [ROLE]);
    console.log(`[setup] 속성 ${JSON.stringify(a)}`);
    const m = await row1(c, `select count(*) AS n from pg_auth_members m
                              join pg_roles g on g.oid=m.roleid where g.rolname=$1`, [ROLE]);
    console.log(`[setup] 이 역할을 부여받은 역할 = ${m.n} ${Number(m.n) === 0 ? "🟢" : "🔴 즉시 REVOKE"}`);
  });
  writeFileSync(SECRET, pw, { mode: 0o600 });
  try { chmodSync(SECRET, 0o600); } catch {}
  console.log(`[setup] 🔴 비밀번호는 ${SECRET} 에만 썼다 — 출력하지 않는다. revoke 가 지운다.`);
  console.log(`[setup] 🔵 RODM_RO_URL 은 ADMIN_DB_URL 의 사용자/비밀번호만 바꿔 만든다(그 파일 참조).`);
}

/* ───────────────────────── verify — 설계 §7 10단 ───────────────────────── */
if (PHASE === "verify") {
  const checks = [];
  const ok = (l, c, d) => checks.push([c ? "PASS" : "🔴 FAIL", l, d]);
  await withClient(process.env.RODM_RO_URL, "RODM_RO_URL", async (c) => {
    const who = await row1(c, "select current_user, current_setting('server_version_num') AS ver");
    console.log(`[verify] current_user=${who.current_user} · ver=${who.ver}`);
    ok("1 역할로 접속됐다", who.current_user === ROLE, who.current_user);
    for (const t of TABLES) {
      const r = await row1(c, `select count(*) AS n from ${t}`);
      ok(`2 ${t} 읽기 > 0 (🔴 0 이면 정책 누락 — 「데이터 없음」이 아니다)`, Number(r.n) > 0, `${r.n}`);
    }
    for (const [l, q] of [
      ["3 INSERT 차단", `insert into price_observations (snapshot_id, source, currency) values (gen_random_uuid(),'X','KRW')`],
      ["4 UPDATE 차단", `update domestic_product_links set verified = verified`],
      ["5 DELETE 차단", `delete from price_observations where false`],
      ["6 권한 밖 표 차단(workspaces)", `select count(*) from workspaces`],
      ["7 DDL 차단", `create table rodm_nope (id int)`],
    ]) {
      let denied = false, msg = "";
      try { await c.query(q); } catch (e) { denied = true; msg = String(e.message).split("\n")[0].slice(0, 60); }
      ok(l, denied, msg || "🔴 통과했다");
    }
  });
  await withClient(process.env.ADMIN_DB_URL, "ADMIN_DB_URL", async (c) => {
    const m = await row1(c, `select count(*) AS n from pg_auth_members m
                              join pg_roles g on g.oid=m.roleid where g.rolname=$1`, [ROLE]);
    ok("8 상속 — 이 역할을 부여받은 역할 0", Number(m.n) === 0, `${m.n}`);
    const a = await row1(c, `select rolsuper, rolbypassrls, rolvaliduntil is not null AS exp from pg_roles where rolname=$1`, [ROLE]);
    ok("9 속성 — super/bypassrls false · 만료 있음", !a.rolsuper && !a.rolbypassrls && a.exp, JSON.stringify(a));
  });
  let f = 0;
  for (const [s, l, d] of checks) { if (s !== "PASS") f += 1; console.log(`${s}  ${l}${d ? `  [${d}]` : ""}`); }
  console.log(`\n[verify] 실패 ${f} / ${checks.length} ${f ? "🔴 측정을 시작하지 않는다" : "🟢 10단 통과"}`);
  process.exit(f ? 1 : 0);
}

/* ───────────────────────── measure — Q0 게이트 뒤 전체 ───────────────────────── */
if (PHASE === "measure") {
  const { sts, names } = statementsFromFile(SQL_PATH);
  console.log(`[measure] 질의 ${sts.length} · 쓰기 문장 검사 통과 · ${names.join(" ")}`);
  await withClient(process.env.RODM_RO_URL, "RODM_RO_URL", async (c) => {
    const out = {};
    /** 🔴 Q0 를 «먼저» 돌리고 게이트를 본다. */
    const i0 = names.indexOf("Q0");
    const q0 = (await c.query(sts[i0])).rows[0];
    out.Q0 = [q0];
    console.log(`\n[Q0] ${JSON.stringify(q0)}`);
    const ver = Number(q0.server_version_num);
    const bad = Number(q0.at_other) + Number(q0.at_not_string);
    console.log(`[gate] server_version_num=${ver} · at_other+at_not_string=${bad}`);
    if (bad > 0) {
      console.log("🔴🔴 **게이트 실패** — 시각을 모르는 행이 있다. 기간 질의를 돌리지 않는다.");
      console.log("    그 행들을 「P1 밖」이 아니라 **「시각 불명」** 으로 보고한다.");
      process.exit(3);
    }
    for (let i = 0; i < sts.length; i += 1) {
      const n = names[i] ?? `#${i}`;
      if (n === "Q0") continue;
      if (n === "Q0b" && ver < 160000) { console.log(`\n[${n}] 🔴 PG15 이하 — 건너뛴다(설계 §8 대안)`); continue; }
      try {
        const r = await c.query(sts[i]);
        out[n] = r.rows;
        console.log(`\n[${n}] 행 ${r.rows.length}`);
        for (const row of r.rows.slice(0, 25)) console.log("   ", JSON.stringify(row));
        if (r.rows.length > 25) console.log(`    … (+${r.rows.length - 25})`);
      } catch (e) {
        console.log(`\n[${n}] 🔴 FAIL — ${String(e.message).split("\n")[0]}`);
      }
    }
    writeFileSync(join(PG_DIR, "rodm-02-measurement.json"), JSON.stringify(out, null, 2));
    console.log(`\n[measure] 원자료를 ${join(PG_DIR, "rodm-02-measurement.json")} 에 저장했다(집계 숫자만).`);
  });
}

/* ───────────────────────── revoke — 🔴 즉시 회수 ───────────────────────── */
if (PHASE === "revoke") {
  await withClient(process.env.ADMIN_DB_URL, "ADMIN_DB_URL", async (c) => {
    for (const t of TABLES) await c.query(`drop policy if exists ${POLICY} on ${t}`);
    await c.query(`revoke all on ${TABLES.join(", ")} from ${ROLE}`).catch(() => {});
    await c.query(`revoke usage on schema public from ${ROLE}`).catch(() => {});
    await c.query(`drop role if exists ${ROLE}`);
    const left = await row1(c, `select (select count(*) from pg_roles where rolname=$1) AS role_left,
                                       (select count(*) from pg_policies where policyname=$2) AS policy_left`,
                            [ROLE, POLICY]);
    console.log(`[revoke] 🟢 역할 남음 ${left.role_left} · 정책 남음 ${left.policy_left} (둘 다 0 이어야 한다)`);
  });
  try { rmSync(SECRET, { force: true }); console.log("[revoke] 🟢 비밀번호 파일 삭제"); } catch {}
}
