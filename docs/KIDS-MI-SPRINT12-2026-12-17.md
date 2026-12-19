# KIDS MI SPRINT 12 — AI Search 비용 통제 · 국내 검색어 조사 (2026-12-17)

🔴 운영 DB 접근 0 · 설정/flag/토큰 0 · Migration 0 · 새 검색 공급자 0 · commit/배포 0.
🔴 실제 Apify 호출로 검증하지 않았다(토큰·운영 환경 없음) — 검증은 코드 경로 단언 + 술어 단위 테스트 + 변이다.

## STEP 1 — `/today` 일괄 확인의 유료 검색 차단

| 호출 경로 | 변경 전 | 변경 후 |
|---|---|---|
| `/today` 「가격 일괄 확인」 (`today/page.tsx`) | body `{ snapshotId }` → Apify 실행 | body `{ snapshotId, invocation: "BULK_RECHECK" }` → **Apify 0** |
| 개별 분석 자동 1회 (`pipeline/page.tsx` 2곳) | Apify 실행 | 그대로(태그 안 보냄) |
| 「지금 확인 / 다시 분석」 (`DomesticPriceIntelligencePanel.tsx`) | Apify 실행 | 그대로 |
| 스냅샷 생성 트리거 · cron | 원래 꺼짐 | 그대로 |
| 해외 등록부 · 국내 목록 탐색 · 판정 · 가격 집계 | — | 일괄 확인에서도 그대로 |

- 신규 `apps/admin/src/app/api/price-history/_lib/check-invocation.ts` — 태그 상수와 술어 `isPaidWebSearchAllowed`. **opt-out**: 태그가 없거나 모르는 값이면 기존대로 검색한다 ⟹ 다른 경로가 우발적으로 검색을 잃지 않는다.
- `check/route.ts` — `webSearch: true` → `webSearch: paidWebSearchAllowed`.
- 오류·재시도: 일괄 확인은 재시도가 없고(`.catch(() => null)`) 모든 요청이 같은 body 를 보낸다 ⟹ 차단이 유지된다.
- 비용: 일괄 확인 1회당 Apify 실행이 「미등록 상품 수 × 1(최대 2페이지)」 → **0**. 개별 경로 비용은 불변.

## STEP 2 — 국내 검색어 한글 별칭(조사 · 운영 질의 변경 0)

- 별칭 저장 위치: `packages/crawler/src/comparison-search/brand-alias.ts` — **4 브랜드뿐**(Pèpè Shoes 페페 · Emile et Ida 에밀에이다 · Konges Slojd 콩제슬래드 · Bobo Choses 보보쇼즈). 실측 확인된 것만 넣는 규칙.
- 반영되지 않는 이유: 별칭은 8축 질의 집합(`buildDiscoveryQuerySet`)에만 쓰이고, 운영이 쓰는 단일 질의(`buildCompositeDiscoveryQuery`)는 별칭을 읽지 않는다. QUERY-ARCH-01 에서 질의를 하나로 합칠 때 빠졌다.
- **비용 0 방법이 있다**: 같은 질의 안에 별칭 토큰 하나를 덧붙인다(호출 수 불변). 예 `"Bobo Choses" "B226AC009" … 보보쇼즈 국내해외 동일상품 판매처`.
- 🔴 구현하지 않았다 — 운영 질의 문자열이 바뀌면 해외 결과도 달라질 수 있고, 같은 질의의 실행 간 URL 겹침이 3~30% 라 1회 관측으로 효과를 가를 수 없다. 효과 측정(같은 상품 다회 A/B)에는 Apify 실행이 필요하다 ⟹ CPO 승인 사안.
- 적용 범위 상한: 별칭이 있는 브랜드 4개뿐 ⟹ 그 외 브랜드는 효과 0. 별칭 확장은 실측 근거가 필요하다.
- 현재 동작은 테스트로 고정했다(별칭이 질의에 들어가면 단언이 뒤집힌다).

## STEP 3 — Search 계측 개선

- `workspace.searchRun.searchSkipReason`(신규 칸 · jsonb 라 **migration 불필요**) — **새 기록부터** 「검색을 왜 안 돌렸는가」를 남긴다.
  - `DISABLED_FOR_BULK_RECHECK` — 일괄 확인
  - `NO_QUERY_MATERIAL` — 내부 `NO_MODEL_CODE` 를 실제 조건(브랜드·품번·디자인어·사실 **전부** 없음) 이름으로 저장
  - `NOT_CONFIGURED` — 토큰 없음
  - `null` — 검색을 돌렸다
- 내부 enum `NO_MODEL_CODE` 는 바꾸지 않았다(기존 계약). 과거 기록은 소급 변경 0 — 칸이 없으면 「미기록」.
- 나머지 10단계 중 7~9(필터·fetch·상품 페이지)는 기존 `candidatePool` 계측(12-07 이후)을 그대로 쓴다.

## STEP 4 — 해외 등록부 계측(조사)

| 항목 | 가능 여부 |
|---|---|
| 등록부(도메인)별 후보 수 | 🟡 운영 DB 의 `candidate_reviews`(source `OVERSEAS_AUTO`, 도메인 칸)로 가능 — 승인 필요 |
| URL 중복 · 고유 후보 | 🟡 같은 표로 가능(고유 URL 단위) |
| 웹 검색과 겹치는 URL | 🟡 같은 표의 source 교차로 가능 |
| 상품 페이지 도달 · 단계별 탈락 | 🔴 불가 — 등록부는 URL 풀이 아니라 어댑터 검색을 타서 `candidatePool` 계측 대상(`POOL_METRIC_KEYS`)에 없다 |
| 판정 도달 | 🟡 `candidate_reviews` 행 존재가 곧 판정 도달 |
새 어댑터는 추가하지 않았다.
