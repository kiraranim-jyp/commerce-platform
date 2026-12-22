/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  sellerSurfaceElement,
  firstScreenText,
  wholeText,
  SNAPSHOT_ID,
} from "./seller-surface-composition";
import { productionData } from "./product-tab-composition";
import type { PriceHistoryResponse } from "../DomesticPriceIntelligencePanel";
import { computeReferenceProfitability } from "@commerce/pricing";
import {
  summarizeCandidateOverseasPrices,
  type CandidateOverseasPriceRecord,
} from "../../../api/price-history/_lib/candidate-market";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 REFERENCE-PRICE-PROFITABILITY-**PRODUCTION-WIRING-1** — 끊긴 경계 특정
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * CPO 판정 — **Production UI FAIL**(2026-11-09 · CEO 스크린샷). 화면에
 * 「KRW 88,000 · 확인 1곳」은 뜨는데 **신규 「참고가격 기준 예상 수익성」 상자가 없다.**
 *
 * 🔴 **이 파일은 조사 전용이다** — 운영 코드 **변경 0**. 끊긴 **한 곳** 만 증명한다.
 *
 * ── 🔴🔴 결론(아래 네 단언이 증명한다) ─────────────────────────────────────────
 * ```
 * 끊긴 경계 = **입력이 서로 다른 두 통로였다.**
 *   화면의 ₩88,000  ← POST `/check` 응답(`domesticReference`) «또는» 저장분(`savedCandidateRows`)
 *   신규 축의 입력   ← `domesticTransientRecords`(= `geminiEvidence` 루프 산출)
 * 그런데 패널이 읽는 `data` 는 **GET** 응답이고, GET 은 `geminiEvidence` 를 **null 로**
 * 부른다(`[snapshotId]/route.ts:31` · B3-04 격리 원칙) ⟹ 그 배열이 **항상 비어 있다**
 * ⟹ `byCurrency.KRW` 가 **undefined** ⟹ `marginPercent === null` ⟹ **영역을 그리지 않는다.**
 * ⟹ 🔴 **「계산됐는데 화면에서 사라진다」가 아니라 «계산 단계부터 null» 이다.**
 * ```
 * 🔴 그래서 배선(prop·deps·Workspace)은 **전부 정상** 이다 — 그 축을 **빈 입력** 에 꽂았다.
 *    내 완료 보고가 그것을 못 본 이유는 계약이 **서버 산출을 손으로 넣어** 렌더를 쟀기
 *    때문이다(= 「값이 오면 그린다」까지만 증명했고 **「값이 오는가」를 안 쟀다**).
 */

const REPO = join(__dirname, "../../../../../../..");
const strip = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
const MI = strip(readFileSync(join(REPO, "apps/admin/src/app/api/price-history/_lib/market-intelligence.ts"), "utf8"));
const GET_ROUTE = strip(
  readFileSync(join(REPO, "apps/admin/src/app/api/price-history/[snapshotId]/route.ts"), "utf8"),
);
const PANEL = strip(
  readFileSync(join(REPO, "apps/admin/src/app/pipeline/commerce/DomesticPriceIntelligencePanel.tsx"), "utf8"),
);

let container: HTMLDivElement;
let root: Root;

function stubFetch(data: PriceHistoryResponse): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: unknown) => {
      const url = String(input);
      if (url === `/api/price-history/${SNAPSHOT_ID}`) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
      }
      if (url.startsWith("/api/domestic-price-sources/links")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, links: [] }) });
      }
      if (url.includes("/alerts")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, alerts: [] }) });
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    }),
  );
}

beforeEach(() => {
  // @ts-expect-error — act() 안의 업데이트를 동기 처리하게 하는 전역 플래그.
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount(data: PriceHistoryResponse, autoCheckResult?: unknown): Promise<void> {
  stubFetch(data);
  await act(async () => {
    root.render(sellerSurfaceElement({ marketDone: true, autoCheckResult }));
  });
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

/**
 * 🟢 **자동 1회차 응답 모양** — CEO 화면의 「국내 참고가격 KRW 88,000 · 확인 1곳」이
 *    오는 **유일한 통로** 다. 🔴 GET 응답에는 이 칸이 **없다**.
 */
function autoCheckWithDomesticReference(): unknown {
  return {
    domesticReference: {
      count: 1,
      byCurrency: { KRW: { count: 1, lowestAmount: 88_000 } },
      byMarket: { KR: 1 },
      byPriceTier: { COMPARISON: 1 },
      unverifiedCount: 0,
      observedDifferenceCount: 0,
    },
    domesticShop: { domesticListingEvidence: [DONOKIDS_SAVED_ROW] },
  };
}

/**
 * 🟢 **DB 실측 그대로다**(`candidate_reviews` · 2026-11-09):
 * ```
 * donokids.com · KRW 88,000 · market KR · source DOMESTIC_LISTING
 * system_verdict **PRESUMED_SAME** · match_truth **TEXT_CONFIRMED** · price_tier **COMPARISON**
 * price_status VERIFIED_CURRENT · blockers [BRAND_UNCONFIRMED] · human_verdict **null**
 * ```
 * 🔴 **사람이 확인한 적이 없는 후보다** — human SAME 23건은 **다른 후보들** 에 있다.
 */
const DONOKIDS_SAVED_ROW = {
  domain: "donokids.com",
  title: "허그 헤어리 몬스터 티셔츠",
  discoveredUrl: "https://donokids.com/product/hug-hairy-monster",
  source: "DOMESTIC_LISTING" as const,
  market: "KR",
  priceAmount: 88_000,
  priceCurrency: "KRW",
  priceStatus: "VERIFIED_CURRENT",
  crossSellerVerdict: "PRESUMED_SAME",
  matchTruth: "TEXT_CONFIRMED",
  priceTier: "COMPARISON",
  crossSellerBlockers: ["BRAND_UNCONFIRMED"],
};

/** 🔴 GET 응답 모양 그대로 — 🔴 `referenceProfitability` 를 **넣지 않는다**(운영 GET 이 그렇다). */
function ceoScreenData(): PriceHistoryResponse {
  return {
    ...productionData(),
    savedCandidateRows: [DONOKIDS_SAVED_ROW],
  } as PriceHistoryResponse;
}

describe("W1. 🔴 서버 — 신규 축의 입력이 GET 에서 «구조적으로» 비어 있다", () => {
  it("W1-1 GET 라우트는 `geminiEvidence` 를 **null 로** 부른다", () => {
    expect(GET_ROUTE).toContain("computeMarketIntelligence(snapshotId, auth.user.workspaceId, null, {");
    expect(GET_ROUTE).toContain("restoreSavedCandidates: true");
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **MI-SOURCING-MARKET-PRICE-INTEGRATION 이 이 단절을 닫았다**(CPO 승인 2026-11-10)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 이 케이스는 원래 **결함을 기록** 하고 있었다 — 「저장분은 그 배열에 들어가지
   *    않는다(B3-04 격리) ⟹ 복원해도 안 채워진다」. 그것이 **CEO 화면에서 상자가
   *    사라진 원인** 이었다.
   * 🟢 이제 GET 도 저장분을 **집계 입력으로** 쓴다 ⟹ 그 격리는 **의도적으로 열렸다**.
   *
   * 🔴 **약화가 아니다 — 이 케이스가 지키던 «단일 owner» 는 그대로 강화된다**:
   *    ⒜ `domesticTransientRecords.push(` 는 **여전히 한 곳** 뿐이다(사본 금지)
   *    ⒝ 그 push 는 **여전히 루프 안** 이다(루프 밖에서 채우면 추적이 끊긴다)
   *    ⒞ 🟢 **새로** — 그 루프의 입력이 POST/GET 에서 각각 하나임을 단언한다
   */
  it("W1-2 국내 transient 배열은 **한 곳에서만** 채워지고 그 입력이 GET 에서도 선다", () => {
    const loop = MI.indexOf("for (const e of aggregationEvidence)");
    const push = MI.indexOf("domesticTransientRecords.push(");
    expect(loop, "🔴 루프가 없으면 이 추적이 성립하지 않는다").toBeGreaterThan(0);
    expect(push, "🔴 push 가 루프 «뒤» 에 하나뿐이어야 이 결론이 성립한다").toBeGreaterThan(loop);
    expect(MI.split("domesticTransientRecords.push(").length - 1).toBe(1);
    /** 🟢 **단절이 닫혔다** — GET 가지가 저장분을 집계 입력으로 만든다. */
    const decl = MI.slice(MI.indexOf("const aggregationEvidence"), loop);
    expect(
      decl,
      "🔴 GET 복원분이 집계 입력에서 빠졌다 — 재진입에서 국내 참고가격이 다시 사라진다",
    ).toContain("savedCandidateRowsToEvidence(savedCandidateRows)");
    /** 🔴 그러나 POST 가지는 **여전히 geminiEvidence 만** 쓴다(중복 집계 금지). */
    expect(decl.split("savedCandidateRowsToEvidence")[0]).not.toContain("savedCandidateRows");
  });

  it("W1-3 🔴🔴 그 결과 — **계산 단계부터 `null`** 이다(화면에서 사라지는 것이 아니다)", () => {
    /** 🟢 GET 모양 = 빈 배열(= `geminiEvidence ?? []`). 운영 집계기를 그대로 부른다. */
    const getShape = summarizeCandidateOverseasPrices([]);
    expect(getShape.byCurrency.KRW, "🔴 GET 에서는 KRW 칸이 아예 없다").toBeUndefined();
    const onGet = computeReferenceProfitability({
      referencePriceKrw: getShape.byCurrency.KRW?.lowestAmount ?? null,
      landedCostKrw: 67_290,
      targetMarginPercent: 30,
      sellerCount: getShape.byCurrency.KRW?.count ?? 0,
      excludedUnverified: getShape.unverifiedCount,
      excludedObservedDifference: getShape.observedDifferenceCount,
    });
    expect(onGet.marginPercent, "🔴 이것이 CEO 화면에서 상자가 없는 이유다").toBeNull();
    expect(onGet.sellerCount).toBe(0);

    /** 🟢 **같은 코드** 에 POST 모양(그 후보)을 주면 **계산된다** — 로직은 정상이다. */
    const postShape = summarizeCandidateOverseasPrices([
      {
        domain: "donokids.com",
        market: "KR",
        currency: "KRW",
        amount: 88_000,
        priceTier: "COMPARISON",
        priceStatus: "VERIFIED_CURRENT",
        blockers: ["BRAND_UNCONFIRMED"],
      },
    ] as unknown as CandidateOverseasPriceRecord[]);
    const onPost = computeReferenceProfitability({
      referencePriceKrw: postShape.byCurrency.KRW?.lowestAmount ?? null,
      landedCostKrw: 67_290,
      targetMarginPercent: 30,
      sellerCount: postShape.byCurrency.KRW?.count ?? 0,
      excludedUnverified: postShape.unverifiedCount,
      excludedObservedDifference: postShape.observedDifferenceCount,
    });
    expect(onPost.marginPercent, "🟢 입력만 주면 같은 코드가 비율을 낸다").toBe(23.5);
  });
});

describe("W2. 🔴 화면 — CEO 스크린샷을 «그대로» 재현한다", () => {
  it("W2-1 🔴🔴 **CEO 화면 그대로** — 「국내 참고가격 KRW 88,000」 은 뜨고 수익성 상자는 없다", async () => {
    await mount(ceoScreenData(), autoCheckWithDomesticReference());
    const first = firstScreenText(container);
    /** 🟢 CEO 스크린샷의 그 블록이 **1차에** 선다 — 통로는 POST 응답이다. */
    expect(first).toContain("국내 참고가격");
    expect(first).toContain("88,000");
    expect(
      container.querySelector('[data-testid="reference-profitability"]'),
      "🔴🔴 이 null 이 CEO 가 본 그 상태다 — 재현됐다",
    ).toBeNull();
  });

  it("W2-1b 🔴 **저장분(GET)만으로는 그 블록 자체가 서지 않는다** — 통로가 POST 임을 가른다", async () => {
    await mount(ceoScreenData());
    const text = wholeText(container);
    /** 🟢 금액은 후보 카드 안에 있다(접힘) — 그러나 「국내 참고가격」 집계 블록은 **없다**. */
    expect(text).toContain("88,000");
    expect(
      text,
      "🔴 이 차이가 「화면의 88,000 과 신규 축의 입력이 다른 통로」의 직접 증거다",
    ).not.toContain("국내 참고가격");
  });

  it("W2-2 🟢 그 상태에서 기존 판정 경로는 **막힌 채 남는다**(승인한 정책과 일치)", async () => {
    await mount(ceoScreenData(), autoCheckWithDomesticReference());
    const text = wholeText(container);
    /** 🔴 EXACT 가 아니므로 기존 수익성은 「확인 불가」로 남는다 — 이것은 **의도** 다. */
    expect(text).toContain("수익성");
  });

  /**
   * 🔵🔵 MI-CONSISTENCY-03 ③(CPO 2026-12-22) — **다시 뒤집혔다: 재진입(POST 없음)이면 GET 값을 그린다.**
   * 🔴 아래 주석의 「GET 은 항상 null」 전제가 틀렸다 — GET 이 저장 후보로 같은 집계를 돌려 값이
   *    실제로 온다(Production 실측 marginPercent 40.9). 무시하면 재진입 화면에 「수익성 판단 불가」와
   *    「목표마진 달성 가능」이 함께 섰다. 🟢 소유권은 여전히 하나다 — POST 를 받았으면 POST(W4-3).
   */
  it("W2-3 🟢 **재진입(POST 없음) — GET 에 저장된 수익성이 있으면 그린다**", async () => {
    /**
     * 🔵🔵 **조사 시점에는 이 단언이 `not.toBeNull()` 이었다.** 그때 화면은 GET 사본을
     *    읽었고, 그래서 「값만 오면 그린다(배선 정상)」를 증명하는 데 쓰였다.
     * 🔴 CPO 승인 A + 지시 ③(소유권 혼합 금지)로 출처를 **POST 로 옮겼다** ⟹ 이제
     *    GET 에 값이 있어도 **그리지 않는 것이 맞다.** 뜻을 바꾼 것이 아니라 **방향 전환** 이다.
     * 🟢 그리고 그 전환이 지키는 것 — 재진입에서 **POST 값이 GET 의 null 로 덮이지 않는다**.
     */
    await mount({
      ...ceoScreenData(),
      referenceProfitability: {
        basis: "REFERENCE_PRICE",
        marginPercent: 23.5,
        meetsTargetMargin: false,
        targetMarginPercent: 30,
        sellerCount: 1,
        excludedCount: 0,
        excludedUnverified: 0,
        excludedObservedDifference: 0,
        referencePriceKrw: 88_000,
      },
    });
    expect(
      container.querySelector('[data-testid="reference-profitability"]'),
      "🔴 재진입에서 저장된 수익성이 안 보이면 「판단 불가」 문구가 위 결론과 모순된다",
    ).not.toBeNull();
  });
});

describe("W4. 🔴🔴 **내 1차 결론을 정정한다** — POST 에서는 «계산된다», 응답에서 버려진다", () => {
  const POST_ROUTE = strip(
    readFileSync(join(REPO, "apps/admin/src/app/api/price-history/check/route.ts"), "utf8"),
  );

  it("W4-1 POST 는 transient 후보를 MI 에 **넣는다**(국내 목록 포함)", () => {
    expect(POST_ROUTE).toContain("...(domesticShop.domesticListingEvidence ?? [])");
    expect(POST_ROUTE).toContain("intelligence = await computeMarketIntelligence(");
    /** 🟢 그 인자가 `transientEvidence` 다 ⟹ `domesticTransientRecords` 가 **채워진다**. */
    expect(POST_ROUTE).toContain("      transientEvidence,");
  });

  it("W4-2 🟢🟢 **[RPP-POST-WIRING-1 에서 뒤집혔다]** 응답이 그 칸을 내보낸다", () => {
    /** 🟢 같은 `intelligence` 의 **형제 칸 둘** 과 나란히 선다(WU-056 선례 그대로). */
    expect(POST_ROUTE).toContain("overseasReference: intelligence?.candidateOverseasPrice ?? null");
    expect(POST_ROUTE).toContain("domesticReference: intelligence?.candidateDomesticPrice ?? null");
    /**
     * 🔵🔵 **이 단언은 전에 `not.toContain` 이었고 CPO 승인 A 로 «뒤집혔다».**
     *    그 뒤집힘 자체가 수정의 증거다(이 리포의 쿠팡 고시 선례와 같은 모양).
     */
    expect(POST_ROUTE).toContain("referenceProfitability: intelligence?.referenceProfitability ?? null");
  });

  it("W4-3 🟢 패널이 **POST 에서** 그 값을 받는다 — GET 사본을 읽지 않는다", () => {
    expect(PANEL).toContain("setDomesticReference(j.domesticReference ?? null)");
    /** 🟢 자동 1회차 경로. */
    expect(PANEL).toContain("setReferenceProfitability(j.referenceProfitability ?? null)");
    /**
     * 🔴🔴 **CPO 지시 ③ — 소유권을 섞지 않는다.** 그 값을 `data`(GET)에서 읽으면
     *    재진입에서 **POST 값이 GET 의 null 로 조용히 덮일** 수 있다.
     */
    /** 🔵 MI-CONSISTENCY-03 — POST 를 받았으면 POST 값(그 null 포함), 아니면 GET 값. `??` 로 섞지 않는다. */
    expect(PANEL.replace(/\s+/g, " ")).toContain(
      "referenceProfitability !== undefined ? referenceProfitability : (data?.referenceProfitability ?? null)",
    );
    expect(PANEL).not.toContain("referenceProfitability ?? data?.referenceProfitability");
  });

  it("W4-4 🔴 **「🔄 다시 분석」 경로에도 같은 줄이 있다**(빠뜨리면 옛 값이 남는다)", () => {
    /**
     * 🔴 그 경로는 `j` 가 아니라 `json` 을 쓴다 — 자동 1회차 effect 와 **다른 자리** 다.
     *    여기를 빼먹으면 참고가격은 갱신되는데 **수익성만 옛 값** 으로 남는다.
     */
    expect(PANEL).toContain("setDomesticReference(json.domesticReference ?? null)");
    expect(PANEL).toContain(".referenceProfitability ?? null,");
    const recheck = PANEL.indexOf("setDomesticReference(json.domesticReference");
    expect(
      PANEL.slice(recheck, recheck + 600),
      "🔴 다시 분석 핸들러 안에 그 set 이 없으면 두 숫자가 갈린다",
    ).toContain("setReferenceProfitability(");
  });

  it("W4-4b 🔴 **deps 에도 있다** — 🔴 이 축은 «소스로만» 잡힌다(변이 N5 가 통과했다)", () => {
    /**
     * 🔴🔴 **변이 N5(deps 한 줄 제거)가 행동 계약 28건을 «전부» 통과했다.**
     *    POST state 가 바뀌는 그 렌더에서 **다른 deps 도 같이 바뀌어** memo 가 어차피
     *    다시 계산되기 때문이다 ⟹ 하니스로는 그 누락을 **구조적으로 볼 수 없다.**
     * 🔴 그런데 운영에서는 두 값이 **따로 도착할 수 있다** — 그때 이 줄이 없으면
     *    참고가격만 갱신되고 수익성이 **옛 값으로 멈춘다.**
     * 🟢 그래서 **소스 앵커로** 문다(이 리포가 「다섯 번 밟았다」고 적어 둔 그 함정).
     */
    /**
     * 🔴 이 저장소의 소스는 **CRLF** 다 — 앵커에 `\n` 을 박으면 단독 실행에서는 통과하고
     *    **전수 실행에서만** 갈린다(실제로 났다). 🟢 그래서 `\r` 을 걷고 본다.
     */
    const NORM = PANEL.split(String.fromCharCode(13)).join("");
    /** 🔵 MI-CONSISTENCY-03 — memo 의 마지막 칸이 「POST 우선 · 재진입은 GET」 식이 됐다. */
    const memoEnd = NORM.indexOf(
      "referenceProfitability !== undefined ? referenceProfitability : (data?.referenceProfitability ?? null),\n    };\n  }, [",
    );
    expect(memoEnd, "🔴 memo 가 그 값을 싣지 않으면 영역이 설 수 없다").toBeGreaterThan(0);
    const depsStart = NORM.indexOf("  }, [", memoEnd);
    const depsEnd = NORM.indexOf("]);", depsStart);
    expect(depsEnd).toBeGreaterThan(depsStart);
    expect(
      /** 🔴 좌표는 `NORM` 에서 왔다 — 원문에 쓰면 **엉뚱한 구간** 을 본다(실제로 났다). */
      NORM.slice(depsStart, depsEnd),
      "🔴 deps 에 없으면 두 숫자가 갈린 채 멈춘다",
    ).toContain("referenceProfitability,");
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MARGIN-BASIS-SPLIT-01 — **「같은 후보 집합」계약이 «폐기» 됐다**(CPO ⒞ 승인)
   * ══════════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **이것은 앵커 갱신이 아니라 «정책 반전» 이다.** 두 지시가 정면으로 반대다:
   * ```
   * 과거 CPO ④⑤  참고가격과 마진은 **같은 집합** · 참고가격이 뜨면 마진도 **함께** 뜬다
   * 오늘  CPO ⒞   참고가격은 유지 · 마진은 **PRESUMED_SAME 제외** ⟹ **분모가 갈린다**
   *               ⟹ 「참고가격만 뜨고 마진은 근거 부족」인 화면이 **정상** 이다
   * ```
   * 🔴 **CPO 가 ④⑤의 폐기를 명시적으로 승인했다** — CTO 가 임의로 뒤집은 것이 아니다.
   *    사유(CPO 문장): 「국내 참고가격은 시장에 관측된 비교 후보를 보여주는 값이고,
   *    예상 마진은 실제 판매 판단에 쓸 수 있는 신뢰도 있는 근거로 계산해야 한다.
   *    두 값의 목적이 다르므로 분모가 반드시 같을 필요가 없다.」
   * 🔴 실측 근거 — `PRESUMED_SAME ∩ COMPARISON ∩ human DIFFERENT` = **11건**(운영 DB).
   */
  it("W4-5 🟢🟢 **두 집계가 «의도적으로» 갈려 있다**(CPO ⒞ — ④ 대체)", () => {
    /** 🟢 참고가격 축 — 옛 집합 그대로(숫자 불변). */
    expect(MI).toContain("candidateDomesticPrice: domesticCandidatePriceSummary,");
    expect(MI).toContain("summarizeCandidateOverseasPrices(domesticTransientRecords)");
    /** 🔴 마진 축 — **다른 집계** 에서 온다. 같아지면 PRESUMED 가 마진에 되돌아온다. */
    expect(MI).toContain("referencePriceKrw: marginBasisSummary.byCurrency.KRW?.lowestAmount");
    expect(MI).toContain("sellerCount: marginBasisSummary.byCurrency.KRW?.count ?? 0");
    expect(MI).toContain("summarizeCandidateOverseasPrices(marginBasisRecords)");
    /**
     * 🔴🔴 **분리의 «이유» 를 구조로 잠근다** — 이 조건이 사라지면 두 집계가 같아지고
     *    PRESUMED_SAME 가격이 다시 마진 기준가가 된다(음성 대조 M1 이 이것을 본다).
     */
    expect(MI).toContain("isPresumedSameVerdict(e.crossSellerVerdict)");
    /** 🔴 각 집계는 **한 번만** 부른다(두 번 부르면 같은 축 안에서 숫자가 갈린다). */
    expect(MI.split("summarizeCandidateOverseasPrices(domesticTransientRecords)").length - 1).toBe(1);
    expect(MI.split("summarizeCandidateOverseasPrices(marginBasisRecords)").length - 1).toBe(1);
  });

  it("W4-6 🔴 `priceTier` 로 거르지 않는다 — 다른 경로의 COMPARISON 은 보존(CPO ⒞ §5)", () => {
    /**
     * 🔴 `priceTier === "COMPARISON"` 으로 빼면 **PRESUMED 가 아닌 COMPARISON** 까지
     *    같이 죽는다. CPO ⒞ §5 가 금지한 것이고, 구분은 `crossSellerVerdict` 로만 된다.
     * 🔴🔴 **한계를 기록한다** — 현재 운영 데이터에 「PRESUMED 아닌 COMPARISON」은
     *    **0건** 이다(실측: COMPARISON 233행 전수가 PRESUMED_SAME). 그래서 이 보존은
     *    **운영 데이터로 증명되지 않았고** 합성 계약(`margin-basis-split-01`)으로만 잠근다.
     */
    const marginBlock = MI.slice(MI.indexOf("marginBasisRecords.push"));
    expect(marginBlock.slice(0, 200)).not.toContain('priceTier === "COMPARISON"');
  });
});

describe("W5. 🟢🟢 **[A 구현] POST 응답 → state → 컴포넌트 → DOM**(CPO 지시 ⑤)", () => {
  /**
   * 🔴🔴 **옛 완료 기준이 폐기됐다**(MARGIN-BASIS-SPLIT-01 · CPO ⒞ 승인):
   * ```
   * 폐기  「국내 참고가격이 ₩88,000 으로 표시되는 «순간», 같은 화면에 참고가격 기준
   *        예상 마진이 «함께» 표시되어야 한다」(옛 CPO 지시 ⑤)
   * 신규  「참고가격은 기존대로 표시하고, 예상 마진은 **신뢰 가능한 근거가 있을 때만**
   *        표시한다」 ⟹ 🔴 **참고가격만 뜨고 마진이 없는 화면이 «정상» 이다**
   * ```
   * 🟢 그래서 아래 묶음은 **「둘이 같이 뜰 수 있다」는 배선 증명** 으로 남는다 —
   *    서버가 마진을 «냈을 때» 그것이 DOM 까지 가는지를 본다(여섯 자리 통과).
   * 🔴 **「반드시 같이 떠야 한다」로 읽지 않는다.** 마진 근거가 PRESUMED 뿐이면
   *    서버가 `null` 을 내고 그 자리는 비는 것이 설계다(`margin-basis-split-01` E 가 잠근다).
   * 🟢 값을 prop 으로 밀어넣지 않는다 — **POST 응답 모양** 하나만 주고 DOM 에서 읽는다.
   */
  function autoCheckWithBoth(): unknown {
    return {
      ...(autoCheckWithDomesticReference() as Record<string, unknown>),
      /** 🟢 서버가 `computeReferenceProfitability` 로 낸 모양 그대로(88,000 · 원가 67,290). */
      referenceProfitability: {
        basis: "REFERENCE_PRICE",
        marginPercent: 23.5,
        meetsTargetMargin: false,
        targetMarginPercent: 30,
        sellerCount: 1,
        excludedCount: 0,
        excludedUnverified: 0,
        excludedObservedDifference: 0,
        referencePriceKrw: 88_000,
      },
    };
  }

  it("W5-1 🟢🟢 ₩88,000 과 예상 마진이 **같은 화면에** 뜬다(완료 기준)", async () => {
    await mount(ceoScreenData(), autoCheckWithBoth());
    const first = firstScreenText(container);
    expect(first, "🔴 참고가격이 없으면 이 기준 자체가 성립하지 않는다").toContain("국내 참고가격");
    expect(first).toContain("88,000");
    const area = container.querySelector('[data-testid="reference-profitability"]');
    expect(area, "🔴🔴 이것이 CEO FAIL 의 정확한 반대 상태다").not.toBeNull();
    expect(area?.textContent ?? "").toContain("예상 마진 24%");
    expect(area?.textContent ?? "").toContain("근거 1곳");
  });

  it("W5-2 🟢 기존 판매 판단은 **그대로다**(CPO 완료 기준 후반)", async () => {
    const before = await (async () => {
      await mount(ceoScreenData(), autoCheckWithDomesticReference());
      return (
        container.querySelector('[data-testid="seller-decision"]')?.textContent ?? wholeText(container)
      );
    })();
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await mount(ceoScreenData(), autoCheckWithBoth());
    const after =
      container.querySelector('[data-testid="seller-decision"]')?.textContent ?? wholeText(container);
    /** 🔴 신규 축이 판정 문구를 **한 글자도** 바꾸지 않는다(CPO 경계 ①·②). */
    expect(after).toBe(before);
  });

  it("W5-3 🔴 값이 없거나 계산 불가면 **잘못된 마진을 적지 않는다**(CPO 지시 ⑥)", async () => {
    /** ⒜ POST 가 null 을 주는 경우 — 영역 0. */
    await mount(ceoScreenData(), {
      ...(autoCheckWithDomesticReference() as Record<string, unknown>),
      referenceProfitability: null,
    });
    expect(container.querySelector('[data-testid="reference-profitability"]')).toBeNull();

    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    /** ⒝ 비율만 null 인 경우(원가 없음) — 참고가격은 떠도 **영역은 서지 않는다**. */
    await mount(ceoScreenData(), {
      ...(autoCheckWithDomesticReference() as Record<string, unknown>),
      referenceProfitability: {
        basis: "REFERENCE_PRICE",
        marginPercent: null,
        meetsTargetMargin: null,
        targetMarginPercent: 30,
        sellerCount: 1,
        excludedCount: 0,
        excludedUnverified: 0,
        excludedObservedDifference: 0,
        referencePriceKrw: null,
      },
    });
    expect(firstScreenText(container)).toContain("88,000");
    expect(
      container.querySelector('[data-testid="reference-profitability"]'),
      "🔴 「0%」를 만들지 않는다 — 측정불가는 침묵한다",
    ).toBeNull();
  });

  it("W5-4 🔴 **POST 가 없으면 전과 똑같다** — GET 만으로는 서지 않는다(수명 동일)", async () => {
    await mount(ceoScreenData());
    expect(
      container.querySelector('[data-testid="reference-profitability"]'),
      "🟢 참고가격 블록도 같이 없다 ⟹ 둘이 «항상 같이» 있거나 없다(모순 0)",
    ).toBeNull();
    expect(wholeText(container)).not.toContain("국내 참고가격");
  });
});

describe("W3. 🔴 두 통로가 다르다 — 그것이 경계다", () => {
  it("W3-1 화면의 참고가격 owner 는 **POST 응답/저장분** 이다", () => {
    /** 🔴 `domesticReference` 는 `autoCheckResult`(POST)에서 **따로** set 된다. */
    expect(PANEL).toContain("setDomesticReference(j.domesticReference ?? null)");
    /** 🔴 저장분도 **표시 전용 칸** 으로 들어온다. */
    expect(PANEL).toContain("const saved = data?.savedCandidateRows ?? null;");
  });

  it("W3-2 🟢🟢 **[A 로 뒤집혔다] 두 통로가 «하나» 가 됐다** — 둘 다 POST 응답이다", () => {
    /**
     * 🔵🔵 **조사 시점 단언은 `data?.referenceProfitability` 였다** — 그것이 경계였고
     *    화면에 뜬 ₩88,000(POST)과 신규 축(GET)의 **입력이 달랐다.**
     * 🟢 A 가 그 둘을 **같은 응답** 으로 합쳤다 ⟹ 같이 뜨거나 같이 없다.
     */
    expect(PANEL).toContain("setDomesticReference(j.domesticReference ?? null)");
    expect(PANEL).toContain("setReferenceProfitability(j.referenceProfitability ?? null)");
    /** 🔴 그리고 그 둘이 **나란히** 설정된다(한쪽만 갱신되는 자리가 없다). */
    const at = PANEL.indexOf("setDomesticReference(j.domesticReference");
    expect(
      PANEL.slice(at, at + 400),
      "🔴 떨어져 있으면 다음 사람이 한쪽만 고친다",
    ).toContain("setReferenceProfitability(");
  });
});
