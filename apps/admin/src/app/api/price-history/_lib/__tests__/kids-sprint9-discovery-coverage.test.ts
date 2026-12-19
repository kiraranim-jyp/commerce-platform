import { describe, expect, it } from "vitest";
import { STEP4 } from "./kids-recorded-sourcing-data";

/**
 * 🔵 KIDS MI SPRINT 9 — 저장 기록(STEP4-EVIDENCE 70행)의 단계별 수집 범위 측정(테스트 전용 · 운영 코드 0).
 *   🔴 실시간 측정이 아니다. 기록에 칸이 없는 단계(재고 일부 · 공식 판매처 · 한국 배송)는 «미측정» 이다.
 */
const rows = STEP4.rows as (typeof STEP4.rows[number] & { factsStatus: string })[];
const ok = rows.filter((r) => r.factsStatus === "OK");
const collected = (f: string) => ok.filter((r) => r.fields?.[f]?.state?.startsWith("A")).length;

describe("SPRINT 9 단계별 범위(저장 기록)", () => {
  it("A 후보 70 → B 응답 받음 64(접근 실패 6) → C 상품 페이지 58(비상품 도착 6)", () => {
    expect(rows.length).toBe(70);
    const s: Record<string, number> = {};
    for (const r of rows) s[r.factsStatus] = (s[r.factsStatus] ?? 0) + 1;
    expect(s).toEqual({ OK: 58, UNREACHABLE: 6, REDIRECTED_AWAY: 6 });
    /** 🔴 SPRINT 10 정의 — B(fetch 응답)와 C(상품 페이지)를 합치지 않는다. */
    expect(rows.filter((r) => r.factsStatus !== "UNREACHABLE").length).toBe(64);
    expect(rows.filter((r) => r.factsStatus === "OK").length).toBe(58);
  });
  it("C~H 분모 58 — 브랜드 52 · 상품명 58 · 품번 27 · 가격 56 · 사이즈 46", () => {
    expect([collected("brand"), collected("title"), collected("modelCode"), collected("price"), collected("size")]).toEqual([52, 58, 27, 56, 46]);
  });
  it("I 재고 — 판정 기록 33행 중 확인 8(판매중 7 · 품절 1) · 미확인 25", () => {
    const id = rows.filter((r) => r.identity?.crossSellerVerdict);
    expect(id.length).toBe(33);
    expect(id.filter((r) => r.identity!.soldOut === false).length).toBe(7);
    expect(id.filter((r) => r.identity!.soldOut === true).length).toBe(1);
    expect(id.filter((r) => r.identity!.soldOut == null).length).toBe(25);
  });
  it("J 공식 판매처 · K 한국 배송 — 기록에 담는 칸이 없다(미측정 · 0 아님)", () => {
    const s = JSON.stringify(STEP4);
    for (const k of ["shipping", "delivery", "배송", "official", "authorized", "stockist"]) expect(s.toLowerCase().includes(k)).toBe(false);
  });
  it("판정 기록 33행의 출처는 전부 REVIEWED_SAME — AI Search 산출 기록이 아니다", () => {
    const id = rows.filter((r) => r.identity?.crossSellerVerdict);
    expect(new Set(id.map((r) => (r.identity as { source?: string }).source))).toEqual(new Set(["REVIEWED_SAME"]));
  });
  it("해외 도메인 가격이 KRW 로 기록된 행 11 — 한국 방문자 표시가로 실구매 통화 확정 불가(AMBIGUOUS)", () => {
    const krSite = /\.kr$|kream|luxboy|donokids|kids21|wconcept|trenbe/;
    const n = ok.filter((r) => /KRW/.test(String(r.fields?.price?.collected ?? "")) && !krSite.test(r.domain)).length;
    expect(n).toBe(11);
  });
});
