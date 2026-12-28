/** @vitest-environment jsdom */
/**
 * 🔵 REVIEW-ENTRY-01(CPO 승인 2026-12-28) — 상품 목록 「국내 검토 대기 N건」 → 상세 검토 영역.
 *
 * 지키는 것:
 *   ⒜ 목록 숫자 == 상세 화면 국내 검토 대기 행 수(같은 입력 · 같은 선택 함수 · 마운트 DOM 으로 대조)
 *   ⒝ 사람 SAME/DIFFERENT 판정이 끝난 후보는 숫자에서 빠진다 · 해외 후보는 세지 않는다
 *   ⒞ 대시보드 API 의 기존 판정 값은 그대로 · 스냅샷은 열람 시각을 쓰지 않는 getter 로만 읽는다
 *   ⒟ 상세 검토 영역은 평소 접혀 있고, 배지 링크(#anchor)로 들어올 때만 펼쳐진다
 * 🔴 행은 운영 복원 경로(`toSavedCandidateRows`)로 만든다 — 손으로 만들지 않는다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketPriceComparison, REVIEW_SAVED_HEADING } from "../MarketPriceComparison";
import { applyDomesticPriceEligibility, selectReviewQueue, type OriginIdentity } from "../mi-same-candidates";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { countDomesticReviewPending, REVIEW_QUEUE_ANCHOR_ID, reviewQueueHref } from "../review-pending-count";
import { toSavedCandidateRows } from "../../../api/price-history/_lib/saved-candidate-rows";
import { candidateReviewRowFromDb } from "../../../api/price-history/_lib/candidate-review";

const FIX = join(__dirname, "..", "..", "..", "api", "price-history", "_lib", "__tests__", "fixtures", "mi-final-e2e-01.json");
interface Fixture {
  snapshot: { id: string; title: string; brand: { value: string }; sku: { value: string } };
  candidateReviews: Record<string, unknown>[];
}
const fixture = (): Fixture => JSON.parse(readFileSync(FIX, "utf8")) as Fixture;
/** 실데이터 fixture 의 일부 후보를 국내(KR)로 옮겨 국내 검토 대기가 «있는» 상품을 만든다(시장 칸만 바꾼다). */
const toRows = (raw: Record<string, unknown>[]) =>
  toSavedCandidateRows(raw.map((r) => candidateReviewRowFromDb(r))) as GeminiTransientRow[];
/**
 * 실데이터 fixture 에서 검토 대기에 «실제로 서는» 후보 n 개를 국내(KR)로 옮긴다(저장 행의 market 칸만 바꾼다).
 * judged 에 든 URL 은 저장 행의 human_verdict 를 채운다 — 운영 복원 경로(toSavedCandidateRows) 그대로.
 */
const rowsWithKr = (n: number, judged: Record<string, "SAME" | "DIFFERENT"> = {}): GeminiTransientRow[] => {
  const raw = fixture().candidateReviews.map((r) => ({ ...r }));
  const queued = new Set(selectReviewQueue(toRows(raw), "ALL", origin()).slice(0, n).map((e) => e.row.discoveredUrl));
  for (const r of raw) {
    const url = String(r.candidate_url);
    if ([...queued].some((q) => q === url || q.startsWith(url) || url.startsWith(q))) r.market = "KR";
    if (judged[url]) {
      r.human_verdict = judged[url];
      r.reviewed_at = "2026-12-28T00:00:00Z";
    }
  }
  return toRows(raw);
};
const origin = (): OriginIdentity => {
  const s = fixture().snapshot;
  return { brand: s.brand.value, modelCode: s.sku.value, title: s.title, description: null };
};
const detailKr = (rows: GeminiTransientRow[]) => selectReviewQueue(applyDomesticPriceEligibility(rows, null), "KR", origin()).length;

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
  window.location.hash = "";
});
function mount(rows: GeminiTransientRow[]) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(createElement(MarketPriceComparison, { snapshotId: fixture().snapshot.id, rows, originIdentity: origin() } as never));
  });
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("REVIEW-ENTRY-01 ⒜ 목록 숫자 == 상세 화면", () => {
  it("R-1 국내 검토 대기가 있는 상품: 숫자 > 0 이고 상세 선택 함수와 같다", () => {
    const rows = rowsWithKr(4);
    const n = countDomesticReviewPending(rows, null, origin());
    expect(n).toBeGreaterThan(0);
    expect(n).toBe(detailKr(rows));
  });
  it("R-2 🟢 마운트한 상세 DOM 의 국내 검토 대기 행 수와 같다", () => {
    const rows = rowsWithKr(4);
    const host = mount(rows);
    const group = host.querySelector('[data-testid="mi-review-group-kr"]');
    const domRows = group ? group.querySelectorAll('[data-testid="mi-review-row"]').length : 0;
    expect(countDomesticReviewPending(rows, null, origin())).toBe(domRows);
  });
  it("R-3 국내 후보가 없는 상품은 0(배지 없음)", () => {
    expect(countDomesticReviewPending(rowsWithKr(0), null, origin())).toBe(0);
    expect(countDomesticReviewPending(null, null, origin())).toBe(0);
  });
});

describe("⒝ 판정 완료·해외는 세지 않는다", () => {
  it("R-4 사람 SAME/DIFFERENT 를 저장하면 그 후보는 검토 대기에서 빠진다(운영 복원 경로)", () => {
    const rows = rowsWithKr(4);
    const before = countDomesticReviewPending(rows, null, origin());
    const pending = selectReviewQueue(rows, "KR", origin()).map((e) => e.row.discoveredUrl);
    expect(pending.length).toBeGreaterThanOrEqual(2);
    const rawUrl = (u: string) => String(fixture().candidateReviews.find((r) => u === r.candidate_url || u.startsWith(String(r.candidate_url)))?.candidate_url);
    const after = countDomesticReviewPending(rowsWithKr(4, { [rawUrl(pending[0]!)]: "SAME", [rawUrl(pending[1]!)]: "DIFFERENT" }), null, origin());
    expect(after).toBe(before - 2);
  });
  it("R-5 해외 후보만 있으면 0", () => {
    const rows = rowsWithKr(0).map((r) => ({ ...r, market: "OVERSEAS" }) as GeminiTransientRow);
    expect(countDomesticReviewPending(rows, null, origin())).toBe(0);
  });
});

describe("⒞ 대시보드 API — 판정 값 불변 · 읽기 전용", () => {
  const route = strip(readFileSync(join(__dirname, "..", "..", "..", "api", "dashboard", "sell-verdict", "[snapshotId]", "route.ts"), "utf8"));
  it("R-6 기존 판정 칸은 그대로 내보낸다", () => {
    for (const k of ["finalVerdict: data.sellerDecision.finalVerdict", "representativeCode: data.representativeVerdict?.code ?? null", "marketCompetitiveness: data.sellability", "readOnlySnapshot: true"]) {
      expect(route).toContain(k);
    }
  });
  it("R-7 🔴 열람 시각을 쓰는 getSnapshot 을 부르지 않는다 · 공용 선택 함수로 센다", () => {
    expect(route).not.toMatch(/\bgetSnapshot\(/);
    expect(route).toContain("getSnapshotRaw(");
    expect(route).toContain("countDomesticReviewPending(");
  });
});

describe("⒟ 목록 배지 → 상세 검토 영역", () => {
  const today = strip(readFileSync(join(__dirname, "..", "..", "..", "today", "page.tsx"), "utf8"));
  it("R-8 배지는 0건·모름이면 서지 않고, 누르면 그 상품의 검토 영역 주소로 간다", () => {
    expect(today).toContain('data-testid="today-review-pending"');
    expect(today).toMatch(/if \(!n \|\| n <= 0\) return null;/);
    /** 🔵 READONLY-VERIFY-02 — 검증 표시를 이어 붙이는 감싸기가 생겼다. 이동 목적지(그 상품의 검토 영역)는 그대로다. */
    expect(today).toContain("router.push(withReadonlyVerify(reviewQueueHref(product.id), window.location.search))");
    expect(reviewQueueHref("abc")).toBe(`/pipeline?resume=abc#${REVIEW_QUEUE_ANCHOR_ID}`);
  });
  it("R-9 🔴 평소에는 접혀 있다", () => {
    const host = mount(rowsWithKr(4));
    const d = host.querySelector(`#${REVIEW_QUEUE_ANCHOR_ID}`) as HTMLDetailsElement | null;
    expect(d).not.toBeNull();
    expect(d!.open).toBe(false);
  });
  it("R-10 배지 링크(#anchor)로 들어오면 펼쳐진다", () => {
    window.location.hash = `#${REVIEW_QUEUE_ANCHOR_ID}`;
    const host = mount(rowsWithKr(4));
    const d = host.querySelector(`#${REVIEW_QUEUE_ANCHOR_ID}`) as HTMLDetailsElement | null;
    expect(d!.open).toBe(true);
  });
});

describe("⒠ 저장 성공 안내 — 판정 후 후보가 빠져도 «저장됐다» 를 말한다", () => {
  const flush = async () => {
    for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
  };
  const json = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } }));
  afterEach(() => vi.unstubAllGlobals());
  it("R-11 동일상품 저장 성공 → 「방금 저장한 판정 1건」과 그 후보 제목이 검토 영역에 선다", async () => {
    vi.stubGlobal("fetch", vi.fn((_u: unknown, init?: RequestInit) => ((init?.method ?? "GET").toUpperCase() === "POST" ? json({ ok: true }) : json({ ok: true, reviews: [] }))));
    const host = mount(rowsWithKr(4));
    await flush();
    expect(host.querySelector('[data-testid="mi-review-saved"]')).toBeNull();
    const group = host.querySelector('[data-testid="mi-review-group-kr"]');
    const same = [...group!.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").includes("동일상품"));
    expect(same).toBeTruthy();
    act(() => same!.click());
    await flush();
    const notice = host.querySelector('[data-testid="mi-review-saved"]');
    expect(notice?.textContent ?? "").toContain(`${REVIEW_SAVED_HEADING} 1건`);
    expect(host.querySelectorAll('[data-testid="mi-review-saved-row"]').length).toBe(1);
  });
  it("R-12 🔴 저장 실패면 «저장됨» 안내를 세우지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn((_u: unknown, init?: RequestInit) => ((init?.method ?? "GET").toUpperCase() === "POST" ? Promise.resolve(new Response("{}", { status: 500 })) : json({ ok: true, reviews: [] }))));
    const host = mount(rowsWithKr(4));
    await flush();
    const group = host.querySelector('[data-testid="mi-review-group-kr"]');
    const same = [...group!.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").includes("동일상품"));
    act(() => same!.click());
    await flush();
    expect(host.querySelector('[data-testid="mi-review-saved"]')).toBeNull();
  });
});
