import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProductFacts } from "@commerce/shared";
import { compareModelCode, confirmBrandCodeInEvidence } from "@commerce/crawler";
import { brandsCompatible } from "@commerce/crawler/src/comparison-search/cross-seller";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS — 「필수정보 흐름」 기준 재분류(CPO 2026-12-16 · 분석 전용 · 운영 코드 0 · 네트워크 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * CPO 가 제시한 흐름:
 *   STEP 1 원본 필수정보(브랜드·품번·상품명)를 실제 페이지에서 확보 — 못 하면 PASS(판정 안 함)
 *   STEP 2 후보에 그 정보가 «있는가»   STEP 3 있으면 «같은가»   STEP 4 D2 제외 후 SAME
 *
 * 🔴 필수정보 목록은 **기존 확정 정책 그대로** 쓴다 — 전략 문서 §3·§9-A:
 *    비교 필수정보 = 브랜드 · 품번 · 상품명 / SAME = 브랜드+품번 또는 브랜드+상품명.
 *    ⟹ 원본 «확보» = 브랜드가 있고, 품번 또는 상품명 중 하나 이상이 있다. 새 조건을 더하지 않았다.
 * 🔴 상품명 «일치» 의 판정자는 운영 cross-seller 의 identityBasis(BRAND_NAME)다 — 여기서 새로 만들지 않는다.
 * 🔴 원본 누락(입력 문제)과 후보 누락(증거 문제)을 **다른 칸**에 적는다.
 */

beforeAll(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("필수정보 흐름: 상세 fetch 측정 불가");
  });
});
afterAll(() => vi.unstubAllGlobals());

const WU059 = JSON.parse(readFileSync(join(__dirname, "fixtures", "wu-059-gt-facts.json"), "utf8")) as {
  origins: Record<string, { canonicalProduct: { brand?: { value?: string; source?: string }; sku?: { value?: string; source?: string } } }>;
};
const BYPASS = (c: Record<string, unknown>) =>
  (c.crossSellerVerdict === "PRESUMED_SAME" ? { ...c, crossSellerVerdict: "SAME" } : c) as never;

type Step = "ORIGIN_PASS" | "CAND_MISSING" | "MISMATCH" | "MATCH";
type Row = {
  pid: string; label: string; derived: boolean;
  originBrand: string | null; originBrandSource: string | null; originCode: string | null;
  candBrand: string | null; candCode: string | null;
  brand: "OK" | "MISMATCH" | "CAND_MISSING" | "ORIGIN_MISSING";
  code: string;
  basis: string | null; verdict: string | null; cfVerdict: string | null; blockers: string[];
  step: Step;
};

async function analyze(originId: string, cand: ProductFacts, domain: string, pid: string, label: string, derived: boolean): Promise<Row> {
  const o = SAME05_ORIGIN_FACTS.get(originId)!;
  const raw = WU059.origins[originId]?.canonicalProduct;
  const candCode = cand.brandModelCode ?? confirmBrandCodeInEvidence(o.brandModelCode ?? null, { title: cand.title ?? "", url: cand.sourceUrl ?? "" });
  const brand: Row["brand"] = !o.brand ? "ORIGIN_MISSING" : !cand.brand ? "CAND_MISSING" : brandsCompatible(o.brand, cand.brand) ? "OK" : "MISMATCH";
  const code = !o.brandModelCode ? "ORIGIN_MISSING" : !candCode ? "CAND_MISSING" : String(compareModelCode(o.brandModelCode, candCode));
  const j = await judge(o, cand, domain);
  const cf = await judge(o, cand, domain, BYPASS);
  /** STEP 1 — 원본 확보 = 브랜드 + (품번 또는 상품명). 상품명은 원본에 항상 있다(제목). */
  const originOk = Boolean(o.brand) && (Boolean(o.brandModelCode) || (o.coreTitleTokens ?? []).length > 0);
  const step: Step = !originOk
    ? "ORIGIN_PASS"
    : brand === "MISMATCH" || code === "conflict"
      ? "MISMATCH"
      : j.identityBasis
        ? "MATCH"
        : "CAND_MISSING";
  return {
    pid, label, derived,
    originBrand: o.brand ?? null, originBrandSource: raw?.brand?.source ?? null, originCode: o.brandModelCode ?? null,
    candBrand: cand.brand ?? null, candCode: candCode ?? null, brand, code,
    basis: j.identityBasis, verdict: j.verdict, cfVerdict: cf.verdict, blockers: j.blockers, step,
  };
}

async function all(): Promise<Row[]> {
  const labeled = ACTIVE_SAME05_PAIRS.filter((p) => p.human === "SAME" || p.human === "DIFFERENT");
  const rows: Row[] = [];
  for (const p of labeled) rows.push(await analyze(p.searchId, p.facts, p.domain, `${p.searchId}/${p.id}`, p.human, false));
  const origins = [...new Set(ACTIVE_SAME05_PAIRS.map((p) => p.searchId))];
  for (const p of labeled.filter((x) => x.human === "SAME"))
    for (const o of origins) if (o !== p.searchId) rows.push(await analyze(o, p.facts, p.domain, `${o}/${p.id}`, "DIFFERENT", true));
  return rows;
}

const fmt = (r: Row) =>
  `${r.pid} ${r.label}${r.derived ? "(파생)" : ""} | 원본 brand=${r.originBrand ?? "∅"}(${r.originBrandSource ?? "-"}) code=${r.originCode ?? "∅"} | 후보 brand=${r.candBrand ?? "∅"} code=${r.candCode ?? "∅"} | 브랜드 ${r.brand} · 품번 ${r.code} | 현행 ${r.verdict}/${r.basis ?? "-"} [${r.blockers.join("+")}] | 우회 ${r.cfVerdict} | 단계 ${r.step}`;

describe("KIDS 필수정보 흐름 재분류", () => {
  it("F-1 R4 우회의 거짓 SAME 4건 — 왜 생겼는가", async () => {
    const rows = await all();
    const newFalse = rows.filter((r) => r.label === "DIFFERENT" && r.cfVerdict === "SAME" && r.verdict !== "SAME");
    console.log("[FLOW] 우회로 새로 생긴 거짓 SAME\n" + newFalse.map(fmt).join("\n"));
    expect(newFalse.map((r) => r.pid)).toEqual(["S6/C50", "S6/C51", "S2/S1-3", "S1/S2-2"]);
    /** 원본 필수정보 누락(S6 브랜드·품번 공백) 2건 · 후보 쪽 증거 누락(브랜드 미확인) 2건 — 둘 다 「모른다」를 «같다» 로 읽은 것이다. */
    expect(newFalse.map((r) => r.step)).toEqual(["ORIGIN_PASS", "ORIGIN_PASS", "CAND_MISSING", "CAND_MISSING"]);
  });

  it("F-2 놓친 사람 SAME 9건 — 어느 단계에서 막혔는가", async () => {
    const rows = await all();
    const missed = rows.filter((r) => !r.derived && r.label === "SAME" && r.verdict !== "SAME");
    console.log("[FLOW] 놓친 사람 SAME\n" + missed.map(fmt).join("\n"));
    const tally: Record<string, number> = {};
    for (const r of missed) tally[r.step] = (tally[r.step] ?? 0) + 1;
    console.log("[FLOW] 단계별", JSON.stringify(tally));
    expect(missed).toHaveLength(9);
    expect(tally).toMatchInlineSnapshot(`
      {
        "CAND_MISSING": 7,
        "MISMATCH": 1,
        "ORIGIN_PASS": 1,
      }
    `);
  });

  it("F-3 원본 필수정보는 전부 «실제 페이지» 출처다 — AI 추정 보완 0", () => {
    const sources = Object.values(WU059.origins).map((o) => o.canonicalProduct.brand?.source);
    expect(sources.every((s) => s === "ORIGINAL" || s === "REQUIRED")).toBe(true);
  });
});
