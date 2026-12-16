import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  type DomesticAggregationBasis,
  type DomesticAggregationBasisSource,
  DOMESTIC_AGGREGATION_EXCLUSION_REASON,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationBasis,
  resolveDomesticAggregationProvenance,
} from "../domestic-price-aggregation-basis";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 V8 PART 7 — **근거축 출처 + 영속 배선 계약**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 이 파일이 고치는 결함을 먼저 적는다 — 운영의 `verified = true` 는 **사람이
 *    누른 것이 아니다**. `decideCandidateEvidence` 의 `auto_confirm`(엔진)이 세운다
 *    (운영 실측 54/54). 그런데 해석기가 `verified` 를 **먼저** 보아 식별자 근거 행을
 *    「판매자 확정」으로 적고 있었다 ⟹ **신뢰 수준이 조용히 올라간 기록** 이다.
 *
 * 🔴 **자격 결과는 바뀌지 않는다** — 그것을 계약으로 잠근다(아래 ⑨⑩).
 */

const REPO = path.join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..");
const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
const read = (rel: string) => strip(readFileSync(path.join(REPO, rel), "utf8"));

const RUNNER = "apps/admin/src/app/api/price-history/_lib/run-domestic-price-check.ts";
const LINK = "apps/admin/src/app/api/domestic-price-sources/_lib/domestic-product-link.ts";
const MI = "apps/admin/src/app/api/price-history/_lib/market-intelligence.ts";
const DRAFT = "docs/project-management/reports/V7-MIGRATION-084-DRAFT.sql";

describe("V8 A. 근거 우선 · 출처 구분", () => {
  it("① 🔵 식별자 근거 + `verified` → **CODE_CONFIRMED / JUDGEMENT_EVIDENCE**", () => {
    /** 🔴 이것이 v6 보고서가 틀렸던 자리다 — 전에는 `SELLER_CONFIRMED` 가 나왔다. */
    for (const truth of ["EXACT_IDENTIFIER", "STRONG_IDENTIFIER"] as const) {
      const p = resolveDomesticAggregationProvenance({ matchTruth: truth, verified: true });
      expect(p.basis, truth).toBe<DomesticAggregationBasis>("CODE_CONFIRMED");
      expect(p.source, truth).toBe<DomesticAggregationBasisSource>("JUDGEMENT_EVIDENCE");
    }
  });

  it("② 🔴 `verified` **단독** → SELLER_CONFIRMED / **JUDGEMENT_AUTO_CONFIRM**(사람 아님)", () => {
    const p = resolveDomesticAggregationProvenance({ matchTruth: null, verified: true });
    expect(p.basis).toBe<DomesticAggregationBasis>("SELLER_CONFIRMED");
    expect(p.source).toBe<DomesticAggregationBasisSource>("JUDGEMENT_AUTO_CONFIRM");
    /** 🔴 **사람 확인으로 적지 않는다** — 이 한 줄이 이 WU 의 요지다. */
    expect(p.source).not.toBe<DomesticAggregationBasisSource>("SELLER_REVIEW");
  });

  it("③ 🟢 사람이 동일상품으로 확정 → SELLER_CONFIRMED / **SELLER_REVIEW**", () => {
    const p = resolveDomesticAggregationProvenance({ matchTruth: "TEXT_CONFIRMED", ceoConfirmedSame: true });
    expect(p.basis).toBe<DomesticAggregationBasis>("SELLER_CONFIRMED");
    expect(p.source).toBe<DomesticAggregationBasisSource>("SELLER_REVIEW");
  });

  it("④ 🔴 사람의 「다른 상품」이 **가장 먼저** 다(식별자 근거보다 우선)", () => {
    const p = resolveDomesticAggregationProvenance({
      matchTruth: "EXACT_IDENTIFIER",
      verified: true,
      ceoConfirmedSame: true,
      ceoConfirmedDifferent: true,
      axes: [{ axis: "MODEL_CODE", points: 3 }],
    });
    expect(p.basis).toBe<DomesticAggregationBasis>("SELLER_DIFFERENT");
    expect(p.source).toBe<DomesticAggregationBasisSource>("SELLER_REVIEW");
    expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(false);
  });

  it("⑤ 🔵 [MI-D1-P3-ALIGN 정책 변경] 보류(TEXT_CONFIRMED) + **MODEL_CODE 축** → NAME_ONLY(집계 제외)", () => {
    /**
     * 🔵 정책 변경 이력 — 원래 기대값은 CODE_CONFIRMED 였다(S1 D-SAME-02 ⒜).
     * 🔴 CPO 승인(2026-12-13 · MI-D1-P3-ALIGN)으로 뒤집었다 — 판정 엔진이 보류한 TEXT 등급을
     *    품번 축만으로 다시 집계하지 않는다. 근거·영향은 s2-1 ③ 과 같다.
     */
    const p = resolveDomesticAggregationProvenance({
      matchTruth: "TEXT_CONFIRMED",
      axes: [{ axis: "TITLE", points: 2 }, { axis: "MODEL_CODE", points: 3 }],
    });
    expect(p.basis).toBe<DomesticAggregationBasis>("NAME_ONLY");
    expect(p.source).toBe<DomesticAggregationBasisSource>("JUDGEMENT_EVIDENCE");
    expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(false);
  });

  it("⑥ 🔴 보류 + 축에 품번이 **없다** → NAME_ONLY(집계 제외)", () => {
    const p = resolveDomesticAggregationProvenance({
      matchTruth: "TEXT_CONFIRMED",
      axes: [{ axis: "TITLE", points: 2 }],
    });
    expect(p.basis).toBe<DomesticAggregationBasis>("NAME_ONLY");
    expect(qualifiesForDomesticPriceAggregation(p.basis)).toBe(false);
    expect(DOMESTIC_AGGREGATION_EXCLUSION_REASON.NAME_ONLY).toContain("품번");
  });

  it("⑦ 🔴 볼 것이 **아예 없으면** `UNRESOLVED` 다 — 「근거를 보고 없다」와 다른 말이다", () => {
    const p = resolveDomesticAggregationProvenance({ matchTruth: null });
    expect(p.basis).toBe<DomesticAggregationBasis>("NOT_SAME");
    expect(p.source).toBe<DomesticAggregationBasisSource>("UNRESOLVED");
  });

  it("⑧ 🟢 근거를 보고 아니라고 판단한 경우는 `JUDGEMENT_EVIDENCE` 다", () => {
    for (const truth of ["SIMILAR", "CONFLICT", "INSUFFICIENT_EVIDENCE"] as const) {
      const p = resolveDomesticAggregationProvenance({ matchTruth: truth });
      expect(p.basis, truth).toBe<DomesticAggregationBasis>("NOT_SAME");
      expect(p.source, truth).toBe<DomesticAggregationBasisSource>("JUDGEMENT_EVIDENCE");
    }
    /** 🔴 축이 **있는데** 품번이 없는 경우도 「봤다」다. */
    expect(resolveDomesticAggregationProvenance({ matchTruth: null, axes: [] }).source).toBe<DomesticAggregationBasisSource>(
      "JUDGEMENT_EVIDENCE",
    );
  });
});

describe("V8 B. 자격 결과 불변", () => {
  it("⑨ 🔴 자격을 주는 basis 는 **둘뿐** 이다(출처와 무관)", () => {
    const all: DomesticAggregationBasis[] = [
      "CODE_CONFIRMED",
      "SELLER_CONFIRMED",
      "NAME_ONLY",
      "NOT_SAME",
      "SELLER_DIFFERENT",
    ];
    expect(all.filter(qualifiesForDomesticPriceAggregation)).toEqual(["CODE_CONFIRMED", "SELLER_CONFIRMED"]);
  });

  it("⑩ 🔴🔴 **출처가 자격을 바꾸지 않는다** — 같은 basis 면 같은 자격이다", () => {
    /**
     * 🔴 출처는 **기록** 이고 게이트가 아니다. 그래서 `JUDGEMENT_AUTO_CONFIRM`(엔진)과
     *    `SELLER_REVIEW`(사람)가 같은 basis 를 낼 때 집계 결과가 갈리지 않는다.
     *    🟢 이 WU 가 「정확도만 바꾸고 숫자는 그대로」인 근거다.
     */
    const engine = resolveDomesticAggregationProvenance({ matchTruth: null, verified: true });
    const human = resolveDomesticAggregationProvenance({ matchTruth: null, ceoConfirmedSame: true });
    expect(engine.source).not.toBe(human.source);
    expect(engine.basis).toBe(human.basis);
    expect(qualifiesForDomesticPriceAggregation(engine.basis)).toBe(qualifiesForDomesticPriceAggregation(human.basis));
  });

  it("⑪ 🟢 얇은 껍데기가 **같은 판단** 을 돌려준다(사본 금지)", () => {
    for (const input of [
      { matchTruth: "EXACT_IDENTIFIER" as const, verified: true },
      { matchTruth: "TEXT_CONFIRMED" as const },
      { matchTruth: null },
      { matchTruth: null, verified: true },
      { matchTruth: "SIMILAR" as const, ceoConfirmedDifferent: true },
    ]) {
      expect(resolveDomesticAggregationBasis(input)).toBe(resolveDomesticAggregationProvenance(input).basis);
    }
  });
});

describe("V8 C. 영속 배선", () => {
  it("⑫ 🔵 upsert 가 **호출부가 준 값만** 두 칸에 적는다(계산 0)", () => {
    const SRC = read(LINK);
    expect(SRC).toContain("if (input.aggregationBasis !== undefined) {");
    expect(SRC).toContain("row.aggregation_basis = input.aggregationBasis;");
    expect(SRC).toContain("row.aggregation_basis_source = input.aggregationBasisSource ?? null;");
    /** 🔴 저장 계층은 **판단하지 않는다** — 해석기를 부르지 않는다. */
    expect(SRC).not.toContain("resolveDomesticAggregationProvenance");
    expect(SRC).not.toContain("resolveDomesticAggregationBasis(");
  });

  it("⑬ 🔵 **084 미적용 환경 폴백** — 칸이 없으면 빼고 재시도한다(링크 저장이 우선)", () => {
    const SRC = read(LINK);
    const at = SRC.indexOf('"aggregation_basis" in row');
    expect(at).toBeGreaterThan(-1);
    const near = SRC.slice(at - 200, at + 400);
    expect(near).toContain("isMissingColumnError");
    expect(near).toContain("delete row.aggregation_basis;");
    expect(near).toContain("delete row.aggregation_basis_source;");
    /** 🔴 폴백은 **「컬럼이 없을 때」에만** 돈다 — 아무 오류에서나 칸을 버리지 않는다. */
    expect(SRC).not.toContain("if (attempt === 0) { delete row.aggregation_basis");
  });

  it("⑭ 🔴🔴 **transient 와 영속이 같은 산출을 쓴다**(한 번 계산)", () => {
    const SRC = read(RUNNER);
    /** 🟢 계산은 **한 번** 이다(주석을 벗긴 소스에서 호출 1회 · import 는 괄호가 없다). */
    expect(SRC.split("resolveDomesticAggregationProvenance(").length - 1).toBe(1);
    expect(SRC).toContain("const aggregationProvenance = resolveDomesticAggregationProvenance({");
    /** 🟢 그리고 **두 경로가 그 값을 참조** 한다. */
    expect(SRC).toContain("domesticAggregationBasis: aggregationProvenance.basis,");
/** 🔵 세션 5 — 같은 산출을 **저장 경계**(084 check 밖 값 ⟹ null · 위장 금지)를 거쳐 넘긴다. 산출은 여전히 한 번이다. */
    expect(SRC).toContain("aggregationBasis: storableAggregationBasis(aggregationProvenance.basis),");
    expect(SRC).toContain("aggregationBasisSource: aggregationProvenance.source,");
    /** 🔴 축을 넘겨야 「브랜드+품번+상품명」이 두 경로에서 같은 답이 된다. */
    const at = SRC.indexOf("const aggregationProvenance");
    expect(SRC.slice(at, at + 400)).toContain("axes: best.crossSellerAxes");
  });

  it("⑮ 🔵 읽는 쪽은 **저장값 우선 · null 이면 재계산**(backfill 0)", () => {
    const SRC = read(MI);
    /** 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — 읽기 쪽 재계산 owner 가 `resolveStoredLinkAggregationBasis` 로 옮겨졌다(저장 verdict SAME 을 함께 읽는다 · 판단은 여전히 `resolveDomesticAggregationProvenance` 하나). */
    expect(SRC).toMatch(/l\.aggregationBasis \?\?\s*resolveStoredLinkAggregationBasis\(\{\s*matchTruth: l\.matchTruth,\s*verified: l\.verified,\s*crossSellerVerdict: l\.crossSellerVerdict,\s*\}\)/);
    /** 🔴 `null` 을 「자격 없음」으로 읽지 않는다 — 그러면 기존 90행이 전부 제외된다. */
    expect(SRC).not.toContain('l.aggregationBasis ?? "NOT_SAME"');
    expect(SRC).not.toContain("l.aggregationBasis === null ? \"NOT_SAME\"");
  });

  it("⑯ 🔴🔴 **운영 데이터를 backfill 하지 않는다** — migration·코드 어디에도 없다", () => {
    /**
     * 🔴 주석 **그리고** 문자열 리터럴을 벗기고 본다 — `comment on column … is '… backfill
     *    없음'` 처럼 **설명 안에** 그 단어가 들어 있어서, 벗기지 않으면 계약이 자기 주석에
     *    걸려 FAIL 한다(1차에 실제로 그랬다 · 헌장 §5 의 그 함정과 같은 계열).
     */
    const sql = readFileSync(path.join(REPO, DRAFT), "utf8")
      .replace(/--.*$/gm, " ")
      .replace(/'[^']*'/g, "''")
      .toLowerCase();
    for (const forbidden of ["update ", "insert ", "delete ", "truncate", "merge ", "backfill"]) {
      expect(sql, forbidden).not.toContain(forbidden);
    }
    /** 🟢 그래서 기존 행은 `null` 로 남고, 위 ⑮ 폴백이 **전과 같은 답** 을 낸다. */
    expect(sql).toContain("add column if not exists aggregation_basis");
    expect(sql).toContain("add column if not exists aggregation_basis_source");
  });
});
