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
