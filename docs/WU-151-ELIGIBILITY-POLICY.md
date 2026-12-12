# [WU-151 완료 보고] 국내 후보 MI 진입 자격 정책 검증

> 🔴 **코드 변경 0 · DB 쓰기 0 · migration 0 · 분석 실행 0 · Push/Merge/배포 0 ·
> 사용자 작업트리 변경 0 · 산출물 파일 쓰기 0**(이번 하니스는 파일을 쓰지 않는다).
> 🟢 운영 DB 조회도 **0** 이다 — 이번 WU 는 전부 코드·순수함수 측정이다.

---

## §1. 기준선 · 작업트리 보호 — 🟢 **출처가 «확정» 됐다**

```
브랜치 rodm-01-readonly-measurement · HEAD 65d2826c · behind 0 / ahead 14
보존 브랜치 5개 해시 불변 · 보호 문서 5개 **main 과 차이 없음**
수정 29건 = **전부 테스트 산출물 JSON** · 경로·크기·SHA-256 **전건 기록**
  (`docs/WU-151-TREE-HASHES.txt`)
```

### 🔵🔵🔵 출처 확정 — **사용자 작업분과 «다른 worktree» 다**
```
git worktree list 실측
  C:/wta3                                      ← **내 worktree** (rodm-01-readonly-measurement)
  C:/Users/김성길/Documents/GitHub/commerce-platform  ← **사용자 worktree** (uird-deploy-01)
                                                 수정 **204건** · 🟢 **내가 손대지 않았다**
⟹ 🟢 세션 시작 `git status`(운영 `.ts` 다수)는 **사용자 worktree** 를 적은 것이다
⟹ 🔴 내 worktree 는 회귀 **직전** 에 `clean=0` 을 **두 번** 측정했고 직후 29건이 생겼다
   ⟹ 🔴 **그 29건은 내 회귀 실행이 다시 쓴 산출물이고, 사용자 작업이 아니다**
🟢 내 14커밋이 건드린 파일 전수 확인 — **운영 `.ts`/`.tsx` 0건**(docs · scripts · `__tests__` 뿐)
🔴 **그래도 되돌리지 않았다** — CPO 가 「절대 되돌리지 말 것」으로 고정했다.
   🟢 처리 여부는 CPO 결정이고, 이제 **출처가 확정됐으니 판단할 수 있다**
```

---

## §2. 두 선별기의 실제 정책

```
export type CandidateEligibility = "ELIGIBLE" | "EXCLUDED" | **"UNVERIFIABLE"**   (셋)

isCandidateInMiList(input)           = evaluate(...).eligibility **=== "ELIGIBLE"**
isCandidateEligibleForDisplay(input) = evaluate(...).eligibility **!== "EXCLUDED"**
⟹ 🔵🔵 **두 술어가 갈리는 것은 `UNVERIFIABLE` «하나» 뿐이다**(진리표 T-2 가 잠근다)
```

### 호출부(소비자) 전수 — 🔴 **비대칭이 크다**
| 술어 | 운영 호출부 |
|---|---|
| `isCandidateInMiList` | **4** — `check/route.ts:992`(🔴 **서버 응답 필터**) · `ComparisonShopSearch.tsx:799` · `DomesticShopSearch.tsx:594` · `mi-same-candidates.ts:627`(검토 대기 선별기) |
| `isCandidateEligibleForDisplay` | 🔴 **0** — 운영 소비자가 **없다**(계약 테스트 전용) |

### 주석 ↔ 구현 차이
```
선별기 주석: 「「확인 불가」는 **거르지 않는다**(술어가 `EXCLUDED` 만 막는다)」
실제 호출  : `isCandidateInMiList`(= **ELIGIBLE 만** 통과) ⟹ 🔴 주석이 말하는 성질은
             `isCandidateEligibleForDisplay` 의 것이다
🔴 그리고 그 술어 자신이 머리 주석에 「**목록 게이트로 쓰지 않는다**」고 적어 뒀다
⟹ 🔴 **주석 둘이 서로 반대를 말한다.** 어느 쪽이 정책인지는 코드로 결정되지 않는다 — CPO 사안
```

### 사유(reason) 전수 — **11개 · 링크는 «넷»**
```
유지  BRAND_LINK · CODE_LINK · NAME_LINK · **DESCRIPTION_LINK**
제외  NO_IDENTITY_LINK · GENERIC_TOKENS_ONLY · MODEL_CODE_CONFLICT · EXPLICIT_CONFLICT ·
      NOT_PRODUCT_ARRIVAL · **BRAND_ONLY_NO_IDENTITY**
확인불가 NO_SOURCE_TEXT
```

---

## §3. 상태별 진리표 (운영 술어 **직접 호출** · 복제 0)

| # | 조건 | eligibility | 사유 | MI목록 | 표시 |
|---|---|---|---|---|---|
| 01 | 품번 있음(브랜드 없음) | 🟢 ELIGIBLE | `CODE_LINK` | ✓ | ✓ |
| 02 | 브랜드만(영문 일치) | 🔴 EXCLUDED | **`BRAND_ONLY_NO_IDENTITY`** + `BRAND_LINK` | ✗ | ✗ |
| 03 | 브랜드만(한글 「보보쇼즈」) | 🔴 EXCLUDED | `GENERIC_TOKENS_ONLY` | ✗ | ✗ |
| 04 | **품번만** | 🟢 ELIGIBLE | `CODE_LINK` | ✓ | ✓ |
| 05 | 브랜드+품번 | 🟢 ELIGIBLE | `BRAND_LINK`+`CODE_LINK` | ✓ | ✓ |
| 06 | **국내 복원분 그대로** | 🔴 **EXCLUDED** | **`GENERIC_TOKENS_ONLY`** | ✗ | **✗** |
| 07 | 원상품 정보 없음 | 🔴 EXCLUDED | `NO_IDENTITY_LINK` | ✗ | ✗ |
| 08 | **후보 텍스트 부재** | 🟡 **UNVERIFIABLE** | `NO_SOURCE_TEXT` | ✗ | **✓** |
| 09 | 품번 충돌 | 🔴 EXCLUDED | `MODEL_CODE_CONFLICT` | ✗ | ✗ |
| 10 | 명시 충돌(conflicts) | 🔴 EXCLUDED | `GENERIC_TOKENS_ONLY` | ✗ | ✗ |
| 11 | **해외 후보(영문 제목)** | 🟢 **ELIGIBLE** | **`NAME_LINK`** | ✓ | ✓ |

### 🔵🔵🔵 이 표의 핵심 — **비대칭의 정체는 «정책» 이 아니라 «언어» 다**
```
해외 후보  영문 제목이 원상품 제목과 겹친다 → **`NAME_LINK`** → ELIGIBLE
국내 후보  한국어 제목은 영문 원상품과 **일반 토큰만** 겹친다 → `GENERIC_TOKENS_ONLY` → EXCLUDED
⟹ 🔴 국내에 남은 통로는 **`CODE_LINK`(품번) 하나** 다
   (🟡 `DESCRIPTION_LINK` 도 있으나 **복원분에 상세설명 칸이 저장되지 않는다**)
🟢 헌장이 이미 적어 둔 그 축이다 — 「한국어 제목 ↔ 영문 원상품 = 토큰 겹침 0」
```

---

## §4. 1줄 변경 영향 분석 — 🔴 **내 WU-150 제안 ⒝-1 은 «무효» 다**

```
🔴🔴 **국내 복원 후보는 `EXCLUDED` 다. `UNVERIFIABLE` 이 아니다.**
   ⟹ 술어를 `isCandidateEligibleForDisplay` 로 바꿔도 **그대로 false** 다(실측 S-1).
   ⟹ 🔴 **검토 대기에 들어오지 않는다.** 그 1줄은 국내 문제를 **전혀 풀지 않는다**.
🟢 선별기 결과로도 확인했다 — 복원분 **0건** · 품번을 더하면 **1건**(S-4 양방향 잠금)
```

### 바꿨을 때 실제로 새로 노출되는 것
| 항목 | 결과 |
|---|---|
| 새로 노출되는 유형 | 🔴 **`NO_SOURCE_TEXT`(= 제목·설명이 **아예 없는** 후보) 하나뿐** |
| 국내 복원 후보 진입 | 🔴 **0** (EXCLUDED 유지) |
| 해외 후보 진입 | 🟢 **변화 0** (이미 `NAME_LINK` 로 ELIGIBLE) |
| `EXCLUDED` 후보 노출 | 🟢 **없다**(술어가 그것만은 계속 막는다) |
| 판정 미완/약한 후보 | 🔴 **늘어난다** — 판단 근거가 **0** 인 후보가 검토 대기에 선다 |
| 2026-09-19 사고 정책 | 🔴 **그 방향으로 약해진다** — 「근거 없는 후보를 세우지 않는다」가 그 사고의 교훈이다 |

🔴🔴 **그래서 이 1줄은 「효과 0 · 부작용 >0」 이다.** 🟢 그리고 그 술어는 운영 소비자가
**0** 이라 이 변경이 **첫 운영 사용** 이 된다 — 블라스트 반경을 새로 만드는 쪽이다.

---

## §5. live 품번 보유율 — 🔴 **기존 저장 데이터로는 측정 불가**

```
⒜ `candidate_reviews` — **품번 칸이 없다**(칸 24개 실측)                    ⟹ 불가
⒝ `candidateListFilter{before,kept,removed}` — 🔴 **응용 응답 전용 · 저장 0**
   (참조 2곳 전부 route 안 · 🟢 UI 소비자는 **3곳 있다** — 「조용히 사라졌다」는 아니다) ⟹ 불가
⒞ `workspace.searchRun.funnel` — 🔴 **자격 필터 «전» 숫자** 다               ⟹ 불가
```

### 🔵🔵 그 과정에서 **순서를 확정했다** — 「국내 후보가 화면에 없다」가 완전히 설명된다
```
check/route.ts  funnel 집계 **:622**  →  DB 저장 `recordSeenCandidates` **:902**
                →  🔴 **서버 자격 필터 `filterList` :1004**(여섯 생산자 배열 «전부»)
⟹ 🟢 그래서 `candidate_reviews` 에 국내 **41행이 실재** 하고(저장은 필터 전)
⟹ 🔴 **같은 후보가 POST 응답에서는 빠질 수 있다**(카드 구역에도 오지 않는다)
⟹ 🟢 GET 재진입은 그 필터를 타지 않아 **카드엔 서지만** 검토 대기 선별기에서 탈락한다
🔴 WU-150 의 「국내 소싱 후보 6곳이 선다」는 **행을 직접 넣은 마운트 DOM** 이라
   서버 필터를 통과한 상태가 아니다 — 그렇게 읽지 않는다
```

### 분석 1회 실행의 부작용 — 🔴 **단순 조회가 «아니다»**
| 축 | 실측(코드) |
|---|---|
| DB 쓰기 | 🔴 **다섯 종** — `saveSnapshot` · `recordSeenCandidates`(candidate_reviews) · `recordPriceObservation` · `upsertDomesticProductLink` · `openAlertIfNotActive`(price_alerts) |
| `candidate_reviews` 갱신 | 🔴 **갱신된다**(필터 전 저장) |
| 외부 호출 | 🔴 검색 실행 + 후보 페이지 fetch |
| 산출물 JSON | 🟢 변경 **없다**(운영 경로는 테스트 산출물을 쓰지 않는다) |
| 스냅샷 | 🔴 `workspace.searchRun` **덮어쓴다**(= 지금 분모의 원천이 바뀐다) |
| 재실행 중복·상태 | 🔴 가능 — 알림 생성·링크 upsert·관측 추가 |

🔴 ⟹ **승인 요청 사안이다.** 그리고 🔴 그것을 돌리면 **내가 지금 쓰고 있는 분모
(`searchRun.funnel` KR 80)가 덮어쓰인다** — 측정 기준선이 사라진다.

---

## §6. 최종 제안 — **A(기존 선별기 유지) + 조건부 D**

| 안 | 판정 | 근거 |
|---|---|---|
| **A 기존 유지** | 🟢 **권고** | B 가 무효이고 C 는 새 정책이다. 유지해도 **잃는 것이 없다** |
| B `isCandidateEligibleForDisplay` | 🔴 **반대** | 효과 **0**(복원분은 EXCLUDED) · 부작용 **>0**(근거 0 후보 노출) · 운영 첫 사용 |
| C 국내 복원 전용 조건 추가 | 🟡 **보류** | 가능하지만 **새 자격 축** 이다 — 「언어 비대칭」을 정책으로 인정하는 결정이라 CPO 몫 |
| **D 추가 조사** | 🟢 **조건부 권고** | 🔴 단 그 조사는 **분석 1회 실행 승인** 이 전제다(위 부작용 표) |

### 🔵 그러면 «무엇이» 국내를 연다 — 측정이 가리키는 곳
```
🟢 통로는 **`CODE_LINK`(품번) 하나** 다. 그러므로 레버도 그 하나다:
  ⒜ live 경로에서 국내 후보의 **품번을 확보한다**
     🔴 메모 `candidate-code-path-ignores-the-title` — 「후보 품번 경로가 제목을 안 읽는다」
     🔴 국내 쇼핑몰은 품번을 **제목에 적는다**(헌장 실측) ⟹ 그 둘이 어긋나 있다
     🔴 그 연결은 **식별 규칙 변경** 이라 CTO 가 열지 않는다
  ⒝ 🟡 `DESCRIPTION_LINK` — live 에는 상세설명이 있다. 🔴 복원분엔 저장되지 않는다
  ⒞ 🔴 migration(품번 칸)은 ⒜ 가 먼저 성립해야 의미가 있다 — **없는 값을 저장할 수 없다**
🔵🔵 ⟹ **순서가 정해진다: ⒜(품번 공급) → ⒞(저장) → 사람 판정.** migration 은 셋째다
```

---

## §7. 완료 조건 대조

| | 조건 | 결과 |
|---|---|---|
| 1 | 코드 변경 0 | 🟢 **0** |
| 2 | DB 쓰기 0 | 🟢 **0**(조회도 0) |
| 3 | 테스트 산출물 변경 0 | 🟢 **0** — 이번 하니스는 파일을 쓰지 않는다 |
| 4 | migration 0 | 🟢 0 |
| 5 | 분석 실행 0 | 🟢 0 |
| 6 | Push/Merge/배포 0 | 🟢 0 |
| 7 | 사용자 작업트리 변경 0 | 🟢 **0** — 사용자 worktree 는 **다른 경로** 이고 접근하지 않았다 |

## 검증 품질
```
🟢 하니스 1파일 **6 단언** 전부 PASS(진리표 11케이스 · 두 술어 · 선별기 양방향)
🟢 상태 집합을 **셋으로 잠갔다** — 늘면 T-1 이 깨진다
🟢 T-2 가 「두 술어가 갈리는 것은 UNVERIFIABLE 하나」를 **전 케이스에서** 단언한다
🔴 회귀는 **돌리지 않았다** — CPO 가 「산출물을 쓰는 테스트 실행 금지」로 고정했다
   🟢 이번 변경은 **새 테스트 파일 1개** 뿐이라 기존 계약을 깨뜨릴 표면이 없다
```

## 🔵 CPO 결정 요청
```
① **A 유지** 를 확정할 것인가 — 🟢 CTO 권고
② 국내 품번 공급(⒜)을 다음 WU 로 열 것인가 — 🔴 식별 규칙 축이라 CPO 정책 결정
③ 분석 1회 실행 — 🔴 **승인 요청**(쓰기 5종 · searchRun 덮어쓰기 = 분모 소실)
④ 산출물 JSON 29건 — 🟢 **출처가 확정됐다**(내 회귀 실행분) ⟹ 처리 판단 가능
```
