# KIDS MI SPRINT 17 — 재고 근거 영속화 · 재진입 복원 (2026-12-19)

🔴 commit/push/merge/deploy 0 · Production DB 0 · **Migration 087 은 작성 + 격리 DB 검증까지**(운영 적용은 별도 승인) ·
새 네트워크 요청 0 · Production 미검증.

## 1. 데이터 구조
`candidate_reviews.stock_evidence jsonb`(migration 087) — 객체 하나:
```
{ schema: 1,
  latest:      가장 최근 확인 «시도»(실패 사유 포함)
  lastSuccess: 가장 최근 «응답을 읽은» 결과 · 없으면 null }
각 결과 = source(SHOPIFY_JS) · requestUrl · observedAt(수집 시각) · outcome(실패 사유) · httpStatus ·
         productState · variants[](변형별 상태·근거) · sizes[](사이즈별 상태 · 연결 방식)
```
- 분류에 쓰는 근거 = `lastSuccess ?? latest`. 최근 시도가 실패해도 이전 성공 근거로 판단하되 화면에 «이후 확인 실패»를 같이 적는다.
- 합치기는 **수집 시각** 기준(`combineStockRecords`): 교환·멱등. 늦게 끝난 오래된 실행이 최신 값을 덮지 않고, 같은 실행을 두 번 해도 값이 같다.
- 086 과 겹치지 않는다(`candidate_sizes` = 후보 페이지 사이즈 원문 · 이 칸 = 재고 근거). nullable · 기본값 없음 · **backfill 없음**(기존 행 null).
- CHECK: null 또는 `schema = 1` 인 객체만.

## 2. 저장 · 복원 경로
| 단계 | 동작 |
|---|---|
| POST `/check` | 저장된 레코드를 먼저 읽고 → 재고 확인(대상만) → 결과를 저장 레코드와 합쳐 분류 → `recordStockEvidence` 로 **이번에 확인한 후보만** 저장 |
| 저장 | 같은 스냅샷의 **기존 행만** update(`stock_evidence` 한 칸). 행이 없는 후보는 새로 만들지 않고 `noRow` 로 센다 · insert/upsert 0 |
| GET 재진입 | 저장된 행에서 복원(`toRow` → `toSavedCandidateRows` → MI). **요청 0 · 저장 0** · 화면에 「이전 분석에서 저장된 근거」와 저장 당시 수집 시각 |
| 087 미적용 DB | 조회 오류(칸 없음)면 재고 근거 저장만 건너뛴다(`NO_COLUMN`) · 다른 기능 영향 0 · 복원 시 필드 없음 = 재고 미확인 |

불변: 후보 `soldOut`(국내 집계 입력)을 덮지 않음 — 원가 평가용 **사본**의 빈 칸만 채움 · Identity · 국내 가격 집계 · 국내 등록부 경로는 재고 레코드를 읽지 않음(소스 계약) · `restoreSavedCandidates` 계약(B3-04) 유지.

## 3. 화면
- `data-origin` = `THIS_ANALYSIS`(이번 분석에서 확인) / `SAVED`(이전 분석에서 저장된 근거).
- 근거보다 나중 시도가 실패했으면: 「이후 확인 시도(시각)는 실패했습니다 — 사유 · 위 근거는 그보다 이전 값입니다.」
- 「현재 재고」·「구매 가능」 표현 0.

## 4. 격리 DB 검증(임시 PostgreSQL 16 · 검증 후 종료)
079 → 081 → 082 → 086 → 087 순서 적용.
| # | 확인 | 결과 |
|---|---|---|
| V1 | 087 적용 전 저장 시도 | `42703 column … does not exist` — 앱의 칸 없음 처리 조건과 일치 |
| V2 | 087 적용 · 재적용 | 성공 · 멱등 |
| V3 | 기존 행 | null 1/1(backfill 없음) |
| V4 | 유효 레코드 저장·조회 | 동일 · 086 `candidate_sizes` 보존 · 앱 파서가 그대로 읽음(테스트 ②) |
| V5 | 배열 | 거부 |
| V6 | schema 없는 객체 | 🔴 **1차 통과됨(결함)** — `->>` 가 NULL 이면 CHECK 가 통과한다. `coalesce(… , '') = '1'` 로 고쳐 재적용 → 거부 |
| V6b | schema 2 | 거부 |
| V7 | null | 허용 |

## 5. 네트워크
SPRINT 16 의 3건(cissywears · tinyapple · bobochoses, 2026-12-19T05:22:54Z) **3/3 `NETWORK_ERROR`** 를 그대로 기록한다. 이번 스프린트에서 새 요청 0 · 재시도 0 · 환경 변경 0 · 정책 우회 0. ⟹ 실제 재고 확인 결과는 여전히 **0건**이고 저장·복원은 fixture 와 격리 DB 로만 검증됐다.

## 6. 한계(Known Unknowns)
- 저장은 **스냅샷 범위의 기존 행이 있을 때만** 된다. 행이 없는 후보(예: 사람 확정 SAME 재투입 후보 중 그 스냅샷 행이 없는 경우)는 `noRow` 로 로그만 남는다. 운영에서 그 비율은 Production DB 없이 **측정 불가**.
- 운영 DB 에 087 이 적용되기 전까지 운영 동작은 SPRINT 16 과 같다(저장 건너뜀 · 재진입 시 재고 미확인).

## 7. 검증
- 신규 테스트 34(영속화 30 · 화면 4): 합치기 순서·멱등·실패 후 성공 보존 · 파서 정상/이상 7종 · 출처 구분 · 기존 행만 update · 행 없음 · 087 미적용 · 중복 저장 · 오래된 실행 · 복원 사슬 · GET 무요청 · 경계 소스 계약 · migration 계약.
- 기존 계약 갱신 1파일(`kids-sprint16-shopify-stock.test.ts` ⑦ — 코드 문자열 변경 반영 · 강도 유지).
- 🔴 기존 계약 `ux04-b3-restore` B3-04(`savedCandidateRows ?? []` 금지)가 FAIL — 계약을 풀지 않고 표현을 `savedCandidateRows?.flatMap(…) ?? []` 로 바꿨다.
- 변이 8종(오래된 값 선택 · 실패도 lastSuccess · 저장 시 합치지 않음 · 다른 칸 쓰기 · 복원분 재저장 · 출처 항상 이번 분석 · 이후 실패 숨김 · 파서 schema 무시) 전부 FAIL → 바이트 복구.
- 전체 회귀 실패 집합이 기준선과 동일(20 파일 / 57 테스트 · 파일 목록 diff 0) · 통과 12,284 → 12,318 · typecheck admin 0 · crawler 5(기준선) · `next build` EXIT 0.
- 미커밋 58 → 62(신규: 087 migration · 테스트 2 · 이 문서. 수정된 파일은 기존 58에 포함).
