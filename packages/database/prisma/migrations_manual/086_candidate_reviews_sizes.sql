-- ════════════════════════════════════════════════════════════════════════════
-- 086 — KIDS MI SPRINT 6: `candidate_reviews` 에 후보 사이즈 선택지 보존
-- ════════════════════════════════════════════════════════════════════════════
--
-- 🔴 왜 필요한가
--   SPRINT 5 가 해외 후보의 사이즈 선택지를 MI(소싱 평가)까지 연결했다.
--   그런데 재진입(GET)은 이 표의 행으로 후보를 복원하고, 이 표에 사이즈 칸이 없다
--   ⟹ 재진입하면 사이즈가 사라져 공식 후보가 전부 「사이즈 호환 미확인」 참고 후보로 떨어진다
--   (같은 후보가 최초 분석과 재조회에서 다른 분류를 받는다).
--
-- 🟢 담는 것: 후보 페이지의 **구매 선택지로 나온 사이즈 원문 목록**(JSON 배열 · 문자열).
--    정규화 사이즈 · 호환 판정은 **저장하지 않는다** — 원문에서 같은 함수로 다시 계산된다
--    (규칙이 바뀌면 저장값과 계산값이 갈라지지 않게).
--
-- 🔴 지킨 것
--   · nullable · 기본값 없음 — null 은 「사이즈 없음」이 아니라 「미수집」이다
--   · backfill 금지 — 기존 행은 null 그대로(소급 수정 금지)
--   · 판정·가격 집계 입력이 아니다(소싱 평가의 사이즈 호환 축만 읽는다)
--   · 앱 코드는 이 칸이 «없는» DB 에서도 동작한다(칸 없음 오류면 이 칸만 빼고 다시 쓴다)
--
-- 🔴 적용은 별도 승인 사항이다(Production 적용 금지 · 이 파일은 작성만).
-- ════════════════════════════════════════════════════════════════════════════

begin;

alter table candidate_reviews add column if not exists candidate_sizes jsonb;

alter table candidate_reviews drop constraint if exists candidate_reviews_sizes_is_array;
alter table candidate_reviews add constraint candidate_reviews_sizes_is_array
  check (candidate_sizes is null or jsonb_typeof(candidate_sizes) = 'array');

comment on column candidate_reviews.candidate_sizes is
  'KIDS MI SPRINT 6 — 후보 페이지 구매 선택지 사이즈 원문(JSON 문자열 배열). null 은 미수집. 정규화·호환 판정은 저장하지 않고 재계산한다. backfill 금지.';

commit;
