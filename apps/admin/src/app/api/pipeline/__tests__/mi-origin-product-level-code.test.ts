/**
 * 🔵 MI-ORIGIN-PRODUCT-LEVEL-CODE + REQUIRED-INFO-GATE(CPO 승인 2026-12-13 · 2차 검토 보완).
 * fixture = Louise Misha 전체 카탈로그(2026-12-13 · 946상품)의 FM 미보유 18 · SKU 접두 예외 1 · FM 보유 표본 40.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ProductLevelCode } from "@commerce/shared";
import { resolveProductLevelCode, productLevelCodeRuleFor } from "../product-level-code-rules";
import { evaluateOriginRequiredInfo } from "../../price-history/_lib/origin-required-info-gate";
import { createUrlRequestMemo } from "../../price-history/_lib/url-request-memo";
import { buildCanonicalProduct } from "../canonical-product";

const LM = "https://louisemisha.com/en/products/girl-coat-jasmina-cream-pink-sorrel";
const OTHER = "https://www.bobochoses.com/products/x";
const cat = JSON.parse(readFileSync(resolve(__dirname, "fixtures/louise-misha-catalog-tags.json"), "utf8"));

describe("A. FM 태그 → 상품 단위 코드(Louise Misha 한정) · 상태 다섯", () => {
  it("CAPTURED — 정상 FM 태그 1개 · 원문 보존", () => {
    expect(resolveProductLevelCode(LM, "FW26, FM-GRI-W26-R0300, KID")).toEqual({
      status: "CAPTURED", value: "GRI-W26-R0300", raw: "FM-GRI-W26-R0300", source: "SHOPIFY_TAGS", ruleId: "LOUISE_MISHA_FM_TAG",
    });
  });
  it("같은 FM 태그가 두 번 → 하나로 본다(CAPTURED)", () => {
    expect(resolveProductLevelCode(LM, "FM-GRI-W26-R0300, FM-GRI-W26-R0300")).toMatchObject({ status: "CAPTURED", value: "GRI-W26-R0300" });
  });
  it("AMBIGUOUS — 서로 다른 FM 태그 2개(자동 선택 안 함)", () => {
    expect(resolveProductLevelCode(LM, "FM-GRI-W26-R0300, FM-FRI-W26-R0300")).toMatchObject({ status: "AMBIGUOUS", value: null });
  });
  it("ABSENT — 태그는 받았는데 FM 없음 · 빈 문자열도 «받은» 것이다", () => {
    expect(resolveProductLevelCode(LM, "FW26, KID")).toMatchObject({ status: "ABSENT", value: null });
    expect(resolveProductLevelCode(LM, "")).toMatchObject({ status: "ABSENT", value: null });
  });
  it("NOT_FETCHED — 태그 자체를 받지 못함(undefined/null)", () => {
    expect(resolveProductLevelCode(LM, undefined)).toMatchObject({ status: "NOT_FETCHED", value: null });
    expect(resolveProductLevelCode(LM, null)).toMatchObject({ status: "NOT_FETCHED", value: null });
  });
  it("EXTRACTION_FAILED — FM 표기는 있으나 형식이 다름(원문 보존)", () => {
    expect(resolveProductLevelCode(LM, "FW26, FM-GRI-W26")).toMatchObject({ status: "EXTRACTION_FAILED", value: null, raw: "FM-GRI-W26" });
  });
  it("다른 브랜드 → 규칙 없음(null)", () => expect(resolveProductLevelCode(OTHER, "FM-GRI-W26-R0300")).toBeNull());
  it("FM 보유 표본 40건 전부 CAPTURED · 사이즈별 SKU 가 그 코드로 시작", () => {
    for (const p of cat.fmSample) {
      const r = resolveProductLevelCode(LM, p.tags)!;
      expect(r.status).toBe("CAPTURED");
      for (const s of p.skus) expect(s.startsWith(`${r.value}-`)).toBe(true);
    }
  });
  it("🔴 FM 미보유 18건 → 전부 ABSENT(사이즈별 SKU 로 대체하지 않는다)", () => {
    expect(cat.withoutFm).toHaveLength(18);
    for (const p of cat.withoutFm) expect(resolveProductLevelCode(LM, p.tags)).toMatchObject({ status: "ABSENT", value: null });
  });
  it("SKU 접두 예외 1건(일부 SKU 가 BROD- 로 시작) — 코드는 태그에서만 읽는다", () => {
    const p = cat.skuPrefixException[0];
    expect(p.skus.some((s: string) => s.startsWith("BROD-"))).toBe(true);
    expect(resolveProductLevelCode(LM, p.tags)).toMatchObject({ status: "CAPTURED", value: "HAI-W24-P0283" });
  });
  it("라인 — G·M = KID · F·B = BABY · 그 외 모름", () => {
    const rule = productLevelCodeRuleFor(LM)!;
    expect(["GRI-W26-R0300", "MRC-W26-R0001", "FRI-W26-R0300", "BRP-W26-R0001", "WRI-W26-R0001"].map(rule.lineOf)).toEqual(["KID", "KID", "BABY", "BABY", null]);
  });
});

const code = (status: ProductLevelCode["status"]): ProductLevelCode => ({
  status, value: status === "CAPTURED" ? "GRI-W26-R0300" : null, raw: null, source: "SHOPIFY_TAGS", ruleId: "LOUISE_MISHA_FM_TAG",
});
const dna = (brand: string, title: string, c: ProductLevelCode | null | undefined, confident = false, sourceUrl = LM) => ({
  sourceUrl, brand: { value: brand, confident }, title, productLevelCode: c,
});

describe("B. 원본 필수정보 게이트 — 브랜드 확보", () => {
  it("① 브랜드 + confident true(별칭 정규화 결과) → PASS", () =>
    expect(evaluateOriginRequiredInfo(dna("Louise Misha", "Jasmina Coat", code("CAPTURED"), true))).toMatchObject({ status: "PASS", notice: null }));
  it("② 브랜드 + confident false — 원본 그대로 «Louise Misha» 는 확보로 본다(confident 는 «정제 규칙이 바꿨는가» 다)", () =>
    expect(evaluateOriginRequiredInfo(dna("Louise Misha", "Jasmina Coat", code("CAPTURED"), false))).toMatchObject({ status: "PASS" }));
  it("② 브랜드 값은 있으나 라인명(LM WOMEN · 저장 스냅샷의 LM KID GIRLS) → UNVERIFIED · HOLD", () => {
    for (const b of ["LM WOMEN", "LM KID GIRLS"]) {
      const g = evaluateOriginRequiredInfo(dna(b, "Jasmina Coat", code("CAPTURED")))!;
      expect(g.items.brand).toBe("UNVERIFIED");
      expect(g.status).toBe("HOLD");
      expect(g.notice).toContain("브랜드: 값은 있으나 브랜드로 확인되지 않음");
    }
  });
  it("③ 브랜드 없음 → FAIL", () => expect(evaluateOriginRequiredInfo(dna("", "Jasmina Coat", code("CAPTURED")))).toMatchObject({ status: "FAIL" }));
  it("④ 별칭 정규화로만 얻은 브랜드(vendor LM KID GIRLS → Louise Misha)도 canonical 에서 확보된다", () => {
    const p = buildCanonicalProduct(LM, { title: "Jasmina Coat", brand: "LM KID GIRLS", options: [], shopifyTags: "FM-GRI-W26-R0300" } as never, {}, []);
    expect(p.brand.value).toBe("Louise Misha");
    expect(evaluateOriginRequiredInfo(dna(p.brand.value, "Jasmina Coat", p.productLevelCode, true))).toMatchObject({ status: "PASS" });
  });
  it("⑤ 게이트는 원본 DNA 만 읽는다 — 후보 브랜드를 받을 자리가 없다", () => {
    const src = readFileSync(resolve(__dirname, "../../price-history/_lib/origin-required-info-gate.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/candidate/i);
    expect(evaluateOriginRequiredInfo.length).toBe(1);
  });
});

describe("B-2. 원본 필수정보 게이트 — 품번 누락 우회 금지", () => {
  it.each([
    ["상품명 누락", dna("Louise Misha", " ", code("CAPTURED")), "FAIL", "상품명: 확인되지 않음"],
    ["FM 태그 없음(ABSENT)", dna("Louise Misha", "Jasmina Coat", code("ABSENT")), "FAIL", "상품 품번: 확인되지 않음"],
    ["FM 태그 복수", dna("Louise Misha", "Jasmina Coat", code("AMBIGUOUS")), "HOLD", "상품 품번: 여러 값이라 확정할 수 없음"],
    ["FM 형식 다름", dna("Louise Misha", "Jasmina Coat", code("EXTRACTION_FAILED")), "HOLD", "상품 품번: 표기는 있으나 형식을 읽을 수 없음"],
    ["태그 미수집", dna("Louise Misha", "Jasmina Coat", code("NOT_FETCHED")), "NOT_VERIFIED", "상품 품번: 원본에서 수집되지 않음"],
    ["🔴 칸 자체 없음(과거 저장 스냅샷)", dna("Louise Misha", "Jasmina Coat", undefined), "NOT_VERIFIED", "상품 품번: 원본에서 수집되지 않음"],
    ["🔴 칸이 null", dna("Louise Misha", "Jasmina Coat", null), "NOT_VERIFIED", "상품 품번: 원본에서 수집되지 않음"],
  ])("%s → %s · 검색 중단 안내", (_l, d, st, line) => {
    const g = evaluateOriginRequiredInfo(d)!;
    expect(g).not.toBeNull();
    expect(g.status).toBe(st);
    expect(g.notice).toContain(line);
    expect(g.notice).toContain("국내 상품 비교를 진행하지 않았습니다");
  });
  it("🔴 실제 저장 스냅샷 3건의 모양(2026-12-13 DB 읽기) — 전부 검색하지 않는다", () => {
    expect(evaluateOriginRequiredInfo(dna("Louise Misha", "Jasmina Coat", undefined))!.status).toBe("NOT_VERIFIED");
    expect(evaluateOriginRequiredInfo(dna("LM KID GIRLS", "Jasmina Coat", undefined))!.status).toBe("NOT_VERIFIED");
  });
  it("규칙 없는 브랜드 → 게이트 없음(null · 기존 흐름) — 칸이 없어도 같다", () => {
    expect(evaluateOriginRequiredInfo(dna("Bobo Choses", "Tee", null, false, OTHER))).toBeNull();
    expect(evaluateOriginRequiredInfo(dna("Bobo Choses", "Tee", undefined, false, OTHER))).toBeNull();
  });
});

describe("C. canonical — 기존 sku 불변 · 새 칸 분리 · 새/구 스냅샷", () => {
  const base = { title: "Jasmina Coat", brand: "LM KID GIRLS", options: [], shopifyTags: "FW26, FM-GRI-W26-R0300" };
  it("새 수집: productLevelCode 가 생기고 기존 sku 는 바뀌지 않는다", () => {
    const p = buildCanonicalProduct(LM, { ...base, sku: "GRI-W26-R0300-CR.PINK-S-CR.FLOW-B.-04Y-103921" } as never, {}, []);
    expect(p.sku.value).toBe("GRI-W26-R0300-CR.PINK-S-CR.FLOW-B.-04Y-103921");
    expect(p.productLevelCode).toMatchObject({ status: "CAPTURED", value: "GRI-W26-R0300" });
  });
  it("새 수집인데 태그를 못 받은 경로(Playwright 등) → NOT_FETCHED 로 남는다", () => {
    const { shopifyTags: _t, ...noTags } = base;
    expect(buildCanonicalProduct(LM, noTags as never, {}, []).productLevelCode).toMatchObject({ status: "NOT_FETCHED" });
  });
  it("다른 브랜드 URL 은 칸이 없다", () => {
    expect(buildCanonicalProduct(OTHER, base as never, {}, []).productLevelCode).toBeUndefined();
  });
});

describe("D. URL 중복 요청 — 실행 수준", () => {
  it("같은 URL 2회 → 실제 요청 1회 · 결과 동일", async () => {
    const memo = createUrlRequestMemo<string | null>();
    const run = vi.fn(async () => "LM26KACOA0300CRM");
    const [a, b] = await Promise.all([memo.request("https://x/1", run), memo.request("https://x/1", run)]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(await memo.request("https://x/1", run)).toBe("LM26KACOA0300CRM");
    expect(run).toHaveBeenCalledTimes(1);
    expect(memo.requestCount).toBe(1);
  });
  it("🔴 첫 요청이 실패해도 같은 실행 안에서 재요청하지 않는다", async () => {
    const memo = createUrlRequestMemo<string | null>();
    const run = vi.fn(async () => { throw new Error("429"); });
    await expect(memo.request("https://x/1", run)).rejects.toThrow("429");
    await expect(memo.request("https://x/1", run)).rejects.toThrow("429");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("서로 다른 URL 은 각각 1회 · 키는 URL 문자열 그대로(정규화 규칙 신설 없음)", async () => {
    const memo = createUrlRequestMemo<string>();
    const run = vi.fn(async () => "x");
    await memo.request("https://x/1", run);
    await memo.request("https://x/2", run);
    await memo.request("https://x/1?a=1", run);
    expect(run).toHaveBeenCalledTimes(3);
    expect(memo.requestCount).toBe(3);
  });
});

describe("E. 배선", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const runner = strip(readFileSync(resolve(__dirname, "../../price-history/_lib/run-domestic-price-check.ts"), "utf8"));
  it("게이트가 «오늘 확인함» 검사·검색보다 먼저 돌고 PASS 가 아니면 즉시 반환한다", () => {
    const g = runner.indexOf("evaluateOriginRequiredInfo(input.dna)");
    expect(g).toBeGreaterThan(0);
    expect(g).toBeLessThan(runner.indexOf("hasObservationToday(input.snapshotId"));
    expect(runner.slice(g, g + 600)).toMatch(/status !== "PASS"\)\s*\{[\s\S]*?return \{[^}]*originRequiredInfo/);
  });
  it("판정 단계 상세 요청은 실행 단위 메모를 거친다", () => {
    const i = runner.indexOf("fetchModelCode: (url) =>");
    expect(runner.slice(i, i + 200)).toContain("modelCodeRequests.request(url,");
  });
  it("판정 단계는 검색 단계에서 받은 페이지 MPN 을 재사용하고, 상세를 이미 받았으면 다시 요청하지 않는다", () => {
    expect(runner).toMatch(/kind === "CANDIDATE_PAGE_MPN"/);
    expect(runner).toMatch(/detailFetchStatus === "FETCHED" && !alreadyFetchedMpn/);
  });
});
