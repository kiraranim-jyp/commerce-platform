import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProductIdentityDna, productFactsFromIdentityDna, type ProductFacts } from "@commerce/shared";
import { canonicalizeProductUrl } from "@commerce/crawler";
import { isExcludedFromActiveEvaluation } from "./active-evaluation-scope";
import { decodeHtmlEntities } from "@commerce/crawler/src/comparison-search/html-entities";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";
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
/**
 * 🔵 CPO 2026-12-16 — 원본 기록의 차이(GT_CONFLICTS)는 사실로 남기되, 판정 기준 라벨은 **canonical** 을 쓴다.
 *    trenbe long-sleeve = SAME(CEO 재판정 CORE-DESC-REVIEW 2026-10-27 · CPO 확정 · 보조 WU-112). WU-059 DIFFERENT 는 원본 보존.
 */
const CANONICAL_BY_URL_PART: Record<string, string> = { "global.trenbe.com/products/bobo-choses-kids-hug-hairy-monster-long-sleeve": "SAME" };
for (const [k, c] of pool) {
  const hit = Object.entries(CANONICAL_BY_URL_PART).find(([part]) => k.includes(part));
  if (hit) pool.set(k, { ...c, human: hit[1] });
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
  it("STEP 4 Identity — 사람 SAME 6건(facts 보유 · trenbe canonical 포함) 중 verdict SAME 5 · 놓침 1(stockmann · SIMILAR)", () => {
    const hs = judged.filter((x) => x.human === "SAME");
    expect(hs).toHaveLength(6);
    expect(hs.filter((x) => x.verdict === "SAME").map((x) => x.domain).sort()).toEqual(["bobochoses.com", "global.trenbe.com", "kids21.com", "tinyapple.net", "www.thefrontshop.com"]);
    expect(hs.find((x) => x.domain === "www.stockmann.ee")?.verdict).toBe("SIMILAR");
  });
  it("STEP 4 자동 집계(INCLUDED)는 1건 — trenbe(BRAND_CODE · canonical SAME · 원본 기록 차이는 보존)", () => {
    const inc = judged.filter((x) => x.eligibility === "INCLUDED");
    expect(inc.map((x) => x.domain)).toEqual(["global.trenbe.com"]);
    expect(inc[0].human, "canonical SAME(CEO 재판정)").toBe("SAME");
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
/** 🔵 CPO 2026-12-16 — trenbe canonical SAME 반영으로 사람 SAME 9 → 10(원본 기록 차이는 GT_CONFLICTS 에 그대로). */
const FUNNEL = { pool: 12, humanSame: 10, withFacts: 6, krMarket: 0 };

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵 MI-RW-01 후속(CPO 2026-12-16) — 12 URL 개별 대조 · 원인 분류 · 추가 상품
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 두 기록을 «섞지 않는다» —
 *    ⒜ WU-112 «운영 실행 당시 산출»(2026-10-19 코드 · `mi-rw-01-wu112-recorded.json` · HTML 카드 그대로)
 *    ⒝ 현행 코드 «재판정»(facts 가 보존된 후보만)
 */
const REC = j("mi-rw-01-wu112-recorded.json").rows.filter((r: { sid: string }) => r.sid === "S2") as {
  id: string; domain: string; url: string; price: { currency: string; amount: number } | null; modelCode: string | null; verdict: string; shop: string;
}[];
const recOf = (url: string) => REC.find((r) => (canonicalizeProductUrl(r.url) ?? r.url) === (canonicalizeProductUrl(url) ?? url));

describe("MI-RW-01 후속 — B226AC009 12 URL 개별 대조", () => {
  it("U-1 12 URL 전부가 운영 실행 기록과 1:1 로 맞물린다(미매칭 0)", () => {
    expect(REC).toHaveLength(12);
    for (const c of cands) expect(recOf(c.url), c.url).toBeTruthy();
  });
  it("U-2 🔴 운영 실행 당시에는 12/12 에 가격 · 6/12 에 품번이 있었다 ⟹ 「facts 6 · 가격 1」은 «보존» 의 한계다", () => {
    expect(REC.filter((r) => r.price).length).toBe(12);
    expect(REC.filter((r) => r.modelCode).length).toBe(6);
  });
  it("U-3 페이지 facts 가 없는 6건 = 「실행 때 수집됐으나 보존되지 않음」(일시 후보 저장 금지 · fixture 는 라벨만)", () => {
    const noFacts = cands.filter((c) => !c.facts);
    expect(noFacts.map((c) => c.domain).sort()).toEqual(["biskuit.kr", "bornyesterdaykids.com", "cissywears.com", "junioredition.com", "m.luxboy.com", "parkette.ca"]);
    for (const c of noFacts) {
      expect(c.src, c.domain).toBe("WU-112");
      expect(recOf(c.url)?.price, c.domain).not.toBeNull();
    }
  });
  it("U-4 가격이 없는 facts 5건 = 그 fixture 가 Shopify 가격 판독(WU-110) «이전» 에 저장됨 · 운영 기록에는 5/5 가격이 있다", () => {
    const noPrice = judged.filter((x) => !x.price);
    expect(noPrice.map((x) => x.domain).sort()).toEqual(["bobochoses.com", "global.trenbe.com", "kids21.com", "tinyapple.net", "www.thefrontshop.com"]);
    for (const x of noPrice) {
      expect(new URL(x.url).pathname, x.domain).toMatch(/^\/products\//);
      expect(recOf(x.url)?.price, x.domain).not.toBeNull();
    }
  });
  it("U-5 운영 기록 기준 국내 후보는 biskuit.kr(KRW 88,000 · PRESUMED_SAME · COMPARISON) 하나였다 — 현행 재판정은 facts 미보존이라 측정 불가", () => {
    const kr = REC.filter((r) => r.domain.endsWith(".kr"));
    expect(kr).toHaveLength(1);
    expect(kr[0]).toMatchObject({ domain: "biskuit.kr", price: { currency: "KRW", amount: 88000 }, verdict: "PRESUMED_SAME", shop: "tier COMPARISON" });
    expect(judged.find((x) => x.domain === "biskuit.kr")).toBeUndefined();
  });
  it("U-6 🔴 사람 DIFFERENT luxboy(KRW 59,000)는 운영 기록상 PRESUMED_SAME — `.com`+KRW 라 시장 UNKNOWN(국내 축 밖)", () => {
    const lx = REC.find((r) => r.domain === "m.luxboy.com")!;
    expect(lx.verdict).toBe("PRESUMED_SAME");
    expect(classifyCandidateMarket({ domain: lx.domain, currency: "KRW", isRegisteredDomesticShop: false }).market).toBe("UNKNOWN");
  });
});

describe("MI-RW-01 후속 — Stockmann(사람 SAME · 시스템 SIMILAR) 근거 누락", () => {
  const stk = judged.find((x) => x.domain === "www.stockmann.ee")!;
  const raw = (stk.facts as ProductFacts).title as string;
  it("S-1 원인 ① 제목의 HTML 엔티티가 디코딩되지 않았다(`&auml;` → 토큰 auml)", () => {
    expect(raw).toContain("&auml;");
    expect((stk.facts as ProductFacts).coreTitleTokens).toContain("auml");
  });
  it("S-2 원인 ② 구조화 근거가 전부 비어 있다 — 품번·색상·상품군·소재 null · 제목이 「Hug Monster」(Hairy 없음)", () => {
    const f = stk.facts as ProductFacts;
    expect([f.brandModelCode, f.colorText, f.categoryText]).toEqual([null, null, null]);
    expect(f.materialText ?? "").toBe("");
  });
  it("S-3 🟢 디코더 수정 뒤 잡음 토큰이 사라진다 · 🔴 그래도 판정은 SIMILAR 그대로(근거 부족이 본 원인 — 규칙 완화 0)", () => {
    const fixed = productFactsFromListing({ title: decodeHtmlEntities(raw), url: stk.url, brand: (stk.facts as ProductFacts).brand });
    expect(fixed.coreTitleTokens).not.toContain("auml");
    expect(compareCrossSellerProducts(origin, { ...(stk.facts as ProductFacts), title: fixed.title, coreTitleTokens: fixed.coreTitleTokens }).verdict).toBe("SIMILAR");
  });
});

/** 추가 상품 — 같은 운영 경로 · 사람 라벨이 있는 facts 보존 후보만. 🔴 상품별로 따로 적고 합쳐 일반화하지 않는다. */
const ALL_ORIGINS = Object.fromEntries(
  Object.entries<any>(g59.origins).map(([k, o]) => [k, productFactsFromIdentityDna(buildProductIdentityDna(o.canonicalProduct))]),
) as Record<string, ProductFacts>;
type Row2 = { sid: string; domain: string; human: string; f: ProductFacts };
/** 🔴 CPO 2026-12-16 — Main Story 는 활성 표본이 아니다 · trenbe C06 은 canonical SAME. */
const CANONICAL_LABEL: Record<string, string> = { C06: "SAME" };
const rows2All: Row2[] = [
  ...Object.entries<any>(g59.candidates).filter(([, c]) => c.facts).map(([id, c]) => ({ sid: c.searchId, domain: c.domain, human: CANONICAL_LABEL[id] ?? c.humanGt, f: c.facts })),
  ...Object.values<any>(g68).filter((c) => c.facts).map((c) => ({ sid: c.searchId, domain: c.domain, human: c.gt, f: c.facts })),
];
const rows2: Row2[] = rows2All.filter(
  (r) => !isExcludedFromActiveEvaluation({ originBrand: ALL_ORIGINS[r.sid]?.brand, candidate: r.f, url: r.f.sourceUrl }),
);
const perOrigin = Object.keys(ALL_ORIGINS).sort().filter((sid) => !isExcludedFromActiveEvaluation({ originBrand: ALL_ORIGINS[sid].brand })).map((sid) => {
  const o = ALL_ORIGINS[sid];
  const rs = rows2.filter((r) => r.sid === sid).map((r) => {
    const cross = compareCrossSellerProducts(o, r.f);
    const ib = (cross as { identityBasis?: "BRAND_CODE" | "BRAND_NAME" | "BRAND_CODE_NAME" | null }).identityBasis ?? null;
    const truth = deriveMatchTruth("low", compareModelCode(o.brandModelCode, r.f.brandModelCode), cross.verdict, cross.blockers, cross.conflicts, !r.f.colorText, ib);
    const basis = resolveDomesticAggregationBasis({ matchTruth: truth, verified: false, crossSellerVerdict: cross.verdict, identityBasis: ib } as never);
    return { ...r, verdict: cross.verdict, eligibility: domesticAggregationEligibility(basis) };
  });
  return {
    sid, code: o.brandModelCode, n: rs.length,
    humanSame: rs.filter((r) => r.human === "SAME").length,
    humanDiff: rs.filter((r) => r.human === "DIFFERENT").length,
    sameHit: rs.filter((r) => r.human === "SAME" && r.verdict === "SAME").length,
    falseSame: rs.filter((r) => r.human === "DIFFERENT" && r.verdict === "SAME").length,
    included: rs.filter((r) => r.eligibility === "INCLUDED").length,
    includedWrong: rs.filter((r) => r.eligibility === "INCLUDED" && r.human === "DIFFERENT").length,
  };
});
if (process.env.MI_RW_01_PRINT) console.log(JSON.stringify(perOrigin));
if (process.env.MI_RW_01_PRINT_ROWS) for (const sid of Object.keys(ALL_ORIGINS)) for (const r of rows2.filter((x) => x.sid === sid)) { const c = compareCrossSellerProducts(ALL_ORIGINS[sid], r.f); console.log("ROW", sid, r.domain, r.human, c.verdict, JSON.stringify(c.blockers.map((b) => b.blocker)), (r.f.title ?? "").slice(0, 60), "|", r.f.brandModelCode); }

describe("MI-RW-01 후속 — 추가 상품(같은 운영 경로 · 상품별 분리)", () => {
  it("X-1 상품별 funnel 이 고정값과 같다(운영 함수가 바뀌면 여기서 드러난다)", () => {
    expect(perOrigin).toEqual(PER_ORIGIN_EXPECTED);
  });
  it("X-2 🔴 사람 DIFFERENT 가 자동 집계(INCLUDED)로 들어간 건수", () => {
    expect(perOrigin.reduce((n, p) => n + p.includedWrong, 0)).toBe(PER_ORIGIN_INCLUDED_WRONG);
  });
});
/**
 * 첫 실행 출력에서 고정(sample — 상품당 사람 라벨 facts 보존 후보만 · 전수 아님).
 * 🔵 CPO 2026-12-16 — Main Story(S4) 는 활성 표본에서 격리됐다(역사 기록: 제외 전엔 6상품). trenbe C06 은 canonical SAME
 *    ⟹ S2 의 falseSame · includedWrong 은 0 이다(제외 전 기록의 1 은 WU-059 옛 라벨로 센 값이었다).
 * 🔴 S1 falseSame 1 = tinyapple 반팔(WU-112 §2 · 소매 길이 축 없음 — 규칙 신설 금지 구간).
 * 🔴 S3·S6 놓침은 BRAND_UNCONFIRMED 보류(원상품/후보 브랜드 공백 · WU-080 REJECT 구간 — 완화 0).
 */
const PER_ORIGIN_EXPECTED: unknown = [{"sid":"S1","code":"B226AC010","n":8,"humanSame":6,"humanDiff":2,"sameHit":2,"falseSame":1,"included":0,"includedWrong":0},
  {"sid":"S2","code":"B226AC009","n":6,"humanSame":6,"humanDiff":0,"sameHit":5,"falseSame":0,"included":1,"includedWrong":0},
  {"sid":"S3","code":"B126AI018","n":4,"humanSame":3,"humanDiff":0,"sameHit":0,"falseSame":0,"included":0,"includedWrong":0},
  {"sid":"S5","code":"01195-VERNICE-NERO","n":1,"humanSame":0,"humanDiff":0,"sameHit":0,"falseSame":0,"included":0,"includedWrong":0},
  {"sid":"S6","code":"B226AC117","n":8,"humanSame":2,"humanDiff":3,"sameHit":0,"falseSame":0,"included":0,"includedWrong":0}];
const PER_ORIGIN_INCLUDED_WRONG = 0;
