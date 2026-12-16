import type { ProductFacts } from "@commerce/shared";
import { withConfidence, type ComparisonCandidate, type ComparisonQuery } from "@commerce/crawler";
import { matchEvidenceClass } from "@commerce/crawler/src/comparison-search/match-truth-rank";
import { attachMatchTruth } from "../../../domestic-price-sources/_lib/attach-match-truth";
import { domesticAggregationEligibility, resolveDomesticAggregationProvenance } from "../domestic-price-aggregation-basis";

/**
 * 🔵 CORE MI SPRINT 2·3 공용 — **운영 판정 경로를 그대로 부르는** 쌍 판정 도우미.
 *
 * 순서는 운영과 같다: `withConfidence`(WU-037 교차시장 브랜드 확인 포함) → `attachMatchTruth`
 * → `resolveDomesticAggregationProvenance`(run-domestic-price-check 와 같은 입력) →
 * `matchEvidenceClass` · `domesticAggregationEligibility`.
 * 🔴 판정 규칙을 여기서 새로 만들지 않는다 — 운영 함수를 부르기만 한다(Sprint 2 에서 옮겨 왔다 · 동작 불변).
 * 🔴 상세 페이지 fetch 는 호출하는 쪽이 `fetch` 를 stub 해서 정한다(측정 불가 / HTML 재생).
 */
export type PairJudgement = {
  verdict: string | null;
  blockers: string[];
  identityBasis: string | null;
  matchTruth: string | null;
  evidenceClass: string | null;
  basis: string;
  eligibility: string;
};

export async function judge(origin: ProductFacts, cand: ProductFacts, domain: string): Promise<PairJudgement> {
  const query: ComparisonQuery = { title: origin.title, brand: origin.brand ?? undefined, sourceUrl: origin.sourceUrl, facts: origin };
  const c: ComparisonCandidate = { title: cand.title, url: cand.sourceUrl, price: null, imageUrl: null, confidence: 0, facts: cand } as ComparisonCandidate;
  const [scored] = withConfidence(query, [c]);
  const [res] = await attachMatchTruth(
    [{ shopId: "s", shopName: domain, domain, status: "ok", candidates: [scored] }] as never,
    origin.brandModelCode ?? null,
    origin.colorText ?? null,
    origin.brand ?? null,
  );
  const r = res.candidates[0] as ComparisonCandidate & Record<string, unknown>;
  const blockers = ((r.crossSellerBlockers as { blocker: string }[] | undefined) ?? []).map((b) => b.blocker);
  const prov = resolveDomesticAggregationProvenance({
    matchTruth: (r.matchTruth as never) ?? null,
    verified: false,
    axes: (r.crossSellerAxes as never) ?? null,
    judgementBlockers: (r.crossSellerBlockers as never) ?? null,
    identityBasis: (r.crossSellerIdentityBasis as never) ?? null,
    crossSellerVerdict: (r.crossSellerVerdict as string) ?? null,
  });
  return {
    verdict: (r.crossSellerVerdict as string) ?? null,
    blockers,
    identityBasis: (r.crossSellerIdentityBasis as string) ?? null,
    matchTruth: (r.matchTruth as string) ?? null,
    evidenceClass: matchEvidenceClass({ matchTruth: r.matchTruth as never, crossSellerVerdict: r.crossSellerVerdict as string, aggregationBasis: prov.basis }),
    basis: prov.basis,
    eligibility: domesticAggregationEligibility(prov.basis),
  };
}
