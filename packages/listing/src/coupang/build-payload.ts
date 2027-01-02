import type { ListingModel } from "@commerce/marketplace";
import type { CategorySelection } from "@commerce/category";
import { resolveProductSignals } from "@commerce/category";
import type {
  CanonicalProductOptionGroup,
  CanonicalProductVariant,
  CommerceBinding,
  MasterProduct,
  SellingConditions,
} from "@commerce/shared";
import { getRegistrationImageUrl, getSelectedImageUrl, isRegistrationSafeImageUrl } from "@commerce/shared";
import { computeVariantFinalPriceKrw, type VariantPriceUnresolvedReason } from "@commerce/pricing";
import { payloadStockQuantity, variantStockWithSellerDefault } from "@commerce/shared";
import { isOriginalPriceUsable } from "@commerce/shared";
import { manufacturerInputFromProduct, resolveManufacturer } from "../common/manufacturer";
import { resolveCommonOrigin } from "../common/origin";
/* 🔴 P5.6 실측 — 태그 중복제거 규칙은 한 곳이다. */
import { dedupeSellerTagTexts } from "../naver/seller-tags-update";

/**
 * 쿠팡 Open API "상품 생성"(POST .../v1/marketplace/seller-products) 요청 바디를
 * developers.coupang.com 공식 문서(Product Creation, 2026-07 확인)로 검증한 필드
 * 구조 그대로 따른다. 이전 버전(v1/v2)은 문서 확인 전 CartPilot 데이터만 보고
 * 만든 best-effort였다 — 최상위 필드가 items[] 밖에 있던 것, deliveryChargeType에
 * CHARGE_RECEIVED/CONDITIONAL_FREE가 빠졌던 것, 반품지/발송지/배송사 같은 판매자
 * 계정 설정 필드가 아예 없었던 것 등이 이번에 고쳐졌다.
 *
 * CartPilot이 값을 만들어낼 수 없는 필드(반품지 코드, 발송지 코드, 배송사 코드,
 * 담당자 연락처 등 — 전부 쿠팡 Wing에 판매자가 미리 등록해둔 값이다)는 여기서
 * 추측하지 않는다. sellerConfig로 주입받고, 없으면 빈 값으로 채워서 실제 등록
 * 직전 검증 단계(register 라우트)가 VALIDATION_ERROR로 명확히 막게 한다.
 */
export interface CoupangSellerConfig {
  vendorId: string;
  /** 쿠팡 Wing 로그인 아이디(계정ID) — access/secret key와는 다른 값이다. */
  vendorUserId: string;
  /** 택배사 코드 — 쿠팡이 정의한 courier code(예: CJGLS). */
  deliveryCompanyCode: string;
  /** Wing에 등록된 반품지 코드. 없으면 "NO_RETURN_CENTERCODE". */
  returnCenterCode: string;
  returnChargeName: string;
  companyContactNumber: string;
  returnZipCode: string;
  returnAddress: string;
  returnAddressDetail: string;
  /** Wing에 등록된 출고지(발송지) 코드. */
  outboundShippingPlaceCode: number | null;
  /**
   * ══ Commerce-6 C-2B(CPO 지시, 2026-09-26) — 도서산간·제주 배송 가능 여부 ══
   *
   * 🔴 지금까지 이 값은 «여기 없었다». build-payload 안에 `"N"` 리터럴로 박혀
   * 있었고 — 주변 필드는 전부 왜 그 값인지 주석이 있는데 이 줄만 없었다 —
   * 그래서 **판매자가 한 번도 결정한 적 없는 배송 정책이 모든 쿠팡 상품에
   * 「도서산간 배송 불가」로 나가고 있었다.**
   *
   * 값이 흘러들어올 자리를 여기 만든다. 아직 이 값을 저장하는 곳이 없으므로
   * 실제로는 undefined 로 온다 — 그 상태를 «결정되지 않음» 으로 드러내는 것이
   * 이번 작업이다(resolveRemoteAreaDeliverable 참고).
   */
  remoteAreaDeliverable?: "Y" | "N" | null;
  /** Sprint A-8(작업1/5) — 상품마다 다시 입력하지 않는 배송 정책 기본값.
   * product.shippingFee(사용자가 실제로 편집한 값)가 있으면 그게 우선이고
   * (상품 Override > SellerProfile 우선순위), 없을 때만 이 기본값을 쓴다. */
  deliveryCharge: number | null;
  returnDeliveryCharge: number | null;
  outboundLeadTimeDays: number | null;
  /** Sprint A-8(추가 권장사항) — Sprint A-7 실측에서 30건 중 30건을 막은 1위
   * 블로커. 원본 사이트가 아니라 판매자(대표님) 본인의 사업자 정보라 상품마다
   * 크롤링/정규식으로 찾을 게 아니라 SellerProfile에서 가져온다. */
  manufacturer: string;
  asContactNumber: string;
  qualityGuarantee: string;
  /** Sprint A-11(작업4 — CPO 지시: "판매자 기본정보 자동 적용 확장(원산지)")
   * — manufacturer와 같은 이유(상품마다 다시 찾지 않는 판매자 운영 데이터)로
   * SellerProfile에서 가져온다. 상품 설명에서 원산지를 못 찾았을 때만(빈 값일
   * 때만) 대신 쓴다 — product.countryOfOrigin이 있으면 그게 항상 우선이다. */
  defaultCountryOfOrigin: string;
  /** Sprint A-11(작업3 — CPO 지시: "상세페이지 공통 이미지(상단/하단)") —
   * 상세설명 맨 앞/맨 뒤에 항상 붙는 배송안내/구매대행 안내 등의 고정
   * 이미지다. ON일 때만 상세설명 이미지 블록의 맨 앞/맨 뒤에 추가한다 —
   * 상품별 실제 상세 이미지(descriptionImageUrls)는 그대로 두고 감싸기만
   * 한다. */
  topCommonImageUrl: string | null;
  topCommonImageEnabled: boolean;
  bottomCommonImageUrl: string | null;
  bottomCommonImageEnabled: boolean;
  /**
   * 🔴 이 주석은 한동안 «사실이 아니었다»(P0-KC-03 에서 정정, 2026-09-24).
   *
   * A-12.3-P0-2 는 「빈 문자열이면 기능이 꺼진 것과 같다 — Settings 에서
   * 명시적으로 켜야만 쓴다」였다. 그런데 A-12.3-P0-3(CPO 2차 지시)이 그것을
   * 뒤집어 「코드 기본값을 먼저 넣는다」로 바꿨고(아래 DEFAULT_KC_EXEMPTION_TEXT),
   * P0-2 주석만 옛 말을 한 채 남아 있었다. 실제 등록 11건이 전부 코드 기본값
   * 경로였고 사람이 이 값을 덮어쓴 건은 0건이었다.
   *
   * ── 현재 정책(A-12.3-P0-3 + P0-KC-03) ───────────────────────────────────
   * 이 값은 «선택적 상위 레이어» 다. 비어 있으면 코드 기본값
   * `DEFAULT_KC_EXEMPTION_TEXT` 가 대신 들어간다 — 기능이 꺼지는 것이 아니다.
   *
   * 그 대신 P0-KC-03 이 붙인 조건: 따져가 «대신 넣은» 문장(source=DEFAULT_VALUE)은
   * 판매 전 최종 확인 화면에서 판매자에게 그대로 보여주고 확인을 받는다.
   * 🔴 그 확인의 뜻은 「지금 등록될 문구를 봤다」뿐이다 — 「이 상품이 법적으로
   * KC 면제다」도, 「따져가 면제를 확인했다」도 아니다.
   */
  kcExemptionText: string;
}

export const BLANK_COUPANG_SELLER_CONFIG: CoupangSellerConfig = {
  vendorId: "",
  vendorUserId: "",
  deliveryCompanyCode: "",
  returnCenterCode: "",
  returnChargeName: "",
  companyContactNumber: "",
  returnZipCode: "",
  returnAddress: "",
  returnAddressDetail: "",
  outboundShippingPlaceCode: null,
  deliveryCharge: null,
  returnDeliveryCharge: null,
  outboundLeadTimeDays: null,
  manufacturer: "",
  asContactNumber: "",
  qualityGuarantee: "",
  defaultCountryOfOrigin: "",
  topCommonImageUrl: null,
  topCommonImageEnabled: false,
  bottomCommonImageUrl: null,
  bottomCommonImageEnabled: false,
  kcExemptionText: "",
};

export interface CoupangItemImage {
  imageOrder: number;
  imageType: "REPRESENTATION" | "DETAIL";
  vendorPath: string;
}

export interface CoupangContentDetail {
  content: string;
  detailType: "TEXT" | "IMAGE";
}

export interface CoupangItemContent {
  contentsType:
    | "TEXT"
    | "IMAGE"
    | "IMAGE_NO_SPACE"
    | "IMAGE_TEXT"
    | "TEXT_IMAGE"
    | "IMAGE_IMAGE"
    | "TEXT_TEXT"
    | "TITLE"
    | "HTML";
  contentDetails: CoupangContentDetail[];
}

export interface CoupangItemNotice {
  noticeCategoryName?: string;
  noticeCategoryDetailName?: string;
  content?: string;
}

export interface CoupangItemAttribute {
  attributeTypeName: string;
  attributeValueName: string;
}

export interface CoupangItem {
  itemName: string;
  originalPrice: number;
  salePrice: number;
  /** 🔴 S2-① — 이 단품의 최종가를 «계산하지 못한» 이유. 값이 있으면 위
   *  originalPrice/salePrice 는 **기본 상품가로 자리끼운 임시값**이고 그
   *  옵션의 실제 판매가가 아니다. 쿠팡 스키마가 가격을 비우지 못해(롯데ON
   *  slPrc 처럼 null 을 허용하지 않는다) 값을 채우되, 등록 경로의 유일한
   *  가격 게이트인 validateCoupangPricing() 이 이 칸을 보고 막는다. */
  priceUnresolvedReason?: VariantPriceUnresolvedReason;
  /** 원본 사이트의 옵션별 SKU(variant.sku) — 옵션이 없는 상품은 없음. */
  externalVendorSku?: string;
  maximumBuyCount: number;
  maximumBuyForPerson: number;
  maximumBuyForPersonPeriod: number;
  outboundShippingTimeDay: number;
  unitCount: number;
  adultOnly: "ADULT_ONLY" | "EVERYONE";
  taxType: "TAX" | "FREE";
  parallelImported: "PARALLEL_IMPORTED" | "NOT_PARALLEL_IMPORTED";
  overseasPurchased: "OVERSEAS_PURCHASED" | "NOT_OVERSEAS_PURCHASED";
  pccNeeded: boolean;
  images: CoupangItemImage[];
  /** 카테고리별 필수 구매옵션(색상/사이즈 등) — 쿠팡 카테고리 메타정보 조회 API를
   * 아직 연동하지 않아 항상 빈 배열이다. 카테고리가 필수 attributes를 요구하면
   * 실제 쿠팡 API가 COUPANG_API_ERROR로 등록을 거부한다 — 추측값을 채워 넣는
   * 것보다 정직하게 실패시키고 사용자에게 원인을 그대로 보여주는 쪽을 택했다. */
  attributes: CoupangItemAttribute[];
  /** 카테고리별 고시정보(원산지, 품질보증기준 등) — attributes와 같은 이유로 빈
   * 배열이다. */
  notices: CoupangItemNotice[];
  contents: CoupangItemContent[];
  searchTags: string[];
}

export interface CoupangPayload {
  displayCategoryCode: number | null;
  /** 공식 스키마 필드가 아니다 — Payload Inspector가 카테고리 경로를 사람이 읽을
   * 수 있게 보여주기 위한 CartPilot 전용 참고 필드. */
  displayCategoryPath: string[] | null;
  sellerProductName: string;
  vendorId: string;
  saleStartedAt: string;
  saleEndedAt: string;
  brand?: string;
  /** 브랜드명 문자열만 보내면 실제 쿠팡 API가 거부한다("브랜드 ID가 필요합니다",
   * 실등록 시도로 확인) — Wing 브랜드 관리에 등록된 brandId가 있어야 한다.
   * register 라우트가 Brand Search API로 조회해서 채운다. */
  brandId?: string;
  /**
   * 🔴 PIVOT NEXT-04c-2 — «신규». 쿠팡 공식 상품 생성 API 의 최상위 「제조사」다.
   *
   * 이 칸을 한 번도 보낸 적이 없었다(실측: 등록 시도 48건 중 0건). 그래서
   * 판매자센터 「상품 주요 정보 > 제조사」가 늘 비어 있었다. 지금까지 쿠팡에
   * 나가던 제조사는 items[].notices[] 의 «고시정보» 하나뿐이다.
   *
   * 🔴 두 자리는 «다른 것» 이다. 여기에 값을 넣는다고 고시가 해결되지 않고,
   * 고시에 「전체 상품 상세페이지 참조」를 넣는다고 이 칸이 해결되지도 않는다.
   * 하나의 manufacturer 로 합쳐 다루면 같은 사고가 다시 난다.
   *
   * 이름은 `manufacture` 다 — 끝에 r 이 없다(공식 스펙).
   */
  manufacture?: string;
  generalProductName?: string;
  /** SEQUENCIAL(일반배송)/COLD_FRESH(신선냉동)/MAKE_ORDER(주문제작)/AGENT_BUY(구매대행)/
   * VENDOR_DIRECT(설치배송/판매자직배송) 중 하나 — CartPilot은 전량 해외구매대행이라
   * 항상 AGENT_BUY다(developers.coupang.com "How can I list products as an overseas
   * buying agent?" 문서로 확인). AGENT_BUY를 쓰면 출고지가 반드시 해외 주소여야
   * 하고(우리 계정 출고지는 전부 해외라 이미 맞음), pccNeeded도 true여야 한다. */
  deliveryMethod: "AGENT_BUY";
  deliveryCompanyCode: string;
  deliveryChargeType: "FREE" | "NOT_FREE" | "CHARGE_RECEIVED" | "CONDITIONAL_FREE";
  deliveryCharge: number;
  freeShipOverAmount: number;
  deliveryChargeOnReturn: number;
  /** 🔴 판매자가 정한 값이 아닐 수 있다 — resolveRemoteAreaDeliverable 참고. */
  remoteAreaDeliverable: "Y" | "N";
  unionDeliveryType: "UNION_DELIVERY" | "NOT_UNION_DELIVERY";
  returnCenterCode: string;
  returnChargeName: string;
  companyContactNumber: string;
  returnZipCode: string;
  returnAddress: string;
  returnAddressDetail: string;
  returnCharge: number;
  outboundShippingPlaceCode: number | null;
  vendorUserId: string;
  /** true면 등록과 동시에 쿠팡 승인을 자동 요청한다. CartPilot은 항상 false로
   * 보낸다 — "실제 상품 1개만, 사람이 Wing에서 최종 확인 후 승인 요청"이라는
   * 이번 Mission의 안전 원칙과 맞춘다. */
  requested: boolean;
  items: CoupangItem[];
  /** 공식 필드가 아니다 — 환율 추정가인지 CartPilot UI가 표시하기 위한 참고 필드. */
  priceIsEstimate: boolean;
  /** 공식 필드가 아니다 — Sprint B Compliance Report(0~100점, "사용자 입력 필요"
   * 목록)를 만드는 재료. items[]가 여러 개(옵션별)면 전부 합쳐서 담는다. */
  complianceFieldResults: ComplianceFieldResult[];
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * Commerce-6 C-2B — **판매자가 결정하지 않은 배송 정책을 우리가 정하지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * ── 무엇이 있었나 ─────────────────────────────────────────────────────────
 * `remoteAreaDeliverable: "N"` 이 이 파일 안에 리터럴로 박혀 있었다. 전수 조사
 * 결과 이 값은 **이 한 줄이 전부**였다 — 설정에도, Common 에도, 화면에도,
 * 검증기에도 없었다. 도입은 591d0d9(공식 스키마에 맞춰 payload 빌더 재작성)
 * 였고, 주변 필드(`deliveryMethod: "AGENT_BUY"` · `requested: false` 등)는 전부
 * 왜 그 값인지 주석으로 근거를 적었는데 **이 줄만 근거가 없다.**
 *
 * 즉 스키마의 빈 칸을 메우다 들어온 값이 그대로 남아, 모든 쿠팡 상품이
 * 「도서산간 배송 불가」로 등록되고 있었다. 판매자는 그런 결정을 한 적이 없다.
 *
 * ── 왜 «Y 로 바꾸지» 않았나 ────────────────────────────────────────────────
 * 🔴 CPO 지시 원문: 「N 이 틀렸으니 Y 로 바꾼다가 아니다. 판매자가 결정하지
 * 않은 배송 정책을 TTAEJYO 가 임의 결정하지 않는다.」 Y 도 똑같이 우리가 정한
 * 값이다. 근거 없는 상수를 다른 근거 없는 상수로 바꾸는 것은 교정이 아니다.
 *
 * ── 그래서 이 함수가 하는 일 ──────────────────────────────────────────────
 * 값을 «누가 정했는지» 를 값과 함께 돌려준다. 판매자가 고른 값이 있으면 그대로
 * 쓰고, 없으면 지금까지 나가던 값을 그대로 쓰되 `decidedBySeller: false` 로
 * 표시한다 — 그리고 그 사실이 설정 체크리스트에 뜬다(getCoupangSettingsStatus).
 *
 * 🔴 지금 나가는 값은 «여전히» N 이다. 그것을 숨기지 않는다. 바꾸지 않은 이유:
 *    ① 쿠팡이 이 필드를 필수로 요구하는지 확인할 문서 근거가 저장소에 없다
 *       (UNKNOWN — 추정하지 않는다).
 *    ② 판매자의 결정을 담을 칸이 없다. 만들려면 migration 이고, 그것은 CPO 가
 *       지정한 STOP 지점이다.
 *    이 두 가지가 풀리면 이 함수 한 곳만 고치면 된다.
 */
export interface RemoteAreaDeliverableDecision {
  value: "Y" | "N";
  /** 🔴 판매자가 실제로 고른 값인가. false 면 «우리가» 채운 것이다. */
  decidedBySeller: boolean;
  /** 화면이 그대로 읽는 한 줄. 화면이 따로 문장을 만들지 않게 한다. */
  note: string;
}

/**
 * 결정이 없을 때 지금까지 나가던 값. 🔴 «기본값» 이 아니라 «현재 상태» 다 —
 * 새로 고른 값이 아니라 교정 전까지 유지되는 값이라는 뜻으로 이름을 붙였다.
 */
export const REMOTE_AREA_DELIVERABLE_UNDECIDED_VALUE = "N" as const;

export const REMOTE_AREA_DELIVERABLE_UNDECIDED_NOTE =
  "도서산간·제주 배송 가능 여부 — 아직 정한 적이 없어 「배송 불가」로 등록되고 있습니다. 판매자가 정하는 값이며, 정하면 그대로 등록됩니다.";

export function resolveRemoteAreaDeliverable(
  sellerChoice?: "Y" | "N" | null,
): RemoteAreaDeliverableDecision {
  if (sellerChoice === "Y" || sellerChoice === "N") {
    return {
      value: sellerChoice,
      decidedBySeller: true,
      note:
        sellerChoice === "Y"
          ? "도서산간·제주 배송 가능으로 등록됩니다(판매자 설정)."
          : "도서산간·제주 배송 불가로 등록됩니다(판매자 설정).",
    };
  }
  return {
    value: REMOTE_AREA_DELIVERABLE_UNDECIDED_VALUE,
    decidedBySeller: false,
    note: REMOTE_AREA_DELIVERABLE_UNDECIDED_NOTE,
  };
}

function formatCoupangDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Sprint 0(CEO 지시, 2026-08-07) — 안내 섹션 하나가 텍스트 한 덩어리가 아니라
 * 텍스트/이미지가 섞인 순서 있는 목록일 수 있다("배송 안내에 배송 정책 이미지도
 * 넣고 싶다"). id는 DetailPageBlock과 같은 이유(React key, 순서 변경 시 안정적
 * 식별)로 존재한다. */
export type TemplateSectionBlock =
  | { id: string; type: "text"; content: string }
  | { id: string; type: "image"; url: string };

/** 상품마다 바뀌지 않는 고정 문구(배송/교환/반품/구매대행/A·S 안내)를 한 번만
 * 등록해두고 재사용하기 위한 템플릿 — apps/admin의 description-template.ts가
 * Supabase CRUD를 담당하고, 실제 병합 로직은 여기(순수 함수)에 둔다. 필드가
 * 비어 있으면 그 섹션은 건너뛴다 — 템플릿은 등록을 막는 필수 관문이 아니라
 * 품질을 높이는 보강재다.
 *
 * shippingInfo 등 문자열 필드는 그대로 유지한다 — mergeCoupangDescription()
 * (레거시 폴백 경로, detailBlocks를 안 보내는 호출)이 여전히 이 필드만 읽는다.
 * shippingBlocks 등은 assembleContentsFromBlocks가 있으면 우선 쓰고, 없거나
 * 빈 배열이면 문자열 필드로 폴백한다(레거시 데이터 안전망 — description-
 * template.ts가 DB에서 읽을 때 텍스트만 있는 기존 행을 블록 1개로 자동
 * 승격시켜 채워주므로, 실제로는 여기 두 표현이 항상 같이 채워져 있다). */
export interface CoupangDescriptionTemplate {
  shippingInfo?: string;
  exchangeInfo?: string;
  returnInfo?: string;
  agentBuyInfo?: string;
  asInfo?: string;
  shippingBlocks?: TemplateSectionBlock[];
  exchangeBlocks?: TemplateSectionBlock[];
  returnBlocks?: TemplateSectionBlock[];
  agentBuyBlocks?: TemplateSectionBlock[];
  asBlocks?: TemplateSectionBlock[];
}

export function mergeCoupangDescription(
  aiDescription: string,
  template: CoupangDescriptionTemplate | null | undefined,
): string {
  if (!template) return aiDescription;

  const sections = [
    { label: "배송안내", content: template.shippingInfo ?? "" },
    { label: "교환안내", content: template.exchangeInfo ?? "" },
    { label: "반품안내", content: template.returnInfo ?? "" },
    { label: "구매대행 안내", content: template.agentBuyInfo ?? "" },
    { label: "A/S 안내", content: template.asInfo ?? "" },
  ].filter((section) => section.content.trim().length > 0);

  if (sections.length === 0) return aiDescription;

  const templateText = sections.map((s) => `[${s.label}]\n${s.content.trim()}`).join("\n\n");
  return aiDescription.trim().length > 0 ? `${aiDescription.trim()}\n\n${templateText}` : templateText;
}

/** N-4.08 후속(CPO 지시, 2026-08-21) — 고객 상세페이지에 "메세지 1" 같은
 * 개발용 placeholder 문구가 그대로 노출된 사고(placeholder 템플릿이
 * isDefault=true로 잘못 지정됨)의 재발 방지. 정규식 하나로 완벽히 잡을 수는
 * 없으므로 "차단"이 아니라 "경고"다 — Settings PATCH 라우트가 이 함수의
 * 결과를 응답에 실어 보내고, 실제 기본 지정은 그대로 진행한다(판매자가
 * placeholder인 걸 알고도 지정하고 싶을 수 있다 — 예: 임시로 비워두는 경우). */
const PLACEHOLDER_PATTERN = /메세지\s*\d+|메시지\s*\d+|텍스트\s*\d+|lorem ipsum|test\s*\d*$/i;

const PLACEHOLDER_FIELD_LABELS: Record<keyof CoupangDescriptionTemplate & string, string> = {
  shippingInfo: "배송안내",
  exchangeInfo: "교환안내",
  returnInfo: "반품안내",
  agentBuyInfo: "구매대행 안내",
  asInfo: "A/S 안내",
  shippingBlocks: "배송안내",
  exchangeBlocks: "교환안내",
  returnBlocks: "반품안내",
  agentBuyBlocks: "구매대행 안내",
  asBlocks: "A/S 안내",
};

/** placeholder처럼 보이는 문구가 들어있는 섹션의 사람이 읽는 라벨 목록을
 * 반환한다. 빈 배열이면 placeholder 의심 없음. */
export function findPlaceholderFields(
  template: Pick<
    CoupangDescriptionTemplate,
    "shippingInfo" | "exchangeInfo" | "returnInfo" | "agentBuyInfo" | "asInfo"
  >,
): string[] {
  const fields: Array<[keyof CoupangDescriptionTemplate & string, string | undefined]> = [
    ["shippingInfo", template.shippingInfo],
    ["exchangeInfo", template.exchangeInfo],
    ["returnInfo", template.returnInfo],
    ["agentBuyInfo", template.agentBuyInfo],
    ["asInfo", template.asInfo],
  ];
  const labels = fields
    .filter(([, value]) => value != null && PLACEHOLDER_PATTERN.test(value))
    .map(([key]) => PLACEHOLDER_FIELD_LABELS[key]);
  return Array.from(new Set(labels));
}

/** Detail Page Editor(2026-08-04, CEO 지시 — 백로그 A-12-5) 도메인 모델.
 *
 * 쿠팡 상세페이지(contents 배열)는 지금까지 mergeCoupangDescription +
 * buildCoupangPayload의 하드코딩된 순서로만 조립됐다. 이 타입은 그 조립을
 * 블록 단위로 켜고 끄고 순서를 바꿀 수 있게 만든다 — 배열 순서 = 실제 등록
 * 순서. enabled:false는 자리를 유지한 채(다시 켜면 원래 위치로) 조립에서만
 * 제외한다.
 *
 * apps/admin(설정 UI, BrandProfile/DescriptionTemplate CRUD 모양과 결합된
 * 개념)이 이 타입을 쓰지만, 실제 조립 로직(assembleContentsFromBlocks)이
 * sellerConfig/template 같은 이 파일의 다른 타입과 강하게 묶여 있어서 여기
 * 정의한다 — apps/admin은 @commerce/listing에서 그대로 가져다 쓴다(반대
 * 방향으로 packages가 apps/admin을 import하면 안 됨). */
/* ══════════════════════════════════════════════════════════════════════════
   🔴 P5.6 후속 ③(CPO 확정, 2026-10-10) — **추가 블록의 상품별 편집**
   ══════════════════════════════════════════════════════════════════════════

   CPO ⑦ 이 물은 것: 「`+ 이 상품 이미지` 만 편집되고 나머지 추가 블록은 노출
   여부만 결정되는 구조가 설계인가」.

   코드로 가른 답: **설계 의도가 아니라 구조적 한계였다.** 여덟 kind 중 자기
   데이터를 «가진» 것은 둘뿐이고(CUSTOM_TEXT 의 content · CUSTOM_IMAGE 의 url),
   나머지 여섯은 조립 시점에 «문맥에서» 읽는다:

     AI_DESCRIPTION      ctx.aiDescription       (상품의 상세설명)
     BRAND_INTRO         ctx.brandIntro          (브랜드 프로필)
     PRODUCT_IMAGES      ctx.productImageUrls    (상품 수집 이미지)
     SIZE_CHART_IMAGES   ctx.sizeChartImageUrls  (상품 사이즈표)
     TEMPLATE_SECTION    ctx.template            (셀러 설정)
     COMMON_IMAGE        ctx.sellerConfig        (셀러 설정)

   그래서 「추가했는데 고칠 수가 없다」가 된 것이다 — 고칠 «자리» 가 없었다.

   ── 🔴 이 변경의 경계 ───────────────────────────────────────────────────
   아래 override 칸은 **전부 optional** 이고, 셀러 기본 블록에는 «들어가지 않는다»
   (패널이 `override.added` 안의 블록에만 쓴다). 값이 없으면 조립기는 지금까지와
   «한 글자도 다르지 않게» 문맥값을 읽는다 — 기본 블록 동작·기존 등록 결과가
   바뀌지 않는다는 뜻이고, CPO 의 「0. 절대 변경하지 않을 범위」가 그것이다.

   🔴 데이터 구조를 «새로 만들지 않았다» — 기존 `DetailPageBlock` union 에 칸을
      더한 것이고 `ProductDetailOverride.added` 가 그대로 담는다. 운영 중인
      detailOverride 레코드에 이 칸이 없으므로 읽기도 그대로 호환된다.
   🔴 TEMPLATE_SECTION · COMMON_IMAGE 에는 칸을 «열지 않는다» — 그 둘은 셀러
      설정의 소유이고 상품에서 «추가할 수도» 없다(ADDABLE 에 없다).
   ══════════════════════════════════════════════════════════════════════════ */

/** 추가 블록이 공통으로 갖는 상품별 override. 🔴 전부 optional. */
interface AddedBlockTextOverride {
  /** 항목 제목. 🔴 없으면 제목 줄을 만들지 않는다(기존과 동일). */
  heading?: string;
  /**
   * 본문을 이 상품에서만 «갈아끼운다». 🔴 없으면 문맥값을 읽는다.
   * 🔴 빈 문자열은 「비우기」가 아니라 「지정 안 함」과 구별된다 — `undefined`
   *    면 문맥값, `""` 면 본문 없음이다. 그래서 `?? ` 로 폴백한다(`||` 아니다).
   */
  textOverride?: string;
}

/** 이미지 목록을 갖는 추가 블록의 상품별 override. */
interface AddedBlockImagesOverride {
  heading?: string;
  /**
   * 이미지 목록을 이 상품에서만 «갈아끼운다»(추가·교체·삭제가 모두 이 한 배열의
   * 변경이다). 🔴 없으면 문맥값을 읽는다. `[]` 면 이미지 없음이다.
   */
  imageUrlsOverride?: string[];
}

export type DetailPageBlock =
  | ({ id: string; kind: "AI_DESCRIPTION"; enabled: boolean } & AddedBlockTextOverride)
  | ({ id: string; kind: "BRAND_INTRO"; enabled: boolean } & AddedBlockTextOverride)
  | {
      id: string;
      kind: "TEMPLATE_SECTION";
      section: "shipping" | "exchange" | "return" | "agentBuy" | "as";
      enabled: boolean;
    }
  | { id: string; kind: "COMMON_IMAGE"; position: "top" | "bottom"; enabled: boolean }
  | ({ id: string; kind: "SIZE_CHART_IMAGES"; enabled: boolean } & AddedBlockImagesOverride)
  | ({ id: string; kind: "PRODUCT_IMAGES"; enabled: boolean } & AddedBlockImagesOverride)
  | {
      id: string;
      kind: "CUSTOM_TEXT";
      /**
       * 🔴 P5.6 P0-2(CEO 요구, 2026-10-09) — **항목 제목.**
       *
       * CEO 가 원한 것은 블록 나열이 아니라 「항목」이다 —
       *   [상품 특징] 텍스트 + 이미지 · [사이즈 정보] 텍스트 + 이미지 …
       * 지금까지는 제목이라는 칸 자체가 없어서 텍스트 블록과 이미지 블록이
       * 서로를 모르는 두 조각이었다.
       *
       * 🔴 optional 이다 — 운영 중인 detailOverride 121건에 이 칸이 없고,
       *    없으면 지금까지와 «한 글자도 다르지 않게» 조립된다.
       */
      heading?: string;
      content: string;
      enabled: boolean;
      /** PRODUCT-INFO-UX-06 — 상품별 override 가 이 블록을 가리키는 «안정» 식별자.
       * `id` 는 `defaultDetailBlocks()` 가 `default-${seq++}` 로 매번 새로 만들어
       * override 키로 쓸 수 없다. `CUSTOM_TEXT` 만 같은 종류를 여러 개 넣을 수
       * 있어 kind 로도 구분되지 않으므로 이 블록 하나에만 둔다
       * (common/detail-override.ts 주석 참고). 이 기능 이전에 저장된 셀러
       * 기본값에는 없으므로 optional 이고, 없으면 순서 기반 폴백을 쓴다. */
      customTextId?: string;
    }
  /**
   * SELLER-UX-FINAL — **이 상품에만** 넣는 이미지. 「이미지」와 「이미지+텍스트」를
   * 둘 다 이 «하나» 로 표현한다 — `caption` 이 비면 이미지만, 차 있으면 이미지
   * 아래에 그 문구가 붙는다. 90% 가 같은 kind 를 둘로 쪼개면 조립기 세 곳에
   * 같은 분기가 두 벌씩 생긴다.
   *
   * 🔴 `url` 은 **우리 스토리지의 공개 URL** 이다. 셀러가 직접 올리거나
   * (`/api/assets`) 이미 수집돼 업로드된 상품 이미지에서 고른 것이고, 외부
   * 사이트 이미지 주소를 그대로 적어 넣는 자리가 «아니다». 조립 시점에
   * `isRegistrationSafeImageUrl`(http(s) allowlist)로 한 번 더 걸러진다.
   *
   * 🔴 `COMMON_IMAGE` 와 다르다 — 그것은 셀러 프로필의 상단/하단 배너이고
   * URL 을 자기가 갖지 않는다. 이 블록은 상품마다 다른 이미지를 «중간» 에
   * 넣기 위한 것이다.
   */
  | {
      id: string;
      kind: "CUSTOM_IMAGE";
      /** 🔴 P5.6 P0-2 — 항목 제목. CUSTOM_TEXT 와 «같은 칸» 이다(한 어휘). */
      heading?: string;
      /** 우리 스토리지 공개 URL. 비었거나 http(s) 가 아니면 조립에서 건너뛴다. */
      url: string;
      /** 이미지 아래에 붙는 문구. 비면 이미지만 들어간다(= 「이미지」 블록). */
      caption?: string;
      enabled: boolean;
      /** `customTextId` 와 같은 이유의 안정 식별자 — 같은 종류를 여러 개 넣는다. */
      customImageId?: string;
    };

const TEMPLATE_SECTION_LABELS: Record<
  Extract<DetailPageBlock, { kind: "TEMPLATE_SECTION" }>["section"],
  string
> = {
  shipping: "배송안내",
  exchange: "교환안내",
  return: "반품안내",
  agentBuy: "구매대행 안내",
  as: "A/S 안내",
};

const DETAIL_BLOCK_LABELS: Record<DetailPageBlock["kind"], string> = {
  AI_DESCRIPTION: "AI 생성 설명",
  BRAND_INTRO: "브랜드 소개",
  TEMPLATE_SECTION: "안내 문구",
  COMMON_IMAGE: "공통 이미지",
  SIZE_CHART_IMAGES: "사이즈표",
  PRODUCT_IMAGES: "상품 상세이미지",
  CUSTOM_TEXT: "직접 입력 텍스트",
  CUSTOM_IMAGE: "이 상품 이미지",
};

export function detailBlockLabel(block: DetailPageBlock): string {
  if (block.kind === "TEMPLATE_SECTION") return TEMPLATE_SECTION_LABELS[block.section];
  if (block.kind === "COMMON_IMAGE") return block.position === "top" ? "상단 공통 이미지" : "하단 공통 이미지";
  /* SELLER-UX-FINAL — 「이미지」와 「이미지+텍스트」는 같은 kind 다(caption 유무로
     갈린다). 화면이 그 둘을 다른 이름으로 불러야 셀러가 무엇을 넣었는지 안다. */
  if (block.kind === "CUSTOM_IMAGE") {
    return block.caption?.trim() ? "이 상품 이미지+문구" : DETAIL_BLOCK_LABELS.CUSTOM_IMAGE;
  }
  return DETAIL_BLOCK_LABELS[block.kind];
}

/** 사용자가 에디터를 한 번도 안 열었을 때 쓰는 기본값.
 *
 * N-4.09(대표님 지시, 긴급 고객 피드백 2026-08-24) — 이전 기본 순서(AI_DESCRIPTION →
 * 배송/교환/반품/구매대행/AS → 상단 공통 이미지 → 상품 이미지 → 하단 공통 이미지)가
 * 실제 고객 화면에서 "설명이 맨 위, 안내문구가 그대로 노출"로 나타나는 문제로
 * 이어져 다음 순서로 바꾼다: 상품 이미지 → 상품 상세 설명(마지막 사진 바로 아래) →
 * 하단 공통 이미지 → 배송/교환/반품/구매대행/AS(기본 비노출).
 *
 * 안내 문구 5종은 삭제가 아니라 enabled:false로만 바꾼다 — 에디터에서 셀러가
 * 원하면 다시 켤 수 있어야 한다(고객 지시 3번). 상단 공통 이미지도 마찬가지로
 * 블록 자체는 남기고 enabled:false로 둔다 — "상단/하단 공통 이미지 설정 기능은
 * 기존 그대로 사용"(고객 지시 4번) 원칙상, 상단 이미지가 필요한 특정 상품에서는
 * 여전히 이 블록을 다시 켜서 쓸 수 있어야 하기 때문이다(COMMON_IMAGE는
 * DetailPageEditor의 ADDABLE_KINDS에 없어 기본값에서 아예 빠지면 다시 추가할
 * 방법이 없어진다). */
export function defaultDetailBlocks(): DetailPageBlock[] {
  let seq = 0;
  const id = () => `default-${seq++}`;
  return [
    { id: id(), kind: "COMMON_IMAGE", position: "top", enabled: false },
    { id: id(), kind: "PRODUCT_IMAGES", enabled: true },
    { id: id(), kind: "AI_DESCRIPTION", enabled: true },
    { id: id(), kind: "COMMON_IMAGE", position: "bottom", enabled: true },
    { id: id(), kind: "TEMPLATE_SECTION", section: "shipping", enabled: false },
    { id: id(), kind: "TEMPLATE_SECTION", section: "exchange", enabled: false },
    { id: id(), kind: "TEMPLATE_SECTION", section: "return", enabled: false },
    { id: id(), kind: "TEMPLATE_SECTION", section: "agentBuy", enabled: false },
    { id: id(), kind: "TEMPLATE_SECTION", section: "as", enabled: false },
  ];
}

/** N-3.86 STEP3(대표님 지시: "설정이 공통 상세페이지의 유일한 기준") — 서버가
 * detailBlocks를 결정할 때 항상 이 함수 하나만 거치게 한다: 셀러가 Settings에서
 * 저장한 값이 있으면 그걸 쓰고, 없으면(한 번도 설정 안 함) 코드 상수로
 * 폴백한다. 클라이언트가 무엇을 보내든(과거 detailBlocks를 여전히 POST하는
 * 오래된 클라이언트 포함) 이 함수를 거치지 않은 값은 실제 등록에 쓰이지
 * 않는다 — register/payload-preview/resolve 라우트가 전부 SellerProfile을
 * 직접 조회해서 이 함수에 넣는다(클라이언트 POST body의 detailBlocks는 더 이상
 * 읽지 않는다). undefined를 그대로 넘기면 build-payload.ts/naver/build-payload.ts의
 * "에디터를 한 번도 안 연 세션" 레거시 하드코딩 경로로 빠지므로, 이 함수는
 * 절대 undefined/빈 배열을 반환하지 않는다. */
export function resolveDetailBlocks(sellerDefaultDetailBlocks?: DetailPageBlock[] | null): DetailPageBlock[] {
  return sellerDefaultDetailBlocks && sellerDefaultDetailBlocks.length > 0
    ? sellerDefaultDetailBlocks
    : defaultDetailBlocks();
}

/** DetailPageBlock[] → 실제 contents 배열. 같은 종류가 연속으로 여러 개면
 * TEXT 블록은 하나의 TEXT content로 합치고(쿠팡 API가 빈 TEXT content를
 * 거부하므로 블록 사이 개행만 넣고 이어붙임), IMAGE 블록은 각각 개별 IMAGE
 * content로 낸다(기존 하드코딩 로직과 동일하게 한 장당 하나). 값을 못 구하는
 * 블록(예: 공통이미지 URL 미설정, 빈 템플릿 섹션)은 조용히 건너뛴다 — 빈
 * content를 보내면 실제 쿠팡 API가 거부한다(기존 로직과 같은 이유). */
const TEMPLATE_SECTION_BLOCKS_KEY: Record<
  Extract<DetailPageBlock, { kind: "TEMPLATE_SECTION" }>["section"],
  keyof CoupangDescriptionTemplate
> = {
  shipping: "shippingBlocks",
  exchange: "exchangeBlocks",
  return: "returnBlocks",
  agentBuy: "agentBuyBlocks",
  as: "asBlocks",
};
const TEMPLATE_SECTION_INFO_KEY: Record<
  Extract<DetailPageBlock, { kind: "TEMPLATE_SECTION" }>["section"],
  keyof CoupangDescriptionTemplate
> = {
  shipping: "shippingInfo",
  exchange: "exchangeInfo",
  return: "returnInfo",
  agentBuy: "agentBuyInfo",
  as: "asInfo",
};

type ResolvedItem = { kind: "text"; text: string } | { kind: "image"; url: string };

/** Sprint 0(CEO 지시, 2026-08-07) — TEMPLATE_SECTION 블록 하나가 이제 텍스트
 * 문자열 하나가 아니라 텍스트/이미지가 섞인 목록일 수 있다. `template.
 * xxxBlocks`가 있으면 그 순서 그대로 텍스트/이미지 아이템으로 풀어내고(라벨은
 * 그 섹션의 첫 텍스트 아이템에만 붙인다), 없거나 비어 있으면 기존 문자열
 * 필드(`xxxInfo`)로 폴백한다 — 레거시 데이터/`mergeCoupangDescription`과
 * 결과가 어긋나지 않게 하는 안전망. */
function resolveTemplateSectionItems(
  section: Extract<DetailPageBlock, { kind: "TEMPLATE_SECTION" }>["section"],
  template: CoupangDescriptionTemplate | null | undefined,
): ResolvedItem[] {
  const label = TEMPLATE_SECTION_LABELS[section];
  const blocks = template?.[TEMPLATE_SECTION_BLOCKS_KEY[section]] as TemplateSectionBlock[] | undefined;
  if (blocks && blocks.length > 0) {
    const items: ResolvedItem[] = [];
    let labelApplied = false;
    for (const b of blocks) {
      if (b.type === "text") {
        const trimmed = b.content.trim();
        if (!trimmed) continue;
        items.push({ kind: "text", text: labelApplied ? trimmed : `[${label}]\n${trimmed}` });
        labelApplied = true;
      } else if (b.type === "image" && b.url) {
        items.push({ kind: "image", url: b.url });
      }
    }
    return items;
  }
  const raw = ((template?.[TEMPLATE_SECTION_INFO_KEY[section]] as string | undefined) ?? "").trim();
  return raw ? [{ kind: "text", text: `[${label}]\n${raw}` }] : [];
}

export function assembleContentsFromBlocks(
  blocks: DetailPageBlock[],
  ctx: {
    aiDescription: string;
    template: CoupangDescriptionTemplate | null | undefined;
    sellerConfig: CoupangSellerConfig;
    /** useInDescription && classification !== "SIZE_CHART" 인 이미지 URL들. */
    productImageUrls: string[];
    /** useInDescription && classification === "SIZE_CHART" 인 이미지 URL들. */
    sizeChartImageUrls: string[];
    brandIntro?: string | null;
  },
): CoupangItemContent[] {
  const textFor = (block: DetailPageBlock): string | null => {
    /* 🔴 P5.6 후속 ③ — 상품별 override 가 «있으면» 그것, 없으면 문맥값.
     `??` 다(`||` 가 아니다) — 빈 문자열은 「본문 없음」이라는 셀러의 선택이고
     「지정 안 함」과 다른 사실이다. heading 도 이제 여기서 붙는다. */
  if (block.kind === "AI_DESCRIPTION")
    return withHeading(block.heading, block.textOverride ?? ctx.aiDescription);
    if (block.kind === "BRAND_INTRO")
    return withHeading(block.heading, block.textOverride ?? ctx.brandIntro ?? "");
    if (block.kind === "CUSTOM_TEXT") return withHeading(block.heading, block.content);
    return null;
  };

  const imagesFor = (block: DetailPageBlock): string[] => {
    if (block.kind === "COMMON_IMAGE") {
      const enabled = block.position === "top" ? ctx.sellerConfig.topCommonImageEnabled : ctx.sellerConfig.bottomCommonImageEnabled;
      const url = block.position === "top" ? ctx.sellerConfig.topCommonImageUrl : ctx.sellerConfig.bottomCommonImageUrl;
      return enabled && url ? [url] : [];
    }
    if (block.kind === "PRODUCT_IMAGES") return block.imageUrlsOverride ?? ctx.productImageUrls;
    if (block.kind === "SIZE_CHART_IMAGES") return block.imageUrlsOverride ?? ctx.sizeChartImageUrls;
    return [];
  };

  /**
   * 🔴 P5.6 P0-2 — 항목 제목을 본문 «앞 한 줄» 로 붙인다.
   *
   * 🔴 HTML 태그를 만들지 않는다 — 이 조립기는 TEXT/IMAGE 두 종류만 내고,
   *    채널마다 포맷이 다르다(쿠팡은 TEXT 블록, 네이버는 <p>). 여기서 <h3> 를
   *    박으면 채널 포맷 결정을 조립기가 가로챈다.
   * 🔴 제목이 없으면 지금까지와 «완전히 같은» 문자열을 돌려준다.
   */
  const withHeading = (heading: string | undefined, body: string): string | null => {
    const title = heading?.trim();
    const text = body.trim();
    if (!title) return text || null;
    return text ? `${title}
${text}` : title;
  };

  const contents: CoupangItemContent[] = [];
  let pendingText: string[] = [];
  const flushText = () => {
    if (pendingText.length === 0) return;
    contents.push({
      contentsType: "TEXT",
      contentDetails: [{ content: pendingText.join("\n\n"), detailType: "TEXT" }],
    });
    pendingText = [];
  };

  for (const block of blocks) {
    if (!block.enabled) continue;

    /* SELLER-UX-FINAL — 상품별 이미지. 🔴 `TEMPLATE_SECTION` 과 같은 자리에서
       따로 다룬다: 아래 일반 경로는 «텍스트 아니면 이미지» 분기라서
       「이미지 + 문구」를 한 블록으로 낼 수 없다(text 가 있으면 continue 한다).

       🔴 URL 을 여기서 검증한다 — `isRegistrationSafeImageUrl` 은 http(s) 만
       허용하는 기존 allowlist 다. data:/blob: 가 등록 payload 에 닿은 전례가
       있어서(유입은 `?? 폴백` 한 줄이었다) 조립 «직전» 에 한 번 더 막는다.
       값을 고치지 않고 «건너뛴다» — 빈 content 를 보내면 실제 쿠팡 API 가
       거부하므로, 못 쓰는 블록을 조용히 빼는 것이 이 함수의 기존 규칙이다. */
    if (block.kind === "CUSTOM_IMAGE") {
      if (!isRegistrationSafeImageUrl(block.url)) continue;
      /* 🔴 P5.6 P0-2 — 항목 «제목» 은 이미지 «위» 다. 제목이 아래에 오면
         그것은 캡션이지 항목 이름이 아니다. 제목만 먼저 흘려보내고, 기존
         문구(caption)는 종전대로 이미지 아래에 둔다 — 두 규칙이 섞이지 않는다. */
      const heading = block.heading?.trim();
      if (heading) pendingText.push(heading);
      flushText();
      contents.push({ contentsType: "IMAGE", contentDetails: [{ content: block.url.trim(), detailType: "IMAGE" }] });
      /* 문구는 이미지 «아래» 에 온다 — 위에 두고 싶으면 CUSTOM_TEXT 블록을
         앞 순서에 놓으면 된다(순서 변경이 이미 있다). 규칙을 두 벌로 만들지 않는다. */
      const caption = block.caption?.trim();
      if (caption) pendingText.push(caption);
      continue;
    }

    if (block.kind === "TEMPLATE_SECTION") {
      for (const item of resolveTemplateSectionItems(block.section, ctx.template)) {
        if (item.kind === "text") {
          pendingText.push(item.text);
        } else {
          flushText();
          contents.push({ contentsType: "IMAGE", contentDetails: [{ content: item.url, detailType: "IMAGE" }] });
        }
      }
      continue;
    }

    const text = textFor(block);
    if (text) {
      pendingText.push(text);
      continue;
    }
    const images = imagesFor(block);
    if (images.length > 0) {
      /* 🔴 P5.6 후속 ③(실측이 잡았다) — **이미지 목록 블록의 제목이 사라졌다.**
         사이즈표·상품 상세이미지에 「사이즈 정보」 같은 항목 제목을 적을 칸을
         화면에 열었는데, 이 경로가 `withHeading` 을 타지 않아 payload 에 한
         글자도 안 나갔다. 칸을 그려 놓고 보내지 않으면 «화면이 거짓말한다».
         🔴 제목은 이미지 «위» 다 — CUSTOM_IMAGE 와 같은 규칙이다(아래에 오면
            그것은 캡션이지 항목 이름이 아니다). 규칙을 두 벌로 만들지 않는다.
         🔴 제목이 없으면(셀러 기본 블록 전부) 지금까지와 완전히 같다. */
      const listHeading = "heading" in block ? block.heading?.trim() : undefined;
      if (listHeading) pendingText.push(listHeading);
      flushText();
      for (const url of images) {
        contents.push({ contentsType: "IMAGE", contentDetails: [{ content: url, detailType: "IMAGE" }] });
      }
    }
  }
  flushText();

  return contents;
}

/** listing.category.candidate.id는 대부분 CartPilot 내부 카테고리 id다 — 실제
 * 쿠팡 숫자 코드로 쓸 수 있는 건 /api/coupang/category-recommend가 만든
 * candidate(isVerifiedPlatformCode: true)를 사용자가 SELECTED/CONFIRMED로
 * 확정했을 때뿐이다. 그 외에는 추측하지 않고 null로 둔다. register 라우트가
 * 카테고리 메타정보(attributes/notices)를 조회할 때도 이 함수로 같은 코드를
 * 얻어야 한다 — buildCoupangPayload 내부와 결과가 어긋나면 안 된다. */
export function resolveVerifiedCategoryCode(category: CategorySelection): number | null {
  const isCategoryConfirmed = category.state === "SELECTED" || category.state === "CONFIRMED";
  const verifiedCandidate =
    isCategoryConfirmed && category.candidate?.isVerifiedPlatformCode ? category.candidate : null;
  return verifiedCandidate ? Number(verifiedCandidate.id) : null;
}

export interface CoupangCategoryAttributeMeta {
  attributeTypeName: string;
  dataType: string;
  inputType: string;
  inputValues: string[];
  /** NUMBER 타입일 때 값에 붙여야 하는 단위(예: "개") — "없음"이면 단위가 없다는
   * 뜻이라 값에 붙이지 않는다(실제 등록 시도로 확인: 단위를 안 붙이면 "유효하지
   * 않은 구매 옵션 값 혹은 단위가 존재합니다"로 거부됨). */
  basicUnit: string;
  required: "MANDATORY" | "OPTIONAL";
}

export interface CoupangCategoryNoticeMeta {
  noticeCategoryName: string;
  noticeCategoryDetailNames: { noticeCategoryDetailName: string; required: "MANDATORY" | "OPTIONAL" }[];
}

export interface CoupangCategoryMeta {
  attributes: CoupangCategoryAttributeMeta[];
  noticeCategories: CoupangCategoryNoticeMeta[];
}

// A-12.3-P0-2(CPO 지시: "상품정보제공고시는 대부분 '전체 상품 상세페이지
// 참조'를 씁니다") — 쿠팡 판매자들이 관용적으로 쓰는 정식 문구로 맞춘다.
const NOTICE_DEFAULT_CONTENT = "전체 상품 상세페이지 참조";

/**
 * COUPANG-REAL-OPTION-01(실측 3회, 2026-09-22) — **구매옵션(attributes)의 자리채움.**
 *
 * 글자는 위와 같지만 «쓰이는 자리» 가 다르다. 위는 상품정보제공고시 내용이고,
 * 이것은 MANDATORY 구매옵션에 채울 실제 값도 쿠팡이 준 허용값도 없을 때 그
 * 자리를 비우지 않기 위한 값이다.
 *
 * 🔴 이 상수를 「그냥 중복」이라고 합치지 마라. 한 번 합쳐져 있었고, 그래서
 * 「고시 문구가 구매옵션에 들어갔다」는 오진으로 이 값을 빼는 수정을 했다가
 * 실제 등록이 「필수 구매 옵션이 존재하지 않습니다」로 죽었다. MANDATORY
 * 구매옵션은 값이 없어도 **자리는 있어야 한다** — 두 정책은 서로 다르고,
 * 한쪽이 바뀔 때 다른 쪽이 말없이 끌려가면 안 된다.
 */
const ATTRIBUTE_FALLBACK_CONTENT = "전체 상품 상세페이지 참조";

// A-12.3-P0-3(CPO 2차 지시: "KC는 DB 저장보다 기본값 우선 — 코드 기본값을
// 먼저 넣고, Seller Profile은 나중에 덮어쓰는 구조가 더 자연스럽다") — 대부분의
// 해외구매대행 상품은 실제로 이 문구에 해당한다. Settings(SellerProfile.
// kcExemptionText)에서 판매자가 다른 문구로 명시적으로 덮어쓰면 그 값이 우선한다
// (아래 buildCoupangCompliance의 `context.kcExemptionText || DEFAULT_KC_EXEMPTION_TEXT`).
// 실제로 KC 인증이 법적으로 필요한 상품은 사용자가 "카테고리 필수 입력" 화면에서
// 이 필드를 직접 다른 값으로 override하면 된다(USER_INPUT이 이 기본값보다 항상
// 먼저 확인됨).
/**
 * 🔴 COUPANG-SEARCH-TAG-LIMIT-01(운영 실측 2027-01-02) — **쿠팡 검색태그는 한 개당 20자 이하다.**
 *
 * 쿠팡 16522023188 이 「검색태그는 20자 이하로 입력해주세요.」로 승인반려됐다. 원인 태그는
 * 「Sergio Tacchini 남성 셔츠」(21자) 하나였다. 등록 API 는 받아 주고 «심사» 에서 반려한다.
 *
 * 🔴 자르지 않고 «뺀다» — 잘린 태그(「Sergio Tacchini 남성 셔」)는 없는 말이 된다.
 * 🔴 글자 수는 코드포인트로 센다(한글·공백 포함 1자).
 */
export const COUPANG_SEARCH_TAG_MAX_LENGTH = 20;

export function isCoupangSearchTagLength(tag: string): boolean {
  return [...tag].length <= COUPANG_SEARCH_TAG_MAX_LENGTH;
}

export function coupangSearchTags(keywords: readonly string[] | null | undefined): string[] {
  return dedupeSellerTagTexts(keywords ?? []).filter(isCoupangSearchTagLength);
}

export const DEFAULT_KC_EXEMPTION_TEXT = "KC마크 없이 구매대행 가능한 품목";

/**
 * 🔴 COUPANG-KC-CHILD-CLAIM-01(CEO 2027-01-02) — **판매자 공통 KC 문구가 성인 상품에
 * 「어린이제품 인증」을 신고하지 않게 한다.**
 *
 * 운영 실측 — Settings 의 KC 문구가 「KC인증 어린이제품 공급자적합성확인」이었고, 그
 * 한 칸이 **모든** 쿠팡 상품에 붙어 성인 남성 폴로(쿠팡 16522023188)에도 그대로
 * 신고됐다. 판매자 공통 설정은 상품을 모른다 — 어린이제품 인증 주장은 «상품의
 * 사실» 이고, 성인 상품에 붙으면 거짓 신고다.
 *
 * 🔴 판정은 **상품 신호 owner(`resolveProductSignals` 의 ageGroup)** 를 쓴다. 여기서
 *    나이를 새로 추정하지 않는다. 그리고 «확실히 성인(adult)» 일 때만 막는다 —
 *    unknown 이면 지금처럼 판매자 문구를 쓴다(모르면 바꾸지 않는다).
 * 🔴 막을 때 지어내지 않는다 — 코드 기본값(구매대행 면제 문구)으로 돌아간다.
 */
export function kcSettingsTextConflictsWithProduct(
  settingsText: string | undefined,
  productAgeGroup: string | undefined,
): boolean {
  if (!settingsText) return false;
  if (productAgeGroup !== "adult") return false;
  return settingsText.includes("어린이");
}

/** 쿠팡 구매옵션/고시정보 이름(예: "패션의류/잡화 사이즈", "색상", "재질")과 원본
 * 데이터(옵션 그룹명 또는 CanonicalProduct 필드)를 동의어로 느슨하게 매칭한다 —
 * 플랫폼마다 이름이 전부 달라서(P0-2 조사) 정확히 일치하는 경우가 드물다. */
const SIZE_SYNONYMS = ["사이즈", "size"];
const COLOR_SYNONYMS = ["색상", "컬러", "color", "colour"];
const MATERIAL_SYNONYMS = ["재질", "소재", "material"];
const COUNTRY_SYNONYMS = ["제조국", "원산지", "country"];
/** Sprint A-2(Auto Fill 매핑 엔진) — CPO가 1차 자동 매핑 대상으로 명시한
 * "브랜드"가 원래 빠져 있었다(구매옵션/고시정보 이름에 "브랜드"가 나오는
 * 카테고리가 있다 — 예: 잡화류). */
const BRAND_SYNONYMS = ["브랜드", "brand"];
/**
 * ════════════════════════════════════════════════════════════════════════════
 * NEXT-04d Phase B-2(CPO 승인, 2026-09-23) — 쿠팡이 «볼 수 있는» 범위
 * ════════════════════════════════════════════════════════════════════════════
 *
 *   CoupangProductInput      이 상품은 무엇인가 + 우리가 어떤 조건으로 파는가
 *   CoupangCommerceBinding   이 상품을 «쿠팡에서» 어떻게 팔 것인가
 *
 * 🔴 둘이 갈라진 이유: 지금까지 쿠팡 빌더는 `product.categoryFieldOverrides`
 * 를 «상품에서 직접» 읽었다. 그 값은 상품의 사실이 아니라 쿠팡 카테고리가
 * 물어본 칸에 셀러가 적어 넣은 답이다 — 쿠팡에만 있는 값이 상품 객체를 타고
 * 빌더로 들어오고 있었다는 뜻이다.
 *
 * 🔴 의미는 한 글자도 바꾸지 않았다(CPO 지시). 값도 여전히 같은 자리에
 * 저장된다. 바뀐 것은 «전달 통로» 뿐이다: 상품이 아니라 binding 으로 온다.
 */
export type CoupangProductInput = MasterProduct & SellingConditions;

/**
 * 쿠팡 채널 바인딩. Phase A 의 `CommerceBinding` 에서 쿠팡이 실제로 쓰는 칸만
 * 가져온다 — 타입을 그쪽에서 끌어오므로 저장 타입이 바뀌면 여기가 따라 깨진다.
 */
export interface CoupangCommerceBinding {
  /** 카테고리 동적 입력폼(구매옵션/고시정보)에 셀러가 직접 채운 값. */
  categoryFieldOverrides?: CommerceBinding["categoryFieldOverrides"];
}

/**
 * 저장된 상품에서 쿠팡 바인딩을 «꺼내는» 한 곳.
 *
 * 🔴 지금은 값이 `CanonicalProduct` 안에 있다(Phase A 조사 그대로). 나중에 그
 * 값이 물리적으로 다른 자리로 옮겨가면 **이 함수 하나만** 바뀐다 — 빌더도
 * 라우트도 그대로다. 그게 통로를 분리하는 이유다.
 */
export function toCoupangBinding(source: Pick<CommerceBinding, "categoryFieldOverrides">): CoupangCommerceBinding {
  return { categoryFieldOverrides: source.categoryFieldOverrides };
}

/** P0 Epic 1/4(Resolver 확장) — color/recommendedAge/manufacturer/careInstructions도
 * material/countryOfOrigin과 같은 패턴으로 matchProductField에 추가한다. COLOR_SYNONYMS는
 * matchOptionValue(옵션 그룹 매칭)에서도 이미 쓰고 있으므로 재사용 — 옵션에 색상 그룹이
 * 있으면 그쪽이 항상 우선(matchOptionValue가 먼저 시도됨)이고, 이건 옵션이 없을 때의
 * 폴백이다. */
const AGE_SYNONYMS = ["사용연령", "연령", "age"];
/** Sprint A-4(작업1) — CPO 실측 보고: "제조사는 Bobo Choses가 있는데 고시정보
 * 제조자에는 안 들어갑니다." 쿠팡 카테고리별로 필드 이름이 "제조자"가 아니라
 * "제조사"인 경우가 있어("제조사".includes("제조자") === false) 동의어 누락으로
 * 매칭이 조용히 실패하고 있었다. */
const MANUFACTURER_SYNONYMS = ["제조자", "제조사", "수입자", "manufacturer"];
const CARE_SYNONYMS = ["세탁방법", "취급방법", "취급시 주의사항", "care"];
/** Sprint A-8(추가 권장사항) — Sprint A-7 실측에서 "품질보증기준"이 상위
 * 블로커 중 하나였다(30건 중 6건). 상품마다 다른 값이 아니라 판매자가 매장
 * 전체에 적용하는 정책 문구인 경우가 대부분이라 SellerProfile 기본값으로
 * 채운다(product.* 필드에는 대응하는 크롤링 값이 애초에 없다). */
const QUALITY_GUARANTEE_SYNONYMS = ["품질보증기준", "품질보증"];
/** KC 인증정보처럼 법적/컴플라이언스 성격이 강한 필드 — 플레이스홀더로 채워지면
 * Compliance Report가 다른 필드보다 무겁게(FAIL 수준으로) 취급해야 한다. */
const COMPLIANCE_CRITICAL_SYNONYMS = ["kc", "인증"];

/* P0-KC-03(CPO 확정, 2026-09-24) — 화면이 「어느 고시 칸이 KC 칸인가」를
   «다시 정하지 않도록» 내보낸다. 이 규칙이 두 벌이 되면, 등록에는 실리는데
   확인 화면에는 안 보이는 칸이 생긴다. */
export function isComplianceCritical(fieldName: string): boolean {
  const lower = fieldName.toLowerCase();
  return COMPLIANCE_CRITICAL_SYNONYMS.some((s) => lower.includes(s));
}

/** Sprint C(Category Resolver) — "필수 항목이 가장 적은 카테고리"를 무조건
 * 고르면 점수는 잘 나오지만, 유아동 상품인데 KC 인증정보가 필요 없는 "기타
 * 재화"로 등록되는 컴플라이언스 리스크가 생긴다(실제 등록 역검증에서 확인된
 * 문제). 상품명에 이 키워드가 있으면 점수가 당장 낮아지더라도(필수 항목이
 * 5개→14개로 늘어난다) "어린이제품" 고시정보 카테고리를 우선한다 — 점수보다
 * 정확도가 우선이라는 원칙. */
const CHILDREN_PRODUCT_KEYWORDS = ["baby", "babies", "kids", "child", "children", "toddler", "infant", "아동", "유아", "키즈"];

function isLikelyChildrenProduct(productName: string): boolean {
  const lower = productName.toLowerCase();
  return CHILDREN_PRODUCT_KEYWORDS.some((k) => lower.includes(k));
}

/** Sprint A-6(KC-free 고시정보 카테고리 선택) — 고시정보 카테고리 "이름"과
 * 상품명에 흔히 나오는 단어를 대조하는 최소한의 표. 확신 없는 매칭으로
 * 엉뚱한 고시정보 템플릿(예: 화장품에 "악기" 템플릿)을 붙이지 않도록, 여기
 * 없는 카테고리 이름은 절대 KC-free 후보로 승격시키지 않는다(안전한
 * 카테고리만 좁게 등록). */
const NOTICE_CATEGORY_NAME_KEYWORDS: Record<string, string[]> = {
  "구두/신발": ["shoe", "sneaker", "boot", "sandal", "loafer", "slip-on", "runner", "trainer"],
  "가방": ["bag", "backpack", "tote", "pouch", "duffle", "duffel", "crossbody", "purse", "handbag"],
  "모자": ["hat", "cap", "beanie", "trucker"],
  "화장품": ["makeup", "cosmetic", "skincare", "lipstick", "serum", "cleanser", "moisturizer", "mascara", "foundation", "powder", "blush"],
};

/** A-12.3-P0-2(CPO 지시: 실측으로 발견된 버그 수정) — 이 선택 로직이
 * `CategoryRequirementsEditor.tsx`에도 독립적으로(더 단순하게, "필드 수 최소"
 * 기준으로만) 복제돼 있었다. 두 곳이 서로 다른 noticeCategory를 고르면
 * 화면에 보이는 입력폼(사용자가 값을 채우는 곳)과 실제 채점 대상
 * (buildCoupangCompliance가 채점하는 곳)이 어긋나서, 사용자가 "인증/허가
 * 사항"에 값을 입력해도 점수가 절대 안 바뀌는 사고가 났다(CP001과 같은 종류
 * — "판정 로직이 여러 곳에 있으면 재발한다"는 이 코드베이스의 원칙을 고시정보
 * 선택에는 아직 안 지켰던 것). 이제 이 함수 하나만 있고, 화면과 서버가 둘 다
 * 이것만 호출한다. */
export function selectCoupangNoticeCategory(
  noticeCategories: CoupangCategoryNoticeMeta[],
  productName: string,
): CoupangCategoryNoticeMeta | undefined {
  // Sprint A-6(CPO 피드백) — "KC가 필요 없는 카테고리부터 실제 등록 성공을
  // 확보하라." 기존엔 필드 개수만 보고 가장 단순한 고시정보 카테고리를 골랐다
  // — 실측 확인: 뷰티 상품에서 "기타 재화"(5개, KC 포함)가 "화장품"(11개, KC
  // 없음)보다 필드가 적다는 이유만으로 선택되면, 필드 수는 줄어도 자동화가
  // 원천적으로 불가능한 KC 항목이 남아버려 오히려 손해다. KC가 아예 없는
  // 대안이 있고 그 이름이 실제 상품명과 관련 있어 보일 때만 그쪽을 우선한다 —
  // 아무 KC-free 카테고리나 골라서(예: "악기") 엉뚱한 고시정보 템플릿을
  // 뷰티 상품에 붙이는 오분류는 만들지 않는다(신뢰할 수 없는 매칭이면 그냥
  // 기존 방식대로 필드 수 기준으로 되돌아간다).
  const noticeCategoryHasMandatoryKc = (c: CoupangCategoryNoticeMeta) =>
    c.noticeCategoryDetailNames.some(
      (d) => d.required === "MANDATORY" && (d.noticeCategoryDetailName.includes("인증") || d.noticeCategoryDetailName.includes("허가")),
    );
  const kcFreeMatch = noticeCategories
    .filter((c) => !noticeCategoryHasMandatoryKc(c))
    .find((c) => {
      const keywords = NOTICE_CATEGORY_NAME_KEYWORDS[c.noticeCategoryName];
      return keywords?.some((k) => productName.toLowerCase().includes(k));
    });
  /* ══ TENNIS-READY-TO-REGISTER-01(측정으로 발견, 2026-09-30) ═══════════════
     🔴 `isLikelyChildrenProduct` 가 어린이 고시를 «올릴» 때만 쓰이고 «내릴» 때는
     쓰이지 않았다. 그래서 아래 fallback(「필드 수 최소」)이 성인 상품에
     어린이제품 고시를 그냥 고를 수 있었다 — 실제로 성인 테니스 원피스 이름으로
     재보니 「어린이제품」이 선택됐다(조사 단계에서 나는 반대로 예측했고, 실행이
     그 예측을 뒤집었다).

     성인 상품에 어린이제품 고시가 붙으면 사용연령 같은 아동 항목이 필수가 되고
     KC/인증 칸이 남아 CP007 로 이어진다. 테니스는 성인이라 «항상» 이 경로다.

     🔴 새 어휘를 만들지 않았다. 이 함수가 이미 가진 두 판정
     (`isLikelyChildrenProduct` · `name.includes("어린이")`)을 «대칭으로» 쓸 뿐이다
     — 올릴 때 쓰는 기준으로 내릴 때도 판단한다.
     🔴 배제했더니 후보가 «하나도» 남지 않으면 예전 그대로 둔다. 고시 카테고리가
     어린이제품 하나뿐인 카테고리에서 undefined 를 돌려주면 그게 더 나쁘다.
     🔴 kcFreeMatch 는 손대지 않았다 — 그쪽은 NOTICE_CATEGORY_NAME_KEYWORDS 에
     이름이 «있어야» 승격되고, 그 표에 어린이 계열이 없어 애초에 못 올라온다. */
  const looksLikeChildrenProduct = isLikelyChildrenProduct(productName);
  const isChildrenNoticeCategory = (c: CoupangCategoryNoticeMeta) => c.noticeCategoryName.includes("어린이");
  const fallbackCandidates = looksLikeChildrenProduct
    ? noticeCategories
    : noticeCategories.filter((c) => !isChildrenNoticeCategory(c));
  const fallbackPool = fallbackCandidates.length > 0 ? fallbackCandidates : noticeCategories;
  const simplestNoticeCategory =
    kcFreeMatch ??
    [...fallbackPool].sort((a, b) => a.noticeCategoryDetailNames.length - b.noticeCategoryDetailNames.length)[0];
  const childrenNoticeCategory = noticeCategories.find(isChildrenNoticeCategory);
  return looksLikeChildrenProduct && childrenNoticeCategory ? childrenNoticeCategory : simplestNoticeCategory;
}

/** 실제 LIVE 등록 실패(2026-08-03, API005) — "사이즈 옵션값은 최대 30자까지만
 * 입력해 주세요." 원본 사이트가 옵션값을 "Kid's Hat 6-12 Years (Large / 56cm)"
 * 처럼 장황하게 쓰는 경우가 흔해서 30자를 넘겼다. 무작정 잘라내면 "6-12 Years
 * (Larg"처럼 단어 중간이 끊기고 정작 핵심 정보(실측 사이즈)가 날아갈 수 있다 —
 * 괄호 안에 실측 사이즈/규격이 있으면(대부분의 사이트가 이 패턴을 쓴다) 그걸
 * 우선 쓰고, 없으면 30자 이내 마지막 단어 경계에서 자른다. */
function truncateAttributeValue(value: string, maxLength = 30): string {
  if (value.length <= maxLength) return value;
  const parenMatch = value.match(/\(([^)]+)\)\s*$/);
  if (parenMatch && parenMatch[1].length > 0 && parenMatch[1].length <= maxLength) {
    return parenMatch[1];
  }
  const cut = value.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;
}

/** 쿠팡 필드 이름(예: "패션의류/잡화 사이즈")이 사이즈/색상 계열 동의어와
 * 매칭되면, 그 이름에 대응하는 CanonicalProduct.optionGroups 그룹(실제 옵션
 * 값 목록)을 찾는다. matchOptionValue(값 하나를 확정하는 용도)와
 * CategoryRequirementsEditor(값을 아직 못 정했을 때 select로 고를 목록을
 * 보여주는 용도) 양쪽이 이 하나의 매칭 규칙만 쓴다 — 매칭 로직이 두 곳에
 *따로 있으면 서버 판단과 화면 판단이 어긋나는 CP001과 같은 문제가 재발한다. */
function findMatchingOptionGroup(
  fieldName: string,
  optionGroups: CanonicalProductOptionGroup[],
): CanonicalProductOptionGroup | undefined {
  const lower = fieldName.toLowerCase();
  const synonyms = SIZE_SYNONYMS.some((s) => lower.includes(s))
    ? SIZE_SYNONYMS
    : COLOR_SYNONYMS.some((s) => lower.includes(s))
      ? COLOR_SYNONYMS
      : null;
  if (!synonyms) return undefined;
  return optionGroups.find((g) => synonyms.some((s) => g.name.toLowerCase().includes(s)));
}

/** Sprint A-2(Auto Fill 완성도) — CategoryRequirementsEditor가 아직 값을 못
 * 정한 사이즈/색상류 필드에 자유 입력 대신 실제 옵션 값 목록으로 select를
 * 보여줄 때 쓴다(타이핑 대신 클릭 한 번). */
export function findMatchingOptionGroupValues(
  fieldName: string,
  optionGroups: CanonicalProductOptionGroup[],
): string[] | undefined {
  return findMatchingOptionGroup(fieldName, optionGroups)?.values;
}

function matchOptionValue(
  fieldName: string,
  optionGroups: CanonicalProductOptionGroup[],
  variant: CanonicalProductVariant | undefined,
): string | undefined {
  const matchedGroup = findMatchingOptionGroup(fieldName, optionGroups);
  if (!matchedGroup) return undefined;
  if (variant) return variant.optionValues[matchedGroup.name];
  // variant가 없는 경우(옵션 조합을 못 뽑아서 단일 item으로 등록되는 상품)라도,
  // 그 옵션 그룹의 실제 값이 하나뿐이면 "지어내는" 게 아니라 "유일하게 가능한
  // 값을 그대로 쓰는" 것이라 안전하다. 값이 여러 개면(어떤 옵션인지 확정할 수
  // 없음) 여기서 고르지 않는다 — findMatchingOptionGroupValues로 실제 후보
  // 목록을 보여주고 사용자가 직접 고르게 한다.
  return matchedGroup.values.length === 1 ? matchedGroup.values[0] : undefined;
}

/** Sprint A-4(작업1) — CPO 실측 보고: "색상에는 Pink가 있는데 쿠팡 Attribute
 * 색상으로 자동 연결이 안 됩니다." matchProductField는 원문 값을 그대로
 * 돌려줬을 뿐 그 값이 쿠팡이 실제로 허용하는 값 목록(attr.inputValues, 대부분
 * 한국어)에 있는지 확인하지 않았다 — "Pink"는 원문에 실제로 있는 값이라
 * PRODUCT_FIELD로 채워졌지만, 쿠팡 색상 속성은 "핑크" 같은 한국어 값만
 * 허용하므로 실제 등록 시점엔 거부될 값이었다. 흔한 색상 영단어만 최소한으로
 * 번역해서 매칭 성공률을 높이고, 사전에 없는 값은 지어내지 않는다. */
const COLOR_TRANSLATIONS: Record<string, string> = {
  pink: "핑크", white: "화이트", black: "블랙", red: "레드", blue: "블루",
  green: "그린", yellow: "옐로우", grey: "그레이", gray: "그레이", brown: "브라운",
  beige: "베이지", navy: "네이비", purple: "퍼플", orange: "오렌지", ivory: "아이보리",
  khaki: "카키", mint: "민트", silver: "실버", gold: "골드", multicolor: "혼합색상",
};

/** candidate(원문에서 뽑은 값)가 attr.inputValues(쿠팡이 실제로 허용하는 값
 * 목록)의 어느 값에 해당하는지 확인한다. inputValues가 비어 있으면(자유 입력
 * 필드) 제약이 없으므로 그대로 통과시킨다. 못 찾으면 undefined — 이 경우
 * 호출자는 "값은 있지만 후보를 못 정했다"는 별도 사유로 처리해야 한다(지어낸
 * 값을 쓰면 안 됨). */
function resolveEnumValue(candidate: string, inputValues: string[]): string | undefined {
  if (inputValues.length === 0) return candidate;
  const normalized = candidate.trim().toLowerCase();
  const exact = inputValues.find((v) => v.toLowerCase() === normalized);
  if (exact) return exact;
  const translated = COLOR_TRANSLATIONS[normalized];
  if (translated) {
    const translatedMatch = inputValues.find((v) => v.includes(translated));
    if (translatedMatch) return translatedMatch;
  }
  /* ══ COUPANG-REAL-OPTION-01 후속(실제 재등록 실패 2026-09-22 11:48) ══

     여기 있던 한 줄은 이랬다:

         inputValues.find((v) => v.includes(normalized) || normalized.includes(v))

     `find` 는 **배열에서 처음 걸리는 것**을 돌려준다. 그래서 쿠팡 신발사이즈
     허용값에 "UK 1" 과 "UK 10" 이 함께 있을 때, 원본 옵션값 두 개가

         "28 EUR (UK 10)" → "UK 1"      ← "UK 10" 이 아니라 «먼저 있는» "UK 1"
         "29 EUR (UK 11)" → "UK 1"

     로 **둘 다 같은 값에 붙었다**. 쿠팡 응답: 「중복된 옵션값이 있습니다.」
     (registration_attempts e6094f66 · API005 · 두 item 의 attributes 가 동일)

     🔴 짧은 쪽이 먼저 걸리는 것은 방향에 따라 의미가 정반대다.

         v ⊇ candidate   후보가 «더 긴 값의 일부» 다(예: "네이비" ⊂ "네이비블루").
                         이때는 후보에 가장 가까운 **가장 짧은** v 가 맞다.

         candidate ⊇ v   후보 안에 허용값이 «들어 있다»(예: "28 EUR (UK 10)" ⊃
                         "UK 1" · "UK 10"). 이때는 가장 구체적인 **가장 긴** v 가
                         맞다 — 짧은 것은 긴 것의 조각일 뿐이다.

     값을 지어내지 않는다. 고르는 후보는 여전히 쿠팡이 준 목록 안의 것뿐이고,
     바뀐 것은 «같은 자격의 후보가 여럿일 때 무엇을 고르는가» 하나다. */
  const superset = inputValues.filter((v) => v.toLowerCase().includes(normalized));
  if (superset.length > 0) {
    return superset.reduce((best, v) => (v.length < best.length ? v : best));
  }
  const subset = inputValues.filter((v) => normalized.includes(v.toLowerCase()));
  if (subset.length > 0) {
    return subset.reduce((best, v) => (v.length > best.length ? v : best));
  }
  return undefined;
}

/** Sprint A-4(작업2 — 미매핑 필드 리포트) — "자동 입력 실패"를 하나로 뭉치지
 * 않고 CPO가 요청한 3가지 이유로 구분한다: 이 함수 이름 자체가 매칭 단계
 * 이름과 대응한다.
 *   NO_RULE  — 쿠팡 필드 이름과 매칭되는 동의어 규칙 자체가 없다(예: 아직
 *              모르는 필드 이름).
 *   NO_VALUE — 동의어는 매칭됐지만(어떤 CartPilot 필드인지는 안다)
 *              CanonicalProduct에 그 필드 값이 비어 있다.
 *   MATCHED  — 동의어도 매칭되고 값도 있다(enum 검증은 호출자가 별도로 한다 —
 *              이 함수는 "원문에 값이 있는가"만 판단한다). */
type ProductFieldMatch =
  | { status: "MATCHED"; value: string }
  | { status: "NO_VALUE" }
  | { status: "NO_RULE" };

function matchProductFieldDetailed(
  fieldName: string,
  productFields: {
    brand?: string;
    material?: string;
    countryOfOrigin?: string;
    color?: string;
    recommendedAge?: string;
    manufacturer?: string;
    careInstructions?: string;
    qualityGuarantee?: string;
  },
): ProductFieldMatch {
  const lower = fieldName.toLowerCase();
  const rules: [string[], string | undefined][] = [
    [BRAND_SYNONYMS, productFields.brand],
    [MATERIAL_SYNONYMS, productFields.material],
    [COUNTRY_SYNONYMS, productFields.countryOfOrigin],
    [COLOR_SYNONYMS, productFields.color],
    [AGE_SYNONYMS, productFields.recommendedAge],
    [MANUFACTURER_SYNONYMS, productFields.manufacturer],
    [CARE_SYNONYMS, productFields.careInstructions],
    [QUALITY_GUARANTEE_SYNONYMS, productFields.qualityGuarantee],
  ];
  for (const [synonyms, value] of rules) {
    if (synonyms.some((s) => lower.includes(s))) {
      return value ? { status: "MATCHED", value } : { status: "NO_VALUE" };
    }
  }
  return { status: "NO_RULE" };
}

/** 값 하나가 어디서 왔는지 — Compliance Report(Sprint B)가 이 출처로 점수를 매긴다.
 * OPTION_MATCH/PRODUCT_FIELD/KNOWN_VALUE/DETERMINISTIC은 전부 "실제 근거가 있는
 * 값"이고, PLACEHOLDER만 "지어내지 않기 위해 넣은 자리표시자"다. */
export type ComplianceFieldSource =
  | "USER_INPUT"
  | "OPTION_MATCH"
  | "PRODUCT_FIELD"
  | "KNOWN_VALUE"
  | "DETERMINISTIC"
  /**
   * 🔴 KC-COUPANG-04 — **판매자가 Settings 에 직접 써 넣은 문구.**
   *
   * 전에는 이것도 `DEFAULT_VALUE` 였다. 그래서 한 라벨이 두 가지 «다른 사실» 을
   * 기록했고, 그 라벨이 화면 문구로 그대로 나가 **판매자가 자기가 쓴 문장을 보며
   * 「따져가가 자동으로 넣은 기본값입니다」를 읽고 있었다**(실측: 최근 13건 전부).
   *
   * 🔴 새 개념이 아니다 — `readiness.ts` 의 `sourceStatus` 는 이미
   * `SETTINGS_DEFAULT` 와 `DEFAULT_VALUE` 를 가르고 있었다. 한 층에서 무너져
   * 있던 구분을 이 층에도 되돌리는 것이다.
   */
  | "SETTINGS_DEFAULT"
  | "DEFAULT_VALUE"
  | "PLACEHOLDER";

export interface ComplianceFieldResult {
  fieldName: string;
  value: string;
  source: ComplianceFieldSource;
  /** KC/인증 관련이라 플레이스홀더면 특히 중요하게(FAIL 수준으로) 취급해야 하는지. */
  critical: boolean;
  /** buildComplianceReport가 requiredAttributeRate/requiredNoticeRate를 나눠
   * 계산할 수 있도록 구매옵션(attribute)인지 고시정보(notice)인지 표시한다. */
  kind: "ATTRIBUTE" | "NOTICE";
  /** Sprint C(Epic 5) — 0~1. 값의 출처별로 고정 배정한다(추측해서 세밀하게
   * 매기지 않는다 — 근거 없는 정밀도는 오히려 신뢰를 떨어뜨린다):
   * KNOWN_VALUE=1(CartPilot이 실제로 아는 값), OPTION_MATCH=0.95(선택된 옵션
   * 값 그대로), DETERMINISTIC=0.9(항상 맞는 고정값), PRODUCT_FIELD=0.8(정규식
   * 등으로 원문에서 뽑은 값 — 패턴이 못 잡는 표기법도 있어 완벽하진 않음),
   * PLACEHOLDER=0.1(자리표시자, 사실상 "모른다"). */
  confidence: number;
  /** Sprint A-4(작업2 — 미매핑 필드 리포트) — source가 PLACEHOLDER일 때만 의미
   * 있다. compliance-report.ts가 이 값으로 "값 없음/규칙 없음/후보 다수" 3가지
   * 사유를 구분해서 보여준다. undefined면 이 필드 자체가 애초에 자동 매핑
   * 대상이 아니었다는 뜻(예: KC 인증정보처럼 사람만 알 수 있는 항목). */
  unmappedReason?: "NO_VALUE" | "NO_RULE" | "ENUM_MISMATCH";
  /**
   * 🔵 REGISTRATION-FIXES-01(실측 2027-01-01 · registration_attempts 2b2a062a) —
   * 쿠팡이 이 값을 «거절한다» 는 것이 확인된 자리표시자.
   * 구매옵션(ATTRIBUTE)에 「전체 상품 상세페이지 참조」를 보내면 쿠팡은
   * 「속성 '색상'의 값 … 맞지 않습니다 | 허용되지 않는 구매옵션 값」으로 거절한다.
   * 🔴 그래서 이 값이 남아 있으면 «등록 가능» 이라고 말하지 않는다(서버 게이트도 막는다).
   */
  channelRejects?: boolean;
}

const FIELD_SOURCE_CONFIDENCE: Record<ComplianceFieldSource, number> = {
  USER_INPUT: 1,
  KNOWN_VALUE: 1,
  OPTION_MATCH: 0.95,
  DETERMINISTIC: 0.9,
  PRODUCT_FIELD: 0.8,
  // CPO 지시(2차 P0 — "KC 기본값을 코드 레벨에서 우선 적용, 015 의존성 제거") —
  // "우리가 대신 채운 관용적 기본값"이라는 뜻으로, 실제로 아는 값(KNOWN_VALUE)도
  // 안전한 고정 규칙(DETERMINISTIC)도 아니지만 근거 없는 추측(PLACEHOLDER)과도
  // 다르다 — 업계 관용 문구를 썼다는 확신은 있지만 상품마다 다를 수 있는 값이라
  // PLACEHOLDER보다는 높고 KNOWN_VALUE보다는 낮게 둔다.
  DEFAULT_VALUE: 0.7,
  /**
   * 🔴 `DEFAULT_VALUE` 와 «같은 0.7» 이다. 판매자가 쓴 문구이니 더 높여야 한다는
   * 주장이 가능하지만, 이 숫자는 Compliance Score 와 화면의 「높음/보통/낮음」에
   * 그대로 들어간다 — 이번 작업의 규칙은 **「라벨은 바뀌지만 행동은 바뀌지
   * 않는다」** 다. 신뢰도 재조정은 근거를 갖춘 뒤 별도로 판단할 일이다.
   */
  SETTINGS_DEFAULT: 0.7,
  PLACEHOLDER: 0.1,
};

/** 카테고리별 필수 고시정보(notices)/구매옵션(attributes)을 채운다. 실제 값을 알 수
 * 없는 필드(제조국/인증사항 등)는 추측해서 지어내지 않고 쿠팡이 넓게 허용하는
 * "상세페이지 참조"를 쓴다 — 연락처처럼 CartPilot이 실제로 갖고 있는 값은 그대로
 * 채운다. noticeCategories가 여러 개면 필수 항목이 가장 적은(=충족하기 가장
 * 단순한) 카테고리를 고른다 — 특정 카테고리를 강제로 골라야 할 근거가 없다.
 * 채운 값마다 출처(attributeResults/noticeResults)도 함께 반환한다 — Compliance
 * Report가 "이 값이 진짜인지 자리표시자인지"를 판단하는 데 쓴다.
 *
 * Sprint A-2(Auto Fill 매핑 엔진) — 필드마다 각자 규칙을 만들지 않고, 모든
 * attribute/notice가 아래 하나의 우선순위를 그대로 통과한다(CPO 요구사항:
 * "필드별 규칙이 제각각 생기면 유지보수가 어렵다"). 이 함수 안의
 * .map() 블록 두 개(attribute용/notice용)가 실제 구현이고, 이 순서를
 * 벗어나는 매칭은 없다:
 *
 *   1. USER_INPUT      — context.userOverrides (CPO가 부른 "Category Override"와
 *                         같은 것 — 화면에서 사람이 직접 채운 값이라는 뜻으로,
 *                         이 함수 안에서는 한 이름(USER_INPUT)만 쓴다.)
 *   2. VARIANT          — matchOptionValue: 선택된 옵션 조합(variant)의 실제 값.
 *                         소스 이름은 OPTION_MATCH.
 *   3. CANONICAL_PRODUCT — matchProductField: CanonicalProduct 필드(브랜드/재질/
 *                         제조국/색상/사용연령/제조자/세탁방법). 이 필드들 자체는
 *                         크롤러(Extractor)가 원문에서 뽑았거나 Resolver(P0 Epic 1/4)가
 *                         정규식/휴리스틱으로 뽑은 값이다 — 소스 이름은 PRODUCT_FIELD.
 *   4. KNOWN_VALUE       — 품명/연락처처럼 CartPilot이 문자 그대로 이미 들고 있는 값.
 *   5. DETERMINISTIC     — NUMBER 타입 기본값("1개") · 허용값 목록의 첫 값처럼
 *                         "항상 맞는 규칙"으로 정하는 값(실제로 아는 값은 아니다).
 *   6. AI                — 아직 없다. 크롤링/정규식으로 못 찾은 값을 LLM이 추론해서
 *                         채우는 단계인데, 근거 없이 지어낸 값을 컴플라이언스 필드에
 *                         넣는 건 이 코드베이스의 "지어내지 않는다" 원칙과 정면으로
 *                         충돌한다(NOTICE_DEFAULT_CONTENT 주석 참고) — 이번 스프린트
 *                         범위에서 의도적으로 제외했다. 필요해지면 낮은 confidence로
 *                         별도 소스("AI_INFERRED")를 추가하고 반드시 사용자 확인을
 *                         거치게 해야 한다.
 *   7. EMPTY(PLACEHOLDER) — 아무것도 못 찾은 경우. 화면에서 빨간 "*"로 표시되고
 *                         사용자 입력을 요청한다.
 *
 * KC 인증번호/인증기관은 이 매핑에서 의도적으로 제외한다 — CartPilot이 원본
 * 사이트에서도, 판매자 기본값으로도 대신할 수 없는(상품/인증기관마다 실제로
 * 다른) 정보다. 수입자/A-S 연락처/품질보증기준은 Sprint A-8부터 예외다 —
 * 원본 사이트에서는 알 수 없는 게 맞지만, 상품마다 다른 게 아니라 판매자
 * 본인이 어차피 반복 입력할 상수라서 SellerProfile 기본값(context.manufacturer/
 * qualityGuarantee, context.contactNumber는 기존부터 있었음)으로 대신 채운다. */
/** 🔵 COUPANG-GTIN-01 — 쿠팡 카테고리 메타의 바코드 속성 이름(운영 메타 실측 69698). */
export const COUPANG_GTIN_ATTRIBUTE = "Global Trade Item Number";

export function buildCoupangCompliance(
  categoryMeta: CoupangCategoryMeta | null | undefined,
  context: {
    productName: string;
    contactNumber: string;
    brand?: string;
    material?: string;
    countryOfOrigin?: string;
    color?: string;
    recommendedAge?: string;
    manufacturer?: string;
    careInstructions?: string;
    qualityGuarantee?: string;
    /** P0(Category Meta -> 동적 입력폼) — 사용자가 등록 전 화면에서 직접 채운
     * 구매옵션/고시정보 값. attributeTypeName 또는 noticeCategoryDetailName을
     * 키로 쓴다(둘이 이름이 겹칠 일은 실무상 없다 — 겹치면 attribute가 먼저
     * 매칭된다). 사람이 직접 입력한 값이라 다른 어떤 자동 매칭보다 우선한다. */
    userOverrides?: Record<string, string>;
    /** A-12.3-P0-2(CPO 지시) — SellerProfile.kcExemptionText. 판매자가
     * Settings에서 명시적으로 켠 경우에만(빈 문자열이 아닐 때만) KC/인증
     * 이름이 매칭된 고시정보 필드의 PLACEHOLDER 대신 쓴다. */
    kcExemptionText?: string;
    /** 🔴 COUPANG-KC-CHILD-CLAIM-01 — `resolveProductSignals(product).ageGroup`.
     * 두 호출부(등록·미리보기)가 «같은» owner 로 채워야 화면과 payload 가 같다. */
    productAgeGroup?: string;
  },
  variantContext: { optionGroups: CanonicalProductOptionGroup[]; variant?: CanonicalProductVariant } = {
    optionGroups: [],
  },
): {
  attributes: CoupangItemAttribute[];
  notices: CoupangItemNotice[];
  attributeResults: ComplianceFieldResult[];
  noticeResults: ComplianceFieldResult[];
} {
  if (!categoryMeta) return { attributes: [], notices: [], attributeResults: [], noticeResults: [] };

  const attributeResults: ComplianceFieldResult[] = categoryMeta.attributes
    .filter((attr) => attr.required === "MANDATORY")
    .map((attr) => {
      const userOverride = context.userOverrides?.[attr.attributeTypeName];
      if (userOverride) {
        return {
          fieldName: attr.attributeTypeName,
          value: userOverride,
          source: "USER_INPUT" as const,
          critical: false,
          kind: "ATTRIBUTE" as const,
        };
      }
      const optionValue = matchOptionValue(attr.attributeTypeName, variantContext.optionGroups, variantContext.variant);
      if (optionValue) {
        /* ══ COUPANG-REAL-OPTION-01 ㈁(CEO 확정, 2026-09-22) ══
           원본 옵션값도 «쿠팡이 허용하는 값인가» 를 한 번 거친다.

           바로 아래 형제 경로(matchProductFieldDetailed)는 Sprint A-4 에서
           이미 이 검증을 받았다 — 그때 CPO 실측이 「색상에 Pink 가 있는데
           쿠팡 색상으로 연결이 안 됩니다」였고, 원인은 «원문 값을 그대로
           돌려줬을 뿐 쿠팡이 허용하는 값 목록에 있는지 확인하지 않은 것»
           이었다(L759 주석). 같은 수정이 이 경로에는 들어오지 않았다.

           🔴 값을 바꾸지 않는다. resolveEnumValue 는 inputValues 가 비어
           있으면(= 자유 입력 속성) 받은 값을 «그대로» 돌려준다(L779). 그래서
           "28 EUR (UK 10)" 같은 원본 옵션값은 한 글자도 달라지지 않는다.
           허용 목록이 «있는데» 거기 없는 값일 때만 여기서 멈추고, 아래
           단계들이 이어서 답을 찾는다 — 우리가 지어내지 않는다. */
        const resolved = resolveEnumValue(optionValue, attr.inputValues);
        if (resolved) {
          return {
            fieldName: attr.attributeTypeName,
            value: resolved,
            source: "OPTION_MATCH" as const,
            critical: false,
            kind: "ATTRIBUTE" as const,
          };
        }
      }
      const fieldMatch = matchProductFieldDetailed(attr.attributeTypeName, context);
      if (fieldMatch.status === "MATCHED") {
        const resolvedValue = resolveEnumValue(fieldMatch.value, attr.inputValues);
        if (resolvedValue) {
          return {
            fieldName: attr.attributeTypeName,
            value: resolvedValue,
            source: "PRODUCT_FIELD" as const,
            critical: false,
            kind: "ATTRIBUTE" as const,
          };
        }
        // 원문에 값은 실제로 있지만("Pink") 쿠팡이 요구하는 값 목록(한국어
        // enum) 어디에도 대응시키지 못했다 — 지어내서 넣지 않고, "후보 다수"
        // 사유로 사람이 직접 고르게 한다.
      }
      if (attr.dataType === "NUMBER") {
        const unit = attr.basicUnit && attr.basicUnit !== "없음" ? attr.basicUnit : "";
        return {
          fieldName: attr.attributeTypeName,
          value: `1${unit}`,
          source: "DETERMINISTIC" as const,
          critical: false,
          kind: "ATTRIBUTE" as const,
        };
      }
      // Sprint A-4(작업5 — Readiness 재보정) — inputValues가 2개 이상이면
      // "첫 값을 자동으로 고르는" 건 실제로는 모르면서 찍는 것과 같다(예:
      // 색상 후보가 10개인데 그중 임의로 하나를 골라 "자동 채움"이라고
      // 표시하면 점수가 실제보다 부풀려진다). 후보가 정확히 1개뿐이라 고를
      // 여지가 없을 때만 안전하게 DETERMINISTIC으로 채운다.
      if (attr.inputValues.length === 1) {
        return {
          fieldName: attr.attributeTypeName,
          value: attr.inputValues[0],
          source: "DETERMINISTIC" as const,
          critical: false,
          kind: "ATTRIBUTE" as const,
        };
      }
      const unmappedReason: ComplianceFieldResult["unmappedReason"] =
        fieldMatch.status === "MATCHED" ? "ENUM_MISMATCH" : fieldMatch.status === "NO_VALUE" ? "NO_VALUE" : "NO_RULE";
      /* ══ COUPANG-REAL-OPTION-01 ㈀ 철회(실측 3회로 반증됨, 2026-09-22) ══

         한때 이 자리에서 `?? NOTICE_DEFAULT_CONTENT` 를 «빼» 봤다. 그 상수가
         L583 에서 스스로 «상품정보제공고시» 용이라고 말하고 있었고, 첫 실패의
         payload 에 그 문구가 구매옵션으로 들어가 있었기 때문이다.

         🔴 **틀렸다.** 실제 쿠팡 LIVE 응답 세 번이 그것을 반증했다.

           1차 a7572b88  색상="전체 상품 상세페이지 참조" · 신발사이즈="28 EUR (UK 10)"
                         → "허용되지 않는 구매옵션 값이 입력되었습니다."
           2차 e6094f66  색상 «없음» · 신발사이즈="UK 1"/"UK 1"
                         → "중복된 옵션값이 있습니다."
           3차           색상 «없음» · 신발사이즈="UK 10"/"UK 11"
                         → "필수 구매 옵션(미입력시 등록/노출 제한) 존재하지 않습니다."

         3차가 결론이다. 신발사이즈가 유효해지고 서로 달라진 «뒤에» 남은 오류는
         색상을 **보내지 않은 것** 이었다. 즉 1차의 진범은 신발사이즈 하나였고,
         자리채움 문구는 무고했다. MANDATORY 구매옵션은 «값이 없어도 자리는
         있어야» 한다 — 빼면 쿠팡이 없다고 거절한다.

         그래서 문구를 되돌린다. 다만 이름을 갈라 둔다: 같은 글자지만 이건
         고시정보 문구가 아니라 «구매옵션 자리채움» 이다. 한쪽 정책이 바뀔 때
         다른 쪽이 말없이 끌려가지 않게 하려는 것뿐이고, 나가는 값은 처음과
         **한 글자도 다르지 않다**.

         🔴 남는 문제는 그대로 남는다. 이 값은 conf 0.1 짜리 자리채움인데 화면은
         「확인 필요 0개」라고 말한다 — 별도 P1(docs/tech-debt-register.md). */
      return {
        fieldName: attr.attributeTypeName,
        value: attr.inputValues[0] ?? ATTRIBUTE_FALLBACK_CONTENT,
        source: "PLACEHOLDER" as const,
        critical: isComplianceCritical(attr.attributeTypeName),
        kind: "ATTRIBUTE" as const,
        unmappedReason,
        ...(attr.inputValues[0] === undefined ? { channelRejects: true } : {}),
      };
    })
    .map((r) => ({ ...r, confidence: FIELD_SOURCE_CONFIDENCE[r.source] }));
  const attributes: CoupangItemAttribute[] = attributeResults
    // 빈 값은 보내지 않는다. 위 사다리가 전부 값을 채우므로 평소에는 아무것도
    // 걸러지지 않지만, 누군가 빈 문자열을 흘리면 쿠팡까지 가기 전에 멈춘다.
    .filter((r) => r.value.trim().length > 0)
    .map((r) => ({
      attributeTypeName: r.fieldName,
      attributeValueName: truncateAttributeValue(r.value),
    }));
  /* 🔵 COUPANG-GTIN-01(CEO 2027-01-02) — 쿠팡이 «일부 브랜드» 에 MPN/GTIN 을 요구한다(실측: 윌슨 폴로
     「MPN/GTIN 속성이 누락되었거나 유효하지 않습니다」). 그 속성은 카테고리 메타에 OPTIONAL 로만 실려
     위 MANDATORY 사다리를 타지 않는다. 🔴 카테고리가 그 속성을 «갖고» 있고 원본에서 읽은 바코드가
     «있을» 때만 싣는다 — 값을 지어내지 않는다. */
  const gtinAttr = categoryMeta.attributes.find((attr) => attr.attributeTypeName === COUPANG_GTIN_ATTRIBUTE);
  const gtin = variantContext.variant?.gtin?.trim();
  if (gtinAttr && gtin && !attributes.some((a) => a.attributeTypeName === COUPANG_GTIN_ATTRIBUTE)) {
    attributes.push({ attributeTypeName: COUPANG_GTIN_ATTRIBUTE, attributeValueName: gtin });
  }

  const chosenNoticeCategory = selectCoupangNoticeCategory(categoryMeta.noticeCategories, context.productName);

  const KNOWN_NOTICE_VALUES: Record<string, string> = {
    "품명 및 모델명": context.productName,
    "품명": context.productName,
    "소비자상담 관련 전화번호": context.contactNumber,
    "A/S 책임자와 전화번호": context.contactNumber,
  };

  const noticeResults: ComplianceFieldResult[] = chosenNoticeCategory
    ? chosenNoticeCategory.noticeCategoryDetailNames
        .filter((detail) => detail.required === "MANDATORY")
        .map((detail) => {
          const userOverride = context.userOverrides?.[detail.noticeCategoryDetailName];
          if (userOverride) {
            return {
              fieldName: detail.noticeCategoryDetailName,
              value: userOverride,
              source: "USER_INPUT" as const,
              critical: false,
              kind: "NOTICE" as const,
            };
          }
          const known = KNOWN_NOTICE_VALUES[detail.noticeCategoryDetailName];
          if (known) {
            return {
              fieldName: detail.noticeCategoryDetailName,
              value: known,
              source: "KNOWN_VALUE" as const,
              critical: false,
              kind: "NOTICE" as const,
            };
          }
          const fieldMatch = matchProductFieldDetailed(detail.noticeCategoryDetailName, context);
          if (fieldMatch.status === "MATCHED") {
            return {
              fieldName: detail.noticeCategoryDetailName,
              value: fieldMatch.value,
              source: "PRODUCT_FIELD" as const,
              critical: false,
              kind: "NOTICE" as const,
            };
          }
          // A-12.3-P0-3(CPO 2차 지시 — "KC는 DB 저장보다 기본값 우선": 코드
          // 기본값 → Seller Profile 있으면 우선 → 상품별 Override 순서) —
          // Settings에서 판매자가 직접 설정한 문구가 있으면 그걸 쓰고, 없으면
          // 대부분의 해외구매대행 상품에 실제로 해당되는 코드 레벨 기본값을
          // 쓴다. 015 마이그레이션(Settings 저장)이 아직 안 돌아도 이 기본값
          // 하나만으로 KC 블로커가 즉시 풀린다 — Settings는 나중에 이 기본값을
          // "덮어쓰는" 선택적 상위 레이어일 뿐, 전제조건이 아니다.
          if (isComplianceCritical(detail.noticeCategoryDetailName)) {
            /* 🔴 KC-COUPANG-04 — **값은 한 글자도 바뀌지 않는다.** `||` 의 판정도
               그대로다(공백 문자열이 truthy 인 것까지 포함 — 그 경로를 쿠팡이
               어떻게 다루는지 재 본 적이 없어 «판정 없이 고치지 않는다»).
               바뀌는 것은 「누가 이 문장을 넣었는가」를 기록하는 이름뿐이다. */
            /* 🔴 COUPANG-KC-CHILD-CLAIM-01 — 성인 상품에 「어린이제품」 인증 주장을 싣지 않는다. */
            const fromSellerSettings = kcSettingsTextConflictsWithProduct(
              context.kcExemptionText,
              context.productAgeGroup,
            )
              ? undefined
              : context.kcExemptionText;
            return {
              fieldName: detail.noticeCategoryDetailName,
              value: fromSellerSettings || DEFAULT_KC_EXEMPTION_TEXT,
              source: (fromSellerSettings
                ? "SETTINGS_DEFAULT"
                : "DEFAULT_VALUE") as ComplianceFieldSource,
              critical: false,
              kind: "NOTICE" as const,
            };
          }
          const noticeUnmappedReason: ComplianceFieldResult["unmappedReason"] =
            fieldMatch.status === "NO_VALUE" ? "NO_VALUE" : "NO_RULE";
          // A-12.3-P0-3(CPO 2차 지시 — "상품정보제공고시도 기본값으로 자동
          // 입력") — 대부분 "전체 상품 상세페이지 참조"를 그대로 쓰므로
          // PLACEHOLDER(사람 입력 필요)가 아니라 DEFAULT_VALUE(자동 적용됨,
          // 등록을 막지 않음)로 채운다 — 근거 없이 지어낸 값이 아니라 업계
          // 관용 문구를 그대로 쓰는 것이므로 KC 기본값과 같은 신뢰 수준이다.
          return {
            fieldName: detail.noticeCategoryDetailName,
            value: NOTICE_DEFAULT_CONTENT,
            source: "DEFAULT_VALUE" as const,
            critical: false,
            kind: "NOTICE" as const,
            unmappedReason: noticeUnmappedReason,
          };
        })
        .map((r) => ({ ...r, confidence: FIELD_SOURCE_CONFIDENCE[r.source] }))
    : [];
  const notices: CoupangItemNotice[] = chosenNoticeCategory
    ? noticeResults.map((r) => ({
        noticeCategoryName: chosenNoticeCategory.noticeCategoryName,
        noticeCategoryDetailName: r.fieldName,
        content: r.value,
      }))
    : [];

  return { attributes, notices, attributeResults, noticeResults };
}

/** item 하나(옵션 조합 하나)를 만든다 — variant가 있으면 그 옵션 조합 전용
 * itemName/가격/SKU/재고/구매옵션값을 쓰고, 없으면(옵션 없는 상품, 또는 아직
 * variant를 못 뽑는 소스) 상품 전체 값을 그대로 쓴다(기존 동작과 100% 동일). */
function buildCoupangItem(args: {
  product: CoupangProductInput;
  /** NEXT-04d Phase B-2 — 쿠팡 채널값은 상품이 아니라 여기로 온다. */
  binding: CoupangCommerceBinding;
  listing: ListingModel;
  sellerConfig: CoupangSellerConfig;
  categoryMeta?: CoupangCategoryMeta | null;
  images: CoupangItemImage[];
  contents: CoupangItemContent[];
  optionGroups: CanonicalProductOptionGroup[];
  variant?: CanonicalProductVariant;
  /** Sprint A-12(작업4 — CPO 지시: "제조자/원산지 우선순위: 상품추출 >
   * 브랜드기본값 > Seller기본값 > 사용자입력") — sellerConfig보다 먼저
   * 확인하는 중간 단계. product.brand.value로 미리 조회해서 넘겨받는다
   * (build-payload.ts는 DB에 접근하지 않는다 — register/route.ts 등 호출부의
   * 책임). */
  brandProfile?: { countryOfOrigin: string; manufacturer: string } | null;
  /** 🔴 PIVOT NEXT-04c-2 — 제조사 «판정 결과» 를 받는다(다시 정하지 않는다).
   *  최상위 `manufacture` 와 고시정보 「제조자(수입자)」는 «다른 칸» 이지만
   *  같은 판정을 쓴다. 여기서 한 번 더 계산하면 두 칸이 갈릴 수 있고, 그게
   *  P0 에서 실제로 일어난 일이다(한쪽은 값을, 한쪽은 출처를 봤다). */
  manufacture?: string;
  /** 🔴 S2-① — 기본가(`listing.priceKrw`)를 환산할 때 쓴 **그 환율표**. 옵션 차액도
   *  같은 표로 환산해야 기본가와 옵션가의 기준이 어긋나지 않는다. */
  liveRates?: Record<string, number>;
}): { item: CoupangItem; complianceResults: ComplianceFieldResult[] } {
  const {
    product,
    listing,
    sellerConfig,
    categoryMeta,
    images,
    contents,
    optionGroups,
    variant,
    brandProfile,
    manufacture,
    binding,
    liveRates,
  } = args;

  const compliance = buildCoupangCompliance(
    categoryMeta,
    {
      productName: listing.title,
      contactNumber: sellerConfig.asContactNumber || sellerConfig.companyContactNumber,
      brand: product.brand.value || undefined,
      material: product.material.value || undefined,
      // Sprint A-12(작업3) — 우선순위: 상품 추출값 > 브랜드 프로필 > Seller
      // 기본값. 브랜드 프로필이 없거나 값이 비어 있으면 자동으로 다음 단계로
      // 넘어간다(빈 문자열은 falsy라 || 체인이 그대로 스킵한다).
      countryOfOrigin:
        /* ══ COMMERCE-COMMON-WIRE-01 ══════════════════════════════════════
           이 한 줄이 원산지 사다리였다. 같은 사다리가 스마트스토어
           (naver/_lib/resolve-context.ts:141)에도 «따로» 쓰여 있었다 — 한쪽만
           고치면 두 채널이 갈라진다. 이제 Common 하나를 본다.
           🔴 순서는 바꾸지 않았다(상품 → 브랜드 → 판매자). 결과가 같아야 한다. */
        resolveCommonOrigin({
          product: { value: product.countryOfOrigin.value, source: product.countryOfOrigin.source },
          brandDefault: brandProfile?.countryOfOrigin,
          sellerDefault: sellerConfig.defaultCountryOfOrigin,
        }).value ?? undefined,
      color: product.color.value || undefined,
      recommendedAge: product.recommendedAge.value || undefined,
      // Sprint A-8(추가 권장사항) — 원본 사이트에서 크롤링한 값이 있으면
      // 그게 우선(상품 Override > 브랜드 프로필 > SellerProfile). Sprint A-7
      // 실측에서 이 필드가 30건 중 30건을 막았는데, 대부분 상품마다 다른
      // 정보가 아니라 브랜드 또는 판매자 본인의 사업자 정보였다.
      /* 🔴 PIVOT NEXT-04c-2 — 3커머스 공통 규칙: 실제 제조사 → 브랜드명 → 확인 필요.
         판매 사업자(sellerConfig.manufacturer)가 «사라졌다» — 판매자라는 이유만으로
         제조자가 되지 않는다. 최상위 manufacture 와 «같은 값» 을 쓴다.

         🔴 「상세페이지 참조」를 고른 상품은 여기서도 비어 있어야 한다. 값을
         채우면 셀러가 참조로 등록하기로 한 칸에 브랜드명이 박힌다. 판정이
         한 곳이라 그 규칙이 두 칸에 자동으로 같이 걸린다. */
      manufacturer: manufacture,
      careInstructions: product.careInstructions.value || undefined,
      qualityGuarantee: sellerConfig.qualityGuarantee || undefined,
      /* 🔴 NEXT-04d Phase B-2 — 예전에는 `product.categoryFieldOverrides` 였다.
         같은 값이지만 «상품에서» 가 아니라 «바인딩에서» 온다. 이제 상품 타입에는
         그 칸이 없어서 예전 방식으로 되돌리면 컴파일이 멈춘다. */
      userOverrides: binding.categoryFieldOverrides,
      kcExemptionText: sellerConfig.kcExemptionText || undefined,
      productAgeGroup: resolveProductSignals(product).ageGroup,
    },
    { optionGroups, variant },
  );

  const optionSuffix = variant ? Object.values(variant.optionValues).join(", ") : "";
  const itemName = optionSuffix ? `${listing.title} - ${optionSuffix}` : listing.title;

  // Sprint A-4(CPO 지시 — 발견된 버그 수정) — 이전 로직은 두 가지로 갈라져
  // 둘 다 틀렸다: (1) priceOverrideKrw가 없을 때는 variant 원본가를 마진
  // 없이 그냥 환산해서 썼고(사용자가 나중에 확정할 마진/수수료가 반영 안
  // 됨), (2) priceOverrideKrw가 있을 때는 반대로 variant 가격 차이를 통째로
  // 무시하고 모든 옵션에 똑같은 salePrice를 넣었다(옵션별 가격 차별화가
  // 완전히 사라짐). computeVariantFinalPriceKrw 하나로 통일한다 — 항상
  // listing.priceKrw(이미 priceOverrideKrw ?? 추정 마진판매가로 정해진 값)를
  // 기준으로, variant 원본가 차이만 환산해서 더한다(마진 재적용 없음,
  // Naver build-payload.ts와 동일한 계산).
  const variantPriceResult = variant?.price
    ? computeVariantFinalPriceKrw(
        { amount: product.price.value.amount, currency: product.price.value.currency, finalKrw: listing.priceKrw },
        { amount: variant.price.amount, currency: variant.price.currency, mode: variant.priceMode },
        liveRates,
      )
    : { finalKrw: listing.priceKrw, applied: false, reason: "NO_VARIANT_PRICE" as const };
  /* 🔴 S2-① — finalKrw === null 은 «환율을 몰라 옵션가를 계산하지 못했다»는 뜻이다.
     쿠팡 스키마는 가격을 비울 수 없으므로 기본가로 자리끼우고, 그 사실을
     priceUnresolvedReason 에 실어 보낸다 — validateCoupangPricing() 이 그것을 보고
     PRICE_UNRESOLVED 로 막는다(register/route.ts:735 → CP008 FAILED · 실제 쿠팡 API
     호출 «전»에 끊긴다). 🔴 이 폴백값을 「옵션 판매가」라고 부르지 않는다. */
  const priceUnresolvedReason: VariantPriceUnresolvedReason | undefined =
    variantPriceResult.finalKrw == null ? (variantPriceResult.reason ?? "RATE_UNAVAILABLE") : undefined;
  const priceKrw = variantPriceResult.finalKrw ?? listing.priceKrw;

  const item: CoupangItem = {
    itemName,
    originalPrice: priceKrw,
    salePrice: priceKrw,
    priceUnresolvedReason,
    /* ══ 장기 스프린트 S-11(CEO 지시, 2026-09-26) — 상품코드가 «사라지고» 있었다 ══

       `variant?.sku` 하나만 봤다. 옵션 없는 단품에는 variant 가 없으므로
       판매자 상품코드가 쿠팡에 **아예 나가지 않았다** — 바로 아래 재고는
       이미 상품 값으로 폴백하고 있는데 이 줄만 빠져 있었다.

       🔴 다른 두 채널은 이미 상품 값을 쓴다(네이버 sellerManagementCode ·
       롯데ON eitmNo). 쿠팡만 단품에서 비는 것은 「한 번 확보한 정보를 다음
       단계에서 잃는다」는 이번 스프린트의 표적 그 자체다.

       🔴 sku 를 «모델명» 으로 옮기지 않는다 — 그건 다른 개념이다(S-11 원칙). */
    externalVendorSku: variant?.sku ?? (product.sku.value.trim() || undefined),
    // variant.stockQuantity가 없으면(재고 추적 안 하는 매장, 또는 옵션 없는
    // 상품) 상품 전체 기본 재고로 폴백한다.
    /* 🔴 S-17 — 단품 폴백이 product.stockQuantity.value 였다. 그 값은 사실상
       언제나 999(파이프라인 DEFAULT)라 «모른다» 는 뜻인데 재고 999개로
       나갔다. 해석은 shared/source-stock 한 곳에서만 한다. */
    /* 🔴 P5.6 FINAL(CPO FAIL ①) — `payloadStockQuantity` 는 모르면 999 를 돌려준다.
       옵션별 자리에서는 그 폴백을 쓰지 않는다 — variantStockForPayload 가
       실측 → 상품 실측 → null 로 내려가고, null 은 호출부가 다룬다. */
    maximumBuyCount: variantStockWithSellerDefault(product, variant) ?? payloadStockQuantity(product),
    maximumBuyForPerson: 0,
    // 0을 보내면 실제 쿠팡 API가 "최소 1이상 입력해야 합니다"로 거부한다(실제
    // 등록 시도로 확인) — maximumBuyForPerson(1인당 최대구매수량)이 0(무제한)
    // 이어도 기간 필드 자체는 항상 1 이상이어야 한다.
    maximumBuyForPersonPeriod: 1,
    // Sprint A-8(작업1/5) — 판매자가 SellerProfile에 실제 출고 소요일을
    // 설정했으면 그 값을 쓴다. 없으면 기존처럼 "해외 URL 소싱이라 국내 사입
    // 대비 오래 걸린다"는 보수적 기본값(7일)으로 폴백한다.
    outboundShippingTimeDay: sellerConfig.outboundLeadTimeDays ?? 7,
    unitCount: 1,
    adultOnly: "EVERYONE",
    taxType: "TAX",
    parallelImported: "NOT_PARALLEL_IMPORTED",
    // CartPilot이 등록하는 상품은 정의상 전부 해외 URL에서 소싱한 것이다 —
    // 이전에는 이 값이 반대(NOT_OVERSEAS_PURCHASED)로 고정되어 있었다
    // (docs/coupang-registration-requirements-audit.md 참고).
    overseasPurchased: "OVERSEAS_PURCHASED",
    // deliveryMethod가 AGENT_BUY(해외구매대행)면 쿠팡 공식 문서가 명시적으로
    // "product PCC must be entered as true"라고 요구한다 — 구매자가 개인
    // 통관고유부호를 입력해야 하는 상품이라는 뜻이다.
    pccNeeded: true,
    images,
    attributes: compliance.attributes,
    notices: compliance.notices,
    contents,
    /* ━━ 🔴 P5.6 P1-6(CEO 실측, 2026-10-09) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
       여기에 들어가던 것은 «태그가 아니라 옵션 이름» 이었다(listing.options 는
       옵션 축 이름 목록이다 — "사이즈" 같은 값). 검색태그 자리에 옵션 축 이름을
       보내면 쿠팡 검색에 쓸모없는 말이 올라간다.

       🔴 기존 가드는 「바꾸면 빈 배열이 나간다」는 이유로 이 연결을 묶어 뒀다.
          그 전제는 «태그를 채우는 유일한 경로(AI 콘텐츠 탭)가 disabled» 라는
          것이었고, 같은 커밋에서 그 탭을 열었으므로 전제가 바뀌었다.
       🔴 그래도 «비면 옵션 이름으로 되돌리지 않는다». 태그가 없으면 빈 배열이
          맞다 — 없는 것을 다른 것으로 채우는 것이 이 저장소가 반복해 고친 실수다. */
    /* 🔴 P5.6 실측 — 네이버와 «같은» 결함이었다(trim 만 하고 중복을 안 걷는다).
       운영 빌더 probe 에서 「수입원피스」가 두 번 나갔다. 규칙을 공용 함수
       하나로 모은다 — 채널마다 다른 개수가 나가지 않게. */
    searchTags: dedupeSellerTagTexts(product.keywords.value).filter(isCoupangSearchTagLength),
  };

  return {
    item,
    complianceResults: [...compliance.attributeResults, ...compliance.noticeResults],
  };
}

export function buildCoupangPayload(
  product: CoupangProductInput,
  listing: ListingModel,
  options: {
    /** 🔴 S2-① — 기본가를 환산할 때 쓴 **그 환율표**를 옵션 차액 환산에도 그대로
     *  넘긴다(롯데ON 과 같은 모양 · lotteon/build-payload.ts:197).
     *  🟡 아직 운영 route 가 채우지 않는다(= 고정표 폴백 · 기존 동작 불변) —
     *     그 배선은 S2 ④(route·client)로 남아 있다. */
    liveRates?: Record<string, number>;
    sellerConfig?: CoupangSellerConfig;
    descriptionTemplate?: CoupangDescriptionTemplate;
    categoryMeta?: CoupangCategoryMeta | null;
    /** Brand Search API로 찾은 Wing 등록 브랜드 — 있으면 listing.brand(원본 추출
     * 브랜드 문자열) 대신 이 이름과 brandId를 함께 보낸다. */
    resolvedBrand?: { brandId: string; brandName: string } | null;
    /** Sprint A-12(작업4) — product.brand.value로 미리 조회해둔 브랜드 프로필. */
    brandProfile?: { countryOfOrigin: string; manufacturer: string; brandIntro?: string | null } | null;
    /** Detail Page Editor(2026-08-04) — 있으면 이 순서로 contents를 조립한다
     * (assembleContentsFromBlocks). 없으면 바로 아래의 기존 하드코딩 로직을
     * 그대로 쓴다 — 에디터를 한 번도 안 연 세션은 오늘과 100% 동일하게
     * 동작해야 한다(회귀 없음). */
    detailBlocks?: DetailPageBlock[];
    /**
     * NEXT-04d Phase B-2 — 쿠팡 채널 바인딩.
     *
     * 🔴 **필수다.** optional 로 두면 호출부가 빠뜨렸을 때 셀러가 화면에서 채운
     * 구매옵션·고시 값이 «조용히» 사라진다 — 지금까지 이 저장소가 반복해서
     * 닫아 온 실패 방식이 정확히 그것이다. 빠뜨리면 컴파일이 멈춰야 한다.
     * 값이 없는 호출은 `{}` 를 명시한다(= 이 등록에는 override 가 없다).
     */
    binding: CoupangCommerceBinding;
    /**
     * 🔵 COUPANG-APPROVAL-CHOICE-01(CEO 2027-01-02) — 셀러가 등록 직전 확인 창에서 고른다.
     * true = 등록과 동시에 «승인 요청» · 그 외 = 임시저장(지금까지의 동작).
     * 🔴 `=== true` 일 때만 요청한다 — 빠뜨리면 임시저장이다(최종 판단은 셀러).
     */
    requestApproval?: boolean;
  },
): CoupangPayload {
  const sellerConfig = options.sellerConfig ?? BLANK_COUPANG_SELLER_CONFIG;
  const description = mergeCoupangDescription(listing.description, options.descriptionTemplate);

  const displayCategoryCode = resolveVerifiedCategoryCode(listing.category);

  const descriptionImageUrls = product.images
    .filter((img) => img.useInDescription)
    .map((img) => getRegistrationImageUrl(img))
    /* 🔴 MI-DATA-URI-FIX-01 — 상세설명 HTML 도 «전송» 이다. data: 를 싣지 않는다. */
    .filter((url): url is string => url !== null);
  // Detail Page Editor의 SIZE_CHART_IMAGES/PRODUCT_IMAGES 블록이 쓰는 분리된
  // 목록 — classification으로 나눈다(기존 하드코딩 경로는 안 나누고 그대로
  // descriptionImageUrls를 쓴다, 위 변수 그대로 유지).
  const sizeChartImageUrls = product.images
    .filter((img) => img.useInDescription && img.classification === "SIZE_CHART")
    .map((img) => getRegistrationImageUrl(img))
    /* 🔴 MI-DATA-URI-FIX-01 — 상세설명 HTML 도 «전송» 이다. data: 를 싣지 않는다. */
    .filter((url): url is string => url !== null);
  const nonSizeChartDescriptionImageUrls = product.images
    .filter((img) => img.useInDescription && img.classification !== "SIZE_CHART")
    .map((img) => getRegistrationImageUrl(img))
    /* 🔴 MI-DATA-URI-FIX-01 — 상세설명 HTML 도 «전송» 이다. data: 를 싣지 않는다. */
    .filter((url): url is string => url !== null);

  const images: CoupangItemImage[] = [];
  if (listing.representativeImage) {
    images.push({ imageOrder: 0, imageType: "REPRESENTATION", vendorPath: listing.representativeImage });
  }
  listing.additionalImages.forEach((url, index) => {
    images.push({ imageOrder: index + 1, imageType: "DETAIL", vendorPath: url });
  });

  // Sprint A-11(작업3) — 상품별 실제 상세 이미지는 그대로 두고, ON인 공통
  // 이미지만 맨 앞/맨 뒤에 감싼다. URL이 비어있으면(설정 안 함) enabled여도
  // 아무것도 추가하지 않는다 — 빈 content 블록을 보내면 API가 거부한다.
  const topCommonImage =
    sellerConfig.topCommonImageEnabled && sellerConfig.topCommonImageUrl ? [sellerConfig.topCommonImageUrl] : [];
  const bottomCommonImage =
    sellerConfig.bottomCommonImageEnabled && sellerConfig.bottomCommonImageUrl
      ? [sellerConfig.bottomCommonImageUrl]
      : [];

  const contents: CoupangItemContent[] = options.detailBlocks
    ? assembleContentsFromBlocks(options.detailBlocks, {
        aiDescription: listing.description,
        template: options.descriptionTemplate,
        sellerConfig,
        productImageUrls: nonSizeChartDescriptionImageUrls,
        sizeChartImageUrls,
        brandIntro: options.brandProfile?.brandIntro,
      })
    : [
        ...(description
          ? [
              {
                contentsType: "TEXT" as const,
                contentDetails: [{ content: description, detailType: "TEXT" as const }],
              },
            ]
          : []),
        ...[...topCommonImage, ...descriptionImageUrls, ...bottomCommonImage].map((url) => ({
          contentsType: "IMAGE" as const,
          contentDetails: [{ content: url, detailType: "IMAGE" as const }],
        })),
      ];

  const now = new Date();
  const twoYearsLater = new Date(now);
  twoYearsLater.setFullYear(now.getFullYear() + 2);

  // Sprint A-8(작업5 — "상품 Override > SellerProfile" 우선순위) —
  // shippingFee.source가 "DEFAULT"면 아무도 이 상품에서 실제로 배송비를
  // 정한 적이 없다는 뜻(canonical-product.ts가 항상 DEFAULT로 시작한다)이라
  // 판매자 기본값을 대신 쓴다. 사용자가 Editor에서 직접 고쳤거나 원본
  // 사이트에서 실제로 읽어온 값이면(ORIGINAL/USER_EDITED 등) 그 상품별 값이
  // 항상 우선한다.
  const deliveryCharge =
    product.shippingFee.source === "DEFAULT" && sellerConfig.deliveryCharge != null
      ? sellerConfig.deliveryCharge
      : product.shippingFee.value;
  const deliveryChargeType: CoupangPayload["deliveryChargeType"] = deliveryCharge > 0 ? "NOT_FREE" : "FREE";
  const returnCharge = sellerConfig.returnDeliveryCharge ?? deliveryCharge;

  // 옵션이 있으면(variants가 채워졌으면) variant별로 item을 하나씩 만든다 —
  // 없으면(대부분의 크롤러 소스는 아직 variant를 못 뽑는다, 또는 옵션 없는
  // 상품) 기존처럼 단일 item 하나만 만든다.
  const variantSlots: (CanonicalProductVariant | undefined)[] =
    product.variants.length > 0 ? product.variants : [undefined];
  /* 🔴 PIVOT NEXT-04c-2 — 제조사는 «여기 한 곳» 에서 정한다.
     최상위 `manufacture` 와 고시정보 「제조자(수입자)」 두 칸이 같은 값을 쓴다
     — 한쪽을 채운다고 다른 쪽이 해결되지는 않지만, 두 칸이 «다른 말» 을 하면
     안 된다.

     쿠팡 공식 API 가 「정확한 제조사를 기입할 수 없는 경우 brand 와 동일하게
     입력 가능」이라고 명시한다. CPO 확정(2026-09-23)으로 이 대체는 쿠팡 전용이
     아니라 3커머스 공통 규칙이 됐다 — 실제 제조사 → 브랜드명 → 확인 필요.

     🔴 판매 사업자(규하맘샵)는 후보가 아니다. 판매자라는 이유만으로 제조자가
     되지 않고, 그렇게 말하는 채널도 없다. */
  const manufactureResolution = resolveManufacturer({
    ...manufacturerInputFromProduct(product),
    brandProfileManufacturer: options.brandProfile?.manufacturer,
    brandName: options.resolvedBrand?.brandName ?? listing.brand,
  });
  /* 값이 없으면 키를 «보내지 않는다». 빈 문자열을 보내면 쿠팡 쪽에 「제조사를
     빈 값으로 지정했다」로 남는다 — 「아직 모른다」와 다른 말이다. */
  const productManufacture = manufactureResolution.value || undefined;

  const built = variantSlots.map((variant) =>
    buildCoupangItem({
      product,
      listing,
      sellerConfig,
      categoryMeta: options.categoryMeta,
      images,
      contents,
      optionGroups: product.optionGroups,
      variant,
      brandProfile: options.brandProfile,
      manufacture: productManufacture,
      binding: options.binding,
      liveRates: options.liveRates,
    }),
  );
  const items: CoupangItem[] = built.map((b) => b.item);
  // Sprint B: register 라우트가 Compliance Report(0~100점 + "사용자 입력 필요"
  // 목록)를 만드는 데 쓴다 — 공식 쿠팡 스키마 필드가 아니라 CartPilot 전용
  // 참고 필드다(displayCategoryPath와 같은 성격).
  const complianceFieldResults: ComplianceFieldResult[] = built.flatMap((b) => b.complianceResults);

  return {
    displayCategoryCode,
    displayCategoryPath: listing.category.candidate?.path ?? null,
    sellerProductName: listing.title,
    vendorId: sellerConfig.vendorId,
    saleStartedAt: formatCoupangDateTime(now),
    saleEndedAt: formatCoupangDateTime(twoYearsLater),
    brand: options.resolvedBrand?.brandName ?? listing.brand,
    brandId: options.resolvedBrand?.brandId,
    manufacture: productManufacture,
    generalProductName: listing.title,
    deliveryMethod: "AGENT_BUY",
    deliveryCompanyCode: sellerConfig.deliveryCompanyCode,
    deliveryChargeType,
    deliveryCharge,
    /* C-2C — 근거 있음(구조적). deliveryChargeType 은 위에서 FREE / NOT_FREE
       둘 중 하나로만 정해진다(`deliveryCharge > 0 ? ... : ...`) — CONDITIONAL_FREE
       를 한 번도 만들지 않으므로 「N원 이상 무료」 기준금액이 성립하지 않는다.
       🔴 다만 그 «조건부 무료를 안 쓴다» 는 선택 자체는 셀러에게 물은 적이
       없다(쿠팡은 지원한다) — 값이 틀린 게 아니라 선택지가 없는 것이다. */
    freeShipOverAmount: 0,
    deliveryChargeOnReturn: returnCharge,
    /* 🔴 C-2B — 리터럴이 아니다. 「누가 정했는가」를 거쳐서 온다. */
    remoteAreaDeliverable: resolveRemoteAreaDeliverable(sellerConfig.remoteAreaDeliverable).value,
    /* ══ C-2C — 🔴 근거 «없음». 그리고 다른 채널과 «반대» 다 ══
       네이버는 `deliveryBundleGroupUsable: true` 다 — 대표님 지시(N-3.85 STEP5
       「묶음배송 = 항상 사용」, 공식 스펙 확인)가 그 줄에 적혀 있다. 쿠팡은
       그 지시가 반영되지 않은 채 반대값을 보내고 있고 이유가 기록돼 있지 않다.

       🔴 바꾸지 않았다 — 이것은 Production 등록 정책이고 CPO/CEO 결정이다.
       기록만 남긴다(docs/commerce-6-c2c.md). */
    unionDeliveryType: "NOT_UNION_DELIVERY",
    returnCenterCode: sellerConfig.returnCenterCode,
    returnChargeName: sellerConfig.returnChargeName,
    companyContactNumber: sellerConfig.companyContactNumber,
    returnZipCode: sellerConfig.returnZipCode,
    returnAddress: sellerConfig.returnAddress,
    returnAddressDetail: sellerConfig.returnAddressDetail,
    returnCharge,
    outboundShippingPlaceCode: sellerConfig.outboundShippingPlaceCode,
    vendorUserId: sellerConfig.vendorUserId,
    requested: options.requestApproval === true,
    priceIsEstimate: listing.priceIsEstimate,
    items,
    complianceFieldResults,
  };
}

/** Sprint A-11(작업9 — CPO 지시: "등록 전 자동 검증: 가격 반올림 + 반품배송비
 * 상한") — 이번 스프린트 LIVE 시도 3회에서 실제로 확인된 쿠팡 제약이다:
 * 판매가는 10원 단위여야 한다("판매가는 최소 10원 단위로 입력가능합니다").
 *
 * 반품배송비 상한은 이전에 min(20000, 판매가)로 20,000원을 하드코딩했었다 —
 * 대표님 피드백(2026-08-03): "해외 결제라 반품 배송비가 비싸. min/max 기준은
 * 셀러가 등록한 가격 기준으로 진행이 되어야 해." 20,000원은 실제 쿠팡 API
 * 문서에 있는 값이 아니라 가격대별로 순차 확인된 두 에러 메시지를 합쳐 만든
 * 추정치였고, 해외소싱처럼 반품배송비가 실제로 더 비싼 정상적인 케이스까지
 * 우리 쪽 client-side 검증이 먼저 막아버리는 오탐이었다. 이제 판매가만을
 * 상한으로 쓴다(반품배송비가 판매가를 넘는 건 논리적으로 말이 안 되니 그
 * 최소한의 방어선만 유지) — 임의의 원화 상한은 걸지 않는다. 쿠팡이 실제로
 * 거부하면(진짜 API 제약이면) 그건 register/route.ts의 API 에러 처리가
 * 그대로 보여준다 — 그게 정상 방어선이다. */
export interface CoupangPricingIssue {
  field: "salePrice" | "returnCharge";
  message: string;
  /** N-3.54(CPO 지시) — PRICE_UNRESOLVED만 안정적인 code를 준다(UI가 이 코드로
   * 전용 경고 배너를 분기해야 하므로). 10원단위/반품배송비 상한은 문자열
   * message만으로 충분해 code를 붙이지 않는다(기존 동작 유지). */
  code?: "PRICE_UNRESOLVED";
}

/** N-3.54(CPO 지시: "원본 가격을 못 읽었으면 가격을 계산하지 말고") —
 * payload.items[].salePrice(최종 KRW 가격)가 얼마든 상관없이, 원본
 * product.priceValidity가 VALID가 아니면(원본 가격을 못 읽었거나 파싱
 * 실패) 등록을 막는다. 기존 10원단위/반품배송비 체크는 salePrice의
 * "형식"만 보고 "이 값의 근거가 실재하는지"는 보지 않았다 — Naver
 * validate-payload.ts와 동일한 게이트를 Coupang에도 그대로 적용한다. */
export function validateCoupangPricing(
  payload: CoupangPayload,
  product: Pick<CoupangProductInput, "priceValidity" | "price">,
): CoupangPricingIssue[] {
  const issues: CoupangPricingIssue[] = [];
  /* 🔴 VALID-ZERO-PRICE-01 — 「VALID」 문자열만 믿지 않는다. VALID 인데 금액 0 ·
     통화 빈칸인 스냅샷이 운영에 실재했다(7건). 값까지 보는 단일 술어로 막는다. */
  if (!isOriginalPriceUsable(product)) {
    issues.push({
      field: "salePrice",
      message: "원본 상품 가격을 확인할 수 없습니다 — 해외 사이트의 가격을 확인한 후 등록할 수 있습니다.",
      code: "PRICE_UNRESOLVED",
    });
  }
  /* 🔴 S2-① — 옵션 최종가를 계산하지 못한 단품이 있으면 막는다. 그 단품의
     salePrice 는 기본가 폴백이라 **그 옵션의 가격이 아니다** — 그대로 등록하면
     옵션 추가금이 사라진 판매가가 쿠팡에 올라간다. 롯데ON 이 slPrc == null 을
     BLOCKED 로 막는 것(adapter.ts:171)과 같은 처분을 쿠팡 스키마에 맞춰 한 것이다. */
  const unresolvedPriceItems = payload.items.filter((item) => item.priceUnresolvedReason != null);
  if (unresolvedPriceItems.length > 0) {
    issues.push({
      field: "salePrice",
      message: `옵션 판매가를 계산하지 못한 단품이 ${unresolvedPriceItems.length}건 있습니다(환율 미확정) — 환율이 확인된 뒤 등록할 수 있습니다.`,
      code: "PRICE_UNRESOLVED",
    });
  }
  const nonRoundItems = payload.items.filter((item) => item.salePrice % 10 !== 0);
  if (nonRoundItems.length > 0) {
    issues.push({
      field: "salePrice",
      message: `판매가는 10원 단위여야 합니다(현재: ${nonRoundItems.map((i) => i.salePrice.toLocaleString()).join(", ")}원).`,
    });
  }
  if (payload.items.length > 0) {
    const maxReturnCharge = Math.min(...payload.items.map((i) => i.salePrice));
    if (payload.returnCharge > maxReturnCharge) {
      issues.push({
        field: "returnCharge",
        message: `반품배송비(${payload.returnCharge.toLocaleString()}원)가 판매가(${maxReturnCharge.toLocaleString()}원)를 초과합니다.`,
      });
    }
  }
  return issues;
}
