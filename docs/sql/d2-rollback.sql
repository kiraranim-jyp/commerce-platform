-- =====================================================================
--  D2 복구 롤백 — d2-recovery.sql 을 되돌린다 (원본 값 리터럴)
--  작성 2026-12-08 · 실행: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/sql/d2-rollback.sql
-- =====================================================================
BEGIN;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = ANY(ARRAY[
          '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
          '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[]);
  IF n <> 0 THEN RAISE EXCEPTION 'D2 관측이 이미 %건 있다 — 복구가 적용된 상태가 아니다', n; END IF;
END $$;

INSERT INTO price_observations
  (id, snapshot_id, source, source_label, source_product_url, currency, price_amount,
   shipping_cost_amount, tax_amount, exchange_rate, price_krw, checked_at, created_at,
   source_ref_id, sale_price_krw, original_price_krw, sold_out, market_code,
   market_country, shipping_policy_status, shipping_policy_note)
VALUES
  ('20c8d7e3-c736-4287-a0a7-155b1501b243'::uuid, '3dbee09f-00de-4cbc-a937-ff5f1bf23f76'::uuid,
   'SELLER_ORIGIN', 'ORIGIN_FX', NULL, 'CAD', 84, NULL, NULL, NULL, 84,
   '2026-09-09T09:50:22.63938+00:00'::timestamptz, '2026-09-09T09:50:22.63938+00:00'::timestamptz,
   NULL, NULL, NULL, true, NULL, NULL, NULL, NULL),
  ('40d94915-07f0-4ef5-a7de-b7943e15d167'::uuid, '3dbee09f-00de-4cbc-a937-ff5f1bf23f76'::uuid,
   'SELLER_ORIGIN', 'ORIGIN_FX', NULL, 'CAD', 84, NULL, NULL, NULL, 84,
   '2026-09-10T16:15:03.145273+00:00'::timestamptz, '2026-09-10T16:15:03.145273+00:00'::timestamptz,
   NULL, NULL, NULL, true, NULL, NULL, NULL, NULL),
  ('bf0783c1-ff50-4807-8f73-d279b09a3ff7'::uuid, '74bbe30a-641c-4226-981d-7ab1552de8ea'::uuid,
   'SELLER_ORIGIN', 'ORIGIN_FX', NULL, 'CAD', 84, NULL, NULL, NULL, 84,
   '2026-09-09T16:14:29.786481+00:00'::timestamptz, '2026-09-09T16:14:29.786481+00:00'::timestamptz,
   NULL, NULL, NULL, true, NULL, NULL, NULL, NULL),
  ('741dd76e-8859-434f-a61d-fdbd53b9de69'::uuid, '74bbe30a-641c-4226-981d-7ab1552de8ea'::uuid,
   'SELLER_ORIGIN', 'ORIGIN_FX', NULL, 'CAD', 84, NULL, NULL, NULL, 84,
   '2026-09-10T16:14:55.880251+00:00'::timestamptz, '2026-09-10T16:14:55.880251+00:00'::timestamptz,
   NULL, NULL, NULL, true, NULL, NULL, NULL, NULL);

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = ANY(ARRAY[
          '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
          '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[]);
  IF n <> 4 THEN RAISE EXCEPTION 'D2 관측이 4 가 아니다: %', n; END IF;
END $$;

COMMIT;
