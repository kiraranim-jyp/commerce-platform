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
import { lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";
import type { GeminiTransientRow } from "./GeminiTransientCandidates";

export type CandidateRelevance = "KEEP" | "HOLD" | "EXCLUDE";

/** 정식 판정을 받지 않은 «약한 후보» 인가. */
export function isWeakCandidateRow(row: Pick<GeminiTransientRow, "matchTruth" | "priceTier">): boolean {
  return !row.matchTruth && !row.priceTier;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");

/** 원상품 브랜드(또는 등록된 한글 별칭)가 후보 제목에 그대로 있는가 — 「윙켄(WYNKEN)」 같은 국내 표기. */
export function titleCarriesOriginBrand(title: string | null | undefined, originBrand: string | null | undefined): boolean {
  if (!title || !originBrand) return false;
  const t = norm(title);
  const names = [originBrand, lookupBrandAlias(originBrand)].filter((x): x is string => Boolean(x));
  return names.some((n) => {
    const k = norm(n);
    return k.length >= 3 && t.includes(k);
  });
}

/**
 * 운영 판정기가 `matchReasons` 에 쓰는 문장 두 계열을 다 읽는다 —
 * 점수기(「브랜드 일치」·「카테고리 일치」·「모델명 유사도 N%」)와 교차판매처 근거(「근거: 브랜드 X」·「근거: 품번 X」·
 * 「근거: 핵심 상품명 …」·「핵심 상품명 일부 일치」·「상품군」).
 */
const BRAND_MATCH_REASON = /^브랜드 일치|^근거: 브랜드/;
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
