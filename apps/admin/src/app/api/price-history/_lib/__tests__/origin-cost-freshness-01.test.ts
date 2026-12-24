/**
 * 🔵🔵 ORIGIN-COST-FRESHNESS-01(CEO 결정 A · 2026-12-24) — 최신 원본 관측이 30일을 넘으면 현재 원가가 아니다.
 * 🔴 과거 가격으로 대체하지 않는다(스냅샷 정적 가격 포함) · 과거 관측은 참고가격으로만 남는다.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ORIGIN_COST_FRESHNESS_DAYS, resolveOriginCostQuote } from "../price-observations";
import { COST_SOURCE_STALE_NOTE } from "@/app/pipeline/commerce/mi-same-candidates";

const NOW = Date.parse("2026-12-24T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const RATES = { GBP: 1800, EUR: 1430 };
const at = (days: number) => new Date(NOW - days * DAY).toISOString();
const obs = (p: Partial<{ soldOut: boolean | null; checkedAt: string; currency: string; priceAmount: number }> = {}) => ({
  soldOut: false as boolean | null,
  currency: "GBP",
  priceAmount: 40 as number | null,
  priceKrw: 72000 as number | null,
  salePriceKrw: null as number | null,
  exchangeRate: 1800 as number | null,
  checkedAt: at(1),
  ...p,
});
const strip = (src: string) =>
  src
    .split(String.fromCharCode(13)).join("")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");
const MI = strip(readFileSync(path.join(__dirname, "..", "market-intelligence.ts"), "utf8"));
const READINESS = strip(readFileSync(path.join(__dirname, "..", "..", "..", "snapshots", "_lib", "compute-readiness.ts"), "utf8"));
const MPC = strip(readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "MarketPriceComparison.tsx"), "utf8"));

describe("ORIGIN-COST-FRESHNESS-01 ① 원가 함수", () => {
  it("기준은 30일이다(국내 가격 기준과 같다)", () => {
    expect(ORIGIN_COST_FRESHNESS_DAYS).toBe(30);
  });
  it("30일 이내(경계 포함)면 현재 원가다", () => {
    expect(resolveOriginCostQuote([obs({ checkedAt: at(1) })], RATES, NOW).status).toBe("ELIGIBLE");
    const q = resolveOriginCostQuote([obs({ checkedAt: at(30) })], RATES, NOW);
    expect(q.status).toBe("ELIGIBLE");
    expect(q.costKrw).toBe(72000);
  });
  it("30일 초과면 STALE · 원가 없음 · 과거 금액은 참고로 남는다", () => {
    const q = resolveOriginCostQuote([obs({ checkedAt: new Date(NOW - 30 * DAY - 1000).toISOString() })], RATES, NOW);
    expect(q.status).toBe("STALE");
    expect(q.costKrw).toBeNull();
    expect(q.amount).toBe(40);
    expect(q.currency).toBe("GBP");
    expect(q.observation).not.toBeNull();
  });
  it("🔴 최신이 오래됐으면 더 오래된 관측으로 대체하지 않는다(최신 1건 기준)", () => {
    expect(resolveOriginCostQuote([obs({ checkedAt: at(45) }), obs({ checkedAt: at(90) })], RATES, NOW).status).toBe("STALE");
  });
  it("품절이 먼저다 — 오래된 품절은 SOLD_OUT 그대로", () => {
    expect(resolveOriginCostQuote([obs({ soldOut: true, checkedAt: at(60) })], RATES, NOW).status).toBe("SOLD_OUT");
  });
  it("관측 시각이 없으면 신선도를 판단하지 않는다(기존 동작)", () => {
    const { checkedAt: _c, ...noDate } = obs();
    expect(resolveOriginCostQuote([noDate], RATES, NOW).status).toBe("ELIGIBLE");
  });
  it("관측이 없으면 NONE(기존 동작)", () => {
    expect(resolveOriginCostQuote([], RATES, NOW).status).toBe("NONE");
  });
});

describe("ORIGIN-COST-FRESHNESS-01 ② 호출부 — 원가 계산을 막고 스냅샷 가격으로 넘어가지 않는다", () => {
  it("MI: STALE → SOURCE_PRICE_STALE · canComputeCost 차단 목록에 있다", () => {
    expect(MI).toMatch(/const originStale = originCostQuote\.status === "STALE";/);
    expect(MI).toMatch(/: originStale\s*\?\s*"SOURCE_PRICE_STALE"/);
    expect(MI).toMatch(/costSource === "SOURCE_PRICE_STALE" \|\|/);
  });
  it("MI: 화면에 미확정 사유를 싣고 과거 금액은 참고 칸에만 싣는다", () => {
    /** FALLBACK-02 — 원본 관측·스냅샷 저장가 둘 다 같은 사유로 낸다(costStale = originStale || staticStale). */
    expect(MI).toMatch(/const costStale = originStale \|\| staticStale;/);
    expect(MI).toMatch(/costStale\s*\?\s*\("SOURCE_PRICE_STALE" as const\)/);
    expect(MI).toMatch(/staleOriginReference:\s*\n\s*originStale && originCostQuote\.amount != null/);
  });
  it("대시보드 판정도 같은 함수 · ELIGIBLE 일 때만 원가다", () => {
    expect(READINESS).toMatch(/resolveOriginCostQuote\(originHistory, rates\)/);
    expect(READINESS).toMatch(/originCostQuote\.status === "ELIGIBLE" \? originCostQuote\.costKrw : null/);
  });
  it("화면이 STALE 사유를 말한다", () => {
    expect(MPC).toMatch(/costUnresolvedReason === "SOURCE_PRICE_STALE" &&/);
    expect(COST_SOURCE_STALE_NOTE).toContain("30일");
  });
});
