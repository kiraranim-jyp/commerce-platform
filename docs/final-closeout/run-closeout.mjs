#!/usr/bin/env node
/**
 * TTAEJYO FINAL CLOSEOUT — migration 085·086·087 원샷 실행기
 *
 * 🔴 RUNBOOK.md 의 절차를 «그대로» 코드로 옮긴 것이다. 새 SQL 은 없다 —
 *    점검 SQL 은 이 폴더의 00/10/11/12 파일을, migration 은
 *    packages/database/prisma/migrations_manual/085·086·087 을 git 에서 읽어 그대로 보낸다.
 * 🔴 psql/pg_dump 가 없는 Windows PC 에서도 돌게 Node + `pg` 만 쓴다.
 *    (pg_dump 는 운영 서버 17.6 보다 낮은 버전이면 실패하므로 백업은 JSONL 로 한다.)
 *
 * 실행 위치: 저장소 루트(공식 PC 작업 폴더). checkout/reset/stash 없이 동작한다.
 *
 *   node run-closeout.mjs precheck      읽기 전용 사전 점검만(변경 0)
 *   node run-closeout.mjs apply         사전 점검 → 백업 → 085 → 086 → 087 → 단계별·전체 검증
 *   node run-closeout.mjs verify-save   (CEO 화면 확인 뒤) candidate_sizes·stock_evidence 저장 확인(읽기 전용)
 *
 * 옵션
 *   --env-file <path>   DATABASE_URL 이 든 기존 파일. 생략하면 아래 순서로 찾는다:
 *                       packages/database/.env · scripts/.env · apps/admin/.env.local · .env
 *   --doc-ref <ref>     점검 SQL 을 읽을 git ref (기본: 이 파일이 들어 있는 브랜치 원격 ref)
 *   --mig-ref <ref>     migration 을 읽을 git ref (기본: origin/main)
 *   --out <dir>         백업·보고서 폴더(기본: OS 임시폴더/ttaejyo-closeout-<시각> · 저장소 밖)
 *   --origin-code <c>   verify-save 를 특정 원상품 품번으로 좁힌다
 *   PG_CLIENT=<경로>    `pg` 모듈 위치(저장소에 pg 가 없다). 예: npm i pg --prefix C:\tmp\pgc
 *                       → PG_CLIENT=C:\tmp\pgc\node_modules\pg
 *
 * 🔴 연결 문자열은 출력·저장하지 않는다(호스트·DB 이름만 표시).
 * 종료코드: 0 PASS · 1 STOP/FAIL(그 단계에서 멈춘다) · 2 실행 환경 문제
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, createWriteStream } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const argv = process.argv.slice(2);
const mode = argv[0];
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
if (!["precheck", "apply", "verify-save"].includes(mode)) {
  console.log("사용법: node run-closeout.mjs <precheck|apply|verify-save> [--env-file p] [--out d]");
  process.exit(2);
}

const scrub = (s) => String(s).replace(/postgres(?:ql)?:\/\/[^\s"'`]*/gi, "<연결문자열 가림>");
const log = (s = "") => console.log(scrub(s));
const report = { mode, startedAt: new Date().toISOString(), steps: [], verdict: null };
let OUT = null;
function step(name, status, detail = {}) {
  report.steps.push({ name, status, ...detail });
  log(`${status === "PASS" ? "🟢" : status === "SKIP" ? "⚪" : status === "INFO" ? "🔹" : "🔴"} [${name}] ${status}${detail.note ? " — " + detail.note : ""}`);
}
function finish(verdict, code) {
  report.verdict = verdict;
  report.finishedAt = new Date().toISOString();
  if (OUT) writeFileSync(join(OUT, `report-${mode}.json`), JSON.stringify(report, null, 2));
  log(`\n최종: ${verdict}${OUT ? `  (보고서 ${join(OUT, `report-${mode}.json`)})` : ""}`);
  process.exit(code);
}

/* ── pg 모듈 ── */
const require_ = createRequire(join(process.cwd(), "noop.js"));
let pg;
try { pg = process.env.PG_CLIENT ? require_(resolve(process.env.PG_CLIENT)) : require_("pg"); }
catch { log("🔴 `pg` 모듈이 없다. 저장소 밖에 설치: npm i pg --prefix <임시폴더> 후 PG_CLIENT=<임시폴더>/node_modules/pg"); process.exit(2); }

/* ── 기존 env 파일에서 연결 문자열 읽기(새로 만들지 않는다) ── */
function readUrl() {
  const cands = opt("--env-file") ? [opt("--env-file")] : ["packages/database/.env", "scripts/.env", "apps/admin/.env.local", ".env"];
  for (const f of cands) {
    if (!existsSync(f)) continue;
    const kv = {};
    for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?(DIRECT_URL|DATABASE_URL)\s*=\s*(.*)\s*$/);
      if (m) kv[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    const key = kv.DIRECT_URL ? "DIRECT_URL" : kv.DATABASE_URL ? "DATABASE_URL" : null;
    if (key) return { file: f, key, url: kv[key] };
  }
  return null;
}

/* ── git 에서 실행 자료 읽기(checkout 0) ── */
function git(args) { return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }); }
try { git(["rev-parse", "--show-toplevel"]); } catch { log("🔴 저장소 루트(공식 PC 작업 폴더)에서 실행해야 한다"); process.exit(2); }
let DOC_REF = opt("--doc-ref");
if (!DOC_REF) {
  for (const r of ["origin/claude/admiring-cori-yqpd00", "origin/claude/tender-goodall-fe18pb", "HEAD"]) {
    try { git(["cat-file", "-e", `${r}:docs/final-closeout/00-precheck.sql`]); DOC_REF = r; break; } catch {}
  }
}
const MIG_REF = opt("--mig-ref") ?? "origin/main";
const MIG_DIR = "packages/database/prisma/migrations_manual";
const MIGS = {
  "085": `${MIG_DIR}/085_domestic_product_links_aggregation_basis_axis_score.sql`,
  "086": `${MIG_DIR}/086_candidate_reviews_sizes.sql`,
  "087": `${MIG_DIR}/087_candidate_reviews_stock_evidence.sql`,
};
const POST = { "085": "10-postcheck-085.sql", "086": "11-postcheck-086.sql", "087": "12-postcheck-087.sql" };
const doc = (f) => git(["show", `${DOC_REF}:docs/final-closeout/${f}`]);

/* 다중 문장 결과에서 SELECT 결과만 순서대로 */
async function selects(client, sql) {
  const r = await client.query(sql);
  return (Array.isArray(r) ? r : [r]).filter((x) => x.command === "SELECT").map((x) => x.rows);
}

const conn = readUrl();
if (!conn) { log("🔴 공식 DATABASE_URL 파일을 찾지 못했다(새로 만들지 않는다) — CLOSEOUT BLOCKED"); process.exit(2); }
const u = new URL(conn.url);
const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname);
log(`[연결] ${conn.file} 의 ${conn.key} → host ${u.hostname} · db ${u.pathname.slice(1) || "(기본)"}`);
log(`[자료] 점검 SQL ref ${DOC_REF} · migration ref ${MIG_REF}`);
report.target = { envFile: conn.file, key: conn.key, host: u.hostname, db: u.pathname.slice(1), docRef: DOC_REF, migRef: MIG_REF };

OUT = resolve(opt("--out") ?? join(tmpdir(), `ttaejyo-closeout-${new Date().toISOString().replace(/[:.]/g, "-")}`));
mkdirSync(OUT, { recursive: true });

const client = new pg.Client({ connectionString: conn.url, ssl: local ? false : { rejectUnauthorized: false }, statement_timeout: 300000 });
const notices = [];
client.on("notice", (n) => notices.push(n.message));

try {
  await client.connect();
} catch (e) { log(`🔴 DB 연결 실패: ${scrub(e.message)} — CLOSEOUT BLOCKED`); finish("CLOSEOUT BLOCKED", 2); }

/* ═════ 사전 점검(RUNBOOK §0) ═════ */
async function precheck() {
  let info, cons, exist, counts, axis;
  try { [info, cons, exist, counts, axis] = await selects(client, doc("00-precheck.sql")); }
  catch (e) {
    try { await client.query("rollback"); } catch {}
    step("사전 점검", "STOP", { note: `${scrub(e.message)} — 사전 점검 SQL 이 실패했다(084 미적용 등). 아무것도 바꾸지 않았다` });
    finish("CLOSEOUT FAIL", 1);
  }
  const i = info[0], c = counts[0], e = exist[0];
  log(`[대상] db ${i.db} · user ${i.db_user} · PostgreSQL ${i.pg_version} · ${new Date(i.checked_at).toISOString()}`);
  if (cons.length !== 1) { step("사전 점검", "STOP", { note: "084 제약(domestic_product_links_aggregation_basis_check)이 없다 — 085 를 적용할 수 없다" }); finish("CLOSEOUT FAIL", 1); }
  const state = {
    "085": cons[0].axis_score_allowed === true,
    "086": e.has_candidate_sizes && e.has_sizes_check,
    "087": e.has_stock_evidence && e.has_stock_check,
  };
  const pre = {
    dpl: Number(c.domestic_product_links_rows), dplNull: Number(c.dpl_basis_null), cr: Number(c.candidate_reviews_rows),
    axis: Number(axis[0].axis_score_rows), applied: state, columns: e,
  };
  if (!state["085"] && pre.axis !== 0) { step("사전 점검", "STOP", { note: `085 미적용인데 AXIS_SCORE 행 ${pre.axis}` }); finish("CLOSEOUT FAIL", 1); }
  step("사전 점검", "PASS", { note: `행 수 dpl ${pre.dpl}(basis null ${pre.dplNull}) · candidate_reviews ${pre.cr} · 적용 상태 085=${state["085"]} 086=${state["086"]} 087=${state["087"]}`, pre, db: i });
  return pre;
}

/* ═════ 백업(RUNBOOK §1 — JSONL) ═════ */
async function backup(pre) {
  const out = {};
  for (const [t, expect] of [["candidate_reviews", pre.cr], ["domestic_product_links", pre.dpl]]) {
    const file = join(OUT, `backup-${t}.jsonl`);
    const r = await client.query(`select row_to_json(x)::text as j from ${t} x`);
    const ws = createWriteStream(file);
    for (const row of r.rows) ws.write(row.j + "\n");
    await new Promise((res) => ws.end(res));
    const lines = r.rows.length, bytes = statSync(file).size;
    if (lines !== expect || (expect > 0 && bytes === 0)) { step(`백업 ${t}`, "STOP", { note: `행 ${lines} ≠ 사전 ${expect}` }); finish("CLOSEOUT FAIL", 1); }
    out[t] = { file, rows: lines, bytes };
  }
  const schema = await client.query(`select c.conrelid::regclass::text as tbl, c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c where c.conrelid in ('candidate_reviews'::regclass, 'domestic_product_links'::regclass) order by 1,2`);
  writeFileSync(join(OUT, "backup-constraints.json"), JSON.stringify(schema.rows, null, 2));
  step("백업", "PASS", { note: `${OUT} · candidate_reviews ${out.candidate_reviews.rows}행 · domestic_product_links ${out.domestic_product_links.rows}행 · 제약 ${schema.rowCount}개`, backup: out });
}

/* ═════ 사후 점검(RUNBOOK §2 표의 기대값) ═════ */
async function postcheck(id, pre, fresh) {
  const rs = await selects(client, doc(POST[id]));
  const bad = [];
  if (id === "085") {
    const [k, n] = [rs[0][0], rs[1][0]];
    if (!k?.axis_score_allowed) bad.push("axis_score_allowed≠t");
    if (!k?.existing_five_kept) bad.push("existing_five_kept≠t");
    if (Number(n.domestic_product_links_rows) !== pre.dpl) bad.push(`dpl 행 ${n.domestic_product_links_rows}≠${pre.dpl}`);
    if (Number(n.dpl_basis_null) !== pre.dplNull) bad.push(`basis null ${n.dpl_basis_null}≠${pre.dplNull}`);
  } else if (id === "086") {
    const [col, chk, n] = [rs[0][0], rs[1][0], rs[2][0]];
    if (col?.data_type !== "jsonb" || col?.is_nullable !== "YES") bad.push("candidate_sizes jsonb·nullable 아님");
    if (!chk?.sizes_check) bad.push("candidate_reviews_sizes_is_array 없음");
    if (Number(n.candidate_reviews_rows) !== pre.cr) bad.push(`행 ${n.candidate_reviews_rows}≠${pre.cr}`);
    if (fresh && Number(n.rows_with_sizes) !== 0) bad.push(`rows_with_sizes ${n.rows_with_sizes}≠0`);
  } else {
    const [col, chk, n] = [rs[0][0], rs[1][0], rs[2][0]];
    if (col?.data_type !== "jsonb" || col?.is_nullable !== "YES") bad.push("stock_evidence jsonb·nullable 아님");
    if (!chk?.schema_key_required) bad.push("schema 1 조건 없음");
    if (Number(n.candidate_reviews_rows) !== pre.cr) bad.push(`행 ${n.candidate_reviews_rows}≠${pre.cr}`);
    if (fresh && Number(n.rows_with_stock) !== 0) bad.push(`rows_with_stock ${n.rows_with_stock}≠0`);
  }
  return { ok: bad.length === 0, bad, rows: rs };
}

async function apply() {
  const pre = await precheck();
  await backup(pre);
  for (const id of ["085", "086", "087"]) {
    const fresh = !pre.applied[id];
    if (fresh) {
      notices.length = 0;
      const sql = git(["show", `${MIG_REF}:${MIGS[id]}`]);
      try { await client.query(sql); }
      catch (e) {
        try { await client.query("rollback"); } catch {}
        step(`migration ${id} 적용`, "FAIL", { note: scrub(e.message) + " — 이 파일은 begin/commit 한 묶음이라 실패 시 변경이 남지 않는다. 다음 단계로 가지 않는다" });
        finish("CLOSEOUT FAIL", 1);
      }
      step(`migration ${id} 적용`, "PASS", { note: notices.length ? `NOTICE ${notices.length}건: ${notices.join(" | ")}` : "NOTICE 0", notices: [...notices] });
    } else {
      step(`migration ${id} 적용`, "SKIP", { note: "사전 점검에서 이미 적용된 상태 확인 — 실행하지 않았다" });
    }
    const pc = await postcheck(id, pre, fresh);
    if (!pc.ok) { step(`검증 ${id}`, "FAIL", { note: pc.bad.join(" · "), rows: pc.rows }); finish("CLOSEOUT FAIL", 1); }
    step(`검증 ${id}`, "PASS", { rows: pc.rows });
  }
  /* 전체 검증 — 세 사후 점검 재실행 + 행 수 불변 */
  for (const id of ["085", "086", "087"]) {
    const pc = await postcheck(id, pre, !pre.applied[id]);
    if (!pc.ok) { step("전체 검증", "FAIL", { note: `${id}: ${pc.bad.join(" · ")}` }); finish("CLOSEOUT FAIL", 1); }
  }
  step("전체 검증", "PASS", { note: "085·086·087 스키마·제약·행 수 불변 확인" });
  log("\n다음: CEO 가 /pipeline 에서 해외 동일상품이 있는 상품을 「새 분석」 → 이탈 → 재진입 1회.");
  log("      그 뒤 CTO 가: node run-closeout.mjs verify-save [--origin-code <품번>]");
  finish("MIGRATION PASS — 저장·재진입 확인 대기", 0);
}

/* ═════ 저장 검증(읽기 전용 · RUNBOOK §3) ═════ */
async function verifySave() {
  await client.query("set session characteristics as transaction read only");
  await client.query("begin");
  const ro = await client.query("show transaction_read_only");
  if (ro.rows[0].transaction_read_only !== "on") { step("읽기 전용", "STOP"); finish("CLOSEOUT FAIL", 1); }
  const code = opt("--origin-code");
  const where = code ? "where origin_code = $1" : "";
  const params = code ? [code] : [];
  const cnt = (await client.query(`select count(*) total, count(candidate_sizes) sizes, count(stock_evidence) stock from candidate_reviews ${where}`, params)).rows[0];
  const invalid = (await client.query(`select
      count(*) filter (where candidate_sizes is not null and (jsonb_typeof(candidate_sizes) <> 'array'
        or exists (select 1 from jsonb_array_elements(candidate_sizes) e where jsonb_typeof(e) <> 'string'))) as bad_sizes,
      count(*) filter (where stock_evidence is not null and (stock_evidence->>'schema' <> '1'
        or jsonb_typeof(stock_evidence->'latest') <> 'object'
        or (stock_evidence->'lastSuccess' is not null and jsonb_typeof(stock_evidence->'lastSuccess') <> 'null'
            and stock_evidence->'lastSuccess'->>'outcome' <> 'OK'))) as bad_stock
    from candidate_reviews ${where}`, params)).rows[0];
  const recent = (await client.query(`select origin_code, candidate_domain, last_seen_at,
      jsonb_array_length(candidate_sizes) as n_sizes,
      stock_evidence->'latest'->>'outcome' as latest_outcome,
      stock_evidence->'latest'->>'observedAt' as latest_at,
      stock_evidence->'lastSuccess'->>'outcome' as last_success_outcome
    from candidate_reviews ${where ? where + " and" : "where"} (candidate_sizes is not null or stock_evidence is not null)
    order by last_seen_at desc limit 15`, params)).rows;
  await client.query("rollback");
  log(`[저장] 대상 ${code ?? "전체"} · 행 ${cnt.total} · candidate_sizes ${cnt.sizes} · stock_evidence ${cnt.stock}`);
  for (const r of recent) log(`   ${r.origin_code ?? "-"} · ${r.candidate_domain ?? "-"} · 사이즈 ${r.n_sizes ?? "-"} · 재고 latest ${r.latest_outcome ?? "-"}(${r.latest_at ?? "-"}) · lastSuccess ${r.last_success_outcome ?? "-"}`);
  const detail = { counts: cnt, invalid, recent };
  if (Number(invalid.bad_sizes) || Number(invalid.bad_stock)) { step("저장 구조", "FAIL", { note: `형식 위반 사이즈 ${invalid.bad_sizes} · 재고 ${invalid.bad_stock}`, ...detail }); finish("CLOSEOUT FAIL", 1); }
  step("저장 구조", "PASS", { note: "사이즈=문자열 배열 · 재고=schema 1 + latest 객체 + lastSuccess(OK 또는 없음)", ...detail });
  const sizesOk = Number(cnt.sizes) > 0, stockOk = Number(cnt.stock) > 0;
  step("candidate_sizes 저장", sizesOk ? "PASS" : "FAIL", { note: `${cnt.sizes}행` });
  step("stock_evidence 저장", stockOk ? "PASS" : "FAIL", { note: `${cnt.stock}행${stockOk ? "" : " — 재고 probe 대상(Shopify) 후보가 없던 분석이면 0 일 수 있다. 다른 상품으로 1회 더"}` });
  if (sizesOk && stockOk) finish("DB 저장 PASS — CEO 재진입 복원 확인과 대조하면 CLOSEOUT PASS", 0);
  finish("저장 미확인 — 분석 대상 상품을 바꿔 다시 확인", 1);
}

try {
  if (mode === "precheck") {
    await client.query("set session characteristics as transaction read only");
    await precheck();
    finish("사전 점검 PASS(변경 0)", 0);
  } else if (mode === "apply") await apply();
  else await verifySave();
} catch (e) {
  step("실행", "FAIL", { note: scrub(e.message) });
  finish("CLOSEOUT FAIL", 1);
} finally {
  try { await client.end(); } catch {}
}
