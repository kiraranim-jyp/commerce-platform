"use client";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 KIDS MI SPRINT 7 — 해외 판매처 원가 검토(표시 전용 · 화면 문구에 「소싱」을 쓰지 않는다: WU-058 가드)
 * ════════════════════════════════════════════════════════════════════════════════
 * 입력은 GET `/api/price-history/[id]` 응답의 `sourcingCost` «그대로» 다 — 새로 계산하지 않는다.
 * (분석 POST 직후에도 화면은 GET 을 다시 부르므로 최초 분석과 재조회가 같은 값을 쓴다.)
 * 🔵 SPRINT 16 — 단 POST 응답에 `sourcingCost` 가 있으면 패널이 그것을 우선한다(재고 확인 근거 `stockEvidence` 는
 *    POST 에서만 만들어지고 저장되지 않는다). 재고 근거는 «수집 당시» 값으로만 적는다.
 *
 * 🔴 지키는 것
 *   · 공식 / 참고 / 제외 를 섞지 않는다. 제외 목록에는 참고 후보를 다시 넣지 않는다.
 *   · 사이즈가 없으면 「호환」으로 쓰지 않는다(미확인).
 *   · 금액 없는 비용을 0원으로 쓰지 않는다(「금액 없음」).
 *   · 6항목이 모두 금액을 가질 때만 도착원가를 쓴다. 아니면 부분 비용(상품가+배송비)과 미확인 항목을 쓴다.
 *   · 도착원가가 없으면 최저 소싱처·절감액을 쓰지 않는다.
 *   · 저장된 수집 기록 기준임을 적는다(현재 가격·재고를 다시 확인한 값이 아니다).
 *   · 공식 후보 = 동일상품 판정 «에 더해» 판매·가격·통화·사이즈 조건을 통과한 판매처다(판정 어휘를 바꾸지 않는다).
 */
import {
  COST_LINE_IDS,
  COST_LINE_LABEL,
  type CostLineStatus,
  type SizeCompatibility,
  type SourcingCostResult,
  type SourcingExclusionReason,
  type SourcingOption,
} from "@/app/api/price-history/_lib/overseas-sourcing-cost";

export const COST_STATUS_LABEL: Record<CostLineStatus, string> = {
  ACTUAL: "실제 확인",
  SELLER_PROVIDED: "판매자 입력",
  ESTIMATED: "추정",
  UNKNOWN: "근거 없음",
};

export const SOURCING_REASON_LABEL: Record<SourcingExclusionReason, string> = {
  SELLER_DIFFERENT: "셀러 판단: 다른 상품",
  NOT_OVERSEAS_MARKET: "해외 판매처로 확인되지 않음",
  IDENTITY_NOT_SAME: "동일상품 판정이 아님",
  IDENTITY_BASIS_INSUFFICIENT: "동일상품 근거 부족(품번·상품명·셀러 확인 없음)",
  PRICE_TIER_EXCLUDED: "가격 비교 대상에서 제외된 후보",
  DISQUALIFYING_BLOCKER: "상품 구성·대상 차이로 가격 비교 불가",
  PRICE_UNVERIFIED: "가격 미확인(상세 페이지 확인가 아님)",
  NO_PRICE: "가격 없음",
  CURRENCY_UNCERTAIN: "통화 불확실",
  SOLD_OUT: "품절",
  AVAILABILITY_UNKNOWN: "재고 미확인",
  SIZE_COMPATIBILITY_UNCONFIRMED: "사이즈 호환 미확인",
  NO_EXCHANGE_RATE: "환율 없음",
};

const SIZE_LABEL: Record<SizeCompatibility | "ORIGIN", string> = {
  COMPATIBLE: "원본과 같은 사이즈 표기가 있음",
  NO_OVERLAP_FOUND: "겹치는 표기 없음(표기 체계가 다를 수 있어 불일치로 단정하지 않음)",
  UNKNOWN: "사이즈 미확인",
  ORIGIN: "원본",
};

const BASIS_LABEL: Record<SourcingOption["identityBasis"], string> = {
  CODE: "품번 일치",
  NAME_ONLY: "브랜드+상품명 일치",
  SELLER_CONFIRMED: "셀러 확인",
  ORIGIN: "원본 상품",
};

type StockEvidence = NonNullable<SourcingCostResult["stockEvidence"]>[string];

export const STOCK_STATE_LABEL: Record<StockEvidence["productState"], string> = {
  IN_STOCK: "판매중 확인",
  OUT_OF_STOCK: "품절 확인",
  UNKNOWN: "재고 미확인",
};

export const STOCK_OUTCOME_LABEL: Record<StockEvidence["outcome"], string> = {
  OK: "",
  NOT_SHOPIFY_URL: "Shopify 상품 주소가 아님",
  RATE_LIMITED: "요청 제한(429) — 재시도하지 않음",
  REDIRECTED: "다른 주소로 이동 — 연결하지 않음",
  HTTP_ERROR: "응답 오류",
  NETWORK_ERROR: "연결 실패",
  EMPTY: "빈 응답",
  PARSE_ERROR: "응답 해석 실패",
  HANDLE_MISMATCH: "다른 상품의 응답 — 연결하지 않음",
  NO_VARIANTS: "옵션 정보 없음",
};

const SIZE_LINK_LABEL: Record<StockEvidence["sizes"][number]["link"], string> = {
  MATCHED: "",
  NO_MATCH: "옵션 연결 안 됨",
  MULTIPLE_MATCH: "여러 옵션 일치",
  MULTI_AXIS: "옵션 축이 여러 개",
};

/**
 * 🔴 WEEK-CLOSE(CPO 2026-12-21) — 헤드라인은 «셀러 사이즈» 와 «유효기간» 기준으로 말한다.
 *    상품 단위 판매중이어도 셀러 사이즈 근거가 없으면 「판매중(사이즈 미확인)」 ·
 *    유효기간을 넘은 근거는 「현재 재고 미확인」(마지막 성공 값은 괄호로 남긴다).
 *    정책 필드가 없는(이전 응답) 근거는 예전 문구 그대로다.
 */
export function stockHeadline(ev: StockEvidence): string {
  const product = STOCK_STATE_LABEL[ev.productState];
  if (ev.stale) return `현재 재고 미확인(마지막 확인: ${product})`;
  if (ev.sellerSizeState === "OUT_OF_STOCK") return "셀러 사이즈 품절 확인";
  if (ev.sellerSizeState === "IN_STOCK") return "셀러 사이즈 판매중 확인";
  if (ev.sellerSizeState === "UNCONFIRMED" && ev.productState === "IN_STOCK") return "판매중(사이즈 미확인)";
  return product;
}

/** 🔵 SPRINT 16 — 재고 근거 한 덩어리(상품 단위 · 사이즈별 · 수집 시각 · 출처). «현재 재고» 로 쓰지 않는다. */
function StockEvidenceLine({ ev }: { ev: StockEvidence }) {
  const why = STOCK_OUTCOME_LABEL[ev.outcome];
  return (
    <div
      data-testid="cost-review-stock"
      data-state={ev.productState}
      data-outcome={ev.outcome}
      data-origin={ev.origin}
      className="text-[11px] text-text-secondary"
    >
      <p>
        재고 근거(<span data-testid="cost-review-stock-origin">{ev.origin === "SAVED" ? "이전 분석에서 저장된 근거" : "이번 분석에서 확인"}</span> · 수집 당시{" "}
        {ev.observedAt} · 출처 Shopify 상품 옵션 정보): <span data-testid="cost-review-stock-state">{stockHeadline(ev)}</span>
        {why && <> — {why}</>}
      </p>
      {ev.stale && (
        <p data-testid="cost-review-stock-stale">
          이 근거는 유효기간(3일 · 임시 운영 기준)을 넘었습니다 — 현재 재고는 미확인으로 봅니다.
        </p>
      )}
      {ev.laterFailedAttempt && (
        <p data-testid="cost-review-stock-later-failure">
          이후 확인 시도({ev.laterFailedAttempt.observedAt})는 실패했습니다
          {STOCK_OUTCOME_LABEL[ev.laterFailedAttempt.outcome] && <> — {STOCK_OUTCOME_LABEL[ev.laterFailedAttempt.outcome]}</>} · 위 근거는 그보다 이전 값입니다.
        </p>
      )}
      {ev.sizes.length > 0 && (
        <p data-testid="cost-review-stock-sizes">
          사이즈별:{" "}
          {ev.sizes.map((z, i) => (
            <span key={z.size} data-testid="cost-review-stock-size" data-state={z.state} data-link={z.link}>
              {i > 0 && " · "}
              {z.size} {STOCK_STATE_LABEL[z.state]}
              {SIZE_LINK_LABEL[z.link] && `(${SIZE_LINK_LABEL[z.link]})`}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

const won = (n: number) => `₩${Math.round(n).toLocaleString("ko-KR")}`;

function sizeText(sizes: readonly string[] | null): string {
  return sizes && sizes.length > 0 ? sizes.join(" · ") : "미확인";
}

function SourcingOptionCard({ o, originSizes, reason, stock }: { o: SourcingOption; originSizes: readonly string[] | null; reason?: SourcingExclusionReason; stock?: StockEvidence }) {
  const unknownLabels = o.unknownCostLines.map((id) => COST_LINE_LABEL[id]);
  return (
    <li data-testid="cost-review-option" data-source={o.source} className="rounded-md border border-border p-2">
      <p className="font-medium">
        <a href={o.url} target="_blank" rel="noreferrer" className="underline">
          {o.domain}
        </a>{" "}
        · 표시가 {o.currency} {o.amount}
      </p>
      {reason && <p data-testid="cost-review-reference-reason" className="text-[11px] text-text-secondary">참고 사유: {SOURCING_REASON_LABEL[reason]}</p>}
      <p className="text-[11px] text-text-secondary">
        동일상품 근거: {BASIS_LABEL[o.identityBasis]} · 재고: {o.availabilityConfirmed ? "판매중 확인" : "확인 안 됨"}
      </p>
      {stock && <StockEvidenceLine ev={stock} />}
      <p data-testid="cost-review-size" className="text-[11px] text-text-secondary">
        사이즈 — 원본 {sizeText(originSizes)} / 이 판매처 {o.source === "ORIGIN" ? "(원본)" : sizeText(o.sizes)} ·{" "}
        <span data-testid="cost-review-size-verdict">{SIZE_LABEL[o.sizeCompatibility]}</span>
      </p>
      <table className="mt-1 w-full text-[11px]" data-testid="cost-review-cost-lines">
        <tbody>
          {COST_LINE_IDS.map((id) => {
            const l = o.costLines[id];
            const unknown = l.status === "UNKNOWN" || l.amountKrw == null;
            return (
              <tr key={id} data-testid="cost-review-cost-line" data-line={id} data-status={l.status}>
                <td className="pr-2">{COST_LINE_LABEL[id]}</td>
                <td className="pr-2">{unknown ? "금액 없음" : won(l.amountKrw as number)}</td>
                <td className="pr-2">{COST_STATUS_LABEL[l.status]}</td>
                <td className="text-text-tertiary">{l.basis}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {o.estimatedLandedCostKrw != null ? (
        <p data-testid="cost-review-landed" className="mt-1 text-[11px]">
          도착원가 {won(o.estimatedLandedCostKrw)} ({o.landedCostStatus === "ACTUAL" ? "실제 확인" : "추정 포함"})
        </p>
      ) : (
        <p data-testid="cost-review-landed-missing" className="mt-1 text-[11px]">
          도착원가 미산출 — 확인 안 된 항목: {unknownLabels.join(" · ")}
          {o.productPlusShippingKrw != null && <> · 부분 비용(상품가+배송비만) {won(o.productPlusShippingKrw)}</>}
        </p>
      )}
    </li>
  );
}

export function OverseasCostReviewView({ review: sourcing }: { review: SourcingCostResult | null | undefined }) {
  if (!sourcing) return null;
  const referenceUrls = new Set(sourcing.referenceOptions.map((o) => o.url));
  const reasonByUrl = new Map(sourcing.excluded.map((x) => [x.url, x.reason]));
  const excludedOnly = sourcing.excluded.filter((x) => !referenceUrls.has(x.url));
  const official = sourcing.origin ? [sourcing.origin, ...sourcing.options] : sourcing.options;
  const landed = sourcing.lowestLandedCost;
  return (
    <details data-testid="cost-review-result" className="rounded-md border border-border p-2">
      <summary className="cursor-pointer font-medium">🧾 해외 판매처 원가 검토</summary>
      <p data-testid="cost-review-scope" className="mt-1 text-[11px] text-text-tertiary">
        {/* 🔵 E-1·E-3 후속 — 이번 분석에서 재고를 확인한 후보가 있으면 머리 문구가 그 사실과 모순되지 않게 한다.
            가격은 여전히 수집 기록 값이고, 재고 시점은 후보 줄이 따로 말한다. */}
        {Object.values(sourcing.stockEvidence ?? {}).some((ev) => ev?.origin === "THIS_ANALYSIS")
          ? `가격은 저장된 수집 기록 기준(${sourcing.observedAt})이고 현재 가격을 다시 확인한 값이 아닙니다. 재고는 후보마다 확인 시점을 따로 적습니다. 공식 후보는 동일상품 판정에 더해 `
          : `저장된 수집 기록 기준(${sourcing.observedAt}) · 현재 가격·재고를 다시 확인한 값이 아닙니다. 공식 후보는 동일상품 판정에 더해 `}
        판매중·확인가·현지 통화·사이즈 호환을 모두 통과한 판매처입니다.
      </p>
      <p data-testid="cost-review-conclusion" className="mt-1">
        {landed
          ? `도착원가(6항목 모두 금액 있음) 기준 가장 낮은 곳: ${landed.domain} ${won(landed.estimatedLandedCostKrw as number)}` +
            (sourcing.savingKrwVsOrigin && sourcing.savingKrwVsOrigin > 0 ? ` · 원본 대비 ${won(sourcing.savingKrwVsOrigin)} 낮음` : "")
          : "도착원가를 계산할 수 없어 판매처 비교를 확정할 수 없습니다 — 아래 각 후보의 확인 안 된 비용 항목을 보세요."}
      </p>

      <h4 className="mt-2 text-[11px] font-semibold">공식 후보 {official.length}곳</h4>
      <ul data-testid="cost-review-official" className="space-y-1">
        {official.map((o) => (
          <SourcingOptionCard key={o.url} o={o} originSizes={sourcing.originSizes} stock={sourcing.stockEvidence?.[o.url]} />
        ))}
      </ul>

      <h4 className="mt-2 text-[11px] font-semibold">참고 후보 {sourcing.referenceOptions.length}곳 (공식 비교에서 제외)</h4>
      <ul data-testid="cost-review-reference" className="space-y-1">
        {sourcing.referenceOptions.map((o) => (
          <SourcingOptionCard key={o.url} o={o} originSizes={sourcing.originSizes} reason={reasonByUrl.get(o.url)} stock={sourcing.stockEvidence?.[o.url]} />
        ))}
      </ul>

      <h4 className="mt-2 text-[11px] font-semibold">제외 후보 {excludedOnly.length}곳</h4>
      <ul data-testid="cost-review-excluded" className="space-y-0.5 text-[11px]">
        {excludedOnly.map((x) => (
          <li key={x.url} data-testid="cost-review-excluded-row" data-reason={x.reason}>
            {x.domain} — {SOURCING_REASON_LABEL[x.reason]}
            {sourcing.stockEvidence?.[x.url] && <StockEvidenceLine ev={sourcing.stockEvidence[x.url]!} />}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** 🔵 화면 쪽 이름(WU-058 가드: Workspace 에 `sourcing` 단어를 들이지 않는다). 값은 서버의 `sourcingCost` 그대로다. */
export type OverseasCostReview = SourcingCostResult;
