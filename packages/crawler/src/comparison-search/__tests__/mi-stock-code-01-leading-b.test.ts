import { describe, expect, it } from "vitest";
import {
  brandConfirmedForCodeNormalization,
  confirmBrandCodeInEvidence,
  confirmBrandCodeInEvidenceNormalized,
} from "../domestic-identifiers";
import { withConfidence } from "../match";
import { compareModelCode } from "../model-code";
import { productFactsFromListing } from "../seller-facts";
import type { ComparisonCandidate, ComparisonQuery } from "../types";

/**
 * 🔵🔵 MI-STOCK-CODE-01 STEP 2 — 품번 앞 `B` 한 글자 표기 차이(CPO 조건부 승인 2026-12-13).
 *
 * 실측(Production candidate_reviews · 2026-12-13):
 *   B226AC114 ↔ donokids 「[[보보쇼즈] Bobo Choses Bolder half zipped sweatshirt #226AC114 #branded]」
 *   B226AC009 ↔ donokids 「[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]」
 *   두 건 다 「품번증거=unavailable」 → SIMILAR / TEXT_CONFIRMED 로 떨어졌다.
 */
const T114 = "[[보보쇼즈] Bobo Choses Bolder half zipped sweatshirt #226AC114 #branded]";
const T009 = "[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]";
const yes = { brandConfirmed: true };

describe("① owner — 조건을 모두 갖췄을 때만 정규화한다", () => {
  it("B 를 뺀 표기 + 브랜드 일치 → 원본 품번 그대로 + 정규화 기록", () => {
    const r = confirmBrandCodeInEvidenceNormalized("B226AC114", { title: T114 }, yes);
    expect(r).toEqual({
      code: "B226AC114",
      source: "TITLE",
      normalization: { rule: "LEADING_B", originCode: "B226AC114", candidateToken: "226AC114" },
    });
  });
  it("정확 일치가 먼저다 — 정규화 기록이 남지 않는다", () => {
    const r = confirmBrandCodeInEvidenceNormalized("B226AC114", { title: "Bobo Choses B226AC114" }, yes);
    expect(r?.normalization).toBeNull();
    expect(r?.code).toBe("B226AC114");
  });
  it("🔴 브랜드가 확인되지 않으면 정규화하지 않는다", () => {
    expect(confirmBrandCodeInEvidenceNormalized("B226AC114", { title: T114 }, { brandConfirmed: false })).toBeNull();
  });
  it("🔴 부분 일치는 걸리지 않는다", () => {
    expect(confirmBrandCodeInEvidenceNormalized("B226AC114", { title: "Bobo #226AC1140" }, yes)).toBeNull();
    expect(confirmBrandCodeInEvidenceNormalized("B226AC114", { title: "Bobo #1226AC114" }, yes)).toBeNull();
  });
  it("🔴 다른 접두어로 바꾼 표기는 걸리지 않는다(임의 접두어 제거 금지)", () => {
    expect(confirmBrandCodeInEvidenceNormalized("B226AC114", { title: "Bobo #X226AC114" }, yes)).toBeNull();
    expect(confirmBrandCodeInEvidenceNormalized("B226AC114", { title: "Bobo #A226AC114" }, yes)).toBeNull();
  });
  it("🔴 원본이 B+숫자로 시작하지 않으면 시도하지 않는다", () => {
    expect(confirmBrandCodeInEvidenceNormalized("AW26MS185", { title: "Main #W26MS185" }, yes)).toBeNull();
    expect(confirmBrandCodeInEvidenceNormalized("BA12345C", { title: "x #A12345C" }, yes)).toBeNull();
  });
  it("🔴 B 를 빼고 남는 것이 너무 짧거나 문자·숫자를 다 갖지 않으면 시도하지 않는다", () => {
    expect(confirmBrandCodeInEvidenceNormalized("B12A", { title: "x #12A" }, yes)).toBeNull();
    expect(confirmBrandCodeInEvidenceNormalized("B1234567", { title: "x #1234567" }, yes)).toBeNull();
  });
  it("기존 owner(`confirmBrandCodeInEvidence`)는 그대로 — 정규화하지 않는다", () => {
    expect(confirmBrandCodeInEvidence("B226AC114", { title: T114 })).toBeNull();
  });
  it("반환 값은 compareModelCode 에서 exact 다(값 공간 보존)", () => {
    const r = confirmBrandCodeInEvidenceNormalized("B226AC114", { title: T114 }, yes);
    expect(compareModelCode("B226AC114", r?.code ?? null)).toBe("exact");
  });
});

describe("② 브랜드 확인 — 후보 «페이지 브랜드 칸» 만 인정한다(CPO 보완 2026-12-13)", () => {
  it("페이지 브랜드 칸 == 원본 브랜드 → true", () => {
    expect(brandConfirmedForCodeNormalization("Bobo Choses", "BOBO CHOSES")).toBe(true);
  });
  it("페이지 브랜드 칸이 한글 등록부 표기(보보쇼즈) → true", () => {
    expect(brandConfirmedForCodeNormalization("Bobo Choses", "보보쇼즈")).toBe(true);
  });
  it("🔴 페이지 브랜드 칸이 비어 있으면 false — 제목에 브랜드가 있어도 인정하지 않는다", () => {
    expect(brandConfirmedForCodeNormalization("Bobo Choses", null)).toBe(false);
    expect(brandConfirmedForCodeNormalization("Bobo Choses", "")).toBe(false);
  });
  it("🔴 다른 브랜드 · 원본 브랜드 없음 → false", () => {
    expect(brandConfirmedForCodeNormalization("Bobo Choses", "Mini Rodini")).toBe(false);
    expect(brandConfirmedForCodeNormalization(null, "Bobo Choses")).toBe(false);
  });
});

describe("③ 운영 MI 경로(withConfidence) — donokids 실데이터 모양", () => {
  const originUrl = "https://bobochoses.com/en-kr/products/b226ac114-bobo-choses-bolder-half-zipped-sweatshirt";
  const query: ComparisonQuery = {
    title: "Bobo Choses Bolder half zipped sweatshirt",
    brand: "Bobo Choses",
    sourceUrl: originUrl,
    facts: { ...productFactsFromListing({ title: "Bobo Choses Bolder half zipped sweatshirt", url: originUrl, brand: "Bobo Choses" }), brandModelCode: "B226AC114" },
  };
  const cand = (title: string, pageBrand: string | null): ComparisonCandidate =>
    ({
      title,
      url: "https://www.donokids.com/shop/shopdetail.html?branduid=3363106&type=x&current_category=058",
      price: { amount: 168000, currency: "KRW" },
      facts: productFactsFromListing({ title, url: "https://www.donokids.com/shop/shopdetail.html?branduid=3363106", brand: pageBrand }),
    }) as unknown as ComparisonCandidate;

  it("🔴 donokids 실제 모양(페이지 브랜드 칸 없음) → 정규화하지 않는다 · 품번 축 없음", () => {
    const [r] = withConfidence(query, [cand(T114, null)]);
    expect(r!.facts?.brandModelCode).toBeNull();
    expect(r!.modelCodeNormalization).toBeUndefined();
    expect(r!.crossSellerAxes?.some((a) => a.axis === "MODEL_CODE") ?? false).toBe(false);
  });
  it("페이지 브랜드 칸이 원본 브랜드면 정규화 — MODEL_CODE 축과 근거가 남는다", () => {
    const [r] = withConfidence(query, [cand(T114, "Bobo Choses")]);
    expect(r!.facts?.brandModelCode).toBe("B226AC114");
    expect(r!.modelCodeNormalization).toEqual({ rule: "LEADING_B", originCode: "B226AC114", candidateToken: "226AC114" });
    expect(r!.crossSellerAxes?.some((a) => a.axis === "MODEL_CODE")).toBe(true);
    expect(r!.matchReasons?.some((m) => m.includes("품번 정규화") && m.includes("B226AC114") && m.includes("226AC114"))).toBe(true);
  });
  it("🔴 페이지 브랜드 칸이 다른 브랜드면 정규화하지 않는다", () => {
    const [r] = withConfidence(query, [cand(T114, "Mini Rodini")]);
    expect(r!.facts?.brandModelCode).toBeNull();
    expect(r!.modelCodeNormalization).toBeUndefined();
  });
});
