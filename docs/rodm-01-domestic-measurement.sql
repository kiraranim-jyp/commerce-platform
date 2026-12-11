-- ════════════════════════════════════════════════════════════════════════════
-- RODM-01/02 — 국내 후보 연결 상태 측정 SQL (초안 · 운영 실행 전)
-- CPO DOMESTIC READ-ONLY MEASUREMENT (2026-12-11) + RODM-02 SQL VALIDATION
-- ════════════════════════════════════════════════════════════════════════════
--
-- 🔴 **운영 DB 에서 아직 실행되지 않았다.** 접속 0 · SELECT 0.
-- 🟢 격리 PostgreSQL(PGlite · WASM)에서 **파싱·계획·실행을 검증했다** —
--    하니스 `scripts/rodm-02-sql-validation.mjs` · 결과 `docs/RODM-02-SQL-VALIDATION.md`.
-- 🔴 SELECT 전용 — 쓰기/DDL/RPC 0. 집계 숫자만 반환하고 URL·제목·상호명·도메인을 내지 않는다.
-- 🔴 NULL · 고아 · 미관측 · 미계측을 **0 으로 치환하지 않는다**.
--
-- ── 🔵 기간 축 — `searchRun.at` 이고 «형식을 가정하지 않는다» ────────────────
--   🟢 코드상 생산자는 **하나** 다 — `check/route.ts:572` 의 `saveSnapshotSearchRun` 이
--      `:573` 에서 `new Date().toISOString()` 을 넣는다 ⟹ 고정폭 UTC `…Z`.
--   🔴 그러나 「과거 코드나 수동 편집이 다른 형식을 남겼는가」는 **운영 조회 없이 확인
--      불가** 다 ⟹ 🟢 ⒜ **Q0 이 형식을 전수로 센다**(가정을 먼저 증명한다)
--      ⒝ 기간 조건은 **정규식으로 모양을 거른 뒤 `timestamptz` 로 비교** 한다.
--   🔴🔴 **텍스트 비교를 쓰지 않는다** — `+09:00` 과 `Z` 가 섞이면 사전순이 시간순과
--        어긋난다(CPO 지적 · PGlite 에서 **실제로 재현** 했다 — P1 분모 텍스트 7 ↔ 실제 4).
--   🔴🔴 **Q0 의 `at_other`·`at_not_string` 이 0 이 아니면 기간 질의를 돌리지 않는다** —
--        그 행들의 시각을 모르는 채 P1/P2 분모를 만들면 조용히 틀린다.
--   🔴 `updated_at` 을 기간 축으로 쓰지 않는다 — 쓰기마다 갱신되므로 분석 시각이 아니다.
--
--   P1  2026-11-05 이후   producers / funnel / producerMarkets / weakDropped
--   P2  2026-12-07 이후   위 + candidatePool(수집 단계표)
--   🔴 분모가 다르다 ⟹ **하나의 전환율로 합산하지 않는다.**
--   🔴 P1 의 실제 하한은 **11-06** 일 수 있다 — 보존 수정(`83e70ee5`) 전에는 셀러 편집이
--      `searchRun` 을 지웠다. Q1·Q10 이 그 차이를 드러낸다.
--
-- ── 허용 `at` 모양 — Q0 의 분류와 기간 가드가 **같은 정규식** 을 쓴다 ──────────
--   S1  YYYY-MM-DDTHH:MM:SS(.s+)?Z          ← `toISOString()` 의 산출
--   S2  YYYY-MM-DDTHH:MM:SS(.s+)?±HH:MM     ← 오프셋 표기
--   🔴 그 외 문자열은 **캐스트하지 않는다**(CASE 가 막는다) — 한 행이 질의 전체를
--      죽이는 자리였다(PGlite 에서 Q1·Q3 가 실제로 죽었다).
--   🔴🔴 그리고 **정규식만으로는 달력을 검증할 수 없다** — `2026-02-30T00:00:00.000Z` 는
--        모양이 맞고 캐스트는 실패한다 ⟹ 가드가 `pg_input_is_valid` 를 **AND** 로 쓴다.
--        🔴 그 함수 **단독도 안 된다** — `'now'`·`'infinity'` 를 true 로 통과시킨다(실측).
--
-- ── 실행 전 필요한 권한(전 질의 공통) ───────────────────────────────────────
--   SELECT on  product_snapshots · domestic_product_links ·
--              price_observations · domestic_price_sources
--   🔴 RLS 가 네 표 전부에 켜져 있고 정책이 확인되지 않았다 ⟹ SELECT 만 부여한 일반
--      역할은 **0건** 을 받는다(deny-all · PGlite 실측). 권한 설계는
--      `docs/RODM-01-READONLY-MEASUREMENT.md` 와 `docs/RODM-02-ACCESS-SCOPE.md` 를 본다.
--
-- ── fan-out 방지 ────────────────────────────────────────────────────────────
--   🔴 snapshot → link → observation 을 한 번에 JOIN 해서 행을 세지 않는다(링크 N × 관측 M).
--   🟢 B 층은 **사전 집계 CTE** 로만 묶는다 — PGlite 에서 **3링크 × 4관측** fixture 로
--      검증했다(links 3 · obs 4 · 🔴 단순 조인이라면 12).
--   🟢 `UNIQUE (snapshot_id, source_id)` 가 링크 중복을 막는다. 🔴 관측에는 그 제약이
--      **없다** ⟹ 관측은 **반드시** 사전 집계한다.


-- ════════════════════════════════════════════════════════════════════════════
-- Q0 층 — 전제 검증 (🔴 **이것을 가장 먼저 돌린다**)
-- ════════════════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────────────────────────────────────
-- Q0  측정 질문   `searchRun.at` 이 실제로 어떤 형식으로 저장돼 있는가
--     분모        product_snapshots 전수
--     분자        모양별 행 수(없음 / 객체 아님 / at 없음 / 문자열 아님 / S1 / S2 / 그 외)
--     해석        🔴🔴 `at_other` 또는 `at_not_string` 이 **0 이 아니면 기간 질의를
--                 돌리지 않는다.** 🟢 `at_iso_offset` 이 0 이 아니면 **텍스트 비교로는
--                 안 된다** 는 직접 증거다(이 파일이 timestamptz 비교를 쓰는 이유).
--     측정불가    형식이 «언제» 바뀌었는지 — 이력이 없다
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
SELECT
  -- 🔵🔵 **가장 먼저 읽는 값** — 운영 PostgreSQL 버전. 160000 미만이면 아래 Q0b 와
  --    기간 가드의 `pg_input_is_valid` 가 **파싱되지 않는다**(설계 문서의 PG15 대안을 쓴다).
  current_setting('server_version_num')                                 AS server_version_num,
  count(*)                                                              AS snapshots_total,
  count(*) FILTER (WHERE NOT (workspace ? 'searchRun'))                 AS no_searchrun,
  count(*) FILTER (WHERE workspace ? 'searchRun'
                     AND jsonb_typeof(workspace -> 'searchRun') <> 'object')
                                                                        AS searchrun_not_object,
  count(*) FILTER (WHERE jsonb_typeof(workspace -> 'searchRun') = 'object'
                     AND NOT (workspace -> 'searchRun' ? 'at'))         AS no_at,
  count(*) FILTER (WHERE workspace -> 'searchRun' ? 'at'
                     AND jsonb_typeof(workspace -> 'searchRun' -> 'at') <> 'string')
                                                                        AS at_not_string,
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at')
                         ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?Z$')
                                                                        AS at_iso_utc,
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at')
                         ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?[+-]([01][0-9]|2[0-3]):[0-5][0-9]$')
                                                                        AS at_iso_offset,
  count(*) FILTER (WHERE jsonb_typeof(workspace -> 'searchRun' -> 'at') = 'string'
                     AND NOT ((workspace -> 'searchRun' ->> 'at')
                              ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'))
                                                                        AS at_other
FROM product_snapshots;

-- ──────────────────────────────────────────────────────────────────────────────
-- Q0b 🔴 **PG16+ 전용** — Q0 의 `server_version_num` 이 160000 이상일 때만 실행한다.
--     측정 질문   정규식은 통과하지만 **실제로는 캐스트되지 않는** 행이 있는가
--     분모        모양이 맞는 행(`shape_ok`)
--     분자        캐스트 가능 / 불가능
--     해석        🔴🔴 **정규식만으로는 달력을 검증할 수 없다** — `2026-02-30T00:00:00.000Z`
--                 는 모양이 맞고 캐스트는 실패한다. PGlite 검증에서 그 한 행이 Q1·Q3 를
--                 **죽였다**(실측). 🟢 그래서 기간 가드가 정규식 **과** `pg_input_is_valid`
--                 **둘** 을 쓴다. 이 질의는 그 구멍의 실제 크기를 센다.
--                 🔴 `shape_ok_not_castable` 이 0 이 아니면 그 행은 기간 질의에서
--                 **제외된다** — 「P1 밖」이 아니라 **「시각 불명」** 으로 읽는다.
--     측정불가    그 행의 «실제» 분석 시각
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
SELECT
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$')                              AS shape_ok,
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
                     AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz'))        AS shape_ok_and_castable,
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
                     AND NOT pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz'))    AS shape_ok_not_castable,
  -- 🟢 `'now'`·`'infinity'` 는 `pg_input_is_valid` 가 **true** 를 주고 실제로 캐스트된다
  --    (PGlite 실측) ⟹ 그 둘을 막는 것은 **정규식** 이다. 두 가드가 서로를 보완한다.
  count(*) FILTER (WHERE jsonb_typeof(workspace -> 'searchRun' -> 'at') = 'string'
                     AND NOT ((workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$')
                     AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz'))        AS castable_but_wrong_shape
FROM product_snapshots;



-- ════════════════════════════════════════════════════════════════════════════
-- A 층 — 기존 영속 funnel (workspace.searchRun)
-- ════════════════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────────────────────────────────────
-- Q1  측정 질문   계측이 «있는» 스냅샷이 몇 개인가 (분모의 분모)
--     분모        product_snapshots 전수
--     분자        searchRun 보유 / P1 이후 / candidatePool 보유 / v=1
--     해석        이 수가 뒤 모든 A 층 질의의 분모다. 전수와 섞어 쓰지 않는다.
--     측정불가    계측 배포 «전» 에 분석된 스냅샷의 단계값 — 영구 소급 불가
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
SELECT
  count(*)                                                             AS snapshots_total,
  count(*) FILTER (WHERE workspace ? 'searchRun')                      AS with_searchrun,
  count(*) FILTER (WHERE workspace -> 'searchRun' ? 'at')              AS with_searchrun_at,
  count(*) FILTER (WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
                           AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
                           THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
                         >= '2026-11-05T00:00:00Z'::timestamptz)                    AS p1_since_1105,
  count(*) FILTER (WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
                           AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
                           THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
                         >= '2026-12-07T00:00:00Z'::timestamptz)                    AS p2_since_1207,
  -- 🔴 `candidatePool` 은 생산자가 하나도 안 돌면 **null** 이다 ⟹
  --    「계측 없음」과 「0 이었다」가 구별된다. 두 칸을 각자 센다.
  count(*) FILTER (WHERE workspace -> 'searchRun' ? 'candidatePool')   AS candidatepool_key_present,
  count(*) FILTER (WHERE jsonb_typeof(workspace -> 'searchRun' -> 'candidatePool') = 'object')
                                                                       AS candidatepool_object,
  count(*) FILTER (WHERE (workspace -> 'searchRun' -> 'candidatePool' ->> 'v') = '1')
                                                                       AS candidatepool_v1,
  count(*) FILTER (WHERE status = 'REGISTERED')                        AS status_registered,
  count(*) FILTER (WHERE workspace_id IS NULL)                         AS workspace_id_null
FROM product_snapshots;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q2  측정 질문   국내 후보를 «어느 생산자» 가 몇 개 냈는가 (P1)
--     분모        searchRun.producers 칸을 가진 실행 수 (생산자별로 따로 센다)
--     분자        그 칸의 후보 수 합
--     해석        🔴 이 여섯은 **일시(transient) 생산자** 다. 등록부 경로는
--                 이 칸에 담기지 않는다(DFI-01 F-1) ⟹ 「등록부였나」를 못 가른다.
--     측정불가    등록부 경로의 후보 수 — 세는 칸이 어디에도 없다
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
WITH runs AS (
  SELECT workspace -> 'searchRun' AS sr
  FROM product_snapshots
  WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
          AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
          THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
          >= '2026-11-05T00:00:00Z'::timestamptz
    AND jsonb_typeof(workspace -> 'searchRun' -> 'producers') = 'object'
)
SELECT
  p.key                                        AS producer,
  count(*)                                     AS runs_with_key,
  -- 🔴 숫자가 아닌 값이 섞이면 캐스트가 질의를 죽인다 ⟹ **타입으로 거르고**
  --    거른 수를 `non_numeric` 으로 **같이 낸다**(조용히 버리지 않는다).
  count(*) FILTER (WHERE jsonb_typeof(p.value) <> 'number') AS non_numeric,
  sum((p.value #>> '{}')::numeric)
    FILTER (WHERE jsonb_typeof(p.value) = 'number')         AS candidates_sum,
  count(*) FILTER (WHERE jsonb_typeof(p.value) = 'number'
                     AND (p.value #>> '{}')::numeric > 0)   AS runs_nonzero
FROM runs
CROSS JOIN LATERAL jsonb_each(runs.sr -> 'producers') AS p
GROUP BY p.key
ORDER BY candidates_sum DESC NULLS LAST;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q3  측정 질문   시장별로 후보가 어떤 판정을 받고 가격까지 갔는가 (P1)
--     분모        runs_with_funnel (아래 첫 칸)
--     분자        cut() 의 각 칸 합
--     해석        🔴 `SAME` 과 `PRESUMED_SAME` 을 **합치지 않는다**.
--                 PRESUMED_SAME 은 확정 동일상품이 아니다(보류다).
--                 `sameOrPresumedWithPrice` 는 운영이 그렇게 센 값이므로 그대로
--                 싣되 **별 칸** 으로 둔다.
--     측정불가    후보별 blocker/축 분포 — searchRun 에 저장되지 않는다
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
WITH runs AS (
  SELECT workspace -> 'searchRun' -> 'funnel' AS f,
         workspace -> 'searchRun' AS sr
  FROM product_snapshots
  WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
          AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
          THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
          >= '2026-11-05T00:00:00Z'::timestamptz
    AND jsonb_typeof(workspace -> 'searchRun' -> 'funnel') = 'object'
)
SELECT
  m.key                                                          AS market,
  count(*)                                                       AS runs_with_funnel,
  -- 🔴 PGlite 검증에서 D-3 계약이 이 자리의 **무가드 캐스트 12개** 를 잡았다.
  --    고정 키라도 값이 숫자가 아니면 캐스트가 질의를 죽인다 ⟹ 타입으로 거르고
  --    거른 **행 수** 를 같이 낸다(조용히 버리지 않는다).
  count(*) FILTER (WHERE jsonb_typeof(m.value) <> 'object'
                      OR jsonb_typeof(m.value -> 'candidates') <> 'number'
                      OR jsonb_typeof(m.value -> 'SAME') <> 'number'
                      OR jsonb_typeof(m.value -> 'withPrice') <> 'number')
                                                                 AS rows_nonnumeric,
  sum(CASE WHEN jsonb_typeof(m.value -> 'candidates') = 'number'
           THEN (m.value ->> 'candidates')::numeric END)                       AS candidates,
  sum(CASE WHEN jsonb_typeof(m.value -> 'SAME') = 'number'
           THEN (m.value ->> 'SAME')::numeric END)                             AS same_cnt,
  sum(CASE WHEN jsonb_typeof(m.value -> 'PRESUMED_SAME') = 'number'
           THEN (m.value ->> 'PRESUMED_SAME')::numeric END)                    AS presumed_same_cnt,
  sum(CASE WHEN jsonb_typeof(m.value -> 'SIMILAR') = 'number'
           THEN (m.value ->> 'SIMILAR')::numeric END)                          AS similar_cnt,
  sum(CASE WHEN jsonb_typeof(m.value -> 'CONFLICT') = 'number'
           THEN (m.value ->> 'CONFLICT')::numeric END)                         AS conflict_cnt,
  sum(CASE WHEN jsonb_typeof(m.value -> 'withPrice') = 'number'
           THEN (m.value ->> 'withPrice')::numeric END)                        AS with_price,
  sum(CASE WHEN jsonb_typeof(m.value -> 'sameOrPresumedWithPrice') = 'number'
           THEN (m.value ->> 'sameOrPresumedWithPrice')::numeric END)          AS same_or_presumed_with_price
FROM runs
CROSS JOIN LATERAL jsonb_each(runs.f) AS m
GROUP BY m.key
ORDER BY m.key;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q3b 측정 질문   판정 «뒤» 에 버려진 후보가 몇 건인가 (P1)
--     분모        weakDropped 칸을 가진 실행 수
--     분자        그 칸의 합
--     해석        🔴🔴 Q5 의 수집 단계 탈락과 **합산 금지** — 이 칸은 MI 판정 «뒤»
--                 이고 Q5 는 판정 «전» 이다. 합치면 후보 손실이 두 배로 보인다.
--                 🔴 시장별로 가를 수 없다 — 실행 단위 스칼라 하나다.
--     측정불가    버려진 후보의 사유·시장 — 그 칸에 담기지 않는다
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
SELECT
  count(*)                                                      AS runs_with_weakdropped,
  -- 🔴 PGlite 검증에서 **이 캐스트가 질의를 죽였다**(`weakDropped: "x"`) ⟹ 타입으로
  --    거르고 거른 수를 `non_numeric` 으로 **같이 낸다**(조용히 버리지 않는다).
  count(*) FILTER (WHERE jsonb_typeof(workspace -> 'searchRun' -> 'weakDropped') <> 'number')
                                                                AS non_numeric,
  sum((workspace -> 'searchRun' ->> 'weakDropped')::numeric)
    FILTER (WHERE jsonb_typeof(workspace -> 'searchRun' -> 'weakDropped') = 'number')
                                                                AS weak_dropped_total,
  count(*) FILTER (WHERE jsonb_typeof(workspace -> 'searchRun' -> 'weakDropped') = 'number'
                     AND (workspace -> 'searchRun' ->> 'weakDropped')::numeric > 0)
                                                                AS runs_nonzero
FROM product_snapshots
WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
          AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
          THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
          >= '2026-11-05T00:00:00Z'::timestamptz
  AND workspace -> 'searchRun' ? 'weakDropped';


-- ──────────────────────────────────────────────────────────────────────────────
-- Q4  측정 질문   후보 URL 확보 ↔ 상품정보 추출 성공이 어디서 갈리는가 (P2 전용)
--     분모        candidatePool.byProducer 칸을 가진 실행 수 (생산자별)
--     분자        supplied / accepted / usable / miEligible / fetchCalls
--     해석        🔴 `accepted` 는 「URL 을 받아들였다」, `usable` 은 「상품으로
--                 읽혔다」다. 둘의 차이가 ⑤ 추출 손실이다.
--                 🔴 `alreadyCandidate` 는 **실제 손실이 아니다**(중복 확보).
--     측정불가    2026-12-07 «이전» 실행의 수집 단계 — 소급 적용하지 않는다
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
WITH runs AS (
  SELECT workspace -> 'searchRun' -> 'candidatePool' AS cp
  FROM product_snapshots
  WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
          AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
          THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
          >= '2026-12-07T00:00:00Z'::timestamptz
    AND jsonb_typeof(workspace -> 'searchRun' -> 'candidatePool' -> 'byProducer') = 'object'
)
SELECT
  b.key                                                 AS producer,
  count(*)                                              AS runs_with_producer,
  -- 🔴 Q3 와 같은 이유로 타입 가드를 둔다(D-3 계약).
  count(*) FILTER (WHERE jsonb_typeof(b.value) <> 'object'
                      OR jsonb_typeof(b.value -> 'supplied') <> 'number'
                      OR jsonb_typeof(b.value -> 'usable') <> 'number')
                                                        AS rows_nonnumeric,
  sum(CASE WHEN jsonb_typeof(b.value -> 'supplied') = 'number'
           THEN (b.value ->> 'supplied')::numeric END)                AS supplied,
  sum(CASE WHEN jsonb_typeof(b.value -> 'accepted') = 'number'
           THEN (b.value ->> 'accepted')::numeric END)                AS accepted,
  sum(CASE WHEN jsonb_typeof(b.value -> 'usable') = 'number'
           THEN (b.value ->> 'usable')::numeric END)                  AS usable,
  sum(CASE WHEN jsonb_typeof(b.value -> 'miEligible') = 'number'
           THEN (b.value ->> 'miEligible')::numeric END)              AS mi_eligible,
  sum(CASE WHEN jsonb_typeof(b.value -> 'fetchCalls') = 'number'
           THEN (b.value ->> 'fetchCalls')::numeric END)              AS fetch_calls,
  sum(CASE WHEN jsonb_typeof(b.value -> 'overLimit') = 'number'
           THEN (b.value ->> 'overLimit')::numeric END)               AS not_fetched_over_limit,
  sum(CASE WHEN jsonb_typeof(b.value -> 'dropInput') = 'number'
           THEN (b.value ->> 'dropInput')::numeric END)               AS drop_input,
  sum(CASE WHEN jsonb_typeof(b.value -> 'droppedTotal') = 'number'
           THEN (b.value ->> 'droppedTotal')::numeric END)            AS dropped_total,
  sum(CASE WHEN jsonb_typeof(b.value -> 'alreadyCandidate') = 'number'
           THEN (b.value ->> 'alreadyCandidate')::numeric END)        AS already_candidate
FROM runs
CROSS JOIN LATERAL jsonb_each(runs.cp -> 'byProducer') AS b
GROUP BY b.key
ORDER BY supplied DESC NULLS LAST;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q5  측정 질문   수집 단계에서 «무슨 사유» 로 몇 건이 떨어졌는가 (P2 전용)
--     분모        Q4 의 runs (사유별 분모는 그 실행 수)
--     분자        dropReasons 의 사유별 합
--     해석        🔴 이 사유는 **URL 단위** 다. 러너의 샵 단위 `drops`
--                 (SEARCH_ERROR 등)와 **분모가 달라 합산 금지**(DFI-01 F-7).
--                 🔴 `DUPLICATE_INPUT` 과 `DUPLICATE_CANDIDATE` 는 운영이 이미
--                 갈라 둔 값이다 — 다시 합치지 않는다.
--     측정불가    사유별 URL 원문 — 저장하지 않는다(의도된 설계)
--     권한        SELECT product_snapshots
-- ──────────────────────────────────────────────────────────────────────────────
WITH runs AS (
  SELECT workspace -> 'searchRun' -> 'candidatePool' -> 'dropReasons' AS dr
  FROM product_snapshots
  WHERE (CASE WHEN (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
          AND pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
          THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END)
          >= '2026-12-07T00:00:00Z'::timestamptz
    AND jsonb_typeof(workspace -> 'searchRun' -> 'candidatePool' -> 'dropReasons') = 'object'
)
SELECT
  r.key                               AS drop_reason,
  count(*)                            AS runs_with_reason,
  count(*) FILTER (WHERE jsonb_typeof(r.value) <> 'number') AS non_numeric,
  sum((r.value #>> '{}')::numeric)
    FILTER (WHERE jsonb_typeof(r.value) = 'number')         AS dropped_urls
FROM runs
CROSS JOIN LATERAL jsonb_each(runs.dr) AS r
GROUP BY r.key
ORDER BY dropped_urls DESC NULLS LAST;


-- ════════════════════════════════════════════════════════════════════════════
-- B 층 — 영속 링크와 가격 관측 (fan-out 방지: 테이블별 사전 집계)
-- ════════════════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────────────────────────────────────
-- Q6  측정 질문   스냅샷이 국내 링크와 가격 관측까지 어디까지 도달하는가
--     분모        product_snapshots 전수 «그리고» P1 이후 (두 칸을 따로 낸다)
--     분자        링크 보유 / 관측 보유 / 둘 다 / 링크만
--     해석        🟢 이 질의가 CPO 질문 ③(연결)의 직접 분모다.
--                 🔴 「링크 없음」을 「후보가 발견되지 않았다」로 읽지 않는다 —
--                 일시 후보는 **가드가 링크를 못 만들게 막는다**(설계).
--                 🔴 「관측 없음」을 「가격 수집을 시도하지 않았다」로 읽지 않는다 —
--                 시도-실패를 세는 칸이 없다.
--     측정불가    가격 수집 «시도» 수 · 시도 대비 실패율
--     권한        SELECT product_snapshots · domestic_product_links · price_observations
-- ──────────────────────────────────────────────────────────────────────────────
WITH link_agg AS (
  -- 🔴 사전 집계 — 여기서 묶지 않으면 아래 관측과의 조인이 행을 부풀린다.
  SELECT snapshot_id,
         count(*)                                         AS links,
         count(*) FILTER (WHERE status = 'ACTIVE')         AS links_active,
         count(DISTINCT source_id)                         AS link_sources
  FROM domestic_product_links
  GROUP BY snapshot_id
),
obs_agg AS (
  SELECT snapshot_id,
         count(*)                                         AS obs,
         count(*) FILTER (WHERE price_krw IS NOT NULL)     AS obs_with_krw,
         count(*) FILTER (WHERE price_krw IS NULL)         AS obs_without_krw
  FROM price_observations
  WHERE source = 'DOMESTIC_SHOP'
  GROUP BY snapshot_id
),
base AS (
  -- 🟢 스냅샷 한 행 = 한 행. 링크·관측은 **이미 집계돼** 들어오므로 fan-out 0.
  SELECT
    s.id,
    -- 🔴 모양을 거른 뒤에만 캐스트한다 — 텍스트 비교는 `+09:00` 과 `Z` 가 섞이면
    --    사전순이 시간순과 어긋난다(PGlite 에서 재현했다).
    CASE WHEN (s.workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
    AND pg_input_is_valid(s.workspace -> 'searchRun' ->> 'at', 'timestamptz')
    THEN (s.workspace -> 'searchRun' ->> 'at')::timestamptz END AS analyzed_at,
    l.links,
    o.obs,
    o.obs_with_krw
  FROM product_snapshots s
  LEFT JOIN link_agg l ON l.snapshot_id = s.id
  LEFT JOIN obs_agg  o ON o.snapshot_id = s.id
),
scoped AS (
  -- 🔴 칸을 **명시** 한다 — `base.*` 로 쓰면 base 에 칸이 늘 때 조용히 같이 나간다.
  SELECT 'ALL'::text   AS label, links, obs, obs_with_krw FROM base
  UNION ALL
  SELECT 'P1_SINCE_1105', links, obs, obs_with_krw FROM base
   WHERE analyzed_at >= '2026-11-05T00:00:00Z'::timestamptz
  UNION ALL
  SELECT 'P2_SINCE_1207', links, obs, obs_with_krw FROM base
   WHERE analyzed_at >= '2026-12-07T00:00:00Z'::timestamptz
)
SELECT
  label,
  count(*)                                                     AS snapshots,
  count(*) FILTER (WHERE links IS NOT NULL)                    AS with_link,
  count(*) FILTER (WHERE obs IS NOT NULL)                      AS with_domestic_obs,
  count(*) FILTER (WHERE links IS NOT NULL AND obs IS NOT NULL) AS with_link_and_obs,
  count(*) FILTER (WHERE links IS NOT NULL AND obs IS NULL)     AS link_but_no_obs,
  count(*) FILTER (WHERE links IS NULL AND obs IS NOT NULL)     AS obs_but_no_link,
  count(*) FILTER (WHERE obs_with_krw > 0)                      AS with_krw_obs,
  sum(links)                                                    AS links_total,
  sum(obs)                                                      AS domestic_obs_total
FROM scoped
GROUP BY label
ORDER BY label;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q7  측정 질문   링크의 판정 등급·검증·상태 분포 (링크 축 분모)
--     분모        domestic_product_links 전수 (🔴 스냅샷 축과 다른 분모다)
--     분자        각 조합의 행 수
--     해석        🔴 `match_type` 은 029 의 네 값(EXACT/HIGH_CONFIDENCE/
--                 REVIEW_REQUIRED/NOT_MATCHED)이고 **cross-seller verdict 가
--                 아니다.** `match_truth`(030)는 별 칸이므로 따로 센다.
--                 🔴 `verified` 는 **관리자 승인** 이고 사람 GT 가 아니다.
--     측정불가    링크를 만든 후보의 blocker — 링크 표에 그 칸이 없다
--     권한        SELECT domestic_product_links
-- ──────────────────────────────────────────────────────────────────────────────
SELECT
  match_type,
  COALESCE(match_truth, '(null)')          AS match_truth,
  verified,
  status,
  count(*)                                 AS links,
  count(DISTINCT snapshot_id)              AS snapshots,
  count(DISTINCT source_id)                AS sources
FROM domestic_product_links
GROUP BY match_type, COALESCE(match_truth, '(null)'), verified, status
ORDER BY links DESC;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q8  측정 질문   가격 관측의 출처·통화 분포와 KRW 결측
--     분모        price_observations 전수 (🔴 관측 축)
--     분자        출처×통화 조합의 행 수 · price_krw/price_amount 결측 수
--     해석        🔴 `price_status` 는 **이 표에 없다**(081 이 candidate_reviews
--                 에만 추가했다) ⟹ 국내 price_status 분포는 여기서 구할 수 없다.
--                 🔴 `price_krw IS NULL` 을 「가격이 0」으로 읽지 않는다(040 이
--                 NOT NULL 을 풀었다 — 「금액을 모른다」는 상태가 실재한다).
--     측정불가    price_status · 관측별 검증 상태
--     권한        SELECT price_observations
-- ──────────────────────────────────────────────────────────────────────────────
SELECT
  source,
  currency,
  count(*)                                              AS observations,
  count(DISTINCT snapshot_id)                           AS snapshots,
  count(*) FILTER (WHERE price_amount IS NULL)          AS price_amount_null,
  count(*) FILTER (WHERE price_krw IS NULL)             AS price_krw_null,
  count(*) FILTER (WHERE exchange_rate IS NULL)         AS exchange_rate_null,
  min(checked_at)                                       AS first_checked_at,
  max(checked_at)                                       AS last_checked_at
FROM price_observations
GROUP BY source, currency
ORDER BY observations DESC;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q9  측정 질문   조인에서 «사라지는» 행이 있는가 (고아 측정)
--     분모        각 표 전수
--     분자        snapshot_id NULL 수 «그리고» 존재하지 않는 스냅샷을 가리키는 수
--     해석        🔴🔴 작업지시서의 「snapshot_id 가 NULL 인 고아」는 이 스키마에서
--                 **구조적으로 불가능하다** — 두 표 모두 `snapshot_id uuid not null`
--                 이다. 🔴 대신 **FK 가 없다** ⟹ 삭제된 스냅샷을 가리키는
--                 **dangling 행** 이 실제 위험이고 그것이 조인에서 사라진다.
--                 🟢 그래서 둘을 **같이** 센다 — 전제를 가정하지 않고 확인한다.
--     측정불가    dangling 행이 «언제» 끊겼는지 — 삭제 이력이 없다
--     권한        SELECT product_snapshots · domestic_product_links · price_observations
-- ──────────────────────────────────────────────────────────────────────────────
SELECT 'domestic_product_links' AS tbl,
       count(*)                                                    AS rows_total,
       count(*) FILTER (WHERE l.snapshot_id IS NULL)               AS snapshot_id_null,
       count(*) FILTER (WHERE l.snapshot_id IS NOT NULL
                          AND NOT EXISTS (SELECT 1 FROM product_snapshots s
                                          WHERE s.id = l.snapshot_id)) AS dangling_snapshot
FROM domestic_product_links l
UNION ALL
SELECT 'price_observations',
       count(*),
       count(*) FILTER (WHERE o.snapshot_id IS NULL),
       count(*) FILTER (WHERE o.snapshot_id IS NOT NULL
                          AND NOT EXISTS (SELECT 1 FROM product_snapshots s
                                          WHERE s.id = o.snapshot_id))
FROM price_observations o;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q10 측정 질문   연결 상태가 기간에 따라 달라지는가 (추이)
--     분모        주 단위 스냅샷 수 (searchRun.at 기준)
--     분자        그 주의 링크/관측 보유 스냅샷 수
--     해석        🔴 계측 도입 주(11-05 · 12-07)를 경계로 **칸이 늘어난다** ⟹
--                 그 앞뒤를 하나의 추세선으로 읽지 않는다.
--     측정불가    계측 도입 전 주의 단계값
--     권한        SELECT product_snapshots · domestic_product_links · price_observations
-- ──────────────────────────────────────────────────────────────────────────────
WITH link_agg AS (
  SELECT snapshot_id, count(*) AS links FROM domestic_product_links GROUP BY snapshot_id
),
obs_agg AS (
  SELECT snapshot_id, count(*) AS obs
  FROM price_observations WHERE source = 'DOMESTIC_SHOP' GROUP BY snapshot_id
)
SELECT
  -- 🔴 `CASE` 로 캐스트를 감싼다 — WHERE 가 SELECT 식보다 먼저 평가된다는 보장이 없어
  --    WHERE 의 정규식만으로는 「한 행이 질의를 죽이는」 모양을 막지 못한다.
  date_trunc('week',
    CASE WHEN (s.workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
    AND pg_input_is_valid(s.workspace -> 'searchRun' ->> 'at', 'timestamptz')
    THEN (s.workspace -> 'searchRun' ->> 'at')::timestamptz END) AS analysis_week,
  count(*)                                                               AS snapshots,
  count(l.snapshot_id)                                                   AS with_link,
  count(o.snapshot_id)                                                   AS with_domestic_obs,
  count(*) FILTER (WHERE jsonb_typeof(s.workspace -> 'searchRun' -> 'candidatePool') = 'object')
                                                                         AS with_candidatepool
FROM product_snapshots s
LEFT JOIN link_agg l ON l.snapshot_id = s.id
LEFT JOIN obs_agg  o ON o.snapshot_id = s.id
-- 🔴 `date_trunc` 는 실제 timestamptz 가 필요하다 ⟹ **모양을 먼저 거른다.**
--    한 행이라도 ISO 가 아니면 캐스트가 질의 «전체» 를 죽인다.
WHERE s.workspace -> 'searchRun' ? 'at'
  AND (s.workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
GROUP BY 1
ORDER BY 1;


-- ──────────────────────────────────────────────────────────────────────────────
-- Q11 측정 질문   링크를 «만들 수 있는» 등록부의 상한은 얼마인가
--     분모        domestic_price_sources 전수
--     분자        수집전략 × 활성 조합의 판매처 수 · 그 전략이 만든 링크 수
--     해석        🔴 `AUTO_API`/`AUTO_SCRAPE` 라도 **도메인 어댑터가 없으면
--                 검색이 돌지 않는다**(WU-115 확정 · 코드 기준 어댑터 8).
--                 즉 이 수는 상한의 **상한** 이다.
--                 🔴 판매처 도메인·상호명은 **출력하지 않는다** — 집계만 낸다.
--     측정불가    어댑터 유무 — DB 에 그 칸이 없다(코드에만 있다)
--     권한        SELECT domestic_price_sources · domestic_product_links
-- ──────────────────────────────────────────────────────────────────────────────
WITH link_by_source AS (
  SELECT source_id, count(*) AS links, count(DISTINCT snapshot_id) AS snapshots
  FROM domestic_product_links GROUP BY source_id
)
SELECT
  src.collection_strategy,
  src.enabled,
  count(*)                                        AS sources,
  count(lbs.source_id)                            AS sources_with_links,
  COALESCE(sum(lbs.links), 0)                     AS links,
  COALESCE(sum(lbs.snapshots), 0)                 AS snapshot_link_pairs
FROM domestic_price_sources src
LEFT JOIN link_by_source lbs ON lbs.source_id = src.id
GROUP BY src.collection_strategy, src.enabled
ORDER BY links DESC;
