# KIDS MI SPRINT 11 — AI Search 품질 · 검색 비용 조사 (2026-12-17)

🔴 코드·저장 기록 조사다. 운영 DB 추가 접근 0 · 설정/flag/토큰 0 · 운영 코드 0 · 네트워크 0 · commit 0.
🔴 운영 숫자는 전부 기존 기록(2026-12-11 읽기 전용 측정 · `docs/RODM-MEASUREMENT-RESULT.md` ·
`docs/CPO-EXEC-2026-12-11-REPORT.md`) 인용이다. 실시간 검증 0건.
측정 코드: `apps/admin/src/app/api/price-history/_lib/__tests__/kids-sprint11-websearch-zero-run.test.ts`(3건 · 테스트 전용 분류기).

## STEP 1 — Apify 「후보 0」 35회 원인 분류

**결론: 35회 원인은 저장 기록만으로 분류할 수 없다(미측정).** 운영 DB 의 `workspace.searchRun` 에
분류에 필요한 칸이 저장돼 있으므로, 읽기 승인이 나면 아래 분류기를 그대로 돌리면 된다.

「후보 0」의 뜻부터 바로잡는다 — `producers.WEB_SEARCH` 는 검색 결과 수가 아니라
**판정을 거쳐 화면 후보로 남은 수** 다. 그래서 0 은 아래 어느 단계에서도 생길 수 있다.

| 원인 | 저장 칸으로 판별하는 방법 |
|---|---|
| 검색 경로 미실행 | `search = null` |
| 질의 생성 실패(재료 0) | `searches 0` + `query null` |
| 토큰 없음 | `searches 0` + `query` 있음 |
| 공급자 timeout | `failed` + `timeout` |
| 공급자 HTTP 오류 | `failed` + `errorStatus` |
| 기타 실행 실패(파싱 실패 포함) | `failed` + 위 둘 아님 |
| 검색 결과 0건 | `failed false` + `organic 0` |
| 검색 뒤 탈락(분해 불가) | `organic > 0` · 생산자별 풀 계측 없음(12-07 이전 실행 전부) |
| URL 풀에서 전부 탈락 | `candidatePool.byProducer.WEB_SEARCH.usable 0` |
| 판정에서 전부 탈락 | usable > 0 인데 후보 0 |

🔴 발견한 계측 한계 셋:
1. `skipped`(NO_MODEL_CODE / NOT_CONFIGURED) 는 **저장되지 않는다**. 대신 `query`·`searches` 로 같은 구분이 가능하다.
2. `NO_MODEL_CODE` 라는 이름이 틀렸다 — 실제 조건은 「브랜드·품번·디자인어·사실 **전부** 없음」이다(`query-planner.ts:264`). 품번만 없으면 질의는 만들어진다.
3. 생산자별 URL 풀 계측(`candidatePool`)은 12-07 이후 실행 1회뿐 ⟹ 35회 대부분은 「검색 뒤 탈락」을 더 쪼갤 수 없다.
- 파싱: 응답이 배열이 아니면 예외 → `failed`(구분 가능). 페이지에 `organicResults` 가 없으면 0 으로 세어져 「결과 0」과 구분되지 않는다.

**운영 DB 읽기 승인 시 필요한 최소 조회**: `product_snapshots.workspace->'searchRun'` 의
`at · search.{query 유무만, searches, organic, failed, errorName, errorStatus, timeout} · producers.WEB_SEARCH · candidatePool.byProducer.WEB_SEARCH`.
검색어 원문·URL·상품명은 필요 없다.

## STEP 2 — 국내 검색 품질(SAME 1/6)

- **국내 전용 검색어는 없다.** 상품당 질의 1개가 국내·해외를 같이 찾고, 국내/해외는 결과 URL 을 `classifyCandidateMarket`(TLD · 등록부 · 통화)로 나눈다.
- 질의 모양: `"브랜드" "품번" + 디자인어 ≤4 + 사실 ≤3 + 「국내해외 동일상품 판매처」` · `languageCode: ko` · `countryCode` 없음(11-14 A/B 에서 넣었더니 결과 2 → 0 이 돼 롤백).
- **한글 브랜드 별칭을 쓰지 않는다** — 별칭은 `buildDiscoveryQuerySet`(다른 함수)에만 있고 운영 질의(`buildCompositeDiscoveryQuery`)에는 없다. 따옴표로 묶은 영문 브랜드는 한글로 적힌 국내 상품 페이지와 맞지 않는다 ⟹ **검색어 쪽 원인 후보 1순위**.
- 검색 결과 최대 2페이지 × 20개 · 상위 20 URL 만 열어 본다(`MAX_SUPPLIED_CANDIDATE_URLS`).
- 국내 6행의 판정 근거(blocker)·상품 페이지 도달은 운영 DB 에만 있다 ⟹ **미측정**. 그래서 「검색어 문제」와 「후보 품질 문제」를 숫자로 가르지 못했다. 6건은 분모가 너무 작아 국내 정확도 수치로 쓰지 않는다.
- Identity 기준은 건드리지 않았다.

## STEP 3 — 해외 등록부 기여도

| 항목 | 값 | 출처 |
|---|---|---|
| 실행별 후보 합 | 127 / 59회 | 12-11 기록 |
| 판정 기록 행(고유 URL) | 271 | 12-11 기록 |
| 가격 확보 | 271/271 · KRW 0 | 〃 |
| SAME / PRESUMED | 46 / 222 | 〃 |
| 사람 검토 | 38 | 〃 |
| 등록부별 후보 수 · 중복 · 상품 페이지 비율 · 웹 검색과 겹치는 URL | **미측정** | 운영 DB 필요 |
| 활성 등록부 수 | **미측정**(과거 10-20 기록: 35 → 자격 30 → 응답 9 · 어댑터 없음 20) | |

🔴 **계측 공백** — 생산자별 URL 풀 계측(`candidatePoolStats` 의 `POOL_METRIC_KEYS`, `check/route.ts:82`)에 `OVERSEAS_AUTO` 가 **없다**(WEB_SEARCH · SELLER_URL · REVIEWED_SAME · DOMESTIC_LISTING 넷뿐). 해외 등록부는 URL 풀이 아니라 어댑터 검색을 타기 때문이다 ⟹ 운영 DB 를 읽어도 등록부의 단계별 탈락은 나오지 않는다.
🔴 127(이번 60회 실행 카운터)과 271(누적 고유 URL)은 분모가 달라 비교하지 않는다.
🔴 SAME 46 은 시스템 판정이다 — 사람 검토 38건 외에는 독립 정답이 아니다.

## STEP 4 — `/today` 과금 구조

| 항목 | 사실(코드) |
|---|---|
| 시작 | `today/page.tsx:156 bulkRecheck` — 화면의 **미등록 상품 전부** |
| 상품당 호출 | `/api/price-history/check` 1회(동시성 3) |
| 상품당 Apify | 질의가 만들어지면 **1회 실행 · 최대 2페이지**(`MAX_PAGES_PER_QUERY`) |
| 재사용 / 캐시 | **없다** — 웹 검색에 당일 가드·캐시 없음(당일 가드는 Gemini 블록에만) |
| 같은 날 재실행 | 다시 과금된다 |
| 상품 분석 시 | 최초 저장 때 자동 1회(`pipeline/page.tsx:530`) + 「지금 확인」마다 1회 |
| 주석과 차이 | `check/route.ts:474` 「일괄 cron 은 켜지 않는다(외부 과금)」 — cron 은 맞지만 `/today` 일괄 버튼은 같은 경로라 **켜진다** |

⟹ 일괄 확인 1회 비용 = 미등록 상품 수 × Apify 1회(최대 2페이지). 의도된 정책이라는 기록은 찾지 못했다.

개선 방향(🔴 구현 안 함):
- ⒜ 일괄 경로에서 `webSearch` 끄기 — 가장 작다(route 에 요청 플래그 하나). 일괄 확인은 가격 재조회가 목적이므로 발견 품질 손실이 작다.
- ⒝ 스냅샷별 당일 1회 가드(이미 있는 `searchRun.at` 재사용) — 수동 「지금 확인」도 막힌다(정책 결정).
- ⒞ 같은 질의 결과 캐시 — 저장소가 새로 필요하다(외부 URL 저장 정책과 충돌).

## STEP 5 — Search 계측 표준(코드 칸에 맞춤)

| # | 단계 | 운영 칸 | 저장 여부 |
|---|---|---|---|
| 1 | 검색 실행 | `webSearchMetrics != null` | 🟢 `search` 유무 |
| 2 | 검색어 생성 | `query` | 🟢(원문) |
| 3 | 공급자 호출 | `searches` | 🟢 |
| 4 | 공급자 응답 | `failed` · `error*` · `pagesReturned` | 🟢 |
| 5 | URL 수신 | `organicPerPage`(원본 페이지별) | 🟢 |
| 6 | 중복 제거 | `organicResults`(중복 제거 후) | 🟢 |
| 7 | 후보 필터링 | URL 풀 `accepted` · `dropped[reason]` | 🟡 12-07 이후만 |
| 8 | 상세 fetch | `fetchCalls` | 🟡 12-07 이후만 |
| 9 | 상품 페이지 확인 | `usableProductUrls` | 🟡 12-07 이후만 |
| 10 | 판정 도달 | `miEligibleCandidates` → `producers.*`(판정 후 남은 수) | 🟢 / 🟡 |

규칙: 실행 수와 후보 수를 섞지 않는다 · 실행별 합(`producers`)과 고유 URL(`candidate_reviews`)을 섞지 않는다 · `REVIEWED_SAME` 을 자동 검색 성능에 넣지 않는다 · `weakDropped` 는 판정 **뒤** 탈락 수다.

## STEP 6 — 구현 제안(효과 · 경로 · 위험 · 검증)

| 순위 | 항목 | 기대 효과 | 경로 | 위험 | 검증 |
|---|---|---|---|---|---|
| 1 | `/today` 일괄 경로 웹 검색 끄기 | 일괄 1회당 Apify N회 → 0 | `today/page.tsx` 요청 본문 + `check/route.ts:479` | 일괄 확인에서 새 판매처 발견 사라짐 | 단위 테스트 + 호출 수 단언 |
| 2 | 35회 원인 분류(승인 시) | 개선 대상 확정 | 운영 DB 읽기 + 이 분류기 | 없음(읽기 전용) | 분류 합 = 35 |
| 3 | 국내용 한글 브랜드 질의 | 국내 후보·SAME 증가 가능 | `query-planner.ts` composite | 🔴 상품당 1질의 원칙 → 2질의면 비용 2배 · CPO 결정 | 같은 상품 A/B(실행 간 겹침 3~30% 이므로 다회) |
| 4 | `skipped` 저장 · 이름 정정 | 원인 직접 판독 | `check/route.ts` 저장 칸 | 낮음 | 계약 테스트 |
| 5 | 등록부-웹 검색 중복 계측 | 등록부 고유 기여 측정 | `candidatePoolStats` | 낮음 | 계약 테스트 |
| 6 | 검색 결과 캐시 | 재실행 비용 감소 | 신규 저장소 | 외부 URL 저장 정책 충돌 | — |
