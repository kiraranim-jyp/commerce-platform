// @vitest-environment jsdom
/**
 * MI-UI-CONSISTENCY-02/03 · MI-SELLER-DECISION-CARD — 첫 화면 «판매 판단 카드»가 셀러 일곱 질문에 답한다.
 * 사례는 Production 12개 상품(2026-12-31 읽기 전용 실측)의 모양 그대로다. 판정·원가·집계 계산 변경 0. 네트워크 0.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NO_DOMESTIC_SAME_FOUND_REASON, domesticSameExcludedReason } from "@commerce/pricing";
import {
  buildDecisionCard,
  purchaseState,
  PURCHASE_STATE_TEXT,
  type DecisionCardRow,
  type JudgementSummaryInput,
  type PurchaseFacts,
} from "../judgement-summary";
import { COST_UNRESOLVED_TEXT } from "../cost-basis";
import { ProductJudgementSummary } from "../ProductJudgementSummary";
import { OVERSEAS_NOT_COST_NOTE } from "../overseas-reference";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (rel: string) => strip(readFileSync(path.resolve(__dirname, rel), "utf8"));
const value = (rows: DecisionCardRow[], key: DecisionCardRow["key"]) => rows.find((r) => r.key === key)?.value ?? null;

/** JOB-261114-005(1b480412) — 국내 비교 1곳 · 원본 판매중 · 판매 추천. */
const P_AVAILABLE: PurchaseFacts = {
  amount: 22.2,
  currency: "GBP",
  exchangeRate: 1701.61,
  costKrw: 37776,
  landedKrw: 49776,
  unresolvedReason: null,
  originStock: "AVAILABLE",
};
const base = (over: Partial<JudgementSummaryInput> = {}): JudgementSummaryInput => ({
  verdictLabel: "판매 추천",
  verdictCode: "RECOMMENDED",
  domestic: null,
  overseas: null,
  recommendedPriceKrw: 64000,
  landedCostKrw: 49776,
  expectedFeePercent: 10,
  purchase: P_AVAILABLE,
  domesticFacts: { includedCount: 1, lowestKrw: 88000, basis: "EXACT", excluded: [] },
  ...over,
});

describe("Q — 셀러 일곱 질문(사례별)", () => {
  it("Q-1 판매 추천 사례 — 국내 가격·구매원가·구매 가능·남는 돈·결정 가능을 모두 답한다", () => {
    const rows = buildDecisionCard(base());
    expect(value(rows, "domestic")).toBe("가격 비교 1곳 · 국내 최저가 ₩88,000");
    expect(value(rows, "cost")).toBe("GBP 22.2 × 환율 1,701.61 = ₩37,776 · 도착원가 ₩49,776");
    expect(value(rows, "stock")).toBe(PURCHASE_STATE_TEXT.AVAILABLE);
    /** 순이익 = 판매가 − 도착원가 − 수수료(기존 platformFeeKrwAt) — 64,000 − 49,776 − 6,400 = 7,824. */
    expect(value(rows, "profit")).toBe("권장 판매가 ₩64,000 → 순이익 ₩7,824(수수료 차감 후 12.2%)");
    expect(value(rows, "decision")).toBe("결정 가능 — 판매 추천");
  });

  it("Q-2 후보는 찾았지만 가격 비교 0곳(b573a11c) — 후보 수와 비교 수를 가르고 제외 사유를 말한다", () => {
    const rows = buildDecisionCard(
      base({
        verdictLabel: "조건부 판매",
        verdictCode: "CONDITIONAL",
        purchase: { ...P_AVAILABLE, amount: 28, currency: "EUR", exchangeRate: 1419.4, costKrw: 39743, landedKrw: 51743, originStock: "UNCONFIRMED" },
        domesticFacts: {
          includedCount: 0,
          lowestKrw: null,
          basis: "NONE",
          excluded: [
            { domain: "posty.kr", reason: "NOT_REGISTERED" },
            { domain: "donokids.com", reason: "BASIS_BRAND_NAME" },
            { domain: "web.croket.co.kr", reason: "NOT_REGISTERED" },
          ],
        },
      }),
    );
    expect(value(rows, "domestic")).toBe("후보 3곳 찾음 · 가격 비교 0곳 — 제외: 등록부 외 판매처 · 품번 미확인 · 판매자 확인 전");
    expect(value(rows, "stock")).toBe(PURCHASE_STATE_TEXT.UNKNOWN);
    expect(value(rows, "profit")).toMatch(/^권장 판매가 ₩64,000 → 순이익 /);
    expect(value(rows, "decision")).toBe("조건부 판매 — 부족: 국내 동일상품 가격(제외된 후보의 판매자 확인) · 원본 판매처의 재고 정보 확인 필요");
  });

  it("Q-3 원본 품절(9eb9c9de) — 구매 불가를 말하고 금액을 만들지 않는다", () => {
    const rows = buildDecisionCard(
      base({
        verdictLabel: null,
        verdictCode: null,
        recommendedPriceKrw: null,
        landedCostKrw: null,
        purchase: { amount: null, currency: null, costKrw: null, landedKrw: null, unresolvedReason: "SOURCE_SOLD_OUT", originStock: "SOLD_OUT" },
        domesticFacts: { includedCount: 0, lowestKrw: null, basis: "NONE", excluded: [] },
      }),
    );
    expect(value(rows, "cost")).toBe(`미확정 — ${COST_UNRESOLVED_TEXT.SOURCE_SOLD_OUT}`);
    expect(value(rows, "stock")).toBe(PURCHASE_STATE_TEXT.SOLD_OUT);
    expect(value(rows, "profit")).toBe("계산하지 않음 — 해외 구매원가가 확정되지 않았습니다");
    expect(value(rows, "decision")).toBe("확인 중 — 부족: 국내 동일상품 가격 · 다른 구매처(원본 품절)");
    expect(rows.map((r) => r.value).join(" ")).not.toMatch(/₩/);
  });

  it("Q-4 원가 확인 30일 초과(c27d4727) — STALE 로 가르고 과거 가격을 원가처럼 쓰지 않는다", () => {
    const rows = buildDecisionCard(
      base({
        verdictLabel: null,
        verdictCode: null,
        purchase: { amount: 140, currency: "EUR", costKrw: 198716, landedKrw: null, unresolvedReason: "SOURCE_PRICE_STALE", originStock: "UNCONFIRMED" },
        domesticFacts: { includedCount: 0, lowestKrw: null, basis: "NONE", excluded: [] },
      }),
    );
    expect(value(rows, "stock")).toBe(PURCHASE_STATE_TEXT.STALE);
    expect(value(rows, "cost")).not.toMatch(/₩|EUR 140/);
    expect(value(rows, "profit")).toMatch(/^계산하지 않음/);
  });

  it("Q-5 국내 비교가 있어도 원본 재고 미확인이면 «결정 가능» 이 아니다(644db3b8)", () => {
    const rows = buildDecisionCard(
      base({
        verdictLabel: "조건부 판매",
        verdictCode: "CONDITIONAL",
        purchase: { ...P_AVAILABLE, originStock: "UNCONFIRMED" },
        domesticFacts: { includedCount: 1, lowestKrw: 138000, basis: "EXACT", excluded: [{ domain: "web.croket.co.kr", reason: "NOT_REGISTERED" }] },
      }),
    );
    expect(value(rows, "domestic")).toBe("가격 비교 1곳 · 국내 최저가 ₩138,000 · 후보 1곳은 비교 제외(등록부 외 판매처)");
    expect(value(rows, "decision")).toBe("조건부 판매 — 부족: 원본 판매처의 재고 정보 확인 필요");
  });

  it("Q-6 도착원가 항목이 미확정이면 남는 돈을 계산하지 않는다", () => {
    const rows = buildDecisionCard(base({ unresolvedArrivalCosts: ["국제배송비"] }));
    expect(value(rows, "profit")).toBe("계산하지 않음 — 도착원가 미확정(국제배송비)");
  });

  it("Q-7 네 재고 상태는 서버 사유와 같은 우선순위로 갈린다", () => {
    expect(purchaseState({ ...P_AVAILABLE })).toBe("AVAILABLE");
    expect(purchaseState({ ...P_AVAILABLE, originStock: "SOLD_OUT" })).toBe("SOLD_OUT");
    expect(purchaseState({ ...P_AVAILABLE, unresolvedReason: "SOURCE_PRICE_STALE", originStock: "AVAILABLE" })).toBe("STALE");
    expect(purchaseState({ ...P_AVAILABLE, unresolvedReason: "SOURCE_SOLD_OUT", originStock: "UNCONFIRMED" })).toBe("SOLD_OUT");
    expect(purchaseState({ ...P_AVAILABLE, originStock: null })).toBe("UNKNOWN");
    expect(purchaseState(null)).toBeNull();
  });
});

describe("D — 마운트 DOM", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("D-1 카드 다섯 줄이 실제로 그려지고 값은 builder 와 같다", async () => {
    const input = base();
    await act(async () => root.render(createElement(ProductJudgementSummary, input)));
    const rows = buildDecisionCard(input);
    for (const r of rows) {
      expect(container.querySelector(`[data-testid="seller-decision-${r.key}"] dd`)?.textContent).toBe(r.value);
    }
    expect(rows.map((r) => r.key)).toEqual(["domestic", "cost", "stock", "profit", "decision"]);
  });
  it("D-2 카드 재료가 없으면 카드가 DOM 에 없다", async () => {
    await act(async () =>
      root.render(createElement(ProductJudgementSummary, { verdictLabel: "판매 추천", domestic: null, overseas: null })),
    );
    expect(container.querySelector('[data-testid="seller-decision-card"]')).toBeNull();
  });
});

describe("W — 배선(주석 제외 소스)", () => {
  const panel = read("../DomesticPriceIntelligencePanel.tsx");
  const mi = read("../../../api/price-history/_lib/market-intelligence.ts");
  const mpc = read("../MarketPriceComparison.tsx");

  it("W-1 요약 조립이 서버 원가·재고·국내 집계·제외 판매처·판정 코드를 그대로 넘긴다(계산 0)", () => {
    for (const s of [
      "amount: currentPrice.costInput?.amount ?? null,",
      "exchangeRate: currentPrice.costInput?.exchangeRate ?? null,",
      "costKrw: currentPrice.costPriceKrw,",
      "unresolvedReason: currentPrice.costUnresolvedReason ?? null,",
      "originStock: currentPrice.originStock ?? null,",
      "includedCount: domesticCompetition.sellerCount,",
      "lowestKrw: domesticCompetition.lowestPriceKrw,",
      "excluded: data.domesticSameExcluded ?? [],",
      "verdictCode: hasAnyData ? sellerDecision.finalVerdict : null,",
      "purchase: hasAnyData || currentPrice.costUnresolvedReason != null",
    ]) {
      expect(panel).toContain(s);
    }
  });
  it("W-2 originStock 은 ORIGIN-STOCK-GATE 와 같은 관측(latestOrigin.soldOut)에서 나온다", () => {
    /** 🔵 MI-SIMPLE-SAME-01 — 게이트와 표시가 «같은» 값(costStockSoldOut)을 읽는다는 불변식은 그대로다. */
    expect(mi).toContain("isOriginStockUnconfirmed({ hasCost: cost != null, latestOriginSoldOut: costStockSoldOut })");
    expect(mi).toMatch(/originStock: \(costStockSoldOut === false\s*\? "AVAILABLE"\s*: costStockSoldOut === true\s*\? "SOLD_OUT"\s*: "UNCONFIRMED"\)/);
  });
  it("W-3 제외 판매처는 «동일상품 등급» 후보만 · 세 제외 지점 모두 · 집계에 들어간 판매처는 빼고 센다", () => {
    const sets = mi.match(/if \(\(?e\.priceTier === "EXACT" \|\| e\.priceTier === "COMPARISON"\)?/g) ?? [];
    expect(sets.length).toBeGreaterThanOrEqual(3);
    expect(mi).toContain("eligibleDomesticDomains.add(e.domain);");
    expect(mi).toContain(".filter(([domain]) => !eligibleDomesticDomains.has(domain))");
  });
  it("W-4 사유 교체는 «찾지 못했다» 문장 · 집계 밖 후보가 있을 때만이고 응답·셀러 판정이 같은 결과를 쓴다", () => {
    expect(mi).toContain("r === NO_DOMESTIC_SAME_FOUND_REASON ? domesticSameExcludedReason(");
    expect(mi).toContain("const sellerFacingVerdict = toSellerFacingVerdict(representativeVerdictWorded);");
    expect(mi).toContain("representativeVerdict: representativeVerdictWorded,");
  });
  it("W-5 해외 최저 소싱가 블록은 «원가가 아니다» 를 직접 말한다(요약 변형 · 해외만)", () => {
    expect(mpc).toContain('{isSummary && market === "OVERSEAS" && (');
    expect(mpc).toContain("{OVERSEAS_NOT_COST_NOTE}");
    expect(OVERSEAS_NOT_COST_NOTE).toContain("원가가 아닙니다");
  });
});

describe("R — 사유 문장", () => {
  it("R-1 「찾았지만 쓰지 않았다」는 「찾지 못했다」와 다른 문장이고 개수를 말한다", () => {
    const r = domesticSameExcludedReason(3);
    expect(r).not.toBe(NO_DOMESTIC_SAME_FOUND_REASON);
    expect(r).toContain("후보 3곳을 찾았지만");
    expect(r).not.toContain("확인하지 못했습니다");
  });
});

/**
 * 🔵 MI-SELLER-DECISION-CARD-02 — Production 실측(ca64ef5d): 국내 최저가에서 빠진 후보 카드가 「참고가격에 반영」이라 적었다.
 */
import { applyDomesticPriceEligibility, candidatePriceUse, CANDIDATE_PRICE_USE_LABEL } from "../mi-same-candidates";
describe("P — 국내 후보 카드의 반영 표시는 서버 집계 자격과 같다", () => {
  const base = {
    market: "KR",
    priceAmount: 115400,
    priceStatus: "VERIFIED_CURRENT",
    priceTier: "COMPARISON",
    crossSellerVerdict: "SAME",
    crossSellerBlockers: [] as string[],
    discoveredUrl: "https://web.croket.co.kr/p/1",
  };
  it("P-1 등록부 외 판매처로 제외된 국내 후보 → 「반영」이 아니다", () => {
    const [row] = applyDomesticPriceEligibility([base as never], {
      eligibleUrls: [],
      excluded: [{ url: base.discoveredUrl, domain: "web.croket.co.kr", reason: "NOT_REGISTERED" }],
    })!;
    expect(candidatePriceUse(row as never)).toBe("DOMESTIC_NOT_AGGREGATED");
    expect(CANDIDATE_PRICE_USE_LABEL.DOMESTIC_NOT_AGGREGATED).toContain("국내 최저가 계산에서 제외");
  });
  it("P-2 집계에 들어간 국내 후보 → 「반영」 유지", () => {
    const [row] = applyDomesticPriceEligibility([base as never], { eligibleUrls: [base.discoveredUrl], excluded: [] })!;
    expect(candidatePriceUse(row as never)).toBe("USED");
  });
  it("P-3 자격 정보가 없으면(기존 호출부) 동작 불변", () => {
    expect(candidatePriceUse(base)).toBe("USED");
  });
  it("P-4 해외 후보는 국내 제외 사유와 무관", () => {
    expect(candidatePriceUse({ ...base, market: "OVERSEAS", domesticPriceExclusion: "NOT_REGISTERED" })).toBe("USED");
  });
});

/** 🔵 CPO 결정 ②(2026-12-31) — 재고 UNKNOWN 표현 통일 · 추정 금지. */
import { readFileSync as readSrc } from "node:fs";
import { join as joinPath } from "node:path";
import { todaySellabilityTooltip, TODAY_GROSS_MARGIN_NOTE } from "../../../today/sellability-tooltip";
describe("S — 재고 UNKNOWN 표현(첫 화면 · 부족 항목 · 상세 원본 줄)", () => {
  it("S-1 첫 화면 문구는 CPO 문장 그대로다", () => {
    expect(PURCHASE_STATE_TEXT.UNKNOWN).toBe("해외 구매 가능 여부 확인 안 됨");
    expect(PURCHASE_STATE_TEXT.STALE.startsWith("해외 구매 가능 여부 확인 안 됨")).toBe(true);
    /** 🔴 UNKNOWN 을 품절·판매중으로 추정하지 않는다. */
    for (const w of ["품절", "판매중", "구매 가능 —"]) expect(PURCHASE_STATE_TEXT.UNKNOWN).not.toContain(w);
  });
  /** 🔴 원가 검토는 «저장된 기록» 이라 「구매 가능」을 단정하지 않는다(계약 kids-sprint16) — 「확인 안 됨」 표현만 맞춘다. */
  it("S-2 상세 원본 줄도 「확인 안 됨」을 쓴다", () => {
    const src = readSrc(joinPath(__dirname, "..", "OverseasCostReviewView.tsx"), "utf8");
    expect(src).toContain('재고: {o.availabilityConfirmed ? "판매중 확인" : "확인 안 됨"}');
  });
});

/** 🔵 CPO 후속 지시 A — /today 「예상 마진」은 총마진(차감 전)이고 카드 순이익률과 기준이 다르다. */
describe("T — /today 툴팁이 기준을 밝힌다", () => {
  it("T-1 마진 숫자가 있으면 총마진·카드 안내를 붙인다", () => {
    const t = todaySellabilityTooltip("… 기준 예상 마진 57.1% — 해외물류비·수수료를 제외한 값입니다.", 57.1);
    expect(t).toContain(TODAY_GROSS_MARGIN_NOTE);
    expect(TODAY_GROSS_MARGIN_NOTE).toContain("차감 전 총마진");
    expect(TODAY_GROSS_MARGIN_NOTE).toContain("판매 판단 카드");
  });
  it("T-2 마진 숫자가 없으면 원문 그대로", () => {
    expect(todaySellabilityTooltip("원가 확인 필요", null)).toBe("원가 확인 필요");
  });
  it("T-3 /today 가 그 함수로 툴팁을 만든다(배선)", () => {
    const src = readSrc(joinPath(__dirname, "..", "..", "..", "today", "page.tsx"), "utf8");
    expect(src).toContain("title={todaySellabilityTooltip(sellability.reason, sellability.estimatedMarginPercent)}");
  });
});

/**
 * 🔵 MI-DOMESTIC-STATE-01(CPO 2026-12-31) — CPO 표 다섯 상태를 첫 화면이 가른다(c27d4727: littleluna SAME 링크 · 가격 없음 · 접근 제한).
 */
import { DOMESTIC_SAME_ACCESS_BLOCKED_TEXT, DOMESTIC_SAME_NO_PRICE_TEXT } from "../judgement-summary";
import { buildConfidenceBasis } from "@commerce/pricing";
import { domesticSameWithoutPriceReason } from "@commerce/pricing/src/representative-seller-decision";
describe("DS — 국내 상태 다섯 갈래", () => {
  const none = { includedCount: 0, lowestKrw: null, basis: "NONE" as const, excluded: [] as { domain: string; reason: string }[] };
  it("DS-1 후보 없음 → 「국내 동일상품을 찾지 못했습니다」", () => {
    expect(value(buildDecisionCard(base({ domesticFacts: none })), "domestic")).toBe("국내 동일상품을 찾지 못했습니다");
  });
  it("DS-2 SAME 링크 · 접근 제한 → 「찾지 못했습니다」가 아니다(c27d4727)", () => {
    const rows = buildDecisionCard(base({ domesticFacts: { ...none, withoutPrice: [{ domain: "littleluna.co.kr", state: "ACCESS_BLOCKED" }] } }));
    expect(value(rows, "domestic")).toBe(`${DOMESTIC_SAME_ACCESS_BLOCKED_TEXT}(littleluna.co.kr)`);
    expect(DOMESTIC_SAME_ACCESS_BLOCKED_TEXT).toBe("국내 동일상품 확인 · 판매처 접근 제한으로 가격 확인 불가");
    expect(value(rows, "decision")).toContain("국내 동일상품 가격(판매처 접근 제한)");
  });
  it("DS-3 SAME 링크 · 가격 없음", () => {
    const rows = buildDecisionCard(base({ domesticFacts: { ...none, withoutPrice: [{ domain: "a.kr", state: "NO_PRICE" }] } }));
    expect(value(rows, "domestic")).toBe(`${DOMESTIC_SAME_NO_PRICE_TEXT}(a.kr)`);
    expect(DOMESTIC_SAME_NO_PRICE_TEXT).toBe("국내 동일상품 확인 · 가격 정보 없음");
  });
  it("DS-4 가격 있음 · 집계 제외 → 사유를 말한다(기존 문장 유지)", () => {
    const rows = buildDecisionCard(base({ domesticFacts: { ...none, excluded: [{ domain: "posty.kr", reason: "NOT_REGISTERED" }] } }));
    expect(value(rows, "domestic")).toBe("후보 1곳 찾음 · 가격 비교 0곳 — 제외: 등록부 외 판매처");
  });
  it("DS-5 집계 가능 + 가격 없는 링크 → 가격은 그대로, 가격 없는 곳 수를 덧붙인다", () => {
    const rows = buildDecisionCard(base({ domesticFacts: { includedCount: 1, lowestKrw: 88000, basis: "EXACT", excluded: [], withoutPrice: [{ domain: "x.kr", state: "NO_PRICE" }] } }));
    expect(value(rows, "domestic")).toBe("가격 비교 1곳 · 국내 최저가 ₩88,000 · 동일상품 1곳은 가격 확인 불가");
  });
  it("DS-6 판단 근거 문장도 「찾지 못했습니다」라 말하지 않는다", () => {
    const f = { recommendedPriceKrw: null, targetPriceKrw: null, estimatedMarginPercent: null, targetMarginPercent: null, landedCostKrw: null, domesticLowestPriceKrw: null, brandMedianPriceKrw: null, sellerCount: null, domesticBasis: "NONE" as const };
    const plain = buildConfidenceBasis(f as never, []).items[0].note;
    const found = buildConfidenceBasis({ ...f, domesticSameFoundUnpriced: true } as never, []).items[0].note;
    expect(plain).toBe("국내에서 동일상품을 찾지 못했습니다");
    expect(found).toContain("국내 동일상품은 찾았지만");
  });
  it("DS-7 핵심 판단 이유 문장 — 접근 제한/가격 없음", () => {
    expect(domesticSameWithoutPriceReason(1, true)).toContain("판매처 접근 제한");
    expect(domesticSameWithoutPriceReason(1, false)).toContain("가격 정보가 없어");
  });
  it("DS-8 서버 배선 — 가격 관측이 없는 SAME 링크를 응답에 싣고, 사람 DIFFERENT 는 뺀다", () => {
    const src = readSrc(joinPath(__dirname, "..", "..", "..", "api", "price-history", "_lib", "market-intelligence.ts"), "utf8");
    expect(src).toContain("domesticSameWithoutPrice: domesticSameWithoutPriceList,");
    expect(src).toContain("!isHumanDifferent(l.externalUrl, false) &&");
    expect(src).toContain("!pricedLinkSourceIds.has(l.sourceId),");
    expect(src).toContain("loadDomesticSourceAccessBlocked(");
  });
});
import { isSourceAccessBlocked } from "../../../api/domestic-price-sources/_lib/domestic-price-source";
describe("DS-9 접근 제한 판정은 «차단 오류» 일 때만", () => {
  it("보안 확인 페이지 차단만 제한으로 본다 · 다른 오류·결과 없음은 아니다", () => {
    expect(isSourceAccessBlocked({ last_error_code: "SEARCH_ERROR", last_error_message: "접근 차단 — littleluna.co.kr 이(가) 보안 확인 페이지(veritas-hub.cafe24.com)를 돌려줬습니다" })).toBe(true);
    expect(isSourceAccessBlocked({ last_error_code: "SEARCH_ERROR", last_error_message: "timeout" })).toBe(false);
    expect(isSourceAccessBlocked({ last_error_code: "NO_RESULT", last_error_message: null })).toBe(false);
  });
});
