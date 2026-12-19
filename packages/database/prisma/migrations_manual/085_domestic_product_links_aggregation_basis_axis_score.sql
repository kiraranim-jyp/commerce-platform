-- ════════════════════════════════════════════════════════════════════════════
-- 085 — domestic_product_links.aggregation_basis 에 'AXIS_SCORE' 를 허용한다
-- ════════════════════════════════════════════════════════════════════════════
-- 🔴 **사람이 손으로 적용한다**(이 저장소에는 migration 러너가 없다).
-- 🔴 **아직 Production 에 적용되지 않았다** — 적용은 배포 단계에서 별도 승인한다(CPO 2026-12-16).
-- 🟢 적용 «전» 에 배포해도 안전하다 — 저장 계층(`domestic-product-link.ts`)이
--    「AXIS_SCORE 가 이 check 에 막히면 그 칸만 null 로 바꿔 재시도」한다
--    (084/055/056 의 「칸이 없으면 빼고 재시도」와 같은 모양 · 결과는 085 이전 동작과 같다).
--
-- 목적  축 점수 SAME(판정 SAME · 핵심 조합 브랜드+품번/브랜드+상품명 없음)의 집계 근거를
--       **그 이름 그대로** 보존한다. 지금은 084 check 에 값이 없어 null 로 저장되고,
--       읽는 쪽(market-intelligence)이 null 을 matchTruth 로 재계산해 **NAME_ONLY** 로 읽는다
--       ⟹ 셀러에게 「상품명만 일치」라는 **틀린 사유** 가 나간다(자격은 같다 · 사유만 틀린다).
--
-- 🔴 이 migration 이 **하지 않는** 것
--   · 기존 다섯 값(CODE_CONFIRMED · SELLER_CONFIRMED · NAME_ONLY · NOT_SAME · SELLER_DIFFERENT) 변경 0
--   · 기존 행 변경 0 · backfill 0 — null 행은 null 그대로(= 「본 적이 없다」 · 084 원칙)
--   · match_truth(030) 변경 0 — 축 점수 값을 match_truth 에 넣지 않는다(의미 보존 · CPO 4-2)
--   · aggregation_basis_source check 변경 0
--
-- 🔴 어휘는 운영 owner `apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis.ts`
--    의 `DomesticAggregationBasis`(shared `domestic-aggregation-basis.ts`) 그대로다.
--
-- 🟢 멱등 — check 가 이미 'AXIS_SCORE' 를 허용하면 **아무것도 하지 않는다**.
-- 🟢 원자성 — 한 트랜잭션 안에서 drop → add 한다(중간 실패 시 084 check 가 그대로 남는다).
-- 🟢 되돌리기 — `docs/core-sprint-3/MIGRATION-085-ROLLBACK.sql`
--    (🔴 AXIS_SCORE 행이 있으면 **스스로 중단** 한다 — 데이터를 지우거나 바꾸지 않는다).
-- 🟢 검증 — PostgreSQL 17.6 격리 인스턴스 · `scripts/core-sprint3-migration-085-pg176.mjs`
--    결과 `docs/core-sprint-3/MIGRATION-085-PG176-RESULT.json`.
-- ════════════════════════════════════════════════════════════════════════════

begin;

do $$
declare
  current_def text;
begin
  select pg_get_constraintdef(c.oid) into current_def
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  where t.relname = 'domestic_product_links'
    and c.conname = 'domestic_product_links_aggregation_basis_check';

  -- 🔴 084 가 없으면 이 migration 의 전제가 없다 — 칸을 새로 만들지 않고 중단한다.
  if current_def is null then
    raise exception using
      errcode = 'TJ085',
      message = '085: domestic_product_links_aggregation_basis_check 가 없다 — 084 를 먼저 적용하라';
  end if;

  -- 🟢 이미 허용하면 끝(재실행 멱등).
  if position('''AXIS_SCORE''' in current_def) > 0 then
    raise notice '085: 이미 AXIS_SCORE 를 허용한다 — 변경 없음';
    return;
  end if;

  alter table domestic_product_links
    drop constraint domestic_product_links_aggregation_basis_check;
  alter table domestic_product_links
    add constraint domestic_product_links_aggregation_basis_check
    check (aggregation_basis is null or aggregation_basis in (
      'CODE_CONFIRMED', 'SELLER_CONFIRMED', 'NAME_ONLY', 'AXIS_SCORE', 'NOT_SAME', 'SELLER_DIFFERENT'
    ));
end $$;

comment on column domestic_product_links.aggregation_basis is
  '국내 «가격 집계 자격» 의 근거. 운영 owner domestic-price-aggregation-basis.ts 의 DomesticAggregationBasis 와 같은 여섯 값(085 에서 AXIS_SCORE 추가 = 판정 SAME 이지만 핵심 조합(브랜드+품번·브랜드+상품명)이 없는 축 점수 근거 · 판매자 확인 전 집계 제외). null = 이 행을 자격 해석기로 본 적이 없다(= 미확인). backfill 없음. 🔴 동일상품 판정이 아니다 — match_truth 를 덮지 않는다.';

commit;
