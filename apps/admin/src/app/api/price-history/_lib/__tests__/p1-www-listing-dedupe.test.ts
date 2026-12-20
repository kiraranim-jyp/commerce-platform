/**
 * 🔵 E-1·E-3 후속 — 같은 판매처가 `www.` 유무만 다른 URL 로 공식 후보에 두 번 섰다(운영 상품 1 화면).
 */
import { describe, expect, it } from "vitest";
import { sameListingKey } from "../overseas-sourcing-cost";

describe("www 유무 같은 리스팅", () => {
  it("W-1 🟢 www 유무 · 끝 슬래시 · 비식별 쿼리는 같은 리스팅이다", () => {
    const a = sameListingKey("https://junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses");
    expect(sameListingKey("https://www.junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses/")).toBe(a);
    expect(sameListingKey("https://www.junioredition.com/products/hug-hairy-monster-t-shirt-by-bobo-choses?_pos=1&_psq=x&_ss=e")).toBe(a);
  });
  it("W-2 🔴 로케일 경로·다른 상품·다른 호스트는 다른 리스팅이다", () => {
    const a = sameListingKey("https://junioredition.com/products/hug");
    expect(sameListingKey("https://junioredition.com/en-kr/products/hug")).not.toBe(a);
    expect(sameListingKey("https://junioredition.com/products/hug-2")).not.toBe(a);
    expect(sameListingKey("https://shop.junioredition.com/products/hug")).not.toBe(a);
  });
  it("W-3 🔴 파싱 불가 URL 은 원문 그대로다", () => {
    expect(sameListingKey("not a url")).toBe("not a url");
  });
});
