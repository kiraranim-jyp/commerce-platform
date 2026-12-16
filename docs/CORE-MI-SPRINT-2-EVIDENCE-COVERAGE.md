# CORE MI SPRINT 2 — Page Evidence Coverage & Identity Bottleneck

> 2026-12-16 · 기준선 b9e12663 · 🔴 Production 접근 0 · DB 0 · 외부 네트워크 0 · Migration 085 미적용 · Commerce/TRUST-01F 변경 0 · 운영 코드 변경 0
> 하니스 `apps/admin/src/app/api/price-history/_lib/__tests__/core-mi-sprint2-evidence-coverage.test.ts` (17 · 변이 4종 전부 FAIL)

## 0. 분모와 한계 (먼저 적는다)
- 분모 **33쌍 · 원상품 6**(same05 = WU-059 14 + WU-068 19) — 후보마다 «페이지에서 읽은» facts 가 보존된 유일한 GT 집합. **sample · 전수 아님.**
- 사람 GT(CEO 최신 라벨 정책 적용): SAME 17 · DIFFERENT 9 · UNCERTAIN 6(분모 밖) · **GT_CONFLICT 1(trenbe C06 · CPO 임시 정책으로 분모 밖)**.
- 🔴 측정 불가: WU-071 원본 없음 · CEO-GT-LEDGER 9건 중 이 분모 밖 상품은 facts 없음 · 상세 페이지 fetch(품번 추출기·STAGE 7-5 브랜드 회수)는 이 세션에서 닿지 않음 · 원상품 재추출(WU-134 브랜드 회수) 불가.
- 출처 — 이 분모의 모든 칸은 후보 **페이지**(HTML/JSON-LD/Shopify JSON) 산출이다. **SEARCH_SNIPPET 0 · AI_ESTIMATE 0**(그 경로로 채운 칸이 없다).

## 1. 🔴 하니스 정정 — 기존 GT 하니스가 운영 경로를 다 따르지 않았다
운영은 판정 «직전» 에 두 단계를 더 한다(`withConfidence`, match.ts:629–677): ⒜ 후보 품번을 페이지 제목·URL·SKU 에서 확인 ⒝ 같은 listing 의 시장 간 브랜드 확인(WU-037).
`same05Judge`(및 MI-RW-01 하니스)는 둘을 뺐다 ⟹ 이번 스프린트는 **`withConfidence` → `attachMatchTruth` → `resolveDomesticAggregationProvenance`**(run-domestic-price-check:2464 과 같은 입력)를 그대로 부른다.
- C48(사람 SAME): 옛 하니스 PRESUMED_SAME ↔ 운영 **SAME**(시장 간 브랜드 확인) — 옛 숫자가 정답 SAME 을 1건 덜 셌다.
- C22(사람 DIFFERENT): 옛 하니스 SIMILAR ↔ 운영 PRESUMED_SAME(제목 품번 `#AW26MS185` 확인) — **브랜드 하나 차이로 거짓 SAME 직전**(§5 F-1).
- 🔴 기존 계약(same05 기준선)은 «과거 정책 결과» 고정용이라 **바꾸지 않았다** — 이 차이는 계약 I-4 로 기록만 한다.

## 2. 필드별 확보율 (PAGE · 33쌍)
| Evidence | before(저장 facts) | after(현재 추출기 제목 규칙 재적용) | 비고 |
|---|---:|---:|---|
| Brand | 24 | **25** | +1 beaumonde 「보보쇼즈」(등록 별칭 · WU-151) |
| Product Code(칸) | 9 | 9 | + 제목·URL 에서 확인 **2**(beaumonde · trenbe) — 둘 다 PAGE |
| Product Name | 26 | 26 | 7 = 사이트/랜딩 제목뿐(「Kids21 Singapore」 등 · 비상품 페이지) |
| Category | 19 | 19 | |
| Audience / Age | 21 | 21 | |
| Color | 15 | 15 | 🔴 제목에 색 이름이 있어도 화이트리스트 밖이면 공백(C22 「Conker Stripe」) |
| Material | 16 | 16 | |
| Size / Option | 19 | 19 | |
| FIT | 7 | 7 | |
| Price | 4 | 4 | 🔴 fixture 가 Shopify 가격 판독(WU-110) 이전 기록 — 운영 기록(WU-112)은 12/12 |
| Currency | 4 | 4 | 가격과 동일 |

## 3. Identity — 운영 경로 · 사람 GT 비교 (GT_CONFLICT·UNCERTAIN 제외)
| | before | after |
|---|---:|---:|
| 사람 SAME 중 시스템 SAME | 8 / 17 | **9 / 17** |
| 거짓 SAME(사람 DIFFERENT → SAME) | 1 / 9 | 1 / 9 |
| 자동 집계(INCLUDED) | 2 | **3** |
| 자동 집계 중 사람 DIFFERENT | 0 | **0** |

- 개선 1건: **beaumonde C27**(사람 SAME) PRESUMED_SAME → **SAME(BRAND_CODE) · 자동 집계** — 제목의 등록 별칭 + 제목 품번. 🔴 이미 운영에 있는 규칙(WU-151)이 저장 당시 fixture 보다 새로워서 생긴 차이다 — 이번 스프린트의 새 규칙이 아니다.
- 자동 집계 3건은 전부 **CODE_CONFIRMED**(C27 · C48 · C06[GT_CONFLICT · 정확도 미산입]).
- 거짓 SAME 1건 = S1-6 tinyapple 반팔 — **AXIS_SCORE ⟹ 판매자 확인 필요 · 자동 집계 0**(D1 이 막는다).

후보별 전수(matchTruth · evidence class · aggregation basis · 보류 원인)는 하니스 `MI_S2_PRINT=1` 출력 ROW 33줄.

### 보류·불일치 원인 분포(after · 33쌍 · 중복 가능)
| 원인 | 건수 | 사람 SAME 영향 |
|---|---:|---|
| BRAND_UNCONFIRMED — 원상품 브랜드 공백(S6) | 7 | C14 |
| BRAND_UNCONFIRMED — 후보 브랜드 공백 | 5 | C11 · C37(S3 bobochoses.co.jp) |
| PRODUCT_NAME_MISSING(비상품 페이지) | 7 | 0(전부 UNCERTAIN/DIFFERENT) |
| CODE_MISSING + 근거 축 부족(SIMILAR) | 3 | S1-1 rboutique · S2-1 stockmann · S3-1 stadtlandkind |
| CONFLICT(관측 차이 · AB 라인 품번) | 2 | S1-7 |
| FIT 보류(loose ↔ relaxed) | 1 | S1-4 kolkid |
| SAME_SELLER_DISTINCT_LISTING · COLOR_VARIANT | 3 | 0(전부 사람 DIFFERENT — 올바른 보류) |
| D2(성별·구성 하드 제외) | 0 | — |

## 4. 우선 사례
- **Stockmann(S2-1)** — 엔티티 디코딩(직전 커밋) 후에도 SIMILAR. 페이지 칸 품번·색상·상품군·소재 전부 공백, 에스토니아어 제목 「Hug Monster」(Hairy 없음). 상세설명은 페이지에 **있다**(`hasCandidateDescription: true`) — 원문 미보존 · 설명 증거의 판정 연결은 §5-D 계약으로 잠김. ⟹ 추정 승격 0.
- **S1 tinyapple 반팔(S1-6)** — 축 합계 SAME(상품명·브랜드·대상 …) · 소매 길이 축 없음. 🔴 자동 집계 0(AXIS_SCORE).
- **S3(C11·C37)** — 후보(공식 JP몰) 브랜드 공백 → BRAND_UNCONFIRMED. 브랜드가 있으면 둘 다 올바른 SAME(F-2). 회수 경로(STAGE 7-5 · 시즌코드 vendor 거부 시 사이트 이름)는 HTML 필요 → **측정 불가**.
- **S6** — 원상품 브랜드 공백(공식몰 vendor 시즌코드). 원상품 브랜드를 채워도 kihanan C14 는 「BOBOCHOSES ボボショーズ」 표기 차이로 **BRAND_MISMATCH**(F-3) — 회수 안 됨.
- **S4** — 사람 DIFFERENT 4건 전부 SAME 아님 · 자동 집계 0(동일판매처 다른 listing · 색상 변형 보류 정확).
- **trenbe C06** — GT_CONFLICT 로 정확도 분모 밖. 🔴 참고: 저장소에 **CEO 재라벨 SAME(CORE-DESC-REVIEW 2026-10-27 · CPO 확정)** 기록이 있다(`core-same05-gt.ts` CEO_RELABEL). WU-112(10-19)도 SAME. DIFFERENT 는 WU-059 의 옛 라벨뿐 ⟹ **GT_CONFLICT 해제 여부는 CPO 판정**(1차 보고에서 이 기록을 놓쳤다).

## 5. 반사실 — 개선 순서의 근거(운영 변경 0)
- **F-1 🔴🔴 donokids C22**(사람 DIFFERENT · 제목 「Conker Stripe」 ↔ 원상품 Grey Melange · 같은 품번 AW26MS185): **브랜드만 채우면 SAME(BRAND_CODE) · 자동 집계**. Main Story 는 색상별로 같은 품번을 쓴다 ⟹ **색상 증거 없이 브랜드 별칭(「메인스토리」)을 넓히면 거짓 자동 집계가 생긴다.**
- F-2 S3 후보 브랜드 → C11·C37 올바른 SAME.
- F-3 S6 원상품 브랜드 → C14 BRAND_MISMATCH(표기 정규화 필요).

## 6. 이번 스프린트의 변경
- 운영 코드 **0**. 추출 규칙 추가 **0** — 측정 결과, 오프라인으로 안전하게 넣을 수 있는 추출 개선이 없었다(엔티티 디코딩은 직전 커밋 · 브랜드 별칭은 기존 규칙). 브랜드 쪽 개선은 F-1 위험 때문에 **색상 증거 다음** 이어야 한다.
- 신규 측정 계약 17(필드 확보율 · Identity · 사례 5 · 반사실 3 · 하니스 정정).

## 7. 남은 병목 TOP 5 · 개선 우선순위
1. **색상 증거(제목·옵션의 색 이름)** — 화이트리스트 밖 색 이름(「Conker Stripe」)이 공백 ⟹ 같은 품번 다색 상품을 못 가른다. 🔴 브랜드 개선보다 **먼저**(F-1).
2. **브랜드 증거** — 후보 공식몰(S3) · 원상품(S6) 브랜드 공백 · 표기 차이(「BOBOCHOSES ボボショーズ」). 회수 경로는 HTML 필요(측정 불가).
3. **구조화 근거 0 페이지**(stockmann · rboutique · stadtlandkind) — 품번·색·상품군·소재 전부 공백. JSON-LD/내장 JSON 유무를 실제 HTML 로 재야 한다(측정 불가).
4. **비상품 페이지 7/33** — 후보 URL 이 상품이 아니라 사이트/랜딩으로 끝난다(PRODUCT_NAME_MISSING).
5. **측정 기반** — 후보 facts·가격이 오래된 fixture(WU-110·WU-151 이전)에만 있고 원 HTML 이 없다 ⟹ 현재 추출기의 실제 확보율은 **미검증**. 재현용 HTML fixture 확보 방식은 D3(후보 비저장) 범위 안에서 CPO 정책 결정.
