import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ShopifyStockEvidence, VariantStock } from "@commerce/crawler/src/shopify-js-stock";
import type { SourcingCostResult, SourcingOption } from "../overseas-sourcing-cost";
import {
  MAX_STOCK_PROBES_PER_ANALYSIS,
  planStockProbes,
  selectStockProbeTargets,
  sizesFromShopifyStock,
  soldOutForOriginSizes,
} from "../overseas-stock-probe";

/**
 * 🔵 P1-B E-3(CPO 2026-12-20) — 재고·사이즈 확인 경로.
 *    실측: E2E 5건에서 재고 확인 **0회** · 저장 **0행**. 원인 둘 —
 *    ⒜ 사이즈 선택지를 못 읽은 후보는 «사이즈 미확인» 이라 확인 대상에서 영영 빠졌다
 *    ⒝ 확인 결과를 «상품 전체 재고» 로 읽었다 — 원상품 사이즈가 품절이어도 다른 사이즈 재고로 「판매중」이 됐다.
 */

const opt = (o: Partial<SourcingOption> & { url: string }): SourcingOption =>
  ({ source: "OVERSEAS_SAME_CANDIDATE", domain: new URL(o.url).hostname, currency: "GBP", amount: 30, identityBasis: "CODE",
     availabilityConfirmed: false, sizeCompatibility: "UNKNOWN", sizes: null, ...o }) as SourcingOption;

const result = (refs: SourcingOption[], originSizes: string[] | null = ["2-3Y", "4-5Y"]): SourcingCostResult =>
  ({ options: [], referenceOptions: refs, excluded: refs.map((r) => ({ domain: r.domain, url: r.url, reason: "AVAILABILITY_UNKNOWN" })),
     lowestProductPrice: null, lowestLandedCost: null, origin: null, savingKrwVsOrigin: null, originSizes, observedAt: "t" }) as unknown as SourcingCostResult;

const ev = (variants: Array<[string[], VariantStock["state"]]>, outcome: ShopifyStockEvidence["outcome"] = "OK"): ShopifyStockEvidence => ({
  source: "SHOPIFY_JS", requestUrl: "x", observedAt: "t", outcome, httpStatus: 200, productState: "UNKNOWN", sizes: [],
  variants: variants.map(([options, state], i) => ({ id: i, options, state, basis: "AVAILABLE", rawAvailable: state === "IN_STOCK" })),
});

describe("E-3 ① — 확인 대상: 사이즈 선택지를 못 읽은 해외 SAME 후보도 들어간다", () => {
  it("🟢 사이즈 미수집(UNKNOWN · sizes null) Shopify 후보 → PROBE", () => {
    const r = result([opt({ url: "https://www.junioredition.com/products/tee" })]);
    expect(planStockProbes(r)[0]!.decision).toBe("PROBE");
    expect(selectStockProbeTargets(r)).toEqual([{ url: "https://www.junioredition.com/products/tee", sizes: null }]);
  });

  it("COMPATIBLE 후보는 그대로 PROBE", () => {
    const r = result([opt({ url: "https://a.example/products/x", sizeCompatibility: "COMPATIBLE", sizes: ["2-3Y"] })]);
    expect(planStockProbes(r)[0]!.decision).toBe("PROBE");
  });

  it("🔴 사이즈가 겹치지 않으면 확인하지 않는다(재고를 알아도 공식 후보가 못 된다)", () => {
    const r = result([opt({ url: "https://a.example/products/x", sizeCompatibility: "NO_OVERLAP_FOUND", sizes: ["9m"] })]);
    expect(planStockProbes(r)[0]!.decision).toBe("SIZE_NO_OVERLAP");
    expect(selectStockProbeTargets(r)).toEqual([]);
  });

  it("🔴 원상품 사이즈를 모르면 옵션을 맞출 기준이 없다 — 확인하지 않는다", () => {
    expect(planStockProbes(result([opt({ url: "https://a.example/products/x" })], null))[0]!.decision).toBe("ORIGIN_SIZES_UNKNOWN");
  });

  it("🔴 Shopify `.js` 주소를 만들 수 없는 판매처는 요청하지 않는다(UNSUPPORTED_SITE)", () => {
    expect(planStockProbes(result([opt({ url: "https://www.smallable.com/en/product/x-123" })]))[0]!.decision).toBe("UNSUPPORTED_SITE");
  });

  it("이미 재고 근거가 있으면 요청하지 않는다 · 상한 5 를 넘으면 OVER_LIMIT", () => {
    const refs = Array.from({ length: MAX_STOCK_PROBES_PER_ANALYSIS + 2 }, (_, i) => opt({ url: `https://s${i}.example/products/x` }));
    const r = result(refs);
    (r.excluded as { url: string; reason: string }[])[0]!.reason = "SIZE_COMPATIBILITY_UNCONFIRMED";
    const plan = planStockProbes(r).map((p) => p.decision);
    expect(plan[0]).toBe("STOCK_ALREADY_KNOWN");
    expect(plan.filter((d) => d === "PROBE")).toHaveLength(MAX_STOCK_PROBES_PER_ANALYSIS);
    expect(plan.at(-1)).toBe("OVER_LIMIT");
  });
});

describe("E-3 ② — 원상품 사이즈와 «맞는 변형» 의 재고만 본다", () => {
  const origin = ["2-3 Years", "4-5 Years"];

  it("맞는 사이즈 중 하나라도 재고 있음 → 판매중(false)", () => {
    expect(soldOutForOriginSizes(ev([[["2-3Y"], "OUT_OF_STOCK"], [["4-5Y"], "IN_STOCK"]]), origin)).toBe(false);
  });

  it("🔴 맞는 사이즈가 전부 품절이면 품절 — 다른 사이즈 재고로 판매중을 만들지 않는다", () => {
    expect(soldOutForOriginSizes(ev([[["2-3Y"], "OUT_OF_STOCK"], [["4-5Y"], "OUT_OF_STOCK"], [["12-13Y"], "IN_STOCK"]]), origin)).toBe(true);
  });

  it("🔴 맞는 변형이 없으면 UNKNOWN(null) — 판매중으로 바꾸지 않는다", () => {
    expect(soldOutForOriginSizes(ev([[["9m"], "IN_STOCK"]]), origin)).toBeNull();
  });

  it("🔴 맞는 변형에 미확인이 섞여 있고 재고 있음이 없으면 UNKNOWN", () => {
    expect(soldOutForOriginSizes(ev([[["2-3Y"], "OUT_OF_STOCK"], [["4-5Y"], "UNKNOWN"]]), origin)).toBeNull();
  });

  it("🔴 옵션 축이 둘 이상(사이즈×색상)이면 단정하지 않는다", () => {
    expect(soldOutForOriginSizes(ev([[["2-3Y", "Blue"], "IN_STOCK"]]), origin)).toBeNull();
    expect(sizesFromShopifyStock(ev([[["2-3Y", "Blue"], "IN_STOCK"]]))).toBeNull();
  });

  it("🔴 실패·차단 응답은 UNKNOWN(null)이고 사이즈도 만들지 않는다", () => {
    for (const outcome of ["RATE_LIMITED", "HTTP_ERROR", "NETWORK_ERROR", "HANDLE_MISMATCH"] as const) {
      expect(soldOutForOriginSizes(ev([[["2-3Y"], "IN_STOCK"]], outcome), origin)).toBeNull();
      expect(sizesFromShopifyStock(ev([[["2-3Y"], "IN_STOCK"]], outcome))).toBeNull();
    }
  });

  it("원상품 사이즈를 모르면 null", () => {
    expect(soldOutForOriginSizes(ev([[["2-3Y"], "IN_STOCK"]]), null)).toBeNull();
  });

  it("변형 옵션에서 사이즈 선택지를 꺼낸다(정규화 중복 제거 · 원문 유지)", () => {
    expect(sizesFromShopifyStock(ev([[["2-3Y"], "IN_STOCK"], [["2-3 Years"], "IN_STOCK"], [["4-5Y"], "OUT_OF_STOCK"]]))).toEqual(["2-3Y", "4-5Y"]);
  });
});

describe("E-3 ③ — 배선", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
  const MI = strip(readFileSync(join(__dirname, "..", "market-intelligence.ts"), "utf8"));
  const CR = strip(readFileSync(join(__dirname, "..", "candidate-review.ts"), "utf8"));

  it("재평가는 사이즈 정확 매칭 결과와 `.js` 사이즈 선택지를 같이 넘긴다", () => {
    /** 🔴 WEEK-CLOSE(CPO 2026-12-21) 재고 정책으로 의미가 바뀌었다 — 사이즈 정확 매칭(3일 이내 근거)이 그대로 재평가 입력이 된다. */
    expect(MI).toContain("soldOutForOriginSizes(fresh, sourcingCost.originSizes)");
    expect(MI).toContain("withStock.set(url, sizeVerdict)");
    expect(MI).toContain("sizesFromStock.set(url, sizesFromShopifyStock(basis))");
    expect(MI).toContain("sizes: overseasSizesByUrl.get(r.url) ?? sizesFromStock.get(r.url) ?? null");
  });

  it("후보마다 확인 결정을 응답에 남긴다", () => {
    expect(MI).toContain("stockProbePlan = planStockProbes(sourcingCost);");
    expect(MI).toMatch(/stockEvidence, stockProbePlan/);
  });

  it("🔴 저장 — 변형 옵션이 있을 때만 candidate_sizes 를 쓰고, null 로 덮지 않는다", () => {
    expect(CR).toContain("if (probedSizes) patch[SIZES_COLUMN] = probedSizes;");
  });
});

describe("E-3 ④ — `www.` 정규화 리다이렉트만 한 번 따라간다(실측 junioredition · thefrontshop 301)", async () => {
  const { fetchShopifyJsStock, wwwOnlyRedirect } = await import("@commerce/crawler/src/shopify-js-stock");
  const body = JSON.stringify({ handle: "tee", options: ["Size"], variants: [{ id: 1, option1: "2-3Y", available: true }] });

  it("www 를 붙이거나 뗀 같은 경로만 허용", () => {
    expect(wwwOnlyRedirect("https://a.com/products/tee.js", "https://www.a.com/products/tee.js")).toBe("https://www.a.com/products/tee.js");
    expect(wwwOnlyRedirect("https://www.a.com/products/tee.js", "https://a.com/products/tee.js")).toBe("https://a.com/products/tee.js");
    expect(wwwOnlyRedirect("https://a.com/products/tee.js", "/products/other.js")).toBeNull();
    expect(wwwOnlyRedirect("https://a.com/products/tee.js", "https://evil.com/products/tee.js")).toBeNull();
    expect(wwwOnlyRedirect("https://a.com/products/tee.js", "https://www.a.com.evil.com/products/tee.js")).toBeNull();
    expect(wwwOnlyRedirect("https://a.com/products/tee.js", "http://www.a.com/products/tee.js")).toBeNull();
    expect(wwwOnlyRedirect("https://a.com/products/tee.js", null)).toBeNull();
  });

  it("🟢 301 → www 같은 경로면 두 번째 요청으로 재고를 읽는다", async () => {
    const calls: string[] = [];
    const ev = await fetchShopifyJsStock("https://a.com/products/tee?_pos=1", ["2-3Y"], "t", async (u) => {
      calls.push(u);
      return calls.length === 1
        ? new Response(null, { status: 301, headers: { location: "https://www.a.com/products/tee.js" } })
        : new Response(body, { status: 200 });
    });
    expect(calls).toEqual(["https://a.com/products/tee.js", "https://www.a.com/products/tee.js"]);
    expect(ev.outcome).toBe("OK");
    expect(ev.productState).toBe("IN_STOCK");
  });

  it("🔴 두 번째도 리다이렉트면 REDIRECTED(UNKNOWN) — 요청은 최대 2회", async () => {
    const calls: string[] = [];
    const ev = await fetchShopifyJsStock("https://a.com/products/tee", null, "t", async (u) => {
      calls.push(u);
      return new Response(null, { status: 301, headers: { location: u.includes("www.") ? "https://a.com/products/tee.js" : "https://www.a.com/products/tee.js" } });
    });
    expect(calls).toHaveLength(2);
    expect(ev).toMatchObject({ outcome: "REDIRECTED", productState: "UNKNOWN" });
  });
});
