-- Q15 측정 질문 — `candidate_reviews` 에 **국내 후보 행이 실재하는가**, 그리고
--                 source × market × 판정 분포는 무엇인가?
--   분모 = candidate_reviews 전수
--   분자 = source × market 별 행 수 · 시스템 판정 · 사람 판정 · 가격 보유 · tier
--   🔴 URL·상품명·상호명을 내지 않는다 — 집계만
--   🔴 사람 판정과 시스템 판정을 **합산하지 않는다**(WU-131 양방향 계약)
--   측정 불가능 — 이 표에 없는 후보(담기지 못한 것)의 수. 「0 행」을 「후보 0」으로 읽지 않는다
with r as (
  select coalesce(source, '(null)')                                  as source,
         coalesce(market, '(null)')                                  as market,
         coalesce(system_verdict, '(null)')                          as system_verdict,
         coalesce(human_verdict, '(null)')                            as human_verdict,
         coalesce(price_tier, '(null)')                              as price_tier,
         (price_amount is not null)                                  as has_price,
         (price_currency = 'KRW')                                    as krw,
         (reviewed_at is not null)                                   as reviewed
    from candidate_reviews
)
select source,
       market,
       count(*)::int                                             as rows_total,
       count(*) filter (where has_price)::int                     as with_price,
       count(*) filter (where krw)::int                           as krw_price,
       count(*) filter (where reviewed)::int                      as human_reviewed,
       count(*) filter (where human_verdict = 'SAME')::int         as human_same,
       count(*) filter (where human_verdict = 'SIMILAR')::int      as human_similar,
       count(*) filter (where human_verdict = 'DIFFERENT')::int    as human_different,
       count(*) filter (where human_verdict = 'UNDECIDED')::int    as human_undecided,
       count(*) filter (where system_verdict = 'SAME')::int        as sys_same,
       count(*) filter (where system_verdict = 'PRESUMED_SAME')::int as sys_presumed,
       count(*) filter (where system_verdict = 'SIMILAR')::int      as sys_similar,
       count(*) filter (where system_verdict = 'CONFLICT')::int     as sys_conflict,
       count(*) filter (where system_verdict = '(null)')::int       as sys_null,
       count(*) filter (where price_tier = 'EXACT')::int            as tier_exact,
       count(*) filter (where price_tier = 'COMPARISON')::int       as tier_comparison,
       count(*) filter (where price_tier = '(null)')::int           as tier_null
  from r
 group by source, market
 order by rows_total desc, source, market;
