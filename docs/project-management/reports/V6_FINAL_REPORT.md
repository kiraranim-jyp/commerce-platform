# V6 최종 보고 — PR #9 Production Gate + S2-1 Persistent Evidence Basis

> 🔴 완료되지 않은 항목을 완료로 표기하지 않는다(CPO v6 PART 7).
> 🔴 등급을 섞지 않는다 — `Build PASS` ≠ `Runtime PASS` ≠ `Production PASS`.

---

## ① 저장소 · branch · HEAD 기준선

```
root            C:/Users/김성길/Documents/GitHub/commerce-platform   (= MAIN · 사용자 체크아웃)
CTO 작업 트리    C:/wta3   branch `s2-1-domestic-aggregation`
origin/main     1e0ada7099a538fd30b976c029929f6aa33b3c9b
PR #9 head      0d6d4c9fa913082b8bf63df725816ada3f81494b
PR #10 head     2b93a5986cb6bcb7a6e6a7d39865244e963a9b20  (v6 커밋 · S2-1 `2f501f83` 위)
worktree        7개 — MAIN · wta3(CTO) · wta3base · wtdep · wtint · wtkids · wtr7
stash           stash@{0} "WIP on main: e677ae0 …"   🟢 **건드리지 않았다**
```

---

## ② PR #9 Preview 인증 및 Runtime 결과

### 2-A. 상태 (분리해서 적는다)

| 축 | 결과 |
|---|---|
| PR HEAD | `0d6d4c9f` |
| Preview 배포 | `dpl_GaYWHYKWjTt61UEa8oZTygnhJvsc` · target **preview** · status **● Ready** |
| **SHA 일치** | 🟢 **확인** — 그 deployment 가 **커밋 `0d6d4c9f` 의 GitHub status** 로 달려 있다(state `success`) |
| CI 필수 체크 | 🟢 **완료** — `Vercel` SUCCESS · `Vercel Preview Comments` SUCCESS · failing **0** · pending **0** |
| mergeable | 🟢 `MERGEABLE` · mergeStateStatus `CLEAN` |
| **Preview Build** | 🟢 **SUCCESS** |
| **Preview Runtime** | 🔴 **미검증** |

### 2-B. 302 의 정확한 차단 지점 — **Vercel Authentication (Deployment Protection)**

```
GET /  ·  /today  ·  /api/price-history/check      → 전부 **HTTP 302**
Location:   https://vercel.com/sso-api?url=…&nonce=…
Set-Cookie: _vercel_sso_nonce=… ; HttpOnly ; SameSite=Lax
Server: Vercel · X-Vercel-Id: icn1::…
⟹ 🔴 **Vercel 에지가 앱 «앞» 에서 가로챈다** — Next.js 핸들러·미들웨어는 **실행되지 않는다**
   (앱 자신의 리다이렉트라면 `Location: /login?next=…` 이 와야 한다 — 아래 ⑥ Production 참조)
```

### 2-C. 승인된 접근 경로 조사 — **프로그램 경로가 없다**

```
🟢 Vercel CLI 인증됨           `vercel whoami` → kiraranim-jyp
🟢 프로젝트 확인됨              prj_A1E0oIpZ… / team_SPQPbJw… / ttaejyo · root `apps/admin`
🔴 CLI 가 보호 설정을 노출하지 않는다   `vercel project inspect` 산출에 Deployment Protection 항목 **없음**
🔴🔴 **토큰을 쓸 수 없다** — `%APPDATA%/com.vercel.cli/Data/config.json` 의 키는
     `// Note` · `// Docs` · `telemetry` 뿐이고 **token 칸이 없다**(값은 OS 자격증명 저장소)
     ⟹ Vercel REST API 로 보호 설정을 읽거나 bypass 를 만들 **수단이 없다**
🔴 **우회하지 않았다** — Deployment Protection 해제·약화 **0** · bypass secret 생성 **0** ·
   share link 생성 **0** · 비밀값을 이 보고서에 적지 않았다
```

### 2-D. 🔴🔴 더 중요한 사실 — **Preview 는 «접근» 이 열려도 그 경로를 돌릴 수 없다**

`vercel env ls`(**이름과 환경만** 읽었다 · 값 **0**) 실측:

| 환경변수 | 설정된 환경 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Production 만** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Production 만** |
| `SUPABASE_SERVICE_ROLE_KEY` | **Production 만** |
| `ADMIN_USERNAME` · `ADMIN_PASSWORD` · `ADMIN_SESSION_SECRET` | **Production 만** |
| (참고) `COUPANG_*` · `SMARTSTORE_*` · `OCI_PROXY_URL` · `FIXIE_URL` | Preview + Production |

```
⟹ 🔴 Preview 에는 **DB 도 로그인도 없다.** SSO 를 통과시켜도
   `/today`(로그인) 와 DB 기반 라우트는 **구조적으로 실행 불가** 다.
   SSO 를 열면 실패 지점이 **302(에지) → 설정 오류(앱)** 로 옮겨갈 뿐이다.
🟢 이것은 기억에 적힌 「격리된 검증 환경이 없다」를 **환경변수 이름으로 직접 확인** 한 것이다.
```

### 2-E. CPO 가 고를 수 있는 길 셋 (🔴 CTO 가 고르지 않았다)

```
⒜ 🟢 **가장 침습이 적다** — 사용자가 **자기 Vercel 로그인 브라우저** 로 Preview URL 을 열어
   `/` 와 `/today` 결과를 알려준다. 보호 설정 변경 0 · 새 비밀값 0.
   🔴 단 DB 라우트는 위 2-D 때문에 **그래도 검증되지 않는다**.
⒝ 🔴 **권고하지 않는다** — Preview 에 Supabase·ADMIN 환경변수를 넣는다.
   그러면 **공유 가능한 Preview URL 이 운영 DB 를 가리킨다**(쓰기 위험) ⟹ 보안 결정이다.
⒞ 🟡 **Production 을 검증 환경으로 받아들인다** — Merge → 배포 → Production Runtime 검증.
   그 축은 CTO 가 **실제로 수행할 수 있다**(아래 ⑥ 가 지금 그 방법으로 측정한 값이다).
```

---

## ③ PR #9 잔여 테스트 3건 최종 판정

```
파일   apps/admin/src/app/api/price-history/_lib/__tests__/sprint3-gate*
판정   🔴 **저장소에서 재현 불가** — 기대값이 **MAIN 미커밋 트리에서만** 성립한다
근거   격리 worktree 둘(origin/main `1e0ada70` · PR HEAD `0d6d4c9f`)에서 **산출기를 재실행** 했고
       둘 다 `V1.fp = 5`(테스트 기대 **3**) 였다. 사용자 트리 둘만 `3/2/33` 을 들고 있다
운영 영향  🟢 **없다** — 그 세 단언은 **측정 산출물의 숫자** 를 보고, 운영 코드 경로를 호출하지 않는다
        🔴 「영향 없음」을 「문제 없음」으로 읽지 않는다 — **측정 기준선이 저장소에 없다** 는 사실은 남는다
조치    🔴 삭제 **0** · skip **0** · 기대값 변경 **0** · 보호 artifact 교체 **0**
해소 조건  CPO 결정 하나 — ⒜ MAIN 미커밋 작업을 커밋한다(사용자 작업물 · CTO 가 하지 않는다)
        ⒝ 기대값을 저장소 기준으로 바꾼다(방향이 ⒜ 와 **반대** 다) ⒞ 그대로 둔다
```

🔴 v5 에서 고친 6건은 **그대로 유효** 하다(CRLF 2 · `strip` 1 · fixture 3). 전문은
[V5-PART1-NINE-FAILURE-ADJUDICATION.md](./V5-PART1-NINE-FAILURE-ADJUDICATION.md).

---

## ④ PR #9 Merge 여부 및 SHA — 🔴 **보류(Merge 하지 않았다)**

| v6 PART 1-D 게이트 | 결과 |
|---|---|
| CI 필수 체크 완료 | 🟢 |
| 제품 회귀 없음 | 🟢 (잔여 3건이 `origin/main` 에서 동일 재현) |
| 잔여 3건 원인·위험 문서화 | 🟢 (위 ③) |
| Preview **Build** 확인 | 🟢 |
| Preview **Runtime** 확인 | 🔴 **미검증** |
| 배포 대상 commit SHA 일치 | 🟢 `0d6d4c9f` |
| 단일 revert 롤백 경로 | 🟢 (아래 ⑪) |

지시서 문장 그대로다 — **「Preview Runtime 을 검증할 권한이 없으면 Merge 를 보류하고
구체적인 차단 사유를 보고한다. Build PASS 를 Runtime PASS 로 취급하지 않는다.」**
차단 사유는 둘이고 **둘 다 CTO 권한 밖** 이다: ⒜ SSO 보호를 통과할 승인된 프로그램 경로가 없다
(토큰 접근 불가) ⒝ Preview 환경에 **DB·로그인 자격증명이 아예 없다**(2-D).

---

## ⑤ Production 배포 결과 — 🔴 **없음**

Merge 를 실행하지 않았으므로 배포도 **0** 이다. 🔴 「Production Ready」로도 적지 않는다 —
배포 대상 커밋이 `main` 에 들어가지 않았다.

---

## ⑥ Production Runtime 검증 — 🟡 **현재 Production(= PR 반영 «전») 기준선**

| 경로 | 상태 | redirect | 응답 형태 | 판정 |
|---|---|---|---|---|
| `/` | **200** | — | `text/html` · 앱이 렌더됐다 | 🟢 정상 |
| `/today` | **307** | `Location: /login?next=%2Ftoday` | `text/plain` "Redirecting…" | 🟢 **앱 자신의** 인증 미들웨어 |
| `/api/price-history/check` | **401** | — | `application/json` `{"ok":false,"error":"로그인이 필요합니다."}` | 🟢 **인증 필요한 정상 응답**(앱이 만든 구조화 오류) |

```
🟢 401 을 「실제 오류」와 가른 근거는 **본문** 이다 — 플랫폼 오류가 아니라 앱 핸들러의 JSON 이다.
🔴 그래도 **401 을 route 존재 증거로 쓰지 않는다** — 이 저장소의 `/api/*` 미들웨어는
   **없는 라우트에도 401** 을 준다(기억 `production-307-is-not-route-evidence`).
🔴 이 셋은 **PR #9 반영 전** 값이다. 배포 후 같은 세 지점을 다시 재야 비교가 성립한다.
```

---

## ⑦ PR #10 base 및 종속성 정리

```
PR #10   base `rodm-01-readonly-measurement`(= PR #9 브랜치) · 🔴 **독립 Merge 하지 않았다**
commit   2f501f83  feat(S2-1) …                      (S2-1 구현)
         2b93a598  docs(v6) …                        (문서·계약 3건·조사 스크립트 · 운영 코드 0)
파일     S2-1 5개 + v6 3개 · PR #9 와 겹치는 파일 **1개**(`docs/project-management/SPRINT_STATUS.md` · 둘 다 append)
```

🔴 **PR #9 Merge 방식이 PR #10 의 중복 여부를 바꾼다**(지금 적어 둔다):

```
merge commit / rebase 로 #9 를 합치면 → #10 의 base 를 `main` 으로 바꾸는 것만으로 끝난다
                                       (`2f501f83` 는 #9 head 의 **자손** 이라 중복이 없다)
🔴 **squash** 로 합치면 → #9 의 커밋들이 `main` 에 **다른 해시** 로 들어가고
   #10 브랜치는 그 커밋들을 **다시 ahead 로** 들고 있게 된다 ⟹ 중복 적용 위험
   ⟹ 그때는 #10 을 `main` 위로 **rebase** 한 뒤 diff 가 S2-1 만인지 확인해야 한다
🟢 저장소 설정 — merge commit · rebase · squash **전부 허용** · `main` 에 branch protection **없음**
```

---

## ⑧ S2-1 D1 정책 및 회귀 테스트

```
계약   apps/admin/src/app/api/price-history/_lib/__tests__/s2-1-domestic-aggregation-eligibility.test.ts
       **31건** (v5 의 28 + v6 PART 4 행동 단언 3)
A  D1 9 케이스        ①~⑨            🟢
B  금지 6             B-1~B-6         🟢 (`matchReasons` 재해석 금지 · threshold 금지 ·
                                        `priceTier` 자격 사용 금지 · 셀러 문장 · 상태 전수 ·
                                        기존 「표시 자격」 owner 와 합치지 않음)
C  배선 8             C-1 · **C-1-b**(영속 축) · C-2 … C-7     🟢 **두 경로 모두**
D  영향 측정 5         D-0~D-4                                 🟢
E  v6 신규 3           E-1 유효 0건 → **가격대 문장 null** (행동) ·
                       E-2 유효 1건 → `가격대 확정 불가` · 범위 기호 **없음** (행동) ·
                       E-3 제외가 판정 라벨을 **지우지 않는다**                 🟢
변이   M1~M7 (v5) 그대로 유지 · v6 신규 3건을 **별도 변이로 비공허 확인** 했다:
       V1 「0건에도 가격대 문장을 만든다」(`domesticBandText` 의 NONE 분기 제거)  → **1 FAIL**
       V2 「1건을 BAND 로 적는다」(`domesticPriceBand` 의 kind 고정)             → **1 FAIL**
       V3 「자격을 완화한다」(`NAME_ONLY` 도 통과)                               → **7 FAIL**
       🟢 셋 다 복구 후 **바이트 동일**(백업 파일과 `diff` 일치) · 31/31 passed
```

### 검증 수치 (최종 트리 `2b93a598` · 비파괴 러너)

```
S2-1 계약        31 passed / 31
typecheck        **0 errors**
전수 회귀        **1 failed file · 3 failed tests** / 948 passed files · **11,785 passed** ·
                 177 files / 305 tests skipped  (러너 exit **1** — vitest 종료코드를 보존한다)
실패 파일        `sprint3-gate-gt-precision.test.ts` (32 tests | **3 failed**)
                 🔴 위 ③ 의 그 3건이고 `origin/main` 에서 **동일 재현** 된다
산출물           회귀가 다시 쓴 artifact 전부 **복원 완료 — 산출물 변경 0**
🟢 passed 가 11,782 → **11,785**(+3)로 늘었다 = v6 가 더한 행동 단언 셋이다
```

🔴 **v6 에서 운영 코드 변경 0** — S2-1 구현은 `2f501f83` 그대로다(새 모듈 0 · 정책 변경 0).
🟢 기존 데이터 소급 변경 **0** · 새 표본 수집 **0** · 운영 DB 쓰기 **0**.

---

## ⑨ `DomesticProductLink` 근거축 조사와 설계 권고

전문 [V6-PART3-PERSISTENT-BASIS-DESIGN.md](./V6-PART3-PERSISTENT-BASIS-DESIGN.md).
측정기 `scripts/v6-link-basis-survey.mjs` (읽기 전용 세션 · `SELECT` 전용 · `ROLLBACK` 전용).

### 핵심 결론 넷

```
① 🔴 영속 링크에 **근거축 칸이 없다**. `crossSellerAxes` 는 **요청 안에서 죽는다**
   (생성 match.ts:677 → 일시 축 소비 :2543 → 🔴 영속 upsert :2625 입력에 그 칸이 없다)
② 🔴 `match_truth` 한 칸으로는 D1 3행(**브랜드+품번+상품명**)을 가를 수 없다 —
   `TEXT_CONFIRMED` 는 ⒜ 코드 증거 없음 «그리고» ⒝ `crossSellerReserved` 로 식별자 경로가
   막힌 경우 **둘 다** 에서 생긴다(match-truth.ts:256 · :287)
③ 🔴 기존 레코드에서 **복원되지 않는다**(운영 전수 90 링크) — 자격이 갈리는 `TEXT_CONFIRMED`
   **12건 중 코드 칸 보유 2건** · 나머지 10건은 재료가 없다.
   🟡 8건은 `cross_seller_verdict = PRESUMED_SAME` 이지만 **055 주석이 판정 입력 사용을 금지** 한다
④ 🔴🔴 provenance 연결은 **오늘 효과 0** — `domestic_product_links.external_url` ↔
   `candidate_reviews.candidate_url` 조인 **0건**(V6-Q4). 원인은 데이터가 아니라 **생산자 집합** 이다
   (`recordSeenCandidates` 입력은 일시 생산자 **다섯** 뿐 · 등록부는 그 표에 행을 만들지 않는다)
```

### 권고 — **안 ①**(영속 링크에 자격 근거를 저장) · 🔴 **migration 이라 CPO 승인 전 구현하지 않았다**

```
🟢 값을 새로 만들지 않는다 — 일시 축이 이미 만든 basis 를 **같은 스코프** 에서 넘긴다
🟢 기존 행은 null → **현행 보수적 경로로 폴백**(소급 수정 0 · 일괄 재처리 0 · 030 선례 그대로)
🔴 안 ② 는 회복 ≤2건인데 **집계 계층에 판정 계산** 을 들인다(표준 5계층 경계 훼손)
🔴 안 ③ 은 효과 0 이고, 열려면 **「등록부 후보를 셀러 검토 표에 올린다」는 제품 결정** 이 먼저다
```

---

## ⑤-b 가격 집계 대상 및 제외 관측 수 — 🔴 **두 축의 분모를 섞지 않는다**

### 영속 링크 축 (운영 DB 실측 · 전수)
🔴🔴 **[v7 정정] 아래 표의 `S2-1 basis` 칸 세 줄이 틀렸다.**
운영 6 모양을 자격 owner 에 **직접 넣어 실행** 해 보니(v7 · 일회성 확인 · 코드 변경 0):

```
STRONG_IDENTIFIER / verified=true →  **SELLER_CONFIRMED**   (아래 표는 `CODE_CONFIRMED` 라 적었다)
EXACT_IDENTIFIER  / verified=true →  **SELLER_CONFIRMED**
null              / verified=true →  SELLER_CONFIRMED       (이 줄은 맞다)
```
원인 — `resolveDomesticAggregationBasis` 가 `verified === true` 를 **matchTruth 보다 먼저** 본다.
🟢 **자격 결과와 아래 숫자(213 → 유효 194 · 제외 19)는 바뀌지 않는다** — 두 값 다 통과한다.
🔴 그러나 `verified = true` 는 **엔진이 켠다**(`auto_confirm`) ⟹ 「셀러 확정」이라는 이름이
사실과 다르다. 전문과 권고는 `V7_FINAL_REPORT.md` ⑨ 와 설계 문서 2-A-b 에 있다.


🔴 **링크 수와 「KRW 관측을 가진 링크 수」는 다른 칸이다** — 섞지 않는다
(전수는 `V6-Q1` · 관측 조인은 `V6-Q3` 이고 **관측이 하나도 없는 링크가 있다**).

| `match_truth` | `verified` | 링크(전수) | KRW 관측 보유 링크 | KRW 관측 | S2-1 basis | 집계 |
|---|---|---:|---:|---:|---|---|
| `STRONG_IDENTIFIER` | true | 31 | 29 | 90 | `CODE_CONFIRMED` | 🟢 포함 |
| `EXACT_IDENTIFIER` | true | 23 | 23 | 75 | `CODE_CONFIRMED` | 🟢 포함 |
| `(null)` | true | 4 | 4 | 29 | `SELLER_CONFIRMED` | 🟢 포함 |
| `TEXT_CONFIRMED` | false | 12 | **10** | **19** | `NAME_ONLY` | 🔴 **새로 제외** |
| `(null)` | false | 2 | **0** | **0** | `NOT_SAME` | 🔴 새로 제외(관측 0) |
| `SIMILAR` | false | 18 | 18 | 67 | `NOT_SAME` | ⚪ **전부터 제외**(tier `REFERENCE`) |

```
S2-1 «전»  tier 자격 관측  **213**        S2-1 «후»  유효 **194** · 제외 **19**(전부 `NAME_ONLY`)
🔴 SIMILAR 의 67 은 **S2-1 이 뺀 것이 아니다** — tier 가 이미 빼고 있었다. 합치지 않는다
```

### 일시 후보 축 (기존 덤프 `fixtures/mmse01-baseline.json` 381행 · 새 수집 0)

```
분모 KR + KRW **41** → S2-1 후 유효 **1** · 제외 **40**(전부 `NAME_ONLY`)
🔴 그 덤프엔 근거축 칸이 없어 **40 은 제외 «상한»** 이다(품번 근거를 든 보류를 셀 수 없다)
🔴 이 41 과 위 213 은 **다른 모집단** 이다 — 한 숫자로 합치지 않는다
```

### 가격대 미형성 처리

```
🟢 **코드 변경 0** — `PriceGuideBasis`(`NONE`/`SINGLE`/`RANGE`)와 `PRICE_BAND_UNDETERMINED`
   (「가격대 확정 불가」)가 **이미 구현돼 있다**. S2-1 은 그 상태에 **더 자주 도달** 시킬 뿐이다
🟢 v6 에서 그 행동을 **직접 호출해 단언** 했다(E-1 · E-2)
🔴 부적격 관측을 가격대 유지를 위해 **되살리지 않았다** · 제외된 후보를 **지우지 않았다**
```

---

## ⑩ 보호 artifact 및 사용자 worktree 안전성

```
보호 artifact   작업 «전» 29/29 해시·바이트 일치 · 작업 «후» 아래 ⑫ 표에 기재
사용자 MAIN     작업 전 **204** dirty → 작업 후 204 (아래 ⑫)
사용자 wtr7     작업 전 **219** dirty → 작업 후 219 (아래 ⑫)
stash           `stash@{0}` 그대로 · 🟢 `git stash` **사용 0**(v6 원칙 5)
임시 worktree   v6 에서 **생성 0** · v5 의 둘(wtbase-v5 · wthead-v5)은 이미 제거됨
🔴 MAIN 은 **읽기 전용** 으로만 썼다 — `.vercel/project.json` 읽기 · `packages/database/.env`
   를 쓰는 **읽기 전용 DB 세션** 실행(cwd 만 그쪽 · 쓰기는 scratchpad)
```

---

## ⑪ DB · migration · 외부 호출 · stash 변경 여부

```
DB 쓰기        **0** — 읽기 전용 세션(`set session characteristics as transaction read only`) ·
               질의마다 `show transaction_read_only = on` 확인 · **COMMIT 을 보내지 않는다**(항상 ROLLBACK)
migration      **0**(작성 0 · 적용 0) · schema 변경 **0**
외부 호출       Vercel CLI(읽기: whoami · inspect · project inspect · env ls **이름만**) ·
               GitHub API(읽기: PR · commit status · repo 설정) ·
               HTTP GET: Preview 3 · Production 3 — 🔴 **쓰기·결제·AI·검색 provider 호출 0**
비밀값          **노출 0** — 토큰·연결문자열·환경변수 **값** 을 로그·보고서·커밋에 적지 않았다
               (측정기에 연결문자열 스크러버 내장)
stash          변경 **0**
롤백 경로       PR #9 를 합치면 그 **merge commit 하나를 revert** 한다 ·
               PR #10 은 `git revert 2f501f83`(운영 3파일 · 모두 가감형 변경)
```

---

## ⑫ 세 공정률 및 다음 단계

| 지표 | v5 | v6 | 갱신하지 않은 이유 |
|---|---:|---:|---|
| 전략 단계 | 45.2% | **45.2%** | 🔴 D1 **영속 근거축**이 아직 구분되지 않는다(위 ⑨ ②③) — 조사·설계는 끝났고 **구현은 CPO 승인 대기** |
| Production 반영 | 53.2% | **53.2%** | 🔴 Merge **0** · 배포 **0** |
| 운영 검증 | 22.7% | **22.7%** | 🔴 Production 시나리오 실증 **0**(⑥ 은 **반영 전 기준선** 이다) |

### 🟡 CPO 결정 대기 3건

```
1. **Preview Runtime 게이트** — ⒜ 사용자 브라우저 확인 ⒝ Preview 에 운영 DB 자격증명 투입
   (🔴 권고하지 않는다) ⒞ Production 을 검증 환경으로 받아들여 Merge 진행 — 셋 중 하나
2. **MAIN 미커밋 작업** — `sprint3-gate` 3건의 기대 기준선이 그 트리에만 있다(위 ③)
3. **안 ① migration 승인** — `domestic_product_links` 에 자격 근거 칸 둘(위 ⑨)
```

### 다음 단계 (CPO 가 1 을 열면 CTO 가 그 자리에서 수행한다)

```
① PR #9 Merge(🔴 **merge commit 또는 rebase** · squash 는 ⑦ 의 중복 위험)
② Production 배포 → deployment ID 와 대상 커밋 기록
③ Production Runtime 재측정(⑥ 과 **같은 세 지점** 을 전후 비교)
④ PR #10 base 를 `main` 으로 전환 → diff 가 S2-1 만인지 확인 → CI → Merge → 배포 → 재측정
```
