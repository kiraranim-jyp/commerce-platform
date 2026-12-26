/**
 * 🔵🔵 MI-CODE-02(CPO 승인 2026-12-24) — 권장가·서버 원가 기준 통일.
 *
 * 화면 권장가(`resolveListingPrice`)가 스냅샷 가격(정가일 수 있다)을 읽고, 서버 착지원가·마진은 최신 관측을
 * 읽어 18건에서 두 원가가 갈렸다(Production 실측 2026-12-24). 이제 권장가는 서버가 낸 «최신 유효 원가 입력»
 * (`currentPrice.costInput` — 금액·통화·환율·배송비)을 읽는다.
 *
 * 유형(실측 관측 이력으로 확인)
 *   ① 스냅샷이 정가 GBP 37 · 같은 시각 관측 할인가 GBP 25.9   (10건)
 *   ② 스냅샷 이후 할인 시작 EUR 62 → 43.5 · GBP 37 → 22.2     (3건)
 *   ③ 같은 시각 GBP 119 ↔ 115(원인 미확정)                    (2건)
 *   ④ 스냅샷 가격 없음(MISSING) · 관측 EUR 163               (3건 · Jasmina)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRICE_BREAKDOWN_INPUT,
  computePriceBreakdown,
  computePriceRecommendation,
  resolveListingPrice,
  roundToUnit,
} from "@commerce/pricing";
import { resolveOriginCostQuote } from "../price-observations";

const RATES: Record<string, number> = { KRW: 1, GBP: 1711.849203, EUR: 1431.26 };
const PB = { shippingKrw: 12000, feePercent: 10, marginPercent: 12 };
const UNIT = 1000;

type Obs = Parameters<typeof resolveOriginCostQuote>[0][number];
const obs = (p: Partial<Obs>): Obs => ({
  soldOut: false,
  currency: "GBP",
  priceAmount: 25.9,
  priceKrw: 45806,
  salePriceKrw: 45806,
  exchangeRate: 1768.57,
  ...p,
});

/** 서버가 응답에 싣는 `costInput`(market-intelligence 와 같은 조립). */
function serverCostInput(history: Obs[]) {
  const q = resolveOriginCostQuote(history, RATES);
  if (q.status !== "ELIGIBLE" || q.amount == null || q.currency == null || q.costKrw == null) return null;
  return { amount: q.amount, currency: q.currency, exchangeRate: q.currency === "KRW" ? 1 : RATES[q.currency], shippingKrw: 12000 };
}

/** 화면 권장가 — CommerceWorkspace 의 서버 원가 분기와 같은 호출. */
function screenRecommended(ci: NonNullable<ReturnType<typeof serverCostInput>>) {
  return resolveListingPrice(
    {
      priceOverrideKrw: null,
      originalAmount: ci.amount,
      originalCurrency: ci.currency,
      priceBreakdown: { ...PB, shippingKrw: ci.shippingKrw },
      priceValidity: "VALID",
    },
    { KRW: 1, [ci.currency]: ci.exchangeRate },
    UNIT,
  ).priceKrw;
}

/** 서버 목표가(D5) — 같은 원가 · 같은 환율. */
function serverTarget(ci: NonNullable<ReturnType<typeof serverCostInput>>) {
  const cost = computePriceBreakdown({ originalAmount: ci.amount, originalCurrency: ci.currency, ...PB }, RATES);
  const rec = computePriceRecommendation({
    totalCostKrw: cost.landedCostKrw,
    domesticLowestPriceKrw: null,
    domesticAveragePriceKrw: null,
    domesticBasis: "NONE",
    minimumMarginPercent: 10,
    targetMarginPercent: PB.marginPercent,
    expectedFeePercent: PB.feePercent,
  });
  return { cost, target: rec.targetPrice };
}

const CASES: { name: string; history: Obs[]; staticPrice: { amount: number; currency: string }; staticValidity: string }[] = [
  { name: "① 정가 스냅샷 · 같은 시각 할인 관측", history: [obs({})], staticPrice: { amount: 37, currency: "GBP" }, staticValidity: "VALID" },
  {
    name: "② 스냅샷 이후 할인 시작(최신 관측 재고 UNKNOWN)",
    history: [obs({ soldOut: null, currency: "EUR", priceAmount: 43.5, priceKrw: 62097, salePriceKrw: 62097, exchangeRate: 1427.52 }), obs({ soldOut: true, currency: "EUR", priceAmount: 62 })],
    staticPrice: { amount: 62, currency: "EUR" },
    staticValidity: "VALID",
  },
  {
    name: "③ 같은 시각 다른 가격",
    history: [obs({ priceAmount: 115, priceKrw: 213015, salePriceKrw: null, exchangeRate: 1852.31 })],
    staticPrice: { amount: 119, currency: "GBP" },
    staticValidity: "VALID",
  },
  {
    name: "④ 스냅샷 가격 없음 · 검증된 관측(Jasmina)",
    history: [obs({ soldOut: null, currency: "EUR", priceAmount: 163, priceKrw: 232686, salePriceKrw: null, exchangeRate: 1427.52 })],
    staticPrice: { amount: 0, currency: "" },
    staticValidity: "MISSING",
  },
];

describe("MI-CODE-02 A — 18건 유형별: 화면 권장가 = 서버 원가 기준 목표가", () => {
  for (const c of CASES) {
    it(`${c.name} — 같은 금액·통화·환율 · 권장가 = 서버 목표가(₩1,000 반올림)`, () => {
      const ci = serverCostInput(c.history)!;
      expect(ci).not.toBeNull();
      const { cost, target } = serverTarget(ci);
      const screen = screenRecommended(ci);
      expect(screen).toBe(roundToUnit(cost.suggestedPriceKrw, UNIT));
      expect(screen).toBe(roundToUnit(target, UNIT));
      // 🔴 스냅샷(정가·이전 가격)으로 계산한 옛 권장가와 같지 않다(④ 는 옛 경로가 아예 null)
      const old = resolveListingPrice(
        {
          priceOverrideKrw: null,
          originalAmount: c.staticPrice.amount,
          originalCurrency: c.staticPrice.currency,
          priceBreakdown: PB,
          priceValidity: c.staticValidity as "VALID" | "MISSING",
        },
        RATES,
        UNIT,
      ).priceKrw;
      expect(old).not.toBe(screen);
    });
  }

  it("① 실측값 — 권장 ₩97,000 → ₩72,000(서버 목표가 ₩72,227)", () => {
    const ci = serverCostInput(CASES[0].history)!;
    expect(screenRecommended(ci)).toBe(72000);
    expect(serverTarget(ci).target).toBe(72227);
  });

  it("④ Jasmina — 스냅샷 가격이 없어도 검증된 관측으로 권장가를 낸다", () => {
    const ci = serverCostInput(CASES[3].history)!;
    expect(screenRecommended(ci)).toBe(roundToUnit(Math.round((Math.round(163 * RATES.EUR) + 12000) / 0.78), UNIT));
  });
});

describe("MI-CODE-02 B — 방어: 스냅샷으로 되돌아가지 않는다", () => {
  it("B-1 최신 관측 품절 → 원가 입력 없음(SOLD_OUT · 권장가 미표시)", () => {
    expect(resolveOriginCostQuote([obs({ soldOut: true }), obs({})], RATES).status).toBe("SOLD_OUT");
    expect(serverCostInput([obs({ soldOut: true }), obs({})])).toBeNull();
  });

  it("B-2 재고 UNKNOWN 은 품절이 아니다 → 원가 입력이 선다", () => {
    expect(serverCostInput([obs({ soldOut: null })])).not.toBeNull();
  });

  it("B-3 관측은 있는데 가격 누락 → 입력 없음 · 서버가 «미확정» 으로 표시한다(스냅샷 대체 0)", () => {
    const q = resolveOriginCostQuote([obs({ priceAmount: null, priceKrw: null, salePriceKrw: null })], RATES);
    expect(q.status).toBe("ELIGIBLE");
    expect(q.costKrw).toBeNull();
    expect(serverCostInput([obs({ priceAmount: null, priceKrw: null, salePriceKrw: null })])).toBeNull();
  });

  it("B-4 관측은 있는데 환율 누락 → 입력 없음", () => {
    expect(serverCostInput([obs({ currency: "XYZ", priceAmount: 84, salePriceKrw: null })])).toBeNull();
  });

  it("B-5 관측 자체가 없음 → NONE(이때만 화면이 스냅샷을 쓴다)", () => {
    expect(resolveOriginCostQuote([], RATES).status).toBe("NONE");
  });

  it("B-6 서버 배송비가 «모름»(null)이면 권장가를 만들지 않는다(기본 ₩12,000 으로 메우지 않는다)", () => {
    const r = resolveListingPrice(
      { priceOverrideKrw: null, originalAmount: 25.9, originalCurrency: "GBP", priceBreakdown: { ...PB, shippingKrw: null as unknown as number }, priceValidity: "VALID" },
      RATES,
      UNIT,
    );
    expect(r.priceKrw).toBeNull();
  });
});

const strip = (src: string) =>
  src
    .split(String.fromCharCode(13)).join("")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");
const MI = strip(readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8"));
const WS = strip(readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "CommerceWorkspace.tsx"), "utf8"));
const flat = (s: string) => s.replace(/\s+/g, " ");

describe("MI-CODE-02 C — 배선(소스 앵커 · 주석 제외)", () => {
  it("C-1 서버: 가격·환율 누락이면 SOURCE_PRICE_UNRESOLVED → 원가 계산 0 · 사유 SOURCE_PRICE_MISSING", () => {
    expect(flat(MI)).toContain('originCostQuote.status === "ELIGIBLE" && (originCostQuote.amount == null || originCostQuote.costKrw == null)');
    expect(flat(MI)).toContain('costSource === "SOURCE_PRICE_UNRESOLVED" ? false');
    expect(MI).toContain('"SOURCE_PRICE_MISSING" as const');
  });

  it("C-2 서버: costInput 은 실측 관측(LATEST_*)일 때만 싣는다", () => {
    expect(flat(MI)).toContain('costInput: (costSource === "LATEST_SALE" || costSource === "LATEST_PRICE")');
  });

  it("C-3 화면: 원가 미확정 → null · 서버 원가 입력 → 그것 · 둘 다 없을 때만 스냅샷", () => {
    const f = flat(WS);
    expect(f).toContain("if (costUnresolvedForRecommendation) return null;");
    /** 🔵 MI-COST-BASIS-PARITY-01 — 「서버 관측 + 환율이 있을 때만 서버」 규칙이 owner `resolveDisplayCostBasis` 로 옮겨졌다(상세 계산·예상 이익과 같이 쓴다). 규칙은 그대로다. */
    /** 🔵 MI-COST-BASIS-LOADING-01 — 세 번째 인자(로딩)가 더해졌다. 미확정 → 서버 → 스냅샷 규칙은 그대로다. */
    expect(f).toContain("resolveDisplayCostBasis(serverCostInput, marketComparison?.costUnresolvedReason ?? null, { loading: costBasisLoading })");
    expect(f).toContain('const fromServer = displayCostBasis.kind === "SERVER" ? displayCostBasis : null;');
    expect(flat(readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "cost-basis.ts"), "utf8"))).toContain(
      "if (serverCostInput != null && serverCostInput.exchangeRate != null",
    );
    expect(f).toContain("originalAmount: fromServer.amount, originalCurrency: fromServer.currency,");
    expect(f).toContain("shippingKrw: fromServer.shippingKrw }");
    expect(f).toContain('priceValidity: "VALID",');
  });

  it("C-4 🔴 등록 기본가(listingPrice)는 불변 — 스냅샷·셀러 입력가 그대로 · 서버 원가를 읽지 않는다", () => {
    const at = WS.indexOf("const listingPrice = useMemo(");
    const block = flat(WS.slice(at, WS.indexOf(");", WS.indexOf("[product, exchangeRates, priceRoundingUnit]", at)) + 2));
    expect(block).toBe(
      flat(`const listingPrice = useMemo(
    () =>
      resolveListingPrice(
        {
          priceOverrideKrw: product.priceOverrideKrw?.value,
          originalAmount: product.price.value.amount,
          originalCurrency: product.price.value.currency,
          priceBreakdown: product.priceBreakdown,
          priceValidity: product.priceValidity,
        },
        exchangeRates?.rates,
        priceRoundingUnit ?? undefined,
      ),
    [product, exchangeRates, priceRoundingUnit],
  );`),
    );
    expect(block).not.toContain("serverCostInput");
  });

  it("C-5 셀러 직접 입력 판매가격은 그대로 이긴다(resolveListingPrice 의 override)", () => {
    const r = resolveListingPrice(
      { priceOverrideKrw: 89000, originalAmount: 37, originalCurrency: "GBP", priceBreakdown: PB, priceValidity: "VALID" },
      RATES,
      UNIT,
    );
    expect(r).toMatchObject({ priceKrw: 89000, source: "SELLER_OVERRIDE" });
  });

  it("C-6 D5 공식·반올림 불변 — 권장가 = round₁₀₀₀(C / (1 − f − m))", () => {
    const r = resolveListingPrice(
      { priceOverrideKrw: null, originalAmount: 25.9, originalCurrency: "GBP", priceBreakdown: PB, priceValidity: "VALID" },
      RATES,
      UNIT,
    );
    const landed = Math.round(25.9 * RATES.GBP) + 12000;
    expect(r.priceKrw).toBe(Math.round(landed / 0.78 / 1000) * 1000);
    expect(DEFAULT_PRICE_BREAKDOWN_INPUT.feePercent).toBe(10);
  });
});
