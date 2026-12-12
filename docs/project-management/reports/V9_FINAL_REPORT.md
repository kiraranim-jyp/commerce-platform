# V9 최종 보고 — 외부 API 차단 확정 · D1 영속 자격 격리 검증 · 084 독립 통합

> 🔴 **검증하지 않은 기능을 완료로 보고하지 않는다**(CPO 금지). PART 2·3·4 는 **미완료** 이고
> 차단 사유가 「사용자 외부 계정 작업 선행」임을 그대로 적는다.
> 🔴 등급을 섞지 않는다 — 격리 PG PASS ≠ Preview Runtime PASS ≠ Production PASS.

---

## 1. 전체 진행 요약

```
🟢 PART 0  기준선·보호 상태 재확인                      완료
🟢 PART 1  외부 API 차단 **확정**(로컬·CI 기본 거부)      완료
🔴 PART 2  격리 Preview DB 구축                         **미완료** — 사용자 선행 작업 대기
🔴 PART 3  Preview Runtime E2E (DB · Auth)              **미완료** — PART 2 선행
🔴 PART 4  실제 상품 데이터 안전성(Preview)               **미완료** — PART 2 선행
🟢 PART 5  D1 영속 자격 — **격리 PG 17.6 에서 17/17**     완료(격리 축)
🟢 PART 6  Migration 084 독립 검토 9항                   완료
🟢 PART 7  PR 순서 — #11 **통합** · #9 보류 · #10 의존    완료
🟡 PART 8  Typecheck·Build·회귀·해시·차단 검증            완료(Runtime E2E 만 공란)
```

🔴🔴 **이번 WU 로 바뀐 «제품 안전» 은 하나다** — 외부 호출 기본 거부가 **Preview 뿐 아니라
로컬·CI 까지** 확장됐다. 그 전에는 로컬에서 환경변수 하나로 실제 상품 등록이 가능했다.

---

## 2. 실제 저장소 및 branch

```
repo root   C:/wta3  (git worktree · 사용자 MAIN 체크아웃과 **다른** 트리)
branch      s2-1-domestic-aggregation
base        origin/main 대비 ahead(V9 커밋 포함) · behind 0
worktree 7  MAIN(uird-deploy-01) · wta3 · wta3base · wtdep · wtint · wtkids · wtr7
```

---

## 3. V8 기준선 대비 변경

```
🔵 정책   `external-call-policy.ts` — **기본 거부를 모든 환경으로** 확장(CPO 결정 ②)
          · V8: Vercel preview/development 만 거부 · 로컬·CI 는 **정책 비활성**
          · V9: 로컬·CI·Preview **전부 거부** · Production 만 기본 허용
          · `PREVIEW_BLOCK_EXTERNAL_CALLS` **제거**(기본 거부가 되어 불필요)
🔵 보호   커머스 쓰기는 **공유 환경에서 플래그로도 열리지 않는다**(CI·Vercel 배포)
🔵 경계   Gemini 호출 «모양» 을 재는 테스트가 **그 실행에만** opt-in 을 선언
🔵 검증   `scripts/v9-persistent-provenance-pg176.mts` — 네 출처를 **운영 함수로** 만들어
          격리 PG 에 저장·재조회·자격 판정(복제식 0)
🔴 MI 판정·threshold·8축·가격 집계 규칙 **변경 0** · DB 적용 **0**
```

---

## 4. PART별 완료 결과

### PART 1 — 외부 API 차단 정책 확정 🟢

```
기본 거부   로컬 · CI · Preview  (세 종류: COMMERCE_API · APIFY · GEMINI)
기본 허용   Production 배포만(`VERCEL_ENV === "production"`)
측정 opt-in ALLOW_EXTERNAL_APIFY=1 / ALLOW_EXTERNAL_GEMINI=1 — 어디서든 **실행 단위** 로
커머스 보호 ALLOW_EXTERNAL_COMMERCE_API=1 **그리고** CI 아님 **그리고** Vercel 배포 아님
            🔴 즉 **개발자 기계에서만** 열린다 — 공유 환경에서 열리면 실제 상품이
               바뀌는 사고가 「환경변수 하나」가 된다
```

🔴🔴 **CPO 가 경고한 「무조건 예외」를 만들지 않았다 — 그리고 영향 범위를 내가 과소평가했다**:
```
1차  기본 거부로 전환 ⟹ Gemini 경로 테스트 **5건 FAIL**(p54c-google-discovery)
     🟢 그 describe 둘에 *그 실행에만* `ALLOW_EXTERNAL_GEMINI=1` 선언 → 복구
2차  🔴 **전수 회귀가 더 찾았다 — 12 failed / 3 파일** 이었다.
     내가 고른 표적 실행(web-search·vision·google·coupang·naver·lotteon)에
     **두 파일이 없었다** ⟹ 「표적 통과」를 「전수 통과」로 읽으면 안 된다는 자리다.
     추가 경계  `mi-p0-02-whitelist.test.ts`(5) · `mi-gemini-005-negative.test.ts`(4)
🟢 최종 — 측정 경계를 선언한 파일 **셋** · 정책 완화 **0** · 기대값 변경 **0** ·
   skip·삭제 **0**(세 파일 모두 스텁된 fetch 로 «모양» 만 재는 테스트다)
```

🟢 그리고 **전역 허용이 생기는 길을 계약으로 막았다**(D-1·D-2) — 저장소 전체를 훑어
`ALLOW_EXTERNAL_` 을 쓰는 파일이 **선언된 다섯뿐**(정책 owner + 이 계약 + 측정 경계 셋)임을
단언하고, vitest 설정이 그것을 켜지 않는지도 본다.
🔴 공용 setup 이나 config 에서 켜면 「외부 호출 0」 증명이 무의미해진다 — 그 구멍을 잠근다.

### PART 5 — D1 영속 자격 🟢 **격리 PG 17.6 · 17/17**

🔴 **복제식 0** — (basis, source)는 운영 `resolveDomesticAggregationProvenance` 산출 그대로다.

| # | 항목 | 결과 |
|---|---|---|
| S-0 | bootstrap(Prisma init + manual 83) | 🟢 **83/83 · 실패 0** |
| S-1 | 084 적용 | 🟢 |
| S-2 | 기존 90행 근거축 전건 **null** | 🟢 backfill 0 |
| P5-1 | **JUDGEMENT_EVIDENCE** — 식별자 근거가 `verified` 를 **이긴다** | 🟢 CODE_CONFIRMED |
| P5-2 | **JUDGEMENT_AUTO_CONFIRM** — `verified` 단독 | 🟢 사람으로 적지 않는다 |
| P5-3 | **SELLER_REVIEW** — 실제 사람 확인 행위만 | 🟢 |
| P5-4 | **UNRESOLVED** — 볼 것이 아예 없었다 | 🟢 NOT_SAME |
| P5-5 | NAME_ONLY(상품명만) | 🟢 |
| P5-6 | 저장 → 재조회가 운영 산출과 동일 | 🟢 5/5 |
| P5-7 | NAME_ONLY·NOT_SAME 이 **자격에서 빠진다** | 🟢 자격 3 |
| P5-8 | `verified` 단독이 SELLER_REVIEW 로 저장되지 않았다 | 🟢 |
| P5-9 | 사람 확인 행은 SELLER_REVIEW **하나뿐** | 🟢 |
| P5-10 | null 폴백이 기존 90행 전건에서 값을 만든다 | 🟢 |
| P5-11 | 폴백 자격 수가 **V8 측정과 같다** | 🟢 **58/90**(31+23+4) |
| P5-12 | transient ↔ persistent 같은 basis | 🟢 |
| P5-13 | 판정 칸 변경 0 | 🟢 어긋난 행 0 |
| P5-14 | `match_truth` 분포 그대로 | 🟢 |

🔴 **그래도 Preview 검증이 아니다** — CPO 지적대로 「자격 결과 불변」은 「기존 가격 집계가
모두 정확하다」가 아니다. 실제 Supabase 저장·재조회·집계는 **PART 3 에서만** 닫힌다.

### PART 6 — Migration 084 독립 검토 🟢 9항

```
① diff 1 파일 · +68/-0  ② base main  ③ migration SQL 하나(코드·테스트 0)
④ 두 칸 모두 **nullable text**  ⑤ default **없음**
⑥ DML 0(update·insert·delete·truncate·merge) ⟹ 기존 90행 보존
⑦ rollback 가능 — 격리 PG 에서 **실제로 되돌려** 90행 보존 확인
⑧ 중복 적용 안전 — `add column if not exists` + `pg_constraint` 가드
⑨ 🔴🔴 **자동 적용 경로 0** — `.github/workflows` 없음 · package script 에
   `migrations_manual` 참조 **0** ⟹ **머지가 운영 schema 를 바꾸지 않는다**
```

### PART 7 — PR 순서 🟢

```
#9  🔴 **Merge 보류 유지** — Preview Runtime 미검증(PART 3 선행)
#10 🔴 **의존 유지** — base `rodm-01-readonly-measurement` 그대로 · base 변경 0
#11 🟢 **통합 완료**(main 에 머지) — 🔴 Production migration 실행 **0**
```

🟢 머지 전에 확인한 것 — `origin/main`(1e0ada70)이 **이미 Vercel=success** 다.
⟹ 이 머지가 **미배포 커밋을 풀지 않는다**. 추가되는 것은 SQL 파일 하나이고 빌드 산출물에
들어가지 않으므로 **앱 동작 변화 0** 이다.

---

## 5. Preview DB 증거 🔴 **없다 — 미완료**

```
🔴 격리 Supabase 프로젝트가 **아직 없다.** 그래서 Preview 에는 여전히
   NEXT_PUBLIC_SUPABASE_URL · ANON_KEY · SERVICE_ROLE_KEY · ADMIN_* 가 **없다**(v7 실측).
🔴 **Production 자격증명으로 대체하지 않았다**(CPO 금지) ⟹ 증거가 0 인 것이 정상이다.
🟢 필요한 사용자 작업 다섯 단계 + CTO 후속 다섯 단계는
   `docs/project-management/reports/V8-PART2-ISOLATED-PREVIEW-DB.md` 에 있다.
🟢 그 문서의 **schema 세우는 순서는 추측이 아니다** — 격리 PG 17.6 에서 **83/83** 으로
   두 번(V8·V9) 재현했다.
```

## 6. Authentication 증거 🔴 **없다 — 미완료**

```
🔴 Preview 는 Vercel Authentication(SSO) 뒤에 있고 CTO 는 그 토큰을 읽을 수 없다(v7 확정).
🔴 Preview 전용 ADMIN 자격증명도 아직 없다 ⟹ 로그인·세션·API 인증을 **잴 수 없다**.
🔴 **Deployment Protection 을 해제하지 않았다**(CPO 금지 · 그 요청도 하지 않는다).
🟡 접근 경로 선택지 둘은 PART 2 문서 ⑤에 적혀 있다(Protection Bypass 토큰 ↔ 사용자 직접 확인).
```

## 7. Runtime E2E 결과 🔴 **미완료**

```
A. DB    ⚪ 전부 미측정(연결·083 상태·084 상태·저장·재조회·집계·null provenance)
B. Auth  ⚪ 전부 미측정(로그인·보호 페이지·API 인증·세션·비인증 차단)
🔴 CPO 기준대로 **둘 다 성공해야** 통과이므로 현재는 **통과 아님** 이다.
🔴 그래서 PR #9 Merge 와 Production 배포는 **계속 보류** 다.
🟢 대신 같은 질문 중 **DB 축의 상당부를 격리 PG 에서** 닫아 뒀다(PART 5 · 17/17) —
   🔴 그것을 Preview Runtime PASS 로 적지 않는다.
```

## 8. 외부 API 차단 결과 🟢

```
계약        `v8-external-call-policy.test.ts` — 실행 **30**(정책 13 · 배선 8 · 행동 6 · 전역금지 2 ·
            🔴 D-1 은 저장소 전체를 **스캔** 한다 — 새 파일이 플래그를 켜면 FAIL)
일반 테스트  🟢 전수 회귀가 **기본 거부 상태로** 통과한다(아래 §15) ⟹ 일반 테스트 외부 호출 0
CI          🟢 `CI` 가 세워지면 세 종류 전부 거부(A-5) · 커머스는 플래그로도 안 열림(A-6b)
opt-in 없음  🟢 직접 연결 우회 0 — 차단은 **던진다**(`undefined` 금지 · A-9)
라이브 측정  🟢 종류별 플래그로만 · 🔴 전역 허용 금지를 계약이 스캔으로 잠근다(D-1)
커머스 쓰기  🟢 별도 보호 — 공유 환경(CI·Vercel)에서는 opt-in 불가(A-6b)
실제 호출    🔴 **0** — 이 WU 에서 외부 커머스·Apify·Gemini 실호출 **없다**
```

## 9. D1 영속 자격 검증 🟢

§4 PART 5 표 그대로(17/17). 🔴 `verified=true` 단독은 **JUDGEMENT_AUTO_CONFIRM** 이고
**SELLER_REVIEW 가 아니다** — 저장된 행에서 확인했다. threshold·8축 **변경 0**.

## 10. Migration 084 상태

```
🟢 파일     `packages/database/prisma/migrations_manual/084_...sql` — **main 에 있다**(PR #11 머지)
🔴 적용     **운영 DB 에 적용되지 않았다** · 적용 경로 자체가 **수동** 이다(러너 0)
🔴 결정     Production 적용은 **보류**(CPO 결정 ③ — Preview Runtime 검증 이후)
🟢 검증     격리 PG 17.6 에서 V8 21/21 · V9 17/17(저장·재조회·자격·폴백 포함)
```

## 11~13. PR 상태

| PR | base ← head | 상태 | 결정 |
|---|---|---|---|
| **#9** | main ← rodm-01-readonly-measurement | open · checks passed | 🔴 **Merge 보류**(Runtime 미검증) |
| **#10** | rodm-01-readonly-measurement ← s2-1-domestic-aggregation | open | 🔴 **의존 유지** · base 변경 0 |
| **#11** | main ← migration/084-aggregation-basis | 🟢 **merged**(`eb87ef98`) | 🔴 Production migration 미실행 |

🟢 머지 **뒤** 확인 — `origin/main eb87ef98` **Vercel=success**.
🔴 그런데 그것을 「084 가 운영에 적용됐다」로 읽지 않는다 — 배포된 것은 **앱** 이고,
   그 SQL 은 빌드 산출물에 들어가지 않으며 적용 경로는 **수동** 이다(러너 0).

## 14~16. Build · 전수 회귀 · 보호 artifact

```
14 Build       apps/admin `npm run build` **exit 0**(라우트 생성 · Proxy(Middleware) 정상)
15 전수 회귀   `node scripts/regression-safe.mjs`
               **Test Files 1 failed | 950 passed | 177 skipped (1128)**
               **Tests      3 failed | 11829 passed | 305 skipped (12137)**
               🟢 **V8 기준선과 같은 3건** 으로 돌아왔다 — 기본 거부 전환이 남긴 실패 **0**
               🔴 그 3건은 `sprint3-gate-gt-precision.test.ts` 하나이고 CPO 분류대로
                  「운영 기능 회귀 미확인 · 기존 계약/산출물 불일치 잔여」로 **기록** 한다
                  (🔴 삭제·skip·기대값 변경 **0** · 완료 숫자에서 감추지 않는다)
               🟢🟢 그리고 이 통과가 **PART 1 의 증거** 다 — 전수가 **기본 거부 상태로**
                  돌았으므로 「일반 테스트 외부 호출 0 · CI 외부 호출 0」이 성립한다
16 해시        보호 artifact **29/29 일치**(불일치 0 · 이번 실행이 36건을 다시 썼고 전부 복원)
   typecheck   admin **0** · shared **0** · image **0** · crawler **5 = 기준선**(변동 0)
```

---

## 17. 사용자 worktree 및 stash 보존

```
MAIN 체크아웃   204 변경 · branch uird-deploy-01 · stash **1**   🟢 그대로
wtr7            219 변경                                        🟢 그대로
🔴 `git stash` 사용 0 · 사용자 미커밋 변경 수정 0 · 보호 artifact 변경 0
```

## 18. DB · migration · 외부 API 실행 여부

```
운영 DB 연결        **0**            운영 schema 변경        **0**
운영 migration 실행 **0**            운영 데이터 backfill    **0**
격리 PG 17.6        🟢 사용(루프백 가드 · 데이터는 합성 90행 + 벡터 5)
외부 커머스 API     **0**            Apify·Gemini 실호출     **0**
실제 상품 등록·수정 **0**
```

## 19. 다음 Production 배포 계획

```
① 🔴 **사용자 작업** — 격리 Supabase 프로젝트 · Preview 전용 Auth 계정 ·
   Preview 환경변수 · (CTO 검증용) Protection Bypass 토큰 또는 사용자 직접 확인
      ⟹ 이것 없이는 PART 3·4 가 **구조적으로** 불가능하다
② CTO — 격리 DB bootstrap(083까지) → 연결·로그인 검증 → Runtime E2E(DB+Auth)
③ CTO — Preview 에서 테스트 상품으로 검색~저장~집계(🔴 실등록·외부 판매처 호출 0)
④ CPO — Runtime 통과 확인 후 **PR #9 Merge 승인** → 그 다음 #10
⑤ CPO — 그때 **084 Production 적용** 여부를 별도로 결정(지금은 보류)
🔴 ①이 열리기 전에는 CTO 가 Preview Runtime 을 「완료」로 적지 않는다.
```
