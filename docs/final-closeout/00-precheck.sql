-- TTAEJYO FINAL CLOSEOUT — migration 085·086·087 적용 «전» 점검 (읽기 전용 · 변경 0)
-- 실행: psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f docs/final-closeout/00-precheck.sql
begin transaction read only;

select current_database() as db, current_user as db_user, split_part(version(), ' ', 2) as pg_version, now() as checked_at;

-- 085 대상: 084 check 존재 · AXIS_SCORE 허용 여부
select c.conname,
       position('''AXIS_SCORE''' in pg_get_constraintdef(c.oid)) > 0 as axis_score_allowed,
       pg_get_constraintdef(c.oid) as def
from pg_constraint c join pg_class t on t.oid = c.conrelid
where t.relname = 'domestic_product_links' and c.conname = 'domestic_product_links_aggregation_basis_check';

-- 086·087 대상: 칸·제약 존재 여부(적용 전 기대값: 둘 다 false)
select
  exists (select 1 from information_schema.columns where table_name = 'candidate_reviews' and column_name = 'candidate_sizes') as has_candidate_sizes,
  exists (select 1 from information_schema.columns where table_name = 'candidate_reviews' and column_name = 'stock_evidence')  as has_stock_evidence,
  exists (select 1 from pg_constraint where conname = 'candidate_reviews_sizes_is_array')            as has_sizes_check,
  exists (select 1 from pg_constraint where conname = 'candidate_reviews_stock_evidence_is_object')  as has_stock_check;

-- 영향 범위(행 수) — 적용 후 같은 값이어야 한다(backfill 0)
select (select count(*) from domestic_product_links) as domestic_product_links_rows,
       (select count(*) from domestic_product_links where aggregation_basis is null) as dpl_basis_null,
       (select count(*) from candidate_reviews) as candidate_reviews_rows;

-- 085 rollback 가능성 판단용: AXIS_SCORE 행 수(적용 전 0 이어야 한다)
select count(*) as axis_score_rows from domestic_product_links where aggregation_basis = 'AXIS_SCORE';

rollback;
