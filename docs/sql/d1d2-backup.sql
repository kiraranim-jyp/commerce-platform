-- =====================================================================
--  D1 · D2 복구 «선행» 백업 — 읽기만 한다 (DB 쓰기 0 · 테이블 생성 0)
--  작성 2026-12-08
--  실행:  psql "$DATABASE_URL" -At -f docs/sql/d1d2-backup.sql > d1d2-backup.json
--  그 뒤:  node docs/sql/d1d2-hash.mjs d1d2-backup.json   (해시 기록)
--  🔴 백업 «테이블» 을 만들지 않는다 — 그것도 DB 쓰기다. 롤백은
--     docs/sql/d1d2-rollback.sql 이 원본 값을 리터럴로 들고 있다.
-- =====================================================================
SELECT json_build_object(
  'takenAt', now(),
  'd1Observations', (
    SELECT json_agg(row_to_json(t) ORDER BY t.id) FROM (
      SELECT * FROM price_observations
       WHERE snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid) t),
  'd1PriceWrapper', (
    SELECT workspace->'canonicalProduct'->'price'
      FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid),
  'd1PriceValidity', (
    SELECT workspace->'canonicalProduct'->>'priceValidity'
      FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid),
  'd2Observations', (
    SELECT json_agg(row_to_json(t) ORDER BY t.id) FROM (
      SELECT * FROM price_observations
       WHERE snapshot_id = ANY(ARRAY[
              '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
              '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[])) t),
  'd2PriceWrappers', (
    SELECT json_agg(json_build_object(
             'id', id,
             'price', workspace->'canonicalProduct'->'price',
             'priceValidity', workspace->'canonicalProduct'->>'priceValidity') ORDER BY id)
      FROM product_snapshots
     WHERE id = ANY(ARRAY[
            '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
            '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[]))
);
