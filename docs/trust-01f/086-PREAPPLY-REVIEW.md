# 086 `price_confirmations` — 적용 전 검토서 (TRUST-01F 마감 스프린트 F)

> 🔴 **이 문서는 적용 승인 요청 자료다. 086 은 운영 DB 에 적용되지 않았다.**
> 적용·Merge·Production 배포는 CEO/CPO 별도 승인 전 진행하지 않는다.
> 작성 2026-12-15 · 대상 파일 `packages/database/prisma/migrations_manual/086_price_confirmations.sql`
> (🔴 `docs/trust-01f/086_price_confirmations.DRAFT.sql` 은 **초기 초안 보존본** 이고 적용 대상이 아니다 — 선택 방식 칸이 없다)

---

## 1. SQL 변경 사항 (직전 검토본 `26e281e` 대비)

마감 스프린트에서 바뀐 것은 **CPO ① 가격 선택 방식** 하나다.

| 위치 | 변경 |
|---|---|
| 칸 | `price_selection_method text not null check (in ('MANUAL_ENTERED','RECOMMENDED_APPLIED'))` 추가 |
| 제약 | `pc_recommended_applied_equals_a` — RECOMMENDED_APPLIED 면 `server_recommended_price is not null and confirmed_price = server_recommended_price` |
| 함수 | `confirm_price(...)` 마지막 인자 `p_selection_method text` 추가 · `PC_SELECTION_METHOD_INVALID`(누락/허용 외) · `PC_SELECTION_METHOD_INCONSISTENT`(권장가 적용인데 A 없음 또는 금액 ≠ A) |
| 권한 | revoke/grant 시그니처를 `...,uuid[],text)` 로 맞췄다 |
| 롤백 초안 | drop 시그니처를 같은 꼴로 맞췄다 |

🔴 `FieldSource` 는 바꾸지 않았다(CPO ①). 선택 방식은 **확정 기록의 감사 칸** 이고 화면의 「적용」 버튼은 입력칸만 채운다.

## 2. 테이블 구조

- `price_confirmations` 1개 테이블 · FK 없음(append-only 를 깨는 cascade 를 피하려고 의도적으로 둠)
- 인덱스 2: `price_confirmations_one_active`(부분 유니크 — `(snapshot_id, scope, coalesce(channel,''))` 에서 ACTIVE 1건) · `price_confirmations_snapshot_idx`
- 트리거 2: 행 트리거 `price_confirmations_append_only`(UPDATE 는 ACTIVE → SUPERSEDED/INVALIDATED 1회 · validity 세 칸만 · DELETE 금지) · 문장 트리거 `price_confirmations_no_truncate`
- 함수 4: `confirm_price` · `invalidate_price_confirmation`(둘 다 `security definer`, `search_path = public`) · 트리거 함수 2
- 주요 제약: KRW 고정 · 원가 미확정이면 사유 필수 · **원가 미확정인데 확정가 = A 금지**(`pc_unresolved_not_equal_a`) · 권장가 적용 = A 일치 · 무효화 모양

## 3. RLS·권한

```
RLS enable
revoke all on table   from public, anon, authenticated, service_role
grant select on table to service_role                 ← 읽기만
revoke execute on 두 RPC from public, anon, authenticated
grant  execute on 두 RPC to service_role
```

🟢 운영 Supabase 의 기본 권한(anon·authenticated 에 테이블 전권 + TRUNCATE)을 재현한 PGlite 에서 검증했다 — `docs/trust-01f/pg-verify.mjs` **38/38 PASS**
(anon/authenticated 의 select·insert·RPC 거부 · service_role 직접 insert 거부 · RPC 로만 생성 · 선택 방식 3종 거부 · TRUNCATE/DELETE/UPDATE 거부 · 롤백 후 잔존 객체 0).

## 4. service-role 전용 쓰기 — 실제 호출부 전수

| 호출부 | 동작 |
|---|---|
| `apps/admin/src/app/api/snapshots/[id]/price-confirmation/route.ts` POST | `supabase.rpc("confirm_price", …)` — **유일한 쓰기 경로** |
| `apps/admin/src/lib/registration/price-confirmation-server.ts` | `.from("price_confirmations").select(...)` — ACTIVE 1건 읽기(등록 게이트 · 확정 화면 GET) |

`grep` 전수: 그 외 `apps/admin/src` 에서 테이블·RPC 를 부르는 코드 0(주석 1줄 제외). 서버는 `getSupabaseAdmin()`(service_role) 만 쓴다.

## 5. 연결 API·테이블

- 쓰는 API: `POST /api/snapshots/[id]/price-confirmation`
- 읽는 API/경로: `GET` 같은 route · 등록 게이트 `checkRegistrationPriceGate` — 스마트스토어 POST/PUT · 쿠팡 POST · **쿠팡 UPDATE(가격이 실린 PUT)** · 롯데ON 등록
- 함께 읽는 테이블: `product_snapshots`(소유권·상품) · 가격 관측(원가 판정 owner `resolveOriginCostStatus`) — 둘 다 **읽기만**

## 6. 적용 전 동작 (지금 Preview 와 같은 상태)

테이블이 없으므로 ACTIVE 조회가 실패한다 → 게이트는 **fail-closed**.

| 대상 | 결과 |
|---|---|
| 원가 **확인됨**(VERIFIED) 상품 | 🟢 영향 없음 — 확정 기록을 조회하지 않고 통과(기존 등록 그대로) |
| 원가 **미확정**(UNRESOLVED) 상품 · 게이트 경로 전부 | 🔴 `CONFIRMATION_LOOKUP_FAILED` 로 차단 |
| 확정 화면 GET · UNRESOLVED | 503 `CONFIRMATION_LOOKUP_FAILED` |
| 확정 화면 GET · VERIFIED | 200 · `activeConfirmation: null` · `confirmationLookupFailed: true`(화면은 기존대로 보인다) |
| 확정 POST | RPC 부재로 실패 → 503 |
| 쿠팡 UPDATE 중 가격이 실리지 않는 PUT | 🟢 `NO_PRICE_IN_PAYLOAD` — 조회 없이 통과 |

🔴 즉 **이 브랜치가 086 없이 배포되면 원가 미확정 상품은 등록·수정이 모두 막힌다.** 배포 순서는 반드시 「086 적용 → 코드 배포」다.

## 7. 적용 후 동작

- 원가 미확정 상품: 셀러가 확정 화면에서 금액·옵션가를 확인하고 확정 → 그 ACTIVE 기록과 **실제 전송 payload** 의 기본가·옵션가가 같을 때만 등록
- 다음이 바뀌면 재확정이 필요하다(CPO ④ · 같은 금액이어도 자동 승인하지 않는다): 기본가 · 옵션가 · 옵션 구조(대응 불가) · **환율 근거(출처 또는 관련 통화 환율)**
- 스마트스토어/쿠팡 비상 고정 환율: 확정·등록 계산은 허용(CPO ③), `fx_snapshot.emergency = true` 로 기록되고 화면에 표시
- 롯데ON: 서버 환율(frankfurter/last_known)만 · 비상표 금지 · 반올림 단위는 셀러 프로필 · 실패 시 503(fail-closed)

## 8. 차단 경로 (게이트가 막는 코드)

`SNAPSHOT_REQUIRED` · `SNAPSHOT_NOT_FOUND` · `COST_LOOKUP_FAILED` · `CONFIRMATION_LOOKUP_FAILED` · `CONFIRMATION_REQUIRED` · `CONFIRMED_PRICE_MISMATCH` · `OPTION_STRUCTURE_MISMATCH` · `OPTION_PRICE_MISMATCH` · `OUTGOING_PRICE_UNREADABLE` · `FX_BASIS_CHANGED` · `FX_BASIS_UNVERIFIABLE`

## 9. 롤백

`docs/trust-01f/086_price_confirmations.ROLLBACK.DRAFT.sql`
- 확정 기록이 **0행** 일 때만 drop 그대로 실행
- 행이 있으면 drop 하지 않고 `alter table price_confirmations rename to price_confirmations_rolled_back_<날짜>` 로 보존
- 🔴 롤백 후에도 코드가 남아 있으면 §6 상태(원가 미확정 상품 차단)로 돌아간다 ⟹ 코드 롤백과 **같이** 판단
- 권고: 적용은 명시적 트랜잭션(`begin; … commit;`) 한 번으로

## 10. 기존 데이터 영향

- 🟢 **기존 테이블·행 변경 0** — 새 테이블과 함수만 만든다
- 🔴 **과거 확정 기록을 만들지 않는다** · 기존 상품의 가격·`FieldSource` 를 소급 변경하지 않는다 · 기존 데이터의 선택 방식을 추정해 기록하지 않는다
- 적용 직후 테이블은 **0행** 이다 ⟹ 원가 미확정 상품은 셀러가 새로 확정하기 전까지 `CONFIRMATION_REQUIRED` 로 막힌다

## 11. 원가 미확정 379 — 사유별 분해

🔴 출처: `docs/trust-01f/cost-reclassification-379.csv` (**2026-12-14 읽기 전용 덤프**). 현재 운영 값이 아니라 그 시점 값이다 — 적용 직전 같은 스크립트(`reclassify-readonly-query.cjs`)로 다시 세어야 한다.

| 사유 | 합계 | 작업중(IN_PROGRESS) | 등록됨(REGISTERED) |
|---|---:|---:|---:|
| 원본 관측 없음 (`NO_OBSERVATION`) | 105 | 100 | 5 |
| 최신 품절 (`LATEST_SOLD_OUT`) | 160 | 157 | 3 |
| 원본가 미확인 (`SOURCE_PRICE_NOT_VERIFIED`) | 114 | 110 | 4 |
| DB 조회 오류 (`LOOKUP_FAILED`) | 0 | 0 | 0 |
| 기타 | 0 | 0 | 0 |
| **합계** | **379** | **367** | **12** |

- 🔴 DB 조회 오류 0 은 **덤프 시점에 조회가 성공했다** 는 뜻이다. 운영 중 조회가 실패하면 그 순간 `COST_LOOKUP_FAILED` 로 차단된다(0 으로 가정하지 않는다).
- 등록됨 12건은 086 적용 후에도 **확정 전에는 수정(PUT/UPDATE)이 막힌다**. 쿠팡 UPDATE 는 가격이 실리지 않는 PUT 일 때만 통과한다.
- 같은 덤프의 참고값: 상품 가격 출처 — 없음 312 · USER_EDITED 67 / 채널가 보유 smartstore 5 / 스마트스토어 등록가 출처 — SYSTEM_SUGGESTED 294 · SELLER_OVERRIDE 72 · UNRESOLVED 13

## 12. 승인 요청 항목

1. 086 운영 적용(트랜잭션 1회) — CEO/CPO
2. 적용 직전 379 재집계 — CTO(읽기 전용)
3. 적용 확인 후 Merge·Production 배포 — CEO/CPO
