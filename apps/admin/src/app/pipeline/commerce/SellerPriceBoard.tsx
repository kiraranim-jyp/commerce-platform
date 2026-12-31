"use client";

/**
 * 🔵 SELLER-PRICE-BOARD-01(CEO 2026-12-31) — 셀러 2~3단계 «가격 비교» 최소 화면.
 *    판정 · 권장 판매가 · 남는 돈 / 해외 소싱 최저가 추천 + 기타 해외 / 국내 판매가 목록.
 *    🔴 판매가 «적용» 은 커머스 단계(④)에서 한다 — 이 화면에는 버튼을 두지 않는다.
 */
import { formatKrw } from "@commerce/pricing";
import type { SellerPriceBoard as Board, SellerBoardRow } from "./seller-price-board";
import { profitText } from "./judgement-summary";

function RowList({ rows, testId }: { rows: SellerBoardRow[]; testId: string }) {
  return (
    <ul data-testid={testId} className="mt-1 space-y-0.5 text-sm">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium">{r.label}</span>
          {r.priceText && <span className="text-gray-700">{r.priceText}</span>}
          {r.priceKrw != null && <span className="text-gray-700">{r.priceText ? `(${formatKrw(r.priceKrw)})` : formatKrw(r.priceKrw)}</span>}
          {r.stock && <span className={r.stock === "판매중" ? "text-green-700" : r.stock === "품절" ? "text-red-600" : "text-amber-700"}>{r.stock}</span>}
          {r.url && (
            <a href={r.url} target="_blank" rel="noreferrer noopener" className="text-blue-600 underline">
              보기
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

export function SellerPriceBoard({
  board,
  verdictLabel,
  recommendedPriceKrw,
  expectedFeePercent,
}: {
  board: Board;
  verdictLabel: string | null;
  recommendedPriceKrw: number | null;
  expectedFeePercent?: number | null;
}) {
  const pick = board.overseasPick;
  const profit =
    recommendedPriceKrw != null && pick?.landedKrw != null ? profitText(recommendedPriceKrw, pick.landedKrw, expectedFeePercent) : null;
  return (
    <section data-testid="seller-price-board" className="mb-3 rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="text-base font-semibold">📊 가격 비교</h2>
      <p data-testid="seller-price-board-headline" className="mt-1 text-sm">
        <span className="font-semibold">{verdictLabel ?? "확인 중"}</span>
        {recommendedPriceKrw != null && (
          <>
            {" · 권장 판매가 "}
            <span className="font-semibold">{formatKrw(recommendedPriceKrw)}</span>
          </>
        )}
        {profit && <span className={profit.negative ? "text-red-600" : "text-gray-700"}>{` · ${profit.text}`}</span>}
      </p>

      <div className="mt-3">
        <h3 className="text-sm font-semibold">🌎 해외 소싱 최저가 추천</h3>
        {pick ? (
          <p data-testid="seller-price-board-overseas-pick" className="mt-1 text-sm">
            <span className="font-medium">{pick.isOrigin ? "원본 판매처" : pick.sellerDomain}</span>
            {` · ${pick.currency} ${pick.amount} (${formatKrw(pick.costKrw)})`}
            {pick.landedKrw != null && ` · 도착원가 ${formatKrw(pick.landedKrw)}`}
            {" · "}
            <span className={pick.stock === "판매중" ? "text-green-700" : pick.stock === "품절" ? "text-red-600" : "text-amber-700"}>{pick.stock}</span>
            {pick.url && (
              <>
                {" "}
                <a href={pick.url} target="_blank" rel="noreferrer noopener" className="text-blue-600 underline">
                  보기
                </a>
              </>
            )}
          </p>
        ) : (
          <p className="mt-1 text-sm text-gray-500">해외 구매원가를 아직 확인하지 못했습니다.</p>
        )}
        {board.overseasOthers.length > 0 && (
          <details data-testid="seller-price-board-overseas-others" className="mt-1">
            <summary className="cursor-pointer text-sm text-gray-600">기타 해외 판매처 {board.overseasOthers.length}곳</summary>
            <RowList rows={board.overseasOthers} testId="seller-price-board-overseas-list" />
          </details>
        )}
      </div>

      <div className="mt-3">
        <h3 className="text-sm font-semibold">
          🇰🇷 국내 판매가
          {board.domesticLowestKrw != null && (
            <span className="ml-2 font-normal text-gray-700">
              최저 {formatKrw(board.domesticLowestKrw)} · {board.domestic.length}곳
            </span>
          )}
        </h3>
        {board.domestic.length > 0 ? (
          <RowList rows={board.domestic} testId="seller-price-board-domestic-list" />
        ) : (
          <p className="mt-1 text-sm text-gray-500">국내 동일상품 판매가를 찾지 못했습니다.</p>
        )}
      </div>
    </section>
  );
}
