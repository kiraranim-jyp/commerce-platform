import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { resolveListingPrice, resolveSourcePrice } from "@commerce/pricing";
import { extractFromJsonLd } from "@commerce/crawler/src/product-data-extractor";
import type { ExtractedProductData } from "@commerce/crawler/src/product-data-extractor";
import { buildCanonicalProduct } from "../canonical-product";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * D12 — **「우리가 버렸다」를 「원본에 없었다」로 적지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 계약이 생긴 이유.**
 * ```
 * universal-extractor 는 원본 국가 통화가 아닌 가격을 «버린다»(실측: smallable
 * KRW 98,784 · junioredition KRW 52,400). 🔴 그런데 그 줄이 `price` 만 비우고
 * `priceValidity` 를 세우지 않아서, canonical 의 폴백
 *   priceValidity ?? (price ? "VALID" : "MISSING")
 * 이 그것을 **MISSING(가격 데이터 자체가 없다)** 으로 적었다.
 * ⟹ 셀러가 「페이지에 가격이 없었다」와 「가격은 있었는데 우리가 통화 때문에
 *    안 썼다」를 **구분할 수 없었다.** 표준 §0.3 ③「누락 ↔ 불일치 구분」과
 *    ④「원본 + 정규화 둘 다 보존」이 그 자리에서 깨졌다.
 * ```
 * 🟢 그래서 이 계약은 **생산자(버리는 지점) ↔ 소비자(canonical 변환)를 잇는다** —
 *    한쪽만 보면 「전략은 세운다」까지만 증명되고 경로가 버리는 것을 못 본다
 *    (WU-110 · WU-137 이 기록한 그 함정).
 * 🔴 네트워크 0 · Playwright 0.
 */

const CRAWLER = path.join(__dirname, "..", "..", "..", "..", "..", "..", "..", "packages", "crawler", "src");
const PRICING = path.join(__dirname, "..", "..", "..", "..", "..", "..", "..", "packages", "pricing", "src");
const SHARED = path.join(__dirname, "..", "..", "..", "..", "..", "..", "..", "packages", "shared", "src");

/** 🔴 주석을 벗긴다 — 주석에 적힌 이름을 배선으로 읽으면 가드가 거짓 통과한다(헌장 §5). */
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

const EXTRACTOR_SRC = readFileSync(path.join(CRAWLER, "universal-extractor.ts"), "utf8");
const EXTRACTOR = strip(EXTRACTOR_SRC);
const VALIDITY_SRC = readFileSync(path.join(PRICING, "price-validity.ts"), "utf8");
const LISTING_SRC = strip(readFileSync(path.join(PRICING, "listing-price.ts"), "utf8"));
const TYPES_SRC = readFileSync(path.join(SHARED, "product-types.ts"), "utf8");

/** 🔴 좌표를 추측하지 않는다 — 통화 거부 블록만 자른다. */
function rejectionBlock(src: string): string {
  const start = src.indexOf("const expectedCurrency = expectedCurrencyFor(url);");
  expect(start).toBeGreaterThan(-1);
  const end = src.indexOf("return {", start);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
}

/** 선언 한 줄에서 따옴표로 묶인 상태 이름만 뽑는다. */
function unionMembers(line: string): string[] {
  return [...line.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]).sort();
}

const FIVE = ["INVALID", "MISSING", "REJECTED_CURRENCY", "UNRESOLVED", "VALID"];

const canonical = (productData: Partial<ExtractedProductData>) =>
  buildCanonicalProduct(
    "https://www.smallable.com/en/product/pop-t-shirt-123",
    { options: [], ...productData } as ExtractedProductData,
    {} as never,
    [],
  );

/* ─────────────────── A. 상태 어휘 — owner 하나 · 복제는 대조한다 ─────────────────── */
describe("D12 A. PriceValidity 다섯 상태", () => {
  it("🔴 A-1 owner 선언에 REJECTED_CURRENCY 가 있고 **다섯** 이다", () => {
    const line = VALIDITY_SRC.split("\n").find((l) => l.includes("export type PriceValidity"));
    expect(line, "owner 선언을 찾지 못했다").toBeTruthy();
    expect(unionMembers(line as string)).toEqual(FIVE);
  });

  it("🔴🔴 A-2 shared 의 복제 선언이 owner 와 **같은 다섯** 이다", () => {
    /**
     * 🔴 복제가 불가피한 이유는 하나다 — `@commerce/pricing` 이 이미
     *    `@commerce/shared` 를 의존하므로 역방향 import 는 **순환 의존** 이다.
     * 🟢 그래서 import 로 묶는 대신 **이 계약이 두 선언을 대조** 한다.
     *    한쪽만 고치면 경계에서 조용히 좁아진다(WU-095 「복제본이 셋」).
     */
    const line = TYPES_SRC.split("\n").find((l) => /^\s*priceValidity:\s*"VALID"/.test(l));
    expect(line, "shared 의 priceValidity 선언을 찾지 못했다").toBeTruthy();
    expect(unionMembers(line as string)).toEqual(FIVE);
  });

  it("🔴 A-3 listing-price 는 리터럴을 **베끼지 않는다** — owner 타입을 쓴다", () => {
    expect(LISTING_SRC).toContain("priceValidity: PriceValidity;");
    expect(LISTING_SRC).not.toMatch(/priceValidity:\s*"VALID"\s*\|/);
  });

  it("🔴 A-4 `resolveSourcePrice` 는 이 상태를 **내지 않는다**", () => {
    /** 통화 적격성은 원본 URL 을 아는 호출부의 일이다 — 그 함수 안에 사이트별
     *  예외를 만들지 않는다는 기존 원칙 그대로다. */
    const body = strip(VALIDITY_SRC);
    const at = body.indexOf("export function resolveSourcePrice");
    expect(at).toBeGreaterThan(-1);
    expect(body.slice(at)).not.toContain("REJECTED_CURRENCY");
  });
});

/* ─────────────────── B. 생산자 — 버리는 지점이 상태를 세운다 ─────────────────── */
describe("D12 B. 통화 거부 지점(느린 경로)", () => {
  it("🔴🔴 B-1 거부 지점이 `REJECTED_CURRENCY` 를 세운다", () => {
    expect(rejectionBlock(EXTRACTOR)).toContain('productData.priceValidity = "REJECTED_CURRENCY"');
  });

  it("🔴 B-2 거부한 금액·통화를 `rejectedPrice` 로 보존한다", () => {
    const block = rejectionBlock(EXTRACTOR);
    expect(block).toContain("productData.rejectedPrice =");
    expect(block).toContain("currency: got");
  });

  it("🔴🔴 B-3 `price` 는 **계속 비운다** — 거부한 통화를 가격·원가로 쓰지 않는다", () => {
    const block = rejectionBlock(EXTRACTOR);
    expect(block).toContain("productData.price = undefined;");
    /** 🔴 상태만 세우고 금액을 남기면 「값 자체를 본다」는 소비처들
     *    (listing-price · profitability)이 거부된 통화를 집을 수 있다. */
    expect(block).not.toMatch(/productData\.price\s*=\s*\{/);
  });

  it("🔴 B-4 `priceRawText` 는 세우지 **않는다** — 숫자 인식에 성공했다", () => {
    /** 그 칸의 화면 문구는 「숫자로 인식하지 못했습니다」다. 여기서 쓰면 거짓이다. */
    expect(rejectionBlock(EXTRACTOR)).not.toContain("priceRawText");
  });

  it("🟢 B-5 원상품 사슬에서 가격을 버리는 지점은 **하나** 다", () => {
    const hits = EXTRACTOR.match(/productData\.price = undefined;/g) ?? [];
    expect(hits.length, "거부 지점이 늘면 각 자리가 상태를 세워야 한다").toBe(1);
  });

  it("🔴🔴 B-6 그 블록을 «일으키는 조건» 까지 잠근다 — 문장만 보면 게이트를 꺼도 통과한다", () => {
    /** 🔴 PR#7↔#8 통합 재검증의 변이 P1(`if (…) {` → `if (false) {`)이 B-1~B-5 를
     *    **전부 통과** 했다. 문장은 그대로 남고 그것을 실행시키는 조건만 사라지기
     *    때문이다 — 「가드는 술어까지 잠근다」는 그 함정이다.
     *  🔴 이 단언은 **행동을 바꾸지 않는다** — 느린 경로의 기존 조건을 그대로 적는다.
     *    빠른 경로에 통화 가드를 두지 않는 결정(D13 · CPO 확정)은 **건드리지 않는다**. */
    const block = rejectionBlock(EXTRACTOR);
    expect(block).toContain(
      "const wrongForRegisteredSource = expectedCurrency !== null && got !== expectedCurrency;",
    );
    expect(block).toContain('const localizedToMarketplace = got === "KRW";');
    expect(block).toContain("if (wrongForRegisteredSource || localizedToMarketplace) {");
  });
});

/* ─────────────────── C. 소비자 — canonical 이 덮지 않는다 ─────────────────── */
describe("D12 C. canonical 변환", () => {
  it("🔴🔴 C-1 `REJECTED_CURRENCY` 가 **MISSING 으로 덮이지 않는다**", () => {
    const p = canonical({
      title: "Pop T-shirt",
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 98784, currency: "KRW" },
    });
    expect(p.priceValidity).toBe("REJECTED_CURRENCY");
    expect(p.priceValidity).not.toBe("MISSING");
  });

  it("🔴 C-2 거부된 금액·통화가 canonical 까지 간다", () => {
    const p = canonical({
      title: "Pop T-shirt",
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 98784, currency: "KRW" },
    });
    expect(p.rejectedPrice).toEqual({ amount: 98784, currency: "KRW" });
  });

  it("🔴 C-3 `price` 는 지어내지 않는다 — 기존 placeholder 그대로다", () => {
    const p = canonical({
      title: "Pop T-shirt",
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 98784, currency: "KRW" },
    });
    expect(p.price.value).toEqual({ amount: 0, currency: "" });
  });

  it("🔴 C-4 `priceRawText` 는 비어 있다", () => {
    const p = canonical({
      title: "Pop T-shirt",
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 98784, currency: "KRW" },
    });
    expect(p.priceRawText).toBeUndefined();
  });

  it("🟢 C-5 생산자가 아무 말도 하지 않으면 폴백은 **기존 그대로** 다", () => {
    expect(canonical({ title: "T", price: { amount: 40, currency: "EUR" } }).priceValidity).toBe("VALID");
    expect(canonical({ title: "T" }).priceValidity).toBe("MISSING");
    expect(canonical({ title: "T" }).rejectedPrice).toBeUndefined();
  });
});

/* ─────────────────── D. 기존 가격 판정 불변 ─────────────────── */
describe("D12 D. VALID 전용 소비처는 변하지 않는다", () => {
  const input = {
    priceOverrideKrw: null,
    originalAmount: 0,
    originalCurrency: "",
    priceBreakdown: { feePercent: 10, marginPercent: 20, shippingKrw: 12000 },
  };

  it("🔴 D-1 등록가 계산이 `REJECTED_CURRENCY` 를 MISSING 과 **같이** 막는다", () => {
    const rejected = resolveListingPrice({ ...input, priceValidity: "REJECTED_CURRENCY" });
    const missing = resolveListingPrice({ ...input, priceValidity: "MISSING" });
    expect(rejected.priceKrw).toBeNull();
    expect(rejected.source).toBe("UNRESOLVED");
    /** 🟢 둘이 **글자 그대로 같다** — 새 상태가 등록 판정을 한 글자도 바꾸지 않는다. */
    expect(rejected).toEqual(missing);
  });

  it("🔴🔴 D-2 상태를 **구분하는** 소비처가 없다 — 전부 `=== \"VALID\"` 다", () => {
    /**
     * 🔴 이 단언이 D12 의 안전성 근거다. 어느 소비처라도 `=== "MISSING"` 으로
     *    분기하기 시작하면 새 상태가 그 분기를 **조용히 비껴간다** ⟹ 그때
     *    이 계약이 FAIL 해서 그 자리를 같이 고치게 만든다.
     * 🟢 생산자 쪽(`product-data-extractor` 의 세 후보 중 INVALID 고르기)은
     *    분모가 아니다 — 소비처가 아니라 값을 «만드는» 자리다.
     */
    const consumers = [
      path.join(__dirname, "..", "..", "snapshots", "_lib", "compute-readiness.ts"),
      path.join(__dirname, "..", "..", "..", "pipeline", "commerce", "PriceEditor.tsx"),
      path.join(PRICING, "listing-price.ts"),
    ];
    for (const file of consumers) {
      const code = strip(readFileSync(file, "utf8"));
      /** 🟢 그 파일이 실제로 이 판정을 하고 있는지 먼저 확인한다 —
       *    경로가 틀려도 「금지 모양이 없다」로 **거짓 통과** 할 수 있다. */
      expect(code, `${file} 가 priceValidity 를 보지 않는다`).toMatch(/priceValidity\s*[=!]==\s*"VALID"/);
      expect(code, file).not.toMatch(/priceValidity\s*[=!]==\s*"(MISSING|INVALID|REJECTED_CURRENCY)"/);
    }
  });

  it("🔴🔴 D-3 표시 파일은 **새 상태 하나만** 구분한다 — 기존 넷은 그대로 뭉갠다", () => {
    /**
     * 🔴🔴 **이 계약은 내 변경을 막은 D-2 를 «좁힌» 것이고 푼 것이 아니다.**
     *
     * D-2 의 1차 판은 `PriceCalculationDetail.tsx` 도 「어떤 상태도 구분하지 마라」로
     * 묶었고, D12-C(CPO 승인 2026-12-09)의 거부 사유 문구가 **그 가드에 FAIL 했다.**
     * 🟢 가드를 느슨하게 하지 않고 **그 파일만 분리** 한다 — 계산·판정 소비처(D-2)는
     *    여전히 어떤 상태도 구분하지 못하고, 표시 파일은 **정확히 `REJECTED_CURRENCY`
     *    하나** 만 구분할 수 있다. `MISSING`·`INVALID`·`UNRESOLVED` 를 구분하면
     *    N-3.54(「세 「모른다」를 한 문장으로 말한다」)가 깨지므로 **계속 FAIL** 한다.
     */
    const file = path.join(__dirname, "..", "..", "..", "pipeline", "commerce", "PriceCalculationDetail.tsx");
    const code = strip(readFileSync(file, "utf8"));
    /** ① 「VALID 가 아니면 경고」라는 기존 게이트가 그대로 있다. */
    expect(code).toMatch(/priceValidity\s*!==\s*"VALID"/);
    /** ② 기존 네 상태는 **여전히 구분하지 않는다.** */
    expect(code).not.toMatch(/priceValidity\s*[=!]==\s*"(MISSING|INVALID|UNRESOLVED)"/);
    /** ③ 새 상태는 **딱 한 자리** 다 — 분기가 늘면 같은 설명이 두 곳에서 갈린다. */
    const hits = code.match(/priceValidity\s*===\s*"REJECTED_CURRENCY"/g) ?? [];
    expect(hits.length).toBe(1);
  });

  it("🔴🔴 D-4 표시 파일이 거부된 금액으로 **계산하지 않는다**", () => {
    /** 🔴 규칙 3 — 거부한 통화의 금액은 가격도 원가도 아니다. 화면이 그것을
     *     수익성 계산 입력으로 넘기면 그 자리에서 깨진다. */
    const file = path.join(__dirname, "..", "..", "..", "pipeline", "commerce", "PriceCalculationDetail.tsx");
    const code = strip(readFileSync(file, "utf8"));
    const at = code.indexOf("computeProfitabilityNumbers(");
    expect(at).toBeGreaterThan(-1);
    const call = code.slice(at, code.indexOf("roundingUnit", at));
    expect(call).not.toContain("rejectedPrice");
    /** 환산 함수 인자에도 들어가지 않는다. */
    expect(code).not.toMatch(/convertToKrw\w*\([^)]*rejectedPrice/);
  });
});

/* ─────────────── E. 원문 보존 — 「숫자」와 「원본 텍스트」를 둘 다 남긴다 ─────────────── */
describe("D12-B. 원본 가격 텍스트 보존", () => {
  const SMALLABLE = path.join(CRAWLER, "__tests__", "fixtures", "smallable-430651-kr.html");
  const EXTRACTOR_FILE_SRC = strip(readFileSync(path.join(CRAWLER, "product-data-extractor.ts"), "utf8"));

  it("🟢 E-1 원문은 애초에 **살아 있다** — `resolveSourcePrice` 가 VALID 에서도 돌려준다", () => {
    /** 🔴 1차 보고의 「거부 시점에 원문이 남아 있지 않다」는 **진단이 좁았다.**
     *     버리는 자리는 거부 지점이 아니라 그 앞의 병합 한 줄이었다. */
    const r = resolveSourcePrice("73", "KRW");
    expect(r.validity).toBe("VALID");
    expect(r.rawText).toBe("73");
  });

  it("🔴 E-2 숫자로 적힌 원본에는 원문이 **없다** — 지어내지 않는다", () => {
    const r = resolveSourcePrice(73, "KRW");
    expect(r.validity).toBe("VALID");
    expect(r.rawText).toBeUndefined();
  });

  it("🟢🟢 E-3 실제 거부 대상 페이지에서 원문이 **그대로** 나온다(실측 fixture)", () => {
    /** 운영 실측 그대로 — 서울에서 받으면 통화가 KRW 로 바뀐다(`phase2-market-currency`
     *  테스트와 같은 변환). 🔴 그 페이지의 JSON-LD 는 `"price":"73"` **문자열** 이다. */
    const html = readFileSync(SMALLABLE, "utf8").replaceAll('"EUR"', '"KRW"');
    const jsonLd = extractFromJsonLd(html);
    expect(jsonLd, "fixture 에서 JSON-LD Product 를 찾지 못했다").toBeTruthy();
    expect(jsonLd?.priceValidity).toBe("VALID");
    expect(jsonLd?.price?.currency).toBe("KRW");
    /** 🔴 생산자는 VALID 에서도 원문을 들고 있다 — 이 값이 보존의 출발점이다. */
    expect(jsonLd?.priceRawText).toBe("73");
  });

  it("🔴🔴 E-4 병합 지점이 VALID 후보의 원문을 `priceSourceRawText` 로 **보존한다**", () => {
    expect(EXTRACTOR_FILE_SRC).toContain("priceSourceRawText: validPriceCandidate?.priceRawText");
  });

  it("🔴🔴 E-5 `priceRawText` 의 의미를 **넓히지 않는다** — VALID 에서는 계속 비운다", () => {
    /** 🔴 그 칸을 재사용해 해결하면 정상 가격에도 「숫자로 인식하지 못했습니다」가
     *     붙는다(규칙 6 — 기존 INVALID 의미 불변). */
    expect(EXTRACTOR_FILE_SRC).toContain(
      "priceRawText: validPriceCandidate ? undefined : invalidPriceCandidate?.priceRawText",
    );
  });

  it("🔴🔴 E-6 거부 지점이 그 원문을 `rejectedPrice.rawText` 로 **옮긴다**", () => {
    const block = rejectionBlock(EXTRACTOR);
    expect(block).toContain("rawText: productData.priceSourceRawText");
  });

  it("🔴🔴 E-7 원문을 **재구성하지 않는다** — 숫자·통화를 조합하지 않는다", () => {
    const block = rejectionBlock(EXTRACTOR);
    /** `rawText: `${amount} ${got}`` 같은 조립이 들어오면 그것은 원문이 아니다. */
    expect(block).not.toMatch(/rawText:\s*[`'"]/);
    expect(block).not.toMatch(/rawText:\s*String\(/);
  });

  it("🟢 E-8 canonical 이 원문을 **통과시킨다**(없으면 없는 그대로)", () => {
    const withText = canonical({
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 98784, currency: "KRW", rawText: "98784" },
    });
    expect(withText.rejectedPrice).toEqual({ amount: 98784, currency: "KRW", rawText: "98784" });

    const without = canonical({
      priceValidity: "REJECTED_CURRENCY",
      rejectedPrice: { amount: 73, currency: "KRW" },
    });
    /** 🔴 폴백으로 문자열을 **만들지 않는다.** */
    expect(without.rejectedPrice?.rawText).toBeUndefined();
  });

  it("🔴 E-9 `rawText` 는 **선택** 이다 — 「없을 수 있다」를 타입이 말한다", () => {
    const line = TYPES_SRC.split("\n").find((l) => /^\s*rejectedPrice\?:/.test(l));
    expect(line, "shared 의 rejectedPrice 선언을 찾지 못했다").toBeTruthy();
    expect(line as string).toContain("rawText?: string");
  });

  it("🟢 E-10 `priceSourceRawText` 는 CanonicalProduct 로 **올리지 않는다** — 최소 변경", () => {
    /** 🔴 올리면 `MASTER_FIELD_GROUPS` 층 분류가 또 늘고, 아무도 읽지 않는 칸이
     *     모델에 남는다(「집계한 칸을 아무도 읽지 않는」 그 모양). 거부 지점에서
     *     `rejectedPrice.rawText` 로 **옮기고 끝낸다.** */
    /** 🔴 **주석을 벗기고** 본다 — 이 칸을 «설명하는» 주석이 `product-types.ts` 에
     *     있고, 벗기지 않으면 그 문장이 선언으로 읽혀 이 계약이 거짓 FAIL 한다
     *     (헌장 §5 의 그 함정 · 실제로 이 자리에서 한 번 걸렸다). */
    expect(strip(TYPES_SRC)).not.toContain("priceSourceRawText");
  });
});
