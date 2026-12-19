-- ════════════════════════════════════════════════════════════════════════════
-- 087 — KIDS MI SPRINT 17: `candidate_reviews` 에 해외 판매처 재고 근거 보존
-- ════════════════════════════════════════════════════════════════════════════
--
-- 🔴 왜 필요한가
--   SPRINT 16 이 해외 SAME 후보의 재고(Shopify 상품 옵션 정보)를 확인해 원가 비교의
--   공식/참고 분류에 연결했다. 그런데 그 근거는 분석(POST) 응답에만 있고, 재진입(GET)은
--   이 표의 행으로 후보를 복원한다 ⟹ 새로 열면 재고 근거가 사라져 같은 후보가
--   최초 분석과 재조회에서 다른 분류를 받는다.
--
-- 🟢 담는 것(JSON 객체 하나 · schema 1):
--     latest       가장 최근 확인 «시도» 결과(실패 사유 포함)
--     lastSuccess  가장 최근 «응답을 읽은» 결과(분류에 쓰는 근거) — 없으면 null
--   각 결과 = 상품 단위 상태 · 변형별 상태 · 사이즈별 상태와 연결 방식 · 출처(SHOPIFY_JS) ·
--             요청 주소 · 수집 시각 · 실패 사유 · HTTP 상태
--   🔴 「현재 재고」가 아니라 «수집 당시» 근거다. 합치기는 수집 시각 기준(앱 `combineStockRecords`).
--
-- 🔴 지킨 것
--   · 086 과 칸이 겹치지 않는다(`candidate_sizes` 는 후보 페이지 사이즈 원문 · 이 칸은 재고 근거)
--   · nullable · 기본값 없음 — null 은 「재고 미확인(확인 시도 없음)」이다
--   · backfill 금지 — 기존 행은 null 그대로(소급 수정 금지)
--   · 판정(Identity)·국내 가격 집계 입력이 아니다(해외 원가 비교의 재고 축만 읽는다)
--   · 앱 코드는 이 칸이 «없는» DB 에서도 동작한다(칸 없음 오류면 재고 근거 저장만 건너뛴다)
--
-- 🔴 운영 적용은 별도 승인 사항이다(이 파일은 작성·격리 검증까지).
-- ════════════════════════════════════════════════════════════════════════════

begin;

alter table candidate_reviews add column if not exists stock_evidence jsonb;

alter table candidate_reviews drop constraint if exists candidate_reviews_stock_evidence_is_object;
alter table candidate_reviews add constraint candidate_reviews_stock_evidence_is_object
  -- 🔴 `->>` 가 없는 키에 NULL 을 주면 CHECK 가 «통과» 한다(NULL 은 거짓이 아니다) — coalesce 로 막는다(격리 검증에서 실제로 뚫렸다).
  check (stock_evidence is null or (jsonb_typeof(stock_evidence) = 'object' and coalesce(stock_evidence ->> 'schema', '') = '1'));

comment on column candidate_reviews.stock_evidence is
  'KIDS MI SPRINT 17 — 해외 판매처 재고 근거(JSON 객체 · schema 1 · latest/lastSuccess · 수집 당시 값). null 은 확인 시도 없음. 판정·국내 집계 입력 아님. backfill 금지.';

commit;
