import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCompositeDiscoveryQuery } from "@commerce/crawler/src/discovery-core/query-planner";
import { lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";

/**
 * 🔵 KIDS MI SPRINT 13 — 한글 브랜드 별칭의 오프라인 평가(새 검색 호출 0 · 운영 질의 변경 0).
 * 입력은 저장된 과거 Apify 실행 원본 `fixtures/search-provider-05-raw.json`(2026-10-27 · S1~S3 · 전부 Bobo Choses).
 * 🔴 「국내 결과」는 판정이 아니라 **근사** 다 — 도메인 `.kr` 또는 제목에 한글. 운영 시장 분류기(TLD·등록부·통화)와 다르다.
 * 🔴 「품번 포함」은 SAME 판정이 아니다. 🔴 S4 는 영구 제외 대상이라 쓰지 않는다(CODE 표에 S1~S3 만 둔다).
 */
type Run = { productId: string; query: string; results: { url: string; title?: string; description?: string }[] };
const RAW = JSON.parse(readFileSync(join(__dirname, "fixtures/search-provider-05-raw.json"), "utf8")) as { runs: Run[] };
const CODE: Record<string, string> = { S1: "B226AC010", S2: "B226AC009", S3: "B126AI018" };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const isKr = (r: Run["results"][number]) => /\.kr$/.test(host(r.url)) || /[가-힣]/.test(r.title ?? "");
const hasCode = (r: Run["results"][number], p: string) => `${r.url} ${r.title ?? ""} ${r.description ?? ""}`.toUpperCase().includes(CODE[p]!);
const byQuery = (p: string, q: string) => RAW.runs.find((r) => r.productId === p && r.query === q)!;

function group(kind: "ALIAS" | "EN_SIGNAL" | "EN") {
  const runs = RAW.runs.filter((r) => CODE[r.productId] && (kind === "ALIAS" ? r.query.includes("보보쇼즈") : kind === "EN_SIGNAL" ? !r.query.includes("보보쇼즈") && /[가-힣]/.test(r.query) : !/[가-힣]/.test(r.query)));
  let res = 0, kr = 0, krCode = 0, zero = 0;
  for (const r of runs) {
    res += r.results.length;
    if (r.results.length === 0) zero++;
    for (const x of r.results) if (isKr(x)) { kr++; if (hasCode(x, r.productId)) krCode++; }
  }
  return { runs: runs.length, res, kr, krCode, zero };
}

describe("SPRINT 13 — 저장된 검색 실행 오프라인 평가", () => {
  it("질의 유형별 국내 근사 결과 — 한글 별칭 질의만 국내·품번 결과를 크게 낸다", () => {
    expect(group("EN")).toEqual({ runs: 63, res: 549, kr: 22, krCode: 22, zero: 2 });
    expect(group("ALIAS")).toEqual({ runs: 12, res: 76, kr: 57, krCode: 52, zero: 3 });
    /** 🔴 한국어 «신호어» 는 국내 페이지를 늘리지만 품번이 거의 없다(관련 없는 국내 페이지). */
    expect(group("EN_SIGNAL")).toEqual({ runs: 24, res: 212, kr: 39, krCode: 3, zero: 0 });
  });

  it("영문 브랜드 ↔ 한글 별칭 «치환» 질의는 결과가 한 건도 겹치지 않는다 ⟹ 치환은 해외를 잃는다", () => {
    for (const p of ["S1", "S2", "S3"]) {
      const en = byQuery(p, `"Bobo Choses" "${CODE[p]}" shop`).results.map((r) => r.url);
      const ko = byQuery(p, `"보보쇼즈" "${CODE[p]}" 구매`).results.map((r) => r.url);
      expect(en.filter((u) => ko.includes(u))).toHaveLength(0);
    }
  });
});

describe("SPRINT 13 — 별칭 데이터와 운영 질의(현재 동작)", () => {
  it("별칭은 4 브랜드 · 정확 일치(NFKD·소문자)라 표기가 다르면 못 찾는다", () => {
    expect(lookupBrandAlias("Bobo Choses")).toBe("보보쇼즈");
    expect(lookupBrandAlias("Konges Slojd Clothing")).toBe("콩제슬래드");
    expect(lookupBrandAlias("Konges Sløjd")).toBeUndefined();
    expect(lookupBrandAlias("Pèpè")).toBeUndefined();
    expect(lookupBrandAlias("The Animals Observatory")).toBeUndefined();
  });
  it("운영 질의에는 별칭이 없다(변경 0)", () => {
    const q = buildCompositeDiscoveryQuery({ brand: "Bobo Choses", productCode: "B226AC009" } as never).text ?? "";
    expect(q).not.toContain("보보쇼즈");
  });
});
