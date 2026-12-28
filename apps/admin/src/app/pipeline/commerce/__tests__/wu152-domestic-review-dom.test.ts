/** @vitest-environment jsdom */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-152 — **「국내 검토 대기가 빈다」를 «실제 저장분 제목» 으로 다시 잰다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **WU-150 의 DOM 결론을 정정하는 하니스다.** 그 파일(`wu150-domestic-review-dom`)은
 *    행의 «모양» 을 운영 Q15~Q17 에서 가져왔지만 **제목 문자열을 내가 지어냈다**
 *    (「보보쇼즈 허그 헤어리 몬스터 티셔츠」 — 영문 식별어도 품번도 없다).
 *    🔴 그런데 자격 게이트가 읽는 것이 **바로 그 제목** 이다 ⟹ 그 FAIL 은 **fixture 산출** 이다.
 * 🟢 여기서는 운영 `candidate_reviews` **실제 덤프의 제목** 을 그대로 쓴다
 *    (`fixtures/mmse01-baseline.json` · 읽기 전용 · 가공 0).
 *
 * 🔴 운영 코드 변경 0 · DB 0 · 네트워크 0 · 파일 쓰기 0.
 */
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MarketPriceComparison } from "../MarketPriceComparison";
import { REVIEW_QUEUE_EMPTY, REVIEW_QUEUE_HEADING, selectReviewQueue } from "../mi-same-candidates";
import { HUMAN_REVIEW_BUTTON } from "../GeminiTransientCandidates";
import type { GeminiTransientRow } from "../GeminiTransientCandidates";
import { toSavedCandidateRows } from "../../../api/price-history/_lib/saved-candidate-rows";
import type { CandidateReviewRow } from "../../../api/price-history/_lib/candidate-review";
import { buildProductIdentityDna } from "@commerce/shared/src/product-identity-dna";

const FIXTURE = path.join(
  process.cwd(),
  "src/app/api/price-history/_lib/__tests__/fixtures/mmse01-baseline.json",
);

const toReviewRow = (r: Record<string, unknown>): CandidateReviewRow =>
  ({
    candidateUrl: r.candidate_url,
    candidateDomain: r.candidate_domain ?? null,
    candidateTitle: r.candidate_title ?? null,
    imageUrl: r.image_url ?? null,
    priceAmount: r.price_amount == null ? null : Number(r.price_amount),
    priceCurrency: r.price_currency ?? null,
    market: r.market ?? null,
    systemVerdict: r.system_verdict ?? null,
    matchTruth: r.match_truth ?? null,
    priceTier: r.price_tier ?? null,
    blockers: r.blockers ?? [],
    priceStatus: r.price_status ?? null,
    soldOut: r.sold_out ?? null,
    matchReasons: r.match_reasons ?? [],
    humanVerdict: r.human_verdict ?? null,
    humanNote: null,
    source: r.source,
    firstSeenAt: r.last_seen_at,
    lastSeenAt: r.last_seen_at,
    reviewedAt: null,
  }) as unknown as CandidateReviewRow;

/** 🟢 React act 환경 선언 — 경고 없이 동기 flush 를 보장한다(측정 축 불변). */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(rows: GeminiTransientRow[], origin: unknown, snapshotId: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      createElement(MarketPriceComparison as never, {
        rows,
        snapshotId,
        originIdentity: origin,
      } as never),
    );
  });
  act(() => {
    host.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
  });
  return {
    text: () => host.textContent ?? "",
    cleanup: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

/** 🟢 KR 행을 가진 스냅샷 하나를 **덤프에서 고른다** — 행을 손으로 만들지 않는다. */
function pickDomesticSnapshot() {
  const j = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as {
    rows: Array<Record<string, unknown>>;
    bySnapshot: Array<Record<string, unknown>>;
  };
  const bySnap = new Map(j.bySnapshot.map((s) => [s.snapshot_id as string, s]));
  const grouped = new Map<string, Array<Record<string, unknown>>>();
  for (const r of j.rows) {
    const k = r.snapshot_id as string;
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k)!.push(r);
  }
  for (const [sid, rows] of grouped) {
    const s = bySnap.get(sid);
    if (!s || !rows.some((r) => r.market === "KR")) continue;
    const d = buildProductIdentityDna({
      title: { value: (s.origin_title as string) ?? "" },
      brand: { value: (s.origin_brand as string) ?? "" },
      color: { value: "" },
      description: { value: (s.origin_desc as string) ?? "" },
      sku: { value: (s.origin_sku as string) ?? "" },
      images: [],
      sourceUrl: (s.source_url as string) ?? "",
    } as never);
    const origin = {
      brand: d.brand?.value ?? null,
      modelCode: d.brandModelCode ?? null,
      title: d.title ?? null,
      description: null,
    };
    const restored = toSavedCandidateRows(rows.map(toReviewRow)) as unknown as GeminiTransientRow[];
    if (selectReviewQueue(restored, "KR", origin).length > 0) {
      return { sid, restored, origin, krTitles: rows.filter((r) => r.market === "KR").map((r) => r.candidate_title as string) };
    }
  }
  throw new Error("KR 검토 대기가 있는 스냅샷을 찾지 못했다");
}

describe("WU-152 국내 검토 대기 — 실제 저장분 제목", () => {
  it("D-1 🔴 「검토 대기 후보가 없습니다」가 **뜨지 않는다** · 판정 버튼이 **선다**", () => {
    const { sid, restored, origin, krTitles } = pickDomesticSnapshot();
    /** 🟢 실제 제목은 영문 상품명 + 「#226AC009」 꼴을 들고 있다. */
    expect(krTitles.some((t) => t.includes("Hug Hairy Monster"))).toBe(true);
    const m = mount(restored, origin, sid);
    try {
      const txt = m.text();
      expect(txt).toContain(REVIEW_QUEUE_HEADING);
      /** 🔴🔴 WU-150 에서 이 자리에 떴던 문장이다 — 실제 제목에서는 뜨지 않는다. */
      expect(txt).not.toContain(REVIEW_QUEUE_EMPTY);
      /** 🟢 사람 판정 버튼이 실제로 렌더된다. */
      expect(txt).toContain(HUMAN_REVIEW_BUTTON.SAME);
      expect(txt).toContain(HUMAN_REVIEW_BUTTON.DIFFERENT);
    } finally {
      m.cleanup();
    }
  });

  it("D-2 🔵 «품번 없는 한글 제목»(브랜드 별칭 + 상품 유형)도 이제 검토 대기에 선다(CPO 2026-12-28 ①)", () => {
    const { sid, origin } = pickDomesticSnapshot();
    const invented = toSavedCandidateRows([
      toReviewRow({
        candidate_url: "https://donokids.com/goods/view?no=1",
        candidate_domain: "donokids.com",
        /** 🔴 WU-150 이 쓴 그 문자열 — 영문 식별어도 품번도 없다. */
        candidate_title: "보보쇼즈 허그 헤어리 몬스터 티셔츠",
        market: "KR",
        price_amount: 88000,
        price_currency: "KRW",
        price_status: "VERIFIED_CURRENT",
        system_verdict: "PRESUMED_SAME",
        match_truth: "TEXT_CONFIRMED",
        price_tier: "COMPARISON",
        blockers: ["BRAND_UNCONFIRMED"],
        match_reasons: ["핵심 상품명 일부 일치"],
        source: "DOMESTIC_LISTING",
        last_seen_at: "2026-12-01T00:00:00.000Z",
      }),
    ]) as unknown as GeminiTransientRow[];
    /**
     * 🔵 방향 전환 — 전에는 0 이었다(자격 술어가 한글 음역을 영문 원상품과 잇지 못했다).
     *    CPO 2026-12-28 ① 「한글 제목이라는 이유로 후보를 제거하지 않는다」 ⟹ 검토 대기에 선다(동일상품 인정 아님).
     */
    expect(selectReviewQueue(invented, "KR", origin).length).toBe(1);
    const m = mount(invented, origin, sid);
    try {
      expect(m.text()).not.toContain(REVIEW_QUEUE_EMPTY);
    } finally {
      m.cleanup();
    }
  });
});
