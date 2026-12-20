/**
 * 🔵 P1 E-4 — 해외 가격 «단위 오류» 의 실제 원인은 통화 오표기다(2026-12-20).
 *
 * 운영 DB(OVERSEAS_AUTO · UNVERIFIED_SEARCH):
 *   kidbizkid marlo-louise CAD 26,400  ↔ 실제 suggest 응답 CAD 230.00  (비 114.8)
 *   petitemaisonkids katherine USD 34,500 ↔ 실제 USD 210.00          (비 164.3)
 * ⟹ 두 비율이 각각 CAD→JPY · USD→JPY 와 맞는다. Shopify Markets 가 방문 지역 통화로 준
 *    금액에 등록부 통화를 붙였다. 🟢 응답 헤더 `cart_currency` 가 그 응답의 통화를 말한다.
 * 🔴 네트워크 0.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { presentmentCurrencyFromHeaders } from "../shopify-suggest";

const h = (...cookies: string[]) => {
  const x = new Headers();
  for (const c of cookies) x.append("set-cookie", c);
  return x;
};

describe("E-4 Shopify suggest 표시 통화", () => {
  it("C-1 🟢 실측 모양 그대로 — cart_currency 가 통화다", () => {
    expect(
      presentmentCurrencyFromHeaders(
        h(
          "_shopify_essential=:Aa:; Max-Age=31536000; Path=/; HttpOnly; Secure",
          "cart_currency=CAD; path=/; expires=Sun, 03 Jan 2027 07:35:02 GMT; SameSite=Lax",
        ),
      ),
    ).toBe("CAD");
  });

  it("C-2 🔴 지역 통화가 오면 그 통화를 말한다(등록부 통화로 덮지 않는다)", () => {
    expect(presentmentCurrencyFromHeaders(h("cart_currency=JPY; path=/"))).toBe("JPY");
  });

  it("C-3 🔴 쿠키가 없으면 null — 통화를 추정하지 않는다", () => {
    expect(presentmentCurrencyFromHeaders(h("_shopify_y=abc; path=/"))).toBeNull();
    expect(presentmentCurrencyFromHeaders(new Headers())).toBeNull();
    expect(presentmentCurrencyFromHeaders(null)).toBeNull();
  });

  it("C-4 🔴 비슷한 이름의 다른 쿠키를 통화로 읽지 않는다", () => {
    expect(presentmentCurrencyFromHeaders(h("not_cart_currency=USD; path=/"))).toBeNull();
    expect(presentmentCurrencyFromHeaders(h("cart_currency=US; path=/"))).toBeNull();
  });

  it("C-5 🔴 목록 가격은 등록부 통화가 아니라 응답 통화로만 붙는다", () => {
    const src = readFileSync(join(__dirname, "..", "shopify-suggest.ts"), "utf8");
    expect(src).toContain("price: p.price && shownCurrency ? { amount: Number(p.price), currency: shownCurrency } : null");
    expect(src).not.toContain("price: p.price && currency ? { amount: Number(p.price), currency } : null");
  });
});
