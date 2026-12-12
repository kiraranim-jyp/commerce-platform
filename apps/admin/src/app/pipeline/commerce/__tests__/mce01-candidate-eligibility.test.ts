/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-CANDIDATE-ELIGIBILITY-01 — **CEO 11 사례 재현 + 전수 영향 측정**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 조사·구현 검증 전용 — **추가 HTTP 0** · DB 0 · 8축 0 · threshold 0 ·
 *    SAME 승격 0 · 가격·등록·seller 0 · alias 추가 0 · 원본 데이터 파기 0.
 *
 * 🔴🔴 **CEO 확인 사례는 테스트 기준으로만 쓴다** — `human_verdict` 에 저장하지 않고
 *    운영 판정으로 자동 반영하지 않는다(CPO §3 명시).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractCodeLikeSlugSegment,
  extractCodeLikeTitleToken,
  extractLabeledProductCode,
  extractUrlSlug,
} from "@commerce/shared/src/product-facts";
import {
  ELIGIBILITY_REASON_TEXT,
  candidateModelCodeForConflict,
  GENERIC_NAME_TOKENS,
  evaluateCandidateEligibility,
  identifyingNameTokens,
  isCandidateEligibleForDisplay,
  isCandidateInMiList,
} from "../candidate-eligibility";

const FIX = join(__dirname, "..", "..", "..", "api", "price-history", "_lib", "__tests__", "fixtures");
const read = (f: string): unknown => JSON.parse(readFileSync(join(FIX, f), "utf8"));

/**
 * 🔵 CPO §3 이 지정한 **CEO 확인 11 사례**. 🔴 CTO 가 라벨을 만들지 않았다 —
 *    대표님 판정 원문을 그대로 옮겼다.
 * 🔴 `expect` 는 **자격(유지/제외)** 이고 **SAME 판정이 아니다**:
 * ```
 * CEO SAME       ⟹ 자격 **유지** 여야 한다(지워지면 안 된다)
 * CEO DIFFERENT  ⟹ 대부분 **제외** 지만, 🔴 「브랜드·상품명은 맞으나 품번이 달라
 *                  다른 년도」(Dress/junioredition)는 **유지가 맞다** — 그것은
 *                  사람이 비교할 가치가 있는 후보이고 CPO §2 가 그렇게 적었다.
 * ```
 */
const CEO_CASES: {
  key: string;
  ceo: "SAME" | "DIFFERENT" | "HOLD";
  expect: "ELIGIBLE" | "EXCLUDED" | "UNVERIFIABLE";
  why: string;
}[] = [
  { key: "versace-kids-baby-boys-denim", ceo: "DIFFERENT", expect: "EXCLUDED", why: "브랜드·상품 식별 근거 없는 무관 후보" },
  { key: "gingham-woven-trousers", ceo: "DIFFERENT", expect: "EXCLUDED", why: "일반 상품명 단어 중복" },
  { key: "taxi-saurus-tag-denim-pants-by-bobo", ceo: "SAME", expect: "ELIGIBLE", why: "브랜드·품번·상품명 연결" },
  { key: "diesel-viker-jeans", ceo: "DIFFERENT", expect: "EXCLUDED", why: "다른 브랜드·상품" },
  { key: "polo-ralph-lauren-jeans", ceo: "DIFFERENT", expect: "EXCLUDED", why: "다른 브랜드·상품" },
  { key: "sparkle-blue-denim-jeans", ceo: "DIFFERENT", expect: "EXCLUDED", why: "일반 상품명 유사성만" },
  { key: "products/denim-blue-jeans", ceo: "DIFFERENT", expect: "EXCLUDED", why: "일반 상품명 유사성만" },
  { key: "donokids", ceo: "SAME", expect: "ELIGIBLE", why: "구조화는 달라도 상세설명 원문에 원상품 식별정보" },
  /**
   * 🔴🔴 **CPO 정정(MI-CANDIDATE-ELIGIBILITY-02)** — 1차에 「유지」로 적었다.
   *    근거는 「품번 차이는 판정이다」였는데 **CPO 가 그 해석을 뒤집었다**:
   *    「같은 브랜드의 **다른 시즌·다른 모델** 이 MI 후보에 계속 남는다」.
   * 🟢 실측 — 원상품 `BJ21` ↔ 후보 **`BJ87`**(설명문 `Product code BJ87`) ·
   *    CEO 「브랜드와 상품명은 맞으나, 품번이 달라 다른 년도 생산 제품임」.
   */
  { key: "exclusive-handsmock-dress-in-pink-tapestry", ceo: "DIFFERENT", expect: "EXCLUDED", why: "실제 모델 품번이 명확히 다르다(BJ21 ↔ BJ87)" },
  { key: "mixed-media-jacket-in-blue-mix-by-wynken", ceo: "SAME", expect: "ELIGIBLE", why: "품번·브랜드 연결 · 색상 변형" },
  { key: "wynken-jacke-mixed-media", ceo: "SAME", expect: "ELIGIBLE", why: "판매처 자체 품번이어도 브랜드 연결" },
];

interface LabelRow {
  group: string;
  originTitle: string;
  originBrand: string | null;
  originOpCode: string | null;
  candidates: {
    domain: string | null;
    url: string;
    candidateBrand: string | null;
    candidateCode: string | null;
    candidateTitle: string | null;
    descriptionRaw: string | null;
    systemVerdict: string | null;
    blockers: string[];
    /** 🟢 운영 도착지 상태 — WU-075. 🔴 없으면 가드가 발화하지 않는다. */
    fetchStatus?: string | null;
    market: string;
  }[];
}

describe("MCE01 — MI 후보 진입 자격", () => {
  /* ═══ A. 술어 자체 ═══════════════════════════════════════════════════════ */

  it("A-1 🔴 **일반 단어는 식별어가 아니다** — CPO 가 지명한 셋이 들어 있다", () => {
    for (const t of ["dress", "jacket", "pants"]) {
      expect(GENERIC_NAME_TOKENS, `🔴 CPO 지명 일반어가 빠졌다: ${t}`).toContain(t);
    }
    /** 🔴🔴 **고유 디자인명은 절대 일반어가 아니다** — 넣으면 유효 후보가 죽는다. */
    for (const t of ["taxi", "saurus", "handsmock", "otter", "wynken", "bonjour", "bobo"]) {
      expect(GENERIC_NAME_TOKENS, `🔴🔴 식별어를 일반어로 넣었다: ${t}`).not.toContain(t);
    }
    /** 🟢 식별 토큰 추출 — 일반어를 걷어낸다. */
    expect(identifyingNameTokens("Taxi Saurus Tag denim pants")).toEqual(["taxi", "saurus", "tag"]);
    expect(identifyingNameTokens("Denim Blue Jeans")).toEqual([]);
    expect(identifyingNameTokens("Gingham Woven Trousers")).toEqual([]);
    /** 🔴 사유 문장이 **전부** 있다(화면과 보고가 같은 말을 쓴다). */
    for (const k of Object.keys(ELIGIBILITY_REASON_TEXT)) {
      expect(ELIGIBILITY_REASON_TEXT[k as keyof typeof ELIGIBILITY_REASON_TEXT].length).toBeGreaterThan(5);
    }
  });

  it("A-2 🔴 **연결 근거가 있으면 충돌이 있어도 유지한다** — 순서가 계약이다", () => {
    /** 🟢 실측 모양 — 품번 일치 + `COLOR_VARIANT`(색상만 다른 같은 상품 · CEO SAME). */
    const r = evaluateCandidateEligibility({
      originBrand: "Wynken",
      originModelCode: "WK21W97",
      originTitle: "Mixed Media Jacket in Ecru Mix by Wynken",
      candidateBrand: "Wynken",
      candidateModelCode: "WK21W97",
      candidateTitle: "Mixed Media Jacket in Blue Mix by Wynken",
      conflicts: ["COLOR_VARIANT"],
    });
    expect(r.eligibility).toBe("ELIGIBLE");
    expect(r.reasons).toContain("CODE_LINK");
    /** 🔴 반대로 **근거가 없고** 충돌이 명확하면 제외다. */
    const x = evaluateCandidateEligibility({
      originBrand: "Bobo Choses",
      originTitle: "Taxi Saurus Tag denim pants",
      candidateBrand: "Diesel",
      candidateTitle: "Viker Jeans",
      conflicts: ["BRAND_MISMATCH"],
    });
    expect(x.eligibility).toBe("EXCLUDED");
    expect(x.reasons).toEqual(["EXPLICIT_CONFLICT"]);
  });

  it("A-3 🔴 **원문이 아예 없으면 「제외」가 아니라 「확인 불가」** 다", () => {
    const r = evaluateCandidateEligibility({ originBrand: "Bobo Choses", originTitle: "Taxi Saurus Tag denim pants" });
    expect(r.eligibility).toBe("UNVERIFIABLE");
    expect(r.reasons).toEqual(["NO_SOURCE_TEXT"]);
    /**
     * 🟢 술어는 **세 갈래를 그대로** 낸다(확인 불가를 「무관」으로 단정하지 않는다).
     * 🔴🔴 그러나 **MI 후보 목록은 `ELIGIBLE` 만** 받는다(MI-CANDIDATE-QUALITY-01) —
     *    CEO 가 `apron dress`(브랜드만 · 설명 0자)를 **다시 판정하게 만든** 그 자리다.
     */
    expect(isCandidateEligibleForDisplay({ originBrand: "x", originTitle: "y" })).toBe(true);
    expect(isCandidateInMiList({ originBrand: "x", originTitle: "y" }), "🔴🔴 확인 불가가 후보 목록에 들어온다").toBe(false);
  });

  it("A-4 🟢 **상세설명 원문으로 유지된다** — 구조화가 비어도(donokids 모양)", () => {
    const r = evaluateCandidateEligibility({
      originBrand: "Bobo Choses",
      originModelCode: "B226AC073",
      originTitle: "Taxi Saurus Tag denim pants",
      candidateBrand: null,
      candidateModelCode: null,
      candidateTitle: "[[보보쇼즈] Taxi Saurus Tag denim pants #226AC073]",
      candidateDescription: "[[보보쇼즈] Taxi Saurus Tag denim pants #226AC073]",
    });
    expect(r.eligibility).toBe("ELIGIBLE");
    /** 🟢 상품명 축 **그리고** 상세설명 축 둘 다 걸린다. */
    expect(r.reasons).toContain("NAME_LINK");
    expect(r.reasons).toContain("DESCRIPTION_LINK");
    expect(r.matchedNameTokens).toEqual(["taxi", "saurus", "tag"]);
    /**
     * 🔴 **접두 한 글자가 빠진 품번** 도 상세설명 축에서 받는다 — 🔴 단 느슨한
     *    부분일치가 아니다. 꼬리를 자른 꼴은 **받지 않는다**.
     */
    const tail = evaluateCandidateEligibility({
      originModelCode: "B226AC073",
      originTitle: "Zzz",
      candidateTitle: "aaa",
      candidateDescription: "품번 B226AC07 입니다",
    });
    expect(tail.eligibility, "🔴 꼬리를 자른 품번을 일치로 받았다").toBe("EXCLUDED");
  });

  it("A-5 🔵🔵 **실제 모델 품번이 다르면 제외한다** — 음성대조 N3·N4·N5 보강", () => {
    /**
     * 🔴🔴 **N3·N4·N5 가 22건에서 통과했다** — 그 셋은 다른 축(브랜드 충돌 ·
     *    상품명 연결)이 이미 덮어서 **효과가 보이지 않는다**. 🟢 그래서 술어를
     *    **직접** 단언한다(규칙이 사라지면 여기서 FAIL 한다).
     */
    const base = {
      originBrand: "Bonjour",
      originModelCode: "BJ21",
      originTitle: "Handsmock Dress in Little Bouquet by Bonjour",
      candidateBrand: "Bonjour",
      candidateTitle: "Handsmock Dress in Pink Tapestry by Bonjour",
    };
    /** 🔴 **모델 품번 충돌** — 브랜드·상품명이 맞아도 제외다(CPO 정정). */
    const conflict = evaluateCandidateEligibility({
      ...base,
      candidateModelCode: "BJ87",
      candidateDescription: "Handsmock Dress by Bonjour. Product code BJ87 AW26",
    });
    expect(conflict.eligibility).toBe("EXCLUDED");
    expect(conflict.reasons).toEqual(["MODEL_CODE_CONFLICT"]);

    /** 🟢 **N3** — 판매처 자체 SKU(숫자만)는 모델 품번으로 쓰지 않는다 ⟹ 유지. */
    expect(candidateModelCodeForConflict("7400851022", null), "🔴 숫자만을 모델 품번으로 썼다").toBeNull();
/**
     * 🔴 **근거가 둘이어야 한다**(MI-CANDIDATE-QUALITY-01) — 그래서 실제 `nickis` 모양
     *    대로 **상세설명에 브랜드 언급** 을 같이 넣는다(그 후보가 그렇다 · 799자).
     */
    const sellerSku = evaluateCandidateEligibility({
      ...base,
      candidateModelCode: "7400851022",
      candidateDescription: "Diese Jacke … die Bonjour-Stickerei …",
    });
    expect(sellerSku.eligibility, "🔴🔴 판매처 자체 SKU 차이로 제외했다").not.toBe("EXCLUDED");

    /** 🟢 **N4** — 라벨 없는 우연한 문자열은 모델 품번이 아니다 ⟹ 유지. */
    expect(candidateModelCodeForConflict(null, "… A2202 … J50690 …"), "🔴 라벨 없는 문자열을 품번으로 썼다").toBeNull();
    expect(candidateModelCodeForConflict(null, "Made in Spain. Product code BJ87 AW26")).toBe("BJ87");
    const noLabel = evaluateCandidateEligibility({ ...base, candidateDescription: "… A2202 … J50690 …" });
    /**
     * 🔴🔴 **단언의 의미를 바로잡았다** — 이 계약이 보는 것은 「라벨 없는 문자열을
     *    **품번 충돌로 쓰지 않는다**」이고 「자격이 유지된다」가 아니다.
     *    🟢 이 입력은 근거가 **브랜드 하나** 뿐이라 MI-CANDIDATE-QUALITY-01 로
     *       목록에서 빠지는 것이 **맞다**. 🔴 중요한 것은 **사유** 다.
     */
    expect(noLabel.reasons, "🔴🔴 라벨 없는 문자열을 품번 충돌로 읽었다").not.toContain("MODEL_CODE_CONFLICT");

    /** 🟢 **N5** — 접두 한 글자 누락은 **일치** 다(donokids 실측) ⟹ 충돌이 아니다. */
    const prefixDrop = evaluateCandidateEligibility({
      originBrand: "Bobo Choses",
      originModelCode: "B226AC073",
      originTitle: "Taxi Saurus Tag denim pants",
      candidateModelCode: "226AC073",
      candidateTitle: "zzz",
    });
    /**
     * 🟢 **품번 일치는 단독으로 충분하다**(MI-CANDIDATE-QUALITY-01) — 그래서
     *    설명이 없어도 `ELIGIBLE` 이다. 🔴 핵심은 **충돌로 읽지 않는다** 는 것이다.
     */
    expect(prefixDrop.reasons, "🔴🔴 접두 누락 품번을 충돌로 읽었다").not.toContain("MODEL_CODE_CONFLICT");
    expect(prefixDrop.eligibility, "🔴 품번 일치 단독이 목록에서 빠졌다").toBe("ELIGIBLE");
    expect(prefixDrop.reasons).toContain("CODE_LINK");

    /** 🔴 **N6** — 색상 변형은 충돌 토큰이 아니다(품번 일치면 유지). */
    const colorVariant = evaluateCandidateEligibility({
      originBrand: "Wynken",
      originModelCode: "WK21W97",
      originTitle: "Mixed Media Jacket in Ecru Mix by Wynken",
      candidateModelCode: "WK21W97",
      candidateTitle: "Mixed Media Jacket in Blue Mix by Wynken",
      conflicts: ["COLOR_VARIANT"],
    });
    expect(colorVariant.eligibility, "🔴 색상 변형으로 제외했다").toBe("ELIGIBLE");

    /** 🔴 품번 **비교 불가** 면 나머지 근거를 쓴다(제외하지 않는다). */
    const noCode = evaluateCandidateEligibility({ ...base, candidateModelCode: null, candidateDescription: null });
    /**
     * 🔵🔵🔵 **MCQ-02(CPO 판정 2026-11-23) — 브랜드 단독은 «제외» 다.**
     *
     * 🔴🔴 이 단언은 **두 번 뒤집혔다. 그 이력을 남긴다** —
     * ```
     * MCE-02       브랜드 단독 → 유지   (연결 근거가 하나라도 있으면 유지)
     * MCQ-01 1차    브랜드 단독 → 제외   🔴 **동일성 문턱을 올려서** ⟹ 다국어 후보가 같이 죽었다
     * MCQ-01 최종   브랜드 단독 → 유지   (도착지 축으로 갈랐다)
     * **MCQ-02**    브랜드 단독 → **제외**  🟢 **문턱이 아니라 «식별 근거의 유무» 로**
     * ```
     * 🔴 MCQ-01 1차와 **결과는 같고 근거가 다르다** — 그때는 「근거가 둘 이어야 한다」는
     *    문턱이었고, 지금은 「**브랜드는 연결 근거가 아니다**」는 CPO 식별 원칙이다.
     *    🟢 그 차이가 실제 동작으로 드러난다 — 품번·상품명·설명 중 **하나만** 연결돼도
     *       유지된다(문턱이면 둘을 요구해 `donokids`·`nickis` 가 죽는다).
     */
    expect(noCode.reasons, "🔴 브랜드 축이 발화하지 않았다").toContain("BRAND_LINK");
    expect(noCode.eligibility, "🔴🔴 브랜드 단독이 목록에 들어왔다").toBe("EXCLUDED");
    expect(noCode.reasons[0], "🔴 사유를 적지 않았다 — 원본은 보존하고 사유로 가른다").toBe(
      "BRAND_ONLY_NO_IDENTITY",
    );
    /**
     * 🟢🟢 **문턱이 아니라는 증거는 이 파일 아래 `brandPlusName`(A-5)이 이미 들고 있다** —
     *    브랜드 **+ 상품명 하나** 면 유지된다(CPO 정책표 「브랜드 + 식별 가능한 상품명
     *    연결 → 유지」). 🔴 같은 단언을 **두 번 쓰지 않는다**(중복 선언이 빌드를 깼다).
     */

    /**
     * 🔴🔴 **N6-b — 도착지가 상품 페이지가 아니면 제외된다**(CEO `apron dress`).
     *    🟢 위 `noCode` 와 **입력이 같고 도착지만 다르다** ⟹ 가르는 축이 그것임을 단언한다.
     */
    const badArrival = evaluateCandidateEligibility({
      ...base,
      candidateModelCode: null,
      candidateDescription: null,
      candidateArrival: "REDIRECTED_AWAY",
    });
    expect(badArrival.eligibility, "🔴🔴 열리지 않은 페이지가 후보로 남았다").toBe("EXCLUDED");
    expect(badArrival.reasons).toEqual(["NOT_PRODUCT_ARRIVAL"]);
    /**
     * 🔴 **모르면 발화하지 않는다** — 「모른다」를 「도착 실패」로 읽지 않는다.
     *    🟢 MCQ-02 이후 이 입력(브랜드 단독)은 **어느 쪽이든 제외** 지만 **사유가 다르다** ⟹
     *       `eligibility` 가 아니라 **사유** 로 단언한다(그래야 두 축이 섞이지 않는다).
     */
    for (const unknown of [null, "", "OK"]) {
      expect(
        evaluateCandidateEligibility({
          ...base,
          candidateModelCode: null,
          candidateDescription: null,
          candidateArrival: unknown,
        }).reasons,
        `🔴 도착지 ${JSON.stringify(unknown)} 를 실패로 읽었다`,
      ).not.toContain("NOT_PRODUCT_ARRIVAL");
    }
    const brandPlusName = evaluateCandidateEligibility({
      ...base,
      candidateModelCode: null,
      candidateTitle: "Handsmock Dress in Little Bouquet by Bonjour",
      candidateDescription: null,
    });
    expect(brandPlusName.eligibility, "🔴 브랜드+상품명 둘인데 빠졌다").toBe("ELIGIBLE");
  });

  /* ═══ B. CEO 11 사례 재현 ═══════════════════════════════════════════════ */

  it("B-1 🔵🔵 **CEO 확인 11 사례를 전부 재현한다**", () => {
    const d = read("mmcl01-ceo-label.json") as { rows: LabelRow[] };
    const all = d.rows.flatMap((r) =>
      r.candidates.map((c) => ({
        origin: r,
        c,
        result: evaluateCandidateEligibility({
          originBrand: r.originBrand,
          originModelCode: r.originOpCode,
          originTitle: r.originTitle,
          candidateBrand: c.candidateBrand,
          candidateModelCode: c.candidateCode,
          candidateTitle: c.candidateTitle,
        candidateUrl: c.url,
          candidateDescription: c.descriptionRaw,
          conflicts: c.blockers,
        candidateArrival: c.fetchStatus ?? null,
        }),
      })),
    );
    expect(all, "🔴 후보 22 가 아니다").toHaveLength(22);

    /* eslint-disable no-console */
    console.log("\n═══ CEO 11 사례 재현 ═══");
    const misses: string[] = [];
    for (const k of CEO_CASES) {
      const hit = all.find((x) => x.c.url.includes(k.key));
      expect(hit, `🔴 사례 URL 을 못 찾았다: ${k.key}`).toBeTruthy();
      const got = hit!.result.eligibility;
      const ok = got === k.expect;
      if (!ok) misses.push(`${k.key}: ${k.expect} 기대 → ${got}`);
      console.log(
        `  ${ok ? "🟢" : "🔴"} CEO=${k.ceo.padEnd(9)} 기대=${k.expect.padEnd(12)} 결과=${got.padEnd(12)}` +
          ` [${hit!.result.reasons.join(",")}]  ${k.key.slice(0, 40)}`,
      );
    }
    console.log("\n═══ 22건 전수 자격 ═══");
    for (const x of all) {
      console.log(
        `  ${String(x.c.domain ?? "(없음)").padEnd(22)} ${x.result.eligibility.padEnd(12)}` +
          ` ${x.result.reasons.join(",").padEnd(34)} ${String(x.c.candidateTitle ?? "").slice(0, 44)}`,
      );
    }
    const tally = all.reduce<Record<string, number>>((m, x) => {
      m[x.result.eligibility] = (m[x.result.eligibility] ?? 0) + 1;
      return m;
    }, {});
    console.log("\n  자격 분포: " + JSON.stringify(tally));
    /* eslint-enable no-console */

    expect(misses, "🔴🔴 CEO 사례 재현 실패").toEqual([]);

    /**
     * 🔵🔵🔵 **MI-CANDIDATE-QUALITY-01 완료 조건 ③ — CEO 22건이 4 / 18 로 갈린다.**
     *
     * 🔴 CPO §1 — SAME **4** 는 전부 유지 · DIFFERENT **18** 은 전부 **후보 목록에서 제거**.
     * 🔴 「확인 불가」도 **목록에는 들어오지 않는다**(apron dress · CEO 판정 우선).
     */
    const inList = all.filter((x) =>
      isCandidateInMiList({
        originBrand: x.origin.originBrand,
        originModelCode: x.origin.originOpCode,
        originTitle: x.origin.originTitle,
        candidateBrand: x.c.candidateBrand,
        candidateModelCode: x.c.candidateCode,
        candidateTitle: x.c.candidateTitle,
        candidateUrl: x.c.url,
        candidateDescription: x.c.descriptionRaw,
        conflicts: x.c.blockers,
        candidateArrival: x.c.fetchStatus ?? null,
      }),
    );
    /* eslint-disable no-console */
    console.log("\n═══ CEO 22건 → MI 후보 목록 ═══");
    console.log("  🟢 목록에 남는 후보 " + inList.length + "건");
    for (const x of inList) console.log("     " + String(x.c.domain ?? "(없음)").padEnd(22) + x.c.url.slice(0, 68));
    /* eslint-enable no-console */
    expect(inList, "🔴🔴 CEO SAME 4건만 목록에 남아야 한다").toHaveLength(4);
    const KEEP = [
      "taxi-saurus-tag-denim-pants-by-bobo",
      "donokids",
      "mixed-media-jacket-in-blue-mix-by-wynken",
      "wynken-jacke-mixed-media",
    ];
    for (const k of KEEP) {
      expect(
        inList.some((x) => x.c.url.includes(k)),
        `🔴🔴 CEO SAME 이 목록에서 사라졌다: ${k}`,
      ).toBe(true);
    }
    /** 🔴 DIFFERENT 18 은 **하나도** 목록에 없다. */
    expect(all.length - inList.length, "🔴 제거 수가 18 이 아니다").toBe(18);
  });

  it("B-2 🔵 **CEO SAME 4건은 하나도 지워지지 않는다**(오제외 0)", () => {
    const d = read("mmcl01-ceo-label.json") as { rows: LabelRow[] };
    const sameKeys = CEO_CASES.filter((k) => k.ceo === "SAME").map((k) => k.key);
    expect(sameKeys, "🔴 CEO SAME 사례 수가 바뀌었다").toHaveLength(4);
    for (const key of sameKeys) {
      const found = d.rows
        .flatMap((r) => r.candidates.map((c) => ({ r, c })))
        .find((x) => x.c.url.includes(key));
      expect(found, `🔴 ${key} 를 못 찾았다`).toBeTruthy();
      const got = evaluateCandidateEligibility({
        originBrand: found!.r.originBrand,
        originModelCode: found!.r.originOpCode,
        originTitle: found!.r.originTitle,
        candidateBrand: found!.c.candidateBrand,
        candidateModelCode: found!.c.candidateCode,
        candidateTitle: found!.c.candidateTitle,
        candidateUrl: found!.c.url,
        candidateDescription: found!.c.descriptionRaw,
        conflicts: found!.c.blockers,
        candidateArrival: found!.c.fetchStatus ?? null,
      });
      expect(got.eligibility, `🔴🔴 CEO SAME 을 제외했다: ${key}`).not.toBe("EXCLUDED");
    }
  });

  /* ═══ C. 반사실 + 전수 영향 ═════════════════════════════ */

  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 M — **언어는 제외 사유가 «아니다»**(CPO ④ · MCQ-02)
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **CPO 문장** — 「다국어라는 이유로 제외하면 안 됩니다. 언어가 아니라 **상품
   *    식별 근거의 유무** 로 판단합니다.」
   * 🔴 이 블록이 필요한 이유 — MCQ-02 로 다국어 후보 하나(`kids-world`)가 목록에서
   *    빠졌다. 🔴 그 하나를 보고 다음 사람이 「다국어는 빠진다」로 읽으면 **정책이
   *    반대로 구현된다**. 🟢 그래서 **같은 언어 쌍으로 양방향** 을 잠근다.
   */
  describe("M 🔵🔵 언어가 아니라 식별 근거로 가른다", () => {
    /** 🟢 운영 fixture 의 실제 다국어 후보로 본다 — 손으로 만든 문자열이 아니다. */
    const rev02 = () => {
      const fx = JSON.parse(
        readFileSync(join(FIX, "mi-final-e2e-01.json"), "utf8"),
      ) as {
        snapshot: { title: string; brand: { value: string }; sku: { value: string } };
        candidateReviews: { candidate_url: string; candidate_title: string | null }[];
      };
      return fx;
    };
    const judge = (title: string | null, url: string) => {
      const fx = rev02();
      return evaluateCandidateEligibility({
        originBrand: fx.snapshot.brand.value,
        originModelCode: fx.snapshot.sku.value || null,
        originTitle: fx.snapshot.title,
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: title,
        candidateUrl: url,
        candidateDescription: null,
      });
    };

    it("M-1 🟢🟢 **비영어 후보가 식별 상품명을 적으면 «유지»** 된다(이탈리아어 실측)", () => {
      const fx = rev02();
      const it_ = fx.candidateReviews.find((c) => c.candidate_url.includes("mariodannakids"));
      expect(it_, "🔴 이탈리아어 후보가 fixture 에서 사라졌다 — 이 단언의 전제가 깨졌다").toBeTruthy();
      const got = judge(it_!.candidate_title, it_!.candidate_url);
      expect(got.eligibility, "🔴🔴 비영어 후보를 언어 때문에 지웠다 — CPO ④ 위반").toBe(
        "ELIGIBLE",
      );
    });

    it("M-2 🔴 **한국어 후보가 식별 상품명을 적으면 «유지»** 된다 — 같은 행의 반사실", () => {
      const fx = rev02();
      const ko = fx.candidateReviews.find((c) => c.candidate_url.includes("kids-world"));
      expect(ko, "🔴 한국어 후보가 fixture 에서 사라졌다").toBeTruthy();
      /** 🔴 현재는 **제외** 다 — 사유가 언어가 아니라 **브랜드 단독** 임을 단언한다. */
      const before = judge(ko!.candidate_title, ko!.candidate_url);
      expect(before.eligibility).toBe("EXCLUDED");
      expect(before.reasons[0], "🔴🔴 제외 사유가 브랜드 단독이 아니다").toBe(
        "BRAND_ONLY_NO_IDENTITY",
      );
      /**
       * 🟢🟢 **반사실 — 그 한국어 제목에 식별어만 더하면 «유지» 로 바뀐다.**
       *    🔴 제목은 **여전히 한국어** 다 ⟹ 가르는 것이 언어가 아니라는 직접 증거다.
       */
      const after = judge(`${ko!.candidate_title} Pop`, ko!.candidate_url);
      expect(after.eligibility, "🔴🔴 식별어를 더해도 한국어라서 지웠다 — CPO ④ 위반").toBe(
        "ELIGIBLE",
      );
      expect(after.reasons).toContain("NAME_LINK");
    });

    it("M-3 🔴 **URL 에 원상품 품번이 있으면 유지** 된다(운영 owner 재사용 · 구조화 칸 공백)", () => {
      /**
       * 🟢 MCQ-02 ⒝ 의 자리 — 후보 **제목·URL** 에 원상품 품번이 그대로 있는 경우다.
       *    🔴 구조화 품번 칸이 비어 있어도 **국내 후보가 사라지지 않아야** 한다.
       */
      const got = evaluateCandidateEligibility({
        originBrand: "Bobo Choses",
        originModelCode: "B226AC009",
        originTitle: "Hug Hairy Monster T-shirt",
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: "[BOBO CHOSES]T-Shirt - B226AC009 - 미니부띠끄",
        candidateUrl: "https://example.kr/goods/1",
        candidateDescription: null,
      });
      expect(got.eligibility, "🔴🔴 제목의 원상품 품번을 못 읽었다").toBe("ELIGIBLE");
      expect(got.reasons, "🔴 품번 연결로 적지 않았다").toContain("CODE_LINK");
      /** 🔴 **판매처 자체 SKU 를 품번으로 승격하지 않는다** — 다른 번호는 연결이 아니다. */
      const other = evaluateCandidateEligibility({
        originBrand: "Bobo Choses",
        originModelCode: "B226AC009",
        originTitle: "Hug Hairy Monster T-shirt",
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: "[BOBO CHOSES]T-Shirt - 76A7D-320-01 - 미니부띠끄",
        candidateUrl: "https://example.kr/goods/2",
        candidateDescription: null,
      });
      expect(other.reasons, "🔴🔴 판매처 자체 번호를 품번 연결로 읽었다").not.toContain("CODE_LINK");
    });
  });

  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 G — **일반 제목 완전일치는 «단독으로» 자격이 아니다**(MCQ-02.1 · CPO 불허)
   * ════════════════════════════════════════════════════════════════════════════
   */
  describe("G 🔵🔵 일반 제목 충돌 안전성", () => {
    it("G-1 🔴🔴 **일반 단어로만 된 제목이 완전히 같아도 통과하지 못한다**", () => {
      /**
       * 🔴 CPO 문장 — 「다른 판매처가 같은 일반적인 제목을 사용했다고 해서 반드시 같은
       *    실물 상품이라는 보장은 없습니다.」 🟢 그 모양을 **직접** 세워 막힘을 단언한다.
       * 🔴 품번·상세설명·URL 품번이 **하나도 없다** — 제목만 글자 그대로 같다.
       */
      const got = evaluateCandidateEligibility({
        originBrand: "Bobo Choses",
        originModelCode: null,
        originTitle: "Bobo choses long sleeve T-shirt",
        candidateBrand: "Bobo Choses",
        candidateModelCode: null,
        candidateTitle: "Bobo choses long sleeve T-shirt",
        candidateUrl: "https://other-shop.example/products/12345",
        candidateDescription: null,
      });
      expect(got.eligibility, "🔴🔴 일반 제목 일치만으로 신규 후보가 통과했다").toBe("EXCLUDED");
      expect(got.reasons[0]).toBe("BRAND_ONLY_NO_IDENTITY");
      /** 🔴 **상품명 연결로 적지도 않는다** — 일반 단어를 식별어로 승격하지 않는다. */
      expect(got.reasons, "🔴 일반 단어를 상품명 연결로 셌다").not.toContain("NAME_LINK");
    });

    it("G-2 🟢🟢 **기존 운영 SAME 2건은 «품번» 으로 보존된다** — 제목 때문이 아니다", () => {
      /**
       * 🟢 실측 그대로다 — 원상품 `bobochoses.com/.../**b226tc174**-…`(DB `sku` 는 `""`) ·
       *    후보 `bobochoses.co.jp/products/**b226tc174**-…` · 운영 verdict **SAME** ·
       *    matchTruth **STRONG_IDENTIFIER** · blocker **0**.
       * 🔴 이 단언이 **G-1 과 쌍** 이다 — 같은 제목인데 한쪽은 통과하고 한쪽은 막힌다.
       *    가르는 것은 **품번** 하나다.
       */
      const got = evaluateCandidateEligibility({
        originBrand: "Bobo Choses",
        originModelCode: "B226TC174",
        originTitle: "Bobo choses long sleeve T-shirt",
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: "Bobo choses long sleeve T-shirt",
        candidateUrl:
          "https://bobochoses.co.jp/products/b226tc174-bobo-choses-long-sleeve-t-shirt",
        candidateDescription: null,
      });
      expect(got.eligibility, "🔴🔴 품번 근거가 있는 기존 SAME 을 지웠다").toBe("ELIGIBLE");
      expect(got.reasons, "🔴 품번 연결로 적지 않았다").toContain("CODE_LINK");
    });

    it("G-3 🔴 **URL 품번이 없으면 그 2건도 통과하지 못한다** — 반사실", () => {
      /** 🟢 G-2 와 **입력이 같고 URL 만 다르다** ⟹ 가르는 축이 품번임을 양방향으로 잠근다. */
      const got = evaluateCandidateEligibility({
        originBrand: "Bobo Choses",
        originModelCode: "B226TC174",
        originTitle: "Bobo choses long sleeve T-shirt",
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: "Bobo choses long sleeve T-shirt",
        candidateUrl: "https://bobochoses.co.jp/products/some-other-handle",
        candidateDescription: null,
      });
      expect(got.eligibility, "🔴🔴 품번 없이 통과했다 — 일반 제목 규칙이 되살아났다").toBe(
        "EXCLUDED",
      );
    });
  });

  it("S-1 🔵🔵 **서버가 후보 목록을 거른다 — 가격 집계 입력은 불변이다**", () => {
    const ROUTE = readFileSync(
      join(__dirname, "..", "..", "..", "api", "price-history", "check", "route.ts"),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, " ");
    /**
     * 🔴🔴 **CPO §2 — 「단순히 화면에서 숨기는 것으로 완료하지 않는다」.**
     *    ⟹ 응답 후보 배열 **여섯 전부** 가 자격 필터를 거친다.
     */
    expect(ROUTE, "🔴🔴 서버가 후보 목록을 거르지 않는다").toContain("const filterList = (");
    for (const key of [
      "webSearchEvidence",
      "domesticListingEvidence",
      "overseasAutoEvidence",
      "urlCandidateEvidence",
      "geminiEvidence",
      "reviewedSameEvidence",
    ]) {
      expect(ROUTE, `🔴 그 배열이 안 걸러진다: ${key}`).toContain(
        `${key}: attachDerivedKrw(filterList(domesticShop.${key}), krwByUrl)`,
      );
    }
    /**
     * 🔴🔴🔴 **가격 집계 입력은 «걸러지지 않는다»** — CPO §4 의 불변 조건이다
     *    (「시장가격·recommendedPrice·가격 집계에 영향이 없어야 한다」).
     * 🟢 `transientEvidence` 조립부에 자격 어휘가 **하나도 없음** 을 단언한다.
     */
    const miStart = ROUTE.indexOf("const transientEvidence =");
    expect(miStart, "🔴 MI 입력 조립부가 사라졌다 — 이 단언의 전제가 깨졌다").toBeGreaterThan(0);
    const miEnd = ROUTE.indexOf(["compute", "MarketIntelligence("].join(""), miStart);
    expect(miEnd, "🔴 집계 호출을 못 찾았다").toBeGreaterThan(miStart);
    const miBlock = ROUTE.slice(miStart, miEnd);
    expect(miBlock, "🔴🔴 가격 집계 입력을 걸렀다 — CPO §4 위반").not.toContain("filterList");
    expect(miBlock, "🔴🔴 가격 집계 입력에 자격 술어가 들어갔다").not.toContain(
      ["isCandidate", "InMiList"].join(""),
    );
    /**
     * 🟢 거른 건수를 **응답에 남긴다** — 조용히 사라지지 않는다.
     *
     * 🔴🔴 **1차 단언이 뚫렸다. 그 기록을 남긴다** — `toContain("candidateListFilter")`
     *    는 **선언문** 이 만족시키므로, 응답 객체에서 그 칸을 **지워도 통과** 했다
     *    (음성대조 M3 가 PASS 로 나왔다). 🟢 그래서 **응답 객체에 실리는 자리** 를
     *    직접 단언한다 — 선언만 남기고 내보내지 않으면 이제 FAIL 한다.
     */
    expect(ROUTE, "🔴 거른 건수를 계산하지 않는다").toContain("const candidateListFilter = {");
    const spreadStart = ROUTE.indexOf("const domesticShopWithKrw = domesticShop");
    expect(spreadStart, "🔴 응답 조립부가 사라졌다").toBeGreaterThan(0);
    const spreadBlock = ROUTE.slice(spreadStart, ROUTE.indexOf(": domesticShop;", spreadStart));
    expect(
      spreadBlock,
      "🔴🔴 몇 건이 빠졌는지 **응답에** 실리지 않는다 — 후보가 조용히 사라진다",
    ).toContain("candidateListFilter,");
    /**
     * 🔴🔴🔴 **원상품 품번은 «운영 값» 이다 — DB `sku` 칸 혼용 금지(CPO 두 번 정정).**
     *    🔴 1차 구현이 `product.sku?.value` 를 넘겼고 이 단언이 그것을 **고정했다** ⟹
     *       계약이 **틀린 값을 지키고 있었다**. 🟢 운영 owner 를 부르도록 바꿨다.
     */
    expect(ROUTE, "🔴🔴 DB sku 칸을 운영 품번으로 썼다").not.toContain(
      "modelCode: product.sku?.value",
    );
    expect(ROUTE, "🔴 운영 Identity owner 를 부르지 않는다").toContain(
      "const originDna = buildProductIdentityDna(product)",
    );
    expect(ROUTE).toContain("modelCode: originDna.brandModelCode ?? null");
    /**
     * 🔴 **발굴 원본을 지우지 않는다**(CPO 금지 「원시 검색 결과 삭제」) — 순수 필터다.
     *    런너 산출을 되쓰는 대입이 없음을 단언한다.
     */
    expect(ROUTE, "🔴 런너 산출을 덮어썼다").not.toContain("domesticShop.webSearchEvidence =");
  });

  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 D — **음성 대조를 «후보 데이터 변이» 로 한다**(CPO §5 명시)
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **CPO 지시** — 「음성 대조는 코드 문자열 제거가 아니라 **실제 후보 데이터
   *    변이** 로 수행한다」. 🔴 그 지시가 나온 이유를 적는다 — 「단언을 지우면 통과」는
   *    **언제나 통과** 하므로 아무것도 증명하지 못한다(이 세션에서 실제로 걸렸다).
   * 🟢 그래서 아래는 **운영 fixture 의 실제 후보 한 칸만** 바꿔 판정이 **뒤집히는지** 본다.
   *    🔴 fixture 파일은 **쓰지 않는다** — 읽은 객체를 메모리에서만 바꾼다.
   */
  describe("D 🔵🔵 후보 데이터 변이 — 판정이 실제로 뒤집힌다", () => {
    /** 🟢 CEO SAME 4건 중 **상세설명으로 살아남는** 후보(donokids)를 대상으로 쓴다. */
    const pick = (key: string) => {
      const d = read("mmcl01-ceo-label.json") as { rows: LabelRow[] };
      const hit = d.rows
        .flatMap((r) => r.candidates.map((c) => ({ r, c })))
        .find((x) => x.c.url.includes(key));
      expect(hit, `🔴 ${key} 를 못 찾았다 — 변이의 전제가 깨졌다`).toBeTruthy();
      return hit!;
    };
    const run = (x: { r: LabelRow; c: LabelRow["candidates"][number] }, patch: Record<string, unknown>) =>
      evaluateCandidateEligibility({
        originBrand: x.r.originBrand,
        originModelCode: x.r.originOpCode,
        originTitle: x.r.originTitle,
        candidateBrand: x.c.candidateBrand,
        candidateModelCode: x.c.candidateCode,
        candidateTitle: x.c.candidateTitle,
        candidateUrl: x.c.url,
        candidateDescription: x.c.descriptionRaw,
        conflicts: x.c.blockers,
        candidateArrival: x.c.fetchStatus ?? null,
        ...patch,
      });

    /**
     * 🔵🔵 **D-1 — 변이가 내 가설을 정정했다. 그 사실을 계약에 적는다.**
     *
     * 🔴 1차 변이는 「상세설명에서 **품번만** 지우면 빠질 것」이었는데 **그대로 유지** 됐다.
     * 🟢 실측 원인 — donokids 의 상세설명은 **제목과 같은 46자 문자열** 이고
     *    `#226AC073` **그리고** `Taxi Saurus Tag denim pants` 를 **둘 다** 들고 있다
     *    ⟹ 품번을 지워도 **상품명 축** 이 남는다.
     * ⟹ 🔴 그래서 **두 단계로** 변이한다 — ⒜ 품번만 지우면 **살아 있어야** 하고(그 축이
     *    실제로 독립이라는 증거) ⒝ 원상품 식별정보를 **전부** 지우면 **빠져야** 한다.
     */
    it("D-1 🔴 상세설명 축은 **둘** 이다 — 품번을 지워도 상품명이 남고, 둘 다 지우면 빠진다", () => {
      const x = pick("donokids");
      expect(run(x, {}).eligibility, "🔴 변이 전부터 제외였다 — 분모가 없다").toBe("ELIGIBLE");
      const raw = x.c.descriptionRaw ?? "";
      const code = (x.r.originOpCode ?? "").toUpperCase();
      /* ⒜ 품번만 제거 — 🟢 상품명 축이 남아 유지된다. */
      const noCodeDesc = raw
        .replace(new RegExp(code, "gi"), " ")
        .replace(new RegExp(code.slice(1), "gi"), " ");
      expect(noCodeDesc.length, "🔴 지운 것이 없다 — 변이가 적용되지 않았다").toBeLessThan(raw.length);
      expect(
        run(x, { candidateDescription: noCodeDesc, candidateTitle: null }).eligibility,
        "🔴 품번을 지웠다고 상품명 축까지 죽었다",
      ).toBe("ELIGIBLE");
      /* ⒝ 상품명 식별어까지 제거 — 🔴 이제는 빠져야 한다. */
      let bare = noCodeDesc;
      for (const t of identifyingNameTokens(x.r.originTitle, x.r.originBrand)) {
        bare = bare.replace(new RegExp(t, "gi"), " ");
      }
      expect(bare.length, "🔴 상품명 변이가 적용되지 않았다").toBeLessThan(noCodeDesc.length);
      const after = run(x, { candidateDescription: bare, candidateTitle: null });
      expect(after.eligibility, "🔴🔴 원상품 식별정보를 전부 지웠는데 유지됐다").not.toBe("ELIGIBLE");
    });

    it("D-2 🔴 **후보 제목에 원상품 브랜드를 심으면** 무관 후보가 되살아난다", () => {
      const x = pick("diesel-viker-jeans");
      expect(run(x, {}).eligibility, "🔴 그 후보가 제외가 아니었다").toBe("EXCLUDED");
      /**
       * 🟢 **브랜드 축이 실제로 발화하는지** 를 반대쪽에서 증명한다 — 제목에 원상품
       *    브랜드를 넣으면 유지로 바뀐다. 🔴 이것이 **그 축을 지우면 안 되는 이유** 다.
       */
      const after = run(x, {
        candidateTitle: `${x.r.originBrand} ${x.c.candidateTitle ?? ""}`,
        candidateBrand: null,
        conflicts: [],
      });
      /**
       * 🔵🔵 **MCQ-02 — 브랜드 축은 «발화하지만» 단독으로는 자격이 되지 않는다.**
       *    🔴 그래서 변이의 기대값이 「유지」가 아니라 **「사유가 바뀐다」** 다 —
       *       축이 죽었는지(`NO_IDENTITY_LINK`)와 축은 살아 있는지
       *       (`BRAND_ONLY_NO_IDENTITY`)를 **구분해서** 단언한다.
       */
      expect(after.reasons, "🔴🔴 브랜드 축이 발화하지 않는다").toContain("BRAND_LINK");
      expect(after.reasons[0], "🔴 브랜드 단독 사유가 아니다").toBe("BRAND_ONLY_NO_IDENTITY");
      expect(after.eligibility, "🔴 브랜드 단독이 목록에 들어왔다").toBe("EXCLUDED");
    });

    it("D-3 🔴 **후보 품번을 다른 모델로 바꾸면** CEO SAME 도 제외된다", () => {
      const x = pick("taxi-saurus-tag-denim-pants-by-bobo");
      expect(run(x, {}).eligibility).toBe("ELIGIBLE");
      const after = run(x, {
        candidateModelCode: "ZZ99XX11",
        candidateDescription: ["Product", " code ZZ99XX11"].join(""),
        candidateTitle: null,
      });
      expect(after.eligibility, "🔴🔴 다른 모델 품번이 통과했다").toBe("EXCLUDED");
      expect(after.reasons).toContain("MODEL_CODE_CONFLICT");
    });

    it("D-4 🔴 **도착지만 바꿔도** 판정이 뒤집힌다 — 그것이 apron dress 를 가른 축이다", () => {
      const x = pick("taxi-saurus-tag-denim-pants-by-bobo");
      expect(run(x, {}).eligibility).toBe("ELIGIBLE");
      for (const bad of ["REDIRECTED_AWAY", "UNREACHABLE", "NOT_PRODUCT_URL"]) {
        const after = run(x, { candidateArrival: bad });
        expect(after.eligibility, `🔴🔴 ${bad} 가 통과했다`).toBe("EXCLUDED");
        expect(after.reasons).toEqual(["NOT_PRODUCT_ARRIVAL"]);
      }
    });

    it("D-5 🔴 **원상품 식별어를 일반 단어로만 바꾸면** 상품명 축이 죽는다", () => {
      const x = pick("donokids");
      const after = run(x, {
        originTitle: "Denim Blue Pants",
        originBrand: null,
        originModelCode: null,
        candidateDescription: null,
      });
      expect(after.eligibility, "🔴🔴 일반 단어만으로 유지됐다").not.toBe("ELIGIBLE");
    });
  });

  it("C-1 🔴🔴 **반사실 — 일반 단어를 식별어로 세면 무관 후보가 되살아난다**", () => {
    const d = read("mmcl01-ceo-label.json") as { rows: LabelRow[] };
    /**
     * 🔴 22건 제외가 **전부 `EXPLICIT_CONFLICT`** 로 나왔다 ⟹ 「일반 단어 규칙이
     *    기여하지 않았다」로 읽힐 수 있다. 🟢 그래서 **그 규칙만 끈** 반사실을 잰다:
     *    「원상품 제목 토큰을 **일반어 제거 없이** 세고 2개 이상 겹치면 NAME_LINK」.
     * 🔴 그러면 **충돌 판정보다 NAME_LINK 가 먼저** 걸려 유지로 뒤집힌다
     *    (이 파일 술어의 순서가 그렇다 — 연결 근거가 있으면 충돌을 보지 않는다).
     */
    const rawTokens = (t: string | null) => [
      ...new Set(
        (t ?? "").toLowerCase().replace(/[^a-z0-9가-힣\s]/g, " ").split(/\s+/).filter((x) => x.length >= 3),
      ),
    ];
    const rescued: string[] = [];
    for (const r of d.rows) {
      const raw = rawTokens(r.originTitle);
      for (const c of r.candidates) {
        const real = evaluateCandidateEligibility({
          originBrand: r.originBrand,
          originModelCode: r.originOpCode,
          originTitle: r.originTitle,
          candidateBrand: c.candidateBrand,
          candidateModelCode: c.candidateCode,
          candidateTitle: c.candidateTitle,
        candidateUrl: c.url,
          candidateDescription: c.descriptionRaw,
          conflicts: c.blockers,
        candidateArrival: c.fetchStatus ?? null,
        });
        if (real.eligibility !== "EXCLUDED") continue;
        const cn = (c.candidateTitle ?? "").toLowerCase();
        const overlap = raw.filter((t) => cn.includes(t));
        /** 🔴 술어와 **같은 임계** 로 비교한다(식별어 1개 원상품 고려). */
        if (overlap.length >= (raw.length <= 1 ? 1 : 2)) rescued.push(`${c.domain} ← ${overlap.join("+")}`);
      }
    }
    /* eslint-disable no-console */
    console.log("\n═══ C-1 ​반사실: 일반어를 식별어로 세면 되살아나는 무관 후보 ═══");
    for (const x of rescued) console.log("  🔴 " + x);
    console.log(`  ⇒ ${rescued.length}건이 되살아난다 — 일반 단어 규칙이 막고 있는 수다`);
    /* eslint-enable no-console */
    /** 🟢 그 수가 **0 이 아니어야** 일반 단어 규칙에 실효가 있다. */
    expect(rescued.length, "🔴 일반 단어 규칙이 아무것도 막지 않는다").toBeGreaterThanOrEqual(1);
  });

  it("C-2 🔵🔵 **전수 364 영향 측정** — 제외·유지·확인 불가와 사유 분포", () => {
    const base = read("mmse01-baseline.json") as {
      bySnapshot: {
        snapshot_id: string;
        origin_brand: string | null;
        origin_sku: string | null;
        origin_title: string | null;
        origin_desc: string | null;
        source_url: string | null;
        shopify_type: string | null;
      }[];
      rows: {
        snapshot_id: string | null;
        candidate_url: string;
        candidate_domain: string | null;
        candidate_title: string | null;
        market: string | null;
        system_verdict: string | null;
        blockers: unknown;
      }[];
    };
    const snap = new Map(base.bySnapshot.map((s) => [s.snapshot_id, s]));
    const rows = base.rows.filter((r) => r.snapshot_id != null);
    expect(rows, "🔴 분모가 364 가 아니다").toHaveLength(364);

    const tally: Record<string, number> = {};
    const why: Record<string, number> = {};
    let keptSame = 0;
    let droppedSame = 0;
    let krKept = 0;
    let krBefore = 0;
    for (const r of rows) {
      const s = snap.get(r.snapshot_id!);
      /**
       * 🔴🔴 **후보 구조화 브랜드·품번은 저장되지 않는다**(MMCS-01 실측 0/364).
       *    🟢 그래서 전수에서는 **제목 + 저장 blocker** 로만 자격을 본다 —
       *    🔴 이 측정은 **하한** 이다(상세설명·구조화가 있으면 더 살아난다).
       */
      /**
       * 🔵🔵 MI-CANDIDATE-ELIGIBILITY-02 — **원상품 운영 품번을 넘긴다.**
       *    🔴 1차에 `null` 로 비워 새 축(모델 품번 충돌)이 **발화하지 않았다** ⟹
       *       「전수에서 영향 0」이 **측정이 아니라 미발화** 였다.
       *    🟢 owner 순서 그대로 해석한다(설명문 → 제목 → URL slug · DB `sku` 아님).
       */
      const originCode =
        extractLabeledProductCode(s?.origin_desc ?? null) ??
        extractCodeLikeTitleToken(s?.origin_title ?? null) ??
        extractCodeLikeSlugSegment(extractUrlSlug(s?.source_url ?? null));
      const res = evaluateCandidateEligibility({
        originBrand: s?.origin_brand ?? null,
        originModelCode: originCode,
        originTitle: s?.origin_title ?? null,
        candidateTitle: r.candidate_title,
        /**
         * 🔴🔴 **MCQ-02.1 — 이 칸이 빠져 있었고 그 탓에 전수 측정이 과소였다.**
         *    MCQ-02 가 품번 확인 건초더미에 **URL** 을 넣었는데(운영
         *    `confirmBrandCodeInEvidence`) 이 측정 블록만 그것을 **넘기지 않았다** ⟹
         *    🔴 「브랜드 단독 10건」·「CODE_LINK 15」가 **URL 축 없이** 나온 값이었다.
         * 🟢 실측 — 이 칸 하나로 `b226tc174` 두 건이 **품번 연결** 로 바뀐다
         *    (원상품 DB `sku` 는 `""` 인데 운영 해석이 slug 에서 품번을 낸다).
         */
        candidateUrl: r.candidate_url ?? null,
        conflicts: Array.isArray(r.blockers) ? (r.blockers as string[]) : null,
      });
      tally[res.eligibility] = (tally[res.eligibility] ?? 0) + 1;
      for (const x of res.reasons) why[x] = (why[x] ?? 0) + 1;
      if (r.market === "KR") krBefore += 1;
      if (res.eligibility !== "EXCLUDED") {
        if (r.market === "KR") krKept += 1;
        if (r.system_verdict === "SAME") keptSame += 1;
      } else if (r.system_verdict === "SAME") droppedSame += 1;
    }
    /* eslint-disable no-console */
    console.log("\n═══ C-2 ​전수 364 영향(🔴 하한 — 후보 구조화·상세설명 미저장) ═══");
    console.log("  자격 분포: " + JSON.stringify(tally));
    console.log("  사유 분포: " + JSON.stringify(why));
    console.log(`  🔴 기존 운영 SAME — 유지 ${keptSame} / 제외 ${droppedSame}`);
    console.log(`  🇰🇷 국내 후보 — 기존 ${krBefore} → 유지 ${krKept}`);
    /* eslint-enable no-console */
    /** 🔴🔴 **기존 운영 SAME 을 하나도 지우지 않는다**(CPO 성공 기준 ④). */
    expect(droppedSame, "🔴🔴 기존 운영 SAME 을 제외했다").toBe(0);
    expect(tally.EXCLUDED, "🔴 제외가 0 이면 아무것도 고치지 못했다").toBeGreaterThan(0);
    /**
     * 🔴🔴 **음성 대조 M6·M7 이 통과했다 — 그 둘은 22건에서 효과가 안 보인다.**
     * ```
     * M6 브랜드를 **후보 제목에서** 찾는 경로 제거   ⟹ 전수에서 BRAND_LINK 가 줄어든다
     * M7 식별어 1개 원상품의 임계를 2로              ⟹ 운영 SAME 2건이 다시 제외된다
     * ```
     * 🟢 그래서 **전수 실측값** 으로 잠근다(이 숫자가 바뀌면 FAIL 한다).
     */
    /**
     * 🔵🔵 **MI-CANDIDATE-QUALITY-01 전수 실측 — 제거 집합은 «바뀌지 않았다».**
     * ```
     * 문턱을 올렸을 때   ELIGIBLE 130 · EXCLUDED **158** · 확인불가 76
     * 도착지로 갈랐을 때  ELIGIBLE 201 · EXCLUDED **158** · 확인불가  5
     * ```
     * 🔴🔴 **EXCLUDED 가 158 로 같다** ⟹ 두 안이 **지우는 후보는 동일** 하고, 바뀐 것은
     *    「관측된 브랜드 연결 후보 71건을 **확인 불가로 적을 것인가**」뿐이다.
     *    🟢 그래서 **recall 을 잃지 않는 쪽** 을 택했다.
     * 🔴 남은 확인불가 **5** 는 제목조차 없는 행이다(원문 0) — 「없음」이 아니다.
     */
    expect(tally.ELIGIBLE, "🔴 유지 수가 바뀌었다").toBe(194);
    expect(tally.EXCLUDED, "🔴 제외 수가 바뀌었다").toBe(165);
    expect(tally.UNVERIFIABLE, "🔴 확인 불가 수가 바뀌었다").toBe(5);
    /**
     * 🔵🔵🔵 **MCQ-02.1 전수 영향 — 브랜드 단독 10건 중 «7» 만 제외되고, 살아남는 3건은
     *    «전부 품번 축» 이다.**
     * ```
     * 브랜드 단독으로 «분류» 된 행        10   (🔴 그 분류는 **URL 축 없이** 센 값이었다)
     *   ⒜ 후보 **URL 에 원상품 품번** `b226tc174`              2  🟢 유지 — **품번 연결**
     *      (원상품 DB `sku` 는 `""` · 운영 해석이 slug 에서 품번을 낸다)
     *   ⒝ 후보 **제목에 원상품 품번** 그대로(market KR)        1  🟢 유지 — **품번 연결**
     *   ⒞ 진짜 브랜드 단독                                  7  🔴 제외
     * ```
     * 🔴🔴 **그래서 「일반 제목 완전일치」 규칙은 아무것도 보존하지 않았다** — 내가 ⒜의
     *    원인을 제목으로 **잘못 적었고**, CPO 가 그 규칙을 보편 근거로 승인하지 않은 판단이
     *    맞았다. 🟢 규칙을 지우고 다시 재어 **유지 수가 한 건도 바뀌지 않았다**.
     * 🔴🔴 ⒜⒝를 같이 제외하면 **기존 운영 SAME 과 국내 후보가 줄어든다** — CPO 가
     *    경고한 「구조화 필드 누락과 원문 미관측을 혼동」 바로 그 자리다.
     */
    expect(why.BRAND_ONLY_NO_IDENTITY, "🔴 브랜드 단독 제외 수가 바뀌었다").toBe(7);
    /** 🟢 운영 품번 확인(제목·URL)이 **실제로 발화한다** — 0 이면 ⒝가 죽는다. */
    expect(why.CODE_LINK ?? 0, "🔴🔴 품번 연결이 한 번도 발화하지 않았다").toBeGreaterThan(0);
    expect(keptSame, "🔴 운영 SAME 유지 수가 바뀌었다").toBe(83);
    expect(krKept, "🔴🔴 국내 후보가 줄었다").toBe(krBefore);
    /** 🔴 M6 — 제목에서 브랜드를 찾는 경로가 **140건** 을 살린다. */
    expect(why.BRAND_LINK, "🔴 브랜드 연결 수가 바뀌었다 — 제목 조회 경로를 확인하라").toBe(140);
    /**
     * 🔵 **MCQ-02.1 — 193 → 191 로 되돌렸다.** 「일반 제목 완전일치」 규칙을 **지웠다**
     *    (CPO 불허). 🟢 그래도 그 2건은 **품번 축** 으로 살아남는다(아래 G-2).
     */
    expect(why.NAME_LINK, "🔴 상품명 연결 수가 바뀌었다").toBe(191);
    /** 🔴 일반어만 겹친 제외와 근거 없음 제외를 **갈라** 잠근다. */
    expect(why.GENERIC_TOKENS_ONLY, "🔴 일반어 제외 수가 바뀌었다").toBe(1);
    expect(why.EXPLICIT_CONFLICT, "🔴 충돌 제외 수가 바뀌었다").toBe(155);
    /**
     * 🔴🔴 **새 축(모델 품번 충돌)은 전수에서 «발화하지 않는다» — 그 사실을 잠근다.**
     *    `candidate_reviews` 에 **후보 구조화 품번·상세설명 칸이 없다**(MMCS-01 실측 0/364)
     *    ⟹ `candidateModelCodeForConflict` 가 전건 `null` 이고 비교가 성립하지 않는다.
     * 🔴 그래서 「전수에서 영향 0」을 **「안전하다」로 읽지 않는다** — **측정 불가** 다.
     * 🟢 그 축의 실측은 **라이브 관측 22건**(B-1)에서만 가능하다.
     */
    expect(why.MODEL_CODE_CONFLICT ?? 0, "🔴 전수에서 새 축이 발화했다 — 서술을 갱신해야 한다").toBe(0);
    const candCodes = rows.filter(
      (r) => candidateModelCodeForConflict(null, null) != null || (r as { candidate_brand?: unknown }).candidate_brand != null,
    );
    expect(candCodes, "🔴 후보 품번·브랜드가 저장되기 시작했다 — 새 축을 전수로 재야 한다").toHaveLength(0);
    /** 🟢 **원상품 품번은 실제로 해석됐다**(미발화 원인이 후보 측임을 증명한다). */
    const withOriginCode = base.bySnapshot.filter(
      (s) =>
        (extractLabeledProductCode(s.origin_desc) ??
          extractCodeLikeTitleToken(s.origin_title) ??
          extractCodeLikeSlugSegment(extractUrlSlug(s.source_url))) != null,
    );
    /**
     * 🔵🔵 S1(2026-12-12) — **115 → 112 로 교정한다.** 그 차이를 조사한 결과:
     * ```
     * 운영 해서 단계 분해(같은 fixture · 같은 함수)   설명문 40 + 제목 0 + slug 72 = **112**
     * 현재 단언이 기대한 수                            115
     * 🔴 그 단언이 들어온 커밋 `8dca39a2` 이후 이 상승 경로에서
     *    바뀐 파일은 **하나도 없다** — 테스트·fixture·`product-facts.ts` 전부
     *    `origin/main` 과 **바이트 동일** 이고 세 추출기는 전부 순수 함수다.
     * ⟹ 그러므로 이 수는 **커밋 시점에도 112** 었고, `115` 는 다른 식에서
     *    온 값이다(그 커밋은 이 단언을 **FAIL 상태로** 남겼다).
     * ```
     * 🟢 잡는 의도는 그대로 살아 있다 — 바로 위 `originSku`(43)와 **다른 수** 이부터
     *    함께 잠긴다. 🔴 운영 추출기를 한 줄도 바꾸지 않았다.
     */
    expect(withOriginCode, "🔴 원상품 품번 해석 수가 바뀌었다").toHaveLength(112);
  });
});
