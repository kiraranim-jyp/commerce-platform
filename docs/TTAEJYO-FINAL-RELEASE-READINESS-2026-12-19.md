# TTAEJYO FINAL LONG SPRINT — 출시 준비 · 승인 요청 일괄 (2026-12-19)

🔴 이 문서는 «운영에 영향을 주는 실행» 을 하나도 하지 않은 상태의 기록이다 —
commit · push · merge · deploy · Production DB · migration 적용 · 외부 계정 등록 **전부 0**.

## 1. 지금 Production 과 개발 상태의 차이
| 구분 | 상태 |
|---|---|
| Production(`origin/main`) | 2026-12-14 PR #24 병합본 |
| 이 브랜치(push 완료) | main 대비 **커밋 39개** 앞섬 — CORE SPRINT 3(4-D·4-E·4-F·4-G·085 코드) · MI-RW-01 · KIDS MI 0~3 · C14 |
| 미커밋(작업트리) | **64개**(수정 15 · 신규 49) — KIDS SPRINT 4~17 + FINAL |
| Commerce 등록 코드(쿠팡·스마트스토어·롯데ON·등록) | main 대비 변경 **0** · 미커밋 변경 **0** ⟹ 등록 흐름 회귀 경로 없음 |

⟹ 🔴 **셀러가 이번 기능을 쓰려면 «커밋 → main 병합(= Vercel Production 배포)» 이 반드시 필요하다.**

## 2. DB migration — 순서 · 영향 · 되돌리기
| # | 내용 | 적용 전 배포 시 | 기존 데이터 | 되돌리기 |
|---|---|---|---|---|
| 085 | `domestic_product_links.aggregation_basis` check 에 `AXIS_SCORE` 허용 | 안전 — 막히면 그 칸만 null 로 재시도(085 이전 동작) | 변경 0 · backfill 0 | `docs/core-sprint-3/MIGRATION-085-ROLLBACK.sql`(AXIS_SCORE 행이 있으면 스스로 중단) |
| 086 | `candidate_reviews.candidate_sizes jsonb` | 안전 — 칸 없음 오류면 그 칸만 빼고 재시도 · 복원 사이즈 null | 변경 0 · null | `alter table candidate_reviews drop column if exists candidate_sizes;`(그 칸 값만 사라진다) |
| 087 | `candidate_reviews.stock_evidence jsonb` + `schema 1 객체` check | 안전 — 칸 없음이면 재고 근거 저장만 건너뜀 · 재진입 시 재고 미확인 | 변경 0 · null | `alter table candidate_reviews drop constraint if exists candidate_reviews_stock_evidence_is_object; alter table candidate_reviews drop column if exists stock_evidence;` |

- 의존 순서: 079 → 081 → 082 → 086 → 087(같은 표) · 085 는 독립(084 뒤). 083·084 는 이미 main 에 있다.
- 검증: 085 = PostgreSQL 17.6 격리 · 086/087 = PostgreSQL 16 격리(V1~V7 · 087 의 CHECK NULL 결함을 격리 검증에서 찾아 수정).
- 권장 실행 순서: **배포 → 정상 확인 → 085 → 086 → 087**(셋 다 «배포 먼저» 가 안전하도록 만들어져 있다). 적용 전 `candidate_reviews` · `domestic_product_links` 백업(`pg_dump -t`).

## 3. 출시 차단 요소(전부 «승인» 사안 · 개발 차단 0)
1. 미커밋 64개 커밋 + 브랜치 → main 병합(= Production 배포) 승인
2. migration 085 · 086 · 087 Production 적용 승인(배포 뒤)
3. 판매처 재고 확인(`.js`)의 실제 네트워크 — 이 개발 세션에서는 3/3 차단(Production 서버에는 이 세션의 프록시가 없다 · **Production 에서 처음 실측된다**)
4. 실제 외부 상품 등록 — 계정 권한 + CEO 승인(이번 출시분은 등록 코드를 바꾸지 않았다)

## 4. 출시 뒤 첫 확인(CEO 화면 1회)
`/pipeline → 해외 동일상품이 있는 아동의류 상품 → 새 분석`
- 국내 가격: 브랜드+품번 근거 판매처만 집계(상품명만 일치는 집계 제외 표시)
- 해외 원가 검토: 공식 / 참고 / 제외 분류 · 재고 근거(판매중 확인 · 수집 시각 · 출처) · 관세·부가세·수수료 「미확인」(0원 아님)
- 다시 열기: 같은 분류 + 「이전 분석에서 저장된 근거」(087 적용 뒤)
- 🔴 FAIL 기준: 미확인 비용이 0원으로 보임 · 품절 후보가 공식 후보 · 「현재 재고」 표현 · 다른 상품이 국내 최저가


---

# FINAL CLOSEOUT 결과 (2026-12-19 갱신)

## 5. Production 배포 — 완료
| 항목 | 값 |
|---|---|
| PR | kiraranim-jyp/commerce-platform#26 (Vercel Preview 빌드 success 확인 후 병합) |
| main 병합 커밋 | `76597b1e` (merge commit · 기능 커밋 `4bf8132c` `8c2ebd47` `22b4f5f1` `9a4fad15` `f8a17838`) |
| Production 배포 | success — GitHub deployment `8684820900` · Vercel `ErckCMzYWV2Qb2VVTqhkcU4Paw7o` |
| 공개 경로 | `/` 200 · `/login` 200 · `/pipeline`·`/today` 307→로그인 · `/api/*` 401(인증 미들웨어 — 라우트 존재 증거로 쓰지 않음) |
| 새 코드 반영 증거 | 이번 빌드 청크 `33j-kj3s4mu2g.js` 를 Production 이 200 으로 내보내고 그 안에 SPRINT 17 문구 「이전 분석에서 저장된 근거」가 있다 |
| Vercel 앱 환경변수 | 기존 그대로 · 이번 작업에서 변경 0 |

## 6. Production 실사용 검증 — 상태
| 단계 | 상태 |
|---|---|
| A-1 접속·로그인 | 🟢 공개 경로 응답 · 🔴 로그인 후 **미검증**(CTO 에게 로그인 계정이 없다) |
| A-2 원상품 분석 ~ A-6 등록 준비 | 🔴 **Production 미검증** — 아래 §8 CEO 절차로 1회 확인 |
| 같은 흐름의 fixture 통합 검증 | 🟢 `final-e2e-trace` 6/6(운영 함수 그대로 · 실측 아님) |
| 판매처 재고 확인(`.js`) 실측 | 🔴 개발 세션은 3/3 차단 · Production 에서는 첫 분석 때 처음 실측된다 |

## 7. Migration — 실행 자료 완성 · 미적용
- `docs/final-closeout/RUNBOOK.md` — 사용자 PC 작업 폴더의 기존 `DATABASE_URL` 로 실행하는 절차(사전 점검 · 백업 · 085→086→087 · 단계별 검증 · rollback).
- 같은 SQL 을 격리 PostgreSQL 16 에서 전체 실행해 검증했다:
  - 사전 점검 기대값과 일치 · 적용 후 행 수 불변(backfill 0) · 재적용 멱등
  - 087 제약: 잘못된 값 3종 거부 · 유효 값 통과
  - 085 rollback: AXIS_SCORE 행이 있으면 스스로 중단 · 없으면 원상 복귀
  - 086·087 rollback: 해당 칸만 제거 · 행 유지
  - 🔴 검증 중 사후 점검 SQL 결함 1건을 찾아 고쳤다(제약 정의가 대문자 `COALESCE` 로 나와 소문자 검색이 실패 → `lower()`)
- Production DB 변경 **0** · 별도 승인 대기.

## 8. CEO 운영 절차 — Production 확인 1회(로그인 필요)
1. `https://ttaejyo.vercel.app/login` 로그인 → `/pipeline`.
2. 해외 동일상품이 있는 아동의류 상품 하나 → 「새 분석」.
3. 확인할 것
   - 국내 가격: 브랜드+품번 근거 판매처만 가격에 들어간다(상품명만 일치·보류 후보는 «제외» 로 표시).
   - 해외 원가 검토: 공식 / 참고 / 제외 · 관세·부가세·결제수수료·대행수수료가 「미확인」(0원이 아니다) · 도착원가 미확정이면 마진·순이익 숫자가 없다.
   - 재고: 「판매중 확인 / 품절 확인 / 재고 미확인」 중 하나 · 수집 시각 · 출처 · 「이번 분석에서 확인」.
   - 등록 준비: 채널 상태 표시(🔴 실제 등록 버튼은 누르지 않는다).
4. 새로고침 → 같은 분류가 다시 보이는지. (🔴 migration 087 적용 «전» 에는 재고 근거가 「재고 미확인」으로 돌아오는 것이 정상이다.)
5. FAIL 기준: 미확인 비용이 0원 · 품절이 공식 후보 · 「현재 재고/구매 가능」 표현 · 다른 상품이 국내 최저가 · 화면 오류.

## 9. 장애 대응
- 화면/분석 오류: Vercel 대시보드 → 배포 `ErckCMzYWV2Qb2VVTqhkcU4Paw7o` → Runtime Logs 확인.
- 기능 회귀가 확인되면: Vercel 에서 직전 Production 배포로 **Instant Rollback**(DB 변경이 없으므로 코드만 되돌리면 된다 · migration 적용 전이라 데이터 영향 0).
- migration 적용 후 문제: RUNBOOK §4 rollback(087 → 086 → 085 순 · 승인 후).

## 10. 남은 출시 차단 요소
1. 🔴 CEO Production 확인 1회(§8) — 로그인 후 흐름은 CTO 가 검증할 수 없다.
2. 🔴 Migration 085·086·087 적용 승인 + PC 작업 폴더에서 실행(RUNBOOK). 적용 전까지 재진입 시 사이즈·재고 근거 미복원.
3. 실제 외부 상품 등록 — 별도 CEO 승인.
