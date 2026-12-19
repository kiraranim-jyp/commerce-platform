"use client";

import { useState } from "react";
// MI-COLLECTION-GUARD-1 — "이 상품은 이미 수집했다"는 사실이 사는 곳.
import { useCollectOnce } from "./market-collection";
// MI-UX-FINAL-4 — 「📊 시장 가격 비교」 안에서는 접힘을 한 겹 벗는다.
import { MarketEvidenceFrame, MARKET_EVIDENCE_EMPTY, type MarketEvidenceVariant } from "./market-evidence-frame";
// MATCHING-UNIFY-1 — 해외와 같은 라벨을 쓰기 위한 공통 매핑.
// MI-UX-9 — 기본 노출 등급/그룹 순서/유사상품 상한도 같은 곳에서 가져온다.
import {
  DEFAULT_TIER_ORDER,
  defaultLimitForTier,
  domesticEvidenceNote,
  domesticMatchDisplay,
  identityMatchDisplay,
  // MI-MATCHING-INTEGRATION-2 — "애초에 목록에 설 수 있는 후보인가"를 정하는
  // 단 하나의 문. 국내/해외 두 표가 같은 함수를 부른다.
  mayShowCandidate,
  tierGroupLabel,
  type MatchDisplayTier,
} from "./match-display";
import { isCandidateInMiList } from "./candidate-eligibility";
// MI-UX-9 §4 — 통화 표시를 한 곳에서. §10 — 검색 상태 5종 구분.
import { formatMoney } from "@/lib/price-truth";
import { CandidateComparison } from "./CandidateComparison";
import { deriveSearchSourceStatus, searchSourceStatusDisplay } from "@/lib/search-source-status";

type MatchLevel = "very_high" | "high" | "medium" | "low";

const MATCH_LEVEL_BADGE_CLASS: Record<MatchLevel, string> = {
  very_high: "bg-success-soft text-success",
  high: "bg-success-soft text-success",
  medium: "bg-warning-soft text-warning",
  low: "bg-background text-text-tertiary",
};

const MATCH_LEVEL_ICON: Record<MatchLevel, string> = {
  very_high: "🟢",
  high: "🟢",
  medium: "🟡",
  low: "⚪",
};

/** P-19-B Sprint 6/9(CPO 지시, 2026-09-02) — "SKU·모델코드 등 식별자 근거 없이는
 * 동일상품 확인이라고 부르지 않는다" 원칙을 배지 문구 자체에도 고정한다.
 * TEXT_CONFIRMED/SIMILAR는 둘 다 식별자 증거가 없는(modelCode="unavailable")
 * 경우이므로(match-truth.ts의 deriveMatchTruth 참고) 텍스트 점수가 아무리 높아도
 * "동일상품"이라고 부르지 않고 동일하게 "비교상품"으로 표시한다 — 이전(P-7-B)
 * 버전은 TEXT_CONFIRMED를 "동일상품 가능성 높음"으로 불러 정책과 문구가
 * 어긋났다. matchTruth가 있으면 그걸 우선 배지로 쓰고, 없으면(구버전 응답 등)
 * 기존 matchLevel 배지로 그대로 폴백한다 — 하위호환, 회귀 없음. */
type MatchTruth = "EXACT_IDENTIFIER" | "STRONG_IDENTIFIER" | "TEXT_CONFIRMED" | "SIMILAR" | "CONFLICT" | "INSUFFICIENT_EVIDENCE";

/* MATCHING-UNIFY-1(CPO 지시, 2026-09-06) — 라벨 맵을 match-display.ts로
   통합했다. 기존에는 국내가 SIMILAR을 "🟡 비교상품"으로, 해외가 "⚪ 유사상품"
   으로 불러서 같은 판정이 화면마다 다른 신뢰도로 보였다. 판정값과 가격 반영
   정책(EXACT/STRONG만 동일상품 가격)은 변경 없이 문구만 통일한다. */


/**
 * P-24 Sprint 2(CPO 지시, 2026-09-02) — 실측(PèPè): 진짜 동일상품(포레포레,
 * matchTruth=STRONG_IDENTIFIER, SKU 일치)의 confidence는 0.42(matchLevel="low")인
 * 반면, 식별자 근거 없는 비교상품(듀베베, matchTruth=SIMILAR)은 confidence
 * 0.72(matchLevel="medium")였다 — 텍스트 유사도 점수는 식별자 매칭보다 항상
 * 낮게 나올 수 있다. 이 화면이 `matchLevel !== "low"`(구식 confidence 필터,
 * matchTruth 도입 이전 로직)로 기본 노출을 걸러서, 진짜 동일상품이 "매칭
 * 불확실 더보기" 뒤로 숨고 비교상품이 대표로 보이는 버그였다. priceTierFromLink()
 * (domestic-product-link.ts)와 동일한 6분기 판정을 그대로 재사용한다 — 새 매칭
 * 로직 아님, matchTruth가 없는(레거시) 응답만 기존 matchLevel 폴백을 쓴다. */
export type PriceTier = "EXACT" | "COMPARISON" | "EXCLUDED";
export function tierForCandidate(c: Pick<Candidate, "matchTruth" | "matchLevel">): PriceTier {
  if (c.matchTruth === "EXACT_IDENTIFIER" || c.matchTruth === "STRONG_IDENTIFIER") return "EXACT";
  if (c.matchTruth === "TEXT_CONFIRMED" || c.matchTruth === "SIMILAR") return "COMPARISON";
  if (c.matchTruth === "CONFLICT" || c.matchTruth === "INSUFFICIENT_EVIDENCE") return "EXCLUDED";
  if (c.matchLevel === "very_high" || c.matchLevel === "high") return "EXACT";
  if (c.matchLevel === "medium") return "COMPARISON";
  return "EXCLUDED";
}

/** MI-UX-9(CPO 지시, 2026-09-07 §5) — 표를 3분류(EXACT/COMPARISON/EXCLUDED)가
 * 아니라 셀러가 실제로 보는 매칭 등급(동일상품 / 동일상품 추정 / 유사상품)으로
 * 묶기 위한 매핑. tierForCandidate()는 "가격 반영 정책"을 말하는 축이라 그대로
 * 두고(회귀 테스트가 있다), 여기서는 "화면에서 어느 그룹에 넣을지"만 정한다.
 * 판정값 자체는 변환하지 않는다 — domesticMatchDisplay가 이미 하는 매핑을 쓴다. */
function displayTierForCandidate(c: Pick<Candidate, "matchTruth" | "matchLevel" | "crossSellerVerdict">): MatchDisplayTier {
  /** 🔵 CORE SPRINT 3 세션 3 — Identity(crossSellerVerdict) 먼저. */
  if (c.matchTruth) return identityMatchDisplay(c.matchTruth, c.crossSellerVerdict).tier;
  // 구버전 응답(matchTruth 없음) 폴백 — 기존 배지 폴백과 같은 기준을 쓴다.
  if (c.matchLevel === "very_high" || c.matchLevel === "high") return "SAME";
  if (c.matchLevel === "medium") return "PRESUMED_SAME";
  return "UNKNOWN";
}

export interface Candidate {
  title: string;
  url: string;
  /**
   * 🔴🔴 WU-091 — **서버는 이 값을 «이미» 보내고 있었다.**
   *    `/api/domestic-price-sources/search` 가 후보 객체를 통째로 직렬화하므로
   *    (`NextResponse.json({ ok: true, results })`) `facts` 가 그대로 온다.
   *    화면 타입이 **선언하지 않아서** 품번을 쓰지 못하고 있었을 뿐이다.
   *    ⟹ 🟢 **서버/판정 변경 0** · 선언 한 칸.
   */
  facts?: { brandModelCode?: string | null } | null;
  /**
   * 🔵 MI-CANDIDATE-ELIGIBILITY-01 — **서버가 «이미» 보내는 두 칸을 선언한다.**
   *    WU-091 과 **같은 자리** 다(라우트가 후보 객체를 통째로 직렬화한다) ⟹
   *    🟢 서버·판정 변경 **0** · 선언 두 칸.
   * 🔴 진입 자격 술어가 이 둘을 읽는다(브랜드 연결 · 명확한 충돌).
   */
  brand?: string | null;
  crossSellerBlockers?: string[] | null;
  price: { amount: number; currency: string } | null;
  regularPrice?: { amount: number; currency: string } | null;
  imageUrl: string | null;
  confidence: number;
  matchLevel?: MatchLevel;
  matchReasons?: string[];
  matchTruth?: MatchTruth;
  /** MATCHING-2.0-CORE — 교차판매처 판정. 없으면(undefined) 이 후보에 대해
   * 판정이 돌지 않았다는 뜻이다(양쪽 facts가 다 있어야 돈다). 화면은 이 값을
   * **읽기만** 한다 — 같은 비교를 여기서 다시 하지 않는다(match-display.ts의
   * mayShowCandidate 주석 참고). */
  crossSellerVerdict?: "SAME" | "PRESUMED_SAME" | "SIMILAR" | "UNKNOWN" | "CONFLICT";
  /** N-4.18-Q3 PART E-2 — 매칭 신뢰도와 완전히 분리된 축. true=품절 확인,
   * false=판매중 확인, null/undefined=그 사이트에서 확인할 방법이 없음(임의로
   * 판매중/품절 어느 쪽으로도 해석하지 않는다). */
  soldOut?: boolean | null;
}

/** N-4.18-Q3 PART E-4 — 재고 상태는 매칭 배지와 완전히 별도의 배지로 표시한다
 * (하나로 합치지 않는다). null/undefined는 "확인불가"이지 "판매중"이 아니다. */
function StockBadge({ soldOut }: { soldOut?: boolean | null }) {
  if (soldOut === true) {
    return (
      <span className="inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium bg-error-soft text-error">
        🔴 품절
      </span>
    );
  }
  if (soldOut === false) {
    return (
      <span className="inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium bg-success-soft text-success">
        🟢 판매중
      </span>
    );
  }
  return (
    <span className="inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium bg-background text-text-tertiary">
      ⚪ 재고 확인불가
    </span>
  );
}

/** N-4.18-Q3 PART E-5 — 할인이 있을 때만(정가 > 현재가) 정상가/현재가를 둘 다
 * 보여준다. 할인이 없으면 "판매가" 한 줄만 — 정상가를 중복 표시하지 않는다. */
function PriceCell({ candidate }: { candidate: Candidate }) {
  if (!candidate.price) return <span className="text-text-tertiary">—</span>;
  if (candidate.regularPrice && candidate.regularPrice.amount > candidate.price.amount) {
    return (
      <div className="space-y-0.5">
        {/* MI-UX-9 §4 — 통화 포맷은 formatMoney 하나만 거친다(₩ 하드코딩 제거). */}
        <div className="text-text-tertiary line-through">
          {formatMoney(candidate.regularPrice.amount, candidate.regularPrice.currency)}
        </div>
        <div className="font-medium text-text-primary">{formatMoney(candidate.price.amount, candidate.price.currency)}</div>
      </div>
    );
  }
  return <div>{formatMoney(candidate.price.amount, candidate.price.currency)}</div>;
}

interface SearchResult {
  shopId: string;
  shopName: string;
  domain: string;
  /** GOLF-01.5 축 C — 해외 패널과 같은 이유·같은 값(not_configured). */
  status: "ok" | "unsupported" | "error" | "not_configured";
  candidates: Candidate[];
  error?: string;
}

/** MI-COLLECTION-GUARD-1 — 한 번의 수집이 낳는 것 전부(해외 패널과 같은 규칙). */
interface DomesticCollection {
  results: SearchResult[];
  queriedAt: string;
}

/** 실제 조회. 부르는 곳은 상품당 최초 1회와 [가격비교 다시 검색] 둘뿐이다. */
async function collectDomesticPrices(input: {
  title: string;
  brand?: string;
  sourceUrl?: string;
  sku?: string;
  description?: string;
}): Promise<DomesticCollection> {
  let res: Response;
  try {
    res = await fetch("/api/domestic-price-sources/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error("검색 요청에 실패했습니다.");
  }
  const data = (await res.json().catch(() => null)) as {
    ok: boolean;
    results?: SearchResult[];
    error?: string;
  } | null;
  if (!data?.ok) throw new Error(data?.error ?? "검색에 실패했습니다.");
  return { results: data.results ?? [], queriedAt: new Date().toLocaleString("ko-KR") };
}

/** N-4.07(대표님 지시: "국내 키즈의류 수입아동복 편집샵 사이트를 기본 등록해서 비교해줘") —
 * ComparisonShopSearch(해외)와 완전히 같은 UX 패턴(자동 1회 검색 + 재검색 버튼 + 매칭등급
 * 배지 + 매칭 불확실(70% 미만) 접기)을 그대로 따른다. 국내 소스는 이미 KRW로만 표시되므로 환율 변환
 * 컬럼이 없다는 것만 다르다. 여기도 "가장 싼 가격을 자동으로 원본가격에 반영" 금지 원칙은
 * 동일하게 적용 — 읽기 전용 조회다. */
export function DomesticShopSearch({
  title,
  brand,
  sourceUrl,
  sku,
  description,
  originImageUrl,
  originPrice,
  open,
  onToggle,
  variant = "DRILL_DOWN",
}: {
  title: string;
  brand?: string;
  sourceUrl?: string;
  /** P0-A.29-C — 육안 비교용 원상품 대표 이미지/가격. 없으면 그 칸이 «이미지 없음»
   *  이 된다(다른 상품 사진으로 대체하지 않는다). */
  originImageUrl?: string | null;
  originPrice?: { amount: number; currency: string } | null;
  sku?: string;
  /** P-7-B(CPO 지시, 2026-08-29) — 설명문에서 뽑은 상품코드(예: "Article code:
   * 01195-VERNICE-NERO")를 국내 후보의 modelCode와 비교해 matchTruth를 계산하는
   * 데 쓴다. 없어도(undefined) 기존처럼 matchLevel 배지만 보여준다(하위호환). */
  description?: string;
  /**
   * MI-MARKET-EVIDENCE-1(CEO 지시, 2026-09-12) — 이 표는 이제 MI 🇰🇷 국내 시장
   * 요약의 **드릴다운 대상**이다.
   *
   * 그래서 기본 펼침(defaultOpen)을 버리고 바깥이 여는 접힘이 됐다. 요약이 위에
   * 있는데 표가 아래에서 함께 펼쳐져 있으면 같은 시장 사실이 한 화면에 두 벌
   * 서고, 그게 정확히 "MI를 짧게 만들면 근거가 사라지고, 근거를 되살리면 화면이
   * 길어진다"를 반복하게 만든 구조다. 조회는 그대로 마운트 시 자동으로 돈다 —
   * 접혀 있는 것은 표이지 데이터가 아니다(요약이 그 데이터 위에 서 있다).
   *
   * 둘 다 주지 않으면 예전처럼 스스로 여닫는다(CollapsibleSection의 비제어 모드).
   */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  /** MI-UX-FINAL-4 — 해외 패널과 같은 규칙(market-evidence-frame.ts). */
  variant?: MarketEvidenceVariant;
}) {
  /**
   * MI-COLLECTION-GUARD-1(CEO 지시, 2026-09-13) — 해외 패널과 **같은 병, 같은 약**.
   *
   * 여기 있던 `autoSearchedRef`도 인스턴스 수명이라, 탭을 옮기거나 「📊 시장 가격
   * 비교」를 접었다 펴는 것만으로 `POST /api/domestic-price-sources/search`가
   * 다시 나갔다 — 등록된 국내 편집샵을 전부 다시 뒤지는 요청이다. 보호장치를
   * 상품 수명으로 옮긴다(market-collection.ts).
   */
  const collection = useCollectOnce<DomesticCollection>(
    title ? `domestic:${sourceUrl || title}` : null,
    () => collectDomesticPrices({ title, brand, sourceUrl, sku, description }),
  );
  const { loading, error } = collection;
  const results = collection.data?.results ?? null;
  const queriedAt = collection.data?.queriedAt ?? null;

  return (
    // UX 2.3(CEO 지시, 2026-09-11) — 제목이 이 블록의 **의미**를 말하게 한다.
    // 여기 있는 가격은 한국 편집샵이 파는 값(국내 비교상품)이고, 판매 판단이
    // 서 있는 한국 시장의 경쟁가 근거다. "국내 가격비교"라는 이름은 바로 아래
    // 해외 블록과 같은 층위로 읽혀서, 둘이 같은 종류의 가격처럼 보였다.
    <MarketEvidenceFrame
      variant={variant}
      title="🇰🇷 한국 시장 · 국내 비교상품 (베타)"
      summary="판매처 · 상품 · 가격 · 재고 · 매칭상태 — MI 🇰🇷 국내 시장 요약의 원자료"
      open={open}
      onToggle={onToggle}
    >
      {/* MI-UI-1(CEO 지시, 2026-09-11: "글이 너무 많다") — 세 줄을 한 줄로 줄인다.
          지우지 않고 남긴 두 가지는 셀러의 행동을 바꾸는 사실이다: ① 여기 가격이
          판매가에 자동 반영되지 않는다(반영된다고 오해하면 가격을 안 정한다),
          ② 검색 대상 사이트를 어디서 늘리는지(결과가 적을 때 할 일). 어느 샵을
          뒤지는지는 아래 결과 표의 "판매처" 열이 이미 실제 이름으로 말한다. */}
      <p className="text-xs text-text-tertiary">
        참고용 조회 — 어떤 가격도 원본가격/판매가에 자동 반영되지 않습니다. 검색 대상은 설정 &gt; 국내
        가격비교에서 관리합니다.
      </p>
      {/* MI-COLLECTION-GUARD-1 — 국내 편집샵을 다시 뒤지는 유일한 통로. */}
      <button
        type="button"
        onClick={collection.recollect}
        disabled={loading || !title}
        className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
      >
        {loading ? "검색 중..." : "가격비교 다시 검색"}
      </button>
      {error && <p className="text-xs text-error">{error}</p>}
      {/* MI-UI-1 — "조회 시점:" 라벨은 🕒로 대신한다. 시각 값 자체는 그대로다
          (가격이 언제 기준인지는 판단에 직접 쓰이는 정보라 줄이지 않는다). */}
      {queriedAt && <p className="text-[10px] text-text-tertiary">🕒 {queriedAt}</p>}
      {results && <ResultHeadline results={results} title={title} brand={brand} />}
      {/* P0-A.29-D — 육안 확인 카드는 헤드라인의 «어느 분기» 와도 무관하게 선다.
          전 버전은 「동일상품 없음」 분기 안에만 있어서, 정작 동일상품을 찾은
          경우에는 눈으로 확인할 화면이 아예 없었다. 올릴 등급은 match-display 의
          isVisualCheckTier 가 정한다 — 여기서 다시 고르지 않는다. */}
      {results && (
        <CandidateComparison
          marketLabel="국내"
          origin={{ title, brand, imageUrl: originImageUrl ?? null, price: originPrice ?? null, sourceUrl }}
          rows={results.flatMap((r) =>
            (r.candidates ?? []).map((c) => ({
              shopName: r.shopName,
              tier: displayTierForCandidate(c),
              candidate: {
                title: c.title,
                url: c.url,
                price: c.price,
                imageUrl: c.imageUrl,
                matchReasons: c.matchReasons,
                /** 🔴 없으면 `null` 을 넘긴다 — 화면이 「없음」이라고 적는다(지어내지 않는다). */
                modelCode: c.facts?.brandModelCode ?? null,
              },
            })),
          )}
        />
      )}
      {results && (
        <ResultTable results={results} originTitle={title} originBrand={brand} originModelCode={sku} />
      )}
      {results?.length === 0 && <p className="text-xs text-text-secondary">{MARKET_EVIDENCE_EMPTY}</p>}
    </MarketEvidenceFrame>
  );
}

/** P-24 Sprint 2(CPO 지시, 2026-09-02) — "동일상품이 있으면 항상 대표"다.
 * matchLevel(구식 confidence) 기준을 버리고 tierForCandidate()(matchTruth
 * 우선)로 EXACT 존재 여부를 판단한다. */
function ResultHeadline({ results, title, brand }: { results: SearchResult[]; title: string; brand?: string }) {
  // MI-UX-9 §14 — 부분/변형 응답에서 candidates가 없어도 화면이 죽지 않는다.
  const countBy = (tier: PriceTier) =>
    results.reduce((n, r) => n + (r.candidates ?? []).filter((c) => tierForCandidate(c) === tier).length, 0);
  const exactCount = countBy("EXACT");
  const comparisonCount = countBy("COMPARISON");
  if (exactCount === 0 && comparisonCount === 0) {
    // MI-DOMESTIC-FIX-2 §A(CPO 지시, 2026-09-10) — 여기가 서로 다른 네 가지
    // 사실을 한 문장으로 뭉개던 자리다. "찾지 못했습니다"는
    //   ① 검색해봤는데 정말 없었다
    //   ② 결과는 있었는데 동일상품이라고 부를 근거가 없었다
    //   ③ 애초에 자동 검색을 지원하는 판매처가 없었다
    //   ④ 이번 요청이 실패했다
    // 를 전부 같은 말로 만들었다. 셀러가 해야 할 행동은 넷 다 다르다 —
    // ③은 직접 사이트를 봐야 하고, ④는 잠시 후 다시 누르면 된다.
    //
    // 판정 근거는 새로 만들지 않는다. deriveSearchSourceStatus가 이미 샵별로
    // 같은 구분을 하고 있고(MI-UX-9 §10) 결과 표에서도 쓰고 있다 — 헤드라인만
    // 그걸 안 보고 있었을 뿐이다. API 계약도 그대로다: 서버는 후보를 버리지
    // 않고 다 보내므로 candidates.length가 곧 원시 검색 결과 수다.
    const statuses = results.map((r) => deriveSearchSourceStatus(r));
    const searchedCount = statuses.filter((s) => s === "AUTO_SUPPORTED" || s === "NO_RESULT").length;
    const failedCount = statuses.filter((s) => s === "SEARCH_FAILED").length;
    const rawCount = results.reduce((n, r) => n + (r.candidates?.length ?? 0), 0);

    let headline: string;
    let detail: string;
    if (searchedCount === 0) {
      headline = "⚪ 자동 검색을 지원하는 국내 판매처가 없습니다";
      detail =
        "연결된 판매처가 모두 자동 비교를 지원하지 않아 검색 자체를 하지 못했습니다 — 국내에 상품이 없다는 뜻이 아닙니다.";
    } else if (rawCount > 0) {
      headline = "🟡 검색 결과는 있었지만 동일상품으로 확인된 것은 없습니다";
      detail = `국내 ${searchedCount}곳에서 ${rawCount}건을 찾았지만, 같은 상품이라고 볼 근거가 부족해 가격 비교에 쓰지 않았습니다.`;
    } else {
      headline = "⚪ 국내 검색 결과가 없습니다";
      detail = `자동 검색을 지원하는 국내 ${searchedCount}곳에서 검색했고, 결과가 없었습니다.`;
    }

    /**
     * 🔴🔴 WU-091 §4(CPO 지시 2026-10-19) — **네이버 검색 링크를 제거했다.**
     *    이유는 「링크가 위험해서」가 아니라 **흐름이 맞지 않아서** 다 —
     *    우리 후보 탐색 결과를 보여주는 자리에서 **외부 검색으로 빠뜨린다**.
     *    🔴 `brand`/`title` prop 은 **지우지 않았다** — 헤드라인 분기와
     *    상위 호출부가 쓰는 값이고, 지우면 그쪽이 깨진다.
     */
    return (
      <div className="space-y-1.5 rounded-md border border-border bg-background px-3 py-2.5 text-xs">
        <p className="text-text-secondary">{headline}</p>
        <p className="text-[11px] text-text-tertiary">{detail}</p>
        {failedCount > 0 && (
          <p className="text-[11px] text-text-tertiary">
            {failedCount}곳은 이번 검색이 실패했습니다 — 다시 검색하면 결과가 달라질 수 있습니다.
          </p>
        )}

      </div>
    );
  }
  // MI-DOMESTIC-FIX-1 §5(CPO 지시, 2026-09-09) — 여기서 "동일상품 확인"이라고만
  // 말하면 가격 패널이 동시에 "국내 가격 확인 불가"를 띄우는 모순이 생긴다.
  // tierForCandidate는 재고를 보지 않는 반면(그게 맞다 — 매칭 판정과 재고는
  // 별개 축이다), 가격 집계는 품절을 빼기 때문이다(price-history.ts summarizeFrom).
  // 그래서 찾은 게 전부 품절이면 그 사실을 그대로 말한다. 품절을 최저가에
  // 넣어서 해결하지 않는다 — 팔 수 없는 가격은 경쟁가격이 아니다.
  const matched = results.flatMap((r) => (r.candidates ?? []).filter((c) => tierForCandidate(c) !== "EXCLUDED"));
  if (matched.length > 0 && matched.every((c) => c.soldOut === true)) {
    return (
      <p className="rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-text-primary">
        ⚪ 국내에서 {matched.length}건을 확인했지만 모두 품절입니다 — 현재 판매중인 가격이 없어 국내 가격 비교는
        할 수 없습니다.
      </p>
    );
  }
  if (exactCount > 0) {
    // MATCHING-2.0-CORE(CEO 지시, 2026-09-13) — 등급이 섞여 있으면 섞여 있다고
    // 말한다. 지금까지는 🟢가 하나라도 있으면 🟡 건수가 헤드라인에서 통째로
    // 사라져서, 참고용으로만 써야 할 후보가 몇 건이나 있는지 셀러가 알 수 없었다.
    // 가격 판단에 쓰는 것은 여전히 🟢뿐이고, 바뀌는 것은 말하는 방식뿐이다.
    return (
      <p className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-xs text-success">
        🟢 국내 편집샵에서 동일상품을 {exactCount}건 확인했습니다
        {comparisonCount > 0 && <> · 🟡 참고 {comparisonCount}건(가격 판단에는 쓰지 않음)</>}.
      </p>
    );
  }
  return (
    <p className="rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
      🟡 동일상품은 확인되지 않았습니다 — 비교 가능한 유사상품이 {comparisonCount}건 발견되었습니다.
    </p>
  );
}

type CandidateRow = { shopId: string; shopName: string; candidate: Candidate | null; note?: string };

function CandidateRowTable({ rows }: { rows: CandidateRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[560px] border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-border bg-background text-text-secondary">
            {/* MI-REDEFINE-1 ⑥(CPO 지시, 2026-09-06) — 국내/해외 표의 정렬
                체계를 통일한다. 가격은 자릿수를 눈으로 비교하는 값이라
                우측 정렬해야 하는데 표 전체가 text-left라 좌측에 붙어 있었다.
                컬럼 구성 자체(해외에는 재고 없음)는 데이터가 다르므로
                억지로 맞추지 않는다 — 없는 재고를 만들지 않는다. */}
            <th className="whitespace-nowrap px-2 py-1.5 font-medium">판매처</th>
            <th className="px-2 py-1.5 font-medium">상품</th>
            <th className="whitespace-nowrap px-2 py-1.5 text-right font-medium">상품가격</th>
            <th className="whitespace-nowrap px-2 py-1.5 font-medium">재고</th>
            <th className="whitespace-nowrap px-2 py-1.5 font-medium">매칭상태</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const c = row.candidate;
            return (
              <tr key={`${row.shopId}-${i}`} className="border-b border-border align-top last:border-b-0">
                <td className="px-2 py-1.5 text-text-primary">🇰🇷 {row.shopName}</td>
                <td className="px-2 py-1.5">
                  {c ? (
                    <a href={c.url} target="_blank" rel="noreferrer" className="text-text-primary underline">
                      {c.title}
                    </a>
                  ) : (
                    <span className="text-text-tertiary">{row.note}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-text-secondary">
                  {c ? <PriceCell candidate={c} /> : "—"}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5">{c ? <StockBadge soldOut={c.soldOut} /> : "—"}</td>
                <td className="px-2 py-1.5">
                  {c?.matchTruth ? (
                    (() => {
                      const d = identityMatchDisplay(c.matchTruth, c.crossSellerVerdict);
                      return (
                        <div className="space-y-0.5">
                          <span
                            className={`inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${d.className}`}
                          >
                            {d.icon} {d.label}
                          </span>
                          <p className="text-[10px] text-text-tertiary">{d.note}</p>
                          {/* 🔴 MATCHING-FIX-01 Phase D(CEO 지시, 2026-09-16) —
                              EXACT_IDENTIFIER 와 STRONG_IDENTIFIER 는 같은 🟢 배지를
                              단다(등급이 곧 가격 정책이라 등급 자체는 건드리지
                              않는다). 그래서 «무슨 근거로 그 등급인지»를 배지 옆
                              한 줄로 말한다 — 품번이 완전히 맞은 것과 품번 없이
                              축이 맞은 것이 화면에서 같아 보이면 안 된다. */}
                          <p className="text-[10px] text-text-tertiary">{domesticEvidenceNote(c.matchTruth)}</p>
                          {/* MI-UX-9 §13 — "근거: A · B · C" 줄은 상세 정보라 기본
                              표에서 뺀다. 배지 + 한 줄 note까지가 기본, 상세 근거는
                              Market Intelligence의 "왜 동일상품인가?" 영역에서 본다.
                              matchReasons 데이터 자체는 응답에 그대로 남아 있다. */}
                        </div>
                      );
                    })()
                  ) : c?.matchLevel ? (
                    <div className="space-y-0.5">
                      <span
                        className={`inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${MATCH_LEVEL_BADGE_CLASS[c.matchLevel]}`}
                      >
                        {MATCH_LEVEL_ICON[c.matchLevel]}{" "}
                        {c.matchLevel === "very_high" || c.matchLevel === "high"
                          ? "동일상품"
                          : c.matchLevel === "medium"
                            ? "비교상품"
                            : "매칭 불확실"}
                      </span>
                      {/* MI-UX-9 §13 — 위 분기와 같은 이유로 상세 근거 줄 제거. */}
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** P-24 Sprint 2(CPO 지시, 2026-09-02) — 대표 노출 순서를 matchLevel(구식
 * confidence)이 아니라 tierForCandidate()(matchTruth 우선)로 그룹화한다.
 * EXACT 그룹을 항상 COMPARISON 그룹보다 먼저(위에) 렌더링한다 — "동일상품이
 * 있으면 비교상품보다 항상 먼저 보인다"는 절대 원칙을 컴포넌트 구조 자체로
 * 강제한다(정렬 순서에 기대지 않는다, CONFLICT/INSUFFICIENT_EVIDENCE/미지원/
 * 오류/후보없음은 전부 "더보기" 뒤로). */
/**
 * 🔴 MI-CANDIDATE-ELIGIBILITY-01 — **원상품 세 칸을 받는다.**
 *    🔴 진입 자격은 「원상품과의 연결」이라 원상품 없이는 판단할 수 없다.
 *    🟢 호출부가 **한 곳** 이고 그 값은 이 컴포넌트가 이미 props 로 받고 있다.
 */
function ResultTable({
  results,
  originTitle,
  originBrand,
  originModelCode,
}: {
  results: SearchResult[];
  originTitle: string;
  originBrand?: string;
  originModelCode?: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const allRows: CandidateRow[] = [];
  for (const r of results) {
    // MI-UX-9 §14 — candidates가 배열이 아닌 응답(부분/변형 응답)에서도 죽지
    // 않는다. searchSourceStatusDisplay가 그 경우를 "확인 불가"로 처리한다.
    if (r.status === "ok" && Array.isArray(r.candidates) && r.candidates.length > 0) {
      for (const c of r.candidates) {
        allRows.push({ shopId: r.shopId, shopName: r.shopName, candidate: c });
      }
      continue;
    }
    // MI-UX-9 §10/§15 — 상태 문구를 여기서 만들지 않는다. 특히 이전 코드는
    // `검색 실패: ${r.error}`로 서버 예외 원문을 셀러에게 그대로 노출했다.
    allRows.push({ shopId: r.shopId, shopName: r.shopName, candidate: null, note: searchSourceStatusDisplay(r).note });
  }

  // MI-UX-9 §5/§6 — 기본 노출은 매칭 가능성이 있는 등급만. CONFLICT(다른 상품
  // 가능성)와 UNKNOWN(근거 부족)은 가격 판단 근거가 될 수 없으므로 "더 보기" 뒤로.
  //
  // MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — 그 조건이 mayShowCandidate
  // 하나로 모였다. 등급뿐 아니라 "브랜드/상품 유형/대상/색상/품번 중 하나라도
  // 명시적으로 어긋났는가"와 최소 유사도까지 같은 문 하나가 본다(판정을 다시
  // 하지 않는다 — 이미 계산된 값을 읽는다).
  const mayShow = (c: Candidate) =>
    mayShowCandidate({
      tier: displayTierForCandidate(c),
      confidence: c.confidence,
      crossSellerVerdict: c.crossSellerVerdict,
    }) &&
    /**
     * 🔵🔵 MI-CANDIDATE-ELIGIBILITY-01 — **진입 자격 문을 하나 더 세운다.**
     *
     * 🔴🔴 CEO 실측(22건) — Versace·Diesel·Polo Ralph Lauren 이 Bobo Choses
     *    바지의 후보로 섰다. 위 `mayShowCandidate` ② 가 `PRESUMED_SAME` 을 **무조건**
     *    통과시키고, 그 등급은 「상품군 PANTS↔PANTS · 색상 BLUE · 대상 KIDS」 같은
     *    **일반 축** 으로 채워진다. ⟹ 사람이 비교할 것이 없는 후보가 목록에 섰다.
     * 🟢 그래서 **판정을 바꾸지 않고**(8축·threshold 0) **표시 자격** 만 더 본다.
     * 🔴 **「확인 불가」는 숨기지 않는다** — 술어가 `EXCLUDED` 만 거른다.
     * 🔴 `sku` 는 이 컴포넌트가 받은 **원상품 품번** 이고 DB 칸과 혼용하지 않는다.
     */
    isCandidateInMiList({
      originBrand: originBrand ?? null,
      originModelCode: originModelCode ?? null,
      originTitle: originTitle,
      candidateBrand: c.brand ?? null,
      candidateModelCode: c.facts?.brandModelCode ?? null,
      candidateTitle: c.title,
      /** 🟢 MCQ-02 — 운영 품번 확인 건초더미의 한 칸(`confirmBrandCodeInEvidence`). */
      candidateUrl: c.url ?? null,
      conflicts: c.crossSellerBlockers ?? null,
    });
  const visibleRows = allRows.filter((row) => row.candidate && mayShow(row.candidate));
  if (visibleRows.length === 0) return null;

  // §7 — 등급별로 묶고, 확정되지 않은 등급(🟡 추정 · ⚪ 유사 · 🔵 옵션 다름)만
  // 상위 3건으로 자른다. 🟢 동일상품은 자르지 않는다 — 그건 후보가 아니라
  // "이 상품이 저기에도 있다"는 사실의 목록이라, 넷째 판매처를 감추면 화면이
  // 시장을 실제보다 좁게 말한다. 잘린 나머지는 버리지 않고 "더 보기" 묶음으로
  // 넘어간다(데이터 삭제가 아니라 기본 노출량 제한).
  const groups = DEFAULT_TIER_ORDER.map((tier) => {
    const rows = visibleRows.filter((row) => displayTierForCandidate(row.candidate!) === tier);
    const limit = defaultLimitForTier(tier);
    return {
      tier,
      shown: limit == null ? rows : rows.slice(0, limit),
      overflow: limit == null ? [] : rows.slice(limit),
      total: rows.length,
    };
  }).filter((g) => g.total > 0);

  // GLOBAL-SOURCE-PRICE-POLICY-FINAL(CEO 확정, 2026-09-13) — **"더 보기"는 상한
  // 초과분만 받는다.**
  //
  // 직전 작업(7a3250b)은 상한은 넣었지만 mayShowCandidate를 통과하지 못한 것들을
  // 전부 "더 보기" 뒤로 보냈고, 그래서 화면에 `더 보기 (35건)`이 남았다. 그 35건은
  // 목록에 설 근거가 없다고 이미 판정된 후보들이다 — 접어 두는 것과 없는 것은
  // 다르다. 숫자가 보이는 순간 셀러는 "35건을 아직 안 봤다"고 읽고, 열어서 확인한
  // 뒤에야 볼 필요가 없었다는 걸 안다.
  //
  // 두 종류를 가른다:
  //   · 관련성이 낮아 목록에 설 수 없는 후보 → 아예 없다(hiddenRows를 쓰지 않는다).
  //   · 관련성은 통과했는데 상위 3건 밖인 후보 → "더 보기"에 남는다(g.overflow).
  // 데이터를 지우는 것이 아니라 그리지 않는 것이다 — 진단은 서버 응답에 그대로 있다.
  const moreRows = groups.flatMap((g) => g.overflow);
  return (
    <div className="space-y-2">
      {/* §7 — 기본 화면은 "무엇이 몇 건 있는지"를 한 줄로 먼저 보여준다. */}
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-text-secondary">
        {groups.map((g) => (
          <span key={g.tier}>
            {tierGroupLabel(g.tier)} {g.total}건
          </span>
        ))}
      </div>
      {groups.map((g) => (
        <div key={g.tier} className="space-y-1">
          <p className="text-[11px] font-medium text-text-primary">{tierGroupLabel(g.tier)}</p>
          <CandidateRowTable rows={g.shown} />
        </div>
      ))}
      {moreRows.length > 0 && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="text-xs text-primary underline hover:text-primary-hover"
          >
            {showAll ? "접기" : `더 보기 (${moreRows.length}건)`}
          </button>
          {showAll && <CandidateRowTable rows={moreRows} />}
        </div>
      )}
    </div>
  );
}
