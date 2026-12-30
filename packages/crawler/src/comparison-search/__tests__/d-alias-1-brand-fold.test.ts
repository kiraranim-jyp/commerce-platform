import { describe, expect, it } from "vitest";
import { brandsCompatible, compareCrossSellerProducts } from "../cross-seller";
import { isKnownProductBrand, lookupBrandAlias } from "../brand-alias";
import { normalizeBrandKey } from "../../brand-resolver";
import { foldBrandLetters, resolveBrandIdentity, type ProductFacts } from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 D-ALIAS-1 — 브랜드 «ø → o» 접기 (CPO 제한 승인 2026-12-30)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측(Production 2026-12-30 · docs/CTO-BRAND-DEFECT-MEASURE-2026-12-30.md):
 *   원상품 `Konges Sløjd`(junioredition 12-27~28) ↔ 후보 `Konges Slojd`(folkberlin) · `KONGES SLOJD`(foretforet)
 *   ⟹ 같은 브랜드인데 거짓 BRAND_MISMATCH 6행 · 별칭 조회 null.
 *
 * 🔴 허용 범위: `ø/Ø` 접기 하나 · 별칭 조회와 브랜드 비교가 **같은** 함수(`foldBrandLetters`)를 쓴다.
 * 🔴 금지(아래 Negative 가 잠근다): 다른 글자 접기 · 접미사 제거 · 부분 일치 · 사전 변경 · 이스케이프 결함 혼합.
 */
function facts(over: Partial<ProductFacts>): ProductFacts {
  return {
    sourceUrl: "https://shop.example.com/products/x",
    urlSlug: null,
    brand: "Konges Sløjd",
    brandModelCode: null,
    sellerSku: null,
    title: "Ditzy Dress Dot",
    coreTitleTokens: ["ditzy", "dress", "dot"],
    categoryText: "Dresses",
    colorText: null,
    materialText: null,
    fitText: null,
    ageRangeText: null,
    sizeLabels: [],
    audienceSignals: ["children"],
    imageUrls: [],
    ...over,
  } as unknown as ProductFacts;
}
const brandBlockers = (r: { blockers?: { blocker: string }[] }) =>
  (r.blockers ?? []).map((b) => b.blocker).filter((b) => b.includes("BRAND"));

describe("D-ALIAS-1 · 문자 정규화 일관성", () => {
  it("P-1 접기는 ø/Ø 만 — 다른 글자는 그대로", () => {
    expect(foldBrandLetters("Konges Sløjd")).toBe("Konges Slojd");
    expect(foldBrandLetters("KONGES SLØJD")).toBe("KONGES SLOJD");
    for (const s of ["Hæst", "Ålborg", "Straße", "Pèpè Shoes"]) expect(foldBrandLetters(s)).toBe(s);
  });

  it("P-2 Identity 브랜드 비교 — Sløjd ↔ Slojd 표기 차이가 해소된다(Production 후보 표기 그대로)", () => {
    for (const cand of ["Konges Slojd", "KONGES SLOJD", "Konges Slojd Clothing", "Konges Sløjd Clothing AW26 30% Off"])
      expect(brandsCompatible("Konges Sløjd", cand), cand).toBe(true);
    expect(brandsCompatible("Konges Slojd Clothing", "Konges Sløjd")).toBe(true);
  });

  it("P-3 별칭 조회 — 사전 원문(`Konges Slojd Clothing`)과 ø 표기가 같은 키가 된다", () => {
    expect(lookupBrandAlias("Konges Sløjd Clothing")).toBe("콩제슬래드");
    expect(isKnownProductBrand("Konges Sløjd Clothing")).toBe(true);
    /** 🟢 기존 등록 표기는 불변. */
    expect(lookupBrandAlias("Konges Slojd Clothing")).toBe("콩제슬래드");
    expect(lookupBrandAlias("Pèpè Shoes")).toBe("페페");
    expect(lookupBrandAlias("Louise Misha")).toBe("루이스미샤");
  });

  it("P-4 Production 후보 재현 — folkberlin/foretforet 표기에서 BRAND_MISMATCH 가 사라진다 · 판정은 SAME 이 아니다", () => {
    const origin = facts({});
    for (const brand of ["Konges Slojd", "KONGES SLOJD"]) {
      const r = compareCrossSellerProducts(origin, facts({ brand, title: "Doll Stroller, Ditzy Dot", coreTitleTokens: ["doll", "stroller", "ditzy", "dot"] })) as any;
      expect(brandBlockers(r), brand).toEqual([]);
      expect(r.verdict, brand).not.toBe("SAME");
    }
  });

  it("P-5 표시값·원문은 바꾸지 않는다 — raw 보존", () => {
    expect(resolveBrandIdentity("Konges Sløjd").raw).toBe("Konges Sløjd");
    /** 집계 키(`normalizeBrandKey`)는 별도 owner 이고 이번 변경과 무관하게 그대로다. */
    expect(normalizeBrandKey("Konges Sløjd")).toBe("konges slojd");
  });
});

describe("D-ALIAS-1 · Negative — 허용 범위 밖은 막힌 채다", () => {
  it("N-1 접미사 제거 금지 — `Konges Sløjd` 단독은 별칭 사전 키(`…Clothing`)와 «다르다»", () => {
    expect(lookupBrandAlias("Konges Sløjd")).toBeUndefined();
    expect(isKnownProductBrand("Konges Sløjd")).toBe(false);
  });

  it("N-2 다른 브랜드는 여전히 불일치 — 무관 후보가 승격되지 않는다", () => {
    for (const cand of ["Moncler", "DKNY", "Petite Maison Kids", "Piccoli & Co", "Hugo Boss", "Kanz"])
      expect(brandsCompatible("Konges Sløjd", cand), cand).toBe(false);
    const r = compareCrossSellerProducts(facts({}), facts({ brand: "Monnalisa", title: "Polka Dot Dress", coreTitleTokens: ["polka", "dot", "dress"] })) as any;
    expect(brandBlockers(r)).toContain("BRAND_MISMATCH");
    expect(r.verdict).not.toBe("SAME");
  });

  it("N-3 부분 문자열·유사도 완화 0 — 글자 하나 다른 브랜드는 불일치", () => {
    expect(brandsCompatible("Konges Sløjd", "Konges Slajd")).toBe(false);
    expect(brandsCompatible("Konges Sløjd", "Kongs Slojd")).toBe(false);
  });

  it("N-4 다른 북유럽 글자는 접지 않는다(승인 범위 밖)", () => {
    expect(brandsCompatible("Hæst", "Haest")).toBe(false);
    expect(brandsCompatible("Straße Kids", "Strasse Kids")).toBe(false);
    /** (참고) `Å` 는 NFKD 로 분해되는 글자라 이번 변경 «이전부터» 같다고 본다 — 이 접기와 무관. */
  });

  it("N-5 이스케이프 결함(D-BRAND-ESCAPE)은 이번 수정에 섞지 않는다 — 여전히 불일치", () => {
    expect(brandsCompatible("Konges Sløjd", "Konges Sl\\u00f8jd")).toBe(false);
  });
});
