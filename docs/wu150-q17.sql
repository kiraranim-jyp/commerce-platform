-- Q17 측정 질문 — 🇰🇷 KR 행의 분모를 «네 축» 으로 다시 센다
--   🔴 행 ≠ 고유 URL ≠ 고유 스냅샷 ≠ 고유 (스냅샷,URL) 쌍 — 넷을 섞지 않는다
--   🔴 URL·제목·판매처명을 내지 않는다 — 집계만
select count(*)::int                                                   as rows_kr,
       count(distinct snapshot_id)::int                                 as distinct_snapshots,
       count(distinct candidate_url)::int                               as distinct_urls,
       count(distinct (snapshot_id::text || '|' || candidate_url))::int  as distinct_pairs,
       count(*) filter (where snapshot_id is null)::int                  as snapshot_null
  from candidate_reviews
 where market = 'KR';

-- Q17b 측정 질문 — 그 KR 행의 판정 분포 셋
select coalesce(system_verdict,'(null)')  as system_verdict,
       coalesce(human_verdict,'(null)')   as human_verdict,
       coalesce(price_tier,'(null)')      as price_tier,
       coalesce(source,'(null)')          as source,
       count(*)::int                      as rows,
       count(distinct candidate_url)::int as urls
  from candidate_reviews
 where market = 'KR'
 group by 1,2,3,4
 order by rows desc;
