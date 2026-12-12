# V6 PART 3 — `DomesticProductLink` 영속 근거축 조사 · 설계 권고

> 🔴 **이 단계에서 실행하지 않은 것**: schema 변경 **0** · migration **0** ·
> 운영 DB 쓰기 **0** · 기존 데이터 소급 수정 **0** · 운영 코드 변경 **0**.
> 측정은 **읽기 전용 세션**(RODM-03 승인 6조건)으로만 했다 —
> `scripts/v6-link-basis-survey.mjs` · 질의 허용목록 `V6-Q1`~`V6-Q5` · 전부 `SELECT` ·
> `COMMIT` 을 보내지 않는다(항상 `ROLLBACK`).

---

## 3-A. 현재 구조 (코드 · migration · 운영 DB 실측)

### ① schema — 근거축 칸이 **없다**

| 칸 | 출처 | 뜻 | 자격 판정에 쓸 수 있는가 |
|---|---|---|---|
| `match_truth` | 030 | `EXACT_IDENTIFIER`·`STRONG_IDENTIFIER`·`TEXT_CONFIRMED`·`SIMILAR`·`INSUFFICIENT_EVIDENCE`·`CONFLICT` · nullable · **backfill 없음** | 🟢 쓴다(S2-1 현행) |
| `verified` / `verified_at` | 029 | 사람이 직접 확인·승인했다 | 🟢 쓴다(S2-1 현행) |
| `matched_model_name` | 029(값은 MATCHING-FIX-01 Phase C 부터) | **판정(`compareModelCode`)에 실제로 들어간 국내측 코드 그 값** | 🟡 「코드가 있었다」까지만 — 일치 여부는 말하지 않는다 |
| `match_reasons text[]` | 029 | 사람이 읽는 근거 문장 + `HUMAN_CONFIRMATION_PREFIX` 표식 | 🔴 **문자열 재해석 금지**(CPO 3-B) |
| `cross_seller_verdict` | 055 | `compareCrossSellerProducts` 판정 | 🔴 **칸 주석이 금지한다** — 「측정 전용 — 어떤 판정/가격 계산에도 입력으로 쓰이지 않는다」 |
| `vision_*` | 056 | Vision 관측 | 🔴 같은 이유로 관측 전용 |
| — | — | **근거축(`crossSellerAxes`)** | 🔴 **칸이 없다** |

### ② owner — 쓰기 경로는 하나다

```
upsertDomesticProductLink   apps/admin/src/app/api/domestic-price-sources/_lib/domestic-product-link.ts:271
  유일 호출부              run-domestic-price-check.ts:2625
  unique                   (snapshot_id, source_id) — 재검색은 갱신이다
  사람 기록 보존           verified=true 는 재검색으로 되돌리지 않는다 ·
                           match_reasons 의 사람 확인 표식은 carry 한다
```

### ③ 후보 → 영속 링크 전환 경로

```
searchDomesticShops(등록부) → withConfidence → attachMatchTruth → judgeDomesticCandidate
  → JUDGED → ⒜ transientEvidenceSink.push(일시 축)      ← S2-1 ①
           → ⒝ upsertDomesticProductLink(영속 축)       ← S2-1 ②
🔴 일시 샵(`isTransientShopId`)은 ⒝ 앞에서 끊긴다 — 그래서 두 축의 모집단이 다르다
```

### ④ `crossSellerAxes` 의 범위와 수명 — **요청 안에서 죽는다**

```
생성   match.ts:677   withConfidence 가 후보 객체에 싣는다(types.ts:136 · optional)
소비   run-domestic-price-check.ts:2543   S2-1 이 일시 축 basis 로 해석한다
🟢 **같은 스코프의 :2625 에서 영속 upsert 가 일어난다** ⟹ 쓰려면 지금 쓸 수 있다
🔴 그런데 upsert 입력에 그 칸이 **없다** ⟹ 응답이 끝나면 사라진다
🔴 GET 재진입 복원(`candidate_reviews` · 079/081)에도 **axes 칸이 없다**
```

### ⑤ 영속 링크 이후 가격 집계 경로

```
listDomesticProductLinks → tierBySourceId(priceTierFromLink: matchTruth·verified)
  → S2-1 ② 자격 게이트 → exactShopRecords / comparisonShopRecords
  → domesticCompetition(권위 집계 · 국내 최저가 · 판매판정 입력 · price_alerts)
```

### ⑥ 셀러 확정이 저장되는 자리는 **둘이고 서로 join 되지 않는다**

```
⒜ domestic_product_links.verified           등록부 링크 축(사람 승인)
⒝ candidate_reviews.human_verdict (079)     후보 카드 축(셀러 판정 · snapshot_id + candidate_url)
🔴 ⒝ 의 생산자는 `recordSeenCandidates`(check/route.ts:902)이고 입력은
   **일시 생산자 다섯**(WEB_SEARCH · DOMESTIC_LISTING · OVERSEAS_AUTO · GEMINI · SELLER_URL)뿐이다
   ⟹ 등록부 링크는 그 표에 **행을 만들지 않는다**
🟢 실측이 그것을 확인했다 — **V6-Q4 = 0 rows**
   (`domestic_product_links.external_url` ↔ `candidate_reviews.candidate_url` 조인 **0건**)
```

### ⑦ 기존 레코드에서 근거를 복원할 수 있는가 — **대부분 불가** (운영 전수 90 링크)

**V6-Q1 (전수 · status 전건 `ACTIVE`)**

| `match_truth` | `verified` | 링크 | S2-1 basis | 집계 |
|---|---|---:|---|---|
| `STRONG_IDENTIFIER` | true | 31 | `CODE_CONFIRMED` | 🟢 포함 |
| `EXACT_IDENTIFIER` | true | 23 | `CODE_CONFIRMED` | 🟢 포함 |
| `SIMILAR` | false | 18 | `NOT_SAME` | ⚪ 전부터 제외(tier `REFERENCE`) |
| `TEXT_CONFIRMED` | false | 12 | `NAME_ONLY` | 🔴 **새로 제외** |
| `(null)` | true | 4 | `SELLER_CONFIRMED` | 🟢 포함 |
| `(null)` | false | 2 | `NOT_SAME` | 🔴 **새로 제외** |

**V6-Q2 (복원 재료 보유율)**

| `match_truth` | n | `matched_model_name` 있음 | `cross_seller_verdict` 있음 |
|---|---:|---:|---:|
| `STRONG_IDENTIFIER` | 31 | 12 | 12 |
| `EXACT_IDENTIFIER` | 23 | **0** | 0 |
| `SIMILAR` | 18 | 0 | 0 |
| `TEXT_CONFIRMED` | 12 | **2** | 8 |
| `(null)` | 6 | 0 | 0 |

```
**V6-Q3 (KRW 국내 관측 조인 · `price_observations.source='DOMESTIC_SHOP'` + `price_krw not null`)**

| `match_truth` | `verified` | 관측 보유 링크 | KRW 관측 |
|---|---|---:|---:|
| `STRONG_IDENTIFIER` | true | 29 | 90 |
| `EXACT_IDENTIFIER` | true | 23 | 75 |
| `SIMILAR` | false | 18 | 67 |
| `(null)` | true | 4 | 29 |
| `TEXT_CONFIRMED` | false | 10 | 19 |

```
🔴 **전수 링크 수(V6-Q1)와 「관측 보유 링크 수」는 다른 칸이다** — STRONG 31 → 29 ·
   TEXT_CONFIRMED 12 → 10 · `(null)`+false 2 → **0**(그 둘은 KRW 관측이 아예 없다)
S2-1 «전» tier 자격 관측 **213**(90+75+29+19)  →  «후» 유효 **194** · 제외 **19**
```

🔴 자격이 갈리는 군은 `TEXT_CONFIRMED` 12건이고 그중 코드 칸을 든 것이 **2건** 이다
   ⟹ 10/12 는 **저장된 데이터만으로 근거를 복원할 수 없다**
🟡 나머지 8건은 `cross_seller_verdict` 를 들고 있고 **V6-Q5 로 전부 `PRESUMED_SAME`** 이다
   ⟹ 「식별자 경로가 `crossSellerReserved` 로 막혀 TEXT_CONFIRMED 가 된 군」이라는 **정황** 이지만
   🔴 그 칸은 **055 주석이 판정 입력 사용을 금지** 한다 ⟹ 복원 재료로 **쓰지 않는다**
```

---

## 3-B. D1 정책 완전성 — 🔴 **영속 축은 D1 을 «완전히» 충족하지 못한다**

| D1 근거 | 동일상품 판정 | 국내 가격 집계 | 일시 축(S2-1 ①) | 영속 축(S2-1 ②) |
|---|---|---|---|---|
| 브랜드+품번 | 100% | 포함 | 🟢 `matchTruth` 식별자 | 🟢 `match_truth` 식별자 |
| 브랜드+상품명 | 100% | 셀러 확인 전 제외 | 🟢 `TEXT_CONFIRMED` + 축 없음 | 🟢 `TEXT_CONFIRMED` |
| 브랜드+품번+상품명 | 100% | 포함 | 🟢 `crossSellerAxes` 의 `MODEL_CODE` | 🔴 **구분 불가** |
| 셀러 확정 | 100% | 포함 | 🟢 `verifiedSameUrlKeys`·`ceoSameUrlKeys` | 🟡 `verified` 는 되지만 `candidate_reviews` 와 **join 0** |

### 🔴 그 공백이 «이론» 이 아닌 이유 — `TEXT_CONFIRMED` 는 두 길로 생긴다

```
deriveMatchTruth (packages/crawler/src/comparison-search/match-truth.ts)
 ⒜ :256  modelCode === "unavailable" + 텍스트 등급 high  → TEXT_CONFIRMED   (코드 증거 없음)
 ⒝ :287  crossSeller === "PRESUMED_SAME"                → TEXT_CONFIRMED
         🔴 :237 의 식별자 경로는 `crossSellerReserved`(= PRESUMED_SAME) ·
            `observedDifference` · `colorUnverified` 가 **앞에서 막는다**
         ⟹ `modelCode === "exact"` 여도 TEXT_CONFIRMED 로 내려온다
⟹ 🔴 `match_truth` 한 칸으로는 ⒜ 와 ⒝ 를 **구분할 수 없다** — D1 3행이 거기 들어 있다
🟢 실측 정황도 그 모양이다 — TEXT_CONFIRMED 12건 중 8건이 `cross_seller_verdict = PRESUMED_SAME`
```

🔴 **그래서 「현재 구조가 D1 을 완전히 충족한다」로 적지 않는다**(CPO 문장 그대로).
🟢 현재 구현의 성질은 **보수적 안전** 이다 — 구분이 불가능한 군을 **제외** 쪽으로 보낸다.
🔴 대가는 **누락(recall)** 이고 측정됐다 — 아래 3-C 상한 표.

---

## 3-C. 데이터 모델 개선안 — 세 대안 비교

### 안 ① 영속 링크에 근거축과 출처를 저장한다 (migration 1건)

```
migration  domestic_product_links
             add column domestic_aggregation_basis text
               check (… in ('CODE_CONFIRMED','SELLER_CONFIRMED','NAME_ONLY','NOT_SAME','SELLER_DIFFERENT'))
             add column aggregation_basis_source text   -- 'JUDGEMENT' | 'SELLER'
             🔴 backfill 없음 — 기존 행은 null
쓰기       upsertDomesticProductLink 입력에 칸 하나 추가
           값은 **이미 계산돼 있다** — run-domestic-price-check.ts:2543 이 만든 그 basis
           (:2625 upsert 가 **같은 스코프** 다 ⟹ 새 계산 0 · 새 HTTP 0 · 새 판정 0)
읽기       market-intelligence.ts:381 의 `linkBasisBySourceId` 가
           `l.domesticAggregationBasis ?? resolveDomesticAggregationBasis({matchTruth, verified})`
           ⟹ 🟢 **기존 행은 지금 동작 그대로**(소급 수정 0 · 일괄 재처리 0)
```

| 축 | 평가 |
|---|---|
| 정확성 | 🟢🟢 **D1 네 행 전부** 구분된다(일시 축과 **같은 owner · 같은 값**) |
| 기존 데이터 호환 | 🟢 null → 현행 보수적 경로로 폴백 · 재검색이 한 행씩 자연히 채운다(030 선례 그대로) |
| 조회 비용 | 🟢 **0** — 이미 읽는 행의 칸 하나 |
| migration 위험 | 🟡 `add column` + `check` · **DB 쓰기는 CPO 승인 사항** · `migrations_manual` 은 사람이 적용한다 |
| 소급 복원 | 🔴 과거 행은 복원되지 않는다(위 ⑦ — 재료가 10/12 없다) |

### 안 ② 집계 시점에 기존 저장 칸으로 자격을 재구성한다 (migration 0)

```
market-intelligence 안에서 TEXT_CONFIRMED 행에 한해
  compareModelCode(originCode, link.matchedModelName)  ← 기존 owner · 새 로직 0
    "exact" | "partial" → CODE_CONFIRMED
originCode 는 이미 손에 있다 — market-intelligence.ts:331 의 `product`(backfillCanonicalProduct)
```

| 축 | 평가 |
|---|---|
| 정확성 | 🔴 **부분적** — `TEXT_CONFIRMED` 12건 중 코드 칸 보유 **2건**(≤2 회복) |
| 기존 데이터 호환 | 🟢 읽기만 · 소급 수정 0 |
| 조회 비용 | 🟢 0(추가 질의 없음) · 🟡 집계 루프에 판정 호출이 들어온다 |
| migration 위험 | 🟢 **없다** |
| 소급 복원 | 🟡 2/12 · 🔴 그리고 **이것은 「코드가 일치했다」를 다시 계산하는 것** 이라 ①과 값이 갈릴 수 있다 |
| 🔴 구조 위험 | **집계 계층에 판정 계산이 들어온다** — 표준 §1 의 5계층(Matcher ↔ Price Eligibility) 경계를 흐린다 |

### 안 ③ 기존 판정 결과를 참조하는 별도 provenance 연결 (migration 0~1)

```
candidate_reviews(snapshot_id, candidate_url, human_verdict, match_truth, price_tier)
  ↔ domestic_product_links(snapshot_id, external_url)
🟢 join 키가 **이미 존재한다**(external_url) · 조회 owner 도 있다
   (listSnapshotVerifiedSameKeys · listCeoJudgmentsForReuse — CORE-2AA 가 이미 가격 자격 입력으로 쓴다)
🔴🔴 **그런데 실측 교집합이 0 이다** — V6-Q4 = **0 rows**
   원인은 데이터가 아니라 **생산자 집합** 이다(위 3-A ⑥ · `recordSeenCandidates` 입력에 등록부가 없다)
```

| 축 | 평가 |
|---|---|
| 정확성 | 🔴 **오늘 효과 0** — 조인되는 행이 0건 |
| 기존 데이터 호환 | 🟢 읽기만 |
| 조회 비용 | 🟡 집계 경로에 질의 1회 추가 |
| migration 위험 | 🟢 없다(등록부 후보를 `candidate_reviews` 에 싣기로 하면 **그때** 생산자 변경) |
| 소급 복원 | 🔴 0 |
| 🔴 계약 충돌 | `market-intelligence.ts:565` — 「사람 판정(`candidate_reviews`)은 **여기 들어오지 않는다**」(WU-081/131 · CPO 보류). 🟡 단 **CORE-2AA 는 「가격 자격」 축으로 이미 예외를 열어 뒀다** ⟹ 어느 축인지 CPO 가 가려야 한다 |

### 🔵 권고 — **안 ①** (그리고 ②를 «대신» 쓰지 않는다)

```
① 이 유일하게 D1 네 행을 전부 구분하고, 값을 **새로 만들지 않는다**(일시 축과 같은 owner).
② 는 회복이 ≤2건인데 **집계 계층에 판정 계산을 들인다** ⟹ 비용 대비 구조 손실이 크다.
③ 은 오늘 **효과 0** 이고, 열려면 「등록부 후보를 셀러 검토 표에 올린다」는 **제품 결정** 이 먼저다.
🔴 ①은 migration 을 부르므로 **CPO 승인 전에는 구현하지 않는다.**
🔴 그리고 ①을 넣어도 **과거 행은 복원되지 않는다** — 그 사실을 화면이 「미확정」으로 말해야 한다
   (`PRICE_BAND_UNDETERMINED` 는 이미 있다 · 새 상태 금지).
```

### 안 ① 의 최소 변경 설계 (🔴 승인 전 구현하지 않는다)

```
1. migrations_manual/0NN_domestic_product_links_aggregation_basis.sql
     add column if not exists domestic_aggregation_basis text
       check (… 5값 or null) · add column if not exists aggregation_basis_source text
     comment: 「null = 이 행을 자격 해석기로 본 적이 없다. backfill 없음.」
2. domestic-product-link.ts  UpsertDomesticProductLinkInput 에 optional 칸 둘 추가
     🔴 `undefined` 면 칸을 **넣지 않는다**(055/056 선례 — 「안 돌렸으면 덮지 않는다」)
     DomesticProductLink 매핑에 두 칸 추가
3. run-domestic-price-check.ts:2625  이미 만든 basis 를 그대로 넘긴다(계산 0)
4. market-intelligence.ts:381  저장분 우선 · 없으면 현행 폴백
```

### 테스트 계획 (안 ① 승인 시)

```
A 저장    upsert 입력에 basis 가 있으면 칸이 쓰이고, undefined 면 **칸 자체가 빠진다**(2건)
B 폴백    저장 칸 null 인 기존 행은 **현행 결과와 바이트 동일**(회귀 0)
C 구분    TEXT_CONFIRMED + 저장 basis `CODE_CONFIRMED` → 🟢 포함 /
          TEXT_CONFIRMED + 저장 basis `NAME_ONLY` → 🔴 제외  ← D1 3행이 처음 갈린다
D 비복원  🔴 **backfill 을 하지 않는다** — migration 에 UPDATE 가 없음을 소스로 단언
E 경계    저장 칸이 판정(`match_truth`·`verified`)을 **덮지 않는다**(tier 불변)
F 변이    ⒜ 폴백 제거 ⒝ 저장 칸 무시 ⒞ backfill 추가 — 각각 FAIL 해야 한다
```

---

## 🔴 측정 한계 (0 으로 적지 않는다)

```
⒜ 전수 90 링크는 **운영 현재 상태** 다 — 기간·상품 분포를 따로 재지 않았다
⒝ `TEXT_CONFIRMED` 12건의 **실제 D1 귀속**(품번 근거 보유 여부)은 **측정불가** 다 —
   그것을 아는 칸이 없다. 🔴 「10/12 가 상품명만 일치」로 적지 않는다
⒞ V6-Q3 의 KRW 관측 수는 `price_observations.source='DOMESTIC_SHOP' + price_krw not null`
   조인 기준이다 — 다른 분모(화면 노출 · 시장 분류)와 섞지 않는다
⒟ 사람 확인 표식(`HUMAN_CONFIRMATION_PREFIX`)의 보유 행 수는 **재지 않았다**(문자열 축이고
   CPO 가 문자열 재해석을 금지했다)
```
