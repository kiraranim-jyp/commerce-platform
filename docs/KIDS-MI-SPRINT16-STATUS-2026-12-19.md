# KIDS MI SPRINT 16 — 해외 SAME 판매처 재고 확인 기능 (2026-12-19)

🔴 commit/push/merge/deploy 0 · Production DB 0 · migration 0 · Production 미검증.

## 1. 구현
| 파일 | 내용 |
|---|---|
| `packages/crawler/src/shopify-js-stock.ts`(신규) | `.js` 응답 → 변형별 재고 · 사이즈 연결 · 상품 단위 상태 · 실패 사유. 요청 1회(`fetchShopifyJsStock`) |
| `packages/crawler/src/rate-limit/domain-rate-limiter.ts` | `fetchOnceWithDomainRateLimit` 추가 — 도메인 간격·SSRF/DNS 가드는 그대로, **429 재시도·직접 경로 재요청·리다이렉트 추적 없음**. 기존 함수 동작 불변(옵션 기본값) |
| `apps/admin/.../_lib/overseas-stock-probe.ts`(신규) | 요청 대상 선정(참고 후보 중 사유가 정확히 재고 미확인 + 사이즈 호환) · 상한 5 · 결과 → 품절 입력 |
| `apps/admin/.../_lib/market-intelligence.ts` | 평가를 함수로 감싸 «평가 → 대상만 재고 확인 → 재평가». probe 가 없으면 이전과 동일 |
| `apps/admin/.../_lib/overseas-sourcing-cost.ts` | 결과에 `stockEvidence?` 칸(타입만) |
| `apps/admin/.../check/route.ts` | POST 에서만 probe 전달 · 응답에 `sourcingCost` 추가 |
| `DomesticPriceIntelligencePanel.tsx` | POST 응답의 `sourcingCost` 를 이번 분석 동안 우선(자동 1회차 · 다시 분석 두 곳) |
| `OverseasCostReviewView.tsx` | 재고 근거 표시 — 판매중 확인 / 품절 확인 / 재고 미확인 · 사이즈별 · 수집 시각 · 출처 · 실패 사유 |

판정 규칙: 변형 — backorder → 판매중 · 수량 >0/≤0 · 수량과 `available` 충돌 → UNKNOWN · 수량 없으면 `available` · 재고 추적 명시적 꺼짐 + `available:false` → UNKNOWN(보류) · 누락 → UNKNOWN. 사이즈 — 옵션 1축 · 문자열 완전 일치 변형 1개일 때만. 상품 — 판매중 ≥1 → 판매중 · 전부 품절 → 품절 · 그 외 UNKNOWN. 실패(429 · 3xx · HTTP 오류 · 연결 실패 · 빈 응답 · 파싱 실패 · 다른 handle · 변형 없음) → UNKNOWN.

## 2. MI 연결
- 대상 = 동일상품 SAME · 가격 검증 · 통화 · 환율을 통과하고 **재고만** 남은 참고 후보. 같은 28건 기록에서 정확히 cissywears · tinyapple(Hug Hairy Monster) · bobochoses(B226AC117).
- 판매중 → 공식 3 · 품절 → 제외(품절) 3 · UNKNOWN → 참고 그대로 3(오프라인 반사실).
- 불변: 후보 `soldOut` · Identity · 국내 가격 집계 · 국내 등록부 · 수량 우선(수량 근거가 있는 후보는 애초에 대상 아님) · GET 재진입·QA 는 요청 0.

## 3. 실제 수집
- 3곳 각 1회(2026-12-19T05:22:54Z) — **3/3 연결 실패(`NETWORK_ERROR`) → 재고 미확인 유지**. 세션 네트워크 정책이 판매처 호스트를 막는다(SPRINT 15A 실측과 같은 원인). 재시도·우회 0.
- ⟹ 실제 재고 확인 결과 **0건** · MI 분류 변화 **0건**(실측). 기능은 오프라인 fixture 로만 검증됐다.

## 4. 저장 · 화면 재진입
- 기존 저장 구조(`candidate_reviews`)에 재고 근거를 담을 칸이 없다 → 이번 분석(POST) 동안만 보이고 새로 고침하면 재고 미확인으로 돌아간다.
- 필요한 변경(미적용 · 제안): `candidate_reviews` 에 `stock_evidence jsonb`(상품 상태 · 출처 · 수집 시각 · 사이즈별 상태 · 실패 사유) 한 칸 · null = 미확인 · backfill 금지. GET 은 저장값을 «수집 당시» 로 그대로 표시하고 다시 요청하지 않는다.

## 5. 검증
- 신규 테스트 30(판정 25 · 화면 5) — CPO 필수 17항 포함.
- 변이 10종(미확인→판매중 · 충돌 무시 · probe UNKNOWN→판매중 · 수량보다 재고 근거 우선 · handle 검사 제거 · 사이즈 정규화 · GET 에서 probe · 후보 soldOut 덮어쓰기 · 429 재시도 · 리다이렉트 추적) 전부 FAIL → 바이트 복구.
- 🔴 회귀 1회차에서 기존 계약 `kids-same-sourcing.test.ts` C-1(원가 평가의 품절 입력은 `overseasSoldOutByUrl.get(r.url) ?? null`)이 FAIL — 계약을 고치지 않고 코드를 바꿨다: 평가 함수가 **맵** 을 받고, 재평가는 후보 맵의 **사본**(비어 있던 칸만 재고 근거로 채움)을 넘긴다. 변이 2종(수량 우선 제거 · 원본 맵 덮어쓰기)을 다시 돌려 FAIL 확인 → 총 변이 12종.
- 전체 회귀 실패 집합이 기준선과 동일(20 파일 / 57 테스트) · 통과 12,254 → 12,284 · typecheck admin 0 · crawler 5(기준선) · `next build` EXIT 0.
- 미커밋 52 → 58(신규 5 · 수정 1: `domain-rate-limiter.ts`).
