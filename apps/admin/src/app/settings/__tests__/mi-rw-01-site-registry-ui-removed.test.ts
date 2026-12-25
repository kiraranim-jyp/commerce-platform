import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴🔴 MI REAL-WORLD SPRINT 1 — CPO 긴급 전략 정정(2026-12-16) · 후보 사이트 «수동 등록·관리» 제거 계약
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *    제품은 사이트 목록 관리 도구가 아니다 — 원상품 URL 하나로 국내외 동일상품을 자동 탐색한다.
 *    🔴 제거: 설정 「시장조사 사이트 관리」 탭(국내·해외 사이트 목록·추가·수정·삭제·ON/OFF) ·
 *       사용자 관리 API 4개(GET/POST /api/domestic-price-sources · PATCH/DELETE [id] · comparison-shops 같은 넷).
 *    🟢 보존: 내부 자동 검색이 읽는 카탈로그·어댑터(`_lib`)와 검색·링크 라우트 · DB 행·사용자 설정 행(삭제 0).
 *    🔴 이 파일이 FAIL 하면 제거된 사용자 기능이 되살아났거나, 자동 검색 경로가 함께 끊긴 것이다.
 *    (은퇴한 계약: `comparison-shops/__tests__/auth-gate.test.ts` — 대상 라우트가 없어졌다 · 「라우트 없음」이 그 보안 표면을 대신한다.)
 */
const APP = join(__dirname, "..", "..");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (rel: string) => strip(readFileSync(join(APP, rel), "utf8"));
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    if (n === "__tests__" || n === "node_modules") return [];
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

const REMOVED_ROUTES = [
  "api/domestic-price-sources/route.ts",
  "api/domestic-price-sources/[id]/route.ts",
  "api/comparison-shops/route.ts",
  "api/comparison-shops/[id]/route.ts",
];

describe("R. 사용자 사이트 관리 기능 제거", () => {
  it("R-1 설정 화면에 「시장조사 사이트 관리」 탭·사이트 추가·목록 호출이 없다", () => {
    const src = read("settings/page.tsx");
    for (const s of ["시장조사 사이트 관리", "편집샵 추가", "국내 편집샵 후보 목록", "편집샵(Seller) 목록", "marketSources", "/api/comparison-shops", "/api/domestic-price-sources"]) {
      expect(src, `🔴 되살아났다: ${s}`).not.toContain(s);
    }
  });
  it("R-2 다른 설정 탭은 그대로다(범위 제한 — 다른 메뉴를 같이 지우지 않았다)", () => {
    const src = read("settings/page.tsx");
    const keys = src.slice(src.indexOf("const TAB_KEYS"), src.indexOf("] as const;", src.indexOf("const TAB_KEYS")));
    for (const k of ["accounts", "shipping", "seller", "pricing", "brand", "detail"]) expect(keys).toContain(`"${k}"`);
    for (const label of ["커머스 계정 관리", "배송 프로필", "판매자 정보", "가격 정책", "브랜드 관리", "상세페이지 관리"]) expect(src).toContain(label);
  });
  it("R-3 사용자 관리 API 라우트 4개가 없다", () => {
    for (const r of REMOVED_ROUTES) expect(existsSync(join(APP, r)), r).toBe(false);
  });
  it("R-4 앱 어디에서도 제거된 목록·관리 엔드포인트를 부르지 않는다(검색·링크 하위 경로는 예외)", () => {
    for (const f of walk(APP)) {
      const src = strip(readFileSync(f, "utf8"));
      expect(src, f).not.toMatch(/["'`]\/api\/comparison-shops/);
      expect(src, f).not.toMatch(/["'`]\/api\/domestic-price-sources["'`?]/);
      expect(src, f).not.toMatch(/["'`]\/api\/domestic-price-sources\/\$\{/);
    }
  });
});

describe("W. 사용자 쓰기 경로 제거(MI-RW-01 후속 · 운영 호출자 0 확인 후)", () => {
  const WRITE_FNS = ["createComparisonShop", "setComparisonShopActive", "updateComparisonShopCountry", "deleteComparisonShop", "setWorkspaceDomesticShopEnabled", "createDomesticPriceSource", "updateDomesticPriceSource", "deleteDomesticPriceSource"];
  it("W-1 쓰기 함수 8개가 앱 어디에도 정의·호출되지 않는다", () => {
    for (const file of walk(APP)) {
      const src = strip(readFileSync(file, "utf8"));
      for (const fn of WRITE_FNS) expect(src, `${file} · ${fn}`).not.toMatch(new RegExp(`\\b${fn}\\b`));
    }
  });
  it("W-2 🔴 카탈로그·사용자 설정 테이블에 쓰는 곳은 «검사 결과 기록» 하나뿐이다", () => {
    const hits: string[] = [];
    for (const file of walk(APP)) {
      const src = readFileSync(file, "utf8");
      const re = /from\("(domestic_price_sources|comparison_shops|workspace_domestic_shop_settings)"\)\s*\.(insert|update|upsert|delete)\(/g;
      /** 🟢 REGRESSION-BASELINE-CLEANUP-01 — Windows 경로 구분자를 `/` 로 맞춘다. 기대 목록은 그대로다. */
      for (const m of src.matchAll(re)) hits.push(`${file.slice(APP.length).replace(/\\/g, "/")}:${m[1]}.${m[2]}`);
    }
    expect(hits).toEqual(["/api/domestic-price-sources/_lib/domestic-price-source.ts:domestic_price_sources.update"]);
    const lib = readFileSync(join(APP, "api/domestic-price-sources/_lib/domestic-price-source.ts"), "utf8");
    const fn = lib.slice(lib.indexOf("export async function recordDomesticSourceCheckAttempt"));
    expect(fn.slice(0, fn.indexOf("\n}\n"))).toContain('from("domestic_price_sources").update(patch)');
  });
});

describe("P. 자동 검색 보존", () => {
  it("P-1 자동 검색·후보 링크 라우트는 남아 있다", () => {
    for (const r of ["api/domestic-price-sources/search/route.ts", "api/domestic-price-sources/links/route.ts", "api/comparison/search/route.ts", "api/market-categories/route.ts"]) {
      expect(existsSync(join(APP, r)), r).toBe(true);
    }
  });
  it("P-2 국내 자동 검사(run-domestic-price-check)는 여전히 내부 카탈로그를 읽는다", () => {
    const src = read("api/price-history/_lib/run-domestic-price-check.ts");
    expect(src).toContain('from "../../domestic-price-sources/_lib/domestic-price-source"');
    expect(src).toMatch(/listDomesticPriceSources\(/);
  });
  it("P-3 해외 자동 후보(overseas-auto-pool)·검색 라우트는 여전히 내부 카탈로그를 읽는다", () => {
    expect(read("api/price-history/_lib/overseas-auto-pool.ts")).toMatch(/input\.listShops \?\? listComparisonShops;/);
    expect(read("api/market-categories/route.ts")).toMatch(/listComparisonShops\(/);
    // 이 라우트는 문자열에 「/*」가 있어 주석 제거기가 본문을 삼킨다 — 원문에서 «호출 줄» 을 본다.
    expect(readFileSync(join(APP, "api/comparison/search/route.ts"), "utf8")).toMatch(/await listComparisonShops\(\)/);
    expect(read("api/domestic-price-sources/search/route.ts")).toMatch(/listDomesticPriceSources\(/);
  });
  it("P-4 내부 카탈로그 읽기 함수는 그대로 있다", () => {
    expect(read("api/domestic-price-sources/_lib/domestic-price-source.ts")).toMatch(/export async function listDomesticPriceSources\(/);
    expect(read("api/comparison-shops/_lib/comparison-shop.ts")).toMatch(/export async function listComparisonShops\(/);
  });
});

describe("D. 데이터 보존", () => {
  // 052·070 은 «자기 시드 행» 만 재삽입 전에 지우는 기존 시드다(이번 변경 이전부터 있다) — 그 둘 외에 새로 생기면 FAIL.
  const SEED_SELF_DELETE = new Set(["052_golf_market_sources_seed.sql", "070_global_comparison_sites_seed.sql"]);
  it("D-1 🔴 카탈로그·사용자 설정 테이블을 지우거나 비우는 migration 이 없다", () => {
    const dir = join(APP, "..", "..", "..", "..", "packages", "database", "prisma", "migrations_manual");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql"))) {
      const sql = readFileSync(join(dir, f), "utf8").toLowerCase();
      expect(sql, f).not.toMatch(/drop\s+table\s+(if\s+exists\s+)?(public\.)?(domestic_price_sources|comparison_shops|workspace_domestic_shop_settings)\b/);
      if (!SEED_SELF_DELETE.has(f)) expect(sql, f).not.toMatch(/(delete\s+from|truncate)\s+(public\.)?(domestic_price_sources|comparison_shops|workspace_domestic_shop_settings)\b/);
    }
  });
});
