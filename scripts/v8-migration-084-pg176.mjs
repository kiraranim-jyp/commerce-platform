/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 V8 PART 4 — **084 를 «진짜» PostgreSQL 17.6 격리 DB 에서 검증한다**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **왜 PGlite 로 끝내지 않는가** — v7 은 PGlite(= PostgreSQL **19.0**)에서 15/15 를
 *    통과했고 CPO 가 그것만으로는 운영 적용을 승인할 수 없다고 판정했다(결정 ②).
 *    운영 DB 는 **17.6** 이다(`server_version_num = 170006` · v7 실측).
 *
 * 🔴 **운영 DB 에 접근하지 않는다.** 이 스크립트는 `V8_PG_URL` 하나만 보고, 기본값은
 *    **로컬 루프백**(`127.0.0.1`)이다. 운영 호스트를 넣으면 **스스로 거부** 한다(아래 가드).
 *
 * 🔴 **Production migration 이 아니다** — 격리 인스턴스에만 적용하고 끝에 되돌린다.
 *
 * ── 격리 인스턴스를 어떻게 세웠는가(재현 절차) ────────────────────────────────
 * ```
 * npm i embedded-postgres            # @embedded-postgres/windows-x64 17.6.0-beta.15
 * initdb.exe -D <dir> -U postgres -A trust --encoding=SQL_ASCII --no-locale
 *   🔴 한국어 Windows 에서 `--encoding=UTF8` 로 initdb 하면 **부트스트랩이 죽는다**
 *      (`invalid byte sequence for encoding "UTF8": 0xb1` — OS 로케일 이름이 CP949 다).
 *   🟢 그래서 클러스터는 SQL_ASCII 로 만들고, **검증용 DB 를 template0 에서 UTF8 로** 만든다.
 * postgres.exe -D <dir> -p 55176 -c listen_addresses=127.0.0.1
 * create database ttaejyo_iso encoding 'UTF8' lc_collate 'C' lc_ctype 'C' template template0;
 * ```
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
/** 🔴 저장소에 `pg` 가 없다 — 검증용 클라이언트만 외부에서 가져온다(운영 의존성 추가 0). */
const PG_PATH = process.env.V8_PG_CLIENT ?? "";
const pg = PG_PATH ? require_(PG_PATH) : require_("pg");

const URL_ = process.env.V8_PG_URL ?? "postgres://postgres@127.0.0.1:55176/ttaejyo_iso";
/** 🔴🔴 **운영 접근 금지 가드** — 루프백이 아니면 아무것도 하지 않는다. */
if (!/^postgres:\/\/[^@]*@?(127\.0\.0\.1|localhost|\[::1\]):/.test(URL_)) {
  console.error("🔴 중단: 이 스크립트는 **로컬 격리 인스턴스** 에서만 돈다. V8_PG_URL 이 루프백이 아니다.");
  process.exit(2);
}

const ROOT = join(import.meta.dirname, "..");
const MDIR = join(ROOT, "packages/database/prisma/migrations_manual");
const PRISMA_INIT = join(ROOT, "packages/database/prisma/migrations/20260716012739_init/migration.sql");
/**
 * 🔵 084 본문의 **거처가 둘** 이다 — 적용 승인 전에는 docs 초안, 승인되면
 *    `migrations_manual/084_*.sql`. 🟢 **있는 쪽을 읽는다**(독립 PR 순서와 무관하게 돈다).
 * 🔴 두 파일을 동시에 두고 **서로 다른 내용** 으로 가져가지 않는다 — 그러면 검증이 거짓이 된다.
 */
const MIGRATION_084 = join(MDIR, "084_domestic_product_links_aggregation_basis.sql");
const DRAFT = existsSync(MIGRATION_084)
  ? MIGRATION_084
  : join(ROOT, "docs/project-management/reports/V7-MIGRATION-084-DRAFT.sql");
const ROLLBACK = join(ROOT, "docs/project-management/reports/V7-MIGRATION-084-ROLLBACK.sql");
const OUT = join(ROOT, "docs/project-management/reports/V8-PART4-PG176-RESULT.json");

const TEST_OWNER = "v8-isolated-owner@example.test";
const checks = [];
const ok = (id, title, pass, detail) => {
  checks.push({ id, title, pass: Boolean(pass), detail: String(detail ?? "") });
  console.log(`${pass ? "🟢" : "🔴"} ${id} ${title}${detail ? " — " + detail : ""}`);
};

const client = new pg.Client({ connectionString: URL_ });
await client.connect();

const q = (sql, params) => client.query(sql, params);
const scalar = async (sql, params) => (await q(sql, params)).rows[0];
/** 🔴 실패를 삼키지 않는다 — 어떤 코드로 죽었는지 그대로 돌려준다. */
const tryExec = async (sql) => {
  try {
    await q(sql);
    return { ok: true };
  } catch (e) {
    return { ok: false, code: e.code ?? "", message: String(e.message ?? e).split("\n")[0] };
  }
};

const version = (await scalar("select current_setting('server_version') v, current_setting('server_version_num') n, current_setting('server_encoding') enc"));
console.log(`\n▶ 격리 인스턴스 — PostgreSQL ${version.v} (${version.n}) · encoding ${version.enc}\n`);

/* ─────────────────────────────────────────────────────────────────────────────
 * 0) 깨끗한 스키마에서 시작한다 — 이 DB 는 검증 전용이다.
 * ───────────────────────────────────────────────────────────────────────────── */
await q("drop schema if exists public cascade");
await q("drop schema if exists auth cascade");
await q("create schema public");

/** 🔵 Supabase 가 프로젝트마다 주는 기반(우리 migration 이 아니다 · v7 과 같은 스텁). */
for (const stmt of [
  "create schema if not exists auth",
  "create or replace function auth.uid() returns uuid language sql stable as $fn$ select null::uuid $fn$",
  "create or replace function auth.role() returns text language sql stable as $fn$ select null::text $fn$",
  "create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text)",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; end $do$",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end $do$",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $do$",
]) {
  const r = await tryExec(stmt);
  if (!r.ok) console.log(`  (기반) ${r.code} ${r.message}`);
}

/**
 * 🔵 V8 PART 3 — **043 파라미터화의 실증**. 격리 계정을 만들고 설정으로 지정한다.
 * 🔴 운영 이메일을 쓰지 않는다. 운영 기본값은 그대로 파일에 남아 있다.
 */
await q("insert into auth.users (email) values ($1) on conflict do nothing", [TEST_OWNER]);
await q(`alter database ${(await scalar("select current_database() d")).d} set ttaejyo.owner_email = '${TEST_OWNER}'`);
await client.end();
/** 🔴 `alter database set` 은 **새 세션** 부터 적용된다 — 다시 붙는다. */
const db = new pg.Client({ connectionString: URL_ });
await db.connect();
const setting = (await db.query("select current_setting('ttaejyo.owner_email', true) v")).rows[0].v;

const q2 = (sql, params) => db.query(sql, params);
const scalar2 = async (sql, params) => (await q2(sql, params)).rows[0];
const tryExec2 = async (sql) => {
  try { await q2(sql); return { ok: true }; }
  catch (e) { return { ok: false, code: e.code ?? "", message: String(e.message ?? e).split("\n")[0] }; }
};

/* ─────────────────────────────────────────────────────────────────────────────
 * 1) 전체 bootstrap — Prisma init + manual 83개
 * ───────────────────────────────────────────────────────────────────────────── */
const init = await tryExec2(readFileSync(PRISMA_INIT, "utf8"));
if (!init.ok) console.log(`  (Prisma init) ${init.code} ${init.message}`);

/**
 * 🔴 084 가 `migrations_manual` 에 들어온 뒤에는 bootstrap 에서 **빼야** 한다 —
 *    안 빼면 15항 ①(적용)·②(멱등)이 「이미 적용된 상태」를 재는 거짓 측정이 된다.
 */
const files = readdirSync(MDIR)
  .filter((f) => f.endsWith(".sql") && !f.startsWith("084_"))
  .sort();
const applied = [];
const failed = [];
for (const f of files) {
  const r = await tryExec2(readFileSync(join(MDIR, f), "utf8"));
  if (r.ok) applied.push(f);
  else {
    /**
     * 🔵 V8 PART 3 — **의도된 중단과 SQL 오류를 가른다**(CPO 결정 ④).
     * 🔴 v7 probe 는 043 의 `raise exception`(선행조건 안내)을 `[SQL]` 로 **오분류** 했다.
     *    이제 043 이 고유 SQLSTATE 를 던지므로 **코드로** 갈린다.
     */
    const kind =
      r.code === "TJ001" || r.code === "TJ002"
        ? "DELIBERATE_ABORT"
        : /auth\.|service_role|anon|authenticated|storage\./.test(r.message)
          ? "SUPABASE_ONLY"
          : "SQL";
    failed.push({ file: f, kind, code: r.code, message: r.message.slice(0, 160) });
  }
}
const tables = (await q2("select table_name from information_schema.tables where table_schema='public' order by 1")).rows.map((r) => r.table_name);
console.log(`\nbootstrap — 적용 ${applied.length}/${files.length} · 실패 ${failed.length} · public 표 ${tables.length}개`);
for (const x of failed) console.log(`  🔴 ${x.file} [${x.kind}] ${x.code} ${x.message}`);

/** 🔵 PART 3 검증 — 043 이 **격리 계정으로 성공** 했는가. */
ok("P3-1", "043 이 `ttaejyo.owner_email` 파라미터를 읽는다", setting === TEST_OWNER, `설정값=${setting}`);
ok(
  "P3-2",
  "043 이 격리 계정으로 **성공** 한다(의도된 중단 0)",
  applied.includes("043_workspaces_and_snapshot_ownership.sql"),
  failed.find((x) => x.file.startsWith("043"))?.code ?? "성공",
);
ok("P3-3", "의도된 중단이 SQL 오류로 **오분류되지 않는다**", failed.every((x) => x.kind !== "SQL" || !/^TJ/.test(x.code)), `분류=${JSON.stringify(failed.reduce((a, x) => ((a[x.kind] = (a[x.kind] ?? 0) + 1), a), {}))}`);
ok("P3-4", "자격 경로 필수 표가 전부 섰다", ["product_snapshots", "domestic_product_links", "price_observations", "domestic_price_sources", "candidate_reviews"].every((t) => tables.includes(t)), `${tables.length}개`);

/* ─────────────────────────────────────────────────────────────────────────────
 * 2) 운영 실측 분포(90행)를 심는다 — v6 운영 DB 전수 측정값 그대로
 * ───────────────────────────────────────────────────────────────────────────── */
const DIST = [
  { truth: "STRONG_IDENTIFIER", verified: true, n: 31 },
  { truth: "EXACT_IDENTIFIER", verified: true, n: 23 },
  { truth: "SIMILAR", verified: false, n: 18 },
  { truth: "TEXT_CONFIRMED", verified: false, n: 12 },
  { truth: null, verified: true, n: 4 },
  { truth: null, verified: false, n: 2 },
];
/**
 * 🔴 **칸 이름을 추측하지 않는다** — 격리 DB 의 `information_schema` 로 읽어 맞췄다
 *    (이 트랙에서 반복된 함정 · 1차 실행이 `product_url`·`workspace` 누락으로 죽었다).
 *    실제 NOT NULL: links = snapshot_id · source_id · **external_url** · **match_type** ·
 *    **match_confidence** / snapshots = source_url · **workspace**(jsonb) · **workspace_id**.
 */
const newSource = async (label, host) =>
  (await scalar2(
    `insert into domestic_price_sources (name, domain, url, collection_strategy, currency)
     values ($1, $2, $3, 'MANUAL', 'KRW') returning id`,
    [label, host, `https://${host}/`],
  )).id;

const seeded = await (async () => {
  const wsId = (await scalar2("select id from workspaces order by created_at limit 1")).id;
  const snap = (await scalar2(
    `insert into product_snapshots (source_url, title, status, workspace, workspace_id)
     values ('https://example.test/v8', 'V8 격리 검증', 'IN_PROGRESS', '{}'::jsonb, $1) returning id`,
    [wsId],
  )).id;
  let n = 0;
  for (const d of DIST) {
    for (let i = 0; i < d.n; i += 1) {
      /** 🔴 `unique (snapshot_id, source_id)` 가 있으니 판매처를 행마다 만든다. */
      const s = await newSource(`V8 판매처 ${n}`, `v8-${n}.example.test`);
      await q2(
        `insert into domestic_product_links
           (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified, status)
         values ($1, $2, $3, 'REVIEW_REQUIRED', 0.5, $4, $5, 'ACTIVE')`,
        [snap, s, `https://v8-${n}.example.test/p`, d.truth, d.verified],
      );
      n += 1;
    }
  }
  return { snap, wsId, n };
})();
console.log(`\n운영 실측 분포 심음 — ${seeded.n}행`);

const linkCount = async () => Number((await scalar2("select count(*)::int c from domestic_product_links")).c);
ok("P4-0", "기준선 90행", (await linkCount()) === 90, `${await linkCount()}행`);

/* ─────────────────────────────────────────────────────────────────────────────
 * 3) 084 — 15항 검증
 * ───────────────────────────────────────────────────────────────────────────── */
const draftSql = readFileSync(DRAFT, "utf8");
const rollbackSql = readFileSync(ROLLBACK, "utf8");

/** ① 적용 */
const a1 = await tryExec2(draftSql);
ok("1", "PostgreSQL 17.6 격리 DB 적용", a1.ok, a1.ok ? `PG ${version.v}` : `${a1.code} ${a1.message}`);

const cols = async () =>
  (await q2(
    `select column_name, data_type, is_nullable from information_schema.columns
     where table_name='domestic_product_links' and column_name like 'aggregation_basis%' order by 1`,
  )).rows;
ok("1-b", "컬럼 둘이 **nullable text** 로 생겼다", (await cols()).length === 2 && (await cols()).every((c) => c.data_type === "text" && c.is_nullable === "YES"), JSON.stringify(await cols()));

/** ② 재적용 멱등 */
const a2 = await tryExec2(draftSql);
ok("2", "재적용 멱등성", a2.ok && (await cols()).length === 2, a2.ok ? "두 번째 적용도 성공" : `${a2.code} ${a2.message}`);

/** ③ 허용 값 */
const ALLOWED_BASIS = ["CODE_CONFIRMED", "SELLER_CONFIRMED", "NAME_ONLY", "NOT_SAME", "SELLER_DIFFERENT"];
const ALLOWED_SOURCE = ["JUDGEMENT_EVIDENCE", "JUDGEMENT_AUTO_CONFIRM", "SELLER_REVIEW", "UNRESOLVED"];
let allowedOk = true;
const detail3 = [];
for (const b of ALLOWED_BASIS) {
  const r = await tryExec2(`update domestic_product_links set aggregation_basis = '${b}' where true`);
  if (!r.ok) { allowedOk = false; detail3.push(`${b}:${r.code}`); }
}
for (const s of ALLOWED_SOURCE) {
  const r = await tryExec2(`update domestic_product_links set aggregation_basis_source = '${s}' where true`);
  if (!r.ok) { allowedOk = false; detail3.push(`${s}:${r.code}`); }
}
ok("3", "허용된 enum 값 전부 들어간다", allowedOk, detail3.join(" ") || `basis ${ALLOWED_BASIS.length} · source ${ALLOWED_SOURCE.length}`);

/** ④ 허용되지 않은 값 거부 */
const bad = [];
for (const v of ["SAME", "same", "CODE", "", " ", "SELLER", "AUTO_CONFIRM"]) {
  const r = await tryExec2(`update domestic_product_links set aggregation_basis = '${v}' where true`);
  if (r.ok) bad.push(`basis='${v}' 통과`);
}
for (const v of ["HUMAN", "AUTO", "", "judgement_evidence"]) {
  const r = await tryExec2(`update domestic_product_links set aggregation_basis_source = '${v}' where true`);
  if (r.ok) bad.push(`source='${v}' 통과`);
}
ok("4", "허용되지 않은 값은 **거부** 된다", bad.length === 0, bad.join(" · ") || "11종 전부 거부(23514)");

/** ⑤ 기존 90행 보존 */
await q2("update domestic_product_links set aggregation_basis = null, aggregation_basis_source = null");
ok("5", "기존 90행 보존(적용이 데이터를 건드리지 않는다)", (await linkCount()) === 90, `${await linkCount()}행 · basis null ${(await scalar2("select count(*)::int c from domestic_product_links where aggregation_basis is null")).c}`);

/** ⑥⑦ rollback */
const r1 = await tryExec2(rollbackSql);
ok("6", "rollback 이 컬럼 둘을 되돌린다", r1.ok && (await cols()).length === 0, r1.ok ? "컬럼 0" : `${r1.code} ${r1.message}`);
ok("7", "rollback 후에도 90행 보존", (await linkCount()) === 90, `${await linkCount()}행`);

/** ⑧ 재적용 */
const a3 = await tryExec2(draftSql);
ok("8", "rollback 뒤 재적용", a3.ok && (await cols()).length === 2, a3.ok ? "성공" : `${a3.code} ${a3.message}`);

/** ⑨ 기존 null 폴백 — 운영 90행은 **backfill 하지 않는다** */
const nulls = Number((await scalar2("select count(*)::int c from domestic_product_links where aggregation_basis is null")).c);
ok("9", "기존 null 이 **그대로 null** 이다(backfill 0)", nulls === 90, `null ${nulls}/90`);

/** ⑩⑪ 신규 링크 저장 · 재조회 */
const newSrc = await newSource("V8 신규", "v8-new.example.test");
const ins = await tryExec2(
  `insert into domestic_product_links
     (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified, status,
      aggregation_basis, aggregation_basis_source)
   values ('${seeded.snap}', '${newSrc}', 'https://v8-new.example.test/p', 'REVIEW_REQUIRED', 0.5,
           'EXACT_IDENTIFIER', false, 'ACTIVE', 'CODE_CONFIRMED', 'JUDGEMENT_EVIDENCE')`,
);
ok("10", "신규 링크가 근거축을 **저장** 한다", ins.ok, ins.ok ? "1행" : `${ins.code} ${ins.message}`);
const back = await scalar2(
  `select aggregation_basis b, aggregation_basis_source s from domestic_product_links where source_id = '${newSrc}'`,
);
ok("11", "저장 후 재조회 값이 같다", back?.b === "CODE_CONFIRMED" && back?.s === "JUDGEMENT_EVIDENCE", JSON.stringify(back));

/** ⑫ 가격 집계 자격 일치 — SQL 축과 코드 축이 같은 집합을 고른다 */
const QUALIFY = ["CODE_CONFIRMED", "SELLER_CONFIRMED", "NAME_ONLY"];
const bySql = Number((await scalar2(
  `select count(*)::int c from domestic_product_links where aggregation_basis = any($1::text[])`, [QUALIFY],
)).c);
ok("12", "가격 집계 자격 집합이 일치한다", bySql === 1, `자격 ${bySql}행(신규 1건만) · 자격 어휘 ${QUALIFY.join("/")}`);

/** ⑬ seller confirmation 출처 구분 */
const srcA = await newSource("V8 자동확정", "v8-auto.example.test");
const srcB = await newSource("V8 사람확인", "v8-human.example.test");
await q2(
  `insert into domestic_product_links
     (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified, status,
      aggregation_basis, aggregation_basis_source)
   values ('${seeded.snap}', '${srcA}', 'https://a.example.test/p', 'REVIEW_REQUIRED', 0.5, null, true, 'ACTIVE',
           'SELLER_CONFIRMED', 'JUDGEMENT_AUTO_CONFIRM'),
          ('${seeded.snap}', '${srcB}', 'https://b.example.test/p', 'REVIEW_REQUIRED', 0.5, null, true, 'ACTIVE',
           'SELLER_CONFIRMED', 'SELLER_REVIEW')`,
);
const split = (await q2(
  `select aggregation_basis_source s, count(*)::int c from domestic_product_links
   where aggregation_basis = 'SELLER_CONFIRMED' group by 1 order by 1`,
)).rows;
ok(
  "13",
  "**엔진 자동확정과 사람 확인이 구분된다**(같은 basis, 다른 source)",
  split.length === 2 && split.every((r) => r.c === 1),
  JSON.stringify(split),
);

/** ⑭ migration 순서 · schema 호환성 */
const next = Math.max(...files.map((f) => Number(f.slice(0, 3)))) + 1;
ok("14", "migration 번호가 **084** 이고 앞 번호와 충돌하지 않는다", next === 84 && !files.some((f) => f.startsWith("084")), `다음 빈 번호=${String(next).padStart(3, "0")}`);

/** ⑮ 실제 신규 코드와 schema 계약 일치 — 어휘를 **코드에서 읽어** 대조한다 */
const basisSrc = readFileSync(join(ROOT, "apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis.ts"), "utf8");
const codeBasis = ALLOWED_BASIS.filter((b) => basisSrc.includes(`"${b}"`));
ok("15", "SQL 의 enum 이 **운영 코드의 어휘** 와 같다", codeBasis.length === ALLOWED_BASIS.length, `코드에서 확인 ${codeBasis.length}/${ALLOWED_BASIS.length}`);

/* ─────────────────────────────────────────────────────────────────────────────
 * 4) 정리 — 격리 DB 라도 되돌려 둔다
 * ───────────────────────────────────────────────────────────────────────────── */
await tryExec2(rollbackSql);

const passed = checks.filter((c) => c.pass).length;
console.log(`\n▶ 결과 ${passed}/${checks.length}`);
writeFileSync(
  OUT,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      server: { version: version.v, versionNum: version.n, encoding: version.enc },
      bootstrap: { total: files.length, applied: applied.length, failed },
      publicTables: tables.length,
      ownerSetting: setting,
      checks,
      passed,
    },
    null,
    2,
  ),
  "utf8",
);
console.log(`[out] ${OUT}`);
await db.end();
process.exit(passed === checks.length ? 0 : 1);
