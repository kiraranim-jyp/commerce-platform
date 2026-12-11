# RODM-02 ACCESS-SCOPE — 실행 출력 (증거)

> 🔴 격리 PGlite 출력 그대로다. 운영 DB 접속 **0**.
> 재현: `PGLITE_DIR=<tmp>/pg node scripts/rodm-02-access-scope-validation.mjs`

```
[env] PostgreSQL 19.0 (PGlite 0.6.3)
[role] rodm_ro 생성 — SELECT 만 · BYPASSRLS 없음 · 만료 2027-01-15 · 접속 2
[truth] 소유자 기준: {"product_snapshots":4,"domestic_product_links":5,"price_observations":5,"domestic_price_sources":1}

[S0] 정책 0 · SELECT 권한만: {"product_snapshots":0,"domestic_product_links":0,"price_observations":0,"domestic_price_sources":0}
[A ] USING (true): {"product_snapshots":4,"domestic_product_links":5,"price_observations":5,"domestic_price_sources":1}
[B ] workspace 한정: {"product_snapshots":2,"domestic_product_links":2,"price_observations":2,"domestic_price_sources":1}
[B ] 계획: Aggregate |   ->  Seq Scan on domestic_product_links |         Filter: (ANY (snapshot_id = (hashed SubPlan exists_to_any_1).col1)) |         SubPlan exists_to_any_1 |           -> 
[role] 속성: {"rolsuper":false,"rolbypassrls":false,"rolcreaterole":false,"rolcreatedb":false,"rolinherit":false,"rolreplication":false,"rolconnlimit":2,"has_expiry":true}

──────── 단언 ────────
PASS  🔴🔴 S0 — RLS 켜짐 + 정책 0 ⟹ 네 표 **전부 0행**(deny-all 이 실측됐다)  [{"product_snapshots":0,"domestic_product_links":0,"price_observations":0,"domestic_price_sources":0}]
PASS  A — USING (true) 는 **전 workspace** 를 돌려준다(소유자와 같은 수)  [{"product_snapshots":4,"domestic_product_links":5,"price_observations":5,"domestic_price_sources":1}]
PASS  A — Q9 의 dangling 이 보인다(1)  [1]
PASS  B — 스냅샷 2건만(WS_A) · NULL workspace 와 WS_B 는 제외  [2]
PASS  B — 자식도 2건만(서브쿼리 범위가 부모와 일치한다)  [links 2 obs 2]
PASS  🔴🔴 B — **Q9 의 dangling 이 «0» 으로 보인다** — 정책이 그 행을 먼저 지운다 ⟹ 고아 측정이 불가능해진다  [0 (A 에서는 1)]
PASS  B — 자식↔부모 조인이 **무한 재귀 없이** 돈다(정책이 서로를 부르지 않는다)  [2]
PASS  B — 정책 서브쿼리가 **한 번 해시** 된다(`hashed SubPlan`) — 행마다 재실행되지 않는다  [Aggregate |   ->  Seq Scan on domestic_product_links |         Filter: (ANY (snapshot_id = (hashed SubPlan exists_to_any]
PASS  🟢 차단 — INSERT snapshots
PASS  🟢 차단 — UPDATE links
PASS  🟢 차단 — DELETE obs
PASS  🟢 차단 — INSERT sources
PASS  🟢 차단 — SELECT 범위 밖(workspaces)
PASS  🟢 차단 — CREATE TABLE
PASS  🔵 상속 — `rodm_ro` 를 부여받은 역할 0(아무 계정도 상속하지 않는다)  [0]
PASS  🔵 역할 속성 — super/bypassrls/createrole/createdb/replication 전부 false · 만료 있음  [{"rolsuper":false,"rolbypassrls":false,"rolcreaterole":false,"rolcreatedb":false,"rolinherit":false,"rolreplication":false,"rolconnlimit":2,"has_expiry":true}]

요약 — 단언 실패 0 / 16
```
