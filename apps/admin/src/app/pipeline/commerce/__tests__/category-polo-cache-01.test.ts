import { describe, expect, it, vi, beforeEach } from "vitest";
import { CATEGORY_RULES_VERSION, resolveGarmentDetail, resolveProductSignals, scoreCategoryCandidate } from "@commerce/category";
import type { CanonicalProduct } from "@commerce/shared";
import { recommendLotteOnStandardCategories, type LotteOnStandardCategory } from "../lotteon-category";
import { resolveCategoryCacheAction } from "../../category-cache-hydrate";

/**
 * 🔵 CATEGORY-POLO-01 + CATEGORY-CACHE-NETWORK-01(CEO 2027-01-01)
 *
 * ① 운영 실측(Sergio Tacchini Men's Racchetto Polo) — 롯데ON 이 98점 동점 5개(전부
 *    「긴팔티/맨투맨」)에서 라운드넥을 자동 선택했다. 트리에는 「반팔티셔츠 > 카라반팔티」가 있다.
 * ② 프록시가 멈춘 동안 쿠팡 추천이 REJECT 로 «완료» 저장됐다 — 연결 실패는 REJECT 가 아니다.
 */

vi.mock("../../../api/coupang/_lib/client", () => ({ callCoupangApi: vi.fn() }));
vi.mock("../../../api/coupang/_lib/category-tree", () => ({ fetchCategoryTree: vi.fn() }));
vi.mock("../../../api/coupang/_lib/category-meta", () => ({ fetchCategoryMeta: vi.fn() }));

function product(title: string, brand: string): CanonicalProduct {
  const f = (value: string) => ({ value, source: "ORIGINAL" as const, confident: true });
  return {
    title: f(title),
    description: f(""),
    brand: f(brand),
    recommendedAge: f(""),
    breadcrumbPath: [],
    jsonLdCategory: null,
    sourceUrl: "https://www.tennis-warehouse.com/x.html",
    shopifyTags: null,
    shopifyProductType: null,
  } as unknown as CanonicalProduct;
}

function cat(id: string, name: string, parentId: string | null, leaf = true): LotteOnStandardCategory {
  return {
    id,
    name,
    parentId,
    depth: null,
    leaf,
    usable: true,
    displayCategories: [],
    noticeItemCodes: [],
    taxTypeCode: null,
    ageLimitCode: null,
    safetyTypeCodes: [],
  } as LotteOnStandardCategory;
}

/** 운영 롯데ON 표준카테고리 트리에서 그대로 옮긴 관련 가지(2027-01-01 조회). 순서도 운영 그대로다. */
const LOTTEON_TREE: LotteOnStandardCategory[] = [
  cat("BC16000000", "남성의류", null, false),
  cat("BC16030000", "긴팔티/맨투맨", "BC16000000", false),
  cat("BC16030100", "라운드넥티셔츠", "BC16030000"),
  cat("BC16030200", "맨투맨티셔츠", "BC16030000"),
  cat("BC16030300", "브이넥티셔츠", "BC16030000"),
  cat("BC16030400", "카라넥티셔츠", "BC16030000"),
  cat("BC16030500", "폴라티셔츠", "BC16030000"),
  cat("BC16060000", "반팔티셔츠", "BC16000000", false),
  cat("BC16060100", "라운드넥반팔티", "BC16060000"),
  cat("BC16060200", "민소매티셔츠", "BC16060000"),
  cat("BC16060400", "카라반팔티", "BC16060000"),
];

describe("CATEGORY-POLO-01 소매·깃 신호", () => {
  it("소매 표기 없는 polo → 반팔 + 카라", () => {
    expect(resolveGarmentDetail("Sergio Tacchini Men's Racchetto Polo", "Sergio Tacchini")).toMatchObject({
      sleeve: "short",
      neckline: "collar",
    });
  });
  it("long sleeve 가 적혀 있으면 폴로여도 긴팔이 이긴다", () => {
    expect(resolveGarmentDetail("Men's Long Sleeve Pique Polo", "")).toMatchObject({ sleeve: "long", neckline: "collar" });
  });
  it("브랜드명 속 polo 는 깃이 아니다(Polo Ralph Lauren T-Shirt)", () => {
    const d = resolveGarmentDetail("Polo Ralph Lauren Crew T-Shirt", "Polo Ralph Lauren");
    expect(d.neckline).toBeUndefined();
    expect(d.sleeve).toBeUndefined();
  });
  it("티셔츠는 소매를 추정하지 않는다", () => {
    expect(resolveGarmentDetail("Men's Logo Tee", "")).toEqual({ evidence: [] });
  });
  it("「polos」 같은 다른 단어 안의 polo 는 잡지 않는다(단어 경계)", () => {
    expect(resolveGarmentDetail("Napolosa Tee", "").neckline).toBeUndefined();
  });
  it("resolveProductSignals 가 상의일 때 신호를 싣는다", () => {
    const s = resolveProductSignals(product("Sergio Tacchini Men's Racchetto Polo", "Sergio Tacchini"));
    expect(s.productType).toBe("티셔츠");
    expect(s.sleeve).toBe("short");
    expect(s.neckline).toBe("collar");
  });
});

describe("CATEGORY-POLO-01 점수", () => {
  const signals = { productType: "티셔츠", ageGroup: "adult" as const, gender: "men" as const, sleeve: "short" as const, neckline: "collar" as const };
  it("반팔 카라 > 반팔 라운드넥 > 긴팔 카라 > 긴팔 라운드넥", () => {
    const s = (name: string, path: string[]) => scoreCategoryCandidate(name, path, signals).score;
    const collarShort = s("카라반팔티", ["남성의류", "반팔티셔츠"]);
    const roundShort = s("라운드넥반팔티", ["남성의류", "반팔티셔츠"]);
    const collarLong = s("카라넥티셔츠", ["남성의류", "긴팔티/맨투맨"]);
    const roundLong = s("라운드넥티셔츠", ["남성의류", "긴팔티/맨투맨"]);
    expect(collarShort).toBeGreaterThan(roundShort);
    expect(roundShort).toBeGreaterThan(collarLong);
    expect(collarLong).toBeGreaterThan(roundLong);
  });
  it("민소매는 반팔 경로 아래여도 내린다", () => {
    const sleeveless = scoreCategoryCandidate("민소매티셔츠", ["남성의류", "반팔티셔츠"], signals).score;
    const plain = scoreCategoryCandidate("티셔츠", ["남성의류"], signals).score;
    expect(sleeveless).toBeLessThan(plain);
  });
  it("신호가 없으면 점수는 예전 그대로다", () => {
    const base = { productType: "티셔츠", ageGroup: "adult" as const, gender: "men" as const };
    expect(scoreCategoryCandidate("라운드넥티셔츠", ["남성의류", "긴팔티/맨투맨"], base).score).toBe(98);
  });
  it("쿠팡: 남성 반소매가 해외직구 남성 티셔츠보다 앞선다", () => {
    const short = scoreCategoryCandidate("남성 반소매", ["패션의류잡화", "남성패션", "남성의류", "티셔츠"], signals).score;
    const direct = scoreCategoryCandidate("남성 티셔츠", ["패션의류잡화", "남성패션", "해외직구", "의류"], signals).score;
    expect(short).toBeGreaterThan(direct);
  });
  it("롯데ON 운영 트리: 자동 선택이 카라반팔티다", () => {
    const rec = recommendLotteOnStandardCategories(
      product("Sergio Tacchini Men's Racchetto Polo", "Sergio Tacchini"),
      LOTTEON_TREE,
    );
    expect(rec.decision).toBe("AUTO_SELECT");
    expect(rec.candidates[0]?.category.id).toBe("BC16060400");
  });
  it("규칙 버전이 q3 로 올라 q2 캐시(장애 때의 빈 REJECT 포함)를 다시 계산한다", () => {
    expect(CATEGORY_RULES_VERSION).toBe("2027-01-01.q3");
    expect(
      resolveCategoryCacheAction({
        sourceUrlKey: "k",
        rulesVersion: "2027-01-01.q2",
        status: "READY",
        candidates: [],
        resolverDecision: "REJECT",
        similarityScore: null,
        evidence: [],
        resolvedAt: "2027-01-01T08:14:24.826Z",
      }).kind,
    ).toBe("fetch");
  });
});

describe("CATEGORY-CACHE-NETWORK-01", () => {
  beforeEach(() => vi.resetAllMocks());

  it("predict 가 전부 연결 실패 + 후보 0 → REJECT 가 아니라 예외(FAILED 로 기록된다)", async () => {
    const { callCoupangApi } = await import("../../../api/coupang/_lib/client");
    const { fetchCategoryTree } = await import("../../../api/coupang/_lib/category-tree");
    vi.mocked(callCoupangApi).mockRejectedValue(new TypeError("fetch failed"));
    vi.mocked(fetchCategoryTree).mockResolvedValue(null);
    const { resolveCategoryV3 } = await import("../../../api/coupang/_lib/category-resolver-v3");
    const signals = resolveProductSignals(product("Sergio Tacchini Men's Racchetto Polo", "Sergio Tacchini"));
    await expect(
      resolveCategoryV3({ accessKey: "a", secretKey: "b", vendorId: "v" } as never, "Men Polo", signals, "Sergio Tacchini"),
    ).rejects.toThrow(/연결/);
  });

  it("연결은 됐는데 맞는 후보가 없으면 지금처럼 REJECT 다(예외 아님)", async () => {
    const { callCoupangApi } = await import("../../../api/coupang/_lib/client");
    const { fetchCategoryTree } = await import("../../../api/coupang/_lib/category-tree");
    vi.mocked(callCoupangApi).mockResolvedValue({ status: 200, ok: true, body: { data: {} } });
    vi.mocked(fetchCategoryTree).mockResolvedValue(null);
    const { resolveCategoryV3 } = await import("../../../api/coupang/_lib/category-resolver-v3");
    const signals = resolveProductSignals(product("Sergio Tacchini Men's Racchetto Polo", "Sergio Tacchini"));
    const result = await resolveCategoryV3({ accessKey: "a", secretKey: "b", vendorId: "v" } as never, "Men Polo", signals);
    expect(result.decision).toBe("REJECT");
  });

  it("연결 실패로 기록된 FAILED 캐시는 탭 진입 때 다시 묻는다 · 다른 실패는 그대로", () => {
    const failed = (failureReason: string) =>
      resolveCategoryCacheAction({
        sourceUrlKey: "k",
        rulesVersion: CATEGORY_RULES_VERSION,
        status: "FAILED",
        failureReason,
        resolvedAt: "2027-01-01T00:00:00.000Z",
      }).kind;
    expect(failed("쿠팡 카테고리 서버에 연결하지 못했습니다(네트워크).")).toBe("fetch");
    expect(failed("쿠팡 서버에 연결할 수 없습니다.")).toBe("fetch");
    expect(failed("쿠팡 서버 오류")).toBe("failed");
  });
});
