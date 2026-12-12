# V7 최종 보고 — Isolated Preview Runtime + S2-1 Persistent Provenance Design

> 🔴 완료되지 않은 항목을 완료로 표기하지 않는다. 🔴 `Build PASS` ≠ `Runtime PASS` ≠ `Production PASS`.
> 🔴 이 WU 에서 **실행하지 않은 것**: migration **0** · schema **0** · 운영 DB 쓰기 **0** ·
> backfill **0** · Production secret 복제 **0** · Preview 에 운영 DB 연결 **0** · Merge **0** · 배포 **0** ·
> 운영 코드 변경 **0**.

---

## ① 저장소 및 PR 기준선

```
origin/main      1e0ada7099a538fd30b976c029929f6aa33b3c9b   (움직이지 않았다)
PR #9  head      0d6d4c9f · base `main`   · checks 통과 · MERGEABLE/CLEAN
PR #10 head      v7 착수 시 967d0785 → 이 보고의 커밋으로 진행 · base **PR #9 브랜치**
CTO 작업 트리     C:/wta3  `s2-1-domestic-aggregation` · 착수 시 clean · origin 과 0/0
worktree 7 · stash 1건(사용자) · 🟢 `git stash` 사용 **0**
```

---

## ② Preview 환경 조사 (1-A)

### Vercel 프로젝트

```
팀 `truck-grease-reservation` 의 프로젝트 — ttaejyo · __tests__ · investment-briefing ·
resume-writer · truck-grease-reservation
🔴 **TTAEJYO 의 staging/preview 전용 프로젝트는 없다.** 관련 프로젝트는 `ttaejyo` 하나다
   (root `apps/admin` · Next.js · Node 24.x · prj_A1E0oIpZ… / team_SPQPbJw…)
🔴 `__tests__` 는 76일 전 갱신된 **별개 프로젝트** 다 — TTAEJYO 검증 환경이라는 근거가 없다
```

### 환경변수 (🔴 **이름과 적용 환경만** 읽었다 · 값 **0** · 출력 **0**)

| 환경변수 | 환경 | Preview 에서 그 변수가 필요한 경로 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Production 만** | `lib/supabase-server.ts` · `supabase-browser.ts` · `proxy.ts`(미들웨어) · 채널 account 넷 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Production 만** | 같음 — 🔴 `proxy.ts` 가 **모든 요청** 에서 쓴다 |
| `SUPABASE_SERVICE_ROLE_KEY` | **Production 만** | `getSupabaseAdmin()` → 국내 링크·관측·집계 전부 |
| `ADMIN_USERNAME` · `ADMIN_PASSWORD` | **Production 만** | `lib/admin-auth.ts`(로그인 검증) |
| `ADMIN_SESSION_SECRET` | **Production 만** | `admin-auth.ts` · `api/admin/login` · `impersonate` · `auth/impersonation` |
| `COUPANG_*` · `SMARTSTORE_*` · `OCI_PROXY_URL` · `FIXIE_URL` · `APIFY_API_TOKEN` · `GEMINI_API_KEY` · `NAVER_API_*` | Preview + Production | 외부 채널·검색·프록시 |

```
🔴🔴 그래서 Preview 는 **「운영 DB 와 분리된 환경」이 아니라 「DB 와 로그인이 아예 없는 환경」** 이다.
🟢 외부 채널 키는 Preview 에 **이미 있다** ⟹ 격리 환경을 만들 때 ⒡ 외부 API 제한/mock 을
   설계하지 않으면 **Preview 가 실제 커머스 API 를 부를 수 있다**(아래 ③ ⒡).
```

### 배포 보호 설정 · 기존 인증 방식

```
전 경로 **302 → https://vercel.com/sso-api?url=…&nonce=…** · `_vercel_sso_nonce` 쿠키 ·
`Server: Vercel` · `X-Vercel-Id` ⟹ **Vercel Authentication** 이 에지에서 가로챈다
🔴 CLI 는 인증돼 있으나(`vercel whoami`) **토큰이 설정 파일에 없다**
   (`%APPDATA%/com.vercel.cli/Data/config.json` 키 = `// Note`·`// Docs`·`telemetry`) ·
   `vercel project inspect` 산출에도 보호 설정 항목이 **없다**
   ⟹ REST API 로 보호 설정을 읽거나 automation bypass 를 만들 **수단이 없다**
🔴 보호 해제·약화 **0** · bypass secret **0** · share link **0** · 비밀값 노출 **0**
```

---

## ③ 격리 DB 구축 가능성 (1-B)

| # | 항목 | 현재 | 필요한 것 |
|---|---|---|---|
| ① | 별도 Supabase 프로젝트 | 🔴 **없다** — 운영 하나(`aws-0-ap-southeast-2.pooler.supabase.com`) | 🟡 **사용자/CEO 가 생성**(CTO 는 Supabase 조직 권한이 없다) |
| ② | Preview 전용 DB·인증 | 🟡 **scaffold 는 있다** — `supabase/config.toml`(project_id `commerce-platform` · 로컬 54321/54322 · PG 17) | 🔴 **Docker 미설치** · `supabase/migrations/` **비어 있다** · seed 없음 ⟹ 지금은 뜨지 않는다 |
| ②-b | schema 부트스트랩 | 🟢 **격리 Postgres 에서 실제로 재생해 봤다**(아래 ③-b) — schema 는 **두 층**(Prisma init + manual 83) | 순서대로 적용 · 🔴 **자동 적용기가 없다**(사람이 손으로) · 🔴 `043` 은 **사람이 먼저 Supabase 콘솔에서 계정을 만들어야** 통과한다 |
| ③ | Preview 전용 ADMIN 계정 | 🔴 없음 | Vercel **Preview 환경에만** `ADMIN_USERNAME`/`ADMIN_PASSWORD` 추가(🔴 운영 값 복사 금지 · 새로 생성) |
| ④ | Preview 전용 session secret | 🔴 없음 | `ADMIN_SESSION_SECRET` 신규 난수 · Preview 환경 전용 |
| ⑤ | 테스트 상품·가격 데이터 | 🔴 없음 | 🔴 **운영 복제 금지** ⟹ 비식별 시드가 필요하다. 🟢 재료는 저장소에 있다 — 테스트 fixture(예: `fixtures/mmse01-baseline.json`)와 `migrations_manual` 의 시드 SQL |
| ⑥ | 외부 API 제한·mock | 🔴 **지금 Preview 에 실제 채널 키가 들어 있다** | Preview 에서 외부 호출을 끄는 스위치 또는 mock 경로 — 🔴 **설계 필요**(없으면 검증이 실제 채널을 건드린다) |
| ⑦ | 테스트 후 정리 | — | 격리 DB 이므로 **truncate/재생성**으로 끝난다(운영 영향 0) |

```
🔴🔴 **그리고 ①~⑦ 을 다 갖춰도 «접근» 이 따로 남는다** — Vercel Authentication 은 DB 와 무관하다.
   격리 DB 를 붙여도 CTO 의 자동 요청은 여전히 **302** 다.
   ⟹ 두 문제는 **독립** 이고, 둘 다 열려야 Preview Runtime 자동 검증이 가능하다:
      ⒜ 격리 DB·인증(위 표)        ⒝ Preview 접근(아래)
🟡 ⒝ 의 선택지 — 사용자가 자기 Vercel 로그인 브라우저로 확인(변경 0 · 🔴 CPO 가 「API·DB 검증으로
   인정하지 않는다」고 이미 판정) / Protection Bypass for Automation(🔴 보호를 약화하는 방향이라
   CTO 가 제안·실행하지 않는다 · **CPO·사용자 결정**)
```

### ③-b 🟢 **부트스트랩 가능성을 격리 Postgres 에서 실제로 쟀다**(운영 연결 0)

검증기 `scripts/v7-schema-bootstrap-probe.mjs` — PGlite 에 **빈 DB** 를 띄우고
Supabase 가 프로젝트마다 주는 기반(`auth` 스키마 · `auth.users` · `anon`/`authenticated`/`service_role`
역할)을 세운 뒤 **Prisma init → `migrations_manual` 001~083** 을 번호 순서로 적용했다.

| 단계 | 결과 |
|---|---|
| Prisma init(`20260716012739_init`) | 🟢 적용 — `Product`·`ChannelProduct`·`SourcingCandidate` |
| `migrations_manual` 83개 | **적용 70 · 실패 13** |
| 🔵 **자격 경로가 쓰는 표 다섯** | 🟢 **전부 생성됨** — `product_snapshots` · `domestic_product_links` · `price_observations` · `domestic_price_sources` · `candidate_reviews` |
| public 표 | 29개 |

```
🟢🟢 **실패 13 의 뿌리는 «하나» 이고, 그것은 SQL 결함이 아니다.**
   `043_workspaces_and_snapshot_ownership.sql` 이 **스스로 중단한다** —
   「BETA-SECURITY-2 중단: … 계정이 없습니다. Supabase 콘솔 > Authentication > Users 에서
    먼저 생성한 뒤 다시 실행하세요. (데이터는 변경되지 않았습니다)」(그 파일 :88·:92 ·
   CEO 계정 이메일이 **하드코딩** 돼 있다)
   ⟹ `workspaces` 가 안 생겨 나머지 **12개가 연쇄 실패** 한다(047·051·052·053·066·070·072·073·074·075·076)
🟢 그래서 **우리 SQL 의 오류는 0** 이다 — 막는 것은 **사람이 콘솔에서 해야 하는 선행 작업** 하나다
🔴 내 분류기는 그 중단을 `[SQL]` 로 찍었다 — **「의도된 중단」과 「SQL 오류」를 구별하지 못한다**.
   그대로 읽으면 「우리 migration 이 깨졌다」는 거짓 결론이 난다(그래서 여기 적는다)
🔴 그리고 `043` 이 **운영 CEO 이메일을 하드코딩** 하므로, 격리 환경에서는 ⒜ 그 주소를 테스트
   계정으로 만들거나 ⒝ 그 migration 을 파라미터화해야 한다 — **CPO 결정 사항** 이다
🔴 멱등 가드 보유는 **65/83** 이다(나머지 18은 대부분 데이터 시드/수정 — 빈 DB 1회 적용은 성립)
🔴 증명 안 된 것 — 운영 **PG 17.6** ↔ PGlite **19.0** · `pgcrypto` 확장은 PGlite 에서
   **사용 불가**(내장 `gen_random_uuid` 로 통과했다) · Supabase 의 RLS 기본 정책·소유권·풀러
```

### 🔵 그래서 격리 환경 부트스트랩 순서가 확정됐다 (🔴 ①②⑤는 사용자 조치)

```
① Supabase 프로젝트 생성                                   사용자/CEO
② Supabase 콘솔 > Authentication > Users 에서 계정 생성       사용자 (043 의 선행 조건)
③ `prisma migrate deploy`(init 층)                         🟢 CTO 가능
④ `migrations_manual` 001~083 순서 적용                     🟢 CTO 가능(접속 정보가 주어지면)
⑤ Vercel **Preview 환경에만** env 추가 — Supabase URL/anon/service-role ·
   ADMIN_USERNAME/PASSWORD · ADMIN_SESSION_SECRET (🔴 **운영 값 복사 금지 · 새로 생성**)   사용자
⑥ 비식별 시드(fixture·시드 SQL 재사용) · 🔴 운영 복제 금지    🟢 CTO 가능
⑦ Preview 에서 외부 채널 API 차단/mock                       🔴 **설계 필요**(지금 키가 들어 있다)
⑧ Preview 접근(302) 해소                                    🔴 CPO·사용자 결정
```

### 🟡 CTO 가 할 수 없는 일 — 구체적으로

```
① Supabase 프로젝트 생성          계정·조직 권한 없음(CTO 가 가진 것은 운영 `DATABASE_URL` 하나)
② Vercel 환경변수 추가            CLI 토큰을 읽을 수 없다 ⟹ `vercel env add` 를 쓸 수 없다
③ Deployment Protection 조정      같은 이유 · 🔴 그리고 약화 방향이라 제안하지 않는다
④ Docker 설치                     사용자 머신 설정
⟹ 🔴 격리 환경은 **CTO 단독으로 만들 수 없다.** 위 넷은 사용자/CEO 조치다
```

---

## ④ Preview Runtime 검증 가능 여부 (1-C)

### 시나리오 표 — 🟡 **현재 Production 에서 측정**(Preview 는 302 로 측정 불가)

| 시나리오 | 경로 | 결과 | 정상/오류 판정 |
|---|---|---|---|
| 랜딩 | `/` | **200** `text/html` | 🟢 정상 |
| 로그인 화면 | `/login` | **200** `text/html` | 🟢 정상 |
| 보호 페이지 | `/today` | **307** → `/login?next=%2Ftoday` | 🟢 **앱 미들웨어**(`proxy.ts` · Next 16) |
| 로그인 후 보호 페이지 | — | 🔴 **측정 불가** | 자격증명이 CTO 에게 없다(로그인은 사용자 몫) |
| 상품 조회 | `GET /api/snapshots` | **401** `{"ok":false,"error":"로그인이 필요합니다."}` | 🟢 정상 인증 오류 |
| 국내 가격 집계 | `GET /api/price-history/[snapshotId]` | **401**(같은 본문) | 🟢 정상 인증 오류 |
| 인증 없는 API | `POST/GET /api/price-history/check` | **401**(같은 본문) | 🟢 정상 인증 오류 |
| **없는 API** | `/api/zzz-not-a-route-9x8y7z` | 🔴 **401 · 본문이 «완전히 같다»** | 🔴 **구분 불가** |
| **없는 페이지** | `/zzz-not-a-page-9x8y7z` | 🔴 **307 → 로그인**(보호 페이지와 같다) | 🔴 **구분 불가** |

```
🔴🔴 **CPO 가 요구한 마지막 두 시나리오는 «인증 전에는 구분할 수 없다».**
   `proxy.ts` 가 라우팅 «앞» 에서 전부 막기 때문이고, 실측으로 확인했다
   (`/api/price-history/aaa/bbb/ccc` 도 401). ⟹ 메모 「401 은 route 존재 증거가 아니다」가
   **없는 경로로 직접 재확인** 됐다.
🟢 그래서 그 두 시나리오는 **로그인이 되는 환경에서만** 측정된다 ⟹ 🔵 **격리 Preview 환경이
   필요한 구체적 이유가 하나 더 생겼다**(CPO 목표와 같은 방향).
🔴 「API 및 DB 연결 검증」은 Production 에서도 **로그인 없이는 불가** 다 — 401 까지만 보인다.
```

---

## ⑤ PR #9 Merge 게이트 판정 — 🔴 **보류(변동 없음)**

| 게이트 | 결과 |
|---|---|
| 최신 HEAD | 🟢 `0d6d4c9f`(변동 없음) |
| 필수 CI | 🟢 통과(failing 0) |
| 잔여 `sprint3-gate` 3건 문서화 | 🟢 v6 ③ + 아래 ⑫-b |
| **Preview Runtime 검증 환경** | 🔴 **마련되지 않았다**(③ ①~⑥ 미충족 + 접근 302) |
| Merge 방식 | 🟡 결정만 기록 — **merge commit 또는 rebase**(squash 금지 · PR #10 종속) |
| 롤백 | 🟢 merge commit 단일 revert |

🔴 v7 PART 1-D 그대로 — 「검증 환경이 마련되지 않으면 Merge 를 보류한다 ·
**Production 을 사전 테스트 환경으로 사용하지 않는다**」. 그래서 v6 에서 제시했던
「⒞ Production 을 검증 환경으로」 안은 **CPO 가 기각했고 다시 제안하지 않는다.**

---

## ⑥ Merge / 배포 여부 — 🔴 **둘 다 실행하지 않았다** (Merge 0 · 배포 0 · deployment ID 없음)

---

## ⑦ `DomesticProductLink` 실제 schema (2-A)

```
029  id · snapshot_id · source_id · external_product_id · external_url ·
     matched_brand · matched_title · matched_model_name · matched_color ·
     match_type(check 4값) · match_confidence · match_reasons text[] ·
     verified · verified_at · status(check 3값) · created_at · updated_at ·
     unique (snapshot_id, source_id) · RLS 활성
030  + match_truth (check 6값 · nullable · **backfill 없음**)
055  + cross_seller_verdict (check 5값 · 🔴 주석: 「어떤 판정/가격 계산에도 입력으로 쓰이지 않는다」)
056  + vision_model · vision_prompt_version · vision_media_resolution · vision_score(0~100) ·
       vision_reason · vision_image_refs text[] · vision_checked_at
🔴 **근거축(`crossSellerAxes`) 칸은 없다.**
운영 DB = **PostgreSQL 17.6**(`server_version_num=170006` · 읽기 전용 실측)
```

owner 전수(생성·upsert·수정·조회·집계·근거축 생성/전달·셀러 확정 저장)는
[V7-PART2-PERSISTENT-PROVENANCE-DESIGN.md](./V7-PART2-PERSISTENT-PROVENANCE-DESIGN.md) **2-A** 표에 있다.

---

## ⑧ 집계 근거축 설계 (2-B ①)

`aggregation_basis text` · nullable · check 5값 — 🔴 **새 어휘 0**(운영 owner `DomesticAggregationBasis` 그대로).

| D1 근거 | 저장 값 | 집계 |
|---|---|---|
| 브랜드+품번 | `CODE_CONFIRMED` | 🟢 포함 |
| 브랜드+품번+상품명 | `CODE_CONFIRMED` | 🟢 포함 |
| 브랜드+상품명 | `NAME_ONLY` | 🔴 제외 |
| 셀러 확정 | `SELLER_CONFIRMED` | 🟢 포함 |
| 셀러가 다름으로 확정 | `SELLER_DIFFERENT` | 🔴 제외 |
| 근거 없음 | `NOT_SAME` | 🔴 제외 |
| **미확인·불명** | **`null`** | 🔴 **보수적 제외** |

🔴 **CPO 표 1행과 3행이 한 값으로 합쳐진다** — 자격 결과가 동일하고, 값을 더하면 **같은 결정을
가리키는 두 번째 어휘**가 된다(§4-D 금지). 🟡 보고용 분리를 원하면 **세 번째 칸(발화 축 `text[]`)**
이고 **CPO 선택** 이다 — CTO 가 임의로 넣지 않았다.
🔴 `null` 과 `NOT_SAME` 을 합치지 않는다(「본 적 없음」 ↔ 「보고 근거 없음」 · 055 선례).

## ⑨ 근거 출처 설계 (2-B ②)

`aggregation_basis_source text` · nullable · check 4값.

| 값 | 뜻 | 실제 출처 |
|---|---|---|
| `JUDGEMENT_EVIDENCE` | 판정기 근거축·식별자 | `crossSellerAxes`(match.ts:677) · `matchTruth` |
| `JUDGEMENT_AUTO_CONFIRM` | 🔴 **엔진 자동 확정** | `decideCandidateEvidence` → `auto_confirm` → `verified=true` |
| `SELLER_REVIEW` | 사람이 화면에서 확정 | `updateDomesticProductLink`(「사람 확인: 」) · `candidate_reviews.human_verdict` |
| `UNRESOLVED` | 출처를 특정할 수 없다 | 복원 불가 |
| `null` | 본 적이 없다 | 기존 행 |

### 🔴🔴 이 축이 필요한 이유 — **내 v6 보고의 오류를 정정한다**

운영 6 모양을 자격 owner 에 **직접 넣어 실행** 한 결과(일회성 확인 · 코드 변경 0 · 복구 바이트 동일):

```
STRONG_IDENTIFIER / verified=true → **SELLER_CONFIRMED**  (v6 보고는 `CODE_CONFIRMED` 라 적었다 — 틀렸다)
EXACT_IDENTIFIER  / verified=true → **SELLER_CONFIRMED**
null / verified=true              → SELLER_CONFIRMED
TEXT_CONFIRMED / false            → NAME_ONLY     ·  null / false → NOT_SAME  ·  SIMILAR / false → NOT_SAME
```

```
원인  `resolveDomesticAggregationBasis` 가 `verified === true` 를 **matchTruth 보다 먼저** 본다
🟢 자격 «결과» 는 바뀌지 않는다(두 값 다 통과) ⟹ **213 → 유효 194 · 제외 19 그대로**
🔴🔴 그런데 **이름이 사실과 다르다** — `verified = true` 는 **엔진** 이 켠다
      (`decision === "auto_confirm"` · `toDomesticMatchType` 의 `autoVerified`)
      ⟹ 운영 식별자 행 **54/54 가 verified=true** 인 이유가 그것이다(사람이 54건을 누른 게 아니다)
🔴 사람과 엔진을 가르는 **유일한 근거** 는 `match_reasons` 의 「사람 확인: 」 표식이고 그것은
   **문자열** 이라 CPO 가 근거 재해석을 금지했다 ⟹ 🔵 **출처 축이 정확히 이 구멍을 메운다**
🔴 그리고 그 때문에 **`CODE_CONFIRMED` 가 운영 영속 축에서 한 번도 산출되지 않는다** —
   실효 어휘가 세 값이고 그 첫 값이 사실을 잘못 말한다
🟡 권고(승인 뒤) — 해석기 우선순위를 **「근거 먼저, 사람 나중」** 으로 + 출처를 따로 적는다.
   🟢 자격 결과는 **한 건도 바뀌지 않는다** — 표시·보고만 정확해진다
```

---

## ⑩ 기존 데이터 호환성 (2-C)

```
🟢 기존 90행 → 두 칸 **null**(PGlite B-3 가 단언) · backfill **0** · 소급 변경 **0**
🟢 읽기 폴백 — `l.aggregationBasis ?? resolveDomesticAggregationBasis({matchTruth, verified})`
   ⟹ 🔴 **기존 행의 동작이 한 글자도 바뀌지 않는다**
🟢 새 데이터부터 채워진다(030 선례 — 재검색이 그 행을 갱신할 때 자연히)
🔴 unknown(`null`)은 **보수적 제외** · 🔴 복원은 **불가**(자격이 갈리는 12건 중 코드 칸 2건)
🔴 판정과 자격은 분리 유지 — `match_truth`·`verified`·`priceTierFromLink` **입력·산출 불변**
```

## ⑪ migration 초안 및 rollback (2-D) — 🟢 **격리 Postgres 검증 15/15 통과 · 실행 0**

```
초안      docs/project-management/reports/V7-MIGRATION-084-DRAFT.sql
되돌리기   docs/project-management/reports/V7-MIGRATION-084-ROLLBACK.sql
검증기     scripts/v7-migration-084-prevalidate.mjs   (PGlite · 네트워크 0 · Docker 0 · 운영 연결 0)
적용 위치   승인 시 `migrations_manual/084_domestic_product_links_aggregation_basis.sql`
            (083 이 마지막 · 084 비어 있다 · 🔴 **사람이 손으로 적용**)
```

| 검사 | 결과 |
|---|---|
| A-1 초안에 `update`/`delete`/`insert`/`drop` **없음** | 🟢 |
| A-2 운영 실측 6 모양 **90행** 심기 | 🟢 |
| B-1 적용 오류 0 · B-2 칸 둘 **nullable text** | 🟢 |
| **B-3 backfill 0 — 90행 전부 `null` 유지** | 🟢 |
| C-1~C-4 합법 5값·4출처 통과 · **어휘 밖 값 둘 다 거부** | 🟢 |
| D-1~D-3 **두 번 적용** 해도 오류 0 · 칸 2 · 제약 2 | 🟢 |
| E-1 검증 질의 V1~V4 전부 동작 | 🟢 |
| F-1 되돌리기가 칸·제약만 떼고 **90행 보존** · F-2 멱등 | 🟢 |

```
nullable/default   둘 다 nullable · **default 없음**(🔴 default 를 주면 그 순간이 backfill 이다)
index              **추가하지 않는다** — 이 칸으로 거르는 질의가 없다(스냅샷 인덱스로 먼저 좁힌다)
lock·impact        `ADD COLUMN`(default 없음)은 메타데이터 변경 · `ADD CONSTRAINT CHECK` 는 검증 스캔 ·
                   🟢 **전수 90행** 이라 사실상 즉시(🔴 수만 행이면 `NOT VALID`→`VALIDATE` 분리 권고 자리)
쓰기 경로 변경      **1곳** — upsert 입력 optional 2칸 + `:2625` 에서 **이미 만든 basis** 전달
읽기 경로 변경      **1곳** — `market-intelligence.ts:381` 폴백 한 줄
🔴 증명 안 된 것    운영 **PG 17.6** ↔ PGlite **19.0** 버전 차이 · 운영 규모 lock 시간 ·
                   Supabase 고유 설정(풀러·역할·소유권)
```

## ⑫ 테스트 계획 (PART 3)

CPO 필수 13건 중 **3건은 이미 있다**(D1 9케이스 · 유효 0건 · 유효 1건 — 현재 S2-1 계약 31건 안).
🔴 **재구현하지 않는다.** 신규는 **10건**이고 변이는 **8종** 이다 — 전문은 설계 문서 **PART 3** 표.

```
신규 10  출처 누락 → 자격 없음 · unknown 기존 링크 · null 폴백 배선 · 신규 저장(undefined 면 칸 제외) ·
         영속화 후 재조회 · 중복 링크(행 불변) · **일시 ↔ 영속 자격 일치**(owner 하나) ·
         셀러 확정 뒤 자격 변경(🔴 엔진 자동확정과 구분) · 판정↔자격 독립 · 유효 2건 이상(`BAND`)
변이 8   저장 칸 무시 · 폴백 제거 · null 을 포함으로 · `NAME_ONLY` 자격 부여 · 출처 없이 자격 ·
         migration 에 backfill 추가 · 엔진 자동확정을 `SELLER_REVIEW` 로 적기 · tier 에 새 칸 입력
```

### ⑫-b `sprint3-gate` 3건 — CPO 지시대로 **성격을 분리해 기록한다**

```
파일    `sprint3-gate-gt-precision.test.ts` (32 tests | **3 failed**)
성격    🔵 **제품 정책 계약이 아니다** — 「측정 산출물의 숫자」를 단언한다
        (운영 함수를 호출하지 않는다 · 운영 경로에 영향 0)
        ⟹ **사용자 로컬 개발 산출물(미커밋 트리)의 계약** 이다
근거    격리 worktree 둘(origin/main · PR HEAD)에서 **산출기를 재실행** 해 둘 다 `V1.fp = 5`
        (테스트 기대 **3**). 사용자 트리 둘만 `3/2/33` 을 들고 있다
조치    🔴 삭제·skip·기대값 변경·보호 artifact 교체 **0** · 사용자 작업 커밋 **0**
```

### 검증 수치 (v7 커밋 기준 · 비파괴 러너)

```
S2-1 계약        31 passed / 31 (🔴 v7 에서 **계약을 늘리지 않았다** — 설계만 했다)
typecheck        **0 errors**
전수 회귀        **1 failed file · 3 failed tests** / 948 passed files · **11,785 passed** ·
                 177 files / 305 tests skipped (러너 exit 1 — vitest 종료코드 보존)
실패 파일        `sprint3-gate-gt-precision.test.ts` (32 tests | 3 failed) — 🔴 위 ⑫-b 그 3건
산출물           회귀가 다시 쓴 artifact **복원 완료 — 변경 0**
🟢 v6 와 **같은 숫자** 다 = v7 이 운영 코드·계약을 건드리지 않았다는 증거
격리 검증        084 초안 **15/15** · 부트스트랩 재생 **70/83**(뿌리 원인 1건 · 우리 SQL 오류 0)
```

## ⑬ 사용자 worktree 및 보호 artifact 검증

```
보호 artifact   작업 전 **29/29** → 작업 후 **29/29**(해시·바이트) · changed 0 · missing 0
사용자 MAIN     204 → **204**        사용자 wtr7  219 → **219**
stash           1건 그대로 · 🟢 `git stash` 사용 **0**
worktree        7 → 7 (v7 에서 생성 0 · 임시 worktree 0)
🔴 MAIN 은 **읽기 전용** — `.vercel/project.json` 읽기 · `packages/database/.env` 로
   **읽기 전용 DB 세션**(cwd 만 그쪽 · 쓰기는 scratchpad)
```

## ⑭ DB · migration · 외부 호출 · secret 변경 여부

```
DB 쓰기       **0** — 세션 read only 고정 · 질의마다 재확인 · **COMMIT 을 보내지 않는다**(항상 ROLLBACK)
              v7 의 운영 DB 질의는 **`select version()` 한 건** 뿐이다
migration     작성 **초안만** · 적용 **0** · schema **0** · backfill **0**
외부 호출      Vercel CLI 읽기(whoami · project ls/inspect · env ls **이름만**) ·
              HTTP GET **7**(Production 7 · Preview 0 — v6 에서 이미 측정) ·
              npm install 2건(**scratchpad 안** · `pg` · `@electric-sql/pglite`)
              🔴 쓰기·결제·AI·검색 provider 호출 **0**
secret        읽기 **0** · 출력 **0** · 복제 **0** · Preview 에 주입 **0**
              (측정기에 연결문자열 스크러버 내장 · 토큰은 애초에 접근 불가)
stash         변경 **0**
```

## ⑮ 세 공정률 — **전부 갱신 없음**(🔴 세 완료 조건을 갈라 적는다)

| 지표 | v6 | v7 | 갱신하지 않은 이유 |
|---|---:|---:|---|
| 전략 단계 | 45.2% | **45.2%** | 🔴 영속 근거축은 **설계까지** 다 — 구현·적용 0 |
| Production 반영 | 53.2% | **53.2%** | 🔴 Merge 0 · 배포 0 (**Preview Build 통과는 여기에 들어가지 않는다**) |
| 운영 검증 | 22.7% | **22.7%** | 🔴 Production Runtime 시나리오는 **인증 전 구간만** 측정됐다(로그인 뒤 0) |

### 🟡 CPO 결정 대기 4건

```
1 **격리 Preview 환경** — ① Supabase 프로젝트 생성(사용자/CEO) ② Vercel Preview 환경변수 추가
  ③ Preview 에서 외부 채널 API 를 끄는 방식 ④ Preview 접근(302) 해소 방식
  🔴 넷 다 **CTO 권한 밖** 이고, ①②④ 는 사용자 조치다
2 **084 migration 적용 승인** — 초안·되돌리기·검증기 준비 완료(격리 15/15)
3 **자격 해석기 우선순위 정정 승인** — 「근거 먼저, 사람 나중」 + 출처 분리(🟢 자격 결과 불변)
4 **`CODE_CONFIRMED` ↔ `CODE_AND_NAME_CONFIRMED` 분리 여부** — 보고용 분리를 원하면 세 번째 칸
```
