/**
 * 🔵 SELLER-PRICE-BOARD-01(CEO 2026-12-31) — 셀러 2~3단계 «가격 비교» 최소 화면의 데이터.
 *
 * > 「원본 주소 입력하고 국내/해외 가격 비교만 나오고, 해외 소싱의 최저가 추천, 기타 목록, 국내 판매가 목록」(CEO)
 *
 * 🟢 새 판정·새 계산 0 — 화면이 이미 받은 값만 고른다.
 *    해외 추천 = 서버 원가 판단(`purchase`)이 쓴 구매처 · 기타 해외 = 결론 영역과 같은 후보 목록 ·
 *    국내 = 서버 국내 가격 집계가 실제로 쓴 판매처(`domesticPriceEvidence`).
 */
import type { GeminiTransientRow } from "./GeminiTransientCandidates";
import type { PurchaseFacts } from "./judgement-summary";
import { isPurchaseCostMeasured } from "./judgement-summary";
import type { DomesticPriceEvidenceItemView } from "./mi-same-candidates";

export const SELLER_BOARD_OVERSEAS_MAX = 10;

export type StockText = "판매중" | "품절" | "재고 미확인";
export function stockText(soldOut: boolean | null | undefined): StockText {
  return soldOut === false ? "판매중" : soldOut === true ? "품절" : "재고 미확인";
}

export interface SellerBoardOverseasPick {
  /** 판매처 도메인. 원본 판매처면 null. */
  sellerDomain: string | null;
  isOrigin: boolean;
  amount: number;
  currency: string;
  costKrw: number;
  landedKrw: number | null;
  stock: StockText;
  url: string | null;
}
export interface SellerBoardRow {
  label: string;
  url: string | null;
  priceText: string | null;
  priceKrw: number | null;
  stock: StockText | null;
}
export interface SellerPriceBoard {
  overseasPick: SellerBoardOverseasPick | null;
  overseasOthers: SellerBoardRow[];
  domestic: SellerBoardRow[];
  domesticLowestKrw: number | null;
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export function buildSellerPriceBoard(input: {
  purchase: PurchaseFacts | null | undefined;
  /** 결론 영역이 쓰는 해외 후보 목록(`selectCandidateList(rows, "OVERSEAS", origin)`). */
  overseasCandidates: readonly { row: GeminiTransientRow }[];
  domesticEvidence: readonly DomesticPriceEvidenceItemView[] | null | undefined;
  originUrl?: string | null;
}): SellerPriceBoard {
  const p = input.purchase ?? null;
  const pickDomain = p?.sellerDomain ? p.sellerDomain.replace(/^www\./, "") : null;
  const pickRow = pickDomain ? input.overseasCandidates.find((c) => hostOf(c.row.discoveredUrl) === pickDomain || c.row.domain === pickDomain)?.row : undefined;
  const overseasPick: SellerBoardOverseasPick | null =
    p && isPurchaseCostMeasured(p)
      ? {
          sellerDomain: pickDomain,
          isOrigin: pickDomain == null,
          amount: p.amount as number,
          currency: p.currency as string,
          costKrw: p.costKrw as number,
          landedKrw: typeof p.landedKrw === "number" && p.landedKrw > 0 ? p.landedKrw : null,
          stock: pickDomain
            ? stockText(p.sellerSoldOut)
            : p.originStock === "AVAILABLE"
              ? "판매중"
              : p.originStock === "SOLD_OUT"
                ? "품절"
                : "재고 미확인",
          url: pickRow?.discoveredUrl ?? (pickDomain ? null : (input.originUrl ?? null)),
        }
      : null;

  const stockRank = (s: boolean | null | undefined) => (s === false ? 0 : s === true ? 2 : 1);
  const priceOf = (r: GeminiTransientRow) =>
    typeof r.priceKrwDerived === "number" && r.priceKrwDerived > 0 ? r.priceKrwDerived : Number.POSITIVE_INFINITY;
  const seen = new Set<string>();
  const overseasOthers = [...input.overseasCandidates]
    .map((c) => c.row)
    .filter((r) => {
      const host = hostOf(r.discoveredUrl) || r.domain;
      if (pickDomain && (host === pickDomain || r.domain === pickDomain)) return false;
      if (seen.has(host)) return false;
      seen.add(host);
      return true;
    })
    .sort((a, b) => stockRank(a.soldOut) - stockRank(b.soldOut) || priceOf(a) - priceOf(b))
    .slice(0, SELLER_BOARD_OVERSEAS_MAX)
    .map((r) => ({
      label: hostOf(r.discoveredUrl) || r.domain,
      url: r.discoveredUrl,
      priceText:
        typeof r.priceAmount === "number" && r.priceAmount > 0 && r.priceCurrency ? `${r.priceCurrency} ${r.priceAmount}` : null,
      priceKrw: typeof r.priceKrwDerived === "number" && r.priceKrwDerived > 0 ? r.priceKrwDerived : null,
      stock: stockText(r.soldOut),
    }));

  const domestic = [...(input.domesticEvidence ?? [])]
    .filter((d) => typeof d.priceKrw === "number" && d.priceKrw > 0)
    .sort((a, b) => a.priceKrw - b.priceKrw)
    .map((d) => ({
      label: d.sellerLabel || (d.url ? hostOf(d.url) : "판매처"),
      url: d.url,
      priceText: null,
      priceKrw: d.priceKrw,
      stock: null,
    }));

  return { overseasPick, overseasOthers, domestic, domesticLowestKrw: domestic[0]?.priceKrw ?? null };
}
