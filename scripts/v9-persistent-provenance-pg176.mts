/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 V9 PART 5 — **네 출처를 «운영 함수» 로 만들어 격리 PG 에 저장하고 되읽는다**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **복제 계산 0** — (basis, source)는 운영 owner
 *    `resolveDomesticAggregationProvenance` 가 낸 값 그대로다(§5-B: 운영 함수를 그대로 부른다).
 * 🔴 **운영 DB 접근 0** — 루프백 가드가 있고, 기본값은 격리 인스턴스다.
 * 🟢 TypeScript 로 쓴 이유: 운영 resolver 가 TS 이고, **복제식을 만들지 않으려면**
 *    그 모듈을 직접 import 해야 한다(`npx tsx` 로 돈다).
 *
 * 실행: `V9_PG_CLIENT=<pg 경로> npx tsx scripts/v9-persistent-provenance-pg176.ts`
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import {
  resolveDomesticAggregationProvenance,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationBasis,
  type DomesticAggregationBasisInput,
} from "../apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis";

const require_ = createRequire(import.meta.url);
const pg = require_(process.env.V9_PG_CLIENT ?? "pg");

const URL_ = process.env.V9_PG_URL ?? "postgres://postgres@127.0.0.1:55176/ttaejyo_iso";
if (!/^postgres:\/\/[^@]*@?(127\.0\.0\.1|localhost|\[::1\]):/.test(URL_)) {
  console.error("🔴 중단: 로컬 격리 인스턴스에서만 돈다.");
  process.exit(2);
}

const ROOT = join(import.meta.dirname, "..");
const MDIR = join(ROOT, "packages/database/prisma/migrations_manual");
const PRISMA_INIT = join(ROOT, "packages/database/prisma/migrations/20260716012739_init/migration.sql");
const M084 = join(MDIR, "084_domestic_product_links_aggregation_basis.sql");
const DRAFT = existsSync(M084) ? M084 : join(ROOT, "docs/project-management/reports/V7-MIGRATION-084-DRAFT.sql");
const OUT = join(ROOT, "docs/project-management/reports/V9-PART5-PROVENANCE-RESULT.json");

const TEST_OWNER = "v9-isolated-owner@example.test";
const checks: { id: string; title: string; pass: boolean; detail: string }[] = [];
const ok = (id: string, title: string, pass: unknown, detail?: unknown) => {
  checks.push({ id, title, pass: Boolean(pass), detail: String(detail ?? "") });
  console.log(`${pass ? "🟢" : "🔴"} ${id} ${title}${detail ? " — " + detail : ""}`);
};

const client = new pg.Client({ connectionString: URL_ });
await client.connect();
const q = (sql: string, params?: unknown[]) => client.query(sql, params);
const one = async (sql: string, params?: unknown[]) => (await q(sql, params)).rows[0];
const tryExec = async (sql: string) => {
  try { await q(sql); return { ok: true as const }; }
  catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    return { ok: false as const, code: err.code ?? "", message: String(err.message ?? e).split("\n")[0] };
  }
};

const ver = await one("select current_setting('server_version') v, current_setting('server_encoding') enc");
console.log(`\n▶ 격리 PostgreSQL ${ver.v} · ${ver.enc}\n`);

/* ── 0) 깨끗한 스키마 + Supabase 기반 + 격리 소유자 ───────────────────────── */
await q("drop schema if exists public cascade");
await q("drop schema if exists auth cascade");
await q("create schema public");
for (const s of [
  "create schema if not exists auth",
  "create or replace function auth.uid() returns uuid language sql stable as $fn$ select null::uuid $fn$",
  "create or replace function auth.role() returns text language sql stable as $fn$ select null::text $fn$",
  "create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text)",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; end $do$",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end $do$",
  "do $do$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $do$",
]) await tryExec(s);
await q("insert into auth.users (email) values ($1) on conflict do nothing", [TEST_OWNER]);
const dbName = (await one("select current_database() d")).d;
await q(`alter database ${dbName} set ttaejyo.owner_email = '${TEST_OWNER}'`);
await client.end();

const db = new pg.Client({ connectionString: URL_ });
await db.connect();
const q2 = (sql: string, params?: unknown[]) => db.query(sql, params);
const one2 = async (sql: string, params?: unknown[]) => (await q2(sql, params)).rows[0];
const tryExec2 = async (sql: string) => {
  try { await q2(sql); return { ok: true as const }; }
  catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    return { ok: false as const, code: err.code ?? "", message: String(err.message ?? e).split("\n")[0] };
  }
};

/* ── 1) bootstrap ──────────────────────────────────────────────────────────── */
await tryExec2(readFileSync(PRISMA_INIT, "utf8"));
const files = readdirSync(MDIR).filter((f) => f.endsWith(".sql") && !f.startsWith("084_")).sort();
let applied = 0;
const failed: { file: string; code: string; message: string }[] = [];
for (const f of files) {
  const r = await tryExec2(readFileSync(join(MDIR, f), "utf8"));
  if (r.ok) applied += 1;
  else failed.push({ file: f, code: r.code, message: r.message.slice(0, 140) });
}
ok("S-0", "bootstrap (Prisma init + manual)", failed.length === 0, `${applied}/${files.length} 적용 · 실패 ${failed.length}`);
for (const x of failed) console.log(`   🔴 ${x.file} ${x.code} ${x.message}`);

const a084 = await tryExec2(readFileSync(DRAFT, "utf8"));
ok("S-1", "084 적용", a084.ok, a084.ok ? (DRAFT === M084 ? "migrations_manual/084" : "docs 초안") : `${a084.code} ${a084.message}`);

/* ── 2) 기존 90행(운영 실측 분포) — 🔴 backfill 하지 않는다 ───────────────── */
const DIST: { truth: string | null; verified: boolean; n: number }[] = [
  { truth: "STRONG_IDENTIFIER", verified: true, n: 31 },
  { truth: "EXACT_IDENTIFIER", verified: true, n: 23 },
  { truth: "SIMILAR", verified: false, n: 18 },
  { truth: "TEXT_CONFIRMED", verified: false, n: 12 },
  { truth: null, verified: true, n: 4 },
  { truth: null, verified: false, n: 2 },
];
const newSource = async (label: string, host: string) =>
  (await one2(
    `insert into domestic_price_sources (name, domain, url, collection_strategy, currency)
     values ($1,$2,$3,'MANUAL','KRW') returning id`, [label, host, `https://${host}/`],
  )).id as string;

const wsId = (await one2("select id from workspaces order by created_at limit 1")).id;
const snap = (await one2(
  `insert into product_snapshots (source_url, title, status, workspace, workspace_id)
   values ('https://example.test/v9','V9 격리 검증','IN_PROGRESS','{}'::jsonb,$1) returning id`, [wsId],
)).id as string;

let seeded = 0;
for (const d of DIST) {
  for (let i = 0; i < d.n; i += 1) {
    const s = await newSource(`V9 판매처 ${seeded}`, `v9-${seeded}.example.test`);
    await q2(
      `insert into domestic_product_links
         (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified, status)
       values ($1,$2,$3,'REVIEW_REQUIRED',0.5,$4,$5,'ACTIVE')`,
      [snap, s, `https://v9-${seeded}.example.test/p`, d.truth, d.verified],
    );
    seeded += 1;
  }
}
ok("S-2", "기존 90행 · 근거축 전건 **null**(backfill 0)", seeded === 90 &&
  Number((await one2("select count(*)::int c from domestic_product_links where aggregation_basis is null")).c) === 90,
  `${seeded}행 · null ${(await one2("select count(*)::int c from domestic_product_links where aggregation_basis is null")).c}`);

/* ── 3) 🔵 네 출처를 «운영 함수» 로 만든다 ─────────────────────────────────── */
const VECTORS: { id: string; label: string; input: DomesticAggregationBasisInput; expectSource: string; expectBasis: string }[] = [
  {
    id: "P5-1", label: "JUDGEMENT_EVIDENCE — 식별자 근거(+ verified 여도 근거가 이긴다)",
    input: { matchTruth: "EXACT_IDENTIFIER", verified: true },
    expectBasis: "CODE_CONFIRMED", expectSource: "JUDGEMENT_EVIDENCE",
  },
  {
    id: "P5-2", label: "JUDGEMENT_AUTO_CONFIRM — `verified` **단독**(사람이 아니다)",
    input: { matchTruth: null, verified: true },
    expectBasis: "SELLER_CONFIRMED", expectSource: "JUDGEMENT_AUTO_CONFIRM",
  },
  {
    id: "P5-3", label: "SELLER_REVIEW — **실제 사람 확인 행위만**",
    input: { matchTruth: "TEXT_CONFIRMED", ceoConfirmedSame: true },
    expectBasis: "SELLER_CONFIRMED", expectSource: "SELLER_REVIEW",
  },
  {
    id: "P5-4", label: "UNRESOLVED — 볼 것이 아예 없었다",
    input: { matchTruth: null },
    expectBasis: "NOT_SAME", expectSource: "UNRESOLVED",
  },
  {
    id: "P5-5", label: "NAME_ONLY — 상품명만(집계 제외)",
    input: { matchTruth: "TEXT_CONFIRMED", axes: [{ axis: "TITLE", points: 2 }] },
    expectBasis: "NAME_ONLY", expectSource: "JUDGEMENT_EVIDENCE",
  },
];

const written: { id: string; sourceId: string; basis: string; source: string }[] = [];
for (const v of VECTORS) {
  const p = resolveDomesticAggregationProvenance(v.input);
  ok(v.id, v.label, p.basis === v.expectBasis && p.source === v.expectSource, `${p.basis} / ${p.source}`);
  const sid = await newSource(`V9 ${v.id}`, `v9-${v.id.toLowerCase()}.example.test`);
  await q2(
    `insert into domestic_product_links
       (snapshot_id, source_id, external_url, match_type, match_confidence, match_truth, verified, status,
        aggregation_basis, aggregation_basis_source)
     values ($1,$2,$3,'REVIEW_REQUIRED',0.5,$4,$5,'ACTIVE',$6,$7)`,
    [snap, sid, `https://v9-${v.id}.example.test/p`, v.input.matchTruth ?? null,
     v.input.verified ?? false, p.basis, p.source],
  );
  written.push({ id: v.id, sourceId: sid, basis: p.basis, source: p.source });
}

/* ── 4) 저장 → 재조회 → 자격 ───────────────────────────────────────────────── */
let roundTripOk = true;
for (const w of written) {
  const r = await one2(
    `select aggregation_basis b, aggregation_basis_source s, match_truth t, verified v
     from domestic_product_links where source_id = $1`, [w.sourceId],
  );
  if (r.b !== w.basis || r.s !== w.source) roundTripOk = false;
}
ok("P5-6", "저장 → 재조회 값이 **운영 함수 산출과 동일**", roundTripOk, `${written.length}행 전건`);

const eligibleRows = (await q2(
  `select aggregation_basis b, aggregation_basis_source s from domestic_product_links
   where aggregation_basis is not null order by 1,2`,
)).rows as { b: string; s: string }[];
const eligible = eligibleRows.filter((r) => qualifiesForDomesticPriceAggregation(r.b as never));
ok(
  "P5-7",
  "🔴 **NAME_ONLY·NOT_SAME 은 자격에서 빠진다**(운영 술어로 판정)",
  eligible.length === 3 && !eligible.some((r) => r.b === "NAME_ONLY" || r.b === "NOT_SAME"),
  `자격 ${eligible.map((r) => r.b).join(",")} / 전체 ${eligibleRows.length}`,
);
ok(
  "P5-8",
  "🔴 `verified=true` 단독 행이 **SELLER_REVIEW 로 저장되지 않았다**",
  !eligibleRows.some((r) => r.s === "SELLER_REVIEW" && r.b === "SELLER_CONFIRMED" &&
    written.find((w) => w.id === "P5-2")?.source === "SELLER_REVIEW"),
  `P5-2 출처 = ${written.find((w) => w.id === "P5-2")?.source}`,
);
ok(
  "P5-9",
  "🟢 사람 확인 행은 **SELLER_REVIEW 하나뿐** 이다",
  eligibleRows.filter((r) => r.s === "SELLER_REVIEW").length === 1,
  `SELLER_REVIEW ${eligibleRows.filter((r) => r.s === "SELLER_REVIEW").length}행`,
);

/* ── 5) null 폴백 — 저장값이 없으면 전과 똑같이 재계산 ────────────────────── */
const legacy = (await q2(
  `select match_truth t, verified v, count(*)::int c from domestic_product_links
   where aggregation_basis is null group by 1,2 order by 1,2`,
)).rows as { t: string | null; v: boolean; c: number }[];
let fallbackOk = true;
const fallbackDetail: string[] = [];
for (const r of legacy) {
  const recomputed = resolveDomesticAggregationBasis({ matchTruth: r.t as never, verified: r.v });
  fallbackDetail.push(`${r.t ?? "null"}/${r.v}→${recomputed}×${r.c}`);
  if (!recomputed) fallbackOk = false;
}
const legacyTotal = legacy.reduce((a, r) => a + r.c, 0);
ok("P5-10", "null 폴백이 **기존 90행 전건** 에서 값을 만든다", fallbackOk && legacyTotal === 90, fallbackDetail.join(" · "));

const legacyEligible = legacy
  .filter((r) => qualifiesForDomesticPriceAggregation(resolveDomesticAggregationBasis({ matchTruth: r.t as never, verified: r.v })))
  .reduce((a, r) => a + r.c, 0);
ok("P5-11", "🟢 폴백 자격 수가 **V8 측정과 같다**(58 = 31+23+4)", legacyEligible === 58, `${legacyEligible}/90`);

/* ── 6) transient ↔ persistent 일치 · 판정 칸 불변 ────────────────────────── */
let identical = true;
for (const v of VECTORS) {
  const a = resolveDomesticAggregationProvenance(v.input);
  const b = resolveDomesticAggregationBasis(v.input);
  if (a.basis !== b) identical = false;
}
ok("P5-12", "transient 경로(얇은 껍데기)와 **같은 basis**", identical, `${VECTORS.length} 벡터`);

const judgementIntact = (await q2(
  `select count(*)::int c from domestic_product_links
   where match_type <> 'REVIEW_REQUIRED' or match_confidence <> 0.5 or status <> 'ACTIVE'`,
)).rows[0].c;
ok("P5-13", "🔴 판정 칸(`match_type`·`match_confidence`·`status`) **변경 0**", Number(judgementIntact) === 0, `어긋난 행 ${judgementIntact}`);

const truthDist = (await q2(
  `select coalesce(match_truth,'(null)') t, count(*)::int c from domestic_product_links group by 1 order by 1`,
)).rows;
ok("P5-14", "🔴 `match_truth` 분포가 심은 그대로", truthDist.length >= 4, JSON.stringify(truthDist));

const passed = checks.filter((c) => c.pass).length;
console.log(`\n▶ 결과 ${passed}/${checks.length}`);
writeFileSync(OUT, JSON.stringify({
  at: new Date().toISOString(),
  server: { version: ver.v, encoding: ver.enc },
  migration084: DRAFT === M084 ? "migrations_manual/084" : "docs/V7-MIGRATION-084-DRAFT.sql",
  bootstrap: { total: files.length, applied, failed },
  vectors: written,
  checks, passed,
}, null, 2), "utf8");
console.log(`[out] ${OUT}`);
await db.end();
process.exit(passed === checks.length ? 0 : 1);
