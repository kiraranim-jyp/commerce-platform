/**
 * ════════════════════════════════════════════════════════════════════════════
 * V6 PART 3-A — domestic_product_links **근거축 복원 가능성** 읽기 전용 조사
 * ════════════════════════════════════════════════════════════════════════════
 * 실행   cd <주 체크아웃>/packages/database
 *        PG_DIR=<pg 설치 경로> OUT=<산출 파일 절대경로> \
 *          node --env-file=.env <이 파일의 절대경로>
 *
 * 🔴 RODM-03 의 승인된 읽기 전용 6조건을 그대로 적용한다(새 방식 0):
 *   ① 연결 직후 `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`
 *   ② 질의마다 `SHOW transaction_read_only` 확인 · `on` 아니면 중단
 *   ③ 이름 허용목록(V6-Q1…V6-Q5) 밖은 실행하지 않는다
 *   ④ COMMIT 을 **보내지 않는다**(항상 ROLLBACK)
 *   ⑤ 자격증명·연결문자열을 로그·산출물에 남기지 않는다
 *   ⑥ 주 체크아웃의 소스·env 를 **수정하지 않는다**(쓰기는 OUT 뿐)
 * 🔴 schema 변경 0 · migration 0 · 운영 DB 쓰기 0 · 소급 수정 0.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve, isAbsolute } from "node:path";

const PG_DIR = process.env.PG_DIR;
const OUT = process.env.OUT;
if (!PG_DIR || !OUT || !isAbsolute(OUT)) {
  console.log("🔴 PG_DIR 와 절대경로 OUT 이 필요하다");
  process.exit(2);
}
const pg = (await import(pathToFileURL(resolve(PG_DIR, "node_modules/pg/lib/index.js")).href)).default;
const scrub = (s) => String(s).replace(/postgres(?:ql)?:\/\/[^\s"'`]*/gi, "<연결문자열 가림>");
const log = (s) => console.log(scrub(s));

/** ③ 허용목록 — SELECT 전용. */
const QUERIES = {
  "V6-Q1": `select coalesce(match_truth,'(null)') as match_truth, verified, status, count(*)::int as n
              from domestic_product_links group by 1,2,3 order by 4 desc`,
  "V6-Q2": `select coalesce(match_truth,'(null)') as match_truth, count(*)::int as n,
                   count(matched_model_name)::int as with_matched_code,
                   count(matched_color)::int as with_color,
                   count(cross_seller_verdict)::int as with_cross_verdict
              from domestic_product_links group by 1 order by 2 desc`,
  "V6-Q3": `select coalesce(l.match_truth,'(null)') as match_truth, l.verified,
                   count(distinct l.id)::int as links, count(o.id)::int as kr_observations
              from domestic_product_links l
              join price_observations o
                on o.snapshot_id = l.snapshot_id and o.source_ref_id = l.source_id
             where o.source = 'DOMESTIC_SHOP' and o.price_krw is not null
             group by 1,2 order by 4 desc`,
  "V6-Q4": `select coalesce(r.human_verdict,'(none)') as human_verdict, count(*)::int as n
              from domestic_product_links l
              join candidate_reviews r
                on r.snapshot_id = l.snapshot_id and r.candidate_url = l.external_url
             group by 1 order by 2 desc`,
  "V6-Q5": `select coalesce(cross_seller_verdict,'(null)') as cross_seller_verdict,
                   count(*)::int as n
              from domestic_product_links where match_truth = 'TEXT_CONFIRMED'
             group by 1 order by 2 desc`,
};
for (const [name, sql] of Object.entries(QUERIES)) {
  if (!/^\s*(select|with)\b/i.test(sql)) throw new Error(`🔴 SELECT 아님: ${name}`);
  for (const kw of ["insert", "update", "delete", "truncate", "grant", "revoke", "merge", "copy", "commit", "begin"]) {
    if (new RegExp(`\b${kw}\b`, "i").test(sql)) throw new Error(`🔴 금지 어휘(${kw}) in ${name}`);
  }
  for (const kw of ["create", "alter", "drop", "set"]) {
    if (new RegExp(`\b${kw}\s+\w`, "i").test(sql)) throw new Error(`🔴 금지 구문(${kw}) in ${name}`);
  }
}

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) { log("🔴 DIRECT_URL·DATABASE_URL 둘 다 없다"); process.exit(2); }
const out = { at: new Date().toISOString(), connection: process.env.DIRECT_URL ? "DIRECT_URL" : "DATABASE_URL", gate: {}, queries: {} };
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, statement_timeout: 120000 });
let code = 0;
try {
  await client.connect();
  await client.query("set session characteristics as transaction read only");
  const ro0 = (await client.query("show transaction_read_only")).rows[0].transaction_read_only;
  out.gate.sessionReadOnly = ro0;
  log(`[ro] 세션 transaction_read_only = ${ro0}`);
  if (ro0 !== "on") { log("🔴🔴 중단 — 세션이 읽기 전용이 아니다"); process.exit(3); }

  for (const [name, sql] of Object.entries(QUERIES)) {
    await client.query("begin read only");
    try {
      const ro = (await client.query("show transaction_read_only")).rows[0].transaction_read_only;
      if (ro !== "on") throw new Error(`🔴 트랜잭션이 읽기 전용이 아니다(${ro})`);
      const r = await client.query(sql);
      out.queries[name] = r.rows;
      log(`\n=== ${name} (${r.rows.length} rows) ===`);
      for (const row of r.rows) log("  " + JSON.stringify(row));
    } catch (e) {
      out.queries[name] = { error: scrub(e instanceof Error ? e.message : String(e)) };
      log(`🔴 ${name} 실패: ${scrub(e instanceof Error ? e.message : String(e))}`);
      code = 1;
    } finally {
      await client.query("rollback");
    }
  }
} catch (e) {
  log(`🔴 연결/세션 실패: ${scrub(e instanceof Error ? e.message : String(e))}`);
  out.gate.error = scrub(e instanceof Error ? e.message : String(e));
  code = 1;
} finally {
  await client.end().catch(() => {});
  writeFileSync(OUT, JSON.stringify(out, null, 2), "utf8");
  log(`\n[out] ${OUT}`);
}
process.exit(code);
