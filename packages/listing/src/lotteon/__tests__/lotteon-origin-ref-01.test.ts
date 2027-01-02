import { describe, expect, it } from "vitest";
import { autoPickLotteOnOriginCode } from "../origin-code";

/**
 * 🔵 LOTTEON-ORIGIN-REF-01(CEO 2027-01-02) — 원산지를 일괄 「상세페이지 참조」로 두면 롯데ON 원산지도
 * 그 뜻의 코드(운영 실측 ETC「상품상세 참조」)로 잡힌다. 🔴 «더러운» 실제 목록 모양으로 잰다.
 */
const LIST = [
  { code: "KR", name: "대한민국" },
  { code: "ES", name: "스페인(에스파냐)" },
  { code: "ETC", name: "상품상세 참조" },
  { code: "ZZ", name: "기타" },
];

describe("상세페이지 참조 → 상품상세 참조", () => {
  it.each(["상세페이지 참조", "상품 상세페이지 참조", "상세페이지참조", "상품상세 참조"])("%s → ETC", (text) => {
    expect(autoPickLotteOnOriginCode(LIST, text)?.code).toBe("ETC");
  });
  it("🔴 나라 이름은 그대로 나라 코드다(기존 동작)", () => {
    expect(autoPickLotteOnOriginCode(LIST, "Spain")?.code).toBe("ES");
  });
  it("🔴 목록에 그 항목이 둘이면 고르지 않는다", () => {
    expect(autoPickLotteOnOriginCode([...LIST, { code: "ETC2", name: "상품상세 참조" }], "상세페이지 참조")).toBeNull();
  });
  it("「참조」가 아닌 문구는 잡지 않는다", () => {
    expect(autoPickLotteOnOriginCode(LIST, "상세페이지")).toBeNull();
  });
});
