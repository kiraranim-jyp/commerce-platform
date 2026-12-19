# KIDS MI SPRINT 10 — AI Search 운영 공급 경로 검증 (2026-12-17)

🔴 조사 전용이다. 운영 코드 0 · 설정/flag/토큰 0 · DB 접근 0 · 네트워크 요청 0 · commit 0.
🔴 **운영 숫자는 새로 재지 않았다.** 아래 운영 수치는 전부 **기존 저장 기록**
`docs/RODM-MEASUREMENT-RESULT.md` · `docs/CPO-EXEC-2026-12-11-REPORT.md`
(2026-12-11 · PostgreSQL 읽기 전용 세션 · COMMIT 0)을 **인용** 한 것이다. 실시간 검증 **0건**.

## 🔴 SPRINT 9 정정 — 「AI Search 운영 공급 0」은 틀렸다
Gemini 는 0 이 맞다. 그러나 **Apify 웹 검색(`WEB_SEARCH`)은 운영에서 후보를 냈다** —
2026-12-11 기록상 P1 실행 60회 중 **25회** 에서 후보 **59**(국내 7 · 해외 32 · 시장 미확정 20).
SPRINT 9 는 저장 표본(STEP4 70행)만 봐서 이 기록을 놓쳤다. SPRINT 9 문서의 해당 줄과
B/C 정의(B = 응답 받음 64/70 · C = 상품 페이지 58/64)를 고쳤다.

## STEP 1 — 실행 구조(코드)

진입점 셋 — 🔴 공급자가 «진입점마다» 다르다:

| 진입점 | 호출 | 웹 검색 | 목록 hop | 재투입 | Gemini |
|---|---|---|---|---|---|
| 스냅샷 생성 직후 | `snapshots/route.ts:87` → `runDomesticPriceCheckForNewSnapshot` | ❌ 안 켬 | ❌ | ❌ | flag |
| 분석 화면 자동 1회 · 「지금 확인/다시 분석」 | `pipeline/page.tsx:306·530` → `check/route.ts:440` | ✅ `webSearch: true`(:479) | ✅(:472) | ✅ 있으면 | flag |
| 오늘 화면 일괄 확인 | `today/page.tsx:168` → 같은 `check` | ✅ | ✅ | ✅ | flag |

🔴 관측: `check/route.ts:474-478` 주석은 「일괄 cron 은 켜지 않는다(외부 과금)」고 적지만
`/today` 일괄 확인은 **같은 check route 를 상품마다 부른다** ⟹ 일괄 확인 1회 = 상품 수만큼
Apify 검색. 고치지 않았다(비용 정책 사안 · CPO 판정).

공통 후단: 공급자별 URL → `collectUrlCandidatePool`(URL 모양 분류 · `factsFromProductUrl` ·
도착지 검사) → `withConfidence` → 샵 대표 선정 → 증거평가 게이트 → `judgeDomesticCandidate`
→ transient sink(샵당 1건) → `recordSeenCandidates`(candidate_reviews) →
`saveSnapshotSearchRun`(`workspace.searchRun` · 생산자×시장 funnel · 질의 원문).

## STEP 2 — 공급자별 상태

| 공급자 | 코드 | 켜는 조건 | 운영 산출(2026-12-11 기록 · P1 60회) | 상태 판정 |
|---|---|---|---|---|
| Gemini | `gemini-candidate-pool.ts:74` | env `MI_GEMINI_DISCOVERY_ENABLED==="true"` · 기본 OFF | **0** | 🔴 꺼짐. 사유 기록: 선불 크레딧 0(402 실측 · 2026-10-27) + CPO HARD STOP(비용 미승인) · `DISCOVERY-STRATEGY-LOCK.md:42·88` |
| Apify 웹 검색 | `web-search-pool.ts:438` | check route 에서 항상 켬 · 품번/질의 없으면 `NO_MODEL_CODE` · 토큰 없으면 `NOT_CONFIGURED` · 상품당 1회 | **59 후보 / 25회** | 🟢 운영 작동. 토큰은 Production 전용 Encrypted 라 직접 확인 불가 — **산출이 있으므로 그 시점에 토큰이 있었다(간접 증거)** · 35회는 후보 0 또는 건너뜀(사유 분해 미측정) |
| 해외 등록부 | `overseas-auto-pool.ts` → `listComparisonShops` → `searchComparisonShops` | 항상 | **127 / 59회** | 🟢 작동. 활성 행 수는 운영 DB 라 이번 미측정(과거 기록 WU-130 2026-10-20: 등록부 35 → 자격 30 → 응답 9 · 어댑터 없음 20 · 오류 1) |
| 국내 목록 hop | `domestic-listing-pool.ts` | check route 에서 켬 | **34 / 34회** | 🟢 작동(국내 전용) |
| 셀러 URL | `url-candidate-pool.ts` | 붙여넣기 입력 있을 때 · 입력칸 기본 숨김 | **0** | 사용 없음 |
| 사람 검토 재투입 | `REVIEWED_SAME` | 과거 SAME URL 있을 때 | **375 / 40회** | 🔴 **발견이 아니다** |

## STEP 3 — 출처 분포(같은 기록)

후보 합 **595**(실행별 카운터 합 · 고유 URL 아님): 재투입 375(**63%**) · 해외 등록부 127 · 웹 검색 59 · 국내 목록 34 · Gemini 0 · 셀러 0.
⟹ **신규 자동 발견은 220(37%)**, 그중 «AI/웹 검색» 에 해당하는 것은 Apify **59(10%)** 뿐이다.
국내 80 중 재투입 39 · 신규 41(목록 34 · 웹 7).
🔴 SPRINT 9 의 70행·33행(전부 `REVIEWED_SAME`)은 자동 검색 성능 측정에 쓰지 않는다.

## STEP 4 — 단계 정의(고정)

A 검색 후보 · **B URL 응답 받음** · **C 실제 상품 페이지 확인**(B 와 분리 · 비상품 도착은 C 탈락) ·
D 브랜드 · E 상품명 · F 품번 · G 가격·통화 · H 사이즈 · I 재고 · J 공식성 · K 한국 배송.
각 칸은 「확보 / 사이트에 없음 / 수집 안 함 / 접근 실패 / 미측정」으로 분리한다.
기록만으로 가능: A~I(저장 표본) · 생산자별 A·판정 분포(searchRun).
실시간 필요: J · K 전부, 그리고 생산자별 B·C(searchRun `candidatePool` 분모 **1** · 측정불가).

## STEP 5 — 자동 발견 성능(기록 범위)

| | 웹 검색(Apify) | 해외 등록부 | 국내 목록 |
|---|---|---|---|
| 실행당 후보 | 59/60 ≈ 1.0(후보>0 실행 25) | 127/60 ≈ 2.1 | 34/60 |
| 판정 도달(candidate_reviews 행) | 국내 6 · 해외/미확정 49 | 해외 271 | 국내 34 |
| SAME / PRESUMED | 국내 1/5 · 해외 36/13 | 46/222 | 0/34 |
| 가격 보유 | 국내 6/6 · 해외 48/49 | 271/271 | 34/34 |
| 사람 검토 | 0 | 38 | 0 |

🔴 중복 제거 전후 수 · 상품 페이지 도달 수(B·C)는 생산자별로 **미측정**(candidatePool 분모 1).
🔴 `weakDropped` 518 은 **MI 판정 뒤** DROPPED 수다(`check/route.ts:646`) — RODM 문서의
「URL 단계에서 버려진 수」 표현은 틀렸다. 사유 분해는 미측정.
🔴 이 숫자는 2026-12-11 시점이고 그 뒤 실행은 미측정이다.

## STEP 6 — 다음 우선순위(제안 · 🔴 설정 변경 0)

1. **Apify 웹 검색의 «후보 0» 35회 원인 분해** — 질의 없음(품번 없음) / 토큰 / 검색 0건 / 실패를
   `searchRun.search.skipped·failed·organic` 로 가른다(이미 저장되는 칸 · 운영 DB 읽기 승인 필요).
   기대 효과: 유일한 작동 AI 검색 경로의 공급 상한 확인. 정책 영향 0.
2. **질의 품질** — 웹 검색 해외 후보의 SAME 36/49 는 높다. 국내 1/6 은 낮다 ⟹ 국내 질의 별도 검토.
3. **생산자별 B·C 계측 분모 확보** — `candidatePool` 이 12-07 이후 1회뿐. 실행이 쌓이면 측정 가능(코드 변경 0).
4. 해외 등록부 어댑터 없음 20/30 — 공급 확대는 어댑터 추가(§10 금지 · 별도 승인).
5. Gemini — 비용·정책 결정(CPO/CEO). 기술적으로는 flag 하나지만 402 상태.
6. `/today` 일괄 확인의 Apify 과금 곱셈 — 비용 정책 판정.
그 뒤에 배송·통화 수집(SPRINT 9 STEP 6).

## 완료 기준 답

- AI Search 가 작동하는가 → **Apify 웹 검색은 작동한다(기록 기준). Gemini 는 꺼져 있다.**
- 어떤 공급자가 후보를 만드는가 → 재투입 63% · 해외 등록부 21% · 웹 검색 10% · 국내 목록 6%.
- 공급 0 의 이유 → Gemini 만 0: flag OFF + 선불 크레딧 0 + 비용 미승인.
- 자동 발견 vs 사람 검토 → 신규 220 vs 재투입 375.
- 상품 페이지·판정 도달 → 판정 도달은 있음(위 표) · 상품 페이지 도달률은 생산자별 미측정.
- 먼저 손볼 것 → Apify 후보 0 실행 35회의 원인 분해(운영 읽기 승인 필요).
