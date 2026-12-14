/**
 * 🔴🔴 MI-COST-BASIS-GUARD(CPO 결정 2026-12-13) — 한국 표시가(KR_MARKET)는 소싱 원가가 아니다.
 * 원본가 검증 실패(마지막 확인에 ORIGIN_FX 없음)면 원가는 «미확정» 이고 대체하지 않는다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isKrLocaleStaticOriginPrice,
  isLatestOriginCheckUnverified,
  selectCostBasisOriginObservations,
} from "../price-observations";

type R = { sourceLabel: string | null; checkedAt: string; currency: string; amount: number };
const T1 = "2026-12-13T01:54:54.959Z";
const T0 = "2026-11-01T00:00:00.000Z";
const row = (sourceLabel: string | null, currency: string, amount: number, checkedAt = T1): R => ({ sourceLabel, checkedAt, currency, amount });

/** 운영 MI 와 같은 순서 — 미검증이면 [] , 아니면 선택기. */
const costRows = (rs: R[]) => (isLatestOriginCheckUnverified(rs) ? [] : selectCostBasisOriginObservations(rs));

describe("CPO 다섯 조건 표", () => {
  it("① 검증된 EUR 52.5 + KRW 168,000 → EUR 52.5 기준(Bolder)", () => {
    const rs = [row("ORIGIN_FX", "EUR", 52.5), row("KR_MARKET", "KRW", 168000), row("MARKET_PROBE", "USD", 75.5)];
    expect(costRows(rs).map((r) => `${r.currency} ${r.amount}`)).toEqual(["EUR 52.5"]);
  });
  it("② 미검증 EUR 163 + KRW 333,000 → 미확정(Jasmina)", () => {
    const rs = [row("KR_MARKET", "KRW", 333000), row("MARKET_PROBE", "EUR", 165), row("MARKET_PROBE", "GBP", 155)];
    expect(isLatestOriginCheckUnverified(rs)).toBe(true);
    expect(costRows(rs)).toEqual([]);
  });
  it("③ 미검증 + 국내 가격 없음 → 미확정", () => {
    const rs = [row("MARKET_PROBE", "EUR", 165)];
    expect(costRows(rs)).toEqual([]);
  });
  it("④ 검증된 해외가 + 국내가 존재 → 해외가 기준", () => {
    const rs = [row("ORIGIN_FX", "GBP", 41.5), row("KR_MARKET", "KRW", 80000)];
    expect(costRows(rs).map((r) => r.currency)).toEqual(["GBP"]);
  });
  it("⑤ 미검증(이번) + 과거 검증 행 존재 → 미확정(과거 원본가로 대체하지 않는다)", () => {
    const rs = [row("ORIGIN_FX", "EUR", 160, T0), row("KR_MARKET", "KRW", 333000, T1)];
    expect(isLatestOriginCheckUnverified(rs)).toBe(true);
    expect(costRows(rs)).toEqual([]);
  });
});

describe("경계", () => {
  it("관측이 아예 없으면 미검증 아님(기존 정적 경로 · 실패 증거 없음)", () => {
    expect(isLatestOriginCheckUnverified([])).toBe(false);
  });
  it("라벨 이전 과거 행(null)은 원본가로 본다(기존 규칙 유지)", () => {
    const rs = [row(null, "USD", 98)];
    expect(isLatestOriginCheckUnverified(rs)).toBe(false);
    expect(costRows(rs)).toHaveLength(1);
  });
  it("KR_MARKET 은 원가 시계열에 절대 들어가지 않는다(행은 입력 그대로 보존)", () => {
    const rs = [row("KR_MARKET", "KRW", 258000, T0), row("ORIGIN_FX", "EUR", 120, T1)];
    expect(selectCostBasisOriginObservations(rs).every((r) => r.sourceLabel !== "KR_MARKET")).toBe(true);
    expect(rs).toHaveLength(2);
  });
});

describe("MI-ORIGIN-KRW-LEGACY — 라벨 이전(null) KRW 원본가는 원가가 아니다", () => {
  it("null 라벨 KRW(junioredition /en-kr/ 08월 모양) 단독 → 미확정", () => {
    const rs = [row(null, "KRW", 72000)];
    expect(isLatestOriginCheckUnverified(rs)).toBe(true);
    expect(costRows(rs)).toEqual([]);
  });
  it("null 라벨 비-KRW(라벨 이전 원본가) → 원가 유지", () => {
    expect(costRows([row(null, "GBP", 37)]).map((r) => r.currency)).toEqual(["GBP"]);
  });
  it("라벨 ORIGIN_FX 의 KRW(한국 매장의 기준 통화) → 원가 유지", () => {
    expect(costRows([row("ORIGIN_FX", "KRW", 59000)]).map((r) => r.currency)).toEqual(["KRW"]);
  });
});

describe("MI-ORIGIN-KRW-LEGACY ② — 관측 0 · 정적 원본가가 /xx-kr/ 의 KRW", () => {
  it("junioredition /en-kr/ + KRW → 원가 아님", () => {
    expect(isKrLocaleStaticOriginPrice("https://www.junioredition.com/en-kr/collections/x/products/y", "KRW")).toBe(true);
  });
  it.each([
    ["외화(GBP)", "https://www.junioredition.com/en-kr/products/y", "GBP"],
    ["지역 KR 아님(/en-gb/)", "https://www.junioredition.com/en-gb/products/y", "KRW"],
    ["로케일 없음 · 한국 매장(.kr)", "https://luksusbaby.kr/products/y", "KRW"],
    ["URL 없음", null, "KRW"],
  ])("%s → 해당 없음", (_l, url, cur) => {
    expect(isKrLocaleStaticOriginPrice(url as string | null, cur)).toBe(false);
  });
});

describe("운영 배선(소스 앵커 · 주석 제외)", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const mi = strip(readFileSync(path.resolve(__dirname, "../market-intelligence.ts"), "utf8"));
  const rd = strip(readFileSync(path.resolve(__dirname, "../../../snapshots/_lib/compute-readiness.ts"), "utf8"));
  const ui = strip(readFileSync(path.resolve(__dirname, "../../../../pipeline/commerce/MarketPriceComparison.tsx"), "utf8"));
  /*
   * 🔴 TRUST-01F(CPO 확정 2026-12-15) — 이 규칙(원본가 미검증 ⟹ 원가 시계열 비움 · 원가 계산 금지)은
   *    단일 owner `resolveOriginCostStatus` 로 옮겨졌다(그 함수의 성질은 trust-01f-origin-cost-owner A-5 가
   *    잠근다). 여기서는 MI · readiness 가 «그 owner 를» 쓰는지와 원가 계산 가드를 잠근다.
   */
  it("MI 가 미검증이면 원가 시계열을 비우고 원가 계산을 막는다", () => {
    expect(mi).toMatch(/const originCost = resolveOriginCostStatus\(/);
    expect(mi).toMatch(/const originHistory = originCost\.costBasisHistory;/);
    expect(mi).toMatch(/costSource === "UNVERIFIED_SOURCE_PRICE"\s*\?\s*false/);
    expect(mi).toMatch(/costUnresolvedReason: originCost\.reason/);
  });
  it("준비도(readiness)도 같은 규칙", () => {
    expect(rd).toMatch(/const originCost = resolveOriginCostStatus\(/);
    expect(rd).toMatch(/const costPriceKrw = originCost\.costRecord\?\.priceKrw \?\? null;/);
  });
  it("화면은 미확정 사유가 있을 때만 한 줄을 세운다", () => {
    expect(ui).toMatch(/costUnresolvedReason != null && \(/);
    expect(ui).toMatch(/costUnresolvedReason === "SOURCE_PRICE_NOT_VERIFIED" \? COST_SOURCE_UNVERIFIED_NOTE : COST_NOT_OBSERVED_NOTE/);
    expect(ui).toMatch(/data-testid="market-cost-unresolved"/);
  });
});
