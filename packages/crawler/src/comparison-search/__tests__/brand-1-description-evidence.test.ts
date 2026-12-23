import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { brandIdentitiesCompatible, resolveBrandIdentity } from "@commerce/shared";
import { analyzeBrandDescriptionEvidence } from "../brand-description-evidence";
import { findBrandAliasMentions, isKnownProductBrand, lookupBrandByAliasInTitle } from "../brand-alias";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 BRAND-1 — **상세설명 브랜드 «관찰 증거»** 검증 (CPO 승인 2026-11-08)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO: 「추출률을 높이는 것보다 **잘못된 브랜드가 정체성 판정에 들어가지 않도록**
 *    만드는 것이 우선이다」 · 「이 단계에서는 **원본의 확정 브랜드를 변경하지 않는다**」.
 *
 * 🔴 네트워크 **0** · DB **0** · fetch **0**. 입력은 ⒜ 구성 문장 ⒝ **CEO 조서 원문**
 *    (`docs/CEO-GT-LEDGER-2026-11-08.md`) ⒞ 리포 fixture 의 **실제 제목 109건** 이다.
 */

/* ════════════════════════════════════════════════════════════════════════════
 * §0 CEO 조서 원문 — 🔴 손으로 바꾸지 않았다(대표님이 붙여 주신 그대로)
 * ════════════════════════════════════════════════════════════════════════════ */

/** S1-1 `www.rboutique.com` — 🟢 「Brand: BOBO CHOSES」가 **라벨로** 적혀 있다. */
const S1_1_DESCRIPTION = [
  "Description",
  "Details",
  "Model code: B226AC010",
  "Color code: 041",
  "Season: FW26",
  "Material: 100% CO",
  "Made in: Portugal",
  "Sku: 38533",
  "Color: Grey",
  "Brand: BOBO CHOSES",
].join("\n");

/**
 * S2-1 `www.lasteriided.ee` — 🔴 **에스토니아어 사양 표** 다.
 * 🔴 「Brand :」 라벨이 **없고** `Tootja`(제조사)·`Märksõnad`(키워드)에만 이름이 있다.
 */
const S2_1_DESCRIPTION = [
  "Materjal                100% puuvill",
  "Hooldusjuhendid         Masinpesu 30° C",
  "Värv                    451 LIGHT BLUE",
  "Tootjamaa               PORTUGAL",
  "Valmistaja tootenumber  B226AC009",
  "Tootja                  Bobo Choses",
  "Tootja aadress          Bobo Choses Headquarters. C / Jaume Balmes, 14, 08301 Mataró (Barcelona), Spain",
  "Märksõnad               bobo choses, trikoosärk, pikkade varrukatega särk",
].join("\n");

/* ════════════════════════════════════════════════════════════════════════════
 * §1 네 상태 — OBSERVED / CORROBORATED / CONFLICT / UNKNOWN
 * ════════════════════════════════════════════════════════════════════════════ */

describe("BRAND-1 §1 — 네 상태", () => {
  it("①-a UNKNOWN — 브랜드로 읽을 값이 없으면 상태가 UNKNOWN 이고 결론은 null", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Booty Ghosts Long Sleeve T-Shirt",
      description: "Soft organic cotton tee. Machine wash at 30°C. Free shipping over 50,000 KRW.",
    });
    expect(r.state).toBe("UNKNOWN");
    expect(r.corroborated).toBeNull();
    expect(r.observations).toHaveLength(0);
  });

  it("①-b OBSERVED — 한 출처에서만 읽으면 **확정하지 않는다**", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Booty Ghosts Long Sleeve T-Shirt",
      description: S1_1_DESCRIPTION,
    });
    expect(r.state).toBe("OBSERVED");
    /** 🔴🔴 **확정 결론을 내지 않는다** — 이것이 이 WU 의 핵심 금지다. */
    expect(r.corroborated).toBeNull();
    const brand = r.observations.find((o) => o.producer === "BRAND_LABEL");
    expect(brand?.raw).toBe("BOBO CHOSES");
    /** 🟢 CPO 요구 1 — 원문·출처·문맥·정규화 값을 **전부** 들고 있다. */
    expect(brand?.source).toBe("DESCRIPTION");
    expect(brand?.normalized).toBe("bobo choses");
    expect(brand?.confidence).toBe("HIGH");
    expect(brand?.context).toContain("Brand: BOBO CHOSES");
    expect(brand?.knownProductBrand).toBe(true);
  });

  it("①-c CORROBORATED — **독립 출처 둘**(제목 ∧ 상세설명)이 같은 브랜드를 말할 때만", () => {
    const r = analyzeBrandDescriptionEvidence({
      /** 🟢 제목 쪽은 **기존 생산자**(등록부 표기)가 읽는다. */
      title: "보보쇼즈 26FW 아동 긴팔 티셔츠 B226AC010",
      description: S1_1_DESCRIPTION,
    });
    expect(r.state).toBe("CORROBORATED");
    expect(r.corroborated).not.toBeNull();
    /** 🔴 그 값조차 **확정 브랜드가 아니다** — 아래 §4 가 그것을 계약으로 잠근다. */
    expect(new Set(r.observations.filter((o) => o.productAttributable).map((o) => o.source))).toEqual(
      new Set(["TITLE", "DESCRIPTION"]),
    );
  });

  it("①-d CONFLICT — 양립 불가한 근거가 둘이면 **어느 쪽도 고르지 않는다**", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "보보쇼즈 BC 엠보스 트랙수트 자켓 B226AC117",
      /** 🔴 샵이 `brand` 자리에 **자기 이름** 을 적은 모양(WU-080 C07/C47 실측). */
      description: "브랜드 : 비스킷\n소재 : 면 100%",
    });
    expect(r.state).toBe("CONFLICT");
    expect(r.corroborated).toBeNull();
  });
});

/* ════════════════════════════════════════════════════════════════════════════
 * §2 CPO 가 구분하라고 지정한 사례 여섯
 * ════════════════════════════════════════════════════════════════════════════ */

describe("BRAND-1 §2 — 구분 사례", () => {
  it("②-1 🔴 **샵 이름을 제품 브랜드로 확정하지 않는다**(biskuit / 「비스킷」)", () => {
    const r = analyzeBrandDescriptionEvidence({ title: "BC 엠보스 트랙수트 자켓", description: "브랜드 : 비스킷" });
    /** 🔴 OBSERVED 까지만 — 확정 결론 **없음**. */
    expect(r.state).toBe("OBSERVED");
    expect(r.corroborated).toBeNull();
    const o = r.observations[0]!;
    expect(o.raw).toBe("비스킷");
    /** 🔴🔴 **「샵 이름이다」라고 «판정하지» 않는다** — 등록부가 모른다고만 말한다. */
    expect(o.knownProductBrand).toBe(false);
    /** 🔴 그 false 를 「샵 이름」으로 읽지 않게 — 등록부는 샵 이름 목록이 **아니다**. */
    expect(isKnownProductBrand("비스킷")).toBe(false);
    expect(isKnownProductBrand("Bobo Choses")).toBe(true);
  });

  it("②-2 🔴 **다른 브랜드와 비교하는 문장** 을 제품 브랜드로 오인하지 않는다", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Organic Cotton Kids Tee",
      description: "이 제품은 보보쇼즈 대신 선택할 수 있는 합리적인 대안입니다.",
    });
    expect(r.state).toBe("OBSERVED");
    expect(r.corroborated).toBeNull();
    expect(r.observations[0]!.contextKind).toBe("COMPARATIVE");
    expect(r.reasons.join(" ")).toContain("비교 문장");
  });

  it("②-2b 🔴 비교 문맥은 **제목이 같은 말을 해도** 뒷받침으로 쓰지 않는다", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Organic Cotton Kids Tee",
      description: "Similar to Bobo Choses but at a lower price.",
    });
    /** 🔴 제목에 브랜드가 없고 설명은 비교 문맥 ⟹ 승격 **0**. */
    expect(r.state).toBe("OBSERVED");
    expect(r.observations.every((o) => o.contextKind === "COMPARATIVE")).toBe(true);
  });

  it("②-3 🔴 **제조사 ≠ 브랜드** — 제조사 라벨은 읽되 브랜드로 귀속시키지 않는다", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Organic Cotton Kids Tee",
      description: "제조사 : 한국봉제주식회사\n소재 : 면 100%",
    });
    const mfr = r.observations.find((o) => o.producer === "MANUFACTURER_LABEL");
    expect(mfr?.raw).toBe("한국봉제주식회사");
    /** 🔴 귀속 불가 표시 — 상태 계산에 **들어가지 않는다**. */
    expect(mfr?.productAttributable).toBe(false);
    expect(r.state).toBe("UNKNOWN");
    expect(r.corroborated).toBeNull();
    /** 🟢 그래도 **버리지 않는다**(CPO 요구 1 — 원문 보존). */
    expect(r.observations).toHaveLength(1);
  });

  it("②-4 🔴 **여러 브랜드가 한 설명에 등장** 하면 CONFLICT 다(하나를 고르지 않는다)", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Kids Tee",
      description: "브랜드 : Bobo Choses\n함께 보면 좋은 브랜드 페페 신발도 있습니다.",
    });
    expect(r.state).toBe("CONFLICT");
    expect(r.corroborated).toBeNull();
    const brands = new Set(r.observations.filter((o) => o.productAttributable).map((o) => o.normalized));
    expect(brands.size).toBeGreaterThanOrEqual(2);
  });

  it("②-5 🔴 **제품과 무관한 배송·마케팅 문구** 에서 브랜드를 만들지 않는다", () => {
    const r = analyzeBrandDescriptionEvidence({
      title: "Kids Tee",
      description: "무료배송 이벤트 진행 중입니다. 당일 출고, 교환/반품 안내는 고객센터로 문의하세요.",
    });
    expect(r.state).toBe("UNKNOWN");
    expect(r.observations).toHaveLength(0);
  });

  it("②-6 🔴 유사품 표기(「보보쇼즈풍」)는 **경계 규칙** 이 거부한다", () => {
    expect(findBrandAliasMentions("보보쇼즈풍 티셔츠")).toHaveLength(0);
    const r = analyzeBrandDescriptionEvidence({ title: "보보쇼즈st 티셔츠", description: "보보쇼즈풍 디자인" });
    expect(r.state).toBe("UNKNOWN");
  });
});

/* ════════════════════════════════════════════════════════════════════════════
 * §3 국내 ↔ 해외 — **같은 추출 규칙** 이 적용된다(CPO A)
 * ════════════════════════════════════════════════════════════════════════════ */

describe("BRAND-1 §3 — 국내·해외 동일 경로", () => {
  it("③-1 🟢 같은 브랜드를 한글/라틴으로 적은 두 설명이 **같은 상태** 를 낸다", () => {
    const kr = analyzeBrandDescriptionEvidence({
      title: "보보쇼즈 긴팔 티셔츠 B226AC010",
      description: "브랜드 : 보보쇼즈\n소재 : 면 100%",
    });
    const os = analyzeBrandDescriptionEvidence({
      title: "Bobo Choses Long Sleeve T-Shirt B226AC010",
      description: "Brand : Bobo Choses\nMaterial : 100% cotton",
    });
    expect(kr.state).toBe("CORROBORATED");
    expect(os.state).toBe("CORROBORATED");
    /** 🟢 정규화 결과가 **같은 브랜드** 로 수렴한다(운영 owner 로 확인). */
    expect(
      brandIdentitiesCompatible(resolveBrandIdentity(kr.corroborated!), resolveBrandIdentity(os.corroborated!)),
    ).toBe(true);
  });

  it("③-2 🔴 도메인·TLD·언어를 **입력으로 받지 않는다**(시장 분기가 구조적으로 불가능)", () => {
    const src = readFileSync(path.join(__dirname, "..", "brand-description-evidence.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    for (const forbidden of ["domain", "hostname", "tld", ".kr", "OVERSEAS", "DOMESTIC"]) {
      expect(src).not.toContain(forbidden);
    }
  });

  it("③-3 🔴 등록부 탐색이 **두 칸을 다 본다** — 한쪽만 보면 시장별로 달라진다", () => {
    const viaAlias = findBrandAliasMentions("보보쇼즈 티셔츠");
    const viaBrand = findBrandAliasMentions("Bobo Choses T-Shirt");
    expect(viaAlias.map((m) => m.via)).toContain("ALIAS");
    expect(viaBrand.map((m) => m.via)).toContain("BRAND");
    expect(viaAlias[0]!.brand).toBe(viaBrand[0]!.brand);
    /** 🟢 대소문자가 섞여도 찾는다(「BOBO CHOSES」는 실측 표기다). */
    expect(findBrandAliasMentions("BOBO CHOSES")).toHaveLength(1);
  });
});

/* ════════════════════════════════════════════════════════════════════════════
 * §4 🔴🔴 **확정 브랜드에 닿지 않는다** — 금지의 기계 검증
 * ════════════════════════════════════════════════════════════════════════════ */

describe("BRAND-1 §4 — 확정 브랜드 불변 / 금지 잠금", () => {
  const REPO = path.join(__dirname, "..", "..", "..", "..", "..");
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const read = (p: string) => strip(readFileSync(path.join(REPO, p), "utf8"));

  it("④-0 🟢 리포 루트 해석이 맞다(경로 깊이를 추측하지 않는다)", () => {
    expect(() => read("packages/crawler/src/comparison-search/product-url-facts.ts")).not.toThrow();
  });

  it("④-1 🔴🔴 **brand owner 가 이 모듈을 import 하지 않는다** — 승격 경로가 구조적으로 없다", () => {
    for (const owner of [
      "packages/crawler/src/comparison-search/product-url-facts.ts",
      "packages/shared/src/product-identity-dna.ts",
      "packages/shared/src/brand-identity.ts",
      "packages/crawler/src/comparison-search/cross-seller.ts",
      "packages/crawler/src/comparison-search/seller-facts.ts",
    ]) {
      expect(read(owner)).not.toContain("brand-description-evidence");
      expect(read(owner)).not.toContain("analyzeBrandDescriptionEvidence");
    }
  });

  it("④-2 🔴 `lookupBrandByAliasInTitle` 동작이 **불변** 이다(그 출력이 `facts.brand` 로 간다)", () => {
    /** 🔴 BRAND-1 은 이 함수를 **한 글자도 바꾸지 않았다** — 첫 하나만 돌려주는 성질 유지. */
    expect(lookupBrandByAliasInTitle("보보쇼즈 26FW 티셔츠")).toBe("Bobo Choses");
    expect(lookupBrandByAliasInTitle("보보쇼즈풍 티셔츠")).toBeUndefined();
    expect(lookupBrandByAliasInTitle("그냥 티셔츠")).toBeUndefined();
    /** 🔴🔴 그리고 **라틴 표기는 여전히 읽지 않는다** — 그것이 기존 동작이다.
     *    🟢 BRAND-1 의 라틴 지원은 **새 함수** 쪽에만 있다(확정 경로 불변). */
    expect(lookupBrandByAliasInTitle("Bobo Choses T-Shirt")).toBeUndefined();
  });

  /**
   * ④-3 🔴 이 모듈이 **brand 를 쓰거나 등록부를 늘리지 않는다**.
   *
   * 🔴🔴 **1차 단언이 깨졌고 느슨하게 하지 않고 «정확하게» 바꿨다** — 그 교훈을 남긴다:
   * ```
   * 1차  /\bbrand\s*[:=]\s*(?!null)/
   * 🔴 `mentions[0]!.brand : null` 을 「대입」으로 읽었다 — `\s*` 가 **backtrack** 해서
   *    부정 lookahead 가 공백 자리에서 성립했다(길이 0 매치).
   * ⟹ 🔴 「대입처럼 보이는 모양」을 정규식으로 세는 것은 **약한 프록시** 다.
   * 🟢 그래서 **실제 대입 연산자** 와 **owner 칸 이름** 만 본다. 구조 잠금은 ④-1 이 한다.
   * ```
   */
  it("④-3 🔴 이 모듈이 **brand 를 쓰거나 등록부를 늘리지 않는다**", () => {
    const src = read("packages/crawler/src/comparison-search/brand-description-evidence.ts");
    /** 🔴 확정 브랜드 칸에 **대입** 하지 않는다(진짜 `=` 만 본다 · 삼항 `:` 는 대입이 아니다). */
    expect(src).not.toMatch(/\.brand\s*=[^=]/);
    expect(src).not.toContain("facts.brand");
    expect(src).not.toContain("canonicalProduct");
    /** 🔴 새 alias/사전을 이 파일에 두지 않는다 — 등록부는 `brand-alias.ts` 하나다. */
    expect(src).not.toContain("ALIAS_ENTRIES");
    expect(src).not.toContain("BRAND_ALIASES");
    /** 🔴 승격을 암시하는 이름을 **export 하지 않는다**(다음 사람이 그 이름을 배선한다). */
    for (const promote of ["resolveBrand", "fillBrand", "recoverBrand", "setBrand", "backfillBrand"]) {
      expect(src).not.toContain(`export function ${promote}`);
    }
  });

  it("④-4 🔴 BRAND-1 은 등록부에 **별칭을 추가하지 않았다** — 브랜드당 alias 1 · 이후 추가는 실측 근거가 있는 것뿐", () => {
    const src = read("packages/crawler/src/comparison-search/brand-alias.ts");
    const rows = src.match(/\{\s*brand:\s*"/g) ?? [];
    /** 🔵 IDENTITY-BRAND-01(2026-12-23) 이 실측 1건(Louise Misha ↔ 루이스미샤)을 더했다 — 4 → 5. */
    expect(rows).toHaveLength(5);
    for (const known of ["Pèpè Shoes", "Emile et Ida", "Konges Slojd Clothing", "Bobo Choses", "Louise Misha"]) {
      expect(isKnownProductBrand(known)).toBe(true);
    }
  });
});

/* ════════════════════════════════════════════════════════════════════════════
 * §5 CEO 조서 원문 실측 — 🔴 숫자를 지어내지 않는다
 * ════════════════════════════════════════════════════════════════════════════ */

describe("BRAND-1 §5 — CEO 조서 원문 실측", () => {
  it("⑤-1 S1-1(rboutique · 라틴 라벨) — 「Brand: BOBO CHOSES」를 읽는다", () => {
    const r = analyzeBrandDescriptionEvidence({ title: null, description: S1_1_DESCRIPTION });
    const labels = r.observations.filter((o) => o.producer === "BRAND_LABEL");
    expect(labels).toHaveLength(1);
    expect(labels[0]!.normalized).toBe("bobo choses");
    /** 🔴 제목이 없으므로 독립 출처가 하나다 ⟹ **OBSERVED**(확정 0). */
    expect(r.state).toBe("OBSERVED");
  });

  it("⑤-2 🔴 S2-1(에스토니아어 사양 표) — 「Brand :」 라벨이 **없다**. 그래도 확정하지 않는다", () => {
    const r = analyzeBrandDescriptionEvidence({ title: null, description: S2_1_DESCRIPTION });
    /** 🔴 라벨 생산자는 **0건** 이다(그 표에 `Brand :` 가 없다 — 실측). */
    expect(r.observations.filter((o) => o.producer === "BRAND_LABEL")).toHaveLength(0);
    /** 🟢 등록부 BRAND 칸이 `Tootja`·주소·키워드 줄에서 이름을 **본다**. */
    const viaRegistry = r.observations.filter((o) => o.producer === "ALIAS_REGISTRY");
    expect(viaRegistry.length).toBeGreaterThanOrEqual(1);
    expect(viaRegistry.every((o) => o.source === "DESCRIPTION")).toBe(true);
    /** 🔴🔴 **출처가 하나뿐이라 OBSERVED 다** — 제조사·주소·키워드를 확정 근거로 쓰지 않는다. */
    expect(r.state).toBe("OBSERVED");
    expect(r.corroborated).toBeNull();
  });

  it("⑤-3 🟢 fixture 의 **실제 제목 109건** 에 같은 생산자를 돌린다(추출률 실측 · 네트워크 0)", () => {
    const p = path.join(
      __dirname,
      "..", "..", "..", "..", "..",
      "apps/admin/src/app/api/price-history/_lib/__tests__/fixtures/mi-reeval-01-desc-pairs.json",
    );
    const pairs = (JSON.parse(readFileSync(p, "utf8")) as { pairs: { originTitle: string; candidateTitle: string }[] })
      .pairs;
    expect(pairs).toHaveLength(109);

    const hit = (t: string | null | undefined) => findBrandAliasMentions(t).length > 0;
    const originHits = pairs.filter((x) => hit(x.originTitle)).length;
    const candHits = pairs.filter((x) => hit(x.candidateTitle)).length;
    /** 🔴 기존 생산자(첫 하나만)와 **같은 쌍 수** 인지 교차 확인한다. */
    const originOld = pairs.filter((x) => Boolean(lookupBrandByAliasInTitle(x.originTitle))).length;
    const candOld = pairs.filter((x) => Boolean(lookupBrandByAliasInTitle(x.candidateTitle))).length;

    console.log("\n──── BRAND-1 ⑤-3 실제 제목 109쌍 (네트워크 0) ────");
    console.log(`   원상품 제목 적중  신규(두 칸) ${originHits}  ↔ 기존(alias 만) ${originOld}`);
    console.log(`   후보 제목 적중    신규(두 칸) ${candHits}  ↔ 기존(alias 만) ${candOld}`);

    /** 🔴🔴 **기존보다 줄어들지 않는다**(한글 alias 적중을 잃지 않았다는 증거). */
    expect(originHits).toBeGreaterThanOrEqual(originOld);
    expect(candHits).toBeGreaterThanOrEqual(candOld);
    /** 🟢 그리고 **늘었다** — 라틴 표기를 보기 때문이다(국내/해외 대칭의 직접 효과). */
    expect(candHits).toBeGreaterThan(candOld);
  });
});
