# CORE MI SPRINT 2 — 페이지 Evidence 확보율 · Identity 병목 (정정판)

> 2026-12-16 · 🔴 Production 접근 0 · DB 0 · 외부 네트워크 0 · Migration 085 미적용 · Commerce/TRUST-01F 변경 0
> 하니스 `apps/admin/src/app/api/price-history/_lib/__tests__/core-mi-sprint2-evidence-coverage.test.ts`
> 🔴 **정정 사유(CPO 2026-12-16)** — Main Story 영구 제외. 1차 보고(33쌍 · 6상품)는 Main Story 를 포함한 측정이었고, 그 위에서 「색상 증거 최우선」 결론을 냈다. 그 결론은 Main Story(C22) 사례에서만 나왔으므로 **폐기** 하고, 활성 표본으로 전부 다시 계산했다.

## 0. 표본과 한계
| | 역사 기록(제외 전 · 참고만) | **활성 표본(현재 기준)** |
|---|---:|---:|
| 원상품 | 6 | **5**(S1·S2·S3·S5·S6) |
| 후보 쌍 | 33 | **27** |
| 사람 SAME | 17 | **17** |
| 사람 DIFFERENT | 9 | **5** |
| UNCERTAIN(분모 밖) | 6 | **5** |
| GT_CONFLICT | 1 | **0**(trenbe C06 canonical SAME 확정 · §4) |

- 격리된 Main Story 6쌍: C19 · C20 · C22 · C25 · C42 · S4-1(원상품 S4). 원본 fixture·사람 판정 원문은 **삭제하지 않았다** — 활성 평가에서만 뺐다(`active-evaluation-scope.ts`).
- 🔴 두 표본의 수치를 섞지 않는다. 아래 모든 표는 **활성 27쌍** 이다. sample · 전수 아님.
- 측정 불가: WU-071 원본 없음 · 상세 페이지 fetch(품번 추출기 · STAGE 7-5 브랜드 회수) 불가 · 원상품 재추출 불가 · 실시간 페이지 접근 불가.
- 출처: 모든 칸이 후보 **페이지**(HTML/JSON-LD/Shopify JSON) 산출이다. 검색 snippet 0 · AI 추정 0.

## 1. 하니스 정정(유지)
기존 GT 하니스(`same05Judge`)는 운영이 판정 직전에 하는 «같은 listing 의 시장 간 브랜드 확인»(WU-037)을 뺐다. 그래서 활성 표본에서 **C48(사람 SAME)을 놓쳤다**(옛 하니스 PRESUMED_SAME ↔ 운영 SAME). 이번 측정은 운영 진입점(`withConfidence` → `attachMatchTruth` → `resolveDomesticAggregationProvenance`)을 그대로 부른다. 기존 기준선 계약은 «과거 정책 결과» 고정용이라 바꾸지 않았다.

## 2. 필드별 확보율 (PAGE · 활성 27쌍)
| Evidence | 저장 facts | 현재 추출기 제목 규칙 재적용 | 비고 |
|---|---:|---:|---|
| Brand | 20 | **21** | +1 beaumonde 「보보쇼즈」(등록 별칭 · 기존 규칙 WU-151) |
| Product Code(칸) | 7 | 7 | + 페이지 제목·URL 에서 확인 2(beaumonde · trenbe) |
| Product Name | 21 | 21 | 미확보 6 = 사이트/랜딩 제목뿐(비상품 페이지) |
| Category | 17 | 17 | |
| Audience / Age | 17 | 17 | |
| Color | 11 | 11 | |
| Material | 12 | 12 | |
| Size / Option | 15 | 15 | |
| FIT | 5 | 5 | |
| Price | 3 | 3 | 🔴 fixture 가 Shopify 가격 판독(WU-110) 이전 기록 — 운영 기록(WU-112 · B226AC009)은 12/12 |
| Currency | 3 | 3 | 가격과 같다 |

## 3. Identity — 운영 경로 · 사람 GT 비교(활성 27쌍)
| | 저장 facts | 현재 규칙 재적용 |
|---|---:|---:|
| 사람 SAME 중 시스템 SAME | 8 / 17 | **9 / 17** |
| 거짓 SAME(사람 DIFFERENT → SAME) | 1 / 5 | 1 / 5 |
| 자동 집계(INCLUDED) | 2 | **3** |
| 자동 집계 중 사람 DIFFERENT | 0 | **0** |

- 자동 집계 3건(C27 beaumonde · C48 bobochoses.com · C06 trenbe) 전부 **CODE_CONFIRMED** · 전부 사람 SAME.
- 거짓 SAME 1건 = S1-6 tinyapple 반팔 — AXIS_SCORE ⟹ **판매자 확인 필요 · 자동 집계 0**(D1 이 막는다).
- 후보별 전수(최종 판정 · matchTruth · evidence class · aggregation basis · 사람 GT · 보류 원인)는 하니스 `MI_S2_PRINT=1` 출력 ROW 27줄.

### 사람 SAME 인데 시스템 SAME 이 아닌 8건 — 원인
| 원인 | 건수 | 사례 | 성격 |
|---|---:|---|---|
| 브랜드 증거 공백·표기 | **3** | C11 · C37(후보 공식 JP몰 brand 공백) · C14(원상품 brand 공백 + 「BOBOCHOSES ボボショーズ」 표기) | 추출 개선 대상 |
| 구조화 근거 없는 페이지 | **3** | S1-1 rboutique · S2-1 stockmann · S3-1 stadtlandkind | 추출 개선 대상(HTML 필요) |
| 품번 라인 차이(AB↔AC) CONFLICT | 1 | S1-7 | 판정 정책 HOLD 구간 |
| FIT 보류(loose ↔ relaxed) | 1 | S1-4 kolkid | 판정 정책 구간 |

### 보류 원인 분포(중복 가능)
BRAND_UNCONFIRMED 원상품 공백 7 · 후보 공백 3 · PRODUCT_NAME_MISSING(비상품 페이지) 6 · CODE_MISSING+근거 부족 3 · CONFLICT 2 · FIT 1 · D2(성별·구성 하드 제외) **0**.

## 4. trenbe C06 — canonical GT 확정
- 공식 기록 확인: `core-desc-review-ceo-gt.json` — `review: "CORE-DESC-REVIEW"` · `receivedAt: "2026-10-27"` · `answers.C06.verdict: "SAME"`(근거 「상세설명에 다 존재함 … B226AC009」) · CPO 확정은 `core-same05-gt.ts` `CEO_RELABEL` 주석.
- canonical = **SAME** · WU-059 의 DIFFERENT 는 원본 기록으로 보존(수정 0) · WU-112 SAME 은 보조 확인 · GT_CONFLICT **해제**.
- 사람 판정과 자동 집계 자격은 별개 — C06 의 자동 집계 자격은 품번 근거(BRAND_CODE · CODE_CONFIRMED)로 따로 섰다(계약 K-5).

## 5. 반사실(활성 표본 · 운영 변경 0)
- F-2 S3 후보 브랜드가 있으면 C11·C37(사람 SAME)이 **SAME** 으로 선다.
- F-3 S6 원상품 브랜드를 채워도 C14 는 표기 차이로 BRAND_MISMATCH — 회수되지 않는다.
- F-4 S6 원상품 브랜드를 채워도 사람 DIFFERENT(C50 · C51 · S6-4)는 **SAME 이 되지 않는다**(거짓 개방 0).
- 🔴 1차 보고의 「브랜드만 채우면 거짓 자동 집계(C22)」는 Main Story 사례라 **활성 근거에서 제외** 했다. 활성 표본에서는 브랜드 보완이 사람 DIFFERENT 를 여는 사례가 **관측되지 않았다**.

## 6. 개선 우선순위 — 활성 사례 근거로만
1. **브랜드 증거** — 놓침 8건 중 3건. 반사실로 정답 SAME +2 · 거짓 개방 0. 대상: 후보 공식몰 brand 공백(S3) · 원상품 brand 공백(S6) · 다국어 표기(kihanan). 🔴 회수 경로는 페이지 HTML 이 있어야 검증된다(측정 불가) — HTML 없이 규칙을 추측으로 바꾸지 않는다.
2. **구조화 근거 없는 페이지** — 놓침 3건. JSON-LD·내장 JSON 유무를 실제 HTML 로 재야 한다(측정 불가).
3. **비상품 페이지** — 6/27 이 사이트/랜딩 제목뿐(후보 URL 단계 문제).
4. **가격 확보** — 활성 fixture 3/27(WU-110 이전 기록). 현재 추출기의 실제 확보율은 미검증.
5. **실제 페이지 접근·수집** — 위 1~4 전부를 현재 추출기로 재는 데 필요하다(D3 후보 비저장 범위 안에서 재현용 HTML 확보 방식은 CPO 결정).

🔴 **색상 증거는 활성 표본에서 우선순위 근거가 없다** — 색상 확보 11/27 이지만 활성 놓침·거짓 SAME 중 색상 공백이 원인인 사례가 0 이다(S1-5 의 COLOR 충돌은 사람 DIFFERENT 를 올바르게 막았다).
🔴 품번 라인 차이 · FIT · 소매 길이는 «판정 정책» 구간이라 추출 개선 대상이 아니다(CPO 판정 사안).

## 7. 역사 기록(제외 전 · 33쌍 · 참고만 — 결론에 쓰지 않는다)
브랜드 24→25 · 품번 9 · 상품명 26 · 색상 15 · 가격 4 · 사람 SAME 일치 8→9/17 · 거짓 SAME 1/9 · 자동 집계 2→3 · GT_CONFLICT 1. 「색상 증거 최우선」 결론은 C22(Main Story)에서만 나왔고 **폐기** 됐다.
