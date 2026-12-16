import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProductFacts } from "@commerce/shared";
import { confirmBrandCodeInEvidence, productFactsFromListing } from "@commerce/crawler";
import { decodeHtmlEntities } from "@commerce/crawler/src/comparison-search/html-entities";
import { extractCategoryTaxon } from "@commerce/crawler/src/comparison-search/match";
import { isBrandUnconfirmedBlocker } from "@commerce/crawler/src/comparison-search/brand-unconfirmed";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS 필수정보 수집 병목 진단(CPO 2026-12-16 · 조사 전용 · 운영 코드 0 · 네트워크 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 질문 셋:
 *   ① 품번의 원본/후보 누락을 지금 구분할 수 있는가 — 어디에 어떤 모양으로 남는가
 *   ② 상품명의 원본/후보 누락을 지금 구분할 수 있는가 — 「없다」와 「다르다」가 섞이는가
 *   ③ 필수정보가 «실제로 확보됐다면» 놓친 사람 SAME 이 얼마나 돌아오는가(상한 측정)
 *
 * 🔴 상품명 «구분 단위» 는 운영 cross-seller 의 제목 축과 같다 — 핵심 상품명 토큰에서
 *    상품유형어(extractCategoryTaxon)를 뺀 「구별어」. 그 집합이 비면 겹침 계산이
 *    의미가 없다(운영은 이 경우에도 NO_TITLE_OVERLAP 을 낸다 — 이것이 조사 대상이다).
 * 🔴 ③ 은 반사실이다. 「페이지에서 브랜드를 읽었다면」만 바꾸고 판정 규칙은 그대로 둔다.
 */

beforeAll(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("필수정보 진단: 상세 fetch 측정 불가");
  });
});
afterAll(() => vi.unstubAllGlobals());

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

const distinctive = (f: ProductFacts) => (f.coreTitleTokens ?? []).filter((t) => extractCategoryTaxon(t) === null);

type Side = "BOTH" | "SOURCE_MISSING" | "CANDIDATE_MISSING" | "NEITHER";
const side = (o: boolean, c: boolean): Side => (o && c ? "BOTH" : !o && !c ? "NEITHER" : !o ? "SOURCE_MISSING" : "CANDIDATE_MISSING");

async function diagnose(p: Pair) {
  const o = p.origin;
  const c = p.cand;
  const candCode = c.brandModelCode ?? confirmBrandCodeInEvidence(o.brandModelCode ?? null, { title: c.title ?? "", url: c.sourceUrl ?? "" });
  const j = await judge(o, c, p.domain);
  const oName = distinctive(o);
  const cName = distinctive(c);
  const noOverlap = j.blockers.includes("NO_TITLE_OVERLAP");
  return {
    ...p,
    j,
    brand: side(Boolean(o.brand), Boolean(c.brand)),
    code: side(Boolean(o.brandModelCode), Boolean(candCode)),
    name: side(oName.length > 0, cName.length > 0),
    /** 🔴 「겹침 없음」이 «한쪽이 비어서» 생겼는가, «둘 다 있는데 달라서» 생겼는가 */
    noOverlapCause: !noOverlap ? null : oName.length === 0 || cName.length === 0 ? "EMPTY_SIDE" : "REAL_DIFFERENCE",
    oName,
    cName,
  };
}

const tally = (xs: string[]) => {
  const t: Record<string, number> = {};
  for (const x of xs) t[x] = (t[x] ?? 0) + 1;
  return Object.fromEntries(Object.entries(t).sort());
};

describe("KIDS 필수정보 수집 병목 진단", () => {
  it("D-1 필드별 원본/후보 존재 분포 — 활성 쌍 전부(라벨 + 파생)", async () => {
    const rows = await Promise.all(activePairs().map(diagnose));
    const labeled = rows.filter((r) => !r.derived);
    const dist = {
      pairs: rows.length,
      labeled: labeled.length,
      brand: tally(labeled.map((r) => r.brand)),
      code: tally(labeled.map((r) => r.code)),
      name: tally(labeled.map((r) => r.name)),
    };
    console.log("[DIAG] 라벨 쌍 필드 분포", JSON.stringify(dist));
    expect(dist).toMatchInlineSnapshot(`
      {
        "brand": {
          "BOTH": 14,
          "CANDIDATE_MISSING": 3,
          "NEITHER": 1,
          "SOURCE_MISSING": 4,
        },
        "code": {
          "BOTH": 10,
          "CANDIDATE_MISSING": 12,
        },
        "labeled": 22,
        "name": {
          "BOTH": 22,
        },
        "pairs": 90,
      }
    `);
  });

  it("D-2 품번 누락은 판정 산출에 «흔적이 없다» — 사유도 쪽도 남지 않는다", async () => {
    const rows = await Promise.all(activePairs().map(diagnose));
    const missing = rows.filter((r) => !r.derived && r.code !== "BOTH");
    /** 🔴 품번이 비어도 blocker 는 생기지 않는다(운영 compareModelCode → "unavailable" · 충돌 아님). */
    const traces = tally(missing.map((r) => r.j.blockers.filter((b) => b.includes("MODEL_CODE")).join("+") || "(흔적 없음)"));
    console.log("[DIAG] 품번 누락 쌍", missing.length, "흔적", JSON.stringify(traces), "쪽", JSON.stringify(tally(missing.map((r) => r.code))));
    expect(traces).toMatchInlineSnapshot(`
      {
        "(흔적 없음)": 12,
      }
    `);
  });

  it("D-3 🔴 상품명 「겹침 없음」의 원인 — 비어서인가 달라서인가", async () => {
    const rows = await Promise.all(activePairs().map(diagnose));
    const hits = rows.filter((r) => r.noOverlapCause !== null);
    for (const r of hits)
      console.log(
        `[DIAG] NO_TITLE_OVERLAP ${r.pid} ${r.label}${r.derived ? "(파생)" : ""} | 원인 ${r.noOverlapCause} | 원본 구별어 [${r.oName.join(",")}] | 후보 구별어 [${r.cName.join(",")}] | 후보 제목 「${r.cand.title}」 | 판정 ${r.j.verdict}`,
      );
    const byCause = {
      labeled: tally(hits.filter((r) => !r.derived).map((r) => `${r.noOverlapCause}/${r.label}`)),
      derived: tally(hits.filter((r) => r.derived).map((r) => `${r.noOverlapCause}/${r.label}`)),
    };
    console.log("[DIAG] 겹침 없음 원인", JSON.stringify(byCause));
    expect(byCause).toMatchInlineSnapshot(`
      {
        "derived": {
          "REAL_DIFFERENCE/DIFFERENT": 14,
        },
        "labeled": {
          "REAL_DIFFERENCE/DIFFERENT": 1,
        },
      }
    `);
  });

  it("D-4 반사실(상한) — 후보/원본 페이지에서 브랜드를 «읽었다면» 놓친 사람 SAME 과 거짓 SAME 은", async () => {
    /**
     * 🔴 「읽었다면」의 값 = 원본 쪽 브랜드(Bobo Choses). 활성 범위는 전부 Bobo Choses 원본이다.
     * 🔴 브랜드가 비어 있는 후보에만 채운다 — 이미 읽은 브랜드는 그대로 둔다(불일치를 지우지 않는다).
     * 🔴 사람 DIFFERENT·파생 쌍에도 «똑같이» 채운다 — 회수만 세고 거짓 SAME 을 빼먹지 않기 위해서다.
     */
    const BRAND = "Bobo Choses";
    const rows = await Promise.all(activePairs().map(diagnose));
    const out: { pid: string; label: string; derived: boolean; before: string | null; after: string | null; filled: string }[] = [];
    for (const r of rows) {
      const fillO = !r.origin.brand;
      const fillC = !r.cand.brand;
      if (!fillO && !fillC) continue;
      const o = fillO ? ({ ...r.origin, brand: BRAND } as ProductFacts) : r.origin;
      const c = fillC ? ({ ...r.cand, brand: BRAND } as ProductFacts) : r.cand;
      const after = await judge(o, c, r.domain);
      out.push({ pid: r.pid, label: r.label, derived: r.derived, before: r.j.verdict, after: after.verdict, filled: [fillO && "원본", fillC && "후보"].filter(Boolean).join("+") });
    }
    for (const x of out) console.log(`[DIAG] 브랜드 채움 ${x.pid} ${x.label}${x.derived ? "(파생)" : ""} | 채운 쪽 ${x.filled} | ${x.before} → ${x.after}`);
    const summary = {
      filledPairs: out.length,
      humanSameRecovered: out.filter((x) => !x.derived && x.label === "SAME" && x.before !== "SAME" && x.after === "SAME").map((x) => x.pid),
      newFalseSame: out.filter((x) => x.label === "DIFFERENT" && x.before !== "SAME" && x.after === "SAME").map((x) => x.pid),
    };
    console.log("[DIAG] 브랜드 채움 요약", JSON.stringify(summary));
    expect(summary).toMatchInlineSnapshot(`
      {
        "filledPairs": 32,
        "humanSameRecovered": [
          "S1/C27",
          "S3/C11",
          "S3/C37",
        ],
        "newFalseSame": [],
      }
    `);
    /** 🔴 공허한 통과 금지 — 채운 쌍이 있어야 이 반사실이 무언가를 잰다 */
    expect(out.length).toBeGreaterThan(0);
    /** 🔴 판정 규칙은 그대로다 — 이 반사실은 brand 칸만 바꿨다 */
    expect(out.every((x) => !isBrandUnconfirmedBlocker(x.after ?? ""))).toBe(true);
  });

  it("D-5 반사실 — 후보 제목의 HTML 엔티티를 운영 디코더로 풀었다면(GT 저장분은 MI-RW-01 디코딩 수정 «이전» 추출이다)", async () => {
    /**
     * 🔴 운영 경로는 이미 디코딩한다(`product-url-facts.ts` titleFromHtml → decodeHtmlEntities · MI-RW-01).
     *    GT fixture 는 그 전에 저장된 제목이라 `&ndash;`·`&auml;` 가 토큰으로 남아 있다.
     * 🔴 바꾸는 것은 title · coreTitleTokens 둘뿐 — 운영 후보 facts 생산자(productFactsFromListing)로 다시 만든다.
     */
    const rows = await Promise.all(activePairs().map(diagnose));
    const out: { pid: string; label: string; derived: boolean; before: string | null; after: string | null }[] = [];
    for (const r of rows) {
      const raw = r.cand.title ?? "";
      const decoded = decodeHtmlEntities(raw);
      if (decoded === raw) continue;
      const rebuilt = productFactsFromListing({ title: decoded, url: r.cand.sourceUrl ?? "", brand: r.cand.brand ?? null });
      const c = { ...r.cand, title: decoded, coreTitleTokens: rebuilt.coreTitleTokens } as ProductFacts;
      const after = await judge(r.origin, c, r.domain);
      console.log(`[DIAG] 엔티티 디코딩 ${r.pid} ${r.label}${r.derived ? "(파생)" : ""} | 「${decoded}」 ${JSON.stringify(rebuilt.coreTitleTokens)} | ${r.j.verdict} → ${after.verdict}`);
      out.push({ pid: r.pid, label: r.label, derived: r.derived, before: r.j.verdict, after: after.verdict });
    }
    const summary = {
      decodedPairs: out.length,
      humanSameRecovered: out.filter((x) => !x.derived && x.label === "SAME" && x.before !== "SAME" && x.after === "SAME").map((x) => x.pid),
      newFalseSame: out.filter((x) => x.label === "DIFFERENT" && x.before !== "SAME" && x.after === "SAME").map((x) => x.pid),
    };
    console.log("[DIAG] 엔티티 디코딩 요약", JSON.stringify(summary));
    expect(summary).toMatchInlineSnapshot(`
      {
        "decodedPairs": 10,
        "humanSameRecovered": [],
        "newFalseSame": [],
      }
    `);
    expect(out.length).toBeGreaterThan(0);
  });

  it("D-6 C14 — 원본 브랜드를 채워도 후보 브랜드 표기(「BOBOCHOSES ボボショーズ」)가 일치로 읽히지 않는다", async () => {
    const p = activePairs().find((x) => x.pid === "S6/C14")!;
    const o = { ...p.origin, brand: "Bobo Choses" } as ProductFacts;
    const onlyOrigin = await judge(o, p.cand, p.domain);
    const both = await judge(o, { ...p.cand, brand: "Bobo Choses" } as ProductFacts, p.domain);
    /** 🔴 같은 후보 표기 정규화를 다른 원본(파생 DIFFERENT)에도 적용 — 거짓 SAME 이 열리는가 */
    const derived: string[] = [];
    for (const q of activePairs().filter((x) => x.derived && x.pid.endsWith("/C14"))) {
      const oq = q.origin.brand ? q.origin : ({ ...q.origin, brand: "Bobo Choses" } as ProductFacts);
      derived.push(`${q.pid}=${(await judge(oq, { ...q.cand, brand: "Bobo Choses" } as ProductFacts, q.domain)).verdict}`);
    }
    console.log("[DIAG] C14 후보 표기 정규화 · 파생", derived.join(" "));
    expect(derived.every((d) => !d.endsWith("=SAME"))).toBe(true);
    expect(derived.length).toBeGreaterThan(0);
    console.log("[DIAG] C14 원본만 채움", JSON.stringify(onlyOrigin), "| 후보 표기까지 정규화", JSON.stringify(both));
    expect({ onlyOrigin: [onlyOrigin.verdict, onlyOrigin.blockers], both: [both.verdict, both.identityBasis, both.eligibility] }).toMatchInlineSnapshot(`
      {
        "both": [
          "SAME",
          "BRAND_CODE_NAME",
          "INCLUDED",
        ],
        "onlyOrigin": [
          "PRESUMED_SAME",
          [
            "BRAND_MISMATCH",
          ],
        ],
      }
    `);
  });
});
