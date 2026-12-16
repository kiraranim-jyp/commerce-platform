import {
  type EvidenceAttributeStatus,
  type EvidenceAxis,
  type EvidenceItem,
  type EvidenceLocation,
  type EvidenceSource,
  type ProductEvidence,
  type ProductFacts,
  extractFitPhrase,
  extractLabeledProductCode,
  extractLeadingColorPhrase,
  materialCompositionKey,
  parseMaterialComposition,
  resolveGarmentForms,
} from "@commerce/shared";
import { extractColor, extractColorFromTitle } from "../description-facts";
import { extractDetailModelCodes } from "./model-code-from-detail";
import { lookupBrandByAliasInTitle } from "./brand-alias";
/** 🔵 4-D — JSON-LD 는 운영 owner 를 그대로 쓴다(순수 함수 · Playwright 0). */
import { extractFromJsonLd } from "../product-data-extractor";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE-DESC-EVIDENCE-01 — **Evidence Layer: 원문 → 구조화 증거(출처 포함)**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 파일은 matcher 를 바꾸지 않는다.** 산출물은 `ProductFacts.evidence` 한 칸이고
 *    그 칸을 **비교 함수가 읽지 않는다**(계약 P2). 다음 셋은 이 Sprint 의 **금지** 다:
 * ```
 * ❌ description 이 풍부하다 → SAME      ❌ evidence 점수/개수 → SAME
 * ❌ BRAND + MODEL_CODE 둘 다 있다 → SAME
 * ```
 * 🔴 CEO 조서가 그 금지의 **근거를 직접 준다** — `C50`·`C19`·`C20`·`C22` 는
 *    브랜드·품번·형태·색상/소재가 **전부 있는데 human DIFFERENT** 다. 증거의 «양» 으로
 *    동일성을 말할 수 없다는 뜻이고, 그래서 이 층은 **보존만** 한다.
 *
 * ── 🟢 새 파서를 거의 만들지 않았다(기존 owner 재사용) ─────────────────────────
 * ```
 * MODEL_CODE   extractDetailModelCodes  (model-code-from-detail · 승인된 패턴 하나)
 *              extractLabeledProductCode(「Product/Article code」 · shared)
 * FORM         resolveGarmentForms      (shared · 형태 어휘의 유일한 owner)
 * COLOR        extractColor · extractColorFromTitle · extractLeadingColorPhrase
 * MATERIAL     parseMaterialComposition (shared · 비교용 성분 정규화 owner)
 * FIT          extractFitPhrase         (shared)
 * BRAND        lookupBrandByAliasInTitle(등록부 alias · 🔴 사전 확대 0)
 * ```
 * 🔴 **새로 쓴 것은 「라벨이 붙은 값」 읽기뿐** 이다(`Brand :` · `Color :` ·
 *    `Product Name :` · `SKU :`). 그 표현들은 CEO 조서 **원문에서 관측된 것** 이고
 *    추정이 아니다(§9-Y 「parser 가 읽어야 하는 실제 표현」).
 *
 * ── 🔴 하지 «않은» 것 ───────────────────────────────────────────────────────
 * ```
 * ❌ 새 품번 패턴      C22 의 `#AW26MS185` 는 승인 패턴 밖이라 **읽지 않는다**
 *                     (읽으려면 새 패턴이 필요하고 그것은 CPO 판정 사안이다)
 * ❌ 브랜드 alias 확대  SPRINT-08 HOLD 유지 — 사전에 없는 브랜드를 지어내지 않는다
 * ❌ seller/도메인 이름을 브랜드로 승격(WU-080 금지 · 계약으로 잠겨 있다)
 * ❌ fuzzy / 부분일치 / 로마자 추정
 * ```
 */

/**
 * 🔴🔴 **라벨 값은 «다음 라벨 앞» 에서 끊는다.** 조서 C06 원문이 라벨 여러 개를 **한 줄에**
 *    이어 적는다 — 「Gender : Men Brand : BOBO CHOSES Product Name : … Color : … SKU : …」.
 *    ⟹ 줄 끝까지 읽으면 `Brand` 값이 **「BOBO CHOSES Product Name : …」** 이 된다(실측으로 잡았다).
 *
 * 🔴 끊는 기준을 「짧은 낱말 + 콜론」 같은 **일반 규칙** 으로 두지 않았다 — 그러면
 *    「BOBO **CHOSES Product Name :**」을 다음 라벨로 읽어 값이 「BOBO」 하나로 잘린다.
 *    ⟹ **관측된 라벨 어휘만** 종료 조건으로 쓴다(지어내지 않는다).
 */
const KNOWN_LABELS =
  "gender|brand|product\\s*name|colou?r|sku|code|size|material|composition|" +
  "브랜드|상품명|제품명|컬러|색상|품번|상품코드|소재";
/** 🔴 값은 **게으르게** 읽고 ① 다음 라벨 ② 구분자 ③ 줄 끝 중 **가장 먼저** 오는 곳에서 멈춘다. */
const LABEL_VALUE = `(.{1,120}?)(?=\\s+(?:${KNOWN_LABELS})\\s*[:：]|[\\n|·;]|$)`;

/**
 * 🔴 「Brand : BOBO CHOSES」 · 「브랜드 : 보보쇼즈」 — 조서 C06 원문에서 왔다.
 *
 * 🔵 **BRAND-1 에서 `export` 로 열었다** — 그 WU 가 같은 라벨을 **두 벌째로 적지 않기**
 *    위해서다(이 파일 머리의 「새 파서를 거의 만들지 않았다」 원칙). 🔴 정규식 본문·
 *    `KNOWN_LABELS`·`LABEL_VALUE` 는 **한 글자도 바꾸지 않았다** ⟹ 기존 추출 동작 **불변**.
 */
export const BRAND_LABEL_RE = new RegExp(`(?:^|[\\s|·])(?:brand|브랜드)\\s*[:：]\\s*${LABEL_VALUE}`, "i");
/**
 * 🔴 「Product Name : Bobo Choses Kids Hug Hairy Monster Long Sleeve T-Shirt」 — C06.
 *
 * 🔵 **PRODUCT-NAME-1 에서 `export` 로 열었다** — `BRAND_LABEL_RE` 와 같은 이유다
 *    (같은 라벨을 두 벌째로 적지 않는다). 🔴 정규식 본문은 **한 글자도 바꾸지 않았다**.
 */
export const PRODUCT_NAME_LABEL_RE = new RegExp(
  `(?:^|[\\s|·])(?:product\\s*name|상품명|제품명)\\s*[:：]\\s*${LABEL_VALUE}`,
  "i",
);
/** 🔴 「Color : Light Blue」 · 「컬러 : …」 · 「색상 : …」 — C06. */
const COLOR_LABEL_RE = new RegExp(`(?:^|[\\s|·])(?:colou?r|컬러|색상)\\s*[:：]\\s*${LABEL_VALUE}`, "i");
/** 🔴 「SKU : 26FW B226AC009 451」 — C06. 판정에 쓰지 않는 **관측 전용** 축이다. */
const SKU_LABEL_RE = new RegExp(`(?:^|[\\s|·])(?:sku|품번|상품코드)\\s*[:：]\\s*${LABEL_VALUE}`, "i");

/**
 * 🟡 **관측 전용** — 「세트/구성」을 말하는 표현. 🔴 판정 축이 아니다.
 *    CEO 조서가 `set` 을 묻고 있어 추출 가능성만 센다(S1-5 는 **미응답** 이라
 *    그 칸을 `yes`/`no` 로 채우지 않는다 — 계약이 그것을 잠근다).
 */
const SET_RE = /(?:^|[\s|·([])(?:\d\s*(?:piece|pcs|pc)\b|set\b|sets\b|세트|구성품)/i;

const clean = (raw: string | null | undefined): string | null => {
  const v = (raw ?? "").replace(/\s+/g, " ").trim().replace(/[,.;:·|]+$/, "").trim();
  return v || null;
};

/**
 * 🔴 설명문은 **줄/문장 단위로 쪼개서** 형태를 읽는다.
 *    `resolveGarmentForms` 는 내부에서 `garmentFormSourceText`(마지막 " - " 뒤를
 *    버리는 **상품명용** 전처리)를 쓴다 ⟹ 긴 설명문을 통째로 넘기면 " - " 하나 때문에
 *    뒷부분이 통째로 잘린다. 🔴 그 함수를 고치는 것은 **형태 축 owner 변경** 이라
 *    범위 밖이므로, **입력을 잘게 주는 쪽** 으로 피한다(owner 변경 0).
 */
function formsFrom(text: string | null | undefined): string[] {
  if (!text) return [];
  const found = new Set<string>();
  for (const line of text.split(/[\n.．·|]/)) {
    for (const form of resolveGarmentForms(line)) found.add(String(form));
  }
  return [...found].sort();
}

/** 🔴 같은 (축 · 값 · 출처) 를 두 번 담지 않는다. 값이 없으면 **항목을 만들지 않는다**. */
class EvidenceBuilder {
  private readonly bag = new Map<string, EvidenceItem[]>();
  private readonly seen = new Set<string>();

  add(
    axis: string,
    source: EvidenceSource,
    raw: string | null | undefined,
    /** 🔵 optional 부가 정보(CORE-IMAGE-EVIDENCE-02) — 현재는 IMAGE 의 `representative`. */
    extra?: Partial<
      Pick<EvidenceItem, "representative" | "normalized" | "digest" | "location" | "method" | "raw" | "origin">
    >,
  ): void {
    const value = clean(raw);
    if (!value) return;
    /** 🔵 4-D — 위치가 있는 항목은 위치까지 키에 넣는다(같은 값이라도 «어느 자리» 인지 보존). 기존 항목(위치 없음)은 그대로. */
    const key = `${axis} ${source} ${value.toLowerCase()} ${extra?.location ?? ""}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const list = this.bag.get(axis);
    const item: EvidenceItem = { value, source, ...extra };
    if (list) list.push(item);
    else this.bag.set(axis, [item]);
  }

  /** 🔴 **Contract P4** — 아무것도 못 읽었으면 `null` 이다(빈 객체를 만들지 않는다). */
  build(): ProductEvidence | null {
    if (this.bag.size === 0) return null;
    return Object.fromEntries(this.bag) as ProductEvidence;
  }
}

export interface EvidenceInput {
  /** 🔴 TITLE source 의 원문. C27 이 이 source 가 따로 있어야 하는 **이유** 다. */
  title: string | null | undefined;
  /** DESCRIPTION source 의 원문(없으면 그 출처의 증거가 **없는 것이 정상**이다). */
  description: string | null | undefined;
  /** 판매처 자신의 SKU — 🟡 관측 전용 `OPTION_SKU` 에만 들어간다(판정 0). */
  sellerSku?: string | null;
  /**
   * 🔵 **IMAGE source**(CORE-IMAGE-EVIDENCE-01) — 상품 이미지 URL.
   * 🔴 **URL 만 보존한다.** 내려받지도, 해시하지도, 비교하지도 않는다 —
   *    이 함수는 **HTTP 를 0회** 한다(계약 I3 가 그것을 잠근다).
   */
  imageUrls?: string[] | null;
}

/**
 * 🔴 **대표 이미지 1장만** 증거로 남긴다. 전부 담으면 축 하나가 목록이 되어
 *    「증거가 많다」는 착시를 만든다(이 Sprint 가 막으려는 바로 그 모양).
 * 🟢 STEP 1 실측 — 대표(0번)가 **4/4 전부 상품 정면컷** 이었다(ORIGIN·C19·C20·C25·C42).
 */
const REPRESENTATIVE_IMAGE_COUNT = 1;

/**
 * 두 원문(TITLE · DESCRIPTION)에서 축별 증거를 모은다. **순수 함수** · 네트워크 0.
 *
 * 🔴 두 원문을 **합쳐서** 훑지 않는다 — 합치는 순간 C27 의 「설명엔 없고 상품명에 있다」가
 *    표현 불가능해진다. 출처별로 **따로** 읽고 출처를 달아 둔다.
 */
export function extractProductEvidence(input: EvidenceInput): ProductEvidence | null {
  const b = new EvidenceBuilder();
  const title = input.title ?? null;
  const desc = input.description ?? null;

  /* ── BRAND ── 🔴 라벨이 붙은 값 + 등록부 alias. 도메인/판매처 이름 승격 **0**. */
  b.add("BRAND", "TITLE", lookupBrandByAliasInTitle(title) ?? null);
  if (desc) {
    b.add("BRAND", "DESCRIPTION", BRAND_LABEL_RE.exec(desc)?.[1] ?? null);
    b.add("BRAND", "DESCRIPTION", lookupBrandByAliasInTitle(desc) ?? null);
  }

  /* ── MODEL_CODE ── 🔴 **승인된 패턴만**. 새 패턴을 추가하지 않는다. */
  for (const code of extractDetailModelCodes(title)) b.add("MODEL_CODE", "TITLE", code);
  b.add("MODEL_CODE", "TITLE", extractLabeledProductCode(title));
  for (const code of extractDetailModelCodes(desc)) b.add("MODEL_CODE", "DESCRIPTION", code);
  b.add("MODEL_CODE", "DESCRIPTION", extractLabeledProductCode(desc));

  /* ── PRODUCT_NAME ── 상품명 자체가 TITLE source 의 값이다. */
  b.add("PRODUCT_NAME", "TITLE", title);
  if (desc) b.add("PRODUCT_NAME", "DESCRIPTION", PRODUCT_NAME_LABEL_RE.exec(desc)?.[1] ?? null);

  /* ── FORM ── 형태 어휘 owner 를 그대로 쓴다(사본 0). */
  for (const form of formsFrom(title)) b.add("FORM", "TITLE", form);
  for (const form of formsFrom(desc)) b.add("FORM", "DESCRIPTION", form);

  /* ── COLOR ── */
  b.add("COLOR", "TITLE", extractColorFromTitle(title ?? undefined) ?? null);
  if (desc) {
    b.add("COLOR", "DESCRIPTION", COLOR_LABEL_RE.exec(desc)?.[1] ?? null);
    b.add("COLOR", "DESCRIPTION", extractColor(desc) ?? null);
    b.add("COLOR", "DESCRIPTION", extractLeadingColorPhrase(desc));
  }

  /* ── MATERIAL ── 🔴 `materialText` 칸은 **건드리지 않는다**(소재 축 입력 그대로). */
  for (const c of parseMaterialComposition(title)) b.add("MATERIAL", "TITLE", c.fabric);
  for (const c of parseMaterialComposition(desc)) b.add("MATERIAL", "DESCRIPTION", c.fabric);

  /* ── 🟡 여기부터 관측 전용 — matcher 축 승격 **0**(CPO §10) ── */
  b.add("FIT", "TITLE", extractFitPhrase(title));
  b.add("FIT", "DESCRIPTION", extractFitPhrase(desc));

  /** 🟡 COMPOSITION 은 **비율까지** 보존한다(MATERIAL 은 「무슨 원단인가」까지). */
  const titleComp = materialCompositionKey(parseMaterialComposition(title));
  if (titleComp) b.add("COMPOSITION", "TITLE", titleComp);
  const descComp = materialCompositionKey(parseMaterialComposition(desc));
  if (descComp) b.add("COMPOSITION", "DESCRIPTION", descComp);

  if (title && SET_RE.test(title)) b.add("SET", "TITLE", SET_RE.exec(title)?.[0] ?? null);
  if (desc && SET_RE.test(desc)) b.add("SET", "DESCRIPTION", SET_RE.exec(desc)?.[0] ?? null);

  if (desc) b.add("OPTION_SKU", "DESCRIPTION", SKU_LABEL_RE.exec(desc)?.[1] ?? null);

  /* ── 🔵 IMAGE ── 🔴 URL «보존» 만. 내려받지 않고 비교하지 않는다(HTTP 0). */
  for (const url of (input.imageUrls ?? []).slice(0, REPRESENTATIVE_IMAGE_COUNT)) {
    /** 🔴 대표임을 **값이 아니라 칸** 으로 적는다 — 순서에 의미를 숨기지 않는다. */
    b.add("IMAGE", "IMAGE", url, { representative: true });
  }
  /** 🔴 판매처 SKU 는 **원문이 TITLE 도 DESCRIPTION 도 아니다** ⟹ 출처를 지어내지 않기
   *     위해 **담지 않는다**. 그 값은 이미 `facts.sellerSku` 에 보존돼 있다. */

  return b.build();
}

/**
 * 운영 경로 배선점 — `ProductFacts` 에 `evidence` 를 **붙이기만** 한다.
 *
 * 🔴🔴 **Contract P3 — 다른 칸을 한 글자도 바꾸지 않는다.** `brandModelCode` 를
 *    증거로 덮지 않는다(그 보강은 `recoverModelCodeFromDetail` 의 일이고 그 함수의
 *    Contract A~G 는 그대로다). 이 함수는 **더하기만** 한다.
 * 🔴 증거가 하나도 없으면 **칸을 만들지 않고 원본을 그대로 돌려준다**(할당 0).
 */
export function attachProductEvidence(facts: ProductFacts): ProductFacts {
  const evidence = extractProductEvidence({
    title: facts.title,
    description: facts.description,
    sellerSku: facts.sellerSku,
    imageUrls: facts.imageUrls,
  });
  if (!evidence) return facts;
  return { ...facts, evidence };
}

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 **정규화 결과를 IMAGE evidence 에 «표시» 한다**(CORE-IMAGE-EVIDENCE-02)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 함수는 순수하다.** 이미지를 내려받지도 디코드하지도 않는다 —
 *    정규화는 `@commerce/image` 의 `computeVisualSignature` 가 하고, 여기는 그 **식별자만**
 *    받아 적는다. 그래서 이 파일은 계속 **HTTP 0 · sharp 0** 이다(계약 I3).
 *
 * 🔴 **Contract I7 — 원본 URL 을 바꾸지 않는다.** `value` 는 그대로이고 `digest` 가 **옆에** 붙는다.
 * 🔴 **Contract I11/I12 — 실패는 «없는 것» 이다.** 맵에 없는 URL 은 `normalized` 가
 *    붙지 않고, 그 상태가 **정상** 이다(판정은 어차피 이 칸을 읽지 않는다).
 * 🔴 **binary 를 넣지 않는다**(CPO §9) — 들어오는 것은 짧은 식별자 문자열뿐이다.
 */
export function attachNormalizedImageEvidence(
  facts: ProductFacts,
  digestByUrl: Readonly<Record<string, string>>,
): ProductFacts {
  const images = facts.evidence?.IMAGE;
  if (!images || images.length === 0) return facts;
  let changed = false;
  const next = images.map((item) => {
    const digest = digestByUrl[item.value];
    if (!digest || item.digest === digest) return item;
    changed = true;
    return { ...item, normalized: true, digest };
  });
  /** 🔴 바뀐 것이 없으면 **같은 객체** 를 돌려준다(할당 0). */
  if (!changed) return facts;
  return { ...facts, evidence: { ...facts.evidence, IMAGE: next } };
}

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-D — **공통 페이지 Evidence 추출기**(원상품·후보 같은 함수)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **판정 입력이 아니다**(계약 P2 그대로) — 산출은 `ProductFacts.evidence`(보존) ·
 *    `ProductFacts.evidenceStatus`(속성 상태) 두 칸뿐이다. `brand` · `brandModelCode` ·
 *    `colorText` · `materialText` 는 **덮지 않는다**(P3) — 헌장 §5-D 「추출과 판정 반영은 별개 단계」.
 *
 * 🟢 **새 파서를 거의 만들지 않는다** — JSON-LD 는 `extractFromJsonLd`(운영 owner) 그대로,
 *    품번은 `extractDetailModelCodes`(승인 패턴 하나), 브랜드는 등록부 alias, 색상·소재·FIT 은 기존 owner.
 *    새로 쓴 것은 HTML 태그 «자리» 를 읽는 정규식뿐이다(title · h1 · meta · img alt · select option ·
 *    breadcrumb nav · application/json 스크립트).
 *
 * 🔴 출처를 갈라 둔다 — `source` 는 기존 세 갈래(TITLE·DESCRIPTION·IMAGE) 그대로 쓰고(계약),
 *    정확한 자리는 `location` 에 적는다. 제목 계열(HTML_TITLE·H1·OG_TITLE)만 TITLE 이다.
 * 🔴 Variant SKU 와 상품 품번을 섞지 않는다 — JSON-LD `sku` · 변형 sku · 옵션은 **OPTION_SKU**(관측 전용)로만,
 *    MODEL_CODE 는 **승인된 품번 패턴** 을 통과한 값만 간다.
 */

export interface PageEvidenceInput {
  html: string;
  /** 최종 URL — URL 단서(품번)를 읽는다. */
  url?: string | null;
}

export interface PageEvidenceResult {
  evidence: ProductEvidence | null;
  /**
   * 🔵 페이지에 그 속성의 «자리» 가 있었던 축(값을 읽었든 못 읽었든).
   *    `resolveEvidenceStatus` 가 SOURCE_ABSENT 와 COLLECTOR_MISSED 를 가르는 근거다.
   */
  slots: EvidenceAxis[];
}

const IMAGE_ALT_LIMIT = 5;
const OPTION_LIMIT = 40;
const EMBEDDED_JSON_LIMIT = 4;

const decodeEntities = (s: string): string =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const stripTags = (s: string): string => decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function metaContent(html: string, key: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name|itemprop)=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`,
    "i",
  );
  const tag = re.exec(html)?.[0];
  if (!tag) return null;
  const c = /content=["']([^"']*)["']/i.exec(tag)?.[1];
  return c ? clean(decodeEntities(c)) : null;
}

/** 🔴 키워드만 본다 — 지어내지 않는다. 판정은 cross-seller AUDIENCE owner 가 따로 한다. */
const AUDIENCE_RULES: ReadonlyArray<[RegExp, string]> = [
  [/\b(?:baby|bebe|bébé|infant|newborn)\b|베이비|유아|신생아/i, "BABY"],
  [/\b(?:kids?|children|child|junior|boys?|girls?|enfant)\b|키즈|아동|주니어/i, "KIDS"],
  [/\b(?:women|woman|men|man|adults?|ladies)\b|여성|남성|성인/i, "ADULT"],
];
const SIZE_TOKEN_RE = /^(?:\d{1,2}\s*(?:y|yrs?|years?|m|months?|세|개월)|\d{2,3}\s*(?:cm|호)?|xxs|xs|s|m|l|xl|xxl|xxxl|free|one\s*size|os)$/i;

/** 🔴 실제로 페이지에 적힌 «자리» 만 슬롯으로 센다(값을 못 읽은 자리 = COLLECTOR_MISSED 근거). */
function jsonLdSlots(html: string): Set<EvidenceAxis> {
  const slots = new Set<EvidenceAxis>();
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(scriptRe)) {
    const raw = m[1] ?? "";
    if (/"brand"\s*:/.test(raw)) slots.add("BRAND");
    if (/"(?:mpn|productID|model)"\s*:/.test(raw)) slots.add("MODEL_CODE");
    if (/"name"\s*:/.test(raw)) slots.add("PRODUCT_NAME");
    if (/"color"\s*:/.test(raw)) slots.add("COLOR");
    if (/"material"\s*:/.test(raw)) slots.add("MATERIAL");
    if (/"sku"\s*:/.test(raw)) slots.add("OPTION_SKU");
    if (/"(?:size|sizes)"\s*:/.test(raw)) slots.add("SIZE");
    if (/"(?:category|itemListElement)"\s*:/.test(raw)) slots.add("CATEGORY");
  }
  return slots;
}

/** 🔴 `application/json` 스크립트에서 식별 키만 얕게 찾는다(깊이 4 · 개수 제한). 실행하지 않는다. */
function embeddedJsonFields(html: string): Array<{ key: string; value: string }> {
  const out: Array<{ key: string; value: string }> = [];
  const re = /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let blocks = 0;
  for (const m of html.matchAll(re)) {
    if (blocks++ >= EMBEDDED_JSON_LIMIT) break;
    let parsed: unknown;
    try {
      parsed = JSON.parse(m[1] ?? "");
    } catch {
      continue;
    }
    const walk = (node: unknown, depth: number) => {
      if (!node || typeof node !== "object" || depth > 4 || out.length > 40) return;
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (typeof v === "string" && /^(?:brand|brandName|vendor|mpn|productCode|modelCode|styleCode)$/i.test(k)) {
          out.push({ key: k, value: v });
        } else if (v && typeof v === "object") walk(v, depth + 1);
      }
    };
    walk(parsed, 0);
  }
  return out;
}

/**
 * 페이지 HTML 한 장에서 축별 증거를 모은다. **순수 함수** · 네트워크 0.
 * 🔴 같은 함수를 원상품(수집기가 받은 HTML)과 후보(htmlPath 가 받은 HTML)가 함께 쓴다.
 */
export function extractPageEvidence(input: PageEvidenceInput): PageEvidenceResult {
  const html = input.html ?? "";
  const b = new EvidenceBuilder();
  const slots = jsonLdSlots(html);
  const meta = (location: EvidenceLocation, method: string, raw?: string) => ({
    location,
    method,
    origin: "PAGE" as const,
    ...(raw ? { raw } : {}),
  });
  const titleLike = (text: string | null, location: EvidenceLocation, method: string) => {
    if (!text) return;
    slots.add("PRODUCT_NAME");
    b.add("PRODUCT_NAME", "TITLE", text, meta(location, method));
    b.add("BRAND", "TITLE", lookupBrandByAliasInTitle(text) ?? null, meta(location, `alias:${method}`, text));
    for (const code of extractDetailModelCodes(text)) b.add("MODEL_CODE", "TITLE", code, meta(location, `code:${method}`, text));
    b.add("COLOR", "TITLE", extractColorFromTitle(text) ?? null, meta(location, `color:${method}`, text));
    for (const [re, aud] of AUDIENCE_RULES) if (re.test(text)) b.add("AUDIENCE", "TITLE", aud, meta(location, `audience:${method}`, text));
  };
  const textLike = (text: string | null, location: EvidenceLocation, method: string) => {
    if (!text) return;
    for (const code of extractDetailModelCodes(text)) b.add("MODEL_CODE", "DESCRIPTION", code, meta(location, `code:${method}`));
    b.add("MODEL_CODE", "DESCRIPTION", extractLabeledProductCode(text), meta(location, `label-code:${method}`));
    b.add("BRAND", "DESCRIPTION", BRAND_LABEL_RE.exec(text)?.[1] ?? null, meta(location, `label:${method}`));
    b.add("COLOR", "DESCRIPTION", COLOR_LABEL_RE.exec(text)?.[1] ?? null, meta(location, `label-color:${method}`));
    for (const c of parseMaterialComposition(text)) b.add("MATERIAL", "DESCRIPTION", c.fabric, meta(location, `material:${method}`));
    b.add("FIT", "DESCRIPTION", extractFitPhrase(text), meta(location, `fit:${method}`));
  };

  /* ── 제목 계열 ── */
  const htmlTitle = clean(stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ""));
  titleLike(htmlTitle, "HTML_TITLE", "html-title");
  const h1 = clean(stripTags(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? ""));
  titleLike(h1, "H1", "h1");
  titleLike(metaContent(html, "og:title"), "OG_TITLE", "og:title");

  /* ── 메타 설명 · 메타 브랜드 ── */
  textLike(metaContent(html, "og:description"), "OG_DESCRIPTION", "og:description");
  textLike(metaContent(html, "description"), "META_DESCRIPTION", "meta:description");
  for (const key of ["product:brand", "og:brand", "brand"]) {
    const v = metaContent(html, key);
    if (v) {
      slots.add("BRAND");
      b.add("BRAND", "DESCRIPTION", v, meta("META_BRAND", `meta:${key}`));
    }
  }

  /* ── JSON-LD — 운영 owner `extractFromJsonLd` 그대로 ── */
  const ld = extractFromJsonLd(html);
  if (ld) {
    if (ld.title) b.add("PRODUCT_NAME", "TITLE", ld.title, meta("JSON_LD", "json-ld:name"));
    if (ld.brand) b.add("BRAND", "DESCRIPTION", ld.brand, meta("JSON_LD", "json-ld:brand"));
    /** 🔴 sku 는 판매처/변형 식별자일 수 있다 ⟹ 승인 품번 패턴을 통과할 때만 MODEL_CODE, 원값은 OPTION_SKU. */
    if (ld.sku) {
      b.add("OPTION_SKU", "DESCRIPTION", ld.sku, meta("JSON_LD", "json-ld:sku"));
      for (const code of extractDetailModelCodes(ld.sku)) b.add("MODEL_CODE", "DESCRIPTION", code, meta("JSON_LD", "json-ld:sku-pattern", ld.sku));
    }
    if (ld.description) textLike(ld.description, "JSON_LD", "json-ld:description");
    if (ld.material) b.add("MATERIAL", "DESCRIPTION", ld.material, meta("JSON_LD", "json-ld:material"));
    if (ld.jsonLdCategory) b.add("CATEGORY", "DESCRIPTION", ld.jsonLdCategory, meta("JSON_LD", "json-ld:category"));
    for (const crumb of ld.breadcrumbPath ?? []) b.add("CATEGORY", "DESCRIPTION", crumb, meta("BREADCRUMB", "json-ld:breadcrumb"));
  }

  /* ── HTML breadcrumb(nav/ol 에 breadcrumb 표시가 있는 것만) ── */
  const crumbBlock = /<(?:nav|ol|ul|div)[^>]*(?:class|aria-label|id)=["'][^"']*breadcrumb[^"']*["'][^>]*>([\s\S]*?)<\/(?:nav|ol|ul|div)>/i.exec(html)?.[1];
  if (crumbBlock) {
    slots.add("CATEGORY");
    for (const m of crumbBlock.matchAll(/<(?:a|span|li)[^>]*>([\s\S]*?)<\/(?:a|span|li)>/gi)) {
      const t = clean(stripTags(m[1] ?? ""));
      if (!t || t.length > 40) continue;
      b.add("CATEGORY", "DESCRIPTION", t, meta("BREADCRUMB", "html:breadcrumb"));
      b.add("BRAND", "DESCRIPTION", lookupBrandByAliasInTitle(t) ?? null, meta("BREADCRUMB", "alias:breadcrumb", t));
      for (const [re, aud] of AUDIENCE_RULES) if (re.test(t)) b.add("AUDIENCE", "DESCRIPTION", aud, meta("BREADCRUMB", "audience:breadcrumb", t));
    }
  }

  /* ── 이미지 alt(앞쪽 N장 · 추천상품 혼입을 줄인다) ── */
  let alts = 0;
  for (const m of html.matchAll(/<img[^>]+alt=["']([^"']{3,200})["'][^>]*>/gi)) {
    if (alts++ >= IMAGE_ALT_LIMIT) break;
    const t = clean(decodeEntities(m[1] ?? ""));
    if (!t) continue;
    b.add("BRAND", "DESCRIPTION", lookupBrandByAliasInTitle(t) ?? null, meta("IMAGE_ALT", "alias:img-alt", t));
    for (const code of extractDetailModelCodes(t)) b.add("MODEL_CODE", "DESCRIPTION", code, meta("IMAGE_ALT", "code:img-alt", t));
    b.add("COLOR", "DESCRIPTION", extractColorFromTitle(t) ?? null, meta("IMAGE_ALT", "color:img-alt", t));
  }

  /* ── 내장 JSON ── */
  for (const { key, value } of embeddedJsonFields(html)) {
    if (/brand|vendor/i.test(key)) {
      slots.add("BRAND");
      b.add("BRAND", "DESCRIPTION", value, meta("EMBEDDED_JSON", `embedded:${key}`));
    } else {
      slots.add("MODEL_CODE");
      const codes = extractDetailModelCodes(value);
      for (const code of codes) b.add("MODEL_CODE", "DESCRIPTION", code, meta("EMBEDDED_JSON", `embedded:${key}`, value));
      if (codes.length === 0) b.add("OPTION_SKU", "DESCRIPTION", value, meta("EMBEDDED_JSON", `embedded:${key}`));
    }
  }

  /* ── 옵션(select > option) — 사이즈·색상 «목록» 이다(🔴 하나로 고르지 않는다) ── */
  let opts = 0;
  for (const m of html.matchAll(/<option[^>]*>([\s\S]*?)<\/option>/gi)) {
    if (opts++ >= OPTION_LIMIT) break;
    const t = clean(stripTags(m[1] ?? ""));
    if (!t) continue;
    if (SIZE_TOKEN_RE.test(t)) {
      slots.add("SIZE");
      b.add("SIZE", "DESCRIPTION", t, meta("OPTION", "option:size"));
      continue;
    }
    const color = extractColorFromTitle(t);
    if (color) b.add("COLOR", "DESCRIPTION", color, meta("OPTION", "option:color", t));
  }

  /* ── URL 단서 ── */
  if (input.url) {
    for (const code of extractDetailModelCodes(decodeURIComponentSafe(input.url))) {
      b.add("MODEL_CODE", "DESCRIPTION", code, meta("URL", "url:path", input.url));
    }
  }

  return { evidence: b.build(), slots: [...slots] };
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * 🔵 두 증거 묶음을 합친다. 🔴 **먼저 있던 항목이 이긴다**(같은 축·출처·값이면 뒤 항목을 버린다) —
 *    기존 추출기의 항목 모양을 바꾸지 않기 위해서다. 상충하는 값은 **지우지 않고 둘 다** 남는다.
 */
export function mergeProductEvidence(
  base: ProductEvidence | null | undefined,
  extra: ProductEvidence | null | undefined,
): ProductEvidence | null {
  if (!extra) return base ?? null;
  if (!base) return extra;
  const out: Record<string, EvidenceItem[]> = {};
  for (const [axis, items] of Object.entries(base)) out[axis] = [...(items ?? [])];
  for (const [axis, items] of Object.entries(extra)) {
    const list = (out[axis] ??= []);
    for (const item of items ?? []) {
      const dup = list.some(
        (x) => x.source === item.source && x.value.toLowerCase() === item.value.toLowerCase() && (x.location ?? "") === (item.location ?? ""),
      );
      if (!dup) list.push(item);
    }
  }
  return out as ProductEvidence;
}

/** 상태를 계산하는 축 — Identity 6 + 사이즈·대상·상품군. */
export const EVIDENCE_STATUS_AXES: readonly EvidenceAxis[] = [
  "BRAND",
  "MODEL_CODE",
  "PRODUCT_NAME",
  "FORM",
  "COLOR",
  "MATERIAL",
  "SIZE",
  "AUDIENCE",
  "CATEGORY",
];
/** 🔴 여러 값이 «정상» 인 축 — 상충(AMBIGUOUS)으로 세지 않는다(사이즈 목록 · 소재 혼용 · 경로 단계). */
const MULTI_VALUE_AXES = new Set<EvidenceAxis>(["SIZE", "MATERIAL", "CATEGORY", "FORM"]);

const normValue = (axis: EvidenceAxis, v: string): string => {
  if (axis === "BRAND") return (lookupBrandByAliasInTitle(v) ?? v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
};

export interface EvidenceStatusContext {
  /** 페이지를 실제로 받았는가(받지 못했으면 NOT_FETCHED). */
  fetched: boolean;
  /** 페이지에 그 속성의 자리가 있었던 축(`extractPageEvidence().slots`). */
  slots?: readonly EvidenceAxis[];
}

/**
 * 🔵🔵 **속성 단위 상태** — 순수 함수. 🔴 판정 입력이 아니다.
 *   · SEARCH_SNIPPET / AI_ESTIMATE 항목은 페이지 확인값으로 세지 않는다.
 *   · 기원 미기록(기존 추출기) 항목은 «받은 페이지에서 만든 facts» 일 때만 페이지 값으로 센다.
 *   · 옵션 목록(OPTION)의 여러 색상은 상충이 아니다(변형 목록) — 비옵션 값끼리만 비교한다.
 *   · 상품명은 «한쪽이 다른 쪽을 포함» 하면 같은 값으로 본다(사이트 이름 꼬리표 차이).
 */
export function resolveEvidenceStatus(
  evidence: ProductEvidence | null | undefined,
  ctx: EvidenceStatusContext,
): Partial<Record<EvidenceAxis, EvidenceAttributeStatus>> {
  const out: Partial<Record<EvidenceAxis, EvidenceAttributeStatus>> = {};
  const slots = new Set(ctx.slots ?? []);
  for (const axis of EVIDENCE_STATUS_AXES) {
    const items = evidence?.[axis] ?? [];
    const pageItems = items.filter((i) => i.origin === "PAGE" || (i.origin === undefined && ctx.fetched));
    if (pageItems.length === 0) {
      if (items.some((i) => i.origin === "AI_ESTIMATE")) out[axis] = "AI_ESTIMATED";
      else if (items.some((i) => i.origin === "SEARCH_SNIPPET")) out[axis] = "SNIPPET_ONLY";
      else if (!ctx.fetched) out[axis] = "NOT_FETCHED";
      else out[axis] = slots.has(axis) ? "COLLECTOR_MISSED" : "SOURCE_ABSENT";
      continue;
    }
    if (MULTI_VALUE_AXES.has(axis)) {
      out[axis] = "PRESENT_AND_CAPTURED";
      continue;
    }
    const compared = pageItems.filter((i) => i.location !== "OPTION");
    const values = [...new Set((compared.length > 0 ? compared : pageItems.slice(0, 1)).map((i) => normValue(axis, i.value)))].filter(Boolean);
    const distinct =
      axis === "PRODUCT_NAME"
        ? values.filter((v, idx) => !values.some((w, j) => j !== idx && w.length >= v.length && w.includes(v) && (w !== v || j < idx)))
        : values;
    out[axis] = distinct.length > 1 ? "AMBIGUOUS" : "PRESENT_AND_CAPTURED";
  }
  return out;
}

/**
 * 🔵 운영 배선점 — 기존 `attachProductEvidence` 결과에 **페이지 증거를 더하고 상태를 단다**.
 * 🔴 다른 칸은 한 글자도 바꾸지 않는다(P3). 페이지를 받지 못했으면 `fetched:false` 로 부른다.
 */
export function attachPageEvidence(
  facts: ProductFacts,
  page: { result: PageEvidenceResult | null; fetched: boolean },
): ProductFacts {
  const evidence = mergeProductEvidence(facts.evidence ?? null, page.result?.evidence ?? null);
  const evidenceStatus = resolveEvidenceStatus(evidence, { fetched: page.fetched, slots: page.result?.slots });
  return { ...facts, ...(evidence ? { evidence } : {}), evidenceStatus };
}

/**
 * 🔵 4-D — **구조화 옵션(JSON 응답) 증거**. Shopify `/products/{handle}.json` 처럼 HTML 이 없는 경로가
 *    같은 어휘(SIZE · COLOR · OPTION_SKU · location OPTION)로 증거를 남기게 한다. 순수 함수 · 네트워크 0.
 * 🔴 변형 SKU 는 OPTION_SKU 로만 — 승인 품번 패턴을 통과한 값만 MODEL_CODE(위치 OPTION)로 더 적는다.
 */
export function extractOptionEvidence(input: {
  options?: ReadonlyArray<{ name?: string; values?: readonly string[] }> | null;
  variantSkus?: ReadonlyArray<string | null | undefined> | null;
}): PageEvidenceResult {
  const b = new EvidenceBuilder();
  const slots = new Set<EvidenceAxis>();
  const meta = (method: string, raw?: string) => ({
    location: "OPTION" as const,
    method,
    origin: "PAGE" as const,
    ...(raw ? { raw } : {}),
  });
  for (const opt of input.options ?? []) {
    const name = (opt.name ?? "").toLowerCase();
    for (const v of (opt.values ?? []).slice(0, OPTION_LIMIT)) {
      if (/size|사이즈|taille/.test(name) || SIZE_TOKEN_RE.test(v.trim())) {
        slots.add("SIZE");
        b.add("SIZE", "DESCRIPTION", v, meta(`option:${name || "size"}`));
      } else if (/colou?r|색상|컬러|couleur/.test(name)) {
        slots.add("COLOR");
        b.add("COLOR", "DESCRIPTION", extractColorFromTitle(v) ?? v, meta(`option:${name}`, v));
      }
    }
  }
  for (const sku of (input.variantSkus ?? []).slice(0, OPTION_LIMIT)) {
    if (!sku) continue;
    slots.add("OPTION_SKU");
    b.add("OPTION_SKU", "DESCRIPTION", sku, meta("variant:sku"));
    for (const code of extractDetailModelCodes(sku)) b.add("MODEL_CODE", "DESCRIPTION", code, meta("variant:sku-pattern", sku));
  }
  return { evidence: b.build(), slots: [...slots] };
}
