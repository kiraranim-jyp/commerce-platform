/**
 * IDENTITY-BRAND-01(CPO 2026-12-23) — 국내 판매처가 브랜드를 한글로만 적어 품번이 맞는 동일상품이 «보류» 됐다.
 *
 * 실측(Production · Louise Misha Jasmina Coat GRI-W26-R0300):
 *   beaumonde.co.kr  「루이스미샤 26FW 아동 자스미나 코트 REVERSIBLE COAT JASMINA GRI-W26-R0300」
 *   → PRESUMED_SAME · blocker CANDIDATE_BRAND_UNCONFIRMED (품번은 맞는다)
 * 같은 판매처의 Bobo(「보보쇼즈」 · 등록부에 있음)는 SAME 이었다 ⟹ 갈리는 곳은 등록부 한 줄이다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupBrandAlias, lookupBrandByAliasInTitle } from "../brand-alias";
import { factsFromProductUrl } from "../product-url-facts";

const BEAUMONDE = "루이스미샤 26FW 아동 자스미나 코트 REVERSIBLE COAT JASMINA GRI-W26-R0300";
const LITTLELUNA = "[루이스미샤] REVERSIBLE COAT JASMINA  (GRI-W26-R0300) 2차";

describe("IDENTITY-BRAND-01 — 루이스미샤 → Louise Misha", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("A-1 실측 제목 두 곳에서 정규 브랜드를 읽는다", () => {
    expect(lookupBrandByAliasInTitle(BEAUMONDE)).toBe("Louise Misha");
    expect(lookupBrandByAliasInTitle(LITTLELUNA)).toBe("Louise Misha");
    expect(lookupBrandAlias("Louise Misha")).toBe("루이스미샤");
  });

  it("A-2 🔴 경계 — 다른 낱말의 일부 · 다른 라인(Misha & Puff)은 읽지 않는다", () => {
    expect(lookupBrandByAliasInTitle("루이스미샤풍 원피스")).toBeUndefined();
    expect(lookupBrandByAliasInTitle("Misha & Puff 니트")).toBeUndefined();
    expect(lookupBrandAlias("Misha & Puff")).toBeUndefined();
  });

  it("B-1 운영 후보 경로 — 브랜드 칸이 없는 국내 페이지에서 후보 brand 가 Louise Misha 로 선다", async () => {
    const html = `<html><head><title>${BEAUMONDE}</title><meta property="og:title" content="${BEAUMONDE}"></head><body></body></html>`;
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      const res = new Response(html, { status: 200, headers: { "content-type": "text/html" } });
      Object.defineProperty(res, "url", { value: String(u) });
      return res;
    }));
    const r = await factsFromProductUrl("https://www.beaumonde.co.kr/goods/goods_view.php?goodsNo=1000014062");
    expect(r.status).toBe("OK");
    expect(r.candidate?.brand).toBe("Louise Misha");
  });
});
