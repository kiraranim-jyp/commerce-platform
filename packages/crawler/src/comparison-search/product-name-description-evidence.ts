import { type EvidenceSource, buildCoreTitleTokens, resolveGarmentForms, tokenizeFactText } from "@commerce/shared";
import { findBrandAliasMentions } from "./brand-alias";
import { type BrandAttributionState, type BrandContextKind, MANUFACTURER_LABEL_RE } from "./brand-description-evidence";
import { PRODUCT_NAME_LABEL_RE } from "./product-evidence";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 PRODUCT-NAME-1 — **상세설명 상품명 «관찰 증거»**(CPO 승인 2026-11-08 · 관찰 전용)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **확정 상품명을 만들지 않는다.** 특히 `titleKo` 는 **등록 payload 의 상품명** 이다
 *    (`packages/listing/src/lotteon/build-payload.ts:378` · `naver/build-payload.ts:561` ·
 *    `lotteon/validate-payload.ts:144`) ⟹ 그 칸을 덮으면 **실제 채널에 나가는 상품명이
 *    바뀐다**. 🔴 이 모듈은 그 칸을 **읽지도 쓰지도 않는다**(계약이 잠근다).
 *
 * ── 🟢 착수 전 전수조사 — **이미 있는 것을 중복 구현하지 않았다** ─────────────
 * ```
 * 제목 토큰      buildCoreTitleTokens(shared:826 · **export**) — 브랜드·색상·소재·
 *                **시즌코드**·사이즈·stopword 를 이미 걷어낸다 ⟹ 🟢 그대로 쓴다
 * 제품 «유형»     resolveGarmentForms(shared:521) — 형태 어휘의 **유일한 owner**
 * 상세설명 라벨   PRODUCT_NAME_LABEL_RE(product-evidence:74) — 「Product Name :」·
 *                「상품명 :」·「제품명 :」. 🟢 **이미 존재하고 이미 호출된다**(:195)
 * 제조사 라벨     MANUFACTURER_LABEL_RE(brand-description-evidence · BRAND-1)
 * 브랜드 언급     findBrandAliasMentions(brand-alias · BRAND-1)
 * 매칭 전처리     normalizeMatchingTitle(title-normalize) — 🔴 「Last Ones In Stock」
 *                꼬리만 떼는 **좁은** 함수다. 상품명 parser 가 아니다(오해 금지)
 * ```
 * 🔴 **새로 쓴 것은 「제외 전용 라벨」 셋뿐** 이다 — 컬렉션 · 라인/시리즈 · 시즌.
 *    🟢 셋 다 **올리는 데 쓰지 않는다**(후보에서 **빼는** 방향으로만 쓴다).
 *
 * ── 🔴 CPO C — 브랜드와 상품명은 **다른 identity 축** 이다 ────────────────────
 * ```
 * ❌ 브랜드가 같다 → 상품명이 같다       ❌ 상품명이 같다 → 브랜드가 같다
 * ❌ 설명에 다른 상품명이 있다 → 그것이 이 상품의 상품명
 * ❌ 등록부에 있다 → 상품명 확정
 * ```
 * 🟢 그래서 이 파일은 **브랜드 확정값을 읽지 않고**(`facts.brand` 참조 0) 브랜드
 *    언급은 **잡음 제거 입력** 으로만 쓴다(`buildCoreTitleTokens` 의 `noiseSources`).
 */

/** 🟢 상태 어휘를 **둘로 만들지 않는다** — BRAND-1 이 선언한 그 union 을 그대로 쓴다. */
export type IdentityAttributionState = BrandAttributionState;

/**
 * 어느 생산자가 이 후보를 냈는가.
 * 🔴 **아래 넷은 「제외 전용」** 이다 — 상품명으로 귀속시키지 않는다(`productAttributable:false`).
 */
export type NameEvidenceProducer =
  /** 🟢 라벨이 붙은 상품명 — 가장 강한 근거(기존 정규식). */
  | "NAME_LABEL"
  /** 🟢 제목 자체(기존 Evidence 가 `PRODUCT_NAME/TITLE` 로 담는 그 값). */
  | "TITLE_TEXT"
  /** 🟡 제품 **유형**(형태 어휘 owner) — 🔴 고유 이름이 아니다. */
  | "PRODUCT_TYPE"
  | "COLLECTION_LABEL"
  | "LINE_LABEL"
  | "SEASON_LABEL"
  | "MANUFACTURER_LABEL"
  | "BRAND_MENTION";

export interface NameCandidateObservation {
  /** 🔴 **원문 그대로**(공백 정리만). */
  raw: string;
  /**
   * 🟢 핵심 토큰 — `buildCoreTitleTokens` 산출이다(브랜드·시즌·사이즈·stopword 제거).
   * 🔴 **새 정규화를 만들지 않았다** — 그 함수가 owner 다.
   */
  coreTokens: string[];
  source: EvidenceSource;
  producer: NameEvidenceProducer;
  /** 🔵 감사용 주변 문맥(원문 창). */
  context: string;
  /** 🟢 BRAND-1 의 어휘를 그대로 쓴다(`DIRECT` / `COMPARATIVE`). */
  contextKind: BrandContextKind;
  /** 🔴 제품 **고유 이름** 으로 귀속시킬 수 있는가. 제외 전용 생산자는 `false`. */
  productAttributable: boolean;
  /**
   * 🟡 핵심 토큰이 **전부 제품 «유형» 어휘** 인가(예: 「t-shirt」 하나).
   * 🔴 그러면 **고유 이름이 아니다** — CPO 「카테고리 일반명사를 상품명으로 오인 금지」.
   */
  genericTypeOnly: boolean;
}

export interface ProductNameDescriptionEvidence {
  state: IdentityAttributionState;
  /** 🔴 전부 보존한다 — 상태 계산에서 빠진 것(브랜드·시즌·제조사)도 **버리지 않는다**. */
  observations: NameCandidateObservation[];
  /** 🔴🔴 **확정 상품명이 아니다.** `CORROBORATED` 일 때만 채워지는 관찰 결론. */
  corroborated: string | null;
  /** 🟡 제품 유형 — **상품명과 다른 축** 이라 따로 내놓는다(섞지 않는다). */
  productTypes: string[];
  reasons: string[];
}

/** 🔴 **제외 전용 라벨 셋** — 올리는 데 쓰지 않는다. */
const COLLECTION_LABEL_RE = /(?:^|[\s|·])(?:collection|컬렉션)\s*[:：]\s*(.{1,80}?)(?=[\n|·;]|$)/i;
const LINE_LABEL_RE = /(?:^|[\s|·])(?:line|series|라인|시리즈|제품군)\s*[:：]\s*(.{1,80}?)(?=[\n|·;]|$)/i;
const SEASON_LABEL_RE = /(?:^|[\s|·])(?:season|시즌)\s*[:：]\s*(.{1,80}?)(?=[\n|·;]|$)/i;

/** 🟢 BRAND-1 과 **같은 표현 목록** 이다 — 명시적 비교어만 본다. */
const COMPARATIVE_RE =
  /(?:\bvs\.?\b|\bversus\b|compared?\s+(?:to|with)\b|\bsimilar\s+to\b|\binstead\s+of\b|\balternative\s+to\b|대신|비슷한|유사한|추천)/i;

const CONTEXT_RADIUS = 60;
const tidy = (s: string): string => s.replace(/\s+/g, " ").trim().replace(/[,.;:·|]+$/, "").trim();

function contextAround(text: string, index: number, length: number): string {
  const from = Math.max(0, index - CONTEXT_RADIUS);
  const to = Math.min(text.length, index + length + CONTEXT_RADIUS);
  return tidy(text.slice(from, to));
}

/** 🟢 제품 **유형** 목록 — 형태 어휘 owner 산출을 그대로 쓴다(사전 신설 0). */
function formsOf(text: string | null): Set<string> {
  const out = new Set<string>();
  if (!text) return out;
  for (const line of text.split(/[\n.．·|]/)) {
    for (const form of resolveGarmentForms(line)) out.add(String(form));
  }
  return out;
}

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 **이 토큰이 제품 «유형» 어휘인가** — 판정은 **owner 에게 맡긴다**.
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **1차 구현이 틀렸고 테스트가 잡았다**:
 * ```
 * 1차  resolveGarmentForms(본문) 산출(**enum 이름**)을 토큰화해서 집합으로 만들고
 *      핵심 토큰이 그 집합에 있는지 봤다
 * 🔴 그러면 enum 이름이 라틴어라 **「티셔츠」가 유형으로 안 잡힌다**(실측 FAIL) ⟹
 *    「상품명 : 티셔츠」가 고유 상품명처럼 통과했다
 * 🟢 수정  **토큰 하나를 owner 에 그대로 물어본다** — 언어와 무관하게 같은 답이 온다
 * ```
 * 🔴 새 사전을 만들지 않았다 — 묻는 대상이 `resolveGarmentForms` 하나다.
 */
const isProductTypeToken = (token: string): boolean => resolveGarmentForms(token).size > 0;

export interface ProductNameEvidenceInput {
  /** 🔴 상품명. 교차 확인(독립 출처)에 쓴다 — **합쳐서 훑지 않는다**. */
  title: string | null | undefined;
  /** 🔴 상세설명. 원상품·후보 **둘 다** 이 칸으로 들어온다(같은 경로). */
  description: string | null | undefined;
}

/**
 * 상세설명(+상품명)에서 상품명 후보를 모아 **네 상태로 가른다**. 순수 함수 · HTTP 0 · DB 0.
 *
 * 🔴 **국내/해외 분기가 없다** — 도메인·TLD·언어를 **보지 않는다**(BRAND-1 과 같은 규칙).
 */
export function analyzeProductNameDescriptionEvidence(
  input: ProductNameEvidenceInput,
): ProductNameDescriptionEvidence {
  const title = input.title ? tidy(input.title.normalize("NFKC")) : null;
  const desc = input.description ? input.description.normalize("NFKC") : null;
  const observations: NameCandidateObservation[] = [];
  const reasons: string[] = [];

  /**
   * 🔴 **잡음 입력을 먼저 모은다** — 브랜드명·시즌·라인·컬렉션·제조사는 상품명이 아니다.
   * 🟢 `buildCoreTitleTokens` 가 그 목록을 받아 **직접 걷어낸다**(내가 지우지 않는다).
   */
  const noise: string[] = [];
  for (const m of findBrandAliasMentions(title)) noise.push(m.brand, m.matched);
  for (const m of findBrandAliasMentions(desc)) noise.push(m.brand, m.matched);

  const pushExclusion = (
    re: RegExp,
    producer: NameEvidenceProducer,
    why: string,
  ): void => {
    if (!desc) return;
    const hit = re.exec(desc);
    const value = tidy(hit?.[1] ?? "");
    if (!value) return;
    noise.push(value);
    observations.push({
      raw: value,
      coreTokens: [],
      source: "DESCRIPTION",
      producer,
      context: contextAround(desc, hit!.index, hit![0].length),
      contextKind: "DIRECT",
      productAttributable: false,
      genericTypeOnly: false,
    });
    reasons.push(why);
  };

  /* ── 제외 전용 넷 — 🔴 먼저 모아서 잡음에 넣는다 ───────────────────────── */
  pushExclusion(SEASON_LABEL_RE, "SEASON_LABEL", "시즌명을 읽었지만 상품명으로 쓰지 않았다");
  pushExclusion(COLLECTION_LABEL_RE, "COLLECTION_LABEL", "컬렉션명을 읽었지만 상품명으로 쓰지 않았다");
  pushExclusion(LINE_LABEL_RE, "LINE_LABEL", "라인/제품군명을 읽었지만 상품명으로 쓰지 않았다");
  pushExclusion(MANUFACTURER_LABEL_RE, "MANUFACTURER_LABEL", "제조사명을 읽었지만 상품명으로 쓰지 않았다");

  /** 🔴 브랜드 언급도 **관찰로 남기고** 상품명에서는 뺀다(브랜드 ≠ 상품명). */
  for (const m of findBrandAliasMentions(desc)) {
    observations.push({
      raw: m.brand,
      coreTokens: [],
      source: "DESCRIPTION",
      producer: "BRAND_MENTION",
      context: contextAround(desc!, m.index, m.matched.length),
      contextKind: "DIRECT",
      productAttributable: false,
      genericTypeOnly: false,
    });
  }

  /* ── 제품 «유형» — 🟡 상품명과 다른 축이라 따로 모은다 ──────────────────── */
  const titleForms = formsOf(title);
  const productTypes = [...new Set([...titleForms, ...formsOf(desc)])].sort();
  for (const t of productTypes) {
    observations.push({
      raw: t,
      coreTokens: [],
      source: titleForms.has(t) ? "TITLE" : "DESCRIPTION",
      producer: "PRODUCT_TYPE",
      context: "",
      contextKind: "DIRECT",
      productAttributable: false,
      genericTypeOnly: true,
    });
  }

  /** 🟢 핵심 토큰은 **owner 함수** 가 만든다. 유형 어휘는 고유명 판정에서만 뺀다. */
  const coreOf = (text: string): string[] => buildCoreTitleTokens(text, noise);
  const uniqueOf = (tokens: string[]): string[] => tokens.filter((t) => !isProductTypeToken(t));

  /* ── ① 제목 — 기존 Evidence 가 `PRODUCT_NAME/TITLE` 로 담는 그 값 ───────── */
  if (title) {
    const core = coreOf(title);
    observations.push({
      raw: title,
      coreTokens: core,
      source: "TITLE",
      producer: "TITLE_TEXT",
      context: title,
      contextKind: "DIRECT",
      productAttributable: true,
      genericTypeOnly: core.length > 0 && uniqueOf(core).length === 0,
    });
  }

  /* ── ② 상세설명 — 「상품명 :」 라벨(기존 정규식 재사용) ──────────────────── */
  if (desc) {
    const hit = PRODUCT_NAME_LABEL_RE.exec(desc);
    const value = tidy(hit?.[1] ?? "");
    if (value) {
      const core = coreOf(value);
      observations.push({
        raw: value,
        coreTokens: core,
        source: "DESCRIPTION",
        producer: "NAME_LABEL",
        context: contextAround(desc, hit!.index, hit![0].length),
        contextKind: COMPARATIVE_RE.test(contextAround(desc, hit!.index, hit![0].length))
          ? "COMPARATIVE"
          : "DIRECT",
        productAttributable: true,
        genericTypeOnly: core.length > 0 && uniqueOf(core).length === 0,
      });
    }
  }

  /* ── 상태 계산 ──────────────────────────────────────────────────────────── */
  const usable = observations.filter(
    (o) => o.productAttributable && !o.genericTypeOnly && uniqueOf(o.coreTokens).length > 0,
  );
  if (usable.length === 0) {
    if (observations.some((o) => o.genericTypeOnly)) {
      reasons.push("남은 말이 제품 «유형» 뿐이다 — 고유 상품명으로 쓰지 않는다");
    }
    return { state: "UNKNOWN", observations, corroborated: null, productTypes, reasons };
  }

  /** 🔴 공유 토큰이 **하나도 없는** 후보가 둘 이상이면 서로 다른 상품을 말하고 있다. */
  const share = (a: NameCandidateObservation, b: NameCandidateObservation): boolean => {
    const bs = new Set(uniqueOf(b.coreTokens));
    return uniqueOf(a.coreTokens).some((t) => bs.has(t));
  };
  const disjoint = usable.some((a) => usable.some((b) => a !== b && !share(a, b)));
  if (disjoint) {
    reasons.push("핵심 토큰이 전혀 겹치지 않는 상품명 후보가 둘 이상이다");
    return { state: "CONFLICT", observations, corroborated: null, productTypes, reasons };
  }

  /** 🔴 비교/추천 문맥은 뒷받침에서 **제외** 한다 — 내리는 방향이다. */
  const direct = usable.filter((o) => o.contextKind === "DIRECT");
  const sources = new Set(direct.map((o) => o.source));
  if (sources.size >= 2) {
    reasons.push(`독립 출처 ${sources.size}곳의 상품명이 핵심 토큰을 공유한다`);
    return {
      state: "CORROBORATED",
      observations,
      /** 🟢 **상세설명 쪽 원문** 을 돌려준다(제목은 이미 갖고 있는 값이다). */
      corroborated: direct.find((o) => o.source === "DESCRIPTION")?.raw ?? direct[0]?.raw ?? null,
      productTypes,
      reasons,
    };
  }

  if (usable.every((o) => o.contextKind === "COMPARATIVE")) {
    reasons.push("상품명이 **비교/추천 문장** 안에만 있다 — 이 상품의 상품명으로 쓰지 않는다");
  } else {
    reasons.push("상품명 후보를 한 출처에서만 읽었다 — 독립 근거가 부족하다");
  }
  return { state: "OBSERVED", observations, corroborated: null, productTypes, reasons };
}
