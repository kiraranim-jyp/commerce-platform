# v5 PART 1 — 9건 실패 개별 판정 (CTO 실행 기록)

작성 2026-12-12 · 지시 근거 `docs/project-management/cpo/CTO_WORK_ORDER.md` §v5 PART 1
🔴 이 문서는 **실행 결과** 다. 추정으로 채운 칸이 없다.

---

## 0. 방법 — 같은 안전 검증을 **두 트리에서** 돌렸다

CPO 요구: 「기준선과 PR HEAD 에서 동일한 안전 검증을 실시해 각각의 결과를 비교」.

```
기준선 트리   C:/wtbase-v5   detached @ origin/main  1e0ada70   (node_modules 14 junction)
PR HEAD 트리  C:/wthead-v5   detached @ a4b83430                (node_modules 14 junction)
실행          apps/admin 에서 ./node_modules/.bin/vitest run --reporter=basic <4 필터>
```

🔴 두 트리 모두 **사용자 체크아웃이 아니다**(MAIN·wtr7 은 손대지 않았다).

| | 기준선 `origin/main` | PR #9 HEAD |
|---|---|---|
| Test Files | **4 failed** | **4 failed** |
| Tests | **9 failed / 76 passed (85)** | **9 failed / 76 passed (85)** |
| 실패 테스트 이름 | 아래 9건 | **같은 9건** |

🟢🟢 **⟹ 9건 전부 「선재 실패」로 확정됐다**(추정이 아니라 실행). CPO 가 「⑤에 해당하는
6건은 선재 실패라고 아직 확정할 수 없다」고 보류한 그 질문의 답이다.

🔴 **그러나 「선재」가 「고치지 않아도 된다」는 뜻이 아니다.** 아래에서 건별로 가른다.

---

## 1. 건별 판정

### ① p0channel03-step6-coupang-probe — **2건** · 잘못된 테스트 계약 · **수정 완료**

| 축 | 값 |
|---|---|
| origin/main | FAIL (2) |
| PR #9 HEAD | FAIL (2) — 같은 2건 |
| 실패 단언 | `:192 toContain("전체\n> JSON 전문을 전송")` · `:224 toContain("이 조사의\n범위가 아니다")` |
| 원인 | 🔴 대상 문서 `docs/p0-channel-03-step6-coupang-update-survey.md` 가 **CRLF 163줄 / LF 0** (실측)인데 단언이 **`\n` 을 박아** 두었다 ⟹ `toContain` 이 구조적으로 영원히 실패한다 |
| 실제 운영 코드 영향 | **없다.** 그 테스트는 `docs/*.md` 문자열만 읽는다 — 운영 경로·payload·판정에 닿지 않는다 |
| 수정 필요 | 🟢 **필요** — 「문서가 그 결론을 적어 두었다」는 단언의 **뜻은 옳다**. 틀린 것은 줄끝 가정뿐이다 |
| 수정 방식 | 읽는 자리에서 `replace(/\r\n/g, "\n")` **1회 정규화**. 🔴 문서를 고치지 않았고 단언의 글자도 바꾸지 않았다 |
| 기존 계약 보존 | 🟢 같은 파일의 다른 단언 전부 유지(삭제 0 · skip 0 · 기대값 변경 0) |

### ② mi-sourcing-market-price-integration B-6 — **1건** · 잘못된 테스트 계약 · **수정 완료**

| 축 | 값 |
|---|---|
| origin/main | FAIL (1) |
| PR #9 HEAD | FAIL (1) — 같은 1건 |
| 실패 단언 | `expect(conv).not.toContain('!== "KR"')` |
| 원인 | 🔴 `INTEL.indexOf("\n}\n")` 가 **CRLF 파일에서 −1** ⟹ `slice(at, -1)` 이 **파일 끝까지** 삼켜 대상 함수 밖 300줄 뒤의 `!== "KR"` 를 잡았다. 그 함수 본문에는 **0건** 이다 |
| 실제 운영 코드 영향 | **없다**(소스 문자열 검사) — 🔴 단 **가드가 엉뚱한 구간을 보고 있었다**는 사실 자체가 결함이다 |
| 수정 필요 | 🟢 **필요** |
| 수정 방식 | `strip()` 이 읽는 자리에서 **줄끝 정규화 먼저**. 🔴 단언은 그대로 |
| 비공허 확인 | 🟢 **변이로 증명** — 대상 함수 본문에 `!== "KR"` 를 심으니 **1 FAIL**(수정 전에는 심어도 잡지 못했다) → 바이트 복구 |

### ③ identity-evidence-api-1 — **3건**(①-a ①-b ①-c) · 잘못된 테스트 계약 · **수정 완료**

| 축 | 값 |
|---|---|
| origin/main | FAIL (3) |
| PR #9 HEAD | FAIL (3) — 같은 3건 |
| 실패 모양 | BRAND 축이 `'MISSING'` (기대 `PRESENT` / `CONFLICT`) |
| 원인 | 🔴🔴 fixture 가 `originFactsFromIdentityDna({ …, description: {...} } **as never**)` 로 **`ProductIdentityDna` 에 없는 칸** 을 넣었다(칸 전수 확인: DNA 17칸에 `description` 없음) ⟹ `productFactsFromIdentityDna` 가 옮길 것이 없어 `facts.description` 이 **빈 채로** 나오고 `attachProductEvidence` 가 BRAND·PRODUCT_NAME 증거를 **하나도 만들지 못한다** |
| 실제 운영 코드 영향 | **없다** — 운영 추출·판정은 정상이고, 실패는 **fixture 가 운영이 도달할 수 없는 상태를 그린 것** 이다 |
| 수정 필요 | 🟢 **필요** |
| 수정 방식 | 운영이 실제로 쓰는 조립으로 바꿨다 — `identityDnaFromFields(…)`(실제 DNA 빌더 · `as never` **0**) → `originFactsFromIdentityDna` → `attachProductEvidence({ ...facts, description })`. 🟢 그 마지막 모양은 운영 `product-url-facts.ts:428` 과 **같다**. 🔴 **단언은 한 글자도 바꾸지 않았다** |
| 기존 계약 보존 | 🟢 ①-a~①-c 의 단언 전부 유지(한글↔라틴 거짓 CONFLICT 해소 축이 그대로 검증된다) |

🟡 **그리고 이 과정에서 구조적 사실 하나가 드러났다(고치지 않았다)**:
```
ProductIdentityDna 에 description 칸이 **없다** ⟹ DNA 로만 만든 «원상품» facts 는
설명문 유래 증거(BRAND · PRODUCT_NAME)를 **구조적으로 가질 수 없다.**
그 칸을 채우는 운영 경로는 seller-facts.ts(후보)와 product-url-facts.ts(URL) **둘뿐** 이다.
🔴 DNA 계약을 넓히는 것은 v5 PART 4 가 그은 범위 밖 ⟹ **CPO 판정 사안으로 올린다.**
```

### ④ sprint3-gate-gt-precision — **3건**(B-2 B-3 E-1) · 🔴 **고치지 않았다 · CPO 판정**

| 축 | 값 |
|---|---|
| origin/main | FAIL (3) |
| PR #9 HEAD | FAIL (3) — 같은 3건 |
| 실패 단언 | `V1.fp` 기대 3 ↔ 실제 **5** · `V2.fp` 기대 2 ↔ **4** · `newFalseSame` 기대 `["C20","C25"]` ↔ **`["C22","C19","C20","C25"]`** · `originDescription` 기대 33 ↔ **0** |

🔴🔴 **원인을 실행으로 확정했다 — 그 숫자는 「MAIN 미커밋 트리에서만」 재현된다**:

```
artifact docs/MI-REEVAL-STEP5-SHADOW.json 의 값(전 체크아웃 대조)
  MAIN(사용자)      V1.fp=3 V2.fp=2 newFalseSame=[C20,C25] originDesc=33  117,722B  ← 테스트 기대와 **일치**
  wtr7(사용자)      같음                                                  117,722B
  origin/main       V1.fp=5 V2.fp=4 newFalseSame=[C22,C19,C20,C25] =0     119,453B  ← 보호 목록의 그 해시
  내 체크아웃        같음                                                  119,453B

산출기(`mi-reeval-05-shadow.test.ts`)를 **두 트리에서 직접 재실행**:
  origin/main 트리 재산출  V1.fp=5 V2.fp=4 [C22,C19,C20,C25] originDesc=0
  PR HEAD 트리 재산출      **동일**
⟹ 🔴 **내 가설(「v4 보존 커밋이 이 숫자를 바꾼다」)은 반증됐다.**
⟹ 🔴 그 기대값은 MAIN 의 **다른 미커밋 변경**(204건 중 comparison-search 다수)이 있어야
     재현된다 ⟹ **저장소에서는 입력이 없어 재현 불가** 다.
```

| 축 | 값 |
|---|---|
| 실제 운영 코드 영향 | **없다** — 저장된 측정 artifact 의 숫자를 읽는 계약이다 |
| 수정 필요 | 🔴 **CTO 가 판단하지 않는다.** 두 길이 서로 반대 방향이다 — ⒜ 기대값을 5/4 로 바꾸면 **MAIN 미커밋 작업이 커밋될 때 다시 깨진다** ⒝ artifact 를 MAIN 판으로 바꾸면 **보호 artifact(29건 중 1건)를 훼손** 한다(S0 금지) |
| 그래서 한 것 | **아무것도 바꾸지 않았다** — 테스트 삭제 0 · skip 0 · 기대값 변경 0 · artifact 변경 0 |

🔴 **「선재 실패니까 무해하다」로 적지 않는다.** 이 3건은 **저장소의 측정 기록과 테스트가
서로 다른 판을 보고 있다**는 사실을 드러낸다. 해소는 「MAIN 의 그 미커밋 작업을 커밋할
것인가」라는 **CPO 결정** 에 달려 있다.

---

## 2. 결과 요약

| 파일 | 건수 | 분류 | 조치 |
|---|---:|---|---|
| p0channel03-step6 | 2 | 잘못된 테스트 계약(CRLF) | 🟢 수정 |
| mi-sourcing B-6 | 1 | 잘못된 테스트 계약(CRLF slice) | 🟢 수정 + 변이 확인 |
| identity-evidence-api-1 | 3 | 잘못된 fixture(도달 불가 상태) | 🟢 수정 |
| sprint3-gate | 3 | 🔴 저장소에서 재현 불가(MAIN 미커밋 의존) | 🔴 보류 · CPO 판정 |
| **합계** | **9** | | **6 수정 · 3 보류** |

```
수정 후 실행   3 files / **53 passed · 0 failed**
운영 코드 변경  **0**(이 PART 에서) — 고친 것은 테스트의 **읽기 방식과 fixture 조립** 뿐이다
삭제·skip      **0**
```

🔴 **실제 운영 코드 결함은 이 9건에 없었다.** 그래서 「제품 코드에서 해결」 항목은 해당 없음이다
— 단 ③에서 드러난 **DNA 계약의 구조적 공백** 은 별건으로 올린다.
