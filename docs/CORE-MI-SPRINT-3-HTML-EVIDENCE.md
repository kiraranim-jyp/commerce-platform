# CORE MI SPRINT 3 — 실제 HTML 기반 Evidence 확보 및 동일상품 재현율 개선

- 기준일 2026-12-16 · 발행 CPO · 수행 CTO · 선행 기준 커밋 `aed083df`
- 상태: **HTML 재생 하니스 완료 · 실제 HTML 미확보(6/6 측정 불가) · 운영 코드 변경 0**

## 1. 전체 진행현황 (CPO 관리 추정치 — 테스트 통과율·Production 검증률이 아니다)

| 핵심 영역 | 공정률 | 상태 |
|---|---|---|
| 동일상품 엔진 구현 | 약 85% | 공통 Evidence·Identity·SAME 전용 저장·가격 집계 분리 구현 |
| 동일상품 실환경 검증 | 약 45% | 오프라인·과거 실행 기록 중심 · 실페이지 검증 부족 |
| MI 최종 판매 판단 검증 | 약 20% | 실제 상품 E2E 초기 |

| 스프린트 | 공정률 | 상태 |
|---|---|---|
| CORE SPRINT 3 / 후속 | 100% | 코드 작업 종료 |
| MI REAL-WORLD VALIDATION SPRINT 1 | 약 65% | 실환경 검증 잔여 |
| CORE MI SPRINT 2 (정정 포함) | 100% | 활성 27쌍 재측정 완료 |
| Main Story 영구 제외 | 100% | `aed083df` · Production 확인 미완료 |
| trenbe C06 GT 정리 | 100% | canonical SAME |
| **CORE MI SPRINT 3 (이 문서)** | 진행 중 | 하니스·URL·기존 동작 측정 완료 · **HTML 자료 대기** |
| MI 최종 판매 판단 검증 | 약 20% | 후속 |

## 2. 조사 대상 6건 — URL 은 GT 원본에서 그대로 옮겼다

입력 목록: `apps/admin/src/app/api/price-history/_lib/__tests__/fixtures/sprint3-html/manifest.json`
(계약 M-1 이 `wu-059-gt-facts.json` · `wu-068-new-gt.json` 과 글자까지 대조한다).

| ID | 사람 판정 | 원상품 URL | 후보 URL |
|---|---|---|---|
| C11 | SAME | https://www.junioredition.com/en-kr/products/curious-turnip-all-over-swim-cap-by-bobo-choses | https://bobochoses.co.jp/ja/products/b126ai018-curious-turnip-all-over-swim-cap |
| C37 | SAME | 위와 같음 | https://bobochoses.co.jp/products/b126ai018-curious-turnip-all-over-swim-cap |
| C14 | SAME | https://bobochoses.co.jp/products/b226ac117-b-c-embossed-tracksuit-jacket | https://kihanan.com/products/drop2-2026aw-bobochoses-b-c-embossed-tracksuit-jacket-b226ac117 |
| S1-1 | SAME | https://www.junioredition.com/en-kr/collections/bobo-choses/products/booty-ghosts-long-sleeve-t-shirt-by-bobo-choses | https://www.rboutique.com/en-us/products/booty-ghosts-cotton-t-shirt-bobo-choses-38533 |
| S2-1 | SAME | https://www.junioredition.com/en-kr/collections/bobo-choses/products/hug-hairy-monster-t-shirt-by-bobo-choses | https://www.stockmann.ee/et-ee/bobo-choses-trikoosark-hug-monster/18119748633-1.html |
| S3-1 | SAME | https://www.junioredition.com/en-kr/products/curious-turnip-all-over-swim-cap-by-bobo-choses | https://www.stadtlandkind.ch/en/products/uv-sun-hat-curious-turnip-green |

여섯 건 모두 활성 평가 범위(27쌍) 안이고 Main Story 제외 술어에 걸리지 않는다(계약 M-2).

## 3. 기존 동작 측정 (HTML 없이 확정한 것)

기존 판정(기록 facts · 운영 판정 경로): C11·C37·C14 = **PRESUMED_SAME** · S1-1·S2-1·S3-1 = **SIMILAR**.

### 3-1. C11 · C37 — 고칠 코드가 이미 있다. 실제 HTML 로 검증된 적이 없다

- 기록 facts: 브랜드 **공백**, 품번 `B126AI018` **있음**.
- 원인: 브랜드 공식 일본몰의 Shopify `vendor` 가 시즌코드라 거부된다.
- 이 공백을 메우는 경로가 **이미 운영 코드에 있다**(STAGE 7-5 · `recoverSiteBrandNameIfVendorRejected`). 발화 조건은 HTML 의 `og:site_name` 과 JSON-LD `Organization.name` 이 **같을 때** 다.
- 그런데 그 경로의 테스트는 **합성 HTML** 뿐이다. Sprint 2 의 입력 facts 는 그 경로 **이전** 기록이다.
- ⟹ 실제 페이지에서 발화하는지는 **HTML 이 와야** 확정된다. 새 코드는 만들지 않았다.

### 3-2. C14 — 추출은 됐고, 막는 것은 두 겹이다

1. **원상품 브랜드 공백** — 원상품(일본 공식몰)도 같은 시즌코드 문제다(Sprint 2 F-3·F-4).
2. **후보 브랜드 표기** — 후보 브랜드는 `BOBOCHOSES ボボショーズ` 로 **정상 추출됐다**. 운영 비교기 실측(계약 B-1):

   | 표기 | `brandsCompatible("Bobo Choses", 표기)` |
   |---|---|
   | `BOBO CHOSES` · `보보쇼즈` · `BOBO CHOSES ボボショーズ` | 맞다 |
   | `BOBOCHOSES` · `BOBOCHOSES ボボショーズ` · `ボボショーズ` | **틀리다** |

   막는 것은 **공백 없는 표기** 와 **가타카나 단독** 이다. 등록부(alias)에 둘 다 없다.

- 반사실(운영 미적용 · 계약 B-3): 「공백 무시 일치」를 넣으면 양쪽 브랜드가 있는 활성 쌍 15개 중 **새로 맞는 쌍 0** 이다. 다른 쌍을 건드리지 않는다.
- 단 C14 는 원상품 브랜드가 비어 있어 그 분모에 없다. **두 문제를 다 풀어야** C14 가 움직인다.
- 🔴 **정규화 규칙은 바꾸지 않았다.** 전역 브랜드 비교 기준 변경이라 CPO 결정 사안이다. 근거 자료(공식 표기·회귀 범위)는 위 표와 반사실로 준비했다.

### 3-3. S1-1 · S2-1 · S3-1 — 브랜드는 이미 있다. 빠진 것은 다른 필드다

- 기록 facts: 브랜드 **있음**(BOBO CHOSES ×2 · Bobo Choses).
- 품번·카테고리·소재 **공백**, 색상은 S3-1 만 있음.
- ⟹ Sprint 2 의 「구조화 데이터 없는 페이지 3건」은 **브랜드 문제가 아니다**. 페이지에서 품번·상품 속성을 못 읽는 문제다.
- 5건(C11·C37·C14·S1-1·S3-1)은 Shopify 라서 운영이 **JSON 을 먼저** 읽는다(계약 M-4). HTML 만으로는 운영 경로 전체가 재현되지 않는다.

## 4. HTML 재생 하니스 (구현 완료)

`core-mi-sprint3-html-replay.test.ts` — 네트워크 0 · 운영 코드 변경 0 · 10/10 통과.

- 확보 자료를 **운영 추출기 `factsFromProductUrl` 에 그대로** 먹인다. 운영 판정 경로(`sprint-identity-judge.ts`, Sprint 2 에서 옮김)로 기존/재생 판정을 비교한다.
- 갈아 끼우는 것은 `fetch` 와 운영 가드의 **DNS 단계** 뿐이다. URL 모양 검사는 실제 함수 그대로 돈다.
- 재생 전에 확인하는 것: 메타데이터 · **SHA-256** · 쿠키/세션/인증 흔적 없음(계약 M-3).
- 자료가 없는 건은 `NOT_FETCHED`(측정 불가)로 남는다. 0 이나 SOURCE_ABSENT 로 적지 않는다.

| 자기 검증(변이) | 결과 |
|---|---|
| MH1 매니페스트 URL 변조 | 1 FAIL |
| MH2 쿠키가 든 자료 | 1 FAIL |
| MH4 브랜드 비교기 완화 | 2 FAIL |

셋 다 복구했다.

## 5. HTML 확보 요청 (정상 사용자 브라우저 · CPO 결정)

각 URL 을 일반 브라우저에서 연다. 로그인은 필요 없다.

1. 페이지 원문 저장: `Ctrl+U`(소스 보기) 후 `Ctrl+S` → `<ID>.html`.
   - JS 렌더 확인이 필요하면 개발자 도구 Elements 에서 `<html>` 복사본도 → `<ID>.dom.html`.
2. Shopify 후보는 JSON 도 연다(운영이 실제로 읽는 자원) → `<ID>.json`.
   - C11·C37: https://bobochoses.co.jp/products/b126ai018-curious-turnip-all-over-swim-cap.json (둘이 같다)
   - C14: https://kihanan.com/products/drop2-2026aw-bobochoses-b-c-embossed-tracksuit-jacket-b226ac117.json
   - S1-1: https://www.rboutique.com/products/booty-ghosts-cotton-t-shirt-bobo-choses-38533.json
   - S3-1: https://www.stadtlandkind.ch/products/uv-sun-hat-curious-turnip-green.json
   - S2-1(stockmann)은 Shopify 가 아니다 — HTML 만.
3. **C14 원상품**도 같이: https://bobochoses.co.jp/products/b226ac117-b-c-embossed-tracksuit-jacket (HTML + 같은 경로 `.json`).
4. 파일마다 적을 것: 확보 시각(시간대 포함) · 방식(소스/저장본/DOM) · 페이지 상태(정상·품절·리다이렉트·오류).
5. 🔴 쿠키·세션 토큰·로그인 정보·개인정보는 넣지 않는다.
   - 로그인하지 않은 상태로 열면 된다.
   - 그래도 흔적이 있으면 하니스가 재생 입력으로 쓰지 않는다(M-3).

자료가 도착하면 CTO 가 `manifest.json` 의 `capture` 를 채우고 SHA-256 을 기록한 뒤 재생한다. 그다음 순서:

1. 필드별 상태와 기존/재생 판정을 비교한다.
2. 누락 원인을 분류한다.
3. 공통 추출기 개선이 필요하면 근거에 맞춰 개선한다.
4. 활성 27쌍 전체에서 오집계 0 을 재확인한다.

## 6. 하지 않은 것

- 운영 추출기·판정기·브랜드 정규화 변경 0.
- 특정 URL/GT ID 예외 0.
- 합성 HTML 을 측정값으로 쓰지 않았다. R-0 은 배선 점검이고 어떤 표에도 들어가지 않는다.
- 판매처 접근 우회·프록시 0.
- Production DB·배포·Migration 0.
