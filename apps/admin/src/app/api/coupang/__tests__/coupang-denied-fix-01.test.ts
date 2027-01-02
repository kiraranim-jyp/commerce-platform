import { describe, expect, it } from "vitest";
import {
  applyCoupangEdits,
  coupangUpdateGate,
  DEFAULT_KC_EXEMPTION_TEXT,
  detectCoupangUpdateLoss,
  type CoupangRegisteredProduct,
} from "@commerce/listing";
import { planCoupangComplianceFix } from "../_lib/compliance-fix-plan";

/**
 * 🔵 COUPANG-DENIED-FIX-01 — 운영 실측: 쿠팡 16522023188(성인 남성 폴로)이 등록 직후
 * 「검색태그는 20자 이하로 입력해주세요.」로 승인반려(DENIED) · KC 고시에 「어린이제품」 문구.
 */
const TAGS = [
  "Sergio Tacchini",
  "남성 셔츠",
  "Sergio Tacchini 셔츠",
  "Sergio Tacchini 남성 셔츠",
  "폴리에스터 셔츠",
];
const NOTICES = [
  { noticeCategoryName: "기타 재화", noticeCategoryDetailName: "품명 및 모델명", content: "Polo" },
  {
    noticeCategoryName: "기타 재화",
    noticeCategoryDetailName: "인증/허가 사항",
    content: "KC인증 어린이제품 공급자적합성확인",
  },
  { noticeCategoryName: "기타 재화", noticeCategoryDetailName: "제조국(원산지)", content: "상세페이지 참조" },
];
const item = (id: number) => ({
  sellerProductItemId: id,
  vendorItemId: id + 1000,
  itemName: `Polo - ${id}`,
  salePrice: 107000,
  maximumBuyCount: 10,
  searchTags: [...TAGS],
  notices: NOTICES.map((n) => ({ ...n })),
  images: [{ imageOrder: 0 }],
  certifications: [],
});
const baseline = (status: string): CoupangRegisteredProduct => ({
  sellerProductId: 16522023188,
  status,
  sellerProductName: "Polo",
  items: [item(1), item(2), item(3)],
});

describe("① 상태 게이트 — 반려는 열고 승인은 막는다", () => {
  it.each([
    ["SAVED", true],
    ["DENIED", true],
    ["APPROVED", false],
    ["APPROVING", false],
  ])("%s → allowed=%s", (status, allowed) => {
    expect(coupangUpdateGate(baseline(status)).allowed).toBe(allowed);
  });
});

describe("② 계획 — 바꾸는 것은 둘뿐이다", () => {
  it("성인 상품: 21자 태그 하나 빼고 KC 문구를 면제 문구로 · 옵션 셋 전부", () => {
    const { edits, changes } = planCoupangComplianceFix(baseline("DENIED").items as never, "adult");
    expect(changes.filter((c) => c.field === "searchTags").map((c) => c.before)).toEqual([
      "Sergio Tacchini 남성 셔츠",
      "Sergio Tacchini 남성 셔츠",
      "Sergio Tacchini 남성 셔츠",
    ]);
    expect(changes.filter((c) => c.field === "notice")).toHaveLength(3);
    expect(edits.items?.["1"]?.searchTags).toEqual([
      "Sergio Tacchini",
      "남성 셔츠",
      "Sergio Tacchini 셔츠",
      "폴리에스터 셔츠",
    ]);
    expect(edits.items?.["1"]?.notices).toEqual({ "인증/허가 사항": DEFAULT_KC_EXEMPTION_TEXT });
  });

  it("아동/미상 상품은 KC 문구를 건드리지 않는다 — 태그만", () => {
    for (const age of ["kids", "unknown", undefined]) {
      const { changes } = planCoupangComplianceFix(baseline("DENIED").items as never, age);
      expect(changes.some((c) => c.field === "notice")).toBe(false);
    }
  });

  it("바로잡을 것이 없으면 edits 가 비어 있다", () => {
    const clean = baseline("SAVED").items!.map((i) => ({
      ...(i as object),
      searchTags: ["Sergio Tacchini"],
      notices: [NOTICES[0]],
    }));
    const { edits, changes } = planCoupangComplianceFix(clean as never, "adult");
    expect(changes).toEqual([]);
    expect(edits).toEqual({});
  });
});

describe("③ overlay + 손실 검사", () => {
  const base = baseline("DENIED");
  const { edits } = planCoupangComplianceFix(base.items as never, "adult");
  const outgoing = applyCoupangEdits(base, edits);

  it("고시는 칸 수 그대로 · 그 칸 내용만 바뀐다 · 나머지 칸은 같다", () => {
    const out = (outgoing.items as { notices: { noticeCategoryDetailName: string; content: string }[] }[])[0].notices;
    expect(out).toHaveLength(NOTICES.length);
    expect(out.find((n) => n.noticeCategoryDetailName === "인증/허가 사항")!.content).toBe(
      DEFAULT_KC_EXEMPTION_TEXT,
    );
    expect(out.find((n) => n.noticeCategoryDetailName === "제조국(원산지)")!.content).toBe("상세페이지 참조");
  });

  it("20자 넘는 태그가 빠지는 것은 «손실» 이 아니다", () => {
    expect(detectCoupangUpdateLoss(base, outgoing)).toEqual([]);
  });

  it("🔴 정상 태그가 빠지면 여전히 막는다", () => {
    const bad = applyCoupangEdits(base, { items: { "1": { searchTags: ["Sergio Tacchini"] } } });
    expect(detectCoupangUpdateLoss(base, bad).map((r) => r.field)).toContain("items[1].searchTags");
  });

  it("🔴 baseline 에 없는 고시 칸은 추가하지 않는다", () => {
    const o = applyCoupangEdits(base, { items: { "1": { notices: { "없는 칸": "x" } } } });
    expect((o.items as { notices: unknown[] }[])[0].notices).toHaveLength(NOTICES.length);
  });
});
