# 후보 식별자 DB 영구 저장 — 설계안 (CPO 승인 범위: 설계·영향 분석만)

> 작성 2026-12-13 · 기준 코드 `cf81f55`(PR #20 배포본) · 🔴 migration 파일 생성·실행 0 · DB 쓰기 0

## 1. 현재 데이터 흐름 (Production 코드 기준 실측)

| 필드 | 추출 | 후보 객체 | API 응답 | DB 영구 |
|---|---|---|---|---|
| CANDIDATE_TITLE_CODE | 🟢 포레포레 목록 전건 | 🟢 | 🟡 일시 후보만 | 🔴 없음 |
| CANDIDATE_PAGE_MPN | 🟡 **조건부**(아래 ①) · URL 후보는 전건 | 🟢 | 🟡 일시 후보만 | 🔴 없음 |
| CANDIDATE_PAGE_SKU | 🟡 조건부(①) | 🟢 | 🟡 일시 후보만 | 🔴 없음 |
| CANDIDATE_PAGE_BARCODE | 🟡 조건부(①) · 포레포레는 페이지에 없음 | 🟢 | 🟡 일시 후보만 | 🔴 없음 |
| ORIGIN_SHOPIFY_SKU | 🟢 | 🟢 | 🟢 | 🟢 `product_snapshots.workspace.canonicalProduct.sku`(jsonb) |
| ORIGIN_SHOPIFY_TAG | 🟢 | 🟢 | 🟢 | 🟢 같은 jsonb 의 `shopifyTags` |

- ① 🔴 **등록부 샵(포레포레) 후보의 상세 페이지는 「상세 확인 대상」일 때만 받는다** —
  `selectCandidatesForDetailConfirmation`(price-confirmation.ts:45) = matchLevel medium 이상 또는 SAME_MODEL_VARIANT.
  Jasmina 후보 5건은 전부 low ⟹ **운영에서는 페이지 MPN 이 추출되지 않는다**(제목 코드만 남는다).
  URL 후보 경로(`factsFromProductUrl`)는 이미 받은 html 에서 읽으므로 전건이다.
- 「API 응답」: 일시 후보(`GeminiTransientEvidence.identifierEvidence`)에만 실린다. 등록부 후보는
  `domestic_product_links` 로 가고 그 테이블·응답에는 칸이 없다.
- 후보↔원본 관계: `domestic_product_links(snapshot_id, source_id)` 유니크(샵당 1행 · 마지막 링크 생성 2026-10-15) ·
  `candidate_reviews(snapshot_id, candidate_url)` 부분 유니크(398행 · 루이스미샤 포레포레 0행).

## 2. 설계안 비교

| | A안 — 기존 테이블에 JSONB 추가 | B안 — 별도 관측 테이블(추천) |
|---|---|---|
| 위치 | `domestic_product_links.identifier_evidence jsonb` (+ `candidate_reviews` 동일) | 신규 `candidate_identifier_observations` |
| 식별 키 | 링크 1행에 배열 | (candidate_url_canonical, kind, value, observed_at) + snapshot_id(nullable) |
| 중복 관측 | 배열 병합 — 재수집 시 덮어쓰기 위험 | 같은 (url,kind,value) 는 `last_seen_at` 만 갱신 · 값이 바뀌면 새 행(이력 보존) |
| 이력 | 🔴 약함(최신 배열) | 🟢 관측별 행 · append-only |
| 「없음」↔「미수집」 | 🔴 구분 어려움 | 🟢 `collection_status`(OBSERVED / NOT_PRESENT / NOT_COLLECTED) 행으로 구분 |
| 링크 없는 후보 | 🔴 저장 불가(링크는 JUDGED 만 생긴다 · 10-15 이후 0건) | 🟢 링크와 무관하게 저장 |
| 조회 | 조인 0 | 인덱스 (candidate_url_canonical), (kind,value), (snapshot_id) |
| migration | 컬럼 2개 추가(nullable) | 테이블 1개 신설 |
| API 호환 | 기존 select `*` 응답이 커진다 | 기존 API 불변(새 조회 경로만 추가) |
| rollback | 컬럼 drop(데이터 소실) | 테이블 drop · 기존 테이블 무영향 |
| 확장 | 브랜드·쇼핑몰마다 같은 배열 | kind 추가만으로 확장(원본 쪽 ORIGIN_* 도 같은 테이블) |

**추천: B안.** 이유 — ⒜ 링크가 없는 후보(현재 대부분)도 보존 ⒝ 「바코드 없음」과 「아직 안 봄」을 구분
⒞ 재수집이 과거 관측을 덮지 않음 ⒟ 기존 테이블·판정 경로에 손대지 않음.

### B안 칼럼 초안 (🔴 파일 미생성)
```
id uuid pk · workspace_id uuid null · snapshot_id uuid null(FK product_snapshots, on delete set null)
side text  (ORIGIN | CANDIDATE)
kind text  (CANDIDATE_TITLE_CODE | CANDIDATE_PAGE_MPN | CANDIDATE_PAGE_SKU | CANDIDATE_PAGE_BARCODE
            | ORIGIN_SHOPIFY_SKU | ORIGIN_SHOPIFY_TAG)
collection_status text (OBSERVED | NOT_PRESENT | NOT_COLLECTED)
value text null · value_normalized text null · raw text null
source_url text not null · candidate_url_canonical text not null · domain text
method text not null (예: JSONLD_PRODUCT.mpn) · first_seen_at · last_seen_at · created_at
unique (candidate_url_canonical, kind, coalesce(value,''), collection_status)
```
- 🔴 판정 경로(match·cross-seller·match-truth·domestic-identifiers)는 이 테이블을 읽지 않는다(계약 유지).

## 3. Migration 사전 검토 (실행 0)

| 항목 | 내용 |
|---|---|
| 영향 테이블 | 신규 1개만 · 기존 `domestic_product_links`(90행)·`candidate_reviews`(398행)·`price_observations`(2,720행)·`product_snapshots`(685행) 변경 0 |
| nullable/default | 값 칼럼 전부 nullable · status 기본값 없음(쓰는 쪽이 명시) |
| backfill | 🔴 하지 않는다 — 과거 후보는 다시 받지 않는 한 근거가 없다(지어내지 않는다) |
| 중복 | 유니크 제약 + `last_seen_at` 갱신 · 🔴 부분 유니크 + upsert(onConflict) 조합은 42P10 함정(메모) ⟹ 조회 후 insert/update |
| FK·인덱스 | snapshot FK(on delete set null) · 인덱스 3개 |
| rollback | `drop table` 한 줄 · 기존 데이터 무영향 |
| 위험 | ⒜ 쓰기 빈도(검색당 후보 수×kind) — 후보당 최대 4행 · ⒝ 후보 URL 정규화 owner 는 `canonicalizeProductUrl` 하나로 ⒞ 쓰기 실패가 분석을 막지 않게 비차단 처리 |
| 적용 | `migrations_manual` 정본 디렉터리 · 빈 번호 · 수동 적용(기존 절차) |

## 4. 남은 결정 (CPO)
1. B안 채택 여부 · 2. 등록부 후보의 상세 페이지를 «증거 보존만을 위해» 받을지(현재 low 후보는 안 받는다 · 추가 HTTP 비용)
