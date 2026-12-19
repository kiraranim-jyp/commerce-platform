# C27-EVIDENCE-CLASSIFICATION-01 — C27 브랜드 근거를 `PAGE_TITLE_ALIAS` 로 구분 (2026-12-16)

기준 커밋: `eb8a7693`(C14-HOLD-NEXT-01). 🔴 운영 코드 변경 0 · DB 0 · 배포 0 · 네트워크 0.

## 1. CPO 결정

- C27(beaumonde) SAME 회복 1건은 인정한다.
- 근거는 **`PAGE_TITLE_ALIAS`** 다. **`PAGE_BRAND_FIELD`** 와 구분해서 기록한다.

## 2. 기존 구조 조사 — 새 필드·enum 은 필요 없었다

`EvidenceItem`(`packages/shared/src/product-facts.ts`)에 이미 세 칸이 있다:
`origin`(PAGE · SEARCH_SNIPPET · AI_ESTIMATE) · `location`(OG_TITLE · HTML_TITLE · H1 · JSON_LD · META_BRAND · EMBEDDED_JSON …) · `method`.
운영 추출기 `extractPageEvidence`(`product-evidence.ts`)는 제목 자리의 별칭 브랜드를 `method: "alias:<자리>"` 로, 브랜드 칸은 `json-ld:brand` · `meta:<key>` · `embedded:<key>` 로 이미 따로 적는다.

| CPO 분류 | 기존 칸의 조합 |
|---|---|
| `PAGE_BRAND_FIELD` | origin `PAGE` · location `JSON_LD` / `META_BRAND` / `EMBEDDED_JSON` |
| `PAGE_TITLE_ALIAS` | origin `PAGE` · location `OG_TITLE` / `HTML_TITLE` / `H1` · method `alias:*` |
| `SEARCH_SNIPPET` | origin `SEARCH_SNIPPET` (페이지 확인값 아님) |
| `AI_ESTIMATE` | origin `AI_ESTIMATE` (페이지 확인값 아님) |

- 분류는 테스트 안의 **읽기 전용 해석**이다. 운영 코드에 새 이름을 들이지 않았다.
- 기원이 없는 항목은 `UNRECORDED` 로 두고 페이지로 세지 않는다.
- 판정 입력(`facts.brand`)에는 출처 칸이 없다. `brandFromHtml` 이 브랜드 칸을 먼저 보고, 없을 때만 제목 자리 별칭을 본다. 그래서 출처 기록은 Evidence 층(`facts.evidence`)이 맡는다.

## 3. C27 기록

- 실측 기록(`STEP4-EVIDENCE.json`, C27 상품 페이지 행):
  - brand 「Bobo Choses」, 상태 A, `via` 없음(브랜드 칸 경로 아님)
  - og:title 「보보쇼즈 26FW 아동 긴팔 티셔츠 Booty Ghosts T-shirt B226AC010」
- 운영 추출기에 그 og:title 만 넣으면 BRAND 증거는 `OG_TITLE · alias:og:title · PAGE` 하나다. ⟹ **`PAGE_TITLE_ALIAS`**. `PAGE_BRAND_FIELD` 는 0건이다.
- 품번 「B226AC010」은 제목에 글자 그대로 있다(접두 정규화 미사용).

## 4. 숫자(활성 90쌍 · 실제 근거만)

| 항목 | 값 |
|---|---|
| 사람 SAME 재현 | **9/17**(이전 8) |
| 사람 DIFFERENT 중 거짓 SAME | **0** |
| 활성 90쌍 새 거짓 SAME | **0** |
| C27 실제 회복 | **1**(근거 `PAGE_TITLE_ALIAS`) |
| S1-6 거짓 SAME 교정 | **1**(페이지 품번 B226AC141 → CONFLICT) |
| S3-1 | **미측정**(fetch 실패) |
| C14 | HOLD |

- 반사실 상한(8→12)은 성과로 세지 않는다. 위 숫자는 기록된 실제 페이지 근거와 기존 추출기·판정 규칙으로만 낸 값이다(`kids-recorded-evidence-recovery.test.ts` E-2 스냅샷과 같다).

## 5. 검증

- 신규 `c27-evidence-source-classification.test.ts` 6건 통과:
  - C-0 기록 출처
  - C-1 C27 = 제목 별칭만
  - C-2 브랜드 칸 = BRAND_FIELD만
  - C-3 둘이 섞이지 않고 판정 입력은 칸 우선
  - C-4 snippet/AI 는 페이지 아님
  - C-5 빈 원본 브랜드를 제목 별칭으로 채우지 않음
- 변이 4종, 전부 FAIL → 원상 복구 후 6/6 통과:

| 변이 | 내용 | 결과 |
|---|---|---|
| M1 | 제목 별칭을 JSON_LD 브랜드 칸으로 승격 | 2 FAIL |
| M2 | snippet 을 페이지 값으로 셈 | 1 FAIL |
| M3 | 브랜드 칸 경로 제거(제목 우선) | 1 FAIL |
| M4 | 원본 빈 브랜드를 원본 제목 별칭으로 채움 | 1 FAIL |

## 6. 지킨 것

- 빈 원본 브랜드 채우기 0
- 원본 정보 부족 우회 0
- 제목 기반 브랜드와 브랜드 칸 혼합 0
- Main Story 제외 유지
- C14 HOLD 유지
- SAME·가격 정책 변경 0
