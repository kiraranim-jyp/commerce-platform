# 최소 검증 세트 14유형 — 과거 Production 데이터 (2026-12-30)

> 🔴 사실 기록이다. 모의 데이터 0 · 신규 분석 0 · 결함 수정 0.
> 실행 경로: Production `579d36c` 의 운영 판정 함수 — 상세 `GET /api/price-history/[id]?verify=readonly`
> 와 대시보드 `GET /api/dashboard/sell-verdict/[id]?verify=readonly`(같은 `computeMarketIntelligence`).
> DB 지문(34개 테이블) 실행 전후 **변경 0**. 유형 탐색은 `packages/database` 읽기 전용 트랜잭션.
> 🟡 외부 호출 고지 — 이 경로는 환율을 Frankfurter 에서 읽는다(Next 데이터 캐시 1일 경유 · 저장 0).
> 쓰인 환율: EUR 1,419.4 · GBP 1,701.62(실행 시각 2026-12-30 KST).

## §1 사용한 스냅샷 (실제 Production · 고유 상품 = 스냅샷 1:1, 반복 분석 수 별도)

| 키 | 스냅샷 | JOB | 상품 | 생성 | 같은 제목 분석 수 |
|---|---|---|---|---|---|
| A | 644db3b8 | 261103-006 | Mush Monster Duo sweatshirt | 11-03 | 2 |
| B | 6cf3e50e | 261103-007 | Taxi Saurus Tag denim pants | 11-03 | 1 |
| C | 1b480412 | 261114-005 | Hug Hairy Monster T-Shirt | 11-14 | 114(URL 5) |
| D | 9eb9c9de | 261228-044 | Faux Fur Reversible Jacket | 12-28 | 1 |
| E | c27d4727 | 261008-001 | Bubble Sweatshirt | 10-07 | 1 |
| F | 47403654 | 261228-054 | adidas Arrow Hit Ctrl Padel | 12-28 | 1 |
| G | cbe143f6 | 261228-059 | Konges Sløjd Ditzy Dress | 12-28 | 1 |
| H | 110b9ed2 | 261228-063 | Louise Misha Cardigan Sandya | 12-28 | 1 |
| J | d0b83c9e | 261228-068 | TAO Red Ant Pants | 12-28 | 1 |
| K | d6f7525c | 261220-018 | Louise Misha Jasmina Coat | 12-20 | 6 |
| L | 721495a7 | 261213-003 | Beast sweatshirt | 12-13 | 1 |
| M | c70e3a57 | 261103-005 | Hidden Monster sweatshirt | 11-03 | 13 |
| N | 795ef121 | 261221-001 | Hug Hairy Monster T-shirt | 12-20 | (C 와 같은 상품군) |

## §2 14유형 판정

| # | 유형 | 판정 | 사례 · 근거(출처 · 관측 시각) | 운영 출력 |
|---|---|---|---|---|
| 1 | 국내 시스템 SAME + 유효 국내 가격 | **FOUND** | B · donokids 시스템 SAME/EXACT ₩175,000(후보 증거 12-23) · 등록부 적격 | basis EXACT · 국내 1곳 ₩175,000 |
| 2 | 국내 사람 SAME + 유효 국내 가격 | **FOUND** | C · donokids 사람 SAME(12-27) · 시스템 tier COMPARISON → 셀러 확인 뒤 집계 ₩88,000(12-26) | basis EXACT · 최종 **판매 추천** |
| 3 | 국내 사람 DIFFERENT | **NOT FOUND** | 사람 DIFFERENT 34건 중 시장 KR 0. 국내 도메인(m.luxboy.com) 1건은 스냅샷 없이 품번(B226AC009)으로만 저장된 10-20 행이라 어느 스냅샷에도 적용되지 않는다(N 의 후보 목록에 없음) | — |
| 4 | 국내 후보 없음 | **FOUND** | F · 저장 후보 0 · 검색 기록 12-28 성공(결과 2건 모두 목록 페이지) | basis NONE · CASE D |
| 5 | 후보는 있으나 가격 적격성 미충족 | **FOUND** | E · 영속 링크 3건 전부 `NAME_ONLY`(브랜드+상품명만) 제외 / G · foretforet SIMILAR ₩105,000 / M · donokids 시스템 SAME 이 `BASIS_AXIS_SCORE` 로 제외 | 국내 가격 0 |
| 6 | 등록부 미등재 판매처 | **FOUND** | A · web.croket.co.kr 시스템 SAME ₩125,500 → `NOT_REGISTERED` 제외(최저가가 ₩125,500 이 아니라 ₩138,000 으로 유지) · K/L/M/N 도 같은 사유 | 제외 후 집계 |
| 7 | 원본 재고 구매 가능 확인 | **FOUND** | H · `.js` 보조 확인 12-29 23:12 UTC · sold_out=false | 재고 「구매 가능 확인」 |
| 8 | 원본 품절 확인 | **FOUND** | D · 최신 원본 관측 12-28 01:31 UTC sold_out=true | 원가 미확정 `SOURCE_SOLD_OUT` · 원가·권장가 없음 |
| 9 | 원본 재고 UNKNOWN | **FOUND** | A · 원본 관측 12-23 sold_out=null | 재고 게이트로 판매 추천 보류 |
| 10 | 해외 원가 최신 근거 | **FOUND** | C · GBP 22.2 · 12-26 관측 → 도착원가 ₩49,776 | 원가 확정 |
| 11 | 해외 원가 오래된 근거 | **FOUND** | E · 마지막 원본 관측 10-07(30일 초과) | `SOURCE_PRICE_STALE` · 원가 숫자 없음 |
| 12 | 수수료 차감 후 목표 수익성 충족(A) | **FOUND** | C · CASE A · 순마진 32.9%(목표 12%) / A · 13.7% / B · 17.5% | A·B·C 모두 CASE A |
| 13 | 목표 수익성 미충족(C) | **NOT FOUND** | 국내가 ≤ 원가 쌍(L ₩62,000↔원가 ₩65,040 · K ₩233,100↔₩232,686 · M ₩65,600↔₩92,915)은 있으나 **그 판매처가 전부 가격 적격성에서 제외**(`NOT_REGISTERED`·`BASIS_AXIS_SCORE`) ⟹ 운영 출력은 CASE C 가 아니라 D. 🔴 적격성 완화 금지라 C 를 만들 수 없다 | CASE D |
| 14 | 국내가·원가·재고 결합 최종 조건부 | **FOUND** | A · CASE A(순마진 13.7%)인데 원본 재고 미확인 → 최종 **조건부**(사유: 원본 재고 미확인) | 조건부 · NEEDS_INFO |

**합계 — FOUND 12 · NOT FOUND 2 · NOT VERIFIED 0**

## §3 상세 ↔ 대시보드 일치

13개 스냅샷 전부 `finalVerdict` · `representativeCode` 일치(13/13). 대시보드 첫 화면 한 줄도 같은 값이다
(예: A 「국내 동일상품 1곳 · 최저 ₩138,000 · 해외 도착원가 ₩104,261 · 원본 재고 미확인」).

## §4 정책 기대값과 다른 점 — 없음 · 관찰 둘

- 정책과 다른 출력은 발견하지 못했다(품절 → 원가 무효 · 30일 초과 → 원가 무효 · 미등재 판매처 제외 ·
  브랜드+상품명 SAME 은 셀러 확인 전 제외 · 재고 미확인 → 추천 보류 — 전부 기대대로).
- 관찰 ① **가격 적격성이 국내 근거의 최대 병목이다** — 국내가 ≤ 원가 쌍 3건과 SAME 후보 다수가
  `NOT_REGISTERED`(beaumonde · luxboy · posty · croket) 로 빠진다. 🔴 등록부 자동 완화 금지 — 사실만 기록.
- 관찰 ② 같은 donokids 후보가 A 에서는 적격(사람 SAME), M 에서는 `BASIS_AXIS_SCORE` 제외(사람 판정 없음) —
  정책(「브랜드+상품명 SAME 은 셀러 확인 전 집계 제외」) 그대로다.

## §5 남은 것

- #3 · #13 은 실제 데이터가 없다. 확보하려면 셀러의 실제 판정(국내 DIFFERENT) 또는 적격 판매처에서 원가 이상
  가격의 동일상품 관측이 필요하다 — 🔴 CTO 가 만들지 않는다.
- 다음: D-ALIAS-1 · D-BRAND-VENDOR-1 전체 빈도 + 기준 데이터 63쌍 재측정.
