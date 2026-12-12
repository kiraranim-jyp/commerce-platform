# D-UNCOMMITTED-01 — 소스 소유권 및 배포 경계 조사 보고서

**기준일** 2026-12-12 · **지시** `docs/project-management/cpo/CTO_WORK_ORDER.md` **v2**
**원칙 준수** 사용자 worktree **읽기만**(수정·삭제·이동·복사·커밋 **0**) · 운영 소스 변경 **0** ·
push/PR/merge/deploy **0** · DB **0** · 외부 호출 **0** · migration **0** ·
🔴 `reset`·`clean`·정리용 `checkout` **사용 0** · 발견한 차이 **임의 해결 0**

---

## §0. 🔴 먼저 — **지시서의 체크아웃 목록을 정정한다**

> 지시 §4 는 「`C:/wta3` · `uird-deploy-01` · 사용자 worktree」를 **세 체크아웃** 처럼 나열했다.

```
🔴 `uird-deploy-01` 은 **체크아웃이 아니라 브랜치 이름** 이다 — 사용자 메인 체크아웃이
   그 브랜치에 올라가 있다. 즉 그 둘은 **같은 하나** 다.
🔴🔴 그리고 실제 체크아웃은 **일곱 개** 다(`git worktree list` 전수) — 보고가 셋만 다루면
   **대상 파일 사본을 가진 일곱째(`C:/wtr7`)를 놓친다**.
```

---

## §1. 체크아웃 비교표 (7개 · 전수 · 읽기만)

| # | 절대 경로 | branch | HEAD | upstream | dirty | origin/main 대비 |
|---|---|---|---|---|---:|---|
| 1 | `C:/Users/김성길/Documents/GitHub/commerce-platform` **[MAIN]** | `uird-deploy-01` | `02375c4e` | `origin/main` | **204** | behind 8 / **ahead 25** |
| 2 | `C:/wta3` **[CTO]** | `rodm-01-readonly-measurement` | `87fa2a0a` | `origin/main` | **1** | behind 0 / ahead 23 |
| 3 | `C:/wta3base` | (detached) | `9cab0fe7` | — | 0 | behind 6 / ahead 0 |
| 4 | `C:/wtdep` | `deploy-mi-osod-01` | `9cab0fe7` | — | **251** | behind 6 / ahead 0 |
| 5 | `C:/wtint` | `mi-selling-guide-01` | `834bc77c` | — | **41** | behind 6 / ahead 1 |
| 6 | `C:/wtkids` | `deploy/mi-color-scope-01` | `77cb2b40` | — | 0 | behind 6 / ahead 1 |
| 7 | `C:/wtr7` | (detached) | `4d75a5da` | — | **219** | behind 8 / ahead 23 |

```
remote(공유)  origin  https://github.com/kiraranim-jyp/commerce-platform.git
[CTO] dirty 1건의 정체 = `docs/project-management/cpo/CTO_WORK_ORDER.md`(이번 v2 누적분) ·
      운영 소스 **0**
🔴 **미커밋 총량이 [MAIN] 만의 문제가 아니다** — 204 + 251 + 41 + 219 = **715건** 이
   네 체크아웃에 흩어져 있다(이번 조사 대상 4건은 그중 [MAIN]·wtr7 에 있다).
🔴 그리고 **[MAIN] 은 origin/main 보다 8 커밋 뒤처져 있고 25 커밋 앞서 있다** —
   즉 그 체크아웃은 **원격과 양방향으로 벌어져 있다**.
```

---

## §2. 파일별 존재 위치와 SHA-256 (앞 16자 · 전수)

### 2-1. `packages/shared/src/product-facts.ts` — 🔴 **커밋본은 동일하고 «미커밋만» 갈렸다**

| 위치 | 줄수 | 작업파일 SHA(CRLF) | 추적 | 상태 |
|---|---:|---|---|---|
| **[MAIN]** | **1118** | `7ac1304b21e12842` | tracked | **M (미커밋)** |
| **wtr7** | **1118** | `7ac1304b21e12842` | tracked | **M (미커밋)** |
| [CTO] · wta3base · wtdep · wtint · wtkids | 994 | `5a8df9d90283637e` | tracked | clean |

```
🟢🟢 **커밋된 내용은 세 곳에서 완전히 같다** — blob OID **동일**:
   [CTO] HEAD = origin/main = [MAIN] HEAD(02375c4e)  →  d4e8e2cf…  (LF-sha 7c33df5c · 994줄)
🟢 [CTO] 작업파일의 CRLF 해시 차이는 **줄끝뿐** 이다(LF 변환 시 7c33df5c = 커밋본).
🔴 [MAIN] 작업파일 LF-sha **e4e72d1e** · 1118줄 ⟹ **+128/-4 는 100% 미커밋** 이다.
🔴🔴 그리고 그 미커밋본이 **wtr7 에 바이트 동일하게 복제돼 있다**(같은 CRLF 해시).
```

### 2-2. 나머지 3건 — 🔴 **git 이력 0 · 두 체크아웃에만 untracked**

| 파일 | [MAIN] | wtr7 | 나머지 5 | git(모든 ref) | SHA(동일) |
|---|---|---|---|---|---|
| `brand-description-evidence.ts` | 🟢 **302줄** untracked | 🟢 302줄 untracked | 없음 | **0 커밋** | `3f5475411d0ad44c` |
| `product-name-description-evidence.ts` | 🟢 **310줄** untracked | 🟢 310줄 untracked | 없음 | **0 커밋** | `b0ab6e99492eeaba` |
| `docs/MI-KIDS-TRIAGE-FEASIBILITY.json` | 🟢 **2635줄** untracked | 🟢 2635줄 untracked | 없음 | **0 커밋** | `d0889795faf8bddd` |

```
수정시각  [MAIN] 11-08 15:12 / 15:16 / 12-06 10:57      wtr7 12-05 22:03 / 22:03 / 22:14
🟡 wtr7 쪽 셋이 **한 묶음 시각** 이라 **사본일 가능성** 이 보이지만 🔴 mtime 만으로
   복사 방향을 **확정하지 않는다**(판정 불가). 🟢 내용은 세 파일 모두 **바이트 동일** 이다.
```

### 2-3. 🟢 존재 위치 분류 (지시 §5)

| 대상 | 사용자 worktree | CTO worktree | git commit | **Production 배포 대상(origin/main tree)** |
|---|---|---|---|---|
| `extractLabeledProductCodes`(복수형) | 🟢 [MAIN]·wtr7 **미커밋** | 🔴 없음 | 🔴 **0** | 🔴 **없다** |
| `brand-description-evidence.ts` | 🟢 [MAIN]·wtr7 untracked | 🔴 없음 | 🔴 **0** | 🔴 **없다** |
| `product-name-description-evidence.ts` | 🟢 [MAIN]·wtr7 untracked | 🔴 없음 | 🔴 **0** | 🔴 **없다** |
| `MI-KIDS-TRIAGE-FEASIBILITY.json` | 🟢 [MAIN]·wtr7 untracked | 🔴 없음 | 🔴 **0** | 🔴 **없다** |
| `product-facts.ts`(파일 자체) | 🟢 있음(미커밋 변경) | 🟢 있음 | 🟢 있음 | 🟢 **있다**(994줄 판) |

🔴 **실제 Production 배포에서 사용 여부** — **확인 불가**(런타임 로그·배포 산출물을 CTO 가
읽을 수 없다). 🟢 단 **배포 «대상» 에 없다** 는 것은 위 tree 조회로 **확정** 이다.

---

## §3. 미커밋 구현 ↔ CTO 제출 패치 — **함수 단위 비교**

### 3-1. 구조 비교

| 축 | 소유자 미커밋 구현([MAIN]) | 저장소 HEAD(= origin/main) | CTO 제출 패치(미적용) |
|---|---|---|---|
| 함수 꼴 | `extractLabeledProductCodes()` → `LabeledProductCode{label,value}[]` **+** 단수형 래퍼 | 단수형 **하나** · 비전역 `exec` 1회 | 단수형 하나(내부 전역 스캔) |
| 라벨 집합 | **라틴 5**(product/article/**model** code · valmistaja tootenumber · **mpn**) **+ 한글 4**(제조사 품번 · 모델번호 · 상품코드 · 품번) | 라틴 **2**(product/article code) | 라틴 2(변경 0) |
| 값 패턴 | `[A-Za-z0-9][A-Za-z0-9-]{2,29}` | 동일 | 동일 |
| Contract M | 🟢 있다(`distinct.length !== 1 → null`) | 🔴 **없다** | 🟢 있다 |
| 통화 가드 | 🟢 `^\s*(?:원\|₩\|won\b)` **3종** | 🔴 **없다** | 🟢 **12종**(+KRW/USD/EUR/JPY/GBP/CNY/$/€/¥/£) |
| 라벨↔값 관계 보존 | 🟢 **있다**(= D-SAME-02 ④ 출처축 재료) | 🔴 없다 | 🔴 없다 |
| 전역 정규식 안전 | 🟢 호출마다 새로 만든다(`lastIndex` 공유 사고 방지) | — | 🟢 같다 |
| 대문자화 | 🟢 중복 «판별» 만 · 원문 반환 | — | 🟢 같다 |

### 3-2. 🔵 CPO 가 지목한 두 지점 — **실행 검증**

🔴 **방법 고지** — 사용자 파일을 **복사하지 않았다**. 읽은 상수·조건을 **재구성** 해
스크래치패드에서 실행했다(sanity 통과 확인 후 측정).

| 입력 | 소유자 | 저장소 HEAD | CTO 패치 |
|---|---|---|---|
| `Article code: 01325` ← **PèPè 정상 숫자 품번** | 🟢 `"01325"` | 🟢 `"01325"` | 🟢 **`"01325"`** |
| `Product code 120 EUR` ← **오인식 대상** | 🔴 `"120"` | 🔴 `"120"` | 🟢 **`null`** |
| `Model code 120 EUR` | 🔴 `"120"` | `null`(라벨 밖) | `null`(라벨 밖) |
| `Product code 88000₩` | 🟢 `null` | 🔴 `"88000"` | 🟢 `null` |
| `Model code 88000 won` | 🟢 `null` | `null`(라벨 밖) | `null`(라벨 밖) |
| `Product code 88000` (통화 없음) | 🟢 `"88000"` | `"88000"` | 🟢 `"88000"` |
| `상품코드 B226AC009` | 🟢 **`"B226AC009"`** | 🔴 `null` | 🔴 `null` |
| `품번 01325` | 🟢 `"01325"` | 🔴 `null` | 🔴 `null` |
| `mpn: WK21A165` | 🟢 `"WK21A165"` | 🔴 `null` | 🔴 `null` |
| `Product code B226AC009. Article code B226AC033.` | 🟢 `null` | 🔴 `"B226AC009"` | 🟢 `null` |

🟢 **소유자 «자기 테스트» 가 1차 증거로 그 의도를 확정한다**(읽기만 ·
`packages/shared/src/__tests__/mi-desc-evidence-01-code-labels.test.ts` · **미커밋**):
```
:135  expect(extractLabeledProductCode("Article code: 01325")).toBe("01325");
:122  「PèPè 의 실제 품번이 **01325**(숫자만)다 ⟹ 버리면 identifier-safety 등 7건이 FAIL 한다」
:112  expect(extractLabeledProductCode("Model code 88000 won")).toBeNull();
음성대조 6종 — ①가격 N원 ②라벨 없음 ③`상품번호`는 라벨 아님 ④판매처 SKU ⑤Contract M ⑥mpn 부분일치
```

### 3-3. 🔵 **중복 개발 판정**

```
🔴 **중복이다** — 통화 가드와 Contract M 은 **양쪽에 다 있다**(내가 나중에 만들었다).
🟢 **그러나 완전 중복은 아니다** — 겹치지 않는 부분이 **양방향으로** 있다:
   소유자만 있는 것  라벨 폭(한글 4 · model code · mpn) · 라벨↔값 관계 · 음성대조 6종
   CTO 패치만 있는 것 **통화 목록 12종**(`120 EUR` 차단)
⟹ 🔵 **CPO 요구(「120 EUR 해결 + 01325 보존」)를 둘 중 «하나만» 으로는 충족하지 못한다.**
   소유자 구현 = 01325 보존 🟢 · 120 EUR 통과 🔴
   CTO 패치     = 01325 보존 🟢 · 120 EUR 차단 🟢 · 🔴 한글 라벨·mpn 을 **잃는다**
🟢 충족하는 조합은 **「소유자 구현 + 통화 목록 확장」** 하나다. 🔴 CTO 가 실행하지 않았다.
```

---

## §4. Git 이력 및 Production 반영 여부

```
product-facts.ts            이력 **14 커밋** · origin/main 에 **있다**(994줄 판)
                            🔴 미커밋 +128/-4 는 어느 커밋에도 **없다**
나머지 3건                   이력 **0 커밋**(모든 ref · `git log --all -- <path>`)
                            🔴 origin/main tree 에 **없다** ⟹ **Production 에 없다**
`extractLabeledProductCodes` 이름 기준 `-S` 검색은 **15·20 커밋** 을 낸다 —
                            🔴 그것은 «주석·문서에 그 이름이 등장한 커밋» 이고
                            **구현 커밋이 아니다**(파일 경로 기준 0 과 모순되지 않는다)
```
🔴 **교훈** — `git log -S <심볼>` 의 건수를 「구현이 있다」로 읽지 않는다. 경로 기준
(`git log --all -- <path>`)과 **같이** 본다.

---

## §5. Vercel 배포 실패 원인 분석

### 5-1. 🟢 **1차 증거로 확정된 것**(git 이력·tree)

```
b4b8e476  2026-11-22 14:05:50 +0900  feat(MI-REV-02) origin-description-evidence.ts **신설(+74)**
          import { analyzeBrandDescriptionEvidence }
            from "@commerce/crawler/src/comparison-search/brand-description-evidence";
          import { analyzeProductNameDescriptionEvidence }
            from "@commerce/crawler/src/comparison-search/product-name-description-evidence";
          🔴🔴 **그 커밋 tree 에 두 모듈이 0건**(`git ls-tree -r b4b8e476` 전수)
5513bfb5  2026-11-22 14:17:11 +0900  fix(MI-REV-02) **Production 배포 복구 — 상세설명 추출기가
          git 에 «없다»** · 그 커밋 본문에 `Module not found` **3회** 인용
간격 **11분 21초** · 바뀐 파일 2개(origin-description-evidence.ts · review-queue-wiring-02.test.ts)
```

| 지시 §6 필수 증거 | 상태 |
|---|---|
| 누락 모듈의 import 경로 | 🟢 **확정**(위 두 줄 · b4b8e476 의 원문) |
| 배포 대상 commit | 🟢 **확정** `b4b8e476`(복구 `5513bfb5`) |
| 그 파일이 배포 대상 체크아웃에 존재했는지 | 🟢 **확정 — 없었다**(tree 0건) |
| 원본 `Module not found` 로그 | 🟡 **2차 증거만** — 커밋 본문 인용 3회 + 현재 파일 머리 주석. 🔴 **Vercel 콘솔 원문은 없다**(외부 호출 금지 · CTO 가 읽을 수 없다) |
| 로컬 build 실행 당시 HEAD | 🔴 **판정 불가** — 기록이 없다 |
| 로컬 build exit code | 🔴 **판정 불가** — 「로컬 build exit 0」은 **그 주석의 서술** 이고 내가 본 로그가 아니다 |

🔴🔴 **S1 보고의 표현을 정정한다** — 나는 「로컬 build exit 0 · Vercel 배포 실패」를
**사실처럼** 적었다. 그 문장의 출처는 **코드 주석**(2차 증거)이다. 🟢 다만 **인과 자체는
1차 증거로 선다** — 배포 대상 커밋의 tree 에 import 대상이 없으면 번들러는 해결할 수 없다.

### 5-2. 🔵 인과 구조 (증거 범위 안에서)

```
untracked 모듈을 import 한 커밋이 push 됨 → Vercel 은 **저장소 tree** 로 빌드 →
모듈 해결 실패 → 배포 실패 → 11분 뒤 **import 를 떼어내는 복구 커밋**
⟹ 🔵 **「로컬에서 된다」가 Production 증거가 아니다** 는 명제가 이 저장소에서 실증됐다.
🔴 단 「로컬에서는 성공했다」는 **미확인** 이다(위 표).
```

---

## §6. 소스 소유권 판단에 필요한 미결 사항

| # | 미결 | 왜 CTO 가 못 닫는가 |
|---|---|---|
| 1 | **네 파일을 커밋할 것인가** · 커밋하면 **어느 브랜치에** | 사용자 작업물이다(헌장 §4-D) |
| 2 | `[MAIN]` 과 `wtr7` 의 **동일 사본 둘 중 어느 쪽이 정본** 인가 | mtime 만으로 복사 방향 확정 불가 |
| 3 | `[MAIN]` 의 **ahead 25 / behind 8** 을 어떻게 정리하는가 | 브랜치 전략 결정 |
| 4 | 네 체크아웃의 **미커밋 715건** 전체 처리 | 소유자만 의도를 안다 |
| 5 | `product-facts.ts` **미커밋 128줄 전체** 가 품번 축만인가(다른 변경 동반 여부) | 🟡 CTO 가 함수 둘만 읽었다 — 전체 diff 판독은 소유권 침범 소지 |
| 6 | 통화 목록 확장(`120 EUR`)을 **소유자 구현 위에** 올릴 것인가 | 수집 규칙 변경 + 타인 코드 수정 |
| 7 | wtr7 의 detached HEAD(`4d75a5da`)를 유지할 것인가 | 작업 환경 결정 |

---

## §7. CPO 결정 요청 사항

```
🔴 요청 1  **기준선 선언** — 「라벨 품번 추출의 정식 기준선은 소유자 미커밋 구현이다」를
           CPO 가 선언해 주셔야 합니다. 선언 전에는 저장소(가드 없음)가 기준선이고,
           그 상태에서 `mllc-01` D-5/D-7 **2건은 FAIL 로 남습니다**(정상 상태입니다).
🔴 요청 2  **커밋 주체 지정** — 소유자가 직접 커밋할지, CPO 가 CTO 에게 커밋을 위임할지.
           🔴 위임 없이는 CTO 가 그 파일을 만지지 않습니다.
🔴 요청 3  **통화 목록 확장 승인 여부**(소유자 구현 + 12종) — 이것이 CPO 요구
           「120 EUR 해결 + 01325 보존」을 동시에 만족하는 **유일한 조합** 입니다.
🔴 요청 4  **사본 정본 확정** — `[MAIN]` ↔ `wtr7` 중 어느 쪽을 기준으로 삼을지.
🟡 요청 5  배포 실패 1차 로그가 필요하면 **Vercel 콘솔은 CPO/CEO 만 열 수 있습니다**
           (CTO 는 외부 호출 금지 · 지금은 2차 증거까지만 제출했습니다).
```

---

## §8. 종료 조건 대조

| 지시 §8 | 결과 |
|---|---|
| 조사 대상 4건 모두 위치 확인 | 🟢 **4/4**(체크아웃 7 전수 · origin/main tree 포함) |
| 사용자 worktree 변경 0 | 🟢 **0**(읽기만 · `git status` 204건 그대로) |
| 운영 소스 변경 0 | 🟢 **0** |
| 보호 artifact 29/29 | 🟢 **29/29** |
| 작업트리 변경 여부 확인 | 🟢 [CTO] dirty 1 = 이 지시서 v2 누적분(운영 0) |
| 배포 실패 인과 증거 첨부 | 🟢 1차(§5-1) + 🔴 판정 불가 2건 명시 |
| 미결정 사항 명시 | 🟢 §6 7건 · §7 요청 5건 |

---

## 부록 A. D-PHANTOM-01 — 헌장 §5-D 변경 전후 diff (CPO 요구)

```diff
@@ -416,8 +416,17 @@ Production 결과 재현
 
 🔴🔴 **추출과 판정 반영은 «별개 단계» 다**:
 ```
-상세설명 증거 «추출»          🟢 구현돼 있다 — `brand-description-evidence.ts`(302줄) ·
-                             `product-name-description-evidence.ts`(310줄) · 관찰 전용
+상세설명 증거 «추출»          🟡 **커밋되지 않았다**(S1 실측 2026-12-12) —
+                             `brand-description-evidence.ts`(302줄) ·
+                             `product-name-description-evidence.ts`(310줄)이
+                             **사용자 worktree 에만** 있고 **git 에는 없다**
+                             (`git log --all -- <path>` **0 커밋** · 모든 ref 조회 0)
+                             🔴 ⟹ 저장소·**Production 에는 없다**(과거 Vercel
+                                `Module not found` 배포 실패 · 기록은
+                                `pipeline/commerce/origin-description-evidence.ts` 머리 주석)
+                             🔴 ⟹ 그 둘을 import 하는 **테스트 3파일이 로드되지 않는다**
+                             🔵 커밋 여부는 **소유자/CPO 결정**(헌장 §4-D — CTO 는
+                                사용자 파일을 커밋하지 않는다) · 줄 수 302/310 은 **정확하다**
 운영 SAME 판정 «반영»         🔴 **연결되지 않았고 계약이 잠근다**
                              (`brand-1-description-evidence.test.ts:257` —
                               운영 owner 소스에 그 함수 이름이 있으면 FAIL)
```

🔴 **변경 범위** — `CLAUDE.md` **한 블록**(+11/-2 · 커밋 `87fa2a0a` 단독) · 다른 보호 문서 **0** ·
줄 수(302/310)는 **고치지 않았다**(정확했다) · 바꾼 것은 **상태 표기와 범위** 뿐이다.

---
---

# 보완 (v3 PART 2 · 5 · 6) — 2026-12-12

## §9. MAIN ↔ wtr7 정본 조사 (읽기 전용)

### 9-1. ① 대상·관련 파일 전체 SHA-256 — 🟢 **바이트 동일**

| 파일 | [MAIN] | [wtr7] | 판정 |
|---|---|---|---|
| `product-facts.ts`(작업파일) | `7ac1304b21e12842680b…` | `7ac1304b21e12842680b…` | 🟢 동일 |
| `brand-description-evidence.ts` | `3f5475411d0ad44c9682…` | `3f5475411d0ad44c9682…` | 🟢 동일 |
| `product-name-description-evidence.ts` | `b0ab6e99492eeabaab34…` | `b0ab6e99492eeabaab34…` | 🟢 동일 |
| `MI-KIDS-TRIAGE-FEASIBILITY.json` | `d0889795faf8bdddc58a…` | `d0889795faf8bdddc58a…` | 🟢 동일 |
| `mi-desc-evidence-01-code-labels.test.ts`(소유자 테스트) | `a1e1e6aae5190483eed2…` | `a1e1e6aae5190483eed2…` | 🟢 동일 |
| `origin-description-evidence.ts` | `9ed68e0f5a980ef9…` | `fdee2a348a915d06…` | 🟡 **줄끝만 다름**(LF 변환 시 둘 다 `9ed68e0f` · HEAD blob `320f3224` 동일 · porcelain clean) |

🔵 마지막 줄이 **방법론 경고** 다 — **작업파일 해시는 CRLF 때문에 「다르다」고 거짓말한다.**
그래서 이 보고의 모든 동일성 판정은 **LF 정규화 후** 또는 **blob OID** 로 했다.

### 9-2. ② 미커밋 diff — 🟢 **내용 동일 · 🔴 «상태» 가 다르다**

```
base blob      양쪽 **d4e8e2cf79f816eb…** (동일 · origin/main 과도 동일)
diff 내용      양쪽 **3b54c9e98c6b8560…** (index 줄 제외 · LF 정규화) ⟹ 🟢 **바이트 동일**
규모           +128 / -4 (양쪽 동일)
🔴🔴 그런데 **스테이징 상태가 다르다**:
   [MAIN] porcelain `[ M]`  → unstaged **+128/-4** · staged **0건**
   [wtr7] porcelain `[M ]`  → **staged +128/-4** · unstaged 0 · 🔵 **staged 총 33건**
⟹ wtr7 쪽은 **`git add` 가 실행된 상태**(커밋 직전 단계) 이고 MAIN 은 작업 중 상태다.
🔴 단 이것으로 **복사 «방향» 을 확정할 수 없다** — ⒜ wtr7→MAIN 파일 복사면 인덱스는
   따라오지 않아 MAIN 이 unstaged 로 보이고 ⒝ MAIN→wtr7 이면 wtr7 에서 누군가 add 한 것이다.
   **둘 다 이 관측과 양립한다.**
```

### 9-3. ③ 공통 / 추가 파일 차이

```
[MAIN] 204건 · [wtr7] 219건 · **공통 172건** · MAIN 에만 32 · wtr7 에만 47
🟢 공통 **표본 12건 / 12건이 내용 동일**(LF 정규화) ⟹ **대량 복제** 다(독립 개발이 아니다)
세부   [MAIN] staged 0 · unstaged 34 · untracked 171
       [wtr7] staged **33** · unstaged 3 · untracked 140
```

### 9-4. ④ 관련 테스트·import 관계

| 축 | [MAIN] | [wtr7] |
|---|---:|---:|
| `brand-description-evidence` 참조 파일 | 2 | 2 |
| `product-name-description-evidence` 참조 파일 | 5 | 5 |
| `extractLabeledProductCodes` 참조 파일 | **7** | 6 |

🔵 **차이 1건** — `apps/admin/.../__tests__/tennis-code-gap-live.test.ts` 가 **MAIN 에만** 있다.
⟹ MAIN 쪽이 **그 축에서 한 걸음 더 나가 있다**(테스트가 하나 더 있다).

### 9-5. ⑤ 변경 목적 및 완성도 (소유자 자료 · 읽기만)

```
목적     라벨 품번 추출의 **라벨 폭 확장 + 라벨↔값 관계 보존 + 가격 오인식 차단**
완성도   🟢 자기 테스트 **10개 it()** 를 동반한다(음성대조 6종 포함) ·
         🟢 숫자형 품번 허용을 **실측 근거**(PèPè `01325` · 7건 FAIL)로 설명 ·
         🟢 전역 정규식 `lastIndex` 공유 사고를 **선례와 함께** 방어
🔴 **실행 검증은 못 했다** — 그 체크아웃에서 vitest 를 돌리면 산출물을 다시 쓴다(PART 1 위반).
   ⟹ 「테스트가 통과한다」로 적지 않는다. 적을 수 있는 것은 **「테스트가 존재한다」** 까지다.
```

### 9-6. ⑥ 복제인가 독립 개발인가 — **증거**

```
🟢 복제 쪽 증거(강함)
   ⒜ 대상 4건 + 소유자 테스트가 **64자 SHA 전건 일치**
   ⒝ 미커밋 diff 가 **바이트 동일**(index 줄 제외)
   ⒞ 공통 172건 중 표본 12/12 **내용 동일**
   ⒟ 🔵 **wtr7 의 detached HEAD `4d75a5da` 가 `uird-deploy-01` «에만» 포함** 된다
      (origin/main 에 없다) ⟹ wtr7 는 **MAIN 브랜치 계보의 한 지점** 이다
🟡 방향 정황(비결정적 · 단독 근거로 쓰지 않는다)
   mtime  [MAIN] 11-08 15:12/15:16 · 12-06 10:57   [wtr7] 12-05 22:03/22:03/22:14
   참조   MAIN 에 테스트 1건이 더 있다(9-4)
🔴 반대 방향을 배제하는 증거는 **없다**
```

### 9-7. 🔵 **결론 — 「공동 개발물」이 아니라 「복제」이고, 정본은 «판정 불가» 다**

```
판정  **판정 불가**(네 선택지 중)
🟢 확정된 것  **독립 개발이 아니다** — 같은 작업물의 사본 둘이다
🔴 확정 못 한 것  어느 쪽이 정본인가 · 복사 방향 · wtr7 의 staged 33건이 의도된 커밋 준비인지
🔵 그런데 **정본 질문의 실질 중요도는 낮아졌다** — 두 사본의 **내용이 같으므로**
   「무엇을 기준선으로 삼을까」는 **내용 선택 문제가 아니라 «어느 체크아웃에서 커밋할까»** 다.
   🔴 그 선택은 소유자/CPO 몫이다(CTO 는 커밋 권한이 없다 · v3 ②).
```

### 9-8. ⑦ 정본 확정에 필요한 **사용자 결정 사항**

```
① wtr7 의 **staged 33건** 이 「커밋하려던 묶음」인가, 중단된 실험인가
② MAIN 에만 있는 32건 · wtr7 에만 있는 47건 중 **살려야 할 것** 이 무엇인가
③ wtr7 을 detached(`4d75a5da`)로 계속 둘 것인가
④ 🔵 **선례를 따를 것인가** — 아래 §10
```

---

## §10. 🔵🔵 **이 문제에는 이미 선례가 있다** (CPO ② 판정 재료)

`4d75a5da chore(S-1): 핵심 식별 두 모듈을 «기준선» 으로 보존한다 — 로직 변경 0`
(2026-12-02 · `uird-deploy-01` 에 포함 · origin/main 에는 **없다**)

그 커밋 본문이 **같은 종류의 문제와 그 처리 범위** 를 적어 뒀다(원문 요지):
```
대상   origin-value-locator.ts(175줄) · core-identification.ts(234줄)
사유   🔴 두 파일이 **untracked 였고 HEAD 사본도 stash 도 없었다** ⟹ 감사가 찾은 결함 둘을
       **고칠 수도, 되돌릴 수도 없었다**
범위   🔵 **기준선 보존만** — 「로직 승인 · 테스트 통과 · 운영 배선 승인 · 배포 승인」을
       **의미하지 않는다** · 내용은 **한 글자도 바꾸지 않았다**
```
🔵 **D-UNCOMMITTED-01 의 네 파일은 그때와 같은 상태다.** 그래서 선택지가 하나 더 생긴다 —
**「로직 승인 없이 기준선만 보존하는 커밋」**. 🔴 **CTO 가 고르지 않았고 실행하지 않았다**
(v3 ②가 커밋 권한을 주지 않았다). 🔵 CPO 가 그 범위로 승인하면 **되돌림 기준선이 생긴다**.

---

## §11. PART 5 — S1 종료 조건 **8항 평가** (🔴 판정은 CPO)

| # | 항목 | CTO 평가 | 근거 |
|---:|---|---|---|
| ① | D-SAME-02 설계 완료 | 🟢 **완료** | S1 보고 §2 — 6항목 중 gap 3개 특정 · 최소 설계 3 · 테스트 계획 6축 · 🔴 소급 불가 명시 |
| ② | D-CODE-M 통합안 완료 | 🟡 **설계 완료 · 적용 불가** | 이번 `D-CODE-M_INTEGRATION_PROPOSAL.md` · 🔴 기준선 선언·커밋 주체가 선행 |
| ③ | D-PHANTOM-01 문서 정정 | 🟢 **완료** | 커밋 `87fa2a0a` 단독 · diff 부록 A · 다른 보호 문서 0 |
| ④ | D-FIXTURE-01 보류 유지 | 🟢 **유지** | 추가·교체 0 · 🔵 원인이 「미커밋」으로 밝혀져 D-UNCOMMITTED-01 에 합류 |
| ⑤ | 회귀 15건 분류 유지 | 🟢 **유지** | 분류 변경 0 · 수정 0 · 제품 회귀 0 근거(origin/main 대비 운영 소스 1개 · 참조 0) |
| ⑥ | 보호 artifact 29/29 | 🟢 **29/29** | 이번 작업 전·후 확인 |
| ⑦ | 작업트리 상태 | 🟢 **clean**(커밋 후) · 운영 소스 변경 0 | — |
| ⑧ | 세 공정률 산정 기준 유지 | 🟢 **유지** | 45.2 / 53.2 / 22.7 · 🔴 이번 조사로 **변경 0** |

🔵 **CTO 가 보는 잔여 게이트는 둘** 이다 — **②(기준선 선언 + 커밋 주체)** 뿐이고, ①③④⑤⑥⑦⑧은
닫혀 있다. 🔴 **S1 종료 선언은 하지 않는다**(v3 PART 5).

---

## §12. PART 6 — S2 **읽기 전용 조사 설계** (제출만 · 구현 0)

전략 우선순위 2 = **「후보 탐색 비저장 및 동일상품만 저장」**. 🔴 저장 동작 변경 **금지** 이므로
설계는 **경계가 지금 어디에 그어져 있는지 읽는 것** 까지다.

```
S2-R1  저장 경계 owner 전수   `isTransientShopId` 가드 · `TRANSIENT_SHOP_IDS` 집합 ·
                             `upsertDomesticProductLink` 앞 가드 · `candidate_reviews` 쓰기 경로
                             → **「후보가 DB 로 가는 문」이 몇 개인가** 를 센다(소스 전수)
S2-R2  비저장 축 검증         일시 생산자별로 그 가드를 **실제로** 통과하지 못하는지
                             (운영 함수 호출 · HTTP 0 · DB 0 · 기존 계약 재사용)
S2-R3  「동일상품만 저장」 대조  영속 `candidate_reviews` 381행의 verdict 분포 ↔ 「동일상품만」 정책
                             → 🔴 **지금 무엇이 저장돼 있는가** 를 사실로 적는다(판정 변경 0)
S2-R4  이중 집계 경계          비transient → `domesticCompetition` ↔ transient sink →
                             `candidateDomesticPrice` 두 경로가 **겹치지 않는지** 계약으로 확인
S2-R5  산출물                 `reports/S2-R_STORAGE_BOUNDARY_SURVEY.md`(사실 기록 · 변경 0)
🔴 금지 그대로 — 저장 동작 변경 · 새 생산자 · migration · DB 쓰기 · 정책 집행
🔵 선행 조건 **없다** — D-UNCOMMITTED-01 결정과 **독립** 이다(읽기 전용이므로)
```
