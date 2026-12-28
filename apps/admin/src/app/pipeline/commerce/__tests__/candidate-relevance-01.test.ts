import { describe, expect, it } from "vitest";
import { candidateRelevance, isWeakCandidateRow, titleCarriesOriginBrand } from "../candidate-relevance";
import { selectReviewQueue } from "../mi-same-candidates";
import PROD from "./fixtures/candidate-relevance-01-production.json";

/**
 * 🔵 CANDIDATE-RELEVANCE-01(CPO 2026-12-28) — 약한 후보 «관련성 최소 기준».
 * 입력은 Production 약한 후보 60건 원문(Batch 1~3 · 2026-12-27 · 읽기 전용 덤프)이다.
 */
type P = (typeof PROD)[number];
const row = (p: P) =>
  ({
    discoveredUrl: `https://${p.d}/${encodeURIComponent(p.title ?? "")}`,
    domain: p.d,
    title: p.title,
    market: p.market,
    crossSellerVerdict: "SIMILAR",
    crossSellerBlockers: p.crossSellerBlockers,
    crossSellerConflicts: [],
    matchReasons: p.matchReasons,
    matchTruth: null,
    priceTier: null,
  }) as never;
const rel = (p: P) => candidateRelevance(row(p), { brand: p.originBrand });
const find = (frag: string) => PROD.find((p) => (p.title ?? "").includes(frag))!;

describe("A. 무관 후보는 검토 대기에서 빠진다", () => {
  it.each([
    ["프로그래머 키보드", "브랜드·유형·상품명 근거 0 — 키보드 ↔ 아동 비니"],
    ["렉스 방한 부츠", "다른 브랜드 명확"],
    ["쎄미(SSEMI)", "다른 브랜드 명확(TAO 카디건)"],
    ["Merry Flowers Swimsuit", "해외 · 다른 브랜드(Batch 2 잡음)"],
    ["Multi Flower Swimsuit", "해외 · 다른 브랜드(Batch 2 잡음)"],
    ["Julieta Swimwear", "다른 브랜드(미포넷)"],
  ])("%s → EXCLUDE (%s)", (frag) => {
    expect(rel(find(frag))).toBe("EXCLUDE");
  });
  it("상품 유형이 명확히 다르면(CATEGORY) 제외", () => {
    expect(rel(find("Nautical Boy Navy Blue Knitted Sailor"))).toBe("EXCLUDE");
    /** 🔴 브랜드가 같아도 유형이 명확히 다르면 제외 — 브랜드 축이 이 판단을 덮지 않는다. */
    const p = { ...find("[미니로디니]ET 패치 럭비셔츠"), crossSellerBlockers: ["CATEGORY"] };
    expect(rel(p)).toBe("EXCLUDE");
  });
});

describe("B. 정상 국내 한국어 후보는 남는다", () => {
  it.each([
    ["[미니로디니]ET 패치 럭비셔츠"],
    ["[헬로시모네]트위기 터틀넥"], // 🔴 색상만 다르다 — 자동 제외 0
    ["[타오]포니 비니"], // 🔴 색상만 다르다
    ["[타오]RACOON 가디건"], // 🔴 시즌만 다르다
    ["[루이스미샤]로지 원피스"],
  ])("%s → KEEP", (frag) => {
    expect(rel(find(frag))).toBe("KEEP");
  });
  it("🔴 BRAND_MISMATCH 가 찍혀도 제목에 원상품 브랜드가 있으면 남는다 — 29cm 「윙켄(WYNKEN)」", () => {
    const p = find("윙켄 NY치노스커트");
    expect(p.crossSellerBlockers).toContain("BRAND_MISMATCH");
    expect(rel(p)).toBe("KEEP");
  });
  it("한글 별칭으로도 원상품 브랜드를 읽는다(등록된 별칭)", () => {
    expect(titleCarriesOriginBrand("[보보쇼즈] 롱삭스", "Bobo Choses")).toBe(true);
    expect(titleCarriesOriginBrand("롱삭스", "Bobo Choses")).toBe(false);
  });
});

describe("C. 브랜드 불명 + 유형·상품명 근거 → HOLD(남긴다)", () => {
  it("브랜드 미확인이지만 카테고리 일치가 있으면 HOLD", () => {
    const p = { ...find("프로그래머 키보드"), crossSellerBlockers: ["CANDIDATE_BRAND_UNCONFIRMED"], matchReasons: ["모델명 유사도 0%", "카테고리 일치"] };
    expect(rel(p)).toBe("HOLD");
  });
});

describe("D. 실데이터 전수 — 사람이 볼 가치 있는 후보만 남긴다", () => {
  it("국내 21건 중 무관 5건 제외 · 해외 잡음 전부 제외", () => {
    const kr = PROD.filter((p) => p.market === "KR");
    const krExcluded = kr.filter((p) => rel(p) === "EXCLUDE").map((p) => p.d);
    expect(kr.length).toBe(21);
    expect(krExcluded.sort()).toEqual(["29cm.co.kr", "donokids.com", "eqlstore.com", "freeship.co.kr", "m.fashionplus.co.kr"]);
    const os = PROD.filter((p) => p.market === "OVERSEAS");
    expect(os.every((p) => rel(p) === "EXCLUDE")).toBe(true);
  });
  it("검토 대기 선별기가 그 기준을 실제로 쓴다", () => {
    const keyboard = find("프로그래머 키보드");
    const et = find("[미니로디니]ET 패치 럭비셔츠");
    const q = selectReviewQueue([row(keyboard), row(et)], "ALL", { brand: "Mini Rodini", title: et.originTitle });
    expect(q.map((x) => x.row.title)).toEqual([et.title]);
  });
  it("🔴 정식 판정 행은 이 기준을 타지 않는다", () => {
    expect(isWeakCandidateRow({ matchTruth: "TEXT_CONFIRMED", priceTier: null } as never)).toBe(false);
    expect(isWeakCandidateRow({ matchTruth: null, priceTier: "COMPARISON" } as never)).toBe(false);
    expect(isWeakCandidateRow({ matchTruth: null, priceTier: null } as never)).toBe(true);
  });
});
