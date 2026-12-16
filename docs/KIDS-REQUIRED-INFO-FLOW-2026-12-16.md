# KIDS 필수정보 흐름 재분석 — R4 거짓 SAME 4건 · 놓친 사람 SAME 9건 (2026-12-16)

> CPO 지시: 「원본 필수정보 → 후보 존재 → 값 비교 → 판정」 흐름으로 R4 실험의 거짓 SAME 4건과
> 활성 27쌍의 놓친 사람 SAME 9건을 다시 분류한다. 판정 기준을 완화하지 않는다.
> 🔴 운영 코드 변경 **0** · DB 0 · 외부 호출 0 · 배포 0. 측정 하니스는
> `apps/admin/src/app/api/price-history/_lib/__tests__/kids-required-info-flow.test.ts` 다.

## 1. 측정 방법

- 입력: 활성 평가 범위(`ACTIVE_SAME05_PAIRS`)의 사람 라벨 쌍 + 파생 DIFFERENT 쌍(0~3단계와 같은 분모).
- 판정: 운영 `judge` 경로 그대로(`withConfidence → attachMatchTruth → 집계 근거`). R4 우회는
  0~3단계와 같은 counterfactual 훅으로만 적용했다(운영 코드는 그대로다).
- 쌍마다 기록한 값:
  - 원본 브랜드·출처(`ORIGINAL` = 원본 페이지에서 읽음 · `REQUIRED` = 값 없음)·품번
  - 후보 브랜드·품번(후보 facts → 없으면 제목·URL 에서 원본 품번 확인)
  - 브랜드 상태: 일치 / 불일치 / 후보 누락 / 원본 누락(`brandsCompatible`)
  - 품번 상태(`compareModelCode`)
  - 현재 판정과 차단 사유 · 우회 판정
- 단계 분류(측정용 정의이며 운영 규칙이 아니다):
  - 원본에 브랜드가 없거나, 품번과 상품명이 모두 없다 → **원본 PASS**
  - 브랜드 불일치 또는 품번 충돌 → **불일치**
  - 현재 판정이 브랜드+품번 / 브랜드+상품명 근거를 냈다 → **일치**
  - 그 외 → **후보 누락**

## 2. 거짓 SAME 4건은 왜 생겼는가

| 쌍 | 사람 | 원본 브랜드(출처) / 품번 | 후보 브랜드 / 품번 | 현재 판정 [차단] | 우회 | 단계 |
|---|---|---|---|---|---|---|
| S6/C50 | DIFFERENT | ∅(REQUIRED) / B226AC117 | Bobo Choses / ∅ | PRESUMED_SAME [BRAND_UNCONFIRMED] | SAME | 원본 PASS |
| S6/C51 | DIFFERENT | ∅(REQUIRED) / B226AC117 | Bobo Choses / ∅ | PRESUMED_SAME [BRAND_UNCONFIRMED] | SAME | 원본 PASS |
| S2/S1-3 | DIFFERENT(파생) | Bobo Choses(ORIGINAL) / B226AC009 | Bobo Choses / ∅ | PRESUMED_SAME [NO_TITLE_OVERLAP] | SAME | 후보 누락 |
| S1/S2-2 | DIFFERENT(파생) | Bobo Choses(ORIGINAL) / B226AC010 | BOBO CHOSES / ∅ | PRESUMED_SAME [NO_TITLE_OVERLAP] | SAME | 후보 누락 |

CPO 질문 세 개에 대한 답:

1. **후보 정보가 없는 것을 일치로 간주했는가 — 예, 4건 모두.** 넷 다 후보 품번이 없다.
   - C50·C51: 원본 브랜드가 없어 브랜드+품번 / 브랜드+상품명 조합이 **성립할 수 없다**.
   - S1-3·S2-2: 후보 품번이 없어 브랜드+품번이 성립하지 않는다. 상품명도 겹치지 않아
     (`NO_TITLE_OVERLAP`) 브랜드+상품명도 성립하지 않는다.
   - 현재 코드는 넷 다 보류(PRESUMED_SAME)로 멈췄다. **보류 게이트를 우회했기 때문에 SAME 이 됐다.**
2. **원본 누락을 AI 추정값으로 채웠는가 — 아니오, 0건.** 원본 출처는 전부 `ORIGINAL` 또는
   `REQUIRED`(값 없음)다. F-3 이 활성 원본 전부에서 이것을 확인한다.
3. **필수정보 비교를 건너뛰었는가 — 예.** 우회한 것은 보류 게이트(`crossSellerReserved`)
   하나다. 그 게이트가 바로 「브랜드 확인 안 됨」·「상품명 불일치」를 SAME 앞에서 멈추는
   자리다. 우회는 그 비교 결과를 무시했다.

🔴 C50·C51(원본 누락)과 S1-3·S2-2(후보 누락)는 **원인이 다르다.** 하나의 UNKNOWN 으로 합치지 않는다.

## 3. 놓친 사람 SAME 9건의 재분류

| 쌍 | 원본 브랜드 / 품번 | 후보 브랜드 / 품번 | 현재 판정 [차단] | 우회 | 단계 |
|---|---|---|---|---|---|
| S1/C27 | Bobo Choses / B226AC010 | ∅ / B226AC010(exact) | PRESUMED_SAME [BRAND_UNCONFIRMED] | SAME | 후보 누락(브랜드) |
| S3/C11 | Bobo Choses / B126AI018 | ∅ / B126AI018(exact) | PRESUMED_SAME [BRAND_UNCONFIRMED] | SAME | 후보 누락(브랜드) |
| S3/C37 | Bobo Choses / B126AI018 | ∅ / B126AI018(exact) | PRESUMED_SAME [BRAND_UNCONFIRMED] | SAME | 후보 누락(브랜드) |
| S1/S1-4 | Bobo Choses / B226AC010 | Bobo Choses / ∅ | PRESUMED_SAME [FIT] | SAME | 후보 누락(품번) |
| S1/S1-1 | Bobo Choses / B226AC010 | BOBO CHOSES / ∅ | SIMILAR | SIMILAR | 후보 누락(품번) |
| S2/S2-1 | Bobo Choses / B226AC009 | BOBO CHOSES / ∅ | SIMILAR | SIMILAR | 후보 누락(품번) |
| S3/S3-1 | Bobo Choses / B126AI018 | Bobo Choses / ∅ | SIMILAR | SIMILAR | 후보 누락(품번) |
| S6/C14 | ∅(REQUIRED) / B226AC117 | BOBOCHOSES ボボショーズ / B226AC117(exact) | PRESUMED_SAME [BRAND_UNCONFIRMED] | SAME | 원본 PASS |
| S1/S1-7 | Bobo Choses / B226AC010 | Bobo Choses / B226AB046 | CONFLICT | CONFLICT | 불일치(품번) |

집계: **후보 누락 7 · 원본 PASS 1 · 불일치 1 · 일치 0.**

- 후보 누락 7건은 둘로 갈린다.
  - **후보 브랜드 누락 3건(C27·C11·C37)**: 품번은 exact 다. 후보 페이지에서 브랜드만 확인되면
    브랜드+품번이 성립한다.
  - **후보 품번 누락 4건(S1-4·S1-1·S2-1·S3-1)**: 브랜드는 일치한다. 남은 길은 브랜드+상품명이다.
    셋(S1-1·S2-1·S3-1)은 상품명 근거가 부족해 SIMILAR 이다. S1-4 는 FIT 차이로 보류됐다.
- 원본 PASS 1건(C14): 원본 S6 의 브랜드를 페이지에서 읽지 못했다. 새 흐름에서는 판정하지 않는다.
  해결은 **원본 브랜드 확보** 이고 기준 완화가 아니다.
- 불일치 1건(S1-7): kids↔baby 라인 품번 차이다(WU-069 HOLD 와 같은 질문). 이번에 손대지 않는다.

🟢 **후보 누락 6건과 원본 PASS 1건이 Sprint 3 의 HTML 요청 목록과 그대로 겹친다**
(C11·C37·C14·S1-1·S2-1·S3-1 + C14 원본). 즉 개선 지점은 판정 기준이 아니라
**원본·후보 페이지에서 필수정보를 정확히 읽는 것** 이고, 그 증거가 HTML 캡처다.
C27(beaumonde)은 구조화 데이터가 없는 JS 렌더 사이트라 HTML 목록에 없다.

## 4. 필수정보와 누락 처리 — 기존 확정 정책 대조

새 필수조건은 추가하지 않았다. 아래는 이미 확정된 문장을 이 흐름에 맞춰 나열한 것이다.

| 흐름 단계 | 근거가 되는 기존 정책 | 현재 코드의 대응 |
|---|---|---|
| 필수정보 = 브랜드 · 품번 · 상품명 | 전략 §3 | cross-seller 의 brand / modelCode / title 축 |
| AI 추정값은 페이지 확인값이 아니다 | 전략 §3 · D4 | 원본 출처 `ORIGINAL`/`REQUIRED` 만 있음(AI 0) |
| SAME = 브랜드+품번 또는 브랜드+상품명 | §9-A ① | `identityBasis` |
| 원본에 브랜드가 없으면 판정하지 않는다 | §9-A ① 의 두 조합이 **모두 브랜드를 요구** 하므로 그 귀결이다 | 현재는 PRESUMED_SAME + `BRAND_UNCONFIRMED` 보류 |
| 원본 품번만 없으면 PASS 가 아니다(상품명 경로가 남는다) | D4(미결) | 브랜드+상품명 경로로 계속 판정 |
| 후보에 필수정보가 없으면 보류 | 전략 §3(「실제 페이지에서 확인된 정보로 판정」) | PRESUMED_SAME / SIMILAR 보류 |
| 키즈↔성인, 단품↔세트·N팩은 우선 제외 | D2 · §9-A ② | 기존 D2 규칙 |
| 브랜드+상품명 SAME 은 셀러 확인 전 집계 제외 | D1 | SELLER_CONFIRMATION_REQUIRED |

정책 판단이 필요한 지점 셋(CTO 가 결정하지 않았다):

1. **원본 누락과 후보 누락이 같은 차단 사유로 합쳐져 있다.** `BRAND_UNCONFIRMED` 가
   원본 브랜드 없음(C50·C51·C14)과 후보 브랜드 없음(C27·C11·C37)을 **같은 이름** 으로 낸다.
   CPO 가 요구한 구분을 화면·로그에 반영하려면 사유를 둘로 나눠야 한다. 판정 결과는 바뀌지 않는다.
2. **「원본 PASS」를 운영 동작으로 만들지 여부.** 지금은 보류로 남고 셀러에게 후보가 보인다.
   PASS 로 바꾸면 검색과 판정을 하지 않는다. D4(원본 품번 보완)와 맞닿은 결정이다.
3. **「후보 필수정보 불일치 → DIFFERENT」 행.** 시스템에는 DIFFERENT 판정이 없고 CONFLICT 가 그 자리다.
   헌장 §5-D 는 「항목 하나의 불일치만으로 다른 상품이라 단정하지 않는다」고 한다.
   S1-3·S2-2 처럼 상품명만 어긋난 경우를 DIFFERENT 로 볼지 보류로 볼지는 CPO 판단이다.

## 5. 결론

- 새 흐름을 그대로 적용하면 R4 거짓 SAME 4건은 **전부 생기지 않는다**(원본 PASS 2 · 후보 누락 보류 2).
- 그러나 **새 흐름만으로 재현율은 오르지 않는다.** 현재 코드가 이미 그 4건을 보류로 멈추고 있고,
  놓친 9건 중 8건도 같은 이유(원본·후보 누락)로 보류된다. 사람 SAME 재현은 **8/17 그대로** 다.
- 재현율을 올리는 길은 **증거 확보** 다.
  - 원본 S6 브랜드 확보 → C14
  - 후보 브랜드 확보 → C27·C11·C37
  - 후보 품번 또는 상품명 근거 확보 → S1-1·S2-1·S3-1·S1-4
  - 이 중 7건의 HTML 은 Sprint 3 에서 요청해 두었다.

## 6. 검증

- 테스트 3건 PASS. F-1 은 4건의 단계를, F-2 는 9건의 단계 집계(후보 누락 7 · 불일치 1 · 원본 PASS 1)를 고정했다.
- 변이 확인(둘 다 실행 후 원상 복구 · 바이트 동일 확인):
  - M1 「일치 근거가 없어도 일치로 분류」 → **2 FAIL**
  - M2 「원본 PASS 조건 제거」 → **2 FAIL**
- 운영 코드 변경 0. 회귀 · typecheck · build 결과는 커밋 보고에 적는다.

## 7. 후속 — 원본/후보 브랜드 미확인 사유 분리(CPO 승인 2026-12-16)

CPO 결정: A(사유 분리) 승인 · B(원본 PASS 운영화) 보류 · C(DIFFERENT 신설) 불승인.
이번 구현은 **A 하나** 다. B·C 와 품번·상품명 사유 분리는 하지 않았다.

### 무엇이 바뀌었나

| | 전 | 후 |
|---|---|---|
| 원본 브랜드 없음(C50·C51·C14) | `BRAND_UNCONFIRMED` | `SOURCE_BRAND_UNCONFIRMED` — 화면 「원본 브랜드 미확인」 |
| 후보 브랜드 없음(C27·C11·C37) | `BRAND_UNCONFIRMED` | `CANDIDATE_BRAND_UNCONFIRMED` — 화면 「후보 브랜드 미확인」 |
| 둘 다 없음 | `BRAND_UNCONFIRMED` | `SOURCE_BRAND_UNCONFIRMED` 하나(흐름 1단계가 먼저) · 후보 상태는 detail 에 남김 |

- 생산자: `packages/crawler/src/comparison-search/cross-seller.ts`.
  - 원본/후보는 정렬된 `x`/`y` 가 아니라 **호출 인자 순서**(`a` = 원본, `b` = 후보)로 가른다.
- 부류 술어 owner: `packages/crawler/src/comparison-search/brand-unconfirmed.ts`(의존성 0).
  - `isBrandUnconfirmedBlocker` 는 옛 이름까지 셋을 같은 부류로 읽는다. 저장된 과거 기록·fixture 와 호환된다.
- 소비자 셋을 그 술어로 바꿨다.
  - 집계 근거: `domestic-price-aggregation-basis.ts`
  - 셀러 확률: `seller-probability.ts` — 상태는 UNKNOWN 그대로, 문장만 「원본/후보 브랜드를 확인하지 못했습니다」.
  - 화면 말: `blocker-text.ts` — 라벨 두 개 추가, 둘 다 브랜드 축.
- 로그: 운영 로그(`[C06R-row] … blk=`)는 토큰을 그대로 찍으므로 별도 수정 없이 새 이름이 나온다.

### 결과가 바뀌지 않았다는 증거

- `kids-brand-unconfirmed-split.test.ts` U-2: 활성 쌍 전부(라벨 + 파생)에서 새 토큰을 옛 이름으로 되돌린 판정과 비교했다.
  - 비교 칸: verdict · matchTruth · identityBasis · evidenceClass · 집계 근거 · 집계 자격.
  - 결과: **모든 칸이 같다.**
  - 분리 토큰이 붙은 쌍이 0 이면 실패하도록 해서 공허한 통과를 막았다.
- U-4: 셋 모두 「관측된 차이」가 아니고, 집계 근거상 「브랜드 미검증」이고, 해외 금액 제외 사유가 아니다(옛 이름과 같음).
- 변이 4종 전부 실패 → 복구:
  - M1 옛 이름으로 되돌림
  - M2 원본/후보 뒤바꿈
  - M3 집계 집합에서 새 이름 누락
  - M4 셀러 확률이 옛 이름만 읽음

### 기존 계약 갱신(정책 변경에 따른 것)

- 「브랜드 미확인」 토큰을 글자로 단언하던 계약 14개 파일이 실패했다.
  - 전부 **어느 쪽인지까지** 단언하도록 바꿨다(약화가 아니라 강화).
  - verdict·tier·집계 단언은 한 줄도 바꾸지 않았다.
- `stage7-2 C-3` 가드(관측된 차이 분류표 구간에 「브랜드 미확인」 금지)가 내 re-export 를 잡았다.
  - 가드를 풀지 않고 re-export 를 그 구간 밖으로 옮겼다.
- 보존 산출물 `preserved/kids-identity-strategy-stabilization.json` 의 blocker 어휘가 새 두 이름을 반영한다.

### 남은 것

- 저장된 과거 기록에는 옛 이름이 그대로 있다. 화면에는 「브랜드 미확인」으로 나온다. 소급 수정하지 않는다.
- 품번·상품명의 원본/후보 누락 구분은 이번 범위가 아니다.
  - 구조상 같은 방식(생산자에서 인자 순서로 가르고, 부류 술어 하나로 소비)으로 확장할 수 있다.
- HTML 캡처가 없는 7건(C11·C37·C14·S1-1·S2-1·S3-1·C14 원본)은 여전히 **미측정** 이다.
