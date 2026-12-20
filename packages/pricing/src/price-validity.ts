const CURRENCY_SYMBOLS: Record<string, string> = {
  "€": "EUR",
  "$": "USD",
  "£": "GBP",
};

/**
 * 🔴 CURRENCY-FALLBACK-FIX(CPO 승인 2026-12-20) — 문자열에서 통화를 «추정» 하는 규칙.
 *
 * 실측 오판(운영 함수 직접 호출) — `CA$84.00`·`A$ 120`·`$84.00 CAD` 가 전부 USD,
 * 덴마크 `734,96 kr.` 가 SEK 였다. 원인은 ① 기호를 통화 코드보다 먼저 봤고
 * ② `$` 가 지역 접두(CA·A·NZ…)를 무시했고 ③ `kr` 를 SEK 하나로 단정했다.
 *
 * 순서(앞이 이긴다):
 *   ① 문자열 안의 ISO 통화 코드(알려진 것만) — `$84.00 CAD` → CAD
 *   ② 지역 달러 접두 — `CA$`·`C$`→CAD · `A$`·`AU$`→AUD · `NZ$` · `HK$` · `S$`·`SG$`
 *   ③ 모호하지 않은 기호 — € · £ · 그 밖의 `$`(→USD · `US$`·`$US` 포함 · 기존 정상 USD 사례 보존)
 *   ④ 그 밖의 3글자 대문자 코드(기존 동작 유지)
 * 🔴 `kr`(SEK·DKK·NOK·ISK)·`¥`(JPY·CNY) 같은 모호한 기호는 **추정하지 않는다** —
 *    국가·상점 근거가 이 함수에는 없으므로 통화 없음(MISSING)이다.
 */
const KNOWN_CURRENCY_CODES = new Set([
  "USD", "EUR", "GBP", "CAD", "AUD", "NZD", "JPY", "KRW", "CNY", "HKD", "SGD", "TWD",
  "SEK", "DKK", "NOK", "ISK", "CHF", "PLN", "CZK", "HUF", "RON", "MXN", "BRL", "INR", "AED",
]);
const REGIONAL_DOLLAR_PREFIXES: Array<[RegExp, string]> = [
  [/\bCA?\$/, "CAD"],
  [/\bAU?\$/, "AUD"],
  [/\bNZ\$/, "NZD"],
  [/\bHK\$/, "HKD"],
  [/\bSG?\$/, "SGD"],
];

export function inferCurrencyFromText(text: string): string | undefined {
  for (const m of text.matchAll(/\b([A-Z]{3})\b/g)) {
    if (KNOWN_CURRENCY_CODES.has(m[1])) return m[1];
  }
  for (const [re, code] of REGIONAL_DOLLAR_PREFIXES) {
    if (re.test(text)) return code;
  }
  for (const [symbol, code] of Object.entries(CURRENCY_SYMBOLS)) {
    if (text.includes(symbol)) return code;
  }
  return /\b([A-Z]{3})\b/.exec(text)?.[1];
}

export type PriceValidity = "VALID" | "MISSING" | "INVALID" | "UNRESOLVED";

export interface ResolvedSourcePrice {
  validity: PriceValidity;
  amount: number | null;
  currency: string | null;
  /** validity가 INVALID일 때만 채운다 — 원본 텍스트는 있었지만 숫자를 뽑아내지
   * 못했거나 값이 0 이하인 경우, 그 원문을 그대로 보존해서 UI가 "이 텍스트를
   * 찾았지만 가격으로 인식하지 못했습니다"라고 보여줄 수 있게 한다(값을
   * 지어내지 않는다). */
  rawText?: string;
}

function roundAmount(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/** N-3.54 STEP3(CPO 지시: "29,00 €"→29 EUR가 정확해야 한다) — 유럽식 소수점
 * 콤마("29,00")를 천단위 구분자로 오인해 2900으로 파싱하던 버그를 고친다.
 * 콤마 뒤에 정확히 2자리 숫자로 끝나는 경우만 소수점으로 취급하고(그 앞의
 * 점은 천단위 구분자로 제거), 그 외(콤마 뒤 3자리 등 미국식 천단위
 * 구분자 — "1,234.56")는 기존처럼 콤마만 제거한다. */
function parseLocaleAwareNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (/^\d{1,3}(\.\d{3})*,\d{2}$/.test(trimmed)) {
    const n = Number(trimmed.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  const n = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

/**
 * N-3.54(CPO 지시: "원본 가격을 못 읽었으면 가격을 계산하지 말고, 계산했으면
 * 그 가격의 근거가 무엇인지 보여줘야 한다") — 원본 사이트에서 뽑아온 가격
 * 원시값(숫자/문자열/null)과 명시적 통화 코드를 받아 4단계로 분류한다:
 * VALID(정상) / MISSING(값 자체가 없음) / INVALID(값은 있었지만 숫자로 인식
 * 불가하거나 0 이하) / UNRESOLVED(값·통화는 정상이지만 환율을 못 구해 KRW
 * 환산이 불가능). packages/crawler(원본 파싱)와 canonical-product.ts
 * (CanonicalProduct 조립), PriceEditor.tsx(등록 게이트)가 전부 이 함수
 * 하나로만 판정한다 — "이 카테고리/사이트는 봐줘도 된다"는 예외를 이 함수
 * 안에 만들지 않는다.
 */
export function resolveSourcePrice(
  raw: number | string | null | undefined,
  explicitCurrency: string | null | undefined,
  fx: { rateAvailable: boolean } = { rateAvailable: true },
): ResolvedSourcePrice {
  if (raw == null) return { validity: "MISSING", amount: null, currency: null };

  let amount: number | undefined;
  let currency = explicitCurrency?.toUpperCase() || undefined;
  let rawText: string | undefined;

  if (typeof raw === "number") {
    amount = Number.isFinite(raw) ? roundAmount(raw) : undefined;
  } else {
    const trimmed = raw.trim();
    if (!trimmed) return { validity: "MISSING", amount: null, currency: null };
    rawText = trimmed;
    const numMatch = /[\d.,]+/.exec(trimmed);
    if (numMatch) {
      const parsed = parseLocaleAwareNumber(numMatch[0]);
      amount = parsed != null ? roundAmount(parsed) : undefined;
    }
    if (!currency) {
      currency = inferCurrencyFromText(trimmed);
    }
  }

  if (amount == null || !Number.isFinite(amount)) {
    return { validity: "INVALID", amount: null, currency: currency ?? null, rawText };
  }
  if (!currency) {
    return { validity: "MISSING", amount, currency: null, rawText };
  }
  if (amount <= 0) {
    return { validity: "INVALID", amount, currency, rawText };
  }
  if (!fx.rateAvailable) {
    return { validity: "UNRESOLVED", amount, currency, rawText };
  }
  return { validity: "VALID", amount, currency, rawText };
}
