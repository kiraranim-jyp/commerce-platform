import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { priceTierWithVerifiedSame } from "../run-domestic-price-check";
import { reviewKey } from "../candidate-review";
import { computePriceRecommendation } from "@commerce/pricing";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-150 — **tier 승격 · CASE 효력 «함수 수준» 실측**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **운영 코드를 바꾸지 않는다** · DB 접근 0 · HTTP 0 · 운영 owner 를 **직접 부른다**.
 * 🔴🔴 **이것은 「운영 E2E」가 아니다** — 실제 사람 판정 쓰기가 승인 전이라
 *    「사람이 누른 뒤 다음 분석에서 CASE 가 바뀌었다」는 **실측하지 않았다**.
 *    여기서 증명하는 것은 **사슬의 각 칸이 그 입력에 그렇게 반응한다** 는 것까지다.
 */
const SRC = (p: string) => readFileSync(join(process.cwd(), p), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

const URL_KR = "https://donokids.com/goods/view?no=1";

describe("WU-150 F — 사람 SAME 이 가격 자격을 EXACT 로 올린다 (운영 owner)", () => {
  it("F-1 🔴 자격 집합이 비면 **기존 등급 그대로** 다", () => {
    expect(priceTierWithVerifiedSame({ url: URL_KR, autoTier: "COMPARISON" })).toBe("COMPARISON");
    expect(priceTierWithVerifiedSame({ url: URL_KR, autoTier: "COMPARISON", verifiedSameUrlKeys: [] })).toBe(
      "COMPARISON",
    );
  });

  it("F-2 🟢 그 URL 이 자격 집합에 있으면 **EXACT** 가 된다", () => {
    expect(
      priceTierWithVerifiedSame({
        url: URL_KR,
        autoTier: "COMPARISON",
        verifiedSameUrlKeys: [reviewKey(URL_KR)],
      }),
    ).toBe("EXACT");
  });

  it("F-3 🔴 **다른 URL** 의 자격으로는 올라가지 않는다(효력 범위)", () => {
    expect(
      priceTierWithVerifiedSame({
        url: URL_KR,
        autoTier: "COMPARISON",
        verifiedSameUrlKeys: [reviewKey("https://miniboutique.co.kr/product/detail?id=9")],
      }),
    ).toBe("COMPARISON");
  });
});

describe("WU-150 G — 공급·배선 (소스 앵커)", () => {
  const CR = SRC("src/app/api/price-history/_lib/candidate-review.ts");
  const RT = SRC("src/app/api/price-history/check/route.ts");
  const RD = SRC("src/app/api/price-history/_lib/run-domestic-price-check.ts");
  const MI = SRC("src/app/api/price-history/_lib/market-intelligence.ts");

  it("G-1 🟢 자격 리더는 **스냅샷 한정** + `SAME` 만 본다 — market·source 필터가 없다", () => {
    const at = CR.indexOf("export async function listSnapshotVerifiedSameKeys");
    expect(at).toBeGreaterThan(0);
    const body = CR.slice(at, at + 1600);
    expect(body).toContain("snapshot_id");
    expect(body).toContain("SAME");
    /** 🔴 국내를 배제하는 축이 **없다** — 있으면 이 단언이 깨진다. */
    expect(body).not.toMatch(/\bmarket\b/);
    expect(body).not.toMatch(/\bsource\b/);
  });

  it("G-2 🟢 그 키가 `/check` 에서 운영 실행기로 넘어간다", () => {
    expect(RT).toContain("listSnapshotVerifiedSameKeys");
    expect(RT).toMatch(/verifiedSameUrlKeys\s*:/);
  });

  it("G-3 🟢 승격 호출이 **transient 분기 안** 에 있다(국내 41건이 그 경로다)", () => {
    const gate = RD.indexOf("if (isTransientShopId(result.shopId))");
    const call = RD.indexOf("priceTierWithVerifiedSame({", gate);
    const cont = RD.indexOf("\n      continue;", gate);
    expect(gate).toBeGreaterThan(0);
    expect(call).toBeGreaterThan(gate);
    /** 🔴 호출이 그 분기의 `continue` **앞** 이어야 한다 — 뒤면 등록부 전용이 된다. */
    expect(call).toBeLessThan(cont);
  });

  /**
   * 🔵 MI-SELLER-VERDICT-TO-PRICE-01(CPO 2026-12-27 작업지시 「판정 저장·재조회 간 불일치 수정」) — WU-153 F4 를 닫는다.
   *    전: 복원 경로는 저장 등급 그대로 ⟹ 같은 스냅샷이 재진입에서만 CASE D 로 내려갔다(POST 와 불일치).
   *    지금: 복원 경로도 **같은 owner**(priceTierWithVerifiedSame)를 부르고, 자격은 **이 스냅샷 행의 사람 SAME** 뿐이다.
   */
  it("G-4 🔵 복원 경로는 POST 와 같은 owner 로만 승격한다 — 이 스냅샷 행의 사람 SAME 하나가 입력이다", () => {
    const at = MI.indexOf("function savedCandidateRowsToEvidence");
    expect(at).toBeGreaterThan(0);
    const body = MI.slice(at, at + 1600);
    expect(body).toContain("priceTierWithVerifiedSame(");
    expect(body).toMatch(/autoTier:\s*r\.priceTier/);
    expect(body.replace(/\s+/g, " ")).toContain(
      "verifiedSameUrlKeys: r.ceoConfirmedSame === true ? [reviewKey(r.discoveredUrl)] : []",
    );
    /** 🔴 상품코드 단위(재사용 SAME) 집합을 가격 자격으로 넘기지 않는다(CORE-2AA 스냅샷 한정). */
    expect(body).not.toContain("sameKeys");
  });

  it("G-5 🟢 EXACT 는 `exactShopRecords` 로, 그것이 `domesticBasis` 가 된다", () => {
    expect(MI).toMatch(/priceTier === "EXACT"/);
    expect(MI).toContain("exactShopRecords");
    expect(MI).toMatch(/domesticBasis\s*:\s*domesticMarketSplit\.basis/);
  });
});

describe("WU-150 H — CASE 는 `domesticBasis` 에서 갈린다 (운영 owner)", () => {
  const base = {
    totalCostKrw: 50_000,
    domesticLowestPriceKrw: 88_000,
    domesticAveragePriceKrw: 88_000,
    minimumMarginPercent: 10,
    targetMarginPercent: 30,
  };

  it("H-1 🔴 `COMPARISON` 이면 **CASE D** 다(지금 국내 40행이 그 상태다)", () => {
    expect(computePriceRecommendation({ ...base, domesticBasis: "COMPARISON" }).marketCase).toBe("D");
  });

  it("H-2 🟢 `EXACT` 가 되면 **D 를 벗어난다**", () => {
    const r = computePriceRecommendation({ ...base, domesticBasis: "EXACT" });
    expect(r.marketCase).not.toBe("D");
    /** 🟢 그리고 추천가가 **생긴다**(D 에서는 null 이었다). */
    expect(r.recommendedPrice).not.toBeNull();
  });

  it("H-3 🔴 가격이 없으면 `EXACT` 라도 **D** 다 — 등급만으로 바뀌지 않는다", () => {
    expect(
      computePriceRecommendation({ ...base, domesticBasis: "EXACT", domesticLowestPriceKrw: null }).marketCase,
    ).toBe("D");
  });
});
