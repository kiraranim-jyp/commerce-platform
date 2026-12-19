-- 087 되돌리기 — 🔴 stock_evidence 칸의 값(latest · lastSuccess 재고 근거)이 사라진다. 자동 실행 금지 · 승인 후에만.
-- 되돌린 뒤 앱은 「칸 없음」 폴백으로 동작한다(재고 근거 저장 건너뜀 · 재진입 시 재고 미확인).
begin;
alter table candidate_reviews drop constraint if exists candidate_reviews_stock_evidence_is_object;
alter table candidate_reviews drop column if exists stock_evidence;
commit;
