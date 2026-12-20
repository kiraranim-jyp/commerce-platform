// @vitest-environment jsdom
/**
 * 🔵 E-1·E-3 후속 — 원가 검토 머리 문구와 후보 줄의 «데이터 시점» 을 맞춘다(2026-12-20 운영 화면).
 * 머리: 「저장된 수집 기록 기준 · 현재 가격·재고를 다시 확인한 값이 아닙니다」
 * 후보 줄: 「재고 근거(이번 분석에서 확인 …)」 ⟹ 한 화면에서 서로 모순됐다.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { OverseasCostReviewView } from "../OverseasCostReviewView";
import type { SourcingCostResult } from "@/app/api/price-history/_lib/overseas-sourcing-cost";

const base = {
  observedAt: "2026-12-20T01:44:00.000Z",
  origin: null,
  options: [],
  referenceOptions: [],
  excluded: [],
  lowestLandedCost: null,
  savingKrwVsOrigin: null,
  originSizes: null,
} as unknown as SourcingCostResult;
const ev = (origin: "THIS_ANALYSIS" | "SAVED") => ({
  "https://a.test/p": { origin, productState: "IN_STOCK", outcome: "OK", observedAt: "2026-12-20T01:44:10.000Z", variants: [] },
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // @ts-expect-error — act() 환경 플래그
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
const scope = async (s: SourcingCostResult) => {
  await act(async () => root.render(createElement(OverseasCostReviewView, { review: s })));
  return container.querySelector('[data-testid="cost-review-scope"]')!.textContent ?? "";
};

describe("원가 검토 시점 문구", () => {
  it("T-1 🟢 이번 분석에서 재고를 확인했으면 「재고를 다시 확인하지 않았다」고 말하지 않는다", async () => {
    const t = await scope({ ...base, stockEvidence: ev("THIS_ANALYSIS") } as unknown as SourcingCostResult);
    expect(t).not.toContain("현재 가격·재고를 다시 확인한 값이 아닙니다");
    expect(t).toContain("재고는 후보마다 확인 시점을 따로 적습니다");
    expect(t).toContain("현재 가격을 다시 확인한 값이 아닙니다");
    expect(t).toContain("더해 판매중");
  });
  it("T-2 🟢 저장 근거뿐이면 기존 문구 그대로다", async () => {
    const t = await scope({ ...base, stockEvidence: ev("SAVED") } as unknown as SourcingCostResult);
    expect(t).toContain("저장된 수집 기록 기준");
    expect(t).toContain("현재 가격·재고를 다시 확인한 값이 아닙니다");
    expect(t).toContain("더해 판매중");
  });
});
