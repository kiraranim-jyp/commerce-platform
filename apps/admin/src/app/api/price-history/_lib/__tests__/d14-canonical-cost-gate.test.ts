import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeBrandMarketProfile,
  computeSellability,
  isCurrencyRejectedPrice,
  type PriceObservationRecord,
} from "@commerce/pricing";
import { backfillCanonicalProduct, type CanonicalProduct } from "@commerce/shared";
import { selectCostBasisOriginObservations } from "../price-observations";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * D14 — 통화 거부 상품의 «오염 관측» 만 원가에서 끊는다 (CPO 승인 2026-12-09)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 이 계약이 지키는 것은 **대상 한정성** 이다. 운영 전수 실측(2026-12-09):
 *    ORIGIN_FX 부재 스냅샷 **140** = D14 대상 21 + **정상 119**(그 119 전건에
 *    현재 원가가 있다) ⟹ 라벨 규칙으로 끊으면 정상 119건이 같이 죽는다.
 * 🔴 그리고 `price_krw IS NULL` 은 migration 040 이 **완전 품절** 로 의미를
 *    배정한 값이다 — 그 뜻이 유지되는지도 같이 단언한다(계약 4).
 */

/** 운영 모양 그대로: SELLER_ORIGIN · KRW · market_code null · sale/original 없음 */
function obs(over: Partial<PriceObservationRecord> = {}): PriceObservationRecord {
  return {
    id: "o", snapshotId: "s", source: "SELLER_ORIGIN", sourceLabel: null,
    sourceProductUrl: "https://example.test/p", sourceRefId: null,
    currency: "KRW", priceAmount: 177900, shippingCostAmount: null, taxAmount: null,
    exchangeRate: 1, priceKrw: 177900, salePriceKrw: null, originalPriceKrw: null,
    soldOut: null, marketCode: null, marketCountry: null,
    checkedAt: "2026-08-24T00:00:00.000Z", ...over,
  } as PriceObservationRecord;
}

/** D14 대상 27건의 모양 — ORIGIN_FX 가 **하나도 없다**(null 47 · KR_MARKET 28) */
const D14_ROWS = [
  obs({ id: "a", sourceLabel: null }),
  obs({ id: "b", sourceLabel: "KR_MARKET", checkedAt: "2026-08-26T00:00:00.000Z" }),
  obs({ id: "c", sourceLabel: null, soldOut: false, checkedAt: "2026-08-27T00:00:00.000Z" }),
];

/** 🔴 D14 «밖» 정상 119건의 모양 — 라벨 구성이 D14 와 **똑같다**.
 *  그래서 라벨만 보는 규칙으로는 둘을 가를 수 없다(이 계약의 존재 이유). */
const CLEAN_NO_FX_ROWS = [
  obs({ id: "n1", sourceLabel: "KR_MARKET", currency: "KRW", priceKrw: 108300 }),
  obs({ id: "n2", sourceLabel: null, currency: "GBP", priceAmount: 57, priceKrw: 103323 }),
];

const SRC = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
/** 🔴 소스 문자열 검사는 주석을 벗기고 한다(헌장 §5 · 여덟 번 걸린 함정). */
const strip = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("D14 ① owner — 옵션이 없으면 아무것도 바뀌지 않는다", () => {
  it("1 VALID + 정상 ORIGIN_FX — KR_MARKET 제거 규칙 그대로", () => {
    const rows = [
      obs({ id: "fx", sourceLabel: "ORIGIN_FX", currency: "GBP", priceAmount: 57, priceKrw: 103323 }),
      obs({ id: "kr", sourceLabel: "KR_MARKET", priceKrw: 108300 }),
      obs({ id: "pr", sourceLabel: "MARKET_PROBE", priceKrw: 115793 }),
    ];
    const out = selectCostBasisOriginObservations(rows);
    expect(out.map((r) => r.id)).toEqual(["fx"]);
  });

  it("2 VALID + KR_MARKET 만(ORIGIN_FX 없음) — 후보로 «남는다»(기존 동작)", () => {
    const out = selectCostBasisOriginObservations(CLEAN_NO_FX_ROWS);
    expect(out.map((r) => r.id)).toEqual(["n1", "n2"]);
  });

  it("5 옵션 미지정 — 기존 동작 불변", () => {
    expect(selectCostBasisOriginObservations(D14_ROWS).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("6 옵션 false — 기존 동작 불변", () => {
    const withFalse = selectCostBasisOriginObservations(D14_ROWS, { canonicalPriceRejected: false });
    expect(withFalse).toEqual(selectCostBasisOriginObservations(D14_ROWS));
    expect(selectCostBasisOriginObservations(D14_ROWS, {})).toEqual(selectCostBasisOriginObservations(D14_ROWS));
  });
});

describe("D14 ② 대상 한정성 — 오염 27건만 끊고 정상 119건은 건드리지 않는다", () => {
  it("3 REJECTED_CURRENCY + KRW 오염 관측 — 원가 후보 **0**", () => {
    expect(selectCostBasisOriginObservations(D14_ROWS, { canonicalPriceRejected: true })).toEqual([]);
  });

  it("7 D14 대상 모양 — 원가 후보 0 이고 그래서 costPriceKrw 가 null 이 된다", () => {
    const picked = selectCostBasisOriginObservations(D14_ROWS, { canonicalPriceRejected: true });
    expect(picked[0]?.priceKrw ?? null).toBeNull();
  });

  it("8 🔴 D14 «밖» 정상 모양 — 라벨 구성이 같아도 후보가 불변이다", () => {
    const before = selectCostBasisOriginObservations(CLEAN_NO_FX_ROWS);
    const after = selectCostBasisOriginObservations(CLEAN_NO_FX_ROWS, {
      canonicalPriceRejected: isCurrencyRejectedPrice("VALID"),
    });
    expect(after).toEqual(before);
    expect(after.length).toBe(2);
  });

  it("🔴 라벨 규칙은 한 줄도 바뀌지 않았다 — 새 source_label 값 0", () => {
    const src = strip(SRC("src/app/api/price-history/_lib/price-observations.ts"));
    expect(src).toContain('export const MARKET_PROBE_SOURCE_LABEL = "MARKET_PROBE"');
    expect(src).toContain('export const ORIGIN_FX_SOURCE_LABEL = "ORIGIN_FX"');
    expect(src).toContain('export const KR_MARKET_SOURCE_LABEL = "KR_MARKET"');
    expect(src).toMatch(/if \(!candidates\.some\(\(r\) => r\.sourceLabel === ORIGIN_FX_SOURCE_LABEL\)\) return candidates;/);
    expect(src).toMatch(/return candidates\.filter\(\(r\) => r\.sourceLabel !== KR_MARKET_SOURCE_LABEL\);/);
    /* 🔴 다섯 번째 라벨 상수를 만들지 않았다 */
    expect((src.match(/_SOURCE_LABEL = "/g) ?? []).length).toBe(3);
  });
});

describe("D14 ③ 품절 NULL 의 의미를 보존한다(migration 040)", () => {
  it("4 품절 NULL + soldOut=true — 후보에 그대로 남고 라벨 규칙도 그대로", () => {
    const soldOutRow = obs({ id: "so", priceKrw: null, priceAmount: null, soldOut: true });
    const out = selectCostBasisOriginObservations([soldOutRow]);
    expect(out.map((r) => r.id)).toEqual(["so"]);
    expect(out[0]?.priceKrw).toBeNull();
    expect(out[0]?.soldOut).toBe(true);
  });

  it("🔴 migration 040 이 그 의미의 주인이다 — 그 문장을 지우지 않는다", () => {
    const sql = SRC("../../packages/database/prisma/migrations_manual/040_price_observations_nullable_price.sql");
    expect(sql).toContain("완전 품절이라 가격 자체가 없음");
    expect(sql).toContain("alter column price_krw drop not null");
  });

  it("🔴 D14 가 관측 테이블을 바꾸지 않는다 — price_krw 를 쓰는 코드 0", () => {
    const own = strip(SRC("src/app/api/price-history/_lib/price-observations.ts"));
    /* 저장 경로(toRow)의 한 줄 말고는 price_krw 에 값을 넣는 자리가 없다 */
    expect(own).not.toMatch(/price_krw\s*:\s*null/);
    expect(own).not.toMatch(/update\(|delete\(/);
  });
});

describe("D14 ④ 배선 — 세 소비처가 «실제로» 그 인자를 넘긴다", () => {
  /* 🔴 WU-110 교훈 — 판정 함수를 직접 부르는 단언은 «배선» 을 못 본다.
     이 소비처들은 supabase 가 필요해 행동으로 부를 수 없으므로 소스로 잠근다. */
  const WIRED = /selectCostBasisOriginObservations\(\s*originRecords,\s*\{\s*canonicalPriceRejected:\s*isCurrencyRejectedPrice\(product\.priceValidity\),?\s*\}/;

  it("market-intelligence 배선", () => {
    const src = strip(SRC("src/app/api/price-history/_lib/market-intelligence.ts"));
    expect(src).toMatch(WIRED);
    expect(src).toContain("isCurrencyRejectedPrice");
  });

  it("10 compute-readiness 배선 — market-intelligence 와 **같은 인자** 다", () => {
    const src = strip(SRC("src/app/api/snapshots/_lib/compute-readiness.ts"));
    expect(src).toMatch(WIRED);
  });

  it("brand-market 배선 + canonical priceValidity SELECT", () => {
    const src = strip(SRC("src/app/api/price-history/_lib/brand-market.ts"));
    expect(src).toContain("priceValidity:workspace->canonicalProduct->>priceValidity");
    expect(src).toMatch(/canonicalPriceRejected:\s*currencyRejectedSnapshotIds\.has\(snapshotId\)/);
    expect(src).toMatch(/isCurrencyRejectedPrice\(s\.priceValidity\)/);
    /* 🔴 workspace 전체를 끌어오지 않는다 */
    expect(src).not.toMatch(/\.select\("[^"]*\bworkspace\b[^"]*"\)/);
  });

  it("🔴 술어의 주인은 하나다 — 소비처가 리터럴을 직접 적지 않는다", () => {
    for (const rel of [
      "src/app/api/price-history/_lib/market-intelligence.ts",
      "src/app/api/snapshots/_lib/compute-readiness.ts",
      "src/app/api/price-history/_lib/brand-market.ts",
      "src/app/api/price-history/_lib/price-observations.ts",
    ]) {
      expect(strip(SRC(rel)), rel).not.toMatch(/===\s*"REJECTED_CURRENCY"/);
    }
    expect(strip(SRC("../../packages/pricing/src/price-validity.ts"))).toMatch(
      /validity === "REJECTED_CURRENCY"/,
    );
  });
});

describe("D14 ⑤ 하류 — 표본이 비면 null, 정상 가격은 불변", () => {
  it("9 브랜드 표본이 소멸하면 **null** 이다 — 0원·추정가로 메우지 않는다", () => {
    expect(computeBrandMarketProfile([])).toBeNull();
    expect(computeBrandMarketProfile([103323])?.sampleCount).toBe(1);
  });

  it("11 정상 가격의 sellability 는 불변 · 거부 상품만 UNKNOWN 이 된다", () => {
    const domestic = { matched: true, averagePriceKrw: 202000 };
    const normal = computeSellability({ costPriceKrw: 103323, domestic });
    expect(normal.level).toBe("GREEN");
    expect(normal.estimatedMarginPercent).toBe(48.9);
    const rejected = computeSellability({ costPriceKrw: null, domestic });
    expect(rejected.level).toBe("UNKNOWN");
    expect(rejected.estimatedMarginPercent).toBeNull();
  });

  it("12 canonical 계약 — backfill 이 REJECTED_CURRENCY 와 rejectedPrice 를 보존한다", () => {
    /* 최소 fixture — backfill 이 읽는 칸만 둔다(이 함수는 price 와 priceValidity 를 본다). */
    const raw = {
      price: { value: { amount: 177900, currency: "KRW" }, source: "ORIGINAL", confidence: 0.9 },
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 177900, currency: "KRW" },
    } as unknown as CanonicalProduct;
    const out = backfillCanonicalProduct(raw);
    expect(out.priceValidity).toBe("REJECTED_CURRENCY");
    expect(out.rejectedPrice).toEqual({ amount: 177900, currency: "KRW" });
    /* 🔴 price 를 정상 가격으로 되살리지 않는다 */
    expect(out.price.value).toEqual({ amount: 177900, currency: "KRW" });
    /* 🔴 rawText 가 없으면 만들어 넣지 않는다 */
    expect(out.rejectedPrice && "rawText" in out.rejectedPrice).toBe(false);
    /* 저장값이 추론을 이긴다(칸이 없으면 VALID 로 추론된다는 사실도 같이 잠근다) */
    const legacy = backfillCanonicalProduct({ ...raw, priceValidity: undefined } as unknown as CanonicalProduct);
    expect(legacy.priceValidity).toBe("VALID");
  });
});
