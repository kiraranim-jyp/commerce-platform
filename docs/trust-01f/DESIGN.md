# TRUST-01F — 원가 미확인 상품의 가격 확정·등록 통제 설계 (구현 전)

> 상태: **설계만** 있다. migration 은 적용하지 않았고, 서버 코드와 등록 route 도 바꾸지 않았다.
> CPO 결정(2026-12-15): 방안 B + 서버 재조회 · 신규 테이블 · 미확인일 때 확정가 = A 이면 거부 ·
> 관측 없음 105개와 최신 관측 품절 160개도 미확인으로 분류 · A 입력값 불일치는 별도 P0 과제.

## 1. 원가 판정 — 단일 owner

최종 정책: **실제 최신 원가 관측으로 검증되지 않은 상품은 모두 `UNRESOLVED`.**
정적 스냅샷 가격으로 `VERIFIED` 를 만드는 경로는 두지 않는다.

| 상황 | reason |
|---|---|
| 원본 관측 0건 | `NO_OBSERVATION` |
| 최신 원가 행이 품절 | `LATEST_SOLD_OUT` |
| 최신 확인 묶음에 검증된 원본가 없음 | `SOURCE_PRICE_NOT_VERIFIED` |
| 최신 원가 행에 가격 없음 | `LATEST_NO_PRICE` |
| 원가 근거 행 없음(MARKET_PROBE/KR_MARKET 만 있음) | `NO_COST_BASIS_ROW` |
| 관측 DB 조회 오류 | `LOOKUP_FAILED` |
| 그 외(최신 행 판매중 + 가격 있음) | `VERIFIED` |

- owner: `price-observations.ts` 의 순수 함수 `resolveOriginCostStatus(records, { lookupFailed })` 한 개.
  - 반환값: `{ status, reason, costSource, evidenceObservationIds }`
- 이 owner 를 쓰는 곳(셋 다 같은 함수):
  - MI `market-intelligence.ts` — `costSource`·`canComputeCost`·`costUnresolvedReason`
  - 대시보드 `compute-readiness.ts` — 🔴 지금은 품절 관측가도 원가로 쓴다. 두 번째 owner 다.
  - 등록 서버와 확정 API
- 화면 A 게이트(PR #25 1단계)는 MI 응답의 reason/cost 를 읽으므로 따로 고칠 필요가 없다.
- `getPriceHistory` 는 지금 조회 오류와 Supabase 미설정을 모두 `[]` 로 돌려준다(`price-observations.ts:440`).
  그 결과 오류가 나면 "관측 없음 → 정적 가격 → 확인됨"이 되어 fail-open 이다.
  - 바꿀 내용: 오류를 구분하는 변형(`getPriceHistoryResult → {ok, records}`)을 추가한다.
  - 기존 `getPriceHistory` 시그니처는 유지한다.
- 품절군의 원본 관측 이력은 추세 표시에 남긴다. 원가로만 쓰지 않는다.

## 2. 재분류 결과 (읽기 전용 · 2026-12-14 22:50 UTC)

| | 수 |
|---|---|
| VERIFIED(최신 관측 사용) | 306 |
| 기존 미확인 `SOURCE_PRICE_NOT_VERIFIED` | 114 |
| 신규 `NO_OBSERVATION` | 105 |
| 신규 `LATEST_SOLD_OUT` | 160 |
| **미확인 합계** | **379 / 685** |

- 상품별 목록: `cost-reclassification-379.csv`
- 재현 스크립트(MI 규칙 복제): `reclassify-readonly-query.cjs`, `reclassify-classify.cjs`
- 같은 시각의 행 묶음 안에서 값이 엇갈려 분류가 갈리는 경우: 0건

## 3. 가격 확정 기록 — `086_price_confirmations` (초안)

- 파일: `086_price_confirmations.DRAFT.sql`, `086_price_confirmations.ROLLBACK.DRAFT.sql`
- 번호 085 는 `origin/fix/d16b-sibling-keys` 가 이미 쓴다.
- 구조:
  - append-only. 트리거가 강제한다.
    - 변경은 `ACTIVE → SUPERSEDED/INVALIDATED` 1회만 허용하고, 바뀌는 칸은 그 세 개뿐이다.
    - DELETE 금지.
  - 스냅샷 FK 를 두지 않는다. cascade 나 set null 이 행을 바꾸기 때문이다.
  - `(snapshot, scope, channel)` 마다 ACTIVE 는 1건. 부분 유니크 인덱스로 강제한다.
  - 확정은 `confirm_price()` RPC 하나로만 한다. 이 함수가 advisory lock → 이전 행 SUPERSEDED → insert 를 한 트랜잭션에서 실행한다.
  - 미확인 + 확정가 = 서버 A 는 함수 검사와 테이블 제약 두 겹으로 거부한다.
  - 권한:
    - RLS 를 켠다.
    - anon·authenticated 는 아무것도 못 한다. select 도 함수 실행도 막는다.
    - service_role 은 select 와 함수 실행만 한다. 직접 insert/update/delete 는 금지한다.
- PGlite 검증(`pg-verify.mjs`): **27/27 PASS**
  - 보호장치 변이 7종 전부 검출: 트리거 제거 · ACTIVE 유일 인덱스 제거 · A 동일 거부 제거 · 직접 쓰기 권한 부여 · 함수 공개 · 재확정 시 이전 행 미종료 · 무효화 사유 강제 제거
  - 롤백 후 재적용(멱등)도 통과
  - 한계: PGlite 는 PG19 이고, Supabase 의 실제 역할 설정(BYPASSRLS 등)과 기본 권한은 운영 적용 전에 다시 확인해야 한다.

## 4. 확정 API — `POST /api/snapshots/[id]/price-confirmation`

- 클라이언트가 보내는 값: `price`, `currency`, `scope`, `channel`, `acknowledgeCostUnresolved`
- 서버가 정하는 값: 소유권(`id + workspace_id`), user/actor/impersonated, 원가 상태(owner), 근거 관측 id, A, 옵션가, 시각
  - A 계산 입력: DB 스냅샷 + 서버 환율 `fetchLiveExchangeRates` + 셀러 프로필의 반올림 단위
- 클라이언트가 보낸 `costVerified`·`costUnresolvedReason`·`serverRecommendedPrice` 는 읽지 않는다.

## 5. 등록 게이트(세 route 공통 모듈)

1. `snapshotId` 필수.
2. 스냅샷을 DB 에서 로드하고 소유권을 확인한다.
3. owner 로 원가를 판정한다.
4. `VERIFIED` 이면 기존 동작.
5. `UNRESOLVED` 이면:
   - 실제 적용 범위(채널 가격이 있으면 CHANNEL, 없으면 PRODUCT. 롯데ON 은 항상 PRODUCT)의 ACTIVE 확정이 있어야 한다.
   - 보내려는 기본가와 옵션가가 확정 기록과 정확히 같아야 한다.
   - 다르면 409.
6. 레거시 `USER_EDITED` 는 확정으로 인정하지 않는다.

옵션가:
- 쿠팡 `computeVariantFinalPriceKrw` — 서버 환율 사용
- 스마트스토어 `optionCombinations` 차액 — 서버 환율 사용
- 롯데ON `itmLst[].slPrc` 절대가 — 🔴 지금은 클라이언트가 보낸 `body.liveRates` 와 `roundingUnit` 을 쓴다.
  `payload-preview` route 도 같다. CPO 결정에 따라 **둘 다** 서버 환율과 셀러 프로필 반올림 단위로 바꾼다.
  미리보기와 등록이 같은 값을 내야 하기 때문이다.

## 6. 별도 P0 (이번 범위 아님)

원가가 확인돼도 A 는 MI 원가(최신 관측)가 아니라 정적 `product.price` 로 계산된다(`resolveListingPrice`).
