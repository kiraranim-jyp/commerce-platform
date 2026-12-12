-- =====================================================================
--  D1 복구 롤백 — d1-recovery.sql 을 되돌린다
--  작성 2026-12-08 · 원본 값은 2026-12-08 운영 DB 실측이다
--     (docs/D1D2-RECOVERY.md §1 · §원본 전 칸).
--  🔴 복구 직후에만 유효하다 — 그 상품을 재분석하면 새 관측이 쌓이고,
--     그때는 되돌려도 같은 상태가 아니다.
--  실행:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/sql/d1-rollback.sql
-- =====================================================================
BEGIN;

-- 전제 확인 — 복구가 적용된 상태인지. 아니면 중단(이중 롤백 방지).
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid;
  IF n <> 0 THEN RAISE EXCEPTION '① 이 이미 존재한다 — 복구가 적용된 상태가 아니다'; END IF;

  SELECT count(*) INTO n FROM product_snapshots
   WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid
     AND workspace->'canonicalProduct'->>'priceValidity' = 'MISSING';
  IF n <> 1 THEN RAISE EXCEPTION '② 가 MISSING 상태가 아니다 — 복구가 적용된 상태가 아니다'; END IF;
END $$;

-- ① 복원 (전 칸 · 원본 id 와 타임스탬프 그대로)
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

-- ② 복원 (270,400 EUR · priceValidity VALID · updated_at 원본값)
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
       -- 🔴 복구가 now() 로 덮은 값을 «원본» 으로 되돌린다(2026-12-08 실측).
       --    updated_at 은 category-recommendation-cache.ts:50 의 정렬 키라
       --    now() 로 남겨 두면 그 상품이 조회 맨 앞으로 온다.
       updated_at = '2026-11-10T06:17:18.442000+00:00'::timestamptz
 WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;

-- 결과 확인
DO $$
DECLARE n int; v text;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF n <> 8 THEN RAISE EXCEPTION '관측이 8 이 아니다: %', n; END IF;

  SELECT workspace->'canonicalProduct'->>'priceValidity' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> 'VALID' THEN RAISE EXCEPTION '② priceValidity 복원 실패: %', v; END IF;

  SELECT workspace->'canonicalProduct'->'price'->'value'->>'amount' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> '270400' THEN RAISE EXCEPTION '② amount 복원 실패: %', v; END IF;

  SELECT to_char(updated_at, 'YYYY-MM-DD HH24:MI:SS.US') INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> '2026-11-10 06:17:18.442000' THEN RAISE EXCEPTION 'updated_at 복원 실패: %', v; END IF;
END $$;

COMMIT;
