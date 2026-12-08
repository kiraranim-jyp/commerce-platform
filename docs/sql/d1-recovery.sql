-- =====================================================================
--  D1 복구 — 680131b2 (Dalila Coat) · 방식 B (CPO 승인 2026-12-07)
--  작성 2026-12-08 · 🔴 실행은 CEO 승인 후. psql 로 실행한다(아래 §실행).
--  선행: ① docs/sql/d1d2-backup.sql 로 백업 + 해시 기록
--        ② 🔴🔴 **공통 원가 판정 수정(cost-eligibility-01-sold-out)이 먼저 배포돼야 한다**
--           — 그것이 없으면 복구 후 costPriceKrw=270,400(품절 KR_MARKET)이
--             sellability 를 GREEN「판매 추천」으로 만든다(실측).
--  검증: docs/D1D2-RECOVERY.md §검증
--
--  §실행 — 🔴 psql 로만 실행한다
--    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/sql/d1-recovery.sql
--    🔴 Prisma 등으로 문장을 «쪼개» 보내지 않는다 — BEGIN 과 DELETE 가 서로 다른
--       커넥션으로 갈 수 있고, 그러면 DELETE 가 autocommit 으로 그대로 커밋된다.
-- =====================================================================
--  왜 ①과 ②를 «한 트랜잭션» 에서 처리하는가 (운영 함수 재현 · 2026-12-08)
--
--    ① 유지 / ② MISSING   landedCost 407,629,184 · costPriceKrw 407,617,184
--                         ⟹ 🔴 **효과 정확히 0** (①이 LATEST_PRICE 로 이겨 ②가 안 쓰인다)
--    ① MISSING / ② 유지   landedCost **385,486,128** (3.85억)
--                         ⟹ 🔴 4억이 3.85억으로 «바뀔 뿐» 이다
--    ① MISSING / ② MISSING  landedCost 산출 안 됨 · costPriceKrw null
--                         ⟹ 🟢 **근거 없는 가격이 하나도 만들어지지 않는다**
--
--  무엇을 고치는가
--    ① price_observations cb32d068… : ORIGIN_FX 270,400 EUR · rate 1507.46
--       → price_krw 407,617,184 (4억원)  ⟹ DELETE
--       근거: 같은 배치 KR_MARKET 67df1386… 이 270,400 **KRW** 로 같은 금액을
--             들고 있고, 진짜 EUR 가격은 MARKET_PROBE en-de **135 EUR** 다.
--             즉 ①은 KRW 금액에 EUR 라벨이 붙은 행이다(라벨 교체).
--             그리고 관측 8건 중 ①만 sold_out=null 이라 유일하게 원가로 승격된다.
--    ② workspace→canonicalProduct→price : 270,400 EUR · priceValidity VALID
--       → {amount:0,currency:""} + priceValidity "MISSING"  ⟹ UPDATE
--
--  🔴 대안 D(② 를 en-de 실측 135 EUR 로)는 **CPO 불승인** 이다 —
--     원본 사이트 기본 시장이 독일인지 미확인이고, 그 관측은 sold_out=true 다.
-- =====================================================================
BEGIN;

-- 안전장치 1 — 대상이 정확히 그 행인지 «값으로» 확인한다. 어긋나면 전체 중단.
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

  -- 🔴 ①을 지우면 KR_MARKET 7건이 원가근거로 «되살아난다»(selectCostBasisOrigin-
  --    Observations 의 「ORIGIN_FX 가 있으면 KR_MARKET 을 뺀다」가 발화하지 않는다).
  --    그 7건이 전부 sold_out=true 임을 확인한다 — 하나라도 아니면 복구 후 그 가격이
  --    원가로 승격되므로 이 복구안의 전제가 깨진다.
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid
     AND id <> 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid
     AND sold_out IS NOT TRUE;
  IF n <> 0 THEN RAISE EXCEPTION '잔존 관측 중 품절이 아닌 것이 %건 있다 — 전제가 깨졌다', n; END IF;
END $$;

-- ① 오염 관측 삭제
DELETE FROM price_observations
 WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid;

-- ② canonicalProduct 가격 무효화 (price wrapper 와 priceValidity 를 한 번에)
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
       -- 🔴 updated_at 은 category-recommendation-cache.ts:50 의 «정렬 키» 다 —
       --    now() 로 올리면 이 상품이 그 조회에서 맨 앞으로 온다(상품 1개라 영향은
       --    작지만 숨기지 않는다). 🟢 d1-rollback.sql 이 원본 값으로 되돌린다.
       updated_at = now()
 WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;

-- 안전장치 2 — 결과를 확인한다. 어긋나면 트랜잭션 전체 롤백.
--   🔴 jsonb_set 은 create_missing=false 일 때 경로가 없으면 «조용히 그대로» 반환한다.
--      그래서 UPDATE 가 아무것도 안 했을 수 있고, 아래 확인이 그것을 잡는다.
DO $$
DECLARE n int; v text;
BEGIN
  SELECT count(*) INTO n FROM price_observations
   WHERE id = 'cb32d068-ba90-4d76-ab41-2df3c9f9a5df'::uuid;
  IF n <> 0 THEN RAISE EXCEPTION '① 삭제 실패'; END IF;

  SELECT workspace->'canonicalProduct'->>'priceValidity' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> 'MISSING' THEN RAISE EXCEPTION '② priceValidity 가 MISSING 이 아니다: %', v; END IF;

  SELECT workspace->'canonicalProduct'->'price'->'value'->>'amount' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> '0' THEN RAISE EXCEPTION '② amount 가 0 이 아니다: %', v; END IF;

  SELECT workspace->'canonicalProduct'->'price'->'value'->>'currency' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v <> '' THEN RAISE EXCEPTION '② currency 가 빈 문자열이 아니다: %', v; END IF;

  -- ②의 나머지 칸(source·confidence)이 살아 있는지 — wrapper 를 통째 바꾸지 않았다
  SELECT workspace->'canonicalProduct'->'price'->>'source' INTO v
    FROM product_snapshots WHERE id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF v IS DISTINCT FROM 'ORIGINAL' THEN RAISE EXCEPTION '②의 source 가 사라졌다: %', v; END IF;

  -- 나머지 관측 7건(KR_MARKET 1 + MARKET_PROBE 6)은 그대로다
  SELECT count(*) INTO n FROM price_observations
   WHERE snapshot_id = '680131b2-109e-4be2-8fb1-689575affa5d'::uuid;
  IF n <> 7 THEN RAISE EXCEPTION '잔존 관측이 7 이 아니다: %', n; END IF;

  -- 🔴 복구 대상 «밖» 의 데이터가 바뀌지 않았는지 — 전체 관측 수를 함께 본다
  SELECT count(*) INTO n FROM price_observations WHERE source = 'SELLER_ORIGIN';
  RAISE NOTICE 'SELLER_ORIGIN 전체 관측 수(복구 후): %', n;
END $$;

COMMIT;
