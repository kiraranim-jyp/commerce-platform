import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CanonicalProduct } from "@commerce/shared";
import type { ComparisonCandidate, ComparisonQuery, MatchTruth } from "@commerce/crawler";

/**
 * MATCHING-FIX-01 Phase C/E(CEO 지시, 2026-09-16) — **저장 경로 회귀**.
 *
 * ══ 왜 이 파일이 생겼나 ══════════════════════════════════════════════════════
 * CEO 감사가 찾아낸 구멍: "저장 경로 회귀 테스트가 **없다**. B226AC042 ↔
 * B226AC043 conflict 보호(model-code.ts:75-82)가 실제 DB 에서 TEXT_CONFIRMED
 * 1.00 으로 4행 살아 있는 것을 아무 테스트도 못 잡았다."
 *
 * 판정기 단위 테스트는 그 보호가 «살아 있다»고 말한다(cross-seller-matching.test.ts).
 * 그런데 DB 에는 그 쌍이 TEXT_CONFIRMED 로 남아 있었다 — 두 문장이 동시에 참일 수
 * 있는 이유는 **판정기에 그 품번이 도달하지 못하면** 같은 보호가 발화하지 않기
 * 때문이다. 즉 이 파일이 재는 것은 「규칙이 옳은가」가 아니라
 * **「규칙이 저장되는 그 행까지 실제로 닿는가」**다.
 *
 * ══ 무엇을 진짜로 돌리는가 ═══════════════════════════════════════════════════
 * runDomesticPriceCheck(DB 에 링크를 남기는 유일한 경로)를 그대로 돌린다. 바깥
 * 경계 셋만 바꿔 끼운다 — 편집샵 검색 응답 · 가격 재조회 · 저장소.
 * matching-2.0-integration.test.ts 와 같은 방식, 같은 실측 픽스처다.
 */

const WORKSPACE_ID = "11111111-1111-1111-1111-111111111111";
const SNAPSHOT_ID = "0767b19b-0000-0000-0000-0000000000bb";
const BOBO_DOMAIN = "bobochoses.com";
const BOBO_KRW = 168000;
/**
 * MI-REAL-05(CEO 지시, 2026-09-20) — **원본과 후보가 «다른 listing» 이 되게 한다.**
 *
 * 이 파일의 boboProduct/boboCandidate 는 같은 fixture 에서 URL 을 만든다. 그래서
 * 같은 품번을 넣으면 원본과 후보가 **문자 그대로 같은 URL** 이 됐다. 그 상태로
 * 「동일 품번 → EXACT」를 검증하고 있었다 — 의도는 맞지만 재료가 자기참조였다.
 *
 * 🔴 자기참조 차단(isSelfReferenceCandidate)을 위한 «예외»가 아니다. 실제
 *    Production 에서 관측된 모양으로 fixture 를 교정하는 것이다 — 원본은 글로벌
 *    스토어프런트(`/en-kr/products/…`), 후보는 KR 스토어프런트(`/products/…`)다
 *    (MI-REAL-04 #1 에서 실물 검증한 그 쌍의 URL 모양 그대로).
 *
 * 품번 추출은 양쪽 다 경로의 **마지막 세그먼트**만 읽으므로(extractUrlSlug /
 * extractBobochosesModelCode) 이 접두사는 품번 판정에 영향을 주지 않는다.
 */
const BOBO_ORIGIN_MARKET_PATH = "/en-kr";

const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../../../../../packages/crawler/src/__tests__/fixtures",
);

interface StoredLink {
  id: string;
  snapshotId: string;
  sourceId: string;
  externalUrl: string;
  externalProductId: string | null;
  matchedBrand: string | null;
  matchedTitle: string | null;
  matchedModelName: string | null;
  matchedColor: string | null;
  matchType: string;
  matchConfidence: number;
  matchTruth: MatchTruth | null;
  matchReasons: string[];
  verified: boolean;
  status: "ACTIVE" | "PAUSED" | "BROKEN_LINK";
  updatedAt: string;
  /**
   * 🔵 CORE SPRINT 3 후속 — 실제 저장 계층(`upsertDomesticProductLink`)이 쓰는 두 칸(055 `cross_seller_verdict` ·
   *    084/085 `aggregation_basis`)을 이 모형도 담는다. 🔴 전엔 빠져 있어 «운영보다 가난한 저장» 을 재고 있었다.
   */
  crossSellerVerdict: string | null;
  aggregationBasis: string | null;
}

const hoisted = vi.hoisted(() => ({
  queries: [] as ComparisonQuery[],
  candidatesForSearch: [] as ComparisonCandidate[],
  storedLinks: [] as StoredLink[],
  observationBatches: [] as Array<Array<Record<string, unknown>>>,
  listDomesticPriceSources: vi.fn(),
  recordDomesticSourceCheckAttempt: vi.fn(),
  /**
   * 🔵 PERMANENT-LINK-TRUTH-GATE-01 — 국내 상세 품번 추출기(`fetchDomesticModelCode`)의 응답만 대신한다.
   *    `null` 이면 운영 함수 그대로다(기존 테스트 동작 불변). 판정·관문·저장은 운영 함수다.
   */
  domesticModelCodeOverride: null as string | null,
}));

vi.mock("@commerce/crawler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@commerce/crawler")>();
  return {
    ...actual,
    // 검색 «응답»만 가짜다. 점수도 판정도 운영 함수가 그 자리에서 계산한다.
    searchDomesticShops: vi.fn(async (query: ComparisonQuery) => {
      hoisted.queries.push(query);
      return [
        {
          shopId: "bobo-kr",
          shopName: "Bobo Choses 공식몰",
          domain: BOBO_DOMAIN,
          status: "ok" as const,
          candidates: actual.withConfidence(query, hoisted.candidatesForSearch),
        },
      ];
    }),
    fetchDomesticModelCode: vi.fn(async (domain: string, url: string) =>
      hoisted.domesticModelCodeOverride ?? actual.fetchDomesticModelCode(domain, url),
    ),
    refreshDomesticProductPrice: vi.fn(async () => ({
      status: "OK" as const,
      price: { amount: BOBO_KRW, currency: "KRW" },
      salePriceKrw: null,
      originalPriceKrw: null,
      soldOut: false,
    })),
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
    upsertDomesticProductLink: vi.fn(async (input: Record<string, unknown>) => {
      const link: StoredLink = {
        id: `${input.snapshotId}:${input.sourceId}`,
        snapshotId: input.snapshotId as string,
        sourceId: input.sourceId as string,
        externalUrl: input.externalUrl as string,
        externalProductId: (input.externalProductId as string) ?? null,
        matchedBrand: (input.matchedBrand as string) ?? null,
        matchedTitle: (input.matchedTitle as string) ?? null,
        matchedModelName: (input.matchedModelName as string) ?? null,
        matchedColor: (input.matchedColor as string) ?? null,
        matchType: input.matchType as string,
        matchConfidence: input.matchConfidence as number,
        matchTruth: (input.matchTruth as MatchTruth) ?? null,
        matchReasons: (input.matchReasons as string[]) ?? [],
        verified: input.verified as boolean,
        status: "ACTIVE",
        updatedAt: "2026-09-16T00:00:00.000Z",
        crossSellerVerdict: (input.crossSellerVerdict as string | null | undefined) ?? null,
        aggregationBasis: (input.aggregationBasis as string | null | undefined) ?? null,
      };
      const existing = hoisted.storedLinks.findIndex((l) => l.id === link.id);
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
    hasObservationToday: vi.fn(async () => false),
    recordPriceObservations: vi.fn(async (observations: Array<Record<string, unknown>>) => {
      if (observations.length > 0) hoisted.observationBatches.push(observations);
      return { ok: true as const, count: observations.length };
    }),
  };
});

const { runDomesticPriceCheck } = await import("../run-domestic-price-check");
const { priceTierFromLink } = await import("../../../domestic-price-sources/_lib/domestic-product-link");
const { describeVerification, readMatchProvenance, verificationPhrase } = await import(
  "../../../domestic-price-sources/_lib/match-provenance"
);
const { productFactsFromShopifyProduct, productFactsFromSmallableHtml } = await import(
  "@commerce/crawler/src/comparison-search/seller-facts"
);
const { buildProductIdentityDna } = await import("@commerce/shared");

/* ─────────────────────────── 실측 픽스처 → 입력 ─────────────────────────── */

interface BoboFixture {
  title: string;
  handle: string;
  url: string;
  description: string;
  vendor: string;
  type: string;
  tags: string[];
  options: { name?: string; values?: string[] }[];
}

function boboFixture(code: string): BoboFixture {
  return JSON.parse(readFileSync(path.join(FIXTURES, `bobochoses-${code.toLowerCase()}.json`), "utf8")) as BoboFixture;
}

const field = <T,>(value: T, source: "ORIGINAL" | "USER_EDITED" = "ORIGINAL") => ({
  value,
  source,
  confidence: source === "USER_EDITED" ? 1 : 0.9,
});

/** 등록상품(Bobo 공식몰). 공식몰 URL 앞머리에 브랜드 품번이 그대로 들어 있어
 *  resolveBrandModelCode 가 그 조각을 읽는다 — 그게 이 테스트의 출발점이다. */
function boboProduct(
  code: string,
  opts?: { colorSource?: "ORIGINAL" | "USER_EDITED"; color?: string; marketPath?: string },
): CanonicalProduct {
  const p = boboFixture(code);
  return {
    sourceUrl: `https://${BOBO_DOMAIN}${opts?.marketPath ?? ""}${p.url}`,
    title: field(p.title),
    brand: field("Bobo Choses"),
    sku: field(""),
    modelName: field(""),
    color: field(opts?.color ?? "", opts?.colorSource ?? "ORIGINAL"),
    material: field(""),
    description: field(p.description.replace(/<[^>]+>/g, " ")),
    recommendedAge: field(""),
    images: [],
    optionGroups: p.options.map((o) => ({ name: o.name ?? "Size", values: o.values ?? [] })),
    breadcrumbPath: [p.type, ...p.tags],
  } as unknown as CanonicalProduct;
}

/**
 * 🔵🔵 **SELF-REFERENCE-NARROW-FIX-04 — 이 helper 의 «스캐폴딩» 을 고쳤다**(CPO 2026-10-31).
 *
 * 🔴 이 파일의 테스트들은 「원상품과 **다른 listing** 인 후보가 저장까지 간다」를
 *    검증한다. 전에는 그 「다름」을 **원상품에만 `/en-kr` 로케일을 붙여** 만들었다
 *    (`BOBO_ORIGIN_MARKET_PATH`). 🔴 그런데 새 자기참조 정책에서 **로케일 차이는
 *    더 이상 다른 listing 이 아니다** ⟹ 같은 품번 케이스가 자기참조로 빠졌다.
 *
 * 🟢 **assertion 을 뒤집지 않았다**(CPO 명시). 대신 후보에 **실제 listing 식별자**
 *    (`?variant=`)를 줘서 「다른 listing」이라는 **테스트 본래 의도를 보존** 한다:
 * ```
 * same host · same handle · **different identifying parameter**
 *   → NOT self-reference → 링크 생성/저장 보호 그대로
 * ```
 * 🔴 `variant` 는 `canonicalListingKey` 가 **식별자로 보존하는** 파라미터다
 *    (P0-A.29-E 가 그 구분에 의존한다) — 새 규칙을 만든 것이 아니다.
 */
const BOBO_CANDIDATE_VARIANT = "99001";

function boboCandidate(code: string): ComparisonCandidate {
  const p = boboFixture(code);
  return {
    title: p.title,
    url: `https://${BOBO_DOMAIN}${p.url}?variant=${BOBO_CANDIDATE_VARIANT}`,
    price: { amount: BOBO_KRW, currency: "KRW" },
    imageUrl: null,
    confidence: 0,
    priceSource: "detail",
    facts: productFactsFromShopifyProduct(
      {
        title: p.title,
        handle: p.handle,
        url: p.url,
        body: p.description,
        vendor: p.vendor,
        type: p.type,
        tags: p.tags,
        options: p.options,
      },
      BOBO_DOMAIN,
    ),
  };
}

function smallableProduct(file: string, productId: string): CanonicalProduct {
  const html = readFileSync(path.join(FIXTURES, file), "utf8");
  const facts = productFactsFromSmallableHtml(html, productId);
  if (!facts) throw new Error(`smallable 픽스처를 읽지 못했다: ${file}`);
  return {
    sourceUrl: facts.sourceUrl,
    title: field(facts.title),
    brand: field(facts.brand ?? ""),
    sku: field(facts.sellerSku ?? ""),
    modelName: field(""),
    color: field(facts.colorText ?? ""),
    material: field(""),
    description: field(facts.materialText ?? ""),
    recommendedAge: field(""),
    images: [],
    optionGroups: [{ name: "Size", values: facts.sizeLabels }],
    breadcrumbPath: facts.audienceSignals,
  } as unknown as CanonicalProduct;
}

function boboSource() {
  return {
    id: "bobo-kr",
    name: "Bobo Choses 공식몰",
    domain: BOBO_DOMAIN,
    url: `https://${BOBO_DOMAIN}`,
    currency: "KRW",
    categoryScope: [] as string[],
    priority: "P0" as const,
    collectionStrategy: "AUTO_API" as const,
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

async function runCheck(product: CanonicalProduct) {
  return runDomesticPriceCheck({
    snapshotId: SNAPSHOT_ID,
    workspaceId: WORKSPACE_ID,
    dna: buildProductIdentityDna(product),
    description: product.description?.value || undefined,
  });
}

beforeEach(() => {
  hoisted.queries.length = 0;
  hoisted.storedLinks.length = 0;
  hoisted.observationBatches.length = 0;
  hoisted.candidatesForSearch = [];
  hoisted.domesticModelCodeOverride = null;
  hoisted.listDomesticPriceSources.mockReset();
  hoisted.recordDomesticSourceCheckAttempt.mockReset();
  hoisted.listDomesticPriceSources.mockResolvedValue([boboSource()]);
  hoisted.recordDomesticSourceCheckAttempt.mockResolvedValue(undefined);
});

/* ═════════ ① 🔴 저장 경로 회귀 — 품번 충돌 보호가 DB 행까지 닿는가 ═════════ */

describe("MATCHING-FIX-01 ①: B226AC042 ↔ B226AC043 이 저장까지 가면 어떻게 되나", () => {
  /**
   * 🔴 감사가 지적한 그 자리. 이 쌍은 제목이 글자 하나까지 같고 색상이 제목에
   * 없어서 텍스트로는 원리상 구분되지 않는다 — 품번만이 판별 근거다.
   */
  it("등록상품이 B226AC043 이고 검색이 B226AC042 를 물어오면, 링크 자체가 생기지 않는다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC042")];
    const result = await runCheck(boboProduct("B226AC043"));

    // 어느 쪽이든 «동일상품 가격»에 들어가면 안 된다. 두 가지 중 하나여야 한다:
    //   ① 링크가 아예 안 생긴다(NOT_MATCHED)  ② 생기되 EXCLUDED 티어다
    if (result.linksCreatedOrUpdated === 0) {
      expect(hoisted.storedLinks).toHaveLength(0);
    } else {
      const link = hoisted.storedLinks[0]!;
      expect(link.matchTruth).toBe("CONFLICT");
      expect(priceTierFromLink(link)).toBe("EXCLUDED");
    }
    // 어느 경우든 이 가격은 관측으로도 저장되지 않는다.
    expect(result.pricesRecorded).toBe(0);
  });

  /**
   * 🔴 위 결과가 «우연히» 그런 게 아니라는 것. 같은 품번(B226AC043)이 «다른
   * listing» 으로 후보에 오면 링크가 생기고 동일상품 가격에 들어간다 — 즉 이
   * 파이프라인은 살아 있고, 위에서 막힌 것은 품번 충돌 때문이다(역방향 증명).
   *
   * MI-REAL-05 — 원본은 글로벌 스토어프런트, 후보는 KR 스토어프런트다.
   * 예전에는 둘이 같은 URL 이어서 자기참조였다(BOBO_ORIGIN_MARKET_PATH 주석 참고).
   */
  it("역: 같은 품번(B226AC043)이 다른 listing 으로 오면 링크가 생기고 EXACT 로 저장된다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC043")];
    const result = await runCheck(boboProduct("B226AC043", { marketPath: BOBO_ORIGIN_MARKET_PATH }));

    expect(result.linksCreatedOrUpdated).toBe(1);
    const link = hoisted.storedLinks[0]!;
    expect(link.matchTruth).toBe("EXACT_IDENTIFIER");
    expect(priceTierFromLink(link)).toBe("EXACT");
    expect(result.pricesRecorded).toBe(1);
  });

  /**
   * 🔴 그런데 «TEXT_CONFIRMED 1.00 이 DB 에 4행 남아 있었다»는 감사 사실은
   * 이 코드가 아니라 그 시점의 코드가 만든 것이다. 그 경로를 재현해 둔다:
   * 해외측 품번을 읽지 못하면(설명문에도 URL 앞머리에도 없다) compareModelCode 가
   * "unavailable" 이 되고, 텍스트가 very_high 면 그대로 TEXT_CONFIRMED 다.
   * 품번 충돌 보호는 «틀리지 않았다» — 비교할 품번이 없었을 뿐이다.
   */
  it("🔴 품번을 읽지 못하는 등록상품이면 같은 쌍이 TEXT_CONFIRMED 로 남는다", async () => {
    const product = boboProduct("B226AC043");
    // 설명문에서 품번을 지우고 URL 도 품번이 없는 모양으로 바꾼다(= 그 시점 데이터).
    const blind = {
      ...product,
      sourceUrl: `https://${BOBO_DOMAIN}/products/mystery-bc-half-zipped-sweatshirt`,
      description: field(""),
    } as unknown as CanonicalProduct;

    hoisted.candidatesForSearch = [boboCandidate("B226AC042")];
    await runCheck(blind);

    const link = hoisted.storedLinks[0];
    if (link) {
      expect(link.matchTruth).not.toBe("CONFLICT");
      // ← 여기가 감사가 DB 에서 본 그 모양이다. 보호가 죽은 게 아니라 닿지 못했다.
      expect(["TEXT_CONFIRMED", "SIMILAR", "STRONG_IDENTIFIER", "INSUFFICIENT_EVIDENCE"]).toContain(link.matchTruth);
    }
    // 이 테스트가 고정하는 것은 값이 아니라 «원인»이다 — 등록상품에서 품번을
    // 읽어내지 못하면 품번 축 자체가 없다.
    expect(buildProductIdentityDna(blind).brandModelCode).toBeNull();
    expect(buildProductIdentityDna(product).brandModelCode).not.toBeNull();
  });
});

/* ═════════ ② Phase C — 판정 근거가 실제로 저장되는가 ═════════ */

describe("MATCHING-FIX-01 ②: 매칭 근거가 링크 행에 적힌다", () => {
  it("matched_model_name · matched_color · external_product_id 가 더 이상 null 이 아니다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC114")];
    await runCheck(smallableProduct("smallable-430701-product.html", "430701"));

    const link = hoisted.storedLinks[0]!;
    // 🔴 세 칸 모두 «판정에 쓴 값»이다. 지어낸 값이 아니다.
    expect(link.matchedModelName).toBe("B226AC114");
    expect(link.matchedColor).toBeTruthy();
    expect(link.externalProductId).toContain("b226ac114");
    // 기존 두 칸은 손대지 않았다(회귀 없음). matched_brand 는 예전처럼 후보의
    // brand 칸을 그대로 옮긴다 — 이 픽스처는 그 칸이 비어 있어 null 이 정답이다
    // (없는 값을 facts.brand 로 «대신 채우지» 않았다. 그건 이번 범위가 아니다).
    expect(link.matchedTitle).toBe(hoisted.candidatesForSearch[0]!.title);
    expect(link.matchedBrand).toBeNull();
  });

  it("판정방법과 판정 근거가 행에 남는다 — 판정 값 자체는 그대로다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC114")];
    await runCheck(smallableProduct("smallable-430701-product.html", "430701"));

    const link = hoisted.storedLinks[0]!;
    // 🔵 CORE SPRINT 3 세션 4(CPO 최종 판정 2) — 축 합계 SAME 은 품번 근거가 아니다(matching-2.0-integration NOTE).
    // 🔵 CORE SPRINT 3 후속(CPO 2026-12-16) — 축 합계 SAME 의 matchTruth 는 SIMILAR(TEXT_CONFIRMED 는 «정확한 상품명» 전용) ·
    //    「SAME」 은 저장 verdict 가 · 근거 유형은 aggregation_basis AXIS_SCORE 가 말한다(아래 두 줄 추가 단언).
    expect(link.matchTruth).toBe("SIMILAR");
    expect(link.crossSellerVerdict).toBe("SAME");
    expect(link.aggregationBasis).toBe("AXIS_SCORE");
    expect(link.verified).toBe(false);
    expect(priceTierFromLink(link)).toBe("COMPARISON");

    const provenance = readMatchProvenance(link);
    // 품번을 맞춰볼 수 없던 쌍이므로 «품번 일치»라고 적으면 거짓말이다.
    expect(provenance.method).toBe("CROSS_SELLER_AXES");
    expect(provenance.evidenceRecorded).toBe(true);
    // 판정에 들어간 입력이 전부 읽힌다(나중에 이 행을 다시 추측하지 않게).
    // 🔴 MATCHING-FIX-01-A 로 «판정기 버전»만 뺐다 — 근거 네 가지는 그대로 있다.
    expect(link.matchReasons.some((r) => r.includes("입력 텍스트등급="))).toBe(true);
    expect(link.matchReasons.some((r) => r.includes("품번증거=unavailable"))).toBe(true);
    expect(link.matchReasons.some((r) => r.includes("교차판매처=SAME"))).toBe(true);
    // 🔵 CORE SPRINT 3 후속 — 근거 기록 줄도 실제 matchTruth(SIMILAR)를 적는다 · 위장 값(TEXT_CONFIRMED)을 적지 않는다.
    expect(link.matchReasons.some((r) => r.includes("→ SIMILAR"))).toBe(true);
    expect(link.matchReasons.some((r) => r.includes("→ TEXT_CONFIRMED"))).toBe(false);
  });

  /**
   * 🔴 MATCHING-FIX-01-A(CEO 조건, 2026-09-16) — "stale 표시는 «updated_at 기반
   * 으로만» 판단, 새로운 판정 버전 컬럼을 만들지 않음."
   *
   * 되돌리기 전에는 이 자리에서 「판정기 줄이 없는 행 = STALE」을 쟀다. 그 판단은
   * match_reasons 안의 판정기 «버전 문자열»을 현재 코드 상수와 비교해서 나왔다 —
   * 컬럼만 안 만들었을 뿐 사실상 판정 버전 필드였다. 재는 대상을 바꾼다:
   * **시스템이 낡음을 판단하지 않는다**는 것과, 근거 줄의 유무라는 «사실»만
   * 말한다는 것. 마지막 판정 시각은 링크 행의 updated_at 이 답한다.
   */
  it("근거 줄이 없는 과거 행에 대해 «낡았다»는 판단을 하지 않는다", () => {
    const legacy = { matchReasons: ["상품명 유사도 92%", "브랜드 일치"] };
    const provenance = readMatchProvenance(legacy);
    expect(provenance.method).toBeNull();
    // 사실만 말한다 — "근거가 적혀 있지 않다". 낡았다·틀렸다고는 말하지 않는다.
    expect(provenance.evidenceRecorded).toBe(false);
    // 🔴 판정 버전으로 stale 을 매기는 필드가 되살아나면 여기서 잡힌다.
    expect(Object.keys(provenance).sort()).toEqual(["evidenceRecorded", "method"]);
  });

  it("저장되는 근거에 판정기 버전 문자열이 남지 않는다 — 버전으로 판단할 재료 자체가 없다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC114")];
    await runCheck(smallableProduct("smallable-430701-product.html", "430701"));

    const link = hoisted.storedLinks[0]!;
    expect(link.matchReasons.some((r) => r.startsWith("판정기: "))).toBe(false);
    expect(link.matchReasons.some((r) => /MATCHING-FIX-01/.test(r))).toBe(false);
    // 마지막 판정이 언제였는지는 행의 updated_at 이 그대로 답한다.
    expect(link.updatedAt).toBeTruthy();
    expect(Number.isNaN(Date.parse(link.updatedAt))).toBe(false);
  });
});

/* ═════════ ③ Phase D — verified 의 뜻을 셋으로 가른다 ═════════ */

describe("MATCHING-FIX-01 ③: verified 가 «사람의 확인»처럼 보이지 않는다", () => {
  it("엔진이 자동 확정한 행은 «사람 확인 없음»이라고 말한다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC114")];
    await runCheck(smallableProduct("smallable-430701-product.html", "430701"));

    const link = hoisted.storedLinks[0]!;
    const standing = describeVerification(link);
    /**
     * 🔵 CORE SPRINT 3 세션 4(CPO 최종 판정 2) — 품번 근거 없는 «엔진 자동확정» 은 이제 생기지 않는다(축 합계 SAME ⟹
     *    자동확정 금지). 그래서 이 행은 «자동 확정하지 않음 · 사람 확인 없음» 을 말해야 한다 — 🔴 여전히 사람 확인처럼
     *    보이지 않는 것이 이 계약의 목적이다(사람 확인 = false · 근거 있음 = true).
     */
    expect(link.verified).toBe(false);
    expect(standing.autoDecided).toBe(false);
    expect(standing.identifierBacked).toBe(false); // 품번 근거가 아니었다
    expect(standing.humanConfirmed).toBe(false);
    expect(standing.humanConfirmedKnown).toBe(true); // 근거 줄을 남기는 경로가 저장한 행이라 «없다»가 사실이다

    const phrase = verificationPhrase(standing);
    expect(phrase).toContain("자동 확정하지 않음");
    expect(phrase).toContain("사람 확인 없음");
    expect(phrase).not.toContain("사람이 확인함");
  });

  it("품번 근거로 확정된 행과 아닌 행을 구분해서 말한다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC043")];
    // MI-REAL-05 — 같은 품번이되 «다른 listing»(원본=글로벌, 후보=KR 스토어프런트).
    await runCheck(boboProduct("B226AC043", { marketPath: BOBO_ORIGIN_MARKET_PATH }));

    const standing = describeVerification(hoisted.storedLinks[0]!);
    expect(standing.autoDecided).toBe(true);
    expect(standing.identifierBacked).toBe(true);
    expect(verificationPhrase(standing)).toContain("품번 근거");
    expect(verificationPhrase(standing)).not.toContain("사람이 확인함");
  });

  it("옛 행은 «사람 확인 여부 기록 없음»이라고 말한다 — 없다고 단정하지 않는다", () => {
    const legacy = { matchReasons: ["브랜드 일치"], verified: true, matchTruth: "TEXT_CONFIRMED" as MatchTruth };
    const standing = describeVerification(legacy);
    expect(standing.humanConfirmed).toBe(false);
    expect(standing.humanConfirmedKnown).toBe(false);
    expect(verificationPhrase(standing)).toContain("기록 없음");
  });

  it("사람 승인 기록이 있으면 그때만 «사람이 확인함»이라고 말한다", () => {
    const confirmed = {
      matchReasons: ["브랜드 일치", "사람 확인: 관리자가 화면에서 직접 승인함 (2026-09-16T00:00:00.000Z)"],
      verified: true,
      matchTruth: "TEXT_CONFIRMED" as MatchTruth,
    };
    const standing = describeVerification(confirmed);
    expect(standing.humanConfirmed).toBe(true);
    expect(standing.humanConfirmedKnown).toBe(true);
    expect(verificationPhrase(standing)).toBe("사람이 확인함");
  });
});

/* ═════════ ④ USER_EDITED — 셀러가 고친 값이 저장 경로까지 간다 ═════════ */

describe("MATCHING-FIX-01 ④: 셀러가 고친 값(USER_EDITED)이 저장 경로 판정에 쓰인다", () => {
  it("색을 USER_EDITED 로 고치면 그 값이 DNA → 질의 → 판정까지 그대로 간다", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC114")];
    // MI-REAL-05 — 같은 품번이되 «다른 listing»(원본=글로벌, 후보=KR 스토어프런트).
    await runCheck(
      boboProduct("B226AC114", {
        colorSource: "USER_EDITED",
        color: "Heather grey",
        marketPath: BOBO_ORIGIN_MARKET_PATH,
      }),
    );

    // 🔴 buildProductIdentityDna 는 .source 를 보지 않는다 — 셀러가 고친 값도
    //    크롤러가 읽어온 값과 «완전히 같은 취급»을 받는다. 그 사실을 질의에서 본다.
    expect(hoisted.queries[0]!.facts!.colorText).toBe("Heather grey");
    const link = hoisted.storedLinks[0]!;
    expect(link.matchedColor).toBeTruthy();
    expect(priceTierFromLink(link)).toBe("EXACT");
  });
});

/* ═════════ ③ 🔵 PERMANENT-LINK-TRUTH-GATE-01(CPO 승인 2026-12-25) — 판정 SAME + 최종 CONFLICT ═════════ */

/**
 * 🔴 `crossSellerVerdict` 는 중간 판정이고 최종 Identity 는 `matchTruth` 다. 판정이 SAME 이어도 최종이 CONFLICT 인
 *    후보는 ① 정식 링크로 저장되지 않고 ② 셀러에게 「동일상품 확인」을 요청하는 「확인 대기」 행도 만들지 않는다 —
 *    EXCLUDE(약한 후보) 행으로만 남는다.
 * 🟢 실제 호출 경로 — 검색 «응답» 과 국내 상세 품번 추출기의 «응답» 만 대신하고, 점수·판정·관문·저장 호출은 운영 함수다.
 * 🔵 운영 runner 에서 이 조합이 생기는 경로(실측): 판정기는 후보 품번이 원상품과 «같다» 고 보았는데(BRAND_CODE 계열 SAME)
 *    국내 상세 품번 추출기가 «다른» 품번을 읽은 경우 → `deriveMatchTruth` 가 품번 충돌로 CONFLICT 를 낸다.
 *    🔴 「브랜드+상품명」 SAME(S2-3 유형)은 운영 runner 에서 CONFLICT 가 아니라 TEXT_CONFIRMED 다(아래 마지막 테스트).
 */
describe("PERMANENT-LINK-TRUTH-GATE-01: 판정 SAME + 최종 CONFLICT 는 정식 링크도 확인 대기도 만들지 않는다", () => {
  /** 원상품 — 다른 판매처(리테일러) 페이지 · 품번 B226AC043(URL). 같은 판매처 두 리스팅 보류를 피한다. */
  const retailerOrigin = () =>
    ({
      ...boboProduct("B226AC043"),
      sourceUrl: "https://www.junioredition.com/en-kr/products/b226ac043-mystery-bc-half-zipped-sweatshirt",
    }) as unknown as CanonicalProduct;
  const conflictCase = () => {
    /** 후보 — 공식몰 리스팅(품번 B226AC043 · 판정기는 원상품과 같은 품번으로 본다). */
    hoisted.candidatesForSearch = [boboCandidate("B226AC043")];
    /** 국내 상세 품번 추출기가 «다른» 품번을 읽는다 ⟹ 품번 충돌 ⟹ 최종 matchTruth CONFLICT. */
    hoisted.domesticModelCodeOverride = "B226AB043";
    return retailerOrigin();
  };
  const ofCandidate = <T extends { discoveredUrl: string }>(rows: readonly T[] | null | undefined) =>
    (rows ?? []).filter((r) => r.discoveredUrl.includes("b226ac043"));

  it("🔴 SAME + 최종 CONFLICT — 판정은 SAME 인데 링크 0 · 확인 대기 0 · EXCLUDE 행 1", async () => {
    const result = await runCheck(conflictCase());
    const weak = ofCandidate(result.weakCandidateEvidence);
    /** 🟢 이 경로를 «실제로» 탔다는 증거 — 중간 판정은 SAME 이다(그래서 예전 관문은 통과시켰다). */
    expect(weak.map((w) => w.crossSellerVerdict)).toEqual(["SAME"]);
    expect(weak[0]!.dropGate).toBe("EXCLUDE_NOT_LINKED");
    expect(result.linksCreatedOrUpdated).toBe(0);
    expect(hoisted.storedLinks).toHaveLength(0);
    expect(ofCandidate(result.sellerConfirmationEvidence)).toHaveLength(0);
    expect(result.pricesRecorded).toBe(0);
  });

  it("🔴 사람이 SAME 으로 확인한 후보여도(스냅샷·상품코드 둘 다) 최종 CONFLICT 면 링크·확인 대기를 만들지 않는다 — 기존 우선순위 유지", async () => {
    const { reviewKey } = await import("../candidate-review");
    const product = conflictCase();
    const key = reviewKey(hoisted.candidatesForSearch[0]!.url);
    const result = await runDomesticPriceCheck({
      snapshotId: SNAPSHOT_ID,
      workspaceId: WORKSPACE_ID,
      dna: buildProductIdentityDna(product),
      description: product.description?.value || undefined,
      verifiedSameUrlKeys: [key],
      ceoSameUrlKeys: [key],
    });
    expect(hoisted.storedLinks).toHaveLength(0);
    expect(ofCandidate(result.sellerConfirmationEvidence)).toHaveLength(0);
    expect(ofCandidate(result.weakCandidateEvidence).map((w) => w.dropGate)).toEqual(["EXCLUDE_NOT_LINKED"]);
  });

  it("🟢 SAME + 최종 SAME(같은 품번 다른 listing) — 기존 동작 그대로: 링크 1 · EXACT · 확인 대기/EXCLUDE 행 없음", async () => {
    hoisted.candidatesForSearch = [boboCandidate("B226AC043")];
    const result = await runCheck(boboProduct("B226AC043", { marketPath: BOBO_ORIGIN_MARKET_PATH }));
    expect(result.linksCreatedOrUpdated).toBe(1);
    expect(hoisted.storedLinks[0]!.crossSellerVerdict).toBe("SAME");
    expect(priceTierFromLink(hoisted.storedLinks[0]!)).toBe("EXACT");
    expect(result.weakCandidateEvidence ?? []).toHaveLength(0);
    expect((result.sellerConfirmationEvidence ?? []).filter((c) => c.linkStatus === "NOT_LINKED")).toHaveLength(0);
  });

  it("🟢 사람 DIFFERENT — 기존 동작 그대로: 링크는 SELLER_DIFFERENT 근거로 남고 가격 관측은 0", async () => {
    const { reviewKey } = await import("../candidate-review");
    hoisted.candidatesForSearch = [boboCandidate("B226AC043")];
    const product = boboProduct("B226AC043", { marketPath: BOBO_ORIGIN_MARKET_PATH });
    await runDomesticPriceCheck({
      snapshotId: SNAPSHOT_ID,
      workspaceId: WORKSPACE_ID,
      dna: buildProductIdentityDna(product),
      description: product.description?.value || undefined,
      ceoDifferentUrlKeys: [reviewKey(hoisted.candidatesForSearch[0]!.url)],
    });
    expect(hoisted.storedLinks.map((l) => l.aggregationBasis)).toEqual(["SELLER_DIFFERENT"]);
  });

  it("🟢 「브랜드+상품명」 SAME + 품번 충돌(S2-3 유형) — 운영 runner 에서는 최종 TEXT_CONFIRMED · 기존 동작 그대로(링크 + 확인 대기)", async () => {
    /** 실측 fixture(B226AC043)에서 품번만 같은 일련번호의 baby 라인(B226AB043)으로 옮긴 후보 — 상품명·설명·옵션 동일. */
    const p = boboFixture("B226AC043");
    const swap = (s: string) => s.replace(/b226ac043/gi, (m) => (m === m.toUpperCase() ? "B226AB043" : "b226ab043"));
    hoisted.candidatesForSearch = [
      {
        title: p.title,
        url: `https://${BOBO_DOMAIN}${swap(p.url)}?variant=${BOBO_CANDIDATE_VARIANT}`,
        price: { amount: BOBO_KRW, currency: "KRW" },
        imageUrl: null,
        confidence: 0,
        priceSource: "detail",
        facts: productFactsFromShopifyProduct(
          { title: p.title, handle: swap(p.handle), url: swap(p.url), body: swap(p.description), vendor: p.vendor, type: p.type, tags: p.tags, options: p.options },
          BOBO_DOMAIN,
        ),
      },
    ];
    const result = await runCheck(retailerOrigin());
    /** 🔴 CONFLICT 가 아니다 — `deriveMatchTruth` 가 identityBasis BRAND_NAME 을 품번 충돌보다 먼저 본다(CORE SPRINT 3). */
    expect(hoisted.storedLinks.map((l) => [l.crossSellerVerdict, l.matchTruth])).toEqual([["SAME", "TEXT_CONFIRMED"]]);
    expect(priceTierFromLink(hoisted.storedLinks[0]!)).not.toBe("EXACT");
    /** 🟢 셀러 확인 전에는 가격 근거가 아니다 — 확인 대기(SAME) 행이 선다(기존 동작). */
    expect((result.sellerConfirmationEvidence ?? []).map((c) => [c.linkStatus, c.identityStatus])).toEqual([["LINKED_PENDING_CONFIRMATION", "SAME"]]);
    expect(result.weakCandidateEvidence ?? []).toHaveLength(0);
  });
});

describe("PERMANENT-LINK-TRUTH-GATE-01: 두 POST 생성 경로가 같은 관문을 지난다", () => {
  const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const read = (rel: string) => strip(readFileSync(path.join(APP, rel), "utf8"));
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = path.join(d, n);
      if (n === "__tests__" || n === "node_modules") return [];
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });

  it("정식 링크 저장(upsertDomesticProductLink 호출)은 runner 한 곳뿐이다", () => {
    const callers = walk(APP)
      .filter((f) => /upsertDomesticProductLink\(/.test(strip(readFileSync(f, "utf8"))))
      .map((f) => path.relative(APP, f).replace(/\\/g, "/"));
    expect(callers.sort()).toEqual([
      "api/domestic-price-sources/_lib/domestic-product-link.ts",
      "api/price-history/_lib/run-domestic-price-check.ts",
    ]);
  });
  it("POST /api/price-history/check 와 POST /api/snapshots(새 분석 트리거) 둘 다 runDomesticPriceCheck 를 부른다", () => {
    expect(read("api/price-history/check/route.ts")).toContain("await runDomesticPriceCheck({");
    expect(read("api/snapshots/route.ts")).toContain("runDomesticPriceCheckForNewSnapshot({");
    expect(read("api/price-history/_lib/trigger-domestic-price-check.ts")).toContain("await runDomesticPriceCheck({");
  });
  it("runner 의 관문은 upsert «앞» 이고 최종 matchTruth 를 함께 넘긴다", () => {
    const runner = read("api/price-history/_lib/run-domestic-price-check.ts");
    const gate = runner.indexOf("isPermanentLinkAllowed({ crossSellerVerdict: best.crossSellerVerdict ?? null, matchTruth: finalMatchTruth })");
    expect(gate).toBeGreaterThan(0);
    expect(runner.indexOf("upsertDomesticProductLink({")).toBeGreaterThan(gate);
  });
  it("PATCH links/[id] 는 링크를 만들지 않는다(verified 만 바꾼다) · GET links 는 쓰지 않는다", () => {
    const patch = read("api/domestic-price-sources/links/[id]/route.ts");
    expect(patch).toContain("updateDomesticProductLink(id, { verified: body.verified })");
    expect(patch).not.toContain("upsertDomesticProductLink");
    const get = read("api/domestic-price-sources/links/route.ts");
    expect(get).not.toMatch(/upsertDomesticProductLink|updateDomesticProductLink/);
  });
});
