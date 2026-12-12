-- ════════════════════════════════════════════════════════════════════════════
-- 🔴🔴 **초안이다. 적용하지 않았다.** (CPO 작업지시서 v7 PART 4 — migration 실행 금지)
-- ════════════════════════════════════════════════════════════════════════════
-- 적용이 승인되면 이 파일을 그대로
--   packages/database/prisma/migrations_manual/084_domestic_product_links_aggregation_basis.sql
-- 로 옮긴다(083 이 마지막 번호 · 084 는 비어 있다). 🔴 사람이 손으로 적용한다.
--
-- 목적  국내 «가격 집계 자격» 의 근거와 출처를 영속 링크에 보존한다.
--       지금은 `crossSellerAxes` 가 요청 안에서 죽어(match.ts:677 → 소비 :2543 →
--       upsert :2625 입력에 칸 없음) D1 의 「브랜드+품번+상품명」을 영속 축에서
--       구분할 수 없다(운영 전수 90 링크 실측 · 복원 재료 2/12).
--
-- 🔴 이 migration 이 **하지 않는** 것
--   · backfill 0 — 기존 행은 **null** 로 남는다(= 「이 행을 자격 해석기로 본 적이 없다」)
--     030(match_truth)·055(cross_seller_verdict)·056(vision_*)이 세운 그 원칙 그대로다.
--   · 동일상품 판정(`match_truth` · `verified` · `cross_seller_verdict`) **변경 0**
--   · `priceTierFromLink` 산출 **변경 0**
--   · index 추가 0 (읽기는 `domestic_product_links_snapshot_idx` 로 스냅샷을 먼저 좁힌
--     뒤 행마다 읽는다 — 이 칸으로 거르는 질의가 없다. 생기면 그때 별도 migration)
--
-- 🔴 어휘를 **새로 만들지 않는다** — 다섯 값은 운영 owner
--    `apps/admin/src/app/api/price-history/_lib/domestic-price-aggregation-basis.ts`
--    의 `DomesticAggregationBasis` 그대로다(두 번째 어휘를 만들면 둘이 갈라진다).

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
