import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { resolveDomesticAggregationBasis } from "../domestic-price-aggregation-basis";
import type { SourcingCandidateInput } from "../overseas-sourcing-cost";
import { isExcludedFromActiveEvaluation } from "./active-evaluation-scope";

/**
 * 🔵 KIDS 소싱 측정 공용 — 저장소의 «실제 수집 기록» 을 소싱 평가 입력으로 바꾼다(SPRINT 5 테스트에서 꺼냈다 · 동작 동일).
 *   원본 5개  fixtures/wu-059-gt-facts.json `origins`(영구 제외 브랜드 원본 S4 미포함)
 *   후보      docs/identity-gt-master/STEP4-EVIDENCE.json `identity`(운영 판정 산출 그대로)
 */
const ROOT = resolve(__dirname, "../../../../../../../..");
export type Identity = {
  title?: string;
  market?: string;
  matchTruth?: string | null;
  priceAmount?: number | null;
  priceCurrency?: string | null;
  priceStatus?: string | null;
  priceTier?: string | null;
  crossSellerVerdict?: string | null;
  crossSellerBlockers?: ({ blocker?: string } | string)[] | null;
  soldOut?: boolean | null;
};
export const STEP4 = JSON.parse(readFileSync(join(ROOT, "docs/identity-gt-master/STEP4-EVIDENCE.json"), "utf8")) as {
  rows: { productId: string; key: string; url: string; domain: string; CEO_GT: string; identity?: Identity; fields?: Record<string, { state: string; collected: unknown }> }[];
};
export const WU059 = JSON.parse(readFileSync(join(__dirname, "fixtures/wu-059-gt-facts.json"), "utf8")) as {
  origins: Record<string, { canonicalProduct: { sourceUrl: string; price: { value: { amount: number; currency: string } }; variants?: { stockQuantity?: number | null }[]; optionGroups?: { name: string; values: string[] }[] } }>;
};

/** STEP4 상품 번호 ↔ 활성 원본(영구 제외 브랜드 원본 PRODUCT-05 · 원본 없는 01·08 제외). */
export const PRODUCT_TO_ORIGIN: Record<string, string> = { "PRODUCT-03": "S1", "PRODUCT-02": "S2", "PRODUCT-04": "S3", "PRODUCT-06": "S5", "PRODUCT-07": "S6" };

export const blockerNames = (bs: Identity["crossSellerBlockers"]) => (bs ?? []).map((b) => (typeof b === "string" ? b : b.blocker ?? ""));

export function recordedCandidates(productId: string): (SourcingCandidateInput & { gt: string })[] {
  const out: (SourcingCandidateInput & { gt: string })[] = [];
  const seen = new Set<string>();
  for (const r of STEP4.rows) {
    if (r.productId !== productId || !r.identity?.crossSellerVerdict) continue;
    /** 🔴 영구 제외 후보는 운영 술어 그대로 뺀다(활성 평가 범위 owner). */
    if (isExcludedFromActiveEvaluation({ url: r.url, candidate: { brand: null, title: r.identity.title ?? "", sourceUrl: r.url } })) continue;
    if (seen.has(r.key)) continue;
    seen.add(r.key);
    const i = r.identity;
    out.push({
      domain: r.domain,
      url: r.url,
      market: i.market ?? "UNKNOWN",
      currency: i.priceCurrency ?? null,
      amount: i.priceAmount ?? null,
      verdict: i.crossSellerVerdict ?? null,
      /** 🔴 기록에 근거 분류 칸이 없다 ⟹ 운영 owner 로 다시 낸다(품번 근거 축 정보 없음 · 그 한계를 문서에 적는다). */
      aggregationBasis: resolveDomesticAggregationBasis({
        matchTruth: (i.matchTruth ?? null) as never,
        crossSellerVerdict: i.crossSellerVerdict ?? null,
        judgementBlockers: blockerNames(i.crossSellerBlockers),
      }),
      priceTier: i.priceTier ?? null,
      priceStatus: i.priceStatus ?? null,
      blockers: blockerNames(i.crossSellerBlockers),
      soldOut: i.soldOut ?? null,
      /** 기록의 사이즈 칸(실제 페이지에서 수집된 경우만 · 「a | b」 형식). */
      sizes: r.fields?.size?.state?.startsWith("A") ? String(r.fields.size.collected).split("|").map((x) => x.trim()).filter(Boolean) : null,
      gt: r.CEO_GT,
    });
  }
  return out;
}

export function originInput(sid: string) {
  const c = WU059.origins[sid]!.canonicalProduct;
  const { amount, currency } = c.price.value;
  const stocks = (c.variants ?? []).map((v) => v.stockQuantity).filter((n): n is number => typeof n === "number");
  const sizes = (c.optionGroups ?? []).find((g) => /size|사이즈/i.test(g.name))?.values ?? null;
  return { url: c.sourceUrl, currency, amount, costComputable: true, soldOut: stocks.length === 0 ? null : !stocks.some((n) => n > 0), sizes };
}
