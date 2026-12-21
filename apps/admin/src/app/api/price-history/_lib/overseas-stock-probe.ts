import { shopifyJsUrlFor, type ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";
import { normalizeSizeLabel, type SourcingCostResult } from "./overseas-sourcing-cost";

/**
 * 🔵🔵 KIDS MI SPRINT 16 — 해외 SAME 판매처 재고 확인(요청 대상 선정 · 결과 해석). 순수.
 *
 * 🔴 요청은 «재고만 확인되면 공식 비교 후보가 될 수 있는» 후보에만 간다:
 *    참고 후보 중 제외 사유가 정확히 `AVAILABILITY_UNKNOWN` 이고 사이즈 호환이 `COMPATIBLE` 인 것.
 *    (동일상품 SAME · 가격 검증 · 통화 · 환율은 그 분류에 이미 통과해 있다.)
 * 🔴 결과는 해외 원가 비교 입력(`soldOut` 맵)에만 들어간다 — 후보의 `soldOut` 칸 · Identity ·
 *    국내 가격 집계 · 국내 등록부는 이 파일을 읽지 않는다.
 */
export const MAX_STOCK_PROBES_PER_ANALYSIS = 5;

export type OverseasStockProbe = (url: string, sizes: readonly string[] | null, observedAt: string) => Promise<ShopifyStockEvidence>;

/**
 * 🔵 P1-B E-3(CPO 2026-12-20) — 참고 후보마다 «재고 확인을 왜 하는가 / 왜 안 하는가».
 *    전까지는 사이즈 선택지가 이미 수집된(`COMPATIBLE`) 후보만 요청했다 — 실측(2026-12-20 E2E 5건) **0회**.
 *    사이즈 선택지를 못 읽은 후보는 «사이즈 미확인» 으로 남아 영영 확인되지 않았다.
 *    🟢 이제 사이즈 선택지가 없는 후보도 요청한다 — Shopify `.js` 응답의 변형 옵션이 그 선택지다.
 */
export type StockProbeDecision =
  | "PROBE"
  /** 이미 재고 근거가 있다(수량·HTML) — 요청하지 않는다(수량 우선). */
  | "STOCK_ALREADY_KNOWN"
  /** 판매처 사이즈가 원상품 사이즈와 겹치지 않는다 — 재고를 알아도 공식 후보가 될 수 없다. */
  | "SIZE_NO_OVERLAP"
  /** 원상품 사이즈를 모른다 — 옵션을 맞출 기준이 없다. */
  | "ORIGIN_SIZES_UNKNOWN"
  /** Shopify `.js` 주소를 만들 수 없는 판매처 — 요청하지 않는다(UNKNOWN 유지). */
  | "UNSUPPORTED_SITE"
  /** 분석당 상한 초과. */
  | "OVER_LIMIT";

export interface StockProbePlanItem {
  url: string;
  domain: string;
  decision: StockProbeDecision;
}

export function planStockProbes(result: SourcingCostResult): StockProbePlanItem[] {
  const unknownStock = new Set(result.excluded.filter((e) => e.reason === "AVAILABILITY_UNKNOWN").map((e) => e.url));
  let probes = 0;
  return result.referenceOptions
    .filter((o) => o.source === "OVERSEAS_SAME_CANDIDATE")
    .map((o) => {
      const base = { url: o.url, domain: o.domain };
      if (!unknownStock.has(o.url)) return { ...base, decision: "STOCK_ALREADY_KNOWN" as const };
      if (o.sizeCompatibility === "NO_OVERLAP_FOUND") return { ...base, decision: "SIZE_NO_OVERLAP" as const };
      if (!result.originSizes) return { ...base, decision: "ORIGIN_SIZES_UNKNOWN" as const };
      /** 🔴 COMPATIBLE 이거나 «판매처 사이즈 미수집» 이어야 한다(UNKNOWN 인데 sizes 가 있으면 겹침 판단이 끝난 것). */
      if (!(o.sizeCompatibility === "COMPATIBLE" || (o.sizeCompatibility === "UNKNOWN" && !o.sizes))) {
        return { ...base, decision: "SIZE_NO_OVERLAP" as const };
      }
      if (!shopifyJsUrlFor(o.url)) return { ...base, decision: "UNSUPPORTED_SITE" as const };
      if (probes >= MAX_STOCK_PROBES_PER_ANALYSIS) return { ...base, decision: "OVER_LIMIT" as const };
      probes += 1;
      return { ...base, decision: "PROBE" as const };
    });
}

export function selectStockProbeTargets(result: SourcingCostResult): { url: string; sizes: readonly string[] | null }[] {
  const plan = new Map(planStockProbes(result).map((p) => [p.url, p.decision]));
  return result.referenceOptions
    .filter((o) => plan.get(o.url) === "PROBE")
    .map((o) => ({ url: o.url, sizes: o.sizes }));
}

/**
 * 🔵 P1-B E-3 — 변형 옵션에서 사이즈 선택지를 꺼낸다(옵션 축이 «하나» 일 때만).
 *    🔴 축이 둘 이상(사이즈×색상)이면 어떤 값이 사이즈인지 단정하지 않는다 → null.
 */
export function sizesFromShopifyStock(ev: Pick<ShopifyStockEvidence, "outcome" | "variants"> | null | undefined): string[] | null {
  if (!ev || ev.outcome !== "OK" || ev.variants.length === 0) return null;
  if (!ev.variants.every((v) => v.options.length === 1)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of ev.variants) {
    const k = normalizeSizeLabel(v.options[0]!);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(v.options[0]!);
  }
  return out.length > 0 ? out : null;
}

/**
 * 🔵 P1-B E-3 — **원상품 사이즈와 정확히 맞는 변형** 의 재고만 본다(상품 전체 재고가 아니다).
 *    매칭 = `normalizeSizeLabel` 동일(사이즈 호환 판정과 같은 규칙) · 옵션 축 하나일 때만.
 *    맞는 변형 중 하나라도 재고 있음 ⟹ false · 맞는 변형 전부 품절 ⟹ true · 그 외 ⟹ null(UNKNOWN).
 * 🔴 다른 사이즈의 재고로 «판매중» 을 만들지 않는다 · 모르면 판매중으로 바꾸지 않는다.
 */
export function soldOutForOriginSizes(
  ev: Pick<ShopifyStockEvidence, "outcome" | "variants"> | null | undefined,
  originSizes: readonly string[] | null,
): boolean | null {
  if (!ev || ev.outcome !== "OK" || !originSizes || originSizes.length === 0) return null;
  if (!ev.variants.every((v) => v.options.length === 1)) return null;
  const want = new Set(originSizes.map(normalizeSizeLabel).filter(Boolean));
  const hits = ev.variants.filter((v) => want.has(normalizeSizeLabel(v.options[0]!)));
  if (hits.length === 0) return null;
  if (hits.some((v) => v.state === "IN_STOCK")) return false;
  if (hits.every((v) => v.state === "OUT_OF_STOCK")) return true;
  return null;
}

/** 상품 단위 상태 → 원가 비교의 품절 입력. 🔴 UNKNOWN 은 null(판매중으로 바꾸지 않는다). */
export function soldOutFromShopifyStock(ev: Pick<ShopifyStockEvidence, "productState"> | null | undefined): boolean | null {
  if (ev?.productState === "IN_STOCK") return false;
  if (ev?.productState === "OUT_OF_STOCK") return true;
  return null;
}

/* ═══════════════ 🔵🔵 KIDS MI SPRINT 17 — 재고 근거 영속화(candidate_reviews.stock_evidence · migration 087) ═══════════════
 * 저장 단위 = 후보 1행에 레코드 1개:
 *   latest       가장 최근 «시도» 의 결과(실패 포함) — 언제·무엇이 일어났는지
 *   lastSuccess  가장 최근 «응답을 읽은»(outcome OK) 결과 — 분류에 쓰는 근거
 * 🔴 합치기는 «수집 시각» 으로만 고른다 — 늦게 도착한 오래된 결과가 새 결과를 덮지 않는다(순서·중복 실행 무관 · 멱등).
 * 🔴 최근 시도가 실패하면 이전 성공 근거를 쓰되 «최근 시도 실패» 를 같이 적는다(오래된 근거와 최신 근거 구분).
 */
export interface StockEvidenceRecord {
  schema: 1;
  latest: ShopifyStockEvidence;
  lastSuccess: ShopifyStockEvidence | null;
}

const newer = (a: ShopifyStockEvidence | null, b: ShopifyStockEvidence | null): ShopifyStockEvidence | null => {
  if (!a) return b;
  if (!b) return a;
  return b.observedAt > a.observedAt ? b : a;
};

/** 두 레코드 → 하나(교환·멱등). */
export function combineStockRecords(a: StockEvidenceRecord | null, b: StockEvidenceRecord | null): StockEvidenceRecord | null {
  if (!a) return b;
  if (!b) return a;
  return { schema: 1, latest: newer(a.latest, b.latest)!, lastSuccess: newer(a.lastSuccess, b.lastSuccess) };
}

/** 기존 레코드 + 새 시도 1건. */
export function mergeStockEvidenceRecord(prev: StockEvidenceRecord | null, next: ShopifyStockEvidence): StockEvidenceRecord {
  return combineStockRecords(prev, { schema: 1, latest: next, lastSuccess: next.outcome === "OK" ? next : null })!;
}

const STATES = new Set(["IN_STOCK", "OUT_OF_STOCK", "UNKNOWN"]);
function isEvidence(x: unknown): x is ShopifyStockEvidence {
  const e = x as Partial<ShopifyStockEvidence> | null;
  return (
    !!e &&
    typeof e === "object" &&
    e.source === "SHOPIFY_JS" &&
    typeof e.observedAt === "string" &&
    typeof e.outcome === "string" &&
    STATES.has(e.productState as string) &&
    Array.isArray(e.variants) &&
    Array.isArray(e.sizes)
  );
}

/** DB 값 → 레코드. 🔴 모양이 다르면 null(근거 없음) — 추정해서 고치지 않는다. */
export function parseStockEvidenceRecord(raw: unknown): StockEvidenceRecord | null {
  const r = raw as Partial<StockEvidenceRecord> | null;
  if (!r || typeof r !== "object" || r.schema !== 1 || !isEvidence(r.latest)) return null;
  if (r.lastSuccess != null && (!isEvidence(r.lastSuccess) || r.lastSuccess.outcome !== "OK")) return null;
  return { schema: 1, latest: r.latest, lastSuccess: r.lastSuccess ?? null };
}

/** 분류에 쓰는 근거 = 마지막 성공(없으면 마지막 시도). */
export function stockRecordBasis(rec: StockEvidenceRecord): ShopifyStockEvidence {
  return rec.lastSuccess ?? rec.latest;
}

/**
 * 🔴 WEEK-CLOSE(CPO 2026-12-21) — **재고 근거 유효기간 3일.**
 *    🔴🔴 이 값은 관측 데이터에서 도출한 «통계적» 유효기간이 **아니다** — 출시 초기의 보수적
 *    «운영 안전 기준»(임시)이다. 실측(원상품 재관측 197쌍 · 상태 변화 0 · 3일 초과 간격 11쌍)으로는
 *    3/7/14일 어느 것도 입증되지 않았다. 운영 실측이 쌓이면 재평가한다.
 *    3일을 넘은 근거는 «현재 재고» 판정에 쓰지 않는다(UNKNOWN) · 기록은 지우지 않는다.
 */
export const STOCK_EVIDENCE_VALIDITY_MS = 3 * 24 * 60 * 60 * 1000;

export function isStockEvidenceFresh(observedAt: string, now: string): boolean {
  const at = Date.parse(observedAt);
  const ref = Date.parse(now);
  if (!Number.isFinite(at) || !Number.isFinite(ref)) return false;
  return ref - at <= STOCK_EVIDENCE_VALIDITY_MS;
}

/** 현재 재고 판정에 쓸 수 있는 근거 — 성공 근거이고 3일 이내일 때만. 아니면 null(UNKNOWN). */
export function freshStockBasis(rec: StockEvidenceRecord, now: string): ShopifyStockEvidence | null {
  const basis = rec.lastSuccess;
  return basis && basis.outcome === "OK" && isStockEvidenceFresh(basis.observedAt, now) ? basis : null;
}

/** 화면용 — 근거가 «이번 분석» 인지 «저장된 이전 분석» 인지, 그 뒤 실패한 시도가 있는지. */
export type SourcingStockEvidence = ShopifyStockEvidence & {
  origin: "THIS_ANALYSIS" | "SAVED";
  /** 근거보다 나중의 시도가 실패했으면 그 시도(아니면 null). */
  laterFailedAttempt: { observedAt: string; outcome: ShopifyStockEvidence["outcome"] } | null;
  /** 🔴 WEEK-CLOSE — 근거가 유효기간(3일 · 임시 운영 기준)을 넘었는가. 넘으면 현재 재고는 UNKNOWN. */
  stale?: boolean;
  /**
   * 🔴 WEEK-CLOSE — 셀러(원상품) 사이즈와 «정확히» 맞는 변형 기준 판정.
   *    UNCONFIRMED = 맞는 사이즈 근거가 없다 ⟹ 상품 단위 판매중이어도 「판매중(사이즈 미확인)」.
   */
  sellerSizeState?: "IN_STOCK" | "OUT_OF_STOCK" | "UNCONFIRMED";
};

export function stockEvidenceForScreen(
  rec: StockEvidenceRecord,
  analysisObservedAt: string | null,
  policy?: { now: string; originSizes: readonly string[] | null },
): SourcingStockEvidence {
  const basis = stockRecordBasis(rec);
  const later = rec.latest !== basis && rec.latest.observedAt > basis.observedAt;
  const fresh = policy ? freshStockBasis(rec, policy.now) : null;
  const sizeVerdict = fresh && policy ? soldOutForOriginSizes(fresh, policy.originSizes) : null;
  return {
    ...basis,
    origin: analysisObservedAt != null && basis.observedAt === analysisObservedAt ? "THIS_ANALYSIS" : "SAVED",
    laterFailedAttempt: later ? { observedAt: rec.latest.observedAt, outcome: rec.latest.outcome } : null,
    ...(policy
      ? {
          stale: basis.outcome === "OK" && !isStockEvidenceFresh(basis.observedAt, policy.now),
          sellerSizeState: sizeVerdict === false ? "IN_STOCK" : sizeVerdict === true ? "OUT_OF_STOCK" : "UNCONFIRMED",
        }
      : {}),
  };
}
