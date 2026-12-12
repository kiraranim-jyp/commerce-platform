# TTAEJYO 스프린트 진행 상황 (누적 원장)

> 🔴 **기존 기록을 지우지 않는다.** 새 스프린트 결과를 **위에 누적** 한다.
> 🔵 최상위 기준은 `TTAEJYO_핵심_제품전략_전체플로우_2026-12-12.md` · 지시는
>    `docs/project-management/cpo/CTO_WORK_ORDER.md` · 상태판은 `docs/SPRINT-BOARD.md`.

## 공정률 — 🔵 **세 지표를 합치지 않는다**

| 시점 | 전략 단계 | Production 반영 | 운영 검증 |
|---|---:|---:|---:|
| S0 종료 (2026-12-12) | 45.2% | 53.2% | 22.7% |
| S1 종료 (2026-12-12) | **45.2%** | **53.2%** | **22.7%** |
| S1 후속 종료 (2026-12-12) | **45.2%** | **53.2%** | **22.7%** |
| D-UNCOMMITTED-01 조사 (2026-12-12) | **45.2%**(불변) | **53.2%**(불변) | **22.7%**(불변) |
| v3 정본·통합안 (2026-12-12) | **45.2%**(불변) | **53.2%**(불변) | **22.7%**(불변) |
| **v4 통합 (2026-12-12)** | **45.2%** | **53.2%** → 🔵 PR 대기 | **22.7%** |
| **v5 (2026-12-12)** | **45.2%** | **53.2%** → 🔵 PR #9 + S2-1 PR 대기 | **22.7%** |
| **v6 (2026-12-12)** | **45.2%** | **53.2%** → 🔴 Merge 0 · 배포 0 | **22.7%** |
| **v7 (2026-12-12)** | **45.2%** | **53.2%** → 🔴 Merge 0 · 배포 0 | **22.7%** |
| **v8 (2026-12-12)** | **45.2%** | **53.2%** → 🔴 Merge 0 · 배포 0 | **22.7%** |
| **v9 (2026-12-12)** | **45.2%** | **53.2%** → 🟡 PR #11 **merged**(SQL 파일만 · 적용 0) | **22.7%** |

🔴 45.2% 는 **제품 완성도가 아니다** — 코드·테스트·main 반영·운영 검증의 **동일 가중
게이트 충족률** 이다. `origin/main` 과 로컬 차이가 크므로 **Production 공정률로 읽지 않는다**.

---

## v9 — 외부 API 차단 확정 · D1 영속 자격 격리 검증 · 084 독립 통합 (2026-12-12) — 🟡 **Preview 선행 대기**

**상태** 🟢 PART 0·1·5·6·7·8 완료 · 🔴 PART 2·3·4 **미완료**(사용자 외부 계정 작업 선행)
**CPO 판정**(2026-12-12 수령) 🟢 **사용자 독립 작업 범위 승인**(조건부) ·
PR #11 **통합 승인**(🔴 084 운영 실행 승인 아님) · PR #9 보류 · PR #10 의존 유지 ·
084 운영 적용 **보류** · 🔵 다음 최우선 = **격리 Preview 환경 구축(사용자 작업)**
🔴 CPO 못 박음 — 「11829 passed 만으로 전체 회귀 통과로 표현하지 않는다」 ·
「58/90 은 **null 폴백 자격의 측정 결과**」 · 「코드 통합 ↔ Preview 적용 ↔ 운영 적용은 **다른 사건**」
**전문** `docs/project-management/reports/V9_FINAL_REPORT.md`

```
🟢 PART 1  외부 호출 **기본 거부를 로컬·CI 까지** 확장(CPO 결정 ②)
           · Production 만 기본 허용 · 측정은 종류별 opt-in(실행 단위)
           · 🔴 커머스 쓰기는 **공유 환경(CI·Vercel)에서 플래그로도 안 열린다**
           · 🟢 전역 허용 금지를 **저장소 스캔 계약**(D-1)으로 잠갔다
           · 🔴 전환 영향이 내 표적 실행보다 넓었다 — 전수 회귀가 12 failed / 3파일을
             잡았고 측정 경계를 **셋** 선언해 복구(정책 완화 0 · 기대값 변경 0)
🟢 PART 5  D1 영속 자격 — **격리 PostgreSQL 17.6 에서 17/17**
           네 출처 개별 확인 · 저장→재조회 일치 · NAME_ONLY 자격 제외 ·
           `verified` 단독이 SELLER_REVIEW 로 저장되지 않음 ·
           null 폴백 자격 **58/90**(V8 과 동일) · 판정 칸 변경 0
           🔴 복제식 0 — 운영 resolver 를 `tsx` 로 직접 불렀다
🟢 PART 6/7 PR **#11 merged**(1파일 · nullable · default 0 · DML 0 · 자동 적용 경로 **0**)
           🔴 #9 Merge 보류 유지 · #10 base 변경 0
🔴 PART 2/3/4 Preview DB·Auth·Runtime E2E — **증거 0 이 정상** 이다
           (Production 자격증명 대체 금지 · Deployment Protection 해제 금지)
🔴 운영 DB 연결 0 · 운영 migration 0 · 외부 실호출 0 · 실등록 0
```

---

## v8 — Preview 외부 API 격리 · PG 17.6 Migration 검증 · 근거축 출처 (2026-12-12) — 🟢 **구현 완료 / PR 단계**

**상태** 🟢 PART 1·3·4·5·6·7 완료 · 🟡 PART 2 사용자 작업 선행 · PR #9 **보류 유지**
**전문** `docs/project-management/reports/V8_FINAL_REPORT.md`

```
🟢 PART 1  Preview 에서 실제 커머스/Apify/Gemini 호출 **기본 거부**
           정책 **1파일**(`packages/shared/src/external-call-policy.ts`) · owner **7곳** ·
           🔴 던진다(undefined 는 「직접 연결」이라 우회가 된다) · 🔴 키를 읽지 않는다
           계약 19 · 변이 M7(차단 제거) **2 FAIL**
🟡 PART 2  격리 Preview DB — 사용자 5단계 + CTO 5단계 **문서화**
           🔴 구축 미완료 ⟹ **Preview Runtime 미검증** · 운영 자격증명 대체 **0**
🟢 PART 3  043 파라미터화 — `ttaejyo.owner_email`(없으면 **운영 기본값**) ·
           의도된 중단에 **고유 SQLSTATE**(TJ001·TJ002) ⟹ v7 분류기 오분류 결함 닫힘
🟢 PART 4  084 를 **진짜 PostgreSQL 17.6** 격리 인스턴스에서 **21/21**
           🟢 bootstrap **83/83 · 실패 0**(v7 PGlite 는 70/83) · Production 적용 **0**
🟢 PART 5  자격 해석기 — **근거 우선** · `verified` 단독은 **JUDGEMENT_AUTO_CONFIRM**
           (사람 아님) · 네 출처 · 🟢 **자격 결과 불변**(기존 31/31 통과)
🟢 PART 6  영속 근거축 배선 — 저장·읽기·**미적용 환경 폴백** ·
           🔵 transient 와 영속이 **같은 산출**(한 번 계산) · 기존 null **backfill 0**
🟢 PART 7  신규 계약 **35** · 변이 **8종 전부 FAIL → 복구**
🔴 금지 전수 준수 — 운영 migration 0 · schema 0 · secret 복사 0 · backfill 0 ·
   실등록 0 · Preview 외부 호출 0 · MAIN/wtr7/stash 0 · 보호 artifact 변경 0
```

---

## v7 — 격리 Preview Runtime 설계 · S2-1 영속 근거축 schema 설계 (2026-12-12) — 🟡 **설계 완료 / 실행 보류**

**산출물** `reports/V7_FINAL_REPORT.md`(15항) · `reports/V7-PART2-PERSISTENT-PROVENANCE-DESIGN.md` ·
`reports/V7-MIGRATION-084-DRAFT.sql` · `reports/V7-MIGRATION-084-ROLLBACK.sql` ·
검증기 `scripts/v7-migration-084-prevalidate.mjs` · 원장 v7 누적(+176줄 · **삭제 0**)

```
🔴🔴 PART 1 — **격리 Preview 환경은 CTO 단독으로 만들 수 없다**(넷 다 권한 밖)
   ① 별도 Supabase 프로젝트 **없다**(운영 하나) · Vercel 프로젝트도 `ttaejyo` 하나 — staging 없음
   ② 🟡 `supabase/config.toml` scaffold 는 있다 — 🔴 **Docker 미설치** · `supabase/migrations/` 비어 있다
      (schema 는 `migrations_manual` **83개**·다음 번호 **084**·멱등 가드 **65/83** 를 사람이 손으로 적용)
   ③ 🔴 **Preview 에 외부 채널 키가 이미 있다**(COUPANG·SMARTSTORE·NAVER·APIFY·GEMINI) ⟹
      격리 환경에 mock/차단을 설계하지 않으면 **검증이 실제 채널을 건드린다**
   ④ 🔴 접근(302 · Vercel Authentication)은 **DB 와 독립** 이다 — 격리 DB 를 붙여도 302 는 남는다
🔴🔴 PART 1-C — **「없는 API」와 「인증 없는 API」가 운영에서 «구분되지 않는다»**(실측)
   `/api/zzz-not-a-route-9x8y7z` → **401** · 본문이 실제 라우트와 **완전히 같다** ·
   `/zzz-not-a-page-9x8y7z` → **307 → 로그인**(보호 페이지와 같다)
   ⟹ 그 두 시나리오는 **로그인 되는 환경에서만** 측정된다 = 격리 Preview 가 필요한 구체적 이유
🟢🟢 PART 1-B — **부트스트랩 가능성을 격리 Postgres 에서 실제로 쟀다**(운영 연결 0)
   schema 는 **두 층** 이다(Prisma init + manual 83) · 적용 **70/83** ·
   🟢 **자격 경로가 쓰는 표 다섯은 전부 생성됨** · public 표 29
   🟢🟢 실패 13 의 뿌리는 **하나** 이고 SQL 결함이 아니다 — `043` 이 **스스로 중단** 한다
      (「Supabase 콘솔 > Authentication > Users 에서 먼저 생성하라」 · CEO 이메일 하드코딩)
      ⟹ `workspaces` 미생성으로 **12개 연쇄 실패** · **우리 SQL 오류 0**
   🔴 내 분류기가 그 중단을 `[SQL]` 로 찍었다 — 「의도된 중단 ↔ SQL 오류」를 **구별하지 못한다**
🟢 PART 2 — 두 축 설계 완료 · 🔴 **새 어휘 0**(운영 owner 다섯 값 그대로) ·
   `aggregation_basis`(5값+null) + `aggregation_basis_source`(4값+null)
🟢 PART 2-D — **084 초안을 격리 Postgres(PGlite)에서 15/15 통과** 시켰다 ·
   backfill 0 · 멱등 · 어휘 밖 값 거부 · 되돌리기가 90행 보존 · 🔴 **적용 0**
   🔴 운영 **PG 17.6** ↔ PGlite **19.0** 버전 차이는 증명되지 않았다
🔴🔴 **v6 보고의 오류를 정정했다** — 식별자 행의 basis 는 `CODE_CONFIRMED` 가 아니라
   **`SELLER_CONFIRMED`** 다(`verified` 를 먼저 본다). 🟢 자격 결과·숫자는 불변 ·
   🔴 그런데 `verified=true` 는 **엔진** 이 켠다(`auto_confirm` · 식별자 행 54/54) ⟹
   「셀러 확정」이라는 이름이 사실과 다르고 **그래서 출처 축이 필요하다**
🟢 PART 3 — 필수 13 중 **3은 이미 있다**(재구현 금지) · 신규 **10** · 변이 **8** 설계
🔴 운영 코드 변경 **0** · migration 적용 **0** · DB 쓰기 **0**(운영 질의는 `select version()` 1건) ·
   secret 복제 **0** · Merge **0** · 배포 **0**
🟢 보호 artifact **29/29** · 사용자 MAIN **204** · wtr7 **219**(전후 동일) · `git stash` 사용 **0**
```

---

## v6 — PR #9 Production Gate · S2-1 영속 근거축 조사 (2026-12-12) — 🟡 **Merge 보류 / 조사 완료**

**산출물** `reports/V6_FINAL_REPORT.md` · `reports/V6-PART3-PERSISTENT-BASIS-DESIGN.md` ·
측정기 `scripts/v6-link-basis-survey.mjs` · 원장 v6 누적(+160줄 · **삭제 0**)

```
🔴🔴 PART 1 — **Preview Runtime 은 접근을 열어도 검증할 수 없다**(두 사실을 갈라 적는다)
   ⒜ 302 의 정체 = **Vercel Authentication**(에지에서 가로챈다 · `vercel.com/sso-api`)
      🔴 CLI 인증은 돼 있으나 **토큰이 설정 파일에 없다**(OS 자격증명) ⟹ API 경로 **없음**
   ⒝ 🔴🔴 `vercel env ls`(이름만) 실측 — `NEXT_PUBLIC_SUPABASE_*` · `SUPABASE_SERVICE_ROLE_KEY` ·
      `ADMIN_*` 가 **Production 전용** ⟹ Preview 엔 **DB 도 로그인도 없다**
   ⟹ SSO 를 열면 실패가 **302(에지) → 설정 오류(앱)** 로 옮겨갈 뿐이다
🟢 SHA 일치 확인 — Preview `dpl_GaYWHYKWjTt61UEa8oZTygnhJvsc` 가 **커밋 0d6d4c9f 의 status** 다
🔴 보호 설정 **해제·약화 0** · bypass secret **0** · share link **0** · 비밀값 노출 **0**
🔴 **Merge 하지 않았다** — 게이트 7 중 **Preview Runtime 하나** 가 비었다(지시서 문장 그대로)
🟢 PART 1-C Production 기준선 — `/` **200** · `/today` **307 → /login?next=%2Ftoday** ·
   `/api/price-history/check` **401** `{"ok":false,"error":"로그인이 필요합니다."}`
   ⟹ 🟢 401 은 **앱이 만든 정상 인증 응답** 이다(본문으로 갈랐다) ·
      🔴 그러나 **route 존재 증거로는 쓰지 않는다**(없는 라우트도 401)
🔴🔴 PART 3 — **영속 축은 D1 을 완전히 충족하지 못한다**(운영 전수 90 링크 · 읽기 전용)
   ① 근거축 칸이 **없다** · `crossSellerAxes` 는 **요청 안에서 죽는다**(:677 → :2543 → upsert :2625 ✗)
   ② `TEXT_CONFIRMED` 는 **두 길**(코드 증거 없음 / `crossSellerReserved` 차단)로 생겨 D1 3행을 못 가른다
   ③ 복원 **불가** — 자격이 갈리는 12건 중 코드 칸 보유 **2건**(8건은 055 가 사용 금지한 칸뿐)
   ④ provenance 조인 **0건**(V6-Q4) — 등록부는 `candidate_reviews` 에 행을 만들지 않는다
   🔵 권고 **안 ①**(영속 링크에 자격 근거 저장 · 값은 일시 축이 이미 만든 것) · 🔴 migration 이라 **승인 대기**
🟢 영속 축 영향(실측) — tier 자격 관측 **213 → 유효 194 · 제외 19**(전부 `NAME_ONLY`) ·
   🔴 SIMILAR 의 67 은 **전부터 tier 가 뺐다**(S2-1 몫이 아니다 · 합치지 않는다)
🟢 PART 4 — 계약 **28 → 31**(가격대 미형성 **행동 단언** 3건 추가) · typecheck **0** ·
   전수 회귀 **1 failed file / 3 failed tests · 948 passed files / 11,782 passed**
   (🔴 그 3건은 `origin/main` 에서 **동일 재현** 되는 `sprint3-gate` 다)
🔴 운영 코드 변경 **0** · schema **0** · migration **0** · DB 쓰기 **0** · 소급 수정 **0** · 새 표본 **0**
🟢 보호 artifact **29/29** · 사용자 MAIN **204** · wtr7 **219**(전후 동일) · `git stash` 사용 **0**
```

---

## v5 — PR #9 Merge Gate · S2-1 국내 가격 집계 자격 분리 (2026-12-12) — 🟢 **구현 완료 / PR 단계**

**커밋** `17663482`(원장 v5) · `0d6d4c9f`(PART 1) · S2-1 은 **별도 PR** ·
**산출물** `reports/V5-PART1-NINE-FAILURE-ADJUDICATION.md` · 원장 v5 누적(1,000줄 · 삭제 0)

```
🟢🟢 PART 1 — 9건을 **두 트리에서 같은 검증** 으로 갈랐다(격리 worktree 2개 · junction)
   origin/main 1e0ada70  9 failed / 76 passed   ↔   PR HEAD a4b83430  **같은 9건**
   ⟹ 선재 실패를 «실행으로» 확정 — 6건 수정(CRLF 2 + CRLF slice 1 + 도달불가 fixture 3) ·
      3건 보류(sprint3-gate · 기대값이 **MAIN 미커밋 트리에서만** 재현 · 산출기 재실행으로 확인)
   🔴 테스트 삭제 0 · skip 0 · 기대값 변경 0 · 보호 artifact 변경 0
🟢🟢 PART 3 — S2-1 **국내 가격 집계 자격을 판정에서 분리** (신규 owner 1 · 운영 2파일)
   결함: `priceTierFromLink` 가 `TEXT_CONFIRMED`→COMPARISON 이고 집계가 tier 만 봤다
        ⟹ 「브랜드+상품명만」이 국내 시장가격의 근거가 됐다(전략 D1 금지)
   게이트를 **두 축** 에 세웠다 — 일시 후보 축(네 적재) · 영속 링크 축(버킷 분기)
   영향(덤프 381행 · KR+KRW 41): 현행 투입 41 → **유효 1 · 제외 40**(전부 NAME_ONLY)
        🔴 근거축 칸이 없는 분모라 40 은 **제외 상한** · 셀러 확정 라벨 **0건**
   🟢 유효 1건이면 가격대를 만들지 않는다 — 기존 owner 가 이미 그렇게 한다(코드 변경 0)
   🔴 소급 수정 0 · 일괄 재처리 0 · schema 0 · 후보 삭제 0 · 판정 변경 0
계약 28 · 변이 M1~M7 전부 FAIL → 복구 · typecheck 0
전수 회귀 **1 failed file / 3 failed tests** (PR HEAD 4 files / 9 tests → S2-1 회귀 **0**)
🟡 Preview 런타임은 **Vercel 배포 보호(302)** 로 CTO 가 확인할 수 없다 — Build SUCCESS 까지
```

---
## v4 — 보존 커밋 · D-CODE-M 통합 · D-SAME-02 · S2-R (2026-12-12) — 🟢 **구현 완료 / PR 단계**

**커밋** `e49c4818`(원장) · `656a2999`·`a659f2e0`(보존) · `fc4ef9a3`(D-CODE-M) ·
`49905722`(D-SAME-02) · `af71c5ce`(S1 정정) · **산출물** `reports/S2-R_STORAGE_BOUNDARY_SURVEY.md` ·
`reports/D-CODE-M_INTEGRATION_PROPOSAL.md` §9 · 원장 v4 누적(849줄 · 삭제 0)

```
🟢🟢 PART 3 보존 — 사용자 미커밋 산출물 **6건**(지시 4 + 필수 의존 1 + **가드 1**)
   🔴 지시서의 4건만으로는 **깨진 import** 다 — `brand-description-evidence` 가
      `BRAND_LABEL_RE` 를 import 하는데 기준선에서는 **export 가 아니다**
      ⟹ `product-evidence.ts`(export 키워드 + 주석뿐 · 정규식 본문 불변) 동반
   🔴🔴 그리고 **그 두 모듈을 «운영 판정에 연결하지 못하게 막는 가드» 자체가 미커밋** 이었다
      (`brand-1-description-evidence.test.ts` · 21,704 bytes · git 0 커밋)
      ⟹ 모듈만 보존하면 헌장 §5-D 의 **연결 금지가 무력해진다** ⟹ 같이 보존했다
   🟢 전 대상 sha256 이 MAIN · wtr7 · 커밋에서 **동일** · unrelated **0** · 내용 변경 **0**
🟢🟢 **보존만으로 해소된 실패 6건 + 로드 실패 3파일** — 「미커밋이 원인」의 직접 증거
   `mllc-01`(2) · `a-identity-axis`(1) · `c-candidate-quality`(2) · `kids-identity-strategy`(1)
🟢 PART 4 D-CODE-M — **상수 한 줄**(라벨 사전·관계·Contract M·숫자형 품번 보존 전부 불변)
   필수 계약 8항 **전건 🟢**(소유자 실제 파일 실행) · 통화 표현 13 · 통화 6종 · 계약 17
   🔴 설계안 `\s{0,2}` → `[ \t\u00a0]{0,2}` — `\s` 는 **개행 포함** 이라 다음 줄의
      `EUR 120` 이 **정상 품번을 죽인다**(PART 4-1 이 허용한 재확인)
   🔴 **측정된 한계** — `88000won`(구분자 없음)은 값 패턴이 삼켜 막히지 않는다(C-6-b 가 고정)
   🟢 음성대조 M1~M5 전부 FAIL → 바이트 동일 복구
🟢 PART 5 D-SAME-02 — 비어 있던 **②품번 ③상품명 ④출처** 만 «값» 으로
   `crossSellerAxes?: {axis, points}[]`(detail 제외) · `confirmBrandCodeInEvidenceWithSource`
   🔴 판정·threshold·형성대·가격 자격 연결 **전부 0** · BRAND 축 **만들지 않았다**
   🟢 기존 이름은 **위임 껍데기** ⟹ 호출부 **넷 변경 0** · 계약 13 · N1~N4 전부 FAIL
🟢 PART 7 S2-R1~R5 — 저장 경계는 **이미 지켜진다**(일시 샵 가드 두 겹 · 이중 집계 경로 0)
   🔴 어긋남은 **한 칸** 이고 정책이다 — `TEXT_CONFIRMED` 가 tier `COMPARISON` 으로
      **금액 집계에 들어간다**(D1 의 「집계 제외」를 하는 칸이 없다) ⟹ **CPO 판정**
   🔴 단독 적용 금지 — KRW 관측 1건만 남아 가격대가 사라진다(S1 실측) ⟹ 순서는 PART 5 → 7
🟢 PART 8 전수 회귀 — **9 failed / 11,748 passed**(실패 파일 4) · 보호 **29/29** 복원 · typecheck **0**
🔴 PART 6 D2 — 정책 유지 · 구성 표기 표본 **0** · 오탐률 **측정 불가** · 새 수집 **0**
사용자 worktree 변경 **0**(MAIN 204 · wtr7 219/33 불변) · DB 0 · migration 0 · 외부 호출 0 · deploy 0
```

🔴🔴 **이번 WU 의 가장 중요한 기록 — 내 S1 교정이 틀렸고 되돌렸다**(`af71c5ce`)

```
S1 에서 평가 하니스 **6개 단언** 을 115→112 · 8→5 로 「교정」했다. 근거는
「그 커밋 이후 이 경로에서 바뀐 파일이 없고 추출기는 순수 함수다」였다.
🔴 빠진 전제 — 그 커밋을 쓴 트리에는 **커밋되지 않은 소유자 구현** 이 있었다.
   115 = 구현이 **있는** 트리의 수(작성자가 본 수) · 112 = **없는** 트리의 수(내가 본 수)
⟹ 🔴 나는 **구현이 빠진 트리에 맞춰 계약을 내렸다** — D-UNCOMMITTED-01 이 다루는 그 오류다.
🟢 보존 커밋 후 측정값이 **115·115·8** 로 돌아와 `origin/main` 원본 단언과 **정확히 일치** 했다
   ⟹ 세 파일을 `origin/main` 과 **바이트 동일** 로 복원했다 · **26 passed**
🔴 「기대값을 바꿔 통과시킨 것」이 아니다 — **내가 바꾼 것을 원상복구** 했다.
🟢 그리고 자기만료 계약 **2건이 설계대로 발화** 해 skip 둘을 깨웠다 ⟹ 해제 · **3 passed**
```

---

## v3 — 소스 정본 확정 및 D-CODE-M 통합안 검증 (2026-12-12) — 🔵 **제출 완료 / CPO 판정 대기**

**상태** 🟢 CTO 조사·설계 완료 · **산출물** `reports/D-UNCOMMITTED-01_FORENSIC_REPORT.md` §9~§12 ·
`reports/D-CODE-M_INTEGRATION_PROPOSAL.md`
🔴 **공정률 변경 없음** — 적용 0 · 커밋(코드) 0 · 복사 0.

```
🔵 정본 판정 = **판정 불가**(네 선택지 중) · 🟢 그러나 **「독립 개발이 아니다」는 확정**
   대상 4건 + 소유자 테스트 **64자 SHA 전건 일치** · 미커밋 diff **바이트 동일**(3b54c9e9…) ·
   공통 172건 표본 **12/12 내용 동일** · wtr7 의 detached HEAD(4d75a5da)는
   **uird-deploy-01 에만 포함**(origin/main 에 없다) ⟹ **MAIN 계보의 한 지점**
🔴 상태가 다르다  [MAIN] unstaged / **[wtr7] staged**(그 파일 + 총 33건) ⟹ 커밋 직전 단계
   🔴 그래도 **복사 방향은 확정 불가**(두 가설이 같은 관측과 양립)
🔵 그래서 **정본 질문의 실질이 줄었다** — 내용이 같으므로 「어느 체크아웃에서 커밋할까」다
🔵🔵 **선례 발견** — `4d75a5da` 가 같은 상황(untracked 핵심 모듈 둘)을 CPO 승인으로
   **「기준선 보존만 · 로직/배선/배포 승인 아님 · 내용 변경 0」** 범위에서 커밋했다
   ⟹ ②(커밋 주체) 판정에 바로 쓸 수 있는 재료 · 🔴 CTO 는 실행하지 않았다
🟢 D-CODE-M 통합안  **소유자 구현 기준선 + 상수 한 줄 교체** · 필수 보존 7조건 전건 🟢 ·
   🔴 **양쪽 공통 오탐 발견** — `원산지`·`원가` 를 통화로 읽는다 ⟹ `원(?![가-힣])` 보정 제안 ·
   12종 각 항목 오탐 근거 제출 · `cad\b` 는 **근거 미측정** 이라 넣지 않았다 ·
   7건 회귀 보존법 = 「숫자만 조건을 넣지 않는 것」 + 음성대조로 잠금
🔴 파일 단위 patch 를 내지 않았다 — 그것이 **체크아웃 간 복사** 다(복사 허가는 CPO 결정)
🟢 S1 8항 평가 — 잔여 게이트는 **②(기준선 선언 + 커밋 주체) 하나** · 나머지 7항 닫힘
🟢 S2 읽기 전용 조사 설계 제출(S2-R1~R5) · 🔵 D-UNCOMMITTED-01 과 **독립**
사용자 worktree 변경 **0**(204/219 · 전 파일 해시 동일 재확인) · 운영 소스 0 · 보호 29/29 · push 0
```

---

## D-UNCOMMITTED-01 조사 (2026-12-12) — 🔵 **조사 완료 / CPO 판정 대기**

**상태** 🟢 CTO 조사 완료 · **보고서** `reports/D-UNCOMMITTED-01_FORENSIC_REPORT.md`
🔴 **공정률 변경 없음** — 이번 작업은 **증거 수집** 이고 코드·배포 변화 0 이다.

```
🔴 지시서의 체크아웃 목록 정정 — `uird-deploy-01` 은 **브랜치** 이고, 실제 체크아웃은 **7개** 다
   (그중 **`C:/wtr7` 이 대상 파일 사본을 들고 있다** — 셋만 봤으면 놓쳤다)
🟢 대상 4건 위치 확정  [MAIN] + wtr7 에 **untracked 또는 미커밋** · git 이력 3건은 **0 커밋** ·
   origin/main tree 에 **없다** ⟹ **Production 에 없다**(사용 여부는 확인 불가)
🟢 커밋본은 동일  product-facts.ts blob OID 가 [CTO]·origin/main·[MAIN] HEAD 에서 **같다**
   ⟹ 갈린 것은 **미커밋 +128/-4 뿐** 이고 그것이 **wtr7 에 바이트 동일 복제** 돼 있다
🔵 D-CODE-M 함수 비교  소유자 = 라벨 폭(한글 4·model·mpn) + 관계 보존 + Contract M + 통화 3종 /
   CTO 패치 = 통화 **12종**(120 EUR 차단) ⟹ 🔴 **CPO 요구를 만족하는 조합은
   「소유자 구현 + 통화 확장」 하나** 다(CTO 는 실행하지 않았다)
🟢 01325 보존  소유자·저장소·패치 **전부 보존**(소유자 자기 테스트가 근거까지 들고 있다)
🟢 배포 실패 1차 증거  b4b8e476(import 신설 · tree 에 모듈 0) → 11분 21초 뒤 5513bfb5(복구)
   🔴 **판정 불가 2건** — Vercel 콘솔 원문 · 로컬 build HEAD/exit code
🔴 미결 7건 · CPO 결정 요청 5건(기준선 선언 · 커밋 주체 · 통화 확장 · 정본 사본 · 1차 로그)
사용자 worktree 변경 0 · 운영 소스 0 · 보호 29/29 · push 0
```

---

## S1 후속 (2026-12-12) — 동일상품 정책 정합성 · 근거축 분리 · 테스트 안전성

**상태** 🟢 CTO 완료 / 🟡 CPO 검토 · **보고서** `reports/S1_FINAL_REPORT.md`

```
🔴🔴🔴 핵심 발견 — 「구현이 없다」 넷이 전부 **「커밋되지 않았다」** 였다
   extractLabeledProductCodes(복수형) · brand-description-evidence(302줄) ·
   product-name-description-evidence(310줄) · MI-KIDS-TRIAGE-FEASIBILITY.json
   ⟹ 사용자 worktree 미커밋 **204건** 안에 있다 ⟹ **D-UNCOMMITTED-01**(최우선 결정)
🟡 D-CODE-M     구현 **중단** — 이미 있다(소유자 구현이 더 단단하다 · PèPè 01325 / 7 FAIL 근거)
                패치만 제출 `reports/D-CODE-M-proposed.patch`(**미적용**) · 실질 차이 1건(통화 목록)
🟢 D-SAME-02    근거축 분리 **설계 완료** — 6항목 중 ①⑤⑥ 은 **이미 값** · gap 은 ②품번 ③상품명 ④출처
                🔴 **소급 불가**(기존 381행에 축 칸이 없다) ⟹ 새 수집분부터
🟢 D-PHANTOM-01 헌장 §5-D 상태 표기 정정(단독 커밋) · **모듈 신규 구현 0**
🟢 D-TEST-01    러너 6조건 전건 충족 · 변이 N1~N5 1 FAIL · 전수 실행에서 산출물 31건 복원
🟢 15건 분류    ① 미커밋 구현 3 · ② 잘못된 계약 3 · ③ 저장소에 입력 없음 3 · **④ 제품 회귀 0** · ⑤ 판정불가 6
                증거: origin/main 대비 운영 소스 차이 **1개** 이고 실패 8파일이 그것을 **참조 0**
🟢 D-FIXTURE-01 「만들까」가 아니라 **「커밋할까」** 였다 ⟹ D-UNCOMMITTED-01 로 합침 · 추가 0
🟡 D2 한국어    분모 **2건** 확보(전 저장소 읽기 전용) · 둘 다 이미 DIFFERENT ·
                🔴 오탐률 분모 **0** ⟹ **측정불가**(0% 아님)
운영 소스 0 · DB 0 · migration 0 · 외부 호출 0 · 보호 29/29 · 사용자 worktree 0 · push 0
```

---

## S1 (2026-12-12) — 동일상품 정책 및 가격 집계 자격 정합성

**상태** 🟢 CTO 완료 / 🟡 CPO 검토(정책 집행 보류) · **커밋** `5fcf0577` · `f08587e2`

```
🟢 D-TEST-01 비파괴 러너 `scripts/regression-safe.mjs` 신설(테스트 179개 수정 0)
🔴 PRESUMED_SAME 275 근거 분해 — 상품명만 139 · **품번+상품명 66** · 없음 65 · 브랜드+상품명 5
   ⟹ 「275 일괄 제외」는 D1 의 뜻이 아니다
🔴 D1 반사실 — KR 41행 · 확정 1 · 추정 34 · 미달 6 · **CEO 확정 0**
   ⟹ 추정 제외 시 KRW 관측 1건만 남아 **가격대가 사라진다**
🔴 D2 364쌍에 구성 표기 0 ⟹ 측정불가        🔵 115↔112 — 단언이 틀렸음을 확정하고 6곳 교정
🔴 유령 owner 둘 발견(→ S1 후속에서 **미커밋** 으로 정정)
전수 회귀 16→11 failed files · 20→15 failed tests · typecheck 14→3
```

---

## S0 (2026-12-12) — 현황 정합성

**상태** 🟡 CPO 조건부 완료 승인 · **커밋** `82892cff`

```
전략 1~11 상태 매핑 · WU-150~154/Smallable/a0b3c08 대조 · 공정률 기준선 45.2% 산정
🔴 전수 회귀가 보호 artifact 29건을 다시 쓴다는 사실 확인(복원 완료) ⟹ D-TEST-01 발행
결정 8건 발행(D-SAME-01/02/03 · D-SET-01 · D-DOC-01/02 · D-TEST-01 · D3)
```
