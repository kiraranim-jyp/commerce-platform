"use client";

import type {
  ComplianceReport,
  CoupangPayload,
  ListingErrorStep,
  ListingResult,
  ListingStatus,
  NaverProductRegistrationPayload,
  RegistrationStepLog,
  SmartStorePayload,
} from "@commerce/listing";
import { buildRegistrationReport, listingFailureOrigin, listingFailureOriginLabel } from "@commerce/listing";
import type { PlatformId } from "@commerce/shared";
import { APP_VERSION } from "@/lib/app-version";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { ComplianceBreakdown } from "./ComplianceBreakdown";
import { CoupangPayloadInspector } from "./CoupangPayloadInspector";
import { PayloadInspector } from "./PayloadInspector";
import { SupportInquiryButton } from "./SupportInquiryButton";

const WING_URL = "https://wing.coupang.com";

const STATUS_LABELS: Record<ListingStatus, string> = {
  DRAFT: "상품 준비 중",
  READY: "등록 가능",
  USER_CONFIRMED: "등록 대기",
  SUBMITTING: "등록 중",
  SUBMITTED: "등록 완료",
  FAILED: "등록 실패",
  // N-3.50 STEP7 — 응답을 못 받았을 뿐 실제로는 등록됐을 수 있어("FAILED"와
  // 구분) Wing에서 직접 확인하라고 안내한다.
  UNKNOWN: "등록 결과 확인 필요(Wing에서 확인해주세요)",
};

/** ListingError.step -> "실패 단계" 사용자용 문구. AUTHENTICATION/NETWORK은
 * SmartStore register route(apps/admin/src/app/api/smartstore/register/route.ts)도
 * 실제로 쓰는 공용 step이라(쿠팡 전용이 아님) 플랫폼 이름을 하드코딩하면
 * SmartStore 실패에도 "쿠팡 연결 확인"이 뜨는 오해를 준다 — platformLabel을
 * 그대로 끼워 넣는다(이 파일이 이미 다른 곳에서 쓰는 패턴과 동일). */
export function errorStepLabel(step: ListingErrorStep, platformLabel: string): string {
  const labels: Record<ListingErrorStep, string> = {
    VALIDATION: "상품 정보 확인",
    CATEGORY: "카테고리 확인",
    AUTHENTICATION: `${platformLabel} 연결 확인`,
    NETWORK: `${platformLabel} 서버 연결`,
    IMAGE: "이미지 처리",
    COUPANG_API: "상품 등록 요청",
    NOT_IMPLEMENTED: "상품 등록 요청",
  };
  return labels[step];
}

/** 이미지가 data URL(base64)로 들어있으면 그대로 JSON.stringify하면 payload
 * 미리보기가 base64 덩어리로 뒤덮인다 — 표시용으로만 줄여서 보여준다. */
function payloadReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "string" && value.startsWith("data:") && value.length > 80) {
    return `${value.slice(0, 40)}…(${value.length}자)`;
  }
  return value;
}

function isSmartStorePayload(payload: unknown): payload is SmartStorePayload {
  return typeof payload === "object" && payload !== null && "product" in payload && "shipping" in payload;
}

function isCoupangPayload(payload: unknown): payload is CoupangPayload {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "sellerProductName" in payload &&
    "items" in payload
  );
}

/** N-3.76 STEP4 — SUSPENSION(비공개) 배너용. 실제 Naver 등록 payload 구조는
 * originProduct/smartstoreChannelProduct이지 isSmartStorePayload()가 보는
 * legacy product/shipping 구조가 아니다(이 파일 상단 comment 참고, 별개 이슈). */
function isNaverPayload(payload: unknown): payload is NaverProductRegistrationPayload {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "originProduct" in payload &&
    "smartstoreChannelProduct" in payload
  );
}

/** 문의하기 진단 번들의 "Site" 필드용 — URL 파싱이 실패해도(빈 값 등) 화면이 깨지지
 * 않도록 항상 문자열을 반환한다. */
function safeHostname(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

const STEP_STATUS_ICON: Record<RegistrationStepLog["status"], string> = {
  success: "✓",
  failed: "✗",
  skipped: "—",
};

const STEP_STATUS_CLASS: Record<RegistrationStepLog["status"], string> = {
  success: "text-success",
  failed: "text-error",
  skipped: "text-text-tertiary",
};

/** 등록 시도가 어느 단계(인증 확인 → 설정 확인 → API 호출 → 완료)까지 갔다가
 * 어디서 실패했는지 한눈에 보여준다 — SUBMITTED/FAILED 양쪽에서 재사용한다. */
function StepLogList({ steps }: { steps: RegistrationStepLog[] }) {
  return (
    <ol className="mt-3 space-y-1 rounded-md bg-surface p-3 text-xs">
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-2">
          <span className={`shrink-0 font-medium ${STEP_STATUS_CLASS[step.status]}`}>
            {STEP_STATUS_ICON[step.status]}
          </span>
          <span className="text-text-primary">
            {step.step}
            <span className="ml-1.5 text-text-secondary">{step.message}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function ListingSection({
  platformId,
  platformLabel,
  status,
  result,
  onRetry,
  sourceUrl,
  developerMode,
  jobKey,
}: {
  platformId: PlatformId;
  platformLabel: string;
  status: ListingStatus;
  result: ListingResult | null;
  onRetry: () => void;
  /** 문의하기 진단 번들의 URL/Site 필드용 — 원본 상품 URL. */
  sourceUrl?: string;
  /** P0-UI Epic 1/4 — Payload JSON 등 개발자용 상세는 이 값이 true일 때만 보여준다. */
  developerMode: boolean;
  /** Sprint B-1(CPO 지시: "에러 발생 시 Job Key 하나만 전달하면 전체 흐름을
   * 찾을 수 있게") — 문의하기 진단 번들에 실린다. 스냅샷이 아직 한 번도
   * 저장되지 않았으면(분석 직후, 저장 debounce 전) undefined일 수 있다. */
  jobKey?: string | null;
}) {
  // Sprint A-3(Registration Editor) — 등록 준비 카드(Sticky Summary)가 필수/선택
  // 분리 + 클릭 시 해당 accordion 섹션으로 이동까지 다 하므로, 쿠팡은 더 이상
  // 별도의 "상세 체크리스트"(PreflightChecklist)를 중복으로 보여주지 않는다 —
  // 같은 판정을 두 곳에서 보여주면 그 자체로 CP001과 같은 종류의 혼란이 된다.
  // Sprint P1(CPO 지시, 2026-08-19: "불필요한 상세 체크리스트 제거/축소") —
  // SmartStore도 예전엔 ReadinessScorePanel을 "필드별 인라인 수정 CTA"라는
  // 이유로 남겨뒀지만, 그 4개 필드(원산지/반품·교환안내/배송비/재고)는
  // 이미 PlatformPreview.tsx의 기본정보/배송 섹션에서 직접 편집 가능하다
  // (원산지: FieldRow "원산지" 940번째 줄 / 나머지 3개: "배송" 섹션 892-919
  // 줄) — 더 이상 이 패널만의 고유 기능이 없다. 이제 Coupang과 동일하게
  // 항상 null(중복 표시 없음).
  if (status === "DRAFT" || status === "READY") {
    return null;
  }

  if (status === "USER_CONFIRMED" || status === "SUBMITTING") {
    return (
      <section className="rounded-lg border border-border bg-surface p-4 text-sm shadow-subtle">
        <p className="font-medium text-text-primary">{STATUS_LABELS[status]}</p>
        <ol className="mt-3 space-y-1.5 text-xs">
          <ProgressStep done label="상품 데이터 확인" />
          <ProgressStep done label="이미지 준비" />
          <ProgressStep
            done={false}
            current={status === "SUBMITTING"}
            label={`${platformLabel} 등록 중`}
          />
          <ProgressStep done={false} label="등록 완료" />
        </ol>
      </section>
    );
  }

  if (status === "SUBMITTED") {
    const report = result ? buildRegistrationReport(result) : null;
    // N-3.76 STEP4(CPO 지시: "비공개/SUSPENSION 여부를 대표님이 별도로 DB나
    // 로그를 확인할 필요 없이 화면에서 봐야 한다") — 개발자 모드 payload
    // 아코디언 안에만 있던 정보를 항상 보이는 배너로 끌어올린다.
    const isSuspended =
      platformId === "smartstore" &&
      result?.payload != null &&
      isNaverPayload(result.payload) &&
      result.payload.smartstoreChannelProduct?.channelProductDisplayStatusType === "SUSPENSION";
    return (
      <section className="rounded-lg border border-success/30 bg-success-soft p-4 text-sm">
        <p className="font-medium text-success">✓ 등록 완료</p>
        {result?.mode === "DRY_RUN" && (
          <p className="mt-1 text-xs text-warning">
            미리보기 모드 — 실제로 등록되지 않았습니다. 등록될 데이터만 검증하고 생성했습니다.
          </p>
        )}
        {/* N-3.70(Sprint N-3.70 STEP7) — 이 문구가 플랫폼과 무관하게 항상
         * "쿠팡 상품 ID"였다(externalProductId 자체는 result.mode==="LIVE"만
         * 확인해서 플랫폼 구분이 없었음). SmartStore 실등록 성공 시에도 같은
         * 문구가 떠서 "쿠팡에 등록됐다"고 오해하게 만들던 버그 — platformId로
         * 분기해 실제 발급된 값(Naver는 originProductNo)임을 정확히 안내한다. */}
        {result?.mode === "LIVE" && result.externalProductId && (
          <p className="mt-1 text-xs text-success">
            실제로 등록되었습니다 —{" "}
            {platformId === "coupang"
              ? `쿠팡 상품 ID: ${result.externalProductId}. Wing에서 최종 확인해주세요.`
              : `네이버 상품번호: ${result.externalProductId}. 스마트스토어 센터에서 최종 확인해주세요.`}
          </p>
        )}
        {isSuspended && (
          <p className="mt-1 text-xs text-warning">
            ⚠ 등록은 완료됐지만 네이버 기본 설정상 상품이 비공개(판매대기, SUSPENSION) 상태입니다
            — 스마트스토어 센터(Wing)에서 공개 처리해야 실제 구매자에게 노출됩니다. (신규 등록
            상품을 바로 노출시키지 않는 네이버의 기본 안전장치이며, 등록 실패가 아닙니다.)
          </p>
        )}
        {report?.outcome === "SUCCESS" && (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-surface p-3 text-xs">
            <dt className="text-text-secondary">상품명</dt>
            <dd className="truncate text-text-primary">{report.productName || "—"}</dd>
            <dt className="text-text-secondary">이미지</dt>
            <dd className="text-text-primary">{report.imageCount}장</dd>
            <dt className="text-text-secondary">옵션</dt>
            <dd className="text-text-primary">{report.optionCount}개</dd>
            {report.externalProductId && (
              <>
                <dt className="text-text-secondary">등록번호</dt>
                <dd className="text-text-primary">{report.externalProductId}</dd>
              </>
            )}
            {report.durationMs != null && (
              <>
                <dt className="text-text-secondary">소요시간</dt>
                <dd className="text-text-primary">{(report.durationMs / 1000).toFixed(1)}초</dd>
              </>
            )}
            {result?.submittedAt && (
              <>
                <dt className="text-text-secondary">등록 시각</dt>
                <dd className="text-text-primary">
                  {new Date(result.submittedAt).toLocaleString("ko-KR")}
                </dd>
              </>
            )}
          </dl>
        )}
        {/* P0-UI Epic 7 — Compliance 점수 숫자 하나 대신 자동 채움/확인 필요 목록을
         * 그대로 보여준다. register/route.ts가 붙여준 result.complianceReport를 쓴다
         * (지금은 쿠팡 등록에서만 채워진다 — 다른 플랫폼은 undefined). */}
        {result?.complianceReport != null && (
          <div className="mt-3">
            <ComplianceBreakdown report={result.complianceReport as ComplianceReport} />
          </div>
        )}

        {developerMode && result?.steps && result.steps.length > 0 && (
          <CollapsibleSection title="개발 로그">
            <StepLogList steps={result.steps} />
          </CollapsibleSection>
        )}
        {developerMode && result?.payload != null && (
          <CollapsibleSection title="Payload (Developer)">
            {isSmartStorePayload(result.payload) ? (
              <PayloadInspector payload={result.payload} />
            ) : isCoupangPayload(result.payload) ? (
              <CoupangPayloadInspector payload={result.payload} />
            ) : (
              <pre className="max-h-48 overflow-auto rounded-md bg-surface p-2 text-[11px] text-text-secondary">
                {JSON.stringify(result.payload, payloadReplacer, 2)}
              </pre>
            )}
          </CollapsibleSection>
        )}

        {/* P0-UI Epic 9 — 등록 후 액션. externalUrl은 아직 쿠팡 register 라우트가
         * 채워주지 않아서(실제 승인 전 고객용 URL이 없다) 있을 때만 보여준다 —
         * 확인되지 않은 URL을 지어내서 링크로 걸지 않는다. Wing은 특정 상품
         * 딥링크를 확실히 알 수 없어 판매자센터 홈으로만 연결한다. */}
        <div className="mt-3 flex flex-wrap gap-2">
          {platformId === "coupang" && result?.mode === "LIVE" && (
            <a
              href={WING_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
            >
              Wing에서 확인
            </a>
          )}
          {result?.externalUrl && (
            <a
              href={result.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
            >
              상품 바로가기
            </a>
          )}
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
          >
            다시 등록
          </button>
        </div>
      </section>
    );
  }

  if (status === "FAILED" && result?.error) {
    const isCategoryError = result.error.step === "CATEGORY";
    const code = result.error.code;
    const bundle = {
      url: sourceUrl ?? "",
      site: safeHostname(sourceUrl),
      platform: platformLabel,
      errorCode: code,
      errorMessage: result.error.message,
      traceId: result.traceId,
      jobKey: jobKey ?? undefined,
      registeredAt: new Date().toISOString(),
      appVersion: APP_VERSION,
      stepLog: result.steps,
    };
    return (
      <section className="rounded-lg border border-error/30 bg-error-soft p-4 text-sm">
        <div className="flex items-center gap-2">
          <p className="font-medium text-error">{platformLabel} 등록 실패</p>
          {code && (
            <span className="rounded-full bg-error/10 px-2 py-0.5 text-[11px] font-mono font-semibold text-error">
              {code}
            </span>
          )}
        </div>
        {/* ══ SELLER-UX-FINAL PHASE 4 (CEO 지시 2026-10-03) ══════════════
            🔴 「보내기 전」과 「보낸 뒤」를 «먼저» 말한다. 이 한 줄이 없으면
            셀러는 값을 고쳐야 하는지, 고쳐도 안 풀리는 외부 문제인지 모른 채
            상품 데이터를 계속 손본다. 단계 이름만으로는 그것이 안 갈린다
            (예: 「이미지 처리」는 이름과 달리 채널 업로드 호출이다). */}
        <p className="mt-2 text-xs font-medium text-text-primary">
          {listingFailureOriginLabel(listingFailureOrigin(result.error.step))}
        </p>
        <p className="mt-1 text-xs text-text-secondary">
          실패 단계: {errorStepLabel(result.error.step, platformLabel)}
        </p>
        <p className="mt-1 text-xs text-text-secondary">원인: {result.error.message}</p>
        {result.error.resolution && (
          <p className="mt-1 text-xs text-text-secondary">해결 방법: {result.error.resolution}</p>
        )}
        <p className="mt-1 text-xs text-text-secondary">
          자동 해결 가능: {result.error.retryable ? "예 — 다시 시도해보세요" : "아니오 — 설정/데이터 확인 필요"}
        </p>
        {developerMode && result.steps && result.steps.length > 0 && (
          <CollapsibleSection title="개발 로그">
            <StepLogList steps={result.steps} />
          </CollapsibleSection>
        )}
        {/* 🔵 REGISTRATION-FIXES-01(실측 2027-01-01) — 전에는 「자동 해결 불가」면 버튼이 없어서, 데이터를
            고쳐도 [등록 시작]이 잠긴 채 새로고침밖에 방법이 없었다(확인 모드에서는 입력이 전부 사라진다).
            🔴 채널이 «거절» 한 실패(FAILED)는 상품이 만들어지지 않은 상태다 — 고친 뒤 다시 등록할 수 있게 한다.
            응답을 못 받은 경우(UNKNOWN)는 이 분기가 아니다(중복 등록 위험 · 아래 분기가 막는다). */}
        <button
          type="button"
          data-testid="listing-retry-after-fix"
          onClick={onRetry}
          className="mt-3 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
        >
          {isCategoryError ? "카테고리 다시 선택" : result.error.retryable ? "다시 시도" : "값을 고친 뒤 다시 등록"}
        </button>
        <SupportInquiryButton bundle={bundle} />
      </section>
    );
  }

  // N-3.57 STEP7(CPO 지시: "N-3.50에서 만든 UNKNOWN 상태를 살린다") —
  // ListingSection이 지금까지 UNKNOWN 상태를 처리하는 분기 자체가 없어서
  // 응답을 못 받았을 때 이 카드가 통째로 안 보이는 실제 공백이 있었다(FAILED
  // 여도 결과가 없으면 결국 return null). 여기서는 새 등록 로직을 만들지
  // 않는다 — 이미 계산된 status/result를 사람이 읽는 문구로만 옮긴다. 무조건
  // 재시도 버튼을 주지 않는다(CPO 지시) — 중복 등록 위험이 있으므로 "결과
  // 확인"/"판매자센터에서 확인"만 제공한다.
  if (status === "UNKNOWN") {
    return (
      <section className="rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm">
        <p className="font-medium text-warning">⚠ 등록 결과를 확인하지 못했습니다</p>
        <p className="mt-1 text-xs text-text-secondary">
          {platformLabel}에 등록 요청은 전달되었지만 응답을 받지 못했습니다. 중복 등록을 방지하기
          위해 먼저 등록 여부를 확인해주세요.
        </p>
        {developerMode && result?.steps && result.steps.length > 0 && (
          <CollapsibleSection title="개발 로그">
            <StepLogList steps={result.steps} />
          </CollapsibleSection>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-primary px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          >
            등록 결과 확인
          </button>
          {platformId === "coupang" && (
            <a
              href={WING_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
            >
              판매자센터에서 확인
            </a>
          )}
        </div>
      </section>
    );
  }

  return null;
}

function ProgressStep({
  done,
  current,
  label,
}: {
  done: boolean;
  current?: boolean;
  label: string;
}) {
  return (
    <li className="flex items-center gap-2">
      <span className={done ? "text-success" : current ? "text-warning" : "text-text-tertiary"}>
        {done ? "✓" : current ? "●" : "○"}
      </span>
      <span className={done || current ? "font-medium text-text-primary" : "text-text-tertiary"}>
        {label}
      </span>
    </li>
  );
}
