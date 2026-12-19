# KIDS MI ACCURACY SPRINT — 결정 자료와 실행 계획 (2026-12-16)

- 기준 커밋 `8f62c1b9` · 조사 전용 · 운영 코드 0 · 네트워크 0 · DB 0
- CPO 결정 반영: **G6 가격 비교 동결 해제**(판정 기준 완화 없음 · PRESUMED_SAME 자동 승격 없음 · 집계 자격 분리 · 오집계 0)
- R4 는 결정 보류(근거 확인 후)

## 1. R1~R5 원문

출처 `docs/MI-KIDS-CPO-COMPARISON-REVIEW.md` §G(2026-11-16). 표의 문구는 원문 그대로다.

- 🔴 원문에는 **추천안이 없다** — 「CTO 는 개선 후보를 적었을 뿐이고 승인·확정하지 않았다」고 명시돼 있다.
- 아래 「개선 후보」 칸이 원문의 선택지다.

| 단계 | 확인된 문제 | 실제 근거 | 개선 후보 | 기대 효과 | 위험 | CPO 결정 필요사항 |
|---|---|---|---|---|---|---|
| R1 | GT 판정은 DB, **근거는 fixture** 에 흩어져 조인 2건 | `human_note` **0/39** · 근거 출처 6종 | 근거를 쌍 키로 통합 보관 | §C 규칙화 가능 | 데이터 중복 | **신뢰할 근거 집합 확정** · 통합 보관 승인 여부 |
| R1 | baseline 미재현 **17**(SAME 15) | §D-sxD | ⒜ **행 선택 규칙**(2건 즉시 회복) ⒝ 11건 재산출 | 측정 분모 5 → 7 → 최대 20 | ⒝ 는 HTTP·verdict 재계산 | **⒜ 출처 우선순위 정책** · **⒝ 승인 여부** |
| R2 | 품번 같아도 DIFFERENT **4건** | C22·C19·C20·C25 CEO 문장 | 🔴 **CEO 가 3회 「이미지 비교 필요」** 명시 | 품번 오등록·색상차 차단 | 표준 §2.2 가 이미지를 SAME 정원에서 **제외** | **표준 개정 사안인지** 판정 |
| R2 | **소매 길이**·**프린트** 축이 8축에 없다 | S1-5·S1-6 · core-2al 6/6 | 새 축 신설 | DIFFERENT 8건 설명 | 🔴 새 축 = 금지 목록 | **새 축 허용 여부** |
| R2 | 라인(Kids↔Baby)은 **SAME 쪽** | core-2aj 4/4 · Ledger 3 | 라인 차이 비차단 | SAME 회복 | 🔴 품번 보호 해체 방향(WU-069/070) | **완화 범위** |
| R2 | 브랜드·상품명 상세설명 증분 **0** | §E | **연결 보류** | — | 효과 0 인 변경 | **연결 불승인 유지 확인** |
| R3 | 국내 어댑터 실효 **6곳** · 26/34 어댑터 없음 | WU-115 | 공급처 확대 | 국내 후보 증가 | 🔴 Registry 확대 = 금지축 | **공급 정책 결정** |
| R4 | 🔴 **국내 확정 SAME 0 · PRESUMED 34** | §F | 보류 정책 재검토 | 국내 목표 3~5 달성 | WU-066 precision 91.7%→55.6% | **보류 정책 유지/변경** |
| R4 | 가격은 있는데 동일성 미확정 | KR 34/34 가격 · SAME 0 | 증거 표시 방식 | 셀러 오해 방지 | — | **노출 범위 결정** |
| R5 | GT 라벨 18건 `market=null` | §F | market 기록 보완 | 국내외 분리 측정 | DB 쓰기 | **기록 보완 승인 여부** |

🔴 원문 이후 바뀐 사실 둘:

- R2 의 근거 C22·C19·C20·C25 는 **Main Story 사례**라 지금은 활성 평가에서 격리됐다. 활성 범위에서 「품번 같은데 DIFFERENT」 근거는 다시 세야 한다.
- R1 ⒝ 의 「11건 재산출」은 아래 §5 에서 다시 갈랐다. 6건은 기록 facts 로 오프라인 판정이 가능하고, 7건만 원문이 필요하다.

## 2. R4 판단 근거 — WU-066 실험의 분모·기준·오류 유형

출처 `docs/MI-EXPANDED-GT-066.md`.

**분모 186쌍**

- 사람 판정 51쌍(WU-036 CEO 블라인드 리뷰 · SAME 27 · DIFFERENT 23 · 나머지 1)
- 파생 DIFFERENT 135쌍: 사람 SAME 후보 × 다른 원상품 5개. 한 상품 페이지는 두 상품일 수 없다는 규칙으로 만들었다.
- 파생 쌍은 정밀도 시험에만 쓰고 재현율 분모로는 쓰지 않았다.

**판정 기준** — 「precision = 시스템 EXACT(동일상품 가격 티어) 중 사람 SAME 비율」

**바꿔 본 것** — 「CF-3 = `crossSellerReserved`(PRESUMED_SAME 보류)를 우회해 식별자 경로를 연다」

| 정책 | EXACT | SAME | 거짓 SAME | precision | recall |
|---|---|---|---|---|---|
| 현행 | 12 | 11 | 1 | 91.7% | 40.7% |
| CF-3 보류 우회 | 36 | 20 | **16** | **55.6%** | 74.1% |

**오류 유형**

- 파생 135쌍에서 4건이 **완전히 다른 상품끼리 EXACT** 가 됐다(S4/C03 · S2/C30 · S4/C30 · S1/C42).
- 사람 DIFFERENT C08 이 CF-3 에서만 뚫렸다. 보류가 유일한 방어였다.

🔴 **이 숫자는 지금 기준으로 다시 재야 한다.** 근거 셋:

1. 측정이 Main Story 제외 **이전**이다. 누출 4건 중 2건(S4/C03 · S4/C30)이 Main Story 원상품(S4)이고, C42 도 격리 대상이다.
2. C06 은 그때 DIFFERENT 로 셌는데 지금은 canonical SAME 이다.
3. 그 뒤 CORE SPRINT 3 에서 판정 코드가 바뀌었다(identityBasis · D1 집계 분리 · 4-G 저장 단일화).

⟹ R4 결정 전에 **활성 범위·현재 코드로 CF-3 을 재측정**하는 것을 스프린트 1번 작업으로 제안한다. 반사실 측정만 하고 운영 변경은 0 이다.

## 3. 국내 PRESUMED_SAME — 증거 부족 원인별 분류(기록 기준)

출처 `fixtures/mmse01-baseline.json`(DB `candidate_reviews` 캡처).

- 이 캡처의 분모는 **40행**이다. CPO 리뷰 §F 의 34 와는 다른 시점이고, 합산하지 않는다.
- 🔴 **40행 = 고유 URL 5개가 스냅샷 35개에 반복 기록된 것이다.**
- 「국내 후보 34~40건」은 사실상 **판매처 3곳 · 상품 페이지 5개**다.

| 행 수 | 판매처 | 후보 제목 | blocker | 품번 증거 | 원인 유형 |
|---:|---|---|---|---|---|
| 30 | donokids | `[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]` | BRAND_UNCONFIRMED | unavailable | ⒜ 브랜드가 **제목 괄호 안 한글**에만 있다 ⒝ 품번이 **접두 B 없이** `226AC009` |
| 3 | donokids | `[[보보쇼즈] Hidden Monster sweatshirt #226AC038]` | BRAND_UNCONFIRMED | unavailable | 같음 |
| 1 | donokids | `[[보보쇼즈] Mush Monster Duo sweatshirt #226AC036]` | BRAND_UNCONFIRMED | unavailable | 같음 |
| 5 | vividvia | `보보쇼즈 26FW Hug Hairy Monster T-shirt B226AC009` | BRAND_MISMATCH | **exact** | 한글 표기 「보보쇼즈」 불일치 — 🟢 SPRINT2-FOLLOWUP ② 에서 등록부 별칭으로 이미 해소된 유형(캡처가 그 이전인지 확인 필요) |
| 1 | miniboutique | `[BOBO CHOSES]T-Shirt - B226AC009` | NO_TITLE_OVERLAP | — | 제목에 상품명 토큰이 없다 |

- 공통: matchTruth TEXT_CONFIRMED · price_tier COMPARISON · 가격 VERIFIED 39/40 · **사람 판정 0/40**.
- 🔴 제목에 품번 모양 토큰이 **40/40** 있다.
  - 그런데 donokids 는 접두 없는 품번이라 운영이 확인하지 못한다.
  - 과거 측정(`kids-flow-verification` · `leverPrefixlessCode`)은 이 유형을 **0쌍**으로 셌다. 표본이 달랐다 — 이번 기록에서 실재가 확인됐다.
  - 🔴 접두 없는 품번을 받아 주는 것은 **품번 확인 규칙 변경**이다. 거짓 일치 위험을 재야 하고, 정책 결정 사안이다.
- 🔴 오프라인 재판정은 쓰지 않았다. 목록 facts 로 다시 판정해 보니 기록된 운영 결과(vividvia 품번 exact)가 **재현되지 않았다**(대조 실패 · §5-B). 실제 국내 경로는 국내 검색 어댑터를 거쳐야 하고, 그 어댑터는 네트워크가 필요하다.

## 4. Bobo Choses 외 KIDS 브랜드 — 저장소 기록에 이미 있는 실제 상품 URL

저장소 fixture·보존 자료에 이미 기록된 URL 이다. 🔴 지어낸 URL 은 0 이다. 🔴 현재도 판매 중인지는 확인하지 못했다(네트워크 없음).

| 브랜드 | 기록 URL 수 | 예시 |
|---|---:|---|
| Mini Rodini | 28 | houseofkids.com/products/mini-rodini-violas-aop-winter-jacket-blue · junioredition.com/products/panther-embroidered-backpack-by-mini-rodini |
| Pèpè (신발) | 18 | junioredition.com/en-kr/products/lulu-t-bar-shoes-in-vernice-nero-by-pepe(활성 GT S5) |
| Wynken | 18 | junioredition.com/products/mixed-media-jacket-in-blue-mix-by-wynken · nickis.com/products/wynken-jacke-mixed-media-mehrfarbig-7400851022 |
| Konges Sløjd | 17 | junioredition.com/en-kr/…/spotty-short-sleeve-polo-in-stripie-stripe-by-konges-slojd |
| Louise Misha | 19 | louisemisha.com/en-kr/products/girl-coat-dalila-cream-carnation-vale · smallable.com/en/product/astrid-organic-cotton-jacket-cream-louise-misha-381712 |
| The Animals Observatory | 12 | zalando.it/the-animals-observatory-pupfish-unisex-t-shirt-con-stampa-off-white-thv26g02e-a11.html |
| Liewood · Tinycottons · Bonpoint · Hundred Pieces · Emile et Ida · Stella McCartney Kids · Molo | 1~3 | smallable · childrensalon · nickis |

- 제안: 원상품은 **브랜드 공식몰 또는 junioredition** 상품 페이지에서 고른다. 판매처가 여럿 기록된 브랜드(Mini Rodini · Wynken · Konges Sløjd · Louise Misha)부터 시작한다.
- 브랜드당 원상품 2~3개다. 이 브랜드들은 품번 표기 방식이 서로 달라, 브랜드 일반화 검증이 된다.
- 🔴 대상 확정과 사람 판정은 CEO 몫이다(G7).

## 5. G8 재현 실패 13쌍 — 원문 필요 여부로 다시 갈랐다

출처 `docs/MI-KIDS-BASELINE-REPRO-13.json`.

- 원인 정정: **판매처 접근 실패가 아니다.** CEO 판정을 시딩한 경로가 `system_*` 칸을 쓰지 않는다. 그래서 그 행들에는 baseline 이 구조적으로 없다.

| 구분 | 쌍 | 필요한 것 |
|---|---|---|
| 🟢 기록 facts 있음 → **지금 오프라인 판정 가능** | bobochoses.com(S2-3) · global.trenbe.com(C06) · kids21.com(S2-4) · stockmann.ee(S2-1) · thefrontshop.com(S2-2) · tinyapple.net(C05) — **6** | 없음(활성 27쌍 하니스가 이미 판정한다) |
| 🔴 기록 facts 없음 → 원문 필요 | biskuit.kr · cissywears.com · junioredition.com(×2: hug-hairy-monster-baby-t-shirt · hug-hairy-monster-t-shirt) · scoutandcokids.com · donokids.com(×2: branduid 3362797 · 3362810) — **7** | 후보 페이지 원문(HTML · Shopify 면 JSON) |

- 13쌍 중 12쌍이 원상품 B226AC009 하나에 몰려 있다. G8 도 단일 상품 편향이다.

## 6. KIDS 대형 스프린트 실행 계획 — 기존 자산 재사용

| 단계 | 작업 | 재사용 자산 | 네트워크 | 운영 코드 |
|---|---|---|---|---|
| 0 | R4 근거 재측정 — 활성 범위·현재 코드로 CF-3 반사실 | Sprint 2 하니스 · `sprint-identity-judge.ts` · WU-066 파생 규칙 | 불필요 | 0 |
| 1 | G8 6쌍 baseline 확정 — 활성 하니스 결과를 그 쌍 키로 연결 | `core-mi-sprint2-evidence-coverage` | 불필요 | 0 |
| 2 | 가격 비교 재개(G6 해제) — 활성 27쌍 + `mi-final-e2e-01` 로 가격 자격·통화·원가 → CASE 사슬을 쌍마다 추적 · 오집계 0 계약 | `mi-final-e2e-01` · `candidate-market` · `price-observations` · Price Tier 계약 | 불필요 | 측정 후 결함 있을 때만 |
| 3 | 국내 5 URL 원인별 처리 — 접두 없는 품번 · 제목 괄호 한글 브랜드의 반사실(거짓 일치 위험 동시 측정) | §3 기록 · 등록부 별칭 | 불필요(반사실) · 실판정은 필요 | 결정 후 |
| 4 | 비-Bobo 브랜드 표본 — CEO 가 원상품 확정 → 후보 수집 → 판정 → 사람 판정 | §4 URL · Sprint 3 재생 하니스 | **필요** | 결함 있을 때만 |
| 5 | KIDS 안정화 재평가 — G5~G8 | `kids-mi-stabilization-entry` 게이트 정의 | G5 는 CEO 1회 | 0 |

- 0~3 단계는 이 환경에서 바로 할 수 있다. 4 단계와 G8 7쌍, Sprint 3 의 6건은 판매처 원문이 필요하다.
- 원문 확보 방식(브라우저 캡처 · 네트워크 허용 · 사용자 컴퓨터 연결)은 4 단계 대상이 확정될 때 그 규모로 정한다.
