import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CanonicalProduct, FieldSource, ProvenanceField } from "@commerce/shared";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-G — **정식 링크 저장 경계 · 서버 재검증 · 위조 차단**
 * ═══════════════════════════════════════════════════════════════════════════
 * 운영 `runDomesticPriceCheck` 를 그대로 돌리고(판정·근거·티어는 진짜 코드),
 * 바깥 경계(검색·가격조회·저장)만 스텁으로 관찰한다(`domestic-price-trigger-persistence` 와 같은 하니스).
 * 🔴 CPO 결정 C — HOLD·EXCLUDE 는 정식 링크를 새로 만들지 않는다 · 후보는 사라지지 않는다 ·
 *    셀러 확인이 있어도 **이번 서버 재판정이 SAME 일 때만** 링크가 생긴다.
 */

const WORKSPACE_ID = "11111111-1111-1111-1111-111111111111";
const SNAPSHOT_ID = "0767b19b-0000-0000-0000-000000000001";
/** 국내측 modelCode 추출기가 없는 도메인을 일부러 쓴다 — 실제 HTTP fetch가
 * 일어나는 경로(foretforet.com 등)를 테스트가 건드리지 않게 하기 위함이다.
 * 판정 규칙 자체는 손대지 않는다(compareModelCode가 "unavailable"을 내고
 * deriveMatchTruth가 정직하게 텍스트 등급으로 처리하는 기존 동작 그대로). */
const SHOP_DOMAIN = "kidsboutique.example.com";

interface StoredLink {
  id: string;
  snapshotId: string;
  sourceId: string;
  externalUrl: string;
  matchType: string;
  matchTruth: string | null;
  verified: boolean;
  status: "ACTIVE" | "PAUSED" | "BROKEN_LINK";
}

const hoisted = vi.hoisted(() => ({
  searchDomesticShops: vi.fn(),
  refreshDomesticProductPrice: vi.fn(),
  listDomesticPriceSources: vi.fn(),
  recordDomesticSourceCheckAttempt: vi.fn(),
  upsertCalls: [] as Array<Record<string, unknown>>,
  storedLinks: [] as StoredLink[],
  observationBatches: [] as Array<Array<Record<string, unknown>>>,
  hasObservationTodayCalls: [] as Array<[string, string]>,
  observationExistsToday: false,
}));

vi.mock("@commerce/crawler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@commerce/crawler")>();
  // 매칭 규칙(scoreCandidateMatch/compareModelCode/deriveMatchTruth/
  // decideCandidateEvidence)은 진짜를 그대로 쓴다 — 이번 작업은 판정을 바꾸는
  // 작업이 아니므로, 스텁으로 갈아끼우면 검증의 의미가 사라진다.
  return {
    ...actual,
    searchDomesticShops: hoisted.searchDomesticShops,
    refreshDomesticProductPrice: hoisted.refreshDomesticProductPrice,
  };
});

vi.mock("../../../domestic-price-sources/_lib/domestic-price-source", () => ({
  listDomesticPriceSources: hoisted.listDomesticPriceSources,
  recordDomesticSourceCheckAttempt: hoisted.recordDomesticSourceCheckAttempt,
}));

vi.mock("../../../domestic-price-sources/_lib/domestic-product-link", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../domestic-price-sources/_lib/domestic-product-link")>();
  return {
    ...actual,
    // upsert는 (snapshot_id, source_id) 충돌 키를 가진 진짜 업서트다
    // (domestic-product-link.ts의 onConflict). 스텁도 같은 키로 덮어쓴다 —
    // 같은 스냅샷을 다시 조사해도 링크 행이 늘지 않는다는 성질을 그대로 재현.
    upsertDomesticProductLink: vi.fn(async (input: Record<string, unknown>) => {
      hoisted.upsertCalls.push(input);
      const key = `${input.snapshotId}:${input.sourceId}`;
      const link: StoredLink = {
        id: key,
        snapshotId: input.snapshotId as string,
        sourceId: input.sourceId as string,
        externalUrl: input.externalUrl as string,
        matchType: input.matchType as string,
        matchTruth: (input.matchTruth as string) ?? null,
        verified: input.verified as boolean,
        status: "ACTIVE",
      };
      const existing = hoisted.storedLinks.findIndex((l) => l.id === key);
      if (existing >= 0) hoisted.storedLinks[existing] = link;
      else hoisted.storedLinks.push(link);
      return { ok: true as const, link: link as never };
    }),
    listDomesticProductLinks: vi.fn(async (snapshotId: string) =>
      hoisted.storedLinks.filter((l) => l.snapshotId === snapshotId),
    ),
  };
});

vi.mock("../price-observations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../price-observations")>();
  return {
    ...actual,
    hasObservationToday: vi.fn(async (snapshotId: string, source: string) => {
      hoisted.hasObservationTodayCalls.push([snapshotId, source]);
      return hoisted.observationExistsToday;
    }),
    recordPriceObservations: vi.fn(async (observations: Array<Record<string, unknown>>) => {
      if (observations.length > 0) hoisted.observationBatches.push(observations);
      return { ok: true as const, count: observations.length };
    }),
  };
});

// vi.mock 은 호이스팅되므로 이 static import는 이미 스텁이 끼워진 모듈 그래프를
// 받는다 — 테스트 안에서 await import()로 부르면 @commerce/crawler 변환 비용이
// 첫 테스트의 타임아웃으로 잡힌다(실제로 그랬다).
const { runDomesticPriceCheck } = await import("../run-domestic-price-check");
const { backfillCanonicalProduct, buildProductIdentityDna } = await import("@commerce/shared");
const { reviewKey } = await import("../candidate-review");

function field<T>(value: T, source: FieldSource = "ORIGINAL"): ProvenanceField<T> {
  return { value, source, confidence: 0.9 };
}

function makeProduct(): CanonicalProduct {
  return {
    sourceUrl: "https://bobochoses.com/en-kr/products/b226ac043-mystery-bc-half-zipped-sweatshirt",
    title: field("Mystery BC Half Zipped Sweatshirt"),
    brand: field("Bobo Choses"),
    price: field({ amount: 75, currency: "EUR" }),
    priceValidity: "VALID",
    sku: field("B226AC043"),
    description: field("Product code B226AC043"),
    material: field(""),
    color: field(""),
    recommendedAge: field(""),
    manufacturer: field(""),
  } as unknown as CanonicalProduct;
}

function makeSource() {
  return {
    id: "source-1",
    name: "키즈부티크",
    domain: SHOP_DOMAIN,
    url: `https://${SHOP_DOMAIN}`,
    currency: "KRW",
    // 빈 배열 = category_scope를 주장하지 않는 소스. sourceFitsScopes가 항상
    // 통과시킨다(카테고리 엔진은 이번 작업에서 건드리지 않는다).
    categoryScope: [] as string[],
    priority: "P0" as const,
    collectionStrategy: "AUTO_SCRAPE" as const,
    status: "ACTIVE" as const,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastCheckedAt: null,
    lastSuccessAt: null,
    source: "SYSTEM" as const,
    sourceType: "VERTICAL" as const,
    enabled: true,
    catalogEnabled: true,
    workspaceEnabled: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function searchHit(extra: Record<string, unknown> = {}, url = `https://${SHOP_DOMAIN}/product/b226ac043`) {
  return [
    {
      shopId: "source-1",
      shopName: "키즈부티크",
      domain: SHOP_DOMAIN,
      status: "ok" as const,
      candidates: [
        {
          title: "보보쇼즈 미스터리 BC 하프집 스웨트셔츠",
          url,
          price: { amount: 129000, currency: "KRW" },
          imageUrl: null,
          confidence: 0.97,
          matchLevel: "very_high" as const,
          matchReasons: ["브랜드 일치", "상품명 일치"],
          ...extra,
        },
      ],
    },
  ];
}

beforeEach(() => {
  hoisted.upsertCalls.length = 0;
  hoisted.storedLinks.length = 0;
  hoisted.observationBatches.length = 0;
  hoisted.hasObservationTodayCalls.length = 0;
  hoisted.observationExistsToday = false;
  hoisted.searchDomesticShops.mockReset();
  hoisted.refreshDomesticProductPrice.mockReset();
  hoisted.listDomesticPriceSources.mockReset();
  hoisted.recordDomesticSourceCheckAttempt.mockReset();

  hoisted.listDomesticPriceSources.mockResolvedValue([makeSource()]);
  hoisted.searchDomesticShops.mockResolvedValue(searchHit());
  hoisted.refreshDomesticProductPrice.mockResolvedValue({
    status: "OK",
    price: { amount: 129000, currency: "KRW" },
    salePriceKrw: null,
    originalPriceKrw: null,
    soldOut: false,
  });
  hoisted.recordDomesticSourceCheckAttempt.mockResolvedValue(undefined);
});

const PRODUCT_URL = `https://${SHOP_DOMAIN}/product/b226ac043`;

async function run(opts: { verifiedSameUrlKeys?: string[] } = {}) {
  const product = backfillCanonicalProduct(makeProduct());
  return runDomesticPriceCheck({
    snapshotId: SNAPSHOT_ID,
    workspaceId: WORKSPACE_ID,
    dna: buildProductIdentityDna(product),
    description: product.description.value || undefined,
    ...(opts.verifiedSameUrlKeys ? { verifiedSameUrlKeys: opts.verifiedSameUrlKeys } : {}),
  } as never);
}
function hit(extra: Record<string, unknown>, url = PRODUCT_URL) {
  hoisted.searchDomesticShops.mockResolvedValue(searchHit(extra, url));
}

describe("4-G ① 정식 링크 저장 경계 — HOLD·EXCLUDE 차단 · SAME 허용", () => {
  it("G-1 🟢 서버 판정 SAME → 정식 링크 1건 · 「보류」 행 0", async () => {
    hit({ crossSellerVerdict: "SAME" });
    const r = await run();
    expect(hoisted.upsertCalls).toHaveLength(1);
    expect(r.sellerConfirmationEvidence?.some((x) => x.linkStatus === "NOT_LINKED")).toBe(false);
  });

  for (const verdict of ["PRESUMED_SAME", "SIMILAR", "UNKNOWN"] as const) {
    it(`G-2 🔴 HOLD(${verdict}) → 정식 링크 0 · 관측 0 · 「판매자 확인 필요」 1 (후보 유지)`, async () => {
      hit({ crossSellerVerdict: verdict });
      const r = await run();
      expect(hoisted.upsertCalls).toHaveLength(0);
      expect(hoisted.observationBatches).toHaveLength(0);
      expect(r.linksCreatedOrUpdated).toBe(0);
      expect(r.sellerConfirmationEvidence).toHaveLength(1);
      expect(r.sellerConfirmationEvidence?.[0]).toMatchObject({
        linkStatus: "NOT_LINKED",
        identityStatus: "HOLD",
        source: "DOMESTIC_REGISTRY",
        discoveredUrl: PRODUCT_URL,
        sellerConfirmedSame: false,
      });
      expect(r.sellerConfirmationEvidence?.[0].exclusionReason).toBeTruthy();
    });
  }

  it("G-3 🔴 EXCLUDE(CONFLICT) → 정식 링크 0 · 셀러 확인 구역 0 · 진단 구역에만 EXCLUDE_NOT_LINKED", async () => {
    hit({ crossSellerVerdict: "CONFLICT" });
    const r = await run();
    expect(hoisted.upsertCalls).toHaveLength(0);
    expect(r.sellerConfirmationEvidence ?? []).toHaveLength(0);
    const weak = (r as unknown as { weakCandidateEvidence?: { dropGate?: string; discoveredUrl?: string }[] })
      .weakCandidateEvidence ?? [];
    expect(weak.some((w) => w.dropGate === "EXCLUDE_NOT_LINKED" && w.discoveredUrl === PRODUCT_URL)).toBe(true);
    // 🔴 진단 행에 셀러 확인/판정 칸이 실리지 않는다
    const ex = weak.find((w) => w.dropGate === "EXCLUDE_NOT_LINKED") as unknown as Record<string, unknown>;
    for (const k of ["linkStatus", "matchTruth", "aggregationBasis", "priceTier", "verified"]) expect(k in ex).toBe(false);
  });

  it("G-4 🔴 기존 HOLD 링크 행은 삭제·백필되지 않는다(이번 실행이 HOLD 여도)", async () => {
    hoisted.storedLinks.push({
      id: `${SNAPSHOT_ID}:source-1`, snapshotId: SNAPSHOT_ID, sourceId: "source-1",
      externalUrl: PRODUCT_URL, matchType: "COMPARISON", matchTruth: "TEXT_CONFIRMED", verified: false, status: "ACTIVE",
    });
    const before = JSON.stringify(hoisted.storedLinks);
    hit({ crossSellerVerdict: "PRESUMED_SAME" });
    await run();
    expect(JSON.stringify(hoisted.storedLinks)).toBe(before);
    expect(hoisted.upsertCalls).toHaveLength(0);
  });

  it("G-5 🔴 검색(재수집) 실패 → 링크 0 · 정식 링크로 폴백하지 않는다", async () => {
    hoisted.searchDomesticShops.mockResolvedValue([
      { shopId: "source-1", shopName: "키즈부티크", domain: SHOP_DOMAIN, status: "error", candidates: [], error: "timeout" },
    ]);
    const r = await run();
    expect(hoisted.upsertCalls).toHaveLength(0);
    expect(r.linksCreatedOrUpdated).toBe(0);
  });
});

describe("4-G ② 서버 재검증 — 셀러 확인은 링크 근거가 아니다", () => {
  it("R-1 🔴 셀러 SAME 확인 + 서버 재판정 HOLD → 링크 0 · 「판매자 확인 기록 있음」 · 재판정 보류 문구", async () => {
    hit({ crossSellerVerdict: "PRESUMED_SAME" });
    const r = await run({ verifiedSameUrlKeys: [reviewKey(PRODUCT_URL)] });
    expect(hoisted.upsertCalls).toHaveLength(0);
    expect(r.sellerConfirmationEvidence?.[0]).toMatchObject({ linkStatus: "NOT_LINKED", sellerConfirmedSame: true });
    expect(r.sellerConfirmationEvidence?.[0].exclusionReason).toContain("이번 서버 재판정");
  });

  it("R-2 🔴 셀러 SAME 확인 + 서버 재판정 CONFLICT → 링크 0 (셀러 확인으로 EXCLUDE 를 뚫지 못한다)", async () => {
    hit({ crossSellerVerdict: "CONFLICT" });
    await run({ verifiedSameUrlKeys: [reviewKey(PRODUCT_URL)] });
    expect(hoisted.upsertCalls).toHaveLength(0);
  });

  it("R-3 🟢 셀러 SAME 확인 + 서버 재판정 SAME → 링크 1 · 집계 근거 SELLER_CONFIRMED", async () => {
    hit({ crossSellerVerdict: "SAME" });
    await run({ verifiedSameUrlKeys: [reviewKey(PRODUCT_URL)] });
    expect(hoisted.upsertCalls).toHaveLength(1);
    expect(hoisted.upsertCalls[0].aggregationBasis).toBe("SELLER_CONFIRMED");
  });

  it("R-4 🔴 URL 이 바뀌면 이전 셀러 확인이 따라가지 않는다(다른 URL 키)", async () => {
    hit({ crossSellerVerdict: "SAME" }, `https://${SHOP_DOMAIN}/product/b226ac043-other`);
    await run({ verifiedSameUrlKeys: [reviewKey(PRODUCT_URL)] });
    expect(hoisted.upsertCalls).toHaveLength(1);
    expect(hoisted.upsertCalls[0].aggregationBasis).not.toBe("SELLER_CONFIRMED");
  });

  it("R-5 🔴 후보에 위조 판정 칸(matchTruth·aggregationBasis)이 실려 와도 서버가 다시 계산한다", async () => {
    hit({ crossSellerVerdict: "PRESUMED_SAME", matchTruth: "EXACT_IDENTIFIER", aggregationBasis: "CODE_CONFIRMED", verified: true });
    const r = await run();
    expect(hoisted.upsertCalls).toHaveLength(0);
    // 🔴 위조 칸이 셀러 행으로 새어 나오지도 않는다(판정 칸을 싣지 않는다 — DIP-01 경계)
    const sc = r.sellerConfirmationEvidence?.[0] as unknown as Record<string, unknown>;
    expect(sc.linkStatus).toBe("NOT_LINKED");
    for (const k of ["matchTruth", "aggregationBasis", "verified", "priceTier"]) expect(k in sc).toBe(false);
  });
});

describe("4-G ③ 중복·동시 요청 — 정식 링크 중복 0", () => {
  it("D-1 같은 SAME 후보를 두 번 → 링크 행 1 (upsert 키 snapshot×source)", async () => {
    hit({ crossSellerVerdict: "SAME" });
    await run();
    await run();
    expect(hoisted.storedLinks).toHaveLength(1);
  });
  it("D-2 동시 두 요청 → 링크 행 1", async () => {
    hit({ crossSellerVerdict: "SAME" });
    await Promise.all([run(), run()]);
    expect(hoisted.storedLinks).toHaveLength(1);
  });
});

describe("4-G ④ 경로 소스 계약 — 클라이언트 판정 입력 0 · 셀러 저장 경로는 링크를 쓰지 않는다", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const api = join(__dirname, "../..");
  const checkRoute = strip(readFileSync(join(api, "check/route.ts"), "utf8"));
  const reviewRoute = strip(readFileSync(join(api, "[snapshotId]/candidate-reviews/route.ts"), "utf8"));
  const runner = strip(readFileSync(join(__dirname, "../run-domestic-price-check.ts"), "utf8"));

  it("S-1 /check 는 body 에서 판정 칸을 읽지 않는다(snapshotId · candidateUrls 만)", () => {
    for (const k of ["crossSellerVerdict", "aggregationBasis", "humanVerdict"]) {
      expect(checkRoute).not.toMatch(new RegExp(`body\\??\\.${k}`));
    }
    expect(checkRoute).not.toMatch(/body\??\.matchTruth/);
  });
  it("S-2 셀러 검토 저장 route 는 정식 링크를 만들지 않는다", () => {
    expect(reviewRoute).not.toContain("upsertDomesticProductLink");
    expect(reviewRoute).not.toContain("domestic_product_links");
  });
  it("S-3 셀러 검토 저장 route 는 인증 + 워크스페이스 소유 스냅샷 확인 뒤에만 쓴다", () => {
    const post = reviewRoute.slice(reviewRoute.indexOf("export async function POST"));
    expect(post.indexOf("requireUser()")).toBeGreaterThanOrEqual(0);
    expect(post.indexOf("resolveOrigin(snapshotId, auth.user.workspaceId)")).toBeGreaterThan(post.indexOf("requireUser()"));
    expect(post.indexOf("saveHumanVerdict(")).toBeGreaterThan(post.indexOf("resolveOrigin(snapshotId, auth.user.workspaceId)"));
    expect(post).toContain("workspaceId: auth.user.workspaceId");
  });
  it("S-4 runner 는 링크 저장 «앞» 에서 isPermanentLinkAllowed 로 끊고, 링크 삭제 경로가 없다", () => {
    const gate = runner.indexOf("isPermanentLinkAllowed({");
    const upsert = runner.indexOf("upsertDomesticProductLink({");
    expect(gate).toBeGreaterThan(0);
    expect(upsert).toBeGreaterThan(gate);
    expect(runner.indexOf("runVisionEvidence(")).toBeGreaterThan(gate);
    expect(runner).not.toMatch(/domestic_product_links[\s\S]{0,80}\.delete\(/);
  });
});

describe("4-G ⑤ 서버/화면 집계 자격 parity — AXIS_SCORE 는 저장되지 않아도 자동 집계 0", async () => {
  const basisMod = await import("../domestic-price-aggregation-basis");
  it("P-1 🔴 085 미적용 DB(저장 근거 null 폴백) 에서 읽는 쪽이 재계산해도 자동 집계 자격 없음", () => {
    // 085 적용 뒤: AXIS_SCORE 그대로 저장. 085 미적용 DB 는 저장 계층이 null 로 폴백한다(X-3).
    // 읽는 쪽(market-intelligence:416)은 matchTruth·verified 로 재계산한다 — 축 합계 SAME 은 TEXT_CONFIRMED·미검증
    const readBack = basisMod.resolveDomesticAggregationBasis({ matchTruth: "TEXT_CONFIRMED", verified: false });
    expect(basisMod.qualifiesForDomesticPriceAggregation(readBack)).toBe(false);
    // 🟡 085 미적용 DB 에서만 라벨이 NAME_ONLY 로 읽힌다(자격은 같고 사유 문구만 다르다 · 085 적용으로 해소)
    expect(readBack).toBe("NAME_ONLY");
  });
  it("P-2 🔴 판정 시점 산출(AXIS_SCORE) 과 읽는 쪽 재계산(NAME_ONLY) 의 «자격» 이 같다", () => {
    const atJudge = basisMod.resolveDomesticAggregationBasis({ matchTruth: "TEXT_CONFIRMED", verified: false, crossSellerVerdict: "SAME", identityBasis: null } as never);
    expect(atJudge).toBe("AXIS_SCORE");
    expect(basisMod.domesticAggregationEligibility(atJudge)).toBe(
      basisMod.domesticAggregationEligibility(basisMod.resolveDomesticAggregationBasis({ matchTruth: "TEXT_CONFIRMED", verified: false })),
    );
  });
});

describe("4-G ⑥ CPO 검수 — 정식 링크 = 서버 최종 verdict SAME «하나»", async () => {
  const basisMod = await import("../domestic-price-aggregation-basis");
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  it("V-1 🔴 품번 근거(EXACT/STRONG)만으로는 최종 판정 HOLD/EXCLUDE 를 우회하지 못한다", () => {
    for (const verdict of ["PRESUMED_SAME", "SIMILAR", "UNKNOWN", "CONFLICT", null]) {
      for (const matchTruth of ["EXACT_IDENTIFIER", "STRONG_IDENTIFIER"]) {
        expect(basisMod.isPermanentLinkAllowed({ crossSellerVerdict: verdict, matchTruth } as never)).toBe(false);
      }
    }
  });
  it("V-2 🟢 최종 verdict SAME 이면 근거 등급과 무관하게 링크 자격(집계 자격은 별도)", () => {
    for (const matchTruth of ["EXACT_IDENTIFIER", "TEXT_CONFIRMED", null]) {
      expect(basisMod.isPermanentLinkAllowed({ crossSellerVerdict: "SAME", matchTruth } as never)).toBe(true);
    }
  });
  /**
   * 🔵 PERMANENT-LINK-TRUTH-GATE-01(CPO 승인 2026-12-25) — 옛 V-3(「runner 게이트는 matchTruth 를 넘기지 않는다」)을 갱신한다.
   *    12-16 의 목적(품번 근거로 HOLD/EXCLUDE 우회 금지)은 그대로 V-1 이 지킨다 — matchTruth 는 링크를 «열지» 못한다.
   *    바뀐 것은 하나 — **최종 matchTruth=CONFLICT 는 링크를 «막는다»**(판정 SAME 이어도).
   */
  it("V-3 🔴 runner 저장 게이트는 최종 matchTruth 를 «막는 방향» 으로만 넘긴다", () => {
    const src = readFileSync(join(__dirname, "../run-domestic-price-check.ts"), "utf8");
    const at = src.indexOf("isPermanentLinkAllowed({");
    const call = src.slice(at, src.indexOf("})", at) + 2);
    expect(call).toContain("crossSellerVerdict: best.crossSellerVerdict ?? null");
    expect(call).toContain("matchTruth: finalMatchTruth");
  });
  it("V-4 🔴 판정 SAME 이어도 최종 matchTruth CONFLICT 면 정식 링크 자격이 없다 · 다른 최종 등급은 기존 그대로", () => {
    expect(basisMod.isPermanentLinkAllowed({ crossSellerVerdict: "SAME", matchTruth: "CONFLICT" })).toBe(false);
    for (const matchTruth of ["EXACT_IDENTIFIER", "STRONG_IDENTIFIER", "TEXT_CONFIRMED", "SIMILAR", "INSUFFICIENT_EVIDENCE", null, undefined]) {
      expect(basisMod.isPermanentLinkAllowed({ crossSellerVerdict: "SAME", matchTruth }), String(matchTruth)).toBe(true);
    }
    for (const verdict of ["PRESUMED_SAME", "SIMILAR", "UNKNOWN", "CONFLICT", null]) {
      expect(basisMod.isPermanentLinkAllowed({ crossSellerVerdict: verdict, matchTruth: "CONFLICT" }), String(verdict)).toBe(false);
    }
  });
});
