-- ════════════════════════════════════════════════════════════════════════════
-- D8(CPO 승인, 2026-12-09) — 「무엇을 관측했고 무엇을 모르는지」를 적을 자리를 만든다.
-- ════════════════════════════════════════════════════════════════════════════
--
-- ── CPO 원문 ────────────────────────────────────────────────────────────────
--   "이번 설계의 핵심은 관측값과 관측 시도 상태를 분리하고, 기존 가격·MI 판정
--    경로에는 손대지 않는 것입니다."
--
-- ── 왜 두 칸인가 ────────────────────────────────────────────────────────────
-- ① shop_currency    판매처가 /meta.json 에 스스로 적어 둔 **고정 기준 통화**.
--    🔴 기존 currency 칸과 **다른 사실** 이다. currency 는 「이번 관측에서 실제로
--       받은 통화」이고 지오/로케일에 따라 흔들린다(presentment). 실측 근거는
--       shopify-product-json.ts:308-316 의 주석에 있다 — junioredition(GB)을
--       로컬에서 부르면 GBP, Vercel(미국 리전)에서 부르면 USD 가 온다.
--       /meta.json 의 currency 는 매장 관리자가 설정한 값이라 안 흔들린다.
--    ⟹ 둘은 서로를 대체하지 않는다. 잣대 ↔ 관측값이다.
--
-- ② shop_meta_status  그 /meta.json 요청이 **어떻게 끝났는지**.
--    🔴 왜 ①만으로 부족한가 — 운영 전수 실측(2026-12-09):
--         ORIGIN_FX 499 의 (market_code, market_country) 조합은 **둘뿐** 이다
--           (NULL, NULL)        192   probe 자체가 없었다(폴백 경로)
--           ('',   ES/GB/JP/DK) 307   probe 성공 + /meta.json 성공
--           ('',   NULL)        **0** ← 「probe 는 됐는데 meta 가 실패」가 0 건
--       ⟹ ① 만 두면 non-null 307 · null 192 로 끝나고 **192 의 사유가 안 남는다.**
--
-- ── 상태 어휘(코드의 단일 출처: packages/crawler/src/shopify-product-json.ts
--    SHOP_META_FETCH_STATUSES) ──────────────────────────────────────────────
--   'OK'              200 · 기준 통화 선언됨
--   'NO_CURRENCY'     200 · currency 필드가 없다
--   'HTTP_ERROR'      응답은 왔고 !ok
--   'REQUEST_FAILED'  요청은 시도했으나 통신·파싱 실패
--   'NOT_ATTEMPTED'   🔴 요청을 시도하지 않았음이 **명확한** 경우만(CPO 조건).
--                     현재 그 값을 적는 곳은 smallable probe 하나다 — 그 파일에는
--                     /meta.json 호출이 **한 건도 없다**(전수 확인).
--   null              기존 데이터 또는 **계측하지 않은 경로**
--   🔴 null 과 NOT_ATTEMPTED 를 하나로 합치지 않는다 — 054 가 UNREAD(읽어봤다)와
--      null(상태 데이터 없음)을 가른 그 이유와 같다. 「안 물었다」는 우리가 아는
--      사실이고, 「컬럼이 없던 시절」은 우리가 주장할 근거가 없는 자리다.
--   🔴 이 상태값을 통화 추정이나 가격 거부의 근거로 쓰지 않는다(CPO 명시).
--
-- ── DEFAULT 도 backfill 도 없다(CPO 불변조건 ②) ────────────────────────────
-- 🔴 기존 307행을 backfill 할 수 없다. ⒜ 국가에서 통화를 추론하는 것은 이
--    저장소가 금지한 행위이고 ⒝ 지금 /meta.json 을 다시 불러 적으면 **오늘의
--    값을 그때의 관측으로** 적는 것이며(매장이 그 사이 기준 통화를 바꿨을 수 있다)
--    ⒞ 그것은 추가 HTTP 다(불변조건 ⑦).
-- 046(market_code/market_country) · 054 와 완전히 같은 판단이다: 모르는 것은
-- null 로 남는다. 이 파일에는 update 도 delete 도 없다.
--
-- ── 적용 전/후 행 수 ────────────────────────────────────────────────────────
--   select count(*) from price_observations;   -- 적용 전후가 같아야 한다(기준선 2,681)
-- (이 파일은 행을 만들지도 지우지도 고치지도 않는다. alter table 두 줄뿐이다.)
-- ════════════════════════════════════════════════════════════════════════════

alter table price_observations add column if not exists shop_currency text;
alter table price_observations add column if not exists shop_meta_status text;

-- 🔴 shop_currency 에는 CHECK 를 **걸지 않는다.** 통화 목록을 DB 에 박으면 새 통화를
--    쓰는 매장의 **저장 자체가 막힌다**(= 가격 수집이 멈춘다). 형식 검사는 코드가
--    한다(/meta.json 의 currency 를 대문자로 정규화해서 넣는다).

-- 상태 어휘는 DB 에서 닫는다. 코드의 SHOP_META_FETCH_STATUSES 와 글자 그대로 같은
-- 다섯 개다 — 한쪽만 늘어나면 계약 테스트가 이 파일을 직접 읽어서 깨진다.
-- 051/054 와 같은 모양: `is null or in (...)`. null 을 제약이 막지 않는다 —
-- null 은 「기존 데이터 또는 계측하지 않은 경로」라는 정당한 값이기 때문이다.
-- 027/031 처럼 중복 실행이 전제이므로 제약 추가도 조건부로 감싼다.
do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'price_observations_shop_meta_status_check'
  ) then
    alter table price_observations
      add constraint price_observations_shop_meta_status_check
      check (
        shop_meta_status is null
        or shop_meta_status in ('OK', 'NO_CURRENCY', 'HTTP_ERROR', 'REQUEST_FAILED', 'NOT_ATTEMPTED')
      );
  end if;
end $$;

-- 031/054 선례 — DDL 후 PostgREST 스키마 캐시가 자동 리로드되지 않은 세션이 실제로
-- 있었다. 새 컬럼이 API 로 보이지 않으면 코드는 폴백 경로(038/054 패턴)로 내려가
-- 가격 저장 자체는 계속되지만, 새 두 칸만 조용히 비어 있게 된다.
NOTIFY pgrst, 'reload schema';

-- ════════════════════════════════════════════════════════════════════════════
-- 적용 방법 (051~054 와 동일 — Supabase SQL Editor)
-- ════════════════════════════════════════════════════════════════════════════
--   ① 적용 전 실측:
--        select count(*) from price_observations;                            -- 기준선(2,681 예상)
--        select count(*) from information_schema.columns
--         where table_name = 'price_observations'
--           and column_name in ('shop_currency','shop_meta_status');         -- 0 이어야 한다
--   ② 이 파일 전체를 실행한다(중복 실행해도 안전 — if not exists · 조건부 제약).
--   ③ 적용 후 실측:
--        select count(*) from price_observations;                            -- ① 과 같아야 한다
--        select count(*) from price_observations where shop_currency is not null;    -- 0
--        select count(*) from price_observations where shop_meta_status is not null; -- 0
--        select column_name, is_nullable, column_default
--          from information_schema.columns
--         where table_name = 'price_observations' and column_name like 'shop_%';
--        -- 두 행 모두 is_nullable = 'YES' · column_default = null 이어야 한다.
--   ④ CHECK 제약이 실제로 막는지 확인(이 구문은 «실패해야» 정상이다):
--        insert into price_observations
--          (snapshot_id, source, currency, price_amount, price_krw, shop_meta_status)
--        values (gen_random_uuid(), 'DOMESTIC_SHOP', 'KRW', 1, 1, 'MAYBE');
--        -- 기대: ERROR ... violates check constraint
--        --       "price_observations_shop_meta_status_check"
--        -- (snapshot_id FK 때문에 그 전에 막힐 수도 있다 — 그 경우
--        --  select 'MAYBE' in ('OK','NO_CURRENCY','HTTP_ERROR','REQUEST_FAILED','NOT_ATTEMPTED')
--        --  이 false 인 것으로 확인한다.)
--
-- ════════════════════════════════════════════════════════════════════════════
-- 롤백 (파괴적이지 않다 — 행은 어느 방향으로도 사라지지 않는다)
-- ════════════════════════════════════════════════════════════════════════════
--   alter table price_observations
--     drop constraint if exists price_observations_shop_meta_status_check;
--   alter table price_observations drop column if exists shop_meta_status;
--   alter table price_observations drop column if exists shop_currency;
--   NOTIFY pgrst, 'reload schema';
--
--   🔴 롤백은 «사실을 지운다». 값이 이미 들어간 뒤라면 drop column 전에
--      select id, shop_currency, shop_meta_status from price_observations
--       where shop_meta_status is not null or shop_currency is not null;
--      를 먼저 떠서 남긴다 — 이 컬럼의 존재 이유가 「모른다는 사실의 보존」이라
--      그 기록을 남기지 않고 지우면 이 마이그레이션의 목적 자체가 사라진다.
--   🟢 코드 쪽 롤백은 필요 없다 — 독립 4층 폴백이라 컬럼이 없어도 저장이 계속된다.
