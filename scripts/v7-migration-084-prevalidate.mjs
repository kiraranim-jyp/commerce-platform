/**
 * ════════════════════════════════════════════════════════════════════════════
 * V7 PART 2-D — **084 초안을 운영 DB 를 건드리지 않고 사전 검증한다**
 * ════════════════════════════════════════════════════════════════════════════
 * 실행   PGLITE_DIR=<pglite 설치 경로> OUT=<절대경로> node <이 파일>
 *
 * 🟢 격리 Postgres(PGlite · WASM · 네트워크 0 · Docker 0)에 **빈 DB** 를 띄우고
 *    029 의 표 정의를 최소로 세운 뒤 초안을 적용한다.
 * 🔴 운영 DB 연결 **0** · 운영 자격증명 **0** · 쓰기 **0**.
 * 🔴 **증명되지 않는 것** — 운영은 **PostgreSQL 17.6**, PGlite 는 **19.0** 이다.
 *    `add column if not exists` · `check` · `comment on column` 은 둘 다에 있지만
 *    버전 차이가 **없다는 증명은 아니다**. 그리고 운영 규모의 lock 시간은 여기서 재지 못한다.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve, isAbsolute } from "node:path";

const PGLITE_DIR = process.env.PGLITE_DIR;
const OUT = process.env.OUT;
if (!PGLITE_DIR || !OUT || !isAbsolute(OUT)) {
  console.log("🔴 PGLITE_DIR 과 절대경로 OUT 이 필요하다");
  process.exit(2);
}
const { PGlite } = await import(
  pathToFileURL(resolve(PGLITE_DIR, "node_modules/@electric-sql/pglite/dist/index.js")).href
);

const DRAFT = readFileSync("docs/project-management/reports/V7-MIGRATION-084-DRAFT.sql", "utf8");
const ROLLBACK = readFileSync("docs/project-management/reports/V7-MIGRATION-084-ROLLBACK.sql", "utf8");

const out = { at: new Date().toISOString(), checks: [], failures: [] };
const ok = (name, detail) => { out.checks.push({ name, pass: true, detail }); console.log(`🟢 ${name}${detail ? " — " + detail : ""}`); };
const bad = (name, detail) => { out.checks.push({ name, pass: false, detail }); out.failures.push(name); console.log(`🔴 ${name} — ${detail}`); };

/** 🔴 초안에 backfill 이 없다는 것을 **글자로** 먼저 막는다. */
{
  const body = DRAFT.replace(/--.*$/gm, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
  const banned = ["update ", "delete ", "insert ", "truncate ", "drop column", "drop table"];
  const hit = banned.filter((k) => new RegExp(k.trim().replace(/\s+/g, "\\s+"), "i").test(body));
  hit.length === 0 ? ok("A-1 초안에 backfill·파괴 구문이 없다") : bad("A-1 초안에 금지 구문", hit.join(","));
}

const db = await PGlite.create();
const q = (sql) => db.exec(sql);
const one = async (sql) => (await db.query(sql)).rows[0];

/* ── 029 의 표를 «관련 칸만» 세운다(새 정의를 만들지 않는다 · 자격 판단에 쓰는 칸 전부 포함) ── */
await q(`
create table domestic_product_links (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null,
  source_id uuid not null,
  external_url text not null,
  matched_model_name text,
  match_type text not null,
  match_confidence numeric not null,
  match_reasons text[] not null default '{}',
  match_truth text,
  cross_seller_verdict text,
  verified boolean not null default false,
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (snapshot_id, source_id)
);
`);

/* ── 운영 실측 6 모양을 그대로 심는다(V6-Q1) ── */
const SHAPES = [
  ["STRONG_IDENTIFIER", true, 31],
  ["EXACT_IDENTIFIER", true, 23],
  [null, true, 4],
  ["TEXT_CONFIRMED", false, 12],
  [null, false, 2],
  ["SIMILAR", false, 18],
];
let n = 0;
for (const [truth, verified, count] of SHAPES) {
  for (let i = 0; i < count; i++) {
    n += 1;
    await q(`insert into domestic_product_links
      (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified)
      values (gen_random_uuid(), gen_random_uuid(), 'https://example.test/${n}', 'EXACT', 0.9,
              ${truth === null ? "null" : `'${truth}'`}, ${verified});`);
  }
}
const before = await one("select count(*)::int as n from domestic_product_links");
before.n === 90 ? ok("A-2 운영 실측 분포 90행을 심었다") : bad("A-2 행 수", String(before.n));

/* ── B. 초안 적용 ── */
await q(DRAFT);
ok("B-1 초안이 오류 없이 적용된다");

const cols = (await db.query(`select column_name, data_type, is_nullable from information_schema.columns
  where table_name='domestic_product_links' and column_name like 'aggregation_basis%' order by 1`)).rows;
out.columns = cols;
cols.length === 2 && cols.every((c) => c.data_type === "text" && c.is_nullable === "YES")
  ? ok("B-2 칸 둘이 생겼고 **둘 다 nullable text** 다", cols.map((c) => c.column_name).join(", "))
  : bad("B-2 칸 모양", JSON.stringify(cols));

const filled = await one(`select count(*)::int as total,
  count(aggregation_basis)::int as basis_set, count(aggregation_basis_source)::int as src_set
  from domestic_product_links`);
out.backfill = filled;
filled.total === 90 && filled.basis_set === 0 && filled.src_set === 0
  ? ok("B-3 🔴 **backfill 0** — 기존 90행이 전부 null 로 남는다")
  : bad("B-3 backfill 흔적", JSON.stringify(filled));

/* ── C. 제약이 산다 ── */
for (const v of ["CODE_CONFIRMED", "SELLER_CONFIRMED", "NAME_ONLY", "NOT_SAME", "SELLER_DIFFERENT"]) {
  try {
    await q(`update domestic_product_links set aggregation_basis='${v}'
             where id = (select id from domestic_product_links limit 1);`);
  } catch (e) { bad(`C-1 합법값 ${v} 거부됨`, e.message); }
}
ok("C-1 합법 5값 전부 통과");
let rejected = false;
try { await q(`update domestic_product_links set aggregation_basis='CODE_AND_NAME'
               where id = (select id from domestic_product_links limit 1);`); }
catch { rejected = true; }
rejected ? ok("C-2 🔴 어휘 밖 값은 **거부** 된다") : bad("C-2 어휘 밖 값이 통과했다", "check 제약 없음");

let srcRejected = false;
try { await q(`update domestic_product_links set aggregation_basis_source='HUMAN'
               where id = (select id from domestic_product_links limit 1);`); }
catch { srcRejected = true; }
srcRejected ? ok("C-3 🔴 출처도 어휘 밖 값을 거부한다") : bad("C-3 출처 제약 없음", "check 제약 없음");

for (const v of ["JUDGEMENT_EVIDENCE", "JUDGEMENT_AUTO_CONFIRM", "SELLER_REVIEW", "UNRESOLVED"]) {
  try {
    await q(`update domestic_product_links set aggregation_basis_source='${v}'
             where id = (select id from domestic_product_links limit 1);`);
  } catch (e) { bad(`C-4 합법 출처 ${v} 거부됨`, e.message); }
}
ok("C-4 합법 출처 4값 전부 통과");

/* ── D. 멱등 ── */
try { await q(DRAFT); ok("D-1 🟢 두 번 적용해도 오류가 없다(멱등)"); }
catch (e) { bad("D-1 재적용 실패", e.message); }
const cols2 = (await db.query(`select count(*)::int as n from information_schema.columns
  where table_name='domestic_product_links' and column_name like 'aggregation_basis%'`)).rows[0];
cols2.n === 2 ? ok("D-2 재적용 후에도 칸이 둘이다") : bad("D-2 칸 수", String(cols2.n));
const cons = (await db.query(`select count(*)::int as n from pg_constraint
  where conname like 'domestic_product_links_aggregation_basis%'`)).rows[0];
cons.n === 2 ? ok("D-3 제약도 중복 생성되지 않는다") : bad("D-3 제약 수", String(cons.n));

/* ── E. 검증 질의(운영에서 그대로 쓸 것) ── */
out.verifyQueries = {};
out.verifyQueries.V1 = (await db.query(`select column_name, data_type, is_nullable
  from information_schema.columns where table_name='domestic_product_links'
  and column_name like 'aggregation_basis%' order by 1`)).rows;
out.verifyQueries.V2 = (await db.query(`select count(*)::int as total,
  count(aggregation_basis)::int as basis_set, count(aggregation_basis_source)::int as src_set
  from domestic_product_links`)).rows;
out.verifyQueries.V3 = (await db.query(`select conname, pg_get_constraintdef(oid) as def
  from pg_constraint where conname like 'domestic_product_links_aggregation_basis%' order by 1`)).rows;
out.verifyQueries.V4 = (await db.query(`select coalesce(aggregation_basis,'(null)') as basis,
  coalesce(aggregation_basis_source,'(null)') as source, count(*)::int as n
  from domestic_product_links group by 1,2 order by 3 desc`)).rows;
ok("E-1 검증 질의 네 개가 전부 돈다", "V1~V4");

/* ── F. 되돌리기 ── */
await q(ROLLBACK);
const after = await one(`select count(*)::int as rows,
  (select count(*)::int from information_schema.columns
    where table_name='domestic_product_links' and column_name like 'aggregation_basis%') as cols,
  (select count(*)::int from pg_constraint
    where conname like 'domestic_product_links_aggregation_basis%') as cons
  from domestic_product_links`);
out.rollback = after;
after.cols === 0 && after.cons === 0 && after.rows === 90
  ? ok("F-1 🟢 되돌리기가 칸·제약만 떼고 **90행을 그대로 남긴다**")
  : bad("F-1 되돌리기 결과", JSON.stringify(after));
try { await q(ROLLBACK); ok("F-2 되돌리기도 멱등이다"); } catch (e) { bad("F-2 재실행 실패", e.message); }

await db.close();
out.pass = out.failures.length === 0;
writeFileSync(OUT, JSON.stringify(out, null, 2), "utf8");
console.log(`\n${out.pass ? "🟢 전부 통과" : "🔴 실패 " + out.failures.length} — ${out.checks.length} 검사 · ${OUT}`);
process.exit(out.pass ? 0 : 1);
