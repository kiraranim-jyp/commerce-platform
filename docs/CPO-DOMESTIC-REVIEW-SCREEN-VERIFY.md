# [완료 보고] 국내 사람 판정 화면 검증 — 여섯 단계를 각각 가른다

> 🔴 **코드 변경 0 · 테스트 변경 0 · 운영 DB 쓰기 0 · migration 0 · 배포 0 · Push 0 ·
> threshold 0 · 자동 SAME 승격 0 · 영속 링크 정책 0 · 등록부 계수 0 · 신규 어댑터 0.**
> 🟢 운영 DB 는 읽기 전용 세션(`transaction_read_only=on` · COMMIT 0)으로 **2질의**(Q15 · Q16).
> 🔴 신규 UI 를 만들지 않았다 — **기존 화면이 있는지** 만 확인했다.

---

## 0. 🔴🔴 먼저 — **「41건」의 분모를 정정한다** (CPO 주의가 맞았다)

```
candidate_reviews 중 market='KR'
  행(rows)            **41**
  🔴 **고유 URL        5**
  스냅샷 수            **35**
⟹ 🔴🔴 41 은 **고유 후보 URL 수가 아니다** — 같은 **판매처 URL 5개** 가
   스냅샷 35개에 걸쳐 반복 저장된 **(스냅샷, URL) 쌍 41개** 다
   (079 의 유니크가 `(snapshot_id, candidate_url)` **부분 유니크** 라서 그렇다)
🟢 그리고 그것이 **사람 판정의 단위** 와 일치한다 — CPO 가 2026-10-25 에
   「효력 범위 = 스냅샷 + 후보 URL 한정」으로 고정했다 ⟹ 41쌍을 각각 눌러야 한다
🔴 「국내 동일상품 후보를 41개 찾았다」로 적지 않는다. **판매처 URL 은 5개** 다
```

---

## 1. 여섯 단계 — 각각 **따로** 검증했다

| # | 단계 | 결과 | 근거 |
|---|---|---|---|
| ① | **화면이 존재한다** | 🟢 **있다** | `MarketPriceComparison.tsx:2393` `<details data-testid="mi-review-queue">` · 🟢 구역 셋 중 **첫째가 KR**(`:2385 { key:"KR", items:kr }`) |
| ② | **화면에서 후보가 조회된다** | 🟡 **갈린다**(아래 1-② ) | live 🟢 / 재진입 🟡 |
| ③ | **사람이 판단할 수 있다** | 🟢 **있다** | `:2542 <CandidateSelect row={row} api={api} />` · 버튼 어휘 `HUMAN_REVIEW_VALUES` 넷(동일/유사/다름/보류) · `api` 는 `:613 useCandidateReview(snapshotId)` → `:1360` 로 **실제 전달됨** |
| ④ | **판단이 저장된다** | 🟢 **된다** | `use-candidate-review.ts:154` POST `/api/price-history/{id}/candidate-reviews` → `candidate_reviews.human_verdict` · 🟢 **082 가 적용돼** `WEB_SEARCH`·`DOMESTIC_LISTING` source 가 CHECK 를 통과한다 |
| ⑤ | **가격 tier 에 반영된다** | 🟡 **POST 에서만** | `run-domestic-price-check.ts:2509 priceTierWithVerifiedSame` → `:286 return "EXACT"` · 🟢 그 호출이 **transient 분기 안**(2389~2562)이라 국내 41건에 **적용된다** · 🔴 그러나 GET 복원분은 **저장된 tier 그대로**(`savedCandidateRowsToEvidence` — `priceTier: r.priceTier`, 승격 0) |
| ⑥ | **최종 MI CASE 가 바뀐다** | 🟢 **구조적으로 가능** · 🔴 **실측 0** | `market-intelligence.ts:676 EXACT → exactShopRecords` → `domesticBasis = EXACT` ⟹ `computePriceRecommendation` 이 **CASE D 를 벗어난다** · 🔴 사람 판정이 **0** 이라 실제로 일어난 적이 없다 |

### 1-② 「후보가 조회된다」를 둘로 가른다
```
live (POST /check)   🟢 **선다** — `DomesticPriceIntelligencePanel.tsx:2668~2676` 가
                     생산자 **여섯** 을 합친다(`geminiEvidence` · `urlCandidate` ·
                     `overseasAuto` · `reviewedSame` · **`domesticListing`** · **`webSearch`**)
                     🟢 국내 둘은 과거에 **빠져 있었고**(CORE-2R-5 · E2E-03 UI FIX) **지금은 배선됐다**
재진입 (GET)         🟡 **선다 — 단 판단 근거가 줄어든다**
                     `rows: anyEvidence ? [...여섯...] : saved`(= `data.savedCandidateRows`)
```

### 🔴🔴 1-②-b **재진입에서 비는 칸 — 측정으로 확정했다**
```
`candidate_reviews` 실제 칸 전수(24개)에 **`candidate_brand` 가 없고
`candidate_model_code` 도 없다**(내가 그 이름으로 질의해 **FAIL** 로 확인했다)
⟹ `toSavedCandidateRows` 가 **brand·modelCode·description 을 세우지 않는다**
⟹ 🔴 재진입 비교표의 **브랜드·품번 칸이 「응답에 없음」** 으로 뜬다
   (그 어휘가 이미 있다 — `REVIEW_CANDIDATE_VALUE_NOT_IN_RESPONSE`)
⟹ 🔴 자격 게이트 `isCandidateInMiList` 의 입력도 brand=null · modelCode=null 이 된다
   (제목 · URL 만 남는다)

🇰🇷 41행의 실제 보유율(Q16)
   제목 **41/41** · 도메인 **41/41** · match_truth **41/41** · 사유 **40/41** ·
   blocker **40/41** · 가격검증 **40/41**
   🔴 **이미지 0/41** · 🔴 재고 **전건 null**
🟢 ⟹ `hasIdentityEvidence`(match_truth 또는 사유)는 **41/41 통과 가능**
🔴 ⟹ 그러나 **육안 비교의 이미지 축이 전건 빈다** — WU-099 에서 「측정불가 12건」을
      만든 그 조건과 **같은 모양** 이다
```

---

## 2. 경로 전수 (파일 · 함수 · 테이블)

```
화면      apps/admin/src/app/pipeline/commerce/MarketPriceComparison.tsx
          · `ReviewQueueSection`(:2336) · `<details data-testid="mi-review-queue">`(:2393)
          · 구역 KR / OVERSEAS / UNRESOLVED(:2384~2388)
선별기    mi-same-candidates.ts:586 `selectReviewQueue(rows, scope, origin)`
          게이트 넷 — `rowInScope` → URL 중복 → 🔴 `tier==="SAME"` 제외 →
                     `hasIdentityEvidence` → `isCandidateInMiList`
입력      DomesticPriceIntelligencePanel.tsx:2641 `marketComparisonInput`
          → CommerceWorkspace.tsx:865 state → :3790 `<MarketPriceComparison rows=…>`
선택기    `CandidateSelect`(:2568) · 어휘 `HUMAN_REVIEW_VALUES` / `HUMAN_REVIEW_BUTTON`
훅        commerce/use-candidate-review.ts — GET :107 · **POST :154**
API       apps/admin/src/app/api/price-history/[snapshotId]/candidate-reviews/route.ts
테이블    `candidate_reviews` (079 + 080~083 · **082 가 국내 source 둘을 허용**)
자격 리더 _lib/candidate-review.ts `listSnapshotVerifiedSameKeys`
          🔴 **snapshot_id 한정** + `human_verdict='SAME'` 만 · 🟢 market·source 필터 **없다**
공급      check/route.ts:342~344 → :459 `verifiedSameUrlKeys`
승격      run-domestic-price-check.ts:277 `priceTierWithVerifiedSame` → :286 `"EXACT"`
          🟢 호출 :2509 (**transient 분기 안**) · 🔴 호출부는 **그 하나뿐** 이다
집계      market-intelligence.ts:676 EXACT → `exactShopRecords` · :698 `domesticTransientRecords`
복원      market-intelligence.ts:296 `restoreSavedCandidates` → :539 집계 루프 합류
          🔴 :252 `savedCandidateRowsToEvidence` — `priceTier: r.priceTier`(**승격 0**)
테스트    commerce/__tests__/review-queue-wiring-02.test.ts(선별기 · :640 소스 앵커) ·
          _lib/__tests__/wu-131-candidate-review.test.ts(저장 · 양방향 계약)
```

---

## 3. 🔴 정정 — 내가 조사 중 **두 번** 틀렸고 둘 다 확인해서 잡았다

```
❌ 「`:2509` 승격은 등록부 경로다」 — 두 sed 범위를 **합쳐 읽어** 분기 끝을 잘못 봤다.
   🟢 실제 transient 분기는 **2389 → 2562**(push 종료 2560 · `continue` 2561)이고
      `:2509` 는 **그 안** 이다 ⟹ 국내 transient 후보도 승격 대상이다
❌ 「`candidate_brand` 칸으로 보유율을 센다」 — 그 칸이 **없다**.
   🟢 질의가 FAIL 로 멈춰 **거짓 숫자가 나오지 않았다** · 칸을 읽고 다시 썼다
```

---

## 4. 결론 — **화면은 있다. 막는 것은 둘이다**

```
🟢 ①③④ 는 **이미 있다** — 화면 · 버튼 · 저장 경로 · DB CHECK(082) 전부
🟢 ⑤⑥ 의 사슬도 **배선돼 있다** — 사람 SAME → EXACT → CASE 이탈
🔴 막는 것 둘:
   ⒜ **사람 판정이 0 건이다**(41쌍 중 0) — 입력이 비어 있다
   ⒝ **재진입 비교 근거가 약하다** — 브랜드·품번 칸이 DB 에 없고 이미지가 0/41 이다
      ⟹ 새로 분석하지 않고 열면 「제목 + 도메인 + 사유」로만 판단해야 한다
🟡 그리고 ⑤는 **재분석 1회가 필요하다** — SAME 을 누른 직후 새로고침해도 복원 tier 는
   COMPARISON 이다. 🟢 다음 분석이 돌면 EXACT 로 저장되고 그 뒤 복원도 EXACT 다(자기 치유)
```

### 🟡 최소 구현 위치 제안 (🔴 구현하지 않았다 · CPO 결정)
```
⒜ **아무것도 만들지 않는 안**(가장 작다) — 셀러가 상품을 열고 **분석을 한 번 돌린 뒤**
   「검토 대기」를 펼쳐 판단한다. 🟢 코드 0 · migration 0. 🔴 재진입만으로는 ⒝ 때문에 약하다
⒝ 재진입 근거 보강 — `candidate_reviews` 에 **브랜드·품번 두 칸 추가**
   🔴 **migration 이라 이번 범위 밖이다**(CPO 승인 사안) · 🟢 쓰는 쪽(`toSavedCandidateRows`)은
      칸만 늘리면 되고 판정·가격·집계 정책은 **한 줄도 바뀌지 않는다**
⒞ 이미지 0/41 — 국내 추출 경로의 `image_url` 공백이고 **별 축** 이다(이번에 건드리지 않았다)
🔴 셋 다 **threshold · 자동 승격 · 영속 링크 정책 · 등록부 계수 · 어댑터** 와 무관하다
```

### 🔵 CPO 결정 요청
```
① ⒜ 로 먼저 갈 것인가(코드 0) — 그러면 **다음 작업은 판정 입력과 그 결과 측정** 이다
② ⒝ 의 두 칸 추가(migration)를 열 것인가 — 재진입 판단 품질의 전제다
③ 🔴 사람 판정 단위가 **(스냅샷, URL)** 이라 같은 판매처를 스냅샷마다 다시 묻는다.
   그 범위를 넓힐지(`origin_code` 축)는 CPO 가 2026-10-25 에 좁게 고정한 사안이다
```

---

## 작업 실행 상태
| 구분 | 상태 |
|---|---|
| 코드 조사 | 🟢 완료(화면·선별기·훅·API·테이블·자격·승격·집계·복원) |
| 코드 변경 | 🟢 **0건** |
| 테스트 | ⚪ 0(변경 0) |
| 운영 DB | 🟢 읽기 전용 **2질의**(Q15 · Q16) · COMMIT 0 |
| Push / PR / Merge / Production | ⚪ 0 |
| 신규 UI | ⚪ **0** — 기존 화면 확인만 |
