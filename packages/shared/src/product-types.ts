import type { ImageType } from "./image-types";
import type { CommerceCategoryPathResult } from "./category-path";

/**
 * 필드 하나의 출처를 추적한다. Commerce Listing Preview Engine의 핵심 개념 —
 * "이 값이 원본 사이트에서 그대로 온 건지, AI가 만든 건지, 사람이 고친 건지"를
 * 화면에서 구분해서 보여주기 위한 것이다.
 *
 * ORIGINAL: 원본 사이트에서 추출한 값 그대로.
 * AI_GENERATED: AI가 만들어낸 값(한국어 상품명/설명/키워드/SEO 생성 등).
 * USER_EDITED: 사람이 Preview 화면에서 직접 고친 값.
 * DEFAULT: 시스템이 채워넣은 기본값 — 값은 있지만 사용자가 확인한 적은 없다
 *   (예: 재고 999개, 배송비 무료). ERROR로 막을 정도는 아니지만 그대로 등록하면
 *   위험할 수 있어서 WARNING으로 표시한다 — REQUIRED와 다르다(REQUIRED는 값 자체가
 *   없다).
 * REQUIRED: 값이 아직 없고, 등록 전에 반드시 채워야 한다(예: 원산지). ERROR로 막는다.
 * DETAIL_PAGE_REFERENCE: N-3.45(CPO 지시) — 사용자가 "이 필드는 상품 상세페이지에
 *   이미 나와 있으니 별도 구조화 입력 없이 참조 처리해도 된다"고 명시적으로 선택한
 *   상태. value는 빈 문자열로 둔다(값을 지어내지 않는다) — 플랫폼 어댑터가 등록
 *   payload를 만들 때만 "상품 상세페이지 참조" 같은 문구로 치환한다(원본 데이터는
 *   그대로 "참조"라는 사실만 기록). 어떤 필드가 이 상태를 실제로 허용하는지는
 *   packages/listing/src/notice/reference-eligibility.ts가 화이트리스트로 관리한다 —
 *   KC 인증정보(childCertification/certificationType)는 CPO가 영구 제외를 지시해서
 *   그 화이트리스트에 절대 들어가지 않는다(실제 구조화된 값만 허용).
 */
export type FieldSource = "ORIGINAL" | "AI_GENERATED" | "USER_EDITED" | "DEFAULT" | "REQUIRED" | "DETAIL_PAGE_REFERENCE";

/**
 * 🔴 PIVOT NEXT-04c — 「이 값을 «어떤 방식으로» 쓰는가」.
 *
 * `FieldSource` 와 다른 질문에 답한다. 저쪽은 「어디서 왔는가」다.
 * 두 질문이 한 union 에 섞여 있어서 실제 사고가 났다 —
 *
 *     product.manufacturer = { value: "", source: "DETAIL_PAGE_REFERENCE" }
 *        resolveManufacturer()    value 만 보고 → 「없다」 → 판매자 기본값으로 폴백
 *        resolveNoticeFieldValue() source 를 보고 → 「상세페이지 참조」
 *
 * 같은 화면에서 ①기본정보는 「규하맘샵」, 고시정보는 「상세페이지 참조」가 됐다.
 * 어느 쪽도 버그가 아니다 — 같은 필드의 «다른 면» 을 본 것이다.
 */
export type InputMode = "VALUE" | "REQUIRES_INPUT" | "DETAIL_REFERENCE";

export interface ProvenanceField<T> {
  value: T;
  source: FieldSource;
  /**
   * 🔴 **optional 이다.** 부재는 「지정되지 않음」이지 「UNSPECIFIED 라는 상태」가
   * 아니다 — legacy 스냅샷 361건 중 3,565개 필드가 「그 외 + 빈 값」이고, 그
   * 안에 «AI 생성 전 초기화 · 추출 실패 · 원문 부재» 가 섞여 있다(실측). 하나로
   * 단정할 근거가 없으므로 아무 주장도 하지 않는다.
   *
   * 🔴 이 값을 «직접» 읽지 마라. `interpretField()` 를 거쳐라 — 각자
   * `inputMode ?? …` 로 해석하면 legacy 규칙이 코드에 흩어진다.
   */
  inputMode?: InputMode;
  /** 0~1. 원본 추출값은 어떤 소스에서 왔는지(JSON-LD/OpenGraph/DOM)에 따라 다르게
   * 매겨진다 — packages/crawler의 product-data-extractor.ts 참고. 사람이 직접
   * 수정한 값(EDITED)은 항상 1이다. */
  confidence: number;
}

/**
 * 해석을 마친 필드 — 여기서부터는 아무도 `undefined` 를 보지 않는다.
 *
 * 🔴 `UNRESOLVED` 는 «저장되지 않는다». 해석 결과에만 있고 「legacy 라 판단을
 * 유보했다」는 뜻이다. 소비자는 이 상태에서 지금까지와 똑같이 행동해야 한다 —
 * 새 의미를 부여하는 순간 3,565개 필드에 없던 주장을 하게 된다.
 */
export interface InterpretedField<T> {
  value: T;
  source: FieldSource;
  inputMode: InputMode | "UNRESOLVED";
  confidence: number;
}

/** 값이 비었는가 — 문자열은 trim 후 길이 0, 배열은 길이 0, null/undefined. 숫자 0 은 «있는 값» 이다. */
function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * 저장된 필드를 «해석» 한다 — legacy 규칙이 사는 유일한 곳.
 *
 * ── 실측 근거(스냅샷 361건 · ProvenanceField 9,434개) ─────────────────────
 *   DETAIL_PAGE_REFERENCE   627건 · 전부 value="" · confidence=1   → 예외 0
 *   REQUIRED              2,429건 · 전부 value="" · confidence=0   → 예외 0
 *   그 외 + 값 있음        3,440건
 *   그 외 + 빈 값          3,565건  🔴 그중 1,780건이 AI 생성 5필드의 초기화
 *
 * 마지막 줄을 `REQUIRES_INPUT` 으로 올리면 상품마다 「확인 필요」가 5개씩
 * 늘어난다. `VALUE` 로 내려도 「이 빈 값은 의도된 것」이라는 없던 주장이 된다.
 * 그래서 «판단하지 않는다».
 */
export function interpretField<T>(field: ProvenanceField<T>): InterpretedField<T> {
  const base = { value: field.value, source: field.source, confidence: field.confidence };
  // 새 데이터가 이미 말했으면 그대로 쓴다 — legacy 규칙을 거치지 않는다.
  if (field.inputMode) return { ...base, inputMode: field.inputMode };
  if (field.source === "DETAIL_PAGE_REFERENCE") return { ...base, inputMode: "DETAIL_REFERENCE" };
  if (field.source === "REQUIRED") return { ...base, inputMode: "REQUIRES_INPUT" };
  if (!isEmptyValue(field.value)) return { ...base, inputMode: "VALUE" };
  return { ...base, inputMode: "UNRESOLVED" };
}

/**
 * 이미지 파이프라인이 PRODUCT 이미지마다 만드는 두 변형 중 어느 쪽을 등록에 쓸지.
 * MODEL/LIFESTYLE/DETAIL/SIZE_CHART는 배경제거 대상이 아니라 항상 ORIGINAL이고
 * processedUrl 자체가 없다.
 */
export type ImageVariant = "ORIGINAL" | "PROCESSED";

/**
 * 이미지 카드 UI에서 사용자가 원본/배경제거 후보 중 고른 결과가 여기(selectedVariant)에
 * 반영돼야 SmartStore/Coupang 등록 payload까지 그대로 이어진다 — UI가 URL 문자열을
 * 직접 바꾸는 대신 항상 이 필드를 통해서만 어떤 이미지가 쓰일지 결정한다
 * (getSelectedImageUrl 참고).
 */
export interface CanonicalProductImage {
  id: string;
  originalUrl: string;
  /** 배경제거가 성공하고 JPEG 검증도 통과했을 때만 있다(PRODUCT 전용). */
  processedUrl?: string;
  selectedVariant: ImageVariant;
  isRepresentative: boolean;
  /** 마켓플레이스 등록 시 대표 이미지 외 "추가 이미지" 갤러리에도 쓸지. 대부분
   * true가 기본값이다 — 사용자가 직접 빼고 싶은 사진(예: 로고만 있는 사이즈표성
   * 이미지)만 끄는 용도다. */
  useInProductGallery: boolean;
  /** 상세페이지 설명 콘텐츠에도 이 이미지를 넣을지. isRepresentative가 아닌
   * 이미지는 기본 true(설명에도 자연스럽게 들어가는 경우가 많음), 대표 이미지는
   * 기본 false(설명에서 또 반복해서 보여줄 필요가 적음)로 시작한다. */
  useInDescription: boolean;
  classification: ImageType;
}

/** 등록 payload/미리보기가 실제로 쓸 이미지 URL을 결정하는 유일한 통로 —
 * selectedVariant가 PROCESSED인데 processedUrl이 없으면(배경제거 실패) 항상
 * originalUrl로 안전하게 폴백한다. */
/**
 * 원본 사이트의 옵션 축 하나(예: Size, Colour, 색상 — 플랫폼/매장마다 이름이
 * 전부 다르다). 이름을 정규화하지 않고 원본 그대로 둔다 — 정규화는 플랫폼
 * 어댑터가 등록 시점에 판단할 문제이지, 크롤링 시점에 CartPilot이 임의로
 * "Colour"를 "Color"로 바꾸는 식으로 정보를 잃으면 안 된다.
 */
export interface CanonicalProductOptionGroup {
  name: string;
  values: string[];
}

/**
 * Sprint A-4(CPO 지시: "옵션 가격이 절대가인지 차액인지 명시하지 않으면
 * 추정하지 않는다") — 원본 사이트가 옵션마다 절대가격을 주는지(schema.org
 * offers.price가 흔히 이 형태), 기본가 대비 차액만 주는지 구분한다.
 * ABSOLUTE/DELTA 둘 다 CartPilot이 실제로 원본에서 읽은 값이고, UNKNOWN은
 * "값은 있지만 어떤 의미인지 원본이 명시하지 않아 CartPilot이 판단하지
 * 않은" 상태다(추정 금지 원칙 — packages/pricing의 computeVariantFinalPriceKrw가
 * UNKNOWN이면 옵션가를 아예 반영하지 않고 기본 상품가로 폴백한다).
 */
export type VariantPriceMode = "ABSOLUTE" | "DELTA" | "UNKNOWN";

/**
 * 옵션 값 조합 하나(예: {Size: "48cm", Colour: "Red"})에 대응하는 실제 판매
 * 단위 — 마켓플레이스에 등록되는 최소 단위(vendorItem/variant)와 1:1로 대응한다.
 * price/stockQuantity가 없으면(옵션마다 가격/재고가 다르지 않은 매장) 어댑터가
 * CanonicalProduct.price/stockQuantity로 폴백한다 — "값이 없다"를 "0이다"로
 * 취급하지 않는다.
 */
/**
 * P0-A.29-E ㉮ — URL 이 지정한 옵션을 실제로 찾아냈는가. 🔴 세 상태를 하나로
 * 뭉개지 않는다 — 셀러가 해야 할 행동이 셋 다 다르다.
 *
 *   RESOLVED   찾았고 살 수 있다    → 그 가격이 이 상품의 가격
 *   SOLD_OUT   찾았지만 품절이다    → 가격은 그대로, 「선택 옵션 품절」
 *   NOT_FOUND  이 상품에 없다       → 🔴 가격을 내놓지 않는다(priceValidity=MISSING)
 */
export interface SelectedVariantOnProduct {
  requestedId: string;
  /** 🔴 STOCK_UNKNOWN(MI-STOCK-CODE-01) — 찾았지만 재고를 확인할 수 없다 · 가격은 그대로 · 품절로 적지 않는다. */
  status: "RESOLVED" | "SOLD_OUT" | "STOCK_UNKNOWN" | "NOT_FOUND";
  optionValues?: Record<string, string>;
}

export interface CanonicalProductVariant {
  id: string;
  /** CanonicalProduct.optionGroups[].name과 일치해야 한다. */
  optionValues: Record<string, string>;
  sku?: string;
  /** 🔵 COUPANG-GTIN-01(CEO 2027-01-02) — 이 조합의 국제 바코드(GTIN-8/12/13/14).
   *  원본 페이지의 schema.org Offer `gtin*` 에서 «읽은» 값만 둔다(지어내지 않는다).
   *  쿠팡은 일부 브랜드(실측: 윌슨)에 MPN/GTIN 속성을 요구한다. */
  gtin?: string;
  /** Layer 1(Source Price) — 원본 통화 그대로. 환율/마진을 여기서 절대
   * 적용하지 않는다(Layer 2는 packages/pricing이 별도로 계산한다). */
  price?: { amount: number; currency: string };
  /** price가 있을 때만 의미가 있다. price는 있는데 priceMode가 없으면(과거
   * 데이터) ABSOLUTE로 취급한다 — 지금까지 이 필드를 채워온 모든 경로
   * (Shopify variants[], ProductGroup/hasVariant)가 실제로 절대가만 줬었다. */
  priceMode?: VariantPriceMode;
  stockQuantity?: number;
  /** 이 조합 전용 이미지(색상별 대표컷 등) — CanonicalProductImage.id를 가리킨다.
   * 원본 사이트가 실제로 옵션-이미지를 연결해뒀을 때만 있다. */
  imageId?: string;
  /** N-3.18(CPO 지시: "옵션별 가격/재고/SKU의 출처(Provenance)를 확인") —
   * sku/price/stockQuantity는 원래 출처 표시가 없었다(값만 있고 어디서 왔는지
   * 구분 불가). 이 필드들은 실제로 AI가 채우는 경로가 없으므로(오직 원본
   * 사이트 추출 또는 사용자가 OptionVariantEditor에서 직접 입력, 둘 중 하나)
   * FieldSource 전체 중 "ORIGINAL"/"USER_EDITED" 둘만 쓴다 — 없는 AI_GENERATED
   * 경로를 있는 것처럼 꾸미지 않는다. undefined면(마이그레이션 이전 데이터)
   * 출처를 모른다는 뜻이라 UI가 배지를 아예 안 그린다(추측 금지). */
  skuSource?: FieldSource;
  priceSource?: FieldSource;
  stockQuantitySource?: FieldSource;
}

export function getSelectedImageUrl(image: CanonicalProductImage): string {
  if (image.selectedVariant === "PROCESSED" && image.processedUrl) {
    return image.processedUrl;
  }
  return image.originalUrl;
}
/**
 * ══ MI-DATA-URI-FIX-01 (CEO 승인 A, 2026-09-30) ═══════════════════════════════
 * **등록 payload 에 실어도 되는 URL 인가.**
 *
 * ── 실측으로 확인된 결함 ────────────────────────────────────────────────────
 * `canonical-product.ts` 가 Supabase 업로드 실패 시 «미리보기용» data: URI 를
 * `originalUrl` 로 폴백한다(그 자체는 미리보기를 살리기 위한 의도된 동작이다).
 * 그런데 등록 payload 도 같은 칸을 읽어서 base64 덩어리가 채널로 나갔다.
 *
 * 실데이터(2026-09-30): data: URI 3건 · 전부 `selectedVariant="ORIGINAL"` ·
 * `processedUrl` 없음 · `useInProductGallery=true` ·
 * 🔴 전부 `isRepresentative=false` — 그래서 «대표 이미지» 만 보던 SmartStore·쿠팡
 * 게이트가 구조적으로 못 잡았다(롯데ON 만 갤러리 전수 검사로 잡았다).
 *
 * ── 🔴 이 함수가 하는 일과 하지 않는 일 ─────────────────────────────────────
 *   한다:    등록 경로가 «보낼 수 있는» URL 인지 판정한다
 *   안 한다: `getSelectedImageUrl` 을 바꾸지 «않는다» — 미리보기가 그것을 쓴다
 *            (`CommerceWorkspace` 의 originImageUrl · page.tsx 의 WorkspaceItem 경로)
 *   안 한다: 저장된 값을 고치지 않는다. `originalUrl` 은 «실제로 얻은 것» 을 그대로 둔다
 *
 * 🔴 http(s) «만» 허용한다(allowlist). data:·blob:·file: 를 하나씩 막는
 * denylist 로 만들면 다음 스킴이 생길 때 또 뚫린다.
 */
export function isRegistrationSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

/**
 * 등록 payload 용 이미지 URL. 보낼 수 없는 형태면 `null` 이다.
 *
 * 🔴 `getSelectedImageUrl` 과 «짝» 이다 — 같은 선택 규칙(PROCESSED 우선)을 쓰고,
 * 마지막에 형태만 한 번 더 본다. 선택 규칙을 두 벌로 만들지 않는다.
 */
export function getRegistrationImageUrl(image: CanonicalProductImage): string | null {
  const url = getSelectedImageUrl(image);
  return isRegistrationSafeImageUrl(url) ? url : null;
}

/**
 * 셀러가 고른 표준카테고리가 **함께 알려준** 값(205 응답 한 건에 같이 실려 온다).
 *
 * ── 왜 번호만으로는 부족한가 ───────────────────────────────────────────────
 * 롯데ON에서 표준카테고리는 분류 하나가 아니라 **요구조건의 출처**다. 번호만
 * 저장하면 탭을 벗어났다 돌아왔을 때 "이 카테고리가 무엇을 요구하는가"를 다시
 * 알 방법이 없다. 특히 안전인증 유형코드(sftyAthnTypCd)는 우리가 정할 수 없는
 * 값이라, 잃어버리면 상품정보에 이미 있는 실제 인증번호를 등록 형식으로 옮겨
 * 적을 방법 자체가 사라진다(87 payload의 sftyAthnLst가 못 만들어진다).
 *
 * 🔴 **카테고리 객체 전체를 넣지 않는다.** 트리 메타(부모/깊이/leaf/use_yn),
 * 추천 후보 목록, 점수, 이유, 신호 근거, 나이제한코드는 여기 없다 — 등록에도
 * 필수조건 판정에도 쓰이지 않고, 스냅샷 jsonb만 키운다. 전시카테고리와
 * 과세구분은 고르는 순간 이미 위 displayCategoryNos / codes.taxTypeCode로
 * 옮겨졌으므로 여기서 한 번 더 들고 있지 않는다.
 *
 * 🔴 CategorySelection이 아니다 — 문자열뿐이라 공통 category/categoryMappings로
 * 섞일 타입조차 없다.
 */
export interface LotteOnSelectedCategoryFacts {
  /** std_cat_nm. 복귀했을 때 셀러가 "무엇을 골랐는지"를 읽을 수 있는 유일한 값. */
  name: string;
  /**
   * ══ 🔴 P5.6 P2(CPO ④, 2026-10-09) — **전체 경로를 «저장» 한다.** ══════════
   *
   * CEO: 「현재 번호만 표시되는 문제 수정 · 대분류 > 중분류 > … 전체 경로 표시」.
   *
   * 경로 자체는 이미 계산되고 있었다 — `LotteOnCategoryCandidate.path`
   * (lotteon-category.ts:254, buildLotteOnCategoryPath 가 리프에서 부모를
   * 거슬러 만든다). 그런데 고른 결과를 저장할 때 `name` 한 줄만 남겨서,
   * 탭을 떠났다 돌아오면 경로가 사라졌다.
   *
   * 🔴 205 응답에는 상위 «이름» 이 없다(상위 id 만 온다). 그래서 경로는 추천
   *    목록이 손에 있을 때만 만들 수 있고, 그 순간에 저장하지 않으면 다시
   *    만들 길이 없다. 여기 담는 이유가 그것이다.
   * 🔴 optional 이다 — 이 칸을 모르던 옛 스냅샷과 「번호를 손으로 친 상품」은
   *    그대로 `name` 으로 읽힌다(화면이 폴백한다).
   * 🔴 추천 점수·선택 로직은 한 줄도 건드리지 않았다(CPO 명시).
   */
  path?: string[];
  /** pd_Itms_cd 후보 — 고시 품목코드(pdItmsCd)를 정하는 근거. */
  noticeItemCodes: string[];
  /** 이 카테고리가 요구하는 안전인증 유형(sftyAthnTypCd). 87 payload에 그대로 들어간다. */
  safetyTypeCodes: string[];
}

/**
 * 롯데ON **커머스 관리정보** — 상품 수준에 저장되는 롯데ON 전용 값.
 *
 * 세 가지가 여기에 **없다**는 것이 이 타입의 존재 이유다: 상품명·가격·옵션·
 * 재고·이미지 같은 공통 상품정보(CanonicalProduct가 이미 갖고 있다), MI(판매
 * 판단), 그리고 스마트스토어·쿠팡의 카테고리(categoryMappings). 여기 있는
 * 값은 전부 "롯데ON에만 있고 롯데ON 판매자센터에서만 발급되는 것"이다.
 *
 * 전부 문자열/문자열배열인 이유: 이 값들의 코드체계를 우리가 만들지 않는다.
 * 셀러가 롯데ON에서 본 코드를 그대로 적고, 우리는 그것을 해석하지 않고 보관해
 * 그대로 등록 payload에 넣는다. 그래서 jsonb 직렬화가 손실 없이 왕복한다.
 */
/**
 * P0-KC-11 — 판매자가 «고른 것» 만 담는다. 세 값을 항상 채우지 않는다.
 * 🔴 따져가 판정하지 않는다 — 고르지 않은 축은 undefined 로 남는다.
 * 판정 규칙과 payload 변환은 `@commerce/listing` 의 kc-declaration.ts 한 곳에만 있다.
 */
export interface SmartStoreKcDeclaration {
  /** 어린이제품 인증 축. */
  child?: "TARGET" | "EXCLUDED";
  /** KC 인증 축. */
  kc?: "TARGET" | "EXCLUDED" | "EXEMPTION";
  /** kc === "EXEMPTION" 일 때만 의미가 있다. */
  exemptionReason?: "OVERSEAS" | "SAFE_CRITERION" | "PARALLEL_IMPORT";
}

/**
 * LOTTEON-FINAL-05 #2(CEO 지시, 2026-09-29) — **롯데ON 에 «신고»하는 안전인증
 * 대상 축.**
 *
 * 🔴 새 KC 상태 모델이 «아니다». 위 `SmartStoreKcDeclaration.child` 와 같은
 * 축을 롯데ON 어휘로 놓은 것이다(COMMERCE_BINDING 군). 같은 사실을 스마트스토어는
 * `childCertifiedProductExclusionYn`, 쿠팡은 고시 텍스트 한 칸, 롯데ON 은
 * `sftyAthnLst` 의 유무로 표현한다 — 표현이 채널마다 다르므로 하나로 묶이지
 * 않고, 묶이는 것은 「판매자가 무엇을 골랐는가」뿐이다.
 *
 * 🔴 **세 번째 상태는 「키가 없다」이다.** 미선택 · 대상 · 대상 아님 중 미선택은
 * `undefined` 로만 표현한다. `"UNSELECTED"` 같은 값을 만들면 「고른 적 없음」과
 * 「미선택이라고 골랐음」이 저장에서 구별되지 않는다 — 그리고 전자를 「대상
 * 아님」으로 읽는 순간, 확인하지 않은 것을 확인했다고 말하는 것이 된다.
 *
 * 🔴 여기서 **판정하지 않는다.** 어떤 상품이 안전인증 대상인지는 법적 판단이고
 * 따져가 내리지 않는다 — 판매자가 고른 것을 롯데ON 필드로 옮겨 적을 뿐이다.
 */
export type LotteOnSafetyTarget = "TARGET" | "EXCLUDED";

export interface LotteOnChannelInfo {
  /** 🔴 롯데ON 탭 전용. 상품 정보 화면은 이 키를 읽지도 보여주지도 않는다. */
  category: {
    /** 표준카테고리번호(scatNo). */
    standardCategoryNo: string;
    /** 전시카테고리번호(dcatLst) — 1개 이상. */
    displayCategoryNos: string[];
    /** 추천에서 고른 카테고리가 함께 알려준 값. 번호를 직접 친 경우에는 없다
     * (없음 = "이 번호가 무엇을 요구하는지 우리가 들은 적 없다"). */
    selected?: LotteOnSelectedCategoryFacts | null;
  };
  /** 상품정보제공고시 — pdItmsCd + pdItmsArtlLst[]의 원문 입력.
   *
   * `articleValues` — LOTTEON-NOTICE-SELLER-CONFIRMATION-01. 셀러가 «항목명으로»
   * 채운 고시 값(키는 항목코드이지만 셀러는 그 키를 보지 않는다).
   * 🔴 optional 이다 — 이 키가 없는 스냅샷이 jsonb 에 이미 있고, 과거 데이터를
   * 고쳐 쓰지 않는다(`customsDutyKrw` 를 남겨 둔 것과 같은 이유). */
  notice: { itemCode: string; articlesText: string; articleValues?: Record<string, string> };
  /** 안전인증 — sftyAthnLst[]의 원문 입력 + impPrxCd. 인증번호는 생성하지 않는다.
   *
   * `safetyTarget` — LOTTEON-FINAL-05 #2. 🔴 **optional 이다, 그리고 그것이
   * 「미선택」의 표현이다.** `notice.articleValues` 를 optional 로 둔 것과 같은
   * 이유로 이 키가 없는 스냅샷이 jsonb 에 이미 있고, 과거 데이터를 고쳐 쓰지
   * 않는다. 키가 없다 = 아직 고른 적 없다 ≠ 대상 아님. */
  certification: { safetyTarget?: LotteOnSafetyTarget; safetyText: string; importProxyCode: string };
  /** 배송 — 전부 롯데ON 판매자센터에 선등록해야 생기는 번호다. */
  delivery: {
    outboundPlaceNo: string;
    returnPlaceNo: string;
    deliveryCostPolicyNo: string;
    deliveryRegionGroupCode: string;
    courierCode: string;
    returnCourierCode: string;
    weekdayCloseTime: string;
  };
  /** 그 밖의 롯데ON 코드 — 원산지·과세·브랜드번호·업체상품번호. */
  codes: { originCode: string; taxTypeCode: string; brandNo: string; externalProductNo: string };
}

/**
 * 플랫폼과 무관한 "기준" 상품 데이터. 스마트스토어/쿠팡/11번가 Preview는 전부
 * 이 하나의 구조에서 PlatformAdapter를 통해 파생된다 — 플랫폼마다 별도로 상품
 * 데이터를 복제하지 않는다(packages/marketplace의 어댑터 설계 원칙).
 *
 * titleKo/descriptionKo/keywords/seoTitle/seoDescription은 title/description과
 * 다른 필드다 — title/description은 "원본 사이트에서 추출한 값"이고, 이 5개는
 * "AI가 만든 한국어 등록용 콘텐츠"다. 둘을 하나로 합쳐 덮어쓰지 않는 이유는
 * Source Data 화면이 계속 원본 그대로를 보여줘야 하기 때문이다(그래야 AI가
 * 뭘 보고 콘텐츠를 만들었는지 사용자가 비교할 수 있다). 크롤러는 이 5개를 절대
 * 채우지 않으므로 항상 빈 값 + ORIGINAL로 시작하고, AI 생성 시 GENERATED로,
 * 사용자가 고치면 EDITED로 바뀐다 — title/description과 같은 규칙이다.
 */
export interface CanonicalProduct {
  sourceUrl: string;
  /** 🔵 DOMESTIC-SOURCE-SHIPPING-01 — 원본이 국내 쇼핑몰이면 "KR"(크롤러 판정). 없으면 모른다(해외로 단정하지 않는다). */
  sourceMarketCountry?: "KR";
  title: ProvenanceField<string>;
  brand: ProvenanceField<string>;
  /** P1-1(Brand Resolver) — brand.value가 이미 마케팅 문구를 제거한 정제값일 때,
   * 원본 문자열과 어떤 규칙이 적용됐는지, 정제 신뢰도를 같이 보관한다(Explainable
   * Resolver — CPO 요구사항). 등록 시점(register/route.ts)에 "Raw → Rule Applied →
   * Cleaned → Brand Search API → Confidence"를 전부 로그로 남기려면 이 시점엔 이미
   * 정제 전 원본이 사라져 있어서(brand.value에는 정제값만 남음) 필요하다. 정제로
   * 값이 바뀌지 않았으면 없다(원본=정제값이라 보여줄 이유가 없다). optional로 둬서
   * 이 필드를 모르는 기존 CanonicalProduct 생성 코드(테스트 스크립트 등)를 깨지
   * 않는다. */
  brandResolution?: { raw: string; ruleApplied: string[]; confidence: "HIGH" | "LOW" };
  price: ProvenanceField<{ amount: number; currency: string }>;
  /** N-4.18-Q2 P0-1(대표님 지시, 2026-08-26: "정상가와 할인가를 분리한다") —
   * price(현재 실제 구매 가능한 가격)와 별개로, 원본 사이트가 할인 전 정가를
   * 명시적으로 제공할 때만 채운다(현재는 Shopify compare_at_price만 실측
   * 확인됨 — 다른 소스는 항상 undefined). price보다 크지 않으면(진짜 할인이
   * 아니면) 채우지 않는다 — "정상가와 현재 판매가가 같으면 중복 표시 안
   * 함" 원칙. 가격비교/등록 계산은 여전히 price(현재가)만 기준으로 한다 —
   * 이 필드를 비교 로직에 끌어쓰지 않는다. */
  regularPrice?: { amount: number; currency: string } | null;
  /** N-3.54(CPO 지시: "원본 가격을 못 읽었으면 가격을 계산하지 말고, 계산했으면
   * 그 가격의 근거가 무엇인지 보여줘야 한다") — price.value가 {amount:0,
   * currency:""}처럼 보여도 그게 "정말 0원짜리 상품"인지 "원본 가격을 못
   * 읽었다"인지 이 필드 없이는 구분할 방법이 없었다(canonical-product.ts가
   * 그냥 조용히 0/빈문자열로 기본값을 채워왔다 — 이게 근본 버그였다).
   * MISSING(원본에서 가격 필드 자체를 못 찾음) / INVALID(원문은 찾았지만
   * 숫자로 해석 불가하거나 0 이하) / VALID(정상) / UNRESOLVED(파싱은 됐지만
   * 환율을 못 구해 KRW 환산 불가 — 크롤링 시점엔 절대 세팅되지 않고
   * PriceEditor가 환율 조회 후에만 계산한다) 4단계. 등록 게이트가 VALID가
   * 아니면 등록을 막는다 — "판매가가 0보다 크다"는 기존 체크만으로는 원본을
   * 못 읽어 로직상 우연히 0보다 큰 값이 계산된 경우(배송비만으로 계산된
   * 권장가 등)를 잡지 못했다. */
  priceValidity: "VALID" | "MISSING" | "INVALID" | "UNRESOLVED";
  /** priceValidity가 INVALID일 때만(원본 텍스트는 찾았지만 파싱 실패) 채운다 —
   * 값을 지어내지 않고 원문 그대로 보여주기 위함. */
  priceRawText?: string;
  /** 사용자가 직접 입력한 "실제 판매가"(KRW) — price(원본 통화 원가)를 덮어쓰지
   * 않는다. 있으면 어댑터가 환율 변환값 대신 이 값을 쓴다. 없으면(아직 입력 전)
   * 환율 추정값을 그대로 쓴다 — packages/pricing의 convertToKrw() 참고. */
  priceOverrideKrw?: ProvenanceField<number>;
  /** P0-1(가격 계산 투명화) — 판매가격이 어떻게 나왔는지(배송비/수수료율/
   * 마진율 입력값) 보관한다. priceOverrideKrw만으로는 "왜 이 금액인지"가 안
   * 남아서 등록 이력에서 재구성할 수 없었다 — 이 필드가 그 계산 근거다.
   * priceOverrideKrw 없이(자동 환율값 그대로 등록) 이 필드만 있을 수도 있다. */
  /**
   * P0-C STEP 3(CEO 승인, 2026-09-20) — 🔴 `shippingKrw` 가 **null 일 수 있다.**
   *
   * null 은 「해외물류비를 모른다」이고, **0 과 다른 사실이다.** 0 은 「무료라고
   * 확인했다」는 판매자의 주장이다. 예전에는 입력칸이 `Number("") === 0` 이라
   * 그 둘을 구분할 방법이 없었고, 비운 값이 0 으로 저장돼 「확인된 무료배송」이
   * 됐다(실측 14건).
   *
   * 🔴 기존에 저장된 0 은 그대로 둔다(CEO 지시). DB 만 보고는 그 0 이 무료배송인지
   *    입력을 비운 결과인지 확정할 수 없다 — 새 입력부터 의미가 갈린다.
   */
  priceBreakdown?: { shippingKrw: number | null; feePercent: number; marginPercent: number };
  /** PHASE 3.2(CPO 확정, 2026-09-11) — "이 채널에 얼마로 등록할 것인가"의 답.
   *
   * priceOverrideKrw("이 상품의 최종 판매가격")와 역할이 다르다. 상품정보에서
   * 정한 가격이 모든 채널의 기본값이고, 셀러가 특정 채널만 다르게 등록하고
   * 싶을 때(스마트스토어 ₩139,000 · 쿠팡 ₩145,000) 그 채널 키에만 값이 생긴다.
   * 그래서 여기에 값을 넣어도 priceOverrideKrw는 절대 바뀌지 않는다 — 상품정보로
   * 돌아가면 여전히 원래의 최종 판매가격이 보여야 한다(이 분리가 깨지면 채널
   * 하나를 고칠 때마다 상품의 기준가가 조용히 이동한다).
   *
   * 해석 순서는 resolveChannelListingPrice()(@commerce/marketplace) 한 곳에만
   * 있다: 채널 최종가 > priceOverrideKrw > 권장 판매가격. "전역 override"라는
   * 개념은 없다 — 채널 값은 그 채널 하나에만 적용된다.
   *
   * Partial인 이유: 값이 있는 채널만 키가 존재한다. 키가 없다 = 이 채널은
   * 상품정보 가격을 그대로 쓴다(0으로 채워 "0원 등록"처럼 보이게 하지 않는다).
   * product_snapshots.workspace jsonb 안에 그대로 들어가므로 DB 마이그레이션이
   * 필요 없다 — 대신 이 필드를 모르는 과거 스냅샷을 위해
   * backfillCanonicalProduct()가 빈 객체로 초기화한다. */
  channelPriceOverrides?: Partial<Record<PlatformId, ProvenanceField<number>>>;
  /**
   * ══ NAVER-CHANNEL-NOTICE-OVERRIDES-03 (CPO 확정 「㉡」, 2026-09-30) ═════════
   * **채널 고시 칸에 셀러가 «직접» 정한 것.**
   *
   * ── 왜 생겼나 ────────────────────────────────────────────────────────────
   * `naver/build-payload.ts` 가 `packDateText`(제조연월)·`releaseDateText`
   * (동일모델 출시연월)에 **「상품 상세페이지 참조」를 무조건 박고 있었다.**
   * 다른 고시 칸(material·color…)은 `resolveNoticeFieldValue` 를 거쳐 셀러가
   * 고른 `source` 를 보는데, 이 둘만 조건 없이 우리가 주장했다 — 상세페이지에
   * 그 연월이 없으면 채널에 «없는 사실» 을 보내는 것이다.
   *
   * 🔴 그런데 값을 그냥 비울 수 없다. 실측 기록이 있다
   * (`apps/admin/fixtures/smartstore/golden-success-01.json` attempt 6):
   *   「productInfoProvidedNotice.wear.packDate 가 NotEmpty 로 거부」
   * 그래서 이 구조가 바꾸는 것은 **payload 가 아니라 «누가 정했는지»** 다.
   *
   * ── 🔴 왜 `naverChannelInfo` 가 «아닌가» ────────────────────────────────
   * `master-product.ts` 가 이미 경고해 두었다 — 「두면 신규 커머스마다
   * `xxxChannelInfo` 가 하나씩 더 붙는다」, 그리고 `lotteOnChannelInfo` 는
   * 정리 대상으로 ❌ 표시돼 있다. 반면 `channelPriceOverrides` 의 채널 키
   * 모양은 ✅ 다. 그래서 그 ✅ 를 따른다 — 커머스가 20~30개로 늘어도
   * 필드는 «하나» 다(CPO 확정).
   *
   * 🔴 채널 «키» 를 공유하는 것이 「고시 의미를 통합하는 것」은 아니다(CPO 명시).
   * 어떤 칸이 있는지는 채널마다 다르고, 이 구조는 그 칸들을 담는 자리일 뿐이다.
   *
   * 🔴 `lotteOnChannelInfo` 를 이관하지 않는다 — Phase B 검토 사안이다.
   *
   * Partial 인 이유는 `channelPriceOverrides` 와 같다: 셀러가 손댄 채널만 키가
   * 있다. 키가 없다 = 그 채널은 기존 동작 그대로다.
   */
  channelNoticeOverrides?: Partial<Record<PlatformId, ChannelNoticeOverride>>;
  /** 3층 구조 재정렬(CEO 지시, 2026-09-14) — 롯데ON **커머스 관리정보**.
   *
   * 왜 여기인가: 이 값들은 그때까지 LotteOnRegistrationPanel의 컴포넌트 로컬
   * useState에만 있었다. 탭을 벗어나면 컴포넌트가 언마운트되면서 고시·인증·
   * 배송번호가 전부 사라졌고, 그래서 "상품정보에 롯데온 내용은 하나도 없다"가
   * 사실이었다. 상품 수준으로 올리면 스마트스토어·쿠팡의 channelPriceOverrides
   * 와 정확히 같은 층에 서고, page.tsx가 이미 product 전체를
   * product_snapshots.workspace jsonb로 저장하므로 **새 저장 경로도 DB
   * 마이그레이션도 필요 없다**(channelPriceOverrides가 그 선례다).
   *
   * 왜 PlatformId가 아닌가: 롯데ON은 PlatformId가 아니다(CPO 확정). PlatformId를
   * 넓히면 PLATFORM_ADAPTERS를 인덱싱하는 모든 자리가 롯데ON을 어댑터로 요구하게
   * 된다 — 그래서 채널 전용 키 하나로 따로 둔다.
   *
   * 🔴 `category`의 취급: 값 자체는 여기 보관되지만(보관하지 않으면 탭을 벗어날
   * 때 사라지는 그 버그가 그대로 남는다) **상품 정보 화면은 이 키를 읽지도
   * 보여주지도 않는다** — 카테고리는 롯데ON 탭에서만 관리한다(CEO 지시).
   * 공통 카테고리(categoryMappings)로 흘러갈 경로도 없다: 여기는 문자열
   * 번호일 뿐이고 CategorySelection이 아니다.
   *
   * 키가 없다 = 이 상품에 롯데ON 관리정보를 아직 입력하지 않았다. 빈 객체로
   * 초기화하지 않는 이유도 같다 — "입력한 적 없음"과 "전부 빈 값으로 입력함"은
   * 화면에서 다른 문장이다. */
  lotteOnChannelInfo?: LotteOnChannelInfo;
  /**
   * P0-KC-11(CPO 확정, 2026-09-24) — **스마트스토어에 «신고»하는 인증 대상 축.**
   *
   * 스마트스토어 화면에는 「어린이제품 인증대상 / 대상 아님」과 「KC인증
   * 있음 / 없음(+사유)」이 별도 축으로 있는데 따져에는 그 축이 없었다.
   * 그래서 실제 인증서가 없는 판매자는 빠져나갈 길이 없었고 — 아무 값이나
   * 넣었다(「12313ㄹㅇ」이 실제 어린이제품에 붙은 뿌리).
   *
   * 🔴 Master 가 아니라 **COMMERCE_BINDING** 이다. enum 어휘가 네이버 전용이고
   * (TRUE/FALSE/KC_EXEMPTION_OBJECT), 「대상 아님」은 상품의 «사실» 이 아니라
   * 이 채널에 «어떻게 신고하는가» 이기 때문이다. 쿠팡은 고시 텍스트 한 칸,
   * 롯데ON 은 sftyAthnLst 로 표현이 전부 다르다.
   *
   * 🔴 `lotteOnChannelInfo` 와 같은 규칙: **키가 없다 = 아직 고른 적이 없다.**
   * 빈 객체로 초기화하지 않는다 — 「고른 적 없음」과 「전부 비워서 골랐음」은
   * 다른 문장이고, 전자를 「대상 아님」으로 읽으면 확인하지 않은 것을
   * 확인했다고 말하는 것이 된다.
   *
   * ProvenanceField 로 감싸지 «않는다». 크롤러가 채우는 값이 아니라 판매자만
   * 고를 수 있는 선언이라, source/confidence 가 의미를 갖지 않는다.
   */
  smartStoreKcDeclaration?: SmartStoreKcDeclaration;
  /** P-3-2(대표님 지시, 2026-08-28)에서 상품별 입력으로 추가됐던 관세/부가세.
   *
   * MI-COST-POLICY-1(대표님 결정, 2026-09-12) — **읽는 코드가 한 곳도 없다.**
   * "관세·부가세는 구매자 부담이며 판매자 가격/수익성 계산에 포함하지 않는다"는
   * 결정으로 착지원가/예상이익/마진/verdict 어디에서도 쓰이지 않고, 입력 UI도
   * 사라졌다. 그런데도 타입에서 지우지 않는 이유는 이미 저장된
   * product_snapshots.workspace jsonb에 이 키가 들어 있는 스냅샷이 있기
   * 때문이다 — 타입을 지우면 그 값을 지우거나 마이그레이션해야 하고, 그건
   * 과거 데이터를 고쳐 쓰는 일이다. 읽지 않은 채 그대로 두는 것이 맞다. */
  customsDutyKrw?: ProvenanceField<number>;
  customsVatKrw?: ProvenanceField<number>;
  /** P0(Category Meta -> 동적 입력폼) — 카테고리 확정 후 사용자가 화면에서
   * 직접 채운 쿠팡 구매옵션(attribute)/고시정보(notice) 값. 키는
   * attributeTypeName 또는 noticeCategoryDetailName 원문 그대로(쿠팡 카테고리
   * 메타 API가 주는 이름과 정확히 일치해야 build-payload.ts의 매칭이 된다). */
  categoryFieldOverrides?: Record<string, string>;
  /** Sprint A-2(Category Resolver 보강) — 원본 사이트의 JSON-LD BreadcrumbList
   * (예: ["Home", "Kids", "Shoes", "Sneakers"]). title/description에 나이·성별
   * 신호가 전혀 없는 상품(같은 브랜드가 성인/키즈 라인을 이름만으로 구분 못
   * 하는 경우 — 예: Veja 스니커즈)도 사이트 자신의 분류는 갖고 있을 때가 많아,
   * detectKidsSignal()의 추가 신호로 쓴다. 크롤러가 못 찾으면 없다(지어내지
   * 않는다). */
  breadcrumbPath?: string[];
  /**
   * 🔵 CORE SPRINT 3 STEP 4-D — 수집 시점 **원상품 페이지 증거**(공통 추출기 `extractPageEvidence` 산출).
   * 🔴 판정 입력이 아니다(보존 · 속성 상태 계산용). 없으면 「기록 없음」(과거 스냅샷 backfill 0).
   */
  pageEvidence?: PageEvidenceSnapshot;
  /**
   * 🔵 ORIGIN-MODEL-CODE-01 — 브랜드 공식몰의 사이즈별 SKU 공통부에서 읽은 제조사 품번.
   * 🔴 공식몰이 아니거나 공통부가 불명확하면 칸 자체가 없다(품번 미확인).
   * 🔴 원상품 품번 결정 순서의 «마지막» 이다 — 설명·제목·URL 에서 읽은 값을 덮지 않는다.
   */
  officialVariantModelCode?: { value: string; basis: "COMMON_SKU_PREFIX"; variantCount: number };
  /** Sprint A-2.5(Category Resolver 2.0) — schema.org Product.category(있으면).
   * breadcrumbPath와 같은 급의 "사이트 자체 분류" 신호. */
  jsonLdCategory?: string;
  /** Sprint A-2.5(Category Resolver 2.0) — Shopify 상품 전용(fast-path라
   * breadcrumbPath/jsonLdCategory를 못 채우는 경우가 많다). 실측(bobochoses.com):
   * vendor 필드에 시즌코드("SS26")가 들어와 브랜드 신호를 못 쓸 때도 tags에
   * "children","Kid" 같은 나이 신호가 남아 있었다 — Shopify가 아니면 undefined. */
  shopifyTags?: string;
  shopifyProductType?: string;
  /** Sprint A-2.5(Category Resolver 2.0) — CPO 요구사항: "등록마다 Resolver
   * Accuracy KPI를 저장한다." 사용자가 카테고리를 선택하는 시점에(CommerceWorkspace의
   * selectCategory) predict API 결과/선택한 후보/수동 override 여부를 기록해두고,
   * 실제 등록 시점(register/route.ts)에 finalRegistered를 채워 registration_attempts에
   * 함께 저장한다. */
  categoryResolverKpi?: {
    predictResult?: { code: number; name: string } | null;
    /** P-13C-2 STEP1(2026-08-31) — hierarchy는 selectCategory() 시점에 candidate에
     * 이미 있는 값을 그대로 옮겨 담는 것뿐이다(재계산/재조회 없음). 플랫폼
     * 종속 원본 경로 보존 목적이라 Canonical Category가 아니다 — 다른
     * 플랫폼과의 crosswalk에 쓰면 안 된다. */
    selectedResult?: { code: number; name: string; hierarchy?: CommerceCategoryPathResult } | null;
    manualOverride: boolean;
    evidence: string[];
    /** Sprint A-5(Category Resolver 3.0) — predict 결과가 AUTO_SELECT(유사도
     * 95%+)/RECOMMEND(정상이지만 자동선택 기준 미달)/REJECT(명백히 다른
     * 도메인이라 후보로 채택 안 함) 중 무엇이었는지. 대시보드 KPI(Reject
     * Rate/Resolver Accuracy)가 이 값을 집계한다. */
    resolverDecision?: "AUTO_SELECT" | "RECOMMEND" | "REJECT" | null;
    /** predictResult가 채택됐을 때 scoreCategoryCandidate가 매긴 0~100 유사도. */
    similarityScore?: number | null;
  };
  /** P-13C-2 STEP3-B(2026-08-31) — 신규 상품 진입 시 시스템이 미리 확보해둔
   * 쿠팡 카테고리 추천 결과의 임시 보존 캐시. categoryResolverKpi(사용자가 실제
   * 확정한 기록)와 절대 혼합하지 않는다 — 이 필드는 "추천을 미리 조회해둠"이지
   * "사용자가 확정함"이 아니다. 이 값만으로 등록/Category Market 등 어떤 신뢰
   * 판단도 내리지 않는다. status(실행 상태)와 resolverDecision(Resolver 판단)은
   * 서로 다른 축이다 — REJECT(정상 응답, 후보 없음)와 FAILED(API 자체 실패)를
   * 절대 혼동하지 않는다. */
  /** 🔵 COUPANG-BRAND-PICK-01(CEO 2027-01-01) — 셀러가 고른 «쿠팡 브랜드 목록» 의 브랜드.
   * 쿠팡은 브랜드 글자만으로 등록을 받지 않고 brandId 를 요구한다. 영어 이름으로 못 찾는
   * 브랜드(예: Sergio Tacchini → 쿠팡 목록엔 한글 「세르지오타키니」만 있다)는 셀러가 후보에서
   * 고른다. 🔴 이름을 짐작해 자동으로 맞추지 않는다 — 엉뚱한 브랜드로 등록되면 상표 문제다. */
  coupangBrandPick?: { brandId: string; brandName: string };
  categoryRecommendationCache?: {
    /** normalizeUrl+stripShopifyLocalePrefix(@commerce/crawler)로 정규화한
     * sourceUrl. 현재 product.sourceUrl에서 같은 방식으로 계산한 값과
     * 다르면(재크롤링/다른 상품 전환) 이 캐시 전체를 무효로 취급한다. */
    sourceUrlKey: string;
    /** 🔵 CATEGORY-QUALITY-02 — 이 추천을 만든 규칙 버전(@commerce/category `CATEGORY_RULES_VERSION`).
     *  다르면(이전 규칙으로 만든 추천) 재사용하지 않고 새 규칙으로 다시 추천한다. 없으면 이전 규칙이다. */
    rulesVersion?: string;
    /** PENDING은 단순 표시용이 아니라 동시 호출 방지 잠금 역할도 한다 —
     * READY/PENDING이 확인되면 자동 Resolver 재호출을 하지 않는다. */
    status: "PENDING" | "READY" | "FAILED";
    /** status===READY일 때만. CommerceWorkspace가 CategoryCandidate[]로 그대로
     * hydrate할 수 있는 최소 필드만 저장한다 — API 원본 응답 전체는 저장하지
     * 않는다. */
    candidates?: {
      categoryCode: number;
      categoryName: string;
      path?: string[];
      hierarchy?: CommerceCategoryPathResult;
      score: number;
      metaVerified?: boolean;
    }[];
    resolverDecision?: "AUTO_SELECT" | "RECOMMEND" | "REJECT" | null;
    similarityScore?: number | null;
    evidence?: string[];
    /** status===FAILED일 때만 — 사용자에게 보여줄 사유(스택트레이스 아님). */
    failureReason?: string;
    resolvedAt?: string;
  };
  sku: ProvenanceField<string>;
  description: ProvenanceField<string>;
  material: ProvenanceField<string>;
  /** P0 Epic 1(Resolver 확장) — 옵션(Color 그룹)과 별개로, 상품 설명에 "Colour -
   * Green" 처럼 단일 대표 색상이 문장으로 적혀 있을 때만 채운다. 옵션에 색상
   * 그룹이 있으면 그쪽이 우선(더 정확함) — 이 필드는 옵션이 없는 단일 색상
   * 상품, 또는 고시정보처럼 "대표 색상 하나만" 필요한 곳에 쓴다. */
  color: ProvenanceField<string>;
  /** "2-3 years", "6-12 months" 같은 권장 사용연령 — 원문에 실제로 적혀 있을
   * 때만 채운다(REQUIRED 기본값 그대로 두는 게 기본, 지어내지 않는다). */
  recommendedAge: ProvenanceField<string>;
  /** "Imported by X"/"Manufactured by X" — 브랜드와 다른 개념(브랜드는 판매
   * 브랜드명, 제조자는 실제 제조/수입 주체)이라 별도 필드로 둔다. */
  manufacturer: ProvenanceField<string>;
  /**
   * REWORK-13A(CEO 지시, 2026-09-15) — **이 제조사를 어디서 읽었는가.**
   *
   * 제조사 자동 추정 5단계(packages/listing/src/common/manufacturer.ts)에서
   * ①「원본 URL 의 명시적 제조사」와 ②「원본 상품정보에서 문구로 확인」은
   * 신뢰도가 다른데, 둘 다 이 `manufacturer` 한 칸에 들어온다. 어느 쪽인지는
   * 채워 넣은 곳(canonical-product.ts)만 알고 있으므로 그때 한 번 적어 둔다 —
   * resolver도 화면도 여기서 다시 추론하지 않는다.
   *
   * 값이 없거나(제조사를 못 찾음) 셀러가 직접 입력한 값이면 undefined다
   * (직접 입력은 `manufacturer.source === "USER_EDITED"`가 이미 말한다).
   */
  manufacturerOrigin?: "SOURCE_URL" | "PRODUCT_INFO";
  /** "Machine wash cold", "Dry clean only" 같은 표준 케어 라벨 — 쿠팡
   * 고시정보의 "세탁방법"/"취급방법 및 취급시 주의사항"에 그대로 쓴다. */
  careInstructions: ProvenanceField<string>;
  /** @deprecated optionGroups[].name으로 대체됐다 — 이름만 필요한 기존 코드
   * (예: 검색태그)는 계속 이 필드를 쓸 수 있게 남겨뒀지만, 새 코드는
   * optionGroups/variants를 써야 한다. crawler가 optionGroups를 채우면 이 값은
   * optionGroups.map(g => g.name)과 항상 같다. */
  options: ProvenanceField<string[]>;
  /** 옵션 축 정의(Size/Colour 등 이름 + 선택 가능한 값 목록) — 플랫폼 어댑터가
   * 등록 화면의 "구매옵션"을 구성하는 데 쓴다. 옵션이 없는 상품은 빈 배열. */
  optionGroups: CanonicalProductOptionGroup[];
  /** optionGroups의 실제 조합별 판매 단위(SKU/가격/재고/이미지). 옵션이 없는
   * 상품은 빈 배열 — "옵션 없음"과 "옵션은 있는데 조합 정보를 못 가져옴"을
   * 구분하기 위해 optionGroups가 비어있지 않은데 variants가 비어있는 상태도
   * 유효하다(어댑터가 이 경우 "옵션 미확정"으로 표시해야 한다). */
  variants: CanonicalProductVariant[];
  /**
   * P0-A.29-E ㉮(CEO 지시, 2026-09-20) — **원본 URL 이 가리킨 옵션.**
   *
   * `https://…/products/lulu-t-bar-shoes?variant=40096037535807` 처럼 URL 이
   * 특정 옵션을 지정했을 때만 채워진다. 지정이 없으면 undefined 이고, 그때의
   * 가격 결정은 예전 그대로다(구매 가능한 첫 variant).
   *
   * 🔴 이 값이 있으면 위 `price` 는 «그 옵션의» 가격이다. 실측(junioredition,
   *    신발 카테고리 45%)에서 한 상품이 사이즈마다 £115/£119/£123 로 달랐다 —
   *    어느 옵션의 가격인지 말하지 못하는 숫자는 조달 판단에 쓸 수 없다.
   */
  selectedVariant?: SelectedVariantOnProduct;
  images: CanonicalProductImage[];
  titleKo: ProvenanceField<string>;
  descriptionKo: ProvenanceField<string>;
  /**
   * ══ 🔴 P5.6 P0-1(CPO, 2026-10-09) — **판매자가 정한 기본 재고.** ══════════
   *
   * 원본이 옵션별 재고를 주지 않을 때(Smallable 실측) 판매자가 한 번 적는 수.
   *
   * 🔴 `stockQuantity` 와 «다른 칸» 이다. 그쪽은 「원본에서 읽은 상품 재고」이고
   *    파이프라인이 모를 때 999 를 넣는 자리다. 둘을 한 칸에 담으면 「판매자가
   *    정한 10」과 「파이프라인이 모른다는 999」가 구별되지 않는다.
   * 🔴 optional 이다 — 이 칸을 모르던 옛 스냅샷은 그대로 「없음」이다.
   * 🔴 추정값이 아니다. 화면에서 판매자가 직접 적은 값만 들어온다.
   */
  sellerDefaultStock?: number;
  keywords: ProvenanceField<string[]>;
  seoTitle: ProvenanceField<string>;
  seoDescription: ProvenanceField<string>;
  /** 등록 실행 직전에야 문제가 드러나는 필드들 — 원산지/반품정보는 원본 사이트에
   * 거의 없고(REQUIRED로 시작), 배송비/재고는 합리적인 기본값으로 시작하되
   * 사용자가 확인 전까진 DEFAULT로 표시한다. */
  countryOfOrigin: ProvenanceField<string>;
  returnPolicy: ProvenanceField<string>;
  shippingFee: ProvenanceField<number>;
  stockQuantity: ProvenanceField<number>;
  /** 대부분의 카테고리는 필요 없다 — 있으면 참고 정보로만 쓰고 등록을 막지 않는다. */
  certification: ProvenanceField<string>;
  /** N-3.29(CPO 지시) — "수입사명". 원산지가 수입산으로 확정됐을 때만 스펙상
   * 필수(originAreaInfo.importer). manufacturer(제조자)/브랜드/원산지 어떤
   * 필드와도 개념이 다르고 원본 사이트에 나오는 정보가 아니라, 항상 사용자가
   * Editor에서 직접 입력해야 한다 — 다른 필드에서 자동 추론하지 않는다(CPO
   * 지시: "임의 필드 재활용 금지"). */
  importer: ProvenanceField<string>;
  /** N-3.29(CPO 지시) — 어린이제품(CHILD_CERTIFICATION) 인증 카테고리에서만
   * 의미가 있다. CartPilot은 실제 인증 취득 여부를 알 수 없어 항상 사용자가
   * 직접 입력해야 하고(임의 값/면제 추정 금지), 값이 없으면 null이다. */
  childCertification: ProvenanceField<CanonicalProductCertification | null>;
  /** N-3.44 — Naver KIDS 고시정보(공식 스펙, docs/naver-provided-notice-types-raw.json
   * 확인) 필수 필드 중 N-3.43까지 CartPilot에 입력 경로가 없던 4개. 상품
   * 원문에 실제로 있으면 추출하고, 없으면 등록 화면에서 사용자가 직접 입력한다
   * (임의 값 금지 — 다른 필드에서 추론하지 않는다). Coupang 등 KIDS 고시정보가
   * 없는 커머스에서는 그냥 빈 값으로 둔다(등록을 막지 않음). */
  /** 품명(Naver: itemName) — brand/title과 다른 개념. 상품 자체의 품목명. */
  itemName: ProvenanceField<string>;
  /** 모델명(Naver: modelName). */
  modelName: ProvenanceField<string>;
  /** 중량(Naver: weight) — 섬유제품은 치수 정보로 대체 가능(스펙 명시)이라
   * size로 채워져 있으면 이 필드가 비어 있어도 등록 자체는 막지 않는다. */
  weight: ProvenanceField<string>;
  /** KC 인증정보 설명 텍스트(Naver: certificationType, 예: "공급자적합성확인
   * 대상"). childCertification(실제 인증서 번호/업체명/취득일자)과는 다른
   * 필드다 — 스펙상 별도로 존재한다. */
  certificationType: ProvenanceField<string>;
}

function emptyField<T>(value: T): ProvenanceField<T> {
  return { value, source: "REQUIRED", confidence: 0 };
}

/**
 * N-3.52 QA에서 발견 — 신규 필드가 추가되기 전에 저장된 스냅샷(product_snapshots의
 * workspace.canonicalProduct JSON)을 복원하면 그 필드가 실제로 undefined라
 * PlatformPreview의 ReferenceEligibleFieldRow 등이 field.source를 읽다가
 * 그대로 크래시했다(예: itemName/modelName/weight는 N-3.44, importer는
 * N-3.29, certificationType은 N-3.48에 추가돼 그 이전 스냅샷엔 아예 키가 없다).
 * 스냅샷을 화면에 다시 로드하는 지점(apps/admin/src/app/pipeline/page.tsx)에서
 * 이 함수를 거치면, 스키마가 앞으로 또 늘어도 과거 스냅샷이 안전하게 열린다 —
 * 값을 지어내지 않고 REQUIRED(또는 빈 배열)로만 채운다.
 */
/** N-3.54 — priceValidity가 없던 과거 스냅샷(이 필드 도입 이전 저장분)은 이미
 * 저장된 price.value(amount/currency)로부터 같은 규칙(resolveSourcePrice와
 * 동일 판정: 통화 없으면 MISSING, 금액 0 이하면 INVALID, 그 외 VALID)을
 * 역산해 채운다 — 새 값을 지어내는 게 아니라 이미 있던 값을 그대로 재해석할
 * 뿐이다. */
function inferLegacyPriceValidity(price: { amount: number; currency: string }): "VALID" | "MISSING" | "INVALID" {
  if (!price.currency) return "MISSING";
  if (!Number.isFinite(price.amount) || price.amount <= 0) return "INVALID";
  return "VALID";
}

/**
 * 🔴 VALID-ZERO-PRICE-01(CPO 승인 2026-12-21) — **「원본 가격을 쓸 수 있는가」의 단일 술어.**
 *
 * `priceValidity === "VALID"` 문자열 하나만으로는 판정하지 않는다. 운영에서
 * `VALID` 인데 `price = {amount: 0, currency: ""}` 인 스냅샷이 실재했고(7건),
 * 현재 코드에서도 국내몰 4곳이 같은 모양을 다시 만들었다 — 추출기가 원화 가격을
 * 버리면서 표시는 남겼기 때문이다. 표시와 값이 어긋날 수 있으므로 «값» 까지 본다:
 * 금액이 유한한 양수이고 통화가 비어 있지 않을 때만 쓸 수 있다.
 */
export function isOriginalPriceUsable(
  product: Pick<CanonicalProduct, "priceValidity"> & {
    price?: { value?: { amount: number; currency: string } | null } | null;
  },
): boolean {
  if (product.priceValidity !== "VALID") return false;
  const value = product.price?.value;
  if (!value) return false;
  return Number.isFinite(value.amount) && value.amount > 0 && typeof value.currency === "string" && value.currency.trim() !== "";
}

export function backfillCanonicalProduct(raw: CanonicalProduct): CanonicalProduct {
  return {
    ...raw,
    priceValidity: raw.priceValidity ?? inferLegacyPriceValidity(raw.price.value),
    // PHASE 3.2 — 이 필드 도입 이전 스냅샷에는 키 자체가 없다. 빈 객체로
    // 초기화하지 않으면 "채널 최종가가 없다"와 "이 스냅샷은 채널 최종가라는
    // 개념을 모른다"가 코드에서 구분되지 않아, 나중에 값을 넣는 쪽이 undefined를
    // 매번 방어해야 한다. 값을 지어내는 게 아니다 — 빈 객체 = override 없음이다.
    channelPriceOverrides: raw.channelPriceOverrides ?? {},
    /* NAVER-CHANNEL-NOTICE-OVERRIDES-03 — 위와 «같은 이유» 로 빈 객체로 둔다:
       「셀러가 손댄 채널이 없다」와 「이 스냅샷은 이 개념을 모른다」를 구분하지
       않으면 읽는 쪽이 매번 undefined 를 방어해야 한다. 🔴 값을 지어내는 것이
       아니다 — 빈 객체 = override 없음이고, 그때 payload 는 기존과 «동일» 하다. */
    channelNoticeOverrides: raw.channelNoticeOverrides ?? {},
    careInstructions: raw.careInstructions ?? emptyField(""),
    options: raw.options ?? emptyField([]),
    optionGroups: raw.optionGroups ?? [],
    variants: raw.variants ?? [],
    images: raw.images ?? [],
    titleKo: raw.titleKo ?? emptyField(""),
    descriptionKo: raw.descriptionKo ?? emptyField(""),
    keywords: raw.keywords ?? emptyField([]),
    seoTitle: raw.seoTitle ?? emptyField(""),
    seoDescription: raw.seoDescription ?? emptyField(""),
    countryOfOrigin: raw.countryOfOrigin ?? emptyField(""),
    returnPolicy: raw.returnPolicy ?? emptyField(""),
    shippingFee: raw.shippingFee ?? emptyField(0),
    stockQuantity: raw.stockQuantity ?? emptyField(0),
    certification: raw.certification ?? emptyField(""),
    importer: raw.importer ?? emptyField(""),
    childCertification: raw.childCertification ?? emptyField(null),
    itemName: raw.itemName ?? emptyField(""),
    modelName: raw.modelName ?? emptyField(""),
    weight: raw.weight ?? emptyField(""),
    certificationType: raw.certificationType ?? emptyField(""),
  };
}

/** N-3.29 — Naver productCertificationInfos(공식 OpenAPI 확인됨,
 * packages/listing/src/naver/types.ts의 NaverProductCertificationInfo 참고)
 * 중 CartPilot이 실제로 입력받을 수 있는 최소 하위 집합. certificationInfoId
 * (카테고리별 인증 유형 카탈로그 id)는 카테고리 API가 결정하는 값이라 여기 넣지
 * 않는다 — 이건 상품이 아니라 카테고리에 속한 값이다. */
export interface CanonicalProductCertification {
  certificationNumber: string;
  companyName: string;
  certificationDate: string;
  /** N-3.67(2026-08-20, 정적 스키마 재추적으로 확인) — Naver 공식 스펙의
   * ExternalApiProductCertificationInfoVo.product는 required 배열에
   * `name`("인증 기관명" — 인증서를 발급한 기관/업체명, `companyName`
   * "인증 상호명"과는 다른 개념)을 포함하고, 이 요구사항은 어린이제품
   * "공급자적합성" 유형(certificationInfoId=1042)에서만 비필수로 예외
   * 처리된다. 이전까지 이 필드를 아예 채운 적이 없었다 — 지금까지 실측
   * 시도에서 kindType이 안전확인/안전인증(1041/1040, 예외 대상 아님)일 때
   * 이 필드가 빠진 게 원인일 가능성이 있어 추가한다. */
  name?: string;
}

/**
 * @commerce/marketplace와 @commerce/category 둘 다 이 id로 플랫폼을 구분한다.
 * marketplace가 category를 참조하고(ListingModel이 CategorySelection을 들고 있음)
 * category는 marketplace를 참조하지 않는 단방향 의존이라, 순환 참조를 피하려면
 * PlatformId는 둘 다의 하위 의존인 shared에 있어야 한다.
 */
export type PlatformId = "smartstore" | "coupang" | "elevenst";

/**
 * ══ NAVER-CHANNEL-NOTICE-OVERRIDES-03 (CPO 확정, 2026-09-30) ═══════════════════
 * 한 채널의 고시 칸들에 대해 **셀러가 직접 정한 것** 만 담는다.
 *
 * ── 🔴 상태가 «넷» 이고, 넷째를 저장하지 «않는» 것이 핵심이다 ─────────────
 *
 *   VALUE               `values[key]` 에 값이 있다        셀러가 실제 연월을 적었다
 *   REFERENCED          `referenced` 에 key 가 있다       셀러가 참조를 «골랐다»
 *   UNSET/DISCLOSED     둘 다 «없다»                      셀러가 아무것도 안 했다
 *
 * `DISCLOSED_DEFAULT`(= 우리가 기본값으로 참조 문구를 보내는 상태)는 **저장하지
 * 않는다. 부재 그 자체다.** 저장하면 `REFERENCED` 와 구분할 수 없게 되고, 그
 * 순간 「셀러가 확인한 것」과 「우리가 정한 것」이 한 값으로 뭉친다 — 이 작업이
 * 없애려는 바로 그 혼동이다. 부재는 자동저장·재로딩에서 그대로 부재로 남으므로
 * 왕복해도 구분이 보존된다.
 *
 * 🔴 payload 는 REFERENCED 와 DISCLOSED_DEFAULT 에서 «같다». 다른 것은 화면이
 * 셀러에게 하는 말이다. 그 둘이 같아 보인다고 합치면 안 된다.
 */
export interface ChannelNoticeOverride {
  /**
   * 셀러가 적은 «실제» 값. 🔴 빈 문자열은 담지 않는다 — 담으면 「적었는데 비웠다」와
   * 「안 적었다」가 구분되지 않는다.
   *
   * 키는 의미 이름이다(`packDate` · `releaseDate`). 채널 payload 필드 이름
   * (`packDateText` …)은 어댑터가 정한다 — 저장 구조가 payload 를 알 필요가 없다.
   */
  values?: Record<string, string>;
  /** 🔴 셀러가 「상세페이지 참조」를 **명시적으로 고른** 칸. 기본값은 여기 없다. */
  referenced?: string[];
}

/**
 * 🔵 CORE SPRINT 3 STEP 4-D — **원상품 페이지 증거 스냅샷**(수집 시점에 공통 추출기가 만든 값).
 *    수집기(universalExtract) → canonicalProduct → DNA → 원상품 facts 로 **그대로** 옮겨진다.
 *    🔴 없으면(과거 스냅샷·빠른 경로) 「기록 없음」이다 — 지어내거나 backfill 하지 않는다.
 *    🔴 관측 시각은 이 스냅샷에 **하나** 다(수집 한 번 = 시각 하나) — 증거 항목마다 시각을 두지 않는다
 *       (ProductFacts 에 값별 시각 칸 금지 · 계약 uied02 A-3).
 */
export interface PageEvidenceSnapshot {
  evidence: import("./product-facts").ProductEvidence | null;
  /** 페이지에 그 속성의 자리가 있었던 축(SOURCE_ABSENT ↔ COLLECTOR_MISSED 판별 근거). */
  slots: import("./product-facts").EvidenceAxis[];
  /** 수집 시각(ISO) — 페이지 한 장에 하나. */
  observedAt?: string;
}
