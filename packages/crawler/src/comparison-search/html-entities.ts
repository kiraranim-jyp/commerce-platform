/**
 * N-4.18-P-7(대표님 지시, 2026-08-26) — RULII/LOOXLOO/CHOCO.EL/DEUXBEBE 4개
 * 국내 파서 전부가 정규식으로 raw HTML 텍스트를 그대로 뽑아오면서 HTML
 * 엔티티(&amp; 등)를 디코딩하지 않고 있었다(실측 확인: RULII/LOOXLOO/
 * DEUXBEBE 3곳에서 "Misha & Puff" 브랜드가 "Misha &amp; Puff"로 그대로
 * 넘어와 match.ts의 브랜드 substring 비교가 100% 실패). match.ts 판정
 * 로직 문제가 아니라 크롤러 추출 경계의 데이터 품질 버그다 — 여기서
 * 한 번만 고친다(4개 파서에 디코딩 코드를 각각 복붙하지 않는다).
 */
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * 🔵 MI-RW-01(2026-12-16) — **Latin-1(HTML4 표준 160~255) 이름 엔티티** 를 더한다.
 *
 * 실측: B226AC009 의 stockmann.ee 후보 제목이 `BOBO CHOSES Trikoos&auml;rk Hug Monster` 로
 * 남아 핵심 토큰이 `trikoos · auml · rk` 로 쪼개졌다(사람 GT SAME · 시스템 SIMILAR).
 * 🔴 사이트별 규칙이 아니라 **표준 표** 다 — 유럽 쇼핑몰 제목·브랜드의 악센트 문자(é·ä·ö·ü·ß)가 대상이다.
 * 🔴 대소문자를 «구분» 한다(`&Auml;`=Ä · `&auml;`=ä) — 아래 기존 6개(소문자 비교)와 따로 둔다.
 * 🔴 모르는 이름은 지금처럼 **그대로 둔다**(추측 복원 0).
 */
const LATIN1_NAMES =
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(" ");
const CASE_SENSITIVE_ENTITIES: Record<string, string> = Object.fromEntries([
  /** 🔴 `nbsp` 는 제외 — 기존 동작(일반 공백 " ")을 유지한다(U+00A0 로 바뀌면 토큰 분리가 달라진다). */
  ...LATIN1_NAMES.map((name, i) => [name, String.fromCharCode(160 + i)] as const).filter(([name]) => name !== "nbsp"),
  /** 제목에 흔한 HTML4 문장부호 — 숫자 엔티티와 같은 값이다. */
  ...([["ndash", 8211], ["mdash", 8212], ["lsquo", 8216], ["rsquo", 8217], ["ldquo", 8220], ["rdquo", 8221], ["hellip", 8230], ["euro", 8364], ["trade", 8482]] as const).map(
    ([name, code]) => [name, String.fromCharCode(code)] as const,
  ),
]);

const ENTITY_RE = /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g;

/** 표준 HTML 엔티티(&amp;/&lt;/&gt;/&quot;/&apos;/&nbsp;)와 숫자 엔티티
 * (&#39; / &#x27; 등)만 디코딩한다. `;`로 끝나는 완전한 엔티티 형태가 아닌
 * 문자열 속 순수 "&"는 매칭 대상이 아니므로 그대로 유지된다(오탐 없음 —
 * 이 함수는 문자열 내용을 "해석"하지 않고 이미 존재하는 엔티티 표기만
 * 원래 문자로 복원한다). */
export function decodeHtmlEntities(text: string): string {
  return text.replace(ENTITY_RE, (match, entity: string) => {
    if (entity[0] === "#") {
      const isHex = entity[1] === "x" || entity[1] === "X";
      const code = isHex ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (Object.prototype.hasOwnProperty.call(CASE_SENSITIVE_ENTITIES, entity)) return CASE_SENSITIVE_ENTITIES[entity];
    const lower = entity.toLowerCase();
    /** 🔴 MI-RW-01 — `in` 은 상속 속성(constructor 등)까지 맞춘다 → 자기 속성만 본다(실측: `&constructor;` → 함수 문자열). */
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : match;
  });
}
