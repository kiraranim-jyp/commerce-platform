/** @vitest-environment jsdom */
/**
 * 🔵 DOMESTIC-EVIDENCE-CONTINUITY-01 — 「후보 없음」 과 「검색 실패 · 기록 없음 · 모았지만 저장 안 됨」 을 가른다.
 *    실측(Production DB 읽기): Hug(1b480412) 의 마지막 후보 검색(2026-11-14)은 AI 검색이 HTTP 401 로 실패했고,
 *    같은 조사에서 재투입 경로가 국내 후보 1건을 모았지만 저장되지 않았다 — 화면은 「국내 소싱 후보가 없습니다」 만 말했다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { lastSearchEmptyText, type LastSearchView } from "../mi-same-candidates";
import { summarizeLastSearchRun } from "../../../api/price-history/_lib/domestic-price-freshness";

/** Hug 실측 모양(필드 이름 그대로). */
const HUG_SEARCH_RUN = {
  at: "2026-11-14T02:19:13.652Z",
  search: { pages: 0, failed: true, organic: 0, searches: 1, errorCode: "user-or-token-not-found", errorName: "SearchHttpError", errorStatus: 401 },
  funnel: {
    KR: { SAME: 0, SIMILAR: 0, CONFLICT: 0, withPrice: 1, candidates: 1, PRESUMED_SAME: 1 },
    OVERSEAS: { SAME: 4, candidates: 9 },
    UNKNOWN_MARKET: { candidates: 1 },
  },
  producers: { WEB_SEARCH: 0, REVIEWED_SAME: 9, OVERSEAS_AUTO: 2 },
};

describe("A — 검색 기록 요약(관측 · 지어내지 않음)", () => {
  it("A-1 Hug 실측 → 실패 · 401 · 국내 1 · 해외 9 · 시각 보존", () => {
    expect(summarizeLastSearchRun(HUG_SEARCH_RUN)).toEqual({
      at: "2026-11-14T02:19:13.652Z",
      failed: true,
      /** 🔵 SEARCH-INCOMPLETE-01 — 시간 초과·부분 실행 표시가 없으면 false. */
      incomplete: false,
      httpStatus: 401,
      candidates: { KR: 1, OVERSEAS: 9 },
      /** 🔵 ACCESS-STATE(C) — 접근 제한 판매처 수(과거 기록엔 칸이 없어 0). */
      domesticAccessBlocked: 0,
    });
  });
  it("A-2 기록 없음(null·undefined·문자열) → null", () => {
    expect(summarizeLastSearchRun(undefined)).toBeNull();
    expect(summarizeLastSearchRun(null)).toBeNull();
    expect(summarizeLastSearchRun("x")).toBeNull();
  });
  it("A-3 성공 · 퍼널 없음 → 후보 0(추정하지 않는다)", () => {
    expect(summarizeLastSearchRun({ at: "2026-12-24T13:35:40.069Z", search: { failed: false } })).toEqual({
      at: "2026-12-24T13:35:40.069Z",
      failed: false,
      incomplete: false,
      httpStatus: null,
      candidates: { KR: 0, OVERSEAS: 0 },
      /** 🔵 ACCESS-STATE(C) — 접근 제한 판매처 수(과거 기록엔 칸이 없어 0). */
      domesticAccessBlocked: 0,
    });
  });
});

const failed: LastSearchView = { at: "2026-11-14T02:19:13.652Z", failed: true, httpStatus: 401, candidates: { KR: 1, OVERSEAS: 9 } };
describe("B — 빈 목록 문장", () => {
  it("B-1 검색 실패 → 「후보 없음」 으로 확정하지 않는다 · KST 날짜 · 모았지만 저장 안 된 수", () => {
    const t = lastSearchEmptyText(failed, "KR")!;
    expect(t).toBe(
      "마지막 후보 검색(2026-11-14)이 실패해 국내 후보가 실제로 없는지는 확인되지 않았습니다. 같은 조사에서 다른 경로로 모은 국내 후보 1건은 저장된 후보가 아니라 이 목록에 없습니다.",
    );
  });
  it("B-2 기록 없음 → 확인되지 않음", () => {
    expect(lastSearchEmptyText(null, "KR")).toBe("저장된 후보 검색 기록이 없어 국내 후보가 실제로 없는지는 확인되지 않았습니다.");
  });
  it("B-3 정상 실행 · 0건 → 그때만 「찾지 못했습니다」", () => {
    expect(lastSearchEmptyText({ ...failed, failed: false, candidates: { KR: 0, OVERSEAS: 0 } }, "OVERSEAS")).toBe(
      "마지막 후보 검색(2026-11-14)은 정상 실행됐고 해외 후보를 찾지 못했습니다.",
    );
  });
  it("B-4 정상 실행 · 모았으나 목록에 없음", () => {
    expect(lastSearchEmptyText({ ...failed, failed: false }, "KR")).toContain("국내 후보 1건을 모았지만, 저장된 동일상품 후보가 아니라");
  });
  it("B-5 서버가 보내지 않았으면(undefined) 문장 없음 — 기존 화면 불변", () => {
    expect(lastSearchEmptyText(undefined, "KR")).toBeNull();
  });
  it("B-6 내부 토큰(401·user-or-token) 노출 0", () => {
    expect(lastSearchEmptyText(failed, "KR")).not.toMatch(/401|token|SearchHttpError/);
  });
});

function mount(lastSearch: LastSearchView | null | undefined) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      createElement(MarketPriceComparison, {
        rows: [],
        snapshotId: "00000000-0000-4000-8000-000000000001",
        domesticPriceEvidence: { included: [], linkReference: [], ...(lastSearch === undefined ? {} : { lastSearch }) },
      } as never),
    );
  });
  const out = { host, cleanup: () => { act(() => root.unmount()); host.remove(); } };
  return out;
}

describe("C — 마운트 DOM", () => {
  it("C-1 검색 실패 → 국내·해외 빈 칸 각각에 사유 줄 · 기존 「후보가 없습니다」 문장은 유지", () => {
    const m = mount(failed);
    const notes = [...m.host.querySelectorAll('[data-testid="mi-candidate-empty-search"]')].map((x) => x.textContent);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain("국내 후보가 실제로 없는지는 확인되지 않았습니다");
    expect(notes[1]).toContain("해외 후보가 실제로 없는지는 확인되지 않았습니다");
    expect(m.host.querySelectorAll('[data-testid="mi-candidate-empty"]').length).toBe(2);
    m.cleanup();
  });
  it("C-2 서버가 보내지 않았으면 사유 줄 0(기존 화면 그대로)", () => {
    const m = mount(undefined);
    expect(m.host.querySelectorAll('[data-testid="mi-candidate-empty-search"]').length).toBe(0);
    m.cleanup();
  });
});

describe("D — 배선(주석 제외 소스)", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const mi = strip(readFileSync(path.join(__dirname, "..", "..", "..", "api", "price-history", "_lib", "market-intelligence.ts"), "utf8"));
  it("D-1 GET MI 응답의 국내 Evidence 에 스냅샷 searchRun 요약을 싣는다(판정·집계 입력 아님)", () => {
    expect(mi).toContain("lastSearch: summarizeLastSearchRun((snapshot.workspace as { searchRun?: unknown }).searchRun)");
    /** 요약은 응답 칸에서만 쓰인다 — 집계·판정 경로가 읽지 않는다. */
    expect(mi.split("summarizeLastSearchRun(").length - 1).toBe(1);
  });
});
