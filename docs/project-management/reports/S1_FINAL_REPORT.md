# S1 최종 보고서 — 동일상품 정책 정합성 · 데이터 근거축 분리 · 테스트 안전성

**기준일** 2026-12-12 · **지시** `docs/project-management/cpo/CTO_WORK_ORDER.md` v1
**수행** CTO (Claude) · **저장소** `C:/wta3`(worktree) · **브랜치** `rodm-01-readonly-measurement`

---

## §0. 🔴🔴🔴 먼저 읽는다 — **이 스프린트의 가장 중요한 발견**

> **구현이 「없다」고 적은 것 넷이, 실제로는 「사용자 worktree 에 커밋되지 않은 채 있다」였다.**

```
                                      git(모든 ref)   내 worktree   사용자 worktree
extractLabeledProductCodes(복수형)        없음           없음        🟢 product-facts.ts:987
brand-description-evidence.ts            없음           없음        🟢 **302줄**
product-name-description-evidence.ts     없음           없음        🟢 **310줄**
docs/MI-KIDS-TRIAGE-FEASIBILITY.json     없음           없음        🟢 있음
사용자 worktree 미커밋 총계: **204건** (브랜치 uird-deploy-01 · HEAD 02375c4e)
```

🔴 **그래서 S1 보고의 「유령 owner」 표현을 정정한다.** 정확한 상태는 **「존재한 적 없다」가
아니라 「저장소에 커밋되지 않았다」** 다. 🟢 헌장 §5-D 의 **302줄·310줄 숫자는 정확했다** —
빠져 있던 것은 **범위 표기**(「사용자 작업트리에만 있다」)다.

🔴🔴 **그 사실이 Production 에 미치는 영향은 실재한다** — 과거에 그 두 모듈을 import 한
1차 구현이 **로컬 build exit 0 · Vercel 배포 `Module not found` 실패** 로 끝났고, 그 기록이
`apps/admin/src/app/pipeline/commerce/origin-description-evidence.ts` 머리 주석에 남아 있다.
⟹ **Production 은 저장소에서 빌드된다. 커밋되지 않은 구현은 Production 에 없다.**

🔴 **CTO 는 그 네 파일을 커밋하지 않았다** — 사용자 작업물이고 CTO 작업물이 아니다
(헌장 §4-D). 🔵 커밋 여부는 **소유자/CPO 결정** 이다 → §13 의 **D-UNCOMMITTED-01**.

---

## §1. 작업 완료 / 미완료

| 작업 | 상태 | 산출 |
|---|---|---|
| 1. D-SAME-02 근거축 분리 **설계** | 🟢 완료(설계 · 구현 0) | §2 |
| 2. D-CODE-M 오인식 방지 | 🟡 **구현 중단 · 패치 제출** | §3 · `D-CODE-M-proposed.patch` |
| 3. D-PHANTOM-01 문서 정정 | 🟢 완료(정정 diff) | §4 |
| 4. D-TEST-01 검증 체계 + 15건 분류 | 🟢 완료 | §5 · §6 |
| 5. D-FIXTURE-01 결정 자료 | 🟢 완료(수정 0) | §7 |
| 6. D2 한국어 세트 표본(읽기 전용) | 🟢 완료 | §8 |

🔴 **미완료로 남긴 것은 전부 «결정 대기» 다**(§13) — CTO 가 할 코드 작업이 아니다.

---

## §2. 작업 1 — D-SAME-02 근거축 분리 **설계**

### 2-1. 기존 데이터 구조 — 🔴 **여섯 항목 중 셋만 «값» 으로 존재한다**

```
층 1  런타임 판정    compareCrossSellerProducts → CrossSellerMatch
                    { verdict, axes: {axis, points, detail}[], conflicts, blockers, reasons }
                    🟢 **축이 여기서는 값으로 있다**
층 2  후보 계약      ComparisonCandidate (packages/crawler/.../types.ts:98~122)
                    crossSellerVerdict · crossSellerReasons · crossSellerBlockers · crossSellerConflicts
                    🔴🔴 **`axes` 칸이 «없다»** — match.ts:665~674 가 네 칸만 펼쳐 싣고 축을 버린다
층 3  영속          candidate_reviews — system_verdict · match_truth · match_reasons(문자열) · blockers
                    🔴 **축 칸이 없다** ⟹ 추가는 migration(이번 금지)
층 4  가격 자격      mi-same-candidates.ts
                    isConfirmedSameForPrice(113) / passesPriceEligibility(127) / isPresumedSameForPrice(140)
                    🟢 **D1 이 붙을 자리는 여기다** — 형성대 구조 자체가 아니다
```

### 2-2. CPO 6항목 ↔ 실제 소재 (실측)

| CPO 항목 | 현재 어디에 있나 | 값인가 |
|---|---|---|
| ① 브랜드 확인 여부 | 🔴 **축이 아니라 게이트** — `CrossSellerAxis` 9종에 BRAND 가 **없다**. `brandOk` + `BRAND_UNCONFIRMED`/`BRAND_MISMATCH` **blocker** | 🟢 값(blockers) |
| ② 품번 확인 여부 | `axes[].axis === "MODEL_CODE"` | 🔴 **문자열에만**(reasons) |
| ③ 상품명 확인 여부 | `axes[].axis === "TITLE"` | 🔴 **문자열에만** |
| ④ 실제 확인 출처 | `confirmBrandCodeInEvidence(code, {title,url,sku})` 가 **어느 칸에서 확인했는지 알고도 버린다**(반환 `string \| null`) | 🔴 **없다** |
| ⑤ 동일상품 판정 결과 | `crossSellerVerdict` · `matchTruth` | 🟢 값 |
| ⑥ 국내 가격 집계 자격 | 확정/추정 술어 셋 | 🟢 값 |

🔴 **그래서 gap 은 ②③④ 세 개다.** ①⑤⑥ 은 **이미 분리돼 있다** — 새로 만들 것이 없다.

### 2-3. 🟢 설계 — **선례를 세 번째로 적용한다**(새 구조 0)

`types.ts:104` 와 `:112` 의 주석이 이 설계를 **이미 써 뒀다**:
> 「`crossSellerReasons` 는 사람이 읽는 문장이라 **판정에 쓸 수 없다**(문자열을 다시 파싱하는
> 것이 이 저장소가 반복해서 고쳐 온 실수다)」 ⟹ 그래서 **blocker 를 값으로** 올렸고(MI-3/P0-1),
> 그 다음 **conflict 를 값으로** 올렸다(MI-DISCOVERY-P4). **같은 이유, 같은 모양** 이다.

```
최소 설계 ①  층 2 에 칸 하나 — `crossSellerAxes?: { axis: CrossSellerAxis; points: number }[]`
             🔴 `detail` 문자열은 **싣지 않는다**(문자열 재파싱 금지 원칙 그대로)
             🔴 **새로 계산하지 않는다** — 이미 낸 `cross.axes` 를 실어 나르기만 한다
             ⟹ ②품번·③상품명 확인 여부가 **값** 이 된다
최소 설계 ②  ④출처 — `confirmBrandCodeInEvidence` 가 **확인된 칸 이름을 같이** 돌려준다
             (`{ code, source: "TITLE" | "URL" | "SKU" }`) · 🔴 **판정은 한 글자도 안 바뀐다**
             (지금도 세 칸을 보고 있고, 바뀌는 것은 「어디서 봤는지를 버리지 않는다」 하나)
최소 설계 ③  층 4 는 **그대로 둔다** — D1 적용은 `isPresumedSameForPrice` 의 **입력에**
             ②의 값을 더하는 것이고, 확정/추정 형성대 구조·§5.2 5조건은 **불변**
```

🔴 **형성대를 새로 만들지 않는다**(CPO 명시) — 위 셋 어디에도 새 집계·새 band·새 threshold 가 없다.

### 2-4. 🔴🔴 기존 데이터 영향 범위 — **소급 적용이 «불가능» 하다**

```
분모  candidate_reviews 영속 381행 / 122 스냅샷 (S1 측정)
🔴 그 381행에는 **축 값이 없다**(층 3 에 칸이 없으므로) ⟹ 설계가 구현돼도
   **기존 행의 근거축은 복원되지 않는다.** 복원하려면 후보 페이지 **재수집** 이 필요하다
⟹ 🟢 **새로 수집되는 후보부터** 적용된다. 🔴 「275건을 다시 분류한다」는 **설계로 되지 않는다**
🔴 그래서 S1 의 문자열 분류(상품명만 139 · 품번+상품명 66 · 없음 65 · 브랜드+상품명 5)는
   **그 자체로는 집행 근거가 되지 못한다** — CPO 가 금지한 「문자열로 브랜드 확인 추정」 그 자리다
```

### 2-5. 테스트 케이스 작성 계획 (🔴 작성 전 · CPO 승인 후)

```
A 축 전달      cross.axes 의 축 집합 == candidate.crossSellerAxes 의 축 집합(detail 누락 확인)
B 비계산       그 칸을 채우는 코드에 판정 어휘가 **없다**(재계산 금지 · 소스 단언)
C 하위호환     칸이 undefined 면 기존과 **동일 동작**(blocker/conflict 선례와 같은 계약)
D 출처         title/url/sku 각각에서 확인될 때 source 가 그 칸을 가리킨다 · 판정 **불변**
E 가격 자격    ②의 값이 있어도 §5.2 5조건·확정/추정 배타성이 **한 건도 안 바뀐다**(현행 381행 재현)
F 음성대조     축 전달 제거 · detail 동반 · 출처를 판정에 쓰기 → 각각 FAIL
```

---

## §3. 작업 2 — D-CODE-M : 🟡 **구현을 중단하고 패치로 제출한다**

🔴🔴 **이유는 하나다 — 그 구현이 이미 있다.** 사용자 worktree 미커밋 `product-facts.ts`(+128/-4):

```
extractLabeledProductCodes() → LabeledProductCode { label, value }[]
CODE_FOLLOWED_BY_CURRENCY = /^\s*(?:원|₩|won\b)/i        ← 통화 가드
distinct.length > 1 → null                                ← Contract M
🟢 그리고 그 주석이 **숫자 품번을 허용하는 이유를 실측으로** 들고 있다 —
   「숫자만 버리기」를 시도했더니 PèPè 실제 품번 `01325` 가 죽어 **7건 FAIL** 했다.
   🔴 내 구현에는 그 근거가 없었다. **소유자 구현이 더 단단하다.**
🔵 게다가 그 구현은 **D-SAME-02 ④(라벨↔값 관계 = 출처)** 를 이미 담고 있다
```

⟹ 🔴 **내 구현은 중복 개발이었다. 되돌렸다**(헌장 §4-D ④ · CPO 최우선 원칙).
🟡 전문은 `docs/project-management/reports/D-CODE-M-proposed.patch`(**적용하지 않았다**).

### 3-1. 🔴 실질 차이 **1건** — CPO 판정 필요

```
소유자 통화 목록   원 · ₩ · won                   ⟹ `Product code 120 EUR` → 품번 **"120"** 통과
내 패치 목록       + KRW·USD·EUR·JPY·GBP·CNY·$·€·¥·£  ⟹ 같은 입력 → **null**
🔴 CTO 가 고르지 않았다 — 통화 목록 확장은 **수집 규칙 변경** 이다
🟢 둘 다 CPO 선 「숫자형 품번 일괄 차단 금지」는 지킨다(`Product code 88000` → "88000")
```

### 3-2. 경계 테스트 — 🟢 **지우지 않고 `describe.skip` + 자기만료 계약으로 남겼다**

`s1-code-currency-guard.test.ts` — 경계 8건(정상 보존 6 · 숫자 품번 허용 3 · 통화 6모양 ·
Contract M 3 · 라벨 어휘 불변 4 · 혼합 문장 2 · 운영 경로 5 · 소스 배선 5)은 skip,
그리고 **라이브 계약 1건** 이 「저장소에 가드가 들어오면 FAIL」 한다.
🟢 **실측 확인** — 패치를 적용하면 그 계약이 **1 FAIL** 로 뒤집힌다(적용 후 원복).

---

## §4. 작업 3 — D-PHANTOM-01 문서 정정

🔴 **파일을 만들지 않았다**(CPO 금지 8) — 만들 필요가 없다. **이미 있다**(§0).

정정 대상은 `CLAUDE.md §5-D` 한 블록이고, 바꾼 것은 **상태 표기** 뿐이다:
```
전   상세설명 증거 «추출»  🟢 구현돼 있다 — brand-description-evidence.ts(302줄) · …
후   🟡 **커밋되지 않았다** — 사용자 worktree 에 302줄·310줄로 실재하나 **git 에 없다**
     ⟹ 저장소·Production 에는 **없다**(과거 Vercel `Module not found` 실패 기록) ·
        테스트 3파일이 **로드되지 않는다** · 커밋 여부는 소유자/CPO 결정
```
🔴 다른 보호 문서는 **건드리지 않았다**. diff 는 §9 에 있다.

---

## §5. 작업 4 — D-TEST-01 검증 체계 확인

| CPO 필수 조건 | 구현 위치 | 실측 |
|---|---|---|
| 실행 전 clean 요구 | `dirtyGuarded()` → `exit 2` | 🟢 계약 B-2 |
| 테스트 원래 종료코드 보존 | `process.exit(run.status)` | 🟢 전수 실행 `EXIT=1` |
| 변경 파일 목록 기록 | 복원 전 목록 출력 | 🟢 31건 목록 출력 |
| 변경 산출물 HEAD 복원 | `git checkout -- <목록>` | 🟢 31건 복원 |
| 복원 후 해시 확인 | 재확인 + 실패 시 `exit 3` | 🟢 29/29 일치 |
| 사람의 기존 편집 삭제 방지 | **실행 전 clean 게이트** 가 그것을 막는다 | 🟢 계약 B-2 |

🟢 변이 N1~N5 **전부 1 FAIL → 바이트 동일 복구**. 🔵 이 러너가 **공식 전수 회귀 절차** 다.

---

## §6. 실패 15건 분류 — 🔴 **전건 「선재 실패」이고 근거를 같이 적는다**

🟢 **선재 판정의 결정적 증거**(추정 아님):
```
origin/main ↔ HEAD 차이 **69 파일** 중 **운영 소스는 단 1개**
  (apps/admin/src/app/api/price-history/[snapshotId]/candidate-reviews/route.ts)
그리고 실패 8파일 중 그 route 를 참조하는 것이 **0개**(grep 전수).
실패 테스트 4파일(sprint3-gate · identity-evidence-api-1 · kids-identity-strategy ·
p0channel03-step6)은 origin/main 과 **바이트 동일**.
⟹ 🟢 **같은 입력·같은 owner ⟹ origin/main 에서도 같은 결과.**
```

| 분류 | 건수 | 파일 · 사유(증거) |
|---|---:|---|
| ① 선재 실패 — **미커밋 구현** | 3 | `mllc-01` D-5/D-7(2) · `kids-identity-strategy` 1 — 계약은 **옳고** 구현이 git 에 없다 |
| ② 잘못된 테스트 계약 | 3 | 🔴 `mi-sourcing` B-6(1) — `INTEL.indexOf("\n}\n")` 가 **CRLF 파일에서 -1** ⟹ `slice(at,-1)` 이 파일 끝까지 삼켜 **300줄 뒤(552줄)** 의 `!== "KR"` 를 잡는다. 함수(252~282)에는 **0건** · `p0channel03-step6`(2) — `docs/` **본문 문자열** 단언 |
| ③ 환경 의존 — **저장소에 입력이 없다** | 3 | `a-identity-axis` A-1(1) · `c-candidate-quality` C-1(2) — `docs/MI-KIDS-TRIAGE-FEASIBILITY.json` **git 0건 · 사용자 worktree 에 있음** |
| ④ 실제 제품 회귀 | **0** | 🟢 운영 소스 변경 1개가 실패 테스트와 무관함을 전수 확인 |
| ⑤ 판정 불가 | 6 | `sprint3-gate`(3 · GT precision 수치 5↔3 · C22/C19 포함 · 33↔0) · `identity-evidence-api-1`(3 · 브랜드 등록부 `MISSING`) — 🔴 **선재는 확정** 이나 「정책상 올바른 수치인지」는 이 스프린트 범위가 아니다 |
| 로드 실패(파일 3) | — | `kids-evidence-store-design` · `kids-origin-name-nonpromotion` · `kids-conflict-gate-counterfactual` — ③과 같은 원인(미커밋 모듈 import) |

🔴 **「선재」를 증거 없이 쓰지 않았다** — 위 블록이 그 증거다. 🔴 그리고 **하나도 고치지 않았다**
(CPO 작업 4 「그대로 유지하고 분류한다」).

---

## §7. 작업 5 — D-FIXTURE-01 결정 자료 (🔴 수정 0)

| CPO 요구 | 답 |
|---|---|
| fixture 가 필요한 이유 | `a-identity-axis` A-1 · `c-candidate-quality` C-1 이 **입력으로 읽는다**(`docs/MI-KIDS-TRIAGE-FEASIBILITY.json`) |
| 실제 운영 계약과의 관계 | 🟢 **없다** — 그 둘은 **측정/평가 하니스** 이고 운영 판정 경로가 아니다 |
| 생성·수정 대상 파일 | 🔴🔴 **생성할 것이 없다** — 그 파일은 **사용자 worktree 에 이미 있고 커밋만 안 됐다** |
| 테스트 영향 | 3건 FAIL → PASS 로 바뀔 **가능성**(내용 확인 전이라 단정하지 않는다) |
| 보호 artifact 영향 | 🟢 `docs/WU-152-RESTORE-HASHES.txt` 의 29건에 **그 파일이 없다** ⟹ 보호 목록 영향 **0** |
| 비파괴 검증 방법 | 🟢 `node scripts/regression-safe.mjs <두 파일>` — 실행 전 clean · 실행 후 복원 |

🔵 **그래서 D-FIXTURE-01 은 「fixture 를 만들까」가 아니라 「미커밋 산출물을 커밋할까」다**
⟹ **D-UNCOMMITTED-01 로 합친다**(§13). 🔴 CTO 는 **아무것도 추가·교체하지 않았다**.

---

## §8. 작업 6 — D2 한국어 세트 표본 (읽기 전용)

🔴 **현재 자료만으로는 측정할 수 없다** — S1 분모 364쌍에 구성 표기가 **한 글자도 없다**.

🟢 **읽기 전용 전수 조사로 분모 «2건» 을 찾았다**(저장소 전 json · 신규 수집 0 · 외부 호출 0):
```
wu-093-human-gt.json  "도기앞치마세트"    case S2 · human **DIFFERENT** · note 「다른제품」
wu-093-human-gt.json  "플라워앞치마세트"  case S2 · human **DIFFERENT** · note 「다른제품」
🔴 그 외 등장은 **상품 제목이 아니다** — 내 보고서 문장(「거부 레버 8종」) ·
   네이버 고시 코드 설명문(「전집 또는 세트일 경우…」) ⟹ 분모에 넣지 않는다
```

🔴 **그 2건으로는 두 숫자 중 하나도 못 낸다**:
```
발화율   분모 2 · 🔴 **둘 다 이미 다른 축으로 DIFFERENT** 다 ⟹ 「한국어 패턴이 **추가로**
         막아 주는 건수」는 **0 일 수도, 측정불가일 수도** 있다(현 판정 결과만으로는 못 가른다)
오탐률   🔴 **분모가 0 이다** — 제목에 구성 표기를 가진 **human SAME 쌍이 한 건도 없다**
         ⟹ 「한국어 패턴이 정상 SAME 을 깨뜨리는가」는 **측정 자체가 불가능**
```
🔴 **0% 로 적지 않는다.** 🔵 분모 확보는 **새 수집** 이고 **별도 승인 사항** 이다.

---

## §9. 변경 파일 전체 목록 · 실제 diff · 실행 명령

### 9-1. 변경 파일 (이번 지시 범위)

```
신규  docs/project-management/cpo/CTO_WORK_ORDER.md                (+411 · PART 0 산출)
신규  docs/project-management/reports/S1_FINAL_REPORT.md           (이 파일)
신규  docs/project-management/reports/D-CODE-M-proposed.patch       (+61 · **미적용**)
신규  docs/project-management/SPRINT_STATUS.md
신규  apps/admin/.../__tests__/s1-code-currency-guard.test.ts       (skip 8 + 라이브 1)
수정  CLAUDE.md                                                     (§5-D 상태 표기 **한 블록**)
🔴 운영 소스 변경 **0** — `packages/shared/src/product-facts.ts` 는 **되돌렸다**(§3)
🔴 사용자 worktree 변경 **0** · DB 0 · migration 0 · 외부 호출 0 · 보호 artifact 변경 0
```

### 9-2. 실제 diff

```
CLAUDE.md                              §5-D 블록(아래 §4 인용)
s1-code-currency-guard.test.ts         신규 전문
D-CODE-M-proposed.patch                product-facts.ts +46/-2 (제출물 · 적용 0)
```

### 9-3. 실행한 명령 (요지)

```
git rev-parse --show-toplevel / --abbrev-ref HEAD / HEAD      PART 0 기록
mkdir -p docs/project-management/{cpo,reports}
sha256sum + WU-152-RESTORE-HASHES.txt 대조                    보호 29/29
grep -a (binary 회피) · git log --all -S / -- <path>          유령 ↔ 미커밋 판별
npx vitest run <대상 파일>                                     경계·mllc-01 (산출물 미작성 파일만)
node scripts/regression-safe.mjs <대상>                        산출물 쓰는 파일(sprint3-gate 등)
node /tmp/mut2.mjs                                            D-CODE-M 변이 N1·N2
git apply … && git checkout -- …                              자기만료 계약 뒤집힘 확인
```

---

## §10. 테스트 결과

```
mllc-01-labeled-code-contract      패치 적용 상태  **12/12 PASS**(2 FAIL 해소) ·
                                   🔴 **되돌린 뒤에는 다시 2 FAIL**(저장소 기준 결함이 남는다)
s1-code-currency-guard             **1 passed | 8 skipped** · 패치 적용 시 **1 failed**(자기만료 동작)
s1-nondestructive-regression       **5/5 PASS**(러너 계약)
s1-identity-policy-measure         **PASS**(측정 하니스 · 쓰기 0)
4파일 실패 사유 포착               러너 경유 · 산출물 **1건 재작성 → 복원 → 변경 0**
전수 회귀(S1 종료 시점)            Test Files **11 failed** / 936 passed · Tests **15 failed** / 11,688 passed
```

🔴 **전수 회귀를 이번 지시 뒤에 다시 돌리지 않았다** — 운영 소스 변경이 **0** 이고(되돌림)
추가된 것은 **skip 테스트 1파일 + 문서** 뿐이라 숫자가 바뀌지 않는다. 🔵 그 대신 영향 받는
파일(`mllc-01` · 새 경계 · 러너 계약 · 측정 하니스)을 **직접 돌려** 위에 적었다.

---

## §11. 보호 artifact 해시 · Git 상태

```
보호 29건 해시           🟢 **29/29 일치**(작업 전·중·후 3회 확인)
WU-151-TREE-HASHES.txt   변경 0        WU-152-RESTORE-HASHES.txt  변경 0
작업트리                 clean(커밋 후)
HEAD                     §12 참조       origin/main 대비 ahead 21 → (이번 커밋 후 갱신)
사용자 worktree          **변경 0건**(읽기만 · 미커밋 204건은 그대로 둔다)
```

---

## §12. 커밋 · push

```
커밋  이번 지시 산출을 **두 묶음** 으로 — ⒜ 작업지시서+보고서+경계 테스트+SPRINT_STATUS
      ⒝ **CLAUDE.md §5-D 정정 단독**(되돌리기 쉽게)
push  🔴 **하지 않았다**(PART 5 금지 10) · PR 0 · merge 0 · deploy 0
```

---

## §13. 미해결 정책 결정 — 🔴 **CTO 가 고르지 않았다**

| ID | 결정 사안 | 왜 CTO 범위 밖인가 |
|---|---|---|
| 🔴 **D-UNCOMMITTED-01** | 사용자 worktree 미커밋 **204건**(특히 품번 복수형 구현 · 상세설명 모듈 302/310줄 · 평가 입력 json)을 **커밋할 것인가** | 사용자 작업물이다(헌장 §4-D) · 이것이 **D-CODE-M · D-PHANTOM-01 · D-FIXTURE-01 셋의 공통 원인** 이다 |
| D-CODE-M-a | 통화 목록을 `원·₩·won` 셋에서 넓힐 것인가(`120 EUR`) | **수집 규칙 변경** |
| D-SAME-02-a | §2-3 설계 ①②를 구현할 것인가(칸 추가 · 출처 반환) | 후보 계약 변경 |
| D-SAME-02-b | 🔴 **소급 불가** — 기존 381행은 재수집 없이 축이 복원되지 않는다. 그래도 진행할 것인가 | 데이터 정책 |
| D-SET-01 | D2 분모 확보(새 수집) | 신규 수집 승인 |
| D-TEST-02 | ②분류 3건(CRLF slice · 문서 문자열)을 고칠 것인가 | 작업 4 가 「유지」로 지시 |
| D-PHANTOM-02 | ⑤판정불가 6건(GT precision · 브랜드 등록부)의 올바른 기대값 | 정책 수치 |

---

## §14. 공정률 (🔵 **세 지표를 합치지 않는다**) · S2 진입

| 지표 | 값 | 근거 |
|---|---:|---|
| 전략 단계 공정률 | **45.2%**(불변) | 🔴 운영 코드 변경 **0**(D-CODE-M 되돌림) ⟹ 게이트 충족 변화 0 |
| Production 반영률 | **53.2%**(불변) | push 0 · merge 0 · deploy 0 |
| 운영 검증률 | **22.7%**(불변) | 운영 검증 행위 0(DB 0 · 외부 호출 0) |

🔴 **45.2% 는 제품 완성도가 아니다** — 코드·테스트·main 반영·운영 검증 **동일 가중 게이트
충족률** 이고, `origin/main` 과 로컬 차이가 크므로 **Production 공정률로 읽지 않는다**.
🟢 이번에 바뀐 것은 숫자가 아니라 **근거의 질** 이다 — 「구현이 없다」가 **「커밋되지 않았다」**
로 확정됐고, 그것은 **커밋 결정 하나로 움직이는** 상태다.

### S2 진입 — 🟡 **조건부 가능**

```
🟢 충족  근거축 분리 설계 · 테스트 계획(§2) · D-CODE-M 패치+경계(§3) · 문서 정정(§4) ·
         러너 검증(§5) · 15건 분류(§6) · D-FIXTURE 자료(§7) · 보호 해시·트리(§11) · 공정률(§14)
🔴 미충족(정책 대기)  §13 전건 — 특히 **D-UNCOMMITTED-01**
🔵 S2 첫 단계는 **읽기 전용 조사**(후보 비저장 ↔ 동일상품만 저장 경계)이고, 위 결정 어느 것도
   그 조사를 막지 않는다 ⟹ **S2 조사는 착수 가능** · 🔴 **저장 동작 변경은 별도 승인**
🔴 그러나 D-UNCOMMITTED-01 이 열리지 않으면 S1 의 세 결정이 **영구 보류** 로 남는다
```
