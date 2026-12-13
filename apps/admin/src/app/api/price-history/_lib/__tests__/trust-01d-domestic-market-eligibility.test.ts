/**
 * 🔵🔵 TRUST-01D — 국내 시장가 집계의 «판매처 자격» 계약(CPO 결정 A·B · 2026-12-13).
 *
 * 국내 시장가 = 국내 판매처의 실제 판매가격. 등록부가 GLOBAL(seller_type 또는 source_type)이거나
 * enabled=false 인 판매처의 가격은 국내 시장가 후보가 아니다. 관측·원가·Identity·aggregation_basis 는 그대로다.
 *
 * 🔴 테스트가 필터를 «복제» 하지 않는다 — 운영 술어를 그대로 부르고, 집계 배선은 운영 소스(주석 제거)로 잠근다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computePriceRecommendation, computeSellability } from "@commerce/pricing";
import {
  buildDomesticSourceEligibility,
  isDomesticMarketEligibleSource,
  judgeDomesticMarketEligibility,
  judgeLinkSourceDomesticMarketEligibility,
  judgeTransientDomainDomesticMarketEligibility,
} from "../../../domestic-price-sources/_lib/domestic-price-source";

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
const INTEL = strip(readFileSync(path.resolve(__dirname, "../market-intelligence.ts"), "utf8"));
const SOURCE = strip(readFileSync(path.resolve(__dirname, "../../../domestic-price-sources/_lib/domestic-price-source.ts"), "utf8"));

const DOMESTIC = { seller_type: "DOMESTIC", source_type: "RETAILER", enabled: true };

describe("TRUST-01D A — 판매처 자격 술어(운영 함수)", () => {
  it("① seller_type=GLOBAL 이면 제외", () => {
    expect(isDomesticMarketEligibleSource({ ...DOMESTIC, seller_type: "GLOBAL" })).toBe(false);
  });
  it("② source_type=GLOBAL 이면 제외", () => {
    expect(isDomesticMarketEligibleSource({ ...DOMESTIC, source_type: "GLOBAL" })).toBe(false);
  });
  it("③ 두 칸 중 하나만 GLOBAL 이어도 제외 · 둘 다 GLOBAL 도 제외", () => {
    expect(isDomesticMarketEligibleSource({ seller_type: "GLOBAL", source_type: "RETAILER", enabled: true })).toBe(false);
    expect(isDomesticMarketEligibleSource({ seller_type: "DOMESTIC", source_type: "GLOBAL", enabled: true })).toBe(false);
    expect(isDomesticMarketEligibleSource({ seller_type: "GLOBAL", source_type: "GLOBAL", enabled: true })).toBe(false);
  });
  it("④ enabled=false 면 제외", () => {
    expect(isDomesticMarketEligibleSource({ ...DOMESTIC, enabled: false })).toBe(false);
  });
  it("⑤ GLOBAL·비활성이 겹쳐도 판매처 하나는 한 번만 제외된다(행 하나 · 자격 하나)", () => {
    const e = buildDomesticSourceEligibility([{ id: "bobo", domain: "bobochoses.com", seller_type: "GLOBAL", source_type: "GLOBAL", enabled: false }]);
    expect(e.byId.size).toBe(1);
    expect(judgeLinkSourceDomesticMarketEligibility(e, "bobo")).toBe("GLOBAL");
  });
  it("⑥ DOMESTIC + RETAILER + enabled 는 유지 · source_type null 도 유지(donokids 실측)", () => {
    expect(isDomesticMarketEligibleSource(DOMESTIC)).toBe(true);
    expect(isDomesticMarketEligibleSource({ seller_type: "DOMESTIC", source_type: null, enabled: true })).toBe(true);
    expect(isDomesticMarketEligibleSource({ seller_type: "DOMESTIC", source_type: "MARKETPLACE", enabled: true })).toBe(true);
  });
  it("⑪ 등록부 연결 누락·조회 실패면 국내 판매처로 승격하지 않는다 — 두 상태는 구분된다", () => {
    expect(isDomesticMarketEligibleSource(null)).toBe(false);
    const empty = buildDomesticSourceEligibility([]);
    expect(judgeLinkSourceDomesticMarketEligibility(empty, "any-source-id")).toBe("NOT_REGISTERED");
    expect(judgeLinkSourceDomesticMarketEligibility(empty, null)).toBe("NOT_REGISTERED");
    const failed = buildDomesticSourceEligibility([{ id: "ff", domain: "foretforet.com", ...DOMESTIC }], false);
    expect(judgeLinkSourceDomesticMarketEligibility(failed, "ff")).toBe("REGISTRY_UNAVAILABLE");
    expect(judgeTransientDomainDomesticMarketEligibility(failed, "foretforet.com")).toBe("REGISTRY_UNAVAILABLE");
  });
  it("일시 후보 — R1: 영속 링크와 같은 판정 · 🔴 등록부 밖 도메인도 제외한다(fail-closed)", () => {
    const e = buildDomesticSourceEligibility([
      { id: "bobo", domain: "bobochoses.com", seller_type: "GLOBAL", source_type: "GLOBAL", enabled: false },
      { id: "ff", domain: "foretforet.com", ...DOMESTIC },
    ]);
    expect(judgeTransientDomainDomesticMarketEligibility(e, "bobochoses.com")).toBe("GLOBAL");
    expect(judgeTransientDomainDomesticMarketEligibility(e, "www.BoboChoses.com ")).toBe("GLOBAL");
    expect(judgeTransientDomainDomesticMarketEligibility(e, "foretforet.com")).toBe("ELIGIBLE");
    expect(judgeTransientDomainDomesticMarketEligibility(e, "vividvia.com")).toBe("NOT_REGISTERED");
    expect(judgeTransientDomainDomesticMarketEligibility(e, "")).toBe("NOT_REGISTERED");
    /** 두 경로가 같은 행에 같은 답을 낸다. */
    for (const id of ["bobo", "ff"]) {
      const row = e.byId.get(id)!;
      expect(judgeLinkSourceDomesticMarketEligibility(e, id)).toBe(judgeTransientDomainDomesticMarketEligibility(e, row.domain));
      expect(judgeLinkSourceDomesticMarketEligibility(e, id)).toBe(judgeDomesticMarketEligibility(e, [row]));
    }
  });
});

describe("TRUST-01D B — 운영 집계 배선(주석 제거 소스)", () => {
  it("자격 표는 등록부 로더 하나에서 읽는다", () => {
    expect(INTEL).toContain("const domesticSourceEligibility = await loadDomesticSourceEligibility();");
  });
  it("영속 링크 — 자격 검사가 식별 근거(D1) 검사보다 «앞» 에서 끊는다", () => {
    const loop = INTEL.slice(INTEL.indexOf("for (const record of domesticShopHistory)"));
    const elig = loop.indexOf("judgeLinkSourceDomesticMarketEligibility(domesticSourceEligibility, record.sourceRefId)");
    const d1 = loop.indexOf("qualifiesForDomesticPriceAggregation(linkBasis)");
    expect(elig).toBeGreaterThan(0);
    expect(d1).toBeGreaterThan(elig);
    expect(loop.slice(elig, d1)).toContain('if (linkEligibility !== "ELIGIBLE")');
    expect(loop.slice(elig, d1)).toMatch(/\+ 1;\s*continue;/);
  });
  it("일시 후보 — 국내 축(market=KR) 적재 직전에만 검사한다", () => {
    const krGate = INTEL.indexOf('if (e.market !== "KR")');
    const elig = INTEL.indexOf("judgeTransientDomainDomesticMarketEligibility(domesticSourceEligibility, e.domain)");
    const d1 = INTEL.indexOf("qualifiesForDomesticPriceAggregation(e.domesticAggregationBasis)");
    expect(krGate).toBeGreaterThan(0);
    expect(elig).toBeGreaterThan(krGate);
    expect(d1).toBeGreaterThan(elig);
  });
  it("⑦ 해외·원가 경로는 자격 필터를 쓰지 않는다 — 술어 등장은 국내 두 자리뿐", () => {
    expect(INTEL.split("judgeLinkSourceDomesticMarketEligibility(").length - 1).toBe(1);
    expect(INTEL.split("judgeTransientDomainDomesticMarketEligibility(").length - 1).toBe(1);
    /** 🔴 R1 — 두 경로 모두 «ELIGIBLE 만 통과» 다(한쪽만 fail-open 이면 FAIL). */
    expect(INTEL).toContain('if (linkEligibility !== "ELIGIBLE")');
    expect(INTEL).toContain('if (transientEligibility !== "ELIGIBLE")');
    /** 🔴 R1 — 두 경로의 판정 함수가 «같은» 하나를 부른다. */
    expect(SOURCE.split("judgeDomesticMarketEligibility(eligibility,").length - 1).toBe(2);
    const origin = INTEL.slice(INTEL.indexOf("const originCostUnverified"), INTEL.indexOf("const domesticLinks = await"));
    expect(origin).not.toMatch(/Eligib/);
    const overseasBranch = INTEL.slice(INTEL.indexOf('if (e.market !== "KR")'), INTEL.indexOf("judgeTransientDomainDomesticMarketEligibility("));
    expect(overseasBranch).toContain("continue;");
  });
  it("⑫ 자격 로더는 읽기만 한다(관측·링크·등록부 쓰기 0)", () => {
    const loader = SOURCE.slice(SOURCE.indexOf("export async function loadDomesticSourceEligibility"));
    const body = loader.slice(0, loader.indexOf("\n}") + 2);
    expect(body).toContain('.select("id, domain, seller_type, source_type, enabled")');
    expect(body).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
});

describe("TRUST-01D C — 국내 시장가가 없을 때의 상태(운영 함수)", () => {
  it("⑧ 국내 시장가가 없으면 시장가 기반 권장가는 null(CASE D)", () => {
    const r = computePriceRecommendation({
      totalCostKrw: 118868, minimumMarginPercent: 10, targetMarginPercent: 30,
      domesticBasis: "NONE", domesticLowestPriceKrw: null, brandMedianPriceKrw: null,
    } as never);
    expect(r.marketCase).toBe("D");
    expect(r.recommendedPrice).toBeNull();
    expect(r.referencePriceKrw).toBeNull();
  });
  it("⑨ 「국내 시장가 없음」과 「원가 미확인」은 서로 다른 상태다", () => {
    const noCost = computeSellability({ costPriceKrw: null, domestic: { matched: false, averagePriceKrw: null } });
    const noMarket = computeSellability({ costPriceKrw: 118868, domestic: { matched: false, averagePriceKrw: null } });
    expect(noCost.level).toBe("UNKNOWN");
    expect(noMarket.level).toBe("YELLOW");
    expect(noCost.title).not.toBe(noMarket.title);
  });
});
