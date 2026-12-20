import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ExtractedProductData } from "@commerce/crawler";
import { universalExtract } from "@commerce/crawler";
import { isOriginalPriceUsable } from "@commerce/shared";
import { buildCanonicalProduct } from "../canonical-product";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 VALID-ZERO-PRICE-01(CPO 승인 2026-12-21) — 「가격을 읽었는데 0원」을 만들지 않는다.
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 운영 DB 에 priceValidity=VALID · price={amount:0,currency:""} · 출처 신뢰도 0.9(json-ld)
 * 스냅샷이 7건 있었다. 원인은 universal-extractor 가 원화(KRW) 가격을 「해외 원본가가
 * 아니다」로 보고 **가격만** 버리고 VALID 표시와 출처 기록을 남긴 것이고, 저장 단계
 * (canonical-product)가 빈 가격을 {0, ""} 로 채웠다. 현재 코드로 국내몰 4곳에서
 * 그대로 재현됐다(foretforet · donokids · kurate · fruitsfamily).
 */

const BASE: ExtractedProductData = {
  title: "테스트 상품",
  brand: "TestBrand",
  sku: "SKU-1",
  description: "설명",
} as ExtractedProductData;

function build(productData: Partial<ExtractedProductData>, sources: Record<string, "json-ld" | "dom"> = { price: "json-ld", title: "json-ld" }) {
  return buildCanonicalProduct("https://shop.example/p/1", { ...BASE, ...productData } as ExtractedProductData, sources, [], null);
}

describe("① 저장 길목(canonical-product) — 쓸 수 없는 가격은 VALID 가 될 수 없다", () => {
  it("운영 7건의 상류 모양(가격 없음 · VALID · 출처 json-ld) → MISSING · 신뢰도 0", () => {
    const cp = build({ price: undefined, priceValidity: "VALID" });
    expect(cp.priceValidity).toBe("MISSING");
    expect(cp.price.confidence).toBe(0);
    expect(cp.price.value).toEqual({ amount: 0, currency: "" });
    expect(isOriginalPriceUsable(cp)).toBe(false);
  });

  it.each([
    ["금액 0 · 통화 있음", { amount: 0, currency: "EUR" }],
    ["금액 양수 · 통화 빈칸", { amount: 30, currency: "" }],
    ["금액 음수", { amount: -5, currency: "EUR" }],
  ])("%s · VALID 라고 와도 → MISSING · 신뢰도 0", (_l, price) => {
    const cp = build({ price, priceValidity: "VALID" });
    expect(cp.priceValidity).toBe("MISSING");
    expect(cp.price.confidence).toBe(0);
  });

  it("상류가 INVALID 를 말했으면 그 이유를 지우지 않는다", () => {
    const cp = build({ price: undefined, priceValidity: "INVALID", priceRawText: "가격 문의" });
    expect(cp.priceValidity).toBe("INVALID");
    expect(cp.price.confidence).toBe(0);
  });

  it("정상 가격은 그대로 — VALID · 출처 신뢰도 0.9 (회귀)", () => {
    const cp = build({ price: { amount: 28, currency: "EUR" }, priceValidity: "VALID" });
    expect(cp.priceValidity).toBe("VALID");
    expect(cp.price.value).toEqual({ amount: 28, currency: "EUR" });
    expect(cp.price.confidence).toBe(0.9);
    expect(isOriginalPriceUsable(cp)).toBe(true);
  });

  it("priceValidity 가 없던 정상 가격도 VALID (회귀)", () => {
    const cp = build({ price: { amount: 28, currency: "EUR" }, priceValidity: undefined });
    expect(cp.priceValidity).toBe("VALID");
  });
});

describe("② 원인 자리(universal-extractor) — 가격을 버리면 표시와 출처도 같이 버린다", () => {
  const src = readFileSync(resolve(__dirname, "../../../../../../../packages/crawler/src/universal-extractor.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const at = src.indexOf("productData.price = undefined;");
  const block = src.slice(at, src.indexOf("}", at));

  it("가격을 버리는 자리가 하나 있다", () => {
    expect(at).toBeGreaterThan(-1);
  });
  it("같은 블록에서 priceValidity 를 MISSING 으로 내린다", () => {
    expect(block).toContain('productData.priceValidity = "MISSING";');
  });
  it("같은 블록에서 출처 기록(price)을 지운다", () => {
    expect(block).toContain("delete productDataSources.price;");
  });
});

/**
 * ③ 실제 4개 국내몰 재현 — 운영 route 와 같은 순서(universalExtract → buildCanonicalProduct).
 * 네트워크를 쓰므로 VALID_ZERO_LIVE=1 일 때만 돈다(읽기 전용 GET).
 * 수정 전에는 4곳 모두 「VALID · {0,""} · 신뢰도 0.9」 였다.
 */
const LIVE_URLS = [
  "https://www.foretforet.com/shop/shopdetail.html?branduid=10278273",
  "https://www.donokids.com/shop/shopdetail.html?branduid=3362908",
  "https://kurate.co.kr/products/k-b-24fw-1%EC%B0%A8-b-c-vintage-ranglan-sleeve-sweatshirt",
  "https://fruitsfamily.com/product/5y3ul/%EC%84%B8%EB%A5%B4%EC%A7%80%EC%98%A4%ED%83%80%ED%82%A4%EB%8B%88-%EA%B3%A8%ED%94%84%EC%8A%A4%EC%BB%A4%ED%8A%B8-24ss-%ED%85%8C%EB%8B%88%EC%8A%A4-27%EC%9D%B8%EC%B9%98-66-%EA%B7%B8%EB%A6%B0",
];

describe.skipIf(process.env.VALID_ZERO_LIVE !== "1")("③ 실사이트 4곳 재현(운영 owner 호출)", () => {
  for (const url of LIVE_URLS) {
    it(new URL(url).host, async () => {
      const ex = await universalExtract(url, { debug: true });
      const cp = buildCanonicalProduct(url, ex.productData, ex.productDataSources, [], null);
      console.log("VALID_ZERO_LIVE", JSON.stringify({ host: new URL(url).host, priceValidity: cp.priceValidity, price: cp.price }));
      expect(cp.priceValidity).not.toBe("VALID");
      expect(cp.price.confidence).toBe(0);
      expect(ex.productData.priceValidity).not.toBe("VALID");
      expect(ex.productDataSources.price).toBeUndefined();
    }, 180_000);
  }
});
