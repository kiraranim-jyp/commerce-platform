import type { ErrorCode, PlatformId } from "@commerce/shared";

/**
 * 사용자 화면에는 STATUS_LABELS로 번역해서 보여준다(예: DRAFT → "상품 준비 중").
 * DRAFT/READY는 저장된 값이 아니라 매 렌더마다 validation 결과로 파생시킨다 —
 * "필수 정보가 다 채워졌다"와 "사용자가 실제로 등록을 눌렀다"를 구분해야 하므로,
 * READY는 상태를 실제로 커밋하지 않고 화면 표시에만 쓴다(카테고리의
 * RECOMMENDED와 같은 패턴).
 */
export type ListingStatus =
  | "DRAFT"
  | "READY"
  | "USER_CONFIRMED"
  | "SUBMITTING"
  | "SUBMITTED"
  | "FAILED"
  /** N-3.50 STEP7(CPO 지시: "POST 응답을 받지 못했다고 FAILED로 단정하면
   * 중복 등록 위험이 있다") — 네이버 서버로 실제 POST는 보냈지만 응답을
   * 받지 못한 경우(타임아웃/네트워크 오류) 전용 상태다. 이 상태는 "재시도해도
   * 안전하다"는 뜻이 아니라 "먼저 실제 생성 여부를 확인해야 한다"는 뜻이다
   * — FAILED와 구분해야 UI/운영자가 무심코 재시도해서 중복 상품을 만드는 걸
   * 막을 수 있다. */
  | "UNKNOWN";

/**
 * DRY_RUN: 실제 등록하지 않고 payload만 만들고 validation을 통과하는지 확인한다.
 * PREVIEW: DRY_RUN과 비슷하지만 상태를 SUBMITTED로 만들지 않고 READY로 멈춘다 —
 *   "등록될 데이터를 미리 보여주기만" 할 때 쓴다.
 * LIVE: 실제 플랫폼에 등록한다. 쿠팡은 서버 API 라우트(/api/coupang/register)로
 *   위임해서 실제로 시도한다 — 이 환경처럼 COUPANG_ACCESS_KEY 등이 없으면
 *   NOT_CONFIGURED로 막히고, 있으면 실제 쿠팡 Open API를 호출한다.
 */
export type ExecutionMode = "DRY_RUN" | "PREVIEW" | "LIVE";

/** 실패 원인을 사용자에게 다른 문장/CTA로 보여주기 위한 분류.
 * IMAGE: 대표/추가 이미지가 플랫폼이 요구하는 형식(JPG 등)을 만족하지 못함.
 * COUPANG_API: 쿠팡 서버가 요청은 정상 인증했지만 등록을 거부함(필수 옵션 누락,
 *   카테고리 코드 오류 등) — AUTHENTICATION/CATEGORY/VALIDATION 어디에도 깔끔히
 *   안 들어가는, 쿠팡 응답 메시지를 그대로 보여줘야 하는 나머지 경우들. */
export type ListingErrorStep =
  | "VALIDATION"
  | "CATEGORY"
  | "AUTHENTICATION"
  | "NETWORK"
  | "IMAGE"
  | "COUPANG_API"
  | "NOT_IMPLEMENTED";

/**
 * 플랫폼 LIVE 등록 API에 대한 인증 연결 상태 — "쿠팡 연결 상태" UI 배지용.
 * UNKNOWN: 아직 확인 안 함(탭 진입 전). CHECKING: 확인 요청 중.
 * NOT_CONFIGURED: 서버에 인증 정보(access/secret/vendorId)가 아예 없음 — 이번
 *   세션처럼 LIVE 인증 정보를 안 넣은 로컬/스테이징 환경에서 나오는 정상 상태다.
 * CONNECTED: 인증 정보가 있고 쿠팡이 서명을 정상 수락함.
 * AUTH_FAILED: 인증 정보는 있지만 쿠팡이 서명/키를 거부함(오타, 만료 등).
 */
export type PlatformConnectionStatus =
  | "UNKNOWN"
  | "CHECKING"
  | "NOT_CONFIGURED"
  | "CONNECTED"
  | "AUTH_FAILED";

export interface ListingError {
  step: ListingErrorStep;
  message: string;
  retryable: boolean;
  resolution?: string;
  /** 문의하기/Registration Report에서 쓰는 표준 에러 코드 — step보다 더 세분화된
   * 원인 식별자다. 기존 step 분류를 대체하지 않고 나란히 둔다(하위 호환). */
  code?: ErrorCode;
}

/** 등록 시도 한 단계(인증 확인/설정 확인/카테고리 확인/API 호출 등)의 진행 로그
 * 한 줄 — 어느 단계에서 실패했는지 한눈에 보여주기 위한 용도다. */
export interface RegistrationStepLog {
  step: string;
  status: "success" | "failed" | "skipped";
  message: string;
  timestamp: string;
}

export interface ListingResult {
  status: ListingStatus;
  /** 🔴 TRUST-01F STEP 5 — 등록 가격 게이트가 막았을 때의 사유 코드(예: CONFIRMATION_REQUIRED).
   *  표준 ErrorCode 를 늘리지 않고 별도 칸에 둔다 — 화면이 「가격 확정 필요」를 가려 안내한다. */
  priceGateCode?: string;
  platform: PlatformId;
  mode: ExecutionMode;
  externalProductId?: string;
  externalUrl?: string;
  submittedAt?: string;
  error?: ListingError;
  retryable: boolean;
  /** DRY_RUN/PREVIEW에서 "실제로 등록됐다면 이런 데이터가 갔을 것"을 보여주기 위한 값. */
  payload?: unknown;
  /** 이 시도를 식별하는 고유 ID — 문의하기에 포함해서 서버 로그와 대조할 수 있게 한다. */
  traceId?: string;
  /** LIVE 등록 처리에 걸린 시간(ms) — 서버 라우트가 요청을 받은 시점부터 응답을
   * 만들기 직전까지. Registration Report의 "소요시간"에 쓴다. */
  durationMs?: number;
  /** 인증 확인 → 설정 확인 → 카테고리 확인 → 이미지 확인 → API 호출 → 완료 순서의
   * 단계별 로그 — LIVE 등록에서만 채워진다. */
  steps?: RegistrationStepLog[];
  /** Sprint B(Product Compliance Engine) — "등록됐다"와 별개로 "얼마나 실제
   * 판매/승인 가능한 수준인가"를 보여준다. 지금은 쿠팡만 채운다(coupang/
   * compliance-report.ts의 ComplianceReport) — payload와 같은 이유로 unknown:
   * 플랫폼마다 컴플라이언스 항목이 다를 수 있어 여기서 구체 타입을 강제하지 않는다. */
  complianceReport?: unknown;
  /** P1-1(Brand Resolver) 검증 요구사항 — 원본/정제/적용규칙/신뢰도/Brand Search
   * API 매칭 결과를 등록 이력(registration_attempts)과 관리자 화면에서 볼 수
   * 있게 한다. 지금은 쿠팡만 채운다. */
  brandResolution?: unknown;
  /** P0-1(가격 계산 투명화) — 등록 시점에 실제로 어떤 환율/배송비/수수료율/
   * 마진율로 판매가격이 산출됐는지 스냅샷. 사용자가 나중에 배송비 입력값을
   * 또 바꿀 수 있어(product.priceBreakdown은 계속 바뀜) 등록 순간의 값을
   * 별도로 남겨야 등록 이력에서 "그때 왜 이 가격이었는지" 재구성할 수 있다. */
  priceBreakdown?: unknown;
  /** PHASE 3.2(CPO 확정, 2026-09-11) — "채널 · 최종 등록가격 · 가격 출처 ·
   * 등록 시점". 바로 위 priceBreakdown(당시 상품 가격 **계산** 결과)과
   * 의도적으로 분리한다 — 그쪽에 얹으면 채널이라는 축이 존재하지도 않던
   * 과거 행들의 의미까지 소급해서 바뀐다. brandResolution과 같은 이유로 unknown. */
  channelPriceRecord?: unknown;
  /** Sprint A-2.5(Category Resolver 2.0) — 등록마다 Predict Result/Selected
   * Result/Final Registered/Manual Override 여부/판단 근거를 남겨 Resolver
   * 정확도를 나중에 분석할 수 있게 한다. brandResolution과 같은 이유로 unknown. */
  categoryResolverKpi?: unknown;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * P0-CHANNEL-03 F-10 — **서버가 셀러에게 되묻는 자리.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 서버는 `resolveLifecycle()` 로 RECREATE 라고 «정했지만», 실행하려면 셀러의
   * 동의가 필요하다. 그 상태를 여기에 «구조화해서» 싣는다.
   *
   * 🔴 화면이 error.message 를 문자열로 뒤져서 알아내게 하지 않는다. 문구가
   * 한 글자만 바뀌어도 동의 UI 가 조용히 사라지고, 그러면 셀러는 카테고리를
   * 고칠 방법이 영영 없는 채로 막힌다 — 그런 종류의 결합을 만들지 않는다.
   *
   * 🔴 이 값이 있다고 해서 «무언가 실패한 것이 아니다». 채널에 아무것도 보내지
   * 않았고(외부 API 0회), 셀러가 답하면 이어서 할 수 있는 상태다.
   */
  needsConfirmation?: {
    /**
     * P0-CHANNEL-03 F-12 — UPDATE 가 늘었다.
     *
     * 🔴 RECREATE 는 「상품이 하나 더 생긴다」를 묻고, UPDATE 는 「전체를
     * 교체한다」를 묻는다. 네이버 수정은 PATCH 가 아니라 «전체 교체» 라,
     * 무엇이 바뀌고 무엇이 유지되는지 보여주지 않고 보내면 그 자체가 사고다.
     */
    operation: "UPDATE" | "RECREATE";
    /** 🔴 지금 나가 있는 외부 상품. «지우지 않는다» — 그대로 남는다. */
    currentExternalProductId: string | null;
    /** resolveLifecycle 이 말한 이유. 화면이 지어내지 않고 그대로 보여준다. */
    reason: string;
    /**
     * P0-CHANNEL-03 F-12 — PUT 직전 보고서.
     *
     * 🔴 화면이 «다시 계산하지 않는다». 서버가 실제로 보낼 payload 를 놓고
     * 만든 값을 그대로 싣는다 — 미리보기와 실제가 갈라질 수 있는 길을 만들지
     * 않는다(별도 dry-run 구현을 두지 않은 이유이기도 하다).
     */
    diff?: {
      /** 바뀌는 칸. CHANGED · MISSING · ADDED. */
      changed: { label: string; from?: string; to?: string; verdict: string }[];
      /** 🔴 «값이 같음을 확인한» 칸. 아래 둘과 보장의 종류가 다르다. */
      unchanged: string[];
      /**
       * 🔴 값은 대조하지 못했지만 «사라지지는 않는다» 고 확인된 축.
       * detectUpdateDataLoss 의 6축이 지키는 것이고, 「같다」는 뜻이 아니다.
       * 그 둘을 한 줄에 섞어 「유지됨」이라고 적으면 확인하지 않은 것을
       * 확인했다고 말하는 것이 된다.
       */
      lossChecked: string[];
      /** 🔴 아예 «보지 못한» 축. 이유와 함께. */
      notCompared: { label: string; reason?: string }[];
      /** 데이터 손실 검사 결과. BLOCKED 면 PUT 자체를 하지 않는다. */
      dataLossCheck: "PASS" | "BLOCKED";
      /** BLOCKED 일 때 무엇이 사라지는지. */
      dataLossRisks?: { label: string; field: string }[];
      /** 카테고리는 lifecycle 이 다른 축이라 따로 적는다. */
      category: "SAME" | "CHANGED" | "UNKNOWN";
    };
  };

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * A-IMPLEMENT(CPO 승인, 2026-10-08) — **「이미 등록됨」 다음에 갈 곳.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * Production 실측(JOB-261008-003): 중복은 정확히 막혔는데 그 뒤가 막다른
   * 길이었다 — 수정도 등록도 못 했다. 그런데 기존 연결은 형제 snapshot 에
   * 매달린 채 DB 에 «있었다»(smartstore 13737210648).
   *
   * 🔴 위 `needsConfirmation` 과 섞지 않는다. 그쪽은 서버가 할 일을 «정한 뒤»
   *    동의를 묻는 자리다. 여기는 **아직 연결조차 없어서 할 일을 정할 수 없는**
   *    상태다 — 셀러가 먼저 연결해야 lifecycle 판정 자체가 가능해진다.
   * 🔴 이 값이 있어도 CREATE 는 열리지 않는다. 채널에 아무것도 보내지 않았다.
   * 🔴 화면이 error.message 를 문자열로 뒤지게 하지 않는다(F-10 과 같은 이유).
   */
  existingRegistration?: {
    /** 🔴 후보가 «정확히 하나» 일 때만 FOUND. 하나를 골라 주지 않는다. */
    kind: "EXISTING_CONNECTION_FOUND" | "NEEDS_RECONCILIATION";
    /** NEEDS_RECONCILIATION 의 사유. 화면이 다르게 말해야 한다. */
    reason?: "NO_CANDIDATE" | "MULTIPLE_CANDIDATES" | "UNKNOWN";
    /** FOUND 일 때 그 외부 상품번호. 🔴 이 작업에서 «잇는» 번호가 아니다. */
    externalProductId?: string;
    /**
     * 🔴 FOUND 일 때 **이동할 기존 작업**(CPO 결정 ㉮). 화면은 이 값으로 링크를
     *    만든다. 연결을 옮기는 것이 아니다 — 그쪽은 이미 연결을 갖고 있다.
     */
    siblingJobKey?: string | null;
    siblingSnapshotId?: string;
    /** 그 연결의 기록된 상태. 🔴 기본 UNKNOWN — 외부 상태를 조회하지 않는다. */
    status?: string;
    /** MULTIPLE_CANDIDATES 일 때 후보 번호 전부. */
    candidates?: string[];
  };
}

/** PM 스펙의 VALID/WARNING/ERROR — ListingModel.validations의 PASS/WARNING/ERROR와
 * 이름만 다르고 의미는 같다(VALID=PASS). 새 이름을 쓰는 이유는 이 리포트가
 * "등록 준비도"라는 사용자용 화면 개념이라 marketplace의 내부 validation 결과와
 * 섞이지 않도록 구분하기 위해서다. */
export type ReadinessFieldStatus = "VALID" | "WARNING" | "ERROR";

export interface ReadinessField {
  field: string;
  label: string;
  status: ReadinessFieldStatus;
  message?: string;
  /** WARNING/ERROR일 때 보여줄 CTA 문구 — 예: "원산지 입력". */
  resolution?: string;
}

export interface ReadinessReport {
  fields: ReadinessField[];
  /** 0~100. VALID=1, WARNING=0.5, ERROR=0으로 평균 낸 값. */
  score: number;
  requiredTotal: number;
  requiredPassed: number;
  warningCount: number;
  errorCount: number;
}

/**
 * 등록 시도 이력 한 건 — 이번 Mission은 세션(브라우저 탭) 안에서만 들고 있는다.
 * 실제 DB 영속화는 범위 밖이다("이력을 저장할 수 있는 구조를 만든다"까지가
 * 요구사항이지, 새로고침 후에도 남아있어야 한다는 요구는 아니다).
 */
export interface RegistrationHistoryEntry {
  productName: string;
  platform: PlatformId;
  executedAt: string;
  mode: ExecutionMode;
  result: ListingResult;
  /** 같은 상품을 같은 플랫폼에 중복 LIVE 등록하지 않기 위한 키(productHash+platform
   * 대신 sourceUrl+platform으로 충분하다 — 세션 안에서만 비교하면 되므로). LIVE
   * 등록을 시도하기 전 이 값으로 기존 성공 이력이 있는지 먼저 확인한다. */
  listingKey?: string;
  /** Sprint A-6(작업4 — 등록 소요시간 측정) — CPO 요구사항: "URL 입력 →
   * 등록완료 총 시간"과 "사용자 입력시간"을 분리해서 측정한다. 둘 다 이
   * 브라우저 세션 안에서 클라이언트가 잰 값이라 근사치다(사용자가 다른 탭을
   * 보다 돌아온 시간 등은 구분 못 함) — 그래도 "AI가 처리하는 시간"과 "사람이
   * 실제로 만지는 시간"을 나눠보는 첫 신호로는 충분하다. */
  timing?: {
    /** URL 제출 시점부터 이 등록 시도가 성공/실패로 끝난 시점까지(ms). */
    totalElapsedMs: number | null;
    /** AI 분석이 끝나 Registration Editor가 뜬 시점부터 등록 시도가 끝난
     * 시점까지(ms) — "사용자 입력시간"의 근사치(생각하는 시간도 포함되므로
     * 순수 타이핑 시간보다는 크다). */
    editorElapsedMs: number | null;
  };
}

/**
 * 등록 시도 하나가 끝난 뒤 보여주는 요약 — buildRegistrationReport()(coupang.executor.ts
 * 옆에 둔다)가 ListingResult에서 파생시킨다. 성공/실패에 따라 보여줄 필드가
 * 근본적으로 다르므로 판별 유니언으로 분리한다.
 */
export interface RegistrationReportSuccess {
  outcome: "SUCCESS";
  productName: string;
  imageCount: number;
  optionCount: number;
  externalProductId?: string;
  durationMs?: number;
}

export interface RegistrationReportFailure {
  outcome: "FAILURE";
  reason: string;
  code?: ErrorCode;
  autoRetryable: boolean;
  resolution?: string;
}

export type RegistrationReport = RegistrationReportSuccess | RegistrationReportFailure;
