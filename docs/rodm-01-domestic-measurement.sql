-- ════════════════════════════════════════════════════════════════════════════
-- RODM-01 — 국내 후보 연결 상태 측정 SQL (초안 · 실행 전)
-- CPO 작업지시서 DOMESTIC READ-ONLY MEASUREMENT (2026-12-11)
-- ════════════════════════════════════════════════════════════════════════════
--
-- 🔴 이 파일은 **아직 실행되지 않았다.** 운영 DB 접속 0 · SELECT 실행 0.
-- 🔴 SELECT 전용 — INSERT/UPDATE/DELETE/UPSERT/DDL/RPC/함수생성 **0**.
-- 🔴 출력하지 않는 것 — 원본 URL · 상품 제목 · 상호명 · 판매처 도메인 · 브랜드명.
--    모든 질의가 **집계 숫자** 만 돌려준다(개수 · 분포 · 기간).
-- 🔴 NULL · 고아 · 미관측을 **0 으로 치환하지 않는다** — 각각 자기 칸으로 센다.
--
-- ── 기간 기준(섞지 않는다) ──────────────────────────────────────────────────
--   P1  2026-11-05 이후  producers / funnel / producerMarkets / weakDropped
--   P2  2026-12-07 이후  위 + candidatePool(수집 단계표)
--   🔴 기간 축은 `workspace->'searchRun'->>'at'` 이다. **`updated_at` 이 아니다** —
--      `saveSnapshotSearchRun` 이 쓰기마다 `updated_at` 을 갱신하므로 그 칸은
--      「분석 시각」이 아니다(셀러 편집과 구별되지 않는다).
--   🔴 P1 과 P2 의 분모가 다르다 ⟹ **하나의 전환율로 합산하지 않는다.**
--
-- ── 실행 전 필요한 권한(전 질의 공통) ───────────────────────────────────────
--   SELECT on  product_snapshots · domestic_product_links ·
--              price_observations · domestic_price_sources
--   🔴 RLS 가 네 표 전부에 켜져 있고 `CREATE POLICY` 가 확인되지 않았다 ⟹
--      SELECT 만 부여한 일반 역할은 **행을 0건 돌려받을 수 있다**(deny-all).
--      → 설계 문서 `docs/RODM-01-READONLY-MEASUREMENT.md` §4·§6 참조.
--   🔴 쓰기 권한 불필요 · DDL 불필요 · 함수 생성 불필요.
--
-- ── fan-out 방지 원칙 ───────────────────────────────────────────────────────
--   🔴 snapshot → link → observation 을 **한 번에 JOIN 해서 행을 세지 않는다.**
--      링크가 N 개이고 관측이 M 개면 단순 조인은 N×M 행을 만들어 두 수를 모두
--      부풀린다. 아래 B 층은 테이블별 **사전 집계 CTE** 로만 묶는다.
--   🟢 구조적 보증 — `domestic_product_links` 에 `unique (snapshot_id, source_id)`
--      가 있어 (스냅샷, 판매처) 중복 링크는 생기지 않는다. 관측에는 그런 제약이
--      없으므로 관측 쪽은 **반드시** 사전 집계한다.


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
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at')
                         >= '2026-11-05T00:00:00Z')                    AS p1_since_1105,
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'at')
                         >= '2026-12-07T00:00:00Z')                    AS p2_since_1207,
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
  WHERE (workspace -> 'searchRun' ->> 'at') >= '2026-11-05T00:00:00Z'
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
  WHERE (workspace -> 'searchRun' ->> 'at') >= '2026-11-05T00:00:00Z'
    AND jsonb_typeof(workspace -> 'searchRun' -> 'funnel') = 'object'
)
SELECT
  m.key                                                          AS market,
  count(*)                                                       AS runs_with_funnel,
  sum((m.value ->> 'candidates')::numeric)                       AS candidates,
  sum((m.value ->> 'SAME')::numeric)                             AS same_cnt,
  sum((m.value ->> 'PRESUMED_SAME')::numeric)                    AS presumed_same_cnt,
  sum((m.value ->> 'SIMILAR')::numeric)                          AS similar_cnt,
  sum((m.value ->> 'CONFLICT')::numeric)                         AS conflict_cnt,
  sum((m.value ->> 'withPrice')::numeric)                        AS with_price,
  sum((m.value ->> 'sameOrPresumedWithPrice')::numeric)          AS same_or_presumed_with_price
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
  sum((workspace -> 'searchRun' ->> 'weakDropped')::numeric)     AS weak_dropped_total,
  count(*) FILTER (WHERE (workspace -> 'searchRun' ->> 'weakDropped')::numeric > 0)
                                                                AS runs_nonzero
FROM product_snapshots
WHERE (workspace -> 'searchRun' ->> 'at') >= '2026-11-05T00:00:00Z'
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
  WHERE (workspace -> 'searchRun' ->> 'at') >= '2026-12-07T00:00:00Z'
    AND jsonb_typeof(workspace -> 'searchRun' -> 'candidatePool' -> 'byProducer') = 'object'
)
SELECT
  b.key                                                 AS producer,
  count(*)                                              AS runs_with_producer,
  sum((b.value ->> 'supplied')::numeric)                AS supplied,
  sum((b.value ->> 'accepted')::numeric)                AS accepted,
  sum((b.value ->> 'usable')::numeric)                  AS usable,
  sum((b.value ->> 'miEligible')::numeric)              AS mi_eligible,
  sum((b.value ->> 'fetchCalls')::numeric)              AS fetch_calls,
  sum((b.value ->> 'overLimit')::numeric)               AS not_fetched_over_limit,
  sum((b.value ->> 'dropInput')::numeric)               AS drop_input,
  sum((b.value ->> 'droppedTotal')::numeric)            AS dropped_total,
  sum((b.value ->> 'alreadyCandidate')::numeric)        AS already_candidate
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
  WHERE (workspace -> 'searchRun' ->> 'at') >= '2026-12-07T00:00:00Z'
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
    (s.workspace -> 'searchRun' ->> 'at') AS analyzed_at,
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
   WHERE analyzed_at >= '2026-11-05T00:00:00Z'
  UNION ALL
  SELECT 'P2_SINCE_1207', links, obs, obs_with_krw FROM base
   WHERE analyzed_at >= '2026-12-07T00:00:00Z'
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
    CASE WHEN (s.workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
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
  AND (s.workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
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
