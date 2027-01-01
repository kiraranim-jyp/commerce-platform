/**
 * 🔵 SELLER-PRICE-CARDS-01(CEO 2027-01-01) — 「상세 근거 보기」를 펼치면 셀러가 먼저 보는 «필수 근거» 네 줄.
 *
 * > 「펼치면 텍스트가 너무 많아 … 셀러 입장은 유저기 때문에 요약도 근거 자료 조금만 보면 될 것 같아(필수내용만)」(CEO)
 *
 * 🟢 새 판정·새 계산 0 — 이미 화면이 받은 값(서버 원가 판단 · 국내 집계 · 권장 판매가)과
 *    기존 pricing 함수(`platformFeeKrwAt`)만 쓴다. 전체 분석은 그 아래 「전체 분석 보기」에 그대로 있다.
 */
import { formatKrw, platformFeeKrwAt, sellerMarginAt } from "@commerce/pricing";
import type { DomesticFacts, PurchaseFacts } from "./judgement-summary";
import { isPurchaseCostMeasured } from "./judgement-summary";

export interface EvidenceLine {
  key: "cost" | "profit" | "domestic" | "excluded";
  label: string;
  text: string;
  tone?: "ok" | "bad";
}

const DAY_MS = 24 * 60 * 60 * 1000;
function ageText(iso: string | null | undefined, now: number): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const days = Math.floor((now - t) / DAY_MS);
  return days <= 0 ? "오늘 확인" : `${days}일 전 확인`;
}

/** 「관세(기존 정책상 …)」 → 「관세」. 이름만 남긴다. */
export function costLabelOnly(s: string): string {
  const i = s.indexOf("(");
  return (i > 0 ? s.slice(0, i) : s).trim();
}

export function buildSellerEvidenceBrief(input: {
  purchase: PurchaseFacts | null | undefined;
  domesticFacts: DomesticFacts | null | undefined;
  recommendedPriceKrw: number | null | undefined;
  expectedFeePercent: number | null | undefined;
  unreflectedArrivalCosts?: readonly string[] | null;
  now?: number;
}): EvidenceLine[] {
  const now = input.now ?? Date.now();
  const lines: EvidenceLine[] = [];
  const p = input.purchase ?? null;
  const measured = p != null && isPurchaseCostMeasured(p);
  const landed = measured && typeof p!.landedKrw === "number" && p!.landedKrw > 0 ? p!.landedKrw : null;

  // ① 원가 — 해외가 × 환율 = 원화 → 도착원가 (구매처)
  if (measured) {
    const seller = p!.sellerDomain ? p!.sellerDomain.replace(/^www\./, "") : "원본 판매처";
    const fx =
      p!.currency !== "KRW" && typeof p!.exchangeRate === "number" && p!.exchangeRate > 0
        ? `${p!.currency} ${p!.amount} × ${p!.exchangeRate.toLocaleString("ko-KR")} = ${formatKrw(p!.costKrw!)}`
        : p!.currency === "KRW"
          ? formatKrw(p!.costKrw!)
          : `${p!.currency} ${p!.amount} (${formatKrw(p!.costKrw!)})`;
    lines.push({ key: "cost", label: "원가", text: `${fx}${landed != null ? ` → 도착원가 ${formatKrw(landed)}` : ""} · ${seller}` });
  }

  // ② 남는 돈 — 권장 판매가 − 수수료 − 도착원가
  const price = typeof input.recommendedPriceKrw === "number" && input.recommendedPriceKrw > 0 ? input.recommendedPriceKrw : null;
  if (price != null && landed != null) {
    const feePct = typeof input.expectedFeePercent === "number" && input.expectedFeePercent >= 0 ? input.expectedFeePercent : null;
    if (feePct != null) {
      const fee = platformFeeKrwAt(price, feePct);
      const profit = price - fee - landed;
      const pct = sellerMarginAt(price, landed, feePct).percent;
      lines.push({
        key: "profit",
        label: "남는 돈",
        text: `${formatKrw(price)} − 수수료 ${formatKrw(fee)} − 도착원가 ${formatKrw(landed)} = ${formatKrw(profit)} (${pct}%)`,
        tone: profit > 0 ? "ok" : "bad",
      });
    } else {
      lines.push({ key: "profit", label: "남는 돈", text: `${formatKrw(price)} − 도착원가 ${formatKrw(landed)} = ${formatKrw(price - landed)} (수수료 미반영)` });
    }
  }

  // ③ 국내 기준 — 동일상품 N곳 · 최저가 · 확인 시점 · 권장가와의 차이
  const d = input.domesticFacts ?? null;
  if (d && d.includedCount > 0 && typeof d.lowestKrw === "number" && d.lowestKrw > 0) {
    const lowestRow = (d.included ?? []).find((r) => r.priceKrw === d.lowestKrw);
    const age = ageText(lowestRow?.checkedAt ?? null, now);
    const gap =
      price != null && price < d.lowestKrw
        ? ` · 권장가는 최저가보다 ${formatKrw(d.lowestKrw - price)} 낮음`
        : price != null && price > d.lowestKrw
          ? ` · 권장가가 최저가보다 ${formatKrw(price - d.lowestKrw)} 높음`
          : "";
    lines.push({
      key: "domestic",
      label: "국내 기준",
      text: `동일상품 ${d.includedCount}곳 · 최저 ${formatKrw(d.lowestKrw)}${age ? ` (${age})` : ""}${gap}`,
    });
  } else if (d) {
    lines.push({ key: "domestic", label: "국내 기준", text: "국내 동일상품 판매가 없음 — 해외 원가 기준으로만 계산했습니다" });
  }

  // ④ 원가에 안 넣은 비용 — 이름만
  const ex = (input.unreflectedArrivalCosts ?? []).map(costLabelOnly).filter(Boolean);
  if (ex.length > 0) lines.push({ key: "excluded", label: "원가 제외", text: ex.join(" · ") });

  return lines;
}
