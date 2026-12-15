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

## 7. 운영 Supabase 권한 실측 (읽기 전용 · 2026-12-15 · `prod-permission-readonly-check.cjs`)

| 항목 | 값 | 설계에 주는 의미 |
|---|---|---|
| 서버 버전 | PostgreSQL 17.6 | PGlite 검증과 버전이 다르다. 문법·권한 의미는 같은 계열 |
| migration 실행 역할 | `postgres` (superuser 아님 · BYPASSRLS · service_role/anon/authenticated 의 멤버) | 테이블·함수 소유자가 된다. 🔴 소유자는 `ALTER TABLE … DISABLE TRIGGER` 로 트리거를 끌 수 있다(DB 관리자 잔여 위험 · 앱 역할은 불가) |
| `service_role` | BYPASSRLS = true | RLS 정책이 아니라 **테이블 권한(GRANT)** 이 실제 경계다 ⟹ 초안은 직접 쓰기 권한을 회수하고 함수만 열어 둔다 |
| 기본 권한(public · 테이블) | anon · authenticated · service_role 에 `arwdDxtm`(INSERT·UPDATE·DELETE·**TRUNCATE** 포함) 자동 부여 | 🔴 `revoke all … from public, anon, authenticated, service_role` 이 **필수** 다(M10 이 검출) |
| 기본 권한(public · 함수) | anon · authenticated · service_role 에 EXECUTE 자동 부여 | 🔴 `revoke all on function … from public, anon, authenticated` 가 필수다(M5). 안 하면 PostgREST RPC 로 노출된다 |
| TRUNCATE | 행 트리거를 거치지 않는다 | 🔴 문장 트리거 `price_confirmations_no_truncate` 를 추가했다(M8) |
| 기존 SECURITY DEFINER 함수 | public 스키마 0개 | 086 이 첫 사례다. `set search_path = public` 고정 |
| `price_confirmations` | 없음 | 이름 충돌 없음 |
| `gen_random_uuid` | 사용 가능(pgcrypto 1.3 · PG13+ 내장) | — |

PGlite 하니스(`pg-verify.mjs`)는 위의 기본 권한을 **그대로 재현한 뒤** 초안을 적용한다.
- 검증 32/32 통과
- 보호장치 변이 10종 결과는 §8 에 적는다

## 8. 다음 세션 착수점 (STEP 4~7)

**완료된 것**
- STEP 1: 등록 호출부는 세 채널 모두 `snapshotId ?? undefined` 로 보낸다(스마트스토어·쿠팡은 executor 경유) ⟹ 저장 전 상품은 필수화 이후 막힌다.
- STEP 2: 원가 판정 owner 구현·배선(MI · compute-readiness · 화면 타입) + 계약 `trust-01f-origin-cost-owner.test.ts`.
- STEP 3: 운영 권한 실측(§7) + 초안 보강(TRUNCATE 차단 · 소유권 검사 · 기본 권한 회수).

**남은 순서**
1. `packages/database/prisma/migrations_manual/086_price_confirmations.sql` 로 초안을 옮긴다. 🔴 **운영 적용 금지**(CPO 승인 대기).
2. 확정 API `POST /api/snapshots/[id]/price-confirmation`.
   - `requireUser` → 스냅샷 로드(`id + workspace_id`) → `getPriceHistoryResult` + `resolveOriginCostStatus`
   - 서버 A 계산: `resolveListingPrice(override 없음, DB 스냅샷, fetchLiveExchangeRates, 셀러 프로필 반올림)`
   - 옵션가는 `computeVariantFinalPriceKrw` 로 서버가 계산한다.
   - 마지막에 `rpc("confirm_price")`.
3. 등록 게이트 공통 모듈(예: `lib/registration/price-gate.ts`) → 세 route 에 적용.
   - `snapshotId` 필수.
   - UNRESOLVED 면 ACTIVE 확정의 범위·기본가·옵션가가 payload 와 정확히 같아야 한다.
   - 스마트스토어 PUT 포함.
4. 롯데ON `register` + `payload-preview` 둘 다 `body.liveRates` / `body.roundingUnit` 를 버리고 서버 환율과 셀러 프로필 반올림 단위를 쓴다.
5. 화면.
   - 확정 절차: 경고 확인, 옵션가 목록, A 와 같은 금액 거부 안내.
   - 「적용」 버튼은 `RECOMMENDED_APPLIED` 출처(감사용).
6. 테스트·변이(CPO 목록) → 전체 회귀(`node scripts/regression-safe.mjs`) → typecheck → build → Preview → CPO 에 Merge·migration 적용 순서를 보고한다.

## 9. CPO 확인 요청 — 6개 사유 차이 (2026-12-15)

이전 분류(기존 미확인 114 / 관측 없음 105)와 이번 CONTROL(108 / 111)이 6개 다르다. 그 6개를 상품 단위로 특정했다:

| snapshot | 상태 | 원본 관측 | 정적 가격 | 원본 URL |
|---|---|---|---|---|
| 337e7da5-9cf1-4ac7-afc2-f93238356d60 | 작업 중 | 0건 | KRW | junioredition.com/**en-kr**/…/jody-t… |
| 8688c329-2ca5-4745-b4f4-8571dd67bcee | 작업 중 | 0건 | KRW | junioredition.com/**en-kr**/…/stamp-bloom-all-over-… |
| 4e663d39-aba2-4c04-8608-4cab01f1bb98 | 작업 중 | 0건 | KRW | 같은 상품 |
| 6d27405c-8da6-4930-a305-8ec6fa4d0357 | 작업 중 | 0건 | KRW | 같은 상품 |
| bd0640a2-709e-4dbc-b6bd-e1ba44519f19 | 작업 중 | 0건 | KRW | 같은 상품 |
| 3facf915-ac74-472f-8feb-663b307c795c | 작업 중 | 0건 | KRW | 같은 상품 |

- 원인: 예전 MI 규칙 MI-ORIGIN-KRW-LEGACY ②(「관측 0건 + `/xx-kr/` KRW 정적가 ⟹ 원가 미확정」)이 이 6개를 `SOURCE_PRICE_NOT_VERIFIED` 로 표시했다.
- 새 owner 는 관측이 0건이므로 `NO_OBSERVATION` 으로 표시한다.
- 조회 시점·스크립트 차이가 **아니다**. 두 분류 모두 같은 덤프(2026-12-14 22:50 UTC)에서 나왔고 판정 결과(UNRESOLVED)도 같다.
- **새 분류가 사실에 맞다** — 원본가를 «확인하려다 실패한» 기록이 없고 확인 자체가 없었다.
  화면 문구는 「저장된 상품 가격은 원가로 쓰지 않습니다」가 된다(승인 문구).

## 10. 진행 상태 (2026-12-15 갱신)

- STEP 4 완료:
  - `migrations_manual/086_price_confirmations.sql` — 🔴 운영 미적용. PGlite 32/32.
  - `lib/registration/price-confirmation.ts` — 순수 판정. 옵션은 `variantId` + 정규화한 옵션 값으로 비교하고 순서는 무시한다.
  - `price-confirmation-server.ts` — 조회는 fail-closed.
  - `POST /api/snapshots/[id]/price-confirmation`.
  - 계약 `lib/registration/__tests__/trust-01f-price-confirmation.test.ts` 30건.
- 🔴 순서 주의:
  - 등록 게이트(STEP 5)를 배포하면 086 이 없는 DB 에서는 확정 조회가 실패한다.
  - 그 결과 원가 미확인 상품 379개의 등록이 **전부** 막힌다(fail-closed).
  - ⟹ **migration 적용 → Merge** 순서를 지킨다.
- 남은 것 — STEP 5~7:
  1. 세 route 에 `checkRegistrationPriceGate` 연결.
     - 입력은 **실제 payload 에서 꺼낸** 기본가와 옵션별 가격이다. 클라이언트가 보낸 listing 값이 아니다.
     - 스마트스토어: `optionCombinations` 는 차액이므로 기본가 + 차액으로 옵션 절대가를 만든다.
     - 쿠팡: `items[].salePrice` ↔ variant id. 옵션별 item 이 어떤 variant 에서 나왔는지 매핑해야 한다.
     - 롯데ON: `itmLst[].slPrc` ↔ variant id.
     - 스마트스토어 PUT 포함.
  2. 롯데ON `register` + `payload-preview` → 서버 환율 + 셀러 프로필 반올림 단위.
  3. 화면 확정 절차.
     - 경고 확인 → 확정 API 호출 → 성공한 가격만 `priceOverrideKrw`/채널 가격에 반영 → 스냅샷 저장.
     - 「적용」 버튼은 `RECOMMENDED_APPLIED` 출처(감사용).
  4. 변이, 전체 회귀, typecheck, build, Preview.
