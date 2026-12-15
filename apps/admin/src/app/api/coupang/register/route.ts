import { NextResponse } from "next/server";
import { fetchLiveExchangeRates } from "@/lib/exchange-rates";
import type { ListingModel } from "@commerce/marketplace";
import type { CanonicalProduct, ErrorCode } from "@commerce/shared";
import {
  buildComplianceReport,
  buildCoupangPayload,
  resolveProductDetailBlocks,
  resolveVerifiedCategoryCode,
  validateCoupangPricing,
  type ComplianceReport,
  type CoupangPayload,
  toCoupangBinding,
} from "@commerce/listing";
import type { ListingResult, RegistrationStepLog } from "@commerce/listing";
import { loadProductDetailOverride } from "@/lib/product-detail-override";
import { buildChannelPriceAuditRecord, buildPriceBreakdownSnapshot } from "@/lib/channel-price-audit";
import { isRegistrationSafeImageUrl } from "@commerce/shared";
import { requireRegistrationAccess } from "@/lib/auth/require-registration-access";
import { checkRegistrationPriceGate } from "@/lib/registration/price-confirmation-server";
import { extractCoupangOutgoingPrices, extractCoupangUpdateOutgoingPrices } from "@/lib/registration/outgoing-prices";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getCoupangCredentials, getVendorUserId } from "../_lib/env";
import { getDefaultDescriptionTemplate } from "../_lib/description-template";
import { getDefaultSellerProfile } from "../_lib/seller-profile";
import { findBrandProfileByName } from "../_lib/brand-profile";
import { callCoupangApi, type CoupangApiResponse } from "../_lib/client";
import { withRetry } from "../_lib/retry";
/* 🔴 UPDATE 실행부는 «별도 모듈» 이다 — 그 파일에는 `buildCoupangPayload` 가
   없고, 형제 테스트가 소스에서 그 부재를 센다(CREATE ≠ UPDATE). */
import { executeCoupangUpdate } from "../_lib/update-execution";
import { fetchShippingPlaces, inferSourceCountry, selectOutboundShippingPlace } from "../_lib/shipping-place";
import { fetchCategoryMeta } from "../_lib/category-meta";
import { resolveBrand } from "../_lib/brand";
import { markSnapshotRegistered } from "../../snapshots/_lib/snapshot";
import { hasPriorSuccessfulAttempt } from "../../snapshots/_lib/attempts-summary";
import { createGateMessage, resolveCreateGate, resolveLifecycle } from "@/app/pipeline/commerce/channel-lifecycle";
import { buildExistingRegistrationNotice } from "@/app/api/_lib/existing-registration";
import {
  findChannelProductBySnapshot,
  findProductIdBySnapshot,
  linkChannelProduct,
  replaceChannelProductLink,
} from "@/app/api/_lib/channel-product";
import { fetchRegisteredCoupangCategory } from "../_lib/registered-product";
import {
  SELLER_SETTINGS_UNAVAILABLE_MESSAGE,
  SELLER_SETTINGS_UNAVAILABLE_RESOLUTION,
  loadSellerSettings,
} from "@/lib/seller-settings";

/** 성공/실패 모든 시도를 기록한다 — 관리자 대시보드의 "오늘 등록 N건, 성공/실패"
 * 카운트, 그리고 등록 이력 화면의 Payload/Response 상세가 여기서 나온다
 * (support_inquiries는 사용자가 직접 문의를 제출한 것만 있어서 전체 시도 수를
 * 대표하지 못한다). CoupangPayload에는 Access/Secret Key 같은 민감정보가 애초에
 * 없다(HMAC 서명은 요청 헤더에서만 만들어짐) — payload를 그대로 저장해도 안전하다.
 * 반드시 await한다 — fire-and-forget(void supabase.insert(...))으로 뒀더니 실제
 * LIVE 성공 건 하나가 등록 이력에 아예 안 남는 게 실측으로 확인됐다(Vercel
 * 서버리스 함수가 응답을 보낸 뒤 백그라운드 Promise를 끝까지 기다려주지 않음).
 * Supabase가 없거나 insert가 실패해도 응답 자체를 막으면 안 되므로 예외만 삼킨다. */
async function logRegistrationAttempt(
  result: ListingResult,
  apiResponseBody?: unknown,
  snapshotId?: string | null,
  jobKey?: string | null,
  /* P0-CHANNEL-03 F-8 — 이 시도가 «무엇» 이었는가. SmartStore register route 와
     같은 계약이다. 🔴 여기서 추론하지 않는다 — resolveLifecycle() 이 정한 값을
     그대로 받는다. 쿠팡에는 UPDATE 가 없다(update 근거 «없음») — 그래서
     받을 수 있는 값도 CREATE 와 RECREATE 둘뿐이다. 타입으로 못 박는다. */
  lifecycle?: { operation: "CREATE" | "RECREATE"; channelProductId: string | null } | null,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const payload = result.payload as CoupangPayload | undefined;
  const complianceReport = result.complianceReport as ComplianceReport | undefined;
  const row: Record<string, unknown> = {
    platform: result.platform,
    status: result.status,
    error_code: result.error?.code ?? null,
    trace_id: result.traceId ?? null,
    duration_ms: result.durationMs ?? null,
    product_name: payload?.sellerProductName ?? null,
    external_product_id: result.externalProductId ?? null,
    payload: payload ?? null,
    response: apiResponseBody ?? null,
    compliance_score: complianceReport?.score ?? null,
    compliance_report: complianceReport ?? null,
    brand_resolution: result.brandResolution ?? null,
    price_breakdown: result.priceBreakdown ?? null,
    // PHASE 3.2 — price_breakdown과 나란히, 그러나 별개로 남긴다. 저 컬럼의 뜻
    // ("당시 상품 가격 계산 결과")은 한 글자도 바꾸지 않았고 과거 행도 백필하지
    // 않는다 — 이 컬럼은 배포 시점 이후 등록부터만 채워진다.
    channel_price_record: result.channelPriceRecord ?? null,
    category_resolver_kpi: result.categoryResolverKpi ?? null,
    /* 🔴 모르면 «비운다». 없는 것을 'CREATE' 로 채우면 확인하지 않은 것을
       확인했다고 적는 셈이고, 기존 행 중 일부는 실제로 같은 상품의 중복
       등록이었다(쿠팡 16336681622 · 16338809221 · 16340176952). */
    operation: lifecycle?.operation ?? null,
    channel_product_id: lifecycle?.channelProductId ?? null,
    snapshot_id: snapshotId ?? null,
    // Sprint B-1(CPO 지시: "등록 시도까지 동일 Job Key로 추적") — snapshot_id로도
    // 이미 product_snapshots까지 조인해서 찾을 수 있지만, "Job Key 하나만
    // 전달하면"(고객 문의 시나리오) 조인 없이 바로 이 테이블에서 검색할 수
    // 있도록 그대로 복제해둔다.
    job_key: jobKey ?? null,
  };
  // snapshot_id는 마이그레이션 016을 실행해야 생기는 컬럼이다 — 다른 optional
  // 컬럼(brand_resolution 등)과 같은 이유로 없으면 제거하고 재시도 목록에 포함한다.
  // brand_resolution/price_breakdown/category_resolver_kpi 컬럼은 각각 수동
  // 마이그레이션(009/010/011)을, job_key는 025를, channel_price_record는 048을
  // 실행해야 생긴다(구조적으로 여기서 직접 실행 불가) — 마이그레이션 전에는
  // 컬럼이 없어 insert 전체가 실패한다. payload/response/compliance 등 나머지
  // 데이터까지 통째로 유실되는 걸 막기 위해, 아직 없는 컬럼이 뭔지 모르는 채로
  // 하나씩 제외해가며 재시도한다.
  // PHASE 3.2 — channel_price_record를 맨 앞에 둔다: 048이 아직 실행 전이면
  // 이 컬럼 하나 때문에 나머지 감사 데이터가 전부 날아가면 안 되므로 가장 먼저
  // 포기하는 필드여야 한다(마이그레이션 미실행 환경에서도 우아하게 저하).
  /* P0-CHANNEL-03 F-8 — 063 미적용 환경에서도 등록 «이력 기록» 자체가 실패하지
     않게, 가장 새 컬럼이 가장 먼저 포기된다(SmartStore route 와 같은 규약). */
  const optionalColumns = [
    "channel_product_id",
    "operation",
    "channel_price_record",
    "brand_resolution",
    "price_breakdown",
    "category_resolver_kpi",
    "snapshot_id",
    "job_key",
  ];
  for (let attempt = 0; attempt <= optionalColumns.length; attempt++) {
    const { error } = await supabase.from("registration_attempts").insert(row);
    if (!error) return;
    console.warn(`[register] registration_attempts 기록 실패(시도 ${attempt + 1}):`, error.message);
    const nextColumn = optionalColumns[attempt];
    if (!nextColumn || !(nextColumn in row)) break;
    delete row[nextColumn];
  }
}

/**
 * 실제 쿠팡 상품 등록 — HMAC 서명 + API 호출이 전부 여기, 서버에서만 일어난다.
 * coupangExecutor(클라이언트, "use client" 트리에서 실행됨)는 이 라우트를
 * fetch()로 호출만 하고 응답을 그대로 ListingResult로 반환한다 — 시크릿은
 * 브라우저 번들에 존재조차 하지 않는다.
 *
 * "여러 상품 일괄 등록" 방지: 이 라우트는 상품 1개(product/listing 페어 1개)만
 * 받는다 — 배열을 받는 인터페이스 자체를 만들지 않았다.
 */
const CREATE_PRODUCT_PATH = "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products";

/** 실제 계정 응답 모양은 평평하다(실등록 시도로 확인) — code/data/message/details/
 * errorItems가 모두 최상위에 있고, 중첩된 data.code 같은 건 없다. 성공 시
 * data는 새로 생성된 sellerProductId(숫자)다. message는 오류가 없어도 "[]"
 * (빈 배열이 문자열로 옴 — 쿠팡 쪽 특이 동작)로 오는 경우가 있어 성공 여부
 * 판정에는 절대 쓰지 않는다 — code === "SUCCESS"만 본다. */
interface CreateProductResponse {
  code?: string;
  message?: string;
  data?: number;
  details?: string | null;
  errorItems?: unknown[] | null;
}

/* 🔴 export 는 «테스트를 위해» 열었다 — 런타임 동작은 바뀌지 않는다. payload 하나만
   읽는 순수 함수라 route 를 띄우지 않고 그대로 잴 수 있다. */
export function missingSellerConfigFields(payload: CoupangPayload): string[] {
  const missing: string[] = [];
  if (payload.displayCategoryCode == null) missing.push("쿠팡 카테고리 코드");
  if (!payload.deliveryCompanyCode) missing.push("택배사");
  if (!payload.returnCenterCode) missing.push("반품지");
  if (!payload.returnChargeName) missing.push("반품지명");
  if (!payload.companyContactNumber) missing.push("반품지 연락처");
  if (!payload.returnZipCode) missing.push("반품지 우편번호");
  if (!payload.returnAddress) missing.push("반품지 주소");
  if (payload.outboundShippingPlaceCode == null) missing.push("출고지");
  if (!payload.vendorUserId) missing.push("Wing 계정 ID");
  /* ══ MI-STORAGE-FEEDBACK-02 (CEO 확정, 2026-09-30) ════════════════════════
     🔴 직전 커밋(215c3a6)에 있던 것: 모든 vendorPath 를 검사해 «하나라도» 안전하지
     않으면 CP006 으로 전체 등록을 막았다. CEO 결정 2 를 위반한다 — 추가 이미지
     문제만으로 전체 등록을 차단하지 않는다. 추가 이미지의 안전하지 않은 URL 은
     어댑터(getRegistrationImageUrl)가 이미 payload 에서 «버렸다».

     🔴 그리고 좁히다가 «구멍» 을 찾았다. 여기 있던 원래 한 줄은
         if (payload.items[0]?.images.length === 0) missing.push("대표 이미지");
     로 «장수» 만 셌다. 대표가 안전하지 않아 어댑터에서 빠지고 추가 이미지가 남으면
     length 는 0 이 «아니라서», 대표(imageOrder 0)가 없는 payload 가 그대로 통과했다.
     장수가 아니라 «대표 자리» 를 본다 — 없거나 형태가 틀리면 둘 다 CP006 이다.
     (items[] 자체가 빈 경우의 판정은 «건드리지 않았다» — 기존과 같다.)

     🔴 제외 «장수» 를 응답에 담지 «않았다»: 이 라우트의 응답은 공용 `ListingResult`
     타입이고 칸을 더하는 것은 계약 변경이다(작업지시서 B-3 의 「호환성이 깨지거나
     기존 계약 변경이 필요하면 보류하고 별도 보고」에 해당). 별도 보고했다.
     🔴 CP001~CP006 코드 계약은 한 글자도 바뀌지 않았다. */
  const firstItem = payload.items[0];
  if (firstItem) {
    const representativeImage = firstItem.images?.find((img) => img.imageOrder === 0);
    if (!representativeImage || !isRegistrationSafeImageUrl(representativeImage.vendorPath)) {
      missing.push("대표 이미지");
    }
  }
  return missing;
}

/** missingSellerConfigFields()가 여러 항목을 한 번에 찾아도, 사용자에게는 가장
 * 먼저 고쳐야 할 하나의 ErrorCode만 보여준다 — 우선순위: 카테고리 > 배송(택배사/
 * 출고지) > 반품지 > 대표이미지 > 그 외(Wing 계정 ID 등). */
function classifyMissingSellerConfig(missing: string[]): ErrorCode {
  if (missing.includes("쿠팡 카테고리 코드")) return "CP001";
  if (missing.includes("택배사") || missing.includes("출고지")) return "CP002";
  if (missing.some((m) => m.startsWith("반품지"))) return "CP003";
  if (missing.includes("대표 이미지")) return "CP006";
  return "CP005";
}

/** 429/5xx는 일시적일 가능성이 높아 자동 재시도 대상이다 — 400대(카테고리/필수값
 * 오류 등 4xx 중 401/403 제외)는 데이터 문제라 재시도해도 똑같이 실패하므로 여기 안 걸린다. */
function isRetryableCoupangResponse(response: CoupangApiResponse): boolean {
  return response.status === 429 || response.status >= 500;
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const traceId = crypto.randomUUID();
  const steps: RegistrationStepLog[] = [];
  const logStep = (step: string, status: RegistrationStepLog["status"], message: string) => {
    steps.push({ step, status, message, timestamp: new Date().toISOString() });
  };
  // payload가 만들어지기 전(인증/배송 프로필 확인 단계)에는 채울 게 없어 undefined다
  // — payload를 만든 직후 여기 재할당한다. withMeta는 그 뒤에 호출되는 모든 결과에
  // 자동으로 실린다(클로저라 재할당 시점 이후 호출부터 최신값을 본다). const로
  // 바꾸면 payload 이전에 return하는 분기(인증 실패 등)에서 TDZ 에러가 난다 —
  // eslint의 단순 "대입 1번=const" 판정이 이 케이스엔 안 맞는다.
  // eslint-disable-next-line prefer-const
  let complianceReport: ComplianceReport | undefined;
  // P1-1(Brand Resolver) 검증 요구사항 — 관리자 화면/DB에서 Raw/Cleaned/Rule/
  // Confidence/Brand API 매칭 결과를 볼 수 있게 한다. complianceReport와 같은
  // 패턴(브랜드 조회 단계 이후에 재할당, withMeta가 그 이후 모든 결과에 자동으로 싣는다).
  // eslint-disable-next-line prefer-const
  let brandResolutionMeta:
    | {
        raw: string;
        cleaned: string;
        ruleApplied: string[];
        confidence: "HIGH" | "LOW";
        brandId: string | null;
        brandNameKr: string | null;
      }
    | undefined;
  // Sprint A-2.5(Category Resolver 2.0 KPI) — CPO 요구사항: "등록마다 Resolver
  // Accuracy KPI를 저장한다(Predict Result/Selected Result/Final Registered/
  // Manual Override 여부)." brandResolutionMeta와 같은 패턴 — 카테고리 코드가
  // 확정된 뒤에 재할당된다.
  // eslint-disable-next-line prefer-const
  let categoryResolverKpiSnapshot:
    | {
        predictResult?: { code: number; name: string } | null;
        selectedResult?: { code: number; name: string } | null;
        finalRegistered: { code: number; name: string } | null;
        manualOverride: boolean;
        evidence: string[];
      }
    | undefined;
  const body = (await request.json().catch(() => null)) as {
    product?: CanonicalProduct;
    listing?: ListingModel;
    snapshotId?: string;
    jobKey?: string;
    /**
     * P0-CHANNEL-03 F-8 — RECREATE 를 «실행해도 되는가» 에 대한 셀러 동의.
     * SmartStore register route 와 같은 의미·같은 기본값(안 함)이다.
     *
     * 🔴 쿠팡은 이 동의가 특히 무겁다. 공식 가이드가 「이미 등록된 상품의
     * 카테고리는 수정 불가」라고 «명시» 했으므로 카테고리를 바꾸려면 새
     * 상품밖에 길이 없고, 그러면 옛 상품이 쿠팡에 그대로 남는다. 묻지 않고
     * 만들면 그것이 지금 Production 의 쿠팡 중복 3건과 같은 상태다.
     */
    confirmRecreate?: boolean;
    /**
     * ════════════════════════════════════════════════════════════════════════
     * COUPANG-UPDATE-WIRE-01 Phase 3 E — **이 칸이 UPDATE 를 «가른다».**
     * ════════════════════════════════════════════════════════════════════════
     *
     * 셀러가 이번에 고친 항목의 «이름» 이다. SmartStore 와 같은 계약이고,
     * 🔴 **값은 오지 않는다** — 값은 서버가 자기가 아는 곳에서 꺼낸다.
     *
     * 🔴 이 칸이 «없으면» 예전과 완전히 같은 CREATE/RECREATE 경로로 내려간다.
     * 지금 이 칸을 보내는 화면은 쿠팡 수정 화면 하나뿐이라, 기존 등록 트래픽의
     * 동작은 비트 단위로 그대로다.
     */
    editedFields?: string[];
    /**
     * P0-CHANNEL-03 F-14 — 화면이 «실제로 보고 고친» 등록 ID.
     * 🔴 이 번호로 «읽지» 않는다. 서버가 찾은 번호와 «대조만» 한다 —
     * 번호를 받아 그대로 읽으면 남의 상품을 고치는 길이 열린다(F-12b).
     */
    expectedExternalProductId?: string;
  } | null;

  if (!body?.product || !body?.listing) {
    return NextResponse.json({ error: "product와 listing이 필요합니다." }, { status: 400 });
  }
  const { product, listing } = body;
  // "최근 작업" 스냅샷에서 이어서 등록한 경우에만 있다 — 없으면(스냅샷 기능
  // 이전 흐름이거나 스냅샷 저장을 안 한 경우) registration_attempts.snapshot_id는
  // null로 남는다(감사 로그 자체는 스냅샷 없이도 항상 남는다).
  const snapshotId = body.snapshotId ?? null;
  // Sprint B-1 — snapshotId와 함께 클라이언트가 이미 들고 있는 값을 그대로
  // 받는다(서버에서 snapshotId로 다시 조회하지 않는다 — pipeline/page.tsx가
  // 스냅샷 저장 응답에서 이미 job_key를 받아 상태로 갖고 있다).
  const jobKey = body.jobKey ?? null;
  /* 🔴 `=== true` 로 받는다 — 동의의 기본값은 «안 함» 이다(F-8). */
  const confirmRecreate = body.confirmRecreate === true;
  /* 🔴 `undefined` 와 `[]` 를 «구분해서» 둔다(F-14-7 과 같은 계약).
       undefined  수정 화면을 거치지 않았다 → 예전 그대로 CREATE/RECREATE
       []         불러왔는데 고친 것이 없다 → UPDATE 경로로 «들어가서» 막힌다
     🔴 둘을 같게 다루면 「고친 것 없음」이 CREATE 로 흘러 중복 상품이 생긴다. */
  const editedFields = body.editedFields;
  const expectedExternalProductId = body.expectedExternalProductId ?? null;

  // P0-C PRE-REGISTER SECURITY GATE(CEO 승인, 2026-09-17) — 이 라우트에는
  // 사용자 검증이 **하나도 없었다**. 쿠팡 자격증명(coupang_seller_settings의
  // id='default' 1행)과 배송 프로필(getDefaultSellerProfile() — 인자를 받지 않는다)이
  // 전역 싱글턴이라, 로그인한 다른 워크스페이스 셀러가 등록을 누르면 그 사람 상품이
  // **대표 계정으로** 등록된다. 아래 getCoupangCredentials() 앞에 둔다 — 그 전까지는
  // 순수 계산뿐이고 외부 호출·기록이 없다.
  /* REGISTRATION-INCIDENT-01 — 채널을 넘겨서 «거절도» 등록이력에 남게 한다.
     이 게이트에서 끊기면 아래 logRegistrationAttempt 는 한 번도 불리지 않아,
     셀러에게 「등록 안 됨 + 이력 없음」으로 보였다. */
  const access = await requireRegistrationAccess(snapshotId, { platform: "coupang" });
  if (!access.ok) return access.response;

  // P0-1(가격 계산 투명화) — 이 등록 시도 시점의 배송비/수수료율/마진율 입력값을
  // 스냅샷으로 남긴다(product.priceBreakdown은 사용자가 나중에 또 바꿀 수 있어서
  // "그때 왜 이 가격이었는지"를 등록 이력에서 재구성하려면 순간값이 필요하다).
  // PHASE 3.2 — 인라인이던 것을 buildPriceBreakdownSnapshot()으로 꺼냈을 뿐
  // 계산과 의미는 동일하다(salePriceKrw는 여전히 상품정보의 최종 판매가격이다 —
  // 채널 최종가가 아니다). 함수로 꺼낸 이유는 그 뜻이 유지되는지를 테스트로
  // 고정하기 위해서다(pipeline/commerce/__tests__/channel-price-no-mi.test.ts의
  // "⑩ registration_attempts.price_breakdown의 의미는 바뀌지 않는다").
  const priceBreakdownSnapshot = buildPriceBreakdownSnapshot(product);
  // PHASE 3.2 — 실제로 이 채널에 어떤 가격이 어떤 근거로 나갔는지. listing은
  // 클라이언트가 이미 어댑터로 만든 값이고 payload의 salePrice도 여기서 나온다 —
  // 새로 계산하지 않고 나간 값 그대로 기록한다.
  const channelPriceRecord = buildChannelPriceAuditRecord(listing);

  const withMeta = (result: ListingResult): ListingResult => ({
    ...result,
    traceId,
    durationMs: Date.now() - startedAt,
    steps,
    complianceReport,
    brandResolution: brandResolutionMeta,
    priceBreakdown: priceBreakdownSnapshot,
    channelPriceRecord,
    categoryResolverKpi: categoryResolverKpiSnapshot,
  });

  const credentials = await getCoupangCredentials();
  if (!credentials) {
    logStep("인증 확인", "failed", "쿠팡 인증 정보가 설정되어 있지 않습니다.");
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: false,
      error: {
        step: "AUTHENTICATION",
        code: "API001",
        message: "쿠팡 인증 정보가 설정되어 있지 않습니다.",
        retryable: false,
        resolution: "설정 페이지에서 Access Key/Secret Key/Vendor ID를 입력해주세요.",
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
  logStep("인증 확인", "success", "쿠팡 인증 정보 확인 완료");

  /* ══════════════════════════════════════════════════════════════════════════
     COUPANG-UPDATE-WIRE-01 Phase 3 E — 🔴 **UPDATE 실행 경계.**
     ══════════════════════════════════════════════════════════════════════════

     🔴 여기가 `buildCoupangPayload()` «앞» 인 것이 설계다. UPDATE 는 CREATE
     payload 를 만들 이유가 없고, 만들 수 있게 두면 언젠가 그것을 PUT 한다 —
     「Master → 전체 payload → PUT」이 CPO 최우선 금지다. 이 분기는 곧바로
     반환하므로 UPDATE 요청은 아래 CREATE 조립을 **지나가지 않는다.**

     🔴 `editedFields` 가 없으면 이 블록 자체가 없는 것과 같다. 그 칸을 보내는
     화면은 쿠팡 수정 화면 하나뿐이라, 기존 등록 트래픽은 예전 경로 그대로다.
  ══════════════════════════════════════════════════════════════════════════ */
  if (editedFields !== undefined) {
    /* 🔴 번호는 «우리가» 찾는다. 클라이언트가 준 번호로 읽지 않는다. */
    const link = await findChannelProductBySnapshot(snapshotId, "coupang");
    const execution = await executeCoupangUpdate({
      credentials,
      sellerProductId: link?.externalProductId ?? null,
      expectedExternalProductId,
      editedFields,
      /* 🔴 Master 에서 오는 것은 이 문자열 «하나» 다 — 전문이 아니다.
         `buildCoupangPayload` 도 같은 값을 쓴다(build-payload.ts: sellerProductName:
         listing.title). 같은 값을 빌더 «없이» 얻는다. */
      title: listing.title,
      /* ══ 🔴🔴 TRUST-01F 마감(CPO ②) — 쿠팡 UPDATE 가격 게이트 ══════════════════════
         PUT body 는 GET baseline 위에 수정분을 얹은 «전문» 이라 items[].salePrice(등록된 가격)가 «그대로 실린다».
         가격 변경 여부가 아니라 «가격을 실제로 전송하는가» 가 기준이다 ⟹ 실리면 확정 기록과 같아야 한다.
         가격이 하나도 실리지 않는 body 면 확인을 강제하지 않는다(NO_PRICE_IN_PAYLOAD).
         🔴 이 가격은 환율로 «계산하지 않았다»(쿠팡에 이미 있는 값) ⟹ 환율 근거 비교는 하지 않는다(fx: null). */
      beforeSubmit: async (outgoingBody) => {
        const verdict = await checkRegistrationPriceGate({
          snapshotId,
          workspaceId: access.user.workspaceId,
          channel: "coupang",
          outgoing: extractCoupangUpdateOutgoingPrices(outgoingBody, product),
          fx: null,
        });
        return verdict.ok ? { ok: true } : { ok: false, code: verdict.code, message: verdict.message };
      },
    });

    if (!execution.ok) {
      logStep("상품 수정", "failed", execution.message);
      const failed: ListingResult = withMeta({
        status: "FAILED",
        platform: "coupang",
        mode: "LIVE",
        retryable: execution.retryable,
        externalProductId: link?.externalProductId,
        ...(execution.priceGateCode ? { priceGateCode: execution.priceGateCode } : {}),
        error: {
          /* 읽기 실패·전송 실패는 쿠팡 쪽 사정이고, 나머지는 우리가 «보내지
             않기로 정한» 것이다 — 셀러가 할 일이 다르므로 구분해서 적는다. */
          step:
            execution.failure === "FETCH" ||
            execution.failure === "SUBMIT" ||
            execution.failure === "VERIFY"
              ? "COUPANG_API"
              : "VALIDATION",
          code:
            execution.failure === "FETCH" ||
            execution.failure === "SUBMIT" ||
            execution.failure === "VERIFY"
              ? "API004"
              : "CP005",
          message: execution.message,
          retryable: execution.retryable,
        },
      });
      await logRegistrationAttempt(failed, undefined, snapshotId, jobKey);
      return NextResponse.json(failed);
    }

    logStep("상품 수정", "success", `${execution.changed.length}개 항목을 수정했습니다.`);
    const updated: ListingResult = withMeta({
      status: "SUBMITTED",
      platform: "coupang",
      mode: "LIVE",
      retryable: false,
      externalProductId: execution.sellerProductId,
    });
    await logRegistrationAttempt(updated, undefined, snapshotId, jobKey);
    return NextResponse.json(updated);
  }

  const vendorUserId = await getVendorUserId();
  const sellerProfile = await getDefaultSellerProfile();
  /* TTAEJYO-PIVOT-03 — 판매자 «공통» 다섯 값은 배송 프로필이 아니라 여기서 온다.
     프로필을 하나 더 만들어도 이 값들이 갈라지지 않는다. 🔴 seller_settings 가
     비어 있는 동안에는 loadSellerSettings 안의 «임시 호환층» 이 기존 프로필을
     읽는다 — 전환 중에 쿠팡 실등록 경로가 한 번도 끊기지 않게 하려는 것이고,
     안정화 뒤 제거한다(PIVOT-03 ⑨). */
  const sellerSettings = await loadSellerSettings();
  /* 🔴 PIVOT-03 R6-FS — 「읽지 못했다」와 「값이 없다」는 다르다.
     값이 비어 있다고 막지 않는다(그건 채널별 completeness 정책이고 다른 문제다).
     조회 «자체» 가 실패했을 때만 멈춘다 — 그 상태로 진행하면 제조사가 빈 채로
     실제 상품이 올라가고, 경고 로그 한 줄만 남는다. */
  if (sellerSettings.failed) {
    logStep("판매자 정보 확인", "failed", SELLER_SETTINGS_UNAVAILABLE_MESSAGE);
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      error: {
        step: "VALIDATION",
        code: "CP009",
        message: SELLER_SETTINGS_UNAVAILABLE_MESSAGE,
        retryable: true,
        resolution: SELLER_SETTINGS_UNAVAILABLE_RESOLUTION,
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
  // Sprint A-12(작업3/4) — 제조자/원산지 우선순위: 상품 추출값 > 브랜드
  // 프로필 > SellerProfile 기본값. product.brand.value로 조회해서 없으면
  // null(build-payload.ts가 다음 우선순위로 자동 폴백).
  const brandProfile = await findBrandProfileByName(product.brand.value);
  if (!sellerProfile) {
    logStep("배송 프로필 확인", "failed", "등록된 배송 프로필이 없습니다.");
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      error: {
        step: "VALIDATION",
        code: "CP002",
        message: "배송 프로필이 아직 없습니다.",
        retryable: true,
        resolution: "설정 페이지에서 배송 프로필을 먼저 만들어주세요(최초 1회).",
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
  logStep("배송 프로필 확인", "success", `프로필 "${sellerProfile.name}" 사용`);

  // N-3.86 STEP3(대표님 지시: "설정이 공통 상세페이지의 유일한 기준") —
  // 클라이언트가 POST한 detailBlocks는 더 이상 읽지 않는다. 서버가 방금 조회한
  // sellerProfile.defaultDetailBlocks만으로 조립 순서를 결정한다.
  /* PRODUCT-INFO-UX-06 — 상품별 override 를 «서버가» 읽어 얹는다. override 가
     없으면 resolveProductDetailBlocks 가 기존 배열을 그대로 돌려주므로 payload
     가 byte 단위로 같다(클라이언트가 보낸 블록은 여전히 읽지 않는다). */
  const detailOverride = await loadProductDetailOverride(snapshotId, access.user.workspaceId);
  const resolvedDetailBlocks = resolveProductDetailBlocks(sellerProfile.defaultDetailBlocks, detailOverride);

  const descriptionTemplate = await getDefaultDescriptionTemplate();
  logStep(
    "설명 템플릿",
    descriptionTemplate ? "success" : "skipped",
    descriptionTemplate ? `템플릿 "${descriptionTemplate.name}" 병합` : "템플릿 없음 — AI 생성분만 사용",
  );

  // 출고지는 SellerProfile의 고정값 하나로 정확할 수 없다 — CartPilot 계정은
  // 해외구매대행(AGENT_BUY)만 등록하고, 실제 계정에 등록된 출고지가 전부 해외
  // 주소이며 나라마다 다르다(Wing 정책 문서로 확인: AGENT_BUY는 출고지가 반드시
  // 해외 주소여야 함). 그래서 등록 시점에 매번 최신 목록을 조회해서 상품의
  // 소싱 국가(sourceUrl 기반)에 맞는 출고지를 자동으로 고른다 — 조회/선택이
  // 실패하면 프로필에 저장된 값으로 폴백한다.
  let outboundShippingPlaceCode = sellerProfile.outboundShippingPlaceCode;
  const shippingPlaces = await fetchShippingPlaces(credentials);
  const sourceCountry = inferSourceCountry(product.sourceUrl);
  const selectedPlace = selectOutboundShippingPlace(sourceCountry, shippingPlaces.options);
  if (selectedPlace?.code != null) {
    outboundShippingPlaceCode = selectedPlace.code;
    logStep(
      "출고지 자동 선택",
      "success",
      `${selectedPlace.name}(${selectedPlace.code})${sourceCountry ? ` — 소싱 국가 ${sourceCountry} 매칭` : " — 최신 사용가능 출고지로 폴백"}`,
    );
  } else if (outboundShippingPlaceCode != null) {
    logStep("출고지 자동 선택", "skipped", "실시간 조회 실패 — 프로필 저장값으로 폴백");
  } else {
    logStep("출고지 자동 선택", "failed", shippingPlaces.error ?? "등록된 출고지가 없습니다.");
  }

  // 카테고리별 필수 구매옵션(attributes)/고시정보(notices)를 빈 배열로 보내면
  // 실제 쿠팡 API가 등록을 거부한다(실제 등록 시도로 확인: "고시정보 입력해야
  // 합니다") — 등록 직전에 실제 스키마를 조회해서 payload에 채워 넣는다.
  const categoryCode = resolveVerifiedCategoryCode(listing.category);
  // CPO 요구사항 — "추천 카테고리 -> 선택 카테고리 -> Verified 카테고리 -> Payload
  // 카테고리"가 실제로 같은 값인지 등록 이력에서 바로 확인할 수 있어야 한다.
  // 여기 candidate는 CategoryRecommendationPanel에서 사용자가 "선택"을 누른
  // 후보 그대로다(추천 목록과 분리된 별도 상태가 없다 — 즉 "추천"과 "선택"은
  // 이 시점엔 이미 같은 객체). categoryCode가 candidate.categoryCode와 다르면
  // resolveVerifiedCategoryCode 자체에 버그가 있다는 뜻이라 반드시 로그로
  // 남긴다.
  const selectedCandidate = listing.category.candidate;
  const selectedCandidateCode = selectedCandidate ? Number(selectedCandidate.id) : null;
  logStep(
    "카테고리 추적",
    categoryCode != null ? "success" : "failed",
    `선택="${selectedCandidate?.path?.join(" > ") ?? "없음"}"(id ${selectedCandidate?.id ?? "-"}, 검증됨=${selectedCandidate?.isVerifiedPlatformCode ?? false}) → Payload 카테고리 코드=${categoryCode ?? "null"}` +
      (selectedCandidate?.isVerifiedPlatformCode && categoryCode !== selectedCandidateCode
        ? " ⚠ 선택값과 Payload값 불일치"
        : ""),
  );
  // Sprint A-2.5(Category Resolver 2.0 KPI) — 클라이언트가 선택 시점에 이미
  // 기록해둔 predictResult/selectedResult/evidence(product.categoryResolverKpi)에
  // 이 등록에서 실제로 쓰인 finalRegistered만 더한다.
  categoryResolverKpiSnapshot = {
    predictResult: product.categoryResolverKpi?.predictResult ?? null,
    selectedResult: product.categoryResolverKpi?.selectedResult ?? null,
    finalRegistered:
      categoryCode != null ? { code: categoryCode, name: selectedCandidate?.name ?? "" } : null,
    manualOverride: product.categoryResolverKpi?.manualOverride ?? false,
    evidence: product.categoryResolverKpi?.evidence ?? [],
  };
  const categoryMeta = categoryCode != null ? await fetchCategoryMeta(credentials, categoryCode) : null;
  logStep(
    "카테고리 메타정보 조회",
    categoryMeta ? "success" : "skipped",
    categoryMeta
      ? `구매옵션 ${categoryMeta.attributes.length}개, 고시정보 카테고리 ${categoryMeta.noticeCategories.length}개 확인`
      : "카테고리 코드 없음 또는 조회 실패 — 구매옵션/고시정보 없이 시도",
  );

  // 브랜드명 문자열만 보내면 실제 쿠팡 API가 "브랜드 ID가 필요합니다"로 거부한다
  // (실등록 시도로 확인) — Wing에 등록된 brandId를 Brand Search API로 찾아야 한다.
  const resolvedBrand = listing.brand ? await resolveBrand(credentials, listing.brand) : null;
  // P1-1(Brand Resolver) 검증 요구사항 — "Raw → Rule Applied → Cleaned → Brand
  // Search API → Confidence"를 한 로그에서 추적할 수 있게(Explainable) 요청했다.
  // product.brandResolution은 정제로 값이 실제로 바뀐 경우에만 있다
  // (canonical-product.ts) — 안 바뀐 대다수 케이스는 "Raw" 줄 없이 Brand Search
  // 결과만 보여준다.
  const brandLogLines = [
    product.brandResolution
      ? `Raw "${product.brandResolution.raw}" → [${product.brandResolution.ruleApplied.join(", ")}] → Cleaned "${listing.brand}" (신뢰도: ${product.brandResolution.confidence})`
      : null,
    resolvedBrand
      ? `Brand API: "${resolvedBrand.brandName}"(${resolvedBrand.brandId}) 매칭`
      : "Brand API: 브랜드 미기재 또는 매칭 실패 — brandId 없이 시도",
  ].filter((line): line is string => line !== null);
  logStep("브랜드 조회", resolvedBrand ? "success" : "skipped", brandLogLines.join(" / "));
  // 운영 KPI 요구사항 — 이번 시도의 Brand Resolver 결과를 4개 카테고리로
  // 태깅해서 남긴다(Raw/Cleaned/Brand API Match/User Required). 이 값 자체를
  // 집계하는 대시보드는 아직 없다 — registration_attempts.steps에 매 시도마다
  // 쌓이므로, 나중에 "select count(*) ... where message like '%CLEANED%'"류
  // 쿼리로 누적 집계할 수 있는 최소 데이터만 지금 만들어 둔다.
  // 정제가 실제로 일어나지 않은 경우(product.brandResolution 없음)도 관리자
  // 화면/DB에는 남긴다 — "이 등록 건은 브랜드가 원본 그대로 쓰였다"는 것 자체가
  // 유의미한 정보다(정제 안 됨 = 원본이 이미 깨끗했다는 뜻).
  brandResolutionMeta = {
    raw: product.brandResolution?.raw ?? listing.brand ?? "",
    cleaned: listing.brand ?? "",
    ruleApplied: product.brandResolution?.ruleApplied ?? [],
    confidence: product.brandResolution?.confidence ?? "HIGH",
    brandId: resolvedBrand?.brandId ?? null,
    brandNameKr: resolvedBrand?.brandName ?? null,
  };
  logStep(
    "Brand Resolver KPI",
    "success",
    `RAW=${product.brand.value ? 1 : 0} / CLEANED=${product.brandResolution ? 1 : 0} / BRAND_API_MATCH=${resolvedBrand ? 1 : 0} / USER_REQUIRED=${resolvedBrand ? 0 : 1}`,
  );

  /* 🔴 S2-② — 환율 스냅샷의 출처는 **서버다**(client 가 보낸 값이 아니다).
     `fetchLiveExchangeRates()` = Frankfurter(ECB) → DB last_known → 비상 고정표.
     🔴 client 가 임의 환율을 보내는 통로를 만들지 않았다(CPO 지적 ④⑤). */
  const rateSnapshot = await fetchLiveExchangeRates();

  const payload = buildCoupangPayload(product, listing, {
    /* 🔴 S2-② — 옵션 차액 환산에 쓰는 환율표. 이 한 값이 빌더 안의 모든 단품에
       쓰이므로 단품끼리 다른 스냅샷을 볼 수 없다. */
    liveRates: rateSnapshot.rates,
    /* NEXT-04d Phase B-2 — 쿠팡 채널값(카테고리 동적 입력폼에 셀러가 채운
       답)은 이제 상품이 아니라 이 통로로 간다. 저장 위치는 그대로다. */
    binding: toCoupangBinding(product),
    sellerConfig: {
      vendorId: credentials.vendorId,
      vendorUserId,
      deliveryCompanyCode: sellerProfile.deliveryCompanyCode,
      returnCenterCode: sellerProfile.returnCenterCode,
      returnChargeName: sellerProfile.returnChargeName,
      companyContactNumber: sellerProfile.companyContactNumber,
      returnZipCode: sellerProfile.returnZipCode,
      returnAddress: sellerProfile.returnAddress,
      returnAddressDetail: sellerProfile.returnAddressDetail,
      outboundShippingPlaceCode,
      deliveryCharge: sellerProfile.deliveryCharge,
      returnDeliveryCharge: sellerProfile.returnDeliveryCharge,
      outboundLeadTimeDays: sellerProfile.outboundLeadTimeDays,
      manufacturer: sellerSettings.manufacturer ?? "",
      asContactNumber: sellerSettings.asContactNumber ?? "",
      qualityGuarantee: sellerSettings.qualityGuarantee ?? "",
      defaultCountryOfOrigin: sellerSettings.defaultCountryOfOrigin ?? "",
      topCommonImageUrl: sellerProfile.topCommonImageUrl,
      topCommonImageEnabled: sellerProfile.topCommonImageEnabled,
      bottomCommonImageUrl: sellerProfile.bottomCommonImageUrl,
      bottomCommonImageEnabled: sellerProfile.bottomCommonImageEnabled,
      kcExemptionText: sellerSettings.kcExemptionText ?? "",
    },
    descriptionTemplate: descriptionTemplate ?? undefined,
    categoryMeta,
    resolvedBrand,
    brandProfile: brandProfile
      ? {
          countryOfOrigin: brandProfile.countryOfOrigin,
          manufacturer: brandProfile.manufacturer,
          brandIntro: brandProfile.brandIntro,
        }
      : null,
    detailBlocks: resolvedDetailBlocks,
  });

  // Sprint B(Product Compliance Engine) — "등록됐다"가 아니라 "얼마나 실제
  // 판매/승인 가능한 수준으로 등록됐는가"를 0~100점 + "사용자 입력 필요" 목록으로
  // 계산한다. 등록 성공/실패와 무관하게(실패해도) 계산해서 남긴다 — 실패 원인
  // 진단에도 쓸 수 있다.
  const attributeResults = payload.complianceFieldResults.filter((r) => r.kind === "ATTRIBUTE");
  const noticeResults = payload.complianceFieldResults.filter((r) => r.kind === "NOTICE");
  complianceReport = buildComplianceReport(attributeResults, noticeResults);
  logStep(
    "Compliance 검증",
    complianceReport.verdict === "FAIL" ? "failed" : complianceReport.verdict === "WARNING" ? "skipped" : "success",
    `Compliance Score ${complianceReport.score}점 (필수옵션 ${complianceReport.requiredAttributeRate}%, 고시정보 ${complianceReport.requiredNoticeRate}%, 자동입력 ${complianceReport.autoResolvedCount}/${complianceReport.autoResolvedCount + complianceReport.userRequiredCount}, 평균신뢰도 ${Math.round(complianceReport.confidenceAvg * 100)}%, 승인가능성 ${complianceReport.approvalReadiness})` +
      (complianceReport.userInputNeeded.length > 0
        ? ` — 확인 필요: ${complianceReport.userInputNeeded.map((f) => f.fieldName).join(", ")}`
        : ""),
  );

  // Sprint A-4(작업3 — Payload QA) — 지금까지는 Compliance FAIL(KC/인증 등 법적
  // 필수 항목이 자리표시자)이어도 로그만 남기고 실제 쿠팡 API 제출까지 그대로
  // 진행됐다. 화면의 Sticky Summary/등록 버튼이 막아주는 게 정상 경로지만,
  // 클라이언트가 오래된 상태를 들고 있거나 그 판정을 우회해서 요청을 보내는
  // 경우까지 대비해 서버에서도 마지막으로 한 번 더 막는다 — 카테고리 미확정
  // 시 LIVE 차단(#175)과 같은 이유의 방어선이다.
  if (complianceReport.verdict === "FAIL") {
    const criticalFields = complianceReport.userInputNeeded
      .filter((f) => f.reasonCode === "CRITICAL")
      .map((f) => f.fieldName);
    logStep("Compliance 최종 확인", "failed", `법적 필수 항목 미확인으로 제출을 막았습니다: ${criticalFields.join(", ")}`);
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      payload,
      error: {
        step: "VALIDATION",
        // Sprint A-6(작업2) — isComplianceCritical()이 "kc"/"인증" 키워드로만
        // critical을 판단하므로(build-payload.ts) 이 분기의 criticalFields는
        // 항상 KC/인증 계열이다 — CP004(일반 옵션 누락)가 아니라 KC 전용
        // 코드로 분류해야 실패 원인 통계에서 "Attribute Mapper 문제"와 섞이지
        // 않는다.
        code: "CP007",
        message: `법적/컴플라이언스 필수 항목이 확인되지 않아 등록을 진행하지 않았습니다: ${criticalFields.join(", ")}`,
        retryable: true,
        resolution: "등록 화면에서 해당 항목(KC/인증 등)을 직접 입력한 뒤 다시 시도해주세요.",
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }

  const missing = missingSellerConfigFields(payload);
  if (missing.length > 0) {
    logStep("설정 확인", "failed", `필요한 값이 없습니다: ${missing.join(", ")}`);
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      payload,
      error: {
        step: "VALIDATION",
        code: classifyMissingSellerConfig(missing),
        message: `실제 등록에 필요한 값이 없습니다: ${missing.join(", ")}`,
        retryable: true,
        resolution: "설정 페이지에서 쿠팡 배송 설정을 채운 뒤 다시 시도해주세요.",
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
  logStep("설정 확인", "success", "카테고리/배송/반품 설정 확인 완료");

  // Sprint A-11(작업9) — 이번 스프린트 LIVE 시도 3회에서 실제로 확인된 쿠팡
  // 가격 제약(10원 단위, 반품배송비 상한)을 API 호출 전에 한 번 더 막는다.
  // build-payload.ts의 validateCoupangPricing()이 유일한 판정 로직이다(CP001류
  // 중복 방지) — 여기서는 그 결과만 보고 FAILED로 응답한다.
  const pricingIssues = validateCoupangPricing(payload, product);
  if (pricingIssues.length > 0) {
    const message = pricingIssues.map((i) => i.message).join(" ");
    logStep("가격 사전 검증", "failed", message);
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      payload,
      error: {
        step: "VALIDATION",
        code: "CP008",
        message,
        retryable: true,
        resolution: "판매가/반품배송비를 등록 화면에서 고친 뒤 다시 시도해주세요.",
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
  logStep("가격 사전 검증", "success", "판매가 10원 단위 · 반품배송비 상한 확인 완료");

  /* ══════════════════════════════════════════════════════════════════════════
     P0-CHANNEL-03 F-8 — 「만들 것인가 · 다시 만들 것인가」.

     🔴 쿠팡에는 «고치기» 가 없다. SmartStore 와 다른 점이 그것이고, 그것은
     구현을 덜 한 것이 아니라 확인되지 않은 것이다(channel-lifecycle.ts):
         update         UNKNOWN        문서 근거는 «있고» 실측 대기 → BLOCKED
         categoryUpdate NOT_SUPPORTED  공식 가이드가 「불가」로 «명시» → RECREATE

     🔴 Commerce-3(2026-09-26) — 이 줄이 「수정 엔드포인트 근거 «없음»」이라고
        적혀 있었다. STEP 6 조사(2026-09-26)가 PUT .../seller-products 와
        vendorItemId 별 가격/수량 PUT 을 문서로 확보하면서 capability 표는 그 이유를
        «문서 근거 확보 · 실측 대기» 로 바꿨는데, 이 주석만 옛 이유를 계속 말하고
        있었다. 같은 사실에 목소리가 둘이면 다음 사람이 여기를 읽고 이미 끝난
        조사를 다시 한다. 값(UNKNOWN)은 그대로다 — 문서가 늘었다고 올리지 않는다.
        전문: docs/p0-channel-03-step6-coupang-update-survey.md
     그래서 UPDATE 경로를 «만들지 않았다». 없는 것을 만들어 두면 다음 사람이
     「있으니까 쓸 수 있다」고 읽는다.

     🔴 판단은 여기서 하지 않는다 — resolveLifecycle() 이 한다. 이 자리는 사실을
     읽어다 주고 정해진 것을 실행할 뿐이다.

     🔴 연결이 없으면 예전과 «완전히 같은» CREATE 경로로 내려간다(기존 381
     snapshot 은 product_id 가 NULL 이라 항상 여기서 null 이다).
  ══════════════════════════════════════════════════════════════════════════ */
  const existing = await findChannelProductBySnapshot(snapshotId, "coupang");
  let plannedOperation: "CREATE" | "RECREATE" = "CREATE";

  if (existing) {
    logStep("현재 연결 확인", "success", `이미 등록돼 있습니다(sellerProductId=${existing.externalProductId}).`);

    const registered = await fetchRegisteredCoupangCategory(credentials, existing.externalProductId);
    if (!registered.ok) {
      /* 🔴 읽지 못하면 «정하지 않는다». 여기서 CREATE 로 내려보내면 중복이
         하나 더 생긴다 — 쿠팡 중복 3건이 그렇게 생겼다. */
      logStep("현재 카테고리 조회", "failed", registered.message);
      const result: ListingResult = withMeta({
        status: "FAILED",
        platform: "coupang",
        mode: "LIVE",
        retryable: true,
        payload,
        externalProductId: existing.externalProductId,
        error: {
          step: "COUPANG_API",
          code: "API004",
          message: `지금 등록돼 있는 내용을 읽지 못해 다시 등록할지 정할 수 없습니다: ${registered.message}`,
          retryable: true,
          resolution: "잠시 후 다시 시도해주세요. 계속 실패하면 Wing 에서 해당 상품이 아직 있는지 확인해주세요.",
        },
      });
      await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
      return NextResponse.json(result);
    }

    /* 🔴 카테고리 «하나만» 본다. 쿠팡은 그것으로 판단이 갈리고, 다른 필드를
       더 읽어도 결과가 달라지지 않는다 — 결과를 바꾸지 않는 비교를 실측한 적
       없는 응답 모양 위에 지어 올리지 않는다(_lib/registered-product.ts). */
    const sending = payload.displayCategoryCode == null ? null : String(payload.displayCategoryCode);
    const both = registered.displayCategoryCode != null && sending != null;
    const decision = resolveLifecycle("coupang", true, {
      /* 🔴 fields 를 «비워서» 넘긴다. 비교하지 않았다는 뜻이고, 바로 아래
         comparedEverything:false 가 그 사실을 말한다. 「바뀐 게 없다」가
         아니다 — 그렇게 읽히면 NOOP 이 나올 텐데, 나오지 않는 이유가 이것이다. */
      fields: [],
      category: both && registered.displayCategoryCode !== sending,
      categoryUnknown: !both,
      comparedEverything: false,
    });
    logStep(
      "작업 판단",
      "success",
      `${decision.operation} — 등록된 카테고리=${registered.displayCategoryCode ?? "읽지 못함"} · 보내려는 카테고리=${sending ?? "없음"}`,
    );

    if (decision.operation === "RECREATE") {
      if (!confirmRecreate) {
        /* 🔴 묻지 않고 만들지 않는다. 진행하면 옛 상품이 쿠팡에 그대로 남고
           새 상품이 하나 더 생긴다 — 그것을 어떻게 할지는 셀러의 사업 판단이다. */
        logStep("재등록 동의", "failed", "셀러 동의가 없어 진행하지 않았습니다.");
        const result: ListingResult = withMeta({
          status: "FAILED",
          platform: "coupang",
          mode: "LIVE",
          retryable: true,
          payload,
          externalProductId: existing.externalProductId,
          /* 🔴 SmartStore 와 «같은» 구조로 준다 — 화면이 채널마다 다른 방식으로
             동의 상태를 알아내게 하면 한 채널만 빠뜨리는 일이 생긴다. */
          needsConfirmation: {
            operation: "RECREATE",
            currentExternalProductId: existing.externalProductId,
            reason: decision.reason,
          },
          error: {
            step: "VALIDATION",
            code: "CP001",
            message: `${decision.reason} 진행하면 기존 상품(${existing.externalProductId})은 쿠팡에 그대로 남고 새 상품이 하나 더 생깁니다 — 확인 후 다시 요청해주세요.`,
            retryable: true,
            resolution: "새로 등록하기로 결정하셨다면 '새 상품으로 다시 등록'을 선택해 다시 시도해주세요.",
          },
        });
        await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
        return NextResponse.json(result);
      }
      logStep("재등록 동의", "success", "셀러가 새 상품으로 다시 등록하기를 선택했습니다.");
      plannedOperation = "RECREATE";
    } else {
      /* NOOP · BLOCKED — 쿠팡에 아무것도 보내지 않는다.
         🔴 여기 오는 대부분은 「수정 지원 여부가 확인되지 않았습니다」다.
         「안 된다」가 아니라 「모른다」 — 그 문장을 그대로 셀러에게 보낸다.
         🔴 operation 을 비운다. 아무것도 하지 않았다. */
      logStep("작업 없음", "failed", decision.reason);
      const result: ListingResult = withMeta({
        status: "FAILED",
        platform: "coupang",
        mode: "LIVE",
        retryable: decision.operation === "BLOCKED",
        payload,
        externalProductId: existing.externalProductId,
        error: {
          step: "VALIDATION",
          code: "CP005",
          message: decision.reason,
          retryable: decision.operation === "BLOCKED",
        },
      });
      await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
      return NextResponse.json(result);
    }
  }

  /* 🔴 마지막 빗장 — SmartStore route 와 같은 이유로 둔다. 여기서부터 아래는
     「쿠팡에 새 상품을 만든다」 이고, 연결이 있는데 RECREATE 동의 없이 도달했다면
     그것이 중복을 만든 경로다. 지금은 도달할 수 없지만 «도달할 수 없다» 에
     기대지 않는다. */
  /* 🔴 마지막 빗장 — SmartStore·LotteON 과 «같은 함수» 가 정한다(F-12a).
     쿠팡에도 중복 3건이 이미 있고(16336681622 · 16338809221 · 16340176952),
     그중 일부가 「연결은 없는데 이미 나가 있는」 경로로 생겼다.
     🔴 문구만 채널별로 다르고 «판단은 하나» 다 — 세 벌로 두면 갈라진다. */
  const gate = resolveCreateGate({
    hasChannelProduct: Boolean(existing),
    priorSuccess:
      plannedOperation === "RECREATE" ? false : await hasPriorSuccessfulAttempt(snapshotId, "coupang"),
    plannedOperation,
  });
  if (gate !== "ALLOW") {
    const message = createGateMessage(gate, "쿠팡", existing?.externalProductId);
    /* 🔴 P5.5-H(CPO ㉮) — 세 채널이 «같은» 헬퍼를 쓴다. 채널별로 복제하면
       반드시 갈라진다(이 스프린트가 반복해 고친 실수). */
    const notice =
      gate === "BLOCKED_PRIOR_SUCCESS"
        ? await buildExistingRegistrationNotice({ snapshotId, channel: "coupang", channelLabel: "쿠팡" })
        : null;
    logStep("중복 등록 차단", "failed", notice ? `${message} ${notice.message}` : message);
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      ...(notice ? { existingRegistration: notice.existingRegistration } : {}),
      retryable: gate === "BLOCKED_UNKNOWN",
      payload,
      externalProductId: existing?.externalProductId,
      error: {
        step: "VALIDATION",
        code: "CP005",
        message,
        retryable: gate === "BLOCKED_UNKNOWN",
        resolution:
          gate === "BLOCKED_UNKNOWN"
            ? "잠시 후 다시 시도해주세요."
            : gate === "BLOCKED_PRIOR_SUCCESS"
              ? /* 🔴 「상품번호를 확인하세요」로 끝내지 않는다 — 셀러는 그 번호를 모른다. */
                (notice?.message ??
                "이 상품의 쿠팡 연결 정보를 먼저 이어야 합니다(등록 이력의 상품번호 확인 필요).")
              : "새 상품으로 만들려면 '새 상품으로 다시 등록'을 선택해주세요.",
      },
    });
    /* 🔴 operation 을 적지 않는다 — 아무것도 하지 않았다. */
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }

  /* ══ 🔴🔴 TRUST-01F STEP 5 — 등록 가격 게이트(쿠팡 신규 등록) ══════════════════
     «외부로 나가는 그 payload» 의 items[].salePrice 를 옵션별로 검증한다. item ↔ variant 대응은
     빌더 순서 + itemName 옵션 접미사가 모두 맞을 때만 인정한다(outgoing-prices.ts).
     🔴 쿠팡 호출 «전» 에 끊는다. UPDATE(editedFields) 경로는 상품명만 보내고 가격 축을 «열지 않았다»
        (update-execution.ts — CoupangProductEdits 에 가격 칸이 없다) ⟹ 가격 검증을 강제하지 않는다. */
  const priceGate = await checkRegistrationPriceGate({
    snapshotId,
    workspaceId: access.user.workspaceId,
    channel: "coupang",
    outgoing: extractCoupangOutgoingPrices(payload, product, listing.title),
    /* 🔴 CPO ④ — buildCoupangPayload 에 넘긴 «그» 서버 환율. */
    fx: { source: rateSnapshot.source, rates: rateSnapshot.rates, rateDate: rateSnapshot.rateDate ?? null },
  });
  if (!priceGate.ok) {
    logStep("가격 확정 확인", "failed", priceGate.message);
    const result = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: false,
      payload,
      priceGateCode: priceGate.code,
      error: { step: "VALIDATION", code: "CP005", message: priceGate.message, retryable: false, resolution: "가격 확정 후 다시 등록해 주세요." },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
  logStep("가격 확정 확인", "success", priceGate.basis === "COST_VERIFIED" ? "원가가 확인된 상품입니다." : "셀러가 확정한 가격과 일치합니다.");

  try {
    const { value: response, attempts } = await withRetry(
      () => callCoupangApi(credentials, { method: "POST", path: CREATE_PRODUCT_PATH, body: payload }),
      isRetryableCoupangResponse,
    );
    if (attempts > 1) {
      logStep("API 호출", "success", `${attempts}번째 시도에서 응답을 받았습니다.`);
    }

    if (response.status === 401 || response.status === 403) {
      logStep("API 호출", "failed", "쿠팡이 인증 정보를 거부했습니다.");
      const result: ListingResult = withMeta({
        status: "FAILED",
        platform: "coupang",
        mode: "LIVE",
        retryable: false,
        payload,
        error: {
          step: "AUTHENTICATION",
          code: "API002",
          message: "쿠팡이 인증 정보를 거부했습니다.",
          retryable: false,
          resolution: "access key/secret key를 다시 확인해주세요.",
        },
      });
      await logRegistrationAttempt(result, response.body, snapshotId, jobKey);
      return NextResponse.json(result);
    }

    const parsed = response.body as CreateProductResponse;
    const succeeded = response.ok && parsed?.code === "SUCCESS";

    if (succeeded) {
      logStep("API 호출", "success", "쿠팡이 등록 요청을 수락했습니다.");
      logStep("완료", "success", "등록 완료");
      const result: ListingResult = withMeta({
        status: "SUBMITTED",
        platform: "coupang",
        mode: "LIVE",
        retryable: false,
        payload,
        externalProductId: parsed.data != null ? String(parsed.data) : undefined,
        submittedAt: new Date().toISOString(),
      });
      /* ══════════════════════════════════════════════════════════════════
         P0-CHANNEL-03 F-8 — 등록이 «성공했을 때만» 현재 연결을 반영한다.
         SmartStore F-5/F-7 과 같은 규약이고, 이유도 같다:

         🔴 실패한 시도로 ChannelProduct 를 만들면 다음 CREATE 가 막혀 셀러가
            영영 등록하지 못한다 — 그래서 이 자리(성공 경로)에만 있다.
         🔴 snapshot 이 아니라 «Product» 에 잇는다. 그래야 재분석으로 새
            snapshot 이 생겨도 연결이 끊어지지 않는다.
         🔴 product_id 가 없으면(기존 381건) 잇지 않는다 — 예전과 똑같이
            attempt 만 남는다. 정체성이 없다고 등록을 막지 않는다.
         🔴 DB 기록 실패가 등록 결과를 뒤집지 않는다. 상품은 이미 쿠팡에
            나갔다 — 기록이 안 됐다고 「실패」라고 말하면 그것이 거짓이다. */
      let channelProductId: string | null = null;
      if (plannedOperation === "RECREATE" && existing) {
        /* 🔴 새 번호를 못 읽었으면 갈아끼우지 않는다 — 없는 상품을 가리키는
           연결이 생기면 다음 등록이 그것을 기준으로 판단한다. */
        if (result.externalProductId) {
          const replaced = await replaceChannelProductLink(existing.id, result.externalProductId);
          channelProductId = replaced ? existing.id : null;
        } else {
          console.warn("[coupang/register] RECREATE 성공했으나 sellerProductId 를 읽지 못해 연결을 갈아끼우지 않았습니다.");
        }
      } else if (result.externalProductId) {
        const productId = await findProductIdBySnapshot(snapshotId);
        if (productId) {
          const linked = await linkChannelProduct({
            productId,
            channel: "coupang",
            externalProductId: result.externalProductId,
          });
          channelProductId = linked?.id ?? null;
        }
      }
      await logRegistrationAttempt(result, response.body, snapshotId, jobKey, {
        /* 🔴 추론하지 않는다 — 위에서 정해진 값을 그대로 적는다. */
        operation: plannedOperation,
        channelProductId,
      });
      if (snapshotId) await markSnapshotRegistered(snapshotId);
      return NextResponse.json(result);
    }

    const rawMessage = parsed?.message;
    const message =
      typeof rawMessage === "string" && rawMessage.trim() && rawMessage !== "[]"
        ? rawMessage
        : "쿠팡이 등록 요청을 거부했습니다.";
    const details = parsed?.details;
    logStep("API 호출", "failed", details ? `${message} (${details})` : message);
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      payload,
      error: {
        step: "COUPANG_API",
        // Sprint A-6(작업2) — 429는 "잠시 후 재시도하면 되는" 문제고 나머지
        // 5xx/4xx는 "데이터를 고쳐야 하는" 문제라 원인이 다르다 — 같은
        // API004로 뭉치면 실패 원인 통계에서 둘이 섞인다.
        code: response.status === 429 ? "API006" : isRetryableCoupangResponse(response) ? "API004" : "API005",
        message: details ? `${message} (${details})` : message,
        retryable: true,
        resolution: "표시된 원인을 확인하고 데이터를 고친 뒤 다시 시도해주세요.",
      },
    });
    await logRegistrationAttempt(result, response.body, snapshotId, jobKey);
    return NextResponse.json(result);
  } catch (error) {
    logStep(
      "API 호출",
      "failed",
      error instanceof Error ? error.message : "쿠팡 서버에 연결할 수 없습니다.",
    );
    const result: ListingResult = withMeta({
      status: "FAILED",
      platform: "coupang",
      mode: "LIVE",
      retryable: true,
      payload,
      error: {
        step: "NETWORK",
        code: "API003",
        message: error instanceof Error ? error.message : "쿠팡 서버에 연결할 수 없습니다.",
        retryable: true,
      },
    });
    await logRegistrationAttempt(result, undefined, snapshotId, jobKey);
    return NextResponse.json(result);
  }
}
