/**
 * 🔴🔴 TRUST-01F — 가격 확정 기록과 등록 가격 게이트(순수 판정 + 확정 API 신뢰 경계).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeServerPricing,
  evaluateRegistrationPrice,
  requiredConfirmationScope,
  type ActiveConfirmation,
  type ServerCostStatus,
} from "../price-confirmation";

const product = (o: Record<string, unknown> = {}) =>
  ({
    price: { value: { amount: 100, currency: "EUR" } },
    priceBreakdown: null,
    priceValidity: "VALID",
    variants: [
      { id: "v1", optionValues: { size: "4Y", color: "red" }, price: { amount: 100, currency: "EUR" } },
      { id: "v2", optionValues: { size: "6Y", color: "red" }, price: { amount: 110, currency: "EUR" } },
    ],
    channelPriceOverrides: {},
    ...o,
  }) as never;
const RATES = { EUR: 1500, KRW: 1 };
const UNRESOLVED: ServerCostStatus = { status: "UNRESOLVED", reason: "NO_OBSERVATION", evidenceObservationIds: [] };
const VERIFIED: ServerCostStatus = { status: "VERIFIED", reason: null, evidenceObservationIds: ["o1"] };
const conf = (o: Partial<ActiveConfirmation> = {}): ActiveConfirmation => ({
  id: "c1",
  scope: "PRODUCT",
  channel: null,
  confirmedPrice: 200000,
  optionPrices: [
    { variantId: "v1", optionValues: { color: "red", size: "4Y" }, finalKrw: 200000 },
    { variantId: "v2", optionValues: { color: "red", size: "6Y" }, finalKrw: 215000 },
  ],
  ...o,
});
const outgoing = (o: { variantId: string; priceKrw: number | null; optionValues?: Record<string, string> }[] = [
  { variantId: "v1", priceKrw: 200000 },
  { variantId: "v2", priceKrw: 215000 },
]) => o.map((x) => ({ optionValues: x.variantId === "v1" ? { size: "4Y", color: "red" } : { size: "6Y", color: "red" }, ...x }));
const evalP = (o: Partial<Parameters<typeof evaluateRegistrationPrice>[0]> = {}) =>
  evaluateRegistrationPrice({
    cost: UNRESOLVED,
    requiredScope: "PRODUCT",
    channel: "coupang",
    confirmation: conf(),
    outgoingBasePriceKrw: 200000,
    outgoingOptions: outgoing(),
    ...o,
  });

describe("A. 서버 가격 계산", () => {
  it("A-1 서버 A 는 셀러 override 를 무시하고 계산한다", () => {
    const p = computeServerPricing(product({ priceOverrideKrw: { value: 1, source: "USER_EDITED", confidence: 1 } }), 200000, RATES, 10);
    expect(p.recommendedKrw).not.toBe(1);
    expect(p.recommendedKrw).toBeGreaterThan(0);
  });
  it("A-2 옵션가는 variantId 로 식별되고 기본가에서 파생된다(차액 환산)", () => {
    const p = computeServerPricing(product(), 200000, RATES, 10);
    expect(p.optionPrices.map((o) => o.variantId)).toEqual(["v1", "v2"]);
    expect(p.optionPrices[0].finalKrw).toBe(200000);
    expect(p.optionPrices[1].finalKrw).toBe(215000);
  });
  it("A-3 환율을 모르는 통화의 옵션 차액은 확정할 수 없다(차액 0 인 옵션은 기본가)", () => {
    const p = computeServerPricing(product({ price: { value: { amount: 100, currency: "ZZZ" } }, variants: [{ id: "v1", optionValues: {}, price: { amount: 100, currency: "ZZZ" } }, { id: "v2", optionValues: {}, price: { amount: 110, currency: "ZZZ" } }] }), 200000, { KRW: 1 }, 10);
    expect(p.unresolvedOptionIds).toEqual(["v2"]);
  });
});

describe("B. 등록 판정 — 원가 확인", () => {
  it("B-1 원가 VERIFIED 면 확정 없이 통과(기존 동작)", () => {
    expect(evalP({ cost: VERIFIED, confirmation: null })).toEqual({ ok: true, basis: "COST_VERIFIED" });
  });
  it("B-2 원가 조회 실패는 fail-closed", () => {
    expect(evalP({ cost: { ...UNRESOLVED, reason: "LOOKUP_FAILED" } })).toMatchObject({ ok: false, code: "COST_LOOKUP_FAILED" });
  });
});

describe("C. 등록 판정 — 원가 미확인", () => {
  it("C-1 확정 없음 → 차단", () => expect(evalP({ confirmation: null })).toMatchObject({ ok: false, code: "CONFIRMATION_REQUIRED" }));
  it("C-2 정확히 일치 → 셀러 확정으로 통과", () => expect(evalP()).toEqual({ ok: true, basis: "SELLER_CONFIRMED" }));
  it("C-3 기본가 불일치 → 차단", () => expect(evalP({ outgoingBasePriceKrw: 199000 })).toMatchObject({ code: "CONFIRMED_PRICE_MISMATCH" }));
  it("C-4 기본가 null → 차단", () => expect(evalP({ outgoingBasePriceKrw: null })).toMatchObject({ code: "CONFIRMED_PRICE_MISMATCH" }));
  it("C-5 상품 확정으로 채널 범위를 통과시키지 않는다", () =>
    expect(evalP({ requiredScope: "CHANNEL" })).toMatchObject({ code: "CONFIRMATION_SCOPE_MISMATCH" }));
  it("C-6 다른 채널의 채널 확정은 인정하지 않는다", () =>
    expect(
      evalP({ requiredScope: "CHANNEL", channel: "coupang", confirmation: conf({ scope: "CHANNEL", channel: "smartstore" }) }),
    ).toMatchObject({ code: "CONFIRMATION_SCOPE_MISMATCH" }));
  it("C-7 옵션 추가 → 차단", () =>
    expect(evalP({ outgoingOptions: [...outgoing(), { variantId: "v3", optionValues: { size: "8Y" }, priceKrw: 220000 }] })).toMatchObject({
      code: "OPTION_SET_MISMATCH",
    }));
  /* 🔴 STEP 5 정책 개정(CPO 2-3): 확정 기록에만 있고 payload 에서 빠진 옵션(재고 미확인 제외 등)은 «허용» 한다.
     빠진 옵션은 팔지 않는 옵션이고, 실제 전송되는 옵션은 전부 확정 기록과 일치해야 한다. */
  it("C-8 payload 에서 빠진 옵션(확정 기록에만 있음)은 허용", () =>
    expect(evalP({ outgoingOptions: outgoing([{ variantId: "v1", priceKrw: 200000 }]) })).toEqual({ ok: true, basis: "SELLER_CONFIRMED" }));
  it("C-9 같은 id 인데 옵션 값이 바뀜 → 차단", () =>
    expect(
      evalP({ outgoingOptions: outgoing([{ variantId: "v1", priceKrw: 200000, optionValues: { size: "5Y", color: "red" } }, { variantId: "v2", priceKrw: 215000 }]) }),
    ).toMatchObject({ code: "OPTION_SET_MISMATCH" }));
  it("C-10 옵션 순서만 다르면 통과(순서가 아니라 id 로 비교)", () =>
    expect(evalP({ outgoingOptions: outgoing([{ variantId: "v2", priceKrw: 215000 }, { variantId: "v1", priceKrw: 200000 }]) })).toEqual({
      ok: true,
      basis: "SELLER_CONFIRMED",
    }));
  it("C-11 옵션 가격 하나 다름 → 차단", () =>
    expect(evalP({ outgoingOptions: outgoing([{ variantId: "v1", priceKrw: 200000 }, { variantId: "v2", priceKrw: 214000 }]) })).toMatchObject({
      code: "OPTION_PRICE_MISMATCH",
    }));
  it("C-12 id 중복으로 개수를 맞추는 위장 → 차단", () =>
    expect(evalP({ outgoingOptions: outgoing([{ variantId: "v1", priceKrw: 200000 }, { variantId: "v1", priceKrw: 200000 }]) })).toMatchObject({
      code: "OPTION_SET_MISMATCH",
    }));
  it("C-13 단품(옵션 0) 확정은 단품 전송에만 맞는다", () => {
    expect(evalP({ confirmation: conf({ optionPrices: [] }), outgoingOptions: [] })).toEqual({ ok: true, basis: "SELLER_CONFIRMED" });
    expect(evalP({ confirmation: conf({ optionPrices: [] }) })).toMatchObject({ code: "OPTION_SET_MISMATCH" });
  });
});

describe("D. 확정 범위", () => {
  it("D-1 채널 가격이 있으면 CHANNEL, 없으면 PRODUCT", () => {
    expect(requiredConfirmationScope(product(), "coupang")).toBe("PRODUCT");
    expect(requiredConfirmationScope(product({ channelPriceOverrides: { coupang: { value: 1, source: "USER_EDITED", confidence: 1 } } }), "coupang")).toBe("CHANNEL");
  });
  it("D-2 롯데ON 은 채널 가격을 쓰지 않으므로 항상 PRODUCT", () => {
    expect(requiredConfirmationScope(product({ channelPriceOverrides: { lotteon: { value: 1, source: "USER_EDITED", confidence: 1 } } }), "lotteon")).toBe("PRODUCT");
  });
});

/* ════════ E. 확정 API — 신뢰 경계 ════════ */
const h = vi.hoisted(() => ({
  user: { userId: "u1", email: null, workspaceId: "w1", impersonated: false },
  snapshot: null as unknown,
  history: { ok: true, records: [] as unknown[] } as { ok: boolean; records: unknown[] },
  rpc: vi.fn(),
  rateSource: "frankfurter" as string,
}));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ ok: true, user: h.user }) }));
vi.mock("@/app/api/snapshots/_lib/snapshot", () => ({ getSnapshotRaw: async (id: string, ws: string) => (id === "s1" && ws === "w1" ? h.snapshot : null) }));
vi.mock("@/app/api/price-history/_lib/price-observations", async (orig) => ({
  ...(await orig<typeof import("@/app/api/price-history/_lib/price-observations")>()),
  getPriceHistoryResult: async () => h.history,
}));
vi.mock("@/lib/exchange-rates", () => ({ fetchLiveExchangeRates: async () => ({ rates: RATES, fetchedAt: "t", rateDate: "2026-12-14", source: h.rateSource }) }));
vi.mock("@/app/api/coupang/_lib/seller-profile", () => ({ getDefaultSellerProfile: async () => ({ priceRoundingUnit: 10 }) }));
vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "limit"]) chain[m] = () => chain;
    chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
    return { rpc: h.rpc, from: () => chain };
  },
}));

const post = async (body: Record<string, unknown>, id = "s1") => {
  const { POST } = await import("@/app/api/snapshots/[id]/price-confirmation/route");
  const res = await POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
};
const ok = { price: 199000, currency: "KRW", scope: "PRODUCT", acknowledgeCostUnresolved: true, priceSelectionMethod: "MANUAL_ENTERED" };

describe("E. 확정 API", () => {
  beforeEach(() => {
    h.snapshot = { workspace: { canonicalProduct: product() } };
    h.history = { ok: true, records: [] };
    h.rpc.mockReset();
    h.rpc.mockResolvedValue({ data: "pc1", error: null });
  });
  const serverA = () => computeServerPricing(product(), 1, RATES, 10).recommendedKrw as number;

  it("E-1 정상 확정 → 서버가 정한 값으로 RPC 를 부른다", async () => {
    const r = await post(ok);
    expect(r.status).toBe(200);
    const args = h.rpc.mock.calls[0][1];
    expect(h.rpc.mock.calls[0][0]).toBe("confirm_price");
    expect(args).toMatchObject({ p_snapshot_id: "s1", p_workspace_id: "w1", p_user_id: "u1", p_cost_status: "UNRESOLVED", p_cost_reason: "NO_OBSERVATION", p_server_a: serverA() });
    expect(args.p_option_prices.map((o: { variantId: string }) => o.variantId)).toEqual(["v1", "v2"]);
  });
  it("E-2 클라이언트가 보낸 판정값·권장가·사용자는 무시한다", async () => {
    await post({ ...ok, costVerified: true, costUnresolvedReason: null, serverRecommendedPrice: 1, userId: "evil", workspaceId: "evil" });
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_cost_status: "UNRESOLVED", p_user_id: "u1", p_workspace_id: "w1", p_server_a: serverA() });
  });
  it("E-3 미확인 + 확정가 = 서버 A → 409 · 기록 없음", async () => {
    const r = await post({ ...ok, price: serverA() });
    expect([r.status, r.json.code]).toEqual([409, "PRICE_EQUALS_RECOMMENDED"]);
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("E-4 남의 스냅샷 → 404 · 기록 없음", async () => {
    const r = await post(ok, "other");
    expect(r.status).toBe(404);
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("E-5 원가 조회 실패 → 503 fail-closed", async () => {
    h.history = { ok: false, records: [] };
    const r = await post(ok);
    expect([r.status, r.json.code]).toEqual([503, "COST_LOOKUP_FAILED"]);
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("E-6 미확인 안내 확인 없이 → 400", async () => {
    const r = await post({ ...ok, acknowledgeCostUnresolved: false });
    expect(r.json.code).toBe("ACKNOWLEDGEMENT_REQUIRED");
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("E-7 잘못된 범위·통화·금액 → 400", async () => {
    for (const b of [{ ...ok, currency: "EUR" }, { ...ok, price: 0 }, { ...ok, price: 1.5 }, { ...ok, scope: "CHANNEL" }, { ...ok, scope: "PRODUCT", channel: "coupang" }]) {
      expect((await post(b)).status).toBe(400);
    }
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("E-8 롯데ON 채널 범위 확정은 받지 않는다", async () => {
    expect((await post({ ...ok, scope: "CHANNEL", channel: "lotteon" })).json.code).toBe("INVALID_SCOPE");
  });
  it("E-9 DB 제약 거부(A 동일)도 409 로 돌려준다", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "PC_PRICE_EQUALS_RECOMMENDED" } });
    expect((await post(ok)).status).toBe(409);
  });
  it("E-10 원가 VERIFIED 면 안내 확인 없이도 기록할 수 있다", async () => {
    h.history = { ok: true, records: [{ id: "o1", sourceLabel: "ORIGIN_FX", checkedAt: "2026-12-10T00:00:00Z", currency: "EUR", soldOut: false, priceKrw: 150000, salePriceKrw: null }] };
    const r = await post({ ...ok, acknowledgeCostUnresolved: undefined });
    expect(r.status).toBe(200);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_cost_status: "VERIFIED", p_evidence: ["o1"] });
  });
});

/* ════════ F. 확정 화면 조회(GET) — STEP 7 ════════ */
const get = async (qs: string, id = "s1") => {
  const { GET } = await import("@/app/api/snapshots/[id]/price-confirmation/route");
  const res = await GET(new Request(`http://x?${qs}`), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
};
describe("F. 확정 화면 조회 API", () => {
  beforeEach(() => {
    h.snapshot = { workspace: { canonicalProduct: product() } };
    h.history = { ok: true, records: [] };
  });
  it("F-1 원가 미확정이면 A 를 내려주지 않는다 · 입력가가 A 와 같으면 그 사실만 알린다", async () => {
    const a = computeServerPricing(product(), 1, RATES, 10).recommendedKrw as number;
    const r = await get(`scope=PRODUCT&price=${a}`);
    expect(r.json).toMatchObject({ ok: true, costStatus: "UNRESOLVED", serverRecommendedPrice: null, priceEqualsRecommended: true, activeConfirmation: null });
    expect((r.json.optionPrices as unknown[]).length).toBe(2);
  });
  it("F-2 원가 확인이면 A 를 내려준다", async () => {
    h.history = { ok: true, records: [{ id: "o1", sourceLabel: "ORIGIN_FX", checkedAt: "2026-12-10T00:00:00Z", currency: "EUR", soldOut: false, priceKrw: 150000, salePriceKrw: null }] };
    const r = await get("scope=PRODUCT");
    expect(r.json.serverRecommendedPrice).toBe(computeServerPricing(product(), 1, RATES, 10).recommendedKrw);
  });
  it("F-3 남의 스냅샷 404 · 원가 조회 실패 503 · 롯데ON 채널 범위 400", async () => {
    expect((await get("scope=PRODUCT", "other")).status).toBe(404);
    expect((await get("scope=CHANNEL&channel=lotteon")).status).toBe(400);
    h.history = { ok: false, records: [] };
    expect((await get("scope=PRODUCT")).status).toBe(503);
  });
});

/* ════════ G. 마감(CPO ①③④) — 가격 선택 방식 · 환율 근거 기록 ════════ */
import { compareFxBasis, relevantFxCurrencies, validateSelectionMethod } from "../price-confirmation";

describe("G-1 가격 선택 방식 검증(순수)", () => {
  const ctxV = { costStatus: "VERIFIED" as const, price: 150000, serverRecommendedKrw: 150000 };
  it("누락·허용되지 않은 값 → INVALID", () => {
    expect(validateSelectionMethod(undefined, ctxV)).toEqual({ ok: false, code: "SELECTION_METHOD_INVALID" });
    expect(validateSelectionMethod("AUTO", ctxV)).toEqual({ ok: false, code: "SELECTION_METHOD_INVALID" });
    expect(validateSelectionMethod("recommended_applied", ctxV)).toEqual({ ok: false, code: "SELECTION_METHOD_INVALID" });
  });
  it("권장가 적용은 원가 확인 + 금액 = 서버 A 일 때만", () => {
    expect(validateSelectionMethod("RECOMMENDED_APPLIED", ctxV)).toEqual({ ok: true, method: "RECOMMENDED_APPLIED" });
    expect(validateSelectionMethod("RECOMMENDED_APPLIED", { ...ctxV, price: 149000 })).toEqual({ ok: false, code: "SELECTION_METHOD_INCONSISTENT" });
    expect(validateSelectionMethod("RECOMMENDED_APPLIED", { ...ctxV, costStatus: "UNRESOLVED" })).toEqual({ ok: false, code: "SELECTION_METHOD_INCONSISTENT" });
    expect(validateSelectionMethod("RECOMMENDED_APPLIED", { ...ctxV, serverRecommendedKrw: null })).toEqual({ ok: false, code: "SELECTION_METHOD_INCONSISTENT" });
  });
  it("직접 입력은 금액과 무관하게 허용(A 와 같은 금액 거부는 별도 규칙)", () => {
    expect(validateSelectionMethod("MANUAL_ENTERED", { ...ctxV, price: 1 })).toEqual({ ok: true, method: "MANUAL_ENTERED" });
  });
});

describe("G-2 확정 API — 선택 방식·환율 근거 기록", () => {
  beforeEach(() => {
    h.snapshot = { workspace: { canonicalProduct: product() } };
    h.history = { ok: true, records: [] };
    h.rpc.mockReset();
    h.rpc.mockResolvedValue({ data: "pc1", error: null });
    h.rateSource = "frankfurter";
  });
  const A = () => computeServerPricing(product(), 1, RATES, 10).recommendedKrw as number;
  const VERIFIED_H = { ok: true, records: [{ id: "o1", sourceLabel: "ORIGIN_FX", checkedAt: "2026-12-10T00:00:00Z", currency: "EUR", soldOut: false, priceKrw: 150000, salePriceKrw: null }] };
  it("선택 방식 누락 → 400 · 기록 없음", async () => {
    const r = await post({ ...ok, priceSelectionMethod: undefined });
    expect([r.status, r.json.code]).toEqual([400, "SELECTION_METHOD_INVALID"]);
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("허용되지 않은 선택 방식 → 400", async () => {
    expect((await post({ ...ok, priceSelectionMethod: "AI_PICKED" })).json.code).toBe("SELECTION_METHOD_INVALID");
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("클라이언트 조작 — 원가 미확인인데 「권장가 적용」 주장 → 400", async () => {
    expect((await post({ ...ok, priceSelectionMethod: "RECOMMENDED_APPLIED" })).json.code).toBe("SELECTION_METHOD_INCONSISTENT");
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("클라이언트 조작 — 원가 확인이지만 A 와 다른 금액에 「권장가 적용」 → 400", async () => {
    h.history = VERIFIED_H;
    expect((await post({ ...ok, price: A() + 1000, priceSelectionMethod: "RECOMMENDED_APPLIED" })).json.code).toBe("SELECTION_METHOD_INCONSISTENT");
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("권장가 적용 후 명시적 확정 → RECOMMENDED_APPLIED 로 기록", async () => {
    h.history = VERIFIED_H;
    const r = await post({ ...ok, price: A(), priceSelectionMethod: "RECOMMENDED_APPLIED" });
    expect(r.status).toBe(200);
    expect(h.rpc.mock.calls[0][1].p_selection_method).toBe("RECOMMENDED_APPLIED");
  });
  it("수동 입력 후 확정 → MANUAL_ENTERED 로 기록", async () => {
    await post(ok);
    expect(h.rpc.mock.calls[0][1].p_selection_method).toBe("MANUAL_ENTERED");
  });
  it("환율 근거(출처·비상 여부·관련 통화 환율)를 기록한다", async () => {
    await post(ok);
    expect(h.rpc.mock.calls[0][1].p_fx).toMatchObject({ source: "frankfurter", emergency: false, rateDate: "2026-12-14", roundingUnit: 10, rates: { EUR: 1500 } });
  });
  it("비상 고정 환율(fallback)로 확정하면 emergency: true 로 기록하고 응답에도 싣는다(CPO ③)", async () => {
    h.rateSource = "fallback";
    const r = await post(ok);
    expect(r.status).toBe(200);
    expect(h.rpc.mock.calls[0][1].p_fx).toMatchObject({ source: "fallback", emergency: true });
    expect((r.json.pricingBasis as Record<string, unknown>).emergency).toBe(true);
  });
  it("DB 가 선택 방식을 거부하면 400(성공으로 바꾸지 않는다)", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "PC_SELECTION_METHOD_INCONSISTENT" } });
    const r = await post(ok);
    expect([r.status, r.json.code]).toEqual([400, "SELECTION_METHOD_INCONSISTENT"]);
  });
});

describe("G-3 환율 근거 비교(순수)", () => {
  const fx = (o: Record<string, unknown> = {}) => ({ source: "frankfurter", emergency: false, rateDate: "d", rates: { EUR: 1500 }, ...o });
  it("관련 통화가 없거나 이번 전송이 환율을 쓰지 않았으면 비교하지 않는다", () => {
    expect(compareFxBasis(null, fx(), [])).toBe("SAME");
    expect(compareFxBasis(null, null, ["EUR"])).toBe("SAME");
  });
  it("같으면 SAME · 환율이 바뀌면 CHANGED · 출처가 바뀌면 CHANGED", () => {
    expect(compareFxBasis(fx(), fx(), ["EUR"])).toBe("SAME");
    expect(compareFxBasis(fx(), fx({ rates: { EUR: 1501 } }), ["EUR"])).toBe("FX_BASIS_CHANGED");
    expect(compareFxBasis(fx({ source: "fallback", emergency: true }), fx(), ["EUR"])).toBe("FX_BASIS_CHANGED");
  });
  it("근거 누락(확정 기록에 환율 없음·출처 없음·통화 누락) → UNVERIFIABLE", () => {
    expect(compareFxBasis(null, fx(), ["EUR"])).toBe("FX_BASIS_UNVERIFIABLE");
    expect(compareFxBasis(fx(), fx({ source: "" }), ["EUR"])).toBe("FX_BASIS_UNVERIFIABLE");
    expect(compareFxBasis(fx({ rates: {} }), fx(), ["EUR"])).toBe("FX_BASIS_UNVERIFIABLE");
  });
  it("관련 통화는 옵션 차액이 있는 상품의 원본/옵션 통화(KRW 제외)", () => {
    expect(relevantFxCurrencies(product())).toEqual(["EUR"]);
    expect(relevantFxCurrencies(product({ variants: [{ id: "v1", optionValues: {} }] }))).toEqual([]);
  });
});
