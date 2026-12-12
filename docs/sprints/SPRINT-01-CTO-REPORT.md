# SPRINT 01 — CTO 완료 보고 (동일상품 정책·가격 집계 자격 정합성)

2026-12-12 · branch `rodm-01-readonly-measurement` · 미push
🔴 **운영 코드 변경 0 · 운영 DB 쓰기 0 · DB 조회 0 · 분석 실행 0 · migration 0 ·
외부 호출 0 · push/PR/merge/배포 0 · 정책 집행 0 · 사용자 worktree 변경 0.**

변경된 것은 **테스트 7 · 문서 1(START-HERE 포인터) · 신규 3(러너 1 + 하니스 2)** 이다.

---

## 1. 완료 기준별 판정

| CPO 완료 조건 | 판정 | 근거 |
|---|---|---|
| 기존 기능 중복 개발 0 | 🟢 PASS | 운영 파일 **0** 변경 · 형성대·가격 자격·AUDIENCE·COMPOSITION 전부 **그대로 호출만** |
| 정책 차이 측정 완료 | 🟢 PASS(D1) / 🔴 측정불가(D2) | §3 · §4 — D2 는 **분모가 0** 이다 |
| 비파괴 테스트 검증 | 🟢 PASS | §2 — 러너 + 계약 5 + 변이 N1~N5 전부 FAIL |
| 변경 영향 범위 명확화 | 🟢 PASS | §7 · §8 |

---

## 2. 🟢 D-TEST-01 — 비파괴 회귀 체계 (CPO 「최우선」)

```
신규  scripts/regression-safe.mjs (121줄)
      ① 실행 «전» 가드 범위가 clean 한지 확인 — 더러우면 **돌리지 않는다**
         (러너의 복원이 사람의 편집을 지우는 것을 막는다)
      ② vitest 를 인자 그대로 실행 — 🔴 테스트 179개의 `writeFileSync` 를 **한 줄도 안 건드렸다**
      ③ 실행 «후» 바뀐 산출물을 **목록으로 보고하고 HEAD 로 복원** · 재확인까지 한다
🔴 보호 목록 owner 를 복제하지 않는다 — `docs/WU-152-RESTORE-HASHES.txt` 를 읽는다.
   그리고 **매 실행마다** 보호 전건이 가드 글롭 안에 있는지 확인하고, 아니면 **중단** 한다.
🔴 종료코드는 vitest 의 것을 그대로 쓴다 — 「복원했으니 PASS」로 만들지 않는다.
```

🟢 **실제로 발화했다**(실행 기록): `mi-reeval-05-shadow` 단독 실행 1회가
`docs/MI-REEVAL-STEP5-SHADOW.json` 을 다시 썼고 러너가 **목록 출력 + 복원** 했다.
혼합 실행에서도 1~2건을 잡아 복원했다.

🟢 계약 **5**(`s1-nondestructive-regression.test.ts`) · 🔴 음성 대조 **N1~N5 전부 적용 확인 + 1 FAIL → 바이트 동일 복구**

| 변이 | 내용 | 결과 |
|---|---|---|
| N1 | `git checkout --` 복원 제거 | 1 FAIL |
| N2 | 사전 clean 게이트 무력화 | 1 FAIL |
| N3 | 보호목록 owner 를 복제(숫자 하드코딩) | 1 FAIL |
| N4 | 종료코드를 0 으로 조작 | 1 FAIL |
| N5 | 가드 글롭 하나 제거 | 1 FAIL |

🔴 **내가 한 번 틀렸고 적는다** — 1차 변이 측정을 Python 으로 돌렸는데 `cp949` 디코딩
예외로 출력이 비어 **전부 「0 FAIL」로 찍혔다**. 그대로 쓰면 「가드가 없다」는 거짓이었다.
🟢 node 드라이버로 다시 돌려 **적용 확인(`적용=O`)과 함께** 위 표를 얻었다.

🔴 러너는 **추적되지 않은 새 파일** 이라 `git checkout` 으로 복구할 수 없다 —
변이 뒤 복구는 **파일 백업** 으로 했다(바이트 동일 확인).

---

## 3. 🔵🔵 S1-1 · S1-2 — 판정 구조 분포와 D1 반사실

분모 ① `candidate_reviews` 영속 덤프 **381행 / 122 스냅샷 / 33 도메인 / human 39**
(🔴 RODM 운영 측정의 「KR 80 · PRESUMED 78」과 **다른 분모** 다)

### A. 분포 (운영 함수 `transientDisplayTier` 로 재현)

| 축 | 값 |
|---|---|
| market | KR **41** · OVERSEAS 300 · UNKNOWN 18 · null 22 |
| `system_verdict` | SAME 86 · **PRESUMED_SAME 275** · CONFLICT 3 · null 17 |
| `match_truth` | EXACT_IDENTIFIER 15 · STRONG_IDENTIFIER 68 · **TEXT_CONFIRMED 273** · CONFLICT 3 · null 22 |
| 표시 tier | SAME **86** · PRESUMED_SAME **275** · CONFLICT 3 · null 17 |
| `human_verdict` | SAME 23 · DIFFERENT 15 · SIMILAR 1 (합 **39**) |
| source | OVERSEAS_AUTO 269 · WEB_SEARCH 54 · DOMESTIC_LISTING 34 · GT_IMPORT 17 · SELLER_URL 7 |

🔴 **사람 ↔ 시스템 교차표(39건)** — 덮지 않고 갈라 적는다

```
DIFFERENT ↔ PRESUMED_SAME  13      SAME ↔ null          15   ← 🔴 시스템 판정이 «없다»
SAME      ↔ PRESUMED_SAME   5      SAME ↔ SAME           3
DIFFERENT ↔ null             2      SIMILAR ↔ PRESUMED    1
```
🔴 「SAME ↔ null」 15건은 **시스템이 판정을 내지 않은 행에 사람 라벨만 있는 것** 이다
(GT 수입분 17 과 겹친다) ⟹ 정확도 분모로 쓰면 틀린다. **별도로 센다.**

### B. 🔴🔴 CPO 지시 4 의 답 — **PRESUMED_SAME 275 는 「전부 브랜드+상품명」이 아니다**

`match_reasons`(영속 칸) 문자열로 식별 근거를 분해했다:

| 근거 모양 | 건수 | 비중 |
|---|---:|---:|
| **상품명만** | 139 | 50.5% |
| **품번 + 상품명** | **66** | **24.0%** |
| 근거문자열 없음 | 65 | 23.6% |
| **브랜드 + 상품명** | **5** | **1.8%** |

🔴🔴 **그러므로 D1 의 「브랜드+상품명 ⟹ 집계 제외」를 `PRESUMED_SAME` 전체에 적용하면
품번 근거를 들고 있는 66건까지 같이 빠진다.** CPO 의 경고가 데이터로 확인됐다.

🔴 **분류의 한계를 같이 적는다** — 이것은 **`match_reasons` 문자열 유래** 이고 축 객체가
아니다. 「브랜드 일치」 문자열이 남지 않은 행이 많아 **139건이 「상품명만」으로 떨어진다** —
그 139건이 「브랜드 불일치」라는 뜻이 **아니다**(브랜드 축은 `brandOk` 게이트에서 이미
통과했을 수 있다). ⟹ 🔴 「브랜드+상품명 = 5건」을 **D1 적용 대상 수로 그대로 쓰지 않는다.**

### C. 🔵🔵 D1 반사실 — 「추정 형성대」를 국내 집계에서 빼면

운영 함수 `isConfirmedSameForPrice` · `isPresumedSameForPrice` · `passesPriceEligibility`
를 **그대로 불러** KR 41행에 적용했다(통화별 집계 · 🔴 환산 0).

| | 건수 | 통화별 |
|---|---:|---|
| 현행 **확정** 형성대 | **1** | KRW 88,000 (단일값) |
| 현행 **추정** 형성대 | **34** | KRW **88,000 ~ 138,000** |
| 가격 자격 미달 | 6 | — |
| CEO 확정 SAME | **0** | — |
| CEO 확정 DIFFERENT | **0** | — |

🔴🔴 **반사실 결과 — 국내 가격이 「한 점」으로 붕괴한다.** 추정을 빼면 KRW 관측이
**1건(88,000)** 만 남아 최저=최고가 되고, **「가격대」가 사라진다.**

🔴🔴 **그리고 복구 경로가 지금 비어 있다** — D1 은 「셀러 확인 후 포함」을 전제하는데
**KR 41행의 CEO 확정이 0건** 이다. 즉 지금 집행하면 국내 가격 축은 **셀러가 판정을
누르기 시작할 때까지 비어 있는 상태로 간다.**
🔵 그 첫 발화가 **WU-154 가 기다리는 클릭 1건** 이다(S4 선행 · 이월 항목).

🟢 **두 술어가 배타라는 운영 계약을 데이터로 확인했다** — 확정 ∩ 추정 = **0** ·
확정 + 추정 + 자격미달 = 41(어디로도 사라지지 않는다).

---

## 4. 🔴 S1-3 — D2 한국어 세트 규칙: **측정불가 (0% 가 아니다)**

| | 값 |
|---|---:|
| 원상품↔후보 쌍 | **364** |
| 영문 규칙(`set|bundle|kit|N-pack`) 비대칭 | **0** |
| 한국어 규칙(`세트·N개입·N매·N종·묶음·N팩`) 비대칭 | **0** |
| 한국어 구성 토큰 보유 — 원상품 / 후보 | **0 / 0** |

🔴 **이 분모에는 구성 표기가 «한 글자도» 없다.** 그러므로 발화율도 오탐률도
**분모가 0** 이고, 「국내에서 세트 축이 약하다」를 이 표본으로 **확인할 수 없다.**
🔴 「발화 0 = 문제 없음」으로 읽지 않는다 — **측정 자체가 성립하지 않았다.**

🟢 대신 확정된 사실 둘:
```
① 운영 `COMPOSITION_PATTERN` 에 한국어가 **없다**(계약으로 잠금 · 영문 전용)
② 그 패턴은 **제목만** 본다 — 설명문·옵션을 보지 않는다(`cross-seller.ts:549`)
```
🟡 **측정 가능한 분모를 만드는 방법 둘**(🔴 CTO 가 고르지 않았다) — ⒜ 구성 표기가 흔한
상품군(침구·식기·양말·언더웨어) 표본 확보 ⒝ 제목 대신 **상세설명/옵션** 축에서 측정.
둘 다 **새 수집** 이라 S1 범위 밖이고 CPO 결정 사안이다.

---

## 5. 🔴🔴 S1-5 — 죽은 테스트 계약: 유령 owner **둘**

### ⒜ `extractLabeledProductCodes`(복수형) — 🔴 **어느 ref·어느 커밋에도 없다**

```
확인   git log --all -S "export function extractLabeledProductCodes" → **0건**
       모든 refs/heads + refs/remotes 전수 조회 → **0건**
운영   단수형 `extractLabeledProductCode`(`packages/shared/src/product-facts.ts:886`) 하나뿐
영향   4 파일이 그것을 import 한다 ⟹ **생성 이후 한 번도 로드된 적이 없다**
       kids-core-evidence-audit · mi-code-typology-eval ·
       kids-evidence-store-design · kids-origin-name-nonpromotion
```

🔴🔴 **그리고 그 단수형은 Contract M 을 구현하지 않는다.** `seller-facts.ts:390` 주석이
「복수면 **null**(Contract M) · 값 뒤가 통화면 **버린다**」고 **약속하는데 코드에 그 가드가 없다**:

```
실측  extractLabeledProductCode("Product code B226AC009. Article code B226AC033.")
        → **"B226AC009"**   (약속: null)          ← mllc-01 D-5 가 이것을 잡는다
      extractLabeledProductCode("Product code 88000₩")
        → **"88000"**       (약속: null)          ← mllc-01 D-7
⟹ 🔴 **가격 숫자가 `brandModelCode` 로 들어갈 수 있다**(Identity 오염 경로).
```

🔴 **그래서 mllc-01 D-5/D-7 을 «고치지 않았다».** CPO 지시 5 는 「테스트 계약을 실제
구현에 맞춘다」이지만, 여기서 그렇게 하면 **보호를 지우는 것** 이 된다. 반대로 가드를
구현하는 것은 **품번 해석 변경 = 표준 §3.4 Identity 변경 7조건** 이고 「정책 집행은
승인 전 금지」에 걸린다. ⟹ **🔴 CPO 결정 사안으로 올린다**(`SPRINT-01-DECISIONS.md` D-CODE-M).

🟢 **조치(위생만)** — 가짜 구현을 넣지 않고 네 하니스를 `describe.skip` 으로 내리고,
**자기만료 계약**을 붙였다: `product-facts.ts` 에 그 owner 가 생기는 순간 **FAIL** 해서
skip 을 깨워 올린다. 🔴 측정값을 지어내지 않았다.

### ⒝ `@commerce/crawler/.../product-name-description-evidence` — 🔴 **모듈 자체가 없다**

```
확인   HEAD · origin/main · uird-deploy-01 **전부 없음** · 전체 커밋 이력 **0건**
       같은 디렉터리에 `brand-description-evidence.ts` **도 없다**
영향   3 파일이 import 한다(kids-conflict-gate-counterfactual ·
       kids-evidence-store-design · kids-origin-name-nonpromotion)
🔴🔴 **`CLAUDE.md §5-D` 가 그 두 파일을 「🟢 구현돼 있다 — 302줄 · 310줄」로 적고 있다.**
   ⟹ 헌장이 **존재하지 않는 구현** 을 완료로 기록하고 있다. 🔴 CTO 는 헌장을 고치지 않았다.
```

🔴 이 셋은 **별도 이슈로만 기록** 한다(CPO: 「추가 문제는 범위에 임의 추가하지 않는다」).

### 🔴 S0 보고의 한 줄을 정정한다

`SPRINT-00-CTO-REPORT.md §2 전략 3` 에 「`mllc-01-labeled-code-contract.test.ts` D-5/D-7 이
`extractLabeledProductCodes`(복수형)를 부른다」고 적었다. **틀렸다.**

```
실제  `mllc-01` 은 그 심볼을 **부르지 않는다** — `productFactsFromListing` 을 부르고
      그 결과의 `brandModelCode` 를 단언한다(AssertionError · TypeError 가 아니다)
      복수형 심볼을 부르는 것은 `kids-core-evidence-audit` · `mi-code-typology-eval` 이다
🔴 이 정정이 중요한 이유 — 두 결함의 **성격이 다르다**. 전자는 **운영 보호 미구현**(D-CODE-M)
   이고 후자는 **하니스의 owner 부재** 다. 섞으면 「테스트만 고치면 된다」로 읽힌다.
```

### ⒞ 누락 입력 파일 `docs/MI-KIDS-TRIAGE-FEASIBILITY.json`

```
확인   `git ls-files` **미추적** · 전체 커밋 이력 **0건** ⟹ 세션 임시 산출물에 의존
영향   a-identity-axis(1) · c-candidate-quality(2) = **ENOENT 3건**
🔴 조치하지 않았다 — 「없는 데이터를 만들기」와 「계약을 지우기」 둘 다 결정 사안이다(D-FIXTURE-01).
```

---

## 6. 🔵 S1-6 — 115 ↔ 112: 발생 지점 확정과 기준선 교정

### 단계 분해 (운영 추출기 · 같은 fixture)

```
설명문  extractLabeledProductCode      **40**
제목    extractCodeLikeTitleToken        **0**
slug    extractCodeLikeSlugSegment      **72**
                                 합계  **112** / 122      (DB `origin_sku` 보유 **43** — 다른 수)
미해석 10건
```

### 🔴 「115」는 코드가 바뀌어서 깨진 것이 아니다

```
① `toBe(115)` 가 들어온 커밋 = `8dca39a2`
② 그 커밋 이후 이 상승 경로에서 바뀐 파일 **0** —
   테스트 · fixture · `packages/shared/src/product-facts.ts` 전부
   `origin/main` 과 **바이트 동일**(git diff 빈 출력)
③ 세 추출기는 정규식·문자열 연산뿐인 **순수 함수** 다
⟹ 🔴 **그 커밋 시점에도 값은 112 였다.** `115` 는 다른 식에서 온 수이고,
   그 커밋은 이 단언을 **FAIL 상태로 남긴 것** 이다.
🟢 그리고 같은 이유로 **origin/main 에서도 같은 FAIL 이 난다**(선재 확정).
```

### 교정 — 6곳 (🔴 운영 로직 변경 0)

| 파일 | 단언 | 전 → 후 |
|---|---|---|
| `uied04` | `originCodeResolved` | 115 → **112** |
| `uied04` | `noOriginCode`(후보 행 기준) | 21 → **31** |
| `mce01` | `withOriginCode` | 115 → **112** |
| `mmcs01` | `usable`(표본 가능) | 8 → **5** |
| `mmcs01` | 제외 사유 `운영 brandModelCode 해석 불가` | 7 → **10** |
| `mmcs01` | `opCode≠null ∧ dbSku 없음` | 5 → **2** |

🟢 **잡는 의도는 전부 살아 있다** — 「DB 칸(43/6/79)과 운영 해석은 **다른 수**」가 각
파일에서 함께 잠겨 있고, 교정된 값들도 그 조건을 그대로 만족한다.

🟢🟢 **부수로 얻은 사실** — 세 숫자가 **같은 3건**을 가리킨다(스냅샷 3 · 그 후보 행 10).
그리고 `mmcs01` 의 두 단언을 같이 읽으면 **그 3건은 DB `sku` 도 없다** ⟹
**지금 품번 축이 양쪽 다 비어 있는 원상품이 3건** 이다(S3 의 실제 작업 대상).

---

## 7. 변경 파일과 핵심 diff

```
신규  scripts/regression-safe.mjs                                   비파괴 회귀 러너
      apps/admin/.../__tests__/s1-nondestructive-regression.test.ts 계약 5
      apps/admin/.../__tests__/s1-identity-policy-measure.test.ts   측정 6(A·B·C·D·E·Z)
변경  uied04-multigroup-bottleneck.test.ts        기준선 2곳 + 조사 주석
      mce01-candidate-eligibility.test.ts        기준선 1곳 + 조사 주석
      mmcs01-nontop-sample-pool.test.ts          기준선 3곳 + 조사 주석
      kids-core-evidence-audit.test.ts           유령 owner → skip + 자기만료 계약
      mi-code-typology-eval.test.ts              같음
      kids-evidence-store-design.test.ts         같음(skip)
      kids-origin-name-nonpromotion.test.ts      같음(skip)
      docs/START-HERE.md                         🔵 포인터 **8줄 추가 · 삭제 0**(CPO 지시 9)
🔴 운영 소스 파일 **0** · migration 0 · fixture 0 · 보호 artifact 0
```

🟡 **START-HERE diff 는 격리 커밋으로 분리했다** — CPO 가 원복을 지시하면 그 커밋만 되돌린다.

---

## 8. 테스트 결과

```
대상 실행(러너 경유)   s1-identity-policy-measure 6 · s1-nondestructive-regression 5 ·
                     uied04 / mce01 / mmcs01 26 · kids-core-evidence-audit · mi-code-typology-eval
                     ⟹ 전부 PASS(skip 포함)
음성 대조             N1~N5 전부 적용 확인 + 1 FAIL → 바이트 동일 복구
typecheck            🟢 **14 → 3** (기준선보다 11 적다)
                     남은 3건은 전부 유령 모듈 `product-name-description-evidence`(§5-⒝)
전수 회귀            §9 — 러너로 돌렸고 **산출물 변경 0** 으로 끝났다
```

---

## 9. 전수 회귀 기준선 (러너 경유 · 비파괴)

```
S0 기준선(맨 vitest)   Test Files 16 failed / 929 passed / 175 skipped (1,120)
                      Tests      **20 failed** / 11,673 passed / 300 skipped (11,993)
S1 종료(러너 경유)      Test Files **11 failed** / 936 passed / 175 skipped (1,122)
                      Tests      **15 failed** / 11,688 passed / 303 skipped (12,006)   EXIT=1
🔴🔴 그 실행이 산출물 **31건** 을 다시 썼고 러너가 **목록 보고 + 복원** 했다 ⟹ 산출물 변경 **0**
   (보호 29건 + 비보호 2건 · 해시 29/29 일치 · `git status` 에 산출물 0)
🔴 EXIT=1 을 숨기지 않는다 — 남은 FAIL 은 전부 §5·DECISIONS 의 결정 사안이다.
```

**해소한 것 (파일 5 · 테스트 5)**

| 파일 | 해소 사유 |
|---|---|
| `uied04-multigroup-bottleneck` | 115↔112 기준선 교정(2 단언) |
| `mce01-candidate-eligibility` | 같음(1 단언) |
| `mmcs01-nontop-sample-pool` | 같음(3 단언) |
| `kids-core-evidence-audit` | 유령 owner → skip + 자기만료 계약 |
| `mi-code-typology-eval` | 같음 |

**남은 FAIL 15 (파일 8) + 로드 실패 3 파일 — 전부 결정 사안**

| 파일 | 건수 | 성격 |
|---|---:|---|
| `sprint3-gate-gt-precision` | 3 | preserved 산출물 상태 의존 |
| `identity-evidence-api-1` | 3 | 브랜드 등록부 조회 `MISSING`(한글↔라틴 축) |
| 🔴 `mllc-01-labeled-code-contract` | 2 | **실제 보호 결함**(Contract M · 통화 가드 미구현) — D-CODE-M |
| `c-candidate-quality` | 2 | 누락 입력 파일 ENOENT — D-FIXTURE-01 |
| `p0channel03-step6-coupang-probe` | 2 | `docs/` 문서 본문 문자열 단언 |
| `mi-sourcing-market-price-integration` | 1 | 계약↔구현이 **서로 반대**(`!== "KR"`) |
| `kids-identity-strategy-stabilization` | 1 | 거부 레버 owner 계약 1건 |
| `a-identity-axis` | 1 | 누락 입력 파일 ENOENT — D-FIXTURE-01 |
| 로드 실패 3 | — | 유령 모듈 `product-name-description-evidence` — D-PHANTOM-01 |


---

## 10. 공정률 — 🔵 **세 지표로 갈라 보고한다**(CPO §5)

| 지표 | 값 | 의미 |
|---|---:|---|
| 전략 단계 공정률 | **45.2% → 45.2%** | 게이트 충족률 · 🔴 S1 은 **운영 코드 0** 이므로 변동 없다 |
| Production 반영률 | **53.2%** | `origin/main` 에 반영된 수준(우선순위별 ③ 게이트 평균) |
| 운영 검증률 | **22.7%** | 실제 운영에서 확인된 수준(④ 게이트 평균) |

🔴 **셋을 하나로 합치지 않는다.** 그리고 45.2% 는 **제품 완성도가 아니다.**
🟢 바뀐 것은 숫자가 아니라 **근거의 질** 이다 — 우선순위 1의 ②(테스트) 게이트가
「추정 75」에서 **「측정된 75」** 가 됐다(D1 반사실·근거 분해가 실측으로 들어왔다).

---

## 11. 다음 스프린트 제안

```
S2 진입 가능 여부   🟡 **조건부** — D-SAME-02 가 결정되면 S1 잔여(정책 집행)가 열리고,
                   결정 전이면 S2(후보 비저장·D3)로 넘어가도 된다. 둘은 서로 막지 않는다.
🔵 S2 제안 범위     ① `candidate_reviews` 381행이 「후보 저장」인가 「판정 감사 로그」인가 — **D3 결정**
                   ② PHASE A~D(저장 경계 계약·확정 SAME URL 재활용)의 **main 반영 판단**
                      — 🔴 지금 `uird-deploy-01` 에만 있다(22커밋)
                   ③ 영속 축 0/80 의 복구 설계 — 🔴 D-SAME-02 에 종속(보류를 영구화하면
                      국내 최저가에 보류가 들어간다)
🔴 S1 에서 **하지 않은 것** — 정책 집행 · Contract M 구현 · 한국어 패턴 추가 ·
   누락 fixture 생성 · 운영 DB 접근 · 유령 모듈 구현 · 헌장 수정.
```
