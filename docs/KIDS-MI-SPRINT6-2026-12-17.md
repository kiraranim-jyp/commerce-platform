# KIDS MI SPRINT 6 — 소싱 판단 근거 영속화 및 화면 복원 (2026-12-17)

기준: SPRINT 5 완료 · commit/push/merge/deploy 없음 · Migration 적용 없음(작성·격리 검증만).

## 1. 저장 구조 조사 (STEP 1)

| 대상 | 저장 위치 | GET 복원 | 판단 |
|---|---|---|---|
| 후보 행(가격·통화·시장·판정·재고) | `candidate_reviews` (079·081·082) | `toRow` → `toSavedCandidateRows` → `savedCandidateRowsToEvidence` | 🟢 기존 |
| **후보 사이즈 선택지** | **없음** | 없음 → 재조회 시 null | 🔴 **누락 — 이번에 연결** |
| 동일상품 근거 등급(`domesticAggregationBasis`) | 저장 안 함 | `resolveStoredLinkAggregationBasis`(matchTruth + verdict)로 재계산 | 🟢 공식 후보 3건은 GET 에서도 CODE_CONFIRMED (테스트 B-1) |
| 비용 6항목 | 저장 안 함 | GET 마다 저장된 가격·통화 + 현재 환율·셀러 설정으로 **재계산** | 🟡 설계상 재계산 (§2) |
| 가격 스냅샷 ↔ 소싱 근거 | `candidate_reviews` 행 = `snapshot_id` + `candidate_url` 키 | 같은 키로 복원 | 🟢 연결 키는 이미 있다 |

## 2. 영속화 설계 (STEP 2)

| 정보 | 결정 | 이유 |
|---|---|---|
| 후보 사이즈 원문 | **저장** — `candidate_sizes jsonb`(migration 086) | 다시 수집하지 않으면 재현할 수 없는 «원문» 이다 |
| 정규화 사이즈 · 호환 판정 | 저장 안 함 · 원문에서 재계산 | 규칙이 바뀌면 저장값과 계산값이 갈라진다 |
| 사이즈 수집 출처 | 저장 안 함 | 출처는 이미 한 가지로 고정돼 있다(구매 선택지 · 위치 OPTION). 출처가 둘 이상이 되면 칸을 추가한다 |
| 비용 6항목 금액·상태·근거·계산 가능 여부 | 저장 안 함 · 재계산 | 입력(가격·통화·재고·사이즈)은 저장된다. 비용은 그 입력과 현재 환율·셀러 설정의 함수이고, 계산 결과를 저장하면 「저장 시점 환율 ↔ 조회 시점 환율」로 같은 입력이 다른 값을 낸다(기존 `priceKrw` 환산 금지 계약과 같은 이유). 🟡 「과거 판단 시점 비용을 그대로 보존」이 필요하면 별도 스냅샷 표가 필요하다 → CPO 판단 사안 |

**migration 086 요약**
- nullable, 기본값 없음, backfill 없음.
- 값은 배열만 허용한다(check 제약).
- 재적용해도 안전하다(idempotent).
- 기존 행은 그대로 둔다.

**하위 호환**
- 086이 아직 적용되지 않은 DB에서는 「칸 없음」 오류가 난다(PGRST204 / 42703). 오류 문구에 `candidate_sizes`가 있을 때만 이 칸을 빼고 한 번 더 쓴다. 그래서 이력 저장이 통째로 실패하지 않는다.
- 다른 오류는 재시도하지 않는다.

## 3. 변경 파일

| 파일 | 변경 |
|---|---|
| `packages/database/prisma/migrations_manual/086_candidate_reviews_sizes.sql` | 신규(🔴 적용 안 함) |
| `_lib/candidate-review.ts` | `SeenCandidateInput.sizes` · `candidate_sizes` 저장(빈 배열은 null) · 086 미적용 폴백(insert·update) · `toRow` 복원(문자열 배열만, 그 외 null) |
| `check/route.ts` | 이력 저장에 `sizes: e.sizes ?? null` |
| `_lib/saved-candidate-rows.ts` | `SavedCandidateRow.sizes` |
| `_lib/market-intelligence.ts` | GET 복원기 `savedCandidateRowsToEvidence` 가 `sizes` 를 되돌린다(소싱 맵만 읽는다 · `e.sizes` 사용처 1곳 유지) |
| `__tests__/kids-sprint6-persistence.test.ts` | 신규 17건 |

## 4. DB 영향

- 운영 DB에는 변경이 **없다**. 적용·쓰기·접근 모두 하지 않았다.
- PGlite 격리 DB 검증 6/6 PASS.
  - 086 이전의 칸 없음 오류 코드 `42703`과 메시지에 칸 이름이 있음 = 앱 폴백 판별 조건.
  - 재적용 가능.
  - 기존 행 보존, 사이즈 null.
  - 저장 → 조회 왕복.
  - 배열 아닌 값 거부.
  - nullable, 기본값 없음.
- 086을 적용하기 전에 배포되면 사이즈는 저장되지 않는다. 폴백으로 이력은 남지만 GET 복원 사이즈는 null이다. 그러면 SPRINT 5 이전과 같은 참고 후보 분류가 된다.

## 5. 화면 연결 조사 (STEP 3)

| 항목 | API 응답 | 화면 |
|---|---|---|
| 공식·참고·제외 후보 | `sourcingCost.options / referenceOptions / excluded` (POST·GET 모두) | 🔴 **표시하는 컴포넌트 없음** |
| 사이즈 호환 근거 | `options[].sizeCompatibility` | 🔴 없음 |
| 비용별 확인 상태 | `options[].costLines` · `unknownCostLines` | 🔴 없음 |
| 도착원가 미계산 이유 | `landedCostStatus` · `unknownCostLines` · `sourcingComparison.pickBasis` | 🔴 없음 |
| 재조회 시 동일 결과 | GET 이 같은 `computeMarketIntelligence` 를 돌린다 | 🟢 API 기준 재현(테스트 G-2) |

- `apps/admin/src` 의 `.tsx` 전수에서 `sourcingCost`·`sourcingComparison`·`referenceOptions`·`sizeCompatibility` 소비처는 **0건**이다.
- 화면 구현은 이번에 하지 않았다. 헌장의 「부분 구현으로 화면이 거짓말하게 만들지 않는다」 원칙 때문이다. 실제 비용 3항목이 UNKNOWN인 상태에서 화면만 먼저 만들면, 셀러에게 「최저 소싱처」처럼 읽힐 위험이 있다.
- 표시를 한다면 넣어야 할 다섯 가지:
  1. 공식·참고·제외 구분
  2. 사이즈 호환 근거
  3. 6항목 상태 배지
  4. 「도착원가 계산 안 됨 + 미확인 항목 이름」
  5. 「원본보다 싼 후보 0건」

## 6. 검증

| 축 | 결과 |
|---|---|
| 신규 테스트 | `kids-sprint6-persistence.test.ts` 17 passed · 관련 `kids-same-sourcing` 38 · `wu-141-review-save` 15 통과 |
| 변이 Y1~Y6 | 6종 전부 FAIL 로 잡힘 · 원본 복원 확인 |
| 격리 DB (PGlite) | 6/6 PASS |
| typecheck | admin 0 |
| 전체 회귀 | 실패 20파일 / 57건 — 기준선과 동일(신규 0 · 해소 0) · 통과 12,194 |
| build | `next build` EXIT=0 |

변이 목록:
- Y1 insert 폴백 제거
- Y2 폴백 판별에서 칸 이름 조건 제거
- Y3 POST 저장 사이즈 null
- Y4 GET 복원 사이즈 null
- Y5 저장행 사이즈 매핑 제거
- Y6 빈 배열 저장

## 7. 미해결

- migration 086 운영 적용: 별도 승인 필요.
- 086 이전에 저장된 행: 사이즈가 null이라 GET에서 참고 후보로 남는다. 소급 수정은 하지 않는다. 다시 분석하면 채워진다.
- 비용 판단 시점 스냅샷 보존 여부: CPO 판단 사안이다.
- 소싱 결과 화면 표시: 미구현, §5 참고.
- 실제 판매처 페이지에서 사이즈가 나오는지: 미측정(접근 환경 없음).
