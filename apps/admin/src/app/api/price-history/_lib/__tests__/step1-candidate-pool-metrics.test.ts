import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { candidatePoolStats } from "../../check/route";
import { collectUrlCandidatePool } from "../url-candidate-pool";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 STEP1-POOL-METRICS 계약 — **후보 «수집» 단계 집계가 정확한가**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴 HTTP **0**(`fetchFacts` 주입점) · DB **0** · 운영 동작 단언만.
 * 🔴 `weakDropped`(MI 판정 «뒤»)와 `candidatePool`(판정 «전»)을 섞지 않는다.
 */

const LIB = import.meta.dirname;
const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const ROUTE = strip(readFileSync(join(LIB, "../../check/route.ts"), "utf8"));
const POOL = strip(readFileSync(join(LIB, "../url-candidate-pool.ts"), "utf8"));

/** 🟢 `UrlCandidatePoolMetrics` 모양 그대로. 지어낸 칸 0. */
const m = (o: Partial<{
  suppliedUrls: number; acceptedUrls: number; usableProductUrls: number;
  miEligibleCandidates: number; fetchCalls: number; notFetchedOverLimit: string[];
  dropped: { url: string; reason: string }[]; dropInputTotal: number;
}>) => ({
  suppliedUrls: 0, acceptedUrls: 0, usableProductUrls: 0, miEligibleCandidates: 0,
  fetchCalls: 0, notFetchedOverLimit: [], dropped: [], dropInputTotal: 0, providerCalls: 0 as const,
  ...o,
});
const drop = (reason: string, n = 1) =>
  Array.from({ length: n }, (_, i) => ({ url: `https://x.test/p/${reason}-${i}`, reason }));

describe("A. 사유별 집계", () => {
  it("A-1 🟢 입력단 5종이 각각 센다 (DUPLICATE 는 저장 키가 갈린다)", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({
        suppliedUrls: 5, dropInputTotal: 5,
        dropped: [...drop("INVALID_URL"), ...drop("UNSUPPORTED_SCHEME"), ...drop("SELF_REFERENCE"),
                  ...drop("NOT_PRODUCT_PAGE"), ...drop("DUPLICATE")],
      }),
    })!;
    const r = s.dropReasons as Record<string, number>;
    expect(r.INVALID_URL).toBe(1);
    expect(r.UNSUPPORTED_SCHEME).toBe(1);
    expect(r.SELF_REFERENCE).toBe(1);
    expect(r.NOT_PRODUCT_PAGE).toBe(1);
    /** 🔴 입력단 총계 5 − 입력단 4종 = **1** ⟹ 그 DUPLICATE 는 입력단이다. */
    expect(r.DUPLICATE_INPUT).toBe(1);
    expect(r.DUPLICATE_CANDIDATE).toBe(0);
    /** 🔴 원본 `DUPLICATE` 키는 저장되지 않는다(갈라서 적는다). */
    expect(r.DUPLICATE).toBeUndefined();
  });

  it("A-2 🟢 경계단 3종 · fetch/추출 2종", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({
        suppliedUrls: 5, acceptedUrls: 2, usableProductUrls: 2, miEligibleCandidates: 2,
        dropped: [...drop("NOT_PUBLIC_HOST"), ...drop("ALREADY_CANDIDATE"),
                  ...drop("COLLECTION_NOT_AVAILABLE"), ...drop("UNREACHABLE"), ...drop("NO_FACTS")],
      }),
    })!;
    const r = s.dropReasons as Record<string, number>;
    for (const k of ["NOT_PUBLIC_HOST", "ALREADY_CANDIDATE", "COLLECTION_NOT_AVAILABLE", "UNREACHABLE", "NO_FACTS"])
      expect(r[k], k).toBe(1);
  });

  it("A-3 🟢 `facts.status` 파생 사유도 그대로 센다(화이트리스트가 아니다)", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 1, acceptedUrls: 1, dropped: drop("REDIRECTED_AWAY") }),
    })!;
    expect((s.dropReasons as Record<string, number>).REDIRECTED_AWAY).toBe(1);
  });

  it("A-4 🔴 ALREADY_CANDIDATE 는 «생산자별 별도 칸» 에도 실린다 — 실제 손실과 구분", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 3, acceptedUrls: 1, dropped: drop("ALREADY_CANDIDATE", 2) }),
    })!;
    const bp = (s.byProducer as Record<string, { alreadyCandidate: number }>).WEB_SEARCH;
    expect(bp.alreadyCandidate).toBe(2);
  });

  it("A-5 🔴 overLimit 는 dropReasons 에 «합산되지 않는다»", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 3, acceptedUrls: 3, notFetchedOverLimit: ["a", "b"] }),
    })!;
    const bp = (s.byProducer as Record<string, { overLimit: number }>).WEB_SEARCH;
    expect(bp.overLimit).toBe(2);
    expect(Object.keys(s.dropReasons as object)).not.toContain("OVER_LIMIT");
    expect(Object.keys(s.dropReasons as object)).not.toContain("notFetchedOverLimit");
  });

  it("A-6 🟢 네 생산자가 각자 집계된다", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 1, acceptedUrls: 1, usableProductUrls: 1, miEligibleCandidates: 1 }),
      urlCandidateMetrics: m({ suppliedUrls: 2, acceptedUrls: 2, usableProductUrls: 2, miEligibleCandidates: 2 }),
      reviewedSameMetrics: m({ suppliedUrls: 3, acceptedUrls: 3, usableProductUrls: 3, miEligibleCandidates: 3 }),
      domesticListingUrlMetrics: m({ suppliedUrls: 4, acceptedUrls: 4, usableProductUrls: 4, miEligibleCandidates: 4 }),
    })!;
    const bp = s.byProducer as Record<string, { supplied: number }>;
    expect(Object.keys(bp).sort()).toEqual(["DOMESTIC_LISTING", "REVIEWED_SAME", "SELLER_URL", "WEB_SEARCH"]);
    expect(bp.WEB_SEARCH.supplied).toBe(1);
    expect(bp.SELLER_URL.supplied).toBe(2);
    expect(bp.REVIEWED_SAME.supplied).toBe(3);
    expect(bp.DOMESTIC_LISTING.supplied).toBe(4);
  });
});

describe("B. 산식 S1~S4", () => {
  /** 🟢 완전 정합 한 건 — 어느 mismatch 도 없어야 한다. */
  it("B-1 🟢 정합 사례 — mismatch 키가 «생기지 않는다»", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({
        suppliedUrls: 10, dropInputTotal: 2, acceptedUrls: 6, usableProductUrls: 4,
        miEligibleCandidates: 3, notFetchedOverLimit: ["x"],
        dropped: [
          ...drop("INVALID_URL"), ...drop("NOT_PRODUCT_PAGE"),          // 입력단 2
          ...drop("ALREADY_CANDIDATE"), ...drop("NOT_PUBLIC_HOST"),     // 경계 2
          ...drop("UNREACHABLE"),                                      // fetch 1
          ...drop("DUPLICATE"),                                        // 후보 중복 1
        ],
      }),
    })!;
    expect(s.mismatch).toBeUndefined();
    const r = s.dropReasons as Record<string, number>;
    expect(r.DUPLICATE_INPUT).toBe(0);
    expect(r.DUPLICATE_CANDIDATE).toBe(1);
  });

  it("B-2 🔴 S3 불일치 — 숨기지 않고 mismatch 에 차이를 적는다", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 5, dropInputTotal: 0, acceptedUrls: 5, usableProductUrls: 1, miEligibleCandidates: 1 }),
    })!;
    const mm = s.mismatch as Record<string, number>;
    expect(mm).toBeDefined();
    expect(mm["WEB_SEARCH.S3"]).toBe(4);
  });

  it("B-3 🔴 역산 음수 — 보정하지 않고 기록한다", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({
        suppliedUrls: 3, dropInputTotal: 1, acceptedUrls: 0,
        dropped: [...drop("INVALID_URL"), ...drop("NOT_PRODUCT_PAGE")], // 입력단 2 > 총계 1
      }),
    })!;
    const mm = s.mismatch as Record<string, number>;
    expect(mm["WEB_SEARCH.DUPLICATE_INPUT_NEGATIVE"]).toBe(-1);
    /** 🔴 음수를 그대로 저장하지 않는다 — 건수는 0 으로 바닥을 둔다. */
    expect((s.dropReasons as Record<string, number>).DUPLICATE_INPUT).toBe(0);
  });

  it("B-4 🔴 mismatch 는 «생산자별» 로 구분된다", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 2, acceptedUrls: 2, usableProductUrls: 0, miEligibleCandidates: 0 }),
      urlCandidateMetrics: m({ suppliedUrls: 1, acceptedUrls: 1, usableProductUrls: 1, miEligibleCandidates: 1 }),
    })!;
    const mm = s.mismatch as Record<string, number>;
    expect(mm["WEB_SEARCH.S3"]).toBe(2);
    expect(mm["SELLER_URL.S3"]).toBeUndefined();
  });

  it("B-5 🟢 S4 — usable = miEligible + DUPLICATE_CANDIDATE", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({
        suppliedUrls: 3, acceptedUrls: 3, usableProductUrls: 3, miEligibleCandidates: 1,
        dropped: drop("DUPLICATE", 2),
      }),
    })!;
    expect(s.mismatch).toBeUndefined();
    expect((s.dropReasons as Record<string, number>).DUPLICATE_CANDIDATE).toBe(2);
  });
});

describe("C. 호환성 · 보안", () => {
  it("C-1 🔴 네 생산자 모두 없으면 candidatePool 자체를 만들지 않는다", () => {
    expect(candidatePoolStats({})).toBeNull();
    expect(candidatePoolStats({ webSearchUrlMetrics: null, urlCandidateMetrics: null })).toBeNull();
  });

  it("C-2 🟢 일부만 null 이면 나머지만 집계한다(0 으로 뭉개지 않는다)", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: null,
      reviewedSameMetrics: m({ suppliedUrls: 2, acceptedUrls: 2, usableProductUrls: 2, miEligibleCandidates: 2 }),
    })!;
    const bp = s.byProducer as Record<string, unknown>;
    expect(Object.keys(bp)).toEqual(["REVIEWED_SAME"]);
    expect(bp.WEB_SEARCH).toBeUndefined();
  });

  it("C-3 🔴🔴 URL 원문이 «한 글자도» 저장되지 않는다", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({
        suppliedUrls: 2, acceptedUrls: 1, notFetchedOverLimit: ["https://secret.test/leak"],
        dropped: [{ url: "https://secret.test/dropped", reason: "UNREACHABLE" }],
      }),
    })!;
    const json = JSON.stringify(s);
    expect(json).not.toContain("secret.test");
    expect(json).not.toContain("http");
    expect(json).not.toContain("/leak");
  });

  it("C-4 🔴 스키마 버전이 실린다 — 「계측 없음」과 「0」을 가른다", () => {
    const s = candidatePoolStats({ webSearchUrlMetrics: m({ suppliedUrls: 1, acceptedUrls: 1, usableProductUrls: 1, miEligibleCandidates: 1 }) })!;
    expect(s.v).toBe(1);
  });

  it("C-5 🔴 weakDropped 는 candidatePool 에 «들어가지 않는다»", () => {
    const s = candidatePoolStats({
      webSearchUrlMetrics: m({ suppliedUrls: 1, acceptedUrls: 1, usableProductUrls: 1, miEligibleCandidates: 1 }),
      weakCandidateEvidence: [{ a: 1 }, { a: 2 }, { a: 3 }],
    })!;
    expect(JSON.stringify(s)).not.toContain("weak");
    expect((s.dropReasons as Record<string, number>).WEAK_DROPPED).toBeUndefined();
  });
});

describe("D. 운영 배선 · 경계 (소스 앵커)", () => {
  it("D-1 🟢 저장은 기존 saveSnapshotSearchRun «한 번» 안에서 한다", () => {
    /** 🔴 호출은 «한 번» 이다 — import 는 `{ saveSnapshotSearchRun }` 라 `(` 가 붙지 않는다. */
    expect(ROUTE.split("saveSnapshotSearchRun(").length - 1).toBe(1);
    const i = ROUTE.indexOf("saveSnapshotSearchRun(snapshotId");
    expect(i).toBeGreaterThan(0);
    expect(ROUTE.slice(i, i + 2600)).toContain("candidatePool: candidatePoolStats(shop)");
  });

  it("D-2 🔴 weakDropped 는 기존 칸 그대로 남아 있다", () => {
    expect(ROUTE).toContain('weakDropped: count("weakCandidateEvidence")');
  });

  it("D-3 🔴 입력단 총계는 extraction.dropped.length 다(dropped.length 가 아니다)", () => {
    expect(POOL).toContain("metrics.dropInputTotal = extraction.dropped.length;");
    expect(POOL).not.toContain("metrics.dropInputTotal = metrics.dropped.length");
  });

  it("D-4 🔴 운영 reason 어휘를 바꾸지 않았다 — DUPLICATE 가 그대로다", () => {
    expect(POOL).toContain('reason: "DUPLICATE"');
    expect(POOL).not.toContain("DUPLICATE_INPUT");
    expect(POOL).not.toContain("DUPLICATE_CANDIDATE");
  });

  it("D-5 🔴 계측 추가로 HTTP·DB 호출이 늘지 않았다", () => {
    const i = ROUTE.indexOf("export function candidatePoolStats");
    const fn = ROUTE.slice(i, ROUTE.indexOf("export async function POST"));
    for (const forbidden of ["fetch(", "await ", "supabase", "getSupabaseAdmin"])
      expect(fn, forbidden).not.toContain(forbidden);
  });
});

describe("E. 실제 pool — dropInputTotal 이 입력단만 센다 (HTTP 0)", () => {
  it("E-1 🟢 입력단 탈락만 있는 입력", async () => {
    const r = await collectUrlCandidatePool({
      urls: ["not-a-url", "ftp://x.test/p/1", "https://origin.test/products/self"],
      originUrl: "https://origin.test/products/self",
      maxUrls: 20,
      existingCandidateUrls: new Set<string>(),
      shopId: "__t__",
      shopNamePrefix: "t",
      fetchFacts: async () => { throw new Error("fetch 가 돌아서는 안 된다"); },
    } as never);
    /** 🔴 전건 입력단에서 떨어졌으므로 fetch 가 한 번도 돌지 않는다. */
    expect(r.metrics.fetchCalls).toBe(0);
    expect(r.metrics.dropInputTotal).toBe(r.metrics.dropped.length);
    expect(r.metrics.dropInputTotal).toBeGreaterThan(0);
  });
});
