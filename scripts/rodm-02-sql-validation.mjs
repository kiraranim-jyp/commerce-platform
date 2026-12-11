/**
 * ════════════════════════════════════════════════════════════════════════════
 * RODM-02 — 측정 SQL 을 «격리된 PostgreSQL» 에서 파싱·계획·실행 검증한다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **운영 DB 에 접속하지 않는다.** 이 하니스는 PGlite(Postgres 를 WASM 으로
 *    컴파일한 것)를 메모리에서 띄우고, 운영 migration 의 DDL 을 그대로 세운 뒤
 *    적대적 fixture 를 넣고 `docs/rodm-01-domestic-measurement.sql` 을 돌린다.
 *
 * 실행
 *   # 1) 격리 디렉터리에 PGlite 를 설치한다(레포 의존성은 바꾸지 않는다)
 *   mkdir -p <tmp>/pg && cd <tmp>/pg && npm init -y && npm i @electric-sql/pglite
 *   # 2) 그 설치 경로를 알려 주고 돌린다
 *   PGLITE_DIR=<tmp>/pg node scripts/rodm-02-sql-validation.mjs docs/rodm-01-domestic-measurement.sql
 *
 * 🔴 PGlite 의 Postgres 버전은 운영과 **다를 수 있다** — 출력 첫 줄에 적는다.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const entry = process.env.PGLITE_DIR
  ? pathToFileURL(resolve(process.env.PGLITE_DIR, "node_modules/@electric-sql/pglite/dist/index.js")).href
  : "@electric-sql/pglite";
const { PGlite } = await import(entry);

const SQL_PATH = process.argv[2] ?? "docs/rodm-01-domestic-measurement.sql";
const RAW = readFileSync(SQL_PATH, "utf8");

/** 🔴 주석을 벗긴 뒤 문장으로 쪼갠다 — 주석 안의 세미콜론에 속지 않기 위해서다. */
const STATEMENTS = RAW.replace(/--.*$/gm, "")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);

/** 🔴 질의 이름 — 주석 블록의 `-- Qn  측정 질문` 에서 순서대로 뽑는다. */
const NAMES = [...RAW.matchAll(/^--\s+(Q[0-9]+b?)\s+(?:측정 질문|🔴)/gm)].map((m) => m[1]);

const db = await new PGlite();
const ver = (await db.query("select version()")).rows[0].version;
console.log(`[env] ${ver.split(" on ")[0]}  (🔴 운영 버전과 다를 수 있다)`);
console.log(`[env] 질의 ${STATEMENTS.length}개 · 이름 ${NAMES.length}개 — ${NAMES.join(" ")}`);
if (STATEMENTS.length !== NAMES.length) {
  console.log(`🔴 문장 수와 이름 수가 다르다 — 분류를 신뢰하지 않는다`);
}

/* ── 1. 운영 DDL (packages/database/prisma/migrations_manual 에서 읽어 옮겼다) ── */
await db.exec(`
create table product_snapshots (
  id uuid primary key default gen_random_uuid(),
  source_url text, title text, thumbnail_url text,
  status text not null default 'IN_PROGRESS' check (status in ('IN_PROGRESS','REGISTERED')),
  workspace jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_opened_at timestamptz,
  workspace_id uuid
);
create table domestic_price_sources (
  id uuid primary key default gen_random_uuid(),
  domain text not null unique,
  category_scope text[] not null default '{}',
  collection_strategy text not null default 'MANUAL'
    check (collection_strategy in ('AUTO_API','AUTO_SCRAPE','MANUAL','NOT_AVAILABLE')),
  enabled boolean not null default true
);
create table domestic_product_links (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null,
  source_id uuid not null references domestic_price_sources(id) on delete cascade,
  external_product_id text, external_url text not null,
  matched_brand text, matched_title text, matched_model_name text, matched_color text,
  match_type text not null check (match_type in ('EXACT','HIGH_CONFIDENCE','REVIEW_REQUIRED','NOT_MATCHED')),
  match_confidence numeric not null,
  match_reasons text[] not null default '{}',
  match_truth text,
  verified boolean not null default false, verified_at timestamptz,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','PAUSED','BROKEN_LINK')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (snapshot_id, source_id)
);
create table price_observations (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null,
  source text not null, source_label text, source_product_url text,
  currency text not null, price_amount numeric, shipping_cost_amount numeric,
  tax_amount numeric, exchange_rate numeric, price_krw numeric,
  checked_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index on domestic_product_links (snapshot_id);
create index on price_observations (snapshot_id, source, checked_at desc);
`);
console.log("[ddl] 네 표 생성 완료");

/* ── 2. 파싱·계획 검증 (빈 표 상태에서 PREPARE — 실행 없이 구문+의미+계획) ── */
let parseFail = 0;
for (let i = 0; i < STATEMENTS.length; i += 1) {
  const name = NAMES[i] ?? `#${i}`;
  try {
    await db.exec(`prepare chk_${i} as ${STATEMENTS[i]}`);
    console.log(`[parse] ${name}  OK`);
  } catch (e) {
    parseFail += 1;
    console.log(`[parse] ${name}  🔴 FAIL — ${String(e.message).split("\n")[0]}`);
  }
}
console.log(`[parse] 실패 ${parseFail} / ${STATEMENTS.length}`);

/* ── 3. 적대적 fixture ──────────────────────────────────────────────────────
 * 🔴 「정상만 넣고 통과」는 검증이 아니다(헌장 §5). NULL · 잘못된 timestamp ·
 *    timezone offset · 빈 JSONB · JSONB 타입 불일치 · dangling · 중복 관측을 넣는다.
 */
const FUNNEL = (kr, os) => JSON.stringify({
  KR: { candidates: kr, SAME: 1, PRESUMED_SAME: 2, SIMILAR: 1, CONFLICT: 1, withPrice: 2, sameOrPresumedWithPrice: 1 },
  OVERSEAS: { candidates: os, SAME: 0, PRESUMED_SAME: 1, SIMILAR: 1, CONFLICT: 0, withPrice: 1, sameOrPresumedWithPrice: 0 },
  UNKNOWN_MARKET: { candidates: 0, SAME: 0, PRESUMED_SAME: 0, SIMILAR: 0, CONFLICT: 0, withPrice: 0, sameOrPresumedWithPrice: 0 },
});
const POOL = JSON.stringify({
  v: 1,
  byProducer: {
    WEB_SEARCH: { supplied: 20, accepted: 12, usable: 7, miEligible: 5, fetchCalls: 9, overLimit: 1, dropInput: 3, droppedTotal: 8, alreadyCandidate: 2 },
    DOMESTIC_LISTING: { supplied: 6, accepted: 4, usable: 2, miEligible: 2, fetchCalls: 4, overLimit: 0, dropInput: 1, droppedTotal: 2, alreadyCandidate: 0 },
  },
  dropReasons: { NOT_PRODUCT_PAGE: 5, UNREACHABLE: 2, DUPLICATE_INPUT: 1, DUPLICATE_CANDIDATE: 2 },
});
const SR = (at, extra = "") =>
  `{"at": ${JSON.stringify(at)}, "search": {"query": "q", "organic": 30, "failed": false},
    "producers": {"WEB_SEARCH": 7, "DOMESTIC_LISTING": 2, "OVERSEAS_AUTO": 4, "GEMINI": 0, "SELLER_URL": 1, "REVIEWED_SAME": 0},
    "weakDropped": 3, "funnel": ${FUNNEL(5, 4)},
    "producerMarkets": {"WEB_SEARCH": {"KR": 5, "OVERSEAS": 2, "UNKNOWN_MARKET": 0}},
    "candidatePool": ${POOL}${extra}}`;

const CASES = [
  ["FANOUT",       SR("2026-12-09T01:02:03.456Z")],                      // 🟢 정상 · P1·P2 둘 다 · 3링크 4관측
  ["P1_ONLY",      SR("2026-11-20T00:00:00.000Z").replace(/,\s*"candidatePool":[\s\S]*}$/, "}")], // candidatePool 없음
  ["BEFORE_P1",    SR("2026-10-01T00:00:00.000Z")],
  ["OFFSET_TRAP",  SR("2026-11-05T08:00:00+09:00")],                     // 🔴 UTC 로는 11-04T23:00Z = P1 «밖»
  ["BAD_STRING",   `{"at": "not-a-timestamp", "funnel": ${FUNNEL(1, 1)}}`],
  ["BAD_RANGE",    `{"at": "2026-13-45T99:99:99Z", "funnel": ${FUNNEL(1, 1)}}`],
  ["IMPOSSIBLE",   `{"at": "2026-02-30T00:00:00.000Z", "funnel": ${FUNNEL(1, 1)}}`], // 🔴 정규식은 통과 · 캐스트는 실패
  ["AT_NUMBER",    `{"at": 12345, "funnel": ${FUNNEL(1, 1)}}`],
  ["SR_NULL",      `{"searchRun_placeholder": 1}`],                      // searchRun 자체 없음
  ["SR_IS_NULL",   null],                                                // searchRun: null
  ["SR_IS_STRING", "\"oops\""],                                          // searchRun: 문자열
  ["EMPTY_WS",     "EMPTY"],                                             // workspace = {}
  // 🔴 고정 키가 손상된 경우 — Q3·Q4 의 가드가 없으면 질의가 죽는다(D-3 계약이 잡은 자리)
  ["FUNNEL_BAD", `{"at": "2026-12-08T12:00:00.000Z",
      "weakDropped": 1,
      "funnel": {"KR": {"candidates": "x", "SAME": 1, "PRESUMED_SAME": 0, "SIMILAR": 0,
                        "CONFLICT": 0, "withPrice": "y", "sameOrPresumedWithPrice": 0}},
      "candidatePool": {"v": 1, "byProducer": {"WEB_SEARCH": {"supplied": "z", "usable": 1}},
                        "dropReasons": {}}}`],
  ["TYPE_MISMATCH", `{"at": "2026-12-08T00:00:00.000Z",
      "producers": {"WEB_SEARCH": "abc", "DOMESTIC_LISTING": 2},
      "funnel": {}, "weakDropped": "x",
      "candidatePool": {"v": 1, "byProducer": [], "dropReasons": {"X": "y"}}}`],
];

const ids = {};
for (const [name, sr] of CASES) {
  let ws;
  if (sr === "EMPTY") ws = "{}";
  else if (name === "SR_NULL") ws = JSON.stringify({ other: 1 });
  else if (sr === null) ws = JSON.stringify({ searchRun: null });
  else if (name === "SR_IS_STRING") ws = JSON.stringify({ searchRun: "oops" });
  else ws = JSON.stringify({ searchRun: JSON.parse(sr) });
  const r = await db.query(
    `insert into product_snapshots (source_url, title, status, workspace, workspace_id)
     values ($1, $2, 'IN_PROGRESS', $3::jsonb, $4) returning id`,
    [`https://x/${name}`, name, ws, name === "EMPTY_WS" ? null : "00000000-0000-0000-0000-0000000000aa"],
  );
  ids[name] = r.rows[0].id;
}
const src = {};
for (const [d, strat, en] of [["a.com", "AUTO_SCRAPE", true], ["b.com", "AUTO_API", true],
                              ["c.com", "MANUAL", true], ["d.com", "NOT_AVAILABLE", false]]) {
  const r = await db.query(
    `insert into domestic_price_sources (domain, collection_strategy, enabled) values ($1,$2,$3) returning id`,
    [d, strat, en]);
  src[d] = r.rows[0].id;
}
/** 🔵 fan-out 시험 — 같은 스냅샷에 **링크 3 · 관측 4**. 단순 조인이면 12 가 된다. */
for (const [d, mt, tr, ver, st] of [["a.com", "EXACT", "EXACT_IDENTIFIER", true, "ACTIVE"],
                                    ["b.com", "HIGH_CONFIDENCE", null, false, "ACTIVE"],
                                    ["c.com", "REVIEW_REQUIRED", "SIMILAR", false, "PAUSED"]]) {
  await db.query(
    `insert into domestic_product_links (snapshot_id, source_id, external_url, match_type,
       match_confidence, match_truth, verified, status) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [ids.FANOUT, src[d], `https://${d}/p`, mt, 0.9, tr, ver, st]);
}
for (let k = 0; k < 4; k += 1) {
  await db.query(
    `insert into price_observations (snapshot_id, source, currency, price_amount, price_krw)
     values ($1, 'DOMESTIC_SHOP', 'KRW', $2, $3)`,
    [ids.FANOUT, 1000 * (k + 1), k === 3 ? null : 1000 * (k + 1)]);
}
/** 🔴 링크는 있는데 관측이 없는 스냅샷 · 관측은 있는데 링크가 없는 스냅샷 */
await db.query(`insert into domestic_product_links (snapshot_id, source_id, external_url, match_type, match_confidence)
                values ($1,$2,'https://a.com/q','NOT_MATCHED',0.1)`, [ids.P1_ONLY, src["a.com"]]);
await db.query(`insert into price_observations (snapshot_id, source, currency, price_amount, price_krw)
                values ($1,'DOMESTIC_SHOP','KRW',5000,5000)`, [ids.BEFORE_P1]);
/** 🔴 해외 관측(국내 축에 들어가면 안 된다) */
await db.query(`insert into price_observations (snapshot_id, source, currency, price_amount, price_krw)
                values ($1,'SELLER_ORIGIN','EUR',40,59000)`, [ids.FANOUT]);
/** 🔴🔴 dangling — 존재하지 않는 스냅샷을 가리킨다(FK 가 없어서 가능하다) */
const GHOST = "11111111-2222-3333-4444-555555555555";
await db.query(`insert into domestic_product_links (snapshot_id, source_id, external_url, match_type, match_confidence)
                values ($1,$2,'https://a.com/ghost','EXACT',1.0)`, [GHOST, src["b.com"]]);
await db.query(`insert into price_observations (snapshot_id, source, currency, price_amount, price_krw)
                values ($1,'DOMESTIC_SHOP','KRW',9000,9000)`, [GHOST]);
console.log(`[seed] 스냅샷 ${CASES.length} · 등록부 4 · 링크 5 · 관측 7 (dangling 각 1 포함)`);

/* ── 4. 실행 ──────────────────────────────────────────────────────────────── */
const OUT = {};
let runFail = 0;
for (let i = 0; i < STATEMENTS.length; i += 1) {
  const name = NAMES[i] ?? `#${i}`;
  try {
    const r = await db.query(STATEMENTS[i]);
    OUT[name] = r.rows;
    console.log(`\n[run] ${name}  행 ${r.rows.length}`);
    for (const row of r.rows.slice(0, 6)) console.log("   ", JSON.stringify(row));
    if (r.rows.length > 6) console.log(`    … (+${r.rows.length - 6})`);
  } catch (e) {
    runFail += 1;
    console.log(`\n[run] ${name}  🔴 FAIL — ${String(e.message).split("\n")[0]}`);
  }
}
console.log(`\n[run] 실패 ${runFail} / ${STATEMENTS.length}`);

/* ── 5. 단언 ──────────────────────────────────────────────────────────────── */
const checks = [];
const ok = (label, cond, detail) => checks.push([cond ? "PASS" : "🔴 FAIL", label, detail]);
const num = (v) => (v == null ? null : Number(v));

// A. Q0 — 형식 전수가 적대적 입력을 정확히 가른다
const q0 = OUT.Q0?.[0] ?? {};
ok("Q0 전수 = 스냅샷 수", num(q0.snapshots_total) === CASES.length, `${q0.snapshots_total}`);
ok("Q0 searchRun 없음 2건(EMPTY_WS·SR_NULL)", num(q0.no_searchrun) === 2, `${q0.no_searchrun}`);
ok("Q0 객체 아님 2건(null·문자열)", num(q0.searchrun_not_object) === 2, `${q0.searchrun_not_object}`);
ok("Q0 at 문자열 아님 1건(숫자)", num(q0.at_not_string) === 1, `${q0.at_not_string}`);
ok("Q0 UTC 형식 6건(🔴 IMPOSSIBLE 도 «모양» 은 맞다)", num(q0.at_iso_utc) === 6, `${q0.at_iso_utc}`);
ok("Q0 오프셋 형식 1건", num(q0.at_iso_offset) === 1, `${q0.at_iso_offset}`);
ok("🔴 Q0 at_other ≥ 2 — 잘못된 문자열을 «그 외» 로 잡는다",
   num(q0.at_other) >= 2, `${q0.at_other} (BAD_STRING·BAD_RANGE)`);

// A-2. Q0b — 정규식과 pg_input_is_valid 가 **서로를 보완** 한다
const q0b = OUT.Q0b?.[0] ?? {};
ok("Q0b 모양 맞음 7건(UTC 6 + 오프셋 1)", num(q0b.shape_ok) === 7, `${q0b.shape_ok}`);
ok("🔵 Q0b 모양은 맞지만 **캐스트 불가 1건**(2026-02-30) — 정규식만으로는 달력을 못 막는다",
   num(q0b.shape_ok_not_castable) === 1, `${q0b.shape_ok_not_castable}`);
ok("Q0b 캐스트되는데 모양이 틀린 것 0건", num(q0b.castable_but_wrong_shape) === 0,
   `${q0b.castable_but_wrong_shape}`);

// B. 기간 가드 — 오프셋 함정을 UTC 로 올바르게 제외한다
const q1 = OUT.Q1?.[0] ?? {};
ok("Q1 P1 = 4건(FANOUT·P1_ONLY·TYPE_MISMATCH·FUNNEL_BAD) — 🔵 OFFSET_TRAP 은 UTC 로 P1 «밖» 이고 " +
   "IMPOSSIBLE 은 캐스트 불가라 제외된다",
   num(q1.p1_since_1105) === 4, `${q1.p1_since_1105}`);
ok("Q1 P2 = 3건(FANOUT·TYPE_MISMATCH·FUNNEL_BAD)", num(q1.p2_since_1207) === 3, `${q1.p2_since_1207}`);
const textCmp = await db.query(
  `select count(*) AS n from product_snapshots
    where (workspace -> 'searchRun' ->> 'at') >= '2026-11-05T00:00:00Z'`);
ok("🔴🔴 **텍스트 비교는 틀린다** — 오프셋·쓰레기 문자열을 P1 안으로 들인다",
   num(textCmp.rows[0].n) === 7 && num(q1.p1_since_1105) === 4,
   `텍스트 ${textCmp.rows[0].n} ↔ timestamptz ${q1.p1_since_1105}`);

// C. fan-out — 링크 3 · 관측 4 가 12 가 되지 않는다
const q6all = (OUT.Q6 ?? []).find((r) => r.label === "ALL") ?? {};
ok("Q6 링크 합 = 4(FANOUT 3 + P1_ONLY 1) — 🔴 dangling 1 은 조인 밖이라 세지지 않는다(Q9 가 센다)",
   num(q6all.links_total) === 4, `${q6all.links_total}`);
ok("🔵 Q6 국내 관측 합 = 5(FANOUT 4 + BEFORE_P1 1) — **12 가 아니다**",
   num(q6all.domestic_obs_total) === 5, `${q6all.domestic_obs_total}`);
ok("Q6 링크 있고 관측 없음 = 1(P1_ONLY)", num(q6all.link_but_no_obs) === 1, `${q6all.link_but_no_obs}`);
ok("Q6 관측 있고 링크 없음 = 1(BEFORE_P1)", num(q6all.obs_but_no_link) === 1, `${q6all.obs_but_no_link}`);

// D. 고아 — NULL 은 0(스키마가 막는다) · dangling 은 각 1
const q9 = OUT.Q9 ?? [];
const lk = q9.find((r) => r.tbl === "domestic_product_links") ?? {};
const ob = q9.find((r) => r.tbl === "price_observations") ?? {};
ok("Q9 링크 NULL 고아 0(NOT NULL 이 막는다)", num(lk.snapshot_id_null) === 0, `${lk.snapshot_id_null}`);
ok("🔵 Q9 링크 dangling 1 — FK 가 없어 실재한다", num(lk.dangling_snapshot) === 1, `${lk.dangling_snapshot}`);
ok("Q9 관측 dangling 1", num(ob.dangling_snapshot) === 1, `${ob.dangling_snapshot}`);

// E. 타입 불일치가 조용히 버려지지 않는다
const q2 = OUT.Q2 ?? [];
const ws = q2.find((r) => r.producer === "WEB_SEARCH") ?? {};
ok("Q2 WEB_SEARCH non_numeric = 1(문자열 'abc')", num(ws.non_numeric) === 1, `${ws.non_numeric}`);
const q3b = OUT.Q3b?.[0] ?? {};
ok("Q3b non_numeric = 1(weakDropped 가 \"x\") — 🔴 가드 전에는 이 캐스트가 질의를 죽였다",
   num(q3b.non_numeric) === 1, `${q3b.non_numeric}`);
ok("Q3b 합 = 7(FANOUT 3 + P1_ONLY 3 + FUNNEL_BAD 1)", num(q3b.weak_dropped_total) === 7, `${q3b.weak_dropped_total}`);
const q3kr = (OUT.Q3 ?? []).find((r) => r.market === "KR") ?? {};
ok("🔵 Q3 rows_nonnumeric = 1(FUNNEL_BAD) — **고정 키 손상을 세고 질의는 죽지 않는다**",
   num(q3kr.rows_nonnumeric) === 1, `${q3kr.rows_nonnumeric}`);
const q4ws = (OUT.Q4 ?? []).find((r) => r.producer === "WEB_SEARCH") ?? {};
ok("🔵 Q4 rows_nonnumeric = 1(FUNNEL_BAD 의 supplied 가 \"z\")",
   num(q4ws.rows_nonnumeric) === 1, `${q4ws.rows_nonnumeric}`);
const q5 = OUT.Q5 ?? [];
ok("Q5 non_numeric 합 ≥ 1(dropReasons 값이 문자열)",
   q5.reduce((a, r) => a + num(r.non_numeric), 0) >= 1, JSON.stringify(q5.map((r) => [r.drop_reason, r.non_numeric])));

// F. 국내 축에 해외 관측이 섞이지 않는다
ok("Q8 SELLER_ORIGIN 이 별 행으로 나온다(국내와 섞이지 않는다)",
   (OUT.Q8 ?? []).some((r) => r.source === "SELLER_ORIGIN"), JSON.stringify((OUT.Q8 ?? []).map((r) => r.source)));

console.log("\n──────── 단언 ────────");
let fails = 0;
for (const [st, label, detail] of checks) {
  if (st !== "PASS") fails += 1;
  console.log(`${st}  ${label}${detail ? `  [${detail}]` : ""}`);
}
console.log(`\n요약 — 파싱 실패 ${parseFail} · 실행 실패 ${runFail} · 단언 실패 ${fails} / ${checks.length}`);
process.exit(parseFail + runFail + fails > 0 ? 1 : 0);
