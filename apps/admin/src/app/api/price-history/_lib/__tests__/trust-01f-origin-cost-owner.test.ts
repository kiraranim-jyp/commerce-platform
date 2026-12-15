/**
 * 🔴🔴 TRUST-01F(CPO 확정 2026-12-15) — 원가 판정 단일 owner `resolveOriginCostStatus`.
 *
 * 최종 정책: 실제 최신 원가 관측으로 검증되지 않은 상품은 모두 UNRESOLVED.
 * 정적 스냅샷 가격으로 VERIFIED 를 만드는 경로는 없다. 조회 실패는 「관측 0건」과 다르다.
 *
 * A 순수 owner · B 배선(MI · compute-readiness 가 같은 owner 를 부른다) ·
 * C CONTROL(운영 읽기 전용 덤프 재현 — 덤프가 있을 때만).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveOriginCostStatus } from "../price-observations";

type Row = {
  id?: string;
  sourceLabel: string | null;
  checkedAt: string;
  currency?: string | null;
  soldOut?: boolean | null;
  priceKrw?: number | null;
  salePriceKrw?: number | null;
};
const T1 = "2026-12-01T00:00:00.000Z";
const T2 = "2026-12-10T00:00:00.000Z";
const fx = (o: Partial<Row> = {}): Row => ({
  id: "fx-" + (o.checkedAt ?? T2),
  sourceLabel: "ORIGIN_FX",
  checkedAt: T2,
  currency: "EUR",
  soldOut: false,
  priceKrw: 100000,
  salePriceKrw: null,
  ...o,
});
const krm = (o: Partial<Row> = {}): Row => ({ ...fx(o), id: "kr-" + (o.checkedAt ?? T2), sourceLabel: "KR_MARKET", currency: "KRW", ...o });

describe("A. 단일 owner — VERIFIED 는 최신 판매중 + 가격 있음일 때만", () => {
  it("A-1 정상 조회 + 0건 → NO_OBSERVATION", () => {
    const r = resolveOriginCostStatus({ records: [], lookupFailed: false });
    expect([r.status, r.reason, r.costRecord]).toEqual(["UNRESOLVED", "NO_OBSERVATION", null]);
  });
  it("A-2 조회 실패 → LOOKUP_FAILED (0건과 다르다)", () => {
    const r = resolveOriginCostStatus({ records: [], lookupFailed: true });
    expect([r.status, r.reason]).toEqual(["UNRESOLVED", "LOOKUP_FAILED"]);
  });
  it("A-2b 조회 실패면 행이 와도 VERIFIED 가 되지 않는다", () => {
    const r = resolveOriginCostStatus({ records: [fx()], lookupFailed: true });
    expect(r.reason).toBe("LOOKUP_FAILED");
    expect(r.costRecord).toBeNull();
  });
  it("A-3 최신 원가 행 품절 → LATEST_SOLD_OUT · 원가 값 없음 · 이력은 추세용으로 남는다", () => {
    const r = resolveOriginCostStatus({ records: [fx({ soldOut: true }), fx({ checkedAt: T1 })], lookupFailed: false });
    expect([r.status, r.reason, r.costRecord]).toEqual(["UNRESOLVED", "LATEST_SOLD_OUT", null]);
    expect(r.costBasisHistory).toHaveLength(2);
    expect(r.evidenceObservationIds).toEqual([]);
  });
  it("A-3b 과거에 판매중 관측이 있어도 최신이 품절이면 UNRESOLVED(과거 가격 대체 금지)", () => {
    const r = resolveOriginCostStatus({ records: [fx({ soldOut: true }), fx({ checkedAt: T1, soldOut: false })], lookupFailed: false });
    expect(r.status).toBe("UNRESOLVED");
  });
  it("A-4 최신 행에 가격 없음 → LATEST_NO_PRICE", () => {
    const r = resolveOriginCostStatus({ records: [fx({ priceKrw: null, salePriceKrw: null })], lookupFailed: false });
    expect(r.reason).toBe("LATEST_NO_PRICE");
  });
  it("A-5 최신 확인 묶음이 한국 표시가뿐 → SOURCE_PRICE_NOT_VERIFIED · 이력 비움", () => {
    const r = resolveOriginCostStatus({ records: [krm(), fx({ checkedAt: T1 })], lookupFailed: false });
    expect([r.reason, r.costBasisHistory.length]).toEqual(["SOURCE_PRICE_NOT_VERIFIED", 0]);
  });
  it("A-6 최신 판매중 + 가격 → VERIFIED · 근거는 최신 묶음의 관측 id", () => {
    const r = resolveOriginCostStatus({ records: [fx(), krm(), fx({ checkedAt: T1, soldOut: true })], lookupFailed: false });
    expect([r.status, r.reason]).toEqual(["VERIFIED", null]);
    expect(r.costRecord?.priceKrw).toBe(100000);
    expect(r.evidenceObservationIds).toEqual(["fx-" + T2]);
  });
  it("A-7 할인가가 있어도 판매중이면 VERIFIED", () => {
    const r = resolveOriginCostStatus({ records: [fx({ priceKrw: null, salePriceKrw: 90000 })], lookupFailed: false });
    expect(r.status).toBe("VERIFIED");
  });
  it("A-8 판정 owner 는 정적 가격(상품 가격) 입력을 아예 받지 않는다", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "price-observations.ts"), "utf8");
    const body = src.slice(src.indexOf("export function resolveOriginCostStatus"));
    const sig = body.slice(0, body.indexOf("{", body.indexOf("input:")) + 200);
    expect(sig).not.toMatch(/product|priceValidity|sourceUrl|STATIC/);
  });
});

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (rel: string) => strip(fs.readFileSync(path.join(__dirname, "..", rel), "utf8"));

describe("B. 배선 — MI 와 compute-readiness 는 같은 owner 를 부른다", () => {
  const mi = read("market-intelligence.ts");
  const cr = read("../../snapshots/_lib/compute-readiness.ts");
  it("B-1 둘 다 resolveOriginCostStatus 를 부르고 조회 실패를 lookupFailed 로 넘긴다", () => {
    for (const src of [mi, cr]) {
      expect(src).toMatch(
        /resolveOriginCostStatus\(\{\s*records:\s*(?:originResult\.records|originRecords),\s*lookupFailed:\s*!originResult\.ok\s*\}\)/,
      );
    }
    // originRecords 는 같은 조회 결과의 records 다(다른 출처가 끼지 않는다)
    expect(mi).toMatch(/const originRecords = originResult\.records;/);
    for (const src of [mi, cr]) {
      expect(src).toMatch(/getPriceHistoryResult\(snapshotId, "SELLER_ORIGIN"\)/);
    }
  });
  it("B-2 둘 다 실패를 삼키는 getPriceHistory( 를 쓰지 않는다(6 호출부 전부 Result)", () => {
    for (const src of [mi, cr]) {
      expect(src).not.toMatch(/\bgetPriceHistory\(/);
      expect((src.match(/getPriceHistoryResult\(snapshotId,/g) ?? []).length).toBe(3);
    }
  });
  it("B-3 원가 값은 owner 가 고른 행에서만 나온다(복제 판정 0)", () => {
    for (const src of [mi, cr]) {
      expect(src).toMatch(/costPriceKrw = originCost\.costRecord\?\.priceKrw \?\? null/);
      expect(src).not.toMatch(/isLatestOriginCheckUnverified|selectCostBasisOriginObservations|isKrLocaleStaticOriginPrice/);
    }
  });
  it("B-4 MI 에 정적 스냅샷 원가 경로가 없다", () => {
    expect(mi).not.toMatch(/"STATIC_SNAPSHOT"/);
    expect(mi).toMatch(/const canComputeCost = costSource === "UNVERIFIED_SOURCE_PRICE" \? false : hasResolvedPrice;/);
    expect(mi).toMatch(/costUnresolvedReason: originCost\.reason/);
  });
  it("B-5 compute-readiness 는 국내 관측 조회 실패를 「국내 없음」으로 판정하지 않는다", () => {
    expect(cr).toMatch(/if \(!domesticShopResult\.ok \|\| !naverShoppingResult\.ok\)[\s\S]{0,200}sellability: UNKNOWN_SELLABILITY/);
  });
});

/** C. CONTROL — 운영 읽기 전용 덤프로 재분류를 재현한다(덤프가 있을 때만). */
const controlPath = process.env.TRUST01F_CONTROL_JSON;
describe.skipIf(!controlPath)("C. CONTROL — 685 재현", () => {
  it("C-1 VERIFIED 306 · NO_OBSERVATION 105 · LATEST_SOLD_OUT 160 · SOURCE_PRICE_NOT_VERIFIED 108 · 정적 KR 6", () => {
    const d = JSON.parse(fs.readFileSync(controlPath as string, "utf8")) as {
      snaps: { id: string }[];
      obs: { oid: string; sid: string; source_label: string | null; checked_at: string; currency: string; pk: number | null; sk: number | null; sold_out: boolean | null }[];
    };
    const by = new Map<string, Row[]>();
    for (const o of d.obs) {
      const r: Row = { id: o.oid, sourceLabel: o.source_label, checkedAt: o.checked_at, currency: o.currency, soldOut: o.sold_out, priceKrw: o.pk, salePriceKrw: o.sk };
      (by.get(o.sid) ?? by.set(o.sid, []).get(o.sid)!).push(r);
    }
    const count: Record<string, number> = {};
    for (const s of d.snaps) {
      const r = resolveOriginCostStatus({ records: by.get(s.id) ?? [], lookupFailed: false });
      const k = r.reason ?? "VERIFIED";
      count[k] = (count[k] ?? 0) + 1;
    }
    // 기존 미확인 114 = 원본가 미검증 108 + 관측 없음·/xx-kr/ KRW 6(이제 NO_OBSERVATION 에 포함)
    expect(count).toEqual({ VERIFIED: 306, SOURCE_PRICE_NOT_VERIFIED: 108, NO_OBSERVATION: 111, LATEST_SOLD_OUT: 160 });
  });
});
