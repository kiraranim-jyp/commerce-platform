-- =====================================================================
--  D2 복구 — 3dbee09f · 74bbe30a (Baby Boys White Logo Top · 같은 상품)
--  작성 2026-12-08 · 🔴 실행은 CEO 승인 후.
--  실행:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/sql/d2-recovery.sql
--
--  🟡🟡 **공통 코드 수정 뒤에는 «선택 사항» 이다** (2026-12-08 실측)
--     그 4건은 전부 sold_out=true 이므로, 코드 수정
--     (selectCostEligibleOriginObservation)이 배포되면 costPriceKrw 는 이미
--     null 이 되고 sellability 는 UNKNOWN「원가 확인 필요」가 된다.
--     ⟹ 🟢 증상은 코드가 막는다. 🔴 그래도 그 4행은 **거짓 데이터** 다
--        (84 CAD 를 84원으로 적었다) — 새 소비처가 생기면 다시 샐 수 있다.
--     ⟹ 🔴 실행 여부는 CPO/CEO 판단이고 CTO 가 정하지 않았다.
--
--  무엇을 고치는가
--    관측 4건 : ORIGIN_FX 84 CAD · exchange_rate NULL → price_krw 84  ⟹ DELETE
--    🔴 canonicalProduct(84 CAD · VALID)는 **건드리지 않는다**(CPO 보존 결정) —
--       그 값이 건강해서 착지원가·추천가가 정상으로 선다(실측).
--    🔴 당시 환율을 채워 복구하는 길은 **없다** — exchange_rates 는 통화당
--       1행(현재값)만 보관하고 날짜 이력이 없다(실측 12행 · 2026-12-04).
--       현재 CAD 924.974046 을 2026-09-09 관측에 써 넣으면 그 관측이 거짓이 된다.
-- =====================================================================
BEGIN;

-- 안전장치 1 — 대상 4건이 기대 값과 일치하는지
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE id = ANY(ARRAY[
          '20c8d7e3-c736-4287-a0a7-155b1501b243',
          '40d94915-07f0-4ef5-a7de-b7943e15d167',
          'bf0783c1-ff50-4807-8f73-d279b09a3ff7',
          '741dd76e-8859-434f-a61d-fdbd53b9de69']::uuid[])
     AND source = 'SELLER_ORIGIN' AND source_label = 'ORIGIN_FX'
     AND currency = 'CAD' AND price_amount = 84
     AND exchange_rate IS NULL AND price_krw = 84
     AND sold_out IS TRUE;
  IF n <> 4 THEN RAISE EXCEPTION 'D2 대상이 기대와 다르다 (일치 %건) — 중단', n; END IF;
END $$;

DELETE FROM price_observations
 WHERE id = ANY(ARRAY[
        '20c8d7e3-c736-4287-a0a7-155b1501b243',
        '40d94915-07f0-4ef5-a7de-b7943e15d167',
        'bf0783c1-ff50-4807-8f73-d279b09a3ff7',
        '741dd76e-8859-434f-a61d-fdbd53b9de69']::uuid[]);

-- 안전장치 2 — 결과 확인
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = ANY(ARRAY[
          '3dbee09f-00de-4cbc-a937-ff5f1bf23f76',
          '74bbe30a-641c-4226-981d-7ab1552de8ea']::uuid[]);
  IF n <> 0 THEN RAISE EXCEPTION 'D2 잔존 관측이 0 이 아니다: %', n; END IF;

  -- canonicalProduct 는 손대지 않았다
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
