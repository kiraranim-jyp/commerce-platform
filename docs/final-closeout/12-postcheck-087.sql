-- 087 적용 «후» 검증(읽기 전용). 기대: 칸 jsonb · 제약에 schema 1 조건 · 값 있는 행 0(backfill 0) · 086 칸 유지
begin transaction read only;
select data_type, is_nullable from information_schema.columns where table_name = 'candidate_reviews' and column_name = 'stock_evidence';
select pg_get_constraintdef(oid) as stock_check,
       position('coalesce' in lower(pg_get_constraintdef(oid))) > 0 as schema_key_required
from pg_constraint where conname = 'candidate_reviews_stock_evidence_is_object';
select count(*) as candidate_reviews_rows, count(stock_evidence) as rows_with_stock, count(candidate_sizes) as rows_with_sizes from candidate_reviews;
rollback;
