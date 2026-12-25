import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { brandsCompatible } from "@commerce/crawler/src/comparison-search/cross-seller";
import { confirmBrandCodeInEvidenceNormalized } from "@commerce/crawler/src/comparison-search/domestic-identifiers";
import { lookupBrandByAliasInTitle } from "@commerce/crawler/src/comparison-search/brand-alias";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge, type PairJudgement } from "./sprint-identity-judge";
import { domesticAggregationEligibility, resolveDomesticAggregationProvenance } from "../domestic-price-aggregation-basis";
import { summarizeCandidateOverseasPrices } from "../candidate-market";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS MI ACCURACY SPRINT 0~3 단계(CPO 착수 승인 2026-12-16 · 네트워크 0 · 운영 코드 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 0 · R4 근거 재측정 — WU-066 의 CF-3(PRESUMED_SAME 보류 우회)을 **현재 코드·활성 범위** 로 다시 잰다.
 *     우회는 이 파일 안의 mock 으로만 존재한다(운영 판정기 변경 0 · 구현 금지 반사실).
 * 1 · G8 재현 실패 13쌍 중 기록 facts 가 있는 6쌍 — 현재 운영 판정 경로의 baseline 을 쌍 키로 고정한다.
 * 2 · 가격 집계 오염 — 운영이 실제로 남긴 판정 기록(`mmse01-baseline` · DB 캡처 381행)을
 *     **현재 집계 자격 owner** 에 넣어, 사람 DIFFERENT 가 금액에 들어가는지 센다.
 * 3 · 국내 PRESUMED 5개 페이지 — 원인별 반사실(운영 함수 직접 호출 · 운영 변경 0).
 * 🔴 분모가 다른 숫자를 합치지 않는다. 기록 facts 가 없는 쌍은 측정하지 않는다(측정 불가).
 */

/** 0단계 반사실 — 교차판매처 PRESUMED_SAME 을 SAME 으로 바꿔 보류 게이트(crossSellerReserved)를 우회한다. 운영 경로에는 없다. */
const BYPASS_RESERVE = (c: Record<string, unknown>) =>
  (c.crossSellerVerdict === "PRESUMED_SAME" ? { ...c, crossSellerVerdict: "SAME" } : c) as never;

beforeAll(() => {
  /** 상세 페이지 fetch 는 이 환경에서 측정 불가 — 실패시켜 「기록 facts 만」으로 판정한다(Sprint 2 와 같은 조건). */
  vi.stubGlobal("fetch", async () => {
    throw new Error("KIDS 0~3: 상세 fetch 측정 불가");
  });
});
afterAll(() => vi.unstubAllGlobals());

type Pair = { pid: string; origin: string; candId: string; label: "SAME" | "DIFFERENT"; derived: boolean };
/** 활성 27쌍의 사람 라벨(SAME/DIFFERENT) + WU-066 파생 규칙(사람 SAME 후보 × 다른 활성 원상품 = DIFFERENT). */
function pairs(): Pair[] {
  const labeled = ACTIVE_SAME05_PAIRS.filter((p) => p.human === "SAME" || p.human === "DIFFERENT");
  const out: Pair[] = labeled.map((p) => ({ pid: `${p.searchId}/${p.id}`, origin: p.searchId, candId: p.id, label: p.human as "SAME" | "DIFFERENT", derived: false }));
  const origins = [...new Set(ACTIVE_SAME05_PAIRS.map((p) => p.searchId))];
  for (const p of labeled.filter((x) => x.human === "SAME"))
    for (const o of origins) if (o !== p.searchId) out.push({ pid: `${o}/${p.id}`, origin: o, candId: p.id, label: "DIFFERENT", derived: true });
  return out;
}
async function run(bypass: boolean) {
  const rows: (Pair & PairJudgement)[] = [];
  for (const p of pairs()) {
    const cand = ACTIVE_SAME05_PAIRS.find((x) => x.id === p.candId)!;
    rows.push({ ...p, ...(await judge(SAME05_ORIGIN_FACTS.get(p.origin)!, cand.facts, cand.domain, bypass ? BYPASS_RESERVE : undefined)) });
  }
  const kpi = (rs: typeof rows) => ({
    n: rs.length,
    systemSame: rs.filter((r) => r.verdict === "SAME").length,
    falseSame: rs.filter((r) => r.verdict === "SAME" && r.label === "DIFFERENT").length,
    included: rs.filter((r) => r.eligibility === "INCLUDED").length,
    wrongIncluded: rs.filter((r) => r.eligibility === "INCLUDED" && r.label === "DIFFERENT").length,
  });
  return {
    rows,
    human: kpi(rows.filter((r) => !r.derived)),
    derived: kpi(rows.filter((r) => r.derived)),
    sameRecall: rows.filter((r) => !r.derived && r.label === "SAME" && r.verdict === "SAME").length,
  };
}

describe("0 · R4 근거 재측정 — 보류 우회(CF-3) · 현재 코드 · 활성 범위", () => {
  it("R4-1 분모와 결과를 고정한다 — 사람 라벨 22쌍(SAME 17 · DIFFERENT 5) + 파생 DIFFERENT 68쌍", async () => {
    const base = await run(false);
    const cf3 = await run(true);
    console.log("[KIDS-0] 현행", JSON.stringify({ human: base.human, derived: base.derived, sameRecall: base.sameRecall }));
    console.log("[KIDS-0] CF-3", JSON.stringify({ human: cf3.human, derived: cf3.derived, sameRecall: cf3.sameRecall }));
    const leaks = cf3.rows.filter((r) => r.label === "DIFFERENT" && r.verdict === "SAME").map((r) => `${r.pid}:${r.eligibility}`);
    console.log("[KIDS-0] CF-3 거짓 SAME:", leaks.join(" "));
    expect(base.human.n).toBe(22);
    expect(base.derived.n).toBe(68);
    /** 🔴 현행 안전선 — 자동 집계 오염 0(사람 · 파생 둘 다). */
    expect(base.human.wrongIncluded + base.derived.wrongIncluded).toBe(0);
    /** 기록 facts 그대로(제목 재추출 없음)의 재현율 — Sprint 2 의 9 는 제목 재추출 «후» 값이다(C48). */
    expect(base.sameRecall).toBe(8);
    expect(base.human).toEqual({ n: 22, systemSame: 9, falseSame: 1, included: 2, wrongIncluded: 0 });
    expect(base.derived).toEqual({ n: 68, systemSame: 0, falseSame: 0, included: 0, wrongIncluded: 0 });
    /** 🔴 대조 — 반사실이 실제로 발화했다(같은 숫자가 나오면 우회가 안 걸린 것이다). */
    expect(cf3.human.systemSame).toBeGreaterThan(base.human.systemSame);
    /** CF-3 결과 — 재현율 8 → 13 · 거짓 SAME 사람 1 → 3 · 파생 0 → 2 · 🟢 자동 집계 오염은 여전히 0(D1 이 막는다). */
    expect(cf3.sameRecall).toBe(13);
    expect(cf3.human).toEqual({ n: 22, systemSame: 16, falseSame: 3, included: 2, wrongIncluded: 0 });
    expect(cf3.derived).toEqual({ n: 68, systemSame: 2, falseSame: 2, included: 0, wrongIncluded: 0 });
    expect(leaks).toEqual([
      "S6/C50:SELLER_CONFIRMATION_REQUIRED",
      "S6/C51:SELLER_CONFIRMATION_REQUIRED",
      "S1/S1-6:SELLER_CONFIRMATION_REQUIRED",
      "S2/S1-3:SELLER_CONFIRMATION_REQUIRED",
      "S1/S2-2:SELLER_CONFIRMATION_REQUIRED",
    ]);
  });
});

describe("1 · G8 재현 실패 13쌍 중 기록 facts 6쌍 — 현재 운영 경로 baseline", () => {
  it("G8-1 여섯 쌍 모두 판정이 나온다(BASELINE_NOT_REPRODUCED 해소) · 사람 라벨은 전부 SAME", async () => {
    const ids = ["S2-1", "S2-2", "S2-3", "S2-4", "C05", "C06"];
    const out: Record<string, string> = {};
    for (const id of ids) {
      const p = ACTIVE_SAME05_PAIRS.find((x) => x.id === id)!;
      const j = await judge(SAME05_ORIGIN_FACTS.get(p.searchId)!, p.facts, p.domain);
      out[id] = `${p.human}→${j.verdict}/${j.basis}/${j.eligibility}`;
      expect(j.verdict, id).not.toBeNull();
    }
    console.log("[KIDS-1]", JSON.stringify(out));
    expect(out).toEqual({
      "S2-1": "SAME→SIMILAR/NOT_SAME/EXCLUDED",
      "S2-2": "SAME→SAME/NAME_ONLY/SELLER_CONFIRMATION_REQUIRED",
      "S2-3": "SAME→SAME/NAME_ONLY/SELLER_CONFIRMATION_REQUIRED",
      "S2-4": "SAME→SAME/NAME_ONLY/SELLER_CONFIRMATION_REQUIRED",
      C05: "SAME→SAME/AXIS_SCORE/SELLER_CONFIRMATION_REQUIRED",
      C06: "SAME→SAME/CODE_CONFIRMED/INCLUDED",
    });
  });
});

type Rec = {
  snapshot_id: string; candidate_url: string; candidate_domain: string; candidate_title: string | null;
  market: string | null; price_amount: string | null; price_currency: string | null; price_status: string | null;
  system_verdict: string | null; match_truth: string | null; price_tier: string | null; blockers: string[] | null; human_verdict: string | null;
};
const REC = (JSON.parse(readFileSync(join(__dirname, "fixtures", "mmse01-baseline.json"), "utf8")) as { rows: Rec[] }).rows;

describe("2 · 가격 집계 오염 — 운영 판정 기록 381행 × 현재 집계 자격", () => {
  it("P-1 국내: 현재 자격 owner 가 사람 DIFFERENT 를 금액에 넣지 않는다", () => {
    const kr = REC.filter((r) => r.market === "KR");
    const elig = kr.map((r) => ({
      r,
      e: domesticAggregationEligibility(
        resolveDomesticAggregationProvenance({
          matchTruth: (r.match_truth as never) ?? null,
          verified: false,
          judgementBlockers: r.blockers ?? undefined,
          crossSellerVerdict: r.system_verdict ?? null,
        } as never).basis,
      ),
    }));
    const tally: Record<string, number> = {};
    for (const x of elig) tally[x.e] = (tally[x.e] ?? 0) + 1;
    console.log("[KIDS-2] 국내", kr.length, "행 · 자격", JSON.stringify(tally));
    expect(elig.filter((x) => x.e === "INCLUDED" && x.r.human_verdict === "DIFFERENT")).toHaveLength(0);
    expect(tally).toEqual({ EXCLUDED: 40, INCLUDED: 1 });
  });

  it("P-2 해외: 기록 행을 «현재» 해외 금액 owner 에 한 행씩 넣어 사람 DIFFERENT 가 금액에 들어가는지 센다", () => {
    const os = REC.filter((r) => r.market === "OVERSEAS" && r.price_amount && r.price_currency);
    const enters = (r: Rec) =>
      Object.keys(
        summarizeCandidateOverseasPrices([
          {
            market: "OVERSEAS",
            currency: r.price_currency!,
            amount: Number(r.price_amount),
            priceTier: r.price_tier ?? "COMPARISON",
            sellerKey: r.candidate_domain,
            verdict: r.system_verdict,
            priceStatus: r.price_status,
            blockers: r.blockers ?? null,
          },
        ]).byCurrency,
      ).length > 0;
    const entering = os.filter(enters);
    const labeled = entering.filter((r) => r.human_verdict);
    const wrong = entering.filter((r) => r.human_verdict === "DIFFERENT").map((r) => `${r.candidate_domain}:${r.system_verdict}:${(r.blockers ?? []).join("+") || "-"}`);
    const blockedDiff = os.filter((r) => r.human_verdict === "DIFFERENT" && !enters(r)).length;
    console.log("[KIDS-2] 해외 가격 행", os.length, "· 금액 진입", entering.length, "· 진입 중 사람 라벨", labeled.length, "· 사람 DIFFERENT 진입", wrong.length, JSON.stringify(wrong), "· 사람 DIFFERENT 차단", blockedDiff);
    /** 🔵 MI-QUALITY-STEP4-A — 진입 86→62(추정 동일 24행이 대표 금액에서 빠짐) · 사람 DIFFERENT 진입은 그대로 0. */
    expect({ rows: os.length, entering: entering.length, labeledEntering: labeled.length, wrongEntering: wrong.length, blockedDiff }).toMatchInlineSnapshot(`
      {
        "blockedDiff": 11,
        "entering": 62,
        "labeledEntering": 0,
        "rows": 300,
        "wrongEntering": 0,
      }
    `);
  });
});

describe("3 · 국내 PRESUMED 5개 페이지 — 원인별 반사실(운영 함수 직접)", () => {
  it("D-1 donokids: 접두 없는 품번은 기존 LEADING_B 정규화가 이미 받는다 — 단 페이지 브랜드 확인이 있을 때만", () => {
    const fields = { title: "[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]", url: "https://www.donokids.com/shop/shopdetail.html?branduid=3362785" };
    expect(confirmBrandCodeInEvidenceNormalized("B226AC009", fields, { brandConfirmed: true })?.normalization?.rule).toBe("LEADING_B");
    /** 🔴 CPO 2026-12-13 — 제목의 브랜드는 페이지 확인이 아니다 ⟹ 지금은 정규화가 돌지 않는다(정책). */
    expect(confirmBrandCodeInEvidenceNormalized("B226AC009", fields, { brandConfirmed: false })).toBeNull();
  });

  it("D-2 donokids: 제목 괄호 안 「보보쇼즈」는 등록부 별칭으로 브랜드가 읽힌다 — 그러나 제목 근거라 확인으로 승격하지 않는다", () => {
    expect(lookupBrandByAliasInTitle("[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]")).toBe("Bobo Choses");
  });

  it("D-3 vividvia: 기록 당시 BRAND_MISMATCH 였던 「보보쇼즈」는 현재 비교기에서 호환이다(SPRINT2-FOLLOWUP ② 이후)", () => {
    expect(brandsCompatible("Bobo Choses", "보보쇼즈")).toBe(true);
    /** 기록 6행 — 이전 실행 5행은 BRAND_MISMATCH · 나중 실행 1행(90361ba6)은 이미 SAME(blocker 0). */
    const viv = REC.filter((r) => r.candidate_domain === "vividvia.com" && r.market === "KR");
    expect(viv.map((r) => `${r.snapshot_id.slice(0, 8)}:${r.system_verdict}:${(r.blockers ?? []).join("+")}`).sort()).toEqual([
      "16155f19:PRESUMED_SAME:BRAND_MISMATCH",
      "7b16eecc:PRESUMED_SAME:BRAND_MISMATCH",
      "90361ba6:SAME:",
      "b6fe1871:PRESUMED_SAME:BRAND_MISMATCH",
      "cacd9a7a:PRESUMED_SAME:BRAND_MISMATCH",
      "fc6a6dc0:PRESUMED_SAME:BRAND_MISMATCH",
    ]);
  });

  it("D-4 donokids 접두 없는 품번 정규화를 «제목 브랜드» 에도 열었다면 — 기록 381행에서 열리는 쌍과 사람 라벨", () => {
    /** 반사실: brandConfirmed 를 제목 별칭으로 대신했을 때 LEADING_B 로 새로 확인되는 행. 운영 변경 0. */
    const opened = REC.filter((r) => {
      const t = r.candidate_title ?? "";
      const code = (t.match(/#(2\d{2}[A-Z]{2}\d{3})\b/) ?? [])[1];
      if (!code || !lookupBrandByAliasInTitle(t)) return false;
      return confirmBrandCodeInEvidenceNormalized(`B${code}`, { title: t, url: r.candidate_url }, { brandConfirmed: true }) !== null;
    });
    const urls = [...new Set(opened.map((r) => r.candidate_url))];
    const labels = opened.map((r) => r.human_verdict ?? "미라벨");
    console.log("[KIDS-3] 제목 브랜드로 열면", opened.length, "행 · 고유 URL", urls.length, "· 라벨", JSON.stringify(labels.reduce<Record<string, number>>((a, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})));
    /** 🔴 사람 라벨이 하나도 없으면 안전성을 말할 수 없다 — 그 사실을 고정한다. */
    expect(opened.filter((r) => r.human_verdict).length).toBe(0);
    expect(urls.length).toBeGreaterThan(0);
  });
});
