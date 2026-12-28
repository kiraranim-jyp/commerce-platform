import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeLastSearchRun } from "../domestic-price-freshness";
import { savedCandidateRowsToEvidence } from "../market-intelligence";
import { toSavedCandidateRows } from "../saved-candidate-rows";
import type { CandidateReviewRow } from "../candidate-review";
import { lastSearchEmptyText, selectReviewQueue } from "../../../../pipeline/commerce/mi-same-candidates";

/**
 * 🔵 ACCESS-STATE(C) · WEAK-EVIDENCE-KEEP(D) — CPO 2026-12-27
 * C — 접근 제한된 국내 판매처를 「후보 없음」으로 말하지 않는다.
 * D — 약한 후보를 검토용 Evidence 로 남기되 동일상품 인정·가격 집계는 하지 않는다.
 */
const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const ROUTE = strip(readFileSync(join(__dirname, "../../check/route.ts"), "utf8"));
const RUN = strip(readFileSync(join(__dirname, "../run-domestic-price-check.ts"), "utf8"));

describe("C — 접근 제한 상태", () => {
  const run = (blocked?: string[]) => ({
    at: "2026-12-27T12:30:00Z",
    search: { failed: false },
    funnel: { KR: { candidates: 0 }, OVERSEAS: { candidates: 0 } },
    ...(blocked ? { domesticAccess: { blockedShops: blocked } } : {}),
  });
  it("검색 기록이 차단된 판매처 수를 읽는다 · 과거 기록(칸 없음)은 0", () => {
    expect(summarizeLastSearchRun(run(["LOOXLOO", "RULII"]))?.domesticAccessBlocked).toBe(2);
    expect(summarizeLastSearchRun(run())?.domesticAccessBlocked).toBe(0);
  });
  it("🔴 국내 — 차단이 있으면 「정상 실행·후보 없음」이라 말하지 않는다", () => {
    const t = lastSearchEmptyText(summarizeLastSearchRun(run(["LOOXLOO", "RULII", "CHOCO.EL"])), "KR")!;
    expect(t).not.toContain("정상 실행됐고");
    expect(t).toContain("국내 판매처 3곳은 접근이 제한돼 확인하지 못했습니다");
    expect(t).toContain("국내 동일상품이 없다는 뜻은 아닙니다");
  });
  it("해외 문장·차단 없는 국내 문장은 그대로(회귀 0)", () => {
    expect(lastSearchEmptyText(summarizeLastSearchRun(run(["LOOXLOO"])), "OVERSEAS")).toBe(
      "마지막 후보 검색(2026-12-27)은 정상 실행됐고 해외 후보를 찾지 못했습니다.",
    );
    expect(lastSearchEmptyText(summarizeLastSearchRun(run()), "KR")).toBe(
      "마지막 후보 검색(2026-12-27)은 정상 실행됐고 국내 후보를 찾지 못했습니다.",
    );
  });
  it("배선 — 차단(errorKind BLOCKED)만 세고 일시 샵은 빼며, 기록에는 이름만 남긴다", () => {
    expect(RUN).toContain('if (result.errorKind === "BLOCKED" && !isTransientShopId(result.shopId)) accessBlockedShops.push(result.shopName);');
    expect(ROUTE).toContain("domesticAccess: {");
    expect(ROUTE).toContain("(shop.accessBlockedShops as string[]).slice(0, 20)");
  });
});

const dbRow = (o: Partial<CandidateReviewRow>): CandidateReviewRow =>
  ({
    candidateUrl: "https://www.repetto.kr/product/view.asp?no=282",
    candidateDomain: "repetto.kr",
    candidateTitle: "레오타드 드레이프 메쉬",
    imageUrl: null,
    soldOut: null,
    priceStatus: "VERIFIED_CURRENT",
    priceAmount: 189000,
    priceCurrency: "KRW",
    market: "KR",
    systemVerdict: "UNKNOWN",
    matchTruth: null,
    priceTier: null,
    blockers: [],
    matchReasons: ["카테고리 일치"],
    humanVerdict: null,
    source: "WEB_SEARCH",
    lastSeenAt: "2026-12-27T00:00:00.000Z",
    ...o,
  }) as unknown as CandidateReviewRow;

describe("D — 약한 후보 Evidence 보존", () => {
  it("🔴🔴 보존된 약한 후보(tier 없음)는 가격 집계 입력이 되지 않는다 — 가격이 있어도", () => {
    const rows = toSavedCandidateRows([dbRow({})]);
    expect(rows).toHaveLength(1);
    expect(savedCandidateRowsToEvidence(rows)).toEqual([]);
    /** 🔴 사람 DIFFERENT 도 집계 입력이 되지 않는다. */
    expect(savedCandidateRowsToEvidence(toSavedCandidateRows([dbRow({ humanVerdict: "DIFFERENT" } as never)]))).toEqual([]);
    /**
     * 🔵 HUMAN-SAME-RESCUE-01(CPO 2026-12-28 ③) — **방향 전환.** 이 스냅샷에서 사람이 SAME 으로 확정하면
     *    기존 사람 SAME 정책(EXACT)으로 집계 입력이 된다 — 사람 판정 없이는 여전히 0(위 단언).
     */
    const same = savedCandidateRowsToEvidence(toSavedCandidateRows([dbRow({ humanVerdict: "SAME" } as never)]));
    expect(same).toHaveLength(1);
    expect(same[0]!.priceTier).toBe("EXACT");
  });
  it("🟢 한글 제목 국내 약한 후보는 검토 대기에 선다(판정 불명 사유)", () => {
    const rows = toSavedCandidateRows([dbRow({})]) as never[];
    const q = selectReviewQueue(rows, "KR", { brand: "Repetto", modelCode: null, title: "Justaucorps bretelle drapé résille" });
    expect(q).toHaveLength(1);
    expect(q[0]!.reasons).toContain("UNKNOWN_VERDICT");
  });
  it("배선 — 동일상품 칸을 만들지 않고(null) · 없는 행만 넣고 · 출처를 위장하지 않는다", () => {
    expect(ROUTE).toContain("matchTruth: null,\n        priceTier: null,");
    expect(ROUTE).toContain("onlyMissing: true,");
    expect(ROUTE).toContain('? ("DOMESTIC_REGISTRY" as const)');
    expect(RUN).toContain("fromRegistry: !isTransientShopId(result.shopId),");
  });
});
