-- 085 적용 «후» 검증(읽기 전용). 기대: axis_score_allowed = true · 행 수 = 사전 점검과 동일
begin transaction read only;
select position('''AXIS_SCORE''' in pg_get_constraintdef(c.oid)) > 0 as axis_score_allowed,
       position('''CODE_CONFIRMED''' in pg_get_constraintdef(c.oid)) > 0
       and position('''SELLER_CONFIRMED''' in pg_get_constraintdef(c.oid)) > 0
       and position('''NAME_ONLY''' in pg_get_constraintdef(c.oid)) > 0
       and position('''NOT_SAME''' in pg_get_constraintdef(c.oid)) > 0
       and position('''SELLER_DIFFERENT''' in pg_get_constraintdef(c.oid)) > 0 as existing_five_kept
from pg_constraint c join pg_class t on t.oid = c.conrelid
where t.relname = 'domestic_product_links' and c.conname = 'domestic_product_links_aggregation_basis_check';
select count(*) as domestic_product_links_rows, count(*) filter (where aggregation_basis is null) as dpl_basis_null from domestic_product_links;
rollback;
