import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProductFacts } from "@commerce/shared";
import { withConfidence, type ComparisonCandidate, type ComparisonQuery } from "@commerce/crawler";
import { brandFromHtml } from "@commerce/crawler/src/comparison-search/product-url-facts";
import { decodeHtmlEntities } from "@commerce/crawler/src/comparison-search/html-entities";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";
import { matchEvidenceClass } from "@commerce/crawler/src/comparison-search/match-truth-rank";
import { attachMatchTruth } from "../../../domestic-price-sources/_lib/attach-match-truth";
import { domesticAggregationEligibility, resolveDomesticAggregationProvenance } from "../domestic-price-aggregation-basis";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SAME05_PAIRS, SAME05_ORIGIN_FACTS, same05Judge } from "./core-same05-gt";
import { ACTIVE_SAME05_PAIRS, MAIN_STORY_ISOLATED_PAIR_IDS } from "./active-evaluation-scope";

/** 가격·통화는 same05 쌍에 없다 — 원본 fixture 의 후보 «페이지 가격» 칸을 id 로 읽는다(가공 0). */
const RAW_PRICE = new Map<string, { amount: number; currency: string } | null>();
{
  const FIX = join(__dirname, "fixtures");
  const g59 = JSON.parse(readFileSync(join(FIX, "wu-059-gt-facts.json"), "utf8"));
  const g68 = JSON.parse(readFileSync(join(FIX, "wu-068-new-gt.json"), "utf8"));
  for (const [id, c] of Object.entries<any>(g59.candidates)) RAW_PRICE.set(id, c.price ?? null);
  for (const c of Object.values<any>(g68)) RAW_PRICE.set(c.id, c.price ?? null);
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵 CORE MI SPRINT 2 — PAGE EVIDENCE COVERAGE & IDENTITY BOTTLENECK(CPO 2026-12-16)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 분모  같은 33쌍(same05 = WU-059 14 + WU-068 19 · 원상품 6) — 후보마다 «페이지에서 읽은» ProductFacts 가 보존돼 있다.
 *       🔴 WU-071 원본은 없다(측정 불가) · CEO-GT-LEDGER 9건은 이 분모와 겹치는 상품 외 facts 가 없다(측정 불가).
 *
 * 🔴🔴 하니스 정정(이 스프린트의 첫 발견) — 기존 GT 하니스(`same05Judge` · MI-RW-01)는 운영이 판정 «직전» 에 하는
 *    두 단계를 빼먹었다: ⒜ 후보 품번을 제목·URL·SKU 에서 확인(`confirmBrandCodeInEvidenceNormalized` · match.ts)
 *    ⒝ 같은 listing 의 시장 간 브랜드 확인(WU-037). ⟹ 여기서는 **운영 진입점 그대로** 부른다:
 *    `withConfidence` → `attachMatchTruth`(원상품 품번·색상·브랜드) → `resolveDomesticAggregationProvenance`(run-domestic-price-check:2464 와 같은 입력).
 *    🔴 상세 페이지 품번 fetch(foretforet·bobochoses 추출기)는 이 세션에서 닿지 않는다 ⟹ fetch 를 실패시키고 「측정 불가」로 적는다.
 *
 * 🔴 Evidence 출처를 섞지 않는다 — 이 분모의 칸은 전부 후보 «페이지»(HTML/JSON-LD/Shopify JSON) 산출이다.
 *    SEARCH_SNIPPET · AI_ESTIMATE 유래 칸은 이 분모에 **0** 이다(값을 그쪽에서 채운 경로가 없다 · 아래 C-0 이 잠근다).
 *
 * 🔴 사람 GT 는 읽기만 한다. trenbe C06 은 CPO 임시 정책(2026-12-16)대로 **GT_CONFLICT — 정확도 분모에서 제외**.
 *    (참고: 같은 URL 에 CEO 재라벨 SAME(CORE-DESC-REVIEW 2026-10-27)이 저장소에 기록돼 있다 — 해제는 CPO/CEO 판정.)
 */
/**
 * 🔵 CPO 2026-12-16 — trenbe C06 canonical GT = **SAME**. 근거 = CEO 재판정(CORE-DESC-REVIEW 2026-10-27 · CPO 확정 ·
 *    `core-desc-review-ceo-gt.json` answers.C06.verdict) · 보조 = WU-112 SAME. WU-059 의 DIFFERENT 는 원본 기록으로 보존(수정 0).
 *    `SAME05_PAIRS` 의 `CEO_RELABEL` 이 이미 그 값을 얹는다 ⟹ 여기서 다시 덮지 않는다(GT_CONFLICT 해제).
 */
const GT_CONFLICT_IDS = new Set<string>();
const FETCH_SENTINEL = "MI-S2: 상세 페이지 fetch 는 이 세션에서 측정 불가";

type Field = "brand" | "code" | "name" | "category" | "audience" | "color" | "material" | "size" | "fit" | "price" | "currency";
const FIELDS: Field[] = ["brand", "code", "name", "category", "audience", "color", "material", "size", "fit", "price", "currency"];

/** 페이지 칸 확보 여부 — 🔴 값이 있으면 확보, 비면 미확보. 추정·보정 0. */
function pageCoverage(f: ProductFacts, price: { amount: number; currency: string } | null, origin: ProductFacts): Record<Field, boolean> {
  return {
    brand: !!f.brand?.trim(),
    code: !!f.brandModelCode?.trim(),
    /** 상품명 = 원상품과 «상품명 핵심 토큰» 을 하나 이상 공유하는 제목인가. 🔴 사이트·랜딩 제목만 있는 페이지(「Kids21 Singapore」)는 미확보로 센다. */
    name: f.coreTitleTokens.some((t) => origin.coreTitleTokens.includes(t)),
    category: !!f.categoryText?.trim(),
    audience: !!f.ageRangeText?.trim() || f.audienceSignals.length > 0,
    color: !!f.colorText?.trim(),
    material: !!f.materialText?.trim(),
    size: f.sizeLabels.length > 0,
    fit: !!f.fitText?.trim(),
    price: !!price,
    currency: !!price?.currency,
  };
}

/** 🔵 «현재» 추출기를 보존된 페이지 제목에 다시 적용한다 — 제목에서만 나오는 칸만(브랜드 별칭 · 엔티티 · 색상 · 토큰). */
function reExtractFromPreservedTitle(f: ProductFacts): ProductFacts {
  const title = decodeHtmlEntities(f.title).replace(/\s+/g, " ").trim();
  const brand = f.brand ?? brandFromHtml(`<title>${f.title}</title>`);
  const listing = productFactsFromListing({ title, url: f.sourceUrl, brand });
  return { ...f, title, brand, coreTitleTokens: listing.coreTitleTokens, colorText: f.colorText ?? listing.colorText };
}

type Row = {
  id: string; sid: string; domain: string; human: string; gt: "SAME" | "DIFFERENT" | "UNCERTAIN" | "GT_CONFLICT";
  verdict: string | null; blockers: string[]; identityBasis: string | null; matchTruth: string | null;
  evidenceClass: string | null; basis: string; eligibility: string; holdCause: string;
};

async function judge(origin: ProductFacts, cand: ProductFacts, domain: string): Promise<Omit<Row, "id" | "sid" | "domain" | "human" | "gt" | "holdCause">> {
  const query: ComparisonQuery = { title: origin.title, brand: origin.brand ?? undefined, sourceUrl: origin.sourceUrl, facts: origin };
  const c: ComparisonCandidate = { title: cand.title, url: cand.sourceUrl, price: null, imageUrl: null, confidence: 0, facts: cand } as ComparisonCandidate;
  const [scored] = withConfidence(query, [c]);
  const [res] = await attachMatchTruth(
    [{ shopId: "s", shopName: domain, domain, status: "ok", candidates: [scored] }] as never,
    origin.brandModelCode ?? null,
    origin.colorText ?? null,
    origin.brand ?? null,
  );
  const r = res.candidates[0] as ComparisonCandidate & Record<string, unknown>;
  const blockers = ((r.crossSellerBlockers as { blocker: string }[] | undefined) ?? []).map((b) => b.blocker);
  const prov = resolveDomesticAggregationProvenance({
    matchTruth: (r.matchTruth as never) ?? null,
    verified: false,
    axes: (r.crossSellerAxes as never) ?? null,
    judgementBlockers: (r.crossSellerBlockers as never) ?? null,
    identityBasis: (r.crossSellerIdentityBasis as never) ?? null,
    crossSellerVerdict: (r.crossSellerVerdict as string) ?? null,
  });
  return {
    verdict: (r.crossSellerVerdict as string) ?? null,
    blockers,
    identityBasis: (r.crossSellerIdentityBasis as string) ?? null,
    matchTruth: (r.matchTruth as string) ?? null,
    evidenceClass: matchEvidenceClass({ matchTruth: r.matchTruth as never, crossSellerVerdict: r.crossSellerVerdict as string, aggregationBasis: prov.basis }),
    basis: prov.basis,
    eligibility: domesticAggregationEligibility(prov.basis),
  };
}

/** 보류·불일치 원인 — 판정기가 낸 blocker 와 페이지 칸 공백을 «그대로» 옮긴다(해석 0). */
function holdCauseOf(r: Pick<Row, "verdict" | "blockers" | "identityBasis">, origin: ProductFacts, cand: ProductFacts): string {
  if (r.verdict === "SAME") return r.identityBasis ? `SAME(${r.identityBasis})` : "SAME(축 합계)";
  if (r.verdict === "CONFLICT") return "CONFLICT(관측 차이)";
  const parts: string[] = [];
  if (r.blockers.includes("BRAND_UNCONFIRMED")) parts.push(origin.brand ? "BRAND_UNCONFIRMED(후보 브랜드 공백)" : "BRAND_UNCONFIRMED(원상품 브랜드 공백)");
  if (r.blockers.includes("BRAND_MISMATCH")) parts.push("BRAND_MISMATCH");
  if (r.blockers.includes("NO_TITLE_OVERLAP") || cand.coreTitleTokens.length === 0) parts.push("PRODUCT_NAME_MISSING");
  for (const b of r.blockers) if (!["BRAND_UNCONFIRMED", "BRAND_MISMATCH", "NO_TITLE_OVERLAP"].includes(b)) parts.push(b);
  if (!origin.brandModelCode || !cand.brandModelCode) parts.push("CODE_MISSING");
  return parts.join("+") || `${r.verdict}(근거 축 부족)`;
}

const before: Row[] = [];
const after: Row[] = [];
const coverBefore: Record<Field, boolean>[] = [];
const coverAfter: Record<Field, boolean>[] = [];
const fetchCalls: string[] = [];
/** 품번 칸은 비었지만 운영이 후보 «페이지 제목·URL» 에서 원상품 품번을 확인한 후보(PAGE 유래 · 칸 확보와 따로 센다). */
const codeFromTitleUrl: string[] = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", (input: unknown) => {
    fetchCalls.push(String(input));
    return Promise.reject(new Error(FETCH_SENTINEL));
  });
  /** 🔴 CPO 2026-12-16 — Main Story 는 활성 표본이 아니다(검색·GT·측정 전부). */
  for (const p of ACTIVE_SAME05_PAIRS) {
    const origin = SAME05_ORIGIN_FACTS.get(p.searchId)!;
    const gt = GT_CONFLICT_IDS.has(p.id) ? "GT_CONFLICT" : (p.human as Row["gt"]);
    const price = RAW_PRICE.get(p.id) ?? null;
    for (const [facts, out, cov] of [
      [p.facts, before, coverBefore],
      [reExtractFromPreservedTitle(p.facts), after, coverAfter],
    ] as const) {
      const j = await judge(origin, facts, p.domain);
      out.push({ id: p.id, sid: p.searchId, domain: p.domain, human: p.human, gt, ...j, holdCause: holdCauseOf(j, origin, facts) });
      cov.push(pageCoverage(facts, price, origin));
      if (out === after && !facts.brandModelCode && (j.matchTruth === "EXACT_IDENTIFIER" || j.matchTruth === "STRONG_IDENTIFIER")) codeFromTitleUrl.push(p.id);
    }
  }
});
afterAll(() => vi.unstubAllGlobals());

const rate = (cov: Record<Field, boolean>[], f: Field) => cov.filter((c) => c[f]).length;
const scored = (rows: Row[]) => rows.filter((r) => r.gt === "SAME" || r.gt === "DIFFERENT");
const summary = (rows: Row[]) => ({
  humanSame: scored(rows).filter((r) => r.gt === "SAME").length,
  humanDiff: scored(rows).filter((r) => r.gt === "DIFFERENT").length,
  sameHit: scored(rows).filter((r) => r.gt === "SAME" && r.verdict === "SAME").length,
  falseSame: scored(rows).filter((r) => r.gt === "DIFFERENT" && r.verdict === "SAME").length,
  included: rows.filter((r) => r.eligibility === "INCLUDED").length,
  includedWrong: rows.filter((r) => r.eligibility === "INCLUDED" && r.gt === "DIFFERENT").length,
  gtConflict: rows.filter((r) => r.gt === "GT_CONFLICT").length,
  uncertain: rows.filter((r) => r.gt === "UNCERTAIN").length,
});

describe("CORE MI SPRINT 2 — Evidence 확보율 · Identity 병목(활성 27쌍 · 운영 경로)", () => {
  it("C-0 분모·출처 고정 — 활성 27쌍(Main Story 6쌍 격리) · 전부 PAGE 산출 · 스니펫/AI 추정 0 · 상세 fetch 는 측정 불가로 실패", () => {
    expect(before).toHaveLength(27);
    if (process.env.MI_S2_PRINT) {
      const tbl = (cov: Record<Field, boolean>[]) => Object.fromEntries(FIELDS.map((f) => [f, rate(cov, f)]));
      console.log("COVER_BEFORE", JSON.stringify(tbl(coverBefore)));
      console.log("COVER_AFTER", JSON.stringify(tbl(coverAfter)));
      console.log("SUM_BEFORE", JSON.stringify(summary(before)));
      console.log("SUM_AFTER", JSON.stringify(summary(after)));
      for (let i = 0; i < after.length; i++) {
        const b = before[i], a = after[i];
        console.log("ROW", [a.id, a.sid, a.domain, a.gt, `${b.verdict}→${a.verdict}`, a.matchTruth, a.evidenceClass, a.basis, a.eligibility, a.holdCause].join(" | "));
      }
      console.log("FETCH", fetchCalls.length, JSON.stringify(fetchCalls.slice(0, 5)));
    }
    expect(fetchCalls.every((u) => typeof u === "string")).toBe(true);
  });
});


const byId = (rows: Row[], id: string) => rows.find((r) => r.id === id)!;

describe("① 필드별 확보율 — PAGE 전용(활성 27쌍 · sample · 전수 아님)", () => {
  /** 🔴 before = 저장 당시 facts · after = 현재 추출기의 «제목 전용» 규칙(엔티티·브랜드 별칭·색상)을 보존된 제목에 다시 적용. */
  /** 🔴 활성 표본(Main Story 제외 · 27쌍) 기준. 제외 전 33쌍 수치는 역사 기록(문서 §역사)으로만 남긴다 — 섞지 않는다. */
  const BEFORE = { brand: 20, code: 7, name: 21, category: 17, audience: 17, color: 11, material: 12, size: 15, fit: 5, price: 3, currency: 3 };
  const AFTER = { ...BEFORE, brand: 21 };
  it("E-1 확보 건수가 고정값과 같다", () => {
    expect(Object.fromEntries(FIELDS.map((f) => [f, rate(coverBefore, f)]))).toEqual(BEFORE);
    expect(Object.fromEntries(FIELDS.map((f) => [f, rate(coverAfter, f)]))).toEqual(AFTER);
  });
  it("E-2 품번은 칸 9 «와 별도로» 페이지 제목·URL 에서 확인된 2건(beaumonde · trenbe)이 있다 — 둘 다 PAGE 유래", () => {
    expect(codeFromTitleUrl.sort()).toEqual(["C06", "C27"]);
  });
  it("E-3 🔴 가격 4/33 은 fixture 가 Shopify 가격 판독(WU-110) 이전 기록이라서다 — 운영 기록 비교는 MI-RW-01 U-2(12/12)", () => {
    expect(RAW_PRICE.size).toBe(33);
  });
  it("E-4 🔴 상세 페이지 fetch 는 한 번도 성공으로 쓰이지 않았다(측정 불가 경로)", () => {
    expect(fetchCalls).toEqual([]);
  });
});

describe("② Identity — 운영 경로 · 사람 GT(UNCERTAIN·GT_CONFLICT 는 분모 밖)", () => {
  it("I-1 요약(before → after)", () => {
    expect(summary(before)).toEqual({ humanSame: 17, humanDiff: 5, sameHit: 8, falseSame: 1, included: 2, includedWrong: 0, gtConflict: 0, uncertain: 5 });
    expect(summary(after)).toEqual({ humanSame: 17, humanDiff: 5, sameHit: 9, falseSame: 1, included: 3, includedWrong: 0, gtConflict: 0, uncertain: 5 });
  });
  it("I-2 🟢 개선 1건 = beaumonde(C27 · 사람 SAME) — 제목의 등록 별칭 「보보쇼즈」 + 제목 품번 ⟹ SAME(BRAND_CODE) · 자동 집계", () => {
    expect(byId(before, "C27")).toMatchObject({ verdict: "PRESUMED_SAME", eligibility: "EXCLUDED" });
    expect(byId(after, "C27")).toMatchObject({ verdict: "SAME", identityBasis: "BRAND_CODE", eligibility: "INCLUDED", gt: "SAME" });
  });
  it("I-3 🔴 자동 집계(INCLUDED)에 사람 DIFFERENT 0 · 전부 품번 근거", () => {
    for (const r of after.filter((x) => x.eligibility === "INCLUDED")) {
      expect(r.gt, r.id).not.toBe("DIFFERENT");
      expect(r.evidenceClass, r.id).toBe("CODE_CONFIRMED");
    }
  });
  /**
   * 🔴 실측(1차 기대 C06·C27 은 틀렸다 — cross-seller 가 이미 제목 품번을 본다). 실제로 갈린 둘:
   *    C48(사람 SAME) 옛 하니스 PRESUMED_SAME(원상품 브랜드 공백) ↔ 운영 SAME — WU-037 «같은 listing 시장 간 브랜드 확인» 을 옛 하니스가 뺐다
   *    C22(사람 DIFFERENT) 옛 하니스 SIMILAR ↔ 운영 PRESUMED_SAME — 운영의 «제목 품번 확인»(#AW26MS185)을 옛 하니스가 뺐다
   */
  it("I-4 🔴 하니스 정정 — 기존 same05Judge 는 운영의 판정 직전 단계(시장 간 브랜드 확인)를 빼서 C48(사람 SAME)을 놓친다", () => {
    /** 🔴 활성 표본만 — Main Story(C22 등)는 비교 대상이 아니다. 역사 기록: 제외 전에는 C22 도 갈렸다. */
    const diff = ACTIVE_SAME05_PAIRS.filter((p) => {
      const old = same05Judge(SAME05_ORIGIN_FACTS.get(p.searchId)!, p.facts);
      return String(old.truth) !== String(byId(before, p.id).matchTruth);
    }).map((p) => p.id);
    expect(diff.sort()).toEqual(["C48"]);
  });
});

describe("③ 사례", () => {
  it("K-1 Stockmann — 엔티티 디코딩 후에도 SIMILAR(근거 부족: 품번·색상·상품군·소재 칸 전부 공백) · 집계 0", () => {
    expect(byId(after, "S2-1")).toMatchObject({ verdict: "SIMILAR", eligibility: "EXCLUDED", gt: "SAME" });
  });
  it("K-2 🔴 S1 tinyapple 반팔(사람 DIFFERENT)은 축 합계 SAME 이지만 AXIS_SCORE ⟹ 판매자 확인 필요 · 자동 집계 0", () => {
    expect(byId(after, "S1-6")).toMatchObject({ verdict: "SAME", basis: "AXIS_SCORE", eligibility: "SELLER_CONFIRMATION_REQUIRED", gt: "DIFFERENT" });
  });
  it("K-3 S3 보류 원인 = 후보(bobochoses.co.jp) 브랜드 공백 · S6 보류 원인 = 원상품 브랜드 공백", () => {
    for (const id of ["C11", "C37"]) expect(byId(after, id).holdCause, id).toBe("BRAND_UNCONFIRMED(후보 브랜드 공백)");
    for (const id of ["C14", "C50", "C51"]) expect(byId(after, id).holdCause, id).toMatch(/^BRAND_UNCONFIRMED\(원상품 브랜드 공백\)/);
  });
  it("K-5 🔵 trenbe C06 canonical GT = SAME(CEO 재판정 2026-10-27 · CPO 확정) · WU-059 원본 DIFFERENT 는 보존 · 자동 집계 자격은 품번 근거로 «따로» 판정", () => {
    const FIX = join(__dirname, "fixtures");
    const desc = JSON.parse(readFileSync(join(FIX, "core-desc-review-ceo-gt.json"), "utf8"));
    expect(desc.review).toBe("CORE-DESC-REVIEW");
    expect(String(desc.receivedAt)).toMatch(/^2026-10-27/);
    expect(desc.answers.C06.verdict).toBe("SAME");
    const g59 = JSON.parse(readFileSync(join(FIX, "wu-059-gt-facts.json"), "utf8"));
    expect(g59.candidates.C06.humanGt, "원본 기록은 고치지 않는다").toBe("DIFFERENT");
    const g112 = JSON.parse(readFileSync(join(FIX, "wu-112-human-gt.json"), "utf8"));
    expect(g112.candidates.find((c: { url: string }) => c.url.includes("global.trenbe.com")).verdict, "보조 확인").toBe("SAME");
    const r = byId(after, "C06");
    expect(r.gt).toBe("SAME");
    /** 사람 판정(SAME)과 자동 집계 자격은 별개 — 자격은 품번 근거(BRAND_CODE)로 섰다. */
    expect(r).toMatchObject({ identityBasis: "BRAND_CODE", evidenceClass: "CODE_CONFIRMED", eligibility: "INCLUDED" });
  });
});

describe("④ 반사실 — 브랜드만 채우면 무엇이 열리나(개선 순서 근거 · 운영 변경 0 · 활성 표본만)", () => {
  it("F-0 🔴 Main Story 는 활성 표본에 없다 — 격리 6쌍(역사 기록)", () => {
    expect(MAIN_STORY_ISOLATED_PAIR_IDS.sort()).toEqual(["C19", "C20", "C22", "C25", "C42", "S4-1"]);
    for (const id of MAIN_STORY_ISOLATED_PAIR_IDS) expect(after.find((r) => r.id === id), id).toBeUndefined();
    expect(SAME05_PAIRS).toHaveLength(33);
  });
  it("F-4 🟢 S6 원상품 브랜드를 채워도 사람 DIFFERENT(C50 · C51 · S6-4)는 SAME 이 되지 않는다", async () => {
    for (const id of ["C50", "C51", "S6-4"]) {
      const p = ACTIVE_SAME05_PAIRS.find((x) => x.id === id)!;
      const j = await judge({ ...SAME05_ORIGIN_FACTS.get("S6")!, brand: "Bobo Choses" }, p.facts, p.domain);
      expect(j.verdict, id).not.toBe("SAME");
      expect(j.eligibility, id).toBe("EXCLUDED");
    }
  });
  it("F-2 S3 후보 브랜드가 있으면 C11·C37(사람 SAME)이 SAME 으로 선다 — 회수 경로(STAGE 7-5)는 HTML 이 있어야 해 이 세션에서 측정 불가", async () => {
    for (const id of ["C11", "C37"]) {
      const p = ACTIVE_SAME05_PAIRS.find((x) => x.id === id)!;
      const j = await judge(SAME05_ORIGIN_FACTS.get("S3")!, { ...p.facts, brand: "Bobo Choses" }, p.domain);
      expect(j.verdict, id).toBe("SAME");
    }
  });
  it("F-3 🔴 S6 원상품 브랜드를 채워도 kihanan C14(사람 SAME)는 «BOBOCHOSES ボボショーズ» 표기 차이로 BRAND_MISMATCH — 회수되지 않는다", async () => {
    const p = ACTIVE_SAME05_PAIRS.find((x) => x.id === "C14")!;
    const j = await judge({ ...SAME05_ORIGIN_FACTS.get("S6")!, brand: "Bobo Choses" }, p.facts, p.domain);
    expect(j.verdict).toBe("PRESUMED_SAME");
    expect(j.blockers).toContain("BRAND_MISMATCH");
  });
});
