import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { collectWebSearchUrls } from "../web-search-pool";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **G-A/G-B — 원상품 브랜드 미확인이면 AI Search 를 «묻지 않는다»**
 *        (CEO·CPO 확정 2026-12-07)
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 HTTP 0 · DB 0 · provider 호출 0. `search` 를 **스파이** 로 주입해 「부르지 않았다」를
 *    개수로 단언한다 — 🔴 「에러가 안 났다」를 「호출 0」으로 읽지 않는다.
 *
 * 🔴🔴 **이 파일이 지키는 것은 「차단」이 아니라 «차단 + 그 사실을 말함»** 이다.
 *    차단만 하고 화면이 조용하면 **검색하지 않은 상품을 검색한 것처럼** 보인다(CPO 완료 조건).
 */

const IDENTITY = {
  brand: "Bobo Choses",
  productName: "Hug Hairy Monster T-shirt",
  productCode: "B226AC009",
} as const;

/** 🟢 운영이 넘기는 모양 그대로 — 칸을 지어내지 않고 필요한 것만 좁혀 쓴다. */
type Identity = Parameters<typeof collectWebSearchUrls>[0]["identity"];
const identityWith = (brand: string | null | undefined): Identity =>
  ({ ...IDENTITY, brand } as unknown as Identity);

/** 🔴 호출되면 **테스트가 실패해야 한다** — 그래서 호출 수를 센다. */
const spySearch = () => vi.fn(async () => ({ organic: [], pages: 1 }) as never);

describe("A. 서버 차단 — brand 가 없으면 provider 를 부르지 않는다", () => {
  const BLOCKED: [string, string | null | undefined][] = [
    ["① 브랜드 필드 없음(undefined)", undefined],
    ["② 빈 문자열", ""],
    ["③ 공백만", "   "],
    ["④ 시즌코드가 상류에서 제거돼 빈 brand", ""],
  ];

  for (const [label, brand] of BLOCKED) {
    it(`A-${label} → NO_BRAND · provider 호출 0`, async () => {
      const search = spySearch();
      const r = await collectWebSearchUrls({
        identity: identityWith(brand),
        search,
        token: "dummy-token-not-used",
      } as unknown as Parameters<typeof collectWebSearchUrls>[0]);

      expect(r.metrics.skipped).toBe("NO_BRAND");
      /** 🔴🔴 이것이 이 계약의 핵심 단언이다. */
      expect(search).toHaveBeenCalledTimes(0);
      expect(r.urls).toEqual([]);
      expect(r.metrics.searches).toBe(0);
      /** 🔴 「물어보지 않았다」는 **실패가 아니다** — failed 로 적으면 오류로 읽힌다. */
      expect(r.metrics.failed).toBe(false);
      /** 🔴 질의를 만들지도 않았다(브랜드 없는 질의가 기록되면 다음 사람이 그것을 쓴다). */
      expect(r.metrics.query).toBeNull();
    });
  }

  it("A-⑤ 🔴 가드는 질의 조립보다 «앞» 에 있다 — 소스 순서로 잠근다", () => {
    const src = readFileSync(join(import.meta.dirname, "../web-search-pool.ts"), "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      "",
    );
    const guard = src.indexOf('metrics.skipped = "NO_BRAND"');
    /**
     * 🔴 **첫 등장은 `import` 문이다** — 그것으로 재면 늘 0 에 가까워 단언이 거짓이 된다
     *    (WU-110 이 기록한 그 함정). 🟢 그래서 **실제 호출 자리** 를 지목한다.
     */
    const query = src.indexOf("buildCompositeDiscoveryQuery(input.identity");
    const call = src.indexOf("await search(");
    expect(guard).toBeGreaterThan(-1);
    /** 🔴 뒤로 옮기면 브랜드 없는 「상품명 단독」 질의가 provider 까지 간다(WU-014 실측). */
    expect(guard).toBeLessThan(query);
    if (call > -1) expect(guard).toBeLessThan(call);
  });
});

describe("B. 정상 진행 — 유효한 브랜드는 기존 흐름 그대로", () => {
  it("B-1 🟢 브랜드가 있으면 NO_BRAND 가 아니다(검색 경로로 들어간다)", async () => {
    const search = spySearch();
    const r = await collectWebSearchUrls({
      identity: identityWith("Bobo Choses"),
      search,
      token: "dummy-token-not-used",
    } as unknown as Parameters<typeof collectWebSearchUrls>[0]);
    expect(r.metrics.skipped).not.toBe("NO_BRAND");
    /** 🟢 질의가 만들어졌다 = 가드를 통과했다. */
    expect(r.metrics.query).not.toBeNull();
  });

  it("B-2 🟢 한글 브랜드도 가드를 통과한다 — 정규화는 기존 비교기 소관이다", async () => {
    const r = await collectWebSearchUrls({
      identity: identityWith("보보쇼즈"),
      search: spySearch(),
      token: "dummy-token-not-used",
    } as unknown as Parameters<typeof collectWebSearchUrls>[0]);
    /**
     * 🔴 이 가드는 **「브랜드를 아는가」만** 본다 — alias 해석·영문화를 여기서 하지 않는다
     *    (그것은 `brandsCompatible` 의 일이고 이번 변경 범위가 아니다).
     */
    expect(r.metrics.skipped).not.toBe("NO_BRAND");
  });
});

describe("C. 기존 skip 사유 보존 — 순서만 늘었고 동작은 그대로다", () => {
  it("C-1 🟢 NO_MODEL_CODE 어휘가 살아 있다", () => {
    const src = readFileSync(join(import.meta.dirname, "../web-search-pool.ts"), "utf8");
    expect(src).toContain('"NO_MODEL_CODE"');
    expect(src).toContain('"NOT_CONFIGURED"');
    expect(src).toContain('"NO_BRAND"');
  });

  it("C-2 🔴 브랜드는 있고 토큰이 없으면 **NOT_CONFIGURED** 다 — NO_BRAND 로 뭉개지 않는다", async () => {
    const r = await collectWebSearchUrls({
      identity: identityWith("Bobo Choses"),
      token: "",
    } as unknown as Parameters<typeof collectWebSearchUrls>[0]);
    expect(r.metrics.skipped).toBe("NOT_CONFIGURED");
  });
});

describe("D. 🔴 상태 구분 계약 — 「묻지 않았다」는 「후보 0」이 아니다", () => {
  const panel = readFileSync(
    join(import.meta.dirname, "../../../../pipeline/commerce/DomesticPriceIntelligencePanel.tsx"),
    "utf8",
  );
  const code = panel.replace(/\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}|\/\/[^\n]*/g, "");

  it("D-1 🟢 안내 문구가 CPO 확정 문장 그대로 있다", () => {
    /**
     * 🔴 JSX 는 긴 문장을 **줄바꿈으로 쪼갠다** — 원문 그대로 `toContain` 하면 코드가
     *    맞는데도 FAIL 한다(내가 한 번 걸렸다). 🟢 공백을 접어서 **문장** 으로 본다.
     */
    const flat = panel.replace(/\s+/g, " ");
    expect(flat).toContain("원상품의 브랜드 정보를 확인할 수 없습니다");
    expect(flat).toContain("상품 정보를 확인한 후 다시 시도해 주세요");
    expect(flat).toContain("브랜드 확인이 되지 않아 AI Search를 진행하지 않았습니다");
  });

  it("D-2 🔴 `NO_BRAND` 에만 선다 — 다른 skip 사유로 이 문장을 만들지 않는다", () => {
    expect(code).toContain('webSearchSkipped === "NO_BRAND"');
    /** 🔴 느슨한 조건(truthy)으로 바꾸면 NOT_CONFIGURED 에도 브랜드 안내가 뜬다. */
    expect(code).not.toMatch(/webSearchSkipped\s*\?\s*\(/);
  });

  it("D-3 🔴🔴 안내가 후보 구역 «앞» 에 온다 — 빈 목록을 먼저 보여주지 않는다", () => {
    /**
     * 🔴🔴 **M2 음성 대조가 이 단언의 구멍을 찾았다.** 1차는 `indexOf("NO_BRAND")` 로
     *    재서, 조건을 `"__M2_MUTATION__"` 로 바꿔도 **통과했다** — `data-` 속성과
     *    주석에 그 글자가 남아 있어서다(WU-145 B-1 의 동어반복과 같은 계열).
     * 🟢 그래서 **실제 렌더 조건식** 을 좌표로 쓴다. 조건을 바꾸면 이 단언이 같이 죽는다.
     */
    const notice = code.indexOf('webSearchSkipped === "NO_BRAND"');
    const sections = code.indexOf("<TransientCandidateSections");
    expect(notice).toBeGreaterThan(-1);
    expect(sections).toBeGreaterThan(-1);
    expect(notice).toBeLessThan(sections);
  });

  it("D-4 🔴 skip 상태를 판정·요약·가격 축에 넘기지 않는다", () => {
    /** 🔴 `webSearchSkipped` 가 판정 함수 인자에 등장하면 FAIL 이다. */
    expect(code).not.toMatch(/buildMarketJudgement\([^)]*webSearchSkipped/);
    expect(code).not.toMatch(/webSearchSkipped[^\n]*priceTier/);
  });

  it("D-5 🔴 두 소비처 모두 배선됐다 — 자동 1회차 «그리고» 「🔄 다시 분석」", () => {
    /** 🔴 하나만 하면 다시 분석 때 직전 안내가 그대로 남는다(E2E-03 선례). */
    expect(code.match(/setWebSearchSkipped\(/g)?.length).toBe(2);
  });

  it("D-6 🟢 기존 두 상태 어휘는 그대로다 — 세 상태가 공존한다", () => {
    expect(code).toContain("setWebSearchEvidence(");
    expect(code).toContain("webSearchEvidence");
  });
});
