/**
 * 🔵 FIRST-SCREEN-FACTS-01(CPO 최종 작업지시 2026-12-30 §4-2) — 「첫 화면은 판단, 상세는 근거」.
 *
 * /today 카드가 상품을 열기 전에 답해야 하는 것 — 국내 동일상품 · 국내 가격 · 해외 도착원가 ·
 * 원본 재고 · 미확정 사유. 🔴 **새 계산이 아니다** — 상세 화면과 «같은 호출»
 * (`computeMarketIntelligence`)이 이미 낸 값을 «옮기기만» 한다. 순수 함수(문구 owner `cost-basis` 만 읽는다).
 *
 * 🔴 지키는 것:
 *   ⒜ 국내 가격은 **동일상품(EXACT)** 근거가 있을 때만 숫자로 낸다 — 유사상품만 있으면 숫자 0
 *      (후보 존재 ≠ 동일상품 확정 · SAME ≠ 가격 집계 자격은 MI 가 이미 가른 값 그대로).
 *   ⒝ 원가가 미확정(원본 품절·미검증·30일 초과)이면 도착원가 숫자를 내지 않는다(근거 없는 숫자 0).
 *   ⒞ 재고는 셋 — 구매 가능 확인 / 품절 확인 / 미확인. 🔴 미확인을 어느 쪽으로도 바꾸지 않는다.
 *   ⒟ 권장 판매가는 여기서 내지 않는다 — 그 owner 는 상세의 「권장 판매가격」(셀러 설정 반영)
 *      하나다. 두 화면이 다른 가격을 말할 자리를 만들지 않는다.
 */
import { COST_UNRESOLVED_TEXT, type CostUnresolvedReason } from "@/app/pipeline/commerce/cost-basis";

export type OriginStockState = "AVAILABLE" | "SOLD_OUT" | "UNKNOWN";

export interface FirstScreenFacts {
  domestic:
    | { kind: "SAME_PRICED"; sellerCount: number; lowestPriceKrw: number; checkedAt: string | null }
    | { kind: "SIMILAR_ONLY"; sellerCount: number }
    | { kind: "NONE" };
  landedCostKrw: number | null;
  costUnresolvedReason: CostUnresolvedReason | null;
  originStock: OriginStockState;
}

type Num = number | null | undefined;
interface SplitSide {
  sellerCount?: Num;
  lowestPriceKrw?: Num;
  lowestPriceCheckedAt?: string | null;
}

/** 입력은 MI 결과의 «그 칸들» 만 본다(모양을 넓게 받아 라우트가 그대로 넘긴다). */
export interface FirstScreenSource {
  domesticMarketSplit?: { basis?: string | null; exact?: SplitSide | null; comparison?: SplitSide | null } | null;
  cost?: { landedCostKrw?: Num } | null;
  currentPrice?: { costUnresolvedReason?: CostUnresolvedReason | null } | null;
  priceHistory?: { origin?: { records?: ReadonlyArray<{ soldOut?: boolean | null }> | null } | null } | null;
}

const positive = (n: Num): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

export function originStockState(soldOut: boolean | null | undefined): OriginStockState {
  if (soldOut === false) return "AVAILABLE";
  if (soldOut === true) return "SOLD_OUT";
  return "UNKNOWN";
}

export function buildFirstScreenFacts(mi: FirstScreenSource): FirstScreenFacts {
  const split = mi.domesticMarketSplit ?? null;
  const exact = split?.exact ?? null;
  const comparison = split?.comparison ?? null;
  let domestic: FirstScreenFacts["domestic"] = { kind: "NONE" };
  if (exact && positive(exact.sellerCount) && positive(exact.lowestPriceKrw)) {
    domestic = {
      kind: "SAME_PRICED",
      sellerCount: exact.sellerCount,
      lowestPriceKrw: exact.lowestPriceKrw,
      checkedAt: exact.lowestPriceCheckedAt ?? null,
    };
  } else if (comparison && positive(comparison.sellerCount)) {
    domestic = { kind: "SIMILAR_ONLY", sellerCount: comparison.sellerCount };
  }
  const costUnresolvedReason = mi.currentPrice?.costUnresolvedReason ?? null;
  const landed = mi.cost?.landedCostKrw;
  return {
    domestic,
    landedCostKrw: costUnresolvedReason == null && positive(landed) ? landed : null,
    costUnresolvedReason,
    originStock: originStockState(mi.priceHistory?.origin?.records?.[0]?.soldOut),
  };
}

const won = (n: number) => `₩${n.toLocaleString("ko-KR")}`;

/** 카드 한 줄 — 셀러 말로만 적는다(내부 토큰 0). */
export function firstScreenLines(f: FirstScreenFacts): { domestic: string; cost: string; stock: string } {
  const domestic =
    f.domestic.kind === "SAME_PRICED"
      ? `국내 동일상품 ${f.domestic.sellerCount}곳 · 최저 ${won(f.domestic.lowestPriceKrw)}`
      : f.domestic.kind === "SIMILAR_ONLY"
        ? `국내 동일상품 미확정 · 유사상품 ${f.domestic.sellerCount}곳(가격 비교 제외)`
        : "국내 동일상품 미확인";
  const cost =
    f.landedCostKrw != null
      ? `해외 도착원가 ${won(f.landedCostKrw)}`
      : f.costUnresolvedReason
        ? `해외 원가 미확정 — ${COST_UNRESOLVED_TEXT[f.costUnresolvedReason]}`
        : "해외 원가 미확정";
  const stock =
    f.originStock === "AVAILABLE"
      ? "원본 구매 가능 확인"
      : f.originStock === "SOLD_OUT"
        ? "원본 품절 확인"
        : "원본 재고 미확인";
  return { domestic, cost, stock };
}
