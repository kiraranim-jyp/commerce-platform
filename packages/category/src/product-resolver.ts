import type { CanonicalProduct } from "@commerce/shared";

/**
 * Sprint A-2.5(Category Resolver 2.0) — CPO 지시: "Predict API 중심 → CartPilot
 * Resolver 중심"으로 뒤집는다. 지금까지는 상품명 텍스트 하나만 쿠팡
 * categorization/predict API에 던지고 그 결과를 그대로 믿었다 — 실측으로 확인된
 * 사고 사례(Veja 스니커즈 → 여성스니커즈, Eastpak 백팩 → 여성백팩, 아동 모자 →
 * Reading & Phonics)는 전부 "상품명만으로는 판단할 신호가 없거나(성별/연령),
 * predict API 자체가 잡화류에서 부정확한" 경우였다.
 *
 * 이 모듈은 CartPilot이 이미 갖고 있는 여러 신호(Breadcrumb/JSON-LD
 * category/URL 경로/브랜드/제목·설명 키워드)를 종합해서 "이 상품은 무엇인가"를
 * 먼저 판단하고, 그 판단으로 predict API에 보내는 질의문을 보정한다 — predict
 * API를 참고 신호 중 하나로 격하시키되, 실제 쿠팡 카테고리 코드를 만들어내는 건
 * 여전히 predict API 몫이다(코드를 지어내지 않는다는 원칙은 유지).
 */

export type AgeGroup = "baby" | "kids" | "teen" | "adult" | "unknown";
export type Gender = "girl" | "boy" | "women" | "men" | "unisex" | "unknown";

export interface ResolverEvidence {
  source: "breadcrumb" | "url" | "jsonld_category" | "brand" | "keyword";
  /** 사람이 읽는 근거 문구 — Trace Log/UI 판단근거 목록에 그대로 쓴다. */
  label: string;
}

export interface ProductSignals {
  ageGroup: AgeGroup;
  gender: Gender;
  productType: string | null;
  evidence: ResolverEvidence[];
  /** 🔵 CATEGORY-POLO-01 — 소매 길이. 상품명에서 읽을 수 있을 때만 있다(없으면 «모름»). */
  sleeve?: "long" | "short";
  /** 🔵 CATEGORY-POLO-01 — 카라(깃) 있는 상의(폴로·피케)일 때만 "collar". */
  neckline?: "collar";
}

/**
 * 🔵 CATEGORY-POLO-01(CEO 2027-01-01) — 「polo」를 그냥 「티셔츠」로 읽으면 반팔·카라 정보가
 * 사라진다. 롯데ON 에서 98점 동점 5개가 전부 「긴팔티/맨투맨」 아래였고 그중 라운드넥이
 * 자동 선택됐다(운영 실측 Sergio Tacchini Racchetto Polo). 채널 트리에는
 * 「반팔티셔츠 > 카라반팔티」가 있다 — 그걸 고르려면 소매·깃 신호가 필요하다.
 *
 * 🔴 상품명(+상품유형 태그)에서만 읽는다. 설명문은 「긴팔 상품과 코디」 같은 문장이 섞여
 *    다른 상품의 소매를 읽을 수 있다.
 * 🔴 브랜드명을 먼저 지운다 — 「Polo Ralph Lauren T-Shirt」의 polo 는 깃이 아니다.
 * 🔴 소매가 적혀 있지 않은 폴로는 «반팔» 로 본다 — 긴팔 폴로는 상품명에 long sleeve 를
 *    적는 것이 관례이고, 적혀 있으면 그쪽이 이긴다. 티셔츠(tee)는 추정하지 않는다.
 */
const LONG_SLEEVE_TERMS = ["long sleeve", "long-sleeve", "longsleeve", "긴팔", "긴소매"];
const SHORT_SLEEVE_TERMS = ["short sleeve", "short-sleeve", "shortsleeve", "반팔", "반소매"];
const COLLAR_TERMS = ["polo", "pique", "piqué", "폴로", "피케", "카라티"];

function hasTerm(haystack: string, term: string): boolean {
  const lower = haystack.toLowerCase();
  if (!/[a-z]/i.test(term)) return lower.includes(term);
  let from = 0;
  for (;;) {
    const at = lower.indexOf(term, from);
    if (at < 0) return false;
    const before = at === 0 ? " " : lower[at - 1];
    const after = lower[at + term.length] ?? " ";
    if (!/[a-z]/.test(before) && !/[a-z]/.test(after)) return true;
    from = at + 1;
  }
}

export function resolveGarmentDetail(
  titleText: string,
  brand: string,
): { sleeve?: "long" | "short"; neckline?: "collar"; evidence: ResolverEvidence[] } {
  let text = titleText.toLowerCase();
  const brandLower = brand.trim().toLowerCase();
  if (brandLower) text = text.split(brandLower).join(" ");
  const evidence: ResolverEvidence[] = [];
  const longHit = LONG_SLEEVE_TERMS.find((t) => hasTerm(text, t));
  const shortHit = SHORT_SLEEVE_TERMS.find((t) => hasTerm(text, t));
  const collarHit = COLLAR_TERMS.find((t) => hasTerm(text, t));

  let sleeve: "long" | "short" | undefined;
  if (longHit && !shortHit) {
    sleeve = "long";
    evidence.push({ source: "keyword", label: `상품명에 "${longHit}" → 긴팔` });
  } else if (shortHit && !longHit) {
    sleeve = "short";
    evidence.push({ source: "keyword", label: `상품명에 "${shortHit}" → 반팔` });
  } else if (!longHit && !shortHit && collarHit) {
    sleeve = "short";
    evidence.push({ source: "keyword", label: `소매 표기 없는 "${collarHit}" → 반팔로 봅니다` });
  }
  if (collarHit) evidence.push({ source: "keyword", label: `상품명에 "${collarHit}" → 카라(깃) 상의` });
  return {
    ...(sleeve ? { sleeve } : {}),
    ...(collarHit ? { neckline: "collar" as const } : {}),
    evidence,
  };
}

/** 나이 신호 — "가장 어린 신호"를 우선한다. baby > kids > teen > adult 순으로,
 * 여러 신호가 섞여 있으면(예: breadcrumb은 "Teen"인데 키워드에 "baby"가 있는
 * 경우는 실무상 거의 없다) 더 구체적/어린 쪽을 신뢰한다 — predict API가
 * 기본값으로 성인/여성 쪽에 치우치는 경향을 상쇄하는 방향이라 안전하다. */
const AGE_KEYWORDS: { group: AgeGroup; terms: string[] }[] = [
  { group: "baby", terms: ["baby", "babies", "newborn", "infant", "베이비", "유아"] },
  // P-13C-1(2026-08-31, 실측: Smallable "Mode Enfant" breadcrumb) — 프랑스어
  // 사이트(Smallable)는 breadcrumb가 전부 불어라 기존 영어/한글 키워드로
  // 연령대를 못 읽었다. "enfant"(아동)만 추가한다 — jupe→스커트와 같은 패턴.
  { group: "kids", terms: ["kids", "kid", "child", "children", "toddler", "아동", "키즈", "enfant", "enfants"] },
  { group: "teen", terms: ["teen", "teenager", "junior", "youth", "틴"] },
  // P-13C-1 — 프랑스어 "femme"(여성)/"homme"(남성)도 성인 신호로 인식한다.
  { group: "adult", terms: ["adult", "women", "woman", "men", "man", "성인", "femme", "homme"] },
];

const GENDER_KEYWORDS: { gender: Gender; terms: string[] }[] = [
  // P-13C-1 — 프랑스어 "fille"(여아) 추가.
  { gender: "girl", terms: ["girl", "girls", "여아", "fille", "filles"] },
  // P-13C-1(실측: Bermuda Denim Conrad breadcrumb "Garçon") — 프랑스어
  // "garçon"(남아) 추가.
  { gender: "boy", terms: ["boy", "boys", "남아", "garçon", "garçons"] },
  { gender: "women", terms: ["women", "woman", "女", "여성"] },
  { gender: "men", terms: ["men", "man", "남성"] },
  { gender: "unisex", terms: ["unisex"] },
];

/** 원본 사이트 URL 경로(예: "/en/shoes/children/girl/trainers")도 사이트가
 * 스스로 분류해둔 값이라 breadcrumb과 같은 급의 신호다 — breadcrumb이 없는
 * 사이트(JSON-LD를 아예 안 쓰는 곳)에서도 URL은 거의 항상 있다. */
function extractUrlSegments(sourceUrl: string): string[] {
  try {
    const path = new URL(sourceUrl).pathname;
    return path
      .split("/")
      .map((s) => decodeURIComponent(s).replace(/[-_]/g, " ").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** 제목/브랜드에 흔한 상품 유형 키워드 — 쿠팡 카테고리 트리와 1:1로 안 맞아도
 * "이게 신발/가방/모자류다"라는 방향성만 있으면 predict API 질의 보정에
 * 충분하다. 값은 한국어로 둬서 트레이스 로그/UI에 그대로 노출해도 자연스럽게
 * 한다. */
const PRODUCT_TYPE_KEYWORDS: { type: string; terms: string[] }[] = [
  {
    type: "신발",
    terms: [
      "sneaker",
      "sneakers",
      "trainer",
      "trainers",
      "shoe",
      "shoes",
      "boot",
      "boots",
      "sandal",
      "sandals",
      "loafer",
      "loafers",
      "slip-on",
      "slip-ons",
      "runner",
      "runners",
    ],
  },
  {
    type: "가방",
    terms: [
      "backpack",
      "backpacks",
      "bag",
      "bags",
      "tote",
      "satchel",
      "pouch",
      "duffle",
      "duffel",
      "crossbody",
      "sling",
      "purse",
      "handbag",
      "carryall",
    ],
  },
  { type: "모자", terms: ["hat", "hats", "beanie", "cap", "caps", "trucker"] },
  { type: "원피스", terms: ["dress", "dresses"] },
  /* ══ P2-5a-1 (CPO 확정, 2026-10-04 — 실측에서 역산) ═══════════════════════════
     🔴 성인 테니스 상의의 `productType` 이 **null** 이었다. 그 결과가 실측된
     오추천이다 — 「가방/지갑 > 남성가방 53점」이 「스포츠 > 테니스 > 테니스의류
     50점」보다 위에 섰다. 산수까지 확인했다:

       productType null  → candidate-scoring.ts 「유형 대조를 생략」 50점
                         → 카테고리 이름에 「남성」이 있어 성별 보너스 +3 = 53
       테니스의류        → 보너스 대상 문자열이 없어                    = 50

     🔴 **필터를 새로 만들 필요가 없었다.** `APPAREL_CONFLICT` 에 「가방」·「신발」이
     이미 있어서, productType 이 의류로 잡히면 그 후보는 5점 · conflict=true 로
     떨어진다(candidate-scoring.ts 의 DOMAIN_PROFILES). 비어 있던 것은 **어휘** 다.

     ── 넣은 것과 넣지 않은 것 ─────────────────────────────────────────────
     `long sleeve`  실측: "Sergio Tacchini Men's Magro Long Sleeve" (STMMLS)
     `polo`         실측: "Sergio Tacchini Men's Trattino Polo"      (STMFTP)
     🔴 `top` 은 이번에 넣지 «않는다» — haystack 에 description 이 들어가서
        「Top Rated」류 문구 오인식을 먼저 재야 한다(CPO 보류 결정).
     🔴 `긴팔`·`반팔` 은 한국어 원문을 관측한 적이 «없어» 넣지 않는다.

     ── 🔴 알려진 한계를 숨기지 않는다 ──────────────────────────────────────
     `polo` 는 브랜드명 「Polo Ralph Lauren」에도 들어 있다. haystack 에 브랜드
     필드 자체는 «없지만»(title+description+shopifyTags) 상품명에 브랜드가 붙는
     것이 보통이다. 다만 이 표는 **순서대로 첫 매치**를 쓰고 `신발`·`가방` 이
     티셔츠보다 «앞» 이라, conflict 를 유발하는 그 두 상품군은 보호된다 —
     "Polo Ralph Lauren Backpack" 은 「backpack」이 먼저 잡힌다. 아래 테스트가
     그 순서를 고정한다.

     🔴 「티셔츠」 키에 넣는 것은 **카테고리 매칭 분류** 이고 「폴로는 티셔츠다」는
     의복 주장이 아니다 — 국내 채널 분류가 폴로/긴팔티를 티셔츠 아래 두고, 그 키의
     expect/conflict 가 우리가 필요한 바로 그 값이다. 새 키를 만들면 DOMAIN_PROFILES
     에 짝을 더해야 하고 회귀 면적이 넓어진다(그쪽은 P2-5a-2 의 테니스 항목이다). */
  /* 🔵 CATEGORY-QUALITY-01(CEO 2027-01-01) — sweatshirt 는 니트가 아니라 «맨투맨» 이다.
     니트로 읽으면 세 커머스 모두 맨투맨보다 니트·가디건을 먼저 추천했다(운영 실측 644db3b8).
     「long sleeve sweatshirt」가 티셔츠로 먼저 잡히지 않게 티셔츠보다 «앞» 에 둔다. */
  { type: "맨투맨", terms: ["sweatshirt", "crewneck", "crew neck", "맨투맨"] },
  /* 🔵 CATEGORY-SHELF-01(CEO 2027-01-02) — 「Wilson Women's Winter On The Daily Brami」(브라+캐미 민소매 탑)이
     설명의 「shelf bra」(내장 브라) 때문에 «가구 > 의자» 로 추천됐다. 민소매 탑 어휘를 티셔츠 키에 둔다
     (국내 채널이 민소매·나시를 상의/티셔츠 아래 둔다 — 폴로와 같은 «매칭 분류» 이지 의복 주장이 아니다). */
  {
    type: "티셔츠",
    terms: ["t-shirt", "tshirt", "tee", "long sleeve", "polo", "brami", "tank top", "camisole", "bra top"],
  },
  { type: "아우터", terms: ["jacket", "coat", "parka", "outerwear"] },
  { type: "니트", terms: ["sweater", "jumper", "knit", "cardigan"] },
  { type: "바지", terms: ["pants", "trousers", "jeans", "leggings", "denim"] },
  // N-E7(CEO 실측 버그) — 영어 "skirt"만 있어서 프랑스 브랜드 원본 데이터의
  // "jupe"(불어 스커트)를 놓쳤다. keyword-rules.ts의 Skirt 타입과 같은 이유로
  // 함께 추가한다.
  { type: "스커트", terms: ["skirt", "skirts", "jupe", "jupes"] },
  { type: "수영복", terms: ["swimwear", "swimsuit", "bikini"] },
  // Sprint A-2.6(Resolver Accuracy Validation) — CPO의 Golden Dataset에 Toy/Home/
  // Beauty가 포함되면서 실측으로 발견: 이 세 카테고리는 키워드 테이블에 항목이
  // 전혀 없어 productType이 항상 null로 나왔다(측정 전에는 드러나지 않던
  // 공백). 신발/가방/모자와 같은 방식으로 실제 상품 태그에서 관찰된 단어를
  // 채워넣는다.
  // Sprint A-2.6 실측 발견: "plush"는 봉제완구뿐 아니라 로브/블랭킷 같은 원단
  // 질감("extra plush feel")을 설명할 때도 흔히 쓰여 false positive를 냈다
  // (brooklinen.com robe 오분류 실측 확인) — "plush toy"/"stuffed animal"처럼
  // 두 단어 조합으로 좁혀서 원단 묘사와 구분한다.
  { type: "완구", terms: ["toy", "toys", "game", "puzzle", "plush toy", "stuffed animal", "playset"] },
  {
    type: "홈/리빙",
    terms: [
      "bedding",
      "sheet",
      "sheets",
      "duvet",
      "quilt",
      "blanket",
      "pillow",
      "pillowcase",
      "sham",
      "towel",
      "robe",
      "curtain",
      "rug",
      "cookware",
    ],
  },
  // N-3.33 — pfcandleco.com 실측(Blonde Hinoki HI-FI Candle, shopifyProductType:
  // "HI-FI Candle")으로 발견: "candle"이 기존엔 "홈/리빙"에 섞여 있어서
  // DOMAIN_PROFILES["홈/리빙"]의 침구/수건 계열 expect 키워드(홈웨어/쿠션/수건
  // 등)와 뒤섞여 실제로는 무관한 카테고리(여성언더웨어/잠옷, 신발용품 보호쿠션,
  // 손수건)가 후보로 나왔다(실측 재현 확인). 네이버 실제 카테고리 트리를
  // 전수조사(fetchNaverAllCategories, 4999개)한 결과 캔들은 침구류와 전혀 다른
  // 별도 브랜치("가구/인테리어 > 인테리어소품 > 아로마/캔들용품")에 있어서,
  // 침구류와 같은 productType으로 묶으면 안 된다 — 별도 타입으로 분리한다.
  { type: "캔들", terms: ["candle", "candles", "scented candle", "diffuser"] },
  // SmartStore 플로우 개선 STEP1(CPO 지시 — "카테고리 추천 실패 원인 분석")
  // 실측 확인: PRODUCT_TYPE_KEYWORDS에 없는 상품유형(가구/전자기기/반려동물
  // 용품/문구)은 productType이 항상 null로 떨어지고, generateNaverCategoryCandidates
  // (packages/listing/category-match.ts)가 그 즉시 빈 배열을 반환해 SmartStore
  // 후보가 0개가 된다 — Coupang은 predict API가 낮은 신뢰도로라도 뭔가는 주는
  // 반면 SmartStore는 이 닫힌 키워드 목록 밖이면 트리 탐색 자체를 시도하지
  // 않는다는 게 실제 원인이었다(verify-category-null-productType.ts로 검증).
  // 자주 나올 만한 4개 유형을 우선 추가한다 — candidate-scoring.ts의
  // DOMAIN_PROFILES에도 같은 이름으로 대응 항목을 추가해야 한다(두 표가
  // 어긋나면 조용히 실패한다, 위 주석 원칙과 동일).
  {
    type: "가구",
    terms: [
      "furniture",
      "chair",
      "table",
      "desk",
      "sofa",
      "couch",
      "bookshelf",
      /* 🔵 CATEGORY-SHELF-01 — 단독 「shelf」는 뺐다. 의류 설명의 「shelf bra」(내장 브라)를 가구로 읽었다. */
      "wall shelf",
      "shelving",
      "cabinet",
      "drawer",
      "bed frame",
      "ottoman",
      "stool",
      "bench",
      "wardrobe",
      "nightstand",
    ],
  },
  {
    type: "가전/디지털",
    terms: [
      "mouse",
      "keyboard",
      "laptop",
      "headphone",
      "headphones",
      "earphone",
      "earphones",
      "earbuds",
      "speaker",
      "charger",
      "monitor",
      "webcam",
      "microwave",
      "blender",
      "vacuum cleaner",
      "air purifier",
      "humidifier",
    ],
  },
  {
    type: "반려동물용품",
    terms: [
      "dog leash",
      "dog collar",
      "pet bed",
      "pet food",
      "cat litter",
      "aquarium",
      "pet carrier",
      "dog bowl",
      "cat toy",
      "dog toy",
    ],
  },
  {
    type: "문구/사무용품",
    terms: [
      "notepad",
      "spiral notebook",
      "stationery",
      "sticky note",
      "planner",
      "desk organizer",
      "pencil case",
      "highlighter",
      "fountain pen",
      "ballpoint pen",
    ],
  },
  {
    type: "뷰티",
    terms: [
      "makeup",
      "skincare",
      "cosmetic",
      "cosmetics",
      "balm",
      "serum",
      "cleanser",
      "moisturizer",
      "lipstick",
      "mascara",
      "foundation",
      "blush",
      "lotion",
      "shampoo",
      "conditioner",
      "deodorant",
      "brow",
      "concealer",
      // Sprint A-2.6 실측 발견(kosas.com "Cloud Set Loose", product_type:
      // "Setting Powder"): 단독 "powder"는 베이비파우더/세탁세제/단백질보충제
      // 등과 겹쳐 위험해서 "setting powder"로 좁힌다.
      "setting powder",
    ],
  },
  /**
   * GOLF-01.5 축 B(CEO 지시, 2026-09-16) — 실측으로 확인한 구멍.
   *
   * 실상품 lazrusgolf.com "Lazrus Golf LAZ2-D Adjustable Driver"를 넣으면
   * 이 표가 아무것도 못 맞혀 productType이 **null**이 되고, 그 null 하나가 세
   * 채널의 카테고리 추천을 동시에 무너뜨린다(2026-09-16 실측):
   *   SmartStore  generateNaverCategoryCandidates가 expectKeywords 없음을 보고
   *               트리를 아예 훑지 않고 빈 배열을 반환 → 후보 0개
   *   Coupang     resolveCategoryV3의 트리 탐색 보강이 통째로 꺼지고, 질의 변형도
   *               상품명 하나로 줄고, 모든 후보가 50점 동점(95 임계선 밖)
   *   LotteON     모든 리프가 50점 동점 → 상위 10개가 "점수"가 아니라 "트리 순서"
   *               (실측: 골프 드라이버의 1순위가 "유아동의류 > 티셔츠"였다)
   *
   * ── 이 표의 끝에 붙이는 이유 ────────────────────────────────────────────
   * findMatch()는 **표 순서대로 첫 매치**를 채택한다. 맨 뒤에 붙이면 지금까지
   * 어떤 유형이든 하나라도 맞히던 상품은 이 블록에 도달조차 하지 않는다 —
   * 아동/여성/잡화/리빙/뷰티의 판정이 구조적으로 한 건도 바뀔 수 없다.
   *
   * ── 영어만 쓴다 ─────────────────────────────────────────────────────────
   * findMatch()는 `\b`(단어 경계)로 매칭하는데 `\b`의 기준은 [A-Za-z0-9_]다.
   * 그래서 이 표에 한글을 넣으면 **절대 매칭되지 않는다**(실측: `\b드라이버\b`가
   * "골프 드라이버"에 false). 위 항목들이 전부 영어인 것도 같은 이유다 —
   * 죽은 어휘를 넣어 "지원한다"고 말하지 않는다. 같은 이유로 복수형도 따로
   * 적는다(`\bgolf club\b`는 "Golf Clubs"에 false — 실측 확인).
   *
   * ── 시장조사 카테고리(GOLF 프로필)와는 무관하다 ─────────────────────────
   * 여기 더하는 것은 **커머스 등록 카테고리 추천용 상품유형**이다.
   * profiles.ts의 GOLF 프로필은 productTypes가 빈 배열이라 이 값들이 늘어도
   * detectCategoryProfile은 여전히 GOLF를 고를 수 없다 — MARKET-CATEGORY-1의
   * "시장조사 카테고리는 셀러가 고른다, 추정하지 않는다"가 그대로 유지된다.
   */
  {
    // 세트/우드/웨지처럼 클럽 종류를 특정하지 않는 표기. 구체 유형(드라이버/
    // 아이언/퍼터)보다 **앞**에 둬서 "golf clubs" 같은 명시적 표기가 제목 뒤쪽의
    // "driver" 한 단어보다 먼저 이긴다.
    type: "골프클럽",
    terms: ["golf club", "golf clubs", "fairway wood", "fairway woods", "golf wedge", "golf wedges"],
  },
  // "driver"를 단독으로 두는 것은 안전하다 — `\b` 때문에 "screwdriver"에는
  // 매칭되지 않고(실측 확인), 공구 카테고리는 아래 DOMAIN_PROFILES의
  // conflict("공구")가 한 번 더 막는다.
  { type: "골프드라이버", terms: ["golf driver", "golf drivers", "driver", "drivers"] },
  // "iron" 단독은 다리미/컬링아이언과 겹쳐 쓰지 않는다(위 "powder"와 같은 원칙).
  { type: "골프아이언", terms: ["golf iron", "golf irons", "iron set", "iron sets"] },
  { type: "골프퍼터", terms: ["golf putter", "golf putters", "putter", "putters"] },
  { type: "골프공", terms: ["golf ball", "golf balls"] },
];

function findMatch<T extends string>(
  haystack: string,
  table: { terms: string[]; value: T }[],
): { value: T; term: string } | null {
  for (const { terms, value } of table) {
    for (const term of terms) {
      if (new RegExp(`\\b${term}\\b`, "i").test(haystack)) return { value, term };
    }
  }
  return null;
}

/**
 * 여러 소스(breadcrumb/URL/키워드)에서 나온 개별 매치들을 하나의 최종 값으로
 * 합친다 — 소스마다 신뢰도가 다르므로(breadcrumb·URL은 사이트 자체 분류라 가장
 * 믿을만하고, 제목/설명 키워드는 그보다 약함) 우선순위 순서대로 첫 매치를
 * 채택한다. 매치가 있었던 소스는 evidence로 전부 남긴다(설명 가능성).
 */
function resolveAgeAndGender(
  sources: { source: ResolverEvidence["source"]; text: string }[],
): { ageGroup: AgeGroup; gender: Gender; evidence: ResolverEvidence[] } {
  const evidence: ResolverEvidence[] = [];
  let ageGroup: AgeGroup = "unknown";
  let gender: Gender = "unknown";

  for (const { source, text } of sources) {
    if (!text) continue;
    if (ageGroup === "unknown") {
      const ageTable = AGE_KEYWORDS.map((a) => ({ terms: a.terms, value: a.group }));
      const match = findMatch(text, ageTable);
      if (match) {
        ageGroup = match.value;
        evidence.push({ source, label: `${sourceLabel(source)}에서 연령대 "${match.term}" 발견 → ${match.value}` });
      }
    }
    if (gender === "unknown") {
      const genderTable = GENDER_KEYWORDS.map((g) => ({ terms: g.terms, value: g.gender }));
      const match = findMatch(text, genderTable);
      if (match) {
        gender = match.value;
        evidence.push({ source, label: `${sourceLabel(source)}에서 성별 "${match.term}" 발견 → ${match.value}` });
      }
    }
  }

  return { ageGroup, gender, evidence };
}

function sourceLabel(source: ResolverEvidence["source"]): string {
  switch (source) {
    case "breadcrumb":
      return "Breadcrumb";
    case "url":
      return "URL 경로";
    case "jsonld_category":
      return "JSON-LD 카테고리";
    case "brand":
      return "브랜드";
    case "keyword":
      return "제목/설명 키워드";
  }
}

/** KNOWN_KIDS_BRANDS는 demographic-signal.ts와 같은 목록을 쓴다 — 두 곳에 따로
 * 두면 한쪽만 갱신됐을 때 어긋난다(CP001과 같은 종류의 문제). */
import { KNOWN_KIDS_BRANDS } from "./demographic-signal";

/** Sprint A-2.6 실측 발견: plantoys.com(완구 전문 브랜드)의 "Farmers Market Mix
 * Basket" 같은 상품명은 "basket"/"market"/"harvest"류 단어만 쓰고 toy/game/
 * puzzle 같은 키워드가 전혀 없다 — product_type 필드도 비어 있어(Shopify에
 * 값을 안 채워둠) 키워드만으로는 상품유형을 알 수 없다. KNOWN_KIDS_BRANDS와
 * 같은 패턴으로, "이 브랜드는 완구만 판다"는 사실 자체를 신호로 쓴다(다른
 * 상품유형 키워드가 이미 매치됐으면 이 폴백은 쓰지 않는다 — 브랜드가 완구
 * 전문이어도 굿즈/의류를 같이 팔 수 있어서 키워드 매치가 항상 우선한다). */
const KNOWN_TOY_BRANDS = ["plantoys", "plan toys", "melissa & doug", "melissa and doug"];

/**
 * Category Resolver 2.0의 진입점 — CanonicalProduct가 이미 갖고 있는 모든
 * 신호(breadcrumbPath/jsonLdCategory/sourceUrl/brand/title/description)를
 * 모아 하나의 판단(연령대/성별/상품유형)으로 종합하고, 근거를 전부 남긴다.
 * predict API는 이 함수를 호출하는 쪽(category-recommend 호출부)에서 이
 * 판단으로 보정된 질의문을 받아 별도로 호출한다 — 이 함수 자체는 쿠팡을
 * 호출하지 않는다(순수 함수, 테스트하기 쉽게).
 */
export function resolveProductSignals(
  product: Pick<
    CanonicalProduct,
    | "title"
    | "description"
    | "brand"
    | "recommendedAge"
    | "breadcrumbPath"
    | "jsonLdCategory"
    | "sourceUrl"
    | "shopifyTags"
    | "shopifyProductType"
  >,
): ProductSignals {
  const breadcrumbText = (product.breadcrumbPath ?? []).join(" ");
  const urlSegments = extractUrlSegments(product.sourceUrl);
  const urlText = urlSegments.join(" ");
  const jsonLdCategoryText = product.jsonLdCategory ?? "";
  // Shopify tags/product_type — vendor 필드가 시즌코드 등으로 오염돼 브랜드
  // 신호를 못 쓰는 매장(bobochoses.com 실측)에서도 남아있는 나이·상품유형
  // 신호라 title/description과 같은 급(keyword)으로 취급한다.
  const keywordText =
    `${product.title.value} ${product.description.value} ` +
    `${product.shopifyTags ?? ""} ${product.shopifyProductType ?? ""}`;

  const { ageGroup, gender, evidence } = resolveAgeAndGender([
    { source: "breadcrumb", text: breadcrumbText },
    { source: "url", text: urlText },
    { source: "jsonld_category", text: jsonLdCategoryText },
    { source: "keyword", text: keywordText },
  ]);

  // recommendedAge(Notice Resolver가 원문에서 실제로 뽑은 "6-12 months" 같은
  // 표기)가 있으면 baby/kids 판정에 가장 강한 근거다 — 위 키워드 매칭보다
  // 우선해서 덮어쓴다.
  let finalAgeGroup = ageGroup;
  if (product.recommendedAge.value.trim()) {
    finalAgeGroup = /\bmonth/i.test(product.recommendedAge.value) ? "baby" : "kids";
    evidence.unshift({
      source: "keyword",
      label: `권장 사용연령 "${product.recommendedAge.value}" 확인됨 → ${finalAgeGroup}`,
    });
  }

  const brandLower = product.brand.value.trim().toLowerCase();
  const isKidsBrand = KNOWN_KIDS_BRANDS.some((b) => brandLower === b || brandLower.includes(b));
  if (isKidsBrand) {
    evidence.push({ source: "brand", label: `"${product.brand.value}"는 아동 전문 브랜드(Kids Brand)로 알려져 있음` });
    if (finalAgeGroup === "unknown" || finalAgeGroup === "adult") finalAgeGroup = "kids";
  }

  const productTypeTable = PRODUCT_TYPE_KEYWORDS.map((p) => ({ terms: p.terms, value: p.type }));
  /* 🔵 CATEGORY-SHELF-01 — 상품 유형은 «상품명·사이트 분류» 를 먼저 본다. 설명문은 소재·기능을 길게 적어
     (「shelf bra」·「Top Rated」) 다른 상품군 어휘가 섞이므로, 앞에서 못 찾았을 때만 본다. */
  const typeMatch =
    findMatch([breadcrumbText, urlText, jsonLdCategoryText, product.title.value].join(" "), productTypeTable) ??
    findMatch(keywordText, productTypeTable);
  if (typeMatch) {
    evidence.push({ source: "keyword", label: `상품 유형 키워드 "${typeMatch.term}" 발견 → ${typeMatch.value}` });
  }

  let productType = typeMatch?.value ?? null;
  if (!productType && KNOWN_TOY_BRANDS.some((b) => brandLower === b || brandLower.includes(b))) {
    productType = "완구";
    evidence.push({ source: "brand", label: `"${product.brand.value}"는 완구 전문 브랜드로 알려져 있음` });
  }

  // 🔵 CATEGORY-POLO-01 — 소매·깃은 «상의» 일 때만 본다(바지의 「short」를 반팔로 읽지 않는다).
  const garment =
    productType === "티셔츠"
      ? resolveGarmentDetail(`${product.title.value} ${product.shopifyProductType ?? ""}`, product.brand.value)
      : null;
  if (garment) evidence.push(...garment.evidence);

  return {
    ageGroup: finalAgeGroup,
    gender,
    productType,
    evidence,
    ...(garment?.sleeve ? { sleeve: garment.sleeve } : {}),
    ...(garment?.neckline ? { neckline: garment.neckline } : {}),
  };
}

/** 판단(ProductSignals)으로 predict API에 보낼 질의문을 보정한다. 원래
 * 상품명은 그대로 두고 앞에 연령대+성별 단어만 덧붙인다 — 값을 지어내는 게
 * 아니라 "이미 알고 있는 것을 더 명시적으로 말해주는" 것뿐이라 안전하다.
 * 사용자가 직접 검색어를 입력했으면(originalQueryIsUserProvided) 이미 사람이
 * 확정한 의도라 보정하지 않는다. */
export function buildResolverBiasedQuery(
  signals: ProductSignals,
  baseQuery: string,
  originalQueryIsUserProvided: boolean,
): string {
  if (originalQueryIsUserProvided) return baseQuery;
  const prefixParts: string[] = [];
  const genderWord: Record<Gender, string | null> = {
    girl: "Girl",
    boy: "Boy",
    women: null, // "여성"은 predict API 기본값과 같은 방향이라 굳이 덧붙일 필요 없다.
    men: "Men",
    unisex: null,
    unknown: null,
  };
  const ageWord: Record<AgeGroup, string | null> = {
    baby: "Baby",
    kids: "Kids",
    teen: "Teen",
    adult: null,
    unknown: null,
  };
  if (ageWord[signals.ageGroup]) prefixParts.push(ageWord[signals.ageGroup] as string);
  if (genderWord[signals.gender]) prefixParts.push(genderWord[signals.gender] as string);
  if (prefixParts.length === 0) return baseQuery;
  return `${prefixParts.join(" ")} ${baseQuery}`;
}
