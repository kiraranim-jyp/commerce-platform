import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SHOP_META_FETCH_STATUSES } from "@commerce/crawler";
import type { ShopifyMarketProbeResult } from "@commerce/crawler";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 D8(CPO 승인, 2026-12-09) — 관측값(`shop_currency`)과 관측 «시도» 상태
 *    (`shop_meta_status`)를 저장한다. **기존 가격·MI 판정 경로는 건드리지 않는다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * CPO 불변조건(이 파일이 그대로 잠근다):
 *   ① `shop_currency` 에 통화 목록 CHECK 를 추가하지 않는다
 *   ② DEFAULT · backfill 없다
 *   ③ 국가에서 통화를 추론하지 않는다
 *   ④ 기존 가격 채택 결과와 VALID/REJECTED_CURRENCY 정책 불변
 *   ⑤ MI · compute-readiness · brand-market · UI · API 소비처 불변
 *   ⑥ `PriceObservationRecord` 불변
 *   ⑦ 추가 HTTP 0
 *   ⑧ `BASE_COLUMNS` 와 기존 13개 컬럼 계약 불변
 */

const RATES = vi.hoisted(() => ({ GBP: 1900 }));
const crawler = vi.hoisted(() => ({
  probeOriginAndKrMarkets: vi.fn(),
  probeAdditionalMarkets: vi.fn(async () => []),
  supportsSiteMarketProbe: vi.fn(() => false),
}));
const supabaseRef = vi.hoisted(() => ({ current: null as ReturnType<typeof makeStub> | null }));

vi.mock("@commerce/crawler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@commerce/crawler")>();
  return { ...actual, ...crawler };
});
vi.mock("@/lib/exchange-rates", () => ({
  fetchLiveExchangeRates: async () => ({ rates: RATES, isEstimate: false }),
}));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => supabaseRef.current }));

const { runPriceCheck } = await import("../run-price-check");
const { selectCostBasisOriginObservations } = await import("../price-observations");

const HERE = __dirname;
const MIGRATION = path.join(
  HERE,
  "../../../../../../../../packages/database/prisma/migrations_manual/084_price_observation_shop_meta.sql",
);

/** 🔴 주석 안의 문자열이 계약을 통과시키는 함정을 막는다(헌장 §5). */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}
function readSrc(rel: string): string {
  return stripComments(readFileSync(path.join(HERE, rel), "utf8"));
}

function makeStub() {
  const rows: Array<Record<string, unknown>> = [];
  function builder() {
    let pending: Array<Record<string, unknown>> | null = null;
    const chain = {
      insert: (payload: Array<Record<string, unknown>>) => {
        pending = payload;
        return chain;
      },
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      limit: () => chain,
      then: (resolve: (v: { data: unknown; error: null; count: number }) => unknown) => {
        if (!pending) return resolve({ data: [], error: null, count: 0 });
        for (const row of pending) rows.push({ id: `row-${rows.length + 1}`, ...row });
        return resolve({ data: null, error: null, count: pending.length });
      },
    };
    return chain;
  }
  return { from: () => builder(), rows };
}

const JE = "https://www.junioredition.com";
const INPUT = {
  snapshotId: "snap-d8",
  sourceUrl: `${JE}/products/hug-hairy-monster-t-shirt`,
  originalPriceAmount: 33,
  originalCurrency: "GBP",
};

function shopifyProbe(status: string, currency: string | null): ShopifyMarketProbeResult {
  return {
    marketCode: "",
    amount: 33,
    currency: "GBP",
    sourceUrl: `${INPUT.sourceUrl}.json`,
    shopMeta: { currency, country: "GB", name: "Junior Edition", shipsToCountries: ["GB"] },
    shopMetaStatus: status as (typeof SHOP_META_FETCH_STATUSES)[number],
    regularPrice: null,
    available: true,
  };
}

const originRow = () => supabaseRef.current!.rows.find((r) => r.source_label === "ORIGIN_FX")!;

beforeEach(() => {
  supabaseRef.current = makeStub();
  crawler.probeOriginAndKrMarkets.mockReset();
  crawler.probeAdditionalMarkets.mockReset();
  crawler.probeAdditionalMarkets.mockResolvedValue([]);
});

/* ═══════════════ C. 저장 구조 ═══════════════ */

describe("D8 C — 두 칸은 «독립 층» 이고 바닥 층을 건드리지 않는다", () => {
  it("C-1 🔴 toBaseRow 에 두 칸이 «없다» — 084 층이 따로 소유한다", () => {
    const src = readSrc("../price-observations.ts");
    const base = src.slice(src.indexOf("function toBaseRow"), src.indexOf("function to038Columns"));

    expect(base).not.toContain("shop_currency");
    expect(base).not.toContain("shop_meta_status");
    expect(src).toMatch(/function to084Columns[\s\S]*?shop_currency: o\.shopCurrency \?\? null,/);
    expect(src).toMatch(/function to084Columns[\s\S]*?shop_meta_status: o\.shopMetaStatus \?\? null,/);
  });

  it("C-2 🔴 BASE_COLUMNS 13개 계약이 그대로다 — toBaseRow 의 키 전수", () => {
    const src = readSrc("../price-observations.ts");
    const base = src.slice(src.indexOf("function toBaseRow"), src.indexOf("function to038Columns"));
    const keys = [...base.matchAll(/^\s{4}([a-z_]+):/gm)].map((m) => m[1]);

    expect(keys.sort()).toEqual(
      [
        "snapshot_id",
        "source",
        "source_label",
        "source_product_url",
        "source_ref_id",
        "market_code",
        "market_country",
        "currency",
        "price_amount",
        "shipping_cost_amount",
        "tax_amount",
        "exchange_rate",
        "price_krw",
      ].sort(),
    );
  });

  it("C-3 층은 «넷» 이고 넓은 것부터 벗는다", () => {
    const src = readSrc("../price-observations.ts");
    const arr = src.slice(src.indexOf("const OBSERVATION_ROW_LAYERS"), src.indexOf("export async function recordPriceObservations"));
    const layers = [...arr.matchAll(/\(o\) => \(\{([^}]*)\}\)/g)].map((m) => m[1]!);

    expect(layers).toHaveLength(4);
    expect(layers[0]).toContain("to084Columns");
    expect(layers[1]).toContain("to054Columns");
    expect(layers[1]).not.toContain("to084Columns");
    expect(layers[2]).toContain("to038Columns");
    expect(layers[2]).not.toContain("to054Columns");
    expect(layers[3]).not.toContain("to038Columns");
  });
});

/* ═══════════════ D. 쓰기 배선 ═══════════════ */

describe("D8 D — probe 가 들고 있는 값을 그대로 옮긴다", () => {
  it("D-1 🟢 probe 가 있으면 두 칸이 행에 실린다", async () => {
    crawler.probeOriginAndKrMarkets.mockResolvedValue({ origin: shopifyProbe("OK", "GBP"), kr: null });

    await runPriceCheck(INPUT);

    expect(originRow()).toMatchObject({
      shop_currency: "GBP",
      shop_meta_status: "OK",
      market_country: "GB",
      currency: "GBP",
      price_amount: 33,
    });
  });

  it("D-2 🔴 폴백 경로(probe 없음)는 두 칸이 null 이다 — NOT_ATTEMPTED 가 «아니다»", async () => {
    // probeOriginAndKrMarkets 가 null 을 주는 경우는 「Shopify 가 아니다」와 「조회 중
    // 예외」가 같은 모양이다 ⟹ /meta.json 을 물었는지 여기서는 알 수 없다.
    crawler.probeOriginAndKrMarkets.mockResolvedValue(null);

    await runPriceCheck(INPUT);

    const row = originRow();
    expect(row.shop_currency).toBeNull();
    expect(row.shop_meta_status).toBeNull();
    // 🔴 CPO 조건 — 「시도하지 않았음이 명확할 때만」 그 값을 쓴다.
    expect(row.shop_meta_status).not.toBe("NOT_ATTEMPTED");
    // 🟢 그래도 원가 행 자체는 예전처럼 만들어진다(폴백은 제거하지 않았다).
    expect(row).toMatchObject({ currency: "GBP", price_amount: 33 });
  });

  it("D-3 200 인데 통화 미선언이면 상태만 남고 통화는 null 이다 — 국가로 메우지 않는다", async () => {
    crawler.probeOriginAndKrMarkets.mockResolvedValue({ origin: shopifyProbe("NO_CURRENCY", null), kr: null });

    await runPriceCheck(INPUT);

    const row = originRow();
    expect(row.shop_meta_status).toBe("NO_CURRENCY");
    expect(row.shop_currency).toBeNull();
    // 🔴 불변조건 ③ — market_country 가 GB 라도 통화를 GBP 로 추론하지 않는다.
    expect(row.market_country).toBe("GB");
  });

  it("D-4 배선이 두 곳에 있다(원가 행 · 확장 시장 행) — 한쪽만 고치면 축이 갈린다", () => {
    const src = readSrc("../run-price-check.ts");

    // 배선은 «정확히 둘» 이다 — 확장 시장 행(probe 필수)과 원가 근거 행(probe 선택).
    expect(src.split("shopCurrency: probe").length - 1).toBe(2);
    expect(src.split("shopMetaStatus: probe").length - 1).toBe(2);
    expect(src).toMatch(/shopCurrency: probe\.shopMeta\?\.currency \?\? null,/);
    expect(src).toMatch(/shopMetaStatus: probe\.shopMetaStatus,/);
    expect(src).toMatch(/shopCurrency: probe\?\.shopMeta\?\.currency \?\? null,/);
    expect(src).toMatch(/shopMetaStatus: probe\?\.shopMetaStatus \?\? null,/);
  });
});

/* ═══════════════ E. 판정·소비처 불변 ═══════════════ */

describe("D8 E — 가격 채택과 소비처는 한 글자도 바뀌지 않는다", () => {
  it("E-1 🔴 두 칸이 있든 없든 가격 칸이 «완전히 같다»", async () => {
    const priceFields = (row: Record<string, unknown>) => ({
      currency: row.currency,
      price_amount: row.price_amount,
      price_krw: row.price_krw,
      exchange_rate: row.exchange_rate,
      sold_out: row.sold_out,
      sale_price_krw: row.sale_price_krw,
      original_price_krw: row.original_price_krw,
      market_code: row.market_code,
      market_country: row.market_country,
    });

    crawler.probeOriginAndKrMarkets.mockResolvedValue({ origin: shopifyProbe("OK", "GBP"), kr: null });
    await runPriceCheck(INPUT);
    const withStatus = priceFields(originRow());

    supabaseRef.current = makeStub();
    crawler.probeOriginAndKrMarkets.mockResolvedValue({
      origin: { ...shopifyProbe("OK", "GBP"), shopMeta: { currency: null, country: "GB", name: null, shipsToCountries: null } },
      kr: null,
    });
    await runPriceCheck(INPUT);
    const withoutCurrency = priceFields(originRow());

    expect(withoutCurrency).toEqual(withStatus);
  });

  it("E-2 🔴 원가 선택 함수는 두 칸을 «보지 않는다»", () => {
    const src = readSrc("../price-observations.ts");
    const fn = src.slice(src.indexOf("export function selectCostBasisOriginObservations"));
    const body = fn.slice(0, fn.indexOf("\n}"));

    expect(body).not.toContain("shopCurrency");
    expect(body).not.toContain("shopMetaStatus");

    // 그리고 동작으로도 — 두 칸이 달라도 결과가 같다.
    const base = { sourceLabel: "ORIGIN_FX" as string | null, priceKrw: 1 };
    expect(selectCostBasisOriginObservations([{ ...base }])).toEqual([{ ...base }]);
    expect(
      selectCostBasisOriginObservations([{ ...base, shopCurrency: "GBP", shopMetaStatus: "OK" } as never]),
    ).toHaveLength(1);
  });

  it("E-3 🔴 읽기 경로는 손대지 않았다 — toRecord 와 행 타입에 두 칸이 없다(쓰기 전용 범위)", () => {
    const src = readSrc("../price-observations.ts");
    const rowType = src.slice(src.indexOf("interface PriceObservationRow"), src.indexOf("function toShippingPolicyStatus"));
    const toRecord = src.slice(src.indexOf("function toRecord"), src.indexOf("export interface NewPriceObservation"));

    expect(rowType).not.toContain("shop_currency");
    expect(rowType).not.toContain("shop_meta_status");
    expect(toRecord).not.toContain("shopCurrency");
    expect(toRecord).not.toContain("shopMetaStatus");
  });
});

/* ═══════════════ F. 마이그레이션 ═══════════════ */

describe("D8 F — 마이그레이션 084", () => {
  const sql = () => readFileSync(MIGRATION, "utf8");

  it("F-1 CHECK 어휘가 코드 상수와 «글자 그대로» 같다", () => {
    const m = /shop_meta_status in \(([^)]*)\)/.exec(sql());
    expect(m).not.toBeNull();
    const fromSql = m![1]!.split(",").map((s) => s.trim().replace(/^'|'$/g, ""));

    expect(fromSql).toEqual([...SHOP_META_FETCH_STATUSES]);
  });

  it("F-2 🔴 shop_currency 에는 CHECK 가 없다 — 새 통화 매장의 저장을 막지 않는다", () => {
    const s = sql();
    expect(s).toContain("add column if not exists shop_currency text;");
    expect(s).not.toMatch(/check\s*\([^)]*shop_currency/i);
  });

  it("F-3 🔴 DEFAULT · backfill · update · delete 가 «없다»", () => {
    // 주석을 벗긴 실제 SQL 만 본다(롤백 절차는 주석으로만 있다).
    const body = sql()
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");

    expect(body).not.toMatch(/\bdefault\b/i);
    expect(body).not.toMatch(/\bupdate\s+price_observations\b/i);
    expect(body).not.toMatch(/\bdelete\s+from\b/i);
    expect(body).not.toMatch(/\binsert\s+into\b/i);
    expect(body).not.toMatch(/\bnot\s+null\b/i);
    expect(body).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("F-4 🔴 실행되는 문장이 «정확히» 넷이다 — 기존 2,681행이 보존된다는 근거", () => {
    const raw = sql();
    const noComments = raw
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");

    // `do $$ … end $$;` 블록은 한 덩어리로 접는다(세미콜론이 안에 들어 있다).
    const open = noComments.indexOf("do $$");
    const closeToken = "end $$;";
    const close = noComments.indexOf(closeToken, open);
    expect(open).toBeGreaterThan(-1);
    expect(close).toBeGreaterThan(open);
    const folded =
      noComments.slice(0, open) + "«CONSTRAINT_BLOCK»;" + noComments.slice(close + closeToken.length);

    const statements = folded
      .split(";")
      .map((s) => s.split(/\s+/).filter(Boolean).join(" "))
      .filter(Boolean);

    /* 🔴 금지 목록(F-3)이 아니라 **허용 목록** 이다 — truncate·copy·alter column
       같은 «생각하지 못한» 문장까지 막는다. 행을 만들거나 지우거나 고치는 문장이
       하나도 없다는 것이 「적용 전후 행 수가 같다」의 근거다. */
    expect(statements).toEqual([
      "alter table price_observations add column if not exists shop_currency text",
      "alter table price_observations add column if not exists shop_meta_status text",
      "«CONSTRAINT_BLOCK»",
      "NOTIFY pgrst, 'reload schema'",
    ]);
  });
});
