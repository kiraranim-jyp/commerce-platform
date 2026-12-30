# D-ALIAS-2 결함 기록 — 후보 브랜드 Unicode escape 미해석 (상태: 원인 확인 · 수정 보류)

> **CPO 최종 판정(2026-12-30)** — 읽기 전용 조사 PASS · **코드 수정 보류** · 후보 재수집·외부 검색 금지.
> 확인된 저우선순위 결함으로 관리한다. 재개 조건: 실제 판매 판단(후보 유실·Identity·국내 가격·MI) 영향이 관측될 때.
>
> - 결함 위치: `packages/crawler/src/comparison-search/product-url-facts.ts:227` (`BRAND_PATTERNS[2]`) → `brandWithSourceFromHtml`(:264)
> - 재현 조건: 후보 페이지 JSON-LD `brand.name` 이 비ASCII 글자를 `\uXXXX` 로 적을 때(대소문자·이중 escape 포함). og:brand·HTML 엔티티 경로는 정상.
> - 🔴 **PR #102(D-ALIAS-1 `ø→o`)와 별개 결함이다** — escape 문자열에는 `ø` 가 없어 그 접기가 닿지 않는다. D-ALIAS-1 수정으로 해결된 것으로 보지 않는다.
> - 관련 보류: D-BRAND-VENDOR-1(LM WOMEN) 별도 보류 유지.

---


> 읽기 전용 조사. 코드 수정·커밋 0 · Production 데이터 변경 0 · 외부 호출 0 · `/api/price-history` GET·`/today` 접근 0.
> 기준 코드: Production `ad0a7a9`(PR #102 D-ALIAS-1 포함).

## 1. 조사 범위
- 운영 DB `public` 스키마의 **모든** text/varchar/json/jsonb/array 칸(전 테이블) — 읽기 전용 트랜잭션(`SET TRANSACTION READ ONLY`)으로만 조회.
- 스냅샷 799개 · 중복 제거 원상품 799개(`product_id` 기준) · 후보 검토 행 988건(스냅샷 209개) · 국내 링크 90건 · 검색 기록(searchRun) 183개.
- 정규식 양성 대조: 이스케이프 문자열은 잡고(text·jsonb 둘 다 true) 실제 `ø` 는 통과(false) 확인 후 본 조회.
- 원인 재현: 운영 함수(`brandWithSourceFromHtml`·`brandsCompatible`·`compareCrossSellerProducts` 등)에 **합성 HTML** 을 넣는 임시 하니스(측정 후 삭제 · 네트워크 0).

## 2. 발생 빈도 (저장 데이터 전수)

| 항목 | 건수 | 고유 상품 수 |
|---|---|---|
| 실제 `ø` — 원상품 브랜드 | 7 스냅샷(junioredition) | 7 |
| 실제 `ø` — 후보 제목 | 10 행 | — |
| 실제 `ø` — 검색어 | 5 | 5 |
| `ø`(이스케이프 문자열) | **0** (전 테이블·전 칸) | 0 |
| 이중 이스케이프 | **0** | 0 |
| 기타 Unicode escape(`\uXXXX`) | **0** | 0 |
| HTML 엔티티(브랜드 칸) | 0 (제목 1건은 tinycottons 검색결과 페이지 `&quot;` — 무관) | — |
| 전체 영향 상품(저장 데이터 기준) | **0** | 0 |

🔴 이스케이프는 **DB 에 저장되지 않는다.** 후보의 브랜드 값은 저장 칸이 없고(요청 안에서만 쓰인다) 후보 제목은 정상 `ø` 로 저장된다. 그래서 유일한 관측(kids-world 1건)은 이전 단계에서 후보 페이지를 운영 추출 함수로 다시 읽었을 때의 **런타임 값** 이다(그때 후보 34건 중 1건).

## 3. 판매처별 결과
- kids-world.com — 후보 행 4건(스냅샷 4개). 브랜드가 ASCII 인 3건(Bobo Choses·Joha·Name it)은 BRAND_MISMATCH **없음**. 비ASCII 브랜드(Konges Sløjd) 1건에서만 발생 ⟹ **브랜드명에 비ASCII 글자가 있을 때만 발화**한다.
- junioredition · louisemisha · liewood — 이스케이프 0(이전 단계 후보 34건 재조회 결과 포함).
- 그 외 판매처 — 후보 브랜드가 저장되지 않아 **NOT VERIFIED**(재수집 없이는 측정 불가).

## 4. 발생 원인 (재현 완료)
- 최초 발생 단계: **후보 페이지 브랜드 추출** — `product-url-facts.ts` `BRAND_PATTERNS[2]`(:227) `/"brand"\s*:\s*\{[^}]*?"name"\s*:\s*"([^"]+)"/` → `brandWithSourceFromHtml`(:264).
- 이유: JSON-LD 를 `JSON.parse` 하지 않고 원문 HTML 에서 정규식으로 잘라 낸 뒤 **HTML 엔티티만** 푼다(`decodeHtmlEntities`). JSON 문자열 이스케이프(`\uXXXX`)는 풀지 않는다.
- 재현:

| 입력(JSON-LD brand.name) | 운영 추출값 | `JSON.parse` 값 | 원상품 `Konges Sløjd` 와 브랜드 일치 |
|---|---|---|---|
| `Konges Sløjd` | `Konges Sløjd` | 같음 | true |
| `Konges Sløjd` | **`Konges Sløjd`** | `Konges Sløjd` | **false** |
| `Konges Sløjd` | **그대로** | `Konges Sløjd` | **false** |
| `Konges Sl\\u00f8jd`(이중) | **그대로** | `Konges Sløjd` | **false** |
| `Hæst` | **그대로** | `Hæst` | false |
| og:brand `Konges Sløjd` / `Konges Sl&oslash;jd` | `Konges Sløjd` | — | true |

- 원상품 쪽 추출(`product-data-extractor.ts`)은 `JSON.parse` 를 쓰므로 원상품 브랜드·검색어에는 **발생하지 않는다**(DB 0건이 같은 결론).
- 공통 구조 여부: 판매처 무관 공통 경로다 — 어떤 판매처든 JSON-LD 의 비ASCII 글자를 `\uXXXX` 로 적으면 발생한다. 같은 파일에서 JSON 문자열을 정규식으로 자르는 칸은 **브랜드 하나뿐**이다.
- D-ALIAS-1(`ø→o`)과의 관계: 이스케이프 문자열에는 `ø` 가 없으므로 접기가 닿지 않는다 — **D-ALIAS-1 수정으로 해결되지 않는다**(재현 표 4~5행).

## 5. 실제 판매 판단 영향

| 영향 항목 | 실제 영향 건수 |
|---|---|
| 별칭 조회 실패 | **0** — 별칭 조회는 원상품 브랜드만 쓴다 |
| 한글 검색어 미생성 | **0** — 검색어는 원상품 브랜드로 만든다(DB 이스케이프 0) |
| 후보 유실 | **0** 관측 — 후보는 저장·노출됐다(BRAND_MISMATCH 는 제외가 아니라 보류) |
| BRAND_MISMATCH 오판 | **1** (fe938e8c · kids-world 「Konges Sløjd 멜빵바지 … 뤽 블루 스트라이프」) |
| Identity 판정 변화 | **NOT VERIFIED** — 저장 판정 UNKNOWN · 남는 blocker `NO_TITLE_OVERLAP`(한글 제목). 정상 디코딩 시 판정은 후보 facts 재수집 없이 확정 불가 |
| 국내 가격 적격성 변화 | **0** — kids-world 는 시장 UNKNOWN(국내 아님) · 등록부 밖 |
| MI 판매 판단 변화 | **0** — 그 상품(fe938e8c)은 해외 SAME 5곳이 이미 있고 최종 「조건부」·CASE D(국내 근거 부족) — kids-world 판정과 무관 |

- 노출 범위(잠재): 원상품 브랜드에 비ASCII 글자가 있는 상품 **61개**(Pèpè Shoes 53 · Konges Sløjd 계열 7 · Arsène et Les Pipelettes 1). 저장 후보가 있는 것은 Konges Sløjd 4개뿐 · 그 4개의 BRAND_MISMATCH 행 27건 중 이스케이프 원인은 **1건**(나머지는 실제 다른 브랜드 20 · D-ALIAS-1 원인 6 — PR #102 로 해소).
- kids-world 후보가 실제 동일상품인지: 사람 판정 없음 ⟹ **NOT VERIFIED**(제목상 같은 모델명·색상이나 단정하지 않는다).
- 이 후보는 화면 관련성 판정에는 영향이 없다 — 관련성은 후보 «제목»(정상 `ø`)을 읽는다.

## 6. D-ALIAS-1 회귀 보호
- 이번 작업 코드 변경 0 ⟹ PR #102 배포 상태 그대로. 직전 재측정(같은 커밋): 63쌍(70쌍) 판정·tier·blocker 변화 0 · EXACT 18 · 기존 오판 C06·S1-6 유지 · 후보 승격 0.
- 정규화 결과 변화 0 · 별칭 사전·Identity 기준·가격 적격성 변경 0.

## 7. 데이터 무변경 확인
- DB 지문 34개 테이블 — 조사 전후(두 차례) 변경 **0**(캐시 테이블 포함).
- 상품·후보·가격 관측 변경 0 · `last_opened_at` 을 바꿀 수 있는 경로(`/today`·상세 화면·`/api/price-history`) 접근 0.
- 작업트리: 기존 사용자 변경 2건(.snap) 그대로 · 임시 하니스 2개는 실행 직후 삭제 · 커밋 0.

## 8. 최종 판정

| | 판정 |
|---|---|
| 1. 발생 빈도 측정 | **PASS**(저장 데이터 전수 0건) · 후보 런타임 빈도는 **NOT VERIFIED**(브랜드 미저장 · 관측 1/34) |
| 2. 최초 발생 지점 확인 | **PASS** — 후보 브랜드 정규식 추출(`product-url-facts.ts:227`) · 운영 함수 재현 |
| 3. 실제 후보 유실 영향 | **PASS**(관측 0) |
| 4. Identity 및 MI 영향 | Identity **NOT VERIFIED**(1건 · 재수집 필요) · MI **PASS**(변화 0) |
| 5. 기존 정책 회귀 보호 | **PASS** |
| 6. Production 무변경 | **PASS** |

## 9. CPO 후속 결정 요청
- 수정 필요 여부: 결함은 실재(공통 경로)하나 관측된 판매 판단 영향은 0 · 오판 표시 1건. **우선순위 낮음**.
- 최소 수정 위치: `product-url-facts.ts` 브랜드 추출 한 곳 — 캡처한 JSON 문자열의 `\uXXXX` 이스케이프만 해제(또는 그 자리를 JSON.parse 결과로). 다른 칸·정규화·사전 변경 불필요.
- 기대 효과: JSON-LD 를 이스케이프로 적는 판매처에서 비ASCII 브랜드(Konges Sløjd · Pèpè Shoes 등) 후보의 거짓 BRAND_MISMATCH 제거 — 판정 승격 효과는 미측정.
- 수정하지 않을 때 위험: 그런 판매처의 비ASCII 브랜드 동일상품이 «브랜드 불일치» 로 보류돼 SAME 으로 오르지 못할 수 있다(현재 관측 1건 · 국내 가격·MI 영향 0).
- 별도 승인 필요 범위: 코드 수정 + 효과 측정용 후보 재수집(외부 호출) 여부.
