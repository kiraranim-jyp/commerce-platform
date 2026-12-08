# D1 · D2 ORIGIN_FX 오염 — 복구 SQL · 공통 코드 결함 · 검증 절차

> 🔵 **상위 보고 자료 = `docs/CTO-REPORT-COST-ELIGIBILITY-RELEASE.md`.** 이 문서는 그 부록(DB 복구 절차 · 검증 16항)이다.


작성 2026-12-08 (CTO) · 🔴 **DB 쓰기는 미승인이다.** 이 문서와 SQL 은 «작성·검토» 까지다.

| 파일 | 역할 |
|---|---|
| `docs/sql/d1d2-backup.sql` | 복구 전 상태를 JSON 으로 뜬다 (**읽기만** · 백업 테이블 생성 0) |
| `docs/sql/d1d2-hash.mjs` | 그 JSON 의 SHA-256 (직렬화 방식을 이 파일이 정의한다) |
| `docs/sql/d1-recovery.sql` | **D1 복구** — ①+② 를 한 트랜잭션에서 (필수) |
| `docs/sql/d1-rollback.sql` | D1 롤백 (원본 값 리터럴 · `updated_at` 까지 복원) |
| `docs/sql/d2-recovery.sql` | **D2 복구** — 관측 4건 DELETE (🟡 코드 수정 뒤에는 **선택**) |
| `docs/sql/d2-rollback.sql` | D2 롤백 |

🔴🔴 **파일을 D1/D2 로 갈랐다**(CPO 「트랜잭션 안전성 재검토」의 결과). D1 의 ①과 ②는
**한 트랜잭션이어야 하지만**(한쪽만 고치면 다른 쪽이 되살린다) D2 는 독립이고, 공통 코드
수정 뒤에는 **증상이 코드로 막히므로** 실행 여부가 CPO/CEO 판단이 된다.

---

## 0. 실행 순서 — 🔴 코드 수정이 «먼저» 다

```
① 공통 코드 수정 배포  (selectCostEligibleOriginObservation · §4)
        ↓
② d1d2-backup.sql → d1d2-hash.mjs  (백업 + 해시 기록)
        ↓
③ d1-recovery.sql  (CEO 승인 후 · psql)
        ↓
④ 검증 (§6)
        ↓
⑤ (선택) d2-recovery.sql  — CPO/CEO 판단
```

🔴 **순서를 뒤집으면 안 된다.** 실측(§3):
- **코드 수정 없이 D1 복구만** 하면 `costPriceKrw = 270,400`(품절 KR_MARKET)이 남아
  `sellability` 가 **GREEN「판매 추천」** 이 된다.
- **D1 복구 없이 코드 수정만** 하면 ①이 `sold_out = null` 이라 **4억이 그대로 남는다.**
- ⟹ 🟢 **둘을 같이 해야** 「오염 제거 + 근거 없는 가격 생성 0」이 동시에 달성된다.

---

## 1. 실측 전모 (2026-12-08 · 읽기 전용)

### D1 `680131b2-109e-4be2-8fb1-689575affa5d` — Dalila Coat · IN_PROGRESS

| id | source_label | 금액 | 통화 | exchange_rate | price_krw | sold_out | market_code |
|---|---|---:|---|---:|---:|---|---|
| **cb32d068** | **ORIGIN_FX** | **270,400** | **EUR** | 1507.46 | **407,617,184** | **null** | (null) |
| 67df1386 | KR_MARKET | 270,400 | KRW | NULL | 270,400 | true | en-kr |
| 36f48c3e | MARKET_PROBE | 168.8 | USD | 1346.788… | 227,338 | true | en-us |
| 792aa249 | MARKET_PROBE | 125.6 | GBP | 1806.856… | 226,941 | true | en-gb |
| 6943f155 | MARKET_PROBE | **135** | **EUR** | 1507.46 | 203,507 | true | en-de |
| 4583a8b2 | MARKET_PROBE | 31,000 | JPY | 8.526… | 264,332 | true | en-jp |
| 9ab69531 | MARKET_PROBE | 240 | AUD | 928.467… | 222,832 | true | en-au |
| 9264a438 | MARKET_PROBE | 245 | CAD | 954.995… | 233,974 | true | en-ca |

canonicalProduct: `{"value":{"amount":270400,"currency":"EUR"},"source":"ORIGINAL","confidence":0.9}` ·
priceValidity **VALID** · `updated_at` **2026-11-10T06:17:18.442000+00:00**

🔴🔴 **「라벨 교체」가 실측으로 확증됐다** — ①의 금액 **270,400** 이 같은 배치 KR_MARKET
(270,400 **KRW**)과 **글자 그대로 같고**, 진짜 EUR 가격은 en-de **135 EUR** 다. 그리고
8건 중 **①만 `sold_out = null`** 이라 유일하게 원가로 승격된다.

🟢 **잔존 7건은 전부 `sold_out = true`** 다(가드로 확인 · `sold_out IS NOT TRUE` = **0건**).
그래서 ①을 지우면 원가 승격 대상이 사라지고 폴백이 ②로 간다 — **②도 같이 처리해야 하는 이유.**

### D2 `3dbee09f-…f23f76` · `74bbe30a-…52de8ea` — Baby Boys White Logo Top (같은 상품 · 중복 스냅샷)

각 snapshot 에 관측 **2건**, 합 4건. 전부 동일 모양:
ORIGIN_FX · **84 CAD** · `exchange_rate` **NULL** · `price_krw` **84** · `sold_out` **true**

canonicalProduct(양쪽 동일): `{"value":{"amount":84,"currency":"CAD"},…,"confidence":0.95}` · **VALID** 🟢 건강

🔴 **당시 환율로 복구하는 길은 없다** — `exchange_rates` 는 통화당 **1행(현재값)** 만 보관하고
날짜 이력이 **없다**(실측 12행 · `fetched_at` 전부 2026-12-04 · CAD 924.974046).
현재 환율을 2026-09-09 관측에 써 넣으면 **그 관측이 거짓이 된다.**

---

## 2. 🔴🔴 기존 D2 진단을 정정한다

> 기존 기록: 「`exchange_rate` null 이라 `84 CAD → 원가 84원`(**과소**)」

**틀렸다.** 운영 함수를 직접 불러 재현한 결과:

```
costSource         = STATIC_SNAPSHOT        ← 4건이 전부 sold_out=true 라 승격되지 않는다
resolvedOriginal   = 84 CAD                 ← 착지원가·추천가는 canonicalProduct 를 쓴다(정상)
costPriceKrw       = 84                     ← 🔴 그러나 이 칸은 sold_out 을 «보지 않는다»
sellability        = GREEN "판매 추천" · 마진 99.9%     🔴🔴
```

🔴🔴 **증상은 「과소」가 아니라 «거짓 판매 추천» 이다.** 원인은 두 칸의 비대칭이다 —
`costSource`(`market-intelligence.ts:825`)는 `soldOut !== true` 를 보지만
`costPriceKrw = originHistory[0]?.priceKrw`(`:777`)는 **보지 않는다.**

🟢 그리고 추천가/수익성 축은 **이미 막혀 있었다** — `SPRINT2-①` 의 `if (!cost.isRateEstimate)`
게이트가 환율 미확인 원가로 추천가를 만들지 않는다. 🔴 그러나 `sellability` 는 그 게이트 **밖** 이다.

---

## 3. D1 세 경우 — 운영 함수 결과 비교 (CPO 지시 A)

복구를 **입력에만** 적용해 운영 함수(`selectCostBasisOriginObservations` ·
`resolveOverseasShipping` · `computePriceBreakdown` · `buildRecommendationFromInput` ·
`computeSellability`)를 다시 불렀다. 🔴 DB 는 읽기만 했다.
국내 시장가는 네 경우에 **같은 가정값**(lowest 320,000 · average 340,000 · basis EXACT)을 넣었다 —
그 축을 비교 대상으로 삼지 않기 위해서다. 저장된 `priceBreakdown` = `{feePercent:10, shippingKrw:12000, marginPercent:12}`.

### 3-A. 코드 수정 **전**

| | costSource | resolvedOriginal | canComputeCost | landedCostKrw | minimumPrice | targetPrice | CASE | costPriceKrw | sellability |
|---|---|---|---|---:|---:|---:|---|---:|---|
| BEFORE | LATEST_PRICE | 407,617,184 KRW | true | **407,629,184** | 509,536,480 | 522,601,518 | C | 407,617,184 | RED |
| ① MISSING / ② 유지 | STATIC_SNAPSHOT | 270,400 **EUR** | true | 🔴 **385,486,128** | 481,857,660 | 494,212,985 | C | 270,400 | 🔴 **GREEN "판매 추천" 20.5%** |
| ① 유지 / ② MISSING | LATEST_PRICE | 407,617,184 KRW | true | **407,629,184** | 509,536,480 | 522,601,518 | C | 407,617,184 | RED |
| ① + ② MISSING | STATIC_SNAPSHOT | 0 (없음) | **false** | 🟢 산출 안 됨 | 🟢 산출 안 됨 | 🟢 산출 안 됨 | — | 🔴 **270,400** | 🔴 **GREEN "판매 추천" 20.5%** |

🔴 **경우 2(① 유지 / ② MISSING)는 효과가 정확히 0** 이다 — ①이 `LATEST_PRICE` 로 이겨 ②가 쓰이지 않는다.
🔴 **경우 1 은 4억을 3.85억으로 바꿀 뿐** 이다.
🔴 **방식 B(경우 3)도 코드 수정 없이는 GREEN「판매 추천」을 남긴다** — `costPriceKrw = 270,400`
(품절 KR_MARKET)이 `sellability` 로 흐르기 때문이다.

### 3-B. 코드 수정 **후** (§4)

| | canComputeCost | landedCostKrw | costPriceKrw | sellability |
|---|---|---:|---:|---|
| BEFORE | true | **407,629,184** | 407,617,184 | RED |
| ① MISSING / ② 유지 | true | 🔴 **385,486,128** | 🟢 null | 🟢 UNKNOWN "원가 확인 필요" |
| ① 유지 / ② MISSING | true | **407,629,184** | 407,617,184 | RED — **효과 0** |
| **① + ② MISSING** | **false** | 🟢 **산출 안 됨** | 🟢 **null** | 🟢 **UNKNOWN "원가 확인 필요"** |

🟢🟢 **경우 3 + 코드 수정이 유일하게 CPO 목표를 달성한다** —
「오염 가격을 제거하면서 근거 없는 정상 가격을 만들어내지 않는다」.
🔴 **BEFORE 는 코드 수정으로 바뀌지 않는다**(①이 `sold_out = null` 이라 여전히 `LATEST_PRICE`)
⟹ **D1 데이터 복구는 필수다.**

---

## 4. 공통 코드 결함 — `sold_out` 비대칭 (CPO 지시 B)

### 4-A. 결함의 모양

```
costSource / resolvedOriginalAmount        soldOut 을 **본다**      (market-intelligence.ts:825)
costPriceKrw = originHistory[0].priceKrw   🔴 **보지 않는다**        (:777)
costBasis    = originHistory[0].sourceLabel 🔴 **보지 않는다**        (:782)
compute-readiness.ts 의 costPriceKrw        🔴 **보지 않는다**        (:142 · costSource 개념 자체가 없다)
```

그래서 품절 관측의 가격이 `computeSellability`·`computePriceDecision` 으로 흘렀다 —
**지금 살 수 없는 가격으로 수익성을 계산하고 「판매 추천」을 냈다.**

### 4-B. 전수 범위 (운영 DB · 읽기 전용)

```
SELLER_ORIGIN 관측 보유 snapshot                       567
history[0] 가 품절인데 costPriceKrw 가 그 값            171  (30.2%)
그중 sellability 가 GREEN/YELLOW                        171  (전건)
costSource=STATIC_SNAPSHOT ↔ costPriceKrw≠null (모순)   171
exchange_rate null + 외화 (D2 유형)                       2
```

🔴 세 수가 **정확히 같다** — 품절 head ⟺ 두 칸 모순 ⟺ 판매 추천/조건부.
🔴 **D2 유형은 2건뿐** 이고, 나머지 169건은 **환율이 정상인데도** 품절 가격으로 추천을 받고 있었다.
⟹ 🔴🔴 **개별 데이터 복구로 끝날 문제가 아니다.**

### 4-C. 수정 — 술어 하나로 통일

`price-observations.ts` 에 공통 술어를 신설하고 네 자리가 그것을 쓴다:

```ts
export function selectCostEligibleOriginObservation<T extends { soldOut: boolean | null }>(
  history: T[],
): T | null {
  const head = history[0];
  return head != null && head.soldOut !== true ? head : null;
}
```

🔴 **하지 않은 것** — `history.find((o) => o.soldOut !== true)` 로 **더 오래된 비품절 관측을
찾아 올리지 않는다.** 기존 동작은 `history[0]` **하나만** 보므로 find 로 바꾸면 그것은
「품절이면 그 이전 가격을 쓴다」는 **새 정책** 이다. 오염 제거와 원가 확보는 다른 문제다.
🔴 `soldOut === null` 은 **「판정 불가」** 이고 품절이 아니다 — 기존 `!== true` 규칙을 그대로 쓴다.
🔴 `selectCostBasisOriginObservations`(라벨 규칙)에는 `soldOut` 을 **섞지 않았다** — 다른 축이다.
🔴 가격추세(`computePriceChange`/`Trend`)와 `originObservation` 표시는 `originHistory` 를
**그대로** 쓴다 — 품절 이력도 봐야 하는 축이다.

### 4-D. 전수 영향 (before/after · 운영 술어 직접 호출)

| | BEFORE | AFTER | 변화 |
|---|---:|---:|---|
| `costPriceKrw` 값 있음 | 567 | **396** | −171 |
| 품절 가격 사용 | 171 | **0** | 🟢 완전 제거 |
| 두 칸 모순 | 171 | **0** | 🟢 완전 제거 |
| sellability GREEN | 562 | **391** | −171 |
| sellability YELLOW | 0 | 0 | — |
| sellability RED | 5 | **5** | 🟢 **불변**(역방향 변화 0) |
| sellability UNKNOWN | 0 | **171** | +171 |

🟢🟢 **그 171건의 착지원가·추천가는 전건 그대로 산출된다** (실측: `canComputeCost` **171/171** ·
`landedCostKrw` **171/171** · `targetPrice`/추천가 **171/171** — canonicalProduct 기반).
⟹ 사라지는 것은 **판매 추천과 가격 판정뿐** 이다. 「원본 가격은 안다, 지금 그 가격에 살 수
있는지는 확인되지 않았다」가 화면에 정직하게 남는다.

### 4-E. CPO 원칙 5 대조

| | 원칙 | 결과 |
|---|---|---|
| 1 | 판매 불가 관측의 원가 사용 규칙을 **하나로 통일** | 🟢 `selectCostEligibleOriginObservation` 하나 · 네 자리가 공유 |
| 2 | `costPriceKrw` 와 `costSource` 가 **모순되지 않는다** | 🟢 두 칸 모순 **171 → 0** (구조적으로 불가능) |
| 3 | 원가를 계산할 수 없으면 **판매 추천을 내리지 않는다** | 🟢 171건이 GREEN → UNKNOWN「원가 확인 필요」 |
| 4 | 원본 통화 금액을 **원화로 오인하지 않는다** | 🟢 D2 의 `84 CAD → ₩84` 가 원가에서 빠진다 · `isRateEstimate` 게이트 유지 |
| 5 | **다른 상품에도 같은 결함이 있는지** | 🟢 전수 확인 — **171/567 (30.2%)** |

---

## 5. 백업 — 직렬화와 SHA-256 기준 (CPO 지시 4)

| 항목 | 기준 |
|---|---|
| 백업 데이터 직렬화 형식 | `d1d2-backup.sql` 이 `json_build_object` 로 낸 **단일 JSON**. 관측은 `row_to_json` 전 칸, 배열은 `id` 오름차순 고정 |
| 해시 계산 방식 | `d1d2-hash.mjs` — 객체 키를 **재귀적으로 정렬**해 직렬화한 문자열의 SHA-256. `takenAt` 은 **대상에서 제외**(매 실행마다 달라진다) |
| 백업 전후 원본 행 수·값 대조 | §1 의 표가 기준값이다. 복구 전 가드가 **값으로** 다시 확인한다(어긋나면 중단) |
| 복구 대상 외 데이터 변경 여부 | `d1-recovery.sql` 안전장치 2 가 잔존 관측 수(**7**)와 `SELLER_ORIGIN` 전체 수를 확인·고지한다 |
| 롤백 데이터 보존 | **백업 테이블을 만들지 않는다**(그것도 DB 쓰기다). `d1-rollback.sql`/`d2-rollback.sql` 이 원본 값을 **리터럴로** 들고 있고 `updated_at` 까지 복원한다 |

🔴 **과거 R5 보고의 해시(`21f9395e…` / `499b65ff…`)는 대조 기준으로 쓰지 않는다** —
직렬화 방식이 기록되지 않아 **재현할 수 없다**. 🟢 이 문서의 방식으로 재계산한 값:

```
① observation cb32d068  c6b739b049467c5e8a37ec43750103f244069b7b79e4de9fde290255927338ba
② price wrapper         494ad8a0b90d7877c1b170cf47dd90830856f57cdd4650ad11c9ebb393db971d
   (wrapper 원문: {"confidence":0.9,"source":"ORIGINAL","value":{"amount":270400,"currency":"EUR"}})
D2 20c8d7e3 ccc3c389…  bf0783c1 dcef7e72…  741dd76e 6b99642a…  40d94915 b451a702…
```

🟢 데이터가 변하지 않았다는 사실은 **값 자체로** 확인된다 — 270,400 EUR · rate 1507.46 ·
price_krw 407,617,184 가 기록과 글자 그대로 같다.

---

## 6. 검증 — 재확인 (CPO 지시 C)

**SQL 안에서 자동 확인 (어긋나면 트랜잭션 전체 롤백)**

| # | 대상 | 항목 | 기대 |
|---|---|---|---|
| 1 | d1 | ① 대상 행이 기대 값과 일치 (8칸 전수) | 1건 |
| 2 | d1 | ② 대상 wrapper 가 기대 값과 일치 | 1건 |
| 3 | d1 | 🔴 **잔존 7건이 전부 품절** (`sold_out IS NOT TRUE`) | **0건** ← 복구안의 전제 |
| 4 | d1 | ① 삭제됨 | `count = 0` |
| 5 | d1 | ② `priceValidity` | `MISSING` |
| 6 | d1 | ② `amount` / `currency` | `0` / `""` |
| 7 | d1 | ② `price.source` 가 살아 있다 (wrapper 통째 교체 안 함) | `ORIGINAL` |
| 8 | d1 | 잔존 관측 수 | `7` |
| 9 | d1 | `SELLER_ORIGIN` 전체 관측 수를 고지 (대상 외 변경 감시) | NOTICE |
| 10 | d2 | 대상 4건이 기대 값과 일치 (`sold_out IS TRUE` 포함) | 4건 |
| 11 | d2 | 잔존 관측 | `0` |
| 12 | d2 | canonicalProduct 무손상 | 84 CAD · VALID · 2건 |
| 13 | 롤백 | `updated_at` 이 **원본 값으로** 복원됨 | `2026-11-10 06:17:18.442000` |

**사람이 확인 (SQL 밖)**

| # | 항목 | 기대 |
|---|---|---|
| 14 | 운영 함수 재현 — D1 | `landedCostKrw` **산출 안 됨** · `costPriceKrw` **null** · sellability **UNKNOWN** |
| 15 | 운영 함수 재현 — 전수 | 품절 가격 사용 **0** · 두 칸 모순 **0** · RED **5 불변** |
| 16 | 🔴 복구 후 배포 전까지 **그 세 상품을 재분석하지 않는다** | `saveSnapshot` 이 `workspace` 를 통째 교체한다 |

🔴 14·15 는 임시 CONTROL 하니스로 확인한다(§7). 측정 후 명시적 `rm` 으로 지운다.

---

## 7. 검증 하니스 (CONTROL) — 복제식 금지

🔴 운영 owner 를 **직접** 부른다. `apps/admin` 에 임시 파일로 두고 측정 후 삭제한다.
🔴 `getSupabaseAdmin` 은 service-role 키가 필요해 로컬에서 쓸 수 없으므로
`DATABASE_URL`(`packages/database/.env`)을 넘겨 Prisma 로 읽는다.

```ts
// apps/admin/src/app/api/price-history/_lib/__tests__/tmp/d1-control.test.ts
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  selectCostBasisOriginObservations,
  selectCostEligibleOriginObservation,
} from "../../price-observations";
import { buildRecommendationFromInput } from "../../recommendation-input";
import { computePriceBreakdown, DEFAULT_PRICE_BREAKDOWN_INPUT } from "@commerce/pricing/src/breakdown";
import { resolveOverseasShipping } from "@commerce/pricing/src/shipping-basis";
import { computeSellability } from "@commerce/pricing/src/sellability";

const req = createRequire("<repo>/packages/database/");
const { PrismaClient } = req("@prisma/client") as { PrismaClient: new () => any };

// 환율은 외부 호출 없이 DB 에서 읽는다(운영이 saveLastKnownRates 로 저장한 값).
//   SELECT currency, rate::float8 FROM exchange_rates
// 그 뒤 운영 순서를 그대로 베낀다:
//   selectCostBasisOriginObservations → selectCostEligibleOriginObservation
//   → costSource/resolvedOriginal → resolveOverseasShipping
//   → computePriceBreakdown → (!isRateEstimate 면) buildRecommendationFromInput
//   → computeSellability({ costPriceKrw, domestic: { matched, averagePriceKrw } })
```

실행:

```
cd apps/admin
DATABASE_URL="…" ./node_modules/.bin/vitest run \
  src/app/api/price-history/_lib/__tests__/tmp/d1-control.test.ts
```

🔴 **하니스를 짤 때 틀린 것 셋**(다음 사람이 같은 데서 막히지 않게 적는다) —
⒜ `computeSellability` 입력은 `{ costPriceKrw, domestic: { matched, averagePriceKrw } }` 다
(`domesticAveragePriceKrw` 를 평평하게 넘기면 `undefined.matched` 로 크래시한다)
⒝ `PriceRecommendationResult` 의 CASE 칸 이름은 **`marketCase`** 다
⒞ `resolveOverseasShipping` 은 `@commerce/pricing/src/shipping-basis` 에 있다
(`overseas-shipping` 이 아니다).

---

## 8. SQL 검증 결과 (2026-12-08 · 🔴 쓰기 0)

구문과 대상 행 수를 **`EXPLAIN` 으로** 확인했다 — 계획만 뽑으므로 **실행되지 않는다.**

| 파일 | 문장 | 결과 | 대상 행 |
|---|---|---|---:|
| d1-recovery | ① DELETE | 🟢 구문 OK · Index Scan (pkey) | **1** |
| d1-recovery | ② UPDATE | 🟢 구문 OK · Index Scan (pkey) | **1** |
| d1-rollback | ① INSERT | 🟢 구문 OK | 1 |
| d1-rollback | ② UPDATE | 🟢 구문 OK · Index Scan (pkey) | 1 |
| d2-recovery | DELETE 4건 | 🟢 구문 OK · Index Scan (pkey) | **4** |
| d2-rollback | INSERT | 🟢 구문 OK | 4 |

가드 `DO` 블록의 SELECT 는 **읽기** 라 그대로 돌렸다 — d1 가드 **1 / 1 / 0**, d2 가드 **4**
(전부 기대와 일치).

### 트랜잭션 안전성 재검토 (CPO 지시 C)

| 항목 | 상태 |
|---|---|
| `BEGIN … COMMIT` 한 세션 보장 | 🔴 **psql 로만 실행한다**(`-v ON_ERROR_STOP=1`). Prisma 등으로 문장을 쪼개 보내면 `BEGIN` 과 `DELETE` 가 다른 커넥션으로 가 **autocommit 될 수 있다** |
| 가드 실패 시 | 🟢 `DO` 블록의 `RAISE EXCEPTION` 이 트랜잭션을 abort → **전체 롤백** |
| `jsonb_set` 조용한 무동작 | 🟢 `create_missing=false` 라 경로가 없으면 그대로 반환한다 — 안전장치 2 가 **결과 값으로** 잡는다 |
| 이중 실행 | 🟢 복구는 가드 1·2 에서, 롤백은 전제 확인에서 각각 중단된다 |
| `updated_at` 부수 효과 | 🔴 `category-recommendation-cache.ts:50` 의 **정렬 키** 다. 복구가 `now()` 로 올리고 **롤백이 원본 값으로 되돌린다**(검증 13) |
| D1 ①+② 원자성 | 🟢 같은 트랜잭션. 🔴 D2 는 **독립 파일** 로 갈랐다 |

🔴🔴 **한 번 위험한 방법을 시도했고 그것을 적는다.** 처음에는 SQL 에서 `BEGIN;`/`COMMIT;` 을
제거하고 Prisma `$queryRawUnsafe` 로 통째 실행한 뒤 `ROLLBACK` 을 보내 구문을 보려 했다.
🔴 **그 방법은 안전하지 않다** — 커넥션 풀이 `BEGIN` 과 다른 커넥션을 줄 수 있고, 그러면
`DELETE` 가 그대로 커밋된다. 🟢 즉시 중단하고 데이터 무손상을 전수 확인했다(D1 관측 **8건** ·
① 값 그대로 · D2 관측 **4건** · canonical 2건 그대로 · **쓰기 0**).
⟹ 🔴 **쓰기 문장의 구문 검증은 `EXPLAIN` 으로만** 한다. 트랜잭션 롤백에 의존하지 않는다.

---

## 9. 남는 사실 (복구·수정이 해결하지 않는 것)

- 🔴 **UNKNOWN 106건**(전체 566 의 18.7%)은 같은 snapshot 에 비교할 관측이 0 이라 사후
  판별이 **불가능** 하다 — `shopCurrency` 를 DB 에 저장하지 않기 때문이다.
  🔴 「정상」으로 승격하지 않는다.
- 🟡 **D2 데이터 복구의 실행 여부** — 코드 수정이 증상을 막으므로 **선택 사항** 이 됐다.
  🔴 그래도 그 4행은 거짓 데이터다(84 CAD 를 84원으로 적었다). **CPO/CEO 판단.**
- 🔴 **D1 의 ② 를 「올바른 원본가」로 채우는 길은 열지 않았다** — 대안 D(en-de 135 EUR)는
  CPO 불승인이고, KR_MARKET 270,400 KRW 를 적는 안은 `price.source = "ORIGINAL"`
  (원본 사이트 가격)과 의미가 달라 설계에서 배제했다. ⟹ 복구 후 그 상품은 **원가 미확인**
  상태로 남는다. 🟢 그것이 CPO 가 말한 **「안전한 실패」** 다.
- 🟢 재발 방지는 이미 Production 에 있다 — A3(통화 불일치 거부) · A3B(저장 가격 재투입
  차단) · `02375c4e`(canonical 통화 불일치 거부) · `SPRINT2-①`(`isRateEstimate` 게이트).
  🔴 그것은 **앞으로의 재발만** 막는다.
