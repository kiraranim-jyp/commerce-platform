# SPRINT 00 — 증거 목록

2026-12-12 · 🔴 모든 수치는 **실행 또는 파일 실측** 이다. 과거 보고 문장만으로 적은 항목은 없다.

## 1. 저장소 상태

```bash
cd /c/wta3
git rev-parse --abbrev-ref HEAD                  # rodm-01-readonly-measurement
git rev-parse HEAD                               # af329ff4be4469ba0192402f4693f4f79497fb48
git fetch origin --quiet
git rev-list --left-right --count origin/main...HEAD   # 0   18
git status --porcelain | wc -l                   # 0
git worktree list                                # 7 worktrees
git log -1 --format="%h %ad" --date=iso origin/main    # 1e0ada70 2026-12-07 00:35:44 +0900
```

## 2. 보호 artifact 29건

```bash
# 기준 파일: docs/WU-152-RESTORE-HASHES.txt  (형식: sha256<TAB>bytes<TAB>path)
awk -F'\t' 'NR>2 && NF==3 {print $1"  "$3}' docs/WU-152-RESTORE-HASHES.txt
# 회귀 직후: 29/29 불일치(전부 재작성됨)
# 복원:     xargs -a <paths> git checkout --
# 복원 후:  29/29 일치 · git status 0
```

## 3. 회귀 (전수 1회)

```bash
cd /c/wta3/apps/admin && npx vitest run --reporter=dot
# Test Files  16 failed | 929 passed | 175 skipped (1120)
# Tests       20 failed | 11673 passed | 300 skipped (11993)
# Duration 385.96s · EXIT=1
```

실패 20건의 뿌리 — `SPRINT-00-CTO-REPORT.md §4` 표.
🔴 내 18 커밋이 건드린 48개 파일에 **실패 13개 테스트 파일은 하나도 없다**:
`git diff origin/main..HEAD --name-only`

## 4. 전략 1 — 코드 좌표 (실측 행 번호)

| 사실 | 좌표 |
|---|---|
| `SAME_MIN_AXES = 5` · `PRESUMED_SAME_MIN_AXES = 3` | `packages/crawler/src/comparison-search/cross-seller.ts:268-269` |
| 판정식 | 같은 파일 `:1443-1447` |
| `IDENTIFIER_AXIS_POINTS = 3` | `:284` · MODEL_CODE push `:1180` |
| `corePoints` 필터(IMAGE·TITLE 1점 제외) | `:1390-1392` |
| `AUDIENCE` conflict | `:985` → CONFLICT 반환 `:1110-1113` |
| `COMPOSITION` conflict | `:1089` · 패턴 `:549` · `compositionOf` `:552` |
| blocker 10종 / conflict 6종 | `:90-137` · 관측된 차이 집합 `:160-175` |
| 한국어 audience 토큰 | `packages/shared/src/product-facts.ts:551-557` |
| `matchTruth → tier` | `apps/admin/src/app/pipeline/commerce/match-display.ts:263-277` |
| 확정/추정 형성대 | `apps/admin/src/app/pipeline/commerce/mi-same-candidates.ts:99-150` |
| 가격 자격 5조건 | 같은 파일 `passesPriceEligibility` |
| `PRESUMED_SAME` 허용 주석 | `apps/admin/src/app/api/price-history/_lib/candidate-market.ts:226` |
| `extractLabeledProductCode`(**단수형**) | `packages/shared/src/product-facts.ts:886` |

`origin/main` 포함 확인(심볼 실측): `isPresumedSameForPrice` · `passesPriceEligibility` ·
`marketDecisionLines` · `listSnapshotVerifiedSameKeys` · `priceTierWithVerifiedSame` ·
`conflict: "AUDIENCE"` · `conflict: "COMPOSITION"` · 한국어 audience 토큰 — **전부 🟢**.

## 5. 운영 측정 (읽기 전용 · 재실행 아님)

출처 `docs/RODM-MEASUREMENT-RESULT.md`(2026-12-11 · PostgreSQL 17.6 ·
`transaction_read_only=on` · 14/14 승인 질의 · COMMIT 0)

```
스냅샷 679 · searchRun 보유 66 · REGISTERED 42
생산자  REVIEWED_SAME 375 · OVERSEAS_AUTO 127 · WEB_SEARCH 59 · DOMESTIC_LISTING 34
market  KR 후보 80 → SAME 2 · PRESUMED_SAME 78 · 가격 보유 80/80
영속    P1 60회 → 링크 0 / 국내 관측 0 · 마지막 국내 관측 **2026-10-29**
링크 90 중 32(36%)가 현재 비활성 샵(AUTO_API enabled=false)
```

## 6. 작업 C 대조 근거

```bash
git log -1 --format="%H %ad %s" --date=short a0b3c08
git merge-base --is-ancestor a0b3c08 origin/main   # 통과 → main 에 포함
git cherry origin/main uird-deploy-01              # + 22건(main 에 없음) / - 3건(이미 있음)
git log origin/main..uird-deploy-01 --oneline      # MI-COLOR-SCOPE-01 · MI-SELLING-GUIDE-01 ·
                                                   # MI-CIE-02(+배선) · PHASE A~D · MI-CORE-* …
```

## 7. 이번 스프린트의 쓰기 전수

```
파일 생성 5  docs/SPRINT-BOARD.md · docs/sprints/SPRINT-00-{PLAN,CTO-REPORT,DECISIONS,EVIDENCE}.md
파일 복원 29 보호 artifact(회귀가 재작성 → HEAD 로 복원 · 해시 29/29 일치)
그 밖의 변경 0 — 제품 코드 0 · 테스트 0 · START-HERE.md 0 · 사용자 worktree 0
DB 쓰기 0 · DB 조회 0 · 분석 실행 0 · migration 0 · 외부 호출 0 · push 0
```
