import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { resolveBrand, stripShopifyLocalePrefix, normalizeUrl } from "@commerce/crawler";
import {
  computeBrandMarketProfile,
  isCurrencyRejectedPrice,
  type BrandMarketProfile,
  type PriceValidity,
} from "@commerce/pricing";
import { selectCostBasisOriginObservations } from "./price-observations";

/**
 * P-13A(대표님/CPO 지시, 2026-08-31) — 국내 동일상품이 없을 때, 같은 브랜드로
 * 정규화되는 다른 상품들의 "최신 SELLER_ORIGIN 관측값 중 판매 가능한 가격"을
 * 모아 BrandMarketProfile을 계산한다. 신규 집계 테이블 없이 매 요청 실시간
 * 계산이다(Single Source of Truth 원칙 — price_observations/product_snapshots가
 * 유일한 진실, 별도 테이블로 복제하면 P-12에서 겪은 "여러 가격이 서로 다른
 * 파이프라인에서 움직이는" 문제가 또 생긴다).
 *
 * CTO 1차 실측 검증(2026-08-31)에서 발견: 같은 실제 상품을 개발/테스트 중
 * 여러 번 재크롤링하면 product_snapshots에 별도 row가 여러 개 쌓인다(실측—
 * Bobo Choses "Stamp Bloom Denim Pants" 1개 상품이 snapshot 17개로 중복 저장돼
 * 있었다). snapshot 단위로 표본을 세면 이 중복이 표본 수/confidence를
 * 부풀린다 — sourceUrl(로케일 prefix 제거 후) 단위로 묶어 실제 서로 다른
 * 상품 개수만큼만 표본에 반영한다.
 */
interface SnapshotBrandRow {
  id: string;
  brand: string | null;
  sourceUrl: string | null;
  /** 🔴 D14(CPO 승인 2026-12-09) — 원상품 가격이 **통화 정책으로 거부된** 상품은
   *  그 판매처 관측도 원가 근거가 아니다. 브랜드 표본은 「같은 브랜드 다른 상품의
   *  원가」이므로 그 축이 여기서도 똑같이 필요하다 — 안 넣으면 상품 화면은 「원가
   *  확인 필요」인데 브랜드 중위가는 그 오염 금액을 표본으로 쓴다.
   *  🟢 workspace 전체를 끌어오지 않는다(위 주석과 같은 JSON path select 패턴). */
  priceValidity: PriceValidity | null;
}

interface PriceObservationRow {
  snapshot_id: string;
  price_krw: number | null;
  sale_price_krw: number | null;
  sold_out: boolean | null;
  /** GLOBAL-MARKET ③(CPO 지시, 2026-09-11) — 원가 근거 관측인지 구분하려고
   * 추가로 select한다. 이 표본은 "상품당 최신 SELLER_ORIGIN 1건"이라, 추가
   * 시장 행(en-de/en-int …)이 섞이면 같은 상품의 표본 가격이 실측 기준
   * ₩162,000(en-kr)에서 €84(en-int) 환산값으로 조용히 바뀐다. */
  source_label: string | null;
  checked_at: string;
}

/** exported for direct unit testing (CPO 2차 검증 항목 1/2) — 재크롤링/로케일
 * URL/쿼리스트링 변형이 같은 상품으로 묶이는지, 서로 다른 상품은 절대
 * 합쳐지지 않는지를 실제 프로덕션 코드 경로로 검증한다. */
export function productIdentityKey(sourceUrl: string | null, snapshotId: string): string {
  if (!sourceUrl) return `no-url:${snapshotId}`;
  try {
    return normalizeUrl(stripShopifyLocalePrefix(sourceUrl));
  } catch {
    return sourceUrl;
  }
}

export async function computeBrandMarketProfileFor(brandRaw: string | undefined): Promise<BrandMarketProfile | null> {
  const resolved = resolveBrand(brandRaw);
  if (!resolved) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  // workspace 전체(이미지 등 포함, 상품당 1MB+)를 끌어오지 않고 brand/sourceUrl
  // 값만 PostgREST JSON path select로 가볍게 조회한다.
  const { data: snapshots, error: snapErr } = await supabase
    .from("product_snapshots")
    .select(
      "id, brand:workspace->canonicalProduct->brand->>value, sourceUrl:workspace->canonicalProduct->>sourceUrl, priceValidity:workspace->canonicalProduct->>priceValidity",
    );
  if (snapErr || !snapshots) return null;

  const matching = (snapshots as SnapshotBrandRow[]).filter(
    (s) => s.brand && resolveBrand(s.brand)?.normalizedBrandKey === resolved.normalizedBrandKey,
  );
  if (matching.length === 0) return null;

  const snapshotIdsByProduct = new Map<string, string[]>();
  for (const s of matching) {
    const key = productIdentityKey(s.sourceUrl, s.id);
    const list = snapshotIdsByProduct.get(key) ?? [];
    list.push(s.id);
    snapshotIdsByProduct.set(key, list);
  }

  const { data: observations, error: obsErr } = await supabase
    .from("price_observations")
    .select("snapshot_id, price_krw, sale_price_krw, sold_out, source_label, checked_at")
    .in(
      "snapshot_id",
      matching.map((s) => s.id),
    )
    .eq("source", "SELLER_ORIGIN")
    .order("checked_at", { ascending: false });
  if (obsErr || !observations) return null;

  // 상품(snapshot)당 최신 관측 1건만 — 이미 checked_at desc로 정렬돼 있으니
  // 먼저 만난 것이 최신이다.
  //
  // GLOBAL-MARKET ③ — 원가 근거가 아닌 "추가 확인 시장" 행은 표본에서 뺀다.
  // 예전에는 SELLER_ORIGIN 행이 곧 원가였으므로 이 필터는 기존 데이터의
  // 결과를 바꾸지 않는다(과거 행의 source_label은 null 또는 KR_MARKET/ORIGIN_FX).
  //
  // GLOBAL-ORIGIN-PRICE-WIRING-1(CEO 지시, 2026-09-13) — 한 번의 확인이 원본가와
  // 한국 표시가를 둘 다 남기게 되면서 "먼저 만난 것"만으로는 부족해졌다: 두 행은
  // checked_at까지 같아 정렬이 순서를 보장하지 못한다. 상품별로 모아서
  // market-intelligence와 **같은 선택 규칙**을 적용한다 — 브랜드 시장 표본의
  // 가격과 그 상품 화면의 원가가 서로 다른 행을 가리키면 안 된다.
  const rowsBySnapshot = new Map<string, PriceObservationRow[]>();
  for (const row of observations as PriceObservationRow[]) {
    const list = rowsBySnapshot.get(row.snapshot_id) ?? [];
    list.push(row);
    rowsBySnapshot.set(row.snapshot_id, list);
  }
  /* 🔴 D14 — 통화 거부 상품의 snapshot id 집합. `matching` 은 이미 이 브랜드로
     좁혀진 목록이고, 거기서 상태만 읽는다(추가 조회 0). */
  const currencyRejectedSnapshotIds = new Set(
    matching.filter((s) => isCurrencyRejectedPrice(s.priceValidity)).map((s) => s.id),
  );
  const latestPerSnapshot = new Map<string, PriceObservationRow>();
  for (const [snapshotId, rows] of rowsBySnapshot) {
    const costBasis = selectCostBasisOriginObservations(
      rows.map((row) => ({ ...row, sourceLabel: row.source_label ?? null })),
      { canonicalPriceRejected: currencyRejectedSnapshotIds.has(snapshotId) },
    );
    if (costBasis[0]) latestPerSnapshot.set(snapshotId, costBasis[0]);
  }

  // 실제 상품(sourceUrl) 단위로 묶어, 같은 상품의 중복 snapshot 중 가장 최근
  // 관측 1건만 표본에 반영한다.
  const pricesKrw: number[] = [];
  for (const snapshotIds of snapshotIdsByProduct.values()) {
    let best: PriceObservationRow | null = null;
    for (const sid of snapshotIds) {
      const obs = latestPerSnapshot.get(sid);
      if (!obs) continue;
      if (!best || obs.checked_at > best.checked_at) best = obs;
    }
    if (!best) continue;
    // 품절 상품은 브랜드 시장 가격 분포에서 제외한다(P-12B와 같은 원칙 —
    // 지금 실제로 살 수 없는 가격을 시장가로 취급하지 않는다).
    if (best.sold_out === true) continue;
    const priceKrw = best.sale_price_krw ?? best.price_krw;
    if (priceKrw != null) pricesKrw.push(priceKrw);
  }

  return computeBrandMarketProfile(pricesKrw);
}
