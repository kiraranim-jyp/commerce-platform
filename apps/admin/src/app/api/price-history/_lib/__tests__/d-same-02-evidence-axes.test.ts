import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  confirmBrandCodeInEvidence,
  confirmBrandCodeInEvidenceWithSource,
} from "@commerce/crawler/src/comparison-search/domestic-identifiers";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { withConfidence } from "@commerce/crawler/src/comparison-search/match";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D-SAME-02 — 근거축을 서로 독립으로 관리한다**(CPO v4 PART 5 · 2026-12-12)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * CPO 가 요구한 여섯 항목 중 **①⑤⑥ 은 이미 값으로 분리돼 있었다**(S1 §2 실측).
 * 비어 있던 것은 셋이고, 이번에 **그 셋만** 채웠다:
 * ```
 * ② 품번 확인 여부   crossSellerAxes 의 MODEL_CODE  ← 전에는 reasons «문자열» 에만
 * ③ 상품명 확인 여부 crossSellerAxes 의 TITLE       ← 전에는 reasons «문자열» 에만
 * ④ 실제 확인 출처   confirmBrandCodeInEvidenceWithSource 의 `source`
 * ```
 * 🔴🔴 **판정은 한 글자도 바뀌지 않는다** — 새 축도, 새 threshold 도, 새 집계도 없다.
 *    값을 **버리지 않고 실어 나르는 것** 이 전부다(blocker · conflict 를 값으로 올린
 *    선례와 **같은 이유, 같은 모양** · 이 파일 A-3 · B-2 가 그것을 잠근다).
 * 🔴 **브랜드는 축이 아니라 게이트** 다 — `CrossSellerAxis` 9종에 BRAND 가 없고,
 *    이번에도 **만들지 않았다**(C-1). 기존 게이트(`brandOk` + BRAND_* blocker)를 보존한다.
 * 🔴 `match_reasons` **문자열로 브랜드 확인을 추정하지 않는다**(C-2 가 소스로 잠근다).
 * 🔴 기존 381행 **소급 판정 금지** — 이 값은 **새로 수집되는 후보부터** 생긴다
 *    (영속 계층에 축 칸이 없다 · 추가는 migration 이고 이번 범위가 아니다).
 */

const CRAWLER = path.join(
  __dirname, "..", "..", "..", "..", "..", "..", "..", "..",
  "packages", "crawler", "src", "comparison-search",
);
/** 🔴 주석을 벗기고 본다 — 주석의 낱말을 코드로 읽지 않는다. */
const bare = (f: string): string =>
  readFileSync(path.join(CRAWLER, f), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/[^\n]*$/gm, " ");

describe("D-SAME-02 ④ — 실제 확인 출처를 버리지 않는다", () => {
  it("A-1 🟢 title · url · sku 어느 칸에서 확인했는지 돌려준다", () => {
    expect(confirmBrandCodeInEvidenceWithSource("B226AC009", { title: "Tee B226AC009" })).toEqual({
      code: "B226AC009",
      source: "TITLE",
    });
    expect(
      confirmBrandCodeInEvidenceWithSource("B226AC009", { url: "https://x.test/p/b226ac009-tee" }),
    ).toEqual({ code: "B226AC009", source: "URL" });
    expect(confirmBrandCodeInEvidenceWithSource("B226AC009", { sku: "B226AC009" })).toEqual({
      code: "B226AC009",
      source: "SKU",
    });
    expect(confirmBrandCodeInEvidenceWithSource("B226AC009", { title: "다른 상품" })).toBeNull();
    expect(confirmBrandCodeInEvidenceWithSource(null, { title: "B226AC009" })).toBeNull();
  });

  it("A-2 🔴 우선순위가 바뀌지 않았다 — title → url → sku", () => {
    expect(
      confirmBrandCodeInEvidenceWithSource("B226AC009", {
        title: "Tee B226AC009",
        url: "https://x.test/p/b226ac009",
        sku: "B226AC009",
      })?.source,
    ).toBe("TITLE");
    expect(
      confirmBrandCodeInEvidenceWithSource("B226AC009", {
        url: "https://x.test/p/b226ac009",
        sku: "B226AC009",
      })?.source,
    ).toBe("URL");
  });

  it("A-3 🔴🔴 기존 이름은 **같은 값** 을 돌려준다 — 호출부 넷의 판정이 바뀌면 안 된다", () => {
    const cases: { code: string | null; fields: Record<string, string | null> }[] = [
      { code: "B226AC009", fields: { title: "Tee B226AC009" } },
      { code: "B226AC009", fields: { url: "https://x.test/p/b226ac009-tee" } },
      { code: "B226AC009", fields: { sku: "B226AC009" } },
      { code: "01195-VERNICE-NERO", fields: { url: "https://x.test/p/01195-vernice-nero-shoes" } },
      { code: "B226AC009", fields: { title: "다른 상품" } },
      { code: null, fields: { title: "B226AC009" } },
      { code: "B226AC010", fields: { title: "Tee b226ac0100" } },
    ];
    for (const c of cases) {
      expect(confirmBrandCodeInEvidence(c.code, c.fields), JSON.stringify(c)).toBe(
        confirmBrandCodeInEvidenceWithSource(c.code, c.fields)?.code ?? null,
      );
    }
  });

  it("A-4 🔴 WU-007A 보존 — 우리가 보낸 검색 질의는 **증거가 아니다**", () => {
    expect(
      confirmBrandCodeInEvidenceWithSource("B226AC009", {
        url: "https://shop.test/products/pony-gift-bag?_psq=B226AC009&_ss=sc",
      }),
      "🔴 검색 문맥 파라미터가 증거로 재활용되면 FP 가 돌아온다",
    ).toBeNull();
  });

  it("A-5 🔴 룰이 **두 벌로** 갈라지지 않았다 — 기존 이름은 위임만 한다", () => {
    const src = bare("domestic-identifiers.ts");
    const at = src.indexOf("export function confirmBrandCodeInEvidence(");
    const fn = src.slice(at, src.indexOf("\n}", at));
    expect(fn, "🔴 기존 함수가 자기 본문을 다시 갖게 되면 두 벌이 된다").toContain(
      "confirmBrandCodeInEvidenceWithSource(foreignCode, fields)",
    );
    expect(fn, "🔴 건초더미 순회가 복제되면 안 된다").not.toContain("stripSearchContextFromUrl");
  });
});

describe("D-SAME-02 ②③ — 품번·상품명 확인 여부가 «값» 이 된다", () => {
  const origin = productFactsFromListing({
    title: "Hug Hairy Monster T-Shirt",
    url: "https://origin.test/products/b226ac009-hug-hairy-monster",
    brand: "Bobo Choses",
    description: "Loose fit. 100% Organic Cotton. Product code B226AC009",
  });
  const candidate = productFactsFromListing({
    title: "Hug Hairy Monster T-Shirt by Bobo Choses",
    url: "https://shop.test/products/b226ac009-tee",
    brand: "Bobo Choses",
    description: "상품코드 B226AC009. 100% Organic Cotton.",
  });

  const scored = withConfidence(
    {
      title: origin.sourceUrl ? "Hug Hairy Monster T-Shirt" : "",
      brand: "Bobo Choses",
      sourceUrl: "https://origin.test/products/b226ac009-hug-hairy-monster",
      searchTerm: "Bobo Choses B226AC009",
      searchTerms: ["Bobo Choses B226AC009"],
      facts: origin,
    } as never,
    [
      {
        title: "Hug Hairy Monster T-Shirt by Bobo Choses",
        url: "https://shop.test/products/b226ac009-tee",
        price: null,
        imageUrl: null,
        facts: candidate,
      },
    ] as never,
  );

  it("B-1 🟢 후보 계약에 `crossSellerAxes` 가 값으로 실린다", () => {
    const row = scored[0]!;
    expect(row.crossSellerAxes, "🔴 근거축이 후보 계약에서 사라졌다").toBeDefined();
    expect(row.crossSellerAxes!.length).toBeGreaterThan(0);
    /** 🔴 ②품번 · ③상품명이 **값** 으로 읽힌다 — 문자열을 파싱하지 않는다. */
    const axes = row.crossSellerAxes!.map((a) => a.axis);
    expect(axes, "🔴 품번 축이 값으로 실리지 않는다").toContain("MODEL_CODE");
    expect(axes, "🔴 상품명 축이 값으로 실리지 않는다").toContain("TITLE");
  });

  it("B-2 🔴 **새로 계산하지 않는다** — 판정기가 낸 축과 글자 그대로 같다", () => {
    const direct = compareCrossSellerProducts(origin, candidate);
    expect(scored[0]!.crossSellerAxes).toEqual(
      direct.axes.map((a) => ({ axis: a.axis, points: a.points })),
    );
  });

  it("B-3 🔴 `detail` 문자열은 싣지 않는다 — 다시 «문장을 파싱하는 길» 을 열지 않는다", () => {
    for (const a of scored[0]!.crossSellerAxes!) {
      expect(Object.keys(a).sort()).toEqual(["axis", "points"]);
    }
  });

  it("B-4 🔴🔴 판정이 바뀌지 않았다 — verdict · blocker · conflict 가 그대로다", () => {
    const direct = compareCrossSellerProducts(origin, candidate);
    const row = scored[0]!;
    expect(row.crossSellerVerdict).toBe(direct.verdict);
    expect(row.crossSellerBlockers).toEqual(direct.blockers);
    expect(row.crossSellerConflicts).toEqual(direct.conflicts);
  });

  it("B-5 🔴 배선 단언 — match.ts 가 `cross.axes` 를 **옮기기만** 한다", () => {
    const src = bare("match.ts");
    expect(src, "🔴 배선이 사라졌다").toContain("crossSellerAxes: cross.axes.map(");
    /** 🔴 축을 **다시 계산** 하는 길을 막는다 — 판정기 호출은 그 자리 하나다. */
    expect((src.match(/compareCrossSellerProducts\(/g) ?? []).length, "🔴 판정기를 두 번 부르면 안 된다").toBe(1);
  });
});

describe("D-SAME-02 — 경계(바꾸지 않은 것)", () => {
  it("C-1 🔴 브랜드는 **축이 아니라 게이트** 다 — BRAND 축을 만들지 않았다", () => {
    const src = bare("cross-seller.ts");
    const at = src.indexOf("export type CrossSellerAxis");
    const union = src.slice(at, src.indexOf(";", at));
    expect(union, "🔴 BRAND 축을 만들면 기존 게이트와 이중 계산이 된다").not.toContain('"BRAND"');
    /** 🟢 브랜드는 지금도 blocker 로 말한다 — 그 어휘가 살아 있어야 한다. */
    expect(src).toContain("BRAND_UNCONFIRMED");
    expect(src).toContain("BRAND_MISMATCH");
  });

  it("C-2 🔴 `match_reasons` 문자열로 브랜드 확인을 **추정하지 않는다**", () => {
    const src = bare("match.ts");
    /** 🔴 reasons 를 다시 읽어 판정 입력으로 쓰는 모양을 금지한다. */
    expect(src).not.toContain("crossSellerReasons.some(");
    expect(src).not.toContain("reasons.includes(");
  });

  it("C-3 🔴 가격 자격 술어는 **한 글자도 바뀌지 않았다**", () => {
    const mi = readFileSync(
      path.join(
        __dirname, "..", "..", "..", "..", "pipeline", "commerce", "mi-same-candidates.ts",
      ),
      "utf8",
    );
    for (const owner of ["isConfirmedSameForPrice", "passesPriceEligibility", "isPresumedSameForPrice"]) {
      expect(mi, `🔴 형성대 술어 ${owner} 가 사라졌다`).toContain(owner);
    }
    /** 🔴 근거축을 가격 자격 입력으로 **이번에 끌어오지 않았다**(D1 적용은 CPO 판정 사안). */
    expect(mi, "🔴 근거축이 가격 자격에 연결됐다 — 이번 범위가 아니다").not.toContain("crossSellerAxes");
  });
});
