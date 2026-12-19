import { JSDOM } from "jsdom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { selectedMarketSourceScopes, sourceFitsScopes } from "@commerce/category";
import { comparisonShopCollectability } from "@commerce/crawler";

/**
 * GOLF-01 축 A(CEO 지시, 2026-09-15) — 설정 → 시장조사 사이트 관리.
 *
 * ── 왜 정적 렌더 판정을 하지 않나 ─────────────────────────────────────────
 * 이 저장소에서 "확인했다"는 판정이 아홉 번 사실과 달랐고, 전부 테스트 통과로
 * 닫은 것이다. 그래서 여기서는 실제로 jsdom에 설정 페이지를 마운트하고, 실제로
 * 탭을 누르고, 실제로 <select>를 바꾸고, 실제로 [편집샵 추가]를 클릭해서
 * **DOM에 남은 사이트 이름**과 **나간 요청 본문**으로만 판정한다.
 *
 * ── 아래 카탈로그는 지어낸 값이 아니다 ───────────────────────────────────
 * 마이그레이션 051/052 적용 직후(2026-09-15) 살아있는 DB를 SELECT해서 옮긴
 * 값이다. 도메인·카테고리·enabled·access_status 전부 실측 그대로다.
 *   domestic_price_sources 18행 (기존 16 + 골프 2)
 *   comparison_shops       28행 (기존 25 + 골프 3)
 */

const WS_A = "11111111-1111-1111-1111-111111111111";
const WS_B = "22222222-2222-2222-2222-222222222222";

type Access = "OK" | "BLOCKED" | "LOGIN_REQUIRED" | "API_DISCONTINUED" | null;

interface DomesticRow {
  id: string;
  name: string;
  domain: string;
  url: string;
  currency: string;
  categoryScope: string[];
  priority: "P0" | "P1" | "P2";
  collectionStrategy: "AUTO_API" | "AUTO_SCRAPE" | "MANUAL" | "NOT_AVAILABLE";
  status: "ACTIVE" | "PAUSED" | "NOT_AVAILABLE" | "ERROR";
  lastErrorMessage: null;
  lastCheckedAt: null;
  lastSuccessAt: null;
  source: "SYSTEM" | "USER";
  enabled: boolean;
  catalogEnabled: boolean;
  workspaceEnabled: boolean;
  accessStatus: Access;
  accessNote: string | null;
  workspaceId: string | null;
  /** GOLF-01.5 축 A(마이그레이션 053) — 053 적용 직후 살아있는 DB 실측:
   * 다나와 PRICE_COMPARISON · 네이버 쇼핑 DEMAND_DATA · 나머지 16행 null. */
  role: Role;
}
type Role = "PRICE_COMPARISON" | "PRICE_COLLECTION" | "DEMAND_DATA" | null;

function dom_(
  domain: string,
  name: string,
  scope: string[],
  catalogEnabled: boolean,
  strategy: DomesticRow["collectionStrategy"] = "MANUAL",
  status: DomesticRow["status"] = "ACTIVE",
  accessStatus: Access = null,
  role: Role = null,
): DomesticRow {
  return {
    role,
    id: `d-${domain}`,
    name,
    domain,
    url: `https://${domain}`,
    currency: "KRW",
    categoryScope: scope,
    priority: "P1",
    collectionStrategy: strategy,
    status,
    lastErrorMessage: null,
    lastCheckedAt: null,
    lastSuccessAt: null,
    source: "SYSTEM",
    // 이 목록은 listDomesticPriceSources가 이미 합쳐서 내려준 모양이다
    // (enabled = 카탈로그 ON && 셀러 ON). 셀러 설정이 없는 상태를 재현한다.
    enabled: catalogEnabled,
    catalogEnabled,
    workspaceEnabled: true,
    accessStatus,
    accessNote: null,
    workspaceId: null,
  };
}

/** 실측 18행. 아동 16행 중 카탈로그 ON은 11행이다(29CM·보보쇼즈·무신사·SSF·W컨셉 OFF). */
const DOMESTIC: DomesticRow[] = [
  dom_("29cm.co.kr", "29CM 키즈", ["FASHION_ACCESSORIES", "KIDS_FASHION", "WOMEN_FASHION"], false),
  dom_("bobochoses.com", "Bobo Choses Korea(공식)", ["KIDS_FASHION"], false, "AUTO_API"),
  dom_("chocoel.co.kr", "CHOCO.EL(초코엘)", ["KIDS_FASHION"], true, "AUTO_SCRAPE"),
  dom_("chouchouenfant.kr", "CHOUCHOU ENFANT(슈슈앙팡)", ["KIDS_FASHION"], true),
  dom_("coconjennie.com", "COCO & JENNIE(코코앤제니)", ["KIDS_FASHION"], true),
  dom_("deuxbebe.com", "DEUXBEBE(듀베베)", ["KIDS_FASHION"], true, "AUTO_SCRAPE"),
  dom_("foretforet.com", "포레포레", ["KIDS_FASHION"], true, "AUTO_SCRAPE"),
  dom_("karymarket.com", "KARYMARKET(캐리마켓)", ["KIDS_FASHION"], true),
  dom_("kidikidi.elandmall.co.kr", "키디키디", ["KIDS_FASHION", "KIDS_GOODS"], true),
  dom_("looxloo.com", "LOOXLOO", ["KIDS_FASHION"], true, "AUTO_SCRAPE"),
  dom_("musinsa.com", "무신사 키즈", ["FASHION_ACCESSORIES", "KIDS_FASHION", "WOMEN_FASHION"], false),
  dom_("nokimore.com", "NOKIMORE(노키모어)", ["KIDS_FASHION", "KIDS_GOODS"], true),
  dom_("ocokorea.com", "OCO(오씨오)", ["KIDS_FASHION"], true),
  dom_("rulii.co.kr", "RULII(루리샵)", ["KIDS_FASHION"], true, "AUTO_SCRAPE"),
  dom_("ssfshop.com", "SSF SHOP", ["FASHION_ACCESSORIES", "KIDS_FASHION", "WOMEN_FASHION"], false),
  dom_("wconcept.co.kr", "W컨셉", ["FASHION_ACCESSORIES", "KIDS_FASHION", "WOMEN_FASHION"], false),
  // 052가 넣은 골프 2곳.
  dom_("danawa.com", "다나와", ["GOLF"], true, "MANUAL", "ACTIVE", "OK", "PRICE_COMPARISON"),
  // GOLF-01.5 축 A(CEO 지시, 2026-09-16) — 053 이후 네이버 쇼핑은 LOGIN_REQUIRED가
  // 아니다. 검색 API가 2026-07-31 종료됐고, 셀러가 로그인해도 열리지 않는다.
  dom_(
    "shopping.naver.com",
    "네이버 쇼핑",
    ["GOLF"],
    true,
    "NOT_AVAILABLE",
    "NOT_AVAILABLE",
    "API_DISCONTINUED",
    "DEMAND_DATA",
  ),
];

interface OverseasRow {
  id: string;
  name: string;
  domain: string;
  url: string;
  country: string | null;
  currency: string | null;
  categoryScope: string[];
  accessStatus: Access;
  accessNote: string | null;
  source: "SYSTEM" | "USER";
  isActive: boolean;
  role: Role;
  /** 마이그레이션 053 실측: GDO='GDO' · Victoria='Victoria Golf(Xebio)' ·
   * Rakuten 市場=null(마켓플레이스 자체는 사업자가 아니다) · 아동 25행 null. */
  operatorKey: string | null;
  /** DB 컬럼이 아니다 — /api/comparison-shops가 packages/crawler에서 읽어
   * 붙여 준다(comparisonShopCollectability). 아동 25곳 중 Shopify suggest
   * 11곳 + childrensalon 1곳이 파서 있음이고, GDO·Victoria는 파서가 없다.
   *
   * GOLF-01.5 축 C(2026-09-16) — Rakuten 은 이제 «파서는 있고 키가 없다».
   * 그래서 한 칸으로는 못 말하고 네 칸이 됐다. 🔴 여기서 값을 지어내지 않고
   * 진짜 판정 함수가 계산하게 한다(아래 ovs 호출부). */
  parserAvailable: boolean;
  collectionMethod: "API" | "FEED" | "WEB" | null;
  credentialsConfigured: boolean | null;
  missingCredentials: string[];
}

function ovs(
  domain: string,
  name: string,
  scope: string[],
  accessStatus: Access = null,
  role: Role = null,
  operatorKey: string | null = null,
): OverseasRow {
  return {
    role,
    operatorKey,
    // 🔴 «수집 능력» 네 칸은 지어내지 않는다 — /api/comparison-shops 가 쓰는
    //    바로 그 함수로 계산한다(그게 실제 조사 경로가 쓰는 조건이다).
    ...comparisonShopCollectability(domain),
    id: `o-${domain}`,
    name,
    domain,
    url: `https://${domain}`,
    country: null,
    currency: null,
    categoryScope: scope,
    accessStatus,
    accessNote: null,
    source: "SYSTEM",
    isActive: true,
  };
}

/** 실측 28행. 051이 기존 25행에 KIDS_FASHION을 명시적으로 넣었다. */
const KIDS_OVERSEAS_DOMAINS = [
  "alexandalexa.com",
  "babyshop.com",
  "bobochoses.com",
  "bucketsandspades.com.au",
  "childrensalon.com",
  "cissyweras.com",
  "designerkidswear.com",
  "folkberlin.com",
  "isolabellakids.com",
  "junioredition.com",
  "kidbizkid.com",
  "kids-world.com",
  "kidsdepartment.nl",
  "kidsroom.de",
  "luksusbaby.com",
  "melijoe.com",
  "mytheresa.com",
  "nickis.com",
  "pandaandcub.com",
  "petitemaisonkids.com",
  "scoutandcokids.com",
  "shoppiccoliandco.com",
  "smallable.com",
  "studioplay.be",
  "villagekids.co.uk",
];

const OVERSEAS: OverseasRow[] = [
  // parserAvailable은 지어내지 않는다 — packages/crawler의 진짜 판정 함수로
  // 계산한다(그게 실제 조사 경로가 쓰는 그 조건이다).
  ...KIDS_OVERSEAS_DOMAINS.map((d) => ovs(d, d, ["KIDS_FASHION"])),
  ovs("shop.golfdigest.co.jp", "GDO 골프샵", ["GOLF"], "BLOCKED", "PRICE_COLLECTION", "GDO"),
  ovs("victoriagolf.co.jp", "Victoria Golf", ["GOLF"], "BLOCKED", "PRICE_COLLECTION", "Victoria Golf(Xebio)"),
  ovs("rakuten.co.jp", "Rakuten 市場", ["GOLF"], "OK", "PRICE_COLLECTION", null),
];

/* ══════════════════════ ① /api/market-categories — 실측 카탈로그로 센다 ══════════════════════ */

interface CategoryPayload {
  id: string;
  label: string;
  sourceCount: number;
  catalogSourceCount: number;
  overseasSourceCount: number;
  available: boolean;
}

async function callMarketCategories(): Promise<CategoryPayload[]> {
  vi.resetModules();
  vi.doMock("@/lib/auth/require-user", () => ({
    requireUser: async () => ({ ok: true, user: { workspaceId: WS_A } }),
  }));
  vi.doMock("../../api/domestic-price-sources/_lib/domestic-price-source", () => ({
    listDomesticPriceSources: async () => DOMESTIC,
  }));
  // isCollectableAccess는 진짜를 써야 한다 — 그게 이번에 판정을 바꾸는 함수다.
  vi.doMock("../../api/comparison-shops/_lib/comparison-shop", async () => {
    const actual = await vi.importActual<typeof import("../../api/comparison-shops/_lib/comparison-shop")>(
      "../../api/comparison-shops/_lib/comparison-shop",
    );
    return { ...actual, listComparisonShops: async () => OVERSEAS };
  });
  const { GET } = await import("../../api/market-categories/route");
  const body = (await (await GET()).json()) as { categories: CategoryPayload[] };
  vi.doUnmock("@/lib/auth/require-user");
  vi.doUnmock("../../api/domestic-price-sources/_lib/domestic-price-source");
  vi.doUnmock("../../api/comparison-shops/_lib/comparison-shop");
  return body.categories;
}

let CATEGORIES: CategoryPayload[] = [];

beforeAll(async () => {
  CATEGORIES = await callMarketCategories();
  console.log(
    "[GOLF-01 증거] 실측 카탈로그 기반 카테고리 목록: " +
      CATEGORIES.map(
        (c) =>
          `${c.label}=국내 ${c.sourceCount}곳/해외 ${c.overseasSourceCount}곳(${c.available ? "선택가능" : "준비중"})`,
      ).join(" · "),
  );
});

describe("GOLF-01 ① 카테고리별 조사 대상 수 — 등록됐다고 세지 않는다", () => {
  it("🔴 아동의류는 11곳 그대로다(회귀)", () => {
    const kids = CATEGORIES.find((c) => c.id === "KIDS_FASHION")!;
    expect(kids.sourceCount, "아동의류 국내 조사 대상 수가 실측 11곳에서 달라졌다").toBe(11);
    expect(kids.catalogSourceCount).toBe(11);
    expect(kids.available).toBe(true);
    // 051이 기존 25행에 KIDS_FASHION을 명시적으로 넣었으므로 해외도 그대로다.
    expect(kids.overseasSourceCount, "아동 해외 편집샵 25곳이 달라졌다").toBe(25);
  });

  it("🔴 골프용품이 열렸다 — 그리고 막힌 3곳은 세지 않는다", () => {
    const golf = CATEGORIES.find((c) => c.id === "GOLF")!;
    expect(golf.available, "골프 소스를 넣었는데 여전히 준비중이다").toBe(true);
    // 다나와만 센다. 네이버 쇼핑은 LOGIN_REQUIRED(+status NOT_AVAILABLE)라 빠진다.
    expect(golf.sourceCount, "로그인이 막는 사이트를 조사 대상으로 셌다").toBe(1);
    // Rakuten만 센다. GDO·Victoria는 BLOCKED라 빠진다.
    expect(golf.overseasSourceCount, "403으로 막힌 사이트를 조사 대상으로 셌다").toBe(1);
  });

  it("🔴 골프에 아동의류 소스가 한 곳도 섞이지 않는다", () => {
    const golfScopes = selectedMarketSourceScopes("GOLF");
    const domesticFit = DOMESTIC.filter((s) => sourceFitsScopes(s.categoryScope, golfScopes));
    const overseasFit = OVERSEAS.filter((s) => sourceFitsScopes(s.categoryScope, golfScopes));
    expect(domesticFit.map((s) => s.domain).sort()).toEqual(["danawa.com", "shopping.naver.com"]);
    expect(overseasFit.map((s) => s.domain).sort()).toEqual([
      "rakuten.co.jp",
      "shop.golfdigest.co.jp",
      "victoriagolf.co.jp",
    ]);
    // 반대 방향도 본다 — 골프 3곳이 아동 조사에 섞여 들어가지도 않는다.
    const kidsScopes = selectedMarketSourceScopes("KIDS_FASHION");
    expect(OVERSEAS.filter((s) => sourceFitsScopes(s.categoryScope, kidsScopes))).toHaveLength(25);
  });
});

/* ══════════════════════ ② 해외 검색 라우트 — 막힌 곳을 부르지 않는다 ══════════════════════ */

describe("GOLF-01 ② /api/comparison/search — 카테고리로 좁히고 막힌 곳은 호출하지 않는다", () => {
  async function searchWith(marketCategoryProfileId: string | null) {
    vi.resetModules();
    const calledDomains: string[][] = [];
    vi.doMock("@commerce/crawler", () => ({
      searchComparisonShops: async (_q: unknown, shops: { domain: string }[]) => {
        calledDomains.push(shops.map((s) => s.domain));
        return [];
      },
      verifySourcePriceDirect: async () => ({ status: "NOT_APPLICABLE", price: null, regularPrice: null }),
      attachProductMatchTruth: (_q: unknown, r: unknown) => r,
    }));
    vi.doMock("../../api/comparison-shops/_lib/comparison-shop", async () => {
      const actual = await vi.importActual<typeof import("../../api/comparison-shops/_lib/comparison-shop")>(
        "../../api/comparison-shops/_lib/comparison-shop",
      );
      return { ...actual, listComparisonShops: async () => OVERSEAS };
    });
    const { POST } = await import("../../api/comparison/search/route");
    await POST(
      new Request("http://localhost/api/comparison/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "TaylorMade Qi10 Driver 10.5",
          ...(marketCategoryProfileId ? { marketCategoryProfileId } : {}),
        }),
      }),
    );
    vi.doUnmock("@commerce/crawler");
    vi.doUnmock("../../api/comparison-shops/_lib/comparison-shop");
    return calledDomains[0] ?? [];
  }

  it("🔴 골프용품을 고르면 아동복 편집샵 25곳이 한 곳도 조회되지 않는다", async () => {
    const domains = await searchWith("GOLF");
    console.log(`[GOLF-01 증거] 골프 선택 → 해외 조회 대상 ${domains.length}곳: ${domains.join(", ")}`);
    expect(domains, "차단된 사이트를 호출했다 / 아동복이 섞였다").toEqual(["rakuten.co.jp"]);
    for (const kid of KIDS_OVERSEAS_DOMAINS) expect(domains).not.toContain(kid);
  });

  it("🔴 아동 상품은 예전처럼 25곳 전부 조회된다(회귀)", async () => {
    const domains = await searchWith("KIDS_FASHION");
    expect(domains).toHaveLength(25);
    expect(domains).not.toContain("rakuten.co.jp");
  });
});

/* ══════════════════════ ③ 설정 화면 — 진짜로 마운트하고 진짜로 누른다 ══════════════════════ */

let dom: JSDOM;
let container: HTMLDivElement;
let posts: { url: string; body: string }[];

/** 설정 화면의 다른 섹션(쿠팡 계정·배송 프로필·브랜드·템플릿·네이버·LotteON)이
 *  마운트 때 읽는 최소 모양. 이 테스트의 관심사가 아니라 전부 빈 값이다 —
 *  다만 undefined를 주면 loadAll()이 터져서 화면이 뜨지 않으므로 껍데기는 준다. */
const EMPTY_SETTINGS = {
  ok: true,
  configured: false,
  missing: [],
  values: { accessKeyMasked: null, secretKeySaved: false, vendorId: null, vendorUserId: null, sellerId: null, clientIdMasked: null, clientSecretSaved: false, apiKeySaved: false },
  profiles: [],
  templates: [],
  // /api/platform-status
  soon: [],
  fields: [],
};

beforeEach(() => {
  dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost/settings",
  });
  const w = dom.window as unknown as Window & typeof globalThis;
  Object.defineProperty(globalThis, "navigator", { value: w.navigator, configurable: true, writable: true });
  Object.assign(globalThis, {
    window: w,
    document: w.document,
    HTMLElement: w.HTMLElement,
    Element: w.Element,
    Node: w.Node,
    Event: w.Event,
    getComputedStyle: w.getComputedStyle.bind(w),
    requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  container = w.document.getElementById("root") as HTMLDivElement;

  posts = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : String(input);
    const json = (v: unknown) =>
      new Response(JSON.stringify(v), { headers: { "Content-Type": "application/json" } });
    if (init?.method === "POST") posts.push({ url, body: String(init.body ?? "") });
    if (url.includes("/api/market-categories")) return json({ ok: true, categories: CATEGORIES });
    if (url.includes("/api/domestic-price-sources")) return json({ sources: DOMESTIC, ok: true });
    if (url.includes("/api/comparison-shops")) return json({ shops: OVERSEAS, ok: true });
    // 플랫폼 지원 현황 표는 이 테스트의 관심사가 아니다 — null이면 화면이
    // "불러오지 못했습니다"만 그리고 넘어간다(형태를 흉내 내지 않는다).
    if (url.includes("/api/platform-status")) return json(null);
    // 설정 화면의 나머지 섹션들 — 이 테스트의 관심사가 아니므로 빈 값으로 연다.
    return json(EMPTY_SETTINGS);
  }) as typeof fetch;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function mountSettings() {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { act } = await import("react");
  const SettingsPage = (await import("../page")).default;

  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(SettingsPage));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return { root, act };
}

function q<T extends Element>(selector: string): T {
  const el = container.querySelector<T>(selector);
  if (!el) throw new Error(`엘리먼트를 찾지 못했다: ${selector}`);
  return el;
}

function typeInto(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto =
    el instanceof dom.window.HTMLSelectElement
      ? dom.window.HTMLSelectElement.prototype
      : dom.window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
}

/** 제목으로 섹션을 찾는다 — 국내/해외 두 목록이 같은 화면에 있으므로 눈에
 *  보이는 제목으로 가른다(테스트용 id를 새로 심지 않는다). */
function sectionByHeading(text: string): HTMLElement {
  const section = [...container.querySelectorAll("section")].find((s) =>
    (s.querySelector("h2")?.textContent ?? "").includes(text),
  );
  if (!section) throw new Error(`섹션을 찾지 못했다: ${text}`);
  return section as HTMLElement;
}

/** 목록의 각 줄에서 **사이트 이름 한 칸**만 뽑는다. 같은 줄의 배지("조사완료"
 *  "내가 추가")도 font-medium이라 줄 단위로 첫 칸만 읽는다. */
function shopNamesIn(headingText: string): string[] {
  return [...sectionByHeading(headingText).querySelectorAll("li")].map(
    (li) => li.querySelector("span.font-medium")?.textContent ?? "",
  );
}

/**
 * 🔴🔴 MI REAL-WORLD SPRINT 1(CPO 긴급 전략 정정 2026-12-16) — ③ 「설정 → 시장조사 사이트 관리」 화면 · ⑤ 그 화면의 역할 표시 ·
 *    ④ 「사이트 추가」 요청 단언은 **기능 자체가 제거되어** 은퇴했다(사용자 사이트 수동 등록·목록 관리 제거).
 *    🟢 남은 ①②④-a 는 **내부 자동 검색** 의 계약이라 그대로 지킨다(카테고리별 조사 대상 수 · /api/comparison/search 범위 · 소유자 조건).
 *    🟢 제거 자체는 `mi-rw-01-site-registry-ui-removed.test.ts` 가 잠근다(화면·라우트·호출이 되살아나면 FAIL).
 */

/* ══════════════════════ ④ 셀러 격리 — 남의 추가분은 내 목록에 없다 ══════════════════════ */

describe("GOLF-01 ④ 판매자 추가 사이트는 그 판매자만 본다", () => {
  it("🔴 목록 조회에 소유자 조건이 실제로 걸린다", async () => {
    vi.resetModules();
    const orExpressions: string[] = [];
    const chain = (table: string) => {
      const c: Record<string, unknown> = {};
      const self = () => c;
      Object.assign(c, {
        select: self,
        order: self,
        eq: self,
        or: (expr: string) => {
          orExpressions.push(`${table}:${expr}`);
          return c;
        },
        then: (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null }),
      });
      return c;
    };
    vi.doMock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => ({ from: chain }) }));
    const { listDomesticPriceSources } = await import(
      "../../api/domestic-price-sources/_lib/domestic-price-source"
    );
    await listDomesticPriceSources(WS_B);
    vi.doUnmock("@/lib/supabase-admin");

    console.log(`[GOLF-01 증거] 목록 조회 필터: ${orExpressions.join(" | ")}`);
    expect(
      orExpressions.some((e) => e === `domestic_price_sources:workspace_id.is.null,workspace_id.eq.${WS_B}`),
      "목록 조회가 소유자 조건 없이 카탈로그 전 행을 읽는다 — 남의 추가분이 그대로 보인다",
    ).toBe(true);
  });
});
