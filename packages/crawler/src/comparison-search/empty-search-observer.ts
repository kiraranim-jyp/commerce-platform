/**
 * 🔴 WEEK-CLOSE P0(CPO 2026-12-21) — **「결과 0건」과 「알아볼 수 없는 페이지」를 로그에서 가른다.**
 *
 * 국내 샵 어댑터는 200 응답에서 상품 블록을 하나도 못 찾으면 빈 배열을 돌려주고,
 * 상위는 그것을 `NO_RESULT`(「그 사이트에 그 상품이 없다」)로 기록한다. 그런데
 * 차단·확인 페이지가 200 으로 와도 **같은 빈 배열** 이 된다 — 두 상태가 DB 에서
 * 구별되지 않는다(Production 에서 Cafe24 계열 샵 마지막 성공 10-08~11-19, 같은
 * 스냅샷 로컬 재현은 후보 3~15건).
 *
 * 🟢 이 함수는 **관측만** 한다 — 반환값·판정·기록 코드는 한 글자도 바뀌지 않는다.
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
  console.log(
    "[DOMESTIC-SHOP-EMPTY] " +
      JSON.stringify({
        domain: input.domain,
        status: input.response.status,
        redirected: Boolean(input.response.url) && input.response.url !== input.requestUrl,
        finalHost: (() => {
          try {
            return input.response.url ? new URL(input.response.url).host : null;
          } catch {
            return null;
          }
        })(),
        htmlLength: input.html.length,
        title,
        markers: MARKERS.filter(([, re]) => re.test(input.html)).map(([k]) => k),
      }),
  );
}
