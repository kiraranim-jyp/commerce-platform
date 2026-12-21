/** @vitest-environment jsdom */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE-UX-SELLER-01 — **셀러가 5초 안에 세 질문에 답한다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO 확정(2026-10-26) — 1차 영역의 **순서가 정책** 이다:
 * ```
 * ① 판매판단   팔아도 되는가?
 * ② 권장 판매가격 A + [이 가격으로 설정]   얼마에 팔면 되는가?
 * ③ 가격 판단 근거 🇰🇷 국내 참고가격 · 🌎 해외 최저 소싱가   왜 그 가격인가?
 * ④ ⓘ 가격 계산 기준 보기
 * ```
 *
 * 🔴🔴 **이 WU 는 «표시 순서 + 기존 CTA 연결» 뿐이다** — 계산 0 · MI 0 · SAME 0 ·
 *    국내가격 수집 0 · API 0 · DB 0 · 새 state 0 · 새 verdict owner 0.
 *
 * 🔴 **owner 를 다시 만들지 않는다**:
 * ```
 * 판매판단  resolveSellVerdict(CW:727) → sellVerdict → FINAL_VERDICT_COPY(Panel:873)
 * A        recommendedPriceKrw(CW:1996)  ← resolveListingPrice 한 번
 * CTA      updateSalePriceKrw(CW:1452)   ← PriceEditor:158 과 **같은 함수**
 * ⓘ        handleOpenPriceCalculation(CW:862) → PRICE_CALCULATION_ANCHOR_ID(CW:3727)
 * ```
 *
 * 🔴 「Production UI PASS」로 쓰지 않는다 — 실제 따져 화면은 CTO 가 볼 수 없다.
 *    이것은 **마운트 DOM + 소스 배선** 축이고 최종 확인은 **CEO 1회** 다(§18).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { FINAL_VERDICT_COPY, type SellerFinalVerdict } from "../DomesticPriceIntelligencePanel";
import { MARKET_RESULT_HEADING } from "../mi-same-candidates";
import {
  APPLY_RECOMMENDED_PRICE_LABEL,
  /** 🔵 CPO ⒝ — 판정 머리말이 빠진 자리에 선 **가격 근거** 라벨. */
  PRICE_BASIS_B_BASIS_LABEL,
  PRICE_CALCULATION_LINK_TEXT,
  RECOMMENDED_PRICE_LABEL,
  SELL_VERDICT_HEADING,
} from "../recommended-price-copy";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import type { OverseasPriceSummary } from "../overseas-reference";

const COMMERCE = join(__dirname, "..");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
/** 🔴 **주석을 벗긴다** — 이 저장소에서 여덟 번 걸린 함정이다(헌장 §5). */
const AREA = strip(readFileSync(join(COMMERCE, "MarketPriceComparison.tsx"), "utf8"));
const WORKSPACE = strip(readFileSync(join(COMMERCE, "..", "CommerceWorkspace.tsx"), "utf8"));

/** 🔴 실측 표본(snapshot `32f7b651` · PèPè) — **다시 재지 않는다**. */
const A_KRW = 295796;
const B_KRW = 258000;
const B_MARGIN = 0.6;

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

/** 🔴 row 모양을 지어내지 않는다 — 기존 계약(`core-next-step4`)이 쓰는 빌더 그대로다. */
const row = (over: Partial<GeminiTransientRow>): GeminiTransientRow =>
  ({
    source: "OVERSEAS_AUTO",
    domain: "a.example",
    title: "Lulu T Bar Shoes",
    imageUrl: null,
    soldOut: null,
    discoveredUrl: "https://a.example/p/1",
    matchTruth: "EXACT_IDENTIFIER",
    priceTier: "EXACT",
    crossSellerVerdict: "SAME",
    confidence: 1,
    matchReasons: [],
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    priceAmount: null,
    priceCurrency: null,
    priceStatus: "VERIFIED_CURRENT",
    market: "OVERSEAS",
    basis: "TLD",
    ...over,
  }) as GeminiTransientRow;

const ROWS: GeminiTransientRow[] = [
  row({ domain: "junioredition.com", discoveredUrl: "https://junioredition.com/p/1", soldOut: false, priceAmount: 37, priceCurrency: "GBP" }),
  row({ domain: "www.tinyapple.net", discoveredUrl: "https://www.tinyapple.net/p/3", priceAmount: 58, priceCurrency: "USD" }),
];

const KR_REF: OverseasPriceSummary = {
  count: 1,
  byCurrency: { KRW: { lowestAmount: B_KRW, highestAmount: B_KRW, count: 1 } },
  byMarket: { KR: 1 },
  byPriceTier: { COMPARISON: 1 },
} as unknown as OverseasPriceSummary;

type Props = Record<string, unknown>;

/** 🟢 운영 배선과 같은 모양 — CW 가 넘기는 셋을 기본으로 둔다. */
function mount(props: Props = {}): void {
  act(() => {
    root.render(
      createElement(MarketPriceComparison, {
        rows: ROWS,
        domesticReference: KR_REF,
        recommendedPriceKrw: A_KRW,
        marketPriceKrw: B_KRW,
        marketPriceMarginPercent: B_MARGIN,
        sellVerdictCopy: FINAL_VERDICT_COPY.CONDITIONAL,
        onOpenPriceCalculation: () => {},
        onApplyRecommendedPrice: () => {},
        ...props,
      } as never),
    );
  });
}

const q = (id: string): HTMLElement | null => container.querySelector(`[data-testid="${id}"]`);
const whole = (): string => (container.textContent ?? "").replace(/\s+/g, " ").trim();

/** 🔴 닫힌 `details` 를 지운다 = **셀러가 «펼치지 않고» 보는 것**(접힘은 1차가 아니다). */
function firstScreen(): string {
  const clone = container.cloneNode(true) as HTMLElement;
  for (const d of [...clone.querySelectorAll("details")]) if (!d.hasAttribute("open")) d.remove();
  return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * 🟢 **문서 순서** 로 본다 — 텍스트 `indexOf` 는 같은 글자가 두 번 나오면 틀린 자리를
 *    집는다(이 트랙에서 실제로 났다). `querySelectorAll` 은 문서 순서를 보장한다.
 */
function docOrder(ids: readonly string[]): number[] {
  const all = [...container.querySelectorAll("[data-testid]")] as HTMLElement[];
  return ids.map((id) => all.findIndex((e) => e.dataset.testid === id));
}

/* ══════════════════ UX-01 — 1차 순서가 정책이다 ══════════════════ */

/* ═══ WEEK-CLOSE(CPO 2026-12-21) — 미확정 필수 도착원가 → 확정 권장가·적용 버튼을 세우지 않는다 ═══
 * (이 파일의 마운트 준비는 core-ux-seller-01-decision-order 와 같은 모양을 그대로 쓴다.) */
describe("WEEK-CLOSE — 시장 가격 비교(마운트 DOM)", () => {
  it("미확정 도착원가가 있으면 권장가 숫자와 「이 가격으로 설정」이 없다", () => {
    mount({ unresolvedArrivalCosts: ["관세", "수입부가세", "결제·환전 수수료", "구매대행 수수료"] });
    expect(whole()).not.toContain(A_KRW.toLocaleString("ko-KR"));
    expect(whole()).not.toContain("이 가격으로 설정");
  });
  it("대조군 — 미확정이 없으면 권장가와 버튼이 그대로 있다", () => {
    mount({ unresolvedArrivalCosts: [] });
    expect(whole()).toContain(A_KRW.toLocaleString("ko-KR"));
    expect(whole()).toContain("이 가격으로 설정");
  });
});
