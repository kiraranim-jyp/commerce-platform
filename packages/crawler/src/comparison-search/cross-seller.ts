/**
 * MATCHING-2.0-CORE(CEO 지시, 2026-09-13) — 판매처가 다른 두 상품이 같은 물건인지
 * 판정한다. 어느 쪽에서 출발해도 같은 답이 나와야 한다.
 *
 * ══ 이 파일이 기존 판정기와 다른 점 ═══════════════════════════════════════════
 *
 * scoreCandidateMatch()는 "질의"와 "후보"를 구분한다. 그래서 질의 쪽에만 적용되는
 * 규칙이 실제로 있다(예: 질의 색상이 4자 이상이면 후보 제목에서 그 말을 찾아본다).
 * 그런 규칙이 하나라도 있으면 A→B와 B→A가 다른 답을 낼 수 있다. 실제로 그랬다.
 *
 * 여기서는 "질의"와 "후보"라는 개념 자체를 없앤다. 두 개의 ProductFacts가 있고,
 * 둘 사이의 관계만 있다. 방향 대칭은 관례가 아니라 구조로 보장한다 — 아래
 * orderPair()가 두 쪽을 **고정된 순서**로 다시 세운 뒤에야 계산이 시작되므로,
 * compare(a,b)와 compare(b,a)는 말 그대로 동일한 계산을 실행한다.
 *
 * ══ 증거는 합산하되, 대체하지 않는다 ═════════════════════════════════════════
 *
 * 어떤 신호 하나도 혼자서 "동일상품"을 만들 수 없다. 색상이 같다고, 소재가
 * 같다고, 제목이 비슷하다고 동일상품이 되지 않는다 — 같은 브랜드 안에서 그런
 * 일치는 흔하다. 서로 다른 축에서 최소 SAME_MIN_AXES개가 동시에 맞을 때만
 * 동일상품이라고 말한다. **브랜드 품번도 예외가 아니다**(MATCHING-3.1, 아래
 * "품번은 가장 강한 증거이지 면제권이 아니다" 참고) — 품번은 가장 큰 점수를
 * 받지만, 그 점수도 혼자서는 SAME_MIN_AXES에 닿지 못한다.
 *
 * ══ 강한 반증은 점수로 뒤집을 수 없다 ════════════════════════════════════════
 *
 * 성인↔아동, 남성↔여성, 상품군 충돌, 명백한 색상 충돌, 모델코드 충돌 —
 * 이 다섯은 점수를 **보기 전에** 판정을 끝낸다(evaluate()의 첫 return). 점수가
 * 아무리 높아도 도달할 수 없는 자리에 있다는 뜻이고, 구조상 역전이 불가능하다.
 * 실측 근거: B226AC114(아동 스웨트셔츠)와 B226AD013(여성 티셔츠)은 제목·소재·
 * 브랜드가 전부 겹쳐서 텍스트 점수로는 높게 나오지만, 대상 연령층과 색상이
 * 서로 반증한다.
 *
 * ══ 품번은 가장 강한 증거이지 면제권이 아니다 ════════════════════════════════
 *
 * MATCHING-3.1(CEO 지시, 2026-09-14). 여기에는 원래 `if (identifierConfirmed)
 * return "SAME"` 한 줄이 있었다 — 품번이 같으면 보류도, 브랜드 확인도, 축 개수도
 * 보지 않고 즉시 동일상품이었다. 그 전제("브랜드 품번이 같으면 같은 상품")가
 * 실측 데이터에서 깨진다. junioredition.com 은 서로 다른 두 상품에 **글자 하나까지
 * 같은 Product Code** 를 적는다(2026-09-14 라이브 실측, `/products/*.js` 원문):
 *
 *   Minnie Newborn Body  / Minnie Newborn Onesie      둘 다 KS106168-P05261
 *   Bubble Sweatshirt Grey Melange / Graystone / Conker Stripe   둘 다 AW26MS185
 *   Giulia Flower Sandals Ombretto Pink / Cacao / Bubblegum Pink Patent  전부 01325
 *
 * 그래서 품번 일치는 이제 **가장 강한 축**(IDENTIFIER_AXIS_POINTS)으로 들어가고,
 * 등급 규칙은 하나만 남는다 — 보류 없음 · 브랜드 확인 · 축 합계 SAME_MIN_AXES.
 * 임계값은 한 칸도 움직이지 않았다.
 */
import {
  brandIdentitiesCompatible,
  buildSizeProfile,
  extractUrlSlug,
  materialCompositionKey,
  normalizeFactText,
  parseMaterialComposition,
  resolveAdultGender,
  resolveAudienceGroup,
  resolveAudienceLine,
  resolveBrandIdentity,
  resolveColorHueGroups,
  resolveGarmentForms,
  tokenizeFactText,
  type AudienceGroup,
  type AudienceLine,
  type ColorHueGroup,
  type GarmentForm,
  type GenderGroup,
  type ProductFacts,
  type SizeSystem,
} from "@commerce/shared";
/**
 * 🔵 SPRINT2-FOLLOWUP ② — **같은 패키지** 의 기존 등록부다(순환 없음).
 * 🔴 `packages/shared` 의 `resolveBrandIdentity` 는 이 등록부를 **볼 수 없다**(의존성이 `{}`) —
 *    그래서 연결 자리가 **여기** 이고, 그것이 「기존 자산 재사용」의 유일한 지점이다.
 */
import { isKnownProductBrand, lookupBrandByAliasInTitle } from "./brand-alias";
import { extractCategoryTaxon, type CategoryTaxon } from "./match";
import { compareModelCode } from "./model-code";
import { officialStoreBrandForHost } from "./seller-facts";

/** match-display.ts(apps/admin)의 MatchDisplayTier와 같은 말을 쓴다 — 판정과
 * 표시가 다른 어휘를 쓰면 "🟢이 무슨 뜻이냐"가 화면마다 달라진다. */
export type CrossSellerVerdict = "SAME" | "PRESUMED_SAME" | "SIMILAR" | "UNKNOWN" | "CONFLICT";

export type CrossSellerConflict =
  | "AUDIENCE"
  | "GENDER"
  | "CATEGORY"
  | "COLOR"
  | "MODEL_CODE"
  /** P0-A.27 — 구성(세트/멀티팩)이 다르다. compareComposition 참고. */
  | "COMPOSITION";

/** SAME으로 올라가는 것을 막지만, CONFLICT로 끌어내리지는 않는 반증. "다르다고
 * 말할 만큼은 아니지만, 같다고 확정할 수는 없다"는 상태다. */
export type CrossSellerBlocker =
  /**
   * 🔴🔴 WU-044 — **색조는 같은데 색상 «이름» 이 다르다.**
   *
   * `compareColor` 는 색조 그룹(GREY/BLUE…)을 비교한다. 그래서 같은 모델의 서로
   * 다른 colorway 가 **같은 색** 으로 읽힌다 — 실측:
   * ```
   * Grey Melange ↔ Graystone    둘 다 GREY → match  🔴 Human 은 DIFFERENT
   * ```
   * 🟢 그래서 **이미 추출돼 있는 색상 문자열** 을 이름 수준에서 한 번 더 본다.
   * 🔴 **새 색상 사전이 아니다** — 오히려 색조 사전에 «덜» 기대는 방향이다.
   * 🔴 **충돌이 아니라 보류** 다 — 다국어/표기 차이(「그레이 멜란지」↔「Grey Melange」)로
   *    이름이 갈릴 수 있고, 그때 DIFFERENT 로 단정하면 그것이 새 오류가 된다.
   *    실측 26쌍에서 **「이름다름 × Human SAME」은 0** 이었지만 N 이 작고
   *    한글 색상 표기가 표본에 **없었다**(미측정).
   */
  | "COLOR_VARIANT"
  | "MATERIAL"
  | "FIT"
  | "SIZE_SYSTEM"
  | "BRAND_UNCONFIRMED"
  /**
   * 🔵 KIDS 필수정보 흐름(CPO 승인 2026-12-16) — 「브랜드 미확인」을 **어느 쪽이 비었는가** 로 가른다.
   *
   * 🔴 「원본 누락」(입력 문제)과 「후보 누락」(증거 문제)은 원인과 책임 단계가 다르다.
   *    한 토큰으로 합치면 화면과 로그가 둘을 구분할 수 없다(C50·C51·C14 ↔ C27·C11·C37 실측).
   * 🔴 **진단 정보만 바뀐다** — 둘 다 「확인 못 했다」라서 관측된 차이 표에 넣지 않고,
   *    verdict(보류)·가격 집계 자격은 `BRAND_UNCONFIRMED` 와 **같다**.
   *    소비자는 `isBrandUnconfirmedBlocker` 하나로 셋을 같은 부류로 읽는다.
   * 🟢 `BRAND_UNCONFIRMED` 는 **지우지 않는다** — 저장된 과거 기록·fixture 가 그 이름을 쓴다.
   */
  | "SOURCE_BRAND_UNCONFIRMED"
  | "CANDIDATE_BRAND_UNCONFIRMED"
  | "NO_TITLE_OVERLAP"
  | "GARMENT_FORM"
  /** P0-A.29-A — 양쪽 브랜드를 «읽었는데 서로 달랐다». 확인 못 한 것
   *  (BRAND_UNCONFIRMED)과 구분한다 — 무게는 같지만 사실이 다르다. */
  | "BRAND_MISMATCH"
  /** MATCHING-3.2-B — 양쪽이 서로 다른 아동 연령 라인(아기/아동/주니어)을 **직접
   * 말했다**. 충돌이 아니라 보류다 — compareAudienceLine 주석 참고. */
  | "AUDIENCE_LINE"
  /**
   * 🔵🔵🔵 AGE-LINE-POLICY-01 — **품번은 달랐지만 핵심 상품명이 완전히 같다.**
   *
   * 🔴 MODEL_CODE **충돌은 그대로 적힌다**(셀러가 사유를 잃지 않는다). 이 blocker 가
   *    하는 일은 하나다 — 그 충돌이 **조기 반환으로 후보를 죽이지 않게** 하면서
   *    동시에 **SAME 으로는 못 가게** 묶는다(verdict 는 blocker 가 있으면 SAME 불가).
   * 🔴 즉 결과는 **보류(PRESUMED_SAME) 이하** 다 — 「AB/AC 를 SAME 으로 만드는 규칙이
   *    아니다」(CPO 명시).
   */
  | "MODEL_CODE_AGE_LINE"
  /**
   * 🔵 IDENTITY-CODE-01(CPO 결정 2026-12-23) — **같은 품번 체계 안의 서로 다른 일련번호.**
   * 브랜드+상품명이 같아도 서로 다른 명시적 품번이면 자동 SAME 으로 확정하지 않는다(보류).
   * 🔴 공식몰 근거가 있으면 보류가 아니라 CONFLICT(EXCLUDE)다 — 이 보류는 «근거 부족» 의 자리다.
   */
  | "MODEL_CODE_SERIAL"
  | "SAME_SELLER_DISTINCT_LISTING";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * MI-3 / P0-1(CPO 지시, 2026-09-26) — **「관측된 차이」와 「확인 못 했다」를 가른다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 바로 위 주석이 blocker 를 「다르다고 말할 만큼은 아니지만, 같다고 «확정할 수는
 * 없다»」로 정의한다. 그런데 `EXACT_IDENTIFIER` 가 바로 그 «확정» 이다 — 품번이
 * 같으면 blocker 를 지나쳐 확정 등급이 나갔다(match-truth.ts 의 식별자 우선 return).
 *
 * 🔴 그래서 blocker 를 두 부류로 나눈다. 기준은 하나다:
 *
 *     관측된 차이    두 상품에서 «서로 다른 값을 읽었다»
 *     확인 못 했다    읽지 못해서 비교 자체를 하지 못했다
 *
 * 앞의 것은 「확정하지 말라」는 근거가 되고, 뒤의 것은 되지 않는다. 읽지 못한 것을
 * 반증으로 쓰면 정보가 부족한 판매처의 «진짜 동일상품» 이 식별자가 있는데도
 * 깎인다 — 실측 골든케이스(포레포레 PP24KASHE1195NER: partial 식별자 + 낮은 텍스트
 * 점수)가 정확히 그 모양이고, 그것은 지켜야 한다.
 *
 * 🔴 blocker 를 새로 추가할 때는 이 표에도 넣어야 한다. 빠지면 조용히 「확인 못
 * 했다」로 취급되고 그 순간 이 결함이 되살아난다 — 테스트가 누락을 센다.
 */
const OBSERVED_DIFFERENCE_BLOCKERS: ReadonlySet<CrossSellerBlocker> = new Set([
  /* 소재·핏·사이즈 체계·상품 형태 — 양쪽에서 서로 다른 값을 «읽었다». */
  "MATERIAL",
  "FIT",
  "SIZE_SYSTEM",
  "GARMENT_FORM",
  /* 브랜드를 읽었는데 달랐다. BRAND_UNCONFIRMED 와 «다른» 사실이다. */
  "BRAND_MISMATCH",
  /* 양쪽이 서로 다른 아동 연령 라인을 직접 말했다. */
  "AUDIENCE_LINE",
  /* 제목이 하나도 겹치지 않는다 — 겹침이 «없다» 는 관측이다. */
  "NO_TITLE_OVERLAP",
  /* 🔴 같은 판매처가 서로 다른 두 상품으로 진열했다. 품번 재사용의 직접 증거다 —
     판매처 «스스로» 다른 상품이라고 말하고 있다. */
  "SAME_SELLER_DISTINCT_LISTING",
  /** 🔵 AGE-LINE-POLICY-01 — 품번을 **읽었고 서로 달랐다**. 「확인 못 했다」가 아니다. */
  "MODEL_CODE_AGE_LINE",
]);

/**
 * 이 보류들 중 «관측된 차이» 가 하나라도 있는가.
 *
 * 🔴 `BRAND_UNCONFIRMED` 는 여기에 «들어가지 않는다». 「양쪽 브랜드를 확인하지
 * 못했다」는 모름이고, 모르는 것을 반증으로 쓰지 않는다.
 */
export function hasObservedDifference(
  blockers: readonly { blocker: CrossSellerBlocker }[] | undefined | null,
): boolean {
  if (!blockers) return false;
  return blockers.some((entry) => OBSERVED_DIFFERENCE_BLOCKERS.has(entry.blocker));
}

/** 🔴 테스트가 「새 blocker 가 분류표에서 빠졌는지」를 세는 지점. */
export const OBSERVED_DIFFERENCE_BLOCKER_LIST: readonly CrossSellerBlocker[] = [
  ...OBSERVED_DIFFERENCE_BLOCKERS,
];

/**
 * 🔵 KIDS 필수정보 흐름 — 「브랜드 미확인」 부류 술어(owner: `brand-unconfirmed.ts`).
 * 🔴 관측된 차이 분류표 «밖» 에 둔다 — 「모른다」는 차이가 아니다(stage7-2 C-3 가 그 구간을 지킨다).
 */
export { BRAND_UNCONFIRMED_BLOCKERS, isBrandUnconfirmedBlocker } from "./brand-unconfirmed";

export type CrossSellerAxis =
  | "TITLE"
  | "MODEL_CODE"
  | "CATEGORY"
  | "COLOR"
  | "MATERIAL"
  | "FIT"
  | "AUDIENCE"
  | "SIZE"
  | "IMAGE";

export interface CrossSellerMatch {
  verdict: CrossSellerVerdict;
  /** 어떤 축이 몇 점씩 근거가 됐는지. 점수 하나로 뭉개지 않는다 — "왜 91%인가"가
   * 아니라 "무슨 근거로 같다고 봤는가"를 사람이 읽을 수 있어야 한다. */
  axes: { axis: CrossSellerAxis; points: number; detail: string }[];
  conflicts: { conflict: CrossSellerConflict; detail: string }[];
  blockers: { blocker: CrossSellerBlocker; detail: string }[];
  /** 브랜드 품번(설명문 라벨 또는 URL 앞머리)이 실제로 일치했는지. **이 값이
   * 참이라고 해서 verdict가 SAME이 되지는 않는다**(MATCHING-3.1) — 품번은 가장
   * 강한 축 하나로 점수에 들어갈 뿐이고, 등급은 언제나 보류·브랜드·축 합계로
   * 정해진다. 보고/디버깅용 사실 기록이다. */
  identifierConfirmed: boolean;
  /**
   * 🔵🔵 CORE SPRINT 3 STEP 4-E — **SAME 이 «어느 핵심 조합» 으로 섰는가.**
   *    `BRAND_CODE` 브랜드+품번 · `BRAND_NAME` 브랜드+상품명 · `BRAND_CODE_NAME` 셋 다.
   *    🔴 null = 핵심 조합이 아니다(기존 축 합계로 선 SAME 이거나 SAME 이 아니다).
   *    🔴 이 값은 **동일상품 판정의 근거** 이고 **가격 집계 자격이 아니다** — 자격은
   *       `domestic-price-aggregation-basis.ts` 가 따로 정한다(브랜드+상품명은 셀러 확인 전 제외).
   */
  identityBasis?: CrossSellerIdentityBasis | null;
  /**
   * 🔵 핵심 조합 SAME 에서 **보류가 아니라 «관측» 으로 내린 차이**(소재·핏·연령 라인·품번 다름).
   *    🔴 지우지 않는다 — 근거로 보존한다(CPO: 「소재 정보는 Evidence 로 보존」).
   *    🔴 선택 칸인 이유 — 이 타입을 직접 만드는 기존 소비자(테스트 하니스)를 깨지 않는다. 생산자는 항상 채운다.
   */
  observedDifferences?: { blocker: CrossSellerBlocker; detail: string }[];
  /** 🔵 세션 4 — 핵심 조합 없이 축 합계(`SAME_MIN_AXES`)만으로 선 SAME. 🔴 품번 근거가 아니다(CODE_CONFIRMED 금지). */
  axisSumOnly?: true;
  /** 사람이 읽는 한 줄 근거 목록(화면/로그용). */
  reasons: string[];
}

/**
 * 🔵🔵🔵 CORE SPRINT 3 STEP 4-E(CPO 결정 A · 2026-12-16) — **핵심 식별 조합**.
 *    전략 §3·§9 D1·D2: 키즈↔성인 · 단품↔세트/N팩 제외를 먼저 보고, 그 다음
 *    「브랜드+품번」 또는 「브랜드+상품명」 중 하나가 실제 페이지 근거로 확인되면 SAME.
 */
export type CrossSellerIdentityBasis = "BRAND_CODE" | "BRAND_NAME" | "BRAND_CODE_NAME";

/**
 * 🔵 핵심 조합이 확인됐을 때 **SAME 을 막지 않는** 보류.
 *    전략: 소재 차이 단독 제외 금지 · 품번이 없거나 달라도 브랜드+상품명이면 자동 HOLD 금지 ·
 *    아동 연령 라인(아기↔아동)은 키즈↔성인 제외가 아니다 · 브랜드+품번이면 제목 표기(언어) 차이로 막지 않는다.
 * 🔵🔵 `COLOR_VARIANT` — CPO 최종 판정(세션 4): **색상은 필수 동일성 조건이 아니다.** 핵심 조합이 확인되면
 *    색상 이름 차이는 옵션 차이로 관측에 남기고 SAME 을 막지 않는다. WU-071 사람 DIFFERENT 는 «정책 충돌 사례» 로
 *    보존한다(테스트 데이터이지 정책 근거가 아니다).
 * 🔴 여기 없는 보류는 **그대로 SAME 을 막는다** — `SAME_SELLER_DISTINCT_LISTING` · `GARMENT_FORM`
 *    (색상 외의 «다른 디자인·상품» 차이는 별도 근거로 계속 보호한다).
 * 🔵 `FIT` — CPO 판정(세션 3): 핵심 조합이 확인되면 핏 차이만으로 SAME 을 막지 않는다. 🔴 핏 «비교» 는
 *    그대로다(R1 loose↔relaxed 동등성 · 다른 핏은 다른 핏으로 기록) — 결과가 보류가 아니라 관측으로 남을 뿐이다.
 */
/**
 * 🔵 핵심 조합이어도 **그대로 CONFLICT** 인 충돌 — D2 하드 제외 **둘뿐** 이다(대상 키즈↔성인 · 구성 단품↔세트/N팩).
 * 🔴🔴 CPO 최종 판정(세션 4) — `COLOR` 는 **하드 제외가 아니다.** 핵심 조합이면 색상 충돌은 옵션 차이로 근거에 남는다.
 *    🔴 이 집합에 무엇을 더하는 것은 **CPO 승인 사안** 이다.
 */
export const COMBO_HARD_CONFLICTS: ReadonlySet<CrossSellerConflict> = new Set<CrossSellerConflict>([
  "AUDIENCE",
  "COMPOSITION",
]);

const IDENTITY_COMBO_NON_BLOCKING: ReadonlySet<CrossSellerBlocker> = new Set<CrossSellerBlocker>([
  "COLOR_VARIANT",
  "MATERIAL",
  "FIT",
  "AUDIENCE_LINE",
  "MODEL_CODE_AGE_LINE",
  "NO_TITLE_OVERLAP",
]);

/** 이미지 증거는 호출부가 미리 계산해서 넣어준다 — 이 함수는 네트워크를 모른다
 * (순수 함수여야 같은 입력에 늘 같은 답이 나오고, 테스트가 고정된다). */
export interface CrossSellerImageEvidence {
  minDistance: number | null;
}

/**
 * 이미지 거리 임계값을 여기서 따로 정하는 이유.
 *
 * image-evidence.ts의 기존 기준(<=10)은 "같은 파일인가"를 묻는 중복제거용 값이라,
 * 판매처가 각자 촬영한 사진에는 원리상 한 번도 걸리지 않는다(실측 3쌍 전부
 * 100 언저리). 그 기준을 그대로 둔 채 매칭에 연결하면 이미지 축은 항상 "근거
 * 없음"이고, 연결하지 않은 것과 똑같다.
 *
 * 실측값은 동일상품 86 < 완전히 다른 상품 107 < 유사한 다른 상품 119였다. 순서
 * 자체는 옳다. 그래서 유일하게 측정된 동일상품(86)과 가장 가까운 비동일상품
 * (107) 사이에, 양쪽에 여유를 두고 선을 긋는다.
 *
 * 다만 측정이 3쌍뿐이다. 그래서 이 축은 **SAME 판정의 정원에 들어가지 못한다**
 * (evaluate()의 coreAxisCount에서 IMAGE를 뺀다). 이미지는 SIMILAR을 PRESUMED_SAME
 * 으로 올릴 수는 있어도, 혼자 힘으로 가격 비교에 쓰이는 등급을 만들지는 못한다.
 * 쌍이 더 쌓이면 그때 정원에 넣을지 다시 본다.
 */
export const CROSS_SELLER_IMAGE_STRONG_MAX_DISTANCE = 95;

/** 서로 다른 축 몇 개가 동시에 맞아야 "동일상품"이라고 말할 것인가.
 *
 * ── 여기 있던 근거는 실측으로 틀렸다(MATCHING-2.0-INTEGRATION-3, 2026-09-13) ──
 * 원래 이 자리에는 이렇게 적혀 있었다: "상품군=스웨트셔츠 · 색상=회색 계열 ·
 * 소재=Organic Cotton 100% · 핏=Loose fit · 대상=아동 · 사이즈 체계=연령형을
 * 동시에 만족하는 것은 B226AC114 하나뿐이다." 표본이 여섯 개 상품이었다.
 *
 * bobochoses.com 카탈로그 전체(3,000건)를 실제로 받아 세어 보니 그 여섯 조건을
 * 동시에 만족하는 상품은 하나가 아니라 **최소 여섯 개**다. 색상·소재·핏이 전부
 * 설명문 한 문장에서 나오는데, "Light heather grey sweatshirt. Organic Cotton
 * 100%. Loose fit. Responsibly made in Portugal."이라는 **글자 하나까지 같은
 * 문장을 여섯 상품이 공유**하기 때문이다(B226AC114, B226AC049, B226AC027,
 * B226AC036, B226AB055, B226AB058). 즉 그 세 축은 독립된 세 근거가 아니라 한
 * 문장을 세 번 센 것이고, 상품군·대상·사이즈는 아동 라인의 상수다.
 *
 * ── 그래서 이 숫자를 올리지 않았다 ──────────────────────────────────────────
 * 숫자를 6으로 올려도 위 여섯 상품은 여전히 전부 통과한다(점수가 7점이다).
 * 문제는 개수가 아니라 **세는 축이 상품을 구별하지 못한다**는 것이라, 숫자로는
 * 고쳐지지 않는다. 대신 구별하는 축(제목이 말하는 옷의 형태, GarmentForm)을
 * 판정에 들여보냈다 — compareGarmentForm 주석 참고. */
const SAME_MIN_AXES = 5;
const PRESUMED_SAME_MIN_AXES = 3;

/**
 * 브랜드 품번이 실제로 일치할 때 주는 점수.
 *
 * 두 가지를 동시에 만족해야 하는 숫자다.
 *  · 부분 일치(2점)보다 반드시 커야 한다 — 완전 일치가 부분 일치보다 약할 수 없다.
 *  · 혼자서는 SAME_MIN_AXES(5)에 닿지 못해야 한다 — 이 파일 맨 위의 "어떤 신호도
 *    혼자서 동일상품을 만들지 못한다"가 품번에도 그대로 적용된다는 뜻이고,
 *    MATCHING-3.1이 폐기한 것이 바로 그 예외다.
 * 3은 그 두 조건을 만족하는 유일한 값이다(4면 나머지 축 1개로 SAME이 된다).
 *
 * SAME_MIN_AXES / PRESUMED_SAME_MIN_AXES 는 건드리지 않았다 — 이 변경은 임계값을
 * 옮기는 것이 아니라, 임계값을 **건너뛰던 길**을 없애는 것이다.
 */
const IDENTIFIER_AXIS_POINTS = 3;

/** 제목 토큰 겹침이 이 이상이면 "핵심 상품명이 같다"고 본다(Jaccard). */
const STRONG_TITLE_OVERLAP = 0.5;

/* ─────────────────────────── 대칭 보조 함수 ─────────────────────────── */

function intersects<T>(a: Set<T>, b: Set<T>): boolean {
  for (const value of a) if (b.has(value)) return true;
  return false;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const value of a) if (b.has(value)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

function sharedTokens(a: Set<string>, b: Set<string>): string[] {
  const out: string[] = [];
  for (const value of a) if (b.has(value)) out.push(value);
  return out.sort();
}

/** 브랜드 이름은 판매처마다 표기가 조금씩 다르다(대소문자, 구두점). 한쪽이 다른
 * 쪽을 품는 경우까지 같은 것으로 본다 — includes는 양방향을 둘 다 확인하므로
 * 대칭이다. */
/**
 * P0-A.35 ④(CEO 지시, 2026-09-20) — 판정은 여기서 하지 않는다. 브랜드 표준화
 * 계층(@commerce/shared brand-identity)이 낸 핵심명을 «받아서» 비교만 한다.
 *
 * 전에는 vendor 원문을 그대로 놓고 `includes` 로 견줬다. 그래서
 * "Konges Sløjd A/S" ↔ "Konges Sløjd Clothing 30% Off Sale" 가 불일치였고,
 * 그것이 SAME 도달을 막는 단일 최대 원인이었다(실측: core>=5 인 7쌍 «전부»).
 */
/**
 * 🔵 **SPRINT 2 — `export` 만 더했다. 본문은 한 글자도 바뀌지 않았다.**
 *
 * 🔴 CPO ①「기존 `compareModelCode` + 브랜드 비교 **재사용**(새 함수 금지)」 때문이다.
 *    `domestic-stage-metrics.ts` 의 1차 식별 신호가 브랜드 비교를 **직접 만들면**
 *    브랜드 정책 owner 가 둘이 되고, 여기 주석이 기록한 그 실측
 *    (「Konges Sløjd A/S」↔「… 30% Off Sale」)을 그쪽은 모른 채 판단한다.
 * 🔴 공개된다고 **판정 축이 되는 것은 아니다** — 그 신호는 관측 전용이고
 *    `judgeDomesticCandidate` 를 대체하지 않는다(그 파일 머리 주석 · 계약으로 잠겼다).
 */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 **SPRINT2-FOLLOWUP ② — 등록부가 «이미 아는» 한글 표기를 비교에서 재사용한다**
 * ════════════════════════════════════════════════════════════════════════════
 * (CPO 승인 2026-11-16 · 「기존 자산 재사용·연결만 허용」)
 *
 * 🔴 **실측 손실** — B226AC038 라이브 계측에서 유일한 생존 후보가 이렇게 막혔다:
 * ```
 * 원상품 brand "Bobo Choses" ↔ vividvia brand **"보보쇼즈"**
 * 품번   B226AC038 ↔ B226AC038  **exact**
 * ⟹ blocker **BRAND_MISMATCH** ("브랜드 Bobo Choses ↔ 보보쇼즈")
 * ```
 * 🔴 그런데 **그 표기는 등록부에 «이미» 있다** — `brand-alias.ts` 의
 *    `{ brand: "Bobo Choses", alias: "보보쇼즈" }`(WU-151 실측 등록).
 *
 * ── 🔴 왜 «여기» 인가 (추출이 아니라 비교다) ─────────────────────────────────
 * ```
 * ❌ `product-url-facts` 에서 facts.brand 를 「Bobo Choses」로 **고쳐 쓰지 않는다** —
 *    그 값은 **판매처가 실제로 적은 값** 이고, WU-151 주석이 「소비처가 brandFromHtml
 *    (= facts.brand) 이므로 동작을 건드리면 **확정 브랜드가 움직인다**」고 금지했다.
 * 🟢 바뀌는 것은 **「두 표기를 같은 브랜드로 볼 수 있는가」** 하나다.
 * ```
 *
 * ── 🔴 이것은 「브랜드 불일치 차단 완화」가 아니다 ───────────────────────────
 * ```
 * 완화      = 서로 **다른 브랜드** 를 같다고 하는 것          ⟹ 하지 않았다
 * 이 연결   = **같은 브랜드의 등록된 다른 표기** 를 인식하는 것 ⟹ 거짓 신호 제거
 * 🟢 선례가 같은 파일에 있다 — 이 함수가 원래 `includes` 였을 때
 *    「Konges Sløjd A/S ↔ Konges Sløjd Clothing 30% Off Sale」가 불일치였고
 *    그것이 **SAME 도달을 막는 단일 최대 원인** 이었다(P0-A.35 ④).
 * 🔴 사정거리는 **등록부 4건** 뿐이다 — 신규 alias **0** · 음역 추론 **0** ·
 *    사전 확대 **0** · 도메인 조건 **0**.
 * ```
 * 🔴🔴 **품번 exact 를 SAME 으로 승격하지 않는다** — 이 함수는 **브랜드 축 하나** 만
 *    돌려주고, SAME 은 여전히 `SAME_MIN_AXES` 와 blocker 전수를 지나야 한다.
 */
function registryCanonicalBrand(raw: string): string | null {
  /** 🟢 이미 등록부의 정규 브랜드 문자열이면 그대로 쓴다(변환 0). */
  if (isKnownProductBrand(raw)) return raw;
  /**
   * 🔴 등록부에 **실측으로 올라온 표기** 만 역방향 조회한다. 그 함수가 쥔 **경계 규칙**
   *    (`WORDISH_RE`)이 「보보쇼즈풍」·「보보쇼즈st」를 **거부** 한다 ⟹ 유사품 표기가
   *    브랜드로 올라오지 않는다. 🔴 새 사전을 만들지 않았다.
   */
  return lookupBrandByAliasInTitle(raw) ?? null;
}

export function brandsCompatible(a: string, b: string): boolean {
  if (brandIdentitiesCompatible(resolveBrandIdentity(a), resolveBrandIdentity(b))) return true;
  /**
   * 🔴 **1차가 실패한 뒤에만** 등록부를 본다 — 기존 판정이 참인 경우의 경로를
   *    한 줄도 바꾸지 않는다(기존 동작 보존이 우선이다).
   */
  const ca = registryCanonicalBrand(a);
  const cb = registryCanonicalBrand(b);
  /** 🔴 한쪽이라도 등록부가 모르면 **그대로 불일치** 다 — 「모른다」를 「같다」로 읽지 않는다. */
  if (!ca || !cb) return false;
  return brandIdentitiesCompatible(resolveBrandIdentity(ca), resolveBrandIdentity(cb));
}

/**
 * 두 쪽을 고정된 순서로 다시 세운다.
 *
 * 방향 대칭을 "모든 규칙을 대칭으로 짰다"는 약속에만 기대지 않기 위한 장치다.
 * 여기서 순서를 고정해 버리면, 인자를 어떤 순서로 넘기든 그 다음 코드는 완전히
 * 같은 두 값을 같은 자리에서 본다 — 대칭이 아닌 규칙을 실수로 하나 넣더라도
 * 답은 여전히 방향에 무관하다. 열쇠는 비교에 쓰이지 않는 값(URL)만 쓴다.
 */
/**
 * 🔵🔵🔵 AGE-LINE-POLICY-01 — **연령 어휘를 뺀 핵심 상품명이 «완전히» 같은가.**
 *
 * 🔴 쓰이는 곳은 **한 곳** 이다 — 품번 충돌의 조기 반환 예외(`ageLineDesignMatch`).
 *    그 자리의 주석이 근거와 보호를 전부 적는다.
 *
 * 🔴 **새 사전을 만들지 않았다** — 「연령 어휘인가」는 이미 있는 owner
 *    `resolveAudienceLine`(product-facts.ts)이 판단한다. 토큰 하나를 넣어
 *    `BABY`/`JUNIOR`/`CHILD` 중 하나가 나오면 그것이 연령 어휘다.
 * 🔴 **집합 동일만 참이다** — 부분 일치 ❌ · 유사도 threshold ❌ · fuzzy ❌.
 * 🔴 색상·소재 같은 다른 낱말은 **빼지 않는다**(그 축들은 따로 보호된다).
 * 🔴 한쪽이 비면 **false** — 「비교할 것이 없다」를 「같다」로 만들지 않는다.
 */
function sameDesignIgnoringAgeWords(a: ProductFacts, b: ProductFacts): boolean {
  const strip = (tokens: string[]): Set<string> =>
    new Set(tokens.filter((t) => resolveAudienceLine([t]) === null));
  const left = strip(a.coreTitleTokens);
  const right = strip(b.coreTitleTokens);
  if (left.size === 0 || right.size === 0) return false;
  if (left.size !== right.size) return false;
  for (const t of left) if (!right.has(t)) return false;
  return true;
}

/**
 * 🔵🔵 CORE SPRINT 3 STEP 4-E — **「상품명 일치」 비교 함수**(브랜드+상품명 조합 전용).
 *
 * 🟢 `sameDesignIgnoringAgeWords`(엄격 · 집합 동일 · 연령 어휘 제외)를 **그대로 쓴다** — 그 앞에서
 *    상품명이 아닌 토큰만 걷어낸다: ① 양쪽 브랜드명 · 등록 별칭(「보보쇼즈」) ② 품번 모양 토큰
 *    (`226ac009` · 양쪽 품번). 🔴 부분 일치 ❌ · 유사도 threshold ❌ · fuzzy ❌.
 * 🔴 상품명으로 볼 말이 남아야 한다 — 상품군 낱말(「티셔츠」)·연령 어휘만 남으면 **상품명이 확인된
 *    것이 아니다**(브랜드의 모든 티셔츠가 같아진다). 새 필수조건이 아니라 「상품명 확인」의 정의다.
 */
const CODE_LIKE_TOKEN_RE = /^(?:(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{5,}|\d{5,})$/;
function productNameTokens(f: ProductFacts, brands: readonly (string | null)[]): string[] {
  const drop = new Set<string>();
  for (const b of brands) if (b) for (const t of tokenizeFactText(b)) drop.add(t);
  if (f.brandModelCode) for (const t of tokenizeFactText(f.brandModelCode)) drop.add(t);
  return f.coreTitleTokens.filter(
    (t) => !drop.has(t) && !CODE_LIKE_TOKEN_RE.test(t) && lookupBrandByAliasInTitle(t) === undefined,
  );
}
export function sameProductNameForIdentity(a: ProductFacts, b: ProductFacts): boolean {
  const brands = [a.brand, b.brand];
  const left = productNameTokens(a, brands);
  const right = productNameTokens(b, brands);
  const named = (tokens: string[]) =>
    tokens.some((t) => extractCategoryTaxon(t) === null && resolveAudienceLine([t]) === null);
  if (!named(left) || !named(right)) return false;
  return sameDesignIgnoringAgeWords({ ...a, coreTitleTokens: left }, { ...b, coreTitleTokens: right });
}

/**
 * 🔵 IDENTITY-CODE-01(CPO 결정 2026-12-23) — **같은 품번 체계 · 같은 라인 · 마지막 일련번호만 다르다.**
 *
 * 실측 오판: Bobo Choses Embossed T-shirt **B226AC110**(공식몰 EUR 50) ↔ **B226AC111**(EUR 28) —
 * 공식몰이 두 품번을 **별개 상품** 으로 판다. 브랜드+상품명 조합이 그 차이를 덮었다.
 *
 * 🔴 「품번 숫자가 다르다」가 기준이 아니다 — **마지막 숫자열 앞 전부**(시즌·라인 문자 포함)가 같아야 한다.
 *    그래서 아래는 **발화하지 않는다**(기존 정책 그대로):
 *    - 아동↔베이비 라인 AC009 ↔ AB040 · AC036 ↔ AB059 (라인 문자가 다르다)
 *    - 시즌 차이 B126AC050 ↔ B226AC050 (앞부분이 다르다)
 *    - 사이즈 접미 B126AI018 ↔ B126AI01831152 (compareModelCode 가 conflict 를 내지 않는다)
 * 🔴 일련번호 길이가 다르면 발화하지 않는다(체계가 같다고 볼 근거가 없다).
 */
const SERIAL_CODE_RE = /^(.*[A-Z])(\d+)$/;
function sameCodeLineDifferentSerial(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const ma = SERIAL_CODE_RE.exec(a.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  const mb = SERIAL_CODE_RE.exec(b.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  if (!ma || !mb) return false;
  return ma[1] === mb[1] && ma[2]!.length === mb[2]!.length;
}

/**
 * 🔵 IDENTITY-CODE-02 — 두 품번의 **라인 문자**(숫자를 뺀 글자 골격)가 다른가. 문구 선택 전용 · 판정에 쓰지 않는다.
 *    B226AC009 ↔ B226AB040 → `BAC` ≠ `BAB` ⟹ true(연령 라인 문구 유지) · B226AC110 ↔ B226AC111 → false.
 * 🔴 한쪽이 비면 true — 기존 문구를 그대로 둔다(근거 없이 바꾸지 않는다).
 */
function codeLineLettersDiffer(a: string | null, b: string | null): boolean {
  if (!a || !b) return true;
  const letters = (c: string) => c.toUpperCase().replace(/[^A-Z]/g, "");
  return letters(a) !== letters(b);
}

/** 🔵 IDENTITY-CODE-01 — 이 페이지가 **브랜드 공식몰**(기존 관측 표 `OFFICIAL_STORE_BRANDS`)이고 그 브랜드의 상품인가. */
function isOfficialStorePage(f: ProductFacts): boolean {
  let host: string;
  try {
    host = new URL(f.sourceUrl).hostname;
  } catch {
    return false;
  }
  const official = officialStoreBrandForHost(host);
  if (!official) return false;
  return f.brand ? brandsCompatible(f.brand, official) : false;
}

function orderPair(a: ProductFacts, b: ProductFacts): [ProductFacts, ProductFacts] {
  const keyA = `${a.sourceUrl} ${a.urlSlug ?? ""} ${a.title}`;
  const keyB = `${b.sourceUrl} ${b.urlSlug ?? ""} ${b.title}`;
  return keyA <= keyB ? [a, b] : [b, a];
}

/* ─────────────────────────── 축별 판정 ─────────────────────────── */

type AxisOutcome = "match" | "mismatch" | "unknown";

function compareAudience(x: ProductFacts, y: ProductFacts): {
  outcome: AxisOutcome;
  values: [AudienceGroup | null, AudienceGroup | null];
} {
  // 상품군/제목만으로는 안 잡히던 신호다 — 사이트 자신의 분류(breadcrumb)와
  // 상품 태그를 함께 읽는다. 사이즈 표기도 신호다: 연령형 사이즈("2-3Y")는
  // 아동복이라는 사실을 원문이 직접 말해주는 것이다.
  const signalsOf = (facts: ProductFacts): string[] => {
    const ageSizes = buildSizeProfile(facts.sizeLabels);
    return [
      ...facts.audienceSignals,
      ...(facts.ageRangeText ? [facts.ageRangeText] : []),
      ...(ageSizes.systems.has("AGE") ? ["kids"] : []),
      facts.title,
    ];
  };
  const left = resolveAudienceGroup(signalsOf(x));
  const right = resolveAudienceGroup(signalsOf(y));
  if (!left || !right) return { outcome: "unknown", values: [left, right] };
  return { outcome: left === right ? "match" : "mismatch", values: [left, right] };
}

/**
 * MATCHING-3.2-B(CEO 지시, 2026-09-14) — **아동 안쪽의 연령 라인**을 견준다.
 *
 * ── 왜 충돌이 아니라 보류인가 ───────────────────────────────────────────────
 * 위 compareAudience의 불일치는 conflicts로 가고, conflicts는 점수를 보지도 않고
 * 판정을 CONFLICT로 끝낸다. 같은 자리에 `BABY ↔ CHILD`를 넣으면 "아기옷과
 * 아동옷은 다른 상품이다"가 아니라 **"아기옷과 아동옷은 서로 반증한다"**가 되고,
 * 그건 이 저장소가 성인↔아동에만 허용한 강도다. 실제로 필요한 것은 그보다 약하다:
 * 같은 그래픽의 BABY판과 CHILD판은 **다른 상품이 맞지만**, 그 둘을 "충돌"로
 * 선언할 만큼 원문이 늘 명확하지는 않다(증거 존재율 46.8%, 실측). 그래서
 * SAME으로 올라가는 것만 막고 CONFLICT로는 내리지 않는 보류에 둔다.
 *
 * ── 무엇을 읽고 무엇을 읽지 않는가 ──────────────────────────────────────────
 * 판매처 자신의 분류·태그·상품유형, 명시적 연령 표기, 그리고 제목. 이것이 전부다.
 * compareAudience가 쓰는 "연령형 사이즈면 kids"라는 합성 신호는 **일부러 뺐다** —
 * 사이즈는 이미 compareSize가 따로 세고 있고(872defc의 MONTH 파싱 포함), 여기서
 * 다시 읽으면 같은 근거가 두 축에서 두 번 발화한다. 그리고 그 합성 신호는
 * 연령형에만 있어서(개월형에는 대응하는 말이 없다) 한쪽으로만 기우는 비대칭
 * 증거가 된다.
 *
 * ── 한쪽이라도 모르면 아무것도 하지 않는다 ──────────────────────────────────
 * `resolveAudienceLine`은 원문이 직접 말하지 않으면 null을 돌려준다. null은
 * "아마 아동"이 아니라 모름이라서, 보류도 가점도 만들지 않는다. 일치할 때 점수를
 * 주지 않는 것도 의도다 — 기존 AUDIENCE 축이 이미 KIDS↔KIDS에 +1을 주고 있고
 * (BABY↔BABY는 그 +1을 그대로 받는다), 여기서 한 점을 더 주면 **기존 쌍의 점수가
 * 움직여서** 지금까지 SAME이 아니던 쌍이 SAME이 된다. compareGarmentForm이 같은
 * 이유로 쓰는 비대칭 그대로다.
 */
function compareAudienceLine(x: ProductFacts, y: ProductFacts): {
  outcome: AxisOutcome;
  values: [AudienceLine | null, AudienceLine | null];
} {
  const signalsOf = (facts: ProductFacts): string[] => [
    ...facts.audienceSignals,
    ...(facts.categoryText ? [facts.categoryText] : []),
    ...(facts.ageRangeText ? [facts.ageRangeText] : []),
    facts.title,
  ];
  const left = resolveAudienceLine(signalsOf(x));
  const right = resolveAudienceLine(signalsOf(y));
  if (!left || !right) return { outcome: "unknown", values: [left, right] };
  return { outcome: left === right ? "match" : "mismatch", values: [left, right] };
}

function compareGender(x: ProductFacts, y: ProductFacts): {
  outcome: AxisOutcome;
  values: [GenderGroup | null, GenderGroup | null];
} {
  const left = resolveAdultGender(x.audienceSignals);
  const right = resolveAdultGender(y.audienceSignals);
  if (!left || !right) return { outcome: "unknown", values: [left, right] };
  return { outcome: left === right ? "match" : "mismatch", values: [left, right] };
}

function taxonOf(facts: ProductFacts): CategoryTaxon | null {
  // 카테고리 원문이 있으면 그것을 먼저 본다(사이트 자신의 분류가 제목보다
  // 정확하다). 없으면 제목으로 내려간다 — 기존 extractCategoryTaxon을 그대로
  // 재사용한다(새 어휘를 만들지 않는다).
  return extractCategoryTaxon(facts.categoryText ?? "") ?? extractCategoryTaxon(facts.title);
}

/**
 * P0-A.27(CEO 승인, 2026-09-19) — **세트와 단품은 같은 상품이 아니다.**
 *
 * ── 왜 이 축이 필요한가 ─────────────────────────────────────────────────────
 * GOLDEN-FP-001 이 이 축의 존재 이유다:
 *
 *   PACEY SET   - cherry dot   (원피스 + 블루머)
 *   PACEY DRESS - cherry dot   (원피스 단품)
 *
 * 사진 속 «원피스» 는 정말 같은 옷이다. 그래서 Vision 이 100점 만점에 95점을 줬다
 * (P0-A.23 실측 — 진짜 동일상품의 최저 점수와 «같은» 값이라 어떤 임계값으로도
 * 가를 수 없었다). 구조정보도 못 잡았다: 제목이 겹치고 소재·대상·색상이 같아
 * PRESUMED_SAME 이었다. 🔴 **이미지로도 기존 축으로도 잡을 수 없는 유형이고,
 * 그런데 가격은 다르다** — 이 쌍을 동일상품으로 묶으면 국내 비교가가 틀린다.
 *
 * ── null 을 «단품» 으로 읽지 않는다 ─────────────────────────────────────────
 * 🔴 표시가 없는 것은 「단품이다」가 아니라 「이 판매처가 적지 않았다」이다. 그래서
 *    양쪽 다 표시가 없으면 unknown(축도 보류도 아님)이다.
 *
 * ── 「한쪽만 표시」를 충돌로 보는 근거 ───────────────────────────────────────
 * 이 분기가 이 축에서 유일하게 위험한 자리라, 교차판매처 SAME 쌍을 모아 직접 셌다
 * (P0-A.27 실측, bobochoses·Konges Sløjd·junioredition 카탈로그 9,013건에서
 * 품번 또는 제목+색상으로 정답을 만든 246쌍):
 *
 *   양쪽 다 표시 없음      238
 *   양쪽 같은 구성           8   (값이 어긋난 경우 0)
 *   🔴 한쪽만 표시           0
 *   🔴 양쪽 다른 구성        0
 *
 * 즉 진짜 동일상품에서 한쪽만 구성을 적는 일이 «한 번도 없었다». 그래서 이 분기를
 * 충돌로 둔다. 다만 표본의 97%가 「양쪽 다 표시 없음」이라 이 규칙은 «드물게»
 * 발화한다 — 구성 표시가 흔한 상품군(침구·식기·양말)은 측정하지 못했다.
 */
const COMPOSITION_PATTERN =
  /\b(\d+)\s*[-\s]?pack\b|\bpack of (\d+)\b|\bset\b|\bbundle\b|\bkit\b|\b(two|three)[- ]piece\b/i;

/** 제목이 말하는 구성. 없으면 null — 「단품」이 아니라 「표시 없음」이다. */
function compositionOf(title: string): string | null {
  const match = COMPOSITION_PATTERN.exec(title ?? "");
  if (!match) return null;
  const count = match[1] ?? match[2];
  if (count) return `PACK_${count}`;
  const phrase = match[0].toLowerCase();
  if (phrase.includes("set")) return "SET";
  if (phrase.includes("bundle")) return "BUNDLE";
  if (phrase.includes("kit")) return "KIT";
  return "MULTI";
}

function compareComposition(x: ProductFacts, y: ProductFacts): { outcome: AxisOutcome; detail: string } {
  const left = compositionOf(x.title);
  const right = compositionOf(y.title);
  if (left === null && right === null) return { outcome: "unknown", detail: "구성 표시 없음" };
  if (left !== null && right !== null) {
    return left === right
      ? { outcome: "match", detail: `구성 ${left}` }
      : { outcome: "mismatch", detail: `구성 ${left} ↔ ${right}` };
  }
  return { outcome: "mismatch", detail: `구성 ${left ?? "표시없음"} ↔ ${right ?? "표시없음"}` };
}

function compareCategory(x: ProductFacts, y: ProductFacts): {
  taxonOutcome: AxisOutcome;
  textOutcome: AxisOutcome;
  detail: string;
} {
  const taxonX = taxonOf(x);
  const taxonY = taxonOf(y);
  const taxonOutcome: AxisOutcome =
    !taxonX || !taxonY ? "unknown" : taxonX === taxonY ? "match" : "mismatch";

  const textX = new Set(x.categoryText ? tokenizeFactText(x.categoryText) : []);
  const textY = new Set(y.categoryText ? tokenizeFactText(y.categoryText) : []);
  const textOutcome: AxisOutcome =
    textX.size === 0 || textY.size === 0 ? "unknown" : intersects(textX, textY) ? "match" : "mismatch";

  const shared = sharedTokens(textX, textY);
  const detail = shared.length > 0 ? `상품군 ${shared.join("/")}` : `상품군 ${taxonX ?? "?"}↔${taxonY ?? "?"}`;
  return { taxonOutcome, textOutcome, detail };
}

/**
 * 두 상품의 **제목이 말하는 옷의 형태**를 견준다.
 *
 * 판매처 자신의 분류(categoryText)는 보지 않는다. 그건 이미 compareCategory가
 * 보고 있고, 무엇보다 그 칸은 판매처의 진열 칸이라 형태를 말해주지 않는다 —
 * Bobo는 후드집업(B226AC049)도 하프집업 스웨트셔츠(B226AC114)도 똑같이
 * type="Sweatshirts"에 넣는다(실측). 상품 자신의 이름만이 형태를 말한다.
 *
 * 한쪽이라도 형태를 말하지 않으면 "모름"이다. 겹치는 형태가 하나라도 있으면
 * "일치"다("hooded sweatshirt" ↔ "sweatshirt"는 겹친다). 양쪽 다 말했는데 하나도
 * 겹치지 않을 때만 "불일치"다.
 */
function compareGarmentForm(x: ProductFacts, y: ProductFacts): { outcome: AxisOutcome; detail: string } {
  const left = resolveGarmentForms(x.title);
  const right = resolveGarmentForms(y.title);
  const show = (s: Set<GarmentForm>) => [...s].sort().join("/");
  if (left.size === 0 || right.size === 0) return { outcome: "unknown", detail: "옷의 형태를 읽지 못했다" };
  return intersects(left, right)
    ? { outcome: "match", detail: `옷의 형태 ${show(left)}` }
    : { outcome: "mismatch", detail: `옷의 형태 ${show(left)} ↔ ${show(right)}` };
}

/**
 * 🟢 색상 «이름» 토큰. 🔴 **새 사전을 만들지 않는다** — 상품군 낱말은 이미 있는
 *    `extractCategoryTaxon` 으로 걷고(실측 오염: `"sweatshirt in graystone"`),
 *    두 글자 이하는 조사/전치사라 버린다.
 */
function colorNameTokens(text: string | null): Set<string> {
  if (!text) return new Set();
  return new Set(
    normalizeFactText(text)
      .split(/[^a-z0-9가-힣]+/)
      .filter((t) => t.length > 2 && extractCategoryTaxon(t) === null),
  );
}

function compareColor(x: ProductFacts, y: ProductFacts): {
  outcome: AxisOutcome;
  groups: [Set<ColorHueGroup>, Set<ColorHueGroup>];
  /** 🔴 색조와 **따로** 센다 — 둘을 한 값으로 합치면 어느 쪽이 갈랐는지 못 읽는다. */
  nameOutcome: AxisOutcome;
  nameDetail: string;
} {
  const left = resolveColorHueGroups(x.colorText);
  const right = resolveColorHueGroups(y.colorText);
  const nameLeft = colorNameTokens(x.colorText);
  const nameRight = colorNameTokens(y.colorText);
  const nameOutcome: AxisOutcome =
    nameLeft.size === 0 || nameRight.size === 0 ? "unknown" : intersects(nameLeft, nameRight) ? "match" : "mismatch";
  const nameDetail = `색상 이름 ${x.colorText} ↔ ${y.colorText}`;
  if (left.size === 0 || right.size === 0) {
    return { outcome: "unknown", groups: [left, right], nameOutcome, nameDetail };
  }
  return {
    outcome: intersects(left, right) ? "match" : "mismatch",
    groups: [left, right],
    nameOutcome,
    nameDetail,
  };
}

function compareMaterial(x: ProductFacts, y: ProductFacts): { outcome: AxisOutcome; detail: string } {
  const left = parseMaterialComposition(x.materialText);
  const right = parseMaterialComposition(y.materialText);
  if (left.length === 0 || right.length === 0) return { outcome: "unknown", detail: "소재 정보 없음" };
  const keyLeft = materialCompositionKey(left);
  const keyRight = materialCompositionKey(right);
  return keyLeft === keyRight
    ? { outcome: "match", detail: `소재 ${keyLeft}` }
    : { outcome: "mismatch", detail: `소재 ${keyLeft} ↔ ${keyRight}` };
}

/**
 * P0-A.17 SAFE FIT NORMALIZATION(CEO 승인, 2026-09-18) — **표기 변형 하나만** 같은
 * 값으로 읽는다.
 *
 * ── 왜 이것만인가 ───────────────────────────────────────────────────────────
 * 실상품 3,000건 표집(bobochoses 1,500 + junioredition 1,500) 실측:
 *
 *   bobochoses     oversize fit  1건      junioredition  oversized fit  6건
 *
 * 두 판매처가 **서로 다른 철자**를 쓴다. 그래서 같은 오버사이즈 상품이 이 둘
 * 사이에서 만나면 «항상» FIT 보류가 난다 — 상품이 달라서가 아니라 `d` 한 글자
 * 때문이다. FIT_PHRASES(product-facts.ts:238)가 이 둘을 처음부터 별개 항목으로
 * 갖고 있었던 것이 원인이고, 의미 판단이 필요 없는 오탈자급 결함이다.
 *
 * 🔴 `loose fit ↔ relaxed fit`은 **넣지 않았다.** 같은 품번 5건에서 전부 이
 *    조합으로 갈리는 것을 확인했지만(P0-A.16), 두 판매처가 각각 «내부에서도»
 *    두 낱말을 구분해 쓰고 있어 브랜드가 의도한 구분일 가능성을 배제하지 못했다.
 *    CEO 보류 결정이며 별도 안건이다.
 * 🔴 slim/regular/true-to-size 는 실제로 다른 핏이다. 건드리지 않는다.
 *
 * ── 왜 추출기가 아니라 «비교» 에서 고치는가 ─────────────────────────────────
 * extractFitPhrase 를 고치면 저장되는 fitText 자체가 바뀌어 «판매처가 실제로 뭐라
 * 썼는가»가 사라진다. 여기서만 canonical 로 접으면 원문 표현은 그대로 남고
 * (아래 detail 도 양쪽 원문을 그대로 적는다) 비교만 같아진다.
 */
const FIT_CANONICAL: Record<string, string> = {
  "oversize fit": "oversized fit",
};

function canonicalFit(value: string): string {
  return FIT_CANONICAL[value] ?? value;
}

/**
 * P0-A.19 R1(CEO 승인, 2026-09-18) — **`loose fit` ↔ `relaxed fit` 은 «조건부로만»
 * 같게 읽는다.**
 *
 * 🔴 「loose 와 relaxed 는 동의어다」라고 정의하는 것이 **아니다.** 두 판매처 모두
 *    자기 카탈로그 «안에서» 두 낱말을 구분해 쓴다(실측: bobochoses loose 156 :
 *    relaxed 63, junioredition loose 11 : relaxed 34). 그래서 전역 synonym 으로
 *    만들면 브랜드가 의도한 구분까지 지운다.
 *
 * 대신 **증거가 이미 충분히 쌓인 자리에서만** 이 한 축을 내려놓는다. 카탈로그
 * 9,013건(bobochoses 4,013 + junioredition 5,000) 실측:
 *
 *   품번 완전일치 교차판매처 쌍                45쌍
 *     └ 핏 표현이 갈린 것                     26쌍
 *         └ 그중 loose ↔ relaxed              «21쌍»  (20쌍이 junior=relaxed/bobo=loose 한 방향)
 *   같은 품번이 «다른 상품» 에 붙은 사례        0건 (브랜드형 품번 136종 전수)
 *
 * 즉 품번이 완전히 같고 브랜드도 같은 두 판매처 사이에서는, 이 두 낱말의 차이가
 * 상품을 가른 적이 «한 번도 없다».
 *
 * ── 조건을 넷으로 좁힌 이유 ─────────────────────────────────────────────────
 * 🔴 `exact modelCode = 동일상품` 이라는 일반 규칙을 만들면 안 된다. 같은 실측에서
 *    junioredition 의 **숫자형** 품번은 14.8%(230종)가 여러 상품에 걸쳐 있었다
 *    (예: 261004 → pirita-top-in-rust / -black — 색상만 다른 같은 스타일).
 *    브랜드형(B226AC010)만 1:1 이었다. 그래서 품번 하나로 열지 않고
 *    «브랜드 확인 + 교차판매처» 를 함께 요구한다 — 세 조건이 함께 성립하는 구간이
 *    실측으로 안전하다고 확인된 유일한 자리다.
 *
 * 🔴 `fits true to size ↔ oversized/loose/slim`(같은 실측 5건)은 **넣지 않았다.**
 *    표기 변형이 아니라 뜻이 충돌하는 조합이라 별도 안건이다.
 */
const LOOSE_RELAXED = new Set(["loose fit", "relaxed fit"]);

function isLooseRelaxedPair(a: string, b: string): boolean {
  return a !== b && LOOSE_RELAXED.has(a) && LOOSE_RELAXED.has(b);
}

/**
 * 🔵 STAGE 7-6 — **「표현만 다를 수 있다」를 근거 문장에 «기록» 한다**(CPO 우선순위 4).
 *
 * 🔴 **판정은 한 글자도 바뀌지 않는다** — 보류는 보류 그대로다. 달라지는 것은
 *    **사람이 읽는 근거 문장** 하나다. 🟢 그것이 CPO 가 말한 「정규화된 표현 별도 기록」이다.
 * 🔴 `slim` · `regular` · `true to size` 에는 **붙지 않는다** — 실제로 다른 핏이다
 *    (`LOOSE_RELAXED` 집합이 그것을 구조적으로 보장한다 · 음성대조가 잠근다).
 */
function fitExpressionOnlyNote(a: string, b: string): string {
  if (!isLooseRelaxedPair(a, b)) return "";
  return "(표현 차이로 보인다 · 판정에는 반영하지 않았다)";
}

function compareFit(
  x: ProductFacts,
  y: ProductFacts,
  /** R1 조건이 이미 성립했는가 — 호출부가 계산해서 넘긴다(여기서 다시 판정하지 않는다). */
  identifierBackedCrossSeller = false,
): { outcome: AxisOutcome; detail: string } {
  if (!x.fitText || !y.fitText) return { outcome: "unknown", detail: "핏 정보 없음" };
  if (identifierBackedCrossSeller && isLooseRelaxedPair(x.fitText, y.fitText)) {
    return {
      outcome: "match",
      detail: `핏 ${x.fitText} ↔ ${y.fitText}(표현 차이 · 동일 브랜드 품번 완전일치 교차판매처)`,
    };
  }
  if (canonicalFit(x.fitText) !== canonicalFit(y.fitText)) {
    /**
     * ══════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 STAGE 7-6(CPO 승인 · 우선순위 4) — **정규화는 «비교» 수단이고 «판정» 룰이 아니다**
     * ══════════════════════════════════════════════════════════════════════
     *
     * 🔴 CPO 문장 그대로: 「정규화는 표현을 비교하기 위한 수단이지, 서로 다른 상품을
     *    SAME 으로 만드는 **판정 규칙이 아닙니다**.」
     *
     * 🔴🔴 **무조건 정규화를 «실제로 넣어 보고» 되돌렸다. 실측을 적어 둔다**:
     * ```
     * `FIT_CANONICAL` 에 `relaxed fit → loose fit` 을 넣으면 —
     *   🟢 저장 GT 33쌍 SAME **6/18 → 7/18**(S1-4 `kolkid.ca` 회복) · FP **1 유지**
     *   🔴 그런데 **CEO 승인 R1 가드가 샌다** — `fit-normalization.test.ts` 의
     *      「품번 근거가 «없으면» 핏 보류가 그대로 남는다」와
     *      「한쪽 브랜드를 확인하지 못했으면」 **둘이 FAIL** 한다
     *   🔴 그리고 기준선 계약이 **13 파일 / 15 테스트** FAIL 한다(숫자가 박혀 있다)
     * ```
     * ⟹ 🔴 그것은 **판정 룰 변경** 이고 CPO 마지막 문장이 금지한 그 자리다.
     *    🟢 그래서 **바이트 동일로 되돌렸고**(md5 확인) 여기에 **기록만** 남긴다.
     * 🔴 R1 조건부 경로는 **그대로 살아 있다**(브랜드 확인 + 품번 완전일치 + 교차판매처).
     */
    return {
      outcome: "mismatch",
      detail: `핏 ${x.fitText} ↔ ${y.fitText}${fitExpressionOnlyNote(x.fitText, y.fitText)}`,
    };
  }
  // 글자가 달랐는데 같은 값으로 읽은 경우에는 그 사실을 근거 문장에 남긴다 —
  // "핏 oversized fit" 한 줄만 적으면 두 판매처가 다르게 썼다는 사실이 사라진다.
  return {
    outcome: "match",
    detail: x.fitText === y.fitText ? `핏 ${x.fitText}` : `핏 ${x.fitText} = ${y.fitText}(표기 변형)`,
  };
}

function compareSize(x: ProductFacts, y: ProductFacts): {
  systemOutcome: AxisOutcome;
  valueOutcome: AxisOutcome;
  detail: string;
} {
  const left = buildSizeProfile(x.sizeLabels);
  const right = buildSizeProfile(y.sizeLabels);
  if (left.systems.size === 0 || right.systems.size === 0) {
    return { systemOutcome: "unknown", valueOutcome: "unknown", detail: "사이즈 정보 없음" };
  }
  const systemOutcome: AxisOutcome = intersects(left.systems, right.systems) ? "match" : "mismatch";
  // 값의 불일치로는 "다르다"고 말하지 않는다 — 한쪽에 4/5세만, 다른 쪽에 12/13세만
  // 남는 일은 재고 때문에 늘 생긴다. 겹치면 근거로 쓰고, 안 겹치면 침묵한다.
  const valueOutcome: AxisOutcome = intersects(left.values, right.values) ? "match" : "unknown";
  const systems = (s: Set<SizeSystem>) => [...s].sort().join("/");
  return {
    systemOutcome,
    valueOutcome,
    detail: `사이즈 체계 ${systems(left.systems)} ↔ ${systems(right.systems)}`,
  };
}

/** 한쪽의 브랜드 품번이 다른 쪽 URL 안에 그대로 들어 있는지. 실측: Bobo 공식몰
 * handle이 `b226ac114-…`로 시작한다. 양쪽을 다 확인하므로 대칭이다. */
function slugCarriesCode(facts: ProductFacts, code: string | null): boolean {
  if (!code || code.length < 4) return false;
  const slug = facts.urlSlug ?? extractUrlSlug(facts.sourceUrl);
  if (!slug) return false;
  return slug.replace(/[^a-z0-9]/g, "").includes(normalizeFactText(code).replace(/[^a-z0-9]/g, ""));
}

/** 같은 판매처인지 보려면 호스트를 맞춰야 한다. 등록상품의 URL에는 `www.`와
 * 로케일 프리픽스가 붙고(실측: `https://www.junioredition.com/en-kr/collections/
 * konges-slojd/products/…`), 검색 응답의 URL에는 붙지 않는다
 * (`https://junioredition.com/products/…`). 두 글자 차이로 같은 가게를 다른
 * 가게로 읽으면 이 규칙이 통째로 죽는다. */
function sellerHost(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * MATCHING-3.1(CEO 지시, 2026-09-14) — **한 판매처가 스스로 둘로 갈라 놓은 진열**.
 *
 * ── 왜 이 축인가(실측) ──────────────────────────────────────────────────────
 * 2026-09-14 라이브 실측에서 거짓 SAME 7건을 재현하고, 그 7건을 **동시에** 가르는
 * 상품 증거 축이 있는지 전수로 쟀다. 없다:
 *
 *   색상 표기가 다르다        7건 중 3건만 (Minnie Body↔Onesie 는 둘 다 "Rosetto")
 *   판매처 분류가 다르다      7건 중 3건만 (Giulia 4색은 전부 "Shoes")
 *   핵심 상품명이 다르다      7건 중 6건만 (Grey Melange↔Graystone 은 토큰이 같다)
 *   옷의 형태가 다르다        0건 (romper/bodysuit 는 어휘 목록에 없고, 어휘 확대는 금지)
 *
 * 그런데 7건 **전부**에서 참인 사실이 하나 있다: 같은 판매처가 그 둘을 서로 다른
 * 두 개의 상품 페이지로 진열해 두었다. 판매처는 자기 카탈로그의 권위다 — 그가
 * 두 개로 나눠 놓은 것을, 그가 두 상품에 같이 적어 둔 품번을 근거로 우리가 하나로
 * 합칠 수는 없다.
 *
 * ── 무엇을 하고 무엇을 하지 않는가 ──────────────────────────────────────────
 * 보류(blocker)일 뿐 충돌(conflict)이 아니다. "다른 상품이다"라고 말하지 않고
 * "같다고 확정하지 않는다"고만 말한다 — 같은 판매처가 같은 상품을 중복 진열하는
 * 일(재고 분할 진열 등)이 실제로 있고, 그 경우 이 쌍은 SAME 대신 PRESUMED_SAME이
 * 된다. 같은 판매처끼리의 비교는 애초에 교차판매처 가격 비교에 쓰이지 않으므로
 * 그 보류에는 피해가 없다.
 *
 * 같은 URL(자기 자신)은 대상이 아니다 — 검색이 원본 상품 자신을 물어온 경우가
 * 실측 18건 중 11건이고, 그건 정상 SAME이다.
 */
function sameSellerDistinctListing(x: ProductFacts, y: ProductFacts): boolean {
  const hostX = sellerHost(x.sourceUrl);
  const hostY = sellerHost(y.sourceUrl);
  if (!hostX || !hostY || hostX !== hostY) return false;
  const slugX = x.urlSlug ?? extractUrlSlug(x.sourceUrl);
  const slugY = y.urlSlug ?? extractUrlSlug(y.sourceUrl);
  if (!slugX || !slugY) return false;
  return slugX !== slugY;
}

/* ─────────────────────────── 본 판정 ─────────────────────────── */

export function compareCrossSellerProducts(
  a: ProductFacts,
  b: ProductFacts,
  image?: CrossSellerImageEvidence,
): CrossSellerMatch {
  const [x, y] = orderPair(a, b);

  const axes: CrossSellerMatch["axes"] = [];
  const conflicts: CrossSellerMatch["conflicts"] = [];
  const blockers: CrossSellerMatch["blockers"] = [];

  /* ── 1. 강한 반증부터 모은다 ── */

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-143 C3 — **브랜드 품번이 글자 그대로 같으면 브랜드가 «확인된» 것이다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 실측이 막힌 자리(WU-142/143 · 국내 human SAME 2건이 **같은 모양**):
   * ```
   * beaumonde.co.kr  품번 **B226AC010 exact** · 🔴 후보측 brand **공백**
   *                  ⟹ brandKnown false ⟹ `BRAND_UNCONFIRMED` + brandOk false
   *                  🔴 그런데 corePoints 는 **이미 5** 였다(품번 3 + 상품군 1 + 대상 1)
   * biskuit.kr       품번 **B226AC009 exact** · 🔴 후보측 brand **"비스킷"**(샵 이름)
   *                  ⟹ `BRAND_MISMATCH`
   * ```
   * 🔴🔴 **그리고 두 페이지에는 브랜드 신호가 «없다»**(WU-143 ② 실측 · HTTP 200 전수):
   *    JSON-LD `Product.brand` · `Organization.name` · `og:site_name` ·
   *    `meta product:brand` → beaumonde **0/4** · biskuit 은 있는 자리가 전부 **샵 이름**.
   *    ⟹ 🔴 브랜드 **문자열** 로는 영구히 확인할 수 없다.
   *
   * 🟢 **그런데 더 강한 증거가 이미 있다** — 후보 페이지가 **원상품의 브랜드 품번을
   *    글자 그대로** 들고 있다. 브랜드 품번은 그 브랜드의 코드 체계이고, 그것이 후보에
   *    있다는 것은 **그 브랜드 상품을 판다는 뜻** 이다.
   *    🟢 새 논리가 아니다 — `confirmBrandCodeInEvidence`(WU-004)가 품번을 title·url·sku
   *       에서 찾는 것과 **같은 축** 이다.
   *
   * 🔴🔴 **금지축을 건드리지 않는다**:
   * ```
   * ❌ 「샵 이름 = 브랜드」   (CPO 금지 · biskuit 의 "비스킷" 을 브랜드로 쓰지 않는다)
   * ❌ 「도메인 = 브랜드」     (WU-080 계약 `wu-080-brand-producer` 가 2 FAIL 로 잠근다)
   * ❌ 브랜드 문자열 생성     — `x.brand`/`y.brand` 는 **한 글자도** 바뀌지 않는다
   * ❌ threshold · 축 점수    — 바뀌는 것은 **boolean 둘** 뿐이다
   * ```
   * 🔴 `exact` 만 쓴다 — `partial` 은 **쓰지 않는다**(접두 공유·숫자 코어는 다른 상품에서도
   *    난다 · `model-code.ts` 가 그 위험을 길게 적어 뒀다).
   *
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 **그런데 구현하지 «않았다» — 전체 회귀가 12파일 16건을 잡았다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * `brandKnown`/`brandOk` 를 품번 exact 로 충족시켜 봤더니 아래가 전부 깨졌다:
   * ```
   * wu-057  「품번이 맞아도 브랜드 미확인이면 SAME 이 아니다」  ← WU-057 이 **의도한** 결정
   * wu-037  「양쪽 brand 가 없으면 브랜드를 지어내지 않는다」
   * wu-068  통합 GT **63쌍** precision 측정 · wu-060 False EXACT · wu-069 품번 충돌
   * wu-059/063/064/077/081 · fit-normalization
   * ```
   * 🔴 즉 이 변경은 「의도된 계약 갱신 2건」이 아니라 **precision 측정 기준선 전체** 를
   *    움직인다 ⟹ **독자적인 측정 주기(GT 63 재측정 + false SAME 전수)가 선행이다.**
   * 🔴 그 측정 없이 밀면 CPO 절대조건(DIFFERENT → SAME = 0)을 **검증하지 못한 채** 바꾸는 것이다.
   *
   * 🟡 **그래서 `codeEvidence` 만 남겨 뒀다**(아래 MODEL_CODE 축이 그대로 쓴다) —
   *    판정 동작은 **한 글자도 바뀌지 않았다.** 다음 WU 가 이 자리에서 바로 이어간다.
   * 🔴 **알려진 의존(그때 반드시 측정할 것)** — `m.luxboy.com` 은 품번 **exact** 인데
   *    human **DIFFERENT** 다. C3 를 켜면 그 쌍을 막는 것이 **`NO_TITLE_OVERLAP` 하나** 가
   *    되므로, 그 축을 완화하는 변경과 **절대 같이** 가면 안 된다.
   */
  const codeEvidence = compareModelCode(x.brandModelCode, y.brandModelCode);
  const brandKnown = Boolean(x.brand && y.brand);
  const brandOk = brandKnown && brandsCompatible(x.brand!, y.brand!);
  if (brandKnown && !brandOk) {
    /**
     * P0-A.29-A(CEO 승인, 2026-09-19) — **브랜드 불일치는 충돌이 아니라 보류다.**
     *
     * 원래 여기서 conflicts 로 갔고, 그러면 아래 조기 반환이 «점수를 보지도 않고»
     * CONFLICT 로 끝냈다. 그 판정이 실측에서 반대로 일했다:
     *
     *   BRAND 충돌  진짜 SAME 에서 «35건» 발생 · DIFF 에서 43건 발생  (P0-A.23)
     *
     * 오탐 35 대 유용 43 — 동전던지기보다 조금 나은 수준이다. 원인은 상품이 아니라
     * vendor 문자열이다:
     *
     *   junioredition  "Konges Sløjd Clothing AW26"
     *   자사몰          "Konges Sløjd A/S"
     *
     * 시즌 꼬리표와 법인 접미사가 붙어 있을 뿐 같은 브랜드다. 그런데 이 한 축이
     * Konges Sløjd 75쌍을 «100%» 차단했고, 그 안에 진짜 동일상품 35건이 있었다
     * (P0-A.28 실측). 국내 비교가를 만들 기회 자체가 사라진 것이다.
     *
     * 🔴 그렇다고 «브랜드가 달라도 좋다»는 뜻이 아니다. 그래서 지우지 않고
     *    blockers 로 내린다 — SAME 으로 올라가는 것은 여전히 막고(BRAND_UNCONFIRMED
     *    와 같은 무게), 대신 Vision 이 볼 기회는 남긴다.
     * 🔴 브랜드 문자열 «정규화 규칙» 은 만들지 않았다. P0-A.23 에서 직접 해 보니
     *    스페인 법인 접미사 규칙(S.L.)이 "sløjd" 의 "sl" 을 먹어 브랜드명을
     *    망가뜨렸다. 문자열을 손대는 대신 판정 무게를 낮추는 쪽을 택했다.
     */
    blockers.push({ blocker: "BRAND_MISMATCH", detail: `브랜드 ${x.brand} ↔ ${y.brand}` });
  }

  const audience = compareAudience(x, y);
  if (audience.outcome === "mismatch") {
    conflicts.push({ conflict: "AUDIENCE", detail: `대상 ${audience.values[0]} ↔ ${audience.values[1]}` });
  }

  const gender = compareGender(x, y);
  if (gender.outcome === "mismatch") {
    conflicts.push({ conflict: "GENDER", detail: `성별 ${gender.values[0]} ↔ ${gender.values[1]}` });
  }

  const category = compareCategory(x, y);
  if (category.taxonOutcome === "mismatch") {
    conflicts.push({ conflict: "CATEGORY", detail: category.detail });
  }

  const color = compareColor(x, y);
  /**
   * 🔴🔴 WU-044 — **색조가 같아도 색상 이름이 다르면 보류한다.**
   *
   * 색조만 보면 `Grey Melange ↔ Graystone` 이 **같은 색** 이 된다(둘 다 GREY).
   * 실측에서 그것이 Human DIFFERENT 를 SAME 으로 새게 하는 경로였다(C20·C25).
   * 🔴 **충돌이 아니라 보류** 다 — 다국어/표기 차이로 이름이 갈릴 수 있어
   *    DIFFERENT 로 단정하지 않는다. 보류면 SAME 만 막고 CONFLICT 로 내리지 않는다.
   * 🔴 색조가 이미 불일치면 아래 충돌이 더 강하므로 그때도 보류를 **겹쳐 두지 않는다**.
   */
  if (color.outcome === "match" && color.nameOutcome === "mismatch") {
    blockers.push({ blocker: "COLOR_VARIANT", detail: color.nameDetail });
  }
  if (color.outcome === "mismatch") {
    const groups = (g: Set<ColorHueGroup>) => [...g].sort().join("/");
    conflicts.push({ conflict: "COLOR", detail: `색상 ${groups(color.groups[0])} ↔ ${groups(color.groups[1])}` });
  }

  // 브랜드 품번 비교는 compareModelCode(P-10-F)를 그대로 쓴다 — 접두사를 공유하다
  // 갈라지면 충돌이라는 규칙이 B226AC042↔B226AC043을 지켜주고 있고, 그 규칙을
  // 여기서 다시 쓰면 같은 보호가 그대로 적용된다. 한쪽이라도 품번이 없으면
  // "unavailable"이고, 그건 충돌이 아니다 — 판매처가 서로 다른 SKU를 쓰는 것이
  // 정상이라는 이 작업의 출발점이 바로 그것이다.
  /** 🟢 WU-143 — 위에서 이미 한 번 계산했다(C3). **두 번 부르지 않는다** — 같은 입력이
   *  두 값을 내는 모양을 만들지 않는 것이 이 저장소의 반복 원칙이다. 판정 규칙은 불변. */
  const modelCode = codeEvidence;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 AGE-LINE-POLICY-01 — **같은 디자인의 다른 연령 라인은 즉시 버리지 않는다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 CPO 결정(정책): 「**baby 와 kids 는 처음부터 같은 후보군에서 본다.** 연령/라인
   *    표현의 차이는 후보를 버리는 이유가 아니라 Evidence 중 하나다.」
   *
   * 🔴🔴 **실측이 이 예외의 근거다**(AGE-LINE-01 · 새 Search 0):
   * ```
   * 원상품  B226AC009 · T-shirts · Light blue · Organic Cotton 100% · loose fit
   * 후보    B226AB040 (bobochoses.com 공식몰 baby 라인)
   *         form · color · material · fit 이 **글자 그대로 같고**
   *         coreTitleTokens 「hug hairy monster shirt」가 **완전 동일** 하다
   * 그런데 reasons 가 「충돌: 모델코드 …」 **한 줄뿐** 이었다 —
   *   일치하는 다섯 축이 **하나도 세어지지 않았다**(아래 조기 반환 때문).
   * ```
   *
   * 🔴🔴🔴 **이 예외는 「AB 와 AC 가 같은 상품이다」를 «확정하지 않는다».**
   *    하는 일은 하나뿐이다 — **품번 충돌 하나만으로 조기 반환시키지 않는다.**
   *    최종 등급은 그 뒤의 기존 축·blocker 가 그대로 결정한다(SAME / PRESUMED_SAME /
   *    SIMILAR / CONFLICT / UNKNOWN). 🔴 점수를 주지도 않는다 —
   *    `identifierConfirmed` 는 `exact` 만 보므로 **MODEL_CODE 축은 여전히 0점** 이다.
   *
   * 🔴 **전역 해제가 아니다.** 조건은 **둘** 이고 둘 다 필요하다:
   * ```
   * ① modelCode === "conflict"      (= 접두 공유 후 분기 · 기존 compareModelCode 그대로)
   * ② 연령 어휘를 뺀 coreTitleTokens 가 **완전 일치**(집합 동일 · 부분일치 ❌ · fuzzy ❌)
   * ```
   * 🟢 ②의 「연령 어휘」는 **이미 있는 owner** 가 판단한다(`resolveAudienceLine`) —
   *    새 사전 **0** · 새 threshold **0** · 브랜드/사이트 분기 **0**.
   *    🔴 색상·소재 같은 다른 낱말은 **빼지 않는다**. 그래서 `cemarose.ca`
   *       (`… shirt light`)는 토큰이 하나 더 많아 **예외가 발화하지 않는다**(실측).
   *
   * 🟢🟢 **보호가 그대로 유지되는 이유**:
   * ```
   * B226AC042 ↔ B226AC043   디자인명이 달라 토큰이 다르다 ⟹ 예외 미발화
   * WU-143 false SAME 13건   「그래픽 이름이 서로 다르다」(그 주석 원문) ⟹ 미발화
   * 같은 디자인 · 다른 색상    예외가 발화해도 **COLOR 충돌이 위에서 이미 들어가** 있어
   *                          조기 반환이 그대로 일어난다
   * 세트 구성 차이            COMPOSITION 충돌이 아래에서 들어간다(bornyesterdaykids)
   * ```
   */
  const ageLineDesignMatch = modelCode === "conflict" && sameDesignIgnoringAgeWords(x, y);
  if (modelCode === "conflict") {
    /** 🔴 **충돌은 언제나 적는다** — 예외가 발화해도 셀러가 「품번이 다르다」를 잃지 않는다
     *  (기존 계약 cross-seller-matching 이 그 목록을 단언한다 — 그 단언이 맞다). */
    conflicts.push({ conflict: "MODEL_CODE", detail: `모델코드 ${x.brandModelCode} ↔ ${y.brandModelCode}` });
  }
  /**
   * 🔵 IDENTITY-CODE-02(CPO 승인 2026-12-23) — **문구만** 고친다. 「연령 라인 차이 가능성」은 품번의 **라인 문자**
   *    (AC ↔ AB 처럼)가 실제로 다를 때만 쓴다. 라인 문자가 같으면(AC110 ↔ AC111) 그 설명은 Evidence 와 어긋난다.
   * 🔴 blocker 코드(`MODEL_CODE_AGE_LINE`)·판정·가격 집계는 **불변** — 바뀌는 것은 detail·reasons 문장뿐이다.
   */
  const ageLineNote = codeLineLettersDiffer(x.brandModelCode, y.brandModelCode)
    ? "핵심 상품명이 같아 연령 라인 차이 가능성"
    : "핵심 상품명은 같지만 같은 라인의 서로 다른 품번(연령 라인 차이 아님)";
  if (ageLineDesignMatch) {
    blockers.push({
      blocker: "MODEL_CODE_AGE_LINE",
      detail: `모델코드 ${x.brandModelCode} ↔ ${y.brandModelCode} — ${ageLineNote}`,
    });
  }

  /**
   * P0-A.27 — 🔴 **이 검사는 반드시 아래 조기 반환 «앞» 에 있어야 한다.**
   * 축 계산부(아래쪽)에 두면 conflicts 배열에는 들어가는데 verdict 는 이미
   * 정해진 뒤라 PRESUMED_SAME 그대로 나온다 — 시뮬레이션에서 실제로 그렇게 됐고,
   * 앞으로 옮기고 나서야 GOLDEN-FP-001 이 CONFLICT 가 됐다. 새 충돌 축을 더할
   * 때도 같은 제약이 걸린다.
   */
  const composition = compareComposition(x, y);
  if (composition.outcome === "mismatch") {
    conflicts.push({ conflict: "COMPOSITION", detail: composition.detail });
  }

  /**
   * 🔵🔵🔵 AGE-LINE-POLICY-01 — **조기 반환을 «한 가지 모양» 에서만 건너뛴다.**
   *
   * 🔴 조건이 **셋** 이고 전부 필요하다:
   *   ① 충돌이 **MODEL_CODE 하나뿐** 이다(COLOR·COMPOSITION 등이 같이 있으면 그대로 반환)
   *   ② 그 충돌이 품번 충돌이다
   *   ③ 연령 어휘를 뺀 coreTitleTokens 가 **완전 일치** 한다
   *
   * 🟢 그래서 보호가 그대로 산다 —
   *   `bornyesterdaykids`(세트)는 COMPOSITION 이 같이 있어 **①에서 막힌다**
   *   같은 디자인 다른 색상은 COLOR 가 같이 있어 **①에서 막힌다**
   *   WU-143 반례 13건은 그래픽 이름이 달라 **③에서 막힌다**
   *   B226AC042 ↔ AC043 도 디자인명이 달라 **③에서 막힌다**
   * 🔴 그리고 건너뛰어도 위에서 `MODEL_CODE_AGE_LINE` blocker 를 세웠으므로
   *    **SAME 에는 닿지 못한다**(보류 이하).
   */
  /**
   * 🔵 CORE SPRINT 3 STEP 4-E — 브랜드+상품명이 확인되면 **품번 충돌 «하나만» 으로는** 후보를 죽이지
   *    않는다(CPO: 「품번이 달라도 브랜드+상품명이면 SAME」 · 품번 차이는 conflicts 에 그대로 보존).
   * 🔴 (세션 4) 하드 제외는 D2(대상·구성) 둘뿐이다 — 아래 `COMBO_HARD_CONFLICTS`(색상 제외 해제).
   */
  const brandNameMatch = brandOk && sameProductNameForIdentity(x, y);
  /**
   * 🔵🔵 CORE SPRINT 3 세션 3(CPO 판정) — **핵심 조합보다 먼저 적용하는 하드 제외는 D2 둘뿐이다**
   *    (대상 키즈↔성인 `AUDIENCE` · 구성 단품↔세트/N팩 `COMPOSITION`). 핵심 조합(브랜드+품번 / 브랜드+상품명)이
   *    확인되면 성별·상품군·품번 충돌은 **CONFLICT 로 끝내지 않고** conflicts 에 근거로 남긴다.
   * 🔵 (세션 4 · CPO 최종) `COLOR` 충돌도 핵심 조합이면 **CONFLICT 로 끝내지 않는다** — 옵션 차이로 근거에 남긴다.
   *    luxboy C08(품번 같음 · 색상 다름 · 사람 DIFFERENT)은 정책 충돌 사례로 기록한다.
   * 🔴 조합이 끝내 SAME 을 못 세우면 아래에서 **원래대로 CONFLICT** 를 돌려준다(기존 경로 불변).
   */
  const earlyCodeIdentity =
    modelCode === "exact" || slugCarriesCode(x, y.brandModelCode) || slugCarriesCode(y, x.brandModelCode);
  /**
   * 🔵🔵 IDENTITY-CODE-01(CPO 결정 2026-12-23) — **서로 다른 명시적 품번이 확인되면 브랜드+상품명만으로 SAME 을 세우지 않는다.**
   *   ⒜ 공식몰(신뢰 원본)이 그 품번을 쓴다 ⟹ 별개 상품 확인 ⟹ **CONFLICT(EXCLUDE)**
   *   ⒝ 그 근거가 없다 ⟹ **보류**(`MODEL_CODE_SERIAL`)
   * 🔴 품번 일치(`earlyCodeIdentity`)·아동↔베이비 라인·시즌·색상·사이즈 경로는 **불변** 이다.
   */
  const serialCodeConflict =
    modelCode === "conflict" && !earlyCodeIdentity && sameCodeLineDifferentSerial(x.brandModelCode, y.brandModelCode);
  const serialExclude = serialCodeConflict && (isOfficialStorePage(x) || isOfficialStorePage(y));
  const brandNameCombo = brandNameMatch && !serialCodeConflict;
  const comboCandidate = brandOk && (earlyCodeIdentity || brandNameCombo);
  const ageLineLegacySkip =
    ageLineDesignMatch && conflicts.length === 1 && conflicts[0]!.conflict === "MODEL_CODE";
  /**
   * 🔴 (세션 5 · CPO 최종 판정 C) 「품번 불일치 + 색상 불일치 ⟹ 차단」 규칙은 **불승인** — 두 차이는 각각 관측 근거로 보존하고
   *    브랜드+정확한 상품명이 확인되면 SAME 이다. 다른 디자인·그래픽 같은 독립 증거는 **별도 검토** 다(새 하드 제외를 만들지 않는다).
   */
  const comboConflictSkip =
    comboCandidate &&
    conflicts.length > 0 &&
    conflicts.every((c) => !COMBO_HARD_CONFLICTS.has(c.conflict));
  const serialHold =
    serialCodeConflict &&
    !serialExclude &&
    brandOk &&
    brandNameMatch &&
    conflicts.every((c) => !COMBO_HARD_CONFLICTS.has(c.conflict));
  if (serialHold) {
    blockers.push({
      blocker: "MODEL_CODE_SERIAL",
      detail: `모델코드 ${x.brandModelCode} ↔ ${y.brandModelCode} — 같은 품번 체계의 서로 다른 품번 · 별개 상품 여부 미확인`,
    });
  }
  if (serialExclude) {
    conflicts.push({
      conflict: "MODEL_CODE",
      detail: `모델코드 ${x.brandModelCode} ↔ ${y.brandModelCode} — 브랜드 공식몰 기준 서로 다른 상품`,
    });
  }
  const skipConflictReturn = ((ageLineLegacySkip || serialHold) && !serialExclude) || comboConflictSkip;
  if (conflicts.length > 0 && !skipConflictReturn) {
    // 점수를 계산하지도, 보지도 않는다. 여기서 끝난다.
    return {
      verdict: "CONFLICT",
      axes: [],
      conflicts,
      blockers,
      identifierConfirmed: false,
      identityBasis: null,
      observedDifferences: [],
      reasons: conflicts.map((c) => `충돌: ${c.detail}`),
    };
  }

  /* ── 2. 식별자 증거 ── */

  const identifierConfirmed =
    modelCode === "exact" || slugCarriesCode(x, y.brandModelCode) || slugCarriesCode(y, x.brandModelCode);

  /* ── 3. 나머지 축을 센다 ── */

  // 상품유형을 가리키는 말(shirt/sweatshirt/pants…)은 제목 축에서 뺀다. 그 말은
  // 이미 CATEGORY 축이 세고 있어서 남겨두면 같은 근거를 두 번 세는 셈이고, 더
  // 나쁘게는 제목이 짧을 때 유형어 하나만 겹쳐도 "상품명이 거의 같다"가 된다.
  // 실측 사례: Smallable "Bobo Choses Organic Cotton T-shirt"는 브랜드·소재·유형을
  // 빼고 나면 남는 말이 없다 — 그 사실이 드러나야 정직하다.
  const distinctive = (tokens: string[]) => new Set(tokens.filter((t) => extractCategoryTaxon(t) === null));
  const titleX = distinctive(x.coreTitleTokens);
  const titleY = distinctive(y.coreTitleTokens);
  const titleOverlap = jaccard(titleX, titleY);
  const titleShared = sharedTokens(titleX, titleY);
  if (titleOverlap >= STRONG_TITLE_OVERLAP) {
    axes.push({ axis: "TITLE", points: 2, detail: `핵심 상품명 ${titleShared.join("/")}` });
  } else if (titleOverlap > 0) {
    axes.push({ axis: "TITLE", points: 1, detail: `핵심 상품명 일부 ${titleShared.join("/")}` });
  } else {
    blockers.push({ blocker: "NO_TITLE_OVERLAP", detail: "핵심 상품명에 겹치는 말이 없다" });
  }

  // 품번이 확인되면 가장 강한 축 하나로 들어간다(부분 일치보다 크고, 혼자서는
  // SAME_MIN_AXES에 못 닿는다 — IDENTIFIER_AXIS_POINTS 주석 참고). 완전 일치와
  // 부분 일치를 함께 세지 않는다: slugCarriesCode가 참이면서 modelCode가
  // "partial"인 경우가 실제로 있어(B126AI018 ↔ B126AI01831152), 두 번 세면 같은
  // 근거로 2점을 더 얻는다.
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵 STAGE 4-G / IDENTITY POLICY 01 **C**(CPO GO, 2026-11-04) — **정의만 적는다.**
   *    🔴 동작 변경 **0** — 점수 · `identifierConfirmed` · `compareModelCode` 전부 그대로다.
   * ══════════════════════════════════════════════════════════════════════════
   *
   * > **브랜드 품번은 «모델» 을 식별한다. «판매 단위(SKU)» 를 보증하지 않는다.**
   *
   * 🟢 실측이 그 둘을 가른다(STAGE 4-C/4-D · 다시 재지 않는다):
   * ```
   * AW26MS185  →  Grey Melange · Graystone · Conker Stripe   ← 같은 품번, 다른 색/무늬
   * ```
   *    즉 품번이 같다고 **같은 진열 단위** 는 아니다. 반대도 성립한다 —
   *    품번이 달라도 같은 모델일 수 있다(`B226AC009`(kids) ↔ `B226AB040`(baby) · WU-143).
   *
   * 🔴 그래서 이 축에 **두 가지를 기대하지 않는다**:
   * ```
   * ✅ 기대해도 되는 것   「같은 모델이다」 — 그래서 가장 강한 식별 축이다
   * ❌ 기대하면 틀리는 것 「같은 색/사이즈/세트 구성이다」 — 그 축들은 **따로** 본다
   * ```
   * 🔴 품번 하나로 SAME 을 확정하지 않는 현재 설계(`IDENTIFIER_AXIS_POINTS`(3)가 혼자서는
   *    `SAME_MIN_AXES`(5)에 못 닿는다)가 **바로 이 정의의 구현** 이다. 완화 금지.
   *
   * 🔴🔴 **STAGE 4-G 의 A·B 는 이 커밋에 들어 있지 않다** — 구현해서 전수 측정했고
   *    회귀 **39건** 과 충돌해 **CPO 판정으로 올렸다**. 다시 구현하기 «전» 에
   *    `docs/STAGE4G-IDENTITY-POLICY-01.md` 를 **먼저 읽는다**(숫자가 거기 있다).
   */
  if (identifierConfirmed) {
    axes.push({ axis: "MODEL_CODE", points: IDENTIFIER_AXIS_POINTS, detail: "브랜드 품번 일치" });
  } else if (modelCode === "partial") {
    axes.push({ axis: "MODEL_CODE", points: 2, detail: `모델코드 부분 일치 ${x.brandModelCode}/${y.brandModelCode}` });
  }
  /**
   * P0-A.25/27(CEO 승인, 2026-09-19) — 여기는 원래 `taxonOutcome === "match" ||
   * textOutcome === "match"` 였다. textOutcome 은 카테고리 «원문 토큰 교집합» 이라,
   * 옷 종류가 아니라 **원단 공법 낱말 하나**로 축이 붙었다:
   *
   *   "WOVEN ROMPERS & JUMPSUITS"  vs  "WOVEN DRESSES"   공유 토큰 = «woven»
   *
   * 실측(Konges Sløjd 상품유형 116종): 첫 낱말을 공유하는 서로 다른 유형이 34종
   * (woven 8 · jersey 7 · knitted 7 …). 즉 원피스와 바지가 「같은 상품군」이 된다.
   *
   * 🔴 그런데 이 변경의 «판정» 효과는 0 이다(215쌍 시뮬레이션: verdict 변동 0 ·
   *    tier 변동 0 · SAME 손실 0). 진짜 동일상품은 taxon 이 이미 일치하고 있어서
   *    토큰 교집합에 기대지 않았기 때문이다. 고치는 것은 «근거의 정확성» 이고,
   *    지우는 것은 GOLDEN-FP-001 이 받고 있던 거짓 +1 이다.
   */
  if (category.taxonOutcome === "match") {
    axes.push({ axis: "CATEGORY", points: 1, detail: category.detail });
  }
  if (color.outcome === "match") {
    const groups = [...color.groups[0]].sort().join("/");
    axes.push({ axis: "COLOR", points: 1, detail: `색상 ${groups}` });
  }

  const material = compareMaterial(x, y);
  if (material.outcome === "match") axes.push({ axis: "MATERIAL", points: 1, detail: material.detail });
  if (material.outcome === "mismatch") blockers.push({ blocker: "MATERIAL", detail: material.detail });

  /**
   * P0-A.19 R1 — 위 compareFit 주석의 세 조건을 «여기서» 조립한다. 전부 이 함수가
   * 이미 계산해 둔 값이다(새로 판정하지 않는다):
   *   brandOk      :530  양쪽 브랜드를 확인했고 서로 맞는가
   *   modelCode    :561  compareModelCode 가 exact 를 냈는가
   *   sameSeller…  아래 :665 가 쓰는 것과 «같은 함수». 같은 판매처의 두 진열이면 R1 을 열지 않는다
   *                — 그 경우는 「색상만 다른 자매 상품」일 수 있고, 그게 바로 숫자형 품번
   *                  14.8% 중복의 모양이다.
   */
  const identifierBackedCrossSeller = brandOk && modelCode === "exact" && !sameSellerDistinctListing(x, y);
  const fit = compareFit(x, y, identifierBackedCrossSeller);
  if (fit.outcome === "match") axes.push({ axis: "FIT", points: 1, detail: fit.detail });
  if (fit.outcome === "mismatch") blockers.push({ blocker: "FIT", detail: fit.detail });

  if (audience.outcome === "match") {
    axes.push({ axis: "AUDIENCE", points: 1, detail: `대상 ${audience.values[0]}` });
  }

  // 아동 안쪽의 연령 라인(아기/아동/주니어). 위 AUDIENCE 축과 달리 불일치가
  // 충돌이 아니라 보류이고, 일치해도 점수를 주지 않는다 — compareAudienceLine
  // 주석의 두 이유(성인↔아동과 같은 강도를 줄 수 없다 · 기존 쌍의 점수를 한 점도
  // 움직이지 않는다) 그대로다.
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-143 STEP 2 — **BABY/CHILD 는 동일상품이다** (CPO 확정 2026-10-22)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 위 `compareAudienceLine` 주석은 `MATCHING-3.2-B(CEO 지시, 2026-09-14)` 의 전제를
   *    적어 뒀다 — 「같은 그래픽의 BABY판과 CHILD판은 **다른 상품이 맞지만** … SAME 으로
   *    올라가는 것만 막는다」. **그 전제가 폐기됐다.**
   *
   * 🔴🔴 **CEO 육안 GT 가 반대를 말했다**(2026-10-19 · WU-112 · 실측 5건):
   * ```
   * B226AC010 ↔ **B226AB046**  "Booty Ghosts T-shirt"        제목 동일 → human **SAME**
   * B226AC009 ↔ **B226AB040**  "Hug Hairy Monster T-shirt"   제목 동일 → human **SAME**
   * junioredition "Hug Hairy Monster **Baby** T-Shirt"                 → human **SAME**
   * billsstore    "… T-Shirt **Baby**"                                  → human **SAME**
   * cissywears    "**Baby** Hug Hairy Monster T-Shirt"                  → human **SAME**
   * ```
   * 🟢 CPO 확정 — 「같은 그래픽의 BABY/CHILD 는 **MI 상 동일상품으로 취급** 한다.
   *    재고/판매 대상 차이는 **상품 재고·판매 운영에서** 처리한다.」
   *    ⟹ 이 축의 목적(시장가격 비교)에서 연령 라인은 **동일성을 가르지 않는다.**
   *
   * 🔴🔴 **그래서 보류를 «없앴다»** — 관측은 `reasons` 에 그대로 남긴다(아래 참고).
   *
   * 🟢🟢 **그러면 BABY 인 human DIFFERENT 는 무엇이 막는가 — 측정했다**:
   * ```
   * tinyapple "Bobo Choses **Baby** Booty Ghosts **sweatshirt**"  human DIFFERENT
   *    → 🟢 `GARMENT_FORM`(SHIRT ↔ SWEATSHIRT)이 **독립적으로** 막는다(바로 아래 축)
   * junioredition **B226AC141** "Booty Ghosts T-Shirt"            human DIFFERENT
   *    → 🟢 `COLOR`(GREY ↔ BLUE) 충돌이 **독립적으로** 막는다
   * ```
   * ⟹ 🟢 CF 실측(2상품 · GT 19 SAME / 6 DIFFERENT): **DIFFERENT 누출 0 유지.**
   * 🔴 **그래서 `GARMENT_FORM`·`COLOR` 방어를 건드리지 않았다** — 그 둘이 이 변경의 전제다.
   * 🔴 `MODEL_CODE` 도 **건드리지 않았다**(CPO 명시 금지 — 전면 해제는 과적합 위험).
   */
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-143 STEP 2 — **되돌렸다. 이 보류를 없애면 false SAME 13건이 생긴다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🟢 CPO 정책은 맞다 — 「같은 그래픽의 BABY/CHILD 는 동일상품」(2026-10-22).
   * 🔴🔴 **그런데 이 blocker 는 그 일만 하고 있지 않았다.** 제거하고 전체 회귀를 돌리니
   *    `cross-seller-matching.test.ts` 의 **5쌍 negative fixture 가 13건 깨졌다**:
   * ```
   * 원상품 430632(아동) ↔ bobochoses **Mush Monster Duo** all over T-shirt   → SAME 이 됐다
   *                     ↔ bobochoses **Softpaw Monster** all over T-shirt    → SAME 이 됐다
   *                     ↔ junioredition **Juicy Tomatoes** All Over Baby Tee → SAME 이 됐다
   *                     ↔ junioredition **Bobo Choses Color** All Over Baby  → SAME 이 됐다
   * ```
   * 🔴 그 후보들은 **BABY판이 아니라 «다른 그래픽»** 이다. 「all over T-shirt」라는 공통
   *    어휘 때문에 제목·상품군·소재·대상 축이 맞아떨어지고, **그 쌍들을 가르던 유일한
   *    축이 이 연령 라인** 이었다. ⟹ 없애면 **다른 상품이 동일상품 가격에 들어온다.**
   *
   * 🔴🔴 **CPO 절대조건 위반이다** — 「DIFFERENT → SAME 오판 = 0 · 단 한 건이라도 새면 실패」.
   * 🟢 2상품 GT(19 SAME / 6 DIFFERENT)에서는 leak 0 이었다 — 🔴 **그 표본에 이 모양이
   *    없었을 뿐** 이고, 리포의 **목적성 negative fixture 가 그것을 잡았다.**
   *    ⟹ 「표본에서 leak 0」을 「안전」으로 읽지 않는다(이 트랙의 반복 교훈).
   *
   * 🟡 **그래서 CPO 정책을 구현하려면 범위를 좁혀야 한다**(다음 WU · CPO 판정 사안):
   *    「연령 라인이 다르더라도 **핵심 상품명 토큰이 사실상 동일** 할 때만 비차단」 같은
   *    조건이 필요하다 — 위 네 쌍은 그래픽 이름이 **서로 다르다**.
   *    🔴 그것은 **새 규칙** 이고 표본 설계가 선행이다.
   */
  const audienceLine = compareAudienceLine(x, y);
  if (audienceLine.outcome === "mismatch") {
    blockers.push({
      blocker: "AUDIENCE_LINE",
      detail: `연령 라인 ${audienceLine.values[0]} ↔ ${audienceLine.values[1]}`,
    });
  }

  // 일치해도 점수를 주지 않는다(불일치에만 보류). 의도한 비대칭이다 — 새 신호가
  // 기존 쌍의 점수를 한 점도 움직이지 않는다는 것을 산술로 보장하는 가장 단순한
  // 방법이고, match.ts의 AudienceTaxon이 같은 이유로 이미 쓰는 방식이다.
  const garment = compareGarmentForm(x, y);
  if (garment.outcome === "mismatch") blockers.push({ blocker: "GARMENT_FORM", detail: garment.detail });

  const size = compareSize(x, y);
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 WU-045 — **사이즈 라인 차이만으로는 SAME 을 막지 않는다** (CPO 확정)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * `systemOutcome === "mismatch"` 는 「한쪽은 개월 라인, 다른 쪽은 연령 라인」이고
   * = **같은 모델의 다른 사이즈 라인** 이다. CPO 제품 정의(2026-10-16):
   * ```
   * 같은 모델 + 같은 색상/디자인 + 같은 상품군 + **사이즈만 다름** → SAME_PRODUCT
   * ```
   *
   * 🔴🔴 **이것을 WU-043 에서 한 번 시도했다가 되돌렸다.** 그때는 색상 보호가
   *    없어서 `Grey Melange ↔ Graystone`(C25)이 **새 False SAME** 이 됐다 —
   *    즉 그 쌍을 막고 있던 것은 사이즈가 아니라 **`SIZE_SYSTEM` 이 «우연히»** 였다.
   * 🟢 WU-044 가 `COLOR_VARIANT` 보류를 세워 그 구멍을 닫았고, 그 뒤 전수 재측정에서
   *    **C25 는 색상 하나로 계속 막힌다**(blockers = [COLOR_VARIANT]).
   *    실측: SAME 11 → **13** · False SAME **1 → 1** · Precision 0.909 → **0.923**.
   *
   * 🔴 **무차별 blocker 제거가 아니다** — 「사이즈 라인」 하나만 비차단이다.
   *    색상(COLOR·COLOR_VARIANT) · 모델(MODEL_CODE) · 구성(COMPOSITION) ·
   *    상품형태(GARMENT_FORM) · 연령라인(AUDIENCE_LINE) · 소재(MATERIAL) 는
   *    **전부 그대로** 막는다. 그것들이 CPO 정의의 「DIFFERENT」 쪽이다.
   * 🔴🔴 **WU-143 이 `AUDIENCE_LINE` 을 이 목록에서 빼려다 되돌렸다** — 그 blocker 를
   *    없애니 **다른 그래픽** 5쌍이 SAME 이 됐다(false SAME 13건 · 그 축의 주석 참고).
   *    ⟹ 이 목록은 **여섯 그대로** 다.
   * 🟢 사실 자체는 버리지 않는다 — 아래 `reasons` 에 **관측으로 남긴다**.
   */
  const sizeLineNote = size.systemOutcome === "mismatch" ? size.detail : null;
  if (size.systemOutcome === "match" && size.valueOutcome === "match") {
    axes.push({ axis: "SIZE", points: 1, detail: size.detail });
  }

  if (
    image?.minDistance !== null &&
    image?.minDistance !== undefined &&
    image.minDistance <= CROSS_SELLER_IMAGE_STRONG_MAX_DISTANCE
  ) {
    axes.push({ axis: "IMAGE", points: 1, detail: `대표 이미지 거리 ${image.minDistance}` });
  }

  if (sameSellerDistinctListing(x, y)) {
    blockers.push({
      blocker: "SAME_SELLER_DISTINCT_LISTING",
      detail: "같은 판매처가 서로 다른 두 상품으로 진열하고 있다",
    });
  }

  /**
   * P0-A.35 ④ — 🔴 **「다르다」와 「확인 못 했다」를 같이 말하지 않는다.**
   *
   * 전에는 `!brandOk` 하나로 여기까지 내려와서, 브랜드를 «읽었는데 달랐던»
   * 경우에 BRAND_MISMATCH 와 BRAND_UNCONFIRMED 가 «동시에» 쌓였다(실측:
   * COCO 쌍에서 둘 다 발생). 두 상태는 배타적이다 — 읽었으면 확인한 것이다.
   */
  if (!brandKnown) {
    /**
     * 🔵 KIDS 필수정보 흐름 — **어느 쪽이 비었는가** 를 적는다.
     * 🔴 `x`/`y` 는 `orderPair` 로 정렬된 값이라 원본/후보를 말하지 않는다 ⟹
     *    **호출 인자 순서**(`a` = 원본 · `b` = 후보 · match.ts 운영 호출부)로 가른다.
     * 🔴 둘 다 비었으면 **원본 누락** 으로 적는다 — 흐름의 1단계(원본 필수정보)가 먼저다.
     *    후보 쪽 상태는 detail 에 남긴다. 토큰은 하나만 쌓는다(사유 건수가 늘지 않는다).
     */
    if (!a.brand) {
      blockers.push({
        blocker: "SOURCE_BRAND_UNCONFIRMED",
        detail: b.brand
          ? "원본 브랜드를 확인하지 못했다"
          : "원본 브랜드를 확인하지 못했다(후보 브랜드도 확인하지 못했다)",
      });
    } else {
      blockers.push({ blocker: "CANDIDATE_BRAND_UNCONFIRMED", detail: "후보 브랜드를 확인하지 못했다" });
    }
  }

  /* ── 4. 등급 ── */

  const totalPoints = axes.reduce((sum, axis) => sum + axis.points, 0);
  // 이미지 축은 SAME의 정원에 넣지 않는다(위 CROSS_SELLER_IMAGE_STRONG_MAX_DISTANCE
  // 주석 참고) — 실측 표본이 3쌍뿐이라 가격에 쓰이는 등급을 혼자 만들게 둘 수 없다.
  /**
   * P0-A.35 ⑤(CEO 지시, 2026-09-20) — 🔴 **「핵심 상품명 «일부»」는 동일상품
   * 정원에 넣지 않는다.**
   *
   * 실측 오탐(브랜드 blocker 를 고친 직후 터진 것):
   *
   *   "Coco Dress in Cherry Blue Coeur"  ↔  "CHARLENE DRESS - coeur navy"
   *      TITLE«1»(coeur 한 단어만 겹침) + CATEGORY1 + COLOR1 + AUDIENCE1 + SIZE1 = 5
   *      → 문턱 5 에 정확히 닿아 SAME 이 됐다. 전혀 다른 상품이다.
   *
   *   정답 "COCO DRESS - cherry blue coeur" 는 TITLE«2»(핵심어 전체 겹침) = 6 이다.
   *
   * 🔴 점수를 «낮추지» 않는다(CEO 명시). 축은 그대로 2점/1점을 낸다. 다만 1점짜리
   *    부분 일치는 IMAGE 축과 같은 이유로 SAME 정원에서만 뺀다 — 단어 하나가
   *    겹쳤다는 사실은 「닮았다」의 근거이지 「같다」의 근거가 아니다.
   *    PRESUMED_SAME 이하(totalPoints)에서는 그대로 센다.
   */
  const corePoints = axes
    .filter((axis) => axis.axis !== "IMAGE" && !(axis.axis === "TITLE" && axis.points === 1))
    .reduce((sum, axis) => sum + axis.points, 0);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * MI-DISCOVERY-P4 변경 A(CPO 승인, 2026-10-07) — **동일상품 «추정» 에도 식별
   * 증거가 최소 하나 있어야 한다.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 실측(2026-10-07, main-story.com):
   *
   *   원상품   Bubble Sweatshirt - Grey Melange   (AW26MS185)
   *   후보     Polo Sweatshirt - Gray Lilac       (SS26MS252)   ← 전혀 다른 상품
   *
   *   axes = CATEGORY+1 COLOR+1 MATERIAL+1 SIZE+1 = 4  ≥ PRESUMED_SAME_MIN_AXES(3)
   *   TITLE = «핵심 상품명에 겹치는 말이 0» → 점수 없음, NO_TITLE_OVERLAP blocker 만
   *   → PRESUMED_SAME → TEXT_CONFIRMED → COMPARISON(가격 참고)  🔴
   *
   * 네 축 전부 «부수 증거» 다. 같은 브랜드 카탈로그 안에서는 카테고리·색계열·소재·
   * 사이즈 체계가 거의 항상 맞으므로 문턱 3은 사실상 자동 통과였다. 즉 이 등급은
   * 「같을 수도 있다」가 아니라 「같은 브랜드의 아무 상품이나」였다.
   *
   * 🔴 **`!blocked` 를 그대로 걸지 않는다.** `SAME_SELLER_DISTINCT_LISTING` 은 정상
   *    variant 에도 항상 붙는다(실측: graystone 이 그 blocker 하나로 PRESUMED_SAME).
   *    `!blocked` 로 막으면 정상 후보가 함께 죽는다 — CPO 가 금지한 해법이다.
   *
   * 🔴 그래서 막는 축을 바꾼다 — **식별 증거(TITLE·MODEL_CODE)가 없고 «같은 판매처의
   *    다른 진열» 이면 추정하지 않는다.** 점수를 «깎지» 않는다 — totalPoints 는
   *    그대로다(P0-A.35 ⑤ 와 같은 원칙).
   *
   * 🔴 왜 「같은 판매처」 조건이 함께 있어야 하는가 — **구현 중 측정이 가르쳐 줬다.**
   *    식별 증거만 요구했더니 실제 동일상품 한 쌍이 함께 떨어졌다:
   *
   *      430701 ↔ B226AC114 (진짜 SAME)   TITLE+1 있음           → 영향 0 🟢
   *      430700 ↔ B226AC112              NO_TITLE_OVERLAP       → 🔴 SIMILAR 로 추락
   *      Polo    (고쳐야 할 대상)          NO_TITLE_OVERLAP
   *                                      + SAME_SELLER_DISTINCT_LISTING
   *
   *    이 저장소의 출발점이 「판매처마다 상품명이 다르다」 이므로 **다른 판매처** 의
   *    제목 불일치는 정상이다(그래서 430701 은 TITLE 없이도 SAME 에 닿는 설계다).
   *    반대로 **같은 판매처** 가 한 상품을 전혀 다른 이름으로 두 번 진열하지는
   *    않는다 — 그 경우의 제목 0 겹침은 「다른 상품」이다.
   *
   * 🔴 SAME 문턱은 한 글자도 건드리지 않는다.
   */
  const hasIdentifyingEvidence = axes.some((axis) => axis.axis === "TITLE" || axis.axis === "MODEL_CODE");
  const sameSellerWithoutIdentity =
    !hasIdentifyingEvidence && blockers.some((b) => b.blocker === "SAME_SELLER_DISTINCT_LISTING");

  // 품번이 일치해도 여기를 지나간다. 예외가 없다 — 그 예외가 MATCHING-3.1이
  // 폐기한 것이고, 폐기했다는 사실이 코드에서 보여야 한다.
  /**
   * 🔵🔵 CORE SPRINT 3 STEP 4-E — **핵심 식별 조합.** 제외 조건(대상·구성 충돌)은 위에서 이미 걸렀다.
   * 🔵🔵 (세션 4 · CPO 최종) 색상은 필수 동일성 조건이 아니다 ⟹ 색상이 **한쪽에만** 있어도 조합을 막지 않는다.
   *    🔴 색상 차이는 `COLOR_VARIANT` 관측 · `COLOR` 충돌 근거로 **보존** 된다(옵션 정보) — 지우지 않는다.
   */
  const codeIdentity = brandOk && identifierConfirmed;
  const comboBasis: CrossSellerIdentityBasis | null = codeIdentity && brandNameCombo
      ? "BRAND_CODE_NAME"
      : codeIdentity
        ? "BRAND_CODE"
        : brandNameCombo
          ? "BRAND_NAME"
          : null;
  const observedDifferences: CrossSellerMatch["observedDifferences"] = [];
  if (comboBasis) {
    for (let i = blockers.length - 1; i >= 0; i -= 1) {
      if (IDENTITY_COMBO_NON_BLOCKING.has(blockers[i]!.blocker)) observedDifferences.unshift(...blockers.splice(i, 1));
    }
  }
  const comboSame = comboBasis !== null && blockers.length === 0;
  /** 🔴 조합이 SAME 을 못 세웠으면 내렸던 보류를 **되돌린다** — 기존 경로의 결과는 한 글자도 바뀌지 않는다. */
  if (!comboSame && observedDifferences.length > 0) {
    blockers.push(...observedDifferences.splice(0));
  }
  /** 🔴 조합 때문에 건너뛴 충돌인데 조합이 SAME 을 못 세웠다 ⟹ **원래대로 CONFLICT**(기존 조기 반환과 같은 모양). */
  if (comboConflictSkip && !ageLineLegacySkip && !comboSame) {
    return {
      verdict: "CONFLICT",
      axes: [],
      conflicts,
      blockers,
      identifierConfirmed: false,
      identityBasis: null,
      observedDifferences: [],
      reasons: conflicts.map((c) => `충돌: ${c.detail}`),
    };
  }

  /**
   * 🔵🔵 CORE SPRINT 3 세션 4(CPO 최종 판정 2) — **축 합계 SAME 은 품번 근거가 아니다.**
   *    핵심 조합(브랜드+품번 · 브랜드+상품명) 없이 `SAME_MIN_AXES` 로 선 SAME 에 `axisSumOnly` 표지를 단다 ⟹
   *    match-truth 가 그것을 `STRONG_IDENTIFIER`(=CODE_CONFIRMED)로 보내지 않는다(`identityBasis === null`).
   *    🔴 **Identity verdict 를 HOLD 로 내리는 것은 보류했다** — 헌장 §12 금지(「SAME 문턱에 식별 증거 요구」 ·
   *       `mi-p0-11` 계약)와 충돌하고 사람 SAME 3건을 잃는다(GT 실측) ⟹ **CPO 판정 사안으로 근거 제출**.
   *    🔴 임계값(`SAME_MIN_AXES`)·축 점수·SAME 게이트 줄 **불변**(바이트 계약 core-2ad·core-2am·stage4g).
   */
  const verdict = ((): CrossSellerVerdict => {
    if (comboSame) return "SAME";
    const blocked = blockers.length > 0;
    if (!blocked && brandOk && corePoints >= SAME_MIN_AXES) return "SAME";
    if (totalPoints >= PRESUMED_SAME_MIN_AXES && !sameSellerWithoutIdentity) return "PRESUMED_SAME";
    if (totalPoints >= 1) return "SIMILAR";
    return "UNKNOWN";
  })();

  const axisSumOnly = !comboSame && verdict === "SAME";
  const reasons = [
    ...axes.map((axis) => `근거: ${axis.detail}`),
    ...blockers.map((blocker) => `보류: ${blocker.detail}`),
    ...(comboSame
      ? [
          `근거: 핵심 조합 ${comboBasis === "BRAND_NAME" ? "브랜드+상품명" : comboBasis === "BRAND_CODE" ? "브랜드+품번" : "브랜드+품번+상품명"} 일치`,
          ...(modelCode === "conflict"
            ? [`관측: 품번 ${x.brandModelCode} ↔ ${y.brandModelCode} — 브랜드+상품명 일치로 판정(품번 차이는 근거로 보존)`]
            : []),
          ...conflicts
            .filter((c) => c.conflict !== "MODEL_CODE")
            .map((c) => `관측: ${c.detail} — 핵심 조합 판정(하드 제외 아님 · 근거로 보존)`),
        ]
      : []),
    ...observedDifferences.map((o) => `관측: ${o.detail} — 핵심 조합 판정에서 보류로 쓰지 않는다`),
    ...(axisSumOnly
      ? [`관측: 축 합계 SAME — 핵심 조합(브랜드+품번 · 브랜드+상품명) 미확인 · 품번 근거가 아니다(국내 자동 집계 제외)`]
      : []),
    /** 🔴 WU-045 — 사이즈 라인 차이는 **막지 않지만 보이게 둔다**(CPO 정책). */
    ...(sizeLineNote ? [`관측: ${sizeLineNote} — 사이즈 라인 차이이고 같은 모델로 본다`] : []),
    /**
     * 🔴🔴 AGE-LINE-POLICY-01 — 예외가 발화하면 **반드시 적는다.**
     *    조용히 완화하면 다음 사람이 「품번이 같아서 통과했다」고 읽는다.
     */
    ...(ageLineDesignMatch
      ? [`관측: 모델코드 ${x.brandModelCode} ↔ ${y.brandModelCode} — ${ageLineNote}으로 남긴다`]
      : []),
  ];

  return {
    verdict,
    axes,
    conflicts,
    blockers,
    identifierConfirmed,
    identityBasis: comboSame ? comboBasis : null,
    observedDifferences,
    ...(axisSumOnly ? { axisSumOnly: true } : {}),
    reasons,
  };
}

/**
 * ══ 여기 있던 isSameProductForPricing()은 삭제됐다 ════════════════════════════
 * MATCHING-FIX-01 Phase B(CEO 지시, 2026-09-16) — «두 개의 판정체계를 병렬로
 * 놔두면 안 된다».
 *
 * 그 함수는 `match.verdict === "SAME"` 한 줄이었고, **프로덕션 호출부가 0개**였다
 * (테스트 둘에서만 불렸다). 즉 지금 막고 있는 것이 하나도 없었다. 그런데도
 * 이름이 «가격에 쓸지 결정한다»고 말해서, 실제로 그 결정을 내리는 경로
 * (deriveMatchTruth → domestic_product_links.match_truth → priceTierFromLink)와
 * 나란히 서 있는 «두 번째 기준»처럼 읽혔다. 두 기준은 실제로 갈렸다 —
 * 80개 입력 조합 중 24개(30%)에서 tier=EXACT 인데 이 함수는 false 였고,
 * 불일치는 전부 돈이 움직이는 쪽으로만 났다.
 *
 * ── 그 함수가 지키려던 의도는 어디로 갔나 ──────────────────────────────────
 * ① **deriveMatchTruth 가 이미 흡수하고 있다.** 교차판매처 판정만으로 동일상품
 *    가격(EXACT tier)에 닿는 등급은 SAME 하나뿐이다 — PRESUMED_SAME 은
 *    TEXT_CONFIRMED, SIMILAR 은 SIMILAR, UNKNOWN 은 INSUFFICIENT_EVIDENCE 로
 *    내려간다(match-truth.ts:96-105). 즉 «🟢만 가격 비교에 쓴다»는 규칙은
 *    교차판매처 축에 관한 한 이미 단일 체계 안에 들어 있다.
 * ② **테스트로 남겼다.** 이 파일의 verdict 가 가격 등급까지 어떻게 이어지는지는
 *    apps/admin/.../__tests__/match-truth-to-price-tier.test.ts 가 한 줄로
 *    이어서 고정한다(판정 → 저장 → 가격 티어). 삭제로 사라진 단언은 그 파일이
 *    «실제로 돈이 움직이는 경로» 위에서 다시 세운다.
 *
 * 🔴 흡수되지 «않은» 것도 함께 적어 둔다: modelCode 가 exact/partial 이면
 *    교차판매처 판정이 PRESUMED_SAME 이어도 EXACT tier 에 닿는다
 *    (match-truth.ts:77-80). 그건 이 함수가 막던 것이 아니라 CPO 가 명시적으로
 *    정한 규칙이고, 바꾸려면 판정 «정의» 단계에서 다뤄야 한다.
 */
