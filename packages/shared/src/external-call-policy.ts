/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 V8 PART 1 — **Preview 에서 실제 외부 API 를 부르지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **고치는 위험** — Preview 환경에는 DB·로그인이 없는데(v7 §2) **실제 커머스
 *    자격증명은 들어 있다**(`COUPANG_*` · `SMARTSTORE_*` · `NAVER_API_*` · `APIFY_API_TOKEN` ·
 *    `GEMINI_API_KEY` — v7 실측). ⟹ Preview 에서 코드를 한 번 돌리면 **실제 상품 등록·수정·
 *    크롤링·유료 호출** 이 일어날 수 있다. DB 만 분리해서는 막히지 않는다(CPO v8 결정 ①).
 *
 * 🔴 **정책은 이 파일 «하나» 가 소유한다.** 호출부는 술어를 부르기만 한다 —
 *    여러 파일에 같은 판단을 복제하지 않는다(CPO v8 PART 1-B).
 *
 * 🔴 **자격증명 «존재» 로 호출을 결정하지 않는다** — 이 술어는 키를 **읽지 않는다**
 *    (CPO: 「환경변수 존재 여부만으로 실제 API 를 호출하는 코드가 없어야 한다」).
 *
 * ── 차단 범위 (CPO 가 지정한 셋) ────────────────────────────────────────────
 * ```
 * COMMERCE_API  Coupang · SmartStore(Naver) · LotteON 의 **모든** 등록/수정/조회 호출
 * APIFY         실제 크롤링 호출
 * GEMINI        실제 AI 호출 (🔴 명시 승인된 테스트만 예외)
 * ```
 * 🟢 **일반 상품 페이지 fetch(크롤러)는 이 정책의 대상이 아니다** — CPO 목록에 없고,
 *    그것까지 막으면 MI 측정 하니스가 통째로 죽는다. 그 축은 기존 SSRF 가드가 본다.
 *
 * ── 어디에서 차단하는가 ─────────────────────────────────────────────────────
 * ```
 * 🔵🔵 **V9 PART 1 — 기본 거부를 «모든 환경» 으로 올렸다**(CPO V9 결정 ②).
 *    V8 은 Vercel `preview`·`development` 만 막았다. 🔴 그러면 로컬·CI 에서 실수로
 *    실제 호출이 날 수 있고, CPO 가 그 구멍을 닫으라고 판정했다.
 *
 * 로컬 · CI · Preview      🔴 **기본 거부**
 * Production 배포           🟢 허용 (`VERCEL_ENV === "production"` · 기존 운영 경로 유지)
 * ```
 *
 * ── 예외 (명시적 · 종류별 · 범위 제한) ──────────────────────────────────────
 * ```
 * APIFY · GEMINI     ALLOW_EXTERNAL_APIFY=1 / ALLOW_EXTERNAL_GEMINI=1
 *                    🟢 승인된 **라이브 측정** 이 이 칸으로 돈다(어디서든 opt-in 가능)
 *
 * COMMERCE_API       🔴🔴 **별도 보호** — CPO: 「실제 상품 등록·수정은 별도 보호 유지」
 *                    `ALLOW_EXTERNAL_COMMERCE_API=1` **그리고**
 *                    ⒜ CI 가 아니고(`CI` 가 비어 있고)  ⒝ Vercel 배포가 아닐 때
 *                    (`VERCEL_ENV` 가 비어 있을 때)만 열린다 = **개발자 기계에서만**
 *                    🔴 그래서 공유 Preview 배포나 CI 에서는 **플래그로도 열 수 없다** —
 *                       거기서 열리면 실제 상품이 바뀌는 사고가 「환경변수 하나」가 된다
 * ```
 * 🔴 **한 칸으로 셋을 전부 열지 않는다** — 커머스 등록과 측정 호출은 위험의 성격이 다르다.
 * 🔴 기본 정책을 느슨하게 바꾸는 방식은 금지다(CPO 명시) — 예외는 **실행 단위** 로만 준다.
 */

/** 🔴 CPO 가 지정한 세 축 그대로다 — 늘리지 않는다. */
export type ExternalCallKind = "COMMERCE_API" | "APIFY" | "GEMINI";

const ALLOW_ENV: Record<ExternalCallKind, string> = {
  COMMERCE_API: "ALLOW_EXTERNAL_COMMERCE_API",
  APIFY: "ALLOW_EXTERNAL_APIFY",
  GEMINI: "ALLOW_EXTERNAL_GEMINI",
};

const KIND_LABEL: Record<ExternalCallKind, string> = {
  COMMERCE_API: "커머스 채널 API",
  APIFY: "Apify 크롤링",
  GEMINI: "Gemini 호출",
};

export type ExternalCallDecision = {
  allowed: boolean;
  /** 🟢 셀러·로그가 읽는 문장이다 — 내부 토큰을 넣지 않는다. */
  reason: string;
};

/**
 * 🔴 이 함수는 **자격증명을 읽지 않는다.** 환경과 명시적 허용 플래그만 본다.
 */
export function externalCallDecision(kind: ExternalCallKind): ExternalCallDecision {
  const vercelEnv = (process.env.VERCEL_ENV ?? "").trim().toLowerCase();
  /** 🟢 `CI` 는 사실상 모든 러너가 세운다(GitHub Actions 포함). */
  const isCi = (process.env.CI ?? "").trim() !== "";

  /** 🟢 **운영 배포만** 기본 허용이다 — 기존 승인된 운영 경로를 바꾸지 않는다. */
  if (vercelEnv === "production") {
    return { allowed: true, reason: "운영 배포 경로" };
  }

  const optedIn = (process.env[ALLOW_ENV[kind]] ?? "").trim() === "1";
  if (!optedIn) {
    return {
      allowed: false,
      reason: `${WHERE_LABEL(vercelEnv, isCi)}에서는 ${KIND_LABEL[kind]}를 호출하지 않습니다. 실제 등록·수정·크롤링·유료 호출을 막기 위한 기본 정책이며, 필요하면 ${ALLOW_ENV[kind]}=1 로 그 종류만 허용하세요.`,
    };
  }

  /**
   * 🔴🔴 **커머스 쓰기 보호** — 플래그가 있어도 **공유 환경에서는 열지 않는다**.
   * 🔴 CI·Vercel 배포에서 열리면 「실제 상품이 바뀌는 사고」가 환경변수 하나가 된다.
   */
  if (kind === "COMMERCE_API" && (isCi || vercelEnv !== "")) {
    return {
      allowed: false,
      reason: `${WHERE_LABEL(vercelEnv, isCi)}에서는 ${KIND_LABEL[kind]} 호출을 ${ALLOW_ENV[kind]} 로도 열 수 없습니다. 실제 상품 등록·수정은 공유 환경에서 허용하지 않습니다.`,
    };
  }

  return { allowed: true, reason: `${KIND_LABEL[kind]} 호출이 ${ALLOW_ENV[kind]} 로 명시 허용됐습니다` };
}

/** 🟢 「어디서」를 한 자리에서 만든다 — 메시지마다 다른 말을 쓰지 않는다. */
function WHERE_LABEL(vercelEnv: string, isCi: boolean): string {
  if (isCi) return "CI 환경";
  if (vercelEnv !== "") return `Vercel ${vercelEnv} 환경`;
  return "이 환경(로컬)";
}

/** 🔴 차단은 **던진다** — `undefined` 를 돌려주면 호출부가 「프록시 없음 = 직접 연결」로 읽는다. */
export class ExternalCallBlockedError extends Error {
  readonly kind: ExternalCallKind;
  constructor(kind: ExternalCallKind, reason: string) {
    super(reason);
    this.name = "ExternalCallBlockedError";
    this.kind = kind;
  }
}

export function assertExternalCallAllowed(kind: ExternalCallKind): void {
  const decision = externalCallDecision(kind);
  if (!decision.allowed) throw new ExternalCallBlockedError(kind, decision.reason);
}
