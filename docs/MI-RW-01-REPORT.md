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
- ⒜ 실측 재개 조건 — 쇼핑몰 host 네트워크 허용 «또는» 운영 DB 읽기 접속(둘 중 하나가 있어야 STEP 2·3·6 을 실데이터로 닫는다)
- ⒝ trenbe long-sleeve URL 의 사람 GT 상충 해소(CEO 1건 판정)
- ⒞ `_lib` 쓰기 함수 8개 정리 여부(테스트 5파일 동반 정리)
