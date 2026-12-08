import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { resolveListingPrice } from "@commerce/pricing";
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
      path.join(__dirname, "..", "..", "..", "pipeline", "commerce", "PriceCalculationDetail.tsx"),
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
});
