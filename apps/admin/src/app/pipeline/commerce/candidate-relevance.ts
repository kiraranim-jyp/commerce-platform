/**
 * 🔵 CANDIDATE-RELEVANCE-01(CPO 2026-12-28) — **약한 후보의 검토 대기 «관련성 최소 기준».**
 *
 * D(약한 후보 보존)는 유지한다 — 저장은 그대로이고 이 함수는 **검토 대기에 세울지만** 고른다.
 * 🔴 판정·가격 집계·동일상품 인정과 무관하다(입력 행을 바꾸지 않는다).
 * 🔴 적용 대상은 «약한 후보»(정식 판정 칸 `matchTruth`·`priceTier` 가 둘 다 없는 행)뿐이다 —
 *    정식 판정을 받은 행의 기존 검토 규칙은 한 글자도 바뀌지 않는다.
 *
 * CPO 기준표:
 *   브랜드 일치(음역·별칭·제목 내 표기 포함)       → KEEP
 *   브랜드 불명 + 상품 유형·상품명 근거 있음        → HOLD(검토 대기에 남긴다)
 *   다른 브랜드가 명확(BRAND_MISMATCH 이고 원상품 브랜드가 제목 어디에도 없다) → EXCLUDE
 *   상품 유형이 명확히 다름(CATEGORY)              → EXCLUDE
 *   브랜드도 유형·상품명 근거도 없음(키보드 ↔ 아동복) → EXCLUDE
 *   색상·시즌만 다름                              → 이 함수는 그 축을 **보지 않는다**(자동 제외 0)
 */
import { findBrandAliasMentions, lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";
import type { GeminiTransientRow } from "./GeminiTransientCandidates";

export type CandidateRelevance = "KEEP" | "HOLD" | "EXCLUDE";

/** 정식 판정을 받지 않은 «약한 후보» 인가. */
export function isWeakCandidateRow(row: Pick<GeminiTransientRow, "matchTruth" | "priceTier">): boolean {
  return !row.matchTruth && !row.priceTier;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");

/**
 * 🔵 CANDIDATE-RELEVANCE-02(CPO 2026-12-28) — 브랜드 표기 «접기».
 * 악센트(é→e)는 NFKD 가 벗기지만 북유럽 문자(ø·æ·đ·ł·ß)는 분해되지 않는다 ⟹ 「Sløjd」 ≠ 「Slojd」 이 됐다.
 * 🔴 이 접기는 **관련성 판정 안에서만** 쓴다 — 별칭 사전·Identity 의 정규화는 바꾸지 않는다.
 */
const LETTER_FOLD: Record<string, string> = { ø: "o", æ: "ae", đ: "d", ł: "l", ß: "ss", þ: "th", ð: "d" };
function foldBrandText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[øæđłßþð]/g, (c) => LETTER_FOLD[c] ?? c);
}
const brandTokens = (s: string) => foldBrandText(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * 같은 브랜드의 두 표기인가 — 토큰이 같거나, 짧은 쪽(2토큰 이상)이 긴 쪽의 «앞부분» 이다.
 * 「Konges Sløjd」 ↔ 별칭 사전 키 「Konges Slojd Clothing」. 🔴 1토큰 접두(「Mini」 ⊂ 「Mini Rodini」)는 인정하지 않는다.
 */
export function isSameBrandSpelling(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = brandTokens(a);
  const y = brandTokens(b);
  if (!x.length || !y.length) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length === l.length) return s.every((t, i) => t === l[i]);
  return s.length >= 2 && s.every((t, i) => t === l[i]);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const W = String.raw`[\p{L}\p{N}]`;

/**
 * 원상품 브랜드가 후보 제목에 «브랜드로서» 적혀 있는가.
 *
 * 🔴 RELEVANCE-02 — 제목에 문자열이 있다는 것만으로 브랜드 일치를 인정하지 않는다.
 *   ⒜ 등록 한글 별칭(「콩제슬래드」·「루이스미샤」)                     → 인정(실측 등록 표기)
 *   ⒝ 2토큰 이상 라틴 브랜드(「Konges Sløjd」·「Mini Rodini」), 낱말 경계 일치 → 인정
 *   ⒞ 1토큰 라틴 브랜드(「Rice」·「Wynken」) — 일반 낱말과 겹칠 수 있다 ⟹
 *      **브랜드 표기 자리**(제목 맨 앞 · `[ ]` · `( )` 안)에 있을 때만 인정.
 *      「KELLOGG'S RICE KRISPIES」 의 RICE 는 상품명 안의 낱말이라 인정하지 않는다.
 */
export function titleCarriesOriginBrand(title: string | null | undefined, originBrand: string | null | undefined): boolean {
  if (!title || !originBrand) return false;
  // ⒜ 등록 한글 별칭 — 원상품 브랜드와 같은 브랜드의 별칭이면(표기 차이 포함) 인정.
  const alias = lookupBrandAlias(originBrand);
  if (alias && norm(alias).length >= 3 && norm(title).includes(norm(alias))) return true;
  if (findBrandAliasMentions(title).some((m) => m.via === "ALIAS" && isSameBrandSpelling(m.brand, originBrand))) return true;

  const tokens = brandTokens(originBrand);
  if (!tokens.length) return false;
  const ft = foldBrandText(title);
  const body = tokens.map(escapeRe).join(String.raw`[^\p{L}\p{N}]+`);
  if (tokens.length >= 2) return new RegExp(`(?<!${W})${body}(?!${W})`, "u").test(ft);
  if (tokens[0].length < 3) return false;
  const labelled = new RegExp(String.raw`(?:^\s*${body}(?!${W})|[\[(（【「]\s*${body}\s*[\])）】」])`, "u");
  return labelled.test(ft);
}

/**
 * 운영 판정기가 `matchReasons` 에 쓰는 문장 두 계열을 다 읽는다 —
 * 점수기(「브랜드 일치」·「카테고리 일치」·「모델명 유사도 N%」)와 교차판매처 근거(「근거: 브랜드 X」·「근거: 품번 X」·
 * 「근거: 핵심 상품명 …」·「핵심 상품명 일부 일치」·「상품군」).
 */
/**
 * 🔴 RELEVANCE-02 — 「브랜드 일치(제목 내 확인)」는 **제목 문자열만** 본 근거다 ⟹ 그 자체로 세지 않고
 *    `titleCarriesOriginBrand` 로 다시 확인한다(Kellogg 「RICE」 오탐의 경로).
 */
const BRAND_MATCH_REASON = /^브랜드 일치(?!\(제목 내 확인\))|^근거: 브랜드/;
const TYPE_MATCH_REASON = /^카테고리 일치|상품군/;
const NAME_EVIDENCE_REASON = /^근거: 품번|핵심 상품명/;
const NAME_SIMILARITY_REASON = /^모델명 유사도 (\d+)%/;

export function candidateRelevance(
  row: GeminiTransientRow,
  origin?: { brand?: string | null } | null,
): CandidateRelevance {
  const marks = new Set([...(row.crossSellerBlockers ?? []), ...(row.crossSellerConflicts ?? [])]);
  const reasons = row.matchReasons ?? [];
  const brandEvidence =
    reasons.some((r) => BRAND_MATCH_REASON.test(r)) || titleCarriesOriginBrand(row.title, origin?.brand);

  if (marks.has("CATEGORY")) return "EXCLUDE";
  if (brandEvidence) return "KEEP";
  if (marks.has("BRAND_MISMATCH")) return "EXCLUDE";

  const typeEvidence = reasons.some((r) => TYPE_MATCH_REASON.test(r));
  const nameEvidence =
    reasons.some((r) => NAME_EVIDENCE_REASON.test(r)) ||
    reasons.some((r) => Number(NAME_SIMILARITY_REASON.exec(r)?.[1] ?? 0) > 0);
  return typeEvidence || nameEvidence ? "HOLD" : "EXCLUDE";
}
