import { describe, expect, it } from "vitest";
import { buildCoreTitleTokens, type ProductFacts } from "@commerce/shared";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { deriveMatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import { priceTierFromLink } from "../../../domestic-price-sources/_lib/domestic-product-link";
import { summarizeCandidateOverseasPrices } from "../candidate-market";

/**
 * 🔵 IDENTITY-CODE-01 — **EXCLUDE 후보 가격은 해외 참고가격 최저값에 들어가지 않는다.**
 *
 * 실측: snapshot 304057bc(Embossed T-shirt B226AC110)의 해외 참고가격 최저 **GBP 22.2** 는
 * junioredition 의 **B226AC111**(공식몰에서 별개 상품) 가격이었다.
 * 🔴 MI 계산식은 바꾸지 않았다 — 판정(verdict → tier)이 바뀌어 기존 집계 규칙이 그 가격을 뺀다.
 * 운영 owner 순서: compareCrossSellerProducts → deriveMatchTruth → priceTierFromLink → summarize.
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

const ORIGIN = facts({
  sourceUrl: "https://bobochoses.com/products/embossed-t-shirt",
  brand: "Bobo Choses",
  title: "Embossed T-shirt",
  brandModelCode: "B226AC110",
});

function recordFor(candidate: ProductFacts, amount: number, sellerKey: string) {
  const m = compareCrossSellerProducts(ORIGIN, candidate);
  const truth = deriveMatchTruth("very_high", "unavailable", m.verdict, m.blockers, m.conflicts, false, m.identityBasis);
  const priceTier = priceTierFromLink({ matchTruth: truth, verified: false, crossSellerVerdict: m.verdict });
  return {
    verdict: m.verdict,
    record: {
      market: "OVERSEAS",
      currency: "GBP",
      amount,
      priceTier,
      sellerKey,
      verdict: m.verdict,
      blockers: m.blockers.map((b) => b.blocker),
    },
  };
}

describe("IDENTITY-CODE-01 — MI 해외 참고가격", () => {
  it("M-1 🔴 AC111(EXCLUDE) 가격 22.2 는 최저값에서 빠지고, 같은 품번 후보 가격만 남는다", () => {
    const ac111 = recordFor(
      facts({
        sourceUrl: "https://junioredition.com/products/bobo-choses-embossed-t-shirt-by-bobo-choses",
        brand: "Bobo Choses",
        title: "Bobo Choses Embossed T-Shirt by Bobo Choses",
        brandModelCode: "B226AC111",
      }),
      22.2,
      "junioredition.com",
    );
    const ac110 = recordFor(
      facts({
        sourceUrl: "https://other-kids.co.uk/products/bobo-choses-embossed-t-shirt",
        brand: "Bobo Choses",
        title: "Bobo Choses Embossed T-Shirt",
        brandModelCode: "B226AC110",
      }),
      42,
      "other-kids.co.uk",
    );
    expect(ac111.verdict).toBe("CONFLICT");
    expect(ac111.record.priceTier).toBe("EXCLUDED");
    expect(ac110.verdict).toBe("SAME");

    const summary = summarizeCandidateOverseasPrices([ac111.record, ac110.record] as never);
    expect(summary.byCurrency.GBP?.lowestAmount).toBe(42);
    expect(JSON.stringify(summary.byCurrency)).not.toContain("22.2");
    /** 🔴 관측은 지우지 않는다 — 「동일상품 아님」 건수는 그대로 남는다. */
    expect(summary.byPriceTier.EXCLUDED).toBe(1);
  });
});
