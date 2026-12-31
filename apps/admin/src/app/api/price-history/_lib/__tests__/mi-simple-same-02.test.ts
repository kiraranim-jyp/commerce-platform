/**
 * 🔵 MI-SIMPLE-SAME-02(CEO 결정 2026-12-31) — 브랜드 + 품번 + 상품명 키워드(한글 ↔ 영문 동의어) 포함률 ≥ 50%.
 * 후보 문자열은 운영 실데이터(croket · 포스티 · 럭스보이 · miniboutique) 그대로다.
 */
import { describe, expect, it } from "vitest";
import { judgeSimpleSame, SIMPLE_NAME_MATCH_MIN, simpleNameKeywords, simpleNameMatchRate } from "../simple-same-rule";
import { capOverseasCandidateList, OVERSEAS_LIST_MAX } from "../../../../pipeline/commerce/mi-same-candidates";

const HUG = { brand: "Bobo Choses", code: "B226AC009", title: "Hug Hairy Monster T-shirt", sourceUrl: "https://bobochoses.com/products/b226ac009-hug" };
const HIDDEN = { brand: "Bobo Choses", code: "B226AC038", title: "Hidden Monster sweatshirt", sourceUrl: "https://bobochoses.com/products/b226ac038" };

describe("N-1 한글 ↔ 영문 동의어", () => {
  it("한글 음역이 영문 대표어로 바뀐다(띄어쓰기 없어도)", () => {
    const k = simpleNameKeywords("보보쇼즈 허그헤어리몬스터 키즈긴팔티셔츠", "Bobo Choses");
    for (const w of ["hug", "hairy", "monster", "tshirt", "longsleeve"]) expect(k.has(w)).toBe(true);
  });
  it("🔴 한글이 자모로 풀리지 않는다(NFKD 함정)", () => {
    expect(simpleNameKeywords("히든 몬스터", "X").has("monster")).toBe(true);
  });
  it("영문 동의어 — tee · T-shirt → tshirt, crewneck → sweatshirt", () => {
    expect(simpleNameKeywords("Bobo Choses Logo Tee", "Bobo Choses").has("tshirt")).toBe(true);
    expect(simpleNameKeywords("Crewneck", "X").has("sweatshirt")).toBe(true);
  });
  it("브랜드 · 품번 · 브랜드 한글 표기는 키워드가 아니다", () => {
    const k = simpleNameKeywords("보보쇼즈 Bobo Choses B226AC009 Pop", "Bobo Choses", "B226AC009");
    expect([...k]).toEqual(["pop"]);
  });
});

describe("N-2 포함률 문턱 50%", () => {
  it("문턱은 0.5", () => expect(SIMPLE_NAME_MATCH_MIN).toBe(0.5));
  it("한글 제목 국내 후보도 동일(포스티)", () => {
    const c = { title: "보보쇼즈 히든 몬스터 스웨트 여아 맨투맨 B226AC038 421", url: "https://posty.kr/1", domain: "posty.kr" };
    expect(simpleNameMatchRate(HIDDEN, c)).toBe(1);
    expect(judgeSimpleSame(HIDDEN, c).same).toBe(true);
  });
  it("품번이 같아도 상품명 키워드가 50% 미만이면 동일 아님(miniboutique 25%)", () => {
    const c = { title: "[BOBO CHOSES]T-Shirt - B226AC009 - 미니부띠끄 miniboutique", url: "https://m.kr/1", domain: "m.kr" };
    expect(simpleNameMatchRate(HUG, c)).toBe(0.25);
    expect(judgeSimpleSame(HUG, c).same).toBe(false);
  });
  it("🔴 상품명이 같아도 품번이 없으면 동일 아님", () => {
    expect(judgeSimpleSame(HUG, { title: "Bobo Choses Hug Hairy Monster T-shirt", url: "https://s.com/1" }).same).toBe(false);
  });
});

describe("N-3 해외 목록 최대 10곳 · 재고 판매중 → 낮은 가격 순", () => {
  const mk = (soldOut: boolean | null, krw: number | null) => ({ row: { soldOut, priceKrwDerived: krw } });
  it("10곳 이하면 기존 순서 그대로", () => {
    const l = [mk(null, 50000), mk(false, 10000)];
    expect(capOverseasCandidateList(l)).toEqual(l);
  });
  it("10곳 초과면 판매중 확인이 먼저, 같은 단계는 싼 순, 품절은 맨 뒤", () => {
    const out = capOverseasCandidateList([mk(null, 50000), mk(true, 10000), mk(false, 90000), mk(false, 70000), mk(null, null)], 5 - 1);
    expect(out.map((x) => [x.row.soldOut, x.row.priceKrwDerived])).toEqual([[false, 70000], [false, 90000], [null, 50000], [null, null]]);
  });
  it("10곳을 넘지 않는다", () => {
    expect(OVERSEAS_LIST_MAX).toBe(10);
    expect(capOverseasCandidateList(Array.from({ length: 25 }, (_, i) => mk(null, 1000 + i))).length).toBe(10);
  });
});

describe("N-4 원가 줄 — 구매처 · 재고 미확인 표시", () => {
  const base = {
    verdictLabel: "판매 추천", verdictCode: "RECOMMENDED", domestic: null, overseas: null,
    recommendedPriceKrw: 133000, landedCostKrw: 76292, expectedFeePercent: 10,
    domesticFacts: { includedCount: 2, lowestKrw: 125500, basis: "EXACT", excluded: [] },
  };
  const cost = { amount: 45.5, currency: "EUR", exchangeRate: 1413, costKrw: 64292, landedKrw: 76292, unresolvedReason: null, originStock: "AVAILABLE" } as const;
  it("재고 모름 판매처를 원가로 쓰면 「재고 미확인」", async () => {
    const { buildDecisionCard } = await import("../../../../pipeline/commerce/judgement-summary");
    const rows = buildDecisionCard({ ...base, purchase: { ...cost, sellerDomain: "coscia.store", sellerSoldOut: null } } as never);
    expect(rows.find((r) => r.key === "cost")?.value).toContain("구매처 coscia.store(해외 동일상품 최저가 · 재고 미확인)");
  });
  it("판매중 확인이면 「판매중」, 원본 원가면 구매처 표시 없음", async () => {
    const { buildDecisionCard } = await import("../../../../pipeline/commerce/judgement-summary");
    expect(buildDecisionCard({ ...base, purchase: { ...cost, sellerDomain: "coscia.store", sellerSoldOut: false } } as never).find((r) => r.key === "cost")?.value).toContain("· 판매중)");
    expect(buildDecisionCard({ ...base, purchase: { ...cost } } as never).find((r) => r.key === "cost")?.value).not.toContain("구매처");
  });
});
