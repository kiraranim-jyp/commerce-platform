-- Q16 측정 질문 — 🇰🇷 국내 후보 행의 **고유 URL 수** 와 **검토 자격 재료 보유율**
--   분모 = candidate_reviews 중 market='KR'
--   🔴 행 수 ≠ 고유 URL 수 다(유니크는 `(snapshot_id, candidate_url)` 부분 유니크)
--   🔴🔴 이 표에 `candidate_brand`·`candidate_model_code` 칸이 **없다**(실측) ⟹
--      브랜드·품번 보유율은 **측정 불가** 다. 0 으로 쓰지 않는다
--   🔴 URL·제목을 내지 않는다 — 집계만
select count(*)::int                                                     as rows_kr,
       count(distinct candidate_url)::int                                as distinct_urls,
       count(distinct snapshot_id)::int                                  as distinct_snapshots,
       count(*) filter (where candidate_title is not null
                          and btrim(candidate_title) <> '')::int         as has_title,
       count(*) filter (where candidate_domain is not null)::int          as has_domain,
       count(*) filter (where match_truth is not null)::int               as has_match_truth,
       count(*) filter (where jsonb_typeof(match_reasons) = 'array'
                          and jsonb_array_length(match_reasons) > 0)::int as has_reasons,
       count(*) filter (where jsonb_typeof(blockers) = 'array'
                          and jsonb_array_length(blockers) > 0)::int      as has_blockers,
       count(*) filter (where match_truth is not null
                          or (jsonb_typeof(match_reasons) = 'array'
                              and jsonb_array_length(match_reasons) > 0))::int as has_identity_material,
       count(*) filter (where price_status = 'VERIFIED_CURRENT')::int     as verified_current,
       count(*) filter (where price_status is null)::int                  as price_status_null,
       count(*) filter (where sold_out is true)::int                      as sold_out_true,
       count(*) filter (where sold_out is null)::int                      as sold_out_null,
       count(*) filter (where image_url is not null)::int                 as has_image
  from candidate_reviews
 where market = 'KR';
