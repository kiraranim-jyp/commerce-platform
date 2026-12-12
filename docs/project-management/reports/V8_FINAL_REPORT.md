# V8 최종 보고 — Preview 외부 API 격리 + PostgreSQL 17.6 Migration 검증 + 근거축 출처

> 🔴 **미완료를 완료로 적지 않는다**(CPO 지시). 각 항에 **완료 / 부분 / 미완료 · 차단 사유** 를 붙였다.
> 🔴 **등급 구분**(헌장 §6) — Build PASS ≠ Runtime PASS, 격리 DB PASS ≠ Production PASS.

---

## 0. 한 줄 상태

```
🟢 PART 1  Preview 외부 API 차단  — **완료**(정책 1파일 · owner 7곳 · 계약 22 · 변이 1종 FAIL)
🟡 PART 2  격리 Preview DB        — **문서화 완료 / 구축 미완료**(🔴 사용자 작업 선행 · CTO 차단)
🟢 PART 3  043 파라미터화          — **완료**(운영 기본값 보존 · 격리 계정으로 실제 적용 성공)
🟢 PART 4  084 PG **17.6** 검증    — **완료 21/21**(🔴 격리 인스턴스 · Production 적용 0)
🟢 PART 5  자격 해석기 정정        — **완료**(근거 우선 · 네 출처 · 🟢 자격 결과 불변 31/31)
🟢 PART 6  영속 근거축 배선        — **완료**(저장·읽기·폴백 · transient 와 **같은 산출**)
🟢 PART 7  테스트 + 변이           — **완료**(신규 계약 **38**(실행 40) · 변이 **8종 전부 FAIL → 복구**)
🟡 PART 8  PR                     — #9 **보류 유지** · #10 **의존 유지**(커밋 3 push) ·
           084 **독립 PR #11**(main 기준 · 1 passing / 1 pending · MERGEABLE)
```

---

## 1. PART 1 — Preview 에서 실제 외부 API 를 부르지 않는다

### 1-A 조사 — 자격증명 소비처(🔴 값은 읽지도 출력하지도 않았다)

```
COUPANG_*       apps/admin/src/app/api/coupang/_lib/env.ts · packages/listing/executors/coupang.executor.ts
SMARTSTORE_*    naver/_lib/env.ts · naver/auth-test · settings/naver · smartstore/register ·
                run-price-check · packages/listing/executors/smartstore.executor.ts
NAVER_API_*     admin/naver-search-trend-auth · market-signals-cache
APIFY_API_TOKEN web-search-pool.ts (실제 호출 owner **1곳**)
GEMINI_API_KEY  vision-evidence.ts · crawler/discovery-core/google-discovery.ts ·
                image/providers/classifier/gemini.provider.ts
```

🟢🟢 **실제 외부 호출의 «목» 이 좁다 — 이것이 이 설계의 핵심 발견이다**:

```
채널 셋은 파일마다 **dispatcher 함수 하나** 를 지난다(모든 fetch 가 그 값을 쓴다)
  coupangProxyDispatcher   · naverProxyDispatcher   · lotteOnProxyDispatcher
⟹ 🟢 그 셋 + Apify 1 + Gemini 3 = **owner 7곳** 에서 끝난다
🔴 그래서 호출부마다 guard 를 복제하지 않았다(CPO 금지) — **정책은 1파일** 이다

🟢 **`packages/listing` 실행기는 별도 경로가 아니다**(확인했다) — 그 파일들의 `fetch` 는
전부 **상대 경로 `/api/coupang/register` 류**(우리 라우트)이고, 그 라우트가 위 client 를
부른다 ⟹ 🟢 guard 를 거친다. 🔴 계약 B-6 이 그 전제를 잠근다(외부 호스트를 직접 부르면 FAIL).
```

### 1-B 차단 설계 — `packages/shared/src/external-call-policy.ts`

```
🟢 **기본 거부** — `VERCEL_ENV ∈ {preview, development}` ⟹ 세 종류 전부 거부
🟢 종류별 허용만 가능 — ALLOW_EXTERNAL_COMMERCE_API / _APIFY / _GEMINI (`=1`)
   🔴 한 칸으로 셋을 열 수 없다(등록과 AI 호출은 위험의 성격이 다르다)
🔴 **던진다**(`ExternalCallBlockedError`) — `undefined` 를 돌려주면 이 저장소에서는
   「프록시 없음 = 직접 연결」이라 차단이 **우회** 가 된다
🔴 **자격증명을 읽지 않는다** — 정책 파일에 키 이름이 **0개**(계약 A-8 이 잠근다)
🟢 왜 `packages/shared` 인가 — owner 가 `apps/admin` «그리고» `packages/crawler`·
   `packages/image` 양쪽에 있고 둘 다 shared 를 본다. 복제하면 둘이 갈라진다
```

🔴 **범위를 정직하게 적는다 — 두 가지를 일부러 하지 않았다**:

```
⒜ **로컬·CI 는 막지 않는다**(`VERCEL_ENV` 가 없으면 정책 비활성)
   🔴 막으면 사용자의 로컬 작업과 기존 라이브 측정 하니스가 **함께 죽는다**
   🟢 `PREVIEW_BLOCK_EXTERNAL_CALLS=1` 로 어디서든 켤 수 있다(테스트가 그것을 쓴다)
   🔴 CPO 가 「모든 환경 기본 거부」를 원하면 **한 줄 변경** 이다 — 판정 사안으로 올린다
⒝ **일반 상품 페이지 크롤링은 대상이 아니다** — CPO 목록(커머스 API·Apify·Gemini)에 없고,
   막으면 MI 측정 경로가 통째로 죽는다. 계약 B-5 가 그 경계를 **명시적으로** 잠근다
```

### 1-C 증명 — 외부 호출 **시도 0건**(🔴 실제 네트워크 0)

```
계약 **22** (`v8-external-call-policy.test.ts`)
  A 정책 10 — preview/development 거부 · production 허용 · 종류별 플래그 · `=1` 만 허용 ·
              키를 읽지 않음 · 던짐
  B 배선  6 — dispatcher 셋이 **`return` 앞** 에서 차단 · Apify 는 **POST 앞** ·
              Gemini owner 셋 · 🔴 **정책 복제 금지**(owner 에 `ALLOW_EXTERNAL_` 0) ·
              🟢 크롤러 경로에는 **없다**
  C 행동  6 — 등록(POST seller-products) · **수정(PUT)** · LotteON · SmartStore 토큰 발급 →
              전부 차단(🔴 **가짜 자격증명** 으로 불렀고 **fetch 에 닿지 않았다**) ·
              🟢 내부 순수 함수·DB 경로 **정상** · 🟢 production 은 정책이 허용
변이 M7 — 쿠팡 dispatcher 의 차단 1줄 제거 ⟹ **2 FAIL** → 복구

🔴🔴 **그 증명에서 나온 사실 하나를 그대로 적는다 — 채널마다 «보이는 모양» 이 다르다**:
```
Coupang                차단이 **호출부까지 예외로 올라온다**(ExternalCallBlockedError)
LotteON · SmartStore   owner 의 try/catch 가 그것을 **삼켜**
                       `{ok:false, step:"NETWORK_ERROR", message:<차단 사유>}` 로 바꾼다
                       🟢 SmartStore 는 `causeChain` 에 **ExternalCallBlockedError** 를 적는다
🟢 **호출은 세 채널 모두 나가지 않는다** — 차단은 성립한다
🔴 그러나 LotteON·SmartStore 화면·로그에는 「네트워크 오류」로 보인다 ⟹ 계약이 **그 사실을
   단언** 한다(차단 사유가 `message`·`causeChain` 에 실려 있는지까지 확인한다)
🔴 그 포장을 **고치지 않았다** — 기존 오류 계약을 바꾸는 일이고 이번 범위가 아니다
```
```

---

## 2. PART 2 — 격리 Preview DB (🟡 **구축 미완료 · 차단 사유 명시**)

🔴 **CTO 가 할 수 없다** — Supabase 프로젝트 생성·env 등록·Preview 로그인 발급은 사용자 작업이다.
🔴 **운영 자격증명으로 대체하지 않았다**(CPO 결정) ⟹ **Preview Runtime 은 여전히 미검증** 이다.

🟢 **사용자 작업 다섯 단계 + CTO 후속 다섯 단계** 를 문서로 냈다 —
`docs/project-management/reports/V8-PART2-ISOLATED-PREVIEW-DB.md`.
🟢 그리고 그 문서의 **schema 세우는 순서가 추측이 아니다** — PART 4 에서 진짜 PG 17.6 로
**83/83 적용** 을 실측해 확정했다(v7 의 「13개 연쇄 실패」는 PGlite + 미파라미터화 043 때문이었다).

🔴 **Build PASS 를 Runtime PASS 로 쓰지 않는다** — PR #9 는 그래서 **보류 유지** 다.

---

## 3. PART 3 — 043 파라미터화 (🟢 완료)

```
🟢 `ttaejyo.owner_email` 설정을 읽는다 — 🔴 **없으면 운영 기본값**(동작 불변)
   v_owner_email := coalesce(nullif(trim(current_setting('ttaejyo.owner_email', true)), ''),
                             'detourdada@gmail.com')
🔴 운영 이메일을 **교체하지 않았다** · 🔴 SQL 에 비밀값 **0**(이메일은 식별자다)
🟢 재실행 안전성 유지 — 테이블 `if not exists` · workspace 재사용 · backfill 은 null 만
🟢 **의도된 중단에 고유 SQLSTATE** — `TJ001`(계정 없음) · `TJ002`(고아 스냅샷 잔존)
   ⟹ 🔵 v7 probe 가 043 의 선행조건 안내를 `[SQL]` 로 **오분류** 한 그 결함이 닫혔다
      (PART 4 분류기가 `DELIBERATE_ABORT` 로 가른다)
🟢 **실증** — 격리 계정(`v8-isolated-owner@example.test`)으로 043 이 **성공** 했다
   (P3-1 설정 읽음 · P3-2 적용 성공 · P3-3 오분류 0 · P3-4 필수 표 전부)
```

---

## 4. PART 4 — 084 를 **진짜 PostgreSQL 17.6** 에서 검증 (🟢 **21/21**)

🔴 **격리 인스턴스에서만 돌렸다. Production DB 접근·적용 0.**
🟢 스크립트에 **루프백 가드** 가 있다 — `V8_PG_URL` 이 `127.0.0.1`/`localhost` 가 아니면 **스스로 중단**.

```
격리 인스턴스  PostgreSQL **17.6** (server_version_num **170006**) · 검증 DB encoding **UTF8**
             embedded-postgres 17.6.0-beta.15 바이너리 · Docker 0 · 네트워크 0
🔴 한국어 Windows 함정 — `initdb --encoding=UTF8` 이 **부트스트랩에서 죽는다**
   (`invalid byte sequence for encoding "UTF8": 0xb1` — OS 로케일 이름이 CP949)
   🟢 해법: 클러스터는 SQL_ASCII, **검증 DB 는 template0 에서 UTF8** 로 만든다
   🔴 데이터 디렉터리 경로를 ASCII 로 바꿔도 해결되지 않았다(원인이 경로가 아니다)
```

### bootstrap — 🟢 **83/83 · 실패 0 · public 표 33개**

🔴 v7(PGlite · PG 19.0)은 70/83 이었고 13개가 043 에서 연쇄 실패했다.
🟢 원인이 둘 다 닫혔다 — ⒜ 043 파라미터화 ⒝ `auth.users` 격리 계정 선행 생성.

### 15항 결과

| # | 항목 | 결과 |
|---|---|---|
| 1 | PostgreSQL 17.6 격리 DB 적용 | 🟢 성공 · 컬럼 둘 **nullable text** |
| 2 | 재적용 멱등성 | 🟢 두 번째 적용도 성공 |
| 3 | 허용된 enum 값 | 🟢 basis 5 · source 4 전부 |
| 4 | 허용되지 않은 값 거부 | 🟢 11종 전부 `23514` |
| 5 | 기존 90행 보존 | 🟢 90행 · basis null 90 |
| 6 | rollback | 🟢 컬럼 0 |
| 7 | rollback 후 90행 보존 | 🟢 90행 |
| 8 | 재적용 | 🟢 성공 |
| 9 | 기존 null 폴백 | 🟢 **null 90/90**(backfill 0) |
| 10 | 신규 링크 저장 | 🟢 1행 |
| 11 | 저장 후 재조회 | 🟢 `CODE_CONFIRMED` / `JUDGEMENT_EVIDENCE` |
| 12 | 가격 집계 자격 일치 | 🟢 자격 1행(신규만) · 어휘 3종 |
| 13 | seller confirmation 출처 구분 | 🟢 **같은 basis · 다른 source 1:1** |
| 14 | migration 순서·번호 | 🟢 다음 빈 번호 **084** · 충돌 0 |
| 15 | 코드 ↔ schema 어휘 일치 | 🟢 5/5 |

🟢 **입력은 운영 실측 분포 그대로다**(v6 전수 90행 — STRONG/true 31 · EXACT/true 23 ·
SIMILAR/false 18 · TEXT/false 12 · null/true 4 · null/false 2).
🔴 **칸 이름을 추측하지 않았다** — 1차 실행이 `product_url`·`workspace` 누락으로 죽어
`information_schema`·`pg_constraint` 로 읽어 맞췄다(`external_url`·`match_type` ·
`match_confidence` · `workspace` jsonb · `match_type ∈ {EXACT, HIGH_CONFIDENCE,
REVIEW_REQUIRED, NOT_MATCHED}`). 🟢 **그 실패가 보고되기 «전» 에 났다.**

🔴 **그래도 Production PASS 가 아니다** — 같은 **버전** 에서 증명했을 뿐이고,
운영 DB 의 실제 데이터·동시성·RLS 정책·확장 집합은 이 인스턴스와 같지 않다.

---

## 5. PART 5 — 자격 해석기 정정 (🟢 완료 · 🟢 자격 결과 불변)

🔴🔴 **고친 결함** — 운영의 `verified = true` 는 **엔진**(`auto_confirm`)이 세운다(실측 54/54)인데
해석기가 그것을 **먼저** 보아 식별자 근거 행을 「판매자 확정」으로 적고 있었다 ⟹
**신뢰 수준이 조용히 올라간 기록** 이었다.

```
판단 순서(바뀐 것)
① 사람의 「다른 상품」       SELLER_DIFFERENT  / SELLER_REVIEW
② 🔵 **품번 근거**           CODE_CONFIRMED    / JUDGEMENT_EVIDENCE   ← 올라왔다
③ 사람의 「동일상품」         SELLER_CONFIRMED  / SELLER_REVIEW
④ 엔진 자동확정(`verified`)  SELLER_CONFIRMED  / **JUDGEMENT_AUTO_CONFIRM**
⑤ 상품명만                   NAME_ONLY         / JUDGEMENT_EVIDENCE
⑥ 근거 없음                  NOT_SAME          / JUDGEMENT_EVIDENCE | **UNRESOLVED**
🟢 자격 집합 **불변** — CODE_CONFIRMED·SELLER_CONFIRMED 둘뿐(기존 31/31 그대로 통과)
🔴 출처는 **기록** 이고 게이트가 아니다 — 계약 ⑩ 이 그것을 잠근다
🟢 `UNRESOLVED` 는 「볼 것이 아예 없었다」다 — 「근거를 보고 아니라고 했다」와 **다른 말**
🟢 typecheck 가 내 중복 비교를 잡았다(`verified !== true` 가 이미 참이 아닌 자리)
```

---

## 6. PART 6 — 영속 근거축 배선 (🟢 완료)

```
① 저장 계층(`domestic-product-link.ts`) — 입력 두 칸 · **호출부가 준 값만** 기록 ·
   🔴 저장 계층은 **판단하지 않는다**(해석기를 부르지 않는다 · 계약 ⑫)
② 🔵 **084 미적용 환경 폴백** — 「컬럼이 없을 때에만」 그 칸을 빼고 재시도(055/056 선례)
   🟢 그래서 **084 적용 전에 이 코드를 배포해도 안전** 하다(독립 PR 순서의 근거)
   🔴 아무 오류에서나 칸을 버리지 않는다(변이 M6 가 1 FAIL 로 잠근다)
③ 판정 경로 — 자격 근거를 **한 번** 계산해 **transient 와 영속이 같은 값** 을 쓴다
   🔴🔴 전에는 transient 만 계산했고, 읽는 쪽은 `axes` 없이 **다시** 계산했다 ⟹
        「브랜드+품번+상품명」 보류 후보가 두 경로에서 **다른 자격** 을 받을 수 있었다
④ 읽기(`market-intelligence.ts`) — **저장값 우선 · null 이면 전과 똑같이 재계산**
   🔴 기존 90행은 `null` 이고 **backfill 하지 않는다** ⟹ 🟢 **기존 결과가 바뀌지 않는다**
   🔴 `null` 을 「자격 없음」으로 읽지 않는다(그러면 90행이 전부 제외된다 · 계약 ⑮)
```

🔴🔴 **오해를 막기 위해 한 줄 더 적는다 — 「backfill 0」의 범위**:
```
🟢 **migration 이 기존 행을 덮지 않는다** — 그것이 CPO 가 금지한 backfill 이고 0 이다
   (변이 M8 이 그 금지를 FAIL 로 잠근다 · 계약 ⑯).
🔴 그러나 **운영 경로가 다시 돌면 그 행에 근거가 적힌다** — 「가격 다시 확인」이
   그 스냅샷·판매처를 재판정하면 upsert 가 **그 시점의 판정 산출** 을 쓴다.
   🟢 그것은 과거를 소급 추정하는 것이 **아니다**(새 판정이다) · 🔴 「기존 90행이 영원히
   null 로 남는다」로도 적지 않는다.
```

🟢 **기존 가드가 내 변경을 잡았고 가드가 맞았다** — `s2-1` C-3 이 「transient 객체 안에서
해석기를 부른다」를 단언하고 있었다. 🔴 가드를 풀지 않고 **의도된 변경** 으로 앵커를
갱신·**강화** 했다(「두 경로가 같은 산출을 쓴다」 + 「계산은 한 번」을 추가).

---

## 7. PART 7 — 테스트 (🟢 신규 계약 **38**(실행 40) · 변이 8종)

```
신규  v8-external-call-policy.test.ts   `it()` **22** (정책 10 · 배선 6 · 행동 6)
      🔴 배선 B-1 은 **for 문** 이라 런타임 테스트는 셋이다 ⟹ 실행 수 **24**
      v8-persistent-provenance.test.ts  **16**  (근거·출처 8 · 자격 불변 3 · 영속 배선 5)
      합계 `it()` **38** · **실행 40**
갱신  s2-1-domestic-aggregation-eligibility.test.ts  C-3 **강화**(31 유지)
```

| 변이 | 무엇을 깨뜨렸나 | 결과 |
|---|---|---|
| M1 | 자격 완화 — `NAME_ONLY` 에 자격을 준다 | 🟢 **8 FAIL** |
| M2 | **판매자 출처 위조** — 엔진 자동확정을 `SELLER_REVIEW` 로 적는다 | 🟢 2 FAIL |
| M3 | 근거 우선 되돌리기 — `verified` 를 다시 먼저 본다 | 🟢 1 FAIL |
| M4 | 영속 배선 끊기 — upsert 에서 두 칸 제거 | 🟢 1 FAIL |
| M5 | 읽기 폴백 제거 — 저장값 무시 | 🟢 1 FAIL |
| M6 | 폴백 무차별화 — 아무 오류에서나 칸을 버린다 | 🟢 1 FAIL |
| M7 | **외부 호출 우회** — dispatcher 차단 제거 | 🟢 2 FAIL |
| M8 | **backfill 추가** — migration 이 기존 행을 덮는다 | 🟢 1 FAIL |

🟢 전부 **원상복구 후 PASS**. 🔴 M3 은 1차 변이가 ② 뒤에 끼워져 **효과가 없었고**
그 사실을 적는다 — 제대로(② **앞**) 끼우자 1 FAIL 이 났다(「변이가 적용됐는지 확인한다」).

---

## 7-B. Typecheck · Build · 회귀 (측정 기준선과 **비교** 한다)

```
apps/admin   typecheck  **error TS 0**
packages/shared · packages/image                **0**
packages/crawler                                **5 = 기준선**
  🔴 1차에 **6** 이 나왔고 **내가 더한 1건** 이었다 — 저장 계층이 app 의 해석기 파일을
     직접 import 했고 crawler 의 `rootDir` 이 그것을 거부했다(TS6059).
  🟢 **어휘를 복제하지 않고** `packages/shared/src/domestic-aggregation-basis.ts`
     (타입 전용 · 로직 0)로 올리고 해석기가 re-export 한다 ⟹ 6 → **5**(기준선 복귀).
  🔴 남은 5는 전부 **기존** 구조 문제다(app 파일 cross-rootDir 3 · `@/lib` alias 1 ·
     `search-cost-ledger.test.ts` 인자 타입 1) — 이번 변경과 무관하다.
build       `npm run build`(apps/admin) **exit 0** · 라우트 생성 정상 · Proxy(Middleware) 정상
전수 회귀   `node scripts/regression-safe.mjs`(🔴 맨 vitest 금지 — 보호 산출물을 다시 쓴다)
            **Test Files 1 failed | 950 passed | 177 skipped (1128)**
            **Tests      3 failed | 11825 passed | 305 skipped (12133)**
            🟢 **복원 완료 · 산출물 변경 0**(이번 실행이 36건을 다시 썼고 전부 HEAD 로 되돌렸다)
            🟢 보호 산출물 **29/29 해시 일치**(`docs/WU-152-RESTORE-HASHES.txt` 대조 · 불일치 0)
```

🔴🔴 **3 failed 는 내 변경과 무관하다 — 근거를 적는다**

```
전부 `sprint3-gate-gt-precision.test.ts` 한 파일이다(B-2 · B-3 · E-1).
🟢 그 파일의 import 는 **`vitest` · `node:fs` · `node:path` 뿐** 이다 ⟹ 운영 코드를
   한 줄도 부르지 않는다. 저장된 측정 산출물(`MI-REEVAL-STEP5-SHADOW.json` 등)과
   기대값의 차이이고, 단독 실행에서도 똑같이 3 failed 다(순서 의존도 아니다).
🔴 그러므로 「내가 깨뜨렸다」로도 「통과한다」로도 적지 않는다 — **기존 상태** 다.
🟢 내 파일 둘은 **40/40 통과**(v8-external-call-policy 24 · v8-persistent-provenance 16).
```

🔴 **1차 회귀 로그를 내가 잘랐다** — 백그라운드 명령을 `| tail -25` 로 받아서 vitest
요약이 사라졌다. 🟢 파일로 다시 받아 숫자를 확정했다(아래). 「통과했다」를 숫자 없이 적지 않는다.

---

## 7-C. 🔴 내가 틀린 것 — 커밋 메시지의 숫자 하나

```
① PART 1 커밋 메시지에 「계약 25」라고 적었다. 🔴 **실제는 22** 다(파일의 `it()` 전수).
   🟢 수정은 하지 않았다 — 푸시된 커밋을 force-push 로 고치는 쪽이 더 나쁘다.
   🔴 그래서 **이 보고서와 PR 본문의 숫자가 정본** 이다. 커밋 메시지를 인용하지 않는다.

② 🔴🔴 **C-1d 단언이 틀렸고 전수 회귀가 잡았다** — SmartStore 토큰 발급도 LotteON 처럼
   예외를 **삼켜** `{ok:false}` 를 돌려주는데 나는 `rejects` 로 단언했다.
   🔴 단독 실행으로 확인하지 않고 전수에 넣은 것이 원인이다(러너가 다른 실행 중이라
      거부했고, 그 상태를 「나중에 확인」으로 넘겼다).
   🟢 고친 뒤 **더 강한 단언** 이 됐다 — `step`·`message` **그리고 `causeChain` 에
      ExternalCallBlockedError 가 적혀 있는지** 까지 본다(차단이 그 자리에서 났다는 증거).
```

---

## 8. 금지 전수 대조 (🔴 하나도 어기지 않았다)

```
Production DB migration            0   Production schema 변경                0
Production secret 의 Preview 복사   0   운영 데이터 backfill                   0
실제 커머스 상품 등록/주문          0   Preview 실제 채널 API 호출             0(🟢 코드로 차단)
사용자 MAIN 변경                   0   사용자 wtr7 변경                      0
사용자 stash 변경                  0   보호 artifact 변경                    0(해시 대조)
테스트 삭제·skip·기대값 변경        0   중복 모듈 신설                        0(정책 1파일)
판정·verdict·threshold·8축 변경     0   기존 링크 null backfill                0
```

---

## 9. 다음 한 수 (🔴 CPO 결정 사안 셋)

```
① 🔴 **격리 Preview DB 구축** — 사용자 작업 다섯 단계(PART 2 문서) ⟹ 그 뒤 PR #9 Runtime 검증
② 🟡 **로컬·CI 도 기본 거부로 할 것인가** — 지금은 Vercel preview/development 만 막는다
   (한 줄 변경이고, 켜면 라이브 측정 하니스가 멈춘다)
③ 🟡 **084 를 Production 에 적용할 것인가** — 코드는 **미적용 상태에서도 안전** 하다(폴백)
   ⟹ 적용은 독립 PR 머지 «뒤» 의 별도 결정이다
```
