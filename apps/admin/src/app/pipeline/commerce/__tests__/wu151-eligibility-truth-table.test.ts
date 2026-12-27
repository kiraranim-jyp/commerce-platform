import { describe, expect, it } from "vitest";
import {
  evaluateCandidateEligibility,
  isCandidateInMiList,
  isCandidateEligibleForDisplay,
} from "../candidate-eligibility";
import { selectReviewQueue } from "../mi-same-candidates";
import { toSavedCandidateRows } from "../../../api/price-history/_lib/saved-candidate-rows";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-151 — **진입 자격 «정책» 진리표**(정책 검증 전용)
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 운영 코드 변경 0 · DB 0 · HTTP 0 · 산출물 파일 쓰기 **0**.
 * 🔴 두 술어를 **직접 부른다** — 복제 계산 0.
 *
 * 상태는 **셋** 이다 — `ELIGIBLE` · `EXCLUDED` · `UNVERIFIABLE`
 *   isCandidateInMiList           = `=== "ELIGIBLE"`   ⟹ ELIGIBLE 만
 *   isCandidateEligibleForDisplay = `!== "EXCLUDED"`   ⟹ ELIGIBLE **+ UNVERIFIABLE**
 */
const ORIGIN = { brand: "Bobo Choses", modelCode: "B226AC009", title: "Hug Hairy Monster T-shirt" };

const base = (o: any = {}) => ({
  originBrand: ORIGIN.brand,
  originModelCode: ORIGIN.modelCode,
  originTitle: ORIGIN.title,
  candidateBrand: null,
  candidateModelCode: null,
  candidateTitle: "보보쇼즈 허그 헤어리 몬스터 티셔츠",
  candidateUrl: "https://donokids.com/goods/view?no=1",
  candidateDescription: null,
  conflicts: [],
  ...o,
});

const row = (o: any = {}) =>
  ({
    candidateUrl: "https://donokids.com/goods/view?no=1",
    candidateDomain: "donokids.com",
    candidateTitle: "보보쇼즈 허그 헤어리 몬스터 티셔츠",
    imageUrl: null,
    soldOut: null,
    priceStatus: "VERIFIED_CURRENT",
    priceAmount: 88000,
    priceCurrency: "KRW",
    market: "KR",
    systemVerdict: "PRESUMED_SAME",
    matchTruth: "TEXT_CONFIRMED",
    priceTier: "COMPARISON",
    blockers: ["BRAND_UNCONFIRMED"],
    matchReasons: ["핵심 상품명 일부 일치"],
    humanVerdict: null,
    source: "DOMESTIC_LISTING",
    lastSeenAt: "2026-12-01T00:00:00.000Z",
    ...o,
  }) as any;

/** 🟢 운영 복원 경로를 그대로 통과시킨 뒤 live 칸을 더해 조건을 만든다. */
const restoredRow = (extra: any = {}, dbo: any = {}) => ({
  ...(toSavedCandidateRows([row(dbo)]) as any[])[0],
  ...extra,
});

const CASES: Array<{ name: string; input: any }> = [
  { name: "01 브랜드 없음(품번 있음)", input: base({ candidateModelCode: "B226AC009" }) },
  { name: "02 품번 없음(브랜드 있음)", input: base({ candidateBrand: "Bobo Choses" }) },
  { name: "03 브랜드만", input: base({ candidateBrand: "보보쇼즈" }) },
  { name: "04 품번만", input: base({ candidateModelCode: "B226AC009" }) },
  { name: "05 브랜드+품번", input: base({ candidateBrand: "Bobo Choses", candidateModelCode: "B226AC009" }) },
  { name: "06 일반 토큰만(복원분 그대로)", input: base() },
  { name: "07 원상품 정보 없음", input: base({ originBrand: null, originModelCode: null, originTitle: null }) },
  { name: "08 후보 텍스트가 아예 없다", input: base({ candidateTitle: null, candidateDescription: null }) },
  { name: "09 품번 충돌", input: base({ candidateModelCode: "B226AC999" }) },
  { name: "10 명시 충돌(conflicts)", input: base({ conflicts: ["COLOR_VARIANT"] }) },
  { name: "11 해외 후보(영문 제목·품번 없음)", input: base({ candidateTitle: "Hug Hairy Monster T-shirt", candidateUrl: "https://junioredition.com/products/a" }) },
];

describe("WU-151 §3 — 상태별 진리표(실제 반환값)", () => {
  it("T-1 세 상태와 두 술어의 결과를 그대로 출력한다", () => {
    const table = CASES.map((c) => {
      const r = evaluateCandidateEligibility(c.input);
      return {
        케이스: c.name,
        eligibility: r.eligibility,
        사유: r.reasons,
        MI목록_술어: isCandidateInMiList(c.input),
        표시_술어: isCandidateEligibleForDisplay(c.input),
      };
    });
    console.log("TRUTH " + JSON.stringify(table));
    /** 🔴 상태가 셋뿐이라는 것을 잠근다 — 늘면 이 단언이 깨진다. */
    for (const t of table) expect(["ELIGIBLE", "EXCLUDED", "UNVERIFIABLE"]).toContain(t.eligibility);
  });

  it("T-2 🔴🔴 **두 술어가 갈리는 것은 `UNVERIFIABLE` 하나뿐** 이다", () => {
    for (const c of CASES) {
      const e = evaluateCandidateEligibility(c.input).eligibility;
      const mi = isCandidateInMiList(c.input);
      const disp = isCandidateEligibleForDisplay(c.input);
      if (e === "ELIGIBLE") expect([mi, disp]).toEqual([true, true]);
      if (e === "EXCLUDED") expect([mi, disp]).toEqual([false, false]);
      if (e === "UNVERIFIABLE") expect([mi, disp]).toEqual([false, true]);
    }
  });
});

describe("WU-151 §4 — 1줄 변경의 «실제» 영향", () => {
  it("S-1 🔴🔴 국내 복원 후보는 `EXCLUDED` 다 ⟹ **술어를 바꿔도 통과하지 못한다**", () => {
    const r = evaluateCandidateEligibility(base());
    expect(r.eligibility).toBe("EXCLUDED");
    expect(r.reasons).toContain("GENERIC_TOKENS_ONLY");
    expect(isCandidateInMiList(base())).toBe(false);
    /** 🔴 여기가 핵심 — 표시 술어로 바꿔도 **false** 다. */
    expect(isCandidateEligibleForDisplay(base())).toBe(false);
  });

  it("S-2 🟢 품번이 있으면 **두 술어 모두** 통과한다(열쇠는 품번이다)", () => {
    const withCode = base({ candidateModelCode: "B226AC009" });
    expect(isCandidateInMiList(withCode)).toBe(true);
    expect(isCandidateEligibleForDisplay(withCode)).toBe(true);
  });

  it("S-3 🟡 `UNVERIFIABLE` 이 되는 조건은 **후보 텍스트 부재** 다(국내 41건과 다른 모양)", () => {
    const r = evaluateCandidateEligibility(base({ candidateTitle: null, candidateDescription: null }));
    expect(r.eligibility).toBe("UNVERIFIABLE");
    expect(r.reasons).toContain("NO_SOURCE_TEXT");
    /** 🔴 국내 41행은 제목이 **41/41 있다**(측정) ⟹ 이 분기에 들어가지 않는다. */
  });

  it("S-4 🔴 선별기 결과도 바뀌지 않는다 — 복원분은 두 조건 어디서도 서지 않는다", () => {
    const rows = [restoredRow()];
    /**
     * 🔵 WEAK-EVIDENCE-KEEP(CPO 2026-12-27 · D ④) — **방향 전환.** 자격 «술어» 는 그대로 EXCLUDED 다(위 S-1~3).
     *    바뀐 것은 선별기 하나 — 한글 제목 국내 행은 술어가 «판단할 수 없으므로» 검토 대기에 남는다.
     */
    expect(selectReviewQueue(rows as any, "KR", ORIGIN).length).toBe(1);
    /** 🔴 해외 행은 그대로 막힌다 — 한글 예외는 국내 전용이다. */
    expect(selectReviewQueue([restoredRow({ market: "OVERSEAS" })] as any, "OVERSEAS", ORIGIN).length).toBe(0);
    /** 🟢 품번을 더하면 선다 — 양방향 잠금. */
    expect(selectReviewQueue([restoredRow({ modelCode: "B226AC009" })] as any, "KR", ORIGIN).length).toBe(1);
  });
});
