# CORE SPRINT 3 — Evidence-based Product Extraction · STEP 1~3 결과 + STEP 4 착수 문서

작성 2026-12-15 · 브랜치 `claude/tender-goodall-fe18pb`(기준 `origin/main` `db00dee4`)
🔴 **운영 코드 변경 0** · DB 0 · 외부 호출 0 · PR #25(`trust-01e-price-axes`) 변경 0.
🔴 이 세션은 **운영 DB · 쇼핑몰 사이트 접속이 막혀 있다** — 수치는 전부 저장소 fixture 이고 출처·날짜를 붙였다.
🟢 다음 세션은 이 문서 §6 부터 **바로 구현** 한다(§1~§5 재조사 금지).

---

## 1. STEP 1 — 현재 추출 경로 (코드 추적)

| | 원상품 | 후보 |
|---|---|---|
| 진입 | `universalExtract`(`packages/crawler/src/universal-extractor.ts`) | `factsFromProductUrl`(`packages/crawler/src/comparison-search/product-url-facts.ts:332`) |
| 수집 방식 | Shopify/PrestaShop 빠른 경로, 그 외 **Playwright** `extractProductData` | Shopify JSON 또는 **plain HTML 1회**(Playwright 0) |
| 통합 | `canonicalProduct` → `buildProductIdentityDna` → `productFactsFromIdentityDna` | `productFactsFromListing`(`seller-facts.ts:371`) |
| Identity 입력 | `ProductFacts` | `ProductFacts` (🟢 **같은 타입**) |

🔴🔴 **차이 ① — 원상품과 후보가 «다른 추출 엔진» 을 쓴다.** 최종 타입(`ProductFacts`)만 같다.
지시서 §3(「동일한 Extraction Engine」)과 다르다.

### 영역별 수집 여부 (후보 경로 기준 · 원상품은 Playwright 가 DOM 까지 본다)

| 영역 | 후보 경로 | 근거 |
|---|---|---|
| 상품명 | `og:title` → 없으면 `<title>` | `titleFromHtml` |
| 브랜드 | `og:brand` · `product:brand` · JSON-LD `brand.name` · **`og:title` 별칭** · microdata · site name(제한) | `brandFromHtml` · `:542` |
| 🔴 브랜드 — `<title>` 별칭 | **읽지 않는다**(별칭 조회가 `og:title` 만 본다) | `brandFromHtml` 마지막 분기 |
| 품번 | 라벨 붙은 상세설명 · URL slug · 상세 회수(`recoverModelCodeFromDetail`) | `seller-facts.ts:208` |
| 🔴 품번 — 제목 안 `#226AC009` | **인식 안 됨**(아래 §2 실측) | |
| 상세설명 | JSON-LD Product `description` **만**(meta/본문 0) | `jsonLdProductDescription` |
| JSON-LD | 가격·카테고리·설명·이미지 · `mpn/sku/gtin` 은 **증거 보존만** | `candidate-identifier-evidence.ts`(판정 입력 아님) |
| 메타 | `og:title`·`og:brand` 만 | |
| 옵션/Variant | Shopify JSON 경로만 | |
| breadcrumb · 이미지 alt · embedded JSON | **0** | |

🟢 **이미 있는 Evidence 선례** — `CandidateIdentifierEvidence`(kind · value · raw · sourceUrl · method · observedAt).
🔴 단 ⒜ 식별자만 ⒝ 후보만 ⒞ **판정에 들어가지 않는다**. 이것을 §6 의 공통 Evidence 구조로 확장한다.

🔴 상태값 `PRESENT_AND_CAPTURED` · `SOURCE_PRESENT_COLLECTOR_MISSING` 등은 **코드에 없다**(grep 0).

## 2. STEP 2 — 추출 실패 유형 (fixture 실측)

### 2-1. 🔴🔴 donokids 34건 — 메커니즘을 운영 함수로 재현했다

`mmse01-baseline.json`(candidate_reviews 덤프 · 2026-12-07): KR 41건 중 `BRAND_UNCONFIRMED` **34건 전부 donokids.com**
(`DOMESTIC_LISTING` → `collectUrlCandidatePool` → `factsFromProductUrl` 공통 후보 경로).
제목 예: `[보보쇼즈] Hug Hairy Monster T-shirt #226AC009` — **브랜드와 품번이 상품명 한 줄에 있다.**

| 재현(운영 함수 직접 호출 · 네트워크 0) | 결과 |
|---|---|
| `lookupBrandByAliasInTitle(제목)` | **Bobo Choses** (별칭 「보보쇼즈」 등록돼 있음) |
| `brandFromHtml(<meta og:title=제목>)` | **Bobo Choses** |
| `brandFromHtml(<title>제목</title>)` 만 | 🔴 **null** |
| `productFactsFromListing({제목,url,brand:null})` vs 원상품 B226AC009 | PRESUMED_SAME · `BRAND_UNCONFIRMED` · 후보 품번 **null** |
| 같은 입력 · `brand:"Bobo Choses"` | PRESUMED_SAME · blocker **0** · 후보 품번 **null** |

⟹ 사슬 셋: ① 페이지에 `og:title` 이 없으면 브랜드가 `SOURCE_PRESENT_COLLECTOR_MISSING`(🔴 **실제 페이지 미확인** — 네트워크 차단)
② 제목의 `#226AC009` 가 후보 품번이 되지 않는다(`#` 접두 + B 누락 — MI-STOCK-CODE-01 정규화는 «후보 페이지 브랜드 칸» 확인 시에만)
③ 브랜드+상품명 = SAME 규칙이 엔진에 없다(축 점수제 `SAME_MIN_AXES=5`).

### 2-2. 웹 검색 → 후보 손실 (`query-adopt-01-production.json` · 운영 실행 · 10상품)

원시 67 → 입력 통과 31(`NOT_PRODUCT_PAGE` 32 · 약관 4) → 조회 38회 → 사실 확보 18(`UNREACHABLE` 6 · `NO_FACTS` 7) → 최종 후보 4.
`NO_FACTS` 7 중 **상품 상세 URL 3**(Cafe24 `detail.html?product_no` ×2 · Makeshop `branduid` ×1) ⟹ 수집기 누락 의심(🔴 실페이지 미확인).
`NOT_PRODUCT_PAGE` 재검(다른 회차 85건): 약 38 정상 차단 · 약 6 상품 URL 오차단 의심(공유 래퍼 4 · `/prod/` 1 · 플리마켓 1).

### 2-3. 측정 불가 (0 이 아니다)
- 「상세설명에만 품번」「JSON-LD↔화면 충돌」「Variant SKU 혼동」의 **빈도** — 실페이지 HTML 이 저장소에 없다.
- WU-071 오판 12건 재현 — 입력이 사용자 PC `$TEMP/mi-p0-02`(`wu-032-cache`, `wu-036-3way.json`)에만 있다.

## 3. STEP 3 — 설계

### 3-1. 공통 Evidence 구조 (`packages/crawler/src/comparison-search/page-evidence.ts` 신규 · 순수)
```ts
type EvidenceAttribute = "BRAND" | "PRODUCT_CODE" | "PRODUCT_NAME" | "VARIANT_SKU" | "BARCODE" | "AUDIENCE" | "PACK" | "COLOR" | "SIZE" | "MATERIAL";
type EvidenceLocation  = "JSON_LD" | "META" | "PRODUCT_TITLE" | "HTML_TITLE" | "H1" | "BRAND_FIELD" | "DESCRIPTION" | "VARIANT" | "BREADCRUMB" | "IMAGE_ALT" | "URL" | "OTHER";
interface PageEvidence { attribute; extractedValue; normalizedValue; location; sourceText; method; }
type AttributeStatus = "PRESENT_AND_CAPTURED" | "SOURCE_ABSENT" | "NOT_FETCHED" | "EXTRACTION_FAILED" | "AMBIGUOUS" | "AI_ESTIMATED";
interface ResolvedAttribute { attribute; value: string | null; status: AttributeStatus; evidence: PageEvidence[]; conflicts: PageEvidence[]; }
```
- `extractPageEvidence(html, url): PageEvidence[]` — **기존 함수만 조합**(`extractFromJsonLd` · `extractMicrodataFromHtml` · `brandFromHtml` 의 패턴 · `lookupBrandByAliasInTitle` · `extractLabeledProductCode` · `extractCodeLikeSlugSegment` · `candidate-identifier-evidence`). 새 휴리스틱은 §3-3 두 개뿐.
- `resolveAttributes(evidence): ResolvedAttribute[]` — 같은 정규값이면 합치고, 다르면 **AMBIGUOUS + 출처별 보존**(임의 선택 0). 우선순위는 기존 코드가 이미 쓰는 순서를 그대로 옮긴다(구조화 > 메타 > 제목).
- 🔴 `SOURCE_PRESENT_COLLECTOR_MISSING` 은 **런타임에서 판정 불가**(모르는 것을 놓쳤다고 알 수 없다) ⟹ **측정/테스트 전용 라벨** 로만 쓴다(fixture 에 정답을 두고 비교).
- `VARIANT_SKU` · `BARCODE` 는 `PRODUCT_CODE` 로 **승격하지 않는다**.

### 3-2. 공통 엔진 적용 (원상품·후보)
- 후보: `factsFromProductUrl` 의 HTML 경로가 `extractPageEvidence(html)` → `resolveAttributes` → `productFactsFromListing` 입력.
- 원상품: `universalExtract` 결과 HTML(Playwright `page.content()` / 빠른 경로 HTML)에 **같은 `extractPageEvidence`** 를 돌려 `canonicalProduct` 공백 칸만 보강(덮어쓰기 0 · 기존 골든 보호).
- `ProductFacts` 에 `evidence?: ResolvedAttribute[]` **선택 칸** 추가 — 기존 소비자 무변경.

### 3-3. 최소 새 규칙 둘 (donokids 사슬)
1. 브랜드 별칭 조회를 `<title>`/H1 에도 적용(**등록 별칭만** · 경계 조건 동일) — `HTML_TITLE` 출처로 기록.
2. 제목의 `#코드` 토큰을 `PRODUCT_CODE` **증거** 로(브랜드가 같은 페이지에서 확인될 때만 B-접두 정규화 · 기존 MI-STOCK-CODE-01 규칙 재사용).

### 3-4. Identity 연동 (CPO 확정 정책)
- 브랜드+상품명 SAME: `cross-seller.ts` 의 SAME 조건에 「브랜드 확인(blocker 0) **그리고** 핵심 상품명 축 **그리고** 하드 제외 0」 분기 추가 → `match-truth.ts` 에서 `TEXT_CONFIRMED` 등급 그대로(= D1 `NAME_ONLY` · 집계 제외 **자동 유지**).
  - 🔴 영향(mmse01 반사실 · 문자열 근사): PRESUMED 275 → SAME 승격 **17**(전부 해외) · 사람 DIFFERENT 13건 중 승격 **0** · 사람 SAME 회복 **1**.
  - 🔴 결정 대기 둘: `MATERIAL` 보류(승격 17 중 12)와 품번 불일치를 하드 제외로 볼지.
- 컬러: **WU-071 12건 재검증 전 변경 0.**
- HOLD 링크 차단: `run-domestic-price-check.ts:2655` 앞에서 SAME 이 아니면 upsert 하지 않음(기존 행 보존). 🔴 국내 가격대가 1건으로 줄어드는 영향(S1) — 착수 전 CPO 확인.

## 4. 수정 파일 (예정)
`page-evidence.ts`(신규) · `product-url-facts.ts`(HTML 경로 배선) · `seller-facts.ts`(evidence 전달) · `brand-alias.ts`(조회 함수 재사용만) · `packages/shared` `ProductFacts`(선택 칸) · `universal-extractor.ts` 또는 `canonical-product.ts`(원상품 보강) · `cross-seller.ts`(브랜드+상품명) · `run-domestic-price-check.ts`(HOLD 링크).

## 5. 테스트 계획
지시서 §10 STEP 5 A~E 를 `packages/crawler/src/comparison-search/__tests__/core-sprint3-*.test.ts` 로. HTML fixture 는 합성(위치 다양성 8종) + 기존 저장 fixture. 변이: 출처 우선순위 뒤집기 · AMBIGUOUS 제거 · Variant 승격 · `<title>` 별칭 경계 제거 · 브랜드+상품명 분기의 하드 제외 생략 · HOLD upsert 허용.

## 6. 다음 세션 착수 순서 (조사 없이)
1. `page-evidence.ts` + 위치 다양성 테스트 8종(순수 · 네트워크 0)
2. 후보 HTML 경로 배선 → 기존 `product-url-facts` 계약 전부 통과 확인
3. §3-3 두 규칙 → donokids 제목으로 `brand=Bobo Choses` · `code=B226AC009` 재현
4. 원상품 보강 배선(공백 칸만)
5. 브랜드+상품명 SAME(CPO 답 받은 범위) · HOLD 링크 차단(CPO 확인 후)
6. 회귀(`node scripts/regression-safe.mjs`) · typecheck · build · push

🔴 실페이지 검증(donokids `og:title` 유무 · NO_FACTS 3건)은 **쇼핑몰 접속 가능한 환경** 에서만 닫힌다.

---

## 7. STEP 4 실행 기록 (2026-12-16 · 세션 1)

### 7-1. 🔴 위 §3-1 정정 — Evidence 층은 «이미 있다» · 신규 파일을 만들지 않는다
§1·§3-1 에서 「증거 구조는 `CandidateIdentifierEvidence` 뿐」이라 적었다. **틀렸다.**
`@commerce/shared` 의 `ProductFacts.evidence`(`EvidenceItem` · 축 BRAND/MODEL_CODE/PRODUCT_NAME/
FORM/COLOR/MATERIAL)가 이미 있고, `product-evidence.ts`(`attachProductEvidence`)가 **원상품
(`origin-facts.ts:44`)과 후보(`product-url-facts.ts` 두 출구)에 «같은 함수로»** 붙는다.
⟹ `page-evidence.ts` 신설안은 **폐기**. 영역 확장은 그 층에 **선택 칸만 추가** 한다.
🔴 그 층은 계약상 matcher 가 읽지 않는다(P2) — 판정 입력은 여전히 `facts.brand` 등이다.

### 7-2. 🟢 구현 완료 — 후보 브랜드: 상품명 세 자리(og:title → `<title>` → 첫 `<h1>`)
- `product-url-facts.ts` `brandFromHtml` 끝의 별칭 조회가 og:title **하나** 만 봤다 →
  세 자리를 순서대로 본다. 🔴 **등록 별칭만** · 구조화 자리(JSON-LD/og:brand)가 먼저 ·
  🔴 본문은 여전히 읽지 않는다(wu-151 B-4 유지).
- 🟢 사슬 증명(오프라인 · 운영 `withConfidence`): `<title>[보보쇼즈] Hug Hairy Monster T-shirt #226AC009`
  → brand `Bobo Choses` → 기존 MI-STOCK-CODE-01 정규화가 `#226AC009` 를 **B226AC009** 로 확인 ·
  `BRAND_UNCONFIRMED` 소거. 브랜드 없으면 그대로 보류(대조).
- 🔴 실제 donokids 페이지에 og:title 이 «없는지» 는 **미확인**(네트워크 차단) — 「34건이 풀린다」로 적지 않는다.
- 테스트 `core-sprint3-title-brand.test.ts`(11) · 기존 `wu-080-brand-producer` 두 건은 fixture 제목에
  「보보쇼즈」가 있어 «도메인만/본문만» 성질을 격리하지 못하게 돼 **별칭 없는 제목**(`neutralPage`)으로
  대상만 격리했다(단언 완화 0).

### 7-3. 🔴 구현하지 않음 — 4-E 브랜드+상품명 SAME (계약 충돌 · CPO 보고)
- 막는 것은 **계약** 이다(코드 위치):
  `match-truth.ts:284` crossSeller `SAME` → **`STRONG_IDENTIFIER`** →
  `domestic-price-aggregation-basis.ts:190` → **`CODE_CONFIRMED`(집계 포함)**.
  ⟹ 판정기만 SAME 으로 바꾸면 **D1 「브랜드+상품명은 셀러 확인 전 집계 제외」를 위반** 한다.
- 새 MatchTruth 값은 `domestic_product_links.match_truth` CHECK(migration 030) 때문에 **migration 필요 = 금지**.
- 🟡 최소 변경안(migration 0): 교차판정 결과에 근거 표지(`basis: "BRAND_NAME"`)를 두고
  `deriveMatchTruth` 가 그 경우만 **`TEXT_CONFIRMED`** 로 매핑 → D1 이 **`NAME_ONLY`(저장·비집계)**.
  🔴 부작용: 화면 tier 가 matchTruth 우선(`transientDisplayTier`)이라 «SAME» 이 아니라 보류처럼 보인다 →
  표시 owner 도 같이 바뀌어야 한다. 🔴 **기존 공백** — 품번 없는 축 SAME 이 이미 STRONG_IDENTIFIER 로
  집계되고 있다(같은 수정으로 닫을지 CPO 판정).
- 🔴 재측정 필요 — WU-071 12건(사용자 PC) · human 라벨 39건 반사실. 측정 전 구현하지 않는다.

### 7-4. 🔴 구현하지 않음 — 4-G HOLD 링크 저장 차단 (기존 계약 충돌 · CPO 보고)
- 셀러 「동일상품 확인」은 **이미 저장된 링크 행** 을 `PATCH /api/domestic-price-sources/links/[id]`
  (`verified`)로 승격한다. HOLD 를 저장하지 않으면 **확정할 대상 행이 사라진다**
  (D1 `SELLER_CONFIRMED` 경로 · NAME_ONLY 의 「셀러 확인 후 집계」가 같이 죽는다).
- 🟡 대안: 저장은 유지하고 상태로 가른다(이미 D1 이 비집계) — 또는 HOLD 를 일시 후보로 돌리고 확인 시
  그때 링크 생성(새 API = 범위 확장). 🔴 CPO 판정.

### 7-5. 남은 것 (다음 세션 · 조사 없이)
① 4-A 영역 확장(`#품번` 제목 토큰 · breadcrumb · img alt · 상태값)을 **기존 Evidence 층의 선택 칸** 으로
② 7-3·7-4 CPO 판정 뒤 구현 ③ 상세설명 별칭 인식(본문 아님 — 상세설명 영역 특정이 선행)

### 7-6. 검증 (세션 1)
- 대상 3파일 38 passed · 변이 M1(`<title>` 제거) 3F · M2(h1 제거) 2F · M3(본문 읽기) 4F · M4(순서 뒤집기) 1F → 복원 확인.
- 전수 회귀(`regression-safe`) 57 failed / 11,897 passed · 실패 20파일은 전부 네트워크·외부 fixture 의존.
  🟢 `product-url-facts` 를 HEAD 로 되돌려도 p54b·p52·p53·mi-origin-verify-locale 19건이 **같이 실패** (원래 있던 실패 · 이번 변경과 무관).
- typecheck admin 0(빌드 뒤 `.next` 재생성 기준) · build exit 0.

---

## 8. STEP 4 세션 2 — CPO 결정 A·B·C 이후 (2026-12-16)

### 8-1. 🟢 구현 — 4-E 핵심 식별 조합 SAME (`cross-seller.ts`)
- 판정 순서: 대상(키즈↔성인)·성별·상품군·색상·구성(세트/N팩) 충돌 → **그대로 CONFLICT** →
  브랜드+품번(`identifierConfirmed`) 또는 브랜드+상품명(`sameProductNameForIdentity`) → SAME.
- 상품명 비교 = 기존 `sameDesignIgnoringAgeWords`(집합 동일 · 연령 어휘 제외) **그대로** + 앞에서 브랜드명·
  등록 별칭·품번 모양 토큰만 걷어낸다. 상품군 낱말만 남으면 상품명 확인이 아니다.
- 조합 SAME 에서 **보류가 아니라 관측** 으로 내리는 것: MATERIAL · AUDIENCE_LINE · MODEL_CODE_AGE_LINE ·
  NO_TITLE_OVERLAP(`observedDifferences` 에 보존 · reasons 「관측:」). 조합이 SAME 을 못 세우면 **원복**.
- 🔴 유지(컬러 일괄 해제 금지 · WU-071 재검증 전): COLOR conflict · COLOR_VARIANT · **색상 한쪽 미확인이면 조합
  미발화**(기존 `isColorUnverified` 보호를 우회하지 않게) · SAME_SELLER_DISTINCT_LISTING · GARMENT_FORM.
- 🔴 FIT 은 **유지**(비차단으로 했다가 되돌렸다) — 핏에는 CPO 가 따로 승인한 R1 정책(loose↔relaxed 만 접는다)이 있고
  계약 14건(fit-normalization · stage7-6)이 FAIL 했다. 사람 SAME 2건(S1-4·S2-3)이 FIT 보류로 막혀 있다 ⟹ **CPO 판정 사안**.
- `CrossSellerMatch.identityBasis`(BRAND_CODE/BRAND_NAME/BRAND_CODE_NAME) · 후보 `crossSellerIdentityBasis` 로 운반.
- `match-truth.ts`: 판정기가 품번 충돌을 **스스로 보고** 브랜드+상품명 SAME 을 낸 경우만 CONFLICT 를 건너뛴다.

### 8-2. 🟢 구현 — 4-F Identity ↔ 근거 ↔ 집계 자격 분리 (migration **0**)
| 개념 | 기존 칸(스키마) | 값 |
|---|---|---|
| Identity verdict | `domestic_product_links.cross_seller_verdict`(055 · CHECK 에 SAME 있음) | SAME / PRESUMED_SAME / … |
| Match basis | `aggregation_basis`(084) | CODE_CONFIRMED / NAME_ONLY / SELLER_CONFIRMED … |
| Aggregation eligibility | 저장 안 함 · `domesticAggregationEligibility(basis)` 파생 | INCLUDED / EXCLUDED / SELLER_CONFIRMATION_REQUIRED |
- 브랜드+상품명 SAME: matchTruth **STRONG_IDENTIFIER**(화면 SAME · HOLD 처럼 표현하지 않음) · `decision.ts` 자동확정 안 함
  (verified=false) · D1 해석기 `identityBasis === "BRAND_NAME"` ⟹ **NAME_ONLY**(셀러 확인 시 SELLER_CONFIRMED).
- 화면 가격 선별기(`selectMiSameCandidates`) — 국내 NAME_ONLY SAME 은 `SELLER_CONFIRMATION_REQUIRED` 로 빠진다(행은 SAME 유지).
- 🔴 084 migration 의 운영 적용 여부는 **이 세션에서 확인 불가**(DB 접근 없음).
- 🔴 잔여: 품번·정확한 상품명 없이 «축 합계» 로 선 기존 SAME 은 여전히 STRONG_IDENTIFIER→CODE_CONFIRMED 다(이번에 안 건드림 · CPO 판정).

### 8-3. GT 전후 (사람 라벨 33쌍 · wu-059 14 + wu-068 19 · 운영 함수 직접)
- 판정 변화 **0건**(SAME 7 → 7 · 사람 DIFFERENT→SAME 증가 **0**). C06(기존 오판)이 근거 `BRAND_CODE` 를 달게 된 것뿐이다.
- 🔴 FIT 을 비차단으로 했을 때는 S2-3(사람 SAME · AB040↔AC009)이 회수됐다(TP 6→7 · FP 불변) — FIT 원복으로 그 회수도 없다.
- 🔴 그래서 이 GT 에서 브랜드+상품명 조합의 효과는 **측정되지 않는다**(색상 한쪽 미확인·FIT 보류가 먼저 막는다).
- 🔴 donokids 34 — 오프라인 사슬: `<title>` 브랜드 → B-prefix 품번 확인까지 된다. **그러나 운영 원상품(B226AC009)은 색상
  「Light Blue」가 있고 donokids 제목에는 색상이 없어** 조합이 발화하지 않는다(색상 보호 유지) ⟹ 오프라인 기준 SAME 승격 **0**,
  국내 집계 포함 **0**(PRESUMED→TEXT_CONFIRMED→NAME_ONLY). 실페이지 **미검증**.

### 8-4. 계약 갱신(정책 변경으로 뒤집힌 것 · 단언 완화 0 · 음성 계약 추가)
age-line-01 M1-a·M3·M3-e · wu-143 A-1·A-2(+A-2b 다른 그래픽은 여전히 SAME 아님) · core-2an AN-1·AN-0 · stage4g C-3 ·
wu-045(+핵심 조합 아니면 MATERIAL 보류 유지). 기준선 숫자 계약(SAME05 6/18)은 **변하지 않아 손대지 않았다**.

### 8-5. 🔴 4-G HOLD 정식 링크 차단 — **미구현** · 조사 결과(다음 세션은 조사 없이 구현)
- 셀러 확인 경로는 **둘** 이다: ⒜ `PATCH /api/domestic-price-sources/links/[id]`(verified · 저장 행 필요 · Panel `confirmSameProduct`)
  ⒝ **`candidate_reviews` human_verdict(URL 키)** → 다음 `/check` 에서 `verifiedSameUrlKeys`/`ceoSameUrlKeys` →
  `ceoConfirmedSameForShop` → D1 SELLER_CONFIRMED. 🟢 ⒝ 는 **저장 링크 없이** 동작하고 `/check` 가 후보를 **재수집·재판정** 한다
  ⟹ CPO 7-2 의 「서버 재검증」을 **신규 API 없이** 충족할 수 있다.
- 구현안: `run-domestic-price-check.ts` upsert(약 :2660) 앞 — 비transient 등록부 후보가 `truth ∉ {EXACT,STRONG}` 이고 셀러 SAME 이
  아니면 **upsert 하지 않고** `weakCandidateEvidence` 로(dropGate `HOLD_NOT_LINKED`); 셀러 SAME 이어도 재판정이 CONFLICT 또는
  브랜드 미확인이면 저장 안 함 + 사유. 🔴 출처 배지: transient union 에 `DOMESTIC_REGISTRY` 추가 필요(079 CHECK 는 이미 허용) +
  `SOURCE_LABEL`. 🔴 `weak` 구역은 `diagnostic` 접힘 안이다 — 셀러 노출 위치는 CPO 판정.
- 기존 HOLD 행·PATCH 경로는 **건드리지 않는다**(보존).

### 8-6. 🔴 4-D Evidence 영역 확장 — 세션 1 의 `<title>`/H1 브랜드 외 **미구현**
`#품번` 제목 토큰은 판정 단계 정규화(`confirmBrandCodeInEvidenceNormalized`)가 이미 처리 → 중복 구현하지 않았다.
남은 것: 상세설명 본문·breadcrumb·img alt·embedded JSON·variant 를 `product-evidence.ts`(ProductFacts.evidence)의 **선택 칸** 으로.

### 8-7. 검증 (세션 2)
- 신규 `core-sprint3-identity-same.test.ts` 22건 통과 · 변이 7종(M1 색상 한쪽 가드 · M2 제외 우선 · M3 D1 분리 · M4 자동확정 ·
  M5 품번 충돌 예외 확대 · M6 화면 선별기 · M7 소재 관측) **전부 FAIL → 원복 확인**.
- 전수 회귀(`regression-safe`) 58 failed / 11,920 passed — 세션 1 기준(57) 대비 **+1 = `mdcp-01` A-2**(위 8-4 · 완화하지 않음).
  나머지 실패 파일 목록은 세션 1 과 **동일**.
- typecheck admin 0 · listing 5 / category 3 / pricing 4(기존 그대로) · build exit 0.

---

## 9. STEP 4 세션 3 — CPO 판정(FIT · MDCP · 4-G 위치) 반영 (2026-12-16)

### 9-1. 🟢 정책 반영(`cross-seller.ts`)
- **FIT** — 핵심 조합이면 SAME 을 막지 않는다 · 관측(`observedDifferences`)으로 보존. 핏 «비교» 는 불변
  (R1 loose↔relaxed 동등성 · 다른 핏은 다른 핏으로 기록 — fit-normalization/stage7-6 헬퍼가 보류·관측을 함께 본다).
- **하드 제외 = D2 둘만** — 핵심 조합(브랜드+품번 / 브랜드+상품명)이면 성별·상품군·품번 충돌은 CONFLICT 로
  끝내지 않고 `conflicts` 에 근거로 남긴다(reasons 「관측: … 하드 제외 아님」). `COMBO_HARD_CONFLICTS` =
  AUDIENCE(키즈↔성인) · COMPOSITION(단품↔세트/N팩) · **COLOR**.
- 🔴 **색상 충돌은 하드로 유지** — WU-071 원본 미확보 · 사람 DIFFERENT 실측 luxboy(C08: 품번 같음 · 색상 다름)를 막는 축.
  CPO 정책 「색상 차이만으로 막지 않는다」와 **충돌** ⟹ 결정 요청(§9-6). COLOR_VARIANT 보류 · 색상 한쪽 미확인 시
  조합 미발화도 그대로.
- 조합 후보였는데 SAME 을 못 세우면 건너뛴 충돌을 **원래대로 CONFLICT** 로 돌려준다(기존 경로 불변).

### 9-2. 🟢 Identity·근거·집계 의미 정합(matchTruth 위장 제거)
- 세션 2 의 「NAME_ONLY 를 STRONG_IDENTIFIER 로」를 **되돌렸다** — `deriveMatchTruth` 가 `crossSeller SAME && identityBasis
  BRAND_NAME` ⟹ **TEXT_CONFIRMED**. matchTruth 는 «근거» 의미 그대로(EXACT/STRONG = 식별자).
- 화면 등급은 Identity 먼저 — `identityMatchDisplay(matchTruth, crossSellerVerdict)`(match-display.ts):
  CONFLICT 근거가 아니고 crossSeller SAME 이면 🟢 동일상품. 적용: `transientDisplayTier` · `DomesticShopSearch`
  (그룹·배지) · `DomesticPriceIntelligencePanel.candidateLabel`(저장 칸 `cross_seller_verdict`).
  🟢 과거 행: crossSeller SAME 은 언제나 식별자 등급이었으므로 표시 불변.
- 집계: TEXT_CONFIRMED ⟹ D1 NAME_ONLY · priceTier COMPARISON · 자동확정 안 함 · 셀러 확인 시 SELLER_CONFIRMED.
  화면 선별기도 NAME_ONLY 를 「판매자 확인 필요」로 뺀다(서버와 같은 칸).
- STRONG_IDENTIFIER 소비처 전수(운영 17파일) — 브랜드+상품명은 이제 그 값을 받지 않는다. 🔴 잔여: 품번·정확 상품명 없이
  «축 합계» 로 선 기존 SAME 은 여전히 STRONG → CODE_CONFIRMED(이번에 안 건드림 · 결정 요청 §9-6).

### 9-3. GT(33쌍 · 운영 함수 직접)
| | SAME | 사람 SAME 회수 | 사람 DIFFERENT→SAME | PRESUMED | CONFLICT |
|---|---|---|---|---|---|
| 정책 전 | 7 | 5 | 2(C06·S1-6 기존) | 13 | 2 |
| 세션 3 | **8** | **6** | **2(증가 0)** | 12 | 2 |
- 회수 1건 = **S2-3** bobochoses.com(AB040↔AC009 · FIT 보류였음) · 근거 BRAND_NAME ⟹ **셀러 확인 전 국내 집계 제외**.
- S1-4(kolkid · FIT)는 회수 안 됨 — 상품명 토큰이 다르다(「long sleeve」 유무 · 사람 DIFFERENT S1-6 과 같은 토큰).
- donokids 34 — 오프라인: 운영 원상품 색상 「Light Blue」 ↔ donokids 제목 색상 없음 ⟹ **색상 한쪽 미확인 보호로 조합 미발화** ·
  SAME 0 · 집계 0. 실페이지 **미검증**(네트워크 차단). WU-071 원본 **미확보**(사용자 PC).

### 9-4. MDCP-01 / 과거 기준선 — Historical CONTROL 유지 · 신규 평가 분리
- 과거 기준선을 재현하는 계약은 **기대값을 바꾸지 않았다**(세션 2 의 기준선 숫자 수정도 하지 않음).
- 신규 `core-sprint3-policy-delta.test.ts` = Current Policy Evaluation(TP 7 · FP 1 · FN 11) + Delta Report
  (새 SAME = S2-3 · BRAND_NAME 이 DIFFERENT 를 SAME 으로 만든 사례 0 · 새 SAME 은 SELLER_CONFIRMATION_REQUIRED).
- A-2 진단: 단독 실행 **FAIL**(1 > 2 불성립) · 전수 실행 **FAIL**(같은 assertion) · 보호 산출물 hash 실행 전후 동일
  (`regression-safe` 복원) ⟹ 분류 **「역사적 CONTROL 의 정책 차이」**(산출물 오염·코드 회귀 아님).
- 같은 분류의 과거 기준선 계약 FAIL: core-desc-evidence-01 · core-desc-review-gt · core-final-visual-01 · core-image-evidence-01/02 ·
  core-same05-gt-baseline(2) · core-same07 · core-sprint02/07/08 · mi-reeval-04/05 — **전부 TP 6→7 / FN 12→11(S2-3)**, FP 단언은 통과.
  `sprint3-gate` B-1 은 전수 실행 순서 의존(단독 3건 FAIL = 변경 전과 동일).

### 9-5. 🔴 미완료 — 4-G · 4-D
- 4-G 는 이번 세션에서도 **구현하지 않았다**(용량). 조사·구현안은 §8-5 그대로이고, 위치는 CPO 판정대로
  **일반 검토 화면의 「판매자 확인 필요」 구역**(진단 접힘 아님). 다음 세션 첫 작업.
- 4-D 영역 확장 미완료(§8-6).

### 9-6. 결정 요청(새로 생긴 것만)
1. **색상 충돌**: 정책 「색상 차이만으로 SAME 을 막지 않는다」 ↔ WU-071 보호(luxboy C08 사람 DIFFERENT). 원본 확보 전까지 하드 유지가 맞는가.
2. **축 합계 SAME**(품번·정확 상품명 없이 5축)이 STRONG_IDENTIFIER→CODE_CONFIRMED 로 집계되는 기존 경로를 NAME_ONLY 로 낮출지.
3. 과거 기준선 계약 14건(TP 6→7)을 Historical CONTROL 로 남긴 채 FAIL 로 둘지, 과거 정책 판정기를 별도 보존해 CONTROL 을 계속 통과시킬지.

---

## 10. 세션 4 — CPO 최종 정책 판정 반영(2026-12-16)

### 10-1. 반영한 것
| 결정 | 구현 | 코드 자리 |
|---|---|---|
| ① 색상 하드 제외 해제 | `COMBO_HARD_CONFLICTS` = AUDIENCE · COMPOSITION(**D2 둘뿐**) · `COLOR_VARIANT` 를 조합 비차단으로 · 「색상 한쪽만 확인」 조합 차단 제거 | `cross-seller.ts` |
| ① 보호(다른 디자인·상품 차이) | 품번이 확인되지 않은 조합(브랜드+상품명)에서 **품번이 서로 다르다고 확인되고 색상까지 다르면** 막는다(두 독립 차이 · `colorWithOtherModel`) | `cross-seller.ts` |
| ② 축 합계 SAME ≠ 품번 근거 | 판정은 SAME 유지 · `axisSumOnly` 표지 · `deriveMatchTruth` 가 `identityBasis === null` SAME 을 `TEXT_CONFIRMED` 로(CODE_CONFIRMED·자동확정·EXACT 티어 금지) | `cross-seller.ts` · `match-truth.ts` |
| ② NAME_ONLY 정합 | 판정이 돌았으면(`crossSellerVerdict` 있음) NAME_ONLY 는 **브랜드+상품명 조합일 때만** · 그 외 TEXT_CONFIRMED 는 NOT_SAME(EXCLUDED) | `domestic-price-aggregation-basis.ts` · 런너 배선 1줄 |
| ③ Historical CONTROL | 과거 판정기 **테스트 전용 고정 사본** `__tests__/historical/cross-seller-db00dee4.ts`(바이트 그대로 · import 경로 3줄만) · `same05JudgeHistorical` · 과거 기준선 13파일은 **import 한 줄만** 교체(기대값 불변) · 운영 import 금지 가드(HC-2) | `__tests__/` |

### 10-2. 🔴 CPO 지시와 다르게 한 것 하나 — Identity HOLD 는 «보류»
- 지시: 「축 점수만으로 SAME → Identity HOLD 재평가」. 🔴 **판정(verdict)을 HOLD 로 내리지 않았다.**
- 근거(실측): ⒜ 헌장 §12 금지 「SAME 문턱에 식별 증거 요구」를 정면으로 위반 — `mi-p0-11` 계약(「CEO 정답 3쌍 중 2쌍이 식별 증거 없이 SAME」)이 FAIL
  ⒝ GT 사람 SAME **4건**(C05 · C42 · S1-2 · S1-3) 손실(same05 TP 8 → 4 · FP 1 → 0) · ⒞ 기존 보호 계약 14파일 ~39건 FAIL(matching-2.0 · wu-060 · cross-seller-matching 등).
- 그래서 **CPO 의 확정 축(CODE_CONFIRMED 금지 · 자동 포함 금지)만** 근거 층에서 구현했다 ⟹ 축 합계 SAME 은 화면 판정 SAME · 근거 TEXT_CONFIRMED · 집계 NOT_SAME(EXCLUDED).
- 🔴 남은 모순: 화면은 🟢 동일상품, 집계 사유는 「동일상품 근거가 확인되지 않았습니다」 — **Identity 를 HOLD 로 내릴지 CPO 판정 필요**.

### 10-3. 실측(Historical vs Current · `same05` 33쌍 · 운영 사슬)
| | 과거(db00dee4) | 현재 |
|---|---|---|
| TP / FN / FP | 6 / 12 / 1 | **8 / 10 / 1** |
| CODE_CONFIRMED | 7 | **1**(C06 · BRAND_CODE) |
- 새 SAME = S2-3 · S2-4(둘 다 BRAND_NAME · NAME_ONLY · 셀러 확인 필요) · SAME 에서 빠진 쌍 0.
- CODE_CONFIRMED 오분류 **6** = C05 · C42 · S1-2 · S1-3 · S2-2(사람 SAME) · **S1-6(사람 DIFFERENT)** — 국내 자동 집계 진입 7 → 1.
- 축 합계 SAME 5 = C05 · C42 · S1-2 · S1-3 · S1-6 ⟹ TEXT_CONFIRMED · NOT_SAME.
- 보류(PRESUMED_SAME) 11쌍의 집계 근거 NAME_ONLY → **NOT_SAME**(둘 다 제외 · 셀러 확인 표시가 «제외» 로 바뀐다 — 4-G 설계에 영향).
- 운영 앵커 `Smallable 430701 ↔ Bobo B226AC114` 도 축 합계 SAME(상품명 불일치 · Smallable 품번 없음) ⟹ EXACT → **COMPARISON**(matching-2.0 · matching-fix-01 계약 갱신).

### 10-4. WU-071 / luxboy
- WU-071 원본(사용자 PC `TEMP/mi-p0-02`) **미확보** ⟹ 그 12건 재검증 **미검증**.
- luxboy: `wu-063`(C08) 라벨은 DIFFERENT 인데 **이후 CEO 라벨 `core-2m-ceo-visual-gt.json` 은 SAME**(「브랜드 + 품번 동일로 판단 가능」) — 두 사람 라벨이 충돌한다. 실페이지는 네트워크 차단으로 미검증.

### 10-5. 남은 작업(다음 세션)
- 🔴 **4-G**(§8-5) 첫 작업 · 4-D(§8-6).
- CPO 판정: Identity HOLD 여부(10-2) · `colorWithOtherModel` 보호 승인(10-1).

---

## 11. 세션 5 — CPO 최종 판정(축 점수 SAME · 보호 규칙 불승인) 반영

### 11-1. 반영
- **C 불승인 반영** — `colorWithOtherModel`(품번 불일치 + 색상 불일치 차단) **제거**. 두 차이는 관측 근거로 보존 · 브랜드+정확 상품명이면 SAME.
  계약 4건(age-line M3-c · wu-143 M-2 · wu-044 · core-2an AN-0/AN-1)을 판정 C 로 갱신(차이 보존 단언 포함 · 되살아나면 AN-0 FAIL).
- **A·B 근거 유형 `AXIS_SCORE`** — 어휘(`@commerce/shared`) · 해석기(판정 SAME + 핵심 조합 없음 ⟹ AXIS_SCORE) ·
  자격(SELLER_CONFIRMATION_REQUIRED) · 제외 사유 문구 · 화면 선별기(국내 AXIS_SCORE SAME ⟹ 「SAME 이지만 제외」 별도 사유).
- **저장 경계** — 084 check 에 없는 값은 `storableAggregationBasis` 가 **null** 로 바꿔 적는다(NOT_SAME 위장 제거 · 낡은 CODE_CONFIRMED 덮어쓰기).
- **migration 085 초안** `docs/core-sprint-3/MIGRATION-085-AXIS-SCORE-DRAFT.sql` — **미적용**(제안만).

### 11-2. 실측
- same05 33쌍: Identity TP 8 / FN 10 / FP 1(불변) · 축 점수 SAME 5(C05 · C42 · S1-2 · S1-3 · S1-6) **전부 AXIS_SCORE** ·
  국내 자동 집계 유입 **0** · CODE_CONFIRMED 7 → 1 보존 · S1-6(사람 DIFFERENT) 추적 사례로 고정(DR-4b).
- 화면 ↔ 서버: 같은 근거 칸 · 국내 SAME 행의 화면 가격 반영 ⟺ 서버 집계 자격(AX-10).
- **B226AC141 재평가(GT S1-5 · 실제 페이지 facts)** — 원상품 「Booty Ghosts **Long Sleeve** T-Shirt」(B226AC010 · Heather Grey) ↔
  후보 「Booty Ghosts T-Shirt」(B226AC141 · Light Blue) ⟹ 정확한 상품명 **불일치** ⟹ 조합 없음 ⟹ **CONFLICT**(사람 DIFFERENT 와 일치).
  🟢 불승인 규칙 없이도 실제 사례는 「정확한 상품명」 요건이 막는다 · wu-143 M-2 의 SAME 은 **상품명을 줄인 픽스처** 에서만 생긴다.
  🔴 현재 페이지 재수집은 네트워크 정책(허용 목록 밖)으로 **미검증**.

### 11-3. 결정 요청 · 남은 것
1. **matchTruth**: 축 점수 SAME 은 아직 `TEXT_CONFIRMED`(030 check 에 축 점수 어휘 없음). CPO A-4 와 어긋난다 — 새 match_truth 값(마이그레이션 + priceTier·표시 소비처 재정의) 또는 현 상태 유지 결정.
2. **085 적용 여부** — 4-G 이후 저장 빈도가 낮다(셀러 확인 전 후보는 정식 링크가 되지 않는다).
3. 🔴 **4-G 미착수(용량 · 헌장 §4-C)** — 저장 차단만 먼저 넣으면 기존 화면에서 후보가 사라진다 ⟹ 저장 차단 · 임시 후보 응답 ·
   「판매자 확인 필요」 일반 검토 구역 · 서버 재판정 · 보안/동시성 테스트를 **한 묶음** 으로 다음 세션 첫 작업(설계 §8-5 그대로 · 재조사 불필요).
   🟢 재판정 경로는 **이미 있다**: candidate_reviews `human_verdict` SAME → `/check` 재수집·재판정 → `ceoConfirmedSameForShop` → SELLER_CONFIRMED(AX-3).

## 12. 세션 6 — STEP 4-G 구현(정식 링크 저장 경계 · 판매자 확인 필요)

🟢 **구현** — 정식 링크 생성 자격 술어 하나 `isPermanentLinkAllowed`(`domestic-price-aggregation-basis.ts`):
서버 판정 SAME **또는** 실제 품번 근거(EXACT/STRONG_IDENTIFIER) 일 때만 참 · CONFLICT 는 항상 거짓.
`run-domestic-price-check` 가 **Vision·upsert 앞** 에서 그 술어로 끊는다.
```
HOLD(PRESUMED_SAME·SIMILAR·UNKNOWN·판정없음 TEXT_ONLY) → 링크 0 · sellerConfirmationEvidence(NOT_LINKED)
EXCLUDE(CONFLICT)                                     → 링크 0 · 진단 구역 weak(EXCLUDE_NOT_LINKED)
SAME 이지만 집계 근거 없음(NAME_ONLY·AXIS_SCORE…)        → 링크 1 · sellerConfirmationEvidence(LINKED_PENDING)
셀러 SAME 확인 + 이번 재판정 HOLD/CONFLICT              → 링크 0 (셀러 확인은 링크 근거가 아니다)
셀러 SAME 확인 + 이번 재판정 SAME                       → 링크 1 · basis SELLER_CONFIRMED
🔴 기존 HOLD 행 삭제·백필 0 · 신규 upsert 만 막는다
```
🟢 **화면** — `SellerConfirmationSection` 이 일반 검토 화면(`MarketPriceComparison`) 접힘 «밖» 에 선다.
데이터 경로 = 패널(HIDDEN 이어도 조회 실행) → `onMarketComparisonChange.sellerConfirmationRows` → 작업공간 → 화면.
버튼 저장은 **기존 `useCandidateReview` → candidate-reviews POST** 하나(본문에 판정 칸 0).
재검증은 **기존 경로** — 다음 `/check` 가 서버에서 재수집·재판정하고 SAME 일 때만 링크를 만든다.

🔴 **새 API 0 · schema 0 · migration 0** — 지시서의 「기존 경로 재사용」을 따랐다.
🟡 **한계** — 셀러 버튼이 «즉시» 재검증을 돌리지 않는다(다음 분석/「다시 분석」에서 돈다).
즉시 재검증이 필요하면 `/check` 를 버튼 뒤에 묶는 것은 **API 동작 변경** 이라 CPO 승인 사안이다.

🟡 **085 미적용의 실제 대가(측정)** — 축 합계 SAME 은 링크가 생기지만 basis 는 null 로 저장되고,
읽는 쪽(`market-intelligence.ts:416`)이 `matchTruth`·`verified` 로 재계산하면 **NAME_ONLY** 가 된다.
🟢 **자격은 같다**(둘 다 판매자 확인 필요 · 자동 집계 0 — 계약 P-1·P-2) · 🔴 **사유 문구만** 「상품명만 일치」로 바뀐다.

🟢 **matchTruth(030 CHECK)** — 값 6개 · 축 합계 값 없음. 소비자: tier(`priceTierFromLink`) · 표시(`match-display`) ·
MI(`market-intelligence`) · radar(모르는 값은 최하 등급) · candidate-review · saved-candidate-rows.
🔴 결론: **match_truth 에 축 값을 넣지 않는다**(축 합계는 근거가 아니라 집계 basis 의 일이다) ⟹ migration 불필요.

🟢 **테스트** — 경계 `core-sprint3-4g-boundary`(20) · DOM/배선 `core-sprint3-4g-seller-confirmation-dom`(11) ·
`domestic-price-trigger-persistence` 6) 추가(1~5 는 후보를 «서버 판정 SAME» 으로 명시 — 판정 없는 TEXT_ONLY 는 6) 이 잠근다).
변이 **7/7 FAIL**(술어 무력화 · PRESUMED 허용 · continue 제거 · 셀러확인 우회 · 화면 미배선 · 패널 미배선 · 진단행 누출).

🔴 **1차 전체 회귀가 내 결함 둘을 잡았다** — 셀러 확인 행에 `matchTruth`·`aggregationBasis` 를 실었고
CONFLICT 진단 행으로까지 새었다(DIP-01 C-2 · AX-9). 화면이 쓰지 않는 칸이라 **뺐다**(가드는 그대로).
core-2r4 D-7 은 호출부 2→3 으로 갱신하고 «셋 전부 marketEvidence» 를 단언하도록 강화했다.

🟢 **최종 SHA `cb9d580a` 전체 회귀** — 57 failed / 11,989 passed · 실패 파일 20 = **기준선 20 과 완전 일치**(신규 0) ·
typecheck admin 0 · shared 0 · listing 5 / category 3 / pricing 4 / crawler 5(기준선) · build exit 0.

🔵 **다음 한 수** — 4-D(`product-evidence.ts`/`ProductFacts.evidence` 확장 · `page-evidence.ts` 신설 금지).

## 13. 세션 7 — 대형 스프린트「4-D + MI 데이터 계약 완성」(CPO 지시 2026-12-16 · 기준 `7c2776b2`)

### 13-1. 4-G 저장 조건 정정(CPO 검수)
- `isPermanentLinkAllowed` 입력을 **`crossSellerVerdict` 하나** 로 — **최종 verdict SAME 일 때만** 정식 링크.
  🔴 품번 근거(EXACT/STRONG)만으로 HOLD/EXCLUDE 우회 0(계약 V-1~V-3).

### 13-2. Migration 085(AXIS_SCORE) — 정식화 · 🔴 Production 미적용
- `migrations_manual/085_domestic_product_links_aggregation_basis_axis_score.sql` — 기존 다섯 값 보존 + AXIS_SCORE ·
  멱등(이미 허용이면 변경 0) · 트랜잭션 · 084 없으면 `TJ085` 중단 · backfill 0.
- 되돌리기 `docs/core-sprint-3/MIGRATION-085-ROLLBACK.sql` — AXIS_SCORE 행이 있으면 `TJ086` 중단(데이터 변경 0).
- 격리 **PostgreSQL 17.6** 19/19(`scripts/core-sprint3-migration-085-pg176.mjs` · 결과 `MIGRATION-085-PG176-RESULT.json`).
  재현: 스크래치에 `@embedded-postgres/linux-x64@17.6.0-beta.15` + `pg` 설치 → 비-root 계정으로 initdb/pg_ctl(포트 55176 루프백).
- 코드: 저장 경계 STORABLE 에 AXIS_SCORE · **085 미적용 DB 폴백**(제약 이름으로 판별 → 그 칸만 null 재시도 = 085 이전 동작).

### 13-3. 4-D 공통 Evidence(`product-evidence.ts` 확장 · 새 계층 0)
- `extractPageEvidence(html,url)` — title·H1·og:title/description·meta description/brand·JSON-LD(`extractFromJsonLd` 재사용)·
  breadcrumb(JSON-LD + nav)·img alt(앞 5)·`application/json`·select option·URL. `extractOptionEvidence`(Shopify JSON 옵션·변형 SKU).
- `EvidenceItem` optional: `location`·`method`·`raw`·`origin`(PAGE/SEARCH_SNIPPET/AI_ESTIMATE). 🔴 `source` 3값 불변(계약).
  🔴 **항목별 시각 없음** — 관측 시각은 수집 스냅샷에 하나(`PageEvidenceSnapshot.observedAt` · 계약 uied02 A-3).
- `resolveEvidenceStatus` 7상태(PRESENT · AMBIGUOUS · SOURCE_ABSENT · COLLECTOR_MISSED · NOT_FETCHED · SNIPPET_ONLY · AI_ESTIMATED) →
  `ProductFacts.evidenceStatus`. 상충은 지우지 않는다. 옵션 색상/사이즈 목록은 상충 아님.
- 관측 축 +3(SIZE·AUDIENCE·CATEGORY · PROBE). 변형 SKU 는 OPTION_SKU, 승인 품번 패턴만 MODEL_CODE.
- 배선: 후보 HTML·JSON 경로 · 원상품 **Playwright 경로** → `CanonicalProduct.pageEvidence`(SOURCE 층) → DNA → `originFactsFromIdentityDna`.
  🔴 원상품 **Shopify 빠른 경로는 HTML 이 없어 미기록**(상태 칸 없음 = 「계산한 적 없다」) · 과거 스냅샷 backfill 0.
- 🔴 **판정 입력 아님**(P2) · 기존 칸 불변(P3) — 헌장 §5-D(추출 ↔ 판정 반영 분리) 유지.

### 13-4. GT(운영 경로) — 66쌍 · `core-sprint3-mi-parity-gt.test.ts`
| 세트 | N | 링크(SAME) | 자동포함 | 판매자확인 | 근거 분포 |
|---|---|---|---|---|---|
| WU-059 | 14 | 3 | 1(C06 · BRAND_CODE) | 2 | AXIS 2 · CODE 1 |
| WU-068 | 19 | 6 | 0 | 6 | AXIS 3 · NAME 3 |
| same05 | 33 | 9 | 1(C06) | 8 | AXIS 5 · CODE 1 · NAME 3 |
- 과거(db00dee4) → 현재 verdict 변화: **S2-3 · S2-4 PRESUMED → SAME(BRAND_NAME · human SAME)** 뿐. B226AC141(S1-5) CONFLICT 유지(human DIFFERENT).
- C06 사람 라벨 **충돌**(WU-059 DIFFERENT ↔ same05 SAME) — 기록만.
- donokids 34 = **사람 라벨 0**(전부 null · 같은 후보 34 스냅샷) ⟹ 측정불가. WU-071 원본 = 저장소 밖 ⟹ 측정불가.
- 🔴 하니스 교훈: `same05Judge` 는 `identityBasis` 를 `deriveMatchTruth` 에 넘기지 않아 축 합계 SAME 을 STRONG 으로 읽는다 —
  그 헬퍼로 집계 자격을 재면 «거짓 CODE_CONFIRMED»(S1-6)가 나온다. 운영(`attach-match-truth.ts:118`·`decision.ts:124`)은 넘긴다.

### 13-5. 🔴 열린 계약 충돌 — matchTruth(CPO 결정 필요)
- CPO 4-2 「TEXT_CONFIRMED 는 정확한 상품명에만 · 축 점수 SAME 을 TEXT_CONFIRMED 로 위장 금지 · matchTruth 에 축 값 금지」.
- 현재 축 합계 SAME → `TEXT_CONFIRMED`(세션 5). 그리고 **레거시 PRESUMED_SAME → TEXT_CONFIRMED 도 같은 원칙 위반** 이다.
- 030 어휘 안의 대안: `INSUFFICIENT_EVIDENCE`(tier EXCLUDED). 🔴 축 합계 SAME 만 바꾸면 **PRESUMED(약) > SAME(강)** 등급 역전.
  🔴 최종값이 텍스트 등급(`textOnly`)과 max 라 한 줄 변경으로 닫히지 않는다 ⟹ **tier·표시·참고집계 소비 재정의** 가 필요.
- 🟢 지금 보장되는 것은 **집계층**: AXIS_SCORE·NAME_ONLY 자동 집계 0 · CODE_CONFIRMED = 실제 품번 근거만(G-2~G-4).

## 14. 후속 — Identity / matchTruth / Price Tier 계약 정합성(CPO 확정 2026-12-16 · 기준 `a732fe50`)

🟢 §13-5 의 열린 충돌을 **닫았다**. 🔴 migration 0 · enum 추가 0 · INSUFFICIENT 일괄 치환 0 · GT 변경 0 · Production 0.

### 14-1. 다섯 축(한 칸 = 한 뜻)
| 축 | 소유 | 값 |
|---|---|---|
| Identity Verdict | `compareCrossSellerProducts` | SAME / PRESUMED_SAME / SIMILAR / UNKNOWN / CONFLICT |
| matchTruth | `deriveMatchTruth` | 식별자·상품명 **증거의 뜻** — 🔴 SAME·PRESUMED 판정에서 TEXT_CONFIRMED = 브랜드+정확 상품명 전용 |
| aggregation_basis | `resolveDomesticAggregationProvenance` | CODE_CONFIRMED / NAME_ONLY / AXIS_SCORE / SELLER_* / NOT_SAME(불변) |
| **증거 등급(신규 · 단일 owner)** | `matchEvidenceClass`(crawler leaf `match-truth-rank.ts`) | CODE_CONFIRMED > NAME_ONLY > AXIS_SCORE > PRESUMED_SAME > TEXT_SCORE > SIMILAR > INSUFFICIENT > CONFLICT |
| Price Tier | `priceTierFromLink` → `PRICE_TIER_BY_EVIDENCE_CLASS` | CODE→EXACT · NAME/AXIS/PRESUMED/TEXT_SCORE→COMPARISON · SIMILAR→REFERENCE · 나머지 EXCLUDED |
| Aggregation Eligibility | `domesticAggregationEligibility(basis)` | 불변(INCLUDED = CODE_CONFIRMED·SELLER_CONFIRMED) |

### 14-2. 바뀐 것
- `deriveMatchTruth` — 축 합계 SAME·PRESUMED_SAME: `TEXT_CONFIRMED` → **`SIMILAR`**(텍스트 high 도 상한). 그 외 칸 변화 0(그리드 2,688칸 계약 B-1b).
- Price Tier — matchTruth 단독 → **증거 등급**(verdict·저장 근거 함께). 🟢 **그리드 2,688칸 · GT 66쌍 tier 변화 0**(B-1 · C-1).
- 화면 — `identityMatchDisplay` PRESUMED(SIMILAR) → 🟡 유지 · 🔴 식별자 등급은 깎지 않는다(회귀가 잡은 결함 · E-1).
  `matchEvidenceNote`(근거 문장) · 정렬 `compareDomesticCandidateTrust` 1차 키 = 증거 등급(역전 0 · E-3) · 레이더 `bestEvidenceClass`.
- 🔴 **링크 API 가 `crossSellerVerdict` 를 화면에 싣지 않고 있었다**(Panel 타입 주석은 「이미 내려준다」였다 · 거짓) → `crossSellerVerdict`·`aggregationBasis` 추가.
- 읽기 쪽 재계산 owner `resolveStoredLinkAggregationBasis`(저장 verdict SAME 만 함께 읽음 · 그 외 결과 불변 · D-2).
- 하니스 — `same05Judge` 에 운영과 같은 7번째 인자(identityBasis) · 과거 기준선은 **고정 사본** `historical/match-truth-a732fe50.ts`.
  테스트 저장 모형 2개가 `cross_seller_verdict`·`aggregation_basis` 를 담지 않던 결함 정정(운영보다 가난한 저장).

### 14-3. 🟡 CPO 결정 사안(기존 승인 정책을 적용했다)
- 판정 **SIMILAR·UNKNOWN + 텍스트 등급 high 이상** 은 여전히 `TEXT_CONFIRMED` 다 — 기존 승인 계약 **P0-A.29-F R1**
  (「교차판매처는 텍스트 등급을 올리지도 내리지도 않는다」)과 충돌해 그 정책을 적용했다. 증거 등급은 **`TEXT_SCORE`** 로 따로
  부른다(NAME_ONLY 아님 · 정렬 역전 방지). 바꾸면 그 칸 tier COMPARISON → REFERENCE(96칸 표 `match-truth-priority` 기준 4칸 = {SIMILAR,UNKNOWN}×{high,very_high}×품번 없음 · 국내 금액 영향 0 — 국내 집계는 basis 자격 게이트 · 해외는 REFERENCE 도 포함).
- 판정 없음(레거시 텍스트 등급) TEXT_CONFIRMED 도 불변(resolver ⑤-b 와 같은 분류 · NAME_ONLY).

### 14-4. 계약
`core-sprint3-match-evidence-tier-contract.test.ts`(A 판정 규칙 6 · B 그리드 parity · C GT 다섯 축 표 · D 저장/읽기 · E 화면 · F 배선).

### 14-5. 🟢 CPO 최종 결정(2026-12-16) — R1 유지 · 후속 스프린트 **종료**(코드 구현·회귀 검증 완료 · 🔴 배포 완료 아님)
1. 판정 **SIMILAR / UNKNOWN + 텍스트 high 이상** 은 기존 **P0-A.29-F R1** 을 유지한다 — 교차판매처 판정은 텍스트 등급을 올리지도 내리지도 않는다.
2. 그 칸의 기존 `TEXT_CONFIRMED` 결과를 바꾸지 않는다.
3. `matchEvidenceClass` 의 **`TEXT_SCORE`** 분류를 유지한다.
4. 🔴 **`NAME_ONLY` 와 `TEXT_SCORE` 는 다른 근거다** —
   - `TEXT_CONFIRMED`(matchTruth 값) = 기존 판정값. **SAME 판정**에서는 브랜드+정확 상품명(NAME_ONLY) 전용이고,
     **SIMILAR/UNKNOWN 판정**에서는 텍스트 **점수** high(TEXT_SCORE)를 뜻한다 ⟹ 값이 같아도 증거 유형은 다르다.
   - 증거 유형은 matchTruth 가 아니라 **`matchEvidenceClass`** 가 말한다(NAME_ONLY rank 6 · TEXT_SCORE rank 3 — 정렬·레이더·근거 문장이 이 값을 읽는다).
5. 이 결정으로 Price Tier · 국내 가격 집계 금액 · 집계 자격 **변경 0**.
6. 추가 코드 수정 0 · Production 반영 0.
7. 최종 코드 SHA **`e5877e25`**(그 위 이 절 = 문서 커밋만) — 작업 트리 clean · 원격 브랜치 0/0.
   최종 회귀(코드 내용 동일): **실패 파일 20 / 실패 테스트 57 = 기준선과 동일 · 신규 0 · 해결 0** ·
   typecheck admin 0 · shared 0 · crawler 5 · pricing 4(기준선) · build exit 0 · 변이 15/15 검출.
8. 🔴 남은 미검증(넘겨 읽지 않는다):
   - **Production 미검증** — `Implemented / Not Production Verified`.
   - **Migration 085 Production 미적용**(격리 PostgreSQL 17.6 검증만 · 적용은 CEO/CPO 별도 승인).
   - **실제 쇼핑몰 페이지 검증 미완료** — 4-D Evidence 수집·Identity 판정의 실사이트 정확도는 미측정.

### 14-6. 다음 방향(CPO)
판정 의미 변경은 여기서 멈춘다. 다음은 **MI 실전 검증** — 실제 후보 확보 → 실제 페이지 근거 수집 → 동일상품 판정 →
국내 시세 ↔ 해외 실구매 원가(배송비·세금·수수료) 비교가 판매 판단에 충분한가. 🔴 범위는 CPO 가 지정한다.
