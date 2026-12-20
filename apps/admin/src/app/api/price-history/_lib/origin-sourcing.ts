import {
  normalizeSourceDomain,
  type DomesticSourceEligibility,
  type DomesticSourceRegistryRow,
} from "../../domestic-price-sources/_lib/domestic-price-source";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 P1-A E-1(CPO 결정 2026-12-20) — **원상품을 «어디서» 들여오는가.** 순수 함수.
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 전까지의 판정(`isDomesticSourcedProduct`)은 「원상품 호스트가 국내 판매처 등록부에 있는가」
 *    하나였다. 등록부는 **국내 가격 비교 대상 목록** 이지 소싱 국가의 근거가 아니다.
 *    실측(2026-12-20): `bobochoses.com`(등록부 «Bobo Choses Korea(공식)» · `seller_type=GLOBAL`)
 *    원상품 스냅샷 **170개** 가 국내 소싱으로 분류돼 해외 원가·재고 확인·해외물류비 축이 통째로
 *    생략됐다. 그 원상품의 원가 관측은 판매처 국가 **ES** · 통화 **EUR** 를 적고 있었다.
 *
 * ── 판정 순서(CPO 규칙) ────────────────────────────────────────────────────
 * ① **원상품 판매처의 실제 국가**(원가 관측 `market_country` — 판매처가 스스로 선언한 국가)
 *    전부 KR ⟹ DOMESTIC · KR 이 없다 ⟹ OVERSEAS · 섞였다 ⟹ UNKNOWN
 * ② 국가 근거가 없으면 등록부의 **판매처 국가 속성**(`seller_type`)만 본다 — 존재 사실이 아니다.
 *    `DOMESTIC` 이고 `GLOBAL` 표시가 없다 ⟹ DOMESTIC · 그 외 ⟹ **UNKNOWN**(국내로 강제하지 않는다)
 * ③ 등록부에 없다 ⟹ OVERSEAS(기존 기본값 그대로 — 모르는 곳을 국내로 열지 않는다)
 *
 * 🔴 통화로 판별하지 않는다 — 해외 판매처가 원화로 표시하는 경우가 실재한다(Bobo `/en-kr` ₩).
 * 🔴 국내 가격 비교 자격(`judgeDomesticMarketEligibility`)과 **다른 질문** 이다 — 그 함수를 고치지 않는다.
 */
export type OriginSourcing = "DOMESTIC" | "OVERSEAS" | "UNKNOWN";

export type OriginSourcingBasis =
  | "ORIGIN_COUNTRY"
  | "ORIGIN_COUNTRY_MIXED"
  | "REGISTRY_DOMESTIC_SELLER"
  | "REGISTRY_SELLER_NOT_DOMESTIC"
  | "NOT_REGISTERED"
  | "REGISTRY_UNAVAILABLE"
  | "INVALID_URL";

export interface OriginSourcingResult {
  sourcing: OriginSourcing;
  basis: OriginSourcingBasis;
  /** 근거로 쓴 판매처 국가(대문자 · 중복 제거). 없으면 빈 배열. */
  countries: string[];
}

function hostOf(url: string): string | null {
  try {
    const h = normalizeSourceDomain(new URL(url).hostname);
    return h || null;
  } catch {
    return null;
  }
}

export function classifyOriginSourcing(input: {
  sourceUrl: string;
  originCountries: readonly (string | null | undefined)[];
  registry: DomesticSourceEligibility;
}): OriginSourcingResult {
  const countries = [
    ...new Set(input.originCountries.map((c) => (c ?? "").trim().toUpperCase()).filter((c) => c.length > 0)),
  ];
  if (countries.length > 0) {
    if (countries.every((c) => c === "KR")) return { sourcing: "DOMESTIC", basis: "ORIGIN_COUNTRY", countries };
    if (!countries.includes("KR")) return { sourcing: "OVERSEAS", basis: "ORIGIN_COUNTRY", countries };
    return { sourcing: "UNKNOWN", basis: "ORIGIN_COUNTRY_MIXED", countries };
  }
  const host = hostOf(input.sourceUrl);
  if (!host) return { sourcing: "OVERSEAS", basis: "INVALID_URL", countries };
  if (!input.registry.available) return { sourcing: "OVERSEAS", basis: "REGISTRY_UNAVAILABLE", countries };
  /** 서브도메인도 같은 판매처다 — 🔴 접미사 경계를 지킨다(`notlooxloo.com` ≠ `looxloo.com`). */
  const rows: DomesticSourceRegistryRow[] = [];
  for (const [domain, list] of input.registry.byDomain) {
    if (host === domain || host.endsWith(`.${domain}`)) rows.push(...list);
  }
  if (rows.length === 0) return { sourcing: "OVERSEAS", basis: "NOT_REGISTERED", countries };
  const declaredDomestic =
    rows.some((r) => r.seller_type === "DOMESTIC") &&
    !rows.some((r) => r.seller_type === "GLOBAL" || r.source_type === "GLOBAL");
  return declaredDomestic
    ? { sourcing: "DOMESTIC", basis: "REGISTRY_DOMESTIC_SELLER", countries }
    : { sourcing: "UNKNOWN", basis: "REGISTRY_SELLER_NOT_DOMESTIC", countries };
}
