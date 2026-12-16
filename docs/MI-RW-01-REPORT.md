# MI-RW-01 — 후보 사이트 수동 관리 제거 + MI 실상품 검증(B226AC009)

> 2026-12-16 · CPO 긴급 전략 정정 + MI REAL-WORLD VALIDATION SPRINT 1 · 🔴 Production 반영 0 · DB 쓰기 0

## A. 후보 사이트 «수동 등록·관리» 제거

### 조사 결과(10항)
| # | 항목 | 결과 |
|---|---|---|
| 1 | UI·메뉴 | 설정 `?tab=marketSources` 「시장조사 사이트 관리」 탭 하나(국내 편집샵 목록 · 해외 편집샵 목록 · 추가 폼 · 수정 · 삭제 · ON/OFF · 운영 채널 표시) |
| 2 | API·DB | `GET/POST /api/domestic-price-sources` · `PATCH/DELETE /api/domestic-price-sources/[id]` · `GET/POST /api/comparison-shops` · `PATCH/DELETE /api/comparison-shops/[id]` / 테이블 `domestic_price_sources` · `workspace_domestic_shop_settings` · `comparison_shops` |
| 3 | 실제 소비자 | 위 4개 라우트의 호출자는 **설정 화면 하나뿐**(전수 grep) |
| 4 | 자동 검색 의존 | 자동 검색은 **내부 카탈로그를 직접 읽는다** — `run-domestic-price-check` → `listDomesticPriceSources` · `overseas-auto-pool` / `comparison/search` / `market-categories` → `listComparisonShops`. 관리 API 를 거치지 않는다 |
| 5 | 목록 없이 탐색? | 🔴 현재 자동 탐색은 **내부 카탈로그 + 어댑터** 에 의존한다. 카탈로그 없이 도는 생산자는 `__gemini_discovery__`(flag OFF · 비용 미승인) · `__url_candidates__`(AI 답변 붙여넣기 · 입력 숨김) 둘뿐 ⟹ 카탈로그는 **사용자 기능이 아니라 내부 인프라** 로 유지 |
| 6 | 목록이 결과에 주는 영향 | 사용자가 켠/끈 workspace 행이 국내 검색 대상 샵을 정한다(fail-open: 설정 없으면 ON) |
| 7 | 제거 시 자동 검색 | 🟢 **영향 0** — 읽기 함수·검색 라우트·링크 라우트 무변경(계약 P-1~P-4) |
| 8 | 제거할 설정 구성요소 | 탭 키 · 탭 항목 · 패널 · 옛 북마크 리다이렉트 · 섹션 컴포넌트 3 · 라벨/배지/노트 컴포넌트 5 · 타입 4 |
| 9 | 미사용 잔여 | `_lib` 의 쓰기 함수 8개(`createComparisonShop` · `setComparisonShopActive` · `updateComparisonShopCountry` · `deleteComparisonShop` · `setWorkspaceDomesticShopEnabled` · `createDomesticPriceSource` · `updateDomesticPriceSource` · `deleteDomesticPriceSource`) — 운영 호출자 0, **기존 테스트 5파일이 참조** ⟹ 이번에는 **남겼다**(범위 확대 금지) · 정리 후보로 보고 |
| 10 | 데이터·다른 기능 | DB 행 삭제 **0** · migration **0** · 기존 workspace ON/OFF 행은 **그대로 효력 유지**(이제 화면에서 바꿀 수 없다) · 다른 설정 탭 6개 무변경 |

### 변경
- `apps/admin/src/app/settings/page.tsx` — 탭·패널·섹션 제거(+6/−734)
- 삭제: 관리 라우트 4개 + 그 라우트 전용 `comparison-shops/__tests__/auth-gate.test.ts`(대상이 사라졌다 — 「라우트 없음」이 그 보안 표면을 대신한다 · R-3 이 잠근다)
- 계약 갱신(주석 + 강화): `golf015-operator-channel.test.ts`(설정 화면에 `operatorKey` 0 · 앱 전체 집계 키 사용 0) · `market-research-sources.test.ts`(UI 계약 은퇴 · 내부 검색 계약 ①②④-a 유지)
- 신규 계약 `settings/__tests__/mi-rw-01-site-registry-ui-removed.test.ts` 9건 — R 제거 4 · P 자동 검색 보존 4 · D 데이터 보존 1

### UI 전/후
전: 설정 탭 7개(계정 · 배송 · 판매자 · 가격 · 브랜드 · 상세페이지 · **시장조사 사이트 관리**) → 후: 6개. 옛 북마크 `?tab=marketSources|comparisonShops|domesticPriceSources` 는 기본 탭으로 떨어진다.

### 자동 검색 보존 증거 · 전/후 비교
- 🔴 실시간 검색 결과 전후 비교는 **측정 불가** — 쇼핑몰 host 가 이 세션의 egress 프록시에서 403 이고, 허용 요청은 거부됐다.
- 🟢 대신 **코드 경로 불변** 으로 증명한다: 검색 경로 파일(`run-domestic-price-check` · `overseas-auto-pool` · `comparison/search` · `domestic-price-sources/search` · `links` · `_lib/*`) diff **0** · 계약 P-1~P-4 · 변이 M3(해외 카탈로그 읽기 끊기) → FAIL.

### 변이
M1 탭 부활 → 1 FAIL · M2 관리 라우트 부활 → 2 FAIL · M3 해외 자동 후보의 카탈로그 읽기 제거 → 1 FAIL · M4 사용자 설정 테이블 DELETE migration → 1 FAIL · 전부 원상복구.

## B. MI 실상품 검증 — B226AC009(Bobo Choses Hug Hairy Monster T-shirt)

선정 이유: 사람 GT 가 가장 두터운 원상품(WU-112 S2 12 · WU-059 S2 2 · WU-068 S2 4).
🔴 접근 한계: 쇼핑몰 host 403 · DB 접속 정보 없음 ⟹ 실시간 탐색·수집은 **측정 불가**. 이미 운영 경로로 수집·기록된 상세 facts 를 입력으로, STEP 4 이후는 **운영 함수 그대로**(`compareCrossSellerProducts` → `deriveMatchTruth(identityBasis)` → `resolveDomesticAggregationBasis` · `classifyCandidateMarket` · `computeLandedCost`). 하니스 `apps/admin/src/app/api/price-history/_lib/__tests__/mi-rw-01-b226ac009-validation.test.ts`(10건).

### funnel
| 단계 | 입력 | 통과 | 실패/미측정 | 원인 |
|---|---:|---:|---:|---|
| 1 원상품 | 1 | 1 | 0 | brand Bobo Choses · B226AC009 · Light Blue |
| 2 후보 풀(URL 정규화) | 18행 | 12 URL | — | 중복 6 접힘 · 사람 SAME 9 · DIFFERENT 2 · **GT 상충 1** |
| 3 페이지 증거 | 12 | **6** | 6 측정 불가 | 기록된 상세 facts 없음 + 실시간 수집 불가(biskuit.kr · junioredition · cissywears · bornyesterdaykids · parkette · luxboy) |
| 4 Identity | 6 | verdict SAME 5 | SIMILAR 1 | 사람 SAME 5건 중 **4 일치** · 놓침 1(stockmann · 품번·색상 없음 → SIMILAR) |
| 4' 자동 집계 근거 | 5 | INCLUDED **1** | 판매자 확인 4 | trenbe(BRAND_CODE) · 나머지 NAME_ONLY 3 · AXIS_SCORE 1(R1/D1 정책 그대로) |
| 5 가격 증거 | 6 | **1** | 5 | 기록 facts 에 가격 없음 · 유일한 가격 stockmann EUR 40 은 Identity 에서 EXCLUDED |
| 5 국내 확인가 | 6 | **0** | — | KR 확정 0(국내 human SAME biskuit.kr 는 STEP 3 에서 멈췄다) |
| 5 해외 원가 | — | — | 측정 불가 | 실시간 환율 없음 → `isRateEstimate=true` · 셀러 배송/수수료 설정(DB) 없음 ⟹ 마진 미산출 |
| 6 최종 판정 | — | — | 측정 불가 | 운영 관측·셀러 설정 DB 접근 불가 |

🔴 **후보가 처음 사라지는 지점 = STEP 3(페이지 증거)** — 12 → 6. 그다음이 STEP 5(가격 6 → 1).

### GT 대조(사람 판정과 시스템 판정을 섞지 않는다)
| 후보 | 사람 GT | 시스템 verdict | 근거 등급 | 집계 |
|---|---|---|---|---|
| tinyapple.net | SAME | SAME | AXIS_SCORE | 판매자 확인 |
| global.trenbe.com | 🔴 **상충**(WU-112 SAME · WU-059 DIFFERENT) | SAME | CODE_CONFIRMED(BRAND_CODE) | INCLUDED |
| stockmann.ee | SAME | SIMILAR | NOT_SAME | EXCLUDED(EUR 40) |
| thefrontshop.com | SAME | SAME | NAME_ONLY | 판매자 확인 |
| bobochoses.com(B226AB040) | SAME | SAME | NAME_ONLY | 판매자 확인 |
| kids21.com | SAME | SAME | NAME_ONLY | 판매자 확인 |

- 🔴 사람 DIFFERENT 가 정식 링크로 들어간 건 **0**(facts 보유 범위).
- 🔴 **유일한 자동 집계 후보가 사람 GT 상충 건이다** — trenbe 「long-sleeve」 URL. WU-060 의 False EXACT(C06)와 같은 URL 이다. 🔴 사람 기록은 **고치지 않았다** — CEO/CPO 판정 사안.
- 불일치 원인 분류: 놓침 1 = 증거 부족(품번·색상 둘 다 없음 · 판정 로직 결함 아님) · 상충 1 = GT 자체 충돌.

### 병목 상위 5
1. 실제 페이지 수집(STEP 3) — 후보의 절반이 facts 없음
2. 후보 가격 증거 — facts 보유 6 중 가격 1
3. 국내 공급 — 국내 human SAME(biskuit.kr)가 이 세션에서 페이지 증거까지 못 갔다
4. GT 상충 1건이 자동 집계의 유일한 입력 — 확정 전까지 그 가격은 신뢰 불가
5. 해외 원가는 실시간 환율·셀러 설정 없이는 산출하지 않는다(설계대로)

### 다음 전략 제안(CPO 판정)
- ⒜ ~~실측 재개 조건 — 네트워크 «또는» DB~~ → 🔴 CPO 결정(2026-12-16): DB 접근 요청 금지 · 취소된 네트워크 요청 재시도 금지 ⟹ 실시간 단계는 **미검증** 으로 남긴다
- ⒝ trenbe long-sleeve URL 의 사람 GT 상충 해소(CEO 1건 판정)
- ⒞ `_lib` 쓰기 함수 8개 정리 여부(테스트 5파일 동반 정리)

---

## C. 후속(CPO 2026-12-16) — 정정 · 원인 분석 · 추가 상품

### C-0 🔴 1차 보고 정정
1차 funnel 의 「페이지 facts 6 → 가격 1 · 국내 확인가 0」은 **제품 병목이 아니라 «기록 보존» 의 한계** 였다.
WU-112 운영 실행 당시(2026-10-19) 산출(`fixtures/mi-rw-01-wu112-recorded.json` · HTML 카드 그대로)에는
**12/12 가격 · 6/12 품번** 이 있었고 국내 후보 biskuit.kr **KRW 88,000(PRESUMED_SAME · COMPARISON)** 도 있었다.
⟹ 「첫 병목 = 페이지 수집」은 **철회** 한다. 아래가 갈라진 결론이다.

### C-1 12 URL 개별 대조(운영 기록 ⒜ ↔ 현행 재판정 ⒝ ↔ 사람 GT · 섞지 않는다)
| URL | 사람 GT | ⒜ 운영 기록(당시 코드) | ⒝ 현행 재판정 | facts/가격 공백 원인 |
|---|---|---|---|---|
| biskuit.kr | SAME | KRW 88,000 · B226AC009 · PRESUMED_SAME · COMPARISON | 측정 불가 | facts 미보존(일시 후보 저장 금지 · fixture 는 라벨만) |
| tinyapple.net | SAME | USD 58 · SAME · EXACT | SAME · AXIS_SCORE · 판매자 확인 | 가격: fixture 가 WU-110(Shopify 가격 판독) 이전 저장 |
| global.trenbe.com(long-sleeve) | 🔴 **상충** WU-112 SAME / WU-059 DIFFERENT | USD 84 · B226AC009 · SAME · EXACT | SAME · CODE_CONFIRMED · **INCLUDED** | 가격: WU-110 이전 저장 |
| stockmann.ee | SAME | EUR 40 · SIMILAR · 샵 제외(⑧) | SIMILAR · EXCLUDED | — (아래 C-2) |
| thefrontshop.com | SAME | USD 58 · SAME · EXACT | SAME · NAME_ONLY · 판매자 확인 | 가격: WU-110 이전 저장 |
| bobochoses.com(B226AB040) | SAME | EUR 35 · CONFLICT · EXCLUDED | SAME · NAME_ONLY · 판매자 확인 | 가격: WU-110 이전 저장 |
| junioredition.com(baby) | SAME | GBP 33 · B226AB040 · CONFLICT · EXCLUDED | 측정 불가 | facts 미보존 |
| cissywears.com | SAME | GBP 33 · PRESUMED_SAME · COMPARISON | 측정 불가 | facts 미보존 |
| kids21.com | SAME | SGD 70 · 700005621LBL · CONFLICT · EXCLUDED | SAME · NAME_ONLY · 판매자 확인 | 가격: WU-110 이전 저장 |
| parkette.ca | DIFFERENT | CAD 99 · CONFLICT · 샵 제외 | 측정 불가 | facts 미보존 |
| m.luxboy.com | DIFFERENT | KRW 59,000 · B226AC009 · PRESUMED_SAME · COMPARISON | 측정 불가 | facts 미보존 · `.com`+KRW ⟹ 시장 UNKNOWN(국내 축 밖) |
| bornyesterdaykids.com | SAME | KRW 189,000 · CONFLICT · 샵 제외 | 측정 불가 | facts 미보존 |

- 🟢 당시 대비 현행 코드의 변화(같은 facts): bobochoses AB040 · kids21 이 CONFLICT → **SAME(NAME_ONLY · 판매자 확인)** 로 바뀌었다(CORE SPRINT 3 브랜드+상품명 핵심 조합). 🔴 자동 집계는 여전히 0(품번 근거 없음 · D1).
- 🔴 자동 집계(INCLUDED) 1건 = trenbe long-sleeve(사람 GT 상충) — **CEO 1건 판정 필요**(라벨 수정 0).

### C-2 Stockmann(사람 SAME · 시스템 SIMILAR) — 원인 확정
1. 🔴 **공통 디코더 결함** — `decodeHtmlEntities`(운영 호출자 22)가 이름 엔티티 6개만 알아 `Trikoos&auml;rk` 가 `trikoos · auml · rk` 토큰이 됐다. 같은 결함이 S1 rboutique 제목 `&ndash;` 에도 있다.
   🟢 **수정**: HTML4 Latin-1 표준 이름 엔티티(대소문자 구분) + 문장부호 9개. `&nbsp;` 은 기존대로 일반 공백. 모르는 이름은 그대로.
   🔴 덤으로 기존 결함 1건 수정 — `lower in NAMED_ENTITIES` 가 상속 속성을 맞춰 `&constructor;` 가 함수 문자열로 바뀌었다(자기 속성만 보게 고침).
2. 🔴 **본 원인은 근거 부족** — 품번·색상·상품군·소재 전부 null, 에스토니아어 제목이 「Hug Monster」(Hairy 없음). 디코딩을 고쳐도 판정은 **SIMILAR 그대로**(계약 S-3). 🔴 Identity 규칙 완화 0.

### C-3 추가 상품 — 같은 운영 경로 · 상품별(sample · 사람 라벨 facts 보존 후보만 · 합쳐 일반화하지 않는다)
| 상품 | 후보 | 사람 SAME / DIFF | SAME 일치 | 거짓 SAME | 자동 집계 | 놓침 원인 |
|---|---:|---|---:|---:|---:|---|
| S1 B226AC010 | 8 | 6 / 2 | 2 | 1(tinyapple 반팔 · 소매 축 없음) | 0 | 브랜드 미확인 1 · FIT 보류 1 · SIMILAR 1 · AB 라인 CONFLICT 1 |
| S2 B226AC009 | 6 | 5 / 1 | 4 | 1(🔴 trenbe · GT 상충) | 1(같은 건) | stockmann 근거 부족 |
| S3 B126AI018 | 4 | 3 / 0 | 0 | 0 | 0 | BRAND_UNCONFIRMED 2(후보 브랜드 공백) · SIMILAR 1 |
| S4 AW26MS185 | 6 | 1 / 4 | 1 | 0 | 0 | — · 🟢 사람 DIFFERENT 4 전부 SAME 아님 |
| S5 Pèpè 01195 | 1 | 0 / 0 | — | 0 | 0 | 라벨 UNCERTAIN 1(목록 페이지) |
| S6 B226AC117 | 8 | 2 / 3 | 0 | 0 | 0 | 원상품 브랜드·품번 공백 → 전부 BRAND_UNCONFIRMED 보류 |

### C-4 후보 사이트 관리 — 후속
- 🟢 쓰기 함수 8개 **제거**(운영 호출자 0 확인). 참조 5파일 중 3파일은 「없어야 한다」 문자열 검사라 무영향, 1파일(`workspace-domestic-shop-settings.test.ts`)의 두 테스트는 **대상 이동**(쓰기 함수 부재 + 기존 OFF 행이 여전히 워크스페이스별로만 읽힘). 시드·migration 의존 0.
- 🟢 카탈로그·설정 테이블에 쓰는 곳은 이제 **검색 결과 기록(`recordDomesticSourceCheckAttempt`) 하나** (계약 W-2).
- 🔴 **기존 ON/OFF 행의 영향** — `enabled = catalog.enabled && workspaceEnabled`(설정 없으면 ON) 이고 자동 검색은 `isBatchSurveyTarget`(enabled·ACTIVE·수집 가능·scope) + AUTO 어댑터로 거른다. 기록된 실측(헌장 §12, 2026-10)으로는 워크스페이스 OFF 행이 걸린 샵이 **전부** 카탈로그 OFF(Bobo Choses Korea) 이거나 MANUAL/NOT_AVAILABLE(오픈마켓 5) ⟹ **검색 대상 변화 0**. 🔴 단 그 숫자는 **과거 기록** 이고 현재 DB 는 읽지 않았다(미검증). 🔴 남는 정책 질문: 화면이 없어진 지금 그 행을 «계속 존중» 할지 «무시» 할지 — 현행은 존중(변경 0).
- 🔴 실제 검색 결과 전후 비교: **미검증**(쇼핑몰 host 접근 불가).

### C-5 병목 TOP 5(갱신) · 개선 우선순위
1. **Identity 근거 공백 → 보류(PRESUMED/SIMILAR)** — S3·S6·stockmann: 브랜드·품번·색상이 페이지에서 안 읽힌다. 🟢 다음 한 수: 후보 페이지 구조화 근거(JSON-LD·사양표) 판독률을 «측정» (완화 아님).
2. **사람 GT 상충 1건이 유일한 자동 집계 입력** — trenbe long-sleeve. CEO 1건 판정.
3. **일시 후보 facts 미보존** — 운영 산출을 다시 재판정할 수 없다(12 중 6). 🟢 저장이 아니라 «검증용 기록» 정책 결정 필요(CPO).
4. **소매 길이·라인(AB↔AC) 축 부재** — 거짓 SAME 1 · CONFLICT 2. 기존 HOLD 구간(규칙 신설 금지).
5. **실시간 검증 불가** — 쇼핑몰 host·DB 접근 없음 ⟹ 실제 페이지·해외 원가·최종 MI 판단은 미검증.

---

## D. 정정(CPO 2026-12-16)
- 🔴 **Main Story 영구 제외** — C-3 표의 S4(AW26MS185) 행은 활성 평가에서 격리됐다(역사 기록으로만 남긴다). 하니스 `mi-rw-01-b226ac009-validation.test.ts` 의 상품별 표는 이제 S1·S2·S3·S5·S6 다섯 상품이다.
- 🔵 **trenbe long-sleeve(C06) = canonical SAME** — CEO 재판정(CORE-DESC-REVIEW 2026-10-27 · CPO 확정)이 공식 기록이다. 1차 보고의 「사람 GT 상충 · CEO 판정 필요」는 그 기록을 놓친 서술이었다. WU-059 DIFFERENT 는 원본 기록으로 보존한다. ⟹ S2 의 거짓 SAME · 오집계 1 은 **0** 으로 정정된다.
