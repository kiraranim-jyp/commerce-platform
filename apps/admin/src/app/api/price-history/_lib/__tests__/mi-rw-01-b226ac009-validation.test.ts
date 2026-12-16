import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProductIdentityDna, productFactsFromIdentityDna, type ProductFacts } from "@commerce/shared";
import { canonicalizeProductUrl } from "@commerce/crawler";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { compareModelCode } from "@commerce/crawler/src/comparison-search/model-code";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import { computeLandedCost } from "@commerce/pricing/src/landed-cost";
import { classifyCandidateMarket } from "../candidate-market";
import {
  domesticAggregationEligibility,
  isPermanentLinkAllowed,
  resolveDomesticAggregationBasis,
} from "../domestic-price-aggregation-basis";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵 MI REAL-WORLD VALIDATION SPRINT 1 — 실상품 1건(B226AC009) 단계별 funnel · **기록된 실데이터 + 운영 함수**
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 상품  Bobo Choses Hug Hairy Monster T-shirt · 품번 B226AC009
 *       (선정 이유: 사람 GT 가 가장 두터운 원상품 — WU-112 S2 12건 + WU-059 S2 2건 + WU-068 S2 4건)
 *
 * 🔴🔴 이 세션의 접근 한계(측정 불가 사유 — 0% 가 아니다)
 *    ⒜ 쇼핑몰 host 가 egress 프록시에서 403(허용 host 는 패키지 레지스트리·github 뿐) · 허용 요청은 거부됐다
 *    ⒝ DB 접속 정보(DATABASE_URL · service-role 키) 없음 ⟹ 운영 관측·셀러 설정·최종 판정 재현 불가
 *    ⟹ STEP 2·3 의 «실시간» 탐색·수집은 돌리지 못했고, **이미 운영 경로로 수집·기록된** 상세 facts 를 입력으로 쓴다.
 *       STEP 4 이후는 **운영 함수를 그대로** 부른다(복제식 0 · §5-B).
 * 🔴 검색 스니펫을 페이지 증거로 쓰지 않는다 — facts 가 없는 후보는 STEP 3 에서 「측정 불가」로 멈춘다.
 * 🔴 사람 GT 는 읽기만 한다(수정 0) · 시스템 판정과 섞지 않고 «나란히» 적는다(§5-C).
 */
const FIX = join(__dirname, "fixtures");
const j = (f: string) => JSON.parse(readFileSync(join(FIX, f), "utf8"));
const g59 = j("wu-059-gt-facts.json");
const g68 = j("wu-068-new-gt.json");
const g112 = j("wu-112-human-gt.json");

/** STEP 1 — 원상품(운영 canonicalProduct → DNA → facts 그대로). */
const ORIGIN_CP = g59.origins.S2.canonicalProduct;
const origin: ProductFacts = productFactsFromIdentityDna(buildProductIdentityDna(ORIGIN_CP));

type Cand = { url: string; domain: string; human: string; facts: ProductFacts | null; price: { amount: number; currency: string } | null; src: string };
const pool = new Map<string, Cand>();
const GT_CONFLICTS: { url: string; labels: string[] }[] = [];
const add = (c: Cand) => {
  const k = canonicalizeProductUrl(c.url) ?? c.url;
  const prev = pool.get(k);
  /** 같은 URL 은 하나로 접는다 — facts 를 가진 쪽을 남긴다. 사람 GT 가 서로 다르면 GT_CONFLICTS 에 둘 다 적는다. */
  if (!prev) pool.set(k, c);
  else {
    /** 🔴 사람 GT 가 서로 다르면 **고치지 않고** 둘 다 보존한다 — 판정 단언에서는 「GT_CONFLICT」로 뺀다. */
    if (prev.human !== c.human) GT_CONFLICTS.push({ url: k, labels: [`${prev.src}:${prev.human}`, `${c.src}:${c.human}`] });
    const human = prev.human === c.human ? prev.human : "GT_CONFLICT";
    if (!prev.facts && c.facts) { pool.set(k, { ...c, human, src: `${prev.src}+${c.src}` }); return; }
    pool.set(k, { ...prev, human, src: `${prev.src}+${c.src}` }); return;
  }
};
for (const c of g112.candidates.filter((x: { originCode: string }) => x.originCode === "B226AC009")) {
  add({ url: c.url, domain: c.domain, human: c.verdict, facts: null, price: null, src: "WU-112" });
}
for (const c of Object.values<any>(g59.candidates).filter((x) => x.searchId === "S2")) {
  add({ url: c.url, domain: c.domain, human: c.humanGt, facts: c.facts ?? null, price: c.price ?? null, src: "WU-059" });
}
for (const c of Object.values<any>(g68).filter((x) => x.searchId === "S2")) {
  add({ url: c.url, domain: c.domain, human: c.gt, facts: c.facts ?? null, price: c.price ?? null, src: "WU-068" });
}
const cands = [...pool.values()];

/** STEP 4 — 운영 순서 그대로(attach-match-truth.ts · decision.ts): cross → identityBasis → deriveMatchTruth → 집계 근거. */
const judged = cands
  .filter((c) => c.facts)
  .map((c) => {
    const f = c.facts as ProductFacts;
    const cross = compareCrossSellerProducts(origin, f);
    const ib = (cross as { identityBasis?: "BRAND_CODE" | "BRAND_NAME" | "BRAND_CODE_NAME" | null }).identityBasis ?? null;
    const truth = deriveMatchTruth("low", compareModelCode(origin.brandModelCode, f.brandModelCode), cross.verdict, cross.blockers, cross.conflicts, !f.colorText, ib);
    const basis = resolveDomesticAggregationBasis({ matchTruth: truth, verified: false, crossSellerVerdict: cross.verdict, identityBasis: ib } as never);
    const market = classifyCandidateMarket({ domain: c.domain, currency: c.price?.currency ?? null, isRegisteredDomesticShop: false });
    return { ...c, verdict: cross.verdict, blockers: cross.blockers.map((b) => String(b.blocker)), ib, truth, basis, eligibility: domesticAggregationEligibility(basis), link: isPermanentLinkAllowed({ crossSellerVerdict: cross.verdict }), market };
  });

if (process.env.MI_RW_01_PRINT) {
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ GT_CONFLICTS, J: judged.map((x) => [x.domain, x.human, x.verdict, x.blockers.join("/"), x.ib, x.truth, x.basis, x.eligibility, x.link, x.price ? x.price.currency + " " + x.price.amount : null, x.market.market + ":" + x.market.basis].join(" | ")), origin: { brand: origin.brand, code: origin.brandModelCode, color: origin.colorText, title: origin.title }, pool: cands.map((c) => [c.domain, c.human, !!c.facts, c.src]) }, null, 1));
}

describe("MI-RW-01 B226AC009 — 단계별 funnel", () => {
  it("STEP 1 원상품 사실 — 브랜드·품번·색상이 운영 facts 로 선다", () => {
    expect(origin.brand).toBe("Bobo Choses");
    expect(origin.brandModelCode).toBe("B226AC009");
    expect(origin.colorText?.toLowerCase()).toContain("light blue");
  });
  it("STEP 2 후보 풀 — 기록된 후보 URL 을 정규화 키로 접는다 · 사람 GT 상충은 고치지 않고 1건으로 드러낸다", () => {
    expect(GT_CONFLICTS).toHaveLength(1);
    expect(GT_CONFLICTS[0].url).toContain("global.trenbe.com");
    expect(cands.length).toBe(FUNNEL.pool);
    expect(cands.filter((c) => c.human === "SAME").length).toBe(FUNNEL.humanSame);
  });
  it("STEP 3 🔴 페이지 증거 — facts 가 기록된 후보만 판정으로 간다(스니펫 승격 0)", () => {
    expect(judged.length).toBe(FUNNEL.withFacts);
    expect(cands.length - judged.length).toBe(FUNNEL.pool - FUNNEL.withFacts);
  });
  it("STEP 4 Identity — 🔴 사람 DIFFERENT 가 정식 링크(verdict SAME)로 들어가지 않는다", () => {
    for (const x of judged.filter((y) => y.human === "DIFFERENT")) expect(x.link, x.domain).toBe(false);
  });
  it("STEP 4 Identity — 자동 집계(INCLUDED)는 품번 근거 SAME 뿐(R1·D1 유지)", () => {
    for (const x of judged.filter((y) => y.eligibility === "INCLUDED")) {
      expect(x.verdict).toBe("SAME");
      expect(["BRAND_CODE", "BRAND_CODE_NAME"]).toContain(x.ib);
    }
  });
  it("STEP 4 Identity — 사람 SAME 5건(facts 보유) 중 verdict SAME 4 · 놓침 1(stockmann · SIMILAR)", () => {
    const hs = judged.filter((x) => x.human === "SAME");
    expect(hs).toHaveLength(5);
    expect(hs.filter((x) => x.verdict === "SAME").map((x) => x.domain).sort()).toEqual(["bobochoses.com", "kids21.com", "tinyapple.net", "www.thefrontshop.com"]);
    expect(hs.find((x) => x.domain === "www.stockmann.ee")?.verdict).toBe("SIMILAR");
  });
  it("STEP 4 🔴 자동 집계(INCLUDED)는 1건뿐이고 그 1건이 사람 GT 상충 후보다(trenbe · BRAND_CODE)", () => {
    const inc = judged.filter((x) => x.eligibility === "INCLUDED");
    expect(inc.map((x) => x.domain)).toEqual(["global.trenbe.com"]);
    expect(inc[0].human).toBe("GT_CONFLICT");
  });
  it("STEP 5 가격 증거 — facts 보유 6건 중 가격 1건(stockmann EUR 40)이고 그 1건은 Identity 에서 빠진다", () => {
    const priced = judged.filter((x) => x.price);
    expect(priced.map((x) => x.domain)).toEqual(["www.stockmann.ee"]);
    expect(priced[0].eligibility).toBe("EXCLUDED");
  });
  it("STEP 5 국내 가격 — 국내(KR) 확정 후보가 없으면 국내 최저가를 만들지 않는다", () => {
    expect(judged.filter((x) => x.market.market === "KR").length).toBe(FUNNEL.krMarket);
  });
  it("STEP 5 🔴 해외 원가 — 환율이 실시간이 아니면 추정치다 ⟹ 마진을 만들지 않는다(측정 불가)", () => {
    const r = computeLandedCost({ originalAmount: 37, originalCurrency: "GBP", internationalShippingKrw: 0, domesticShippingKrw: 0, currentSellingPriceKrw: 0, platformFeePercent: 0, paymentFeePercent: 0, miscCostKrw: 0 });
    expect(r.isRateEstimate).toBe(true);
  });
});

/** 실측 funnel 값(첫 실행 출력에서 고정 — 운영 함수가 바뀌면 여기서 드러난다). */
const FUNNEL = { pool: 12, humanSame: 9, withFacts: 6, krMarket: 0 };
