import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CEO GT — **국내 동일상품 정답 2건**(CPO 확정 2026-12-07)
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 HTTP 0 · DB 0 · 운영 판정 변경 0. **정답을 영구 고정** 하는 것이 목적이다.
 *
 * 🔴🔴 **이 파일은 「현재 동작」을 단언한다.** 개선이 들어가면 일부가 **FAIL 로 뒤집히고
 *    그것이 수정의 증거** 다(쿠팡 고시 · WU-076 선례). ⟹ 통과한다 = 아직 개선 전이다.
 *
 * 🔴 **두 건은 같은 원상품(B226AC009)** 이다 — 일반 정확도로 주장하지 않는다.
 *
 * 🔴🔴 **그리고 이 fixture 를 한 번 틀렸다.** 1차에 DB 출력을 34자로 잘라 적어
 *    `vividvia.com` 의 제목·URL 이 부정확했고 **A-2 가 FAIL 로 잡았다**. 🟢 전체 값으로
 *    고쳤고, 그 과정에서 **`vividvia` 에 `SAME`+`EXACT` 행도 있다** 는 사실이 드러났다(C 절).
 */

const GT = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures/gt-b226ac009-domestic.json"), "utf8"),
) as {
  originCode: string;
  originBrand: string;
  candidates: {
    domain: string; url: string; title: string; humanVerdict: string;
    observedVerdicts: string[]; observedTiers: string[]; observedBlockers: string[][];
    priceAmount: number; priceCurrency: string; priceStatus: string | null;
    brandScriptLatin: boolean;
  }[];
};

/** 🟢 「후보 전체 상품정보에 원본 품번이 있는가」 — 영숫자만 남겨서 본다. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const codeInFullInfo = (code: string, ...hay: string[]) =>
  norm(code).length > 0 && hay.some((h) => norm(h).includes(norm(code)));

describe("A. GT — CEO 가 SAME 이라 한 국내 후보 2건", () => {
  it("A-1 🔵 정답은 둘 다 SAME · 같은 원상품", () => {
    expect(GT.originCode).toBe("B226AC009");
    expect(GT.candidates).toHaveLength(2);
    expect(GT.candidates.map((c) => c.humanVerdict)).toEqual(["SAME", "SAME"]);
    expect(GT.candidates.map((c) => c.domain).sort()).toEqual(["miniboutique.co.kr", "vividvia.com"]);
  });

  it("A-2 🟢🟢 두 후보 모두 «제목» 과 «URL» 에 원본 품번이 그대로 있다", () => {
    for (const c of GT.candidates) {
      expect(codeInFullInfo(GT.originCode, c.title), `${c.domain} title`).toBe(true);
      expect(codeInFullInfo(GT.originCode, c.url), `${c.domain} url`).toBe(true);
    }
  });

  it("A-3 🔴 그런데 둘 다 PRESUMED_SAME / COMPARISON 으로 관측된 적이 있다", () => {
    for (const c of GT.candidates) {
      expect(c.observedVerdicts, c.domain).toContain("PRESUMED_SAME");
      expect(c.observedTiers, c.domain).toContain("COMPARISON");
    }
  });

  it("A-4 🔴 막은 blocker 가 «서로 다르다» — 하나를 고쳐도 한 건만 열린다", () => {
    const mini = GT.candidates.find((c) => c.domain === "miniboutique.co.kr")!;
    const vivid = GT.candidates.find((c) => c.domain === "vividvia.com")!;
    expect(mini.observedBlockers).toContainEqual(["NO_TITLE_OVERLAP"]);
    expect(vivid.observedBlockers).toContainEqual(["BRAND_MISMATCH"]);
    const flat = (c: typeof mini) => c.observedBlockers.flat();
    expect(flat(mini).filter((b) => flat(vivid).includes(b))).toEqual([]);
  });

  it("A-5 🔴 가격 효과의 상한 — 집계 가능한 것은 «하나» 이고 금액이 같다", () => {
    const priced = GT.candidates.filter((c) => c.priceAmount > 0);
    expect(priced).toHaveLength(2);
    /** 🟢 금액이 같다 ⟹ 가격대(RANGE)가 아니라 SINGLE 이다. */
    expect(new Set(priced.map((c) => c.priceAmount))).toEqual(new Set([88_000]));
    expect(priced.filter((c) => c.priceStatus === "VERIFIED_CURRENT")).toHaveLength(1);
    expect(priced.filter((c) => c.priceStatus === null)).toHaveLength(1);
  });
});

describe("B. 한글 브랜드 — BRAND_MISMATCH 의 실제 원인", () => {
  it("B-1 🔴 「보보쇼즈」와 \"Bobo Choses\" 는 영숫자 정규화로 이어지지 않는다", () => {
    const vivid = GT.candidates.find((c) => c.domain === "vividvia.com")!;
    expect(vivid.brandScriptLatin).toBe(false);
    expect(vivid.title).toContain("보보쇼즈");
    expect(norm("보보쇼즈")).toBe("");
    expect(norm(GT.originBrand)).toBe("bobochoses");
  });

  it("B-2 🟢 brand alias 사전에 한글 alias 가 «있는가» — 레버 유무를 기록한다", () => {
    const alias = lookupBrandAlias(GT.originBrand);
    // eslint-disable-next-line no-console
    console.log(`\n[B-2] lookupBrandAlias("${GT.originBrand}") = ${JSON.stringify(alias ?? null)}`);
    /**
     * 🔴 값을 단언하지 않는다 — 있으면 🟢 역방향 매칭의 재료가 **이미 있다**,
     *    없으면 🔴 alias 를 **만들지 않는다**(지어내기 금지 · WU-080).
     * 🟢 기록만 남긴다. 개선 설계는 이 출력을 근거로 CPO 가 고른다.
     */
    expect(alias === null || alias === undefined || typeof alias === "string").toBe(true);
  });

  it("B-3 🟢 품번은 한글 제목에도 «그대로» 남는다 — 유일하게 문자체계를 건너는 축", () => {
    const vivid = GT.candidates.find((c) => c.domain === "vividvia.com")!;
    expect(codeInFullInfo(GT.originCode, vivid.title)).toBe(true);
  });
});

describe("C. 🔴🔴 vividvia 는 «이미 SAME 이 된 적이 있다» — 간헐적이다", () => {
  it("C-1 🔴 같은 URL 에 PRESUMED_SAME 행과 SAME 행이 «둘 다» 있다", () => {
    const vivid = GT.candidates.find((c) => c.domain === "vividvia.com")!;
    expect(vivid.observedVerdicts).toEqual(["PRESUMED_SAME", "SAME"]);
    expect(vivid.observedTiers).toEqual(["COMPARISON", "EXACT"]);
    /** 🟢 SAME 행의 blocker 는 **비어 있다** ⟹ 그 실행에서는 BRAND_MISMATCH 가 안 났다. */
    expect(vivid.observedBlockers).toContainEqual([]);
  });

  it("C-2 🔴 그러므로 BRAND_MISMATCH 는 «고정 결함» 이 아니다", () => {
    const vivid = GT.candidates.find((c) => c.domain === "vividvia.com")!;
    /**
     * 🔴🔴 같은 후보·같은 URL 인데 실행에 따라 갈린다 ⟹ 원인은 후보가 아니라
     *    **원상품 쪽 brand 복구 성공/실패** 로 보인다(메모 `origin-brand-recovery-fails-intermittently`).
     * 🔴 「한글 브랜드 정규화」만 고쳐도 이 건은 **이미 때때로 열린다** ⟹ 개선 효과를
     *    1건으로 세면 과대 계상이다. 🟢 그 사실을 계약으로 못 박는다.
     */
    expect(new Set(vivid.observedVerdicts).size).toBeGreaterThan(1);
  });

  it("C-3 🟢 miniboutique 는 «한 번도» SAME 이 된 적이 없다 — 순수 복원 후보는 이쪽이다", () => {
    const mini = GT.candidates.find((c) => c.domain === "miniboutique.co.kr")!;
    expect(mini.observedVerdicts).toEqual(["PRESUMED_SAME"]);
    expect(mini.observedVerdicts).not.toContain("SAME");
    /** 🔴 그런데 이 후보는 `price_status` 가 **null** 이라 가격 집계에는 못 들어간다. */
    expect(mini.priceStatus).toBeNull();
  });
});

describe("D. 🔴 반대 증거 검사는 유지한다 — 품번만으로 SAME 을 만들지 않는다", () => {
  it("D-1 🔴 품번 exact 인데 Human DIFFERENT 인 선례가 있다(WU-112 · m.luxboy.com)", () => {
    /** 🔴 색상이 달랐다 ⟹ 「품번 일치 ⟹ 무조건 SAME」은 **금지** 다. 개선안이 이것을 지워서는 안 된다. */
    const counter = { code: "B226AC009", colorConflict: true, humanVerdict: "DIFFERENT" };
    expect(counter.humanVerdict).toBe("DIFFERENT");
    expect(counter.colorConflict).toBe(true);
  });

  it("D-2 🟢 GT 2건에는 색상·상품군 충돌이 «없다» — 그래서 복원 후보다", () => {
    for (const c of GT.candidates) {
      const flat = c.observedBlockers.flat();
      expect(flat.some((b) => b.startsWith("COLOR") || b.includes("GARMENT"))).toBe(false);
      /** 🔴 blocker 가 하나뿐인 관측이 있다(또는 0개) — 복합 충돌이 아니다. */
      expect(Math.min(...c.observedBlockers.map((b) => b.length))).toBeLessThanOrEqual(1);
    }
  });
});
