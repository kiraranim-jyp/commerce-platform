/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-022 — **Gemini 웹 검색 후보** 를 «이번 확인에만» 보여주는 구역
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 왜 별 구역인가 — 기존 후보 카드(`CandidateCard`)는 `domestic_product_links`
 * (**DB 테이블**)를 읽는다. Gemini 후보는 그 테이블에 **절대 저장하지 않는다**
 * (저장 차단 불변식). 그래서 같은 목록에 섞을 수 없고, 섞으면 「저장된 후보」처럼
 * 읽힌다. 🔴 **데이터의 수명이 다르면 구역도 달라야 한다.**
 *
 * ── 🔴 이 컴포넌트가 «하지 않는» 것 (WU-022 §4) ────────────────────────────
 * ```
 * ❌ 통화 환산 · 해외 가격 집계 · 국내 최저가 반영 · 판매판정 반영
 * ❌ DB 저장 · 링크 승격(「동일상품 확인」 버튼을 달지 않는다)
 * ❌ 시장을 추측해서 「국내/해외」로 적기 — UNKNOWN 은 UNKNOWN 으로 둔다
 * ```
 * 🟢 **표시만 한다.** 서버가 이미 낸 값을 옮기고, 없는 값은 「미확인」으로 적는다.
 */
import { restoreStoredCandidateUrl } from "@/lib/restore-stored-url";
import type { JSX, ReactNode } from "react";
/**
 * 🔴🔴 WU-028 — 매칭 등급의 **말(label)** 은 이 파일이 owner 다(`MATCHING-UNIFY-1`).
 *    국내/해외 화면이 각자 라벨 맵을 들고 있다가 같은 판정이 화면마다 다르게 보였던
 *    사고를 고친 자리다. 🔴 그래서 여기서 `crossSellerVerdict` 원문(`PRESUMED_SAME`)을
 *    그대로 찍지 않고 **그 owner 가 정한 말** 을 쓴다 — 새 어휘를 만들지 않는다.
 */
/**
 * 🔴 WU-132 — 등급 선택 owner. 🟢 이 파일은 **타입만** 거꾸로 내보내므로(아래
 *    `GeminiTransientRow`) 런타임 순환이 생기지 않는다(type import 는 지워진다).
 */
/** 🔴 SPRINT 2 — 근거 접힘의 «말» owner 를 여기서 끌어온다(새 어휘를 만들지 않는다). */
import {
  transientDisplay,
  CANDIDATE_WARNING_PREFIX,
  CANDIDATE_EVIDENCE_FOLD_LABEL,
} from "./mi-same-candidates";
/** 🔵 `-03` — 🔴 축의 «말» owner 는 이 파일 하나다(영문 토큰을 화면에 내보내지 않는다). */
import { blockerText, EVIDENCE_NONE_TEXT, splitEvidenceReasons } from "./blocker-text";
/**
 * 🔵 CANDIDATE-LIST-UI-01 — **표현 계층을 재구현하지 않는다**(CPO 금지).
 * 🔴 `seller-probability.ts` 가 말의 owner 다 — 이 파일은 **호출만** 한다.
 */
import { classifySellerProbability, resolveSellerDisplay } from "./seller-probability";

/**
 * 🔴 `GeminiTransientEvidence`(run-domestic-price-check.ts)의 **화면이 읽는 칸만**
 *    옮긴 모양이다. 🔴 서버 타입을 직접 import 하지 않는다 — 이 파일은 클라이언트
 *    컴포넌트이고 그쪽은 서버 모듈(DB 클라이언트)을 끌고 온다.
 * 🔴 칸 이름은 서버 타입과 **글자 그대로** 같게 둔다(매핑 코드를 만들지 않는다).
 */
export interface GeminiTransientRow {
  domain: string;
  /**
   * 🔵 MI-CONSISTENCY-01 ① — **이 국내 후보가 MI 가격 집계에서 빠진 이유**(서버 `domesticPriceEligibility`).
   * 🔴 판정(SAME 등)을 바꾸지 않는다 — 가격 «축» 에서만 뺀다. `undefined`/`null` = 제외 아님.
   */
  domesticPriceExclusion?: string | null;
  /** 🔴 WU-028 — 판매처만으로는 「무엇이 그 가격인가」를 말할 수 없다. */
  title?: string | null;
  /**
   * 🔵🔵 MI-IDENTITY-REVIEW-FINAL-03 ② — **후보의 브랜드·품번 «원값»**(표시 전용).
   * 🟢 서버 `GeminiTransientEvidence` 의 **같은 이름 칸** 이다 — 화면은 선언만 한다.
   * 🔴 **판정에 쓰지 않는다** — 비교목록표의 「나란히」 칸이 유일한 소비처다.
   * 🔴 저장분 복원 경로(`candidate_reviews`)에는 이 칸이 **없다** ⟹ `undefined` 이고
   *    화면이 **「확인 불가」** 로 적는다(그 테이블에 칸을 만들지 않았다 · migration **0**).
   */
  brand?: string | null;
  modelCode?: string | null;
  /** 🔵 MI-CANDIDATE-ELIGIBILITY-01 — 후보 상세설명 **원문**(표시 자격 전용). */
  description?: string | null;
  /** 🔴 WU-028 — 이 후보가 **어디서 왔는가**. 행에서도 출처가 보여야 한다. */
  /** 🔴 E2E-04 — runner 의 `GeminiTransientEvidence.source` 와 **같은 집합** 이어야 한다. */
  source?: "GEMINI_DISCOVERY" | "SELLER_URL" | "OVERSEAS_AUTO" | "REVIEWED_SAME" | "DOMESTIC_LISTING" | "WEB_SEARCH" | "DOMESTIC_REGISTRY" | null;
  /**
   * 🔴🔴 WU-132 ④ — **후보 대표 이미지.** 셀러가 「동일상품인가」를 가르는 수단이
   *    글자뿐이면 판단이 안 된다 — WU-099 에서 CEO 평가 26건 중 **12건이 「이미지가
   *    없어서」 측정불가** 로 돌아온 그 자리다.
   * 🔴 없으면 `null` 이고 화면이 「이미지 없음」이라고 **적는다**(대체 사진 금지).
   */
  imageUrl?: string | null;
  /**
   * 🔴🔴 WU-132 ② — **지금 팔고 있는가.** 🔴 `null` 은 「판매중」이 **아니다** —
   *    「그 사이트에서 확인할 방법이 없다」다(기존 `StockBadge` 와 같은 규칙).
   */
  soldOut?: boolean | null;
  /** 🔴 WU-028 — 가격 «신뢰도». 숫자 옆에 이것이 없으면 가격이 확정처럼 읽힌다. */
  priceStatus?: string | null;
  discoveredUrl: string;
  /** 🟢 교차판매처 판정. 서버가 낸 값 그대로(SAME / PRESUMED_SAME / SIMILAR / …). */
  crossSellerVerdict?: string | null;
  /**
   * 🔵 CORE SPRINT 3 STEP 4-F — 서버 `GeminiTransientEvidence.domesticAggregationBasis`(같은 이름 칸 · 선언만).
   *    🔴 `NAME_ONLY`(브랜드+상품명 SAME)는 셀러 확인 전 국내 가격 집계에 넣지 않는다.
   */
  domesticAggregationBasis?: string | null;
  matchTruth?: string | null;
  /**
   * 🔵🔵 MI-KR-PRICE-TIER-01 — **CEO 가 직접 확정한 동일상품** 신호(CPO 승인 2026-11-24).
   *    🟢 공급 둘 — 라이브는 `verifiedSameUrlKeys`(runner sink) · 저장분은 DB
   *       `human_verdict = 'SAME'`(`toSavedCandidateRows`). **둘 다 snapshot 격리** 다.
   * 🔴 없으면 **false 취급** 이다 — 「미판단」을 확정으로 올리지 않는다.
   * 🔴 이 칸은 **판정 라벨을 바꾸지 않는다** — 화면은 기존 판정(PRESUMED 등)을 그대로 적고
   *    바뀌는 것은 **가격 형성대 분류** 하나다.
   */
  ceoConfirmedSame?: boolean | null;
  /**
   * 🔴🔴 **CEO 가 «다른 상품» 으로 확정했다**(MI-HUMAN-JUDGMENT-PERSISTENCE-01).
   *    CPO §4 — 「같은 타상품을 다시 SAME 또는 PRESUMED_SAME 으로 노출하지 않는다」.
   * 🔴 없으면 false 취급 · 🔴 **판정이 엇갈린 후보는 여기 오지 않는다**(재검토 대상).
   */
  ceoConfirmedDifferent?: boolean | null;
  priceTier?: string | null;
  confidence?: number | null;
  matchReasons?: string[];
  crossSellerBlockers?: string[];
  crossSellerConflicts?: string[];
  priceAmount?: number | null;
  priceCurrency?: string | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-UNIFIED-MARKET-PRICE-COMPARISON-1 §3-2 — **서버가 환산한 원화 파생값**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **클라이언트는 이 값을 «읽기만» 한다.** 환산을 다시 하지 않는다 —
   *    전에는 UI 가 환산 함수를 **환율 인자 없이** 불러 내장 고정표로 환산했고, 서버는
   *    라이브 환율로 환산해 **같은 후보가 경로에 따라 다른 숫자** 를 가질 수 있었다.
   *    그것이 이 WU 가 고치는 결함이다(지시서 §3-1·§4).
   * 🔴 이 파일의 계약은 **「환산 함수 이름이 소스에 등장하지 않는다」** 다(mi-022) —
   *    그 검사는 **주석을 벗기지 않으므로** 여기에 그 이름을 «적지도» 않는다.
   * 🔴 `null`/`undefined` = 환율 미확보 또는 모르는 통화 ⟹ 화면은 **숫자를 만들지 않고**
   *    「원화 환산 불가」를 적는다. 🔴 **0 으로 취급하지 않는다.**
   * 🔴 **원본 가격을 대체하지 않는다** — `priceAmount`·`priceCurrency` 는 그대로 쓰인다.
   * 🔴 이 값은 **동일상품 판정 근거가 아니다**(가격 비교 전용 · 지시서 §5-9).
   */
  priceKrwDerived?: number | null;
  /** 🔴 시장 분류. `KR` / `OVERSEAS` / `UNKNOWN` — WU-020 의 `classifyCandidateMarket` 산출. */
  market?: string | null;
  /**
   * 🔵 MI-OVERSEAS-SOURCING-OBSERVATION-DISPLAY-01 — **그 가격을 «언제» 봤는가.**
   *
   * 🔴 저장된 후보는 `candidate_reviews.last_seen_at` 이 그 값이다(실측: §5.2 통과 해외
   *    105행 중 **88행이 14일 초과**). 🔴 이번 조회에서 갓 수집한 후보는 이 칸이 **없다** —
   *    그때는 **지어내지 않고 비운다**(`null`), 그리고 품질 블록이 「확인 불가」로 센다.
   * 🔴 이 값은 **판정에 들어가지 않는다** — 표시 전용이다.
   */
  collectedAt?: string | null;
  basis?: string | null;
}

/** 🟢 구역 머리 문구 — CPO 가 글자로 지정했다(WU-022 §3). 바꾸지 않는다. */
export const TRANSIENT_NOTICE = "이번 확인에만 쓰이고 저장되지 않습니다.";
export const TRANSIENT_SCOPE_NOTICE =
  "이 후보 정보는 국내 최저가 및 판매판정에 영향을 주지 않습니다.";

/** 🔴 가격이 없을 때 적는 말. 「0원」·「-」로 적지 않는다. */
export const PRICE_UNKNOWN_TEXT = "가격 미확인";

/**
 * 🔴 시장은 **확인된 경우에만** 적는다. `UNKNOWN`·없음은 **아무 말도 하지 않는다**
 *    (「국내」로도 「해외」로도 적지 않는다 — WU-020 §4 와 같은 규칙).
 */
export function marketText(market: string | null | undefined): string | null {
  if (market === "KR") return "국내";
  if (market === "OVERSEAS") return "해외";
  return null;
}

/** 🟢 가격은 **통화를 그대로** 붙여 적는다. 🔴 환산하지 않는다. */
export function priceText(row: GeminiTransientRow): string {
  if (row.priceAmount == null || !row.priceCurrency) return PRICE_UNKNOWN_TEXT;
  return `${row.priceCurrency} ${row.priceAmount.toLocaleString("ko-KR")}`;
}

/** 🔴 서버가 환산하지 못했을 때의 문구 — **금액을 만들지 않는다**. */
export const PRICE_KRW_UNAVAILABLE_TEXT = "원화 환산 불가";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-SELLER-PRICE-COMPARISON-UI-1 B-1 — **후보 «행» 의 원화 환산 표시**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **왜 이 함수가 생겼는가.** 서버는 후보마다 원화 파생값을 실어 보내고 있었고
 *    이 파일의 타입에도 칸이 **있었는데**, 그리는 코드가 **없어서** 화면에는
 *    `GBP 37` 만 떴다. 「배선 있음」과 「화면에 뜸」이 갈린 자리가 정확히 여기다.
 *    (같은 UI 를 그리는 표면이 둘인데 다른 쪽만 고친 결과다)
 *
 * 🔴 **이 파일은 환산하지 않는다.** 환산 owner 는 서버 하나이고 여기서는 서버가 준
 *    값을 **읽어서 포맷만** 한다. 🔴 환산 함수를 import 하지 않는다 — 이 파일에는
 *    그 이름이 소스에 등장하지 않아야 한다는 계약이 있다(`mi-022`).
 * 🔴 **KRW 후보에는 그리지 않는다** — `₩88,000` 아래 `약 ₩88,000` 은 같은 숫자를
 *    두 번 적는 것이다(다른 표면이 쓰는 규칙과 **같다**).
 * 🔴 **서버가 환산하지 못했으면 금액을 만들지 않는다** — 「원화 환산 불가」를 적는다.
 *    🔴 `0 원`·추정 금액 **금지**.
 * 🟢 반환이 `null` 이면 호출부가 **줄을 그리지 않는다**(원본 가격 줄은 그대로 남는다).
 */
export function priceKrwText(row: GeminiTransientRow): string | null {
  /** 🔴 원본 가격이 없으면 환산을 말할 대상도 없다. */
  if (row.priceAmount == null || !row.priceCurrency) return null;
  /** 🔴 국내(KRW) 후보는 중복 표시하지 않는다. */
  if (row.priceCurrency.trim().toUpperCase() === "KRW") return null;
  const krw = row.priceKrwDerived;
  if (krw == null || !Number.isFinite(krw)) return PRICE_KRW_UNAVAILABLE_TEXT;
  return `약 ₩${Math.round(krw).toLocaleString("ko-KR")}`;
}

/** 🔴 WU-028 — 행에 붙는 **출처** 배지. 입력부와 결과부를 잇는 유일한 표시다. */
export const SOURCE_LABEL: Record<
  "GEMINI_DISCOVERY" | "SELLER_URL" | "OVERSEAS_AUTO" | "REVIEWED_SAME" | "DOMESTIC_LISTING" | "WEB_SEARCH" | "DOMESTIC_REGISTRY",
  string
> = {
  SELLER_URL: "직접 입력",
  GEMINI_DISCOVERY: "웹 검색",
  /** 🔴 WU-130 — 「자동」이라고 **적는다**. 셀러가 한 일이 아니라는 것이 이 배지의 전부다. */
  OVERSEAS_AUTO: "해외 자동검색",
  /**
   * 🔴🔴 WU-132 ⑥ — 「이전에 **당신이** 동일상품이라고 판단한 후보를 우리가 다시
   *    확인했다」는 뜻이다. 🔴 「직접 입력」으로 적으면 셀러가 **지금 넣은 줄** 안다.
   */
  REVIEWED_SAME: "이전 확인 후보",
  /**
   * 🔴🔴🔴 E2E-04 — **이 둘이 유니온에 없어서 배지가 빈칸으로 나갈 상태였다**
   *    (`SOURCE_LABEL[row.source]` 가 `undefined`). 🟢 typecheck 가 잡았다.
   * 🔴 `GEMINI_DISCOVERY`(「웹 검색」)와 **다른 말** 을 쓴다 — 같은 말을 쓰면
   *    셀러가 두 출처를 구별할 수 없고, 그것이 출처 배지의 존재 이유를 지운다.
   */
  DOMESTIC_LISTING: "국내 목록 탐색",
  WEB_SEARCH: "AI 검색",
  /** 🔵 CORE SPRINT 3 4-G — 국내 등록부 검색 후보(정식 링크를 만들지 않은 보류/제외 행). */
  DOMESTIC_REGISTRY: "국내 판매처 검색",
};

/**
 * 🔴🔴 WU-028 — **가격 숫자 옆에 「이 가격이 어디까지 확인된 것인가」를 붙인다.**
 *
 * 왜: Production 화면에 `KRW 117,000` 이 떴는데 판매판정은 「국내 동일상품 가격을
 * 확인하지 못했습니다」였다. 둘 다 맞는 말인데 **같은 화면에서 모순처럼 읽힌다**
 * (CPO 화면 검토 ③·④). 원인은 가격의 **검증 상태** 가 화면에 없기 때문이다.
 *
 * 🔴 **정책을 바꾸지 않는다.** `UNVERIFIED_SEARCH` 를 verified 로 승격하지 않고,
 *    집계/판정에 넣지도 않는다 — 바꾸는 것은 **말** 뿐이다.
 * 🔴 내부 enum 을 그대로 노출하지 않는다. 모르는 값은 **지어내지 않고** null 이다.
 */
export function priceConfidenceText(row: GeminiTransientRow): string | null {
  if (row.priceAmount == null || !row.priceCurrency) return null;
  if (row.priceStatus === "VERIFIED_CURRENT") return "상세 페이지에서 확인한 가격 · 판매판정 미반영";
  if (row.priceStatus === "UNVERIFIED_SEARCH") return "판매처 표시가 · 상세 검증 전 · 판매판정 미반영";
  if (row.priceStatus === "PRICE_UNAVAILABLE") return "가격을 확인하지 못했습니다";
  return "판매판정 미반영";
}

/**
 * 🔴 WU-028 — 판정 배지. **라벨 owner(`domesticMatchDisplay`)를 그대로 부른다.**
 * 🟢 `matchTruth` 가 그 함수의 입력이다. 없으면(판정 전) **지어내지 않고** null.
 */
export function verdictDisplay(row: GeminiTransientRow): { icon: string; label: string; note: string } | null {
  /**
   * 🔴🔴 WU-132 — **등급을 고르는 규칙은 이제 owner 가 «하나» 다**(`transientDisplay`).
   *
   * 왜 옮겼나 — 가격비교 선별기(`selectMiSameCandidates`)가 **같은 판단**(「이 행의
   * 등급이 SAME 인가」)을 해야 했고, 여기에 사본을 두면 **화면의 배지와 가격비교가
   * 서로 다른 등급을 말하는 날** 이 온다. 🔴 이 저장소가 반복해서 고쳐 온 그 실수다
   * (`match-display.ts` 머리 주석의 MATCHING-UNIFY-1 과 같은 이유).
   * 🟢 규칙 자체는 **한 글자도 바뀌지 않았다** — `matchTruth` 우선, 없으면
   *    교차판매처 판정값, 둘 다 없으면 `null`.
   */
  const d = transientDisplay(row);
  return d ? { icon: d.icon, label: d.label, note: d.note } : null;
}

/** 🟢 기본 머리 문구 — Gemini 웹 검색 경로의 것이다(WU-022 에서 CPO 가 지정). */
export const WEB_SEARCH_HEADING = "🔎 웹 검색 후보";
/**
 * 🔴🔴 WU-024 — **출처가 다르면 머리 문구도 달라야 한다.** 셀러가 직접 넣은 URL 을
 *    「웹 검색 후보」로 적으면 거짓이다(§7 출처 보존). 구역을 가르는 이유가 그것이다.
 */
export const SUPPLIED_URL_HEADING = "🔗 직접 입력한 후보";
/**
 * 🔴🔴 WU-130 — **해외 자동검색 후보.** 위 둘과 머리 문구를 가르는 이유가 하나 더 있다 —
 *    이 구역은 셀러가 **아무것도 하지 않아도** 서기 때문에, 「직접 입력한 후보」로 적으면
 *    셀러가 자기가 넣은 줄 알고 「왜 내가 넣지 않은 판매처가 있나」로 읽는다.
 * 🔴 「동일상품」이라고 **단정하지 않는다** — 「후보」이고 판정은 행마다 따로 적힌다.
 */
export const OVERSEAS_AUTO_HEADING = "🌎 해외 자동검색 후보";
/**
 * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 후보를 다시 확인한 구역.**
 *
 * 🔴 「직접 입력한 후보」와 가르는 이유 — 셀러가 **지금 넣지 않은** URL 이다. 같은
 *    구역에 담으면 「내가 이걸 넣었나?」로 읽힌다(WU-130 이 세 번째 구역을 만든 이유).
 * 🔴 「동일상품」이라고 **단정하지 않는다** — 판정은 이번에도 처음부터 다시 했고,
 *    그 결과가 바뀌었을 수 있다(그래서 행마다 판정이 따로 적힌다).
 */
export const REVIEWED_SAME_HEADING = "🔁 이전 확인 후보 재검증";
/**
 * 🔴🔴 CORE-2R-4 — **국내 등록부 «목록» 을 타고 상세로 들어간 후보.** 위 넷과 출처가
 *    다르다 — 셀러가 넣은 것도 아니고 해외 자동검색도 아니다.
 */
export const DOMESTIC_LISTING_HEADING = "🧭 국내 목록 탐색 후보";
/**
 * 🔴🔴🔴 SEARCH-PROVIDER-07 — **외부 검색엔진(AI Search)이 찾아온 후보.**
 *
 * 🔴 `WEB_SEARCH_HEADING`(「🔎 웹 검색 후보」)과 **다른 출처** 다 — 그 상수는 Gemini
 *    Discovery 경로의 것이다(WU-022). 같은 구역에 담으면 **출처 축이 사라진다**
 *    (WU-130 이 구역을 가른 이유와 같다).
 * 🔴 「동일상품」이라고 **단정하지 않는다** — 판정은 행마다 따로 적힌다.
 */
export const AI_SEARCH_HEADING = "🛰 AI 검색 후보";
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 DIP-01 — **증거가 모자라 «판정까지 가지 못한» 후보**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 위 구역들은 「판정을 마친 후보」다. 여기는 **판정 전에 버려지던** 후보다 —
 *    `isEvidenceEvaluationWorthwhile`(HTTP 비용 게이트)이 `SIMILAR`·`UNKNOWN`·
 *    `CONFLICT` 를 전부 떨어뜨리고 있었고, CEO 육안 GT 는 그 안에 **Human SAME 3건**
 *    이 있었다고 했다(WU-112).
 *
 * 🔴🔴 **「동일상품 후보」라고 적지 않는다.** 이 구역의 행은 가격 비교에도, 판매
 *    판단에도, 국내 최저가에도 **들어가지 않는다**(타입에 `priceTier` 칸이 없다).
 *    적는 말은 **「증거가 부족해 판정하지 못했다」** 하나다.
 */
export const WEAK_CANDIDATE_HEADING = "🧪 증거 부족으로 판정하지 못한 후보";
/**
 * 🔴 WU-091 ④ 와 같은 규약 — 이 구역이 **무엇에 쓰이지 않는지** 를 글자로 적는다.
 *    적지 않으면 셀러가 「유력 후보」로 읽는다(2026-09-19 사고의 기전).
 */
export const WEAK_CANDIDATE_SCOPE_NOTICE =
  "증거가 부족해 동일 여부를 판정하지 못한 후보입니다. 가격 비교와 판매 판단에 사용되지 않습니다.";
/**
 * 🔴🔴 WU-081 — **국내 후보 검토 구역.** 해외 축 제목과 **의미가 겹치지 않게** 짓는다.
 * ```
 * 🇰🇷 국내 참고가격            (WU-056 · 금액 «집계»)
 * 🧾 해외 동일상품 참고가격     (WU-056-R1 · 금액 «집계»)
 * 🔎 웹 검색 후보 / 🔗 직접 입력한 후보  (WU-022/024 · 후보 «행»)
 * ✅ 아래가 이번에 추가되는 것 — 후보 «행» 이고 **검토** 를 위한 자리다
 * ```
 * 🔴 「동일상품」이라고 **단정하지 않는다** — 「후보」 이고 판단은 사람이 한다.
 */
export const DOMESTIC_REVIEW_HEADING = "🇰🇷 국내 후보 검토";

/**
 * 🔴🔴🔴 WU-141-R2 STEP 2 — **탐색 과정 전체를 덮는 «하나의» 접힘 라벨.**
 *
 * 🔴 CPO: 「지금 화면은 셀러용 상품등록 화면이 아니라 **MI 조사 로그 화면**」 ·
 *    「**탐색 과정이 결론보다 앞에 나와 있다**」.
 * 🟢 그래서 위 구역들의 **머리 문구는 그대로 두고**(출처 축 보존 · WU-130 계약)
 *    그 전체를 이 한 줄 뒤로 보낸다.
 * 🔴 「후보 보기」가 아니라 **「판단 근거 보기」** 다 — 셀러가 여는 이유는 후보를
 *    구경하는 것이 아니라 **위 결론을 확인** 하는 것이다(CPO 문장 그대로).
 */
export const JUDGEMENT_BASIS_LABEL = "판단 근거 보기";
/**
 * 🔴 후보가 0건일 때의 문구 — **판정 의미를 부여하지 않는다**(§11).
 *
 * 🔴🔴 WU-130 ② — **「조회했다」를 같이 말한다.** 전 문구(「국내 비교 후보가 없습니다.」)는
 *    「조회조차 안 했다」로도 읽혔다. 실측에서 국내 등록부는 **응답했고 후보도 왔지만**
 *    그 후보가 전부 다른 상품이어서 0 이 됐다 — 그 둘은 **다른 사실** 이다.
 * 🔴 「국내에 동일상품이 없다」로는 적지 않는다(WU-091 어휘 계약 · 부재와 미발견은 다르다).
 */
export const DOMESTIC_REVIEW_EMPTY = "국내 판매처를 조회했지만 동일상품 후보를 찾지 못했습니다.";
/**
 * 🔴 입력칸 안내문. **두 가지를 반드시 말한다** — ⒜ 이번 확인에만 쓰이고 저장되지
 *    않는다 ⒝ 동일상품 판정은 **우리가** 한다(셀러가 「동일상품」이라고 선언하는
 *    칸이 아니다). ⒝ 가 빠지면 셀러가 URL 을 넣는 행위를 「동일상품 확인」으로 읽는다.
 */
/**
 * 🔴🔴 WU-091 §5(CPO 지시 2026-10-19) — **첫 문장을 더했다.**
 *    CEO 육안 테스트에서 이 칸이 **주된 후보 탐색 방법처럼** 보였고, 같은 원상품
 *    URL 을 **다시 넣어야 하는 것처럼** 읽혔다. 그래서 **언제 쓰는 칸인지** 를 먼저 말한다.
 * 🔴 뒤의 두 문장은 **지우지 않았다** — WU-024/081 의 안전 계약이다
 *    (⒜ 저장하지 않는다 ⒝ 동일상품 판정은 **우리가** 한다).
 */
/**
 * 🔴🔴 WU-129(CPO 지시 2026-10-20) — **문구를 「URL 직접 찾기」에서 「AI 조사 결과 붙여넣기」로 바꿨다.**
 *    예전 문구는 셀러에게 **「판매처를 직접 찾아 URL 을 넣어라」** 로 읽혔고, 그것은
 *    제품 방향(「URL 하나 넣으면 우리가 찾아준다」)과 **정반대** 였다.
 * 🟢 뒤의 두 문장은 **지우지 않았다** — WU-024/081 의 안전 계약이다
 *    (⒜ 저장하지 않는다 ⒝ 동일상품 판정은 **우리가** 한다).
 * 🔴 **AI 의 SAME/DIFFERENT 판단은 쓰지 않는다 — URL 만 쓴다**(CPO 명시).
 */
export const SUPPLIED_URL_INPUT_NOTICE =
  "외부 AI 에게 「이 상품 어디서 파는지 찾아줘」라고 물어본 뒤, 그 답변을 그대로 붙여넣으세요. 링크만 자동으로 골라 국내·해외 후보로 확인합니다. 이번 확인에만 쓰이고 저장되지 않으며, 동일상품 여부는 저장된 판매처와 같은 기준으로 우리가 다시 판정합니다.";

/** 🔴 WU-129 — 접힌 보조 기능의 제목. 「URL 직접 확인」이 아니다(그 말이 이 칸을
 *  «셀러가 판매처를 찾아오는 일» 처럼 읽히게 했다). */
export const SUPPLIED_URL_INPUT_SUMMARY = "+ AI 조사 결과 붙여넣기";

export interface GeminiTransientCandidatesProps {
  /** 🔴 `null`/빈 배열이면 **구역을 아예 렌더하지 않는다**(flag OFF 가 그 상태다). */
  evidence?: GeminiTransientRow[] | null;
  /**
   * 🔴 머리 문구. 기본은 웹 검색 경로다. 🔴 **판정 문구가 아니다** — 이 값이 바뀌어도
   *    아래 두 고정 안내문과 판정 표시는 한 글자도 바뀌지 않는다.
   */
  heading?: string;
  /** 🟢 두 구역이 같은 화면에 설 수 있으므로 테스트 훅도 가른다. */
  testId?: string;
  /**
   * 🔴🔴 WU-081 — **사람 검토(CEO)**. 기본은 `undefined` 라 기존 두 구역은
   *    **한 픽셀도 바뀌지 않는다**(버튼이 아예 렌더되지 않는다).
   *
   * 🔴 **자동 판정과 같은 칸을 쓰지 않는다.** `row.crossSellerVerdict`(시스템)과
   *    `review[url]`(사람)은 **별개 상태** 이고 서로 덮어쓰지 않는다 —
   *    `systemVerdict = SIMILAR` 과 `humanReview = SAME` 이 **공존** 한다.
   * 🔴 이 값은 MI 판정 · 가격 · 알림 · 판매판정 · 등록 payload 에 **들어가지 않는다.**
   */
  review?: Record<string, HumanReview>;
  onReview?: (url: string, verdict: HumanReview) => void;
  /** 🔴 WU-131 — 후보별 저장 상태. 「눌렀다」가 아니라 **「저장됐다」** 를 말한다. */
  saveState?: Record<string, ReviewSaveState>;
  /**
   * 🔴🔴 WU-132 ④ — **원상품 이미지.** 이 값이 있으면 행마다 **원본 ↔ 후보** 사진을
   *    나란히 그린다. 🟢 없으면(기본) 기존 구역은 **한 픽셀도 바뀌지 않는다**.
   *
   * 🔴 **대체 사진을 쓰지 않는다** — 없으면 그 칸에 「이미지 없음」이라고 적는다.
   *    WU-099 에서 CEO 평가 26건 중 12건이 「이미지가 없어서」 **측정불가** 로
   *    돌아왔고, 그때 빈 칸을 다른 사진으로 메웠다면 그 12건은 **거짓 판단** 이 됐다.
   */
  originImageUrl?: string | null;
  /** 🟢 원본 칸의 설명. 없으면 「원본 상품」이라고만 적는다. */
  originTitle?: string | null;
  /**
   * 🔴🔴 WU-136 §D — **기본 접힘으로 그린다**(「추가 검토 후보 N건」).
   *    🔴 정보를 지우는 것이 아니다 — 셀러의 1순위는 「팔아도 되는가」이고 그 답은
   *       위 **시장 판매 판단** 이 한다. 후보 행은 그 근거이자 GT 입력이라 남는다.
   *    🟢 기본값 `false` 라 **지정하지 않은 구역의 DOM 은 전과 같다**.
   */
  collapsed?: boolean;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 CANDIDATE-UX-REFINE-03 — **셀러 카드 ↔ 내부 진단 영역을 가른다**(CPO §5)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 이 컴포넌트는 **구역 일곱** 을 같은 카드로 그린다(🇰🇷 국내 후보 검토 ·
   *    🌎 해외 자동검색 · 🔁 재검증 · 🛰 AI 검색 · 🧭 국내 목록 탐색 · 🔗 직접 입력 ·
   *    🧪 증거 부족). 🔴 그래서 「카드를 고친다」가 **일곱 구역을 한 번에** 바꾼다.
   *
   * 🔴🔴 그중 **🧪 증거 부족으로 판정하지 못한 후보** 는 이름 그대로 **진단 영역** 이다 —
   *    거기서 `matchReasons` 를 지우면 **그 구역의 존재 이유가 사라진다**(CPO §5:
   *    「내부 진단용 영역이라면 임의로 삭제하지 않는다」).
   * 🟢 그래서 **기본값 `false`(= 셀러 카드)** 로 두고 그 구역만 켠다.
   *    🔴 켜도 **원시 토큰은 안 나간다** — blocker 문구는 어느 모드에서나 `blockerText` 다.
   */
  diagnostic?: boolean;
}

/** 🔴 이미지가 없을 때 적는 말. 🔴 빈 칸으로 두지 않는다(「없다」와 「못 그렸다」를 가른다). */
/**
 * 🔵🔵🔵 UIRD-2 — **「NO IMAGE」**(CPO 판정 ② 2026-11-18).
 *
 * 🔴 **대체 사진 금지 원칙은 그대로다** — 바뀌는 것은 **글자** 뿐이고, 다른 상품 사진으로
 *    메우지 않는다(:366 의 그 계약 · 「그러면 판단 자체가 거짓이 된다」).
 * 🔴 이 상수의 **소유자는 이 파일 하나** 다 — 화면이 사본을 만들지 않는다.
 */
export const IMAGE_MISSING_TEXT = "NO IMAGE";
/**
 * 🔵🔵 UIRD-2 — **원본·후보 이미지 칸의 «같은» 크기 규칙.**
 *
 * 🔴🔴 상수를 **하나** 로 둔 이유 — 전에는 두 칸의 클래스가 **따로** 적혀 있었고
 *    원본 쪽에는 대체 칸이 **아예 없었다**(= 비대칭의 실체). 사본을 두면 한쪽만
 *    고쳐져 다시 벌어진다. 🟢 계약이 **이 상수를 두 칸에서 쓰는지** 를 본다.
 * 🔴 `object-contain` 을 여기 넣지 않는다 — 그것은 `<img>` 만의 속성이고 대체 칸엔 없다.
 */
export const IMAGE_BOX_CLASS = "h-24 w-full rounded border border-border/60";
const IMAGE_MISSING_CLASS = `${IMAGE_BOX_CLASS} flex items-center justify-center border-dashed text-[10px] text-text-tertiary`;

/**
 * 🔵🔵🔵 UIRD-2 — **이미지 칸 하나.** 원본·후보가 **이 함수 하나** 를 쓴다.
 *
 * ── 🔴🔴 왜 훅(useState)을 쓰지 않는가 ──────────────────────────────────────
 * ```
 * 이 파일은 **서버 모듈도 import** 한다(`run-domestic-price-check.ts` 가 타입·상수를
 * 가져간다 · 실측). ⟹ `"use client"` 를 붙이면 서버 그래프가 클라이언트 모듈을
 * **값으로** 끌어온다. 🔴 그 위험을 작은 UI 개선과 바꾸지 않는다.
 * 🟢 그래서 `onError` 에서 **형제 노드를 드러내는** 최소 명령형 방식을 쓴다.
 * ```
 * 🔴 URL 이 **없으면 `<img>` 를 아예 만들지 않는다** — 깨진 이미지를 그리지 않는다
 *    (전에는 원본 쪽이 `src={undefined}` 로 깨진 `<img>` 를 그렸다 = 이번에 고친 결함).
 * 🔴 **대체 사진을 쓰지 않는다** — 자리만 지키고 「NO IMAGE」라고 적는다.
 * 🟢 두 칸이 **같은 `IMAGE_BOX_CLASS`** 를 쓰므로 크기·비율이 구조적으로 같다.
 */
function cardImage(testId: string, src: string | null | undefined, alt: string): JSX.Element {
  const missing = (hidden: boolean) => (
    <p data-testid={`${testId}-missing`} hidden={hidden} className={IMAGE_MISSING_CLASS}>
      {IMAGE_MISSING_TEXT}
    </p>
  );
  if (src == null || src === "") return missing(false);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        data-testid={testId}
        src={src}
        alt={alt}
        /**
         * 🔴 로딩 **실패** 도 「없음」과 같게 다룬다(CPO 판정 ②) — 그 둘을 가르면
         *    셀러는 깨진 칸을 보고 「우리 화면이 고장났다」로 읽는다.
         */
        onError={(e) => {
          const el = e.currentTarget;
          el.hidden = true;
          const sib = el.nextElementSibling as HTMLElement | null;
          if (sib) sib.hidden = false;
        }}
        className={`${IMAGE_BOX_CLASS} object-contain`}
      />
      {missing(true)}
    </>
  );
}
export const ORIGIN_IMAGE_LABEL = "원본 상품";
export const CANDIDATE_IMAGE_LABEL = "이 후보";

/** 🔴 재고 문구 — 기존 `StockBadge`(DomesticShopSearch)와 **같은 세 상태** 다. */
export const STOCK_TEXT = {
  SOLD_OUT: "🔴 품절",
  IN_STOCK: "🟢 판매중",
  UNKNOWN: "⚪ 재고 확인불가",
} as const;

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 EVIDENCE-SURFACE-01 — **후보 상세 Evidence 영역의 «말»**(CPO 승인 2026-11-05)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO 가 가른 경계를 그대로 구현한다:
 * ```
 * 후보 «카드»   판정 · 가격 · 판매처 · 핵심 상태        ← 🟢 **간결함 유지**(`-03` 정책)
 * 후보 «상세»   일치 근거 · 불일치 근거 · 관측값 · 출처 · 미확인  ← 🔵 이 영역
 * ```
 * 🔴 **새 화면/새 모듈을 만들지 않았다** — 같은 카드 안의 **접힘 하나** 다.
 * 🔴 **기본 접힘** 이다(`open` 을 쓰지 않는다) — 펼쳐 두면 후보가 「유력」으로 읽히고
 *    그것이 2026-09-19 사고(「유력 후보 5건」)의 기전이다(WU-091 계약).
 * 🔴 **판정/집계 어휘를 쓰지 않는다** — 이 영역은 근거를 «보여줄» 뿐이다.
 */
/**
 * 🔴🔴 SPRINT 2 — **새 어휘를 만들었던 것을 되돌렸다.**
 *
 * 1차에 이 상수를 `"판단 근거"` 로 **새로 적었다.** 🔴 그런데 같은 개념을 그리는
 * **다른 표면**(`MarketPriceComparison` 의 후보 접힘)이 이미 `CANDIDATE_EVIDENCE_FOLD_LABEL`
 * (= **「근거 확인」**)을 쓰고 있었다 ⟹ **두 화면이 같은 뜻을 다른 말로** 부르게 됐다.
 * 🔴 그리고 그것이 실제 문제를 만들었다 — CPO 가 CEO 에게 안내한 검수 경로 문구가
 *    「후보의 ▸ **판단 근거**」였는데, 📊 시장 판매 판단 화면의 그 접힘은 **「근거 확인」**
 *    이다 ⟹ **CEO 가 지시서의 문구를 그 화면에서 찾을 수 없다.**
 * 🟢 그래서 **기존 owner 로 모은다**(MATCHING-UNIFY-1 과 같은 원칙 — 「두 화면이 같은
 *    뜻을 다른 말로 하지 않는다」). 🔴 기존 리터럴을 바꾸지 않았다(그쪽 계약 유지).
 */
export const EVIDENCE_SUMMARY_LABEL = CANDIDATE_EVIDENCE_FOLD_LABEL;
export const EVIDENCE_AGREE_LABEL = "같다고 본 점";
export const EVIDENCE_HOLD_LABEL = "다른 점 · 확인 필요";
export const EVIDENCE_SOURCE_LABEL = "출처";

export function stockText(soldOut: boolean | null | undefined): string {
  if (soldOut === true) return STOCK_TEXT.SOLD_OUT;
  if (soldOut === false) return STOCK_TEXT.IN_STOCK;
  /** 🔴 `null` 을 「판매중」으로 바꾸지 않는다 — 확인하지 못한 것이다. */
  return STOCK_TEXT.UNKNOWN;
}

/**
 * 🔴 사람 검토 값 — 시스템 verdict 어휘(`SAME`/`PRESUMED_SAME`/…)와 **다른 타입** 이다.
 *
 * 🔴🔴 WU-131 — **넷이 됐다**(CPO §8). 「유사」와 「보류」가 없으면 셀러가 애매한 후보를
 *    억지로 동일/다름 중 하나로 밀어 넣게 되고, 그 억지가 **GT 를 오염시킨다**.
 * 🔴 DB check constraint 와 **같은 어휘** 다(`candidate_reviews.human_verdict`) —
 *    갈라지면 저장이 터진다.
 */
export const HUMAN_REVIEW_VALUES = ["SAME", "SIMILAR", "DIFFERENT", "UNDECIDED"] as const;
export type HumanReview = (typeof HUMAN_REVIEW_VALUES)[number];

/** 🟢 사람 검토 «결과» 문구 — 시스템 판정 라벨(`tierDisplay`)과 섞지 않는다. */
const HUMAN_REVIEW_LABEL: Record<HumanReview, string> = {
  SAME: "🟢 동일상품",
  SIMILAR: "🟡 유사상품",
  DIFFERENT: "🔴 다른 상품",
  UNDECIDED: "⚪ 판단보류",
};

/** 🟢 버튼에 적히는 말. 🔴 위 결과 문구와 **같은 어휘** 를 쓴다(두 말이 다르면 셀러가 헷갈린다). */
export const HUMAN_REVIEW_BUTTON: Record<HumanReview, string> = HUMAN_REVIEW_LABEL;

/** 🔴 WU-131 — 저장 상태. 「눌렀다」와 「저장됐다」는 **다른 사실** 이다(§8 「저장 성공 여부 확인」). */
export type ReviewSaveState = "SAVING" | "SAVED" | "ERROR";
export const SAVE_STATE_TEXT: Record<ReviewSaveState, string> = {
  SAVING: "저장 중…",
  SAVED: "저장됨",
  ERROR: "🔴 저장 실패 — 다시 눌러 주세요",
};

export function GeminiTransientCandidates({
  evidence,
  heading = WEB_SEARCH_HEADING,
  testId = "gemini-transient",
  review,
  onReview,
  saveState,
  originImageUrl,
  originTitle,
  collapsed = false,
  /** 🔵 `-03` — 🔴 기본은 **셀러 카드** 다(진단 로그 없음). 🧪 구역만 켠다. */
  diagnostic = false,
}: GeminiTransientCandidatesProps): JSX.Element | null {
  if (!evidence || evidence.length === 0) return null;
  /** 🔴 WU-132 ④ — 원상품 이미지가 **없으면** 비교 칸을 만들지 않는다(빈 틀 금지). */
  const showImagePair = originImageUrl != null;

  return (
    <section data-testid={testId} className="mt-3 rounded-md border border-border bg-surface/40 p-2">
      {/**
       * 🔴🔴 WU-136 §D — **유사·보류 후보는 «접는다». 지우지 않는다.**
       *
       * 🔴 CPO: 「정보를 삭제하는 것이 아니라 셀러의 시야에서 치우는 것」. 셀러의 1순위
       *    질문은 「팔아도 되는가」이고 그 답은 위 **시장 판매 판단** 이 한다. 후보 행은
       *    그 판단의 **근거이자 GT 입력** 이라 남아 있어야 한다(WU-131 축적 경로).
       * 🔴 **`open` 을 붙이지 않는다** — 펼친 채로 두면 후보가 「유력」으로 읽히고
       *    그것이 2026-09-19 사고의 기전이다(WU-091 ① 과 같은 계약).
       * 🟢 `collapsed=false` 면 **DOM 이 전과 같다** — 기존 계약이 그대로 유효하다.
       */}
      <Fold collapsed={collapsed} label={`${heading} ${evidence.length}건`}>
      {/* 🔴 두 문구는 CPO 가 지정한 고정 문장이다 — 요약하거나 바꾸지 않는다. */}
      <p className="mt-0.5 text-[11px] text-text-tertiary">{TRANSIENT_NOTICE}</p>
      <p className="text-[11px] text-text-tertiary">{TRANSIENT_SCOPE_NOTICE}</p>

      <ul className="mt-2 space-y-2">
        {evidence.map((row) => {
          const market = marketText(row.market);
          const verdict = verdictDisplay(row);
          const confidence = priceConfidenceText(row);
          /**
           * 🔵🔵 `-03` — 🔴 **진단 영역에서만** 쓴다. 셀러 카드에는 나가지 않는다.
           *    이 배열이 CEO 가 「분석 보고서 같다」고 한 그 줄이다(「모델명 유사도 0%」·
           *    「브랜드 불일치」 — 긍정·부정·퍼센트가 섞인 **내부 진단 로그**).
           */
          const reasons = diagnostic ? (row.matchReasons ?? []).slice(0, 3) : [];
          /**
           * 🔴🔴 **원시 토큰이 그대로 나가고 있었다** — 전에는
           *    `[...blockers, ...conflicts].slice(0,2)` 를 그대로 찍어 화면에
           *    `MODEL_CODE`·`BRAND_UNCONFIRMED` 같은 **영문 내부 토큰** 이 노출됐다.
           * 🟢 말의 owner 는 `blocker-text.ts` 하나다 — 모르는 토큰은 「기타 사유」로 묶는다.
           * 🔴 중복은 접는다(blocker 와 conflict 가 같은 축을 가리킬 수 있다).
           */
          const blockersAll = Array.from(
            new Set(
              [...(row.crossSellerBlockers ?? []), ...(row.crossSellerConflicts ?? [])].map(
                blockerText,
              ),
            ),
          );
          const blockers = blockersAll.slice(0, 2);
          /**
           * 🔵 EVIDENCE-SURFACE-01 — **카드는 그대로, 상세에만** 근거를 펼친다.
           * 🔴 카드의 `blockers` 는 **2개 상한 그대로** 다(간결함 유지). 상세는
           *    `blockersAll` 전수를 쓴다 — 「2개만 보여서 나머지를 못 봤다」를 없앤다.
           * 🔴 `matchReasons` 를 **그대로 찍지 않는다** — owner(`blocker-text.ts`)가
           *    내부 진단 줄(판정방법·판정근거·유사도 %)을 걸러 낸 결과만 쓴다.
           */
          const evidence = splitEvidenceReasons(row.matchReasons);
          const evidenceHold = Array.from(new Set([...evidence.hold, ...blockersAll]));
          /**
           * ══════════════════════════════════════════════════════════════════
           * 🔵🔵 CANDIDATE-LIST-UI-01 — **추가 근거 안내 «별도 줄»**(CPO ⒜ 승인)
           * ══════════════════════════════════════════════════════════════════
           *
           * 🔴🔴 **기존 판정을 덮지 않는다.** `verdictDisplay`(위 `verdict`)는 그대로
           *    `gt-verdict` 에 서고 이 줄은 **그 옆에 따로** 선다 — CPO 가 ⒝(라벨 교체)가
           *    아니라 ⒜(어휘 분리)를 고른 이유다. 「유사상품」이 **두 의미** 가 되는 것을
           *    막는다(기존 = `crossSellerVerdict SIMILAR` · 이 줄 = 핵심 일치 + 보조 차이).
           * 🔴 **판정을 만들지 않는다** — 이미 계산된 값만 읽는다(threshold · 8축 · 가격 **0**).
           * 🟢 `splitEvidenceReasons` 산출(`evidence`)을 **그대로** 넘긴다(재계산 0).
           * 🔴 이미지 축은 **대조 가능성** 이다 — 한쪽만 있으면 실물을 가를 수 없다
           *    (C22 는 원본 7장 · 후보 **0장** 이고 CEO 가 「이미지 비교 필요」라 했다).
           */
          const probability = classifySellerProbability({
            crossSellerBlockers: row.crossSellerBlockers,
            crossSellerConflicts: row.crossSellerConflicts,
            matchTruth: row.matchTruth,
            agreement: evidence,
          });
          const hasOriginImage = originImageUrl != null;
          const hasCandidateImage = row.imageUrl != null;
          const display = resolveSellerDisplay({
            result: probability,
            conflicts: row.crossSellerConflicts,
            imageEvidence:
              hasOriginImage && hasCandidateImage
                ? "BOTH"
                : hasOriginImage || hasCandidateImage
                  ? "ONE_SIDE"
                  : "NONE",
          });
          return (
            <li key={row.discoveredUrl} className="rounded border border-border/60 p-2">
              {/* 🔴🔴 WU-028 — 한 줄: **출처 · 판정 · 시장**. 출처가 행에 있어야
                  「내가 넣은 판매처가 처리된 결과」임이 결과부에서 바로 읽힌다. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {row.source && (
                  <span
                    data-testid="gt-source"
                    className="rounded bg-primary/10 px-1 text-[10px] font-medium text-primary"
                  >
                    {SOURCE_LABEL[row.source]}
                  </span>
                )}
                {/* 🟢 판정 — **라벨 owner 가 정한 말**. 내부 enum 을 노출하지 않는다. */}
                <span data-testid="gt-verdict" className="text-[11px] font-medium text-text-primary">
                  {verdict ? `${verdict.icon} ${verdict.label}` : "판정 미확인"}
                </span>
                {/**
                 * 🔵🔵 CANDIDATE-LIST-UI-01 — **추가 근거 안내.** 🔴 위 `gt-verdict` 와
                 *    **다른 노드** 다(덮지 않는다 · CPO ⒜). 말의 owner 는
                 *    `seller-probability.ts` 이고 이 파일은 문구를 만들지 않는다.
                 */}
                <span
                  data-testid="gt-display-state"
                  className="rounded bg-surface px-1 text-[10px] font-medium text-text-secondary"
                  title={display.reason}
                >
                  {display.label}
                </span>
                {/* 🔴 시장은 확인된 경우에만 — UNKNOWN 이면 이 뱃지가 «없다». */}
                {market && (
                  <span data-testid="gt-market" className="rounded bg-surface px-1 text-[10px] text-text-secondary">
                    {market}
                  </span>
                )}
              </div>
              {/**
               * 🔵🔵 CANDIDATE-LIST-UI-01 — **사유를 «보이는 글자» 로 적는다.**
               * 🔴 `title` 속성(툴팁)으로만 두지 않는다 — CPO: 「`NEEDS_REVIEW` 는
               *    **이미지가 없다는 사실을 숨기지 않아야** 한다」. 툴팁은 숨긴 것이다.
               * 🟢 문구는 `seller-probability.ts` 가 만든 것을 **그대로** 쓴다.
               */}
              <p data-testid="gt-display-reason" className="mt-0.5 text-[10px] text-text-tertiary">
                {display.reason}
              </p>
              {/**
               * 🔴🔴 WU-132 ④ — **원본 ↔ 후보 사진을 나란히.** 이것이 셀러가
               *    「동일상품인가」를 실제로 가르는 수단이다(글자만으로는 못 가른다 —
               *    WU-099 에서 측정됐다).
               * 🔴 한쪽이 없으면 그 칸에 **「이미지 없음」이라고 적는다** — 다른 상품
               *    사진으로 메우지 않는다(그러면 판단 자체가 거짓이 된다).
               */}
              {showImagePair && (
                <div data-testid="gt-image-pair" className="mt-1 grid grid-cols-2 gap-2">
                  {/* 🔵 UIRD-2 — 두 칸이 **같은 `cardImage`** 를 쓴다(크기·실패 처리 동일). */}
                  <figure className="m-0">
                    <figcaption className="text-[10px] text-text-tertiary">{ORIGIN_IMAGE_LABEL}</figcaption>
                    {cardImage("gt-origin-image", originImageUrl, originTitle ?? ORIGIN_IMAGE_LABEL)}
                  </figure>
                  <figure className="m-0">
                    <figcaption className="text-[10px] text-text-tertiary">{CANDIDATE_IMAGE_LABEL}</figcaption>
                    {cardImage("gt-candidate-image", row.imageUrl, row.title ?? CANDIDATE_IMAGE_LABEL)}
                  </figure>
                </div>
              )}
              {/* 🔴 WU-028 — **무엇이** 그 가격인지. domain 만 있을 때는 링크를 열어야 알았다. */}
              {row.title && (
                <p data-testid="gt-title" className="mt-1 truncate text-[11px] text-text-primary">
                  {row.title}
                </p>
              )}
              {/* 🔴 WU-028 — **판매처와 가격을 같은 줄에** 둔다(흩어지면 연결이 끊긴다). */}
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <a
                  data-testid="gt-url"
                  href={row.discoveredUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="truncate text-[11px] text-text-tertiary underline"
                >
                  {row.domain}
                </a>
                {/* 🔴 통화 그대로 · 환산 없음 */}
                <span data-testid="gt-price" className="shrink-0 text-[11px] font-medium text-text-secondary">
                  {priceText(row)}
                </span>
              </div>
              {/**
               * 🔵🔵🔵 MI-SELLER-PRICE-COMPARISON-UI-1 B-1 — **원 통화 «옆에» 원화 환산.**
               *
               * 🔴🔴 **원본 줄을 덮지 않는다** — 위 `gt-price`(`GBP 37`)는 한 글자도
               *    바뀌지 않았다. 이 줄은 **추가** 다(통화 ISO 그대로 유지).
               * 🔴 값은 **서버가 환산한 것** 이고 이 파일은 포맷만 한다(환산 owner 하나).
               * 🔴 KRW 후보 · 가격 없음이면 `null` 이라 **줄이 서지 않는다**.
               * 🔴 환산 실패는 「원화 환산 불가」로 적고 **금액을 만들지 않는다**.
               */}
              {priceKrwText(row) && (
                <p
                  data-testid="gt-price-krw"
                  className="text-[11px] tabular-nums text-text-tertiary"
                >
                  {priceKrwText(row)}
                </p>
              )}
              {/* 🔴🔴 WU-028 — 가격 **바로 아래** 에 신뢰도와 미반영 사실을 적는다.
                  이것이 「가격은 있는데 왜 판매판정엔 없나」를 그 자리에서 답한다. */}
              {confidence && (
                <p data-testid="gt-price-confidence" className="text-[11px] text-text-tertiary">
                  {confidence}
                </p>
              )}
              {/**
               * 🔴🔴 WU-132 ② — **재고를 가격 옆에서 말한다.** 「동일상품이고 가격도
               *    확인됐는데 품절」이면 그 가격은 경쟁가격이 아니다(기존 국내 집계
               *    owner 가 품절을 빼는 그 이유).
               * 🔴 `null` 을 「판매중」으로 적지 않는다 — 세 상태를 그대로 가른다.
               */}
              <p data-testid="gt-stock" className="text-[11px] text-text-tertiary">
                {stockText(row.soldOut)}
              </p>
              {/* 🟢 판정의 한 줄 근거도 owner 가 들고 있다 — 화면이 새로 쓰지 않는다. */}
              {verdict && (
                <p data-testid="gt-verdict-note" className="mt-0.5 text-[11px] text-text-tertiary">
                  {verdict.note}
                </p>
              )}
              {/* 🔴 근거 없이 판정만 보여주지 않는다(기존 정책 N-4.11 STEP2 와 같은 원칙). */}
              {reasons.length > 0 && (
                <p data-testid="gt-reasons" className="mt-1 text-[11px] text-text-tertiary">
                  {reasons.join(" · ")}
                </p>
              )}
              {/**
                * 🔵 `-03` — **경고는 한 줄** 이고 어휘는 `-02` 와 **같은 상수** 를 쓴다
                *    (화면 두 곳이 같은 뜻을 다른 말로 하지 않는다).
                * 🔴 긴 설명문을 새로 만들지 않는다(CPO §7).
                */}
              {blockers.length > 0 && (
                <p data-testid="gt-blockers" className="mt-0.5 text-[11px] text-text-tertiary">
                  {CANDIDATE_WARNING_PREFIX} {blockers.join(" · ")}
                </p>
              )}
              {/**
                * 🔵🔵🔵 EVIDENCE-SURFACE-01 — **후보 상세 Evidence 영역**(CPO 승인).
                *
                * 🔴 **기본 접힘** — `open` 을 쓰지 않는다(WU-091 의 그 계약).
                * 🔴 둘 다 비어도 **영역을 숨기지 않는다** — 「근거가 없다」는 셀러가
                *    알아야 하는 사실이고, 숨기면 「확인했는데 근거가 없다」와
                *    「아직 안 봤다」가 **같은 화면** 이 된다(이 저장소의 그 원칙).
                */}
              <details data-testid="gt-evidence" className="mt-0.5">
                <summary className="cursor-pointer text-[11px] text-text-tertiary">
                  ▸ {EVIDENCE_SUMMARY_LABEL}
                </summary>
                <div className="mt-1 space-y-0.5 border-l border-border/40 pl-2">
                  <p data-testid="gt-evidence-agree" className="text-[11px] text-text-tertiary">
                    {EVIDENCE_AGREE_LABEL} —{" "}
                    {evidence.agree.length > 0 ? evidence.agree.join(" · ") : EVIDENCE_NONE_TEXT}
                  </p>
                  <p data-testid="gt-evidence-hold" className="text-[11px] text-text-tertiary">
                    {EVIDENCE_HOLD_LABEL} —{" "}
                    {evidenceHold.length > 0 ? evidenceHold.join(" · ") : EVIDENCE_NONE_TEXT}
                  </p>
                  {/* 🔴 CPO §3 「출처」 — 어휘는 카드 뱃지와 **같은 상수** 다. */}
                  {row.source && (
                    <p data-testid="gt-evidence-source" className="text-[11px] text-text-tertiary">
                      {EVIDENCE_SOURCE_LABEL} — {SOURCE_LABEL[row.source]}
                    </p>
                  )}
                </div>
              </details>
              {/**
               * 🔴🔴 WU-081 — **사람 검토.** `onReview` 가 없으면 이 블록은 **렌더되지 않는다**
               *    (기존 두 구역이 그 상태다 — 한 픽셀도 바뀌지 않는다).
               * 🔴 위의 `gt-verdict`(시스템 판정)를 **덮지 않는다.** 둘이 같은 행에 **공존** 한다.
               */}
              {onReview && (
                <div data-testid="gt-human-review" className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/40 pt-1">
                  <span className="text-[11px] text-text-tertiary">CEO 검토</span>
                  {/**
                   * 🔴🔴 WU-131 §8 — **네 개를 전부 둔다.** 「유사」와 「보류」가 없으면
                   *    애매한 후보를 억지로 동일/다름에 밀어 넣게 되고 그것이 GT 를 오염시킨다.
                   * 🟢 `data-testid` 는 어휘에서 **파생** 한다 — 버튼을 더할 때 좌표가 갈라지지 않는다.
                   */}
                  {HUMAN_REVIEW_VALUES.map((v) => (
                    <button
                      key={v}
                      type="button"
                      data-testid={`gt-review-${v.toLowerCase()}`}
                      aria-pressed={review?.[row.discoveredUrl] === v}
                      onClick={() => onReview(row.discoveredUrl, v)}
                      className={`rounded border px-1.5 py-0.5 text-[11px] hover:bg-surface ${
                        review?.[row.discoveredUrl] === v
                          ? "border-primary font-medium text-primary"
                          : "border-border text-text-primary"
                      }`}
                    >
                      {HUMAN_REVIEW_BUTTON[v]}
                    </button>
                  ))}
                  {review?.[row.discoveredUrl] && (
                    <span data-testid="gt-review-result" className="text-[11px] font-medium text-text-primary">
                      검토 결과: {HUMAN_REVIEW_LABEL[review[row.discoveredUrl]]}
                    </span>
                  )}
                  {/* 🔴 WU-131 §8 — 「저장 성공 여부」를 화면이 **직접 말한다**. */}
                  {saveState?.[row.discoveredUrl] && (
                    <span data-testid="gt-review-save" className="text-[11px] text-text-tertiary">
                      {SAVE_STATE_TEXT[saveState[row.discoveredUrl]]}
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      </Fold>
    </section>
  );
}

/**
 * 🔴🔴 WU-136 §D/§E — **접힘 하나를 두 곳이 같이 쓴다.**
 *
 * 🔴 `collapsed=false` 면 **`<details>` 를 만들지 않는다** — 머리 문구를 그대로
 *    `<p>` 로 그린다. 그래서 기존 구역의 DOM 이 **한 노드도 바뀌지 않는다**(계약 보존).
 * 🔴 `open` 속성을 **받지 않는다** — 「기본 접힘」이 계약이다(WU-091 ①).
 */
function Fold({
  collapsed,
  label,
  children,
}: {
  collapsed: boolean;
  label: string;
  children: ReactNode;
}): JSX.Element {
  if (!collapsed) {
    return (
      <>
        <p className="text-[11px] font-medium text-text-secondary">{label}</p>
        {children}
      </>
    );
  }
  return (
    <details data-testid="candidate-fold">
      <summary className="cursor-pointer text-[11px] font-medium text-text-secondary">▸ {label}</summary>
      {children}
    </details>
  );
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 WU-131 — **📚 이전에 확인한 후보** (검토 이력)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 왜 별 구역인가 — 위 구역들은 **「이번 조회에서 나온 것」** 이고 여기는
 * **「예전에 봤고 지금은 검색에 안 걸릴 수도 있는 것」** 이다. 🔴 수명이 다르면
 * 구역도 달라야 한다(WU-022 가 같은 이유로 구역을 갈랐다).
 *
 * 🔴 **셀러 판단과 시스템 판정을 같은 줄에 «나란히»** 적는다 — 그 불일치가 GT 다.
 * 🔴 판단이 없는 행도 보여준다(⚪ 미판단) — 「본 적 있다」도 이력이다.
 */
export const REVIEW_HISTORY_HEADING = "📚 이전에 확인한 후보";
export const REVIEW_HISTORY_EMPTY = "이 상품에 대해 이전에 확인한 후보가 없습니다.";

export interface ReviewHistoryRow {
  candidateUrl: string;
  candidateDomain: string | null;
  candidateTitle: string | null;
  priceAmount: number | null;
  priceCurrency: string | null;
  market: string | null;
  systemVerdict: string | null;
  matchTruth: string | null;
  humanVerdict: HumanReview | null;
  /** 🔵 D2(STAGE 2) — 사람이 적은 판단 근거. 🔴 재진입에서 **그대로 복원** 된다. */
  humanNote?: string | null;
  source: string;
  lastSeenAt: string;
  reviewedAt: string | null;
}

/** 🟢 날짜는 **그대로** 적는다 — 상대시간("3일 전")을 지어내지 않는다. */
function dayText(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function ReviewHistorySection({
  rows,
  testId = "review-history",
}: {
  rows?: ReviewHistoryRow[] | null;
  testId?: string;
}): JSX.Element | null {
  if (!rows) return null;
  return (
    <section data-testid={testId} className="mt-3 rounded-md border border-border bg-surface/40 p-2">
      {/**
       * ════════════════════════════════════════════════════════════════════════
       * 🔴🔴🔴 WU-145 ③ — **구역은 두고 그 «안» 을 접는다** (CPO 작업지시)
       * ════════════════════════════════════════════════════════════════════════
       *
       * 🔴 CPO: 「`▸ 판단 근거` 그 안에서도 **전체 후보를 기본 노출하지 않는다**」 ·
       *    「1차 화면에 후보 URL·이미지·blocker 목록을 **펼쳐 놓지 않는다**」.
       *
       * 🔴🔴 **이 구역이 그 지시에 걸린 «유일한» 자리였다**(실측): 같은 접힘 안의 다섯
       *    구역은 전부 `GeminiTransientCandidates … collapsed` 라 **이미 `Fold` 를 쓰는데**
       *    (`candidate-fold`) 이 구역만 `<ul>` 을 **인라인으로** 그렸다 ⟹ `▸ 판단 근거` 를
       *    열면 **📚 이력 전부**(URL · 가격 · 두 판단 · 날짜)가 한꺼번에 펼쳐졌다.
       * 🔴 그리고 WU-141-R1 STEP 4 가 `recordSeenCandidates` 를 되살린 뒤 이 구역은
       *    **본 후보 전부로 채워진다** ⟹ 가장 길어질 구역이 **유일하게 안 접혀 있었다**.
       *
       * 🟢 그래서 **같은 `Fold` 를 쓴다** — 새 컴포넌트 0 · 새 라벨 체계 0 ·
       *    `open` **없음**(기본 접힘이 계약이다 · WU-091 ①).
       * 🔴 **출처 축을 없애지 않았다**(WU-130 계약) — 머리 문구 `REVIEW_HISTORY_HEADING` 이
       *    접힘 **라벨로** 그대로 간다(「추가 검토 후보」 하나로 합치면 출처가 사라진다).
       * 🔴 행·데이터·testid(`rh-*`)는 **한 글자도 바뀌지 않았다** — React 는 `details` 가
       *    닫혀 있어도 자식을 렌더하므로 `wu-131` 의 DOM 계약이 그대로 유효하다.
       */}
      <Fold collapsed label={`${REVIEW_HISTORY_HEADING} ${rows.length}건`}>
      {rows.length === 0 ? (
        <p className="mt-0.5 text-[11px] text-text-tertiary">{REVIEW_HISTORY_EMPTY}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {rows.map((r) => (
            <li key={r.candidateUrl} data-testid="rh-row" className="rounded border border-border/60 p-2">
              {r.candidateTitle && (
                <p data-testid="rh-title" className="truncate text-[11px] text-text-primary">
                  {r.candidateTitle}
                </p>
              )}
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <a
                  data-testid="rh-url"
                  href={restoreStoredCandidateUrl(r.candidateUrl)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="truncate text-[11px] text-text-tertiary underline"
                >
                  {r.candidateDomain ?? r.candidateUrl}
                </a>
                {/* 🔴 통화 그대로 · 환산 0 · 없으면 「가격 미확인」 */}
                <span data-testid="rh-price" className="shrink-0 text-[11px] text-text-secondary">
                  {r.priceAmount != null && r.priceCurrency
                    ? `${r.priceCurrency} ${r.priceAmount.toLocaleString("ko-KR")}`
                    : PRICE_UNKNOWN_TEXT}
                </span>
              </div>
              {/* 🔴🔴 **두 판단을 나란히** — 한쪽이 다른쪽을 덮지 않는다는 사실이 화면에 보인다. */}
              <p className="mt-1 text-[11px] text-text-tertiary">
                <span data-testid="rh-system">이전 MI: {r.systemVerdict ?? r.matchTruth ?? "판정 없음"}</span>
                {" · "}
                <span data-testid="rh-human" className="font-medium text-text-primary">
                  셀러 판단: {r.humanVerdict ? HUMAN_REVIEW_LABEL[r.humanVerdict] : "⚪ 미판단"}
                </span>
              </p>
              <p data-testid="rh-seen" className="text-[11px] text-text-tertiary">
                마지막 확인일 {dayText(r.lastSeenAt) ?? "-"}
                {r.reviewedAt ? ` · 판단일 ${dayText(r.reviewedAt)}` : ""}
                {` · 출처 ${r.source}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      </Fold>
    </section>
  );
}
