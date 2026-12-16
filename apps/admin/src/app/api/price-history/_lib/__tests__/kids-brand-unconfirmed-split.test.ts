import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProductFacts } from "@commerce/shared";
import { compareCrossSellerProducts, hasObservedDifference } from "@commerce/crawler/src/comparison-search/cross-seller";
import {
  BRAND_UNCONFIRMED_BLOCKERS,
  isBrandUnconfirmedBlocker,
} from "@commerce/crawler/src/comparison-search/brand-unconfirmed";
import { blockerText, identityAxisDifferenceTexts } from "@/app/pipeline/commerce/blocker-text";
import { classifySellerProbability } from "@/app/pipeline/commerce/seller-probability";
import { hasBrandNotVerifiedBlocker } from "../domestic-price-aggregation-basis";
import { isPriceDisqualifiedByObservedDifference } from "@/lib/price-disqualifying-blockers";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS 필수정보 흐름 — 「브랜드 미확인」 사유 분리(CPO 승인 2026-12-16)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 *   SOURCE_BRAND_UNCONFIRMED      원본 브랜드 미확인 — 원본 상품정보 확보 문제
 *   CANDIDATE_BRAND_UNCONFIRMED   후보 브랜드 미확인 — 후보 페이지 수집·추출 문제
 *
 * 🔴 CPO 조건: **진단 정보만** 바뀐다. SAME/SIMILAR/UNKNOWN/HOLD 결과와 가격 집계 자격은
 *    한 글자도 바뀌면 안 된다 ⟹ U-2 가 활성 쌍 전부(라벨 + 파생)에서 「옛 이름으로 되돌린
 *    판정」과 **모든 칸이 같다** 를 잠근다.
 * 🔴 DIFFERENT 신설 0 · 원본 PASS 운영화 0(CPO 보류) · 품번/상품명 사유 분리 0(이번 범위 밖).
 */

beforeAll(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("브랜드 미확인 분리: 상세 fetch 측정 불가");
  });
});
afterAll(() => vi.unstubAllGlobals());

/** 🔴 새 토큰을 옛 이름으로 되돌리는 반사실 — 「분리 전」 판정을 같은 경로로 재현한다. */
const LEGACY = (c: Record<string, unknown>) =>
  ({
    ...c,
    crossSellerBlockers: ((c.crossSellerBlockers as { blocker: string; detail?: string }[] | undefined) ?? []).map((b) =>
      isBrandUnconfirmedBlocker(b.blocker) ? { ...b, blocker: "BRAND_UNCONFIRMED" } : b,
    ),
  }) as never;

type Pair = { pid: string; origin: ProductFacts; cand: ProductFacts; domain: string };
function activePairs(): Pair[] {
  const labeled = ACTIVE_SAME05_PAIRS.filter((p) => p.human === "SAME" || p.human === "DIFFERENT");
  const out: Pair[] = labeled.map((p) => ({ pid: `${p.searchId}/${p.id}`, origin: SAME05_ORIGIN_FACTS.get(p.searchId)!, cand: p.facts, domain: p.domain }));
  const origins = [...new Set(ACTIVE_SAME05_PAIRS.map((p) => p.searchId))];
  for (const p of labeled.filter((x) => x.human === "SAME"))
    for (const o of origins)
      if (o !== p.searchId) out.push({ pid: `${o}/${p.id}`, origin: SAME05_ORIGIN_FACTS.get(o)!, cand: p.facts, domain: p.domain });
  return out;
}

describe("KIDS 브랜드 미확인 — 원본/후보 사유 분리", () => {
  it("U-1 실측 쌍이 «어느 쪽이 비었는가» 로 갈린다", async () => {
    const by = new Map<string, string[]>();
    for (const p of activePairs()) by.set(p.pid, (await judge(p.origin, p.cand, p.domain)).blockers);
    /** 원본 S6 은 브랜드를 페이지에서 읽지 못했다 ⟹ 원본 누락 */
    for (const pid of ["S6/C50", "S6/C51", "S6/C14"]) expect(by.get(pid)).toContain("SOURCE_BRAND_UNCONFIRMED");
    /** 원본 브랜드는 있고 후보 페이지 브랜드가 비었다 ⟹ 후보 누락 */
    for (const pid of ["S1/C27", "S3/C11", "S3/C37"]) expect(by.get(pid)).toContain("CANDIDATE_BRAND_UNCONFIRMED");
    /** 🔴 옛 이름은 새 판정에서 더 나오지 않고, 한 쌍에 두 사유가 동시에 쌓이지 않는다 */
    for (const [pid, bs] of by) {
      expect(bs, pid).not.toContain("BRAND_UNCONFIRMED");
      expect(bs.filter(isBrandUnconfirmedBlocker).length, pid).toBeLessThanOrEqual(1);
    }
  });

  it("U-2 🔴 판정·집계 결과 불변 — 활성 쌍 전부에서 옛 이름 판정과 모든 칸이 같다", async () => {
    const pairs = activePairs();
    let compared = 0;
    let split = 0;
    for (const p of pairs) {
      const now = await judge(p.origin, p.cand, p.domain);
      const legacy = await judge(p.origin, p.cand, p.domain, LEGACY);
      if (now.blockers.some(isBrandUnconfirmedBlocker)) split++;
      expect({ ...now, blockers: undefined }, p.pid).toEqual({ ...legacy, blockers: undefined });
      compared++;
    }
    expect(compared).toBe(pairs.length);
    /** 🔴 공허한 통과 금지 — 분리 토큰이 실제로 붙은 쌍이 있어야 이 불변식이 무언가를 잰다 */
    expect(split).toBeGreaterThan(0);
  });

  it("U-3 원본/후보 순서로 가른다 — 둘 다 비면 원본 누락 하나만", () => {
    /** 실측 facts 를 그대로 쓰고 브랜드만 바꾼다(원본 S1 · 후보 S1-4). */
    const base = SAME05_ORIGIN_FACTS.get("S1")!;
    const cand = ACTIVE_SAME05_PAIRS.find((p) => p.searchId === "S1" && p.id === "S1-4")!.facts;
    const tok = (a: ProductFacts, b: ProductFacts) => compareCrossSellerProducts(a, b).blockers.map((x) => x.blocker).filter(isBrandUnconfirmedBlocker);
    expect(tok({ ...base, brand: null } as never, { ...cand, brand: "Bobo Choses" } as never)).toEqual(["SOURCE_BRAND_UNCONFIRMED"]);
    expect(tok({ ...base, brand: "Bobo Choses" } as never, { ...cand, brand: null } as never)).toEqual(["CANDIDATE_BRAND_UNCONFIRMED"]);
    expect(tok({ ...base, brand: null } as never, { ...cand, brand: null } as never)).toEqual(["SOURCE_BRAND_UNCONFIRMED"]);
    expect(tok({ ...base, brand: "Bobo Choses" } as never, { ...cand, brand: "Bobo Choses" } as never)).toEqual([]);
    /** 🔴 sourceUrl 정렬(orderPair)과 무관하다 — 원본이 뒤로 정렬돼도 원본 쪽을 말한다 */
    expect(
      tok({ ...base, sourceUrl: "https://z.example/p/9", brand: null } as never, { ...cand, sourceUrl: "https://a.example/p/0", brand: "Bobo Choses" } as never),
    ).toEqual(["SOURCE_BRAND_UNCONFIRMED"]);
  });

  it("U-4 소비자는 셋을 같은 부류로 읽는다 — 관측된 차이 아님 · 집계 근거 동일 · 가격 제외 아님", () => {
    expect(BRAND_UNCONFIRMED_BLOCKERS).toEqual(["BRAND_UNCONFIRMED", "SOURCE_BRAND_UNCONFIRMED", "CANDIDATE_BRAND_UNCONFIRMED"]);
    for (const t of BRAND_UNCONFIRMED_BLOCKERS) {
      expect(hasObservedDifference([{ blocker: t as never }]), t).toBe(false);
      expect(hasBrandNotVerifiedBlocker([t]), t).toBe(true);
      expect(isPriceDisqualifiedByObservedDifference([t]), t).toBe(false);
    }
  });

  it("U-5 화면 — 셀러의 말이 갈리고 브랜드 축에 붙는다 · 영문 토큰 노출 0", () => {
    expect(blockerText("SOURCE_BRAND_UNCONFIRMED")).toBe("원본 브랜드 미확인");
    expect(blockerText("CANDIDATE_BRAND_UNCONFIRMED")).toBe("후보 브랜드 미확인");
    expect(blockerText("BRAND_UNCONFIRMED")).toBe("브랜드 미확인");
    expect(identityAxisDifferenceTexts({ crossSellerBlockers: ["SOURCE_BRAND_UNCONFIRMED"] }, "BRAND")).toEqual(["원본 브랜드 미확인"]);
    expect(identityAxisDifferenceTexts({ crossSellerBlockers: ["CANDIDATE_BRAND_UNCONFIRMED"] }, "BRAND")).toEqual(["후보 브랜드 미확인"]);
  });

  it("U-6 셀러 확률 — 상태(UNKNOWN)는 같고 문장만 어느 쪽인지 말한다", () => {
    const brandOf = (t: string) => classifySellerProbability({ crossSellerBlockers: [t] } as never).findings.find((a) => a.axis === "BRAND")!;
    expect(brandOf("BRAND_UNCONFIRMED")).toMatchObject({ state: "UNKNOWN", basis: "브랜드를 확인하지 못했습니다" });
    expect(brandOf("SOURCE_BRAND_UNCONFIRMED")).toMatchObject({ state: "UNKNOWN", basis: "원본 브랜드를 확인하지 못했습니다" });
    expect(brandOf("CANDIDATE_BRAND_UNCONFIRMED")).toMatchObject({ state: "UNKNOWN", basis: "후보 브랜드를 확인하지 못했습니다" });
  });
});
