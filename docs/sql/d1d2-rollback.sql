-- =====================================================================
--  D1 · D2 복구 롤백 — d1d2-recovery.sql 을 되돌린다
--  작성 2026-12-08 · 🔴 원본 값을 리터럴로 박아 두었으므로 백업 테이블이
--     없어도 되돌릴 수 있다. 그 값은 2026-12-08 운영 DB 실측이다
--     (docs/D1D2-RECOVERY.md §원본 전 칸).
--  🔴 이 파일은 복구 직후에만 유효하다 — 복구 후 그 상품을 재분석하면
--     새 관측이 쌓이고, 그때는 되돌려도 같은 상태가 아니다.
-- =====================================================================
BEGIN;

-- 전제 확인 — 복구가 적용된 상태인지. 아니면 중단(이중 롤백 방지).
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid;
  IF n <> 0 THEN RAISE EXCEPTION 'D1-① 이 이미 존재한다 — 복구가 적용된 상태가 아니다'; END IF;
END $$;

-- D1-① 복원 (전 칸 · 원본 id 와 타임스탬프 그대로)
INSERT INTO price_observations
  (id, snapshot_id, source, source_label, source_product_url, currency, price_amount,
   shipping_cost_amount, tax_amount, exchange_rate, price_krw, checked_at, created_at,
   source_ref_id, sale_price_krw, original_price_krw, sold_out, market_code,
   market_country, shipping_policy_status, shipping_policy_note)
VALUES
  ('cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid,
   '680131b2-109e-4be2-8fb1-689575affa5d'::uuid,
   'SELLER_ORIGIN', 'ORIGIN_FX', NULL, 'EUR', 270400,
   NULL, NULL, 1507.46, 407617184,
   '2026-11-10T06:16:42.721213+00:00'::timestamptz,
   '2026-11-10T06:16:42.721213+00:00'::timestamptz,
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

-- D1-② 복원 (270,400 EUR · priceValidity VALID)
UPDATE product_snapshots
   SET workspace = jsonb_set(
         jsonb_set(
           workspace,
           '{canonicalProduct,price,value}',
           '{"amount": 270400, "currency": "EUR"}'::jsonb,
           false),
         '{canonicalProduct,priceValidity}',
         '"VALID"'::jsonb,
         false),
       updated_at = now()
 WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;

-- D2 관측 4건 복원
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

-- 결과 확인
DO $$
DECLARE n int; v text;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF n <> 8 THEN RAISE EXCEPTION 'D1 관측이 8 이 아니다: %', n; END IF;

  SELECT workspace->'canonicalProduct'->>'priceValidity' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> 'VALID' THEN RAISE EXCEPTION 'D1-② priceValidity 복원 실패: %', v; END IF;

  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = ANY(ARRAY[
          '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
          '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[]);
  IF n <> 4 THEN RAISE EXCEPTION 'D2 관측이 4 가 아니다: %', n; END IF;
END $$;

COMMIT;
