/**
 * 🔴🔴 TRUST-01F STEP 6 — 서버가 정하는 가격 계산 입력(환율 · 반올림 단위)의 단일 owner.
 *
 * 롯데ON 미리보기(payload-preview) · 등록(register) · 가격 확정 API 가 «같은 함수» 를 쓴다 ⟹
 * 미리보기와 실제 등록이 서로 다른 환율·반올림으로 계산될 길이 없다.
 *
 * 🔴 클라이언트가 보낸 `liveRates` · `roundingUnit` 은 읽지 않는다.
 * 🔴 fail-closed:
 *   - 환율: `fetchLiveExchangeRates()` 가 실시간(frankfurter) 또는 마지막 정상 환율(last_known)을 못 주고
 *     «비상 고정표»(source: "fallback")를 주면 — 롯데ON(기본값)은 임의 환율이므로 막는다.
 *     🟡 CPO ③(2026-12-15 조건부 유지): 스마트스토어·쿠팡 쪽 가격 확정은 기존 서버 비상 고정표를 허용하되
 *        `allowEmergencyFallback: true` 로 «명시» 해야 하고, 결과에 `emergency: true` 가 실려 기록·화면에 남는다.
 *     출처를 알 수 없거나 조회가 던지면 어느 경우든 막는다.
 *   - 반올림 단위: 판매자 프로필이 없거나, 단위가 양의 정수가 아니면 막는다. 기본값으로 조용히 바꾸지 않는다.
 *     (프로필 행의 컬럼이 비었을 때의 10 은 프로필 계층 `toProfile` 이 이미 정한 기존 정책이고 그대로 따른다.)
 */
import { fetchLiveExchangeRates } from "@/lib/exchange-rates";
import { getDefaultSellerProfile } from "@/app/api/coupang/_lib/seller-profile";

export type ServerPricingContext =
  | {
      ok: true;
      rates: Record<string, number>;
      rateSource: "frankfurter" | "last_known" | "fallback";
      /** 서버 비상 고정표를 썼는가(CPO ③ — 기록·표시 대상) */
      emergency: boolean;
      rateFetchedAt: string | null;
      rateDate: string | null;
      roundingUnit: number;
    }
  | { ok: false; code: "EXCHANGE_RATE_UNAVAILABLE" | "SELLER_PROFILE_UNAVAILABLE"; message: string };

export const SERVER_PRICING_MESSAGES = {
  EXCHANGE_RATE_UNAVAILABLE: "환율을 확인하지 못해 판매가격을 계산하지 않았습니다. 잠시 후 다시 시도해 주세요.",
  SELLER_PROFILE_UNAVAILABLE: "판매자 프로필의 가격 반올림 단위를 확인하지 못해 판매가격을 계산하지 않았습니다. 설정 > 판매자 프로필을 확인해 주세요.",
} as const;

export function isValidRoundingUnit(unit: unknown): unit is number {
  return typeof unit === "number" && Number.isInteger(unit) && unit > 0;
}

export async function loadServerPricingContext(options: { allowEmergencyFallback?: boolean } = {}): Promise<ServerPricingContext> {
  let snapshot: Awaited<ReturnType<typeof fetchLiveExchangeRates>>;
  try {
    snapshot = await fetchLiveExchangeRates();
  } catch {
    return { ok: false, code: "EXCHANGE_RATE_UNAVAILABLE", message: SERVER_PRICING_MESSAGES.EXCHANGE_RATE_UNAVAILABLE };
  }
  const knownSource =
    snapshot?.source === "frankfurter" || snapshot?.source === "last_known" || (options.allowEmergencyFallback === true && snapshot?.source === "fallback");
  if (!snapshot || !knownSource || !snapshot.rates) {
    return { ok: false, code: "EXCHANGE_RATE_UNAVAILABLE", message: SERVER_PRICING_MESSAGES.EXCHANGE_RATE_UNAVAILABLE };
  }
  let profile: Awaited<ReturnType<typeof getDefaultSellerProfile>>;
  try {
    profile = await getDefaultSellerProfile();
  } catch {
    profile = null;
  }
  if (!profile || !isValidRoundingUnit(profile.priceRoundingUnit)) {
    return { ok: false, code: "SELLER_PROFILE_UNAVAILABLE", message: SERVER_PRICING_MESSAGES.SELLER_PROFILE_UNAVAILABLE };
  }
  return {
    ok: true,
    rates: snapshot.rates,
    rateSource: snapshot.source,
    emergency: snapshot.source === "fallback",
    rateFetchedAt: snapshot.fetchedAt ?? null,
    rateDate: snapshot.rateDate ?? null,
    roundingUnit: profile.priceRoundingUnit,
  };
}
