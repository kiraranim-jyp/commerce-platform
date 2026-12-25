/** @vitest-environment jsdom */
/**
 * 🔵 MI-QUALITY-STEP4-B (CPO 승인 2026-12-25) — 원가 미확정 사유를 «전부» 말한다(표시 전용).
 *
 * Production 실측(STEP 1): 원본 가격이 미검증이면서 30일을 넘은 108건(그중 17건은 품절이기도 함)이 「미검증」 한 줄로만 보였다.
 * 그리고 원본 가격 근거가 아예 없는 13건은 사유 줄이 하나도 없었다.
 * 🔴 판정·권장가·마진은 `costUnresolvedReason` 하나만 읽는다 — 이 변경은 그 값을 바꾸지 않는다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { MarketPriceComparison } from "../MarketPriceComparison";
import {
  COST_SOURCE_MISSING_NOTE,
  COST_SOURCE_SOLD_OUT_NOTE,
  COST_SOURCE_STALE_NOTE,
  COST_SOURCE_UNVERIFIED_NOTE,
} from "../mi-same-candidates";
import { listCostUnresolvedFacts } from "../../../api/price-history/_lib/price-observations";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse("2026-12-25T00:00:00Z");
const DAY = 86_400_000;
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const rec = (o: { label?: string | null; daysAgo: number; soldOut?: boolean | null }) => ({
  sourceLabel: o.label === undefined ? "KR_MARKET" : o.label,
  checkedAt: at(o.daysAgo),
  soldOut: o.soldOut === undefined ? false : o.soldOut,
});

describe("STEP4-B — 사실 목록(순수 함수)", () => {
  it("F-1 미검증 + 30일 초과 → 대표 사유 다음에 STALE 도 선다", () => {
    expect(
      listCostUnresolvedFacts({ primary: "SOURCE_PRICE_NOT_VERIFIED", costResolved: false, originRecords: [rec({ daysAgo: 45 })], staticStale: false, now: NOW }),
    ).toEqual(["SOURCE_PRICE_NOT_VERIFIED", "SOURCE_PRICE_STALE"]);
  });

  it("F-2 미검증 + 최신 확인 품절 → SOLD_OUT 도 선다", () => {
    expect(
      listCostUnresolvedFacts({ primary: "SOURCE_PRICE_NOT_VERIFIED", costResolved: false, originRecords: [rec({ daysAgo: 3, soldOut: true })], staticStale: false, now: NOW }),
    ).toEqual(["SOURCE_PRICE_NOT_VERIFIED", "SOURCE_SOLD_OUT"]);
  });

  it("F-3 30일 경계 — 30일째는 현재, 31일째부터 STALE", () => {
    const f = (d: number) =>
      listCostUnresolvedFacts({ primary: "SOURCE_PRICE_NOT_VERIFIED", costResolved: false, originRecords: [rec({ daysAgo: d })], staticStale: false, now: NOW });
    expect(f(30)).toEqual(["SOURCE_PRICE_NOT_VERIFIED"]);
    expect(f(31)).toEqual(["SOURCE_PRICE_NOT_VERIFIED", "SOURCE_PRICE_STALE"]);
  });

  it("N-1 재고 null(UNKNOWN)은 품절이 아니다", () => {
    expect(
      listCostUnresolvedFacts({ primary: "SOURCE_PRICE_NOT_VERIFIED", costResolved: false, originRecords: [rec({ daysAgo: 3, soldOut: null })], staticStale: false, now: NOW }),
    ).toEqual(["SOURCE_PRICE_NOT_VERIFIED"]);
  });

  it("N-2 다른 시장 확인 행(MARKET_PROBE)의 품절은 원본 재고 사실이 아니다", () => {
    expect(
      listCostUnresolvedFacts({
        primary: "SOURCE_PRICE_NOT_VERIFIED",
        costResolved: false,
        originRecords: [rec({ daysAgo: 3 }), rec({ label: "MARKET_PROBE", daysAgo: 3, soldOut: true })],
        staticStale: false,
        now: NOW,
      }),
    ).toEqual(["SOURCE_PRICE_NOT_VERIFIED"]);
  });

  it("N-3 품절은 «최신» 확인만 본다 — 예전 품절은 사실이 아니다", () => {
    expect(
      listCostUnresolvedFacts({
        primary: "SOURCE_PRICE_NOT_VERIFIED",
        costResolved: false,
        originRecords: [rec({ daysAgo: 3 }), rec({ daysAgo: 10, soldOut: true })],
        staticStale: false,
        now: NOW,
      }),
    ).toEqual(["SOURCE_PRICE_NOT_VERIFIED"]);
  });

  it("N-4 원가가 확정됐으면 빈 목록 · 대표 사유는 중복으로 다시 넣지 않는다", () => {
    expect(listCostUnresolvedFacts({ primary: null, costResolved: true, originRecords: [rec({ daysAgo: 3 })], staticStale: false, now: NOW })).toEqual([]);
    expect(
      listCostUnresolvedFacts({ primary: "SOURCE_PRICE_STALE", costResolved: false, originRecords: [rec({ label: "ORIGIN_FX", daysAgo: 45 })], staticStale: false, now: NOW }),
    ).toEqual(["SOURCE_PRICE_STALE"]);
  });

  it("F-4 사유 없이 미확정(관측 없음 · 저장가 무효) → MISSING", () => {
    expect(listCostUnresolvedFacts({ primary: null, costResolved: false, originRecords: [], staticStale: false, now: NOW })).toEqual([
      "SOURCE_PRICE_MISSING",
    ]);
  });
});

function mount(props: Record<string, unknown>) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(createElement(MarketPriceComparison, { rows: [], snapshotId: "s", ...props } as never));
  });
  return {
    text: host.textContent ?? "",
    has: (id: string) => host.querySelector(`[data-testid="${id}"]`) != null,
    cleanup: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("STEP4-B — 화면(마운트 DOM)", () => {
  it("D-1 미검증 + 30일 초과 + 품절 → 세 사실이 모두 선다(대표 사유 줄은 한 번)", () => {
    const m = mount({
      costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED",
      costUnresolvedFacts: ["SOURCE_PRICE_NOT_VERIFIED", "SOURCE_SOLD_OUT", "SOURCE_PRICE_STALE"],
    });
    expect(m.text.split(COST_SOURCE_UNVERIFIED_NOTE).length - 1).toBe(1);
    expect(m.text).toContain(COST_SOURCE_SOLD_OUT_NOTE);
    expect(m.text).toContain(COST_SOURCE_STALE_NOTE);
    m.cleanup();
  });

  it("D-2 근거 없음 → MISSING 문장이 선다(전에는 사유 줄이 없었다)", () => {
    const m = mount({ costUnresolvedReason: null, costUnresolvedFacts: ["SOURCE_PRICE_MISSING"] });
    expect(m.has("market-cost-fact-SOURCE_PRICE_MISSING")).toBe(true);
    expect(m.text).toContain(COST_SOURCE_MISSING_NOTE);
    m.cleanup();
  });

  it("D-3 구버전 응답(facts 없음)은 기존 화면 그대로", () => {
    const m = mount({ costUnresolvedReason: "SOURCE_PRICE_NOT_VERIFIED" });
    expect(m.text).toContain(COST_SOURCE_UNVERIFIED_NOTE);
    expect(m.text).not.toContain(COST_SOURCE_STALE_NOTE);
    m.cleanup();
  });

  it("D-4 표시 전용 — 권장가를 막는 술어는 대표 사유 하나만 읽는다", () => {
    const ws = readFileSync(join(__dirname, "..", "..", "CommerceWorkspace.tsx"), "utf8");
    expect(ws).toContain("const costUnresolvedForRecommendation = marketComparison?.costUnresolvedReason != null;");
    expect(ws).not.toMatch(/costUnresolvedFacts[^\n]*!= null/);
  });
});
