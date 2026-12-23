import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compareCrossSellerProducts } from "@commerce/crawler";
import type { ProductFacts } from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-044 — **색상 증거: 색조가 같아도 «이름» 이 다르면 보류한다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 왜 필요했나(실측): `compareColor` 는 **색조 그룹** 을 비교한다. 그래서
 * ```
 * Grey Melange ↔ Graystone   둘 다 GREY → match   🔴 Human 은 DIFFERENT
 * ```
 * 가 되고, 그 쌍을 막고 있던 것은 색상이 아니라 **`SIZE_SYSTEM` 이 우연히** 였다
 * (WU-043 이 그것을 풀자 즉시 새 False SAME 이 됐다).
 *
 * 🔴🔴 **이 파일이 같이 잠그는 것**:
 * ```
 * 새 색상 사전 0 (오히려 색조 사전에 «덜» 기댄다) · threshold 0 ·
 * SIZE_SYSTEM 완화 0 · PRESUMED 승격 0 · 충돌(DIFFERENT) 승격 0 — **보류** 다
 * ```
 */

const base: ProductFacts = {
  sourceUrl: "https://a.com/products/x",
  urlSlug: null,
  brand: "Main Story",
  brandModelCode: "AW26MS185",
  sellerSku: null,
  title: "Bubble Sweatshirt",
  coreTitleTokens: ["bubble"],
  categoryText: "Sweatshirt",
  colorText: null,
  materialText: null,
  fitText: null,
  ageRangeText: null,
  sizeLabels: [],
  audienceSignals: [],
  imageUrls: [],
};
/**
 * 🔵 CORE SPRINT 3 세션 4(CPO 최종 판정 1) — 핵심 조합(브랜드+품번 · 브랜드+상품명)이면 `COLOR_VARIANT` 는
 *    SAME 을 막지 않고 `observedDifferences`(옵션 차이)로 **옮겨진다**. 이 계약이 재는 것은 「색상 이름 차이를
 *    «감지» 하는가」이므로 두 칸을 함께 본다 — 🔴 감지 자체가 사라지면 여전히 FAIL 한다. 막는지는 아래 A-조합에서 따로 잰다.
 */
const blockersOf = (x: ProductFacts, y: ProductFacts) => {
  const m = compareCrossSellerProducts(x, y);
  return [...(m?.blockers ?? []), ...(m?.observedDifferences ?? [])].map((b: { blocker?: string } | string) =>
    typeof b === "string" ? b : (b.blocker ?? ""),
  );
};
const conflictsOf = (x: ProductFacts, y: ProductFacts) =>
  (compareCrossSellerProducts(x, y)?.conflicts ?? []).map((c: { conflict?: string } | string) =>
    typeof c === "string" ? c : (c.conflict ?? ""),
  );

describe("A-조합. 🔵 세션 4 — 막는가 / 막지 않는가(CPO 최종 판정 1)", () => {
  const onlyBlockers = (x: ProductFacts, y: ProductFacts) =>
    (compareCrossSellerProducts(x, y)?.blockers ?? []).map((b) => b.blocker);
  it("🔵 브랜드+품번 조합이면 색상 이름 차이는 SAME 을 막지 않고 관측으로 남는다", () => {
    const m = compareCrossSellerProducts({ ...base, colorText: "Grey Melange" }, { ...base, colorText: "Graystone" });
    expect(m.verdict).toBe("SAME");
    expect(onlyBlockers({ ...base, colorText: "Grey Melange" }, { ...base, colorText: "Graystone" })).not.toContain("COLOR_VARIANT");
    expect((m.observedDifferences ?? []).map((o) => o.blocker)).toContain("COLOR_VARIANT");
  });
  it("🔴 핵심 조합이 없으면(품번 없음 · 상품명 불일치) 색상 이름 차이는 그대로 막는다", () => {
    const x = { ...base, brandModelCode: null, colorText: "Grey Melange" };
    const y = { ...base, brandModelCode: null, coreTitleTokens: ["bubble", "crew"], colorText: "Graystone" };
    expect(compareCrossSellerProducts(x, y).identityBasis ?? null).toBeNull();
    expect(onlyBlockers(x, y)).toContain("COLOR_VARIANT");
  });
  /** 🔵 CPO 최종 판정 C(세션 5) — 「품번 불일치 + 색상 불일치 ⟹ 차단」 불승인: 브랜드+정확한 상품명이면 SAME 이고 두 차이는 각각 관측 근거로 보존한다. */
  /**
   * 🔵🔵 IDENTITY-CODE-01(CPO 결정 2026-12-23) — AW26MS185 ↔ AW26MS199 는 같은 품번 체계의 서로 다른 일련번호다
   *    ⟹ 브랜드+상품명만으로 SAME 이 아니다. 공식몰 근거가 없으므로 **보류**(`MODEL_CODE_SERIAL`). 두 차이는 그대로 남는다.
   */
  it("🔵 상품명 조합 + 같은 체계의 다른 품번 + 색상 이름 다름 ⟹ 보류 · 두 차이는 각각 근거로 남는다", () => {
    const x = { ...base, colorText: "Grey Melange" };
    const y = { ...base, brandModelCode: "AW26MS199", colorText: "Graystone" };
    const m = compareCrossSellerProducts(x, y);
    expect(m.verdict).not.toBe("SAME");
    expect(m.verdict).not.toBe("CONFLICT");
    expect(m.identityBasis).toBeNull();
    expect(m.blockers.map((o) => o.blocker)).toContain("MODEL_CODE_SERIAL");
    expect(m.blockers.map((o) => o.blocker)).toContain("COLOR_VARIANT");
    expect(m.conflicts.map((c) => c.conflict)).toContain("MODEL_CODE");
  });
});

describe("A. 색조가 같아도 이름이 다르면 보류한다", () => {
  /** 🔴 이 저장소에서 실제로 새던 쌍이다(C20 · C25). */
  it("🔴 Grey Melange ↔ Graystone → COLOR_VARIANT 보류", () => {
    const b = blockersOf({ ...base, colorText: "Grey Melange" }, { ...base, colorText: "Graystone" });
    expect(b).toContain("COLOR_VARIANT");
  });

  /** 🔴 추출 오염(`"sweatshirt in graystone"`)에도 걸러야 한다 — 상품군 낱말은
   *    **기존 `extractCategoryTaxon`** 이 걷는다(새 사전 아님). */
  it("🔴 상품군 낱말이 섞인 색상 문자열에서도 걸린다", () => {
    const b = blockersOf({ ...base, colorText: "Grey Melange" }, { ...base, colorText: "sweatshirt in graystone" });
    expect(b).toContain("COLOR_VARIANT");
  });

  it("🟢 같은 이름이면 보류하지 않는다", () => {
    const b = blockersOf({ ...base, colorText: "Grey Melange" }, { ...base, colorText: "grey melange" });
    expect(b).not.toContain("COLOR_VARIANT");
  });

  /** 🟢 표기가 조금 달라도 **낱말이 하나라도 겹치면** 통과한다 — 과잉 차단 방지. */
  it("🟢 낱말이 겹치면 통과한다 (Heather Grey ↔ Grey)", () => {
    const b = blockersOf({ ...base, colorText: "Heather Grey" }, { ...base, colorText: "Grey" });
    expect(b).not.toContain("COLOR_VARIANT");
  });

  /** 🔴 한쪽이라도 색상이 없으면 **아무것도 하지 않는다**(기존 정책 유지). */
  it("🔴 색상이 한쪽만 있으면 보류하지 않는다", () => {
    expect(blockersOf({ ...base, colorText: "Grey Melange" }, { ...base, colorText: null })).not.toContain(
      "COLOR_VARIANT",
    );
    expect(blockersOf({ ...base, colorText: null }, { ...base, colorText: null })).not.toContain("COLOR_VARIANT");
  });

  /** 🔴🔴 **충돌로 올리지 않는다** — 다국어/표기 차이로 이름이 갈릴 수 있다. */
  it("🔴 COLOR 충돌로 승격하지 않는다 (보류에 머문다)", () => {
    const c = conflictsOf({ ...base, colorText: "Grey Melange" }, { ...base, colorText: "Graystone" });
    expect(c).not.toContain("COLOR");
  });

  /** 🟢 색조가 이미 다르면 기존 충돌이 더 강하다 — 보류를 겹쳐 두지 않는다. */
  it("🟢 색조가 다르면 COLOR 충돌이고 보류는 겹치지 않는다", () => {
    const x = { ...base, colorText: "Grey Melange" };
    const y = { ...base, colorText: "Chocolate Brown" };
    expect(conflictsOf(x, y)).toContain("COLOR");
    expect(blockersOf(x, y)).not.toContain("COLOR_VARIANT");
  });
});

/* ══════════════ B. 🔴 소스 가드 — 술어까지 잠근다 ══════════════ */

describe("B. 적용 조건이 소스에서 유지된다", () => {
  const repoRoot = (() => {
    let dir = __dirname;
    for (let i = 0; i < 12; i++) {
      if (existsSync(path.join(dir, "packages", "crawler", "package.json"))) return dir;
      dir = path.dirname(dir);
    }
    throw new Error("repo 루트를 찾지 못했다");
  })();
  const src = readFileSync(path.join(repoRoot, "packages/crawler/src/comparison-search/cross-seller.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  /** 🔴 대입만 보면 `if (false)` 로 죽여도 통과한다 — **술어** 를 단언한다. */
  it("색조 일치 «그리고» 이름 불일치일 때만 보류한다", () => {
    expect(src).toContain('color.outcome === "match" && color.nameOutcome === "mismatch"');
  });

  /** 🔴 새 색상 사전을 만들지 않았다는 것을 고정한다 — 기존 owner 재사용. */
  it("상품군 낱말은 기존 extractCategoryTaxon 으로 걷는다", () => {
    const fn = src.slice(src.indexOf("function colorNameTokens"));
    expect(fn.slice(0, fn.indexOf("\n}"))).toContain("extractCategoryTaxon(t) === null");
  });

  /**
   * 🔴🔴 **WU-045 에서 갱신했다.** 원래는 「이 WU 는 SIZE_SYSTEM 을 건드리지
   *    않는다」를 고정했는데, 색상 보호가 선 «뒤» CPO 가 제품 정의를 확정했다 —
   *    「사이즈만 다르면 SAME_PRODUCT」. 그래서 WU-045 가 그 보류를 비차단으로 바꿨다.
   * 🟢 보장은 약해지지 않았다 — 이 파일의 역할은 **색상 보호가 살아 있는지** 이고,
   *    그 단언(위 두 개)은 그대로다. 사이즈 쪽 계약은 `wu-045-size-line` 이 갖는다.
   */
  it("사이즈 라인은 WU-045 에서 비차단이 됐다 (색상 보호는 그대로)", () => {
    expect(src).not.toContain('blockers.push({ blocker: "SIZE_SYSTEM"');
    expect(src).toContain('blockers.push({ blocker: "COLOR_VARIANT"');
  });
});
