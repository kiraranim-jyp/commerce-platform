# SPRINT 01 — 증거 목록

2026-12-12 · 🔴 모든 수치는 **실행 또는 파일 실측** 이다.

## 1. 비파괴 회귀 러너

```bash
cd /c/wta3
node scripts/regression-safe.mjs mi-reeval-05-shadow
#   🟢 보호 29건이 가드 범위 안에 있다.
#   🔴🔴 이번 실행이 산출물 1건을 다시 썼다 — HEAD 로 복원한다:
#      docs/MI-REEVAL-STEP5-SHADOW.json
#   🟢 복원 완료 — 산출물 변경 0.
```

계약 `apps/admin/src/app/api/price-history/_lib/__tests__/s1-nondestructive-regression.test.ts` (5)

변이 (node 드라이버 · 적용 확인 포함):

| 변이 | 적용 | 결과 |
|---|---|---|
| N1 `git checkout --` 복원 제거 | O | **1 FAIL** |
| N2 사전 clean 게이트 무력화 | O | **1 FAIL** |
| N3 보호목록 owner 복제 | O | **1 FAIL** |
| N4 종료코드 0 조작 | O | **1 FAIL** |
| N5 가드 글롭 하나 제거 | O | **1 FAIL** |
| 복구 | — | 🟢 **바이트 동일** |

🔴 1차 변이 측정은 Python `cp949` 디코딩 예외로 **출력이 비어 전부 「0 FAIL」** 로 찍혔다 —
무효로 버리고 node 로 다시 돌렸다.

## 2. 측정 하니스

```bash
node scripts/regression-safe.mjs s1-identity-policy-measure     # 6 passed
S1_WRITE=1 node scripts/regression-safe.mjs s1-identity-policy-measure   # 산출물도 쓴다
```
🔴 기본 실행은 **파일을 쓰지 않는다**(`S1_WRITE=1` 게이트 · 계약으로 잠금).

측정 출처 — `apps/admin/src/app/api/price-history/_lib/__tests__/fixtures/mmse01-baseline.json`
(`candidate_reviews` 영속 덤프 · 381행 / 122 스냅샷 / 33 도메인 / human 39 · 2026-12-07)

운영 owner 를 **직접 호출** 했다(복제 0):
`transientDisplayTier` · `isConfirmedSameForPrice` · `isPresumedSameForPrice` ·
`passesPriceEligibility` · `isCeoConfirmedSame` · `isCeoConfirmedDifferent` ·
`extractLabeledProductCode` · `extractCodeLikeTitleToken` · `extractCodeLikeSlugSegment` · `extractUrlSlug`

## 3. 전수 회귀 (러너 경유)

```bash
node scripts/regression-safe.mjs
# Test Files 11 failed / 936 passed / 175 skipped (1,122)
# Tests      15 failed / 11,688 passed / 303 skipped (12,006)   EXIT=1
# 🔴 산출물 31건 재작성 → 러너가 복원 → 변경 0
```

## 4. typecheck

```bash
cd /c/wta3/apps/admin && npx tsc --noEmit -p tsconfig.json
# 기준선 14 → **3**  (남은 3건 전부 `product-name-description-evidence` 유령 모듈)
```

## 5. 115 ↔ 112 조사 명령

```bash
git log --oneline -S "toBe(115)" -- apps/admin/.../uied04-multigroup-bottleneck.test.ts   # 8dca39a2
git log --oneline 8dca39a2..origin/main -- packages/shared/src/product-facts.ts            # (빈 출력)
git log --oneline 8dca39a2..origin/main -- apps/admin/.../fixtures/mmse01-baseline.json    # (빈 출력)
git diff --stat origin/main..HEAD -- packages/shared/src/product-facts.ts \
  apps/admin/.../uied04-multigroup-bottleneck.test.ts \
  apps/admin/.../mce01-candidate-eligibility.test.ts \
  apps/admin/.../mmcs01-nontop-sample-pool.test.ts \
  apps/admin/.../fixtures/                                                                  # (빈 출력)
```
⟹ 입력 전부 바이트 동일 + 추출기 순수 ⟹ **`115` 는 커밋 시점에도 112 였다**(선재 FAIL).

단계 분해 — 설명문 **40** · 제목 **0** · slug **72** = **112** / 122 · DB `origin_sku` **43**.

## 6. 유령 owner 확인

```bash
git log --all --oneline -S "export function extractLabeledProductCodes" -- packages/shared/src/product-facts.ts
#   (빈 출력)
for r in $(git for-each-ref --format='%(refname:short)' refs/heads/ refs/remotes/origin/); do
  git show "$r:packages/shared/src/product-facts.ts" | grep -q extractLabeledProductCodes && echo $r
done
#   (빈 출력)
git log --all --oneline -- packages/crawler/src/comparison-search/product-name-description-evidence.ts
#   (빈 출력)
ls packages/crawler/src/comparison-search/ | grep description-evidence
#   (빈 출력)
```

## 7. 보호 artifact

```bash
# 러너가 매 실행마다 확인하고, 바뀌면 복원한다
awk -F'\t' 'NR>2 && NF==3 {print $1"  "$3}' docs/WU-152-RESTORE-HASHES.txt
# S1 종료 시점: 29/29 일치 · git status 에 산출물 0
```

## 8. 이번 스프린트의 쓰기 전수

```
신규 3   scripts/regression-safe.mjs · s1-nondestructive-regression.test.ts ·
         s1-identity-policy-measure.test.ts
변경 8   테스트 7(기준선 6곳 + 유령 owner 4파일) · docs/START-HERE.md(**8줄 추가 · 삭제 0**)
문서 4   docs/sprints/SPRINT-01-{PLAN,CTO-REPORT,DECISIONS,EVIDENCE}.md  + SPRINT-BOARD 갱신
🔴 운영 소스 0 · fixture 0 · 보호 artifact 0 · migration 0 · DB 0 · 외부 호출 0 · push 0
```
