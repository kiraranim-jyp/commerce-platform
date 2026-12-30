import { describe, expect, it } from "vitest";
import { summarizeLastSearchRun } from "@/app/api/price-history/_lib/domestic-price-freshness";
import { lastSearchEmptyText } from "../mi-same-candidates";

/**
 * 🔵 SEARCH-INCOMPLETE-01 — 시간 초과로 일부만 실행된 검색은 「후보 없음」 의 근거가 아니다.
 * 실측 모양(2026-12-27~28 배치 · 92건 중 45건): search = {timeout:true, partial:true, failed:false,
 * runStatus:"RUNNING", elapsedMs≈100,700}. 전에는 「정상 실행됐고 국내 후보를 찾지 못했습니다」였다.
 */
const TIMED_OUT = {
  at: "2026-12-27T12:21:50.892Z",
  search: { pages: 1, failed: false, organic: 9, partial: true, timeout: true, searches: 1, elapsedMs: 100735, runStatus: "RUNNING" },
  funnel: { KR: { candidates: 0 }, OVERSEAS: { candidates: 0 } },
  domesticAccess: { blockedShops: ["A", "B", "C", "D", "E"] },
};

describe("SEARCH-INCOMPLETE-01", () => {
  it("P-1 요약이 시간 초과를 «미완료» 로 싣는다", () => {
    const s = summarizeLastSearchRun(TIMED_OUT);
    expect(s?.incomplete).toBe(true);
    expect(s?.failed).toBe(false);
  });
  it("P-2 국내 문장이 「확인되지 않았다」고 말하고 「정상 실행」을 말하지 않는다", () => {
    const t = lastSearchEmptyText(summarizeLastSearchRun(TIMED_OUT), "KR") ?? "";
    expect(t).toContain("일부만 실행됐습니다");
    expect(t).toContain("국내 후보가 실제로 없는지는 확인되지 않았습니다");
    expect(t).toContain("5곳은 접근이 제한돼");
    expect(t).not.toContain("정상 실행");
    expect(t).not.toContain("찾지 못했습니다.");
  });
  it("P-3 partial 하나만 있어도 미완료다", () => {
    expect(summarizeLastSearchRun({ at: null, search: { failed: false, partial: true } })?.incomplete).toBe(true);
  });
  it("N-1 끝까지 돈 검색은 기존 문장 그대로", () => {
    const ok = summarizeLastSearchRun({ at: "2026-12-24T13:35:40.069Z", search: { failed: false, timeout: false, partial: false } });
    expect(ok?.incomplete).toBe(false);
    expect(lastSearchEmptyText(ok, "KR")).toBe("마지막 후보 검색(2026-12-24)은 정상 실행됐고 국내 후보를 찾지 못했습니다.");
  });
  it("N-2 실패한 검색은 실패 문장이 우선한다", () => {
    const f = summarizeLastSearchRun({ at: null, search: { failed: true, timeout: true } });
    expect(lastSearchEmptyText(f, "OVERSEAS")).toContain("실패해");
  });
  it("N-3 과거 서버 응답(칸 없음)은 기존 동작", () => {
    expect(lastSearchEmptyText({ at: null, failed: false, httpStatus: null, candidates: { KR: 0, OVERSEAS: 0 } }, "KR")).toBe(
      "마지막 후보 검색은 정상 실행됐고 국내 후보를 찾지 못했습니다.",
    );
  });
});
