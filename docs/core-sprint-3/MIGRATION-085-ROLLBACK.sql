-- ════════════════════════════════════════════════════════════════════════════
-- 085 되돌리기 — aggregation_basis check 를 084 의 다섯 값으로 되돌린다
-- ════════════════════════════════════════════════════════════════════════════
-- 🔴🔴 **데이터를 지우거나 바꾸지 않는다.** AXIS_SCORE 행이 하나라도 있으면 **스스로 중단** 한다
--    (SQLSTATE TJ086). 그 행을 어떻게 할지는 사람이 정한다 — null 로 덮으면 「본 적이 없다」로
--    의미가 바뀌고, NAME_ONLY 로 덮으면 근거를 위장하게 된다(둘 다 금지).
-- 🟢 멱등 — 이미 084 모양이면 아무것도 하지 않는다.
-- ════════════════════════════════════════════════════════════════════════════

begin;

do $$
declare
  current_def text;
  axis_rows bigint;
begin
  select pg_get_constraintdef(c.oid) into current_def
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  where t.relname = 'domestic_product_links'
    and c.conname = 'domestic_product_links_aggregation_basis_check';

  if current_def is null or position('''AXIS_SCORE''' in current_def) = 0 then
    raise notice '085 rollback: 이미 084 모양이다 — 변경 없음';
    return;
  end if;

  select count(*) into axis_rows from domestic_product_links where aggregation_basis = 'AXIS_SCORE';
  if axis_rows > 0 then
    raise exception using
      errcode = 'TJ086',
      message = format('085 rollback 중단: AXIS_SCORE 행 %s건이 있다 — 데이터를 바꾸지 않는다(사람이 처리 방침을 정한다)', axis_rows);
  end if;

  alter table domestic_product_links
    drop constraint domestic_product_links_aggregation_basis_check;
  alter table domestic_product_links
    add constraint domestic_product_links_aggregation_basis_check
    check (aggregation_basis is null or aggregation_basis in (
      'CODE_CONFIRMED', 'SELLER_CONFIRMED', 'NAME_ONLY', 'NOT_SAME', 'SELLER_DIFFERENT'
    ));
end $$;

commit;
