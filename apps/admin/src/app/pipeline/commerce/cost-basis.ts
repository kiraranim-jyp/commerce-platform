/**
 * 🔵 MI-COST-BASIS-PARITY-01(CPO 2026-12-26) — **화면의 원가 기준은 하나다.**
 *
 * 왜 필요한가(Production 실측 · snapshot 1b480412):
 *   상단 「상품 판단 요약」의 권장가는 서버 최신 원본가(GBP 22.2 · 도착원가 ₩49,854)로 ₩64,000 을 냈는데,
 *   같은 화면의 「가격 계산 기준」 패널은 스냅샷에 저장된 옛 가격(GBP 37 · ₩75,091)으로 ₩96,000 을 냈다.
 *   권장가(MI-CODE-02)만 서버 원가를 읽고, 상세 계산과 예상 이익은 스냅샷을 읽었기 때문이다.
 *
 * 🟢 이 함수가 **세 자리(권장가 · 상세 계산 · 예상 이익) 모두의 입력 owner** 다 — 규칙 사본을 두지 않는다.
 * 🔴 계산식·수수료·목표마진·배송비 정책은 바꾸지 않는다. 바뀌는 것은 «어느 원본가를 입력으로 쓰는가» 하나다.
 *
 * 우선순위(MI-CODE-01/02 와 같은 순서):
 *   ⓪ 🔵 MI-COST-BASIS-LOADING-01 — 서버 결과를 «아직 받지 못했으면» → LOADING
 *      🔴 그 몇 초 동안 스냅샷 옛 가격으로 숫자를 그리면 셀러가 틀린 권장가를 먼저 본다(Production 실측 ₩96,000 → ₩64,000)
 *   ① 서버가 원가를 확정하지 못했으면(품절 · 미검증 · 30일 초과 · 누락) → UNRESOLVED
 *      🔴 스냅샷 가격으로 되돌아가지 않는다(과거 가격을 현재 원가처럼 쓰지 않는다)
 *   ② 서버 실측 관측 원가(환율 포함)가 있으면 → SERVER
 *   ③ 서버가 «관측 없음» 일 때만 → SNAPSHOT(기존 동작)
 */
export interface ServerCostInput {
  amount: number;
  currency: string;
  exchangeRate: number | null;
  observedAt: string | null;
  shippingKrw: number | null;
}

export type CostUnresolvedReason =
  | "SOURCE_PRICE_NOT_VERIFIED"
  | "SOURCE_SOLD_OUT"
  | "SOURCE_PRICE_STALE"
  | "SOURCE_PRICE_MISSING";

export type DisplayCostBasis =
  | { kind: "UNRESOLVED"; reason: CostUnresolvedReason }
  | {
      kind: "SERVER";
      amount: number;
      currency: string;
      exchangeRate: number;
      /** 서버 계산과 같은 환율표 — `{ KRW: 1, [currency]: exchangeRate }`. */
      rates: Record<string, number>;
      observedAt: string | null;
      /** 서버 착지원가에 들어간 배송비. null 이면 서버도 모른다(화면 입력값을 쓴다). */
      shippingKrw: number | null;
    }
  | { kind: "SNAPSHOT" }
  /** 서버 원가 결과를 기다리는 중 — 숫자를 만들지 않는다(스냅샷으로 대신 채우지 않는다). */
  | { kind: "LOADING" };

export function resolveDisplayCostBasis(
  serverCostInput: ServerCostInput | null | undefined,
  costUnresolvedReason: CostUnresolvedReason | null | undefined,
  opts?: { loading?: boolean },
): DisplayCostBasis {
  if (opts?.loading) return { kind: "LOADING" };
  if (costUnresolvedReason != null) return { kind: "UNRESOLVED", reason: costUnresolvedReason };
  if (serverCostInput != null && serverCostInput.exchangeRate != null && serverCostInput.amount > 0 && serverCostInput.currency) {
    const currency = serverCostInput.currency.toUpperCase();
    return {
      kind: "SERVER",
      amount: serverCostInput.amount,
      currency,
      exchangeRate: serverCostInput.exchangeRate,
      rates: { KRW: 1, [currency]: serverCostInput.exchangeRate },
      observedAt: serverCostInput.observedAt,
      shippingKrw: serverCostInput.shippingKrw,
    };
  }
  return { kind: "SNAPSHOT" };
}

/** 로딩 중 문장 — 세 자리(권장가 카드 · 상세 계산 · 확정 카드)가 같은 말을 한다. */
export const COST_BASIS_LOADING_TEXT = "최신 원가를 확인하고 있습니다 — 확인이 끝나면 원가·권장 판매가격·예상 이익을 표시합니다";

/**
 * 서버 결과를 기다리는 중인가. 패널은 스냅샷이 저장된 뒤에만 마운트되므로(snapshotId) 스냅샷이 없으면
 * 서버 결과가 «올 수 없다» — 그때는 로딩이 아니다(기존 스냅샷 기준 그대로).
 */
export function isCostBasisLoading(snapshotId: string | null | undefined, investigation: "INVESTIGATING" | "READY" | "FAILED" | null | undefined): boolean {
  return Boolean(snapshotId) && (investigation == null || investigation === "INVESTIGATING");
}

/** 서버가 원가를 확정하지 못한 이유 — 셀러 문장. 내부 토큰을 노출하지 않는다. */
export const COST_UNRESOLVED_TEXT: Record<CostUnresolvedReason, string> = {
  SOURCE_SOLD_OUT: "최신 원본 확인 결과 품절이라 현재 원가를 확정하지 않았습니다",
  SOURCE_PRICE_STALE: "원본 가격 확인이 30일을 넘어 현재 원가를 확정하지 않았습니다",
  SOURCE_PRICE_NOT_VERIFIED: "원본 가격을 검증하지 못해 현재 원가를 확정하지 않았습니다",
  SOURCE_PRICE_MISSING: "원본 가격을 확인하지 못해 현재 원가를 확정하지 않았습니다",
};
