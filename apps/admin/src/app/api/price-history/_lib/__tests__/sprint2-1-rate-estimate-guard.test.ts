/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 SPRINT2-① — **환율이 확인되지 않은 원가는 수익성/추천가를 만들지 못한다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **왜 생겼나(실측 2026-11-14)**
 *    `convertToKrw`(packages/pricing/src/currency.ts:31)는 환율을 모르면
 *    **원본 금액을 그대로 KRW 로** 돌려주고 `isEstimate: true` 만 붙인다.
 *    운영 DB 에 **CAD 84 → ₩84** 가 4행/2스냅샷 저장돼 있었고 그 스냅샷엔
 *    **대체 원가가 없다**(KR_MARKET·MARKET_PROBE 둘 다 0).
 * 🔴🔴 그 값이 원가로 들어가면 운영 함수가 실제로 이것을 낸다(직접 호출 실측):
 *    ```
 *    원가 ₩84 · 국내 EXACT 88,000 → **CASE A · 추천 ₩87,120 · 마진 99.9%**
 *    ```
 *    ⟹ 셀러가 **팔면 안 되는 상품을 「추천」으로** 본다.
 *
 * 🟢 **고친 곳은 한 곳이다** — `market-intelligence.ts` 의 추천가 호출 앞.
 *    공용 `convertToKrw` · `computeLandedCost` · `computePriceBreakdown` 은
 *    **한 글자도 바꾸지 않았다**(그 셋은 이미 `isRateEstimate` 를 정직하게
 *    돌려주고 있었고 문제는 **아무도 그 플래그를 읽지 않은 것** 이었다).
 *
 * 🔴 이 파일이 잠그는 것 — ⒜ 가드가 **추천가 호출 앞에** 있다 ⒝ 플래그를
 *    **그 이름 그대로** 읽는다 ⒞ **환율이 확인된 경로는 불변** 이다
 *    ⒟ 원본 금액·통화를 지우는 수정이 **아니다**.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { computePriceRecommendation } from "@commerce/pricing";

const RAW = readFileSync(join(__dirname, "..", "market-intelligence.ts"), "utf8");
/** 🔴 **주석을 벗기고** 본다 — 이 리포가 여덟 번 밟은 함정이다. */
const SRC = RAW.split(String.fromCharCode(13))
  .join("")
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/.*$/gm, " ");

describe("SPRINT2-① 환율 미확인 원가 차단", () => {
  it("A-1 🔴 가드가 **추천가 호출보다 앞에** 있다", () => {
    /**
     * 🔵 MI-CASE-06 — 호출명이 **`buildRecommendationFromInput`**(순수 진입점)으로 바뀌었다.
     * 🔴 **환율 가드는 호출부에 그대로 남아 있다** — 그것이 이 계약이 보는 바로 그 성질이다.
     *    (순수 함수로 끌어가지 «않았다» — 가드는 「계산하지 말라」는 정책이고 입력 구성이 아니다)
     * 🔴 옛 직접 호출 부활 금지도 같이 잠근다.
     */
    const call = SRC.indexOf("recommendation = buildRecommendationFromInput({");
    expect(call, "🔴 추천가 호출 지점이 사라졌다").toBeGreaterThan(0);
    expect(SRC).not.toContain("recommendation = computePriceRecommendation({");
    const guard = SRC.lastIndexOf("cost.isRateEstimate", call);
    expect(guard, "🔴 환율 미확인 가드가 없다 — CAD ₩84 가 CASE A 를 만든다").toBeGreaterThan(0);
    expect(guard).toBeLessThan(call);
  });

  it("A-2 🔴 가드는 **부정 조건**으로 건다(추정이면 만들지 않는다)", () => {
    expect(SRC, "🔴 `if (!cost.isRateEstimate)` 모양이 깨졌다").toContain(
      "if (!cost.isRateEstimate)",
    );
  });

  /**
   * 🔴 **1차에 내가 틀렸고 계약이 잡았다** — 이 파일은 원래 «안전한»
   *    `convertToKrwStrict`(환율 없으면 **null**)를 쓰고 있었다. 그것을 금지하면
   *    기존 정상 동작을 막는다. 🟢 금지 대상은 **관대한 `convertToKrw(`** 하나다
   *    (그 함수가 환율을 모를 때 **금액을 그대로** 돌려주는 쪽이다).
   * 🟢 문자열이 정확히 갈린다 — `convertToKrwStrict(` 안에는 `convertToKrw(` 가 없다.
   */
  it("A-3 🔴 **관대한 변환 함수를 이 파일이 직접 쓰지 않는다**(Strict 는 허용)", () => {
    expect(SRC, "🔴 환율 없이 금액을 그대로 쓰는 변환이 들어왔다").not.toContain("convertToKrw(");
    expect(SRC, "🟢 안전한 Strict 경로는 원래 쓰고 있었다 — 사라지면 안 된다").toContain(
      "convertToKrwStrict",
    );
  });

  it("A-4 🔴 **원본 금액·통화를 지우지 않는다** — 지우는 것은 추천/수익성뿐", () => {
    for (const banned of ["priceAmount = null", "priceCurrency = null", "originalAmount = null"]) {
      expect(SRC, `🔴 원본 보존 정책을 깼다: ${banned}`).not.toContain(banned);
    }
  });

  /** ═══════════ 행동 축 — 운영 함수를 «그대로» 부른다(복제식 아님) ═══════════ */
  const input = (totalCostKrw: number) =>
    ({
      totalCostKrw,
      domesticLowestPriceKrw: 88000,
      domesticAveragePriceKrw: 88000,
      domesticBasis: "EXACT",
      minimumMarginPercent: 10,
      targetMarginPercent: 30,
      expectedFeePercent: 10,
      brandMedianPriceKrw: null,
    }) as never;

  it("B-1 🔴🔴 **오염 원가(₩84)는 CASE A 와 마진 99.9% 를 만든다** — 그래서 막아야 한다", () => {
    const r = computePriceRecommendation(input(84));
    expect(r.marketCase, "🔴 이 사실이 바뀌면 가드의 전제가 달라진다").toBe("A");
    expect(r.estimatedMarginPercent ?? 0).toBeGreaterThan(99);
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **D5 갱신(CPO 확정 2026-12-08)** — 이 테스트의 «취지» 는 그대로다.
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🟢 묻는 것은 **「정상 원가가 차단되지 않고 계산되는가」**(B-1 가드와의 대조)이고,
   *    그것은 `recommendedPrice != null` 로 성립한다. 🔴 CASE 가 무엇인지는 그 취지가
   *    아니었는데 **CASE 를 A 로 못 박아** 역산식 변경에 묶여 있었다.
   *
   * 🔴🔴 **그리고 이 케이스가 D5 의 정당성을 그대로 보여준다** —
   *    원가 200,000 · 수수료 10% · 목표 마진 30% · 시장가 300,000 에서
   * ```
   * BEFORE  targetPrice 285,714(수수료 미포함)  ⟹ CASE **A** = 「목표 30% 달성」
   *         그런데 추천가 297,000 의 **순마진은 22.7%** 다(gross 32.7 − 수수료 10)
   *         🔴 목표 30% 에 **7.3p 미달인데 「달성」** 이라고 말했다
   * AFTER   targetPrice 333,333(수수료 포함)    ⟹ CASE **B** = 「목표 미달 · 손실 아님」
   *         추천가 300,000(시장가 그대로) · 순마진 23.3% — 🟢 정직하다
   * ```
   * 🟢 그래서 **CASE A → B 는 약화가 아니라 수정이다.**
   */
  it("B-2 🟢 **정상 원가는 차단되지 않고 계산된다**(대조군 — 가드가 삼키지 않는다)", () => {
    const r = computePriceRecommendation({
      ...(input(200000) as object),
      domesticLowestPriceKrw: 300000,
      domesticAveragePriceKrw: 300000,
    } as never);
    /** 🔴 이것이 이 테스트의 취지다 — 환율 가드가 **정상 원가를 삼키지 않는다**. */
    expect(r.recommendedPrice, "🔴 정상 원가인데 추천이 사라졌다").not.toBeNull();
    expect(r.recommendedPrice).toBe(300000);
    expect(r.estimatedMarginPercent).toBe(33.3); // gross(수수료 차감 «전»)
    expect(r.netMarginPercent).toBe(23.3); // 🟢 net(수수료 차감 «후») — 목표 30% 미달
    /**
     * 🔴🔴 **CASE 를 값으로 되묶는다** — 수수료 포함 목표가(333,333)보다 시장가가
     *    낮으므로 B 다. 🔴 역산이 수수료를 다시 빼면 targetPrice 가 285,714 로
     *    내려가 **A 로 돌아가고 이 단언이 FAIL 한다**.
     */
    expect(r.targetPrice).toBe(333333); // 200,000 / (1 − 0.10 − 0.30)
    expect(r.marketCase).toBe("B");
    expect(r.netMarginPercent!).toBeLessThan(30); // 🔴 목표를 「달성」이라 말하지 않는다
  });
});
