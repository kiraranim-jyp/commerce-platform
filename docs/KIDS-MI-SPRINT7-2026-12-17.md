# KIDS MI SPRINT 7 — 소싱 결과 화면 연결 및 비용 스냅샷 설계 (2026-12-17)

기준: SPRINT 6 완료 · commit/push/merge/deploy 없음 · DB 접근·Migration 적용 없음.

## 1. 실제 화면·API 경로 (STEP 1)

```
POST /api/price-history/check          → 소싱 결과(sourcingCost) «응답에 없음»
   └ 끝나면 화면이 GET 을 다시 부른다(loadPriceHistory)
GET  /api/price-history/[snapshotId]   → computeMarketIntelligence 반환을 그대로 펼침 → sourcingCost 있음
   └ DomesticPriceIntelligencePanel (운영: presentation="HIDDEN" — 훅만 돌고 화면은 그리지 않는다)
        └ 콜백 채널로 CommerceWorkspace 에 값을 올린다(기존 두 채널: 시장 비교 · 판단 요약)
              └ CommerceWorkspace 가 실제 셀러 화면을 그린다
```

- 🔴 **함정 하나를 실제로 밟았다가 되돌렸다.** 처음에는 `MiPanelView` 안에 구역을 넣었는데, 실제 셀러 화면 마운트에서 구역이 서지 않았다. 원인은 운영 패널이 `presentation="HIDDEN"`이라 `MiPanelView`가 **한 번도 마운트되지 않는다**는 것이었다. 기존 주석이 경고하던 「테스트는 초록인데 화면은 그대로」 경로다. 이 배선은 제거했고, 기존 콜백 패턴을 따라 Workspace 쪽으로 옮겼다.
- 화면은 GET 응답 하나만 읽는다. 최초 분석 직후에도 GET을 다시 부르므로, 최초 분석과 재조회가 같은 값을 쓴다(새 계산 0 · 새 저장 0).
- 공식·참고·제외 후보, 사이즈, 비용 6항목, 도착원가 미산출 사유는 전부 `sourcingCost` 안에 이미 있었다. 이번 스프린트 이전에는 화면 소비처가 **0건**이었다.

## 2. 변경 파일

| 파일 | 변경 |
|---|---|
| `pipeline/commerce/OverseasCostReviewView.tsx` | 신규 — 표시 전용 컴포넌트 |
| `pipeline/commerce/DomesticPriceIntelligencePanel.tsx` | `PriceHistoryResponse.sourcingCost?` · 세 번째 콜백 `onOverseasCostReviewChange`(GET 값 그대로 · ref 패턴) |
| `pipeline/CommerceWorkspace.tsx` | `overseasCostReview` state · 콜백 연결 · `MarketPriceComparison` «아래» 에 `<OverseasCostReviewView>` |
| `_lib/overseas-sourcing-cost.ts` | 후보마다 사이즈 원문(`sizes`) · 결과에 원본 사이즈(`originSizes`) — 화면 근거용, 판정 불변 |
| `pipeline/commerce/__tests__/kids-sprint7-sourcing-view.test.ts` | 신규 11건 |

## 3. 화면 구현 결과 (STEP 2)

`🧾 해외 판매처 원가 검토` 구역 — 기본 접힘, 값이 없으면 렌더하지 않는다(기존 화면 불변).

| 요구 | 구현 |
|---|---|
| A 판매처 분류 | 공식 / 참고(공식 비교에서 제외 · 참고 사유) / 제외(사유). 🔴 제외 목록에 참고 후보를 다시 넣지 않는다 |
| B 사이즈 근거 | 「원본 {원문} / 이 판매처 {원문}」 + 판정. 없으면 **「미확인」**. 표기가 다르면 「겹치는 표기 없음(불일치로 단정하지 않음)」 |
| C 비용 6항목 | 항목별 금액 · 상태(실제 확인/판매자 입력/추정/근거 없음) · 근거. 금액이 없으면 **「금액 없음」** — 0원으로 쓰지 않는다 |
| D 도착원가 | 6항목이 모두 금액을 가질 때만 금액을 보여준다(추정 포함/실제 확인). 아니면 「도착원가 미산출 — 확인 안 된 항목: …」과 「부분 비용(상품가+배송비만)」. 도착원가가 없으면 결론은 「확정할 수 없습니다」이고, **최저·절감 문구를 쓰지 않는다** |
| E 데이터 상태 | 「저장된 수집 기록 기준(관측 시각) · 현재 가격·재고를 다시 확인한 값이 아닙니다」 · 「공식 후보 = 동일상품 판정에 더해 판매중·확인가·현지 통화·사이즈 호환을 통과한 판매처」 |

## 4. 비용 스냅샷 설계안 (STEP 3 · 🔴 구현 0 · Migration 0)

### 4-1. 기존 구조를 재사용할 수 있는가 — 넷 다 불가

| 후보 | 불가 이유 |
|---|---|
| `candidate_reviews` | 후보의 «최신 상태» 행이다. 볼 때마다 갱신된다 ⟹ 과거 값이 덮인다. 비용 칸을 더하면 그 성질이 깨진다(CPO도 금지) |
| `price_observations` | 판매처 가격의 시계열이다. 비용 6항목·상태·근거 칸이 없다. 의미를 섞으면 기존 집계 owner가 오염된다 |
| `product_snapshots.workspace` | 상품 편집 상태다(가변). 판단 이력을 넣으면 의미가 둘이 된다 |
| `exchange_rates` | 통화마다 **최신 1행**(PK = currency)이다 ⟹ 과거 환율을 재현할 수 없다. 그래서 스냅샷이 환율을 **직접 담아야** 한다 |

⟹ **별도의 추가 전용(append-only) 테이블이 필요하다.**

### 4-2. 제안 — `sourcing_cost_snapshots`

| 칸 | 내용 |
|---|---|
| `id` | uuid PK |
| `analysis_run_id` | uuid — POST `/check` 1회 = 1 run. 같은 run의 행을 묶는다 |
| `workspace_id` · `snapshot_id` | 소유 경계 · 원상품(FK `product_snapshots`) |
| `candidate_url` | `reviewKey` 정규화 키(= `candidate_reviews` 와 같은 키) · 원본은 원상품 URL |
| `role` | `ORIGIN` / `OFFICIAL` / `REFERENCE` / `EXCLUDED` |
| `exclusion_reason` | 참고·제외 사유(없으면 null) |
| `computed_at` | 계산 시각 |
| `rule_version` | 평가 규칙 버전(규칙이 바뀌어도 과거 판단을 그 규칙 이름과 함께 읽는다) |
| `price` | `{amount, currency, price_status, observed_at}` — 판매처 표시가 원문 |
| `cost_lines` | jsonb · 6항목 각각 `{amount_krw, status, basis, input_method}` (input_method: PAGE / SELLER_SETTING / DEFAULT / POLICY_RULE / NONE) |
| `fx` | jsonb `{currency, rate_krw, source, fetched_at}` — 적용 환율과 기준 시각 |
| `landed_cost_krw` · `landed_cost_status` · `unknown_lines` | 산출 가능 여부와 미산출 사유 |
| `size` | `{origin, candidate, compatibility}` 원문·판정 |

- **중복 방지:** `unique(analysis_run_id, candidate_url)`
- **수정 방지:** `UPDATE`·`DELETE` 권한을 회수하고 트리거로 거부한다. 쓰기는 service_role의 `INSERT`만 허용한다.
- **재계산과의 관계:** 화면 기본값은 지금처럼 «현재 재계산»이다. 「판단 당시 보기」만 `analysis_run_id`로 스냅샷을 읽는다. 재분석하면 새 run이 쌓이고, 과거 행은 그대로 남는다.
- **후보 데이터와의 연결:** `(snapshot_id, candidate_url)`이 `candidate_reviews`의 부분 유니크 키와 같다. 그래서 FK 없이 조인할 수 있고, 후보 행이 지워져도 스냅샷은 남는다.
- **쓰기 위치(구현 시):** POST `/check`에서 `computeMarketIntelligence` 직후, 이력 저장과 같은 non-fatal `try/catch` 안. 저장이 실패해도 가격 확인 자체는 실패시키지 않는다.

### 4-3. 영향 · 위험

- 신규 테이블 1개다. 기존 테이블 변경 0 · 기존 쿼리 변경 0.
- 저장량은 분석 1회당 후보 수만큼 행이 늘어난다(현재 원상품당 해외 후보 0~15). 보존 기간 정책이 필요하다(CPO 결정).
- 「판단 당시 보기」 화면은 별도 작업이다.

### 4-4. 테스트 계획 (구현 시)

1. 격리 DB에서 migration을 적용하고, UPDATE·DELETE 거부와 중복 run·URL 거부를 확인한다.
2. 같은 입력을 두 번 분석하면 run 2개가 쌓이고 첫 run은 불변인지 확인한다.
3. 환율이 바뀌어도 과거 run의 금액이 그대로인지 확인한다.
4. UNKNOWN 항목이 0으로 저장되지 않는지 확인한다.
5. 저장 실패가 POST 응답을 실패시키지 않는지 확인한다.
6. 변이 검증: 불변 트리거 제거, UNKNOWN → 0 저장.

## 5. 검증 (STEP 4)

| 축 | 결과 |
|---|---|
| 신규 화면 테스트 | 11 passed — 분류·사이즈·6항목·미산출 사유·부분 비용 오표시 방지·접힘·운영 HIDDEN 패널 → 콜백 · Workspace 배선 · 재조회 동일 |
| 변이 X1~X7 | 7종 전부 FAIL 로 잡힘 · 원본 복원 확인 |
| 전체 회귀 · typecheck · build | §6 |

변이 목록:
- X1 제외 목록에 참고 후보 재노출
- X2 금액 없음 → ₩0
- X3 도착원가 없을 때 상품가 최저로 결론
- X4 사이즈 미확인 → 「호환」
- X5 패널 콜백 제거
- X6 기본 펼침
- X7 화면 제목에 「소싱」

### 5-1. 기존 가드가 잡은 것 (WU-058)

- 1차 회귀에서 **신규 실패 1건**이 나왔다: `wu-058-sourcing-removed`의 「StageBody·Workspace에 `sourcing` 단어 금지」.
- 이 가드의 목적은 과거에 제거한 「③ 소싱 선택」 단계가 되살아나는 것을 막는 것이다.
- 🔴 **가드는 풀지 않았다.** 이름을 옮겼다:
  - 컴포넌트: `OverseasCostReviewView`
  - state: `overseasCostReview`
  - 콜백: `onOverseasCostReviewChange`
  - 화면 제목: 「🧾 해외 판매처 원가 검토」
- 화면 문구에 「소싱」이 없다는 단언(V-7)과 Workspace 단어 단언(M-4)을 추가했다.
- 서버 필드명 `sourcingCost`는 그대로다. Workspace는 그 이름을 읽지 않는다.

## 6. 테스트·빌드·Git·DB 상태

| 항목 | 결과 |
|---|---|
| 전체 회귀 | 실패 20파일 / 57건 — 기준선과 **동일**(신규 0 · 해소 0) · 통과 12,205 |
| typecheck | admin 0 |
| build | `next build` EXIT=0 |
| 구현 | 완료(화면 연결) |
| 테스트 | 완료 |
| DB 적용 | **없음** — 086 포함 운영 미적용 · 스냅샷 테이블은 설계만 |
| 배포 | **없음** |
| Production runtime 검증 | **없음** — 실제 운영 화면에서 값이 서는지는 086 적용·배포 뒤에 확인해야 한다 |

## 7. 미해결 위험 · 다음 작업

1. **086 미적용 상태로 배포하면**, 재조회 사이즈가 null이 된다. 그러면 화면의 공식 후보가 「사이즈 미확인」 참고 후보로 보인다(거짓은 아니고, 정보가 줄어든다).
2. 현재 KIDS 데이터에서는 관세·부가세·결제 수수료·구매대행 수수료가 「근거 없음」이다. 그래서 화면은 항상 「도착원가 미산출」을 말한다. 이것이 정상 상태다.
3. 비용 스냅샷(§4)은 설계만 했다. 테이블·보존 기간·「판단 당시 보기」 화면은 CPO 결정 후 별도 작업이다.
4. 실제 판매처 페이지 검증과 신규 원상품 11개 검증은 미측정이다(접근 환경 없음).
