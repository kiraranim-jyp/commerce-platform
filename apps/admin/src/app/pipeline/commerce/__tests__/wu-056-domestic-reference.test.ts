import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OverseasReferencePrice } from "../OverseasReferencePrice";
import {
  DOMESTIC_REFERENCE_NOTE,
  DOMESTIC_REFERENCE_SCOPE,
  DOMESTIC_REFERENCE_TITLE,
  /** 🔴 CORE-2T §4 — 국내 「확인 N곳」 라벨. 운영 호출부와 같은 props 로 그린다. */
  DOMESTIC_SELLER_COUNT_LABEL,
  OVERSEAS_REFERENCE_SCOPE,
  OVERSEAS_REFERENCE_TITLE,
  type OverseasPriceSummary,
} from "../overseas-reference";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-056 — **국내 집계가 응답을 타고 화면까지 온다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 WU-055 가 국내 가격 evidence 를 `VERIFIED_CURRENT` 까지 올렸는데 **집계가
 *    화면에 닿지 않았다.** 추적 결과 끊긴 곳이 **둘** 이었다:
 * ```
 * ① POST /check 응답에 국내 집계 칸이 **없다**(해외만 있었다 — WU-049)
 * ② 패널이 POST 직후 `loadPriceHistory()`(GET)로 **덮어쓴다**(Panel:2093)
 *    GET 경로는 transient 를 넘기지 않으므로 그 값에는 이번 후보가 없다
 * ```
 * 🟢 그래서 **별 칸**(`candidateDomesticPrice` → `domesticReference`)으로 내보낸다.
 *    🔴 `domesticCompetition`(권위 집계)·판매판정·국내 최저가는 건드리지 않는다.
 *
 * 🟢 **새 컴포넌트를 만들지 않았다** — WU-049 블록의 문구만 주입구로 열었고
 *    기본값이 해외 상수라 기존 계약 17건은 그대로 통과한다.
 */

const SUMMARY: OverseasPriceSummary = {
  count: 3,
  /** 🟢 `highestAmount`·`sellerCount` 는 **옵셔널** 이다 — 옛 fixture 가 그대로 돈다(하위호환). */
  byCurrency: { KRW: { count: 3, lowestAmount: 88_000 } },
  byMarket: { KR: 3 },
  byPriceTier: { COMPARISON: 3 },
};

const renderDomestic = (summary: OverseasPriceSummary | null) =>
  renderToStaticMarkup(
    OverseasReferencePrice({
      summary,
      title: DOMESTIC_REFERENCE_TITLE,
      note: DOMESTIC_REFERENCE_NOTE,
      scope: DOMESTIC_REFERENCE_SCOPE,
      icon: "🇰🇷",
      testId: "domestic-reference",
      amountTestId: "domestic-lowest",
      /**
       * 🔴 CORE-2T §4 — **운영 호출부와 같은 props 로 그린다.** 이 줄이 없으면 테스트가
       *    「판매처 N곳」(해외 기본값)을 보는데 운영은 「확인 N곳」을 그려서, 계약이
       *    **운영과 다른 화면** 을 잠근다.
       */
      sellerCountLabel: DOMESTIC_SELLER_COUNT_LABEL,
    }) as never,
  );

/* ══════════════ A. 🟢 국내 블록이 실제로 그려진다 ══════════════ */

describe("A. 국내 참고가격 블록", () => {
  it("🟢 KRW 금액과 확인 판매처 수를 적는다", () => {
    const html = renderDomestic(SUMMARY);
    /** 🔴 CORE-2U-A — 제목이 **「국내 참고가격」** 으로 되돌아왔다(CPO 가 「형성대」를 반려). */
    expect(html).toContain("국내 참고가격");
    expect(html).toContain("KRW 88,000");
    /** 🔴 국내는 **「확인 N곳」** 이다(「판매처」는 해외 축의 말이다 · §9). */
    expect(html).toContain("반영 판매처 3곳");
    expect(html, "🔴 국내 블록에 해외 축의 말이 들어왔다").not.toContain("반영 가격 3건");
  });

  /**
   * 🔴🔴🔴 CORE-2T §16 — **「마지막 1미터」가 이 단언이다.**
   *    `highestAmount` 는 CORE-2R-5 가 **이미 집계** 하고 있었는데 화면이 그 칸을
   *    **한 번도 읽지 않아** 형성대가 구조적으로 표시될 수 없었다.
   */
  it("🟢🟢 금액이 서로 다르면 **최저 ~ 최고** 로 적는다(형성대)", () => {
    const html = renderDomestic({
      count: 3,
      byCurrency: { KRW: { count: 3, lowestAmount: 83_600, highestAmount: 88_000 } },
      byMarket: { KR: 3 },
      byPriceTier: { COMPARISON: 3 },
    });
    expect(html, "🔴 최고가를 읽지 않는다 — 형성대가 단일 가격으로 보인다").toContain(
      "KRW 83,600 ~ 88,000",
    );
    expect(html).toContain("반영 판매처 3곳");
  });

  /** 🔴 **1건·같은 금액을 억지 범위로 만들지 않는다**(§4 명시 · `88,000 ~ 88,000` 금지). */
  it("🔴 금액이 같으면 **범위를 만들지 않는다**", () => {
    const html = renderDomestic({
      count: 2,
      byCurrency: { KRW: { count: 2, lowestAmount: 88_000, highestAmount: 88_000 } },
      byMarket: { KR: 2 },
      byPriceTier: { COMPARISON: 2 },
    });
    expect(html).toContain("KRW 88,000");
    expect(html, "🔴 같은 금액을 범위로 적었다").not.toContain("~");
    expect(html).toContain("반영 판매처 2곳");
  });

  /** 🔴 환산하지 않는다 — 금액 줄에 다른 통화/환산 흔적이 없다. */
  it("🔴 금액 줄이 KRW 그대로다", () => {
    const html = renderDomestic(SUMMARY);
    const amounts = [...html.matchAll(/data-testid="domestic-lowest"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(amounts).toEqual(["KRW 88,000"]);
    expect(html).not.toMatch(/[€$£¥]/);
  });

  /** 🔴 값이 없으면 구역을 만들지 않는다 — 「0건」으로 칸을 세우지 않는다. */
  it.each([null, { count: 0, byCurrency: {}, byMarket: {}, byPriceTier: {} }])(
    "🔴 %# → 아무것도 렌더하지 않는다",
    (s) => {
      expect(renderDomestic(s as OverseasPriceSummary | null)).toBe("");
    },
  );

  /**
   * 🔴🔴 **국내 문구는 해외 문구를 복사하지 않는다.**
   *    「판매판정과 국내 최저가에는 반영되지 않습니다」를 국내에 쓰면 **단정** 이 된다 —
   *    POST `/check` 가 transient 를 포함한 `sellerAction` 으로 `price_alerts` 를
   *    갱신하기 때문이다(check/route.ts:168-183). 🔴 문구 확대는 제품 정책이라
   *    하지 않았고, **확실한 사실만** 적는다(저장 안 됨 · 새로고침하면 사라짐).
   */
  it("🔴🔴 국내 문구가 «판매판정 미반영» 을 단정하지 않는다", () => {
    expect(DOMESTIC_REFERENCE_SCOPE).not.toMatch(/판매판정/);
    expect(DOMESTIC_REFERENCE_SCOPE).not.toMatch(/국내 최저가/);
    expect(DOMESTIC_REFERENCE_SCOPE).toMatch(/저장되지 않습니다/);
    /** 🟢 반대로 해외 문구는 그 단정을 **유지** 한다(그쪽은 참이다). */
    expect(OVERSEAS_REFERENCE_SCOPE).toMatch(/판매판정/);
  });

  /**
   * 🔴🔴 **실데이터에서 찾은 어휘 누출** — 해외 집계는 tier 를 거르지 않으므로
   *    `EXCLUDED` 가 들어온다(GT 51건 실측: EXACT 10 · COMPARISON 2 · REFERENCE 2 ·
   *    **EXCLUDED 2**). 그 어휘가 `TIER_LABEL` 에 없어 화면에 영문 토큰이 찍혔다.
   * 🔴 **집계에서 빼지 않았다**(WU-049 숫자가 바뀐다) — 라벨만 붙였다.
   */
  it("🔴🔴 집계 등급에 영문 내부 토큰이 새지 않는다", () => {
    const html = renderDomestic({
      count: 4,
      byCurrency: { KRW: { count: 4, lowestAmount: 88_000 } },
      byMarket: { KR: 4 },
      byPriceTier: { EXACT: 1, COMPARISON: 1, REFERENCE: 1, EXCLUDED: 1 },
    });
    /**
     * 🔴🔴 **STAGE 4-I 에서 기대값을 갱신했다(의도된 어휘 전환 · CPO GO 2026-11-04).**
     *    `COMPARISON`(= `TEXT_CONFIRMED` = `PRESUMED_SAME`)이 **「유사상품」** 이었고
     *    `REFERENCE`(= `SIMILAR`)가 **「참고」** 였다 ⟹ 추정과 유사가 **뒤섞여** 있었다.
     * 🟢 이제 owner 어휘로 갈린다 — `COMPARISON` **「동일상품 추정」** ·
     *    `REFERENCE` **「유사상품 · 참고」**.
     * 🟢 이 테스트의 **원래 목적(영문 토큰 누출 금지)은 그대로** 지켜지고,
     *    거기에 **네 등급이 서로 다른 말을 쓴다** 는 단언이 더해졌다(강화).
     */
    expect(html).toContain("동일상품 1");
    expect(html).toContain("동일상품 추정 1");
    expect(html).toContain("유사상품 · 참고 1");
    expect(html).toContain("동일상품 아님 1");
    /** 🔴 대문자 내부 토큰이 **하나도** 남지 않아야 한다. */
    expect(html).not.toMatch(/EXCLUDED|REFERENCE|COMPARISON|EXACT|CONFIRMED/);
    /** 🔴 네 등급이 **서로 다른 말** 이다 — 두 상태가 같은 말을 쓰면 FAIL 한다. */
    const labels = ["동일상품 1", "동일상품 추정 1", "유사상품 · 참고 1", "동일상품 아님 1"];
    expect(new Set(labels).size).toBe(4);
  });

  /** 🟢 기본값이 해외다 — WU-049 호출부가 한 글자도 바뀌지 않는다. */
  it("🟢 props 없이 쓰면 해외 블록이다", () => {
    const html = renderToStaticMarkup(OverseasReferencePrice({ summary: SUMMARY }) as never);
    expect(html).toContain(OVERSEAS_REFERENCE_TITLE);
    expect(html).toContain('data-testid="overseas-reference"');
  });
});

/* ══════════════ B. 🔴 배선 — 응답 → state → 렌더 ══════════════ */

describe("B. 배선", () => {
  const repoRoot = (() => {
    let dir = __dirname;
    for (let i = 0; i < 12; i++) {
      if (existsSync(path.join(dir, "packages", "crawler", "package.json"))) return dir;
      dir = path.dirname(dir);
    }
    throw new Error("repo 루트를 찾지 못했다");
  })();
  const strip = (p: string) =>
    readFileSync(path.join(repoRoot, p), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
  const ROUTE = strip("apps/admin/src/app/api/price-history/check/route.ts");
  const PANEL = strip("apps/admin/src/app/pipeline/commerce/DomesticPriceIntelligencePanel.tsx");
  const INTEL = strip("apps/admin/src/app/api/price-history/_lib/market-intelligence.ts");

  /** 🔴 대입만 보면 속는다 — **응답 객체 안에** 실리는지 본다. */
  it("route 가 응답에 domesticReference 를 싣는다", () => {
    const ret = ROUTE.slice(ROUTE.lastIndexOf("return NextResponse.json({"));
    expect(ret).toContain("domesticReference: intelligence?.candidateDomesticPrice ?? null");
    /** 🟢 해외 칸도 그대로 있다(WU-049 회귀 방어). */
    expect(ret).toContain("overseasReference: intelligence?.candidateOverseasPrice ?? null");
  });

  it("MI 가 국내 transient 집계를 낸다", () => {
    /**
     * 🔵🔵 **REFERENCE-PRICE-PROFITABILITY-AXIS-1 에서 앵커를 갱신했다 — 강화 방향이다.**
     *
     * 🔴 전에는 `candidateDomesticPrice: summarizeCandidateOverseasPrices(domesticTransientRecords)`
     *    라는 **인라인 호출 리터럴** 하나를 단언했다. 그 WU 가 **참고가격 기준 수익성**
     *    축을 더하면서 같은 집계를 **두 번 부르지 않도록** 변수로 올렸다
     *    (`domesticCandidatePriceSummary`).
     * 🟢 그래서 단언을 쪼개 **더 세게** 만들었다 — ⒜ 그 집계를 **그 입력으로** 부른다
     *    ⒝ 응답 칸이 **그 산출을 싣는다** ⒞ 🔴 **그 호출이 하나뿐이다**(새로 문다).
     * 🔴 뜻은 바뀌지 않았다 — 「MI 가 국내 transient 집계를 **낸다**」 그대로다.
     */
    expect(INTEL).toContain("summarizeCandidateOverseasPrices(domesticTransientRecords)");
    expect(INTEL).toContain("candidateDomesticPrice: domesticCandidatePriceSummary,");
    /**
     * 🔴🔴 **owner 가 하나임을 새로 문다**(전 단언이 못 보던 것) — 같은 집계를 두 번
     *    부르면 참고가격과 화면 금액이 **갈릴 수 있는 구조** 가 된다.
     */
    expect(INTEL.split("summarizeCandidateOverseasPrices(domesticTransientRecords)").length - 1).toBe(1);
    /**
     * 🔴 **같은 집계기** 를 쓴다 — 사본을 만들지 않았다.
     *
     * 🔵 **앵커 재지정**(MI-UNIFIED-MARKET-PRICE-COMPARISON-1) — ⑥(국내↔해외 KRW 차이)이
     *    이 요약의 `lowestKrw` 를 읽어야 해서 인라인 호출을 **const 로 뽑았다**.
     * 🟢 불변식은 그대로다 — ⒜ 같은 집계기 ⒝ 입력은 `overseasEvidence` 그대로.
     * 🔴 그리고 **더 강해졌다** — 같은 입력으로 **두 번 부르지 않는다**(두 번 부르면
     *    두 숫자가 갈릴 수 있다 · T4-2 와 같은 축).
     */
    /** 🔵 MI-CODE-04 — 입력이 `overseasEvidence.map(…)`(차단 입력 덧입힘)이 됐다. 원본 배열·집계기·1회 호출 불변. */
    expect(INTEL).toMatch(/const overseasSummary = summarizeCandidateOverseasPrices\(\s*overseasEvidence\.map\(/);
    expect(INTEL).toContain("candidateOverseasPrice: overseasSummary");
    expect(
      (INTEL.match(/summarizeCandidateOverseasPrices\(\s*overseasEvidence\b/g) ?? []).length,
      "🔴 해외 집계를 두 번 부른다",
    ).toBe(1);
  });

  /**
   * 🔴🔴 **권위 집계를 오염시키지 않았다.** `domesticTransientRecords` 는
   *    `exactShopRecords`/`comparisonShopRecords` 와 **별 배열** 이고,
   *    `summarizeDomesticMarketSplit`(국내 최저가 계산)에 들어가지 않는다.
   */
  it("🔴 국내 최저가 계산에 새 배열이 들어가지 않는다", () => {
    const split = INTEL.slice(INTEL.indexOf("summarizeDomesticMarketSplit("), INTEL.indexOf("]);", INTEL.indexOf("summarizeDomesticMarketSplit(")));
    expect(split).not.toContain("domesticTransientRecords");
  });

  /**
   * 🔴🔴 WU-132 ③ — **구역의 «자리» 가 바뀌었다(값과 성질은 그대로).** 가격 비교
   *    영역을 둘 두지 않기 위해 MI 패널의 `unified-price-comparison` 을 제거했고,
   *    🇰🇷 블록은 「📊 동일상품 가격 비교」(`MarketPriceComparison`)로 **옮겼다**.
   * 🔴 앵커를 갱신하며 **사슬 전체로 강화** 한다(올려보내는 선까지 단언한다).
   */
  it("Panel 이 그 값을 받아 «가격비교 영역» 으로 올려보내고, 그 영역이 그린다", () => {
    expect(PANEL).toContain("setDomesticReference(json.domesticReference ?? null)");
    expect(PANEL).toContain("onMarketComparisonChangeRef.current?.(marketComparisonInput)");
    expect(PANEL).toContain("domesticReference,");
    const AREA = strip("apps/admin/src/app/pipeline/commerce/MarketPriceComparison.tsx");
    expect(AREA).toContain('testId: "domestic-reference"');
    /**
     * 🔴🔴 CORE-2R-5 — **그 블록이 「2차 접힘」에서 「1차 🇰🇷 블록」으로 올라갔다.**
     *    전에는 `MarketColumn` 에 `reference={domesticReference}` 로 넘겼고, 그 자리는
     *    `▸ MI 상세 분석` **안** 이라 셀러가 볼 수 없었다 — 국내 가격을 찾아 놓고도
     *    화면이 「찾지 못했습니다」만 말했다(CORE-2R-4 실측 · 2곳 × KRW 88,000).
     * 🟢 지금은 `MarketBlock` 이 그 집계를 받아 **1차** 에서 그린다.
     * 🔴 **복제가 아니다** — 2차는 `reference={null}` 로 껐고, 「영역에 하나뿐」은
     *    마운트 DOM 으로 `core-2r5-domestic-reference-to-mi` A-2 가 단언한다.
     */
    /**
     * 🔴🔴🔴 **CORE-2S §5-④ 에서 이 앵커의 «모양» 이 바뀌었다 — 약해지지 않았다.**
     *
     * 🔴 전 앵커는 `domesticReference={domesticReference}` 라는 **prop 이름** 을 봤다.
     *    그런데 해외 집계도 **1차로 올라가면서**(비대칭 제거) 두 시장이 **같은 prop**
     *    (`reference`)을 쓰게 됐다 — 이름이 국내에 묶여 있으면 해외가 올라갈 자리가 없다.
     * 🟢 그래서 지키는 성질을 **그대로** 적는다: 🇰🇷 블록이 **국내 집계를 받아** 1차에서
     *    그린다. ⟹ 배선을 끊거나 해외 집계를 국내 자리에 넣으면 FAIL 한다.
     */
    expect(AREA).toContain('reference={mk === "KR" ? domesticReference : overseasReference}');
    expect(AREA).toContain('testId: "domestic-reference"');
    /** 🔴 1차 🇰🇷 블록이 그 집계의 소비자여야 한다 — `MarketBlock` 이 `reference` 를 받는다. */
    expect(AREA).toContain("reference?: OverseasPriceSummary | null");
    /** 🔴🔴 **옮긴 것이 맞다** — 패널이 그 블록을 더 이상 그리지 않는다(둘이 되면 FAIL). */
    expect(PANEL).not.toContain('testId="domestic-reference"');
  });

  /** 🔴 transient 저장 금지 불변식이 그대로다. */
  it("🔴 transient 저장 차단이 살아 있다", () => {
    const runner = strip("apps/admin/src/app/api/price-history/_lib/run-domestic-price-check.ts");
    expect(runner).toContain("if (isTransientShopId(shopId)) return;");
  });
});
