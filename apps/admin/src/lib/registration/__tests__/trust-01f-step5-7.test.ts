/**
 * 🔴🔴 TRUST-01F STEP 5~7 — 등록 가격 게이트(실제 전송 payload 기준) · 롯데ON 서버 가격 입력 · 배선 계약.
 *
 * A. payload 추출기(스마트스토어 차액→절대가 · 쿠팡 item↔variant · 롯데ON itmOptLst)
 * B. 옵션 일대일 대응(0개·중복·정규화 충돌·부분집합·미확정 전송 옵션)
 * C. 서버 게이트(snapshot · 소유권 · 원가 · 확정 조회 실패 · DB 스냅샷 기준 범위 · legacy USER_EDITED)
 * D. 채널별 시나리오(스마트스토어 POST/PUT · 쿠팡 · 롯데ON)
 * E. 롯데ON 서버 환율·판매자 반올림(fail-closed) + 미리보기/등록 같은 계산 계약
 * F. route 배선(외부 전송 «직전» · 최종 payload 를 넘긴다) — 소스는 주석을 벗기고 본다
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  evaluateRegistrationPrice,
  matchOutgoingOptions,
  type ActiveConfirmation,
  type ServerCostStatus,
} from "../price-confirmation";
import { extractCoupangOutgoingPrices, extractLotteOnOutgoingPrices, extractNaverOutgoingPrices } from "../outgoing-prices";

const UNRESOLVED: ServerCostStatus = { status: "UNRESOLVED", reason: "LATEST_SOLD_OUT", evidenceObservationIds: [] };
const OPT = (variantId: string, optionValues: Record<string, string>, finalKrw: number) => ({ variantId, optionValues, finalKrw });
const CONF = (o: Partial<ActiveConfirmation> = {}): ActiveConfirmation => ({
  id: "c1",
  scope: "PRODUCT",
  channel: null,
  confirmedPrice: 100000,
  optionPrices: [OPT("v1", { 사이즈: "4Y", 색상: "Red" }, 100000), OPT("v2", { 사이즈: "6Y", 색상: "Red" }, 110000)],
  ...o,
});

/* ───────── payload 모양(빌더가 실제로 만드는 칸 이름 그대로) ───────── */
const naverPayload = (o: { salePrice?: number; combos?: Record<string, unknown>[]; groups?: Record<string, string> } = {}) => ({
  originProduct: {
    salePrice: o.salePrice ?? 100000,
    detailAttribute: {
      optionInfo: {
        optionCombinationGroupNames: o.groups ?? { optionGroupName1: "사이즈", optionGroupName2: "색상" },
        optionCombinations: o.combos ?? [
          { optionName1: "4Y", optionName2: "Red", price: 0, stockQuantity: 3 },
          { optionName1: "6Y", optionName2: "Red", price: 10000, stockQuantity: 3 },
        ],
      },
    },
  },
  smartstoreChannelProduct: {},
});
const VARIANTS = [
  { id: "v1", optionValues: { 사이즈: "4Y", 색상: "Red" } },
  { id: "v2", optionValues: { 사이즈: "6Y", 색상: "Red" } },
];
const coupangPayload = (prices: (number | null)[] = [100000, 110000], names?: string[]) => ({
  items: prices.map((p, i) => ({
    itemName: names?.[i] ?? `T - ${Object.values(VARIANTS[i]?.optionValues ?? {}).join(", ")}`,
    salePrice: p ?? 100000,
    ...(p == null ? { priceUnresolvedReason: "RATE_UNAVAILABLE" } : {}),
  })),
});
const lotteonPayload = (items?: { opts?: [string, string][]; slPrc: number | null }[]) => ({
  spdLst: [
    {
      itmLst: (items ?? [
        { opts: [["사이즈", "4Y"], ["색상", "Red"]], slPrc: 100000 },
        { opts: [["사이즈", "6Y"], ["색상", "Red"]], slPrc: 110000 },
      ]).map((it, i) => ({
        sortSeq: i + 1,
        ...(it.opts ? { itmOptLst: it.opts.map(([optNm, optVal]) => ({ optNm, optVal })) } : {}),
        slPrc: it.slPrc,
      })),
    },
  ],
});
const gateEval = (outgoing: ReturnType<typeof extractNaverOutgoingPrices>, conf: ActiveConfirmation | null = CONF()) => {
  if (!outgoing.ok) return { ok: false, code: "OUTGOING_PRICE_UNREADABLE" };
  return evaluateRegistrationPrice({
    cost: UNRESOLVED,
    requiredScope: "PRODUCT",
    channel: "smartstore",
    confirmation: conf,
    outgoingBasePriceKrw: outgoing.basePriceKrw,
    basePriceInPayload: outgoing.basePriceInPayload,
    outgoingOptions: outgoing.options,
  });
};

describe("A. 실제 전송 payload 추출", () => {
  it("A-1 스마트스토어 — 옵션 절대가 = salePrice + 차액(옵션명 tuple 은 그룹명으로 복원)", () => {
    const o = extractNaverOutgoingPrices(naverPayload());
    expect(o).toEqual({
      ok: true,
      basePriceKrw: 100000,
      basePriceInPayload: true,
      options: [
        { optionValues: { 사이즈: "4Y", 색상: "Red" }, priceKrw: 100000 },
        { optionValues: { 사이즈: "6Y", 색상: "Red" }, priceKrw: 110000 },
      ],
    });
  });
  it("A-2 스마트스토어 — 그룹명 없는 옵션 값은 식별 불가 키로 남는다(매칭 실패 유도)", () => {
    const o = extractNaverOutgoingPrices(naverPayload({ groups: { optionGroupName1: "사이즈" } }));
    expect(o.ok && o.options[0].optionValues).toHaveProperty("__unnamed_group_2__");
  });
  it("A-3 쿠팡 — item 은 순서 + itemName 접미사가 둘 다 맞아야 variant 로 대응", () => {
    expect(extractCoupangOutgoingPrices(coupangPayload(), { variants: VARIANTS }, "T")).toMatchObject({
      ok: true,
      basePriceInPayload: false,
      options: [
        { variantId: "v1", priceKrw: 100000 },
        { variantId: "v2", priceKrw: 110000 },
      ],
    });
    expect(extractCoupangOutgoingPrices(coupangPayload([100000, 110000], ["T - 6Y, Red", "T - 4Y, Red"]), { variants: VARIANTS }, "T")).toEqual({
      ok: false,
      reason: "ITEM_VARIANT_MAPPING_FAILED",
    });
    expect(extractCoupangOutgoingPrices(coupangPayload([100000]), { variants: VARIANTS }, "T")).toMatchObject({ ok: false });
  });
  it("A-4 쿠팡 — 옵션가 미계산 item 은 가격 null(기본가 자리끼움을 가격으로 읽지 않는다)", () => {
    const o = extractCoupangOutgoingPrices(coupangPayload([100000, null]), { variants: VARIANTS }, "T");
    expect(o.ok && o.options[1].priceKrw).toBeNull();
  });
  it("A-5 쿠팡 단품 — item 1개의 salePrice 가 기본가", () => {
    expect(extractCoupangOutgoingPrices({ items: [{ itemName: "T", salePrice: 90000 }] }, { variants: [] }, "T")).toEqual({
      ok: true,
      basePriceKrw: 90000,
      basePriceInPayload: true,
      options: [],
    });
  });
  it("A-6 롯데ON — itmOptLst tuple + slPrc 절대가 · 단품은 slPrc 가 기본가", () => {
    expect(extractLotteOnOutgoingPrices(lotteonPayload())).toMatchObject({
      ok: true,
      basePriceInPayload: false,
      options: [{ optionValues: { 사이즈: "4Y", 색상: "Red" }, priceKrw: 100000 }, { priceKrw: 110000 }],
    });
    expect(extractLotteOnOutgoingPrices(lotteonPayload([{ slPrc: 95000 }]))).toEqual({ ok: true, basePriceKrw: 95000, basePriceInPayload: true, options: [] });
  });
  it("A-7 모양을 모르는 payload 는 ok:false", () => {
    expect(extractNaverOutgoingPrices(null).ok).toBe(false);
    expect(extractLotteOnOutgoingPrices({ spdLst: [] }).ok).toBe(false);
    expect(extractCoupangOutgoingPrices({ items: [] }, { variants: [] }, "T").ok).toBe(false);
  });
});

describe("B. 옵션 일대일 대응", () => {
  const o = (optionValues: Record<string, string>, priceKrw: number | null, variantId?: string) => ({ optionValues, priceKrw, variantId });
  it("B-1 정상 — 키 순서·앞뒤 공백 무관", () =>
    expect(matchOutgoingOptions([o({ 색상: "Red ", 사이즈: "4Y" }, 100000)], CONF().optionPrices)).toMatchObject({ ok: true }));
  it("B-2 0개 일치 → 실패", () => expect(matchOutgoingOptions([o({ 사이즈: "8Y", 색상: "Red" }, 1)], CONF().optionPrices)).toEqual({ ok: false }));
  it("B-3 확정 기록에 같은 tuple 이 둘(정규화 충돌) → 실패", () => {
    const dup = [OPT("v1", { 사이즈: "4Y" }, 1), OPT("v9", { 사이즈: " 4Y" }, 1)];
    expect(matchOutgoingOptions([o({ 사이즈: "4Y" }, 1)], dup)).toEqual({ ok: false });
    // id 로 하나를 골라도 충돌이면 신뢰하지 않는다
    expect(matchOutgoingOptions([o({ 사이즈: "4Y" }, 1, "v1")], dup)).toEqual({ ok: false });
  });
  it("B-4 두 전송 옵션이 같은 확정 옵션에 대응(중복) → 실패", () =>
    expect(matchOutgoingOptions([o({ 사이즈: "4Y", 색상: "Red" }, 1), o({ 사이즈: "4Y", 색상: "Red" }, 1)], CONF().optionPrices)).toEqual({ ok: false }));
  it("B-5 빈 tuple 은 식별 불가 → 실패", () => expect(matchOutgoingOptions([o({}, 1)], CONF().optionPrices)).toEqual({ ok: false }));
  it("B-6 variantId 가 있으면 id «와» tuple 이 모두 같아야 한다(id 우선이 tuple 검증을 우회하지 않는다)", () => {
    expect(matchOutgoingOptions([o({ 사이즈: "4Y", 색상: "Red" }, 1, "v2")], CONF().optionPrices)).toEqual({ ok: false });
    expect(matchOutgoingOptions([o({ 사이즈: "4Y", 색상: "Red" }, 1, "v1")], CONF().optionPrices)).toMatchObject({ ok: true });
  });
  it("B-7 유사 문자열·부분 일치로 추정하지 않는다(대소문자도 다르면 다름)", () => {
    expect(matchOutgoingOptions([o({ 사이즈: "4y", 색상: "Red" }, 1)], CONF().optionPrices)).toEqual({ ok: false });
    expect(matchOutgoingOptions([o({ 사이즈: "4Y" }, 1)], CONF().optionPrices)).toEqual({ ok: false });
  });
});

/* ════════ C. 서버 게이트 ════════ */
const h = vi.hoisted(() => ({
  snapshots: {} as Record<string, unknown>,
  history: { ok: true, records: [] as unknown[] } as { ok: boolean; records: unknown[] },
  confirmRows: [] as unknown[],
  confirmError: null as unknown,
  admin: true,
  calls: [] as string[][],
}));
vi.mock("@/app/api/snapshots/_lib/snapshot", () => ({
  getSnapshotRaw: async (id: string, ws: string) => h.snapshots[`${ws}:${id}`] ?? null,
}));
vi.mock("@/app/api/price-history/_lib/price-observations", async (orig) => ({
  ...(await orig<typeof import("@/app/api/price-history/_lib/price-observations")>()),
  getPriceHistoryResult: async () => h.history,
}));
vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => {
    if (!h.admin) return null;
    const filters: string[][] = [];
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "limit"]) {
      chain[m] = (...args: unknown[]) => {
        filters.push([m, ...args.map(String)]);
        return chain;
      };
    }
    chain.then = (res: (v: unknown) => unknown) => {
      h.calls.push(...filters);
      return Promise.resolve({ data: h.confirmError ? null : h.confirmRows, error: h.confirmError }).then(res);
    };
    return { from: () => chain };
  },
}));

const DB_PRODUCT = (o: Record<string, unknown> = {}) => ({
  price: { value: { amount: 100, currency: "EUR" }, source: "ORIGINAL", confidence: 1 },
  priceValidity: "VALID",
  variants: VARIANTS,
  channelPriceOverrides: {},
  ...o,
});
const confRow = (o: Record<string, unknown> = {}) => ({
  id: "c1",
  scope: "PRODUCT",
  channel: null,
  confirmed_price: 100000,
  option_prices: CONF().optionPrices,
  confirmed_at: "2026-12-15T00:00:00Z",
  ...o,
});
const VERIFIED_HISTORY = {
  ok: true,
  records: [{ id: "o1", sourceLabel: "ORIGIN_FX", checkedAt: "2026-12-10T00:00:00Z", currency: "EUR", soldOut: false, priceKrw: 150000, salePriceKrw: null }],
};

async function gate(over: Partial<{ snapshotId: string | null; workspaceId: string; channel: "smartstore" | "coupang" | "lotteon"; outgoing: unknown; fx: unknown }> = {}) {
  const { checkRegistrationPriceGate } = await import("../price-confirmation-server");
  return checkRegistrationPriceGate({
    snapshotId: "s1",
    workspaceId: "w1",
    channel: "smartstore",
    outgoing: extractNaverOutgoingPrices(naverPayload()),
    ...over,
  } as Parameters<typeof checkRegistrationPriceGate>[0]);
}

describe("C. 서버 게이트", () => {
  beforeEach(() => {
    h.snapshots = { "w1:s1": { workspace: { canonicalProduct: DB_PRODUCT() } } };
    h.history = { ok: true, records: [] };
    h.confirmRows = [confRow()];
    h.confirmError = null;
    h.admin = true;
    h.calls = [];
  });
  it("C-1 정상 PRODUCT 확정 → 통과", async () => expect(await gate()).toEqual({ ok: true, basis: "SELLER_CONFIRMED" }));
  it("C-2 snapshotId 누락 → SNAPSHOT_REQUIRED", async () => expect(await gate({ snapshotId: null })).toMatchObject({ code: "SNAPSHOT_REQUIRED" }));
  it("C-3 남의 워크스페이스 스냅샷 → SNAPSHOT_NOT_FOUND", async () =>
    expect(await gate({ workspaceId: "w2" })).toMatchObject({ code: "SNAPSHOT_NOT_FOUND" }));
  it("C-4 확정 기록 없음 → CONFIRMATION_REQUIRED", async () => {
    h.confirmRows = [];
    expect(await gate()).toMatchObject({ code: "CONFIRMATION_REQUIRED" });
  });
  it("C-5 legacy USER_EDITED 만 있다(확정 기록 없음) → 차단", async () => {
    h.snapshots["w1:s1"] = { workspace: { canonicalProduct: DB_PRODUCT({ priceOverrideKrw: { value: 100000, source: "USER_EDITED", confidence: 1 } }) } };
    h.confirmRows = [];
    expect(await gate()).toMatchObject({ ok: false, code: "CONFIRMATION_REQUIRED" });
  });
  it("C-6 확정 기록 조회 실패(테이블 없음 포함) → CONFIRMATION_LOOKUP_FAILED", async () => {
    h.confirmError = { code: "42P01", message: 'relation "price_confirmations" does not exist' };
    expect(await gate()).toMatchObject({ code: "CONFIRMATION_LOOKUP_FAILED" });
    h.confirmError = null;
    h.admin = false;
    expect(await gate()).toMatchObject({ code: "CONFIRMATION_LOOKUP_FAILED" });
  });
  it("C-7 원가 관측 조회 실패 → COST_LOOKUP_FAILED", async () => {
    h.history = { ok: false, records: [] };
    expect(await gate()).toMatchObject({ code: "COST_LOOKUP_FAILED" });
  });
  it("C-8 원가 VERIFIED → 확정 없이 통과(기존 동작)", async () => {
    h.history = VERIFIED_HISTORY;
    h.confirmRows = [];
    expect(await gate()).toEqual({ ok: true, basis: "COST_VERIFIED" });
  });
  it("C-9 확정 범위는 DB 스냅샷 기준 — DB 에 채널 가격이 있으면 CHANNEL 확정을 조회한다", async () => {
    h.snapshots["w1:s1"] = { workspace: { canonicalProduct: DB_PRODUCT({ channelPriceOverrides: { smartstore: { value: 100000, source: "USER_EDITED", confidence: 1 } } }) } };
    h.confirmRows = [];
    await gate();
    expect(h.calls).toContainEqual(["eq", "scope", "CHANNEL"]);
    expect(h.calls).toContainEqual(["eq", "channel", "smartstore"]);
  });
  it("C-10 ACTIVE 가 둘(유일 인덱스 깨짐) → 판정하지 않는다", async () => {
    h.confirmRows = [confRow(), confRow({ id: "c2" })];
    expect(await gate()).toMatchObject({ code: "CONFIRMATION_LOOKUP_FAILED" });
  });
  it("C-11 payload 를 못 읽으면(원가 미확정) → OUTGOING_PRICE_UNREADABLE", async () =>
    expect(await gate({ outgoing: { ok: false, reason: "ITEM_VARIANT_MAPPING_FAILED" } })).toMatchObject({ code: "OUTGOING_PRICE_UNREADABLE" }));
  it("C-12 ACTIVE 만 조회한다", async () => {
    await gate();
    expect(h.calls).toContainEqual(["eq", "validity_status", "ACTIVE"]);
  });
});

describe("D. 채널별 시나리오(실제 전송 payload)", () => {
  beforeEach(() => {
    h.snapshots = { "w1:s1": { workspace: { canonicalProduct: DB_PRODUCT() } } };
    h.history = { ok: true, records: [] };
    h.confirmRows = [confRow()];
    h.confirmError = null;
    h.admin = true;
  });
  it("D-SS-1 기본가 불일치 → CONFIRMED_PRICE_MISMATCH", async () =>
    expect(await gate({ outgoing: extractNaverOutgoingPrices(naverPayload({ salePrice: 99000 })) })).toMatchObject({ code: "CONFIRMED_PRICE_MISMATCH" }));
  it("D-SS-2 옵션 차액이 바뀌어 옵션 절대가 불일치 → OPTION_PRICE_MISMATCH", async () =>
    expect(
      await gate({
        outgoing: extractNaverOutgoingPrices(naverPayload({ combos: [{ optionName1: "4Y", optionName2: "Red", price: 0 }, { optionName1: "6Y", optionName2: "Red", price: 9000 }] })),
      }),
    ).toMatchObject({ code: "OPTION_PRICE_MISMATCH" }));
  it("D-SS-3 재고 미확인으로 payload 에서 빠진 옵션 → 허용", async () =>
    expect(await gate({ outgoing: extractNaverOutgoingPrices(naverPayload({ combos: [{ optionName1: "4Y", optionName2: "Red", price: 0 }] })) })).toEqual({
      ok: true,
      basis: "SELLER_CONFIRMED",
    }));
  it("D-SS-4 확정 기록에 없는 옵션이 전송됨(옵션 추가) → OPTION_SET_MISMATCH", async () =>
    expect(
      await gate({
        outgoing: extractNaverOutgoingPrices(
          naverPayload({ combos: [{ optionName1: "4Y", optionName2: "Red", price: 0 }, { optionName1: "8Y", optionName2: "Red", price: 0 }] }),
        ),
      }),
    ).toMatchObject({ code: "OPTION_SET_MISMATCH" }));
  it("D-SS-5 PUT — 가격이 기존과 같아도 payload 에 실리면 확정 기록이 있어야 한다", async () => {
    h.confirmRows = [];
    expect(await gate({ outgoing: extractNaverOutgoingPrices(naverPayload()) })).toMatchObject({ code: "CONFIRMATION_REQUIRED" });
  });
  it("D-SS-6 채널 확정이 필요한데 상품 확정만 있다 → SCOPE_MISMATCH 또는 미확정", async () => {
    h.snapshots["w1:s1"] = { workspace: { canonicalProduct: DB_PRODUCT({ channelPriceOverrides: { smartstore: { value: 100000, source: "USER_EDITED", confidence: 1 } } }) } };
    h.confirmRows = [];
    expect((await gate()).ok).toBe(false);
  });
  it("D-CP-1 쿠팡 정상 · 옵션 가격 불일치 · 매핑 실패", async () => {
    const run = (p: unknown) => gate({ channel: "coupang", outgoing: p });
    expect(await run(extractCoupangOutgoingPrices(coupangPayload(), { variants: VARIANTS }, "T"))).toEqual({ ok: true, basis: "SELLER_CONFIRMED" });
    expect(await run(extractCoupangOutgoingPrices(coupangPayload([100000, 111000]), { variants: VARIANTS }, "T"))).toMatchObject({ code: "OPTION_PRICE_MISMATCH" });
    expect(await run(extractCoupangOutgoingPrices(coupangPayload([100000, null]), { variants: VARIANTS }, "T"))).toMatchObject({ code: "OPTION_PRICE_MISMATCH" });
    expect(await run(extractCoupangOutgoingPrices(coupangPayload([100000]), { variants: VARIANTS }, "T"))).toMatchObject({ code: "OUTGOING_PRICE_UNREADABLE" });
  });
  it("D-LO-1 롯데ON 정상 · 옵션 가격 불일치 · 단품 기본가", async () => {
    const run = (p: unknown) => gate({ channel: "lotteon", outgoing: p });
    expect(await run(extractLotteOnOutgoingPrices(lotteonPayload()))).toEqual({ ok: true, basis: "SELLER_CONFIRMED" });
    expect(
      await run(extractLotteOnOutgoingPrices(lotteonPayload([{ opts: [["사이즈", "4Y"], ["색상", "Red"]], slPrc: 100000 }, { opts: [["사이즈", "6Y"], ["색상", "Red"]], slPrc: null }]))),
    ).toMatchObject({ code: "OPTION_PRICE_MISMATCH" });
    h.confirmRows = [confRow({ option_prices: [] })];
    expect(await run(extractLotteOnOutgoingPrices(lotteonPayload([{ slPrc: 100000 }])))).toEqual({ ok: true, basis: "SELLER_CONFIRMED" });
    expect(await run(extractLotteOnOutgoingPrices(lotteonPayload([{ slPrc: 100010 }])))).toMatchObject({ code: "CONFIRMED_PRICE_MISMATCH" });
  });
  it("D-LO-2 롯데ON 은 채널 가격이 있어도 PRODUCT 확정만 본다", async () => {
    h.snapshots["w1:s1"] = { workspace: { canonicalProduct: DB_PRODUCT({ channelPriceOverrides: { lotteon: { value: 1, source: "USER_EDITED", confidence: 1 } } }) } };
    h.calls = [];
    await gate({ channel: "lotteon", outgoing: extractLotteOnOutgoingPrices(lotteonPayload()) });
    expect(h.calls).toContainEqual(["eq", "scope", "PRODUCT"]);
  });
  it("D-X 옵션 상품의 쿠팡/롯데ON payload 에 옵션이 하나도 없으면 막는다(기본가 칸이 없다)", () => {
    expect(
      evaluateRegistrationPrice({ cost: UNRESOLVED, requiredScope: "PRODUCT", channel: "coupang", confirmation: CONF(), outgoingBasePriceKrw: null, basePriceInPayload: false, outgoingOptions: [] }),
    ).toMatchObject({ code: "CONFIRMED_PRICE_MISMATCH" });
    void gateEval;
  });
});

/* ════════ E. 롯데ON 서버 가격 입력 ════════ */
const px = vi.hoisted(() => ({
  rates: { rates: { KRW: 1, EUR: 1500 }, fetchedAt: "t", rateDate: "2026-12-14", source: "frankfurter" } as Record<string, unknown> | null,
  throwRates: false,
  profile: { priceRoundingUnit: 100 } as Record<string, unknown> | null,
}));
vi.mock("@/lib/exchange-rates", () => ({
  fetchLiveExchangeRates: async () => {
    if (px.throwRates) throw new Error("down");
    return px.rates;
  },
}));
vi.mock("@/app/api/coupang/_lib/seller-profile", () => ({ getDefaultSellerProfile: async () => px.profile }));

describe("E. 서버 환율·판매자 반올림(fail-closed)", () => {
  beforeEach(() => {
    px.rates = { rates: { KRW: 1, EUR: 1500 }, fetchedAt: "t", rateDate: "2026-12-14", source: "frankfurter" };
    px.throwRates = false;
    px.profile = { priceRoundingUnit: 100 };
  });
  const load = async () => (await import("../server-pricing-context")).loadServerPricingContext();
  it("E-1 정상 — 서버 환율 + 프로필 반올림 단위", async () =>
    expect(await load()).toMatchObject({ ok: true, rates: { EUR: 1500 }, rateSource: "frankfurter", roundingUnit: 100 }));
  it("E-2 마지막 정상 환율(last_known)은 허용", async () => {
    px.rates = { ...px.rates, source: "last_known" };
    expect((await load()).ok).toBe(true);
  });
  it("E-3 비상 고정표(fallback) = 임의 환율 → 막는다", async () => {
    px.rates = { ...px.rates, source: "fallback" };
    expect(await load()).toMatchObject({ ok: false, code: "EXCHANGE_RATE_UNAVAILABLE" });
  });
  it("E-4 환율 조회가 던진다 → 막는다", async () => {
    px.throwRates = true;
    expect(await load()).toMatchObject({ ok: false, code: "EXCHANGE_RATE_UNAVAILABLE" });
  });
  it("E-5 판매자 프로필 없음 · 반올림 단위 무효 → 막는다(기본값 대체 없음)", async () => {
    px.profile = null;
    expect(await load()).toMatchObject({ ok: false, code: "SELLER_PROFILE_UNAVAILABLE" });
    for (const u of [0, -10, 1.5, null, "100"]) {
      px.profile = { priceRoundingUnit: u };
      expect(await load()).toMatchObject({ ok: false, code: "SELLER_PROFILE_UNAVAILABLE" });
    }
  });
});

/* ════════ F. route 배선(주석 제거 후 소스) ════════ */
const ROOT = join(__dirname, "..", "..", "..");
const src = (rel: string) =>
  readFileSync(join(ROOT, rel), "utf8")
    // 🔴 Windows 체크아웃(core.autocrlf=true)은 CRLF 다 — '\n' 리터럴 위치 단언이 플랫폼마다 갈리지 않게 한다.
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("F. 배선 — 외부 전송 «직전» 에 최종 payload 로 게이트", () => {
  it("F-1 스마트스토어 PUT — 되돌리기·확인 «뒤», updateRegisteredProduct «앞»", () => {
    const s = src("app/api/smartstore/register/route.ts");
    const gateAt = s.indexOf('blockByPriceGate("UPDATE")');
    expect(gateAt).toBeGreaterThan(s.indexOf("preserveRegisteredValues(payload"));
    expect(gateAt).toBeGreaterThan(s.indexOf("if (!confirmUpdate)"));
    expect(gateAt).toBeLessThan(s.indexOf("await updateRegisteredProduct("));
  });
  it("F-2 스마트스토어 POST — callNaverApi(POST) 직전 · 판정 입력은 payload 변수", () => {
    const s = src("app/api/smartstore/register/route.ts");
    expect(s.indexOf('blockByPriceGate("CREATE")')).toBeGreaterThan(0);
    expect(s.indexOf('blockByPriceGate("CREATE")')).toBeLessThan(s.indexOf('method: "POST",\n      path: CREATE_PRODUCT_PATH'));
    expect(s).toMatch(/outgoing:\s*extractNaverOutgoingPrices\(payload\)/);
  });
  it("F-3 쿠팡 — buildCoupangPayload «뒤», callCoupangApi(POST) «앞»", () => {
    const s = src("app/api/coupang/register/route.ts");
    // 🔴 첫 번째 호출은 UPDATE 의 beforeSubmit(마감 스프린트), 신규 등록 게이트는 «마지막» 호출이다.
    const g = s.lastIndexOf("checkRegistrationPriceGate(");
    expect(g).toBeGreaterThan(s.indexOf("const payload = buildCoupangPayload("));
    expect(g).toBeLessThan(s.indexOf("callCoupangApi(credentials, { method: \"POST\", path: CREATE_PRODUCT_PATH"));
    expect(s).toMatch(/extractCoupangOutgoingPrices\(payload,/);
    expect(s).toMatch(/if \(!priceGate\.ok\) \{[\s\S]{0,600}return NextResponse\.json\(result\)/);
  });
  it("F-4 롯데ON — buildLotteOnPayload «뒤», callLotteOnApi «앞»", () => {
    const s = src("app/api/lotteon/register/route.ts");
    const g = s.indexOf("checkRegistrationPriceGate(");
    expect(g).toBeGreaterThan(s.indexOf("const payload = buildLotteOnPayload("));
    expect(g).toBeLessThan(s.indexOf("callLotteOnApi(credentials.apiKey"));
    expect(s).toMatch(/extractLotteOnOutgoingPrices\(payload\)/);
  });
  it("F-5 롯데ON 미리보기·등록은 클라이언트 환율·반올림을 읽지 않고 같은 context 함수를 쓴다", () => {
    for (const rel of ["app/api/lotteon/register/route.ts", "app/api/lotteon/payload-preview/route.ts"]) {
      const s = src(rel);
      expect(s).not.toMatch(/body\??\.liveRates|body\??\.roundingUnit/);
      expect(s).toMatch(/buildLotteOnContext\(body\.product, body\.channel \?\? \{\}, \{ detailOverride \}\)/);
      expect(s).toMatch(/if \(context\.pricingError\)/);
    }
    const ctx = src("app/api/lotteon/_lib/build-context.ts");
    expect(ctx).toMatch(/const pricing = await loadServerPricingContext\(\)/);
    expect(ctx).toMatch(/liveRates: pricing\.ok \? pricing\.rates : undefined/);
    expect(ctx).toMatch(/roundingUnit: pricing\.ok \? pricing\.roundingUnit : undefined/);
    expect(ctx).not.toMatch(/options\?\.liveRates|options\?\.roundingUnit/);
  });
  it("F-6 가격 확정 API 도 같은 서버 가격 입력 owner 를 쓴다", () => {
    const s = src("app/api/snapshots/[id]/price-confirmation/route.ts");
    expect(s).toMatch(/loadServerPricingContext\(\{ allowEmergencyFallback: true \}\)/);
    expect(s).not.toMatch(/fetchLiveExchangeRates|getDefaultSellerProfile/);
  });
  it("F-7 게이트는 클라이언트 product 가 아니라 DB 스냅샷으로 범위를 정한다", () => {
    const s = src("lib/registration/price-confirmation-server.ts");
    expect(s).toMatch(/requiredConfirmationScope\(dbProduct, input\.channel\)/);
  });
});

/* ════════ G. 마감 — 쿠팡 UPDATE 가격 게이트(CPO ②) ════════ */
import { extractCoupangUpdateOutgoingPrices } from "../outgoing-prices";

const updBody = (items: { itemName?: string; salePrice?: number | null }[]) => ({ sellerProductId: 1, items });
describe("G. 쿠팡 UPDATE", () => {
  beforeEach(() => {
    h.snapshots = { "w1:s1": { workspace: { canonicalProduct: DB_PRODUCT() } } };
    h.history = { ok: true, records: [] };
    h.confirmRows = [confRow()];
    h.confirmError = null;
    h.admin = true;
  });
  const run = (body: unknown, over: Record<string, unknown> = {}) =>
    gate({ channel: "coupang", outgoing: extractCoupangUpdateOutgoingPrices(body, { variants: VARIANTS }), ...over });
  const SAME = updBody([
    { itemName: "옛 상품명 - 4Y, Red", salePrice: 100000 },
    { itemName: "옛 상품명 - 6Y, Red", salePrice: 110000 },
  ]);
  it("G-1 기존 가격 그대로 + payload 가격 포함 → 확정 기록과 같으면 통과(상품명이 바뀌어도 접미사로 대응)", async () =>
    expect(await run(SAME)).toEqual({ ok: true, basis: "SELLER_CONFIRMED" }));
  it("G-2 기존 가격 그대로라도 확정 기록이 없으면 차단", async () => {
    h.confirmRows = [];
    expect(await run(SAME)).toMatchObject({ code: "CONFIRMATION_REQUIRED" });
  });
  it("G-3 등록된 가격이 확정 기록과 다름(가격 변경) → 차단", async () =>
    expect(await run(updBody([{ itemName: "x - 4Y, Red", salePrice: 100000 }, { itemName: "x - 6Y, Red", salePrice: 120000 }]))).toMatchObject({
      code: "OPTION_PRICE_MISMATCH",
    }));
  it("G-4 확정 기록에 없는 옵션 전송 → 차단 · 대응 불가 item → 차단", async () => {
    h.confirmRows = [confRow({ option_prices: [CONF().optionPrices[0]] })];
    expect(await run(SAME)).toMatchObject({ code: "OPTION_SET_MISMATCH" });
    expect(await run(updBody([{ itemName: "x - 8Y, Red", salePrice: 1 }]))).toMatchObject({ code: "OUTGOING_PRICE_UNREADABLE" });
  });
  it("G-5 가격 칸이 하나도 없는 수정 → 가격 확인을 강제하지 않는다(스냅샷 검증은 유지)", async () => {
    h.confirmRows = [];
    expect(await run(updBody([{ itemName: "x - 4Y, Red" }]))).toEqual({ ok: true, basis: "NO_PRICE_IN_PAYLOAD" });
    expect(await run(updBody([{ itemName: "x - 4Y, Red" }]), { snapshotId: null })).toMatchObject({ code: "SNAPSHOT_REQUIRED" });
    expect(await run(updBody([{ itemName: "x - 4Y, Red" }]), { workspaceId: "w2" })).toMatchObject({ code: "SNAPSHOT_NOT_FOUND" });
  });
  it("G-6 snapshot 누락 · 소유권 불일치 → 차단", async () => {
    expect(await run(SAME, { snapshotId: null })).toMatchObject({ code: "SNAPSHOT_REQUIRED" });
    expect(await run(SAME, { workspaceId: "w2" })).toMatchObject({ code: "SNAPSHOT_NOT_FOUND" });
  });
  it("G-7 legacy USER_EDITED 만 있으면 차단", async () => {
    h.snapshots["w1:s1"] = { workspace: { canonicalProduct: DB_PRODUCT({ priceOverrideKrw: { value: 100000, source: "USER_EDITED", confidence: 1 } }) } };
    h.confirmRows = [];
    expect(await run(SAME)).toMatchObject({ code: "CONFIRMATION_REQUIRED" });
  });
  it("G-8 접미사가 두 variant 에 맞거나 같은 variant 에 두 item 이 대응하면 매핑 실패", () => {
    expect(extractCoupangUpdateOutgoingPrices(updBody([{ itemName: "x - 4Y, Red", salePrice: 1 }, { itemName: "y - 4Y, Red", salePrice: 1 }]), { variants: VARIANTS })).toMatchObject({ ok: false });
  });
});

/* ════════ H. updateCoupangProduct — PUT «직전» 게이트 ════════ */
const cp = vi.hoisted(() => ({ calls: [] as { method: string; body: unknown }[] }));
vi.mock("@/app/api/coupang/_lib/client", () => ({
  callCoupangApi: async (_c: unknown, req: { method: string; body?: unknown }) => {
    cp.calls.push({ method: req.method, body: req.body });
    return { status: 200, body: { code: "SUCCESS", data: 1 } };
  },
}));
describe("H. 쿠팡 UPDATE 실행부 배선", () => {
  const baseline = { sellerProductId: 1, status: "SAVED", sellerProductName: "옛", items: [{ sellerProductItemId: 9, itemName: "옛 - 4Y, Red", salePrice: 100000 }] };
  beforeEach(() => {
    cp.calls.length = 0;
  });
  it("H-1 게이트가 막으면 PUT 하지 않는다 · 게이트에는 «보낼 body» 가 들어간다", async () => {
    const { updateCoupangProduct } = await import("@/app/api/coupang/_lib/update-product");
    const seen: unknown[] = [];
    const r = await updateCoupangProduct({} as never, "1", { name: "새" }, baseline as never, async (body) => {
      seen.push(body);
      return { ok: false, code: "CONFIRMATION_REQUIRED", message: "확정 필요" };
    });
    expect(r).toMatchObject({ ok: false, step: "PRICE_GATE", priceGateCode: "CONFIRMATION_REQUIRED" });
    expect(cp.calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    expect((seen[0] as { sellerProductName: string; items: { salePrice: number }[] }).sellerProductName).toBe("새");
    expect((seen[0] as { items: { salePrice: number }[] }).items[0].salePrice).toBe(100000);
  });
  it("H-2 게이트가 통과하면 그 body 를 PUT 한다", async () => {
    const { updateCoupangProduct } = await import("@/app/api/coupang/_lib/update-product");
    const r = await updateCoupangProduct({} as never, "1", { name: "새" }, baseline as never, async () => ({ ok: true }));
    expect(r.ok).toBe(true);
    expect(cp.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });
  it("H-3 route 가 UPDATE 실행에 게이트를 넘기고, 게이트는 UPDATE body 추출기를 쓴다(환율 비교 없음)", () => {
    const s = src("app/api/coupang/register/route.ts");
    expect(s).toMatch(/beforeSubmit: async \(outgoingBody\) => \{[\s\S]{0,400}extractCoupangUpdateOutgoingPrices\(outgoingBody, product\)[\s\S]{0,60}fx: null/);
    const ex = src("app/api/coupang/_lib/update-execution.ts");
    expect(ex).toMatch(/updateCoupangProduct\(credentials, sellerProductId, edits, baseline, input\.beforeSubmit\)/);
  });
});

/* ════════ I. 환율 근거 — 등록 시 재검증(CPO ③④) ════════ */
describe("I. 등록 게이트의 환율 근거 대조", () => {
  beforeEach(() => {
    h.snapshots = { "w1:s1": { workspace: { canonicalProduct: DB_PRODUCT({ variants: [{ ...VARIANTS[0], price: { amount: 100, currency: "EUR" } }, { ...VARIANTS[1], price: { amount: 110, currency: "EUR" } }] }) } } };
    h.history = { ok: true, records: [] };
    h.confirmError = null;
    h.admin = true;
  });
  const FX_OK = { source: "frankfurter", rates: { EUR: 1500, USD: 1300 }, rateDate: "2026-12-14" };
  it("I-1 확정 당시와 같은 출처·환율 → 통과", async () => {
    h.confirmRows = [confRow({ fx_snapshot: { source: "frankfurter", emergency: false, rateDate: "2026-12-14", rates: { EUR: 1500 } } })];
    expect(await gate({ fx: FX_OK })).toEqual({ ok: true, basis: "SELLER_CONFIRMED" });
  });
  it("I-2 환율이 바뀌면 가격이 같아도 차단(자동 승인 금지)", async () => {
    h.confirmRows = [confRow({ fx_snapshot: { source: "frankfurter", rateDate: "2026-12-13", rates: { EUR: 1490 } } })];
    expect(await gate({ fx: FX_OK })).toMatchObject({ code: "FX_BASIS_CHANGED" });
  });
  it("I-3 비상 고정 환율로 확정 → 정상 환율로 등록하면 차단(출처 변경)", async () => {
    h.confirmRows = [confRow({ fx_snapshot: { source: "fallback", emergency: true, rates: { EUR: 1500 } } })];
    expect(await gate({ fx: FX_OK })).toMatchObject({ code: "FX_BASIS_CHANGED" });
  });
  it("I-4 확정 기록에 환율 근거가 없음 · 등록 쪽 출처 누락 → UNVERIFIABLE", async () => {
    h.confirmRows = [confRow({ fx_snapshot: null })];
    expect(await gate({ fx: FX_OK })).toMatchObject({ code: "FX_BASIS_UNVERIFIABLE" });
    h.confirmRows = [confRow({ fx_snapshot: { source: "frankfurter", rates: { EUR: 1500 } } })];
    expect(await gate({ fx: { source: "", rates: {} } })).toMatchObject({ code: "FX_BASIS_UNVERIFIABLE" });
  });
  it("I-5 세 route 가 빌더에 넘긴 그 서버 환율을 게이트에 넘긴다(클라이언트 환율 아님)", () => {
    expect(src("app/api/smartstore/register/route.ts")).toMatch(/fx: \{ source: rateSnapshot\.source, rates: rateSnapshot\.rates/);
    expect(src("app/api/coupang/register/route.ts")).toMatch(/fx: \{ source: rateSnapshot\.source, rates: rateSnapshot\.rates/);
    expect(src("app/api/lotteon/register/route.ts")).toMatch(/rates: context\.input\.liveRates \?\? \{\}/);
  });
});

describe("J. 비상 고정 환율 — 명시 허용 시에만(CPO ③)", () => {
  beforeEach(() => {
    px.rates = { rates: { KRW: 1, EUR: 1500 }, fetchedAt: "t", rateDate: null, source: "fallback" };
    px.throwRates = false;
    px.profile = { priceRoundingUnit: 100 };
  });
  const load = async (o?: { allowEmergencyFallback?: boolean }) => (await import("../server-pricing-context")).loadServerPricingContext(o);
  it("J-1 기본(롯데ON)은 차단 · 명시 허용이면 emergency:true 로 통과", async () => {
    expect(await load()).toMatchObject({ ok: false, code: "EXCHANGE_RATE_UNAVAILABLE" });
    expect(await load({ allowEmergencyFallback: true })).toMatchObject({ ok: true, rateSource: "fallback", emergency: true });
  });
  it("J-2 출처를 알 수 없으면 허용해도 차단", async () => {
    px.rates = { rates: { KRW: 1 }, fetchedAt: "t", rateDate: null, source: undefined };
    expect(await load({ allowEmergencyFallback: true })).toMatchObject({ ok: false, code: "EXCHANGE_RATE_UNAVAILABLE" });
  });
  it("J-3 정상 환율은 emergency:false", async () => {
    px.rates = { rates: { KRW: 1, EUR: 1500 }, fetchedAt: "t", rateDate: "d", source: "frankfurter" };
    expect(await load({ allowEmergencyFallback: true })).toMatchObject({ ok: true, emergency: false });
  });
});
