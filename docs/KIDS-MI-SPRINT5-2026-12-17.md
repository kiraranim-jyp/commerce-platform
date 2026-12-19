# KIDS MI SPRINT 5 — 운영 소싱 데이터 연결 및 비용 신뢰도 개선 (2026-12-17)

기준: SPRINT 4 종료 · 실제 페이지 접근 승인 환경 없음 · commit/push/merge/deploy 없음.

## 1. 데이터 흐름과 끊긴 지점 (STEP 1)

```
후보 페이지 수집 (product-url-facts.ts)
  Shopify JSON  body.options  ─┐
  HTML <option>               ─┴→ extractOptionEvidence / 페이지 증거
                                   → ProductFacts.evidence.SIZE (location "OPTION")   🟢 이미 있었다
판정 (judgeDomesticCandidate) → best.facts.evidence                                   🟢 살아 있다
transientEvidenceSink.push (run-domestic-price-check.ts)                              🔴 여기서 끊겼다
  → GeminiTransientEvidence 에 사이즈 칸이 없었다
market-intelligence.ts → evaluateOverseasSourcing(candidates[].sizes = null 고정)
  → 운영에서는 모든 해외 후보가 「사이즈 호환 미확인」 참고 후보
```

- 사이즈가 없을 때 기존 분류는 그대로다. 사이즈를 알 수 없으면 「사이즈 호환 미확인」 참고 후보로 분류하고, 공식 후보에서는 빠진다.
- 저장분 복원 경로(GET · `savedCandidateRowsToEvidence`)에는 사이즈 칸이 없다. 그래서 GET 응답에서는 사이즈가 계속 미수집(null)이다(아래 §6 미측정 항목).

## 2. 변경 지점 (STEP 2)

| 파일 | 변경 |
|---|---|
| `overseas-sourcing-cost.ts` | `listedSizeOptions(evidence)` 신설. 사이즈 증거 중 위치가 OPTION(구매 선택지)인 것만 꺼낸다. 같은 뜻의 표기는 한 번만 넣고, 없으면 null을 반환한다 |
| `run-domestic-price-check.ts` | `GeminiTransientEvidence.sizes?`(optional) 추가. sink에 `sizes: listedSizeOptions(best.facts?.evidence)` |
| `market-intelligence.ts` | 판정 입력 목록(Pick)에 `"sizes"`를 추가했다. `overseasSizesByUrl` 맵을 거쳐 소싱 평가에만 전달한다 |

**지킨 계약**
- 사이즈 호환 = 공식 후보로 평가할 수 있다.
- 사이즈 미확인 = 참고 후보.
- 표기 체계가 다르면(NO_OVERLAP_FOUND) 불일치로 단정하지 않고 참고 후보로 둔다.
- Identity SAME 판정, 가격 집계 자격, 국내 집계는 바뀌지 않는다. MI 안에서 `e.sizes`를 읽는 곳은 1곳뿐이며, 계약 테스트 S-5가 이를 고정한다.
- 제목이나 설명문에 나온 사이즈 문구는 쓰지 않는다. 구매 선택지가 아니기 때문이다.
- 선택지 목록은 「재고가 있는 사이즈」가 아니다. 판매여부는 soldOut 축이 따로 본다.

## 3. 사이즈 전달 전후 · 소싱 분류 변화 (저장된 기록 데이터 기준 · sample 원본 5)

| 원본 | 전달 전 공식 | 전달 후 공식 (B-9 스냅샷) | 참고 |
|---|---|---|---|
| S1 | 0 | scoutandcokids GBP 37 | cissywears (재고 미확인) |
| S2 | 0 | thefrontshop USD 58 · scoutandcokids GBP 37 | tinyapple (재고 미확인) |
| S3 · S5 · S6 | 0 | 0 | S6 bobochoses.com EUR 120 (재고 미확인) |

- 전달 전에는 사이즈가 항상 null이었다. 그래서 운영 기준 공식 후보는 0건이었다.
- 전달 후 공식 후보는 3건이다. 사람이 DIFFERENT로 판정한 후보는 0건이다(B-8).
- 🔴 공식 후보의 사이즈 값은 저장된 기록(STEP4 `fields.size`)을 쓴 것이다. 실제 판매처 페이지에서 지금 같은 값이 나오는지는 **미측정**이다(접근 환경 없음).

## 4. 비용 신뢰도 (STEP 3)

비용을 6항목으로 나눴다. 항목마다 상태가 붙는다: `ACTUAL`(실제 확인) · `SELLER_PROVIDED`(셀러 입력) · `ESTIMATED`(추정) · `UNKNOWN`(근거 없음).

| 항목 | 운영 MI 값 | 상태 |
|---|---|---|
| 상품 가격 | 판매처 표시가 × 실시간 환율 | ACTUAL (환율이 추정치면 ESTIMATED) |
| 판매처 배송비 | 셀러 입력값 또는 기본값을 모든 판매처에 동일 적용 | SELLER_PROVIDED / ESTIMATED |
| 관세 | `resolveBuyerImportCharge` 의 duty 줄 | 금액 있으면 ESTIMATED · KIDS 는 **UNKNOWN**(확인 필요) |
| 부가세 | 같은 owner 의 vat 줄(관세와 합치지 않는다) | 같음 |
| 결제·환전 수수료 | 근거 없음 | **UNKNOWN** |
| 구매대행 수수료 | 구매 방식(직구·대행) 미확정 | **UNKNOWN** |

- 도착 원가는 6항목이 **모두** 금액을 가질 때만 만든다. UNKNOWN 항목은 금액이 실려 와도 합산하지 않는다(K-1).
- 도착 원가 상태: 6항목이 모두 ACTUAL이면 ACTUAL, 6항목이 모두 금액을 가지면 ESTIMATED, 하나라도 없으면 INCOMPLETE.
- 미확인 항목 목록(`unknownCostLines`)은 응답에 그대로 실린다.
- 🔴 결과적으로 운영에서 도착 원가는 **모든 카테고리에서 만들어지지 않는다**(결제·대행 수수료가 UNKNOWN). 소싱 CASE는 상품가+배송비로 만들고, 근거 칸에 `PRODUCT_PRICE_COSTS_INCOMPLETE`로 적는다. 공식 CASE(원본 원가)는 바뀌지 않았다.

## 5. 실제 가격 절감 측정 가능 여부

- 측정할 수 없다. 이유는 셋이다.
  1. 관세·부가세(KIDS), 결제·환전 수수료, 구매대행 수수료가 UNKNOWN이다.
  2. 판매처별 실제 배송비가 수집되지 않는다.
  3. 현재 가격을 다시 확인할 접근 환경이 없다.
- 기록 데이터 기준으로 원본보다 상품가가 싼 해외 공식 후보는 **0건**이다.
- 「해외 소싱이 원본보다 싸다」는 증명되지 않았다.

## 6. 미측정 · 한계

| 항목 | 상태 |
|---|---|
| 실제 판매처 페이지에서 사이즈 선택지가 나오는가 | 미측정 (접근 환경 없음 · 확인한 것은 추출기 단위까지) |
| GET(저장분 복원) 응답의 사이즈 | 칸 없음 ⟹ 미수집. 저장 스키마 변경이라 이번 범위 밖 |
| 판매처별 실제 배송비 · 결제/환전 수수료 · 구매대행 수수료 | 근거 수집 경로 없음 |
| KIDS 관세·부가세 공식 근거 | 없음 (확인 필요 유지) |
| 신규 원상품 11개 | SPRINT 4 그대로 미측정 |

## 7. 검증

| 축 | 결과 |
|---|---|
| 신규·갱신 테스트 | `kids-same-sourcing.test.ts` 38 passed (S-1~S-5 · K-1~K-4 신규) |
| 변이 Z3~Z7 | 전부 FAIL 로 잡혔고 원상복구 뒤 PASS · 원본과 바이트 동일 확인 |
| 전체 회귀 | 실패 20파일 / 57건 — 기준선과 **동일**(신규 0 · 해소 0) |
| typecheck | admin 0 · crawler 5(기준선) |
| build | `next build` EXIT=0 |

변이 목록: Z3 OPTION 위치 필터 제거 · Z4 sink 사이즈 null · Z5 UNKNOWN 합산 · Z6 결제수수료 0·추정 · Z7 MI 사이즈 null.
