# KIDS MI SPRINT 9 — 해외 판매처 발견 · 실구매 근거 경로 검증 (2026-12-17)

🔴 조사·측정 스프린트다. 운영 코드 변경 0 · DB 접근 0 · 네트워크 요청 0 · commit 0.
🔴 **저장 기록 측정과 실시간 측정을 섞지 않는다.** 이번 숫자는 전부 저장 기록(`docs/identity-gt-master/STEP4-EVIDENCE.json` 70행)이고 실시간 측정은 **0건**(승인된 페이지 접근 환경 없음 · SPRINT 4 와 같은 상태).
측정 코드: `apps/admin/src/app/api/price-history/_lib/__tests__/kids-sprint9-discovery-coverage.test.ts`(6건 · 테스트 전용).

## STEP 1 — 후보 발견 경로(코드 추적)

| 생산자 | 위치 | 운영 상태 |
|---|---|---|
| Gemini 웹 검색 | `gemini-candidate-pool.ts` | flag `MI_GEMINI_DISCOVERY_ENABLED` 기본 OFF ⟹ 운영 산출 0 |
| 웹 검색(Apify) | `web-search-pool.ts` | 🔴 **SPRINT 10 정정** — 운영 산출이 있다(2026-12-11 읽기 전용 기록: 60회 중 25회 · 후보 59). 「AI Search 운영 공급 0」은 Gemini 에만 맞는 말이었다 |
| 셀러 붙여넣기 URL | `url-candidate-pool.ts` | 입력이 있을 때만 |
| 해외 등록부 자동 | `overseas-auto-pool.ts` | 해외 어댑터 13(Shopify suggest 11 + childrensalon + rakuten) · 등록부 행의 활성 여부는 DB 에만 있어 **미측정** |
| 국내 목록 1-hop | `domestic-listing-pool.ts` | 국내 축 |
| 사람 검토 재투입 | `REVIEWED_SAME` | 과거 SAME 판정 URL |

공통 후단: URL 모양 분류(`classifyUrlShape`) → 페이지 사실 수집(`factsFromProductUrl` · 도착지가 상품 페이지가 아니면 `REDIRECTED_AWAY`) → 점수(`withConfidence`) → 샵 대표 1건 선정 → ⑧ 증거평가 게이트(`isEvidenceEvaluationWorthwhile` · top 이 low 면 샵 전체 DROPPED) → 판정 → sink(샵당 1건) → 후보 검토 기록(`recordSeenCandidates`).
🔴 **판매처 유형 · 한국 배송 · 배송비를 읽는 단계가 경로 어디에도 없다**(코드 전수 · 수집 칸 0).

## STEP 2 — 단계별 범위(저장 기록 · 분모 명시)

| 단계 | 결과 | 분모 |
|---|---|---|
| A 검색 후보 | 70 | 기록 전체(원상품 8개 · 도메인 29) |
| B URL fetch 성공(응답 받음) | 64 | 70 (접근 실패 `UNREACHABLE` 6) |
| C 실제 상품 페이지 확인 | 58 | 64 (상품 아닌 페이지 도착 `REDIRECTED_AWAY` 6) |
| D 브랜드 | 52 | 58 (있는데 못 읽음 2 · 사이트에 없음 4) |
| E 상품명 | 58 | 58 |
| F 품번 | 27 | 58 (사이트에 없음 31) |
| G 가격+통화 | 56 | 58 (USD 13 · GBP 10 · EUR 6 · CAD 5 · JPY 3 · KRW 19) |
| H 사이즈 | 46 | 58 |
| I 재고 | 확인 8(판매중 7 · 품절 1) · 미확인 25 | 판정 기록 33 |
| J 공식 판매처 근거 | **미측정** | 기록에 칸이 없다 |
| K 한국 배송/조건 | **미측정** | 기록에 칸이 없다 |

🔴 판정 기록 33행의 출처는 **전부 `REVIEWED_SAME`** 이다 ⟹ 이 기록은 AI Search 산출이 아니다. AI Search 단계별 손실은 과거 별도 실행 기록(WU-087: AI URL 181 → 추출 94 → fetch 69 → 증거 62 → 가격 12 → 자격 8)만 있고 **이번 기록과 합치지 않는다.**

🔴 **해외 도메인인데 가격이 KRW 로 기록된 행 11**(cissywears · billsstore · bornyesterdaykids · scoutandcokids · main-story). scoutandcokids 는 같은 URL 이 판정 기록에서는 **GBP 37** 이다 ⟹ 사이트가 방문자 위치에 따라 통화를 바꾸는 «표시가» 이고 실제 결제 통화·금액은 확정 불가(AMBIGUOUS).

## STEP 3 — 판매처 유형

| 유형 | 건수 | 근거 |
|---|---|---|
| 브랜드 공식몰 | 2 도메인(bobochoses.com · .co.jp) | 도메인 = 브랜드(페이지 근거 아님) |
| 공식 리테일러(입점 확인) | **미측정** | 기록에 stockist/공식 근거 0 |
| 멀티브랜드 편집숍 | 나머지 해외 다수 | 도메인 추정뿐 · 🔴 페이지 근거 없음 |
| 리세일/중고 | kream.co.kr(국내) | 도메인 성격 |
| 국내 판매처 | .kr 등 | 시장 분류 |
| 판별 불가 | 전부 | 🔴 페이지에서 판매처 유형을 읽은 근거가 **0건** |

공식 후보 3건 재검증(scoutandcokids S1·S2 · thefrontshop S2): 셋 다 SAME · VERIFIED_CURRENT · 판매중 확인(soldOut=false) 이다. 🔴 그러나 「공식 판매처」 근거는 **없다** — 「소싱 비교 공식 후보」는 판정·가격 자격이지 판매처 공인 여부가 아니다. 🔴 scoutandcokids 는 통화 이중 기록(GBP 37 ↔ KRW 68,000)이라 원가 근거로 AMBIGUOUS.

## STEP 4 — 구매 가능성 · 한국 배송

- 판매중 확인: 7/33(Shopify 재고 수량을 주는 사이트만 · WU-136 과 같은 한계).
- 한국 배송 가능 여부 · 배송비 · 배송 조건: **33/33 미측정**(수집하는 코드·칸이 없다).
- 🔴 현재 화면의 배송비는 카테고리 기본값(판매처 실제 배송비 아님 · SPRINT 8).

## STEP 5 — 정보 손실 상태

| 정보 | 상태 | 근거 |
|---|---|---|
| 브랜드 · 상품명 · 가격 | PRESENT_AND_CAPTURED 대부분 | 52·58·56 /58 |
| 품번 | SOURCE_ABSENT 31 | 사이트에 없음 |
| 사이즈 | SOURCE_ABSENT 11 · COLLECTOR_MISSING 1 | |
| 구성/시즌/판매처 SKU | SOURCE_PRESENT_COLLECTOR_MISSING 51 · 27 · 40 | 기록 B 상태 |
| 재고 | AMBIGUOUS 25 | 수량 미제공 |
| 실구매 통화 | AMBIGUOUS 11 | 표시가 KRW |
| 판매처 유형 · 한국 배송 · 배송비 | NOT_FETCHED(수집 단계 자체가 없음) | 코드 전수 |
| fetch 실패 | EXTRACTION_FAILED 6 · 비상품 6 | |

병목 6유형 대응: ① 발견 공급 — Gemini 운영 산출 0 · 🔴 Apify 웹 검색은 운영 산출 있음(SPRINT 10 정정) ② 접근 실패 12/70 ③ 식별 품번 부재 31/58 ④ 재고 미확인 25/33 ⑤ 판매처·배송 수집 단계 부재(전건) ⑥ 통화/표시가 모호 11.

## STEP 6 — 구현 우선순위(제안 · 🔴 승인 전 구현 안 함)

1. **판매처 페이지의 배송 조건 수집**(한국 배송 가능 · 배송비) — 원가 6줄의 배송 줄이 ACTUAL 이 되는 유일한 길. 운영 연결은 §10 금지(신규 어댑터)라 별도 승인 필요.
2. **표시가 ↔ 결제 통화 구분** — Shopify `price_currency` 가 방문자 시장 통화일 때 표시가 표시(판정·집계 변경 없이 상태만).
3. 재고 미확인 25 — 수량 미제공 사이트는 「확인 불가」 유지(추정 금지).
4. 판매처 유형 — 페이지 근거(stockist 표기 등) 확보 전에는 「판별 불가」 유지.
5. AI Search 공급 — flag/토큰은 비용·정책 결정(CPO/CEO).

## §9 수입 형태 비교(🔴 결정하지 않는다 · 법률 항목 미확정)

| | A 셀러 수입 후 재판매 | B 구매대행(개인 자가사용) | C 해외 판매처 한국 직배송 |
|---|---|---|---|
| 통관 주체 | 셀러(일반수입) | 소비자 개인 | 소비자 개인 |
| 관세·부가세 | 셀러 부담 · 과세 | 면세 한도 적용 여부 **미확정** | 면세 한도 적용 여부 **미확정** |
| 아동용품 안전인증(KC) | 필요 여부 **미확정** | 적용 범위 **미확정** | **미확정** |
| 재고 위험 | 셀러 | 없음 | 없음 |
| 원가 줄 | 상품·국제배송·관세·VAT·결제수수료 | 상품·배송·대행수수료 | 상품·판매처 배송비 |
| 현재 코드 | `importMode` 받는 함수는 있으나 넘기는 곳 0 | 같음 | 같음 |
🔴 기본값을 정하지 않는다. 구매대행을 기본으로 두지 않는다(CPO). 법률·인증 항목은 전부 미확정.
