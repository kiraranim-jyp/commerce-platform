import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DEFAULT_PRICE_BREAKDOWN_INPUT, FIXED_RATES_TO_KRW, computePriceBreakdown, resolveBuyerImportCharge } from "@commerce/pricing";
import { brandFromHtml, isSellerNameInBrandField } from "@commerce/crawler/src/comparison-search/product-url-facts";
import { evaluateOverseasSourcing, listedSizeOptions, sizeCompatibility, type CostLine, type CostQuote, type SourcingCandidateInput } from "../overseas-sourcing-cost";
import { extractOptionEvidence } from "@commerce/crawler/src/comparison-search/product-evidence";
import { PRODUCT_TO_ORIGIN, STEP4, originInput, recordedCandidates } from "./kids-recorded-sourcing-data";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 KIDS-SAME-SOURCING-01 — 동일상품 데이터 정확성(A) · 해외 최저 소싱 원가(B) · MI 연결(C)
 * ════════════════════════════════════════════════════════════════════════════════
 * 근거 데이터는 저장소의 «실제 수집 기록» 이다(지어낸 판매처·가격 0):
 *   원본 5개  fixtures/wu-059-gt-facts.json `origins`(S1·S2·S3·S5·S6 · 영구 제외 브랜드 원본 S4 는 넣지 않는다)
 *   후보      docs/identity-gt-master/STEP4-EVIDENCE.json `identity`(운영 판정 산출 그대로)
 * 🔴 환율은 고정표(`FIXED_RATES_TO_KRW`)다 — 오프라인 검증용이며 실제 원화 금액이 아니다.
 *    선택 «순서» 와 «자격» 을 검증한다.
 */


/** 운영 MI 와 같은 비용 함수 둘(원가 · 관세·부가세) — 환율만 고정표다(오프라인). */
const quote = (amount: number, currency: string): CostQuote | null => {
  const q = computePriceBreakdown({ originalAmount: amount, originalCurrency: currency, ...DEFAULT_PRICE_BREAKDOWN_INPUT }, FIXED_RATES_TO_KRW);
  const tax = resolveBuyerImportCharge({ categoryProfileId: "KIDS_FASHION", destinationCountry: "KR", customsValueKrw: q.landedCostKrw, goodsValueKrw: q.costKrw, liveRates: FIXED_RATES_TO_KRW });
  const taxLine = (a: number | null): CostLine => (a == null ? { amountKrw: null, status: "UNKNOWN", basis: "계산 불가" } : { amountKrw: a, status: "ESTIMATED", basis: "추정" });
  return {
    productKrw: q.costKrw,
    isRateEstimate: q.isRateEstimate,
    lines: {
      product: { amountKrw: q.costKrw, status: "ACTUAL", basis: "표시가 × 환율" },
      shipping: { amountKrw: DEFAULT_PRICE_BREAKDOWN_INPUT.shippingKrw, status: "ESTIMATED", basis: "기본 배송비" },
      customsDuty: taxLine(tax.duty.amountKrw),
      importVat: taxLine(tax.vat.amountKrw),
      paymentFxFee: { amountKrw: null, status: "UNKNOWN", basis: "근거 없음" },
      agencyFee: { amountKrw: null, status: "UNKNOWN", basis: "근거 없음" },
    },
  };
};

/** 규칙 테스트용 — 관세·부가세 추정값이 «있는» 경우(KIDS 실제 정책은 「확인 필요」라 null 이다). */
const ruleQuote = (amount: number, currency: string): CostQuote | null => {
  const q = quote(amount, currency)!;
  const est = (r: number): CostLine => ({ amountKrw: Math.round(q.productKrw * r), status: "ESTIMATED", basis: "규칙 테스트 가정" });
  return { ...q, lines: { ...q.lines, customsDuty: est(0.05), importVat: est(0.1), paymentFxFee: est(0.01), agencyFee: { amountKrw: 0, status: "SELLER_PROVIDED", basis: "직구(셀러 입력 가정)" } } };
};


const AT = "2026-12-17T00:00:00.000Z";

describe("A — 브랜드 칸의 판매처 이름을 브랜드로 쓰지 않는다", () => {
  const ld = (brand: string) =>
    `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "x", brand: { "@type": "Brand", name: brand } })}</script>`;

  it("A-1 biskuit 모양: 칸=샵 이름 · 상품명=다른 등록 브랜드 ⟹ 상품명 브랜드", () => {
    const html = `<html><head><meta property="og:site_name" content="비스킷"><meta property="og:title" content="[보보쇼즈] 허그 헤어리 몬스터 티셔츠 B226AC009 - 비스킷">${ld("비스킷")}</head></html>`;
    expect(isSellerNameInBrandField("비스킷", html)).toBe(true);
    expect(brandFromHtml(html)).toBe("Bobo Choses");
  });

  it("A-2 브랜드 공식몰: 칸=사이트 이름=브랜드 ⟹ 그대로", () => {
    const html = `<html><head><meta property="og:site_name" content="Bobo Choses"><meta property="og:title" content="보보쇼즈 Booty Ghosts T-shirt">${ld("Bobo Choses")}</head></html>`;
    /** 🔴 결과만 보면 제목 경로도 같은 값을 내므로, 발화하지 않았다는 것을 직접 본다. */
    expect(isSellerNameInBrandField("Bobo Choses", html)).toBe(false);
    expect(brandFromHtml(html)).toBe("Bobo Choses");
  });

  it("A-3 상품명에 등록 브랜드가 없으면 버리지 않는다(미등록 브랜드 공식몰 보호)", () => {
    const html = `<html><head><meta property="og:site_name" content="Konges Sløjd"><meta property="og:title" content="Spotty polo">${ld("Konges Sløjd")}</head></html>`;
    expect(brandFromHtml(html)).toBe("Konges Sløjd");
  });

  it("A-4 칸 값이 사이트 이름과 다르면 칸이 이긴다(제목보다 구조화 칸 우선 유지)", () => {
    const html = `<html><head><meta property="og:site_name" content="비스킷"><meta property="og:title" content="[보보쇼즈] 티셔츠">${ld("Mini Rodini")}</head></html>`;
    expect(brandFromHtml(html)).toBe("Mini Rodini");
  });

  it("A-5 사이트 이름이 없으면 발화하지 않는다", () => {
    const html = `<html><head><meta property="og:title" content="[보보쇼즈] 티셔츠">${ld("비스킷")}</head></html>`;
    expect(brandFromHtml(html)).toBe("비스킷");
  });
});

describe("B — 소싱 자격과 비용(규칙)", () => {
  const base: SourcingCandidateInput = {
    domain: "shop.test", url: "https://shop.test/p", market: "OVERSEAS", currency: "GBP", amount: 30,
    verdict: "SAME", aggregationBasis: "CODE_CONFIRMED", priceTier: "EXACT", priceStatus: "VERIFIED_CURRENT", blockers: [], soldOut: false,
    sizes: ["2-3 Years", "4-5 Years"],
  };
  const origin = { url: "https://origin.test/p", currency: "GBP", amount: 37, costComputable: true, soldOut: false, sizes: ["2-3 years", "6-7 years"] };
  const run = (c: Partial<SourcingCandidateInput>) => evaluateOverseasSourcing({ origin, candidates: [{ ...base, ...c }], quote: ruleQuote, observedAt: AT });

  it("B-1 자격을 다 갖춘 더 싼 동일상품이 최저 도착 원가가 된다 · 비용 성분은 추정으로 표시된다", () => {
    const r = run({});
    expect(r.lowestLandedCost?.source).toBe("OVERSEAS_SAME_CANDIDATE");
    expect(r.lowestLandedCost?.landedCostStatus).toBe("ESTIMATED");
    expect(r.lowestLandedCost?.costLines.shipping.status).toBe("ESTIMATED");
    expect(r.lowestLandedCost?.costLines.agencyFee.status).toBe("SELLER_PROVIDED");
    expect(r.lowestLandedCost?.unknownCostLines).toEqual([]);
    expect(r.lowestLandedCost?.priceKind).toBe("DISPLAYED");
    expect(r.lowestLandedCost?.sizeCompatibility).toBe("COMPATIBLE");
    expect(r.savingKrwVsOrigin).toBeGreaterThan(0);
    expect(r.observedAt).toBe(AT);
  });

  it("B-2 NAME_ONLY SAME 도 소싱 후보가 되고 근거가 따로 표시된다", () => {
    const r = run({ aggregationBasis: "NAME_ONLY" });
    expect(r.options.map((o) => o.identityBasis)).toEqual(["NAME_ONLY"]);
  });

  it("B-3 재고 미확인은 공식에서 빠지고 참고 후보로 남는다", () => {
    const r = run({ soldOut: null });
    expect(r.options).toEqual([]);
    expect(r.referenceOptions.map((o) => o.domain)).toEqual(["shop.test"]);
    expect(r.excluded.map((x) => x.reason)).toEqual(["AVAILABILITY_UNKNOWN"]);
    expect(r.lowestLandedCost?.source).toBe("ORIGIN");
  });

  it.each([
    [{ verdict: "PRESUMED_SAME" }, "IDENTITY_NOT_SAME"],
    [{ aggregationBasis: "AXIS_SCORE" }, "IDENTITY_BASIS_INSUFFICIENT"],
    [{ soldOut: true }, "SOLD_OUT"],
    [{ priceStatus: "UNVERIFIED_SEARCH" }, "PRICE_UNVERIFIED"],
    [{ currency: "KRW", amount: 50000 }, "CURRENCY_UNCERTAIN"],
    [{ market: "UNKNOWN" }, "NOT_OVERSEAS_MARKET"],
    [{ priceTier: "EXCLUDED" }, "PRICE_TIER_EXCLUDED"],
    [{ currency: "XXX" }, "NO_EXCHANGE_RATE"],
    [{ amount: null }, "NO_PRICE"],
  ] as [Partial<SourcingCandidateInput>, string][])("B-4 제외: %o → %s · 참고 후보도 아니다", (c, reason) => {
    const r = run(c);
    expect(r.excluded.map((x) => x.reason)).toEqual([reason]);
    expect(r.options).toEqual([]);
    expect(r.referenceOptions).toEqual([]);
    expect(r.lowestLandedCost?.source).toBe("ORIGIN");
  });

  it.each([
    [{ sizes: null }, "UNKNOWN"],
    [{ sizes: ["9 Months", "12 Months"] }, "NO_OVERLAP_FOUND"],
  ] as [Partial<SourcingCandidateInput>, string][])("B-11 사이즈 호환 미확인 %o → 참고 후보(%s) · 공식 아님", (c, size) => {
    const r = run(c);
    expect(r.options).toEqual([]);
    expect(r.referenceOptions.map((o) => o.sizeCompatibility)).toEqual([size]);
    expect(r.excluded.map((x) => x.reason)).toEqual(["SIZE_COMPATIBILITY_UNCONFIRMED"]);
  });

  it("B-12 사이즈 표기 정규화 — 같은 뜻의 다른 표기는 맞추고, 다른 체계는 «불일치» 로 단정하지 않는다", () => {
    expect(sizeCompatibility(["2-3 Years"], ["2-3 yrs"])).toBe("COMPATIBLE");
    expect(sizeCompatibility(["12 Months"], ["12 mths"])).toBe("COMPATIBLE");
    expect(sizeCompatibility(["2-3 Years"], ["2Y", "3Y"])).toBe("NO_OVERLAP_FOUND");
    expect(sizeCompatibility(["2-3 Years"], [])).toBe("UNKNOWN");
  });

  it("B-5 관세·부가세를 계산할 수 없으면 0 이 아니라 null 이고 최저 도착 원가 후보가 아니다", () => {
    const noTax = (a: number, c: string): CostQuote | null => {
      const q = ruleQuote(a, c)!;
      return { ...q, lines: { ...q.lines, customsDuty: { amountKrw: null, status: "UNKNOWN", basis: "x" } } };
    };
    const r = evaluateOverseasSourcing({ origin, candidates: [base], quote: noTax, observedAt: AT });
    expect(r.options[0]!.estimatedLandedCostKrw).toBeNull();
    expect(r.options[0]!.landedCostStatus).toBe("INCOMPLETE");
    expect(r.lowestLandedCost).toBeNull();
    expect(r.lowestProductPrice?.source).toBe("OVERSEAS_SAME_CANDIDATE");
  });

  it("B-6 최저 상품가와 최저 도착 원가는 따로 계산된다", () => {
    const r = run({});
    expect(r.lowestProductPrice).not.toBeNull();
    expect(r.lowestLandedCost).not.toBeNull();
    expect(r.lowestLandedCost!.estimatedLandedCostKrw!).toBeGreaterThan(r.lowestLandedCost!.productKrw);
  });

  it("B-7 원본이 품절이면 원본도 소싱처가 아니다", () => {
    const r = evaluateOverseasSourcing({ origin: { ...origin, soldOut: true }, candidates: [], quote: ruleQuote, observedAt: AT });
    expect(r.origin).toBeNull();
    expect(r.lowestLandedCost).toBeNull();
  });
});

describe("B — 실제 수집 기록으로 다섯 원본 검증", () => {
  const results = Object.entries(PRODUCT_TO_ORIGIN).map(([pid, sid]) => {
    const cands = recordedCandidates(pid);
    const r = evaluateOverseasSourcing({ origin: originInput(sid), candidates: cands, quote, observedAt: AT });
    const reasons: Record<string, number> = {};
    for (const x of r.excluded) reasons[x.reason] = (reasons[x.reason] ?? 0) + 1;
    const fmt = (o: typeof r.lowestLandedCost) => (o ? `${o.source}:${o.domain}:${o.currency} ${o.amount}` : null);
    return { sid, r, cands, summary: { sid, candidates: cands.length, official: r.options.map((o) => `${o.domain}:${o.currency} ${o.amount}:${o.identityBasis}`), reference: r.referenceOptions.map((o) => `${o.domain}:${o.currency} ${o.amount}`), lowestProductPrice: fmt(r.lowestProductPrice), lowestLandedCost: fmt(r.lowestLandedCost), cheaperThanOrigin: r.lowestLandedCost?.source === "OVERSEAS_SAME_CANDIDATE", reasons } };
  });

  it("B-8 공식 소싱 후보는 전부 SAME · 판매 확인 · 확인가 · 현지 통화이고 사람 DIFFERENT 가 없다", () => {
    for (const x of results) {
      for (const o of x.r.options) {
        const c = x.cands.find((c) => c.url === o.url)!;
        expect(c.verdict).toBe("SAME");
        expect(c.soldOut).toBe(false);
        expect(c.priceStatus).toBe("VERIFIED_CURRENT");
        expect(o.currency).not.toBe("KRW");
        expect(c.gt).not.toBe("DIFFERENT");
      }
      for (const o of x.r.referenceOptions) expect(x.cands.find((c) => c.url === o.url)!.soldOut).toBeNull();
    }
  });

  it("B-10 KIDS 관세·부가세는 현재 정책상 계산 불가 ⟹ 최저 도착 원가를 만들지 않는다(0 으로 채우지 않는다)", () => {
    for (const x of results) {
      expect(x.r.lowestLandedCost).toBeNull();
      for (const o of [...(x.r.origin ? [x.r.origin] : []), ...x.r.options]) {
        expect(o.costLines.customsDuty.amountKrw).toBeNull();
        expect(o.unknownCostLines).toEqual(expect.arrayContaining(["customsDuty", "importVat", "paymentFxFee", "agencyFee"]));
        expect(o.landedCostStatus).toBe("INCOMPLETE");
      }
    }
  });

  it("B-9 다섯 원본 결과(기록 기준 스냅샷)", () => {
    expect(results.map((x) => x.summary)).toMatchSnapshot();
  });
});

describe("C — MI 연결(소스 배선)", () => {
  /** 🟢 REGRESSION-BASELINE-CLEANUP-01 — CRLF 체크아웃에서도 `\n` 단언이 같은 문자열을 본다. 단언은 그대로다. */
  const src = readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  it("C-1 소싱 평가는 원본과 같은 원가 함수 · 같은 관세 함수를 쓰고 응답에 실린다", () => {
    /** 🔵 SPRINT 8 — 견적 조립이 `buildSourcingCostQuote` 로 옮겨졌다(같은 동작). MI 는 원본과 같은 입력(breakdownInput·배송비·환율)을 넘긴다. */
    expect(src).toMatch(/evaluateOverseasSourcing\(\{[\s\S]*?quote: \(amount, currency\) =>\s*buildSourcingCostQuote\(\{\s*amount,\s*currency,\s*breakdownInput,\s*shippingKrw,\s*shippingBasis: resolvedShipping\.basis,\s*shippingLabel: resolvedShipping\.label,\s*categoryProfileId: marketCategoryProfileId,\s*rates: exchangeRates\.rates,/);
    const q = readFileSync(join(__dirname, "../sourcing-cost-quote.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(q).toMatch(/const q = computePriceBreakdown\(\s*\{ originalAmount: input\.amount, originalCurrency: input\.currency, \.\.\.input\.breakdownInput, shippingKrw: input\.shippingKrw \},\s*input\.rates,/);
    expect(q).toMatch(/const tax = resolveBuyerImportCharge\(\{/);
    expect(src).toMatch(/\n\s+sourcingCost,\n\s+sourcingComparison,/);
    expect(src).toMatch(/soldOut: overseasSoldOutByUrl\.get\(r\.url\) \?\? null/);
    expect(src).toMatch(/aggregationBasis: overseasBasisByUrl\.get\(r\.url\) \?\? null/);
  });
  it("C-2 공식 CASE 의 원가 입력은 그대로 원본 원가다", () => {
    expect(src).toMatch(/recommendation = buildRecommendationFromInput\(\{\s*landedCostKrw: cost\.landedCostKrw,/);
  });
  it("C-3 소싱 CASE 는 공식 CASE 와 같은 원가 정의(상품가+배송비)를 쓴다", () => {
    expect(src).toMatch(/landedCostKrw: sourcingPick\.productPlusShippingKrw,/);
    expect(src).toMatch(/sourcingCost\?\.lowestLandedCost \?\? sourcingCost\?\.lowestProductPrice \?\? null/);
  });
});

describe("S5 — 해외 후보 사이즈 운영 연결", () => {
  const ev = (items: { value: string; location?: string }[]) => ({ SIZE: items });
  it("S-1 사이즈 선택지는 위치 OPTION 만 · 같은 뜻 표기는 한 번 · 없으면 null(빈 배열 아님)", () => {
    expect(listedSizeOptions(ev([{ value: "2-3 Years", location: "OPTION" }, { value: "2-3 yrs", location: "OPTION" }, { value: "4-5 Years", location: "OPTION" }]))).toEqual(["2-3 Years", "4-5 Years"]);
    expect(listedSizeOptions(ev([{ value: "Age 2-3", location: "TITLE" }]))).toBeNull();
    expect(listedSizeOptions(ev([]))).toBeNull();
    expect(listedSizeOptions(null)).toBeNull();
    expect(listedSizeOptions(undefined)).toBeNull();
  });

  it("S-2 크롤러 Shopify 옵션 증거 → 사이즈 선택지 → 소싱 공식 후보(COMPATIBLE) 가 끝까지 이어진다", () => {
    const page = extractOptionEvidence({ options: [{ name: "Size", values: ["2-3 Years", "4-5 Years"] }, { name: "Color", values: ["Navy"] }] });
    const sizes = listedSizeOptions(page.evidence);
    expect(sizes).toEqual(["2-3 Years", "4-5 Years"]);
    const r = evaluateOverseasSourcing({
      origin: { url: "https://o.test/p", currency: "GBP", amount: 37, costComputable: true, soldOut: false, sizes: ["2-3 yrs"] },
      candidates: [{ domain: "s.test", url: "https://s.test/p", market: "OVERSEAS", currency: "GBP", amount: 30, verdict: "SAME", aggregationBasis: "CODE_CONFIRMED", priceTier: "EXACT", priceStatus: "VERIFIED_CURRENT", blockers: [], soldOut: false, sizes }],
      quote: ruleQuote,
      observedAt: AT,
    });
    expect(r.options.map((o) => o.sizeCompatibility)).toEqual(["COMPATIBLE"]);
  });

  it("S-3 사이즈가 없으면(미수집) 기존처럼 참고 후보 — 사이즈 배선이 거짓 공식 후보를 만들지 않는다", () => {
    const page = extractOptionEvidence({ options: [{ name: "Color", values: ["Navy"] }] });
    expect(listedSizeOptions(page.evidence)).toBeNull();
  });

  const strip = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const run = strip(readFileSync(join(__dirname, "../run-domestic-price-check.ts"), "utf8"));
  const mi = strip(readFileSync(join(__dirname, "../market-intelligence.ts"), "utf8"));
  it("S-4 sink 는 판정이 고른 후보 facts 의 증거에서 사이즈를 옮기고 MI 가 그 값을 소싱 평가에 넘긴다", () => {
    expect(run).toMatch(/sizes: listedSizeOptions\(best\.facts\?\.evidence\),/);
    expect(mi).toMatch(/overseasSizesByUrl\.set\(e\.discoveredUrl, e\.sizes \?\? null\)/);
    /** P1-B E-3 — 비어 있으면 Shopify `.js` 변형 옵션(재고 확인이 읽은 것)으로 채운다. */
    expect(mi).toMatch(/sizes: overseasSizesByUrl\.get\(r\.url\) \?\? sizesFromStock\.get\(r\.url\) \?\? null,/);
  });
  it("S-5 사이즈는 판정·가격 집계 입력이 아니다(MI 안에서 e.sizes 를 읽는 곳은 소싱 맵 하나)", () => {
    expect(mi.match(/e\.sizes/g)?.length).toBe(1);
    expect(mi.match(/overseasSizesByUrl/g)?.length).toBe(3);
  });
});

describe("K5 — 소싱 비용 6항목 신뢰도", () => {
  const base: SourcingCandidateInput = {
    domain: "shop.test", url: "https://shop.test/p", market: "OVERSEAS", currency: "GBP", amount: 30,
    verdict: "SAME", aggregationBasis: "CODE_CONFIRMED", priceTier: "EXACT", priceStatus: "VERIFIED_CURRENT", blockers: [], soldOut: false, sizes: ["2Y"],
  };
  const origin = { url: "https://o.test/p", currency: "GBP", amount: 37, costComputable: true, soldOut: false, sizes: ["2Y"] };
  const withLines = (patch: Partial<CostQuote["lines"]>) => (a: number, c: string): CostQuote | null => {
    const q = ruleQuote(a, c)!;
    return { ...q, lines: { ...q.lines, ...patch } };
  };
  const one = (patch: Partial<CostQuote["lines"]>) => evaluateOverseasSourcing({ origin, candidates: [base], quote: withLines(patch), observedAt: AT }).options[0]!;

  it("K-1 UNKNOWN 항목은 금액이 실려 와도 합에 넣지 않는다 — 도착 원가 null · 미확인 목록에 남는다", () => {
    const o = one({ paymentFxFee: { amountKrw: 999, status: "UNKNOWN", basis: "x" } });
    expect(o.estimatedLandedCostKrw).toBeNull();
    expect(o.unknownCostLines).toEqual(["paymentFxFee"]);
    expect(o.landedCostStatus).toBe("INCOMPLETE");
  });
  it("K-2 여섯 항목이 모두 금액을 가지면 합 · 추정·셀러값이 섞이면 ESTIMATED", () => {
    const o = one({});
    const L = o.costLines;
    expect(o.estimatedLandedCostKrw).toBe(L.product.amountKrw! + L.shipping.amountKrw! + L.customsDuty.amountKrw! + L.importVat.amountKrw! + L.paymentFxFee.amountKrw! + L.agencyFee.amountKrw!);
    expect(o.landedCostStatus).toBe("ESTIMATED");
  });
  it("K-3 전부 실제 확인일 때만 ACTUAL", () => {
    const act = (l: CostLine): CostLine => ({ ...l, status: "ACTUAL" });
    const q0 = ruleQuote(30, "GBP")!;
    const o = one(Object.fromEntries(Object.entries(q0.lines).map(([k, v]) => [k, act(v)])) as CostQuote["lines"]);
    expect(o.landedCostStatus).toBe("ACTUAL");
  });
  it("K-4 MI 견적은 6항목을 따로 싣고 결제·대행 수수료를 0 이 아닌 UNKNOWN 으로 둔다 · 셀러 배송비는 SELLER_PROVIDED", () => {
    const mi = readFileSync(join(__dirname, "../sourcing-cost-quote.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(mi).toMatch(/customsDuty: taxLine\(tax\.duty\),\s*importVat: taxLine\(tax\.vat\),/);
    expect(mi).toMatch(/paymentFxFee: \{ amountKrw: null, status: "UNKNOWN"/);
    expect(mi).toMatch(/agencyFee: \{ amountKrw: null, status: "UNKNOWN"/);
    expect(mi).toMatch(/input\.shippingBasis === "SELLER_OVERRIDE" \? "SELLER_PROVIDED" : "ESTIMATED"/);
  });
});
