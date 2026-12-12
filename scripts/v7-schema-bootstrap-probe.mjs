/**
 * ════════════════════════════════════════════════════════════════════════════
 * V7 PART 1-B ②-b — **격리 DB 를 `migrations_manual` 재생으로 세울 수 있는가**
 * ════════════════════════════════════════════════════════════════════════════
 * 실행   PGLITE_DIR=<pglite 설치 경로> OUT=<절대경로> node <이 파일>
 *
 * 🟢 격리 Postgres(PGlite · WASM · 네트워크 0 · Docker 0)에 **빈 DB** 를 띄우고
 *    `packages/database/prisma/migrations_manual/*.sql` 을 **번호 순서로** 적용한다.
 * 🔴 운영 DB 연결 **0** · 운영 자격증명 **0** · 쓰기 **0** · 적용 대상은 **격리 DB 뿐** 이다.
 * 🔴 실패를 **세 갈래로 가른다** — 그러지 않으면 「82/83 실패」 같은 거짓 결론이 난다:
 *    ⒜ SUPABASE_ONLY  Supabase 고유 역할·스키마·확장(`auth.*` · `service_role` · `anon` …)
 *    ⒝ ORDER          앞 migration 의 산출물이 없어서(순서·전제 의존)
 *    ⒞ SQL            진짜 구문·의미 오류
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve, isAbsolute, join } from "node:path";

const PGLITE_DIR = process.env.PGLITE_DIR;
const OUT = process.env.OUT;
if (!PGLITE_DIR || !OUT || !isAbsolute(OUT)) {
  console.log("🔴 PGLITE_DIR 과 절대경로 OUT 이 필요하다");
  process.exit(2);
}
const { PGlite } = await import(
  pathToFileURL(resolve(PGLITE_DIR, "node_modules/@electric-sql/pglite/dist/index.js")).href
);

/** 🔴 정규식·이스케이프를 쓰지 않는다 — 이 파일에서 두 번 깨진 자리다. */
const firstLine = (e, n) => String(e instanceof Error ? e.message : e).split(String.fromCharCode(10))[0].slice(0, n);
const DIR = "packages/database/prisma/migrations_manual";
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
/**
 * 🔵 schema 는 **두 층** 이다 — Prisma init(`prisma/migrations/…_init`)이 `Product` ·
 *    `ChannelProduct` · `SourcingCandidate` 를 만들고, 그 위에 `migrations_manual` 83개가 쌓인다.
 *    🔴 manual 만 재생하면 `relation "Product" does not exist` 가 난다(1차 실측에서 그랬다).
 */
const PRISMA_INIT = "packages/database/prisma/migrations/20260716012739_init/migration.sql";

const SUPABASE_MARKERS = [
  "auth.", "service_role", "authenticated", '"anon"', " anon", "storage.",
  "supabase_admin", "pgsodium", "graphql", "realtime.",
];
const classify = (sql, msg) => {
  const m = msg.toLowerCase();
  if (/role ".*" does not exist|schema "auth" does not exist|schema "storage" does not exist/.test(m)) return "SUPABASE_ONLY";
  if (SUPABASE_MARKERS.some((k) => sql.includes(k)) && /does not exist|permission denied/.test(m)) return "SUPABASE_ONLY";
  if (/relation ".*" does not exist|column ".*" does not exist|type ".*" does not exist/.test(m)) return "ORDER";
  if (/function .* does not exist|extension/.test(m)) return "SUPABASE_ONLY";
  return "SQL";
};

const db = await PGlite.create();
/**
 * 🔵 **Supabase 가 프로젝트마다 기본으로 주는 기반** 을 먼저 세운다 — `auth` 스키마와 세 역할.
 * 🔴 이것은 **우리 migration 이 아니다.** 실제 Supabase 프로젝트에는 이미 있고, PGlite 에는
 *    없다. 그래서 「우리 migration 이 Supabase 기반 위에서 재생되는가」를 재려면 세워야 한다.
 *    🔴 세우지 않으면 `043` 이 `schema "auth" does not exist` 로 죽고 그 뒤 **13개가 연쇄 실패** 해
 *    「우리 SQL 이 깨졌다」는 거짓 결론이 난다(1차 실측에서 그랬다).
 */
for (const stmt of [
  "create extension if not exists pgcrypto;",
  "create schema if not exists auth;",
  "create or replace function auth.uid() returns uuid language sql stable as $fn$ select null::uuid $fn$;",
  /** 🔴 Supabase 가 주는 **실제 표** 다 — 우리 migration 043 이 FK 로 참조한다. 모양만 세운다. */
  "create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);",
  "create or replace function auth.role() returns text language sql stable as $fn$ select null::text $fn$;",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; end $do$;",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end $do$;",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $do$;",
]) {
  try { await db.exec(stmt); } catch (e) { console.log("  (기반) " + firstLine(e, 110)); try { await db.exec("rollback;"); } catch {} }
}
/** 🔵 Prisma init 층을 먼저 적용한다. */
try {
  await db.exec(readFileSync(PRISMA_INIT, "utf8"));
  console.log("🟢 Prisma init 적용");
} catch (e) {
  console.log("🔴 Prisma init 실패 — " + firstLine(e, 140));
  try { await db.exec("rollback;"); } catch {}
}

const out = { at: new Date().toISOString(), total: files.length, applied: [], failed: [] };
for (const f of files) {
  const sql = readFileSync(join(DIR, f), "utf8");
  try {
    await db.exec(sql);
    out.applied.push(f);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    out.failed.push({ file: f, kind: classify(sql, msg), message: msg.split("\n")[0].slice(0, 180) });
    /**
     * 🔴 PGlite 의 `exec` 는 여러 문장을 **한 트랜잭션** 으로 돌린다 — 실패하면 세션이
     *    `25P02`(aborted) 로 남아 **다음 파일도 전부 실패** 한다. 그대로 두면
     *    「82/83 실패」라는 거짓 숫자가 나온다. 그래서 파일 단위로 되돌린다.
     */
    try { await db.exec("rollback;"); } catch { /* 트랜잭션이 없으면 넘어간다 */ }
  }
}

const tables = (await db.query(
  `select table_name from information_schema.tables where table_schema='public' order by 1`,
)).rows.map((r) => r.table_name);
out.publicTables = tables;

/** 🔵 핵심 질문 — 자격 경로가 쓰는 표 넷이 섰는가. */
const NEEDED = ["product_snapshots", "domestic_product_links", "price_observations", "domestic_price_sources", "candidate_reviews"];
out.neededTables = Object.fromEntries(NEEDED.map((t) => [t, tables.includes(t)]));

const byKind = out.failed.reduce((a, x) => ((a[x.kind] = (a[x.kind] ?? 0) + 1), a), {});
console.log(`총 ${out.total} · 적용 성공 ${out.applied.length} · 실패 ${out.failed.length}`);
console.log(`실패 분류 ${JSON.stringify(byKind)}`);
console.log(`public 표 ${tables.length}개`);
console.log(`자격 경로 필수 표: ${JSON.stringify(out.neededTables)}`);
for (const x of out.failed.slice(0, 12)) console.log(`  🔴 ${x.file} [${x.kind}] ${x.message}`);
await db.close();
writeFileSync(OUT, JSON.stringify(out, null, 2), "utf8");
console.log(`\n[out] ${OUT}`);
