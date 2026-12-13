# CTO 보고 — 공통 원가 판정 수정 릴리스 (D5 · D6 · 원가 자격)

> 🔴 **이 문서는 「릴리스 보고 자료」이고 프로젝트 진입점이 아니다.**
> 진입점은 `docs/START-HERE.md` 하나다(두 번째 진입점을 만들지 않는다).
> 상세 근거는 이 문서의 **부록 둘** 에 있다 —
> `docs/RELEASE-COST-ELIGIBILITY.md`(릴리스 범위) · `docs/D1D2-RECOVERY.md`(DB 복구 절차).

```
작성   2026-12-08 · CTO
브랜치 fix/d5-d6-net-margin  (베이스 origin/main = 1e0ada70 · behind 0 / ahead 9)
상태   릴리스 준비 완료 · 🔴 Production 미배포 · 🔴 DB 쓰기 0 · 🔴 push 0
다음   CPO 가 §4 「171건 GREEN → UNKNOWN」 화면 변화를 승인하면 범위 확정
```

---

## 0. 한 줄

> **「원가를 계산할 수 없으면 판매 추천을 내리지 않는다」가 전체 상품의 30.2% 에서 깨져 있었고,
> 술어 하나로 통일해 닫았다. 숫자를 새로 만들지 않았고, 사라지는 것은 판매 추천뿐이다.**

🔴 **왜 릴리스가 한 묶음인가** — D6 가 D5 의 `computeCaseResult` 를 호출하므로
**중간 커밋만 빼면 컴파일되지 않는다**(§2).

---

## 1. 커밋 목록 — 9개

| # | 커밋 | 종류 | 목적 |
|---|---|---|---|
| 1 | `cc330cb6` | **운영** | **D5** — 수수료 포함 역산식 통일 (`P = C/(1−f−m)` · 목표 마진 = 순마진) |
| 2 | `3698297e` | **운영** | **D6** — 순이익·순마진 화면 연결 (총/순을 섞지 않는다) |
| 3 | `a84e914d` | 문서 | D1·D2 복구 SQL · 롤백 · 검증 절차 (DB 쓰기 0) |
| 4 | `7022ccc6` | **운영** | **공통 원가 판정 수정** — 품절 관측을 원가로 쓰지 않는다 |
| 5 | `870dba4f` | 문서 | D1 세 경우 실측 반영 · SQL 을 D1/D2 로 분리 |
| 6 | `121cc637` | **운영** | 계약 파일명 「D7」 분리 (🔴 rename 만 담겼다) |
| 7 | `4eb349e0` | 문서 | 릴리스 준비 문서 — 범위 · 의존성 · 배포 주의사항 |
| 8 | `530fb83d` | **운영** | 6번이 빠뜨린 계약 본문 (COST-ELIG-A~E) |
| 9 | `57123fa5` | 문서 | 릴리스 커밋 표 확정 |

🟢 문서 커밋(3·5·7·9)은 **`docs/` 만** 바꾼다 — 운영 코드와 완전히 분리됐다.
🔴 **커밋 6 과 8 은 떼지 않는다** — 6 이 파일명, 8 이 그 파일의 계약 본문이다.

---

## 2. 의존성 — 🔴 순서를 바꿀 수 없다

```
D5 ──(코드 의존)──▶ D6 ──(git 순서만)──▶ 공통 원가 판정 수정
```

```
D6 → D5   🔴 **코드 의존** — D6 래퍼가 D5 의 `computeCaseResult` 를 부르고
          둘이 `PriceRecommendationResult`(@@ -94) 를 함께 건드린다
          ⟹ **D5 없이 D6 만 적용하면 컴파일되지 않는다**
공통 → D6  🟢 코드 의존 0 · 영역 분리(D6 @@ -1310 ↔ 공통 @@ -61/-774/-818)
⟹ 🔴 **중간 커밋만 떼어 배포하지 않는다.** cherry-pick 은 금지다
```

---

## 3. 코드 변경

### 3-1. 전체

```
운영 코드(테스트 포함)  18 files · +1,539 / −54
문서 · SQL               8 files · +920
```

### 3-2. 공통 원가 판정 수정 — 운영 3 파일 · **+89 / −7**(주석 다수 · 실질 5줄)

| 파일 | 변화 | 내용 |
|---|---|---|
| `price-observations.ts` | +43 | **술어 신설** `selectCostEligibleOriginObservation` (owner) |
| `market-intelligence.ts` | +28/−5 | `costPriceKrw` · `costBasis` · `latestOrigin` **세 칸이 공유** |
| `compute-readiness.ts` | +18/−2 | 대시보드도 같은 술어 (🔴 이 파일엔 `costSource` 개념이 없었다) |
| `cost-eligibility-01-sold-out.test.ts` | 계약 **20** | A 술어 · B 배선 · C 모순 · D 다른 축 불변 · E 명칭 분리 |

```ts
// price-observations.ts — 규칙이 사는 «한 자리»
export function selectCostEligibleOriginObservation<T extends { soldOut: boolean | null }>(
  history: T[],
): T | null {
  const head = history[0];
  return head != null && head.soldOut !== true ? head : null;
}
```

🔴 **`find` 로 더 오래된 비품절을 찾아 올리지 않았다** — 기존 동작은 head 하나만 보므로
그것은 **새 정책** 이다(오염 제거 ≠ 근거 없는 원가 확보).
🔴 **`soldOut === null`(판정 불가)은 품절이 아니다** — 기존 정책 그대로.
🔴 `selectCostBasisOriginObservations`(라벨 규칙)에 `soldOut` 을 **섞지 않았다** — 다른 축이다.
🟢 가격추세(`computePriceChange` · `computePriceTrend`)와 `originObservation` 표시는
`originHistory` 를 **그대로** 쓴다(품절 이력도 보여야 한다).

### 3-3. 결함 지도 — 규칙이 «한 자리에만» 있었다

```
costSource / resolvedOriginalAmount        soldOut 을 **본다**    market-intelligence.ts:825
costPriceKrw = originHistory[0].priceKrw   🔴 **보지 않는다**      :777
costBasis    = originHistory[0].sourceLabel 🔴 **보지 않는다**      :782
compute-readiness.ts 의 costPriceKrw        🔴 **보지 않는다**      :142
⟹ 품절 가격이 `computeSellability` 로 흘러 **지금 살 수 없는 가격으로 GREEN** 을 냈다
```

---

## 4. 검증 결과

### 4-1. 재확인 6항목 (CPO 지시 §1)

| # | 항목 | 반영 전 → 후 |
|---|---|---|
| ① | diff 와 승인 범위 일치 | 🟢 운영 3 파일 · 실질 5줄 |
| ② | 품절 관측의 원가 승격 차단 | **171 → 0** |
| ③ | `costSource` ↔ `costPriceKrw` 일관성 | 모순 **171 → 0** |
| ④ | 원가 산출 불가 시 판매 추천 차단 | **0 → 0** 🔴 반영 전에도 0 ⟹ 「고쳤다」가 아니라 **「깨뜨리지 않았다」** |
| ⑤ | `soldOut = null` 기존 정책 유지 | 분모 **192** · 깨짐 **0** |
| ⑥ | 착지원가 · 추천가 산출 유지 | 각각 **567 / 567** |

### 4-2. 전수 실측 (운영 DB · 읽기 전용 · 2026-12-08)

```
SELLER_ORIGIN 관측 보유 snapshot                      567
history[0] 품절인데 costPriceKrw 가 그 값             171 (30.2%)
그중 sellability GREEN/YELLOW                        171 (전건)
costSource=STATIC_SNAPSHOT ↔ costPriceKrw≠null       171
🔴 세 수가 **정확히 같다** ⟹ 품절 head ⟺ 두 칸 모순 ⟺ 판매 추천
🔴 D2 유형(exchange_rate null + 외화)은 **2건뿐** — 169건은 환율이 정상이다
```

**반영 후 전수 영향**

```
품절가 사용  171 → 0      두 칸 모순  171 → 0
GREEN  562 → 391          UNKNOWN  0 → 171          🟢 RED 5 불변(역방향 변화 0)
🟢🟢 그 171건의 **착지원가 · 추천 판매가는 전건 그대로 산출된다**(canonicalProduct 기반)
⟹ 사라지는 것은 **판매 추천과 가격 판정뿐** 이다
```

### 4-3. 회귀 · 타입 · 빌드

```
회귀      15 files / 19 tests failed = **기준선**
          passed 11,626 → **11,646** = 신규 계약 **20** 만 증가(기존 통과 감소 0)
typecheck admin **14** / pricing **4** / crawler **5** = **전부 기준선**
build     **exit 0**
변이       M1~M9 전부 **FAIL → 바이트 복구**
```

🔴 **기준선 19 실패의 성질** — 사용자 미커밋 트리에만 있는 파일·심볼
(`product-name-description-evidence.ts` · `extractLabeledProductCodes` ·
`MI-KIDS-TRIAGE-FEASIBILITY.json`)을 요구한다 ⟹ **이 릴리스와 무관** 하다.

---

## 5. 배포 주의사항

```
🔴 A  셀러 화면 171건이 GREEN「판매 추천」 → UNKNOWN「원가 확인 필요」로 바뀐다
      🟢 착지원가 · 추천 판매가는 그대로 산출된다
🟡 B  `costBasis` 가 171건에서 null ⟹ 원가 사슬 라벨이
      「한국 표시가 + 국제배송비」 → 「원화 환산 + 국제배송비」(그쪽이 더 정확하다)
🟢 C  D5 · D6 는 금액을 바꾸지 않는다 — D5 는 시장가 187,500~214,286 구간의
      CASE A→B 하나, D6 는 표시만
🔴 D  **D1 데이터 복구는 이 릴리스에 포함되지 않는다** — 코드 반영 뒤 CEO 가 별도 실행
🔴 E  되돌리기 — 운영 커밋은 DB 를 바꾸지 않는다. 단
      **「D1 복구를 먼저 실행한 뒤 이 코드만 되돌리는」 조합은 만들지 않는다**
      (그 상품이 GREEN 으로 돌아간다)
```

---

## 6. CEO 실행 순서 — 🔴 CPO 가 고정했다 (바꾸지 않는다)

```
① 공통 원가 판정 코드 Production 반영      ← CEO (main 병합 = 배포)
② 반영 후 운영 동작 확인                   ← 화면 1회
③ DB 백업 + 대상 행 확인                   ← docs/sql/d1d2-backup.sql · d1d2-hash.mjs
④ `docs/sql/d1-recovery.sql` 직접 실행      ← 🔴 **CEO 가 실행한다. CTO 는 실행하지 않는다**
⑤ 검증 16항 확인                           ← docs/D1D2-RECOVERY.md §6
```

🔴 **D1 은 ①+② 를 «한 트랜잭션» 으로만 유효하다**(관측 삭제 + canonical MISSING).
🔴 **135 EUR 임의 입력은 근거 부족으로 제외** — 대안 D 는 쓰지 않는다.
🔴 **D2 데이터 복구는 보류** — 「잘못된 데이터가 남아 있다」와 「지금 DB 를 수정해야 한다」는 다르다.
🟢 D2 의 실해(거짓 GREEN)는 **이 코드 수정으로 이미 닫힌다** ⟹ DB 쓰기가 급하지 않다.

### D1 처리 방식 — 세 경우 비교 결과 (상세 §3 of D1D2-RECOVERY.md)

```
방식 A  ① MISSING / ② 유지   🔴 효과 0 — ① 이 LATEST_PRICE 로 이긴다
방식 B  ① 삭제 / ② MISSING   🟢 **채택** — 유일하게 정직하다
방식 C  ① 유지 / ② MISSING   🔴 착지원가는 사라지는데 costPriceKrw 270,400 이 남아 GREEN
🔴🔴 ① 의 `sold_out` 이 **null** 이라 코드 수정만으로는 BEFORE 가 바뀌지 않는다
   ⟹ **코드 수정과 방식 B 가 «둘 다» 필요하다**
```

---

## 7. 범위 밖 · 금지 준수

```
🔴 Production 배포           하지 않았다 (main push = 배포)
🔴 운영 DB 쓰기              **0** · D1/D2 SQL **미실행**
🔴 PR #5 (AI Search)         손대지 않았다 — 이 릴리스에 병합하지 않는다
🔴 D7 사용자 미커밋 파일 5개   **무변경** (이 수정과 **다른 대상** 이다)
🔴 cherry-pick / reset / `git checkout -- .`   사용 **0**
🔴 원가 상한 · 자동 가격 보정 · D8~D11 정책 선반영   **0**
🟢 push 미실행 — 필요하면 대상은 `fix/d5-d6-net-margin` 의 **커밋 9개 전체** 다
```

### 사용자 worktree 보존

```
브랜치 uird-deploy-01 · HEAD 02375c4e · ' M' **34** · untracked **170** = 기준선
🟢 오늘(2026-12-08) 변경된 파일 **0건** · 최신 mtime 2026-12-06
🟢 D7 관련 두 파일 무손상(310줄 · 2,635줄) · 임시 파일 · 변이 잔존 **0**
```

---

## 8. 🔴 내가 틀린 것 셋 — 숨기지 않는다

```
① **위험한 검증 시도** — SQL 에서 BEGIN/COMMIT 을 떼고 Prisma `$queryRawUnsafe` 로
   돌려 ROLLBACK 하려 했다. 🔴 커넥션 풀이 BEGIN 과 DELETE 에 **다른 커넥션** 을 줄 수 있어
   DELETE 가 autocommit 될 수 있었다. 즉시 중단 · DB 전수 무변경 확인 · 이후 **EXPLAIN 전용**
② **측정 오염** — 회귀와 `next build` 를 병행해 `notice-regression.test.ts` 가 신규 실패로
   찍혔다(16/20). 단독 실행 **7 passed** · 병행 없이 재측정해 **기준선 15/19** 확인
   ⟹ 오염된 숫자는 결과로 **쓰지 않았다**
③ **명칭 충돌을 내가 만들었다** — CPO §4 가 경고한 그 혼동을 `d7-…` / `fix(D7)` 로 일으켰다
   🟢 `cost-eligibility-01-sold-out.test.ts` 로 옮기고 계약 **E-1 · E-2** 로 잠갔다
      (운영 세 파일이나 그 계약이 「D7」을 식별자·제목으로 쓰면 FAIL · 변이 M8/M9 각 1 FAIL)
   🔴 과거 커밋 메시지는 rebase 를 피해 그대로 뒀다 — 정정 여부는 **CPO 판단**
🔴 부수로 커밋 경계도 한 번 틀렸다 — `git mv` 가 rename 만 staged 했고
   계약 본문이 다음 커밋(`530fb83d`)으로 밀렸다. `reset`/`amend` 를 피해 후속 커밋으로 넣고
   그 사실을 커밋 메시지와 이 보고서에 적었다
```

---

## 9. 문서 지도

| 문서 | 내용 |
|---|---|
| **이 문서** | 릴리스 보고 자료(요약 · 커밋 · 검증 · 실행 순서) |
| `docs/RELEASE-COST-ELIGIBILITY.md` | 릴리스 범위 · 의존성 · 배포 주의사항 · 측정 오염 기록 |
| `docs/D1D2-RECOVERY.md` | D1/D2 실측 · 세 경우 비교 · 백업/해시 기준 · **검증 16항** · CONTROL 하니스 |
| `docs/sql/d1-recovery.sql` · `d1-rollback.sql` | 🔴 CEO 실행 대상(단일 트랜잭션) + 롤백 |
| `docs/sql/d2-recovery.sql` · `d2-rollback.sql` | 🔴 **보류** — 코드 수정 뒤 선택 사항 |
| `docs/sql/d1d2-backup.sql` · `d1d2-hash.mjs` | 읽기 전용 백업 + SHA-256(키 재귀 정렬 · `takenAt` 제외) |

```
Code PASS: ✅   Test PASS: ✅   Type PASS: ✅   Build PASS: ✅
Deploy PASS: — (미배포)   Production UI PASS: —   Production API PASS: —   Production PASS: —
```
