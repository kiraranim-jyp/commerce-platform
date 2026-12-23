import { describe, expect, it } from "vitest";
import { buildCoreTitleTokens, type ProductFacts } from "@commerce/shared";
import { compareCrossSellerProducts } from "../cross-seller";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 IDENTITY-CODE-01 — 브랜드+상품명이 같아도 **서로 다른 명시적 품번** 이면 자동 SAME 이 아니다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * CPO 결정(2026-12-23). 실측 오판:
 *   원상품  Bobo Choses Embossed T-shirt **B226AC110** — 공식몰(bobochoses.com) EUR 50
 *   후보    junioredition 「Bobo Choses Embossed T-Shirt by Bobo Choses」 **B226AC111** — 공식몰 EUR 28
 *   사람 판정 SIMILAR · 시스템 SAME(브랜드+상품명) · 해외 참고가격 최저 GBP 22.2 로 들어갔다
 *
 * 규칙:
 *   ⒜ 같은 품번 체계·같은 라인에서 일련번호만 다르고, 공식몰(신뢰 원본)이 그 품번을 쓴다 ⟹ CONFLICT(EXCLUDE)
 *   ⒝ 같은 모양인데 공식몰 근거가 없다 ⟹ 보류(`MODEL_CODE_SERIAL`)
 *   ⒞ 품번 일치 · 아동↔베이비 라인 · 시즌 차이 · 품번 없음 ⟹ **기존 판정 그대로**
 */

function facts(over: Partial<ProductFacts> & { title: string; brand: string | null }): ProductFacts {
  return {
    sourceUrl: "https://shop.example.com/products/x",
    urlSlug: null,
    brandModelCode: null,
    sellerSku: null,
    coreTitleTokens: buildCoreTitleTokens(over.title, [over.brand]),
    categoryText: "T-shirts",
    colorText: null,
    materialText: "Organic Cotton 100%",
    fitText: null,
    ageRangeText: null,
    sizeLabels: [],
    audienceSignals: ["children"],
    imageUrls: [],
    ...over,
  } as unknown as ProductFacts;
}

const OFFICIAL_ORIGIN = facts({
  sourceUrl: "https://bobochoses.com/products/embossed-t-shirt",
  brand: "Bobo Choses",
  title: "Embossed T-shirt",
  brandModelCode: "B226AC110",
});
const RESELLER_ORIGIN = facts({
  sourceUrl: "https://www.example-kids.co.uk/products/embossed-t-shirt",
  brand: "Bobo Choses",
  title: "Bobo Choses Embossed T-shirt",
  brandModelCode: "B226AC110",
});
const JUNIOR_AC111 = facts({
  sourceUrl: "https://junioredition.com/products/bobo-choses-embossed-t-shirt-by-bobo-choses",
  brand: "Bobo Choses",
  title: "Bobo Choses Embossed T-Shirt by Bobo Choses",
  brandModelCode: "B226AC111",
});

const blockerNames = (m: ReturnType<typeof compareCrossSellerProducts>) => m.blockers.map((b) => b.blocker);

describe("IDENTITY-CODE-01 ⒜ 공식몰 근거 + 같은 라인 다른 일련번호 ⟹ EXCLUDE", () => {
  it("A-1 🔴 AC110(공식몰) ↔ AC111 은 CONFLICT 다(가격 tier EXCLUDED 의 입력)", () => {
    const m = compareCrossSellerProducts(OFFICIAL_ORIGIN, JUNIOR_AC111);
    expect(m.verdict, JSON.stringify(m.reasons)).toBe("CONFLICT");
    expect(m.identityBasis).toBeNull();
    expect(m.conflicts.map((c) => c.conflict)).toContain("MODEL_CODE");
    expect(JSON.stringify(m.reasons)).toContain("브랜드 공식몰 기준 서로 다른 상품");
  });

  it("A-2 🔴 방향이 바뀌어도 같은 답이다(후보 쪽이 공식몰)", () => {
    const officialCandidate = facts({ ...OFFICIAL_ORIGIN, brandModelCode: "B226AC111" });
    const m = compareCrossSellerProducts(RESELLER_ORIGIN, officialCandidate);
    expect(m.verdict).toBe("CONFLICT");
    expect(compareCrossSellerProducts(officialCandidate, RESELLER_ORIGIN).verdict).toBe("CONFLICT");
  });
});

describe("IDENTITY-CODE-01 ⒝ 별도 상품 근거 없음 ⟹ HOLD", () => {
  it("B-1 🟡 공식몰 아님 · 브랜드+상품명 일치 · 다른 일련번호 ⟹ SAME 도 CONFLICT 도 아니다(보류)", () => {
    const m = compareCrossSellerProducts(RESELLER_ORIGIN, JUNIOR_AC111);
    expect(m.verdict, JSON.stringify(m.reasons)).not.toBe("SAME");
    expect(m.verdict).not.toBe("CONFLICT");
    expect(m.identityBasis).toBeNull();
    expect(blockerNames(m)).toContain("MODEL_CODE_SERIAL");
    /** 🔴 품번 차이는 지우지 않는다. */
    expect(m.conflicts.map((c) => c.conflict)).toContain("MODEL_CODE");
  });

  it("B-2 🟡 색상까지 다르면 — 기존 조합은 SAME 이었다 — 이제 보류이고 SAME 이 아니다", () => {
    const m = compareCrossSellerProducts(
      facts({ ...RESELLER_ORIGIN, colorText: "white" }),
      facts({ ...JUNIOR_AC111, colorText: "pink" }),
    );
    expect(m.verdict).not.toBe("SAME");
    expect(m.verdict).not.toBe("CONFLICT");
    expect(blockerNames(m)).toContain("MODEL_CODE_SERIAL");
  });
});

describe("IDENTITY-CODE-01 ⒞ 기존 경로는 그대로다", () => {
  it("C-1 🟢 같은 품번 ⟹ 기존 SAME(브랜드+품번) 유지 — 공식몰이어도", () => {
    const m = compareCrossSellerProducts(OFFICIAL_ORIGIN, facts({ ...JUNIOR_AC111, brandModelCode: "B226AC110" }));
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).not.toBeNull();
    expect(blockerNames(m)).not.toContain("MODEL_CODE_SERIAL");
  });

  it("C-2 🟢 아동 AC ↔ 베이비 AB(라인 문자가 다르다) ⟹ 기존 SAME(브랜드+상품명) 유지 — 공식몰이어도", () => {
    const origin = facts({
      sourceUrl: "https://bobochoses.com/products/hug-hairy-monster-t-shirt",
      brand: "Bobo Choses",
      title: "Hug Hairy Monster T-shirt",
      brandModelCode: "B226AC009",
    });
    const baby = facts({
      brand: "Bobo Choses",
      title: "Bobo Choses Baby Hug Hairy Monster T-Shirt",
      brandModelCode: "B226AB040",
      audienceSignals: ["baby"],
    });
    const m = compareCrossSellerProducts(origin, baby);
    expect(m.verdict, JSON.stringify(m.reasons)).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_NAME");
    expect(blockerNames(m)).not.toContain("MODEL_CODE_SERIAL");
  });

  it("C-3 🟢 시즌만 다르다(B126 ↔ B226) ⟹ 이 규칙은 발화하지 않는다(기존 판정 유지)", () => {
    const m = compareCrossSellerProducts(OFFICIAL_ORIGIN, facts({ ...JUNIOR_AC111, brandModelCode: "B126AC110" }));
    expect(m.verdict).toBe("SAME");
    expect(blockerNames(m)).not.toContain("MODEL_CODE_SERIAL");
  });

  it("C-3b 🟢 일련번호 자릿수가 다르다(AC110 ↔ AC12) ⟹ 같은 체계 근거가 없어 발화하지 않는다(기존 판정 유지)", () => {
    const m = compareCrossSellerProducts(OFFICIAL_ORIGIN, facts({ ...JUNIOR_AC111, brandModelCode: "B226AC12" }));
    expect(m.verdict).toBe("SAME");
    expect(blockerNames(m)).not.toContain("MODEL_CODE_SERIAL");
  });

  it("C-4 🟢 후보에 품번이 없다 ⟹ 기존 판정 유지(브랜드+상품명 SAME)", () => {
    const m = compareCrossSellerProducts(OFFICIAL_ORIGIN, facts({ ...JUNIOR_AC111, brandModelCode: null }));
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_NAME");
  });

  it("C-5 🔴 상품명이 다르면 — 원래 CONFLICT — 그대로 CONFLICT 다", () => {
    const m = compareCrossSellerProducts(
      RESELLER_ORIGIN,
      facts({
        ...JUNIOR_AC111,
        title: "Bobo Choses Booty Ghosts T-Shirt",
        coreTitleTokens: buildCoreTitleTokens("Bobo Choses Booty Ghosts T-Shirt", ["Bobo Choses"]),
      }),
    );
    expect(m.verdict).toBe("CONFLICT");
  });
});

describe("IDENTITY-CODE-01 ⒟ 사람 DIFFERENT/SIMILAR 기록은 SAME 으로 승격되지 않는다", () => {
  /** 🔴 실측 사람 판정 SIMILAR(=동일상품 아님) 쌍. 공식몰 근거가 있든 없든 SAME 이 아니어야 한다. */
  it("D-1 🔴 AC110 ↔ AC111 은 어떤 원본에서도 SAME 이 아니다", () => {
    for (const origin of [OFFICIAL_ORIGIN, RESELLER_ORIGIN]) {
      expect(compareCrossSellerProducts(origin, JUNIOR_AC111).verdict).not.toBe("SAME");
      expect(compareCrossSellerProducts(JUNIOR_AC111, origin).verdict).not.toBe("SAME");
    }
  });
});

describe("IDENTITY-CODE-02 — 근거 문구가 Evidence 와 일치한다(판정 불변)", () => {
  const AGE = "연령 라인 차이 가능성";
  const text = (m: ReturnType<typeof compareCrossSellerProducts>) =>
    JSON.stringify([...m.reasons, ...m.blockers.map((b) => b.detail)]);

  it("T-1 🔴 AC110 ↔ AC111(같은 라인) — 연령 라인 문구가 없고 같은 라인의 다른 품번이라고 적는다", () => {
    const m = compareCrossSellerProducts(RESELLER_ORIGIN, JUNIOR_AC111);
    expect(text(m)).not.toContain(AGE);
    expect(text(m)).toContain("같은 라인의 서로 다른 품번");
    /** 판정은 IDENTITY-CODE-01 그대로(보류). */
    expect(m.verdict).not.toBe("SAME");
    expect(blockerNames(m)).toContain("MODEL_CODE_SERIAL");
    expect(blockerNames(m)).toContain("MODEL_CODE_AGE_LINE");
  });

  it("T-2 🟢 AC009 ↔ AB040(라인 문자가 다르다) — 기존 연령 라인 문구를 유지하고 판정도 SAME 그대로", () => {
    const origin = facts({ brand: "Bobo Choses", title: "Hug Hairy Monster T-shirt", brandModelCode: "B226AC009" });
    const baby = facts({
      brand: "Bobo Choses",
      title: "Bobo Choses Baby Hug Hairy Monster T-Shirt",
      brandModelCode: "B226AB040",
      audienceSignals: ["baby"],
    });
    const m = compareCrossSellerProducts(origin, baby);
    expect(text(m)).toContain(AGE);
    expect(m.verdict).toBe("SAME");
    expect(m.identityBasis).toBe("BRAND_NAME");
  });
});
