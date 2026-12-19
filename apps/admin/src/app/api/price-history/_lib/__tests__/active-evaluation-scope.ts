import { isExcludedCandidate, isExcludedOriginBrand } from "@commerce/crawler";
import type { ProductFacts } from "@commerce/shared";
import { SAME05_PAIRS, type Same05Pair } from "./core-same05-gt";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵 활성 평가 범위 — CPO 2026-12-16 「Main Story 영구 제외」
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 Main Story 는 검색·후보·판정·테스트·GT·fixture·과거 후보 재평가·MI 측정 어디에서도 «활성 표본» 이 아니다.
 * 🟢 판별은 운영 술어 **그대로** 다(`isExcludedOriginBrand` · `isExcludedCandidate` — 사본 0).
 * 🔴 과거 기록(fixture · 사람 판정 원문 · 역사적 기준선 `SAME05_BASELINE`)은 **삭제하지 않는다** — 여기서 «격리» 만 한다.
 * 🔴 앞으로 성능·정확도를 재는 하니스는 `ACTIVE_SAME05_PAIRS` 를 쓴다(계약 `mi-brand-exclusion-02-permanent.test.ts`).
 */
export function isExcludedFromActiveEvaluation(input: {
  originBrand?: string | null;
  candidate?: Pick<ProductFacts, "brand" | "title" | "sourceUrl"> | null;
  url?: string | null;
}): boolean {
  if (isExcludedOriginBrand(input.originBrand ?? null)) return true;
  const c = input.candidate;
  if (!c && !input.url) return false;
  return isExcludedCandidate({ brand: c?.brand ?? null, url: input.url ?? c?.sourceUrl ?? null, title: c?.title ?? null });
}

/** 🟢 활성 GT 쌍 — same05 에서 Main Story(원상품·후보) 쌍을 뺀 것. 역사적 33쌍은 `SAME05_PAIRS` 로 그대로 남는다. */
export const ACTIVE_SAME05_PAIRS: Same05Pair[] = SAME05_PAIRS.filter(
  (p) => !isExcludedFromActiveEvaluation({ originBrand: p.origin.brand, candidate: p.facts, url: p.url }),
);

/** 격리된 쌍(감사용 · 판정에 쓰지 않는다). */
export const MAIN_STORY_ISOLATED_PAIR_IDS: string[] = SAME05_PAIRS.filter((p) => !ACTIVE_SAME05_PAIRS.includes(p)).map((p) => p.id);
