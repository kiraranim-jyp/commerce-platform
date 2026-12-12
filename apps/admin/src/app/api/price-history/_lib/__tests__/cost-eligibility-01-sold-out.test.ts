/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **「판매 불가 관측은 원가가 아니다」 — 술어 하나로 통일한다**
 *        (CPO 확정 2026-12-08 · D2 조사에서 공통 결함으로 확인됐다)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 이 규칙은 **이미 존재했다** — `market-intelligence.ts` 의 `costSource` 선택이
 * `soldOut !== true` 를 본다. 🔴 그런데 그 옆의 `costPriceKrw`·`costBasis` 와
 * 대시보드(`compute-readiness.ts`)는 그 규칙 **밖** 이었고, 그래서 품절 관측의
 * 가격이 `computeSellability`·`computePriceDecision` 으로 흘렀다.
 *
 * 실측(운영 DB 전수 · 읽기 전용 · 2026-12-08):
 *   SELLER_ORIGIN 관측 보유 snapshot        567
 *   품절 가격이 costPriceKrw 로 쓰임        171 → **0**
 *   costSource ↔ costPriceKrw 두 칸 모순    171 → **0**
 *   sellability GREEN                       562 → **391**
 *   sellability UNKNOWN                       0 → **171**
 *   RED                                       5 → **5** (역방향 변화 0)
 *   🟢 그 171건의 착지원가·추천가는 **전건 그대로 산출된다**(canonicalProduct 기반).
 *      사라지는 것은 판매 추천과 가격 판정뿐이다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { selectCostEligibleOriginObservation } from "../price-observations";

/** 🔴 소스 문자열 검사는 주석을 벗기고 한다(헌장 §5). */
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const read = (p: string) => readFileSync(join(__dirname, p), "utf8");
const MI = stripComments(read("../market-intelligence.ts"));
const READINESS = stripComments(read("../../../snapshots/_lib/compute-readiness.ts"));
const OBS = stripComments(read("../price-observations.ts"));

type Row = { soldOut: boolean | null; priceKrw: number | null; sourceLabel: string | null };
const row = (soldOut: boolean | null, priceKrw: number, sourceLabel = "ORIGIN_FX"): Row => ({
  soldOut,
  priceKrw,
  sourceLabel,
});

describe("COST-ELIG-A 술어 — 품절 관측은 원가가 아니다", () => {
  it("A-1 🔴 head 가 품절이면 null 이다", () => {
    expect(selectCostEligibleOriginObservation([row(true, 270_400)])).toBeNull();
  });

  it("A-2 🔴 soldOut === null 은 「판정 불가」이고 품절이 아니다 — 기존 규칙을 유지한다", () => {
    const r = row(null, 407_617_184);
    expect(selectCostEligibleOriginObservation([r])).toBe(r);
  });

  it("A-3 🟢 soldOut === false(판매 확인)는 그대로 쓴다", () => {
    const r = row(false, 116_628);
    expect(selectCostEligibleOriginObservation([r])).toBe(r);
  });

  it("A-4 빈 이력은 null", () => {
    expect(selectCostEligibleOriginObservation([])).toBeNull();
  });

  it("A-5 🔴🔴 더 오래된 비품절 관측을 «찾아 올리지» 않는다 — head 하나만 본다", () => {
    const stale = row(false, 99_000);
    // head 가 품절이고 그 다음이 비품절이어도 null 이다.
    // 🔴 find 로 바꾸면 「품절이면 이전 가격을 쓴다」는 **새 정책** 이 된다.
    expect(selectCostEligibleOriginObservation([row(true, 270_400), stale])).toBeNull();
  });

  it("A-6 🟢 술어는 sourceLabel 을 보지 않는다 — 라벨 선별은 selectCostBasisOriginObservations 의 일이다", () => {
    const kr = row(false, 270_400, "KR_MARKET");
    expect(selectCostEligibleOriginObservation([kr])).toBe(kr);
  });
});

describe("COST-ELIG-B 배선 — 세 칸과 대시보드가 «같은 술어» 를 쓴다", () => {
  it("B-1 🔴 market-intelligence 의 원가 칸 셋이 costEligibleOrigin 을 읽는다", () => {
    expect(MI).toContain("const costEligibleOrigin = selectCostEligibleOriginObservation(originHistory)");
    expect(MI).toContain("const costPriceKrw = costEligibleOrigin?.priceKrw ?? null");
    expect(MI).toContain("costEligibleOrigin?.sourceLabel as");
    expect(MI).toContain("const latestOrigin = costEligibleOrigin");
  });

  it("B-2 🔴 그 세 칸 중 하나라도 originHistory[0] 를 직접 읽으면 FAIL", () => {
    expect(MI).not.toContain("const costPriceKrw = originHistory[0]");
    expect(MI).not.toContain("originHistory[0]?.sourceLabel");
    expect(MI).not.toContain("const latestOrigin = originHistory[0]");
  });

  it("B-3 🔴 품절 검사가 술어로 옮겨졌으므로 호출부가 그것을 다시 하지 않는다", () => {
    // `if (latestOrigin)` 이어야 한다 — 술어가 이미 soldOut 을 걸렀다.
    expect(MI).toContain("if (latestOrigin) {");
    expect(MI).not.toContain("latestOrigin.soldOut !== true");
  });

  it("B-4 🔴 대시보드(compute-readiness)도 같은 술어를 쓴다", () => {
    expect(READINESS).toContain("selectCostEligibleOriginObservation(originHistory)?.priceKrw ?? null");
    expect(READINESS).not.toContain("const costPriceKrw = originHistory[0]?.priceKrw");
  });

  it("B-5 🟢 술어의 owner 는 price-observations 하나다 — 규칙을 복제하지 않는다", () => {
    expect(OBS).toContain("export function selectCostEligibleOriginObservation");
    // 술어 본문에 soldOut 검사가 «있다»
    const start = OBS.indexOf("export function selectCostEligibleOriginObservation");
    const body = OBS.slice(start, OBS.indexOf("\n}", start));
    expect(body).toContain("soldOut !== true");
    // 🔴 그리고 find/filter 가 아니다(A-5 를 소스에서도 잠근다)
    expect(body).not.toContain(".find(");
    expect(body).not.toContain(".filter(");
  });
});

describe("COST-ELIG-C 모순 금지 — costSource 와 costPriceKrw 가 같은 관측에서 온다", () => {
  /** 운영 :794-825 의 구성을 그 술어로 재현한다(술어는 운영 함수를 «직접» 부른다). */
  const resolve = (history: Row[], canonical: { amount: number; currency: string; validity: string }) => {
    const eligible = selectCostEligibleOriginObservation(history);
    const costPriceKrw = eligible?.priceKrw ?? null;
    let costSource = "STATIC_SNAPSHOT";
    let amount = canonical.amount;
    let currency = canonical.currency;
    if (eligible && eligible.priceKrw != null) {
      costSource = "LATEST_PRICE";
      amount = eligible.priceKrw;
      currency = "KRW";
    }
    const hasResolved = amount > 0 && Boolean(currency);
    const canComputeCost =
      costSource !== "STATIC_SNAPSHOT" ? hasResolved : canonical.validity === "VALID" && hasResolved;
    return { costPriceKrw, costSource, canComputeCost, amount, currency };
  };
  const CANON = { amount: 75, currency: "EUR", validity: "VALID" };

  it("C-1 🔴 costSource 가 STATIC_SNAPSHOT 이면 costPriceKrw 도 null 이다", () => {
    const r = resolve([row(true, 116_628)], CANON);
    expect(r.costSource).toBe("STATIC_SNAPSHOT");
    expect(r.costPriceKrw).toBeNull();
  });

  it("C-2 🟢 그래도 착지원가는 산출된다 — canonicalProduct 가 살아 있다(실측 171/171)", () => {
    const r = resolve([row(true, 116_628)], CANON);
    expect(r.canComputeCost).toBe(true);
    expect(r.amount).toBe(75);
    expect(r.currency).toBe("EUR");
  });

  it("C-3 🔴 품절이 아니면 전과 똑같이 관측이 원가가 된다(대조군 불변)", () => {
    const r = resolve([row(false, 116_628)], CANON);
    expect(r.costSource).toBe("LATEST_PRICE");
    expect(r.costPriceKrw).toBe(116_628);
    expect(r.amount).toBe(116_628);
    expect(r.currency).toBe("KRW");
  });

  it("C-4 🔴 soldOut null 도 전과 똑같다 — D1 의 ① 이 그 모양이다", () => {
    const r = resolve([row(null, 407_617_184)], CANON);
    expect(r.costSource).toBe("LATEST_PRICE");
    expect(r.costPriceKrw).toBe(407_617_184);
  });
});

describe("COST-ELIG-D 다른 축은 건드리지 않는다", () => {
  it("D-1 🟢 가격추세는 originHistory 를 그대로 쓴다 — 품절 이력도 봐야 하는 다른 축이다", () => {
    expect(MI).toContain("computePriceChange(originHistory)");
    expect(MI).toContain("computePriceTrend(originHistory, 7)");
    expect(MI).toContain("computePriceTrend(originHistory, 30)");
  });

  it("D-2 🔴 selectCostBasisOriginObservations 의 라벨 규칙은 불변이다", () => {
    const start = OBS.indexOf("export function selectCostBasisOriginObservations");
    const body = OBS.slice(start, OBS.indexOf("\n}", start));
    expect(body).toContain("ORIGIN_FX_SOURCE_LABEL");
    expect(body).toContain("KR_MARKET_SOURCE_LABEL");
    // 🔴 그 함수에 soldOut 을 섞지 않는다 — 두 규칙은 다른 축이다
    expect(body).not.toContain("soldOut");
  });

  it("D-3 🔴 원가 승격 규칙(soldOut !== true)을 완화하지 않았다 — 술어가 그 문자열을 들고 있다", () => {
    expect(OBS).toContain("head.soldOut !== true");
  });
});

describe("COST-ELIG-E 명칭 — 보존 대상 사용자 파일과 혼동하지 않는다", () => {
  /**
   * 🔴🔴 **CPO 지시 §4(2026-12-08)** — 「공통 원가 판정 수정」과 **D7 사용자 미커밋
   * quarantine 파일 5개** 는 서로 다른 대상이다. 이 수정이 그 사용자 파일을 수정하거나
   * 대체하는 것으로 **해석되어서는 안 된다.**
   *
   * 🔴 1차 구현에서 내가 이 계약 파일을 `d7-sold-out-cost-eligibility.test.ts` 로 지었고
   *    커밋도 `fix(D7)` 로 적었다 — **정확히 그 혼동을 유발하는 이름** 이었다.
   *    🟢 파일명을 `cost-eligibility-01-sold-out` 으로 옮기고 이 계약으로 잠근다.
   */
  it("E-1 🔴 이 계약과 술어는 보존 파일의 어휘를 제목·식별자로 쓰지 않는다", () => {
    /**
     * 🔴 단언 문자열이 검사 대상에 들어가면 **동어반복** 이 된다 — 그 글자를
     *    여기 그대로 적으면 이 파일 자신이 걸린다(1차 구현에서 실제로 걸렸다).
     *    🟢 그래서 조립한다. 🔴 그리고 이 조립식을 쉘/perl 로 편집하지 않는다 —
     *       `${...}` 가 그쪽 변수로 보간돼 조용히 빈 문자열이 된다(실제로 났다).
     */
    const tag = "D" + "7";
    const self = stripComments(readFileSync(__filename, "utf8"));
    expect(self).not.toContain('describe("' + tag);
    expect(self).not.toContain('it("' + tag);
    expect(OBS).not.toContain(tag);
    expect(MI).not.toContain(tag);
    expect(READINESS).not.toContain(tag);
  });

  it("E-2 🔴 술어가 사용자 보존 파일을 참조하지 않는다", () => {
    // 그 파일들은 crawler 의 description-evidence 계열이고 원가 축과 무관하다
    expect(OBS).not.toContain("product-name-description-evidence");
    expect(OBS).not.toContain("extractLabeledProductCodes");
    expect(READINESS).not.toContain("product-name-description-evidence");
  });
});
