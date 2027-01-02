"use client";

import { SellerPriceBoard } from "./commerce/SellerPriceBoard";
import { SellerProductHeader, productHeaderView } from "./commerce/SellerProductHeader";
import { buildSellerPriceBoard } from "./commerce/seller-price-board";
import { SellerGuide } from "./commerce/SellerGuide";
import { buildSellerGuide } from "./commerce/seller-guide";
import { selectCandidateList } from "./commerce/mi-same-candidates";
import { marketAnchoredRecommendedPrice } from "./commerce/market-anchored-price";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CanonicalProduct,
  CanonicalProductCertification,
  SmartStoreKcDeclaration,
  CanonicalProductVariant,
  CommerceCategoryPathResult,
  FieldSource,
  LotteOnChannelInfo,
  PlatformId,
} from "@commerce/shared";
import { isOriginalPriceUsable } from "@commerce/shared";
import { buildProductIdentityDna } from "@commerce/shared";
/* P0-A.29-C — 육안 비교 카드에 넘길 «대표 이미지». 셀러가 누끼본을 골랐으면 그것을,
   아니면 원본을 돌려주는 기존 함수를 그대로 쓴다(선택 규칙을 여기서 다시 쓰지 않는다). */
import { getSelectedImageUrl } from "@commerce/shared";
import {
  buildResolverBiasedQuery,
  resolveProductSignals,
  ruleBasedCategoryProvider,
  UNRESOLVED_CATEGORY,
  type CategoryCandidate,
  type CategorySelection,
} from "@commerce/category";
import { mergeKeywords, mockProductContentProvider } from "@commerce/content";
import {
  buildComplianceReport,
  buildCoupangCompliance,
  isComplianceCritical,
  buildNaverProductPayload,
  LISTING_EXECUTORS,
  validateNaverPayload,
  type ComplianceFieldSource,
  type ComplianceReport,
  type CoupangCategoryMeta,
  type CoupangPayload,
  type ExecutionMode,
  type ListingResult,
  type ListingStatus,
  type LotteOnSellerSettingsInput,
  type NaverCategoryCandidate,
  type NaverPayloadValidationResult,
  type NaverProductRegistrationPayload,
  type BulkReferenceField,
  resolveDetailBlocks,
  type DetailPageBlock,
  type ProductDetailOverride,
  type PlatformConnectionStatus,
  type RegistrationHistoryEntry,
} from "@commerce/listing";
import {
  applyChannelPriceOverride,
  clearChannelPriceOverride,
  isVerifiedCategorySelected,
  PLATFORM_ADAPTERS,
  PLATFORM_ORDER,
} from "@commerce/marketplace";
import {
  DEFAULT_PRICE_BREAKDOWN_INPUT,
  DEFAULT_PRICE_ROUNDING_UNIT,
  resolveListingPrice,
  resolveSourcePrice,
} from "@commerce/pricing";
import { resolveCategoryCacheAction } from "./category-cache-hydrate";
import { AIContentPanel } from "./commerce/AIContentPanel";
import { BacklogPanel } from "./commerce/BacklogPanel";
/* 🔴 WU-149 STEP 1 — `ComparisonShopSearch` / `DomesticShopSearch` import 를 **뺐다**.
   두 컴포넌트 파일과 그 backend API 는 **그대로 있다**(엔진 보존 · `wu-149 M7`) —
   사라진 것은 **셀러 화면이 그것을 렌더하는 배선** 하나다. */
import {
  DomesticPriceIntelligencePanel,
  FINAL_VERDICT_COPY,
  MARKET_VERDICT_ANCHOR_ID,
  MarketIntelligenceSkeleton,
  PRICE_CALCULATION_ANCHOR_ID,
  PRICE_COMPARISON_ANCHOR_ID,
  /** 🔵 MI-REVIEW-MATCH-DISPLAY-1 — 세 화면이 **이 함수 하나** 로 판정 문구를 만든다. */
  resolveSellVerdictCopy,
} from "./commerce/DomesticPriceIntelligencePanel";
import type {
  MarketComparisonInput,
  PriceLevel,
  SellerFinalVerdict,
  SellVerdictRepresentativeCode,
} from "./commerce/DomesticPriceIntelligencePanel";
import type { NeedsInfoFacts } from "./commerce/judgement-summary";
/**
 * 🔴🔴 WU-132 ①②③ — 화면에 **하나뿐인** 동일상품 가격 비교 영역. MI 패널 안의
 *    `unified-price-comparison` 을 **대체** 한다(영역을 둘 두지 않는다).
 */
import { MarketPriceComparison, type ReviewRefreshStatus } from "./commerce/MarketPriceComparison";
/**
 * 🔵🔵 SELLER-DECISION-UI-1 ⒜ — `SellerCandidateCards` **import 를 뺐다**(셀러 노출 제거).
 * 🔴 **컴포넌트 파일은 지우지 않았다** — WU-091 네 조건과 국내/해외 동일 템플릿 계약이
 *    그 파일에 들어 있고, 그 계약은 `seller-candidate-cards-1` 이 **직접 마운트해** 지킨다.
 * 🔴 후보 데이터(`marketComparison.rows`)는 **그대로** 아래 결론 영역이 쓴다(배선 삭제 0).
 */
/**
 * 🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 잔여 — **상품 판단 요약의 유일한 렌더 주인.**
 * 🔴 값을 만들지 않는다 — 패널이 올려보낸 입력을 그대로 그린다(재계산 0).
 */
import { ProductJudgementSummary } from "./commerce/ProductJudgementSummary";
import { OverseasCostReviewView, type OverseasCostReview } from "./commerce/OverseasCostReviewView";
import type { JudgementSummaryInput } from "./commerce/judgement-summary";
import { resolveSellVerdict, type ScopedSellVerdict } from "./commerce/sell-verdict-scope";
import { applyChannelNoticeOverride, type ChannelNoticeOverrideEdit } from "@commerce/listing";
import { ActionCenter, type ChecklistItem } from "./commerce/ActionCenter";
import { AuditLogPanel } from "./commerce/AuditLogPanel";
// MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 해외 가격비교 패널이 만든 요약을
// MI로 옮기는 통로. 이 파일은 요약을 **만들지 않는다**(값을 들고만 있는다) —
// 만들기 시작하면 같은 조회 결과에 대한 요약 규칙이 두 벌이 된다.
import type { MarketEvidenceSummary } from "./commerce/market-evidence";
import { ImageInlineEditor } from "./ImageInlineEditor";
import { ListingConfirmationModal, type ListingProgressStep } from "./commerce/ListingConfirmationModal";
import { LotteOnRegistrationPanel } from "./commerce/LotteOnRegistrationPanel";
import {
  buildLotteOnMissingInfo,
  lotteOnFixLocationToMissingKind,
  computeLotteOnRegistrationReadiness,
  fromLotteOnChannelInfo,
  resolveCommonCategorySources,
  toLotteOnChannelPayload,
  type LotteOnValidationSnapshot,
} from "./commerce/lotteon-channel-form";
/* 🔴 `@/lib/seller-settings` 가 아니라 `-messages` 다 — 전자는 supabase-admin 을
   끌고 와서 클라이언트 번들을 깨뜨린다(실측: build 실패). */
import {
  SELLER_SETTINGS_UNAVAILABLE_MESSAGE,
  SELLER_SETTINGS_UNAVAILABLE_RESOLUTION,
} from "@/lib/seller-settings-messages";
import {
  isOriginMissing,
  MissingFieldsBulkPanel,
  ORIGIN_DETAIL_REFERENCE_VALUE,
} from "./commerce/MissingFieldsBulkPanel";
import { ProductDetailBlocksPanel } from "./commerce/ProductDetailBlocksPanel";
import type { NaverResolveResponse } from "./commerce/NaverPayloadPreview";
import { PlatformPreview } from "./commerce/PlatformPreview";
import { useManufacturerResolution } from "./commerce/use-manufacturer-resolution";
import { readinessStateToLevel } from "./commerce/readiness-state";
import type { PriorityItem, ReadinessLevel, RegistrationReadinessState } from "./commerce/readiness-state";
// REGISTRATION-UX-1 — 채널 탭을 열지 않아도 준비 상태를 계산하기 위해
// PlatformPreview가 쓰는 것과 동일한 함수를 그대로 가져온다(새 판정 없음).
import { computeChecklistReadiness } from "./commerce/readiness";
import { buildPriorityItems, resolveRegistrationReadinessState } from "./commerce/RegistrationStatusBanner";
import { RegistrationHistoryPanel } from "./commerce/RegistrationHistoryPanel";
import { CommerceSelector } from "./commerce/CommerceSelector";
import { RecreateConsentPanel } from "./commerce/RecreateConsentPanel";
import { UpdateConfirmPanel } from "./commerce/UpdateConfirmPanel";
import { ChannelEditPanel } from "./commerce/ChannelEditPanel";
import { ChannelEditLoaderCard, ChannelEditSummary } from "./commerce/ChannelEditSummary";
import {
  blindTouchSignals,
  channelEditDraft,
  type ChannelEditModel,
} from "./commerce/channel-edit-model";
/* 🔴 Sprint A — 채널 API 모양은 어댑터에서 끝난다. 이 화면은 «중립 통화» 만 본다. */
import { smartStoreEditAdapter } from "./commerce/edit-adapters/smartstore";
/* 🔴 Phase 3 — 「이 커머스가 수정 화면을 가질 수 있는가」는 «등록표» 가 답한다.
   화면이 커머스 이름을 나열하면 커머스가 늘 때마다 여기를 고쳐야 한다. */
import { editAdapterFor } from "./commerce/edit-adapters";
import type { EditableField } from "./commerce/channel-field-capability";
import type { ChannelFieldValues } from "./commerce/commerce-edit-adapter";
import { LegacyLinkPanel } from "./commerce/LegacyLinkPanel";
import {
  COMMERCE_ORDER,
  LOTTEON_COMMERCE_ID,
  type CommerceLastAttempts,
  type CommerceChannelConnections,
  type CommerceMissingByChannel,
  type CommerceMissingItem,
  commerceLabel,
  isAlreadyRegistered,
  blocksRegistrationRequest,
  registrationBasisNote,
  resolveRegistrationState,
  classifyMissing,
  isPlatformCommerce,
  type CommerceId,
  type CommerceOutcome,
  type CommerceOutcomes,
} from "./commerce/commerce-registry";
import { WorkflowPanel } from "./commerce/WorkflowPanel";
import { PRICE_SURFACE_ANCHOR_ID, StageBody } from "./commerce/StageBody";
import { PriceEditor } from "./commerce/PriceEditor";
import { PriceCalculationDetail } from "./commerce/PriceCalculationDetail";
// MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 상세 계산과 수익성 요약이 같은 숫자를
// 말하게 하는 단 하나의 함수. 여기서 한 번, 상세 계산이 draft로 한 번 부른다.
import { computeProfitabilityNumbers } from "./commerce/profitability";
import { isCostBasisLoading, resolveDisplayCostBasis } from "./commerce/cost-basis";
import { buildRegistrationChannels } from "./commerce/registration-channels";
import { resolveStageFocus, type WorkSurface } from "./commerce/stage-focus";
import {
  MARKET_SIGNAL_NOT_STARTED,
  resolveWorkflow,
  type MarketSignal as WorkflowMarketSignal,
  type WorkflowChannel,
  type WorkflowNavTarget,
} from "./commerce/workflow";
import { SourceDataView } from "./commerce/SourceDataView";
import type { WorkspaceItem } from "./types";
import { withReadonlyVerify } from "@/lib/readonly-verify";

/**
 * LOTTEON COMMERCE SPRINT 2 Phase 3(CPO 확정, 2026-09-14) — "lotteon"은
 * **PlatformId가 아니다.** PlatformId 유니언을 넓히면 그 값을 소진 검사하는
 * 곳(PLATFORM_ADAPTERS / LISTING_EXECUTORS / PLATFORM_CATEGORY_TABLES /
 * FIELD_CAPABILITY_MATRIX …)과 이미 동작 중인 Naver/Coupang 등록 경로를 전부
 * 흔들게 된다. 그래서 이 화면 안에서만 쓰는 탭 값으로 더한다 — 아래
 * isPlatformTab()이 "이 탭이 기존 플랫폼 어댑터 경로를 타는가"의 유일한 판정이고,
 * 롯데ON 탭은 자체 패널(LotteOnRegistrationPanel) + 서버 라우트만 쓴다.
 */
/* N-05 STEP 2 — 탭 키와 커머스 식별자는 «같은 글자» 다. 따로 적어 두면 언젠가
   한쪽만 바뀐다(그리고 그때 탭은 열리는데 등록 목록에는 없는 채널이 생긴다). */
const LOTTEON_TAB = LOTTEON_COMMERCE_ID;
type CommerceTab = "source" | "content" | CommerceId;

/** 기존 어댑터/Executor 경로를 타는 탭인지. false면 PLATFORM_ADAPTERS를
 * 인덱싱하면 안 된다(undefined가 되어 렌더 중에 터진다). */
function isPlatformTab(tab: CommerceTab): tab is PlatformId {
  return tab !== "source" && tab !== "content" && tab !== LOTTEON_TAB;
}

/** 아직 구현되지 않아 탭에서 비활성화하고 SOON 배지로 표시하는 플랫폼/기능 —
 * 백로그 패널에도 같은 목록을 보여준다. */
const SOON_PLATFORMS = new Set<PlatformId>(["smartstore", "elevenst"]);

/**
 * N-05 STEP 2 — 롯데ON 의 「아직 채워야 하는 항목」 자리표.
 *
 * 🔴 롯데ON 패널은 부족 항목의 **개수만** 보고한다(목록은 패널 안에서만 산다).
 * 화면의 채널 목록은 개수(`blockingCount`)만 읽으므로 자리만 채우면 되고,
 * 없는 항목 이름을 지어내지 않는다 — 그래서 label 이 「확인 필요」 한 마디다.
 */
const LOTTEON_MISSING_ITEM: PriorityItem = {
  key: "lotteon-missing",
  label: "확인 필요",
  sourceItems: [],
};

/**
 * LOTTEON COMMERCE SPRINT 3(CEO 확정, 2026-09-14) — 상품등록 화면이 **보여주는**
 * 채널 목록.
 *
 * 11번가는 이 화면에서 빠진다. 빠지는 곳은 여기 한 줄뿐이고,
 * `PLATFORM_ORDER`(packages/marketplace) · `PlatformId` · 11번가 어댑터는 **한
 * 줄도 건드리지 않았다**(CEO 명시: "UI 제거만 허용"). 즉 이것은 기능 삭제가
 * 아니라 화면에서 안 보이게 하는 것이고, 되살리려면 이 filter 하나만 지우면
 * 된다.
 *
 * 채널을 나열하는 자리는 전부 이 배열 하나를 봐야 한다 — 탭 줄과 Action Center,
 * ④ 흐름이 각자 다른 목록을 쓰면 "탭에는 없는데 오른쪽 카드에는 있는" 채널이
 * 생긴다(이 화면이 이미 여러 번 겪은 종류의 불일치다).
 */
const WORKSPACE_PLATFORM_ORDER: PlatformId[] = PLATFORM_ORDER.filter((id) => id !== "elevenst");

const INITIAL_CATEGORY_MAPPINGS: Record<PlatformId, CategorySelection> = {
  smartstore: UNRESOLVED_CATEGORY,
  coupang: UNRESOLVED_CATEGORY,
  elevenst: UNRESOLVED_CATEGORY,
};

const INITIAL_LISTING_STATES: Record<PlatformId, ListingStatus> = {
  smartstore: "DRAFT",
  coupang: "DRAFT",
  elevenst: "DRAFT",
};

const INITIAL_LISTING_RESULTS: Record<PlatformId, ListingResult | null> = {
  smartstore: null,
  coupang: null,
  elevenst: null,
};

const TAB_LABELS: Record<"source" | "content", string> = {
  source: "상품 정보",
  content: "AI 콘텐츠",
};

/**
 * CanonicalProduct 하나를 들고 있다가 상품 정보 / AI 콘텐츠 / 스마트스토어 / 쿠팡 /
 * 11번가 탭을 전환할 때마다 같은 데이터를 해당 플랫폼 Adapter에 통과시켜 다시
 * 렌더링한다. 플랫폼별로 데이터를 복제하지 않는다 — 새 플랫폼을 추가하려면
 * PLATFORM_ADAPTERS에 Adapter 하나만 등록하면 이 컴포넌트는 그대로 재사용된다.
 *
 * product는 이 컴포넌트가 소유하지 않는다(controlled) — page.tsx가 이미지 카드의
 * 원본/누끼 후보 전환도 같은 product state에 반영해야 하므로, 소유권이 상위로
 * 올라가 있어야 두 UI(이미지 카드 / 등록 Preview)가 항상 같은 값을 본다.
 */
export function CommerceWorkspace({
  product,
  onUpdateProduct,
  items,
  thumbnails,
  representativeId,
  onPreviewImage,
  onSetRepresentative,
  onToggleGalleryUsage,
  onToggleDescriptionUsage,
  onMoveImage,
  onAddImage,
  onRemoveImage,
  addingImage,
  developerMode,
  analysisStartedAt,
  snapshotId,
  productId,
  jobKey,
  initialCategoryMappings,
  onCategoryMappingsChange,
  initialDetailOverride,
  onDetailOverrideChange,
  categoryCachePriming,
  priceCheckPriming,
  autoCheckResult,
}: {
  product: CanonicalProduct;
  /* 🔴 WU-149 STEP 1 — 여기 있던 `marketCategoryProfileId?: string` 를 **지웠다**.
     GOLF-01-WIRE 가 그 값을 흘린 목적지는 셀러 화면의 `ComparisonShopSearch` 하나였고
     그 표가 제거됐다 ⟹ 이 컴포넌트에는 그 값을 쓸 곳이 없다.
     🟢 조사 카테고리 자체는 **엔진에서 그대로 살아 있다** — `page.tsx` 가 스냅샷 저장
     payload 에 싣고 서버가 `resolveMarketCategoryScopes` 로 거른다(국내·해외 공통). */
  onUpdateProduct: (updater: (prev: CanonicalProduct) => CanonicalProduct) => void;
  items: WorkspaceItem[];
  thumbnails: Record<string, string>;
  representativeId: string | null;
  onPreviewImage: (id: string) => void;
  onSetRepresentative: (id: string) => void;
  onToggleGalleryUsage: (id: string) => void;
  onToggleDescriptionUsage: (id: string) => void;
  onMoveImage: (id: string, direction: "up" | "down") => void;
  /** CEO 지시(2026-08-24, CPO 부재중): "각 커머스별 이미지는 제거하고 공통인
   * 상품정보에서만 관리". 이 두 콜백은 아래 "source" 탭의 ImageInlineEditor
   * 에게만 넘긴다 — PlatformPreview(커머스 탭)에는 더 이상 이미지 섹션 자체가
   * 없다. */
  onAddImage: (file: File) => void;
  onRemoveImage: (id: string) => void;
  addingImage: boolean;
  /** P0-UI Epic 1/4 — Payload JSON/개발 로그 등은 이 값이 true일 때만 보여준다. */
  developerMode: boolean;
  /** Sprint A-6(작업4 — 등록 소요시간 측정) — page.tsx가 URL 제출 시점에 잰
   * epoch ms. 없으면(예: 재시도로 이 화면에 다시 진입한 경우) 총 소요시간은
   * 생략하고 에디터 소요시간만 잰다. */
  analysisStartedAt?: number | null;
  /** "최근 작업" 스냅샷에서 이어서 등록하는 경우 저장된 스냅샷 id — LIVE 등록
   * 시 그대로 executor에 넘겨 registration_attempts.snapshot_id로 남긴다. */
  snapshotId?: string | null;
  /**
   * `ProductSnapshot.productId` — `/api/products/[productId]/…` 의 «키» 다.
   *
   * 🔴 WU-058 — 원래 이 값의 소비자는 ③ 소싱 선택 패널이었고 **그 UI 는 제거됐다**.
   *    남은 소비자를 확인한 뒤에만 이 prop 을 떼어낸다(지금은 그대로 둔다).
   * 🔴 `null` 은 「후보가 없다」가 아니라 «상품 정체성이 아직 없다» 는 뜻이다.
   * 🔴 권한 근거로 쓰지 않는다 — 그 라우트가 세션 workspace 로 다시 판단한다.
   */
  productId?: string | null;
  /** Sprint B-1(CPO 지시) — snapshotId와 함께 첫 스냅샷 저장 시점에 서버가
   * 채번해서 내려준 사람이 읽을 수 있는 작업번호("JOB-260819-001"). 아직
   * 한 번도 저장 안 됐으면(분석 직후) null. */
  jobKey?: string | null;
  /** N-3.12 Phase 2 P0① — 카테고리 선택은 그동안 이 컴포넌트의 로컬 state로만
   * 살아있었다(새로고침/재오픈 시 초기화되는 실제 버그의 원인). mirror-up
   * 방식으로 page.tsx가 값을 미러링해 스냅샷에 저장하고,
   * 재오픈 시 이 초기값으로 되돌려준다 — product처럼 완전히 controlled로
   * 끌어올리진 않는다(이 컴포넌트 내부에서 매우 자주 갱신되는 값이라 상위로
   * 완전히 옮기면 변경 범위가 커진다). */
  initialCategoryMappings?: Record<PlatformId, CategorySelection>;
  onCategoryMappingsChange?: (mappings: Record<PlatformId, CategorySelection>) => void;
  /** PRODUCT-INFO-UX-06 — 상품별 상세페이지 override. categoryMappings 와 «같은»
   * 방식으로 page.tsx 에 미러링해서 스냅샷 workspace 에 저장한다. */
  initialDetailOverride?: ProductDetailOverride;
  onDetailOverrideChange?: (override: ProductDetailOverride | undefined) => void;
  /** P-13C-2 NEXT Sprint 2(CPO 지시, 2026-09-01) — page.tsx가 스냅샷 최초 저장
   * 직후 백그라운드로 categoryRecommendationCache를 확보하는 중(fetch가 아직
   * 안 끝남)에는 true다. 이 값이 true인 동안 쿠팡 탭 자동 하이드레이트
   * effect는 "캐시 없음"으로 섣불리 판단하지 않고 기다린다 — 원래
   * autoFetchedForRef가 sourceUrl 최초 진입 시점에 한 번 잠기기 때문에, 그
   * 순간 캐시가 아직 도착 전이면 실시간 재조회가 발생하고 이후 캐시가
   * 도착해도 절대 재평가되지 않는 레이스가 있었다(P-13C-2 NEXT STEP2에서
   * 확정). */
  categoryCachePriming?: boolean;
  /** P-18(CPO 지시, 2026-09-01) — 최초 스냅샷 생성 직후 자동으로 쏘는 가격
   * 확인(POST /api/price-history/check)이 아직 응답 전인 동안 true.
   * DomesticPriceIntelligencePanel에 그대로 전달해 "확인 중" 로딩 상태를
   * 보여주고, false로 바뀌면 패널이 자기 데이터를 다시 읽게 한다. */
  priceCheckPriming?: boolean;
  /** 🔴 WU-082 — 자동 1회차 POST /check 의 **응답 그대로**. 서버가 낸 값이고 여기서 가공하지 않는다. */
  autoCheckResult?: unknown;
}) {
  // Sprint A-6(작업4) — 이 컴포넌트가 처음 마운트되는 시점 = AI 분석이 끝나고
  // Registration Editor가 실제로 뜬 시점이다. useState 초기화 함수는 최초
  // 렌더에서 딱 한 번만 실행되므로 재렌더마다 값이 바뀌지 않는다.
  const [editorEnteredAt] = useState(() => Date.now());
  const setProduct = onUpdateProduct;
  // Sprint A-10(작업6 — CEO 지시: "URL 분석→쿠팡 수정→설정→뒤로가기→쿠팡 수정
  // 화면 유지") — page.tsx의 sessionStorage 복원(A-9-6)은 product/items 등
  // 분석 결과만 복원했지, 어느 탭이 열려 있었는지는 기억하지 못했다. 그래서
  // Settings에 갔다가 뒤로가기하면 상품 데이터는 그대로인데 탭만 "source"로
  // 되돌아갔다. 이 컴포넌트가 다시 마운트될 때(= 페이지를 벗어났다 돌아올 때)
  // 마지막으로 보던 탭을 그대로 복원한다.
  const TAB_STORAGE_KEY = "cartpilot-pipeline-tab-v1";
  const [tab, setTab] = useState<CommerceTab>(() => {
    if (typeof window === "undefined") return "source";
    try {
      const saved = sessionStorage.getItem(TAB_STORAGE_KEY);
      if (
        saved === "source" ||
        saved === "content" ||
        saved === LOTTEON_TAB ||
        WORKSPACE_PLATFORM_ORDER.includes(saved as PlatformId)
      ) {
        return saved as CommerceTab;
      }
    } catch {
      // sessionStorage 접근 불가 — 기본값(source)으로 시작한다.
    }
    return "source";
  });

  // N-4.08 STEP6-4(CPO 지시: "상단 커머스 탭에 상태를 표시") — PlatformPreview가
  // (그 탭이 활성화되어 있는 동안) 계산해서 보고해주는 4-state를 플랫폼별로
  // 캐싱한다. payloadPreview/naverValidation 자체는 지금도 활성 탭에서만
  // 계산되므로(회귀 위험이 큰 "두 플랫폼 항상 동시 계산" 구조 변경은 이번
  // STEP 범위에서 하지 않는다), 한 번도 연 적 없는 탭은 배지가 비어있다 — 탭을
  // 한 번 열면 그 이후로는 다른 탭에 가 있어도 마지막 계산값이 남는다.
  const [platformReadiness, setPlatformReadiness] = useState<
    Partial<
      Record<PlatformId, { state: RegistrationReadinessState; priorityItems: PriorityItem[]; requiredTotal: number }>
    >
  >({});
  /* N-06 C-5 — `requiredTotal` 이 늘었다. 🔴 새 판정이 아니라, 채널 화면이 이미
     계산해 둔 필수 항목 수를 올려 보내기만 하는 것이다. */
  function handleReadinessChange(
    platformId: PlatformId,
    state: RegistrationReadinessState,
    priorityItems: PriorityItem[],
    requiredTotal: number,
  ) {
    setPlatformReadiness((prev) => {
      const existing = prev[platformId];
      if (
        existing &&
        existing.state === state &&
        existing.priorityItems.length === priorityItems.length &&
        existing.requiredTotal === requiredTotal
      ) {
        return prev;
      }
      return { ...prev, [platformId]: { state, priorityItems, requiredTotal } };
    });
  }

  /**
   * LOTTEON COMMERCE SPRINT 4(CEO 확정, 2026-09-14) — 롯데ON 탭이 보고하는
   * 등록 가능성. platformReadiness와 **같은 자리, 다른 그릇**이다 — 롯데ON은
   * PlatformId가 아니라서 그 Record에 들어갈 수 없다(타입이 막는다).
   *
   * 🔴 여기서 판정하지 않는다. 패널이 서버 검증(validateLotteOnPayload) 결과를
   * 센 값을 그대로 받는다 — 탭 배지가 탭 안의 숫자보다 낙관적으로 말할 경로가
   * 없다.
   */
  /**
   * N-05-A(CPO 확정, 2026-09-23) — **이번에 등록할 커머스.**
   *
   * 🔴 저장하지 않는다. workspace jsonb 에도 DB 에도 넣지 않고, 새로고침하면
   * 비워진다(CPO 확정 ② ㉮). 「어디에 등록할 것인가」는 상품의 속성이 아니라
   * **지금 이 순간의 의도**라서다. 실제로 써 본 뒤 저장이 필요하다고 확인되면
   * 그때 별도 결정한다.
   *
   * 🔴 빈 상태로 시작한다. 미리 켜 두면 셀러가 «고른 적 없는» 채널로 등록이
   * 나갈 수 있고, 고르는 행위 자체가 의사표시라는 이 화면의 전제가 무너진다.
   */
  /* ══ P2-1 B (CPO 확정, 2026-10-04) — N-07-01 의 채널별 옵션을 «폐기했다» ══════
     여기 있던 `includeRepresentativeInAdditional` 상태를 지웠다.

     🔴 그 옵션은 「모든 이미지를 보낸다」가 아니었다. 실제 동작은 **스마트스토어
     추가 이미지 목록 맨 앞에 대표를 한 번 더 넣는 것** 이었다 — 세 채널 모두 이미
     대표를 싣고 있으므로(쿠팡 imageOrder 0 · 롯데ON gallery[0] rprtImgYn="Y" ·
     스마트스토어는 representativeImage 칸이 따로 있다) 그것은 «중복 전송» 이다.

     CPO 가 요구한 「대표 + 추가 전체」는 **상세설명** 축이고, 공통 지점 한 곳에서
     해결했다(canonical-product.ts 의 `useInDescription: true`). 그래서 채널별
     선택 개념 자체가 필요 없어졌다 — 화면에서 고르게 하지 않는다. */
  const [selectedCommerces, setSelectedCommerces] = useState<CommerceId[]>([]);
  /** 지금 등록 중인 커머스(순차 실행). null 이면 실행 중이 아니다. */
  const [multiRunning, setMultiRunning] = useState<CommerceId | null>(null);
  /** 채널별 결과 요약. 선택하지 «않은» 커머스는 키 자체가 없다. */
  const [commerceOutcomes, setCommerceOutcomes] = useState<CommerceOutcomes>({});
  /**
   * N-06-B — 이 상품이 «실제로» 어느 커머스에 올라가 있나.
   *
   * 🔴 화면 state 는 세션 한정이라 새로고침하면 방금 등록한 상품도 「미등록」으로
   * 보였다(N-06-A 조사). 영속 사실은 registration_attempts 하나뿐이라 그것을 읽는다.
   * 새 저장소를 만들지 않는다.
   */
  const [commerceLastAttempts, setCommerceLastAttempts] = useState<CommerceLastAttempts>({});
  /**
   * P0-CHANNEL-03 F-10 — «지금 어디에 나가 있는가»(channel_products).
   *
   * 🔴 이력과 «다른 것» 이다. 이력은 무엇을 시도했는가이고, 이쪽은 현재 상태다.
   * 재분석하면 새 snapshot 이 생겨 이력은 비지만, 연결은 Product 에 매달려
   * 있어 그대로다 — 그것이 이 값을 따로 들고 오는 이유 전부다.
   */
  const [commerceConnections, setCommerceConnections] = useState<CommerceChannelConnections>({});
  /** 이 snapshot 이 Product 에 속해 있는가. 기존 381건은 false. */
  const [hasProductIdentity, setHasProductIdentity] = useState(false);
  const refreshAttempts = useCallback(async () => {
    if (!snapshotId) return;
    try {
      const res = await fetch(`/api/snapshots/${snapshotId}/attempts`);
      const data = (await res.json()) as {
        ok?: boolean;
        lastAttempts?: CommerceLastAttempts;
        connections?: CommerceChannelConnections;
        hasProductIdentity?: boolean;
      };
      // 🔴 실패를 «이력 없음» 으로 덮지 않는다 — 등록된 상품이 미등록으로 보이면
      //    셀러가 두 번 등록할 수 있다. 못 읽었으면 직전 값을 그대로 둔다.
      if (!data.ok) return;
      if (data.lastAttempts) setCommerceLastAttempts(data.lastAttempts);
      /* 🔴 연결도 같은 규칙이다. 「연결이 없다」와 「응답을 못 읽었다」를 섞으면,
         서버가 못 읽은 것을 「안 나가 있다」로 읽게 된다. */
      if (data.connections) setCommerceConnections(data.connections);
      if (typeof data.hasProductIdentity === "boolean") setHasProductIdentity(data.hasProductIdentity);
    } catch {
      /* 그대로 둔다 */
    }
  }, [snapshotId]);
  useEffect(() => {
    void refreshAttempts();
  }, [refreshAttempts]);

  /**
   * N-06-B-3 — **롯데ON 준비 확인은 «부를 때만» 한다.**
   *
   * 🔴 화면을 열자마자 호출하지 않는다. 롯데ON 검증은 서버가 매번 207 Identity 를
   * 조회하는 비용이 있고, 셀러가 «고르지도 않은» 채널 때문에 그 비용을 치르게
   * 할 이유가 없다(CPO 확정 ㉯). 고르고 [등록 준비 확인]을 눌렀을 때만 돈다.
   */
  const [checkingReadiness, setCheckingReadiness] = useState(false);
  /** C-3 — 롯데ON 부족 항목 «목록». 개수만 올리던 것을 이름까지 올린다. */
  const [lotteOnMissing, setLotteOnMissing] = useState<CommerceMissingItem[]>([]);
  async function checkSelectedReadiness() {
    if (checkingReadiness) return;
    /* 스마트스토어·쿠팡은 사전 점검이 이미 돌고 있어 여기서 더 할 일이 없다.
       남은 것은 롯데ON 하나뿐이고, «선택된 경우에만» 확인한다. */
    if (!selectedCommerces.includes(LOTTEON_COMMERCE_ID)) return;
    setCheckingReadiness(true);
    try {
      const res = await fetch("/api/lotteon/payload-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product,
          channel: toLotteOnChannelPayload(fromLotteOnChannelInfo(product.lotteOnChannelInfo)),
          liveRates: exchangeRates?.rates,
          roundingUnit: priceRoundingUnit ?? undefined,
        }),
      });
      const data = (await res.json()) as { validation?: LotteOnValidationSnapshot | null };
      /* 🔴 판정을 새로 만들지 않는다 — 롯데ON 탭이 쓰는 그 두 함수를 그대로 쓴다.
         탭에서 본 숫자와 여기 숫자가 갈릴 자리가 없다. */
      const validation = data.validation ?? null;
      const readiness = computeLotteOnRegistrationReadiness(validation);
      const missing = buildLotteOnMissingInfo(validation);
      handleLotteOnReadinessChange(readiness.percent, readiness.allRequiredPassed, missing.length, readiness.total);
      /* 🔴 목록을 «지어내지» 않는다 — 서버 검증이 준 항목을 그대로 옮긴다.
         where 가 COMMON_PRODUCT 면 롯데ON 탭이 아니라 상품정보에서 고쳐야 한다. */
      setLotteOnMissing(
        missing.map((item) => ({
          commerceId: LOTTEON_COMMERCE_ID,
          key: `lotteon:${item.key}`,
          label: item.label,
          sectionId: item.where === "COMMON_PRODUCT" ? undefined : item.sectionId,
          /* ══ Commerce-6 Phase E-3 ══
             🔴 `where` 를 여기서 «버리고» 있었다. 롯데ON 은 「어디서 고치는가」를
             네 갈래로 이미 알고 있는데(LotteOnFixLocation), 상위 목록으로 올라오는
             순간 그 정보가 사라져 롯데ON 만 배지가 «아예» 안 나왔다.

             🔴 새 판정을 만들지 않는다 — 서버가 준 `where` 를 기존 축(MissingKind)
             한 칸에 옮겨 적을 뿐이다. */
          kind: lotteOnFixLocationToMissingKind(item.where),
          externalHref: item.where === "SETTINGS" ? "/settings" : undefined,
        })),
      );
    } catch {
      // 못 읽었으면 상태를 만들지 않는다 — 「확인 전」 그대로 둔다.
    } finally {
      setCheckingReadiness(false);
    }
  }

  /**
   * N-06-C — 채널별 부족 항목에 «어느 커머스의» 를 붙인다.
   *
   * 🔴 새 판정을 만들지 않는다. mergedReadiness 가 이미 들고 있는 priorityItems
   * (채널 검증이 만든 값)를 한 겹 감쌀 뿐이다. 롯데ON 은 목록이 패널 안에만
   * 있었는데, 준비 확인이 그 목록을 그대로 올려 준다(아래 lotteOnMissing).
   */

  /**
   * C-2 — 그 항목을 고치러 «바로» 간다.
   *
   * 탭을 옮긴 직후에는 그 화면이 아직 DOM 에 없다. 그래서 목적지를 요청으로
   * 남겨 두고, 렌더가 끝난 뒤 스크롤한다 — 화면이 이미 쓰는 방식(가격 작업면
   * 열기 요청)과 같은 모양이다.
   */
  const [fixScrollRequest, setFixScrollRequest] = useState<string | null>(null);
  function requestFix(item: CommerceMissingItem) {
    if (item.externalHref) {
      // 설정 화면처럼 «채널 밖» 에서만 고칠 수 있는 값이다.
      window.location.href = item.externalHref;
      return;
    }
    setTab(item.commerceId);
    setFixScrollRequest(item.sectionId ?? null);
  }
  useEffect(() => {
    if (!fixScrollRequest) return;
    const timer = setTimeout(() => {
      document.getElementById(fixScrollRequest)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setFixScrollRequest(null);
    }, 120);
    return () => clearTimeout(timer);
  }, [fixScrollRequest, tab]);

  /**
   * ════════════════════════════════════════════════════════════════════════
   * N-06-D 후속(CEO 확정, 2026-09-24) — **중복 등록의 마지막 방어선은 DB 다.**
   * ════════════════════════════════════════════════════════════════════════
   *
   * 그동안 중복 LIVE 차단은 세션 안의 `registrationHistory` 하나였다. 그래서
   * 새로고침하면 그 기억이 비워지고, **이미 등록된 채널로 한 번 더 쏠 수
   * 있었다.** 화면은 「✓ 등록됨」이라고 말하는데 코드는 막지 않는 상태였다.
   *
   * 🔴 세션 기억이 아니라 DB 를 기준으로 삼는다. 실패(FAILED)는 막지 않는다 —
   * 재시도는 정상 흐름이다.
   *
   * ── P0-CHANNEL-03 F-10(CTO 지시, 2026-09-25) — 기준이 옮겨졌다 ───────────
   * 전: 이 «snapshot» 에 SUBMITTED 이력이 있는가  → 재분석하면 초기화됐다
   * 후: 이 «상품» 이 이 채널에 나가 있는가         → 재분석해도 그대로다
   *
   * 🔴 그리고 「등록됨」과 「보내면 안 됨」이 더 이상 같은 말이 아니다. 그 둘이
   * 같았기 때문에 등록된 상품을 고칠 방법이 «아예 없었다». 이제 연결을 아는
   * 상품은 요청을 보내고, 서버가 UPDATE / RECREATE(동의) / BLOCKED 를 정한다.
   * 막는 것은 「나가 있는데 연결을 모르는」 상태 하나뿐이다 —
   * 그때만 서버가 CREATE 로 내려가 중복을 만들기 때문이다(blocksRegistrationRequest).
   */
  const registrationStateFor = (id: CommerceId) =>
    resolveRegistrationState(id, {
      connections: commerceConnections,
      hasProductIdentity,
      lastAttempts: commerceLastAttempts,
    });
  /** 화면 표시용 — 「✓ 등록됨」이라고 말할 수 있는가. */
  const alreadyRegistered = (id: CommerceId) =>
    isAlreadyRegistered({ connections: commerceConnections, hasProductIdentity, lastAttempts: commerceLastAttempts }, id);
  /** 🔴 요청 자체를 보내면 «안 되는» 상태인가. 위와 다른 질문이다. */
  const blockedFromSending = (id: CommerceId) => blocksRegistrationRequest(registrationStateFor(id));

  /**
   * P0-CHANNEL-03 F-10 — 서버가 「새 상품으로 다시 등록할까요」라고 되물은 상태.
   *
   * 🔴 이 값이 있는 동안 아무것도 나가지 않았다. 셀러가 «직접» 누를 때까지
   * 외부 API 호출은 0회다 — 되묻는 이유 자체가 셀러의 사업 판단을 받기
   * 위해서이므로, 코드가 대신 답하면 물어본 적이 없는 것과 같다.
   */
  const [recreateConsent, setRecreateConsent] = useState<{
    platform: PlatformId;
    request: NonNullable<ListingResult["needsConfirmation"]>;
  } | null>(null);

  /** 🔴 [선택한 커머스 등록]을 눌러도 «바로 나가지 않는다» — 최종 확인이 먼저다. */
  const [multiConfirmOpen, setMultiConfirmOpen] = useState(false);
  const toggleCommerce = useCallback((id: CommerceId, next: boolean) => {
    setSelectedCommerces((prev) => {
      if (next) return prev.includes(id) ? prev : [...prev, id];
      return prev.filter((value) => value !== id);
    });
  }, []);

  /** N-05 STEP 2 — 롯데ON 이 «실제로 제출됐는가». 스마트스토어·쿠팡의
   *  listingStates[id] === "SUBMITTED" 와 같은 자리다(패널이 보고한다). */
  const [lotteOnRegistered, setLotteOnRegistered] = useState(false);
  const handleLotteOnRegistered = useCallback(() => setLotteOnRegistered(true), []);
  const [lotteOnReadiness, setLotteOnReadiness] = useState<{
    percent: number;
    allRequiredPassed: boolean;
    missingCount: number;
    /** C-5 — 서버 검증이 센 «요구 항목 전체 수»(validation.fields). 0 이면 아직
     *  카테고리를 고르지 않아 요구조건 자체를 모르는 상태다. */
    total: number;
  } | null>(null);
  const handleLotteOnReadinessChange = useCallback(
    (percent: number, allRequiredPassed: boolean, missingCount: number, total: number) => {
      setLotteOnReadiness((prev) => {
        if (
          prev &&
          prev.percent === percent &&
          prev.allRequiredPassed === allRequiredPassed &&
          prev.missingCount === missingCount &&
          prev.total === total
        ) {
          return prev;
        }
        return { percent, allRequiredPassed, missingCount, total };
      });
    },
    [],
  );
  /** 탭 배지/준비상태 줄의 3단계. readinessStateToLevel과 같은 어휘를 쓴다 —
   * 새 색 체계를 만들지 않는다. */
  const lotteOnLevel: ReadinessLevel | null = lotteOnReadiness
    ? lotteOnReadiness.allRequiredPassed
      ? "GREEN"
      : lotteOnReadiness.percent >= 60
        ? "YELLOW"
        : "RED"
    : null;

  /** N-4.07 Sprint(대표님 지시: "가격경쟁력을 상품정보/스마트스토어/쿠팡과 나란히
   * 4번째 차원으로") — DomesticPriceIntelligencePanel(상품정보 탭 안에서만
   * 마운트됨)이 보고하는 값을 캐싱한다. 그 탭을 아직 안 열었으면 UNKNOWN으로
   * 남는다 — platformReadiness와 같은 "sticky visited" 원칙. */
  const [priceLevel, setPriceLevel] = useState<PriceLevel>("UNKNOWN");
  function handlePriceLevelChange(level: PriceLevel) {
    setPriceLevel((prev) => (prev === level ? prev : level));
  }

  /* MI-FLOW-2(CEO 지시, 2026-09-11) — sellVerdict를 다시 받는다.
   *
   * MI-UI-1에서 이 값을 뺀 이유는 "최상단 요약 카드가 판단 카드와 같은 말을
   * 두 번 한다"였다. 이번에는 쓰임이 다르다: 상단 진행바의 ② 시장 판단이
   * "끝났는지 아닌지"를 알아야 하고, 오른쪽 Action Center가 "지금 결론이
   * 무엇인지"를 한 줄로 보여줘야 한다. 둘 다 근거를 반복하지 않는다 —
   * 결론 한 단어만 쓰고 누르면 판단 카드로 데려간다.
   *
   * 여기서 새 판정을 만들지 않는다. 패널이 서버 응답의
   * sellerDecision.finalVerdict를 그대로 올려보내는 값을 받기만 한다. */
  /* 🔴 P0-SELL-VERDICT-SNAPSHOT-ISOLATION-01(CEO 지시, 2026-09-30) — 판정을
     «어느 상품의 것인지» 와 «같이» 담는다.

     이전에는 `sellVerdict` 하나만 들고 있었고 snapshotId 가 바뀔 때 초기화되지
     않았다. 분석 패널은 `if (loading) return` 으로 로딩 중엔 보고하지 않으므로,
     상품 A → B 로 넘어가면 요약(ActionCenter)이 **A 의 판정을 B 의 판정처럼**
     보여줬다. `verdictReported` 도 true 로 남아 「⏳ 시장 분석 중」조차 뜨지 않았다.

     🔴 초기화 effect 로 고치지 않는다 — effect 는 렌더 «뒤» 에 돌아서 바뀐 첫
     프레임에 이전 판정이 그대로 그려진다. 그 프레임이 정확히 이 결함이다.
     대신 읽을 때 snapshotId 를 대조한다(파생값이라 같은 프레임에 결정된다).

     🔴 탭 간 sticky 는 그대로다 — 탭 이동은 snapshotId 를 바꾸지 않는다. */
  const [reportedSellVerdict, setReportedSellVerdict] = useState<ScopedSellVerdict | null>(null);
  const { verdict: sellVerdict, reported: verdictReported } = resolveSellVerdict(reportedSellVerdict, snapshotId);
  /**
   * 🔵🔵 MI-REVIEW-MATCH-DISPLAY-1 — **표시 분기 재료**(배선 1개 · CPO 승인).
   *
   * 🔴 `sellVerdict` 와 **같은 scope 규약** 을 쓴다 — 보고 시점의 `snapshotId` 를 같이 새기고
   *    상품이 바뀌면 **이전 상품 값을 쓰지 않는다**(잔상 방지 · `resolveSellVerdict` 와 같은 이유).
   * 🔴 이 값은 **표시에만** 쓴다 — 판정·가격·집계·등록 payload 에 들어가지 않는다.
   */
  const [reportedRepVerdict, setReportedRepVerdict] = useState<{
    snapshotId: string | null;
    code: SellVerdictRepresentativeCode | null;
    /** 🔵 MI-NEEDS-INFO-COPY-01 — `NEEDS_INFO` 머리말 재료(같은 scope · 표시 전용). */
    needsInfo: NeedsInfoFacts | null;
  } | null>(null);
  const representativeCode =
    reportedRepVerdict && reportedRepVerdict.snapshotId === (snapshotId ?? null) ? reportedRepVerdict.code : null;
  const needsInfoFacts =
    reportedRepVerdict && reportedRepVerdict.snapshotId === (snapshotId ?? null) ? reportedRepVerdict.needsInfo : null;
  function handleRepresentativeVerdictChange(code: SellVerdictRepresentativeCode | null, needsInfo?: NeedsInfoFacts | null) {
    const facts = needsInfo ?? null;
    setReportedRepVerdict((prev) =>
      prev &&
      prev.snapshotId === (snapshotId ?? null) &&
      prev.code === code &&
      JSON.stringify(prev.needsInfo) === JSON.stringify(facts)
        ? prev
        : { snapshotId: snapshotId ?? null, code, needsInfo: facts },
    );
  }

  function handleSellerVerdictChange(verdict: SellerFinalVerdict | null) {
    /* 보고 «시점의» snapshotId 를 같이 새긴다 — 나중에 그 상품이 맞는지 볼 수 있게. */
    setReportedSellVerdict((prev) =>
      prev && prev.snapshotId === (snapshotId ?? null) && prev.verdict === verdict
        ? prev
        : { snapshotId: snapshotId ?? null, verdict },
    );
  }

  /**
   * UX 2.1(CEO 지시, 2026-09-11) — ② 시장 판단의 진행 상태.
   *
   * DomesticPriceIntelligencePanel은 상품정보 탭에서만 마운트된다. 셀러가
   * 쿠팡 탭으로 넘어가면 패널이 언마운트되지만, 그렇다고 ②가 "아직 분석 중"으로
   * 되돌아가면 안 된다 — 그래서 마지막으로 보고된 값을 여기 붙잡아 둔다
   * (platformReadiness/priceLevel과 같은 sticky visited 원칙).
   */
  const [marketSignal, setMarketSignal] = useState<WorkflowMarketSignal>(MARKET_SIGNAL_NOT_STARTED);
  function handleMarketSignalChange(next: WorkflowMarketSignal) {
    // 패널이 매 렌더마다 같은 내용을 보고해도 리렌더가 꼬리를 물지 않도록
    // 값이 실제로 달라졌을 때만 교체한다(얕은 비교로 충분한 평평한 객체다).
    setMarketSignal((prev) =>
      (Object.keys(next) as (keyof WorkflowMarketSignal)[]).every((k) => prev[k] === next[k]) ? prev : next,
    );
  }

  
  /** MI-FLOW-2 — 상단 진행바/Action Center에서 판단 카드로 데려가는 단일 경로.
   * 앵커가 없으면(아직 렌더 전) 아무 일도 하지 않는다. */
  function focusMarketVerdict() {
    setTab("source");
    setSellerDetailOpen(true);
    requestAnimationFrame(() => {
      document.getElementById(MARKET_VERDICT_ANCHOR_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  /**
   * UX 2.5(CEO 지시, 2026-09-11) — [가격/마진 확인]은 이제 채널이 아니라
   * 상품정보로 데려간다.
   *
   * N-4.18-H-2 시절 이 함수는 "첫 번째 등록 가능 채널 탭"을 골라서 열었다 —
   * PriceEditor가 거기 있었기 때문이다. 그런데 그건 가격을 보러 온 셀러에게
   * 아무 상관 없는 **채널 선택**을 시키는 일이었다(쿠팡 탭이 열리지만 가격은
   * 쿠팡 값이 아니다). 판매가는 resolveListingPrice()가 내는 하나의 값이고,
   * 이제 그 값을 고치는 화면도 상품정보 ③ 등록 준비 안에 하나뿐이다.
   *
   * 자동 가격변경이 없다는 원칙은 그대로다 — 탭 전환 + 해당 작업면 펼침 +
   * 스크롤뿐이고, 여기서 어떤 가격도 계산하거나 저장하지 않는다.
   */
  const [priceSurfaceRequest, setPriceSurfaceRequest] = useState(0);
  function handleRequestPriceReview() {
    setTab("source");
    setSellerDetailOpen(true);
    setPriceSurfaceRequest((n) => n + 1);
    requestAnimationFrame(() => {
      setTimeout(() => {
        document.getElementById(PRICE_SURFACE_ANCHOR_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 50);
    });
  }

  /**
   * MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — MI 본문의 시장 요약 두 개와
   * 그 드릴다운.
   *
   * ── 왜 상태가 여기 있는가 ───────────────────────────────────────────────
   * 요약은 MI 안에, 원자료는 화면 아래 가격비교 패널에 있다. 두 컴포넌트는
   * 형제라서 둘을 잇는 값은 공통 부모인 여기 말고는 있을 곳이 없다. 해외 요약을
   * MI가 직접 조회해서 만들면 같은 질문을 두 경로로 묻게 되고, 그 순간 한 화면에
   * 서로 다른 해외 가격이 두 벌 생긴다 — 이 저장소가 반복해서 겪은 버그다.
   *
   * 여기서 요약을 **만들지 않는다**. 패널이 완성한 값을 들고 있다가 MI로
   * 내려보내기만 한다(계산도 개수 세기도 없다).
   */
  /**
   * 🔴🔴🔴 WU-141-R3 C-5 — **이 state 는 더 이상 «채워지지» 않는다.**
   *
   * 🔴 전에는 `ComparisonShopSearch.onEvidenceChange` 가 **자기 검색** 으로 만든
   *    해외 가격 집계(③)를 여기 넣고 MI 패널로 내려보냈다 ⟹ 「📊 시장 판매 판단」(①)
   *    과 **게이트가 다른 두 번째 숫자** 가 화면에 섰다(CEO 가 본 그 불일치).
   * 🟢 이제 해외 가격 판단의 owner 는 ① 하나이고, 그 패널이 필요한 것을
   *    `buildMarketJudgement`/`buildPriceGuide` 로 **직접** 읽는다(사본 0).
   * 🔴 **setter 를 남겨 두지 않는다** — 남기면 다음 사람이 그 배선을 다시 꽂는다.
   *    🟢 state 자체는 `null` 상수로 두어 패널 prop 계약(기존 타입)을 깨지 않는다.
   */
  const overseasMarketEvidence: MarketEvidenceSummary | null = null;
  /**
   * 🔴🔴🔴 WU-132 ① — **MI 가 낸 후보/집계. 방향이 위와 «반대» 다.**
   *
   * 위 `overseasMarketEvidence` 는 「가격비교 패널 → MI」이고 이것은 「MI →
   * 가격비교 영역」이다. 🔴 두 패널이 **자기 검색** 을 돌려 `mayShowCandidate` 로
   * 거르기 때문에 `/check` 의 MI verdict 를 **한 번도 보지 못했고**, 그래서 「MI 가
   * SAME 이라 판정한 후보」가 가격 비교에 **구조적으로 닿지 못했다**(전수검토 결론).
   *
   * 🟢 여기서 **만들지도 고르지도 않는다** — 들고 있다가 그 영역에 넘긴다(위와 같은 규약).
   * 🔴 선별(SAME + 판매중 + 가격확인)은 `mi-same-candidates` 가 한다 — 규칙을 두 곳에
   *    두면 화면과 집계가 언젠가 다른 말을 한다.
   */
  const [marketComparison, setMarketComparison] = useState<MarketComparisonInput | null>(null);
  /**
   * 🔵🔵 MI-SELLER-VERDICT-REFRESH-01 — **판매자 판정 저장 → MI 재조회** 상태.
   * 🔴 저장 owner(`useCandidateReview`)와 MI owner(`DomesticPriceIntelligencePanel` GET)가
   *    형제 컴포넌트라 여기서 «카운터 하나» 로 잇는다. 이 파일은 MI 를 읽지 않는다.
   * 🔴 상태는 **스냅샷에 귀속** 한다 — 다른 상품으로 넘어가면 이전 상품의 「반영 중/실패」가 남지 않는다.
   */
  const [reviewRefresh, setReviewRefresh] = useState<{
    snapshotId: string | null;
    request: number;
    status: ReviewRefreshStatus;
  }>({ snapshotId: null, request: 0, status: "IDLE" });
  const requestReviewRefresh = useCallback(() => {
    setReviewRefresh((prev) => ({ snapshotId: snapshotId ?? null, request: prev.request + 1, status: "LOADING" }));
  }, [snapshotId]);
  const settleReviewRefresh = useCallback((ok: boolean) => {
    setReviewRefresh((prev) => ({ ...prev, status: ok ? "IDLE" : "FAILED" }));
  }, []);
  const reviewRefreshStatus: ReviewRefreshStatus =
    reviewRefresh.snapshotId === (snapshotId ?? null) ? reviewRefresh.status : "IDLE";
  /**
   * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 잔여 — **상품 판단 요약(두 번째 채널).**
   *
   * 🔴 `marketComparison` 에 **합치지 않는다**(CPO ⒜) — 「후보/가격」과 「결론 요약」은
   *    서로 다른 수명이고, 한 객체로 묶으면 한쪽 deps 가 바뀔 때 다른 쪽도 재보고된다.
   * 🔴🔴 **여기서 다시 계산하지 않는다.** 조립 owner 는 패널의
   *    `buildJudgementSummaryInput` 하나이고 이 state 는 **그 산출을 들고 있을 뿐** 이다.
   *    (사본을 만들면 요약과 상세가 갈라진다 — 이 저장소가 반복해서 막아 온 그 사고다.)
   * 🔴 `null` = 「아직 분석 결과가 없다」 ⟹ 그 자리는 **아무것도 그리지 않는다**.
   */
  const [judgementSummary, setJudgementSummary] = useState<JudgementSummaryInput | null>(null);
  /**
   * 🔵 KIDS MI SPRINT 7 — 해외 판매처 원가 검토(세 번째 채널 · 패널이 GET 응답의 원가 검토 결과를 그대로 올린다).
   * 🔴 이 파일은 값을 만들지 않는다 — 들고만 있는다. null 이면 구역을 그리지 않는다.
   */
  const [overseasCostReview, setOverseasCostReview] = useState<OverseasCostReview | null>(null);
  /**
   * 🔴🔴 WU-149 STEP 1 — **여기 있던 넷을 지웠다**: `domesticEvidenceOpen` ·
   * `overseasEvidenceOpen` · `marketEvidenceRequest` · `openMarketEvidence()`.
   *
   * 🔴 넷 다 **원자료 두 패널의 접힘을 여는 장치** 였다. 그 패널이 셀러 화면에서
   *    사라졌으므로 열 대상이 없다.
   * 🔴 그리고 그 드릴다운은 **이미 호출자를 잃은 상태** 였다 — WU-141-R3 이 결론
   *    영역을 올리면서 MI 카드의 `onOpenDomesticEvidence`/`onOpenOverseasEvidence`
   *    를 **아무 데서도 부르지 않게** 됐다(패널 안 호출 지점 **0** · 실측).
   * 🟢 그래서 이 파일에서 그 props 도 넘기지 않는다 — 이 저장소의 선례를 따른다
   *    (바로 아래 주석: 「부를 곳이 없는 이동 함수를 남겨 두면 다음 사람이 그
   *    문장을 되살린다」). 🔴 패널의 **prop 선언은 건드리지 않았다**(그 파일은
   *    이 WU 의 대상이 아니다 · optional 이라 타입도 안전하다).
   * 🟢 `PRICE_COMPARISON_ANCHOR_ID` 는 **살아 있다** — 위 「📊 시장 판매 판단」
   *    영역을 감싼다(`wu-149 M6` 이 그 삭제를 FAIL 로 잠근다).
   */

  /* MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 여기 있던 handleOpenMarketComparison을
     지웠다. 그 함수가 존재한 이유는 상세 계산 안의 "다른 나라 판매가·한국 시장
     경쟁가격은 …에서 확인하세요" 문장 하나였고, 그 문장은 자기 바로 위에 있는
     블록으로 올라가라고 시키고 있었다. 문장을 지우면서 도착지도 같이 지운다 —
     부를 곳이 없는 이동 함수를 남겨 두면 다음 사람이 그 문장을 되살린다.
     근거 영역의 앵커(PRICE_COMPARISON_ANCHOR_ID)는 그대로다: MI 되물음 안의
     [📊 시장 가격 비교 원본 보기 ↓]가 여전히 그 자리로 데려간다. */

  /**
   * MI/PRICE-1(CEO 지시, 2026-09-12) — "그래서 왜 이 가격인가"로 가는 단 하나의
   * 통로.
   *
   * 상세 계산이 MI ④ 안 접힘 하나에만 있으므로, 그 질문을 갖고 오는 모든
   * 진입점(③ 확정 카드의 [가격 계산 기준 보기], 원본가 미확인 경고)이 여기로
   * 모인다. handleRequestPriceReview와 완전히 같은 모양이다 — 탭 전환 + 접힘
   * 펼침 요청 + 스크롤뿐이고, 여기서 어떤 가격도 계산하거나 저장하지 않는다.
   * MI를 다시 돌리지도 않는다(요청 카운터는 화면 상태일 뿐 조회 키가 아니다).
   */
  const [priceDetailRequest, setPriceDetailRequest] = useState(0);
  function handleOpenPriceCalculation() {
    setTab("source");
    // ③④ 단계에서 MI는 결론 한 줄로 접혀 있다(stage-focus의 SUMMARY). 접힌
    // 채로 두면 ④ 자체가 렌더되지 않아 이 버튼이 갈 곳을 잃는다 — 그래서 판단을
    // 펼친다. 단계를 ②로 되돌리는 것이 아니다(openMarketDetail과 같은 성질이고,
    // 도착지만 판정 카드가 아니라 ④ 수익성이다).
    setMarketDetailOpen(true);
    setSellerDetailOpen(true);
    setPriceDetailRequest((n) => n + 1);
    requestAnimationFrame(() => {
      setTimeout(() => {
        document.getElementById(PRICE_CALCULATION_ANCHOR_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 50);
    });
  }

  useEffect(() => {
    try {
      sessionStorage.setItem(TAB_STORAGE_KEY, tab);
    } catch {
      // 저장 실패해도 이번 세션 안에서는 정상 동작한다 — 복원만 안 될 뿐이다.
    }
  }, [tab]);
  const [categoryMappings, setCategoryMappings] = useState(
    () => initialCategoryMappings ?? INITIAL_CATEGORY_MAPPINGS,
  );
  /* PRODUCT-INFO-UX-06 — 상품별 상세페이지 override. 🔴 블록 배열이 아니라
     «바꾼 것만» 담는 delta 다(packages/listing/src/common/detail-override.ts). */
  const [detailOverride, setDetailOverride] = useState<ProductDetailOverride | undefined>(
    () => initialDetailOverride,
  );
  /* ══ P0 수정 (CEO 실측 2026-10-04) ════════════════════════════════════════
     🔴 상세페이지 편집기의 «기준선» 을 네이버 resolve 에서 받고 있었다. 그런데
     그 effect 는 `tab === "smartstore"` 일 때만 돈다(smartStoreValidationEligible).
     패널은 «상품정보» 탭에 있으므로 이 값이 **영원히 null** 이었고, 그래서
     Production 에서 진입점이 보이지 않았다. 네이버 연결이 실패해도(status!=="OK"
     early return) 같은 결과였다.

     🔴 상세페이지 블록은 애초에 네이버와 «무관» 하다 — `coupang_seller_profiles`
     에 있고 세 채널이 공통으로 쓴다. 그래서 설정 화면이 쓰는 그 라우트
     (`/api/settings/coupang/profiles`)에서 직접 읽는다. 새 엔드포인트를 만들지
     않았고, 네이버 자격증명·카테고리 확정과 무관하게 항상 채워진다. */
  const [sellerDefaultDetailBlocks, setSellerDefaultDetailBlocks] = useState<DetailPageBlock[] | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/settings/coupang/profiles");
        const data = (await res.json().catch(() => null)) as {
          profiles?: { isDefault?: boolean; defaultDetailBlocks?: DetailPageBlock[] | null }[];
        } | null;
        if (!alive) return;
        const list = data?.profiles ?? [];
        const profile = list.find((x) => x.isDefault) ?? list[0];
        /* 🔴 셀러가 설정을 한 번도 저장하지 않았으면(null·빈 배열) 코드 상수
           폴백을 쓴다 — resolveDetailBlocks 와 «같은» 규칙이고, 그래야 설정을
           건드린 적 없는 셀러도 편집기를 열 수 있다. 패널을 숨기지 않는다. */
        setSellerDefaultDetailBlocks(resolveDetailBlocks(profile?.defaultDetailBlocks ?? null));
      } catch {
        /* 🔴 조회 실패에도 편집기를 «열어 둔다». 코드 상수가 세 채널의 실제
           폴백이므로(resolveDetailBlocks) 화면이 거짓을 보여주는 것이 아니다. */
        if (alive) setSellerDefaultDetailBlocks(resolveDetailBlocks(null));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    onDetailOverrideChange?.(detailOverride);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailOverride]);
  // N-3.12 Phase 2 P0① — page.tsx로 미러링해서 스냅샷에 저장한다(위 props 주석 참고).
  useEffect(() => {
    onCategoryMappingsChange?.(categoryMappings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryMappings]);
  const [listingStates, setListingStates] = useState(INITIAL_LISTING_STATES);
  const [listingResults, setListingResults] = useState(INITIAL_LISTING_RESULTS);
  const [confirmingPlatform, setConfirmingPlatform] = useState<PlatformId | null>(null);
  /** REWORK-5 ⑤ — 등록이 어디까지 갔는가. null이면 확인 화면, 그 외에는 같은
   *  모달이 진행 화면으로 바뀐다(채널별 별도 모달을 만들지 않는다). */
  const [listingProgress, setListingProgress] = useState<ListingProgressStep | null>(null);
  // A-12.3(작업8, CPO 지시: "React State → Payload → 등록 구조는 유지하고, 지금은
  // 임시 수정 상태인지 저장된 상태인지 알려주는 UX만 추가") — EditableText/
  // EditableTextarea(commerce/EditableField.tsx)는 blur 시점에만 CanonicalProduct에
  // 커밋한다. 그 사이(포커스 중)엔 화면에 보이는 값이 아직 product state에
  // 반영되지 않은 상태다 — data-draft-field로 마킹된 필드만 추적한다(카테고리
  // 검색창 등 커밋 개념이 없는 다른 input과 섞이지 않도록).
  const [isEditingDraftField, setIsEditingDraftField] = useState(false);
  // 등록 버튼 클릭은 마우스다운→(포커스 이동에 따른 blur)→click 순으로 일어나서,
  // click 핸들러(openListingModal) 시점엔 이미 blur가 끝나 있다 — 그래서 "클릭
  // 직전에 편집 중이었는지"는 blur보다 먼저 도착하는 mousedown에서 미리 기록해둔다.
  const wasEditingDraftFieldRef = useRef(false);
  function isDraftFieldTarget(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && target.getAttribute("data-draft-field") === "true";
  }
  const [registrationHistory, setRegistrationHistory] = useState<RegistrationHistoryEntry[]>([]);
  const [coupangConnection, setCoupangConnection] = useState<PlatformConnectionStatus>("UNKNOWN");
  const [coupangConnectionCheckedAt, setCoupangConnectionCheckedAt] = useState<string | null>(null);
  const [coupangConnectionChecking, setCoupangConnectionChecking] = useState(false);
  // A-12.3-P0-2(CPO 지시: "① 쿠팡 API 추천이 후보 1개가 아니라 순위 리스트로
  // 보여야 한다") — 예전엔 resolveCategoryV3가 이미 계산해둔 Top5 후보 중
  // best 하나만 화면에 올라갔다(나머지는 Trace Log 텍스트로만 보였다). 이제
  // 실존 검증(metaVerified)까지 통과한 후보를 전부 배열로 들고 있는다.
  const [coupangApiCandidates, setCoupangApiCandidates] = useState<CategoryCandidate[]>([]);
  /** A-12.3-P0-4(CPO 3차 지시 — regression 수정: "추천과 검색은 대체관계가
   * 아니라 항상 동시에 존재해야 한다") — 이전엔 검색 결과를 recommend와 같은
   * state(coupangApiCandidates)에 덮어써서, 검색하면 추천이 사라지고 추천을
   * 다시 부르면 검색 결과가 사라졌다. 완전히 분리된 state로 "AI 추천"과
   * "직접 검색" 두 결과가 동시에 화면에 남아있게 한다. */
  const [coupangSearchCandidates, setCoupangSearchCandidates] = useState<CategoryCandidate[]>([]);
  const [coupangSearchAttempted, setCoupangSearchAttempted] = useState(false);
  const [coupangRecommendAttempted, setCoupangRecommendAttempted] = useState(false);
  /** Sprint A-5(Category Resolver 3.0 KPI) — coupangApiCandidate가 어떤
   * 판정(AUTO_SELECT/RECOMMEND/REJECT)과 유사도로 나왔는지. selectCategory가
   * 사용자 확정 시점에 categoryResolverKpi로 그대로 옮겨 담아서 등록 이력에
   * 남긴다(대시보드 Reject Rate/Resolver Accuracy 집계용). */
  const [coupangResolverDecision, setCoupangResolverDecision] = useState<{
    decision: "AUTO_SELECT" | "RECOMMEND" | "REJECT";
    score: number;
    // Sprint A-10(작업2/8 — CEO 지시: "사유: 상품유형 불일치 / KC 요구 카테고리 /
    // 식품 카테고리 충돌처럼 사람이 이해할 수 있는 문장으로") — scoreCategoryCandidate
    // (packages/category)가 이미 만들어둔 실제 대조 근거 문장을 그대로 옮긴다.
    // 지어낸 사유 목록을 새로 만들지 않는다 — REJECT일 때만 있다.
    reason?: string;
    rejectedCandidates?: { categoryName: string; categoryCode: number; score: number; reason: string }[];
  } | null>(null);
  const [coupangCategoryFetching, setCoupangCategoryFetching] = useState(false);
  const [coupangSettingsMissing, setCoupangSettingsMissing] = useState<string[] | null>(null);
  /** N-3.15 Phase 3(STEP 2-C) — 예전엔 NaverPayloadPreview가 /api/naver/category-search를
   * 직접 호출해서 자기만의 로컬 state(categoryIdInput)로 관리했다. 그 결과 이
   * 화면(PlatformPreview의 공유 "카테고리" Accordion, listing.category 기반
   * readiness 카드)이 보는 카테고리와 실제로 다를 수 있었다 — 사용자가 위에서
   * 고른 카테고리가 화면 하단 "등록 가능성" 카드에서는 "선택되지 않음"으로
   * 보이는 버그의 원인이었다. Coupang이 이미 하는 방식(coupangApiCandidates)과
   * 완전히 같은 패턴으로 통일한다 — 실제 Naver 카테고리 트리(4999건) 대조 결과를
   * categoryCandidates 공유 state로 흘려보내고, onSelectCategory 한 곳으로만
   * 확정한다. */
  const [naverApiCandidates, setNaverApiCandidates] = useState<CategoryCandidate[]>([]);
  /** CEO 지시(2026-08-19: "탭 전환 시 로딩 화면") — 스마트스토어 탭 진입 시
   * /api/naver/category-search가 끝나기 전까지는 카테고리 후보가 빈 배열이라
   * "카테고리가 아예 없다"처럼 보였다. coupangCategoryFetching과 같은 패턴으로
   * 로딩 상태를 노출한다. */
  const [naverCategoryLoading, setNaverCategoryLoading] = useState(false);
  /**
   * COMMERCE-UI-PARITY-02 P1-3(CEO 지시, 2026-09-22) — **조회 실패를 「결과
   * 없음」과 갈라 두는 자리.** 이 값이 있으면 카테고리 패널이 「추천 못 함」이
   * 아니라 「조회 실패 + [다시 확인]」을 보여준다. 쿠팡에는 이미 [다시 확인]이
   * 있었고 스마트스토어에만 없었다.
   */
  const [naverCategoryError, setNaverCategoryError] = useState<string | null>(null);
  const [naverCategoryRetryTick, setNaverCategoryRetryTick] = useState(0);
  const retryNaverCategory = () => setNaverCategoryRetryTick((t) => t + 1);
  /** Sprint A-11(작업8) — 없어도 등록은 되지만 채워두면 좋은 판매자 설정 목록. */
  const [coupangSettingsRecommended, setCoupangSettingsRecommended] = useState<string[] | null>(null);
  /**
   * REWORK 커머스 탭 구조 통일(CEO 지시, 2026-09-14) — 롯데ON 탭이 읽는 셀러
   * 설정(배송 프로필)의 부분집합.
   *
   * 새 API도 새 조회도 만들지 않는다: 아래 effect가 이미 마운트 때마다
   * /api/settings/coupang/profiles를 한 번 부르고 있고(반올림 단위·기본 마진율을
   * 그 응답에서 읽는다), 같은 응답에서 필요한 필드만 더 꺼낸다.
   * null = "아직 못 읽었거나 프로필이 없다" — 화면이 그 사실을 그대로 말한다.
   */
  const [lotteOnSellerSettings, setLotteOnSellerSettings] = useState<LotteOnSellerSettingsInput | null>(null);
  /** P0(Category Resolver 추적) — "추천 → 검증 → 선택"이 실제로 어떻게 이어졌는지
   * 등록 전에도 화면에서 바로 볼 수 있게 한다(register/route.ts의 "카테고리 추적"
   * 로그는 등록 시점에만 남아서, 등록 전 단계의 추론 과정은 별도로 남겨야 한다). */
  const [categoryTraceLog, setCategoryTraceLog] = useState<string[]>([]);
  const [exchangeRates, setExchangeRates] = useState<{
    rates: Record<string, number>;
    /** 🔴 S2-③ — 가져온 «시각». 환율 기준일이 아니다. */
    fetchedAt: string;
    /** 🔴 S2-③ — 환율 고시 «기준일»(YYYY-MM-DD). fallback 은 null. 화면은 이 칸을 쓴다. */
    rateDate: string | null;
    /** 🔴 `last_known` 이 빠져 있었다 — 서버가 실제로 내는 값이다. */
    source: "frankfurter" | "last_known" | "fallback";
  } | null>(null);
  const [exchangeRatesLoading, setExchangeRatesLoading] = useState(false);
  /** Sprint A #1(Category Meta -> 동적 입력폼) — 카테고리를 실제로 선택(검증된
   * 쿠팡 코드로 SELECTED)하면 그 코드의 필수 구매옵션/고시정보를 미리 불러와서
   * 등록 전에 화면에서 채울 수 있게 한다. 지금까지는 이 API가 등록 시점
   * (register 라우트) 안에서만 호출돼서, 카테고리를 골라도 "아무것도 안 생기고"
   * 등록해야 비로소 "카테고리 코드 없음/속성 없음" 오류를 만났다 — 그 공백을
   * 메운다. 쿠팡에만 있다(요구사항 자체가 쿠팡 등록 실패에서 나왔고,
   * buildCoupangCompliance도 쿠팡 전용이다). */
  const [categoryMeta, setCategoryMeta] = useState<CoupangCategoryMeta | null>(null);
  const [categoryMetaLoading, setCategoryMetaLoading] = useState(false);
  const [categoryMetaError, setCategoryMetaError] = useState<string | null>(null);
  /** Sprint A-2(Auto Fill) — register 라우트가 실제 등록 시 쓰는 기본 배송
   * 프로필의 연락처를 미리 가져온다. buildCoupangCompliance의 "소비자상담
   * 관련 전화번호"/"A/S 책임자와 전화번호" KNOWN_VALUE 매칭이 등록 시점과
   * 똑같이 동작하게 하려면 이 값이 필요하다(없으면 그 두 필드만 실제로는
   * 자동 채워지는데도 화면에서 "입력 필요"로 잘못 보인다). */
  const [defaultContactNumber, setDefaultContactNumber] = useState("");
  /* 🔵 COUPANG-APPROVAL-CHOICE-01(CEO 2027-01-02) — 쿠팡 등록 방식: 임시저장(false · 기본) ↔
     바로 승인 요청(true). 🔴 상품이 바뀌면 기본값으로 되돌린다 — 앞 상품의 「바로 승인 요청」이
     다음 상품에 묻지 않고 실리면 안 된다. */
  const [coupangRequestApproval, setCoupangRequestApproval] = useState(false);
  useEffect(() => {
    setCoupangRequestApproval(false);
  }, [snapshotId]);
  /* 🔴 COUPANG-KC-CHILD-CLAIM-01 — 등록 라우트는 Settings 의 KC 문구를 payload 에 싣는데
     미리보기는 그 값을 «안 넘겨서» 최종 확인 창이 다른 문장(코드 기본값)을 보여줬다
     (운영 실측 쿠팡 16522023188). 같은 값을 넘겨야 화면 == payload 다. */
  const [coupangKcSettingsText, setCoupangKcSettingsText] = useState<string | undefined>(undefined);
  /** P-4-H1-2-2(대표님 지시) — PriceEditor가 실제로 쓰는 반올림 단위를 여기서도
   * 같이 읽어서 resolveListingPrice()에 넘긴다 — 그래야 화면에 보인 "권장
   * 판매가격"과 등록에 쓰이는 listing.priceKrw가 정확히 같은 숫자가 된다. */
  const [priceRoundingUnit, setPriceRoundingUnit] = useState<number | null>(null);
  /* MI-UX-FINAL-4(대표님 결정, 2026-09-13) — 여기 있던 domesticShippingCostKrw
     state를 지웠다. 이 값이 화면에 있던 이유는 하나였다: 착지원가에 들어가서
     마진을 깎고 있으니 셀러에게 그 사실을 말해야 한다는 것. 엔진의
     LANDED_COST_PARTS에서 빠진 지금은 말할 사실 자체가 없다.
     seller_profiles의 값과 Settings 화면은 그대로 둔다 — 저장된 값을 고쳐 쓰지
     않는다(읽는 코드가 없을 뿐이다). */

  /** P0(환율 시스템) — 고정 환율표 대신 실제 환율을 보여준다. 컴포넌트 마운트
   * 시 한 번 불러오고, 이후엔 "새로고침" 버튼으로만 다시 부른다(CPO 요구사항:
   * "실시간일 필요 없다" — 매 렌더/매 타이핑마다 다시 부르지 않는다). */
  async function fetchExchangeRates() {
    setExchangeRatesLoading(true);
    try {
      const res = await fetch(withReadonlyVerify("/api/exchange-rates", window.location.search));
      const data = await res.json();
      setExchangeRates(data);
    } catch {
      // 실패해도 화면은 packages/pricing의 고정 환율표로 계속 동작한다
      // (PriceEditor가 liveRates 없으면 자동 폴백) — 여기서 에러를 삼킨다.
    } finally {
      setExchangeRatesLoading(false);
    }
  }

  useEffect(() => {
    fetchExchangeRates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 쿠팡 탭에서 카테고리가 "검증된 코드로 실제 선택"됐을 때만 부른다 — 추천만
   * 떠 있는 상태(RECOMMENDED)나 미검증 후보로는 부르지 않는다(CP001과 같은 이유:
   * state만 보고 판단하면 검증 안 된 후보에도 반응해서 register 라우트가 이미
   * 겪은 것과 같은 문제가 여기서도 재발한다 — isVerifiedCategorySelected 하나로
   * 통일). */
  useEffect(() => {
    const selection = categoryMappings.coupang;
    if (tab !== "coupang" || !isVerifiedCategorySelected(selection) || !selection.candidate) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- fetchExchangeRates 위와 같은 패턴(기존 코드)
      setCategoryMeta(null);
      setCategoryMetaError(null);
      return;
    }
    let cancelled = false;
    setCategoryMetaLoading(true);
    setCategoryMetaError(null);
    fetch(`/api/coupang/category-meta?code=${selection.candidate.id}`)
      .then((res) => res.json())
      .then((data: { body?: CoupangCategoryMeta; error?: string }) => {
        if (cancelled) return;
        if (data.body) {
          setCategoryMeta(data.body);
        } else {
          setCategoryMeta(null);
          setCategoryMetaError(data.error ?? "카테고리 필수 항목을 불러오지 못했습니다.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCategoryMeta(null);
          setCategoryMetaError("카테고리 필수 항목을 불러오지 못했습니다.");
        }
      })
      .finally(() => {
        if (!cancelled) setCategoryMetaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, categoryMappings.coupang]);

  /** Sprint A-2(Auto Fill) — 기본 배송 프로필의 연락처만 필요하다(전체 설정
   * 미비 여부는 아래 별도 effect가 이미 확인한다). 쿠팡 탭 진입 시 한 번만
   * 조회한다 — 자주 안 바뀌는 값이라 카테고리 선택마다 다시 부를 이유가 없다. */
  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/coupang/profiles")
      .then((res) => res.json())
      .then(
        (data: {
          profiles?: {
            isDefault: boolean;
            companyContactNumber: string;
            priceRoundingUnit?: number;
            domesticShippingCostKrw?: number | null;
            defaultMarginPercent?: number | null;
            // REWORK(2026-09-14) — 롯데ON 탭의 「② 셀러 설정 정보」가 읽는 필드.
            outboundLeadTimeDays?: number | null;
            deliveryCompanyCode?: string | null;
            naverDeliveryCompanyCode?: string | null;
            outboundShippingPlaceCode?: number | null;
            returnCenterCode?: string | null;
            topCommonImageEnabled?: boolean;
            bottomCommonImageEnabled?: boolean;
          }[];
        }) => {
          if (cancelled) return;
          const profiles = data.profiles ?? [];
          const defaultProfile = profiles.find((p) => p.isDefault) ?? profiles[0];
          setDefaultContactNumber(defaultProfile?.companyContactNumber ?? "");
          /* REWORK(2026-09-14) — 프로필이 없으면 null로 둔다. 빈 객체로 채우면
             화면이 "값 없음"이 아니라 "설정은 있는데 다 비었다"로 읽힌다. */
          setLotteOnSellerSettings(
            defaultProfile
              ? {
                  outboundLeadTimeDays: defaultProfile.outboundLeadTimeDays ?? null,
                  deliveryCompanyCode: defaultProfile.deliveryCompanyCode ?? null,
                  naverDeliveryCompanyCode: defaultProfile.naverDeliveryCompanyCode ?? null,
                  outboundShippingPlaceCode: defaultProfile.outboundShippingPlaceCode ?? null,
                  returnCenterCode: defaultProfile.returnCenterCode ?? null,
                  topCommonImageEnabled: Boolean(defaultProfile.topCommonImageEnabled),
                  bottomCommonImageEnabled: Boolean(defaultProfile.bottomCommonImageEnabled),
                }
              : null,
          );
          // P-4-H1-2-2 — 이 프로필은 플랫폼 공통 설정이라(N-3.69) coupang 탭이
          // 아니어도 항상 읽는다. 이전에는 tab==="coupang"일 때만 조회했다.
          setPriceRoundingUnit(defaultProfile?.priceRoundingUnit ?? null);

          /* UX 2.5(CEO 지시, 2026-09-11) — Settings의 "기본 마진율"을 이 상품에
             1회 반영한다. 상품별 저장값(priceBreakdown)이 이미 있으면 절대
             덮어쓰지 않는다(Sprint A-11/N-3.9 Part I의 규칙 그대로).

             이 일이 여기로 올라온 이유는 회귀 방지다. 원래는 PriceEditor 안에
             있었는데, 그때는 편집기가 채널 화면마다 항상 마운트돼 있어서 셀러가
             채널 탭을 열기만 하면 실행됐다. 이제 편집기는 상품정보의 가격 화면을
             펼쳐야 마운트된다 — 같은 자리에 두면 가격 화면을 한 번도 열지 않은
             셀러의 상품이 판매자 기본 마진율 대신 packages/pricing의 전역
             기본값으로 등록된다. 화면을 옮겼을 뿐인데 실제 등록가가 달라지는
             것은 이번 작업이 해서는 안 되는 일이다. */
          const marginPercent = defaultProfile?.defaultMarginPercent;
          if (marginPercent != null) {
            setProduct((prev) =>
              prev.priceBreakdown == null
                ? { ...prev, priceBreakdown: { ...DEFAULT_PRICE_BREAKDOWN_INPUT, marginPercent } }
                : prev,
            );
          }
        },
      )
      .catch(() => {
        if (!cancelled) {
          setDefaultContactNumber("");
          // 조회 실패해도 화면은 packages/pricing의 전역 기본값으로 계속 돈다
          // (반올림 단위는 폴백으로 돌아간다).
          setPriceRoundingUnit(null);
          // REWORK(2026-09-14) — 못 읽었으면 못 읽었다고 둔다. 빈 값으로 채우면
          // 롯데ON 탭이 "셀러 설정이 비어 있습니다"라고 단정하게 된다.
          setLotteOnSellerSettings(null);
        }
      });
    return () => {
      cancelled = true;
    };
    // setProduct는 page.tsx가 내려주는 prop(onUpdateProduct)이라 렌더마다 참조가
    // 달라질 수 있다 — 의존성에 넣으면 판매자 프로필 조회가 렌더마다 다시 돈다.
    // 이 effect는 마운트 시 한 번만 돌아야 한다(값이 자주 바뀌지 않는 설정이다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 쿠팡 탭에 들어올 때마다 저장된 판매자 설정이 등록에 필요한 항목을 모두
   * 채웠는지 확인한다 — 실제 쿠팡 API를 호출하지 않는 단순 DB/env 조회라 자동으로
   * 확인해도 비용/부작용이 없다(쿠팡 연결 확인 자체와는 다르다, 그건 여전히
   * 수동이다). 누락됐으면 등록 버튼 대신 "설정하러 가기" 배너를 보여준다. */
  useEffect(() => {
    if (tab !== "coupang") return;
    let cancelled = false;
    fetch("/api/settings/coupang")
      .then((res) => res.json())
      .then((data: { missing?: string[]; recommended?: string[] }) => {
        if (!cancelled) {
          setCoupangSettingsMissing(data.missing ?? []);
          setCoupangSettingsRecommended(data.recommended ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCoupangSettingsMissing(null);
          setCoupangSettingsRecommended(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  /** 페이지/탭 진입 시 자동으로 호출하지 않는다 — 등록 직전(confirmListing)에만
   * 실제 쿠팡 API가 호출된다(E-5: 탭 상단의 "쿠팡 연결" 표시는 제거했지만, 이
   * 재확인 로직 자체는 그대로 유지 — 등록 버튼을 눌렀을 때 만료된 인증으로
   * LIVE를 시도하지 않기 위함이다). 반환값을 그대로 쓸 수 있게 해서,
   * confirmListing이 방금 setState한 "다음 렌더의" coupangConnection이 아니라
   * "지금 이 순간의" 상태를 즉시 판단할 수 있게 한다(React state는 비동기라
   * setState 직후 값을 바로 읽을 수 없다). */
  async function checkCoupangConnection(): Promise<PlatformConnectionStatus> {
    setCoupangConnectionChecking(true);
    let status: PlatformConnectionStatus = "AUTH_FAILED";
    try {
      const res = await fetch("/api/coupang/auth-test", { method: "POST" });
      const data = (await res.json()) as { status?: PlatformConnectionStatus };
      status = data.status ?? "NOT_CONFIGURED";
    } catch {
      status = "AUTH_FAILED";
    }
    setCoupangConnection(status);
    setCoupangConnectionCheckedAt(new Date().toISOString());
    setCoupangConnectionChecking(false);
    return status;
  }

  function updateField(
    key:
      | "title"
      | "brand"
      | "sku"
      | "description"
      | "material"
      | "titleKo"
      | "descriptionKo"
      | "seoTitle"
      | "seoDescription"
      | "countryOfOrigin"
      | "returnPolicy"
      | "manufacturer"
      | "certification"
      | "careInstructions"
      | "color"
      | "recommendedAge"
      | "importer"
      | "itemName"
      | "modelName"
      | "weight"
      | "certificationType",
    value: string,
  ) {
    setProduct((prev) => ({
      ...prev,
      [key]: { value, source: "USER_EDITED" as FieldSource, confidence: 1 },
    }));
  }

  /** N-3.45(CPO 지시: "상품정보제공고시 공통 관리") — 상세페이지 참조 토글.
   * referenced=true면 값은 비우고 source만 DETAIL_PAGE_REFERENCE로 바꾼다(값을
   * 지어내지 않는다 — 실제 문구는 등록 시점에 어댑터가 채운다,
   * packages/listing/src/notice/reference-eligibility.ts). referenced=false로
   * 되돌리면(직접입력으로 전환) REQUIRED로 리셋한다 — 이전에 입력했던 값을
   * 복원하는 되돌리기 기능은 없다(단순한 두 상태 전환, undo 스택을 만들지 않는다). */
  function setFieldReference(
    key: "itemName" | "modelName" | "weight" | "material" | "color" | "manufacturer" | "careInstructions" | "recommendedAge" | "importer",
    referenced: boolean,
  ) {
    setProduct((prev) => ({
      ...prev,
      [key]: referenced
        ? { value: "", source: "DETAIL_PAGE_REFERENCE" as FieldSource, confidence: 1 }
        : { value: "", source: "REQUIRED" as FieldSource, confidence: 0 },
    }));
  }

  /** P-6 P1(CEO 지시, 2026-08-29) — "기본정보" 탭의 MissingFieldsBulkPanel용.
   * setFieldReference()를 여러 번 호출하는 대신 한 번의 setProduct로 묶어서
   * 처리한다(리렌더 1회). 로직 자체(빈 값 + DETAIL_PAGE_REFERENCE로 전환)는
   * setFieldReference와 완전히 동일 — 화이트리스트(NOTICE_REFERENCE_ELIGIBLE_FIELDS)
   * 밖의 필드는 애초에 MissingFieldsBulkPanel이 넘겨주지 않는다. */
  /**
   * ══ NAVER-CHANNEL-NOTICE-OVERRIDES-03 (CPO 확정 「㉡」, 2026-09-30) ═══════════
   * 스마트스토어 고시 칸(제조연월·출시연월)에 대한 셀러 결정을 상품에 저장한다.
   *
   * 🔴 위 `setFieldReference` 와 «다른» 자리다. 저 아홉 칸은 상품의 «사실»(Master)
   * 이라 `product[key].source` 를 바꾸지만, 이 둘은 채널 고시 전용 override
   * (COMMERCE_BINDING)라 `channelNoticeOverrides.smartstore` 에 들어간다.
   *
   * 🔴 「기본값으로 전송(DISCLOSED_DEFAULT)」은 «저장하지 않는다» — 부재 그 자체다.
   * 저장하면 셀러가 «고른» 참조(REFERENCED)와 구분할 수 없게 되고, 그것이 이
   * 작업이 없애려는 혼동이다. 그래서 해제는 «키를 지운다», 빈 값도 «지운다».
   */
  function updateNoticeOverride(key: string, next: ChannelNoticeOverrideEdit) {
    /* 🔴 FINAL GATE(CPO 지시) — 계산을 `applyChannelNoticeOverride` 로 «옮겼다».
       본문이 이미 순수했는데 이 콜백 안에 갇혀 있어서 «실제 함수» 를 테스트할 수
       없었고, 마운트 테스트가 복제 규약을 돌리고 있었다. 계산은 한 글자도 바뀌지
       않았고 여기 남는 것은 상품 수준 병합뿐이다. */
    setProduct((prev) => ({
      ...prev,
      channelNoticeOverrides: {
        ...(prev.channelNoticeOverrides ?? {}),
        smartstore: applyChannelNoticeOverride(prev.channelNoticeOverrides?.smartstore, key, next),
      },
    }));
  }

  /* 🔴 URGENT ②ⓐ — 타입을 BulkReferenceField(8개)로 «좁힌다». 전에는 9개
     타입이라 manufacturer 를 넘기는 것이 타입으로 막히지 않았다. 이제
     컴파일러가 막는다 — 호출부를 다 뒤지지 않아도 된다. */
  function bulkSetFieldReference(keys: BulkReferenceField[], options?: { origin?: boolean }) {
    setProduct((prev) => {
      const next = { ...prev };
      for (const key of keys) {
        next[key] = { value: "", source: "DETAIL_PAGE_REFERENCE" as FieldSource, confidence: 1 };
      }
      /* 🔵 DETAIL-REF-BULK-01 — 원산지는 «비어 있을 때만» 셀러가 직접 적던 그 값으로. */
      if (options?.origin && isOriginMissing(prev)) {
        next.countryOfOrigin = { value: ORIGIN_DETAIL_REFERENCE_VALUE, source: "USER_EDITED" as FieldSource, confidence: 1 };
      }
      return next;
    });
  }

  /** N-3.29(CPO 지시) — 어린이제품 인증정보는 문자열 하나가 아니라 3개
   * 하위값(번호/업체명/취득일자)이라 updateField의 단순 string 패턴과
   * 다르게 patch 형태로 부분 수정한다. 값을 전혀 만들어내지 않는다 — 사용자가
   * 입력한 값만 그대로 저장한다. */
  /**
   * P0-KC-11 ⑤ — 판매자가 «고른» 인증 대상 축을 그대로 담는다.
   *
   * 🔴 ProvenanceField 로 감싸지 않는다. 크롤러가 채우는 값이 아니라 판매자만
   * 고를 수 있는 선언이라 source/confidence 가 의미를 갖지 않는다
   * (lotteOnChannelInfo 와 같은 취급).
   *
   * 🔴 고르지 않은 축을 대신 채우지 않는다. 두 축을 자동 결합하지도 않는다 —
   * 「어린이제품 대상 아님」이 「KC 대상 아님」을 뜻하지 않는다.
   *
   * 🔴 KC 축을 면제가 «아닌» 값으로 바꾸면 면제 사유는 «지운다». 남겨 두면
   * 「대상 아님 + 면제 사유」라는 반쪽 신고가 되어 payload 가 통째로 막힌다
   * (kc-declaration 의 F 케이스).
   */
  function updateKcDeclaration(patch: Partial<SmartStoreKcDeclaration>) {
    setProduct((prev) => {
      const next: SmartStoreKcDeclaration = { ...(prev.smartStoreKcDeclaration ?? {}), ...patch };
      if (next.kc !== "EXEMPTION") delete next.exemptionReason;
      return { ...prev, smartStoreKcDeclaration: next };
    });
  }

  function updateChildCertification(patch: Partial<CanonicalProductCertification>) {
    setProduct((prev) => {
      const current = prev.childCertification.value ?? {
        certificationNumber: "",
        companyName: "",
        certificationDate: "",
      };
      return {
        ...prev,
        childCertification: {
          value: { ...current, ...patch },
          source: "USER_EDITED" as FieldSource,
          confidence: 1,
        },
      };
    });
  }

  /* 🔴 P5.6 후속(CEO FAIL) — `"stockQuantity"` 를 받지 않는다. 채널 탭의 재고
     입력칸을 지웠고, 여기 손잡이를 남겨 두면 다시 배선된다. 재고는
     `updateVariant` · `onUpdateSellerDefaultStock`(상품정보) 두 길로만 바뀐다. */
  function updateNumberField(key: "shippingFee", value: number) {
    setProduct((prev) => ({
      ...prev,
      [key]: { value, source: "USER_EDITED" as FieldSource, confidence: 1 },
    }));
  }

  /** Sprint A-12(작업6 — CPO 지시: "옵션 품질 개선: SKU/재고/가격추가까지
   * 편집 가능해야 한다") — variants[]는 이미 sku?/stockQuantity?/price?를
   * 갖고 있었지만(P0-2 Option 모델 설계) 편집 UI가 없어서 실질적으로 항상
   * 비어 있었다. id로 하나만 골라 patch한다 — 나머지 variant는 그대로 둔다. */
  function updateVariant(
    variantId: string,
    patch: Partial<{ sku: string; stockQuantity: number; price: { amount: number; currency: string } | undefined }>,
  ) {
    // N-3.18(CPO 지시: "옵션별 가격/재고/SKU의 출처(Provenance)를 확인") — 사용자가
    // OptionVariantEditor에서 직접 고친 필드만 "USER_EDITED"로 태그한다. patch에
    // 없는 필드는 기존 *Source를 그대로 둔다(건드리지 않은 필드의 출처를 잘못 덮어쓰지 않기 위함).
    const sourcePatch: Partial<
      Pick<CanonicalProductVariant, "skuSource" | "priceSource" | "stockQuantitySource">
    > = {};
    if ("sku" in patch) sourcePatch.skuSource = "USER_EDITED" as FieldSource;
    if ("price" in patch) sourcePatch.priceSource = "USER_EDITED" as FieldSource;
    if ("stockQuantity" in patch) sourcePatch.stockQuantitySource = "USER_EDITED" as FieldSource;
    setProduct((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => (v.id === variantId ? { ...v, ...patch, ...sourcePatch } : v)),
    }));
  }

  function updatePrice(amount: number, currency: string) {
    // N-3.54(CPO 지시) — SourceDataView의 "가격" 필드도 PriceEditor의
    // updateOriginalPrice와 같은 규칙으로 priceValidity를 재판정한다(두 곳이
    // 서로 다른 판정 로직을 쓰면 한쪽에서는 등록 가능한데 다른 쪽 화면은
    // 여전히 경고를 보여주는 불일치가 생긴다).
    const resolved = resolveSourcePrice(amount, currency);
    setProduct((prev) => ({
      ...prev,
      price: { value: { amount, currency }, source: "USER_EDITED" as FieldSource, confidence: 1 },
      priceValidity: resolved.validity === "UNRESOLVED" ? "VALID" : resolved.validity,
    }));
  }

  /** "원본 가격"(product.price, 항상 원본 통화)과 별개로 "실제 판매가"(KRW)만
   * 저장한다 — updatePrice처럼 product.price를 덮어쓰면 원본 통화 정보가
   * 사라져서 다시 보여줄 수 없게 된다. 어댑터는 이 값이 있으면 환율 추정 대신
   * 이 값을 우선 쓴다(packages/marketplace의 각 adapter 참고). */
  function updateSalePriceKrw(amountKrw: number) {
    setProduct((prev) => ({
      ...prev,
      priceOverrideKrw: { value: amountKrw, source: "USER_EDITED" as FieldSource, confidence: 1 },
    }));
  }

  /**
   * PHASE 3.2(CPO 확정, 2026-09-11) — 이 채널에만 적용되는 최종 등록가격.
   *
   * updateSalePriceKrw(상품의 최종 판매가격)와 **절대** 섞이지 않는다. 여기서
   * priceOverrideKrw를 같이 건드리면, 셀러가 쿠팡 가격을 한 번 고친 순간
   * 상품정보의 기준가와 나머지 전 채널의 등록가가 함께 끌려간다 — 상품정보로
   * 돌아갔을 때 자기가 정한 적 없는 숫자를 보게 되는 그 사고다.
   *
   * amountKrw가 null이면 이 채널의 값을 지우고 상품정보 가격으로 돌아간다
   * (0을 저장하지 않는다 — "0원 등록"과 "지정 안 함"은 다른 상태다).
   *
   * MI는 여기서 다시 돌지 않는다. 이건 누락이 아니라 의도다 — MI는 "이 상품을
   * 팔 만한가"를 답하고 채널 최종가는 "이 채널에 얼마로 등록할 것인가"를
   * 답한다. 실제로도 MI 조회는 snapshotId를 키로만 발동하고(page.tsx의 최초
   * 스냅샷 생성 1회, DomesticPriceIntelligencePanel의 useEffect([snapshotId]),
   * 셀러가 직접 누르는 [가격 다시 확인]), product 상태 변경으로는 발동하지
   * 않는다. 이 함수는 순수 상태 갱신뿐이라 fetch를 한 번도 부르지 않는다.
   */
  function updateChannelPriceKrw(platform: PlatformId, amountKrw: number | null) {
    setProduct((prev) =>
      amountKrw == null
        ? clearChannelPriceOverride(prev, platform)
        : applyChannelPriceOverride(prev, platform, amountKrw),
    );
  }

  /**
   * 3층 구조 재정렬(CEO 지시, 2026-09-14) — 롯데ON **커머스 관리정보**를 상품에
   * 저장한다.
   *
   * 바로 위 updateChannelPriceKrw와 같은 자리다: 채널에만 적용되는 값을 상품
   * 수준에 두고, 다른 채널과 공통 상품정보는 건드리지 않는다. 저장 경로도 같다 —
   * setProduct가 page.tsx의 product 상태를 바꾸면 그 상태가 sessionStorage와
   * product_snapshots.workspace jsonb로 이미 저장되고 있다(새 API도, 새 테이블도,
   * 마이그레이션도 없다).
   *
   * 🔴 공통 카테고리(categoryMappings)는 여기서 절대 바뀌지 않는다 — 이 함수가
   * 쓰는 것은 product.lotteOnChannelInfo 하나뿐이고, 그 안의 카테고리는
   * CategorySelection이 아니라 롯데ON 번호 문자열이라 섞일 타입조차 없다.
   */
  function updateLotteOnChannelInfo(info: LotteOnChannelInfo) {
    setProduct((prev) => ({ ...prev, lotteOnChannelInfo: info }));
  }

  /** CEO 실측 리포트(2026-08-03) — Shopify Markets 스토어는 공개 상품 JSON의
   * 통화/가격이 요청 지역(서버 리전)에 따라 달라지는 경우가 있어(presentment
   * pricing), 자동 크롤링이 실제 판매 통화/금액과 다른 값을 가져올 수 있다.
   * 완벽한 자동 감지가 불가능하니, "재화를 선택하면 대상 환율로 변경되서
   * 적용" — 원본 통화/금액을 직접 고칠 수 있게 하고, 고치는 즉시 아래
   * PriceEditor의 환율 계산이 새 통화 기준으로 그대로 다시 돈다(별도 재계산
   * 로직 불필요 — computePriceBreakdown이 product.price.value를 그대로 읽는다). */
  function updateOriginalPrice(patch: Partial<{ amount: number; currency: string }>) {
    setProduct((prev) => {
      const nextValue = { ...prev.price.value, ...patch };
      // N-3.54(CPO 지시) — 사용자가 여기서 직접 값을 입력하는 게 PRICE_UNRESOLVED
      // 상태를 벗어나는 유일한 경로다. 값을 저장만 하고 priceValidity를 그대로
      // 두면 등록 게이트가 여전히 막혀 있어 사용자가 고칠 방법이 없어 보인다 —
      // 사용자가 실제로 입력한 값 기준으로 즉시 재판정한다(자동 추측 아님).
      const resolved = resolveSourcePrice(nextValue.amount, nextValue.currency);
      return {
        ...prev,
        price: { value: nextValue, source: "USER_EDITED" as FieldSource, confidence: 1 },
        priceValidity: resolved.validity === "UNRESOLVED" ? "VALID" : resolved.validity,
      };
    });
  }

  /** P0-1(가격 계산 투명화) — 배송비/수수료율/마진율 입력값을 저장한다.
   * priceOverrideKrw(최종 판매가)와는 별개다 — "적용" 버튼을 눌러야만
   * suggestedPriceKrw가 priceOverrideKrw로 반영된다(계산기와 최종값을
   * 분리해서, 계산기를 만지는 중에 등록가가 먼저 바뀌지 않게 한다). */
  function updatePriceBreakdown(breakdown: { shippingKrw: number | null; feePercent: number; marginPercent: number }) {
    setProduct((prev) => ({ ...prev, priceBreakdown: breakdown }));
  }

  /* MI-COST-POLICY-1(대표님 결정, 2026-09-12) — 여기 있던 updateCustomsCost()를
   * 지웠다. "관세·부가세는 구매자 부담이며 판매자 가격/수익성 계산에 포함하지
   * 않는다"는 결정으로 계산에서 빠졌고, 계산에 쓰이지 않는 값을 셀러에게
   * 입력받는 통로만 남겨두면 그 자체가 다시 "이 값이 마진에 영향을 준다"는
   * 오해를 만든다. CanonicalProduct.customsDutyKrw/customsVatKrw 타입 필드와
   * 이미 저장된 값은 건드리지 않는다 — 과거 스냅샷을 고쳐 쓰지 않기 위해서다
   * (읽는 코드가 없을 뿐이다). */

  /** Sprint A #1 — CategoryRequirementsEditor에서 입력한 값을 저장한다. 빈
   * 문자열로 지우면 다시 자동 매칭/임시값 경로로 돌아간다(build-payload.ts가
   * falsy 값은 override로 취급하지 않는다). */
  function updateCategoryFieldOverride(fieldName: string, value: string) {
    setProduct((prev) => {
      const next = { ...(prev.categoryFieldOverrides ?? {}) };
      if (value) {
        next[fieldName] = value;
      } else {
        delete next[fieldName];
      }
      return { ...prev, categoryFieldOverrides: next };
    });
  }

  function updateOptions(raw: string) {
    const options = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setProduct((prev) => ({
      ...prev,
      options: { value: options, source: "USER_EDITED" as FieldSource, confidence: 1 },
    }));
  }

  /**
   * 🔴 P5.6 P1-6(CEO 실측, 2026-10-09) — 이 함수는 «이미 있었다». 쓰는 화면이
   *    없었을 뿐이다 — keywords 를 보여 주는 유일한 자리가 disabled 인 「AI
   *    콘텐츠」 탭이었다(URGENT ④: LLM 이 아니라 결정론적 템플릿이라 「AI」
   *    라벨이 셀러를 오해시킨다 — 그 판단은 유효하다). 그래서 탭을 여는 대신
   *    상품정보에 칸을 냈다.
   * 🔴 더한 것은 dedupe 하나다 — mergeKeywords 는 AI 병합이 쓰는 «그» 규칙이라
   *    셀러가 손으로 적은 중복과 AI 중복이 같은 기준으로 걸러진다.
   */
  function updateKeywords(raw: string) {
    const typed = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setProduct((prev) => ({
      ...prev,
      keywords: { value: mergeKeywords(typed, []).merged, source: "USER_EDITED" as FieldSource, confidence: 1 },
    }));
  }

  function generateContent() {
    setProduct((prev) => {
      const seo = mockProductContentProvider.generateSeo(prev);
      return {
        ...prev,
        titleKo: mockProductContentProvider.generateTitle(prev),
        descriptionKo: mockProductContentProvider.generateDescription(prev),
        /* ━━ P5.6 Phase 4(CPO 승인, 2026-10-09) ━━━━━━━━━━━━━━━━
           🔴 기존 태그를 덮지 않는다. 지금까지 generateKeywords 가 기존 태그를
              인자로 받지 않아, 「AI 콘텐츠 생성」을 누르면 셀러가 손으로 넣은
              태그가 사라졌다. mergeKeywords 가 기존을 앞에 두고 중복만 걷어낸다.
           🔴 반복해 눌러도 태그가 늘지 않는다(멱등). */
        keywords: (() => {
          const generated = mockProductContentProvider.generateKeywords(prev);
          const { merged, added } = mergeKeywords(prev.keywords.value, generated.value);
          return {
            ...generated,
            value: merged,
            /* 🔴 한 개도 더해지지 않았으면 «AI 가 만든 것» 이 아니다 —
               출처를 그대로 둔다(셀러가 넣은 값이 AI 것으로 바뀔지 않게). */
            source: added.length > 0 ? generated.source : prev.keywords.source,
          };
        })(),
        seoTitle: seo.title,
        seoDescription: seo.description,
      };
    });
  }

  /* ══ URGENT ④ (CPO 확정, 2026-10-03) ══════════════════════════════════════
     상품정보 탭의 [상세설명 자동 작성] 전용. 🔴 위 `generateContent` 를 그대로
     쓰지 «않는다» — 그것은 titleKo·keywords·seoTitle·seoDescription «넷을 더»
     덮어서, 셀러가 고쳐 둔 한국어 상품명까지 사라진다. 버튼 이름이 「상세설명」인데
     다른 칸을 바꾸는 것은 화면이 거짓말하는 것이다.

     🔴 새 «생성기» 를 만든 것이 아니다. `generateContent` 가 부르는 바로 그
     `mockProductContentProvider.generateDescription` 를 그대로 부른다 — 문장을
     만드는 규칙은 한 곳에 있고, 여기서 다시 쓰지 않는다.

     🔴 셀러가 직접 쓴 문장은 덮지 않는다(source === "USER_EDITED"). 보존 계약이
     코드에 «없다» 는 것은 확인했지만(테스트 전수 조사), 그렇다고 사람이 쓴 글을
     버튼 한 번으로 날리는 것은 다른 문제다. 자동으로 만든 값(AI_GENERATED)과
     빈 값은 다시 쓴다 — 그것이 이 버튼의 목적이다.

     🔴 LLM 을 부르지 않는다. provider 는 브랜드·상품종류·소재·옵션·원문 설명을
     «조립» 하는 결정론적 템플릿이고, 재료가 하나도 없으면 빈 문자열을 돌려준다
     (mock.provider.ts:63 — 없는 정보를 지어내지 않는다). */
  function generateDescriptionOnly() {
    setProduct((prev) => {
      if (prev.descriptionKo.source === "USER_EDITED" && prev.descriptionKo.value.trim() !== "") {
        return prev;
      }
      return { ...prev, descriptionKo: mockProductContentProvider.generateDescription(prev) };
    });
  }

  // N-3.15 Phase 3(STEP 2-C) — Naver 리프 카테고리 4999건과 실제로 대조한
  // 결과(generateNaverCategoryCandidates, packages/listing)를 CategoryCandidate로
  // 변환해서 공유 state로 흘린다. score는 0~100 스케일(scoreCategoryCandidate)이라
  // confidence(0~1)로 나눠 담는다. isVerifiedPlatformCode: true — categoryId가
  // CartPilot 내부 추측이 아니라 Naver가 실제로 갖고 있는 leaf 카테고리 id이기
  // 때문이다(coupangApiCandidates와 동일한 근거).
  useEffect(() => {
    if (tab !== "smartstore") return;
    let cancelled = false;
    setNaverCategoryLoading(true);
    setNaverCategoryError(null);
    void (async () => {
      try {
        const res = await fetch("/api/naver/category-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(product),
        });
        const data = (await res.json()) as { status: string; message?: string; candidates?: NaverCategoryCandidate[] };
        if (cancelled) return;
        /* ══ COMMERCE-UI-PARITY-02 P1-3(CEO 지시, 2026-09-22) ══
           status가 OK가 아니면 조회가 «실패» 한 것이다. 예전에는 그것을 빈
           배열로 바꿔 담았고, 화면은 그 빈 배열을 보고 「⚠️ 카테고리를 자동으로
           결정하지 못했습니다」라고 말했다 — 추천기가 상품을 보고 «못 고른 것»과
           조회가 «닿지도 못한 것»이 같은 문장이 됐다. 셀러는 다시 시도하면
           풀릴 일인지 아닌지를 그 문장에서 알 수 없었다.
           🔴 실패를 결과 없음으로 바꿔 말하지 않는다(롯데ON readiness에서 고친
           것과 같은 종류다 — N-3.73이 스마트스토어 payload 검증에서 이미 세운 규칙). */
        if (data.status !== "OK") {
          setNaverCategoryError(data.message ?? "스마트스토어 카테고리를 조회하지 못했습니다.");
          setNaverApiCandidates([]);
          return;
        }
        const converted: CategoryCandidate[] = (data.candidates ?? []).map((c) => ({
          id: c.categoryId,
          name: c.categoryPath[c.categoryPath.length - 1] ?? c.categoryId,
          path: c.categoryPath,
          platform: "smartstore",
          confidence: c.score / 100,
          reason: [c.reason],
          source: "rule",
          isVerifiedPlatformCode: true,
          hierarchy: c.hierarchy,
        }));
        setNaverApiCandidates(converted);
      } catch {
        if (cancelled) return;
        // P1-3 — 예외도 마찬가지다. 「후보 0건」이 아니라 「조회 실패」다.
        setNaverCategoryError("스마트스토어 카테고리 조회 중 오류가 발생했습니다.");
        setNaverApiCandidates([]);
      } finally {
        if (!cancelled) setNaverCategoryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // P1-3 — naverCategoryRetryTick은 «같은 입력으로 다시 쏘기» 위한 트리거
    // 전용이다(스마트스토어 payload 검증의 smartStoreValidationRetryTick과 같은
    // 장치). 조회 실패는 코드 상태가 아니라 시간이 지나야 풀리는 일이라,
    // product/tab이 그대로여도 셀러가 다시 시도할 수 있어야 한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, product, naverCategoryRetryTick]);

  const categoryCandidates = useMemo(() => {
    // 롯데ON 탭은 여기 오지 않는다 — 카테고리를 onpick-api(표준+전시 2중)로
    // 따로 고르고, 이 저장소의 쿠팡/네이버 추천기는 그 코드체계를 모른다.
    if (!isPlatformTab(tab)) return [];
    const ruleBased = ruleBasedCategoryProvider.recommendCategory(product, tab);
    // CEO 피드백(2026-08-04) — "AI 추정 카테고리"(CartPilot 내부 rule-based
    // 추측)가 실제 쿠팡 코드가 아니고 선택해도 등록에 못 쓰여 혼란만 준다는
    // 지적. 쿠팡 탭은 실제 쿠팡 API가 돌려준 candidates(coupangApiCandidates)만
    // 보여주고, rule-based는 더 이상 섞지 않는다. 스마트스토어 탭도 이제 같은
    // 원칙 — 실제 Naver 카테고리 트리와 대조한 candidates(naverApiCandidates)만
    // 보여준다(N-3.15 Phase 3 — 예전엔 이 rule-based 추측이 화면에 보이고,
    // NaverPayloadPreview는 별도로 실제 API 후보를 썼다 — 두 후보 목록이 서로
    // 달라서 "선택했는데 미선택으로 보이는" 버그의 원인이었다). 11번가 등
    // 아직 검증 API가 없는 플랫폼만 rule-based를 유지한다.
    if (tab === "coupang") return coupangApiCandidates;
    if (tab === "smartstore") return naverApiCandidates;
    return ruleBased;
  }, [tab, product, coupangApiCandidates, naverApiCandidates]);

  /** A-12.3-P0-3 — resolveCategoryV3의 "Rule" 입력 소스로 쓸 이름 목록.
   * ruleBasedCategoryProvider가 이미 매칭한 카테고리 이름을 predict 질의로
   * 다시 보내 실제 쿠팡 코드를 얻는다(위 categoryCandidates와 달리 이건 화면에
   * 직접 보여주지 않고 서버 질의 힌트로만 쓴다). */
  const ruleBasedQueryNames = useMemo(() => {
    if (tab !== "coupang") return [];
    return ruleBasedCategoryProvider.recommendCategory(product, tab).map((c) => c.name);
  }, [tab, product]);

  /**
   * 저장된 선택이 아직 UNRESOLVED인데 추천 후보가 있으면, 실제로 state를 바꾸지
   * 않고 렌더링/Validation에만 "RECOMMENDED + 1순위 후보"로 보이게 한다 — 사용자가
   * [선택]을 눌러야만 진짜 SELECTED로 커밋된다(추천이 보이는 것과 확정한 것을 구분).
   */
  const effectiveCategorySelection = useMemo((): CategorySelection => {
    if (!isPlatformTab(tab)) return UNRESOLVED_CATEGORY;
    const stored = categoryMappings[tab];
    if (stored.state === "UNRESOLVED" && categoryCandidates.length > 0) {
      return { state: "RECOMMENDED", candidate: categoryCandidates[0], provenance: "RECOMMENDED" };
    }
    return stored;
  }, [tab, categoryMappings, categoryCandidates]);

  function selectCategory(platform: PlatformId, candidate: CategoryCandidate) {
    setCategoryMappings((prev) => ({
      ...prev,
      [platform]: { state: "SELECTED", candidate, provenance: "USER_SELECTED" },
    }));
    setCategoryTraceLog((prev) => [
      ...prev,
      `선택: "${candidate.path.join(" > ")}" (id ${candidate.id}, 검증됨=${candidate.isVerifiedPlatformCode ?? false})`,
    ]);
    // Sprint A-2.5(Resolver KPI) — CPO 요구사항: "등록마다 Resolver Accuracy
    // KPI를 저장한다." predict API가 준 후보(coupangApiCandidate, 있으면)와
    // 실제 선택한 후보가 다르면 사용자가 수동으로 override한 것이다 — 이
    // 시점에 알 수 있는 것만 여기서 기록해두고, 실제 등록 시점(register
    // 라우트)에 finalRegistered를 더해 registration_attempts에 함께 저장한다.
    if (platform === "coupang") {
      const bestCoupangApiCandidate = coupangApiCandidates[0] ?? null;
      const predictResult =
        bestCoupangApiCandidate != null
          ? { code: Number(bestCoupangApiCandidate.id), name: bestCoupangApiCandidate.name }
          : null;
      const manualOverride = predictResult != null && String(predictResult.code) !== candidate.id;
      setProduct((prev) => ({
        ...prev,
        categoryResolverKpi: {
          predictResult,
          // P-13C-2 STEP1 — candidate.hierarchy는 이 시점에 이미 채워져 있는 값을
          // 그대로 옮기는 것뿐, 새 계산/API 호출 없음(CommerceWorkspace.tsx의
          // Coupang candidate 변환부에서 API 응답의 hierarchy를 그대로 담아둔 것).
          selectedResult: { code: Number(candidate.id) || 0, name: candidate.name, hierarchy: candidate.hierarchy },
          manualOverride,
          evidence: candidate.reason,
          resolverDecision: coupangResolverDecision?.decision ?? null,
          similarityScore: coupangResolverDecision?.score ?? null,
        },
      }));
    }
  }

  /**
   * REGISTRATION-UX-1(CPO 지시, 2026-09-06) — 채널별 등록 준비 상태를 **탭을
   * 열지 않아도** 알 수 있게 한다.
   *
   * 기존에는 PlatformPreview가 렌더될 때만 onReadinessChange로 값을 올려줘서,
   * 쿠팡 탭을 한 번도 안 연 셀러에게는 쿠팡 상태가 아예 존재하지 않았다
   * ("무엇이 부족한지"를 알려면 먼저 클릭해야 하는 구조).
   *
   * 새 판정 규칙을 만들지 않는다 — PlatformPreview가 쓰는 것과 **같은 함수**
   * (toListingModel → computeChecklistReadiness → resolveRegistrationReadinessState
   * → buildPriorityItems)를 탭 렌더링과 분리해 여기서 미리 한 번 돌린다.
   * 전부 순수 함수라 API 호출이 0회다.
   *
   * 다만 탭을 실제로 열면 PlatformPreview가 비동기 값(네이버 payload 검증,
   * 쿠팡 payloadPreview.complianceReport)까지 반영한 더 정확한 결과를 올려준다.
   * 그래서 이 값은 **잠정치**이고, 방문한 탭은 항상 실제 값이 우선한다
   * (아래 mergedReadiness). 잠정치를 확정처럼 보여주지 않기 위해 화면에서도
   * 구분한다.
   */
  const provisionalReadiness = useMemo(() => {
    const out: Partial<
      Record<PlatformId, { state: RegistrationReadinessState; priorityItems: PriorityItem[]; requiredTotal: number }>
    > = {};
    const priceValid = isOriginalPriceUsable(product);
    for (const platformId of WORKSPACE_PLATFORM_ORDER) {
      try {
        // PHASE 3.2 — 잠정치도 실제 탭과 **같은 채널 인자**로 계산한다. 여기서
        // platformId를 빠뜨리면 탭을 열기 전 배지는 상품정보 가격 기준,
        // 탭을 연 뒤에는 채널 최종가 기준이 되어 같은 화면이 두 값을 말한다.
        const model = PLATFORM_ADAPTERS[platformId].toListingModel(
          product,
          categoryMappings[platformId],
          { liveRates: exchangeRates?.rates, roundingUnit: priceRoundingUnit ?? undefined },
          platformId,
        );
        const summary = computeChecklistReadiness(model.validations, model.category);
        out[platformId] = {
          state: resolveRegistrationReadinessState(summary, priceValid),
          priorityItems: buildPriorityItems(summary, priceValid, "section-price"),
          // C-5 — 여기서도 이미 있는 값이다(summary.required). 버리지 않는다.
          requiredTotal: summary.required.length,
        };
      } catch {
        // 어댑터가 이 상품을 다룰 수 없으면 잠정치를 만들지 않는다 —
        // 추측한 상태를 보여주느니 표시하지 않는 쪽이 낫다.
      }
    }
    return out;
  }, [product, categoryMappings, exchangeRates, priceRoundingUnit]);

  /** 방문한 탭의 실제 값이 항상 우선하고, 없으면 잠정치를 쓴다.
   *
   * N-05 STEP 2 — 롯데ON 이 여기 합류한다. 🔴 새 판정을 만들지 않는다: 패널이
   * 서버 검증(validateLotteOnPayload) 결과로 이미 보고한 값
   * (allRequiredPassed · missingCount)을 **같은 어휘로 옮겨 적을 뿐**이다.
   * 탭을 아직 안 연 상태(null)는 그대로 «상태 없음» 으로 둔다 — 롯데ON 에는
   * 잠정치를 만들 경로가 없고, 없는 것을 추측해서 채우지 않는다. */
  const mergedReadiness = useMemo(() => {
    const out: Partial<
      Record<
        CommerceId,
        {
          state: RegistrationReadinessState;
          priorityItems: PriorityItem[];
          provisional: boolean;
          requiredTotal: number;
        }
      >
    > = {};
    for (const platformId of WORKSPACE_PLATFORM_ORDER) {
      const actual = platformReadiness[platformId];
      if (actual) {
        out[platformId] = { ...actual, provisional: false };
        continue;
      }
      const guess = provisionalReadiness[platformId];
      if (guess) out[platformId] = { ...guess, provisional: true };
    }
    if (lotteOnReadiness) {
      /* 부족 항목의 «개수» 만 서버가 보고한다(목록은 패널 안에 있다). 목록을
         지어내지 않고 개수만큼 자리를 만든다 — 화면은 개수만 읽는다. */
      out[LOTTEON_COMMERCE_ID] = {
        state: lotteOnReadiness.allRequiredPassed ? "READY" : "NEEDS_REVIEW",
        priorityItems: Array.from({ length: lotteOnReadiness.missingCount }, () => LOTTEON_MISSING_ITEM),
        provisional: false,
        /* 롯데ON 도 서버 검증이 이미 세어 둔 값이 있다(validation.fields 전체).
           🔴 카테고리를 고르기 전에는 «요구조건 자체를 모르는» 상태라 0 이고,
           화면은 그때 숫자를 말하지 않는다. */
        requiredTotal: lotteOnReadiness.total,
      };
    }
    return out;
  }, [platformReadiness, provisionalReadiness, lotteOnReadiness]);

  /**
   * N-05 STEP 4(CPO 승인, 2026-09-23) — **채널 하나의 ListingModel 을 만드는 곳.**
   *
   * 🔴 다중 등록이 «다른 경로» 를 타면 안 된다. 그래서 아래 `listing`(지금 보고
   * 있는 탭)도 이 함수를 부른다 — 단독 등록과 다중 등록이 **같은 함수, 같은
   * 인자**를 쓰므로 payload 가 갈릴 자리가 구조적으로 없다.
   *
   * 카테고리만 한 가지가 갈린다: 지금 보고 있는 탭은 「추천을 임시로 승격한」
   * 선택(effectiveCategorySelection)을 쓰고, 다른 탭은 저장된 선택을 쓴다.
   * 그것이 «지금 그 탭이 실제로 쓰는 값» 이라서다(승격은 탭 안에서만 일어난다).
   * 🔴 승격된 RECOMMENDED 는 어차피 등록 게이트(isVerifiedCategorySelected)를
   * 통과하지 못하므로, 이 차이로 «등록되는» payload 가 달라지지 않는다.
   */
  const listingModelFor = useCallback(
    (platformId: PlatformId) => {
      const model = PLATFORM_ADAPTERS[platformId].toListingModel(
        product,
        platformId === tab ? effectiveCategorySelection : categoryMappings[platformId],
        { liveRates: exchangeRates?.rates, roundingUnit: priceRoundingUnit ?? undefined },
        platformId,
      );
      /* ══ P2-1 B (CPO 확정, 2026-10-04) — N-07-01 의 채널별 분기를 «지웠다» ════
         여기 있던 네 줄은 스마트스토어일 때만 `additionalImages` 맨 앞에 대표를
         한 번 더 끼워 넣었다. 🔴 그것은 「전체 이미지 전송」이 아니라 **대표 중복
         전송** 이다 — 세 채널 모두 이미 대표를 싣는다(쿠팡 imageOrder 0 ·
         롯데ON gallery[0] rprtImgYn="Y" · 스마트스토어 representativeImage 칸).

         이제 이 함수는 어댑터 결과를 **그대로** 돌려준다 — 채널 분기가 0 이다.
         「대표 + 추가 전체」는 상세설명 축에서 공통으로 정한다
         (canonical-product.ts 의 `useInDescription: true`). */
      return model;
    },
    [
      tab,
      product,
      effectiveCategorySelection,
      categoryMappings,
      exchangeRates,
      priceRoundingUnit,
    ],
  );

  const listing = useMemo(() => {
    // 롯데ON은 ListingModel(Preview 모델) 경로를 쓰지 않는다 — 서버 라우트가
    // CanonicalProduct에서 바로 87 payload를 만든다.
    if (!isPlatformTab(tab)) return null;
    // P-4-H1-2-2(대표님 지시) — PriceEditor가 쓰는 것과 동일한 liveRates/
    // roundingUnit을 넘겨서 resolveListingPrice()가 화면에 보인 "권장
    // 판매가격"과 정확히 같은 숫자를 내도록 한다(등록에 실제로 쓰이는
    // listing이 이 useMemo 하나이므로, 여기서만 맞추면 전체가 맞는다).
    // PHASE 3.2 — 등록에 실제로 쓰이는 listing은 이 useMemo 하나뿐이고, 네 번째
    // 인자 tab이 "지금 어느 채널의 최종 등록가격을 해석하는가"를 결정한다.
    return listingModelFor(tab);
  }, [tab, listingModelFor]);

  /**
   * UX 2.5(CEO 지시, 2026-09-11) — ③ 등록 준비의 "판매가격" 항목이 읽는 값.
   *
   * 새 규칙을 만들지 않는다. 위 listing이 부르는 어댑터가 부르는 바로 그 함수
   * (resolveListingPrice)를 같은 입력·같은 liveRates/roundingUnit으로 한 번 더
   * 부를 뿐이라, 채널 화면의 listing.priceKrw와 이 숫자가 갈릴 수 없다.
   *
   * 탭과 무관하게 계산하는 이유: 상품정보 탭에서는 listing이 null이라 거기서
   * 값을 꺼낼 수가 없다. 그렇다고 "어차피 쿠팡 값이니까"라며 채널 하나를 골라
   * 계산하면, 다시 "가격은 채널마다 다르다"는 없는 개념이 코드에 생긴다.
   */
  const listingPrice = useMemo(
    () =>
      resolveListingPrice(
        {
          priceOverrideKrw: product.priceOverrideKrw?.value,
          originalAmount: product.price.value.amount,
          originalCurrency: product.price.value.currency,
          priceBreakdown: product.priceBreakdown,
          priceValidity: product.priceValidity,
        },
        exchangeRates?.rates,
        priceRoundingUnit ?? undefined,
      ),
    [product, exchangeRates, priceRoundingUnit],
  );

  /**
   * LOTTEON COMMERCE SPRINT 3(CEO 확정, 2026-09-14) — 롯데ON 탭이 카테고리를 고를
   * 때 참고할 **공통 분류**.
   *
   * 읽기만 한다. resolveCommonCategorySources()가 문자열 경로만 돌려주므로
   * (CategorySelection을 돌려주지 않는다) 롯데ON 탭이 고른 표준/전시 카테고리가
   * categoryMappings를 덮어쓸 경로가 타입 수준에서 존재하지 않는다 — CEO 지시
   * "기존 단일 category 값에 덮어쓰지 마라"를 주석이 아니라 구조로 지킨다.
   */
  const lotteOnCommonCategorySources = useMemo(
    () =>
      resolveCommonCategorySources(product, categoryMappings, {
        order: WORKSPACE_PLATFORM_ORDER,
        labelOf: (id) => PLATFORM_ADAPTERS[id].label,
      }),
    [product, categoryMappings],
  );

  /**
   * MI/PRICE-1(CEO 지시, 2026-09-12) — ③ 등록 준비의 확정 카드가 보여주는
   * **권장 판매가격**.
   *
   * 새 산식을 만들지 않는다. 바로 위 listingPrice가 부르는 그 함수를, 확정값이
   * 없다고 가정하고(priceOverrideKrw: null) 한 번 더 부를 뿐이다. 그래서 이
   * 숫자는 정의상 "셀러가 아무것도 확정하지 않았다면 실제로 등록됐을 값"과
   * 정확히 같고, 확정 카드가 자기 산술을 갖는 일이 구조적으로 불가능하다.
   *
   * 상세 계산(PriceCalculationDetail)은 타이핑 중인 draft로 같은 공식을 돌려
   * 즉시 다시 계산한다 — blur에서 product.priceBreakdown이 갱신되면 이 값도
   * 같은 숫자로 따라온다. 입력 중에만 잠깐 다른 것은 "저장 전/후"라는 사실
   * 그대로이지 두 공식이 갈라진 것이 아니다.
   */
  /** 🔵 MI-CODE-01 — 서버가 원가를 확정하지 못했으면(원본 품절·원본가 미검증) 권장 판매가격을 만들지 않는다.
   *  🔴 정적 스냅샷 가격으로 «확정» 권장가를 세우지 않는다 — 이 변수를 받는 세 자리가 함께 비워진다. */
  const costUnresolvedForRecommendation = marketComparison?.costUnresolvedReason != null;
  /**
   * 🔵🔵 MI-CODE-02(CPO 승인 2026-12-24) — 권장가는 **서버 최신 유효 원가** 를 읽는다.
   *    서버가 실측 관측 원가(`costInput`)를 냈으면 그 금액·통화·환율 그대로 계산한다 — 서버 착지원가·마진과
   *    같은 원가다(P-12B: 정가가 아니라 최신 구매 가능 가격). 스냅샷 가격이 없어도(priceValidity MISSING)
   *    검증된 관측이 있으면 권장가를 낸다.
   *    🔴 스냅샷 경로는 서버가 «관측 없음» 일 때만이다 — 품절·가격 누락은 위 `costUnresolvedForRecommendation`
   *       이 먼저 막는다(스냅샷으로 되돌아가지 않는다).
   *    🔴 `listingPrice`(등록 기본가)는 이 값과 무관하다 — 입력을 바꾸지 않았다.
   */
  const serverCostInput = marketComparison?.costInput ?? null;
  /**
   * 🔵 MI-COST-BASIS-PARITY-01 — 권장가 · 상세 계산 · 예상 이익이 **같은 원가 기준** 을 읽는다(owner `resolveDisplayCostBasis`).
   *    전에는 권장가만 서버 최신 원본가를 읽고 상세 계산·예상 이익은 스냅샷 옛 가격을 읽어 한 화면에 두 원가가 섰다.
   */
  /** 🔵 MI-COST-BASIS-LOADING-01 — 서버 결과 전(첫 프레임 · 조사 중)에는 숫자를 만들지 않는다. */
  const costBasisLoading = isCostBasisLoading(snapshotId, marketComparison?.investigation ?? null);
  const displayCostBasis = useMemo(
    () => resolveDisplayCostBasis(serverCostInput, marketComparison?.costUnresolvedReason ?? null, { loading: costBasisLoading }),
    [serverCostInput, marketComparison?.costUnresolvedReason, costBasisLoading],
  );
  const recommendedPriceKrw = useMemo(() => {
    if (costUnresolvedForRecommendation) return null;
    if (displayCostBasis.kind === "LOADING") return null;
    /** 서버 실측 원가가 있으면 그 입력, 서버가 «관측 없음» 일 때만 스냅샷 — 호출은 한 번이다(계산 owner 하나). */
    const fromServer = displayCostBasis.kind === "SERVER" ? displayCostBasis : null;
    const costBased = resolveListingPrice(
      fromServer
        ? {
            priceOverrideKrw: null,
            originalAmount: fromServer.amount,
            originalCurrency: fromServer.currency,
            /** 서버 착지원가와 같은 배송비(수수료·목표마진은 그대로 셀러 값). */
            priceBreakdown: { ...(product.priceBreakdown ?? DEFAULT_PRICE_BREAKDOWN_INPUT), shippingKrw: fromServer.shippingKrw },
            /** 스냅샷 가격이 없어도(MISSING) 서버가 검증한 관측이면 계산한다(Jasmina). */
            priceValidity: "VALID",
          }
        : {
            priceOverrideKrw: null,
            originalAmount: product.price.value.amount,
            originalCurrency: product.price.value.currency,
            priceBreakdown: product.priceBreakdown,
            priceValidity: product.priceValidity,
          },
      fromServer ? fromServer.rates : exchangeRates?.rates,
      priceRoundingUnit ?? undefined,
    ).priceKrw;
    /** 🔵 MI-PRICE-MARKET-ANCHOR-01(CEO) — 국내 동일상품 최저가가 있으면 그 근처(서버 시장 기준 가격)를 권장한다. */
    return marketAnchoredRecommendedPrice(costBased, marketComparison?.marketPriceKrw ?? null, priceRoundingUnit);
  }, [product, exchangeRates, priceRoundingUnit, costUnresolvedForRecommendation, displayCostBasis, marketComparison?.marketPriceKrw]);

  /** 🔵 SELLER-PRICE-BOARD-01 — 가격 비교 최소 화면 데이터(새 판정 0 · 이미 받은 값만). */
  const sellerPriceBoard = useMemo(
    () =>
      buildSellerPriceBoard({
        purchase: judgementSummary?.purchase ?? null,
        overseasCandidates: selectCandidateList(marketComparison?.rows ?? null, "OVERSEAS", {
          brand: product.brand?.value ?? null,
          modelCode: product.sku?.value ?? null,
          title: product.title?.value ?? null,
        }),
        domesticEvidence: marketComparison?.domesticPriceEvidence?.included ?? null,
        originUrl: product.sourceUrl ?? null,
      }),
    [judgementSummary, marketComparison?.rows, marketComparison?.domesticPriceEvidence, product],
  );
  /** 🔵 SELLER-PRODUCT-HEADER-01 — 원본 상품 카드(품번은 sku → 판정이 쓰는 DNA 품번 순). */
  const productHeader = useMemo(() => productHeaderView(product, buildProductIdentityDna(product).brandModelCode), [product]);
  /** 🔵 SELLER-PRICE-BOARD-01 — 「상세 근거 보기」 접힘. 근거로 이동하는 버튼이 눌리면 연다. */
  const [sellerDetailOpen, setSellerDetailOpen] = useState(false);
  /** 🔵 SELLER-PRICE-GUIDE-01 — 카드 아래 가이드 두 줄(가져오면 얼마? · 이 가격에 팔아도 될까?). */
  const sellerGuideItems = useMemo(
    () =>
      buildSellerGuide({
        purchase: judgementSummary?.purchase ?? null,
        domesticFacts: judgementSummary?.domesticFacts ?? null,
        recommendedPriceKrw,
        expectedFeePercent: judgementSummary?.expectedFeePercent ?? null,
        unreflectedArrivalCosts: judgementSummary?.unreflectedArrivalCosts ?? null,
      }),
    [judgementSummary, recommendedPriceKrw],
  );

  /**
   * MI/PRICE-1(CEO 지시, 2026-09-12) — 제품 전체에서 **유일한 상세 계산 화면**.
   *
   * 노드를 여기서 한 번만 만들어 MI ④ 💰 수익성의 접힘으로 내려보낸다. 예전에
   * 이 사슬은 ③ 등록 준비의 "가격 계산" 카드 안에 있었고, 그 위 MI가 이미
   * 원가·수익·마진을 말한 뒤였다 — 셀러 눈에 가격이 두 번 계산되는 것처럼
   * 보이던 화면의 실체다. 자리를 옮겼을 뿐 줄·순서·산식은 그대로다.
   *
   * 상태와 핸들러 소유권이 여기 남는 것이 중요하다(StageBody가 편집기를
   * ReactNode로 받는 것과 같은 규칙) — MI 패널은 이 노드를 자리에 놓기만 하고,
   * 그 안의 값을 읽을 수 없다. 그래서 가격을 고쳐도 시장 분석이 다시 돌 배선이
   * 생기지 않는다.
   */
  const priceCalculationDetail = (
    <PriceCalculationDetail
      product={product}
      onUpdateOriginalPrice={updateOriginalPrice}
      onUpdatePriceBreakdown={updatePriceBreakdown}
      exchangeRates={exchangeRates}
      exchangeRatesLoading={exchangeRatesLoading}
      onRefreshExchangeRates={fetchExchangeRates}
      priceRoundingUnit={priceRoundingUnit}
      costBasis={displayCostBasis}
    />
  );

  /**
   * MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 위 상세 계산이 그리는 **숫자 셋**.
   *
   * MI가 슬롯(ReactNode) 안을 읽을 수는 없으므로 값만 따로 내려보낸다. 새
   * 산식은 없다 — 상세 계산이 자기 안에서 돌리던 computeProfitabilityNumbers를
   * 여기서 한 번 더 부를 뿐이고, 입력(원본가 · priceBreakdown · 환율 ·
   * 반올림 단위 · priceOverrideKrw)이 같으므로 결과가 갈릴 수 없다. 상세가
   * 타이핑 중 draft로 잠깐 다른 값을 보이는 것은 "저장 전/후"라는 사실 그대로다
   * (바로 위 recommendedPriceKrw가 같은 이유로 같은 모양을 하고 있다).
   */
  const profitability = useMemo(() => {
    /** 🔵 MI-COST-BASIS-PARITY-01 — 서버가 원가를 확정하지 못했으면 스냅샷 옛 가격으로 이익을 만들지 않는다. */
    if (displayCostBasis.kind === "UNRESOLVED" || displayCostBasis.kind === "LOADING") return null;
    const breakdownInput = product.priceBreakdown ?? DEFAULT_PRICE_BREAKDOWN_INPUT;
    return displayCostBasis.kind === "SERVER"
      ? computeProfitabilityNumbers(
          {
            originalAmount: displayCostBasis.amount,
            originalCurrency: displayCostBasis.currency,
            /** 서버 착지원가와 같은 배송비(권장가와 같은 규칙 · 서버가 모르면 셀러 값). */
            breakdownInput: { ...breakdownInput, shippingKrw: displayCostBasis.shippingKrw ?? breakdownInput.shippingKrw },
            priceResolved: true,
            priceOverrideKrw: product.priceOverrideKrw?.value ?? null,
          },
          displayCostBasis.rates,
          priceRoundingUnit ?? DEFAULT_PRICE_ROUNDING_UNIT,
        )
      : computeProfitabilityNumbers(
          {
            originalAmount: product.price.value.amount,
            originalCurrency: product.price.value.currency,
            breakdownInput,
            priceResolved: isOriginalPriceUsable(product),
            priceOverrideKrw: product.priceOverrideKrw?.value ?? null,
          },
          exchangeRates?.rates,
          priceRoundingUnit ?? DEFAULT_PRICE_ROUNDING_UNIT,
        );
  }, [product, exchangeRates, priceRoundingUnit, displayCostBasis]);

  // N-4.08 STEP6-3/6-4(CPO 지시: "상품정보 = 공통 정보 관리") — "상품정보" 탭
  // 배지용 가벼운 집계. 새 등록 게이트가 아니다 — 실제 등록 차단 여부는 여전히
  // 각 플랫폼의 validate-payload/buildCoupangCompliance가 결정한다. 여기서는
  // 이미 다른 곳에서 검증된 신호(priceValidity — N-3.54, title/images/brand/
  // description 존재 여부)를 재사용해 "커머스 탭에 가기 전에 상품정보 자체가
  // 얼마나 준비됐는지"만 대략 보여준다.
  const commonInfoLevel: ReadinessLevel = useMemo(() => {
    const hasTitle = Boolean(product.title.value.trim());
    const hasImages = product.images.length > 0;
    const priceValid = isOriginalPriceUsable(product);
    if (!hasTitle || !hasImages || !priceValid) return "RED";
    const hasBrand = Boolean(product.brand.value.trim());
    const hasDescription = Boolean(product.description.value.trim() || product.descriptionKo.value.trim());
    if (!hasBrand || !hasDescription) return "YELLOW";
    return "GREEN";
  }, [product]);

  /**
   * MI-FLOW-2(CEO 지시, 2026-09-11) — 오른쪽 Action Center의 "등록 전 확인".
   *
   * 새 판정을 만들지 않는다. 화면 다른 곳이 이미 쓰고 있는 신호를 한 줄씩
   * 옮길 뿐이다: 상품정보(commonInfoLevel과 같은 입력) · 이미지 · 가격
   * (priceValidity, N-3.54) · 옵션 · 채널별 필수정보(mergedReadiness의
   * priorityItems — PlatformPreview/RegistrationStatusBanner와 완전히 같은
   * 데이터) · 가격경쟁력(priceLevel).
   *
   * 이 목록은 등록 게이트가 아니다. 실제 차단은 지금까지와 같이 각 채널의
   * validate-payload/buildCoupangCompliance가 결정한다 — 여기 ✓가 떠 있어도
   * 채널 화면에서 막힐 수 있고, 그 이유는 그 화면이 정확하게 말해준다.
   */
  /**
   * 지금 보고 있는 작업면. stage-focus.ts와 같은 규칙을 쓴다 — 여기서 먼저
   * 선언하는 이유는 actionChecklist가 이 값을 읽어야 하기 때문이다(커머스
   * 탭에서는 MI에서 온 항목을 목록에 넣지 않는다).
   */
  const workSurface: WorkSurface = tab === "source" ? "PRODUCT" : tab === "content" ? "CONTENT" : "CHANNEL";

  const actionChecklist: ChecklistItem[] = (() => {
    const items: ChecklistItem[] = [];
    const hasTitle = Boolean(product.title.value.trim());
    const hasBrand = Boolean(product.brand.value.trim());
    const hasDescription = Boolean(product.description.value.trim() || product.descriptionKo.value.trim());
    items.push({
      key: "product-info",
      label: "상품정보",
      ok: hasTitle && hasBrand && hasDescription,
      detail: !hasTitle ? "상품명 없음" : !hasBrand ? "브랜드 없음" : !hasDescription ? "상세설명 없음" : undefined,
      onClick: () => setTab("source"),
    });
    items.push({
      key: "images",
      label: "이미지",
      ok: product.images.length > 0,
      detail: product.images.length > 0 ? `${product.images.length}장` : "이미지 없음",
      onClick: () => setTab("source"),
    });
    items.push({
      key: "price",
      label: "가격",
      ok: isOriginalPriceUsable(product),
      // N-3.54 — 원본 가격을 못 읽었으면 계산하지 않는다. 그 사실만 옮긴다.
      detail: isOriginalPriceUsable(product) ? undefined : "원본 가격을 확인할 수 없습니다",
      onClick: handleRequestPriceReview,
    });
    // 옵션이 없는 것은 결함이 아니다 — 단일 상품으로 등록된다(PlatformPreview와
    // 같은 문구). "없음"을 ⚠로 표시하면 고칠 것이 없는데 고치라고 하는 셈이다.
    const optionGroupCount = product.optionGroups?.length ?? 0;
    items.push({
      key: "options",
      label: "옵션",
      ok: true,
      detail: optionGroupCount > 0 ? `옵션그룹 ${optionGroupCount}개` : "단일 상품",
      onClick: () => setTab("source"),
    });
    const blocking = Object.values(mergedReadiness).reduce((sum, r) => sum + (r?.priorityItems.length ?? 0), 0);
    items.push({
      key: "required",
      label: "필수정보",
      ok: blocking === 0,
      detail: blocking === 0 ? "확인 완료" : `${blocking}건 확인 필요`,
      onClick: () => setTab(WORKSPACE_PLATFORM_ORDER.find((id) => (mergedReadiness[id]?.priorityItems.length ?? 0) > 0) ?? "source"),
    });
    // N-4.07 — 가격경쟁력은 등록을 막지 않는다(대표님 지시). UNKNOWN은 "부족"이
    // 아니라 "아직 모름"이라 경고로 올리지 않는다.
    //
    // REWORK(CEO 지시, 2026-09-14) — 커머스 탭에서는 이 항목을 목록에 넣지
    // 않는다. MI에서 온 유일한 항목이라(누르면 상품정보 탭의 판단 카드로
    // 데려간다) 커머스 탭에 남겨두면 "MI를 제거했다"가 절반만 참이 된다.
    // 상품정보 화면에서는 지금까지와 똑같이 뜬다.
    if (workSurface !== "CHANNEL" && (priceLevel === "YELLOW" || priceLevel === "RED")) {
      items.push({
        key: "price-competitiveness",
        label: "가격경쟁력",
        ok: false,
        detail:
          (priceLevel === "RED" ? "예상 마진이 낮습니다" : "한국 시장 평균가보다 판매가가 높습니다") +
          " (등록 자체는 가능합니다)",
        onClick: focusMarketVerdict,
      });
    }
    return items;
  })();

  /**
   * UX 2.1(CEO 지시, 2026-09-11) — 화면 전체가 따르는 **단 하나의** 작업 Flow.
   *
   * 여기서 하는 일은 "지금 이미 존재하는 값들을 workflow.ts가 읽을 수 있는
   * 모양으로 옮기는 것"뿐이다. 새 판정도, 새 게이트도, 저장되는 상태도 없다.
   * ①은 이 컴포넌트가 마운트된 시점에 이미 끝나 있고(page.tsx가 수집 중
   * 화면을 따로 보여준다), ②는 패널이 올려보낸 marketSignal, ③은 product,
   * ④는 채널별 등록 상태에서 그대로 나온다.
   */
  const workflow = useMemo(() => {
    // 3층 구조 재정렬(CEO 확정, 2026-09-14) — 여기 있던 categoryVerified 계산이
    // 사라졌다. 상품 수준은 커머스 카테고리 확정 여부를 묻지 않는다(근거는
    // workflow.ts buildRegistrationPreparing의 주석). 카테고리 없는 등록을 막는
    // 게이트는 effectiveListingStatus와 채널별 computeChecklistReadiness에
    // 그대로 남아 있다. 그래서 의존성에서도 categoryMappings가 빠진다 — 카테고리가
    // 바뀌면 mergedReadiness가 먼저 바뀌고, 그 값은 아래에 그대로 들어 있다.
    const hasTitle = Boolean(product.title.value.trim());
    const hasBrand = Boolean(product.brand.value.trim());
    // ④를 잠그는 데 쓰는 "필수 정보"는 **실제로 등록할 수 있는 채널**의 것만 센다.
    // 아직 등록 기능이 없는 채널(SOON)의 잠정 부족 항목까지 세면, 셀러가 고칠
    // 방법이 없는 이유로 흐름이 영원히 멈춘다 — 그 채널들의 부족 항목은
    // 오른쪽 Action Center가 지금처럼 따로 보여준다.
    const registerableBlocking = WORKSPACE_PLATFORM_ORDER.filter((id) => !SOON_PLATFORMS.has(id)).reduce(
      (sum, id) => sum + (mergedReadiness[id]?.priorityItems.length ?? 0),
      0,
    );
    /* N-05 STEP 2 — 목록이 COMMERCE_ORDER 로 바뀌었다. 오른쪽 Action Center 와
       ④ 본문이 **같은 세 채널**을 본다(둘이 다른 목록을 쓰면 「탭에는 없는데
       카드에는 있는」 채널이 생긴다 — 이 화면이 이미 겪은 불일치다). */
    const channels: WorkflowChannel[] = COMMERCE_ORDER.map((id) => ({
      id,
      label: commerceLabel(id),
      availability: !isPlatformCommerce(id)
        ? "AVAILABLE" // 🔴 롯데ON 은 실제 등록이 동작하는 채널이다.
        : !SOON_PLATFORMS.has(id)
          ? "AVAILABLE"
          : id === "smartstore"
            ? "PREVIEW_ONLY"
            : "COMING_SOON",
      // 실제로 마켓에 제출이 끝난 상태만 "등록 완료"다 — READY(화면 표시용
      // 파생값)를 등록 완료로 읽으면 등록하지도 않은 상품이 ✓가 된다.
      registered: isPlatformCommerce(id) ? listingStates[id] === "SUBMITTED" : lotteOnRegistered,
    }));

    return resolveWorkflow({
      collection: {
        running: false,
        percent: 100,
        productReady: true,
        imageCount: product.images.length,
        // 실패한 이미지는 ⚠ 한 줄로만 남긴다 — 흐름 전체를 빨갛게 만들지 않는다.
        failedImageCount: items.filter((item) => item.status === "failed").length,
      },
      // 스냅샷이 아직 저장되기 전이면 판단 패널 자체가 마운트되지 않아 보고가
      // 없다. 그건 "셀러가 아직 확인하지 않았다"가 아니라 "곧 시작된다"이다 —
      // 그 둘을 같은 문장으로 쓰면 아무것도 안 한 셀러에게 안 한 일을 탓하게
      // 된다. notStarted만 걷어내면 ②가 정상적으로 "조회 중"으로 그려진다.
      market:
        marketSignal.notStarted && snapshotId == null ? { ...marketSignal, notStarted: false } : marketSignal,
      /* 🔴 패널이 올려보낸 사실을 그대로 넘긴다 — 여기서 판정하지 않는다. */
      prepare: {
        productInfoOk: hasTitle && hasBrand,
        productInfoMissing: !hasTitle ? "상품명을 확인해주세요" : !hasBrand ? "브랜드를 확인해주세요" : null,
        optionGroupCount: product.optionGroups?.length ?? 0,
        imageCount: product.images.length,
        detailReady: Boolean(product.description.value.trim() || product.descriptionKo.value.trim()),
        // UX 2.5 — 등록 게이트를 새로 만들지 않는다. UNRESOLVED는 이미 어댑터의
        // "판매가격" 검증이 ERROR로 잡고 있는 상태이므로, ③이 ⚠로 보이는 시점과
        // 실제로 등록이 막히는 시점이 정확히 같다(둘 다 같은 함수의 판정이다).
        priceResolved: listingPrice.source !== "UNRESOLVED",
        priceKrw: listingPrice.priceKrw,
        /** 🔵 SELLER-UI-CONSISTENCY-01 ②③ — 말만 고친다(등록가·판정 0). */
        recommendedPriceKrw,
        priceFromUnverifiedCost: displayCostBasis.kind === "UNRESOLVED" && product.priceOverrideKrw == null,
        requiredFieldBlockingCount: registerableBlocking,
      },
      register: { channels },
    });
  }, [
    product,
    items,
    mergedReadiness,
    listingStates,
    lotteOnRegistered,
    marketSignal,
    snapshotId,
    listingPrice,
    recommendedPriceKrw,
    displayCostBasis.kind,
  ]);

  /** 작업 Flow의 항목을 눌렀을 때의 이동. 탭 전환과 스크롤은 이미 있는 경로를 그대로 쓴다. */
  function navigateWorkflow(target: WorkflowNavTarget) {
    if (target === "market") {
      focusMarketVerdict();
      return;
    }
    if (target === "price") {
      handleRequestPriceReview();
      return;
    }
    setTab(target);
  }

  /**
   * UX 2.2(CEO 지시, 2026-09-11) — 상단 Flow의 현재 단계가 본문의 주인공을 정한다.
   *
   * 여기서 단계를 다시 판정하지 않는다(workflow.currentStepKey 그대로) — 무게를
   * 정하는 규칙표도 stage-focus.ts 한 곳에 있다. 이 컴포넌트가 하는 일은
   * "지금 어느 작업면을 보고 있는가"를 얹어주는 것뿐이다.
   */
  /** 끝난 ②를 눌러(또는 요약 카드의 [판단 상세보기]) 판단을 펼쳐 둔 상태.
   * 단계를 ②로 되돌리는 것이 아니다 — 현재 단계는 그대로고 MI만 펼친다. */
  const [marketDetailOpen, setMarketDetailOpen] = useState(false);
  const stageFocus = resolveStageFocus({
    stage: workflow.currentStepKey,
    surface: workSurface,
    marketDetailOpen,
  });
  /**
   * REWORK-2 — 지금 오른쪽 기둥의 주인이 채널 화면인가. 판단은 stage-focus
   * 하나에서만 내린다(여기서 tab을 다시 세지 않는다).
   */
  const channelOwnsPillar = stageFocus.actionCenter.pillar === "CHANNEL_REGISTRATION";

  /* 🔴 WU-149 STEP 1 — 여기 있던 `marketEvidenceVariant` 를 지웠다. 그 값이 고르던
     것은 「원자료 두 패널이 자기 접힘을 갖는가」였고, 그 패널들이 셀러 화면에서
     사라졌으므로 고를 것이 없다(`stageFocus.marketEvidence` 도 같이 사라진다). */

  /** 채널 목록은 한 번만 만든다 — 오른쪽 Action Center와 ④ 본문이 같은 배열을
   * 본다(둘이 각자 만들면 준비 상태가 두 벌 계산되어 서로 다른 말을 한다). */
  const registrationChannels = buildRegistrationChannels({
    /* N-05 STEP 2 — 목록이 COMMERCE_ORDER 하나로 바뀌었다. 그전까지 이 배열에는
       롯데ON 이 «없어서», 오른쪽 「커머스 등록」 카드가 두 채널만 보여줬다. */
    order: COMMERCE_ORDER,
    labelOf: commerceLabel,
    // 🔴 롯데ON 은 준비중이 아니다 — 실제 등록이 동작하는 채널이다.
    isComingSoon: (id) => isPlatformCommerce(id) && SOON_PLATFORMS.has(id),
    isPreviewOnly: (id) => id === "smartstore",
    readiness: mergedReadiness,
  });

  const missingByCommerce = useMemo(() => {
    const out: CommerceMissingByChannel = {};
    for (const id of COMMERCE_ORDER) {
      if (id === LOTTEON_COMMERCE_ID) {
        if (lotteOnMissing.length > 0) out[id] = lotteOnMissing;
        continue;
      }
      const items = mergedReadiness[id]?.priorityItems ?? [];
      if (items.length === 0) continue;
      out[id] = items.map((item) => ({
        commerceId: id,
        key: `${id}:${item.key}`,
        label: item.label,
        sectionId: item.sectionId,
        externalHref: item.externalHref,
        /* N-07-01 2차 — 「확인 필요」와 「입력 필요」를 가른다. 판정은
           classifyMissing 한 곳에서만 하고, 여기서는 이미 있는 근거
           (sourceStatus)를 넘겨줄 뿐이다. */
        kind: classifyMissing(item.sourceItems.map((s) => s.sourceStatus)),
      }));
    }
    return out;
  }, [mergedReadiness, lotteOnMissing]);

  /** 판단을 펼쳐 본다 — 판단 카드는 좁은 Flow 줄에 들어가지 않으므로 본문에서 연다. */
  function openMarketDetail() {
    setMarketDetailOpen(true);
    focusMarketVerdict();
  }

  /** Sprint A-2(Auto Fill) — register 라우트가 등록 시점에만 돌리던
   * buildCoupangCompliance()를 여기서도 그대로 호출해서 "이미 자동으로 채워질
   * 값"을 등록 전에 미리 보여준다. 별도 매칭 로직을 새로 만들지 않는다 — 등록
   * 시점 계산과 다른 결과를 보여주면 그 자체로 CP001과 같은 종류의 신뢰
   * 문제가 된다(하나의 계산만 있어야 한다). variant는 대표로 첫 번째 것만
   * 쓴다 — 사이즈/색상처럼 옵션마다 값이 달라지는 필드는 CategoryRequirementsEditor가
   * source==="OPTION_MATCH"일 때 값을 직접 보여주지 않고 "옵션별로 자동 반영"
   * 안내만 하므로, 여기서 어떤 variant를 대표로 쓰든 최종 등록 결과에는 영향이
   * 없다(실제 등록은 품목마다 buildCoupangItem이 자기 variant로 다시 계산한다). */
  const compliancePreview = useMemo(() => {
    /* P0-KC-03 — 전에는 쿠팡 «탭» 을 열어야만 계산했다. 그러면 다중 등록에서
       쿠팡을 골라도 KC 고시 문구를 보여줄 수 없다(스마트스토어 KC 가 탭을
       열어야만 보였던 것과 같은 구멍). 골랐으면 계산한다. */
    if (!categoryMeta || !listing) return null;
    if (tab !== "coupang" && !selectedCommerces.includes("coupang")) return null;
    return buildCoupangCompliance(
      categoryMeta,
      {
        productName: listing.title,
        contactNumber: defaultContactNumber,
        brand: product.brand.value || undefined,
        material: product.material.value || undefined,
        countryOfOrigin: product.countryOfOrigin.value || undefined,
        color: product.color.value || undefined,
        recommendedAge: product.recommendedAge.value || undefined,
        manufacturer: product.manufacturer.value || undefined,
        careInstructions: product.careInstructions.value || undefined,
        userOverrides: product.categoryFieldOverrides,
        kcExemptionText: coupangKcSettingsText,
        productAgeGroup: resolveProductSignals(product).ageGroup,
      },
      { optionGroups: product.optionGroups, variant: product.variants[0] },
    );
  }, [tab, selectedCommerces, categoryMeta, listing, product, defaultContactNumber, coupangKcSettingsText]);

  /* 🔴 COUPANG-KC-CHILD-CLAIM-01 — 판매자 공통 설정의 KC 문구를 미리보기에도 넣는다. */
  useEffect(() => {
    if (tab !== "coupang" && !selectedCommerces.includes("coupang")) return;
    let cancelled = false;
    fetch("/api/settings/seller-settings")
      .then((res) => res.json())
      .then((data: { ok?: boolean; values?: { kcExemptionText?: string | null } }) => {
        if (!cancelled) setCoupangKcSettingsText(data.values?.kcExemptionText || undefined);
      })
      .catch(() => {
        // 읽지 못하면 코드 기본값으로 보인다 — 등록 라우트도 같은 폴백을 쓴다.
      });
    return () => {
      cancelled = true;
    };
  }, [tab, selectedCommerces]);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * P0-KC-03(CPO 확정, 2026-09-24) — **따져가 대신 적은 문장을 판매자가 본다.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 쿠팡의 KC 관련 고시 칸은 사람이 아무것도 안 하면 따져가
   * 「KC마크 없이 구매대행 가능한 품목」을 넣는다(A-12.3-P0-3). 실제 등록 11건이
   * 전부 이 경로였고, 그 문장을 판매자가 본 적은 «한 번도» 없다.
   *
   * 🔴 값을 바꾸지 않는다. payload 는 한 글자도 그대로다. 바뀌는 것은
   * 「자동 입력 → 자동 등록」이 「자동 입력 → 판매자가 봄 → 등록」이 되는 것뿐이다.
   *
   * 🔴 여기서 KC 면제 여부를 판정하지 «않는다». 어느 칸이 KC 칸인지조차
   * 새로 정하지 않고 빌더의 isComplianceCritical() 을 그대로 쓴다 — 규칙이 두
   * 벌이 되면 등록에는 실리는데 화면에는 안 보이는 칸이 생긴다.
   */
  const coupangKcNotices = useMemo(() => {
    if (!compliancePreview) return [];
    return compliancePreview.noticeResults
      .filter((r) => isComplianceCritical(r.fieldName))
      /* 🔴 KC-COUPANG-04 — `autoFilled` 의 뜻은 「사람이 이 상품에 대해 직접 적지
         않았다」이지 「따져가가 지어냈다」가 아니다. 예전엔 `DEFAULT_VALUE` 하나가
         그 둘을 다 덮고 있었고, 이제 갈렸다. **여기서 한쪽을 빼면 지금 확인을
         요구하던 건이 조용히 사라진다** — 그것을 막는 것이 이번 작업의 규칙이다. */
      .map((r) => ({
        fieldName: r.fieldName,
        value: r.value,
        autoFilled: r.source === "DEFAULT_VALUE" || r.source === "SETTINGS_DEFAULT",
        source: r.source,
      }));
  }, [compliancePreview]);

  const resolvedCategoryFields = useMemo(() => {
    if (!compliancePreview) return undefined;
    const map: Record<string, { value: string; source: ComplianceFieldSource; confidence: number }> = {};
    for (const r of [...compliancePreview.attributeResults, ...compliancePreview.noticeResults]) {
      map[r.fieldName] = { value: r.value, source: r.source, confidence: r.confidence };
    }
    return map;
  }, [compliancePreview]);

  /** Sprint A-3(작업7/8 — Summary가 KC/고시정보까지 반영, Resolver Trace를 등록 전에도
   * 보여주기) — compliancePreview(원시 attributeResults/noticeResults)를 register
   * 라우트와 똑같은 buildComplianceReport()에 통과시켜 점수/등급/근거까지 낸다.
   * 다른 계산을 새로 만들면 등록 시점 결과와 달라질 수 있다(CP001과 같은 위험). */
  const complianceReportPreview = useMemo(() => {
    if (!compliancePreview) return null;
    return buildComplianceReport(compliancePreview.attributeResults, compliancePreview.noticeResults);
  }, [compliancePreview]);

  // Sprint A-3(작업6 — Payload Preview) — CPO 요구사항: "등록 버튼을 누르는 순간
  // 생성하지 않는다. 항상 생성되어 있어야 한다." register/route.ts와 완전히 같은
  // 조립 로직을 재사용하는 /api/coupang/payload-preview를 카테고리가 확정되고
  // 필드가 바뀔 때마다(1.2초 디바운스) 호출해서 최신 payload를 들고 있는다 —
  // 등록 버튼 클릭과 무관하게 항상 최신 상태를 보여준다.
  const [payloadPreview, setPayloadPreview] = useState<{
    payload: CoupangPayload;
    complianceReport: ComplianceReport;
  } | null>(null);
  const [payloadPreviewUnavailableReason, setPayloadPreviewUnavailableReason] = useState<string | null>(null);

  // 카테고리가 아직 확정 안 됐거나 쿠팡 탭이 아니면 새로 요청할 것도 없다 — 이때
  // stale한 이전 payload를 지우는 setState는 여기서 하지 않는다(effect 본문
  // 안에서 곧바로 setState하면 react-hooks/set-state-in-effect가 캐스케이딩
  // 렌더 경고를 낸다). 대신 아래 렌더 시점에 같은 조건으로 null을 넘긴다 —
  // "언제 숨길지"는 파생 값 계산이지 effect의 일이 아니다.
  const payloadPreviewEligible = tab === "coupang" && !!listing && isVerifiedCategorySelected(listing.category);

  useEffect(() => {
    if (!payloadPreviewEligible || !listing) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/coupang/payload-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product, listing }),
        signal: controller.signal,
      })
        .then((res) => res.json())
        .then(
          (data: {
            payload?: CoupangPayload;
            complianceReport?: ComplianceReport;
            reason?: string;
            error?: string;
          }) => {
            if (data.payload && data.complianceReport) {
              setPayloadPreview({ payload: data.payload, complianceReport: data.complianceReport });
              setPayloadPreviewUnavailableReason(null);
            } else {
              setPayloadPreview(null);
              setPayloadPreviewUnavailableReason(
                /* 🔴 PHASE 3 — `SELLER_SETTINGS_UNAVAILABLE` 이 마지막 폴백으로
                   떨어져 「Payload를 생성하지 못했습니다」가 됐다. 그것은 조립
                   실패가 «아니고» 판매자 정보 «읽기» 실패다 — 셀러가 상품
                   데이터를 고치러 가게 만드는 문구였다. */
                data.reason === "NOT_CONFIGURED"
                  ? "쿠팡 인증 정보가 설정되어 있지 않습니다."
                  : data.reason === "NO_SELLER_PROFILE"
                    ? "배송 프로필이 아직 없습니다 — 설정 페이지에서 먼저 만들어주세요."
                    : data.reason === "SELLER_SETTINGS_UNAVAILABLE"
                      ? `${SELLER_SETTINGS_UNAVAILABLE_MESSAGE} ${SELLER_SETTINGS_UNAVAILABLE_RESOLUTION}`
                      : (data.error ?? "Payload를 생성하지 못했습니다."),
              );
            }
          },
        )
        .catch(() => {
          // AbortError(다음 입력이 이전 요청을 취소한 경우)는 조용히 무시한다 —
          // 진짜 실패가 아니라 디바운스가 의도한 동작이다.
        });
    }, 1200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [payloadPreviewEligible, product, listing]);

  /** 쿠팡 카테고리 추천(자동매칭) API를 호출해서 실제 쿠팡 숫자 코드를 후보로
   * 보여준다 — CartPilot 내부 AI 추천(categoryCandidates)과는 완전히 다른 코드
   * 체계이므로 별도 state로 관리하고, isVerifiedPlatformCode: true로 표시해서
   * 사용자가 "이건 실제 쿠팡 코드"라는 걸 구분할 수 있게 한다. */
  async function fetchCoupangCategoryRecommendation(searchQuery?: string) {
    if (!listing) return;
    setCoupangCategoryFetching(true);
    // Sprint A-2.5(Category Resolver 2.0) — CPO 지시: "Predict API 중심 →
    // CartPilot Resolver 중심"으로 뒤집는다. predict API는 상품명 텍스트만 보고
    // 추측해서, 원본 사이트 자체 분류(breadcrumb/JSON-LD category/URL 경로)나
    // 브랜드(Kids Brand 목록)에 이미 있는 신호를 놓치면 성인/여성 쪽으로
    // 잘못 추측하는 게 실측으로 반복 확인됐다(Veja 스니커즈→여성스니커즈,
    // Eastpak 백팩→여성백팩). resolveProductSignals()가 CartPilot이 이미
    // 갖고 있는 신호를 전부 모아 먼저 판단하고, 그 판단으로 predict API에
    // 보내는 질의문을 보정한다 — 사용자가 직접 검색어를 입력했으면(searchQuery)
    // 이미 사람이 확정한 의도라 보정하지 않는다.
    const signals = resolveProductSignals(product);
    const baseQuery = searchQuery?.trim() || listing.title;
    const isUserQuery = !!searchQuery?.trim();
    const biasedQuery = buildResolverBiasedQuery(signals, baseQuery, isUserQuery);
    const evidenceLines = isUserQuery
      ? ["사용자가 직접 검색어를 입력함 — 자동 신호 보정 건너뜀"]
      : signals.evidence.length > 0
        ? signals.evidence.map((e) => `✓ ${e.label}`)
        : ["신호 없음 — 원본 상품명 그대로 질의"];
    // CPO 요구사항: Trace Log 형식(Breadcrumb → Kids → Brand → Kids Brand →
    // Product Type → T-shirt → Predict API → 여아 티셔츠 → Verified → 코드).
    setCategoryTraceLog((prev) => [
      ...prev,
      `Resolver 판단: 연령대=${signals.ageGroup} / 성별=${signals.gender} / 상품유형=${signals.productType ?? "미상"}`,
      ...evidenceLines,
      `→ Predict API 질의="${biasedQuery}"`,
    ]);
    try {
      const res = await fetch("/api/coupang/category-recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: biasedQuery,
          brand: listing.brand,
          signals,
          ruleBasedNames: ruleBasedQueryNames,
        }),
      });
      const data = (await res.json()) as {
        decision?: "AUTO_SELECT" | "RECOMMEND" | "REJECT";
        best?: { categoryCode: number; categoryName: string; score: number; reason: string } | null;
        candidates?: {
          categoryCode: number;
          categoryName: string;
          /** N-3.1 — root부터 leaf까지 전체 이름 경로. */
          path?: string[];
          /** N-3.1 — 각 노드의 실제 id를 포함한 계층(조회 가능했을 때만). */
          hierarchy?: CommerceCategoryPathResult;
          query: string;
          score: number;
          reason: string;
          conflict: boolean;
          /** A-12.3-P0-2 — category-meta 조회로 실제 존재(등록 가능한 리프
           * 카테고리)까지 확인됐는지. false면 predict가 코드를 줬을 뿐 등록
           * 시점에 거부될 수 있다는 뜻이라 "바로 등록 가능"으로 올리지 않는다. */
          metaVerified?: boolean;
        }[];
      };
      // Sprint A-5(Category Resolver 3.0) — CPO 지시: "말이 안 되면 Reject."
      // Top5 후보 비교를 Trace Log(사람이 읽는 텍스트 목록)에도 그대로
      // 노출한다 — CPO 예시 형식("1위 Coffee 22% ×, 2위 침구 94% ○")을 따른다.
      const candidateLines = (data.candidates ?? []).map(
        (c, i) =>
          `  ${i + 1}위 "${c.categoryName}"(코드 ${c.categoryCode}) — 유사도 ${c.score}% ${c.conflict ? "✗" : "○"}${c.metaVerified === false ? " · 실존 확인 안 됨" : ""} — ${c.reason}`,
      );
      // A-12.3-P0-4(CPO 3차 지시 — regression 수정) — 검색(isUserQuery)과
      // 자동추천은 서로 다른 state에 쓴다. 결과가 REJECT거나 candidates가
      // 0개여도 반드시 setState를 호출해서(빈 배열이라도) "시도했다"는
      // 사실이 남게 한다 — 그래야 화면이 "결과 없음" 메시지를 보여줄 수
      // 있다(이전엔 이 경로에서 아무 것도 안 하고 조용히 끝나서 검색
      // 버튼을 눌러도 화면이 그대로였다).
      const setCandidates = isUserQuery ? setCoupangSearchCandidates : setCoupangApiCandidates;
      /* 🔵 CATEGORY-CACHE-NETWORK-01 — 연결 실패는 「상품과 맞지 않아 추천하지 않음」(REJECT)이
         아니다. 아래 catch 와 같은 «결과 없음» 으로 보낸다. */
      if ((data as { status?: string }).status === "NETWORK_ERROR") {
        throw new Error("NETWORK_ERROR");
      }
      if (isUserQuery) setCoupangSearchAttempted(true);
      else setCoupangRecommendAttempted(true);

      if (data.decision === "REJECT" || !data.candidates || data.candidates.length === 0) {
        setCandidates([]);
        if (!isUserQuery) {
          setCoupangResolverDecision({
            decision: "REJECT",
            score: data.best?.score ?? 0,
            reason: data.best?.reason,
            rejectedCandidates: (data.candidates ?? []).slice(0, 3).map((c) => ({
              categoryName: c.categoryName,
              categoryCode: c.categoryCode,
              score: c.score,
              reason: c.reason,
            })),
          });
        }
        setCategoryTraceLog((prev) => [
          ...prev,
          `→ Resolver 3.0 판정: REJECT${isUserQuery ? "(검색)" : ""} — 예측 결과가 상품유형과 명백히 다르거나, 실제 등록 가능한 카테고리로 확인되지 않았습니다.`,
          ...candidateLines,
        ]);
      } else {
        if (!isUserQuery) setCoupangResolverDecision({ decision: data.decision ?? "RECOMMEND", score: data.best!.score });
        // A-12.3-P0-2(CPO 지시: "① 쿠팡 API 추천이 순위 리스트로 보여야
        // 한다") — best 하나만이 아니라 candidates 전부를 후보로 올린다.
        // 실존 검증(metaVerified)을 통과한 것만 "바로 등록 가능"(①) 배지를
        // 받는다 — 통과 못 한 건 CategoryRecommendationPanel의 다른
        // 버킷(②/③)으로 자연히 내려간다.
        setCandidates(
          data.candidates.map((c) => ({
            id: String(c.categoryCode),
            name: c.categoryName,
            // N-3.1 — leaf 이름 하나가 아니라 트리에서 나온 전체 경로. 혹시
            // 경로 복원이 안 됐으면(트리 조회 실패 등) leaf 이름만이라도
            // 보여준다(빈 배열보다 낫다) — 추측으로 중간 단계를 채우지 않는다.
            path: c.path && c.path.length > 0 ? c.path : [c.categoryName],
            hierarchy: c.hierarchy,
            platform: "coupang",
            confidence: c.score / 100,
            reason: [
              ...evidenceLines,
              `✓ Predict API: "${c.categoryName}"(코드 ${c.categoryCode}, 유사도 ${c.score}%) — 등록 전 최종 확인이 필요합니다.`,
              c.metaVerified === false
                ? "⚠ 쿠팡 카테고리 메타 조회에서 존재가 확인되지 않았습니다 — 실제 등록 시 거부될 수 있습니다."
                : "✓ 쿠팡 카테고리 메타 조회로 실제 존재/등록 가능이 확인됐습니다.",
            ],
            source: "ai",
            isVerifiedPlatformCode: c.metaVerified === true,
          })),
        );
        setCategoryTraceLog((prev) => [
          ...prev,
          `→ Resolver 3.0 판정: ${data.decision}${isUserQuery ? "(검색)" : ""}(유사도 ${data.best!.score}%) — "${data.best!.categoryName}" (코드 ${data.best!.categoryCode})`,
          ...candidateLines,
        ]);
      }
    } catch {
      // A-12.3-P0-4(CPO 3차 지시) — 이전엔 catch에서 아무것도 안 해서 실패해도
      // 화면이 조용히 그대로였다("검색 버튼만 있고 아무 결과도 안 나온다"는
      // CPO 지적의 실제 원인 중 하나). 실패도 "시도했다"로 기록해서 화면이
      // 명시적인 에러/빈 상태 메시지를 보여줄 수 있게 한다.
      if (isUserQuery) {
        setCoupangSearchAttempted(true);
        setCoupangSearchCandidates([]);
      } else {
        setCoupangRecommendAttempted(true);
      }
    } finally {
      setCoupangCategoryFetching(false);
    }
  }

  /** A-12.3-P0-4(CPO 3차 지시 — regression 수정: "AI 추천 → 항상 표시") —
   * 지금까지 "쿠팡 API로 카테고리 확인"은 사용자가 버튼을 직접 눌러야만
   * 실행됐다(이 자체가 처음부터 있던 설계였다 — 최근 회귀와는 별개). CPO가
   * 원하는 흐름은 AI 추천이 사람 개입 없이 자동으로 나타나는 것이라, 쿠팡
   * 탭에 들어오면 한 번 자동으로 호출한다. sourceUrl이 바뀌면(새 상품)
   * 다시 자동 호출되도록 ref로 마지막에 자동 호출한 상품을 기억한다 —
   * 그 외의 리렌더/재선택에서는 재호출하지 않는다(무한 루프 방지, 또한
   * 이미 쿠팡 API를 여러 번 두드린 뒤라 불필요한 재호출로 레이트리밋을
   * 더 태우지 않기 위함).
   */
  const autoFetchedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (tab !== "coupang" || !listing) return;
    // P-13C-2 STEP3-B-4(CPO 승인, 2026-08-31) — page.tsx가 스냅샷 최초 저장
    // 시점에 이미 백그라운드로 확보해둔 categoryRecommendationCache가 있으면
    // 그 값을 그대로 화면에 반영하고 API를 다시 호출하지 않는다. 이 캐시는
    // product 객체 안에 있으므로 다른 상품으로 바뀌면(재크롤링으로 product가
    // 완전히 새 객체로 교체됨) 자동으로 함께 사라진다 — 여기서 별도
    // sourceUrlKey 비교가 필요 없다(신뢰 판단 자체는 서버의
    // /api/snapshots/[id]/category-recommendation 라우트가 이미 정규화된
    // 키로 검증해서 저장한 값이다).
    const cacheAction = resolveCategoryCacheAction(product.categoryRecommendationCache, categoryCachePriming);
    if (cacheAction.kind === "waiting") {
      // P-13C-2 NEXT Sprint 2(CPO 지시, 2026-09-01) — page.tsx가 백그라운드로
      // 캐시를 확보하는 중. 여기서 ref를 잠그면 안 된다 — 잠그면 캐시가 곧
      // 도착해도 이 effect가 다시 평가되지 않아 "캐시 없음"으로 오판한 채
      // 굳어버린다(실측 재현된 레이스 — STEP3-B-UI 1차 수정으로는 못 닫힘).
      return;
    }
    const key = product.sourceUrl;
    if (autoFetchedForRef.current === key) return;
    autoFetchedForRef.current = key;

    if (cacheAction.kind === "hydrate") {
      setCoupangApiCandidates(cacheAction.candidates);
      if (cacheAction.resolverDecision) {
        setCoupangResolverDecision(cacheAction.resolverDecision);
      }
      setCoupangRecommendAttempted(true);
      setCategoryTraceLog((prev) => [...prev, cacheAction.traceLine]);
      return;
    }
    if (cacheAction.kind === "pending") {
      // 백그라운드 조회가 아직 진행 중 — 자동 재호출하지 않는다(동시 호출 방지).
      setCategoryTraceLog((prev) => [...prev, cacheAction.traceLine]);
      return;
    }
    if (cacheAction.kind === "failed") {
      // 자동 재시도 금지 — 사용자가 아래에서 직접 검색해야 한다.
      setCoupangRecommendAttempted(true);
      setCategoryTraceLog((prev) => [...prev, cacheAction.traceLine]);
      return;
    }

    void fetchCoupangCategoryRecommendation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, listing, product.sourceUrl, product.categoryRecommendationCache, categoryCachePriming]);

  /**
   * REWORK-10 A(CEO 지시, 2026-09-15) — **제조사 · 전 채널 공통 resolver.**
   *
   * 🔴 탭에 걸리지 않는다. 아래 smartStoreValidation/smartStoreResolved는
   * `tab === "smartstore"`일 때만 도는데, 지금까지 화면의 제조사 안내가 그
   * 결과(naverResolved)만 보고 있어서 쿠팡 탭은 브랜드 프로필이 제조사를
   * 채워 주는 상품에서도 "⚠ 제조사 정보가 없습니다"를 띄웠다(CEO 실측).
   * 이 값은 상품(브랜드명)에만 걸리고, 세 채널에 **같은 객체**로 내려간다.
   */
  const manufacturerResolution = useManufacturerResolution(
    product.manufacturer.value,
    product.brand.value,
  );

  /**
   * N-3.27(CPO 지시: "Readiness ↔ 실제 Payload Validation 단일화") — SmartStore
   * register route(/api/smartstore/register)가 실제 POST 직전 최종 게이트로
   * 쓰는 것과 완전히 같은 buildNaverProductPayload + validateNaverPayload를
   * 여기서도 호출한다. NaverPayloadPreview.tsx가 자기 화면(Payload Preview/
   * Final Validation 섹션)을 위해 이미 하는 것과 같은 조회(/api/naver/resolve)+
   * 계산이다 — 새 검증 규칙을 만들지 않고, 같은 함수를 RegistrationReadinessCard
   * 몫으로 한 번 더 호출할 뿐이다(두 곳 다 순수함수라 같은 입력이면 항상 같은
   * 결과를 낸다 — 계산이 어긋날 위험이 없다). 카테고리가 아직 확정 안 됐어도
   * leafCategoryId=""로 조회해서(카테고리 외 필드 상태라도) 결과를 보여준다.
   */

  const [smartStoreValidation, setSmartStoreValidation] = useState<NaverPayloadValidationResult | null>(null);
  // N-3.73 STEP7(사용자 지시: "Payload Preview가 별도의 임의 BLOCKED 판정을
  // 만들지 못하게 한다") — NaverPayloadPreview.tsx가 지금까지 이 effect와는
  // 완전히 별개로 자기만의 /api/naver/resolve를 또 호출하고 있었다(같은
  // validateNaverPayload 함수를 쓰지만, 입력 데이터 자체가 서로 다른 네트워크
  // 왕복에서 나온다 — Fixie 프록시처럼 외부 요인이 한쪽만 실패하면 두 화면이
  // 진짜로 다른 결과를 보여줄 수 있었다). 게다가 NaverPayloadPreview는
  // leafCategoryId를 isVerifiedPlatformCode만으로 판정해(isVerifiedCategorySelected
  // 미적용) — AI가 추천만 하고 사용자가 아직 확정하지 않은 카테고리도 "확정됨"으로
  // 취급하는, N-3.65가 이미 경고했던 것과 같은 종류의 버그가 있었다. 이제
  // resolve 결과(data)를 여기 하나에만 저장하고 NaverPayloadPreview는 이 값을
  // prop으로 받기만 한다 — fetch 지점이 하나면 입력 데이터가 갈라질 수 없다.
  const [smartStoreResolved, setSmartStoreResolved] = useState<NaverResolveResponse | null>(null);
  /**
   * P0-CHANNEL-03 F-14-3 — 「보낼 payload」 그 자체.
   *
   * 🔴 지금까지 이 effect 는 payload 를 만들어 검증만 하고 «버렸다». 수정 화면의
   * 초안은 그 payload 에서 나오므로(CEO 확정: product·listing 이 아니라 보낼
   * payload 를 투영한다 — 상품명 파생 규칙이 화면과 전송을 갈라 놓는다) 여기서
   * 같이 들고 있는다. 같은 자리에서 만든 «같은» payload 라, 화면이 보여주는
   * 값과 실제로 나가는 값이 어긋날 수 없다.
   *
   * 🔴 계산이 실패하면 null 로 «비운다». 옛 payload 를 남겨 두면 지금 화면과
   * 다른 값을 「보낼 값」이라고 보여준다.
   */
  const [smartStorePayload, setSmartStorePayload] = useState<NaverProductRegistrationPayload | null>(null);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * P0-CHANNEL-03 F-14-3 — 「등록된 상품을 불러와 고친다」.
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 기준값은 채널에서 «방금» 읽은 것이다. 자동으로 읽지 않는다 — 셀러가
   * 「불러오기」를 누를 때만 외부 GET 이 나간다(화면을 열기만 해도 판매자
   * 계정으로 요청이 나가면, 무엇이 언제 나갔는지 아무도 모른다).
   *
   * 🔴 `basePayload` 는 «불러온 순간» 의 payload 다. 대조할 수 없는 축(대표이미지
   * 교체 등)에서 셀러가 이번에 고쳤는지를 이것과 비교해 안다 — 채널 값과의
   * 비교가 아니라 «우리 화면에서 달라졌는가» 다.
   */
  /* 🔴 COUPANG-UPDATE-WIRE-01 Phase 3 D — **채널마다 「보낼 값」의 출처가 다르다.**
     두 채널을 한 모양으로 억지로 합치지 않는다:
       SmartStore  Master 재생성 payload 가 곧 보낼 값 → `basePayload` 로 대조
       Coupang     보낼 전문은 «서버가» GET baseline 에서 만든다 → 화면은 중립
                   통화만 다루고, 「이번에 고쳤는가」는 `baseTitle` 로 안다
     🔴 화면이 쿠팡 전문을 만들지 «않는» 것이 요점이다. 만들 수 있게 두면
     그것이 PUT 되는 길이 생긴다(CPO 최우선 금지). */
  const [channelEdit, setChannelEdit] = useState<{
    commerceId: CommerceId;
    model: ChannelEditModel;
    /** SmartStore 전용 — 불러온 순간의 payload. 🔴 쿠팡에는 없다(null). */
    basePayload: NaverProductRegistrationPayload | null;
    /** 쿠팡 전용 — 불러온 순간의 Master 상품명. 🔴 SmartStore 에는 없다(null). */
    baseTitle: string | null;
  } | null>(null);
  const [channelEditLoading, setChannelEditLoading] = useState(false);
  const [channelEditNote, setChannelEditNote] = useState<string | null>(null);

  const loadChannelEdit = useCallback(async () => {
    /* 🔴 어느 채널의 수정 화면인지는 «지금 보고 있는 탭» 이 정한다. 상태에
       박아 두면 탭을 옮겨도 옛 채널의 기준값이 남는다. */
    const commerceId: CommerceId = tab === "coupang" ? "coupang" : "smartstore";
    /* 🔴 SmartStore 만 payload 가 있어야 한다. 기준값만 있고 「보낼 값」이 없으면
       화면이 대조를 못 하고, 그 상태의 수정 버튼은 근거 없이 열린다.
       🔴 쿠팡은 이 조건이 «없다» — 보낼 전문을 화면이 만들지 않기 때문이다. */
    if (commerceId === "smartstore" && !smartStorePayload) {
      setChannelEditNote("등록 정보를 계산하는 중입니다. 잠시 뒤 다시 눌러주세요.");
      return;
    }
    setChannelEditLoading(true);
    setChannelEditNote(null);
    try {
      const response = await fetch(
        `/api/${commerceId}/registered-product?snapshotId=${encodeURIComponent(snapshotId ?? "")}`,
      );
      const data = (await response.json()) as
        | { ok: true; model: ChannelEditModel }
        /* 🔴 `error` 도 읽는다. 권한 게이트(requireRegistrationAccess)는 «error»
           키로 사유를 주고, 이 라우트는 «message» 로 준다. message 만 읽으면
           「등록 권한이 설정되지 않았습니다」처럼 «해결 방법이 분명한» 사유가
           「읽지 못했습니다」로 뭉개진다 — 아는 이유를 모른다고 말하지 않는다. */
        | { ok: false; message?: string; error?: string };
      if (!data.ok) {
        /* 🔴 실패를 빈 화면으로 만들지 않는다. 읽지 못했다는 «사실» 을 말한다. */
        setChannelEdit(null);
        setChannelEditNote(data.message ?? data.error ?? "지금 등록된 내용을 읽지 못했습니다.");
        return;
      }
      setChannelEdit({
        commerceId,
        model: data.model,
        basePayload: commerceId === "smartstore" ? smartStorePayload : null,
        /* 🔴 쿠팡의 기준점은 «불러온 순간의 Master 상품명» 이다. 채널 값과
           비교하는 것이 아니라 「우리 화면에서 달라졌는가」를 보는 것이고,
           그 의미는 SmartStore 의 `basePayload` 와 정확히 같다. */
        baseTitle: commerceId === "coupang" ? (listing?.title ?? "") : null,
      });
    } catch (error) {
      setChannelEdit(null);
      setChannelEditNote(
        error instanceof Error
          ? `지금 등록된 내용을 읽지 못했습니다: ${error.message}`
          : "지금 등록된 내용을 읽지 못했습니다.",
      );
    } finally {
      setChannelEditLoading(false);
    }
  }, [smartStorePayload, snapshotId, tab, listing]);

  /**
   * P0-CHANNEL-03 F-14-5 — 좌측 Editor 와 우측 Summary 가 보는 «그 값».
   *
   * 🔴 한 번만 만든다. 두 화면이 각자 투영하면 한쪽만 옛 payload 를 쥔 순간이
   * 생기고, 그때 왼쪽과 오른쪽이 다른 변경을 말한다.
   */
  const channelEditInput = useMemo(() => {
    if (!channelEdit) return null;
    /* ══════════════════════════════════════════════════════════════════════
       🔴 쿠팡 — 화면은 «중립 통화» 만 다룬다.

       보낼 전문은 서버가 GET baseline 에서 만든다. 여기서 쿠팡 payload 를
       조립하면 그것이 PUT 되는 길이 열린다(CPO 최우선 금지). 그래서 이 갈래는
       상품명 «하나» 만 다루고, 나머지 축은 `channelEditDraft` 가 기준값
       (지금 등록된 값) 그대로 채운다 — 변경으로 잡히지 않는다.
    ══════════════════════════════════════════════════════════════════════ */
    if (channelEdit.commerceId === "coupang") {
      const title = listing?.title ?? channelEdit.baseTitle ?? "";
      /* 🔴 「고쳤다」의 기준은 «수정 화면을 연 뒤» 다 — SmartStore 와 같은 규칙.
         채널 값과 비교하지 않는다(그러면 고치지도 않은 것이 변경으로 뜬다). */
      const edited: EditableField[] =
        channelEdit.baseTitle !== null && title !== channelEdit.baseTitle ? ["name"] : [];
      const outgoing: ChannelFieldValues = { name: title };
      return {
        edited,
        draft: channelEditDraft(channelEdit.model, outgoing, edited),
        touched: blindTouchSignals(edited),
      };
    }
    /* 🔴 SmartStore — 기존 Production 검증 경로 그대로다. 한 줄도 바꾸지 않는다. */
    if (!channelEdit.basePayload) return null;
    /* 🔴 지금 payload 가 없으면 «불러온 순간의 것» 으로 돌아간다 — 계산이
       도는 동안 초안을 비우면 화면이 「전부 사라집니다」로 보인다. */
    const current = smartStorePayload ?? channelEdit.basePayload;
    /* ══════════════════════════════════════════════════════════════════════
       P0-CHANNEL-03 F-14-7 — 🔴 「고쳤다」의 기준은 «수정 화면을 연 뒤» 다.

       예전에는 payload 를 그대로 초안으로 썼다. 그 안에는 셀러가 건드린 적 없는
       Master 값이 전부 들어 있어(재고 999 · 상세설명 1835자), 채널 값과 대조하면
       그것이 몽땅 「변경사항」이 됐다 — 상품명 하나 고친 셀러에게 3건이 떴다.
    ══════════════════════════════════════════════════════════════════════ */
    /* 🔴 「무엇을 고쳤는가」는 어댑터가 자기 payload 를 보고 답한다. Core 는
       그 목록으로 초안을 만들고, 대조 불가 축만 「손댔다」 신호로 추린다. */
    const edited = smartStoreEditAdapter.editedFields(channelEdit.basePayload, current);
    return {
      edited,
      draft: channelEditDraft(channelEdit.model, smartStoreEditAdapter.projectOutgoing(current), edited),
      touched: blindTouchSignals(edited),
    };
  }, [channelEdit, smartStorePayload, listing]);
  // N-3.72(CEO/사용자 지시: "0%는 값이 없어서가 아니라 검증이 아직 안 끝나서인
  // 경우가 있다 — 계산 중과 실패를 구분하라") — 이전에는 이 effect가 값을
  // 계산하기 전까지 smartStoreValidation이 계속 null이었고, readiness.ts의
  // computeNaverPayloadReadiness(null)은 그 null을 "확인 안 됨"으로 취급해
  // 곧바로 0%/BLOCKED처럼 보이는 필수항목 하나로 채웠다 — "아직 계산 중"과
  // "계산했는데 정말 막혔다"가 화면에서 구분이 안 됐다. 이 플래그로 그 둘을
  // 분리한다(readiness.ts의 판정 로직 자체는 바꾸지 않는다 — 카드가 loading일
  // 때는 그 판정 결과를 아예 보여주지 않고 "계산 중"으로 대체한다).
  const [smartStoreValidationLoading, setSmartStoreValidationLoading] = useState(false);
  // N-3.73 STEP1/2(사용자 지시: "0%가 A.아직 안 끝남/B.실패/C.진짜 0% 중
  // 어느 것인지 분리하라, ERROR를 0%로 표현하지 않는다") — N-3.72는 로딩과
  // "계산된 결과"만 구분했다. 그런데 data.status !== "OK"(예: AUTH_FAILED —
  // 지금 실제로 Fixie 프록시 장애 때 재현됨) 또는 catch의 진짜 예외도 결국
  // smartStoreValidation=null로 귀결돼 readiness.ts가 이걸 "카테고리 미확정"
  // 같은 진짜 MISSING 상태와 구분 없이 똑같은 0%/"Payload 검증 결과 확인
  // 중"으로 보여줬다 — 로딩은 끝났는데 사실은 실패였다는 걸 사용자가 알 방법이
  // 없었다. 이 메시지가 있으면(loading=false && error 있음) 카드가 아예 다른
  // ERROR 화면(퍼센트 없이 "확인 실패" + 다시 확인 버튼)을 보여준다.
  const [smartStoreValidationError, setSmartStoreValidationError] = useState<string | null>(null);
  // "다시 확인" 버튼이 이 값을 증가시켜 effect를 재실행시킨다 — product/listing이
  // 안 바뀌어도 사용자가 재시도를 요청할 수 있어야 한다(외부 요인 — 지금의
  // Fixie 프록시 장애 같은 — 은 코드 상태가 아니라 시간이 지나야 풀린다).
  const [smartStoreValidationRetryTick, setSmartStoreValidationRetryTick] = useState(0);
  const retrySmartStoreValidation = () => setSmartStoreValidationRetryTick((t) => t + 1);
  // Coupang payloadPreview effect(위)와 같은 이유로 이 조건일 때 effect 본문
  // 안에서 곧바로 setState하지 않는다(react-hooks/set-state-in-effect 경고,
  // cascading render 방지) — 대신 아래 렌더 시점에 같은 조건으로 null을
  // 넘긴다("언제 숨길지"는 파생 값 계산이지 effect의 일이 아니다).
  const smartStoreValidationEligible = tab === "smartstore" && !!listing;
  useEffect(() => {
    if (!smartStoreValidationEligible || !listing) return;
    setSmartStoreValidationLoading(true);
    setSmartStoreValidationError(null);
    // N-3.65(CPO 경고 재발 — category-field.ts 주석의 "SaaS-UX 개편 때 3곳에서
    // 재발" 다음 사례) — isVerifiedPlatformCode만 보고 state(SELECTED/CONFIRMED)를
    // 빼먹으면 AI가 추천만 하고 사용자가 아직 확인하지 않은 카테고리로도
    // Readiness가 100%를 보여준다("등록 준비 완료"인데 실제로는 카테고리조차
    // 확정 안 된 상태) — isVerifiedCategorySelected()로 통일한다.
    const leafCategoryId =
      isVerifiedCategorySelected(listing.category) &&
      listing.category.candidate?.platform === "smartstore"
        ? listing.category.candidate.id
        : "";
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (leafCategoryId) params.set("categoryId", leafCategoryId);
      if (product.countryOfOrigin.value) params.set("countryOfOrigin", product.countryOfOrigin.value);
      if (product.brand.value) params.set("brand", product.brand.value);
      const query = params.toString() ? `?${params.toString()}` : "";
      fetch(`/api/naver/resolve${query}`, { signal: controller.signal })
        .then((res) => res.json())
        .then((raw: unknown) => {
          // N-3.73 STEP1 — status!=="OK" 응답(NOT_CONFIGURED/AUTH_FAILED)은
          // NaverResolveResponse(OK 전용 shape)와 구조가 다르다(message
          // 필드가 그때만 존재) — 런타임에서 안전하게 좁혀 쓴다.
          const data = raw as NaverResolveResponse & { message?: string };
          if (data.status !== "OK") {
            // N-3.72 — 여기서도 조회 자체는 끝났다(로딩은 아니다) — 그저
            // 결과가 없을 뿐이다. loading을 꺼야 카드가 "계산 중"이 아니라
            // 실제 이유(카테고리 미확정 등, readiness.ts가 null을 그렇게
            // 취급한다)를 보여준다.
            //
            // N-3.73 STEP1(사용자 지시: "ERROR를 0%로 표현하지 않는다") —
            // 다만 AUTH_FAILED(네이버 연결 자체가 실패 — 지금 Fixie 프록시
            // 장애로 실제 재현됨)는 "카테고리를 아직 안 골랐다"와 근본적으로
            // 다르다. 후자는 사용자가 뭔가 더 입력하면 스스로 풀리지만,
            // 전자는 사용자가 아무리 값을 채워도 절대 안 풀린다(외부 인프라
            // 문제라서). 이 둘을 구분해서 AUTH_FAILED일 때만 별도 ERROR
            // 문구를 보여준다 — NOT_CONFIGURED(네이버 계정 자체 미설정)는
            // 기존처럼 "아직 값이 없다"로 두고 별도 경고를 얹지 않는다(이미
            // Settings 게이트가 그 경우를 안내한다).
            setSmartStoreValidation(null);
            setSmartStoreResolved(null);
            /* 🔴 F-14-3 — payload 도 «비운다». 남겨 두면 수정 화면이 지금 화면과
               다른 값을 「보낼 값」이라고 보여준다. */
            setSmartStorePayload(null);
            /* ══ SELLER-UX-FINAL PHASE 3 (CEO 지시 2026-10-03) ══════════════
               🔴 `AUTH_FAILED` «만» 문구를 만들고 나머지는 null 로 떨어뜨리고
               있었다. 그래서 「판매자 정보를 읽지 못했다」(DB 장애)일 때 화면이
               **아무 말도 하지 않았다** — readiness 가 갱신되지 않는 이유를
               셀러가 알 길이 없었다.

               🔴 서버는 이미 넷을 갈라 돌려준다(resolve-context.ts:51-57).
               새 상태를 만들지 않고 그 구분을 화면에 그대로 옮긴다.

               🔴 `SELLER_SETTINGS_UNAVAILABLE` 은 「설정이 비었다」가 아니라
               「읽지 못했다」다(seller-settings.ts:91-98 — *「이 둘을 같게
               취급하면 DB 장애가 「설정이 비었네」로 둔갑한다」*). 그래서
               「설정을 채우세요」라고 말하지 «않고» 재시도를 안내한다. */
            setSmartStoreValidationError(
              data.status === "AUTH_FAILED"
                ? `네이버 연결에 실패했습니다: ${data.message}`
                : data.status === "SELLER_SETTINGS_UNAVAILABLE"
                  ? `${data.message} ${SELLER_SETTINGS_UNAVAILABLE_RESOLUTION}`
                  : data.status === "NOT_CONFIGURED"
                    ? `${data.message} 설정 > 커머스 계정 관리에서 네이버 인증 정보를 먼저 등록해 주세요.`
                    : null,
            );
            setSmartStoreValidationLoading(false);
            return;
          }
          const releaseAddressBookNo = data.address.releaseAddressBookNo;
          const refundAddressBookNo = data.address.refundAddressBookNo;
          const childCertificationInfoId = data.category?.childCertificationInfoId ?? null;
          const categoryRequiresChildCertification = data.category?.requiresChildCertification ?? false;
          const primaryReturnDeliveryCompanyPriorityType = data.delivery.primaryReturnCompany?.priorityType ?? null;
          const sellerDeliveryFee = data.delivery.deliveryFee;
          const returnDeliveryFee = data.delivery.returnDeliveryFee;
          const exchangeDeliveryFee = data.delivery.exchangeDeliveryFee;
          const originAreaCode = data.origin.match.code;
          const originAreaRequiresContent = data.origin.match.status === "OTHER_MANUAL";
          const deliveryCompany = data.courier.value;
          const warrantyPolicy = data.notice.warrantyPolicy;
          const afterServiceDirector = data.notice.afterServiceDirector;
          // N-3.51 STEP2 — afterServiceDirector(고시용 자유 텍스트)와 다른
          // 실제 소스(SellerProfile.companyContactNumber)를 쓴다.
          const afterServiceTelephoneNumber = data.notice.companyContactNumber;
          const payload = buildNaverProductPayload({
            product,
            /* P0-KC-12 — 빌더에도 선언을 넘긴다. validator 호출부만 고치고
               여기를 빼서, 실제 payload 에 certificationTargetExcludeContent 와
               kids.certificationType 이 «둘 다 없는» 채로 나갔다(실측 400). */
            smartStoreKcDeclaration: product.smartStoreKcDeclaration,
            listing,
            leafCategoryId,
            releaseAddressBookNo,
            refundAddressBookNo,
            primaryReturnDeliveryCompanyPriorityType,
            sellerDeliveryFee,
            returnDeliveryFee,
            exchangeDeliveryFee,
            childCertificationInfoId,
            categoryRequiresChildCertification,
            originAreaCode,
            originAreaRequiresContent,
            deliveryCompany,
            warrantyPolicy,
            afterServiceDirector,
            afterServiceTelephoneNumber,
            // REWORK-13A — 화면 게이트만 이 한 줄이 빠져 있어서, 브랜드 관리에
            // 제조사를 등록해 둔 상품도 「제조자」로 계속 막혔다. 서버 register
            // 라우트·대시보드 준비도는 같은 값을 이미 넘기고 있다.
            resolvedManufacturer: data.notice.manufacturer,
            detailBlocks: data.detailPage.detailBlocks,
            descriptionTemplate: data.detailPage.descriptionTemplate,
            commonImages: data.detailPage.commonImages,
            brandIntro: data.detailPage.brandIntro,
          });
          const validation = validateNaverPayload(
            payload,
            {
              product,
              releaseAddressBookNo,
              refundAddressBookNo,
              primaryReturnDeliveryCompanyPriorityType,
              returnDeliveryFee,
              exchangeDeliveryFee,
              returnCompaniesFetchFailed: data.delivery.returnCompaniesFetchFailed,
              childCertificationInfoId,
              /* P0-KC-11 — 🔴 판매자 «선언» 을 검증에도 넘긴다. 이걸 빼면 validator 가
                 인자를 받아도 항상 undefined 라, 화면에서 「대상 아님」을 골라도 오른쪽
                 준비 상태는 계속 「인증정보 없음」이라고 말한다(실제로 그랬다). */
              smartStoreKcDeclaration: product.smartStoreKcDeclaration,
              originAreaCode,
              originAreaRequiresImporter: data.origin.match.requiresImporter,
              deliveryCompany,
              warrantyPolicy,
              afterServiceDirector,
              afterServiceTelephoneNumber,
            },
            categoryRequiresChildCertification,
          );
          setSmartStoreValidation(validation);
          setSmartStoreResolved(data);
          /* 🔴 F-14-3 — 검증한 «그» payload 를 그대로 들고 있는다. 수정 화면의
             「보낼 값」이 이것이고, 다시 만들면 두 벌이 된다. */
          setSmartStorePayload(payload);
          setSmartStoreValidationLoading(false);
        })
        .catch((err: unknown) => {
          // N-3.72(실제 프로덕션 화면에서 확인된 버그) — 이전엔 여기서 어떤
          // 에러든(AbortError든, buildNaverProductPayload/validateNaverPayload가
          // 실제로 던진 예외든) 전부 조용히 무시했다. AbortError(디바운스가
          // 이전 요청을 취소한 것 — 정상 동작)는 그대로 무시해야 하지만,
          // 그 외의 진짜 에러까지 같이 삼키면 smartStoreValidation이 null에
          // 멈춘 채로 "왜 멈췄는지" 콘솔에서조차 알 수 없다 — 화면은 계속
          // "Payload 검증 결과 확인 중"(readiness.ts)에 갇혀 있는데 사실은
          // 다시 계산될 일이 없는 상태였다. 진짜 에러는 콘솔에 남긴다.
          if (err instanceof DOMException && err.name === "AbortError") return;
          console.error("[SmartStore] payload validation 계산 실패:", err);
          /* 🔴 F-14-3 — 계산이 던졌으면 payload 는 «지난 것» 이다. 그대로 두면
             수정 화면이 옛 값을 「보낼 값」이라고 말한다. */
          setSmartStorePayload(null);
          setSmartStoreValidationError(
            err instanceof Error ? `등록 가능성 계산 중 오류가 발생했습니다: ${err.message}` : "등록 가능성 계산 중 알 수 없는 오류가 발생했습니다.",
          );
          setSmartStoreValidationLoading(false);
        });
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- smartStoreValidationRetryTick은 "다시 확인" 버튼이 같은 입력으로 재실행을 강제하기 위한 트리거 전용이다.
  }, [smartStoreValidationEligible, listing, product, smartStoreValidationRetryTick]);

  /**
   * DRAFT인데 ERROR급 validation이 하나도 없으면 화면에는 READY로 보여준다 —
   * 카테고리의 RECOMMENDED와 같은 패턴으로, 실제 state는 사용자가 등록 버튼을
   * 눌러야만(USER_CONFIRMED로) 바뀐다.
   *
   * N-3.27 — noReadinessErrors 판단은 legacy validateSmartStoreListing(errorCount)이
   * 아니라 smartStoreValidation.ok를 쓴다(등록 가능성의 단일 기준 — Sprint
   * P1에서 legacy 계산의 유일한 UI 소비처였던 ReadinessScorePanel도 함께
   * 제거해 이제 validateSmartStoreListing은 smartstoreExecutor의 등록 직전
   * 가드로만 쓰인다). 아직
   * 조회 전이면(null) 이전과 같이 permissive(true)로 둔다 — 실제 등록 가능
   * 여부는 어차피 RegistrationReadinessCard의 allRequiredPassed(같은
   * smartStoreValidation 기반)가 별도로 막는다.
   *
   * 카테고리는 marketplace validation에서 WARNING으로만 잡힌다(추천이 떠 있는
   * 상태와 사용자가 실제로 확정한 상태를 구분해야 해서 ERROR로 못 올린다 — WARNING
   * 의미 자체가 여러 곳에서 재사용된다). 하지만 실등록이 가능한 플랫폼(SOON이 아닌
   * 곳)은 카테고리 미확정 상태로 등록 API를 호출하면 서버가 CP001로 거부하는 게
   * 이미 확인된 문제였다 — 그 실패를 API 호출 이후가 아니라 여기서 미리 막는다.
   */
  const effectiveListingStatus: ListingStatus = useMemo(() => {
    if (!isPlatformTab(tab) || !listing) return "DRAFT";
    const stored = listingStates[tab];
    if (stored !== "DRAFT") return stored;
    const noMarketplaceErrors = listing.validations.every((v) => v.status !== "ERROR");
    const noReadinessErrors =
      tab === "smartstore" ? (smartStoreValidation ? smartStoreValidation.ok : true) : true;
    // isVerifiedPlatformCode까지 확인해야 한다 — state만 보면 이 화면이
    // READY로 잘못 판정해 등록 버튼을 열어주고 register API가 CP001로
    // 거부하는 버그가 재발한다(같은 실수가 WorkflowPanel/PlatformPreview에도
    // 각각 따로 있었다 — packages/marketplace/category-field.ts 참고).
    const categoryConfirmed = isVerifiedCategorySelected(listing.category);
    const requiresCategory = !SOON_PLATFORMS.has(tab);
    return noMarketplaceErrors && noReadinessErrors && (!requiresCategory || categoryConfirmed)
      ? "READY"
      : "DRAFT";
  }, [tab, listing, listingStates, smartStoreValidation]);

  function openListingModal() {
    if (!isPlatformTab(tab)) return;
    // N-3.60 실측에서 발견 — KcSellerStatusBanner의 "판매 가능 상품으로 확인"
    // 버튼은 RegistrationReadinessCard의 canRegister(allRequiredPassed) 게이트를
    // 거치지 않고 이 함수를 직접 호출해서, 필수 항목이 아직 9개 남은 상태에서도
    // "판매 전 최종 확인" 모달이 열렸다(실제 등록은 서버 validateNaverPayload가
    // 막아 사고로 이어지진 않지만, 셀러가 등록 가능하다고 착각하게 만드는 실제
    // 사용성 버그였다). 판정 로직을 버튼마다 복제하지 않고 이 공용 진입점
    // 하나에서만 게이트한다 — effectiveListingStatus가 이미 RegistrationReadinessCard의
    // canRegister와 같은 신호(필수 항목 통과 + 카테고리 확정)를 담고 있다.
    /* ══════════════════════════════════════════════════════════════════════
       P0-KC-08(CPO 확정, 2026-09-24) — **모달 OPEN ≠ 등록 허용.**

       위 N-3.60 게이트가 KC 를 교착시켰다:

         KC 미확인 → 필수 미통과 → DRAFT → 모달 차단 → KC 확인 불가 → 계속 DRAFT

       KC 를 푸는 «유일한» 경로가 ④ 모달인데 그 모달이 KC 때문에 안 열렸다.
       그리고 조용히 return 해서 셀러에게는 「버튼이 고장났다」로 보였다.

       🔴 DRAFT 를 통째로 열지 «않는다»(N-3.60 회귀). KC 판매자 확인이
       필요한 경우에만 연다. 그 밖의 DRAFT 는 예전 그대로 막힌다.

       🔴 열어 주는 것은 «확인할 자리» 이지 등록 허가가 아니다. 모달 안에서는
       readinessBlockers 가 [등록 시작]을 계속 막고 부족 항목을 적는다. */
    const kcReviewNeeded =
      tab === "smartstore" && smartStoreValidation?.kcStatus === "SELLER_REVIEW_REQUIRED";
    if (effectiveListingStatus === "DRAFT" && !kcReviewNeeded) return;
    if (wasEditingDraftFieldRef.current) {
      wasEditingDraftFieldRef.current = false;
      const proceed = window.confirm(
        "적용되지 않은 변경사항이 있습니다. 적용 후 등록하시겠습니까?",
      );
      if (!proceed) return;
    }
    setListingStates((prev) => ({ ...prev, [tab]: "USER_CONFIRMED" }));
    setConfirmingPlatform(tab);
  }

  function cancelListingModal() {
    /* REWORK-5 ⑤ — 전송이 시작된 뒤에는 닫지 않는다. 여기서 닫아도 등록 자체는
       그대로 진행되므로, 셀러는 "취소했다"고 믿은 채 실제로는 등록된 상품을
       갖게 된다. 진행 화면에 [취소]를 그리지 않는 것과 별개로, 게이트를 화면
       모양이 아니라 이 함수에 둔다. */
    if (listingProgress != null) return;
    if (confirmingPlatform) {
      setListingStates((prev) => ({ ...prev, [confirmingPlatform]: "DRAFT" }));
    }
    setConfirmingPlatform(null);
  }

  /** 쿠팡은 연결됨 상태일 때만 LIVE를 시도한다(별도 인증 확인 버튼이 있어
   * 클릭 시점의 "지금 이 순간의" 상태를 확인할 수 있다). 11번가는 여전히
   * capabilities.registrationEnabled가 false라 LIVE 경로 자체가 없다.
   *
   * Sprint P2 버그 수정(2026-08-19, CEO 실측 보고: "치수 옵션으로 등록은
   * 가능하나 스마트스토어 등록이 안됨") — 이 함수가 SmartStore를 무조건
   * DRY_RUN으로 고정하고 있었다. 주석은 "SmartStore는 이번 Mission 범위 밖이라
   * LIVE 경로가 없다"고 적혀 있었지만 이미 오래전에 사실이 아니게 됐다 —
   * smartstoreExecutor.execute()는 LIVE일 때 실제로 /api/smartstore/register를
   * POST하고, N-3.49/N-3.51에서 이미 실제 등록 성공(originProductNo=13664004406)
   * 사례가 있으며, capabilities.ts의 smartstore.registrationEnabled도 true다.
   * SmartStore는 쿠팡처럼 별도 "연결 확인" 버튼이 없어(Client ID/Secret은
   * Settings에 저장돼 있고 서버가 등록 시점에 검증한다) 클라이언트에서 미리
   * 걸러줄 신호가 없다 — 항상 LIVE를 시도하고, 자격증명/KC/가격 등 실제 차단
   * 사유는 서버(validateNaverPayload)가 이미 안전하게 막는다(그 결과는
   * FAILED로 돌아와 기존 실패 UI가 그대로 처리한다). */
  function resolveExecutionMode(
    platform: PlatformId,
    connectionOverride?: PlatformConnectionStatus,
  ): ExecutionMode {
    const connection = connectionOverride ?? coupangConnection;
    if (platform === "coupang") return connection === "CONNECTED" ? "LIVE" : "DRY_RUN";
    if (platform === "smartstore") return "LIVE";
    return "DRY_RUN";
  }

  /**
   * N-05 STEP 4(CPO 승인 ③) — **플랫폼을 인자로 받는다.**
   *
   * 예전에는 `confirmingPlatform`(모달 state)만 읽어서, 모달을 거치지 않는
   * 다중 등록에서는 재사용할 수 없었다. 기본값이 그 state 라 기존 단일 채널
   * 등록 경로는 호출부도 동작도 그대로다.
   *
   * 🔴 `listing` 대신 `listingModelFor(platform)` 을 쓴다 — 지금 보고 있는 탭이
   * 아닌 채널도 등록할 수 있어야 하고, 그 값은 그 탭이 쓰는 것과 같은 함수에서
   * 나온다(payload 동일성의 근거).
   */
  async function confirmListing(
    target?: PlatformId,
    /* P0-CHANNEL-03 F-10 — 셀러가 「새 상품으로 다시 등록」에 동의한 재요청.
       🔴 기본은 undefined(=안 함)다. 동의는 «명시적으로만» 실린다. */
    options?: { confirmRecreate?: boolean; confirmUpdate?: boolean },
  ): Promise<ListingResult | null> {
    const platform = target ?? confirmingPlatform;
    if (!platform) return null;
    /* 🔴 여기서 막는 것은 「나가 있는데 연결을 모르는」 상태 하나뿐이다(F-10).
       연결을 아는 상품은 «통과시킨다» — 서버가 UPDATE/RECREATE/BLOCKED 를
       정한다. 예전처럼 「등록됨」을 전부 막으면 셀러는 등록한 상품을 영영
       고칠 수 없다. 단독 등록도 다중 등록도 같은 문 하나를 지난다. */
    if (blockedFromSending(platform)) {
      /* 🔴 F-12b — 여기서 «조용히» SUBMITTED 로 적고 끝내던 자리다. 그래서
         셀러가 가격을 고치고 등록을 눌러도 아무 일도 일어나지 않았고, 화면은
         「등록됨」이라고 말했으며, attempt 행조차 남지 않았다(executor 를 부르지
         않으므로). 대표님이 ₩156,900 으로 겪은 것이 정확히 이 상태다.

         이제 «왜 못 보냈는지» 를 결과로 남긴다. 연결을 복구하는 방법은 아래
         LegacyLinkPanel 이 같은 화면에서 보여준다. */
      const state = registrationStateFor(platform);
      setListingResults((prev) => ({
        ...prev,
        [platform]: {
          status: "FAILED",
          platform,
          mode: "LIVE",
          retryable: false,
          error: {
            step: "VALIDATION",
            message:
              registrationBasisNote(state) ?? "이미 등록된 상품이라 다시 보내지 않았습니다.",
            retryable: false,
            resolution: "아래 «연결 확인»으로 기존 상품과의 연결을 복구하면 수정할 수 있습니다.",
          },
        },
      }));
      setListingStates((prev) => ({ ...prev, [platform]: "FAILED" }));
      setConfirmingPlatform(null);
      return null;
    }
    const listing = listingModelFor(platform);
    /* REWORK-5 ⑤(CEO 지시, 2026-09-14) — 모달을 **여기서 닫지 않는다.**
       예전에는 이 자리에서 곧바로 닫아서, 셀러는 몇 초 동안 아무 변화도 없는
       화면을 보고 "눌렀는데 아무 일도 안 일어났다"로 읽었다(등록은 실제로
       네트워크 왕복 두 번이다). 이제 같은 모달이 진행 화면으로 바뀌고,
       결과를 다 기록한 뒤 finally에서 닫힌다.

       🔴 아래 등록 경로는 한 줄도 바뀌지 않았다 — 연결 확인 · 중복 LIVE 차단 ·
       executor 호출 인자 · 결과 기록 · 이력/상태 갱신이 전부 그대로다. 더한
       것은 setListingProgress 세 줄과 try/finally 뿐이고, 어느 것도 새 분기를
       만들지 않는다(쿠팡 실등록이 강한 회귀 기준이라 최소 침습으로 간다). */
    setListingProgress("PREPARING");
    try {
    // 등록 직전 한 번 더 인증을 확인한다 — 모달을 열어둔 사이에 키가 만료되거나
    // 세션 시작 뒤 한 번도 확인 안 했을 수 있다. 여기서 확인한 "지금 이 순간의"
    // 상태로만 LIVE 여부를 결정한다(모달이 열려 있던 시점의 오래된 상태로 실제
    // 등록을 시도하지 않는다).
    const freshConnection = platform === "coupang" ? await checkCoupangConnection() : undefined;
    const mode = resolveExecutionMode(platform, freshConnection);
    const listingKey = `${product.sourceUrl}::${platform}`;

    // 중복 LIVE 등록 방지: 같은 상품(sourceUrl)+플랫폼으로 이미 성공한 LIVE 이력이
    // 세션 안에 있으면 쿠팡에 다시 요청하지 않고 그 결과를 그대로 다시 보여준다.
    if (mode === "LIVE") {
      const existing = registrationHistory.find(
        (entry) => entry.listingKey === listingKey && entry.mode === "LIVE" && entry.result.status === "SUBMITTED",
      );
      if (existing) {
        setListingResults((prev) => ({ ...prev, [platform]: existing.result }));
        setListingStates((prev) => ({ ...prev, [platform]: existing.result.status }));
        return existing.result;
      }
    }

    setListingStates((prev) => ({ ...prev, [platform]: "SUBMITTING" }));
    setListingProgress("SENDING");
    const result = await LISTING_EXECUTORS[platform].execute(product, listing, mode, {
      snapshotId: snapshotId ?? undefined,
      jobKey: jobKey ?? undefined,
      // N-3.86 STEP3(대표님 지시) — register route는 이제 client가 보낸
      // detailBlocks를 아예 읽지 않는다(sellerProfile을 직접 조회해서
      // resolveDetailBlocks()로 계산한다) — 더 이상 여기서 넘길 필요가 없다.
      /* 🔴 셀러가 동의한 «그 요청에만» 실린다. 이 값을 state 에 눌러 두고
         재사용하면, 다음 상품·다음 채널의 RECREATE 가 묻지도 않고 나간다. */
      confirmRecreate: options?.confirmRecreate,
      /* 🔵 COUPANG-APPROVAL-CHOICE-01 — 쿠팡일 때만 싣는다. */
      requestApproval: platform === "coupang" ? coupangRequestApproval : undefined,
      /* 🔴 F-12 — 동의와 같은 규칙: «그 요청에만» 실린다. state 에 눌러 두면
         다음 상품의 전체 교체가 확인 없이 나간다. */
      confirmUpdate: options?.confirmUpdate,
      /* 🔴 P0-CHANNEL-03 F-14 — 화면이 «실제로 보고 고친» 등록 ID.
         수정 기준값(ChannelEditModel)은 이 번호로 GET 한 것이고, 서버는 전송
         시점에 연결을 다시 찾는다. 그 사이에 가리키는 상품이 달라지면 셀러는
         A 를 보고 고쳤는데 B 가 수정된다 — 서버가 대조해서 막는다.

         🔴 불러오지 않았으면 «보내지 않는다». 없는 번호를 지어내면 대조가
         아니라 지시가 된다. */
      expectedExternalProductId:
        channelEdit?.commerceId === platform ? channelEdit.model.source.externalProductId : undefined,
      /* 🔴 P0-CHANNEL-03 F-14-7 — 셀러가 «이번에 고친» 항목의 이름. 서버가 이
         목록으로 나머지 칸을 지금 등록된 값으로 되돌린다. 값은 보내지 않는다.

         🔴 불러오지 않았으면 보내지 «않는다»(undefined). 「빈 배열」은 「하나도
         안 고쳤다」라서 전부 되돌리라는 뜻이 되고, 그것은 불러온 화면에서만
         참이다. */
      /* 🔴 «불러온 그 채널» 에만 실린다. 탭을 옮겨 다른 채널로 등록을 누를 때
         옛 채널의 변경 목록이 따라가면, 쿠팡에서는 그것이 UPDATE 분기를 열어
         엉뚱한 상품을 고치려 든다. 채널이 일치할 때만 보낸다. */
      editedFields: channelEdit?.commerceId === platform ? channelEditInput?.edited : undefined,
    });
    setListingProgress("CONFIRMING");
    setListingResults((prev) => ({ ...prev, [platform]: result }));
    /* ══════════════════════════════════════════════════════════════════════
       P0-CHANNEL-03 F-10 — 서버가 되물었으면 그 질문을 화면에 세운다.

       🔴 error.message 를 문자열로 뒤지지 않는다 — 서버가 needsConfirmation 에
       구조화해서 실어 준다. 문구가 바뀌어도 동의 UI 가 사라지지 않는다.

       🔴 여기서 «자동으로 다시 보내지 않는다». 되묻는 이유가 셀러의 사업
       판단을 받기 위해서인데, 코드가 대신 답해 버리면 물어본 적이 없는 것과
       같다. 셀러가 누를 때까지 외부 API 호출은 0회다. */
    if (result.needsConfirmation) {
      setRecreateConsent({ platform, request: result.needsConfirmation });
    }
    const finishedAt = Date.now();
    setRegistrationHistory((prev) => [
      {
        productName: listing.title,
        platform,
        executedAt: new Date().toISOString(),
        mode,
        result,
        listingKey,
        // Sprint A-6(작업4 — 등록 소요시간 측정) — CPO 예시: "URL 입력 → 등록
        // 완료 2분 31초", "사용자 입력시간 42초"를 그대로 잰다. 재시도로 이
        // 시도가 여러 번째면 analysisStartedAt/editorEnteredAt은 최초 진입
        // 시점 그대로라 재시도 대기시간까지 포함된다 — "몇 번 막혔는지"를
        // 간접적으로도 보여주는 값이라 의도적으로 그대로 둔다.
        timing: {
          totalElapsedMs: analysisStartedAt != null ? finishedAt - analysisStartedAt : null,
          editorElapsedMs: finishedAt - editorEnteredAt,
        },
      },
      ...prev,
    ]);
    setListingStates((prev) => ({ ...prev, [platform]: result.status }));
    /* ══════════════════════════════════════════════════════════════════════
       P0-CHANNEL-03 F-14-5 — 🔴 보냈으면 «기준값을 버린다».

       수정이 나간 순간 채널의 현재값은 우리가 들고 있던 기준값이 아니다. 그대로
       두면 요약은 계속 「변경사항 1건」이라고 말하고 버튼도 열려 있어, 셀러가 한
       번 더 누르면 «같은 수정이 다시» 나간다 — 네이버 수정은 전체 교체이므로
       상품 전체가 이유 없이 또 등록된다.

       🔴 여기서 자동으로 다시 읽지 «않는다». 방금 보낸 값이 반영됐는지는 채널의
       검수 상태에 달려 있어 바로 읽으면 옛 값이 올 수 있고, 그것을 「현재값」
       이라고 보여주면 셀러는 수정이 안 됐다고 읽는다. 다시 불러오는 것은 셀러가
       «직접» 누른다. */
    if (channelEdit?.commerceId === platform && result.status === "SUBMITTED") {
      setChannelEdit(null);
      setChannelEditNote(
        "수정을 보냈습니다. 반영된 내용을 확인하려면 [등록된 내용 불러오기]를 다시 눌러주세요.",
      );
    }
    // N-06-B — 방금 생긴 이력을 화면이 바로 읽는다(영속 사실은 DB 가 갖는다).
    void refreshAttempts();
    return result;
    } finally {
      /* 성공·실패·중복 LIVE 조기 반환 어느 쪽으로 끝나든 진행 화면은 닫힌다.
         결과 자체는 기존 그대로 listingResults/listingStates가 화면에 알린다. */
      setListingProgress(null);
      setConfirmingPlatform(null);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
     N-05-C(CPO 승인, 2026-09-23) — **선택한 커머스에 차례로 등록한다.**
     ══════════════════════════════════════════════════════════════════════ */

  /**
   * 롯데ON 한 채널. 🔴 패널을 «마운트하지 않고» 같은 요청을 만든다 —
   * 본문 조립이 순수 함수(fromLotteOnChannelInfo → toLotteOnChannelPayload)라
   * 가능하고, 이 두 함수는 패널이 쓰는 바로 그 함수다(경로가 갈리지 않는다).
   */
  async function registerLotteOn(): Promise<CommerceOutcome> {
    const res = await fetch("/api/lotteon/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product,
        channel: toLotteOnChannelPayload(fromLotteOnChannelInfo(product.lotteOnChannelInfo)),
        snapshotId: snapshotId ?? undefined,
        jobKey: jobKey ?? undefined,
        liveRates: exchangeRates?.rates,
        roundingUnit: priceRoundingUnit ?? undefined,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      result?: { status: "SUBMITTED" | "FAILED"; externalProductId: string | null; message: string };
    };
    if (data.result?.status === "SUBMITTED") {
      setLotteOnRegistered(true);
      setListingStates((prev) => ({ ...prev, [LOTTEON_COMMERCE_ID]: "SUBMITTED" }));
      void refreshAttempts();
      return {
        status: "SUBMITTED",
        message: data.result.message,
        externalProductId: data.result.externalProductId,
      };
    }
    /* 🔴 「응답이 안 온 것」과 「거부된 것」을 같은 문장으로 말하지 않는다 —
       서버가 준 사유가 있으면 그대로 옮기고, 없을 때만 일반 문장을 쓴다. */
    return { status: "FAILED", message: data.result?.message ?? data.message ?? "등록하지 못했습니다." };
  }

  /**
   * 🔴 순차 실행 · 채널별 독립 try/catch.
   *
   * 한 채널이 실패해도 다음 채널은 그대로 간다. 성공한 채널을 되돌리지도
   * 않는다(rollback 없음) — 이미 마켓에 올라간 상품을 우리가 임의로 내리는
   * 것이 더 위험하다. 실패는 그 채널 줄에만 남는다.
   *
   * 순서는 `COMMERCE_ORDER` 가 정한다 — 셀러가 체크한 순서가 아니라 화면이
   * 보여주는 순서 그대로여야 결과 목록과 눈으로 맞출 수 있다.
   */
  async function registerSelected() {
    if (selectedCommerces.length === 0 || multiRunning) return;
    const targets = COMMERCE_ORDER.filter((id) => selectedCommerces.includes(id));
    setCommerceOutcomes({});
    for (const id of targets) {
      setMultiRunning(id);
      try {
        /* 🔴 F-10 — 단독 등록과 «같은» 문을 지난다. 막는 것은 「나가 있는데
           연결을 모르는」 상태 하나뿐이고, 연결을 아는 상품은 통과해서 서버가
           UPDATE/RECREATE/BLOCKED 를 정한다. */
        if (blockedFromSending(id)) {
          /* 실행하지 «않았다» 는 사실을 그대로 적는다 — 성공으로 세지 않는다. */
          const state = registrationStateFor(id);
          setCommerceOutcomes((prev) => ({
            ...prev,
            [id]: {
              status: "SKIPPED",
              message: registrationBasisNote(state) ?? "이미 등록된 커머스라 다시 보내지 않았습니다.",
              externalProductId: state.externalProductId,
            },
          }));
          continue;
        }
        if (isPlatformCommerce(id)) {
          const result = await confirmListing(id);
          setCommerceOutcomes((prev) => ({
            ...prev,
            [id]: result
              ? {
                  status: result.status === "SUBMITTED" ? "SUBMITTED" : "FAILED",
                  message: result.error?.message,
                  externalProductId: result.externalProductId ?? null,
                }
              : { status: "SKIPPED", message: "등록을 실행하지 못했습니다." },
          }));
        } else {
          const outcome = await registerLotteOn();
          setCommerceOutcomes((prev) => ({ ...prev, [id]: outcome }));
        }
      } catch (error) {
        // 🔴 여기서 루프를 멈추지 않는다 — 한 채널의 사고가 나머지를 막지 않는다.
        setCommerceOutcomes((prev) => ({
          ...prev,
          [id]: { status: "FAILED", message: error instanceof Error ? error.message : "등록 중 오류가 발생했습니다." },
        }));
      }
    }
    setMultiRunning(null);
  }

  function retryListing() {
    if (!isPlatformTab(tab)) return;
    setListingStates((prev) => ({ ...prev, [tab]: "DRAFT" }));
    setListingResults((prev) => ({ ...prev, [tab]: null }));
  }

  return (
    <section
      className="mt-8 space-y-4"
      onFocusCapture={(e) => {
        if (isDraftFieldTarget(e.target)) setIsEditingDraftField(true);
      }}
      onBlurCapture={(e) => {
        if (isDraftFieldTarget(e.target)) setIsEditingDraftField(false);
      }}
      onMouseDownCapture={() => {
        wasEditingDraftFieldRef.current = isDraftFieldTarget(document.activeElement);
      }}
    >
      {/* UX 2.1 — 화면 맨 위의 유일한 진행 표시. 예전엔 여기 4단계 바가 있었고
          그와 별개로 위쪽엔 시스템 작업 바가, 아래쪽 MI 패널 안엔 또 다른
          5단계 목록이 각자 돌고 있었다. 이제 셋은 하나의 상태(workflow)에서
          나오고, 큰 단계는 언제나 정확히 하나만 활성이다. */}
      {/* UX 2.2 — 본문이 현재 단계의 항목을 작업면으로 이미 갖고 있으므로
          여기서 같은 체크리스트를 반복하지 않는다(variant="compact"). 끝난
          단계를 누르면 결과만 보여준다 — 그 단계로 되돌아가지 않는다. */}
      <WorkflowPanel
        workflow={workflow}
        onNavigate={navigateWorkflow}
        variant="compact"
        /* REWORK-4 §3(CEO 지시, 2026-09-14) — 커머스 상세 화면 안에서 같은
           채널로 데려가는 버튼이 반복되지 않게 한다. 스마트스토어 탭을 열어 둔
           셀러가 화면 맨 위에서 「스마트스토어 확인하기 →」를 다시 보고 눌러도
           제자리인 상태가 그 반복이었다. 실제 등록 Action은 지금처럼 우측 등록
           요약 하나에만 있다(ChannelRegistrationSummary). 롯데ON은 PlatformId가
           아니라 ④ 항목에 없으므로 이 비교에 걸리지 않는다 — null로 둔다. */
        currentTarget={tab === LOTTEON_TAB ? null : (tab as WorkflowNavTarget)}
        onOpenStageDetail={(key) => {
          if (key === "MARKET_JUDGING") openMarketDetail();
        }}
      />

      {isEditingDraftField && (
        <div className="flex w-fit items-center gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-1.5 text-xs font-medium text-warning">
          {/* A-12.3-P0(CPO 지시: "저장은 DB 저장을 오해시킨다") — 실제로는
           * React State에 커밋될 뿐 DB에는 아무것도 쓰지 않는다. "저장"이라는
           * 단어가 주는 "DB에 안전하게 들어갔다"는 인상을 피하려고 문구를
           * 바꾼다 — 동작은 그대로(blur → onCommit), 이름만 정확하게. */}
          <span>● 적용되지 않은 변경사항이 있습니다.</span>
          <button
            type="button"
            onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
            className="rounded border border-warning/40 px-2 py-0.5 hover:bg-warning/10"
          >
            변경사항 적용
          </button>
        </div>
      )}

      <div className="flex gap-1 overflow-x-auto border-b border-border">
        <TabButton active={tab === "source"} onClick={() => setTab("source")}>
          {TAB_LABELS.source}
          <ReadinessLevelDot level={commonInfoLevel} />
        </TabButton>
        <TabButton active={tab === "content"} disabled onClick={() => setTab("content")}>
          {TAB_LABELS.content}
          <SoonBadge />
        </TabButton>
        {WORKSPACE_PLATFORM_ORDER.map((platformId) => {
          const soon = SOON_PLATFORMS.has(platformId);
          // Sprint N-2.7(CPO 지시) — smartstore(네이버)만 Preview 전용으로 임시
          // 활성화한다. requiresCategory 등 나머지 SOON_PLATFORMS 판정은 그대로
          // 두고(등록 버튼 자체가 registrationEnabled=false로 막혀 있어 무관하다),
          // 탭 클릭 가능 여부/배지만 smartstore를 예외 처리한다.
          const previewOnly = platformId === "smartstore";
          const readiness = platformReadiness[platformId];
          return (
            <TabButton
              key={platformId}
              active={tab === platformId}
              disabled={soon && !previewOnly}
              onClick={() => setTab(platformId)}
            >
              {PLATFORM_ADAPTERS[platformId].label}
              {readiness && <ReadinessLevelDot level={readinessStateToLevel(readiness.state)} />}
              {soon && !previewOnly && <SoonBadge />}
            </TabButton>
          );
        })}
        {/* LOTTEON COMMERCE SPRINT 2 Phase 3 — 롯데ON. PlatformId가 아니므로
            PLATFORM_ADAPTERS/PLATFORM_ORDER를 타지 않고 여기 한 줄로 선다.
            SOON 배지를 달지 않는다 — 실제 등록이 동작하는 탭이다. */}
        <TabButton active={tab === LOTTEON_TAB} onClick={() => setTab(LOTTEON_TAB)}>
          롯데ON
          {/* 스마트스토어/쿠팡 탭과 같은 점이다 — 롯데ON만 상태 없이 서 있으면
              "이 탭은 아직 반쪽"으로 읽힌다. 값은 탭이 보고한 것 그대로다. */}
          {lotteOnLevel && <ReadinessLevelDot level={lotteOnLevel} />}
        </TabButton>
      </div>

      {/* N-4.07 Sprint(대표님 지시: "상품정보 🟢 · 스마트스토어 🟢 · 쿠팡 🟡 · 가격 🟢
          처럼 한눈에") — 새 판정이 아니라 이미 계산된 값(commonInfoLevel/
          platformReadiness/priceLevel)을 한 줄로 나열만 한다. 방문한 적 있는
          항목만 표시한다(sticky visited — 위 탭 배지와 같은 원칙). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
        <span className="flex items-center gap-1">
          <ReadinessLevelDot level={commonInfoLevel} /> 상품정보
        </span>
        {WORKSPACE_PLATFORM_ORDER.filter((platformId) => platformReadiness[platformId]).map((platformId) => (
          <span key={platformId} className="flex items-center gap-1">
            <ReadinessLevelDot level={readinessStateToLevel(platformReadiness[platformId]!.state)} />{" "}
            {PLATFORM_ADAPTERS[platformId].label}
          </span>
        ))}
        {lotteOnLevel && (
          <span className="flex items-center gap-1">
            <ReadinessLevelDot level={lotteOnLevel} /> 롯데ON
          </span>
        )}
        {/* REWORK(CEO 지시, 2026-09-14) — 가격경쟁력은 MI 요약이다. 커머스
            탭에서는 이 한 점도 서지 않는다. 상품정보 화면에서는 그대로다 —
            지우는 것은 "커머스 탭에서의 표시"뿐이다. */}
        {workSurface !== "CHANNEL" && (
          <span className="flex items-center gap-1">
            <PriceLevelDot level={priceLevel} /> 가격경쟁력
          </span>
        )}
      </div>

      {/**
       * ══════════════════════════════════════════════════════════════════════
       * 🔴🔴🔴 WU-140-R1 — **결론은 «격자 밖» 에 선다** (CEO FAIL 2026-10-21)
       * ══════════════════════════════════════════════════════════════════════
       *
       * 🔴 1차 WU-140 은 이 영역을 **왼쪽 기둥 안에서** 맨 위로 올렸다. 그 기둥
       *    «안» 에서는 첫째가 맞는데 **화면 최상단이 아니었다** ⟹ CEO UI FAIL.
       *
       * 🔴🔴 원인은 바로 아래 격자의 **order 유틸리티** 다(그 주석이 직접 말한다):
       * ```
       * 왼쪽(내용) 기둥   order-2 lg:order-1
       * 오른쪽(Action)    order-1 lg:order-2   ← :4353
       * ⟹ **`lg`(1024px) 미만에서는 Action Center 가 먼저 온다.**
       *    그건 당시 의도였다(「결론과 행동이 스크롤 아래에 묻히지 않도록」) —
       *    🔴 그러나 WU-140 의 기준은 **「판단 결론」이 먼저** 이고, 그 둘이 충돌한다.
       * ```
       * 🟢 그래서 격자의 order 를 **건드리지 않고**(그 UX 결정을 뒤집지 않는다)
       *    결론 영역을 **격자 밖·격자 위** 로 꺼냈다 ⟹ **폭·탭·기둥 소유와 무관하게**
       *    항상 첫 번째 「판단 영역」이다. 🔴 단계 표시·탭 줄·준비도 점은 **내비게이션**
       *    이라 그 위로 올리지 않는다(CPO: 「첫 번째 **판단** 영역」).
       *
       * 🟢 바뀐 것은 **자리 하나** 다 — props·state·게이트·앵커 전부 그대로다.
       * 🔴 `stageFocus.mi !== "HIDDEN"` 게이트는 **반드시 유지**: 커머스 탭에
       *    「판매 판단」을 세우지 않는다(CEO 지시 · `stage-focus.ts`).
       */}
      {/**
       * 🔴🔴 WU-149 STEP 1/6 — **앵커가 「원자료 두 패널」에서 이 영역으로 왔다.**
       *
       * 🔴 전에는 `PRICE_COMPARISON_ANCHOR_ID` 가 아래 StageBody 안의
       *    `DomesticShopSearch`·`ComparisonShopSearch`(셀러가 후보를 하나씩 보던
       *    **연구 UI**)를 감싸고 있었다. 그 둘을 seller surface 에서 제거했으므로
       *    앵커가 가리킬 곳은 **가격의 유일한 owner** 인 이 영역이다.
       * 🟢 **지우지 않았다** — WU-141-R3 이 「앵커는 보존 계약」이라 적었고(`wu-132 C-3`),
       *    `DomesticPriceIntelligencePanel` 이 그 상수를 계속 export 한다.
       * 🔴 앵커를 지우는 변이는 FAIL 해야 한다(`wu-149 M6`).
       */}
      {/**
       * 🔴🔴🔴 WU-152 — **게이트를 `stageFocus.mi` 에서 «탭» 으로 바꿨다.**
       *
       * 🔴 지키려던 성질은 그대로다 — **커머스 탭에 「시장 판매 판단」을 세우지 않는다**
       *    (CEO 지시 · `wu-132 C-3b`). 전에는 그것을 `stageFocus.mi !== "HIDDEN"` 으로
       *    표현했는데, WU-152 가 **상품정보 탭에서도 MI 패널을 HIDDEN 으로** 만들면서
       *    그 식이 결론 영역까지 같이 지워 버린다.
       * 🟢 그래서 **보호의 «원래 축» 인 탭** 으로 직접 적는다(`surface === "CHANNEL"` 은
       *    `stage-focus.ts` 가 `mi = HIDDEN` 을 정하는 그 조건 자체다 — 같은 규칙이다).
       */}
      {/**
        * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **셀러 소싱 후보를 «격자 밖 최상단» 에**
        *
        * 🔴 WU-140-R1 교훈 — 「기둥 안 맨 위」는 「화면 맨 위」가 **아니다**(격자 order).
        *    🟢 그래서 **격자 밖** 인 이 자리에 둔다 — 결론 영역과 같은 층이고 그 **위** 에 선다.
        * 🔴 단계 표시/탭 **위로는 올리지 않았다** — 그것은 내비게이션이다(WU-140-R1).
        * 🔴 게이트를 **그대로 공유** 한다 — 커머스 탭 맨 위에 후보가 서지 않게 하는 조건이다.
        * 🔴 데이터는 **이미 이 자리에 있는 값**(marketComparison.rows) — 새 호출/state/판정 **0**.
        */}
      {/**
        * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 잔여 — **추천 요약이 화면의 첫 판단 블록이다**
        *
        * 🔴🔴 **지시서 전제를 정정한다** — 「요약이 패널 안에서 그려져 후보 카드와 중복」이
        *    아니었다. 운영에서 그 패널은 `presentation="HIDDEN"` 이라 `MiPanelView` 가
        *    **마운트되지 않고**, 그 안의 `<ProductJudgementSummary>` 는 **죽은 렌더** 였다.
        *    ⟹ 🔴 셀러는 상품 판단 요약을 **본 적이 없다.** 이것은 「이동」이 아니라
        *       **「처음 연결」** 이다(`buildJudgementSummaryInput` 머리 주석에 근거).
        * 🔴 그래서 **렌더 주인이 여기 하나** 다 — 패널 쪽 렌더는 제거됐다(중복 0).
        * 🔴 **재계산 0** — 조립은 패널의 `buildJudgementSummaryInput` 이 하고 이 자리는
        *    받은 객체를 **그리기만** 한다(CPO ⒜ 의 핵심 제약).
        * 🔴 `null` 이면 **아무것도 그리지 않는다** — 빈 요약을 지어내지 않는다.
        * 🔴 순서는 **요약 → 후보 카드** 다(결론이 탐색보다 먼저 · 격자 «밖»).
        * 🔴 게이트(`workSurface !== "CHANNEL"`)를 후보 카드와 **그대로 공유** 한다 —
        *    커머스 탭 맨 위에 판단 블록이 서지 않게 하는 그 조건이다.
        */}
      {/** 🔵 SELLER-PRICE-BOARD-01(CEO 2026-12-31) — 셀러는 가격 비교만 먼저 본다. 나머지는 「상세 근거 보기」 안이다. */}
      {workSurface !== "CHANNEL" && <SellerProductHeader view={productHeader} />}
      {workSurface !== "CHANNEL" && judgementSummary && (
        <SellerPriceBoard
          board={sellerPriceBoard}
          verdictLabel={judgementSummary.verdictLabel}
          recommendedPriceKrw={recommendedPriceKrw}
          expectedFeePercent={judgementSummary.expectedFeePercent ?? null}
          domesticSource={product.sourceMarketCountry === "KR"}
        />
      )}
      {workSurface !== "CHANNEL" && judgementSummary && <SellerGuide items={sellerGuideItems} />}
      <details
        data-testid="seller-detail-fold"
        className={workSurface !== "CHANNEL" ? "mb-3" : "contents"}
        open={workSurface === "CHANNEL" || sellerDetailOpen}
        onToggle={(e) => setSellerDetailOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
      {workSurface !== "CHANNEL" && (
        <summary className="cursor-pointer text-xs text-gray-500">전체 분석 보기 (검토용)</summary>
      )}
      {workSurface !== "CHANNEL" && judgementSummary && (
        <div data-testid="seller-judgement-summary-slot" className="mb-3">
          {/**
            * 🔴🔴 SELLER-DECISION-UI-1 ⒝ — **추천 판매가격은 «여기서» 들어간다.**
            *
            * 🔴 `recommendedPriceKrw` 는 바로 아래 `MarketPriceComparison` 에 넘기는
            *    **같은 변수** 다(동일 식별자 · 재계산 0). 그래서 요약의 금액과 「추천 판매가」
            *    표시, 그리고 「적용」 버튼이 넣는 값이 **구조적으로** 같다.
            * 🔴 `recommendation.recommendedPrice`(= `marketComparison.marketPriceKrw`)를
            *    **쓰지 않는다** — 그 값은 화면의 추천 판매가가 **아니다**(실측 확정).
            * 🔴 나머지 칸은 패널 콜백 그대로다 — 이 자리는 **재계산하지 않는다**.
            */}
          <ProductJudgementSummary {...judgementSummary} recommendedPriceKrw={recommendedPriceKrw} />
        </div>
      )}
      {/**
        * ══════════════════════════════════════════════════════════════════════
        * 🔵🔵🔵 SELLER-DECISION-UI-1 ⒜ — **셀러용 소싱 후보 카드를 화면에서 «뺐다»**
        * ══════════════════════════════════════════════════════════════════════
        *
        * 🔴 CEO 실화면 확인(2026-11-08): 「이번에 추가한 소싱 후보 리스트는 별로야 제거하자」.
        *    ⟹ CPO 확정 — **이번에 추가한 최상단 노출 영역만** 제거한다.
        *
        * 🔴🔴 **제거의 범위를 좁혀 적는다 — 이것이 다음 사람이 틀리기 쉬운 자리다**:
        * ```
        * 뺀 것    이 자리의 `<SellerCandidateCards>` 렌더 **하나**(= 셀러 노출)
        * 🔴 남는 것
        *   · `SellerCandidateCards.tsx` 컴포넌트 **파일과 그 계약**(WU-091 네 조건 ·
        *     국내/해외 동일 템플릿 · 환산 0) — 지우면 그 안전 규약이 같이 사라진다
        *   · `marketComparison.rows` **데이터 배선** — 바로 아래 결론 영역이 **그대로 쓴다**
        *   · 기존 `mi-candidate-list` 후보 목록 · `CandidateSelect` ·
        *     `CandidateNoteChoices` · `candidate_reviews` 저장 경로 (CPO 보존 필수)
        *   · 출처 **일곱 축** 배선(`wu-130 F-3`)
        * ```
        * 🔴 그래서 셀러가 후보를 보는 자리는 **결론 영역 안 하나** 가 됐다(중복 0).
        * 🔴 `seller-judgement-summary-slot` 은 **그대로** 다 — 결론은 계속 맨 위에 선다.
        */}
      {workSurface !== "CHANNEL" && (
        <div id={PRICE_COMPARISON_ANCHOR_ID} className="scroll-mt-4">
          <MarketPriceComparison
            rows={marketComparison?.rows ?? null}
            /** 🔵 CORE SPRINT 3 4-G — 「판매자 확인 필요」 구역 입력(서버 응답 그대로). */
            sellerConfirmationRows={marketComparison?.sellerConfirmationRows ?? null}
            /**
             * 🔵🔵 CORE-E2E-CLOSE-04 — **식별자만** 내려보낸다.
             * 🔴 여기에 저장 state 를 만들지 않았다(CPO §4) — owner 는 그 컴포넌트의
             *    `useCandidateReview` 하나이고 저장은 기존 `candidate-reviews` POST 다.
             */
            snapshotId={snapshotId}
            /** 🔵 REFRESH-01 — 판정 저장 성공 → MI 재조회 요청 · 진행 상태 · 재시도. */
            onReviewSaved={requestReviewRefresh}
            reviewRefreshStatus={reviewRefreshStatus}
            onRetryReviewRefresh={requestReviewRefresh}
            /**
             * ════════════════════════════════════════════════════════════════
             * 🔵🔵🔵 MI-IDENTITY-REVIEW-COMPLETION-02 — **원상품 식별 세 칸**
             * ════════════════════════════════════════════════════════════════
             *
             * 🔴🔴 이 한 줄이 비교목록표의 **마지막 배선 공백** 이었다 — 선택기·검토 훅·
             *    후보 쪽 재료는 전부 이미 있었고 「원상품 쪽 값」만 그 컴포넌트에
             *    도달하지 않아 **「나란히」가 성립하지 않았다**.
             * 🟢 **이 자리가 이미 아는 값** 이다(`product`) — 새 fetch 0 · 새 state 0 ·
             *    서버 응답 변경 0 · 값 생성 0.
             * 🔴 `modelCode` 는 `sku` 다 — 받는 쪽 라벨이 **「품번(SKU)」** 이고
             *    「제조사 품번」으로 단정하지 않는다(§5-D-2 의 그 주의).
             * 🔴 `description` 은 **표시 근거 추출 전용** 이다 — 운영 SAME 판정 연결 0.
             * 🔴 빈 문자열을 `null` 로 **접지 않는다** — 받는 쪽이 `trim()` 으로 가른다
             *    (여기서 접으면 「없다」와 「모른다」의 구분이 호출부로 흩어진다).
             */
            originIdentity={{
              /**
               * 🔴🔴 **옵셔널 접근이다 — 그 이유를 적는다.** 1차 구현이 `product.sku.value`
               *    처럼 바로 읽었고, **레거시 스냅샷에 그 칸이 없는** 경로에서 `TypeError` 가
               *    나 **페이지가 통째로 안 떴다**(`golf01-wire-page-chain` 3 FAIL —
               *    「해외 조회가 한 번도 나가지 않았다」). 🟢 회귀가 잡았다.
               * 🔴 `?? null` 은 **「모른다」** 다 — 값을 지어내는 폴백이 아니다.
               *    받는 쪽이 그 `null` 을 **「확인 불가」** 로 화면에 적는다.
               */
              brand: product.brand?.value ?? null,
              modelCode: product.sku?.value ?? null,
              title: product.title?.value ?? null,
              description: product.description?.value ?? null,
            }}
            /**
             * 🔵🔵 CORE-E2E-CLOSE-05 — **패널의 기존 `recheckNow`** 를 그대로 내려보낸다.
             * 🔴 여기서 `/check` 를 부르지 않는다 — 새 호출부·새 API **0**(CPO §3).
             * 🔴 자동 재조회 **0** — 셀러가 버튼을 누를 때만 발생한다.
             */
            onRecheck={marketComparison?.onRecheck ?? null}
            rechecking={marketComparison?.rechecking ?? false}
            domesticReference={marketComparison?.domesticReference ?? null}
            overseasReference={marketComparison?.overseasReference ?? null}
            /**
             * 🔵🔵 S5-WIRE — **「왜 보류인지」의 근거 4항목.**
             * 🔴 여기서 계산하지 않는다 — 서버가 낸 값이 패널 → 이 state 를 타고
             *    그대로 내려간다(새 fetch 0 · 새 state 0 · 서버 응답 변경 0).
             */
            confidenceBasis={marketComparison?.confidenceBasis ?? null}
            /** 🔵 S5-WIRE-2 — CASE 별 결론/설명. 서버 산출을 그대로 내린다(계산 0). */
            sellingSummary={marketComparison?.sellingSummary ?? null}
            sellingGuidance={marketComparison?.sellingGuidance ?? null}
            /** 🔵 S5-WIRE-3 — 🔴 결론은 이미 화면에 있다. 여기서는 «이유» 와 «참고» 만. */
            sellerActionReasons={marketComparison?.sellerActionReasons ?? null}
            brandMarketProfile={marketComparison?.brandMarketProfile ?? null}
            /**
             * 🔵🔵🔵 MI-SELLER-MARKET-COMPARISON-A — **국내 ↔ 해외 최저 ↔ 차액.**
             *
             * 🔴🔴 서버가 이 값을 계산해 두고도 **아무도 읽지 않았다**(소비처 0) ⟹
             *    셀러는 「국내에서 얼마에 팔리고 해외에서 얼마에 가져오는지」를 **한 줄로
             *    본 적이 없다**. 이 prop 이 그 마지막 구간을 잇는다.
             * 🔴 **여기서 계산하지 않는다** — 서버가 낸 값을 그대로 내려보낸다
             *    (바로 위 두 참고가격과 **같은 가격 축** 이다).
             * 🔴 **요약 카드로 보내지 않는다** — 거기는 WU-141-R3 이 가격을 제거한 자리다.
             */
            marketKrwComparison={marketComparison?.marketKrwComparison ?? null}
            /**
             * 🔵🔵🔵 MI-INVESTIGATION-STATE-UX-2 ④ — **조사 상태를 그대로 내려보낸다.**
             *
             * 🔴 폴백이 `"INVESTIGATING"` 인 이유 — 패널이 **아직 보고하지 않은** 첫
             *    프레임이다(`marketComparison === null`). 그때 `"READY"` 로 두면 화면이
             *    **「결과가 없다」고 단정** 하는데, 실제로는 그 패널이 GET 을 막 띄운
             *    상태다(= 이 WU 가 고치려는 바로 그 거짓말).
             * 🔴 이 파일은 값을 **만들지 않는다** — 들고만 있는다(기존 규약 그대로).
             */
            investigation={marketComparison?.investigation ?? "INVESTIGATING"}
            /**
             * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **그대로 내려보낸다**(가공 0).
             *
             * 🔴🔴 이 파일은 **A/B 와 합치지 않는다** — 바로 아래 `marketPriceKrw`(B)와
             *    위의 `recommendedPriceKrw`(A)는 **다른 분모** 이고, 셋을 한 칸으로
             *    묶으면 셀러가 같은 축으로 읽는다(CPO 경계 ③).
             * 🔴 폴백은 `null` 이다 — 첫 프레임에서 **영역을 만들지 않는다**(조사 전에
             *    수익성을 말하면 그것이 또 하나의 거짓말이다).
             */
            referenceProfitability={marketComparison?.referenceProfitability ?? null}
            landedCostKrw={marketComparison?.landedCostKrw ?? null}
            expectedFeePercent={marketComparison?.expectedFeePercent ?? null}
            domesticPriceEligibility={marketComparison?.domesticPriceEligibility ?? null}
            /**
             * 🔴 CORE-2S §5-⑤ — 「🧾 현재 판단」이 **원가가 비었다** 는 사실만 말한다.
             *    🔴 이 영역에서 계산하지 않는다(추천가·마진·예상수익 **0** · §3 금지축).
             */
            costPriceKrw={marketComparison?.costPriceKrw ?? null}
            costUnresolvedReason={marketComparison?.costUnresolvedReason ?? null}
            costUnresolvedFacts={marketComparison?.costUnresolvedFacts ?? null}
            domesticPriceEvidence={marketComparison?.domesticPriceEvidence ?? null}
            /**
             * ══════════════════════════════════════════════════════════════
             * 🔵🔵🔵 CORE-NEXT STEP 4 — **A 는 여기서 «이미» 만들어져 있다**
             * ══════════════════════════════════════════════════════════════
             *
             * 🟢 `recommendedPriceKrw`(:1996)는 `resolveListingPrice()` 를 「확정값이
             *    없다고 가정하고」 한 번 부른 값이고, **`PriceEditor` 에 넘기는 그 값과
             *    같은 변수** 다 ⟹ 결론 영역과 확정 카드가 **다른 권장가를 말할 수 없다**.
             * 🔴 새 산식을 만들지 않았다 — 이 WU 의 계산 추가는 **0** 이다.
             */
            recommendedPriceKrw={recommendedPriceKrw}
            /**
             * 🔴 B 는 **서버 산출**(`computePriceRecommendation`)이고 패널이 올려보낸
             *    값이다. 🔴 A 와 합치지 않는다 — 상세의 **근거 한 줄** 로만 쓰인다.
             */
            marketPriceKrw={marketComparison?.marketPriceKrw ?? null}
            marketPriceMarginPercent={marketComparison?.marketPriceMarginPercent ?? null}
            marketPriceMarginFeeDeducted={marketComparison?.marketPriceMarginFeeDeducted ?? false}
            /**
             * 🟢 **`PriceEditor` 와 같은 핸들러** 다(사본 0) — 두 진입점이 같은
             *    상세 계산 노드 하나로 모인다.
             */
            onOpenPriceCalculation={handleOpenPriceCalculation}
            /**
             * ══════════════════════════════════════════════════════════════
             * 🔵🔵🔵 CORE-UX-SELLER-01 ① — **오른쪽과 «글자 그대로 같은 식» 이다**
             * ══════════════════════════════════════════════════════════════
             *
             * 🔴🔴 아래 Action Center(:4418)가 받는 식과 **동일** 하다:
             *    `verdict={sellVerdict ? FINAL_VERDICT_COPY[sellVerdict] : null}`
             * 🟢 그래서 **왼쪽/오른쪽이 다른 판정을 말할 경로가 구조적으로 없다** —
             *    owner 는 `resolveSellVerdict`(:727) 하나이고 문구 맵도 한 벌이다
             *    (「결론은 하나, 표현 위치는 둘」 · CPO 확정 2026-10-26).
             * 🔴 **왼쪽을 추가했다고 오른쪽을 지우지 않았다** — 오른쪽은 다른 탭/작업
             *    흐름에서도 판매판단을 들고 있어야 한다(변이 M6 가 그것을 문다).
             */
            sellVerdictCopy={resolveSellVerdictCopy(sellVerdict, representativeCode, needsInfoFacts)}
            /** 🔴 WEEK-CLOSE — 미확정 필수 도착원가(서버 산출 그대로). 있으면 확정 권장가·적용 버튼을 세우지 않는다. */
            unresolvedArrivalCosts={judgementSummary?.unresolvedArrivalCosts ?? []}
            /**
             * 🔵🔵 CORE-UX-SELLER-01 ② — **A 를 실제 판매가격으로 확정하는 CTA.**
             *
             * 🔴 **새 handler 를 만들지 않았다** — `PriceEditor` 의 「최종 판매가격에
             *    적용」(:158)이 쓰는 `updateSalePriceKrw`(:1452) **그 함수** 다.
             * 🔴 A 가 없으면 **넘기지 않는다**(`undefined`) ⟹ 버튼이 렌더되지 않는다.
             *    그래야 「₩0 을 판매가로 설정」 같은 거짓 동작이 구조적으로 불가능하다.
             */
            onApplyRecommendedPrice={
              recommendedPriceKrw != null ? () => updateSalePriceKrw(recommendedPriceKrw) : undefined
            }
            /**
             * ══════════════════════════════════════════════════════════════════
             * 🔵🔵🔵 R2 STEP 7 — **최종 선택 가격. owner 는 `priceOverrideKrw` 하나다**
             * ══════════════════════════════════════════════════════════════════
             *
             * 🔴 **새 state·새 저장소·새 migration 0**(CPO 결정 ⒝). 아래 셋은
             *    **이미 있는 값과 이미 있는 함수** 를 내려보내는 것뿐이다:
             *      값     `product.priceOverrideKrw?.value`  ← canonicalProduct 칸이라
             *             `product_snapshots.workspace` 에 저장되고 **재진입에 복원된다**
             *      확정   `updateSalePriceKrw`(:1452)        ← `PriceEditor` 가 쓰는 그 함수
             *      수정   `setTab("source")`                ← 기존 탭 전환(§10)
             * 🔴 **candidate 원본 가격을 건드리는 경로가 없다**(§12) — 여기서 쓰는 것은
             *    `priceOverrideKrw`(**SELLING** 층)뿐이고 candidate 가격은 **SOURCE** 층이다.
             */
            finalPriceKrw={product.priceOverrideKrw?.value ?? null}
            onConfirmPriceKrw={updateSalePriceKrw}
            /**
             * ══════════════════════════════════════════════════════════════════
             * 🔴🔴🔴 MSRUX-1 UI-2 — **그 전제가 틀렸다. 이 영역은 «그 탭» 이다.**
             * ══════════════════════════════════════════════════════════════════
             *
             * 🔴 전에는 `() => setTab("source")` 였다. 그런데 이 블록은 **상품정보
             *    탭 안** 에 서 있다 ⟹ 셀러가 「가격 수정 →」을 눌러도 **이미 그 탭**
             *    이라 **화면이 한 픽셀도 움직이지 않는다**(CEO 캡처의 그 상태).
             *    `PriceEditor` 는 같은 페이지 **훨씬 아래** 에 있고 접혀 있을 수도 있다.
             * 🟢 그래서 **기존 핸들러 하나로 바꾼다**(`:818`) — 새 핸들러·새 라우팅·
             *    새 앵커 **0**. 그 함수가 셋을 한다:
             * ```
             * setTab("source")                     탭 보장
             * setPriceSurfaceRequest(n + 1)        접힘을 «펼친다»   ← 전에 빠졌다
             * scrollIntoView(PRICE_SURFACE_ANCHOR_ID)  그 자리로 «간다» ← 전에 빠졌다
             * ```
             * 🟢 이미 **네 곳이 쓰는 확립된 경로** 다(`:2176` · `:2310` · `:4000` · `:4571`).
             * 🔴 가격 계산·A/B 정책·저장 경로는 **한 글자도** 바뀌지 않는다 — 확정은
             *    그대로 `onConfirmPriceKrw={updateSalePriceKrw}`(`PriceEditor` 와 같은 함수).
             */
            onOpenPriceEditor={handleRequestPriceReview}
          />
          {/**
           * ══════════════════════════════════════════════════════════════════
           * 🔵🔵🔵 CORE-NEXT STEP 4 ③ — **죽어 있던 「가격 계산 기준」을 되살린다**
           * ══════════════════════════════════════════════════════════════════
           *
           * 🔴🔴 **원인(실측)** — `PRICE_CALCULATION_ANCHOR_ID` 는
           *    `DomesticPriceIntelligencePanel:3724` 안에 있고, 그 패널은 WU-152 에서
           *    `presentation="HIDDEN"` 이 되어 **훅만 돌고 `return null`** 한다 ⟹
           *    `handleOpenPriceCalculation` 의 스크롤이 **도착지를 잃었다**(버튼 둘이
           *    눌려도 아무 일도 일어나지 않는 상태였다).
           *
           * 🔴 **전체 MI 패널을 되살리지 않는다**(CPO 금지) — 되살리면 CEO 가 FAIL 로
           *    지목한 「또 하나의 거대한 판단 화면」이 돌아온다. 🟢 되살리는 것은
           *    **상세 계산 노드 하나와 그 앵커** 뿐이고, **셀러가 ⓘ 를 누른 뒤에만** 선다.
           *
           * 🔴🔴 **`PriceEditor` 자리(③ 등록 준비)에 두지 않은 이유 — 거기서는 보이지
           *    않는다.** 그 카드는 `CollapsibleSection`(`open={priceOpen}`) 안이고 그
           *    컴포넌트는 **닫혀 있으면 children 을 렌더하지 않는다**(`alwaysRenderChildren`
           *    미사용). 그 접힘 상태의 owner 는 `StageBody` 내부 state 라 이 핸들러가
           *    열 수 없다 ⟹ 같은 「갈 곳 없는 버튼」이 다시 된다.
           * 🟢 그래서 **ⓘ 를 누른 그 자리 바로 아래** 에 선다(진입점과 도착지가 같은 화면).
           *
           * 🔴 노드는 **하나** 다 — `priceCalculationDetail`(:2025)을 그대로 쓴다(사본 0).
           *    패널에도 같은 노드를 계속 넘기지만 그쪽은 `HIDDEN` 이라 **렌더되지 않는다**
           *    (전달 줄은 기존 계약 `price-single-surface` 가 글자로 물고 있어 뺄 수 없다).
           *    🔴 그래서 패널의 `presentation` 이 `HIDDEN` 이 아니게 되는 날에는
           *    **앵커가 둘** 이 된다 — 그 사실을 계약이 소스로 잠근다.
           */}
          {priceDetailRequest > 0 && (
            <div id={PRICE_CALCULATION_ANCHOR_ID} className="mt-2 scroll-mt-4">
              {priceCalculationDetail}
            </div>
          )}
          {/* 🔵 KIDS MI SPRINT 7 — 해외 판매처 원가 검토. 시장 판단 영역 «아래» · 기본 접힘 · 값이 없으면 렌더 0. */}
          <div className="mt-2">
            <OverseasCostReviewView review={overseasCostReview} />
          </div>
        </div>
      )}
      </details>

      {/* ── UX 2.2(CEO 지시, 2026-09-11) — 하나의 작업 화면 ────────────────
          왼쪽 기둥은 "지금 단계가 시키는 일" 하나이고, 오른쪽 기둥은 화면 전체에
          단 하나뿐인 Action Center다. 탭 분기 안에 기둥을 따로 만들지 않는다 —
          탭마다 오른쪽 카드가 새로 생기던 것이 CEO가 지적한 "우측 Action 카드가
          여러 곳에서 반복된다"의 실체였다. lg 미만에서는 1열로 접히고 order
          유틸리티로 Action Center가 먼저 온다(결론과 행동이 스크롤 아래에
          묻히지 않도록). */}
      {/* REWORK-2(CEO 지시, 2026-09-14) — 커머스 탭에서는 이 격자가 **한 칸**이 된다.
          오른쪽 기둥의 주인이 채널 화면으로 넘어가기 때문이다(stage-focus의
          actionCenter.pillar). 채널 화면은 자기 안에서 같은 비율의 2단
          (ChannelRegistrationFrame: 1fr + 300px)을 세우므로 셀러가 보는 폭은
          상품정보 탭과 같고, 화면에 선 기둥은 여전히 하나뿐이다.

          React 트리는 바뀌지 않는다 — 두 칸 div는 그대로 있고 클래스만 바뀐다.
          그래야 탭을 옮겨도 MI 패널이 언마운트되지 않는다(UX 2.2가 고친 버그). */}
      <div className={`grid gap-4 ${channelOwnsPillar ? "" : "lg:grid-cols-[minmax(0,1fr)_300px]"}`}>
        <div className="order-2 min-w-0 space-y-4 lg:order-1">
          {/* ── MI는 탭 분기 **밖**에서 한 번만 마운트된다 ─────────────────
              UX-1E(CEO 지시, 2026-09-05) — 셀러의 첫 질문은 "이 해외 상품을
              국내에 팔아도 되나?"다. 판단이 항상 맨 위에 온다.

              UX 2.2에서 이 자리를 상품정보 탭 밖으로 옮긴 이유는 배치가 아니라
              **정확성**이다. 예전에는 이 패널이 상품정보 탭에서만 마운트돼서,
              쿠팡 탭이 sessionStorage로 복원된 세션에서는 시장 분석이 시작조차
              되지 않았다 — 상단 단계가 탭에 따라 ②로 되돌아갔다. 이제 패널은
              어느 탭에서도 계속 마운트된 채로 있고, 단계가 정한 무게
              (stage-focus.ts)로 전체/요약/숨김만 바뀐다. 계산·서버 호출·판정은
              하나도 달라지지 않는다.

              MI-UI-1 — snapshotId는 최초 스냅샷 저장 응답이 와야 채워진다.
              그때까지 자리를 미리 잡아두되 없는 값을 지어내지 않는다. */}

          {/**
           * 🔴🔴 WU-140-R1 — **결론 영역은 이 기둥 안에 없다.** 격자 «위» 로 올라갔다
           *    (그 자리의 주석이 이유를 들고 있다 — `lg` 미만에서 Action Center 가
           *    먼저 오는 order 유틸리티 때문에 기둥 안에서는 최상단이 될 수 없다).
           * 🔴 여기로 되돌리지 않는다 — 되돌리면 좁은 폭에서 **CEO FAIL 이 재발** 한다.
           *
           * 🟢 데이터 배선은 그대로다 — 이 패널이 `onMarketComparisonChange` 로
           *    `marketComparison` state 를 올려보내고, 격자 위의 그 영역이 **그 state 만**
           *    읽는다. 🔴 첫 프레임은 `null` 이라 영역이 렌더되지 않는다(`wu-132 B-1`).
           */}
          {snapshotId ? (
            <DomesticPriceIntelligencePanel
              snapshotId={snapshotId}
              /* UX 2.4.1(CEO 지시, 2026-09-11) — "① 원본 상품 가격"이 원본 통화로
                 답할 수 있게 스냅샷의 원본 가격을 그대로 넘긴다. 서버 응답을
                 늘리지 않고 이 화면이 이미 들고 있는 값을 쓴다 — Source Data가
                 보여주는 원본 가격과 판단 카드의 ①이 같은 값이어야 하기 때문이다.
                 가격을 못 읽은 스냅샷(priceValidity ≠ VALID)은 null로 넘긴다:
                 canonical-product가 조용히 채운 0/빈 통화를 "원본 가격"이라고
                 부르면 안 된다(N-3.54가 이 필드를 만든 이유 그대로). */
              snapshotOriginPrice={
                isOriginalPriceUsable(product)
                  ? { amount: product.price.value.amount, currency: product.price.value.currency }
                  : null
              }
              onPriceLevelChange={handlePriceLevelChange}
              onSellerVerdictChange={handleSellerVerdictChange}
              /** 🔵 MI-REVIEW-MATCH-DISPLAY-1 — 표시 분기 재료(배선 1개 · 같은 패턴). */
              onRepresentativeVerdictChange={handleRepresentativeVerdictChange}
              onMarketSignalChange={handleMarketSignalChange}
              onRequestPriceReview={handleRequestPriceReview}
              /* MI-FINAL-UX-3 — 수익성 요약 세 줄의 값. 상세 계산과 같은 함수의
                 같은 결과라, "요약은 확인 불가인데 상세에는 숫자가 있다"가
                 구조적으로 성립하지 않는다. */
              profitability={profitability}
              autoChecking={priceCheckPriming}
              autoCheckResult={autoCheckResult}
              /**
               * ══════════════════════════════════════════════════════════════
               * 🔴🔴🔴 WU-152 — **이 패널은 셀러 화면에서 «렌더하지 않는다»**
               * ══════════════════════════════════════════════════════════════
               *
               * 🔴 CEO 육안 FAIL(2026-10-22): 「Market Intelligence 가 또 하나의 거대한
               *    판단 화면으로 남아 있다」 · 「후보 연구 화면이 아직 살아 있다」.
               *    WU-149 가 격자 밖에서 후보 표 둘을 지웠지만, **이 패널 안쪽** 에
               *    여전히 ⒜ 조건부 판매 카드 ⒝ 수익성/환산 숫자 ⒞ 후보 구역들
               *    ⒟ 📚 검토 이력 ⒠ 판단 근거가 전부 서 있었다.
               *
               * 🟢🟢 **지우지 않고 «HIDDEN» 으로 둔다** — 이 값은 이 저장소가 이미
               *    쓰는 그 장치다(`stage-focus.ts` 가 커머스 탭에 쓰던 그 값):
               * ```
               * presentation === "HIDDEN"  →  **훅을 전부 돌린 뒤** `return null`
               *                               (그 파일 :2328 · 훅/effect 는 그 위)
               * ```
               * 🔴 그래서 **계산도 공급도 멈추지 않는다** — 특히
               *    `onMarketComparisonChange`(:2022 effect)가 그대로 발화해서
               *    위 「📊 시장 판매 판단」이 **데이터를 계속 받는다.**
               *    🔴 이 사실이 이 WU 의 전제다. 공급이 렌더 뒤로 가면 결론이 빈다.
               * 🔴 backend·API·후보 수집·MI·검토 저장 경로 **변경 0**(CPO STEP 4/5).
               */
              presentation="HIDDEN"
              onOpenDetail={openMarketDetail}
              // 되돌아갈 길은 "펼쳐 둔 상태"일 때만 준다 — ②가 현재 단계일 때
              // MI는 접을 수 있는 곁가지가 아니라 그 단계의 일 자체다.
              onCloseDetail={
                marketDetailOpen && workflow.currentStepKey !== "MARKET_JUDGING"
                  ? () => setMarketDetailOpen(false)
                  : undefined
              }
              /* MI/PRICE-1(CEO 지시, 2026-09-12) — ④ 💰 수익성의 접힘 안에 들어갈
                 상세 계산. 화면 전체에서 이 노드 하나뿐이고, 여기서 한 번 만들어
                 슬롯으로 내려보낸다(StageBody가 무거운 편집기를 ReactNode로 받는
                 것과 같은 규칙).

                 패널에 product를 넘기지 않는 이유는 그대로다 — 넘기면 가격을
                 고칠 때마다 MI를 다시 돌릴 배선이 생긴다. 노드는 이미 완성된
                 화면이라 패널이 그 안의 값을 읽을 수 없다. */
              priceCalculationDetail={priceCalculationDetail}
              /* MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 🌎 해외 시장 요약.
                 🔴 WU-141-R3 C-5 이후 이 값은 상수 `null` 이다(가격 owner 는 ① 하나).

                 🔴 WU-149 STEP 1 — 여기 있던 `onOpenDomesticEvidence` /
                 `onOpenOverseasEvidence` 두 드릴다운 props 를 **뺐다**. 열 대상(원자료
                 두 패널)이 셀러 화면에서 사라졌고, 그 props 는 **패널 안에서 한 번도
                 호출되지 않는다**(실측 호출 지점 0 — WU-141-R3 이 결론 영역을 올리면서
                 호출자를 잃었다). 🟢 패널의 prop 선언은 그대로 둔다(optional). */
              overseasMarketEvidence={overseasMarketEvidence}
              openPriceDetailRequest={priceDetailRequest}
              /**
               * 🔴🔴🔴 WU-132 ① — **MI 산출을 「📊 시장 가격 비교」 영역으로 넘긴다.**
               *
               * 전수검토가 찾은 구조적 사실: 그 영역의 두 패널은 **클라이언트가 자기
               * 검색을 돌려** 거르므로 `/check` 의 MI verdict 를 **한 번도 보지 않았다.**
               * 그래서 「MI 가 SAME 이라 판정한 후보」가 가격 비교에 **구조적으로 닿지
               * 못했다.** 🟢 이 state 가 그 공급선이고, 방향은
               * `ComparisonShopSearch.onEvidenceChange`(→ `overseasMarketEvidence`)와 **같다**.
               * 🔴 이 파일은 값을 **만들지 않는다** — 들고만 있는다(그 규약과 동일).
               */
              onMarketComparisonChange={setMarketComparison}
              /** 🔵 REFRESH-01 — 판정 저장 후 기존 GET 으로 MI 재조회(재분석 0). */
              reviewRefreshRequest={reviewRefresh.request}
              onReviewRefreshSettled={settleReviewRefresh}
              /**
               * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 잔여 — **두 번째 채널(상품 판단 요약).**
               *
               * 🔴 위 콜백과 **나란히** 둔다 — 같은 컴포넌트가 같은 사이클에 둘을 보고하므로
               *    요약과 후보가 서로 다른 시점 값으로 섞이지 않는다(CPO 추가 잠금).
               * 🔴 `setState` 를 **그대로** 넘긴다 — 참조가 고정돼 있고, 패널이 ref 로 잡으므로
               *    보고가 무한히 돌지 않는다(`onMarketComparisonChange` 와 같은 규약).
               * 🔴 이 파일은 값을 **만들지 않는다** — 들고만 있는다.
               */
              onJudgementSummaryChange={setJudgementSummary}
              /** 🔵 KIDS MI SPRINT 7 — 세 번째 채널(해외 판매처 원가 검토). 값은 서버 응답 그대로. */
              onOverseasCostReviewChange={setOverseasCostReview}
              /**
               * 🔴 WU-132 ④ — 후보 검토 구역의 **원본 ↔ 후보** 육안 비교용. 아래 두
               *    가격비교 패널에 넘기는 그 값과 **같은 값** 이다(두 화면이 서로 다른
               *    원본 사진을 보여주지 않는다). 🔴 판정·가격·집계에 들어가지 않는다.
               */
              originImageUrl={product.images[0] ? getSelectedImageUrl(product.images[0]) : null}
              originTitle={product.title.value}
            />
          ) : (
            /* 🔴 WU-152 — 패널이 셀러 화면에서 HIDDEN 이므로 그 **자리표시자도** 세우지
               않는다. 세우면 「Market Intelligence」 제목이 스냅샷 저장 전 한 프레임
               동안 다시 떠서 CEO 가 지적한 그 구조가 되돌아온다. */
            null
          )}

          {tab === "source" && (
            <StageBody
              focus={stageFocus}
              workflow={workflow}
              channels={registrationChannels}
              /* REWORK-4 §1(CEO 지시, 2026-09-14) — 여기 있던
                 `commerceManagement={<CommerceManagementSection …/>}`를 뺐다.
                 상품정보 탭에서 「🛒 커머스 관리정보」 섹션을 없앤다는 지시다.

                 🔴 저장을 뺀 것이 아니다 — 아래 롯데ON 탭이 넘겨받는
                 `channelInfo={product.lotteOnChannelInfo}` / `onChannelInfoChange`
                 는 그대로다. 그 배선이 c451e79가 고친 "탭을 옮기면 롯데ON 입력이
                 전부 사라지던" 버그의 수리이고, 여기서 지우면 그 버그가 그대로
                 돌아온다. 없앤 것은 그 값을 상품정보에서 한 번 더 읽어주던
                 읽기 전용 화면 하나뿐이다. */
              onGoToChannel={setTab}
              onApplyPrice={updateSalePriceKrw}
              /* N-05-A — 「등록할 커머스」. 채널 목록은 오른쪽 Action Center 와
                 같은 배열(registrationChannels)이다 — 두 벌로 갈리지 않는다. */
              commerceSelector={
                <CommerceSelector
                  channels={registrationChannels}
                  selected={selectedCommerces}
                  onToggle={toggleCommerce}
                  running={multiRunning}
                  outcomes={commerceOutcomes}
                  /* 🔴 ③ 에는 등록 버튼이 없다 — 여기서 정하는 것은 «어디에» 뿐이다.
                     [등록 준비 확인]은 고른 커머스 중 «확인이 남은 첫 채널» 로
                     데려간다(없으면 첫 선택 채널). 새 판정을 만들지 않고 이미
                     계산된 blockingCount 를 읽는다. */
                  onConfirm={() => {
                    /* N-06-B — 먼저 «확인» 을 돌린다(롯데ON 은 여기서만 검증한다).
                       그 다음 확인이 남은 첫 채널로 데려간다. */
                    void checkSelectedReadiness();
                  }}
                  lastAttempts={commerceLastAttempts}
                  checking={checkingReadiness}
                  missingByCommerce={missingByCommerce}
                  onFixRequest={requestFix}
                  /* N-07-01 2차 — ④ 모달이 보는 «그 값» 을 ③ 도 본다. 두 화면이
                     다른 KC 상태를 말할 수 없다. 탭을 안 열었으면 null 이고,
                     화면은 그때 「확인 전」이라고 «말한다»(해당 없음이 아니다). */
                  smartstoreKcStatus={smartStoreValidation?.kcStatus ?? null}
                />
              }
              /* N-05-C — ④ 의 실행 줄. 체크박스를 복제하지 않는다(CPO 지시 D). */
              commerceRunner={
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2">
                  <span className="text-xs text-text-secondary">
                    {selectedCommerces.length === 0
                      ? "③ 등록 준비에서 등록할 커머스를 먼저 고릅니다"
                      : `선택한 커머스 ${selectedCommerces.length}곳 — ${COMMERCE_ORDER.filter((id) =>
                          selectedCommerces.includes(id),
                        )
                          .map(commerceLabel)
                          .join(" · ")}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMultiConfirmOpen(true)}
                    disabled={selectedCommerces.length === 0 || multiRunning !== null}
                    className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-border disabled:text-text-tertiary"
                  >
                    {multiRunning ? "등록 중…" : "선택한 커머스 등록"}
                  </button>
                </div>
              }
              /* UX 2.5 — 바깥(판단 카드·해외 가격비교·상단 Flow)에서 온 "가격 좀
                 보자"는 요청. 카운터가 올라가면 StageBody가 가격 작업면을 펼친다. */
              openPriceSurfaceRequest={priceSurfaceRequest}
              /* 🔴 WU-149 STEP 6 — 여기 있던 `openMarketEvidenceRequest` 를 뺐다.
                 그 카운터가 열던 「📊 시장 가격 비교」 접힘은 **중복 가격 영역** 이라
                 StageBody 에서 같이 제거했다(가격 owner 는 하나 · `wu-149 M3`). */
              /* ════════════════════════════════════════════════════════════════
                 🔴🔴🔴 WU-149 STEP 1 — 여기 있던 `marketEvidence` 슬롯을 제거했다
                 ════════════════════════════════════════════════════════════════

                 🔴 그 슬롯에는 `DomesticShopSearch`·`ComparisonShopSearch` 둘이 있었다.
                    그 둘은 셀러에게 **후보 연구 과정** 을 보여주는 화면이다 — 자기 검색을
                    돌려(`/api/domestic-price-sources/search` · `/api/comparison/search`)
                    `mayShowCandidate` 로 거른 목록을 SIMILAR/보류까지 포함해 늘어놓고,
                    셀러가 후보를 하나씩 보며 **다시 판단하게** 만들었다.
                 🔴 그것이 CPO 가 지목한 모양이다 — 「후보를 많이 보여주는 것이 목적이
                    아니다. MI 가 판단하고 셀러는 **최종 가격 판단만** 한다」.
                 🟢 그래서 셀러가 보는 가격/판단 영역은 위 「📊 시장 판매 판단」 하나다.

                 🔴🔴 엔진은 한 줄도 지우지 않았다(그것이 이 WU 의 핵심 구분이다):
                   보존 — 두 컴포넌트 파일 · backend API 둘 · 후보 수집/보강 · MI ·
                          SAME 판정 · 판매상태 · 가격 추출 · 후보 검토 이력(📚)
                   제거 — 셀러 화면의 **렌더 트리** 하나
                 🔴 backend API 를 지우는 변이는 FAIL 해야 한다(`wu-149 M7`).
                 🔴 이 슬롯을 되살리는 변이도 FAIL 해야 한다(`wu-149 M1`).

                 🔴 속성 위치의 주석은 `{/* … *\/}` 가 아니라 **이 모양** 이어야 한다 —
                    1차 구현에서 그렇게 써서 JSX 를 깨뜨렸다(WU-136·WU-141-R3 가 같은
                    자리에 같은 경고를 남겼고 이번이 세 번째다). */
              surfaces={{
                source: (
                  <SourceDataView
                    product={product}
                    onUpdateField={updateField}
                    onUpdatePrice={updatePrice}
                    onUpdateKeywords={updateKeywords}
                    /* 🔴 P5.6 재작업 — 「상세설명 자동 작성」이 Source Data 로
                       왔다. 위 필수정보 영역에 있던 «그 함수» 그대로다. */
                    onGenerateDescription={generateDescriptionOnly}
                    /* 🔴 P5.6 P1-5 — 채널 탭이 쓰던 «그» setter 다. 옵션의
                       주인이 상품정보로 옮겨졌으므로 배선도 여기로 온다. */
                    onUpdateVariant={updateVariant}
                    /* 🔴 P5.6 P0-1 — 판매자 기본 재고. 원본 실측을 덮지 않고
                       「모르는 옵션」에만 적용된다(variantStockWithSellerDefault). */
                    onUpdateSellerDefaultStock={(value) =>
                      setProduct((prev) => {
                        if (value === undefined) {
                          const { sellerDefaultStock: _drop, ...rest } = prev;
                          return rest as typeof prev;
                        }
                        return { ...prev, sellerDefaultStock: value };
                      })
                    }
                    /* DELTA-B(CEO 지시, 2026-09-15) — 「네이버 쇼핑 카탈로그
                       모델명」의 "직접 입력 / 상세페이지에서 찾기" 라디오가 쓰는
                       setter. 채널 탭의 참조 버튼(onSetFieldReference)과 **같은
                       함수**다 — 두 화면이 서로 다른 상태 전이를 갖지 않는다. */
                    onSetModelNameReference={(referenced) => setFieldReference("modelName", referenced)}
                    exchangeRates={exchangeRates}
                  />
                ),
                images: (
                  <div className="space-y-2">

                    <ImageInlineEditor
                    product={product}
                    items={items}
                    thumbnails={thumbnails}
                    representativeId={representativeId}
                    onPreview={onPreviewImage}
                    onSetRepresentative={onSetRepresentative}
                    onToggleGalleryUsage={onToggleGalleryUsage}
                    onToggleDescriptionUsage={onToggleDescriptionUsage}
                    onMoveImage={onMoveImage}
                    onAddImage={onAddImage}
                    onRemoveImage={onRemoveImage}
                    addingImage={addingImage}
                    />
                  </div>
                ),
                /* UX 2.5(CEO 지시, 2026-09-11) — 화면 전체에서 **유일한**
                   PriceEditor 마운트 지점. 예전엔 PlatformPreview(채널 화면)
                   안에 있어서 스마트스토어/쿠팡 탭마다 편집기가 하나씩 떠 있었다 —
                   실제로는 채널별 가격이라는 개념이 데이터에 없는데도(모든
                   어댑터가 resolveListingPrice() 하나를 부른다) 화면만 그렇게
                   보였다. 여기 한 번만 만들어서 ③ 체크리스트에서 펼치든 아래
                   접힘에서 열든 같은 노드가 움직인다. 그 성질은 이번에도 그대로다.

                   MI/PRICE-1(CEO 지시, 2026-09-12) — 바뀐 것은 이 카드가 묻는
                   질문이다. 계산 사슬은 MI ④로 올라갔고 여기 남는 것은 확정
                   하나뿐이다: "권장 143,500원으로 팔 것인가." 그래서 계산에
                   필요하던 prop이 전부 상세 계산 쪽으로 옮겨갔고, 권장가는
                   숫자 하나로만 내려온다(그중 관부가세 입력은 MI-COST-POLICY-1
                   에서 아예 사라졌다 — 구매자 부담이라 판매자 원가가 아니다).

                   앵커 id를 노드 바깥에 붙이는 이유: 두 자리 중 어디에 놓이든
                   같은 id가 따라와야 handleRequestPriceReview의 스크롤이 성립한다. */
                price: (
                  <div id={PRICE_SURFACE_ANCHOR_ID} className="scroll-mt-4">
                    <PriceEditor
                      product={product}
                      recommendedPriceKrw={recommendedPriceKrw}
                      costLoading={displayCostBasis.kind === "LOADING"}
                      costUnresolvedReason={displayCostBasis.kind === "UNRESOLVED" ? displayCostBasis.reason : null}
                      onUpdateSalePriceKrw={updateSalePriceKrw}
                      /* 🔵🔵 UXC-⑥ UX(CEO 지시 2026-11-14) — "왜 이 값인가"의 답을
                         **여기서 펼친다.** 전에는 `onOpenPriceCalculation` 으로
                         **위쪽 가격 분석 카드** 로 스크롤해서, 판매가를 고치던 셀러가
                         편집 위치에서 이탈했다.

                         🔴 **사본을 만들지 않는다** — `priceCalculationDetail` 은
                            `:2076` 의 **그 노드 하나** 다(새 계산식 0 · A/B 혼합 0).
                         🟢 두 진입점이 충돌하지 않는다 — 위쪽 ⓘ 는
                            `priceDetailRequest > 0` 일 때만 그 자리에 그리고,
                            여기는 **자기 접힘 상태** 로만 그린다 ⟹ 앵커 id 중복 0.
                         🔴 `onOpenPriceCalculation` 은 **넘기지 않는다** — 넘기면
                            폴백이 아니라 「위로 점프」가 다시 이긴다. */
                      priceCalculationDetail={priceCalculationDetail}
                    />
                  </div>
                ),
                required: (
                  /* REWORK-11 ② — 네 번째 화면(상품정보)도 같은 resolver 결과를
                     본다. 브랜드 프로필이 채운 제조사를 이 목록이 계속 «불러오지
                     못한 항목»으로 세우면, 같은 상품에 대해 화면 두 곳이 반대로
                     말하게 된다. */
                  <>
                    <MissingFieldsBulkPanel
                      product={product}
                      onBulkApply={bulkSetFieldReference}
                    />
                    {/* ══ PRODUCT-INFO-UX-06 ⑤ (CEO 확정, 2026-10-03) ════════
                        이 상품만 상세페이지를 바꾼다. 🔴 설정 화면이 이미
                        「상품 등록 화면에서 이 상품만 다르게 바꿀 수도 있습니다」
                        라고 약속해 뒀는데 그 화면이 없었다.
                        🔴 커머스 탭이 아니라 «상품정보» 탭에 둔다 — 상세페이지는
                        세 채널 공통이고, CEO 지시(2026-08-24)가 채널별 이미지
                        관리를 일부러 걷어낸 자리다. */}
                    {sellerDefaultDetailBlocks && (
                      <ProductDetailBlocksPanel
                        sellerDefaultBlocks={sellerDefaultDetailBlocks}
                        override={detailOverride}
                        onChange={setDetailOverride}
                        productImageUrls={product.images
                          .map((img) => getSelectedImageUrl(img))
                          .filter((url): url is string => !!url)}
                      />
                    )}
                    {/* ══ 🔴 P5.6 재작업(CEO 실측, 2026-10-09) — **이 자리의 「상세설명」을 지웠다.** ══

                        CEO: 「source data · 필수정보 두 곳에 상세설명이 존재한다.
                        Source Data 쪽이 UI/UX 상 맞고 필수정보 쪽은 제거. 자동
                        작성 기능도 Source Data 로 이동」.

                        여기 있던 것: 「상세설명」 제목 + [상세설명 자동 작성] 버튼
                        + descriptionKo 편집칸. 전부 SourceDataView 의 「상세설명」
                        Row 로 옮겼다(같은 `generateDescriptionOnly` · 같은
                        `updateField("descriptionKo")` — 새 함수를 만들지 않았다).

                        🔴 URGENT ④(CPO 확정, 2026-10-03)의 판단은 그대로 지킨다 —
                           문구에 「AI」를 쓰지 않고, content("AI 콘텐츠") 탭도
                           준비중 그대로다. 이것은 LLM 이 아니라 기존 상품
                           데이터를 조립하는 결정론적 템플릿이기 때문이다. */}
                  </>
                ),
              }}
              archive={
                <>
                  {snapshotId && <AuditLogPanel snapshotId={snapshotId} />}
                  {/**
                   * ══════════════════════════════════════════════════════════
                   * 🔵🔵🔵 UX-CONSOLIDATION ② — **BACKLOG 를 셀러 화면에서 뺀다**
                   * ══════════════════════════════════════════════════════════
                   *
                   * 🔴 CEO 지시(2026-11-14) — 「스마트스토어 등록」·「AI 브랜드 추천
                   *    고도화」 같은 **내부 개발 로드맵** 이 판매자 화면에 떠 있었다.
                   *    판매자에게 우리 개발 계획을 보여주지 않는다.
                   * 🟢 **컴포넌트(`BacklogPanel`)는 지우지 않았다** — 목록 자체는
                   *    그 파일에 그대로 있고 되살리려면 이 자리에 한 줄만 넣으면 된다.
                   *    (지시서 §2 「다른 내부 문서/개발 관리 기능에 있다면 보존한다」)
                   * 🔴 `AuditLogPanel`(변경 이력)은 **셀러의 기록** 이라 그대로 둔다.
                   */}
                </>
              }
            />
          )}

          {tab === "content" && (
            <AIContentPanel
              product={product}
              onGenerate={generateContent}
              onUpdateField={updateField}
              onUpdateKeywords={updateKeywords}
            />
          )}

          {tab === LOTTEON_TAB && (
            <LotteOnRegistrationPanel
              product={product}
              snapshotId={snapshotId}
              jobKey={jobKey}
              /* 가격은 기존 단일 출처를 그대로 탄다 — PriceEditor/어댑터가 쓰는
                 것과 같은 환율·반올림을 서버에 그대로 넘겨서, 화면에 보인
                 권장 판매가격과 롯데ON에 나가는 금액이 같은 계산을 거치게 한다. */
              liveRates={exchangeRates?.rates}
              roundingUnit={priceRoundingUnit ?? undefined}
              /* LOTTEON COMMERCE SPRINT 3 — 공통 정보를 **다시 계산해서** 넘기지
                 않는다. 화면이 이미 갖고 있는 listingPrice(위 useMemo, 상품정보
                 가격 화면과 같은 숫자)를 그대로 내려보낸다. 패널이 자기 가격을
                 계산하기 시작하면 같은 상품의 가격이 화면 안에 두 벌 생긴다. */
              commonPrice={{ priceKrw: listingPrice.priceKrw, resolved: listingPrice.source !== "UNRESOLVED" }}
              /* 공통 분류는 **읽기 전용**으로만 내려간다 — 반환 타입에
                 CategorySelection이 없으므로(lotteon-channel-form.ts) 롯데ON에서
                 고른 번호가 categoryMappings로 되돌아 흘러갈 경로 자체가 없다. */
              commonCategorySources={lotteOnCommonCategorySources}
              /* REWORK 커머스 탭 구조 통일(CEO 지시, 2026-09-14) — 셀러 설정은
                 **읽기 전용**으로만 내려간다. 이 패널에는 셀러 설정을 고치는
                 setter가 없다(설정 화면 하나에서만 고친다). 스마트스토어·쿠팡이
                 settingsMissing/settingsRecommended로 /settings를 가리키는 것과
                 같은 원칙이고, 같은 프로필을 읽는다. */
              sellerSettings={lotteOnSellerSettings}
              /* 3층 구조 재정렬(CEO 지시, 2026-09-14) — 롯데ON 관리정보는 이제
                 상품 수준에 있다. 패널은 이 값으로 폼을 초기화하고, 입력이
                 바뀌면 그대로 올려보낸다(스마트스토어·쿠팡의
                 channelPriceOverrides와 같은 층·같은 저장 경로다). */
              channelInfo={product.lotteOnChannelInfo}
              onChannelInfoChange={updateLotteOnChannelInfo}
              /* 공통 정보를 고치는 화면은 상품정보 하나뿐이다. */
              onEditCommonInfo={() => setTab("source")}
              /* 탭 배지/준비상태 줄이 쓸 값. 패널이 서버 검증 결과를 센 값을
                 그대로 올려보낸다 — 여기서 다시 판정하지 않는다. */
              onReadinessChange={handleLotteOnReadinessChange}
              onRegistered={handleLotteOnRegistered}
              /* REWORK-10 A — 스마트스토어·쿠팡과 **같은 값**이다. */
              manufacturerResolution={manufacturerResolution}
            />
          )}

          {/* LOTTEON SPRINT 2 — 롯데ON 탭은 이 블록에 들어오지 않는다.
              isPlatformTab()으로 명시해 PLATFORM_ADAPTERS를 인덱싱하는 자리와
              완전히 분리한다(listing은 롯데ON에서 항상 null이지만, 그 사실에
              의존하지 않고 조건에 직접 적는다). */}
          {/* ══════════════════════════════════════════════════════════════
              P0-CHANNEL-03 F-10 — 서버가 되물었으면 «여기» 에 세운다.

              🔴 이 패널이 보이는 동안 채널로 나간 요청은 0건이다. 셀러가 직접
              누를 때까지 아무것도 만들지 않는다.
              🔴 지금 보고 있는 탭의 질문만 보여준다 — 다른 채널의 동의를 이
              화면에서 받으면 무엇에 답하는지 알 수 없다. */}
          {/* ══════════════════════════════════════════════════════════════
              P0-CHANNEL-03 F-12b — 🔴 「이미 나가 있는데 연결이 없는」 상태를
              화면에서 «풀 수 있게» 한다.

              063 이전에 등록된 상품이 여기 해당한다. 예전에는 등록을 눌러도
              조용히 막히기만 해서 셀러가 할 수 있는 일이 없었다 — 콘솔도 SQL 도
              쓰지 않고 버튼 하나로 끝나야 한다.

              🔴 자동으로 잇지 않는다. 근거를 보여주고 «사람이» 누른다
              (PHASE D-2: 기존 snapshot 은 사람이 확인한 뒤에만 연결한다). */}
          {isPlatformTab(tab) && registrationStateFor(tab).basis === "ATTEMPT_ONLY" && (
            <LegacyLinkPanel
              commerceId={tab}
              commerceLabel={commerceLabel(tab)}
              externalProductId={registrationStateFor(tab).externalProductId}
              onLinked={() => void refreshAttempts()}
            />
          )}

          {/* ══════════════════════════════════════════════════════════════
              P0-CHANNEL-03 F-14-3 — 🔴 «연결을 아는» 상품만 고칠 수 있다.

              연결이 없으면 위 LegacyLinkPanel 이 먼저 서고(그것을 풀어야
              어느 외부 상품을 고치는지 알 수 있다), 여기는 나오지 않는다.

              🔴 SmartStore 만이다. Coupang·LotteON 의 수정은 아직 UNKNOWN 이고
              (channel-lifecycle 의 capability 표), 「확인되지 않았다」를
              「수정 가능」으로 올리지 않는다. */}
          {/* 🔴 F-14-7b — 불러오기 버튼과 실패 문구는 «우측 고정 기둥» 으로
              옮겼다(ChannelEditLoaderCard). 여기 남는 것은 불러온 뒤의 «항목별
              지금 값 ↔ 보낼 값» 뿐이다 — 한 기능을 두 군데서 찾게 하지 않는다. */}
          {channelEdit?.commerceId === tab && channelEditInput && (
            <ChannelEditPanel
              /* 🔴 라벨도 «지금 채널» 이다. 고정하면 쿠팡 탭에서 화면이
                 「스마트스토어」라고 말한다. */
              commerceLabel={commerceLabel(channelEdit.commerceId)}
              model={channelEdit.model}
              /* 🔴 우측 요약과 «같은» 초안이다(channelEditInput 하나에서 온다).
                 각자 투영하면 좌우가 다른 변경을 말한다. */
              draft={channelEditInput.draft}
              touched={channelEditInput.touched}
            />
          )}

          {/* ══════════════════════════════════════════════════════════════════
              P5.5-H(CPO 결정 ㉮, 2026-10-08) — **「이미 등록됨」의 다음 칸.**

              실측(JOB-261008-003): 중복은 맞게 막혔는데 거기서 끝이라 수정도
              등록도 못 했다. 기존 연결은 형제 작업(JOB-261008-002)에 있었다.

              🔴 여기서 «연결하지 않는다». 연결을 옮기면 두 Product 가 한
                 외부상품을 가리켜 다음 UPDATE 의 기준이 사라진다. 형제 작업은
                 연결을 이미 갖고 있으므로 그쪽으로 «보낸다» — DB 쓰기 0.
              🔴 error.message 를 문자열로 뒤지지 않는다. 서버가
                 existingRegistration 에 구조화해 실어 준다(F-10 과 같은 규약).
              🔴 siblingJobKey/snapshotId 가 없으면 버튼을 만들지 않는다 —
                 갈 곳 없는 「이동」은 고치기 전과 같은 막다른 길이다.
          ══════════════════════════════════════════════════════════════════ */}
          {(() => {
            /* 🔴 `tab` 은 "source"·"content"·롯데ON 도 될 수 있다. 기존
               `isPlatformTab` 을 쓴다 — 새 narrowing 을 만들면 한쪽만 갈라진다.
               🔴 롯데ON 은 `listingResults` 에 자리가 «없다»(결과 모양이 다르다).
                  서버는 이미 같은 칸을 내려보내지만 화면 배선은 별 작업이다 —
                  없는 것을 있는 척하지 않고 여기서는 제외한다. */
            if (!isPlatformTab(tab)) return null;
            const commerceTab = tab;
            const found = listingResults[commerceTab]?.existingRegistration;
            if (!found || found.kind !== "EXISTING_CONNECTION_FOUND") return null;
            const moveTo = found.siblingJobKey && found.siblingSnapshotId ? found.siblingSnapshotId : null;
            return (
              <div
                data-testid="existing-registration-notice"
                className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4"
              >
                <p className="text-sm font-semibold text-amber-900">
                  이미 {commerceLabel(commerceTab)}에 등록된 상품입니다.
                </p>
                <p className="mt-1 text-sm text-amber-900">
                  상품번호 <b>{found.externalProductId}</b>
                  {found.siblingJobKey ? (
                    <>
                      {" · 기존 등록 작업 "}
                      <b>{found.siblingJobKey}</b>
                      {" 에서 수정할 수 있습니다."}
                    </>
                  ) : (
                    " · 기존 등록 작업을 찾았지만 작업 번호를 확인하지 못했습니다."
                  )}
                </p>
                {moveTo && (
                  <a
                    data-testid="existing-registration-move"
                    href={`/pipeline?resume=${encodeURIComponent(moveTo)}`}
                    className="mt-3 inline-block rounded-md bg-amber-600 px-3 py-2 text-sm font-semibold text-white"
                  >
                    기존 등록 작업으로 이동
                  </a>
                )}
              </div>
            );
          })()}

          {recreateConsent && recreateConsent.platform === tab && (() => {
            const target = recreateConsent.platform;
            /* 🔴 먼저 닫고 나서 보낸다 — 열어 둔 채로 두면 한 번 더 눌러
               상품을 두 개 만들거나 전체 교체를 두 번 보낼 수 있다. */
            const confirm = (options: { confirmRecreate?: boolean; confirmUpdate?: boolean }) => {
              setRecreateConsent(null);
              void confirmListing(target, options);
            };
            const shared = {
              commerceLabel: commerceLabel(target),
              request: recreateConsent.request,
              busy: listingProgress != null,
              onCancel: () => setRecreateConsent(null),
            };
            /* 🔴 물어보는 «내용» 이 다르므로 화면도 다르다. RECREATE 는
               「상품이 하나 더 생긴다」를 묻고, UPDATE 는 「전체를 교체한다」를
               묻는다 — 같은 문구로 물으면 둘 중 하나는 거짓이 된다. */
            return recreateConsent.request.operation === "UPDATE" ? (
              <UpdateConfirmPanel {...shared} onConfirm={() => confirm({ confirmUpdate: true })} />
            ) : (
              <RecreateConsentPanel {...shared} onConfirm={() => confirm({ confirmRecreate: true })} />
            );
          })()}

          {listing && isPlatformTab(tab) && (
            <PlatformPreview
              product={product}
              listing={listing}
              categoryCandidates={categoryCandidates}
              listingStatus={effectiveListingStatus}
              listingResult={listingResults[tab]}
              naverValidation={smartStoreValidationEligible ? smartStoreValidation : null}
              naverValidationLoading={smartStoreValidationEligible ? smartStoreValidationLoading : false}
              naverValidationError={smartStoreValidationEligible ? smartStoreValidationError : null}
              onRetryNaverValidation={retrySmartStoreValidation}
              /* ══════════════════════════════════════════════════════════════
                 P0-CHANNEL-03 F-14-5 — 우측 기둥의 «수정 요약».

                 🔴 기준값은 좌측 Editor 와 «같은 것» 이다 — 같은 model, 같은
                 초안(channelEditInput). 요약이 Snapshot 이나 별도 API 를 읽으면
                 좌우가 다른 말을 한다.

                 🔴 불러오지 않았으면 서지 않는다 — 읽지 않은 기준값으로 「무엇이
                 바뀐다」를 말할 수는 없다. */
              editSummary={
                /* 🔴 커머스 «이름» 을 나열하지 않는다 — 어댑터가 있는 커머스만
                   수정 화면을 가진다(`editAdapterFor`). 커머스가 늘어도 이 줄은
                   그대로이고, 어댑터가 없으면 아무 약속도 하지 않는다. */
                isPlatformCommerce(tab) &&
                editAdapterFor(tab) &&
                registrationStateFor(tab).basis === "CHANNEL_PRODUCT" ? (
                  channelEdit?.commerceId === tab && channelEditInput ? (
                    <ChannelEditSummary
                      commerceLabel={commerceLabel(tab)}
                      model={channelEdit.model}
                      draft={channelEditInput.draft}
                      touched={channelEditInput.touched}
                      busy={listingProgress != null}
                      /* 🔴 여기서 PUT 하지 않는다. 등록과 «같은 문» 을 지나 서버가
                         UPDATE 인지 정하고, 전체 교체 확인 화면(F-13)이 한 번 더
                         묻는다 — 이 버튼이 곧 전송이 되면 확인 절차가 사라진다. */
                      onSubmit={() => void confirmListing(tab)}
                    />
                  ) : (
                    /* 🔴 F-14-7b — 「불러오기 전」도 «같은 자리» 에 선다. 불러오기
                       버튼만 왼쪽에 두면 셀러는 수정 기능을 두 군데서 찾는다. */
                    <ChannelEditLoaderCard
                      commerceLabel={commerceLabel(tab)}
                      loading={channelEditLoading}
                      note={channelEditNote}
                      onLoad={() => void loadChannelEdit()}
                    />
                  )
                ) : undefined
              }
              naverResolved={smartStoreValidationEligible ? smartStoreResolved : undefined}
              compliancePreview={complianceReportPreview}
              payloadPreview={payloadPreviewEligible ? payloadPreview : null}
              payloadPreviewUnavailableReason={payloadPreviewEligible ? payloadPreviewUnavailableReason : null}
              onReadinessChange={(state, priorityItems, requiredTotal) =>
                handleReadinessChange(tab, state, priorityItems, requiredTotal)
              }
              onUpdateField={updateField}
              /* UX 2.5 — [상품정보 가격 계산 →]은 상품의 기준가를 고치러 간다. */
              onRequestPriceReview={handleRequestPriceReview}
              /* PHASE 3.2 — 이 채널에만 적용되는 최종 등록가격. tab이 곧 채널이라
                 다른 채널의 값을 건드릴 경로 자체가 없다. */
              onUpdateChannelPrice={(amountKrw) => updateChannelPriceKrw(tab, amountKrw)}
              /* 채널 최종가를 지우면 돌아갈 값 = 상품정보 최종 판매가격.
                 listingPrice는 이미 위에서 상품 기준으로만 계산된 값이다
                 (채널 값이 섞이지 않는다 — 그래서 여기 그대로 쓸 수 있다). */
              productPriceKrw={listingPrice.priceKrw}
              onSelectCategory={(candidate) => selectCategory(tab, candidate)}
              onFixTextField={updateField}
              onSetFieldReference={setFieldReference}
              onUpdateNoticeOverride={updateNoticeOverride}
              onUpdateChildCertification={updateChildCertification}
              onUpdateKcDeclaration={updateKcDeclaration}
              coupangApproval={{ requestApproval: coupangRequestApproval, onChange: setCoupangRequestApproval }}
              onUpdateCoupangBrandPick={(pick) =>
                setProduct((prev) => {
                  if (!pick) {
                    const { coupangBrandPick: _removed, ...rest } = prev;
                    return rest as typeof prev;
                  }
                  return { ...prev, coupangBrandPick: pick };
                })
              }
              onFixNumberField={updateNumberField}
              onOpenListingModal={openListingModal}
              onRetryListing={retryListing}
              onFetchCoupangCategory={tab === "coupang" ? fetchCoupangCategoryRecommendation : undefined}
              coupangCategoryFetching={coupangCategoryFetching}
              naverCategoryLoading={naverCategoryLoading}
              naverCategoryError={naverCategoryError}
              onRetryNaverCategory={retryNaverCategory}
              coupangSearchCandidates={tab === "coupang" ? coupangSearchCandidates : undefined}
              coupangSearchAttempted={coupangSearchAttempted}
              coupangRecommendAttempted={coupangRecommendAttempted}
              categoryTraceLog={categoryTraceLog}
              coupangResolverDecision={tab === "coupang" ? coupangResolverDecision : null}
              categoryMeta={tab === "coupang" ? categoryMeta : null}
              categoryMetaLoading={tab === "coupang" && categoryMetaLoading}
              categoryMetaError={tab === "coupang" ? categoryMetaError : null}
              categoryFieldOverrides={product.categoryFieldOverrides}
              onUpdateCategoryFieldOverride={updateCategoryFieldOverride}
              resolvedCategoryFields={resolvedCategoryFields}
              productOptionGroups={product.optionGroups}
              settingsMissing={tab === "coupang" ? (coupangSettingsMissing ?? undefined) : undefined}
              settingsRecommended={tab === "coupang" ? (coupangSettingsRecommended ?? undefined) : undefined}
              developerMode={developerMode}
              jobKey={jobKey}
              /* REWORK-10 A — 세 채널이 같은 제조사 resolver 결과를 받는다. */
              manufacturerResolution={manufacturerResolution}
            />
          )}

          {/* N-3.38 — 플랫폼 탭에는 그 플랫폼 이력만 보인다(예: SmartStore 탭에
              Coupang 등록 이력이 섞여 보이던 문제 수정). source/content 탭은 특정
              플랫폼이 아니라 전체를 보여준다(기존 동작 유지). */}
          <RegistrationHistoryPanel
            history={
              tab !== "source" && tab !== "content"
                ? registrationHistory.filter((entry) => entry.platform === tab)
                : registrationHistory
            }
          />
        </div>

        {/* ── 화면에 단 하나뿐인 Action Center ────────────────────────────
            탭 분기 밖에 있으므로 어느 탭에서도 이것 하나다. 본문이 이미 갖고
            있는 블록(③의 체크리스트 / ④·채널 화면의 등록 행동)은 여기서 한
            줄로 접힌다 — 같은 목록을 두 번 두지 않는다(stage-focus.ts). */}
        <div className={channelOwnsPillar ? "hidden" : "order-1 lg:order-2"}>
          {!channelOwnsPillar && (
          <ActionCenter
            channelActionMode={workflow.currentStepKey === "COMMERCE_REGISTERING" ? "REGISTER" : "CHECK"}
            verdict={resolveSellVerdictCopy(sellVerdict, representativeCode, needsInfoFacts)}
            verdictPending={!verdictReported}
            verdictMode={stageFocus.actionCenter.verdict}
            checklist={actionChecklist}
            checklistMode={stageFocus.actionCenter.checklist}
            channels={registrationChannels}
            channelsMode={stageFocus.actionCenter.channels}
            currentStageLabel={workflow.current.label}
            currentTodo={workflow.currentSubStep?.label ?? null}
            onOpenVerdict={openMarketDetail}
            onGoToChannel={setTab}
          />
          )}
        </div>
      </div>

      {/* N-05-C — 다중 등록의 최종 확인. 🔴 «같은 모달» 을 쓴다 — 단독 등록과
          다른 확인 절차를 만들면 어느 쪽이 진짜 게이트인지 알 수 없어진다.
          모달이 실제로 읽는 네 칸만 채워 넣는다(그 계약은 REWORK-7 ⑤에서 이미
          롯데ON 때문에 좁혀져 있다). */}
      {multiConfirmOpen && (
        <ListingConfirmationModal
          listing={{
            platformLabel: `선택한 커머스 ${selectedCommerces.length}곳 (${COMMERCE_ORDER.filter((id) =>
              selectedCommerces.includes(id),
            )
              .map(commerceLabel)
              .join(" · ")})`,
            title: product.titleKo.value.trim() || product.title.value,
            priceKrw: listingPrice.priceKrw ?? 0,
            priceSource: listingPrice.source,
          }}
          /* 🔴 한 채널이라도 실제 API 를 부르면 LIVE 다 — 「전송 안 됨」으로
             읽히는 문구를 띄운 채 실등록이 나가지 않게 한다. */
          mode={
            COMMERCE_ORDER.filter((id) => selectedCommerces.includes(id)).some(
              (id) => !isPlatformCommerce(id) || resolveExecutionMode(id) === "LIVE",
            )
              ? "LIVE"
              : "DRY_RUN"
          }
          /* ════════════════════════════════════════════════════════════════
             🔴 N-07-01(CEO 확정, 2026-09-24) — **다중 등록도 KC 확인을 거친다.**

             여기 이 두 줄이 없어서 단독 등록과 다중 등록의 «등록 가능 여부» 가
             갈리고 있었다. 모달이 KC 카드를 못 그리니 확인 체크박스도 없고,
             seller_compliance_confirmations 기록도 남지 않는다. 그러면 서버의
             isKcStatusRegistrable(SELLER_REVIEW_REQUIRED, null) 이 false 라
             **단독으로는 되는 상품이 다중으로는 거절된다.**

             payload 는 같은데 등록 결과가 갈리는 상태였다(Single ≠ Multi).
             E-1 은 단독 경로였고 인증정보가 이미 채워져 있어 드러나지 않았다.

             🔴 스마트스토어를 «고른 경우에만» 넘긴다 — 고르지 않았는데 KC 카드가
             뜨면 셀러는 지금 하지도 않을 등록의 확인을 요구받는다. */
          smartstoreKcStatus={
            selectedCommerces.includes("smartstore") ? (smartStoreValidation?.kcStatus ?? null) : undefined
          }
          /* P0-KC-SAFETY — 판매자가 무엇을 보증하는지 «보고» 확인하게 한다.
             표시 전용이다 — payload 는 이 값을 여기서 읽지 않는다. */
          smartstoreChildCertification={
            selectedCommerces.includes("smartstore") ? (product.childCertification.value ?? null) : undefined
          }
          /* P0-KC-03 — 쿠팡을 «고른 경우에만» 묻는다. 고르지 않은 채널의
             고시 문구를 확인하라고 하지 않는다. */
          coupangKcNotices={selectedCommerces.includes("coupang") ? coupangKcNotices : undefined}
          coupangApproval={
            selectedCommerces.includes("coupang")
              ? { requestApproval: coupangRequestApproval, onChange: setCoupangRequestApproval }
              : undefined
          }
          smartstoreCategoryCode={
            selectedCommerces.includes("smartstore")
              ? isVerifiedCategorySelected(categoryMappings.smartstore) &&
                categoryMappings.smartstore.candidate?.platform === "smartstore"
                ? categoryMappings.smartstore.candidate.id
                : null
              : undefined
          }
          progress={multiRunning ? "SENDING" : null}
          snapshotId={snapshotId}
          jobKey={jobKey}
          onCancel={() => {
            if (multiRunning) return; // 전송이 시작된 뒤에는 닫지 않는다(단독 등록과 같은 규칙).
            setMultiConfirmOpen(false);
          }}
          onConfirm={() => {
            void registerSelected().finally(() => setMultiConfirmOpen(false));
          }}
        />
      )}

      {confirmingPlatform && listing && (
        <ListingConfirmationModal
          listing={listing}
          mode={resolveExecutionMode(confirmingPlatform)}
          smartstoreKcStatus={confirmingPlatform === "smartstore" ? (smartStoreValidation?.kcStatus ?? null) : undefined}
          smartstoreChildCertification={
            confirmingPlatform === "smartstore" ? (product.childCertification.value ?? null) : undefined
          }
          smartstoreKcDeclaration={confirmingPlatform === "smartstore" ? product.smartStoreKcDeclaration : undefined}
          /* P0-KC-08 — KC 확인 때문에 열렸을 수 있으므로, 등록을 막는 이유를
             모달이 «직접» 들고 있어야 한다. 비어 있으면 등록 가능. */
          readinessBlockers={
            effectiveListingStatus === "DRAFT"
              ? (mergedReadiness[confirmingPlatform]?.priorityItems ?? []).map((i) => i.label)
              : []
          }
          coupangKcNotices={confirmingPlatform === "coupang" ? coupangKcNotices : undefined}
          coupangApproval={
            confirmingPlatform === "coupang"
              ? { requestApproval: coupangRequestApproval, onChange: setCoupangRequestApproval }
              : undefined
          }
          smartstoreCategoryCode={
            confirmingPlatform === "smartstore"
              ? (isVerifiedCategorySelected(listing.category) &&
                  listing.category.candidate?.platform === "smartstore"
                  ? listing.category.candidate.id
                  : null)
              : undefined
          }
          snapshotId={snapshotId ?? null}
          jobKey={jobKey ?? null}
          progress={listingProgress}
          onCancel={cancelListingModal}
          onConfirm={confirmListing}
        />
      )}
    </section>
  );
}

function TabButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      title={disabled ? "다음 스프린트에 제공될 예정입니다" : undefined}
      className={`flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors ${
        disabled
          ? "cursor-not-allowed border-b-2 border-transparent text-text-tertiary"
          : active
            ? "border-b-2 border-primary text-primary"
            : "border-b-2 border-transparent text-text-secondary hover:text-text-primary"
      }`}
    >
      {children}
    </button>
  );
}

/** 작고 둥근 muted pill — 비활성 탭 옆에 붙어 "곧 제공될 기능"임을 알려준다. */
function SoonBadge() {
  return (
    <span className="rounded-full bg-background px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-text-tertiary">
      SOON
    </span>
  );
}


/** N-4.08 STEP6-4 — 탭 옆에 붙는 🟢🟡🔴 점. RegistrationStatusBanner(탭 안,
 * 자세한 4-state)와 다른 판정을 새로 만들지 않는다 — readinessStateToLevel()이
 * 그 4-state를 3단계로 이름만 바꾼 값을 그대로 받아 그린다. */
function ReadinessLevelDot({ level }: { level: ReadinessLevel }) {
  const color = level === "GREEN" ? "bg-success" : level === "YELLOW" ? "bg-warning" : "bg-error";
  return <span className={`inline-block h-2 w-2 rounded-full ${color}`} aria-label={level} />;
}

/** N-4.07 Sprint(대표님 지시: "가격 데이터가 없다고 🔴로 처리하면 안 된다 —
 * ⚪ 판단불가를 별도로 둔다") — ReadinessLevelDot과 같은 모양이지만 UNKNOWN(회색)
 * 한 단계가 더 있다. 등록 3-state(GREEN/YELLOW/RED)에는 이 값이 없다 — 가격
 * 데이터 부재가 등록 차단과 무관하기 때문에 억지로 그 타입에 끼워넣지 않는다. */
function PriceLevelDot({ level }: { level: PriceLevel }) {
  const color =
    level === "GREEN" ? "bg-success" : level === "YELLOW" ? "bg-warning" : level === "RED" ? "bg-error" : "bg-border";
  return <span className={`inline-block h-2 w-2 rounded-full ${color}`} aria-label={level} />;
}
