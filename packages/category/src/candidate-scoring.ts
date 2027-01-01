import type { ProductSignals } from "./product-resolver";
import { detectCategoryProfile, fitCategoryPath } from "./profiles";

/**
 * Sprint A-5(Category Resolver 3.0) — CPO 지시: "쿠팡 Predict API를 그대로
 * 믿지 않는다." 실측으로 확인된 사고(파라슈트홈 베갯잇(홈 텍스타일)이 predict
 * API에서 "원두커피믹스"로 예측됨)는 predict API 결과를 검증 없이 그대로
 * 받아들여서 생긴 문제다. 이 모듈은 predict API가 돌려준 카테고리 "이름"이
 * CartPilot이 이미 판단한 상품유형(ProductSignals.productType)과 말이 되는지
 * 대조해서 0~100 유사도 점수를 매기는 순수 함수다 — 임베딩/AI 호출 없이, 이미
 * product-resolver.ts가 갖고 있는 productType 키워드 체계를 그대로 재사용한다
 * (판단 기준을 두 곳에 따로 두지 않는다).
 */

interface DomainProfile {
  /** 카테고리 이름/경로에 이 중 하나라도 있으면 상품유형과 일치한다는 강한 신호. */
  expect: string[];
  /** 카테고리 이름/경로에 이 중 하나라도 있으면 명백히 다른 도메인 — 즉시 감점(Reject 후보). */
  conflict: string[];
  /**
   * 🔵 CATEGORY-QUALITY-02 — 정확한 자리가 없는 채널에서 쓰는 «가까운» 자리(90점 · expect 95점보다 낮다).
   *    운영 실측: 스마트스토어 트리(리프 5,010)에는 맨투맨·스웨트 리프가 없어 후보가 0개가 됐다.
   */
  fallbackExpect?: string[];
}

/** 어느 상품유형이든 절대 섞이면 안 되는 식품/음료 계열 — 이번 사고(베갯잇→
 * 원두커피믹스)의 정확한 재현 방지 대상. 의류/신발/가방/모자/완구/홈/뷰티 중
 * 어디에도 식품 카테고리가 정답일 수 없다. */
/**
 * 🔵 CATEGORY-QUALITY-02(CEO 2027-01-01) — 「이전 구조의 추천은 가지 말고 신규부터」.
 *    카테고리 추천 규칙 버전. 저장된 추천(categoryRecommendationCache)이 이 값과 다르면 재사용하지 않는다.
 *    🔴 상품유형·기대어휘·후보 거르기 규칙을 바꾸면 이 값을 올린다.
 */
export const CATEGORY_RULES_VERSION = "2027-01-01.q3";

const FOOD_KEYWORDS = ["식품", "커피", "차류", "음료", "과자", "라면", "주류", "건강식품", "시리얼", "분유", "간식"];

const APPAREL_CONFLICT = [...FOOD_KEYWORDS, "가전", "침구", "완구", "신발", "가방"];

/** N-E7-2(CEO/CPO 실측 버그 — "Jupe Iris"(스커트)가 니트 카테고리로 추천됨)
 * — 이 7개 의류 하위유형이 전부 같은 넓은 목록(구 APPAREL_EXPECT: "의류",
 * "니트", "원피스" 등 서로의 키워드를 전부 포함)을 expect로 공유했었다.
 * scoreCategoryCandidate 단독 호출(Coupang predict API 후보 1개를 검증)에서는
 * 후보가 이미 predict API가 골라준 것이라 크게 티가 안 났지만,
 * category-match.ts의 generateNaverCategoryCandidates()가 이 expect 목록을
 * "네이버 카테고리 트리 4999개 전체를 훑는 1차 필터"로도 재사용하면서
 * 문제가 드러났다 — productType이 "스커트"여도 expect에 "니트"가 들어있어
 * 니트 카테고리가 전부 후보로 통과했다. 각 하위유형은 자기 자신을 가리키는
 * 좁은 키워드만 갖는다(smartstore/coupang.categories.ts의 실제 leaf 이름과
 * 맞춘 것 — 새 판단 기준이 아니라 이미 존재하는 카테고리 이름을 그대로 옮김).
 * conflict(식품/가전 등 명백히 다른 도메인)는 계속 공유한다 — 이건 원래도
 * 정확했다. */
const T_SHIRT_EXPECT = ["티셔츠"];
const DRESS_EXPECT = ["원피스"];
const OUTER_EXPECT = ["아우터", "자켓", "코트"];
const KNIT_EXPECT = ["니트", "가디건", "맨투맨", "스웨트", "후드"];
/** 🔵 CATEGORY-QUALITY-01 — 맨투맨(sweatshirt). 채널마다 «맨투맨티»(롯데ON) · «맨투맨티셔츠»(쿠팡) ·
 *    «맨투맨/후드티»(스마트스토어 유아동) 로 부른다. 🔴 「후드」는 넣지 않는다 — 후드핀(자동차)·후드형 화장실(반려동물)이 통과했다. */
const SWEAT_EXPECT = ["맨투맨", "스웨트"];
const PANTS_EXPECT = ["바지", "팬츠", "청바지", "레깅스"];
const SKIRT_EXPECT = ["스커트"];
const SWIMWEAR_EXPECT = ["수영복"];

/**
 * GOLF-01.5 축 B(CEO 지시, 2026-09-16) — product-resolver.ts에 새로 더한 5개
 * 골프 productType의 대조 기준. 두 표가 어긋나면 "상품유형은 골프드라이버인데
 * 대조 기준이 없다"가 되어 모든 후보가 50점으로 눌리고, 그게 이번에 실측된
 * 증상 그 자체다(아래 DOMAIN_PROFILES 머리 주석의 경고 그대로).
 *
 * expect 문자열은 CEO 지시문이 직접 적은 실제 채널 경로에서 그대로 옮겼다:
 *   SmartStore  스포츠/레저 > 골프 > 골프클럽 > 드라이버
 *   Coupang     스포츠/레저 > 골프 > 골프채   > 드라이버
 * 두 채널이 3단계 이름을 다르게 부르므로(골프클럽 / 골프채) 둘 다 넣는다 —
 * 한쪽만 넣으면 그 채널에서만 후보가 0개가 된다.
 *
 * 🔴 클럽 종류끼리를 서로의 conflict에 넣는 것이 이 블록의 핵심이다. 이 함수의
 * 점수는 사실상 이진(expect 히트=95 / 아니면 60)이라 expect만으로는 드라이버
 * 상품에서 아이언·퍼터 리프까지 전부 95점 동점이 된다 — 동점이면 순위가
 * "점수"가 아니라 "트리 순서"가 되고, 그게 지금 고치려는 증상이다. conflict
 * 후보는 목록에서 지워지는 게 아니라 5점으로 내려갈 뿐이라 셀러는 여전히
 * 볼 수 있다.
 *
 * "우드"/"유틸리티"는 expect에 넣지 않는다 — 네이버 트리의 "우드블라인드"
 * 같은 무관한 리프가 1차 필터를 통과해 95점을 받는다(아래 캔들 항목에서
 * "아로마"를 뺀 것과 같은 판단). "웨지"도 넣지 않는다(웨지힐/웨지감자).
 */
/** 골프 5종의 공통 conflict — 골프 «밖»의 명백히 다른 도메인. "공구"는 공구
 * 카테고리의 "드라이버"(스크루드라이버)를 막는 자리다. */
const GOLF_OUTER_CONFLICT = [...FOOD_KEYWORDS, "공구", "가전", "의류", "신발", "가방", "완구", "침구", "자동차"];
/** 골프 «안»에서 서로 다른 자리 — 클럽 종류/용품 종류가 섞이는 것을 막는다. */
const GOLF_SIBLINGS = ["드라이버", "아이언", "퍼터", "웨지", "골프공", "골프백", "골프화", "골프웨어", "골프장갑"];
/** 채널마다 3단계 이름이 다르므로(골프클럽 / 골프채) 둘 다 안전망으로 깐다. */
const GOLF_CLUB_FALLBACK = ["골프채", "골프클럽"];
/** 자기 자신을 뺀 나머지 골프 형제 자리 — 그대로 conflict가 된다. */
const golfSiblingsExcept = (own: string) => GOLF_SIBLINGS.filter((s) => s !== own);

const GOLF_DOMAIN_PROFILES: Record<string, DomainProfile> = {
  골프클럽: {
    expect: GOLF_CLUB_FALLBACK,
    // 클럽 전체를 가리키는 유형이라 클럽 «종류»는 conflict가 아니다(세트 상품이
    // 드라이버 리프에 걸리는 것은 틀린 추천이 아니다). 용품/의류 계열만 막는다.
    conflict: [...GOLF_OUTER_CONFLICT, "골프공", "골프백", "골프화", "골프웨어", "골프장갑"],
  },
  골프드라이버: {
    expect: ["드라이버", ...GOLF_CLUB_FALLBACK],
    conflict: [...GOLF_OUTER_CONFLICT, ...golfSiblingsExcept("드라이버")],
  },
  골프아이언: {
    expect: ["아이언", ...GOLF_CLUB_FALLBACK],
    conflict: [...GOLF_OUTER_CONFLICT, ...golfSiblingsExcept("아이언")],
  },
  골프퍼터: {
    expect: ["퍼터", ...GOLF_CLUB_FALLBACK],
    conflict: [...GOLF_OUTER_CONFLICT, ...golfSiblingsExcept("퍼터")],
  },
  골프공: {
    expect: ["골프공", "골프볼"],
    conflict: [...GOLF_OUTER_CONFLICT, ...golfSiblingsExcept("골프공"), ...GOLF_CLUB_FALLBACK],
  },
};

/** product-resolver.ts의 PRODUCT_TYPE_KEYWORDS가 만들어내는 productType
 * 문자열(예: "신발", "홈/리빙")을 이 표의 키로 그대로 쓴다 — 두 표가 어긋나면
 * "상품유형은 신발인데 도메인 프로필이 없다" 같은 조용한 실패가 생기므로, 값이
 * 완전히 같은 문자열이어야 한다. */
const DOMAIN_PROFILES: Record<string, DomainProfile> = {
  신발: { expect: ["신발", "스니커즈", "운동화", "부츠", "샌들", "로퍼"], conflict: [...FOOD_KEYWORDS, "가전", "침구", "완구"] },
  가방: { expect: ["가방", "백팩", "숄더백", "크로스백", "파우치", "지갑"], conflict: [...FOOD_KEYWORDS, "가전", "침구", "완구", "신발"] },
  모자: { expect: ["모자", "캡", "비니"], conflict: [...FOOD_KEYWORDS, "가전", "침구", "완구"] },
  원피스: { expect: DRESS_EXPECT, conflict: APPAREL_CONFLICT },
  티셔츠: { expect: T_SHIRT_EXPECT, conflict: APPAREL_CONFLICT },
  아우터: { expect: OUTER_EXPECT, conflict: APPAREL_CONFLICT },
  니트: { expect: KNIT_EXPECT, conflict: APPAREL_CONFLICT },
  맨투맨: { expect: SWEAT_EXPECT, fallbackExpect: ["티셔츠"], conflict: APPAREL_CONFLICT },
  바지: { expect: PANTS_EXPECT, conflict: APPAREL_CONFLICT },
  스커트: { expect: SKIRT_EXPECT, conflict: APPAREL_CONFLICT },
  수영복: { expect: SWIMWEAR_EXPECT, conflict: APPAREL_CONFLICT },
  완구: { expect: ["완구", "장난감", "인형", "블록", "퍼즐"], conflict: [...FOOD_KEYWORDS, "의류", "가전"] },
  "홈/리빙": {
    expect: ["침구", "홈웨어", "생활", "리빙", "수건", "커튼", "쿠션", "이불", "베개", "매트"],
    conflict: FOOD_KEYWORDS,
  },
  뷰티: { expect: ["화장품", "뷰티", "스킨케어", "메이크업", "향수"], conflict: [...FOOD_KEYWORDS, "가전", "침구"] },
  // N-3.33 — 실제 Naver 카테고리 트리 전수조사(fetchNaverAllCategories, 4999개
  // leaf)로 확인한 문자열만 쓴다("아로마"/"방향"은 "아로마테라피"(바디케어)/
  // "차량용방향제"/"방향지시등" 등과 겹쳐 오탐 위험이 커서 제외했다 — 실측
  // 확인: 캔들: ["캔들","향초","디퓨저"]로 좁히면 가구/인테리어 > 인테리어소품 >
  // 아로마/캔들용품 하위 8개 leaf만 정확히 매칭되고 오탐 0건).
  캔들: { expect: ["캔들", "향초", "디퓨저"], conflict: [...FOOD_KEYWORDS, "가전", "의류", "신발", "가방"] },
  // SmartStore 플로우 개선 STEP1 — product-resolver.ts에 새로 추가한 4개
  // productType의 대응 항목. expect 문자열은 실제 Naver leaf category 4999개
  // 전수조사(fetchNaverAllCategories)로 확인된 것만 썼다(캔들 항목과 같은
  // 원칙) — 예: "가구" 356개, "디지털" 693개, "반려동물" 121개, "문구" 151개
  // leaf에서 실제로 등장함을 확인.
  가구: { expect: ["가구"], conflict: [...FOOD_KEYWORDS, "의류", "신발", "가방", "완구"] },
  "가전/디지털": { expect: ["디지털", "가전"], conflict: [...FOOD_KEYWORDS, "의류", "신발", "가방", "완구", "가구"] },
  반려동물용품: { expect: ["반려동물"], conflict: [...FOOD_KEYWORDS.filter((k) => k !== "간식"), "의류", "신발", "가방"] },
  "문구/사무용품": { expect: ["문구"], conflict: [...FOOD_KEYWORDS, "의류", "신발", "가방", "완구"] },
  // GOLF-01.5 축 B — 골프 5종. 값과 이유는 이 파일 위쪽 GOLF_DOMAIN_PROFILES
  // 주석에 있다(TDZ 때문에 선언이 이 표보다 앞에 있어야 한다).
  ...GOLF_DOMAIN_PROFILES,
};

/** CPO 지시(2026-08-07, kids hat 실측 사례) — category-resolver-v3.ts가
 * predict API 후보만으로는 정답을 놓칠 때(아래 함수 주석 참고) 카테고리
 * 트리를 직접 훑어 후보를 보강한다 — 이때 "어떤 키워드로 트리를 훑을지"는
 * 여기 DOMAIN_PROFILES가 유일한 기준이어야 한다(판단 기준이 두 곳에 있으면
 * 어긋난다). productType이 이 표에 없으면 undefined — 호출자는 트리 탐색을
 * 생략해야 한다(추측 금지). */
export function getProductTypeExpectKeywords(productType: string): string[] | undefined {
  const profile = DOMAIN_PROFILES[productType];
  return profile ? [...profile.expect, ...(profile.fallbackExpect ?? [])] : undefined;
}

export interface CategoryScoreResult {
  /** 0~100. */
  score: number;
  /** 왜 이 점수인지 사람이 읽는 문장 — Trace Log/UI에 그대로 노출한다. */
  reason: string;
  /** true면 상품유형과 명백히 다른 도메인 — 자동 선택 대상에서 제외해야 한다. */
  conflict: boolean;
}

/** CEO 피드백(2026-08-07, 실측 사례 — "kids hat") — "야구모자"(코드 81536)와
 * "남성모자"(코드 69741) 둘 다 predict API가 줬는데, 정답인 "패션의류잡화 >
 * 영유아동 신발/잡화/기타의류(0~17세) > 남녀공용잡화 > 모자 > 공용"보다 높은
 * 점수를 받았다. 1차 수정(카테고리 "이름"만 아동 키워드 대조)으로는 안 됐다
 * — categoryPath가 항상 빈 배열로 호출되고 있었기 때문(호출부 category-
 * resolver-v3.ts가 predict API 응답에는 없는 path를 아예 안 채워서 대조
 * 대상이 리프 이름 하나뿐이었다). 카테고리 트리 전체를 이미 갖고 있으므로
 * (category-tree.ts, CategoryTreeBrowser에 이미 사용 중) 이제 categoryPath에
 * 실제 조상 경로 전체("패션의류잡화","영유아동 신발/잡화/기타의류(0~17세)",
 * "남녀공용잡화","모자","공용")를 채워서 넘긴다 — 이 함수는 그 전체 경로
 * 텍스트를 대조 대상으로 쓴다. 성별(gender)도 같은 방식으로 추가한다 —
 * "공용"/"남녀공용" 같은 유니섹스 표기까지 신호로 반영해야 이 실측 사례처럼
 * 여러 후보가 동점에 가까울 때 정답이 명확히 위로 올라온다. */
/**
 * TTAEJYO 2.0(CEO 지시, 2026-09-12) — 여기 있던 KIDS_PATH_KEYWORDS /
 * ADULT_GENDERED_PATH_KEYWORDS 두 상수를 profiles.ts로 옮겼다(값은 그대로).
 *
 * 옮긴 이유가 이번 스프린트의 핵심 버그다. 이 보정은 지금까지 **한 방향으로만**
 * 작동했다: 아동 신호일 때 성인 경로를 -30 하지만, 성인 신호일 때 아동 경로는
 * 한 푼도 깎지 않았다. 그래서 여성 원피스를 넣으면 "유아동 원피스" 후보가
 * expect 히트(원피스)로 95점을 그대로 받고 1순위가 됐다 — 아동 상품에서
 * 그토록 조심스럽게 막아 온 사고가 반대 방향으로는 통째로 뚫려 있었다.
 *
 * 두 상수를 프로필의 platformPathKeywords / conflictPathKeywords로 바꾸면
 * 방향이 저절로 대칭이 된다. 아동 프로필의 두 목록이 옛 상수와 같은 값이라
 * **아동 상품의 점수는 한 점도 달라지지 않는다**(category-resolver-p13c1
 * 테스트가 그 사실을 고정한다).
 */
const UNISEX_PATH_KEYWORDS = ["남녀공용", "공용", "유니섹스"];
const GIRL_PATH_KEYWORDS = ["여아", "걸즈"];
const BOY_PATH_KEYWORDS = ["남아", "보이즈"];

/**
 * categoryName/categoryPath(쿠팡이 돌려준 카테고리 이름과, 그 카테고리의
 * 전체 조상 경로)가 signals(CartPilot이 이미 판단해둔 상품유형/연령대/성별)와
 * 말이 되는지 대조한다. 신호를 못 정한 항목(productType null, ageGroup/gender
 * unknown)은 "틀렸다"고 단정할 근거가 없으므로 그 항목은 건드리지 않는다 —
 * 정보 부족을 오답으로 취급하지 않는다.
 */
export function scoreCategoryCandidate(
  categoryName: string,
  categoryPath: string[],
  signals: Pick<ProductSignals, "productType" | "ageGroup" | "gender" | "sleeve" | "neckline">,
): CategoryScoreResult {
  const nameText = [categoryName, ...categoryPath].join(" ");
  // 연령·성별·상품유형만으로 카테고리 프로필을 고른다(텍스트/브랜드는 여기
  // 없으므로 넘기지 않는다 — 없는 근거를 지어내지 않는다). 못 고르면 null이고,
  // 그때 아래 보정은 통째로 생략된다 = 이 함수의 기존 동작 그대로다.
  const detection = detectCategoryProfile(signals);
  const genderKeywords: Record<string, string[]> = {
    unisex: UNISEX_PATH_KEYWORDS,
    girl: GIRL_PATH_KEYWORDS,
    boy: BOY_PATH_KEYWORDS,
    women: ["여성"],
    men: ["남성"],
  };
  const hasGenderSignal = !!signals.gender && signals.gender !== "unknown";

  const applyDemographicAdjustment = (result: CategoryScoreResult): CategoryScoreResult => {
    if (result.conflict) return result;
    let { score, reason } = result;

    if (detection) {
      // 보정폭(+5 / -30)은 손대지 않는다. 바뀐 것은 "무엇을 아동 경로로 보는가"가
      // 프로필에서 오게 된 것뿐이고, 아동 프로필의 값이 옛 상수와 같아서 아동
      // 상품에서는 결과가 완전히 동일하다.
      const { fit, keyword } = fitCategoryPath(detection.profile, nameText);
      if (fit === "MATCH") {
        score = Math.min(100, score + 5);
        reason += ` 카테고리 경로가 ${detection.profile.label}(${keyword})이라 상품 신호(${detection.reason})와도 일치합니다.`;
      } else if (fit === "CONFLICT") {
        score = Math.max(0, score - 30);
        reason += ` 다만 카테고리 경로가 다른 카테고리("${keyword}")로 보여 상품 신호(${detection.reason})와 어긋날 수 있습니다.`;
      }
    }

    if (hasGenderSignal) {
      const expectedGenderKeywords = genderKeywords[signals.gender] ?? [];
      const genderHit = expectedGenderKeywords.find((kw) => nameText.includes(kw));
      if (genderHit) {
        score = Math.min(100, score + 3);
        reason += ` 카테고리 경로에 성별 표기("${genderHit}")가 있어 성별 신호(${signals.gender})와도 일치합니다.`;
      } else if (signals.gender !== "unisex") {
        // unisex 신호일 때는 성별 특정 카테고리(여성/남성)를 아래서 감점하지
        // 않는다 — 쿠팡이 유니섹스 하위분류를 안 나누는 카테고리가 흔해서,
        // "공용" 표기가 없다고 바로 틀렸다고 보면 정상 후보까지 걸러진다.
        const mismatchedGenderHit = Object.entries(genderKeywords)
          .filter(([g]) => g !== signals.gender)
          .flatMap(([, kws]) => kws)
          .find((kw) => nameText.includes(kw));
        if (mismatchedGenderHit) {
          score = Math.max(0, score - 10);
          reason += ` 다만 카테고리 경로가 다른 성별("${mismatchedGenderHit}") 대상으로 보여 성별 신호(${signals.gender})와 어긋날 수 있습니다.`;
        }
      }
    }

    /* 🔵 CATEGORY-POLO-01 — 소매·깃. 신호가 «있을 때만» 움직인다(없으면 점수 그대로).
       +1 은 동점을 가르는 폭이고, 소매가 반대인 경로는 -8 로 분명히 내린다.
       🔴 「폴라」(목폴라)는 「폴로」가 아니다 — 깃 일치 목록에 넣지 않는다. */
    if (signals.sleeve) {
      const pathLong = /긴팔|긴소매/.test(nameText);
      const pathShort = /반팔|반소매/.test(nameText);
      const pathSleeveless = /민소매|나시/.test(nameText);
      const wanted = signals.sleeve === "short" ? pathShort : pathLong;
      const opposite = signals.sleeve === "short" ? pathLong && !pathShort : pathShort && !pathLong;
      if (pathSleeveless || opposite) {
        score = Math.max(0, score - 8);
        reason += ` 다만 카테고리의 소매 길이가 상품(${signals.sleeve === "short" ? "반팔" : "긴팔"})과 다릅니다.`;
      } else if (wanted) {
        score = Math.min(100, score + 1);
        reason += ` 소매 길이(${signals.sleeve === "short" ? "반팔" : "긴팔"})도 일치합니다.`;
      }
    }
    if (signals.neckline === "collar") {
      if (/카라|폴로|피케/.test(nameText)) {
        score = Math.min(100, score + 1);
        reason += " 카라(깃) 상의 분류입니다.";
      } else if (/라운드넥|브이넥|폴라|후드|맨투맨/.test(nameText)) {
        score = Math.max(0, score - 3);
        reason += " 다만 카테고리의 목 모양이 카라(깃) 상의와 다릅니다.";
      }
    }

    return { ...result, score, reason };
  };

  if (!signals.productType) {
    return applyDemographicAdjustment({
      score: 50,
      reason: "상품유형을 특정하지 못해 카테고리 이름 대조를 생략했습니다.",
      conflict: false,
    });
  }
  const profile = DOMAIN_PROFILES[signals.productType];
  if (!profile) {
    return applyDemographicAdjustment({
      score: 50,
      reason: `상품유형("${signals.productType}")에 대한 대조 기준이 아직 없습니다.`,
      conflict: false,
    });
  }
  const conflictHit = profile.conflict.find((kw) => nameText.includes(kw));
  if (conflictHit) {
    return {
      score: 5,
      reason: `카테고리 이름에 "${conflictHit}"가 있어 상품유형("${signals.productType}")과 명백히 다른 도메인입니다.`,
      conflict: true,
    };
  }
  const expectHit = profile.expect.find((kw) => nameText.includes(kw));
  if (expectHit) {
    return applyDemographicAdjustment({
      score: 95,
      reason: `카테고리 이름에 "${expectHit}"가 있어 상품유형("${signals.productType}")과 일치합니다.`,
      conflict: false,
    });
  }
  const fallbackHit = profile.fallbackExpect?.find((kw) => nameText.includes(kw));
  if (fallbackHit) {
    return applyDemographicAdjustment({
      score: 90,
      reason: `카테고리 이름에 "${fallbackHit}"가 있어 상품유형("${signals.productType}")과 가까운 분류입니다.`,
      conflict: false,
    });
  }
  return applyDemographicAdjustment({
    score: 60,
    reason: `카테고리 이름에서 상품유형("${signals.productType}")과 직접 일치하는 단어는 못 찾았지만, 충돌하는 단어도 없습니다.`,
    conflict: false,
  });
}
