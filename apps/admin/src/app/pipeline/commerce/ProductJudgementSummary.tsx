import type { JSX } from "react";
import { formatKrw, NET_MARGIN_LABEL, sellerMarginAt } from "@commerce/pricing";
import {
  buildJudgementSummary,
  JUDGEMENT_SUMMARY_HINT,
  JUDGEMENT_SUMMARY_PRICE_LABEL,
  JUDGEMENT_SUMMARY_TITLE,
  buildDecisionCard,
  buildDomesticComparisonView,
  DOMESTIC_SELLER_STATUS_TEXT,
  sellerStockText,
  type JudgementSummaryInput,
} from "./judgement-summary";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-030 — **상품 판단 요약** 블록 (표시 전용)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 이 컴포넌트는 **아무것도 계산하지 않는다.** 줄을 만드는 일은 전부
 *    `buildJudgementSummary`(순수 함수)가 하고, 여기서는 그 결과를 그린다.
 *    그래서 「요약이 말하는 것」을 테스트가 **네트워크·DOM 없이** 단언할 수 있다.
 *
 * 🔴 **상세를 대체하지 않는다.** 아래 분석은 한 줄도 사라지지 않는다 — 이 블록은
 *    결론을 «먼저» 보여 주는 자리일 뿐이고, 근거는 그대로 아래에 있다(CPO §3).
 *
 * 🔴 줄이 하나도 없으면 **렌더하지 않는다** — 빈 요약 상자를 세우지 않는다.
 */
export function ProductJudgementSummary(props: JudgementSummaryInput): JSX.Element | null {
  const rows = buildJudgementSummary(props);
  const card = buildDecisionCard(props);
  const domestic = buildDomesticComparisonView(props.domesticFacts);
  if (rows.length === 0 && card.length === 0) return null;

  /** 🔴 숫자가 아니거나 유한하지 않으면 **금액을 만들지 않는다**(지어내기 0). */
  /** 🔴 WEEK-CLOSE — 필수 도착원가가 미확정이면 «확정» 권장가를 그리지 않는다(CPO 2026-12-21). */
  const unresolved = props.unresolvedArrivalCosts ?? [];
  const price =
    unresolved.length === 0 && typeof props.recommendedPriceKrw === "number" && Number.isFinite(props.recommendedPriceKrw)
      ? props.recommendedPriceKrw
      : null;

  return (
    <section
      data-testid="judgement-summary"
      className="mb-3 rounded-md border border-border bg-surface/60 p-2.5"
    >
      <p className="text-[11px] font-semibold text-text-primary">{JUDGEMENT_SUMMARY_TITLE}</p>
      <p className="mt-0.5 text-[11px] text-text-tertiary">{JUDGEMENT_SUMMARY_HINT}</p>

      {/**
        * ════════════════════════════════════════════════════════════════════
        * 🔵🔵🔵 SELLER-DECISION-UI-1 ⒝ — **헤드라인: 팔지 말지 · 얼마에**(CEO 확인)
        * ════════════════════════════════════════════════════════════════════
        *
        * 🔴🔴 **요약에서 금액을 말하는 «유일한» 자리다.** 아래 rows 에는 금액이 0 이다.
        * 🔴 값은 `recommendedPriceKrw` **그대로** — `MarketPriceComparison` 의
        *    「추천 판매가」와 「적용」 버튼이 쓰는 **같은 변수** 다 ⟹ 두 숫자가 갈라질
        *    구조가 **없다**(WU-141-R3 C-2 의 안전 목적을 그대로 지킨다).
        * 🔴 **없으면 만들지 않는다** — 후보/집계 가격으로 대체하지 않고 자리를 비운다.
        * 🔴 `formatKrw` 를 직접 구현하지 않는다(`@commerce/pricing` owner 재사용 · 사본 0).
        */}
      <div
        data-testid="judgement-summary-headline"
        className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3"
      >
        <span data-testid="judgement-summary-verdict" className="text-sm font-bold text-text-primary">
          {props.verdictLabel ?? "확인 중"}
        </span>
        {price != null && (
          <span className="text-right">
            <span
              data-testid="judgement-summary-recommended-price"
              className="text-lg font-semibold tabular-nums text-text-primary"
            >
              {formatKrw(price)}
            </span>
            <span className="ml-1 text-[11px] text-text-tertiary">{JUDGEMENT_SUMMARY_PRICE_LABEL}</span>
          </span>
        )}
      </div>
      {/**
       * 🔵🔵 MI-CONSISTENCY-02 ② — **이 추천 판매가격 기준** 예상 마진.
       * 🔴 아래 「핵심 판단 이유」의 마진은 «시장 기준 가격» 의 값이다 — 둘을 같은 숫자로 읽지 않게
       *    이 줄은 기준 가격을 함께 적는다. 식은 추천 계산의 `marginPercentAt` 그대로다.
       */}
      {price != null && typeof props.landedCostKrw === "number" && props.landedCostKrw > 0 && (
        <p data-testid="judgement-summary-recommended-margin" className="mt-0.5 text-right text-[11px] text-text-secondary">
          {(() => {
            /** 🔵 MI-MARGIN-01 — 기본 예상 마진은 수수료 차감 후 값이다(수수료율을 알 때). */
            const m = sellerMarginAt(price, props.landedCostKrw, props.expectedFeePercent);
            return `${JUDGEMENT_SUMMARY_PRICE_LABEL} ${formatKrw(price)} 기준 ${m.feeDeducted ? NET_MARGIN_LABEL : "예상 마진"} ${m.percent}%`;
          })()}
        </p>
      )}
      {/**
        * 🔵🔵 MI-SELLER-DECISION-CARD — 셀러 일곱 질문에 답하는 «판매 판단 카드». 값은 `buildDecisionCard`
        *    (서버 값 + 기존 pricing 함수)만 그린다 — 이 컴포넌트는 계산하지 않는다.
        */}
      {card.length > 0 && (
        <dl data-testid="seller-decision-card" className="mt-2 space-y-1 rounded border border-border/70 bg-background p-2">
          {card.map((r) => (
            <div key={r.key} data-testid={`seller-decision-${r.key}`} className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-[11px] font-medium text-text-secondary">{r.label}</dt>
              <dd
                data-tone={r.tone}
                className={`text-right text-[11px] font-medium ${r.tone === "bad" ? "text-red-600" : r.tone === "warn" ? "text-amber-700" : "text-text-primary"}`}
              >
                {r.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {/**
        * 🔵🔵 MI-DOMESTIC-VIEW-01(CPO 2026-12-31) — «국내 동일상품 비교». 확보한 후보 전체와 실제 가격 비교
        *    대상을 가르고, 판매처마다 가격·확인 시점·판매 상태·제외 사유를 보여준다. 🔴 표시 전용(계산 0).
        */}
      {domestic != null && (
        <details data-testid="domestic-comparison" className="mt-2 rounded border border-border/70 bg-background p-2">
          <summary className="cursor-pointer text-[11px] font-medium text-text-primary">
            <span data-testid="domestic-comparison-counts">
              국내 동일상품 비교 — 확보한 후보 {domestic.candidateCount}곳 · 가격 확인 {domestic.pricedCount}곳 · 가격 비교 포함 {domestic.includedCount}곳
              {domestic.unpricedCount > 0 ? ` · 가격 확인 불가 ${domestic.unpricedCount}곳` : ""}
              {domestic.reviewCount > 0 ? ` · 검토 필요 ${domestic.reviewCount}곳` : ""}
            </span>
            <span data-testid="domestic-comparison-lowest" className="ml-1 text-text-secondary">
              {domestic.lowestKrw != null
                ? `· 확인된 국내 최저가 ${formatKrw(domestic.lowestKrw)}`
                : "· 가격 비교에 쓸 국내 가격이 아직 없습니다"}
            </span>
          </summary>
          <ul className="mt-1.5 space-y-1">
            {domestic.rows.map((r, i) => (
              <li key={`${r.status}-${r.name}-${i}`} data-testid="domestic-seller-row" data-status={r.status} className="text-[11px] text-text-secondary">
                <span className="font-medium text-text-primary">
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">{r.name}</a>
                  ) : (
                    r.name
                  )}
                </span>
                {" · "}
                {r.priceKrw != null && r.priceKrw > 0 ? formatKrw(r.priceKrw) : "가격 확인 안 됨"}
                {r.checkedAt ? ` · ${new Date(r.checkedAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} 확인` : ""}
                {r.status !== "ACCESS_BLOCKED" && r.status !== "NO_PRICE" ? ` · ${sellerStockText(r.soldOut)}` : ""}
                {" — "}
                <span className={r.status === "INCLUDED" ? "text-text-primary" : "text-amber-700"}>
                  {DOMESTIC_SELLER_STATUS_TEXT[r.status]}
                  {r.reason && r.status !== "ACCESS_BLOCKED" && r.status !== "NO_PRICE" ? `(${r.reason})` : ""}
                  {r.status === "ACCESS_BLOCKED" || r.status === "NO_PRICE" ? ` — ${r.reason}` : ""}
                </span>
              </li>
            ))}
            {domestic.includedNotListed > 0 && (
              <li className="text-[11px] text-text-tertiary">가격 비교 포함 판매처 {domestic.includedNotListed}곳 더 있음</li>
            )}
          </ul>
        </details>
      )}
      {(props.unreflectedArrivalCosts ?? []).length > 0 && (
        <p data-testid="judgement-summary-unreflected-costs" className="mt-1 text-[11px] text-text-secondary">
          원가에 반영되지 않은 비용: {(props.unreflectedArrivalCosts ?? []).join(" · ")}
        </p>
      )}
      {unresolved.length > 0 && (
        <p data-testid="judgement-summary-unresolved-costs" className="mt-1 text-[11px] text-text-secondary">
          필수 도착원가 미확정: {unresolved.join(" · ")} — 확정 마진·권장가를 계산하지 않습니다
        </p>
      )}
      <dl className="mt-2 space-y-1">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-[11px] text-text-secondary">{row.label}</dt>
            <dd className="text-right text-[11px] font-medium text-text-primary">
              {row.value}
              {/* 🔴 값만으로 오해할 수 있을 때만 서는 한 줄 — 없으면 DOM 에도 없다. */}
              {row.note && (
                <span className="ml-1 font-normal text-text-tertiary">· {row.note}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
