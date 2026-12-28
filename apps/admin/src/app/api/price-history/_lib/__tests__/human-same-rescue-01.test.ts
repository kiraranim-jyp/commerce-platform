import { describe, expect, it } from "vitest";
import { judgeDomesticCandidate } from "../run-domestic-price-check";
import { reviewKey } from "../candidate-review";

/**
 * 🔵 HUMAN-SAME-RESCUE-01(CPO 2026-12-28 ③) — 사람이 SAME 으로 확정한 URL 을 약한 후보 게이트가 버리지 않는다.
 * 🔴 사람 판정이 없으면 기존과 같이 버린다(동작 불변).
 */
const URL = "https://www.foretforet.com/shop/shopdetail.html?branduid=1";
const weak = (url = URL) =>
  ({
    url,
    title: "SS26ET[미니로디니]ET 패치 럭비셔츠-MR26KSSWE0442RED",
    matchLevel: "low",
    confidence: 0.05,
    crossSellerVerdict: "UNKNOWN",
    crossSellerBlockers: ["NO_TITLE_OVERLAP"],
    crossSellerConflicts: [],
    matchReasons: ["모델명 유사도 0%", "브랜드 일치"],
  }) as never;
const base = {
  domain: "foretforet.com",
  sourceUrl: "https://www.minirodini.com/products/e-t-patch-rugby-shirt",
  foreignModelCode: null,
  foreignColor: null,
  fetchModelCode: async () => null,
};

describe("HUMAN-SAME-RESCUE-01", () => {
  it("사람 판정이 없으면 약한 후보는 기존처럼 버려진다", async () => {
    const j = await judgeDomesticCandidate({ ...base, candidates: [weak()] });
    expect(j.kind).toBe("DROPPED");
  });
  it("🟢 이 스냅샷의 사람 SAME URL 이면 버리지 않고 판정에 들어간다", async () => {
    const j = await judgeDomesticCandidate({ ...base, candidates: [weak()], verifiedSameUrlKeys: [reviewKey(URL)] });
    expect(j.kind).toBe("JUDGED");
  });
  it("🔴 다른 URL 의 사람 SAME 은 이 후보를 살리지 않는다(스냅샷·URL 한정)", async () => {
    const j = await judgeDomesticCandidate({
      ...base,
      candidates: [weak()],
      verifiedSameUrlKeys: [reviewKey("https://www.foretforet.com/shop/shopdetail.html?branduid=999")],
    });
    expect(j.kind).toBe("DROPPED");
  });
  it("🔴 사람 SAME URL 이 섞인 묶음이면 그 URL 만으로 평가한다(다른 약한 후보를 끌어올리지 않는다)", async () => {
    const other = "https://www.foretforet.com/shop/shopdetail.html?branduid=2";
    const j = await judgeDomesticCandidate({ ...base, candidates: [weak(other), weak()], verifiedSameUrlKeys: [reviewKey(URL)] });
    expect(j.kind).toBe("JUDGED");
    if (j.kind === "JUDGED") expect(j.best.url).toBe(URL);
  });
});
