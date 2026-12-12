# V8 PART 2 — 격리 Preview DB · **사용자가 해야 하는 작업**

> 🔴 **CTO 가 할 수 없는 일만** 적는다. 그 뒤의 단계는 CTO 가 한다.
> 🔴 **운영 자격증명으로 대체하지 않는다**(CPO 결정) — 격리 DB 가 준비되기 전에는
> Preview Runtime 검증을 「완료」로 적지 않는다.

---

## 1. 왜 필요한가 — 두 사실이 겹쳐 있다

```
🔴 Preview 에 **DB·로그인 자격증명이 없다**(v7 실측)
   NEXT_PUBLIC_SUPABASE_URL · NEXT_PUBLIC_SUPABASE_ANON_KEY · SUPABASE_SERVICE_ROLE_KEY ·
   ADMIN_USERNAME · ADMIN_PASSWORD · ADMIN_SESSION_SECRET  ⟹ **Production 전용**
🔴 그런데 **실제 커머스 자격증명은 있다**(v7 실측 · Preview + Production)
   COUPANG_* · SMARTSTORE_* · NAVER_API_* · APIFY_API_TOKEN · GEMINI_API_KEY
⟹ 🔴 Preview 는 **「DB 는 못 쓰는데 실제 상품은 등록할 수 있는」 환경** 이었다.
   🟢 그 두 번째 위험은 V8 PART 1 에서 **코드로 막았다**(기본 거부 · 종류별 허용 플래그).
   🔴 첫 번째(DB)는 **코드로 못 막는다** — 격리 프로젝트가 있어야 한다.
```

---

## 2. 사용자 작업 — 다섯 단계

```
① Supabase 에서 **새 프로젝트** 를 만든다(이름 예: `ttaejyo-preview`)
   🔴 운영 프로젝트와 **같은 프로젝트를 쓰지 않는다** — 그러면 격리가 아니다
② 그 프로젝트의 **Project URL · anon key · service_role key** 를 확인한다
   🔴 그 값을 **대화나 문서에 붙여넣지 않는다** — CTO 는 그 값을 알 필요가 없다
③ Vercel > Settings > Environment Variables 에서 **Preview 환경에만** 등록한다
   NEXT_PUBLIC_SUPABASE_URL · NEXT_PUBLIC_SUPABASE_ANON_KEY · SUPABASE_SERVICE_ROLE_KEY
   🔴 **Production 환경의 기존 값을 건드리지 않는다**(그 셋은 운영 DB 를 가리킨다)
④ 같은 자리에 **Preview 전용 로그인** 을 등록한다
   ADMIN_USERNAME · ADMIN_PASSWORD · ADMIN_SESSION_SECRET
   🔴 운영 비밀번호를 재사용하지 않는다 · 🔴 그 값도 CTO 에게 전달하지 않는다
   🟢 CTO 는 **Vercel Deployment Protection** 때문에 Preview 화면 자체에 못 들어간다 ⟹
      실제 화면 확인은 사용자가 하고, CTO 는 **API·DB 연결** 을 확인한다
      (그 접근 경로는 ⑤ 가 만든다)
⑤ CTO 가 Preview Runtime 을 검증할 **접근 경로** 를 하나 고른다
   ⒜ Vercel **Protection Bypass for Automation** 토큰을 발급해 CTO 에게 준다
      🟢 Preview 에만 적용되고 Production 보호는 그대로다
   ⒝ 또는 사용자가 직접 `/`·`/today`·`/api/price-history/check` 응답을 확인해 전달한다
      🔴 그 경우 CTO 는 「사용자 보고」로 적고 **Runtime PASS 로 적지 않는다**(CPO 기준)
   🔴 **Deployment Protection 자체를 해제하지 않는다** — CTO 가 그렇게 요청하지 않는다
```

---

## 3. 격리 DB 에 schema 를 세우는 순서 — 🟢 **실측으로 확정됐다**

🔴 v7 은 이 순서를 PGlite(PG 19.0)에서만 확인했고, 13개 파일이 연쇄 실패했다.
🟢 V8 에서 **진짜 PostgreSQL 17.6** 로 다시 돌렸고 **83/83 전부 적용** 됐다.

```
① Supabase 프로젝트가 기본으로 주는 것 — `auth` 스키마 · `auth.users` · 세 역할
   (🟢 실제 Supabase 프로젝트에는 **이미 있다** — 우리 migration 이 아니다)
② 🔴 **Supabase 콘솔 > Authentication > Users** 에서 **격리용 소유자 계정** 을 만든다
   예: `preview-owner@example.test`  🔴 운영 계정(`detourdada@gmail.com`)을 쓰지 않는다
③ 같은 세션에서  `set ttaejyo.owner_email = '<② 의 이메일>';`
   🟢 V8 PART 3 이 043 을 그렇게 파라미터화했다 — **설정이 없으면 운영 기본값** 이다
④ Prisma init 적용 → `migrations_manual/001 … 083` **번호 순서대로** 적용
   🟢 PG 17.6 격리 실측: 적용 83/83 · 실패 0 · public 표 33개
⑤ 그 뒤에 **084**(근거축 두 칸) — 🔴 이것은 **독립 PR** 이고 운영 적용은 이번 범위 밖이다
```

---

## 4. CTO 가 그 다음에 할 일 — 🔴 격리 DB 가 준비된 **뒤에만**

```
① Preview 배포에서 `/` · `/today` · `/api/price-history/check` 를 **실제로** 호출한다
② 존재하지 않는 API 경로가 **404 인지** 확인한다(401 과 구분 — 메모 그 함정)
③ DB 연결과 로그인이 **격리 DB 를 가리키는지** 확인한다(운영 데이터가 보이면 FAIL)
④ 🔴 외부 커머스 API 호출이 **0건** 인지 확인한다(PART 1 차단이 Preview 에서 발화하는가)
⑤ 그때 비로소 **Runtime PASS** 로 적는다 — 🔴 Build PASS 를 Runtime PASS 로 쓰지 않는다
```

---

## 5. 🔵 사용자 작업이 끝난 «뒤» — CTO 가 **조사 없이** 바로 실행할 순서

> 🔴 CPO V9: 「이 작업이 끝나면 CTO 는 **별도 조사 없이** 바로 다음 순서로 진행한다」.
> 🟢 그래서 **명령까지** 적어 둔다 — 다음 세션이 경로·칸 이름을 다시 찾지 않게.

```
① Preview DB 연결 · migration 확인
     🟢 bootstrap 순서는 §3 그대로다(083 까지) — 격리 PG 17.6 에서 **83/83** 재현 완료
     🔴 `084` 는 **적용하지 않는다**(CPO 보류) — Preview 에 적용할지는 그때 CPO 결정
② Preview 인증 확인
     로그인 → 보호 페이지 → API 인증 → 세션 유지 → **비인증 요청 차단**
     🔴 「401 이면 route 가 있다」로 읽지 않는다(없는 route 도 401 이다 · 헌장 §10)
     🟢 그래서 **없는 route 를 같이 때려** 404 ↔ 401 을 가른다
③ Runtime E2E — 상품 검색 → MI 판정 → 자격 출처 → 국내 가격 집계 → 저장 → 재조회
     🔴 실제 상품 등록·수정 **금지** · 외부 판매처 실호출 **금지**
     🟢 외부 차단은 이미 코드가 한다(Preview 기본 거부 · V9 PART 1)
     🔴 테스트 데이터와 운영 데이터가 섞이지 않는다는 증거를 같이 남긴다
④ D1 영속 자격 검증(네 출처)
     🟢 격리 PG 판본이 이미 있다 — `scripts/v9-persistent-provenance-pg176.mts`
        (`V9_PG_URL` 만 바꿔 **Preview DB 를 가리키게** 하면 같은 17항이 돈다)
     🔴 그 스크립트는 **루프백 가드** 가 있어 원격 URL 을 거부한다 ⟹ Preview 를 재려면
        가드 조건을 **그 실행에만** 넓히는 것이 아니라 **별도 호출부** 로 가른다(정책 복제 금지)
⑤ PR #9 Merge 판단   ⑥ PR #10 통합   ⑦ Production 배포 및 운영 검증
🔴 ⑦ 은 Preview 검증 통과 «뒤» 다.
```

### 🔴 그때 쓸 수 있는 기준선 숫자(다시 재지 않는다)

```
bootstrap        Prisma init + manual **83/83 · 실패 0**(PG 17.6 · V8·V9 두 번 재현)
public 표        **33**
자격 경로 필수 표 product_snapshots · domestic_product_links · price_observations ·
                 domestic_price_sources · candidate_reviews  — 전부 생성 확인
null 폴백 자격    **58/90**(= STRONG 31 + EXACT 23 + null·verified 4)
                 🔴 **「폴백 자격의 측정 결과」** 로만 쓴다(CPO) — 소급 부여 금지
084 검증         V8 21/21 · V9 17/17 — 🔴 **격리 축** 이고 운영 적용 승인 증거가 아니다
전수 회귀 기준선  3 failed(`sprint3-gate-gt-precision`) / 11829 passed — 🔴 실패로 **기록 유지**
```
