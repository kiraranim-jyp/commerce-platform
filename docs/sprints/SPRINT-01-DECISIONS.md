# SPRINT 01 — 결정 및 보류 사항

2026-12-12 · 🔴 **CTO 는 아래 어느 것도 스스로 집행하지 않았다**(CPO: 「정책 집행은 별도 승인 전 금지」).

---

## A. CPO 가 이미 내린 처리 방향 (S0 검토) — 이번에 수행한 것

| ID | CPO 방향 | S1 결과 |
|---|---|---|
| D-SAME-01 | 기존 판정 구조 보존, 정책 차이 확인 | 🟢 확인 완료 — 차이 둘(어휘 · 집계 자격) · 구조 변경 0 |
| D-SAME-02 | **반사실 측정 선행** | 🟢 측정 완료 — §3-C · 🔴 **결정 대기** |
| D-SET-01 | 한국어 세트 패턴 측정 선행 | 🔴 **측정불가**(분모 0) — §4 · 분모 확보가 선행 |
| D-TEST-01 | 비파괴 회귀 체계 최우선 | 🟢 **완료**(러너 + 계약 5 + 변이 5) |
| D-DOC-01 | START-HERE 포인터 수정 승인 대상 | 🟡 **최소 diff 제시**(8줄 추가 · 삭제 0 · 격리 커밋) |
| D-SAME-03 / D-DOC-02 / D3 | 상세 내용 확인 후 결정 | ⏸ S1 범위 밖 — S0 결정 문서 유지 |

---

## B. 🔴🔴 D-SAME-02 — 결정에 필요한 숫자가 나왔다

```
현행           KR 41행 → 확정 **1**(KRW 88,000) · 추정 **34**(KRW 88,000~138,000) · 자격미달 6
반사실(추정 제외) KRW **1건(88,000)** 만 남는다 ⟹ 최저 = 최고 ⟹ **「가격대」가 사라진다**
복구 경로       🔴 **지금 비어 있다** — KR 41행의 CEO 확정 SAME **0건**
근거 분해       PRESUMED 275 중 **품번+상품명 66(24%)** · 상품명만 139 · 브랜드+상품명 5 · 근거없음 65
```

🔴🔴 **그래서 「PRESUMED_SAME 전체를 빼기」는 D1 의 뜻이 아니다** — 품번 근거를 들고 있는
66건까지 같이 빠진다. 🔴 그리고 「브랜드+상품명 = 5건」도 그대로 적용 대상 수로 쓸 수 없다
(`match_reasons` 문자열 유래 분류의 한계 · §3-B).

🟡 **선택지 셋 (🔴 CTO 가 고르지 않았다)**
```
⒜ 축을 «근거» 로 가른다   품번 근거가 있는 보류는 집계에 남기고, **식별 근거가 상품명뿐인**
                         보류만 셀러 확인 전까지 뺀다
                         🔴 선행 — 「근거」를 `match_reasons` 문자열이 아니라 **축 객체로 영속화**
                            해야 한다(지금 그 칸이 없다) ⟹ 저장 변경 = D3 와 만난다
⒝ 표시 층에서만 가른다     집계는 그대로 두고 **1차 결론 숫자에서** 추정을 빼고 2차에 남긴다
                         🟢 저장·판정 변경 0 · 🔴 「국내 시장가」의 정의가 화면마다 갈릴 위험
⒞ 현행 유지 + 표준 개정    표준 §5.2 ②(PRESUMED 허용)를 유지하고 D1 의 그 줄을 표준에 맞춘다
```

---

## C. 🔴🔴 D-CODE-M (신규) — Contract M 과 통화 가드가 **코드에 없다**

```
약속  `seller-facts.ts:390` — 「복수면 **null**(Contract M) · 값 뒤가 통화면 **버린다**」
실제  `extractLabeledProductCode`(product-facts.ts:886)는 **정규식 한 번 · 첫 일치 반환** 이다
실측  "Product code B226AC009. Article code B226AC033." → **"B226AC009"**  (약속: null)
      "Product code 88000₩"                           → **"88000"**      (약속: null)
⟹ 🔴 **가격 숫자가 `brandModelCode` 로 들어갈 수 있다** — Identity 오염 경로다
```

🔴 **CTO 가 둘 중 어느 쪽도 하지 않았다** — ⒜ 가드 구현은 **품번 해석 변경**(표준 §3.4
Identity 변경 7조건 · 정책 집행 금지) ⒝ 테스트 완화는 **보호를 지우는 것** 이다.
🟡 그리고 ⒜ 를 하면 **해석 수가 112 에서 더 줄 수 있다** — 영향 측정이 선행이다.

---

## D. 🔴 D-PHANTOM-01 (신규) — 헌장이 **없는 구현** 을 완료로 적고 있다

```
`CLAUDE.md §5-D` 「상세설명 증거 «추출» 🟢 구현돼 있다 —
   brand-description-evidence.ts(302줄) · product-name-description-evidence.ts(310줄)」
실측  두 파일 모두 **HEAD · origin/main · uird-deploy-01 · 전체 커밋 이력에 없다**
영향  3 테스트가 그 모듈을 import 해 **로드되지 않는다**(typecheck 잔여 3건의 전부)
```
🔴 CTO 는 헌장을 고치지 않았다(문서 정정은 CPO 산출물). 🔴 모듈도 만들지 않았다.

---

## E. 🟡 D-FIXTURE-01 (신규) — 누락 입력 파일

`docs/MI-KIDS-TRIAGE-FEASIBILITY.json` 이 **커밋된 적 없다**(세션 임시 산출물 의존).
영향 = `a-identity-axis` 1 + `c-candidate-quality` 2 = **ENOENT 3건**.
🟡 선택지 — ⒜ 그 측정을 **재생성해 커밋** ⒝ 두 하니스를 **자기만료 skip** 으로 ⒞ 삭제.
🔴 CTO 가 고르지 않았다 — 「없는 데이터를 만들기」도 「계약 지우기」도 결정 사안이다.

---

## F. 별도 이슈로만 기록 (🔴 S1 범위에 넣지 않았다)

| 이슈 | 사실 |
|---|---|
| `identity-evidence-api-1` ①-a/b/c | 브랜드 등록부 조회가 `MISSING` — 한글↔라틴 브랜드 비교 축(3 FAIL) |
| `mi-sourcing-market-price-integration` B-6 | 계약은 「시장으로 거르지 마라」, 구현은 `!== "KR"` 로 **거른다** — **양쪽이 반대** |
| `sprint3-gate-gt-precision` B-2/B-3/E-1 | preserved 산출물 상태 의존(3 FAIL) |
| `p0channel03-step6` | `docs/` 문서 본문 문자열 단언(2 FAIL) |
| 미머지 브랜치 25+ | 특히 `uird-deploy-01` **22커밋**(PHASE A~D · MI-CIE-02 · MI-COLOR-SCOPE-01) |

---

## G. 이월 (CARRIED OVER)

| 항목 | 다음 단계 |
|---|---|
| D1 정책 집행 | **D-SAME-02 결정 뒤** |
| D2 한국어 세트 측정 | **분모 확보 뒤**(새 수집 = CPO 결정) |
| WU-154 STEP 2·3 | **S4 선행** — CEO 클릭 1건 + 읽기 전용 DB 조회 수단 결정 |
| Contract M | **D-CODE-M 결정 뒤** |
| 누락 fixture | **D-FIXTURE-01 결정 뒤** |

---

## H. 🔵 D-SAME-02 ⒜ 변경 이력 — MI-D1-P3-ALIGN (CPO 승인 2026-12-13)

| 항목 | 내용 |
|---|---|
| 이전 결정 | ⒜ 품번 근거가 있는 보류(`TEXT_CONFIRMED` + 근거축 `MODEL_CODE`)는 국내 가격 집계에 남긴다(`CODE_CONFIRMED`). 근거: 보류 275건 중 「품번+상품명」 66건(24%) — `match_reasons` 문자열 분류 · 국내·해외 혼합 분모 |
| 변경 | 시스템 자동 `CODE_CONFIRMED` 는 판정 엔진의 식별자 등급 `EXACT_IDENTIFIER` / `STRONG_IDENTIFIER` 일 때만. `TEXT_CONFIRMED` 는 품번 축이 있어도 `NAME_ONLY`(집계 제외) |
| 변경 이유 | 판정 엔진(`match-truth.ts`)은 품번이 일치해도 관측 차이 · `PRESUMED_SAME` 보류 · 색상 미확인이면 식별자 등급을 «보류» 한다. 이전 분기는 그 보류를 D1 이 되살렸다. 실측(MI-CATEGORY-CF-01 · MI-D1-CODE-REUSE-01): 스타일 단위 품번 Main Story `AW26MS185`(Grey Melange · Rose Shadow · Conker Stripe)에서 CEO DIFFERENT 후보(donokids 3362912)가 그 분기로 집계 자격을 얻었다 |
| 유지(변경 없음) | 브랜드 미확인·불일치 차단 · 판매자 DIFFERENT 우선 · 판매자 SAME(`SELLER_REVIEW`) · `verified` 분기(`JUDGEMENT_AUTO_CONFIRM` 명칭 포함) · `NAME_ONLY` 제외 · B 정규화 · Identity 8축 |
| 보존 확인 | 골든 Pèpè(foretforet `PP24KASHE1195NER` · `STRONG` + 교차판매처 `SIMILAR`) 자격 유지 · 판매자 확정 C2 유지 |
| 채택하지 않은 안 | P1(교차판매처 SAME 만) — 골든 Pèpè 를 잃는다 · P2(재사용 관측 시 보류) — 보조 방어로만 유지, 미구현 · P3 문자 그대로 — 차단 사유가 빈 C3 를 막지 못한다 |
| 영향 | 레거시 링크 90행 / 고유쌍 25(집계 가능 15) 결과 변화 0 — 폴백 입력에 근거축이 없어 그 분기가 애초에 발동하지 않았다. 새 가격 확인부터 「보류 + 품번 축」 후보가 국내 집계에서 빠진다(측정 국내 6 URL 중 1건 · miniboutique). 과거 데이터 소급 수정 0 |
| 별도 추적(해결 아님) | ① `JUDGEMENT_AUTO_CONFIRM` 출처 표기 혼선(레거시 3쌍) ② CEO DIFFERENT 일부 운영 DB 미저장 ③ T6(miniboutique) 정답 미확인 ④ Main Story 외 브랜드 품번 재사용 미확인 |
| 계약 | `s2-1-domestic-aggregation-eligibility` ③ · `v8-persistent-provenance` ⑤ 방향 전환 · 신규 `mi-d1-p3-align.test.ts` |
