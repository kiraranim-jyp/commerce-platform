import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shopifyVariantStockState, shopifyVariantsAvailability } from "@commerce/crawler/src/shopify-product-json";
import { PRODUCT_TO_ORIGIN, STEP4, recordedCandidates } from "./kids-recorded-sourcing-data";

/**
 * 🔵 KIDS MI SPRINT 15 — Shopify 경로 재고 미확인 진단(측정 전용 · 운영 코드 0 · 네트워크 0).
 * 질문: 해외 SAME 10건(전부 SHOPIFY_JSON) 중 7건의 재고가 왜 미확인인가 · 안전하게 더 확보할 근거가 있는가.
 */
const ROOT = join(__dirname, "../../../../../../../..");
const FX = join(ROOT, "packages/crawler/src/__tests__/fixtures");
const FACTS = readFileSync(join(ROOT, "packages/crawler/src/comparison-search/product-url-facts.ts"), "utf8");
type V = { available?: boolean; inventory_management?: string | null; inventory_policy?: string | null; inventory_quantity?: number | null };
const fixture = (re: RegExp) =>
  readdirSync(FX)
    .filter((n) => re.test(n) && n.endsWith(".json"))
    .map((n) => ({ n, v: (JSON.parse(readFileSync(join(FX, n), "utf8")).variants ?? []) as V[] }));

const same = Object.keys(PRODUCT_TO_ORIGIN).flatMap((pid) =>
  recordedCandidates(pid)
    .filter((c) => c.market === "OVERSEAS" && c.verdict === "SAME")
    .map((c) => ({ ...c, fetchPath: (STEP4.rows as { productId: string; url: string; fetchPath?: string }[]).find((r) => r.productId === pid && r.url === c.url)?.fetchPath })),
);

describe("SPRINT 15 — 같은 SAME 10건", () => {
  it("10건 전부 SHOPIFY_JSON · 재고 확인 3(전부 판매중) · 미확인 7 — 미확인 판매처 목록", () => {
    expect(same).toHaveLength(10);
    expect(new Set(same.map((c) => c.fetchPath))).toEqual(new Set(["SHOPIFY_JSON"]));
    expect(same.filter((c) => c.soldOut === false).map((c) => new URL(c.url).hostname).sort()).toEqual(["scoutandcokids.com", "scoutandcokids.com", "www.thefrontshop.com"]);
    expect(same.filter((c) => c.soldOut == null).map((c) => new URL(c.url).hostname).sort()).toEqual(
      ["bobochoses.com", "cissywears.com", "global.trenbe.com", "kids21.com", "www.billsstore.com.au", "www.tinyapple.net", "www.tinyapple.net"],
    );
  });
});

describe("SPRINT 15 — 미확인의 코드 지점", () => {
  it("후보 경로는 `/products/{handle}.json` 하나만 부르고 `.js` 를 부르지 않는다 · 재고 판정 owner 는 `shopifyVariantsAvailability`", () => {
    expect(FACTS).toContain("/products/${handle}.json");
    expect(FACTS).not.toContain("/products/${handle}.js`");
    expect(FACTS).toContain("return shopifyVariantsAvailability(body.variants);");
  });

  it("판정은 `inventory_management`·`inventory_policy`·`inventory_quantity` 셋만 본다 — 변형의 `available` 칸은 읽지 않는다", () => {
    /** 기록된 7곳의 모양(WU-136 실측: 관리 "shopify" · 수량 칸 없음) → 판정 null. `available: true` 가 있어도 그대로 null. */
    expect(shopifyVariantStockState({ inventory_management: "shopify" })).toBeNull();
    /** 🔴 WEEK-CLOSE(CPO 2026-12-21) 재고 정책으로 의미가 바뀌었다 — `.js` 와 같은 의미 — 수량이 없을 때 available:true 는 판매중 근거다. */
    expect(shopifyVariantStockState({ inventory_management: "shopify", available: true } as V as never)).toBe(true);
    expect(shopifyVariantsAvailability([{ inventory_management: "shopify" }, { inventory_management: "shopify" }])).toBeNull();
    /** 수량이 오면 확정 — 판매중 / 전부 0 이면 품절. */
    expect(shopifyVariantsAvailability([{ inventory_management: "shopify", inventory_quantity: 0 }, { inventory_management: "shopify", inventory_quantity: 2 }])).toBe(true);
    expect(shopifyVariantsAvailability([{ inventory_management: "shopify", inventory_quantity: 0 }])).toBe(false);
  });
});

describe("SPRINT 15 — `available` 칸의 의미 검증(CONTROL · 저장 `.js` 응답)", () => {
  it("수량을 함께 주는 매장(junioredition)에서 변형별 `available` == (수량 > 0) — 56/56 일치", () => {
    let agree = 0, total = 0;
    /** 활성 브랜드만(허용 목록) — 영구 제외 브랜드 fixture 는 측정에 넣지 않는다. */
    for (const { v } of fixture(/^junioredition-.*-by-(misha-puff|pepe|bobo-choses|konges-slojd)\.json$/)) for (const x of v) {
      total++;
      if (x.available === ((x.inventory_quantity ?? 0) > 0 || x.inventory_policy === "continue")) agree++;
    }
    expect({ agree, total }).toEqual({ agree: 56, total: 56 });
  });

  it("🔴 수량을 주지 않는 매장(bobochoses)은 `available` 만 있다 — 현재 판정으로는 그 값을 쓰지 못한다", () => {
    const rows = fixture(/^bobochoses-b226/);
    expect(rows.length).toBeGreaterThan(0);
    for (const { v } of rows) {
      expect(v.every((x) => typeof x.available === "boolean")).toBe(true);
      expect(v.some((x) => typeof x.inventory_quantity === "number")).toBe(false);
    }
  });

  it("식의 성질 — 재고 추적 칸이 «없는» 모양의 변형은 `available: false` 여도 «판매 가능» 으로 읽힌다(🔴 이 fixture 는 변형을 sku·available 만 남긴 축약본이다 · 실제 매장 응답 모양 아님 · 15A 정정)", () => {
    const ad013 = fixture(/^bobochoses-b226ad013/)[0]!.v;
    const xs = ad013.find((x) => x.available === false)!;
    expect(xs.inventory_management ?? null).toBeNull();
    /** 🔴 WEEK-CLOSE(CPO 2026-12-21) 재고 정책으로 의미가 바뀌었다 — 재고 칸이 없고 available:false 면 판매 가능이 아니라 UNKNOWN(null)이다. */
    expect(shopifyVariantStockState(xs as never)).toBeNull();
    expect(shopifyVariantsAvailability(ad013 as never)).toBe(true);
  });
});
