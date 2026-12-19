import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_BREAKDOWN_INPUT, FIXED_RATES_TO_KRW, resolveOverseasShipping } from "@commerce/pricing";
import { evaluateOverseasSourcing } from "../overseas-sourcing-cost";
import { buildSourcingCostQuote } from "../sourcing-cost-quote";
import { PRODUCT_TO_ORIGIN, STEP4, originInput, recordedCandidates } from "./kids-recorded-sourcing-data";

/**
 * 🔵 KIDS MI SPRINT 14 조사 — 구매 가능성 근거를 «한 집합» 으로 다시 센다(측정 전용 · 운영 코드 0 · 호출 0).
 * 집합: 활성 원본 5개(S1·S2·S3·S5·S6)의 기록된 후보 전부(영구 제외 브랜드 제외 · 같은 키 중복 제거) = SPRINT 8 과 같은 28건.
 * 🔴 기록 시점 값이다(현재 재고/가격 아님). 🔴 판정은 그 기록의 시스템 판정 · GT 는 사람 판정(분리).
 */
type Row = (typeof STEP4.rows)[number] & { factsStatus?: string; fetchPath?: string };
const set = Object.keys(PRODUCT_TO_ORIGIN).flatMap((pid) =>
  recordedCandidates(pid).map((c) => {
    const row = (STEP4.rows as Row[]).find((r) => r.productId === pid && r.url === c.url)!;
    return { ...c, pid, factsStatus: row.factsStatus ?? null, fetchPath: row.fetchPath ?? null };
  }),
);
const count = <T,>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((o, x) => ((o[f(x)] = (o[f(x)] ?? 0) + 1), o), {});
const overseas = set.filter((c) => c.market === "OVERSEAS");
const same = overseas.filter((c) => c.verdict === "SAME");
const page = same.filter((c) => c.factsStatus === "OK");
const onSale = page.filter((c) => c.soldOut === false);
const priced = page.filter((c) => c.amount != null && c.currency && c.priceStatus === "VERIFIED_CURRENT");

const ship = resolveOverseasShipping({ overseasInbound: true, legacyFallbackKrw: DEFAULT_PRICE_BREAKDOWN_INPUT.shippingKrw });
const quote = (amount: number, currency: string) =>
  buildSourcingCostQuote({ amount, currency, breakdownInput: DEFAULT_PRICE_BREAKDOWN_INPUT, shippingKrw: ship.amountKrw!, shippingBasis: ship.basis as never, shippingLabel: ship.label, categoryProfileId: "KIDS_FASHION", rates: FIXED_RATES_TO_KRW });

describe("SPRINT 14 — 같은 28건 funnel", () => {
  it("28 → 해외 24 → 해외 SAME 10 → 상품 페이지 10 → 재고 확인 3(판매중 3) · 가격 검증 8 → 판매중+가격 3 → 한국 배송 확인 0", () => {
    expect(set.length).toBe(28);
    expect(count(set, (c) => c.market)).toEqual({ KR: 3, OVERSEAS: 24, UNKNOWN: 1 });
    expect(same.length).toBe(10);
    expect(count(same, (c) => c.gt)).toEqual({ SAME: 9, GT_CONFLICT_CROSS_ORIGIN: 1 });
    expect(page.length).toBe(10);
    expect(count(page, (c) => c.fetchPath ?? "-")).toEqual({ SHOPIFY_JSON: 10 });
    expect(page.filter((c) => c.soldOut != null).length).toBe(3);
    expect(onSale.length).toBe(3);
    expect(priced.length).toBe(8);
    expect(onSale.filter((c) => priced.includes(c)).length).toBe(3);
  });

  it("한국 배송 — 기록에 담는 칸도, 수집 코드도 없다(0 은 «미측정» 이다)", () => {
    expect(JSON.stringify(STEP4).toLowerCase()).not.toMatch(/shipping|delivery|배송/);
    const facts = readFileSync(join(__dirname, "../../../../../../../../packages/crawler/src/comparison-search/product-url-facts.ts"), "utf8");
    expect(facts).not.toMatch(/shipping/i);
    /** 🔵 SPRINT 14 구현 뒤 — schema.org 재고 값의 해석은 `offer-availability.ts` 한 곳이 소유한다(이 파일은 호출만 · `soldOut` 은 세우지 않는다). 이 단언은 «값 해석이 이 파일로 새어 들어오지 않는다» 를 지킨다. */
    expect(facts).not.toMatch(/InStock|OutOfStock/);
  });

  it("원가 비교의 «공식» 후보 = 정확히 재고가 확인된 판매처 — 재고 미확인이 SAME 을 «참고» 로 내린다", () => {
    const official: string[] = [];
    const reasons: Record<string, number> = {};
    for (const [pid, sid] of Object.entries(PRODUCT_TO_ORIGIN)) {
      const r = evaluateOverseasSourcing({ origin: originInput(sid), candidates: recordedCandidates(pid), quote, observedAt: "2026-12-17T00:00:00.000Z" });
      official.push(...r.options.map((o) => o.url));
      const refUrls = new Set(r.referenceOptions.map((o) => o.url));
      for (const x of r.excluded) if (refUrls.has(x.url)) reasons[x.reason] = (reasons[x.reason] ?? 0) + 1;
    }
    expect(official.sort()).toEqual(onSale.map((c) => c.url).sort());
    expect(reasons).toEqual({ AVAILABILITY_UNKNOWN: 3 });
    /** 해외 SAME 상품 페이지 10건의 행방 — 공식 3 · 참고(재고 미확인) 3 · 나머지 4 는 제외 사유를 따로 센다. */
    const excludedSame: Record<string, number> = {};
    for (const [pid, sid] of Object.entries(PRODUCT_TO_ORIGIN)) {
      const r = evaluateOverseasSourcing({ origin: originInput(sid), candidates: recordedCandidates(pid), quote, observedAt: "2026-12-17T00:00:00.000Z" });
      const refUrls = new Set(r.referenceOptions.map((o) => o.url));
      for (const x of r.excluded) if (!refUrls.has(x.url) && page.some((c) => c.url === x.url)) excludedSame[x.reason] = (excludedSame[x.reason] ?? 0) + 1;
    }
    expect(excludedSame).toEqual({ PRICE_UNVERIFIED: 2, NO_EXCHANGE_RATE: 2 });
  });
});
