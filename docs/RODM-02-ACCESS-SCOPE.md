# RODM-02 — 읽기 전용 접근 범위: 실측 검증과 권한 설계안

> 🔴 **운영 DB 에 접속하지 않았다.** 역할·GRANT·정책을 만든 곳은 **PGlite 메모리
> 인스턴스** 다(CPO §1-2 「별도 테스트 DB 또는 격리된 PostgreSQL 환경」).
> 🔴 운영 역할 생성 **0** · GRANT **0** · CREATE POLICY **0** · migration **0** · 배포 **0**.
> 🟢 하니스 `scripts/rodm-02-access-scope-validation.mjs` · 로그 `docs/RODM-02-ACCESS-SCOPE-OUTPUT.md`
> (단언 **16/16 PASS**).

---

## 1. 검증 환경과 그 한계

```
🟢 PGlite 0.6.3 = Postgres 를 WASM 으로 컴파일한 것 — `CREATE ROLE` · `ENABLE RLS` ·
   `CREATE POLICY` · `SET ROLE` · `pg_roles` · `pg_auth_members` 전부 동작한다
🔴 버전이 **PostgreSQL 19.0** 이고 **운영 버전은 모른다** ⟹ 아래 결과는 「Postgres 의
   RLS 의미론」을 검증한 것이고 「운영 인스턴스에서 그대로 재현된다」는 보장이 아니다.
   🟢 그래서 측정 SQL 의 **Q0 첫 칸이 `server_version_num`** 이다 — 운영에서 처음
      읽는 값이 버전이고, 그 값으로 PG16+ 경로와 PG15 대안을 가른다(§9).
🔴 Supabase 고유 설정(기본 역할 `anon`/`authenticated`/`service_role`, 소유권, 커넥션
   풀러)은 **재현하지 않았다** — 승인 뒤 §8 절차로 운영에서 확인해야 한다.
```

---

## 2. 🔵 실측 — 세 상태

| 상태 | product_snapshots | links | observations | sources |
|---|---:|---:|---:|---:|
| 소유자 기준(진실값) | 4 | 5 | 5 | 1 |
| **S0 정책 0 + `GRANT SELECT`** | **0** | **0** | **0** | **0** |
| A `USING (true)` | 4 | 5 | 5 | 1 |
| B workspace 한정 | **2** | **2** | **2** | 1 |

🔴🔴 **S0 이 이 WU 의 핵심 증거다** — 「RLS 가 켜져 있고 정책이 없으면 SELECT 권한만
준 역할은 아무것도 못 읽는다」가 **추론이 아니라 실측** 이 됐다. 운영에서 역할만 만들고
정책을 빼면 **측정이 0건으로 돌아오고**, 그것을 「데이터가 없다」로 읽으면 이 트랙이
여덟 번 밟은 그 함정에 다시 빠진다.

🟢 **차단 전수 — 전부 거부됐다**: `INSERT`(snapshots·sources) · `UPDATE`(links) ·
`DELETE`(observations) · 권한 목록 **밖** 표 `SELECT`(workspaces) · `CREATE TABLE`.

🟢 **역할 속성 실측** — `rolsuper` `rolbypassrls` `rolcreaterole` `rolcreatedb`
`rolreplication` **전부 false** · `rolinherit` false · `rolconnlimit` 2 · 만료 있음.

---

## 3. 🔴🔴 B 의 «대가» — 측정 두 개가 사라진다

```
A 에서  링크 dangling = **1**        B 에서  링크 dangling = **0**
```
🔴 **정책이 그 행을 먼저 지운다.** dangling 행은 가리키는 스냅샷이 없으므로 자식 정책의
`EXISTS (… workspace_id = …)` 가 **거짓** 이 되고, 그래서 **Q9 가 고아를 셀 수 없다.**
🔴 같은 이유로 `workspace_id IS NULL` 인 스냅샷이 B 에서 **보이지 않는다** ⟹ Q1 의
`workspace_id_null` 도 **구조적으로 0** 이 된다.

🔵 **그러므로 B 는 「A 보다 안전한 같은 측정」이 아니다 — 측정 범위가 다른 다른 측정이다.**
🔴 「B 에서 dangling 0」을 「고아가 없다」로 적으면 거짓이다. 🟢 B 를 고르면 Q1 의
`workspace_id_null` 과 Q9 를 **「측정불가」로 표시** 해야 한다.

🟢 **재귀·성능은 문제가 아니었다**(실측):
```
자식↔부모 조인이 무한 재귀 없이 돈다 — 정책이 서로를 호출하지 않는다(부모 정책은
  부모 표만 참조하고, 자식 정책은 부모를 «읽기만» 한다)
계획 = `Seq Scan on domestic_product_links` + **`hashed SubPlan`**
  ⟹ 🟢 정책 서브쿼리가 **한 번 해시** 되고 **행마다 재실행되지 않는다** (성능 우려가
     예상보다 낮다) · 🔴 외부 Seq Scan 은 집계 질의라 당연하고 정책 탓이 아니다
```
🔴 단 **운영 데이터 규모에서 다시 확인해야 한다** — 이 fixture 는 스냅샷 4건이다.

🔴 **등록부(`domestic_price_sources`)는 좁힐 축이 없다** — workspace 에 매이지 않은
전역 카탈로그다(`domain` UNIQUE · workspace 칸 없음). B 에서도 `USING (true)` 다.
🟢 그 표에는 상품·가격·판매 데이터가 없다(도메인·전략·활성 플래그뿐).

---

## 4. 세 대안 비교

| 축 | **A** 전용 읽기 전용 역할 | **B** workspace 한정 역할 | **C** 앱 집계 인터페이스 |
|---|---|---|---|
| 필요 DB 변경 | `CREATE ROLE` + `GRANT SELECT`×4 + `CREATE POLICY`×4 | A 와 같고 정책이 더 복잡(서브쿼리 2) | **0** |
| 데이터 범위 | 🔴 **전 workspace** | 🟢 지정한 workspace 1개 | 🟡 코드가 정하는 범위(현재 service-role = 전체) |
| RLS 관계 | 정책이 열어 준 만큼 | 같음 · 🟢 부모/자식 범위가 **일치** 함을 실측 | 🔴 service-role 이 **우회**(현행과 동일) |
| 측정 완전성 | 🟢 **Q0~Q11 전부** | 🔴 **Q1 `workspace_id_null` · Q9 불가** | 🟢 코드가 허용한 범위 |
| 보안 위험 | 🟡 자격증명이 DB 밖으로 · 전 테넌트 열람 | 🟢 **가장 낮다**(열람 범위가 좁다) | 🟢 자격증명이 서버를 안 떠난다 · 🔴 라우트 인증이 경계 |
| 질의 유연성 | 🟢 SQL 그대로 | 🟢 SQL 그대로 | 🔴 고정 — 질문마다 **배포** |
| 구현 비용 | 🟢 SQL 8문 | 🟡 SQL 8문(정책이 길다) | 🔴 라우트 + 계약 + 배포 |
| 회수 | 🟢 `DROP POLICY`×4 + `DROP ROLE` | 동일 | 🟢 라우트 삭제 + 배포 |
| 만료 | 🟢 `VALID UNTIL` 로 **자동 폐기** | 동일 | 🔴 코드는 스스로 만료되지 않는다 |
| 상속 번짐 | 🟡 `GRANT rodm_ro TO …` 로 번질 수 있다(§6) | 동일 | 🟢 해당 없음 |

🟡 **CTO 의견(결정은 CEO)** — **B 를 기본으로, A 를 「Q9·NULL 측정이 필요할 때 한
번」으로.** 근거: ⒜ 이번 측정의 본론(Q6 연결 funnel)은 **B 로 충분하다** ⒝ Q9 는
**한 번만** 필요한 건강검진이다 ⒞ B 는 열람 범위가 좁아 승인 문턱이 낮다.
🔴 **A 와 B 를 같은 역할에 겹쳐 두지 않는다** — 정책이 `OR` 로 합쳐져 **B 가 무의미해진다**
(Postgres 는 같은 명령에 대한 PERMISSIVE 정책을 OR 로 묶는다).

---

## 5. 최소 권한 SQL 초안 — 🔴 **실행하지 않았다**

### 5-1. 역할 (A·B 공통)

```sql
-- 🔴 비밀번호는 CEO 가 설정한다. CTO 는 값을 보지도 만들지도 않는다.
CREATE ROLE rodm_ro
  LOGIN PASSWORD '<CEO 설정>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS NOREPLICATION
  CONNECTION LIMIT 2
  VALID UNTIL '2027-01-15 00:00:00+00';     -- 🟢 자동 폐기 — 잊어도 닫힌다

GRANT USAGE ON SCHEMA public TO rodm_ro;
GRANT SELECT ON product_snapshots, domestic_product_links,
                price_observations, domestic_price_sources TO rodm_ro;
-- 🔴 `GRANT SELECT ON ALL TABLES` 를 쓰지 않는다 · `ALTER DEFAULT PRIVILEGES` 도 쓰지
--    않는다(뒤에 생기는 표가 **자동으로** 열린다).
```

### 5-2. 안 B 정책 (권장)

```sql
CREATE POLICY rodm_ro_select ON product_snapshots
  FOR SELECT TO rodm_ro USING (workspace_id = '<측정 대상 workspace uuid>'::uuid);

CREATE POLICY rodm_ro_select ON domestic_product_links
  FOR SELECT TO rodm_ro USING (EXISTS (
    SELECT 1 FROM product_snapshots s
     WHERE s.id = domestic_product_links.snapshot_id
       AND s.workspace_id = '<측정 대상 workspace uuid>'::uuid));

CREATE POLICY rodm_ro_select ON price_observations
  FOR SELECT TO rodm_ro USING (EXISTS (
    SELECT 1 FROM product_snapshots s
     WHERE s.id = price_observations.snapshot_id
       AND s.workspace_id = '<측정 대상 workspace uuid>'::uuid));

-- 🔴 등록부는 workspace 축이 없다(전역 카탈로그) ⟹ 좁힐 수단이 없다.
CREATE POLICY rodm_ro_select ON domestic_price_sources
  FOR SELECT TO rodm_ro USING (true);
```

### 5-3. 안 A 정책 (Q9·NULL 측정이 필요할 때만)

```sql
-- 🔴 A 와 B 를 겹쳐 두지 않는다 — 먼저 B 정책을 DROP 한다.
DROP POLICY rodm_ro_select ON product_snapshots;
DROP POLICY rodm_ro_select ON domestic_product_links;
DROP POLICY rodm_ro_select ON price_observations;

CREATE POLICY rodm_ro_select ON product_snapshots      FOR SELECT TO rodm_ro USING (true);
CREATE POLICY rodm_ro_select ON domestic_product_links FOR SELECT TO rodm_ro USING (true);
CREATE POLICY rodm_ro_select ON price_observations     FOR SELECT TO rodm_ro USING (true);
```
🔴 **A 는 전 테넌트 열람이다** — CEO 가 그 범위를 명시적으로 승인해야 한다.

### 5-4. 회수 (두 안 공통 · 🟢 5문)

```sql
DROP POLICY IF EXISTS rodm_ro_select ON product_snapshots;
DROP POLICY IF EXISTS rodm_ro_select ON domestic_product_links;
DROP POLICY IF EXISTS rodm_ro_select ON price_observations;
DROP POLICY IF EXISTS rodm_ro_select ON domestic_price_sources;
DROP ROLE IF EXISTS rodm_ro;          -- 🟢 소유 객체가 없으므로 REASSIGN 불필요
```

---

## 6. 🔵 상속 — 이 역할이 다른 계정으로 번질 수 있는가

```
🟢 실측 — 생성 직후 `pg_auth_members` 에 `rodm_ro` 를 부여받은 역할 **0**.
🔴 그러나 **구조적으로 번질 수 있다** — 누군가 `GRANT rodm_ro TO authenticated;`
   를 하면 그 역할을 상속하는 **모든 앱 사용자** 가 이 SELECT 를 얻는다.
   🔴 `NOINHERIT` 는 **이 역할이 남을 상속하지 않는다** 는 뜻이고, **남이 이 역할을
      상속하는 것을 막지 않는다.** 그 차이를 혼동하지 않는다.
🟢 통제 수단 셋 — ⒜ 아무에게도 `GRANT` 하지 않는다 ⒝ `VALID UNTIL` 로 자동 폐기
   ⒞ 아래 질의로 주기적 확인:
```
```sql
SELECT r.rolname AS granted_to
  FROM pg_auth_members m
  JOIN pg_roles g ON g.oid = m.roleid
  JOIN pg_roles r ON r.oid = m.member
 WHERE g.rolname = 'rodm_ro';     -- 🔴 0행이 아니면 즉시 REVOKE
```
🔴 Supabase 의 `postgres`·`service_role` 은 이 역할과 **무관하게** 이미 전체를 읽는다 —
이 역할을 추가해도 그 둘의 권한은 **넓어지지도 좁아지지도 않는다**.

---

## 7. 🔵 승인 뒤 검증 절차 (순서 고정 · 🔴 하나라도 어긋나면 측정을 시작하지 않는다)

```
1  psql -U rodm_ro   또는   SET ROLE rodm_ro;
2  SELECT current_setting('server_version_num');    → PG16+ 인지 확인(§9)
3  SELECT count(*) FROM product_snapshots;          → 🔴 **> 0**  (0 이면 **정책 누락** 이다.
                                                       「데이터가 없다」로 읽지 않는다)
4  INSERT INTO price_observations …                 → 🔴 **반드시 실패**
5  UPDATE domestic_product_links SET verified=true  → 🔴 **반드시 실패**
6  SELECT count(*) FROM workspaces;                 → 🔴 **반드시 실패**(목록 밖)
7  §6 의 상속 질의                                   → 🔴 **0행**
8  Q0 를 돌려 `at_other`·`at_not_string` = 0 확인     → 🔴 0 이 아니면 기간 질의 중단
9  (PG16+) Q0b 를 돌려 `shape_ok_not_castable` 확인   → 0 이 아니면 그 행은 **「시각 불명」**
10 그 뒤에 Q1~Q11
```

---

## 8. 🔴 PG15 이하라면 — 기간 가드 대안

측정 SQL 의 기간 가드는 **정규식 + `pg_input_is_valid`** 를 같이 쓴다. 🔴 후자는
**PG16+** 라 PG15 에서는 **파싱조차 되지 않는다**. 그때의 대안:

```sql
-- PG15 이하 — `pg_input_is_valid` 를 빼고 정규식만 쓴다
CASE WHEN (workspace -> 'searchRun' ->> 'at')
          ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
     THEN (workspace -> 'searchRun' ->> 'at')::timestamptz END
```
🔴🔴 **남는 위험을 이름으로 적는다** — 정규식은 **달력을 검증하지 못한다**.
`2026-02-30T00:00:00.000Z` 는 모양이 맞고 캐스트는 실패하며, **그 한 행이 질의 전체를
죽인다**(PGlite 에서 Q1·Q3 가 실제로 죽었다 — 그래서 `pg_input_is_valid` 를 넣었다).
🟢 완화 — ⒜ Q0 의 `at_other` 가 0 임을 먼저 확인한다 ⒝ `searchRun.at` 의 **유일한
생산자가 `new Date().toISOString()`** 이므로 불가능한 달력 날짜를 만들 수 없다
(`check/route.ts:572·573` · 호출부 **1곳** 전수 확인) ⒞ Q0b 를 **건너뛴다**(PG16+ 전용).
🔴 그래도 「과거 코드나 수동 편집」 가능성은 남는다 ⟹ PG15 라면 **A/B 중 어느 안이든
Q1 을 가장 먼저 단독 실행** 해 죽지 않는지 확인하고 넘어간다.

---

## 9. CEO 승인 항목

```
① 역할 생성 `rodm_ro` + 비밀번호 설정(🔴 CTO 는 값을 보지 않는다)
② `GRANT USAGE`/`GRANT SELECT`(네 표만)
③ `CREATE POLICY` — **안 B(workspace 한정)** 또는 **안 A(전 workspace)** 중 하나
   🔴 A 를 고르면 **전 테넌트 열람** 을 승인하는 것이다
   🔴 B 를 고르면 **Q9(고아) 와 Q1 의 `workspace_id_null` 이 측정불가** 가 된다
④ 측정 대상 workspace uuid(안 B)
⑤ `VALID UNTIL` 날짜
⑥ 측정 결과의 공유 범위
🔴 ①~⑤ 중 **하나라도 CTO 가 실행하지 않았다.** 전부 승인 대기다.
```

---

## 10. 코드 변경 · 운영 영향

```
운영 코드 변경 **0** · schema/migration **0** · 운영 DB 접속·쓰기 **0** · 배포/push **0**
레포 의존성 변경 **0** — PGlite 는 **격리 디렉터리** 에 설치했고 하니스는 `PGLITE_DIR`
  환경변수로 그 경로를 받는다(레포 `package.json` 무변경)
산출물 — 하니스 2개(`scripts/rodm-02-*.mjs`) · 로그 2개 · 문서 2개 · 측정 SQL 갱신
```
