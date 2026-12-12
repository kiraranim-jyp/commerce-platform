# RODM-02 작업 1 — 측정 SQL 파싱·실행 검증 결과

> 🔴 **운영 DB 에 접속하지 않았다.** 검증 환경은 **PGlite**(Postgres 를 WASM 으로 컴파일 ·
> 메모리 인스턴스)다. 🔴 버전 **PostgreSQL 19.0** 이고 **운영 버전은 모른다**.
> 🟢 하니스 `scripts/rodm-02-sql-validation.mjs` · 로그 `docs/RODM-02-SQL-VALIDATION-OUTPUT.md`.
> 🟢 레포 의존성 변경 **0** — PGlite 는 격리 디렉터리에 설치하고 `PGLITE_DIR` 로 받는다.

```
요약 — 파싱 실패 0 / 14 · 실행 실패 0 / 14 · 단언 실패 0 / 27
```

---

## 1. 🔴 이 검증이 «찾아낸» 결함 셋 — 전부 고쳤다

```
① 🔴🔴 **텍스트 비교가 틀렸다**(CPO 지적이 맞았다)
   RODM-01 은 `::timestamptz` 캐스트를 피하려고 ISO 문자열을 **텍스트로** 비교했다.
   실측 — P1 분모가 **텍스트 7 ↔ timestamptz 4**. 틀리게 들어온 셋:
     `2026-11-05T08:00:00+09:00`  → UTC 로는 **11-04T23:00Z** 라 P1 «밖» 인데 포함됐다
     `not-a-timestamp`            → 'n' > '2' 라 포함됐다
     `2026-13-45T99:99:99Z`       → 포함됐다
   🟢 고침 — **정규식으로 모양을 거른 뒤 `timestamptz` 로 비교** 한다.

② 🔴🔴 **정규식만으로는 달력을 검증할 수 없다**
   `2026-02-30T00:00:00.000Z` 는 모양이 맞고 캐스트는 실패한다 ⟹ **그 한 행이 Q1·Q3 를
   죽였다**(실측 `date/time field value out of range`).
   🟢 고침 — 가드에 **`pg_input_is_valid(…, 'timestamptz')`** 를 **AND** 로 더했다.
   🔴 그런데 그 함수 **단독도 안 된다** — `'now'`·`'infinity'` 를 **true** 로 통과시키고
      실제로 캐스트된다(실측). ⟹ 🟢 **둘을 같이** 쓴다. 계약 D-1 이 그것을 잠근다.
   🔴 `pg_input_is_valid` 는 **PG16+** 다 ⟹ Q0 가 `server_version_num` 을 첫 칸으로
      내고, PG15 대안은 `docs/RODM-02-ACCESS-SCOPE.md` §8 에 적었다.
   🔴 `to_timestamp(…, 'YYYY-MM-DD"T"HH24:MI:SS.MSOF')` 는 **`Z` 를 못 읽는다**(실측)
      ⟹ 대안이 되지 못한다.

③ 🔴 **`weakDropped` 가 숫자가 아니면 Q3b 가 죽었다**(실측 `invalid input syntax for
   type numeric: "x"`). 🟢 타입 가드 + `non_numeric` 칸을 더했다.
```

🟢🟢 **그리고 계약 D-3 이 하니스가 못 잡은 자리를 잡았다** — Q3·Q4 의 **고정 키 캐스트 12개**
가 가드 없이 있었다. 내 fixture 가 그 자리에 늘 숫자를 넣어 **실행 검증을 통과했다.**
🟢 그래서 손상된 `funnel`/`byProducer` fixture 를 추가하고 가드를 넣었다 —
`rows_nonnumeric` 이 **1** 로 세지고 질의는 **죽지 않는다**(실측).
🔵 **교훈 — 실행 검증과 소스 계약이 서로 다른 구멍을 덮는다.** 둘 다 필요했다.

---

## 2. 적대적 fixture — 14 스냅샷 (🔴 「정상만 넣고 통과」는 검증이 아니다)

| fixture | `at` | 노리는 것 |
|---|---|---|
| FANOUT | `2026-12-09T01:02:03.456Z` | 🔵 **링크 3 · 관측 4** fan-out · 해외 관측 1 혼입 |
| P1_ONLY | `2026-11-20T…Z` | `candidatePool` 없음 · 링크만(관측 0) |
| BEFORE_P1 | `2026-10-01T…Z` | 기간 밖 · 관측만(링크 0) |
| **OFFSET_TRAP** | `2026-11-05T08:00:00+09:00` | 🔴 텍스트 비교를 **틀리게** 만든다 |
| BAD_STRING | `not-a-timestamp` | Q0 `at_other` |
| BAD_RANGE | `2026-13-45T99:99:99Z` | 조인 정규식이 거르는지 |
| **IMPOSSIBLE** | `2026-02-30T00:00:00.000Z` | 🔴 모양 OK · **캐스트 실패** |
| AT_NUMBER | `12345`(숫자) | Q0 `at_not_string` |
| SR_NULL / SR_IS_NULL / SR_IS_STRING / EMPTY_WS | — | searchRun 부재·null·문자열·빈 jsonb |
| TYPE_MISMATCH | `2026-12-08T…Z` | `producers` 값이 문자열 · `funnel: {}` · `byProducer: []` |
| **FUNNEL_BAD** | `2026-12-08T12:00:00.000Z` | 🔴 **고정 키 손상**(`candidates:"x"` · `supplied:"z"`) |
| (고아) | — | 🔴 존재하지 않는 스냅샷을 가리키는 링크 1 · 관측 1 |

---

## 3. 예상 ↔ 실제 (단언 27건 전부 PASS · 발췌)

| 질의 | 예상 | 실제 |
|---|---|---|
| Q0 전수 | 14 | **14** |
| Q0 searchRun 없음 | 2 | **2** |
| Q0 객체 아님 | 2 | **2** |
| Q0 `at` 문자열 아님 | 1 | **1** |
| Q0 UTC 모양 | 6 (🔴 IMPOSSIBLE 포함) | **6** |
| Q0 오프셋 모양 | 1 | **1** |
| Q0 `at_other` | 2 | **2** |
| Q0b 모양 OK | 7 | **7** |
| **Q0b 모양 OK·캐스트 불가** | 1 | **1** |
| Q0b 캐스트 OK·모양 틀림 | 0 | **0** |
| **Q1 P1** | 4 | **4** (OFFSET_TRAP·IMPOSSIBLE 제외) |
| Q1 P2 | 3 | **3** |
| **텍스트 비교 P1** | 🔴 틀린다 | **7 ↔ timestamptz 4** |
| **Q6 국내 관측 합** | 5 (🔴 단순 조인이면 12) | **5** |
| Q6 링크 합 | 4 (dangling 1 은 조인 밖) | **4** |
| Q6 링크 O·관측 X | 1 | **1** |
| Q6 관측 O·링크 X | 1 | **1** |
| Q9 링크 `snapshot_id` NULL | 0 (스키마가 막는다) | **0** |
| **Q9 링크 dangling** | 1 | **1** |
| Q9 관측 dangling | 1 | **1** |
| Q2 `non_numeric` | 1 | **1** |
| Q3 `rows_nonnumeric` | 1 | **1** |
| Q3b `non_numeric` | 1 | **1** |
| Q4 `rows_nonnumeric` | 1 | **1** |
| Q5 `non_numeric` | ≥1 | **1** |
| Q8 출처 분리 | DOMESTIC_SHOP·SELLER_ORIGIN 별 행 | **그대로** |

🔵 **fan-out 검증이 핵심이다** — 같은 스냅샷에 링크 3 · 관측 4 를 넣었다. 단순 3-표
조인이면 **12행** 이 되어 두 수가 모두 부풀어 오른다. 🟢 사전 집계 CTE 로 **links 3 ·
obs 4** 가 그대로 유지됨을 실측했다.

---

## 4. 🔴 이 검증이 «증명하지 못하는» 것

```
① 🔴 운영 PostgreSQL 버전 — PGlite 는 PG19 다. 운영이 PG15 면 `pg_input_is_valid` 가
   **파싱되지 않는다** ⟹ Q0 를 먼저 돌려 `server_version_num` 을 읽는다
② 🔴 운영 데이터의 실제 형식 — Q0 가 운영에서 답한다. 🟢 코드상 생산자는 **하나**
   (`check/route.ts:572·573`의 `toISOString()`)지만 과거 코드·수동 편집은 확인 불가
③ 🔴 운영 규모의 성능 — fixture 는 스냅샷 14건이다. 실행 계획은 Supabase 에서 다르다
④ 🔴 Supabase 고유 설정(기본 역할·소유권·커넥션 풀러)은 재현하지 않았다
⑤ 🔴 `2026-02-30` 같은 **불가능 달력** 은 PG15 대안에서 여전히 질의를 죽인다
   (§ACCESS-SCOPE 8 에 완화와 남은 위험을 적었다)
```

---

## 5. 재현 방법

```bash
mkdir -p /tmp/pg && cd /tmp/pg && npm init -y && npm i @electric-sql/pglite
cd <repo> && PGLITE_DIR=/tmp/pg node scripts/rodm-02-sql-validation.mjs \
  docs/rodm-01-domestic-measurement.sql
# 권한 범위 검증
PGLITE_DIR=/tmp/pg node scripts/rodm-02-access-scope-validation.mjs
```
