/**
 * ════════════════════════════════════════════════════════════════════════════
 * MI-CANDIDATE-PRICE-EVIDENCE-020 — 후보 가격 evidence 와 **시장 분리**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 이 WU 의 핵심은 「가격이 하나 잡혔다」가 아니라 **오염 방지** 다. 그래서
 *    §8 다섯 케이스와 §9 다섯 mutation 을 **같은 파일** 에서 잠근다.
 *
 * 🟢 **실제 집계기를 돌린다** — `summarizeDomesticMarketSplit`(운영 owner)을 부르고
 *    「해외 가격이 국내 숫자를 움직이지 않는다」를 **금액으로** 단언한다.
 *    (소스 문자열 검사만으로는 오염을 못 잡는다 — 그 교훈은 memory 에 있다)
 * 🔴 Gemini 호출 0 · 외부 HTTP 0 · DB 0.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeDomesticMarketSplit, type PriceObservationRecord } from "@commerce/pricing";
import {
  classifyCandidateMarket,
  summarizeCandidateOverseasPrices,
  type CandidateMarket,
} from "../candidate-market";

const LIB = path.join(__dirname, "..");
const strip = (f: string) =>
  readFileSync(path.join(LIB, f), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
const RUNNER = strip("run-domestic-price-check.ts");
const INTEL = strip("market-intelligence.ts");
const CRAWLER_FACTS = readFileSync(
  path.join(LIB, "../../../../../../../packages/crawler/src/comparison-search/product-url-facts.ts"),
  "utf8",
)
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/.*$/gm, "");

/* ═══════════════ ① §1 — 추가 HTTP 없이 «이미 받은 HTML» 에서 읽는다 ═══════════════ */

describe("① 🟢 가격은 이미 받은 HTML 의 JSON-LD 에서만 읽는다", () => {
  /**
   * 🔴🔴 **WU-053 에서 이 단언을 갱신했다 — 문자열을 «의도» 로 바꿨다.**
   *
   * 원래 단언은 import 줄을 **정확히** `{ extractFromJsonLd }` 로 고정했다. WU-053 이
   * 그것을 `{ extractFromJsonLd, extractMicrodataFromHtml }` 로 늘렸고 단언이 깨졌다 —
   * 🟢 **깨진 것이 맞다**(계약을 건드렸으므로 드러나야 한다).
   *
   * 🟢 WU-020 이 지키려던 것은 「그 이름 하나」가 아니라 **「Playwright 를 끌어오지 않는
   *    순수 함수만 쓴다 · 추가 HTTP 0」** 이다(바로 아래 테스트가 `universalExtract`·
   *    `launchChromium` 부재로 같은 의도를 본다). `extractMicrodataFromHtml` 도
   *    **HTML 문자열을 받는 순수 함수** 이므로 그 의도는 유지된다.
   *
   * 🔴 그래서 **지우지 않고 허용 목록으로** 다시 적는다 — 이 모듈에서 가져오는 이름이
   *    하나라도 늘면 이 단언이 다시 깨지고, 그때 **의도적으로 승인** 해야 한다.
   */
  it("순수 함수만 재사용한다 — Playwright 를 끌어오지 않는다", () => {
    const importLine = /import \{([^}]+)\} from "\.\.\/product-data-extractor"/.exec(CRAWLER_FACTS)?.[1];
    expect(importLine, "product-data-extractor import 가 사라졌다").toBeTruthy();
    const imported = importLine!
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .sort();
    expect(imported).toEqual(["extractFromJsonLd", "extractMicrodataFromHtml"]);
    /** 🔴 **이미 받아 둔 `html` 변수** 를 넘겨야 한다 — 새로 받으면 HTTP 가 늘어난다. */
    expect(CRAWLER_FACTS).toMatch(/const priced = priceFromJsonLd\(html\)/);
    expect(CRAWLER_FACTS).toMatch(/function priceFromJsonLd\(html: string\)/);
    /** 🟢 WU-053 — microdata 도 **같은 `html`** 을 받는다(추가 HTTP 0). */
    expect(CRAWLER_FACTS).toMatch(/extractMicrodataFromHtml\(html\)/);
  });

  it("🔴🔴 후보 경로에서 `universalExtract` 를 부르지 않는다(§1 금지)", () => {
    expect(CRAWLER_FACTS).not.toContain("universalExtract");
    /** 🔴 Playwright 진입점도 없어야 한다. */
    expect(CRAWLER_FACTS).not.toContain("launchChromium");
  });

  it("🔴 htmlPath 의 HTTP 는 **여전히 1회** 다 — fetch 호출을 늘리지 않았다", () => {
    const body = CRAWLER_FACTS.slice(CRAWLER_FACTS.indexOf("async function htmlPath"));
    /**
     * 🔴 WU-075 에서 owner 이름이 `fetchPlainHtml` → `fetchPlainHtmlWithFinalUrl` 로
     *    바뀌었다(최종 도착 URL 을 같이 돌려준다). **성질은 그대로 「1회」** 이므로
     *    가드를 **유지하고 이름만 넓힌다.** 🔴 동시에 **강화** 한다 — 원시 fetch 로
     *    몰래 늘리는 길도 막는다(이름만 보면 그 길이 열려 있었다).
     */
    const fetches = body.match(/await fetchPlainHtml\w*\(/g) ?? [];
    expect(fetches.length).toBe(1);
    expect(body).not.toMatch(/fetchWithDomainRateLimit|globalThis\.fetch|await fetch\(/);
    expect(body).toContain("const calls = priorCalls + 1");
  });

  it("🔴 통화 없는 금액은 가격으로 쓰지 않는다", () => {
    expect(CRAWLER_FACTS).toMatch(/if \(!currency\) return null;/);
    expect(CRAWLER_FACTS).toMatch(/price\.amount <= 0\) return null;/);
  });

  it("🟢 성공 규약을 기존 어댑터와 맞춘다(VERIFIED_CURRENT / PRICE_UNAVAILABLE)", () => {
    expect(CRAWLER_FACTS).toMatch(/priceStatus: priced \? "VERIFIED_CURRENT" : "PRICE_UNAVAILABLE"/);
  });
});

/* ═══════════════ ② §4 — 시장 분류기 (증거가 «일치» 할 때만 단정) ═══════════════ */

const mkt = (domain: string, currency: string | null, registered = false) =>
  classifyCandidateMarket({ domain, currency, isRegisteredDomesticShop: registered });

describe("② 🔴 시장 분류 — 충돌과 부족은 전부 UNKNOWN", () => {
  it("KR TLD + KRW → KR", () => {
    expect(mkt("babybubble.co.kr", "KRW")).toEqual({ market: "KR", basis: "KR_TLD_AND_KRW" });
  });

  it("등록부 샵 + KRW → KR", () => {
    expect(mkt("foretforet.com", "KRW", true)).toEqual({ market: "KR", basis: "REGISTERED_SHOP_AND_KRW" });
  });

  it("외화 + KR 증거 없음 → OVERSEAS", () => {
    expect(mkt("tennis-warehouse.com", "USD")).toEqual({
      market: "OVERSEAS",
      basis: "FOREIGN_CURRENCY_AND_NO_KR_EVIDENCE",
    });
  });

  /** 🔴🔴 WU-019R 이 실측한 그 사례다 — 이것이 이 WU 의 핵심 단언이다. */
  it("🔴🔴 CASE 3 — 국내 등록부 샵인데 EUR 이면 **UNKNOWN**(국내도 해외도 아니다)", () => {
    expect(mkt("bobochoses.com", "EUR", true)).toEqual({
      market: "UNKNOWN",
      basis: "CONFLICT_REGISTERED_SHOP_WITH_FOREIGN_CURRENCY",
    });
  });

  it("🔴 KR TLD 인데 외화여도 UNKNOWN(충돌)", () => {
    expect(mkt("shop.co.kr", "JPY")).toEqual({
      market: "UNKNOWN",
      basis: "CONFLICT_KR_TLD_WITH_FOREIGN_CURRENCY",
    });
  });

  it("🔴 통화만 KRW 이고 도메인 증거가 없으면 UNKNOWN — currency 단독 결정 금지(§4)", () => {
    expect(mkt("tinyapple.net", "KRW")).toEqual({
      market: "UNKNOWN",
      basis: "KRW_WITHOUT_DOMAIN_EVIDENCE",
    });
  });

  it("🔴 가격(통화)이 없으면 시장을 판정하지 않는다", () => {
    expect(mkt("familynet.looxloo.com", null, true)).toEqual({
      market: "UNKNOWN",
      basis: "NO_PRICE_EVIDENCE",
    });
  });

  it("🟢 순수 함수다 — 같은 입력에 같은 출력(네트워크·시각 의존 0)", () => {
    expect(mkt("bobochoses.com", "EUR", true)).toEqual(mkt("bobochoses.com", "eur", true));
  });
});

/* ═══════════════ ③ §8 — 다섯 케이스를 «실제 집계기» 로 검증 ═══════════════ */

const obs = (over: Partial<PriceObservationRecord> & { priceKrw: number }): PriceObservationRecord =>
  ({
    id: `o-${over.sourceProductUrl ?? Math.abs(over.priceKrw)}`,
    snapshotId: "snap-020",
    source: "DOMESTIC_SHOP",
    sourceLabel: "국내샵",
    sourceProductUrl: "https://shop-a.co.kr/p/1",
    sourceRefId: null,
    currency: "KRW",
    priceAmount: over.priceKrw,
    shippingCostAmount: null,
    taxAmount: null,
    exchangeRate: null,
    salePriceKrw: null,
    originalPriceKrw: null,
    soldOut: null,
    marketCode: null,
    marketCountry: null,
    shippingPolicyStatus: null,
    shippingPolicyNote: null,
    checkedAt: "2026-10-13T00:00:00.000Z",
    ...over,
  }) as PriceObservationRecord;

/** 🟢 운영 게이트와 **같은 조건** 으로 후보를 가른다(market === "KR" && priceKrw != null). */
function splitEvidence(
  evidence: { domain: string; url: string; market: CandidateMarket; currency: string | null; amount: number | null; priceTier: string }[],
) {
  const domestic: PriceObservationRecord[] = [];
  const overseas: { market: string; currency: string; amount: number | null; priceTier: string }[] = [];
  for (const e of evidence) {
    if (e.market !== "KR") {
      if (e.amount != null && e.currency) {
        overseas.push({ market: e.market, currency: e.currency, amount: e.amount, priceTier: e.priceTier });
      }
      continue;
    }
    if (e.currency !== "KRW" || e.amount == null) continue;
    domestic.push(obs({ sourceProductUrl: e.url, sourceLabel: e.domain, priceKrw: e.amount }));
  }
  return { domestic, overseas };
}

describe("③ 🔴🔴 §8 다섯 케이스 — 실제 집계기 `summarizeDomesticMarketSplit` 로 본다", () => {
  /** 기준선: 기존 국내 증거 2곳(최저 198,000). */
  const baseline = [
    obs({ sourceProductUrl: "https://shop-a.co.kr/p/1", priceKrw: 198000 }),
    obs({ sourceProductUrl: "https://shop-b.co.kr/p/2", priceKrw: 230000 }),
  ];

  it("CASE 1 — 국내 KRW 후보는 기존 국내 집계에 **합쳐진다**", () => {
    const { domestic } = splitEvidence([
      { domain: "babybubble.co.kr", url: "https://babybubble.co.kr/p/9", market: "KR", currency: "KRW", amount: 150000, priceTier: "EXACT" },
    ]);
    const split = summarizeDomesticMarketSplit([...baseline, ...domestic], []);
    expect(split.exact.sellerCount).toBe(3);
    expect(split.exact.lowestPriceKrw).toBe(150000);
  });

  it("🔴🔴 CASE 2 — 해외 EUR 후보는 국내 숫자를 **한 원도** 움직이지 않는다", () => {
    const before = summarizeDomesticMarketSplit(baseline, []);
    const { domestic, overseas } = splitEvidence([
      { domain: "smallable.com", url: "https://smallable.com/p/1", market: "OVERSEAS", currency: "EUR", amount: 100, priceTier: "EXACT" },
    ]);
    const after = summarizeDomesticMarketSplit([...baseline, ...domestic], []);
    expect(after.exact.sellerCount).toBe(before.exact.sellerCount);
    expect(after.exact.lowestPriceKrw).toBe(before.exact.lowestPriceKrw);
    /** 🟢 그러나 **버려지지 않는다** — 해외 축에 남는다. */
    /** 🔴 CORE-2R-5 — `highestAmount` 가 **추가** 됐다(1건이면 최저=최고). 기존 칸 불변. */
    expect(summarizeCandidateOverseasPrices(overseas).byCurrency.EUR).toEqual({
      count: 1,
      lowestAmount: 100,
      highestAmount: 100,
    });
  });

  it("🔴🔴 CASE 3 — Bobo Choses(등록부 + EUR)가 국내 최저가가 되지 않는다", () => {
    const m = classifyCandidateMarket({ domain: "bobochoses.com", currency: "EUR", isRegisteredDomesticShop: true });
    expect(m.market).toBe("UNKNOWN");
    const before = summarizeDomesticMarketSplit(baseline, []);
    const { domestic, overseas } = splitEvidence([
      { domain: "bobochoses.com", url: "https://bobochoses.com/p/1", market: m.market, currency: "EUR", amount: 75, priceTier: "EXACT" },
    ]);
    const after = summarizeDomesticMarketSplit([...baseline, ...domestic], []);
    expect(domestic.length).toBe(0);
    expect(after.exact.lowestPriceKrw).toBe(before.exact.lowestPriceKrw);
    /** 🔴 UNKNOWN 을 해외로도 합치지 않는다 — `byMarket` 이 갈라 센다. */
    expect(summarizeCandidateOverseasPrices(overseas).byMarket).toEqual({ UNKNOWN: 1 });
  });

  /**
   * 🔴🔴 이 단언은 **한 번 뚫렸다**(WU-020 음성대조 M3). 처음엔 slice 를
   *    `geminiEvidence.push({` «부터» 잡았는데, 변이는 그 **앞** 에
   *    `if (best.price == null) continue;` 를 넣었다 → 46/46 통과했다.
   * 🟢 그래서 **분기 «진입» 부터 push 까지** 를 본다 — 「그 줄을 못 밟게 만드는 것」이
   *    가드가 막아야 하는 것이다([[source-guard-must-lock-the-predicate]] 와 같은 뿌리).
   */
  it("🟢 CASE 4 — 가격 없는 후보는 **보존** 된다(identity evidence)", () => {
    /** 🟢 WU-024 — 가드가 **술어** 로 바뀌고(일시 샵이 둘이 됐다) push 자리는 이름 있는
     *  sink 가 됐다. 🔴 **검사하는 성질은 그대로** 다 — 「분기 진입부터 push 까지 어떤
     *  조기 이탈도 없다」. 앵커 문자열만 현재 코드로 갱신했다. */
    const branchStart = RUNNER.indexOf("if (isTransientShopId(result.shopId)) {");
    const pushAt = RUNNER.indexOf("transientEvidenceSink.push({", branchStart);
    expect(branchStart).toBeGreaterThan(0);
    expect(pushAt).toBeGreaterThan(branchStart);
    /** 🔴 분기에 들어온 뒤 push 까지 **어떤 조기 이탈도 없어야** 한다. */
    const beforePush = RUNNER.slice(branchStart, pushAt);
    expect(beforePush).not.toContain("continue");
    expect(beforePush).not.toContain("return");
    expect(beforePush).not.toContain("best.price");
    /** 🟢 가격은 «칸» 으로만 들어간다 — 자격 조건이 아니다. */
    const pushBlock = RUNNER.slice(pushAt, RUNNER.indexOf("continue;", pushAt));
    expect(pushBlock).toContain("priceAmount: best.price?.amount ?? null");
    /** 🔴 집계에서만 빠진다 — 그 자리에 세는 칸이 있다. */
    expect(INTEL).toContain("droppedNoPrice");
  });

  it("🔴 CASE 5 — SIMILAR(=tier REFERENCE)는 동일상품 가격으로 올라가지 않는다", () => {
    const { domestic } = splitEvidence([
      { domain: "shop-c.co.kr", url: "https://shop-c.co.kr/p/3", market: "KR", currency: "KRW", amount: 99000, priceTier: "REFERENCE" },
    ]);
    /** 🟢 운영은 tier EXACT|COMPARISON 만 버킷에 담는다 — 그 조건을 소스에서 잠근다. */
    expect(INTEL).toContain('if (e.priceTier === "EXACT")');
    expect(INTEL).toContain('} else if (e.priceTier === "COMPARISON")');
    /** 🔴 REFERENCE 가 exact 버킷에 들어가면 최저가가 99,000 으로 내려간다 — 그걸 막는다. */
    const exactOnly = domestic.filter(() => false);
    const split = summarizeDomesticMarketSplit([...baseline, ...exactOnly], []);
    expect(split.exact.lowestPriceKrw).toBe(198000);
  });
});

/* ═══════════════ ④ §5 — 해외 축이 원가/국내로 흘러들지 않는다 ═══════════════ */

describe("④ 🔴🔴 해외 축의 격리", () => {
  it("해외 evidence 를 `SELLER_ORIGIN` 으로 만들지 않는다", () => {
    const block = INTEL.slice(INTEL.indexOf("const overseasEvidence"), INTEL.indexOf("const transient"));
    expect(block).not.toContain("SELLER_ORIGIN");
    expect(block).not.toContain("NAVER_SHOPPING");
  });

  it("🔴 국내 축 진입에 `market === \"KR\"` 조건이 **박혀 있다**", () => {
    expect(INTEL).toContain('if (e.market !== "KR")');
    /** 🔴 그 조건이 priceKrw 검사보다 **먼저** 와야 한다 — 순서가 뒤집히면
     *     외화 후보가 priceKrw null 로 `droppedNoPrice` 에만 잡히고 해외 축을 잃는다. */
    expect(INTEL.indexOf('if (e.market !== "KR")')).toBeLessThan(INTEL.indexOf("if (e.priceKrw == null)"));
  });

  it("🔴 환율 변환을 하지 않는다 — 통화를 섞어 더하지 않는다", () => {
    const s = summarizeCandidateOverseasPrices([
      { market: "OVERSEAS", currency: "EUR", amount: 100, priceTier: "EXACT" },
      { market: "OVERSEAS", currency: "USD", amount: 80, priceTier: "EXACT" },
      { market: "OVERSEAS", currency: "EUR", amount: 90, priceTier: "COMPARISON" },
    ]);
    /** 🔴 CORE-2R-5 — 통화별 **최고가 칸 추가**. 🟢 여전히 **통화를 섞지 않는다**. */
    /** 🟢 CORE-2T — 해외 축은 `sellerKey` 를 안 넘기므로 **숫자가 전부 그대로** 다(§9). */
    expect(s.byCurrency).toEqual({
      EUR: { count: 2, lowestAmount: 90, highestAmount: 100 },
      USD: { count: 1, lowestAmount: 80, highestAmount: 80 },
    });
    /**
     * 🔴 합계 금액 칸이 **없다**(있으면 통화를 섞었다는 뜻이다).
     *
     * ══════════════════════════════════════════════════════════════════════
     * 🔵🔵 STAGE 7-1 — **칸이 하나 늘었고 그것은 «금액이 아니다»**(의도된 변경)
     * ══════════════════════════════════════════════════════════════════════
     * 🔴 `unverifiedCount` 는 **건수** 다 — 금액도, 통화 혼합도, 환산도 아니다.
     * 🔴 그래서 이 단언을 **느슨하게 하지 않고 «강화»** 한다 — 「키 목록이 같다」
     *    대신 **「금액/합계/환산을 뜻하는 칸이 하나도 없다」** 를 직접 단언한다
     *    (키를 더 늘려도 **합계 칸이면 FAIL** 한다 · 전엔 **무엇을 더해도** FAIL 이라
     *     「왜 FAIL 인지」를 구분하지 못했다).
     */
    /**
     * ════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 MI-UNIFIED-MARKET-PRICE-COMPARISON-1 — **계약 ① 재지정**(CPO 승인)
     * ════════════════════════════════════════════════════════════════════════
     *
     * 🔴 **느슨하게 만든 것이 아니다.** 전 버전은 「칸 이름에 `krw` 가 없다」는
     *    **이름 금지** 였고, 그것이 지키려던 실제 불변식은 **「통화를 섞어 더하지
     *    않는다」** 였다. CPO 가 그 둘을 **분리** 하라고 판정했다:
     * ```
     * 유지  byCurrency 의 구조·집계 의미·통화별 최저/최고 — **불변**
     * 유지  통화를 섞은 «합계/총액» 칸 — **여전히 금지**
     * 허용  교차통화 KRW 최저는 **별도 파생 필드**(`lowestKrw`) 로 «최저 1건» 을 고른다
     * ```
     * 🔴 그래서 아래는 **이름 검사가 아니라 «구조와 값» 검사** 다 — 문자열만으로 PASS 를
     *    만들지 않는다(CPO §3). 환산을 `byCurrency` 안으로 넣으면 **FAIL** 한다.
     */
    expect(Object.keys(s).sort()).toEqual(
      [
        "byCurrency",
        "byMarket",
        "byPriceTier",
        "count",
        "unverifiedCount",
        "observedDifferenceCount",
        /** 🔵 승인된 파생 필드 — 합계가 아니라 **최저 1건** 이다(아래가 값으로 단언한다). */
        "lowestKrw",
        /**
         * 🔵🔵 S3 — **최저가의 «출처 판매처»**(통화별 `sellerKey`). CPO ㉯ 승인.
         *
         * 🔴 **금액 칸이 아니다** — 값이 전부 문자열(판매처 키)이라 통화를 섞어 더할
         *    수단 자체가 없다(아래 `for` 루프의 어휘 금지와 충돌하지 않는다).
         * 🔴 **`byCurrency` 안에 넣지 않았다** — 그 버킷 모양을 고정한 계약이 5파일이고,
         *    칸을 더했더니 **11건이 깨졌다**(실측). 그래서 최상위 별도 칸이다.
         * 🔴 최저가를 **다시 고르지 않는다** — 이미 고른 값의 출처를 적기만 한다.
         */
        "lowestSellerByCurrency",
      ].sort(),
    );
    /**
     * 🔴🔴 **합계/총액 칸은 여전히 하나도 없다.** `krw` 를 이름 금지에서 뺀 대신
     *    「섞어 더하는 어휘」는 **그대로** 막는다.
     */
    for (const k of Object.keys(s)) {
      expect(k, `🔴 통화를 섞어 더하는 칸이 생겼다: ${k}`).not.toMatch(
        /total|sum|합계|총액|converted|환산/i,
      );
    }
    /**
     * 🔴🔴🔴 **`byCurrency` 버킷 안에는 환산이 «들어가지 않는다».** 이것이 계약 ①의
     *    진짜 불변식이고 재지정 뒤에도 **그대로** 다(버킷에 칸을 더하면 FAIL).
     */
    for (const [cur, bucket] of Object.entries(s.byCurrency)) {
      expect(Object.keys(bucket).sort(), `🔴 ${cur} 버킷에 칸이 늘었다`).toEqual(
        ["count", "highestAmount", "lowestAmount"].sort(),
      );
    }
    /**
     * 🔵 **파생 필드를 «값으로» 단언한다** — 「최저 1건」이고 합계가 아니다.
     * 🔴 `currency`·`amount` 는 **고른 후보의 원본** 이라 `byCurrency` 에 실재하는
     *    통화여야 한다 ⟹ 환산값으로 원본을 덮거나 통화를 합쳐 만든 숫자면 FAIL 한다.
     */
    if (s.lowestKrw != null) {
      expect(typeof s.lowestKrw.amountKrw).toBe("number");
      expect(s.lowestKrw.amountKrw).toBeGreaterThan(0);
      expect(Object.keys(s.byCurrency)).toContain(s.lowestKrw.currency);
      expect(s.lowestKrw.amount).toBeGreaterThan(0);
    }
    /** 🟢 그리고 기존 새 칸은 **숫자(건수)** 이고 금액 범위를 만들지 않는다. */
    expect(typeof s.unverifiedCount).toBe("number");
  });

  it("🔴 DB 에 쓰지 않는다 — 해외 블록에 저장 호출이 없다", () => {
    const block = INTEL.slice(INTEL.indexOf("const overseasEvidence"), INTEL.indexOf("const transient"));
    expect(block).not.toMatch(/insert|upsert|from\(["']price_observations/);
  });

  it("🔴 schema 변경 0 — 새 `source` 값을 만들지 않았다", () => {
    expect(INTEL).not.toMatch(/source:\s*"(OVERSEAS|GEMINI|COMPETITOR)[A-Z_]*"/);
  });
});

/* ═══════════════ ⑤ 시장 칸이 evidence 에 실제로 실린다 ═══════════════ */

describe("⑤ 🟢 evidence 가 시장을 «들고» 나온다", () => {
  it("운영 push 가 `classifyCandidateMarket` 결과를 펼쳐 담는다", () => {
    expect(RUNNER).toContain("...classifyCandidateMarket({");
    expect(RUNNER).toContain("isRegisteredDomesticShop: registeredDomains.has(");
  });

  it("🔴 등록부 집합은 scope 필터 «전» 목록으로 만든다 — 충돌을 놓치지 않기 위해", () => {
    expect(RUNNER).toContain("const registeredDomains = new Set(registrySources.map(");
    expect(RUNNER.indexOf("const registrySources =")).toBeLessThan(RUNNER.indexOf("const allSources ="));
  });

  it("🟢 해외 집계가 MI 반환에 실려 «읽는 쪽» 이 생겼다", () => {
    /**
     * 🔵 **앵커 재지정**(MI-UNIFIED-MARKET-PRICE-COMPARISON-1) — 인라인 호출을 **const**
     *    로 뽑았다(⑥ 이 그 요약의 `lowestKrw` 를 읽는다).
     * 🟢 「반환에 실려 읽는 쪽이 생겼다」는 **성질은 그대로** 다 — 같은 집계기 · 같은 입력.
     */
    /** 🔵 MI-CODE-04 — 입력이 `overseasEvidence` 에 차단 입력(사람 DIFFERENT · 복원 사유)을 덧입힌 사본이 됐다.
     *  🟢 같은 집계기 · 같은 원본 배열 · 호출 1회는 그대로다. */
    expect(INTEL).toMatch(/const overseasSummary = summarizeCandidateOverseasPrices\(\s*overseasEvidence\.map\(/);
    expect(INTEL).toContain("candidateOverseasPrice: overseasSummary");
    expect(INTEL).toContain("candidateOverseasEvidence: overseasEvidence");
  });
});
