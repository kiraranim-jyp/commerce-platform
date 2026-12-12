-- ════════════════════════════════════════════════════════════════════════════
-- RODM-04 — 10-29 이후 국내 관측 중단의 «시점» 을 좁힌다 (CPO 승인 질의 2개)
-- 🔴 SELECT 전용 · 집계만 · URL·상품명·상호명·가격 원문 **0**
-- 🔴 시간적 선후는 인과의 증명이 아니다 (CPO 명시) — 시점만 좁힌다
-- ════════════════════════════════════════════════════════════════════════════

-- Q12 측정 질문 — 국내 «링크» 는 언제까지 생성됐고, 어떤 샵 유형·현재 활성 상태에서 왔는가?
--   분모 = domestic_product_links 전수 (90행 예상)
--   분자 = 일자 × 수집전략 × 현재 enabled 별 링크 수
--   🔵 그 스냅샷의 searchRun.at 과의 시차도 같이 낸다 (RODM-02 와 같은 형식 가드)
--   측정 불가능 — 중단의 «원인». created_at 은 삽입 시각이고 배포·코드 변경 기록이 아니다
with link_base as (
  select l.created_at,
         l.snapshot_id,
         s.collection_strategy,
         s.enabled as source_enabled_now,
         (case when (ps.workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
                   and pg_input_is_valid(ps.workspace -> 'searchRun' ->> 'at', 'timestamptz')
              then (ps.workspace -> 'searchRun' ->> 'at')::timestamptz end) as run_at
    from domestic_product_links l
    join domestic_price_sources s on s.id = l.source_id
    left join product_snapshots ps on ps.id = l.snapshot_id
)
select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as link_day,
       collection_strategy,
       source_enabled_now,
       count(*)::int                                            as links,
       count(distinct snapshot_id)::int                         as snapshots,
       to_char(min(created_at), 'YYYY-MM-DD HH24:MI')           as first_link,
       to_char(max(created_at), 'YYYY-MM-DD HH24:MI')           as last_link,
       count(*) filter (where run_at is not null)::int          as with_run_at,
       round(avg(extract(epoch from (created_at - run_at)) / 3600.0)::numeric, 1) as avg_hours_after_run
  from link_base
 group by 1, 2, 3
 order by 1 desc, 4 desc;

-- Q13 측정 질문 — 국내 «가격 관측» 은 언제까지 생성됐고 링크 생성과 어떤 시간 관계인가?
--   분모 = price_observations 중 source='DOMESTIC_SHOP' 전수 (280행 예상)
--   분자 = 일자별 관측 수 · 링크 있는/없는 관측 · 링크 생성 이후 경과 시간 · created_at↔checked_at 불일치
--   🔴 fan-out 방지 — 링크는 스냅샷 단위로 «사전 집계» 한 뒤 many:1 로 붙인다
--   측정 불가능 — 수집이 «시도되고 실패» 한 경우. 실패는 행을 남기지 않는다(0 으로 쓰지 않는다)
with obs as (
  select created_at, checked_at, snapshot_id
    from price_observations
   where source = 'DOMESTIC_SHOP'
), link_agg as (
  select snapshot_id,
         min(created_at) as first_link_at,
         max(created_at) as last_link_at
    from domestic_product_links
   group by snapshot_id
)
select to_char(date_trunc('day', o.created_at), 'YYYY-MM-DD') as obs_day,
       count(*)::int                                                   as observations,
       count(distinct o.snapshot_id)::int                              as snapshots,
       count(*) filter (where la.snapshot_id is not null)::int          as obs_with_link,
       count(*) filter (where la.snapshot_id is null)::int              as obs_without_link,
       round(avg(extract(epoch from (o.created_at - la.first_link_at)) / 3600.0)::numeric, 1) as avg_hours_after_first_link,
       count(*) filter (where o.created_at::date <> o.checked_at::date)::int as created_checked_diff_day,
       to_char(min(o.created_at), 'YYYY-MM-DD HH24:MI')                as first_created,
       to_char(max(o.created_at), 'YYYY-MM-DD HH24:MI')                as last_created,
       to_char(min(o.checked_at), 'YYYY-MM-DD HH24:MI')                as first_checked,
       to_char(max(o.checked_at), 'YYYY-MM-DD HH24:MI')                as last_checked
  from obs o
  left join link_agg la on la.snapshot_id = o.snapshot_id
 group by 1
 order by 1 desc;
