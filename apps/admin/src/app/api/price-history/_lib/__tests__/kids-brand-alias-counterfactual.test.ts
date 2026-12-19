import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProductFacts } from "@commerce/shared";
import { brandsCompatible } from "@commerce/crawler/src/comparison-search/cross-seller";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS — C14 브랜드 별칭 반사실(CPO 2026-12-16 · 오프라인 측정 전용 · 운영 코드 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * CPO 결정: C14 를 이유로 지금 브랜드 비교 규칙을 바꾸지 않는다. 별칭 반사실은 허용하되
 *   🔴 **원본 브랜드가 없는 C14 를 SAME 으로 계산하지 않는다.**
 *
 * 반사실 = **명시 별칭 1개**(원문 그대로 · 정확 일치):
 *   「BOBOCHOSES ボボショーズ」 → 「Bobo Choses」
 * 🔴 부분 일치·유사 문자열·음역 생성 0. 원문 표기는 그대로 두고(raw) 비교용 값만 바꾼다.
 * 🔴 원본과 후보 «양쪽» 에 같은 규칙을 적용한다 — 회수만 세고 거짓 SAME 을 빼먹지 않는다.
 */

beforeAll(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("별칭 반사실: 상세 fetch 측정 불가");
  });
});
afterAll(() => vi.unstubAllGlobals());

const ALIAS: Readonly<Record<string, string>> = { "BOBOCHOSES ボボショーズ": "Bobo Choses" };
const viaAlias = (b: string | null | undefined) => (b != null && ALIAS[b] ? ALIAS[b] : (b ?? null));

type Pair = { pid: string; label: string; derived: boolean; origin: ProductFacts; cand: ProductFacts; domain: string };
function activePairs(): Pair[] {
  const labeled = ACTIVE_SAME05_PAIRS.filter((p) => p.human === "SAME" || p.human === "DIFFERENT");
  const out: Pair[] = labeled.map((p) => ({ pid: `${p.searchId}/${p.id}`, label: p.human, derived: false, origin: SAME05_ORIGIN_FACTS.get(p.searchId)!, cand: p.facts, domain: p.domain }));
  const origins = [...new Set(ACTIVE_SAME05_PAIRS.map((p) => p.searchId))];
  for (const p of labeled.filter((x) => x.human === "SAME"))
    for (const o of origins)
      if (o !== p.searchId) out.push({ pid: `${o}/${p.id}`, label: "DIFFERENT", derived: true, origin: SAME05_ORIGIN_FACTS.get(o)!, cand: p.facts, domain: p.domain });
  return out;
}

describe("KIDS 브랜드 별칭 반사실(C14)", () => {
  it("A-1 출처 — 저장된 자료 전체에서 그 표기는 «브랜드 칸» 에 1건(C14 · kihanan.com)뿐이다", () => {
    const dir = join(__dirname, "fixtures");
    const hits: string[] = [];
    for (const name of ["wu-059-gt-facts.json", "mmse01-baseline.json", "mmse01-firstpass.json", "uied04-multigroup.json", "cand-02-rows.json", "search-provider-05-raw.json"]) {
      const text = readFileSync(join(dir, name), "utf8");
      for (const m of text.matchAll(/"brand"\s*:\s*"([^"]*)"/g)) if (m[1].includes("ボボショーズ")) hits.push(`${name}:${m[1]}`);
    }
    console.log("[ALIAS] 브랜드 칸 출현", JSON.stringify(hits));
    expect(hits).toEqual(["wu-059-gt-facts.json:BOBOCHOSES ボボショーズ"]);
    /** 🔴 지금 규칙으로는 Bobo Choses 와 같은 브랜드로 읽히지 않는다(별칭 사전에 없다). */
    expect(brandsCompatible("Bobo Choses", "BOBOCHOSES ボボショーズ")).toBe(false);
  });

  it("A-2 활성 쌍 전부(라벨 + 파생)에 별칭 1개를 적용 — 판정 변화 · 거짓 SAME · C14", async () => {
    const changed: string[] = [];
    let applied = 0;
    const newFalse: string[] = [];
    const recovered: string[] = [];
    let c14: { before: string | null; after: string | null } | null = null;
    for (const p of activePairs()) {
      const ob = viaAlias(p.origin.brand);
      const cb = viaAlias(p.cand.brand);
      if (ob === (p.origin.brand ?? null) && cb === (p.cand.brand ?? null)) continue;
      applied++;
      const before = await judge(p.origin, p.cand, p.domain);
      const after = await judge({ ...p.origin, brand: ob } as ProductFacts, { ...p.cand, brand: cb } as ProductFacts, p.domain);
      if (before.verdict !== after.verdict || before.blockers.join() !== after.blockers.join())
        changed.push(`${p.pid}(${p.label}${p.derived ? "·파생" : ""}) ${before.verdict}[${before.blockers}] → ${after.verdict}[${after.blockers}]`);
      if (p.label === "DIFFERENT" && before.verdict !== "SAME" && after.verdict === "SAME") newFalse.push(p.pid);
      if (!p.derived && p.label === "SAME" && before.verdict !== "SAME" && after.verdict === "SAME") recovered.push(p.pid);
      if (p.pid === "S6/C14") c14 = { before: before.verdict, after: after.verdict };
    }
    for (const c of changed) console.log("[ALIAS] 변화", c);
    const summary = { applied, changed: changed.length, recovered, newFalse, c14 };
    console.log("[ALIAS] 요약", JSON.stringify(summary));
    expect(summary).toMatchInlineSnapshot(`
      {
        "applied": 5,
        "c14": {
          "after": "PRESUMED_SAME",
          "before": "PRESUMED_SAME",
        },
        "changed": 3,
        "newFalse": [],
        "recovered": [],
      }
    `);
    /** 🔴🔴 CPO 조건 — 원본 브랜드가 없는 C14 는 별칭을 써도 SAME 이 아니다 */
    expect(c14).not.toBeNull();
    expect(c14!.after).not.toBe("SAME");
    expect(newFalse).toEqual([]);
  });

  it("A-3 별칭 없이도 남는 브랜드 불일치 — 다른 별칭 후보가 활성 범위에 있는가", async () => {
    const mismatch: string[] = [];
    for (const p of activePairs().filter((x) => !x.derived)) {
      if (!p.origin.brand || !p.cand.brand) continue;
      if (!brandsCompatible(p.origin.brand, p.cand.brand)) mismatch.push(`${p.pid}(${p.label}) 「${p.origin.brand}」↔「${p.cand.brand}」`);
    }
    console.log("[ALIAS] 라벨 쌍 브랜드 불일치", JSON.stringify(mismatch));
    expect(mismatch).toMatchInlineSnapshot(`[]`);
  });
});
