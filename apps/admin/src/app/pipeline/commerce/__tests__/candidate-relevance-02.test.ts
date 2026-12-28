import { describe, expect, it } from "vitest";
import { candidateRelevance, isSameBrandSpelling, titleCarriesOriginBrand } from "../candidate-relevance";
import { selectReviewQueue } from "../mi-same-candidates";
import B4 from "./fixtures/candidate-relevance-02-batch4.json";

/**
 * 🔵 CANDIDATE-RELEVANCE-02(CPO 2026-12-28 · PR#92) — Batch 4 에서 확인된 관련성 오판 2종을 «계약» 으로 막는다.
 *   ① 일반 낱말과 겹치는 브랜드(「Rice」) — 제목에 그 낱말이 있다는 이유만으로 브랜드 일치를 인정하지 않는다
 *   ② 같은 브랜드의 다른 표기(「Konges Sløjd」·「Konges Slojd」·「콩제슬래드」)를 누락하지 않는다
 * 입력은 Production Batch 4 국내·시장 미확정 약한 후보 17건 원문(2026-12-28 · 읽기 전용 덤프)이다.
 * 🔴 KEEP 은 «검토 대기에 세운다» 일 뿐이다 — SAME 확정·가격 집계 자격과 무관하다.
 */
type P = (typeof B4)[number];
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
const find = (frag: string) => {
  const p = B4.find((x) => (x.title ?? "").includes(frag));
  if (!p) throw new Error(`fixture 에 없다: ${frag}`);
  return p;
};

describe("A. Rice 오탐 — 일반 낱말 브랜드는 제목 포함만으로 브랜드 근거가 되지 않는다", () => {
  const kellogg = find("켈로그 라이스 크리스피");
  it("실데이터 — 상류가 「브랜드 일치(제목 내 확인)」를 붙였지만 그것만으로 남기지 않는다", () => {
    expect(kellogg.originBrand).toBe("Rice");
    expect(kellogg.matchReasons).toContain("브랜드 일치(제목 내 확인)");
    expect(rel(kellogg)).toBe("EXCLUDE");
  });
  it("「KELLOGG'S RICE KRISPIES」의 RICE 는 브랜드로 읽지 않는다", () => {
    expect(titleCarriesOriginBrand(kellogg.title, "Rice")).toBe(false);
  });
  it("🔴 과잉 필터 금지 — 브랜드 표기 자리(맨 앞 · [ ] · ( ))의 1단어 브랜드는 인정한다", () => {
    expect(titleCarriesOriginBrand("Rice melamine bowl with lid", "Rice")).toBe(true);
    expect(titleCarriesOriginBrand("[Rice] 멜라민 그릇", "Rice")).toBe(true);
    expect(titleCarriesOriginBrand("윙켄(WYNKEN) 윙켄 NY포엣보머자켓", "Wynken")).toBe(true);
    expect(titleCarriesOriginBrand("LIEWOOD KAI tritan straw cup", "Liewood")).toBe(true);
  });
  it("🔴 독립적인 상품 근거가 있으면 브랜드가 불명이어도 HOLD 로 남는다(제외 아님)", () => {
    const p = { ...kellogg, matchReasons: ["모델명 유사도 0%", "브랜드 일치(제목 내 확인)", "카테고리 일치"] };
    expect(rel(p)).toBe("HOLD");
  });
  it("필드에서 온 「브랜드 일치」(제목 내 확인 아님)는 그대로 브랜드 근거다", () => {
    expect(rel({ ...kellogg, matchReasons: ["브랜드 일치"] })).toBe("KEEP");
  });
});

describe("B·C. Konges Sløjd — 한글 음역 · 악센트 · 별칭 사전 키 차이를 같은 브랜드로 읽는다", () => {
  it("B. 등록 한글 별칭 「콩제슬래드」를 원상품 「Konges Sløjd」의 브랜드 근거로 인식한다", () => {
    expect(titleCarriesOriginBrand("WN26[콩제슬래드]쉬나 리본 원피스", "Konges Sløjd")).toBe(true);
  });
  it("C. Sløjd ↔ Slojd 는 같은 표기다", () => {
    expect(isSameBrandSpelling("Konges Sløjd", "Konges Slojd")).toBe(true);
    expect(titleCarriesOriginBrand("Konges Slojd 멜빵바지", "Konges Sløjd")).toBe(true);
    expect(titleCarriesOriginBrand("Konges Sløjd 멜빵바지", "Konges Slojd")).toBe(true);
  });
  it("C. 사전 키의 부가 단어(「Konges Slojd Clothing」) 때문에 정식 표기가 누락되지 않는다", () => {
    expect(isSameBrandSpelling("Konges Sløjd", "Konges Slojd Clothing")).toBe(true);
  });
  it("🔴 1단어 접두는 같은 브랜드가 아니다 — 「Mini」 ⊄ 「Mini Rodini」", () => {
    expect(isSameBrandSpelling("Mini", "Mini Rodini")).toBe(false);
    expect(isSameBrandSpelling("Konges", "Konges Slojd Clothing")).toBe(false);
  });
});

describe("D·E. Batch 4 실제 후보가 검토 대기에 보존된다(SAME 확정 아님)", () => {
  it("D. NUKA 자켓 — BRAND_MISMATCH 가 찍혀 있어도 KEEP · 상품 유형 근거(카테고리 일치) 있음", () => {
    const p = find("[콩제슬래드]NUKA 자켓");
    expect(p.crossSellerBlockers).toContain("BRAND_MISMATCH");
    expect(p.matchReasons).toContain("카테고리 일치");
    expect(rel(p)).toBe("KEEP");
  });
  it("E. 같은 브랜드 원피스 — 원상품 Ditzy Dress ↔ 후보 원피스(카테고리 일치) → KEEP", () => {
    const p = find("[콩제슬래드]쉬나 리본 원피스");
    expect(p.originTitle).toContain("Dress");
    expect(p.matchReasons).toContain("카테고리 일치");
    expect(rel(p)).toBe("KEEP");
  });
  it("kids-world 「Konges Sløjd 멜빵바지 … 뤽 … 블루 스트라이프」 → KEEP", () => {
    expect(rel(find("멜빵바지 - 데님 - 뤽"))).toBe("KEEP");
  });
  it("🔴 보존은 정식 판정 칸을 만들지 않는다 — 검토 대기 행에 matchTruth·priceTier 가 생기지 않는다", () => {
    const p = find("[콩제슬래드]NUKA 자켓");
    const r = row(p) as { matchTruth: unknown; priceTier: unknown };
    rel(p);
    expect(r.matchTruth).toBeNull();
    expect(r.priceTier).toBeNull();
  });
});

describe("F. 정상 한글 음역 후보 회귀", () => {
  it.each([["[루이스미샤]로지 원피스"], ["[타오]애플앤트 코튼팬츠"], ["Mini A ture Zinc Purple"]])("%s → KEEP", (frag) => {
    expect(rel(find(frag))).toBe("KEEP");
  });
});

describe("G. 무관 후보 회귀", () => {
  it.each([
    ["실리콘몰드"],
    ["사각용기세트"],
    ["데상트 레플리카 후리스"],
    ["데이트룩, 하객룩"],
    ["번개장터"],
    ["트렌비"],
    ["레페토 - 공식 온라인 스토어"],
  ])("%s → EXCLUDE", (frag) => {
    expect(rel(find(frag))).toBe("EXCLUDE");
  });
});

describe("H. 전수 — Batch 4 국내·시장 미확정 17건", () => {
  it("KEEP 6 · EXCLUDE 11 (수정 전: KEEP 5 · EXCLUDE 12 — Rice 1건 빠지고 Konges 2건 들어옴)", () => {
    const keep = B4.filter((p) => rel(p) !== "EXCLUDE").map((p) => p.d);
    expect(keep.length).toBe(6);
    expect(B4.length - keep.length).toBe(11);
  });
  it("검토 대기 선별기가 그 기준을 실제로 쓴다 — 켈로그는 빠지고 NUKA 자켓은 선다", () => {
    const nuka = find("[콩제슬래드]NUKA 자켓");
    const q1 = selectReviewQueue([row(nuka)], "ALL", { brand: nuka.originBrand, title: nuka.originTitle });
    expect(q1.map((x) => x.row.title)).toEqual([nuka.title]);
    const kellogg = find("켈로그 라이스 크리스피");
    const q2 = selectReviewQueue([row(kellogg)], "ALL", { brand: kellogg.originBrand, title: kellogg.originTitle });
    expect(q2).toEqual([]);
  });
});
