import {
  type BrandConfidence,
  type EvidenceSource,
  brandIdentitiesCompatible,
  resolveBrandIdentity,
} from "@commerce/shared";
import { findBrandAliasMentions, isKnownProductBrand } from "./brand-alias";
import { BRAND_LABEL_RE } from "./product-evidence";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 BRAND-1 — **상세설명 브랜드 «관찰 증거»**(CPO 승인 2026-11-08 · 관찰 전용)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 파일은 확정 브랜드를 만들지 않는다.** 산출은 관찰 결과이고 어떤 소비처도
 *    `facts.brand` 로 승격하지 않는다. CPO 지시 그대로:
 * ```
 * ❌ 원본 brand 자동 보충·덮어쓰기      ❌ domain = brand
 * ❌ 한글 alias 단순 추가로 추출률 확대   ❌ 판매처 이름을 브랜드로 간주
 * ❌ WU-080 기준선/GT 라벨 변경          ❌ SAME 임계치·matcher 규칙 변경
 * ```
 * 🟢 그래서 **BRAND-0 기준선 15건이 그대로 통과한다**(그 WU 의 음성대조가 심판이다).
 *
 * ── 🔴🔴 착수 전 전수조사로 **지시서 전제 하나가 반쯤 반증됐다** ─────────────────
 * ```
 * 지시서  「기존에 확인된 상세설명 호출부 **부재** 를 해소하되 …」
 * 🔴 실제  `product-evidence.ts:177-178` 이 **이미** 상세설명을 읽는다 —
 *          ⒜ `BRAND_LABEL_RE.exec(desc)`      (「Brand :」 · 「브랜드 :」 라벨)
 *          ⒝ `lookupBrandByAliasInTitle(desc)` (**등록부 alias 를 본문에 적용**)
 * 🟢 그러므로 「없는 것을 새로 만든다」가 아니라 **「있는 것을 상태로 가른다」** 가 맞다.
 * 🔴 그리고 내 직전 보고의 「브랜드 축에 상세설명 추출이 하나도 없다」는 **부정확했다** —
 *    그 말은 **brand owner(`facts.brand`) 경로** 에만 참이고 **Evidence 층엔 거짓** 이다.
 * ```
 * 🔴🔴 **선행 측정도 이미 있다** — `product-url-facts.ts` STAGE 7-5 주석:
 *    「상세설명 BRAND 증거로 메울 수 있는 쌍은 **0** 이었다」. ⟹ 🔴 **추출률 상승을
 *    이 WU 의 성과로 기대하지 않는다.** 이 WU 가 만드는 것은 **상태 구분** 이다.
 *
 * ── 🔵 CPO 가 지정한 네 상태(설계 기준) ↔ 이 파일의 구현 ──────────────────────
 * ```
 * OBSERVED      브랜드 후보 문자열을 발견했다 — 🔴 **그것만으로 확정하지 않는다**
 * CORROBORATED  **독립된 두 출처**(TITLE ∧ DESCRIPTION)가 «같은» 브랜드를 말한다
 * CONFLICT      서로 **양립 불가** 한 브랜드 근거가 둘 이상이다
 * UNKNOWN       제품 브랜드로 읽을 수 있는 값이 없다
 * ```
 * 🔴 **왜 CORROBORATED 의 기준을 「등록부에 있다」로 두지 않았나** — 등록부 적중만으로
 *    뒷받침하면 설명문의 **경쟁 브랜드 언급** 이 그대로 통과한다(CPO 구분 사례 ②).
 *    🟢 「출처 둘이 독립적으로 같은 말을 한다」가 더 좁고 제품 귀속에 가깝다.
 *    🟡 등록부 적중은 **버리지 않고** `knownProductBrand` 관측으로 남긴다.
 *
 * 🔴🔴 **샵 이름을 «가려내는» 독립 축은 없다**(WU-080 §7 D 가 그것을 실격시켰다 —
 *    샵이 `brand` 자리에 자기 이름을 적는다 · C07/C47). 🟢 그래서 이 파일이 하는 일은
 *    **「비스킷」을 샵 이름이라고 판정하는 것이 아니라, 확정하지 않는 것** 이다:
 * ```
 * 「브랜드 : 비스킷」 단독           → OBSERVED  (확정 0)
 * 제목이 「보보쇼즈」라고 말하면      → **CONFLICT**(두 출처가 다른 말을 한다)
 * ```
 * 🔴 그 둘 중 어느 쪽도 **제품 브랜드를 「비스킷」으로 만들지 않는다.**
 */

/** 🔵 CPO 지정 네 상태. 🔴 기존 `EvidenceItem` 에는 이 칸이 없어 **별도 타입** 으로 둔다. */
export type BrandAttributionState = "OBSERVED" | "CORROBORATED" | "CONFLICT" | "UNKNOWN";

/**
 * 어느 생산자가 이 후보를 냈는가. 🔴 **전부 기존 생산자** 다(새 파서 0).
 * ```
 * BRAND_LABEL      product-evidence.ts `BRAND_LABEL_RE` (export 해서 재사용)
 * ALIAS_REGISTRY   brand-alias.ts `findBrandAliasMentions` (등록부·경계 규칙 재사용)
 * MANUFACTURER_LABEL  🔴 **브랜드가 아니다** — 아래 `productAttributable:false` 참고
 * ```
 */
export type BrandEvidenceProducer = "BRAND_LABEL" | "ALIAS_REGISTRY" | "MANUFACTURER_LABEL";

/**
 * 🔵 문맥 분류 — 🔴 **관측 전용** 이고 판정 축이 아니다.
 *
 * `COMPARATIVE` 는 **내리는 방향으로만** 쓴다(CORROBORATED 에서 제외). 🔴 올리는 데는
 * 쓰지 않는다 — 그러면 새 매칭 규칙이 된다.
 */
export type BrandContextKind = "DIRECT" | "COMPARATIVE";

export interface BrandCandidateObservation {
  /** 🔴 **원문 그대로**(공백 정리만). 지어내지 않는다. */
  raw: string;
  /** 🟢 운영 정규화 owner(`resolveBrandIdentity`)의 산출. 읽지 못하면 `null`. */
  normalized: string | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 **등록부가 아는 이름이면 그 정규 브랜드 문자열.** 모르면 `null`.
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **왜 이 칸이 필요한가 — 내 테스트가 거짓 CONFLICT 를 잡았다**:
   * ```
   * 라벨 생산자    「브랜드 : 보보쇼즈」 → raw **「보보쇼즈」**(한글 원문)
   * 등록부 생산자  같은 설명의 「보보쇼즈」 → **「Bobo Choses」**(정규 문자열)
   * ⟹ brandIdentitiesCompatible("bobo choses", "보보쇼즈") = **false** ⟹ CONFLICT
   * ```
   * 🔴🔴 그것이 **WU-080 CF-3 의 악화 기전** 과 같은 모양이다(한글 표기가 비교를
   *    통과하지 못한다). 🟢 **사전을 추가하지 않고** 등록부가 이미 아는 대응을
   *    **조회해서** 비교 키를 맞춘다 — `원문(raw)` 은 **그대로 보존** 한다.
   * 🔴 등록부가 모르는 이름(「비스킷」)은 `null` 이고 **raw 로 비교** 된다 ⟹
   *    샵 이름이 브랜드와 같아지는 일은 **없다**.
   */
  canonicalBrand: string | null;
  /** 🟢 그 owner 가 같이 주는 신뢰도 — 기존 타입을 그대로 쓴다. */
  confidence: BrandConfidence;
  /** 🟢 기존 `EvidenceSource` 타입 그대로(`IMAGE` 는 이 축에서 발생하지 않는다). */
  source: EvidenceSource;
  producer: BrandEvidenceProducer;
  /** 🔵 CPO 요구 1 — 감사를 위한 주변 문맥(원문 창). */
  context: string;
  contextKind: BrandContextKind;
  /** 🟡 등록부가 **제품 브랜드로** 아는 이름인가. 🔴 `false` ≠ 「샵 이름이다」. */
  knownProductBrand: boolean;
  /**
   * 🔴 **제품 브랜드로 귀속시킬 수 있는 후보인가.**
   *    `MANUFACTURER_LABEL` 은 `false` 다 — **제조사 ≠ 브랜드**(CPO 구분 사례 ④).
   *    `false` 인 관찰은 상태 계산에 **들어가지 않는다**(뒷받침도 충돌도 만들지 않는다).
   */
  productAttributable: boolean;
}

export interface BrandDescriptionEvidence {
  state: BrandAttributionState;
  /** 🔴 전부 보존한다 — 상태 계산에서 빠진 것(제조사 등)도 **버리지 않는다**. */
  observations: BrandCandidateObservation[];
  /**
   * 🔴🔴 **확정 브랜드가 아니다.** `CORROBORATED` 일 때만 채워지는 **관찰 결론** 이고,
   *    어떤 소비처도 이것을 `facts.brand` 로 쓰지 않는다(계약이 그것을 잠근다).
   */
  corroborated: string | null;
  /** 🟢 상태가 그렇게 나온 이유 — 사람이 읽는다. */
  reasons: string[];
}

/** 🔴 비교를 **명시** 하는 표현만 본다. 「스타일」·「느낌」 같은 약한 말은 **넣지 않았다**. */
const COMPARATIVE_RE =
  /(?:\bvs\.?\b|\bversus\b|compared?\s+(?:to|with)\b|\bsimilar\s+to\b|\binstead\s+of\b|\balternative\s+to\b|대신|비슷한|유사한)/i;

/**
 * 🔴 **제조사 라벨** — 브랜드 라벨과 **다른 칸** 이다(CPO 구분 사례 ④).
 *
 * 🔵 **PRODUCT-NAME-1 에서 `export` 로 열었다** — 상품명 축도 「제조사명을 상품명으로
 *    오인하지 않는다」를 지켜야 하고, 그 라벨 목록을 **두 벌로 두면 둘이 갈라진다**.
 * 🔴 목록·정규식은 **한 글자도 바꾸지 않았다**.
 */
export const MANUFACTURER_LABEL_RE =
  /(?:^|[\s|·])(?:manufacturer|제조사|제조원|수입사)\s*[:：]\s*(.{1,80}?)(?=[\n|·;]|$)/i;

const CONTEXT_RADIUS = 60;

const tidy = (s: string): string => s.replace(/\s+/g, " ").trim().replace(/[,.;:·|]+$/, "").trim();

function contextAround(text: string, index: number, length: number): string {
  const from = Math.max(0, index - CONTEXT_RADIUS);
  const to = Math.min(text.length, index + length + CONTEXT_RADIUS);
  return tidy(text.slice(from, to));
}

function observe(
  raw: string,
  source: EvidenceSource,
  producer: BrandEvidenceProducer,
  context: string,
  productAttributable: boolean,
): BrandCandidateObservation | null {
  const value = tidy(raw);
  if (!value) return null;
  const identity = resolveBrandIdentity(value);
  /**
   * 🟢 등록부 조회는 **그 등록부의 함수** 로 한다(대응표를 이 파일에 적지 않는다).
   * 🔴 값 **전체** 가 한 브랜드를 가리킬 때만 쓴다 — 긴 문장에서 한 낱말이 걸린 것을
   *    「그 브랜드다」로 쓰면 비교 문장이 그대로 통과한다.
   */
  const mentions = findBrandAliasMentions(value);
  const canonicalBrand = mentions.length === 1 ? mentions[0]!.brand : null;
  return {
    raw: value,
    normalized: identity.value,
    canonicalBrand,
    confidence: identity.confidence,
    source,
    producer,
    context,
    contextKind: COMPARATIVE_RE.test(context) ? "COMPARATIVE" : "DIRECT",
    knownProductBrand: isKnownProductBrand(canonicalBrand ?? identity.value ?? value),
    productAttributable,
  };
}

/** 🔴 비교 키 — 등록부가 아는 이름이면 **정규 문자열**, 모르면 **원문**. 지어내지 않는다. */
const comparisonKey = (o: BrandCandidateObservation): string => o.canonicalBrand ?? o.raw;

export interface BrandDescriptionEvidenceInput {
  /** 🔴 상품명. 교차 확인(독립 출처)에 쓴다 — **합쳐서 훑지 않는다**. */
  title: string | null | undefined;
  /** 🔴 상세설명. 원상품·후보 **둘 다** 이 칸으로 들어온다(같은 경로). */
  description: string | null | undefined;
}

/**
 * 상세설명(+상품명)에서 브랜드 후보를 모아 **네 상태로 가른다**. 순수 함수 · 네트워크 0 · DB 0.
 *
 * 🔴 **국내/해외 분기가 없다** — 도메인·TLD·언어를 **보지 않는다**(CPO A 요구).
 * 🔴 **두 원문을 합치지 않는다** — 합치면 「출처 둘이 독립적으로 같은 말을 한다」를
 *    표현할 수 없다(`product-evidence.ts` 가 같은 이유로 출처를 가른다).
 */
export function analyzeBrandDescriptionEvidence(
  input: BrandDescriptionEvidenceInput,
): BrandDescriptionEvidence {
  const title = input.title ? input.title.normalize("NFKC") : null;
  const desc = input.description ? input.description.normalize("NFKC") : null;
  const observations: BrandCandidateObservation[] = [];
  const reasons: string[] = [];

  /* ── ① 상품명 — 등록부 표기(기존 생산자) ───────────────────────────────── */
  if (title) {
    for (const m of findBrandAliasMentions(title)) {
      const o = observe(m.brand, "TITLE", "ALIAS_REGISTRY", contextAround(title, m.index, m.matched.length), true);
      if (o) observations.push(o);
    }
  }

  /* ── ② 상세설명 — 「Brand :」 라벨(기존 정규식 재사용) ─────────────────── */
  if (desc) {
    const labelHit = BRAND_LABEL_RE.exec(desc);
    if (labelHit?.[1]) {
      const o = observe(
        labelHit[1],
        "DESCRIPTION",
        "BRAND_LABEL",
        contextAround(desc, labelHit.index, labelHit[0].length),
        true,
      );
      if (o) observations.push(o);
    }

    /* ── ③ 상세설명 — 등록부 표기 «전부»(여러 브랜드 등장을 표현한다) ───── */
    for (const m of findBrandAliasMentions(desc)) {
      const o = observe(m.brand, "DESCRIPTION", "ALIAS_REGISTRY", contextAround(desc, m.index, m.matched.length), true);
      if (o) observations.push(o);
    }

    /* ── ④ 상세설명 — 제조사 라벨. 🔴 브랜드로 귀속시키지 «않는다» ───────── */
    const mfr = MANUFACTURER_LABEL_RE.exec(desc);
    if (mfr?.[1]) {
      const o = observe(
        mfr[1],
        "DESCRIPTION",
        "MANUFACTURER_LABEL",
        contextAround(desc, mfr.index, mfr[0].length),
        /* productAttributable */ false,
      );
      if (o) {
        observations.push(o);
        reasons.push("제조사 라벨을 읽었지만 브랜드로 귀속시키지 않았다(제조사 ≠ 브랜드)");
      }
    }
  }

  /* ── 상태 계산 — 🔴 귀속 가능하고 정규화된 관찰만 쓴다 ──────────────────── */
  const usable = observations.filter((o) => o.productAttributable && o.normalized);
  if (usable.length === 0) {
    if (observations.length > 0) reasons.push("후보 문자열은 있었지만 제품 브랜드로 귀속시킬 근거가 없다");
    return { state: "UNKNOWN", observations, corroborated: null, reasons };
  }

  /** 🟢 양립 가능성은 **운영 owner** 로 판정한다 — 자체 비교식을 만들지 않는다. */
  const conflicting = usable.some((a) =>
    usable.some(
      (b) =>
        !brandIdentitiesCompatible(resolveBrandIdentity(comparisonKey(a)), resolveBrandIdentity(comparisonKey(b))),
    ),
  );
  if (conflicting) {
    reasons.push("서로 양립하지 않는 브랜드 근거가 둘 이상이다");
    return { state: "CONFLICT", observations, corroborated: null, reasons };
  }

  /**
   * 🔴 **독립 출처 둘** 을 요구한다 — 같은 출처에서 두 번 읽힌 것은 **하나로 센다**
   *    (「Brand : Bobo Choses」 와 본문의 「보보쇼즈」가 **둘 다 DESCRIPTION** 이면 1개다).
   * 🔴 그리고 비교 문맥(`COMPARATIVE`)은 뒷받침에서 **제외** 한다 — 내리는 방향이다.
   */
  const supportingSources = new Set(usable.filter((o) => o.contextKind === "DIRECT").map((o) => o.source));
  if (supportingSources.size >= 2) {
    reasons.push(`독립 출처 ${supportingSources.size}곳이 같은 브랜드를 말한다`);
    return {
      state: "CORROBORATED",
      observations,
      /** 🟢 원문 표기를 그대로 돌려준다(대문자/정규화형으로 바꾸지 않는다). */
      corroborated: usable.find((o) => o.contextKind === "DIRECT")?.raw ?? null,
      reasons,
    };
  }

  if (usable.every((o) => o.contextKind === "COMPARATIVE")) {
    reasons.push("브랜드 언급이 **비교 문장** 안에만 있다 — 제품 브랜드로 뒷받침하지 않는다");
  } else {
    reasons.push("브랜드 후보를 한 출처에서만 읽었다 — 독립 근거가 부족하다");
  }
  return { state: "OBSERVED", observations, corroborated: null, reasons };
}
