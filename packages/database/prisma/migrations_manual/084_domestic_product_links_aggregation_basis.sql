-- ════════════════════════════════════════════════════════════════════════════
-- 084 — domestic_product_links 에 **가격 집계 자격 근거 + 출처** 두 칸
-- ════════════════════════════════════════════════════════════════════════════
-- 🔴 **사람이 손으로 적용한다**(이 저장소에는 migration 러너가 없다).
-- 🔴 **아직 Production 에 적용되지 않았다** — 적용 여부는 별도 결정이다(V8 PART 8).
-- 🟢 적용 «전» 에 배포해도 안전하다 — 저장 계층이 「컬럼이 없을 때에만」 그 칸을 빼고
--    재시도한다(`domestic-product-link.ts` · 055/056 선례와 같은 모양).
--
-- 목적  국내 «가격 집계 자격» 의 근거와 **그 근거의 출처** 를 영속 링크에 보존한다.
--       지금은 `crossSellerAxes` 가 요청 안에서 죽어 D1 의 「브랜드+품번+상품명」을
--       영속 축에서 구분할 수 없다(운영 전수 90 링크 실측 · 복원 재료 2/12).
--       그리고 `verified = true` 는 **엔진 자동확정**(`auto_confirm` · 실측 54/54)인데
--       그것이 「판매자 확정」과 같은 모양이어서 신뢰 수준이 조용히 올라갔다.
--
-- 🔴 이 migration 이 **하지 않는** 것
--   · backfill 0 — 기존 행은 **null** 로 남는다(= 「이 행을 자격 해석기로 본 적이 없다」).
--     030(match_truth)·055(cross_seller_verdict)·056(vision_*)이 세운 그 원칙 그대로다.
--     🟢 읽는 쪽이 null 이면 **전과 똑같이** `match_truth`·`verified` 로 재계산한다.
--   · 동일상품 판정(`match_truth` · `verified` · `cross_seller_verdict`) **변경 0**
--   · `priceTierFromLink` 산출 **변경 0** · threshold·8축 **변경 0**
--   · index 추가 0 (이 칸으로 거르는 질의가 없다 — 생기면 그때 별도 migration)
--
-- 🔴 어휘를 **새로 만들지 않는다** — 다섯 값·네 값은 운영 owner
--    `apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis.ts`
--    의 `DomesticAggregationBasis` · `DomesticAggregationBasisSource` 그대로다.
--
-- 🟢 **검증 이력** — PostgreSQL **17.6** 격리 인스턴스에서 15항 전부 통과
--    (`scripts/v8-migration-084-pg176.mjs` · 결과
--     `docs/project-management/reports/V8-PART4-PG176-RESULT.json`).
--    🔴 같은 **버전** 에서 증명한 것이고 운영 DB 의 데이터·RLS·동시성은 다르다.
-- 🟢 되돌리기 — `docs/project-management/reports/V7-MIGRATION-084-ROLLBACK.sql`
-- ════════════════════════════════════════════════════════════════════════════

alter table domestic_product_links
  add column if not exists aggregation_basis text,
  add column if not exists aggregation_basis_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'domestic_product_links_aggregation_basis_check'
  ) then
    alter table domestic_product_links
      add constraint domestic_product_links_aggregation_basis_check
      check (aggregation_basis is null or aggregation_basis in (
        'CODE_CONFIRMED', 'SELLER_CONFIRMED', 'NAME_ONLY', 'NOT_SAME', 'SELLER_DIFFERENT'
      ));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'domestic_product_links_aggregation_basis_source_check'
  ) then
    alter table domestic_product_links
      add constraint domestic_product_links_aggregation_basis_source_check
      check (aggregation_basis_source is null or aggregation_basis_source in (
        'JUDGEMENT_EVIDENCE', 'JUDGEMENT_AUTO_CONFIRM', 'SELLER_REVIEW', 'UNRESOLVED'
      ));
  end if;
end $$;

comment on column domestic_product_links.aggregation_basis is
  '국내 «가격 집계 자격» 의 근거. 운영 owner domestic-price-aggregation-basis.ts 의 DomesticAggregationBasis 와 같은 다섯 값. null = 이 행을 자격 해석기로 본 적이 없다(= 미확인). 🔴 UNRESOLVED 같은 값으로 메우지 않는다 — 「해석기가 보고 근거가 없다고 결론낸 것」과 「본 적이 없는 것」은 다르다. backfill 없음. 🔴 동일상품 판정이 아니다 — match_truth 를 덮지 않는다.';

comment on column domestic_product_links.aggregation_basis_source is
  '그 근거를 누가 말했는가. JUDGEMENT_EVIDENCE = 판정기의 근거축(crossSellerAxes)·matchTruth. JUDGEMENT_AUTO_CONFIRM = 엔진 자동 확정(verified=true 는 decideCandidateEvidence 의 auto_confirm 이고 «사람» 이 아니다). SELLER_REVIEW = 사람이 화면에서 확정(match_reasons 의 「사람 확인: 」 표식 · candidate_reviews.human_verdict). UNRESOLVED = 행을 쓰면서도 출처를 특정할 수 없었다. null = 본 적이 없다. backfill 없음.';
