/**
 * URL-RESTORE-01(CPO 승인 2026-12-23) — 소문자로 저장된 고도몰 `goodsNo` 주소를 «열 때만» 되돌린다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { restoreStoredCandidateUrl } from "../restore-stored-url";
import { reviewKey } from "../../app/api/price-history/_lib/candidate-review";

/** 🟢 운영 DB 에 실제로 저장된 값 그대로(소문자). */
const STORED = {
  mushMonster: "https://www.beaumonde.co.kr/goods/goods_view.php?goodsno=1000014013",
  hugHairy: "https://www.beaumonde.co.kr/goods/goods_view.php?goodsno=1000014022",
  jasmina: "https://www.beaumonde.co.kr/goods/goods_view.php?goodsno=1000014062",
};

describe("URL-RESTORE-01 — 복원 함수", () => {
  it("R-1 실측 3개 URL 이 `goodsNo` 로 열린다", () => {
    for (const s of Object.values(STORED)) {
      expect(restoreStoredCandidateUrl(s)).toBe(s.replace("goodsno=", "goodsNo="));
    }
  });

  it("R-2 🔴 저장 키 불변 — 복원값과 저장값은 같은 기록을 가리킨다", () => {
    for (const s of Object.values(STORED)) {
      expect(reviewKey(restoreStoredCandidateUrl(s))).toBe(reviewKey(s));
      expect(reviewKey(s)).toBe(s);
    }
  });

  it("R-3 🔴 다른 판매처 주소는 한 글자도 바꾸지 않는다", () => {
    const untouched = [
      "https://www.donokids.com/shop/shopdetail.html?branduid=3362797&type=x&current_category=058",
      "https://www.vividvia.com/amp/product/detail.html?product_no=496",
      "https://junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses",
      "https://m.luxboy.com/product/a14338197cb8698cd92c86431cce8d05",
      "https://biskuit.kr/product/%eb%b3%b4%eb%b3%b4/8891/category/367/display/1/",
      /** 경로가 고도몰 형식이 아니면 같은 이름의 파라미터라도 건드리지 않는다. */
      "https://example.com/search?goodsno=1000014013",
    ];
    for (const u of untouched) expect(restoreStoredCandidateUrl(u)).toBe(u);
  });

  it("R-4 🔴 중복 변환 없음 — 이미 정상인 주소와 두 번 적용한 결과가 같다", () => {
    const ok = "https://www.beaumonde.co.kr/goods/goods_view.php?goodsNo=1000014013";
    expect(restoreStoredCandidateUrl(ok)).toBe(ok);
    const once = restoreStoredCandidateUrl(STORED.jasmina);
    expect(restoreStoredCandidateUrl(once)).toBe(once);
  });

  it("R-5 다른 파라미터 뒤에 와도 그 파라미터만 되돌린다", () => {
    expect(restoreStoredCandidateUrl("https://shop.example.kr/goods/goods_view.php?mtn=1&goodsno=7")).toBe(
      "https://shop.example.kr/goods/goods_view.php?mtn=1&goodsNo=7",
    );
  });
});

/* ── 두 진입 경로 ─────────────────────────────────────────────────────────── */

const rows = [
  { candidate_url: STORED.mushMonster, human_verdict: "SAME", workspace_id: "w", last_seen_at: "2026-12-01" },
  { candidate_url: "https://www.donokids.com/shop/shopdetail.html?branduid=3362797&type=x&current_category=058", human_verdict: "SAME", workspace_id: "w", last_seen_at: "2026-12-01" },
  { candidate_url: STORED.hugHairy, human_verdict: "DIFFERENT", workspace_id: "w", last_seen_at: "2026-12-01" },
];
vi.mock("@/lib/supabase-admin", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "select", "or", "eq", "in"]) chain[m] = () => chain;
  chain.order = async () => ({ data: rows, error: null });
  return { getSupabaseAdmin: () => chain };
});

describe("URL-RESTORE-01 — 진입 경로", () => {
  afterEach(() => vi.clearAllMocks());

  it("P-1 사람 SAME 자동 재분석 — 다시 여는 URL 이 복원돼 나간다 · SAME 만 · 판정 값은 돌려주지 않는다", async () => {
    const { listReviewedSameUrls } = await import("../../app/api/price-history/_lib/candidate-review");
    const urls = await listReviewedSameUrls({ snapshotId: "s", originCode: null, workspaceId: "w", limit: 10 });
    expect(urls).toEqual([
      "https://www.beaumonde.co.kr/goods/goods_view.php?goodsNo=1000014013",
      "https://www.donokids.com/shop/shopdetail.html?branduid=3362797&type=x&current_category=058",
    ]);
    /** 🔴 URL 문자열뿐 — 사람 판단이 판정으로 실려 나가지 않는다(복원이 SAME 을 만들 길이 없다). */
    expect(urls.every((u) => typeof u === "string")).toBe(true);
  });

  it("P-2 이전 후보(📚) 링크 — href 만 복원되고 화면 키·저장값은 그대로", async () => {
    const { ReviewHistorySection } = await import("../../app/pipeline/commerce/GeminiTransientCandidates");
    const html = renderToStaticMarkup(
      createElement(ReviewHistorySection, {
        rows: [
          {
            candidateUrl: STORED.mushMonster,
            candidateDomain: "beaumonde.co.kr",
            candidateTitle: "Mush Monster",
            priceAmount: null,
            priceCurrency: null,
            market: "KR",
            systemVerdict: null,
            matchTruth: null,
            humanVerdict: "SAME",
            source: "SELLER_URL",
          } as never,
        ],
      }),
    );
    expect(html).toContain('href="https://www.beaumonde.co.kr/goods/goods_view.php?goodsNo=1000014013"');
    expect(html).not.toContain(`href="${STORED.mushMonster}"`);
  });

  it("P-4 재진입 저장 후보 카드 — 셀러가 여는 주소가 복원된다 · 키는 같다", async () => {
    const { toSavedCandidateRows } = await import("../../app/api/price-history/_lib/saved-candidate-rows");
    const [row] = toSavedCandidateRows([
      { candidateUrl: STORED.mushMonster, candidateDomain: "beaumonde.co.kr", source: "SELLER_URL", humanVerdict: "SAME" } as never,
    ]);
    expect(row.discoveredUrl).toBe("https://www.beaumonde.co.kr/goods/goods_view.php?goodsNo=1000014013");
    expect(reviewKey(row.discoveredUrl)).toBe(STORED.mushMonster);
  });

  it("P-3 🔴 범위 잠금 — 복원은 «여는» 두 자리에만 있고 저장 경로엔 없다", () => {
    const root = join(__dirname, "..", "..");
    const review = readFileSync(join(root, "app/api/price-history/_lib/candidate-review.ts"), "utf8");
    expect(review.match(/restoreStoredCandidateUrl\(/g)).toHaveLength(1);
    expect(review).toContain("urls.push(restoreStoredCandidateUrl(r.candidateUrl));");
    /** 저장 키 정의는 그대로다. */
    expect(review).toContain("return canonicalizeProductUrl(rawUrl).toLowerCase();");
  });
});
