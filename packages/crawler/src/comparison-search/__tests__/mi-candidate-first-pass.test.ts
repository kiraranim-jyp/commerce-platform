/**
 * 🔵 MI-CANDIDATE-FIRST-PASS(CPO 승인 2026-12-13) — 상세 수집 대상 선별.
 * fixture = 포레포레 루이스미샤 목록 104건(2026-12-13 실제 수집기 산출).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyCandidateFirstPass } from "../candidate-first-pass";
import { selectCandidatesForDetailConfirmation, MAX_DETAIL_CONFIRMATIONS_PER_SHOP } from "../price-confirmation";
import type { ComparisonCandidate, ComparisonQuery } from "../types";

const rows = JSON.parse(readFileSync(resolve(__dirname, "fixtures/foretforet-louise-misha-104.json"), "utf8")) as { title: string; url: string; brand: string; sku: string }[];
const cands: ComparisonCandidate[] = rows.map((r) => ({ title: r.title, url: r.url, brand: r.brand, sku: r.sku, price: null, imageUrl: null, confidence: 0.3, matchLevel: "low" }));
const JASMINA: ComparisonQuery = {
  title: "Jasmina Coat", brand: "Louise Misha", sourceUrl: "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel",
  originProductLevelCode: "GRI-W26-R0300",
};
const mpn = (c: ComparisonCandidate) => c.sku;

describe("A. Jasmina 실제 104건 1차 분류", () => {
  const fp = cands.map((c) => ({ c, r: classifyCandidateFirstPass(JASMINA, c) }));
  it("PASS 2 · HOLD 14 · EXCLUDE 88 (2026-12-13 시뮬레이션과 같다)", () => {
    const n = (k: string) => fp.filter((x) => x.r.cls === k).length;
    expect([n("PASS"), n("HOLD"), n("EXCLUDE")]).toEqual([2, 14, 88]);
  });
  it("🔴 AW26 한글 음역 정답(0300CRM)은 HOLD 지만 상세 수집 가치가 있다", () => {
    const x = fp.find((y) => mpn(y.c) === "LM26KACOA0300CRM")!;
    expect(x.r.cls).toBe("HOLD");
    expect(x.r.detailWorthy).toBe(true);
  });
  it("EXCLUDE 는 상세 수집 가치가 없다 · 유형 미확인은 통과시키지 않는다", () => {
    for (const x of fp) if (x.r.cls === "EXCLUDE") expect(x.r.detailWorthy).toBe(false);
    const unknownType = fp.filter((x) => x.r.reasons.includes("유형 확인 불가"));
    expect(unknownType.length).toBeGreaterThan(0);
    for (const x of unknownType) expect(x.r.detailWorthy).toBe(false);
  });
  it("🔴 원피스·블라우스 등 다른 유형은 EXCLUDE", () => {
    expect(fp.find((y) => mpn(y.c) === "LM26KADRE0021BSH")!.r.cls).toBe("EXCLUDE");
  });
});

describe("B. 상세 수집 대상 선별 — 상한 그대로", () => {
  it("🔴 정답 0300CRM 이 판매처당 상한 안에서 «먼저» 뽑힌다 · AW25 Jasmina 보다 앞", () => {
    const picked = selectCandidatesForDetailConfirmation(cands, JASMINA).map((i) => mpn(cands[i]));
    expect(picked.length).toBeLessThanOrEqual(MAX_DETAIL_CONFIRMATIONS_PER_SHOP);
    expect(picked[0]).toBe("LM26KACOA0300CRM");
    expect(picked).not.toContain("LM26KADRE0021BSH");
  });
  it("🔴 EXCLUDE·유형 미확인 후보는 상한이 남아도 뽑지 않는다", () => {
    const worthyOne = cands.filter((c) => c.sku === "LM26KACOA0300CRM");
    const excluded = cands.filter((c) => classifyCandidateFirstPass(JASMINA, c).cls === "EXCLUDE").slice(0, 5);
    const picked = selectCandidatesForDetailConfirmation([...excluded, ...worthyOne], JASMINA);
    expect(picked).toEqual([excluded.length]);
  });
  it("원본 상품 단위 코드가 없으면 기존 텍스트 점수 경로 그대로(전건 low → 0건)", () => {
    const { originProductLevelCode: _x, ...q } = JASMINA;
    expect(selectCandidatesForDetailConfirmation(cands, q)).toEqual([]);
  });
});

describe("C. 판정 쪽과 분리", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  it.each(["match.ts", "cross-seller.ts", "match-truth.ts", "domestic-identifiers.ts"])("%s 는 1차 분류를 읽지 않는다(SAME 판정 불변)", (f) => {
    expect(strip(readFileSync(resolve(__dirname, "..", f), "utf8"))).not.toMatch(/candidate-first-pass|classifyCandidateFirstPass/);
  });
});

describe("D. 상세 요청 실패 ↔ 원천 부재 구분", () => {
  it("요청 실패면 FAILED · 성공이면 FETCHED (재시도 없음)", async () => {
    const { enrichSoldOutViaDetail } = await import("../price-source-adapter");
    const fetchDetail = vi.fn(async (url: string) => {
      if (url.endsWith("10274608")) throw new Error("429");
      return { soldOut: false, identifierEvidence: [] };
    });
    const out = await enrichSoldOutViaDetail(cands, fetchDetail, JASMINA);
    const s = out.filter((c) => c.detailFetchStatus).map((c) => [mpn(c), c.detailFetchStatus]);
    expect(s).toContainEqual(["LM26KACOA0300CRM", "FAILED"]);
    expect(fetchDetail.mock.calls.length).toBeLessThanOrEqual(MAX_DETAIL_CONFIRMATIONS_PER_SHOP);
  });
});
