import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProductFacts } from "@commerce/shared";
import { resolveBrandName } from "@commerce/crawler/src/brand-resolver";
import { extractSiteBrandName } from "@commerce/crawler/src/site-brand-name";
import { brandsCompatible } from "@commerce/crawler/src/comparison-search/cross-seller";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 C14-ORIGIN-HTML-RECOVERY-01 — 원본 S6 브랜드 복구 경로의 «조건별» 재현(오프라인 · 운영 코드 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 실제 페이지(bobochoses.co.jp)는 이 세션 네트워크 정책상 닿지 않는다(프록시 403 · 사이트 응답 아님).
 *    그래서 **이미 기록된 실측** 만 쓴다:
 *    - 원본 S6 저장 기록: vendor 「AW26」 → SEASON_CODE 거부 → brand ""(wu-059 fixture)
 *    - 같은 사이트 후보 페이지 실측(MI-034): og:site_name 「BOBO CHOSES Japan official site」 ·
 *      Product JSON-LD brand 「SS26」(시즌 코드)
 *    - 🔴 JSON-LD `Organization.name` 은 **기록이 없다** ⟹ 아래는 그 값에 따른 «조건별» 결과다.
 * 🔴 운영 함수만 부른다(extractSiteBrandName · resolveBrandName · brandsCompatible · judge). 별칭 0.
 */

beforeAll(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("C14 원본 시나리오: 네트워크 0");
  });
});
afterAll(() => vi.unstubAllGlobals());

const OG_SITE_NAME = "BOBO CHOSES Japan official site";
const page = (org: string | null) =>
  `<meta property="og:site_name" content="${OG_SITE_NAME}">` +
  (org === null ? "" : `<script type="application/ld+json">${JSON.stringify({ "@type": "Organization", name: org })}</script>`);

describe("C14 원본 브랜드 — 기존 복구 경로의 조건별 결과", () => {
  it("R-1 페이지 브랜드 칸(vendor·Product.brand)은 시즌 코드라 기존 규칙이 거부한다 — 복구 경로 진입 조건 충족", () => {
    for (const v of ["AW26", "SS26"]) {
      const r = resolveBrandName(v)!;
      expect(r.changed, v).toBe(true);
      expect(r.cleaned, v).toBe("");
      expect(r.ruleApplied, v).toContain("SEASON_CODE");
    }
  });

  it("R-2 🔴 복구 결과는 JSON-LD Organization.name 에 달려 있다 — 기록 없음 ⟹ 미측정", () => {
    const outcome = {
      /** 두 자리가 같으면 — 「official site」만 떼고 「Japan」은 남는다(LOW) */
      orgSameAsOg: extractSiteBrandName(page(OG_SITE_NAME)),
      /** 두 자리가 다르면 — 「모르면 채우지 않는다」 ⟹ null(저장 기록의 빈 브랜드와 같은 모양) */
      orgBrandOnly: extractSiteBrandName(page("Bobo Choses")),
      orgMissing: extractSiteBrandName(page(null)),
    };
    expect(outcome).toEqual({
      orgSameAsOg: { value: "BOBO CHOSES Japan", evidence: "OG_SITE_NAME_AND_JSONLD_ORGANIZATION" },
      orgBrandOnly: null,
      orgMissing: null,
    });
    expect(resolveBrandName(OG_SITE_NAME)).toMatchObject({ cleaned: "BOBO CHOSES Japan", confidence: "LOW", ruleApplied: ["MARKETING_SUFFIX"] });
  });

  it("R-3 복구가 발화해도 C14 는 회복되지 않는다 — 후보 표기 「BOBOCHOSES ボボショーズ」가 불일치로 남는다(별칭 0)", async () => {
    expect(brandsCompatible("Bobo Choses", "BOBO CHOSES Japan")).toBe(true);
    expect(brandsCompatible("BOBO CHOSES Japan", "BOBOCHOSES ボボショーズ")).toBe(false);
    const c14 = ACTIVE_SAME05_PAIRS.find((p) => p.searchId === "S6" && p.id === "C14")!;
    const o = { ...SAME05_ORIGIN_FACTS.get("S6")!, brand: "BOBO CHOSES Japan" } as ProductFacts;
    const r = await judge(o, c14.facts, c14.domain);
    expect({ verdict: r.verdict, blockers: r.blockers, eligibility: r.eligibility }).toEqual({
      verdict: "PRESUMED_SAME",
      blockers: ["BRAND_MISMATCH"],
      eligibility: "EXCLUDED",
    });
  });

  it("R-4 복구값을 S6 원본에 넣어도 S6 × 활성 후보 전부에서 새 SAME 이 생기지 않는다", async () => {
    const o0 = SAME05_ORIGIN_FACTS.get("S6")!;
    const o = { ...o0, brand: "BOBO CHOSES Japan" } as ProductFacts;
    const newSame: string[] = [];
    let compared = 0;
    for (const p of ACTIVE_SAME05_PAIRS) {
      const before = await judge(o0, p.facts, p.domain);
      const after = await judge(o, p.facts, p.domain);
      compared++;
      if (before.verdict !== "SAME" && after.verdict === "SAME") newSame.push(`${p.searchId}/${p.id}`);
    }
    expect(compared).toBe(ACTIVE_SAME05_PAIRS.length);
    expect(newSame).toEqual([]);
  });
});
