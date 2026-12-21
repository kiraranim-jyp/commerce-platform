/**
 * 🔴 WEEK-CLOSE P0(CPO 2026-12-21) — **「결과 0건」과 「알아볼 수 없는 페이지」를 로그에서 가른다.**
 *
 * 국내 샵 어댑터는 200 응답에서 상품 블록을 하나도 못 찾으면 빈 배열을 돌려주고,
 * 상위는 그것을 `NO_RESULT`(「그 사이트에 그 상품이 없다」)로 기록한다. 그런데
 * 차단·확인 페이지가 200 으로 와도 **같은 빈 배열** 이 된다 — 두 상태가 DB 에서
 * 구별되지 않는다(Production 에서 Cafe24 계열 샵 마지막 성공 10-08~11-19, 같은
 * 스냅샷 로컬 재현은 후보 3~15건).
 *
 * 🟢 처음에는 관측만 했다. 🔵 2026-12-22 부터 «차단 페이지» 일 때는 `ShopAccessBlockedError`
 *    를 던진다(아래) — 그 샵은 「후보 없음」이 아니라 «검색 실패(접근 차단)» 로 기록된다.
 *    0건일 때 응답의 모양(상태·최종 URL·길이·<title>·표식)을 한 줄로 남겨,
 *    Production 런타임 로그로 「진짜 0건」인지 「다른 페이지」인지 가를 수 있게 한다.
 * 🔴 본문·쿠키·헤더 값은 남기지 않는다(제목은 120자까지).
 */
const MARKERS: ReadonlyArray<readonly [string, RegExp]> = [
  ["NO_RESULT_TEXT", /검색결과가 없|검색된 상품이 없|검색 결과가 없/],
  ["SEARCH_RESULT_BLOCK", /xans-search-result|xans-product-listnormal|xans-product-normalpackage/],
  ["CAPTCHA", /captcha|recaptcha|hcaptcha/i],
  ["CLOUDFLARE", /cloudflare|cf-ray|challenge-platform/i],
  ["ACCESS_DENIED", /access denied|접근이 차단|접근 권한|forbidden/i],
];

export function observeEmptySearchPage(input: {
  domain: string;
  requestUrl: string;
  response: Pick<Response, "status" | "url">;
  html: string;
  candidateCount: number;
}): void {
  if (input.candidateCount > 0) return;
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(input.html)?.[1]?.replace(/\s+/g, " ").trim().slice(0, 120) ?? null;
  const finalHost = (() => {
    try {
      return input.response.url ? new URL(input.response.url).host : null;
    } catch {
      return null;
    }
  })();
  const markers = MARKERS.filter(([, re]) => re.test(input.html)).map(([k]) => k);
  console.log(
    "[DOMESTIC-SHOP-EMPTY] " +
      JSON.stringify({
        domain: input.domain,
        status: input.response.status,
        redirected: Boolean(input.response.url) && input.response.url !== input.requestUrl,
        finalHost,
        htmlLength: input.html.length,
        title,
        markers,
      }),
  );
  if (isBlockedSearchPage({ requestUrl: input.requestUrl, finalHost, markers })) {
    throw new ShopAccessBlockedError(input.domain, finalHost);
  }
}

/**
 * 🔵 출시 안정화(CPO 2026-12-22) — **차단된 검색을 「후보 없음」으로 기록하지 않는다.**
 *
 * Production 실측(2026-12-21): Cafe24 샵 4곳이 Vercel 요청을 `veritas-hub.cafe24.com`
 * 보안 확인 페이지(CAPTCHA)로 돌려보냈고, 어댑터는 빈 배열을 돌려 `NO_RESULT`
 * (「그 사이트에 그 상품이 없다」)로 기록됐다 ⟹ MI 가 「국내 경쟁 없음」으로 읽을 수 있다.
 * 🟢 차단 표식(CAPTCHA·CLOUDFLARE·ACCESS_DENIED)이 있고 검색결과 블록이 없으며,
 *    ⒜ 다른 호스트로 리다이렉트됐거나 ⒝ 「검색결과 없음」 문구도 없을 때만 차단으로 본다.
 * 🔴 정상 무결과 페이지(「검색결과가 없습니다」)는 그대로 빈 결과다.
 * 🔴 우회하지 않는다 — 차단이면 그 샵은 «검색 실패» 로 남는다.
 */
export class ShopAccessBlockedError extends Error {
  readonly kind = "BLOCKED" as const;
  constructor(domain: string, finalHost: string | null) {
    super(`접근 차단 — ${domain} 이(가) 보안 확인 페이지${finalHost ? `(${finalHost})` : ""}를 돌려줬습니다`);
    this.name = "ShopAccessBlockedError";
  }
}

export function isBlockedSearchPage(input: { requestUrl: string; finalHost: string | null; markers: string[] }): boolean {
  const blockMarker = input.markers.some((m) => m === "CAPTCHA" || m === "CLOUDFLARE" || m === "ACCESS_DENIED");
  if (!blockMarker || input.markers.includes("SEARCH_RESULT_BLOCK")) return false;
  let requestHost: string | null = null;
  try {
    requestHost = new URL(input.requestUrl).host;
  } catch {
    requestHost = null;
  }
  const redirectedAway = input.finalHost !== null && requestHost !== null && input.finalHost !== requestHost;
  return redirectedAway || !input.markers.includes("NO_RESULT_TEXT");
}
