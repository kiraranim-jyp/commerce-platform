-- =====================================================================
--  D1 · D2 ORIGIN_FX 오염 복구 — 방식 B (CPO 승인 · 2026-12-07)
--  작성 2026-12-08 · 🔴 실행은 CEO 승인 후. 이 파일만으로 실행하지 않는다.
--  선행: d1d2-backup.sql 을 먼저 돌려 백업 해시를 기록할 것.
--  검증: docs/D1D2-RECOVERY.md §검증 13항
-- =====================================================================
--  무엇을 고치는가
--  D1  680131b2-109e-4be2-8fb1-689575affa5d (Dalila Coat)
--      ① price_observations cb32d068… : ORIGIN_FX 270,400 EUR · rate 1507.46
--         → price_krw 407,617,184 (4억원)  ⟹ DELETE
--         근거: 같은 배치의 KR_MARKET 67df1386… 이 270,400 **KRW** 로 같은
--               금액을 들고 있고, 진짜 EUR 가격은 MARKET_PROBE en-de **135 EUR**
--               이다. 즉 ①은 KRW 금액에 EUR 라벨이 붙은 행이다(라벨 교체).
--      ② workspace→canonicalProduct→price : 270,400 EUR · priceValidity VALID
--         → {amount:0,currency:""} + priceValidity "MISSING"  ⟹ UPDATE
--         근거: ①만 지우면 costSource 가 STATIC_SNAPSHOT 으로 떨어져 ②를
--               폴백으로 쓴다 ⟹ 270,400 × 1,425.57 ≈ 3.85억원으로 되살아난다
--               (운영 함수 재현 확인 · 2026-12-08).
--  D2  3dbee09f-00de-4cbc-a937-ff5f1bf23f76 · 74bbe30a-641c-4226-981d-7ab1552de8ea
--      관측 4건 : ORIGIN_FX 84 CAD · exchange_rate NULL → price_krw 84  ⟹ DELETE
--         🔴 canonicalProduct(84 CAD · VALID)는 건드리지 않는다(CPO 보존 결정).
--         근거: 그 4건은 전부 sold_out=true 라 costSource 로는 승격되지 않지만
--               costPriceKrw = originHistory[0].priceKrw 가 sold_out 을 보지
--               않아 **원가 84원** 이 되고, sellability 가 GREEN "판매 추천"
--               (마진 99.9%)을 내고 있었다(운영 함수 재현 확인 · 2026-12-08).
--         🔴 당시 환율을 채워 복구하는 길은 없다 — exchange_rates 는 통화당
--            1행(현재값)만 보관하고 날짜 이력이 없다(실측 12행 · 2026-12-04).
-- =====================================================================
BEGIN;

-- 안전장치 1 — 대상이 정확히 그 행인지 값으로 확인한다. 하나라도 어긋나면 중단.
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid
     AND snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid
     AND source = 'SELLER_ORIGIN' AND source_label = 'ORIGIN_FX'
     AND currency = 'EUR' AND price_amount = 270400
     AND exchange_rate = 1507.46 AND price_krw = 407617184;
  IF n <> 1 THEN RAISE EXCEPTION 'D1-① 대상이 기대와 다르다 (일치 %건) — 중단', n; END IF;

  SELECT count(*) INTO n FROM product_snapshots
   WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid
     AND workspace->'canonicalProduct'->'price'->'value'->>'amount' = '270400'
     AND workspace->'canonicalProduct'->'price'->'value'->>'currency' = 'EUR'
     AND workspace->'canonicalProduct'->>'priceValidity' = 'VALID';
  IF n <> 1 THEN RAISE EXCEPTION 'D1-② 대상이 기대와 다르다 (일치 %건) — 중단', n; END IF;

  SELECT count(*) INTO n FROM price_observations
   WHERE id = ANY(ARRAY[
          '20c8d7e3-c736-4287-a0a7-155b1501b243',
          '40d94915-07f0-4ef5-a7de-b7943e15d167',
          'bf0783c1-ff50-4807-8f73-d279b09a3ff7',
          '741dd76e-8859-434f-a61d-fdbd53b9de69']::uuid[])
     AND source = 'SELLER_ORIGIN' AND source_label = 'ORIGIN_FX'
     AND currency = 'CAD' AND price_amount = 84
     AND exchange_rate IS NULL AND price_krw = 84;
  IF n <> 4 THEN RAISE EXCEPTION 'D2 대상이 기대와 다르다 (일치 %건) — 중단', n; END IF;
END $$;

-- D1-① 오염 관측 삭제
DELETE FROM price_observations
 WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid;

-- D1-② canonicalProduct 가격 무효화 (price wrapper 와 priceValidity 를 한 번에)
UPDATE product_snapshots
   SET workspace = jsonb_set(
         jsonb_set(
           workspace,
           '{canonicalProduct,price,value}',
           '{"amount": 0, "currency": ""}'::jsonb,
           false),
         '{canonicalProduct,priceValidity}',
         '"MISSING"'::jsonb,
         false),
       updated_at = now()
 WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;

-- D2 오염 관측 4건 삭제 (canonicalProduct 는 건드리지 않는다)
DELETE FROM price_observations
 WHERE id = ANY(ARRAY[
        '20c8d7e3-c736-4287-a0a7-155b1501b243',
        '40d94915-07f0-4ef5-a7de-b7943e15d167',
        'bf0783c1-ff50-4807-8f73-d279b09a3ff7',
        '741dd76e-8859-434f-a61d-fdbd53b9de69']::uuid[]);

-- 안전장치 2 — 결과가 기대와 같은지 확인한다. 어긋나면 트랜잭션 전체 롤백.
DO $$
DECLARE n int; v text;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid;
  IF n <> 0 THEN RAISE EXCEPTION 'D1-① 삭제 실패'; END IF;

  SELECT workspace->'canonicalProduct'->>'priceValidity' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> 'MISSING' THEN RAISE EXCEPTION 'D1-② priceValidity 가 MISSING 이 아니다: %', v; END IF;

  SELECT workspace->'canonicalProduct'->'price'->'value'->>'amount' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> '0' THEN RAISE EXCEPTION 'D1-② amount 가 0 이 아니다: %', v; END IF;

  -- ②의 나머지 칸(source·confidence)이 살아 있는지 — wrapper 를 통째 바꾸지 않았다
  SELECT workspace->'canonicalProduct'->'price'->>'source' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v IS DISTINCT FROM 'ORIGINAL' THEN RAISE EXCEPTION '②의 source 가 사라졌다: %', v; END IF;

  -- D1 의 나머지 관측 7건(KR_MARKET 1 + MARKET_PROBE 6)은 그대로다
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF n <> 7 THEN RAISE EXCEPTION 'D1 잔존 관측이 7 이 아니다: %', n; END IF;

  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = ANY(ARRAY[
          '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
          '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[]);
  IF n <> 0 THEN RAISE EXCEPTION 'D2 잔존 관측이 0 이 아니다: %', n; END IF;

  -- D2 의 canonicalProduct 는 손대지 않았다
  SELECT count(*) INTO n FROM product_snapshots
   WHERE id = ANY(ARRAY[
          '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
          '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[])
     AND workspace->'canonicalProduct'->'price'->'value'->>'amount' = '84'
     AND workspace->'canonicalProduct'->'price'->'value'->>'currency' = 'CAD'
     AND workspace->'canonicalProduct'->>'priceValidity' = 'VALID';
  IF n <> 2 THEN RAISE EXCEPTION 'D2 canonicalProduct 가 변했다 (정상 %건)', n; END IF;
END $$;

COMMIT;
