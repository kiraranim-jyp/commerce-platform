-- ════════════════════════════════════════════════════════════════════════════
-- 085 — Snapshot sibling keys (D16-B · CPO 작업지시 2026-12-10 · **작성 승인 / 적용 보류**)
-- ════════════════════════════════════════════════════════════════════════════
--
-- 🔴🔴🔴 **이 파일은 CPO 검토 대기 상태다. 적용하지 않았다.**
--    CPO: 「migration 085 작성 승인 · **운영 migration 실행 미승인**」
--    이 저장소의 `migrations_manual` 은 **사람이 손으로** 적용한다.
--
-- 🔴 번호 주의 — **084 는 D8**(`fix/d8-shop-meta-observation` · `0822d9f7`)이 가지고 있고
--    `origin/main` 에는 아직 없다. 그래서 정본 디렉터리에서 083 다음이 085 로 보인다.
--    🔴 084 를 재사용하지 않는다.
--
-- ── 무엇을 해결하는가 (DB 전수 실측 2026-12-10) ─────────────────────────────
--   D15  `source_url` **단독** 으로 형제를 찾으면 서로 다른 상품이 한 그룹이 된다.
--        678 스냅샷 중 같은 키 그룹 78개 · 그중 **1개 그룹** 이 다른 상품이었다
--        (`source_url` = Misha&Puff 드레스 ↔ `canonicalProduct.sourceUrl` = Pepe 샌들).
--        ⟹ 한쪽의 등록 성공이 다른 쪽의 CREATE 를 **잘못 차단** 한다.
--   D16  앱이 정규화를 **JS 로** 하므로 SQL 로 비교할 수 없어 「최근 1000건을 훑고
--        차면 UNKNOWN」 이라는 천장이 있다(`SOURCE_SCAN_LIMIT`). 실측 최대 621/1000.
--        D16-C(host 선필터)가 283 으로 낮췄지만 **천장 자체는 그대로** 다.
--   ⟹ 🟢 정규화 결과를 **컬럼으로 승격** 하면 WHERE 가 키 위에 서고 천장이 사라진다.
--
-- ── 🔴 설계상 넣지 «않는» 것 ────────────────────────────────────────────────
--   NOT NULL        🔴 과거 678행이 전부 NULL 로 시작한다. 걸면 이 DDL 자체가 실패한다.
--   DEFAULT         🔴 키는 **행의 값에서 계산** 되는 것이고 상수 기본값이 없다.
--   CHECK           🔴 「URL 모양」을 SQL 로 단정하지 않는다(정규화 owner 는 JS 다).
--   생성 컬럼/트리거 🔴 `computeSourceUrlKey` 를 SQL 로 복제하는 것이고, 복제하면
--                      한쪽만 조용히 느슨해진다(이 저장소가 반복해서 금지한 모양).
--   UNIQUE          🔴 같은 상품을 여러 번 분석하는 것은 **정상** 이다(A 사례 77 그룹).
--
-- ── 컬럼 둘 ────────────────────────────────────────────────────────────────
alter table product_snapshots add column if not exists source_url_key text;
alter table product_snapshots add column if not exists canonical_url_key text;

comment on column product_snapshots.source_url_key is
  'D16-B — computeSourceUrlKey(source_url). 앱(JS)이 계산해 넣는다. NULL = 미계산(= 조회가 UNKNOWN 으로 간다).';
comment on column product_snapshots.canonical_url_key is
  'D16-B — computeSourceUrlKey(workspace.canonicalProduct.sourceUrl). NULL = canonical 부재/파싱실패 ⟹ source_url_key 단독 판정.';

-- ── 인덱스 둘 ──────────────────────────────────────────────────────────────
-- 🔴 조회는 항상 `workspace_id` + `source_url_key` 로 들어간다(남의 등록 이력으로
--    내 등록을 막지 않는다는 기존 규칙). 그래서 선두 컬럼이 `workspace_id` 다.
-- 🟢 복합 인덱스 하나로 「두 키 모두」와 「KEY 1 단독 폴백」을 **같이** 커버한다
--    (선두 2칸만 쓰는 질의도 같은 인덱스를 탄다) — 🔴 그래도 폴백 전용 인덱스를
--    따로 두는 이유는 `canonical_url_key` 가 NULL 인 행이 많을 때의 선택도 때문이다.
create index if not exists product_snapshots_sibling_keys_idx
  on product_snapshots (workspace_id, source_url_key, canonical_url_key);
create index if not exists product_snapshots_source_url_key_idx
  on product_snapshots (workspace_id, source_url_key);

-- 🔴 NULL 사전 검사(`where source_url_key is null`)가 모든 조회 앞에 선다 ⟹
--    그 질의가 seq scan 이 되지 않도록 **부분 인덱스** 를 둔다.
-- 🔴 부분 유니크가 아니라 **부분 일반 인덱스** 다(079 가 부분 «유니크» 로 upsert 를
--    깨뜨린 선례와 다른 것이다 — 여기엔 upsert 가 없다).
create index if not exists product_snapshots_sibling_key_missing_idx
  on product_snapshots (workspace_id)
  where source_url_key is null;

-- 🔴 Supabase 는 SQL Editor 의 DDL 을 PostgREST 에 자동 반영하지 않는다(031 선례).
NOTIFY pgrst, 'reload schema';

-- ════════════════════════════════════════════════════════════════════════════
-- 🔴 롤백 (적용 후 되돌릴 때)
-- ════════════════════════════════════════════════════════════════════════════
--   drop index if exists product_snapshots_sibling_key_missing_idx;
--   drop index if exists product_snapshots_source_url_key_idx;
--   drop index if exists product_snapshots_sibling_keys_idx;
--   -- 🟢 컬럼은 **남겨도 무해** 하다(읽는 코드가 조회 전환 전까지 없다).
--   --    데이터를 비우려면: update product_snapshots
--   --      set source_url_key = null, canonical_url_key = null;
--   NOTIFY pgrst, 'reload schema';
--
-- ════════════════════════════════════════════════════════════════════════════
-- 🔴 적용 후 확인할 것 (적용 승인 시)
-- ════════════════════════════════════════════════════════════════════════════
--  ① 컬럼 둘이 `text` · nullable 이고 DEFAULT 가 **없는지**
--  ② 인덱스 셋이 생겼는지(그중 하나는 `where source_url_key is null` 부분 인덱스)
--  ③ 기존 컬럼·데이터가 **그대로** 인지(678행 · source_url/workspace 변경 0)
--  ④ 🔴 **이 시점에 조회는 전환하지 않는다**(S5 미승인) — 새 컬럼을 읽는 운영 경로가 0
--  ⑤ 새 스냅샷 저장 시 두 칸이 **같이** 채워지는지(한 칸만 채워지면 부분 기록 결함)
--  ⑥ 085 미적용 상태로 되돌려도 저장이 **막히지 않는지**(독립 3층 폴백)
-- ════════════════════════════════════════════════════════════════════════════
