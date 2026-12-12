# [CPO-EXEC-2026-12-11 완료 보고] 국내 후보 영속 연결 + 기존 진행상태 통합 점검

> 🔴 **코드 변경 0 · 테스트 변경 0 · 운영 DB 쓰기 0 · migration 0 · 배포 0 · Push 0 ·
> 보호 문서 수정 0 · B38 좌표 변경 0 · 보존 브랜치 변경 0.**
> 🟢 운영 DB 는 승인된 **읽기 전용 세션**(`transaction_read_only = on` · COMMIT 0)으로만.

---

## A. 기존 작업 진행상태 (STEP 0)

| 기존 작업 | 이번 실측 | 상태 |
|---|---|---|
| STANDARD-V1 | 545줄 · **main 과 차이 없음** | **DONE**(보호 유지) |
| ARCH01 / ARCH03 / EXEC01 | `NEXT-SESSION-B38.md` 안의 절 · 2,518줄 · **차이 없음** | **DONE**(보호 유지) |
| CPO-DOC-PRECEDENCE | 83줄 존재 · 명문 근거 3건 확인 | **DONE** |
| CPO-CATCHUP | 147줄 존재 | **DONE** |
| CPO-SAME-PRODUCT-AND-PERSISTENCE-RULES | 233줄 · 🔴 **코드 대조에서 2건 정정 필요**(아래 A-2) | **PARTIAL** |
| CPO-STRATEGY-DIRECTION | 270줄 존재 | **DONE** |
| RODM-01~05 | 재실행 **0** — 숫자 재사용 | **DONE**(재조사 금지 준수) |
| D3 Funnel | `d3-funnel-only` `17d651cc` **불변** · 통합 0 · 추가 개발 0 | **보류 유지** |
| DSA(국내 단계 분류) | `ac79b4d2` 불변 · 결과 재사용 | **DONE** |
| **국내 후보 영속 연결** | 이번 핵심 — 아래 B~D | **원인 확정** |

### A-1 브랜치 (실측)
```
rodm-01-readonly-measurement  HEAD 4147f89c · behind 0 / ahead 11 · 내용 clean · 미push
보존 브랜치 5개 해시 불변 — d3-funnel-only 17d651cc · dsa-01 ac79b4d2 ·
  feat/d3-d4-step1-2 0d1facc3 · fix/s1-probe 6bd4e9f1 · bl2 833bcb22
보호 문서 5개 전부 **main 과 차이 없음**(수정 0 확정)
```

### A-2 🔴🔴 **내 직전 보고 셋을 정정한다** — 코드가 이미 앞서 있었다

```
❌ ①「국내 후보 80건이 가격까지 붙었는데 영속 링크 0 ⟹ ④에서 100% 끊긴다」
   🔴 **분모 불일치다.** 80 은 **transient 후보 카운터**(route.ts:509~537 · PRODUCERS 여섯이
      전부 transient)이고, 링크 0 은 **등록부 경로** 산출이다. 🔴 등록부 후보는 funnel 입력에
      **없다**(grep 0) ⟹ 두 수는 **서로 다른 집합** 이다. 「80 → 0」은 단절이 아니다

❌ ②「GET 재진입에서 국내 가격 축이 사라진다」
   🟢 **이미 고쳐져 있다** — `market-intelligence.ts:539`
      `dedupeEvidenceByUrl(savedCandidateRowsToEvidence(savedCandidateRows))`
      (`MI-SOURCING-MARKET-PRICE-INTEGRATION ②`) ⟹ POST 는 `geminiEvidence`, GET 은
      **복원분** 을 **같은 집계 루프** 에 넣고 **URL 단위로 중복 제거** 한다

❌ ③「`candidate_reviews` 가 국내 생산자를 못 담는다」
   🟢 **082 가 이미 적용·검증됐다**(`082_candidate_reviews_domestic_sources.sql` ·
      커밋 `288c12e3` · 전수 검증 + 삽입 probe) ⟹ `WEB_SEARCH`·`DOMESTIC_LISTING` 허용
   🔴 `candidate-review.ts:602` 의 「CHECK 가 금지한다」 주석은 **낡은 기록** 이다
   🟢 `REVIEWED_SAME` 이 없는 것은 **의도** 다 — 재투입 URL 은 **원래 source 로 이미 그 표에 있다**
```

---

## B. 국내 후보 80건 검증 (STEP 2)

### B-1 원천 — **「80건」은 후보 집합이 아니라 «카운터의 합» 이다**
```
산출  내 Q3 — `workspace.searchRun.funnel.KR.candidates` 를 P1 스냅샷 **60건** 에서 합산
owner `cut("KR")`(check/route.ts:522~537) — 입력은 `all` = **transient evidence 여섯 배열**
단위  **실행별 카운터의 합** · 🔴 고유 후보 수가 아니다(같은 URL 이 여러 실행에 나오면 중복 계수)
🔴 「가격 보유 80」= `e.priceAmount != null` ⟹ **메모리 추출값** 이고 **DB 관측이 아니다**
🟢 내부 정합성 — Q2 생산자 합 **595** == Q3 시장 합 **595**(KR 80 + 해외 456 + 미확정 59)
```

### B-2 🟢 생산자별 분해 (Q14 · 신규 측정)
| producer | KR | 해외 | 미확정 | KR>0 실행 |
|---|---:|---:|---:|---:|
| **REVIEWED_SAME** | **39** | 297 | 39 | 39 |
| **DOMESTIC_LISTING** | **34** | 0 | 0 | 34 |
| **WEB_SEARCH** | **7** | 32 | 20 | 7 |
| GEMINI · OVERSEAS_AUTO · SELLER_URL | 0 | 0/127/0 | 0 | 0 |
| **합계 KR** | **80** | | | |

🔴🔴 **KR 80 중 39건(49%)이 `REVIEWED_SAME`** — **과거 human SAME URL 의 재투입** 이다
(`listReviewedSameUrls` 가 `SAME` 만 골라 **다시 열어 본다** · 판정은 처음부터 다시 낸다).
⟹ 🔴 **「국내 후보 80건을 발견했다」로 읽으면 과대평가다.** 신규 발견은 **41** 이다.

### B-3 🟢🟢 가격·판정의 «실체» — `candidate_reviews` 후보 단위 행 (Q15 · 신규 측정)

| source | market | 행 | 가격 | KRW | 사람검토 | sys SAME | sys PRESUMED | tier EXACT | tier COMPARISON |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| DOMESTIC_LISTING | KR | **34** | 34 | 34 | **0** | 0 | 34 | 0 | 34 |
| WEB_SEARCH | KR | **6** | 6 | 6 | **0** | 1 | 5 | **1** | 5 |
| SELLER_URL | KR | **1** | 1 | 1 | **0** | 0 | 1 | 0 | 1 |
| **🇰🇷 소계** | | **41** | **41** | **41** | **0** | **1** | **40** | **1** | **40** |
| OVERSEAS_AUTO | 해외 | 271 | 271 | 0 | 38 | 46 | 222 | 46 | 222 |
| WEB_SEARCH | 해외/미확정 | 49 | 48 | 2 | 0 | 36 | 13 | 36 | 13 |
| GT_IMPORT | (null) | 17 | 1 | 0 | 17 | 3 | 2 | 1 | — |
| SELLER_URL | (null)/해외 | 6 | 1 | 0 | 5 | 1 | 0 | 1 | — |
| **전체** | | **384** | | | **60** | | | | |

🟢 **「가격 보유」가 DB 로 검증됐다** — 🇰🇷 국내 후보 **41행 전부** `price_amount` 보유 ·
**전부 KRW** · **전부 tier 보유**(COMPARISON 40 · EXACT 1).
🟢 교차 확인 — Q14 의 `DOMESTIC_LISTING KR 34` == Q15 의 34행(정확히 일치) ·
`WEB_SEARCH KR 7`(카운터) ↔ 6행(고유 URL) = **중복 1**.
🔴 `REVIEWED_SAME` 39 는 이 표에 **그 이름으로 없다** — 원래 source 로 이미 있다(의도).

### B-4 🔴🔴 **사람 검토 0 / 41** — 국내 후보는 **한 건도** 판단되지 않았다
(해외는 38/271 · GT_IMPORT 17/17 · SELLER_URL 5/6)

---

## C. 실제 코드 경로 (STEP 3)

| 단계 | 파일 · 위치 | 상태 |
|---|---|---|
| 후보 발견(국내) | `run-domestic-price-check.ts:1889`(DOMESTIC_LISTING) · `:2036`(WEB_SEARCH) · `:1790`(REVIEWED_SAME) | 🟢 돈다 |
| 등록부 검색 | `:1437 listDomesticPriceSources` → `:1560·:1581 searchDomesticShops` → `:1619 searchResults` | 🟢 구조 유지 · 🔴 **계측 없음** |
| URL 검증·추출 | `collectUrlCandidatePool` · `factsFromProductUrl` · `classifyUrlShape` | 🟢 |
| 동일상품 비교 | `cross-seller.ts`(축 9 · `SAME_MIN_AXES=5` · `PRESUMED_SAME_MIN_AXES=3` · 품번가점 3) | 🟢 문서와 일치 |
| 판정 저장 | `recordSeenCandidates` → `candidate_reviews`(082 적용) | 🟢 |
| **영속 링크** | `upsertDomesticProductLink`(`domestic-product-link.ts:271`) · **운영 호출부 `:2594` 하나** | 🔴 가드 7 |
| 가격 수집·관측 | 링크 뒤 `recordPriceObservations` → `price_observations` | 🔴 링크 종속(280/280) |
| MI 반영 | `market-intelligence.ts:676·679`(EXACT/COMPARISON) → `:698 domesticTransientRecords` · **`:539` GET 복원 합류** | 🟢 **양쪽 연결됨** |
| 가격 자격 승격 | `priceTierWithVerifiedSame`(`:277~287`) → `return "EXACT"` | 🟢 배선됨 |

### C-1 `upsertDomesticProductLink` 직전 가드 **일곱** (2201 루프 → 2594)
`error`(2202) → `unsupported`(2209) → `not_configured`(2214) → `후보 0`(2215) →
`NO_CANDIDATES`(2288) → `DROPPED`(2309→2365) → **`isTransientShopId`(2389→2561)** → upsert

---

## D. 단절 지점 (STEP 4)

### D-1 🔴 최초 단절 위치 — **「④ 영속 링크」가 아니다**
```
국내 후보 41건은 **전부 transient 생산자** 산출이다
   ⟹ `isTransientShopId`(2389)가 upsert 앞에서 끊는다 = **설계된 동작**
   ⟹ 🔴 「끊겼다」가 아니라 「**애초에 그 길로 가지 않는다**」
🟢 그리고 국내 «가격 판단» 은 **이미 MI 까지 연결돼 있다**(POST `geminiEvidence` ·
   GET 복원분 — `:539` 에서 같은 루프 · URL 단위 중복 제거)
```

### D-2 🔵🔵 **그래서 영속 링크가 없어서 «실제로» 잃는 것**
```
🔴 잃는 것 — `price_observations`(DOMESTIC_SHOP) **시계열** 과 그에 딸린
             **가격 변화 알림**(`price_alerts`) · 재관측 추세
🟢 잃지 «않는» 것 — 현재 국내 가격 비교 · 국내 가격대 · CASE 입력(전부 연결됨)
⟹ 🔴🔴 **「국내 가격 비교가 안 된다」는 사실이 아니다.** 안 되는 것은 **이력·알림** 이다
```

### D-3 🔴 측정불가 (0 으로 쓰지 않는다)
```
⒜ 「80건 중 SAME 인데 영속 연결 안 된 수」 — funnel 에 **후보 식별자가 없다**(카운터만)
⒝ **등록부 경로 후보 수** — funnel 이 등록부를 세지 않는다(DFI-01 F-1 이 잠근 공백)
⒞ 10-16~11-02 분석 횟수 — 그 구간 스냅샷에 `searchRun` 이 없다
⒟ `weakDropped` 518 의 사유 분해 — 합계 칸만 있다
⒠ candidatePool — P2 분모 1 · v1 0
```

---

## E. MI 영향 (네 축을 가른다)

```
① 화면 표시 후보       🇰🇷 41 (GET 재진입에서도 복원 · 표시 칸 + 집계 합류 둘 다)
② 비교 엔진 사용 후보   🇰🇷 41 (sys SAME 1 · PRESUMED_SAME 40)
③ 가격 집계 사용 후보   🇰🇷 **41** — tier `EXACT 1 + COMPARISON 40` 이 전부 자격을 가진다
④ 최종 MI 반영          🟢 국내 축이 선다 — 🔴 단 `domesticBasis = COMPARISON`
                       ⟹ `computePriceRecommendation` 은 **CASE D 유지**(EXACT 아니면 D)
제외 사유  🔴 없음 — 41건 중 가격 집계에서 빠진 것은 **0** 이다
```

🔴🔴 **그러므로 MI 개선의 병목은 ④ 영속이 아니라 ③ 판정이다** — `sys SAME 1 / 41`.
CASE 를 움직이려면 tier **EXACT** 가 필요하고, EXACT 는 **SAME** 에서만 나온다.

---

## F. 최소 개선안 (STEP 5)

### 🟢🟢 F-1 **최소 개선안 = 코드 변경 0** (이 트랙 네 번째)

```
1 현재 코드 동작   사람이 국내 후보에 SAME 을 누르면 `candidate_reviews.human_verdict='SAME'`
                  → `check/route.ts:459 verifiedSameUrlKeys`
                  → `priceTierWithVerifiedSame` → **`return "EXACT"`**(:286)
                  → `market-intelligence :676 exactShopRecords` → `domesticBasis = EXACT`
                  → **CASE 가 D 에서 움직인다**
2 실제 문제        🔴 **그 입력이 비어 있다** — 국내 후보 **사람 검토 0 / 41**
3 발생 조건        국내 후보가 화면에 서지만 아무도 판단하지 않는다
4 제품 영향        국내 축이 **영구히 `COMPARISON`** 에 머문다 ⟹ CASE D 고정
5 최소 변경        🟢 **코드 0.** 필요한 것은 **사람이 41건을 판단하는 것** 이다
6 변경 대상 파일   **없음**
7 기존 데이터 영향 없음(사람 판단은 시스템 판정을 덮지 않는다 · WU-131 양방향 계약)
8 회귀 위험        없음 — 자격 집합이 비면 `priceTierFromLink` 값 그대로(기존 동작 불변)
9 필요한 테스트    없음(새 코드 0) · 🟡 판단 뒤 **E2E 재확인 1회**
10 배포·DB 변경    **불필요**
```

🔵 **이 안이 지키는 금지 전수** — 판정 기준 0 · 가격 유효성 정책 0 · 전체 영속화 0 ·
transient 영속화 0 · 신규 판매처 0 · MI 집계 정책 0 · D3 전제 **아님**.

### 🟡 F-2 그 다음에만 의미가 있는 둘 (🔴 이번에 제안하지 않는다)
```
⒜ **등록부 경로 계수 3칸**(registryPassed · linksUpserted · observationsCreated)
   — 이력·알림 중단을 다음에도 사후 추적하려면 필요하다. 🟢 구현체는 `d3-funnel-only` 에 있다
   🔴 CPO 가 「D3 통합을 전제조건으로 삼지 않는다」고 했으므로 **F-1 과 분리** 한다
⒝ `candidate-review.ts:602` 의 **낡은 주석 1줄** 정정(082 적용 사실 반영)
   🔴 주석이라도 코드 파일 변경이라 이번 범위 밖이다
```

---

## G. 작업 실행 상태

| 구분 | 상태 |
|---|---|
| 코드 조사 | 🟢 완료(호출 그래프 · 가드 7 · 축 9 · 문턱 4 · 승격 경로) |
| 테스트 | ⚪ 실행 0(코드 변경 0 이므로 불필요) |
| 코드 변경 | 🟢 **0건** |
| Push | ⚪ 0 |
| Preview Build | ⚪ 0 |
| Preview Runtime | ⚪ 0 |
| PR / CI | ⚪ 0 |
| Production | ⚪ 0 |
| 운영 DB | 🟢 **읽기 전용 SELECT 2질의**(Q14 · Q15) · 세션·트랜잭션 `read_only=on` · COMMIT 0 |

---

## H. CPO 의사결정 요청

### 🟢 확정된 사실
```
① 「80건」은 transient 카운터의 합이고, 그중 **49%(39)가 과거 판단 재투입** 이다
② 국내 후보 **행 41건** 이 DB 에 실재하고 **전부 KRW 가격 + tier** 를 갖는다
③ 국내 가격은 **이미 MI 까지 연결돼 있다**(POST·GET 양쪽 · 제외 0)
④ 영속 링크가 없어서 잃는 것은 **이력·알림** 이고 **현재 가격 비교가 아니다**
⑤ MI 개선 병목은 **③ 판정**(sys SAME 1/41) 이다
⑥ 사람 SAME → tier **EXACT** → CASE 이동 경로가 **이미 배선돼 있다**(코드 0)
⑦ 사람 검토 **0/41** ⟹ 그 레버가 **한 번도 당겨지지 않았다**
```

### 🔴 아직 모르는 사실
```
⒜ 등록부 경로가 지금 후보를 내는지 — **계측 없음**
⒝ 10-15 링크 중단의 원인 — RODM-05 **원인 미확정** 유지
⒞ 41건 중 실제 동일상품이 몇인지 — **사람 판단이 0** 이다
```

### 🔵 CPO 결정이 필요한 사항
```
① **국내 후보 41건을 누가 언제 판단할 것인가**(CEO 육안 ↔ 셀러) — F-1 의 전제
② F-2 ⒜ 등록부 계수 3칸을 열 것인가(이력·알림 복구의 전제)
③ B38 §0-NOW 좌표 — ① 공급 ↔ ③ 판정 ↔ ④ 영속 중 어디로 고정할 것인가
   🔵 이번 측정은 **③ 판정** 을 가리킨다(①은 41건 확보로 비어 있지 않고, ④는 이력 축이다)
```

### 🔵 다음 최소 작업
> **국내 후보 41건에 사람 판정을 입력할 수 있는 상태인지 화면에서 확인하는 것 하나.**
> 🔴 코드 변경이 아니고, 그 확인 뒤에야 F-1 의 효과를 측정할 수 있다.

---

## 통합 진행상태표 (STEP 6)

| 작업 | 기존 상태 | 이번 재확인 | 최종 | 다음 조치 |
|---|---|---|---|---|
| 문서 우선순위 | 완료 보고 | 명문 근거 3건 확인 | **DONE** | 없음 |
| 9월→12월 복원 | 완료 보고 | 147줄 존재 | **DONE** | CPO 읽기 |
| 동일상품 규범 코드 검증 | 완료 보고 | 축 9·문턱 4 **일치** | **DONE** | 없음 |
| 영속 연결 규범 코드 검증 | 완료 보고 | 🔴 **2건 낡음**(GET 복원 · 082) | **정정 완료** | 문서 갱신(이 보고서) |
| 국내 후보 80건 출처 | 확인 필요 | Q14 생산자 분해 · 재투입 49% | **DONE** | 없음 |
| 가격 관측 실체 | 확인 필요 | Q15 — 41행 전부 KRW 가격 | **DONE** | 없음 |
| 후보 판정 분포 | 확인 필요 | sys SAME 1 · PRESUMED 40 | **DONE** | 없음 |
| 영속 링크 연결 | 확인 필요 | 🟢 설계상 transient 제외 확정 | **DONE** | F-2 ⒜ 는 CPO 결정 |
| MI 반영 | 확인 필요 | 🟢 41/41 집계 진입 · CASE D | **DONE** | 없음 |
| 원인 및 최소 개선안 | 미확정 | **코드 0 · 사람 판정 41건** | **확정** | CPO 결정 ① |
| B38 실행 좌표 | 기존 공급 측정 | 🔵 측정은 **③ 판정** 을 가리킨다 | **변경 승인 필요** | CPO 결정 ③ |

---

## 완료 기준 대조 (STEP 10)

| | 기준 | 결과 |
|---|---|---|
| 1 | 완료/미완료 분리 | 🟢 A 표 11항 |
| 2 | 80건 출처·산출 기준 | 🟢 B-1·B-2 |
| 3 | 「가격 보유」 실데이터 검증 | 🟢 B-3 — **41행 전부 KRW** |
| 4 | 판정 분포 | 🟢 B-3 |
| 5 | 영속 링크 생성 경로 | 🟢 C-1 가드 7 |
| 6 | 가격 관측 ↔ 링크 관계 | 🟢 280/280 링크 종속(RODM-04 재사용) |
| 7 | MI 반영 여부 | 🟢 E — 41/41 진입 · CASE D |
| 8 | 최초 단절 지점 | 🟢 **④가 아니다** — D-1 · 측정불가는 D-3 |
| 9 | 최소 개선안 | 🟢 F-1 — **코드 0** |
| 10 | 정본·보호 문서 무변경 | 🟢 5개 전부 main 과 차이 없음 |
