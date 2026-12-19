import type { ShopifyStockEvidence } from "@commerce/crawler/src/shopify-js-stock";
import type { SourcingCostResult } from "./overseas-sourcing-cost";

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

export function selectStockProbeTargets(result: SourcingCostResult): { url: string; sizes: readonly string[] | null }[] {
  const unknownStock = new Set(result.excluded.filter((e) => e.reason === "AVAILABILITY_UNKNOWN").map((e) => e.url));
  return result.referenceOptions
    .filter((o) => o.source === "OVERSEAS_SAME_CANDIDATE" && unknownStock.has(o.url) && o.sizeCompatibility === "COMPATIBLE")
    .slice(0, MAX_STOCK_PROBES_PER_ANALYSIS)
    .map((o) => ({ url: o.url, sizes: o.sizes }));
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

/** 화면용 — 근거가 «이번 분석» 인지 «저장된 이전 분석» 인지, 그 뒤 실패한 시도가 있는지. */
export type SourcingStockEvidence = ShopifyStockEvidence & {
  origin: "THIS_ANALYSIS" | "SAVED";
  /** 근거보다 나중의 시도가 실패했으면 그 시도(아니면 null). */
  laterFailedAttempt: { observedAt: string; outcome: ShopifyStockEvidence["outcome"] } | null;
};

export function stockEvidenceForScreen(rec: StockEvidenceRecord, analysisObservedAt: string | null): SourcingStockEvidence {
  const basis = stockRecordBasis(rec);
  const later = rec.latest !== basis && rec.latest.observedAt > basis.observedAt;
  return {
    ...basis,
    origin: analysisObservedAt != null && basis.observedAt === analysisObservedAt ? "THIS_ANALYSIS" : "SAVED",
    laterFailedAttempt: later ? { observedAt: rec.latest.observedAt, outcome: rec.latest.outcome } : null,
  };
}
