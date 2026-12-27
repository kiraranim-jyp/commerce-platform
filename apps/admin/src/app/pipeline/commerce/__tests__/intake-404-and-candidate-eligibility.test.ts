import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { classifyExtractionFailure } from "@commerce/shared";
import { isDefinitiveNotFoundStatus, ORIGIN_NOT_FOUND_MESSAGE } from "../../../../../../../packages/crawler/src/universal-extractor";
import { selectCandidateList, selectReviewQueue } from "../mi-same-candidates";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";

/**
 * 🔵 INTAKE-404 · INTAKE-ELIGIBILITY(CPO 승인 2026-12-27 · 신규 상품 1차 E2E 결함 A·B)
 * A — 404·410 원본 페이지를 상품으로 저장하지 않는다.
 * B — 소싱 후보 목록의 «동일상품 추정» 군에 검토 대기와 같은 자격 검사를 건다.
 */
const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("A — 404 원본 페이지", () => {
  it("404·410 만 «없는 페이지» 로 확정한다 — 403·429·5xx·2xx 는 아니다", () => {
    expect(isDefinitiveNotFoundStatus(404)).toBe(true);
    expect(isDefinitiveNotFoundStatus(410)).toBe(true);
    for (const s of [200, 301, 403, 429, 500, 503, null]) expect(isDefinitiveNotFoundStatus(s)).toBe(false);
  });
  it("셀러 문구 — 원문 기술어 없이 «찾을 수 없다» · 재시도 불가 · 사이트명", () => {
    const f = classifyExtractionFailure(`${ORIGIN_NOT_FOUND_MESSAGE} (HTTP 404)`, "https://bobochoses.com/products/x");
    expect(f.message).toBe("bobochoses.com 에서 이 상품 페이지를 찾을 수 없습니다.");
    expect(f.retryable).toBe(false);
    expect(f.message).not.toMatch(/HTTP|404/);
  });
  it("배선 — 폴백 실패 분기 안에서 404·410 이면 추출 전에 멈춘다", () => {
    const code = strip(readFileSync(join(__dirname, "../../../../../../../packages/crawler/src/universal-extractor.ts"), "utf8"));
    const fallbackFail = code.indexOf("HTTP 폴백도 실패");
    const guard = code.indexOf("if (isDefinitiveNotFoundStatus(navigationStatus))");
    const extract = code.indexOf("let candidates = await runStrategies({ url, html, page });");
    expect(fallbackFail).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(fallbackFail);
    expect(extract).toBeGreaterThan(guard);
    expect(code).toContain("throw new Error(`${ORIGIN_NOT_FOUND_MESSAGE} (HTTP ${navigationStatus})`)");
  });
});

/** 1차 E2E 실측 행 모양(TAO 재킷 · Liewood). */
const r = (over: Partial<GeminiTransientRow>): GeminiTransientRow =>
  ({
    market: "OVERSEAS",
    soldOut: null,
    priceStatus: "UNVERIFIED_SEARCH",
    crossSellerVerdict: "PRESUMED_SAME",
    matchTruth: "SIMILAR",
    priceTier: "COMPARISON",
    matchReasons: ["근거: 상품군 OUTER↔OUTER", "근거: 색상 BROWN", "근거: 대상 KIDS"],
    crossSellerBlockers: [],
    crossSellerConflicts: [],
    ...over,
  }) as GeminiTransientRow;

const TAO = { brand: "The Animals Observatory", modelCode: null, title: "Dark Brown Carp Jacket" };
const hugo = r({ domain: "kidbizkid.com", title: "Hugo Boss Brown Jacket", brand: "Hugo Boss", discoveredUrl: "https://kidbizkid.com/products/hugo-boss-brown-jacket", crossSellerBlockers: ["BRAND_MISMATCH", "NO_TITLE_OVERLAP"] } as never);
const fleece = r({ domain: "villagekids.co.uk", title: "Brown Fleece Jacket", brand: "Gant", discoveredUrl: "https://villagekids.co.uk/products/brown-fleece-jacket", crossSellerBlockers: ["BRAND_MISMATCH", "NO_TITLE_OVERLAP"] } as never);
const same = r({ domain: "junioredition.com", title: "Carp Kid Jacket in Dark Brown by The Animals Observatory", brand: "The Animals Observatory", discoveredUrl: "https://junioredition.com/products/carp-kid-jacket", crossSellerVerdict: "SAME", matchTruth: "STRONG_IDENTIFIER", priceTier: "EXACT" } as never);
const LIEWOOD = { brand: "LIEWOOD WEAR", modelCode: null, title: "Nolan Pile Jacket - Classic navy multi mix" };
const folk = r({ domain: "folkberlin.com", title: "Nolan Pile Jacket ''Peppermint / Multi Mix''", brand: "Liewood", discoveredUrl: "https://folkberlin.com/products/nolan-pile-jacket-peppermint-multi-mix" } as never);

const domains = (rows: GeminiTransientRow[], origin?: typeof TAO | typeof LIEWOOD | null) =>
  selectCandidateList(rows, "OVERSEAS", origin).map((x) => `${x.row.domain}:${x.group}`);

describe("B — 소싱 후보 목록 자격 검사", () => {
  it("🔴 다른 브랜드·일반 상품 추정은 목록에 서지 않는다 · SAME 은 그대로", () => {
    expect(domains([same, hugo, fleece], TAO)).toEqual(["junioredition.com:LIKELY"]);
  });
  it("검토 대기와 같은 답 — 두 목록이 같은 후보를 다르게 말하지 않는다", () => {
    const queue = selectReviewQueue([hugo, fleece], "OVERSEAS", TAO).map((x) => x.row.domain);
    const presumed = selectCandidateList([hugo, fleece], "OVERSEAS", TAO).filter((x) => x.group === "PRESUMED").map((x) => x.row.domain);
    expect(queue).toEqual([]);
    expect(presumed).toEqual(queue);
  });
  it("🟢 같은 브랜드·같은 모델명(색상만 다름)은 추정으로 남는다 — Recall 유지", () => {
    expect(domains([folk], LIEWOOD)).toEqual(["folkberlin.com:PRESUMED"]);
  });
  it("🔴 국내 한국어 제목 추정(음역)은 지우지 않는다 — 진짜 국내 동일상품을 잃지 않는다", () => {
    const BOBO = { brand: "Bobo Choses", modelCode: "B226AC009", title: "Hug Hairy Monster T-shirt" };
    const dono = r({ domain: "donokids.com", title: "보보쇼즈 허그 헤어리 몬스터 티셔츠", market: "KR", discoveredUrl: "https://donokids.com/goods/view?no=1", crossSellerBlockers: ["BRAND_UNCONFIRMED"], matchTruth: "TEXT_CONFIRMED" } as never);
    expect(selectCandidateList([dono], "KR", BOBO).map((x) => x.group)).toEqual(["PRESUMED"]);
  });
  it("원상품을 안 넘기면 동작 불변(기존 호출부 회귀 0)", () => {
    expect(domains([same, hugo, fleece])).toEqual(["junioredition.com:LIKELY", "kidbizkid.com:PRESUMED", "villagekids.co.uk:PRESUMED"]);
  });
  it("화면 배선 — 세 목록 모두 원상품을 넘긴다", () => {
    const ui = strip(readFileSync(join(__dirname, "../MarketPriceComparison.tsx"), "utf8"));
    for (const m of ["KR", "OVERSEAS", "ALL"]) expect(ui).toContain(`selectCandidateList(rows, "${m}", candidateListOrigin)`);
  });
});
