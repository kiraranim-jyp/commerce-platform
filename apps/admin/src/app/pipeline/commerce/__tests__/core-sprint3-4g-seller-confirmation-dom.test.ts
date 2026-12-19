/** @vitest-environment jsdom */
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-G — 「판매자 확인 필요」 구역 **마운트 DOM**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 일반 검토 화면(`MarketPriceComparison`)에 **접힘 밖** 으로 선다(진단 접힘 아님).
 * 🔴 버튼은 기존 저장 경로(`candidate-reviews` POST) 하나 — 요청 본문에 판정 칸을 싣지 않는다.
 * 🔴 저장 성공/실패가 화면에 그대로 보인다(실패 시 「저장됨」이라고 말하지 않는다).
 */
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketPriceComparison } from "../MarketPriceComparison";
import {
  SELLER_CONFIRMATION_HEADING,
  SellerConfirmationSection,
  type SellerConfirmationRow,
} from "../SellerConfirmationSection";
import { HUMAN_REVIEW_BUTTON, SAVE_STATE_TEXT } from "../GeminiTransientCandidates";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const URL_A = "https://kidsboutique.example.com/product/b226ac043";
function row(over: Partial<SellerConfirmationRow> = {}): SellerConfirmationRow {
  return {
    domain: "kidsboutique.example.com",
    discoveredUrl: URL_A,
    title: "보보쇼즈 미스터리 BC 하프집 스웨트셔츠",
    brand: "Bobo Choses",
    modelCode: null,
    linkStatus: "NOT_LINKED",
    identityStatus: "HOLD",
    crossSellerBlockers: ["BRAND_UNCONFIRMED"],
    crossSellerConflicts: [],
    matchReasons: ["핵심 상품명 일부 일치: mystery, half"],
    exclusionReason: "동일상품 근거가 아직 부족합니다 — 판매자 확인 후 서버가 다시 판정합니다",
    sellerConfirmedSame: false,
    verifiedAt: "2026-12-16T00:00:00.000Z",
    priceAmount: 129000,
    priceCurrency: "KRW",
    ...over,
  };
}

const posts: Array<Record<string, unknown>> = [];
function stubFetch(postOk: boolean) {
  posts.length = 0;
  globalThis.fetch = vi.fn(async (_url: unknown, init?: { method?: string; body?: string }) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(init.body ?? "{}"));
      return { ok: postOk, json: async () => ({ ok: postOk }) } as Response;
    }
    return { ok: true, json: async () => ({ ok: true, reviews: [] }) } as Response;
  }) as never;
}

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

function mountMarket(sellerConfirmationRows: SellerConfirmationRow[] | null) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      createElement(MarketPriceComparison as never, {
        rows: [],
        snapshotId: "snap-1",
        originIdentity: { brand: "Bobo Choses", modelCode: "B226AC043", title: "Mystery BC Half Zipped Sweatshirt" },
        sellerConfirmationRows,
      } as never),
    );
  });
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await act(async () => { await Promise.resolve(); });
};

describe("4-G UI — 일반 검토 화면의 「판매자 확인 필요」", () => {
  it("U-1 🟢 행이 있으면 접힘 «밖» 에 선다 — 필수 칸 전부", async () => {
    stubFetch(true);
    const host = mountMarket([row()]);
    await flush();
    const sec = host.querySelector('[data-testid="seller-confirmation"]');
    expect(sec).not.toBeNull();
    expect(sec!.closest("details")).toBeNull();
    expect(sec!.textContent).toContain(SELLER_CONFIRMATION_HEADING);
    const t = sec!.textContent ?? "";
    expect(t).toContain("Mystery BC Half Zipped Sweatshirt"); // 원상품
    expect(t).toContain("보보쇼즈 미스터리 BC 하프집 스웨트셔츠"); // 후보
    expect(sec!.querySelector(`a[href="${URL_A}"]`)).not.toBeNull();
    expect(sec!.querySelector('[data-testid="seller-confirmation-brand"]')!.textContent).toBe("Bobo Choses");
    expect(sec!.querySelector('[data-testid="seller-confirmation-code"]')!.textContent).toBe("확인 불가");
    expect(sec!.querySelector('[data-testid="seller-confirmation-name"]')!.textContent).toContain("핵심 상품명");
    expect(sec!.querySelector('[data-testid="seller-confirmation-identity"]')!.textContent).toContain("판정 보류");
    expect(sec!.querySelector('[data-testid="seller-confirmation-identity"]')!.textContent).toContain("정식 동일상품으로 등록되지 않음");
    expect(sec!.querySelector('[data-testid="seller-confirmation-differences"]')!.textContent).not.toBe("관찰된 차이 없음");
    expect(sec!.querySelector('[data-testid="seller-confirmation-exclusion"]')!.textContent).toContain("판매자 확인 후");
    expect(sec!.querySelector('[data-testid="seller-confirmation-verified"]')!.textContent).toContain("서버 재확인");
    // 🔴 내부 토큰 노출 0
    expect(t).not.toMatch(/HOLD_NOT_LINKED|NOT_LINKED|BRAND_UNCONFIRMED|PRESUMED_SAME|AXIS_SCORE/);
  });

  it("U-2 🔴 행이 없으면 구역이 서지 않는다", async () => {
    stubFetch(true);
    const host = mountMarket(null);
    await flush();
    expect(host.querySelector('[data-testid="seller-confirmation"]')).toBeNull();
  });

  it("U-3 🟢 SAME(근거 대기) 행은 「동일상품 · 시장가 반영 대기」로 — 동일상품 표시와 제외 사유가 같이 선다", async () => {
    stubFetch(true);
    const host = mountMarket([
      row({ linkStatus: "LINKED_PENDING_CONFIRMATION", identityStatus: "SAME", crossSellerBlockers: [], exclusionReason: "여러 특징이 일치(품번·정확한 상품명 미확인) — 판매자 확인 전에는 국내 시장가에 반영하지 않습니다" }),
    ]);
    await flush();
    const id = host.querySelector('[data-testid="seller-confirmation-identity"]')!.textContent ?? "";
    expect(id).toContain("동일상품");
    expect(id).toContain("시장가 반영 대기");
    expect(host.querySelector('[data-testid="seller-confirmation-exclusion"]')!.textContent).toContain("국내 시장가에 반영하지 않습니다");
  });

  it("U-4 🟢 버튼 → 기존 저장 경로 POST · 🔴 본문에 판정/근거 칸 0 · 저장됨 표시", async () => {
    stubFetch(true);
    const host = mountMarket([row()]);
    await flush();
    const btn = [...host.querySelectorAll('[data-testid="seller-confirmation-actions"] button')].find(
      (b) => b.textContent === HUMAN_REVIEW_BUTTON.SAME,
    ) as HTMLButtonElement;
    await act(async () => { btn.click(); });
    await flush();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ candidateUrl: URL_A, humanVerdict: "SAME" });
    const body = JSON.stringify(posts[0]);
    for (const k of ["crossSellerVerdict", "matchTruth", "aggregationBasis", "verified", "linkStatus"]) {
      expect(body).not.toContain(k);
    }
    expect(host.querySelector('[data-testid="seller-confirmation-save"]')!.textContent).toBe(SAVE_STATE_TEXT.SAVED);
  });

  it("U-5 🔴 저장 실패 → 「저장됨」이라고 말하지 않는다(실패 표시)", async () => {
    stubFetch(false);
    const host = mountMarket([row()]);
    await flush();
    const btn = [...host.querySelectorAll('[data-testid="seller-confirmation-actions"] button')].find(
      (b) => b.textContent === HUMAN_REVIEW_BUTTON.SAME,
    ) as HTMLButtonElement;
    await act(async () => { btn.click(); });
    await flush();
    expect(host.querySelector('[data-testid="seller-confirmation-save"]')!.textContent).toBe(SAVE_STATE_TEXT.ERROR);
    expect(host.querySelector('[data-testid="seller-confirmation-save"]')!.textContent).not.toBe(SAVE_STATE_TEXT.SAVED);
  });

  it("U-6 🔴 연타(중복 클릭)도 링크 생성 요청이 아니다 — 같은 URL 검토 저장만 간다", async () => {
    stubFetch(true);
    const host = mountMarket([row()]);
    await flush();
    const btn = [...host.querySelectorAll('[data-testid="seller-confirmation-actions"] button')].find(
      (b) => b.textContent === HUMAN_REVIEW_BUTTON.SAME,
    ) as HTMLButtonElement;
    await act(async () => { btn.click(); btn.click(); });
    await flush();
    expect(posts.length).toBeGreaterThanOrEqual(1);
    for (const p of posts) expect(Object.keys(p).sort()).toEqual(["candidateUrl", "humanVerdict"].sort());
    const urls = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(urls.every((u) => u.includes("/candidate-reviews"))).toBe(true);
  });

  it("U-7 🔴 스냅샷이 없으면 버튼을 그리지 않는다(저장했다고 말하지 않는다)", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(createElement(SellerConfirmationSection, { rows: [row()] })));
    expect(host.querySelector('[data-testid="seller-confirmation-actions"]')).toBeNull();
    act(() => root.unmount());
  });

  it("U-8 🟢 이전 판매자 확인 기록이 있으면 그 사실을 적는다(덮지 않는다)", async () => {
    stubFetch(true);
    const host = mountMarket([row({ sellerConfirmedSame: true })]);
    await flush();
    expect(host.querySelector('[data-testid="seller-confirmation-verified"]')!.textContent).toContain("판매자 확인 기록 있음");
  });
});

describe("4-G 배선 — 서버 응답 → 패널 → 작업공간 → 일반 검토 화면", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const read = (p: string) => strip(fs.readFileSync(path.join(__dirname, p), "utf8"));
  const panel = read("../DomesticPriceIntelligencePanel.tsx");
  const ws = read("../../CommerceWorkspace.tsx");
  const mpc = read("../MarketPriceComparison.tsx");
  it("W-1 패널이 두 조회 경로 모두에서 서버 칸을 받아 올려 보낸다", () => {
    expect(panel.match(/domesticShop\?\.sellerConfirmationEvidence/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(panel).toContain("sellerConfirmationRows: sellerConfirmationEvidence,");
  });
  it("W-2 작업공간이 그 칸을 일반 검토 화면에 넘긴다", () => {
    expect(ws).toContain("sellerConfirmationRows={marketComparison?.sellerConfirmationRows ?? null}");
  });
  it("W-3 일반 검토 화면이 구역을 그리고 저장은 기존 reviewApi 하나다", () => {
    const at = mpc.indexOf("<SellerConfirmationSection");
    expect(at).toBeGreaterThan(0);
    const seg = mpc.slice(at, at + 500);
    expect(seg).toContain("rows={sellerConfirmationRows}");
    expect(seg).toContain("reviewApi.onReview(");
    expect(mpc).not.toContain("upsertDomesticProductLink");
  });
});
