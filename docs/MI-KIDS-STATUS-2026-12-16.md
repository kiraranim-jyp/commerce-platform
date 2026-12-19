# KIDS 의류 MI 검증 — 기존 작업 전수 정리 (2026-12-16)

- 작성 CTO · 조사 전용 · 운영 코드 0 · 네트워크 0 · DB 0
- 🔴 새로 측정하지 않았다. 기존 산출물을 모은 것이다. 출처를 줄마다 적는다. 분모가 다른 숫자는 합치지 않는다.
- 우선순위: KIDS 의류가 첫 검증 대상이다(CPO 정정 2026-12-16 · WOMEN_FASHION 우선 지시 철회).

## 1. 이미 끝난 것 — 다시 하지 않는다

| 영역 | 결론 | 출처 |
|---|---|---|
| 식별 전략 고정 | 축 9 · 문턱 5/3 · blocker 11 · 「모른다 ↔ 달랐다」 분리가 계약으로 잠겼다 | `preserved/kids-identity-strategy-stabilization.json` |
| 거부된 레버 8종 | 제목 토큰 품번 승격 · 상세설명 품번 연결 등 — 소유자 계약 실재 | 같은 파일 · `kids-flow-verification.json` |
| 상세설명 기여도 | 품번은 이미 운영 연결 · 브랜드·상품명 증분 0(연결 보류) | `docs/MI-KIDS-CPO-COMPARISON-REVIEW.md` §E |
| Smallable 현지통화 | CLOSED(사이트 자체 환산) · 계약 10건 | `docs/MI-ACCURACY-SPRINT-BASELINE.md` |
| Main Story 영구 제외 | 코드·오프라인 완료(`aed083df`) | 전략 문서 10-A |
| 활성 GT 재측정 | 27쌍·5상품 — 사람 SAME 17 중 시스템 SAME 9 · 자동 집계 3(전부 품번 근거) · 오집계 0 | `docs/CORE-MI-SPRINT-2-EVIDENCE-COVERAGE.md` |
| CASE·수익성 1상품 통합 | 원가 선택 → 원가 역산 추천가 → 판매 가능성까지 운영 함수로 통과 | `mi-final-e2e-01.test.ts` |
| 실제 HTML 재생 하니스 | 준비 완료 · 자료 0/6 | `docs/CORE-MI-SPRINT-3-HTML-EVIDENCE.md` |

## 2. KIDS 표본 — 무엇으로 검증돼 왔나

| 집합 | 규모 | 비고 |
|---|---|---|
| CEO 육안 판정(DB `candidate_reviews` 캡처) | 38행 · 원상품 **6** · 후보 판매처 **21** | 🔴 원상품 6개가 **전부 Bobo Choses** |
| 활성 GT(same05 − Main Story) | 27쌍 · 원상품 5 | Bobo Choses 4 + Pèpè 1(신발) |
| B군 비교표 | 109행 · 원상품 28 · CEO 판정 36 | GT와 baseline 이 둘 다 있는 측정 가능분은 **19** |
| 국내(`KR`) 후보 | 34 — 확정 SAME **0** · PRESUMED_SAME 34 · 가격 34 | `MI-KIDS-CPO-COMPARISON-REVIEW.md` §F |
| 해외(`OVERSEAS`) 후보 | 273 — 시스템 SAME 60 · 그중 CEO 검증 5 | 같은 곳 |

🔴 **KIDS 검증은 사실상 단일 브랜드(Bobo Choses) 표본이다.** CPO 순서 2(다양한 브랜드·판매처)에 해당하는 사람 판정 자료가 **없다**.

## 3. 아직 열려 있는 것 — 소유자별

KIDS MI 안정화 진입 판정은 **CANNOT_ENTER_YET**(8 게이트 중 4 미충족)으로 멈춰 있다. 출처는 `preserved/kids-mi-stabilization-entry.json`.

| 게이트 · 안건 | 내용 | 소유 | 이 환경에서 |
|---|---|---|---|
| G5 | Production 에서 실제 판정 분포 관측 | CEO — 실제 상품 「새 분석」 1회 | 불가(따져 화면을 CTO 가 볼 수 없다) |
| G6 | 가격 비교 단계 측정 | 🔴 **정책 동결** | 해제 결정 필요 — 전략 문서는 지금 가격을 우선순위로 둔다 |
| G7 | GT 라벨 분모 | CEO 육안 판정 보강 · **비-Bobo 브랜드 포함** | CTO 가 라벨을 만들 수 없다 |
| G8 | baseline 재현 실패 13쌍 | 원인 확정: 입력 누락 11 · 연결 실패 2 | 🔴 판매처 페이지가 있어야 한다 |
| R1~R5 | CPO 의사결정 안건(2026-11-16 제출 · **미결정**) | CPO | — |

R1~R5 요약(전문 `MI-KIDS-CPO-COMPARISON-REVIEW.md` §G):

- **R1** 근거 통합 보관 · baseline 행 선택 규칙(2건 즉시 회복) · 11건 재산출 승인
- **R2** 품번 같은데 DIFFERENT 4건(CEO 「이미지 비교 필요」 3회) · 소매 길이/프린트 축 · Kids↔Baby 라인
- **R3** 국내 공급 — 국내 어댑터 실효 6곳(Registry 확대는 금지축)
- **R4** 🔴 국내 확정 SAME 0 · PRESUMED 34 — 보류 정책 유지/변경(과거 완화 실측 precision 91.7% → 55.6%)
- **R5** GT 라벨 18건 `market=null` — 국내/해외 분리 측정 불가

## 4. 실제 접근이 필요한 부분 — 좁혀서

판매처 페이지 원문이 있어야 닫히는 것은 아래뿐이다. 나머지 열린 항목은 결정 사안이다.

1. G8 재현 실패 13쌍의 페이지(입력 누락 11 · 연결 실패 2)
2. CORE MI SPRINT 3 의 6건(HTML 7 · JSON 5 — 매니페스트 준비됨)
3. 비-Bobo KIDS 브랜드 검증 — 대상 상품 URL 자체가 아직 없다(G7 과 같이 정한다)

확보 방식(브라우저 캡처 · 네트워크 허용 · 사용자 컴퓨터 연결)은 이 목록의 크기를 보고 정한다.
