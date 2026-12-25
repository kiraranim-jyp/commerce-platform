import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵 MI-BRAND-EXCLUSION-02 — Main Story «영구» 제외(CPO 2026-12-16)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 기존(2026-11-07 · `mi-brand-exclusion-01`): 운영 경로(`runDomesticPriceCheck` 입구 · `judgeDomesticCandidate`)에서 제외.
 * 🔵 이번에 닫은 빈 곳:
 *    ① 직접 검색 라우트 둘(`/api/comparison/search` · `/api/domestic-price-sources/search`)에 게이트가 «없었다»
 *    ② 운영 choke point 가 검색 결과의 `c.brand` 만 봤다(페이지 facts brand · 상품명 미사용)
 *    ③ 다른 판매처의 Main Story 상품(brand 칸 공백 · 제목/URL 귀속 표기)을 못 거른다
 *    ④ 활성 평가(GT·측정 하니스)에 Main Story 쌍이 섞여 있었다 · 새 테스트/fixture 로 다시 들어올 수 있었다
 * 🔴 과거 기록(fixture · 사람 판정 원문 · 역사적 기준선)은 삭제하지 않는다 — 활성 대상에서 «격리» 만 한다.
 * 🔴 판매처 전체를 막지 않는다 — 멀티브랜드 판매처의 다른 브랜드 상품은 그대로다.
 */

const crawler = vi.hoisted(() => ({ searchComparisonShops: vi.fn(), searchDomesticShops: vi.fn(), verifySourcePriceDirect: vi.fn() }));
vi.mock("@commerce/crawler", async (orig) => ({ ...(await orig<object>()), ...crawler }));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ ok: true, user: { workspaceId: "ws-1" } }) }));
vi.mock("../../../comparison-shops/_lib/comparison-shop", async (orig) => ({
  ...(await orig<object>()),
  listComparisonShops: async () => [{ id: "s1", name: "Junior Edition", domain: "junioredition.com", currency: "GBP", isActive: true, accessStatus: "OK", categoryScope: [], country: "GB" }],
}));
vi.mock("../../../domestic-price-sources/_lib/domestic-price-source", async (orig) => ({
  ...(await orig<object>()),
  listDomesticPriceSources: async () => [{ id: "d1", name: "Dono", domain: "donokids.com", currency: "KRW", enabled: true, status: "ACTIVE", accessStatus: "OK", categoryScope: [], collectionStrategy: "AUTO_SCRAPE" }],
}));

const cand = (o: { title: string; url: string; brand?: string | null; facts?: { brand: string | null } }) => ({
  title: o.title, url: o.url, brand: o.brand ?? undefined, price: { amount: 30, currency: "GBP" }, imageUrl: null, confidence: 0.9, matchLevel: "high", facts: o.facts,
});
const MIXED = [
  {
    shopId: "s1", shopName: "Junior Edition", domain: "junioredition.com", status: "ok",
    candidates: [
      cand({ title: "Bubble Sweatshirt by Main Story", url: "https://junioredition.com/products/bubble-sweatshirt-by-main-story" }),
      cand({ title: "Hug Hairy Monster T-Shirt by Bobo Choses", url: "https://junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses", brand: "Bobo Choses" }),
      cand({ title: "Bubble Sweatshirt", url: "https://junioredition.com/products/x1", facts: { brand: "Main Story" } }),
    ],
  },
  { shopId: "s2", shopName: "Main Story", domain: "main-story.com", status: "ok", candidates: [cand({ title: "Bubble Sweatshirt - Grey", url: "https://main-story.com/products/bubble" })] },
];

const post = (body: object) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeEach(() => {
  crawler.searchComparisonShops.mockReset().mockResolvedValue(structuredClone(MIXED));
  crawler.searchDomesticShops.mockReset().mockResolvedValue(structuredClone(MIXED));
  crawler.verifySourcePriceDirect.mockReset().mockResolvedValue({ status: "NOT_APPLICABLE", price: null, regularPrice: null });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("네트워크 0")));
});

describe("① 직접 검색 라우트 — Main Story 원상품은 검색을 시작하지 않는다(외부 호출 0)", () => {
  it("R-1 해외 검색 라우트: 원상품 brand=Main Story ⟹ 검색 0 · 원본 재조회 0 · 취급 제외 안내", async () => {
    const { POST } = await import("../../../comparison/search/route");
    const res = await (await POST(post({ title: "Bubble Sweatshirt", brand: "Main Story", sourceUrl: "https://main-story.com/products/bubble" }))).json();
    expect(crawler.searchComparisonShops).not.toHaveBeenCalled();
    expect(crawler.verifySourcePriceDirect).not.toHaveBeenCalled();
    expect(res.results).toEqual([]);
    expect(res.brandExcluded?.brand).toBe("Main Story");
  });
  it("R-2 국내 검색 라우트: 원상품 brand=메인스토리 ⟹ 검색 0 · 취급 제외 안내", async () => {
    const { POST } = await import("../../../domestic-price-sources/search/route");
    const res = await (await POST(post({ title: "버블 스웨트셔츠", brand: "메인스토리" }))).json();
    expect(crawler.searchDomesticShops).not.toHaveBeenCalled();
    expect(res.brandExcluded?.brand).toBe("Main Story");
  });
});

describe("② 다른 브랜드 검색은 보존되고, 결과 속 Main Story 상품만 빠진다(판매처 전체 차단 0)", () => {
  it("P-1 해외: Bobo Choses 원상품은 검색되고 Main Story 후보 3건(귀속 URL · facts brand · 공식몰)만 빠진다", async () => {
    const { POST } = await import("../../../comparison/search/route");
    const res = await (await POST(post({ title: "Hug Hairy Monster T-Shirt", brand: "Bobo Choses" }))).json();
    expect(crawler.searchComparisonShops).toHaveBeenCalledTimes(1);
    const urls = res.results.flatMap((r: { candidates: { url: string }[] }) => r.candidates.map((c) => c.url));
    expect(urls).toEqual(["https://junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses"]);
    /** 판매처(junioredition) 자체는 결과에 남는다 — 판매처 차단이 아니다. */
    expect(res.results.map((r: { domain: string }) => r.domain)).toContain("junioredition.com");
  });
  it("P-2 국내: 같은 결과에서 Main Story 상품만 빠진다", async () => {
    const { POST } = await import("../../../domestic-price-sources/search/route");
    const res = await (await POST(post({ title: "Hug Hairy Monster T-Shirt", brand: "Bobo Choses" }))).json();
    expect(crawler.searchDomesticShops).toHaveBeenCalledTimes(1);
    const urls = res.results.flatMap((r: { candidates: { url: string }[] }) => r.candidates.map((c) => c.url));
    expect(urls).toEqual(["https://junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses"]);
  });
});

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
const APP = join(__dirname, "..", "..", "..", "..");

describe("③ 운영 choke point — 페이지 facts brand 와 상품명까지 본다", () => {
  it("C-1 judgeDomesticCandidate 가 c.brand ?? c.facts?.brand · title 을 넘긴다", () => {
    const src = strip(readFileSync(join(APP, "api/price-history/_lib/run-domestic-price-check.ts"), "utf8"));
    expect(src).toMatch(/isExcludedCandidate\(\{ brand: c\.brand \?\? c\.facts\?\.brand \?\? null, url: c\.url, title: c\.title \}\)/);
  });
});

/**
 * ④ 재등장 차단 — 이 계약 시점(2026-12-16)에 Main Story 를 언급하던 테스트·fixture 파일만 «과거 기록» 으로 동결한다.
 * 🔴 새 테스트·fixture·seed 가 Main Story 를 다시 들여오면 FAIL. 🔴 동결 목록에서 파일을 빼는 것(정리)은 허용, 늘리는 것은 금지.
 */
const MS_RE = /main[ _-]?story|메인스토리|매인스토리|AW26MS\d/i;
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".next") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|json|html|sql|mjs)$/.test(n)) out.push(p);
  }
  return out;
}
describe("④ 재등장 차단(테스트·fixture·seed)", () => {
  const ROOT = join(APP, "..", "..", "..", "..");
  const frozen = new Set<string>(JSON.parse(readFileSync(join(__dirname, "fixtures", "brand-exclusion-historical-files.json"), "utf8")).files);
  it("D-1 Main Story 를 언급하는 테스트·fixture 는 동결 목록 안에만 있다", () => {
    const scan = [join(ROOT, "apps/admin/src"), join(ROOT, "packages")]
      .flatMap((d) => walk(d))
      /** 🟢 REGRESSION-BASELINE-CLEANUP-01 — Windows 경로 구분자를 `/` 로 맞춰 검사 범위·동결 목록 대조를 OS 와 무관하게 한다. */
      .map((p) => p.replace(/\\/g, "/"))
      .filter((p) => /__tests__|\/fixtures\//.test(p))
      .filter((p) => !p.endsWith("brand-exclusion-historical-files.json"))
      .filter((p) => MS_RE.test(readFileSync(p, "utf8")))
      .map((p) => relative(ROOT, p).replace(/\\/g, "/"));
    const fresh = scan.filter((p) => !frozen.has(p));
    expect(fresh, "🔴 Main Story 를 새로 들여온 테스트/fixture").toEqual([]);
  });
  it("D-2 시드 migration 이 Main Story 를 새로 넣지 않는다(기존 파일 외)", () => {
    const dir = join(ROOT, "packages/database/prisma/migrations_manual");
    const hits = readdirSync(dir).filter((n) => n.endsWith(".sql") && MS_RE.test(readFileSync(join(dir, n), "utf8")));
    expect(hits.filter((n) => !frozen.has(`packages/database/prisma/migrations_manual/${n}`))).toEqual([]);
  });
});
