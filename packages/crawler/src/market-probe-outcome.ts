/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **S1 — Shopify probe 가 «왜» null 인지 적는다. 관측성 작업이다.**
 *        (CPO 작업지시 2026-12-10 · 격리 구현 · DB 변경 0 · 추가 HTTP 0)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 파일은 URL 우회·복구 장치가 아니다.** 실패한 요청을 다른 URL 로 바꿔
 *    다시 부르지 않고, 로케일을 떼거나 붙이지 않고, 후보 URL 을 원본으로 바꾸지
 *    않는다. **사유를 구분해서 기록하는 것** 이 전부다.
 *
 * ── 왜 필요한가 (DB 전수 실측 2026-12-10) ──────────────────────────────────
 * `probe === null` 이면 관측 행에 **세 칸이 동시에 NULL** 로 남는다
 * (`market_code` · `market_country` · `source_product_url`). 서로 다른 사유가
 * **구별 불가능한 한 모양** 으로 수렴해서, 실제 2건(louisemisha.com)의 원인을
 * 「HTTP 오류인지 · 리다이렉트인지 · 가격이 없었는지」 **영구히 가를 수 없다.**
 *
 * ── 🔴 역할(ORIGIN / CANDIDATE)은 «호출부» 가 말한다 ───────────────────────
 * Shopify 는 **사이트 유형** 이고 원본/후보를 뜻하지 않는다. 그래서 역할을
 * URL 모양이나 도메인에서 **추정하지 않는다** — 호출부가 넘기지 않으면
 * `UNSPECIFIED` 다(「미확정」을 명시하는 것이 추정보다 정확하다).
 *
 * 운영 호출부 전수(2026-12-10):
 * ```
 * run-price-check.ts:338·424   `product.sourceUrl`(canonicalProduct) ⟹ **ORIGIN**
 * price-intelligence/route.ts  `body.sourceUrl`(임의 POST · 리포에 호출자 0)
 *                              ⟹ 🔴 **UNSPECIFIED**(확정할 수 없다)
 * 🔴 **CANDIDATE 는 이 경로에 «없다»** — 후보 수집은 `factsFromProductUrl` →
 *    `fetchShopifyProductJson` 을 직접 쓰고 `probeMarket` 을 거치지 않는다.
 *    그래서 이번 계측은 **ORIGIN 축** 이고, 후보 실패를 덮는다고 적지 않는다.
 * ```
 */

/** probe 대상이 원본인가 후보인가. 🔴 모르면 `UNSPECIFIED` — 추정하지 않는다. */
export type MarketProbeRole = "ORIGIN" | "CANDIDATE" | "UNSPECIFIED";

/**
 * `probe === null` 의 사유. 🔴 **CPO 가 고정한 여섯 가지이고 일곱 번째를 만들지 않는다.**
 *
 * ```
 * HTTP_ERROR            HTTP 응답 오류(2xx 아님) — `httpStatus` 를 같이 적는다
 * REDIRECT              요청 과정에서 리다이렉트가 확인됐다
 * PRODUCT_DATA_MISSING  상품 데이터 없음(JSON 파싱 실패 · product 부재)
 * PRICE_DATA_MISSING    상품 데이터는 있으나 가격(또는 통화)이 없다
 * REQUEST_EXCEPTION     요청 자체가 예외(DNS·TLS·timeout·abort)
 * UNCLASSIFIED          위로 판별 불가능 — 🔴 **지우지 않는다**
 * ```
 * 🔴 `UNCLASSIFIED` 를 없애면 새 실패 모양이 기존 칸에 **잘못 분류** 된다.
 */
export type MarketProbeFailure =
  | "HTTP_ERROR"
  | "REDIRECT"
  | "PRODUCT_DATA_MISSING"
  | "PRICE_DATA_MISSING"
  | "REQUEST_EXCEPTION"
  | "UNCLASSIFIED";

/** 시장 하나에 대한 probe 결과 한 건. 🔴 성공도 적는다(`ok`) — 「성공 ↔ null」구분이 기록의 일부다. */
export interface MarketProbeMarketOutcome {
  /** 실제로 요청한 시장 코드 그대로(""=프리픽스 없음). */
  marketCode: string;
  /** true=관측값을 얻었다. false=null 이다. */
  ok: boolean;
  /** `ok === true` 면 항상 null. */
  failure: MarketProbeFailure | null;
  /** `HTTP_ERROR` 에서만 채운다. 그 외에는 null(0 으로 채우지 않는다). */
  httpStatus: number | null;
  /**
   * 요청 URL 과 도착 URL 이 달랐는가. 🔴 `null` 은 「확인 못 함」이고 `false` 와 다르다
   * (요청 예외처럼 응답 자체가 없으면 확인할 수 없다).
   * 🟢 `fetch` 가 이미 따라간 결과를 **읽기만** 한다 ⟹ **추가 HTTP 0**.
   * 🔴 이 값으로 **차단하지 않는다** — 리다이렉트했지만 상품과 가격이 있으면 성공이다.
   */
  redirected: boolean | null;
}

/** probe 호출 한 번의 결과. 🔴 전체 URL·상품명·handle·variant id·가격은 담지 않는다. */
export interface MarketProbeOutcome {
  role: MarketProbeRole;
  /** 🔴 host 까지만 적는다(전체 URL 금지 — `[ORIGIN-FX-CURRENCY-MISMATCH]` 규칙 그대로). */
  host: string | null;
  /**
   * 기존 관측 데이터와 잇기 위한 **호출부가 준** 불투명 식별자(운영에서는 snapshotId).
   * 🔴 crawler 는 그 의미를 해석하지 않는다. 주지 않으면 null 이다.
   */
  ref: string | null;
  markets: MarketProbeMarketOutcome[];
}

/** 호출부가 역할·식별자를 넘기는 통로. 🔴 둘 다 optional 이고 없으면 「미확정」이다. */
export interface MarketProbeContext {
  role?: MarketProbeRole;
  ref?: string | null;
}

export const PROBE_OUTCOME_LOG_TAG = "[PROBE-OUTCOME]";

/** 요청 URL 에서 host 만 뽑는다. 🔴 실패하면 null — 추측해서 만들지 않는다. */
export function probeHostOf(url: string): string | null {
  try {
    const host = new URL(url).host;
    return host ? host : null;
  } catch {
    return null;
  }
}

/**
 * 🔴🔴 **S1 의 유일한 기록 수단.** 호출 한 번에 **한 줄** 이다(시장마다 한 줄이 아니다).
 *
 * 🔴 **실패가 하나라도 있을 때만** 적는다 — 전건 성공까지 적으면 가격 확인마다
 *    로그가 쌓여 S1 의 「계측 비용 0」 전제가 깨진다. 🟢 그래도 그 줄 안에는
 *    **성공한 시장도 같이** 들어간다(`ok: true`) ⟹ 「성공 ↔ null」구분이 보존된다.
 * 🔴 담지 않는 것 — 전체 URL · 상품명 · handle · variant id · 가격 원문.
 */
export function logMarketProbeOutcome(outcome: MarketProbeOutcome): void {
  if (!outcome.markets.some((m) => !m.ok)) return;
  console.warn(
    `${PROBE_OUTCOME_LOG_TAG} ${JSON.stringify({
      role: outcome.role,
      host: outcome.host,
      ref: outcome.ref,
      markets: outcome.markets.map((m) => ({
        marketCode: m.marketCode,
        ok: m.ok,
        failure: m.failure,
        httpStatus: m.httpStatus,
        redirected: m.redirected,
      })),
    })}`,
  );
}

/**
 * 요청 URL 과 도착 URL 이 **다른 자원** 인가.
 *
 * 🔴 `null` = 확인 못 함(도착 URL 이 없거나 파싱 실패) — `false` 와 다르다.
 * 🔴 쿼리스트링 차이는 리다이렉트로 세지 않는다 — 우리가 `?country=`/`?currency=` 를
 *    붙여 보내고 Shopify 가 그것을 정리해서 돌려주는 일이 정상 경로에 있다.
 *    `origin + pathname` 만 본다.
 * 🟢 `fetch` 가 **이미 따라간** 결과를 읽기만 한다 ⟹ **추가 HTTP 0**.
 */
export function probeRedirected(requestedUrl: string, finalUrl: string | null | undefined): boolean | null {
  if (typeof finalUrl !== "string" || !finalUrl) return null;
  try {
    const a = new URL(requestedUrl);
    const b = new URL(finalUrl);
    return a.origin !== b.origin || a.pathname !== b.pathname;
  } catch {
    return null;
  }
}
