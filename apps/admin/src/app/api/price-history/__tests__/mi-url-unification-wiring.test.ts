import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDomesticSourceEligibility, type DomesticSourceRegistryRow } from "../../domestic-price-sources/_lib/domestic-price-source";
import { classifyOriginSourcing } from "../_lib/origin-sourcing";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * MI-URL-INPUT-UNIFICATION ④ → 🔵 P1-A E-1(CPO 결정 2026-12-20) — **국내/해외 소싱 판별과 그 배선.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 원래 계약은 「등록부에 있으면 국내」였고 Bobo Choses 를 그 예로 잠갔다. CPO 가 그 규칙을 바꿨다 —
 *    **등록부 존재만으로 국내 소싱을 확정하지 않는다.** 실측: `bobochoses.com` 원상품 170개가 국내로 분류돼
 *    해외 원가·재고·물류비 축이 통째로 생략됐다(원가 관측은 판매처 국가 ES · 통화 EUR).
 * 🟢 유지되는 계약 — ⒜ 통화로 판별하지 않는다 ⒝ 모르는 호스트를 국내로 열지 않는다
 *    ⒞ 판별은 한 번 ⒟ 국내면 해외물류비·수입부담을 만들지 않는다.
 */

/** 운영 등록부의 실제 속성(2026-12-20 DB 실측 · 일부). */
const ROWS: DomesticSourceRegistryRow[] = [
  { id: "s1", domain: "looxloo.com", seller_type: "DOMESTIC", source_type: "RETAILER", enabled: true },
  { id: "s2", domain: "bobochoses.com", seller_type: "GLOBAL", source_type: "GLOBAL", enabled: false },
  { id: "s3", domain: "rulii.co.kr", seller_type: "DOMESTIC", source_type: "RETAILER", enabled: true },
  { id: "s4", domain: "coupang.com", seller_type: "DOMESTIC", source_type: "MARKETPLACE", enabled: true },
  { id: "s5", domain: "musinsa.com", seller_type: "DOMESTIC", source_type: "MARKETPLACE", enabled: true },
  { id: "s6", domain: "donokids.com", seller_type: "DOMESTIC", source_type: null, enabled: true },
];
const REG = buildDomesticSourceEligibility(ROWS, true);
const cls = (url: string, countries: (string | null)[] = []) =>
  classifyOriginSourcing({ sourceUrl: url, originCountries: countries, registry: REG });

describe("🔵 E-1 — 원상품 판매처의 «실제 국가» 가 먼저다", () => {
  it("🔴 Bobo Choses(ES 판매처)는 원화 시장 경로여도 «해외» 다 — 등록부에 있어도", () => {
    expect(cls("https://bobochoses.com/en-kr/products/x", ["ES", "ES"])).toMatchObject({ sourcing: "OVERSEAS", basis: "ORIGIN_COUNTRY" });
    expect(cls("https://bobochoses.com/products/x", ["ES"]).sourcing).toBe("OVERSEAS");
  });

  it("판매처 국가가 KR 이면 국내다(등록부와 무관)", () => {
    expect(cls("https://example.com/p/1", ["KR"])).toMatchObject({ sourcing: "DOMESTIC", basis: "ORIGIN_COUNTRY" });
  });

  it("🔴 국가 근거가 섞이면 «미확인» 이다 — 어느 쪽으로도 강제하지 않는다", () => {
    expect(cls("https://bobochoses.com/p", ["KR", "ES"])).toMatchObject({ sourcing: "UNKNOWN", basis: "ORIGIN_COUNTRY_MIXED" });
  });

  it("빈 문자열·null 국가는 근거가 아니다", () => {
    expect(cls("https://www.coupang.com/vp/products/1", ["", null]).basis).toBe("REGISTRY_DOMESTIC_SELLER");
  });
});

describe("🔵 E-1 — 국가 근거가 없으면 등록부의 «판매처 국가 속성» 만 본다", () => {
  it("🔴 등록부에 있어도 GLOBAL 판매처는 국내로 강제하지 않는다 — «미확인»", () => {
    expect(cls("https://bobochoses.com/en-de/products/x")).toMatchObject({ sourcing: "UNKNOWN", basis: "REGISTRY_SELLER_NOT_DOMESTIC" });
  });

  it("DOMESTIC 으로 선언된 국내 판매처는 국내다", () => {
    expect(cls("https://www.coupang.com/vp/products/9765875397").sourcing).toBe("DOMESTIC");
    expect(cls("https://rulii.co.kr/product/123").sourcing).toBe("DOMESTIC");
    expect(cls("https://www.donokids.com/shop/1").sourcing).toBe("DOMESTIC");
  });

  it("www. 가 있어도 같고, 서브도메인도 같은 판매처다", () => {
    expect(cls("https://www.musinsa.com/goods/1").sourcing).toBe("DOMESTIC");
    expect(cls("https://shop.looxloo.com/p/1").sourcing).toBe("DOMESTIC");
  });

  it("🔴 비슷한 이름에 속지 않는다 — 접미사 경계만 인정한다", () => {
    expect(cls("https://notlooxloo.com/p/1").sourcing).toBe("OVERSEAS");
    expect(cls("https://looxloo.com.evil.example/p/1").sourcing).toBe("OVERSEAS");
  });

  it("🔴 등록부에 없는 호스트는 «해외» 다 — 모르는 쪽을 국내로 열지 않는다(기존 기본값)", () => {
    expect(cls("https://www.tennis-warehouse.com/x/descpageMASGT-STMMLS.html")).toMatchObject({ sourcing: "OVERSEAS", basis: "NOT_REGISTERED" });
    expect(cls("https://example.co.kr/p/1").sourcing).toBe("OVERSEAS");
  });

  it("URL 을 읽을 수 없으면 해외(기존 동작) · 등록부를 못 읽어도 국내로 열지 않는다", () => {
    expect(cls("not a url").basis).toBe("INVALID_URL");
    expect(cls("").sourcing).toBe("OVERSEAS");
    const down = classifyOriginSourcing({ sourceUrl: "https://www.coupang.com/vp/1", originCountries: [], registry: buildDomesticSourceEligibility([], false) });
    expect(down).toMatchObject({ sourcing: "OVERSEAS", basis: "REGISTRY_UNAVAILABLE" });
  });
});

describe("🔴 배선 — MI 가 그 사실을 어디에 쓰는가", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
  const mi = () => strip(readFileSync(join(__dirname, "..", "_lib", "market-intelligence.ts"), "utf8"));

  it("해외물류비 사다리에 그 사실을 넘긴다", () => {
    expect(mi()).toContain("overseasInbound: !domesticSourced");
  });

  it("🔴 국내 판정은 «DOMESTIC» 하나뿐이다 — 미확인을 국내로 읽지 않는다", () => {
    expect(mi()).toMatch(/const domesticSourced = originSourcing\.sourcing === "DOMESTIC";/);
  });

  it("🔴 미확인이면 기본 물류비를 대지 않는다 — 판매자 입력이 없으면 null(UNKNOWN)", () => {
    expect(mi()).toMatch(/originSourcingUnknown\s*\n?\s*\?\s*null/);
  });

  it("🔴 국내면 구매자 수입부담을 «만들지 않는다» — 없는 세금을 말하지 않는다", () => {
    expect(mi()).toContain("cost != null && !domesticSourced");
  });

  it("🔴 국내면 국제배송비 «금액» 을 비운다 — ₩0 을 성분으로 내보내지 않는다", () => {
    const code = mi();
    expect(code).toContain("shippingNotApplicable");
    expect(code).toMatch(/shippingNotApplicable\s*\n?\s*\?\s*\{\s*value:\s*null/);
  });

  it("🔴 판별은 «한 번» 만 한다 · 원상품 판매처 국가를 근거로 넘긴다", () => {
    const code = mi();
    expect(code.match(/classifyOriginSourcing\(/g) ?? []).toHaveLength(1);
    expect(code).toContain("originCountries: originRecords.map((r) => r.marketCountry)");
    expect(code).not.toContain("isDomesticSourcedProduct");
  });

  it("🔴 판별 함수가 통화·가격을 읽지 않는다", () => {
    const src = strip(readFileSync(join(__dirname, "..", "_lib", "origin-sourcing.ts"), "utf8"));
    /** 🔴 import 경로(`domestic-price-source`)는 제외하고 «판정 본문» 만 본다. */
    const fn = src.slice(src.indexOf("export function classifyOriginSourcing"));
    expect(fn).not.toMatch(/currency/i);
    expect(fn).not.toContain("KRW");
    expect(fn).not.toMatch(/price/);
  });
});
