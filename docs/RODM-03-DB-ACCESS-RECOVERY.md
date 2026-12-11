# RODM-03 — 기존 DB 연결 환경 복구 조사 (2026-12-11)

> 🔴 **운영 DB 접속 0 · SELECT 0 · 역할 0 · GRANT 0 · 정책 0 · migration 0 · 배포 0.**
> 🔴 **대표님 worktree 파일을 읽지 않았다** · 자격증명 출력·복사·전달 **0** ·
> 대표님에게 `.env` 복사나 PowerShell 실행을 **요구하지 않는다**(앞선 요청을 철회한다).
> 🟢 검증은 전부 ⒜ 레포에 커밋된 파일 ⒝ CTO worktree ⒞ 격리 PGlite 로 했다.

---

## A. 과거 실제 DB 접속 방식과 실행 환경 — **확정됐다**

🟢 레포에 **커밋된 DB 스크립트가 92개** 있다(`packages/database/scripts/*.mjs`).
그중 **83개가 Prisma Client** 를 쓰고 **81개가 `new PrismaClient()`**(인자 없음)다.

```
문서화된 실행 패턴 (스크립트 머리 주석에 그대로 적혀 있다)
   cd packages/database
   node --env-file=.env scripts/<name>.mjs
      → Node 의 --env-file 이 **packages/database/.env** 를 읽어 process.env 를 채운다
      → new PrismaClient() 가 process.env.DATABASE_URL 을 집는다
예외 2건 — DIRECT_URL 을 명시(`wu-131-apply-079.mjs` · `wu-131-import-gt.mjs`)
접속 role (과거 실측 기록 · docs/HANDOFF-SUPABASE-GRANT-01.md)
   current_user = **postgres** (superuser)
```

🔴 **쓰기도 실제로 했다** — `083-apply.mjs` 는 주석에 「이 스크립트는 **COMMIT** 한다」고
적고 `$executeRawUnsafe` 로 migration 을 적용한다. ⟹ 과거 접속은 읽기 전용이 아니었다.

### 🔴🔴 그리고 과거의 「READ ONLY」는 **전부 주석이다**
```
`READ ONLY` 문자열 16건 — 전부 **문서 문구**
실제 `SET TRANSACTION READ ONLY` / `default_transaction_read_only` = **0건**
⟹ 읽기 전용 보장은 **「쓰기 문장을 안 쓴다」는 규율** 하나였고, 연결은 쓰기 가능했다
⟹ 🟢 CPO 가 금지한 「postgres 를 읽기 전용으로 간주하는 설계」가 **실재했다**
```

---

## B. 현재 재사용 가능한 연결 경로 — **코드는 다 있고 자격증명 하나만 없다**

| 필요한 것 | 내 격리 worktree(`C:\wta3`) |
|---|---|
| 측정 SQL(14 질의) | 🟢 있다 (`docs/rodm-01-domestic-measurement.sql`) |
| 실행기 | 🟢 있다 (`scripts/rodm-02-run-measurement.mjs`) |
| 커밋된 DB 스크립트 92개 | 🟢 있다 |
| `@prisma/client` | 🟢 있다 (`packages/database/node_modules/@prisma/client`) |
| `prisma/schema.prisma` | 🟢 있다 |
| 생성된 클라이언트(`.prisma`) | 🔴 없다 — `prisma generate` 1회 필요(로컬 빌드 · DB 변경 0) |
| **`packages/database/.env`** | 🔴 **없다 ← 끊긴 것은 이것 하나다** |

---

## C. 격리 worktree 에서 연결이 끊긴 **정확한** 원인

```
① .gitignore:20 의 `.env*` 가 모든 env 파일을 추적에서 제외한다
   (git check-ignore -v 로 확정: packages/database/.env · .env · .env.local · apps/admin/.env*)
② 커밋된 env 파일 = **0건**(`.env.example` 만) ⟹ 구조적 사실
③ 그래서 `git worktree add` 는 `.env` 를 **만들지 않는다**
④ 실측 — CTO worktree **6/6 전부 env 파일 0건**
   (C:\wta3 · C:\wta3base · C:\wtdep · C:\wtint · C:\wtkids · C:\wtr7)
⑤ 그런데 과거 스크립트는 `--env-file=.env` 가 **있어야만** 돌아간다
   ⟹ 그 92개는 `.env` 가 존재하는 **주 체크아웃에서 실행됐다**(다른 곳에서는 구조적으로 불가)
```

🔴🔴 **결론 — 자격증명이 사라진 것이 아니다. 이 트랙에서 작업을 격리 worktree 로 옮긴 것이
접속을 끊었다.** 🔴 그리고 그 격리는 CTO 편의가 아니라 **CPO 지시**(「CTO 격리 worktree 에서
수행 · CEO worktree 수정 금지」)였다. 즉 **CTO 환경 관리 실패가 아니라 작업 경계 설정의
부작용** 이다. 🔴 다만 그 부작용을 **대표님에게 파일 복사로 넘긴 것은 내 잘못이다.**

---

## D. 대표님 요구 없이 측정할 수 있는 방법 — **길은 하나이고, 대안은 전수 배제됐다**

### 🟢 가능한 경로 (대표님 작업 0)
```
세션의 **주 작업 디렉터리** 안 packages/database 에서, 읽기 전용 세션으로 측정한다
   cd <주 작업 디렉터리>/packages/database
   node --env-file=.env <측정 실행기>        ← 🟢 **Node 가** 파일을 읽는다
🟢 자격증명을 내가 **보지 않는다** — 출력 0 · 복사 0 · 전달 0 · 로그 0
🟢 그 디렉터리에 **쓰지 않는다** — 산출물은 scratchpad (CEO worktree 수정 0)
🟢 세션을 `read only` 로 고정해 **엔진이** 쓰기를 거부한다(§E 실측 13/13)
🔴 단 그 파일을 **프로세스가 읽는다** ⟹ RODM-03 §3 「대표님 worktree 파일 접근 금지」와
   문자 그대로는 충돌한다 ⟹ 🔵 **CPO 가 그 한 줄을 정정해야 한다**
   (「내가 값을 아는 것」과 「Node 가 그 파일로 프로세스 환경을 채우는 것」은 다른 행위다)
```

### 🔴 배제된 대안 — 전수
| 대안 | 결과 |
|---|---|
| 다른 CTO worktree 의 `.env` 재사용 | 🔴 6/6 전부 0건 |
| 레포에 커밋된 env | 🔴 0건(`.env.example` 만) |
| scratchpad 의 과거 사본 | 🟢 **0건**(연결 문자열 0 · JWT 0 — 위생 점검 통과) |
| `vercel env pull` | 🔴 CLI 는 있으나(56.2.0) **로그인 0 · 토큰 0 · `.vercel/project.json` 0** · 민감값은 빈 문자열(기존 메모) |
| `supabase` CLI | 🔴 설치 0 |
| 환경변수 상속 | 🔴 `DATABASE_URL`·`SUPABASE_*` 전부 없음 |

🔴🔴 **네 번째 길은 없다** — 자격증명은 그 파일 **하나** 에만 있다. 그러므로 선택지는
⒜ 주 디렉터리에서 `--env-file` 로 실행 ⒝ 대표님이 무언가를 한다 **둘뿐** 이고,
⒝ 를 CPO 가 금지했으므로 **⒜ 를 허용하는 한 줄의 정정이 유일한 진행 경로** 다.

---

## E. 읽기 전용 권한이 **실제로 필요한가** — 세 등급을 갈라 쟀다

🟢 격리 PGlite 에서 **superuser 로 접속한 채** 검증했다(`scripts/rodm-03-readonly-session-proof.mjs` · **13/13 PASS**).

| 수단 | 강제 주체 | DB 변경 | 막는 것 | 해제 가능성 |
|---|---|---|---|---|
| 주석 규율 (과거 92개 스크립트) | 🔴 **없음** | 0 | 🔴 없음 | — |
| **읽기 전용 세션** | 🟢 **엔진** | 🟢 **0** | INSERT·UPDATE·DELETE·CREATE TABLE·DROP·**CREATE ROLE**·**CREATE POLICY**·GRANT·TRUNCATE **전부** | 🔴 같은 세션이 **해제 가능**(실측 11번) |
| `rodm_ro` 역할 (RODM-02) | 🟢 **신원** | 🔴 ROLE+GRANT+POLICY | 쓰기 전부 **+ 데이터 범위 한정** | 🟢 클라이언트가 해제 못 함 |

```
실측 거부 메시지 — "cannot execute INSERT in a read-only transaction" (9종 전부 동형)
🟢🟢 부수 안전 성질 — 읽기 전용 세션은 **CREATE ROLE·CREATE POLICY 자체를 거부** 한다
   ⟹ 측정 세션에서 권한을 만드는 일이 **구조적으로 불가능** 하다
🔴 한계를 숨기지 않는다 — 연결을 쥔 쪽(=CTO)이 `read write` 로 되돌릴 수 있다.
   「신원 수준 보장」이 아니라 **「엔진이 강제하는 세션 수준 보장」** 이다
```

### 🔵 최소 변경안
```
측정에 필요한 것 = **읽기 전용 세션 + SELECT 전용 문장 필터** (DB 변경 **0**)
   🟢 문장 필터는 실행기에 이미 있다(쓰기 어휘·DDL 이 섞이면 실행 거부)
   🟢 계약 A-1/A-2 가 SQL 파일이 SELECT/WITH 로만 구성됨을 잠근다
🔴 `rodm_ro` 는 **이 측정에는 필요하지 않다.** 필요한 경우는 둘이다 —
   ⒜ 자격증명을 CTO 가 아닌 쪽에 넘길 때  ⒝ 반복 측정 경로를 상시 열어 둘 때
   ⟹ RODM-02 의 역할 설계는 **폐기하지 않고 보류** 한다(설계·검증은 끝나 있다)
```

---

## F. 대표님 추가 작업 필요 여부

```
🟢 측정을 위해 대표님이 하실 일 — **없다**
   (파일 복사 ❌ · PowerShell ❌ · 자격증명 전달 ❌ · SQL 실행 ❌)
🔵 필요한 것은 **CPO 의 한 줄 정정** 하나다 —
   「주 작업 디렉터리의 packages/database 에서 `node --env-file=.env` 로,
     읽기 전용 세션 · SELECT 전용 · 그 디렉터리에 쓰기 0 · 산출물은 scratchpad」를 허용
🔴 `rodm_ro` 를 만들 경우에만 대표님 승인이 필요하고, §E 에서 **측정에 불필요** 함이 측정됐다
🔵 CEO 가 이미 준 승인(데이터 범위 **A** = 전 workspace)은 그대로 유효하다 —
   postgres 로 읽으면 범위가 A 와 같다(더 넓어지지 않는다)
```

🔴 **보류되는 것** — RODM-02 의 역할·GRANT·정책 SQL(설계 완료 · 미실행) ·
D3 영속화 · transient 영속 링크 · 신규 어댑터 · 매칭 기준 변경. 전부 CPO/CEO 결정이다.
