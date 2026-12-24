import { canonicalizeProductUrl } from "@commerce/crawler/src/comparison-search/self-reference";
import { PRICE_DISQUALIFYING_BLOCKERS } from "@/lib/price-disqualifying-blockers";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 KIDS-SAME-SOURCING-01 — **해외 소싱 후보 평가 · 추정 도착 원가**(CPO 2026-12-17 결정 반영)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 전략: 원가는 «원본 URL 한 곳의 가격» 만이 아니라, 동일상품을 파는 해외 판매처 중
 * **실제로 구매 가능한 가장 싼 도착 원가** 를 함께 본다.
 *
 * 🔴 CPO 결정(2026-12-17):
 * ```
 * ① 공식 CASE 원가 교체 보류 — 이 함수는 «병행» 축이다. 기존 원가·CASE 를 바꾸지 않는다
 * ② 재고 미확인 후보 — 공식 최저가에서 제외 · «참고 후보» 로 따로 보존
 * ③ 배송비·관세·부가세 — 실제 확인값과 추정값을 구분 · 계산 불가를 0 으로 만들지 않는다
 * ④ 브랜드+상품명 SAME(NAME_ONLY) — 실제 페이지 근거 판정이면 후보로 평가 · 별도 표시
 * ⑤ 통화 불확실 — 공식 비교에서 제외
 * ```
 * 🔴 판정·가격 신뢰도·통화·재고를 **다시 만들지 않는다** — 기존 owner 값을 읽기만 한다:
 * ```
 * 동일상품     crossSellerVerdict · domesticAggregationBasis(근거 분류 owner)
 * 가격 신뢰도  priceStatus(derivePriceStatus)
 * 시장·통화    market(classifyCandidateMarket) · currency
 * 재고        soldOut(shopifyVariantAvailability · 원본 관측)
 * 비용        quote 콜백 — 호출자가 원본 원가와 같은 함수·같은 입력·같은 환율을 넘긴다
 * ```
 * 🔴 Smallable 통화 CLOSED 결정은 그대로다 — 통화를 바꾸거나 추정하지 않는다.
 */

export type SourcingExclusionReason =
  /** 🔵 MI-CODE-05 — 사람(셀러)이 「다른 상품」으로 확정한 후보. 시스템 판정보다 먼저 본다. */
  | "SELLER_DIFFERENT"
  | "NOT_OVERSEAS_MARKET"
  | "IDENTITY_NOT_SAME"
  | "IDENTITY_BASIS_INSUFFICIENT"
  | "PRICE_TIER_EXCLUDED"
  | "DISQUALIFYING_BLOCKER"
  | "PRICE_UNVERIFIED"
  | "NO_PRICE"
  | "CURRENCY_UNCERTAIN"
  | "SOLD_OUT"
  | "AVAILABILITY_UNKNOWN"
  | "SIZE_COMPATIBILITY_UNCONFIRMED"
  | "NO_EXCHANGE_RATE";

/**
 * 🔵 사이즈 호환성(CPO SPRINT 4 §4-3) — **동일상품 판정과 별개** 다.
 * ```
 * COMPATIBLE         원본과 후보 사이즈 목록에 정규화 후 같은 표기가 하나 이상 있다
 * NO_OVERLAP_FOUND   둘 다 있는데 겹치는 표기가 없다 — 🔴 사이즈 체계가 달라 못 맞춘 것일 수 있다(불일치로 단정 0)
 * UNKNOWN            한쪽이라도 사이즈 정보가 없다 — 🔴 호환으로 보지 않는다
 * ```
 * 🔴 사이즈별 재고는 수집되지 않는다 — 「그 사이즈를 지금 살 수 있는가」는 미확인이다.
 */
export type SizeCompatibility = "COMPATIBLE" | "NO_OVERLAP_FOUND" | "UNKNOWN";

export function normalizeSizeLabel(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/years?|yrs?|ans?|jahre/g, "y")
    .replace(/months?|mths?|mois|monate/g, "m")
    .replace(/[–—~]/g, "-");
}

export function sizeCompatibility(origin: readonly string[] | null, candidate: readonly string[] | null): SizeCompatibility {
  const o = (origin ?? []).map(normalizeSizeLabel).filter(Boolean);
  const c = new Set((candidate ?? []).map(normalizeSizeLabel).filter(Boolean));
  if (o.length === 0 || c.size === 0) return "UNKNOWN";
  return o.some((x) => c.has(x)) ? "COMPATIBLE" : "NO_OVERLAP_FOUND";
}

/**
 * 🔵 SPRINT 5 — 후보 페이지의 **구매 가능한 사이즈 «선택지»** 만 꺼낸다(순수 함수 · 네트워크 0).
 *    출처는 기존 Evidence 의 SIZE 항목 중 **위치가 OPTION** 인 것(Shopify JSON options · HTML <option>)뿐이다.
 * 🔴 제목·설명문에 나온 사이즈 문구는 선택지가 아니므로 쓰지 않는다.
 * 🔴 선택지가 하나도 없으면 null(미수집) — 빈 배열을 「사이즈 없음」으로 만들지 않는다.
 * 🔴 선택지 목록이지 «재고 있는 사이즈» 가 아니다(판매여부는 soldOut 축이 따로 본다).
 */
export function listedSizeOptions(
  evidence: { SIZE?: ReadonlyArray<{ value: string; location?: string }> } | null | undefined,
): string[] | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of evidence?.SIZE ?? []) {
    if (it.location !== "OPTION") continue;
    const k = normalizeSizeLabel(it.value);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(it.value);
  }
  return out.length > 0 ? out : null;
}

/** 동일상품 근거 — 품번 근거(CODE_CONFIRMED · SELLER_CONFIRMED)와 상품명 근거(NAME_ONLY)만 소싱 후보가 된다. */
export type SourcingIdentityBasis = "CODE" | "NAME_ONLY" | "SELLER_CONFIRMED";

export interface SourcingCandidateInput {
  domain: string;
  url: string;
  market: string;
  currency: string | null;
  amount: number | null;
  verdict: string | null;
  /** `domesticAggregationBasis` 그대로(CODE_CONFIRMED · NAME_ONLY · SELLER_CONFIRMED · AXIS_SCORE …). */
  aggregationBasis: string | null;
  priceTier: string | null;
  priceStatus: string | null;
  blockers: readonly string[] | null;
  soldOut: boolean | null;
  /**
   * 🔵 MI-CODE-05 — 사람(셀러)의 명시적 DIFFERENT 판정. 🔴 true 일 때만 제외한다(null·false·미전달 = 기존 동작).
   *    시스템 SAME 이어도 제외한다 — 사람 DIFFERENT 가 시스템 SAME 보다 우선한다(MI-CODE-04 와 같은 원칙).
   */
  sellerDifferent?: boolean | null;
  /** 후보 페이지의 사이즈 표기 목록(없으면 null — 미수집). */
  sizes?: readonly string[] | null;
}

export interface SourcingOriginInput {
  url: string;
  currency: string | null;
  amount: number | null;
  /** 기존 원가 owner 가 원가를 만들 수 있었는가(`cost != null`). false 면 원본은 소싱처가 아니다. */
  costComputable: boolean;
  soldOut: boolean | null;
  /** 원본 사이즈 표기 목록(없으면 null). */
  sizes?: readonly string[] | null;
}

/**
 * 비용 한 줄 — 값이 없으면 null(0 아님) · 출처 신뢰도를 같이 적는다.
 * ACTUAL           판매처 페이지·공식 근거로 확인된 값
 * SELLER_PROVIDED  셀러가 직접 입력한 값(판매처별 실측 아님)
 * ESTIMATED        기본값·정책 규칙으로 추정한 값
 * UNKNOWN          근거 없음 — 🔴 0 으로 계산하지 않는다
 */
/**
 * 🔵 SPRINT 14 — HTML schema.org Offer 재고 근거를 소싱 평가의 재고 3상태로 옮긴다.
 * 🔴 수량 근거(`soldOut`)가 있으면 호출부가 그것을 먼저 쓴다 — 이 함수는 그 값이 null 일 때만 쓰인다.
 * 🔴 UNKNOWN · 근거 없음 → null(판매중으로 추정 금지).
 */
export function soldOutFromAvailability(ev: { status: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN" } | null | undefined): boolean | null {
  if (!ev) return null;
  if (ev.status === "IN_STOCK") return false;
  if (ev.status === "OUT_OF_STOCK") return true;
  return null;
}

export type CostLineStatus = "ACTUAL" | "SELLER_PROVIDED" | "ESTIMATED" | "UNKNOWN";
export interface CostLine {
  amountKrw: number | null;
  status: CostLineStatus;
  basis: string;
}

/** 🔵 SPRINT 5 — 소싱 비용 6항목. 하나라도 UNKNOWN 이면 도착 원가는 만들지 않는다. */
export const COST_LINE_IDS = ["product", "shipping", "customsDuty", "importVat", "paymentFxFee", "agencyFee"] as const;
export type CostLineId = (typeof COST_LINE_IDS)[number];
export const COST_LINE_LABEL: Record<CostLineId, string> = {
  product: "상품 가격",
  shipping: "판매처 배송비",
  customsDuty: "관세",
  importVat: "부가세",
  paymentFxFee: "결제·환전 수수료",
  agencyFee: "구매대행 수수료",
};
export type CostLines = Record<CostLineId, CostLine>;

export interface CostQuote {
  /** 상품가의 원화 환산(실제 관측가 × 환율) — 정렬·CASE 입력용 숫자. */
  productKrw: number;
  isRateEstimate: boolean;
  lines: CostLines;
}

export interface SourcingOption {
  source: "ORIGIN" | "OVERSEAS_SAME_CANDIDATE";
  domain: string;
  url: string;
  currency: string;
  amount: number;
  /** 🔴 판매처가 표시한 가격 하나다 — 세일가/정상가 구분은 수집되지 않는다. */
  priceKind: "DISPLAYED";
  identityBasis: SourcingIdentityBasis | "ORIGIN";
  /** 재고가 증거로 확인됐는가. */
  availabilityConfirmed: boolean;
  /** 🔴 대상(키즈/성인)·구성(단품/세트)은 동일상품 판정(D2)이 이미 거른다. 사이즈는 아래 칸이 따로 말한다. */
  sizeCompatibility: SizeCompatibility | "ORIGIN";
  /** 🔵 SPRINT 7 — 이 판매처 페이지의 사이즈 선택지 원문(화면 근거용 · 없으면 null). */
  sizes: readonly string[] | null;
  productKrw: number;
  /** 🔵 SPRINT 5 — 6항목 각각의 금액·신뢰도. */
  costLines: CostLines;
  /** 금액을 모르는 항목(UNKNOWN) — 🔴 0 으로 계산하지 않은 목록. */
  unknownCostLines: CostLineId[];
  /** 상품가 + 배송비 — 기존 CASE 원가와 같은 정의. */
  productPlusShippingKrw: number | null;
  /** 6항목 합. 한 줄이라도 모르면 null(0 으로 채우지 않는다). */
  estimatedLandedCostKrw: number | null;
  /** 전부 ACTUAL 일 때만 ACTUAL · 전부 금액이 있으면 ESTIMATED · 하나라도 모르면 INCOMPLETE. */
  landedCostStatus: "ACTUAL" | "ESTIMATED" | "INCOMPLETE";
}

export interface SourcingCostResult {
  /** 공식 비교 대상 — 모든 자격 통과. */
  options: SourcingOption[];
  /** 참고 후보 — 재고 미확인만 빼고 전부 통과(공식 최저가에서 제외). */
  referenceOptions: SourcingOption[];
  excluded: { domain: string; url: string; reason: SourcingExclusionReason }[];
  /** 공식 후보 중 상품가 최저. */
  lowestProductPrice: SourcingOption | null;
  /** 공식 후보 중 추정 도착 원가 최저(계산 불가 후보는 대상 아님). */
  lowestLandedCost: SourcingOption | null;
  origin: SourcingOption | null;
  /** 최저 도착 원가가 원본보다 싼 금액. 원본이나 최저가 없으면 null. */
  savingKrwVsOrigin: number | null;
  /** 🔵 SPRINT 7 — 사이즈 호환을 비교한 원본 사이즈 원문(원본이 소싱처가 아니어도 실린다 · 없으면 null). */
  originSizes: readonly string[] | null;
  observedAt: string;
  /**
   * 🔵 KIDS MI SPRINT 16 — 재고 확인을 시도한 후보의 근거(URL → Shopify `.js` 변형별 재고). 확인을 안 했으면 칸이 없다.
   * 🔴 «수집 당시» 근거다 · 저장되지 않는다(POST 응답에만 실린다).
   */
  stockEvidence?: Record<string, import("./overseas-stock-probe").SourcingStockEvidence>;
  /** 🔵 P1-B E-3 — 참고 후보마다 재고 확인 결정(왜 했나/안 했나). 계산 입력 아님. */
  stockProbePlan?: import("./overseas-stock-probe").StockProbePlanItem[];
}

const CURRENCY_RE = /^[A-Z]{3}$/;

function identityBasisOf(c: SourcingCandidateInput): SourcingIdentityBasis | null {
  switch (c.aggregationBasis) {
    case "CODE_CONFIRMED":
      return "CODE";
    case "SELLER_CONFIRMED":
      return "SELLER_CONFIRMED";
    case "NAME_ONLY":
      return "NAME_ONLY";
    default:
      return null;
  }
}

function candidateExclusion(c: SourcingCandidateInput): SourcingExclusionReason | null {
  if (c.sellerDifferent === true) return "SELLER_DIFFERENT";
  if (c.market !== "OVERSEAS") return "NOT_OVERSEAS_MARKET";
  if (c.verdict !== "SAME") return "IDENTITY_NOT_SAME";
  if (identityBasisOf(c) == null) return "IDENTITY_BASIS_INSUFFICIENT";
  if (c.priceTier === "EXCLUDED") return "PRICE_TIER_EXCLUDED";
  if (c.blockers?.some((b) => PRICE_DISQUALIFYING_BLOCKERS.has(b))) return "DISQUALIFYING_BLOCKER";
  if (c.amount == null || !Number.isFinite(c.amount) || c.amount <= 0) return "NO_PRICE";
  if (c.priceStatus !== "VERIFIED_CURRENT") return "PRICE_UNVERIFIED";
  const cur = c.currency?.trim().toUpperCase() ?? "";
  if (!CURRENCY_RE.test(cur) || cur === "KRW") return "CURRENCY_UNCERTAIN";
  if (c.soldOut === true) return "SOLD_OUT";
  if (c.soldOut !== false) return "AVAILABILITY_UNKNOWN";
  return null;
}

function toOption(
  base: Pick<SourcingOption, "source" | "domain" | "url" | "currency" | "amount" | "identityBasis" | "availabilityConfirmed" | "sizeCompatibility" | "sizes">,
  q: CostQuote,
): SourcingOption {
  const L = q.lines;
  const productPlusShippingKrw = L.shipping.amountKrw == null ? null : q.productKrw + L.shipping.amountKrw;
  /** 🔴 UNKNOWN 은 금액이 있어도(잘못 들어와도) 합에 넣지 않는다 — 상태가 금액보다 우선이다. */
  const unknownCostLines = COST_LINE_IDS.filter((id) => L[id].status === "UNKNOWN" || L[id].amountKrw == null);
  const estimatedLandedCostKrw =
    unknownCostLines.length > 0 ? null : COST_LINE_IDS.reduce((sum, id) => sum + (L[id].amountKrw as number), 0);
  const landedCostStatus =
    estimatedLandedCostKrw == null
      ? "INCOMPLETE"
      : COST_LINE_IDS.every((id) => L[id].status === "ACTUAL") && !q.isRateEstimate
        ? "ACTUAL"
        : "ESTIMATED";
  return {
    ...base,
    priceKind: "DISPLAYED",
    productKrw: q.productKrw,
    costLines: L,
    unknownCostLines,
    productPlusShippingKrw,
    estimatedLandedCostKrw,
    landedCostStatus,
  };
}

const minBy = (xs: SourcingOption[], k: (o: SourcingOption) => number | null) => {
  let best: SourcingOption | null = null;
  for (const o of xs) {
    const v = k(o);
    if (v == null) continue;
    const bv = best ? k(best) : null;
    if (bv == null || v < bv) best = o;
  }
  return best;
};

export function evaluateOverseasSourcing(input: {
  origin: SourcingOriginInput | null;
  candidates: readonly SourcingCandidateInput[];
  quote: (amount: number, currency: string) => CostQuote | null;
  observedAt: string;
}): SourcingCostResult {
  const options: SourcingOption[] = [];
  const referenceOptions: SourcingOption[] = [];
  const excluded: SourcingCostResult["excluded"] = [];

  let origin: SourcingOption | null = null;
  const o = input.origin;
  if (o && o.costComputable && o.amount != null && o.amount > 0 && o.currency && o.soldOut !== true) {
    const q = input.quote(o.amount, o.currency.toUpperCase());
    if (q && !q.isRateEstimate) {
      origin = toOption(
        {
          source: "ORIGIN",
          domain: hostOf(o.url),
          url: o.url,
          currency: o.currency.toUpperCase(),
          amount: o.amount,
          identityBasis: "ORIGIN",
          availabilityConfirmed: o.soldOut === false,
          sizeCompatibility: "ORIGIN",
          sizes: o.sizes && o.sizes.length > 0 ? o.sizes : null,
        },
        q,
      );
    }
  }

  const seen = new Set<string>();
  for (const c of input.candidates) {
    /**
     * 🔵 E-1·E-3 후속(2026-12-20) — `www.` 유무만 다른 같은 리스팅을 **한 번만** 센다.
     *    운영 실측: 해외 자동검색은 `junioredition.com/…`, 사람 확정 재투입은 `www.junioredition.com/…`
     *    을 내서 같은 판매처가 공식 후보에 **두 번** 섰다. 🔴 로케일·경로·쿼리 차이는 다른 리스팅이다.
     */
    const key = sameListingKey(c.url);
    if (seen.has(key)) continue;
    seen.add(key);
    const hard = candidateExclusion(c);
    const size = sizeCompatibility(o?.sizes ?? null, c.sizes ?? null);
    /** 🔴 재고 미확인 · 사이즈 호환 미확인은 «참고 후보» 로 간다(공식 최저가 아님). 그 외 사유는 제외. */
    const reason: SourcingExclusionReason | null =
      hard ?? (size === "COMPATIBLE" ? null : "SIZE_COMPATIBILITY_UNCONFIRMED");
    const referenceOnly = reason === "AVAILABILITY_UNKNOWN" || reason === "SIZE_COMPATIBILITY_UNCONFIRMED";
    if (reason && !referenceOnly) {
      excluded.push({ domain: c.domain, url: c.url, reason });
      continue;
    }
    const currency = c.currency!.trim().toUpperCase();
    const q = input.quote(c.amount!, currency);
    if (!q || q.isRateEstimate) {
      excluded.push({ domain: c.domain, url: c.url, reason: "NO_EXCHANGE_RATE" });
      continue;
    }
    const opt = toOption(
      {
        source: "OVERSEAS_SAME_CANDIDATE",
        domain: c.domain,
        url: c.url,
        currency,
        amount: c.amount!,
        identityBasis: identityBasisOf(c)!,
        availabilityConfirmed: c.soldOut === false,
        sizeCompatibility: size,
        sizes: c.sizes && c.sizes.length > 0 ? c.sizes : null,
      },
      q,
    );
    if (referenceOnly) {
      referenceOptions.push(opt);
      excluded.push({ domain: c.domain, url: c.url, reason });
    } else {
      options.push(opt);
    }
  }

  /** 원본도 공식 비교 대상이다(원본보다 싼 곳이 없으면 원본이 최저다). */
  const official = origin ? [origin, ...options] : options;
  const lowestProductPrice = minBy(official, (x) => x.productKrw);
  const lowestLandedCost = minBy(official, (x) => x.estimatedLandedCostKrw);
  const savingKrwVsOrigin =
    origin?.estimatedLandedCostKrw != null && lowestLandedCost?.estimatedLandedCostKrw != null
      ? Math.max(0, origin.estimatedLandedCostKrw - lowestLandedCost.estimatedLandedCostKrw)
      : null;
  return {
    options,
    referenceOptions,
    excluded,
    lowestProductPrice,
    lowestLandedCost,
    origin,
    savingKrwVsOrigin,
    originSizes: o?.sizes && o.sizes.length > 0 ? o.sizes : null,
    observedAt: input.observedAt,
  };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * 🔵 같은 리스팅 키 — 기존 정규화기(`canonicalizeProductUrl` · 비식별 쿼리 제거)에 **`www.` 유무와
 *    끝 슬래시** 만 더 접는다. 🔴 새 정규화 규칙을 만들지 않는다 · 로케일 경로는 그대로(다른 시장).
 *    파싱이 안 되면 원문 그대로(접지 않는다).
 */
export function sameListingKey(url: string): string {
  try {
    const u = new URL(canonicalizeProductUrl(url));
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.protocol}//${host}${u.port ? `:${u.port}` : ""}${path}${u.search}`;
  } catch {
    return url;
  }
}
