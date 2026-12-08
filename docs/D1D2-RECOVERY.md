# D1 · D2 ORIGIN_FX 오염 복구 — SQL · 검증 절차

작성 2026-12-08 (CTO) · 🔴 **DB 쓰기는 미승인이다.** 이 문서와 SQL 은 «작성·검토» 까지다.

| 파일 | 역할 |
|---|---|
| `docs/sql/d1d2-backup.sql` | 복구 전 상태를 JSON 으로 뜬다 (**읽기만** · 백업 테이블 생성 0) |
| `docs/sql/d1d2-hash.mjs` | 그 JSON 의 sha256 을 낸다 (키 재귀 정렬) |
| `docs/sql/d1d2-recovery.sql` | 단일 트랜잭션 복구 — **방식 B**(CPO 승인) |
| `docs/sql/d1d2-rollback.sql` | 되돌리기 — 원본 값을 리터럴로 들고 있다 |

실행 순서는 **백업 → 해시 기록 → 복구 → 검증 13항** 이고, 어긋나면 `d1d2-rollback.sql`.

---

## 1. 실측 전모 (2026-12-08 · 읽기 전용)

### D1 `680131b2-109e-4be2-8fb1-689575affa5d` — Dalila Coat · IN_PROGRESS

관측 **8건** 전수:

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

canonicalProduct: `{"value":{"amount":270400,"currency":"EUR"},"source":"ORIGINAL","confidence":0.9}` · priceValidity **VALID**

🔴🔴 **「라벨 교체」가 실측으로 확증됐다** — ①의 금액 **270,400** 이 같은 배치의
KR_MARKET(270,400 **KRW**)과 **글자 그대로 같고**, 진짜 EUR 가격은 en-de **135 EUR** 다.
그리고 8건 중 **①만 `sold_out = null`** 이라 유일하게 원가로 승격된다.

### D2 `3dbee09f-…f23f76` · `74bbe30a-…52de8ea` — Baby Boys White Logo Top (같은 상품 · 중복 스냅샷)

각 snapshot 에 관측 **2건**, 합 4건. 전부 동일 모양:

| id | source_label | 금액 | 통화 | exchange_rate | price_krw | sold_out |
|---|---|---:|---|---|---:|---|
| 20c8d7e3 / 40d94915 | ORIGIN_FX | 84 | CAD | **NULL** | **84** | **true** |
| bf0783c1 / 741dd76e | ORIGIN_FX | 84 | CAD | **NULL** | **84** | **true** |

canonicalProduct(양쪽 동일): `{"value":{"amount":84,"currency":"CAD"},"source":"ORIGINAL","confidence":0.95}` · **VALID** 🟢 건강

🔴 **당시 환율로 복구하는 길은 없다** — `exchange_rates` 는 통화당 **1행(현재값)** 만
보관하고 날짜 이력이 **없다**(실측 12행 · `fetched_at` 전부 2026-12-04). 현재 CAD
924.974046 을 2026-09-09 관측에 써 넣으면 **그 관측이 거짓이 된다.**

---

## 2. 🔴🔴 기존 D2 진단을 정정한다

> 기존 기록: 「`exchange_rate` null 이라 `84 CAD → 원가 84원`(**과소**)」

**틀렸다.** 운영 함수(`selectCostBasisOriginObservations` + `market-intelligence.ts:821-852`)를
직접 불러 재현한 결과:

```
costSource         = STATIC_SNAPSHOT        ← 관측 2건이 전부 sold_out=true 라 승격되지 않는다
resolvedOriginal   = 84 CAD                 ← 착지원가·추천가는 canonicalProduct 를 쓴다(정상)
costPriceKrw       = 84                     ← 🔴 그러나 이 칸은 sold_out 을 «보지 않는다»
sellability        = GREEN "판매 추천" · 마진 99.9%     🔴🔴
```

🔴🔴 **증상은 「과소」가 아니라 «거짓 판매 추천» 이다.** 원인은 두 칸의 비대칭이다 —
`costSource`(825줄)는 `soldOut !== true` 를 보지만
`costPriceKrw = originHistory[0]?.priceKrw`(777줄)는 **보지 않는다.**

🔴 그 비대칭 자체는 **이 복구의 범위가 아니다**(코드 결함이고 D1/D2 두 상품만의 문제가
아니다). 복구는 오염 «데이터» 만 걷어낸다. ⟹ **CPO 판정 사안으로 올린다.**

---

## 3. before / after — 운영 함수 재현

복구를 **입력에만** 적용해 운영 함수를 다시 불렀다(DB 는 읽기만).
`sellability`/`priceDecision` 의 국내 시장가는 두 시나리오에 **같은 가정값 ₩150,000** 을 넣었다
(그 축을 비교 대상으로 삼지 않기 위해서다).

| | D1 BEFORE | D1 AFTER | D2 BEFORE | D2 AFTER |
|---|---|---|---|---|
| 원가근거 건수 | 1 | **1** | 2 | **0** |
| costBasis | ORIGIN_FX | **KR_MARKET** | ORIGIN_FX | null |
| costSource | LATEST_PRICE | STATIC_SNAPSHOT | STATIC_SNAPSHOT | STATIC_SNAPSHOT |
| resolvedOriginal | **407,617,184 KRW** | **0 (없음)** | 84 CAD | 84 CAD |
| canComputeCost | true | **false** | true | true |
| costPriceKrw | **407,617,184** | **270,400** | **84** | **null** |
| sellability | RED (마진 −271,644.8%) | RED (마진 −80.3%) | 🔴 **GREEN "판매 추천"** | 🟢 **UNKNOWN "원가 확인 필요"** |

🟢 **D2 는 깨끗하게 해결된다** — 거짓 GREEN 이 사라지고 「원가 확인 필요」가 된다.
착지원가는 canonicalProduct(84 CAD)로 **그대로 산출된다**.

🔴🔴 **D1 AFTER 에서 두 가지가 CPO 판정을 요구한다. CTO 가 임의로 고르지 않았다:**

**⒜ ①을 지우면 KR_MARKET 7건이 «되살아난다».**
`selectCostBasisOriginObservations` 의 규칙이 「ORIGIN_FX 가 하나라도 있으면 KR_MARKET 을
뺀다」이므로, 유일한 ORIGIN_FX 인 ①이 사라지면 그 규칙이 발화하지 않는다.
⟹ `costPriceKrw = 270,400`(= 그 판매처의 한국 표시가). 🟢 그 값 **자체는 정상** 이다.

**⒝ 그런데 `canComputeCost = false` 다** — ②를 MISSING 으로 무효화했으므로 착지원가·추천가는
**산출되지 않는다.** ⟹ `costPriceKrw` 는 270,400 인데 추천가는 없는 **갈린 상태**가 된다.
🔴 CPO 가 P0-7 에서 지적한 「추천가가 null 이라고 안전한 것이 아니다」가 정확히 이 모양이다.

🟡 **대안 D (CTO 가 구현하지 않았다 · CPO 판정)** — ②를 MISSING 대신 **en-de 실측 135 EUR** 로
고치면 `canComputeCost = true` 가 되어 두 칸이 모두 선다.
🔴 **채택하지 않은 이유**: ⒜ 원본 사이트의 기본 시장이 독일인지 **확인되지 않았다**
⒝ 그 관측은 `sold_out = true` 다 ⒞ 「가격 재계산 결과 저장」에 해당한다.
🔴 그리고 ②를 **KR_MARKET 270,400 KRW 로 적는 안은 설계에서 배제했다** — canonicalProduct
`price.source = "ORIGINAL"` 은 「원본 사이트 가격」이고 KR_MARKET 은 「한국 방문자 표시가」라
**의미가 다르다**(헌장이 그 구분을 명시한다).

---

## 4. 백업 해시 — 🔴 과거 기록과 대조할 수 없다

이번에 계산한 값(이 문서가 정의한 방식 = 키 재귀 정렬 후 sha256):

```
① observation cb32d068  c6b739b049467c5e8a37ec43750103f244069b7b79e4de9fde290255927338ba
② price wrapper         494ad8a0b90d7877c1b170cf47dd90830856f57cdd4650ad11c9ebb393db971d
   (wrapper 원문: {"confidence":0.9,"source":"ORIGINAL","value":{"amount":270400,"currency":"EUR"}})
D2 20c8d7e3 ccc3c389…  bf0783c1 dcef7e72…  741dd76e 6b99642a…  40d94915 b451a702…
```

🔴 과거 R5 보고의 해시(`21f9395e…` / `499b65ff…`)와 **다르다.** 그 보고는 직렬화 방식을
기록하지 않았고 리포에 스크립트도 없어 **재현할 수 없다.** ⟹ 그 두 값을 대조 기준으로
**쓰지 않는다.** 🟢 데이터가 변하지 않았다는 사실은 **값 자체로** 확인된다 —
270,400 EUR · rate 1507.46 · price_krw 407,617,184 가 기록과 글자 그대로 같다.

---

## 5. 검증 13항 — 복구 직후 전수 확인

**SQL 안에서 자동 확인되는 것 (어긋나면 트랜잭션 전체 롤백)**

| # | 항목 | 기대 |
|---|---|---|
| 1 | D1-① 대상 행이 기대 값과 일치 | 1건 (복구 전 가드) |
| 2 | D1-② 대상 wrapper 가 기대 값과 일치 | 1건 (복구 전 가드) |
| 3 | D2 대상 4건이 기대 값과 일치 | 4건 (복구 전 가드) |
| 4 | D1-① 삭제됨 | `count = 0` |
| 5 | D1-② `priceValidity` | `MISSING` |
| 6 | D1-② `amount` | `0` |
| 7 | D1-② `price.source` 가 살아 있다 (wrapper 통째 교체 안 함) | `ORIGINAL` |
| 8 | D1 잔존 관측 (KR_MARKET 1 + MARKET_PROBE 6) | `count = 7` |
| 9 | D2 잔존 관측 | `count = 0` |
| 10 | D2 canonicalProduct 무손상 | 84 CAD · VALID · 2건 |

**사람이 확인하는 것 (SQL 밖)**

| # | 항목 | 기대 |
|---|---|---|
| 11 | 운영 함수 재현 — D1 `costPriceKrw` | **270,400** (4억 아님) · costBasis `KR_MARKET` |
| 12 | 운영 함수 재현 — D2 `sellability` | **UNKNOWN** "원가 확인 필요" (GREEN 아님) |
| 13 | 🔴 복구 후 배포 전까지 **그 세 상품을 재분석하지 않는다** | 재분석하면 `saveSnapshot` 이 `workspace` 를 통째 교체한다 |

11·12 는 아래 하니스를 그대로 다시 쓴다(§6).

---

## 6. 검증 하니스 (CONTROL) — 복제식 금지

🔴 운영 owner 를 **직접** 부른다. `apps/admin` 에서 임시 파일로 두고 측정 후 삭제한다.

```ts
// apps/admin/src/app/api/price-history/_lib/__tests__/tmp/d1d2-control.test.ts
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { selectCostBasisOriginObservations } from "../../price-observations";
import { computeSellability } from "@commerce/pricing/src/sellability";

const req = createRequire("<repo>/packages/database/");
const { PrismaClient } = req("@prisma/client") as { PrismaClient: new () => any };

const TARGETS = ["680131b2", "3dbee09f", "74bbe30a"];

describe("D1/D2 CONTROL", () => {
  it("costSource · costPriceKrw · sellability", async () => {
    const db = new PrismaClient();
    for (const t of TARGETS) {
      const [snap] = await db.$queryRawUnsafe(
        `SELECT id, (workspace->'canonicalProduct'->'price'->'value'->>'amount')::numeric AS amt,
                workspace->'canonicalProduct'->'price'->'value'->>'currency' AS cur,
                workspace->'canonicalProduct'->>'priceValidity' AS validity
           FROM product_snapshots WHERE id::text LIKE $1 || '%'`, t);
      const rows: any[] = await db.$queryRawUnsafe(
        `SELECT id, source_label, price_amount, currency, price_krw, sale_price_krw, sold_out, checked_at
           FROM price_observations WHERE snapshot_id = $1::uuid AND source = 'SELLER_ORIGIN'
          ORDER BY checked_at DESC`, snap.id);
      const records = rows.map((r) => ({
        id: r.id, sourceLabel: r.source_label,
        priceAmount: r.price_amount == null ? null : Number(r.price_amount),
        currency: r.currency,
        priceKrw: r.price_krw == null ? null : Number(r.price_krw),
        salePriceKrw: r.sale_price_krw == null ? null : Number(r.sale_price_krw),
        soldOut: r.sold_out, checkedAt: r.checked_at,
      }));
      const history = selectCostBasisOriginObservations(records);
      const latest = history[0] ?? null;
      let costSource = "STATIC_SNAPSHOT";
      let amount = Number(snap.amt), currency = snap.cur as string;
      if (latest && latest.soldOut !== true) {
        if (latest.salePriceKrw != null) { costSource = "LATEST_SALE"; amount = latest.salePriceKrw; currency = "KRW"; }
        else if (latest.priceKrw != null) { costSource = "LATEST_PRICE"; amount = latest.priceKrw; currency = "KRW"; }
      }
      const hasResolved = amount > 0 && Boolean(currency);
      const canComputeCost =
        costSource !== "STATIC_SNAPSHOT" ? hasResolved : snap.validity === "VALID" && hasResolved;
      const costPriceKrw = history[0]?.priceKrw ?? null;
      const sell = computeSellability({ costPriceKrw, domestic: { matched: true, averagePriceKrw: 150_000 } });
      console.log(`${snap.id.slice(0,8)} costSource=${costSource} resolved=${amount} ${currency}`
        + ` canCompute=${canComputeCost} costPriceKrw=${costPriceKrw}`
        + ` costBasis=${history[0]?.sourceLabel ?? null} sellability=${sell.level}`);
    }
    await db.$disconnect();
    expect(true).toBe(true);
  }, 120_000);
});
```

실행 — `DATABASE_URL` 을 `packages/database/.env` 에서 꺼내 넘긴다
(`getSupabaseAdmin` 은 service-role 키가 필요해 로컬에서 쓸 수 없다):

```
cd apps/admin
DATABASE_URL="…" ./node_modules/.bin/vitest run \
  src/app/api/price-history/_lib/__tests__/tmp/d1d2-control.test.ts
```

---

## 7. 남는 사실 (복구가 해결하지 않는 것)

- 🔴 **`costPriceKrw` ↔ `costSource` 의 `sold_out` 비대칭** — 코드 결함이고 두 상품만의
  문제가 아니다. **CPO 판정 사안.**
- 🔴 **D1 의 ② 처리** — 방식 B(MISSING)는 추천가를 없애고, 대안 D(en-de 135 EUR)는
  미확인 전제를 쓴다. **CPO 판정 사안**(§3 ⒝).
- 🔴 **UNKNOWN 106건**(전체 566 의 18.7%)은 같은 snapshot 에 비교할 관측이 0 이라 사후
  판별이 **불가능** 하다 — `shopCurrency` 를 DB 에 저장하지 않기 때문이다.
  🔴 「정상」으로 승격하지 않는다.
- 🟢 재발 방지는 이미 Production 에 있다 — A3(통화 불일치 거부) · A3B(저장 가격 재투입
  차단) · `02375c4e`(canonical 통화 불일치 거부). 🔴 그것은 **앞으로의 재발만** 막는다.

---

## 8. SQL 검증 결과 (2026-12-08 · 🔴 쓰기 0)

구문과 대상 행 수를 **`EXPLAIN` 으로** 확인했다 — 계획만 뽑으므로 **실행되지 않는다.**

| 문장 | 결과 | 대상 행 |
|---|---|---:|
| 복구 D1-① DELETE | 🟢 구문 OK · Index Scan (pkey) | **1** |
| 복구 D1-② UPDATE | 🟢 구문 OK · Index Scan (pkey) | **1** |
| 복구 D2 DELETE | 🟢 구문 OK · Index Scan (pkey) | **4** |
| 롤백 D1-① INSERT | 🟢 구문 OK | 1 |
| 롤백 D1-② UPDATE | 🟢 구문 OK · Index Scan (pkey) | 1 |

가드 `DO` 블록의 SELECT 는 **읽기** 라 그대로 돌렸다 — **1 / 1 / 4** (기대와 일치).

🔴🔴 **내가 한 번 위험한 방법을 시도했고 그것을 적는다.** 처음에는 SQL 파일에서
`BEGIN;`/`COMMIT;` 을 제거하고 Prisma `$queryRawUnsafe` 로 통째 실행한 뒤 `ROLLBACK` 을
보내 구문을 보려 했다. 🔴 **그 방법은 안전하지 않다** — Prisma 커넥션 풀이 `BEGIN` 과
다른 커넥션을 줄 수 있고, 그러면 `DELETE` 가 **autocommit 으로 그대로 커밋된다.**
🟢 즉시 중단하고 데이터 무손상을 전수 확인했다 — D1 관측 **8건** · ① 값 270,400 EUR ·
rate 1507.46 · krw 407,617,184 · ② 270,400 EUR / VALID · D2 관측 **4건** ·
D2 canonical 84 CAD / VALID **2건**. **쓰기 0.**
⟹ 🔴 **쓰기 문장의 구문 검증은 `EXPLAIN` 으로만 한다.** 트랜잭션 롤백에 의존하지 않는다.
