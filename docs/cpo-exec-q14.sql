-- Q14 측정 질문 — 「국내 후보 80건」은 **어느 생산자** 가 만들었는가?
--   분모 = P1(2026-11-05 이후 · searchRun.at 기준) 스냅샷의 `producerMarkets`
--   분자 = 생산자별 KR / OVERSEAS / UNKNOWN_MARKET 후보 «수의 합»
--   🔴 이것은 **실행별 카운터의 합** 이다 — 고유 후보 수가 아니다(같은 URL 이 여러 실행에
--      나오면 여러 번 세어진다). 그 분해는 영속 데이터에 **없다**
--   🔴 가격·판정은 이 칸에 없다 — `producerMarketCut` 는 개수만 담는다(route.ts:542)
--   측정 불가능 — 후보 URL · snapshot 단위 후보 식별 · 후보별 판정 · DB 가격 관측 연결
with runs as (
  select id,
         workspace -> 'searchRun' -> 'producerMarkets' as pm
    from product_snapshots
   where (workspace -> 'searchRun') is not null
     and jsonb_typeof(workspace -> 'searchRun') = 'object'
     and (case when (workspace -> 'searchRun' ->> 'at') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
                 and pg_input_is_valid(workspace -> 'searchRun' ->> 'at', 'timestamptz')
            then (workspace -> 'searchRun' ->> 'at')::timestamptz end)
         >= '2026-11-05T00:00:00Z'::timestamptz
), pairs as (
  select r.id, p.key as producer, p.value as mk
    from runs r
    cross join lateral jsonb_each(case when jsonb_typeof(r.pm) = 'object' then r.pm else '{}'::jsonb end) as p(key, value)
)
select producer,
       count(*)::int                                                                 as runs_with_key,
       count(*) filter (where jsonb_typeof(mk) <> 'object')::int                      as rows_not_object,
       sum(case when jsonb_typeof(mk -> 'KR') = 'number' then (mk ->> 'KR')::numeric end)             as kr,
       sum(case when jsonb_typeof(mk -> 'OVERSEAS') = 'number' then (mk ->> 'OVERSEAS')::numeric end) as overseas,
       sum(case when jsonb_typeof(mk -> 'UNKNOWN_MARKET') = 'number' then (mk ->> 'UNKNOWN_MARKET')::numeric end) as unknown_market,
       count(*) filter (where jsonb_typeof(mk -> 'KR') = 'number' and (mk ->> 'KR')::numeric > 0)::int as runs_kr_nonzero
  from pairs
 group by producer
 order by kr desc nulls last, producer;
