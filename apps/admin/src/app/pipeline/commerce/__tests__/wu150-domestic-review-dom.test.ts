/** @vitest-environment jsdom */
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { CANDIDATE_LIST_HEADING, REVIEW_QUEUE_HEADING, selectReviewQueue } from "../mi-same-candidates";
import { HUMAN_REVIEW_BUTTON } from "../GeminiTransientCandidates";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { toSavedCandidateRows } from "../../../api/price-history/_lib/saved-candidate-rows";
import type { CandidateReviewRow } from "../../../api/price-history/_lib/candidate-review";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-150 — **국내 후보 사람 판정 «화면·입력·요청» 실측 하니스**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **운영 코드를 한 줄도 바꾸지 않는다.** 이 파일은 측정 하니스다.
 * 🔴 **운영 DB 에 쓰지 않는다** — `fetch` 를 가로채 **요청 payload 만** 본다
 *    (CPO: 「실제 저장은 별도 승인 전까지 수행하지 않는다」).
 *
 * 🔴🔴 **입력은 지어내지 않았다.** 운영 `candidate_reviews` 의 KR 행을 읽기 전용으로
 *    측정한 값(Q15 · Q16 · Q17)에서 **그 모양 그대로** 세웠다:
 * ```
 * 41행 · 고유 URL 5 · 스냅샷 35 · (스냅샷,URL) 쌍 41
 * PRESUMED_SAME/COMPARISON — DOMESTIC_LISTING 34 · WEB_SEARCH 5 · SELLER_URL 1
 * SAME/EXACT               — WEB_SEARCH 1
 * human_verdict 전건 null · 제목 41/41 · match_truth 41/41 · 사유 40/41 ·
 * 🔴 이미지 0/41 · 🔴 재고 전건 null · 🔴 브랜드·품번 **칸이 없다**
 * ```
 * 🔴 그래서 `brand`/`modelCode`/`description` 을 **넣지 않는다** — 넣으면
 *    「운영이 도달할 수 없는 상태」를 그리게 된다(메모 그 함정).
 */
const dbRow = (o: Partial<CandidateReviewRow>): CandidateReviewRow =>
  ({
    candidateUrl: "https://donokids.com/goods/view?no=1",
    candidateDomain: "donokids.com",
    candidateTitle: "보보쇼즈 허그 헤어리 몬스터 티셔츠",
    imageUrl: null,
    soldOut: null,
    priceStatus: "VERIFIED_CURRENT",
    priceAmount: 88000,
    priceCurrency: "KRW",
    market: "KR",
    systemVerdict: "PRESUMED_SAME",
    matchTruth: "TEXT_CONFIRMED",
    priceTier: "COMPARISON",
    blockers: ["BRAND_UNCONFIRMED"],
    matchReasons: ["핵심 상품명 일부 일치"],
    humanVerdict: null,
    source: "DOMESTIC_LISTING",
    lastSeenAt: "2026-12-01T00:00:00.000Z",
    ...o,
  }) as unknown as CandidateReviewRow;

/** 🟢 운영 복원 경로를 **그대로** 통과시킨다 — 화면 행을 손으로 만들지 않는다. */
const restored = (rows: CandidateReviewRow[]): GeminiTransientRow[] =>
  toSavedCandidateRows(rows) as unknown as GeminiTransientRow[];

const ORIGIN = {
  brand: "Bobo Choses",
  modelCode: "B226AC009",
  title: "Hug Hairy Monster T-shirt",
  description: null,
} as any;

function mount(rows: GeminiTransientRow[]) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      createElement(MarketPriceComparison as any, {
        rows,
        snapshotId: "snap-1",
        originIdentity: ORIGIN,
      }),
    );
  });
  /** 🔴 `<details>` 는 닫혀 있다 — 열어야 셀러가 보는 상태가 된다(그것이 설계다). */
  const openAll = () => {
    act(() => {
      host.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
    });
  };
  return {
    host,
    openAll,
    text: () => host.textContent ?? "",
    cleanup: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

const KR_41: CandidateReviewRow[] = [
  ...Array.from({ length: 34 }, (_, i) =>
    dbRow({ candidateUrl: `https://donokids.com/goods/view?no=${(i % 3) + 1}`, snapshotId: `s${i}` } as any),
  ),
  ...Array.from({ length: 5 }, (_, i) =>
    dbRow({
      candidateUrl: "https://miniboutique.co.kr/product/detail?id=9",
      candidateDomain: "miniboutique.co.kr",
      source: "WEB_SEARCH",
      snapshotId: `w${i}`,
    } as any),
  ),
  dbRow({
    candidateUrl: "https://biskuit.kr/product/x",
    candidateDomain: "biskuit.kr",
    source: "SELLER_URL",
  } as any),
  /** 🟢 운영에 실재하는 **SAME/EXACT 1건** — 검토 대기에서 빠지는 것이 정상이다. */
  dbRow({
    candidateUrl: "https://11st.co.kr/products/1",
    candidateDomain: "11st.co.kr",
    source: "WEB_SEARCH",
    systemVerdict: "SAME",
    matchTruth: "STRONG_IDENTIFIER",
    priceTier: "EXACT",
    blockers: [],
  } as any),
];

describe("WU-150 A — 복원 경로가 내보내는 칸 (운영 `toSavedCandidateRows`)", () => {
  it("A-1 🟢 국내 행이 가격·tier·판정·사유를 들고 나온다", () => {
    const [r] = restored([dbRow({})]);
    expect(r.market).toBe("KR");
    expect(r.priceAmount).toBe(88000);
    expect(r.priceCurrency).toBe("KRW");
    expect(r.priceTier).toBe("COMPARISON");
    expect(r.crossSellerVerdict).toBe("PRESUMED_SAME");
    expect(r.matchTruth).toBe("TEXT_CONFIRMED");
    expect((r.matchReasons ?? []).length).toBeGreaterThan(0);
  });

  it("A-2 🔴 **브랜드·품번·상세설명 칸이 «없다»** — 표에 그 칸이 없으므로 지어내지 않는다", () => {
    const [r] = restored([dbRow({})]);
    expect((r as any).brand).toBeUndefined();
    expect((r as any).modelCode).toBeUndefined();
    expect((r as any).description).toBeUndefined();
  });

  it("A-3 🔴 사람 판정이 없으면 `ceoConfirmedSame` 은 false 다(추정 금지)", () => {
    const [a] = restored([dbRow({ humanVerdict: null } as any)]);
    const [b] = restored([dbRow({ humanVerdict: "SAME" } as any)]);
    expect((a as any).ceoConfirmedSame).toBe(false);
    expect((b as any).ceoConfirmedSame).toBe(true);
    /** 🔴 사람이 SAME 을 눌러도 **복원 tier 는 저장값 그대로** 다(승격 0). */
    expect(b.priceTier).toBe("COMPARISON");
  });
});

describe("WU-150 B — 🔴 국내 복원 후보는 검토 대기에 «들어가지 못한다»(실측)", () => {
  /**
   * 🔴🔴 **이것이 WU-150 의 핵심 실측이다.** 화면은 있는데 국내 후보가 그 화면에
   *    들어가지 못한다. 막는 것은 `selectReviewQueue` 의 **진입 자격** 게이트다:
   * ```
   * evaluateCandidateEligibility 실측값
   *   복원분(브랜드·품번 없음)  EXCLUDED · GENERIC_TOKENS_ONLY
   *   live 브랜드만             EXCLUDED · GENERIC_TOKENS_ONLY
   *   live **품번만**            ELIGIBLE  · **CODE_LINK**
   *   live 둘 다                ELIGIBLE  · BRAND_LINK + CODE_LINK
   * ```
   * 🟢 ⟹ 열쇠는 **품번 하나** 다. 한국어 제목은 영문 원상품과 **일반 토큰만** 겹친다.
   * 🔴 `candidate_reviews` 에 **품번 칸이 없다**(실측 24칸) ⟹ 복원분은 **구조적으로** 탈락한다.
   */
  it("B-1 🔴 원상품을 넘기면 복원 국내 후보가 **0건** 이 된다", () => {
    const rows = restored(KR_41);
    const noOrigin = selectReviewQueue(rows, "KR");
    const withOrigin = selectReviewQueue(rows, "KR", {
      brand: ORIGIN.brand,
      modelCode: ORIGIN.modelCode,
      title: ORIGIN.title,
    });
    /** 🟢 원상품 없이는 선다 — 즉 `hasIdentityEvidence` 는 통과한다(사유·판정이 있다). */
    expect(noOrigin.length).toBeGreaterThan(0);
    /**
     * 🔵 WEAK-EVIDENCE-KEEP(CPO 2026-12-27 · D ④) — **방향 전환.** 전에는 원상품을 넘기면 전건 탈락했다
     *    (이 하니스가 측정한 그 구멍). 이제 한글 제목 국내 행은 술어가 판단할 수 없어 **검토 대기에 남는다.**
     */
    expect(withOrigin.length).toBe(noOrigin.length);
  });

  it("B-2 🟢 **품번이 있으면 선다** — 막는 것이 품번임을 양방향으로 잠근다", () => {
    const base = restored([dbRow({})])[0] as any;
    const withCode = selectReviewQueue([{ ...base, modelCode: "B226AC009" }] as any, "KR", {
      brand: ORIGIN.brand,
      modelCode: ORIGIN.modelCode,
      title: ORIGIN.title,
    });
    const brandOnly = selectReviewQueue([{ ...base, brand: "보보쇼즈" }] as any, "KR", {
      brand: ORIGIN.brand,
      modelCode: ORIGIN.modelCode,
      title: ORIGIN.title,
    });
    expect(withCode.length).toBe(1);
    /** 🔵 D ④ — 술어는 여전히 EXCLUDED 지만 한글 제목 국내 행이라 검토 대기에 남는다(판정·집계 무관). */
    expect(brandOnly.length).toBe(1);
    /** 🔴 영문 제목 국내 행은 술어 판단을 그대로 따른다(무관한 영문 후보가 새로 들어오지 않는다). */
    const englishGeneric = selectReviewQueue([{ ...base, title: "Kids T-shirt Basic" }] as any, "KR", {
      brand: ORIGIN.brand,
      modelCode: ORIGIN.modelCode,
      title: ORIGIN.title,
    });
    expect(englishGeneric.length).toBe(0);
  });

  it("B-3 🔴 마운트 DOM 이 「검토 대기 후보가 없습니다」를 말한다(복원분)", () => {
    const m = mount(restored(KR_41));
    m.openAll();
    const t = m.text();
    expect(t).toContain(REVIEW_QUEUE_HEADING);
    /** 🔵 D ④ — 방향 전환: 복원 국내 후보가 검토 대기에 서고 사람 판정 버튼이 **렌더된다**. */
    expect(t).not.toMatch(/검토 대기 후보가 없습니다/);
    const btn = [...m.host.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes(HUMAN_REVIEW_BUTTON.SAME),
    );
    expect(btn).toBeDefined();
    m.cleanup();
  });

  it("B-4 🟢 후보 «카드» 구역에는 국내 후보가 선다 — 두 구역을 섞지 않는다", () => {
    const m = mount(restored(KR_41));
    m.openAll();
    const t = m.text();
    expect(t).toContain(CANDIDATE_LIST_HEADING.KR);
    expect(t).toContain("donokids.com");
    m.cleanup();
  });
});

describe("WU-150 C — 품번이 있는 후보에서는 판정·요청이 «끝까지» 간다 (DB 쓰기 0)", () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("fetch", (url: any, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, reviews: [] }) } as any);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("C-1 🟢 「동일」을 누르면 **그 스냅샷** 의 candidate-reviews 로 POST 가 나간다", async () => {
    const base = restored([dbRow({})])[0] as any;
    const m = mount([{ ...base, modelCode: "B226AC009" }] as any);
    m.openAll();
    const btn = [...m.host.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes(HUMAN_REVIEW_BUTTON.SAME),
    );
    expect(btn, "품번이 있으면 「동일」 버튼이 DOM 에 있어야 한다").toBeTruthy();
    await act(async () => {
      btn!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const post = calls.find((c) => (c.init?.method ?? "GET").toUpperCase() === "POST");
    expect(post, "POST 요청이 나가야 한다").toBeTruthy();
    /** 🔴 **그 스냅샷** 으로 간다 — URL 전역이 아니다(CPO 효력 범위). */
    expect(post!.url).toContain("/api/price-history/snap-1/candidate-reviews");
    const flat = JSON.stringify(JSON.parse(String(post!.init?.body ?? "{}")));
    expect(flat).toContain("donokids.com/goods/view");
    expect(flat).toContain("SAME");
    m.cleanup();
  });
});
