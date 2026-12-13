/**
 * 🔵 MI-BRAND-ALIAS-LMKID(CPO 승인 2026-12-13) — **원상품 vendor 가 «라인명» 인 정확 사례** 만
 * 표준 브랜드로 옮긴다.
 *
 * 실측(2026-12-13):
 * ```
 * louisemisha.com(Louise Misha 공식몰) Shopify vendor = "LM KID GIRLS"
 *   → canonical brand "LM KID GIRLS" → 검색어 `"LM KID GIRLS" Jasmina Coat`
 *   → 국내 등록부 후보 0 (포레포레는 「자스미나 리버서블 코트」 ₩333,000 판매 중)
 * WU-134 복구 장치는 브랜드가 «거부» 됐을 때만 돈다 — "LM KID GIRLS" 는 정상 형식이라 통과했다
 * ```
 *
 * 🔴 규칙 — 일반화 금지(CPO):
 *   ① **host + vendor 원문 «둘 다» 정확 일치** 할 때만 발화한다(부분 일치·접두어 규칙 0)
 *   ② 원본 vendor 문자열은 `brandResolution.raw` 로 **보존** 한다(표준값만 바꾼다)
 *   ③ 매핑 근거(`basis`)를 기록한다
 *   🔴 아동 라인 넷만 등록했다(2차 승인) · LM WOMEN · LM LIFESTYLE · LM SERVICE 는 **넣지 않는다**(CPO)
 *   🔴 후보 페이지 브랜드 확인(D1 · `brandConfirmedForCodeNormalization`)과 **무관** 하다 —
 *      이 표는 «원상품» 쪽 표준 브랜드만 정한다
 */
export interface VendorLineBrandAlias {
  host: string;
  vendor: string;
  brand: string;
  basis: string;
}

export const VENDOR_LINE_BRAND_ALIASES: readonly VendorLineBrandAlias[] = [
  {
    host: "louisemisha.com",
    vendor: "LM KID GIRLS",
    brand: "Louise Misha",
    basis: "CPO 승인 2026-12-13 · 공식몰 Shopify vendor 가 라인명(Jasmina Coat 실측)",
  },
  {
    host: "louisemisha.com",
    vendor: "LM BABY GIRLS",
    brand: "Louise Misha",
    basis: "CPO 승인 2026-12-13(2차) · 공식몰 vendor 표본 250 중 아동 라인 실측",
  },
  {
    host: "louisemisha.com",
    vendor: "LM KID BOYS",
    brand: "Louise Misha",
    basis: "CPO 승인 2026-12-13(2차) · 공식몰 vendor 표본 250 중 아동 라인 실측",
  },
  {
    host: "louisemisha.com",
    vendor: "LM BABY BOYS",
    brand: "Louise Misha",
    basis: "CPO 승인 2026-12-13(2차) · 공식몰 vendor 표본 250 중 아동 라인 실측",
  },
];

export const VENDOR_LINE_ALIAS_RULE = "VENDOR_LINE_ALIAS";

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** 정확 일치면 표준 브랜드와 근거를, 아니면 null. 🔴 순수 함수 · 네트워크 0. */
export function resolveVendorLineBrandAlias(
  vendor: string | undefined,
  sourceUrl: string | undefined,
): VendorLineBrandAlias | null {
  const v = (vendor ?? "").trim().toUpperCase();
  const host = hostOf(sourceUrl);
  if (!v || !host) return null;
  return VENDOR_LINE_BRAND_ALIASES.find((a) => a.host === host && a.vendor.toUpperCase() === v) ?? null;
}
