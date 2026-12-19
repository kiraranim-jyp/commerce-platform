# Migration 085 · 086 · 087 — Production 실행 절차서

🔴 **별도 CEO/CPO 승인 후에만** 실행한다. 이 문서 자체는 승인이 아니다.
🔴 실행 위치: **사용자 PC의 기존 작업 폴더**. 그 폴더의 git 제외 파일(`scripts/.env` 등)에 있는 기존 `DATABASE_URL`을 쓴다. `.env`를 새로 만들거나 복사하지 않는다.
🟢 이 SQL 묶음은 격리 PostgreSQL 16에서 전체 절차(사전 점검 → 적용 → 사후 점검 → 재적용 → rollback)를 실행해 검증했다(2026-12-19).

아래 명령은 bash 기준이다. PowerShell이면 `"$DATABASE_URL"`을 `$env:DATABASE_URL`로 바꾼다.

## 0. 사전 점검 (읽기 전용 · 변경 0)
```bash
psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f docs/final-closeout/00-precheck.sql
```
기대값: `axis_score_allowed = f` · 네 칸 모두 `f` · `axis_score_rows = 0`.
**행 수 세 개를 기록해 둔다.** 이 값이 다르면 멈추고 보고한다.

## 1. 백업 (대상 테이블 2개)
```bash
pg_dump "$DATABASE_URL" -t public.candidate_reviews -t public.domestic_product_links -Fc -f backup-085-087-$(date +%Y%m%d%H%M).dump
```
백업 파일이 0바이트가 아니어야 다음 단계로 간다. 복구는 `pg_restore`로 하되 **영향 범위를 먼저 보고한 뒤에만** 한다.

## 2. 적용 — 한 단계씩, 오류가 나면 다음으로 가지 않는다
| 단계 | 적용 | 바로 다음 검증(읽기 전용) | 기대값 |
|---|---|---|---|
| 085 | `psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f packages/database/prisma/migrations_manual/085_domestic_product_links_aggregation_basis_axis_score.sql` | `docs/final-closeout/10-postcheck-085.sql` | `axis_score_allowed = t` · `existing_five_kept = t` · 행 수 동일 |
| 086 | `… -f packages/database/prisma/migrations_manual/086_candidate_reviews_sizes.sql` | `11-postcheck-086.sql` | jsonb · nullable · 제약 있음 · `rows_with_sizes = 0` · 행 수 동일 |
| 087 | `… -f packages/database/prisma/migrations_manual/087_candidate_reviews_stock_evidence.sql` | `12-postcheck-087.sql` | jsonb · `schema_key_required = t` · `rows_with_stock = 0` · 행 수 동일 |

- 세 파일 모두 멱등이다. 다시 실행하면 변경 없이 NOTICE만 나온다.
- 086·087의 `constraint … does not exist, skipping` NOTICE는 정상이다.

## 3. 앱 확인 (적용 후)
- `/pipeline`에서 해외 동일상품이 있는 상품을 「새 분석」한다. 그다음 새로고침한다(재진입).
- 사이즈와 재고 근거가 「이전 분석에서 저장된 근거」로 복원되면 정상이다.
- 확인 SQL(읽기 전용): `select count(candidate_sizes), count(stock_evidence) from candidate_reviews;` → 분석 뒤에는 0보다 커진다.

## 4. 되돌리기 (자동 실행 금지 · 승인 후에만)
| 대상 | 파일 | 잃는 것 |
|---|---|---|
| 087 | `docs/final-closeout/92-rollback-087.sql` | `stock_evidence` 값(재고 근거). 앱은 「칸 없음」 폴백으로 동작 |
| 086 | `docs/final-closeout/91-rollback-086.sql` | `candidate_sizes` 값 |
| 085 | `docs/core-sprint-3/MIGRATION-085-ROLLBACK.sql` | 없음. **AXIS_SCORE 행이 있으면 스스로 중단한다**(격리 DB에서 확인) |

- 되돌리는 순서는 087 → 086 → 085다. 087과 086은 서로 독립이다.
- 087의 `latest`(최근 시도)와 `lastSuccess`(최근 성공)는 한 칸 안에 함께 있다. 그래서 087을 rollback하면 둘 다 사라진다.

## 5. 원샷 실행기 `run-closeout.mjs` (Windows PC · psql 불필요)
§0~§3을 그대로 코드로 옮긴 것이다. 새 SQL은 없다. 점검 SQL은 이 폴더의 파일을, migration은 `origin/main`의 `migrations_manual/085·086·087`을 git에서 읽어 그대로 보낸다. checkout·reset·stash를 하지 않는다.

```bash
git fetch origin main claude/admiring-cori-yqpd00
git show origin/claude/admiring-cori-yqpd00:docs/final-closeout/run-closeout.mjs > "$TMP/run-closeout.mjs"
npm i pg --prefix "$TMP/pgc"            # 저장소에 pg 가 없다 · 저장소 밖에 설치
export PG_CLIENT="$TMP/pgc/node_modules/pg"
node "$TMP/run-closeout.mjs" precheck    # 읽기 전용 · 대상 DB·행 수·적용 상태 출력
node "$TMP/run-closeout.mjs" apply       # 사전 점검 → JSONL 백업 → 085 → 086 → 087 → 단계별·전체 검증
# (CEO: /pipeline 새 분석 → 이탈 → 재진입 1회)
node "$TMP/run-closeout.mjs" verify-save [--origin-code <품번>]   # 읽기 전용 저장 확인
```
- 저장소 루트에서 실행한다. 연결 문자열은 기존 파일(`packages/database/.env` · `scripts/.env` · `apps/admin/.env.local` · `.env` 순, `DIRECT_URL` 우선)에서 읽고 출력하지 않는다. 다른 파일이면 `--env-file`을 준다.
- 이미 적용된 migration은 SKIP한다. 어느 단계든 실패하면 그 자리에서 멈춘다(각 migration 파일은 begin/commit 한 묶음이라 실패 시 그 파일의 변경은 남지 않는다).
- 백업·보고서는 저장소 밖 임시 폴더(`ttaejyo-closeout-<시각>`)에 남는다. 경로가 출력된다.
- 격리 PostgreSQL 16에서 검증했다(2026-12-19): 신규 적용 PASS · 재실행 전부 SKIP · 저장 검증 PASS/0행 FAIL · 084 없음 STOP(변경 0) · 086 중간 실패 시 085만 남고 086 변경 0·087 미실행 · env 파일 없음 BLOCKED · lastSuccess 형식 위반 FAIL · 연결 실패 시 비밀번호 미노출.
