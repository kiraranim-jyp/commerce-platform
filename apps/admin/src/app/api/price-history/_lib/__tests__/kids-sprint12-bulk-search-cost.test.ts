import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCompositeDiscoveryQuery } from "@commerce/crawler/src/discovery-core/query-planner";
import { lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";
import {
  BULK_RECHECK_INVOCATION,
  isPaidWebSearchAllowed,
  resolveSearchSkipReason,
} from "../check-invocation";

/**
 * 🔵 KIDS MI SPRINT 12 — `/today` 일괄 확인의 유료 Apify 웹 검색 차단(CPO 결정 2026-12-17).
 * 🔴 차단은 일괄 확인 «하나» 다 — 다른 호출자는 태그를 보내지 않으므로 검색이 그대로 돈다.
 */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const APP = join(__dirname, "../../../..");
const read = (p: string) => strip(readFileSync(join(APP, p), "utf8").replace(/\r\n/g, "\n"));
const ROUTE = read("api/price-history/check/route.ts");
const TODAY = read("today/page.tsx");
const PIPELINE = read("pipeline/page.tsx");
const PANEL = read("pipeline/commerce/DomesticPriceIntelligencePanel.tsx");
const RUNNER = read("api/price-history/_lib/run-domestic-price-check.ts");

describe("SPRINT 12 — 일괄 확인 유료 검색 차단", () => {
  it("술어 — 일괄 태그만 끄고 나머지(태그 없음 · 모르는 값)는 기존대로 켠다", () => {
    expect(isPaidWebSearchAllowed(BULK_RECHECK_INVOCATION)).toBe(false);
    for (const v of [undefined, null, "", "MANUAL", "bulk_recheck", 1, {}]) expect(isPaidWebSearchAllowed(v)).toBe(true);
  });

  it("/today 일괄 확인은 매 요청에 일괄 태그를 보낸다(그 외 body 모양 0)", () => {
    expect(TODAY).toContain("body: JSON.stringify({ snapshotId, invocation: BULK_RECHECK_INVOCATION })");
    expect(TODAY).not.toContain("body: JSON.stringify({ snapshotId }),");
  });

  it("개별 분석 자동 1회 · 「지금 확인」 경로는 태그를 보내지 않는다 ⟹ 검색 유지", () => {
    for (const [name, code] of [["pipeline/page.tsx", PIPELINE], ["DomesticPriceIntelligencePanel.tsx", PANEL]] as const) {
      expect(code, name).not.toContain("invocation");
      expect(code, name).not.toContain("BULK_RECHECK");
      expect(code, name).toContain('fetch("/api/price-history/check"');
    }
  });

  it("route — 태그를 술어로 읽어 그 값 하나로만 웹 검색을 켠다", () => {
    expect(ROUTE).toContain("const paidWebSearchAllowed = isPaidWebSearchAllowed(body?.invocation);");
    expect(ROUTE).toContain("webSearch: paidWebSearchAllowed,");
    expect(ROUTE).not.toContain("webSearch: true");
    /** 🔴 등록부·국내 목록 탐색은 그 술어와 무관하게 켜져 있다(일괄 확인에서도 유지). */
    expect(ROUTE).toContain("domesticListingHop: true,");
    expect(ROUTE.split("paidWebSearchAllowed").length - 1).toBe(3); // 선언 · webSearch · skipReason
  });

  it("runner — 유료 검색 호출부는 `input.webSearch` 가드 안 하나뿐 · 해외 등록부는 그 가드 밖", () => {
    expect(RUNNER.split("collectWebSearchUrls(").length - 1).toBe(1);
    const guard = RUNNER.indexOf("if (input.webSearch) {");
    expect(guard).toBeGreaterThan(0);
    expect(RUNNER.indexOf("collectWebSearchUrls(")).toBeGreaterThan(guard);
    expect(RUNNER.indexOf("collectOverseasAutoPool(")).toBeLessThan(guard);
  });
});

describe("SPRINT 12 — 검색 생략 사유 기록(새 기록부터)", () => {
  it("일괄 차단이 우선 · 내부 NO_MODEL_CODE 는 실제 조건 이름으로 저장", () => {
    expect(resolveSearchSkipReason({ paidWebSearchAllowed: false, poolSkipped: null })).toBe("DISABLED_FOR_BULK_RECHECK");
    expect(resolveSearchSkipReason({ paidWebSearchAllowed: false, poolSkipped: "NOT_CONFIGURED" })).toBe("DISABLED_FOR_BULK_RECHECK");
    expect(resolveSearchSkipReason({ paidWebSearchAllowed: true, poolSkipped: "NO_MODEL_CODE" })).toBe("NO_QUERY_MATERIAL");
    expect(resolveSearchSkipReason({ paidWebSearchAllowed: true, poolSkipped: "NOT_CONFIGURED" })).toBe("NOT_CONFIGURED");
    expect(resolveSearchSkipReason({ paidWebSearchAllowed: true, poolSkipped: null })).toBeNull();
  });

  it("route 가 그 사유를 searchRun 에 싣는다 · 기존 search 칸은 그대로", () => {
    expect(ROUTE).toContain("searchSkipReason: resolveSearchSkipReason({");
    for (const k of ["query: m.query", "searches: m.searches", "organic: m.organicResults", "failed: m.failed"]) expect(ROUTE).toContain(k);
  });

  it("NO_QUERY_MATERIAL 의 실제 조건 — 품번만 없으면 질의는 만들어진다", () => {
    expect(buildCompositeDiscoveryQuery({ brand: "Bobo Choses", productCode: null } as never).text).not.toBeNull();
    expect(buildCompositeDiscoveryQuery({ brand: null, productCode: null } as never).text).toBeNull();
  });
});

describe("SPRINT 12 — 국내 검색어 한글 별칭(조사 · 운영 질의 변경 0)", () => {
  it("별칭 표에는 있다 · 운영 질의에는 쓰이지 않는다(현재 동작 고정 — 바꾸면 이 단언이 뒤집힌다)", () => {
    expect(lookupBrandAlias("Bobo Choses")).toBe("보보쇼즈");
    const q = buildCompositeDiscoveryQuery({ brand: "Bobo Choses", productCode: "B226AC009" } as never).text ?? "";
    expect(q).toContain('"Bobo Choses"');
    expect(q).not.toContain("보보쇼즈");
  });
});
