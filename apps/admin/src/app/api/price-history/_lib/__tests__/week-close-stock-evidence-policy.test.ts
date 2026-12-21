import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import type { ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";
import { shopifyVariantStockState, shopifyVariantsAvailability } from "@commerce/crawler/src/shopify-product-json";
import {
  freshStockBasis,
  isStockEvidenceFresh,
  mergeStockEvidenceRecord,
  soldOutForOriginSizes,
  STOCK_EVIDENCE_VALIDITY_MS,
  stockEvidenceForScreen,
} from "../overseas-stock-probe";
import { stockHeadline } from "../../../../pipeline/commerce/OverseasCostReviewView";

/**
 * WEEK-CLOSE 재고 Evidence 정책(CPO 2026-12-21)
 *  A 셀러 사이즈 정확 일치 근거 우선 · 불일치면 상품 단위 판매중은 「판매중(사이즈 미확인)」
 *  B 마지막 성공 근거 3일 초과 → 현재 재고 UNKNOWN(🔴 임시 운영 기준 · 통계적 근거 아님) · 기록 보존
 *  C Shopify 재고 칸 «없음» 은 판매중 근거가 아니다 · `.json` 과 `.js` 같은 의미 · soldOut 의미 불변
 */
const NOW = "2026-12-21T12:00:00.000Z";
const ago = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;

function ev(over: Partial<ShopifyStockEvidence> & { sizes?: never } = {}, variants: Array<[string, "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN"]> = []): ShopifyStockEvidence {
  const vs = variants.map(([o, state], i) => ({ id: i + 1, options: [o], state, basis: "QUANTITY" as const, rawAvailable: null }));
  return {
    source: "SHOPIFY_JS",
    requestUrl: "https://shop.example/products/x.js",
    observedAt: NOW,
    outcome: "OK",
    httpStatus: 200,
    productState: vs.some((v) => v.state === "IN_STOCK") ? "IN_STOCK" : vs.length && vs.every((v) => v.state === "OUT_OF_STOCK") ? "OUT_OF_STOCK" : "UNKNOWN",
    variants: vs,
    sizes: [],
    ...over,
  } as ShopifyStockEvidence;
}

describe("C — .json 재고 판정(shopifyVariantStockState)", () => {
  it("재고 관리 칸이 «없으면» 판매중이 아니라 UNKNOWN", () => {
    expect(shopifyVariantStockState({})).toBeNull();
  });
  it("재고 추적 안 함(명시적 null)만으로는 판매중이 아니다 — available 근거가 있어야 한다", () => {
    expect(shopifyVariantStockState({ inventory_management: null })).toBeNull();
    expect(shopifyVariantStockState({ inventory_management: null, available: true })).toBe(true);
    expect(shopifyVariantStockState({ inventory_management: null, available: false })).toBeNull(); // .js UNTRACKED_UNAVAILABLE 와 같다
  });
  it("실제 판매중/품절(추적 + 수량)은 그대로", () => {
    expect(shopifyVariantStockState({ inventory_management: "shopify", inventory_quantity: 3 })).toBe(true);
    expect(shopifyVariantStockState({ inventory_management: "shopify", inventory_quantity: 0 })).toBe(false);
    expect(shopifyVariantStockState({ inventory_management: "shopify", inventory_policy: "continue", inventory_quantity: 0 })).toBe(true);
    expect(shopifyVariantStockState({ inventory_management: "shopify" })).toBeNull();
  });
  it("상품 단위 — 칸 없는 변형만 있으면 UNKNOWN(전에는 판매중)", () => {
    expect(shopifyVariantsAvailability([{}, {}])).toBeNull();
    expect(shopifyVariantsAvailability([{ inventory_management: "shopify", inventory_quantity: 0 }])).toBe(false);
  });
  it("🔴 가격용 변형 선택 술어는 예전 그대로다(재고 판정과 별개 축)", () => {
    const src = readFileSync(join(__dirname, "../../../../../../../../packages/crawler/src/shopify-product-json.ts"), "utf8");
    const i = src.indexOf("function isVariantAvailable(");
    expect(src.slice(i, src.indexOf("\n}", i))).toContain("if (!variant.inventory_management) return true;");
  });
});

describe("B — 유효기간 3일(임시 운영 기준)", () => {
  it("상수는 3일이다", () => expect(STOCK_EVIDENCE_VALIDITY_MS).toBe(3 * DAY));
  it("경계 — 정확히 3일은 유효, 3일+1ms 는 만료", () => {
    expect(isStockEvidenceFresh(ago(3 * DAY), NOW)).toBe(true);
    expect(isStockEvidenceFresh(ago(3 * DAY + 1), NOW)).toBe(false);
  });
  it("만료된 마지막 성공은 현재 판정에 쓰지 않는다 · 기록은 그대로", () => {
    const rec = mergeStockEvidenceRecord(null, ev({ observedAt: ago(4 * DAY) }, [["4Y", "IN_STOCK"]]));
    expect(freshStockBasis(rec, NOW)).toBeNull();
    expect(rec.lastSuccess?.observedAt).toBe(ago(4 * DAY));
    const screen = stockEvidenceForScreen(rec, null, { now: NOW, originSizes: ["4Y"] });
    expect(screen.stale).toBe(true);
    expect(stockHeadline(screen)).toBe("현재 재고 미확인(마지막 확인: 판매중 확인)");
  });
  it("마지막 성공 이후 최신 시도 실패 — 성공 근거(3일 이내)로 판정하고 실패를 따로 표시한다", () => {
    const ok = mergeStockEvidenceRecord(null, ev({ observedAt: ago(1 * DAY) }, [["4Y", "IN_STOCK"]]));
    const rec = mergeStockEvidenceRecord(ok, ev({ observedAt: ago(1000), outcome: "RATE_LIMITED", productState: "UNKNOWN" }));
    expect(freshStockBasis(rec, NOW)?.observedAt).toBe(ago(1 * DAY));
    const screen = stockEvidenceForScreen(rec, null, { now: NOW, originSizes: ["4Y"] });
    expect(screen.laterFailedAttempt?.outcome).toBe("RATE_LIMITED");
    expect(screen.stale).toBe(false);
  });
  it("실패만 있으면 현재 판정 근거가 없다", () => {
    const rec = mergeStockEvidenceRecord(null, ev({ outcome: "HTTP_ERROR", productState: "UNKNOWN" }));
    expect(freshStockBasis(rec, NOW)).toBeNull();
  });
});

describe("A — 셀러 사이즈 우선", () => {
  it("상품 단위 판매중 + 셀러 사이즈 품절 → 셀러 사이즈 품절", () => {
    const e = ev({}, [["4Y", "OUT_OF_STOCK"], ["6Y", "IN_STOCK"]]);
    expect(soldOutForOriginSizes(e, ["4Y"])).toBe(true);
    const s = stockEvidenceForScreen(mergeStockEvidenceRecord(null, e), null, { now: NOW, originSizes: ["4Y"] });
    expect(s.productState).toBe("IN_STOCK");
    expect(stockHeadline(s)).toBe("셀러 사이즈 품절 확인");
  });
  it("다른 사이즈만 재고 → 셀러 사이즈 판매중 근거가 아니다(「판매중(사이즈 미확인)」)", () => {
    const e = ev({}, [["6Y", "IN_STOCK"]]);
    expect(soldOutForOriginSizes(e, ["4Y"])).toBeNull();
    const s = stockEvidenceForScreen(mergeStockEvidenceRecord(null, e), null, { now: NOW, originSizes: ["4Y"] });
    expect(s.sellerSizeState).toBe("UNCONFIRMED");
    expect(stockHeadline(s)).toBe("판매중(사이즈 미확인)");
  });
  it("셀러 사이즈 정확 일치 판매중 → 판매중 확인", () => {
    const s = stockEvidenceForScreen(mergeStockEvidenceRecord(null, ev({}, [["4Y", "IN_STOCK"]])), null, { now: NOW, originSizes: ["4Y"] });
    expect(stockHeadline(s)).toBe("셀러 사이즈 판매중 확인");
  });
  it("정책 필드가 없는 이전 응답은 예전 문구 그대로", () => {
    const s = stockEvidenceForScreen(mergeStockEvidenceRecord(null, ev({}, [["4Y", "IN_STOCK"]])), null);
    expect(stockHeadline(s)).toBe("판매중 확인");
  });
});

describe("운영 배선(market-intelligence) — 주석 제외 소스", () => {
  const code = readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  it("상품 단위 판매중은 원상품 사이즈가 있으면 null(사이즈 미확인)로 둔다", () => {
    expect(code).toContain("productLevel === false && originSizeList.length > 0 ? null : productLevel");
  });
  it("3일 이내 근거의 셀러 사이즈 판정이 상품 단위 값을 «덮는다»", () => {
    expect(code).toContain("const fresh = freshStockBasis(rec, sourcingObservedAt);");
    expect(code).toContain("if (sizeVerdict !== null) withStock.set(url, sizeVerdict);");
    expect(code).not.toContain("if ((withStock.get(url) ?? null) === null) withStock.set(url, soldOutForOriginSizes(basis");
  });
});
