/**
 * 🔵 DOMESTIC-SOURCE-SHIPPING-01 (CEO 2027-01-01 · sisun.com 실측)
 * 국내 쇼핑몰 원상품(₩263,200)에 «해외 배송 기본값 ₩12,000» 이 붙고 화면이 「🌎 해외 소싱」이라 말했다.
 * 원인: 원가 관측의 판매 국가(market_country)가 비어 있고 sisun 은 국내 판매처 등록부에 없어 OVERSEAS(NOT_REGISTERED).
 * 수정: 크롤러의 국내몰 판정("KR")을 상품 → 원가 관측 판매 국가로 넘긴다 → 국내 소싱(해외물류비 해당 없음).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { classifyOriginSourcing } from "../origin-sourcing";
import { SellerPriceBoard } from "../../../../pipeline/commerce/SellerPriceBoard";

const ROOT = join(__dirname, "../../../../../../../..");
const src = (rel: string) => readFileSync(join(ROOT, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("판매 국가 KR 이면 국내 소싱으로 판정된다(등록부에 없어도)", () => {
  const registry = { available: true, byDomain: new Map() } as never;
  it("KR → DOMESTIC · 비어 있으면 그대로 OVERSEAS(NOT_REGISTERED)", () => {
    expect(classifyOriginSourcing({ sourceUrl: "https://sisun.com/EBM/shop/view?goods_code=1", originCountries: ["KR"], registry }).sourcing).toBe("DOMESTIC");
    expect(classifyOriginSourcing({ sourceUrl: "https://sisun.com/EBM/shop/view?goods_code=1", originCountries: [null], registry }).basis).toBe("NOT_REGISTERED");
  });
});

describe("배선 — 크롤러 판정 → 상품 → 원가 관측 판매 국가", () => {
  it("크롤러가 국내몰 원화일 때만 KR 을 단다", () => {
    expect(src("packages/crawler/src/universal-extractor.ts")).toContain('if (domesticKoreanSource && got === "KRW") productData.sourceMarketCountry = "KR";');
  });
  it("상품에 실리고 두 가격 확인 경로가 넘긴다", () => {
    expect(src("apps/admin/src/app/api/pipeline/canonical-product.ts")).toContain('productData.sourceMarketCountry === "KR" ? { sourceMarketCountry: "KR" as const } : {}');
    expect(src("apps/admin/src/app/api/price-history/check/route.ts")).toContain("sourceMarketCountry: product.sourceMarketCountry ?? null");
    expect(src("apps/admin/src/app/api/price-history/_lib/origin-only-recheck.ts")).toContain("sourceMarketCountry: product.sourceMarketCountry ?? null");
  });
  it("🔴 probe 가 국가를 주면 probe 가 이기고, 원본 통화가 KRW 로 쓰일 때만 붙는다", () => {
    const s = src("apps/admin/src/app/api/price-history/_lib/run-price-check.ts");
    expect(s).toContain("marketCountry: probe?.shopMeta?.country ?? params.fallbackMarketCountry ?? null");
    expect(s).toContain('!siteDeclaredBaseMarket && input.originalCurrency.toUpperCase() === "KRW" ? (input.sourceMarketCountry ?? null) : null');
  });
});

describe("화면 — 국내 구매처를 「해외 소싱」이라 말하지 않는다", () => {
  const board = { originPick: null, overseasOthers: [], domestic: [], domesticLowestKrw: null } as never;
  const html = (domesticSource: boolean) =>
    renderToStaticMarkup(createElement(SellerPriceBoard, { board, verdictLabel: null, recommendedPriceKrw: null, domesticSource }));
  it("국내몰 → 🇰🇷 국내 구매처 · 해외몰 → 기존 제목", () => {
    expect(html(true)).toContain("🇰🇷 국내 구매처");
    expect(html(true)).not.toContain("해외 소싱");
    expect(html(false)).toContain("🌎 해외 소싱 최저가 추천");
  });
});
