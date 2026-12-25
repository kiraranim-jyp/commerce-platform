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
  it("MI 가 미검증이면 원가 시계열을 비우고 원가 계산을 막는다", () => {
    expect(mi).toMatch(/originCostUnverified \? \[\] : selectCostBasisOriginObservations\(originRecords\)/);
    /** 🔵 MI-CODE-01 — 원본 품절(`SOURCE_SOLD_OUT`)도 같은 자리에서 원가 계산을 막는다. 미검증 차단은 그대로다. */
    /** 🔵 MI-CODE-02 — 가격·환율 누락(`SOURCE_PRICE_UNRESOLVED`)도 같은 자리다. */
    expect(mi).toMatch(/costSource === "UNVERIFIED_SOURCE_PRICE"(\s*\|\|\s*costSource === "[A-Z_]+")*\s*\?\s*false/);
    /** 🔵 MI-QUALITY-STEP4-B — 대표 사유를 변수로 올렸다(사실 목록의 첫 원소로 같이 쓰기 위해서) · 순서·값은 그대로다. */
    expect(mi).toMatch(/const costUnresolvedReason = originCostUnverified\s*\?\s*\("SOURCE_PRICE_NOT_VERIFIED" as const\)\s*:/);
  });
  it("준비도(readiness)도 같은 규칙", () => {
    expect(rd).toMatch(/isLatestOriginCheckUnverified\(originRecords\) \? \[\] : selectCostBasisOriginObservations/);
  });
  it("화면은 미확정 사유가 있을 때만 한 줄을 세운다", () => {
    expect(ui).toMatch(/costUnresolvedReason === "SOURCE_PRICE_NOT_VERIFIED" && \(/);
    expect(ui).toMatch(/data-testid="market-cost-unresolved"/);
  });
});
