# SPRINT 00 — CTO 완료 보고 (현황 정합성 및 공정률 기준선)

2026-12-12 · branch `rodm-01-readonly-measurement` · HEAD `af329ff4` · 미push

> 🔴 **제품 코드 변경 0 · 운영 DB 쓰기 0 · DB 조회 0 · 분석 실행 0 · migration 0 ·
> 외부 호출 0 · push/PR/merge/배포 0 · 사용자 worktree 변경 0.**

---

## 0. 먼저 — 🔴 **내가 금지사항 하나를 밟았고, 복원했다**

```
전수 회귀(`npx vitest run`)를 돌렸더니 **보호 artifact 29건이 다시 쓰였다.**
원인 — 이 저장소의 「평가 전용 하니스」가 통과 시 `preserved/`·`fixtures/`·`docs/*.json`
      **산출물을 파일로 쓴다.** 그 하니스가 회귀 스위트에 섞여 있다.
조치 — `docs/WU-152-RESTORE-HASHES.txt` 기준으로 29건을 **HEAD 로 복원**했다
      ⟹ 해시 **29/29 일치** · `git status` **0** (clean).
🔴 그러므로 이 저장소에서 **「전체 회귀」는 비파괴적이지 않다.** 다음 세션은
   전수 실행 전에 **해시를 앞뒤로 뜨거나**, 대상 테스트만 선별 실행한다.
🔵 이것을 S1 의 위생 과제로 올린다(`SPRINT-00-DECISIONS.md` D-TEST-01).
```

---

## 1. 작업 A — 기준 문서와 저장소 상태

### A-1 문서 우선순위 — 🔴 **최상위가 바뀌었다**

```
① TTAEJYO_핵심_제품전략_전체플로우_2026-12-12.md   ← **최상위**(CEO 확정 2026-12-12)
② TTAEJYO_전략기준_통합스프린트_및_CTO_S0작업지시서_2026-12-12.md (실행계획 v2.0)
③ docs/STANDARD-V1.md            (제품 운영 표준 — 🔴 ① 과 충돌 구간이 있다 · §5 참조)
④ CLAUDE.md §12                  (작업 헌장)
⑤ docs/START-HERE.md             (기존 진입점 · 🔴 아직 이전 좌표를 가리킨다)
🔴 ③ 은 지금까지 「헌장·START-HERE·메모리와 충돌하면 표준이 이긴다」로 고정돼 있었다.
   ① 이 그 위에 올라왔으므로 **그 조항 자체가 개정 사안** 이다(D-DOC-02).
```

### A-2 저장소 상태 (실측)

```
origin/main                       `1e0ada70`  2026-12-07 00:35 (+0900)
작업 branch rodm-01-...           `af329ff4`  origin/main...HEAD = **0  18**(behind 0 / ahead 18)
작업트리                           clean (복원 후 0)
보호 artifact 29건                 해시 **29/29 일치**
```

### A-3 🔴🔴 **worktree 가 일곱 개이고, 작업이 흩어져 있다**

| worktree | branch | HEAD | main 에 없는 커밋 |
|---|---|---|---:|
| `C:\Users\...\commerce-platform` (**사용자**) | `uird-deploy-01` | `02375c4e` | **22** |
| `C:\wta3` (CTO 작업) | `rodm-01-readonly-measurement` | `af329ff4` | **18** |
| `C:\wtdep` | `deploy-mi-osod-01` | `9cab0fe7` | 0 |
| `C:\wtint` | `mi-selling-guide-01` | `834bc77c` | 1 |
| `C:\wtkids` | `deploy/mi-color-scope-01` | `77cb2b40` | 1 |
| `C:\wta3base` · `C:\wtr7` | detached | — | — |

🔴 그 밖에 **로컬 브랜치 25개 이상이 `origin/main` 앞에 있다**(`wu-010-display-provenance`
66 · `fix/d5-d6-net-margin` 10 · `fix/d8-shop-meta-observation` 8 · `fix/d12-rejected-currency`
7 · `fix/d14-canonical-cost-gate` 4 …). ⟹ **「구현했다」와 「Production 에 있다」가 크게 벌어져 있다.**

🔴 사용자 체크아웃에는 커밋되지 않은 변경도 다수 있다 — **읽기만 했고 손대지 않았다.**

---

## 2. 작업 B — 전략 1~11 상태 매핑 (증거 연결)

상태 어휘: 🟢 구현+테스트+운영검증 / 🟡 구현+테스트(운영 미검증) / 🟠 일부 구현 /
🔴 미구현 / ⛔ 차단 / ⚪ 증거 부족으로 미확정

### 전략 1 — 동일상품 판정·가격 집계 분리·필수 제외 규칙 · **🟡 75%**

🟢🟢 **D1 의 구조가 이미 구현돼 있다 — 새로 만들 것이 아니다**(`MI-KR-PRICE-TIER-01` · CPO 승인 2026-11-24)

```
owner  apps/admin/src/app/pipeline/commerce/mi-same-candidates.ts
  isConfirmedSameForPrice   CEO 확정 SAME  OR  시스템 SAME        → **확정** 형성대
  isPresumedSameForPrice    CEO 확정 없는 PRESUMED_SAME + 자격5    → **추정** 형성대
  isCeoConfirmedDifferent   CEO 가 다르다고 한 것 → 양쪽 모두 제외
  passesPriceEligibility    표준 §5.2 다섯 조건을 그대로 옮긴 함수
🟢 `origin/main` 에 **있다**(심볼 실측).
```

🔵 **판정 축 ↔ D1 조합의 대응 관계**(코드 실측 · `match-display.ts:263` · `cross-seller.ts:1443`)

| 실제로 확인된 일치 | 운영 판정 | 표시 tier | 형성대 | D1 요구 | 차이 |
|---|---|---|---|---|---|
| 브랜드 + 품번 | `EXACT_IDENTIFIER`/`STRONG_IDENTIFIER` | SAME | **확정** | 100% 인정 · 집계 포함 | 🟢 **일치** |
| 브랜드 + 품번 + 상품명 | `EXACT_IDENTIFIER` | SAME | **확정** | 100% 인정 · 집계 포함 | 🟢 **일치** |
| 브랜드 + 상품명 (식별자 없음) | `TEXT_CONFIRMED` | PRESUMED_SAME | **추정** | 100% 인정 · 집계 **제외** | 🔴 **차이 둘** |
| 셀러(CEO)가 SAME 확정 | — | — | **확정** | 집계 포함 | 🟢 **일치** |

🔴 **차이는 정확히 둘이다** — ⒜ 「브랜드+상품명」을 **동일상품으로 «확정»** 하라는 요구와
현행 `PRESUMED_SAME`(= 추정) 어휘가 다르다 ⒝ 그 결과를 **집계에서 빼라**는 요구와
현행 「추정 형성대에 집계한다」가 다르다. **두 방향이 서로 반대이므로 한 줄로 적지 않는다.**

🔴🔴 **영향 분모가 측정돼 있다**(`docs/RODM-MEASUREMENT-RESULT.md` ④ · 운영 읽기 전용)
```
KR 후보 **80** = SAME **2** · PRESUMED_SAME **78** · 가격 보유 80/80
⟹ D1 ⒝ 를 그대로 집행하면 국내 가격 집계의 **97.5%(78/80)가 셀러 확인 전까지 빠진다.**
🔴 단 그 78건이 모두 「브랜드+상품명」 조합이라는 보장은 **없다** — 보류 사유(blocker)
   분포를 담는 영속 칸이 없어 **측정불가**(RODM ⑥ ⒠). 방향은 확실하고 크기는 상한이다.
```

🟢 **D2 필수 제외 규칙도 이미 코드에 있다**
```
키즈 ↔ 성인   compareAudience → conflicts.push({conflict:"AUDIENCE"})  (cross-seller.ts:985)
             → conflicts.length>0 → **verdict `CONFLICT`**(:1110) ⟹ 필수정보 일치보다 **우선**
             🟢 한국어 토큰도 있다 — KIDS: 아동·키즈·베이비·주니어·유아 / ADULT: 성인·남성·여성
                (`packages/shared/src/product-facts.ts:551-557`)
단품 ↔ 세트   compareComposition → conflicts.push({conflict:"COMPOSITION"})  (:1089)
             🔴 **영문 패턴 전용** — `N-pack|pack of N|set|bundle|kit|two/three-piece`(:549)
             🔴 **제목만** 본다(설명·옵션 미사용) · 한쪽만 표시돼도 mismatch(충돌) 처리
             🟢 과거 전수 246쌍에서 「한쪽만 표시 0 · 양쪽 다른 구성 0」(주석 실측)
⟹ 🔴 **국내(한국어) 후보에서 세트 축이 발화하지 못할 가능성** — 「세트 / N개입 / N매」가
   패턴에 없다. **그 발화율은 미측정** 이다(0 이라 적지 않는다).
🟢 반대로 「BABY ↔ CHILD 를 CONFLICT 로 만들지 않는다」는 CEO 금지가 코드 주석에 명문으로
   있다(`product-facts.ts:570-579`) — D2 가 요구하는 것은 키즈↔**성인** 이므로 충돌 없다.
```

🟡 **컬러·사이즈·시즌** — 전략 §9-A.3 은 「탐색 단계 필수 일치 조건이 아니다」
```
현행   COLOR 1점 + `COLOR_VARIANT` **보류**(DIFFERENT 아님) · `SIZE_SYSTEM` **보류** ·
       시즌은 측정불가 7속성에 들어 있다(표준 §2.3)
🟡 「필수 일치 조건」은 아니지만 **보류(blocker)는 SAME 을 막는다** ⟹ 해석 차이가 있다.
🔴 완화는 위험이 **측정돼 있다** — COLOR 방어를 빼면 false SAME **12건 즉시**(WU-071).
⟹ **CTO 가 해석하지 않았다.** `D-SAME-03` 으로 올린다.
```

**근거** `mi-same-candidates.ts` · `cross-seller.ts` · `match-display.ts` · `candidate-market.ts` ·
`packages/shared/src/product-facts.ts` · `docs/STANDARD-V1.md §3.2/§5.2` · `RODM-MEASUREMENT-RESULT.md`

---

### 전략 2 — 후보 비저장 · 동일상품만 저장 · **🟠 50%**

```
🟢 transient 가드      `isTransientShopId` 가 `upsertDomesticProductLink` **앞에서** 끊는다
🟢 영구 저장 칸 경계    PHASE A 계약 — 「저장되는 것은 `matched_*` 네 칸뿐」 ·
                      「`candidate_reviews` 에 후보 «상세» 칸을 만들지 않았다」
                      🔴 그 계약 커밋 `1c88fc51` 은 **`uird-deploy-01` 에만 있고 main 에 없다**
🔴 candidate_reviews   migration **082** 로 국내 생산자(`WEB_SEARCH`·`DOMESTIC_LISTING`)까지
                      **후보 행이 영속 저장** 된다(381행 · 122 스냅샷 실측 덤프).
                      ⟹ 전략 §3 「검색 결과 후보: 저장하지 않음」과 **어휘가 겹친다**.
                      🟡 그것이 「판정 감사 로그」인가 「후보 저장」인가 = **D3 미결정**
🔴 운영 실측           P1 60회 실행에서 영구 링크 **0 / 80** · 국내 관측 **0**
                      ⟹ 「동일상품 판정 결과만 저장」이 아니라 **아무것도 저장되지 않는다**
```

---

### 전략 3 — 원본 정보 수집 · 후보 페이지 실제 정보 확인 · **🟠 56%**

```
🟢 원상품 브랜드 복구   `siteBrandName`(WU-134) · main 반영
🔴 원상품 품번 축이 «둘» 이다 — 화면 자격은 `product.sku.value`, 저장·판정은
   `buildProductIdentityDna().brandModelCode`. 분모가 다르다(**DB sku 43/122 ↔ 운영 해석 115/122**)
🟡 후보 «자기» 품번 추출기 `MI-CIE-02`(+배선) — **미push**
🟡 `resolveOrigin` 방어(WU-154) — 구현·검증 완료 · **미push**
🔴🔴 **죽은 보호 계약 1건을 찾았다** — `mllc-01-labeled-code-contract.test.ts` D-5/D-7 이
   `extractLabeledProductCodes`(복수형)를 부른다. 운영 심볼은
   `extractLabeledProductCode`(**단수형** · `product-facts.ts:886`)뿐이다
   ⟹ `TypeError: ... is not a function` ⟹ 「복수 라벨코드면 null」·「통화 꼬리표는 품번이
   아니다」 두 계약이 **검증되지 않고 있었다.** 🔴 S0 금지(코드 변경)라 고치지 않았다.
```

---

### 전략 4 — 국내 동일상품 가격 신뢰도·최신성 · **⛔ 56% · 차단**

```
🔴🔴 **최신성 축이 운영에서 끊겨 있다**(`RODM-MEASUREMENT-RESULT.md` ⑤)
   국내 가격 관측 마지막 시각 **2026-10-29** · P1(11-05 이후) 링크 0 · 관측 0 · 주차 전부 0
🔴 과거 링크 90건의 **36%(32건)가 현재 «비활성» 샵**(AUTO_API · enabled=false)에서 왔다
   ⟹ 과거 숫자를 「현재 가능한 공급량」으로 읽으면 과대평가다
🟢 가격 자격 다섯 조건·독립 판매자 분모(`MI-DPA-01`)는 main 에 있다
🟡 「국내 가격대가 무엇의 가격인지」 라벨(`MI-COLOR-SCOPE-01`) — **미push**
🔴 중단 시점과 원인의 **인과는 미확정** — 링크 `created_at` 축을 질의하지 않았다(RODM ⑥ ⒟)
```

---

### 전략 5 — 해외 현지 통화·원본가격·최소 소싱가 · **🟡 69%**

```
🟢 `MI-OSOD-01` 해외 가격 = **수집 최저 관측가**(구매 가능성을 주장하지 않는다) · main
🟢 `MI-OLC-01` 가격 라벨 중복 제거 · main
🟢 환산 정합 전수 **1,799/1,799**(`price_krw = amount × rate` · 반올림 1원 이내)
🟢 **Smallable 현지통화 = CLOSED(획득 불가)** — 사이트가 country→currency 를 선언하지만
   현지 통화가 아니다(EE/SI → USD). 🔴 이 트랙을 다시 열지 않는다.
🟢 `a0b3c08`(2026-09-13) — **origin/main 에 포함돼 있다** · 문서 커밋이고 코드 변경 0
   (「환산으로 만들면 안 되는 값」을 후속 작업으로 떼어 둔 기록)
🔴 ORIGIN_FX 오염 복구(`fix/d14-canonical-cost-gate` 4커밋) **미머지** · 복구 SQL **미승인**
```

---

### 전략 6 — 실제 도착원가 · **🟠 38% · 운영 검증 0**

```
🟢 계산 모듈이 존재한다 — `packages/pricing/`: breakdown · category-cost-policy ·
   price-recommendation · reference-profitability · sellability · unified-price-decision
🟢 `landedCostComposition`(price-hierarchy.ts:535) — 「한국 표시가 + 국제배송비」 /
   「원화 환산 + 국제배송비」를 **구분해서** 말한다
🔴 표준 §5.1 이 **「Recommended Sale Price 현재 미구현(원가·수수료 축 보류)」** 로 적고 있다
🔴 관세·VAT·수수료의 **입력 근거와 검산 재현 증거가 없다** ⟹ ④ 게이트 **0**
```

---

### 전략 7 — MI 판매 판단 · **🟡 69%**

```
🟢 `marketDecisionLines` 상태기계(NO_SAME / SAME_NO_PRICE / PRICED) · main
🟢 판매여부 3상태(ON_SALE / SOLD_OUT / UNKNOWN) · verdict 4종 · main
🔴 **판단 «정확도» 검증 분모가 부족하다** — 국내 확정 SAME 이 2건이다
🟡 CEO 실화면 확인 1회가 WU-140·145·146 이후 계속 대기 중이다
```

---

### 전략 8 — 셀러 판매 여부·판매가 확정 · **🟠 50%**

```
🟢 셀러가 판매가를 바꿀 수 있다 — `channel-edit-model.ts:137` `salePrice: number(values.salePrice,"판매가격")`
   · `channel-field-capability.ts:53` 「판매가격」 · 채널별 edit-adapter(coupang·smartstore)
🔴 MI 근거 → 추천 판매가 연결은 **표시 동결** 상태다(B 금액 비노출)
🔴 「MI 를 보고 → 조정 → 확정 → 등록」 **E2E 검증 증거 없음**
```

---

### 전략 9 — 카테고리 확장 · **⛔ 19% · D5 미결정**

```
🔴 전략 문서 D5 가 **순서 미결정** 이라고 명시 ⟹ CTO·CPO 가 임의 확정하지 않는다
🔴 확대 후보 카테고리의 **카탈로그 행이 0** 이라는 기존 관측이 있다(DB 재확인은 이번 범위 밖)
🟢 공통 엔진은 카테고리 분기가 없다(전략 26행 「단계별 역할을 섞지 않는다」와 정합)
```

---

### 전략 10 — 추가 커머스 채널 · **🟠 15% · 기존 자산은 보존**

```
🟢 등록 route **3개** 존재 — coupang · smartstore · lotteon
🟢 `markSnapshotRegistered` 호출 **2채널**(coupang · smartstore) · 운영 `status=REGISTERED` **42**
🔴 LotteON 은 `pdArtlCd` 로 실등록이 막혀 있다
🔴 「추가」 채널 확장은 **미착수** ⟹ 이 우선순위 자체는 낮다
🟢 전략 §5 대로 스마트스토어·쿠팡은 **재개발하지 않는다** — S8 이후 회귀 검증 대상
```

---

### 전략 11 — B2C 확장 · **🔴 0% · D7 미결정**

데이터 권리·동의·갱신 체계·커버리지·이해충돌·수익모델 전부 미결정. 착수 증거 없음.

---

## 3. 작업 C — 기존 진행 작업 대조

| 작업 | 실제 상태 | 증거 |
|---|---|---|
| **WU-150** | CLOSED — 「화면은 있는데 국내 후보가 검토 대기에 들어가지 못한다」 | `65d2826c` · `docs/WU-150-DOMESTIC-REVIEW-MEASURE.md` |
| **WU-151** | CLOSED — 1줄 제안 **무효** 로 자기정정 · 보호 29건 복원 | `fba30b56` · `WU-151-TREE-HASHES.txt` |
| **WU-152** | CLOSED — 「국내 품번은 없는 게 아니라 **표기가 다르다**」 · 구현 0 | `34f13f1a` · `WU-152-DOMESTIC-CODE-SUPPLY.md` |
| **WU-153** | CLOSED — 저장 경로 정상 · **화면 자격 축이 후보 1건을 대기열에서 뺀다** | `072ec0fb` · `WU-153-DOMESTIC-SAVE-PATH.md` · 27 계약 |
| **WU-154** | STEP 4 완료(`resolveOrigin` 방어) · **STEP 2·3 은 CEO 클릭 1회 + CPO 결정 대기** | `af329ff4` · `WU-154-SAVE-PROOF-AND-DEFENSE.md` · 17 계약 |
| **Smallable** | 🟢 **CLOSED — 현지 통화 획득 불가로 확정** · 라벨까지 배포됨 | 메모 `smallable-local-currency-is-unobtainable` |
| **`a0b3c08`** | 🟢 **origin/main 에 포함** · 2026-09-13 문서 커밋 · 코드 변경 0 | `git merge-base --is-ancestor` 통과 |

🔵 **전략 단계 배치** — WU-150~153 = **S3/S4 의 조사 산출**(재조사 금지) ·
WU-154 STEP 2·3 = **S4 의 선행 1건** · Smallable = **S5 CLOSED** · `a0b3c08` = **S5 배경 기록**.

---

## 4. 작업 D — 공정률 기준선과 「미확인」 목록

공정률 표와 산정식은 `docs/SPRINT-BOARD.md` §3 에 있다(**전체 45.2%**).

🔴 **0% 로 적지 않고 「미확인」으로 남긴 것**

```
① origin/main 기준의 회귀 FAIL 수 — **미측정**. 보호 29건의 내용이 main 과 다르다
   (WU-151/152 복원이 미push) ⟹ 분모가 달라 그대로 비교할 수 없다
② 보류 78건의 blocker 분포 — 영속 칸이 없다(RODM ⑥ ⒠)
③ 국내 링크 중단의 **인과** — 링크 `created_at` 축 미질의(RODM ⑥ ⒟)
④ `weakDropped` 518 의 사유 분해 — 그 칸은 합계뿐
⑤ 한국어 세트/N팩 표기의 COMPOSITION 발화율 — 미측정
⑥ 확대 카테고리 카탈로그 행 수 — 이번 범위에서 DB 를 조회하지 않았다
⑦ 실제 도착원가(관세·VAT·수수료) 검산 재현 — 증거 없음
⑧ 추천 판매가·셀러 확정 흐름 E2E — 증거 없음
```

### 🔴🔴 회귀 기준선 (전수 1회 · 이 branch)

```
Test Files  **16 failed** | 929 passed | 175 skipped (1,120)
Tests       **20 failed** | 11,673 passed | 300 skipped (11,993)   Duration 386s  EXIT=1
```

🟢 **그 20건은 내 18 커밋이 만든 회귀가 «아니다»** — 내 커밋이 건드린 파일은 48개이고
그중 **실패한 13개 테스트 파일은 하나도 없다**(운영 파일은 `candidate-reviews/route.ts` 하나).

**실패 20건의 뿌리 분류**

| 뿌리 | 건수 | 사실 |
|---|---:|---|
| 저장소에 **없는 입력 파일** | 3 | `docs/MI-KIDS-TRIAGE-FEASIBILITY.json` 이 **커밋된 적 없다**(세션 임시 산출물 의존) |
| **죽은 심볼** | 2 | `extractLabeledProductCodes`(복수형)가 존재하지 않는다 → 계약 2건이 검증 안 됨 |
| 원상품 품번 해석 **115 ↔ 112** | 3 | `mce01 C-2` · `uied04 A-1` · `mmcs01 A-1`(표본 8→5) — **CPO 가 기준선 결함으로 분리 기록** 결정 |
| 브랜드 등록부 조회 `MISSING` | 3 | `identity-evidence-api-1` ①-a/b/c — 한글↔라틴 브랜드 비교 축 |
| preserved 산출물 상태 의존 | 7 | `sprint3-gate` B-2/B-3/E-1 · `kids-*` · `mi-code-typology` 등 |
| 문서 문자열 단언 | 2 | `p0channel03-step6` — `docs/` 문서 본문이 바뀌어 깨졌다 |

🔴 **그래서 「회귀 PASS」를 S1 의 진입 조건으로 쓸 수 없다.** 평가 전용 하니스를 회귀에서
분리하는 것이 선행이다(D-TEST-01).

---

## 5. 🔴🔴 정책 충돌 — **조용히 합치지 않았다** (전략 §11 준수)

| ID | 충돌 | 양쪽 근거 |
|---|---|---|
| **D-SAME-01** | 「브랜드+상품명 = 동일상품 **100% 인정**」 ↔ 현행 `PRESUMED_SAME`(= 추정) | 전략 §9 D1 / 표준 §3.1·§3.2 · `cross-seller.ts:1443` |
| **D-SAME-02** | 「브랜드+상품명은 셀러 확인 전 **집계 제외**」 ↔ 현행 **추정 형성대에 집계** | 전략 §9 D1 / 표준 §5.2 ② · `mi-same-candidates.ts:129` · 영향 **78/80** |
| **D-SAME-03** | 「컬러·사이즈·시즌은 필수 일치 조건 아님」 ↔ `COLOR_VARIANT`·`SIZE_SYSTEM` 보류가 SAME 을 막는다 | 전략 §9-A.3 / 표준 §2.2·§3.3 · WU-071(COLOR 제거 시 false SAME **+12**) |
| **D-SET-01** | 「단품↔세트 필수 제외」 ↔ `COMPOSITION` 이 **영문 제목 패턴 전용** | 전략 §9 D2 / `cross-seller.ts:549` |
| **D-DOC-01** | 진입점이 둘이 된다 — `START-HERE.md`(이전 좌표) ↔ `SPRINT-BOARD.md` | `START-HERE.md` 머리말 「두 번째 진입 문서를 만들지 않는다」 |
| **D-DOC-02** | 「표준이 헌장보다 우선」 조항 ↔ 전략 문서가 최상위가 됐다 | `CLAUDE.md §12-0-STANDARD` / 전략 문서 머리 |
| **D-TEST-01** | 평가 전용 하니스가 회귀에 섞여 **보호 artifact 를 다시 쓴다** | 이 보고 §0 · 29/29 재작성 실측 |
| **D3**(보존) | 후보 비저장 ↔ `candidate_reviews` 381행 영속 | 전략 §9 D3 · migration 082 |

🔴 **CTO 는 위 어느 것도 구현·완화·합치지 않았다.**

---

## 6. S1 범위 제안 (🔴 CPO 확정 대기)

🟢 **중복 개발 방지 — S1 에서 «만들지 않는» 것**: 확정/추정 형성대 · 가격 자격 5조건 ·
`AUDIENCE` conflict · `COMPOSITION` conflict · 한국어 audience 토큰. **전부 이미 있다.**

```
S1-A  D-SAME-02 결정 집행 — 「추정 형성대를 국내 시장가 집계에서 빼는가」
      🔴 결정 전에는 구현하지 않는다. CTO 산출은 **반사실 측정 1건**(빼면 무엇이 사라지는가)
S1-B  D-SET-01 — 한국어 세트/N팩 표기의 COMPOSITION **발화율 측정**(구현 아님)
S1-C  D-TEST-01 — 평가 전용 하니스를 회귀에서 분리(위생) · 보호 artifact 재작성 0 을 계약으로 잠근다
S1-D  죽은 계약 2건 복구(`extractLabeledProductCodes`) · 입력 파일 1건 커밋 여부 결정
S1-E  115↔112 축 하나로 정리 — CPO 가 「화면 자격 축 변경 없음」으로 이미 결정했으므로
      **테스트 기준선만** 정합화한다(판정 변경 0)
완료 기준  ① 반사실 수치 제출 ② 회귀가 보호 artifact 를 건드리지 않음을 계약으로 증명
          ③ 운영 코드 변경은 S1-C·S1-D·S1-E 로 한정 ④ 정책 집행은 CPO 승인 뒤
```

---

## 7. 변경 파일

```
신규  docs/SPRINT-BOARD.md
      docs/sprints/SPRINT-00-PLAN.md
      docs/sprints/SPRINT-00-CTO-REPORT.md
      docs/sprints/SPRINT-00-DECISIONS.md
      docs/sprints/SPRINT-00-EVIDENCE.md
변경  **없다** — 제품 코드 0 · 보호 artifact 0(29/29 복원 확인) · START-HERE.md 미접촉
```

## 8. 다음 스프린트 진입 가능 여부

🟡 **조건부 가능.** S1 의 핵심(D-SAME-01/02)은 **정책 결정이지 구현이 아니다.**
CPO 가 D-SAME-02 를 결정하면 S1 은 1주 안에 닫을 수 있고, 결정 전이라면 S1 은
**S1-B~S1-E(위생·측정)만** 수행한다.
