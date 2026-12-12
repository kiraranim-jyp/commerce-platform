/**
 * RODM-03 — **새 역할·GRANT·정책 없이** 엔진이 쓰기를 거부하는지 검증한다.
 * 🔴 superuser 로 접속한 상태에서 검증한다 — 그것이 운영의 실제 조건이다.
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const { PGlite } = await import(pathToFileURL(resolve(process.env.PGLITE_DIR, "node_modules/@electric-sql/pglite/dist/index.js")).href);
const db = new PGlite();
const R = [];
const ok = (l, c, d = "") => R.push([c ? "PASS" : "🔴 FAIL", l, d]);

await db.exec(`create table t (id int); insert into t values (1),(2);`);
const su = (await db.query(`select current_user, usesuper from pg_user where usename=current_user`)).rows[0];
console.log(`접속 역할 = ${su.current_user} · superuser = ${su.usesuper}`);
ok("0 superuser 로 접속했다(운영 조건 재현)", su.usesuper === true, String(su.usesuper));

/* ── 축 ① 세션 전체를 읽기 전용으로 — 연결 직후 한 문장 ── */
await db.exec(`set session characteristics as transaction read only`);
const sel = (await db.query(`select count(*)::int AS n from t`)).rows[0];
ok("1 SELECT 는 된다", sel.n === 2, `n=${sel.n}`);
for (const [l, sql] of [
  ["2 INSERT 거부", `insert into t values (3)`],
  ["3 UPDATE 거부", `update t set id = id`],
  ["4 DELETE 거부", `delete from t`],
  ["5 CREATE TABLE 거부", `create table t2 (id int)`],
  ["6 DROP 거부", `drop table t`],
  ["7 CREATE ROLE 거부", `create role zz login`],
  ["8 CREATE POLICY 거부", `create policy p on t for select using (true)`],
  ["9 GRANT 거부", `grant select on t to public`],
  ["10 TRUNCATE 거부", `truncate t`],
]) {
  let denied = false, msg = "";
  try { await db.exec(sql); } catch (e) { denied = true; msg = String(e.message).split("\n")[0].slice(0, 58); }
  ok(l, denied, msg || "🔴 통과했다");
}
/* ── 축 ② 되돌릴 수 있는가 — 실수로 풀리면 보장이 사라진다 ── */
let lifted = false;
try { await db.exec(`set session characteristics as transaction read write`); await db.exec(`insert into t values (9)`); lifted = true; } catch {}
ok("11 🔴 같은 세션에서 «해제 가능** 하다(보장의 한계)", lifted === true, lifted ? "해제됨" : "해제 안 됨");
/* ── 축 ③ 데이터가 그대로인가 ── */
await db.exec(`set session characteristics as transaction read only`);
const after = (await db.query(`select count(*)::int AS n from t`)).rows[0];
ok("12 읽기 전용 구간의 쓰기 시도가 데이터를 바꾸지 않았다(축 ②의 1건만 반영)", after.n === 3, `n=${after.n}`);

let f = 0;
for (const [s, l, d] of R) { if (s !== "PASS") f += 1; console.log(`${s}  ${l}${d ? `  [${d}]` : ""}`); }
console.log(`\n요약 — 실패 ${f} / ${R.length}`);
await db.close();
process.exit(f ? 1 : 0);
