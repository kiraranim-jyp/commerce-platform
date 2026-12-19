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
