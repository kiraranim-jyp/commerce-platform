/**
 * MATCHING-2.0-CORE(CEO 지시, 2026-09-13) — "판매처가 달라도 같은 물건이면 같다고
 * 말할 수 있어야 한다."
 *
 * ── 무엇이 막고 있었나 ───────────────────────────────────────────────────────
 * 판매처는 저마다 자기 SKU를 붙인다. Smallable은 `430701`/`AAA1804922`, Bobo
 * 공식몰은 `B226AC114`다. Smallable 페이지 어디에도 Bobo 품번이 없다(실측). 즉
 * 식별자를 맞춰보는 길은 **원리적으로** 막혀 있고, "SKU가 다르면 다른 상품"은
 * 규칙이 될 수 없다.
 *
 * 그런데 두 페이지는 같은 사실을 여러 개 말하고 있었다 — 브랜드(Bobo Choses),
 * 상품군(Sweatshirts), 색상(Heather grey / Light heather grey), 소재(100%
 * Organic Cotton / Organic Cotton 100%), 핏(Loose fit), 대상(Children / Kid),
 * 사이즈 체계(4/5 years … 12/13 years vs 2-3Y … 12-13Y). 이 사실들은 이미
 * CanonicalProduct에 들어와 있었지만 ProductIdentityDna → ComparisonQuery →
 * scoreCandidateMatch로 **한 번도 실려 간 적이 없다**. 이 파일은 그 사실들을
 * 비교 가능한 모양으로 만드는 곳이다.
 *
 * ── 왜 packages/shared인가 ──────────────────────────────────────────────────
 * 등록상품(CanonicalProduct)과 검색 후보(ComparisonCandidate)는 서로 다른
 * 패키지에 산다. 둘을 같은 자로 재려면 자가 두 패키지보다 아래에 있어야 한다.
 * 여기 있는 함수는 전부 순수 함수이고 네트워크/DB를 모른다.
 *
 * ── 이 파일의 불변식 ────────────────────────────────────────────────────────
 * 1. 모르는 것은 null이다. "확인 못 함"을 "다름"으로 바꿔 적지 않는다.
 * 2. 모든 비교 함수는 인자 순서를 바꿔도 같은 값을 돌려준다(대칭). 집합 교집합,
 *    문자열 동등성, Math.min/max처럼 원래 대칭인 연산만 쓴다 — "질의 쪽만 보는"
 *    규칙을 여기에 두지 않는다.
 * 3. 어휘 목록은 실제 상품 원문에서 관측된 말만 넣는다. 번역사전이나 "있을
 *    법한" 표현을 지어내지 않는다(comparison-search/match.ts가 "코트"→
 *    "타이니코튼" 오탐으로 한 번 겪은 문제다).
 */

/** 발음기호를 떼고 소문자로 통일한다. 한글은 NFKD가 자모로 분해하므로, 이 함수를
 * 통과한 문자열끼리만 비교해야 한다 — 어휘 목록도 반드시 같이 통과시킨다. */
export function normalizeFactText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * 알파벳/숫자/한글 덩어리로 쪼갠다.
 *
 * 한글 처리에 두 가지가 함께 들어 있다.
 *
 * 첫째, NFKD는 완성형 음절("원")을 조합용 자모(U+1100~U+11FF)로 분해한다. 그래서
 * 쪼개는 문자 클래스에 `가-힣`만 넣으면 한글이 **통째로 사라진다** — 분해된
 * 자모가 전부 구분자로 취급되기 때문이다(comparison-search/match.ts가 같은
 * 이유로 한글 어휘 목록이 죽어 있던 것을 실측으로 확인한 적이 있다). 자모 범위를
 * 함께 넣어야 한글 낱말이 한 덩어리로 남는다.
 *
 * 둘째, 그렇게 남긴 토큰은 다시 NFC로 합친다. 이 토큰은 비교에만 쓰이는 것이
 * 아니라 검색어 문자열로 그대로 나가기 때문이다(buildDomesticShopQuery). 분해된
 * 자모를 그대로 이어붙이면 화면에는 같아 보여도 바이트가 다른 문자열이 되어
 * 검색이 0건이 된다. 발음기호는 이미 위에서 떼어낸 뒤라 NFC로 되돌려도 é가
 * 되살아나지 않는다.
 *
 * 1글자 토큰은 버린다 — "B.C."의 b/c처럼 단독으로는 아무 뜻도 없는 조각이
 * 교집합을 부풀리는 것을 막는다.
 */
export function tokenizeFactText(text: string): string[] {
  return normalizeFactText(text)
    .split(/[^a-z0-9가-힣ᄀ-ᇿ㄰-㆏]+/)
    .filter((t) => t.length > 1)
    .map((t) => t.normalize("NFC"));
}

/** 어휘 목록은 반드시 토큰과 **같은 파이프라인**을 통과시킨다. 한쪽만 NFC로
 * 합치면 한글 항목이 통째로 죽는다(이 저장소가 이미 한 번 겪은 사고다). */
function normalizedWordSet(words: string[]): Set<string> {
  return new Set(words.map((w) => normalizeFactText(w).normalize("NFC")));
}

/* ───────────────────────────── 색상 ───────────────────────────── */

/**
 * 색상은 "같다"보다 "명백히 다르다"를 말할 때 훨씬 위험하다. 그래서 개별 색이름이
 * 아니라 **묶음(hue group)** 단위로만 판정한다 — Heather grey와 Light heather
 * grey가 다르다고 말하면 안 되고, Blue와 Light pink가 같다고 말해도 안 된다.
 *
 * 목록에 없는 말은 판정하지 않는다(unknown). "Ecru"를 일부러 넣지 않은 것이
 * 그 예다 — 아이보리 쪽인지 베이지 쪽인지 사람마다 다르게 부르는 말이라, 어느
 * 묶음에 넣어도 그 순간 "명백한 충돌"을 지어내게 된다. 모르는 채로 두면 색상은
 * 그냥 근거에서 빠질 뿐이고, 다른 근거들이 판단을 계속한다.
 */
export type ColorHueGroup =
  | "WHITE"
  | "BLACK"
  | "GREY"
  | "BEIGE"
  | "BROWN"
  | "RED"
  | "PINK"
  | "ORANGE"
  | "YELLOW"
  | "GREEN"
  | "BLUE"
  | "PURPLE";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * P5.6(CPO 승인, 2026-10-09) — 🔴 **어휘만 넓힌다. 판정은 그대로 둔다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 실측(JOB-005, 네 색상이 운영 경로에서 갈리는 테스트):
 *
 *   Grey Melange     → colorText 읽힘 → compareColor match  → SAME      🟢
 *   Chocolate Brown  → colorText 읽힘 → compareColor 불일치 → CONFLICT  🟢
 *   Graystone        → 🔴 colorText = null → 색 확인 불가 → PRESUMED_SAME 에서 정지
 *   Rose Shadow      → 🔴 colorText = null → 같은 이유로 정지
 *
 * 🔴 즉 Recall 결함은 «판정» 이 아니라 «어휘» 였다. compareColor 는 읽히기만 하면
 *    맞는 답을 낸다(Chocolate Brown 이 그 증거다). 그래서 여기서 하는 일은
 *    **아는 색 이름을 늘리는 것 하나** 다.
 *
 * 🔴 판정 기준을 넓히지 «않는다» — 색이 읽히면 여전히 hue group 교집합이 있어야
 *    match 이고, 다르면 CONFLICT 로 간다. 「같은 품번 + 다른 색 = SAME 금지」는
 *    그대로 유지된다(그 가드가 오늘 내 1차 수정안을 실제로 잡았다).
 *
 * 🔴 국내 판매처는 색을 음차한다 — "Graystone" → "그레이스톤",
 *    "Rose Shadow" → "로즈섀도우"/"로즈쉐도우". 표기 흔들림까지 함께 넣는다.
 *    없는 색을 만들지 않는다: 아래 단어는 전부 실제 색 이름이다.
 */
const COLOR_HUE_WORDS: Record<ColorHueGroup, string[]> = {
  WHITE: ["white", "offwhite", "ivory", "cream", "흰색", "화이트", "오프화이트", "아이보리", "크림"],
  BLACK: ["black", "검정", "블랙"],
  GREY: [
    "grey", "gray", "charcoal", "anthracite", "회색", "그레이",
    /* 🔴 실측: Little Luna "그레이스톤" · "그레이멜란지" */
    "graystone", "greystone", "그레이스톤", "그레이스톤색",
    "melange", "그레이멜란지", "멜란지그레이", "차콜", "챠콜",
  ],
  BEIGE: ["beige", "sand", "baige", "베이지", "샌드"],
  BROWN: ["brown", "chocolate", "camel", "taupe", "갈색", "브라운", "초콜릿", "초콜렛", "카멜", "토프"],
  RED: ["red", "crimson", "burgundy", "maroon", "빨강", "레드", "버건디", "와인"],
  PINK: [
    "pink", "magenta", "fuchsia", "분홍", "핑크",
    /* 🔴 실측: Little Luna "로즈섀도우" */
    "rose", "로즈", "로즈섀도우", "로즈쉐도우", "마젠타", "푸시아",
  ],
  ORANGE: ["orange", "rust", "coral", "terracotta", "주황", "오렌지", "코랄", "테라코타"],
  YELLOW: ["yellow", "mustard", "gold", "노랑", "옐로우", "머스타드", "골드"],
  GREEN: ["green", "olive", "khaki", "mint", "emerald", "초록", "그린", "올리브", "카키", "민트"],
  BLUE: ["blue", "navy", "indigo", "denim", "파랑", "블루", "네이비", "인디고", "데님", "토파즈", "topaz"],
  PURPLE: ["purple", "lavender", "lilac", "violet", "보라", "퍼플", "라벤더", "라일락"],
};

const NORMALIZED_COLOR_HUE_WORDS: [ColorHueGroup, Set<string>][] = (
  Object.entries(COLOR_HUE_WORDS) as [ColorHueGroup, string[]][]
).map(([group, words]) => [group, normalizedWordSet(words)]);

/** 색상 문구에서 알아볼 수 있는 색 묶음을 전부 모은다. "Navy blue"처럼 한 문구가
 * 같은 묶음을 두 번 가리켜도 Set이라 한 번만 남는다. */
export function resolveColorHueGroups(colorText: string | null | undefined): Set<ColorHueGroup> {
  const found = new Set<ColorHueGroup>();
  if (!colorText) return found;
  const tokens = new Set(tokenizeFactText(colorText));
  for (const [group, words] of NORMALIZED_COLOR_HUE_WORDS) {
    for (const token of tokens) {
      if (words.has(token)) {
        found.add(group);
        break;
      }
    }
  }
  return found;
}

/**
 * 설명문 첫 문장 맨 앞의 색상 문구를 그대로 뽑는다.
 *
 * 브랜드 공식몰은 설명을 색으로 시작한다(실측, Bobo Choses 6개 상품 전부):
 * "Light heather grey sweatshirt.", "Midnight blue t-shirt.", "Navy blue
 * sweatshirt.", "Offwhite t-shirt." 여기서 색 이름 앞에 수식어가 **두 개**
 * 붙는 경우가 실제로 있다("Light heather grey") — description-facts.ts의 기존
 * 추출기는 수식어를 한 개까지만 허용해서 이 표기를 통째로 놓쳤고, 그래서
 * 아동 스웨트셔츠와 여성 티셔츠의 색상 반증이 발화하지 않았다.
 *
 * 그쪽 함수를 넓히지 않은 이유는 그 결과가 등록 payload(고시정보)로 나가기
 * 때문이다. 비교용으로 필요한 넓힘을 등록 값까지 함께 바꾸는 것은 별개의 위험이다.
 *
 * 첫 문장만 본다. 문서 전체를 훑으면 "made in ..." 같은 뒤쪽 문장의 색 단어가
 * 상품 색으로 둔갑한다. 색 이름이 없으면 null이다.
 */
const MAX_COLOR_MODIFIER_WORDS = 2;

export function extractLeadingColorPhrase(text: string | null | undefined): string | null {
  if (!text) return null;
  const firstSentence = text.split(/[.．\n]/)[0] ?? "";
  const tokens = tokenizeFactText(firstSentence);
  const hueIndex = tokens.findIndex((token) =>
    NORMALIZED_COLOR_HUE_WORDS.some(([, words]) => words.has(token)),
  );
  if (hueIndex < 0) return null;
  return tokens.slice(Math.max(0, hueIndex - MAX_COLOR_MODIFIER_WORDS), hueIndex + 1).join(" ");
}

/* ───────────────────────────── 소재 ───────────────────────────── */

/**
 * "100% Organic Cotton"(Smallable)과 "Organic Cotton 100%"(Bobo 공식몰)은 같은
 * 사실을 순서만 바꿔 적은 것이다. 문자열로 비교하면 영원히 다르고, 구성 성분
 * 목록으로 바꾸면 같다. 그래서 문구를 **성분 목록**으로 환원한 뒤에 비교한다.
 *
 * packages/crawler/description-facts.ts의 extractMaterial()을 고치지 않았다. 그
 * 함수는 등록 payload(고시정보)에 들어가는 값을 만들고 있어서, 여기서 필요한
 * "비교용 정규화"를 위해 그 출력 모양을 바꾸면 등록 쪽이 함께 흔들린다. 같은
 * 어휘를 쓰되 목적이 다른 함수를 따로 둔다.
 */
const FABRIC_WORDS = [
  "cotton", "polyester", "elastane", "nylon", "wool", "linen", "silk", "spandex",
  "viscose", "acrylic", "cashmere", "leather", "denim", "rayon", "lycra", "modal",
  "bamboo", "hemp", "polyamide", "acetate", "polyurethane", "elastomultiester",
];

/** 원단 이름 앞에 붙는 수식어 중 **실제 상품 원문에서 관측된 것만** 둔다(실측:
 * Bobo Choses "Organic Cotton 66%, Recycled Cotton 17%, Cotton 17%", Smallable
 * "100% Organic Cotton"). 수식어를 무제한 허용하면 "50% Off Sale ... cotton"
 * 같은 할인 문구가 소재로 둔갑한다 — description-facts.ts가 이미 겪은 오탐이다. */
const FABRIC_QUALIFIERS = ["organic", "recycled", "virgin", "brushed", "combed", "merino", "regenerated", "bio"];

const FABRIC_GROUP = FABRIC_WORDS.join("|");
const QUALIFIER_GROUP = FABRIC_QUALIFIERS.join("|");
/** "100% Organic Cotton" — 비율이 앞. */
const PERCENT_FIRST_RE = new RegExp(`(\\d{1,3})\\s*%\\s*((?:(?:${QUALIFIER_GROUP})\\s+){0,2}(?:${FABRIC_GROUP}))`, "gi");
/** "Organic Cotton 100%" — 비율이 뒤. */
const PERCENT_LAST_RE = new RegExp(`((?:(?:${QUALIFIER_GROUP})\\s+){0,2}(?:${FABRIC_GROUP}))\\s*(\\d{1,3})\\s*%`, "gi");

export interface MaterialComponent {
  /** 수식어까지 포함한 원단 이름(예: "organic cotton") — "cotton"과 "organic
   * cotton"은 실제로 다른 성분으로 표기되므로 뭉개지 않는다. */
  fabric: string;
  percent: number;
}

/** 성분 목록을 정렬된 형태로 돌려준다. 정렬해 두는 이유는 하나뿐이다 — 두 판매처가
 * 같은 성분을 다른 순서로 적어도 같은 값이 나와야 하기 때문이다(대칭). */
export function parseMaterialComposition(text: string | null | undefined): MaterialComponent[] {
  if (!text) return [];
  const found = new Map<string, MaterialComponent>();
  const add = (fabricRaw: string, percentRaw: string) => {
    const fabric = normalizeFactText(fabricRaw).replace(/\s+/g, " ");
    const percent = Number(percentRaw);
    if (!fabric || !Number.isFinite(percent) || percent <= 0 || percent > 100) return;
    found.set(`${fabric}|${percent}`, { fabric, percent });
  };
  /**
   * FEASIBILITY(미커밋) — 쉼표 없는 「66% A 22% B 12% C」는 뒤-비율 방향이 앞-비율 방향의 % 토큰을 «빌려» 읽어
   * 없는 성분(「A 22%」)을 만든다. 한 방향의 모든 % 토큰이 다른 방향과 겹치고 쌍 수가 더 적으면 그 방향을 버린다.
   * 그 외(두 소재가 따로 적힌 글 · 쌍 수 같음)는 기존 합집합 그대로다.
   */
  const first = [...text.matchAll(PERCENT_FIRST_RE)].map((m) => ({ f: m[2], p: m[1], at: m.index ?? -1 }));
  const last = [...text.matchAll(PERCENT_LAST_RE)].map((m) => ({ f: m[1], p: m[2], at: (m.index ?? 0) + m[0].lastIndexOf(m[2]) }));
  const firstAt = new Set(first.map((x) => x.at));
  const lastAt = new Set(last.map((x) => x.at));
  const lastBorrowed = last.length > 0 && last.every((x) => firstAt.has(x.at)) && last.length < first.length;
  const firstBorrowed = first.length > 0 && first.every((x) => lastAt.has(x.at)) && first.length < last.length;
  if (!firstBorrowed) for (const x of first) add(x.f, x.p);
  if (!lastBorrowed) for (const x of last) add(x.f, x.p);
  return [...found.values()].sort((a, b) =>
    a.fabric === b.fabric ? a.percent - b.percent : a.fabric.localeCompare(b.fabric),
  );
}

export function materialCompositionKey(components: MaterialComponent[]): string {
  return components.map((c) => `${c.fabric}:${c.percent}`).join(",");
}

/* ───────────────────────────── 핏 ───────────────────────────── */

/**
 * 실측으로 관측된 표현만 등록한다(Smallable "SIZE AND FIT → Loose fit", Bobo
 * 공식몰 "Loose fit." / "Fits true to size, take your normal size."). 목록에
 * 없으면 null이고, null은 감점도 가점도 아니다.
 *
 * 긴 표현을 먼저 본다 — "fits true to size"가 "true to size"보다 먼저 잡혀야
 * 같은 문장이 두 가지로 읽히지 않는다.
 */
const FIT_PHRASES = [
  "fits true to size",
  "true to size",
  "oversize fit",
  "oversized fit",
  "loose fit",
  "relaxed fit",
  "regular fit",
  "slim fit",
];

const NORMALIZED_FIT_PHRASES = FIT_PHRASES.map((p) => normalizeFactText(p)).sort((a, b) => b.length - a.length);

export function extractFitPhrase(text: string | null | undefined): string | null {
  if (!text) return null;
  const normalized = normalizeFactText(text).replace(/\s+/g, " ");
  for (const phrase of NORMALIZED_FIT_PHRASES) {
    if (normalized.includes(phrase)) return phrase;
  }
  return null;
}

/* ───────────────────────────── 사이즈 ───────────────────────────── */

/**
 * 사이즈는 두 가지를 서로 다른 목적으로 쓴다.
 *
 *  · 사이즈 **체계**(개월형 / 연령형 / 알파벳형 / 숫자형)는 상품 종류를 가른다.
 *    아기옷은 "3M~24M", 아동복은 "2-3Y", 성인복은 "XS~XL"이다(실측: B226AB043 vs
 *    B226AC018 vs B226AD013). 체계가 다르면 같은 상품일 수 없다.
 *  · 사이즈 **값**의 겹침은 보조 근거다. 다만 이것만으로 다름을 말하지는 않는다 —
 *    한쪽에 4/5 years만 남고 다른 쪽에 12/13Y만 남는 일은 재고 때문에 늘 생긴다.
 *
 * ══ 개월을 연령과 같은 체계로 읽던 것이 실측으로 틀렸다 ══════════════════════
 * MATCHING-2.0-REGRESSION(CEO 지시, 2026-09-14). Smallable 430632("All About
 * Monsters Washed T-shirt", 2/3~12/13 years)를 bobochoses.com 4,015건 +
 * junioredition.com 18,236건 **전수**와 붙이면 SAME이 6건 나왔다(2026-09-14 라이브).
 * 그중 정답은 하나(B226AC018)이고, **나머지 다섯은 전부 3M~24M짜리 아기옷**이다:
 *
 *   B226AB043 Mush Monster Duo all over T-shirt        ["3M","6M","9M","12M","18M","24M"]
 *   B226AB048 Softpaw Monster all over T-shirt         ["3M","6M","9M","12M","18M","24M"]
 *   JE Mush Monster Duo All Over Baby T-Shirt          ["6 Months","12 Months","18 Months","24 Months"]
 *   JE Juicy Tomatoes All Over Baby T-Shirt            ["6 Months","18 Months"]
 *   JE Bobo Choses Color All Over Baby T-Shirt         ["6 Months","12 Months","18 Months"]
 *
 * 여섯 살 아이 티셔츠와 6개월 아기 티셔츠는 같은 물건이 아니다. 그런데 판정기는
 * 그 사실을 볼 수 없었다 — 이 함수가 **개월 표기를 통째로 버리고 있었기 때문**이다.
 * 단일 개월("6M", "6 Months")은 어느 규칙에도 걸리지 않아 null이 되고, 범위형
 * ("12-18 Months")은 걸리더라도 연령형과 **같은 AGE 체계**로 들어갔다. 그래서
 * 두 상품을 실제로 가르는 유일한 축이 "불일치"가 아니라 "정보 없음"이 됐다.
 *
 * 버려진 양은 적지 않다: 이 함수가 읽지 못한 사이즈 라벨이 bobochoses.com
 * 10,739개 중 3,196개(29.8%), junioredition.com 19,076개 중 10,431개(54.7%)였고,
 * 그 상위 항목이 전부 "9 Months"/"9M"/"12 Months"/"18M" 같은 개월 표기였다(실측).
 *
 * ── 임계값은 한 칸도 움직이지 않았다 ────────────────────────────────────────
 * SAME_MIN_AXES(5)도 STRONG_TITLE_OVERLAP(0.5)도 그대로다. 개월을 독립 체계로
 * 읽으면 compareSize가 "체계 불일치"를 말하게 되고, 그것이 기존 SIZE_SYSTEM
 * **보류**(충돌이 아니다)로 이어져 SAME만 막는다. 아기 사이즈를 개월로 적는
 * 판매처와 연령으로 적는 판매처가 같은 상품을 서로 다르게 부를 가능성은 남지만,
 * 그때 답은 CONFLICT가 아니라 PRESUMED_SAME이다 — "증거가 부족하면 SAME이 아니라
 * PRESUMED가 기본값"이라는 정책(CEO, 2026-09-13) 그대로다.
 */
export type SizeSystem = "MONTH" | "AGE" | "ALPHA" | "NUMERIC";

const ALPHA_SIZE_TOKENS = normalizedWordSet(["xxs", "xs", "s", "m", "l", "xl", "xxl", "xxxl", "free"]);

/** "4/5 years", "4-5Y", "2-3Y"를 같은 값("4-5y")으로 만든다. 구분자(/ 또는 -)와
 * 단위 표기(Y / years)가 판매처마다 다를 뿐 같은 사실이다. 개월도 마찬가지로
 * "6M" / "6 Months" / "6 mois"를 같은 값("6m")으로 모은다. */
export function normalizeSizeLabel(label: string): { value: string; system: SizeSystem } | null {
  const raw = normalizeFactText(label).replace(/\s+/g, " ").trim();
  if (!raw) return null;

  const ageRange = /^(\d{1,2})\s*[-/]\s*(\d{1,2})\s*(?:y|yr|yrs|year|years|ans)\b/.exec(raw);
  if (ageRange) return { value: `${Number(ageRange[1])}-${Number(ageRange[2])}y`, system: "AGE" };

  const ageSingle = /^(\d{1,2})\s*(?:y|yr|yrs|year|years|ans)\b/.exec(raw);
  if (ageSingle) return { value: `${Number(ageSingle[1])}y`, system: "AGE" };

  const monthRange = /^(\d{1,2})\s*[-/]\s*(\d{1,2})\s*(?:m|mo|month|months|mois)\b/.exec(raw);
  if (monthRange) return { value: `${Number(monthRange[1])}-${Number(monthRange[2])}m`, system: "MONTH" };

  // 단일 개월("6M", "9 Months", "24 months"). 알파벳 사이즈 "M"은 앞에 숫자가 없어
  // 이 규칙에 걸리지 않고 아래 ALPHA 경로로 내려간다.
  const monthSingle = /^(\d{1,2})\s*(?:m|mo|month|months|mois)\b/.exec(raw);
  if (monthSingle) return { value: `${Number(monthSingle[1])}m`, system: "MONTH" };

  const compact = raw.replace(/[^a-z0-9]/g, "");
  if (ALPHA_SIZE_TOKENS.has(compact)) return { value: compact, system: "ALPHA" };

  if (/^\d{1,3}$/.test(compact)) return { value: compact, system: "NUMERIC" };
  return null;
}

export interface SizeProfile {
  values: Set<string>;
  systems: Set<SizeSystem>;
}

export function buildSizeProfile(labels: string[]): SizeProfile {
  const values = new Set<string>();
  const systems = new Set<SizeSystem>();
  for (const label of labels) {
    const normalized = normalizeSizeLabel(label);
    if (!normalized) continue;
    values.add(normalized.value);
    systems.add(normalized.system);
  }
  return { values, systems };
}

/* ───────────────────────────── 옷의 형태 ───────────────────────────── */

/**
 * MATCHING-2.0-INTEGRATION-3(CEO 지시, 2026-09-13) — 제목이 말하는 "옷의 형태".
 *
 * ── 왜 필요한가(실측) ───────────────────────────────────────────────────────
 * Smallable 430701과 Bobo B226AC049는 판정기가 세는 **모든 축에서 글자 하나까지
 * 같은 답**을 낸다(2026-09-13 라이브 실측): 상품군 Sweatshirts, 색상 GREY, 소재
 * organic cotton 100, 핏 loose fit, 대상 KIDS, 사이즈 체계 AGE, 제목 겹침
 * "zipped" 하나. 그런데 하나는 하프집업 스웨트셔츠이고 다른 하나는 전면 프린트
 * 후드집업이다. 사진으로 보면 사람은 1초 만에 구분한다.
 *
 * 그 축들이 전부 같게 나온 이유도 실측으로 확인했다. bobochoses.com 전체 카탈로그
 * 3,000건을 받아 세어 보면, "Light heather grey sweatshirt. Organic Cotton 100%.
 * Loose fit. Responsibly made in Portugal." 이라는 **글자 하나까지 똑같은 설명문을
 * 여섯 개 상품이 공유**한다(B226AC114, B226AC049, B226AC027, B226AC036,
 * B226AB055, B226AB058). 즉 색상·소재·핏 세 축은 독립된 세 근거가 아니라 **한
 * 문장을 세 번 센 것**이고, 그 문장은 B226AC049에 대해서는 사실도 아니다.
 * 상품군·대상·사이즈는 아동 라인 전체의 상수다.
 *
 * ── 그래서 무엇이 빠져 있었나 ──────────────────────────────────────────────
 * 상품을 실제로 구별하는 말은 제목에 있었다 — "sweatshirt"와 "hoodie". 그런데 이
 * 말은 두 축 **사이의 틈**으로 사라지고 있었다. 제목 축은 "상품군 축이 이미 세고
 * 있으니 빼자"며 유형어를 지우고, 상품군 축은 판매처 자신의 분류(categoryText)만
 * 보고 제목을 보지 않는다. Bobo는 후드집업도 Sweatshirts 칸에 넣으므로 판매처
 * 분류로는 원리상 구분되지 않는다. 두 축이 서로 "저쪽이 세고 있다"고 가정하는
 * 바람에 아무도 세지 않았다.
 *
 * ── 왜 CategoryTaxon을 쓰지 않는가 ─────────────────────────────────────────
 * comparison-search/match.ts의 CategoryTaxon은 sweater/tee/hoodie를 **일부러 전부
 * TOP으로 뭉친다**(CPO 지시, 2026-09-10 — 해외와 국내가 같은 상품을 맨투맨/
 * 스웨트셔츠/티셔츠로 다르게 부르는 일이 흔해서 세분화하면 진짜 동일상품이
 * 떨어진다). 그 판단을 뒤집지 않는다. 여기 것은 그 축을 대체하지 않고, 점수에도
 * 손대지 않으며, 오직 "SAME으로 올리지 않는다"는 보류 신호로만 쓰인다.
 *
 * ── 어휘는 실측한 카탈로그에서만 가져온다 ──────────────────────────────────
 * 아래 낱말은 전부 bobochoses.com 3,000건 제목에서 실제로 센 것이다(괄호 안이
 * 관측 횟수). 관측되지 않은 말은 넣지 않는다 — 이 저장소의 기존 원칙 그대로다.
 *
 * ── 뭉칠 수 있으면 뭉친다(오차단이 미차단보다 나쁘다) ──────────────────────
 * 형태가 갈리면 진짜 동일상품이 죽을 수 있으므로, 판매처마다 다르게 부를 법한
 * 것은 **일부러 같은 형태로 묶는다**. jumper를 SWEATSHIRT에 넣은 것이 그 예다
 * (영국 표기에서 스웨트셔츠를 jumper라고 부른다). shorts/leggings를 PANTS에,
 * cardigan/coat를 JACKET에 묶은 것도 같은 이유다. 갈라 둔 것은 실제로 물건이
 * 다르다고 확인한 hoodie ↔ sweatshirt 하나뿐이고, 한 제목이 두 형태를 동시에
 * 말하면("hooded sweatshirt") 두 형태를 다 담아서 **차단이 일어나지 않게** 한다.
 */
export type GarmentForm =
  | "HOODIE"
  | "SWEATSHIRT"
  | "SHIRT"
  | "DRESS"
  | "SKIRT"
  | "PANTS"
  | "JACKET"
  | "OVERALL"
  | "SOCKS"
  /** P0-A.35 ①(CEO 지시, 2026-09-20) — 실측으로 확인된 «형태 축의 공백».
   *  Konges 3,533건에서 제목이 형태를 말하는데 어느 축도 못 읽던 것들이다.
   *    TOP 33건 0% · ROMPER 29건 7% · BODYSUIT 105건 4%
   *  그래서 COCO DRESS ↔ COCO TOP ↔ COCO ROMPER 가 갈리지 않았다. */
  | "TOP"
  | "ROMPER"
  | "BODYSUIT";

const GARMENT_FORM_WORDS: Record<GarmentForm, string[]> = {
  // hoodie(12) / hooded(1). 이 저장소가 형태를 갈라 두는 **유일한** 자리다.
  HOODIE: ["hoodie", "hoodies", "hooded", "후드집업", "후디"],
  // sweatshirt(97) + Smallable 표기 "Sweat"(430701) / "Sweatshirt"(430651).
  // jumper(24)는 니트 스웨터지만 일부러 여기 둔다 — 위 주석 참고.
  SWEATSHIRT: ["sweatshirt", "sweatshirts", "sweat", "sweats", "jumper", "jumpers", "맨투맨", "스웨트셔츠"],
  // shirt(146, "T-shirt"의 shirt 포함 — 토큰으로 쪼개면 t는 한 글자라 사라진다).
  // 티셔츠와 셔츠를 굳이 가르지 않는다. 가르지 않으면 차단이 안 일어날 뿐이다.
  // P0-A.35 ① — "tee" 71건이 어느 축에도 안 잡혔다. 🔴 TEE 를 «별도 형태» 로
  // 만들지 않는다 — 그러면 "MINNIE TEE" ↔ "MINNIE T-SHIRT" 가 서로 다른 형태가
  // 되어 «없던 충돌» 이 생긴다. 티셔츠와 셔츠를 가르지 않는다는 기존 결정 그대로,
  // 같은 SHIRT 안에 둔다.
  SHIRT: ["shirt", "shirts", "blouse", "polo", "tee", "tees", "셔츠", "티셔츠"],
  DRESS: ["dress", "dresses", "원피스"],
  SKIRT: ["skirt", "skirts", "스커트"],
  PANTS: ["pants", "trousers", "leggings", "shorts", "bermuda", "jogging", "바지", "팬츠", "레깅스"],
  JACKET: ["jacket", "jackets", "cardigan", "cardigans", "coat", "coats", "자켓", "재킷", "카디건"],
  OVERALL: ["overall", "overalls", "jumpsuit", "dungarees"],
  SOCKS: ["socks", "sock", "양말"],
  // P0-A.35 ① — 상의. "tank top" 처럼 수식어가 붙어도 토큰으로 잡힌다.
  TOP: ["top", "tops", "상의"],
  // romper / playsuit 은 같은 형태를 가리키는 두 표기다(실측: Konges 는 romper,
  // 일부 편집샵은 playsuit). 🔴 onesie 는 여기 넣지 않는다 — CATEGORY taxon 이
  // 이미 ONE_PIECE 로 쓰고 있어 축이 겹친다.
  ROMPER: ["romper", "rompers", "playsuit", "playsuits"],
  // 🔴 "body" 단독을 넣는다. Konges 는 바디수트를 "BODY" 로만 적는다(실측 105건).
  //    "BASIC BODY/PANTS SET" 처럼 둘을 같이 말하는 제목은 두 형태를 다 담게 되고,
  //    그건 교집합 판정에서 «차단하지 않는» 쪽으로 안전하게 작동한다.
  BODYSUIT: ["bodysuit", "bodysuits", "body", "바디수트"],
};

/**
 * P0-A.35 ②(CEO 지시, 2026-09-20) — **색상 문자열을 옷의 형태로 읽지 않는다.**
 *
 * 실측 사고(Konges, 2026-09-20):
 *
 *     "MANON SWIMSUIT - dress blue"    → 형태 DRESS   🔴 수영복이 원피스가 된다
 *     "MANON SWIM SHOES - dress blue"  → 형태 DRESS   🔴 수영신발이 원피스가 된다
 *
 * 색상명 `dress blue` 안의 `dress` 를 형태로 읽은 것이다. 어휘를 늘려도 고쳐지지
 * 않는다 — 색상 축과 형태 축이 «같은 문자열» 을 두고 다투는 문제다.
 *
 * Shopify 상품명은 `이름 - 색상` 이 관행이다(실측: Konges 3,533건 중 대다수).
 * 그래서 마지막 " - " 뒤 조각은 형태를 읽는 입력에서 뺀다.
 *
 * 🔴 앞 조각이 비면 자르지 않는다. 자르는 것이 목적이 아니라 «색상 자리를 피하는
 *    것» 이 목적이고, 앞이 비면 피할 자리가 없다는 뜻이다.
 */
export function garmentFormSourceText(title: string | null | undefined): string {
  const t = (title ?? "").trim();
  const idx = t.lastIndexOf(" - ");
  if (idx <= 0) return t;
  const head = t.slice(0, idx).trim();
  return head || t;
}

/** 어휘 목록은 토큰과 **같은 파이프라인**을 통과시킨다(이 파일 위쪽
 * normalizedWordSet 주석의 실측 사고 그대로 — 한쪽만 NFC로 합치면 한글이 죽는다). */
const NORMALIZED_GARMENT_FORM_WORDS: [GarmentForm, Set<string>][] = (
  Object.entries(GARMENT_FORM_WORDS) as [GarmentForm, string[]][]
).map(([form, words]) => [form, normalizedWordSet(words)]);

/**
 * 제목에서 알아볼 수 있는 옷의 형태를 **전부** 모은다.
 *
 * 토큰 완전일치만 본다. 부분 포함을 쓰면 "sweat"이 "sweatshirt" 안에 들어 있어서
 * 스웨트셔츠 하나가 두 형태로 읽히고, 그 전에 이 저장소가 이미 "코트"→
 * "타이니코튼" 오탐으로 겪은 문제가 그대로 재현된다.
 *
 * 여러 형태가 잡히면 잡힌 대로 전부 돌려준다 — "hooded sweatshirt"는 두 형태를
 * 다 말하는 것이 사실이고, 그 사실을 그대로 두어야 호출부가 교집합으로 안전하게
 * 판단할 수 있다.
 */
export function resolveGarmentForms(text: string | null | undefined): Set<GarmentForm> {
  const found = new Set<GarmentForm>();
  if (!text) return found;
  // 🔴 색상 자리를 피한 뒤에 읽는다(garmentFormSourceText 주석 참고).
  const tokens = new Set(tokenizeFactText(garmentFormSourceText(text)));
  for (const [form, words] of NORMALIZED_GARMENT_FORM_WORDS) {
    for (const token of tokens) {
      if (words.has(token)) {
        found.add(form);
        break;
      }
    }
  }
  return found;
}

/* ───────────────────────── 대상 연령층 / 성별 ───────────────────────── */

/**
 * comparison-search/match.ts의 extractAudienceTaxon()은 **제목 문자열의 부분
 * 포함**으로 판단한다. 그래서 "men"을 넣을 수 없었다(garment/embellishment 안에
 * 그대로 들어 있다). 여기서는 breadcrumb 조각/Shopify 태그처럼 **이미 낱말로
 * 쪼개져 있는 신호**를 받아서 토큰 완전일치로만 본다 — 부분 포함 오탐이 원리상
 * 생기지 않으므로 "men"/"boy" 같은 짧은 말도 안전하게 쓸 수 있다.
 *
 * 실측 신호: Smallable breadcrumb ["Fashion / Children", "/ Boy", "/ Sweatshirts"],
 * Bobo 공식몰 태그 ["children","Kid",...] 및 ["adult","Woman",...].
 */
export type AudienceGroup = "KIDS" | "ADULT";

const KIDS_TOKENS = normalizedWordSet([
  "kid", "kids", "child", "children", "childrens", "baby", "babies", "toddler", "newborn",
  "junior", "boy", "boys", "girl", "girls", "아동", "키즈", "베이비", "주니어", "유아",
]);
const ADULT_TOKENS = normalizedWordSet([
  "adult", "adults", "men", "man", "mens", "women", "woman", "womens", "성인", "남성", "여성",
]);

/** KIDS를 먼저 본다 — 아동 상품이 "girls women's-style"처럼 두 신호를 함께 다는
 * 일은 있어도, 성인 상품이 자신을 "kid"라고 부르는 일은 없다(match.ts의 기존
 * 규칙과 같은 근거). */
export function resolveAudienceGroup(signals: string[]): AudienceGroup | null {
  const tokens = new Set(signals.flatMap((s) => tokenizeFactText(s)));
  for (const token of tokens) if (KIDS_TOKENS.has(token)) return "KIDS";
  for (const token of tokens) if (ADULT_TOKENS.has(token)) return "ADULT";
  return null;
}

/**
 * MATCHING-3.2-B(CEO 지시, 2026-09-14) — `KIDS` 안쪽의 **연령 라인**.
 *
 * ── 왜 AudienceGroup을 쪼개지 않았나 ────────────────────────────────────────
 * 위 `AudienceGroup`은 그대로 둔다. 그 타입을 세 값으로 늘리는 순간
 * cross-seller.ts의 `compareAudience` 불일치가 곧바로 **CONFLICT**가 되고,
 * `BABY ↔ CHILD`가 "다른 상품"으로 확정된다 — CEO가 명시적으로 금지한 동작이다
 * (이번 작업은 잘못된 SAME을 막는 증거 정밀화이지, AUDIENCE 불일치를 새로운
 * 충돌로 만드는 작업이 아니다). 그래서 성인↔아동을 가르는 축은 손대지 않고,
 * 아동 안쪽을 가르는 축을 **따로** 둔다. 이 축은 점수를 주지 않고 보류만 만든다
 * (cross-seller.ts의 `AUDIENCE_LINE` 보류).
 *
 * ── 어휘는 늘리지 않았다. 이미 갖고 있던 말을 살렸을 뿐이다 ─────────────────
 * 아래 세 목록의 낱말은 전부 위 `KIDS_TOKENS`에 이미 있던 것이다. 지금까지는
 * "baby"도 "kid"도 똑같이 `KIDS` 한 값으로 환원돼서, 원문이 직접 "Baby"라고
 * 말하고 있는데도 그 말이 판정에 닿지 못했다(matching-2.0-regression-430632 §10-3).
 *
 * ── 우선순위의 근거(2026-09-14 카탈로그 전수 실측) ──────────────────────────
 * 같은 상품에 여러 말이 함께 붙는다. 그때 **더 구체적인 말**이 이긴다.
 * 사이즈 체계를 정답으로 놓고 두 카탈로그 22,251건을 세어 보면:
 *
 *   bobochoses.com   "baby"      개월형 140 · 연령형   0   → 100.0% 아기
 *                    "newborn"   개월형  33 · 연령형   0   → 100.0% 아기
 *                    "kid"       개월형   1 · 연령형 264   →  99.6% 아동
 *                    "children"  개월형 140 · 연령형 264   → **아기와 아동 둘 다에 붙는 우산말**
 *   junioredition.com "baby"     개월형 543 · 연령형  12   →  97.8% 아기
 *                    "kid"/"kids" 개월형  0 · 연령형 186   → 100.0% 아동
 *
 * 즉 "children"은 혼자서는 아동을 뜻하지 않는다(bobochoses.com의 아기 상품
 * 140건이 전부 이 말을 달고 있다). 그런데 그 140건은 **동시에 "baby"도 달고
 * 있어서**, BABY를 먼저 보는 것만으로 갈린다. 반대로 Smallable은 매장 자체가
 * "Fashion Baby / Fashion Children / Fashion Teen"으로 갈라져 있어 "Children"이
 * 그대로 아동을 뜻한다(실측 breadcrumb). 한 목록으로 두 판매처를 다 맞추는 방법이
 * 우선순위다.
 *
 * `toddler`는 어느 라인에도 넣지 않았다 — junioredition.com 96건 전부 사이즈
 * 라벨이 없어 아기인지 아동인지 **데이터가 말해주지 않는다**. 짐작으로 채우면
 * 그 짐작이 곧바로 보류(=SAME 차단)가 되므로 모르는 채로 둔다.
 */
export type AudienceLine = "BABY" | "CHILD" | "JUNIOR";

const BABY_LINE_TOKENS = normalizedWordSet(["baby", "babies", "newborn", "베이비"]);
const JUNIOR_LINE_TOKENS = normalizedWordSet(["junior", "주니어"]);
const CHILD_LINE_TOKENS = normalizedWordSet(["kid", "kids", "child", "children", "childrens", "아동", "키즈"]);

/**
 * 원문이 **직접 말한** 연령 라인만 돌려준다. 아무 말도 없으면 `null`이고,
 * `null`은 "아동 라인 어딘가"가 아니라 **모름**이다 — 호출부는 이 값이 양쪽 다
 * 있을 때만 무언가를 한다. 증거 없이 BABY/CHILD/JUNIOR를 채우지 않는다.
 */
export function resolveAudienceLine(signals: string[]): AudienceLine | null {
  const tokens = new Set(signals.flatMap((s) => tokenizeFactText(s)));
  for (const token of tokens) if (BABY_LINE_TOKENS.has(token)) return "BABY";
  for (const token of tokens) if (JUNIOR_LINE_TOKENS.has(token)) return "JUNIOR";
  for (const token of tokens) if (CHILD_LINE_TOKENS.has(token)) return "CHILD";
  return null;
}

/**
 * 성별은 **성인 표기가 양쪽에 다 있을 때만** 읽는다. 아동복의 boy/girl은 상품의
 * 성질이라기보다 매장의 진열 칸이라서(같은 유니섹스 티셔츠가 한 판매처에서는
 * Boy, 다른 곳에서는 Girl에 걸린다) 이걸로 충돌을 선언하면 진짜 동일상품이
 * 무더기로 떨어진다. 실측에서도 Smallable은 모든 아동 상품을 "Boy" 아래에 두고
 * 있었다.
 */
export type GenderGroup = "MALE" | "FEMALE";

const MALE_TOKENS = normalizedWordSet(["men", "man", "mens", "남성"]);
const FEMALE_TOKENS = normalizedWordSet(["women", "woman", "womens", "여성"]);

export function resolveAdultGender(signals: string[]): GenderGroup | null {
  const tokens = new Set(signals.flatMap((s) => tokenizeFactText(s)));
  for (const token of tokens) if (FEMALE_TOKENS.has(token)) return "FEMALE";
  for (const token of tokens) if (MALE_TOKENS.has(token)) return "MALE";
  return null;
}

/* ──────────────────── Evidence provenance(출처가 살아 있는 증거) ──────────────────── */

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE-DESC-EVIDENCE-01 — **같은 값이라도 «어디서 왔는지» 를 잃지 않는다**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이것은 판정 축이 아니다.** 증거를 «보존» 하는 자리이고, 늘어난 증거가
 *    그 자체로 SAME 을 만들지 않는다. 금지는 아래 셋이고 계약으로 잠겨 있다:
 * ```
 * ❌ description 이 풍부하다 → SAME        ❌ evidence 개수/점수 → SAME
 * ❌ BRAND + MODEL_CODE 가 둘 다 있다 → SAME
 * 🟢 허용 — 원문의 사실을 구조화해 **보존** 하고 그 **출처를 추적 가능** 하게 두는 것
 * ```
 *
 * 🔴 **왜 출처를 갈라야 하는가 — CEO 조서 C27 이 그 이유다**(2026-10-27):
 * ```
 * C27  「상세설명이 아닌 **상품명에** : 브랜드와 품번이 존재함」 → human SAME
 * ⟹ 같은 BRAND 값이라도 TITLE 에서 온 것과 DESCRIPTION 에서 온 것을 뭉개면
 *    「설명에 아무것도 없다」와 「상품명에 다 있다」가 **같은 모양** 이 된다.
 * ```
 */
/**
 * 🔵 **`IMAGE` 는 CORE-IMAGE-EVIDENCE-01 에서 «출처로만» 추가됐다**(2026-10-27).
 * ```
 * 🔴 「이미지가 있다」는 사실을 **출처를 달아 보존** 하는 것이 전부다.
 * ❌ 이미지 점수 · 유사도 · threshold · `IMAGE → SAME` · `IMAGE → DIFFERENT`
 * 🟢 그래서 이 타입이 늘어나도 **비교 함수는 여전히 이 칸을 읽지 않는다**(계약 P2).
 * ```
 */
export type EvidenceSource = "TITLE" | "DESCRIPTION" | "IMAGE";

/**
 * 🔴 Identity 축 — 기존 비교 축과 **이름이 대응** 한다(새 축을 만들지 않는다).
 *    🔴 그렇다고 이 칸이 비교에 **입력되는 것은 아니다** — 보존과 추적이 전부다.
 */
export const IDENTITY_EVIDENCE_AXES = [
  "BRAND",
  "MODEL_CODE",
  "PRODUCT_NAME",
  "FORM",
  "COLOR",
  "MATERIAL",
] as const;

/**
 * 🟡 **관측 전용 축**(CPO §10 — 「추출했다고 바로 matcher axis 로 승격하지 않는다」).
 *    추출 «가능성과 coverage» 만 재고, 판정에 **넣지 않는다**.
 *    🔴 이 배열이 그 경계를 기계로 읽을 수 있게 해 준다 — 계약이 이 목록을 돌려
 *       「이 축들이 비교 입력에 등장하지 않는다」를 단언한다.
 */
export const PROBE_EVIDENCE_AXES = [
  "FIT",
  "COMPOSITION",
  "SET",
  "OPTION_SKU",
  "IMAGE",
  /**
   * 🔵 CORE SPRINT 3 STEP 4-D — 사이즈 · 대상 연령/라인 · 상품군 경로(breadcrumb).
   * 🔴 **관측 전용** 으로만 더했다 — 판정 입력(IDENTITY 축) 승격 0 · 비교 함수는 이 칸을 읽지 않는다.
   *    (D2 의 Kids↔Adult 판정은 기존 AUDIENCE 비교 owner(cross-seller)가 따로 한다 — 이 칸으로 하지 않는다.)
   */
  "SIZE",
  "AUDIENCE",
  "CATEGORY",
] as const;

export type IdentityEvidenceAxis = (typeof IDENTITY_EVIDENCE_AXES)[number];
export type ProbeEvidenceAxis = (typeof PROBE_EVIDENCE_AXES)[number];
export type EvidenceAxis = IdentityEvidenceAxis | ProbeEvidenceAxis;

export interface EvidenceItem {
  /** 원문에서 읽은 값. 🔴 **추정해서 채우지 않는다** — 없으면 항목 자체가 없다. */
  value: string;
  source: EvidenceSource;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵 아래 셋은 **CORE-IMAGE-EVIDENCE-02 의 optional 확장** 이다(2026-10-27).
   *    🔴 전부 optional — 기존 항목/소비자는 **한 글자도 바뀌지 않는다**.
   * ══════════════════════════════════════════════════════════════════════════
   */
  /** 🔵 이 값이 **대표** 인가(이미지에서만 의미가 있다). 🔴 원본 목록은 버리지 않는다. */
  representative?: boolean;
  /** 🔵 비교용 **정규화 파생표현이 만들어졌는가**. 🔴 「정규화 전/후」를 혼동하지 않는 칸. */
  normalized?: boolean;
  /**
   * 🔵 파생표현 **식별자**(예: `d1:<normalizedDHash>:<r,g,b>`).
   * 🔴🔴 **binary 를 담지 않는다** — 이미지 자체는 `ProductFacts` 에 저장하지 않는다(CPO §9).
   * 🔴 이 값은 **판정 입력이 아니다** — 비교 함수는 `evidence` 를 읽지 않는다(계약 P2).
   */
  digest?: string;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵 CORE SPRINT 3 STEP 4-D — **증거의 정밀 위치 · 방법 · 원문 · 시각 · 기원**(전부 optional)
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴 `source`(TITLE·DESCRIPTION·IMAGE)는 **그대로** 다(계약 uied01 · cps1) — 그 셋은 «거친 갈래» 이고,
   *    정확히 «페이지의 어느 자리» 인지는 `location` 이 말한다. 기존 항목은 이 칸이 없어도 된다.
   * 🔴 이 칸들도 **비교 입력이 아니다**(계약 P2 그대로).
   */
  /** 🔵 정확한 자리 — 예: H1 · OG_TITLE · JSON_LD · BREADCRUMB · IMAGE_ALT · EMBEDDED_JSON · OPTION · URL. */
  location?: EvidenceLocation;
  /** 🔵 어떤 규칙으로 읽었는가(예: `json-ld:brand.name` · `label:Brand` · `alias:title`). */
  method?: string;
  /** 🔵 정규화 전 원문 조각(값과 같으면 생략). */
  raw?: string;
  /*
   * 🔴 항목별 시각 칸은 두지 않는다(계약 uied02 A-3 — 값별 시각을 지어내지 않는다).
   *    관측 시각은 «수집 한 번» 에 하나다 — 원상품은 페이지 증거 스냅샷(product-types),
   *    후보는 응답의 identityEvidence 시각이 그것이다.
   */
  /**
   * 🔵🔵 **이 값이 어디서 «확인» 됐는가.** 🔴 `SEARCH_SNIPPET` · `AI_ESTIMATE` 는 **실제 페이지 확인값이 아니다** —
   *    `resolveEvidenceStatus` 가 그 둘만 있는 축을 PRESENT 로 세지 않는다(SNIPPET_ONLY · AI_ESTIMATED).
   *    없으면(기존 항목) 「기원 미기록」이다 — 상태 계산에서 페이지 값으로 세지 않는다.
   */
  origin?: EvidenceOrigin;
}

/** 🔵 CORE SPRINT 3 STEP 4-D — 증거의 정밀 위치(공통 추출기가 원상품·후보 모두에 같은 어휘로 적는다). */
export type EvidenceLocation =
  | "PRODUCT_TITLE"
  | "HTML_TITLE"
  | "H1"
  | "OG_TITLE"
  | "OG_DESCRIPTION"
  | "META_DESCRIPTION"
  | "META_BRAND"
  | "JSON_LD"
  | "DESCRIPTION_BODY"
  | "BREADCRUMB"
  | "IMAGE_ALT"
  | "IMAGE_URL"
  | "EMBEDDED_JSON"
  | "OPTION"
  | "URL";

/** 🔵 증거가 확인된 곳 — 실제 페이지 · 검색 snippet · AI 추정. 🔴 셋을 섞지 않는다. */
export type EvidenceOrigin = "PAGE" | "SEARCH_SNIPPET" | "AI_ESTIMATE";


/**
 * 🔵🔵 CORE SPRINT 3 STEP 4-D — **속성 단위 상태**(값이 «왜 없는지» 를 가른다).
 *   PRESENT_AND_CAPTURED  실제 페이지에서 값 하나(정규화 후 같은 값)를 읽었다
 *   AMBIGUOUS             실제 페이지에서 서로 다른 값이 둘 이상 — 🔴 지우지 않고 전부 보존한다
 *   SOURCE_ABSENT         페이지를 받았고, 그 속성을 담을 자리 자체가 없었다
 *   COLLECTOR_MISSED      페이지에 그 속성의 자리(예: JSON-LD brand 키)는 있었는데 값을 읽지 못했다
 *   NOT_FETCHED           페이지를 받지 못했다(수집 실패) — 🔴 「없다」가 아니다
 *   SNIPPET_ONLY          검색 snippet 에서만 보였다 — 🔴 페이지 확인값 아님
 *   AI_ESTIMATED          AI 추정만 있다 — 🔴 페이지 확인값 아님
 */
export type EvidenceAttributeStatus =
  | "PRESENT_AND_CAPTURED"
  | "AMBIGUOUS"
  | "SOURCE_ABSENT"
  | "COLLECTOR_MISSED"
  | "NOT_FETCHED"
  | "SNIPPET_ONLY"
  | "AI_ESTIMATED";

/**
 * 🔴 축마다 **배열** 인 이유 — 같은 축을 TITLE 과 DESCRIPTION 이 **둘 다** 말할 수 있고
 *    (C05 는 설명에, C27 은 상품명에, C06 은 설명에 품번이 있다), 하나만 남기면
 *    남기지 않은 쪽의 출처가 **그 순간 사라진다**. 보존이 목적이므로 둘 다 담는다.
 * 🔴 축이 없으면 키 자체가 없다 — 빈 배열로 「찾아봤지만 없다」를 적지 않는다.
 */
export type ProductEvidence = Partial<Record<EvidenceAxis, EvidenceItem[]>>;

/* ───────────────────────────── 상품 사실 묶음 ───────────────────────────── */

/**
 * 한 판매처의 한 상품에 대해 **원문에 실제로 있던 사실만** 담는다. 없는 값은
 * null이고, 비교하는 쪽은 null을 "다름"이 아니라 "근거 없음"으로 읽는다.
 */
export interface ProductFacts {
  /** 비교에는 쓰지 않는다 — 쌍의 계산 순서를 고정하는 열쇠로만 쓴다(방향 대칭). */
  sourceUrl: string;
  urlSlug: string | null;
  brand: string | null;
  /**
   * 브랜드가 부여한 품번(Article/Product code, 예: B226AC114). 판매처가 스스로
   * 붙인 재고번호와 **절대 같은 칸에 넣지 않는다** — 그 둘을 섞은 것이 "SKU가
   * 다르니 다른 상품"이라는 틀린 규칙의 출발점이었다.
   */
  brandModelCode: string | null;
  /** 판매처 자신의 SKU(Smallable AAA1804922 등). 판정에 쓰지 않고 보존만 한다. */
  sellerSku: string | null;
  title: string;
  /** 브랜드/색상/소재 낱말을 걷어낸 핵심 상품명 토큰. 그 셋은 각자 별도 축으로
   * 이미 세고 있어서, 제목에 남겨두면 같은 근거를 두 번 세게 된다. */
  coreTitleTokens: string[];
  categoryText: string | null;
  colorText: string | null;
  materialText: string | null;
  fitText: string | null;
  ageRangeText: string | null;
  sizeLabels: string[];
  /** breadcrumb 조각, 상품 태그 등 대상 연령/성별을 읽을 수 있는 원문 조각들. */
  audienceSignals: string[];
  imageUrls: string[];
  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **Evidence Layer — 판매처가 적어 둔 상품 상세설명 «원문»**
   *      (CORE-SAME-SPRINT-03 · CPO 정식화 2026-10-26)
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **이 칸은 «판정 축» 이 아니다.** 증거 추출기들이 읽는 **raw text 저장소** 다.
   * ```
   * ❌ description 이 «있다» → SAME        ❌ description «유사도» → SAME
   * ❌ 길이/존재를 축 점수로 쓴다            ❌ 새 DESCRIPTION axis / blocker / conflict
   * 🟢 허용 — 이 원문에서 **이미 있는 축의 증거**(예: 품번)를 뽑아 공급하는 것
   * ```
   *
   * 🔴 **Contract A — 후보측 전용이다.** 원상품 설명을 후보 증거로 쓰지 않는다.
   * 🔴 **Contract B — `materialText` 와 «의미가 다르다».**
   *    `materialText` 는 **소재 축(`compareMaterial`)의 입력** 이고 이 칸은 **설명 원문** 이다.
   *    🔴 그래서 둘을 서로의 alias 로 쓰지 않는다(`description ?? materialText` **금지**).
   *    🟡 다만 `productFactsFromShopifyProduct` 는 **역사적으로** 소재 조성이 파싱될 때
   *       `materialText` 에 설명문 전문을 담아 왔다(`seller-facts.ts` 의 `material`).
   *       🔴 그 칸을 좁히는 것은 **`compareMaterial` 의 입력 변경** 이라 이 Sprint 범위가
   *          아니다(CPO §5 「material axis 변경 0」) ⟹ **별도 CPO 판정 사안** 으로 남긴다.
   * 🔴 **Contract C — 부재가 «정상» 이다.** 없으면 `null`/생략이고 **추정해서 채우지 않는다.**
   *    HTML 일반 경로는 **일부러 비운다**(거짓 MATERIAL blocker 실측 · `productFactsFromListing`).
   * 🔴 **Contract D — optional 이다.** 기존 생성 지점에 breaking change 를 만들지 않는다.
   */
  description?: string | null;
  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **출처가 살아 있는 구조화 증거**(CORE-DESC-EVIDENCE-01 · 2026-10-27)
   * ════════════════════════════════════════════════════════════════════════════
   *
   * `title` 과 `description` 이라는 **두 원문** 에서 읽은 사실을 축별로 담고,
   * 각 항목이 **어느 원문에서 왔는지** 를 같이 들고 있다(`ProductEvidence`).
   *
   * 🔴 **Contract P1 — optional 이다.** 기존 생성 지점 어디에도 breaking change 가 없다
   *    (`description` 이 그랬던 것과 같은 모양 · 계약 D).
   * 🔴 **Contract P2 — 비교 입력이 아니다.** `compareCrossSellerProducts` ·
   *    `compareModelCode` · `deriveMatchTruth` · `priceTierFromLink` 는 이 칸을
   *    **읽지 않는다**. 늘어난 증거가 verdict 를 바꾸면 그것은 **실패** 다.
   * 🔴 **Contract P3 — 기존 칸을 덮지 않는다.** `brand` · `brandModelCode` ·
   *    `colorText` · `materialText` 의 값과 의미는 **한 글자도 바뀌지 않는다**.
   *    증거는 그 칸들 **옆에** 선다(side-by-side).
   * 🔴 **Contract P4 — 부재가 정상이다.** 못 읽으면 축 키가 **없다**(빈 배열 아님).
   */
  evidence?: ProductEvidence | null;
  /**
   * 🔵🔵 CORE SPRINT 3 STEP 4-D — **속성 단위 상태**(`resolveEvidenceStatus` 산출 · optional).
   * 🔴 페이지 증거를 실제로 모은 경로에서만 선다 — 없으면 「상태를 계산한 적 없다」(기존 행·기존 경로).
   * 🔴 **비교 입력이 아니다**(계약 P2) — 판정은 이 칸을 읽지 않는다.
   */
  evidenceStatus?: Partial<Record<EvidenceAxis, EvidenceAttributeStatus>> | null;
}

const TITLE_STOPWORDS = normalizedWordSet(["the", "an", "for", "and", "with", "by", "in", "of", "et", "le", "la"]);
const SEASON_CODE_RE = /^(ss|aw|fw|pe)\d{2}$/i;
const SIZE_LIKE_RE = /^\d{1,3}(y|m|cm|호)$/i;

/**
 * 핵심 상품명 토큰을 만든다. 브랜드/색상/소재 낱말과 시즌코드·사이즈 토큰을
 * 걷어낸다 — 남는 것이 "이 상품을 다른 상품과 구별하는 말"이다.
 *
 * 실측으로 확인한 효과: Smallable "Bobo Choses Zipped Sweat Organic Cotton |
 * Heather grey"에서 브랜드/색상/소재를 빼면 ["zipped","sweat"]만 남고, Bobo
 * 공식몰 "Bobo Choses Bolder half zipped sweatshirt"에서는 ["bolder","half",
 * "zipped","sweatshirt"]가 남는다. 공유 토큰 "zipped"는 우연이 아니라 실제로
 * 이 상품을 가리키는 말이다.
 */
export function buildCoreTitleTokens(
  title: string,
  noiseSources: (string | null | undefined)[],
): string[] {
  const noise = new Set<string>();
  for (const source of noiseSources) {
    if (!source) continue;
    for (const token of tokenizeFactText(source)) noise.add(token);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokenizeFactText(title)) {
    if (noise.has(token) || TITLE_STOPWORDS.has(token)) continue;
    if (SEASON_CODE_RE.test(token) || SIZE_LIKE_RE.test(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

/** URL의 마지막 경로 조각. Shopify(`/products/handle`)도 Smallable
 * (`/product/{slug}-{id}`)도 같은 방식으로 동작한다. */
/**
 * 🔴🔴 WU-095 — match.ts / product-identity.ts 의 `extractSlug` 와 **같은 가드**.
 *    🟢 이 함수의 소비처(`sameSellerDistinctListing` · `slugCarriesCode` ·
 *    dedupe key · `extractCodeLikeSlugSegment`)에서는 **결과가 바뀌지 않는다** —
 *    「둘 다 "1" 로 같다」와 「둘 다 null」이 **같은 분기** 로 떨어진다.
 *    🔴 그래도 같이 고치는 이유는 **셋이 같은 개념** 이기 때문이다.
 */
const SLUG_IS_NUMERIC_ONLY = /^\d+$/;

export function extractUrlSlug(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1];
    if (!last) return null;
    const slug = normalizeFactText(last.replace(/\.html$/i, ""));
    /** 🔴 WU-095 — 숫자만이면 **식별 신호로 쓰지 않는다**(null = 「모른다」). */
    if (!slug || SLUG_IS_NUMERIC_ONLY.test(slug)) return null;
    return slug;
  } catch {
    return null;
  }
}

/* ─────────────────────── 브랜드 품번(원문이 그렇게 부른 것만) ─────────────────────── */

/**
 * 설명문이 스스로 "Product code" / "Article code"라고 이름 붙인 값만 뽑는다.
 *
 * 정규식은 packages/crawler/description-facts.ts에 있던 것을 그대로 옮겨 왔고,
 * 그쪽은 이제 이 함수에 위임한다. 같은 개념의 정규식이 저장소 안에 이미 두 벌
 * 있었는데(description-facts, comparison-search/product-identity) 세 벌째를
 * 만들지 않기 위해서다. 실측 근거: junioredition.com "Product code B126AH013
 * SS26 Made in China.", PèPè "Article code: 01195-VERNICE-NERO."
 */
/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **MI-DESCRIPTION-EVIDENCE-01 1차 — 라벨 사전을 다국어로 넓힌다**(CPO 승인 2026-11-08)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **왜 이 함수인가** — 이것이 **원상품·후보 공통 owner** 다(실측):
 * ```
 * 원상품  product-identity-dna.ts:213 resolveBrandModelCode · :473 identityDnaFromFields
 * 후보    seller-facts.ts:247 · :536 · product-evidence.ts(Evidence 축)
 * ⟹ 🟢 국내/해외 분기 **0** · 여기 한 곳을 넓히면 **양쪽에 동시 적용** 된다
 * ```
 * 🔴 **그래서 두 벌째 추출기를 만들지 않았다**(이 파일 머리 주석의 「세 벌째 금지」 원칙 유지).
 *
 * ── 🔵 CPO 승인 라벨 11 ────────────────────────────────────────────────────
 * ```
 * Product code · Article code · Model code · Manufacturer code ·
 * Manufacturer product number · MPN · Valmistaja tootenumber ·
 * 품번 · 모델번호 · 상품코드 · 제조사 품번
 * ```
 * 🔴 **실측 근거** — `Model code: B226AC010`(S1-1 · CEO 조서) ·
 *    `Valmistaja tootenumber B226AC009`(S2-1 · CEO 조서 · 에스토니아어).
 *    🟢 둘 다 `docs/CEO-GT-LEDGER-2026-11-08.md` 에 **원문 그대로** 보존돼 있다.
 *
 * 🔴🔴 **`상품번호` 를 넣지 «않았다»** — 한국 쇼핑몰이 **자기 진열 번호** 에 쓰는 말이고
 *    기존 계약(`core-2j-identity-field-purity.test.ts:497`)이 그 위험을 이미 잠갔다.
 *    🔴 CPO 승인 목록에도 없다 — **임의로 더하지 않는다**.
 */
/**
 * 🔴🔴 **라틴 라벨과 한글 라벨을 «갈라서» 둔다 — 단어 경계 규칙이 다르다.**
 * ```
 * 라틴  `\b` 가 **필요하다** — 없으면 `mpn` 이 낱말 «안» 에서 걸린다(예: "cha**mpn**ut")
 * 한글  `\b` 를 붙이면 **매치가 안 된다** — JS `\w` 는 `[A-Za-z0-9_]` 뿐이라
 *       한글↔한글 사이에는 경계가 **없다**(「제조사품번」 앞에서 `\b` 가 실패한다)
 * ```
 * 🔴 1차 구현에서 `\b` 를 **전부 뺐다가** 이 둘을 동시에 틀렸다 — 갈라서 고쳤다.
 * 🔴 긴 라벨을 **먼저** 둔다(`manufacturer product number` 가 `manufacturer code` 보다 앞).
 */
const PRODUCT_CODE_LABELS_LATIN = [
  /** 🟢 기존 둘 — 실측 근거는 위 주석(junioredition · PèPè). 순서를 바꾸지 않았다. */
  "product\\s+code",
  "article\\s+code",
  /** 🔵 신규 — CPO 승인 목록 그대로. */
  "manufacturer\\s+product\\s+number",
  "manufacturer\\s+code",
  "model\\s+code",
  "valmistaja\\s+tootenumber",
  "mpn",
] as const;

const PRODUCT_CODE_LABELS_HANGUL = ["제조사\\s*품번", "모델번호", "상품코드", "품번"] as const;

/**
 * 🔴 **전역 플래그를 쓰므로 매번 새로 만든다**(`lastIndex` 공유 사고 방지 ·
 *    `model-code-from-detail.ts:44` 와 같은 이유).
 * 🔴 값 모양은 **기존과 동일** 하다 — `[A-Za-z0-9][A-Za-z0-9-]{2,29}`.
 *    느슨하게 하지 않았다(그러면 일반 낱말이 들어온다).
 * 🟢 구분자에 한글 조사용 공백·콜론만 허용한다 — 기존 `[:\s]+` 그대로.
 */
const LABELED_PRODUCT_CODE_RE = (): RegExp =>
  new RegExp(
    `(?:\\b(?:${PRODUCT_CODE_LABELS_LATIN.join("|")})|(?:${PRODUCT_CODE_LABELS_HANGUL.join("|")}))` +
      `[:\\s]+([A-Za-z0-9][A-Za-z0-9-]{2,29})`,
    "gi",
  );

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **1차 구현에서 「숫자만이면 버린다」를 넣었고 «회귀 7건» 이 그것을 잡았다**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * ```
 * 내가 넣은 것   CODE_IS_NUMERIC_ONLY = /^\d+$/  → 숫자만인 값을 버린다
 * 🔴 깨진 것     PèPè 실제 품번 **`01325`** 가 죽었다(identifier-safety 등 **7건 FAIL**)
 *               ⟹ `expected null to be '01325'` · 하류에서 `SAME → PRESUMED_SAME`
 * 🔴 내 오류     `SLUG_IS_NUMERIC_ONLY`(WU-095)는 **URL slug** 규칙이다 —
 *               판매처가 만든 경로 조각에만 적용되고 **원문이 라벨로 선언한 품번** 에는
 *               적용되지 않는다. 🔴 **그 규칙을 과잉 일반화했다.**
 * ```
 * 🟢 그래서 **숫자 품번을 허용** 하고, CPO 음성대조 ①(「가격 `N원` 승격 금지」)은
 *    **통화 꼬리표** 로만 막는다 — 좁고 근거가 있는 조건이다.
 * 🔴 「일반 숫자 승격 금지」는 **라벨 요구가 이미 담당** 한다(라벨 없이는 아무것도 안 나온다).
 */
/**
 * 🔴 1차에 `^(?:원|₩|won\b)` 로 써서 **앞 공백을 놓쳤다**(`"Model code 88000 won"` 통과).
 * 🟢 `\s*` 를 넣어 고쳤다. 🔴 `won\b` 의 경계는 유지한다 — 그래야 「wonderful」을 오차단하지 않는다.
 *
 * 🔵🔵 **D-CODE-M 통합**(CPO v4 PART 4 · 2026-12-12) — 위 소유자 구현을 기준으로 하고
 *    **이 상수 한 줄만** 바꿨다. 🔴 라벨 사전 · 라벨↔값 관계 · 숫자형 품번 보존 ·
 *    Contract M 은 **한 글자도 바꾸지 않았다**.
 * ```
 * 통화 표현 13     ₩ 원 won krw · usd $ · eur € · jpy ¥ · gbp £ · cny   (통화 6종)
 * 원(?![가-힣])    🔴🔴 **양쪽 구현에 있던 오탐을 막는다** — `88000 원산지 한국` · `원가`
 *                 뒤가 한글로 이어지면 통화가 아니다 ⟹ 정상 품번을 살린다.
 * ISO\b           `won\b` 와 같은 이유다 — 낱말 «안» 에서 걸리지 않게 한다(`usd` ↔ `usdollar`).
 * [ \t\u00a0]{0,2}  🔴 `\s*` 를 **수평 공백 2개** 로 좁혔다 — `\s` 는 개행을 포함해서
 *                 `Article code: 01325` 다음 줄의 `EUR 120` 까지 통화로 읽고 **정상 품번을 죽인다**.
 *                 통화 목록을 넓히는 만큼 그 위험이 커지므로 같이 좁혔다.
 *                 🟢 `&nbsp;`(U+00A0)는 살린다 — 페이지 원본에 실제로 온다.
 * ```
 * 🔴 **넣지 않은 것** — `cad\b` 는 `cadet`·`cadmium` 오탐 근거를 재지 않았으므로 제외했다.
 *    풀어 쓴 통화어(`euro`·`dollar`)도 **미측정이라 넓히지 않았다**.
 */
const CODE_FOLLOWED_BY_CURRENCY =
  /^[ \t\u00a0]{0,2}(?:₩|원(?![가-힣])|won\b|krw\b|usd\b|eur\b|jpy\b|gbp\b|cny\b|\$|€|¥|£)/i;

/** 🔵 라벨 ↔ 값의 **관계를 보존** 한다(CPO 요구 3). 🔴 기존 반환 계약은 아래에서 유지한다. */
export interface LabeledProductCode {
  /** 원문이 쓴 라벨(소문자 정규화 전 **원문 그대로**). */
  label: string;
  /** 추출된 코드(원문 그대로 · trim 만). */
  value: string;
}

/**
 * 🔵 라벨과 값을 **짝으로** 돌려준다. 🔴 지어내지 않는다.
 *
 * 🔴🔴 **Contract M — 값이 둘 이상 «서로 다르면» 고르지 않는다**(CPO 요구 「복수·충돌 시
 *    임의 선택 금지」). `recoverModelCodeFromDetail` 의 Contract C 와 **같은 원칙** 이다.
 *    🟢 같은 값이 여러 라벨로 반복되는 것은 **충돌이 아니다**(중복 제거 후 1개면 채택).
 */
export function extractLabeledProductCodes(text: string | null | undefined): LabeledProductCode[] {
  if (!text) return [];
  const out: LabeledProductCode[] = [];
  const re = LABELED_PRODUCT_CODE_RE();
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const value = m[1]?.trim();
    if (!value) continue;
    /**
     * 🔴 **가격 방어** — 값 바로 뒤가 통화 표시면 그것은 품번이 아니다(`상품코드 88000원`).
     * 🟢 숫자 품번 자체는 **허용** 한다(PèPè `01325` 가 실제 품번이다 · 위 주석 참고).
     */
    if (CODE_FOLLOWED_BY_CURRENCY.test(text.slice(m.index + m[0].length))) continue;
    /** 🟢 라벨 원문은 매치 전체에서 값 부분을 떼어 낸 앞머리다. */
    const label = m[0].slice(0, m[0].length - (m[1]?.length ?? 0)).replace(/[:\s]+$/, "").trim();
    out.push({ label, value });
  }
  return out;
}

export function extractLabeledProductCode(text: string | null | undefined): string | null {
  const found = extractLabeledProductCodes(text);
  if (found.length === 0) return null;
  const distinct = [...new Set(found.map((f) => f.value.toUpperCase()))];
  /** 🔴 Contract M — 서로 다른 값이 둘 이상이면 **null**(지어내지 않는다). */
  if (distinct.length !== 1) return null;
  /** 🟢 원문 표기를 그대로 돌려준다(대문자로 바꾸지 않는다 — 기존 계약). */
  return found[0]!.value;
}

/**
 * 브랜드 공식몰이 URL 앞머리에 품번을 그대로 붙여두는 경우만 읽는다(실측:
 * bobochoses.com `b226ac114-bobo-choses-bolder-half-zipped-sweatshirt`).
 *
 * 첫 조각만 본다. 뒤쪽 조각까지 훑으면 상품명 안의 숫자(사이즈/연도)를 품번으로
 * 오인한다. 그리고 판매처 재고번호가 여기 걸리지 않는지가 중요한데, 실측한 두
 * 형태 모두 안전하게 빠진다 — Smallable 슬러그의 첫 조각은 "bobo"(숫자 없음),
 * 마지막 조각은 "430701"(글자 없음)이라 어느 쪽도 조건을 못 넘는다.
 *
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 CORE-2K(CPO 결정, 2026-10-24) — **바로 위 문단의 약속이 깨져 있었다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 「판매처 재고번호가 여기 걸리지 않는다」는 전제가 **실측으로 반증됐다**:
 * ```
 * kids21.com  /products/**700005621lbl**  → 승격 `700005621LBL`
 *   🔴 숫자 9자리 뒤에 `lbl` 이 붙어 「글자도 있고 숫자도 있다」를 통과한다
 *   ⟹ `compareModelCode("B226AC009", "700005621LBL")` = **conflict**
 *   ⟹ 🔴 **human SAME 후보가 CONFLICT 로 떨어진다**(CORE-2J 실측)
 *   ⟹ 🔴 그리고 그 칸이 채워져 `match.ts` 의 **확인 경로(`=== null`)가 돌지 않는다**
 * ```
 *
 * 🔴 고치는 것은 **「품번이 아닌 값을 품번으로 넣는 것」** 하나다. `conflict` 자체는
 *    **정상적인 안전장치** 이므로 건드리지 않는다(CPO 명시) — 그래서 「다른 상품의
 *    공식 품번」(`junioredition B226AB040`)은 **그대로 남아 conflict 를 유지한다**.
 *
 * 🟢 판별축을 **지어내지 않았다** — WU-071 이 **이미 측정하고 보류** 해 둔 그 축이다:
 *    「승격 13건에서 **진짜 품번은 전부 글자 시작 · 샵 SKU 는 전부 숫자 시작**
 *     (N=13 · 잃는 것 0)」. 🔴 WU-072 가 그것을 「효과 0」으로 REJECT 했지만 그때의
 *    목적은 **recall** 이었다. 이번 목적은 **Identity field purity** 이고 CPO 가
 *    「SAME 회복 0 이어도 PASS」라고 명시했다 — **같은 축, 다른 질문** 이다.
 *
 * 🔴 **데이터 모델을 넓히지 않았다**(CPO 명시). 「판매처가 스스로 `sku` 칸에 적은 값과
 *    같은가」로 판별하는 길도 있었지만 `ShopifyProductLike` 에 **`sku` 칸이 없어서**
 *    그것은 타입 확장을 요구한다 ⟹ 채택하지 않았다.
 *
 * 🔴 **정규화는 한 글자도 바꾸지 않았다** — `226AC009 → B226AC009` 보정 **없음**.
 */
const MIN_SLUG_CODE_LENGTH = 6;
const MAX_SLUG_CODE_LENGTH = 20;

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 ROOTCAUSE-FIX-01 §4 — **제목에 버젓이 있는 품번을 읽는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 실측(E2E-ROOTCAUSE-01) — `littleluna.co.kr` 제목이
 *    `[메인스토리]  AW26MS185 - Bubble Sweatshirt - Grey Melange 8Y` 인데
 *    `brandModelCode` 가 **null** 이었다. 생산자가 ⒜ 설명문 라벨 ⒝ URL slug
 *    둘뿐이고 **제목을 보지 않았기** 때문이다(그 slug 는 한글이 섞여 ⒝ 도 실패).
 *
 * ── 🟢 **새 규칙을 만들지 않는다 — 아래 slug 축의 모양 규칙을 그대로 쓴다** ──
 * ```
 * 길이 6~20 · 영숫자만 · 글자와 숫자를 **둘 다** 포함 · **숫자로 시작하지 않는다**
 * ⟹ `8Y`(2자) · `FW26`(4자) · `26`(숫자 시작) 이 **구조적으로** 빠진다
 * ```
 * 🔴 **가장 긴 후보 하나** 만 쓰고 **동률이면 만들지 않는다**(모르면 UNKNOWN).
 * 🔴 한글·괄호 토큰은 영숫자 규칙에서 애초에 빠진다.
 * 🔴 **이 함수는 우선순위를 정하지 않는다** — 그 순서는 `resolveBrandModelCode` 가 갖는다.
 */
export function extractCodeLikeTitleToken(title: string | null | undefined): string | null {
  if (!title) return null;
  const hits = title
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .filter((t) => t.length >= MIN_SLUG_CODE_LENGTH && t.length <= MAX_SLUG_CODE_LENGTH)
    .filter((t) => /[A-Za-z]/.test(t) && /[0-9]/.test(t))
    .filter((t) => !/^[0-9]/.test(t))
    /**
     * 🔴🔴 **숫자가 하나뿐이면 품번이 아니다**(ROOTCAUSE-FIX-02 STEP 1 실측).
     *
     * 1차 구현이 `Sergio Tacchini Men's Magro Long **Sleeve1**` 에서 **`SLEEVE1`** 을
     * 품번으로 뽑았다 — 제목 오타/변형이 만든 「단어 + 숫자 하나」 모양이다.
     * 🔴 CPO Case D 가 막으려던 바로 그 부류인데 내 1차 규칙이 놓쳤다.
     *
     * 🟢 **사전을 만들지 않는다** — 실제 품번은 숫자를 **여럿** 쓴다
     *    (`AW26MS185` 5개 · `B226AC009` 6개). `SLEEVE1` 은 **1개** 다.
     * 🔴 대가 — 숫자가 **정확히 하나** 인 진짜 품번은 놓친다. 🟢 그 방향이
     *    「모르면 UNKNOWN」이고, 거짓 품번은 **충돌로 오판** 을 만든다.
     */
    .filter((t) => (t.match(/[0-9]/g) ?? []).length >= 2);
  if (hits.length === 0) return null;
  const max = Math.max(...hits.map((t) => t.length));
  const longest = hits.filter((t) => t.length === max);
  /** 🔴 **동률이면 고르지 않는다** — 둘 중 하나를 찍는 순간 그것이 추측이다. */
  if (longest.length !== 1) return null;
  return longest[0]!.toUpperCase();
}

export function extractCodeLikeSlugSegment(slug: string | null | undefined): string | null {
  if (!slug) return null;
  const first = slug.split("-").filter(Boolean)[0];
  if (!first) return null;
  if (first.length < MIN_SLUG_CODE_LENGTH || first.length > MAX_SLUG_CODE_LENGTH) return null;
  if (!/^[a-z0-9]+$/.test(first)) return null;
  if (!/[a-z]/.test(first) || !/[0-9]/.test(first)) return null;
  /**
   * 🔴 **숫자로 시작하면 판매처 재고번호다** — 공식 품번은 브랜드 코드로 시작한다.
   *    모르는 것을 품번으로 적지 않고 **`null`(UNKNOWN)** 로 둔다(CPO 「모르면 UNKNOWN」).
   */
  if (/^[0-9]/.test(first)) return null;
  return first.toUpperCase();
}
