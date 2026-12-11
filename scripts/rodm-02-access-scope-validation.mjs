/**
 * ════════════════════════════════════════════════════════════════════════════
 * RODM-02 작업 2·3 — 읽기 전용 «권한 범위» 를 격리 PostgreSQL 에서 실제로 검증한다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **운영 DB 에 접속하지 않는다.** 역할·정책을 만드는 곳은 PGlite 메모리 인스턴스다
 *    (CPO 작업지시서 §1-2 「별도 테스트 DB 또는 격리된 PostgreSQL 환경을 사용한다」).
 * 🔴 운영 DB 의 역할 생성·GRANT·CREATE POLICY 는 **하지 않았다** — 여기서 검증한 SQL
 *    초안을 `docs/RODM-02-ACCESS-SCOPE.md` 에 제출하고 CEO 승인을 기다린다.
 *
 * 실행
 *   PGLITE_DIR=<tmp>/pg node scripts/rodm-02-access-scope-validation.mjs
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const entry = process.env.PGLITE_DIR
  ? pathToFileURL(resolve(process.env.PGLITE_DIR, "node_modules/@electric-sql/pglite/dist/index.js")).href
  : "@electric-sql/pglite";
const { PGlite } = await import(entry);

const db = await new PGlite();
console.log(`[env] ${(await db.query("select version()")).rows[0].version.split(" on ")[0]}`);

const WS_A = "aaaaaaaa-0000-0000-0000-000000000001";
const WS_B = "bbbbbbbb-0000-0000-0000-000000000002";
const GHOST = "11111111-2222-3333-4444-555555555555";

await db.exec(`
create table product_snapshots (
  id uuid primary key default gen_random_uuid(), source_url text, title text,
  status text not null default 'IN_PROGRESS', workspace jsonb not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  workspace_id uuid);
create table domestic_price_sources (
  id uuid primary key default gen_random_uuid(), domain text not null unique,
  collection_strategy text not null default 'MANUAL', enabled boolean not null default true);
create table domestic_product_links (
  id uuid primary key default gen_random_uuid(), snapshot_id uuid not null,
  source_id uuid not null references domestic_price_sources(id) on delete cascade,
  external_url text not null, match_type text not null, match_confidence numeric not null,
  match_truth text, verified boolean not null default false,
  status text not null default 'ACTIVE', unique (snapshot_id, source_id));
create table price_observations (
  id uuid primary key default gen_random_uuid(), snapshot_id uuid not null,
  source text not null, currency text not null, price_amount numeric, price_krw numeric,
  checked_at timestamptz not null default now());
create table workspaces (id uuid primary key, name text);
`);

/* ── fixture — workspace 둘 + workspace_id 가 NULL 인 스냅샷 + dangling 자식 ── */
await db.query(`insert into workspaces values ($1,'A'),($2,'B')`, [WS_A, WS_B]);
const sid = {};
for (const [k, ws] of [["A1", WS_A], ["A2", WS_A], ["B1", WS_B], ["NULLWS", null]]) {
  const r = await db.query(
    `insert into product_snapshots (title, workspace, workspace_id)
     values ($1, '{"searchRun":{"at":"2026-12-09T00:00:00.000Z"}}'::jsonb, $2) returning id`, [k, ws]);
  sid[k] = r.rows[0].id;
}
const src = (await db.query(
  `insert into domestic_price_sources (domain, collection_strategy) values ('a.com','AUTO_SCRAPE') returning id`)).rows[0].id;
for (const k of ["A1", "A2", "B1", "NULLWS"]) {
  await db.query(`insert into domestic_product_links (snapshot_id, source_id, external_url, match_type, match_confidence)
                  values ($1,$2,'https://a.com/p','EXACT',1.0)`, [sid[k], src]);
  await db.query(`insert into price_observations (snapshot_id, source, currency, price_amount, price_krw)
                  values ($1,'DOMESTIC_SHOP','KRW',1000,1000)`, [sid[k]]);
}
/** 🔴 dangling — 존재하지 않는 스냅샷을 가리킨다(FK 가 없어 가능하다) */
await db.query(`insert into domestic_product_links (snapshot_id, source_id, external_url, match_type, match_confidence)
                values ($1,$2,'https://a.com/ghost','EXACT',1.0)`, [GHOST, src]);
await db.query(`insert into price_observations (snapshot_id, source, currency, price_amount, price_krw)
                values ($1,'DOMESTIC_SHOP','KRW',9000,9000)`, [GHOST]);

const T4 = ["product_snapshots", "domestic_product_links", "price_observations", "domestic_price_sources"];
await db.exec(T4.map((t) => `alter table ${t} enable row level security;`).join("\n"));

/* ── 역할 — 🔵 속성을 전부 명시해 «기본값으로 열리는 것» 을 없앤다 ── */
await db.exec(`
create role rodm_ro
  login password 'CEO_SETS_THIS'
  nosuperuser nocreatedb nocreaterole noinherit nobypassrls noreplication
  connection limit 2
  valid until '2027-01-15 00:00:00+00';
grant usage on schema public to rodm_ro;
${T4.map((t) => `grant select on ${t} to rodm_ro;`).join("\n")}
`);
console.log("[role] rodm_ro 생성 — SELECT 만 · BYPASSRLS 없음 · 만료 2027-01-15 · 접속 2");

const checks = [];
const ok = (l, c, d) => checks.push([c ? "PASS" : "🔴 FAIL", l, d]);
async function asRole(fn) { await db.exec("set role rodm_ro"); try { return await fn(); } finally { await db.exec("reset role"); } }
async function counts() {
  const o = {};
  for (const t of T4) o[t] = Number((await db.query(`select count(*) AS n from ${t}`)).rows[0].n);
  return o;
}
const truth = await counts();
console.log("[truth] 소유자 기준:", JSON.stringify(truth));

/* ── 시나리오 0 — 정책이 «없는» 상태 (운영의 현재 모습) ── */
const s0 = await asRole(counts);
console.log("\n[S0] 정책 0 · SELECT 권한만:", JSON.stringify(s0));
ok("🔴🔴 S0 — RLS 켜짐 + 정책 0 ⟹ 네 표 **전부 0행**(deny-all 이 실측됐다)",
   T4.every((t) => s0[t] === 0), JSON.stringify(s0));

/* ── 시나리오 A — USING (true) ── */
await db.exec(T4.map((t) => `create policy rodm_ro_select on ${t} for select to rodm_ro using (true);`).join("\n"));
const sA = await asRole(counts);
console.log("[A ] USING (true):", JSON.stringify(sA));
ok("A — USING (true) 는 **전 workspace** 를 돌려준다(소유자와 같은 수)",
   T4.every((t) => sA[t] === truth[t]), JSON.stringify(sA));
const aQ9 = await asRole(async () => (await db.query(
  `select count(*) FILTER (WHERE not exists (select 1 from product_snapshots s where s.id = l.snapshot_id)) AS dangling
   from domestic_product_links l`)).rows[0]);
ok("A — Q9 의 dangling 이 보인다(1)", Number(aQ9.dangling) === 1, `${aQ9.dangling}`);

/* ── 시나리오 B — workspace 한정 ── */
await db.exec(T4.map((t) => `drop policy rodm_ro_select on ${t};`).join("\n"));
await db.exec(`
create policy rodm_ro_select on product_snapshots for select to rodm_ro
  using (workspace_id = '${WS_A}'::uuid);
create policy rodm_ro_select on domestic_product_links for select to rodm_ro
  using (exists (select 1 from product_snapshots s
                  where s.id = domestic_product_links.snapshot_id
                    and s.workspace_id = '${WS_A}'::uuid));
create policy rodm_ro_select on price_observations for select to rodm_ro
  using (exists (select 1 from product_snapshots s
                  where s.id = price_observations.snapshot_id
                    and s.workspace_id = '${WS_A}'::uuid));
-- 🔴 등록부는 workspace 에 매여 있지 않다(전역 카탈로그) ⟹ 좁힐 축이 없다
create policy rodm_ro_select on domestic_price_sources for select to rodm_ro using (true);
`);
const sB = await asRole(counts);
console.log("[B ] workspace 한정:", JSON.stringify(sB));
ok("B — 스냅샷 2건만(WS_A) · NULL workspace 와 WS_B 는 제외",
   sB.product_snapshots === 2, `${sB.product_snapshots}`);
ok("B — 자식도 2건만(서브쿼리 범위가 부모와 일치한다)",
   sB.domestic_product_links === 2 && sB.price_observations === 2,
   `links ${sB.domestic_product_links} obs ${sB.price_observations}`);
const bQ9 = await asRole(async () => (await db.query(
  `select count(*) FILTER (WHERE not exists (select 1 from product_snapshots s where s.id = l.snapshot_id)) AS dangling
   from domestic_product_links l`)).rows[0]);
ok("🔴🔴 B — **Q9 의 dangling 이 «0» 으로 보인다** — 정책이 그 행을 먼저 지운다 ⟹ 고아 측정이 불가능해진다",
   Number(bQ9.dangling) === 0, `${bQ9.dangling} (A 에서는 1)`);
/** 🔴 재귀 위험 — 자식 정책의 서브쿼리가 부모 정책에 «또» 걸리는가 */
const bRecurse = await asRole(async () => (await db.query(
  `select count(*) AS n from domestic_product_links l
    join product_snapshots s on s.id = l.snapshot_id`)).rows[0]);
ok("B — 자식↔부모 조인이 **무한 재귀 없이** 돈다(정책이 서로를 부르지 않는다)",
   Number(bRecurse.n) === 2, `${bRecurse.n}`);
const plan = await asRole(async () => (await db.query(
  `explain (costs off) select count(*) from domestic_product_links`)).rows.map((r) => r["QUERY PLAN"]).join(" | "));
console.log("[B ] 계획:", plan.slice(0, 180));
/**
 * 🔵 실측 계획 — `Seq Scan on domestic_product_links` + `hashed SubPlan exists_to_any_1`.
 * 🟢 즉 정책 서브쿼리는 **한 번 해시** 되고 행마다 재실행되지 않는다 ⟹ 성능 우려가
 *    예상보다 **낮다**. 🔴 외부 표가 Seq Scan 인 것은 집계 질의라 당연하다(정책 탓이 아니다).
 */
ok("B — 정책 서브쿼리가 **한 번 해시** 된다(`hashed SubPlan`) — 행마다 재실행되지 않는다",
   /hashed SubPlan/i.test(plan), plan.slice(0, 120));

/* ── 쓰기·범위 밖 — 전부 막혀야 한다 ── */
const writeDenied = [];
for (const [label, sql] of [
  ["INSERT snapshots", `insert into product_snapshots (title, workspace) values ('x','{}'::jsonb)`],
  ["UPDATE links", `update domestic_product_links set verified = true`],
  ["DELETE obs", `delete from price_observations`],
  ["INSERT sources", `insert into domestic_price_sources (domain) values ('z.com')`],
  ["SELECT 범위 밖(workspaces)", `select count(*) from workspaces`],
  ["CREATE TABLE", `create table nope (id int)`],
]) {
  let denied = false;
  await asRole(async () => { try { await db.exec(sql); } catch { denied = true; } });
  writeDenied.push([label, denied]);
}
for (const [label, denied] of writeDenied) ok(`🟢 차단 — ${label}`, denied, denied ? "" : "통과했다");

/* ── 상속 — 이 역할이 다른 계정에 번지는가 ── */
const members = await db.query(
  `select count(*) AS n from pg_auth_members m join pg_roles r on r.oid = m.roleid where r.rolname = 'rodm_ro'`);
ok("🔵 상속 — `rodm_ro` 를 부여받은 역할 0(아무 계정도 상속하지 않는다)",
   Number(members.rows[0].n) === 0, `${members.rows[0].n}`);
const attrs = (await db.query(
  `select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolinherit, rolreplication, rolconnlimit,
          rolvaliduntil is not null AS has_expiry
     from pg_roles where rolname='rodm_ro'`)).rows[0];
console.log("[role] 속성:", JSON.stringify(attrs));
ok("🔵 역할 속성 — super/bypassrls/createrole/createdb/replication 전부 false · 만료 있음",
   !attrs.rolsuper && !attrs.rolbypassrls && !attrs.rolcreaterole && !attrs.rolcreatedb &&
   !attrs.rolreplication && attrs.has_expiry, JSON.stringify(attrs));

console.log("\n──────── 단언 ────────");
let fails = 0;
for (const [st, l, d] of checks) { if (st !== "PASS") fails += 1; console.log(`${st}  ${l}${d ? `  [${d}]` : ""}`); }
console.log(`\n요약 — 단언 실패 ${fails} / ${checks.length}`);
process.exit(fails > 0 ? 1 : 0);
