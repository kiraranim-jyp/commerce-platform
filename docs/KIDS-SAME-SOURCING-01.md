# KIDS-SAME-SOURCING-01 — 동일상품 데이터 정확성 · 해외 최저 소싱 원가 · MI 연결 (2026-12-17)

- 기준 커밋 `eb8a7693`
- CPO 후속 지시 「KIDS MI 핵심 개발 전환」 구현분이다.
- 🔴 **커밋하지 않았다**(CPO 지시) · DB 0 · 마이그레이션 0 · 배포 0 · 네트워크 0.
- 선행 조사 `docs/KIDS-REQUIRED-INFO-SAME-PRICE-FLOW-2026-12-17.md`.

## 0. 검증 등급 — 섞지 않는다

| 등급 | 상태 |
|---|---|
| 구현 | 🟢 A · B · C |
| 오프라인 검증 | 🟢 규칙 테스트 · 실제 수집 기록(원본 5 · 후보 기록) 대입 · 변이 5종 · 회귀 |
| 실제 페이지 검증 | 🔴 미실행 — 네트워크 접근이 종료됐다(C14-HOLD-NEXT-01) |
| Production 검증 | 🔴 미실행 — 배포 승인 사안 |

## 1. A — 국내 브랜드 칸의 판매처 이름

**문제**
- biskuit.kr 은 JSON-LD `Product.brand` 와 `og:site_name` 이 둘 다 「비스킷」(샵 이름)이다(WU-143 실측).
- 상품명은 「[보보쇼즈] … B226AC009 - 비스킷」이다.
- 그래서 `facts.brand = "비스킷"` 이 되어 BRAND_MISMATCH 가 났다.

**구현** — `product-url-facts.ts` `isSellerNameInBrandField` + `brandFromHtml` 한 줄.

**발화 조건**(셋이 동시에 성립할 때만)
1. 칸 값이 같은 페이지의 `og:site_name` 과 같다.
2. 상품명 자리(og:title · `<title>` · 첫 `<h1>`)에 등록 브랜드 별칭이 있다.
3. 그 등록 브랜드가 칸 값과 다르다.

**동작**
- 칸을 버리면 기존 상품명 경로(WU-151)가 그대로 돈다. 새 대체값을 만들지 않는다.

**보호**
- 브랜드 공식몰(사이트 이름 = 브랜드)은 그대로다.
- 상품명에 등록 브랜드가 없으면 칸을 버리지 않는다(미등록 브랜드 공식몰 보호).
- 칸 값이 사이트 이름과 다르면 칸이 이긴다.
- 원본 Evidence 는 손대지 않는다(칸의 원문은 PAGE_BRAND_FIELD 로 남는다).

**효과 — 정직하게 적는다**
- 데이터 품질: 판매처 이름이 브랜드로 «확정»되는 경로를 막았다.
- 동일상품 회수: **0**.
  - biskuit 은 브랜드가 바로잡혀도 한글 상품명 ↔ 영문 원본의 `NO_TITLE_OVERLAP` 이 남는다.
  - WU-164 반사실 측정과 같다: 브랜드만 바꿔도 SIMILAR 유지, 거짓 SAME 증가 0.
- 활성 27쌍 중 국내 쌍은 C27 하나뿐이다 ⟹ 활성 표본 수치는 변하지 않는다.

## 2. B — 구매 가능한 해외 최저 도착 원가

**구현** — 새 순수 함수 `overseas-sourcing-cost.ts` `selectLowestSourcingCost`.
- 판정·가격 신뢰도·시장·재고를 다시 만들지 않는다. 기존 owner 값을 읽기만 한다.

**도착 원가**
- 원본 원가와 **같은 함수**(`computePriceBreakdown`)·같은 비용 입력·같은 환율로 계산한다.
- 원본은 기존 원가 owner 가 낸 `cost.landedCostKrw` 를 그대로 받는다(원가 규칙 두 벌 금지).

**소싱 후보 자격** — 하나라도 어긋나면 제외하고 사유를 남긴다.

| 제외 사유 | 조건 |
|---|---|
| `NOT_OVERSEAS_MARKET` | 시장이 해외가 아니다 |
| `IDENTITY_NOT_SAME` | 동일상품 미확정(PRESUMED_SAME 포함) |
| `PRICE_TIER_EXCLUDED` · `DISQUALIFYING_BLOCKER` | 가격 자격 없음 |
| `NO_PRICE` · `PRICE_UNVERIFIED` | 가격 없음 · 확인가 아님 |
| `CURRENCY_UNCERTAIN` | 통화 불확실 — 해외 후보의 KRW 표시가 포함(P1) |
| `SOLD_OUT` | 품절 |
| `AVAILABILITY_UNKNOWN` | 판매 가능 미확인 — 모르는 것을 판매 중으로 세지 않는다 |
| `NO_EXCHANGE_RATE` | 환율 없음 |

- Smallable 통화 CLOSED 결정은 그대로다. 통화를 바꾸거나 추정하지 않는다.

**실제 수집 기록 대입**(환율 고정표 · 오프라인 · 금액은 실제 원화가 아니다)

| 원본 | 판정된 후보 | 소싱 자격 통과 | 선택 | 주요 제외 사유 |
|---|---:|---:|---|---|
| S1 B226AC010 | 10 | 1 | 원본 junioredition GBP 37 | 미확정 5 · 판매 미확인 2 · 해외 아님 1 · 미확인가 1 |
| S2 B226AC009 | 14 | 2 | 원본 junioredition GBP 37 | 미확정 6 · 해외 아님 3 · 판매 미확인 2 · 미확인가 1 |
| S3 B126AI018 | 1 | 0 | 원본 GBP 21.6 | 미확정 1 |
| S5 Pèpè | 0 | 0 | 원본 GBP 119 | — |
| S6 B226AC117 | 3 | 0 | 원본 bobochoses.co.jp JPY 26,400 | 미확정 2 · 판매 미확인 1 |

- 자격을 통과한 해외 후보(S1 1 · S2 2)는 전부 원본보다 싸지 않았다. 원본 자체가 리테일러(junioredition) 최저가권이다.
- 선택·자격 통과 후보 중 사람 DIFFERENT **0** · PRESUMED_SAME **0** · 품절 **0** · KRW **0**.

## 3. C — MI 연결

- `computeMarketIntelligence` 응답에 두 칸을 더했다:
  - `sourcingCost` — 선택 · 후보 · 제외 사유 · 원본 대비 절감액
  - `sourcingRecommendation` — 그 원가로 만든 CASE · 추천가 · 최저가 · 예상 마진 · 순이익 · 소싱처 URL
- 🔴 **공식 CASE·판정·`price_alerts` 는 한 글자도 바뀌지 않았다.** 공식 CASE 는 여전히 원본 원가다(계약 C-2).
- 국내 소싱 상품이면 두 칸은 `null` 이다.
- 국내 시장가는 기존 집계 자격 그대로다(SAME + 품번 근거). 새 국내 집계 0.
- 데이터가 부족하면 `selected = null` → `sourcingRecommendation = null`(판단 불가).

## 4. 검증

| 항목 | 결과 |
|---|---|
| 신규 테스트 `kids-same-sourcing.test.ts` | 20/20(A 5 · B 규칙 11 · 실제 기록 2 · 배선 2) |
| 변이 M1 판매 미확인 허용 | 3 FAIL |
| 변이 M2 PRESUMED_SAME 허용 | 2 FAIL |
| 변이 M3 KRW 허용 | 1 FAIL |
| 변이 M4 공식몰도 버림 | 1 FAIL(1차에 통과 → 단언 보강) |
| 변이 M5 판매처 이름 검사 제거 | 1 FAIL |
| typecheck | admin 0(c27 테스트의 8건도 null 가드로 해소 · 단언 불변) · crawler 5(기준선) |
| 회귀 1차 | 새 실패 3 — 내 코드가 계약 셋을 어겼다(새 테스트의 영구 제외 브랜드 직접 언급 · 도우미 위치 · 주석의 차단 토큰). 가드는 그대로 두고 내 코드를 옮겼다 |
| 회귀 2차 | 실패 20파일/57건 — 기준선과 완전 동일 · 새 실패 0 |

## 5. CPO 결정이 필요한 것(구현하지 않았다)

1. **공식 CASE 의 원가 입력을 `sourcingCost.selected` 로 바꿀지.**
   - 전 상품의 CASE·추천가·판정이 바뀐다.
   - 지금은 나란히 내기만 한다.
2. **「판매 가능 미확인」을 제외로 둘지.**
   - 해외 판정 26건 중 재고 확인은 7건뿐이다.
   - 엄격 규칙이라 소싱 후보가 줄어든다.
3. **P1 해외 통화**: 접속 위치에 따라 바뀌는 6건은 지금 「통화 불확실」로 빠진다.
   - 현지 통화를 명시해 받는 공통 수집 경로는 실제 페이지 검증이 필요하다(네트워크 종료 상태).
4. **브랜드+상품명 SAME(품번 없음)을 소싱 원가 후보로 쓸지.**
   - 지금은 SAME 이면 포함한다. D1 은 국내 시장가에만 적용된다.
5. **P3 접두 없는 품번 · P4 해외 집계 품절 게이트**: 정책 사안 그대로.

## 6. 남은 한계

- 실제 페이지·Production 검증 0.
- 다른 KIDS 브랜드 표본 0(사실상 Bobo Choses 단일).
- 해외 최저 소싱가가 원본보다 싼 실례가 현재 기록에 **없다** ⟹ 「더 싼 곳을 찾아 원가가 낮아진다」는 실제 데이터로 아직 증명되지 않았다(규칙 테스트로만 증명).

## 7. CPO 결정 반영(2026-12-17 · 2차)

| CPO 결정 | 반영 |
|---|---|
| ① 공식 CASE 원가 교체 보류 | 공식 CASE 불변(계약 C-2). 해외 소싱 기준 CASE 는 `sourcingComparison.sourcingCase` 로 **병행** · 두 CASE 차이(`caseDiffers`)와 이유(`reason`) 표시 |
| ② 재고 미확인 | 공식 최저가에서 제외 · `referenceOptions`(참고 후보)로 따로 보존 · 제외 사유 `AVAILABILITY_UNKNOWN` 도 남긴다 |
| ③ 배송비·관세·부가세 | 비용 줄마다 `ACTUAL / ESTIMATED / UNKNOWN` 과 근거를 단다. 계산 불가는 **null**(0 아님). 도착 원가 = 상품가+배송비+관세·부가세 · 한 줄이라도 모르면 `INCOMPLETE` |
| ④ NAME_ONLY | 근거 분류 owner(`domesticAggregationBasis`)의 CODE_CONFIRMED · SELLER_CONFIRMED · NAME_ONLY 만 소싱 후보 · `identityBasis` 로 표시. AXIS_SCORE 등은 `IDENTITY_BASIS_INSUFFICIENT` 로 제외 · 국내 집계 정책은 불변 |
| ⑤ 통화 불확실 | 해외 후보의 KRW · 형식 불명 통화는 제외(`CURRENCY_UNCERTAIN`) |

**새로 확인된 사실**
- KIDS 관세·부가세는 현재 카테고리 비용 정책(`KIDS_FASHION`)에서 「확인 필요」다. 그래서 `resolveBuyerImportCharge` 의 총액이 null 이다.
  - ⟹ KIDS 는 세금 포함 도착 원가를 **어느 상품도 계산할 수 없다**. 기록 대입 5개 원본 전부 `lowestLandedCost = null`.
  - ⟹ 소싱 CASE 는 상품가 최저 후보로 만들고, 근거 칸에 `PRODUCT_PRICE_TAX_UNKNOWN` 을 적는다. 「최저 도착 원가」로 표시하지 않는다(CPO §7-4).
  - 공식 CASE 도 원래 세금을 원가에 넣지 않는다(같은 자로 비교).
- 배송비는 셀러 기본값을 모든 판매처에 같이 쓴다 ⟹ 항상 `ESTIMATED`. 판매처별 실제 배송비는 수집되지 않는다.
- 세일가·정상가: 후보 가격은 표시가 하나다(`priceKind: DISPLAYED`).
- 옵션 호환성: 대상·구성(D2)까지만 확인된다. 사이즈 겹침은 후보 데이터에 사이즈가 실리지 않아 미확인이다(`D2_CHECKED_SIZE_UNVERIFIED`).
- 기록 대입에서 `NO_EXCHANGE_RATE` 2건 — 오프라인 고정 환율표에 없는 통화다. 운영은 실시간 환율을 쓴다.

**기록 대입 결과**

| 원본 | 공식 소싱 후보 | 참고(재고 미확인) | 상품가 최저 | 원본보다 싼 해외 후보 |
|---|---|---|---|---|
| S1 | scoutandcokids GBP 37(품번) | cissywears GBP 37 | 원본 GBP 37 | 없음 |
| S2 | thefrontshop USD 58 · scoutandcokids GBP 37(둘 다 품번) | tinyapple USD 58 | 원본 GBP 37 | 없음 |
| S3 | — | — | 원본 GBP 21.6 | 없음 |
| S5 | — | — | 원본 GBP 119 | 없음 |
| S6 | — | bobochoses.com EUR 120 | 원본 JPY 26,400 | 없음 |

- 🔴 **원본보다 싼 해외 후보 사례 0** ⟹ CPO 기준대로 「개선 효과 미입증」이다.

**검증**

| 항목 | 결과 |
|---|---|
| 신규 테스트 | 26/26 |
| 변이 R1 재고 미확인을 공식으로 | 3 FAIL |
| 변이 R2 관세 null 을 0 으로 | 3 FAIL |
| 변이 R3 근거 불충분 허용 | 1 FAIL |
| 변이 R4 NAME_ONLY 거부 | 1 FAIL |
| 변이 R5 추정을 실제로 표시 | 1 FAIL |
| 회귀 3차 | 20/57 — 기준선과 완전 동일 · 새 실패 0 |
| typecheck | admin 0 · crawler 5(기준선) |
| build | 성공 |
