"use client";

/**
 * 🔵 SELLER-PRICE-BOARD-01(CEO 2026-12-31) — 셀러 2~3단계 «가격 비교» 최소 화면.
 * 🔵 SELLER-PRICE-CARDS-01(CEO 2027-01-01) — 「텍스트보다 카드 형태로 딱딱」 ⟹ 카드 셋.
 *    [판매 판단 · 권장 판매가 · 남는 돈] [🌎 해외 소싱 최저가] [🇰🇷 국내 판매가]
 *    🔴 판매가 «적용» 은 커머스 단계(④)에서 한다 — 이 화면에는 버튼을 두지 않는다.
 */
import { formatKrw } from "@commerce/pricing";
import type { SellerPriceBoard as Board, SellerBoardRow, StockText } from "./seller-price-board";
import { profitText } from "./judgement-summary";

function StockBadge({ stock }: { stock: StockText }) {
  const cls =
    stock === "판매중" ? "bg-green-50 text-green-700" : stock === "품절" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700";
  return <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>{stock}</span>;
}

function ViewLink({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className="shrink-0 text-xs text-blue-600 underline">
      보기
    </a>
  );
}

function RowList({ rows, testId }: { rows: SellerBoardRow[]; testId: string }) {
  return (
    <ul data-testid={testId} className="mt-2 divide-y divide-gray-100 text-sm">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="flex items-center justify-between gap-2 py-1">
          <span className="min-w-0 truncate text-gray-700">{r.label}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            {r.priceText && <span className="text-xs text-gray-500">{r.priceText}</span>}
            {r.priceKrw != null && <span className="font-medium">{r.priceText ? `(${formatKrw(r.priceKrw)})` : formatKrw(r.priceKrw)}</span>}
            {r.stock && <StockBadge stock={r.stock} />}
            <ViewLink url={r.url} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function verdictTone(label: string | null): "ok" | "warn" | "bad" | "none" {
  if (!label) return "none";
  if (/비추천|불가|제외/.test(label)) return "bad";
  if (/추천/.test(label) && !/조건/.test(label)) return "ok";
  return "warn";
}
const TONE_CLASS = {
  ok: "bg-green-50 text-green-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
  none: "bg-gray-100 text-gray-600",
} as const;

const CARD = "rounded-lg border border-gray-200 bg-white p-3";
const CARD_TITLE = "text-xs font-medium text-gray-500";

export function SellerPriceBoard({
  board,
  verdictLabel,
  recommendedPriceKrw,
  expectedFeePercent,
  domesticSource = false,
}: {
  board: Board;
  verdictLabel: string | null;
  recommendedPriceKrw: number | null;
  expectedFeePercent?: number | null;
  /** 🔵 DOMESTIC-SOURCE-SHIPPING-01 — 원본이 국내 쇼핑몰(크롤러 판정)이면 「해외 소싱」이라고 말하지 않는다. */
  domesticSource?: boolean;
}) {
  const pick = board.overseasPick;
  const profit =
    recommendedPriceKrw != null && pick?.landedKrw != null ? profitText(recommendedPriceKrw, pick.landedKrw, expectedFeePercent) : null;
  return (
    <section data-testid="seller-price-board" className="mb-3">
      <h2 className="mb-2 text-base font-semibold">📊 가격 비교</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {/* ① 판매 판단 */}
        <div data-testid="seller-price-board-headline" className={CARD}>
          <p className={CARD_TITLE}>판매 판단</p>
          <span
            data-testid="seller-price-board-verdict"
            className={`mt-1 inline-block rounded px-2 py-0.5 text-sm font-semibold ${TONE_CLASS[verdictTone(verdictLabel)]}`}
          >
            {verdictLabel ?? "확인 중"}
          </span>
          <p className="mt-2 text-xs text-gray-500">권장 판매가</p>
          <p className="text-xl font-bold">{recommendedPriceKrw != null ? formatKrw(recommendedPriceKrw) : "—"}</p>
          {profit && <p className={`mt-1 text-sm ${profit.negative ? "text-red-600" : "text-green-700"}`}>{profit.text}</p>}
        </div>

        {/* ② 해외 소싱 최저가 */}
        <div data-testid="seller-price-board-overseas-card" className={CARD}>
          <p className={CARD_TITLE}>{domesticSource ? "🇰🇷 국내 구매처" : "🌎 해외 소싱 최저가 추천"}</p>
          {pick ? (
            <div data-testid="seller-price-board-overseas-pick">
              <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm">
                <span className="truncate font-medium">{pick.isOrigin ? "원본 판매처" : pick.sellerDomain}</span>
                <StockBadge stock={pick.stock} />
                <ViewLink url={pick.url} />
              </p>
              <p className="mt-2 text-xs text-gray-500">도착원가</p>
              <p className="text-xl font-bold">{formatKrw(pick.landedKrw ?? pick.costKrw)}</p>
              <p className="mt-1 text-xs text-gray-500">{`${pick.currency} ${pick.amount} (${formatKrw(pick.costKrw)})${pick.landedKrw != null && pick.landedKrw > pick.costKrw ? ` + 배송 등 ${formatKrw(pick.landedKrw - pick.costKrw)}` : ""}`}</p>
            </div>
          ) : (
            <p className="mt-1 text-sm text-gray-500">{domesticSource ? "구매원가를" : "해외 구매원가를"} 아직 확인하지 못했습니다.</p>
          )}
          {board.overseasOthers.length > 0 && (
            <details data-testid="seller-price-board-overseas-others" className="mt-2 border-t border-gray-100 pt-1">
              <summary className="cursor-pointer text-xs text-gray-600">기타 해외 판매처 {board.overseasOthers.length}곳</summary>
              <RowList rows={board.overseasOthers} testId="seller-price-board-overseas-list" />
            </details>
          )}
        </div>

        {/* ③ 국내 판매가 */}
        <div data-testid="seller-price-board-domestic-card" className={CARD}>
          <p className={CARD_TITLE}>🇰🇷 국내 판매가</p>
          {board.domesticLowestKrw != null ? (
            <>
              <p className="mt-1 text-xs text-gray-500">최저가 · 동일상품 {board.domestic.length}곳</p>
              <p className="text-xl font-bold">{formatKrw(board.domesticLowestKrw)}</p>
              <RowList rows={board.domestic} testId="seller-price-board-domestic-list" />
            </>
          ) : (
            <p className="mt-1 text-sm text-gray-500">국내 동일상품 판매가를 찾지 못했습니다.</p>
          )}
        </div>
      </div>
    </section>
  );
}
