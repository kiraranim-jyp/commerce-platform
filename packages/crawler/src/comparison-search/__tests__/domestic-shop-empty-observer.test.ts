import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { isBlockedSearchPage, observeEmptySearchPage, ShopAccessBlockedError } from "../empty-search-observer";

/**
 * WEEK-CLOSE P0 — 국내 샵 「결과 0건」 관측(로그 전용 · 동작 변경 0).
 * ① 0건일 때만 한 줄 남긴다 ② 차단/무결과 표식을 가른다 ③ 본문을 남기지 않는다
 * ④ 여섯 어댑터 전부가 반환 직전에 부른다(배선) ⑤ 어댑터 반환값은 그대로 빈 배열이다
 */
const logs: string[] = [];
afterEach(() => {
  logs.length = 0;
  vi.restoreAllMocks();
});
const spy = () => vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
const parse = () => JSON.parse(logs[0].slice(logs[0].indexOf("{")));

describe("observeEmptySearchPage", () => {
  it("후보가 있으면 아무것도 남기지 않는다", () => {
    spy();
    observeEmptySearchPage({ domain: "x.kr", requestUrl: "https://x.kr/s", response: { status: 200, url: "https://x.kr/s" }, html: "<title>a</title>", candidateCount: 3 });
    expect(logs).toHaveLength(0);
  });
  it("무결과 페이지 표식을 남긴다", () => {
    spy();
    observeEmptySearchPage({ domain: "x.kr", requestUrl: "https://x.kr/s", response: { status: 200, url: "https://x.kr/s" }, html: "<title>샵</title><div class='xans-search-result'>검색결과가 없습니다</div>", candidateCount: 0 });
    const j = parse();
    expect(logs[0]).toContain("[DOMESTIC-SHOP-EMPTY]");
    expect(j.markers).toEqual(["NO_RESULT_TEXT", "SEARCH_RESULT_BLOCK"]);
    expect(j.redirected).toBe(false);
  });
  it("차단/확인 페이지는 다른 표식으로 갈린다 · 리다이렉트 호스트를 남긴다 · 차단으로 던진다", () => {
    spy();
    expect(() =>
      observeEmptySearchPage({ domain: "x.kr", requestUrl: "https://x.kr/s", response: { status: 200, url: "https://block.example/cdn" }, html: "<title>Just a moment</title><div class='cf-ray'>captcha</div>", candidateCount: 0 }),
    ).toThrow(ShopAccessBlockedError);
    const j = parse();
    expect(j.markers).toEqual(["CAPTCHA", "CLOUDFLARE"]);
    expect(j.redirected).toBe(true);
    expect(j.finalHost).toBe("block.example");
    expect(j.title).toBe("Just a moment");
  });
  it("본문 텍스트는 남기지 않는다(제목 120자 제한)", () => {
    spy();
    observeEmptySearchPage({ domain: "x.kr", requestUrl: "u", response: { status: 200, url: "" }, html: `<title>${"가".repeat(300)}</title><p>SECRET_BODY</p>`, candidateCount: 0 });
    expect(logs[0]).not.toContain("SECRET_BODY");
    expect(parse().title.length).toBe(120);
  });
});

describe("배선 — 여섯 어댑터가 반환 직전에 부른다", () => {
  for (const f of ["rulii", "looxloo", "chocoel", "deuxbebe", "littleluna", "foretforet"]) {
    it(f, () => {
      const code = readFileSync(join(__dirname, `../${f}.ts`), "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(code).toContain(
        "observeEmptySearchPage({ domain: DOMAIN, requestUrl: url, response, html, candidateCount: candidates.length });\n  return candidates;",
      );
    });
  }
});

describe("🔵 2026-12-22 — 차단 페이지는 «후보 없음» 이 아니라 접근 차단으로 실패한다", () => {
  it("littleluna — Access Denied 페이지면 ShopAccessBlockedError", async () => {
    spy();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<title>Access Denied</title>", { status: 200 }));
    const { searchLittleluna } = await import("../littleluna");
    await expect(searchLittleluna("GRI-W26-R0300")).rejects.toBeInstanceOf(ShopAccessBlockedError);
    expect(logs.some((l) => l.includes("[DOMESTIC-SHOP-EMPTY]") && l.includes("ACCESS_DENIED"))).toBe(true);
  });
  it("littleluna — 정상 무결과 페이지는 그대로 빈 배열", async () => {
    spy();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<title>LITTLE LUNA</title><p>검색결과가 없습니다</p>", { status: 200 }));
    const { searchLittleluna } = await import("../littleluna");
    await expect(searchLittleluna("GRI-W26-R0300")).resolves.toEqual([]);
  });
});

describe("isBlockedSearchPage — Production 실측 모양", () => {
  const req = "https://www.looxloo.com/product/search.html?keyword=x";
  it("Cafe24 보안 확인 리다이렉트(CAPTCHA+CLOUDFLARE) → 차단", () => {
    expect(isBlockedSearchPage({ requestUrl: req, finalHost: "veritas-hub.cafe24.com", markers: ["CAPTCHA", "CLOUDFLARE"] })).toBe(true);
  });
  it("같은 호스트 정상 무결과(NO_RESULT_TEXT) → 차단 아님", () => {
    expect(isBlockedSearchPage({ requestUrl: req, finalHost: "www.looxloo.com", markers: ["NO_RESULT_TEXT"] })).toBe(false);
  });
  it("검색결과 블록이 있으면 cloudflare 문자열이 있어도 차단 아님", () => {
    expect(isBlockedSearchPage({ requestUrl: req, finalHost: "www.looxloo.com", markers: ["NO_RESULT_TEXT", "SEARCH_RESULT_BLOCK", "CLOUDFLARE"] })).toBe(false);
  });
  it("표식이 없으면 차단 아님(foretforet 짧은 응답)", () => {
    expect(isBlockedSearchPage({ requestUrl: req, finalHost: "www.looxloo.com", markers: [] })).toBe(false);
  });
});
