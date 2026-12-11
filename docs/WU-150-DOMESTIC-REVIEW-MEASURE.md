# [WU-150 완료 보고] 국내 후보 사람 판정 및 MI 효력 실측

> 🔴 **운영 코드 변경 0**(변이 둘은 백업→적용→**바이트 동일 복구** · `git diff` 빈 목록) ·
> **운영 DB 쓰기 0** · migration 0 · threshold 0 · 자동 SAME 승격 0 · 후보 생산자 0 ·
> 어댑터 0 · 영속 정책 0 · 이미지 0 · 판정 단위 0 · 신규 UI **0** · 배포/Push/PR/Merge **0**.
> 🟢 운영 DB 는 읽기 전용 세션(`transaction_read_only=on` · COMMIT 0)으로 **1질의**(Q17).
> 🔴 **실제 사람 판정 쓰기는 하지 않았다** — `fetch` 를 가로채 **요청 payload 만** 봤다.

## 기준선
```
브랜치 rodm-01-readonly-measurement · HEAD df915822 · behind 0 / ahead 13
보존 브랜치 5개 해시 불변 — 17d651cc · ac79b4d2 · 0d1facc3 · 6bd4e9f1 · 833bcb22
보호 문서 5개 전부 **main 과 차이 없음**
작업트리 수정 29건 = 🔴 **전부 테스트 산출물 JSON**(사용자/기존분) — 건드리지 않았다
```

---

## A. 대상 데이터 분모 — **PASS**(재현됨)

```
candidate_reviews · market='KR'
  행 **41** · 스냅샷 **35** · 고유 URL **5** · (스냅샷,URL) 쌍 **41** · snapshot_null **0**
🟢 이전 보고와 한 자리도 다르지 않다
판정 분포 — human_verdict **전건 null**
  PRESUMED_SAME / COMPARISON  DOMESTIC_LISTING 34(URL 3) · WEB_SEARCH 5(URL 1) · SELLER_URL 1(URL 1)
  SAME          / EXACT       WEB_SEARCH 1(URL 1)
🟢 **PRESUMED_SAME 40 · SAME 1** — CPO 숫자와 일치. SAME 1 은 정상 제외
🔵 그룹별 URL 합은 **6** 인데 전체 고유 URL 은 **5** ⟹ **같은 URL 이 스냅샷에 따라
   다른 판정을 받았다** — 효력 범위가 (스냅샷, URL) 이어야 하는 실증이다
```

---

## B. 셀러 화면 실제 노출 — 🔴 **FAIL**(복원분) · 🟢 PASS(품번 있을 때)

🔴🔴 **이것이 WU-150 의 핵심 실측이고, 내 직전 보고를 정정한다.**

```
마운트 DOM(복원 41행 · 모든 `<details>` 를 열어 셀러가 보는 상태로)
🟢 「🇰🇷 국내」 후보 **카드** 구역 — 「국내 소싱 후보 6곳」이 **선다**
🔴🔴 「**검토 대기 후보 0건**」 · 「**검토 대기 후보가 없습니다**」
⟹ 🔴 **영역은 있는데 국내 후보가 그 영역에 들어가지 못한다**
🔴 「화면이 있다」와 「후보가 선다」는 **다른 사실** 이다 — 내 직전 보고는 ②를 🟡 로 적었다
```

### 🔴 막는 게이트를 **분리해 확정했다**
```
selectReviewQueue(복원 41행, "KR", 원상품)      → **0건**
selectReviewQueue(복원 41행, "KR", 원상품없음)   → **선다**   ⟹ `hasIdentityEvidence` 는 통과
⟹ 막는 것은 **진입 자격** `isCandidateInMiList` 다

evaluateCandidateEligibility 실측값
  복원분(브랜드·품번 없음)  **EXCLUDED** · 사유 **GENERIC_TOKENS_ONLY**
  live · 브랜드만           **EXCLUDED** · GENERIC_TOKENS_ONLY
  live · **품번만**          **ELIGIBLE**  · **CODE_LINK**
  live · 둘 다              ELIGIBLE  · BRAND_LINK + CODE_LINK
🟢🟢 ⟹ 열쇠는 **품번 하나** 다. 브랜드만으로는 서지 않는다
🔴 한국어 후보 제목이 영문 원상품과 **일반 토큰만** 겹친다(헌장의 `NO_TITLE_OVERLAP` 과 같은 축)
🔴 `candidate_reviews` 칸 24개에 **품번 칸이 없다** ⟹ 복원분은 **구조적으로** EXCLUDED
```

---

## C. 사람 판정 입력 가능 — 🔴 **FAIL**(복원분) · 🟢 **PASS**(품번 있을 때)

```
🔴 복원 41행 → 「동일」 버튼이 **DOM 에 없다**(검토 대기가 비었으므로)
🟢 같은 행에 **품번만 더하면** → 버튼 넷이 선다(`HUMAN_REVIEW_BUTTON`)
```

## D. API 요청 전달 — 🟢 **PASS**(쓰기 0)

```
「동일」 클릭 → POST **`/api/price-history/snap-1/candidate-reviews`**
payload 에 그 후보 URL 과 `SAME` 이 실린다 · 🟢 **그 스냅샷으로 간다**(URL 전역 아님)
🔴 `fetch` 를 stub 했으므로 **DB 에 한 행도 쓰지 않았다**
```

## E. 저장 경로 및 효력 범위 — 🟢 **PASS**(코드)

```
route  apps/admin/src/app/api/price-history/[snapshotId]/candidate-reviews/route.ts
훅     commerce/use-candidate-review.ts GET :107 · POST :154
제약   079 + **082 적용**(커밋 288c12e3) ⟹ `WEB_SEARCH`·`DOMESTIC_LISTING` 통과
격리   🟢 같은 URL 의 다른 스냅샷 판정은 **서로 덮지 않는다** — 부분 유니크가
       `(snapshot_id, candidate_url)` 이고 쌍 41 == 행 41(측정 A)
```

## F. VERIFIED SAME 키 반영 — 🟢 **PASS**

```
listSnapshotVerifiedSameKeys — **snapshot_id 한정** + `human_verdict='SAME'` 만
🟢 **국내를 배제하는 축이 없다** — 본문에 `market` 도 `source` 도 없다(계약으로 잠금)
🟢 그 키가 `/check` 에서 `verifiedSameUrlKeys` 로 운영 실행기에 넘어간다
```

## G. transient 경로 EXACT 승격 — 🟢 **PASS**(운영 함수 실측)

```
priceTierWithVerifiedSame — 자격 집합 비면 **COMPARISON 유지** ·
  그 URL 이 있으면 **"EXACT"** · 🔴 **다른 URL 의 자격으로는 안 올라간다**
🟢 호출 위치가 **transient 분기 안** 이다(`isTransientShopId` 분기 → `continue` 앞) ⟹
   국내 41건이 그 경로다. 🔴 **그 호출부는 하나뿐** 이다
🔴 **복원 경로는 승격하지 않는다** — `savedCandidateRowsToEvidence` 가
   `priceTier: r.priceTier` 로 저장값을 그대로 쓴다 ⟹ **다음 분석 1회가 필요하다**
```

## H. exactShopRecords / domesticBasis — 🟡 **PARTIAL**

```
🟢 소스 앵커 PASS — `priceTier === "EXACT"` → `exactShopRecords` →
   `domesticBasis: domesticMarketSplit.basis`
🔴 **운영 실측이 아니다** — 그 구간은 `computeMarketIntelligence` 안이고 DB 가 필요하다
```

## I. MI CASE 전후 — 🟡 **PARTIAL**(함수 수준) · 🔴 운영 E2E **NOT TESTED**

```
🟢 computePriceRecommendation(운영 owner) 실측
   domesticBasis **COMPARISON** → marketCase **"D"**        ← 지금 국내 40행의 상태
   domesticBasis **EXACT**      → **"D" 아님** + 추천가가 **생긴다**
   domesticBasis EXACT + 가격 null → **"D"** (🔴 등급만으로 바뀌지 않는다)
🔴🔴 **「사람이 눌렀고 다음 분석에서 CASE 가 바뀌었다」는 실측하지 않았다** —
   실제 저장이 승인 전이다. **PASS 로 적지 않는다.**
🟢 증명된 범위 — 사슬의 각 칸이 그 입력에 그렇게 반응한다는 것까지
```

---

## J. 발견된 결함과 최소 수정안 (🔴 구현 0)

### 🔴 결함 1 — **진입 자격이 국내 복원 후보를 전건 탈락시킨다**
```
현상   검토 대기 0건 · 사람 판정 버튼 미렌더
원인   `isCandidateInMiList` = `eligibility === "ELIGIBLE"` 만 통과 ⟹
       브랜드·품번이 없는 복원분은 `GENERIC_TOKENS_ONLY` 로 **EXCLUDED**
영향   🔴 **CPO 결정 ⒜(코드 0 으로 기존 화면 사용)가 복원 경로에서 성립하지 않는다**
```

### 🔴🔴 결함 2 — **주석과 코드가 어긋난다**(그 자리가 결함 1 의 원인)
```
`mi-same-candidates.ts` 선별기 주석:
  「「확인 불가」는 **거르지 않는다**(술어가 `EXCLUDED` 만 막는다)」
실제 호출: `isCandidateInMiList`(= **ELIGIBLE 만** 통과)
🟢 주석이 말하는 술어는 같은 파일의 **`isCandidateEligibleForDisplay`**
   (`eligibility !== "EXCLUDED"`)로 **이미 존재한다**
🔴 그 술어 자신이 「목록 게이트로 쓰지 말라」고 적어 뒀다 ⟹ **둘 중 어느 쪽이 정책인지는
   CPO 판정 사안** 이다. CTO 가 고치지 않았다
```

### 🟡 최소 수정안 세 갈래 — **구현하지 않았다**
```
⒝-1 🔵 **1줄** — 선별기의 술어를 주석이 말하는 대로(`EXCLUDED` 만 차단) 맞춘다
     🟢 효과 — 복원 국내 후보가 **검토 대기에 선다**(migration 0 · DB 0 · 판정 0 · 가격 0)
     🔴 그러나 **노출 정책 변경** 이다 — 2026-09-19 사고(「유력 후보 5건」)의 그 축이라
        CPO 가 판정해야 한다. 🔴 그리고 다른 시장 후보도 같이 늘어난다
⒝-2 🟡 migration(브랜드·품번 두 칸) — 🔴 **단독으로는 부족할 수 있다**:
     live 경로에서 국내 후보의 품번 보유율이 **측정 불가** 다(그 칸이 없어 과거값을 모른다)
     🔴 메모 `candidate-code-path-ignores-the-title` 가 「후보 품번은 제목을 안 읽는다」고
        기록해 뒀다 ⟹ 한국 쇼핑몰 제목의 품번은 지금 읽히지 않는다
⒞ 🔴 아무것도 안 하고 **live 세션 안에서만** 판정 — 그때도 품번이 없으면 역시 0 이다
🔵🔵 **그래서 「migration 이 필요한가」보다 «먼저» 볼 것이 ⒝-1 1줄이다**(CPO 보류 ②의 입력)
```

### 🔴 측정 불가(0 으로 쓰지 않는다)
```
⒜ live(POST) 경로에서 국내 후보의 **품번 보유율** — `candidate_reviews` 에 그 칸이 없다
⒝ 「사람이 눌렀고 다음 분석에서 CASE 가 바뀌었다」 — 쓰기 승인 전
⒞ 실제 Production 화면 — CTO 가 로그인 뒤 화면을 볼 수 없다(마운트 DOM 축)
```

---

## 항목별 판정

| | 검증 항목 | 판정 | 증거 |
|---|---|---|---|
| A | 대상 데이터 분모 | 🟢 **PASS** | Q17 (41/35/5/41 · PRESUMED 40 · SAME 1) |
| B | 셀러 화면 실제 노출 | 🔴 **FAIL**(복원) · 🟢 PASS(품번) | 마운트 DOM B-1~B-4 |
| C | 사람 판정 입력 가능 | 🔴 **FAIL**(복원) · 🟢 PASS(품번) | B-3 · C-1 |
| D | API 요청 전달 | 🟢 **PASS** | C-1(POST URL + payload) |
| E | 저장 경로 · 효력 범위 | 🟢 **PASS**(코드) | route · 082 · 쌍 41 == 행 41 |
| F | VERIFIED SAME 키 반영 | 🟢 **PASS** | G-1 · G-2 |
| G | transient EXACT 승격 | 🟢 **PASS** | F-1~F-3 · G-3 · G-4 |
| H | exactShopRecords / domesticBasis | 🟡 **PARTIAL** | G-5(소스 앵커) |
| I | MI CASE 전후 | 🟡 **PARTIAL** / 🔴 운영 **NOT TESTED** | H-1~H-3 |
| J | 결함 · 최소 수정안 | 🟢 **제출** | 결함 2건 · 안 셋 |

## 검증 품질
```
🟢 하니스 **2파일 · 19 단언**(마운트 DOM 8 + 운영 함수/앵커 11) — 전부 PASS
🟢 음성 대조 — M1(승격 반환 죽임) **1 FAIL** · M2(자격 게이트 죽임) **3 FAIL** →
   **바이트 동일 복구**(운영 2파일 `git diff` 빈 목록)
🔴 회귀 — 709파일 중 **12파일 18건 실패** · typecheck **14**
   🟢 **제 두 파일은 실패 0 · typecheck 0** 이다
   🔴🔴 실패한 12개는 **이름이 1:1 로 대응하는 산출물 JSON 이 작업트리에서 수정된 상태** 다
      (kids-identity-strategy-stabilization · mllc-01 · mi-composite-identity-eval ·
       mi-operational-code-counterfactual · uied0*) · typecheck 14 도 전부 기존 `kids-*` 파일
   🔴 **내가 메모의 함정을 밟았을 수 있다** — 「회귀로 하니스를 돌리면 산출물에 쓰기가
      발생한다 · 해시를 앞뒤로 뜬다」를 이번에 **뜨지 않았다** ⟹ 그 29개 JSON 이
      내 실행 때문인지 사용자 작업인지 **가를 수 없다**.
      🟢 그래서 **복구하지 않았다**(사용자 작업일 수 있다 · 임의 checkout 금지)
```

## 🔵 다음 한 수 (CPO 결정)
```
① ⒝-1 **1줄**(선별기 술어)을 열 것인가 — 🔴 노출 정책이라 CTO 가 고치지 않았다
② 그 전에 live 경로 국내 후보의 **품번 보유율**을 재려면 분석 1회를 돌려야 한다
   (🔴 그것은 외부 HTTP 를 쓰는 실행이고 별도 승인 사안)
③ 작업트리 산출물 JSON 29건의 처리 — 🔴 사용자 작업일 수 있어 CTO 가 손대지 않았다
```
