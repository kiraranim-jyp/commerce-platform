/**
 * 🔵 CATEGORY-AUTO-PICK-01(CEO 2027-01-01) — 커머스 카테고리 «자동 추천 → 비슷한 후보 5개 → 직접 선택».
 *
 * > 「각 커머스 카테고리 자동 추천해주고, 추천이 어려우면 후보군 가장 비슷한 5개 정도 해주고,
 * >  그것도 안 되면 직접 선택할 수 있게 해줘」(CEO)
 *
 * 🟢 새 점수 0 — 이미 낸 후보 점수(confidence)·검증 여부·resolver 판정만 읽는다.
 */
import type { CategoryCandidate } from "@commerce/category";

export const CATEGORY_TOP_N = 5;

/**
 * 자동 추천 한 개. 없으면 null(⟹ 후보 목록에서 고르거나 직접 찾는다).
 * - 쿠팡: resolver 판정이 AUTO_SELECT 이고 1순위가 검증된 코드일 때.
 * - 그 밖: 1순위가 검증된 코드이고 2순위보다 «분명히» 점수가 높을 때(동점이면 고르지 않는다).
 */
export function pickAutoCategory(
  ranked: readonly CategoryCandidate[],
  opts: { isCoupang: boolean; resolverDecision?: "AUTO_SELECT" | "RECOMMEND" | "REJECT" | null },
): CategoryCandidate | null {
  const top = ranked[0];
  if (!top || !top.isVerifiedPlatformCode) return null;
  if (opts.isCoupang) return opts.resolverDecision === "AUTO_SELECT" ? top : null;
  const second = ranked[1];
  if (!second || top.confidence > second.confidence) return top;
  /* 🔵 REGISTRATION-FIXES-01 ⑦(실측 2027-01-01 · 롯데ON 「남아 / 여아 / 유아동 공용 맨투맨티」 3개 동점) — 점수가 같다는 것은
     성별 신호가 없다는 뜻이다. 동점 후보 중 «공용» 이 정확히 하나면 그것을 고른다(성별을 지어내지 않는 쪽).
     공용이 없거나 둘 이상이면 지금처럼 고르지 않는다. */
  const tied = ranked.filter((c) => c.confidence === top.confidence && c.isVerifiedPlatformCode);
  const unisex = tied.filter((c) => /공용/.test([...c.path, c.name].join(" ")));
  return unisex.length === 1 ? unisex[0]! : null;
}
