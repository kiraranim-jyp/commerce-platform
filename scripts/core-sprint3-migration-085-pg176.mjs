/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 — **085(AXIS_SCORE) 를 PostgreSQL 17.6 격리 DB 에서 검증한다**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **운영 DB 에 접근하지 않는다.** `V8_PG_URL` 하나만 보고 기본값은 **로컬 루프백** 이다.
 *    루프백이 아니면 **스스로 거부** 한다(084 검증 스크립트와 같은 가드).
 * 🔴 **Production migration 이 아니다** — 격리 인스턴스에만 적용하고 끝에 되돌린다.
 *
 * ── 격리 인스턴스(Linux 재현 절차) ──────────────────────────────────────────────
 * ```
 * npm i @embedded-postgres/linux-x64@17.6.0-beta.15 pg     # 저장소 밖(스크래치) 설치
 * initdb -D <dir> -U postgres -A trust --encoding=UTF8 --locale=C     # 비-root 계정
 * pg_ctl -D <dir> -o '-p 55176 -c listen_addresses=127.0.0.1' start
 * create database ttaejyo_iso encoding 'UTF8' template template0;
 * V8_PG_CLIENT=<scratch>/node_modules/pg node scripts/core-sprint3-migration-085-pg176.mjs
 * ```
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
/** 🔴 저장소에 `pg` 가 없다 — 검증용 클라이언트만 외부에서 가져온다(운영 의존성 추가 0). */
const PG_PATH = process.env.V8_PG_CLIENT ?? "";
const pg = PG_PATH ? require_(PG_PATH) : require_("pg");

const URL_ = process.env.V8_PG_URL ?? "postgres://postgres@127.0.0.1:55176/ttaejyo_iso";
if (!/^postgres:\/\/[^@]*@?(127\.0\.0\.1|localhost|\[::1\]):/.test(URL_)) {
  console.error("🔴 중단: 이 스크립트는 **로컬 격리 인스턴스** 에서만 돈다. V8_PG_URL 이 루프백이 아니다.");
  process.exit(2);
}

const ROOT = join(import.meta.dirname, "..");
const MDIR = join(ROOT, "packages/database/prisma/migrations_manual");
const PRISMA_INIT = join(ROOT, "packages/database/prisma/migrations/20260716012739_init/migration.sql");
const M085 = join(MDIR, "085_domestic_product_links_aggregation_basis_axis_score.sql");
const ROLLBACK = join(ROOT, "docs/core-sprint-3/MIGRATION-085-ROLLBACK.sql");
const OUT = join(ROOT, "docs/core-sprint-3/MIGRATION-085-PG176-RESULT.json");
const TEST_OWNER = "cs3-085-isolated-owner@example.test";

const checks = [];
const ok = (id, title, pass, detail) => {
  checks.push({ id, title, pass: Boolean(pass), detail: String(detail ?? "") });
  console.log(`${pass ? "🟢" : "🔴"} ${id} ${title}${detail ? " — " + detail : ""}`);
};

const boot = new pg.Client({ connectionString: URL_ });
await boot.connect();
const version = (await boot.query(
  "select current_setting('server_version') v, current_setting('server_version_num') n, current_setting('server_encoding') enc",
)).rows[0];
console.log(`\n▶ 격리 인스턴스 — PostgreSQL ${version.v} (${version.n}) · encoding ${version.enc}\n`);

/* 0) 깨끗한 스키마 + Supabase 기반 스텁(084 검증과 같은 스텁) */
await boot.query("drop schema if exists public cascade");
await boot.query("drop schema if exists auth cascade");
await boot.query("create schema public");
for (const stmt of [
  "create schema if not exists auth",
  "create or replace function auth.uid() returns uuid language sql stable as $fn$ select null::uuid $fn$",
  "create or replace function auth.role() returns text language sql stable as $fn$ select null::text $fn$",
  "create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text)",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; end $do$",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end $do$",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $do$",
]) await boot.query(stmt).catch((e) => console.log(`  (기반) ${e.code} ${String(e.message).split("\n")[0]}`));
await boot.query("insert into auth.users (email) values ($1)", [TEST_OWNER]);
await boot.query(`alter database ${(await boot.query("select current_database() d")).rows[0].d} set ttaejyo.owner_email = '${TEST_OWNER}'`);
await boot.end();

const db = new pg.Client({ connectionString: URL_ });
await db.connect();
const q = (sql, params) => db.query(sql, params);
const one = async (sql, params) => (await q(sql, params)).rows[0];
const tryExec = async (sql) => {
  try { await q(sql); return { ok: true }; }
  catch (e) {
    /** 🔴 트랜잭션 안에서 실패하면 세션이 aborted 상태가 된다 — 되돌리고 오류를 그대로 돌려준다. */
    await q("rollback").catch(() => {});
    return { ok: false, code: e.code ?? "", message: String(e.message ?? e).split("\n")[0] };
  }
};

/* 1) bootstrap — Prisma init + manual(085 제외) */
const initR = await tryExec(readFileSync(PRISMA_INIT, "utf8"));
if (!initR.ok) console.log(`  (Prisma init) ${initR.code} ${initR.message}`);
const files = readdirSync(MDIR).filter((f) => f.endsWith(".sql") && !f.startsWith("085_")).sort();
const failed = [];
for (const f of files) {
  const r = await tryExec(readFileSync(join(MDIR, f), "utf8"));
  if (!r.ok) failed.push({ file: f, code: r.code, message: r.message.slice(0, 160) });
}
console.log(`bootstrap — 적용 ${files.length - failed.length}/${files.length} · 실패 ${failed.length}`);
for (const x of failed) console.log(`  🔴 ${x.file} ${x.code} ${x.message}`);
ok("B-1", "084 가 bootstrap 에서 적용됐다(085 의 전제)", !failed.some((x) => x.file.startsWith("084_")), failed.find((x) => x.file.startsWith("084_"))?.code ?? "적용");

const constraintDef = async () =>
  (await one(
    `select pg_get_constraintdef(c.oid) d from pg_constraint c join pg_class t on t.oid=c.conrelid
     where t.relname='domestic_product_links' and c.conname='domestic_product_links_aggregation_basis_check'`,
  ))?.d ?? null;

/* 2) 운영형 기존 행을 심는다 — 084 다섯 값 + null(backfill 0 확인용) */
const wsId = (await one("select id from workspaces order by created_at limit 1")).id;
const snap = (await one(
  `insert into product_snapshots (source_url, title, status, workspace, workspace_id)
   values ('https://example.test/cs3-085', '085 격리 검증', 'IN_PROGRESS', '{}'::jsonb, $1) returning id`,
  [wsId],
)).id;
let seq = 0;
const newSource = async () => {
  seq += 1;
  return (await one(
    `insert into domestic_price_sources (name, domain, url, collection_strategy, currency)
     values ($1, $2, $3, 'MANUAL', 'KRW') returning id`,
    [`085 판매처 ${seq}`, `cs3-085-${seq}.example.test`, `https://cs3-085-${seq}.example.test/`],
  )).id;
};
const insertLink = async (basis, truth = "TEXT_CONFIRMED") => {
  const s = await newSource();
  return tryExec(
    `insert into domestic_product_links
       (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified, status,
        aggregation_basis, aggregation_basis_source)
     values ('${snap}', '${s}', 'https://cs3-085-${seq}.example.test/p', 'REVIEW_REQUIRED', 0.5,
             '${truth}', false, 'ACTIVE', ${basis == null ? "null" : `'${basis}'`}, ${basis == null ? "null" : "'JUDGEMENT_EVIDENCE'"})`,
  );
};
const BASIS_084 = ["CODE_CONFIRMED", "SELLER_CONFIRMED", "NAME_ONLY", "NOT_SAME", "SELLER_DIFFERENT"];
for (const b of [...BASIS_084, null, null, null]) await insertLink(b);
const fingerprint = async () =>
  (await one(
    `select count(*)::int n, md5(string_agg(id::text || ':' || coalesce(aggregation_basis,'∅') || ':' || coalesce(match_truth,'∅'), ',' order by id)) h
     from domestic_product_links`,
  ));
const before = await fingerprint();
ok("S-0", "기존 행 기준선(084 다섯 값 + null 셋)", before.n === 8, `${before.n}행`);

/* 3) 085 이전 — 앱 폴백이 기대하는 오류 모양 */
const pre = await insertLink("AXIS_SCORE", "TEXT_CONFIRMED");
ok(
  "P-1",
  "085 이전 AXIS_SCORE 는 check 위반(23514)이고 메시지가 제약 이름을 담는다(앱 폴백 판별식)",
  !pre.ok && pre.code === "23514" && /domestic_product_links_aggregation_basis_check/.test(pre.message),
  `${pre.code} ${pre.message}`,
);

/* 4) 원자성 — 085 본문 중간에 실패를 넣으면 084 check 가 그대로 남는다 */
const sql085 = readFileSync(M085, "utf8");
const def084 = await constraintDef();
const broken = sql085.replace(/\ncommit;\s*$/m, "\nselect 1/0;\ncommit;\n");
const brokenR = await tryExec(broken);
ok("A-1", "중간 실패 시 전체가 되돌아간다(check 불변)", !brokenR.ok && (await constraintDef()) === def084, `${brokenR.code} · check 불변=${(await constraintDef()) === def084}`);

/* 5) 적용 · 멱등 */
const a1 = await tryExec(sql085);
ok("1", "PostgreSQL 17.6 격리 DB 적용", a1.ok, a1.ok ? `PG ${version.v}` : `${a1.code} ${a1.message}`);
const def085 = await constraintDef();
ok("1-b", "check 가 AXIS_SCORE 를 포함하고 기존 다섯 값을 보존한다", BASIS_084.every((b) => def085.includes(`'${b}'`)) && def085.includes("'AXIS_SCORE'"), def085);
const a2 = await tryExec(sql085);
ok("2", "재적용 멱등(두 번째 실행 성공 · check 동일)", a2.ok && (await constraintDef()) === def085, a2.ok ? "변경 없음" : `${a2.code} ${a2.message}`);
const after = await fingerprint();
ok("3", "기존 행 불변(backfill 0 · 값 변경 0)", after.n === before.n && after.h === before.h, `${after.n}행 · 지문 동일=${after.h === before.h}`);
ok("3-b", "기존 null 은 null 그대로", Number((await one("select count(*)::int c from domestic_product_links where aggregation_basis is null")).c) === 3, "null 3");

/* 6) 허용 / 거부 */
const axisIns = await insertLink("AXIS_SCORE", "TEXT_CONFIRMED");
ok("4", "AXIS_SCORE 가 저장된다", axisIns.ok, axisIns.ok ? "1행" : `${axisIns.code} ${axisIns.message}`);
const readBack = await one("select aggregation_basis b from domestic_product_links where aggregation_basis='AXIS_SCORE'");
ok("4-b", "재조회 값이 AXIS_SCORE 다(위장 0)", readBack?.b === "AXIS_SCORE", JSON.stringify(readBack));
let allowedOk = true;
for (const b of BASIS_084) { const r = await insertLink(b); if (!r.ok) allowedOk = false; }
ok("5", "기존 다섯 값도 여전히 들어간다", allowedOk, "5종");
const bad = [];
for (const v of ["AXIS", "axis_score", "SAME", "", " ", "TEXT_CONFIRMED"]) { const r = await insertLink(v); if (r.ok) bad.push(v); }
ok("6", "허용되지 않은 값은 거부된다", bad.length === 0, bad.length ? `통과: ${bad.join(",")}` : "6종 전부 거부(23514)");

/* 7) 롤백 — AXIS_SCORE 행이 있으면 데이터를 바꾸지 않고 중단 */
const rbSql = readFileSync(ROLLBACK, "utf8");
const fpBeforeRb = await fingerprint();
const rb1 = await tryExec(rbSql);
ok("7", "AXIS_SCORE 행이 있으면 롤백이 **스스로 중단**(TJ086) · 데이터·check 불변", !rb1.ok && rb1.code === "TJ086" && (await constraintDef()) === def085 && (await fingerprint()).h === fpBeforeRb.h, `${rb1.code} ${rb1.message}`);

/* 8) 롤백 — AXIS_SCORE 행이 없으면 084 로 돌아간다(격리 DB 에서만 테스트 행을 지운다) */
await q("delete from domestic_product_links where aggregation_basis = 'AXIS_SCORE'");
const rb2 = await tryExec(rbSql);
ok("8", "AXIS_SCORE 행이 없으면 check 가 084 모양으로 돌아간다", rb2.ok && !(await constraintDef()).includes("'AXIS_SCORE'"), rb2.ok ? "084 모양" : `${rb2.code} ${rb2.message}`);
const rb3 = await tryExec(rbSql);
ok("9", "롤백 재실행 멱등", rb3.ok, rb3.ok ? "변경 없음" : `${rb3.code} ${rb3.message}`);
const a3 = await tryExec(sql085);
ok("10", "롤백 뒤 재적용", a3.ok && (await constraintDef()).includes("'AXIS_SCORE'"), a3.ok ? "성공" : `${a3.code}`);

/* 9) 전제 없는 환경 — 084 없이 085 를 돌리면 칸을 만들지 않고 중단 */
await q("alter table domestic_product_links drop constraint domestic_product_links_aggregation_basis_check");
const noPre = await tryExec(sql085);
ok("11", "084 check 가 없으면 085 가 스스로 중단(TJ085) · 아무것도 만들지 않는다", !noPre.ok && noPre.code === "TJ085" && (await constraintDef()) === null, `${noPre.code} ${noPre.message}`);
await tryExec(sql085.replace(/do \$\$[\s\S]*end \$\$;/, `alter table domestic_product_links add constraint domestic_product_links_aggregation_basis_check check (aggregation_basis is null or aggregation_basis in ('CODE_CONFIRMED','SELLER_CONFIRMED','NAME_ONLY','NOT_SAME','SELLER_DIFFERENT'));`));

/* 10) 코드 어휘 대조 — SQL 의 값 == 운영 코드의 저장 가능 집합 == shared 유니온 */
const basisSrc = readFileSync(join(ROOT, "apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis.ts"), "utf8");
const sharedSrc = readFileSync(join(ROOT, "packages/shared/src/domestic-aggregation-basis.ts"), "utf8");
const sqlValues = (sql085.match(/aggregation_basis in \(([^)]*)\)/)?.[1] ?? "").match(/'([A-Z_]+)'/g).map((v) => v.slice(1, -1));
const storableBlock = basisSrc.slice(basisSrc.indexOf("STORABLE_AGGREGATION_BASES"), basisSrc.indexOf("]);", basisSrc.indexOf("STORABLE_AGGREGATION_BASES")));
ok("12", "SQL 여섯 값 == 운영 코드 저장 가능 집합 == shared 어휘", sqlValues.length === 6 && sqlValues.every((v) => storableBlock.includes(`"${v}"`) && sharedSrc.includes(`"${v}"`)), sqlValues.join(","));

/* 정리 */
await tryExec("delete from domestic_product_links where aggregation_basis = 'AXIS_SCORE'");
await tryExec(rbSql);
const passed = checks.filter((c) => c.pass).length;
console.log(`\n▶ 결과 ${passed}/${checks.length}`);
writeFileSync(
  OUT,
  JSON.stringify(
    {
      server: { version: version.v, versionNum: version.n, encoding: version.enc },
      bootstrap: { total: files.length, failed },
      checks,
      passed,
      note: "격리 인스턴스(루프백) 검증이다 — 운영 DB 의 데이터·RLS·동시성은 다르다. Production 미적용.",
    },
    null,
    2,
  ) + "\n",
  "utf8",
);
console.log(`[out] ${OUT}`);
await db.end();
process.exit(passed === checks.length ? 0 : 1);
