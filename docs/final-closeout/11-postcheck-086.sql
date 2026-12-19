-- 086 적용 «후» 검증(읽기 전용). 기대: 칸 jsonb · 제약 존재 · 값 있는 행 0(backfill 0) · 행 수 동일
begin transaction read only;
select data_type, is_nullable from information_schema.columns where table_name = 'candidate_reviews' and column_name = 'candidate_sizes';
select pg_get_constraintdef(oid) as sizes_check from pg_constraint where conname = 'candidate_reviews_sizes_is_array';
select count(*) as candidate_reviews_rows, count(candidate_sizes) as rows_with_sizes from candidate_reviews;
rollback;
