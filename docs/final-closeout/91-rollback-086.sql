-- 086 되돌리기 — 🔴 candidate_sizes 칸의 값이 사라진다(그 칸 외 데이터 영향 0). 자동 실행 금지 · 승인 후에만.
-- 087 이 적용돼 있어도 독립적으로 되돌릴 수 있다(칸·제약이 겹치지 않는다).
begin;
alter table candidate_reviews drop constraint if exists candidate_reviews_sizes_is_array;
alter table candidate_reviews drop column if exists candidate_sizes;
commit;
