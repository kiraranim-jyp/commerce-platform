# KIDS MI — 필수정보 → 동일상품 → 가격 비교 연결 조사 (2026-12-17)

- CPO 작업 방향 정정(2026-12-16) 「HTML/JSON 필수정보 기반 동일상품 비교 우선」의 조사 결과다.
- 기준 커밋 `eb8a7693`.
- 조사 전용이다. 운영 코드 변경 0 · DB 0 · 네트워크 0 · 배포 0.
- 새 측정을 만들지 않았다. 저장소에 이미 있는 실제 수집 기록을 현재 코드 경로에 대조했다.

## 0. 자료와 분모

**자료**

| 대상 | 자료 | 규모 |
|---|---|---|
| 원본 | `fixtures/wu-059-gt-facts.json` `origins` — 운영 `canonicalProduct` | 활성 5개(S1·S2·S3·S5·S6) · Main Story S4 제외 |
| 후보 | `docs/identity-gt-master/STEP4-EVIDENCE.json` — 운영 추출기로 실제 fetch 한 기록 | 고유 URL 64개 · Main Story 제외 |

**후보 64개 구성**

| 구분 | URL | 접근 실패 | 판정까지 간 것 |
|---|---:|---:|---:|
| 국내 | 10 | 1 | 4 |
| 해외 | 54 | 10(리다이렉트 5 · 미도달 5) | 26 |

- 국내 = `.kr` 도메인 또는 국내 판매처(donokids · luxboy).

**표의 상태 기호**

| 기호 | 뜻 |
|---|---|
| A | 페이지에 있고 추출됨 |
| B | 페이지에 있으나 추출 안 됨 |
| C | 페이지에 없음 |
| D | 접근 실패 |

- 「모호」 「AI 추정」은 이 기록에 **0건**이다. AI 추정값을 판정 입력으로 쓰는 경로가 없다.

🔴 이 표본은 사실상 Bobo Choses 단일 브랜드다. 다른 브랜드로 일반화하지 않는다.

## 1. 필수정보 표

| 필수정보 | 원본(5) | 국내 후보(10) | 해외 후보(54) | 실제 추출 필드 | 동일상품 사용 | 가격 계산 사용 |
|---|---|---|---|---|---|---|
| 브랜드 | A 4 · C 1(S6) | A 6 · C 3 · D 1 🔴 A 중 1건은 샵 이름 「비스킷」 | A 42 · B 2 · C 5 · D 5 | `canonicalProduct.brand` · 후보 `facts.brand`(`brandFromHtml` · Shopify vendor) | ✅ 핵심 | — |
| 상품명 | A 5 | A 9 · D 1 | A 44 · B 5 · D 5 | `title` | ✅ 핵심(브랜드+상품명) | — |
| 품번 | A 4 · C 1(S6) | 전용 칸 C 9 · D 1 · 🟢 제목 안에 품번 4 | A 25 · C 24 · D 5 · 제목 안 1 | `sku` · 후보 `brandModelCode`(전용 칸 또는 제목·URL 확인) | ✅ 핵심(브랜드+품번) | ✅ 국내 집계 자격(D1) |
| 가격 | A 5 | A 7 · C 2 · D 1 | A 44 · C 5 · D 5 | `price` · Shopify `variants[0].price` · JSON-LD `offers.price` | — | ✅ |
| 통화 | A 5(GBP 4 · JPY 1) | KRW 7/7 | 44건 있음 · 🔴 **6건은 접속 위치에 따라 바뀜** | `price_currency` · `priceCurrency` | — | ✅ |
| 옵션(사이즈) | A 5 | A 2 · B 1 · C 6 · D 1 | A 40 · C 9 · D 5 | `optionGroups` · Shopify options | 관찰만(D2 아님) | — |
| 판매 가능 상태 | 4/5(S6 재고 null) | 🔴 0/4 확인 | 🔴 7/26 확인 | `stockQuantity` · `shopifyVariantAvailability` | — | 국내는 품절 제외 · 해외는 사용 안 함 |
| 대상(키즈/성인) | 태그·상품유형 5/5 · `recommendedAge` 1/5 | audience A 3 · B 6 · D 1 | audience A 43 · B 6 · D 5 | audience 신호 · 제목 키워드 | ✅ D2 제외(AUDIENCE) | — |
| 연령 | 1/5 | A 0 · B 7 · C 2 | A 0 · B 12 · C 37 | — | 관찰만 | — |
| 구성(단품/세트) | 제목 | 제목 | 제목 | 제목·설명 문구(`bundle`) | ✅ D2 제외(COMPOSITION) | — |
| 판매 국가 · 가격 기준 | 원본 URL 1곳 | `.kr` · 등록부 | 통화 + 도메인 | `classifyCandidateMarket` | — | ✅ 국내/해외 축 분리 |

**수치 출처**

- 국내 「판매 가능 상태 0/4」, 해외 「7/26」은 판정까지 간 후보 기준이다.
- 원본 연령: `recommendedAge` 1/5, 태그 기반 연령 3/5.

## 2. 실제 코드 경로

**원본**

`/api/pipeline` → `universalExtract`(packages/crawler/src/universal-extractor.ts:197) → `canonicalProduct` → `buildProductIdentityDna` → `productFactsFromIdentityDna`

**후보**

1. 검색: 국내 `searchDomesticShops` · 해외 자동 풀(`OVERSEAS_AUTO_SHOP_ID`) · 일시 URL 풀
2. 하나의 `searchResults` 로 합류한다.
3. `factsFromProductUrl`(product-url-facts.ts:348): Shopify JSON · HTML · JSON-LD · microdata 를 읽는다.
4. 같은 HTML 에서 `extractPageEvidence` 로 Evidence 를 만든다.

**동일상품**

- `withConfidence` → `compareCrossSellerProducts` → `attachMatchTruth`(attach-match-truth.ts:92) → `judgeDomesticCandidate`(run-domestic-price-check.ts:1255)
- 🟢 국내·해외가 **같은 함수**를 탄다. 시장별 판정 규칙은 없다.
- D2: AUDIENCE · AUDIENCE_LINE · COMPOSITION(bundle) blocker/conflict 로 구현돼 있다.

**가격 집계 자격**

- 시장 분류: `classifyCandidateMarket`(candidate-market.ts:96)
- 국내 축: `resolveDomesticAggregationProvenance` · `domesticAggregationEligibility`(domestic-price-aggregation-basis.ts:193·301)
- 국내·해외 공통 금액 집계: `summarizeCandidateOverseasPrices`(candidate-market.ts:516)
  - 제외 게이트: EXCLUDED · 판정 · 차단 사유 · 금액 없음 · priceStatus 미확인

**원가 · MI**

- `computeMarketIntelligence`(market-intelligence.ts:331)
- 원가: 원본 관측 → `selectCostBasisOriginObservations`(price-observations.ts:318)
- 환율: `fetchLiveExchangeRates`
- 수입세: `buyerImportCharge`(market-intelligence.ts:1230)
- 비용: `computeLandedCost`(packages/pricing/src/landed-cost.ts:54) · 카테고리 비용 정책
- 이후: CASE · 추천가 · 판매 판단

**해외 최저가**

- `overseasSummary.lowestKrw` → `marketKrwComparison`(market-intelligence.ts:1773)
- 🔴 **파생 표시 전용이다.** 원가·CASE·판정의 입력이 아니다.

## 3. 동일상품 연결 — 결과(기록 기준)

- 국내 사람 SAME 3건(판정까지 간 것):

| 판매처 | 시스템 결과 | 원인 |
|---|---|---|
| beaumonde | 🟢 SAME · EXACT · 집계 포함(KRW 88,000) | 브랜드는 제목 별칭, 품번은 제목 |
| biskuit | 🔴 PRESUMED_SAME | 페이지 브랜드 칸에 **샵 이름 「비스킷」** 이 들어 있다 ⟹ BRAND_MISMATCH. 품번 B226AC009 는 제목에 있다 |
| donokids | 🔴 PRESUMED_SAME | 기록상 브랜드 C. 제목 「[보보쇼즈] … #226AC009」의 품번이 **접두 B 없음** |

- 활성 90쌍 실제 수치(C14-HOLD-NEXT-01):
  - 사람 SAME **9/17**
  - 사람 DIFFERENT 거짓 SAME **0**
  - 새 거짓 SAME **0**

## 4. 가격 비교 연결 — 결과

| 연결 구간 | 상태 |
|---|---|
| 국내 가격·집계 자격 | 🟢 연결됨. 국내 4건 전부 KRW 확인가. 마진 근거 집계에는 품번 근거 SAME 만 들어간다(D1). 현재 국내 집계 1건 |
| 해외 현지가·통화 | 🟡 연결됨. 🔴 **6건(4개 판매처)은 같은 URL 이 접속 위치에 따라 다른 통화를 낸다**(아래) |
| 판매 가능 상태 | 🔴 국내 0/4 · 해외 7/26 만 확인. 🔴 해외 금액 집계에는 품절 게이트가 **없다** |
| 배송·세금·관세·수수료·환율 | 🟢 원본 원가 경로에 연결됨(`computeLandedCost` · `buyerImportCharge` · 카테고리 비용 정책) |
| 국내 시장가 ↔ 해외 원가 · CASE | 🟢 운영 함수로 끝까지 통과(`mi-final-e2e-01` 7/7 · 이번에 재실행). 🔴 단 **상품 1개** 다 |

**통화가 접속 위치에 따라 바뀐 6건**

| 판매처 | 판정 당시 운영 값 | 기록 fetch |
|---|---|---|
| cissywears | GBP 33 | KRW 61,000 |
| cissywears | GBP 37 | KRW 68,000 |
| scoutandcokids ×2 | GBP 37 | KRW 68,000 |
| billsstore | AUD 73 | KRW 70,000 |
| kids21 | SGD 70 | USD 56 |

- 원인: Shopify `/products/<handle>.json` 의 `price_currency` 는 **방문자 위치 기준 표시 통화**다.
- KRW 로 오면 `.kr` 증거가 없어 `KRW_WITHOUT_DOMAIN_EVIDENCE` → UNKNOWN 이 된다. 국내·해외 **어느 축에도 들어가지 않는다**(가격 소실).
- 다른 통화로 오면 「현지 통화」가 아니다.
- 🟢 오염은 없다(통화 게이트가 막는다). 🔴 대신 해외 동일상품 가격이 **조용히 빠진다**.

**원가의 출처**

- 원가는 **원본 URL 1곳의 가격**이다. 원본 5개 중 4개가 junioredition(리테일러)이다.
- 해외 후보 중 더 싼 곳이 있어도 원가로 쓰지 않는다. `marketKrwComparison` 에 비교로만 나온다.

## 5. 끊기는 지점 — 개선 후보(구현 0 · 제안)

| # | 지점 | 영향 | 성격 | 제안 |
|---|---|---|---|---|
| P1 | Shopify JSON 통화가 접속 위치를 따른다 | 해외 판정 26건 중 6건의 가격이 KRW·다른 통화로 바뀐다 | 수집(공통) | 요청 시 시장/통화를 명시하는 공통 경로 검토. 결과 통화와 관측 위치를 같이 기록. 🔴 우회·프록시 아님 |
| P2 | 국내 브랜드 칸에 샵 이름 | biskuit SAME 1건 차단 | 추출(공통) | 브랜드 값 = `og:site_name`/샵 이름이면 브랜드 칸으로 쓰지 않는 규칙. 🔴 거짓 일치 영향 측정 선행 |
| P3 | 접두 없는 품번(#226AC009) | donokids SAME 1건 · 국내 기록 34행 | 🔴 정책(LEADING_B · 2026-12-13 결정) | CPO 결정 사안 |
| P4 | 해외 금액 집계에 품절 게이트 없음 | 현재 표본 영향 0(품절 1건은 DIFFERENT 로 이미 제외) | 집계 정책 | 품절 후보를 해외 최저가에서 빼는지 결정 |
| P5 | 판매 가능 상태 확인률(국내 0/4 · 해외 7/26) | 재고 판단 근거 부족 | 수집 | 비-Shopify 국내 페이지의 재고 신호 조사 |
| P6 | 원가 = 원본 URL 1곳 | 「소싱 가능한 최저가」(전략 §4)와 다르다 | 🔴 제품 정책 | 해외 동일상품 최저가를 원가 후보로 쓸지 CPO 결정 |
| P7 | CASE 사슬 검증이 상품 1개 | 일반화 근거 부족 | 데이터 | 원가 관측(SELLER_ORIGIN) DB 캡처 1회 또는 CEO 실행 |

## 6. Bobo Choses 원본 하나로 답하면(S2 · B226AC009)

| 질문 | 답 | 근거 |
|---|---|---|
| 국내 후보에서 브랜드·품번이 확인되는가 | 일부. 품번은 제목에 3/3. 브랜드는 샵 이름 오기 1 · 미확인 1 | biskuit · donokids · luxboy |
| 해외 후보에서 브랜드·품번이 확인되는가 | 대체로 그렇다. 브랜드 42/49 · 품번 전용 칸 25 | Shopify vendor · sku |
| 실제 페이지에서 추출한 값인가 | 그렇다. AI 추정 0 · 스니펫 0 | STEP4 `via` |
| 동일상품 판정이 되는가 | 국내 0/2(S2 사람 SAME 기준) · 해외 다수 SAME | §3 |
| 국내 판매가 | KRW 88,000(biskuit). 🔴 PRESUMED 라 마진 근거 집계에서 제외 | D1 |
| 해외 현지 판매가 | GBP 33~37 · USD 58 · CAD 56~64 · 🔴 일부는 KRW 로 바뀜(P1) | §4 |
| 실제 원가 | 원본 GBP 37 → 환율·수입세·비용 경로로 계산 가능 | `mi-final-e2e-01` |
| 한국에서 판매 가치 | 🔴 S2 는 국내 확정 시장가가 0 이라 **판단 불가**. S1 은 국내 1건(beaumonde)으로 비교 가능 | §3·§4 |

## 7. 최종 판정

🟡 **HOLD — 흐름은 끝까지 연결돼 있다. 끊기는 곳은 «국내 동일상품 확정»과 «해외 현지 통화 안정성» 둘이다.**

- 새 기능은 필요 없다. 기존 경로가 원본 → 후보 → 동일상품 → 가격 → 원가 → CASE 까지 이어져 있다.
- 다음 구현 단위 후보(CPO 선택):
  1. **P1 해외 통화 안정화** — 수집 공통 경로
  2. **P2 샵 이름 브랜드 오기 차단** — 거짓 일치 측정을 동반
- P3 · P4 · P6 은 정책 결정 사안이다.
