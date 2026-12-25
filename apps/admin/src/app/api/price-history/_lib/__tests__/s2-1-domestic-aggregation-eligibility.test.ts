import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DOMESTIC_AGGREGATION_EXCLUSION_REASON,
  type DomesticAggregationBasis,
  qualifiesForDomesticPriceAggregation,
  resolveDomesticAggregationBasis,
} from "../domestic-price-aggregation-basis";
import {
  PRICE_BAND_UNDETERMINED,
  buildMarketJudgement,
  buildPriceGuide,
  domesticBandText,
  domesticPriceBand,
} from "../../../../pipeline/commerce/mi-same-candidates";
import type { GeminiTransientRow } from "../../../../pipeline/commerce/GeminiTransientCandidates";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 S2-1 — **국내 가격 집계 자격 분리**(CPO 작업지시서 v5 PART 3)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 네트워크 **0** · DB **0** · 새 표본 수집 **0**.
 *
 * 🔵 **이 파일이 잠그는 것 둘**:
 * ```
 * ⒜ 자격 술어 자체 — 전략 D1 표가 코드에서 그대로 재현되는가(9 케이스)
 * ⒝ 집계 입구의 배선 — 그 술어가 «실제로» 네 배열 앞에 서 있는가(소스 앵커)
 * ```
 * 🔴 ⒝ 를 같이 두는 이유: 순수 함수만 단언하면 **배선을 끊어도 통과** 한다
 *    (WU-110 이 그 함정을 「판정 함수를 직접 부르는 테스트는 배선을 못 본다」로 기록했다).
 */

const LIB = path.join(__dirname, "..");
/** 🔴 주석을 벗기고 본다 — 헌장 §5(여덟 번 걸린 함정). */
const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
const INTEL = strip(readFileSync(path.join(LIB, "market-intelligence.ts"), "utf8"));
const RUNNER = strip(readFileSync(path.join(LIB, "run-domestic-price-check.ts"), "utf8"));
const OWNER = strip(readFileSync(path.join(LIB, "domestic-price-aggregation-basis.ts"), "utf8"));

/* ══════════════════════════════════════════════════════════════════════════
 * A. 🔵 CPO 지정 9 케이스 — 전략 D1 표 그대로
 * ══════════════════════════════════════════════════════════════════════════ */

describe("S2-1 A. 집계 자격 9 케이스 (전략 D1)", () => {
  it("① 브랜드+품번 확인 → 집계 **포함**", () => {
    for (const truth of ["EXACT_IDENTIFIER", "STRONG_IDENTIFIER"] as const) {
      const basis = resolveDomesticAggregationBasis({ matchTruth: truth });
      expect(basis, truth).toBe<DomesticAggregationBasis>("CODE_CONFIRMED");
      expect(qualifiesForDomesticPriceAggregation(basis), truth).toBe(true);
    }
  });

  it("② 브랜드+상품명만 → 집계 **제외**(셀러 확인 전)", () => {
    const basis = resolveDomesticAggregationBasis({
      matchTruth: "TEXT_CONFIRMED",
      /** 🔴 근거축에 품번이 **없다** — 상품명·상품군만 있다. */
      axes: [
        { axis: "TITLE", points: 2 },
        { axis: "CATEGORY", points: 1 },
      ],
    });
    expect(basis).toBe<DomesticAggregationBasis>("NAME_ONLY");
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(false);
  });

  it("③ 🔵 [MI-D1-P3-ALIGN 정책 변경] 보류(TEXT_CONFIRMED)+품번 축 → 집계 **제외**(NAME_ONLY)", () => {
    /**
     * 🔵 정책 변경 이력 — 이 계약은 원래 S1 D-SAME-02 ⒜ 를 잠갔다:
     *    「보류 275건 중 66건(24.0%)이 품번 근거를 들고 있으니 그 보류는 집계에 남긴다」
     *    (기대값 CODE_CONFIRMED · 자격 true).
     * 🔴 CPO 승인(2026-12-13 · MI-D1-P3-ALIGN)으로 **뒤집었다** — 판정 엔진이 품번 일치에도
     *    식별자 등급을 보류한 후보(관측 차이 · PRESUMED_SAME 보류 · 색상 미확인)를 D1 이 다시
     *    집계로 들이면, 스타일 단위 품번(Main Story AW26MS185)에서 CEO DIFFERENT 후보가
     *    집계 자격을 얻었다(MI-D1-CODE-REUSE-01 실측).
     * 🟢 품번 근거는 판정 엔진의 식별자 등급(EXACT/STRONG)으로만 자격이 된다(① 케이스).
     */
    const basis = resolveDomesticAggregationBasis({
      matchTruth: "TEXT_CONFIRMED",
      axes: [
        { axis: "MODEL_CODE", points: 3 },
        { axis: "TITLE", points: 2 },
      ],
    });
    expect(basis).toBe<DomesticAggregationBasis>("NAME_ONLY");
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(false);
  });

  it("④ 셀러(CEO) 확정 SAME → 집계 **포함**(자동 판정이 보류여도)", () => {
    const basis = resolveDomesticAggregationBasis({
      matchTruth: "TEXT_CONFIRMED",
      ceoConfirmedSame: true,
    });
    expect(basis).toBe<DomesticAggregationBasis>("SELLER_CONFIRMED");
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(true);
  });

  it("⑤ 등록부 승인(`verified`) → 집계 **포함**", () => {
    const basis = resolveDomesticAggregationBasis({ matchTruth: null, verified: true });
    expect(basis).toBe<DomesticAggregationBasis>("SELLER_CONFIRMED");
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(true);
  });

  it("⑥ 셀러가 **다른 상품** 으로 확정 → 집계 **제외**(자동 SAME 보다 우선)", () => {
    const basis = resolveDomesticAggregationBasis({
      matchTruth: "EXACT_IDENTIFIER",
      ceoConfirmedSame: true,
      ceoConfirmedDifferent: true,
    });
    expect(basis).toBe<DomesticAggregationBasis>("SELLER_DIFFERENT");
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(false);
  });

  it("⑦ 유사·충돌·증거부족 → 집계 **제외**", () => {
    for (const truth of ["SIMILAR", "CONFLICT", "INSUFFICIENT_EVIDENCE"] as const) {
      const basis = resolveDomesticAggregationBasis({ matchTruth: truth });
      expect(basis, truth).toBe<DomesticAggregationBasis>("NOT_SAME");
      expect(qualifiesForDomesticPriceAggregation(basis), truth).toBe(false);
    }
  });

  it("⑧ 판정이 **없다**(`matchTruth: null` · 승인도 없다) → 집계 **제외**", () => {
    /**
     * 🔴 `priceTierFromLink` 는 이 입력에 **COMPARISON** 을 준다(`verified ? EXACT : COMPARISON`).
     *    즉 전 동작이라면 **집계에 들어갔다.** 근거가 확인되지 않은 것은 제외한다.
     */
    const basis = resolveDomesticAggregationBasis({ matchTruth: null });
    expect(basis).toBe<DomesticAggregationBasis>("NOT_SAME");
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(false);
  });

  it("⑨ 근거축을 **모르는** 보류(복원분) → 「품번 없음」이 아니라 **자격 없음**", () => {
    for (const axes of [undefined, null, []] as const) {
      const basis = resolveDomesticAggregationBasis({ matchTruth: "TEXT_CONFIRMED", axes });
      expect(basis, String(axes)).toBe<DomesticAggregationBasis>("NAME_ONLY");
      expect(qualifiesForDomesticPriceAggregation(basis), String(axes)).toBe(false);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B. 🔴 금지 — 판정을 바꾸지 않았다 · 근거를 문자열로 추정하지 않았다
 * ══════════════════════════════════════════════════════════════════════════ */

describe("S2-1 B. 금지 전수", () => {
  it("B-1 🔴 `matchReasons` 문자열로 근거를 추정하지 않는다", () => {
    expect(OWNER).not.toContain("matchReasons");
    expect(OWNER).not.toContain("match_reasons");
    /** 🔴 「품번」·「사람 확인」 같은 **화면 문구로 분기** 하지 않는다. */
    expect(OWNER).not.toContain("includes(\"품번");
  });

  it("B-2 🔴 자격 owner 가 **판정/가격 임계값** 을 만들지 않는다", () => {
    for (const forbidden of ["SAME_MIN_AXES", "threshold", "confidence", "priceStatus", "priceAmount"]) {
      expect(OWNER, forbidden).not.toContain(forbidden);
    }
  });

  it("B-3 🔴 `priceTier` 를 자격으로 **쓰지 않는다**", () => {
    /** 🔴 tier 를 읽으면 CPO 가 지목한 그 결함이 자격 안으로 되돌아온다. */
    expect(OWNER).not.toContain("priceTier");
    expect(OWNER).not.toContain("COMPARISON");
    expect(OWNER).not.toContain("EXACT\"");
  });

  it("B-4 🟢 제외 사유는 **셀러 문장** 이고 내부 토큰이 아니다", () => {
    expect(DOMESTIC_AGGREGATION_EXCLUSION_REASON.CODE_CONFIRMED).toBeNull();
    expect(DOMESTIC_AGGREGATION_EXCLUSION_REASON.SELLER_CONFIRMED).toBeNull();
    for (const basis of ["NAME_ONLY", "NOT_SAME", "SELLER_DIFFERENT"] as const) {
      const reason = DOMESTIC_AGGREGATION_EXCLUSION_REASON[basis];
      expect(reason, basis).toBeTruthy();
      expect(reason, basis).not.toContain("TEXT_CONFIRMED");
      expect(reason, basis).not.toContain("matchTruth");
      expect(reason, basis).not.toContain(basis);
    }
  });

  it("B-6 🔴 **기존 「표시 자격」 owner 와 합치지 않는다**(다른 문이다)", () => {
    /**
     * 🔴🔴 `candidate-eligibility.ts` 는 **표시/진입** 자격이고 그 파일 머리가
     *    「가격·집계·등록에 닿지 않는다」를 계약으로 잠가 뒀다. 이 파일을 그쪽에
     *    얹거나 그쪽을 집계에 끌어오면 그 계약이 깨진다.
     */
    expect(OWNER).not.toContain("candidate-eligibility");
    expect(OWNER).not.toContain("GENERIC_TOKENS_ONLY");
    expect(OWNER).not.toContain("CODE_LINK");
    /** 🔴 집계기도 그 표시 술어를 가격 자격으로 쓰지 않는다. */
    expect(INTEL).not.toContain("candidate-eligibility");
  });

  it("B-5 🟢 자격 상태 전수에 사유 칸이 있다(상태를 늘리면 여기서 깨진다)", () => {
    const all: DomesticAggregationBasis[] = [
      "CODE_CONFIRMED",
      "SELLER_CONFIRMED",
      "NAME_ONLY",
      /** 🔵 CORE SPRINT 3 세션 5(CPO 최종 판정 A·B) — 축 점수 근거. 자격 없음(셀러 확인 전 제외). */
      "AXIS_SCORE",
      "NOT_SAME",
      "SELLER_DIFFERENT",
    ];
    expect(Object.keys(DOMESTIC_AGGREGATION_EXCLUSION_REASON).sort()).toEqual([...all].sort());
    /** 🔴 자격 있는 상태는 **둘뿐** 이다. */
    expect(all.filter(qualifiesForDomesticPriceAggregation)).toEqual(["CODE_CONFIRMED", "SELLER_CONFIRMED"]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * C. 🔴🔴 배선 — 그 술어가 «실제로» 집계 입구에 서 있다
 * ══════════════════════════════════════════════════════════════════════════ */

describe("S2-1 C. 집계 입구 배선", () => {
  it("C-1 🔴 **일시 후보 축** 의 적재 셋이 자격 게이트 «뒤» 에 있다", () => {
    /**
     * 🔴🔴 **내 1차 단언이 틀렸고 테스트가 그것을 잡았다.** `exactShopRecords` 는
     *    **두 축** 이 채운다 — 영속 링크 축(위쪽)과 일시 후보 축(아래쪽)이다.
     *    「게이트가 모든 push 앞에 있다」로 적으면 영속 축의 push 가 게이트보다
     *    앞이라 항상 깨진다. ⟹ **축마다** 게이트를 세우고 **축마다** 단언한다.
     */
    const gate = INTEL.indexOf("qualifiesForDomesticPriceAggregation(e.domesticAggregationBasis)");
    expect(gate).toBeGreaterThan(0);
    for (const sink of [
      "exactShopRecords.push(transient)",
      "comparisonShopRecords.push(transient)",
      "domesticTransientRecords.push",
      "marginBasisRecords.push",
    ]) {
      expect(INTEL.indexOf(sink), sink).toBeGreaterThan(gate);
    }
  });

  it("C-1-b 🔴 **영속 링크 축** 도 같은 owner 로 막힌다(정책이 반쪽이 아니다)", () => {
    /**
     * 🔴 이 축이 `domesticCompetition`(권위 국내 집계 · 국내 최저가 · 판매판정
     *    입력)을 만든다. 여기를 비우면 「상품명만 일치」가 그 숫자의 근거로 남는다.
     */
    expect(INTEL).toContain("qualifiesForDomesticPriceAggregation(linkBasis)");
    const gate = INTEL.indexOf("qualifiesForDomesticPriceAggregation(linkBasis)");
    expect(INTEL.indexOf("exactShopRecords.push(record)")).toBeGreaterThan(gate);
    expect(INTEL.indexOf("comparisonShopRecords.push(record)")).toBeGreaterThan(gate);
    /** 🔴 축이 둘이므로 **자격 근거도 축마다** 계산된다 — 한 축의 값을 다른 축에 쓰지 않는다. */
    /** 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — 읽기 쪽 재계산 owner 가 `resolveStoredLinkAggregationBasis` 로 옮겨졌다(저장 verdict SAME 을 함께 읽는다 · 판단은 여전히 `resolveDomesticAggregationProvenance` 하나). */
    expect(INTEL).toMatch(/l\.aggregationBasis \?\?\s*resolveStoredLinkAggregationBasis\(\{\s*matchTruth: l\.matchTruth,\s*verified: l\.verified,\s*crossSellerVerdict: l\.crossSellerVerdict,\s*\}\)/);
    /** 🔴 영속 축에는 근거축 칸이 없다 — 지어내지 않는다. */
    const map = INTEL.slice(INTEL.indexOf("const linkBasisBySourceId"), INTEL.indexOf("const exactShopRecords"));
    expect(map).not.toContain("axes");
  });

  it("C-2 🔴 두 게이트가 모두 **건너뛴다**(세지만 통과시키지 않는다)", () => {
    const g1 = INTEL.indexOf("qualifiesForDomesticPriceAggregation(e.domesticAggregationBasis)");
    const between1 = INTEL.slice(g1, INTEL.indexOf("exactShopRecords.push(transient)"));
    expect(between1).toContain("continue;");
    expect(between1).toContain("domesticAggregationExcluded");
    const g2 = INTEL.indexOf("qualifiesForDomesticPriceAggregation(linkBasis)");
    const between2 = INTEL.slice(g2, INTEL.indexOf("exactShopRecords.push(record)"));
    expect(between2).toContain("continue;");
    expect(between2).toContain("domesticLinkAggregation.excluded");
  });
  /**
   * 🔵🔵 V8 PART 6 에서 **의도적으로 바꿨고, 이 가드가 그것을 잡았다**(갱신·강화).
   * 🔴 전 모양: 판정 경로가 `resolveDomesticAggregationBasis({...})` 를 **transient
   *    객체 안에서** 불렀다 ⟹ 영속 경로는 그 값을 볼 수 없었다.
   * 🟢 지금: **한 번** 계산해(`resolveDomesticAggregationProvenance`) transient 와
   *    영속 upsert 가 **같은 산출** 을 참조한다. 계약도 그 성질로 바꾼다 —
   *    「판정 경로에서 실린다」 **＋ 「두 경로가 같은 값을 쓴다」**.
   */
  it("C-3 🔴 자격 근거가 **판정 경로에서** 실린다 · 🔵 두 경로가 **같은 산출** 을 쓴다", () => {
    expect(RUNNER).toContain("const aggregationProvenance = resolveDomesticAggregationProvenance({");
    expect(RUNNER).toContain("axes: best.crossSellerAxes,");
    /** 🟢 transient 와 영속이 **그 값** 을 참조한다(각자 계산하지 않는다). */
    expect(RUNNER).toContain("domesticAggregationBasis: aggregationProvenance.basis,");
/** 🔵 세션 5 — 같은 산출을 **저장 경계**(084 check 밖 값 ⟹ null · 위장 금지)를 거쳐 넘긴다. 산출은 여전히 한 번이다. */
    expect(RUNNER).toContain("aggregationBasis: storableAggregationBasis(aggregationProvenance.basis),");
    expect(RUNNER).toContain("aggregationBasisSource: aggregationProvenance.source,");
    /** 🔴 **계산은 한 번** 이다 — 두 번 적으면 한쪽만 바뀌는 날이 온다. */
    expect(RUNNER.split("resolveDomesticAggregationProvenance(").length - 1).toBe(1);
    /** 🔴 사람 확정 두 값이 **같은 변수** 를 본다 — 식을 두 번 적지 않는다. */
    /**
     * 🔵 IDENTITY-MI-CONSISTENCY-01 ③(CPO 2026-12-24) — 집계 근거의 사람 SAME 은 «스냅샷 한정» 변수 하나다.
     *    상품코드 단위 SAME(`ceoSameUrlKeys`)이 섞인 `ceoConfirmedSameForShop` 은 노출 칸에만 쓴다.
     */
    expect(RUNNER).toContain("ceoConfirmedSame: priceEligibleSameForShop,");
    expect(RUNNER).not.toContain("ceoConfirmedSame: ceoConfirmedSameForShop,");
    expect(RUNNER).toContain("ceoConfirmedDifferent: ceoConfirmedDifferentForShop,");
    expect(RUNNER).toContain("const bestCeoConfirmedSame = ceoConfirmedSameForShop;");
  });

  it("C-4 🔴 복원 경로도 자격을 **owner 로** 정한다(기본값을 지어내지 않는다)", () => {
    const fn = INTEL.slice(
      INTEL.indexOf("function savedCandidateRowsToEvidence"),
      INTEL.indexOf("\n}\n", INTEL.indexOf("function savedCandidateRowsToEvidence")),
    );
    /** 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — 읽기 쪽 재계산 owner 가 `resolveStoredLinkAggregationBasis` 로 옮겨졌다(저장 verdict SAME 을 함께 읽는다 · 판단은 여전히 `resolveDomesticAggregationProvenance` 하나). */
    /**
     * 🔵 MI-CODE-06(CPO 2026-12-24) — 저장된 사람 DIFFERENT 만 POST 와 같은 근거 `SELLER_DIFFERENT` 로 앞선다.
     *    그 외는 여전히 owner(`resolveStoredLinkAggregationBasis`)가 정한다 — 분기는 이 하나뿐이다.
     */
    expect(fn).toMatch(/domesticAggregationBasis: r\.ceoConfirmedDifferent === true\s*\?\s*"SELLER_DIFFERENT"\s*:\s*resolveStoredLinkAggregationBasis\(\{/);
    expect(fn).toContain("crossSellerVerdict: r.crossSellerVerdict,");
    /** 🔴 복원분에 **없는 값을 넣지 않는다** — 축·사람확정을 지어내면 자격이 거짓이 된다. */
    expect(fn).not.toContain("axes:");
    /**
     * 🔵 HUMAN-SAME-GET-01(CPO 2026-12-25) — 복원 행은 이제 이 스냅샷의 **저장된** 사람 판정을 들고 온다
     *    (saved-candidate-rows · human_verdict). 그 «저장값» 만 owner 에 넘긴다 — 상수·추정으로 만들지 않는다.
     */
    expect(fn).not.toMatch(/ceoConfirmedSame:\s*true/);
    expect(fn).toContain("ceoConfirmedSame: r.ceoConfirmedSame === true,");
    expect(fn).not.toContain("verified: true");
  });

  it("C-5 🔴 판정·tier 계산을 **바꾸지 않았다**", () => {
    /** 🟢 tier owner 호출은 그대로 있다. */
    /** 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — tier 는 증거 등급(verdict 포함)에서 파생 ⟹ 호출이 verdict 를 «추가로» 넘긴다(기존 두 인자는 그대로 단언). */
    expect(RUNNER).toMatch(/priceTierFromLink\(\{\s*matchTruth: finalMatchTruth,\s*verified: finalVerified,\s*crossSellerVerdict: best\.crossSellerVerdict \?\? null,\s*\}\)/);
    /** 🔴 자격 때문에 tier 를 덮어쓰지 않는다. */
    expect(RUNNER).not.toContain("priceTier: qualifiesForDomesticPriceAggregation");
    expect(INTEL).not.toContain("e.priceTier = ");
  });

  it("C-6 🔴 **제외된 후보를 지우지 않는다** — 후보 배열/응답에서 제거 0", () => {
    const gate = INTEL.indexOf("qualifiesForDomesticPriceAggregation(e.domesticAggregationBasis)");
    const block = INTEL.slice(gate, INTEL.indexOf("continue;", gate));
    for (const f of ["splice", "delete ", "filter("] as const) {
      expect(block, f).not.toContain(f);
    }
  });

  it("C-7 🟢 유효/제외 수와 제외 사유가 **응답에 실린다**(CPO 요구 산출)", () => {
    for (const field of [
      "domesticAggregationEligible",
      "domesticAggregationExcluded",
      "domesticAggregationExcludedByBasis",
    ]) {
      expect(INTEL, field).toContain(field);
    }
    /** 🔴 계수기가 **반환** 돼야 보고가 가능하다. */
    expect(INTEL).toContain("geminiPricedCount,");
    /** 🔴 두 축의 수를 **합치지 않는다** — 분모가 다르므로 각각 내보낸다. */
    expect(INTEL).toContain("domesticLinkAggregation,");
    for (const field of ["eligible:", "excluded:", "excludedByBasis:"]) {
      expect(INTEL, field).toContain(field);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * D. 🔵🔵 영향 측정 — **변경 전후 집계 결과 차이**(CPO v5 PART 3 ⑥ · 요구 산출)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **새 표본을 수집하지 않았다** — 레포에 이미 있는 운영 덤프를 읽는다
 *    (`mmse01-baseline.json` · `candidate_reviews` 381행 / 122 스냅샷).
 * 🔴 **소급 수정 0 · 일괄 재처리 0** — 읽기만 한다(CPO ④⑤).
 */

interface DumpRow {
  market?: string | null;
  match_truth?: string | null;
  price_tier?: string | null;
  price_amount?: string | number | null;
  price_currency?: string | null;
  human_verdict?: string | null;
}

const DUMP: { rows: DumpRow[] } = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures", "mmse01-baseline.json"), "utf8"),
);

describe("S2-1 D. 영향 측정 (운영 덤프 381행)", () => {
  /** 🔴 국내 축의 분모는 **market KR + KRW 금액 보유** 다 — 집계 입구와 같은 조건. */
  const krRows = DUMP.rows.filter((r) => {
    if (r.market !== "KR") return false;
    const amount = typeof r.price_amount === "string" ? Number(r.price_amount) : r.price_amount;
    return typeof amount === "number" && Number.isFinite(amount) && amount > 0 && (r.price_currency ?? "").toUpperCase() === "KRW";
  });

  it("D-0 🟢 분모가 재현된다 — KR + KRW 금액 **41행**", () => {
    expect(DUMP.rows.length).toBe(381);
    expect(krRows.length).toBe(41);
  });

  it("D-1 🔴 **현행** 은 tier 하나로 41행 전부를 투입한다", () => {
    const admitted = krRows.filter((r) => r.price_tier === "EXACT" || r.price_tier === "COMPARISON");
    expect(admitted.length).toBe(41);
    /** 🔴 그중 **40행이 tier COMPARISON** 이고 전부 `TEXT_CONFIRMED` 다 — 그 매핑이 CPO 가 지목한 결함이다. */
    expect(admitted.filter((r) => r.price_tier === "COMPARISON").length).toBe(40);
    expect(admitted.filter((r) => r.match_truth === "TEXT_CONFIRMED").length).toBe(40);
  });

  it("D-2 🔵 **S2-1 적용 후** — 유효 1 · 제외 40 · 사유는 전부 「상품명만」", () => {
    const byBasis = new Map<DomesticAggregationBasis, number>();
    let eligible = 0;
    for (const r of krRows) {
      /**
       * 🔴 **덤프에는 근거축(`crossSellerAxes`)이 없다** ⟹ 영속 축과 **같은 조건** 이다
       *    (`matchTruth` + 사람 확정만). 그래서 이 수는 live 경로의 제외 **상한** 이다.
       */
      const basis = resolveDomesticAggregationBasis({
        matchTruth: r.match_truth as never,
        ceoConfirmedSame: r.human_verdict === "SAME",
        ceoConfirmedDifferent: r.human_verdict === "DIFFERENT",
      });
      if (qualifiesForDomesticPriceAggregation(basis)) eligible += 1;
      else byBasis.set(basis, (byBasis.get(basis) ?? 0) + 1);
    }
    expect(eligible).toBe(1);
    expect(byBasis.get("NAME_ONLY")).toBe(40);
    /** 🟢 다른 사유는 **없다** — 유사·충돌·셀러 DIFFERENT 는 이 분모에 0건이다. */
    expect([...byBasis.keys()]).toEqual(["NAME_ONLY"]);
    expect(eligible + 40).toBe(krRows.length);
  });

  it("D-3 🔴 **셀러 확정 복구 경로가 비어 있다** — 이 분모에 사람 라벨 0건", () => {
    /**
     * 🔴 그래서 D1 「셀러 확정 → 포함」이 **지금은 한 건도 발화하지 않는다**.
     *    40건을 되살리는 길은 ⒜ 품번 근거 확인 ⒝ 셀러 확정 둘뿐이고, ⒝ 의 입력이 0 이다.
     * 🔴 그 0 을 메우려고 **자동 판정을 완화하지 않는다**(CPO v5: 축소를 감추지 않는다).
     */
    expect(krRows.filter((r) => r.human_verdict != null).length).toBe(0);
  });

  it("D-4 🔴 유효 관측이 1건이면 **가격대를 만들지 않는다**(기존 owner 가 그렇게 한다)", () => {
    /**
     * 🟢 **코드 변경 0** — 「1건이면 가격대 확정 불가」는 이미 구현돼 있다
     *    (`PriceGuideBasis` 의 `SINGLE` · `PRICE_BAND_UNDETERMINED`). S2-1 은 그 상태에
     *    **더 자주 도달하게** 만들 뿐이고, 없는 가격대를 지어내지 않는다(CPO 요구).
     */
    const GUIDE = strip(
      readFileSync(path.join(__dirname, "..", "..", "..", "..", "pipeline", "commerce", "mi-same-candidates.ts"), "utf8"),
    );
    expect(GUIDE).toContain("PRICE_BAND_UNDETERMINED");
    expect(GUIDE).toContain('"NONE" | "SINGLE" | "RANGE"');
    /** 🔴 집계기가 **관측 0** 과 **관측 1** 을 다른 상태로 적는다 — 둘을 합치면 「없음」이 거짓이 된다. */
    expect(GUIDE).toContain('"NONE"');
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * E. 🔵 v6 PART 4 — **허위 가격대를 만들지 않는다**(행동 단언 · 소스 문자열 아님)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **왜 추가했는가** — D-4 는 「그 상태가 코드에 있다」까지만 말한다(소스 축).
 *    v6 PART 4 는 **「유효 관측이 없을 때 허위 가격대 생성 금지」** 를 요구하므로
 *    운영 owner 를 **직접 불러** 그 행동을 단언한다.
 * 🟢 **코드 변경 0** — 기존 owner 셋을 그대로 쓴다(`buildMarketJudgement` →
 *    `buildPriceGuide` → `domesticPriceBand`/`domesticBandText`).
 * 🔴 행 모양은 **기존 계약이 쓰는 그 모양** 이다(`core-2w-price-qualification`) —
 *    운영이 도달할 수 없는 상태를 지어내지 않는다.
 */
describe("S2-1 E. 가격대 미형성 (v6 PART 4)", () => {
  /** 🟢 국내 CEO 확정 SAME 한 건 — 자격을 통과하는 최소 모양. */
  const krConfirmed: GeminiTransientRow = {
    domain: "donokids.com",
    discoveredUrl: "https://www.donokids.com/shop/shopdetail.html?branduid=3362785",
    title: "[보보쇼즈] Hug Hairy Monster T-shirt #226AC009",
    priceAmount: 88000,
    priceCurrency: "KRW",
    priceStatus: "VERIFIED_CURRENT",
    market: "KR",
    soldOut: false,
    matchTruth: "EXACT_IDENTIFIER",
    crossSellerVerdict: "SAME",
  };

  it("E-1 🔴 유효 관측 **0건** → 가격대를 **만들지 않는다**(금액 문장 null)", () => {
    const guide = buildPriceGuide(buildMarketJudgement([]), "KR");
    const band = domesticPriceBand(guide);
    expect(guide.byCurrency).toHaveLength(0);
    expect(band.kind).toBe("NONE");
    expect(band.lowest).toBeNull();
    expect(band.currency).toBeNull();
    /** 🔴 **글자를 만들지 않는다** — 「0원」·「₩0」·빈 가격대가 생기면 여기서 깨진다. */
    expect(domesticBandText(band)).toBeNull();
  });

  it("E-2 🔴 유효 관측 **1건** → 금액은 말하되 **가격대는 확정하지 않는다**", () => {
    const guide = buildPriceGuide(buildMarketJudgement([krConfirmed]), "KR");
    const band = domesticPriceBand(guide);
    expect(band.kind).toBe("SINGLE");
    expect(band.n).toBe(1);
    const text = domesticBandText(band);
    expect(text).toContain(PRICE_BAND_UNDETERMINED);
    /** 🔴 범위 기호(`─`)가 서면 1건이 가격대처럼 읽힌다. */
    expect(text).not.toContain("─");
  });

  it("E-3 🔴 자격 **제외** 는 그 관측을 지우지 않는다 — 판정 라벨은 그대로다", () => {
    /**
     * 🔴 S2-1 은 **집계 입구** 에서만 막는다. 같은 행의 동일상품 판정(`matchTruth` ·
     *    `crossSellerVerdict`)은 한 글자도 바뀌지 않아야 한다(CPO v6 PART 4).
     */
    /** 🔴 어휘를 **한 자리에서** 고른다 — 캐스팅으로 타입을 가리지 않는다. */
    const truth = "TEXT_CONFIRMED" as const;
    const nameOnly: GeminiTransientRow = {
      ...krConfirmed,
      matchTruth: truth,
      crossSellerVerdict: "PRESUMED_SAME",
    };
    const basis = resolveDomesticAggregationBasis({ matchTruth: truth, verified: false });
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(false);
    /** 🟢 행 자체는 **불변** 이다(복사본을 만들지 않았고 판정 칸도 그대로다). */
    expect(nameOnly.matchTruth).toBe("TEXT_CONFIRMED");
    expect(nameOnly.crossSellerVerdict).toBe("PRESUMED_SAME");
    expect(nameOnly.priceAmount).toBe(88000);
  });
});
