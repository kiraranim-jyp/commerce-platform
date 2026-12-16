# MI ACCURACY & GENERALIZATION SPRINT — 기준선 조사(§2)와 실행 블로커

- 기준일 2026-12-16 · 기준 커밋 `c25b582e` · 운영 코드 변경 0 · 네트워크 0 · DB 0

## 1. 기준선 조사 결과

### 1-1. Smallable 현지통화(`a0b3c08`) — 이미 CLOSED 이고 계약이 잠그고 있다

- `a0b3c08f`(2026-09-13)는 **문서 한 파일**(`docs/global-market-local-currency-probe.md`)이고 구현은 없었다.
- PHASE-2(2026-11-07) 실측 결론 — **「일본 조회가 EUR」은 Smallable 한 판매처의 성질이다.**
  - `?currency=JPY` 로 받은 값은 일본 시장가가 아니라 **사이트 자체 환산**이다.
    - JP·KR·US 세 시장의 JPY/EUR 비율이 186.630~186.642(편차 0.006%)로 단일 환율과 같다.
  - 통화를 안 주면 **egress 국가가** 통화를 정한다(`?country=JP` → KRW).
  - 현지통화 관측은 다른 판매처에서 **이미 작동한다**(louisemisha en-jp JPY · junioredition · bobochoses en-us USD).
- CPO 가 그때 **CLOSED** 로 승인했고 계약 10건이 지킨다: `packages/crawler/src/__tests__/phase2-market-currency-is-not-site-fx.test.ts`.
  - 국가별 통화 요청 금지, JPY/KRW 응답이면 관측 0건, 하드코딩 금지.
- 🔴 이번 지시 A-1 「일본 시장 조회에서 EUR 가 반환되는 문제를 해결한다」는 **그 CLOSED 결정과 충돌한다.**
  - 해결 수단이 「사이트 자체 환산을 현지가로 저장」뿐이고, 그것은 금지된 환산 산술이다.
  - ⟹ **구현하지 않았다.** CPO 재결정 사안이다(헌장 §11 「충돌 정책은 조용히 합치지 않는다」).
- 남은 관련 백로그: BL-2 배송 가능 국가 가드(국가별 가격이 관측돼도 배송 가능으로 보지 않는다 · 조사 미착수).
  - 백로그 파일 `docs/BACKLOG-SMALLABLE-P1.md` 는 이 브랜치에 없다(기록은 `e6a3aca6` 커밋 메시지).

### 1-2. 이미 있는 오프라인 검증 자산 — 다시 만들지 않는다

| 영역 | 자산 | 범위 |
|---|---|---|
| A 원본가격·통화 | `phase2-market-currency-is-not-site-fx.test.ts`, `selectCostBasisOriginObservations`(ORIGIN_FX 가 있으면 KR_MARKET 제외) | 운영 DB 덤프 기반 |
| B 국내 동일상품·오집계 | `core-mi-sprint2-evidence-coverage.test.ts`(활성 27쌍) · `sprint-identity-judge.ts` · `docs/NEXT-WU-DOMESTIC-MATCH-ACCURACY-COORDS.md` | 사람 SAME 17 중 시스템 SAME 9 · 자동 집계 3(전부 CODE_CONFIRMED) · 오집계 0 |
| C CASE·수익성 | `mi-final-e2e-01.test.ts` — 운영 실데이터 1상품을 원가 선택 → 추천가(원가 역산) → sellability 까지 운영 owner 로 통과 | 상품 1개 · 일반화 금지 |
| 실제 HTML | `core-mi-sprint3-html-replay.test.ts` + `fixtures/sprint3-html/manifest.json` | 자료 0/6 · 측정 불가 |

- CASE A~D 의 owner: `packages/pricing/src/price-recommendation.ts`(`MarketCaseCode`) · 화면 `mi-market-case.ts`.
- 시스템 판정 어휘에 DIFFERENT 는 없다(SAME · PRESUMED_SAME · SIMILAR · UNKNOWN · CONFLICT).
  - DIFFERENT 는 사람 GT 어휘이고, SIMILAR=DIFFERENT 매핑은 금지다.

## 2. 실행 블로커 — 이 환경에서 실제 상품을 열 수 없다

| 필요한 것 | 이 세션 | 근거 |
|---|---|---|
| 판매처 페이지(원본가·현지가·국내 후보) | 🔴 불가 | 네트워크 정책이 판매처 호스트를 거부(실측 `www.smallable.com` · `www.mytheresa.com` → 403) |
| 운영 DB 읽기(관측·스냅샷) | 🔴 불가 | 이 세션에 DB 자격증명이 없다(CPO 결정: 새로 요청하지 않는다) |
| WOMEN_FASHION 기록 데이터 | 🔴 없음 | fixture·보존 자료 전수에서 0건(카테고리 프로필 코드만 존재) |

- 그래서 다음 완료 조건은 **이 환경에서 충족할 수 없다**:
  - 「실제 페이지 근거로 원본가·현지가 확인」
  - 「WOMEN_FASHION 실제 상품군 전체 흐름 검증」
- 🔴 기록·합성 데이터로 대신 채우지 않는다. 대신 채우면 「실제 상품 검증」을 가장하게 된다.

### 풀 수 있는 길(결정 필요 · CTO 가 임의로 고르지 않는다)

1. **이 클라우드 환경의 네트워크 허용 범위를 넓힌다.**
   - 환경 설정 → Network access 에서 판매처 호스트를 허용하거나 접근 수준을 올린다.
   - 🔴 보안 경계 결정이다. 과거에 취소된 요청이라 CTO 가 다시 올리지 않았다.
2. **판매처 접근이 되는 사용자 컴퓨터를 이 세션에 연결해** 그쪽에서 수집한다(Remote Control).
3. **사용자 브라우저 캡처**(CORE MI SPRINT 3 방식)를 WOMEN_FASHION 상품까지 넓힌다.
   - 상품 수만큼 수작업이 늘어난다.

어느 길이든 WOMEN_FASHION **대상 상품 URL**(원본 해외 상품) 목록도 필요하다. 지금 저장소에는 없다.
