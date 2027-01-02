export type ProductType =
  | "T-Shirt"
  | "Shirt"
  | "Pants"
  | "Leggings"
  | "Dress"
  | "Skirt"
  | "Jacket"
  | "Hoodie"
  | "Hat"
  | "Shoes"
  | "Swimwear"
  | "Accessories";

export const PRODUCT_TYPES: ProductType[] = [
  "T-Shirt",
  "Shirt",
  "Pants",
  "Leggings",
  "Dress",
  "Skirt",
  "Jacket",
  "Hoodie",
  "Hat",
  "Shoes",
  "Swimwear",
  "Accessories",
];

/**
 * "shirt"는 "t-shirt" 안에도 등장하는 부분 문자열이라 그대로 매칭하면 T-Shirt
 * 상품이 전부 Shirt로도 잡힌다. T-Shirt 계열 표기를 먼저 지워낸 텍스트에만
 * Shirt 키워드를 매칭해서 이 겹침을 없앤다 — 완벽한 NLP는 아니지만 이번 규칙
 * 기반 v1 범위에서는 이 정도 휴리스틱으로 충분하다.
 */
const T_SHIRT_MARKERS = /t-shirts?|tshirts?|티셔츠/gi;

export const KEYWORDS: Record<ProductType, string[]> = {
  /* 🔵 TITLE-TYPE-WORD-01 — 민소매 탑(brami·tank top·camisole)도 상의로 본다(상품명 꼬리말 「티셔츠」). */
  "T-Shirt": ["t-shirt", "tshirt", "tee", "티셔츠", "반팔", "brami", "tank top", "camisole"],
  /* 🔴 P5.6 P0-2(실측, 2026-10-09) — `polo` 를 더한다.
     tennis-warehouse 「Sergio Tacchini Men's Racchetto Polo」가 제목에 polo 를
     쓰는데 이 목록에 없어서, 설명문의 "shirt" 로만 0.6 으로 잡혔다(제목 매칭이
     0.97 이다). 그 결과 상품군 신뢰도가 낮아 SEO 태그에서 상품군 축이 통째로
     비었다.
     🔴 새 ProductType 을 만들지 않았다 — 폴로는 셔츠다. 타입을 늘리면
        candidate-scoring 의 DOMAIN_PROFILES·conflict 목록까지 같이 늘려야 하고,
        그것은 이번 범위가 아니다. 어휘 한 개가 정확한 최소 변경이다. */
  Shirt: ["shirt", "blouse", "polo", "셔츠", "남방", "블라우스", "폴로"],
  Pants: ["pants", "trousers", "jeans", "denim", "바지", "팬츠", "청바지"],
  Leggings: ["leggings", "레깅스"],
  Dress: ["dress", "원피스", "드레스"],
  // N-E7(CEO 실측 버그 — "Emile et Ida / Iris Ecru Skirt"가 티셔츠로 오분류됨)
  // — Skirt가 ProductType enum에 아예 없어서 제목에 "skirt"가 있어도 후보
  // 생성 단계에서 무시됐다. 프랑스 브랜드 원본 데이터 대응을 위해 "jupe"(불어)도
  // 함께 추가한다(다른 타입들도 en/ko 혼용이라 같은 패턴).
  Skirt: ["skirt", "skirts", "jupe", "jupes", "스커트"],
  Jacket: ["jacket", "coat", "outerwear", "재킷", "자켓", "코트", "아우터"],
  Hoodie: ["hoodie", "sweatshirt", "후드", "맨투맨", "후드티"],
  Hat: ["hat", "cap", "beanie", "bucket hat", "모자", "버킷햇", "비니", "캡"],
  Shoes: ["shoes", "sneakers", "boots", "신발", "운동화", "부츠"],
  Swimwear: ["swim", "swimsuit", "swimwear", "bikini", "rash guard", "수영복", "래시가드", "비키니"],
  Accessories: ["scarf", "gloves", "socks", "bag", "beanie", "액세서리", "양말", "가방", "장갑", "스카프"],
};

/**
 * 🔵 TITLE-TYPE-WORD-01(CEO 2027-01-02) — 영문 키워드는 «단어» 로만 본다.
 * 부분 문자열로 보면 설명의 「that」·「what」이 「hat」이 되어 브라미 상품명 끝에 「모자」가 붙었다
 * (쿠팡 16522711037). 한글 키워드는 띄어쓰기 없이 붙어 쓰이므로 그대로 포함 여부로 본다.
 */
function containsKeyword(lowerText: string, lowerKeyword: string): boolean {
  if (!/^[a-z0-9 \-]+$/.test(lowerKeyword)) return lowerText.includes(lowerKeyword);
  /* 키워드는 영숫자·공백·하이픈뿐이라(위 검사) 정규식 특수문자가 없다. */
  return new RegExp(`(^|[^a-z0-9])${lowerKeyword}($|[^a-z0-9])`).test(lowerText);
}

/**
 * type의 키워드가 text 안에서 몇 번, 어디서(정확히 어떤 키워드로) 매칭됐는지 센다.
 * Shirt 타입만 T-Shirt 표기를 미리 제거한 텍스트로 검사한다(위 주석 참고).
 */
export function countKeywordMatches(
  type: ProductType,
  text: string,
): { count: number; matched: string[] } {
  const haystack = type === "Shirt" ? text.replace(T_SHIRT_MARKERS, " ") : text;
  const lower = haystack.toLowerCase();
  const matched: string[] = [];
  for (const keyword of KEYWORDS[type]) {
    if (containsKeyword(lower, keyword.toLowerCase())) {
      matched.push(keyword);
    }
  }
  return { count: matched.length, matched };
}
