# RODM-01 — 국내 읽기 전용 측정: 권한 설계 및 측정 SQL

> 🔴 **이 문서는 설계와 SQL 초안이다.** 운영 DB 접속 **0** · SELECT 실행 **0** ·
> 역할 생성 **0** · GRANT/REVOKE **0** · CREATE POLICY **0** · migration **0**.
> 🔴 **운영 코드 변경 0 · 배포 0 · push 0.**
> 🟢 SQL 전문은 `docs/rodm-01-domestic-measurement.sql`.
>
> 🔵🔵 **[2026-12-11 갱신 — RODM-02 가 이 문서의 세 곳을 «실측으로» 바꿨다]**
> ```
> ① 기간 비교 — 이 문서는 「텍스트 비교」를 권했다. 🔴 **그것이 틀렸다**(CPO 지적).
>    PGlite 실측에서 P1 분모가 **텍스트 7 ↔ timestamptz 4** 로 갈렸다 ⟹ SQL 은 이제
>    **정규식 + `pg_input_is_valid`** 가드를 쓴다. 상세 `docs/RODM-02-SQL-VALIDATION.md`
> ② 질의 수 **12 → 14** — `Q0`(형식 전수) · `Q0b`(캐스트 가능성)가 추가됐다
> ③ §4·§5 의 권한 설계는 **실측으로 확인됐고 대안이 셋으로 늘었다**(workspace 한정 B 추가)
>    ⟹ 🔵 **권한은 `docs/RODM-02-ACCESS-SCOPE.md` 를 읽는다**(이 문서보다 그쪽이 최신이다)
> ```

---

## 1. 기존 데이터 구조와 기준 시점

### 1-1. 영속 계측이 사는 자리

```
product_snapshots.workspace (jsonb, NOT NULL) -> 'searchRun'
  at                ISO 문자열 — 🔵 **기간 축은 이 칸이다**
  search            { query · searches · pages · perPage · organic · failed ·
                      errorName · errorStatus · errorCode · timeout } 또는 null
  producers         { WEB_SEARCH · OVERSEAS_AUTO · DOMESTIC_LISTING · GEMINI ·
                      SELLER_URL · REVIEWED_SAME } → 후보 수 (🔴 **일시 생산자 여섯만**)
  weakDropped       MI 판정 **뒤** DROPPED 수 (실행 단위 스칼라)
  funnel            { KR · OVERSEAS · UNKNOWN_MARKET } → cut()
                      cut = { candidates · SAME · PRESUMED_SAME · SIMILAR ·
                              CONFLICT · withPrice · sameOrPresumedWithPrice }
  producerMarkets   생산자 → { KR · OVERSEAS · UNKNOWN_MARKET }
  candidatePool     { v · byProducer · dropReasons · mismatch? } 또는 **null**
                      byProducer 는 **네 생산자만**(WEB_SEARCH · SELLER_URL ·
                      REVIEWED_SAME · DOMESTIC_LISTING) ·
                      각 칸 = { supplied · accepted · usable · miEligible ·
                                fetchCalls · overLimit · dropInput ·
                                droppedTotal · alreadyCandidate }
```

🔴 **기간 축에 `updated_at` 을 쓰지 않는다.** `saveSnapshotSearchRun` 이 쓰기마다
`updated_at` 을 갱신하므로 그 칸은 「분석 시각」이 아니고 셀러 편집과 구별되지 않는다.

🟢 **「계측 없음」과 「0」이 구별된다** — `candidatePool` 은 생산자가 하나도 돌지 않으면
**`null`** 을 반환하고(route.ts `if (present === 0) return null`), 돌았으면 `v: 1` 과
`byProducer` 가 선다. SQL 은 그 둘을 **다른 칸**(`candidatepool_key_present` ↔
`candidatepool_v1`)으로 센다.

### 1-2. 기준 시작점 — 🔴 칸마다 다르다

| 데이터 | 도입 커밋 | 시작 | 비고 |
|---|---|---|---|
| `searchRun` 자체 | `ff105cda` | 2026-11-03 | SEARCH-RUN-OBSERVABILITY-02 |
| `producers`·`funnel`·`producerMarkets`·`weakDropped` | `0a570343` | **2026-11-05** | MI-FUNNEL-PERSIST-01 |
| UPDATE 보존 | `83e70ee5` | 2026-11-06 | 🔴 그 전엔 셀러 편집이 `searchRun` 을 **지웠다** |
| `candidatePool` | `8bef8442` | **2026-12-07** | STEP1-POOL-METRICS |

🔴 **P1(11-05 이후)과 P2(12-07 이후)의 분모가 다르다 ⟹ 하나의 전환율로 합산하지 않는다.**
🔴 그리고 **11-06 이전 구간은 `searchRun` 자체가 유실됐을 수 있다**(보존 수정 전) ⟹
P1 의 실제 하한은 11-05 가 아니라 **11-06** 일 수 있다. 그 차이는 Q1·Q10 이 드러낸다.

### 1-3. 실제 스키마 (migrations 에서 읽었다 · 추측 0)

```
product_snapshots       id · source_url · title · thumbnail_url ·
                        status text CHECK (IN_PROGRESS | REGISTERED) ·
                        workspace jsonb NOT NULL · created_at · updated_at ·
                        last_opened_at · workspace_id uuid → workspaces(id) ON DELETE CASCADE
domestic_product_links  id · snapshot_id uuid **NOT NULL · FK 없음** ·
                        source_id uuid → domestic_price_sources(id) ON DELETE CASCADE ·
                        external_product_id · external_url NOT NULL ·
                        matched_brand/title/model_name/color ·
                        match_type CHECK (EXACT | HIGH_CONFIDENCE | REVIEW_REQUIRED | NOT_MATCHED) ·
                        match_confidence · match_reasons text[] ·
                        match_truth (030 · nullable + CHECK) ·
                        verified bool · verified_at ·
                        status CHECK (ACTIVE | PAUSED | BROKEN_LINK) ·
                        created_at · updated_at · **UNIQUE (snapshot_id, source_id)**
price_observations      id · snapshot_id uuid **NOT NULL · FK 없음** ·
                        source text NOT NULL **(CHECK 없음)** · source_label ·
                        source_product_url · currency NOT NULL ·
                        price_amount numeric **(040 에서 NOT NULL 해제)** ·
                        shipping_cost_amount · tax_amount · exchange_rate ·
                        price_krw numeric **(040 에서 NOT NULL 해제)** ·
                        market_code · market_country · shipping_policy_status/note ·
                        source_ref_id · checked_at · created_at
domestic_price_sources  domain text UNIQUE · category_scope text[] ·
                        collection_strategy CHECK (AUTO_API | AUTO_SCRAPE | MANUAL | NOT_AVAILABLE) ·
                        enabled bool · …
인덱스                  domestic_product_links (snapshot_id) ·
                        price_observations (snapshot_id, source, checked_at DESC)
```

🔴🔴 **작업지시서 §2-B ⑧ 의 「snapshot_id 가 NULL 인 고아」는 이 스키마에서 «구조적으로
불가능» 하다** — 두 표 모두 `NOT NULL` 이다. 🔴 대신 **FK 가 없다** ⟹ 삭제된 스냅샷을
가리키는 **dangling 행** 이 실제 위험이고 그것이 조인에서 사라진다. 🟢 Q9 가 **둘을 같이**
센다(전제를 가정하지 않고 확인한다).

🟢 **UNIQUE (snapshot_id, source_id)** 덕에 (스냅샷, 판매처) 중복 링크는 생기지 않는다.
🔴 **관측에는 그런 제약이 없다** ⟹ 관측 쪽은 **반드시 사전 집계** 한다(fan-out).

---

## 2. 측정 가능한 지표

| # | 지표 | 분모 | 출처 | 기간 |
|---|---|---|---|---|
| Q1 | 계측 보유 스냅샷 · 상태 · workspace_id 결측 | 스냅샷 전수 | snapshots | 전 기간 |
| Q2 | 일시 생산자별 후보 수 | `producers` 보유 실행 | searchRun | P1 |
| Q3 | 시장별 판정 분포 · 가격 도달 | `funnel` 보유 실행 | searchRun | P1 |
| Q3b | 판정 **뒤** DROPPED | `weakDropped` 보유 실행 | searchRun | P1 |
| Q4 | 수집 단계(supplied→accepted→usable→miEligible) | `byProducer` 보유 실행 | searchRun | **P2** |
| Q5 | 수집 탈락 사유별 URL 수 | 같음 | searchRun | **P2** |
| Q6 | 🔵 **스냅샷 → 링크 → 관측 도달** | 스냅샷(ALL/P1/P2 각각) | 3표 | 셋 다 |
| Q7 | 링크의 match_type × match_truth × verified × status | **링크 전수** | links | 전 기간 |
| Q8 | 관측 출처×통화 분포 · KRW/금액 결측 | **관측 전수** | observations | 전 기간 |
| Q9 | NULL 고아 **그리고** dangling | 각 표 전수 | 3표 | 전 기간 |
| Q10 | 주별 추이 | 주별 스냅샷 | 3표 | `searchRun.at` 보유 |
| Q11 | 등록부 수집전략×활성별 링크 생성 | 등록부 전수 | sources+links | 전 기간 |

🔵 **Q6 이 CPO 질문 ③(「찾고 판단했는데 연결이 안 되는가」)의 직접 분모** 다.

---

## 3. 측정 불가능한 지표와 원인 — 🔴 **0 으로 적지 않는다**

| 지표 | 왜 불가능한가 |
|---|---|
| 일시 후보 **전체 수** | `producers` 는 **일시 여섯** 의 합이고 등록부 경로가 빠진다 ⟹ 「국내 후보 전체」가 아니다 |
| 일시 후보 **별** 판정 결과 | `funnel`/`producerMarkets` 는 **집계** 다. 후보 단위 행이 DB 에 없다 |
| 국내 후보의 `price_status` 분포 | `price_status` 는 **`candidate_reviews`(081)에만** 있고 그 표는 079 `source` CHECK 로 **WEB_SEARCH·DOMESTIC_LISTING 을 담지 못한다** ⟹ 국내 축이 구조적으로 빈다. 🔴 `price_observations` 에는 그 칸이 **없다** |
| 가격 수집 **시도** 대비 실패율 | 「시도」를 세는 칸이 어디에도 없다(러너의 `priceFetchAttempted` 는 **영속되지 않는다**) |
| 등록부 후보 **전체 분모** | `PRODUCERS` 에 등록부 항목이 없다(DFI-01 F-1). 등록부 샵은 `searchResults` → 링크로 가고 evidence 배열에 담기지 않는다 |
| MI **CASE / basis** 별 반영 수 | CASE·`domesticBasis` 를 저장하는 칸이 없다(요청 응답 안에서만 산다) |
| 후보별 blocker / 축 분포 | `searchRun` 에도 링크 표에도 그 칸이 없다 |
| 2026-12-07 **이전** 수집 단계 | `candidatePool` 도입 전이다 — **영구 소급 불가** |
| 2026-11-06 **이전** `searchRun` | 보존 수정 전이라 셀러 편집이 지웠을 수 있다 |
| dangling 행이 **언제** 끊겼는지 | 삭제 이력이 없다 |
| 어댑터 유무 | DB 에 그 칸이 없다 — **코드에만** 있다(현재 DOMESTIC 어댑터 8) |

---

## 4. 읽기 전용 권한 설계안 — A / B 비교

### 안 A — 전용 읽기 전용 DB 역할

```sql
-- 🔴 실행하지 않았다. CEO 승인 시의 «설계» 다.
CREATE ROLE ttaejyo_ro LOGIN PASSWORD '<CEO 가 설정>';
GRANT CONNECT ON DATABASE <db> TO ttaejyo_ro;
GRANT USAGE ON SCHEMA public TO ttaejyo_ro;
GRANT SELECT ON product_snapshots, domestic_product_links,
                price_observations, domestic_price_sources TO ttaejyo_ro;
-- 🔴 아래 «하나» 가 더 필요하다 — §5 참조(RLS 때문이다)
```

### 안 B — 집계 전용 읽기 인터페이스

두 변형이 있고 **보안 경계가 서로 다르다**.

```
B-1  DB 안의 SECURITY DEFINER 뷰/함수 — 고정 집계만 반환 · 낮은 권한 역할에 EXECUTE
     🔴 SECURITY DEFINER 는 **소유자 권한으로 돌아 RLS 를 우회** 한다 ⟹
        보안 경계가 «함수 본문» 이다(동적 SQL 금지 · 입력 파라미터 최소)
B-2  관리자 앱의 집계 전용 라우트 — 고정 질의를 service-role 로 실행하고
     **집계 숫자만** 반환 · 기존 인증으로 보호
     🟢 자격증명이 서버를 떠나지 않고 **반환 스키마가 코드로 고정** 되어 URL 유출이
        구조적으로 불가능하다
     🔴 **새 코드 + 배포** 다. 질문이 바뀌면 매번 배포한다
```

### 비교

| 축 | 안 A (전용 역할) | 안 B-1 (DB 함수) | 안 B-2 (앱 라우트) |
|---|---|---|---|
| 필요 DB 권한 | `CREATE ROLE` + `GRANT SELECT` ×4 + §5 조치 | 함수 생성(소유자) + `GRANT EXECUTE` | **0**(기존 service-role 재사용) |
| RLS 관계 | 🔴 **정책 없으면 0건** — 정책 추가 또는 `BYPASSRLS` 필요 | 🔴 DEFINER 가 **우회** 한다(암묵적) | 🔴 service-role 이 **우회** 한다(현행과 동일) |
| 운영 위험 | 🟡 자격증명이 **DB 밖으로 나간다** · 전 workspace 가 읽힌다 | 🟡 함수가 곧 권한 경계 — 동적 SQL 이 들어가면 무너진다 | 🟢 가장 낮다 · 🔴 단 라우트 인증이 경계다 |
| 유지보수 | 🔴 새 표마다 재 GRANT(또는 DEFAULT PRIVILEGES) | 🔴 질문마다 함수 수정(DDL) | 🔴 질문마다 **배포** |
| 회수·폐기 | 🟢 `REVOKE` + `DROP ROLE`(+ `DROP POLICY`) **2~3문** | 🟡 `DROP FUNCTION` + 권한 회수 | 🟢 라우트 삭제 + 재배포 |
| 권한 검증 | `SET ROLE ttaejyo_ro;` → ⒜ `SELECT count(*)` **> 0** ⒝ `INSERT` **반드시 실패** ⒞ 목록 밖 표 `SELECT` **반드시 실패** | `SELECT` 함수 → 집계만 나오는지 · 원문 칸 0 | 라우트 응답 스키마 검사(계약 테스트 가능) |
| 질의 유연성 | 🟢 **높다** — SQL 을 그대로 돌린다 | 🔴 고정 | 🔴 고정 |

🔴🔴 **`service_role` · `postgres` · `BYPASSRLS` 를 「읽기 전용」으로 설계하지 않았다.**
세 자격증명 모두 **쓰기 가능** 하고 RLS 를 우회한다(현행 코드 실측: service-role 19곳 ·
`DATABASE_URL` 5곳 — `DATABASE_URL` 은 `postgres` superuser).

🟡 **CTO 의견(결정은 CEO)** — 지금 필요한 것은 **12개 질의를 한 번 돌려 보는 것** 이고
질문이 더 생길 가능성이 높다 ⟹ **안 A + §5 의 ⒝(역할 한정 정책)** 가 비용 대비 가장
낫다. 회수가 2~3문이고 다른 역할에 **영향이 0** 이다. 🔴 측정이 상시화되면 **B-2** 로
옮기는 것이 맞다(자격증명이 DB 밖으로 나가지 않는다).

---

## 5. RLS 정책이 없는 상태에서 «실제로» 필요한 최소 조치

🔴 **실측** — `enable row level security` 가 **19개 표** 에 걸려 있고(네 측정 대상 전부 포함)
`CREATE POLICY` 는 migrations 에 **0건** 이다. Postgres 에서 **RLS 활성 + 정책 0 = deny-all**
(소유자·superuser·`BYPASSRLS`만 예외) ⟹ 🔴 **SELECT 만 부여한 새 역할은 행을 0건 받는다.**

세 길이 있고 **위험이 다르다**:

```
⒜ ALTER ROLE ttaejyo_ro BYPASSRLS;
   🔴🔴 **권장하지 않는다** — 그 속성은 「읽기 전용」이 아니라 **격리 해제** 다. 권한이
      SELECT 뿐이어도 **모든 workspace 의 모든 행** 을 보고, 뒤에 권한이 늘면 그대로 쓰기까지
      우회한다. CPO 가 금지한 취급과 같은 모양이다
⒝ CREATE POLICY rodm_ro_select ON <표> FOR SELECT TO ttaejyo_ro USING (true);   ← 🟢 최소
   🟢 **역할 한정** 이라 다른 역할의 동작이 한 글자도 바뀌지 않는다(정책은 `TO` 로 적용 대상이
      고정된다) · `FOR SELECT` 라 쓰기 경로가 열리지 않는다 · 회수는 `DROP POLICY` 하나
   🔴 부작용으로 적어야 하는 것 — 네 표에 **정책이 처음 생긴다**. 지금은 정책이 0이라
      service-role/superuser 만 읽고 있고, 이 뒤에는 「정책이 있는 표」가 된다. 🔴 나중에
      누군가 `USING (true)` 를 보고 **전역 정책** 으로 오해해 `TO` 를 지우면 anon 에게도
      열린다 ⟹ 정책 이름에 역할을 박고 주석을 남긴다
   🔴 `USING (true)` 는 **전 workspace 를 읽는다**. 측정 목적상 의도된 것이지만
      **멀티테넌시 경계를 넘는 읽기** 이므로 CEO 가 그 사실을 알고 승인해야 한다
      (좁히려면 `USING (workspace_id = '<측정 대상>')` — 🔴 단 두 자식 표에는
       `workspace_id` 칸이 **없다** ⟹ 서브쿼리가 필요하고 비용이 든다)
⒞ 측정 대상만 담은 **집계 뷰** 를 만들고 그 뷰에만 SELECT 부여
   🔴 뷰는 기본적으로 **소유자 권한으로 기반 표를 읽는다**(RLS 우회) ⟹ B-1 과 같은 성질이고
      「읽기 전용 역할」이 아니라 **우회 경계** 를 만드는 선택이다
```

🟢 **그래서 최소 조치는 ⒝ 하나** 다 — `CREATE ROLE` + `GRANT SELECT`(4표) +
`CREATE POLICY … FOR SELECT TO ttaejyo_ro`(4표). 🔴 **CTO 는 그중 아무것도 실행하지 않았다.**

### 권한 검증 절차(승인 뒤 · 순서 고정)

```
1  SET ROLE ttaejyo_ro;
2  SELECT count(*) FROM product_snapshots;        → 🔴 **> 0 이어야 한다**(0 이면 RLS 가 막은 것)
3  INSERT INTO price_observations …               → 🔴 **반드시 실패해야 한다**
4  SELECT * FROM workspaces;                      → 🔴 **반드시 실패해야 한다**(목록 밖)
5  2 가 0 이고 3·4 가 실패하면 → 정책 누락이다. 측정을 시작하지 않는다
```

---

## 6. CEO 승인 없이는 실행할 수 없는 항목

```
① 운영 DB 접속 · SELECT 실행            ② CREATE ROLE · GRANT · 비밀번호 설정
③ CREATE POLICY(§5 ⒝)                  ④ ALTER ROLE … BYPASSRLS(🔴 권장하지 않음)
⑤ 안 B-1 의 함수 생성 · 안 B-2 의 배포   ⑥ 측정 결과의 외부 공유 범위
🔴 전 workspace 를 읽는다는 사실 자체가 **CEO 가 알고 승인해야 하는 항목** 이다(§5 ⒝)
```

---

## 7. 예상 결과 테이블 샘플 — 🔴 **예시 «모양» 이고 측정값이 아니다**

```
Q1   snapshots_total | with_searchrun | p1_since_1105 | p2_since_1207 | candidatepool_v1
     678             | <미측정>       | <미측정>      | <미측정>      | <미측정>

Q2   producer         | runs_with_key | candidates_sum | runs_nonzero
     WEB_SEARCH       | <미측정>      | <미측정>       | <미측정>
     DOMESTIC_LISTING | …             | …              | …
     (여섯 행 — 🔴 등록부 행은 **나오지 않는다**)

Q3   market         | runs | candidates | same_cnt | presumed_same_cnt | with_price
     KR             | …    | …          | …        | …                 | …
     OVERSEAS       | …    | …          | …        | …                 | …
     UNKNOWN_MARKET | …    | …          | …        | …                 | …

Q6   label         | snapshots | with_link | with_domestic_obs | link_but_no_obs
     ALL           | 678       | <미측정>  | <미측정>          | <미측정>
     P1_SINCE_1105 | …         | …         | …                 | …
     P2_SINCE_1207 | …         | …         | …                 | …

Q9   tbl                    | rows_total | snapshot_id_null | dangling_snapshot
     domestic_product_links | …          | **0 예상**        | <미측정>
     price_observations     | …          | **0 예상**        | <미측정>
     🔴 `snapshot_id_null` 0 은 **스키마가 보장** 하지만 가정하지 않고 측정한다
```

🔴 **해석 규칙**(작업지시서 §6 그대로) — 데이터 없음 ≠ 0건 · 측정불가 ≠ 실패 ·
링크 없음 ≠ 후보 미발견 · 관측 없음 ≠ 수집 미시도 · 일시 판정과 영속 링크 **합산 금지** ·
PRESUMED_SAME 은 확정 동일상품이 아니다 · G1~G5 불변 · null `price_status` 의미 불변 ·
관측만으로 AI 판정 정확도를 단정하지 않는다.

---

## 8. 코드 변경 · 운영 영향

```
운영 코드 변경     **0**
schema / migration **0**
DB 접속·쓰기       **0**
배포 / push        **0**
추가 산출물        docs 2개 + 계약 테스트 1개(테스트 전용 · 운영 경로 0)
🔴 SQL 구문은 **실행으로 검증되지 않았다** — 이 환경에 psql 과 SQL 파서가 **둘 다 없다**.
   그래서 위험한 구성을 피했다(LATERAL VALUES 제거 · 사전 집계 CTE · 평범한 UNION ALL).
   🔴 「구문 검증됨」으로 적지 않는다.
```
