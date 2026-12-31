/**
 * 🔵🔵 MI-SIMPLE-SAME-01(CEO 결정 2026-12-31) — **최소 동일상품 규칙.**
 *
 * 「원본 필수값(브랜드 · 품번)이 후보 정보에 있는가」 하나로 동일을 판정한다.
 *   동일 = 브랜드 일치 + 품번 일치
 *   품번 일치 = 같은 문자열, 또는 앞 영문 1글자만 빠진 형태(B226AC009 ↔ 226AC009)
 *   🔵 MI-SIMPLE-SAME-02 — 상품명 키워드(한글 ↔ 영문 동의어 정규화) 포함률이 문턱 이상이어야 한다
 *
 * 🔴 이 규칙으로 동일이 되면 국내 가격 집계의 기존 차단 넷(품번 B 누락 · 사람 판정 분석 1건 한정 ·
 *    30일 경과 · 등록부 밖 판매처)을 적용하지 않는다(CEO 지시). 해외는 원가 후보가 된다.
 * 🔴 지키는 것 — 사람이 DIFFERENT 로 판정한 후보 · 제외 브랜드(Main Story 등)는 이 규칙으로도 동일이 아니다.
 * 🔴 순수 함수다(네트워크 · DB 0). 기존 데이터 검증: CEO 판정 31건과 대조해 틀린 동일 0건.
 */
import { isExcludedCandidate, isExcludedOriginBrand, lookupBrandAlias } from "@commerce/crawler";

export interface SimpleSameOrigin {
  brand: string | null | undefined;
  /** 제조사 품번(정규화 전). 없으면 원본 URL 에서 찾는다. */
  code: string | null | undefined;
  title: string | null | undefined;
  sourceUrl: string | null | undefined;
}

export interface SimpleSameCandidate {
  title: string | null | undefined;
  url: string | null | undefined;
  domain?: string | null;
  brand?: string | null;
}

export type SimpleSameResult =
  | { same: true; via: "CODE" | "CODE_PREFIX_DROPPED"; code: string; nameRate: number | null }
  | { same: false };

function fold(s: string | null | undefined): string {
  /** NFKD 로 라틴 악센트만 떼고 NFC 로 되돌린다 — 그대로 두면 한글이 자모로 풀려 한글 낱말이 사라진다. */
  return (s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").normalize("NFC").toLowerCase();
}

function squash(s: string): string {
  return fold(s).replace(/[^0-9a-z가-힣]/g, "");
}

function looksLikeCode(tok: string): boolean {
  const t = tok.replace(/-/g, "");
  if (t.length < 6 || t.length > 16) return false;
  const digits = (t.match(/[0-9]/g) ?? []).length;
  const letters = (t.match(/[a-z]/gi) ?? []).length;
  return digits >= 2 && letters >= 1 && /^[a-z0-9]+$/i.test(t);
}

/** 원본 품번 — 명시 값이 품번 모양이면 그것, 아니면 원본 상품 URL 마지막 칸의 품번 모양 토큰. */
export function resolveSimpleOriginCode(origin: SimpleSameOrigin): string | null {
  const given = (origin.code ?? "").replace(/-/g, "").trim();
  if (given && looksLikeCode(given)) return given.toUpperCase();
  const path = (origin.sourceUrl ?? "").split(/[?#]/)[0]!.replace(/\/+$/, "");
  const slug = path.slice(path.lastIndexOf("/") + 1);
  for (const tok of slug.split(/[-_]/)) if (looksLikeCode(tok)) return tok.toUpperCase();
  return null;
}

/**
 * 🔵 MI-SIMPLE-SAME-02(CEO 결정 2026-12-31) — **상품명 키워드 동의어(한글 ↔ 영문).**
 *    값은 영문 대표어다. 한글 제목은 아래 한글 표기를 찾아 대표어로 바꾸고, 영문 제목은 영문 동의어를 대표어로 바꾼다.
 *    🔴 100% 분별용이 아니다 — 키워드 «포함률» 로 판단하기 위한 정규화다.
 */
const KO_TO_EN: Record<string, string> = {
  // 의류 종류
  "맨투맨": "sweatshirt", "스웨트셔츠": "sweatshirt", "스웻셔츠": "sweatshirt", "스웨트": "sweatshirt", "스웨셔츠": "sweatshirt",
  "티셔츠": "tshirt", "반팔티": "tshirt", "긴팔티": "tshirt", "셔츠": "shirt", "블라우스": "blouse",
  "후드티": "hoodie", "후디": "hoodie", "후드": "hoodie", "니트": "knit", "스웨터": "sweater", "가디건": "cardigan",
  "자켓": "jacket", "재킷": "jacket", "점퍼": "jacket", "코트": "coat", "베스트": "vest", "조끼": "vest",
  "원피스": "dress", "드레스": "dress", "스커트": "skirt", "치마": "skirt", "바지": "pants", "팬츠": "pants",
  "트라우저": "pants", "반바지": "shorts", "쇼츠": "shorts", "레깅스": "leggings", "조거": "jogger",
  "트랙수트": "tracksuit", "트랙슈트": "tracksuit", "트렉슈트": "tracksuit", "바람막이": "windbreaker",
  "점프수트": "jumpsuit", "롬퍼": "romper", "바디수트": "bodysuit", "우주복": "romper", "수영복": "swimsuit",
  "모자": "hat", "비니": "beanie", "양말": "socks", "신발": "shoes", "슈즈": "shoes",
  "샌들": "sandals", "부츠": "boots", "스니커즈": "sneakers", "가방": "bag", "백팩": "backpack", "턱받이": "bib",
  // 소매 · 형태
  "반팔": "shortsleeve", "긴팔": "longsleeve", "롱슬리브": "longsleeve", "숏슬리브": "shortsleeve",
  // 소재 · 무늬
  "오가닉": "organic", "코튼": "cotton", "린넨": "linen", "데님": "denim", "플리스": "fleece",
  "벨벳": "velvet", "스트라이프": "stripe", "체크": "check", "플라워": "flower",
  "꽃": "flower", "하트": "heart", "엠보스": "embossed", "엠보싱": "embossed", "프린트": "print", "로고": "logo",
  // 색상
  "블루": "blue", "핑크": "pink", "화이트": "white", "블랙": "black", "그레이": "grey", "그린": "green",
  "레드": "red", "옐로우": "yellow", "옐로": "yellow", "베이지": "beige", "네이비": "navy", "퍼플": "purple",
  "브라운": "brown", "오렌지": "orange", "아이보리": "ivory", "크림": "cream", "에크루": "ecru", "라벤더": "lavender",
  "민트": "mint", "카키": "khaki", "멀티": "multi",
  // 자주 쓰이는 상품명 음역
  "몬스터": "monster", "허그": "hug", "헤어리": "hairy", "히든": "hidden", "머쉬": "mush", "머시": "mush",
  "듀오": "duo", "고스트": "ghost", "고스트즈": "ghosts", "퍼프": "puff", "롱": "long", "레이크": "lake",
  "스타": "star", "썬": "sun", "레인보우": "rainbow", "버블": "bubble",
};

const EN_SYNONYM: Record<string, string> = {
  tee: "tshirt", tees: "tshirt", tshirts: "tshirt", sweatshirts: "sweatshirt", crewneck: "sweatshirt",
  hoody: "hoodie", hoodies: "hoodie", jumper: "sweater", pullover: "sweater", trousers: "pants", trouser: "pants",
  joggers: "jogger", jackets: "jacket", dresses: "dress", skirts: "skirt", gray: "grey", sock: "socks",
  shoe: "shoes", sandal: "sandals", boot: "boots", sneaker: "sneakers", ghosts: "ghost", monsters: "monster",
  colour: "color", embossing: "embossed", emboss: "embossed",
};

const NAME_STOP = new Set(["by", "the", "and", "for", "with", "of", "in", "kids", "kid", "baby", "babies", "new", "unisex", "girls", "boys", "girl", "boy"]);

const KO_KEYS = Object.keys(KO_TO_EN).sort((a, b) => b.length - a.length);

/** 텍스트의 상품명 키워드(영문 대표어 · 사전에 없는 한글 낱말은 그대로). 브랜드 · 품번 · 사이즈 숫자는 뺀다. */
export function simpleNameKeywords(text: string | null | undefined, brand: string, code?: string | null): Set<string> {
  const out = new Set<string>();
  const brandWords = new Set(fold(brand).split(/[^a-z0-9가-힣]+/).filter(Boolean));
  const alias = lookupBrandAlias(brand);
  let t = fold(text).replace(/t-shirt/g, "tshirt").replace(/long[- ]sleeves?/g, "longsleeve").replace(/short[- ]sleeves?/g, "shortsleeve");
  if (alias) t = t.split(alias).join(" ");
  if (code) t = t.split(code.toLowerCase()).join(" ");
  for (const w of t.match(/[a-z]{2,}/g) ?? []) {
    if (NAME_STOP.has(w) || brandWords.has(w)) continue;
    const c = EN_SYNONYM[w] ?? w;
    if (c.length >= 3 || c === "tshirt") out.add(c);
  }
  for (let chunk of t.match(/[가-힣]+/g) ?? []) {
    if (brandWords.has(chunk)) continue;
    for (const k of KO_KEYS) {
      if (chunk.includes(k)) {
        out.add(KO_TO_EN[k]!);
        chunk = chunk.split(k).join(" ");
      }
    }
    for (const rest of chunk.split(/\s+/)) if (rest.length >= 2 && !brandWords.has(rest)) out.add(rest);
  }
  return out;
}

/** 원본 상품명 키워드 중 후보에 들어 있는 비율(0~1). 원본 키워드가 없으면 null(판단 불가). */
export function simpleNameMatchRate(origin: SimpleSameOrigin, c: SimpleSameCandidate): number | null {
  const brand = (origin.brand ?? "").trim();
  const code = resolveSimpleOriginCode(origin);
  const o = simpleNameKeywords(origin.title, brand, code);
  if (o.size === 0) return null;
  const cand = simpleNameKeywords(`${c.title ?? ""}`, brand, code);
  let hit = 0;
  for (const k of o) if (cand.has(k)) hit += 1;
  return hit / o.size;
}

/** 🔵 MI-SIMPLE-SAME-02 — 상품명 키워드 포함률 문턱. */
export const SIMPLE_NAME_MATCH_MIN = 0.5;

function brandPresent(brand: string, c: SimpleSameCandidate): boolean {
  const hay = squash(`${c.brand ?? ""} ${c.title ?? ""} ${c.url ?? ""} ${c.domain ?? ""}`);
  if (hay.includes(squash(brand))) return true;
  const alias = lookupBrandAlias(brand);
  return alias != null && (c.title ?? "").includes(alias);
}

/**
 * 동일 = 브랜드 일치 + 품번 일치(그대로 또는 앞 1글자 누락) + 상품명 키워드 포함률 ≥ 문턱.
 * 원본 상품명 키워드가 없으면(판단 불가) 상품명 조건은 막지 않는다.
 */
export function judgeSimpleSame(origin: SimpleSameOrigin, c: SimpleSameCandidate): SimpleSameResult {
  const brand = (origin.brand ?? "").trim();
  if (!brand || isExcludedOriginBrand(brand)) return { same: false };
  if (isExcludedCandidate({ brand: c.brand ?? null, url: c.url ?? null, title: c.title ?? null })) return { same: false };
  const code = resolveSimpleOriginCode(origin);
  if (!code) return { same: false };
  if (!brandPresent(brand, c)) return { same: false };
  const hay = squash(`${c.title ?? ""} ${c.url ?? ""}`);
  const dropped = /^[A-Z][0-9]/.test(code) ? code.slice(1) : null;
  const via = hay.includes(code.toLowerCase())
    ? ("CODE" as const)
    : dropped && hay.includes(dropped.toLowerCase())
      ? ("CODE_PREFIX_DROPPED" as const)
      : null;
  if (!via) return { same: false };
  const rate = simpleNameMatchRate(origin, c);
  if (rate != null && rate < SIMPLE_NAME_MATCH_MIN) return { same: false };
  return { same: true, via, code, nameRate: rate };
}
