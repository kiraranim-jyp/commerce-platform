import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProductFacts } from "@commerce/shared";
import { ACTIVE_SAME05_PAIRS } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 C14-HOLD-NEXT-01 — 기록된 «실제 페이지» 근거로 사람 SAME 실제 회복 측정(오프라인 · 운영 코드 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 근거 출처: `docs/identity-gt-master/STEP4-EVIDENCE.json`
 *   IDENTITY-GT-EVIDENCE-MASTER-REVIEW-01 Step 4 — 후보 70곳을 **운영 추출기로 실제 fetch** 한 기록
 *   (HTML 바이트 수 · fetch 경로 · 필드별 수집 상태 A/B/C/D · 수집값 · 출처 자리).
 * 🔴 «A_PRESENT_AND_COLLECTED»(운영 추출기가 실제로 읽은 값)만 쓴다. B/C/D 는 아무것도 바꾸지 않는다.
 * 🔴 바꾸는 칸은 브랜드 · 품번 둘뿐이다. 제목은 그 기록이 토큰화 이전 문자열이라 손대지 않는다
 *    (KIDS fixture 의 제목·토큰 그대로) — 제목 차이로 생길 회복은 «세지 않는다».
 * 🔴 원본 쪽은 바꾸지 않는다(그 기록은 후보 70곳만 있다). C14 HOLD 유지.
 * 🔴 판정 규칙·별칭·threshold 0. 같은 갱신을 사람 DIFFERENT·파생 쌍에도 똑같이 적용해 거짓 SAME 을 같이 센다.
 */

beforeAll(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("기록 근거 재판정: 네트워크 0");
  });
});
afterAll(() => vi.unstubAllGlobals());

type Field = { state: string; collected: unknown; via: string | null };
type EvidenceRow = { url: string; key: string; factsStatus: string; fetchPath: string; rawNote: string; fields: Record<string, Field> };
const EVIDENCE = JSON.parse(
  readFileSync(join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..", "docs", "identity-gt-master", "STEP4-EVIDENCE.json"), "utf8"),
) as { _wu: string; rows: EvidenceRow[] };

/** 그 기록의 key 와 같은 모양 — 소문자 · 프로토콜·www 제거 · 경로+쿼리 */
const keyOf = (url: string) => url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
const byKey = new Map<string, EvidenceRow>();
for (const r of EVIDENCE.rows) if (!byKey.has(r.key)) byKey.set(r.key, r);
const evidenceFor = (url: string | null | undefined) => (url ? byKey.get(keyOf(url)) ?? null : null);

const collected = (row: EvidenceRow | null, field: string): string | null => {
  const f = row?.fields[field];
  return f && f.state === "A_PRESENT_AND_COLLECTED" && typeof f.collected === "string" && f.collected.trim() ? f.collected.trim() : null;
};

type Pair = { pid: string; label: string; derived: boolean; origin: ProductFacts; cand: ProductFacts; domain: string; url: string };
function activePairs(): Pair[] {
  const labeled = ACTIVE_SAME05_PAIRS.filter((p) => p.human === "SAME" || p.human === "DIFFERENT");
  const out: Pair[] = labeled.map((p) => ({ pid: `${p.searchId}/${p.id}`, label: p.human, derived: false, origin: SAME05_ORIGIN_FACTS.get(p.searchId)!, cand: p.facts, domain: p.domain, url: p.url }));
  const origins = [...new Set(ACTIVE_SAME05_PAIRS.map((p) => p.searchId))];
  for (const p of labeled.filter((x) => x.human === "SAME"))
    for (const o of origins)
      if (o !== p.searchId) out.push({ pid: `${o}/${p.id}`, label: "DIFFERENT", derived: true, origin: SAME05_ORIGIN_FACTS.get(o)!, cand: p.facts, domain: p.domain, url: p.url });
  return out;
}

async function rejudgeAll() {
  const rows: { pid: string; label: string; derived: boolean; evidence: string; changed: string[]; before: string | null; after: string | null; afterBlockers: string[]; afterEligibility: string }[] = [];
  for (const p of activePairs()) {
    /** 🔴 GT 라벨이 붙은 URL 을 먼저 본다 — facts.sourceUrl 은 로케일/리다이렉트 변형일 수 있다(S3-1 실측). */
    const ev = evidenceFor(p.url) ?? evidenceFor(p.cand.sourceUrl);
    const brand = collected(ev, "brand");
    const code = collected(ev, "modelCode");
    const changed: string[] = [];
    const c = { ...p.cand } as ProductFacts & { brand: string | null; brandModelCode: string | null };
    if (brand && brand !== p.cand.brand) {
      c.brand = brand;
      changed.push(`brand ${p.cand.brand ?? "∅"}→${brand}`);
    }
    if (code && code !== p.cand.brandModelCode) {
      c.brandModelCode = code;
      changed.push(`code ${p.cand.brandModelCode ?? "∅"}→${code}`);
    }
    const before = await judge(p.origin, p.cand, p.domain);
    const after = changed.length ? await judge(p.origin, c, p.domain) : before;
    rows.push({
      pid: p.pid, label: p.label, derived: p.derived,
      evidence: ev ? `${ev.factsStatus}/${ev.fetchPath}/${ev.rawNote}` : "기록 없음",
      changed, before: before.verdict, after: after.verdict, afterBlockers: after.blockers, afterEligibility: after.eligibility,
    });
  }
  return rows;
}

describe("KIDS — 기록된 실제 페이지 근거로 재판정", () => {
  it("E-1 근거 범위 — 사람 SAME 9건 각각에 실제 fetch 기록이 있는가", async () => {
    const rows = await rejudgeAll();
    const missed = rows.filter((r) => !r.derived && r.label === "SAME" && r.before !== "SAME");
    for (const r of missed) console.log(`[REC] ${r.pid} | 기록 ${r.evidence} | 갱신 ${r.changed.join(", ") || "없음"} | ${r.before} → ${r.after} [${r.afterBlockers}] ${r.afterEligibility}`);
    expect(missed.map((r) => r.pid).sort()).toEqual(["S1/C27", "S1/S1-1", "S1/S1-4", "S1/S1-7", "S2/S2-1", "S3/C11", "S3/C37", "S3/S3-1", "S6/C14"]);
    expect(Object.fromEntries(missed.map((r) => [r.pid, r.evidence.split("/")[0]]))).toMatchInlineSnapshot(`
      {
        "S1/C27": "OK",
        "S1/S1-1": "OK",
        "S1/S1-4": "OK",
        "S1/S1-7": "OK",
        "S2/S2-1": "OK",
        "S3/C11": "OK",
        "S3/C37": "OK",
        "S3/S3-1": "UNREACHABLE",
        "S6/C14": "OK",
      }
    `);
  });

  it("E-2 🔴 실제 회복(기록 근거) · 거짓 SAME — 활성 쌍 전부(라벨 + 파생)", async () => {
    const rows = await rejudgeAll();
    const summary = {
      evidenceRows: EVIDENCE.rows.length,
      pairs: rows.length,
      pairsWithEvidence: rows.filter((r) => r.evidence !== "기록 없음").length,
      pairsRefreshed: rows.filter((r) => r.changed.length).length,
      humanSameRecovered: rows.filter((r) => !r.derived && r.label === "SAME" && r.before !== "SAME" && r.after === "SAME").map((r) => r.pid),
      humanSameLost: rows.filter((r) => !r.derived && r.label === "SAME" && r.before === "SAME" && r.after !== "SAME").map((r) => r.pid),
      newFalseSame: rows.filter((r) => r.label === "DIFFERENT" && r.before !== "SAME" && r.after === "SAME").map((r) => r.pid),
      /** 🟢 기존 거짓 SAME 이 실제 근거로 바로잡힌 쌍 */
      falseSameCorrected: rows.filter((r) => r.label === "DIFFERENT" && r.before === "SAME" && r.after !== "SAME").map((r) => r.pid),
      humanSameReproduced: {
        before: rows.filter((r) => !r.derived && r.label === "SAME" && r.before === "SAME").length,
        after: rows.filter((r) => !r.derived && r.label === "SAME" && r.after === "SAME").length,
        of: rows.filter((r) => !r.derived && r.label === "SAME").length,
      },
      labeledFalseSame: {
        before: rows.filter((r) => !r.derived && r.label === "DIFFERENT" && r.before === "SAME").length,
        after: rows.filter((r) => !r.derived && r.label === "DIFFERENT" && r.after === "SAME").length,
      },
    };
    for (const r of rows.filter((x) => x.changed.length && x.before !== x.after))
      console.log(`[REC] 변화 ${r.pid} ${r.label}${r.derived ? "(파생)" : ""} | ${r.changed.join(", ")} | ${r.before} → ${r.after} ${r.afterEligibility}`);
    console.log("[REC] 요약", JSON.stringify(summary));
    expect(summary).toMatchInlineSnapshot(`
      {
        "evidenceRows": 70,
        "falseSameCorrected": [
          "S1/S1-6",
        ],
        "humanSameLost": [],
        "humanSameRecovered": [
          "S1/C27",
        ],
        "humanSameReproduced": {
          "after": 9,
          "before": 8,
          "of": 17,
        },
        "labeledFalseSame": {
          "after": 0,
          "before": 1,
        },
        "newFalseSame": [],
        "pairs": 90,
        "pairsRefreshed": 16,
        "pairsWithEvidence": 90,
      }
    `);
    /** 🔴 거짓 SAME 은 0 이어야 회복을 성과로 인정한다 */
    expect(summary.newFalseSame).toEqual([]);
    /** 🔴 공허한 통과 금지 */
    expect(summary.pairsWithEvidence).toBeGreaterThan(0);
  });

  it("E-3 기록의 성질 — A(수집됨)가 아닌 칸은 값이 비어 있다 ⟹ 「A 만 쓴다」가 실제로 값을 걸러내지 않는다", () => {
    const nonA = EVIDENCE.rows.flatMap((r) => Object.values(r.fields)).filter((f) => f.state !== "A_PRESENT_AND_COLLECTED");
    expect(nonA.length).toBeGreaterThan(0);
    expect(nonA.filter((f) => typeof f.collected === "string" && f.collected.trim()).length).toBe(0);
  });
});
