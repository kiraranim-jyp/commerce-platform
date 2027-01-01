/**
 * 🔵 SELLER-PRICE-GUIDE-01(CEO 2027-01-01) — 가격 비교 카드 아래 «가이드 두 줄».
 *
 * > 「고객은 핵심. 해외 소싱에서 저렴하네, 근데 가져오면 얼마야? / 국내 가격비교 확인, 내가 이 가격에 팔아도 될까? 이게 다야」(CEO)
 *
 * 🟢 새 판정·새 계산 0 — 서버 원가 판단 · 국내 집계 · 권장 판매가와 기존 pricing 함수(`platformFeeKrwAt`·`sellerMarginAt`)만 쓴다.
 */
import { formatKrw, platformFeeKrwAt, sellerMarginAt } from "@commerce/pricing";
import type { DomesticFacts, PurchaseFacts } from "./judgement-summary";
import { isPurchaseCostMeasured } from "./judgement-summary";

export type GuideTone = "ok" | "warn" | "bad";
export interface SellerGuideItem {
  key: "landed" | "sell";
  question: string;
  answer: string;
  tone: GuideTone;
}

export const GUIDE_LANDED_Q = "가져오면 얼마?";
export const GUIDE_SELL_Q = "이 가격에 팔아도 될까?";

/** 「관세(기존 정책상 …)」 → 「관세」. 이름만 남긴다. */
export function costLabelOnly(s: string): string {
  const i = s.indexOf("(");
  return (i > 0 ? s.slice(0, i) : s).trim();
}

export function buildSellerGuide(input: {
  purchase: PurchaseFacts | null | undefined;
  domesticFacts: DomesticFacts | null | undefined;
  recommendedPriceKrw: number | null | undefined;
  expectedFeePercent: number | null | undefined;
  unreflectedArrivalCosts?: readonly string[] | null;
}): SellerGuideItem[] {
  const items: SellerGuideItem[] = [];
  const p = input.purchase ?? null;
  const measured = p != null && isPurchaseCostMeasured(p);
  const landed = measured && typeof p!.landedKrw === "number" && p!.landedKrw > 0 ? p!.landedKrw : null;

  // ① 가져오면 얼마?
  if (measured) {
    const seller = p!.sellerDomain ? p!.sellerDomain.replace(/^www\./, "") : "원본 판매처";
    const bought = p!.currency === "KRW" ? formatKrw(p!.costKrw!) : `${p!.currency} ${p!.amount}(${formatKrw(p!.costKrw!)})`;
    const extra = landed != null && landed > p!.costKrw! ? ` + 배송 등 ${formatKrw(landed - p!.costKrw!)}` : "";
    const ex = (input.unreflectedArrivalCosts ?? []).map(costLabelOnly).filter(Boolean);
    const exText = ex.length > 0 ? ` (${ex.slice(0, 2).join("·")}${ex.length > 2 ? " 등" : ""} 제외)` : "";
    items.push({
      key: "landed",
      question: GUIDE_LANDED_Q,
      answer: `${seller}에서 ${bought}${extra} → 국내 도착 ${formatKrw(landed ?? p!.costKrw!)}${exText}`,
      tone: "ok",
    });
  } else {
    items.push({ key: "landed", question: GUIDE_LANDED_Q, answer: "해외 구매원가를 아직 확인하지 못했습니다.", tone: "warn" });
  }

  // ② 이 가격에 팔아도 될까?
  const price = typeof input.recommendedPriceKrw === "number" && input.recommendedPriceKrw > 0 ? input.recommendedPriceKrw : null;
  const d = input.domesticFacts ?? null;
  const lowest = d && d.includedCount > 0 && typeof d.lowestKrw === "number" && d.lowestKrw > 0 ? d.lowestKrw : null;
  if (price == null || landed == null) {
    items.push({ key: "sell", question: GUIDE_SELL_Q, answer: "원가가 확인되면 판매 가능 여부를 알려드립니다.", tone: "warn" });
    return items;
  }
  const feePct = typeof input.expectedFeePercent === "number" && input.expectedFeePercent >= 0 ? input.expectedFeePercent : null;
  const fee = feePct != null ? platformFeeKrwAt(price, feePct) : 0;
  const profit = price - fee - landed;
  const pct = sellerMarginAt(price, landed, feePct).percent;
  const profitPart = `${feePct != null ? "수수료 빼고 " : ""}${formatKrw(profit)} 남습니다(${pct}%)`;
  const market =
    lowest == null
      ? `국내 비교 판매처가 없어 원가 기준 ${formatKrw(price)}`
      : price < lowest
        ? `국내 최저가 ${formatKrw(lowest)}보다 ${formatKrw(lowest - price)} 낮은 ${formatKrw(price)}`
        : price === lowest
          ? `국내 최저가와 같은 ${formatKrw(price)}`
          : `국내 최저가 ${formatKrw(lowest)}보다 ${formatKrw(price - lowest)} 비싼 ${formatKrw(price)}`;
  const verdict =
    profit <= 0 ? "❌ 손해입니다" : lowest != null && price > lowest ? "⚠️ 국내보다 비싸 경쟁력이 약합니다" : "✅ 팔아도 됩니다";
  items.push({
    key: "sell",
    question: GUIDE_SELL_Q,
    answer: `${verdict} — ${market}에 팔면 ${profitPart}`,
    tone: profit <= 0 ? "bad" : lowest != null && price > lowest ? "warn" : "ok",
  });
  return items;
}
