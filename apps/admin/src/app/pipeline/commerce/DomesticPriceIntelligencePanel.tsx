"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  priceLevelFromVerdict,
  type PriceLevel,
  type UnifiedPriceDecision,
  type BuyerImportChargeEstimate,
  /** 🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **타입만** 가져온다(계산은 서버가 한다). */
  type ReferenceProfitabilityResult,
} from "@commerce/pricing";
// P-9-A(대표님 지시, 2026-08-30) — @commerce/crawler 루트 배럴(index.ts)은
// playwright-core/browser-launcher를 함께 export한다. 클라이언트 컴포넌트에서
// 루트로 import하면 Node 전용 모듈(tls/fs)이 브라우저 번들에 끌려 들어와
// next build가 깨진다 — 순수 함수 파일만 직접 가리켜서 배럴을 우회한다.
import { sortDomesticCandidatesByTrust } from "@commerce/crawler/src/comparison-search/display-priority";
import { matchEvidenceClass } from "@commerce/crawler/src/comparison-search/match-truth-rank";
import type { MatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
/** 🔴 WU-022 — transient 후보 구역. 저장되지 않는 값만 다루는 **표시 전용** 컴포넌트다. */
/** 🔴 WU-030 — 결론을 한 덩어리로 모으는 요약 블록(표시 전용 · 계산 0). */
/**
 * 🔵🔵 IDENTITY-EVIDENCE-API-UI-1 — 원본 ↔ 후보 **근거 대조** 화면.
 * 🔴 표시 전용이다 — 판정/가격/집계 어휘를 이 경로에 넣지 않는다.
 */
import { IdentityEvidencePanel, type IdentityEvidencePayload } from "./IdentityEvidencePanel";
/**
 * 🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **이 패널은 요약을 더 이상 «그리지» 않는다.**
 *
 * 🔴 그려야 할 자리가 바뀌었다(격자 밖 최상단) — 그래서 `ProductJudgementSummary`
 *    컴포넌트 import 가 사라지고 **입력 타입만** 남는다. 🟢 입력을 만드는 규칙은
 *    `buildJudgementSummaryInput`(이 파일 · 아래)이 그대로 들고 있다.
 */
import type { JudgementSummaryInput } from "./judgement-summary";
import { needsInfoCopy, needsInfoFactsOf, type NeedsInfoFacts } from "./judgement-summary";
/**
 * 🔴🔴 WU-132 ③ — **`OverseasReferencePrice` 를 이 패널이 더 이상 그리지 않는다.**
 *    그 두 블록은 「📊 동일상품 가격 비교」(`MarketPriceComparison`)로 옮겨 갔다 —
 *    가격 비교 영역을 **둘 두지 않기** 위해서다. 🟢 집계 타입만 계속 쓴다.
 */
import type { OverseasPriceSummary } from "./overseas-reference";
import {
  GeminiTransientCandidates,
  SUPPLIED_URL_HEADING,
  /** 🔴 WU-130 — 해외 자동검색 구역의 머리 문구. owner 는 그 컴포넌트 파일이다. */
  OVERSEAS_AUTO_HEADING,
  /** 🔴 WU-132 — 재투입 구역의 머리 문구. 같은 owner 다. */
  REVIEWED_SAME_HEADING,
  /** 🔴 E2E-04 — 다섯째·여섯째 출처의 머리 문구. 같은 owner 다. */
  DOMESTIC_LISTING_HEADING,
  AI_SEARCH_HEADING,
  WEAK_CANDIDATE_HEADING,
  WEAK_CANDIDATE_SCOPE_NOTICE,
  DOMESTIC_REVIEW_HEADING,
  /** 🔴 WU-141-R2 — 탐색 과정 전체를 덮는 하나의 접힘 라벨. */
  JUDGEMENT_BASIS_LABEL,
  DOMESTIC_REVIEW_EMPTY,
  /** 🔴 WU-131 — 📚 이전에 확인한 후보 구역. owner 는 그 컴포넌트 파일이다. */
  ReviewHistorySection,
  type ReviewHistoryRow,
  type ReviewSaveState,
  type HumanReview,
  SUPPLIED_URL_INPUT_NOTICE,
  SUPPLIED_URL_INPUT_SUMMARY,
  type GeminiTransientRow,
} from "./GeminiTransientCandidates";
/**
 * 🔵🔵 CORE-E2E-CLOSE-04 — 후보 선택 저장의 **유일한 구현** 이다(여기서 «옮겼다»).
 * 🔴 이 파일에 `candidate-reviews` POST 를 다시 쓰지 않는다(CPO §4).
 */
import { useCandidateReview } from "./use-candidate-review";
import type { SellerConfirmationRow } from "./SellerConfirmationSection";
// MATCHING-UNIFY-1 — 국내 가격비교 표와 같은 라벨을 쓰기 위한 공통 매핑.
import { domesticMatchDisplay, matchEvidenceNote, identityMatchDisplay } from "./match-display";
/**
 * 🔴🔴 WU-141-R3 §4 — **가격 판단 owner 는 「📊 시장 판매 판단」 하나다.**
 *    되물음 문구의 「해외 가격이 있는가」도 **그 함수들** 에서 읽는다(사본 0).
 */
import {
  buildMarketJudgement,
  buildPriceGuide,
  type DomesticPriceEligibility,
  type DomesticPriceEvidenceView,
} from "./mi-same-candidates";
// MI 2.0 PHASE 1 — 판매 판단의 근거를 4축으로 분해해 보여준다(새 판정 아님).
import { computeRadar, type RadarSearchInterest, type RadarMatchTruth } from "@commerce/pricing";
// MI-POLISH-2(CEO 지시, 2026-09-12) — MiVerdictAxes(판정 아래 축 세 줄)를 더
// 이상 쓰지 않는다. 축은 "판단 근거"이지 "판단 숫자"가 아니라서 본문이 아니라
// 「왜 이렇게 판단했나요?」 안에 한 벌만 산다 — 거기 이미 MiAxisStars가 네 축을
// 사유까지 들고 있어서, 요약 세 줄을 같이 두면 같은 축이 한 화면에 두 번 뜬다.
import { MiRadar } from "./MiRadar";
import { shouldRefetchAfterAutoCheck } from "../snapshot-save-guard";
// MI-FLOW-2(CEO 지시, 2026-09-11) — 판단 기준 시장 / 빈 상태 / 핵심 숫자 라벨은
// 전부 순수 함수로 빼 두었다. 화면에서 시장을 다시 판별하거나 숫자를 다시
// 계산하지 않기 위한 장치다(테스트가 그 규칙을 고정하고 있다).
import { KR_TARGET_MARKET } from "./market-target";
import { buildHeadlineNumbers, type HeadlineNumber } from "./mi-headline";
import { miEmptyState } from "./mi-empty-state";
// UX 2.3(CEO 지시, 2026-09-11) — 여덟 가지 "가격"에 각각 하나씩만 라벨을 붙이고,
// 수익성 사슬과 시장 경쟁력을 서로 독립된 두 축으로 만든다(둘 다 순수 함수).
import {
  buildBuyerBurdenBlock,
  buildMarketContext,
  buildOriginalPriceHeadline,
  buildPriceChain,
  PRICE_MEANING_LABEL,
  PRICE_SECTION_TITLE,
  type BuyerBurdenBlock,
  type MarketContext,
  type OriginalPriceHeadline,
  type PriceChainRow,
} from "./price-hierarchy";
// UX 2.4.1(CEO 지시, 2026-09-11) — ② 한국 시장 경쟁가격(MI-SIMPLIFY-1 전 ③).
// 두 축의 **결과만** 받아
// 나란히 놓는다(어느 builder의 입력에도 손대지 않는다).
import {
  buildMarketComparison,
  type MarketComparison,
  type MarketComparisonSide,
} from "./market-comparison";
// MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 본문으로 되돌아온 시장 요약 둘.
// 개수와 등급을 한 묶음으로만 내보내는 규칙이 이 파일 하나에 있다(화면이 다시
// 세지 않는다 — 세기 시작하면 요약이 드릴다운보다 강한 주장을 하게 된다).
/** 🔴 WU-141-R3 — `buildOverseasMarketEvidence` 는 이 파일에서 **쓰지 않는다**(🌎 owner 는 ①). */
import {
  buildDomesticMarketEvidence,
  tierCountsText,
  type MarketEvidenceSummary,
} from "./market-evidence";
// UX 2.4(CEO 지시, 2026-09-11) — 판매자가 시장마다 직접 파는 가격(B 그룹).
// 국내 비교상품(C 그룹)과 절대 같은 카드에 서지 않도록 파일부터 분리돼 있다.
import {
  buildGlobalMarketCard,
  globalMarketSummaryLine,
  pickJudgingMarketRow,
  GLOBAL_MARKET_HINT_LABEL,
  GLOBAL_MARKET_UNAVAILABLE_NOTE,
  EMPTY_PRICE,
  type GlobalMarketCard,
  type GlobalMarketRow,
  type MarketObservationInput,
} from "./global-market";
// MATCHING-2.0-INTEGRATION-1(CEO 지시, 2026-09-13) — "이 MI가 어느 상품인가".
// 판매자가 등록한 URL 그대로만 쓰기 위해, 매칭 결과를 인자로 받을 수 없는
// 순수 함수로 분리해 둔다(global-market.ts와 같은 장치).
import { buildOriginProductLink, type OriginProductLink } from "./origin-product";
// MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — 🌎 글로벌 시장(한 판매처의
// 여러 나라)과 나란히, 여러 판매처의 같은 상품을 세우는 두 번째 카드. 두 카드는
// 서로의 입력을 받지 않는다 — 합쳐지는 순간 "구성으로 같은 상품"과 "판정으로
// 같은 상품"이 한 목록이 된다.
import { buildSameProductSellersCard, type SameProductSellersCard } from "./same-product-sellers";
// MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — CASE A/B/C/D를 셀러 어휘로 옮기는 유일한
// 지점. 화면이 marketCase로 직접 분기해 문장을 조립하지 않는다(내부 이름이
// 새어 나가는 경로 자체를 없앤다).
import {
  miMarketCaseVerdict,
  PRICE_BASIS_TOOLTIP,
} from "./mi-market-case";
// MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 되물음이 답하는 것은 "왜 이 판정인가"
// 하나이고, 그 답은 네 줄이다. 나머지는 그 아래 한 단계 더 들어간다.
import { buildMiVerdictExplanation, MI_VERDICT_EVIDENCE_TOGGLE_LABEL } from "./mi-verdict-copy";
// MI-UX-FINAL-4 — 「판단 근거 자세히 보기」가 여는 네 줄(축마다 한 줄).
import { buildMiVerdictEvidence } from "./mi-verdict-evidence";
// MI-FINAL-UX-3 — 수익성 요약 세 줄은 [ⓘ 가격 계산 기준]이 그리는 바로 그
// 숫자다. 화면이 그 값을 다시 만들지 않는다는 것을 타입으로 못박는다.
import type { ProfitabilityNumbers } from "./profitability";
// UX 2.1 — 이 패널의 내부 진행 상태를 하나의 작업 Flow(② 시장 판단)로 올려보낸다.
import { hasDomesticMarketData, type MarketSignal as WorkflowMarketSignal } from "./workflow";
// UX 2.2 — 이 패널을 어느 무게로 그릴지는 화면이 아니라 단계가 정한다.
import type { MiPresentation } from "./stage-focus";
import type { SourcingCostResult } from "@/app/api/price-history/_lib/overseas-sourcing-cost";
import { withReadonlyVerify } from "@/lib/readonly-verify";

interface SampleListing {
  /** 🔵 MI-DOMESTIC-VIEW-02 — 저장 관측의 판매 상태(구버전 응답엔 없다). */
  soldOut?: boolean | null;
  mallName: string | null;
  priceKrw: number;
  productUrl: string | null;
  checkedAt: string;
  /** N-4.18-G STEP G-4(대표님 지시, 2026-08-25) — 실측된 사이트(RULII)만 값이
   * 있다, 나머지는 null(정가/할인가 구분 미지원). */
  salePriceKrw: number | null;
  originalPriceKrw: number | null;
}

interface SoldOutListing {
  mallName: string | null;
  productUrl: string | null;
  checkedAt: string;
}

/** GLOBAL-MARKET ②(CPO 지시, 2026-09-11) — 서버(summarizeFrom)가 이미 시장별로
 * 나눠 낸 값을 그대로 옮기는 타입. 여기서 시장을 다시 판별하거나 합치지
 * 않는다. 구버전 응답에는 없을 수 있어 optional로 둔다(화면이 죽지 않게). */
interface SellerMarketPriceInfo {
  marketCode: string | null;
  marketCountry: string | null;
  currency: string;
  priceAmount: number | null;
  priceKrw: number;
  productUrl: string | null;
  checkedAt: string;
}

interface SellerMarketGroupInfo {
  sellerKey: string;
  sellerLabel: string | null;
  markets: SellerMarketPriceInfo[];
}




/** N-4.07 Sprint(대표님 지시: "출처 + 가격 + 확인시간을 보여준다") — "2시간 전"/
 * "3일 전" 형태. 절대시각은 옆의 오래된 가격 배지/전체 마지막확인 문구가 이미
 * 보여주므로, 리스팅 한 줄에는 상대시간만 짧게 붙인다. */
function relativeTimeFromNow(iso: string, now: Date = new Date()): string {
  const diffMs = now.getTime() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "방금 전";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  return `${days}일 전`;
}


export const PRICE_COMPARISON_ANCHOR_ID = "price-comparison-source";

/**
 * MI-FLOW-2(CEO 지시, 2026-09-11) — 판단 카드로 스크롤할 때 쓰는 앵커.
 * 상단 진행바의 "⭐ 시장 판단"과 오른쪽 Action Center가 같은 곳을 가리켜야
 * 한다 — id를 한 곳에서 정의해 두 진입점이 어긋날 수 없게 한다.
 */
export const MARKET_VERDICT_ANCHOR_ID = "market-verdict";

/**
 * MI/PRICE-1(CEO 지시, 2026-09-12) — ③ 💰 수익성으로 데려가는 앵커.
 *
 * 상세 계산이 여기 하나뿐이 되면서, "왜 이 가격인가"를 묻는 모든 진입점
 * (③ 등록 준비의 확정 카드, 채널 화면의 [상품정보 가격 계산 →])이 결국 이
 * 한 자리로 와야 한다. id를 한 곳에서 정의해 두어 진입점마다 다른 곳으로
 * 데려가는 일이 생기지 않게 한다(MARKET_VERDICT_ANCHOR_ID와 같은 이유).
 */
export const PRICE_CALCULATION_ANCHOR_ID = "price-calculation-detail";


/** MI-UI-1(CEO 지시, 2026-09-11) — 펼침 상태는 캐럿 하나로 말한다. 같은 화면에
 * 접힘 블록이 여러 개라 규칙이 블록마다 다르면(▼ 고정 vs ▸/▾) 셀러가 어느 게
 * 열려 있는지 매번 다시 읽어야 한다. */
function caret(open: boolean): string {
  return open ? "▾" : "▸";
}

/**
 * UX 2.1(CEO 지시, 2026-09-11) — 이 자리에 있던 MarketIntelligenceProgress
 * (시장가격 → 국내비교 → 레이더 → 가격비교 5단계 목록)를 제거한다.
 *
 * 없애는 것이 아니라 **옮기는** 것이다. 그 진행 상태는 이제 onMarketSignalChange로
 * 상단의 단 하나뿐인 작업 Flow에 올라가 ② 시장 판단의 하위 단계로 그려진다
 * (workflow.ts / WorkflowPanel.tsx). 같은 정보를 화면 두 곳에서 각자 그리면
 * 그게 바로 이번 지시가 없애려는 "진행 표시 세 개" 문제 그 자체다.
 *
 * 여기(화면 가운데)는 이제 ②의 **결과**만 책임진다 — 분석이 도는 동안에는
 * 결과 자리를 잡아두는 준비 화면(MarketIntelligenceSkeleton)을 보여준다.
 * 실제 요청과 1:1로만 진행을 표시한다는 MI-LOADING-1 원칙은 그대로 살아 있다:
 * 그 판단이 workflow.ts로 옮겨갔을 뿐이다.
 */

/**
 * MI-UI-1(CEO 지시, 2026-09-11) — 준비 화면과 진행 화면의 높이를 맞추기 위한
 * 최소 높이. 두 화면이 차례로 나타나는데 높이가 다르면 그 사이에서 아래 섹션
 * (이미지/Source Data)이 한 번 더 밀린다 — 자리를 미리 잡아두는 것이 이번
 * 지시의 핵심이라 같은 값을 둘 다 쓴다.
 */
const MI_LOADING_MIN_HEIGHT = "min-h-[260px]";

/**
 * MI-UI-1(CEO 지시, 2026-09-11) — "URL을 넣으면 1~2초 뒤에 Market Intelligence가
 * 갑자기 나타나서, 로딩 중인지 아닌지 알 수가 없다."
 *
 * 원인은 이 패널이 snapshotId가 생긴 뒤에야 마운트된다는 것이다(스냅샷 최초
 * 저장 응답까지의 공백). 그동안 화면에는 이 섹션이 아예 없어서, 자리도 없고
 * 로딩 표시도 없었다. 그 공백을 이 컴포넌트가 채운다.
 *
 * 여기서 데이터를 흉내 내지 않는다 — 숫자 자리에 회색 막대만 두고, 무엇을
 * 기다리는 중인지 문장으로 말한다. 단계 목록은 여기에 두지 않는다: 어디까지
 * 왔는지는 상단 작업 Flow의 ② 시장 판단이 하위 단계로 보여주고, 이 자리는
 * 곧 들어올 결과의 모양만 잡아둔다(UX 2.1).
 */
export function MarketIntelligenceSkeleton({
  /** 무엇을 기다리는 중인지. 스냅샷 저장 전과 분석 중은 기다리는 대상이 다르다. */
  message = "상품 정보를 저장하는 중입니다 — 저장이 끝나면 시장 분석을 시작합니다.",
}: {
  message?: string;
} = {}) {
  return (
    <CollapsibleSection title="Market Intelligence" defaultOpen>
      <div className={`rounded-md border border-border bg-background p-4 ${MI_LOADING_MIN_HEIGHT}`}>
        <div className="mb-1 flex items-center gap-2">
          <span className="text-base">🤖</span>
          <p className="text-sm font-semibold text-text-primary">AI Market Intelligence</p>
        </div>
        <p className="mb-4 text-xs text-text-secondary">{message}</p>
        {/* 결과 화면의 4칸 요약이 들어올 자리. 라벨을 미리 쓰지 않는다 —
            값이 없는데 "국내 최저가"라고 써두면 곧 숫자가 나올 자리인지
            "확인 불가"로 끝날 자리인지 지금은 알 수 없기 때문이다. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-2 w-2/3 animate-pulse rounded bg-border" />
              <div className="h-4 w-full animate-pulse rounded bg-border" />
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2" aria-hidden="true">
          <div className="h-3 w-5/6 animate-pulse rounded bg-border" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-border" />
        </div>
      </div>
    </CollapsibleSection>
  );
}


interface RecheckResult {
  icon: string;
  message: string;
}

/** N-4.18-F STEP1(대표님 지시, 2026-08-25: "95%가 나왔다고 단순히 배지만 보여주지
 * 말고 왜 같은 상품인지 근거를 보여줘야 한다") — /api/domestic-price-sources/links가
 * 이제 EXACT(95%+, 이미 자동확정)까지 포함해 전부 돌려준다. 세 등급을 같은 시각
 * 패턴으로 보여준다: 🟢 동일상품(95~100%, 가격비교 자동반영) / 🟡 동일상품 후보
 * (85~94%, 셀러 확인 필요) / ⚪ 유사상품(70~84%, 가격비교 미반영). */
export interface DomesticCandidate {
  id: string;
  /** 🔵 CORE SPRINT 3 세션 3 — 저장 칸 `cross_seller_verdict`(Identity). 링크 API 가 이미 내려준다(선언만). */
  crossSellerVerdict?: string | null;
  /** 🔵 CORE SPRINT 3 후속 — 저장 칸 `aggregation_basis`(CODE_CONFIRMED / NAME_ONLY / AXIS_SCORE …). 증거 등급의 1차 출처. */
  aggregationBasis?: string | null;
  matchType: "EXACT" | "HIGH_CONFIDENCE" | "REVIEW_REQUIRED";
  matchConfidence: number;
  matchedTitle: string | null;
  matchedBrand: string | null;
  matchReasons: string[];
  /** P-10 STEP 4/5(대표님/CPO 지시, 2026-08-30) — decideCandidateEvidence()가 이미
   * 계산하던 값을 그대로 전달받는다(새 판정 없음). 마이그레이션 030 이전에 저장된
   * 레거시 행은 null — legacy fallback으로 처리한다. */
  matchTruth: MatchTruth | null;
  /**
   * 🔴 MATCHING-FIX-01 Phase D(CEO 지시, 2026-09-16) — 이 값은 «사람이 확인했다»가
   * 아니다. 「엔진이 이 후보를 가격에 써도 된다고 자동으로 결정했다」는 뜻이고,
   * 사람이 화면에서 누른 승인도 같은 칸에 들어온다. 둘을 가르는 것은 아래
   * verification 이다 — 이 불리언만 보고 문구를 만들지 않는다.
   */
  verified: boolean;
  externalUrl: string;
  /** Phase C — 판정에 실제로 쓰인 근거(없으면 null, 추측해서 채우지 않는다). */
  matchedModelName?: string | null;
  matchedColor?: string | null;
  externalProductId?: string | null;
  /** MATCHING-FIX-01-A(CEO 조건, 2026-09-16) — 이 판정이 «언제» 내려졌는지.
   *  링크 행의 updated_at 그대로다. 🔴 «판정이 낡음»이라는 시스템 판단은 화면도
   *  서버도 하지 않는다 — 날짜라는 사실만 말하고, 낡았는지는 사람이 판단한다. */
  updatedAt?: string;
  /** Phase D — 하나였던 verified 를 셋으로 가른 파생값. 서버가 계산해서 보낸다. */
  verification?: {
    autoDecided: boolean;
    identifierBacked: boolean;
    humanConfirmed: boolean;
    humanConfirmedKnown: boolean;
  };
  verificationLabel?: string;
}

const CANDIDATE_LABEL: Record<DomesticCandidate["matchType"], { icon: string; text: string; note: string }> = {
  EXACT: { icon: "🟢", text: "동일상품", note: "→ 가격비교에 자동 반영" },
  HIGH_CONFIDENCE: { icon: "🟡", text: "동일상품 후보", note: "→ 확인하면 가격비교에 반영됩니다" },
  REVIEW_REQUIRED: { icon: "⚪", text: "유사상품", note: "가격비교에는 반영하지 않습니다" },
};

/** P-7-C STEP 2 후속 실측 발견(2026-08-29, 실제 브라우저 확인) — 이 배지는 지금까지
 * matchType만 보고 정해졌다. P-7-C 이전에는 REVIEW_REQUIRED가 사실상 항상
 * verified=false였으므로 문제가 없었다(예외: conflict조차 이미 false). 하지만
 * P-7-C(deriveMatchTruth 통일)로 REVIEW_REQUIRED + verified=true(식별자 증거로
 * 자동확정, 예: 포레포레 42%)가 실제로 생기면서, matchType만 보는 이 배지가 이미
 * Market Intelligence에 반영된 후보를 "가격비교에는 반영하지 않습니다"로 잘못
 * 보여주는 게 실제 프로덕션 데이터(PèPè)로 확인됐다. verified를 최우선으로 본다
 * — 실제로 반영 여부를 결정하는 단일 필드는 matchType이 아니라 verified다
 * (run-domestic-price-check.ts STEP 2: verified===true인 링크만 가격을 저장). */
/** P-8 STEP 3(대표님 지시, 2026-08-30) — "셀러에게 중요한 것은 '몇 % 닮았나'보다
 * '실제로 가격 비교에 사용 가능한 검증 상품인가'이다." 검증된(verified=true)
 * 후보의 헤드라인에서는 텍스트 유사도 %를 강조하지 않는다 — 42%처럼 낮은 숫자가
 * "그런데 왜 동일상품이지?"라는 혼란을 준다(Pepe Shoes 실측). % 자체는 지우지
 * 않고 아래 matchReasons 상세 목록(이미 "상품명 유사도 22%" 줄이 있음)으로만
 * 내려보낸다 — 새 판정을 하지 않고 표시 위치만 바꾼다. */
/** P-10 STEP 6(대표님/CPO 지시, 2026-08-30) — matchTruth 6단계별 화면 문구.
 * "동일상품 반영 여부"(note)는 여기서 새로 정하지 않고 항상 c.verified를 그대로
 * 따른다 — matchTruth 카테고리별로 새 자동확정 규칙을 만들지 않는다는 STEP 0
 * 절대 원칙 그대로. TEXT_CONFIRMED조차 verified=true가 될 수 있는 이유는
 * toDomesticMatchType()의 기존 autoVerified(matchLevel=very_high) 판정
 * 때문이며, 이 파일은 그 결과를 그대로 읽기만 한다. */
/* MATCHING-UNIFY-1(CPO 지시, 2026-09-06) — 라벨을 match-display.ts로 통합했다.
   같은 matchTruth가 이 패널과 국내 가격비교 표에서 다른 문구로 보이던 문제를
   없앤다. 판정값·가격 반영 정책은 변경 없다. */

/**
 * P-20 Sprint 7(CPO 지시, 2026-09-02) — priceTierFromLink()가 TEXT_CONFIRMED/SIMILAR를
 * COMPARISON(비교상품 시장가격, 참고용)으로 이미 반영한다(P-19-B Sprint 7). 이 함수는
 * 그 이전(EXCLUDED와 동일하게 "가격비교에 전혀 반영 안 됨")으로 문구가 남아있던 것을
 * 실제 데이터(PèPè + deuxbebe.com 실측)로 발견해 고친다 — priceTierFromLink()와
 * 동일한 3-way 분기(EXACT/COMPARISON/EXCLUDED)를 그대로 따르고, 새 판정을 만들지
 * 않는다. */
/**
 * MATCHING-FIX-01 Phase D(CEO 지시, 2026-09-16) — 이 후보의 «판정 출처»를 말하는
 * 한 줄. 🔴 판정을 하지 않는다 — 서버가 이미 보낸 verification 을 문장으로 옮기고,
 * 마지막 판정 시각(updated_at)을 날짜로 적기만 한다. 서버가 그 값을 안 보낸
 * 경우(옛 응답)에도 «사람이 확인했다»고는 절대 말하지 않는다.
 *
 * MATCHING-FIX-01-A(CEO 조건, 2026-09-16) — 여기서 «판정이 낡음»이라고 말하던
 * 줄을 지웠다. 그 문장은 판정기 버전 비교(judgmentStale)에서 나왔고, 판정 로직이
 * 그대로인 배포에서도 멀쩡한 행을 낡은 것으로 만들 수 있었다. 화면은 «마지막
 * 판정 2026-09-10» 까지만 말한다 — 그게 낡은 것인지는 사람이 판단한다.
 */
export function candidateProvenanceNote(c: DomesticCandidate): string {
  const parts: string[] = [];
  if (c.verificationLabel) parts.push(c.verificationLabel);
  else if (c.verified) parts.push("엔진 자동 판정 · 사람 확인 여부 기록 없음");
  // 사실 한 줄. 날짜가 없으면 아무 말도 하지 않는다(모르는 것을 지어내지 않는다).
  if (c.updatedAt) parts.push(`마지막 판정 ${c.updatedAt.slice(0, 10)}`);
  return parts.join(" · ");
}

export function candidateLabel(c: DomesticCandidate): { icon: string; text: string; note: string } {
  if (c.matchTruth) {
    /** 🔵 CORE SPRINT 3 세션 3 — Identity(저장 칸 cross_seller_verdict) 먼저 · 근거 문장은 matchTruth 그대로. */
    const d = identityMatchDisplay(c.matchTruth, c.crossSellerVerdict);
    const base = { icon: d.icon, text: d.label };
    // 🔴 Phase D — 🟢 안에서도 «무슨 근거였는지»가 다르다. 등급(=가격 반영 여부)은
    // 그대로 두고 근거 문장만 붙인다(match-display.ts domesticEvidenceNote 주석 참고).
    /** 🔵 CORE SPRINT 3 후속 — 근거 문장도 증거 등급(verdict + 저장 근거)을 먼저 읽는다. */
    const evidence = matchEvidenceNote(c.matchTruth, c.crossSellerVerdict, c.aggregationBasis);
    // 가격 반영 여부는 판정이 아니라 기존 정책의 결과를 그대로 옮긴 문구다
    // (EXACT/STRONG만 동일상품 가격, 나머지는 참고 또는 제외).
    const policy =
      c.matchTruth === "TEXT_CONFIRMED" || c.matchTruth === "SIMILAR"
        ? `${d.note} · 텍스트 유사도 ${Math.round(c.matchConfidence * 100)}%`
        : c.matchTruth === "CONFLICT" || c.matchTruth === "INSUFFICIENT_EVIDENCE"
          ? `${d.note} — 가격비교에 반영하지 않습니다`
          : `${d.note} → 동일상품 가격으로 반영됨`;
    return { ...base, note: [policy, evidence, candidateProvenanceNote(c)].filter(Boolean).join(" · ") };
  }
  // 레거시 fallback(matchTruth=null, 마이그레이션 030 이전 저장된 행) — 예전 로직 그대로.
  if (c.verified) {
    // MATCHING-UNIFY-1 — 레거시 경로도 같은 라벨을 쓴다. 마이그레이션 전
    // 저장된 행이라는 이유로 다른 문구가 나오면 셀러에게는 다른 등급으로 보인다.
    // 🔴 Phase D — 「확인됨」을 뺐다. 이 행들은 사람이 본 적이 없다.
    const byIdentifier = c.matchReasons.some((r) => r.includes("식별자 근거"));
    return {
      icon: "🟢",
      text: "동일상품",
      note: [
        byIdentifier ? "식별자 근거로 엔진이 판정함 → 가격비교에 반영됨" : "엔진이 판정함 → 가격비교에 반영됨",
        candidateProvenanceNote(c),
      ]
        .filter(Boolean)
        .join(" · "),
    };
  }
  if (c.matchType === "HIGH_CONFIDENCE") return CANDIDATE_LABEL.HIGH_CONFIDENCE;
  return CANDIDATE_LABEL.REVIEW_REQUIRED;
}


/** N-4.11 STEP2 / N-4.18-C(대표님 지시, 2026-08-25) — /api/price-history/check
 * 응답을 판매자가 이해할 수 있는 한 줄로 요약한다. run-price-check.ts는
 * 이제 해외 원가(SELLER_ORIGIN)만 담당하고, 국내가격비교는 domesticShop
 * 필드(국내 편집샵 domestic_price_sources 기반 runDomesticPriceCheck)가
 * 전담한다 — 둘을 합쳐서 하나의 문장으로 만든다(네이버 쇼핑 검색 경로
 * 제거로 PARTIAL/NOT_CONFIGURED 상태 자체가 더 이상 나오지 않는다). */
/**
 * 🔴🔴 WU-024 — 공급한 URL 중 **무엇이 빠졌고 왜 빠졌는지** 한 줄로 적는다.
 *
 * 왜 필요한가 — 셀러가 URL 5개를 넣고 후보가 2건만 서면, 나머지 셋이 「상품이 없어서」인지
 * 「목록 URL 이라서」인지 「페이지를 못 읽어서」인지 알 수 없다. 🔴 그 구분을 잃으면
 * 셀러가 멀쩡한 URL 을 다시 넣거나, 진짜 문제를 「국내에 없음」으로 읽는다(§5-B 와 같은 원칙).
 *
 * 🟢 **새 어휘를 만들지 않는다** — 서버가 낸 `reason` 코드를 그대로 옮기고 개수만 센다.
 * 🔴 `null` = URL 을 공급하지 않았다(아무 말도 하지 않는다).
 */
export function describeUrlCandidateMetrics(
  metrics:
    | {
        suppliedUrls: number;
        acceptedUrls: number;
        miEligibleCandidates: number;
        dropped: { url: string; reason: string }[];
        notFetchedOverLimit: string[];
      }
    | null,
): string | null {
  if (!metrics) return null;
  const parts = [`URL ${metrics.suppliedUrls}개 중 후보 ${metrics.miEligibleCandidates}건`];
  if (metrics.dropped.length > 0) {
    const byReason = new Map<string, number>();
    for (const d of metrics.dropped) byReason.set(d.reason, (byReason.get(d.reason) ?? 0) + 1);
    parts.push(
      `제외 ${metrics.dropped.length}건(${[...byReason.entries()].map(([r, n]) => `${r} ${n}`).join(" · ")})`,
    );
  }
  /** 🔴 상한 때문에 **열어 보지 않은** 것은 「상품이 없다」가 아니다 — 따로 적는다. */
  if (metrics.notFetchedOverLimit.length > 0) {
    parts.push(`상한 초과로 미확인 ${metrics.notFetchedOverLimit.length}건`);
  }
  return parts.join(" · ");
}

function summarizeRecheckResult(json: {
  status?: string;
  savedCount?: number;
  errors?: string[];
  domesticShop?: { pricesRecorded: number; linksCreatedOrUpdated: number; sourceErrors: string[] };
}): RecheckResult {
  const domesticSaved = json.domesticShop?.pricesRecorded ?? 0;
  const domesticLinks = json.domesticShop?.linksCreatedOrUpdated ?? 0;

  if (json.status !== "SUCCESS" && json.status !== "NO_RESULT") {
    return { icon: "🔴", message: json.errors?.[0] ?? "원가 확인 중 오류가 발생했습니다." };
  }

  const originMessage = json.status === "SUCCESS" ? "원가를 확인했습니다" : "원가를 확인하지 못했습니다";
  if (domesticSaved > 0) {
    return { icon: "🟢", message: `${originMessage}. 국내 편집샵 ${domesticSaved}건의 가격도 확인했습니다.` };
  }
  if (domesticLinks > 0) {
    return {
      icon: "🟡",
      message: `${originMessage}. 국내 편집샵에서 비슷한 상품 후보는 찾았지만, 아직 검증된 가격은 없습니다.`,
    };
  }
  return { icon: "⚪", message: `${originMessage}. 일치하는 국내 편집샵 판매처는 아직 찾지 못했습니다.` };
}

interface DomesticCompetition {
  tier: "PRIMARY" | "SECONDARY" | "NONE";
  lowestPriceKrw: number | null;
  highestPriceKrw: number | null;
  averagePriceKrw: number | null;
  sellerCount: number;
  sampleListings: SampleListing[];
  /** N-4.18-G STEP G-4 — 최저/평균/최고가 계산에서 제외된, 실제 품절 확인된
   * 리스팅. 가격표에는 안 넣고 별도로 보여준다. */
  soldOutListings: SoldOutListing[];
  /** MI-STOCK-CLARITY-1 — 위 가격 집계에 들어간 리스팅의 재고 3분류 개수.
   * 구버전 응답에는 없을 수 있어 optional로 둔다(화면이 죽지 않게). */
  stockCounts?: { onSale: number; unknown: number; soldOut: number };
  /** GLOBAL-MARKET ② — 판매처별 시장 가격. 위 lowestPriceKrw/averagePriceKrw는
   * 이 중 priceMarketCode 한 시장의 값이고, 나머지 시장은 여기에만 있다. */
  sellers?: SellerMarketGroupInfo[];
  priceMarketCode?: string | null;
  priceMarketBasis?: "SINGLE" | "ANALYSIS" | "UNRESOLVED";
  checkedAt: string | null;
}

/** P-19-B Sprint 7(CPO 지시, 2026-09-02) — 서버가 이미 계산해 낸 우선순위 결과를
 * 그대로 옮기는 타입. P-25 Sprint 3(CPO 지시, 2026-09-02) — "EXACT와 COMPARISON
 * 가격을 절대 하나의 가격으로 합치지 않는다"를 지키려면 basis(우선순위 결과)
 * 뿐 아니라 exact/comparison 원본 summary도 그대로 필요하다 — market-
 * intelligence.ts는 이미 이 두 값을 응답에 포함하고 있었다(summarizeDomesticMarketSplit
 * 원본 반환값), 새 계산이 아니라 기존 값을 이 패널에서도 읽기만 한다. */
interface DomesticMarketSplitInfo {
  basis: "EXACT" | "COMPARISON" | "NONE";
  exact: DomesticCompetition;
  comparison: DomesticCompetition;
}

interface Decision {
  verdict: "MAINTAIN" | "CONSIDER_LOWER" | "MARGIN_RISK";
  marginPercent: number;
  priceGapVsAveragePercent: number | null;
  /** N-4.18-H(대표님 지시, 2026-08-25) — computePriceDecision()이 이제 최저가
   * 대비 gap도 함께 낸다. */
  priceGapVsLowestPercent: number | null;
  reason: string;
}

/** N-4.18-H-2(대표님 지시, 2026-08-25) — "그래서 지금 무엇을 해야 하는가"를
 * 상품 단위로 제안하는 값. 서버(computeSellerAction)가 이미 계산해 돌려주는
 * status/title/signals/reasons를 그대로 옮긴다 — 여기서 새 판정을 하지 않는다. */
interface SellerActionSignal {
  icon: string;
  title: string;
  detail: string;
}

interface SellerAction {
  status: "PRICE_KEEP" | "PRICE_REVIEW" | "PRICE_ADJUST" | "INSUFFICIENT_DATA";
  icon: string;
  title: string;
  signals: SellerActionSignal[];
  reasons: string[];
  /** N-4.18-J STEP J-10 — "지금 유리한 점"(있을 때만, 최대 1건). */
  opportunity: SellerActionSignal | null;
}

/** N-4.18-K STEP K-3/K-5(대표님 지시, 2026-08-26) — price_alerts에 저장된
 * "확인 가치가 있는 변화"만 여기 표시한다. sellerAction(위)은 항상 최신
 * 계산값을 보여주지만, 이 목록은 "언제부터 이 상태였는지"(K-4 중복방지로
 * 최초 1회만 열림)를 셀러가 확인/해소 여부와 함께 볼 수 있게 한다. */
interface PriceAlert {
  id: string;
  category: "PRICE_GAP" | "OPPORTUNITY" | "ORIGIN_TREND";
  severity: "ACTION_REQUIRED" | "REVIEW" | "INFO";
  title: string;
  detail: string;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  openedAt: string;
}

const ALERT_SEVERITY_ICON: Record<PriceAlert["severity"], string> = {
  ACTION_REQUIRED: "🔴",
  REVIEW: "🟡",
  INFO: "🔵",
};

const ALERT_SEVERITY_STYLE: Record<PriceAlert["severity"], string> = {
  ACTION_REQUIRED: "border-error/30 bg-error-soft text-error",
  REVIEW: "border-warning/30 bg-warning-soft text-warning",
  INFO: "border-border bg-background text-text-secondary",
};


/** P-26(CPO 지시, 2026-09-03) — CASE A/B/C/D. C(시장가 손실)/D(EXACT 데이터
 * 없음)는 recommendedPrice/estimatedMarginPercent가 null이다 — 억지 추천가를
 * 만들지 않는다는 원칙 그대로 화면에서도 "없음"을 명시해야 한다. */
type MarketCase = "A" | "B" | "C" | "D";

interface Recommendation {
  minimumPrice: number;
  targetPrice: number;
  marketCase: MarketCase;
  recommendedPrice: number | null;
  estimatedMarginPercent: number | null;
  /** 🔵 MI-MARGIN-01 — computePriceRecommendation() 이 이미 내던 수수료 차감 후 마진(%). 타입 노출만. */
  netMarginPercent?: number | null;
  /** P-13A CPO 2차 검증 대응 — 이 값이 국내 동일상품 최저가에서 왔는지,
   * 브랜드 시장 중앙값(참고용)에서 왔는지 화면에서 구분해야 한다. */
  competitiveBasis?: "DOMESTIC_LOWEST" | "BRAND_MEDIAN" | null;
  referencePriceKrw?: number | null;
}

interface PriceHistoryRecord {
  checkedAt: string;
  priceKrw: number;
}

/**
 * UX 2.4.1(CEO 지시, 2026-09-11) — 원가 근거가 된 관측 행이 통화 그대로 들고
 * 있는 값. 서버(price_observations → getPriceHistory)는 이 세 칸을 처음부터
 * 돌려주고 있었는데 프론트 타입 선언이 없어 화면이 읽지 못했다 — 새 계산이
 * 아니라 타입 노출만 추가한다(cost.shippingKrw / unifiedDecision 때와 같은 패턴).
 *
 * 이 행이 필요한 이유는 하나다. cost.originalAmount는 최근 실측 관측이 있으면
 * 이미 **원화로 접힌** 값이라(costSource = LATEST_SALE/LATEST_PRICE) 원본 통화가
 * 남지 않는다. 그래서 화면의 첫 줄이 "원본 판매가격 ₩99,928"이었다.
 */
interface OriginObservationRecord extends PriceHistoryRecord {
  /** 관측된 통화 그대로("GBP" / "KRW"). */
  currency?: string;
  /** 그 통화 그대로의 금액. 품절 등으로 가격을 못 읽었으면 null. */
  priceAmount?: number | null;
  /** 그 관측에 함께 저장된 환율. 한국 표시가 관측(KR_MARKET)은 환산이 없어 null이다. */
  exchangeRate?: number | null;
}

interface PriceTrend {
  changeRate: number | null;
}

/** N-4.18-Q3(대표님 지시) — computeSellability()가 낸 "등록해도 되는가" 판단.
 * sellerAction(가격 유지/조정 판단)과 별개 — 이건 판매가가 아직 없는 상품도
 * 다룬다(국내 평균가를 잠정 기준가로만 참고). */
interface Sellability {
  level: "GREEN" | "YELLOW" | "RED" | "UNKNOWN";
  title: string;
  reason: string;
  estimatedMarginPercent: number | null;
}

/** P-8 STEP 2(대표님 지시, 2026-08-30) — "화면 최상단에 대표 판단 1개만 둔다."
 * deriveRepresentativeSellerVerdict(packages/pricing)가 unifiedDecision/
 * sellability를 재계산 없이 압축해 낸 단일 결과. 이 화면은 이 값을 그대로
 * 옮기기만 한다 — 새 판정을 만들지 않는다. */
/** P-9-B(대표님 지시, 2026-08-30) — "국내 동일상품 없음 = 판단 불가"라는
 * 철학을 버린다. MARKET_OPPORTUNITY(🟣)를 새 상태로 추가 — 국내 경쟁 데이터가
 * 없어도(sellability=YELLOW, 비용은 이미 확인됨) "판단 불가"로 끝내지 않고
 * "시장 진입 기회"로 안내한다. */
interface RepresentativeVerdict {
  code: "READY" | "REVIEW_MATCH" | "REVIEW_PRICE" | "MARKET_OPPORTUNITY" | "NEEDS_INFO" | "HOLD";
  icon: "🟢" | "🟡" | "🟣" | "🟠" | "🔴";
  title: string;
  description: string;
  reasons: string[];
}

/** P-8 STEP 5 / P-9 STEP 5(대표님 지시, 2026-08-30) — "버튼을 누르기 전에
 * 셀러가 무엇을 확인하는지 알 수 있게 한다." 새 등록/가격 엔드포인트를 만들지
 * 않는다 — 전부 기존 onRequestPriceReview(가격/비용 탭 이동)로 연결한다. */
const REPRESENTATIVE_VERDICT_CTA: Record<RepresentativeVerdict["code"], { label: string; hint: string }> = {
  READY: { label: "등록 진행", hint: "" },
  REVIEW_MATCH: {
    label: "국내 동일상품 다시 확인",
    hint: "동일상품이 확인되지 않아 비교상품(참고용) 시장가격 기준으로 계산됐습니다. 등록 전 직접 확인을 권장합니다.",
  },
  REVIEW_PRICE: { label: "판매 가격 다시 설정", hint: "현재 판매가격과 국내 시장가격을 다시 비교합니다." },
  MARKET_OPPORTUNITY: {
    label: "추천 판매가격 검토",
    hint: "국내 경쟁가격은 확인되지 않았습니다. 판매 가격을 설정하면 예상 수익성을 계산할 수 있습니다.",
  },
  NEEDS_INFO: { label: "비용 정보 입력", hint: "예상 수익 계산에 필요한 비용 정보를 입력하세요." },
  HOLD: { label: "가격·매입 조건 재검토", hint: "현재 판매가격과 국내 시장가격을 다시 비교합니다." },
};

/** P-12B/D(대표님/CPO 지시, 2026-08-31) — "얼마에 살 수 있고"의 근거가 최신
 * 실측값인지 과거 저장값인지 셀러가 구분할 수 있게 한다. */
const COST_SOURCE_LABEL: Record<NonNullable<PriceHistoryResponse["costSource"]>, string> = {
  LATEST_SALE: "최신 확인가 기준(할인 중)",
  LATEST_PRICE: "최신 확인가 기준",
  STATIC_SNAPSHOT: "저장된 가격 기준",
};

/** P-13A — 표본 수 기반 신뢰도를 셀러 언어로. 서버가 이미 INSUFFICIENT는
 * null로 걸러서 보내므로 여기선 3단계만 다룬다. */
const BRAND_MARKET_CONFIDENCE_LABEL: Record<"HIGH" | "MEDIUM" | "LOW", string> = {
  HIGH: "🟢 신뢰도 높음",
  MEDIUM: "🔵 신뢰도 보통",
  LOW: "🟡 신뢰도 낮음",
};

export interface PriceHistoryResponse {
  ok: boolean;
  /**
   * 🔵 KIDS MI SPRINT 7 — 해외 소싱 원가 검토(GET 이 MI 반환을 그대로 펼친 칸 · 표시 전용).
   *    🔴 구버전 응답에는 없다(optional) — 없으면 그 구역이 렌더되지 않는다.
   */
  sourcingCost?: SourcingCostResult | null;
  product: { title: string; brand: string; sourceUrl: string };
  currentPrice: {
    sellingPriceKrw: number | null;
    costPriceKrw: number | null;
    /** N-4.18-Q3 P0-2 — "KR_MARKET"(실제 한국 표시가 우선) / "ORIGIN_FX"(원문
     * 통화×환율 폴백) / null(이 필드 도입 이전 관측). */
    costBasis: "KR_MARKET" | "ORIGIN_FX" | null;
    /** 🔴 MI-COST-BASIS-GUARD — 원가 미확정 사유. 구버전 응답에는 없다(undefined). */
    costUnresolvedReason?: "SOURCE_PRICE_NOT_VERIFIED" | "SOURCE_SOLD_OUT" | "SOURCE_PRICE_STALE" | "SOURCE_PRICE_MISSING" | null;
    /** 🔵 MI-QUALITY-STEP4-B — 원가 미확정의 모든 사실(표시 전용 · 첫 원소 = 대표 사유). 구버전 응답에는 없다. */
    costUnresolvedFacts?: ("SOURCE_PRICE_NOT_VERIFIED" | "SOURCE_SOLD_OUT" | "SOURCE_PRICE_STALE" | "SOURCE_PRICE_MISSING")[] | null;
    /** 🔵 MI-CODE-02 — 서버 최신 유효 원가 입력(실측 관측일 때만 · 서버 착지원가와 같은 금액·통화·환율). 권장가가 이것을 읽는다. */
    costInput?: MarketCostInput | null;
    /** 🔵 MI-UI-CONSISTENCY-02 — 원본 판매처 재고(ORIGIN-STOCK-GATE 와 같은 관측). 구버전 응답에는 없다. */
    originStock?: "AVAILABLE" | "SOLD_OUT" | "UNCONFIRMED" | null;
    /** 🔵 MI-SIMPLE-SAME-01 — 원가를 가져온 해외 동일 판매처(원본이면 null). 구버전 응답에는 없다. */
    costSellerDomain?: string | null;
    /** 🔵 MI-SIMPLE-SAME-02 — 원가 판매처 재고(false 판매중 · null 미확인). */
    costSellerSoldOut?: boolean | null;
  };
  /**
   * UX 2.4(CEO 지시, 2026-09-11) — 이 판매처가 시장마다 직접 파는 가격(B 그룹).
   * 서버(groupMarketObservations)가 market_code별 최신 1건으로 이미 접어서 보낸
   * 값이다 — 화면에서 시장을 다시 판별하거나 합치지 않는다. 구버전 응답에는
   * 없을 수 있어 optional로 둔다(화면이 죽지 않게).
   */
  sellerGlobalMarkets?: MarketObservationInput[];
  domesticCompetition: DomesticCompetition;
  priceHistory: {
    /** N-4.18-J STEP J-6 — "🌎 해외" 블록에 원가 변화(▼/▲%)를 보여주기 위해
     * 이미 서버가 계산해 돌려주는 값을 그대로 읽는다(새 계산 없음). */
    origin: {
      change: { changeRatePercent: number } | null;
      /** P-12D — costSource 배지("최신 확인가 기준 · N시간 전")에 쓸 시각.
       * records[0]이 최신(서버가 이미 checked_at desc로 정렬해 돌려준다).
       * UX 2.4.1 — 그 최신 1건이 곧 원가 근거 관측이다(market-intelligence.ts가
       * costPriceKrw/costBasis를 같은 행에서 읽는다). ①의 원본 통화 가격도
       * 여기서 온다 — 같은 행에서 나와야 금액·통화·환율이 서로 맞는다. */
      records: OriginObservationRecord[];
    };
    domesticShop: { records: PriceHistoryRecord[]; trend7d: PriceTrend | null; trend30d: PriceTrend | null };
  };
  fx: { rate: number; isEstimate: boolean } | null;
  /** N-4.18-Q3 PART F-1/F-2(대표님 지시, 2026-08-27) — costKrw(원본가×환율,
   * 마크업 없음)는 computePriceBreakdown이 이미 계산해 API가 항상 돌려주던
   * 값인데 이 화면이 지금까지 landedCostKrw(배송비 포함)만 쓰고 costKrw는
   * 읽지 않았다 — 새 계산이 아니라 이미 있던 값을 추가로 노출하는 것뿐이다. */
  cost: {
    originalAmount: number;
    originalCurrency: string;
    costKrw: number;
    /** UX 2.3(CEO 지시, 2026-09-11) — computePriceBreakdown()이 처음부터 돌려주던
     * 값인데(packages/pricing/src/breakdown.ts) 프론트 타입에 없어서 화면이 읽지
     * 못하고 있었다. 착지원가 = 원화 환산 + 이 값이라는 관계를 보여주려면 중간
     * 항이 화면에 있어야 한다 — 새 계산이 아니라 타입 노출만 추가한다(P-2-3
     * unifiedDecision 때와 같은 패턴). */
    shippingKrw: number;
    landedCostKrw: number;
    /** P-9 STEP 6(대표님 지시, 2026-08-30) — 이미 computePriceBreakdown()이
     * 판매가 유무와 무관하게 항상 계산해 돌려주던 값(packages/pricing/src/
     * breakdown.ts). 새 추천가격 공식을 만들지 않는다 — 있던 값을 MARKET_
     * OPPORTUNITY 카드에 추가로 노출하는 것뿐이다. */
    suggestedPriceKrw: number;
    /** 🔵 MI-MARGIN-01 — computePriceBreakdown() 이 이미 돌려주던 예상 수수료율(%). 타입 노출만. */
    feePercent?: number;
  } | null;
  /** P-12B(대표님/CPO 지시, 2026-08-31) — cost가 실제로 어떤 기준으로
   * 계산됐는지: LATEST_SALE(최신 확인된 할인가)/LATEST_PRICE(최신 확인가,
   * 할인 아님)/STATIC_SNAPSHOT(가격 확인 이력이 없거나 품절이라 과거 저장된
   * canonicalProduct.price로 폴백). cost가 null이면 이 값도 null. */
  costSource: "LATEST_SALE" | "LATEST_PRICE" | "STATIC_SNAPSHOT" | null;
  /** P-13A(대표님/CPO 지시, 2026-08-31) — 국내 동일상품이 없을 때(domesticCompetition.
   * tier==="NONE") 서버가 계산해 돌려주는 브랜드 시장 근거. confidence가
   * INSUFFICIENT(표본 1~2개)면 서버가 이미 null로 걸러서 보낸다 — 화면에서
   * "null이 아니면 항상 쓸 만하다"로 취급해도 된다. */
  brandMarketProfile: {
    market: "KR";
    sampleCount: number;
    minPriceKrw: number;
    p25PriceKrw: number;
    medianPriceKrw: number;
    p75PriceKrw: number;
    maxPriceKrw: number;
    confidence: "HIGH" | "MEDIUM" | "LOW";
  } | null;
  decision: Decision | null;
  recommendation: Recommendation | null;
  sellerAction: SellerAction;
  sellability: Sellability;
  /** P-2-3(대표님 지시, 2026-08-28) — 배송비/수수료를 포함한 단일 가격판단
   * 결과. market-intelligence.ts는 이미 이 필드를 응답에 포함하고 있었지만
   * (P-1-3 STEP 6/7) 프론트 타입 선언이 없어 화면에서 못 읽고 있었다 — 새
   * 계산이 아니라 타입 노출만 추가한다. */
  unifiedDecision: UnifiedPriceDecision | null;
  /**
   * GOLF-01-TAX(CEO 최종 결정, 2026-09-15) — 판매자 원가 **밖**에 서는 참고정보.
   *
   * 서버(resolveBuyerImportCharge)가 이미 «해당 / 비해당 / 확인 필요»와 금액을
   * 전부 정해서 보낸다. 이 화면은 그 값을 옮기기만 한다 — 여기서 세율을 곱하거나
   * 해당 여부를 다시 판단하는 줄이 하나라도 생기면 같은 사실을 두 곳이 말하게
   * 된다. 구버전 응답에는 없다(optional).
   */
  buyerImportCharge?: BuyerImportChargeEstimate | null;
  representativeVerdict: RepresentativeVerdict;
  /** P-19-B Sprint 8(CPO 지시, 2026-09-02) — 판매자에게 최종적으로 보여줄 화면은
   * 무조건 3단계(🟢 판매 추천/🟡 조건부 판매/🔴 판매 비추천)로 통합한다.
   * representativeVerdict의 5단계 내부 판정은 그대로 유지하되(재계산 없음),
   * 헤드라인 아이콘/타이틀/박스 색은 이 3단계 값만 쓴다 — description/reasons
   * (설명 문장)는 기존 representativeVerdict 값을 그대로 재사용한다(내부 코드/
   * 5단계 용어 자체를 노출하지 않는 것이 CPO 지시의 핵심이지, 설명 문장까지
   * 지우라는 뜻은 아니다). */
  sellerFacingVerdict: SellerFacingVerdict;
  domesticMarketSplit: DomesticMarketSplitInfo;
  /** P-29 Sprint 8(CPO 지시, 2026-09-03) — "가격이 좋아도 팔릴지"를 가격
   * 판정(CASE A/B/C/D)과 완전히 분리해서 보여준다. marketSignals는 marketCase를
   * 전혀 참조하지 않는 별도 계산(packages/pricing/market-signals.ts) — 이
   * 화면도 두 값을 절대 섞지 않는다(신호가 좋다고 recommendation/marketCase를
   * 다시 계산하거나 덮어쓰지 않음). */
  marketSignals: MarketSignalsInfo;
  sellingGuidance: string[];
  /** MI-UX-4 — 기본 화면용 한 줄 요약. 서버가 sellingGuidance와 같은 facts로
   * 만들므로 둘이 다른 숫자를 말할 수 없다. 구버전 응답에는 없다(optional). */
  sellingSummary?: {
    tone: "GOOD" | "CAUTION" | "STOP" | "UNKNOWN";
    headline: string;
    numbers: string | null;
    action: string;
    /** MI-ACTION-1 — 행동 문장이 제시하는 등록 가격. 없으면 null. */
    actionPriceKrw?: number | null;
  } | null;
  /** MI-CONFIDENCE-1 — 신뢰도가 어떤 데이터 위에 서 있는지. 구버전 응답에는 없다. */
  confidenceBasis?: {
    confirmedCount: number;
    totalCount: number;
    items: { label: string; confirmed: boolean; note: string | null }[];
  } | null;
  /** P-31 — 종합 시장 상태 + 구조화된 판단 근거. finalVerdict는
   * sellerFacingVerdict를 시장 신호로 강등만 한 값이다(승격 없음). */
  sellerDecision: SellerDecisionInfo;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 CANDIDATE-UX-REFINE-04 B-3 — **재진입에 복원된 후보**(표시 전용)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 transient 후보는 POST `/check` 응답에만 살아서, `?resume=` 으로 다시 들어오면
   *    후보와 가격비교가 **통째로 비어 있었다**. 🟢 이 칸이 그 자리를 **DB 저장분으로**
   *    메운다 — **새 호출 0**(이미 부르던 GET 의 필드 하나다).
   * 🔴🔴 **가격 집계와 무관하다** — 서버가 `geminiEvidence` 와 **다른 칸** 으로 보낸다
   *    (그쪽만 집계 입력이다). 이 칸을 그 칸에 합치지 않는다.
   * 🔴 구버전 응답에는 없다(optional) — 없으면 `null` 이고 전과 똑같이 동작한다.
   */
  savedCandidateRows?: GeminiTransientRow[] | null;
  /**
   * 🔴🔴 PRODUCTION-WORKSPACE-VISIBLE-RESULT — **서버가 쓰는 이름 그대로** 두 칸.
   *
   * 🔴 POST `/check` 는 이 값을 `domesticReference`/`overseasReference` 로 **이름을 바꿔**
   *    싣는다. GET 은 MI 반환을 그대로 펼치므로 **이 이름** 으로 온다
   *    (`market-intelligence.ts:1433·1457`).
   * 🔴 그래서 패널이 POST 이름만 읽던 동안 **재진입 화면에 두 블록이 서지 못했다** —
   *    계산은 되고 있었고 **읽는 이름이 어긋났다**. 🟢 `savedCandidateRows` 와 같은 성질의
   *    「GET 복원 칸」이고, 같은 규칙(live 우선)으로 소비한다.
   * 🔴 구버전 응답에는 없다(optional).
   */
  candidateDomesticPrice?: OverseasPriceSummary | null;
  candidateOverseasPrice?: OverseasPriceSummary | null;
  /** 🔵 MI-CONSISTENCY-01 ① — 국내 후보별 MI 가격 집계 자격(구버전 응답에는 없다). */
  domesticPriceEligibility?: DomesticPriceEligibility | null;
  /** 🔵 MI-SELLER-DECISION-CARD — 동일상품 등급인데 가격 집계에서 빠진 국내 판매처(구버전 응답에는 없다). */
  domesticSameExcluded?: { domain: string; reason: string; url?: string | null; priceKrw?: number | null; checkedAt?: string | null; soldOut?: boolean | null }[] | null;
  /** 🔵 MI-DOMESTIC-STATE-01 — 동일상품 링크는 있는데 가격이 없는 판매처. */
  domesticSameWithoutPrice?: { domain: string; state: "ACCESS_BLOCKED" | "NO_PRICE"; url?: string | null }[] | null;
  /** 🔵 MI-CODE-03 C — 서버 국내 가격 Evidence(현재 집계 · 과거 참고가격). */
  domesticPriceEvidence?: DomesticPriceEvidenceView | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **참고가격 기준 예상 수익성**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **판매 판정이 아니다.** 바로 위 `sellerDecision` 과 **다른 축** 이고 서로의
   *    입력이 아니다 — 서버가 `computeReferenceProfitability()` 로 **따로** 낸다.
   * 🟢 그래서 「동일상품 EXACT 가 아니면 수익성을 아예 말할 수 없다」가 **풀린다** —
   *    `marketCase D` 에서도 **참고가격 기준** 으로는 비율을 낼 수 있다(CPO ③ 별도 축).
   * 🔴 `marginPercent === null` 은 **측정불가** 다(「0%」가 아니다).
   *
   * 🔵 MI-CONSISTENCY-03 ③ — **재진입(GET)에서 이 칸을 읽는다.** 「GET 은 항상 null」은
   *    GET 이 저장 후보로 같은 집계를 돌리기 «전» 의 전제였다(실측: 재진입 응답에 값이 있다).
   *    🟢 live(POST)가 있으면 POST 값, 없으면 이 칸 — `domesticReference` 와 같은 규칙이다.
   */
  referenceProfitability?: ReferenceProfitabilityResult | null;
  /** 🔴 WEEK-CLOSE — 미확정 필수 도착원가(서버 산출 그대로 · 화면은 계산하지 않는다). */
  arrivalCostGate?: {
    blocked: boolean;
    items: Array<{ id: string; label: string; reason: string }>;
    /** 🔴 WEEK-CLOSE 2차 — 막지 않지만 원가에 반영되지 않은 항목. */
    unreflected?: Array<{ id: string; label: string; reason: string }>;
  };
}

interface DecisionFactor {
  key: "priceProfitability" | "domesticPrice" | "marketInterest" | "sellerCompetition" | "seasonFit";
  label: string;
  level: "high" | "medium" | "low" | "unknown";
  detail: string;
}

interface SellerDecisionInfo {
  finalVerdict: "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED";
  priceVerdict: "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED";
  downgradedByMarket: boolean;
  outlook: "GOOD" | "WATCH" | "WEAK" | "UNKNOWN";
  outlookSummary: string;
  knownSignalCount: number;
  factors: DecisionFactor[];
  reasons: string[];
}

interface MarketSignal {
  key: "domesticPresence" | "searchInterest" | "seasonFit";
  label: string;
  level: "high" | "medium" | "low" | "unknown";
  evidence: string;
}

interface MarketSignalsInfo {
  signals: MarketSignal[];
  confidence: "high" | "medium" | "limited";
}

/* MI-UX-FINAL-4(CEO 지시, 2026-09-13) — 신호 배지 두 벌(SIGNAL_LEVEL_BADGE ·
   SEARCH_INTEREST_LEVEL_BADGE)을 지웠다. 이 둘을 쓰던 유일한 자리가 되물음 안의
   「📶 시장 신호」 목록이었고, 그 목록이 사라지면서 배지도 함께 죽었다.
   marketSignals 응답과 deriveMarketSignals 계산은 그대로다 — 시장 신호가 판정에
   들어가는 경로(computeRadar의 marketDemand 축)도 손대지 않았고, 그 축은 이제
   「판단 근거 자세히 보기」의 📊 시장 신호 한 줄이 말한다. */

/** 최종 판정 3단계 문구 — 서버의 SELLER_FACING_COPY와 동일하게 유지한다
 * (강등된 경우 서버가 보낸 sellerFacingVerdict.title과 달라지므로 코드에서
 * 다시 고른다). */
/** MI-FLOW-2 — 오른쪽 Action Center도 같은 판정을 보여줘야 한다. 문구 맵을
 * 그쪽에 복사하면 언젠가 한쪽만 바뀌어 같은 상품이 화면 좌우에서 다른 판정으로
 * 보인다 — 타입과 맵을 여기서 내보내 한 벌만 유지한다. */
export type SellerFinalVerdict = SellerDecisionInfo["finalVerdict"];

export const FINAL_VERDICT_COPY: Record<
  SellerFinalVerdict,
  { icon: string; title: string; tone: "GOOD" | "CAUTION" | "STOP" }
> = {
  RECOMMENDED: { icon: "🟢", title: "판매 추천", tone: "GOOD" },
  CONDITIONAL: { icon: "🟡", title: "조건부 판매", tone: "CAUTION" },
  NOT_RECOMMENDED: { icon: "🔴", title: "판매 비추천", tone: "STOP" },
};

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-REVIEW-MATCH-DISPLAY-1 — **「판단 불가」를 「조건부 판매」로 말하지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CEO 화면 FAIL 의 실체 — 두 문장이 **동시에** 떠 있었다:
 * ```
 * 판매 판단   조건부 판매                       ← 팔아도 된다는 인상
 * 판단 이유   국내 동일상품 가격 근거가 없어 수익성을 판단할 수 없습니다
 * ```
 * 🔴 그 「조건부 판매」는 **정책 A(CASE B)가 아니라** `REVIEW_MATCH`(동일상품 **미검증**)
 *    에서 온다 — `SELLER_FACING_MAP[REVIEW_MATCH] = "CONDITIONAL"` 이고, 그 압축에서
 *    **「검증되지 않았다」는 사실이 사라진다**.
 *
 * 🟢 그래서 **코드는 그대로 두고 «표시» 만** 가른다(CPO 승인 ⑵ · 표시 전용):
 * ```
 * REVIEW_MATCH → 🟡 **동일상품 확인 필요**
 * 그 외         → FINAL_VERDICT_COPY 그대로 (A 추천 · B·C 비추천)
 * ```
 * 🔴 **바꾸지 않는 것** — `SellerFacingVerdictCode` 타입 · `SELLER_FACING_MAP` ·
 *    `finalVerdict` · `CONDITIONAL` 내부 코드 · API 응답 구조 · representative 계산.
 * 🔴 **판단 불가를 「판매 비추천」으로 위장하지 않는다** — 그 둘은 다른 상태다:
 *    비추천 = 확인된 근거상 목표마진 불가 / 확인 필요 = 근거가 부족해 판단 자체가 불가.
 * 🔴 세 화면(요약 헤드라인 · 📊 시장 판매 판단 · Action Center)이 **이 함수 하나** 를 쓴다 —
 *    하나만 바꾸면 화면끼리 다른 말을 한다(계약이 그것을 FAIL 로 잡는다).
 */
/** 🔵 표시 분기 재료의 타입 — Workspace 가 state 로 들고 있으려면 **내보내야** 한다. */
export type SellVerdictRepresentativeCode = RepresentativeVerdict["code"];

export interface SellVerdictDisplay {
  icon: string;
  title: string;
  tone: "GOOD" | "CAUTION" | "STOP";
  /**
   * 🔵🔵🔵 SELLER-UX-IMPLEMENTATION-1 — **셀러가 «다음에» 할 일.**
   *
   * 🔴 `null` 인 경우가 정상이다 — `READY`(추천) · `HOLD`(비추천)는 **행동 지시가 아니라
   *    결론** 이다. 없는 행동을 지어내지 않는다.
   */
  action?: string | null;
}

export const NEEDS_MATCH_VERDICT_COPY: SellVerdictDisplay = {
  icon: "🟡",
  title: "동일상품 확인 필요",
  tone: "CAUTION",
  action: "국내 동일상품을 직접 확인하세요",
};

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 SELLER-UX-IMPLEMENTATION-1 — **「조건부 판매」가 덮던 셋을 가른다**(CPO 승인 2026-11-09)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **조사가 찾은 사실**(`docs/SELLER-UX-GAP-INVESTIGATION-1.md` §3) —
 *    `SELLER_FACING_MAP` 이 representative **6코드를 3코드로** 압축하는데 그중
 *    **셋이 같은 「조건부 판매」** 로 나왔다. 그런데 셋은 **요구 행동이 서로 다르다**:
 * ```
 * MARKET_OPPORTUNITY  국내 판매 사례를 못 찾았다        → 시장가격 **직접 확인**
 * REVIEW_PRICE        마진 미달이나 조정으로 회복 가능   → **가격 조정**
 * NEEDS_INFO          원가 자체를 모른다               → **원가 입력**
 * ```
 * ⟹ 🔴 한 라벨로 묶으면 「다음에 무엇을 하면 되는가」가 **구조적으로 답되지 않는다.**
 *
 * 🔴🔴 **표시 전용이다 — 내부를 한 글자도 바꾸지 않았다**(CPO 동결):
 *    `SELLER_FACING_MAP` · 내부 verdict 의미 · `READY` 조건 · 국내 EXACT 자격 ·
 *    `PRESUMED_SAME` 승격 · matcher/threshold/GT · CASE A/B/C/D · 가격 계산 **전부 0**.
 * 🟢 그래서 분기 키는 **representative code** 다(이미 응답에 있는 값 · 새 판정 0).
 * 🔴 `READY`·`HOLD` 는 **넣지 않는다** — 그 둘은 `FINAL_VERDICT_COPY` 가 그대로 말한다
 *    (「판매 추천」·「판매 비추천」 유지 · CPO 명시).
 */
const REPRESENTATIVE_DISPLAY: Partial<Record<RepresentativeVerdict["code"], SellVerdictDisplay>> = {
  REVIEW_MATCH: NEEDS_MATCH_VERDICT_COPY,
  MARKET_OPPORTUNITY: {
    icon: "🟡",
    title: "국내 판매 사례 확인 필요",
    tone: "CAUTION",
    action: "국내 시장가격을 직접 확인하세요",
  },
  REVIEW_PRICE: {
    icon: "🟡",
    title: "판매가격 조정 필요",
    tone: "CAUTION",
    action: "판매가격을 조정하세요",
  },
  NEEDS_INFO: {
    icon: "🟡",
    title: "원가 정보 필요",
    tone: "CAUTION",
    action: "상품 원가와 비용을 입력하세요",
  },
};

export function resolveSellVerdictCopy(
  finalVerdict: SellerFinalVerdict | null,
  representativeCode: RepresentativeVerdict["code"] | null,
  /**
   * 🔵 MI-NEEDS-INFO-COPY-01 — `NEEDS_INFO` 일 때만 쓰는 «실제 부족 항목»(서버 사실 그대로 · 표시 전용).
   *    없으면(구버전 호출·사실 미상) 기존 「원가 정보 필요」 그대로다.
   */
  needsInfo?: NeedsInfoFacts | null,
): SellVerdictDisplay | null {
  if (finalVerdict == null) return null;
  if (representativeCode === "NEEDS_INFO" && needsInfo) {
    const refined = needsInfoCopy(needsInfo);
    if (refined) return { ...REPRESENTATIVE_DISPLAY.NEEDS_INFO!, ...refined };
  }
  /**
   * 🔴 **representative 가 더 구체적이면 그것을 쓴다.** 네 코드가 여기 산다 —
   *    `REVIEW_MATCH`(동일상품 미검증) · `MARKET_OPPORTUNITY` · `REVIEW_PRICE` · `NEEDS_INFO`.
   * 🔴 `finalVerdict` 를 **덮어쓰는 것이 아니다** — 같은 상태를 **더 정확한 말** 로 적는다
   *    (tone 은 전부 `CAUTION` 이라 색/위계가 바뀌지 않는다).
   */
  const byCode = representativeCode ? REPRESENTATIVE_DISPLAY[representativeCode] : undefined;
  if (byCode) return byCode;
  return FINAL_VERDICT_COPY[finalVerdict];
}


// MI-CONFIDENCE-2 — 셀러 화면에서 "신호 신뢰도 ●●○" 노출을 없애면서 이 배지
// 맵의 참조가 사라졌다. 미사용 상수를 남기면 다음 사람이 "어디서 쓰이나"를
// 다시 확인해야 하므로 제거한다. marketSignals.confidence 값 자체는 계산과
// API 응답에 그대로 있다(deriveMarketSignals 공개 계약, 테스트가 검증 중).

interface SellerFacingVerdict {
  code: "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED";
  icon: "🟢" | "🟡" | "🔴";
  title: string;
  reasons: string[];
}

const SELLER_FACING_VERDICT_STYLE: Record<SellerFacingVerdict["code"], string> = {
  RECOMMENDED: "border-border bg-success-soft text-success",
  CONDITIONAL: "border-border bg-warning-soft text-warning",
  NOT_RECOMMENDED: "border-border bg-error-soft text-error",
};

/** UX 2.2 — 요약 카드는 박스 색 대신 글자 색만 쓴다(오른쪽 Action Center의
 * 판단 줄과 같은 위계). 판정 3단계는 위 STYLE과 같은 값에서 나온다 — 색이
 * 서로 다른 판정을 말하지 않도록 키를 공유한다. */
const SELLER_FACING_VERDICT_TEXT: Record<SellerFacingVerdict["code"], string> = {
  RECOMMENDED: "text-success",
  CONDITIONAL: "text-warning",
  NOT_RECOMMENDED: "text-error",
};

/**
 * UX 2.2(CEO 지시, 2026-09-11) — ③④에서 MI가 앉는 자리.
 *
 * 전체 화면과 같은 카드 골격(border/surface)을 쓰되 높이를 한 줄로 줄인다.
 * 자리를 아예 없애지 않는 이유: 등록 준비/등록 단계에서도 셀러는 "지금 이
 * 상품을 팔아도 된다고 했었나?"를 계속 확인한다 — 결론은 남고 근거만 접힌다.
 */
function MiSummaryShell({
  children,
  onOpenDetail,
}: {
  children: React.ReactNode;
  onOpenDetail?: () => void;
}) {
  return (
    <section
      id={MARKET_VERDICT_ANCHOR_ID}
      className="flex scroll-mt-4 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-4 py-2.5 shadow-subtle"
    >
      <div className="flex min-w-0 flex-col">{children}</div>
      {onOpenDetail && (
        <button
          type="button"
          onClick={onOpenDetail}
          className="shrink-0 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary-soft"
        >
          {/* UX 2.3 — 이 버튼이 여는 것은 "판단"이 아니라 가격 계층 전체다.
              무엇이 열리는지 버튼이 먼저 말해야 셀러가 눌러볼지 고를 수 있다. */}
          가격 판단 상세보기 →
        </button>
      )}
    </section>
  );
}

/** 요약 한 줄에 들어가는 숫자 한 칸. 값이 없으면 빈 상태 칩을 그대로 쓴다 —
 * 요약이라고 해서 "없음"을 "0"이나 "—"로 바꾸지 않는다. */
function MiSummaryNumber({ number }: { number: HeadlineNumber | undefined }) {
  if (!number) return null;
  return (
    <span className="text-xs text-text-secondary">
      · {number.label} {number.value ?? <span className="text-text-tertiary">{number.empty?.chip}</span>}
    </span>
  );
}

/**
 * UX 2.3(CEO 지시, 2026-09-11) — 가격 계층. "이 숫자들이 서로 무슨 관계인가"를
 * 화면 모양 자체가 말하게 한다.
 *
 * ── 왜 한 줄에 한 의미만 두는가 ──────────────────────────────────────────
 * CEO 지시문의 스케치는 `£55.00 → 약 ₩99,928`처럼 두 값을 한 줄에 둔다. 그
 * 모양을 그대로 쓰지 않고 줄을 나눈 이유는 같은 지시문의 더 강한 규칙 때문이다:
 * "서로 다른 두 의미를 하나의 뭉뚱그린 숫자로 잇지 않는다". 한 줄에 두 값을
 * 두면 라벨은 앞의 값에만 붙고 뒤의 숫자는 라벨 없이 남는다 — 그게 정확히
 * "€37 ≈ ₩57,756"이 만들어지던 방식이다. 대신 관계는 줄머리 기호(→ / + / =)와
 * 가로줄이 그대로 보여준다: 관계는 살리고 라벨은 하나씩 유지한다.
 *
 * 계산은 하지 않는다 — price-hierarchy.ts가 고른 값을 순서대로 그리기만 한다.
 *
 * ── MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 줄머리 기호를 뗐다 ────────────────
 * 그 기호들은 사슬 전체(원본 → 환산 + 배송비 = 착지원가)가 한 화면에 있을 때만
 * 관계를 말한다. 지금 이 뷰가 그리는 것은 요약 셋(착지원가 · 권장 판매가 ·
 * 예상 이익)뿐이라, 첫 줄에 붙은 "="가 가리키는 앞 항이 화면에 없다 — 아무것도
 * 안 더했는데 합계 기호만 서 있는 셈이다. 사슬의 관계는 그 사슬이 실제로
 * 그려지는 곳([ⓘ 가격 계산 기준]의 상세 계산)이 그대로 보여준다.
 */

function PriceChainView({ rows }: { rows: PriceChainRow[] }) {
  /**
   * UX 2.4(CEO 지시, 2026-09-11) — 여기 남는 것은 착지원가 → 내 판매가격 →
   * 예상 수익 → 예상 마진이다. 환산가와 국제배송비는 착지원가 안에 이미
   * 합쳐져 있어서(결과가 화면에 남아 있어서) 접어도 사실이 사라지지 않는다.
   * 무엇이 요약인지는 price-hierarchy.ts의 tier가 정한다 — 화면이 key/role을
   * 세어 고르기 시작하면 값이 하나 늘 때마다 여기를 또 고쳐야 한다.
   *
   * MI/PRICE-1(CEO 지시, 2026-09-12) — showDetail prop이 없어졌다. 예전에는 이
   * 뷰가 DETAIL 층(원화 환산 · 국제배송비)까지 펼쳐 그렸는데, 지금은 그 줄들을
   * **편집 가능한 상세 계산**(PriceCalculationDetail)이 같은 ④ 안에서 그린다.
   * 둘 다 그리면 한 접힘 안에서 같은 국제배송비가 두 번 나온다 — 이번 지시가
   * 없애라고 한 중복 그대로다. 그래서 이 뷰는 언제나 요약 넷만 그린다.
   *
   * ── MI-POLISH-2(CEO 지시, 2026-09-12) — 기준 문장은 툴팁으로 내려간다 ──────
   * 요약 넷은 줄이 넷이 아니라 **여덟**이었다. 값 아래마다 기준 문장이 따라
   * 붙었기 때문이다("내 판매가 − 확인된 원가 − 플랫폼 수수료 · 수수료 ₩8,610 ·
   * 아직 확인되지 않은 비용이 있어…"). 그 문장들은 전부 참이지만 셋 다 같은
   * 성격이다 — **숫자가 아니라 그 숫자의 근거**. 이 저장소의 규칙 그대로 층을
   * 내린다: 본문은 판단 숫자, 툴팁은 근거, 펼침은 원자료.
   *
   * 지우지 않고 title로 옮기는 이유가 중요하다. "⚪ 확인 불가"만 남으면 셀러는
   * 무엇을 못 했는지 모르고, 사유까지 본문에 적으면 ③이 다시 설명 문단이 된다.
   * title은 그 둘 사이의 유일한 자리다(글로벌 시장 ⓘ 한 줄과 같은 장치).
   */
  const visible = rows.filter((row) => row.tier === "SUMMARY");
  return (
    <dl className="rounded-md border border-current/20 bg-background/40 p-2.5">
      {visible.map((row) => {
        const total = row.role === "TOTAL";
        const plan = row.role === "PLAN";
        const result = row.role === "RESULT";
        // 값이 있으면 "무엇을 기준으로 한 값인가", 없으면 "왜 없는가". 둘 다
        // 근거라 같은 자리(툴팁)에 선다 — 어느 쪽도 본문 줄을 얻지 못한다.
        const note = row.value ? row.basis : (row.empty?.reason ?? row.basis);
        return (
          <div
            key={row.key}
            title={note ?? undefined}
            className={`flex flex-wrap items-baseline justify-between gap-x-2 py-1 ${
              // 가로줄은 "여기까지가 내가 치르는 돈"이라는 뜻이다. 합계 줄 위에만 둔다.
              total ? "mt-0.5 border-t border-current/25 pt-1.5" : ""
            } ${plan ? "mt-1 border-t border-dashed border-current/25 pt-1.5" : ""}`}
          >
            <dt className="flex min-w-0 items-baseline gap-1">
              <span
                className={
                  total || plan || result
                    ? "text-[11px] font-semibold text-text-primary"
                    : "text-[11px] text-text-secondary"
                }
              >
                {row.label}
              </span>
            </dt>
            <dd className="flex min-w-0 flex-col items-end">
              {row.value ? (
                <span
                  className={
                    total || result
                      ? "text-sm font-bold text-text-primary"
                      : "text-sm font-semibold text-text-primary"
                  }
                >
                  {row.value}
                </span>
              ) : (
                // 값이 없으면 0이나 "—"로 바꾸지 않는다. 왜 없는지는 지우지 않고
                // 위 title로 옮겼다 — 칩만으로는 "조회가 고장났나"로 읽힌다.
                <span className="text-xs font-semibold text-text-tertiary">{row.empty?.chip}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * GOLF-01-TAX(CEO 최종 결정, 2026-09-15) — **[별도 참고] 예상 구매자 부담.**
 *
 * ── 왜 별도의 컴포넌트인가 ───────────────────────────────────────────────
 * 위 PriceChainView와 같은 <dl> 안에 줄을 더할 수도 있었다. 그러면 화면은
 * 비슷해 보이지만 **합계 줄이 둘**인 한 표가 된다 — 셀러는 맨 아래 큰 숫자를
 * 결론으로 읽으므로, 그 표의 결론이 「예상 이익」인지 「구매자 부담 예상액」인지가
 * 매번 흔들린다. 그래서 테두리부터 다른 칸으로 갈라 세운다: 위 칸이 «내가 치르는
 * 돈», 이 칸이 «구매자가 따로 내는 돈»이다.
 *
 * 이 뷰는 아무것도 판단하지 않는다. 라벨·값·판정 문구는 전부
 * price-hierarchy.buildBuyerBurdenBlock이 고른 문자열 그대로다(그 위로는
 * packages/pricing의 resolveBuyerImportCharge). 세목 이름이 이 파일에 글자로
 * 박혀 있지 않은 것이 그 사실이다 — MI-COST-POLICY-1이 화면 쪽에 세운 규칙을
 * 그대로 지키면서 CEO가 요구한 참고 블록을 세우는 유일한 방법이다.
 */
function BuyerBurdenView({ block }: { block: BuyerBurdenBlock }) {
  return (
    <dl className="mt-1.5 rounded-md border border-dashed border-current/25 bg-background/20 p-2.5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <dt className="text-[11px] font-medium text-text-tertiary">{block.title}</dt>
        <dd className="text-[10px] text-text-tertiary">{block.caption}</dd>
      </div>
      {block.lines.map((line) => (
        <div
          key={line.key}
          title={line.basis}
          className={`flex flex-wrap items-baseline justify-between gap-x-2 py-1 ${
            line.isTotal ? "mt-0.5 border-t border-current/25 pt-1.5" : ""
          }`}
        >
          <dt
            className={
              line.isTotal
                ? "text-[11px] font-semibold text-text-primary"
                : "text-[11px] text-text-secondary"
            }
          >
            {line.label}
          </dt>
          <dd
            className={
              // 확인 필요/비해당은 금액이 아니다 — 금액과 같은 크기로 그리면
              // 셀러가 그 칸을 숫자로 읽는다. 무엇이 금액인지는 화면이 문자열을
              // 뜯어 보고 정하지 않는다(price-hierarchy의 isAmount).
              line.isAmount
                ? line.isTotal
                  ? "text-sm font-bold text-text-primary"
                  : "text-sm font-semibold text-text-primary"
                : "text-xs font-semibold text-text-tertiary"
            }
          >
            {line.value}
          </dd>
        </div>
      ))}
      {block.unknownAxes.length > 0 && (
        // 무엇을 채우면 답이 나오는지. "확인 필요"만 남기면 셀러는 조회가
        // 고장난 것으로 읽는다(빈 상태 어휘와 같은 규칙).
        <p className="mt-1 text-[10px] leading-relaxed text-text-tertiary">
          확인이 필요한 정보: {block.unknownAxes.join(" · ")}
        </p>
      )}
    </dl>
  );
}

/**
 * UX 2.4.1(CEO 지시, 2026-09-11) — **① 원본 상품 가격**. 화면이 여는 첫 줄.
 *
 * 셀러는 URL을 붙여넣고 "이 상품이 원래 얼마지?"를 묻는다. 그 답은 원본 통화로
 * 적힌 한 줄이다 — 그래서 가장 큰 숫자는 언제나 원본 통화 금액이다.
 * 국내 경쟁시장의 어떤 값도 여기 들어오지 않는다: 남이 파는 값이 원본가 옆에
 * 서는 순간 "원본가격이 왜 한국 돈이지?"가 다시 시작된다(UX 2.4.1의 출발점이
 * 정확히 그 화면이다).
 *
 * ── MI/PRICE-2(CEO 지시, 2026-09-12) — 원본 판매자 한국 표시가는 여기 산다 ──
 * 다만 /en-kr의 ₩162,000은 남의 값이 아니다. **그 판매처 자신의 페이지**에서
 * 직접 읽은 값이라 원본 상품의 사실에 속한다 — 그래서 작은 줄로 함께 선다.
 * 그 값을 ②의 시장 줄에 "착지원가 기준"이라고 적어 두던 것이 이번에 지운
 * 화면이다: 관측된 시장가와 내가 치르는 돈(₩116,742 + 국제배송비)은 다른
 * 사실이고, 후자는 ③ 수익성에만 있다.
 */
/**
 * ── MI-POLISH-2(CEO 지시, 2026-09-12) — 근거 문장 세 줄이 툴팁으로 내려간다 ──
 * ①이 답하는 질문은 "이 상품이 원래 얼마인가" 하나다. 그런데 화면에는 그 아래로
 * 환율 기준("1 EUR = ₩1,455 · 가격 확인 시점 환율")·원본 기준("원본 판매자
 * 페이지 기준 · 최신 확인가 기준")·한국 표시가의 관측 기준·※ 주석이 차례로
 * 붙어서, 숫자 하나를 위해 네 문장을 읽어야 했다. 전부 참이지만 전부 **근거**다.
 * 사실은 지우지 않고 title로 옮긴다 — 본문은 숫자, 툴팁은 근거(이 파일의 규칙).
 */
/**
 * MATCHING-2.0-INTEGRATION-1(CEO 지시, 2026-09-13) — 원본 상품 이름과 그 주소.
 *
 * ① 원본 상품 카드의 **첫 두 줄**이다. 가격보다 위에 오는 이유는 순서가 곧
 * 질문의 순서이기 때문이다: "무슨 상품인가" 다음이 "얼마인가"다.
 *
 * 주소는 판매자가 등록한 값 그대로이고(origin-product.ts), 눈에는 접힌 모양이
 * 보이되 클릭하면 접히지 않은 원본이 새 탭에서 열린다. title 속성에도 원본
 * 전체를 둔다 — 접힌 주소를 눈으로 복원할 수 없으면 접는 것이 곧 감추는 것이 된다.
 */
function OriginProductLine({ link }: { link: OriginProductLink }) {
  const [copied, setCopied] = useState(false);
  if (!link.productTitle && !link.url) return null;

  async function copy(url: string) {
    try {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // 클립보드 권한이 없는 환경(HTTP 등) — 조용히 무시한다. 주소는 화면에
      // 그대로 있고 링크도 살아 있으므로 셀러가 못 하게 되는 일이 없다.
    }
  }

  return (
    <div className="mb-1.5">
      {link.productTitle && (
        <p className="text-xs font-semibold leading-snug text-text-primary">{link.productTitle}</p>
      )}
      {link.url && (
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
          <a
            href={link.url}
            target="_blank"
            rel="noreferrer"
            title={link.url}
            className="text-[10px] font-medium text-primary underline"
          >
            {link.linkLabel}
          </a>
          {/* 접힌 주소. 클릭 대상이 아니라 "어느 주소인지"를 눈으로 확인하는 줄이다. */}
          <span className="text-[10px] text-text-tertiary" title={link.url}>
            {link.displayUrl}
          </span>
          <button
            type="button"
            onClick={() => void copy(link.url!)}
            className="text-[10px] text-text-tertiary underline hover:text-text-secondary"
          >
            {copied ? "복사됨" : "복사"}
          </button>
        </p>
      )}
    </div>
  );
}

/**
 * MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — **동일상품 판매처** 카드.
 *
 * 고정하려는 실제 화면:
 *
 *   동일상품 판매처
 *   Smallable     ₩113,629
 *   Bobo Choses   ₩168,000
 *   🟢 동일상품
 *
 * ── 게이트는 뷰 안에 있다 ───────────────────────────────────────────────
 * 비교할 다른 판매처가 없으면 이 카드는 **DOM에서 사라진다**(빈 칸으로 남기지
 * 않는다). 원본 한 줄만 있는 상태는 비교가 아니라 관측 하나이고, 그 관측은
 * ① 원본 상품이 이미 말하고 있다 — 같은 사실을 두 번 적으면서 화면만 길어진다.
 * 조건을 호출부가 아니라 이 뷰의 첫 줄에 두는 이유는 MI-POLISH-2의 규칙 그대로다:
 * 규칙과 뷰가 다른 파일에 살면 다음 사람이 게이트 없는 두 번째 렌더를 만든다.
 *
 * 등급은 카드에 **한 번** 붙는다. 줄마다 붙이면 🌎 글로벌 시장 카드가 방금
 * 고친 그 문제(달라지지 않는 사실을 줄 수만큼 반복)를 이 카드가 그대로 반복한다.
 */
export function SameProductSellersView({ card }: { card: SameProductSellersCard }) {
  if (card.empty) return null;
  return (
    <div className="rounded-md border border-current/20 bg-background/40 p-2.5">
      <p className="text-[11px] font-semibold text-text-primary">{card.title}</p>
      <ul className="mt-1 space-y-0.5">
        {card.rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px]">
            <span className="flex flex-wrap items-baseline gap-x-1">
              <span className="text-text-primary">{row.sellerName}</span>
              {/* 목록의 어느 줄이 셀러가 등록한 그 판매처인지. 이 표시가 없으면
                  여러 줄이 선 목록에서 기준이 사라진다. */}
              {row.isOrigin && <span className="text-[10px] text-text-tertiary">등록한 판매처</span>}
            </span>
            {row.productUrl ? (
              <a
                href={row.productUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-text-primary underline"
              >
                {row.price}
              </a>
            ) : (
              <span className="font-semibold text-text-primary">{row.price}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[10px] leading-relaxed text-text-tertiary" title={card.note}>
        {card.verdict.icon} {card.verdict.label}
      </p>
    </div>
  );
}

function OriginalPriceView({ headline }: { headline: OriginalPriceHeadline }) {
  // 원본가·환산의 근거와 ※ 주석을 한 줄로 합쳐 큰 숫자에 붙인다. 여러 title을
  // 나눠 달면 셀러가 어느 숫자 위에 마우스를 올려야 하는지 또 골라야 한다.
  const priceNote =
    [
      headline.converted?.value ? headline.converted.basis : null,
      headline.price.value ? headline.price.basis : (headline.price.empty?.reason ?? headline.price.basis),
      headline.note,
    ]
      .filter(Boolean)
      .join(" · ") || undefined;
  return (
    <div className="rounded-md border border-current/20 bg-background/40 p-2.5">
      <p className="text-[11px] font-semibold text-text-primary">{headline.title}</p>
      {/* MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — 여기 있던
          OriginProductLine(상품명 + 원본 URL)이 패널 맨 위로 올라갔다.

          이 화면은 이제 판매처가 여러 줄 서는 화면이다(🌎 글로벌 시장 ·
          동일상품 판매처). 기준이 되는 상품과 그 주소가 목록보다 **아래**에
          있으면, 셀러는 어느 줄이 자기가 붙여넣은 그 상품인지를 목록을 다 읽은
          뒤에야 안다. 사본을 만들지 않았다 — 같은 컴포넌트가 자리만 옮겼다. */}
      <div className="flex flex-wrap items-baseline gap-x-2" title={priceNote}>
        {headline.price.value ? (
          // 원본 통화 금액이 이 화면에서 가장 큰 숫자다 — 첫 질문의 답이므로.
          <span className="text-lg font-bold text-text-primary">{headline.price.value}</span>
        ) : (
          <span className="text-sm font-semibold text-text-tertiary">{headline.price.empty?.chip}</span>
        )}
        {/* 환산값은 "약"을 달고 작게 온다. 라벨 없이 두면 원본가와 같은 층위의
            두 번째 가격으로 읽힌다 — 이건 가격이 아니라 같은 가격의 환산이다. */}
        {headline.converted?.value && (
          <span className="text-xs text-text-secondary">
            약 {headline.converted.value} · {headline.converted.label}
          </span>
        )}
      </div>
      {/* MI/PRICE-2 — 원본 판매자 한국 표시가. 원본 통화 금액보다 한 단계 작게
          두는 것이 층위다: 첫 질문의 답은 €75이고, 이 줄은 같은 판매처가 한국
          페이지에 따로 매긴 값이다. 숫자를 여기서 만들지 않는다 — ②의 🇰🇷 줄이
          들고 있던 문자열 그대로다(같은 사실의 두 표시). */}
      {headline.krMarket?.value && (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5" title={headline.krMarket.basis ?? undefined}>
          <span className="text-[10px] text-text-tertiary">{headline.krMarket.label}</span>
          <span className="text-sm font-semibold text-text-primary">{headline.krMarket.value}</span>
        </p>
      )}
    </div>
  );
}

/**
 * UX 2.4.1(CEO 지시, 2026-09-11) — **② 한국 시장 경쟁가격**. 비교가 일어나는
 * 유일한 자리.
 *
 * ── 왜 두 값을 나란히 놓는가 ─────────────────────────────────────────────
 * 셀러가 이 화면에서 실제로 내리는 판단은 한 문장이다: "이 판매자는 한국에서
 * ₩78,000에 파는데 한국의 다른 판매자들은 ₩116,600에 판다." 지금까지 그 두
 * 숫자는 서로 다른 카드에 따로 있었고, 둘을 이어 붙이는 일은 셀러의 머릿속에서
 * 일어나야 했다 — 라벨이 둘 다 "🇰🇷 ₩"라서 대개는 같은 값으로 읽고 지나쳤다.
 *
 * 차액을 계산하지 않는다. 그 사이에는 국제배송비·수수료가 있고, 빼는 일은
 * ③ 수익성이 이미 한다(같은 뺄셈을 두 곳에서 하면 두 숫자가 갈라진다).
 */
/**
 * ── MI-POLISH-2(CEO 지시, 2026-09-12) — 게이트가 뷰 안으로 들어온다 ──────────
 * "비교할 국내 상품이 없으면 DOM에서 사라진다"는 규칙을 **이 컴포넌트 자신이**
 * 지킨다. MI-SIMPLIFY-1에서는 호출부가 `{marketComparison.hasComparable && …}`로
 * 감쌌는데, 그 방식은 규칙과 뷰가 서로 다른 파일 위치에 살아서 다음 사람이
 * 이 뷰를 한 번 더 쓰는 순간 게이트 없는 두 번째 렌더가 생긴다. 조건이 뷰의
 * 첫 줄이면 그런 자리가 존재할 수 없다.
 *
 * export하는 이유는 하나다 — 렌더 결과가 **빈 문자열**이라는 것을 테스트가
 * 실제 DOM으로 확인할 수 있게(mi-polish.test.ts). "빈 카드가 아니라 카드 없음"은
 * 소스 배치가 아니라 렌더 결과로만 증명되는 사실이다.
 */
/**
 * ── MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 블록이 되돌아온다 ──────────────
 * MI-POLISH-2/MI-SIMPLIFY-1은 비교상품이 0건이면 이 블록을 **DOM에서 없앴다**.
 * 근거는 "빈 칸 두 개짜리 카드는 정보가 아니라 질문"이었고, 그건 그때 화면에서는
 * 참이었다 — 빈 칸 둘이 각각 `⚪ 검색 데이터 없음`만 말했기 때문이다.
 *
 * 지금은 반대가 됐다. 국내와 해외가 나란히 서면서 이 자리는 셀러가 묻는 순서의
 * **가운데 칸**이 됐고(원본 → 국내 → 해외 → 수익성), 가운데가 조건부로 사라지면
 * 판정이 근거 없이 내려온 숫자로 읽힌다. 그래서 블록은 언제나 서고, 없을 때는
 * 없다는 사실을 정직하게 말한다 — 숫자도 범위도 지어내지 않는다(CEO 지시 ③).
 *
 * 게이트가 뷰 안에 있어야 한다는 MI-POLISH-2의 규칙은 그대로 유효하다. 바뀐 것은
 * 게이트가 고르는 결과뿐이다: `null` 대신 빈 상태 칩(ComparisonSideView가 이미
 * 그리고 있던 그 칩)이다.
 */
export function MarketComparisonView({
  comparison,
  context,
  evidence,
  onDrillDown,
  stockNote,
}: {
  comparison: MarketComparison;
  /** 근거의 두께(비교 판매처 수)와 "가격 경쟁력만 확인 불가" 문장은 C 그룹 그대로다. */
  context: MarketContext;
  /**
   * MI-MARKET-EVIDENCE-1 — 근거의 두께와 **등급 분포**. 개수만 적으면 셀러는
   * 세 곳이 전부 확정된 동일상품이라고 읽는다(Smallable/Bobo 오매칭이 그
   * 상태였다) — 그래서 개수는 언제나 등급과 한 묶음으로만 나간다.
   */
  evidence: MarketEvidenceSummary;
  /** 판매처별 원자료(판매처 · 상품 · 가격 · 재고 · 매칭상태)를 여는 길. */
  onDrillDown?: () => void;
  /** 국내 비교상품 가격이 어떤 재고 상태 위에 서 있는지. 그 사실이 붙어야 할
   * 곳은 그 가격 옆이라 이 블록이 들고 있는다. */
  stockNote?: React.ReactNode;
}) {
  return (
    <div className="rounded-md border border-current/20 bg-background/40 p-2.5">
      <p className="text-[11px] font-semibold text-text-primary" title={evidence.hint}>
        {comparison.title}
      </p>
      {/* ── MI-FINAL-UX-3(CEO 지시, 2026-09-12) — VS 두 칸을 한 칸으로 ──────────
          왼쪽 칸(원본 판매자 한국 표시가)을 뺀다. 그 값은 MI/PRICE-2 이후
          바로 위 「원본 상품」이 자기 라벨을 달고 이미 말하고 있어서, 여기
          한 번 더 세우면 같은 관측이 한 화면에 두 번 뜬다. 게다가 두 칸이
          같은 모양·같은 국기로 나란히 서면 "내가 살 값"과 "내가 경쟁할 값"이
          한 카드 안에서 다시 섞인다 — 이 블록이 VS로 갈라놓으려던 바로 그
          혼동을, 모양이 되돌려 놓고 있었다.

          이 카드가 답하는 질문은 하나로 줄어든다: **한국에서 다른 사람들은
          얼마에 파는가.** 원본 판매자의 한국 표시가와 나란히 놓고 비교하는
          일은 셀러가 두 블록을 읽으면서 자연히 한다(같은 화면, 세 줄 위). */}
      <div className="mt-1.5">
        <ComparisonSideView flag={null} side={comparison.domestic} />
      </div>
      {/* MI-MARKET-EVIDENCE-1 — 근거의 두께 한 줄이 등급을 함께 들고 간다.
          여기서 개수를 다시 세지 않는다(요약과 드릴다운이 갈라지지 않게). */}
      <MarketEvidenceBasisLine evidence={evidence} onDrillDown={onDrillDown} />
      {stockNote}
      {/* UX 2.3의 핵심 문장. "시장 비교 불가 ≠ 수익성 계산 불가"를 화면이 직접
          말한다 — 셀러가 빈 칸을 보고 스스로 추론하게 두지 않는다.
          MI-POLISH-2 — 문구는 그대로 두고 상자만 걷었다. 테두리를 두르면 조회
          실패가 판정의 실패처럼 읽히는데, 이건 "원가·수익 계산은 그대로다"라고
          말하는 문장이라 경고 모양을 가질 이유가 없다. */}
      {context.competitivenessNote && (
        <p className="mt-0.5 text-[10px] leading-relaxed text-text-tertiary">→ {context.competitivenessNote}</p>
      )}
    </div>
  );
}

/** 비교 한 칸. 두 칸은 완전히 같은 모양이다 — 모양이 다르면 한쪽이 결론처럼
 * 보이는데, 여기서는 어느 쪽도 결론이 아니라 서로의 기준이다.
 *
 * MI-POLISH-2 — 기준 문장(관측 시장·환산·등급)과 결측 사유는 title로 내려간다.
 * 왼쪽 칸이 비었을 때 "⚪ 검색 데이터 없음"과 그 사유가 함께 두 줄로 서면,
 * 비교 카드의 절반이 조회 실패 설명문이 된다. */
function ComparisonSideView({ flag, side }: { flag: string | null; side: MarketComparisonSide }) {
  return (
    <div
      className="min-w-[9rem] flex-1 rounded border border-border bg-background px-2 py-1.5"
      title={(side.value ? side.basis : (side.empty?.reason ?? side.basis)) ?? undefined}
    >
      {/* MI-MARKET-EVIDENCE-1 — 국기는 블록 제목(🇰🇷 국내 시장)이 이미 달고 있다.
          여기서 또 붙이면 같은 국기가 두 줄 연속으로 서고, 셀러는 그 둘이 서로
          다른 시장인가를 한 번 더 확인하게 된다. null이면 라벨만 그린다. */}
      <p className="text-[10px] text-text-tertiary">
        {flag ? `${flag} ` : ""}
        {side.label}
      </p>
      {side.value ? (
        <p className="text-sm font-semibold text-text-primary">{side.value}</p>
      ) : (
        <p className="text-xs font-semibold text-text-tertiary">{side.empty?.chip}</p>
      )}
    </div>
  );
}

/**
 * MI-MARKET-EVIDENCE-1(CEO 지시 + CPO 추가 지시, 2026-09-12) — **개수는 혼자
 * 나가지 않는다.**
 *
 * ── 이 한 줄이 답하는 질문 ───────────────────────────────────────────────
 * 셀러가 묻는 것은 "비교 대상이 3곳인가"가 아니라 **"이 3곳을 왜 비교 대상으로
 * 믿을 수 있지?"**다. 그래서 두께(3곳)와 등급(🟢/🟡/⚪)이 언제나 같은 줄에 있다.
 *
 * 등급이 섞였을 때 하나로 접지 않는 것이 이 줄의 핵심이다. 🟢 1곳 + 🟡 2곳을
 * "🟢 동일상품 기준"으로 적으면 추정 두 곳이 확정으로 포장된다 — 이 작업이
 * 고치려는 신뢰 문제 그 자체라, 접는 경로 자체를 tierCountsText가 갖지 않는다.
 *
 * 국내와 해외가 **같은 컴포넌트**를 쓰는 것도 규칙이다. 두 블록이 각자 이 줄을
 * 그리면 한쪽만 등급을 잃는 날이 온다(이 저장소에서 실제로 반복된 사고다).
 */
function MarketEvidenceBasisLine({
  evidence,
  onDrillDown,
}: {
  evidence: MarketEvidenceSummary;
  onDrillDown?: () => void;
}) {
  const basis = [evidence.scopeLabel, tierCountsText(evidence.tiers)].filter(Boolean).join(" · ");
  return (
    <>
      {/* 근거가 0건이면 이 줄 자체가 없다. 바로 위 칸이 이미 빈 상태 칩으로
          같은 사실을 말하고 있어서, 여기서 한 번 더 적으면 "⚪ 검색 데이터 없음"이
          두 줄 연속으로 선다 — 없다는 사실이 두 배로 커 보이는 화면이다. */}
      {basis && <p className="mt-1 text-[10px] text-text-tertiary">{basis}</p>}
      {/* 등급이 섞였다는 사실은 요약만 읽고도 보여야 한다 — 드릴다운을 열어야
          알 수 있으면 요약이 강한 쪽으로 반올림된 채로 읽힌다. */}
      {evidence.mixedNote && <p className="text-[10px] text-warning">{evidence.mixedNote}</p>}
      {/* 원자료는 누른 사람에게만 온다. 여는 대상은 이 화면 아래 가격비교
          패널 하나이고, 여기서 같은 표를 두 번째로 그리지 않는다 —
          그리면 같은 시장 사실이 한 화면에 두 벌이 된다. */}
      {onDrillDown && (
        <button
          type="button"
          onClick={onDrillDown}
          className="mt-0.5 block text-left text-[10px] text-primary hover:underline"
        >
          ▸ {evidence.drillDownLabel}
        </button>
      )}
    </>
  );
}

/**
 * MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — **🌎 해외 시장**.
 *
 * ── 왜 국내와 합치지 않는가 ──────────────────────────────────────────────
 * 두 블록은 서로 다른 질문에 답한다:
 *
 *   🇰🇷 국내  한국에서 **경쟁 가능한가**   → 내가 겨룰 값
 *   🌎 해외  이 상품이 **어떤 가격대인가** → 이 상품의 시세
 *
 * 하나의 숫자(옛 `VS` 한 칸)로 접으면 둘 중 아무것도 답하지 못한다. 그래서 두
 * 블록은 컴포넌트도, 만드는 함수도, 입력도 서로 만나지 않는다 —
 * buildDomesticMarketEvidence와 buildOverseasMarketEvidence는 서로의 결과를
 * 인자로 받을 수 없다(price-hierarchy의 두 축 분리와 같은 장치다).
 *
 * 이 뷰는 숫자를 만들지 않는다. 가격대 문자열도 등급 개수도 market-evidence.ts가
 * 이미 완성한 값을 배치만 한다.
 */
export function OverseasMarketEvidenceView({
  evidence,
  onDrillDown,
}: {
  evidence: MarketEvidenceSummary;
  onDrillDown?: () => void;
}) {
  return (
    <div className="rounded-md border border-current/20 bg-background/40 p-2.5">
      <p className="text-[11px] font-semibold text-text-primary" title={evidence.hint}>
        {evidence.title}
      </p>
      <div
        className="mt-1.5 min-w-[9rem] rounded border border-border bg-background px-2 py-1.5"
        title={(evidence.figure ? evidence.figureBasis : evidence.figureEmpty?.reason) ?? undefined}
      >
        {/* 값이 없으면 지어내지 않는다 — 범위도 평균도 만들지 않고 빈 상태
            어휘를 그대로 쓴다(mi-empty-state.ts의 세 칩 중 하나). */}
        {evidence.figure ? (
          <p className="text-sm font-semibold text-text-primary">{evidence.figure}</p>
        ) : (
          <p className="text-xs font-semibold text-text-tertiary">{evidence.figureEmpty?.chip}</p>
        )}
      </div>
      <MarketEvidenceBasisLine evidence={evidence} onDrillDown={onDrillDown} />
    </div>
  );
}

/**
 * UX 2.4(CEO 지시, 2026-09-11) — **B 그룹: 판매자 글로벌 시장 가격**.
 *
 * 한 행이 네 가지를 말한다: 시장 · 관측된 통화 그대로의 가격 · 원화 환산 ·
 * 판매 상태. 지금까지 이 값들은 price_observations까지 도착해 놓고 화면에
 * 한 줄도 나오지 않았다.
 *
 * ── 왜 착지원가 사슬에 접어 넣지 않는가 ──────────────────────────────────
 * 사슬은 "내가 치르는 돈"의 계산이다. 여기 있는 €37(FR)이나 $53(US)은 내가
 * 치르는 돈이 아니라 **이 판매처가 그 시장에서 받는 값**이다. 사슬 안에 넣으면
 * 어느 줄이 원가 계산에 들어갔는지 읽을 수 없게 된다(실제로 MARKET_PROBE 행이
 * 원가로 잘못 읽히던 사고를 GLOBAL-MARKET ③이 라벨로 막아 뒀다 — 화면에서도
 * 같은 분리를 유지한다).
 *
 * ── 왜 국내 비교상품과 한 카드에 두지 않는가 ─────────────────────────────
 * 🇰🇷 한국 ₩78,000(이 판매처가 한국에 직접 파는 값)과 국내 비교상품 ₩116,600
 * (다른 한국 판매자들이 파는 값)이 같은 목록에 서면, 셀러는 ₩38,600짜리
 * 기회를 "같은 종류의 숫자 둘"로 읽고 지나친다.
 *
 * ── MI/PRICE-2(CEO 지시, 2026-09-12) — 두 블록의 "동일 상품"은 다른 개념이다 ─
 *   🌎 판매자 글로벌 시장   같은 판매자가 여러 시장에서 파는 가격   구성으로 동일
 *   🇰🇷 국내 경쟁시장       다른 판매자의 비교 가능 상품           매칭으로 판정
 *
 * 그래서 이 줄의 배지는 언제나 🟢 하나이고(등급이 없다), ③의 🟢 동일상품 /
 * 🟡 동일상품 추정 / ⚪ 유사상품(match-display.ts)과 문구가 일부러 다르다.
 * 같은 어휘를 쓰면 셀러는 글로벌 줄의 동일성도 알고리즘이 흔들 수 있다고 읽고,
 * 반대로 국내 줄의 추정도 확정처럼 읽는다.
 */
/**
 * ── MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — 카드였던 것이 한 줄이 된다 ─────────
 * 이 블록은 판단에 필요한 숫자가 아니라 **매입처를 고를 때의 근거**다. 본문에
 * 카드로 서 있으면 "팔 만한가"의 답과 같은 무게로 읽히고, 그러는 동안 MI는
 * 판단 화면이 아니라 가격 설명 화면이 된다.
 *
 * 그래서 층을 하나 내린다 — 사실은 그대로 두고 무게만 바꾼다:
 *   본문     ⓘ 글로벌 시장 가격  🇫🇷 FR €75 · 🇩🇪 DE €75 · …   (한 줄)
 *   펼침     시장별 관측 · 판매자 신고 국가 · 관측 시각 · 원본 링크
 *
 * 관측이 없을 때 이 자리에 서는 것도 한 줄뿐이다(GLOBAL_MARKET_UNAVAILABLE_NOTE).
 * 노란 경고 상자를 세우지 않는 이유는 그게 사실이 아니기 때문이다 — 다른 시장
 * 가격을 못 본 것은 판정의 실패가 아니고, ③ 수익성은 그대로 계산된 채 남는다.
 */
/**
 * ── MI-UX-FINAL-REVIEW(CEO 지시, 2026-09-12) — 한 줄이 이름 하나가 된다 ───────
 * MI-SIMPLIFY-1이 카드를 한 줄로 접었는데, 그 한 줄이 여전히 시장 목록 전체를
 * 본문에 늘어놓고 있었다("ⓘ 🌎 판매자 글로벌 시장 가격  🇫🇷 FR €75.00 ·
 * 🇩🇪 DE €75.00 · 🌎 INT €84.00 · 🇰🇷 KR ₩162,000"). 층은 내렸는데 **표면이
 * 줄지 않은** 것이다 — 원본 가격 바로 아래에서 네 개의 가격이 판단 숫자와
 * 같은 줄 폭을 차지하면, 셀러의 눈은 "원래 얼마인가" 다음에 곧바로 "그래서
 * 어느 게 진짜 가격이지?"로 빠진다.
 *
 * 그래서 본문에 남는 것은 **이름 하나**다: ⓘ 글로벌 시장 가격 ▸.
 * 시장별 가격은 사라지지 않는다 — 툴팁(한 줄 요약)과 펼침(원자료)에 그대로
 * 있다. 이 파일의 규칙 그대로다: 본문은 판단 숫자, 툴팁은 근거, 펼침은 원자료.
 */
/**
 * ── MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 이름은 사라지지 않는다 ──────────────
 * 대표님 프로덕션 화면에는 원본 가격 옆에 ⓘ 글로벌 시장 가격이 **없었다**.
 * 지운 적은 없는데 없었던 이유가 이 함수 안에 있었다: 관측이 하나도 없을 때
 * (summaryLine == null) 이 컴포넌트는 버튼 대신 **다른 문장**을 본문 한 줄로
 * 그렸다. 그 조건이 프로덕션의 대부분이다 — 다른 시장 가격을 만드는 장치는
 * Shopify Markets probe 하나뿐이고, handle을 못 뽑는 사이트에서는 관측이 아예
 * 생기지 않는다(빈 배열). 즉 "데이터가 있는 화면"을 전제로 쓴 보고와 "데이터가
 * 없는 화면"인 실제가 둘 다 참이었다.
 *
 * 그래서 두 상태를 같은 모양으로 만든다. 본문에 서는 것은 언제나 **이름
 * 하나**(ⓘ 글로벌 시장 가격 ▸)이고, 값이 있든 없든 그 이름은 자리를 지킨다.
 * 없다는 사실은 팝오버 안에서 한 줄로 말한다 — 셀러가 물었을 때만 답하는 자리다.
 *
 * ── 왜 팝오버인가 ───────────────────────────────────────────────────────
 * 예전에는 펼침이 본문 흐름 안의 카드였다. 그러면 눌렀을 때 판정 카드가 통째로
 * 아래로 밀리고, 원본 가격과 수익성 사이에 시장 목록이 끼어든다 — 층을 내렸다고
 * 말하면서 표면은 그대로 늘어나는 상태다. absolute로 띄우면 본문 높이가 한 줄도
 * 늘지 않는다("never a card, never a new body row").
 */
function GlobalMarketHint({
  card,
  summaryLine,
  open,
  onToggle,
}: {
  card: GlobalMarketCard;
  /** 시장 줄들을 이어 붙인 한 줄. global-market.ts가 완성한 문자열 그대로다.
   * 본문에 그리지 않고 툴팁/팝오버로만 쓴다. 관측이 없으면 null이다. */
  summaryLine: string | null;
  /** 시장별 원자료를 펼쳤는가. */
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        // 툴팁이 "그 숫자의 근거"를 맡는다 — 시장별 가격이 그대로 들어간다.
        // 관측이 없을 때는 그 사실 한 줄이 같은 자리에 온다.
        //
        // GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — 여기 붙어
        // 있던 card.note(하단 disclaimer와 같은 문장)를 뺐다. 툴팁이 시장 네
        // 줄보다 긴 설명을 달고 있으면, 마우스를 올린 셀러가 읽는 첫 문장이
        // 가격이 아니라 "이 값은 무엇이 아닌지"가 된다.
        title={summaryLine ?? GLOBAL_MARKET_UNAVAILABLE_NOTE}
        className="flex flex-wrap items-baseline gap-x-1 text-left text-[10px] text-text-tertiary hover:underline"
      >
        <span className="font-medium">ⓘ {GLOBAL_MARKET_HINT_LABEL}</span>
        <span aria-hidden>{caret(open)}</span>
      </button>
      {open && (
        // 본문 흐름 밖에 뜬다 — 열어도 아래 블록이 밀리지 않는다.
        <div className="absolute left-0 top-full z-20 mt-1 w-max max-w-[22rem] rounded-md border border-border bg-surface p-2.5 shadow-subtle">
          {summaryLine ? (
            <GlobalMarketCardView card={card} />
          ) : (
            // 관측이 없을 때 팝오버가 말하는 것은 이 한 줄뿐이다. 경고 상자도,
            // 실패 로그도 쓰지 않는다 — 다른 시장 가격을 못 본 것은 판정의
            // 실패가 아니고, 수익성은 이 줄이 비어도 그대로 계산된 채 남는다.
            <p className="text-[11px] text-text-tertiary">{GLOBAL_MARKET_UNAVAILABLE_NOTE}</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 팝오버 안에서만 그려지는 원자료. 본문에서 내려온 것은 배치이지 사실이 아니다 —
 * 시장별 줄·라벨·근거·신고 국가는 전부 그대로다.
 *
 * open/onToggle을 더 이상 받지 않는다. 이 뷰 자체가 이미 "펼친 상태"이므로
 * 자기 안에 두 번째 접힘을 갖는 순간 셀러는 같은 내용을 두 번 열어야 한다
 * (UX 2.4가 없애 둔 중첩 토글이 되살아난다).
 *
 * MI-FINAL-UX-3 — 자기 테두리를 버렸다. 팝오버가 이미 상자라서, 상자 안의
 * 상자가 되면 한 사실에 테두리가 둘이 된다.
 */
/**
 * 🔴 **export 한 이유는 하나다 — 마운트 DOM 으로 완료 선언하기 위해서다**(헌장 §5).
 *    `MiPanelView` 전체를 마운트하려면 운영 `PriceHistoryResponse` 전체가 필요하고,
 *    그 fixture 를 **칸을 추측해 지어내다 두 번 터진 기록** 이 있다
 *    (`e2e-close-01-render-owner.test.ts` §「이 파일이 하지 못한 것」).
 * 🟢 그래서 **사본을 만들지 않고 이 컴포넌트를 그대로 마운트** 한다.
 * 🔴 운영 호출부는 **여전히 이 파일 안 하나** 다(`GlobalMarketHint` 의 팝오버).
 */
export function GlobalMarketCardView({ card }: { card: GlobalMarketCard }) {
  return (
    <div>
      {card.rows.length === 0 ? (
        <p className="text-[11px] text-text-tertiary">
          {card.empty?.chip}
          {card.empty?.reason && <span className="ml-1 text-[10px]">— {card.empty.reason}</span>}
        </p>
      ) : (
        /* GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — 카드는 제목과
           나라 줄 목록뿐이다. 줄 아래에 있던 🟢 불변식 한 줄과 ※ disclaimer
           한 줄을 지웠다: 둘 다 "이 값이 무엇이 아닌지"를 설명하는 문장이었고,
           네 줄짜리 표 밑에 두 문단이 붙으면 설명이 표보다 길어진다. */
        <>
          {/* 🔵 통화 기준 문구(CPO 승인 2026-11-07). 🔴 **줄 목록보다 앞** 에 선다 —
              셀러가 €54 를 먼저 읽고 「일본 시장 가격」으로 해석한 뒤에 설명이 오면
              늦다. 🔴 문자열은 global-market.ts 가 소유한다(여기서 조립하지 않는다) ·
              조건을 못 넘으면 null 이라 **아무것도 서지 않는다**. */}
          {card.currencyNote && (
            <p
              data-testid="global-market-currency-note"
              className="mb-1 text-[10px] leading-snug text-text-tertiary"
            >
              {card.currencyNote}
            </p>
          )}
          <ul className="space-y-0.5">
            {card.rows.map((row) => (
              <GlobalMarketRowView key={row.marketCode} row={row} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * 시장 한 줄. 숫자를 여기서 만들지 않는다 — global-market.ts가 이미 완성한
 * 문자열을 배치만 한다(같은 값이 카드마다 다른 모양으로 뜨는 것을 막는다).
 *
 * GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — 줄이 말하는 것은 셋뿐이다:
 *
 *     🇫🇷 프랑스     €75.00     ≈ ₩116,742
 *
 * 나라 · 그 나라에서 관측된 통화 금액 · 보조 원화 환산. 여기 있던 시장 코드,
 * 재고 배지, 상품 링크, 원 표시가 괄호, 그리고 아래 상세 한 줄(판매자 신고 국가 ·
 * 관측 시각 · 같은 상품 경로)이 전부 사라졌다. 화면에서만 감춘 것이 아니라
 * GlobalMarketRow에 그 필드 자체가 없어서 그릴 수 있는 값이 남지 않았다.
 *
 * ≈ 가 붙은 값은 **환산이지 관측이 아니다.** 그래서 작게, 흐리게, 뒤에 선다 —
 * 앞의 €75.00과 같은 크기로 그리면 두 금액이 같은 층의 사실로 읽힌다.
 */
function GlobalMarketRowView({ row }: { row: GlobalMarketRow }) {
  return (
    <li className="flex items-baseline justify-between gap-x-3 text-[11px] text-text-secondary">
      <span className="text-text-primary">
        {row.flag} {row.name}
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className="font-semibold text-text-primary">{row.observedPrice}</span>
        {row.krwEquivalent && <span className="text-[10px] text-text-tertiary">{row.krwEquivalent}</span>}
      </span>
    </li>
  );
}

/** N-4.07 2차(대표님 지시: "해외 원가 → 환율 → 국내 경쟁가 → 내 판매가 → 예상 마진을
 * 한 번에 판단") — /api/price-history/[snapshotId]가 이미 계산해둔 값(cost/
 * domesticCompetition/decision/recommendation)을 그대로 화면에 옮기기만 한다.
 * 새 판정 로직을 만들지 않는다 — computePriceDecision/computePriceRecommendation을
 * 그대로 재사용(이 프로젝트의 반복 원칙).
 *
 * 절대 금지(작업지시서 Part 14) — 여기서 판매가를 자동으로 바꾸지 않는다.
 * 읽기 전용 판단 화면이다. */
export type { PriceLevel };

/**
 * 🔴🔴 WU-132 ① — **「📊 시장 가격 비교」 영역에 공급되는 것 전부.**
 *
 * 🔴 **가공된 값이 아니다** — 서버가 낸 네 배열을 합친 것과 두 집계 그대로다.
 *    선별은 받는 쪽(`mi-same-candidates`)이 한다(규칙을 두 곳에 두지 않는다).
 * 🔴 `rows === null` 은 「조회가 돌지 않았다」이고 `[]` 는 「돌았는데 후보 0」이다 —
 *    받는 쪽이 그 둘을 다른 화면으로 그린다(WU-130 ② 계약).
 */
/** 🔵 MI-CODE-02 — 서버 `currentPrice.costInput`. */
export interface MarketCostInput {
  amount: number;
  currency: string;
  exchangeRate: number | null;
  observedAt: string | null;
  shippingKrw: number | null;
}

export interface MarketComparisonInput {
  rows: GeminiTransientRow[] | null;
  /**
   * 🔵 CORE SPRINT 3 STEP 4-G — **「판매자 확인 필요」 후보**(서버가 정식 링크로 승격하지 않은 HOLD +
   *    링크는 있으나 근거 확인 대기인 SAME). 🔴 가격 집계 입력이 아니다 — 결론 영역의 확인 구역만 그린다.
   */
  sellerConfirmationRows?: SellerConfirmationRow[] | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 S5-WIRE — **「왜 보류인지」의 근거 4항목**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 서버가 **이미 계산해 응답에 싣는** 값이다(`buildConfidenceBasis`). 그런데
   *    `MI-UX-FINAL-4` 이후 그것을 읽던 화면(되물음)이 사라졌고, 그 뒤 재배선이
   *    안 됐다 ⟹ **계산은 되는데 셀러가 볼 수 없는 상태**가 이어졌다.
   *    🔴 그 값을 읽던 `MiPanelView` 하위 트리는 **운영에서 마운트되지 않는다**
   *       (그 파일 :3275 주석) — 그래서 거기 되살리면 «죽은 렌더» 가 된다.
   *
   * 🟢 왜 이 payload 인가 — 결론을 그리는 `MarketPriceComparison` 으로 가는
   *    **이미 있는 길**이다(새 fetch 0 · 새 state 0 · 서버 응답 변경 0).
   * 🟢 계약 확인 — `seller-judgement-summary-2` ④-d 가 금지하는 것은
   *    **`judgementSummary` 칸 하나**이고 이 칸은 거기 해당하지 않는다.
   *
   * 🔴 **표시 전용이다.** 판정·CASE·추천가·수익성은 이 값을 읽지 않는다.
   * 🔴 서버가 안 주면 `null` — 화면은 영역을 **그리지 않는다**(빈 근거를 만들지 않는다).
   */
  confidenceBasis: {
    confirmedCount: number;
    totalCount: number;
    items: { label: string; confirmed: boolean; note: string | null }[];
  } | null;
  /**
   * 🔵🔵 S5-WIRE-2 — **CASE 별 결론 한 줄 + 행동 문장.**
   * 🔴 서버가 `buildSellingSummary(marketCase, facts)` 로 이미 만든다 —
   *    여기서 만들지 않는다. CASE C 면 「현재 시장 가격에서는 수익성 부족」과
   *    **예상 손실 금액**, CASE D 면 「국내 동일상품 시장 데이터 부족」이 온다.
   * 🔴 `confidenceBasis` 와 같은 이유로 끊겨 있었다(MI-UX-FINAL-4 되물음 제거).
   */
  sellingSummary: {
    tone: "GOOD" | "CAUTION" | "STOP" | "UNKNOWN";
    headline: string;
    numbers: string | null;
    action: string;
  } | null;
  /**
   * 🔵🔵 S5-WIRE-2 — **CASE 별 설명 문장들.** 서버 `buildSellingGuidance` 산출.
   * 🔴 「왜 그 판단인가」를 문장으로 말하는 축이다(숫자는 위 summary 가 말한다).
   */
  sellingGuidance: string[] | null;
  /**
   * 🔵🔵 S5-WIRE-3 — **「지금 무엇을 해야 하는가」의 근거.**
   * 🔴 owner 는 `sellerAction.status` 다(Production 실측으로 키를 확인했다 —
   *    `status·icon·title·signals·reasons·opportunity`. `finalVerdict` 는 **없는 칸** 이다).
   * 🔴 결론 자체(`sellerDecision.finalVerdict`)는 **이미 화면에 서 있다** ⟹
   *    여기서는 그것을 **다시 적지 않고** 「왜 그 추천인가(reasons)」만 보탠다.
   */
  sellerActionReasons: string[] | null;
  /**
   * 🔵🔵 S5-WIRE-3 — **국내 동일상품이 없을 때의 브랜드 시장 참고.**
   * 🔴 서버가 표본 1~2개면 **이미 null 로 걸러서** 보낸다(P-13A) — 화면이 다시
   *    거르지 않는다. 🔴 새 브랜드 판정·새 시장 점수 **만들지 않는다**.
   */
  brandMarketProfile: {
    sampleCount: number;
    medianPriceKrw: number;
    minPriceKrw: number;
    maxPriceKrw: number;
    confidence: "HIGH" | "MEDIUM" | "LOW";
  } | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 CORE-E2E-CLOSE-05 — **셀러가 직접 다시 조회한다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 CEO Production FAIL 의 원인: 기존 분석 결과로 **재진입** 하면
   * ```
   * page.tsx:529  POST /check 는 `isFirstInsert` 블록 «안» 에만 있다
   *   ⟹ 재진입에서 안 돈다 → GET 은 transient 를 싣지 않는다 → rows = null
   *   ⟹ MarketPriceComparison 의 checkRan=false → **영역이 통째로 사라진다**
   * ```
   * 🔴 그리고 재조회 버튼(`recheckNow`)은 이 패널 소유인데 패널이 `HIDDEN` 이라
   *    화면에 **없었다** ⟹ 셀러가 스스로 복구할 수단이 **0** 이었다.
   *
   * 🟢 그래서 **기존 `recheckNow` 를 그대로** 결론 영역에 올려보낸다 —
   *    `/check` 새 구현 **0** · 새 API **0** · 자동 재조회 **0**(CPO §2·§3).
   * 🔴 비용은 **셀러가 누를 때만** 발생한다 — 진입 시 자동 호출은 금지다.
   * 🟢 공급 채널을 **새로 뚫지 않았다** — 이 객체가 이미 패널 → 워크스페이스로
   *    흐르는 길이고(`onMarketComparisonChange`), 거기에 칸 둘을 더했다.
   */
  onRecheck: (() => void) | null;
  /** 🔴 진행 중 — 중복 클릭을 막고 화면이 「분석 중」을 말한다(CPO §4). */
  rechecking: boolean;
  domesticReference: OverseasPriceSummary | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-SELLER-MARKET-COMPARISON-A — **국내 ↔ 해외 최저 ↔ 차액**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **요약 칸이 아니다.** 이 payload 가 금지한 것은 「상품 판단 요약 데이터를 섞는 것」
   *    이고(채널 둘 · `seller-judgement-summary-2:450`), 이 칸은 바로 위
   *    `rows`·`domesticReference`·`overseasReference` 와 **같은 가격 축** 이다.
   * 🔴 **표시 전용 파생값** — 판정·CASE·추천가격·수익성은 이 값을 읽지 않는다.
   * 🔴 서버가 한쪽이라도 없으면 `null` 을 준다 ⟹ 화면은 **줄을 그리지 않는다**
   *    (「0원 차이」를 만들지 않는다).
   * 🔴 이 값을 **요약 카드로 보내지 않는다** — 거기는 WU-141-R3 이 가격을 제거한 자리다.
   */
  marketKrwComparison: {
    domesticKrw: number;
    overseasKrw: number;
    overseasCurrency: string;
    overseasAmount: number;
    differenceKrw: number;
  } | null;
  overseasReference: OverseasPriceSummary | null;
  /**
   * 🔴🔴 CORE-2S §5-⑤ — **셀러가 입력한 매입 원가.** 결론 영역이 「수익성 판단 보류 ·
   *    원가 입력 필요」를 말하기 위해서만 읽는다(계산 0 · 추천가 0 · 마진 0).
   * 🟢 **새 API·새 계산이 없다** — 이 패널이 이미 받은
   *    `PriceHistoryResponse.currentPrice.costPriceKrw` 그대로다.
   * 🔴 `null` 은 **「아직 없다」** 이고 **실패가 아니다**(그 구분이 §5-⑤ 의 전부다).
   */
  costPriceKrw: number | null;
  /** 🔵 MI-CONSISTENCY-02 ② — 서버 도착원가(`cost.landedCostKrw`). 권장가 기준 마진에만 쓴다. */
  landedCostKrw?: number | null;
  /** 🔵 MI-MARGIN-01 — 서버 예상 수수료율(`cost.feePercent`). 권장가 기준 마진을 수수료 차감 후로 낸다. */
  expectedFeePercent?: number | null;
  /** 🔵 MI-CONSISTENCY-01 ① — 국내 후보별 MI 가격 집계 자격(서버 `domesticPriceEligibility` 그대로). */
  domesticPriceEligibility?: DomesticPriceEligibility | null;
  /** 🔵 MI-CODE-03 C — 서버 국내 가격 Evidence(현재 집계 · 과거 참고가격). */
  domesticPriceEvidence?: DomesticPriceEvidenceView | null;
  /** 🔴 MI-COST-BASIS-GUARD — 원가 미확정 사유(서버 값 그대로 · 계산 0). */
  costUnresolvedReason?: "SOURCE_PRICE_NOT_VERIFIED" | "SOURCE_SOLD_OUT" | "SOURCE_PRICE_STALE" | "SOURCE_PRICE_MISSING" | null;
  /** 🔵 MI-QUALITY-STEP4-B — 원가 미확정의 모든 사실(서버 값 그대로 · 표시 전용). */
  costUnresolvedFacts?: ("SOURCE_PRICE_NOT_VERIFIED" | "SOURCE_SOLD_OUT" | "SOURCE_PRICE_STALE" | "SOURCE_PRICE_MISSING")[] | null;
  /** 🔵 MI-CODE-02 — 서버 최신 유효 원가 입력(실측 관측일 때만 · 서버 착지원가와 같은 금액·통화·환율). 권장가가 이것을 읽는다. */
  costInput?: MarketCostInput | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵 CORE-NEXT STEP 4 ① — **B(시장가격) 두 칸.** 🔴 A 와 합치지 않는다
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🟢 **새 API·새 계산이 0 이다** — 이 패널이 이미 받은 응답의
   *    `recommendation.{recommendedPrice,estimatedMarginPercent}` 그대로다
   *    (`computePriceRecommendation()` 산출 · 서버가 이미 냈다).
   * 🔴 `null` 은 **「국내 EXACT 근거가 없다」**(marketCase D)이고 실패가 아니다 —
   *    그때 받는 쪽은 **줄을 만들지 않는다**(없는 말을 지어내지 않는다).
   * 🔴🔴 **생산자를 늘릴 때 「읽는 쪽 다섯 자리」를 같이 고친다**(바로 위
   *    `domesticListingEvidence` 가 남긴 그 함정) — 타입 · useMemo · **deps** ·
   *    Workspace 전달 · 영역 prop. 하나라도 빠지면 **조용히** 사라진다.
   */
  marketPriceKrw: number | null;
  marketPriceMarginPercent: number | null;
  /** 🔵 MI-MARGIN-01 — 위 마진이 수수료 차감 후 값인가(이름을 사실대로 붙이기 위한 것). */
  marketPriceMarginFeeDeducted?: boolean;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-INVESTIGATION-STATE-UX-2 ④ — **조사 «상태» 를 같이 올려보낸다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 기준선 덤프가 잡은 사실 — 조사가 **돌고 있는 동안** 결론 영역이
   *    「후보 조회 결과가 아직 없습니다」를 말했다(= 「없다」고 단정). 그 영역은
   *    `rows`(결과)만 받고 **진행/실패 여부를 알 길이 없었다.**
   * 🟢 그래서 칸 하나를 더한다. 🔴 **새 state·새 계산 0** — 이 패널이 이미 들고 있는
   *    `autoChecking`(prop) · `loading`(state) · `data === null`(기존 `loadFailed`
   *    술어와 **같은 식** · :2664)에서 **파생** 한다.
   * 🔴🔴 **가격 집계 owner 가 아니다** — 금액/건수를 한 글자도 바꾸지 않는다
   *    (CPO 범위 제한: GET 집계 owner 유지 · POST transient 승격 금지).
   */
  investigation: "INVESTIGATING" | "READY" | "FAILED";
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **별도 축**(CPO 승인 2026-11-09)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🟢 **새 API·새 계산 0** — 서버가 이미 보낸 `data.referenceProfitability` 그대로다.
   * 🔴🔴 **위 A/B 두 가격과 합치지 않는다** — A 는 원가 기준 추천가, B 는 국내 EXACT
   *    기준 시장가격이고, 이것은 **참고가격(COMPARISON 포함) 기준** 이다. 셋은 분모가
   *    다르므로 **같은 줄에 적지 않는다**(B 금액 비노출 동결도 그대로 유지한다).
   * 🔴 `null` 은 「참고가격이나 원가가 없다」이고 **실패가 아니다** — 받는 쪽은 그때
   *    **영역을 만들지 않는다**(없는 수익성을 지어내지 않는다).
   */
  referenceProfitability: ReferenceProfitabilityResult | null;
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **요약 입력 조립의 «단일 owner»**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **먼저 — 이 함수가 생긴 이유는 지시서 전제가 반증됐기 때문이다.**
 *
 * 작업지시서는 「요약이 아직 `MiPanelView` 안에서 그려지고 있어 후보 카드와 **중복
 * 노출** 중이므로 위로 «옮긴다»」였다. 🔴 실측하니 그렇지 않았다:
 * ```
 * CommerceWorkspace    <DomesticPriceIntelligencePanel presentation="HIDDEN" …>  (전수 1곳)
 * 이 파일              if (presentation === "HIDDEN") return null;   ← MiPanelView «앞»
 *   ⟹ 🔴 `MiPanelView` 는 **운영에서 한 번도 마운트되지 않는다**
 *   ⟹ 🔴 그 안의 `<ProductJudgementSummary>` 는 **죽은 렌더** 였다
 * ```
 * ⟹ 🔴🔴 **중복이 아니라 «부재» 였다.** 셀러는 상품 판단 요약을 **본 적이 없다**.
 *    그래서 이 STEP 은 「이동」이 아니라 **「처음 연결」** 이다(보고서에 그대로 적는다).
 *
 * ── 🔴 그래서 지시서의 ⒜(「`MiPanelView` 에서 두 번째 콜백」)를 글자 그대로 둘 수 없다 ──
 * 그 컴포넌트는 마운트되지 않으므로 **effect 가 영원히 발화하지 않는다.**
 * 🟢 CPO 가 ⒜ 로 지키려던 것 셋은 그대로 지킨다:
 * ```
 * ① Workspace 에서 **재계산 0**            → 워크스페이스는 받은 객체를 **그리기만** 한다
 * ② 요약 데이터 owner 를 **둘로 만들지 않는다** → 조립 규칙은 **이 함수 하나** 다
 * ③ `MarketComparisonInput` 계약 **불변**   → 칸을 더하지 않고 **두 번째 콜백** 을 쓴다
 * ```
 * 🔴 바뀐 것은 **그 콜백을 «누가» 발화하는가** 하나다 — `MiPanelView`(죽은 컴포넌트)가
 *    아니라 **바깥 패널**(`HIDDEN` 에서도 훅이 전부 도는 그 컴포넌트)이다. 🟢 그래서
 *    첫 번째 콜백(`onMarketComparisonChange`)과 **같은 컴포넌트 · 같은 ref 패턴** 이 된다.
 *
 * ── 🟢 왜 바깥 패널이 이 값을 만들 수 있나 (실측) ───────────────────────────
 * 이 조립이 쓰는 재료가 **전부 `data` 의 순수 파생 + 바깥 패널이 이미 가진 값** 이다:
 * ```
 * cost · currentPrice · domesticCompetition · domesticMarketSplit · sellerDecision  ← data
 * hasAnyData        = 위 셋의 순수 식                      (MiPanelView:3452 와 **같은 식**)
 * marketContext     = buildMarketContext(domesticMarketSplit/Competition)  ← 순수
 * domesticEvidence  = buildDomesticMarketEvidence(marketContext, …)        ← 순수
 * overseas · 출처 6배열  ← 바깥 패널이 이미 들고 MiPanelView 로 내려보내던 props/state
 * ```
 * 🔴 **그러므로 「Workspace 가 다시 계산한다」가 아니다** — 계산은 패널 쪽에 남고,
 *    그 규칙이 **함수 하나** 로 모여 사본이 생길 자리가 없어졌다.
 * 🔴 **새 판정값을 만들지 않는다** — 다른 owner 가 낸 문자열을 고르는 것뿐이다
 *    (`judgement-summary.ts` 머리 주석의 그 규칙 그대로).
 * 🔴 `data` 가 없으면 **`null`** 이다 — 「아직 분석이 없다」를 빈 요약으로 지어내지 않는다.
 * 🔴 출처 **여섯** 을 전부 센다. 하나라도 빠지면 요약이 「후보 없음」이라 말하는데
 *    아래 카드에는 행이 서는 모순이 생긴다(이 저장소가 E2E-04 에서 실제로 밟은 함정).
 */
/**
 * 🔴 **읽는 칸을 타입에 적는다.** `PriceHistoryResponse` 전체를 받으면 ⒜ 이 함수가 무엇에
 *    의존하는지 타입이 말하지 못하고 ⒝ 하니스가 거대 fixture 를 만들다가 `as never` 로
 *    타입을 가리게 된다(WU-092 가 그렇게 「A_DISCOVERY」라는 거짓 결론을 냈다).
 * 🟢 `Pick` 이라 **칸 이름과 타입은 응답 계약에서 그대로** 온다(사본 0).
 */
export type JudgementSummarySource = Pick<
  PriceHistoryResponse,
  | "cost"
  | "currentPrice"
  | "domesticCompetition"
  | "domesticMarketSplit"
  | "sellerDecision"
  /** 🔵 MI-REVIEW-MATCH-DISPLAY-1 — 표시 분기 재료. 🔴 판정 계산에는 쓰지 않는다. */
  | "representativeVerdict"
  /** 🔴 WEEK-CLOSE — 미확정 도착원가 표시 재료(계산 0). */
  | "arrivalCostGate"
  /** 🔵 MI-SELLER-DECISION-CARD — 국내 제외 판매처(표시 재료 · 계산 0). */
  | "domesticSameExcluded"
  | "domesticSameWithoutPrice"
>;

/**
 * 🔵 MI-NEEDS-INFO-COPY-01 — `NEEDS_INFO` 머리말 재료(서버 응답 그대로 · 새 판정 0).
 *    🔴 세 판정 표시(요약 · 단계 메시지 · CommerceWorkspace)가 **같은 함수** 로 만든다.
 */
export function needsInfoFactsFromResponse(
  data: Pick<PriceHistoryResponse, "cost" | "currentPrice" | "arrivalCostGate"> | null | undefined,
): NeedsInfoFacts | null {
  if (!data?.currentPrice) return null;
  const cp = data.currentPrice;
  /** 🔴 요약 카드 `purchase` 와 **같은 모양** 으로 만든다(같은 술어가 같은 입력을 본다). */
  return needsInfoFactsOf({
    purchase: {
      amount: cp.costInput?.amount ?? null,
      currency: cp.costInput?.currency ?? null,
      costKrw: cp.costPriceKrw,
      landedKrw: data.cost?.landedCostKrw ?? null,
      unresolvedReason: cp.costUnresolvedReason ?? null,
      originStock: cp.originStock ?? null,
    },
    arrivalCostBlocked: data.arrivalCostGate?.blocked === true,
  });
}

export function buildJudgementSummaryInput(input: {
  data: JudgementSummarySource | null;
  overseasMarketEvidence: MarketEvidenceSummary | null;
  urlCandidateEvidence: GeminiTransientRow[] | null;
  geminiEvidence: GeminiTransientRow[] | null;
  overseasAutoEvidence: GeminiTransientRow[] | null;
  reviewedSameEvidence: GeminiTransientRow[] | null;
  domesticListingEvidence: GeminiTransientRow[] | null;
  webSearchEvidence: GeminiTransientRow[] | null;
}): JudgementSummaryInput | null {
  const { data } = input;
  if (!data) return null;
  const { cost, currentPrice, domesticCompetition, domesticMarketSplit, sellerDecision, representativeVerdict } = data;
  /** 🔴 `MiPanelView` 의 `hasAnyData` 와 **같은 식** 이다 — 조건을 늘리지 않는다. */
  const hasAnyData =
    domesticCompetition.tier !== "NONE" || currentPrice.sellingPriceKrw != null || cost != null;
  const marketContext = buildMarketContext({
    domesticBasis: domesticMarketSplit.basis,
    domesticAveragePriceKrw: domesticCompetition.averagePriceKrw,
    domesticLowestPriceKrw: domesticCompetition.lowestPriceKrw,
    domesticSellerCount: domesticCompetition.sellerCount,
    domesticUnresolved: domesticCompetition.priceMarketBasis === "UNRESOLVED",
  });
  return {
    /**
     * 🔵 MI-REVIEW-MATCH-DISPLAY-1 — 요약 헤드라인도 **같은 resolver** 를 쓴다.
     * 🔴 세 화면이 한 함수를 쓰지 않으면 화면끼리 다른 판단을 말한다(계약이 FAIL 로 잡는다).
     */
    verdictLabel: hasAnyData
      ? (resolveSellVerdictCopy(sellerDecision.finalVerdict, representativeVerdict?.code ?? null, needsInfoFactsFromResponse(data))?.title ?? null)
      : null,
    /**
     * 🔵 SELLER-DECISION-UI-1 ⒝ — 「핵심 판단 이유」. **기존 MI 산출을 그대로 옮긴다.**
     * 🔴 문장을 만들지 않는다 · 🔴 `recommendedPriceKrw` 는 여기로 오지 않는다
     *    (그 값의 owner 는 `CommerceWorkspace` 이고 요약에는 **렌더 prop** 으로 들어간다).
     */
    decisionReason: hasAnyData ? (sellerDecision.reasons?.[0] ?? null) : null,
    /** 🔴 WEEK-CLOSE — 서버가 낸 미확정 항목 «이름» 그대로(새 판정 0). */
    unresolvedArrivalCosts: data.arrivalCostGate?.blocked ? data.arrivalCostGate.items.map((i) => i.label) : [],
    /** 🔴 WEEK-CLOSE 2차 — 「이름: 이유」 그대로(새 판정 0). */
    unreflectedArrivalCosts: (data.arrivalCostGate?.unreflected ?? []).map((i) => `${i.label}(${i.reason})`),
    landedCostKrw: cost?.landedCostKrw ?? null,
    /** 🔵 MI-SELLER-DECISION-CARD — 국내 비교 사실과 판정 코드(서버 값 그대로). */
    domesticFacts: {
      includedCount: domesticCompetition.sellerCount,
      lowestKrw: domesticCompetition.lowestPriceKrw,
      basis: domesticMarketSplit.basis,
      excluded: data.domesticSameExcluded ?? [],
      withoutPrice: data.domesticSameWithoutPrice ?? [],
      /** 🔵 MI-DOMESTIC-VIEW-01 — 포함 판매처(서버 표본 그대로 · 계산 0). */
      included: (domesticCompetition.sampleListings ?? []).map((l) => ({
        mallName: l.mallName ?? null,
        priceKrw: l.priceKrw ?? null,
        productUrl: l.productUrl ?? null,
        checkedAt: l.checkedAt ?? null,
        soldOut: l.soldOut ?? null,
      })),
    },
    verdictCode: hasAnyData ? sellerDecision.finalVerdict : null,
    /** 🔵 MI-MARGIN-01 — 서버 예상 수수료율 그대로(새 계산 0). */
    expectedFeePercent: cost?.feePercent ?? null,
    /**
     * 🔵 MI-UI-CONSISTENCY-02 — 판정이 쓴 원가·재고를 그대로(계산 0).
     * 🔵 -03 — 원가 «미확정 사유» 가 있으면 다른 데이터가 없어도 싣는다(원본 품절이 「확인 중」으로만 보이지 않게).
     */
    purchase: hasAnyData || currentPrice.costUnresolvedReason != null
      ? {
          amount: currentPrice.costInput?.amount ?? null,
          currency: currentPrice.costInput?.currency ?? null,
          exchangeRate: currentPrice.costInput?.exchangeRate ?? null,
          costKrw: currentPrice.costPriceKrw,
          landedKrw: cost?.landedCostKrw ?? null,
          unresolvedReason: currentPrice.costUnresolvedReason ?? null,
          originStock: currentPrice.originStock ?? null,
          sellerDomain: currentPrice.costSellerDomain ?? null,
          sellerSoldOut: currentPrice.costSellerSoldOut ?? null,
        }
      : null,
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 MI-SELLER-RESULT-UX-REFINE-1 C — **「가격 계산 기준」을 «사실» 로 공급한다**
     * ══════════════════════════════════════════════════════════════════════════
     *
     * 🔴 **새 계산 0** — 이미 계산된 `cost`(착지원가 분해)에서 **무엇이 실제로 들어갔는지**
     *    만 읽는다. 🔴 적용하지 않은 기준을 적용한 것처럼 적지 않는다(CPO C 명시).
     * 🔴 금액을 넘기지 않는다 — 요약의 금액 owner 는 추천 판매가격 하나다(C-2-a).
     * 🔴 「국내 시장가격 **참고**」는 **참고** 다 — A 권장가는 시장가를 쓰지 않는다
     *    (그 둘을 같은 말로 적으면 A/B 가 섞인다 · 2026-11-08 동결 정책).
     */
    priceBasisApplied: hasAnyData
      ? {
          /** 🟢 원가가 실제로 계산됐다(착지원가 > 0). */
          cost: (cost?.landedCostKrw ?? 0) > 0,
          /**
           * 🔴🔴 **마진·수수료 «퍼센트» 는 이 builder 가 들고 있지 않다** — `cost` 는
           *    `{originalAmount, originalCurrency, costKrw, shippingKrw, landedCostKrw,
           *    suggestedPriceKrw}` 뿐이다(타입이 내 추측을 잡았다 · 이 저장소의 반복 함정).
           * 🟢 그래서 **지어내지 않고 «파생 가능한 사실»** 을 쓴다 — 권장가가 착지원가보다
           *    크면 **마진과 수수료가 실제로 올려 놓은 것** 이다(`computePriceBreakdown` 은
           *    그 둘로만 올린다). 🔴 둘을 **따로** 주장하지 않는다 — 같은 한 사실이다.
           * 🔴 그래서 `margin`·`fee` 를 **같은 값** 으로 둔다(둘 중 하나만 적으면 거짓이 된다).
           */
          margin: (cost?.suggestedPriceKrw ?? 0) > (cost?.landedCostKrw ?? 0),
          fee: (cost?.suggestedPriceKrw ?? 0) > (cost?.landedCostKrw ?? 0),
          /** 🟢 국내 참고가 실제로 있을 때만 「참고」라고 적는다(없으면 그 줄이 빠진다). */
          domesticMarketReference: domesticCompetition.sellerCount > 0,
        }
      : null,
    domestic: buildDomesticMarketEvidence({
      context: marketContext,
      basis: domesticMarketSplit.basis,
      exactSellerCount: domesticMarketSplit.exact.sellerCount,
      comparisonSellerCount: domesticMarketSplit.comparison.sellerCount,
    }),
    overseas: input.overseasMarketEvidence ?? null,
    transient: [
      { sourceLabel: "직접 입력", rows: input.urlCandidateEvidence ?? [] },
      { sourceLabel: "웹 검색", rows: input.geminiEvidence ?? [] },
      { sourceLabel: "해외 자동검색", rows: input.overseasAutoEvidence ?? [] },
      { sourceLabel: "이전 확인 후보", rows: input.reviewedSameEvidence ?? [] },
      { sourceLabel: "국내 목록 탐색", rows: input.domesticListingEvidence ?? [] },
      { sourceLabel: "AI 검색", rows: input.webSearchEvidence ?? [] },
    ],
  };
}

export function DomesticPriceIntelligencePanel({
  snapshotId,
  snapshotOriginPrice = null,
  onPriceLevelChange,
  onSellerVerdictChange,
  /** 🔵 MI-REVIEW-MATCH-DISPLAY-1 — 표시 분기 재료(배선 1개). */
  onRepresentativeVerdictChange,
  onMarketSignalChange,
  onRequestPriceReview,
  autoChecking,
  autoCheckResult,
  presentation = "FULL",
  onOpenDetail,
  onCloseDetail,
  priceCalculationDetail = null,
  profitability = null,
  overseasMarketEvidence = null,
  onOpenDomesticEvidence,
  onOpenOverseasEvidence,
  openPriceDetailRequest = 0,
  /** 🔴 WU-132 ① — MI 산출을 「📊 시장 가격 비교」 영역으로 올려보낸다. */
  onMarketComparisonChange,
  /** 🔵 MI-SELLER-VERDICT-REFRESH-01 — 판매자 판정 저장 후 MI 재조회 요청(카운터). */
  reviewRefreshRequest = 0,
  onReviewRefreshSettled,
  /**
   * 🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **두 번째 콜백**(상품 판단 요약).
   * 🔴 위 콜백과 **합치지 않는다** — `MarketComparisonInput` 계약은 불변이다(CPO ⒜).
   */
  onJudgementSummaryChange,
  onOverseasCostReviewChange,
  /** 🔴 WU-132 ④ — 검토 구역의 원본 ↔ 후보 육안 비교용. */
  originImageUrl = null,
  originTitle = null,
}: {
  snapshotId: string;
  /**
   * UX 2.4.1(CEO 지시, 2026-09-11) — 스냅샷에 저장된 원본 판매자 페이지 가격
   * (통화 그대로). 서버 응답을 늘리지 않고 CommerceWorkspace가 이미 들고 있는
   * canonicalProduct.price를 그대로 넘긴다 — 셀러가 Source Data에서 보는 원본
   * 가격과 ①이 같은 값을 말하게 하기 위한 연결이다.
   *
   * 쓰이는 경우는 하나뿐이다: 원가 기준이 "판매자의 한국 표시가"라 응답 어디에도
   * 원본 통화 가격이 남지 않은 상품(costBasis = KR_MARKET). 가격을 읽지 못한
   * 스냅샷(priceValidity ≠ VALID)은 호출부가 null로 넘긴다 — 못 읽은 값을
   * 원본가격이라고 부르지 않는다.
   */
  snapshotOriginPrice?: { amount: number; currency: string } | null;
  /** P-32 — "팔 만한가?"의 답(판매 판정)을 상위로 보고한다. CommerceWorkspace가
   * 이 값과 등록 준비 상태를 한 화면에 나란히 놓기 위해 쓴다. 두 값을 합쳐
   * 새 판정을 만들지는 않는다(registration-readiness-outcome.ts 참고). */
  onSellerVerdictChange?: (verdict: SellerDecisionInfo["finalVerdict"] | null) => void;
  /**
   * 🔵 MI-REVIEW-MATCH-DISPLAY-1 — **표시 분기 재료 하나**(배선 1개 · CPO 승인).
   * 🔴 위 콜백과 **같은 effect · 같은 패턴** 이다. 내부 판정값은 한 글자도 바뀌지 않는다.
   */
  onRepresentativeVerdictChange?: (code: RepresentativeVerdict["code"] | null, needsInfo?: NeedsInfoFacts | null) => void;
  /** N-4.08 STEP6-4와 같은 패턴(onReadinessChange) — 이 패널이 계산한 값을
   * CommerceWorkspace가 탭 배지/상태 요약에 캐싱해서 쓸 수 있게 보고한다. */
  onPriceLevelChange?: (level: PriceLevel) => void;
  /**
   * UX 2.1(CEO 지시, 2026-09-11) — 이 패널 안에서만 돌던 진행 표시(시장가격 →
   * 국내비교 → 레이더 → 가격비교)를 상단의 단 하나뿐인 작업 Flow로 올려보낸다.
   *
   * 그 진행 표시가 여기 갇혀 있었기 때문에 셀러는 "MI는 별도 작업인가?"를
   * 물었다 — 실제로는 ② 시장 판단, 즉 흐름의 핵심 단계 하나가 돌고 있는
   * 것이었다. 여기서 새 판정을 만들지 않는다: 이미 갖고 있는 요청 완료 여부와
   * 서버 응답의 존재 여부만 사실 그대로 옮긴다.
   */
  onMarketSignalChange?: (signal: WorkflowMarketSignal) => void;
  /** N-4.18-H-2 STEP H-2-5 — "[가격/마진 확인]" 버튼. 이 패널은 상품정보
   * 탭에서만 마운트되고 PriceEditor는 커머스 플랫폼 탭에만 있어(서로 다른
   * 탭), 실제 이동은 CommerceWorkspace가 탭 전환+스크롤로 처리한다. */
  onRequestPriceReview?: () => void;
  /** P-18(CPO 지시, 2026-09-01) — page.tsx가 최초 스냅샷 생성 직후 자동으로
   * 쏜 가격 확인(POST /api/price-history/check)이 아직 응답 전인 동안 true.
   * true→false로 바뀌면(자동 확인 완료) 아래 useEffect가 데이터를 다시
   * 읽는다 — 컴포넌트 mount 자체를 트리거로 쓰지 않는다는 원칙 그대로,
   * 이 패널은 그 신호를 그냥 전달받아 반응만 한다. */
  autoChecking?: boolean;
  /**
   * 🔴🔴 WU-082 — **자동 1회차 POST /check 의 응답.**
   *
   * 그 응답에만 있는 참고 축(국내/해외 transient)을 화면이 버리고 있었다 —
   * page.tsx 가 body 를 읽지 않았고 GET 경로는 transient 를 넘기지 않는다.
   * 🟢 여기서는 **초기값으로만** 쓴다. 셀러가 「🔄 다시 분석」을 누르면 그 POST
   *    응답이 **덮어쓴다**(기존 동작 그대로).
   * 🔴 저장하지 않는다 · GET 이 이 값을 덮지 않는다(WU-059 계약 유지).
   */
  autoCheckResult?: unknown;
  /**
   * UX 2.2(CEO 지시, 2026-09-11) — 이 패널의 **표현 무게**. 데이터도, 계산도,
   * 서버 호출도 전혀 달라지지 않는다(아래 useState/useEffect는 어느 값이든
   * 똑같이 돈다) — 같은 결과를 통째로 펼칠지 한 줄로 접을지만 정한다.
   *
   *   FULL    ② 시장 판단이 현재 단계 — 화면의 주인공.
   *   SUMMARY ③④ — 결론 한 줄 + [판단 상세보기].
   *   HIDDEN  아직 판단할 근거 자체가 없는 구간. 계산은 그대로 돌고 화면에만 없다.
   *
   * ── HIDDEN이 return null인 것이 중요한 이유 ─────────────────────────────
   * 이 패널은 이제 탭 분기 밖(CommerceWorkspace 껍데기)에서 **항상** 마운트된다.
   * 예전처럼 상품정보 탭 안에서만 마운트되면, 쿠팡 탭이 sessionStorage로 복원된
   * 세션에서는 패널이 아예 뜨지 않아 ② 시장 판단이 영원히 "시작 안 함"에
   * 머물렀다 — 상단 단계가 탭에 따라 뒤로 돌아가는 실제 버그였다. 화면에서
   * 숨길 때도 언마운트하지 않는 이유가 그것이다.
   */
  presentation?: MiPresentation;
  /** 요약 카드의 [판단 상세보기]. 단계를 되돌리지 않고 판단만 펼친다. */
  onOpenDetail?: () => void;
  /** 펼쳐 둔 판단을 다시 접는다. 상세보기로 펼친 경우에만 넘어온다. */
  onCloseDetail?: () => void;
  /**
   * MI/PRICE-1(CEO 지시, 2026-09-12) — ③ 💰 수익성의 접힘 안에 들어가는 **상세
   * 계산**. 제품 전체에서 이 슬롯 하나뿐이다(PriceCalculationDetail).
   *
   * ── 왜 컴포넌트가 아니라 슬롯(ReactNode)인가 ─────────────────────────────
   * 상세 계산은 CanonicalProduct와 그 setter 넷을 읽고 쓴다. 그 값을 이 패널이
   * 직접 받으면, 셀러가 배송비를 10원 고칠 때마다 MI가 통째로 다시 그려지고
   * 언젠가는 "가격이 바뀌었으니 다시 분석하자"는 코드가 여기 들어온다. 그 순간
   * 숫자 하나 고칠 때마다 10~20초짜리 재분석이 붙는다.
   *
   * 그래서 이 패널은 product를 통째로 받지 않는다(price-single-surface.test.ts가
   * 이 사실을 마운트 지점에서 검사한다). 이미 만들어진 노드를 자리에 놓기만
   * 하고, 상태와 핸들러 소유권은 CommerceWorkspace에 그대로 남는다 —
   * StageBody가 무거운 편집기를 ReactNode로 받는 것과 완전히 같은 규칙이다.
   */
  priceCalculationDetail?: React.ReactNode;
  /**
   * MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 위 슬롯이 그리는 숫자 셋. 수익성 요약이
   * 상세 계산과 같은 값을 말하게 하는 유일한 통로다(MiPanelView의 같은 이름 prop
   * 주석 참고). 여기서도 product를 받지 않는다 — 숫자만 지나간다.
   */
  profitability?: ProfitabilityNumbers | null;
  /**
   * MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 🌎 해외 시장 요약과 두 드릴다운.
   *
   * 이 패널은 해외 가격을 **조회하지 않는다**. 조회는 화면 아래 해외 가격비교
   * 패널이 이미 하고 있고, 그 결과로 만든 요약이 CommerceWorkspace를 거쳐 여기로
   * 내려온다 — 같은 조회를 두 곳에서 하면 한 화면에 해외 가격이 두 벌 생긴다.
   * 드릴다운도 마찬가지로 이 패널이 표를 그리지 않고, 이미 있는 그 패널을 연다.
   */
  overseasMarketEvidence?: MarketEvidenceSummary | null;
  onOpenDomesticEvidence?: () => void;
  onOpenOverseasEvidence?: () => void;
  /**
   * 바깥에서 "가격이 왜 이 값인지 보여달라"는 요청이 올 때마다 1씩 올라가는 값
   * (③ 등록 준비의 확정 카드, 채널 화면의 [상품정보 가격 계산 →]).
   *
   * 불리언이 아니라 카운터인 이유는 StageBody.openPriceSurfaceRequest와 같다:
   * 같은 요청이 두 번 올 수 있는데(접었다가 다시 누르는 경우) 불리언이면 두
   * 번째 클릭에서 값이 그대로라 아무 일도 일어나지 않는다.
   */
  openPriceDetailRequest?: number;
  /**
   * 🔴🔴🔴 WU-132 ① — **MI 산출을 「📊 시장 가격 비교」 영역으로 올려보내는 통로.**
   *
   * 왜 필요한가(전수검토의 핵심 사실) — 그 영역의 두 패널은 **클라이언트가 자기
   * 검색을 돌려** `mayShowCandidate` 로 거르므로 `/check` 의 **MI verdict 를 한 번도
   * 보지 않는다.** 그래서 「MI 가 SAME 이라 판정한 후보」가 가격 비교에 **구조적으로
   * 닿지 못했다.** 🟢 이 콜백이 그 공급선이다.
   *
   * 🔴 **값을 가공하지 않는다** — 서버가 낸 네 배열과 두 집계를 그대로 올린다.
   *    선별(SAME + 판매중 + 가격확인)은 그 영역의 선별기가 한다(`mi-same-candidates`).
   * 🟢 방향은 `ComparisonShopSearch.onEvidenceChange` 와 **같다** — 새 패턴이 아니다.
   */
  onMarketComparisonChange?: (input: MarketComparisonInput) => void;
  /**
   * 🔵🔵 MI-SELLER-VERDICT-REFRESH-01 — **판매자 판정 저장 후 MI 재조회 요청.**
   * 🔴 카운터다(`openPriceDetailRequest` 와 같은 이유 — 같은 요청이 두 번 올 수 있다).
   * 🔴 부르는 것은 **기존 GET `/api/price-history/[id]` 하나** 다 — `/check`(재분석·검색)는
   *    부르지 않는다. 그 GET 은 화면 재진입과 **같은 응답** 이다.
   */
  reviewRefreshRequest?: number;
  /** 🔵 REFRESH-01 — 재조회가 끝났다(`true` 성공 · `false` 실패 = 이전 결과 유지). */
  onReviewRefreshSettled?: (ok: boolean) => void;
  /**
   * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **상품 판단 요약을 올려보내는 두 번째 채널.**
   *
   * 🔴 왜 **두 번째** 인가 — 위 `onMarketComparisonChange` 의 payload 에 칸을 더하면
   *    「후보/가격」과 「결론 요약」이 **한 객체의 수명을 공유** 하게 되고, 한쪽 deps 가
   *    바뀔 때 다른 쪽도 같이 재보고된다. CPO 가 ⒜(두 채널)로 확정한 이유가 그것이다.
   * 🔴 `null` 은 **「아직 분석 결과가 없다」** 다 — 받는 쪽은 **아무것도 그리지 않는다**.
   * 🔴 값을 **가공하지 않는다** — `buildJudgementSummaryInput` 산출을 그대로 올린다.
   */
  onJudgementSummaryChange?: (input: JudgementSummaryInput | null) => void;
  /**
   * 🔵 KIDS MI SPRINT 7 — **세 번째 채널**: GET 응답의 `sourcingCost` 를 그대로 올린다(가공 0).
   * 🔴 이 패널은 운영에서 `presentation="HIDDEN"` 으로 훅만 돈다 ⟹ 화면은 받는 쪽(Workspace)이 그린다.
   * 🔴 `null` = 아직 결과 없음 — 받는 쪽은 아무것도 그리지 않는다.
   */
  onOverseasCostReviewChange?: (input: SourcingCostResult | null) => void;
  /**
   * 🔴 WU-132 ④ — 원상품 대표 이미지/제목. 검토 구역이 「원본 ↔ 후보」 사진을
   *    나란히 그리는 데만 쓴다. 🔴 판정·가격·집계에 들어가지 않는다.
   */
  originImageUrl?: string | null;
  originTitle?: string | null;
}) {
  const [data, setData] = useState<PriceHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  // MI-UX-FINAL-REVIEW(CEO 지시, 2026-09-12) — 펼침 상태(showMarketDetail /
  // showPriceDetail / showGlobalMarketDetail / showDomesticDetail / showHistory /
  // showMatchEvidence / showCalcDetail)는 전부 MiPanelView로 내려갔다. 여기
  // 남는 것은 "서버에서 무엇을 읽었는가"뿐이다 — 그 분리가 있어야 화면 전체를
  // 서버 렌더로 그려서 첫 화면에 무엇이 서는지 직접 확인할 수 있다.
  // MI-FLOW-2(CEO 지시, 2026-09-11)의 규칙은 그대로다: "왜"를 묻는 접힘은
  // 화면에 하나뿐이고, 나머지는 전부 그 아래에 산다.
  const [rechecking, setRechecking] = useState(false);
  const [recheckResult, setRecheckResult] = useState<RecheckResult | null>(null);
  const [candidates, setCandidates] = useState<DomesticCandidate[]>([]);
  /**
   * 🔴🔴 WU-022 — Gemini 웹 검색 후보. **저장되지 않는다** → DB 에서 다시 읽을 수 없고
   *    「지금 확인」 응답에만 존재한다. 그래서 fetch 로 불러오는 `candidates` 와 달리
   *    **이 state 가 유일한 보관처** 다(새로고침하면 사라지는 것이 맞다).
   * 🔴 flag OFF 면 서버가 `null` 을 준다 → 구역이 렌더되지 않는다.
   */
  const [geminiEvidence, setGeminiEvidence] = useState<GeminiTransientRow[] | null>(null);
  /**
   * 🔴🔴 WU-024 — **셀러가 공급하는 후보 URL.** 이것이 Registry 밖 후보의 «생산자» 다.
   *
   * 🔴 저장하지 않는다 — 입력값도 결과도 DB 에 가지 않고 state 에만 있다(「이번 확인」).
   * 🔴 AI 가 아니다 — 서버는 이 문자열에서 **URL 만** 꺼내 페이지를 열어 본다.
   */
  const [candidateUrlsText, setCandidateUrlsText] = useState("");
  const [urlCandidateEvidence, setUrlCandidateEvidence] = useState<GeminiTransientRow[] | null>(null);
  /**
   * 🔴🔴 WU-130 — **해외 자동검색 후보.** 위 둘과 **다른 state** 다(출처 보존).
   *    🟢 셀러가 아무것도 붙여넣지 않아도 채워지는 유일한 후보 배열이다 —
   *       그래서 「붙여넣은 결과」와 한 칸에 담으면 그 사실이 화면에서 사라진다.
   */
  const [overseasAutoEvidence, setOverseasAutoEvidence] = useState<GeminiTransientRow[] | null>(null);
  /**
   * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 URL 을 다시 확인한 결과.**
   *    🟢 셀러가 아무것도 하지 않아도 채워지고(이력이 있으면), 위 셋과 **다른 칸** 이다 —
   *       「당신이 지금 넣은 URL」이 아니라는 사실이 화면에서 사라지면 안 된다.
   */
  const [reviewedSameEvidence, setReviewedSameEvidence] = useState<GeminiTransientRow[] | null>(null);
  /**
   * 🔴🔴🔴 CORE-2R-5 UI FIX — **다섯 번째 출처(국내 목록 탐색)가 여기 없었다.**
   *
   * CORE-2R-4 가 `domesticListingEvidence` 를 만들어 **MI 입력(check/route)에는** 넘겼는데
   * **이 패널이 그 칸을 읽지 않았다** ⟹ 국내 후보 둘(도노키즈 · 미니부띠끄 · 각 KRW 88,000)이
   * `marketComparisonInput.rows` 에 **한 번도 들어가지 못했다** ⟹ 🇰🇷 블록이
   * 「후보를 찾지 못했습니다」만 말하고 후보 수·판매처 수가 전부 0 으로 보였다.
   * 🔴 생산자를 늘릴 때 **읽는 쪽 다섯 자리**(응답 타입 2 · setter 2 · rows/deps)를 같이
   *    고쳐야 한다 — 하나라도 빠지면 **조용히** 사라진다(계약이 이제 그것을 문다).
   */
  const [domesticListingEvidence, setDomesticListingEvidence] = useState<GeminiTransientRow[] | null>(null);
  /**
   * 🔴🔴🔴 E2E-03 UI FIX — **여섯 번째 출처(웹 검색)가 여기 없었다. 바로 위 함정의 재발이다.**
   *
   * SP-07 이 `webSearchEvidence` 를 만들어 **MI 입력(check/route)에는** 넘겼는데
   * **이 패널이 그 칸을 읽지 않았다** ⟹ AI Search 가 찾아온 **국내 후보가 화면에서
   * 통째로 사라졌다**(CEO 캡처에 해외 후보만 보였다).
   *
   * 🔴 실측으로 확정했다 — 같은 상품의 Search raw 에 **🇰🇷 URL 이 6건** 있었고
   *    (gmarket ×2 · 11st · coupang · danawa · lfmall) 그중 **11st · danawa 가 후보까지**
   *    왔는데도 화면에 서지 못했다 ⟹ 탈락 지점은 Search 도 Crawl 도 Identity 도 아니다.
   * 🔴 바로 위 주석이 「생산자를 늘릴 때 **읽는 쪽 다섯 자리** 를 같이 고쳐야 한다」고
   *    적어 뒀는데 내가 그대로 밟았다.
   */
  const [webSearchEvidence, setWebSearchEvidence] = useState<GeminiTransientRow[] | null>(null);
  /**
   * 🔵🔵🔵 DIP-01 — **⑧ 게이트가 버린 후보.**
   *
   * 🔴🔴 **`marketComparisonInput.rows` 에 넣지 않는다.** 그 배열은 「📊 시장 판매 판단」
   *    (가격/판정 영역)의 입력이고, 이 후보들은 **판정을 끝내지 않았다**. 넣으면
   *    셀러가 판정되지 않은 것을 판정된 것으로 읽는다.
   * 🟢 그래서 이 state 는 **후보 카드 구역에만** 쓰인다(소비처 둘 중 하나에만).
   */
  const [weakCandidateEvidence, setWeakCandidateEvidence] = useState<GeminiTransientRow[] | null>(null);
  /** 🔵 4-G — 「판매자 확인 필요」 후보(서버 응답 그대로 · 두 fetch 경로 모두 set). */
  const [sellerConfirmationEvidence, setSellerConfirmationEvidence] = useState<SellerConfirmationRow[] | null>(null);
  /**
   * 🔵🔵 IDENTITY-EVIDENCE-API-UI-1 — `/check` 응답의 **근거 대조**.
   * 🔴 `null`(경로 미실행) 과 `{candidates:[]}`(돌았는데 대조 0) 을 **가른다** —
   *    그래서 `GeminiTransientRow[]` 류가 아니라 **객체 그대로** 들고 있는다.
   */
  const [identityEvidence, setIdentityEvidence] = useState<IdentityEvidencePayload | null>(null);
  /**
   * 🔴🔴 WU-049 — **해외 참고가격.** MI 가 이미 계산한 집계를 받는다.
   *    🟢 이 값은 **이번 확인에만** 산다 — GET 경로는 transient 를 넘기지 않아
   *       항상 비어 있다(설계). 그래서 상태로 들고 다른 값을 덮어쓰지 않는다.
   */
  const [overseasReference, setOverseasReference] = useState<OverseasPriceSummary | null>(null);
  /** 🔴 WU-056 — 국내 축도 같은 모양이다. **별 state** 다(권위 집계와 섞지 않는다). */
  const [domesticReference, setDomesticReference] = useState<OverseasPriceSummary | null>(null);
  /** 🔵 MI-CONSISTENCY-01 ① — POST 응답의 국내 가격 집계 자격(GET 은 `data` 의 같은 칸). */
  const [postDomesticPriceEligibility, setPostDomesticPriceEligibility] =
    useState<DomesticPriceEligibility | null | undefined>(undefined);
  /**
   * 🔵 KIDS MI SPRINT 16 — **이번 분석(POST)의 해외 원가 검토** — 재고 확인 근거가 들어 있다.
   *    🔴 GET 은 재고 확인을 하지 않으므로(네트워크 0) 이 값이 있으면 화면은 이것을 우선한다.
   *    🔴 저장되지 않는다 — 새로 고침하면 GET 의 값(재고 미확인)으로 돌아간다.
   */
  const [postSourcingCost, setPostSourcingCost] = useState<SourcingCostResult | null>(null);
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-SELLER-MARKET-COMPARISON-A §4 — **국내 ↔ 해외 최저 ↔ 차액**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 서버가 이 값을 **계산해 두고도 아무도 읽지 않았다**(소비처 0) ⟹ 셀러 화면에
   *    「두 가격의 차이」가 **존재한 적이 없다**. 이 state 가 그 경로를 연다.
   * 🔴 **파생 정보다** — 판정·CASE·추천가격·수익성에 넣지 않는다(위 두 참고가격과 같은 원칙).
   * 🔴 한쪽이라도 없으면 서버가 **`null`** 을 준다(「0원 차이」를 만들지 않는다).
   * 🔴 **두 경로 모두** 세팅한다 — GET(재진입)만 하면 「🔄 다시 분석」에서 사라진다
   *    (`RPP-POST-WIRING-1` 이 같은 함정을 적어 뒀다).
   */
  const [marketKrwComparison, setMarketKrwComparison] = useState<{
    domesticKrw: number;
    overseasKrw: number;
    overseasCurrency: string;
    overseasAmount: number;
    differenceKrw: number;
  } | null>(null);
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-**POST-WIRING-1**(CPO 승인 A · 2026-11-09)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **바로 위 `domesticReference` 와 «같은 수명» 이다** — 둘 다 POST `/check`
   *    응답에서만 온다. 그래서 「국내 참고가격 KRW 88,000」이 뜨는 화면에서 그 가격
   *    기준 예상 마진이 **같이** 뜬다(CPO 완료 기준 그 문장).
   *
   * 🔴🔴 **GET `data` 에서 읽지 않는다 — 소유권을 섞지 않는다**(CPO 지시 ③).
   *    GET 은 `geminiEvidence` 를 null 로 부르므로 그 칸이 **항상 null** 이다
   *    (실측 고정 — `reference-profitability-production-wiring-1` W1). 🔴 둘을
   *    `??` 로 이으면 「어느 쪽 값인지」가 흐려지고, 재진입에서 **POST 값이 GET 의
   *    null 로 조용히 덮일** 수 있다.
   * 🔴 `prev ??` 를 쓰지 않는다 — WU-030 계약(상품 A→B 에서 A 값이 남는다).
   */
  const [referenceProfitability, setReferenceProfitability] =
    /** 🔵 MI-CONSISTENCY-03 ③ — `undefined` = POST 응답을 아직 받지 않았다(재진입). `null` = POST 가 «없다» 고 했다. */
    useState<ReferenceProfitabilityResult | null | undefined>(undefined);

  /**
   * 🔴🔴 WU-082 — **자동 1회차 응답을 참고 축 초기값으로 받는다.**
   *
   * 🔴 이 값이 없으면 셀러는 「🔄 다시 분석」을 **누르기 전까지** 국내/해외 참고
   *    가격을 **볼 수 없다**(실측 원인). 🟢 새 호출 0 — page.tsx 가 이미 보낸
   *    요청의 응답이다.
   * 🔴🔴 **`prev ??` 를 쓰지 않는다 — WU-030 계약이 그것을 금지한다**(상품 A→B 에서
   *    A 의 후보가 남는다). 🟢 그리고 **필요도 없다** — 이 effect 는 `autoCheckResult`
   *    가 «바뀔 때만» 돌고, 「🔄 다시 분석」은 그 값을 바꾸지 않는다(그 POST 는 패널
   *    자신의 핸들러가 직접 set 한다). 즉 덮어써도 다시 분석이 진다.
   */
  useEffect(() => {
    if (!autoCheckResult || typeof autoCheckResult !== "object") return;
    const j = autoCheckResult as {
      overseasReference?: OverseasPriceSummary | null;
      /** 🔵 A §4 — 국내↔해외 최저↔차액(파생 정보 · 판정에 섞지 않는다). */
      marketKrwComparison?: { domesticKrw: number; overseasKrw: number; overseasCurrency: string; overseasAmount: number; differenceKrw: number } | null;
      domesticReference?: OverseasPriceSummary | null;
      /**
       * 🔵 RPP-POST-WIRING-1 — **최상위 칸** 이고 바로 위 `domesticReference` 의 **짝** 이다
       *    (서버가 둘을 **같은 집계 변수** 에서 만든다 ⟹ 같은 후보 집합이다).
       */
      referenceProfitability?: ReferenceProfitabilityResult | null;
      /** 🔵 IDENTITY-EVIDENCE-API-UI-1 — **최상위 칸** 이다(`domesticShop` 안이 아니다). */
      identityEvidence?: IdentityEvidencePayload | null;
      domesticShop?: {
        geminiEvidence?: GeminiTransientRow[] | null;
        urlCandidateEvidence?: GeminiTransientRow[] | null;
        /** 🔴 WU-130 — **자동 1회차의 핵심 칸.** 셀러가 아무것도 하지 않은 상태의 후보다. */
        overseasAutoEvidence?: GeminiTransientRow[] | null;
        /** 🔴 WU-132 ⑥ — 이전 판단을 재투입한 결과. 자동 1회차에서도 채워진다. */
        reviewedSameEvidence?: GeminiTransientRow[] | null;
        /** 🔴 CORE-2R-4 — 국내 목록 탐색이 찾아낸 후보. **자동 1회차에서도 채워진다.** */
        domesticListingEvidence?: GeminiTransientRow[] | null;
        /** 🔴 E2E-03 — **여섯 번째 출처(웹 검색).** 자동 1회차에서도 채워진다. */
        webSearchEvidence?: GeminiTransientRow[] | null;
        /** 🔵 DIP-01 — ⑧ 게이트가 버린 후보. 🔴 **MI 입력이 아니다**(표시 전용). */
        weakCandidateEvidence?: GeminiTransientRow[] | null;
            sellerConfirmationEvidence?: SellerConfirmationRow[] | null;
      } | null;
    };
    setOverseasReference(j.overseasReference ?? null);
    /** 🔵 SPRINT 16 — 같은 응답의 해외 원가 검토(재고 확인 포함). */
    setPostSourcingCost((j as { sourcingCost?: SourcingCostResult | null }).sourcingCost ?? null);
    /** 🔵 A §4 — GET(재진입) 경로. 🔴 POST 쪽도 같이 세팅한다(한쪽만 하면 재분석에서 사라진다). */
    setMarketKrwComparison(j.marketKrwComparison ?? null);
    setDomesticReference(j.domesticReference ?? null);
    setPostDomesticPriceEligibility(
      (j as { domesticPriceEligibility?: DomesticPriceEligibility | null }).domesticPriceEligibility ?? null,
    );
    /** 🔵 RPP-POST-WIRING-1 — 🔴 **바로 위 줄과 같은 응답·같은 수명** 이다(A 안의 전부). */
    setReferenceProfitability(j.referenceProfitability ?? null);
    setGeminiEvidence(j.domesticShop?.geminiEvidence ?? null);
    setUrlCandidateEvidence(j.domesticShop?.urlCandidateEvidence ?? null);
    setOverseasAutoEvidence(j.domesticShop?.overseasAutoEvidence ?? null);
    setReviewedSameEvidence(j.domesticShop?.reviewedSameEvidence ?? null);
    /** 🔴 CORE-2R-5 UI FIX — 이 줄이 없어서 국내 후보가 화면에 **한 번도** 서지 못했다. */
    setDomesticListingEvidence(j.domesticShop?.domesticListingEvidence ?? null);
    /** 🔴 E2E-03 UI FIX — **같은 이유로 AI Search 국내 후보가 사라졌다.** */
    setWebSearchEvidence(j.domesticShop?.webSearchEvidence ?? null);
    /** 🔵 DIP-01 — ⑧ 게이트가 버린 후보. 🔴 **여기 한 자리에만** 넣는다. */
    setWeakCandidateEvidence(j.domesticShop?.weakCandidateEvidence ?? null);
    /** 🔵 4-G — 같은 응답의 「판매자 확인 필요」 후보. */
    setSellerConfirmationEvidence(j.domesticShop?.sellerConfirmationEvidence ?? null);
    /**
     * 🔵 IDENTITY-EVIDENCE-API-UI-1 — 🔴 `?? null` 이 **경로 미실행** 을 그대로 보존한다
     *    (빈 배열로 바꾸지 않는다 — 그러면 「대조 대상 0」과 구분이 사라진다).
     */
    setIdentityEvidence(j.identityEvidence ?? null);
  }, [autoCheckResult]);
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-132 ① — **MI 산출을 「📊 시장 가격 비교」 영역으로 올려보낸다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **가공하지 않는다.** 네 배열을 합치고 두 집계를 그대로 올린다 — 선별(SAME +
   *    판매중 + 가격확인)은 그 영역의 선별기(`mi-same-candidates`)가 한다. 여기서
   *    선별하면 「무엇을 보여주는가」 규칙이 두 곳에 생긴다.
   * 🔴 합치는 곳이 **여기 한 곳** 이다 — 네 번 세어지지 않는다(출처는 행 배지가 말한다).
   * 🟢 콜백은 ref 로 잡는다 — 부모가 매 렌더 새 함수를 넘겨도 보고가 무한히 돌지 않는다
   *    (`ComparisonShopSearch.onEvidenceChange` 와 **같은 규약**).
   * 🔴 `null` 과 `[]` 를 섞지 않는다 — 넷이 전부 `null` 이면 「조회가 돌지 않았다」다.
   */
  /**
   * 🔵🔵🔵 CORE-E2E-CLOSE-05 — **재조회 트리거를 «참조 고정» 으로 만든다.**
   *
   * 🔴 `recheckNow` 는 함수 선언이라 매 렌더 새 참조다. 그대로 올려보내면
   *    아래 memo → effect → 워크스페이스 `setState` → 렌더 … **무한 루프** 다.
   * 🟢 `onMarketComparisonChangeRef` 와 **같은 패턴** 이다(새 패턴 0).
   * 🔴 `/check` 를 여기서 부르지 않는다 — **기존 `recheckNow` 로 위임만** 한다.
   */
  const recheckNowRef = useRef<(() => void) | null>(null);
  const stableRecheck = useCallback(() => {
    recheckNowRef.current?.();
  }, []);

  const marketComparisonInput = useMemo<MarketComparisonInput>(() => {
    const anyEvidence =
      geminiEvidence != null ||
      urlCandidateEvidence != null ||
      overseasAutoEvidence != null ||
      reviewedSameEvidence != null ||
      /** 🔴 CORE-2R-5 UI FIX — 다섯 번째 출처. 빠지면 국내 후보가 화면에서 사라진다. */
      domesticListingEvidence != null ||
      /** 🔴 E2E-03 UI FIX — **여섯 번째 출처(웹 검색).** 같은 이유로 빠뜨렸다. */
      webSearchEvidence != null;
    /**
     * ════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 CANDIDATE-UX-REFINE-04 B-3 — **재진입이면 저장분으로 선다**
     * ════════════════════════════════════════════════════════════════════════
     *
     * 🔴🔴 **「합치지」 않고 「없을 때만」 쓴다.** 그것이 중복 0 의 «구조적» 보증이다
     *    (B3-05). 합쳐서 URL 로 접으면 ⒜ 같은 후보의 live/저장 두 판이 섞이고
     *    ⒝ 어느 쪽이 이기는지 규칙이 하나 더 생긴다. 🟢 live 후보가 **하나라도**
     *    있으면(=`/check` 가 돌았으면) live 가 **전부** 이긴다 ⟹ 기존 경로는
     *    **한 글자도 바뀌지 않는다**(회귀 표면이 「rows 가 null 이던 자리」 하나다).
     * 🔴 저장분은 **표시 전용** 이다 — 서버가 가격 집계(`geminiEvidence`)와 **다른
     *    칸** 으로 보낸 값이고, 여기서도 그 둘을 섞지 않는다(B3-04).
     * 🔴 `null` 과 `[]` 를 섞지 않는다 — 저장이 0건이면 `[]` 이고 그때 화면은
     *    「조회는 됐는데 후보가 없다」를 말한다(「조회가 안 돌았다」가 아니다).
     */
    const saved = data?.savedCandidateRows ?? null;
    return {
      rows: anyEvidence
        ? [
            ...(geminiEvidence ?? []),
            ...(urlCandidateEvidence ?? []),
            ...(overseasAutoEvidence ?? []),
            ...(reviewedSameEvidence ?? []),
            ...(domesticListingEvidence ?? []),
            /** 🔴 E2E-03 UI FIX — 웹 검색 후보. 이 줄이 없어서 국내 후보가 사라졌다. */
            ...(webSearchEvidence ?? []),
          ]
        : saved,
      /**
       * 🔵 MI-CONSISTENCY-01 ① — 행별 **MI 국내 가격 집계 자격**(같은 live 우선 규칙).
       * 🔴 rows 를 바꾸지 않고 따로 싣는다 — 영역이 이 값으로 국내 가격대를 MI 와 «같은 집합» 으로 맞춘다.
       */
      domesticPriceEligibility:
        postDomesticPriceEligibility !== undefined
          ? postDomesticPriceEligibility
          : (data?.domesticPriceEligibility ?? null),
      /**
       * ══════════════════════════════════════════════════════════════════════════
       * 🔴🔴🔴 PRODUCTION-WORKSPACE-VISIBLE-RESULT — **페이지를 열면 두 가격 블록이
       *    «보이지 않았다».** 계산은 되고 있었다 — 화면이 **다른 이름** 을 읽었다.
       * ══════════════════════════════════════════════════════════════════════════
       *
       * ```
       * 응답 칸          GET(이 패널의 `data`)        POST(`/check`)        이 state 를 set 하는 곳
       * 국내 참고가격     **candidateDomesticPrice**   domesticReference     POST 두 곳 **뿐**
       * 해외 참고가격     **candidateOverseasPrice**   overseasReference     POST 두 곳 **뿐**
       * ```
       * 🔴 `setDomesticReference`/`setOverseasReference` 는 **① `autoCheckResult` effect**
       *    ② 「🔄 다시 분석」 핸들러 — **둘 다 POST** 다. ⟹ 재진입(GET)으로 화면을 열면
       *    두 state 가 `null` 이고 **블록이 렌더되지 않는다**(셀러가 「다시 분석」을 눌러야 했다).
       * 🟢 그런데 GET 응답은 그 값을 **이미 들고 있다** — 이 라우트가
       *    `restoreSavedCandidates: true` 로 저장 후보를 복원해 **같은 집계기** 로 계산한다.
       *
       * 🟢🟢 **바로 위 `rows` 와 «같은 규칙» 이다** — live(POST)가 있으면 live 가 이기고,
       *    없으면 저장분(GET)을 쓴다. 🔴 새 계산 **0** · 새 집계 **0** · 새 fetch **0** ·
       *    분모·자격·판정 **불변** — **이미 서버가 낸 칸을 읽는 것** 뿐이다.
       * 🔴 두 값을 **합치지 않는다**(둘을 섞지 않는다).
       *
       * ──────────────────────────────────────────────────────────────────────────
       * 🔴🔴🔴 PRODUCTION-UI-MISMATCH — **위 문장이 주장한 규칙과 구현이 달랐다.**
       * ──────────────────────────────────────────────────────────────────────────
       *
       * 1차 구현은 `POST ?? GET` 이었다. 그것은 `rows` 의 규칙이 **아니다**:
       *
       * ```
       * rows      anyEvidence ? live 전부 : 저장분 전부   ← **축** 단위(전부 아니면 전무)
       * 1차 구현   POST ?? GET                             ← **칸** 단위
       * ```
       *
       * 🔴 그래서 한 화면에서 **해외는 live · 국내는 저장분** 이 설 수 있었다 —
       *    live 축에 국내 자격 후보가 없어 `domesticReference` 가 `null` 이면 그 칸만
       *    조용히 저장분으로 떨어진다. 🔴🔴 **후보 카드는 live 인데 그 아래 국내 참고가격은
       *    저장분** 이라, 셀러가 보는 「판매처 N곳」과 카드가 **서로 다른 수집분** 이 된다.
       * 🟢 실측(CEO Production 화면 · snapshot `b6fe1871`) — 해외 블록은 live
       *    (`GBP 37 · SGD 49 · USD 40.6`)인데 저장분 집계는 `EUR 40 · GBP 33` 이다.
       *    두 숫자 **어느 쪽도 틀리지 않았고**, 틀린 것은 **한 화면에 둘을 같이 세운 것** 이다.
       * 🟢 그래서 `rows` 가 쓰는 **그 술어 하나**(`anyEvidence`)로 통일한다 —
       *    새 상태·새 규칙 **0**. live 축에서 집계가 없으면 블록은 **서지 않는다**(= 「이
       *    수집분에는 없다」는 사실 그대로). 🔴 그것을 저장분으로 **메우지 않는다**.
       */
      domesticReference: anyEvidence ? domesticReference : (data?.candidateDomesticPrice ?? null),
      overseasReference: anyEvidence ? overseasReference : (data?.candidateOverseasPrice ?? null),
      /** 🔵 A — 가격 축의 같은 채널로 내보낸다(요약 칸 아님 · 판정에 안 쓴다). */
      marketKrwComparison,
      /**
       * 🔴 CORE-2S §5-⑤ — **이미 받은 응답의 칸 하나를 같이 올려보낸다.**
       *    🔴 지어내지 않는다 — 응답에 없으면 `null`(= 「아직 없다」)이다.
       */
      costPriceKrw: data?.currentPrice?.costPriceKrw ?? null,
      costUnresolvedReason: data?.currentPrice?.costUnresolvedReason ?? null,
      costUnresolvedFacts: data?.currentPrice?.costUnresolvedFacts ?? null,
      costInput: data?.currentPrice?.costInput ?? null,
      /** 🔵 MI-CODE-03 C — 요약 국내 가격(`domesticCompetition`)과 같은 GET 응답의 근거 목록(가공 0). */
      domesticPriceEvidence: data?.domesticPriceEvidence ?? null,
      /**
       * 🔵 CORE-NEXT STEP 4 ① — **B 를 그대로 올려보낸다**(가공 0 · 계산 0).
       *    🔴 「A 가 없을 때 B 로 대신 채운다」를 하지 않는다 — 그것이 두 값을
       *       합치는 것이고 CPO 가 금지한 승격이다.
       */
      marketPriceKrw: data?.recommendation?.recommendedPrice ?? null,
      /** 🔵 MI-MARGIN-01 — 기본 예상 마진은 수수료 차감 후 값이다(없으면 기존 값 · 표시만). */
      marketPriceMarginPercent:
        data?.recommendation?.netMarginPercent ?? data?.recommendation?.estimatedMarginPercent ?? null,
      marketPriceMarginFeeDeducted: data?.recommendation?.netMarginPercent != null,
      /**
       * 🔵🔵🔵 CORE-E2E-CLOSE-05 — **기존 `recheckNow` 를 그대로 올려보낸다.**
       *
       * 🔴🔴 **`recheckNow` 를 직접 넣지 않는다.** 그것은 함수 «선언» 이라 매 렌더
       *    새 참조가 되고, deps 에 넣으면 memo 가 매 렌더 깨지고 → 위 effect 가
       *    `onMarketComparisonChange` 를 부르고 → 워크스페이스가 `setState` 하고
       *    → 다시 렌더 … **무한 루프** 가 된다.
       * 🟢 그래서 **이 파일이 이미 쓰는 ref 패턴**(`onMarketComparisonChangeRef`)을
       *    그대로 써서 **참조가 고정된** 래퍼를 올려보낸다(deps 에 넣지 않는다).
       * 🔴 `/check` 는 **그 함수 안의 기존 호출 하나** 다 — 새 구현·새 API 0.
       */
      onRecheck: stableRecheck,
      /** 🔴 진행 상태는 **값** 이라 deps 에 들어간다(두 번만 바뀐다 — 시작·종료). */
      rechecking,
      /**
       * 🔵🔵🔵 MI-INVESTIGATION-STATE-UX-2 ④ — **기존 술어를 그대로 쓴다**(새 계산 0).
       *
       * 🔴 `loadFailed`(:2664)가 쓰는 식과 **같다** — `!loading && !autoChecking &&
       *    data === null`. 거기서 한 글자도 바꾸지 않았고, 그 값을 **다시 쓰기만** 한다.
       * 🔴 순서가 중요하다 — 진행 중이면 **실패로 적지 않는다**(아직 모른다).
       */
      investigation:
        autoChecking || loading ? "INVESTIGATING" : data === null ? "FAILED" : "READY",
      /**
       * 🔵 REFERENCE-PRICE-PROFITABILITY-AXIS-1 — **그대로 올려보낸다**(가공 0).
       * 🔴 여기서 비율을 다시 계산하지 않는다 — owner 는 서버의
       *    `computeReferenceProfitability` 하나다(사본을 만들면 두 숫자가 갈린다).
       *
       * 🔴🔴 **RPP-POST-WIRING-1 에서 출처를 바꿨다 — `data`(GET)가 아니라 POST state 다.**
       *    GET 은 `geminiEvidence` 를 null 로 부르므로 그 칸이 **항상 null** 이었고,
       *    그래서 배선이 전부 살아 있는데도 화면에 **한 번도** 서지 못했다(CEO FAIL).
       *    🟢 지금은 바로 위 `domesticReference` 와 **같은 응답·같은 수명** 이다.
       */
      /* 🔵 S5-WIRE — 서버가 이미 낸 「판단 근거」 4항목을 결론 화면으로 올려보낸다.
         🔴 여기서 만들지 않는다(계산 0) · 없으면 null 이다(빈 근거를 짓지 않는다).
         🔴🔴 **`referenceProfitability` «앞» 에 둔다** — 기존 계약 둘이
            `"      referenceProfitability,\n    };"` 를 **글자 그대로** 단언한다
            (`reference-price-profitability-axis-1` C-5 ·
             `reference-profitability-production-wiring-1` W4-4b).
            뒤에 끼우면 그 둘이 깨진다 — 계약을 고치는 대신 내 줄을 옮겼다. */
      /* 🔵 4-G — 서버가 낸 「판매자 확인 필요」 후보를 결론 영역으로 올린다(계산 0). */
      sellerConfirmationRows: sellerConfirmationEvidence,
      confidenceBasis: data?.confidenceBasis ?? null,
      /* 🔵 S5-WIRE-2 — 서버가 이미 낸 CASE 별 결론/설명. 여기서 만들지 않는다. */
      sellingSummary: data?.sellingSummary ?? null,
      sellingGuidance: data?.sellingGuidance ?? null,
      /* 🔵 S5-WIRE-3 — 🔴 `status` 가 owner 인 그 객체에서 **reasons 만** 가져온다.
         결론은 이미 화면에 있으므로 **중복 출력하지 않는다**(CPO 명시). */
      sellerActionReasons: data?.sellerAction?.reasons ?? null,
      brandMarketProfile: data?.brandMarketProfile ?? null,
      /**
       * 🔵 MI-CONSISTENCY-02 ② — 권장 판매가격 기준 마진을 계산할 도착원가(서버 `cost.landedCostKrw` 그대로).
       * 🔴 화면이 원가를 다시 만들지 않는다 — 없으면 `null` 이고 마진 줄이 서지 않는다.
       */
      landedCostKrw: data?.cost?.landedCostKrw ?? null,
      /** 🔵 MI-MARGIN-01 — 서버 예상 수수료율 그대로. */
      expectedFeePercent: data?.cost?.feePercent ?? null,
      /**
       * 🔵 MI-CONSISTENCY-03 ③ — **재진입(GET)도 저장된 수익성 결과를 쓴다.**
       * 🔴 전에는 「GET 은 이 칸이 항상 null」이라는 전제로 POST state 만 실었다. 그러나
       *    GET 이 저장 후보로 같은 집계를 돌리면서(MI-SOURCING-MARKET-PRICE-INTEGRATION)
       *    값이 **실제로 온다**(실측 marginPercent 40.9) ⟹ 무시하면 위 결론과 반대 문구가 섰다.
       * 🟢 규칙 — POST 응답을 받았으면(state ≠ `undefined`) POST 값, 받지 않았으면(재진입) GET 값.
       *    🔴 두 값을 `??` 로 섞지 않는다 — POST 가 `null` 이라 했으면 GET 으로 덮지 않는다.
       */
      referenceProfitability:
        referenceProfitability !== undefined ? referenceProfitability : (data?.referenceProfitability ?? null),
    };
  }, [
    autoChecking,
    loading,
    stableRecheck,
    rechecking,
    geminiEvidence,
    urlCandidateEvidence,
    overseasAutoEvidence,
    reviewedSameEvidence,
    domesticListingEvidence,
    /** 🔴 E2E-03 — **deps 를 빠뜨리면 첫 응답 뒤 값이 갱신되지 않는다**(같은 함정의 네 번째 칸). */
    webSearchEvidence,
    /** 🔵 4-G — deps 에서 빠지면 첫 응답 뒤 확인 구역이 갱신되지 않는다(이 파일이 여러 번 밟은 함정). */
    sellerConfirmationEvidence,
    domesticReference,
    overseasReference,
    /** 🔴 deps 에 빠지면 첫 응답 뒤 비교값이 갱신되지 않는다(이 파일이 네 번 겪은 함정). */
    marketKrwComparison,
    /** 🔴 deps 에 빠지면 원가를 입력해도 결론이 **보류로 남는다**(CORE-2R-5 의 그 함정). */
    data?.currentPrice?.costPriceKrw,
    /** 🔵 CORE-NEXT STEP 4 — 같은 함정. 빠지면 B 가 **영원히 null 로 보인다**. */
    data?.recommendation?.recommendedPrice,
    data?.recommendation?.estimatedMarginPercent,
    /**
     * 🔵 CANDIDATE-UX-REFINE-04 B-3 — 🔴 **빠뜨리면 복원이 영원히 발화하지 않는다.**
     *    GET 응답은 첫 렌더보다 늦게 오므로 deps 에 없으면 memo 가 갱신되지 않고
     *    재진입 화면이 **전과 똑같이 빈 채로 남는다**(이 파일이 네 번 밟은 그 함정).
     */
    data?.savedCandidateRows,
    /**
     * 🔴 PRODUCTION-WORKSPACE-VISIBLE-RESULT — **deps 에 넣지 않으면 GET 응답이 와도
     *    memo 가 다시 돌지 않아 블록이 계속 비어 있다**(바로 위 `savedCandidateRows` 와 같은 이유).
     */
    data?.candidateDomesticPrice,
    data?.candidateOverseasPrice,
    /**
     * 🔵 RPP-POST-WIRING-1 — 🔴 **빠뜨리면 그 영역이 영원히 안 선다.**
     *    POST 응답은 첫 렌더보다 늦게 온다(이 파일이 **다섯 번** 밟은 그 함정).
     *    🔴 `data?.referenceProfitability` 가 **아니다** — GET 에서는 항상 null 이다.
     */
    referenceProfitability,
    /**
     * 🔵 MI-INVESTIGATION-STATE-UX-2 ④ — 🔴 **`data` 를 통째로 넣지 않는다.**
     *    그러면 memo 가 응답마다 깨져 위 effect 가 매번 보고한다. 🟢 쓰는 것은
     *    **「응답이 없다」는 불리언 하나** 이므로 그 조각만 넣는다(이 파일의 deps 규약 그대로).
     */
    /* 🔵 S5-WIRE — 🔴 **deps 에 빠뜨리면 GET/POST 응답이 와도 근거가 영원히 안 선다**
       (이 파일이 이미 다섯 번 밟은 그 함정 · 바로 위 주석들이 같은 말을 한다). */
    data?.confidenceBasis,
    /* 🔵 S5-WIRE-2 — 🔴 같은 함정. deps 에 없으면 응답이 와도 문장이 안 선다. */
    data?.sellingSummary,
    data?.sellingGuidance,
    /* 🔵 S5-WIRE-3 — 🔴 같은 함정(다섯 번 밟았다). deps 에 없으면 영원히 안 선다. */
    data?.sellerAction?.reasons,
    data?.brandMarketProfile,
    /** 🔵 MI-CONSISTENCY-01·02·03 — 🔴 deps 에 없으면 GET 응답이 와도 반영되지 않는다(같은 함정). */
    postDomesticPriceEligibility,
    data?.domesticPriceEligibility,
    data?.cost?.landedCostKrw,
    data?.cost?.feePercent,
    data?.recommendation?.netMarginPercent,
    data?.referenceProfitability,
    data === null,
  ]);
  const onMarketComparisonChangeRef = useRef(onMarketComparisonChange);
  onMarketComparisonChangeRef.current = onMarketComparisonChange;
  useEffect(() => {
    onMarketComparisonChangeRef.current?.(marketComparisonInput);
  }, [marketComparisonInput]);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **상품 판단 요약을 «같은 사이클» 로 올린다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 조립은 `buildJudgementSummaryInput`(이 파일 · 모듈 최상위) 하나가 한다 —
   *    여기서 칸을 고르거나 숫자를 만들지 않는다(사본 0).
   * 🔴🔴 **deps 를 바로 위 memo 와 «같은 축» 으로 맞춘다.** CPO 가 명시한 추가 잠금이
   *    이것이다 — 두 콜백이 각각 발화하는 것만으로는 부족하고, **같은 분석 사이클에서
   *    요약과 후보가 서로 다른 시점 값으로 섞이지 않아야** 한다. 출처 여섯 배열이
   *    두 memo 의 deps 에 **둘 다** 들어가므로, 한 출처가 도착하면 **둘이 함께** 갱신된다.
   * 🔴 그래서 출처를 늘릴 때 **deps 두 곳을 같이** 고친다(이 파일이 네 번 밟은 함정).
   * 🟢 `useMemo` → `useEffect` → ref 는 위 콜백과 **같은 패턴** 이다(새 패턴 0).
   */
  const judgementSummaryInput = useMemo(
    () =>
      buildJudgementSummaryInput({
        data: data ?? null,
        overseasMarketEvidence,
        urlCandidateEvidence,
        geminiEvidence,
        overseasAutoEvidence,
        reviewedSameEvidence,
        domesticListingEvidence,
        webSearchEvidence,
      }),
    [
      data,
      overseasMarketEvidence,
      urlCandidateEvidence,
      geminiEvidence,
      overseasAutoEvidence,
      reviewedSameEvidence,
      domesticListingEvidence,
      webSearchEvidence,
    ],
  );
  const onOverseasCostReviewChangeRef = useRef(onOverseasCostReviewChange);
  onOverseasCostReviewChangeRef.current = onOverseasCostReviewChange;
  const sourcingCostForScreen = postSourcingCost ?? data?.sourcingCost ?? null;
  useEffect(() => {
    onOverseasCostReviewChangeRef.current?.(sourcingCostForScreen);
  }, [sourcingCostForScreen]);

  const onJudgementSummaryChangeRef = useRef(onJudgementSummaryChange);
  onJudgementSummaryChangeRef.current = onJudgementSummaryChange;
  useEffect(() => {
    onJudgementSummaryChangeRef.current?.(judgementSummaryInput);
  }, [judgementSummaryInput]);

  /** 🔴 제외된 URL 을 **조용히 버리지 않는다** — 서버가 낸 이유를 그대로 한 줄로 적는다. */
  const [urlCandidateNotice, setUrlCandidateNotice] = useState<string | null>(null);
  /**
   * 🔵🔵 **취급 제외 브랜드 안내**(CEO 결정 2026-11-07 · CPO §3).
   *
   * 🔴 `urlCandidateNotice` 에 **합치지 않는다** — 그 칸은 「URL 후보 풀이 무엇을 버렸나」이고
   *    이것은 「**검색을 시작하지 않았다**」다. 합치면 다음 사람이 둘을 같은 말로 읽는다.
   * 🔴 그리고 「후보를 찾지 못했습니다」로 **적지 않는다** — 찾지 못한 것이 아니라 찾지 않았다.
   */
  const [brandExcludedNotice, setBrandExcludedNotice] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  /**
   * MI-LOADING-1(CPO 지시, 2026-09-06) — 분석 중에 화면이 비어 있어서(기존
   * `if (loading) return null`) "AI가 지금 무엇을 하고 있는지"가 전혀 보이지
   * 않았다. 진행 상태를 보여주되, 각 단계는 실제로 실행 중인 요청과 1:1로
   * 대응한다 — 실제로 하지 않는 작업을 완료로 표시하지 않는다(CPO 금지).
   * 세 요청은 원래대로 병렬 실행하고(네트워크 동작 변경 없음), 각자 끝나는
   * 시점에 그 항목만 체크된다. 가짜 순차 진행이나 가짜 퍼센트는 만들지 않는다.
   */
  const [stepDone, setStepDone] = useState({ analysis: false, competitors: false, alerts: false });
  /** 완료 직후 결과가 튀어나오지 않게 하는 짧은 전환 상태(추가 클릭 없음). */
  const [justCompleted, setJustCompleted] = useState(false);

  function runAnalysis(): void {
    setLoading(true);
    setStepDone({ analysis: false, competitors: false, alerts: false });
    void Promise.all([
      loadPriceHistory().finally(() => setStepDone((s) => ({ ...s, analysis: true }))),
      loadCandidates().finally(() => setStepDone((s) => ({ ...s, competitors: true }))),
      loadAlerts().finally(() => setStepDone((s) => ({ ...s, alerts: true }))),
    ]).finally(() => {
      setLoading(false);
      setJustCompleted(true);
    });
  }

  function loadPriceHistory(): Promise<void> {
    return fetch(withReadonlyVerify(`/api/price-history/${snapshotId}`, window.location.search))
      .then((res) => res.json())
      .then((json) => {
        setData(json.ok ? json : null);
      })
      .catch(() => {
        setData(null);
      });
  }

  function loadCandidates(): Promise<void> {
    return fetch(`/api/domestic-price-sources/links?snapshotId=${snapshotId}`)
      .then((res) => res.json())
      .then((json) => {
        setCandidates(json.ok ? sortDomesticCandidatesByTrust(json.candidates) : []);
      })
      .catch(() => {
        setCandidates([]);
      });
  }

  /** N-4.18-K STEP K-5/K-6 — price_alerts(마이그레이션 039 대기 중)가 아직
   * 없으면 API가 빈 배열을 돌려주므로 이 블록은 조용히 아무것도 보여주지
   * 않는다(에러 아님). */
  function loadAlerts(): Promise<void> {
    return fetch(`/api/price-history/${snapshotId}/alerts`)
      .then((res) => res.json())
      .then((json) => {
        setAlerts(json.ok ? json.alerts : []);
      })
      .catch(() => {
        setAlerts([]);
      });
  }

  useEffect(() => {
    runAnalysis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotId]);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-SELLER-VERDICT-REFRESH-01 — **판매자 판정 저장 «후» MI 를 다시 읽는다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 전에는 판정을 저장해도 화면이 판정 «전» MI 를 계속 보여줬다(새로고침해야 반영).
   * 🟢 부르는 것은 **재진입과 같은 GET 하나** 다 ⟹ 「자동 갱신 결과 == 재진입 결과」가 구조로 보장된다.
   *    🔴 `/check`(재분석·AI Search·가격 재확인) **0** · DB 쓰기 **0** · 다른 스냅샷 **0**.
   * 🔴🔴 성공하면 **이번 세션 POST 응답이 덮고 있던 칸을 비운다.** 그 값들은 판정 «전» 에
   *    계산된 것이고, 남겨 두면 국내 가격·자격은 옛 값인데 판매 판단은 새 값인 **섞인 화면**
   *    이 된다. 비운 뒤의 화면은 재진입(F5) 화면과 같다.
   * 🔴 실패하면 **아무것도 바꾸지 않는다**(`loadPriceHistory` 처럼 data 를 null 로 지우지 않는다)
   *    — 이전 결과를 유지하고 받는 쪽이 「반영 실패 · 다시 시도」를 말한다.
   * 🔴 연속 요청은 **마지막 요청만** 화면에 적용한다(늦게 온 옛 응답이 새 응답을 덮지 않게).
   */
  const reviewRefreshSeqRef = useRef(0);
  const onReviewRefreshSettledRef = useRef(onReviewRefreshSettled);
  onReviewRefreshSettledRef.current = onReviewRefreshSettled;
  useEffect(() => {
    if (!reviewRefreshRequest) return;
    const seq = ++reviewRefreshSeqRef.current;
    void (async () => {
      let ok = false;
      try {
        const res = await fetch(withReadonlyVerify(`/api/price-history/${snapshotId}`, window.location.search));
        const json = res.ok ? ((await res.json()) as PriceHistoryResponse & { ok?: boolean }) : null;
        if (seq !== reviewRefreshSeqRef.current) return;
        if (json?.ok) {
          setGeminiEvidence(null);
          setUrlCandidateEvidence(null);
          setOverseasAutoEvidence(null);
          setReviewedSameEvidence(null);
          setDomesticListingEvidence(null);
          setWebSearchEvidence(null);
          setWeakCandidateEvidence(null);
          setSellerConfirmationEvidence(null);
          setIdentityEvidence(null);
          setOverseasReference(null);
          setDomesticReference(null);
          setPostDomesticPriceEligibility(undefined);
          setPostSourcingCost(null);
          setMarketKrwComparison(null);
          setReferenceProfitability(undefined);
          setData(json);
          ok = true;
        }
      } catch {
        if (seq !== reviewRefreshSeqRef.current) return;
      }
      onReviewRefreshSettledRef.current?.(ok);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewRefreshRequest]);

  /** MI-LOADING-1 — "분석 완료"는 잠깐만 보여주고 자동으로 결과로 넘어간다.
   * 결과를 보려고 한 번 더 클릭하게 만들지 않는다(CPO 지시). */
  useEffect(() => {
    if (!justCompleted) return;
    const t = setTimeout(() => setJustCompleted(false), 800);
    return () => clearTimeout(t);
  }, [justCompleted]);

  /** P-18(CPO 지시, 2026-09-01) — autoChecking이 true→false로 전환된 시점(=page.tsx가
   * 쏜 자동 가격 확인이 방금 끝난 시점)에만 데이터를 다시 읽는다. wasAutoCheckingRef로
   * "실제로 진행 중이었다가 끝났는지"를 직접 비교한다 — 단순히 [autoChecking]
   * 의존성 배열만 쓰면 autoChecking이 처음부터 false/undefined인 일반적인 경우
   * (기존 스냅샷 재방문 등)에도 mount 시 이 effect가 한 번 더 불필요하게 실행된다. */
  const wasAutoCheckingRef = useRef(Boolean(autoChecking));
  useEffect(() => {
    const was = wasAutoCheckingRef.current;
    wasAutoCheckingRef.current = Boolean(autoChecking);
    if (shouldRefetchAfterAutoCheck(was, Boolean(autoChecking))) {
      runAnalysis();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoChecking]);

  async function acknowledgeAlert(id: string) {
    if (acknowledgingId) return;
    setAcknowledgingId(id);
    try {
      await fetch(`/api/price-history/${snapshotId}/alerts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertId: id }),
      });
      await loadAlerts();
    } finally {
      setAcknowledgingId(null);
    }
  }

  useEffect(() => {
    if (loading) return;
    onPriceLevelChange?.(priceLevelFromVerdict(data?.decision?.verdict ?? null));
    // P-32 — 판매 판정을 CommerceWorkspace로 올려보낸다(onPriceLevelChange와
    // 같은 패턴). 여기서 새 판정을 만들지 않고 서버가 이미 낸
    // sellerDecision.finalVerdict를 그대로 보고만 한다.
    onSellerVerdictChange?.(data?.sellerDecision?.finalVerdict ?? null);
    /**
     * 🔵 MI-REVIEW-MATCH-DISPLAY-1 — **배선 1개**(CPO 승인). 바로 윗줄과 **같은 패턴** 이다.
     * 🔴 새 판정을 만들지 않는다 — 서버가 이미 낸 `representativeVerdict.code` 를 **그대로** 보고한다.
     * 🔴 `MarketComparisonInput` 에 **합치지 않는다**(채널 분리 · CPO ⒜ 에서 확정).
     * 🔴 이 값은 **표시 분기에만** 쓰인다 — 판정·가격·집계에 들어가지 않는다.
     */
    onRepresentativeVerdictChange?.(data?.representativeVerdict?.code ?? null, needsInfoFactsFromResponse(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, data]);

  /**
   * UX 2.1 — ② 시장 판단의 진행 상태. 위 onSellerVerdictChange와 같은 패턴이지만
   * 판정 하나가 아니라 "지금 어디까지 왔는가"를 통째로 올려보낸다.
   *
   * ── 여기서 절대 하지 않는 것 ───────────────────────────────────────────
   * 다시 계산하지 않는다. 아래 값들은 전부 (a) 이미 끝난 요청인지(stepDone /
   * autoChecking)와 (b) 서버 응답에 그 값이 실제로 들어있는지 둘 중 하나다.
   * 특히 "데이터가 없다"와 "못 불러왔다"를 분리해서 올린다 — 위쪽 화면이 그
   * 둘을 같은 실패로 그리면 국내 비교상품 0건이 "시장 판단 실패"가 된다.
   */
  const marketSignal = useMemo<WorkflowMarketSignal>(() => {
    // 자동 가격 확인(page.tsx가 쏘는 /api/price-history/check)이 돌고 있는 동안은
    // 시장가 조회가 아직 끝나지 않은 것이다 — stepDone.analysis만 보면 안 된다.
    const priceProbeDone = !autoChecking && stepDone.analysis;
    // 아래 세 항목은 같은 응답(/api/price-history/:id) 하나에서 나온다.
    // 요청을 쪼개서 가짜 순차 진행을 만들지 않는다 — 같은 시점에 함께 끝난다.
    const analysisDone = priceProbeDone;
    /** 🔵 SELLER-UI-CONSISTENCY-01 ① — 화면이 그리는 국내 후보 행도 «국내 데이터» 다(owner `hasDomesticMarketData`). */
    const hasDomestic = hasDomesticMarketData({
      competitionTier: data?.domesticCompetition?.tier,
      linkCount: candidates.length,
      rows: marketComparisonInput.rows,
    });
    const hasDemandSignal = (data?.marketSignals?.signals ?? []).some((s) => s.level !== "unknown");
    const verdict = data?.sellerDecision?.finalVerdict ?? null;
    return {
      notStarted: false,
      priceProbeDone,
      domesticProbeDone: !autoChecking && stepDone.competitors,
      domesticDataFound: hasDomestic,
      demandProbeDone: analysisDone,
      demandDataFound: hasDemandSignal,
      profitabilityDone: analysisDone,
      profitabilityFound: data?.recommendation?.estimatedMarginPercent != null,
      verdictKnown: verdict != null,
      /**
       * ══════════════════════════════════════════════════════════════════════
       * 🔵🔵🔵 SELLER-UX-IMPLEMENTATION-1 ① — **다섯 번째 consumer 가 resolver 를 «우회» 했다**
       * ══════════════════════════════════════════════════════════════════════
       *
       * 🔴🔴 조사(`SELLER-UX-GAP-INVESTIGATION-1` §3)가 찾은 자리다. 이 값은
       *    `workflow.ts:494·506` 으로 가서 **단계 메시지**(「분석 완료 · {verdictLabel}」)가
       *    된다 — 즉 **셀러가 보는 다섯 번째 판정 표시** 다.
       * 🔴 그런데 `FINAL_VERDICT_COPY[verdict]` 를 **직접** 읽어서
       *    `resolveSellVerdictCopy` 의 분기를 **건너뛰었다** ⟹ 요약·Action Center 가
       *    「원가 정보 필요」라고 말해도 **이 줄만 「조건부 판매」** 로 남는다.
       *    🔴 CEO 가 「문구가 그대로다」라고 본 이유 중 하나가 이것이다.
       * 🟢 그래서 **공통 owner 하나** 로 돌린다(새 문구 0 · 새 판정 0).
       */
      verdictLabel:
        resolveSellVerdictCopy(verdict, data?.representativeVerdict?.code ?? null, needsInfoFactsFromResponse(data))?.title ?? null,
      // 요청이 전부 끝났는데 응답이 없는 경우에만 "못 불러왔다"이다.
      // 로딩 중의 null을 실패로 읽으면 화면이 매번 실패부터 보여준다.
      loadFailed: !loading && !autoChecking && data === null,
    };
  }, [autoChecking, loading, data, candidates, stepDone, marketComparisonInput.rows]);

  useEffect(() => {
    onMarketSignalChange?.(marketSignal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marketSignal]);

  /** N-4.07 Sprint(대표님 지시: "상품 화면 [가격 다시 확인] 버튼") —
   * /api/price-history/check(기존, UI 연결처 없었음)를 그대로 호출한다.
   * skipIfCheckedToday는 이 경로에서는 안 준다 — 사용자가 명시적으로 "지금
   * 확인"을 눌렀으므로 오늘 이미 확인했어도 다시 시도하는 게 맞다.
   *
   * N-4.11 STEP2(대표님 지시: "검색→매칭→저장을 판매자가 알 수 있게, 성공/
   * 실패/가격없음/매칭실패를 구분") — run-price-check.ts/run-domestic-
   * price-check.ts가 이미 계산해 돌려주는 status/savedCount/domesticShop을
   * 그대로 문장으로 옮긴다. 새 판정을 만들지 않는다 — 서버가 이미 낸 결론을
   * 화면에 정직하게 보여주기만 한다(가짜 진행률 애니메이션을 만들지 않는다
   * — 실제로는 서버가 한 번에 처리하는 요청이다). */
  /**
   * 🔵 CORE-E2E-CLOSE-05 — 결론 영역의 「🔄 다시 분석」이 **이 함수** 를 부른다.
   * 🔴 복제하지 않았다 — ref 에 꽂아 두고 위에서 위임한다(새 `/check` 구현 0).
   */
  recheckNowRef.current = () => {
    void recheckNow();
  };

  async function recheckNow() {
    if (rechecking) return; // 중복 클릭 방지 — 버튼도 disabled지만 방어적으로 한 번 더 막는다.
    setRechecking(true);
    setRecheckResult(null);
    try {
      /** 🔴 WU-024 — 비어 있으면 칸 자체를 **보내지 않는다**(서버에서 「안 돌았다」가 된다). */
      /**
       * 🔴🔴 WU-129(CPO 지시 2026-10-20) — **AI 조사 결과를 «그대로» 붙여넣을 수 있어야 한다.**
       *
       * 결함이었다: 예전 코드는 입력을 공백으로 쪼개 **모든 토큰** 을 보냈다. 그래서 AI 답변
       * 산문을 붙여넣으면 **단어마다 항목** 이 되어 `candidateUrls` 상한을 넘기고 **400** 이 났다.
       * ⟹ 셀러는 **URL 을 한 줄씩 직접 찾아 넣는 수밖에 없었다**(= CPO 가 지적한 그 UX).
       *
       * 🟢 그래서 **URL 모양만** 남긴다. 그 뒤는 **기존 경로 그대로** 다 —
       *    `collectUrlCandidatePool` 이 `extractCandidateUrlsFromAiAnswer` 로 다시 한 번
       *    입력 경계를 적용하고(순수 · HTTP 0), MI 가 국내/해외를 **같은 파이프라인** 으로 판정한다.
       * 🔴 AI 를 부르지 않는다 · 저장하지 않는다 · AI 의 판단은 쓰지 않는다(**URL 만** 쓴다).
       */
      /**
       * 🔴 **괄호·쉼표·따옴표에 싸인 링크를 잃지 않는다.** 계약 테스트가 그것을 잡았다 —
       *    AI 답변에는 `(https://…)` · `https://…,` 같은 모양이 흔하고, 토큰 전체를
       *    `^https?://…$` 로 검사하면 그 링크가 **조용히 사라진다**.
       */
      const suppliedUrls = candidateUrlsText
        .split(/\s+/)
        .map((s) => s.match(/https?:\/\/[^\s)\]}>,"']+/i)?.[0] ?? "")
        .filter(Boolean);
      const res = await fetch("/api/price-history/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          suppliedUrls.length > 0 ? { snapshotId, candidateUrls: suppliedUrls } : { snapshotId },
        ),
      });
      if (!res.ok) {
        setRecheckResult({ icon: "🔴", message: "가격 확인 요청이 실패했습니다(서버 오류)." });
      } else {
        const json = (await res.json()) as {
          status?: string;
          savedCount?: number;
          errors?: string[];
          domesticShop?: {
            pricesRecorded: number;
            linksCreatedOrUpdated: number;
            sourceErrors: string[];
            /**
             * 🔴🔴 WU-022 — 이 칸은 **이미 응답에 있었고 화면이 버리고 있었다**
             *    (check/route.ts:111 이 `domesticShop` 을 통째로 싣는다).
             *    저장되지 않는 transient 값이라 **state 에만** 담는다.
             * 🔴 `null` = Gemini 경로가 돌지 않았다(flag OFF 가 그 상태다) → 구역 미표시.
             */
            geminiEvidence?: GeminiTransientRow[] | null;
            /**
             * 🔴🔴 WU-024 — **URL 직접 공급 경로의 결과.** `geminiEvidence` 와 **다른
             *    칸** 이다 — 합치면 「웹 검색이 찾은 후보」라는 문장이 거짓이 된다.
             */
            urlCandidateEvidence?: GeminiTransientRow[] | null;
            /**
             * 🔴🔴 WU-130 — **해외 자동검색 결과.** 위 둘과 또 다른 칸이다 —
             *    셀러가 아무것도 붙여넣지 않아도 채워지는 유일한 배열이다.
             */
            overseasAutoEvidence?: GeminiTransientRow[] | null;
            /** 🔴 WU-132 ⑥ — 이전 판단(`human_verdict='SAME'`)을 재투입한 결과. */
            reviewedSameEvidence?: GeminiTransientRow[] | null;
            /** 🔴 CORE-2R-4 — 국내 목록 탐색이 찾아낸 후보(「🔄 다시 분석」 경로). */
            domesticListingEvidence?: GeminiTransientRow[] | null;
            /** 🔴 E2E-03 — **웹 검색 후보.** 이 경로에도 같은 칸이 필요하다. */
            webSearchEvidence?: GeminiTransientRow[] | null;
            /** 🔵 DIP-01 — ⑧ 게이트가 버린 후보(표시 전용 · MI 입력 아님). */
            weakCandidateEvidence?: GeminiTransientRow[] | null;
            sellerConfirmationEvidence?: SellerConfirmationRow[] | null;
            /* 🔴 이 경로의 `identityEvidence` 는 **최상위** 다 — 아래 json 타입에 따로 선언한다. */
            /**
             * 🔵 **취급 제외 브랜드라 검색을 시작하지 않았다**(CEO 결정 2026-11-07).
             * 🔴 「후보 0」이 아니다 — `notice` 문구의 owner 는 **서버** 다(사본 금지).
             */
            brandExcluded?: { brand: string; notice: string } | null;
            urlCandidateMetrics?: {
              suppliedUrls: number;
              acceptedUrls: number;
              miEligibleCandidates: number;
              dropped: { url: string; reason: string }[];
              notFetchedOverLimit: string[];
            } | null;
          };
          /** 🔴 WU-049 — 통화별 최저가만 담긴 참고 축(환산 0). 없으면 null. */
          overseasReference?: OverseasPriceSummary | null;
          /** 🔵 A §4 — POST 응답에도 같은 칸. */
          marketKrwComparison?: { domesticKrw: number; overseasKrw: number; overseasCurrency: string; overseasAmount: number; differenceKrw: number } | null;
          /** 🔴 WU-056 — 국내 축도 같은 모양이다(참고 축). 없으면 null. */
          domesticReference?: OverseasPriceSummary | null;
        };
        setRecheckResult(summarizeRecheckResult(json));
        /** 🔴 **덮어쓴다** — 이전 확인의 후보를 화면에 남기지 않는다(「이번 확인」이므로). */
        setGeminiEvidence(json.domesticShop?.geminiEvidence ?? null);
        setUrlCandidateEvidence(json.domesticShop?.urlCandidateEvidence ?? null);
        setOverseasAutoEvidence(json.domesticShop?.overseasAutoEvidence ?? null);
        setReviewedSameEvidence(json.domesticShop?.reviewedSameEvidence ?? null);
        /** 🔴 CORE-2R-5 UI FIX — 「🔄 다시 분석」 경로에도 같은 줄이 빠져 있었다. */
        setDomesticListingEvidence(json.domesticShop?.domesticListingEvidence ?? null);
        /** 🔴 E2E-03 UI FIX — 「🔄 다시 분석」 경로에도 같은 줄이 필요하다(둘 다 고친다). */
        setWebSearchEvidence(json.domesticShop?.webSearchEvidence ?? null);
        /** 🔵 DIP-01 UI — 「🔄 다시 분석」 경로에도 같은 줄이 필요하다(두 소비처). */
        setWeakCandidateEvidence(json.domesticShop?.weakCandidateEvidence ?? null);
        /** 🔵 4-G — 「🔄 다시 분석」 경로에도 같은 줄(두 소비처). */
        setSellerConfirmationEvidence(json.domesticShop?.sellerConfirmationEvidence ?? null);
        /** 🔵 IDENTITY-EVIDENCE-API-UI-1 — **「🔄 다시 분석」 경로에도 같은 줄** 이 필요하다. */
        setIdentityEvidence((json as { identityEvidence?: IdentityEvidencePayload | null }).identityEvidence ?? null);
        setUrlCandidateNotice(describeUrlCandidateMetrics(json.domesticShop?.urlCandidateMetrics ?? null));
        /** 🔵 서버가 「취급 제외라 시작하지 않았다」를 돌려주면 **그 문구를 그대로** 쓴다(사본 0). */
        setBrandExcludedNotice(json.domesticShop?.brandExcluded?.notice ?? null);
        setOverseasReference(json.overseasReference ?? null);
        /** 🔵 SPRINT 16 — 「🔄 다시 분석」 경로에도 같은 줄(두 소비처). */
        setPostSourcingCost((json as { sourcingCost?: SourcingCostResult | null }).sourcingCost ?? null);
        /** 🔵 A §4 — POST(🔄 다시 분석) 경로. */
        setMarketKrwComparison(json.marketKrwComparison ?? null);
        setDomesticReference(json.domesticReference ?? null);
        setPostDomesticPriceEligibility(
          (json as { domesticPriceEligibility?: DomesticPriceEligibility | null }).domesticPriceEligibility ?? null,
        );
        /**
         * 🔵 RPP-POST-WIRING-1 — 🔴 **「🔄 다시 분석」 경로에도 같은 줄이 필요하다.**
         *    여기를 빼먹으면 셀러가 다시 분석했을 때 **참고가격은 갱신되는데 수익성만
         *    옛 값으로 남는다** — 바로 위 `identityEvidence` 주석이 적어 둔 그 함정이다.
         * 🟢 바로 아래 `loadPriceHistory()`(GET)가 이 값을 **덮지 않는다** —
         *    그 경로는 이 state 를 건드리지 않는다(소유권 분리 · CPO 지시 ③).
         */
        setReferenceProfitability(
          (json as { referenceProfitability?: ReferenceProfitabilityResult | null })
            .referenceProfitability ?? null,
        );
      }
      await Promise.all([loadPriceHistory(), loadAlerts()]);
    } catch {
      setRecheckResult({ icon: "🔴", message: "가격 확인 요청이 실패했습니다(네트워크 오류)." });
    } finally {
      setRechecking(false);
    }
  }

  /** N-4.18-F STEP4(대표님 지시: "85~94% [동일상품으로 확인] 클릭 시 REVIEW_REQUIRED
   * → VERIFIED로 승격. 기존 승인/검증 상태 구조를 재사용") — updateDomesticProductLink
   * 를 그대로 호출하는 PATCH 라우트를 부르기만 한다. 새 상태값을 만들지 않는다. */
  async function confirmSameProduct(id: string) {
    if (confirmingId) return;
    setConfirmingId(id);
    try {
      await fetch(`/api/domestic-price-sources/links/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verified: true }),
      });
      await Promise.all([loadCandidates(), loadPriceHistory()]);
    } finally {
      setConfirmingId(null);
    }
  }

  // P-18(CPO 지시, 2026-09-01) — 자동 가격 확인이 진행 중인 동안은 패널 자체가
  // 사라지는(return null) 대신 "확인 중" 상태를 보여준다. P-14 timeout 정책 —
  // 이 자동 확인은 page.tsx의 fetch("/api/price-history/check")가 언젠가는
  // 반드시 resolve/reject되므로(무한 대기 아님) 별도 타임아웃을 새로 만들지
  // 않는다(기존 정책 그대로 상속, 크롤러 timeout 로직 자체는 이번에 건드리지
  // 않는다).
  // UX 2.1 — 분석이 도는 동안 이 자리는 "어디까지 왔는지"를 말하지 않는다.
  // 그건 상단 작업 Flow의 ② 시장 판단이 이미 하위 단계로 보여주고 있고
  // (onMarketSignalChange로 올려보낸 그 값이다), 같은 말을 두 번 하는 순간
  // 셀러는 두 진행 표시가 다른 작업인 줄 알고 다시 읽는다. 여기는 곧 들어올
  // 결과의 자리만 잡아둔다 — 화면이 갑자기 튀어나오지 않게 하려던 MI-UI-1의
  // 목적은 그대로 지켜진다.
  //
  // UX 2.2 — 아래 세 갈래(진행 중 / 못 불러옴 / 결과)는 표현 무게마다 모양이
  // 다르다. 판정은 하나도 달라지지 않는다 — 같은 사실을 한 줄로 줄일 뿐이다.
  // HIDDEN은 훅이 전부 돈 뒤에 화면만 비운다(위 presentation 주석 참고).
  if (presentation === "HIDDEN") return null;

  if (autoChecking || loading || justCompleted) {
    if (presentation === "SUMMARY") {
      return (
        <MiSummaryShell>
          <span className="text-sm font-semibold text-text-secondary">⏳ 시장 분석 중</span>
          <span className="text-[11px] text-text-tertiary">
            {KR_TARGET_MARKET.flag} {KR_TARGET_MARKET.label} 시장 기준으로 판단하고 있습니다
          </span>
        </MiSummaryShell>
      );
    }
    // MarketIntelligenceSkeleton이 CollapsibleSection까지 포함한다 — 여기서 또
    // 감싸면 "Market Intelligence" 헤더가 두 겹으로 겹친다.
    return (
      <MarketIntelligenceSkeleton
        message={
          justCompleted && !autoChecking && !loading
            ? "분석이 끝났습니다. 결과를 정리하고 있습니다."
            : "한국 시장 기준으로 이 상품을 판단하고 있습니다 — 실제 시장 가격을 조회하므로 10~20초 정도 걸릴 수 있습니다."
        }
      />
    );
  }
  // MI-LOADING-1 — 기존에는 결과가 없으면 패널이 통째로 사라져서 "분석이 실패한
  // 건지 아직 안 한 건지" 알 수 없었다. 실패는 실패라고 말한다 — 없는 숫자를
  // 만들지 않는다는 UX-3 원칙과 같은 이유다.
  if (!data) {
    if (presentation === "SUMMARY") {
      return (
        <MiSummaryShell>
          <span className="text-sm font-semibold text-text-secondary">⚠ 시장 분석을 불러오지 못했습니다</span>
          <span className="text-[11px] text-text-tertiary">잠시 후 다시 시도해주세요 — 등록은 계속할 수 있습니다</span>
        </MiSummaryShell>
      );
    }
    return (
      <CollapsibleSection title="Market Intelligence" defaultOpen>
        {/* MI-UX-FINAL-REVIEW(CEO 지시, 2026-09-12) — 기술적 실패는 카드가 아니라
            한 줄이다. 테두리 두른 상자는 "판정이 나빴다"처럼 읽히는데, 이건
            판정이 아니라 우리 쪽 조회가 아직 안 된 상태다. */}
        <p className="text-xs text-text-tertiary">
          ⓘ 시장 분석 데이터를 불러오지 못했습니다 — 잠시 후 다시 시도해주세요.
        </p>
      </CollapsibleSection>
    );
  }

  return (
    <MiPanelView
      data={data}
      candidates={candidates}
      snapshotOriginPrice={snapshotOriginPrice}
      presentation={presentation}
      priceCalculationDetail={priceCalculationDetail}
      profitability={profitability}
      overseasMarketEvidence={overseasMarketEvidence}
      onOpenDomesticEvidence={onOpenDomesticEvidence}
      onOpenOverseasEvidence={onOpenOverseasEvidence}
      openPriceDetailRequest={openPriceDetailRequest}
      onCloseDetail={onCloseDetail}
      onOpenDetail={onOpenDetail}
      onRequestPriceReview={onRequestPriceReview}
      rechecking={rechecking}
      recheckResult={recheckResult}
      brandExcludedNotice={brandExcludedNotice}
      geminiEvidence={geminiEvidence}
      candidateUrlsText={candidateUrlsText}
      onCandidateUrlsChange={setCandidateUrlsText}
      urlCandidateEvidence={urlCandidateEvidence}
      overseasAutoEvidence={overseasAutoEvidence}
      /** 🔴 WU-132 ⑥ — 재투입 결과. 위 셋과 **다른 구역** 에 선다(출처 보존). */
      reviewedSameEvidence={reviewedSameEvidence}
      /** 🔴🔴 E2E-04 — 이 둘이 안 내려가서 국내 후보가 화면에 서지 못했다. */
      domesticListingEvidence={domesticListingEvidence}
      webSearchEvidence={webSearchEvidence}
      /** 🔵 DIP-01 — 표시 전용 배열. 🔴 `miJudgement`·요약·가격 축에는 넘기지 않는다. */
      weakCandidateEvidence={weakCandidateEvidence}
      /** 🔵 IDENTITY-EVIDENCE-API-UI-1 — 표시 전용. 🔴 `miJudgement`·요약·가격 축에 넘기지 않는다. */
      identityEvidence={identityEvidence}
      /** 🔴 WU-132 ④ — 검토 구역의 원본 ↔ 후보 육안 비교용. 판정에 들어가지 않는다. */
      originImageUrl={originImageUrl}
      originTitle={originTitle}
      /** 🔴 WU-131 — 이력 읽기/판단 저장의 좌표. 바깥 패널만 이 값을 안다. */
      reviewSnapshotId={snapshotId}
      urlCandidateNotice={urlCandidateNotice}
      overseasReference={overseasReference}
      domesticReference={domesticReference}
      /**
       * 🔴🔴 MI-SELLER-MARKET-COMPARISON-A — **여기에 비교값을 넘기지 않는다.**
       *    이 JSX 는 `<MiPanelView>` 이고 **운영에서 한 번도 마운트되지 않는다**
       *    (`presentation === "HIDDEN"` 이 그 앞에서 `return null` · 이 파일 :2016).
       *    ⟹ 여기 붙이면 **테스트는 초록인데 화면은 그대로** 가 된다(죽은 렌더).
       * 🟢 비교값은 **두 번째 콜백**(:2287 계열)으로 Workspace 에 올린다.
       */
      onRecheck={() => void recheckNow()}
      confirmingId={confirmingId}
      onConfirmSameProduct={(id) => void confirmSameProduct(id)}
    />
  );
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 WU-029 — 일시 후보 두 구역 + 제외 요약. **본문에는 «한 줄» 로 선다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 왜 묶었나 — 이 셋을 본문에 그대로 펼쳤더니 **본문 줄 수 상한(≤155)에 걸렸다**
 * (실측 161). 🟢 그 상한은 장식이 아니라 계약이다: 「새 기능이 본문에 줄을 세우려
 * 하면 여기서 먼저 걸리고, 그때 고를 수 있는 길이 **툴팁이냐 상세냐**로 좁혀진다」
 * (mi-polish 주석). 🔴 그런데 이번에는 **상세(접힘)로 내리는 것이 바로 CPO 가
 * 고치라고 한 결함** 이었다(§6 — 결과를 보려고 되물음을 펼치게 하지 말 것).
 *
 * 🟢 그래서 **상한을 올리지 않고** 비용을 제대로 치른다 — 이름 있는 블록으로 빼면
 *    본문은 한 줄이고, 화면은 접힘 밖에 선다. 둘 다 지켜진다.
 * 🔴 후보도 안내문도 없으면 **아무것도 렌더하지 않는다** — 기본 화면 불변.
 */
/**
 * 🔴🔴 WU-130 ③ — 「AI 조사 결과 붙여넣기」 입력칸의 **노출 스위치**.
 *
 * 🟢 기본 **숨김** 이다(환경변수가 없으면 `false`) — 셀러가 보는 제품 경로에서 사라진다.
 * 🔴 **기능을 지운 것이 아니다** — 파서·풀·API 경계·상태·배선은 그대로 살아 있고,
 *    `NEXT_PUBLIC_MI_SUPPLIED_URL_INPUT=true` 로 빌드하면 **그대로 돌아온다**(검증용).
 * 🔴 판정·가격·집계와 **무관** 하다 — 이 술어는 렌더 여부 하나만 정한다.
 * 🟢 **상수가 아니라 함수** 다 — 그래야 검증 하니스가 「켜면 배선이 그대로 산다」를
 *    실제 마운트로 증명할 수 있다(상수면 모듈 로드 시점에 굳어 그 증명이 불가능하다).
 */
export function isSuppliedUrlInputVisible(): boolean {
  return process.env.NEXT_PUBLIC_MI_SUPPLIED_URL_INPUT === "true";
}

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 SELLER-COMPARISON-UI-1 ① — **근거 대조는 «셀러 화면» 에서 내린다**(CPO 확정 2026-11-08)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO: 「동일상품 근거 확인 → **셀러 화면에서 제거하고 내부 검토 기능으로 유지**」.
 *    셀러에게 필요한 것은 **사진 · 가격 · URL** 이고 축별 근거는 **내부 판단 영역** 이다.
 *
 * 🔴🔴 **기능을 지운 것이 아니다** — `IdentityEvidencePanel` · 요약기 ·
 *    `/check` 의 `identityEvidence` 응답 · 배선 **전부 살아 있다**.
 *    `NEXT_PUBLIC_MI_IDENTITY_EVIDENCE_UI=true` 로 빌드하면 **그대로 돌아온다**(내부 검토용).
 * 🟢 **상수가 아니라 함수** 다 — `isSuppliedUrlInputVisible` 과 **같은 이유** 로,
 *    하니스가 「켜면 배선이 그대로 산다」를 **실제 마운트로** 증명할 수 있어야 한다.
 * 🔴 판정·가격·집계와 **무관** 하다 — 이 술어는 **렌더 여부 하나만** 정한다.
 */
export function isIdentityEvidenceVisibleToSeller(): boolean {
  return process.env.NEXT_PUBLIC_MI_IDENTITY_EVIDENCE_UI === "true";
}

/**
 * 🔴🔴🔴 WU-132 ③ — **WU-130 ④ 의 `unified-price-comparison` 은 «제거» 됐다.**
 *
 * 왜 — 그 영역이 MI 패널 **안** 에 있고 「📊 시장 가격 비교」가 **밖** 에 따로 있어서
 * **가격 비교 영역이 둘** 이었다(WU-128 이 지목한 중복의 남은 절반). CPO 확정:
 * 「가격비교 영역을 둘 두지 않는다」.
 *
 * 🟢 **지운 것이 아니라 옮겼다** — 안쪽 두 블록(🇰🇷 국내 참고가격 · 🧾 해외 동일상품
 *    참고가격)은 `MarketPriceComparison` 으로 그대로 이동했고, 같은
 *    `OverseasReferencePrice` 에 같은 `OverseasPriceSummary` 를 넘긴다.
 * 🔴 **집계·판정·알림은 한 글자도 바뀌지 않았다** — `domesticTransientRecords` ·
 *    `candidateDomesticPrice` · `computeMarketAlert` 는 그대로다(WU-129 가 경고한
 *    자리 — 「표시 구역만 제거하고 집계 입력은 그대로 둔다」).
 * 🔴 그래서 `overseasReference`/`domesticReference` **state 와 응답 칸은 남아 있다** —
 *    이 패널이 그 값을 **위로 올려보내고**(`onMarketComparisonChange`) 그 영역이 그린다.
 */

/**
 * 🟢 WU-141-R2 — **테스트가 마운트할 수 있게 export 한다.** 이 패널 전체를 띄우면
 *    fetch·타이머·훅이 전부 돌아 「접힘이 닫혀 있다」를 재려는 측정이 흐려진다
 *    (`MiPanelView`·`MarketComparisonView` 를 export 한 그 이유와 같다).
 * 🔴 호출부는 그대로 하나다 — 새 소비자를 만들지 않았다.
 */
export function TransientCandidateSections({
  web,
  supplied,
  overseasAuto,
  reviewedSame,
  /**
   * 🔴🔴🔴 DISCOVERY E2E-04 — **다섯째·여섯째 출처.** 이 둘이 빠져 있어서
   *    AI Search 가 찾은 국내 후보(11st · danawa)가 **후보 카드에 한 번도 서지
   *    못했다.** 🔴 E2E-03 은 `marketComparisonInput.rows`(= 📊 시장 판단 쪽)만
   *    고쳤고 **이 렌더 경로를 빠뜨렸다** — 패널의 evidence 소비처는 **둘** 이다.
   */
  domesticListing,
  webSearch,
  /** 🔵 DIP-01 — ⑧ 게이트가 버린 후보. 🔴 표시 전용(가격/판정 영역에 안 들어간다). */
  weak,
  notice,
  overseasReference,
  domesticReference,
  domesticReview,
  onDomesticReview,
  reviewSaveState,
  reviewHistory,
  originImageUrl,
  originTitle,
}: {
  web?: GeminiTransientRow[] | null;
  supplied?: GeminiTransientRow[] | null;
  /** 🔴 WU-130 — 해외 자동검색 후보. 위 둘과 **다른 구역** 이다(출처 보존). */
  overseasAuto?: GeminiTransientRow[] | null;
  /** 🔴 WU-132 ⑥ — 이전에 「동일상품」으로 판단한 URL 을 다시 확인한 결과. */
  reviewedSame?: GeminiTransientRow[] | null;
  /** 🔵 DIP-01 — 증거 부족으로 판정 전에 버려지던 후보(표시 전용). */
  weak?: GeminiTransientRow[] | null;
  /** 🔴 CORE-2R-4 — 국내 등록부 목록을 타고 상세로 들어간 후보. */
  domesticListing?: GeminiTransientRow[] | null;
  /** 🔴 SP-07 — 외부 검색엔진(AI Search)이 찾아온 후보. */
  webSearch?: GeminiTransientRow[] | null;
  notice?: string | null;
  /**
   * 🔴🔴 WU-132 ③ — 이 둘은 이제 **그리지 않는다**(「📊 동일상품 가격 비교」 영역이
   *    그린다). 🟢 그래도 받는 이유는 **「조회가 돌았는가」의 근거** 이기 때문이다 —
   *    후보가 0 이어도 조회가 돌았으면 🇰🇷 검토 구역이 서야 한다(WU-130 ② 계약).
   */
  overseasReference?: OverseasPriceSummary | null;
  domesticReference?: OverseasPriceSummary | null;
  /** 🔴 WU-081 — 사람 검토 상태. 시스템 verdict 와 **별개 칸** 이다. */
  domesticReview?: Record<string, HumanReview>;
  onDomesticReview?: (url: string, verdict: HumanReview) => void;
  /** 🔴 WU-131 §8 — 「저장됨/저장 실패」를 행이 직접 말한다. */
  reviewSaveState?: Record<string, ReviewSaveState>;
  /** 🔴 WU-131 §3-B — 📚 이전에 확인한 후보. `null` = 아직 안 읽었다. */
  reviewHistory?: ReviewHistoryRow[] | null;
  /**
   * 🔴🔴 WU-132 ④ — **원상품 이미지/제목.** 검토 구역의 행이 「원본 ↔ 후보」 사진을
   *    나란히 그리는 데 쓴다. 🔴 없으면 비교 칸을 **만들지 않는다**(빈 틀 금지).
   */
  originImageUrl?: string | null;
  originTitle?: string | null;
}): React.ReactNode {
  /**
   * 🔴🔴 WU-081 — **국내 후보를 «옮긴다». 복제하지 않는다.**
   *
   * 같은 행을 두 구역에 그리면 셀러가 후보가 두 배로 있는 것으로 읽는다. 그래서
   * `market === "KR"` 인 행만 국내 구역으로 **이동** 시키고 기존 두 구역은 나머지를
   * 그린다 — **총 행 수는 바뀌지 않는다**(계약으로 잠갔다).
   * 🟢 출처는 잃지 않는다 — 행 안의 `gt-source` 뱃지가 계속 말한다.
   * 🔴 `market` 은 운영 `classifyCandidateMarket` 산출이다. 여기서 추측하지 않는다.
   */
  const isKr = (r: GeminiTransientRow) => r.market === "KR";
  /**
   * 🔴🔴🔴 E2E-04 — **여기가 「국내 후보가 화면에서 사라진」 그 자리다.**
   *    이 합집합이 **넷** 이어서 `domesticListing`·`webSearch` 의 KR 행이
   *    🇰🇷 구역에 들어가지 못했다. 🔴 생산자를 늘릴 때 **이 줄을 같이** 고친다.
   */
  const krRows = [
    ...(web ?? []),
    ...(supplied ?? []),
    ...(overseasAuto ?? []),
    ...(reviewedSame ?? []),
    ...(domesticListing ?? []),
    ...(webSearch ?? []),
  ].filter(isKr);
  const webRest = (web ?? []).filter((r) => !isKr(r));
  const suppliedRest = (supplied ?? []).filter((r) => !isKr(r));
  /** 🔴 WU-132 — 재투입 후보도 **같은 규칙** 으로 가른다(국내는 🇰🇷 구역으로 이동). */
  const reviewedSameRest = (reviewedSame ?? []).filter((r) => !isKr(r));
  /** 🔴 WU-130 — 자동검색 후보도 **같은 규칙** 으로 가른다. 해외 등록부의 샵이라도
   *  `classifyCandidateMarket` 이 KR 로 판정하면 국내 구역으로 **옮긴다**(복제 아님) —
   *  시장은 여기서 추측하지 않고 운영 판정을 그대로 따른다. */
  const overseasAutoRest = (overseasAuto ?? []).filter((r) => !isKr(r));
  /** 🔴 E2E-04 — 같은 규칙. KR 이 아닌 행은 **자기 출처 구역** 에 선다(행이 사라지지 않는다). */
  const domesticListingRest = (domesticListing ?? []).filter((r) => !isKr(r));
  const webSearchRest = (webSearch ?? []).filter((r) => !isKr(r));
  /**
   * 🔴🔴 WU-130 ② — **국내 구역은 «조회가 돌았으면» 항상 선다.**
   *
   * 전에는 `krRows.length > 0 || !!domesticReference` 였다. 그래서 국내 후보가 0 이면
   * 🇰🇷 구역이 **아예 렌더되지 않았고**, 셀러는 「국내는 조회조차 안 했나?」로 읽었다 —
   * 🔴 그것이 CEO 가 본 「국내 한 줄」 문제의 **화면 쪽 절반** 이다.
   *
   * 🟢 실측 근거(WU-130 ② · 두 상품): 국내 등록부 **자격 18곳 중 6곳이 응답** 하고
   *    후보 **20건** 이 실제로 왔다. 🔴 그런데 그 후보가 **전부 다른 상품** 이라
   *    ⑧ 게이트가 샵 전체를 DROPPED 했다(**올바른 차단**) ⟹ 화면에 0.
   *    ⟹ 「조회했다」와 「후보가 없다」는 **다른 사실** 이고 화면이 둘을 말해야 한다.
   * 🔴 「국내에 동일상품이 없다」로는 **적지 않는다**(WU-091 어휘 계약).
   */
  const checkRan =
    web != null ||
    supplied != null ||
    overseasAuto != null ||
    reviewedSame != null ||
    /** 🔴 E2E-04 — 다섯째·여섯째 출처도 「조회가 돌았다」의 근거다. */
    domesticListing != null ||
    webSearch != null ||
    /**
     * 🔵🔵🔵 DIP-01 — **이 줄이 없으면 이 WU 가 고치려던 그 모양이 그대로 남는다.**
     *
     * 🔴 후보가 **전부** ⑧ 게이트에서 버려진 상품에서는 위 여섯이 모두 `[]`/`null` 이고
     *    `weak` 만 찬다. 그때 이 가드가 **구역 전체를 null 로 돌려** 버린 후보도 같이
     *    사라졌다 — 즉 「살렸는데 화면엔 없다」가 된다.
     * 🟢 계약 D-1 이 그것을 **배포 전에** 잡았다(마운트 DOM 축을 둔 이유).
     * 🟢 「조회가 돌았다」는 사실로는 맞다 — 버려진 후보가 있다는 것 자체가 그 증거다
     *    (WU-130 ② 「조회했다」와 「후보 없음」은 다른 문장).
     */
    weak != null ||
    !!domesticReference ||
    !!overseasReference;
  const showDomesticReview = checkRan;

  /**
   * 🔴🔴 WU-130 ② — **「조회가 돌았다」가 렌더 조건이다.** 전에는 「후보가 있다」였고,
   *    그래서 국내·해외가 **둘 다 0** 이면 영역이 통째로 사라졌다 — 셀러에게는
   *    「조회조차 안 했다」로 보인다. 🟢 실측에서 국내 후보는 두 상품 모두 0 이었으므로
   *    그것이 바로 CEO 가 본 화면이다. 🔴 「후보 없음」과 「조회 안 함」은 다른 사실이다.
   */
  if (!checkRan && !notice) return null;
  return (
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔴🔴🔴 WU-141-R2 STEP 2 — **탐색 과정을 «하나의» 접힘 뒤로 보낸다**
     * ══════════════════════════════════════════════════════════════════════════
     *
     * 🔴 CPO 판정(2026-10-21): 「지금 화면은 셀러용 상품등록 화면이 아니라 **MI 조사
     *    로그 화면**」 · 「**탐색 과정이 결론보다 앞에 나와 있다**」.
     *
     * 🔴🔴 **WU-136 의 「구역별 접힘」으로는 부족했다 — 실측으로 확인한 이유 둘**:
     * ```
     * ⒜ 구역 여섯 중 **둘이 접혀 있지 않았다** —
     *    🔎 웹 후보(인라인) · 📚 이전에 확인한 후보(`ReviewHistorySection`).
     * ⒝ 🔴🔴 그리고 WU-141-R1 STEP 4 가 `recordSeenCandidates` 를 **되살렸다**
     *    (그 전엔 42P10 으로 한 행도 안 들어갔다) ⟹ 이제 📚 가 **본 후보 전부로
     *    채워진다** ⟹ 고치지 않으면 CEO 가 본 「조사 로그」가 **더 심해진다**.
     * ```
     * 🟢 그래서 **구역 전체를 `▸ 판단 근거 보기` 하나로 감싼다**.
     *
     * 🔴 **삭제가 아니다**(CPO STEP 2 명시) — DOM·데이터·API·저장 기능 **전부 그대로** 다.
     *    React 는 `details` 가 닫혀 있어도 자식을 렌더하므로 기존 DOM 계약이 유지된다.
     * 🔴 **`open` 을 붙이지 않는다** — 붙이면 다시 1차 화면이 되고, 그것이 2026-09-19
     *    사고(「유력 후보 5건」)의 기전이다(WU-091 ①·WU-136 §E 와 같은 계약).
     * 🔴 각 구역의 **머리 문구와 출처 축은 그대로** 둔다 — 「추가 검토 후보」 하나로
     *    합치면 출처가 사라진다(WU-130 이 계약으로 잠근 축).
     */
    <details data-testid="judgement-basis" className="mt-3">
      <summary className="cursor-pointer text-[11px] text-text-tertiary">
        ▸ {JUDGEMENT_BASIS_LABEL}
      </summary>
      {/**
       * 🔴🔴 WU-049 — **해외 참고가격.** MI 가 이미 계산한 값을 그린다.
       *    🟢 환산 0 · 통화별로만 · 「참고용 · 판매판정 미반영」을 구역이 직접 말한다.
       *    🔴 국내 최저가/판매판정/등록 payload 에 영향 0 — 표시만 한다.
       */}
      {/**
       * 🔴🔴 WU-056 — **국내 축을 해외 축 «앞» 에 둔다.**
       *    셀러의 질문 순서가 「국내에 얼마에 파는가」 → 「원산지는 얼마인가」 이기
       *    때문이다. 🟢 같은 컴포넌트를 문구만 바꿔 쓴다(새 컴포넌트 0).
       * 🔴 이 구역은 **권위 집계가 아니다** — `domesticCompetition`(국내 최저가)과
       *    별 칸이고, 문구가 그 수명을 직접 말한다(새로고침하면 사라진다).
       */}
      {/**
       * 🔴🔴🔴 WU-132 ③ — **여기 있던 `unified-price-comparison` 영역이 사라졌다.**
       *    가격 비교 영역을 **둘 두지 않기** 위해서다(CPO 확정). 그 두 블록은
       *    「📊 동일상품 가격 비교」(`MarketPriceComparison`)로 **옮겨 갔고**, 이 패널은
       *    그 값을 `onMarketComparisonChange` 로 **위로 올려보낸다**.
       * 🔴 집계·판정·알림 경로는 **한 글자도 바뀌지 않았다**(WU-129 의 경고 그대로).
       */}
      {/**
       * 🔴🔴 WU-081 — **국내 후보 «검토» 구역.** 위 두 참고가격 구역은 **금액 집계** 이고
       *    이 구역은 **후보 행 + 사람 검토** 다. 🟢 컴포넌트는 기존 것을 그대로 쓴다.
       * 🔴 검토 버튼은 **이 구역에만** 달린다 — 아래 두 구역은 `onReview` 가 없어
       *    버튼이 렌더되지 않는다(기존 화면 불변).
       */}
      {showDomesticReview && (
        <>
          {krRows.length > 0 ? (
            <GeminiTransientCandidates
              evidence={krRows}
              heading={DOMESTIC_REVIEW_HEADING}
              testId="domestic-review-transient"
              /**
               * 🔴 WU-136 §D — **기본 접힘.** 셀러의 1순위(「팔아도 되는가」)는 위
               *    「📊 시장 판매 판단」이 답하고, 이 구역은 그 **근거이자 GT 입력** 이다.
               * 🟢 행·버튼·저장 경로는 **한 글자도 바뀌지 않았다**(접기만 했다).
               */
              collapsed
              review={domesticReview}
              onReview={onDomesticReview}
              saveState={reviewSaveState}
              /** 🔴 WU-132 ④ — 원본 ↔ 후보 사진을 나란히. 없으면 칸을 만들지 않는다. */
              originImageUrl={originImageUrl}
              originTitle={originTitle}
            />
          ) : (
            <section data-testid="domestic-review-empty" className="mt-3 rounded-md border border-border bg-surface/40 p-2">
              <p className="text-[11px] font-medium text-text-secondary">{DOMESTIC_REVIEW_HEADING}</p>
              {/* 🔴 「국내 동일상품이 없다」로 적지 않는다 — 후보 부재와 상품 부재는 다르다. */}
              <p className="mt-0.5 text-[11px] text-text-tertiary">{DOMESTIC_REVIEW_EMPTY}</p>
            </section>
          )}
        </>
      )}
      {/**
       * 🔴🔴 WU-130 — **해외 자동검색 후보.** 셀러가 아무것도 붙여넣지 않아도 서는
       *    유일한 구역이라 **아래 두 구역보다 먼저** 둔다 — 그것이 「아무것도 안 하면
       *    후보가 없다」는 인상을 깨는 자리다.
       * 🟢 표시 규칙(통화 그대로 · UNKNOWN 시장 뱃지 없음 · 승격 버튼 없음 · 기본 접힘
       *    아님 등)은 기존 두 구역과 **한 글자도 다르지 않다** — 같은 컴포넌트다.
       * 🔴 `onReview` 를 주지 않는다 — 사람 검토 블록은 🇰🇷 구역의 계약이다(WU-081).
       */}
      {/**
       * 🔴🔴 WU-131 §8 — **해외에도 같은 판단 체계를 단다.** 국내만 검토할 수 있으면
       *    셀러가 해외 후보를 판단할 길이 없고 GT 가 한쪽으로만 쌓인다(§8 「별도 기능으로
       *    만들지 않는다」). 🟢 **같은 컴포넌트 · 같은 네 버튼 · 같은 저장 경로** 다.
       */}
      <GeminiTransientCandidates
        evidence={overseasAutoRest}
        heading={OVERSEAS_AUTO_HEADING}
        testId="overseas-auto-transient"
        /** 🔴 WU-136 §D — 기본 접힘(삭제 0). */
        collapsed
        review={domesticReview}
        onReview={onDomesticReview}
        saveState={reviewSaveState}
        /** 🔴 WU-132 ④ — 해외에도 **같은** 육안 비교를 준다(국내만 주면 GT 가 한쪽으로 쌓인다). */
        originImageUrl={originImageUrl}
        originTitle={originTitle}
      />
      {/**
       * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 후보를 다시 확인한 구역.**
       *    🟢 같은 컴포넌트 · 같은 네 버튼 · 같은 저장 경로다 — 다른 것은 **머리 문구와
       *       출처 배지** 뿐이고, 그것이 「셀러가 지금 넣은 URL 이 아니다」를 말한다.
       *    🔴 판정은 **이번에도 처음부터 다시** 했다 — 과거 사람 판단을 verdict 로
       *       쓰지 않는다(그래서 결과가 달라질 수 있고, 그 변화가 GT 다).
       */}
      <GeminiTransientCandidates
        evidence={reviewedSameRest}
        heading={REVIEWED_SAME_HEADING}
        testId="reviewed-same-transient"
        /** 🔴 WU-136 §D — 기본 접힘(삭제 0). */
        collapsed
        review={domesticReview}
        onReview={onDomesticReview}
        saveState={reviewSaveState}
        originImageUrl={originImageUrl}
        originTitle={originTitle}
      />
      {/**
       * 🔴🔴🔴 E2E-04 — **AI Search 후보 구역.** 이 구역이 없어서 그 경로의 후보가
       *    화면에 **한 번도 서지 못했다**(국내 행은 바로 위 🇰🇷 구역으로 간다).
       * 🟢 같은 컴포넌트 · 같은 표시 규칙 · 기본 접힘 — **새 개념을 만들지 않았다.**
       * 🔴 `onReview` 를 주지 않는다 — 사람 검토 블록은 🇰🇷 구역의 계약이다(WU-081).
       */}
      {/**
       * ══════════════════════════════════════════════════════════════════════
       * 🔵🔵🔵 UIRD-3 A — **원본 이미지 prop 을 «모든» 구역에 넘긴다**(CPO 승인 2026-11-18)
       * ══════════════════════════════════════════════════════════════════════
       *
       * 🔴🔴 **고친 결함** — 호출부 **여덟 곳 중 셋** 만 `originImageUrl` 을 넘겼다.
       *    그런데 `showImagePair = originImageUrl != null`(GeminiTransientCandidates:557)
       *    이라 **prop 이 없으면 이미지쌍 칸 자체가 생기지 않는다** ⟹ 실제 이미지도,
       *    **`NO IMAGE` 대체 표시도 «둘 다» 사라졌다.**
       *    🔴 그래서 CEO 화면에서 **해외(:3677)는 이미지가 보이고 국내 목록 탐색(여기)은
       *       텍스트만** 보였다. CPO 가 「NO IMAGE 도 안 보인다」고 한 것이 이 기전이다.
       *
       * 🔴🔴 **교훈 — 「같은 컴포넌트를 쓴다」가 「같게 보인다」를 보장하지 않는다.**
       *    UIRD-2 는 컴포넌트 **안** 을 통일했고 계약 42건이 PASS 였는데, **호출부가 prop 을
       *    다르게 주어** 화면은 비대칭이었다. 🟢 그래서 이번에 **호출부 전수 계약** 을 같이 둔다.
       *
       * 🟢 바뀌는 것은 **prop 전달뿐** 이다 — 이미지 URL 생성 **0** · 정규화 **0** ·
       *    판정 **0** · 가격 **0** · CSS **0** · 기존 `cardImage()` 를 그대로 쓴다.
       */}
      <GeminiTransientCandidates
        evidence={webSearchRest}
        heading={AI_SEARCH_HEADING}
        testId="ai-search-transient"
        collapsed
        originImageUrl={originImageUrl}
        originTitle={originTitle}
      />
      {/** 🔴 E2E-04 — 국내 목록 탐색 후보(CORE-2R-4). 같은 이유로 빠져 있었다.
       *  🔴🔴 UIRD-3 — **CEO 가 「국내 이미지 안 나옴」이라 한 구역이 바로 이것이다.** */}
      <GeminiTransientCandidates
        evidence={domesticListingRest}
        heading={DOMESTIC_LISTING_HEADING}
        testId="domestic-listing-transient"
        collapsed
        originImageUrl={originImageUrl}
        originTitle={originTitle}
      />
      {/* 🔴 WU-022 — 「지금 확인」이 돌려준 **이번 확인 한정** 후보. DB 링크와
          데이터 수명이 다르므로 구역을 가른다. 판매판정·국내 최저가에 영향 0. */}
      <GeminiTransientCandidates evidence={webRest} collapsed originImageUrl={originImageUrl} originTitle={originTitle} />
      {/* 🔴 WU-024 — 같은 컴포넌트 · 다른 구역 · 다른 머리 문구. 표시 규칙(통화
          그대로 · UNKNOWN 시장 뱃지 없음 · 승격 버튼 없음)은 한 글자도 다르지 않다. */}
      <GeminiTransientCandidates
        evidence={suppliedRest}
        heading={SUPPLIED_URL_HEADING}
        testId="url-candidate-transient"
        /** 🔴 WU-136 §D — 기본 접힘(삭제 0). */
        collapsed
        originImageUrl={originImageUrl}
        originTitle={originTitle}
      />
      {notice && (
        <p data-testid="url-candidate-notice" className="mt-1 text-[11px] text-text-tertiary">
          {notice}
        </p>
      )}
      {/**
       * 🔴🔴 WU-131 §3-B — **📚 이전에 확인한 후보.** 위 구역들은 「이번 조회에서 나온 것」
       *    이고 여기는 「예전에 봤고 지금 검색엔 안 걸릴 수도 있는 것」이다.
       * 🔴 **현재 검색에 다시 걸리지 않았다고 사라지는 구조면 안 된다**(지시서 문장 그대로).
       */}
      {/**
       * 🔵🔵🔵 DIP-01 — **마지막 구역.** 위 구역들은 「판정을 마친 후보」이고 여기는
       *    **판정 전에 버려지던** 후보다.
       * 🔴 WU-091 네 조건을 그대로 지킨다 — ① 기본 **접힘** ② 판정된 구역보다 **뒤**
       *    ③ 행마다 판정 라벨(컴포넌트가 이미 그린다) ④ **쓰이지 않는다는 말을 적는다**.
       * 🔴 `onReview` 를 주지 않는다 — 사람 검토는 🇰🇷 구역의 계약이다(WU-081).
       */}
      <GeminiTransientCandidates
        evidence={weak}
        heading={WEAK_CANDIDATE_HEADING}
        testId="weak-candidate-transient"
        collapsed
        /** 🔵 UIRD-3 A — 이 구역도 같은 이미지 규칙을 쓴다(호출부 전수 계약). */
        originImageUrl={originImageUrl}
        originTitle={originTitle}
        /**
         * 🔵🔵 CANDIDATE-UX-REFINE-03 — 🔴 **이 구역만 진단 모드다**(CPO §5).
         *    「🧪 증거 부족으로 «판정하지 못한» 후보」는 이름 그대로 **왜 판정하지
         *    못했는지** 를 보는 자리다 — 거기서 `matchReasons` 를 지우면 **그 구역의
         *    존재 이유가 사라진다**. 🟢 나머지 여섯 구역은 **셀러 카드** 로 남는다.
         */
        diagnostic
      />
      {weak && weak.length > 0 && (
        <p data-testid="weak-candidate-scope" className="mt-1 text-[11px] text-text-tertiary">
          {WEAK_CANDIDATE_SCOPE_NOTICE}
        </p>
      )}
      <ReviewHistorySection rows={reviewHistory} />
    </details>
  );
}

/**
 * MI-UX-FINAL-REVIEW(CEO 지시, 2026-09-12) — **패널이 실제로 그리는 화면 전부**.
 *
 * ── 왜 이 컴포넌트가 생겼나 ──────────────────────────────────────────────
 * 이번 지시의 출발점은 "테스트는 통과하는데 화면은 여전히 길다"였다. 그 간극의
 * 원인은 명확하다: 지금까지의 검사는 (a) 소스 텍스트를 잘라 보거나 (b) 자식
 * 하나(MarketComparisonView)만 렌더해 봤다. 둘 다 "패널 전체를 그렸을 때 셀러
 * 눈앞에 무엇이 서는가"는 증명하지 못한다 — 실제로 판정 카드 **아래**에는
 * 재조회 버튼 · 기회 카드 · 국내 비교상품 블록 · 동일상품 근거 · 안내 두 문단이
 * 접힘 없이 계속 서 있었고, 어떤 테스트도 그 영역을 보고 있지 않았다.
 *
 * 그래서 화면을 통째로 렌더할 수 있는 자리를 만든다. 바깥 패널은 fetch와
 * 서버 보고(onPriceLevelChange 등)만 갖고, 그리는 일은 전부 여기서 한다 —
 * 이 컴포넌트는 서버 응답과 후보 목록만 받으면 되므로 react-dom/server로
 * **패널 전체**를 그려서 결과 마크업을 검사할 수 있다(mi-ux-final.test.ts).
 * 자식 하나가 아니라 화면 하나를 검사한다는 것이 이번 변경의 핵심이다.
 *
 * 데이터도 계산도 하나 바뀌지 않았다: 아래 코드는 예전 패널의 렌더 부분
 * 그대로이고, 펼침 상태(showMarketDetail 등)가 함께 내려온 것뿐이다.
 * 서버 호출은 여기에 하나도 없다(있으면 그리는 일과 읽는 일이 다시 섞인다).
 */
export function MiPanelView({
  data,
  candidates,
  snapshotOriginPrice = null,
  presentation = "FULL",
  priceCalculationDetail = null,
  profitability = null,
  overseasMarketEvidence = null,
  onOpenDomesticEvidence,
  onOpenOverseasEvidence,
  openPriceDetailRequest = 0,
  onCloseDetail,
  onOpenDetail,
  onRequestPriceReview,
  rechecking = false,
  recheckResult = null,
  brandExcludedNotice = null,
  geminiEvidence = null,
  candidateUrlsText = "",
  onCandidateUrlsChange,
  urlCandidateEvidence = null,
  overseasAutoEvidence = null,
  /** 🔴 WU-132 ⑥ — 재투입 후보. 위 셋과 **다른 구역** 에 선다. */
  reviewedSameEvidence = null,
  /**
   * 🔴🔴🔴 E2E-04 — **다섯째·여섯째 출처가 이 컴포넌트까지 오지 못하고 있었다.**
   *    바깥 패널은 값을 들고 있었는데 `MiPanelView` 의 prop 이 **없어서** 후보 카드 ·
   *    가격 판단 · 요약 **셋 전부** 가 그 출처를 못 봤다.
   */
  domesticListingEvidence = null,
  webSearchEvidence = null,
  /** 🔵 DIP-01 — ⑧ 게이트가 버린 후보(표시 전용). */
  weakCandidateEvidence = null,
  /** 🔵 IDENTITY-EVIDENCE-API-UI-1 — 표시 전용. 🔴 `null` = 그 경로가 돌지 않았다. */
  identityEvidence = null,
  /** 🔴 WU-132 ④ — 검토 구역의 원본 ↔ 후보 육안 비교용. 판정에 들어가지 않는다. */
  originImageUrl = null,
  originTitle = null,
  /** 🔴 WU-131 — 검토 이력 API 의 좌표. **없으면 저장 경로가 돌지 않는다**(렌더 전용 하니스). */
  reviewSnapshotId,
  urlCandidateNotice = null,
  overseasReference = null,
  domesticReference = null,
  onRecheck,
  confirmingId = null,
  onConfirmSameProduct,
}: {
  data: PriceHistoryResponse;
  candidates: DomesticCandidate[];
  snapshotOriginPrice?: { amount: number; currency: string } | null;
  presentation?: MiPresentation;
  priceCalculationDetail?: React.ReactNode;
  /**
   * MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 위 슬롯이 그리는 숫자들.
   *
   * 슬롯(ReactNode)만으로는 요약이 상세와 같은 값을 말할 수가 없다 — 이 패널은
   * 그 노드 안을 읽을 수 없기 때문이다. 그래서 값만 따로 내려온다. product를
   * 통째로 받지 않는다는 규칙은 그대로다(숫자 셋과 그 근거 셋뿐이고, 가격을
   * 고쳐도 시장 분석이 다시 돌 배선은 여전히 없다).
   */
  profitability?: ProfitabilityNumbers | null;
  /**
   * MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 🌎 해외 시장 요약.
   *
   * 국내와 달리 이 값은 **패널이 만들 수 없다**. 해외 판매처 가격은 price-history
   * 응답이 아니라 별도 조회(/api/comparison/search)의 결과이고, 그 조회를 이미
   * 하고 있는 컴포넌트가 화면 아래 가격비교 패널이다. 그래서 그 패널이 자기
   * 결과로 만든 요약을 위로 올려보내고(CommerceWorkspace), 여기로 내려온다 —
   * 같은 조회를 MI가 한 번 더 하면 한 화면에 서로 다른 해외 가격이 두 벌 생긴다
   * (이 저장소에서 반복된 "화면마다 다른 숫자" 버그와 같은 종류다).
   *
   * null이면 아직 조회가 끝나지 않았거나 결과가 없는 상태다. 둘을 구분하지
   * 않는 이유는 셀러가 할 일이 같기 때문이다 — 어느 쪽이든 화면은 "확인되지
   * 않았다"고만 말하고 숫자를 지어내지 않는다.
   */
  overseasMarketEvidence?: MarketEvidenceSummary | null;
  /** ▸ 국내 가격 보기 — 아래 국내 가격비교 패널(판매처·상품·가격·재고·매칭상태)을 연다. */
  onOpenDomesticEvidence?: () => void;
  /** ▸ 해외 가격 보기 — 아래 해외 가격비교 패널(판매처·국가·상품·가격·매칭상태)을 연다. */
  onOpenOverseasEvidence?: () => void;
  openPriceDetailRequest?: number;
  onCloseDetail?: () => void;
  onOpenDetail?: () => void;
  onRequestPriceReview?: () => void;
  rechecking?: boolean;
  /** 🔴 WU-022 — transient 웹 검색 후보. `null`/빈 배열이면 구역을 렌더하지 않는다. */
  geminiEvidence?: GeminiTransientRow[] | null;
  /**
   * 🔴🔴 WU-024 — 셀러가 **직접 넣는** 후보 URL(줄바꿈/공백 구분).
   *    🔴 이것이 Registry 밖 후보의 생산자다. 🔴 저장되지 않는다.
   */
  candidateUrlsText?: string;
  onCandidateUrlsChange?: (value: string) => void;
  /** 🔴 그 URL 들의 판정 결과. `geminiEvidence` 와 **다른 구역** 에 선다(출처 보존). */
  urlCandidateEvidence?: GeminiTransientRow[] | null;
  /**
   * 🔴🔴 WU-130 — **해외 자동검색 후보.** 위 둘과 **다른 구역** 에 선다(출처 보존).
   *    🟢 셀러가 아무것도 하지 않아도 채워지는 배열이라, 「붙여넣어야 나온다」는
   *       인상을 깨는 유일한 칸이다. 🔴 `null` = 그 경로가 돌지 못했다.
   */
  overseasAutoEvidence?: GeminiTransientRow[] | null;
  /**
   * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 URL 의 재검증 결과.** 위 셋과
   *    **다른 칸** 이다 — 셀러가 지금 넣은 URL 이 아니라는 사실이 사라지면 안 된다.
   */
  reviewedSameEvidence?: GeminiTransientRow[] | null;
  /** 🔴 E2E-04 — CORE-2R-4 국내 목록 탐색 후보. 위 넷과 **다른 출처** 다. */
  domesticListingEvidence?: GeminiTransientRow[] | null;
  /** 🔴 E2E-04 — SP-07 외부 검색(AI Search) 후보. 위 넷과 **다른 출처** 다. */
  webSearchEvidence?: GeminiTransientRow[] | null;
  /**
   * 🔵🔵 DIP-01 — ⑧ 게이트가 버린 후보.
   * 🔴🔴 **`buildMarketJudgement` 에 넘기지 않는다** — 판정을 끝내지 않은 후보이고,
   *    넣으면 가격 판단이 판정되지 않은 것을 판정된 것으로 센다. 요약 집계에도
   *    넣지 않는다(요약은 「판정된 후보」의 수다).
   */
  weakCandidateEvidence?: GeminiTransientRow[] | null;
            sellerConfirmationEvidence?: SellerConfirmationRow[] | null;
  /**
   * 🔵🔵 IDENTITY-EVIDENCE-API-UI-1 — 원본 ↔ 후보 **근거 대조**(표시 전용).
   * 🔴 `null` = 그 경로가 돌지 않았다 · `{candidates:[]}` = 돌았는데 대조 0.
   */
  identityEvidence?: IdentityEvidencePayload | null;
  /**
   * 🔴 WU-132 ④ — 원상품 대표 이미지/제목(육안 비교용).
   *    🔴 판정·가격·집계·등록 payload 에 **들어가지 않는다** — 그리는 데만 쓴다.
   */
  originImageUrl?: string | null;
  originTitle?: string | null;
  /**
   * 🔴🔴 WU-131 — **검토 이력 API 의 좌표.** 이 값이 없으면 이력을 읽지도 저장하지도
   *    않는다(렌더 전용 하니스가 그 상태다) — 🔴 없는 주소로 fetch 해서 404 를
   *    「이력 0건」으로 읽지 않기 위해서다.
   */
  reviewSnapshotId?: string;
  /** 🔴 제외/미확인 요약 한 줄. 조용히 버리지 않는다. */
  urlCandidateNotice?: string | null;
  /** 🔴 WU-049 — MI 가 낸 해외 참고가격 집계(환산 0). 없으면 null. */
  overseasReference?: OverseasPriceSummary | null;
  /**
   * 🔴 WU-056 — **이번 확인으로 들어온 국내 가격 집계(참고 축).**
   *    🔴 `data.domesticCompetition`(권위 집계)과 **다른 값** 이다 — 섞지 않는다.
   */
  domesticReference?: OverseasPriceSummary | null;
  recheckResult?: RecheckResult | null;
  /**
   * 🔵 **취급 제외 브랜드 안내**(CPO §3) — 🔴 「후보 없음」과 **다른 칸** 이다.
   * 🔴 문구를 여기서 만들지 않는다 — 서버가 `EXCLUDED_BRAND_NOTICE` 를 그대로 실어 보낸다.
   */
  brandExcludedNotice?: string | null;
  onRecheck?: () => void;
  confirmingId?: string | null;
  onConfirmSameProduct?: (id: string) => void;
}) {
  /* MI-UX-FINAL-4(CEO 지시, 2026-09-13) — 여기 있던 접힘 상태 셋
     (showDomesticDetail · showHistory · showMatchEvidence)을 지웠다. 그 셋이 열던
     블록(국내 비교상품 원자료 표 · 가격 이력 · 동일상품 매칭 근거)이 되물음
     안에서 사라졌기 때문이다 — 「판단 근거 자세히 보기」가 여는 것은 네 축의
     한 줄씩이고, 원자료는 아래 「📊 시장 가격 비교」 패널 한 벌뿐이다.
     상태만 남기면 다음 사람이 "이건 뭘 여는 거지"를 다시 추적해야 한다. */
  /**
   * UX 2.4(CEO 지시, 2026-09-11) — 가격 영역의 접힘은 **두 개뿐**이다.
   *
   *   showPriceDetail        ③ 수익성의 [ⓘ 가격 계산 기준]
   *   showGlobalMarketDetail 글로벌 시장 상세(판매자 신고 국가 · 관측 시각)
   *
   * MI/PRICE-1(CEO 지시, 2026-09-12) — 이 토글이 여는 것이 바뀌었다. 예전에는
   * 사슬의 DETAIL 두 줄(환율 환산 · 국제배송비)만 폈는데, 이제는 제품 전체에서
   * 유일한 상세 계산(priceCalculationDetail 슬롯)을 편다. ③의 접힘은 여전히
   * **하나**다 — 요약 넷 + 토글 하나가 CPO가 지정한 모양이다.
   */
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-131 — **셀러 판단은 이제 «저장된다».** (WU-081 의 전제를 정정한다)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * WU-081 은 「검토는 이번 확인 화면의 일이므로 transient 와 같은 수명이면 충분하다」로
   * 두었고, 그래서 이 값이 `useState` 에만 살았다. 🔴 **그 전제가 틀렸다** —
   * CEO 가 수십 번 판단했는데 **새로고침하면 사라지고 다시 열면 없었다**(WU-131 §2 ⒝).
   *
   * 🟢 이제 `candidate_reviews` 에 저장하고 **진입할 때 다시 읽는다**.
   * 🔴 그래도 **시스템 판정을 덮지 않는다** — WU-081 의 그 계약은 그대로다
   *    (`system_*` 와 `human_verdict` 는 서로 다른 칸이고 서버가 둘 다 보존한다).
   * 🔴 이 값은 MI 입력 · 가격 집계 · 알림 · 등록 payload 에 **들어가지 않는다**.
   */
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 CORE-E2E-CLOSE-04 — **이 로직은 `candidate-review.ts` 로 «옮겼다».**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **복제가 아니라 이동** 이다(CPO §4 「`candidate-reviews` POST 중복 구현 ❌»).
   *    여기 있던 `useState` 셋 · `loadReviewHistory` · `handleDomesticReview` 가
   *    **그대로** 그 파일로 갔고, 이 컴포넌트는 그것을 **쓴다**.
   * 🔴 왜 — 셀러가 보는 결론 영역(`MarketPriceComparison`)이 이 핸들러에 닿을 수
   *    없었다. WU-152 가 이 패널을 `HIDDEN`(→ `return null`)으로 둔 뒤 **선택 UI 가
   *    화면에서 사라졌다**(CORE-E2E-CLOSE-02 가 확정한 그 원인).
   *
   * 🔴🔴 `enabled: presentation !== "HIDDEN"` — 운영에서 이 패널은 **항상 HIDDEN** 이고
   *    (`CommerceWorkspace` 전수 1곳) 아무것도 그리지 않는다. 끄지 않으면 같은 화면에서
   *    이력 GET 이 **두 번** 돈다(결론 영역의 instance + 여기). 🟢 그래서 **활성 owner 는
   *    하나** 다. 🔴 저장 경로·문장·낙관적 되돌림은 **한 글자도 바뀌지 않았다.**
   */
  const panelReview = useCandidateReview(reviewSnapshotId, {
    enabled: presentation !== "HIDDEN",
  });
  const domesticReview = panelReview.review;
  const reviewSaveState = panelReview.saveState;
  const reviewHistory = panelReview.history;
  const handleDomesticReview = panelReview.onReview;

  const [showPriceDetail, setShowPriceDetail] = useState(false);
  /**
   * 바깥의 "가격 계산 기준 보기" 요청을 이 토글에 잇는다. useEffect가 아니라
   * 렌더 중 동기화인 이유는 이 저장소의 다른 파생 state(StageBody의
   * priceOpen, LiveNumberField의 draft)와 같다 — 한 번 더 그리는 대신 이번
   * 렌더에서 바로 맞춘다. 접는 것은 셀러만 할 수 있다(요청은 열기만 한다).
   */
  const [syncedPriceDetailRequest, setSyncedPriceDetailRequest] = useState(openPriceDetailRequest);
  if (openPriceDetailRequest !== syncedPriceDetailRequest) {
    setSyncedPriceDetailRequest(openPriceDetailRequest);
    setShowPriceDetail(true);
  }
  const [showGlobalMarketDetail, setShowGlobalMarketDetail] = useState(false);
  /**
   * 「왜 이렇게 판단했나요?」 하나. 본문이 아닌 것은 전부 이 아래에 산다.
   *
   * MI-UX-FINAL-REVIEW — 이 토글이 맡는 범위가 넓어졌다. 예전에는 판정 카드
   * 안쪽 상세만 여닫았고, 카드 **아래**의 재조회·기회·국내 비교상품·동일상품
   * 근거·안내 문단은 어떤 토글에도 속하지 않은 채 항상 서 있었다. 이제 그
   * 다섯 덩어리가 전부 여기로 들어온다 — 지운 것은 하나도 없다.
   */
  const [showMarketDetail, setShowMarketDetail] = useState(false);
  /**
   * MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 되물음 **안쪽**의 두 번째 단계.
   *
   * 「왜 이렇게 판단했나요?」가 답하는 것은 네 줄이고, 그 아래 있던 스무
   * 덩어리(레이더 · 시장 신호 · 판단 근거 · 국내 비교상품 · 동일상품 근거 ·
   * 재조회 · 안내 문단)는 전부 이 토글로 들어간다. 접힘을 하나 더 만드는 것이
   * 이 파일의 규칙에 어긋나 보이지만 그렇지 않다 — 첫 화면의 접힘은 여전히
   * 셋이고, 이 넷째는 이미 펼친 사람에게만 존재한다.
   */
  const [showMarketEvidence, setShowMarketEvidence] = useState(false);
  /* MI-UX-FINAL-4 — 여기 있던 showCalcDetail(되물음 안의 "상세 계산" 참고표)을
     지웠다. 그 표가 보여주던 최소마진 확보가/목표마진 판매가는 「ⓘ 가격 계산
     기준」이 이미 사슬로 보여주는 값이라, 되물음이 같은 숫자를 한 번 더 적고
     있었다. */

  const {
    product,
    domesticCompetition,
    currentPrice,
    cost,
    costSource,
    fx,
    decision,
    recommendation,
    unifiedDecision,
    // GOLF-01-TAX — 판매자 원가 밖의 참고정보. unifiedDecision과 나란히 받되
    // 절대 섞이지 않는다(서로의 입력이 아니다).
    buyerImportCharge,
    representativeVerdict,
    // P-31 — sellerFacingVerdict(가격/매칭 레이어 판정)는 이제 화면에서 직접
    // 쓰지 않는다. 서버가 그 값을 sellerDecision.priceVerdict로 넘겨주고,
    // 헤드라인은 sellerDecision.finalVerdict 하나만 본다(판정 단일 소스).
    domesticMarketSplit,
    marketSignals,
    sellerDecision,
    /* MI-UX-FINAL-4 — sellerAction · sellingGuidance · sellingSummary ·
       confidenceBasis · brandMarketProfile은 되물음 안에서만 그려지던 값이라
       여기서 더 이상 읽지 않는다. **서버 응답과 계산은 그대로다** — 다섯 필드
       모두 API 계약에 남아 있고 그 계산 경로도 손대지 않았다(읽는 화면이
       없어졌을 뿐이다). 응답에서 지우면 그건 화면 정리가 아니라 계약 변경이다. */
  } = data;

  // MI 2.0 PHASE 1 — 서버가 이미 낸 값들을 읽어 4축 상태로 옮긴다.
  // 여기서 가격/판정을 다시 계산하지 않는다.
  // 서버가 이미 낸 신호 등급을 그대로 넘긴다 — 같은 신호를 두 곳에서 다르게
  // 계산하지 않는다(레이더가 자체 임계값을 만들지 않는 이유).
  const searchSignal = marketSignals.signals.find((s) => s.key === "searchInterest");
  const searchInterest: RadarSearchInterest = searchSignal?.level ?? "unknown";
  const bestTruthCandidate = candidates.find((c) => c.matchTruth);
  const radar = computeRadar({
    // recommendation이 없으면(가격 근거 자체가 없는 상태) CASE도 없다 —
    // 없는 판정을 지어내지 않고 null을 넘겨 "확인 불가"로 떨어뜨린다.
    marketCase: recommendation?.marketCase ?? null,
    landedCostKrw: cost?.landedCostKrw ?? null,
    recommendedPriceKrw: recommendation?.recommendedPrice ?? null,
    domesticLowestPriceKrw: domesticCompetition.lowestPriceKrw,
    domesticAveragePriceKrw: domesticCompetition.averagePriceKrw,
    domesticBasis: domesticMarketSplit.basis,
    searchInterest,
    bestMatchTruth: (bestTruthCandidate?.matchTruth ?? null) as RadarMatchTruth | null,
    /** 🔵 CORE SPRINT 3 후속 — 증거 등급(축 합계 SAME·PRESUMED 는 matchTruth 가 SIMILAR 다). */
    bestEvidenceClass: bestTruthCandidate
      ? matchEvidenceClass({
          matchTruth: bestTruthCandidate.matchTruth,
          crossSellerVerdict: bestTruthCandidate.crossSellerVerdict ?? null,
          aggregationBasis: bestTruthCandidate.aggregationBasis ?? null,
        })
      : null,
  });
  /* MI-UX-FINAL-4(CEO 지시, 2026-09-13) — 여기 있던 radarNotes(레이더 옆 "판단
     요약" 두 줄)와 국내 가격 추세/이력 파생값들을 지웠다.

     radarNotes가 말하던 두 줄은 "예상 마진 N%"와 "국내 최저가 ₩N"인데, 둘 다
     본문이 이미 보여주는 숫자다 — 되물음이 그 숫자를 한 번 더 적는 것이 이번
     지시가 없애라고 한 중복의 정확한 예다. 추세/이력은 되물음 안의 국내 비교상품
     표가 들고 있던 값이라 그 표와 함께 사라졌다(원자료는 아래 패널 한 벌뿐이다).
     서버 응답의 priceHistory는 그대로다. */
  /** 원가 근거가 된 관측 1건. 서버가 checked_at desc로 정렬해 돌려주고,
   * market-intelligence.ts도 이 행 하나에서 costPriceKrw/costBasis를 읽는다. */
  const originObservation = data.priceHistory?.origin?.records?.[0] ?? null;
  const originLatestCheckedAt = originObservation?.checkedAt ?? null;
  /**
   * UX 2.4.1 — 그 관측이 통화 그대로 들고 있는 값. 새 계산은 없고 저장된 세 칸을
   * 고를 뿐이다.
   *
   * STATIC_SNAPSHOT(관측이 없거나 품절이라 스냅샷 가격으로 폴백한 경우)에는
   * 쓰지 않는다 — 그때 cost는 이 관측이 아니라 스냅샷 가격으로 계산됐으므로,
   * 이 행의 금액을 사슬 첫 줄에 세우면 아래 원화 환산(cost.costKrw)과 짝이
   * 맞지 않는 두 숫자가 한 사슬에 서게 된다.
   */
  const observedOriginPrice =
    costSource !== "STATIC_SNAPSHOT" && originObservation?.priceAmount != null && originObservation.currency
      ? {
          amount: originObservation.priceAmount,
          currency: originObservation.currency,
          exchangeRate: originObservation.exchangeRate ?? null,
        }
      : null;

  const hasAnyData =
    domesticCompetition.tier !== "NONE" || currentPrice.sellingPriceKrw != null || cost != null;

  /**
   * MI-FLOW-2(CEO 지시, 2026-09-11) — 헤드라인 "핵심 숫자" 네 칸.
   * 새 계산 없음 — cost / domesticCompetition / recommendation / decision을
   * 고르고 기준 라벨만 붙인다(mi-headline.ts). 특히 원본 판매가격과 한국 시장
   * 가격을 "≈"로 잇지 않는 것이 이 블록의 핵심이다: 둘은 같은 가격의 다른
   * 표기가 아니라 서로 다른 시장의 서로 다른 사실이다.
   */
  const headlineNumbers = buildHeadlineNumbers({
    originPrice: cost ? { amount: cost.originalAmount, currency: cost.originalCurrency } : null,
    targetMarketAveragePriceKrw: domesticCompetition.averagePriceKrw,
    targetMarketLowestPriceKrw: domesticCompetition.lowestPriceKrw,
    targetMarketBasis: domesticMarketSplit.basis,
    targetMarketUnresolved: domesticCompetition.priceMarketBasis === "UNRESOLVED",
    landedCostKrw: cost?.landedCostKrw ?? null,
    recommendedMarginPercent: recommendation?.estimatedMarginPercent ?? null,
    currentMarginPercent: decision?.marginPercent ?? null,
  });

  /* MI-UX-FINAL-4 — 여기 있던 domesticSellerRows(판매처별 관측 한 줄씩)도
     그 표와 함께 사라졌다. 같은 사실은 아래 「🇰🇷 한국 시장 · 국내 비교상품」
     패널이 원자료로 보여준다 — 한 시장 사실은 한 곳에만 선다. */

  /**
   * UX 2.3(CEO 지시, 2026-09-11) — 수익성 사슬과 시장 맥락, 두 축.
   *
   * 새 계산 없음 — cost / currentPrice / unifiedDecision / recommendation /
   * domesticCompetition을 고르기만 한다(price-hierarchy.ts). 두 함수가 서로의
   * 입력을 받지 않는 것이 이번 지시의 핵심이다: 국내 비교상품이 0건이어도
   * 사슬은 전부 계산된 채로 남고, 무너지는 것은 가격 경쟁력 하나뿐이다.
   */
  const priceChain = buildPriceChain({
    originPrice: cost ? { amount: cost.originalAmount, currency: cost.originalCurrency } : null,
    // UX 2.4.1 — 사슬의 첫 줄을 원본 통화로 되돌린다. cost.originalAmount는
    // 실측 관측이 있으면 이미 원화로 접혀 있어서 "원본 판매가격 ₩99,928"이 됐다.
    observedOriginPrice,
    // 언제 확인된 가격인지까지 한 문장에 남긴다(예전 현재 구매가 칸(💰)이
    // 들고 있던 정보 그대로 — 칸을 없애면서 사실을 잃지 않게 옮겼다).
    originPriceBasis: costSource
      ? `${COST_SOURCE_LABEL[costSource]}${
          costSource !== "STATIC_SNAPSHOT" && originLatestCheckedAt
            ? ` · ${relativeTimeFromNow(originLatestCheckedAt)}`
            : ""
        }`
      : null,
    // 원가 기준이 "원본 판매자의 한국 표시가"면 그건 환율 환산값이 아니다 —
    // 라벨 자체가 달라야 한다(run-price-check.ts의 KR_MARKET 승격).
    costBasisIsKrMarket: currentPrice.costBasis === "KR_MARKET",
    sourcePriceKrw: cost?.costKrw ?? null,
    exchangeRate: fx?.rate ?? null,
    exchangeRateIsEstimate: fx?.isEstimate ?? false,
    internationalShippingKrw: cost?.shippingKrw ?? null,
    // 권장가를 여기에 절대 넣지 않는다 — "내 판매가격"은 판매자가 정한 값만이다.
    sellerPlannedPriceKrw: currentPrice.sellingPriceKrw,
    costIncomplete: unifiedDecision?.dataCompleteness === "INCOMPLETE",
    // MI-FINAL-UX-3 — 요약 세 줄(착지원가 · 권장 판매가 · 예상 이익)의 유일한
    // 출처. 상세 계산과 같은 함수의 같은 결과라 두 화면이 갈라질 수 없다.
    profitability,
    // 판매가가 있으면 그 기준 마진, 없으면 추천가 기준 마진 — 어느 쪽인지는
    // marginBasis가 라벨 옆에 밝힌다(같은 "예상 마진"이 두 사실이 되지 않게).
    marginPercent: unifiedDecision?.marginPercent.value ?? recommendation?.estimatedMarginPercent ?? null,
    marginBasis:
      unifiedDecision?.marginPercent.value != null
        ? "PLANNED"
        : recommendation?.estimatedMarginPercent != null
          ? "RECOMMENDED"
          : null,
    // PRICING-BASIS-1(CEO 지시, 2026-09-15) — 착지원가가 어느 세금 기준인지.
    // 서버가 카테고리 비용 정책으로 이미 정한 값을 그대로 옮기기만 한다 —
    // 여기서 판단하면 화면과 엔진이 서로 다른 기준을 말하게 된다.
    landedCostTaxBasis: unifiedDecision?.landedCostTaxBasis,
  });
  /**
   * GOLF-01-TAX — 사슬과 **다른 변수**다. buildPriceChain의 입력에 이 값이 들어갈
   * 자리가 없고, 이 값의 어떤 숫자도 사슬의 합계에 닿지 않는다.
   */
  const buyerBurden = buildBuyerBurdenBlock(buyerImportCharge);
  const marketContext = buildMarketContext({
    domesticBasis: domesticMarketSplit.basis,
    domesticAveragePriceKrw: domesticCompetition.averagePriceKrw,
    domesticLowestPriceKrw: domesticCompetition.lowestPriceKrw,
    domesticSellerCount: domesticCompetition.sellerCount,
    domesticUnresolved: domesticCompetition.priceMarketBasis === "UNRESOLVED",
  });

  /**
   * UX 2.4(CEO 지시, 2026-09-11) — B 그룹: 판매자가 시장마다 직접 파는 가격.
   *
   * 새 계산 없음 — 서버가 market_code별 최신 1건으로 이미 접어서 보낸 관측을
   * 문장으로만 옮긴다(global-market.ts). 국내 비교상품은 입력으로 넘기지
   * 않는다(넘길 수 있는 인자 자체가 없다) — 그게 "판매자 한국 가격"과
   * "국내 비교상품"이 같은 목록에 설 수 없게 하는 장치다.
   */
  const globalMarketCard = buildGlobalMarketCard({
    observations: data.sellerGlobalMarkets ?? [],
  });

  /**
   * MI/PRICE-2(CEO 지시, 2026-09-12) — ②에서 관측된 한국 줄을 ①로 넘긴다.
   *
   * 여기서 관측을 다시 고르지 않는다. 카드가 이미 만든 줄을 그대로 집고
   * (pickJudgingMarketRow: 판단 시장 관측이 정확히 하나일 때만), 그 줄이 들고
   * 있는 문자열을 넘긴다 — ①의 ₩162,000과 ②의 ₩162,000이 같은 코드에서 나온
   * 같은 사실이어야 한쪽만 고쳐지는 날이 오지 않는다.
   */
  const judgingMarketRow = pickJudgingMarketRow(globalMarketCard);

  /**
   * MATCHING-2.0-INTEGRATION-1 — 이 MI가 어느 상품에 대한 것인가.
   *
   * 서버 응답의 product를 그대로 옮긴다. 매칭 결과(globalMarketCard / 국내 후보)는
   * 인자로도 넘기지 않는다 — 넘길 수 있게 두면 언젠가 "더 확실한 판매처 URL로
   * 바꿔주자"는 코드가 들어오고, 그 순간 셀러가 등록한 주소와 화면의 주소가
   * 달라진다.
   */
  const originProduct = buildOriginProductLink({ title: data.product?.title, sourceUrl: data.product?.sourceUrl });

  /**
   * MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — **동일상품 판매처**.
   *
   * 위 글로벌 시장 카드가 "한 판매처의 여러 나라"라면 이 카드는 "여러 판매처의
   * 같은 상품"이다. 두 카드는 서로의 입력을 받지 않는다: 여기 들어오는 국내
   * 관측은 **EXACT 버킷 하나뿐**이고(domesticMarketSplit.exact — 서버가
   * priceTierFromLink로 이미 나눠 둔 것), 🟡 추정도 ⚪ 유사도 넘길 자리가 없다.
   *
   * 새 판정도 새 계산도 없다. 원본 판매처의 금액은 🌐 카드의 🇰🇷 줄이 이미 완성한
   * 문자열 그대로이고(judgingMarketRow.krwPrice), 국내 금액은 서버 집계가
   * 들고 있던 price_krw 그대로다.
   *
   * GLOBAL-SOURCE-PRICE-POLICY-FINAL — observedPrice가 아니라 krwPrice를 읽는다.
   * 🌐 카드의 한국 줄은 이제 관측 통화(€73.00)를 대표값으로 쓰는데, 이 카드는 그
   * 값을 **국내 판매처들의 원화 옆에** 세운다 — 유로가 오면 "누가 더 싼가"를
   * 셀러가 눈으로 답할 수 없다.
   */
  const sameProductSellers = buildSameProductSellersCard({
    origin: { sourceUrl: data.product?.sourceUrl ?? null, price: judgingMarketRow?.krwPrice ?? null },
    sameProductListings: domesticMarketSplit.exact.sampleListings.map((l) => ({
      mallName: l.mallName,
      priceKrw: l.priceKrw,
      productUrl: l.productUrl,
    })),
  });

  /**
   * UX 2.4.1(CEO 지시, 2026-09-11) — ① 원본 상품 가격.
   *
   * 사슬과 **같은 입력**을 받는다(observedOriginPrice / cost / fx). 그래야 ①의
   * £55와 ④ 첫 줄의 £55가 갈라질 수 없다 — 사본이 아니라 같은 사실의 두 표시다.
   * 사슬이 답할 수 없는 경우(원가 기준이 한국 표시가라 응답에 원본 통화가 없는
   * 상품)에만 스냅샷 원본가를 쓴다.
   */
  const originalPrice = buildOriginalPriceHeadline({
    observedOriginPrice,
    originPrice: cost ? { amount: cost.originalAmount, currency: cost.originalCurrency } : null,
    sourcePriceKrw: cost?.costKrw ?? null,
    exchangeRate: fx?.rate ?? null,
    exchangeRateIsEstimate: fx?.isEstimate ?? false,
    originPriceBasis: costSource
      ? `${COST_SOURCE_LABEL[costSource]}${
          costSource !== "STATIC_SNAPSHOT" && originLatestCheckedAt
            ? ` · ${relativeTimeFromNow(originLatestCheckedAt)}`
            : ""
        }`
      : null,
    costBasisIsKrMarket: currentPrice.costBasis === "KR_MARKET",
    snapshotOriginPrice,
    // ②의 🇰🇷 줄 그대로. 그 값은 판매자 자신의 한국 페이지에서 직접 읽은 값이라
    // 원본 상품의 사실에 속한다(MI/PRICE-2). 금액을 여기서 다시 만들지 않는다.
    // MATCHING-2.0-INTEGRATION-1 — 그 줄의 대표 금액이 원화 환산이면 원 표시가도
    // 함께 넘긴다. ①이 "이 숫자가 관측인가 환산인가"를 기준 문장으로 말할 수
    // 있어야 한다(price-hierarchy.krMarketLine).
    // GLOBAL-SOURCE-PRICE-POLICY-FINAL — ①의 한국 표시가 줄은 계속 원화다
    // (krwPrice). 그 원화가 환산값이라는 사실은 관측 통화 금액이 말하는데, 그
    // 값이 이제 🌐 카드 한국 줄의 대표값(observedPrice)이다. krwEquivalent가
    // 있다는 것이 곧 "관측 통화가 원화가 아니다"라서, 그때만 넘긴다.
    krMarketObservation: judgingMarketRow
      ? {
          price: judgingMarketRow.krwPrice ?? EMPTY_PRICE,
          marketCode: judgingMarketRow.code,
          observedOriginPrice: judgingMarketRow.krwEquivalent ? judgingMarketRow.observedPrice : null,
        }
      : null,
  });

  /**
   * UX 2.4.1 — ② 한국 시장 경쟁가격. 화면에서 비교가 일어나는 **유일한** 자리다.
   *
   * 두 builder의 결과만 받는다. buildGlobalMarketCard는 국내 비교상품을 입력으로
   * 받을 수 없고 buildMarketContext는 시장 코드를 인자로조차 받지 않는다 — 그
   * 분리를 그대로 두고, 나란히 놓는 일만 여기서 한다(차액·평균 계산 없음).
   */
  const marketComparison = buildMarketComparison(globalMarketCard, marketContext);

  /**
   * MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 본문의 가운데 두 칸.
   *
   * 국내는 전부 서버 집계에서 온다(새 계산 없음). 특히 등급 두 칸이
   * domesticMarketSplit의 **서로 겹치지 않는 두 버킷**과 1:1로 대응한다:
   * exact는 식별자 근거가 있는 관측만, comparison은 그렇지 않은 관측만 담는다
   * (summarizeDomesticMarketSplit). 그래서 두 수를 나란히 적는 것이 곧 정확한
   * 분포이고, 하나로 접어 "동일상품 3곳"이라고 부를 필요도 여지도 없다.
   *
   * 해외는 이 패널이 만들 수 없다(위 overseasMarketEvidence 주석). 값이 없으면
   * 빈 요약을 만들어 같은 모양으로 세운다 — 블록이 조건부로 사라지면 셀러가 읽는
   * 순서(원본 → 국내 → 해외 → 수익성)의 한 칸이 비고, 그 순간 판정은 다시 근거
   * 없이 내려온 숫자가 된다.
   */
  const domesticEvidence = buildDomesticMarketEvidence({
    context: marketContext,
    basis: domesticMarketSplit.basis,
    exactSellerCount: domesticMarketSplit.exact.sellerCount,
    comparisonSellerCount: domesticMarketSplit.comparison.sellerCount,
  });
  /**
   * 🔴🔴 WU-141-R3 — **`overseasEvidence` 지역 변수를 제거했다**(계약 계층에서 발견).
   *
   * 🔴 구현 단계에서 🌎 블록과 `hasOverseasRange` 를 ① 로 넘기고도 이 줄이 남아
   *    있었다 — **집계를 계산해 두고 아무도 읽지 않는** 상태였다(참조 0 · 주석만 2).
   * 🔴 그것이 바로 「두 번째 가격 owner 가 다시 꽂힐 자리」다. `onEvidenceChange`
   *    prop 을 **타입에서까지** 지운 것과 같은 이유로 지운다(생산자만 지우고 소비자
   *    자리를 비워 두면 다음 사람이 거기에 다시 배선한다).
   * 🟢 `buildOverseasMarketEvidence` 자체는 **지우지 않았다** — `market-evidence` 의
   *    순수 함수이고 `product-tab-first-screen` 등이 **해외 요약 문자열의 owner** 로
   *    직접 호출해 검사한다. 사라진 것은 **패널 안의 쓰이지 않는 사본** 하나다.
   */

  /**
   * 🔴🔴🔴 WU-141-R3 §4 — **가격 판단의 owner 는 ① 하나다.**
   *
   * 「📊 시장 판매 판단」이 쓰는 그 함수들을 **그대로** 불러 같은 답을 얻는다
   * (`buildMarketJudgement` → `buildPriceGuide`). 🔴 사본을 만들지 않는다 —
   * 사본을 두면 「위는 가격이 있는데 문구는 없다고 말하는」 그 상태가 되돌아온다.
   * 🟢 입력은 이 컴포넌트가 **이미 들고 있는** 네 출처 배열이고, 합치는 규칙은
   *    `marketComparisonInput`(위쪽 `onMarketComparisonChange` 입력)과 **같다**.
   */
  const miJudgement = buildMarketJudgement([
    ...(geminiEvidence ?? []),
    ...(urlCandidateEvidence ?? []),
    ...(overseasAutoEvidence ?? []),
    ...(reviewedSameEvidence ?? []),
    /** 🔴 E2E-04 — 다섯째·여섯째 출처. 빠지면 **가격 판단이 그 후보를 못 본다**. */
    ...(domesticListingEvidence ?? []),
    ...(webSearchEvidence ?? []),
  ]);
  const miOverseasGuide = buildPriceGuide(miJudgement, "OVERSEAS");

  /**
   * MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — ③ 수익성의 판정 배지.
   *
   * 판정을 여기서 내리지 않는다. 서버가 이미 낸 marketCase(computePriceRecommendation
   * 의 CASE A/B/C/D)를 셀러 어휘로 바꾸기만 한다 — 비교도 하한선도 반올림도 없다.
   * 추천 자체가 아직 없는 상품(marketCase가 null)은 "근거가 부족하다"와 같은
   * 자리에 선다: 없는 판정을 지어내지 않는다.
   */
  const profitVerdict = miMarketCaseVerdict(recommendation?.marketCase ?? null);

  /**
   * MI-POLISH-2(CEO 지시, 2026-09-12) — 판정이 가리키는 **단 하나의** 행동.
   *
   * IIFE 안에 있던 것을 끌어올린다. 카드 맨 아래에서 「왜 이렇게 판단했나요?」와
   * 한 줄에 서야 하는데, 즉석 함수가 그 줄 안에 있으면 무엇이 본문 블록이고
   * 무엇이 바닥 행동인지 화면 구조가 말해주지 못한다. 값도 대상도 그대로다
   * (기존 onRequestPriceReview 하나로만 연결된다 — 새 엔드포인트 없음).
   */
  const verdictCta = REPRESENTATIVE_VERDICT_CTA[representativeVerdict.code];

  /**
   * MI-UX-FINAL-4(CEO 지시, 2026-09-13) — GO/STOP 카드의 네 줄.
   *
   * 앞의 셋은 판정을 떠받치는 사실이고 마지막 하나는 "그래서 어떻게 하라"다.
   * 렌더 안의 즉석 호출에서 끌어올린 이유는 profitVerdict와 같다 — 마지막 줄을
   * 결론으로 한 단계 올려 그리려면 배열을 두 번 봐야 하는데, JSX 안에서 두 번
   * 부르면 같은 함수가 한 화면에서 두 결과를 낼 수 있는 모양이 된다.
   *
   * 입력은 전부 이미 계산된 값이다(marketCase · 비교가격 유무 · 근거 등급 ·
   * 해외 가격대 유무). 여기서 판정을 다시 내리지 않는다.
   */
  const verdictExplanation = buildMiVerdictExplanation({
    marketCase: recommendation?.marketCase ?? null,
    hasComparable: marketComparison.hasComparable,
    evidenceBasis: domesticMarketSplit.basis,
    /**
     * 🔴🔴🔴 WU-141-R3 §12 — **이 입력의 owner 가 ③ 에서 ① 로 바뀌었다.**
     *
     * 🔴 전에는 `overseasEvidence.figure != null` 이었다. 그 `overseasEvidence` 는
     *    **아래 패널의 «자기» 검색**(`ComparisonShopSearch` → `onEvidenceChange`)이
     *    만든 ③ 산출이다 ⟹ ③ 을 제거하면 **항상 null** 이 되어
     *    「🌎 해외 판매처 가격대는 확인되지 않았습니다」가 **거짓** 이 된다
     *    (「📊 시장 판매 판단」은 GBP 37 · USD 58 을 보여주는데 말이다).
     * 🟢 그래서 **① 의 산출을 그대로 읽는다** — 같은 게이트(tier SAME + 품절 아님 +
     *    `VERIFIED_CURRENT`)이고, 그래서 화면과 문구가 **구조적으로** 같은 답을 한다.
     * 🔴 새 집계·새 threshold **0** — `buildPriceGuide` 가 이미 낸 수를 읽기만 한다.
     */
    hasOverseasRange: miOverseasGuide.pricedCount > 0,
  });

  /** UX-1D — "가격 전략" 요약에 쓸 대표 국내 가격. 새로 계산하지 않는다.
   * 서버가 이미 낸 domesticMarketSplit의 평균가를 우선순위대로 고르기만 한다:
   * ① 동일상품(EXACT) 평균 → ② 비교상품(COMPARISON) 평균 → ③ 표시 안 함.
   * 최저가는 이상치일 수 있어 대표값으로 쓰지 않는다(CPO 지시). */
  // MI-UX-8 — 대표 국내 가격(동일상품 평균 → 비교상품 평균)은 "가격 전략"
  // 블록에서만 쓰던 표시용 값이라 함께 제거했다. domesticMarketSplit 자체는
  // 서버 계산 그대로 남아 있고 가격 판단에는 영향이 없다.

  /**
   * UX 2.2(CEO 지시, 2026-09-11) — ③④에서의 MI.
   *
   * "🟡 조건부 판매 · 국내 비교상품 ₩116,600 · 착지원가 ₩111,928 ·
   *  예상 마진 22.4% · [가격 판단 상세보기]"
   *
   * 여기서 어떤 숫자도 새로 만들지 않는다 — 바로 위에서 전체 화면이 쓰는 것과
   * **같은** headlineNumbers/sellerDecision을 골라 쓴다. 요약이 자기 계산을
   * 갖게 되면 접었을 때와 펼쳤을 때 다른 숫자를 말하게 되고, 그건 이 프로젝트가
   * 반복해서 겪은 "화면마다 다른 숫자" 버그와 정확히 같은 종류다.
   * 값이 없으면 지어내지 않고 빈 상태 어휘(mi-empty-state.ts)를 그대로 쓴다.
   *
   * UX 2.3(CEO 지시, 2026-09-11) — 착지원가를 요약에 넣는다. ③④에서 셀러가
   * 계속 확인하는 것은 "얼마에 사서 얼마 남는가"인데 그 앞쪽 절반(원가)이
   * 요약에 없어서, 확인하려면 매번 상세를 펼쳐야 했다. 여기는 끝까지 **요약**
   * 이다 — 사슬 전체와 시장 근거는 ②(FULL)에만 있다.
   */
  if (presentation === "SUMMARY") {
    const verdictCopy = hasAnyData ? FINAL_VERDICT_COPY[sellerDecision.finalVerdict] : null;
    return (
      <MiSummaryShell onOpenDetail={onOpenDetail}>
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {verdictCopy ? (
            <span className={`text-sm font-bold ${SELLER_FACING_VERDICT_TEXT[sellerDecision.finalVerdict]}`}>
              {verdictCopy.icon} {verdictCopy.title}
            </span>
          ) : (
            // 근거가 하나도 없는 상태 — "비추천"이 아니다. 나쁘다고 말하지 않는다.
            <span className="text-sm font-bold text-text-secondary">{miEmptyState("UNJUDGEABLE").chip}</span>
          )}
          <MiSummaryNumber number={headlineNumbers.find((n) => n.key === "targetMarketPrice")} />
          <MiSummaryNumber number={headlineNumbers.find((n) => n.key === "landedCost")} />
          <MiSummaryNumber number={headlineNumbers.find((n) => n.key === "estimatedMargin")} />
        </span>
        <span className="text-[11px] text-text-tertiary">
          {KR_TARGET_MARKET.flag} {KR_TARGET_MARKET.label} 시장 기준 판단입니다 — 이 단계에서는 결론만 보여줍니다
        </span>
      </MiSummaryShell>
    );
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 SELLER-COMPARISON-UI-1 STEP 2 — **요약은 이 컴포넌트가 그리지 않는다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🟢 WU-030 이 세운 「결론을 한 덩어리로 먼저 말한다」는 **그대로 유효** 하다.
   *    바뀐 것은 **그 덩어리가 서는 자리** 다 — 「먼저」가 되려면 격자 «밖» 최상단이어야
   *    하고(WU-140-R1 — 「기둥 안 맨 위」 ≠ 「화면 맨 위」), 그 자리의 주인은
   *    `CommerceWorkspace` 다.
   *
   * 🔴🔴 **조립 로직은 지우지 않았다 — 함수로 «옮겼다»**:
   *    `buildJudgementSummaryInput`(이 파일 모듈 최상위). 🟢 그 함수가 쓰는 식은
   *    여기 있던 것과 **글자 그대로 같다**(`hasAnyData` · `domesticEvidence` · 출처 여섯).
   * 🔴🔴 그리고 **읽히지 않는 지역 변수를 남기지 않았다.** WU-141-R3 이 적어 둔 이유가
   *    그것이다 — 「집계를 계산해 두고 아무도 읽지 않는」 자리는 **두 번째 owner 가
   *    다시 꽂히는 자리** 다. 🟢 owner 는 이제 **함수 하나** 이고 렌더 주인은 **한 곳** 이다.
   * 🔴 그래서 `<ProductJudgementSummary>` 는 이 트리에 **없다**(아래 상세는 한 줄도
   *    사라지지 않았다 — 요약 «한 블록» 만 자리를 옮겼다).
   */

  return (
    <CollapsibleSection title="Market Intelligence" defaultOpen>
      <div className="space-y-2 text-xs">
        {/* UX 2.2 — 요약에서 [판단 상세보기]로 펼친 경우에만 되돌아갈 길을 둔다.
            ②가 현재 단계일 때는 이 버튼이 없다 — 그때 MI는 접을 수 있는 곁가지가
            아니라 그 단계에서 해야 할 일 자체다. */}
        {onCloseDetail && (
          <button
            type="button"
            onClick={onCloseDetail}
            className="rounded-md border border-border px-2 py-1 text-[11px] text-text-secondary hover:bg-background"
          >
            ▴ 판단 요약으로 접기
          </button>
        )}
        {/* ── MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — 맨 위는 상품이다 ──
            이 화면이 답하는 모든 숫자는 **한 상품**에 대한 것이고, 그 상품이
            무엇인지는 판정보다 먼저 서 있어야 한다. 아래로 내려가면 판매처가
            여러 줄 서는 목록이 둘(🌎 글로벌 시장 · 동일상품 판매처) 나오는데,
            기준 상품이 그 목록보다 아래에 있으면 어느 줄이 원본인지 화면이
            말하지 못한다.

            여기 적히는 주소는 **셀러가 등록한 그 URL 그대로**다. 매칭으로 찾아낸
            동일상품(🟢)이 아무리 확실해도 그 후보의 주소가 이 자리에 오는 일은
            없다 — buildOriginProductLink는 후보 목록을 인자로 받을 수조차 없다
            (origin-product.ts). */}
        <OriginProductLine link={originProduct} />
        {/* MI-UX-FINAL-REVIEW(CEO 지시, 2026-09-12) — 여기 있던 분석 기준 시장
            배너(테두리 두른 두 줄: "분석 기준 시장 🇰🇷 대한민국" + "판매 판단은
            한국 시장을 기준으로 합니다")를 「왜 이렇게 판단했나요?」 안으로
            내렸다. 같은 사실을 바로 아래 판정 카드의 첫 줄이 이미 말하고 있어서
            (🇰🇷 대한민국 시장 기준), 화면이 열리자마자 같은 문장을 두 번 읽게
            된다. 판단의 **기준**은 판단 숫자가 아니라 그 숫자의 근거다. */}

        {/* MI-FLOW-2 — 빈 상태를 세 가지로 구분한다. 여기는 그중 "판단 불가":
            가격 근거가 하나도 없어서 아직 아무 말도 할 수 없는 상태다.
            "비추천"이 아니다 — 나쁘다고 말하지 않는다. */}
        {!hasAnyData && (
          <div
            id={MARKET_VERDICT_ANCHOR_ID}
            className="scroll-mt-4 rounded-md border border-border bg-background p-3"
          >
            <p className="text-[11px] text-text-tertiary">
              {KR_TARGET_MARKET.flag} {KR_TARGET_MARKET.label} 시장 기준
            </p>
            <p className="mt-1 text-base font-semibold text-text-secondary">
              {miEmptyState("UNJUDGEABLE").chip}
            </p>
            <p className="mt-1 text-[11px] text-text-secondary">
              아직 확인된 가격이 없습니다 — 원본 사이트와 등록된 국내 편집샵에서 가격을 조회하면 판단을 시작합니다
              (몇 초 걸릴 수 있습니다).
            </p>
          </div>
        )}

        {/* P-8 STEP 2/3/4(대표님 지시, 2026-08-30) — "화면 최상단에 대표 판단
            1개만 둔다." 이전에는 이 카드가 unifiedDecision이 없으면(=판매가
            미확정, 현재 프로덕션 대부분) "판단 불가" 헤드라인 아래에 곧바로
            sellability.reason의 GREEN 문구("가격 경쟁력이 있습니다")를 붙여서
            보여줬다 — 헤드라인과 본문이 반대 뉘앙스인 모순이었다(실측:
            Pepe Shoes, Bruno Cut Out Sandals). representativeVerdict(서버가
            unifiedDecision/sellability 중 더 신뢰할 수 있는 쪽을 골라 이미
            압축해 낸 값)를 그대로 헤드라인으로 쓰고, "판단 근거"는 그
            결론과 같은 방향의 사실만 나열한다 — 새 판정을 만들지 않는다. */}
        {hasAnyData && (
          <div
            id={MARKET_VERDICT_ANCHOR_ID}
            className={`scroll-mt-4 rounded-md border p-3 ${SELLER_FACING_VERDICT_STYLE[sellerDecision.finalVerdict]}`}
          >
            {/* MI-FLOW-2(CEO 지시, 2026-09-11) — 이 카드 하나가 3초 안에 세 가지에
                답해야 한다: ① 팔 만한가(판정) ② 왜 그런가(핵심 숫자·판단 근거)
                ③ 다음에 뭘 하나(행동 한 줄 + CTA). 그 순서대로만 쌓고, 나머지는
                전부 "왜 이렇게 판단했나요?" 하나로 접는다 — 기존에는 같은 판정이
                이 카드와 "📊 국내 시장 신호" 카드에 두 번 떠 있었고, 근거는
                국내 가격 목록·기회·레이더 사이에 흩어져 있었다. 지운 정보는
                없다(전부 아래 상세로 내려갔다). 판정/계산은 서버 값 그대로다. */}
            {/* P-19-B Sprint 8(CPO 지시, 2026-09-02) — 헤드라인 아이콘/타이틀/박스
                색은 3단계(sellerFacingVerdict)만 쓴다. 내부 5단계 코드/용어는
                화면 어디에도 노출하지 않는다 — 아래 설명 문장(description)만
                기존 representativeVerdict 값을 그대로 재사용한다.
                P-31 — 헤드라인은 sellerDecision.finalVerdict 하나만 본다.
                finalVerdict는 sellerFacingVerdict를 시장 신호로 강등만 한
                값이므로(승격 없음) 두 값이 서로 다른 결론을 낼 수 없다 —
                화면에 상반된 판정이 둘 뜨는 것을 구조로 막는다. */}
            <p className="text-[11px] opacity-70">
              {KR_TARGET_MARKET.flag} {KR_TARGET_MARKET.label} 시장 기준
            </p>
            <p className="mt-0.5 text-lg font-bold">
              {FINAL_VERDICT_COPY[sellerDecision.finalVerdict].icon} {FINAL_VERDICT_COPY[sellerDecision.finalVerdict].title}
            </p>
            {/* MI-POLISH-2(CEO 지시, 2026-09-12) — 판정 아래는 곧바로 ①이다.
                여기 있던 축 세 줄(MiVerdictAxes)을 뺀다. 그 세 줄은 "얼마에 팔
                만한가"의 답이 아니라 **그 답의 근거**이고, 같은 네 축이 아래
                「왜 이렇게 판단했나요?」 안에 사유까지 달고 이미 서 있었다 —
                본문에 남겨 두면 같은 축이 한 화면에 두 벌이 되고, 첫 화면은
                판정 하나를 말하려고 네 줄을 쓴다. 정보 이동이지 삭제가 아니다
                (MiAxisStars가 네 축 전부를 상세에서 그대로 보여준다).

                MI-TEXT-1에서 이 자리로 올라왔던 representativeVerdict.description
                두 문장은 그때 그대로 상세의 첫 줄에 있다. */}

            {/* 가격 계층 ①~④ — UX 2.3(CEO 지시, 2026-09-11).
                여기 있던 "핵심 숫자" 4칸 표(원본 판매가격 / 한국 시장 가격 /
                착지원가 / 예상 마진)를 걷어낸다. 네 숫자가 같은 크기·같은 모양의
                칸에 나란히 있어서, 서로 무슨 관계인지(무엇을 더하면 무엇이 되고
                무엇에서 무엇을 빼면 무엇이 남는지)가 화면에서 전혀 읽히지 않았다.
                게다가 그중 둘("한국 시장 가격"과 원본 판매자의 한국 표시가)이
                같은 이름을 쓰고 있었다.

                대신 수익성 사슬(원본가격 → 환산 → 국제배송 → 착지원가 → 내
                판매가 → 예상 수익·마진)과 시장 맥락을 서로 독립된 축으로 둔다 —
                한쪽이 비어도 다른 쪽은 그대로 계산된 채 남는다. "국내 비교 불가"가
                "수익성 계산 불가"로 읽히던 것이 그 지시가 고치라고 한 화면이다.

                UX 2.4(CEO 지시, 2026-09-11) — 그 두 축을 **네 그룹**으로 펴고
                읽는 순서를 화면 순서로 못박는다.

                UX 2.4.1(CEO 지시, 2026-09-11) — 그 순서를 한 칸 더 민다:
                판단 → ① 원본 → ② 글로벌 시장 → ③ 한국 경쟁 → ④ 수익성 → ⑤ 근거.

                UX 2.4에서는 ④(수익성 사슬)가 맨 앞이었고, 사슬의 첫 줄이 실측
                관측 때문에 원화로 접혀 있어서 화면이 "원본 판매자 한국 표시가
                ₩104,600"으로 열렸다. 셀러가 URL을 붙여넣고 묻는 첫 질문은
                "이 상품이 원래 얼마지?"인데, 답이 원화로 나오니 되돌아오는
                질문이 "원본가격이 왜 한국 돈이지?"였다.

                그래서 ①을 따로 세워 원본 통화로 먼저 답하고, 수익성(얼마 남나)은
                시장을 다 본 다음에 온다 — "얼마인가"와 "얼마 남는가"는 다른
                질문이고, 뒤엣것은 앞엣것 없이는 읽히지 않는다.

                MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — 그 사이에 있던 두 블록 중
                하나가 본문에서 내려간다. 남는 순서는 셋이다:
                판단 → ① 원본 → ② 한국 경쟁 → ③ 수익성 → ④ 근거.

                판매자 글로벌 시장(옛 ②)은 매입처를 고를 때의 사실이지 "팔
                만한가"의 답이 아니다. 카드로 서 있는 동안 그 값은 판단에 필요한
                숫자와 같은 무게로 읽혔고, 그렇게 본문이 한 줄씩 길어지면서 MI는
                판단 화면이 아니라 가격 계산 설명 화면이 되어갔다. 사실은 그대로
                두고 층만 내린다 — ① 아래 ⓘ 한 줄, 펼치면 시장별 원자료.

                한국 경쟁(옛 ③, 이제 ②)은 비교할 국내 상품이 없으면 블록 자체가
                없다. 빈 칸 두 개짜리 카드는 정보가 아니라 질문이기 때문이다.

                MI-POLISH-2(CEO 지시, 2026-09-12) — 본문에 남는 것은 이 셋이
                전부다. ④ 판단 근거가 「왜 이렇게 판단했나요?」 안으로 내려가면서
                본문의 읽는 순서는 판정 → ① → ② → ③에서 끝난다. 번호를 다시
                매기지 않는 이유는 ④가 사라진 것이 아니라 층이 바뀐 것이기
                때문이다 — 제목의 번호는 여전히 "몇 번째로 읽는가"를 말한다.

                숫자는 전부 서버 값 그대로다(새 계산 없음). */}
            <div className="mt-2.5 space-y-2">
              {/* ① 원본 상품 — 원본 통화가 먼저고, 원화는 그 아래 환산이다.
                  이 블록에는 한국에서 관측된 어떤 값도 들어오지 않는다.

                  MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — 판매자 글로벌 시장이 이
                  블록 **아래 한 줄**로 붙는다. 그 값들은 같은 판매처가 시장마다
                  받는 값이라 원본 상품의 사실에 속하지만, 판단("팔 만한가")의
                  답은 아니다 — 그래서 카드가 아니라 ⓘ 한 줄이고, 시장별 원자료는
                  펼쳤을 때만 나온다. 두 builder의 분리는 그대로다(글로벌 카드는
                  국내 비교상품을 입력으로 받을 수 없다). */}
              <div>
                <OriginalPriceView headline={originalPrice} />
                <div className="mt-1">
                  <GlobalMarketHint
                    card={globalMarketCard}
                    summaryLine={globalMarketSummaryLine(globalMarketCard)}
                    open={showGlobalMarketDetail}
                    onToggle={() => setShowGlobalMarketDetail((v) => !v)}
                  />
                </div>
              </div>

              {/* ── MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — 동일상품 판매처 ──
                  바로 위 🌎 글로벌 시장은 **한 판매처의 여러 나라**이고, 이
                  카드는 **여러 판매처의 같은 상품**이다. 둘을 나란히 두되 절대
                  합치지 않는다: 앞쪽의 동일성은 구성으로 참인 불변식이고
                  (같은 페이지, 시장 코드만 바꿈) 뒤쪽의 동일성은 판정의 결과다.

                  이 카드에 서는 것은 🟢 동일상품으로 확정된 관측뿐이다. 🟡/⚪가
                  넘어올 수 있는 인자가 buildSameProductSellersCard에 없다. */}
              <SameProductSellersView card={sameProductSellers} />

              {/* ── MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 시장 두 칸 ───────
                  셀러가 묻는 순서는 넷이다:
                    원본 €50 → 🇰🇷 한국에서 얼마에 팔리나 → 🌎 해외에서는 →
                    💰 내가 얼마에 팔면 되나
                  네 번의 단순화를 거치며 가운데 두 칸이 ② 단계의 베타 패널로
                  내려갔고, 그 결과 판정은 근거 없이 내려온 숫자로 읽혔다.
                  여기서 되돌리되 **요약으로만** 되돌린다 — 예전의 전체 표가
                  아니라 대표 숫자 하나 · 근거의 두께와 등급 한 줄 · 드릴다운
                  하나다. 원자료는 여전히 아래 패널 한 벌뿐이라, 같은 시장
                  사실이 한 화면에 두 번 서지 않는다.

                  두 블록을 절대 합치지 않는 이유는 답하는 질문이 다르기
                  때문이다(market-evidence.ts) — 하나의 숫자로 접으면 둘 중
                  아무것도 답하지 못한다. 그래서 두 요약을 만드는 함수는 서로의
                  결과를 인자로 받을 수조차 없다.

                  MI-POLISH-2의 "게이트는 뷰 안에 있다"는 규칙은 그대로다.
                  바뀐 것은 게이트가 고르는 결과뿐이다: 비교상품이 0건이면
                  블록이 사라지는 것이 아니라 빈 상태 칩이 선다(CEO 지시 ③ —
                  숫자도 범위도 지어내지 않는다). */}
              {/**
               * ══════════════════════════════════════════════════════════════
               * 🔴🔴🔴 WU-141-R3 C-3 — **판정 카드는 시장 «가격» 의 owner 가 아니다**
               * ══════════════════════════════════════════════════════════════
               *
               * 🔴 CPO: 「판정 카드가 **국내/해외 가격 · 시장 가격 · 판매처 수** 를
               *    다시 출력하지 않는다」. 🟢 그래서 여기 있던 두 요약
               *    (`<MarketComparisonView>` 🇰🇷 · `<OverseasMarketEvidenceView>` 🌎)이
               *    **빠졌다**. 그 둘이 `figure`(₩/£ 숫자) · 등급 칩 ·
               *    `scopeLabel`(「판매처 N곳 · M개 국가」)을 냈다.
               *
               * 🔴🔴 **이것은 2026-09-12 CEO 지시(MI-MARKET-EVIDENCE-1 「시장 두 칸」)를
               *    되돌리는 변경이다 — 숨기지 않는다.** 그 지시의 근거는 「두 칸이 ② 단계
               *    베타 패널로 내려가서 **판정이 근거 없이 내려온 숫자로 읽혔다**」였다.
               * 🟢 그 실패 조건은 사라졌다 — WU-140-R1 이 「📊 시장 판매 판단」을 이 패널
               *    **위**(격자 밖 최상단)로 올렸다. 근거가 ② 로 «내려간» 것이 아니라
               *    판정보다 **먼저** 온다 ⟹ 같은 숫자를 카드가 두 번 말할 이유가 없다.
               *    🔴 CPO 가 그 충돌을 알고 승인했다(WU-141-R3).
               *
               * 🔴 **삭제가 아니다** — `buildDomesticMarketEvidence` ·
               *    `buildOverseasMarketEvidence` · `domesticCompetition` · 서버 집계는
               *    **그대로** 다. 바뀐 것은 **seller-facing 표시 owner 하나** 다.
               * 🟢 판정 카드가 계속 담당하는 것 — 판매 가능성 · 마진/수익성 · 상품 상태 ·
               *    MI 종합 판단(정성 문구). 🔴 담당하지 않는 것 — 가격 숫자 · 판매처 수.
               * 🔴 재고 단서(`stockCounts`) 문장도 그 가격 숲자에 붙은 것이라 같이 내려갔다 —
               *    재고 세 상태는 「📊 시장 판매 판단」의 판매처 표가 이미 말한다.
               */}

              {/* ③ 수익성 — 착지원가 → 내 판매가격 → 예상 수익 → 예상 마진,
                  그리고 판정 한 줄. 네 줄이 답하는 것은 "내 원가 기준 얼마에
                  팔면 수익이 나는가" 하나다.

                  MI/PRICE-1(CEO 지시, 2026-09-12) — 여기가 "왜 143,500원인가"에
                  답하는 자리가 됐다. 예전에는 이 블록 아래 별도의 "가격 계산"
                  카드가 원가·배송비·수수료·마진·권장 판매가격을 처음부터 다시
                  말했고, 셀러 눈에는 같은 가격이 두 번 계산되는 것처럼 보였다.
                  이제 그 사슬은 아래 접힘 **하나** 안에만 있다.

                  MI-SIMPLIFY-1(CPO 지시, 2026-09-12) — 이 블록은 **판정**이지
                  계산서가 아니다. 사슬 아래 있던 dl 한 칸(추천가 + 예상 마진
                  문장 + 참고치 경고 + 추천가 없음 사유)이 조건마다 다른 문장을
                  조립하면서, 결론이어야 할 자리가 설명 문단이 되어 있었다.
                  그 네 갈래를 판정 배지 한 줄로 접는다(mi-market-case.ts).
                  숫자도 문구도 새로 만들지 않는다 — marketCase와 recommendedPrice는
                  서버 값 그대로이고, 지운 설명은 아래 "왜 이렇게 판단했나요?"에
                  그대로 있다. */}
              <div id={PRICE_CALCULATION_ANCHOR_ID} className="scroll-mt-4">
                {/* MI-POLISH-2 — "— 얼마에 사서 얼마 남는가"는 제목의 뜻풀이라
                    title로 내렸다. 세 블록의 제목이 전부 한 줄짜리 명사가 되면
                    본문은 제목 셋과 숫자 몇 개로만 읽힌다. */}
                <p
                  className="mb-1 text-[11px] font-medium text-text-tertiary"
                  title="얼마에 사서 얼마 남는가"
                >
                  {PRICE_SECTION_TITLE.PROFITABILITY}
                </p>
                {/* 판정 배지. CASE A/B/C/D는 여기서 **문구로만** 나온다 —
                    내부 이름이 화면에 닿는 경로가 mi-market-case.ts 한 곳뿐이라
                    "CASE B" 같은 글자가 새어 나갈 자리가 없다. A/B/C의 아이콘과
                    제목은 서버의 SELLER_FACING_COPY 그대로라, 카드 맨 위 헤드라인과
                    같은 어휘를 쓴다(판정 하나에 어휘가 두 벌이 되지 않는다).

                    MI-FINAL-UX-3(CEO 지시, 2026-09-12) — 배지가 숫자들 **위**로
                    올라왔다. 셀러가 이 블록에서 먼저 읽어야 하는 것은 "팔아도
                    되는가"이고, 세 숫자는 그 판정을 확인하는 값이다.

                    같은 줄에 붙어 있던 🏷 두 갈래(최종 추천 판매가 /
                    추천 판매가)도 뺐다. 바로 아래 「권장 판매가」 줄이 상세
                    계산과 같은 값으로 그 자리를 대신한다 — 한 화면에 "이 가격에
                    팔아라"가 둘이면 셀러는 어느 쪽을 등록할지 다시 고른다.
                    시장가 기준 추천(recommendation.recommendedPrice)이 사라진
                    것은 아니다: 되물음 아래 근거 영역의 sellingSummary가
                    "권장 판매가 ₩…으로 등록을 진행하세요"로 그대로 말한다. */}
                <p className="mb-1 text-[11px] font-semibold text-text-primary">
                  {profitVerdict.icon} {profitVerdict.note}
                </p>
                <PriceChainView rows={priceChain} />
                {/* GOLF-01-TAX(CEO 최종 결정, 2026-09-15) — 판매자 원가 사슬이
                    끝난 **바로 아래**, 그러나 그 표 **밖**이다. CEO 원문의 배치
                    그대로이고, 두 칸의 테두리가 다르다는 것이 "이 숫자는 저
                    합계에 들어가지 않는다"는 말을 문구 없이 한다. */}
                {buyerBurden && <BuyerBurdenView block={buyerBurden} />}

                {/* MI/PRICE-1(CEO 지시, 2026-09-12) — ③의 **유일한** 접힘.
                    제품 전체에서 상세 계산이 그려지는 자리가 여기 하나다.

                    MI-SIMPLIFY-1 — 이름 앞에 ⓘ가 붙고 "보기"가 빠졌다. 이 자리가
                    맡는 층이 바뀌었기 때문이다: 본문은 판단에 필요한 숫자, ⓘ는
                    그 숫자의 근거, 펼침은 원자료. title 속성이 그 근거를 한 줄로
                    먼저 말하므로(공식의 모양) 셀러는 펼치지 않고도 "무엇으로
                    만든 값인지"를 안다. 숫자는 적지 않는다 — 적는 순간 그 값은
                    computePriceBreakdown이 낸 값의 사본이 된다.

                    토글이 ③의 맨 아래에 있는 이유: 위 네 줄과 판정이 결론이고,
                    이건 그 결론이 어떻게 나왔는지다. 결론을 근거 아래에 두면
                    카드를 다 읽어야 답이 나온다(PHASE 3.2에서 확인한 순서). */}
                {/**
                 * ══════════════════════════════════════════════════════════════
                 * 🔵🔵🔵 MI-SELLER-RESULT-UX-REFINE-1 C — **이 접힘이 사라졌다.**
                 * ══════════════════════════════════════════════════════════════
                 *
                 * 🔴 여기 있던 「ⓘ 가격 계산 기준」 토글은 **수식과 긴 설명** 을 폈고,
                 *    그것을 보려면 셀러가 화면 아래로 내려가 접힘을 열어야 했다.
                 * 🟢 CPO C — **상품 판단 요약으로 옮기고 «핵심만»** 적는다. 그 자리는
                 *    `judgement-summary.ts` 의 **「가격 계산 기준」 행** 이다
                 *    (`priceBasisLines` — 실제 적용된 기준만 · 수식 0 · 금액 0).
                 * 🔴🔴 **계산은 한 줄도 지우지 않았다** — `priceCalculationDetail` 을 만드는
                 *    `computePriceBreakdown` 경로와 `PRICE_BASIS_TOOLTIP` 문구 owner 는
                 *    **그대로** 다. 지운 것은 **이 화면의 접힘 UI** 하나다.
                 */}
              </div>
            </div>

            {/* MI-STOCK-CLARITY-1의 재고 문장은 UX 2.4.1에서 ② 한국 시장
                경쟁가격 블록 안으로 옮겼다 — 그 문장이 설명하는 숫자가 거기
                있기 때문이다. 사본을 만들지 않았다(집계·문구 그대로 이동). */}
          </div>
        )}

        {/* ── MI-POLISH-2(CEO 지시, 2026-09-12) — 본문의 바닥 한 줄 ─────────────
            본문이 끝나는 곳에는 딱 두 가지만 선다: **되물음 하나**와
            **행동 하나**.

            되물음(「왜 이렇게 판단했나요?」)이 판정 바로 아래가 아니라 여기로
            내려온 이유는 읽는 순서다. 셀러는 판정 → ① 원본 → ② 한국 경쟁 →
            ③ 수익성을 다 읽고 나서야 "정말?"을 묻는다. 버튼이 맨 위에 있으면
            아직 묻지도 않은 질문의 답이 본문 한가운데서 펼쳐진다.

            행동은 하나다. 예전에는 이 자리에 👉 안내 문장 하나, cta.hint 설명
            한 줄, 버튼 하나가 세로로 쌓여 있었다 — 셋 다 같은 곳
            (onRequestPriceReview)으로 데려가면서 화면만 세 줄 길어졌다.
            👉 문장은 「왜 이렇게 판단했나요?」 안으로 내려가고("왜 그것을
            하는가"는 판정의 설명이다), cta.hint는 버튼의 title이 된다
            ("눌렀을 때 무슨 화면이 열리는가"는 그 버튼의 근거다).

            ── MI-UX-FINAL-REVIEW(CEO 지시, 2026-09-12) — 판정 카드 **밖**으로 ──
            이 줄이 카드 안에 있는 동안에는, 판단할 근거가 하나도 없는 상태
            (hasAnyData === false)에서 카드째 사라졌다. 그래서 그때 화면에 남는
            유일한 행동이었던 「🔄 다시 확인」은 접힘에 넣을 수가 없었고, 결국
            본문에 상시 노출된 채로 남았다 — 첫 화면에서 지워야 할 "반복 작업
            상태"가 살아남은 경로가 정확히 이것이다. 되물음을 카드 밖으로 꺼내면
            두 상태가 같은 구조를 갖고, 접힘이 화면 전체에 하나만 남는다. */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowMarketDetail((v) => !v)}
            className="text-left text-[11px] text-primary hover:underline"
          >
            {caret(showMarketDetail)} 왜 이렇게 판단했나요?
          </button>
          {onRequestPriceReview && (
            <button
              type="button"
              onClick={onRequestPriceReview}
              title={verdictCta.hint || undefined}
              className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary-soft"
            >
              {verdictCta.label}
            </button>
          )}
        </div>

        {showMarketDetail && (
          <div className="rounded-md border border-border bg-background p-3 text-text-secondary">
            {/* ── MI-UX-FINAL-4(CEO 지시, 2026-09-13) — 되물음은 **판단 보조**다 ──
                여기 있던 것은 스무 덩어리였다: 판정 설명 두 문장 · 👉 행동 ·
                상세 계산 dl · 왜 이 판정인가 목록 · 아직 확인되지 않은 비용 ·
                시장 신호 3종 · 종합 시장 상태 · 전략 가이드 · 판단 근거
                체크리스트 · 시장 판단 요인표 · 국내 비교상품 원자료 표 ·
                동일상품 근거(매칭 알고리즘 설명) · 상표권 안내 두 문단 ·
                분석 기준 시장 배너 · 시장 가격 비교 원본 보기 · 레이더.

                네 번의 단순화가 전부 "한 층 더 아래로"였고, 그때마다 이 자리가
                받는 덩어리 수는 그대로였다. 층을 내리는 것은 줄이는 것이 아니다.

                이번에 이 자리가 답하는 질문은 하나다: **팔까, 말까.** 그래서
                모양도 하나다 — 왼쪽에 근거 네 축의 모양(레이더), 오른쪽에 판정
                한 줄과 그 판정을 떠받치는 세 줄, 그리고 화살표 결론 한 줄.

                판정도 계산도 여기서 새로 하지 않는다 — 수익성 배지와 **같은
                입력**(marketCase)을 문장으로 옮기고(mi-verdict-copy.ts), 레이더는
                computeRadar()가 낸 결과를 그리기만 한다. */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {/* 왼쪽 — 근거 네 축의 모양. 등급이 매겨진 축이 하나도 없으면
                  그림을 지어내지 않는다(그때는 오른쪽 다섯 줄만 선다). */}
              {radar.scoredCount > 0 && (
                <div className="min-w-[200px] flex-1 basis-[260px]">
                  {/* 축 목록은 여기 붙이지 않는다 — 같은 네 축의 낱말은 아래
                      「판단 근거 자세히 보기」 한 곳에만 산다. */}
                  <MiRadar radar={radar} withAxisList={false} />
                </div>
              )}
              {/* 오른쪽 — 판정 한 줄 · 사실 세 줄 · 결론 한 줄. */}
              <div className="min-w-[200px] flex-1 basis-[260px] space-y-1">
                <p
                  className={`text-sm font-bold ${
                    hasAnyData ? SELLER_FACING_VERDICT_TEXT[sellerDecision.finalVerdict] : "text-text-secondary"
                  }`}
                >
                  {hasAnyData
                    ? `${FINAL_VERDICT_COPY[sellerDecision.finalVerdict].icon} ${FINAL_VERDICT_COPY[sellerDecision.finalVerdict].title}`
                    : miEmptyState("UNJUDGEABLE").chip}
                </p>
                <ul className="space-y-0.5">
                  {verdictExplanation.slice(0, -1).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {/* 마지막 줄은 언제나 "그래서 어떻게 하라"다 — 결론이라 한 단계 위다. */}
                <p className="font-medium text-text-primary">{verdictExplanation[verdictExplanation.length - 1]}</p>
              </div>
            </div>

            {/* 네 축의 **낱말**. 그림 옆이 아니라 한 단계 아래에 두는 이유는
                "팔까 말까"에 답하는 데 필요하지 않기 때문이다 — 필요해지는
                순간은 셀러가 "어느 축이 발목을 잡았지?"를 물을 때다. */}
            <button
              type="button"
              onClick={() => setShowMarketEvidence((v) => !v)}
              className="mt-2 block text-left text-[11px] text-primary hover:underline"
            >
              {caret(showMarketEvidence)} {MI_VERDICT_EVIDENCE_TOGGLE_LABEL}
            </button>
            {showMarketEvidence && (
              <ul className="mt-1.5 space-y-1 border-t border-border pt-2">
                {buildMiVerdictEvidence(radar).map((row) => (
                  <li key={row.key} className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span className={row.scored ? "text-text-secondary" : "text-text-tertiary"}>{row.title}</span>
                    <span className={`text-right ${row.scored ? "font-medium text-text-primary" : "text-text-tertiary"}`}>
                      {row.detail}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/* MI-COLLECTION-GUARD-1(CEO 지시, 2026-09-13) — 수집을 다시 돌리는
                **명시적 행동**. 이 버튼이 남아 있는 이유는 UX가 아니라 계약이다:
                화면 이동·탭·접힘은 수집을 부르지 못하므로, 셀러가 "지금 다시
                확인하겠다"고 말할 수 있는 통로가 화면에 반드시 하나 있어야 한다.
                없으면 재수집을 막은 것이 아니라 재수집을 없앤 것이 된다. */}
            {/* 🔴🔴 WU-024 — **Registry 밖 후보의 생산자.** 등록된 판매처 목록 안에서만
                뒤지는 기존 검색으로는 영구히 닿지 못하는 판매처가 있고(GT 로 확인된 5곳),
                그 후보를 이 칸이 **이번 확인에만** 공급한다.
                🔴 등록부에 추가하지 않는다 · 저장하지 않는다 · AI 를 부르지 않는다.
                🔴 「동일상품인가」는 셀러가 아니라 **기존 MI 가 페이지를 열어** 판정한다. */}
            {/* 🔴🔴 WU-091 §5 — **보조 기능으로 내렸다.** 기본은 «접힘» 이다.
                자동 탐색 결과가 먼저 보이고, 정말 필요할 때만 펼친다.
                🔴 기능/배선/검증은 **한 줄도 바꾸지 않았다** — 감싸고 이름만 바꿨다. */}
            {/**
             * 🔴🔴 WU-130 ③(CPO 확정 2026-10-20) — **셀러 경로에서 «숨긴다». 지우지 않는다.**
             *
             * 제품의 한 문장은 「URL 하나 넣으면 **우리가** 찾아준다」다. 그런데 이 칸이
             * 화면에 있는 동안은 셀러가 **자기가 찾아와야 하는 것** 으로 읽는다(CEO 피드백).
             * 🟢 이제 국내(`searchDomesticShops`)와 해외(`collectOverseasAutoPool`)가
             *    **둘 다 자동으로** 돌므로 이 칸은 제품 경로에서 필요하지 않다.
             *
             * 🔴 **완전 삭제하지 않는다**(CPO 조건 ③) — 파서(`extractCandidateUrlsFromAiAnswer`) ·
             *    풀(`collectUrlCandidatePool`) · API 경계(`candidateUrls`) · 상태 · 배선은
             *    **한 줄도 지우지 않았다**. 지우면 이후 MI 검증이 불편해진다.
             * 🟢 켜는 법 — 빌드 환경변수 `NEXT_PUBLIC_MI_SUPPLIED_URL_INPUT=true`.
             */}
            {isSuppliedUrlInputVisible() && (
              <details data-testid="wu091-supplied-url" className="mt-3">
                <summary
                  data-testid="wu091-supplied-url-summary"
                  className="cursor-pointer text-[11px] font-medium text-text-secondary"
                >
                  {SUPPLIED_URL_INPUT_SUMMARY}
                </summary>

                <p className="mt-0.5 text-[11px] text-text-tertiary">
                  {SUPPLIED_URL_INPUT_NOTICE}
                </p>
                <textarea
                  id="wu024-candidate-urls"
                  aria-label={SUPPLIED_URL_INPUT_SUMMARY}
                  data-testid="wu024-candidate-urls"
                  value={candidateUrlsText}
                  onChange={(e) => onCandidateUrlsChange?.(e.target.value)}
                  disabled={rechecking}
                  rows={4}
                  placeholder="AI 답변을 그대로 붙여넣으세요 — 링크만 자동으로 골라냅니다"
                  className="mt-1 w-full rounded-md border border-border bg-surface/40 p-1.5 text-[11px] text-text-primary placeholder:text-text-tertiary disabled:opacity-50"
                />
              </details>
            )}
            <div className="mt-2 flex items-center justify-end">
              <button
                type="button"
                onClick={onRecheck}
                disabled={rechecking}
                className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-text-secondary hover:bg-surface disabled:opacity-50"
              >
                {rechecking ? "확인 중..." : "🔄 다시 분석"}
              </button>
            </div>
            {recheckResult && (
              <p className="mt-1 text-right text-[11px] text-text-secondary">
                {recheckResult.icon} {recheckResult.message}
              </p>
            )}
          </div>
        )}
        {/*
          ══════════════════════════════════════════════════════════════════════
          🔵🔵🔵 **취급 제외 브랜드 — 접힘 «밖» 에 선다**(CEO 결정 2026-11-07 · CPO §3)
          ══════════════════════════════════════════════════════════════════════
          🔴 접힘 «안» 에 두면 셀러가 펼치지 않는 한 **「아무 일도 없었다」로 보인다** —
             그러면 이 안내를 붙인 이유가 사라진다(WU-029 가 같은 이유로 결과를 꺼냈다).
          🔴 그리고 「후보를 찾지 못했습니다」·「검색 결과 없음」·「상품 매칭 실패」와
             **같은 말로 적지 않는다** — 검색을 **시도하지 않았다**(CPO 가 문구를 고정했다).
          🟢 문구의 owner 는 `EXCLUDED_BRAND_NOTICE` 하나이고 서버가 그대로 실어 보낸다.
        */}
        {brandExcludedNotice && (
          <p
            data-testid="brand-excluded-notice"
            className="mt-2 rounded-md border border-border-subtle bg-surface-subtle px-3 py-2 text-[12px] text-text-secondary"
          >
            {brandExcludedNotice}
          </p>
        )}
        {/*
          ══════════════════════════════════════════════════════════════════════
          🔴🔴 WU-029 — **결과는 접힘 «밖» 에 선다.**
          ══════════════════════════════════════════════════════════════════════
          여기 있던 두 구역은 「왜 이렇게 판단했나요?」(`showMarketDetail`) **안**에
          있었다. 그래서 셀러가 **자기가 넣은 URL 의 결과** 를 보려면 되물음을 펼쳐야
          했다 — Production 화면 검토에서 CPO 가 지적한 그 자리다(§6: 「이 정보를
          찾기 위해 긴 페이지를 내려가야 하지 않도록」).

          🔴 **입력칸은 되물음 «안» 에 그대로 둔다.** 입력은 «행동» 이고 결과는
             «결론» 이다. 입력까지 올리면 기본 화면이 길어져 이 파일이 지켜 온
             첫 화면 계약(product-tab-first-screen 18건)을 깨뜨린다.
          🟢 그리고 후보가 없으면 두 구역 모두 **아무것도 렌더하지 않는다** —
             기본 화면은 한 픽셀도 바뀌지 않는다(그 성질은 컴포넌트가 보장한다).
        */}
        <TransientCandidateSections web={geminiEvidence} supplied={urlCandidateEvidence} overseasAuto={overseasAutoEvidence} reviewedSame={reviewedSameEvidence} domesticListing={domesticListingEvidence} webSearch={webSearchEvidence} weak={weakCandidateEvidence} notice={urlCandidateNotice} overseasReference={overseasReference} domesticReference={domesticReference} domesticReview={domesticReview} onDomesticReview={handleDomesticReview} reviewSaveState={reviewSaveState} reviewHistory={reviewHistory} originImageUrl={originImageUrl} originTitle={originTitle} />
        {/* 🔵🔵 IDENTITY-EVIDENCE-API-UI-1 — 근거 대조는 후보 구역 «뒤» 에 둔다(후보 목록 계약 불변). */}
        {/* 🔴 SELLER-COMPARISON-UI-1 ① — 기본 **숨김**. 🟢 flag 로 내부 검토에서 그대로 돌아온다. */}
        {isIdentityEvidenceVisibleToSeller() ? <IdentityEvidencePanel identityEvidence={identityEvidence} /> : null}
      </div>
    </CollapsibleSection>
  );
}
