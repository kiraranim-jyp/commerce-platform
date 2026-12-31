import type { MarketEvidenceSummary } from "./market-evidence";
import { formatKrw, platformFeeKrwAt, sellerMarginAt } from "@commerce/pricing";
import { COST_UNRESOLVED_TEXT, type CostUnresolvedReason } from "./cost-basis";
/** 🔴 WU-141-R3 — `priceText`/`priceConfidenceText` 는 **더 이상 쓰지 않는다**(가격 owner 분리). */
import { verdictDisplay, type GeminiTransientRow } from "./GeminiTransientCandidates";
import { isDomesticObservationFresh } from "../../api/price-history/_lib/domestic-price-freshness";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-030 — **상품 판단 요약**: 이미 계산된 결과를 «한 곳» 으로 모은다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **새 판정값을 계산하지 않는다.** 이 파일은 숫자를 만들지도, 등급을 매기지도,
 *    통화를 환산하지도 않는다. 하는 일은 **이미 다른 owner 가 낸 문자열을 고르는 것**
 *    뿐이다:
 * ```
 * 판매 판단   FINAL_VERDICT_COPY[...]            (seller-decision owner)
 * 시장 요약   MarketEvidenceSummary.figure/scope (market-evidence owner)
 * 등급 이름   MarketEvidenceTierCount.label      (match-display owner)
 * 일시 후보   verdictDisplay / priceText / priceConfidenceText (WU-028 owner)
 * ```
 * 🔴 그래서 요약과 상세가 **절대 갈라질 수 없다** — 같은 값을 두 번 계산하지 않기 때문이다.
 *
 * ── 🔴 왜 이 블록이 생겼나 (CPO 2026-10-16) ─────────────────────────────────
 * 결론(①팔아도 되는가 ②동일상품인가 ③어디가 얼마인가)이 **상단에 있기는 했지만
 * 서로 떨어져 있어서**, 셀러가 화면을 읽어 내려가며 스스로 조합해야 했다.
 * 🟢 데이터는 그대로 두고 **읽는 순서만** 하나로 모은다.
 *
 * 🔴 **모르는 것은 줄을 만들지 않는다.** 빈 값을 「-」나 「0원」으로 채우지 않는다 —
 *    그것이 이 저장소가 반복해서 막아 온 「화면이 아는 척하는」 사고다.
 */

export interface JudgementSummaryRow {
  /** 왼쪽 라벨. 셀러가 묻는 질문의 이름이다. */
  label: string;
  /** 오른쪽 값. **다른 owner 가 만든 문자열을 그대로** 옮긴다. */
  value: string;
  /** 값만으로 오해할 수 있을 때만 붙는 한 줄. 없으면 null. */
  note?: string | null;
}

export interface TransientGroup {
  /** 「직접 입력」 / 「웹 검색」 — 출처를 요약에서도 잃지 않는다. */
  sourceLabel: string;
  rows: GeminiTransientRow[];
}

export interface JudgementSummaryInput {
  /** 이미 확정된 판매 판단 문구. 없으면 아직 판단 전이다. */
  verdictLabel: string | null;
  /**
   * 🔴 WEEK-CLOSE(CPO 2026-12-21) — 미확정 필수 도착원가 «이름» 들(서버 `arrivalCostGate.items`).
   *    비어 있지 않으면 요약은 확정 권장가를 그리지 않고 이 항목을 그대로 말한다.
   */
  unresolvedArrivalCosts?: string[];
  /**
   * 🔴 WEEK-CLOSE 2차 — 판정을 막지 않지만 원가에 «반영되지 않은» 비용(「이름(이유)」).
   *    권장가·마진은 그대로 보이고, 이 목록이 그 숫자가 «어디까지의» 원가인지 말한다.
   */
  unreflectedArrivalCosts?: string[];
  /** 🔵 MI-CONSISTENCY-02 ② — 서버 도착원가(`cost.landedCostKrw`). 추천 판매가격 «기준» 마진에만 쓴다. */
  landedCostKrw?: number | null;
  /**
   * 🔵 MI-UI-CONSISTENCY-02 — 「해외에서 얼마에 살 수 있나 · 실제 구매 가능한가」(서버 값 그대로 · 계산 0).
   *    원가(`currentPrice.costInput`·`costPriceKrw`) · 도착원가(`cost.landedCostKrw`) ·
   *    미확정 사유(`costUnresolvedReason`) · 원본 재고(`currentPrice.originStock`).
   */
  purchase?: PurchaseFacts | null;
  /** 🔵 MI-SELLER-DECISION-CARD — 국내 동일상품 비교 사실(서버 집계 그대로 · 계산 0). */
  domesticFacts?: DomesticFacts | null;
  /** 🔵 MI-SELLER-DECISION-CARD — 최종 판정 코드(`sellerDecision.finalVerdict`). */
  verdictCode?: "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED" | null;
  /** 🔵 MI-MARGIN-01 — 서버 예상 수수료율(`cost.feePercent`). 있으면 마진은 수수료 차감 후 값이다. */
  expectedFeePercent?: number | null;
  /** 국내/해외 시장 요약 — `market-evidence.ts` 가 낸 **그 객체** 다. */
  domestic: MarketEvidenceSummary | null;
  overseas: MarketEvidenceSummary | null;
  /** 저장되지 않는 일시 후보(웹 검색 · 직접 입력). 비어 있으면 줄이 생기지 않는다. */
  transient?: TransientGroup[];
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 SELLER-DECISION-UI-1 ⒝ — **요약이 말하는 «유일한» 금액**(CPO 확정 2026-11-08)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **owner 가 정정됐다 — 이 사실을 먼저 적는다.**
   * ```
   * 1차 승인  recommendation.recommendedPrice   🔴 **틀렸다**(실측으로 반증)
   * 정정 확정  **recommendedPriceKrw**  = `CommerceWorkspace` 의 `resolveListingPrice(...)`
   *           결과이고 `MarketPriceComparison` 이 받는 **바로 그 변수** 다
   * ```
   * 🔴 왜 중요한가 — 화면의 「추천 판매가」(`market-recommended-price-amount`)가 찍는 값
   *    **그리고** 「적용」 버튼이 `updateSalePriceKrw` 에 넣는 값이 **둘 다 그 변수** 다.
   *    🔴 `recommendation.recommendedPrice` 는 **별도 prop**(`marketPriceKrw`)으로 흐르고
   *       「추천 판매가」로 **표시되지 않는다** ⟹ 그것을 쓰면 요약이 판매 가격 설정과
   *       **다른 숫자** 를 말한다 = WU-141-R3 C-2 가 막으려던 **바로 그 실패** 다.
   * 🟢 그래서 Workspace 는 **같은 변수를 그대로** 넘긴다 — 동일성이 «구조적» 이다(재계산 0).
   * 🔴 **없으면 금액을 만들지 않는다** — 후보/집계 가격으로 **대체하지 않는다**(C-2-c).
   */
  recommendedPriceKrw?: number | null;
  /**
   * 🔵 SELLER-DECISION-UI-1 ⒝ — 「핵심 판단 이유」 한 줄. **기존 MI 산출을 그대로 옮긴다**
   *    (`sellerDecision.reasons[0]`). 🔴 새 문장을 만들지 않는다.
   * 🔴 그 문장에 **금액이 섞여 있으면 쓰지 않는다** — 요약의 금액은 추천 판매가격 하나뿐이다.
   */
  decisionReason?: string | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-SELLER-RESULT-UX-REFINE-1 C — **「가격 계산 기준」이 요약으로 올라온다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 전까지 그 설명은 ③ 수익성 카드 맨 아래의 **접힘**(「ⓘ 가격 계산 기준」)이었고
   *    **수식과 긴 설명** 을 폈다 ⟹ 셀러는 권장가가 «무엇으로» 만들어졌는지 보려면
   *    화면 아래로 내려가 접힘을 열어야 했다.
   * 🟢 CPO C — **상품 판단 요약으로 옮기고 «핵심만»** 적는다(수식·긴 설명 **0**).
   * 🔴🔴 **적용하지 않은 기준을 적용한 것처럼 적지 않는다**(CPO 명시) ⟹ 이 칸은
   *    «사실» 만 받는다. 모르면 `undefined` 이고 **그 줄은 서지 않는다**.
   * 🔴 숫자를 넣지 않는다 — 넣는 순간 그 값은 `computePriceBreakdown` 산출의 **사본** 이다.
   */
  priceBasisApplied?: {
    /** 원가(원본가 × 환율)가 실제로 계산에 들어갔다. */
    cost?: boolean;
    /** 목표 마진이 적용됐다. */
    margin?: boolean;
    /** 판매 수수료가 적용됐다. */
    fee?: boolean;
    /** 🔴 국내 시장가격을 **참고** 했다 — 「반영」이 아니다(A 권장가는 시장을 쓰지 않는다). */
    domesticMarketReference?: boolean;
  } | null;
  /**
   * 🔴🔴 MI-SELLER-MARKET-COMPARISON-A — **여기에 `marketKrwComparison` 을 넣지 않는다.**
   *    1차에 이 칸을 추가했다가 **되돌렸다.** 위 WU-141-R3(CPO §2-A)이 이 블록에서
   *    가격 숫자를 **직접 제거** 했기 때문이다 — 이 카드는 패널의 첫 자식이라
   *    「가장 먼저 읽히는데 가장 약한 근거」가 되는 자리였다.
   * 🟢 국내↔해외 비교는 **가격 owner 인 「📊 시장 판매 판단」** 이 말한다.
   */
}

/**
 * 🔴🔴 **요약에서 금액을 가려내는 단 하나의 술어.** `wu-141-r3 C-2-a` 가 쓰던 그 정규식이고,
 *    여기서 **같은 식** 을 쓰는 이유는 계약과 구현이 서로 다른 기준을 갖지 않게 하기 위해서다.
 * 🔴 추천 판매가격은 이 검사를 **통과하지 않는다** — 그 값은 rows 가 아니라 **헤드라인** 이
 *    들고 있고, rows 에는 금액이 **한 글자도** 들어가지 않는다.
 */
export const containsMoney = (text: string): boolean =>
  /\d{1,3},\d{3}|₩|KRW|GBP|EUR|USD|€|\$|£/.test(text);

/** 🔴 값이 없으면 **줄 자체를 만들지 않는다**(아래 builder 가 null 을 걸러낸다). */
type MaybeRow = JudgementSummaryRow | null;

const row = (label: string, value: string | null, note?: string | null): MaybeRow =>
  value ? { label, value, note: note ?? null } : null;

/**
 * 🔴🔴 WU-141-R3 — **`firstPricedRow` 를 제거했다.** 이 함수가 요약 카드의 독자적인
 *    가격 폴백(일시 후보의 가격을 「비교 가격」으로 올리던 경로)의 입력이었다 ⟹
 *    남겨 두면 다음 사람이 그 폴백을 **되살릴 자리** 가 된다(C-2 위반 경로를 비워 둔다).
 * 🟢 가격은 「📊 시장 판매 판단」(`mi-same-candidates`)이 단독으로 계산한다.
 */

/** 🔴 판정이 붙은 첫 후보 — 등급을 **새로 매기지 않는다**(owner 의 라벨을 그대로 쓴다). */
function firstVerdictRow(groups: TransientGroup[]): GeminiTransientRow | null {
  for (const group of groups) {
    for (const candidate of group.rows) {
      if (verdictDisplay(candidate)) return candidate;
    }
  }
  return null;
}

export const JUDGEMENT_SUMMARY_TITLE = "상품 판단 요약";
/** 🔴 CPO 가 지정한 성질 — 요약은 **결론만** 말하고 근거는 아래 상세가 그대로 갖는다. */
export const JUDGEMENT_SUMMARY_HINT = "아래 상세 분석의 결론만 모았습니다 — 근거는 그대로 아래에 있습니다.";
/**
 * 🔵 SELLER-DECISION-UI-1 ⒝ — 헤드라인 금액의 라벨.
 * 🔴 「시장 평균가」·「적정가」 같은 말을 쓰지 않는다 — 이 값은 **판매 가격 설정과 같은**
 *    추천 판매가격이고, 다른 이름을 붙이면 셀러가 **다른 숫자** 로 읽는다.
 */
export const JUDGEMENT_SUMMARY_PRICE_LABEL = "추천 판매가격";

/**
 * 네 가지 질문에 **한 덩어리로** 답한다:
 *   ① 팔아도 되는가  ② 동일상품인가  ③ 어디가 얼마인가  ④ 주의할 것은 무엇인가
 */
/**
 * 🔵 C — **적용된 것만** 문장이 된다. 순서는 계산 순서(원가 → 마진 → 수수료 → 시장).
 * 🔴 새 계산 **0** — 호출부가 이미 알고 있는 사실을 «옮기기만» 한다.
 */
export function priceBasisLines(applied: JudgementSummaryInput["priceBasisApplied"]): string[] {
  if (!applied) return [];
  const out: string[] = [];
  if (applied.cost) out.push("원가와 환율 반영");
  if (applied.margin) out.push("목표 마진 반영");
  if (applied.fee) out.push("판매 수수료 반영");
  /** 🔴 「참고」다 — A 권장가는 시장가를 **쓰지 않는다**(그 둘을 같은 말로 적지 않는다). */
  if (applied.domesticMarketReference) out.push("국내 시장가격 참고");
  return out;
}

export interface PurchaseFacts {
  amount: number | null;
  currency: string | null;
  /** 서버 `costInput.exchangeRate` — 원가 환산에 쓴 그 환율(없으면 null). */
  exchangeRate?: number | null;
  costKrw: number | null;
  landedKrw: number | null;
  unresolvedReason: CostUnresolvedReason | null;
  originStock: "AVAILABLE" | "SOLD_OUT" | "UNCONFIRMED" | null;
  /** 🔵 MI-SIMPLE-SAME-01 — 원가를 가져온 해외 동일 판매처(원본이면 null · 없으면 undefined). */
  sellerDomain?: string | null;
  /** 🔵 MI-SIMPLE-SAME-02 — 원가 판매처 재고(false 판매중 · null 미확인). */
  sellerSoldOut?: boolean | null;
}

export const ORIGIN_STOCK_TEXT: Record<NonNullable<PurchaseFacts["originStock"]>, string> = {
  AVAILABLE: "원본 재고 판매중 확인",
  SOLD_OUT: "원본 품절",
  UNCONFIRMED: "원본 재고 확인 안 됨",
};

/**
 * 🔵 MI-UI-CONSISTENCY-02 — 첫 화면의 «구매» 한 줄. 판정이 쓴 원가를 그대로 말한다.
 *    🔴 원가가 미확정이면 금액을 만들지 않고 사유를 말한다(과거 가격을 현재 원가처럼 쓰지 않는다).
 */
export function purchaseLine(p: PurchaseFacts | null | undefined): string | null {
  if (!p) return null;
  const stock = p.originStock ? ORIGIN_STOCK_TEXT[p.originStock] : null;
  if (p.unresolvedReason) {
    const head = `해외 구매원가 미확정 — ${COST_UNRESOLVED_TEXT[p.unresolvedReason]}`;
    return p.unresolvedReason === "SOURCE_SOLD_OUT" || !stock ? head : `${head} · ${stock}`;
  }
  /**
   * 🔴 금액은 서버가 «실측 원가 입력»(`costInput` — 금액·통화)을 냈을 때만 말한다. 그 밖의 원가
   *    (스냅샷 저장가 등)는 금액을 만들지 않고 재고만 말한다.
   */
  const hasMeasured =
    typeof p.amount === "number" && Number.isFinite(p.amount) && p.amount > 0 && Boolean(p.currency) &&
    typeof p.costKrw === "number" && Number.isFinite(p.costKrw) && p.costKrw > 0;
  if (!hasMeasured) return stock;
  const original = p.currency === "KRW" ? formatKrw(p.costKrw!) : `${p.currency} ${p.amount} (${formatKrw(p.costKrw!)})`;
  const parts = [`해외 구매원가 ${original}`];
  if (typeof p.landedKrw === "number" && Number.isFinite(p.landedKrw) && p.landedKrw > 0) {
    parts.push(`도착원가 ${formatKrw(p.landedKrw)}`);
  }
  if (stock) parts.push(stock);
  return parts.join(" · ");
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 MI-SELLER-DECISION-CARD(CPO 2026-12-31) — 첫 화면 «판매 판단 카드»
 * ════════════════════════════════════════════════════════════════════════════
 * 셀러의 일곱 질문(국내 동일상품? 국내 가격? 해외 구매원가? 구매 가능? 남는 돈? 결정 가능? 부족한 것?)에
 * 한 카드로 답한다. 🔴 숫자는 전부 서버 값이거나 기존 pricing 함수(`sellerMarginAt`·`platformFeeKrwAt`)다
 * — 새 계산식 0. 🔴 원가가 미확정이면 금액을 만들지 않는다.
 */
export interface DomesticFacts {
  /** 국내 가격 집계에 실제로 들어간 판매처 수(`domesticCompetition.sellerCount`). */
  includedCount: number;
  lowestKrw: number | null;
  basis: "EXACT" | "COMPARISON" | "NONE";
  /** 동일상품 등급 후보인데 가격 집계에서 빠진 판매처(서버 `domesticSameExcluded`). */
  excluded: DomesticSellerFact[];
  /**
   * 🔵 MI-DOMESTIC-STATE-01(CPO 2026-12-31) — 동일상품 링크는 있는데 가격이 없는 판매처(서버 `domesticSameWithoutPrice`).
   *    ACCESS_BLOCKED = 판매처 접근 제한(보안 확인 페이지) · NO_PRICE = 가격 정보 없음.
   */
  withoutPrice?: { domain: string; state: "ACCESS_BLOCKED" | "NO_PRICE"; url?: string | null }[];
  /** 🔵 MI-DOMESTIC-VIEW-01 — 가격 비교에 «포함된» 판매처(서버 `domesticCompetition.sampleListings` 그대로 · 최대 5). */
  included?: { mallName: string | null; priceKrw: number | null; productUrl: string | null; checkedAt: string | null; soldOut?: boolean | null }[];
}

/** 🔵 MI-DOMESTIC-VIEW-01 — 서버 `domesticSameExcluded` 한 줄(사유를 고른 그 관측의 값 · 없으면 null). */
export interface DomesticSellerFact {
  domain: string;
  reason: string;
  url?: string | null;
  priceKrw?: number | null;
  checkedAt?: string | null;
  soldOut?: boolean | null;
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 MI-DOMESTIC-VIEW-01(CPO 2026-12-31) — «국내 동일상품 비교» 판매처별 보기
 * ════════════════════════════════════════════════════════════════════════════
 * 확보한 후보 전체와 실제 가격 비교 대상을 가른다. 🔴 서버가 이미 낸 세 목록(포함 · 제외 · 가격 없음)을
 * «분류만» 한다 — 집계·판정·적격성 계산 0, 값 추정 0(없는 칸은 「확인 안 됨」).
 */
export type DomesticSellerStatus = "INCLUDED" | "STALE" | "ACCESS_BLOCKED" | "NO_PRICE" | "REVIEW" | "POLICY_EXCLUDED";
/**
 * 🔵 MI-DOMESTIC-VIEW-02(CPO 2026-12-31) — 표시 우선순위: 유효기간 초과 → 접근 제한 → 가격 확인 실패 → 동일상품 검토 필요.
 *    여러 사유가 함께 있으면 하나만 남기지 않고 이 순서로 «함께» 적는다. 🔴 표시 전용(집계·적격성 변경 0).
 */
export const DOMESTIC_SELLER_STATUS_TEXT: Record<DomesticSellerStatus, string> = {
  INCLUDED: "가격 비교 포함",
  STALE: "과거 확인 가격 · 현재 가격 확인 필요",
  ACCESS_BLOCKED: "판매처 접근 제한",
  NO_PRICE: "가격 확인 실패",
  REVIEW: "동일상품 검토 필요",
  POLICY_EXCLUDED: "정책상 가격 비교 제외",
};
const STATUS_ORDER: DomesticSellerStatus[] = ["STALE", "ACCESS_BLOCKED", "NO_PRICE", "REVIEW", "POLICY_EXCLUDED"];
export interface DomesticSellerRow {
  name: string;
  url: string | null;
  priceKrw: number | null;
  checkedAt: string | null;
  soldOut: boolean | null;
  /** 가장 앞선 상태(우선순위 1개). */
  status: DomesticSellerStatus;
  /** 해당하는 상태 전부(우선순위 순). */
  statuses: DomesticSellerStatus[];
  /** 셀러 문장 — 상태마다 하나(괄호 안은 서버 사유). */
  labels: string[];
}
export interface DomesticComparisonView {
  /** 확보한 후보 판매처 수(포함 + 제외 + 가격 없음). */
  candidateCount: number;
  /** 현재(30일 이내) 가격이 확인된 판매처 수. */
  pricedCount: number;
  /** 30일을 넘긴 과거 확인 가격만 있는 판매처 수. */
  stalePriceCount: number;
  /** 실제 가격 비교에 들어간 판매처 수(서버 sellerCount). */
  includedCount: number;
  /** 가격을 확인하지 못한 판매처 수. */
  unpricedCount: number;
  /** 동일상품 확인이 더 필요한 판매처 수. */
  reviewCount: number;
  lowestKrw: number | null;
  rows: DomesticSellerRow[];
  /** 포함 판매처 중 목록에 싣지 못한 수(서버 표본이 최대 5). */
  includedNotListed: number;
}

function excludedStatuses(x: DomesticSellerFact, now: number): DomesticSellerStatus[] {
  const set = new Set<DomesticSellerStatus>();
  const priced = typeof x.priceKrw === "number" && x.priceKrw > 0;
  /** 🔴 30일 기준은 운영 정책 owner(`isDomesticObservationFresh`) 그대로 — 사본 0. */
  if (x.reason === "STALE_OVER_30_DAYS" || (priced && x.checkedAt != null && !isDomesticObservationFresh(x.checkedAt, now))) set.add("STALE");
  if (!priced) set.add("NO_PRICE");
  if (x.reason === "NOT_SAME_VERDICT" || x.reason.startsWith("BASIS_")) set.add("REVIEW");
  else if (x.reason !== "STALE_OVER_30_DAYS") set.add("POLICY_EXCLUDED");
  return STATUS_ORDER.filter((s) => set.has(s));
}

function statusLabel(s: DomesticSellerStatus, reason: string | null): string {
  const base = DOMESTIC_SELLER_STATUS_TEXT[s];
  return (s === "REVIEW" || s === "POLICY_EXCLUDED") && reason ? `${base}(${exclusionShortText(reason)})` : base;
}

export function buildDomesticComparisonView(d: DomesticFacts | null | undefined, now: number = Date.now()): DomesticComparisonView | null {
  if (!d) return null;
  const included = d.included ?? [];
  const excluded = d.excluded ?? [];
  const without = d.withoutPrice ?? [];
  if (d.includedCount === 0 && excluded.length === 0 && without.length === 0) return null;
  const rows: DomesticSellerRow[] = [
    ...included.map((l) => ({
      name: l.mallName ?? "판매처",
      url: l.productUrl ?? null,
      priceKrw: l.priceKrw ?? null,
      checkedAt: l.checkedAt ?? null,
      soldOut: l.soldOut ?? null,
      status: "INCLUDED" as const,
      statuses: ["INCLUDED" as const],
      labels: [DOMESTIC_SELLER_STATUS_TEXT.INCLUDED],
    })),
    ...excluded.map((x) => {
      const st = excludedStatuses(x, now);
      return {
        name: x.domain,
        url: x.url ?? null,
        priceKrw: x.priceKrw ?? null,
        checkedAt: x.checkedAt ?? null,
        soldOut: x.soldOut ?? null,
        status: st[0]!,
        statuses: st,
        labels: st.map((s) => statusLabel(s, x.reason)),
      };
    }),
    ...without.map((x) => ({
      name: x.domain,
      url: x.url ?? null,
      priceKrw: null,
      checkedAt: null,
      soldOut: null,
      status: x.state,
      statuses: [x.state],
      labels: [DOMESTIC_SELLER_STATUS_TEXT[x.state]],
    })),
  ];
  const excludedRows = rows.filter((r) => r.status !== "INCLUDED" && excluded.some((x) => x.domain === r.name));
  const stalePriceCount = excludedRows.filter((r) => r.statuses.includes("STALE") && r.priceKrw != null && r.priceKrw > 0).length;
  const freshPricedExcluded = excludedRows.filter((r) => !r.statuses.includes("STALE") && !r.statuses.includes("NO_PRICE")).length;
  return {
    candidateCount: d.includedCount + excluded.length + without.length,
    pricedCount: d.includedCount + freshPricedExcluded,
    stalePriceCount,
    includedCount: d.includedCount,
    unpricedCount: without.length + excludedRows.filter((r) => r.statuses.includes("NO_PRICE")).length,
    reviewCount: excludedRows.filter((r) => r.statuses.includes("REVIEW")).length,
    lowestKrw: d.includedCount > 0 ? d.lowestKrw : null,
    rows,
    includedNotListed: Math.max(0, d.includedCount - included.length),
  };
}

/** 🔵 MI-DOMESTIC-VIEW-01 — 판매 상태 문장(추정 0). */
export function sellerStockText(soldOut: boolean | null): string {
  return soldOut === true ? "품절" : soldOut === false ? "판매중" : "판매 상태 확인 안 됨";
}

/** 🔵 MI-DOMESTIC-STATE-01 — CPO 표의 문장 그대로(동일상품은 «확인» 됐고 가격만 없다). */
export const DOMESTIC_SAME_ACCESS_BLOCKED_TEXT = "국내 동일상품 확인 · 판매처 접근 제한으로 가격 확인 불가";
export const DOMESTIC_SAME_NO_PRICE_TEXT = "국내 동일상품 확인 · 가격 정보 없음";

export type PurchaseState = "AVAILABLE" | "SOLD_OUT" | "UNKNOWN" | "STALE";
export const PURCHASE_STATE_TEXT: Record<PurchaseState, string> = {
  AVAILABLE: "구매 가능 — 원본 판매처 판매중 확인",
  SOLD_OUT: "구매 불가 — 원본 판매처 품절",
  /** 🔵 CPO 결정 ②(2026-12-31) — UNKNOWN 은 추정하지 않고 이 문장 그대로 말한다. */
  UNKNOWN: "해외 구매 가능 여부 확인 안 됨",
  STALE: "해외 구매 가능 여부 확인 안 됨 — 원본 확인이 30일을 넘었습니다",
};

/** 서버 원가 미확정 사유와 같은 우선순위(품절 > 30일 초과)로 재고 상태를 가른다. */
export function purchaseState(p: PurchaseFacts | null | undefined): PurchaseState | null {
  if (!p) return null;
  if (p.unresolvedReason === "SOURCE_SOLD_OUT" || p.originStock === "SOLD_OUT") return "SOLD_OUT";
  if (p.unresolvedReason === "SOURCE_PRICE_STALE") return "STALE";
  if (p.originStock === "AVAILABLE") return "AVAILABLE";
  return "UNKNOWN";
}

/**
 * 🔵 MI-NEEDS-INFO-COPY-01(CPO 승인 2026-12-31) — `NEEDS_INFO` 의 머리말을 «실제 부족 항목» 으로 말한다.
 *
 * 🔴 전에는 `NEEDS_INFO` 가 언제나 「원가 정보 필요」였다. 그런데 서버는 원가가 «확정» 된 상품도
 *    재고 미확인이면 ORIGIN-STOCK-GATE 로 `NEEDS_INFO` 를 낸다(644db3b8·6cf3e50e 실측) ⟹
 *    원가가 있는데 「원가 정보 필요」라고 말했다.
 * 🔴 표시 전용이다 — 판정 코드·게이트·MI 계산은 그대로다. 입력은 서버가 이미 낸 사실뿐이다.
 */
export interface NeedsInfoFacts {
  /** 해외 구매원가가 확정되지 않았는가(원가 없음 · 미확정 사유 있음 · 도착원가 항목 미확정). */
  costMissing: boolean;
  /** `purchaseState` 와 같은 네 상태(모르면 null). */
  stock: PurchaseState | null;
}

/**
 * 🔴 「해외 구매원가」 행과 **같은 술어** 다 — 행이 「확인 안 됨」이라 말하는데 머리말이 원가를 빼먹으면
 *    한 카드가 두 말을 한다(1차 구현이 정확히 그랬고 마운트 하니스가 잡았다).
 */
export function isPurchaseCostMeasured(p: PurchaseFacts | null | undefined): boolean {
  return (
    p != null &&
    p.unresolvedReason == null &&
    typeof p.amount === "number" && p.amount > 0 && Boolean(p.currency) &&
    typeof p.costKrw === "number" && p.costKrw > 0
  );
}

export function needsInfoFactsOf(input: { purchase: PurchaseFacts | null; arrivalCostBlocked: boolean }): NeedsInfoFacts {
  return {
    costMissing: !isPurchaseCostMeasured(input.purchase) || input.arrivalCostBlocked,
    stock: purchaseState(input.purchase),
  };
}

export const NEEDS_INFO_COST_TITLE = "원가 정보 필요";
export const NEEDS_INFO_STOCK_TITLE = "해외 재고 확인 필요";
export const NEEDS_INFO_SOLD_OUT_TITLE = "해외 상품 품절";
export const NEEDS_INFO_COST_AND_STOCK_TITLE = "원가·해외 재고 확인 필요";

/** 부족 항목이 없으면 null — 호출자는 기존 문구를 그대로 쓴다. */
export function needsInfoCopy(f: NeedsInfoFacts): { title: string; action: string } | null {
  if (f.stock === "SOLD_OUT") return { title: NEEDS_INFO_SOLD_OUT_TITLE, action: "다른 구매처를 확인하세요" };
  const stockMissing = f.stock === "UNKNOWN" || f.stock === "STALE";
  if (f.costMissing && stockMissing) {
    return { title: NEEDS_INFO_COST_AND_STOCK_TITLE, action: "해외 구매원가와 원본 판매처 재고를 확인하세요" };
  }
  if (f.costMissing) return { title: NEEDS_INFO_COST_TITLE, action: "상품 원가와 비용을 입력하세요" };
  if (stockMissing) return { title: NEEDS_INFO_STOCK_TITLE, action: "원본 판매처의 재고를 확인하세요" };
  return null;
}

const EXCLUSION_SHORT: Record<string, string> = {
  NOT_REGISTERED: "등록부 외 판매처",
  DISABLED: "비활성 판매처",
  GLOBAL: "해외 판매처",
  REGISTRY_UNAVAILABLE: "등록부 확인 불가",
  STALE_OVER_30_DAYS: "30일 지난 가격",
  NOT_SAME_VERDICT: "동일상품 판정 아님",
};
export function exclusionShortText(reason: string): string {
  if (Object.prototype.hasOwnProperty.call(EXCLUSION_SHORT, reason)) return EXCLUSION_SHORT[reason]!;
  return reason.startsWith("BASIS_") ? "품번 미확인 · 판매자 확인 전" : "가격 집계 조건 미충족";
}

export type DecisionTone = "ok" | "warn" | "bad";
export interface DecisionCardRow {
  key: "domestic" | "cost" | "stock" | "profit" | "decision";
  label: string;
  value: string;
  tone: DecisionTone;
}

export function profitText(priceKrw: number, landedKrw: number, feePercent: number | null | undefined): { text: string; negative: boolean } {
  const m = sellerMarginAt(priceKrw, landedKrw, feePercent);
  if (!m.feeDeducted) return { text: `예상 마진 ${m.percent}%(수수료 미반영)`, negative: m.percent <= 0 };
  const profit = priceKrw - landedKrw - platformFeeKrwAt(priceKrw, feePercent as number);
  return { text: `순이익 ${formatKrw(profit)}(수수료 차감 후 ${m.percent}%)`, negative: profit <= 0 };
}

export function buildDecisionCard(input: JudgementSummaryInput): DecisionCardRow[] {
  const d = input.domesticFacts ?? null;
  const p = input.purchase ?? null;
  if (!d && !p) return [];
  const rows: DecisionCardRow[] = [];
  const missing: string[] = [];

  /* ① 국내 동일상품 — 후보 수와 가격 비교 판매처 수를 가른다. */
  const excl = d?.excluded ?? [];
  const reasons = [...new Set(excl.map((x) => exclusionShortText(x.reason)))].join(" · ");
  const wp = d?.withoutPrice ?? [];
  const blocked = wp.filter((x) => x.state === "ACCESS_BLOCKED").map((x) => x.domain);
  const noPrice = wp.filter((x) => x.state === "NO_PRICE").map((x) => x.domain);
  const withoutPriceParts = [
    ...(blocked.length > 0 ? [`${DOMESTIC_SAME_ACCESS_BLOCKED_TEXT}(${blocked.join(", ")})`] : []),
    ...(noPrice.length > 0 ? [`${DOMESTIC_SAME_NO_PRICE_TEXT}(${noPrice.join(", ")})`] : []),
  ];
  if (d && d.includedCount > 0 && d.lowestKrw != null) {
    const presumed = d.basis === "COMPARISON" ? "(추정 동일상품)" : "";
    rows.push({
      key: "domestic",
      label: "국내 동일상품",
      value: `가격 비교 ${d.includedCount}곳${presumed} · 국내 최저가 ${formatKrw(d.lowestKrw)}${excl.length > 0 ? ` · 후보 ${excl.length}곳은 비교 제외(${reasons})` : ""}${wp.length > 0 ? ` · 동일상품 ${wp.length}곳은 가격 확인 불가` : ""}`,
      tone: d.basis === "EXACT" ? "ok" : "warn",
    });
  } else if (excl.length > 0 || wp.length > 0) {
    rows.push({
      key: "domestic",
      label: "국내 동일상품",
      value: [...(excl.length > 0 ? [`후보 ${excl.length}곳 찾음 · 가격 비교 0곳 — 제외: ${reasons}`] : []), ...withoutPriceParts].join(" / "),
      tone: "warn",
    });
    missing.push(
      excl.length > 0
        ? "국내 동일상품 가격(제외된 후보의 판매자 확인)"
        : blocked.length > 0 && noPrice.length === 0
          ? "국내 동일상품 가격(판매처 접근 제한)"
          : "국내 동일상품 가격(판매처 가격 정보 없음)",
    );
  } else {
    rows.push({ key: "domestic", label: "국내 동일상품", value: "국내 동일상품을 찾지 못했습니다", tone: "warn" });
    missing.push("국내 동일상품 가격");
  }

  /* ② 해외 구매원가 — 판정이 쓴 실측 원가 그대로. */
  const measured = isPurchaseCostMeasured(p);
  if (p?.unresolvedReason) {
    rows.push({ key: "cost", label: "해외 구매원가", value: `미확정 — ${COST_UNRESOLVED_TEXT[p.unresolvedReason]}`, tone: "bad" });
    if (p.unresolvedReason !== "SOURCE_SOLD_OUT" && p.unresolvedReason !== "SOURCE_PRICE_STALE") missing.push("원본 가격 확인");
  } else if (measured) {
    const fx = p!.currency === "KRW" || p!.exchangeRate == null ? "" : ` × 환율 ${p!.exchangeRate.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}`;
    const original = p!.currency === "KRW" ? formatKrw(p!.costKrw!) : `${p!.currency} ${p!.amount}${fx} = ${formatKrw(p!.costKrw!)}`;
    const landed = typeof p!.landedKrw === "number" && p!.landedKrw > 0 ? ` · 도착원가 ${formatKrw(p!.landedKrw)}` : "";
    /** 🔵 MI-SIMPLE-SAME-01 — 원본보다 싼 해외 동일 판매처에서 가져온 원가면 그 판매처를 적는다. */
    const seller = p!.sellerDomain
      ? ` · 구매처 ${p!.sellerDomain}(해외 동일상품 최저가 · ${p!.sellerSoldOut === false ? "판매중" : "재고 미확인"})`
      : "";
    rows.push({ key: "cost", label: "해외 구매원가", value: `${original}${landed}${seller}`, tone: "ok" });
  } else {
    rows.push({ key: "cost", label: "해외 구매원가", value: "확인 안 됨", tone: "warn" });
    missing.push("해외 구매원가");
  }

  /* ③ 구매 가능 — 네 상태. */
  const st = purchaseState(p);
  if (st) {
    rows.push({ key: "stock", label: "해외 구매 가능", value: PURCHASE_STATE_TEXT[st], tone: st === "AVAILABLE" ? "ok" : st === "SOLD_OUT" ? "bad" : "warn" });
    if (st === "SOLD_OUT") missing.push("다른 구매처(원본 품절)");
    else if (st === "STALE") missing.push("원본 가격·재고 재확인(30일 초과)");
    else if (st === "UNKNOWN") missing.push("원본 판매처의 재고 정보 확인 필요");
  }

  /* ④ 판매하면 남는 돈 — 미확정 원가로는 계산하지 않는다. */
  const unresolvedCosts = input.unresolvedArrivalCosts ?? [];
  const landed = measured && typeof p!.landedKrw === "number" && p!.landedKrw > 0 ? p!.landedKrw : null;
  const price = unresolvedCosts.length === 0 && typeof input.recommendedPriceKrw === "number" && input.recommendedPriceKrw > 0 ? input.recommendedPriceKrw : null;
  /**
   * 🔴 남는 돈은 «권장 판매가» 하나로만 말한다 — 국내 최저가 기준 마진은 서버 「핵심 판단 이유」가
   *    «국내 최저가에 맞춘 판매가» 로 이미 말한다(같은 화면에 기준이 다른 두 숫자를 세우지 않는다).
   */
  if (landed != null && price != null) {
    const r = profitText(price, landed, input.expectedFeePercent);
    rows.push({ key: "profit", label: "판매하면 남는 돈", value: `권장 판매가 ${formatKrw(price)} → ${r.text}`, tone: r.negative ? "bad" : "ok" });
  } else {
    rows.push({
      key: "profit",
      label: "판매하면 남는 돈",
      value: unresolvedCosts.length > 0 ? `계산하지 않음 — 도착원가 미확정(${unresolvedCosts.join(" · ")})` : "계산하지 않음 — 해외 구매원가가 확정되지 않았습니다",
      tone: "warn",
    });
    if (unresolvedCosts.length > 0) missing.push(`도착원가 항목(${unresolvedCosts.join(" · ")})`);
  }

  /* ⑤ 지금 결정할 수 있는가 — 부족한 것을 이름으로. */
  const verdict = input.verdictLabel ?? "확인 중";
  const decided = input.verdictCode === "RECOMMENDED" || input.verdictCode === "NOT_RECOMMENDED";
  rows.push({
    key: "decision",
    label: "지금 결정",
    value: decided && missing.length === 0
      ? `결정 가능 — ${verdict}`
      : missing.length > 0
        ? `${verdict} — 부족: ${[...new Set(missing)].join(" · ")}`
        : `${verdict} — 아래 핵심 판단 이유를 확인하세요`,
    tone: input.verdictCode === "RECOMMENDED" && missing.length === 0 ? "ok" : input.verdictCode === "NOT_RECOMMENDED" ? "bad" : "warn",
  });
  return rows;
}

export function buildJudgementSummary(input: JudgementSummaryInput): JudgementSummaryRow[] {
  const groups = (input.transient ?? []).filter((g) => g.rows.length > 0);
  const transientCount = groups.reduce((n, g) => n + g.rows.length, 0);
  const verdictRow = firstVerdictRow(groups);

  /** ② 동일상품 — 저장된 국내 근거의 **최상위 등급** 이 있으면 그것, 없으면 일시 후보. */
  const domesticTier = input.domestic?.tiers?.[0] ?? null;
  const sameProduct = domesticTier
    ? `${domesticTier.icon} ${domesticTier.label}`
    : verdictRow
      ? `${verdictDisplay(verdictRow)!.icon} ${verdictDisplay(verdictRow)!.label}`
      : null;

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-141-R3 — **요약 카드는 가격 숫자의 owner 가 아니다** (CPO §2-A)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 CPO: 「현재 `비교 가격 ₩88,000` · `해외 시장 £37` — **이 숫자는 제거한다**」.
   *
   * 🔴🔴 **왜 요약 카드가 가장 위험한 자리였나** — 이 블록은 패널의 **첫 번째 자식**
   *    이고(`DomesticPriceIntelligencePanel.tsx` 의 `<ProductJudgementSummary>`),
   *    「📊 시장 판매 판단」보다 **위** 에 선다. 그래서 셀러가 **가장 먼저 읽는 가격
   *    숫자** 가 ① 이 아니라 여기였다 ⟹ 두 숫자가 다르면 그 즉시 신뢰가 깨진다.
   *
   * 🔴 그리고 이 자리에는 **독자적인 가격 계산** 까지 있었다:
   * ```
   * comparePrice = input.domestic?.figure ?? (priced ? priceText(priced.row) : null)
   *                                           └ 🔴 저장 근거가 없으면 **일시 후보의
   *                                              가격** 으로 폴백했다 ⟹ ① 과 다른
   *                                              게이트(SAME·품절·검증 안 봄)의 숫자다
   * ```
   * ⟹ 🔴 C-2(「가격 집계가 다른 seller-facing 영역에 독립적으로 존재하지 않는다」)
   *    위반의 **실체** 가 이 폴백이었다. 그래서 줄과 함께 **그 계산도 제거** 했다.
   *
   * 🟢 **데이터는 잃지 않는다** — 가격은 「📊 시장 판매 판단」이 시장별로 말하고
   *    (동일상품 확인 N곳 · 판매중 N곳 · 가격 확인 N곳 · 확인 가격 · 🔗), 후보별
   *    가격은 `▸ 판단 근거 보기` 안의 후보 행이 그대로 보여준다.
   * 🔴 「시장 판단」·「동일상품」·「비교 근거」는 **가격 숫자가 아니라 판정/근거 두께**
   *    이므로 남는다 — 요약 카드의 역할(팔아도 되는가)에 속한다.
   */
  /** ③-b 근거의 두께 — 저장된 근거가 없을 때 쓰는 **일시 후보 건수**(출처별). */
  const transientScope =
    transientCount > 0 ? groups.map((g) => `${g.sourceLabel} ${g.rows.length}건`).join(" · ") : null;

  /**
   * ════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 SELLER-DECISION-UI-1 ⒝ — **네 줄로 재구성했다**(CEO 확인 · CPO 확정)
   * ════════════════════════════════════════════════════════════════════════
   *
   * 🔴 CEO: 「하단의 모든 내용을 요약해서 **팔지말지 · 가격은 어떻게 되는지** 가 보여야 해」.
   * 🔴 라벨이 바뀐 자리를 **이력으로** 남긴다(계약이 그 글자를 보고 있었다):
   * ```
   * 시장 판단 → **판매 판단**        동일상품 ─┐
   * 비교 근거 ─────────────────────────────────┴→ **국내 가격 분석**(한 줄로 합쳤다)
   * (신설) **해외 가격 분석**        (신설) **핵심 판단 이유**
   * ```
   * 🔴🔴 **rows 에는 금액이 한 글자도 들어가지 않는다**(C-2-a 유지) — 요약의 금액은
   *    헤드라인의 **추천 판매가격 하나** 뿐이고 그 owner 는 `recommendedPriceKrw` 다.
   * 🟢 정보는 **잃지 않았다** — 「동일상품 등급」과 「근거 두께」가 국내 줄 안으로 들어갔다.
   */
  /**
   * 🔴🔴 **출처 건수를 잃지 않는다** — `wu-030` 의 「출처를 요약에서도 잃지 않는다」가
   *    1차 구현을 **FAIL 로 잡았다**. 등급으로 «대체» 하면 「직접 입력 1건 · 웹 검색 1건」이
   *    사라진다 ⟹ 🟢 그래서 **둘을 잇는다**(등급 · 출처 건수).
   * 🟢 저장 근거(`domestic`)가 있으면 `marketLine` 이 등급+근거 두께를 이미 들고 온다.
   */
  const domesticFallback =
    [sameProduct, transientScope].filter((s): s is string => Boolean(s)).join(" · ") || null;
  const domesticLine = marketLine(input.domestic) ?? domesticFallback;
  const overseasLine = marketLine(input.overseas);
  /** 🔴 금액이 섞인 이유 문장은 **쓰지 않는다** — 요약의 금액 owner 를 둘로 만들지 않는다. */
  const reason = (input.decisionReason ?? "").trim();

  return [
    row("판매 판단", input.verdictLabel ?? "확인 중", input.verdictLabel ? null : "아직 판단에 필요한 정보가 모이지 않았습니다."),
    row("국내 가격 분석", domesticLine),
    row("해외 가격 분석", overseasLine),
    row("핵심 판단 이유", reason && !containsMoney(reason) ? reason : null),
    /**
     * 🔵🔵🔵 MI-SELLER-RESULT-UX-REFINE-1 C — **권장가가 «무엇으로» 만들어졌는지** 를
     *    결론 옆에서 한 줄로 말한다(전까지는 ③ 카드 맨 아래 접힘 안의 **수식** 이었다).
     * 🔴 금액 0 · 수식 0 · 긴 설명 0 — 기존 `containsMoney` 가드를 그대로 지난다.
     * 🔴 **적용된 기준이 하나도 없으면 줄이 서지 않는다**(`row` 가 null 을 거른다) ⟹
     *    적용하지 않은 기준을 적용한 것처럼 적지 않는다(CPO C 명시).
     */
    row("가격 계산 기준", priceBasisLines(input.priceBasisApplied).join(" · ") || null),
  ].filter((r): r is JudgementSummaryRow => r !== null);
}

/**
 * 🔴 시장 한 줄 — **등급 + 근거 두께** 만 적는다. 🔴 `figure`(금액)는 **쓰지 않는다**.
 * 🟢 값은 전부 다른 owner 가 만든 문자열이다(`match-display` · `market-evidence`).
 */
function marketLine(market: MarketEvidenceSummary | null | undefined): string | null {
  if (!market) return null;
  const tier = market.tiers?.[0] ? `${market.tiers[0].icon} ${market.tiers[0].label}` : null;
  const line = [tier, market.scopeLabel].filter((s): s is string => Boolean(s && s.trim())).join(" · ");
  /** 🔴 혹시라도 금액이 섞여 들어오면 **줄을 만들지 않는다**(C-2-a 는 구현에서도 지킨다). */
  return line && !containsMoney(line) ? line : null;
}
