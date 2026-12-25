import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  fetchShopifyJsStock,
  judgeShopifyJsStock,
  judgeVariantStock,
  linkSizes,
  productStockState,
  shopifyJsUrlFor,
  type ShopifyStockEvidence,
} from "@commerce/crawler/src/shopify-js-stock";
import { DEFAULT_PRICE_BREAKDOWN_INPUT, FIXED_RATES_TO_KRW, resolveOverseasShipping } from "@commerce/pricing";
import { evaluateOverseasSourcing } from "../overseas-sourcing-cost";
import { buildSourcingCostQuote } from "../sourcing-cost-quote";
import { MAX_STOCK_PROBES_PER_ANALYSIS, selectStockProbeTargets, soldOutFromShopifyStock } from "../overseas-stock-probe";
import { PRODUCT_TO_ORIGIN, originInput, recordedCandidates } from "./kids-recorded-sourcing-data";

/**
 * 🔵 KIDS MI SPRINT 16 — 해외 SAME 판매처 재고 확인(Shopify `.js` 변형별 재고).
 * 🔴 네트워크 0 — 요청 함수는 주입해서 시험한다. 실 요청은 이 세션 네트워크 정책상 불가(SPRINT 15A 실측).
 */
const ROOT = join(__dirname, "../../../../../../../..");
const FX = join(ROOT, "packages/crawler/src/__tests__/fixtures");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const AT = "2026-12-19T00:00:00.000Z";
const js = (handle: string, variants: unknown[], options: unknown[] = [{ name: "Size" }]) => JSON.stringify({ handle, options, variants });
const judge = (text: string, sizes: string[] | null = null, handle = "h") =>
  judgeShopifyJsStock(text, { requestUrl: `https://s.test/products/${handle}.js`, expectedHandle: handle, sizes, observedAt: AT });

describe("① 변형 단위 판정", () => {
  it("available true → 판매중 · false → 품절 · 누락 → UNKNOWN", () => {
    expect(judgeVariantStock({ available: true })).toEqual({ state: "IN_STOCK", basis: "AVAILABLE", rawAvailable: true });
    expect(judgeVariantStock({ available: false, inventory_management: "shopify" })).toEqual({ state: "OUT_OF_STOCK", basis: "AVAILABLE", rawAvailable: false });
    expect(judgeVariantStock({})).toEqual({ state: "UNKNOWN", basis: "MISSING", rawAvailable: null });
    expect(judgeVariantStock({ available: "yes" }).state).toBe("UNKNOWN");
  });

  it("수량 우선 — 수량과 available 이 일치하면 수량 근거 · 어긋나면 UNKNOWN(충돌)", () => {
    expect(judgeVariantStock({ inventory_quantity: 3, available: true })).toMatchObject({ state: "IN_STOCK", basis: "QUANTITY" });
    expect(judgeVariantStock({ inventory_quantity: 0, available: false })).toMatchObject({ state: "OUT_OF_STOCK", basis: "QUANTITY" });
    expect(judgeVariantStock({ inventory_quantity: 0, available: true })).toMatchObject({ state: "UNKNOWN", basis: "CONFLICT" });
    expect(judgeVariantStock({ inventory_quantity: 2, available: false })).toMatchObject({ state: "UNKNOWN", basis: "CONFLICT" });
    expect(judgeVariantStock({ inventory_quantity: 0 })).toMatchObject({ state: "OUT_OF_STOCK", basis: "QUANTITY" });
  });

  it("backorder(continue)는 판매중 · available:false 와 어긋나면 UNKNOWN", () => {
    expect(judgeVariantStock({ inventory_policy: "continue", inventory_quantity: 0, available: true })).toMatchObject({ state: "IN_STOCK", basis: "BACKORDER" });
    expect(judgeVariantStock({ inventory_policy: "continue", available: false })).toMatchObject({ state: "UNKNOWN", basis: "CONFLICT" });
  });

  it("재고 추적이 명시적으로 꺼져 있고 available:false → UNKNOWN(해석 보류 · CPO)", () => {
    expect(judgeVariantStock({ inventory_management: null, available: false })).toMatchObject({ state: "UNKNOWN", basis: "UNTRACKED_UNAVAILABLE" });
    expect(judgeVariantStock({ inventory_management: null, available: true })).toMatchObject({ state: "IN_STOCK" });
  });
});

describe("② 사이즈 연결 — 정확히 일치하는 변형 하나일 때만", () => {
  const vs = JSON.parse(js("h", [
    { id: 1, options: ["2-3Y"], available: true },
    { id: 2, options: ["4-5Y"], available: false },
    { id: 3, options: ["6-7Y"], available: true },
    { id: 4, options: ["6-7Y"], available: false },
  ]));
  const r = judge(JSON.stringify(vs), ["2-3Y", "4-5Y", "6-7Y", "8-9Y", "2-3y"]);

  it("일치 · 불일치 · 복수 일치 · 대소문자 다름(정규화 금지)", () => {
    expect(r.sizes).toEqual([
      { size: "2-3Y", state: "IN_STOCK", link: "MATCHED", variantId: 1 },
      { size: "4-5Y", state: "OUT_OF_STOCK", link: "MATCHED", variantId: 2 },
      { size: "6-7Y", state: "UNKNOWN", link: "MULTIPLE_MATCH", variantId: null },
      { size: "8-9Y", state: "UNKNOWN", link: "NO_MATCH", variantId: null },
      { size: "2-3y", state: "UNKNOWN", link: "NO_MATCH", variantId: null },
    ]);
  });

  it("옵션 축이 둘 이상이면 문자열 하나로 변형을 특정하지 않는다 → 전부 UNKNOWN", () => {
    const two = judge(js("h", [{ id: 1, options: ["S", "Red"], available: true }], [{ name: "Size" }, { name: "Color" }]), ["S"]);
    expect(two.sizes).toEqual([{ size: "S", state: "UNKNOWN", link: "MULTI_AXIS", variantId: null }]);
    expect(linkSizes(null, [], 1)).toEqual([]);
  });
});

describe("③ 상품 단위 집계 — 옵션 상태와 분리 보존", () => {
  it("판매중 ≥1 → 판매중 · 전부 품절 → 품절 · 그 외 UNKNOWN · 변형 없음 UNKNOWN", () => {
    expect(productStockState([{ state: "OUT_OF_STOCK" }, { state: "IN_STOCK" }, { state: "UNKNOWN" }])).toBe("IN_STOCK");
    expect(productStockState([{ state: "OUT_OF_STOCK" }, { state: "OUT_OF_STOCK" }])).toBe("OUT_OF_STOCK");
    expect(productStockState([{ state: "OUT_OF_STOCK" }, { state: "UNKNOWN" }])).toBe("UNKNOWN");
    expect(productStockState([])).toBe("UNKNOWN");
  });

  it("여러 변형 혼합 — 상품은 판매중이어도 품절 옵션은 품절로 남는다(상품 값을 옵션으로 넓히지 않는다)", () => {
    const r = judge(js("h", [{ id: 1, options: ["S"], available: true }, { id: 2, options: ["M"], available: false }]), ["S", "M"]);
    expect(r.productState).toBe("IN_STOCK");
    expect(r.sizes.map((z) => z.state)).toEqual(["IN_STOCK", "OUT_OF_STOCK"]);
  });
});

describe("④ 실제 저장 응답(.js fixture · 완전 구조)", () => {
  const read = (n: string) => readFileSync(join(FX, n), "utf8");

  it("bobochoses(수량 없음 · available 만) — 변형 6개 모두 available 근거로 판매중 · 사이즈 연결", () => {
    const text = read("bobochoses-b226ab043.json");
    const handle = JSON.parse(text).handle as string;
    const r = judgeShopifyJsStock(text, { requestUrl: `https://bobochoses.com/products/${handle}.js`, expectedHandle: handle, sizes: ["3M", "6M", "99M"], observedAt: AT });
    expect(r.outcome).toBe("OK");
    expect(r.productState).toBe("IN_STOCK");
    expect(new Set(r.variants.map((v) => v.basis))).toEqual(new Set(["AVAILABLE"]));
    expect(r.sizes.map((z) => [z.size, z.link, z.state])).toEqual([["3M", "MATCHED", "IN_STOCK"], ["6M", "MATCHED", "IN_STOCK"], ["99M", "NO_MATCH", "UNKNOWN"]]);
  });

  it("수량 주는 매장(활성 브랜드) — 전 변형 수량 근거 · 충돌 0 · 품절 옵션이 그대로 품절", () => {
    const files = readdirSync(FX).filter((n) => /^junioredition-.*-by-(misha-puff|pepe|bobo-choses|konges-slojd)\.json$/.test(n));
    let variants = 0, conflicts = 0, out = 0;
    for (const n of files) {
      const text = read(n);
      const r = judgeShopifyJsStock(text, { requestUrl: "x", expectedHandle: JSON.parse(text).handle, sizes: null, observedAt: AT });
      expect(r.outcome).toBe("OK");
      variants += r.variants.length;
      conflicts += r.variants.filter((v) => v.basis === "CONFLICT").length;
      out += r.variants.filter((v) => v.state === "OUT_OF_STOCK").length;
      expect(r.variants.every((v) => v.basis === "QUANTITY" || v.basis === "BACKORDER")).toBe(true);
    }
    expect({ variants, conflicts }).toEqual({ variants: 56, conflicts: 0 });
    expect(out).toBeGreaterThan(0);
  });
});

describe("⑤ 실패 — 전부 UNKNOWN · 재시도 0", () => {
  const ok = (body: string, status = 200) => new Response(body, { status });
  const url = "https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt";

  it("요청 주소 = 같은 경로의 `.js` · `/meta.json` 없음 · Shopify 상품 주소가 아니면 요청 0", async () => {
    expect(shopifyJsUrlFor(url)).toEqual({ requestUrl: "https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt.js", handle: "bobo-choses-booty-ghosts-t-shirt" });
    const f = vi.fn();
    expect((await fetchShopifyJsStock("https://shop.test/item/1", null, AT, f)).outcome).toBe("NOT_SHOPIFY_URL");
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    ["빈 응답", () => ok(""), "EMPTY"],
    ["파싱 실패", () => ok("<html>"), "PARSE_ERROR"],
    ["다른 상품 응답", () => ok(JSON.stringify({ handle: "other", variants: [{ available: true }] })), "HANDLE_MISMATCH"],
    ["변형 없음", () => ok(JSON.stringify({ handle: "bobo-choses-booty-ghosts-t-shirt", variants: [] })), "NO_VARIANTS"],
    ["429", () => ok("", 429), "RATE_LIMITED"],
    ["리다이렉트", () => new Response(null, { status: 301, headers: { location: "/products/other" } }), "REDIRECTED"],
    ["404", () => ok("x", 404), "HTTP_ERROR"],
  ] as const)("%s → UNKNOWN · 요청 정확히 1회", async (_n, res, outcome) => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => res());
    const r = await fetchShopifyJsStock(url, ["2-3y"], AT, f);
    expect(r).toMatchObject({ outcome, productState: "UNKNOWN", variants: [], sizes: [] });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]![0]).toBe("https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt.js");
  });

  it("연결 실패(예외) → NETWORK_ERROR · 1회", async () => {
    const f = vi.fn(async () => {
      throw new Error("blocked");
    });
    expect((await fetchShopifyJsStock(url, null, AT, f)).outcome).toBe("NETWORK_ERROR");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("기본 요청 경로는 단일 요청이다 — 429 재시도·직접 경로 재요청·리다이렉트 추적 없음 · SSRF 가드 경로 그대로", () => {
    const src = strip(readFileSync(join(ROOT, "packages/crawler/src/rate-limit/domain-rate-limiter.ts"), "utf8"));
    const start = src.indexOf("export async function fetchOnceWithDomainRateLimit");
    const body = src.slice(start, src.indexOf("export async function fetchWithDomainRateLimit"));
    expect(start).toBeGreaterThan(-1);
    expect(body.match(/fetchGuarded\(/g)).toHaveLength(1);
    expect(body).toContain("{ followRedirects: false }");
    expect(body).toContain("acquireDomainSlot(url)");
    expect(body).not.toMatch(/while|retryThroughDirectStack|MAX_RETRY_ON_429|isHeadersOverflow/);
    expect(src).toContain("if (!isRedirectStatus(response.status) || opts?.followRedirects === false) return response;");
    const stock = strip(readFileSync(join(ROOT, "packages/crawler/src/shopify-js-stock.ts"), "utf8"));
    expect(stock).toContain("fetchOnce: (url: string, init: RequestInit) => Promise<Response> = fetchOnceWithDomainRateLimit");
    expect(stock).not.toMatch(/meta\.json|fetchWithDomainRateLimit\(/);
  });
});

describe("⑥ MI 연결 — 같은 28건 기록(오프라인 반사실)", () => {
  const ship = resolveOverseasShipping({ overseasInbound: true, legacyFallbackKrw: DEFAULT_PRICE_BREAKDOWN_INPUT.shippingKrw });
  const quote = (amount: number, currency: string) =>
    buildSourcingCostQuote({ amount, currency, breakdownInput: DEFAULT_PRICE_BREAKDOWN_INPUT, shippingKrw: ship.amountKrw!, shippingBasis: ship.basis as never, shippingLabel: ship.label, categoryProfileId: "KIDS_FASHION", rates: FIXED_RATES_TO_KRW });
  const evaluate = (pid: string, soldOutFor?: (url: string, base: boolean | null) => boolean | null) => {
    const cands = recordedCandidates(pid);
    return evaluateOverseasSourcing({
      origin: originInput(PRODUCT_TO_ORIGIN[pid]!),
      candidates: soldOutFor ? cands.map((c) => ({ ...c, soldOut: soldOutFor(c.url, c.soldOut ?? null) })) : cands,
      quote,
      observedAt: AT,
    });
  };
  const ev = (productState: ShopifyStockEvidence["productState"]): ShopifyStockEvidence => ({ source: "SHOPIFY_JS", requestUrl: "x", observedAt: AT, outcome: "OK", httpStatus: 200, productState, variants: [], sizes: [] });
  const targets = Object.keys(PRODUCT_TO_ORIGIN).flatMap((pid) => selectStockProbeTargets(evaluate(pid)).map((t) => ({ pid, ...t })));

  it("요청 대상 = 정확히 우선 3곳(재고만 확인되면 공식 후보) — 가격·환율로 제외된 4곳 · 수량 확인된 곳은 대상 아님", () => {
    expect(targets.map((t) => new URL(t.url).hostname).sort()).toEqual(["bobochoses.com", "cissywears.com", "www.tinyapple.net"]);
    expect(targets.find((t) => t.url.includes("tinyapple"))!.url).toContain("hug-hairy-monster");
    expect(targets.every((t) => t.sizes && t.sizes.length > 0)).toBe(true);
    expect(MAX_STOCK_PROBES_PER_ANALYSIS).toBe(5);
  });

  const run = (state: ShopifyStockEvidence["productState"]) => {
    const urls = new Set(targets.map((t) => t.url));
    const out = { official: 0, reference: 0, soldOut: 0 };
    for (const pid of Object.keys(PRODUCT_TO_ORIGIN)) {
      const r = evaluate(pid, (url, base) => base ?? (urls.has(url) ? soldOutFromShopifyStock(ev(state)) : null));
      out.official += r.options.filter((o) => urls.has(o.url)).length;
      out.reference += r.referenceOptions.filter((o) => urls.has(o.url)).length;
      out.soldOut += r.excluded.filter((x) => urls.has(x.url) && x.reason === "SOLD_OUT").length;
    }
    return out;
  };

  it("판매중 확인 → 공식 3 · 품절 확인 → 공식에서 제외(SOLD_OUT) 3 · UNKNOWN → 참고 그대로 3(승격 차단)", () => {
    expect(run("IN_STOCK")).toEqual({ official: 3, reference: 0, soldOut: 0 });
    expect(run("OUT_OF_STOCK")).toEqual({ official: 0, reference: 0, soldOut: 3 });
    expect(run("UNKNOWN")).toEqual({ official: 0, reference: 3, soldOut: 0 });
    expect(soldOutFromShopifyStock(null)).toBeNull();
  });
});

describe("⑦ 경계 — 국내 집계 · Identity · 후보 soldOut · GET 불변", () => {
  const A = join(__dirname, "..");
  /** 🟢 REGRESSION-BASELINE-CLEANUP-01 — CRLF 체크아웃에서도 아래 `\n` 앵커가 같은 문자열을 본다. */
  const MI = strip(readFileSync(join(A, "market-intelligence.ts"), "utf8").replace(/\r\n/g, "\n"));

  it("재고 근거는 해외 원가 평가의 품절 입력에만 — 후보 soldOut 맵을 덮지 않는다 · 셀러 사이즈 근거 우선(WEEK-CLOSE)", () => {
    expect(MI).toContain("let sourcingCost = evaluateSourcing(overseasSoldOutByUrl);");
    expect(MI).toContain("const withStock = new Map(overseasSoldOutByUrl);");
    /**
     * 🔵 REGRESSION-BASELINE-CLEANUP-01 — 옛 규칙(「수량 우선 — 비어 있는 칸만 채운다」)은 CPO WEEK-CLOSE 결정
     *    (2026-12-21 · `1d60e1c5`)으로 폐기됐다: 3일 이내 근거의 «셀러 사이즈와 정확히 맞는» 판정이 상품 단위 값보다 우선한다.
     *    🟢 P1-B E-3(원상품 사이즈와 맞는 변형만 본다)은 그대로다 — `soldOutForOriginSizes` 가 그 술어다.
     *    🔴 정책 본체(3일 경계·덮어쓰기)는 `week-close-stock-evidence-policy.test.ts` 가 보호한다 — 여기는 «사본 맵» 경계만 본다.
     */
    expect(MI).toContain("const sizeVerdict = fresh ? soldOutForOriginSizes(fresh, sourcingCost.originSizes) : null;");
    expect(MI).toContain("if (sizeVerdict !== null) withStock.set(url, sizeVerdict);");
    expect(MI).not.toContain("if ((withStock.get(url) ?? null) === null) withStock.set(url,");
    expect(MI).toContain("const reevaluated = evaluateSourcing(withStock, sizesFromStock);");
    expect(MI.match(/soldOutForOriginSizes\(/g)).toHaveLength(1);
    expect(MI).not.toMatch(/soldOutFromShopifyStock\(/);
    expect(MI).not.toMatch(/overseasSoldOutByUrl\.set\([^)]*stock/i);
    // S17 — probe 는 여전히 원가 평가가 있을 때만(바깥 `if (sourcingCost) {` 블록 안) 돈다
    const gate = MI.indexOf("if (sourcingCost) {\n    for (const r of overseasEvidence)");
    expect(gate).toBeGreaterThan(-1);
    expect(MI.indexOf("if (options?.overseasStockProbe) {", gate)).toBeGreaterThan(gate);
  });

  it("probe 를 넘기는 곳은 POST /check 하나 — GET 재진입·QA 는 네트워크 0", () => {
    const route = (p: string) => strip(readFileSync(join(__dirname, "../..", p), "utf8"));
    expect(route("check/route.ts")).toContain("{ overseasStockProbe: (url, sizes, observedAt) => fetchShopifyJsStock(url, sizes, observedAt), savedStockRecords }");
    expect(route("[snapshotId]/route.ts")).not.toContain("overseasStockProbe");
    expect(strip(readFileSync(join(__dirname, "../../../qa/evidence/route.ts"), "utf8"))).not.toContain("overseasStockProbe");
  });

  it("Identity · 국내 가격 · 후보 수집 · 국내 등록부 경로는 재고 확인 모듈을 읽지 않는다", () => {
    const files = [
      "packages/crawler/src/comparison-search/cross-seller.ts",
      "packages/crawler/src/comparison-search/match.ts",
      "packages/crawler/src/comparison-search/product-url-facts.ts",
      "packages/pricing/src/price-history.ts",
      "apps/admin/src/app/api/price-history/_lib/run-domestic-price-check.ts",
    ];
    for (const f of files) {
      const s = readFileSync(join(ROOT, f), "utf8");
      expect(s, f).not.toMatch(/shopify-js-stock|overseas-stock-probe|stockEvidence/);
    }
  });
});
