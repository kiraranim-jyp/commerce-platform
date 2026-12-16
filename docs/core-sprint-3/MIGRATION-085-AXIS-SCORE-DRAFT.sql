-- ════════════════════════════════════════════════════════════════════════════
-- 🔴🔴 제안 초안 — **적용하지 않는다**(CORE SPRINT 3 세션 5 · CPO 최종 판정 B · 승인 전 적용 금지)
-- ════════════════════════════════════════════════════════════════════════════
-- 목적  domestic_product_links.aggregation_basis 에 축 점수 근거 'AXIS_SCORE' 를 허용한다.
-- 배경  084 check = CODE_CONFIRMED · SELLER_CONFIRMED · NAME_ONLY · NOT_SAME · SELLER_DIFFERENT.
--       축 점수 SAME(판정 SAME · 핵심 조합 없음)은 그 다섯 어디에도 맞지 않는다 ⟹ 현재 코드는
--       저장 경계(storableAggregationBasis)에서 **null** 로 적는다(위장 금지 · 낡은 값 덮어쓰기).
-- 영향  쓰기: run-domestic-price-check → upsertDomesticProductLink 1곳.
--       읽기: market-intelligence(:416 — null 이면 matchTruth 폴백 ⟹ 제외 · AXIS_SCORE 를 읽어도 제외 · 결과 동일).
--       화면: 저장 행 근거 칸을 직접 그리는 소비처 0(전수 grep) · transient 는 이미 AXIS_SCORE 를 받는다.
--       하위 호환: check 를 «넓히기만» 한다 — 기존 행·값 변경 0 · backfill 0.
-- 🔴 4-G 이후에는 셀러 확인 전 후보가 정식 링크로 저장되지 않으므로 이 값이 저장될 일이 드물다 —
--    적용 필요성 자체를 4-G 와 함께 판단한다.
-- 롤백  아래 drop/add 를 084 의 다섯 값으로 되돌린다(AXIS_SCORE 행이 있으면 null 로 먼저 바꾼 뒤).

alter table domestic_product_links
  drop constraint if exists domestic_product_links_aggregation_basis_check;

alter table domestic_product_links
  add constraint domestic_product_links_aggregation_basis_check
  check (aggregation_basis is null or aggregation_basis in (
    'CODE_CONFIRMED', 'SELLER_CONFIRMED', 'NAME_ONLY', 'AXIS_SCORE', 'NOT_SAME', 'SELLER_DIFFERENT'
  ));

-- (선택 · 별도 결정) match_truth(030 check)에는 축 점수 어휘가 없다. 지금 축 점수 SAME 의 matchTruth 는
-- TEXT_CONFIRMED 이고 CPO A-4(「TEXT_CONFIRMED 는 정확한 상품명일 때만」)와 맞지 않는다.
-- 새 match_truth 값은 priceTierFromLink · 표시 등급 · 18개 이상 소비처에 걸쳐 의미가 바뀌므로
-- 이 초안에 넣지 않았다 — 인계 문서 §11-3 결정 요청.
