/**
 * ════════════════════════════════════════════════════════════════════════════
 * S1 — **동일상품 정책 및 가격 집계 자격 정합성 «측정»** (CPO 지시 2026-12-12)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **측정 전용이다.** 운영 코드·판정·형성대·가격 자격 구조를 한 줄도 바꾸지 않는다.
 *    CPO 지시 2 — 「기존 D1/D2 관련 구현을 새로 개발하지 않는다」.
 *
 * 분모를 **섞지 않는다** — 이 파일이 쓰는 것은 `candidate_reviews` 영속 덤프
 * (`fixtures/mmse01-baseline.json` · 381행 / 122 스냅샷 / 2026-12-07)뿐이다.
 * 🔴 RODM 운영 측정의 「KR 후보 80 · PRESUMED 78」은 **다른 분모**(searchRun funnel ·
 *    P1 60회 실행)이므로 이 파일의 숫자와 합치지 않는다.
 *
 * 🔴 산출물 쓰기는 **`S1_WRITE=1` 일 때만** 한다(D-TEST-01 과 같은 규칙) — 그래야
 *    「테스트를 돌렸을 뿐」이라는 행위가 저장소를 바꾸지 않는다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractCodeLikeSlugSegment,
  extractCodeLikeTitleToken,
  extractLabeledProductCode,
  extractUrlSlug,
} from "@commerce/shared/src/product-facts";
import {
  isCeoConfirmedDifferent,
  isCeoConfirmedSame,
  isConfirmedSameForPrice,
  isPresumedSameForPrice,
  passesPriceEligibility,
  transientDisplayTier,
} from "@/app/pipeline/commerce/mi-same-candidates";
import type { GeminiTransientRow } from "@/app/pipeline/commerce/GeminiTransientCandidates";

const FIX = join(__dirname, "fixtures");
const OUT = join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..", "docs", "sprints");

interface Snap {
  snapshot_id: string;
  origin_brand: string | null;
  origin_sku: string | null;
  origin_title: string | null;
  origin_desc: string | null;
  source_url: string | null;
  shopify_type: string | null;
}
interface Row {
  snapshot_id: string | null;
  candidate_url: string;
  candidate_domain: string | null;
  candidate_title: string | null;
  market: string | null;
  price_amount: string | number | null;
  price_currency: string | null;
  price_status: string | null;
  system_verdict: string | null;
  match_truth: string | null;
  price_tier: string | null;
  blockers: unknown;
  match_reasons: unknown;
  human_verdict: string | null;
  source: string | null;
}
const base = JSON.parse(readFileSync(join(FIX, "mmse01-baseline.json"), "utf8")) as {
  totals: { rows: number; snapshots: number; domains: number; human_labeled: number }[];
  bySnapshot: Snap[];
  rows: Row[];
};
const ROWS = base.rows;
const SNAPS = base.bySnapshot;
const tally = <T extends string | number>(xs: T[]): Record<string, number> => {
  const m: Record<string, number> = {};
  for (const x of xs) m[String(x)] = (m[String(x)] ?? 0) + 1;
  return m;
};
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: string | number | null): number | null => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * 🔴 덤프 행을 **운영 행 모양** 으로 옮긴다 — 값을 만들지 않는다.
 *    `ceoConfirmed*` 는 운영에서 `candidate_reviews.human_verdict` 가 만드는 값이고,
 *    이 덤프가 **그 테이블의 덤프** 이므로 같은 칸을 그대로 쓴다.
 *    🔴 저장분은 blockers 와 conflicts 가 합쳐져 있다(`passesPriceEligibility` 주석) ⟹
 *       한 배열로 넘기고 그 함수가 둘을 같이 보게 둔다.
 */
const toRow = (r: Row): GeminiTransientRow => ({
  domain: r.candidate_domain ?? "",
  discoveredUrl: r.candidate_url,
  title: r.candidate_title,
  market: r.market,
  crossSellerVerdict: r.system_verdict,
  matchTruth: r.match_truth,
  priceTier: r.price_tier,
  priceAmount: num(r.price_amount),
  priceCurrency: r.price_currency,
  priceStatus: r.price_status,
  crossSellerBlockers: strs(r.blockers),
  matchReasons: strs(r.match_reasons),
  ceoConfirmedSame: r.human_verdict === "SAME",
  ceoConfirmedDifferent: r.human_verdict === "DIFFERENT",
});

/* ─────────────────────────────────────────────────────────────────────────────
 * B — PRESUMED_SAME 의 «생성 근거» 분해
 *
 * 🔴 CPO 지시 4 — 「PRESUMED_SAME 을 모두 브랜드+상품명 일치로 간주하지 않는다」.
 * 🔴 이 분류는 **`match_reasons` 문자열 유래** 다 — 축 객체가 아니다. 그 한계를
 *    숫자 옆에 같이 적는다. 그러나 그것이 이 영속 분모에서 **유일하게 남아 있는
 *    판정 근거 기록** 이다(RODM ⑥ ⒠ 의 「영속 칸이 없다」는 searchRun 축 이야기다).
 * ────────────────────────────────────────────────────────────────────────────*/
const CODE_MARKS = ["브랜드 품번 일치", "품번이 URL에 포함됨", "품번 부분 일치", "모델코드", "modelCode", "MODEL_CODE"];
const NAME_MARKS = ["핵심 상품명", "모델명 유사도"];
const BRAND_MARKS = ["브랜드 일치", "브랜드 별칭"];
const hasAny = (rs: string[], marks: string[]): boolean => rs.some((r) => marks.some((m) => r.includes(m)));
const evidenceShape = (r: Row): string => {
  const rs = strs(r.match_reasons);
  const code = hasAny(rs, CODE_MARKS);
  const name = hasAny(rs, NAME_MARKS);
  const brand = hasAny(rs, BRAND_MARKS);
  if (code && name) return "품번+상품명";
  if (code) return "품번";
  if (brand && name) return "브랜드+상품명";
  if (name) return "상품명만";
  if (brand) return "브랜드만";
  return "근거문자열 없음";
};

/* ─────────────────────────────────────────────────────────────────────────────
 * D — 한국어 구성(세트/N개입/N매/N종/묶음) 표기
 *
 * 🔴 **운영 `COMPOSITION_PATTERN` 을 바꾸지 않는다.** 그 패턴은 영문 전용이고
 *    `cross-seller.ts:549` 에 있다. 여기서 재는 것은 「한국어를 아는 규칙이 있었다면
 *    몇 건에서 발화하고, 그중 몇 건이 오탐이었겠는가」 하나다.
 * 🔴 그래서 이 상수는 **측정용 관찰자** 이고 운영 어휘가 아니다.
 * ────────────────────────────────────────────────────────────────────────────*/
const KO_COMPOSITION = /(세트|셋트|\d+\s*개입|\d+\s*매\b|\d+\s*종\s*(구성)?|묶음|묶음|기획\s*세트|\d+\s*팩)/;
const EN_COMPOSITION = /\b(\d+)\s*[-\s]?pack\b|\bpack of (\d+)\b|\bset\b|\bbundle\b|\bkit\b|\b(two|three)[- ]piece\b/i;
const koHit = (s: string | null): boolean => Boolean(s && KO_COMPOSITION.test(s));
const enHit = (s: string | null): boolean => Boolean(s && EN_COMPOSITION.test(s));

describe("S1 — 동일상품 정책·가격 집계 자격 정합성(측정 전용)", () => {
  const report: Record<string, unknown> = {};

  it("A-1 🔵 판정 구조의 실제 분포 — 섞지 않고 축별로 센다", () => {
    expect(base.totals[0]).toEqual({ rows: 381, snapshots: 122, domains: 33, human_labeled: 39 });

    const A = {
      market: tally(ROWS.map((r) => r.market ?? "null")),
      system_verdict: tally(ROWS.map((r) => r.system_verdict ?? "null")),
      match_truth: tally(ROWS.map((r) => r.match_truth ?? "null")),
      price_tier: tally(ROWS.map((r) => r.price_tier ?? "null")),
      human_verdict: tally(ROWS.map((r) => r.human_verdict ?? "null")),
      source: tally(ROWS.map((r) => r.source ?? "null")),
    };
    report.A = A;

    /** 🔴 고정값 — 다음 세션이 분모를 다시 세지 않게 못으로 박는다. */
    expect(A.system_verdict).toEqual({ SAME: 86, PRESUMED_SAME: 275, CONFLICT: 3, null: 17 });
    expect(A.match_truth).toEqual({ EXACT_IDENTIFIER: 15, STRONG_IDENTIFIER: 68, TEXT_CONFIRMED: 273, CONFLICT: 3, null: 22 });
    expect(A.market).toEqual({ KR: 41, OVERSEAS: 300, UNKNOWN: 18, null: 22 });
    expect(A.human_verdict).toEqual({ SAME: 23, DIFFERENT: 15, SIMILAR: 1, null: 342 });

    /** 🟢 표시 tier 는 `matchTruth` 가 **먼저** 다 — 그 사실을 운영 함수로 확인한다. */
    const tiers = tally(ROWS.map((r) => transientDisplayTier(toRow(r)) ?? "null"));
    report.A_displayTier = tiers;
    expect(tiers.SAME).toBe(86);
    expect(tiers.PRESUMED_SAME).toBe(275);

    /** 🔴 사람 판정이 시스템 판정과 **엇갈린 건** 을 따로 센다 — 덮지 않는다. */
    const humanVsSystem = tally(
      ROWS.filter((r) => r.human_verdict != null).map((r) => `${r.human_verdict}↔${transientDisplayTier(toRow(r)) ?? "null"}`),
    );
    report.A_humanVsSystem = humanVsSystem;
    expect(Object.values(humanVsSystem).reduce((a, b) => a + b, 0)).toBe(39);
  });

  it("B-1 🔴🔴 PRESUMED_SAME 275건은 «전부 브랜드+상품명» 이 아니다 — 근거를 분해한다", () => {
    const presumed = ROWS.filter((r) => r.system_verdict === "PRESUMED_SAME");
    expect(presumed.length).toBe(275);

    const shape = tally(presumed.map(evidenceShape));
    report.B_presumedEvidenceShape = shape;

    /**
     * 🔴 결과를 넘겨 읽지 않는다 — 「품번 축이 있는 보류」가 다수라면 D1 의
     *    「브랜드+상품명 ⟹ 집계 제외」를 그대로 적용하면 **품번 근거가 있는 후보까지**
     *    같이 빠진다. 그것이 CPO 가 경고한 바로 그 오해다.
     */
    const codeBearing = (shape["품번+상품명"] ?? 0) + (shape["품번"] ?? 0);
    const nameOnly = (shape["브랜드+상품명"] ?? 0) + (shape["상품명만"] ?? 0);
    report.B_summary = { codeBearing, nameOnly, total: presumed.length };
    expect(codeBearing + nameOnly + (shape["브랜드만"] ?? 0) + (shape["근거문자열 없음"] ?? 0)).toBe(275);

    /** 🔴 분류 한계를 계약으로 적어 둔다 — 문자열 유래이고 축 객체가 아니다. */
    const self = readFileSync(__filename, "utf8");
    expect(self).toContain("match_reasons` 문자열 유래");
  });

  it("C-1 🔵🔵 D1 반사실 — 「추정 형성대」를 국내 집계에서 빼면 무엇이 사라지는가", () => {
    const rows = ROWS.map(toRow);
    const kr = rows.filter((r) => r.market === "KR");

    const confirmed = kr.filter((r) => isConfirmedSameForPrice(r) && passesPriceEligibility(r));
    const presumed = kr.filter((r) => isPresumedSameForPrice(r));
    const excluded = kr.filter((r) => !confirmed.includes(r) && !presumed.includes(r));

    /** 🔴 통화별로만 집계한다 — 환산 금지(표준 §5.4). */
    const byCurrency = (xs: GeminiTransientRow[]): Record<string, { n: number; min: number; max: number }> => {
      const m: Record<string, { n: number; min: number; max: number }> = {};
      for (const r of xs) {
        const c = r.priceCurrency ?? "?";
        const a = r.priceAmount ?? null;
        if (a == null) continue;
        const cur = m[c] ?? { n: 0, min: a, max: a };
        cur.n += 1;
        cur.min = Math.min(cur.min, a);
        cur.max = Math.max(cur.max, a);
        m[c] = cur;
      }
      return m;
    };

    const C = {
      krRows: kr.length,
      현행_확정: { n: confirmed.length, byCurrency: byCurrency(confirmed) },
      현행_추정: { n: presumed.length, byCurrency: byCurrency(presumed) },
      자격미달: excluded.length,
      반사실_확정만: byCurrency(confirmed),
      ceo확정SAME: kr.filter(isCeoConfirmedSame).length,
      ceo확정DIFFERENT: kr.filter(isCeoConfirmedDifferent).length,
    };
    report.C = C;

    /** 🟢 겹치지 않는다 — 두 술어가 배타라는 운영 계약을 데이터로 확인한다. */
    expect(confirmed.filter((r) => presumed.includes(r)).length).toBe(0);
    expect(confirmed.length + presumed.length + excluded.length).toBe(kr.length);

    /** 🔴 집행하지 않았다 — 운영 함수를 부른 것뿐이고 집계 규칙을 바꾸지 않았다. */
    const srcPath = join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "mi-same-candidates.ts");
    const src = readFileSync(srcPath, "utf8");
    expect(src, "🔴🔴 가격 자격의 verdict 조건이 바뀌었다 — S1 은 정책을 집행하지 않는다").toContain(
      'if (tier !== "SAME" && tier !== "PRESUMED_SAME") return false;',
    );
  });

  it("D-1 🔵 D2 한국어 구성 표기 — 발화율과 오탐률(구조 변경 0)", () => {
    const originOf = new Map(SNAPS.map((s) => [s.snapshot_id, s]));
    const pairs = ROWS.filter((r) => r.snapshot_id != null && originOf.has(r.snapshot_id)).map((r) => ({
      r,
      o: originOf.get(r.snapshot_id as string) as Snap,
    }));

    const asym = (a: boolean, b: boolean): boolean => a !== b;
    const enFire = pairs.filter((p) => asym(enHit(p.o.origin_title), enHit(p.r.candidate_title)));
    const koFire = pairs.filter((p) => asym(koHit(p.o.origin_title), koHit(p.r.candidate_title)));
    const koOnly = koFire.filter((p) => !enFire.includes(p));

    const labeled = (xs: typeof pairs) => xs.filter((p) => p.r.human_verdict != null);
    const D = {
      pairs: pairs.length,
      영문규칙_비대칭: enFire.length,
      한국어규칙_비대칭: koFire.length,
      한국어만_새로발화: koOnly.length,
      한국어만_사람라벨: tally(labeled(koOnly).map((p) => p.r.human_verdict as string)),
      한국어_토큰_보유: {
        원상품: pairs.filter((p) => koHit(p.o.origin_title)).length,
        후보: pairs.filter((p) => koHit(p.r.candidate_title)).length,
      },
      예시: koOnly.slice(0, 6).map((p) => ({
        origin: p.o.origin_title,
        candidate: p.r.candidate_title,
        human: p.r.human_verdict,
        system: p.r.system_verdict,
      })),
    };
    report.D = D;

    /**
     * 🔴 「오탐률」의 정의를 적어 둔다 — 한국어 규칙이 **새로** 발화시킨 쌍 중
     *    사람이 **SAME** 이라고 한 것이 오탐이다(그 규칙이 정답을 제외할 것이기 때문).
     *    🔴 사람 라벨이 없는 쌍은 **측정불가** 이고 0 으로 세지 않는다.
     */
    const koSame = D.한국어만_사람라벨.SAME ?? 0;
    const koLabeled = Object.values(D.한국어만_사람라벨).reduce((a, b) => a + b, 0);
    report.D_오탐 = { 새로발화: koOnly.length, 사람라벨있음: koLabeled, 그중SAME: koSame, 측정불가: koOnly.length - koLabeled };

    /** 🔴 운영 패턴을 건드리지 않았다. */
    const csPath = join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..", "packages", "crawler", "src", "comparison-search", "cross-seller.ts");
    if (existsSync(csPath)) {
      const cs = readFileSync(csPath, "utf8");
      expect(cs, "🔴 운영 COMPOSITION 패턴에 한국어가 들어갔다 — S1 은 측정만 한다").not.toMatch(/COMPOSITION_PATTERN[\s\S]{0,200}세트/);
    }
  });

  it("E-1 🔴🔴 115 ↔ 112 — 원상품 품번 해석을 단계별로 분해한다", () => {
    const stage = SNAPS.map((s) => {
      const byDesc = extractLabeledProductCode(s.origin_desc);
      const byTitle = byDesc == null ? extractCodeLikeTitleToken(s.origin_title) : null;
      const bySlug = byDesc == null && byTitle == null ? extractCodeLikeSlugSegment(extractUrlSlug(s.source_url)) : null;
      return {
        snapshot_id: s.snapshot_id,
        byDesc,
        byTitle,
        bySlug,
        resolved: byDesc ?? byTitle ?? bySlug,
        dbSku: s.origin_sku,
      };
    });
    const E = {
      snapshots: SNAPS.length,
      resolved: stage.filter((x) => x.resolved != null).length,
      설명문: stage.filter((x) => x.byDesc != null).length,
      제목: stage.filter((x) => x.byTitle != null).length,
      slug: stage.filter((x) => x.bySlug != null).length,
      DB_sku_보유: stage.filter((x) => x.dbSku != null && String(x.dbSku).trim() !== "").length,
      미해석: stage.filter((x) => x.resolved == null).map((x) => x.snapshot_id),
    };
    report.E = E;

    /**
     * 🔴🔴 기존 단언(`115`)이 깨진 지점을 **단계로** 가른다. 세 숫자의 합이 전체 해석 수다.
     * 🔴 이 테스트는 「115 가 맞다 / 112 가 맞다」를 판정하지 않는다 — **어디서 갈렸는지**
     *    만 기록한다. 기준선 교정은 CPO 승인 사안이다(S0 D 표).
     */
    expect(E.설명문 + E.제목 + E.slug).toBe(E.resolved);
    expect(E.snapshots).toBe(122);
    /** 🟢 DB 칸과 운영 해석은 **다른 수** 다 — 둘을 같이 못으로 박는다(WU-153 교훈). */
    expect(E.DB_sku_보유).not.toBe(E.resolved);
  });

  it("Z 🟢 산출물 — `S1_WRITE=1` 일 때만 쓴다", () => {
    console.log(["", "=== S1 MEASUREMENT ===", JSON.stringify(report, null, 1)].join(String.fromCharCode(10)));
    const keys = Object.keys(report);
    expect(keys.length).toBeGreaterThanOrEqual(5);
    if (process.env.S1_WRITE === "1") {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, "SPRINT-01-MEASUREMENT.json"), JSON.stringify(report, null, 2), "utf8");
    }
    /** 🔴 게이트가 사라지면 FAIL — 이 파일이 조용히 쓰기 하니스가 되는 것을 막는다. */
    const self = readFileSync(__filename, "utf8");
    expect(self).toContain('process.env.S1_WRITE === "1"');
  });
});
