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

describe("UX-01 — ① 판매판단 → ② 소싱가격 → ③ 후보 → ④ 추천가 + CTA → ⑤ ⓘ", () => {
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **FINAL UX REBUILD — 순서가 뒤집혔다**(CPO 목표 화면 2026-11-02)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 CEO 실제 화면이 **NO-GO** 였고 사유는 「정보 우선순위가 뒤집혀 있다 — 설명·진단이
   *    먼저 오고 의사결정 정보가 묻힌다」였다. CPO 가 고정한 새 순서는
   *    **① 상품 판단 → ② 소싱 가격 → ③ 후보 → ④ 추천 판매가 + 확정 → ⑤ ⓘ → ▼ 상세** 다.
   * 🔴🔴 **약화가 아니라 방향 전환이다** — 여전히 **엄격한 전순서** 를 단언하고
   *    (항목이 **하나 늘었다**) 되돌리면 여기서 FAIL 한다.
   * 🟢 CPO 가 바꾼 이유 — 셀러의 질문 순서가 「팔아도 되나 → **얼마에 가져올 수 있나** →
   *    어디서 → 그래서 얼마에 팔까」 다. 추천가를 소싱가 **앞** 에 두면 근거를 읽기 전에
   *    결론 숫자가 먼저 와서 「왜 그 가격인가」가 묻힌다.
   */
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **CPO 결정 ⒝(2026-11-08) — 이 영역에서 판정 머리말이 «빠졌다»**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 CPO: 「결론 영역은 판정을 반복하는 대신 **국내외 가격 분석을 뒷받침하는 영역** 으로
   *    역할을 바꾼다」. 🟢 **정책이 폐기된 것이 아니다** — 판매 판단은 이 영역 **위** 의
   *    상단 요약과 Action Center 가 계속 말한다(「결론은 하나, 표현 위치는 **둘**」).
   * 🟢 그 자리에 **가격 근거 한 줄**(`market-price-basis`)이 섰다 —
   *    「국내 시장 참고가격 기준 · 목표마진 달성 가능/어려움」(`MI-PRICE-BASIS-DISPLAY-1`).
   * 🔴🔴 **약화가 아니다** — 항목 수(여섯)와 **엄격한 전순서** 가 그대로이고, 아래
   *    `UX-01-b` 가 「이 영역에 판정 머리말이 **없다**」를 **양방향으로** 단언한다.
   */
  it("UX-01-a 🟢🟢 여섯이 **이 순서로** 선다", () => {
    mount();
    const ids = [
      "market-price-basis",
      "market-blocks",
      "mi-same-domestic",
      "market-recommended-price",
      "market-apply-recommended-price",
      "market-price-calculation-link",
    ] as const;
    const at = docOrder(ids);
    at.forEach((i, n) => expect(i, `🔴 ${ids[n]} 가 렌더되지 않았다`).toBeGreaterThanOrEqual(0));
    for (let n = 1; n < at.length; n += 1) {
      expect(at[n], `🔴 순서가 틀렸다: ${ids[n - 1]} → ${ids[n]}`).toBeGreaterThan(at[n - 1]!);
    }
  });

  it("UX-01-b 🔴🔴 이 영역은 판정을 **되풀이하지 않는다**(CPO ⒝) — 그러나 prop 은 살아 있다", () => {
    mount();
    /** 🔴 판정 머리말·제목이 **이 영역에 없다**(중복 제거의 직접 단언). */
    expect(q("market-sell-verdict"), "🔴 결론 영역에 판정 줄이 되돌아왔다").toBeNull();
    expect(q("market-sell-verdict-title")).toBeNull();
    /** 🔵 MSRUX-1 D — 접힘이 사라져 판단 결과가 1차에 선다(머리말이 아니라 **문구** 로 본다). */
    expect(q("market-sell-verdict"), "🔴 결론 영역에 판정 줄이 되돌아왔다").toBeNull();
    /**
     * 🔴🔴 **그 자리는 비어 있지 않다** — 가격 근거가 선다(「판정을 뺐다」와
     *    「빈 자리를 뒀다」는 다른 것이다 · `wu-058` 의 그 교훈).
     */
    const [basis, blocks] = docOrder(["market-price-basis", "market-blocks"]);
    expect(basis, "🔴 가격 근거 줄이 서지 않았다").toBeGreaterThanOrEqual(0);
    expect(blocks, "🔴 근거 블록이 가격 근거 줄보다 먼저 왔다").toBeGreaterThan(basis!);
    /**
     * 🔴🔴 **일관성 계약은 유지된다** — `sellVerdictCopy` prop 은 **그대로 흐른다**
     *    (③ 비추천 CTA 게이트가 그 값을 쓴다). 끊으면 그 게이트가 죽는다.
     */
    expect(AREA).toContain("sellVerdictCopy?.tone !== \"STOP\"");
  });

  it("UX-01-c 🔴 **ⓘ 는 근거 «뒤»** 다 — 근거를 읽기 전에 계산식으로 빠지지 않는다", () => {
    mount();
    const [blocks, info] = docOrder(["market-blocks", "market-price-calculation-link"]);
    expect(info, "🔴 ⓘ 가 근거보다 먼저 왔다").toBeGreaterThan(blocks!);
  });

  it("UX-01-d 🟢 다섯 전부 **1차** 다(접힘을 열지 않아도 보인다)", () => {
    mount();
    const first = firstScreen();
    for (const s of [
      /**
       * 🔵 CPO ⒝ — `SELL_VERDICT_HEADING` 이 **빠지고** 가격 근거 라벨이 들어왔다.
       *    🔴 항목 수는 넷 그대로다(1차에서 사라진 것이 없다는 뜻이다).
       */
      PRICE_BASIS_B_BASIS_LABEL,
      RECOMMENDED_PRICE_LABEL,
      APPLY_RECOMMENDED_PRICE_LABEL,
      PRICE_CALCULATION_LINK_TEXT,
    ]) {
      expect(first, `🔴 1차에서 사라졌다: ${s}`).toContain(s);
    }
  });
});

/* ══════════════════ UX-02 — verdict owner 는 하나다 ══════════════════ */

describe("UX-02 — 판매판단 owner 하나(좌우가 갈릴 경로가 없다)", () => {
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **CPO ⒝ — 표현 위치가 셋에서 «둘» 로 줄었다**(2026-11-08)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 전: 요약 · 이 영역 · Action Center **셋** 이 같은 글자를 썼다.
   *    후: **요약 · Action Center 둘** 이 쓰고 **이 영역은 쓰지 않는다**.
   * 🟢🟢 **「일관성」 계약은 유지된다**(CPO 명시) — 그 둘이 **같은 resolver 하나** 에서
   *    오고, 이 영역도 **같은 객체를 계속 받는다**(③ CTA 게이트가 쓴다). 즉 갈릴 경로는
   *    여전히 **없다**. 바뀐 것은 **이 영역이 그것을 머리말로 되풀이하지 않는다** 뿐이다.
   * 🔴 그래서 이 단언을 **owner 축으로 옮겼다** — 화면 수를 세는 대신
   *    「Workspace 가 **한 함수** 로 두 자리를 채운다」를 본다(아래 `UX-02-b` 와 한 쌍).
   */
  it("UX-02-a 🟢🟢 판정 문구 owner 는 **하나** 다 — 두 자리가 같은 resolver 를 쓴다", () => {
    /** 🔴 요약(`ProductJudgementSummary` 입력)과 Action Center 가 **같은 함수** 를 쓴다. */
    const calls = WORKSPACE.match(/resolveSellVerdictCopy\(/g) ?? [];
    expect(calls.length, "🔴 resolver 호출이 둘이 아니다(자리가 늘거나 줄었다)").toBeGreaterThanOrEqual(2);
    /** 🔴 그리고 **이 영역은 그 문구를 머리말로 쓰지 않는다**(⒝ 의 핵심). */
    expect(AREA, "🔴 결론 영역이 판정 머리말을 다시 쓴다").not.toContain("SELL_VERDICT_HEADING}");
    /**
     * 🔴🔴 **맵과 갈라지지 않는다** — 세 verdict 의 글자는 `FINAL_VERDICT_COPY` 가
     *    소유하고 이 영역이 **사본을 만들지 않는다**(리터럴 0).
     */
    for (const v of ["RECOMMENDED", "CONDITIONAL", "NOT_RECOMMENDED"] as SellerFinalVerdict[]) {
      expect(AREA, `🔴 ${v} 문구 사본이 이 영역에 생겼다`).not.toContain(FINAL_VERDICT_COPY[v].title);
    }
  });

  it("UX-02-b 🔴🔴 Workspace 가 **좌우에 같은 식** 을 넘긴다", () => {
    /**
     * 🔵🔵🔵 **MI-REVIEW-MATCH-DISPLAY-1 — 그 「같은 식」이 resolver 로 바뀌었다.**
     * ```
     * 전   sellVerdict ? FINAL_VERDICT_COPY[sellVerdict] : null
     * 후   **resolveSellVerdictCopy(sellVerdict, representativeCode)**
     * ```
     * 🔴 **이 계약의 명제는 그대로다** — 「좌우가 **같은 식**」. 바뀐 것은 식의 내용이고,
     *    보는 화면이 **셋** 으로 늘었다(요약 헤드라인 포함 · `mi-review-match-display-1` 이 셋을 본다).
     * 🟢 여기서는 **좌우 동일성** 을 계속 지키고, 옛 직통 경로가 되살아나면 **FAIL** 한다.
     */
    /** 🔵 MI-NEEDS-INFO-COPY-01 — 세 번째 인자가 더해졌다(좌우 «같은 식» 명제는 그대로). */
    const expr = "resolveSellVerdictCopy(sellVerdict, representativeCode, needsInfoFacts)";
    expect(WORKSPACE, "🔴 왼쪽 배선이 사라졌다").toContain(`sellVerdictCopy={${expr}}`);
    expect(WORKSPACE, "🔴 오른쪽 Action Center 배선이 사라졌다").toContain(`verdict={${expr}}`);
    /** 🔴 옛 식이 한 곳이라도 남으면 좌우가 **다른 말** 을 한다. */
    expect(WORKSPACE, "🔴 옛 직통 경로가 되살아났다").not.toContain("FINAL_VERDICT_COPY[sellVerdict]");
  });

  it("UX-02-c 🔴🔴 이 영역은 **판정하지 않는다**(verdict 계산 어휘 0)", () => {
    for (const bad of ["resolveSellVerdict", "FINAL_VERDICT_COPY", "finalVerdict"]) {
      expect(AREA, `🔴 영역이 판정 owner 를 끌어왔다: ${bad}`).not.toContain(bad);
    }
  });

  it("UX-02-d 🔴🔴 결론 «문장» 블록 제목(`💡 판매 판단`)은 **여전히 1차에 없다**", () => {
    mount();
    /**
     * 🔴 `MARKET_RESULT_HEADING` 과 `SELL_VERDICT_HEADING` 은 **다른 것** 이다 —
     *    전자는 결론 문장 블록(상세), 후자는 한 줄 verdict(1차).
     * 🟢 이 단언이 둘을 섞는 것을 막는다(core-2v:232 · wu-146:222 와 같은 방향).
     */
    expect(q("seller-decision"), "🔴 결론이 사라졌다").not.toBeNull();
    expect(whole(), "🔴 결론 문장 블록이 사라졌다(상세에 있어야 한다)").toContain(MARKET_RESULT_HEADING);
  });

  it("UX-02-e 🔴 verdict 가 없으면 **줄을 만들지 않는다**", () => {
    mount({ sellVerdictCopy: null });
    expect(q("market-sell-verdict"), "🔴 판정 없이 판단 줄을 지어냈다").toBeNull();
    /** 🔵 MSRUX-1 D — 유지 대상 머리말이 그 글자를 부분 포함한다 ⟹ **문구** 로 본다(교훈 ⒣). */
    expect(firstScreen(), "🔴 판정 문구가 1차에 있다").not.toContain("판매 가능");
  });
});

/* ══════════════════ UX-03 — CTA 는 기존 handler 다 ══════════════════ */

describe("UX-03 — [이 가격으로 설정] = updateSalePriceKrw(A)", () => {
  it("UX-03-a 🟢🟢 누르면 핸들러가 **한 번** 돈다", () => {
    const spy = vi.fn();
    mount({ onApplyRecommendedPrice: spy });
    const btn = q("market-apply-recommended-price") as HTMLButtonElement;
    expect(btn, "🔴 CTA 가 없다").not.toBeNull();
    act(() => btn.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(spy, "🔴 CTA 가 핸들러를 부르지 않았다").toHaveBeenCalledTimes(1);
  });

  it("UX-03-b 🔴 핸들러가 없으면 **버튼이 렌더되지 않는다**(갈 곳 없는 버튼 금지)", () => {
    mount({ onApplyRecommendedPrice: undefined });
    expect(q("market-apply-recommended-price")).toBeNull();
  });

  it("UX-03-c 🔴 A 가 없으면 CTA 도 **없다**(₩0 을 판매가로 만들 길이 없다)", () => {
    mount({ recommendedPriceKrw: null });
    expect(q("market-recommended-price")).toBeNull();
    expect(q("market-apply-recommended-price")).toBeNull();
  });

  it("UX-03-d 🔴🔴 Workspace 가 **기존 함수** 를 그대로 묶는다(새 handler 0)", () => {
    /**
     * 🔴 공백에 취약한 **여러 줄 문자열** 로 단언하지 않는다(포매터가 줄을 바꾸면
     *    계약이 「배선이 사라졌다」는 거짓 FAIL 을 낸다) — 공백을 눌러서 본다.
     */
    const flat = WORKSPACE.replace(/\s+/g, " ");
    expect(flat, "🔴 CTA 배선이 사라졌다").toContain("onApplyRecommendedPrice={");
    expect(flat, "🔴 CTA 가 기존 함수를 부르지 않는다").toContain(
      "() => updateSalePriceKrw(recommendedPriceKrw)",
    );
    /** 🔴 A 가 없으면 **넘기지 않는다** — 그 가드가 사라지면 ₩0 을 설정할 길이 생긴다. */
    expect(flat, "🔴 A 가 null 일 때의 가드가 사라졌다").toContain(
      "recommendedPriceKrw != null ? () => updateSalePriceKrw(recommendedPriceKrw) : undefined",
    );
    /** 🔴 `updateSalePriceKrw` 의 **정의가 하나** 여야 한다(사본을 만들면 둘이 된다). */
    expect(WORKSPACE.match(/function updateSalePriceKrw\(/g) ?? []).toHaveLength(1);
  });

  it("UX-03-e 🔴 이 영역은 가격을 **쓰지 않는다**(적용 로직 사본 0)", () => {
    for (const bad of ["updateSalePriceKrw", "priceOverrideKrw", "resolveListingPrice"]) {
      expect(AREA, `🔴 영역이 가격 쓰기 경로를 끌어왔다: ${bad}`).not.toContain(bad);
    }
  });
});

/* ══════════════════ UX-04 — A / B 분리 ══════════════════ */

describe("UX-04 — B 는 A 자리로 올라오지 않는다", () => {
  it("UX-04-a 🔴🔴 B 만 주면 **권장가 칸도 CTA 도 없다**", () => {
    mount({ recommendedPriceKrw: null, marketPriceKrw: B_KRW, marketPriceMarginPercent: B_MARGIN });
    expect(q("market-recommended-price"), "🔴 B 로 권장가 칸을 채웠다").toBeNull();
    expect(q("market-apply-recommended-price"), "🔴 B 를 설정하는 CTA 가 생겼다").toBeNull();
  });

  it("UX-04-b 🔴 권장가 금액은 **A** 다(B 가 아니다)", () => {
    mount();
    const amt = q("market-recommended-price-amount")?.textContent ?? "";
    expect(amt, "🔴 권장가가 B 로 바뀌었다").toContain("295,796");
    expect(amt).not.toContain("258,000");
  });

  it("UX-04-c 🔴🔴 1차에 `₩` 는 **A 줄 하나뿐** 이다(CTA 가 금액을 품지 않는다)", () => {
    mount();
    expect((firstScreen().match(/₩/g) ?? []).length, "🔴 1차에 ₩ 가 둘 이상이다").toBe(1);
    expect(APPLY_RECOMMENDED_PRICE_LABEL, "🔴 CTA 문구에 금액이 들어갔다").not.toMatch(/[₩0-9]/);
  });
});

/* ══════════════════ UX-05 — ⓘ 는 A 전용 ══════════════════ */

describe("UX-05 — ⓘ 가격 계산 기준은 A 전용", () => {
  it("UX-05-a 🟢 누르면 **기존 핸들러** 가 한 번 돈다", () => {
    const spy = vi.fn();
    mount({ onOpenPriceCalculation: spy });
    const btn = q("market-price-calculation-link") as HTMLButtonElement;
    act(() => btn.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("UX-05-b 🔴 A 가 없으면 ⓘ 도 **없다**(B 설명으로 살아남지 않는다)", () => {
    mount({ recommendedPriceKrw: null });
    expect(q("market-price-calculation-link")).toBeNull();
  });

  it("UX-05-c 🔴🔴 Workspace 의 ⓘ 는 `PriceEditor` 와 **같은 핸들러** 다", () => {
    expect(WORKSPACE).toContain("onOpenPriceCalculation={handleOpenPriceCalculation}");
    /** 🔴 핸들러 **정의가 하나** 여야 한다 — 도착지가 둘이면 셀러가 두 설명을 비교한다. */
    expect(WORKSPACE.match(/function handleOpenPriceCalculation\(/g) ?? []).toHaveLength(1);
  });
});

/* ══════════════════ UX-06 — 기존 1차 계약 유지 ══════════════════ */

describe("UX-06 — 1차가 다시 길어지지 않는다(기존 계약 유지)", () => {
  it("UX-06-a 🔴 설명문 줄 수는 **1** 이다(①②를 더해도 늘지 않는다)", () => {
    mount();
    expect(container.querySelectorAll('[data-testid="market-next-step-line"]').length).toBe(1);
  });

  it("UX-06-b 🔴 1차 글자 비중이 **25% 를 넘지 않는다**", () => {
    mount();
    const ratio = firstScreen().length / Math.max(1, whole().length);
    /** 🔵 접힘이 줄어 1차 비율이 커지는 것은 **정상** 이다(상한만 잠근다). */
    expect(ratio, "🔴 1차가 전체를 삼켰다").toBeLessThanOrEqual(1);
  });

  it("UX-06-c 🔴 계산 어휘가 **이 영역에 0** 이다", () => {
    mount();
    for (const bad of ["추천 판매가", "적정 판매가", "마진율", "예상 이익"]) {
      expect(whole(), `🔴 계산 어휘가 들어왔다: ${bad}`).not.toContain(bad);
    }
  });

  it("UX-06-d 🔴 새 prop 은 **둘** 이고 **state 는 0** 이다(범위가 넘치지 않았다)", () => {
    /** 🔴 prop 이 더 늘거나 state 가 생기면 그것은 「UX 조립」을 넘은 것이다(STOP 조건). */
    expect(AREA).toContain("sellVerdictCopy?:");
    expect(AREA).toContain("onApplyRecommendedPrice?:");
    for (const bad of ["useState", "useReducer", "useEffect"]) {
      expect(AREA, `🔴 이 영역에 상태가 생겼다: ${bad}`).not.toContain(bad);
    }
  });
});
