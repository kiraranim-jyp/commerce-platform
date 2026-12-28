import type { CandidateIdentifierEvidence } from "@commerce/crawler";
import {
  canonicalizeProductUrl,
  compareModelCode,
  confirmBrandCodeInTitle,
  decideCandidateEvidence,
  extractForeignModelCode,
  fetchDomesticModelCode,
  isColorUnverified,
  isSelfReferenceCandidate,
  /**
   * 🔵🔵 COMMON-EVIDENCE-1 — 원상품 facts 의 **단일 owner**.
   * 🔴 `productFactsFromIdentityDna` + `attachProductEvidence` 합성이 **그 함수 안** 에 있다
   *    ⟹ 운영과 하니스가 갈릴 수 없다(Q-4 가 보던 그 갈림을 구조적으로 없앴다).
   */
  originFactsFromIdentityDna,
  summarizeIdentityEvidence,
  type IdentityEvidenceSummary,
  /** 🔵 취급 제외 브랜드(CEO 결정 2026-11-07) — 🔴 **판정이 아니라 사업 결정** 이다. */
  isExcludedCandidate,
  isExcludedOriginBrand,
  EXCLUDED_BRAND_LABEL,
  EXCLUDED_BRAND_NOTICE,
  refreshDomesticProductPrice,
  searchDomesticShops,
  /**
   * 🔵🔵 **SPRINT 2 — 단계별 실행 기록**(CEO 완료 조건: 「구현했다」가 아니라
   *    「확보 시점에 나머지가 멈췄다」를 **실행 기록으로** 증명한다).
   * 🔴 수집기는 **기록만** 한다 — 검색 범위·멈춤 조건·판정은 이 값으로 바뀌지 않는다.
   */
  createDomesticStageCollector,
  type DomesticStageSummary,
  withConfidence,
  enrichCandidatePrices,
  supportsDomesticIdentifierExtraction,
  type CandidateEvidenceDecision,
  type ComparisonCandidate,
  type ComparisonSearchResult,
  type MatchTruth,
  type ModelEvidenceResult,
} from "@commerce/crawler";
import { sourceFitsScopes } from "@commerce/category";
import {
  buildCrossSellerSearchQueries,
  productFactsFromIdentityDna,
  type ProductIdentityDna,
} from "@commerce/shared";
/** 🔴 CORE-2R-4 — 브랜드 한글 표기 **등록부**(실측 전용). 새 사전을 만들지 않았다. */
import { lookupBrandAlias } from "@commerce/crawler";
import { buildKoreanDiscoveryQueries } from "@commerce/shared";
import { isCollectableAccess } from "../../comparison-shops/_lib/comparison-shop";
/* 🔴 MI-GEMINI-INTEGRATION-005 — flag 기본 OFF. OFF 면 아래 분기가 한 줄도 돌지 않고
 *    기존 동작이 **100% 유지** 된다(§13). */
import {
  collectGeminiCandidatePool,
  isGeminiDiscoveryEnabled,
  normalizeCandidateUrl,
  type GeminiPoolMetrics,
} from "./gemini-candidate-pool";
/**
 * 🔴🔴 WU-024 — **두 번째 일시 후보 생산자.** Gemini 와 달리 flag 도 키도 비용도 없다.
 *    `candidateUrls` 가 비어 있으면 아래 분기가 **한 줄도 돌지 않는다** → 기존 동작 100% 유지.
 */
import { collectUrlCandidatePool, type UrlCandidatePoolMetrics } from "./url-candidate-pool";
/**
 * 🔴🔴 WU-130 — **세 번째 일시 후보 생산자.** flag 도 키도 외부 AI 도 없다 —
 *    이미 운영되는 해외 비교 판매처 검색(`/api/comparison/search` 가 쓰는 그 함수)을
 *    `/check` 가 **스스로** 한 번 돌린다. 🔴 지금까지 그 검색은 **화면에서만** 돌았고
 *    그래서 그 후보들이 MI 와 해외 금액 집계에 **한 번도 들어가지 못했다.**
 */
import { collectOverseasAutoPool, type OverseasAutoPoolMetrics } from "./overseas-auto-pool";
/** 🟢 SEARCH-PROVIDER-07 — **검색만** 한다(URL 만 돌려준다). 후보 생성은 기존 pool 이 한다. */
import {
  collectWebSearchUrls,
  webSearchIdentityFromDna,
  type WebSearchPoolMetrics,
} from "./web-search-pool";
/**
 * 🔴🔴 CORE-2R-4 STEP 2 — **다섯 번째 일시 후보 생산자.** 등록부 검색이 `unsupported`
 *    로 끝난 국내 판매처의 **목록/브랜드 페이지** 를 1-hop/2-hop 으로 뒤져 **상세 URL**
 *    을 찾는다. 🔴 새 어댑터 0 · 새 검색엔진 0 · 사이트 전용 상수 0.
 */
import {
  collectDomesticListingUrls,
  isListingHopTarget,
  MAX_LISTING_HOP_SITES,
  type DomesticListingPoolMetrics,
} from "./domestic-listing-pool";
import {
  /** 🔴 CORE-2R-4 — 다섯 번째 일시 샵. 「국내 목록에서 찾아낸 상세 URL」의 출처다. */
  DOMESTIC_LISTING_SHOP_ID,
  DOMESTIC_LISTING_SHOP_NAME,
  WEB_SEARCH_SHOP_ID,
  WEB_SEARCH_SHOP_NAME,
  isTransientShopId,
  OVERSEAS_AUTO_SHOP_ID,
  /** 🔴 WU-132 — 네 번째 일시 샵. 「이전에 동일상품으로 판단한 URL」의 출처다. */
  REVIEWED_SAME_SHOP_ID,
  REVIEWED_SAME_SHOP_NAME,
  TRANSIENT_URL_SHOP_ID,
} from "./transient-candidates";
import {
  classifyCandidateMarket,
  type CandidateMarket,
  type CandidateMarketBasis,
} from "./candidate-market";
/**
 * 🔴 CORE-2AA — **키 규칙을 복제하지 않는다.** WU-131 계약 ⒞ 가 「호출부가 각자
 *    정규화하지 않는다」고 잠갔다(두 곳이 갈라지면 같은 후보가 다른 키가 된다).
 * 🔴 `verdict` 를 읽는 함수는 **가져오지 않는다** — URL 키 정규화기 하나뿐이다.
 */
import { reviewKey } from "./candidate-review";
import {
  type DomesticAggregationBasis,
  resolveDomesticAggregationProvenance,
  storableAggregationBasis,
  qualifiesForDomesticPriceAggregation,
  DOMESTIC_AGGREGATION_EXCLUSION_REASON,
  isPermanentLinkAllowed,
} from "./domestic-price-aggregation-basis";
import type { DomesticPriceSource } from "../../domestic-price-sources/_lib/domestic-price-source";
import { listDomesticPriceSources, recordDomesticSourceCheckAttempt } from "../../domestic-price-sources/_lib/domestic-price-source";
import {
  listDomesticProductLinks,
  priceTierFromLink,
  toDomesticMatchType,
  upsertDomesticProductLink,
  type DomesticMatchType,
  type DomesticPriceTier,
} from "../../domestic-price-sources/_lib/domestic-product-link";
import { buildMatchProvenanceReasons } from "../../domestic-price-sources/_lib/match-provenance";
import {
  findCachedVisionEvidence,
  MEDIA_RESOLUTION as VISION_MEDIA_RESOLUTION,
  observeVision,
  runVisionEvidence,
  VISION_MODEL as VISION_MODEL_NAME,
  VISION_PROMPT_VERSION,
  type VisionEvidence,
} from "./vision-evidence";
// P0-A.30.2 ㉠ — 관측 전용 저장소. 🔴 가격 경로는 이 표를 읽지 않는다.
import { hasVisionObservation, pickE1Candidate, recordVisionObservation } from "./vision-observation";
import { hasObservationToday, recordPriceObservations } from "./price-observations";
import { listedSizeOptions } from "./overseas-sourcing-cost";

/**
 * N-4.07 2차(대표님 지시: "동일상품 매칭 → 검증 → 가격관측 → 일자별 이력 →
 * 가격변동/마진 판단") — 국내 편집샵 파이프라인 전체를 한 함수로 묶는다.
 * runPriceCheck(해외 원가)와 나란히 존재하며 daily cron/수동 "지금 확인"이
 * 둘 다 호출한다.
 *
 * 절대 금지(migration 029 주석, 작업지시서 Part 2) — 검색으로 후보를 찾았다고
 * 바로 가격에 반영하지 않는다. STEP 1(매칭)에서 만든 링크가 verified=true인
 * 것만 STEP 2(가격 관측)에서 실제로 조회한다.
 *
 * N-4.18-C STEP3(대표님 지시: "등록상품의 Product DNA를 기준으로 최소한의
 * 후보만 찾는다") — 입력을 title/brand/sourceUrl/sku 개별 필드가 아니라
 * ProductIdentityDna 하나로 받는다. 검색 API에 보낼 검색어(searchTerm)는
 * buildDomesticShopQuery로 DNA 우선순위(SKU 단독 > 브랜드+모델명 > 브랜드+
 * 핵심 상품명)로 최소화하고, 동일상품 판정(scoreCandidateMatch)에 쓰는
 * title/brand/sku는 기존과 동일하게 원본 값을 그대로 넘긴다 — 검색어를
 * 좁히는 것과 매칭 신호를 넓게 쓰는 것은 별개 관심사다.
 */
export interface DomesticPriceCheckInput {
  snapshotId: string;
  dna: ProductIdentityDna;
  /** GLOBAL-MARKET ③-2(CPO 확정, 2026-09-11) — 어느 판매자의 편집샵 목록으로
   * 검색할지. 선택 인자로 두지 않는다 — 안 넘기면 조용히 "전체 카탈로그"로
   * 검색되어, 판매자가 꺼 둔 편집샵까지 매일 크롤링하고 그 가격이 링크로
   * 저장된다(끈 사실이 무의미해진다). 호출부는 requireUser()가 정한 값을
   * 그대로 넘긴다. */
  workspaceId: string;
  skipIfCheckedToday?: boolean;
  /** N-4.18-Q3 PART H-3-6(대표님 지시, 2026-08-27) — modelCode 증거(H-3-2)의
   * 해외측 원문 소스. ProductIdentityDna에는 없는 필드라(설계 원칙: "이미
   * 확보한 값만으로 DNA를 만든다") 이 함수 입력에만 선택적으로 추가한다 —
   * 없으면(undefined) modelCode 증거는 그냥 unavailable로 정직하게 처리되고
   * 기존 동작이 그대로 유지된다(호출부를 안 고쳐도 회귀 없음). */
  description?: string;
  /**
   * TTAEJYO 2.0(CEO 지시, 2026-09-12) — 이 상품에 맞는 국내 판매처 범위
   * (domestic_price_sources.category_scope와 대조할 값). resolveCategoryScopes가
   * 정한다.
   *
   * 선택 인자인 이유는 workspaceId와 정반대다. 안 넘기면 "전부 검색"이 되는데,
   * 그건 **오늘의 동작 그대로**라 넘기지 않은 호출부가 조용히 손해를 보지
   * 않는다(workspaceId는 안 넘기면 남의 설정을 무시하게 되므로 필수였다).
   */
  categoryScopes?: string[] | null;
  /**
   * 🔴🔴 WU-024 — **Registry 밖 후보 URL 을 이 확인 «한 번» 에만 공급한다.**
   *
   * 왜 선택 인자인가: 안 넘기면 **오늘 동작 그대로** 다(`categoryScopes` 와 같은
   * 성질 · `workspaceId` 와 반대). 넘기지 않은 호출부가 조용히 손해를 보지 않는다.
   *
   * 🔴 **저장되지 않는다.** 이 URL 로 만든 후보는 가상 샵 id 를 달고 들어오고
   *    `isTransientShopId` 가드가 `upsertDomesticProductLink` «앞» 에서 끊는다.
   *    등록부(`domestic_price_sources`)에 도메인이 추가되지 «않는다».
   * 🔴 **AI 가 만든 값이 아니다** — 셀러/운영이 공급한 문자열이고, 그 URL 이 그
   *    상품인지는 여전히 기존 MI 가 **페이지를 열어** 판정한다(승격된 원칙 그대로).
   */
  candidateUrls?: readonly string[];
  /**
   * 🔴🔴 WU-132 ⑥ — **이전에 셀러가 「동일상품」으로 판단한 후보 URL** 을 다시 넣는다.
   *
   * 왜 `candidateUrls` 와 **다른 칸** 인가 — 산출물의 **출처 배지가 갈려야** 한다.
   * 같은 칸에 넣으면 화면이 「🔗 직접 입력한 후보」라고 적고, 셀러는 자기가 넣지
   * 않은 URL 을 보며 「내가 넣었나?」로 읽는다(§7 출처 보존 · WU-130 과 같은 이유).
   *
   * 🔴 **사람 판단을 MI 판정으로 승격하지 않는다.** 이 경로가 하는 일은 「그 URL 을
   *    **다시 열어 본다**」 뿐이고 SAME/DIFFERENT 는 기존 판정기가 처음부터 다시 낸다.
   * 🔴 과거 `DIFFERENT`/`UNDECIDED` 는 호출부가 **넣지 않는다**(`SAME` 만 고른다).
   * 🔴 저장되지 않는다 — `REVIEWED_SAME_SHOP_ID` 를 달고 들어와 일시 가드가 끊는다.
   */
  /**
   * 🔵 SAVED-CANDIDATE-RECHECK(CPO 제한 승인 2026-12-25) — **저장된 후보 URL 만 다시 확인한다.**
   * 🔴 켜면 검색 생산자(국내 등록부 검색 · 해외 자동 검색 · Gemini)를 **부르지 않는다** —
   *    입력은 `candidateUrls`(호출부가 `candidate_reviews` 에서 고른 URL) 하나다.
   *    판정·가격 검증·자격 게이트는 기존 경로 그대로 탄다(새 판정 규칙 0).
   * 🟢 넘기지 않으면(`undefined`) 동작이 한 글자도 바뀌지 않는다.
   */
  savedRecheckOnly?: boolean;
  reviewedSameUrls?: readonly string[];
  /**
   * 🔴🔴 CORE-2R-4 STEP 2 — **국내 판매처 목록을 직접 뒤질 것인가.**
   *
   * 왜 «켜는 쪽» 이 선택 인자인가 — `candidateUrls`/`reviewedSameUrls` 와 **같은 규약** 이다:
   * 안 넘기면 **오늘 동작 그대로** 이고 그 경로가 **한 줄도 돌지 않는다**. 🔴 이 경로는
   * 외부 HTTP 를 쓰므로(사이트당 robots + 진입 + 목록) 호출부가 **비용을 알고** 켜야 한다.
   *
   * 🔴 **일괄 cron 에서는 켜지 않는다**(`trigger-domestic-price-check`). 그쪽은 전 상품을
   *    매일 도는 경로라 사이트당 HTTP 가 상품 수만큼 곱해진다 — 셀러가 **지금 보고 있는**
   *    상품의 「확인/다시 분석」에서만 켠다.
   */
  domesticListingHop?: boolean;
  /**
   * 🟢🟢🟢 SEARCH-PROVIDER-07 — **외부 Search Provider 를 상품당 «1회» 부를 것인가.**
   *
   * CPO 확정(2026-10-27) — 최종 Discovery Query 는 `"{MODEL_CODE}"` 하나이고
   * **1 Product = 1 Search** 다. 🔴 안 넘기면 **오늘 동작 그대로** 이고 그 경로가
   * **한 줄도 돌지 않는다**(`candidateUrls`/`domesticListingHop` 과 같은 규약).
   *
   * 🔴🔴 **일괄 cron 에서는 켜지 않는다** — 이 경로는 **외부에 과금** 된다(검색 1회당).
   *    전 상품을 매일 도는 경로에서 켜면 비용이 상품 수만큼 곱해진다.
   */
  webSearch?: boolean;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 CORE-2AA — **가격 자격(`VERIFIED_SAME`) 입력.** 위 `reviewedSameUrls` 와 «다르다»
   * ══════════════════════════════════════════════════════════════════════════
   *
   * ```
   * reviewedSameUrls      「그 URL 을 **다시 열어 본다**」      ⟹ 발견(discovery) 입력
   * verifiedSameUrlKeys   「그 URL 의 가격을 **쓸 자격이 있다**」 ⟹ 가격 자격 입력
   * ```
   * 🔴 **두 칸을 합치지 않는다.** 범위가 다르다 — 전자는 `snapshot ∪ originCode`,
   *    후자는 **`snapshot` 한정**(CPO 2026-10-25 · 「URL 전역 SAME 으로 만들지 않는다」).
   *    합치면 좁은 쪽이 **넓은 쪽으로 끌려간다**.
   *
   * 🔴🔴 **이 칸이 바꾸는 것은 `priceTier` 하나다.** `matchTruth` · `verified` ·
   *    `crossSellerVerdict` · `SAME_MIN_AXES` · `crossSellerReserved` 는 **한 글자도**
   *    바뀌지 않는다 ⟹ 자동 MI 는 계속 자기 판단(CONFLICT/SIMILAR/PRESUMED_SAME)을 말한다.
   *    🔴 CPO 가 거부한 ⒜(「`verified` 가 `matchTruth` 를 이기게 순서를 바꾼다」)가 **아니다** —
   *    `priceTierFromLink` 는 손대지 않고 **그 산출 위에 자격을 덮는** 별도 입력 경로다.
   *
   * 🔴 **정규화된 키** 다(`reviewKey`). 호출부가 정규화해서 넘긴다 — 두 곳이 각자
   *    정규화하면 같은 후보가 갈린다(WU-131 계약 ⒞ 와 같은 이유).
   * 🔴 안 넘기면 **오늘 동작 그대로** 다(빈 집합 ⟹ 자격 승격 0).
   */
  verifiedSameUrlKeys?: readonly string[];
  /**
   * 🔵 MI-HUMAN-JUDGMENT-PERSISTENCE-01 — **CEO 확정 재사용 집합**(원상품 식별자 축).
   * 🔴 가격 «자격» 입력이 아니다 — **분류·노출** 축이다.
   */
  ceoSameUrlKeys?: readonly string[];
  /** 🔴 CEO 가 **다른 상품으로 확정** 한 후보 — 자동 SAME 보다 **우선** 한다. */
  ceoDifferentUrlKeys?: readonly string[];
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 CORE-2AA — 가격 자격 owner **하나**. 순수 함수다(DB 0 · HTTP 0)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🟢 자동 tier 를 **인자로 받는다** — 계산을 복제하지 않는다(owner 는 여전히
 *    `priceTierFromLink` 다). 이 함수가 하는 일은 「자격이 있으면 `EXACT` 로 올린다」 하나다.
 *
 * 🔴 **내리지 않는다.** 자동이 이미 `EXACT` 면 그대로고, 자격이 없으면 **자동값 그대로** 다
 *    ⟹ 이 함수는 **단조(monotonic)** 다. 「사람이 판단하지 않았다」가 감점이 되면
 *    **검토를 안 한 상품의 가격이 사라진다**(기존 국내 수집 결과가 깨진다 · CPO 회귀 기준).
 *
 * 🔴 `SAME` 이 아닌 판단은 **애초에 이 집합에 들어오지 않는다**(리더가 걸렀다) —
 *    여기서 `DIFFERENT`/`UNCERTAIN` 을 다시 해석하지 않는다(해석 자리가 둘이 되면 갈린다).
 */
export function priceTierWithVerifiedSame(input: {
  url: string;
  autoTier: DomesticPriceTier;
  verifiedSameUrlKeys?: readonly string[];
}): DomesticPriceTier {
  if (!input.verifiedSameUrlKeys || input.verifiedSameUrlKeys.length === 0) return input.autoTier;
  const key = reviewKey(input.url);
  if (!input.verifiedSameUrlKeys.includes(key)) return input.autoTier;
  /** 🟢 셀러가 **이 스냅샷에서 이 URL 을** 동일상품으로 확정했다 ⟹ 가격을 쓸 자격이 있다. */
  return "EXACT";
}

/**
 * 🔴 상한을 «호출부 계층» 이 소유한다(모듈에 박지 않는다 — `gemini-candidate-pool` §9
 *    와 같은 규약). 🔴 API 라우트도 **이 값을 import 해서** 쓴다 — 두 곳이 다른 상한을
 *    갖지 않는다. 🔴 그리고 **공급 생산자 넷이 이 하나를 공유한다**(붙여넣기 ·
 *    재투입 · 국내 목록 · 웹 검색) — 생산자별로 쪼개지 않는다.
 *
 * ── 🔵 CANDIDATE-CAP-AND-LABEL-01 — **10 → 20**(CPO 판정 2026-10-31) ──────────
 * ```
 * 전 근거(WU-017)  붙여넣기 1회당 10 · URL 당 HTTP 1~2회 ⟹ 최악 20요청
 * 🔴 실측이 그 10 을 «제품 제약» 으로 만들었다(CORE-E2E-CANDIDATE-02):
 *    S1 B226AC010 공급 **19** → 상한 10 ⟹ **9건이 열리지도 않았고**
 *    그 9 안에 **human SAME 4건** 이 있었다(rboutique · tinyapple · eraldo ·
 *    cissywears · billsstore)
 * ⟹ 🔴 비용 보호가 아니라 **좋은 후보를 버리는 상한** 이었다
 * ```
 * 🔴 **무제한이 아니다** — 20 은 그 실측 공급량(19)을 전부 통과시키는 최소값이고
 *    생산자당 최악 **40요청** 으로 묶인다. 🔴 Discovery/Search 전략 변경이 **아니다**
 *    (이미 공급된 URL 을 어디까지 후속 파이프라인에 태울지의 운영 상한이다).
 * 🔴 **값을 더 올리려면 측정이 먼저다** — 「20 으로 올렸으니 후보가 늘었다」로 적지 않는다.
 */
export const MAX_SUPPLIED_CANDIDATE_URLS = 20;

/**
 * 🔴🔴 **영구 entity 가 아니다.** 등록 «순간» 의 판단 근거로만 쓰고 버린다
 *    (지시서 §5: DB 저장 ❌ · links 저장 ❌ · 가격 이력 ❌ · 장기 캐시 ❌).
 *
 * 🟢 값은 전부 **기존 MI 가 이미 계산한 것** 이다 — 새 판정기를 만들지 않았다
 *    (`judgeDomesticCandidate` → `priceTierFromLink`). 🔴 Gemini 전용 규칙 0.
 */
export interface GeminiTransientEvidence {
  /** 🔵 MI-CANDIDATE-IDENTIFIER-EVIDENCE — 판정이 고른 후보의 식별자 원문(출처별). 🔴 판정·가격·집계 입력 아님 · 없으면 null. */
  identifierEvidence?: CandidateIdentifierEvidence[] | null;
  /**
   * 🔴 출처를 잃지 않는다 — 기존 국내 후보와 섞여도 구분 가능해야 한다(§7).
   *
   * 🔴🔴 WU-024 — 값이 **둘** 이 됐다. 「웹 검색이 찾았다」와 「사람이 URL 을 줬다」는
   *    **다른 사실** 이고, 하나로 적으면 화면과 보고서가 거짓을 말한다. 🔴 그래서
   *    응답에서도 두 배열을 **가른다**(`geminiEvidence` ↔ `urlCandidateEvidence`) —
   *    같은 칸에 담아 개수만 세면 그 구분이 사라진다.
   *
   * 🔴🔴 WU-130 — 값이 **셋** 이 됐다. 「우리가 해외 등록부를 자동으로 뒤졌다」는
   *    위 둘과 또 다른 사실이다(사람이 아무것도 하지 않아도 생긴다). 🔴 배열도 가른다
   *    (`overseasAutoEvidence`) — 「붙여넣어서 나온 것」과 「자동으로 나온 것」을 한
   *    칸에 담으면 **셀러가 아무것도 안 해도 된다는 사실 자체가 보고에서 사라진다.**
   */
  source:
    | "GEMINI_DISCOVERY"
    | "SELLER_URL"
    | "OVERSEAS_AUTO"
    | "REVIEWED_SAME"
    | "DOMESTIC_LISTING"
    /**
     * 🔴 SEARCH-PROVIDER-07 — **여섯 번째 출처.** 「그 외는 Gemini」로 두지 않는다.
     *    🔴 이 출처만 **외부에 과금** 된다 ⟹ 섞으면 비용 보고가 출처를 잃는다.
     */
    | "WEB_SEARCH"
    /**
     * 🔵 CORE SPRINT 3 4-G — **등록부(국내 판매처) 검색 후보** 인데 정식 링크로 저장하지 «않은» 것.
     *    🔴 일시 샵이 아니다 — `transientEvidenceSink` 로 가지 않고 `sellerConfirmationEvidence` 로만 간다.
     *    🟢 079 `candidate_reviews.source` check 가 이미 `DOMESTIC_REGISTRY` 를 허용한다(검토 저장 가능).
     */
    | "DOMESTIC_REGISTRY";
  /** 🔴 가상 shopId 가 아니라 **실제 판매처 도메인** 이다. */
  domain: string;
  /**
   * 🔴 WU-028 — 판정이 고른 후보의 **상품명**. 화면이 「어느 판매처의 무엇인가」를
   *    말하려면 domain 만으로는 부족하다. 🟢 가공 0 — 후보가 들고 온 제목 그대로다.
   */
  title: string;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-IDENTITY-REVIEW-FINAL-03 ② — **후보의 브랜드·품번 «원값»**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **왜 생겼나** — 비교목록표가 원상품 ↔ 후보를 세 축으로 나란히 세우는데,
   *    후보 쪽은 **상품명만** 응답에 있었다(REV-02 §⒝). 그래서 브랜드·품번 칸이
   *    「응답에 없다」로만 서 있었고 **비교가 반쪽** 이었다. CPO 가 두 칸 추가를 승인했다.
   *
   * 🟢 **판정이 고른 바로 그 후보의 `facts`** 에서 옮긴다(`best.facts`) — 같은 자리에서
   *    `summarizeIdentityEvidence(query.facts, best.facts)` 가 이미 그 객체를 쓴다
   *    ⟹ 새 수집 **0** · 새 HTTP **0** · 새 추출기 **0**.
   * 🔴 **추정하지 않는다** — 없으면 `null` 이고 화면이 **「확인 불가」** 로 적는다
   *    (CPO 명시: 「실제 원본 데이터가 없으면 확인 불가로 표시한다」).
   * 🔴 **판정에 들어가지 않는다** — 표시 전용이다. `crossSellerVerdict`·`matchTruth`·
   *    `priceTier`·가격 집계는 이 두 칸을 **읽지 않는다**(계약이 그것을 문다).
   * 🔴 `brandModelCode` 는 **제조사 품번 확인 축** 이다(지어낸 품번이 들어오지 않는다 —
   *    `confirmBrandCodeInEvidence` 가 그 값의 owner 다).
   */
  brand: string | null;
  /** 🔵 CPO 결정 ① — 후보 브랜드 출처(앞 B 정규화 gate 전용 · 판정·집계 입력 아님). */
  brandEvidenceSource?: "STRUCTURED" | "TITLE_ALIAS" | "SITE_NAME";
  modelCode: string | null;
  /**
   * 🔵🔵 MI-CANDIDATE-ELIGIBILITY-01 — **후보 상세설명 «원문» 을 행에 싣는다.**
   *
   * 🔴🔴 왜 필요한가 — 진입 자격이 **제목·구조화만** 보면, 제목이 인코딩
   *    손상된 후보가 **상세설명에 원상품 식별정보를 갖고 있어도** 제외된다
   *    (실측 `coupleshot.com` — 제목은 깨졌고 설명엔 `BOBO CHOSES Bobo Choses Pop
   *     sweatshirt` 가 그대로 있다 · UIED-03 이 「추출 실패」로 식별한 그 건이다).
   * 🟢 UIED-02 와 **같은 값·같은 객체** 다(`best.facts.description`) ⟹
   *    새 수집 **0** · 새 추출기 **0** · 추가 HTTP **0**.
   * 🔴 **판정에 들어가지 않는다** — 이 칸을 읽는 곳은 **표시 자격 술어** 하나다.
   */
  description: string | null;
  /**
   * 🔴🔴 WU-132 ④ — **후보 대표 이미지.** 셀러가 「동일상품인가」를 눈으로 가르려면
   *    글자가 아니라 **사진** 이 필요하다(CEO 가 WU-099 에서 지적한 그 자리 —
   *    이미지가 없어 26건 중 12건이 **측정불가** 로 돌아왔다).
   * 🟢 **새 수집을 하지 않는다** — 판정이 고른 그 후보(`best.imageUrl`)가 이미 들고
   *    있는 값을 옮긴다(추가 HTTP **0**). 🔴 없으면 `null` 이고 화면이 그렇게 적는다.
   */
  imageUrl: string | null;
  /**
   * 🔴🔴 WU-132 ② — **지금 팔고 있는가.** 가격비교에 올리기 전에 보는 축이다.
   * 🟢 판정이 고른 후보의 실측값 그대로다(`best.soldOut`) — 추측하지 않는다.
   * 🔴 `null` 은 「판매중」이 **아니다** — 「그 사이트에서 확인할 방법이 없다」다.
   *    (그 구분은 `ComparisonCandidate.soldOut` 주석이 owner 다)
   */
  soldOut: boolean | null;
  /**
   * 🔵 SPRINT 5 — 판정이 고른 후보의 **사이즈 선택지**(Evidence SIZE · 위치 OPTION · `listedSizeOptions`).
   * 🟢 새 수집 0 · 새 HTTP 0 — `best.facts.evidence` 를 옮길 뿐이다.
   * 🔴 판정·가격 집계 입력이 아니다 — 소싱 평가의 사이즈 호환 축만 읽는다. 없으면 null(미수집).
   */
  sizes?: string[] | null;
  /**
   * 🔵 SPRINT 14 — 후보 HTML 의 schema.org Offer 재고 근거(수집 시점 · 수량 아님).
   * 🔴 `soldOut` 과 다른 칸이다 — 국내 가격 집계는 읽지 않는다. 해외 소싱 평가만 `soldOut` 이 null 일 때 보조로 읽는다.
   */
  availabilityEvidence?: import("@commerce/crawler/src/comparison-search/offer-availability").OfferAvailabilityEvidence | null;
  discoveredUrl: string;
  matchTruth: MatchTruth | null;
  verified: boolean;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-KR-PRICE-TIER-01 — **CEO 가 이 스냅샷에서 이 URL 을 동일상품으로
   *    «직접 확정» 했다**(CPO 승인 2026-11-24 · 계약 확장 1칸).
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **왜 칸이 필요한가** — CEO 확정은 이미 **가격 «자격»** 축에 연결돼 있다
   *    (`priceTierWithVerifiedSame` → `priceTier = EXACT`). 그런데 **화면의 가격
   *    분류 게이트** 는 `matchTruth` 만 보므로(`transientDisplayTier`), CEO 가 SAME
   *    으로 확정해도 `matchTruth === "TEXT_CONFIRMED"` 면 **형성대에서 탈락** 했다.
   * 🔴🔴 **`priceTier === "EXACT"` 로 추정하지 않는다** — 그 값은
   *    `matchTruth === null && verified === true`(= **관리자 승인**)에서도 나온다.
   *    헌장이 「`verified` 는 관리자 승인이지 GT 가 아니다」로 못박았다 ⟹ 두 사실을
   *    한 신호로 뭉개면 **관리자 승인이 CEO 확정으로 읽힌다**.
   * 🟢 공급원은 **기존 술어 그대로** 다 — `verifiedSameUrlKeys`(= DB
   *    `candidate_reviews.human_verdict = 'SAME'` · **snapshot_id + candidate_url**
   *    격리) + `reviewKey`. 🔴 새 질의 0 · 새 규칙 0 · 추가 HTTP 0.
   * 🔴 **판정을 바꾸지 않는다** — `matchTruth` · `verified` · `priceTier` 의 값과
   *    의미는 **한 글자도** 건드리지 않는다. 라벨도 기존 판정 그대로 적힌다.
   * 🔴 기본값 **false** ⟹ 자격 집합이 비면 **기존 동작 그대로** 다.
   */
  ceoConfirmedSame: boolean;
  /**
   * 🔴 **CEO 가 다른 상품으로 확정했다.** 자동 판정보다 **우선** 하고, 분류·노출에서
   *    제외된다. 🔴 기본값 false · 충돌(엇갈린 판정)은 **여기 오지 않는다**.
   */
  ceoConfirmedDifferent: boolean;
  /** 🟢 `priceTierFromLink` 를 **호출해서** 얻는다 — 복제 계산 금지(헌장 §12). */
  priceTier: DomesticPriceTier;
  /**
   * 🔵🔵 S2-1 — **국내 가격 집계 «자격» 의 근거**(판정과 별도 값 · CPO v5 PART 3 ①).
   *
   * 🔴 `priceTier` 와 **다른 질문** 에 답한다. tier 는 「어떤 등급의 관측인가」이고
   *    이 칸은 「그 금액을 **국내 시장가격의 근거** 로 쓸 수 있는가」다. 전엔 그
   *    구분이 없어서 `TEXT_CONFIRMED`(상품명만 일치)가 **tier COMPARISON 이라는
   *    이유만으로** 국내 금액 집계에 들어갔다 — 전략 D1 이 금지한 자리다.
   * 🔴 **판정을 바꾸지 않는다** — `matchTruth`·`verified`·`priceTier` 는 그대로다.
   */
  domesticAggregationBasis: DomesticAggregationBasis;
  matchType: DomesticMatchType | null;
  crossSellerVerdict: string | null;
  confidence: number | null;
  matchReasons: string[];
  crossSellerBlockers: string[];
  crossSellerConflicts: string[];
  /**
   * 🔴🔴 010R — 가격은 **기존 owner 가 확인한 것만** 싣는다
   *    (`enrichCandidatePrices` → `priceStatus: "VERIFIED_CURRENT"`).
   * 🔴 `priceKrw` 는 **통화가 KRW 일 때만** 채운다 — 임의 FX 환산을 하지 않는다.
   *    그래서 해외 샵(EUR/USD)은 `priceKrw: null` 이고, 기존 집계기가
   *    `priceKrw != null` 필터로 **자동 제외** 한다(price-history.ts:498).
   *    🟢 즉 「국내 가격 증거」 게이트가 **내 규칙이 아니라 기존 규칙** 이다.
   */
  priceAmount: number | null;
  priceCurrency: string | null;
  priceKrw: number | null;
  priceStatus: string | null;
  /**
   * 🔴🔴 MI-020 §4 — 이 가격이 «어느 시장» 의 가격인가. `classifyCandidateMarket`
   *    (candidate-market.ts)이 **증거 둘의 교차** 로만 낸다.
   * 🔴 `UNKNOWN` 을 국내로 승격하지 않는다 — 그 금지가 집계 게이트에 박혀 있다
   *    (market-intelligence.ts). 충돌(등록부 ↔ 외화)도 UNKNOWN 이다.
   */
  market: CandidateMarket;
  /** 🔴 왜 그렇게 판정했는지 — 숫자를 해석할 때 이 칸 없이 읽으면 또 추측이 된다. */
  basis: CandidateMarketBasis;
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 DIP-01 — **⑧ 게이트가 버린 후보**(셀러에게 «보여주기» 전용)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **왜 생겼는가(실측).** `isEvidenceEvaluationWorthwhile` 은 **HTTP 비용** 게이트
 *    인데(그 함수 주석이 그렇게 적고 있다) 뒤에 `continue` 가 있어 **노출까지 결정**
 *    한다. 운영 함수를 직접 불러 잰 결과:
 *    ```
 *    SAME / PRESUMED_SAME                        🟢 통과
 *    SIMILAR · UNKNOWN · CONFLICT · 판정없음       🔴 DROPPED   (matchLevel=low 일 때)
 *    ```
 *    그리고 AI Search 후보의 `matchLevel` 은 **전건 low** 다(WU-088 · 64/64).
 *    ⟹ 10상품 실측에서 **MI 자격 18 → 최종 4**(-14 · 78%)가 여기서 사라졌다.
 *    ⟹ CEO 육안 GT 는 그 버림 «안에» **Human SAME 3건** 이 있었다고 했다(WU-112).
 *
 * 🔴 **비용은 그대로 아낀다** — 이 경로는 `fetchDomesticModelCode` 를 **부르지 않는다**
 *    (추가 HTTP **0**). 되살린 것은 「평가」가 아니라 「표시」뿐이다.
 *
 * 🔴🔴🔴 **`GeminiTransientEvidence` 가 «아니다» — 일부러 좁혔다.**
 *    MI 집계 입력은 `priceTier` 를 **요구** 하는데 이 후보들은 판정을 끝내지 않아 그
 *    값이 **없다**. 🔴 지어내면 가격 집계가 오염된다(WU-085 에서
 *    `priceTierFromLink({matchTruth:null,verified:false})` 를 지어넣었다가 「측정불가」로
 *    되돌린 적이 있다). 🟢 그래서 **칸 자체를 두지 않았다** — 이 배열은 **타입 수준
 *    에서** MI 에 들어갈 수 없다. 없는 칸: `priceTier`·`priceKrw`·`matchTruth`·`verified`.
 *
 * 🟢 화면 재사용은 공짜다 — `GeminiTransientRow` 는 `domain`/`discoveredUrl` 만 필수라
 *    이 모양을 그대로 받는다(매핑 코드 **0**).
 */
export interface WeakCandidateEvidence {
  /** 🔴 어느 게이트가 버렸는지 — 「후보가 없었다」와 구분한다. */
  dropGate: string;
  /** 🔴 `GeminiTransientEvidence.source` 와 **같은 집합** 이어야 한다(배지가 빈칸이 된다). */
  source: GeminiTransientEvidence["source"];
  domain: string;
  title: string | null;
  imageUrl: string | null;
  soldOut: boolean | null;
  discoveredUrl: string;
  /** 🟢 **이미 계산돼 있던 값** 이다 — 여기서 새로 판정하지 않는다. */
  crossSellerVerdict: string | null;
  confidence: number | null;
  matchReasons: string[];
  crossSellerBlockers: string[];
  crossSellerConflicts: string[];
  priceAmount: number | null;
  priceCurrency: string | null;
  priceStatus: string | null;
  market: CandidateMarket;
  basis: CandidateMarketBasis;
  /**
   * 🔵 WEAK-EVIDENCE-KEEP(CPO 2026-12-27 · D) — 등록부 판매처(일시 샵이 아닌 것)에서 온 후보인가.
   * 🔴 `source` 는 등록부 샵을 `GEMINI_DISCOVERY` 로 적는다(기존 owner · 바꾸지 않는다) ⟹ 저장할 때
   *    출처를 위장하지 않으려고 이 칸으로 가른다. optional — 다른 생산 경로는 비워 둔다.
   */
  fromRegistry?: boolean;
}

/**
 * 🔵🔵 CORE SPRINT 3 STEP 4-G — **「판매자 확인 필요」 후보**(일반 검토 화면 구역의 입력).
 *
 *    NOT_LINKED              서버 판정이 HOLD(PRESUMED_SAME·SIMILAR·UNKNOWN) — 🔴 정식 링크를 만들지 않았다.
 *    LINKED_PENDING_CONFIRMATION  서버 판정 SAME 이지만 근거가 NAME_ONLY/AXIS_SCORE — 링크는 있고 국내 시장가 제외.
 *
 * 🔴 **집계 입력이 아니다** — `priceTier` 칸이 없다(타입 수준에서 MI 에 들어갈 수 없다 · WeakCandidateEvidence 와 같은 원칙).
 * 🔴 모든 값은 **서버가 이번 조회에서 다시 수집·판정한 값** 이다 — 클라이언트가 보낸 판정/근거를 쓰지 않는다.
 */
export interface SellerConfirmationEvidence extends WeakCandidateEvidence {
  linkStatus: "NOT_LINKED" | "LINKED_PENDING_CONFIRMATION";
  /** 서버 Identity — SAME / HOLD(EXCLUDE 는 이 배열에 오지 않는다). */
  identityStatus: "SAME" | "HOLD";
  /**
   * 🔴 DIP-01 경계 — 판정/가격 자격 칸(matchTruth·aggregationBasis·priceTier·verified)을 **싣지 않는다**.
   *    화면은 셀러의 말(exclusionReason)만 쓰고, 이 배열은 MI·가격 집계 입력이 아니다.
   */
  /** 🔴 셀러의 말 — 내부 토큰 노출 금지. */
  exclusionReason: string;
  brand: string | null;
  modelCode: string | null;
  /** 사람(셀러/CEO)이 이미 동일상품으로 확인했는가 — 확인했는데도 HOLD 면 «재판정 HOLD» 를 그대로 보여준다. */
  sellerConfirmedSame: boolean;
  /** 이번 서버 재수집·재판정 시각(ISO). */
  verifiedAt: string;
}

export interface DomesticPriceCheckResult {
  linksCreatedOrUpdated: number;
  pricesRecorded: number;
  sourceErrors: string[];
  /**
   * 🔵 ACCESS-STATE(CPO 2026-12-27 · C) — **보안 확인(CAPTCHA 등)으로 검색하지 못한 국내 판매처 이름.**
   * 🔴 「후보 없음」이 아니다 — 그 판매처는 **확인하지 못했다**. 우회하지 않는다 · 등록부에서 지우지 않는다.
   * 🔴 optional — 기존 호출부 불변.
   */
  accessBlockedShops?: string[];
  /**
   * 🔵🔵 **취급 제외 브랜드라 «검색을 시도하지 않았다»**(CEO 결정 2026-11-07 · CPO §1①).
   *
   * 🔴 `null`/생략 = 정상 경로 · 값 있음 = **그 브랜드라서 조기 종료했다**.
   * 🔴🔴 그래서 화면은 이것을 「후보를 찾지 못했습니다」로 적으면 **안 된다** —
   *    찾지 못한 것이 아니라 **찾지 않았다**(CPO §3 이 문구를 고정했다).
   * 🔴 optional 이다 — 기존 호출부에 breaking change 가 없다.
   */
  brandExcluded?: { brand: string; notice: string } | null;
  /** 🔴 MI-GEMINI-005 §10 — flag OFF 면 `null` 이다(「0 회」가 아니라 「안 돌았다」). */
  geminiMetrics?: GeminiPoolMetrics | null;
  /**
   * 🔴🔴 MI-GEMINI-REGISTRATION-DECISION-009 — **transient evidence.**
   *
   * Gemini 후보는 `domestic_product_links` 에 저장되지 않는다(§5/§19). 그래서
   * 판정 결과가 지금까지 `continue` 와 함께 **버려졌다**. 이 칸이 그것을 런타임
   * 객체로 들고 나온다 — **DB 저장 0 · 캐시 0 · 요청 범위 안에서만 존재한다.**
   *
   * 🔴 `null` = flag OFF(경로가 안 돌았다) · `[]` = 켰는데 후보가 없었다. 섞지 않는다.
   */
  geminiEvidence?: GeminiTransientEvidence[] | null;
  /**
   * 🔴🔴 WU-024 — **URL 직접 공급 경로의 transient evidence.** 위와 같은 수명(요청
   *    범위 · DB 저장 0)이고 **같은 판정 함수** 를 통과했지만 **출처가 다르다.**
   *
   * 🔴 `geminiEvidence` 에 합치지 않는다 — 합치면 「웹 검색이 찾은 후보 N건」이라는
   *    문장이 사람이 넣은 URL 까지 포함하게 된다(§7 출처 보존).
   * 🔴 `null` = URL 을 공급받지 않았다(경로가 안 돌았다) · `[]` = 받았는데 후보가 0.
   */
  urlCandidateEvidence?: GeminiTransientEvidence[] | null;
  /** 🔴 WU-024 — URL 경로의 계측(공급 수 · 제외 사유 · HTTP 수). `null` = 안 돌았다. */
  urlCandidateMetrics?: UrlCandidatePoolMetrics | null;
  /**
   * 🔴🔴 WU-130 — **해외 자동검색 경로의 transient evidence.** 위 둘과 같은 수명
   *    (요청 범위 · DB 저장 0)이고 **같은 판정 함수** 를 통과했지만 **출처가 다르다** —
   *    셀러가 아무것도 붙여넣지 않아도 생긴다.
   *
   * 🔴 `null` = 그 경로가 돌지 못했다(등록부 조회 실패 등) · `[]` = 돌았는데 후보가 0.
   */
  overseasAutoEvidence?: GeminiTransientEvidence[] | null;
  /** 🔴 WU-130 — 해외 자동검색 계측(등록부 수 · 자격 샵 수 · status 분포 · 후보 수). */
  overseasAutoMetrics?: OverseasAutoPoolMetrics | null;
  /**
   * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 URL 의 재투입 결과.**
   *
   * 🔴 위 셋과 **다른 칸** 이다 — 「셀러가 방금 붙여넣었다」와 「예전에 동일상품이라고
   *    판단해 둔 것을 우리가 되돌려 넣었다」는 **다른 사실** 이고, 한 칸에 담으면
   *    화면이 셀러에게 「당신이 넣은 URL」이라고 거짓을 말한다(§7 출처 보존).
   * 🔴 `null` = 재투입할 URL 이 없었다 · `[]` = 넣었는데 후보가 0(전부 접근 실패/중복).
   */
  reviewedSameEvidence?: GeminiTransientEvidence[] | null;
  /** 🔴 WU-132 — 재투입 계측. `collectUrlCandidatePool` 의 그 모양 그대로다. */
  reviewedSameMetrics?: UrlCandidatePoolMetrics | null;
  /** 🔴 WU-132 — 재투입 경로의 가격 보강 호출 수. 다른 두 칸과 **합산하지 않는다**. */
  reviewedSamePriceEnrichCalls?: number;
  /**
   * 🔴🔴 CORE-2R-4 STEP 2 — **국내 목록 탐색 경로의 transient evidence.**
   *
   * 🔴 위 넷과 **다른 칸** 이다 — 「우리가 국내 판매처 목록을 직접 뒤져 상세 URL 을
   *    찾아냈다」는 다른 사실이고, 합치면 그 사실이 보고에서 사라진다(§7 출처 보존).
   * 🔴 `null` = 그 경로가 돌지 않았다(품번 없음 등) · `[]` = 돌았는데 후보가 0.
   */
  domesticListingEvidence?: GeminiTransientEvidence[] | null;
  /** 🔴 CORE-2R-4 — 목록 탐색 계측(사이트 수 · 상한 초과 · HTTP · 사이트별 결과). */
  domesticListingMetrics?: DomesticListingPoolMetrics | null;
  /** 🔴 CORE-2R-4 — 목록 탐색 후보의 fetch/판정 계측(`collectUrlCandidatePool` 모양). */
  domesticListingUrlMetrics?: UrlCandidatePoolMetrics | null;
  /** 🔴 CORE-2R-4 — 그 경로의 가격 보강 호출 수. 다른 칸과 **합산하지 않는다**. */
  domesticListingPriceEnrichCalls?: number;
  /**
   * 🟢🟢 SEARCH-PROVIDER-07 — **웹 검색 경로의 transient evidence.**
   *
   * 🔴 위 다섯과 **다른 칸** 이다 — 「외부 검색이 준 URL」은 다른 사실이고, 이 경로만
   *    **외부에 과금** 된다. 합치면 **비용이 어디서 났는지** 가 보고에서 사라진다.
   * 🔴 `null` = 그 경로가 돌지 않았다(호출부가 안 켰다) · `[]` = 돌았는데 후보가 0.
   */
  webSearchEvidence?: GeminiTransientEvidence[] | null;
  /**
   * 🔵🔵 **IDENTITY-EVIDENCE-API-UI-1 — 응답 계약 ⒜**(CPO 승인 2026-11-08).
   *
   * 원상품 ↔ 후보의 **정체성 증거 대조**(축별 상태 · 원문 · 정규화 · 출처 · 충돌 근거).
   * 🔴 **읽기 전용 표시 데이터** 다:
   * ```
   * ❌ 집계 입력      `computeMarketIntelligence` 에 넘기지 않는다
   * ❌ Matcher 근거   계약 P2 유지(비교 함수는 evidence 를 읽지 않는다)
   * ❌ 가격/추천/SAME 판정과 혼합     ❌ DB/workspace schema
   * 🟢 후보 하나당 한 줄이고 `candidateUrl` 이 **연결 키** 다(여러 후보가 섞이지 않는다)
   * ```
   */
  identityEvidence?: {
    candidates: {
      candidateUrl: string;
      domain: string;
      axes: IdentityEvidenceSummary["axes"];
      supply: IdentityEvidenceSummary["supply"];
      /**
       * 🔵🔵 UIED-02 ③ — **구조화 세 칸**(원상품 · 후보).
       *
       * 🔴🔴 **`axes` 와 합치지 않는다.** `axes` 는 제목·상세설명에서 «읽은» 원문 관찰값이고
       *    이것은 추출기가 세운 **구조화 칸** 이다. UIED-01 이 그 둘이 갈리는 실례를 쟀다 —
       *    브랜드 축이 **8/8 `MISSING`** 인데 구조화 칸에는 `Bobo Choses` 가 **있었다**
       *    (그 원상품의 제목·상세설명에 브랜드 문자열이 없어서다).
       * 🔴 없으면 `null` — 「확인 불가」다(지어내지 않는다).
       */
      structured: {
        origin: { brand: string | null; modelCode: string | null; title: string | null };
        candidate: { brand: string | null; modelCode: string | null; title: string | null };
      };
      /**
       * 🔵🔵 UIED-02 ④ — **후보 상세설명 원문**(CPO 승인 §H ①).
       *
       * 🔴 **원문 그대로** 다 — 번역 0 · 보정 0 · 요약 0 · 잘라내기 0.
       * 🔴 **`null` 과 `""` 를 섞지 않는다**(CPO 명시):
       * ```
       * raw === null  →  NOT_MEASURED   추출 경로가 그 칸을 **세우지 않았다**
       * raw === ""    →  MISSING        읽었는데 **비어 있었다**
       * 그 외          →  PRESENT
       * ```
       * 🟢 상태 어휘는 기존 `IDENTITY_EVIDENCE_STATES` 안에서만 쓴다(새 타입 0).
       */
      description: {
        raw: string | null;
        length: number;
        state: "PRESENT" | "MISSING" | "NOT_MEASURED";
      };
    }[];
    /**
     * 🔵 UIED-02 ⑥ — **관측 시각**.
     *
     * 🔴🔴 **값별 시각은 운영이 보관하지 않는다** — `ProductFacts` 에 시각 칸이 **없고**
     *    런너에도 없다(전수 확인). 그래서 **이 응답이 관측한 시각 하나** 만 적는다.
     * 🔴 「각 값이 그때 관측됐다」로 읽지 않는다 — 이 `/check` 실행이 그 facts 를 만든
     *    시각이다. 값별 시각이 필요하면 **별도 저장 설계** 사안이다(이번 범위 밖).
     */
    observedAt: string;
  } | null;
  /**
   * 🔵🔵 DIP-01 — **⑧ 게이트가 버린 후보**(표시 전용 · 타입이 좁다).
   *
   * 🔴 위 여섯 배열과 **합치지 않는다.** 저쪽은 **MI 집계 입력** 이고 이쪽은 **아니다**
   *    (`WeakCandidateEvidence` 주석). 🔴 `/check` 라우트의 MI 인자에 넣으면 그 경계가
   *    깨진다 — 계약이 그 줄을 잠근다.
   * 🔴 `null` = 그 경로가 돌지 않았다 · `[]` = 돌았는데 버려진 후보가 0.
   */
  weakCandidateEvidence?: WeakCandidateEvidence[] | null;
  /** 🔵 4-G — 「판매자 확인 필요」 구역 입력(정식 링크 미생성 HOLD + 링크는 있으나 근거 확인 대기 SAME). */
  sellerConfirmationEvidence?: SellerConfirmationEvidence[] | null;
  /**
   * 🔴 SEARCH-PROVIDER-07 — 검색 자체의 계측(질의 · 호출 수 · organic · 건너뛴 이유 · 실패).
   * 🔴🔴 `skipped`/`failed` 를 **「결과 0」으로 읽지 않는다** — 「못 물어봤다」와 다르다.
   */
  webSearchMetrics?: WebSearchPoolMetrics | null;
  /** 🔴 SEARCH-PROVIDER-07 — 그 URL 들의 fetch/판정 계측(`collectUrlCandidatePool` 모양). */
  webSearchUrlMetrics?: UrlCandidatePoolMetrics | null;
  /** 🔴 SEARCH-PROVIDER-07 — 그 경로의 가격 보강 호출 수. 다른 칸과 **합산하지 않는다**. */
  webSearchPriceEnrichCalls?: number;
  /** 🔴 010R §6 — Gemini 가격 보강 호출 수. 국내 상세 fetch 와 **다른 칸** 이다. */
  geminiPriceEnrichCalls?: number;
  /** 🔴 WU-024 — URL 경로의 가격 보강 호출 수. Gemini 칸과 **합산하지 않는다**. */
  urlCandidatePriceEnrichCalls?: number;
  /**
   * 🔴 016 — Gemini 를 **부르지 않은 이유**. `null` 이면 불렀거나 flag OFF 다.
   *    🟢 「0 회」와 「건너뛴 이유가 있다」를 가른다 — 비용 보고가 그것을 구분해야 한다.
   */
  geminiSkipReason?: "DETERMINISTIC_HIT" | "ALREADY_CHECKED_TODAY" | null;
  /**
   * 🔴 016 ⑥ — **Vision 은 Discovery 와 별도 비용이다.** 같은 `GEMINI_API_KEY` 를
   *    쓰지만 이미지를 보내므로 단가 구조가 다르다. 합산하지 않는다.
   */
  visionCalls?: number;
  /** N-4.18-Q3 PART H-3-11 STEP 7(대표님 지시, 2026-08-27: "실제로 네트워크
   * 요청이 생략됐는지 확인한다") — 이번 호출에서 실제로 발생한 국내 식별자
   * (modelCode) 추출 시도 총 횟수. isEvidenceEvaluationWorthwhile 가드가
   * 판단 결과에는 영향을 주지 않으면서 이 값만 줄이는지를 응답값으로
   * 직접 확인할 수 있게 하는 관측용 필드다. P-28(2026-09-03)에서
   * foretforetModelCodeFetchCount → domesticModelCodeFetchCount로 개명
   * (foretforet.com 전용이 아니게 됐으므로 — bobochoses.com 등 URL 기반
   * 추출은 실제 HTTP fetch가 없지만 "시도 횟수"라는 의미는 동일하다). */
  domesticModelCodeFetchCount: number;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **SPRINT 2 — 단계별 실행 기록 요약**(CEO 완료 조건 · CPO 구현 방향 ⑥)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * CEO 가 요구한 증명 세 칸이 여기 있다 —
   * **검색 요청 수**(`providerCalls`) · **상세 페이지 요청 수**(`detailModelCodeFetches`) ·
   * **단계별 소요 시간**(`elapsedMsTotal` + 칸별 기록).
   *
   * 🔴 `null` 은 「등록부 검색 경로가 **돌지 않았다**」다 — 「요청 0 회」가 아니다
   *    (기존 다섯 계측 칸이 쓰는 그 규칙 그대로).
   * 🔴🔴 `primaryIdentityHits` 를 **SAME 수로 읽지 않는다**(CPO 명시) — 그것은
   *    「브랜드+품번이 둘 다 일치한 후보 수」이고 **검색 우선순위·후보 식별 전용** 이다.
   *    실제 SAME 은 `judgeDomesticCandidate` 결과뿐이다.
   */
  domesticStageMetrics?:
    | (DomesticStageSummary & {
        /** P0 검색이 남긴 기록 수. 🔴 아래 칸과 **합산하지 않는다**(「P0 에서 끝났다」가 사라진다). */
        p0Records: number;
        /** P0 이후(P1+) 검색이 남긴 기록 수. `0` 이면 **그 검색을 아예 보내지 않았다**. */
        laterRecords: number;
        /** 국내 품번 **상세** 확인 시도 수 — 기존 `domesticModelCodeFetchCount` 와 **같은 값** 이다
         *  (새 카운터를 만들지 않았다). */
        detailModelCodeFetches: number;
      })
    | null;
}

/** N-4.07 3차(실측 발견, 2026-08-23) — 개발/테스트용으로 제목 앞에 붙는
 * "[TEST]" 같은 대괄호 태그는 실제 상품명이 아니다. Shopify suggest.json으로
 * 직접 확인한 결과 이 태그가 남아있으면 진짜 동일상품(B126AC050)조차 검색
 * 결과가 0건으로 나온다(태그를 뗀 같은 문자열로는 정상적으로 나옴) — 검색
 * 엔진 자체가 이 문자열을 토큰으로 처리 못 하는 것으로 보인다. 실제 상품명
 * 텍스트는 전혀 건드리지 않고, 맨 앞 "[...]" 패턴만 제거한다(가운데/끝에 있는
 * 괄호는 실제 모델 정보일 수 있어 손대지 않는다). */
/**
 * 🔵 SPRINT 2 — **`export` 한 단어만 더했다**(동작 변화 0 · 정규식 한 글자도 안 바꿨다).
 *    🔴 **왜** — E2E 하니스가 운영 `query` 와 **같은 네 줄** 을 만들려면 이 함수가 필요하다.
 *       그때 길이 둘이고 하나는 틀렸다:
 *       ❌ 하니스에 같은 정규식을 **복제** 한다 — 운영이 바뀌면 둘이 조용히 갈라진다
 *       ✅ 운영 owner 를 **그대로 쓴다** ⟹ 그래서 export 다
 */
export function stripLeadingDevTag(title: string): string {
  return title.replace(/^\s*\[[^\]]*\]\s*/, "").trim();
}

/** N-4.18-Q3 PART H-3-6(대표님 지시, 2026-08-27) — decideCandidateEvidence의
 * 3단계 결정을 실제 링크 필드(verified/matchReasons)에 반영하는 안전장치.
 * matchType(EXACT/HIGH_CONFIDENCE/REVIEW_REQUIRED/NOT_MATCHED) 라벨 자체는
 * 여전히 toDomesticMatchType(기존 matchLevel 기반)이 그대로 정한다 — 여기서
 * 바꾸는 건 verified 플래그뿐이다("자동확정 가능/금지"는 결국 verified가
 * true여야만 STEP 2 가격 관측 대상이 되므로, 이 필드 하나로 대표님이 요청한
 * "자동확정 가능/금지"가 실제 기능으로 연결된다).
 *
 * decision==="unchanged"일 때는 verified는 baseAutoVerified를 그대로 돌려준다
 * (자동확정 여부는 절대 안 바뀐다) — 이 순수 함수를 독립적으로 테스트할 수 있어
 * 회귀(특히 "unchanged가 절대 기존 verified를 안 바꾼다")를 실제 코드로 고정할
 * 수 있다.
 *
 * N-4.18-Q3 UI 후속(대표님 지시, 2026-08-27: "왜 REVIEW_REQUIRED인지, modelCode
 * partial/conflict을 화면에서 보여줘야 한다") — matchReasons는 unchanged일 때도
 * decision.reasons를 덧붙인다. decideCandidateEvidence()는 partial/exact(승격
 * 안 됨)/strong_overlap/possible_match 같은 경우에도 이미 설명용 reasons를
 * 만들어 두고 있었는데(decision.ts), 지금까지는 verified/matchType을 안 바꾸는
 * "unchanged"일 때 이 reasons를 통째로 버렸다 — 그래서 modelCode가 partial로
 * 확인됐어도 화면 어디에도 그 사실이 안 보였다. verified/matchType 계산에는
 * 전혀 관여하지 않고, 오직 "왜 이 판단인지" 설명 텍스트만 추가한다. */
export function applyEvidenceDecision(
  baseReasons: string[],
  decision: CandidateEvidenceDecision,
): { verified: boolean; matchReasons: string[] } {
  if (decision.decision === "auto_confirm") {
    return { verified: true, matchReasons: [...baseReasons, ...decision.reasons] };
  }
  if (decision.decision === "review_required") {
    return { verified: false, matchReasons: [...baseReasons, ...decision.reasons] };
  }
  // P-19-B Sprint 6(CPO 지시, 2026-09-02: "SKU·모델코드·Article Code 등 식별자
  // 근거 없이, 텍스트 유사도 95% 이상이라는 이유만으로 동일상품 확인/verified
  // 처리 금지") — decision==="unchanged"는 modelCode가 "unavailable"이라는 뜻
  // (식별자 증거 자체를 비교할 수 없음, truth는 TEXT_CONFIRMED/SIMILAR/
  // INSUFFICIENT_EVIDENCE 중 하나). 과거(P-7-C 시절)엔 이 분기에서 텍스트-only
  // autoVerified 값을 그대로 넘겨받아 verified=true가 될 수 있었다("Bobo Choses
  // Golden Case") — 이번 지시로 그 경로를 막는다. 식별자 근거가 없으면 텍스트
  // 점수가 아무리 높아도 항상 verified=false(=🟡 비교상품, 동일상품 가격에는
  // 반영하지 않고 시장 참고가격으로만 사용 — priceTierFromLink 참고).
  return { verified: false, matchReasons: [...baseReasons, ...decision.reasons] };
}

/** N-4.18-Q3 PART H-3-9(대표님 지시, 2026-08-27) — H-3-7 실측(PèPè golden case)에서
 * 확인된 문제: 텍스트 confidence 1위 후보가 실제로는 다른 상품(modelCode conflict)인
 * 경우, 진짜 동일상품(3위, modelCode partial)이 evidence 평가 기회조차 얻지 못하고
 * DB에는 틀린 1위만 저장됐다. 이 함수는 confidence 순위 자체는 전혀 건드리지
 * 않는다(scoreCandidateMatch/classifyMatchLevel/threshold 재계산 없음, candidates는
 * withConfidence가 이미 정렬해 온 그대로 사용) — 그 순서 안에서 "conflict로 확인된
 * 후보를 최종 대표 후보에서만 제외"하는 안전장치를 얹는다.
 *
 * FORETFORET 외 사이트는 지금도 modelCode 추출이 없으므로(H-3-2) 최상위 후보 1건만
 * 즉시 반환한다 — 기존 top-1 동작과 100% 동일하고, 불필요한 evaluated 루프/함수
 * 호출도 만들지 않는다.
 *
 * FORETFORET는 상위 MAX_EVIDENCE_CANDIDATES(3)개까지만 순서대로 modelCode를
 * 평가해서, conflict가 아닌 첫 번째 후보(=남은 후보 중 confidence 최고, 배열이 이미
 * 정렬돼 있으므로)를 최종 후보로 고른다. 전부 conflict면 evaluated[0](=candidates[0],
 * 기존 top-1과 동일)을 그대로 반환한다 — "전부 conflict → 기존 1위를 REVIEW_REQUIRED로
 * 유지"라는 대표님 정책은 여기서 강제로 만들지 않고, 그 후보의 modelCode=conflict가
 * 그대로 decideCandidateEvidence로 흘러가 기존 review_required/verified=false 규칙이
 * 자연히 적용되게 둔다(새 상태값을 만들지 않는다).
 *
 * fetchModelCode 실패(네트워크 오류 등)는 각 도메인 추출기(fetchForetforetModelCode
 * 등, domestic-identifiers.ts 레지스트리) 자체가 이미 null을 반환하도록 설계돼
 * 있고(H-3-2), compareModelCode(x, null)은 "unavailable"이며
 * "unavailable"은 conflict가 아니므로 이 필터를 그대로 통과한다 — 네트워크 오류 때문에
 * 정상 후보가 부당하게 탈락하는 경로가 없다(실측 확인, H-3-9 STEP 3). */
const MAX_EVIDENCE_CANDIDATES = 3;

/** N-4.18-Q3 PART H-3-11(대표님 지시, 2026-08-27) — H-3-10 실측(Konges Sløjd/
 * Emile et Ida)에서 발견: confidence 1위 후보가 이미 matchLevel="low"면 이
 * 검색결과 안의 모든 후보가 low다(withConfidence가 이미 confidence 내림차순
 * 정렬해 뒀고, matchLevel은 confidence의 단조 계단함수라 1위보다 순위가 낮은
 * 후보의 confidence는 1위 이하일 수밖에 없다 — classifyMatchLevel/threshold를
 * 재계산하지 않고 이미 계산된 결과의 성질만 이용한다).
 *
 * P-7-C STEP 2 P1(대표님 지시, 2026-08-29) — 이 가드의 원래 전제("low면 Top-N
 * 중 뭘 고르든 결과가 NOT_MATCHED로 절대 안 바뀐다")가 P-7-B 이후로는 더 이상
 * 참이 아니다. 실측(P-7-C STEP 1, production): 포레포레 정답 후보가 텍스트
 * confidence 42%(low)인데 SKU는 partial 일치한다 — 식별자 증거가 있으면 low도
 * 결과가 바뀔 수 있다(deriveMatchTruth). 따라서 "식별자를 비교할 가능성이
 * 전혀 없는 경우"에만 원래 최적화(스킵)를 유지한다: foreignModelCode 자체가
 * 없거나(해외측 원문에서 품번을 못 뽑았다), 국내측 modelCode 추출 기능이 아예
 * 없는 사이트다(P-28 이전엔 FORETFORET만 있었다 — 이제
 * supportsDomesticIdentifierExtraction()으로 일반화됨, 2026-09-03). 이 두 조건이 아니면
 * "무조건 살리는" 게 아니라 "평가라도 해본다" — 실제로 conflict/unavailable로
 * 나오면 여전히 NOT_MATCHED로 끝난다(성능 비용은 MAX_EVIDENCE_CANDIDATES=3건
 * fetch로 그대로 제한됨). */
export function isEvidenceEvaluationWorthwhile(
  candidates: ComparisonCandidate[],
  foreignModelCode: string | null,
  domain: string,
): boolean {
  if (candidates.length === 0) return false;
  // MATCHING-2.0-INTEGRATION-1(CEO 지시, 2026-09-13) — 이 가드의 전제는 "low면
  // 뭘 골라도 NOT_MATCHED로 끝난다"였고, 그 전제를 무너뜨리는 증거가 식별자
  // 하나뿐이던 시절에 쓰였다. 이제는 교차판매처 판정도 텍스트 등급과 무관하게
  // 등급을 바꾼다(deriveMatchTruth: SAME → STRONG_IDENTIFIER).
  //
  // 실측 그대로다: Smallable 430701과 Bobo B226AC114는 상품명 어휘가 거의 겹치지
  // 않아 텍스트로는 low인데, 브랜드·상품군·색상·소재·핏·대상이 동시에 맞아
  // 동일상품이다. 이 가드가 그 후보를 평가 전에 버리면 판정기가 아무리 정확해도
  // 닿을 자리가 없다 — MI에서 Bobo가 아예 사라지던 경로 중 하나가 여기였다.
  if (candidates.some((c) => c.crossSellerVerdict === "SAME" || c.crossSellerVerdict === "PRESUMED_SAME")) return true;
  if (candidates[0].matchLevel !== "low") return true;
  /**
   * MI-DISCOVERY-P5.2 Step 1(CPO 지시, 2026-10-07) — 이 가드가 지키는 것은 **HTTP
   * 비용** 이다(아래 줄의 도메인 하드코딩이 그 증거다 — 품번을 fetch 로 읽는
   * 도메인만 통과시킨다). 그런데 `confirmBrandCodeInTitle` 은 이미 손에 있는
   * 제목을 보는 순수 함수라 요청을 하나도 쓰지 않는다 — 가드의 전제가 성립하지
   * 않는다.
   *
   * 🔴 실측(2026-10-07): deuxbebe 후보 제목이 `AW26MS185 - Bubble Sweatshirt -
   *    Fern Green` 인데, 이 줄이 foretforet 만 허용해서 **눈에 보이는 품번을 비교조차
   *    못 하고** 후보 전체가 EVIDENCE_NOT_WORTHWHILE 로 버려졌다.
   *
   * 🔴 추가 전용이다 — false 를 true 로만 바꾼다. 기존에 통과했던 입력은 모두
   *    그대로 통과한다(아래 줄을 지우지 않는다).
   */
  if (foreignModelCode !== null && candidates.some((c) => confirmBrandCodeInTitle(foreignModelCode, c.title) !== null)) {
    return true;
  }
  return foreignModelCode !== null && domain === "foretforet.com";
}

/**
 * MATCHING-2.0-INTEGRATION-1 — 교차판매처 판정이 있으면 그 판정이 텍스트 순위보다
 * 먼저다.
 *
 * selectDomesticCandidate는 지금까지 "confidence 1위 중 modelCode conflict가 아닌
 * 첫 후보"를 골랐다. 판매처마다 자기 SKU를 쓰는 쌍에서는 modelCode가 언제나
 * "unavailable"이라 그 필터가 발화하지 않고, 결국 텍스트 1위가 그대로 대표가 된다.
 * 그런데 같은 라인의 다른 색상이 텍스트로는 더 높게 나오는 일이 실제로 있다
 * (B226AC042 ↔ B226AC043은 제목이 글자 하나까지 같다) — 그때 그 판매처는 반증된
 * 후보 하나 때문에 통째로 버려진다.
 *
 * 판정이 하나도 붙어 있지 않으면 입력 순서를 **그대로** 돌려준다. 기존 경로의
 * 대표 후보는 한 건도 달라지지 않는다.
 */
const CROSS_SELLER_PREFERENCE: Record<string, number> = { SAME: 0, PRESUMED_SAME: 1, CONFLICT: 3 };

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-113 P1(CPO 지시, 2026-10-19) — **같은 등급 안에서는 색상 증거가 있는 후보를 먼저 본다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 WU-112 의 CEO GT 가 실패를 하나 잡았다. `tinyapple.net` 에서 verdict(SAME)와
 *    matchTruth(STRONG_IDENTIFIER)가 **같은** 두 후보가 confidence 로만 갈렸고,
 *    **Human DIFFERENT(반팔) 쪽이 대표** 가 되어 그 가격(USD 53)이 **해외 동일상품
 *    최저가로 화면에 떴다**. 원상품 색상은 `heather grey` 였고 —
 *
 * ```
 * #0 BEST  conf 1.00  color **null**                ← Human DIFFERENT
 * #1       conf 0.64  color "shirt heather grey"    ← Human SAME (색을 적은 유일한 후보)
 * ```
 *
 * 🔴 즉 **제목에 색을 적은 후보가 그 토큰 때문에 텍스트 유사도에서 손해를 봤다.**
 *
 * 🟢 그래서 **새 축을 만들지 않고 이미 있는 두 신호만** 2차 키로 쓴다 —
 *    ⒜ `isColorUnverified`(원상품에 색이 있는데 후보 색이 비었는가 · EXACT 게이트가
 *       **이미** 쓰는 그 술어) ⒝ 이미 계산된 `crossSellerConflicts` 의 `COLOR` 항목.
 *
 * 🔴 **안전 성질**(전부 「바뀌지 않는다」 쪽이다):
 *    · 2차 키다 — `CROSS_SELLER_PREFERENCE` 를 **넘지 못한다**(CONFLICT 가 SAME 을 이길 수 없다)
 *    · 원상품 색이 없으면 전원 동률 ⟹ **순서 불변**
 *    · 후보 전원이 색이 없으면 동률 ⟹ **순서 불변**
 *    · 색이 **어긋난** 후보는 올려주지 않는다(⒝ 로 제외) — 「색만 있으면 이긴다」가 아니다
 *    · threshold·8축·SAME 조건·가격·⑧ 게이트는 **한 글자도 건드리지 않는다**
 */
function hasColorConflict(c: ComparisonCandidate): boolean {
  return (c.crossSellerConflicts ?? []).some((x) => x.conflict === "COLOR");
}

export function orderByCrossSellerVerdict(
  candidates: ComparisonCandidate[],
  /** 🔴 생략하면 **예전 동작 그대로** 다(기존 호출부·테스트 불변). */
  foreignColor?: string | null,
): ComparisonCandidate[] {
  /** 색상 증거가 있는 후보가 «하나라도» 있을 때만 2차 키가 의미를 갖는다. */
  const colorTieBreak =
    Boolean(foreignColor?.trim()) &&
    candidates.some((c) => !isColorUnverified(foreignColor, c.facts?.colorText) && !hasColorConflict(c));
  if (!candidates.some((c) => c.crossSellerVerdict) && !colorTieBreak) return candidates;
  // 판정이 없는 후보(2)는 동일상품/추정보다 뒤, 반증(3)보다 앞. Array.sort는
  // 안정 정렬이라 같은 등급 안에서는 confidence 내림차순이 그대로 유지된다.
  const rank = (c: ComparisonCandidate) =>
    c.crossSellerVerdict ? (CROSS_SELLER_PREFERENCE[c.crossSellerVerdict] ?? 2) : 2;
  const colorRank = (c: ComparisonCandidate) =>
    colorTieBreak && !isColorUnverified(foreignColor, c.facts?.colorText) && !hasColorConflict(c) ? 0 : 1;
  return [...candidates].sort((a, b) => rank(a) - rank(b) || colorRank(a) - colorRank(b));
}

export interface CandidateSelection {
  candidate: ComparisonCandidate;
  modelCodeEvidence: ModelEvidenceResult;
  /**
   * MATCHING-FIX-01 Phase C(CEO 지시, 2026-09-16) — 이 후보에서 **실제로 읽어낸**
   * 국내측 브랜드 품번. 지금까지 이 값은 compareModelCode 에 들어갔다가 그 자리에서
   * 버려졌고, 그래서 링크 행의 matched_model_name 이 늘 null 이었다
   * ("판정에 쓴 근거가 저장되지 않는다"의 실제 모습).
   *
   * 🔴 판정에는 쓰이지 않는다 — modelCodeEvidence 가 이미 그 일을 끝냈다. 이 칸은
   *    같은 값을 **밖으로 내보내기만** 한다. 추출을 지원하지 않는 도메인이면 null.
   */
  domesticModelCode: string | null;
  /** N-4.18-Q3 UI 후속(대표님 지시, 2026-08-27: "왜 이 후보가 선택됐는지 보여줘야
   * 한다") — 대표 후보보다 앞선 순위에서 modelCode conflict로 건너뛴 후보 수.
   * 0이면 원래도 top-1이 그대로 선택된 것(H-3-9 이전과 동일 결과) — UI가 이 값으로
   * "1위가 아니라 이 후보를 왜 골랐는지"를 문장으로 보여줄 수 있다. 판정 로직에는
   * 전혀 쓰이지 않는 순수 설명용 값이다. */
  skippedConflictCount: number;
}

export async function selectDomesticCandidate(
  candidates: ComparisonCandidate[],
  domain: string,
  foreignModelCode: string | null,
  fetchModelCode: (url: string) => Promise<string | null>,
  /** WU-113 P1 - 색상 2차 키. 생략하면 예전 동작 그대로다. */
  foreignColor?: string | null,
): Promise<CandidateSelection> {
  // MATCHING-2.0-INTEGRATION-1 — 판정이 있으면 판정 순으로 먼저 세운다(없으면
  // 입력 그대로). 아래 두 분기가 모두 이 목록을 쓰므로, 식별자 추출을 지원하지
  // 않는 도메인에서도 반증된 후보가 대표가 되지 않는다.
  const ordered = orderByCrossSellerVerdict(candidates, foreignColor);
  /**
   * MI-DISCOVERY-P5.2 Step 1(CPO 지시, 2026-10-07) — 제목에서 «이미 확정된» 품번을
   * 확인하는 경로는 **도메인 등록부와 무관** 하다. HTTP 요청이 필요 없고
   * (`confirmBrandCodeInTitle` 은 순수 함수), 돌려주는 값이 해외 품번 아니면 null
   * 둘뿐이라 어떤 도메인에서도 `conflict` 를 만들 수 없다.
   *
   * 🔴 그래서 예전처럼 「추출기 없는 도메인 → 즉시 unavailable」 로 끊지 않는다.
   *    실측(2026-10-07): deuxbebe 가 `AW26MS185 - Bubble Sweatshirt - Fern Green`
   *    처럼 품번을 제목에 그대로 적는데, 추출기 등록부에 없다는 이유만으로 품번을
   *    비교조차 못 하고 있었다.
   *
   * 🔴 HTTP 를 쓰는 기존 추출기는 **제목 확인이 실패했을 때만** 부른다 — 요청 수가
   *    늘지 않고, 기존 도메인(foretforet/bobochoses)은 제목에 품번이 없으면 예전과
   *    «완전히 동일한» 경로를 탄다.
   */
  const canExtract = supportsDomesticIdentifierExtraction(domain);
  if (ordered.length === 0) {
    // 🔴 예전 코드는 후보가 없을 때 `ordered[0]`(undefined)을 그대로 돌려줬다. 그
    //    동작을 바꾸지 않는다 — 여기서 throw 하면 호출부 가드가 달라진다.
    return {
      candidate: ordered[0],
      modelCodeEvidence: compareModelCode(foreignModelCode, null),
      domesticModelCode: null,
      skippedConflictCount: 0,
    };
  }

  const evaluated: {
    candidate: ComparisonCandidate;
    modelCodeEvidence: ModelEvidenceResult;
    domesticModelCode: string | null;
  }[] = [];
  for (const candidate of ordered.slice(0, MAX_EVIDENCE_CANDIDATES)) {
    /**
     * 🔵 MI-STOCK-CODE-01 근거 일치(CPO 결정 ① 2026-12-25) — 판정(match.ts)이 이미 확인한 품번을 «같이» 쓴다.
     *    예전에는 판정은 정규화된 품번으로 SAME 을 내고 이 자리는 제목 정확 일치만 봐서 「품번증거=unavailable」이
     *    같은 후보에 함께 적혔다. 🟢 `modelCodeNormalization` 은 구조화 브랜드 gate 를 통과했을 때만 선다.
     */
    let domesticModelCode =
      confirmBrandCodeInTitle(foreignModelCode, candidate.title) ??
      (candidate.modelCodeNormalization && candidate.facts?.brandModelCode === candidate.modelCodeNormalization.originCode
        ? candidate.modelCodeNormalization.originCode
        : null);
    if (domesticModelCode === null && canExtract) {
      // N-4.18-Q3 PART H-3-11 STEP 7(대표님 지시, 2026-08-27: "실제로 네트워크
      // 요청이 생략됐는지 확인한다") — isEvidenceEvaluationWorthwhile 가드가
      // 실제로 이 fetch 자체를 막는지 Vercel 로그로 관측할 수 있게 하는 관측용
      // 로그 한 줄. 판정 로직에는 전혀 관여하지 않는다.
      console.log(`[H-3-11] domestic modelCode fetch (${domain}): ${candidate.url}`);
      domesticModelCode = await fetchModelCode(candidate.url);
    }
    // MATCHING-FIX-01 Phase C — 판정에 쓴 그 값을 그대로 함께 들고 나간다(재계산 없음).
    evaluated.push({
      candidate,
      modelCodeEvidence: compareModelCode(foreignModelCode, domesticModelCode),
      domesticModelCode,
    });
  }
  // MATCHING-2.0-INTEGRATION-1 — 반증의 종류가 둘이 됐다. 품번이 어긋나는 것과
  // 대상·색상·상품군이 어긋나는 것은 같은 강도의 반증이고(match-truth.ts가 둘 다
  // CONFLICT로 끝낸다), 대표 후보에서 빼는 규칙도 같아야 한다.
  const winnerIndex = evaluated.findIndex(
    (e) => e.modelCodeEvidence !== "conflict" && e.candidate.crossSellerVerdict !== "CONFLICT",
  );
  if (winnerIndex === -1) return { ...evaluated[0], skippedConflictCount: 0 };
  return { ...evaluated[winnerIndex], skippedConflictCount: winnerIndex };
}

/**
 * P0-A.30.2 §C(CEO 지시, 2026-09-20) — **실제 Gemini 호출 상한.**
 *
 * 🔴 서버리스에서는 요청마다 프로세스가 새로 뜨므로 이 카운터는 «한 번의 가격
 *    조사 안에서만» 유효하다. 전역 상한을 만들려면 DB 카운터가 필요한데, 그건
 *    관측을 위해 또 다른 쓰기 경로를 만드는 일이다. 대신 더 강한 보호를 택했다:
 *    VISION_GATE_MODE 를 켜지 않으면 이 경로 자체가 돌지 않는다. 켜는 순간에도
 *    한 상품이 한 번에 부를 수 있는 최대는 이 숫자다.
 */
const VISION_TEST_CAP = Number(process.env.VISION_TEST_CAP ?? 30);

/**
 * E1 후보 «하나» 를 관측해서 vision_observations 에 남긴다.
 *
 * 🔴 링크를 만들지 않는다. 가격 경로에 닿는 것이 한 줄도 없다. 실패해도 삼킨다 —
 *    관측이 실패했다고 가격 조사가 멈추면 그건 관측이 아니라 의존이다.
 */
async function observeE1Candidate(args: {
  snapshotId: string;
  sourceId: string;
  shopDomain: string;
  candidate: { url: string; imageUrl: string | null; crossSellerVerdict?: string };
  originImageUrl: string;
  callCount: { n: number };
}): Promise<void> {
  if (args.callCount.n >= VISION_TEST_CAP) {
    console.warn("VISION_TEST_CAP_REACHED");
    return;
  }
  const candidateImageUrl = args.candidate.imageUrl;
  if (!candidateImageUrl) return;
  try {
    const seen = await hasVisionObservation({
      snapshotId: args.snapshotId,
      candidateUrl: args.candidate.url,
      model: VISION_MODEL_NAME,
      promptVersion: VISION_PROMPT_VERSION,
      mediaResolution: VISION_MEDIA_RESOLUTION,
      originImageUrl: args.originImageUrl,
      candidateImageUrl,
    });
    if (seen) return;
    args.callCount.n += 1;
    const observation = await observeVision(args.originImageUrl, candidateImageUrl);
    await recordVisionObservation({
      snapshotId: args.snapshotId,
      sourceId: args.sourceId,
      shopDomain: args.shopDomain,
      candidateUrl: args.candidate.url,
      originImageUrl: args.originImageUrl,
      candidateImageUrl,
      crossSellerVerdict: args.candidate.crossSellerVerdict ?? null,
      gate: "E1_TEST",
      observation,
    });
  } catch (e) {
    console.warn("[vision-observation] 관측 실패(가격 경로에는 영향 없음):", e instanceof Error ? e.message : e);
  }
}

/**
 * ══ 배치 조사 대상 선정 (BATCH-ACCESS-FILTER-01, CPO 승인 2026-09-30) ══════
 *
 * 🔴 여기 있던 인라인 필터에 `isCollectableAccess` 가 «빠져» 있었다. 그래서
 * 라이브 검색(domestic-price-sources/search/route.ts:187)은 막힌 사이트를 걸러
 * 내는데 **배치는 매일 계속 두드렸다** — comparison-shop.ts:50 이
 * 「막힌 사이트를 반복 호출하지 않는다(CEO 명시) — 조사 대상을 고르는 모든
 * 자리가 이 함수 하나를 쓴다」고 적어 둔 약속을 이 자리가 지키지 않았다.
 *
 * 🔴 조건을 «새로 쓰지 않는다». 공통 함수를 그대로 부른다 — 그 함수의 계약이
 * 곧 정책이고, 여기서 다시 판단하면 두 곳이 갈라진다.
 *
 * 🔴 `null`(= 확인 안 함)은 «통과» 다. 053 실측 분포가 「국내: null 16 · OK 1 ·
 * LOGIN_REQUIRED 1」이므로, null 을 막으면 국내 조사가 통째로 멈춘다.
 * `MarketSourceAccessStatus` 에 "UNKNOWN" 이라는 값은 «없고» null 이 그 자리다.
 *
 * 🔴 다른 축(enabled · status · category_scope)은 한 글자도 바꾸지 않았다.
 *
 * 이름 있는 함수로 꺼낸 이유: 테스트가 조건을 «베껴 쓰지» 않고 이것을 직접 재게
 * 하기 위해서다(replica 를 만들면 원본이 바뀔 때 테스트가 조용히 거짓이 된다).
 */
export function isBatchSurveyTarget(
  source: Pick<DomesticPriceSource, "enabled" | "status" | "accessStatus" | "categoryScope">,
  categoryScopes: string[] | null,
): boolean {
  return (
    source.enabled &&
    source.status === "ACTIVE" &&
    isCollectableAccess(source.accessStatus) &&
    sourceFitsScopes(source.categoryScope, categoryScopes)
  );
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * MI-P0-02c ②(CPO 지시, 2026-10-11) — **저장경로의 최종 판정을 DB 없이 부를 수
 * 있게 한다.** 아래 `runDomesticPriceCheck` 의 판정 구간을 그대로 옮겼다 —
 * 로직은 한 줄도 바뀌지 않았고, 그 함수가 이제 이것을 부른다(사본이 아니다).
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **왜 필요한가.** MI-P0-02b 까지 측정한 것은 실시간 라우트의 `matchTruth`
 *    까지였다. 그런데 Master 가격 사다리인 이 경로에는 **그 뒤에 판정이 더 있다**:
 *
 *      ① 자기참조 제외       isSelfReferenceCandidate            ← 이미 있었다
 *      ② Gate 1              isEvidenceEvaluationWorthwhile      false → 링크 없음
 *      ③ 대표 1건 선정       selectDomesticCandidate
 *      ④ matchType + rescue 둘  toDomesticMatchType              NOT_MATCHED → 링크 없음
 *      ⑤ verified            decideCandidateEvidence → applyEvidenceDecision
 *      ⑥ matchTruth          evidenceDecision.truth
 *      ⑦ 🔴🔴 최종 owner     priceTierFromLink
 *             EXACT · COMPARISON · REFERENCE · EXCLUDED  ← 국내 가격 근거는 이 칸이 정한다
 *
 * 🔴 **실시간 라우트에는 ②④가 «없다».** 라우트는 후보 «전부» 에 matchTruth 를
 *    붙이고, 이 경로는 게이트 둘을 통과한 **샵당 대표 1건** 만 링크로 만든다.
 *    그래서 두 경로의 KPI 분모가 구조적으로 다르다 — 모르고 한쪽 숫자를 다른 쪽에
 *    쓰면 그게 그대로 거짓 보고가 된다.
 *
 * 🔴 **하니스가 이 합성을 재구현하지 않는다.** `runDomesticPriceCheck` 는 DB·
 *    Vision·upsert 를 쓰므로 로컬에서 부를 수 없고, 그래서 1차 측정은 이 구간을
 *    통째로 건너뛰었다. 손으로 다시 쓰면 expected 와 actual 을 같은 손으로 만드는
 *    circular test 가 된다(MI-P0-02 금지 ⑥).
 *
 * 🔴 DB·Vision·upsert 는 옮기지 «않았다» — 판정이 아니고 이 함수 뒤에 온다
 *    (Vision 주석이 「어떤 판정 칸에도 들어가지 않는다」고 못 박아 뒀다).
 * 🔴 게이트 로그(MI-REAL-12 Track B)는 호출부가 그대로 남긴다 — 로그 문장을
 *    바꾸지 않기 위해 필요한 값만 `observed` 로 돌려준다.
 */
/** 🔴 유니온 반환에 타입을 «명시» 한다 — 추론에 맡겼다가 판별자가 죽은 전례가 있다. */
export type DomesticJudgement =
  | { kind: "NO_CANDIDATES"; selfReferenceExcluded: number; brandExcluded: number }
  | {
      kind: "DROPPED";
      /** 🔴 어느 게이트에서 떨어졌는가. 「후보가 없다」와 섞지 않는다. */
      gate: "EVIDENCE_NOT_WORTHWHILE" | "NOT_MATCHED";
      selfReferenceExcluded: number;
      /** 🔵 취급 제외 브랜드라 **판정 전에 빠진** 후보 수(CPO §1②). 🔴 게이트 탈락이 아니다. */
      brandExcluded: number;
      candidateCount: number;
      observed: {
        candidate: ComparisonCandidate;
        modelCodeEvidence: ModelEvidenceResult | null;
        initialMatchType: DomesticMatchType | null;
        orderedRank: number | null;
      };
    }
  | {
      kind: "JUDGED";
      selfReferenceExcluded: number;
      /** 🔵 취급 제외 브랜드라 **판정 전에 빠진** 후보 수(CPO §1②). 🔴 게이트 탈락이 아니다. */
      brandExcluded: number;
      candidateCount: number;
      best: ComparisonCandidate;
      modelCodeEvidence: ModelEvidenceResult;
      domesticModelCode: string | null;
      skippedConflictCount: number;
      matchType: DomesticMatchType;
      verified: boolean;
      matchTruth: MatchTruth;
      matchReasons: string[];
      evidenceDecision: CandidateEvidenceDecision;
      /** 🔴🔴 **최종 owner 의 값.** */
      priceTier: DomesticPriceTier;
    };

export interface JudgeDomesticInput {
  domain: string;
  candidates: ComparisonCandidate[];
  /** 원상품 URL — 자기참조 판정의 기준. */
  sourceUrl: string | undefined;
  foreignModelCode: string | null;
  /** `input.dna.color`. 🔴 색상을 «읽지 못한» 사실이 판정에 들어간다. */
  foreignColor: string | null;
  /** 🔴 주입받는다 — 호출부가 fetch 횟수를 센다. */
  fetchModelCode: (url: string) => Promise<string | null>;
  /**
   * 🔵 HUMAN-SAME-RESCUE-01(CPO 2026-12-28 ③) — **이 스냅샷에서 사람이 SAME 으로 확정한 URL 키.**
   *    약한 후보 게이트(⑧ · NOT_MATCHED)가 그 URL 을 «평가할 가치 없음» 으로 버리지 않게 한다.
   * 🔴 사람 판정이 있을 때만 · 스냅샷 한정 · 시스템 판정·점수는 그대로 · 없으면 동작 불변.
   */
  verifiedSameUrlKeys?: readonly string[];
}

export async function judgeDomesticCandidate(input: JudgeDomesticInput): Promise<DomesticJudgement> {
  const notSelf = input.candidates.filter((c) => !isSelfReferenceCandidate(input.sourceUrl, c.url));
  const selfReferenceExcluded = input.candidates.length - notSelf.length;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **취급 제외 브랜드 후보를 «판정 전» 에 뺀다**(CEO 결정 2026-11-07 · CPO §1②)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **왜 여기인가** — 이 함수는 `run-domestic-price-check` 에서 **한 곳에서만** 불린다.
   *    그래서 생산자가 여섯이어도(등록부 · URL 풀 · AI 답변 · 웹검색 · 국내목록 ·
   *    해외자동) **모든 후보가 반드시 이 줄을 지난다** — 유일한 choke point 다.
   * 🔴 **자기참조 제외와 같은 모양** 이다 — 「선택에 들어가는 목록에서만」 뺀다.
   *    점수(`scoreCandidateMatch`)도 선택 규칙도 게이트도 **건드리지 않는다**.
   * 🔴 그래서 다른 브랜드 후보의 순서 · confidence · 판정은 **전과 완전히 같다**.
   */
  /** 🔵 CPO 2026-12-16 — 페이지 facts 의 brand 와 상품명까지 넘긴다(전엔 검색 결과의 `c.brand` 만 봐서 facts brand 가 «Main Story» 여도 지나갔다). */
  const candidates = notSelf.filter(
    (c) => !isExcludedCandidate({ brand: c.brand ?? c.facts?.brand ?? null, url: c.url, title: c.title }),
  );
  const brandExcluded = notSelf.length - candidates.length;
  if (brandExcluded > 0) {
    console.log(`[BRAND-EXCLUDED] candidates dropped before judging (${input.domain}): ${brandExcluded}건`);
  }
  if (candidates.length === 0) return { kind: "NO_CANDIDATES", selfReferenceExcluded, brandExcluded };

  const worthwhileBySystem = isEvidenceEvaluationWorthwhile(candidates, input.foreignModelCode, input.domain);
  /** 🔵 HUMAN-SAME-RESCUE-01 — 시스템이 버리려는 묶음에 사람 SAME URL 이 있으면 그 URL 만으로 평가한다. */
  const humanSameCandidates =
    !worthwhileBySystem && input.verifiedSameUrlKeys && input.verifiedSameUrlKeys.length > 0
      ? candidates.filter((c) => input.verifiedSameUrlKeys!.includes(reviewKey(c.url)))
      : [];
  const rescuedByHuman = humanSameCandidates.length > 0;
  const worthwhile = worthwhileBySystem || rescuedByHuman;
  const top = candidates[0]!;
  if (!worthwhile) {
    return {
      kind: "DROPPED",
      gate: "EVIDENCE_NOT_WORTHWHILE",
      selfReferenceExcluded,
      brandExcluded,
      candidateCount: candidates.length,
      observed: { candidate: top, modelCodeEvidence: null, initialMatchType: null, orderedRank: null },
    };
  }

  const { candidate: best, modelCodeEvidence, domesticModelCode, skippedConflictCount } =
    await selectDomesticCandidate(
      rescuedByHuman ? humanSameCandidates : candidates,
      input.domain,
      input.foreignModelCode,
      input.fetchModelCode,
      input.foreignColor,
    );

  const { matchType: initialMatchType } = toDomesticMatchType(best.matchLevel ?? "low");
  let matchType = initialMatchType;
  // P-7-C STEP 2 P1/P2 — modelCode 가 exact/partial 이면 텍스트 점수가 낮다는
  // 이유만으로 후보를 버리지 않는다. matchConfidence 는 승격하지 않는다.
  if (matchType === "NOT_MATCHED" && (modelCodeEvidence === "exact" || modelCodeEvidence === "partial")) {
    matchType = "REVIEW_REQUIRED";
  }
  // MATCHING-2.0-INTEGRATION-1 — 같은 이유, 같은 모양(교차판매처 근거).
  if (
    matchType === "NOT_MATCHED" &&
    (best.crossSellerVerdict === "SAME" || best.crossSellerVerdict === "PRESUMED_SAME")
  ) {
    matchType = "REVIEW_REQUIRED";
  }
  /** 🔵 HUMAN-SAME-RESCUE-01 — 사람이 SAME 으로 확정한 URL 은 텍스트 점수로 버리지 않는다(판정 등급은 그대로). */
  if (matchType === "NOT_MATCHED" && input.verifiedSameUrlKeys?.includes(reviewKey(best.url))) {
    matchType = "REVIEW_REQUIRED";
  }
  if (matchType === "NOT_MATCHED") {
    return {
      kind: "DROPPED",
      gate: "NOT_MATCHED",
      selfReferenceExcluded,
      brandExcluded,
      candidateCount: candidates.length,
      observed: { candidate: best, modelCodeEvidence, initialMatchType, orderedRank: skippedConflictCount },
    };
  }

  const evidenceDecision = decideCandidateEvidence({
    match: { confidence: best.confidence, level: best.matchLevel ?? "low", reasons: best.matchReasons ?? [] },
    modelCode: modelCodeEvidence,
    options: "unavailable",
    image: "unavailable",
    crossSeller: best.crossSellerVerdict,
    crossSellerBlockers: best.crossSellerBlockers,
    crossSellerConflicts: best.crossSellerConflicts,
    colorUnverified: isColorUnverified(input.foreignColor, best.facts?.colorText),
    /** 🔵 CORE SPRINT 3 STEP 4-E — 브랜드+상품명 SAME 은 자동확정하지 않는다(decision.ts). */
    crossSellerIdentityBasis: best.crossSellerIdentityBasis ?? null,
  });

  const { verified, matchReasons: evidenceMatchReasons } = applyEvidenceDecision(
    [...(best.matchReasons ?? []), ...(best.crossSellerReasons ?? [])],
    evidenceDecision,
  );
  const selectionReasons =
    skippedConflictCount > 0
      ? [...evidenceMatchReasons, `텍스트 유사도 상위 ${skippedConflictCount}건은 modelCode 충돌로 제외하고 이 후보를 선택함`]
      : evidenceMatchReasons;
  const matchReasons = [
    ...selectionReasons,
    ...buildMatchProvenanceReasons({
      truth: evidenceDecision.truth,
      modelCode: modelCodeEvidence,
      crossSeller: best.crossSellerVerdict,
      matchLevel: best.matchLevel ?? "low",
      foreignModelCode: input.foreignModelCode,
      domesticModelCode,
    }),
  ];

  return {
    kind: "JUDGED",
    selfReferenceExcluded,
    brandExcluded,
    candidateCount: candidates.length,
    best,
    modelCodeEvidence,
    domesticModelCode,
    skippedConflictCount,
    matchType,
    verified,
    matchTruth: evidenceDecision.truth,
    matchReasons,
    evidenceDecision,
    // 🔴 최종 owner. 새로 계산하지 않고 그 함수를 부른다.
    /** 🔵 CORE SPRINT 3 후속 — 증거 등급(verdict 포함)에서 파생한다(축 합계 SAME·PRESUMED 의 matchTruth 는 SIMILAR). */
    priceTier: priceTierFromLink({
      matchTruth: evidenceDecision.truth,
      verified,
      crossSellerVerdict: best.crossSellerVerdict ?? null,
    }),
  };
}

export async function runDomesticPriceCheck(input: DomesticPriceCheckInput): Promise<DomesticPriceCheckResult> {
  const sourceErrors: string[] = [];
  const accessBlockedShops: string[] = [];
  let linksCreatedOrUpdated = 0;
  // N-4.18-Q3 PART H-3-11 STEP 7 — 아래 fetchDomesticModelCode 호출을 감싸는
  // 카운터 하나만 잰다(판정 로직에는 관여하지 않음). P-28(2026-09-03)에서
  // foretforet.com 하드코딩을 걷어내고 도메인 무관 카운터로 일반화했다.
  let domesticModelCodeFetchCount = 0;

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **취급 제외 브랜드 — 검색 «전» 에 끝낸다**(CEO 결정 2026-11-07 · CPO §1①)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **왜 후보 제외만으로는 안 되는가** — 실측(CEO Evidence Review 11쌍)에서
   *    Main Story 5쌍의 **원상품 brand 가 5/5 Main Story** 였다. 후보만 빼면 그 상품은
   *    검색을 끝까지 돌리고 후보가 0 이 되어 **「후보를 찾지 못했습니다」로 보인다** —
   *    즉 **정상 공급 실패와 취급 제외가 구별되지 않는다**(CPO 가 지적한 그 자리).
   * 🟢 그래서 여기서 끊는다. **외부 HTTP 0 · 검색 0 · 판정 0 · DB 쓰기 0.**
   * 🔴 **이것은 판정 완화도 강화도 아니다** — matcher 입력에 **닿지 않는다**.
   * 🔴 `skipIfCheckedToday` 조기 종료와 **같은 반환 모양** 이다(새 계약 0).
   */
  if (isExcludedOriginBrand(input.dna.brand.value)) {
    console.log(`[BRAND-EXCLUDED] origin brand=${input.dna.brand.value} — 검색/판정을 시작하지 않았다`);
    return {
      linksCreatedOrUpdated: 0,
      pricesRecorded: 0,
      sourceErrors: [],
      domesticModelCodeFetchCount: 0,
      brandExcluded: { brand: EXCLUDED_BRAND_LABEL, notice: EXCLUDED_BRAND_NOTICE },
    };
  }

  const alreadyChecked = input.skipIfCheckedToday
    ? await hasObservationToday(input.snapshotId, "DOMESTIC_SHOP")
    : false;
  if (alreadyChecked)
    return { linksCreatedOrUpdated: 0, pricesRecorded: 0, sourceErrors: [], domesticModelCodeFetchCount: 0 };

  /* P0-A.30.2 — 기본값은 «꺼짐». 환경변수를 켜지 않으면 이 배선은 한 줄도
     실행되지 않고, 따라서 Production 일반 사용자 경로는 그대로다(CEO §12). */
  const visionGateMode = process.env.VISION_GATE_MODE ?? null;
  const visionCallCount = { n: 0 };
  const snapshotThumbnailUrl = input.dna.imageUrls[0] ?? null;

  const searchTitle = stripLeadingDevTag(input.dna.title);
  const sku = input.dna.identifier?.tier === "SKU" ? input.dna.identifier.value : undefined;
  /**
   * MI-MATCHING-INTEGRATION-2(CEO 지시, 2026-09-13) — **다른 판매자의 검색창에
   * 이 판매자의 재고번호를 넣지 않는다.**
   *
   * searchTerms(후보 질의 사다리)를 채운 뒤에도 이 줄은 여전히
   * buildDomesticShopQuery(dna)였다. tier가 SKU인 상품에서 그 값은 판매처 자신의
   * 재고번호(Smallable AAA1804922)이고, searchTerms가 어떤 이유로든 비면
   * (searchOneDomesticShop의 하위호환 분기) 그 번호가 그대로 Bobo 공식몰로
   * 나간다 — 언제나 0건인 말이 폴백 자리에 장전돼 있는 상태였다.
   *
   * 폴백도 "이 상품을 가리키는 말"이어야 한다. 사다리의 첫 칸이 곧 가장 좁은
   * 그 말이므로 같은 값을 쓴다(두 곳이 다른 정책을 갖지 않는다).
   */
  const englishTerms = buildCrossSellerSearchQueries(input.dna).map(stripLeadingDevTag).filter(Boolean);
  /**
   * ════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **MLS2 §1-2 — 한글 질의를 «사다리 뒤에» 더한다**(CPO 지시 2026-11-06)
   * ════════════════════════════════════════════════════════════════════════
   *
   * CPO 요구: 「**영어 검색과 한글 검색을 모두 실행한다**」 ·
   *           「원본 영어 상품명을 **항상 보존** 한다」 ·
   *           「등록된 브랜드 alias 는 공식 검색어로 사용」.
   * 🟢 그래서 **영문 사다리를 그대로 두고 뒤에 붙인다** — 영문이 결과를 내면
   *    루프가 거기서 멈추므로(`confirmedExternalSame` / 0건 조건) **기존 동작 불변** 이고
   *    한글 질의는 **영문이 못 찾았을 때만** 실제 HTTP 를 쓴다.
   *
   * 🔴🔴 **`titleKo` 는 쓰지 않았다 — 실측으로 반증됐다**(2026-11-06 · 스냅샷 619):
   * ```
   * titleKo 빈값 **484**(source ORIGINAL — 번역이 생성된 적이 없다) · 한글 포함 113
   * 🔴 그 113건의 한글 토큰이 **전부 일반 카테고리 명사** 다 —
   *    「키즈 티셔츠」 · 「바지」 · 「티셔츠」 · 「남성 셔츠」 ⟹ **식별력 0**
   * 🔴 그것을 검색어로 쓰면 브랜드 **전체 카탈로그** 가 돌아온다. 이 저장소가 이미
   *    그 실패를 측정해 뒀다 — 「페페」 단독 재검색 = **100건** 이고 사이트별 상위 5건
   *    제한 때문에 **목표 상품이 밀려나 못 찾는다**(`comparison-search/index.ts` 주석).
   * ⟹ 🔴 CPO 승인 범위이지만 **구현하면 해로운 것이 측정됐다** ⟹ 보고하고 멈췄다.
   * ```
   * 🟢 **대신 식별력이 있는 한글 질의를 쓴다** — 같은 실측이 가리키는 그 모양
   *    (「alias + 식별 토큰」 = 「페페 Vernice Nero」가 3건으로 좁혀진 골든케이스).
   * 🔴 alias 는 **등록부에서만** 온다(`lookupBrandAlias`) — 새 alias 를 **만들지 않는다**.
   * 🔴 품번이 없으면 한글 질의를 **만들지 않는다**(일반 명사 단독 질의 금지).
   */
  /**
   * 🔵 **MLS2 STEP 2(CPO 승인)** — 한글 질의 생성의 owner 는 `buildKoreanDiscoveryQueries`
   *    **하나** 다. 🔴 이 자리에서 문자열을 조립하지 않는다(1차 구현의 인라인을 걷었다).
   * 🔴 그 모듈이 **거부 조건** 을 쥔다 — alias 미등록 / 품번 없음이면 **빈 배열** 이다.
   */
  const koreanQuery = buildKoreanDiscoveryQueries({
    brandAlias: lookupBrandAlias(input.dna.brand.value || undefined),
    brandModelCode: input.dna.brandModelCode,
    koreanTitle: input.dna.koreanTitle,
  });
  const searchTerms = [...englishTerms, ...koreanQuery.queries];
  const searchTerm = searchTerms[0] ?? searchTitle;

  // STEP 1 — 활성 소스 대상으로 검색해서 동일상품 후보를 찾고, 신뢰도에 따라
  // domestic_product_links를 만들거나 갱신한다(NOT_MATCHED는 링크를 만들지 않는다).
  //
  // N-4.18-J STEP J-4/J-13(대표님 지시, 2026-08-25: "P0 우선 검색 → 95% 후보
  // 발견 → P1 검색 중단 가능", "검색 요청량/비용이 불필요하게 증가하지 않게") —
  // P0 소스를 먼저 검색하고, very_high(95%+) 매칭이 하나라도 나오면 P1/P2
  // 소스는 검색하지 않는다(사이트별 실제 HTTP 요청 자체를 절약). P0에서 확실한
  // 동일상품을 못 찾았을 때만 나머지 소스까지 검색한다 — recall(후보를 최대한
  // 놓치지 않는다) 원칙은 그대로 유지하면서, 이미 충분한 경우에만 비용을 아낀다.
  //
  // GLOBAL-MARKET ③-2 — s.enabled는 listDomesticPriceSources(workspaceId)가 이미
  // "카탈로그 ON && 이 판매자 ON"으로 합친 실효값이다. 판단 기준은 그대로고,
  // 대상 목록만 판매자별로 좁혀진다(P0 우선 검색/조기 중단 로직은 안 건드림).
  //
  // TTAEJYO 2.0(CEO 지시, 2026-09-12) — 여기에 카테고리 적합도를 한 겹 더 얹는다.
  // domestic_price_sources.category_scope는 029부터 있었고 값도 채워져 있었는데
  // 이 루프가 한 번도 읽지 않았다 — 그래서 어떤 상품이든 아동복 편집샵 전부를
  // 매일 크롤링했고, 맞지 않는 샵의 0건이 화면에서는 "국내 비교상품 없음"으로
  // 읽혔다. 범위를 못 정하면(undefined) 필터는 걸리지 않는다(= 오늘 동작 그대로).
  const registrySources = await listDomesticPriceSources(input.workspaceId);
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 POLICY-GATE-01 — **자동수집 금지 도메인. 생산자와 무관하게 «하나» 다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * CPO 확정(2026-10-28): 「수집 가능 여부는 **어디서 URL 을 발견했는가** 가 아니라
   * **어떤 사이트인가** 를 기준으로 동일하게 적용한다.」
   *
   * 🔴 그 전까지 **비대칭이 실재했다** — 등록부 검색은 `collection_strategy` 게이트를
   *    지나는데(`comparison-search/index.ts:285`) **일시 후보 풀들은 지나지 않아서**,
   *    `NOT_AVAILABLE` 인 `11st.co.kr` 을 AI Search 경로로 **실제로 크롤했다**(E2E-06/08).
   *
   * 🔴 **`NOT_AVAILABLE` 만** 넣는다. `MANUAL` 은 「약관 금지」가 아니라 **「아직 조사하지
   *    않았다」** 다(메모 `manual-means-uninvestigated-not-uncollectable`) — 넣으면
   *    `danawa` 같은 **정상 후보가 사라진다**(실측: 현재 생존 2건 중 하나).
   * 🟢 **추가 DB 호출 0** — 바로 위에서 이미 읽은 목록을 쓴다.
   * 🔴 Search 자체는 막지 않는다 — URL 발견은 그대로이고 **여는 것** 만 막는다.
   */
  const notAvailableDomains = new Set(
    registrySources
      .filter((s) => s.collectionStrategy === "NOT_AVAILABLE")
      .map((s) => s.domain.trim().toLowerCase())
      .filter(Boolean),
  );
  /**
   * 🔴 MI-020 §4 — 시장 **충돌 감지** 에 쓰는 도메인 집합이다. 🔴 `allSources`(아래)가
   *    아니라 **필터 «전»** 목록을 쓴다 — scope/활성 필터를 거치면 「등록부에 있는데
   *    외화가 왔다」는 충돌을 그 상품 scope 밖에서는 못 보게 된다.
   * 🔴 이 집합은 **KR 근거가 아니다**(candidate-market.ts 주석).
   */
  const registeredDomains = new Set(registrySources.map((s) => s.domain.trim().toLowerCase()));
  const allSources = registrySources.filter((s) => isBatchSurveyTarget(s, input.categoryScopes ?? null));
  const p0Sources = allSources.filter((s) => s.priority === "P0");
  const otherSources = allSources.filter((s) => s.priority !== "P0");
  /**
   * MATCHING-2.0-INTEGRATION-1(CEO 지시, 2026-09-13) — 저장 경로가 쓰던 질의를
   * 라이브 검색 라우트와 **같은 질의**로 맞춘다.
   *
   * ── 무엇이 실제로 빠져 있었나 ────────────────────────────────────────────
   * MATCHING-2.0-CORE는 검색어를 여럿으로 넓히고(buildCrossSellerSearchQueries)
   * 등록상품의 사실 묶음을 질의에 실었다(productFactsFromIdentityDna). 그런데
   * 그 두 줄이 들어간 곳은 /api/domestic-price-sources/search 한 곳뿐이다.
   * DB에 링크와 관측을 남기는 유일한 경로인 이 함수는 예전 모양 그대로였다:
   *
   *   searchTerm  = buildDomesticShopQuery(dna)   ← 단 하나
   *   facts       = 없음                          ← 교차판매처 판정이 돌 수 없음
   *
   * Smallable 상품의 DNA는 identifier.tier="SKU"(AAA1804922)라 그 하나뿐인
   * 검색어가 판매처 자신의 재고번호가 된다. 그 번호로 Bobo 공식몰을 검색하면
   * 언제나 0건이고, 0건이면 링크도 관측도 생기지 않는다 — 프로덕션 MI에서
   * Bobo가 "국내에 없는 상품"으로 보이던 1차 원인이 정확히 이 한 줄이었다.
   *
   * 새 검색 정책도 새 판정도 만들지 않는다. 이미 있는 두 함수를 같은 인자로
   * 부르기만 한다 — 그래야 화면이 🟢이라고 말한 그 판정이 그대로 저장된다.
   */
  const query = {
    title: searchTitle,
    brand: input.dna.brand.value || undefined,
    sourceUrl: input.dna.sourceUrl,
    sku,
    searchTerm,
    searchTerms,
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 **COMMON-EVIDENCE-1 — 원상품 Evidence 비대칭을 «owner 단일화» 로 해소했다**
     * ══════════════════════════════════════════════════════════════════════════
     *
     * 🔴 **A6 에서 철회했던 이유를 «고쳐서» 복구했다 — 호출만 되살린 것이 아니다.**
     * ```
     * A6 의 원인  Evidence 합성이 **owner 가 아니라 «호출부» 에 있었다** ⟹
     *             운영 3곳만 감싸고 하니스는 안 감싸서 **같은 원상품인데 facts 가 갈렸다**
     *             ⟹ `SPRINT2-QUERY-PARITY` **Q-4** 가 그 갈림을 FAIL 로 잡았다(정당한 FAIL)
     * 🟢 해결     `originFactsFromIdentityDna`(crawler/origin-facts.ts) **하나** 를 만들고
     *             **운영과 하니스가 그 함수를 함께** 부른다 ⟹ 갈릴 구조가 **사라졌다**
     * 🔴 Q-4 는 **완화하지 않았다** — 같은 owner 를 양쪽에서 단언하도록 **강화** 했다
     *             (+ 어느 쪽도 `attachProductEvidence` 를 **직접 부르지 않는다**)
     * 🔴 A3-a(`attachProductEvidence` 를 shared 로 이전)는 **하지 않았다** —
     *             `packages/shared` 의 dependencies 가 `{}` 라 순환이 되고, 등록부
     *             소유 계층 이동을 동반한다(CPO 보류 유지). 🟢 합성은 **crawler** 에 뒀다.
     * ```
     * 🔴 **Matcher 는 여전히 evidence 를 읽지 않는다**(계약 P2) — 공급이 판정을 바꾸지 않는다.
     */
    facts: originFactsFromIdentityDna(input.dna),
  };
  const toRef = (s: (typeof allSources)[number]) => ({
    id: s.id,
    name: s.name,
    domain: s.domain,
    currency: s.currency,
    collectionStrategy: s.collectionStrategy,
  });

  /* ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 WU-130 — **해외 자동검색을 여기서 «같이» 시작한다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 왜 필요한가 — 해외 비교 판매처 검색은 **이미 운영되고 있었지만 화면에서만** 돌았다
   * (`ComparisonShopSearch` → `/api/comparison/search`). 그래서 그 후보들은
   * `judgeDomesticCandidate` 를 통과한 적도, 해외 금액 집계(`candidateOverseasPrice`)에
   * 들어간 적도 **없다** — 「🧾 해외 동일상품 참고가격」은 셀러가 **URL 을 붙여넣을 때만**
   * 채워졌다. 🔴 그것이 「아무것도 안 하면 후보가 없다」의 해외쪽 원인이다.
   *
   * 🔴 **await 를 뒤로 미룬다.** 국내 검색과 **병렬** 로 돌려 벽시계 시간을 늘리지
   *    않는다(실측 해외 1회 ≈ 3초). 🟢 실패해도 국내 경로를 멈추지 않는다.
   * 🔴 `categoryScopes` 를 **다시 계산하지 않는다** — 호출부가 준 그 값을 넘긴다.
   */
  let overseasAutoMetrics: OverseasAutoPoolMetrics | null = null;
  /** 🔵 SAVED-CANDIDATE-RECHECK — 저장 후보 재확인은 해외 자동 검색을 부르지 않는다. */
  const overseasAutoPromise = input.savedRecheckOnly
    ? Promise.resolve(null)
    : collectOverseasAutoPool({
        query,
        categoryScopes: input.categoryScopes ?? null,
      }).catch(() => null);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **SPRINT 2 — 단계별 비용 계측**(CPO 구현 방향 ⑥ · 2026-11-16)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **P0 와 그 뒤 검색을 «같은» 수집기로 받는다** — 두 수집기를 쓰면 「P0 에서
   *    끝났다」와 「P1 까지 갔다」를 숫자로 구분할 수 없게 된다(아래 로그가 그 둘을 가른다).
   * 🟢 수집기는 **이 파일 안에서만** 산다 — DB 쓰기 0 · 응답 계약 외 노출 0.
   */
  const stageCollector = createDomesticStageCollector();
  /** 🔵 SAVED-CANDIDATE-RECHECK — 저장 후보 재확인은 국내 등록부 검색을 부르지 않는다(검색 0회). */
  const p0Results = input.savedRecheckOnly ? [] : await searchDomesticShops(query, p0Sources.map(toRef), stageCollector.observer);
  const p0StageRecordCount = stageCollector.records.length;
  /**
   * 🔴🔴 **이 줄을 «되살리지» 않는다**(CPO 지정 제약 · SPRINT 2).
   *
   * `foundVeryHighInP0` 는 **사실상 죽어 있다** — WU-095 가 거짓 `very_high`(모든
   * Cafe24 URL 이 `…/display/1/` 로 끝나 slug 가 「1」로 충돌해 0.95 바닥값이
   * 무조건 발화하던 것)를 제거한 뒤의 **정상 상태** 이고, SPRINT 1 라이브에서
   * 국내 후보는 **전건 `low` · confidence 0** 이었다.
   *
   * 🔴 그리고 **CEO 전략의 축(「동일 후보 수」)으로 바꿀 수도 없다** — 이 시점에는
   *    SAME verdict 가 **존재하지 않는다**. 판정은 `judgeDomesticCandidate`(:2087 호출)
   *    이고 여기서 **676줄 뒤** 다. 그 순서를 뒤집는 것은 「수집↔판정 교대」 구조
   *    변경이고 **CPO 가 SPRINT 2 범위에서 불허(⒜)** 했다 ⟹ 제약으로 보고한다.
   * 🟢 대신 **진짜 조기 종료는 샵 사다리 안에 이미 있다**(`comparison-search/index.ts`)
   *    — 거기서 멈추는 조건은 `crossSellerVerdict === "SAME"`(자기참조 제외)이고,
   *      SIMILAR·PRESUMED_SAME 은 그 조건을 **만족하지 못한다**(CPO ③④ 그대로).
   */
  const foundVeryHighInP0 = p0Results.some((r) => r.candidates.some((c) => c.matchLevel === "very_high"));
  const otherResults =
    !input.savedRecheckOnly && otherSources.length > 0 && !foundVeryHighInP0
      ? await searchDomesticShops(query, otherSources.map(toRef), stageCollector.observer)
      : [];
  const overseasAuto = await overseasAutoPromise;
  overseasAutoMetrics = overseasAuto?.metrics ?? null;
  if (overseasAutoMetrics) {
    /** 🔴 계측을 로그로 내보낸다 — Production 화면은 로그인 뒤라 CTO 가 응답을 읽을 수
     *  없다(메모 `production-payload-is-unreachable`). 기존 `[WU-024-urlpool]` 와 같은
     *  규약이고 **계산하지 않는다**(pool 이 낸 값을 그대로 옮긴다). */
    console.log(
      `[WU-130-overseas] ${JSON.stringify({
        snapshot: input.snapshotId,
        registrySources: overseasAutoMetrics.registrySources,
        eligibleShops: overseasAutoMetrics.eligibleShops,
        outcomes: overseasAutoMetrics.outcomes,
        candidates: overseasAutoMetrics.candidates,
        providerCalls: overseasAutoMetrics.providerCalls,
      })}`,
    );
  }
  /**
   * 🔴🔴 **일시 shopId 가 달려 있어야만** 이 자리에 넣을 수 있다. 실제
   *    `comparison_shops.id` 를 넣으면 아래 루프가 `upsertDomesticProductLink` 로
   *    **해외 판매처를 국내 링크 테이블에 저장한다**(= 국내 최저가·판정·알림 오염).
   *    🟢 `collectOverseasAutoPool` 이 그 id 를 갈아 넣는 것이 그 함수의 유일한 일이다.
   *
   * 🔴 왜 `transientPools` 가 아니라 **여기** 인가 — 그 루프는 `withConfidence` 재점수 +
   *    `enrichCandidatePrices` 를 돌린다. 해외 경로는 `searchOneShop` 안에서 **그 둘을
   *    이미** 끝냈다(실측: 반환 후보의 `matchLevel` 4/4 · `priceStatus` 채워짐).
   *    여기 넣으면 **같은 일을 두 번** 하고 HTTP 비용이 늘어난다.
   * 🟢 그리고 이 자리이기 때문에 아래 두 중복 집합(`existingCanonicalUrls` ·
   *    `existingUrls`)이 해외 후보를 **같이 본다** — 붙여넣은 URL 이 이미 자동으로
   *    찾아진 후보면 `ALREADY_CANDIDATE` 로 빠지고 HTTP 를 쓰지 않는다.
   * 🔴 **그 대가 하나를 적는다** — 아래 Gemini 게이트의 `deterministicHit` 가 이제
   *    해외 후보의 `very_high` 도 본다(= Gemini 를 더 자주 건너뛴다). 🟢 flag 가
   *    OFF 라 **현재 효과는 0** 이고, 조건의 뜻(「결정적 후보가 이미 있으면 안 부른다」)은
   *    그대로다. 🔴 `foundVeryHighInP0`(국내 2차 검색 여부)는 **이 줄 «위»** 에서
   *    국내 결과만으로 이미 확정됐다 — 국내 검색 범위는 한 글자도 바뀌지 않는다.
   */
  const searchResults = [...p0Results, ...otherResults, ...(overseasAuto?.searchResults ?? [])];

  /* ─────────── 🔴 MI-GEMINI-INTEGRATION-005 ① — Gemini 후보 합류 ───────────
   * flag 기본 OFF. OFF 면 아래가 **한 줄도 돌지 않는다** → 기존 동작 100% 유지.
   *
   * 🔴 **scope 를 우회하지 않는다**(§3) — `preferredDomains` 에 넣는 도메인은
   *    바로 위 `allSources`(= `isBatchSurveyTarget(s, input.categoryScopes)` 를
   *    통과한 샵들)에서 뽑는다. 즉 테니스 상품은 테니스 scope 샵 도메인을,
   *    아동복 상품은 아동복 scope 샵 도메인을 선호 축으로 받는다.
   *
   * 🔴 **저장하지 않는다**(§5/§19) — 가상 샵 id 를 쓰고, 아래 루프가 그 id 를
   *    보고 `recordDomesticSourceCheckAttempt` 와 `upsertDomesticProductLink` 를
   *    **건너뛴다**. DB 에 Gemini 후보가 들어가지 않는다.
   *
   * 🔴 상한은 **여기서** 준다(§9 — 모듈에 박지 않았다). 근거는 실측이다:
   *    MI-GEMINI-INTEG-002 에서 상품당 Gemini 가 준 raw URL 이 0~21개였고,
   *    상한 3 으로 처리했을 때 SAME 1 · PRESUMED_SAME 3 이 나왔다. 그 값을 쓴다.
   *    🔴 「상품당 Gemini N회 고정」이 아니다 — `targetUsable` 이 차면 조기 종료한다.
   */
  /* ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 MI-GEMINI-COST-MINIMUM-ARCHITECTURE-016 — **Gemini 는 최후의 보조층이다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 확정된 개발 원칙(CPO 2026-10-13):
   * ```
   * 기존 MI / 국내 검색 → 결정적으로 찾을 수 있는 후보 우선
   *   → **그래도 못 찾은 경우만** Gemini → 1회 · Primary 1개 · 후보 최대 3
   * ```
   * 🔴 즉 Gemini 를 **기본 검색엔진으로 쓰지 않는다.**
   *
   * 🟢 **새 threshold 를 만들지 않았다.** 아래 ①은 바로 위 `foundVeryHighInP0`
   *    가 쓰는 **그 조건 그대로** 다(`matchLevel === "very_high"`) — 이 리포가 이미
   *    「충분히 찾았으면 더 안 뒤진다」로 쓰고 있는 선례다.
   * 🟢 ②도 기존 멱등 장치(`hasObservationToday`)를 **읽기만** 한다 — 새 저장 0.
   */
  let geminiSkipReason: "DETERMINISTIC_HIT" | "ALREADY_CHECKED_TODAY" | null = null;
  let geminiMetrics: GeminiPoolMetrics | null = null;
  /** 🔴 flag OFF 면 끝까지 `null` 로 나간다 — 「후보 0」과 「경로가 안 돌았다」를 가른다. */
  const geminiEvidence: GeminiTransientEvidence[] = [];
  /** 🔴 010R §6 — 국내 검색 HTTP 와 **구분해서** 센다. */
  let geminiPriceEnrichCalls = 0;
  /* ──────────── 🔴🔴 WU-024 — 일시 후보 생산자가 «둘» 이 됐다 ────────────
   * 두 생산자는 **다른 입력** 을 받지만 **같은 산출물**(host 별 ComparisonSearchResult)을
   * 내고, 그 뒤 처리는 **한 줄도 다르지 않아야 한다**(점수 → 가격 보강 → 판정 → 저장 차단).
   * 🔴 그래서 아래 소비 루프를 Gemini 분기 «밖» 으로 뺐다 — 안에 두면 URL 경로가
   *    flag 에 묶이거나 사본이 생긴다. 🟢 둘 다 비면 루프가 **한 번도 돌지 않는다**.
   */
  const transientPools: ComparisonSearchResult[] = [];
  let urlCandidateMetrics: UrlCandidatePoolMetrics | null = null;
  let urlCandidatePriceEnrichCalls = 0;
  const urlCandidateEvidence: GeminiTransientEvidence[] = [];
  /**
   * 🔴🔴 WU-130 — 해외 자동검색 후보의 판정 근거. 🔴 위 두 배열과 **섞지 않는다**
   *    (출처 보존 · §7). 🟢 담기는 자리는 아래 **한 곳** 이고 판정 규칙은 **동일** 하다.
   */
  const overseasAutoEvidence: GeminiTransientEvidence[] = [];
  /**
   * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 URL 의 재투입 결과.** 위 셋과
   *    **섞지 않는다**(출처 보존). 🟢 판정 규칙은 **완전히 동일** 하다 — 사람 판단이
   *    verdict 를 만들지 않는다(그 URL 을 다시 열어 보는 것이 전부다).
   */
  const reviewedSameEvidence: GeminiTransientEvidence[] = [];
  let reviewedSameMetrics: UrlCandidatePoolMetrics | null = null;
  /** 🔴 WU-132 — 재투입 경로의 가격 보강 HTTP. 🔴 Gemini/직접입력 칸과 **합산하지 않는다**. */
  let reviewedSamePriceEnrichCalls = 0;

  if (input.candidateUrls && input.candidateUrls.length > 0) {
    /**
     * 🔴 중복 키는 `canonicalizeProductUrl` 로 만든다 — Gemini 경로가 쓰는
     *    `normalizeCandidateUrl`(쿼리 **전체** 제거)을 쓰면 국내 Cafe24 계열에서
     *    `?branduid=A` 와 `?branduid=B` 가 같은 키가 돼 **다른 상품이 접힌다.**
     *    🟢 그 함수는 추적/검색 파라미터만 걷고 식별 파라미터는 **보존** 한다(WU-009C).
     */
    const existingCanonicalUrls = new Set<string>();
    for (const r of searchResults) {
      for (const c of r.candidates) existingCanonicalUrls.add(canonicalizeProductUrl(c.url).toLowerCase());
    }
    const urlPool = await collectUrlCandidatePool({
      urls: input.candidateUrls,
      originUrl: query.sourceUrl,
      maxUrls: MAX_SUPPLIED_CANDIDATE_URLS,
      existingCanonicalUrls,
      /** 🔴 POLICY-GATE-01 — 생산자와 무관하게 **같은 집합** 을 넘긴다(정책 복제 0). */
      notAvailableDomains,
    });
    urlCandidateMetrics = urlPool.metrics;
    /** 🔴 계측값을 로그로 내보낸다 — Production 화면은 로그인 뒤라 CTO 가 응답을
     *  읽을 수 없다(메모 production-payload-is-unreachable). 기존 `[MI-016-gate]`
     *  와 같은 규약이고, **계산하지 않는다**(pool 이 낸 값을 그대로 옮긴다). */
    console.log(
      `[WU-024-urlpool] ${JSON.stringify({
        snapshot: input.snapshotId,
        supplied: urlCandidateMetrics.suppliedUrls,
        accepted: urlCandidateMetrics.acceptedUrls,
        usable: urlCandidateMetrics.usableProductUrls,
        miEligible: urlCandidateMetrics.miEligibleCandidates,
        fetchCalls: urlCandidateMetrics.fetchCalls,
        providerCalls: urlCandidateMetrics.providerCalls,
        overLimit: urlCandidateMetrics.notFetchedOverLimit.length,
        /**
         * 🔵🔵🔵 CASE-01 실행단위 2 — **이 칸이 `reason` «만» 이라 원인이 안 보였다.**
         *
         * 🔴 이 생산자(`__url_candidates__`)가 **CASE-01 의 주경로** 다 — 사용자 브라우저의
         *    AI Search 결과가 `candidateUrls[]` 로 들어오는 바로 그 풀이다. 그런데 탈락을
         *    **이유만** 적어서 「국내 상세 URL 이 빠졌는가, 해외가 빠졌는가」를 **가를 수 없었다.**
         *    ⟹ 「국내 소싱 후보가 없다」의 원인이 ②인지 ③인지 **구조적으로 미측정** 이었다.
         * 🟢 형제 생산자 `[SP07-pool]`(:1888)은 **처음부터 `host:reason`** 을 찍고 있었다 —
         *    같은 모양으로 맞춘다(새 계산 0 · 새 칸 0 · 외부 호출 0 · 동작 변화 0).
         * 🔴 **URL 원문이 아니라 host 다** — 로그는 고객 데이터 저장소가 아니다.
         * 🔴 못 파싱하면 **원문 그대로** 남긴다(조용히 버리지 않는다 · SP07 과 같은 규칙).
         */
        dropped: urlCandidateMetrics.dropped.map((d) => {
          let host = d.url;
          try {
            host = new URL(d.url).hostname;
          } catch {
            /* 🔴 파싱 실패를 지우지 않는다 — 그것도 관측값이다. */
          }
          return `${host}:${d.reason}`;
        }),
      })}`,
    );
    transientPools.push(...urlPool.searchResults);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 후보를 다시 넣는다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 왜 필요한가 — WU-118 이 측정한 그 공백이다: 사람이 SAME 이라 한 URL 을 재투입하면
   * **19/19 가 후보로 살아남는데**(파이프라인은 그 URL 을 버리지 않는다) 운영에는
   * **그것을 다시 넣는 경로가 0** 이었다. 그래서 매번 검색부터 시작하고, 검색 결과에
   * 다시 안 나오면 「왜 또 못 찾나」가 반복됐다.
   *
   * 🟢 **새 생산자 코드가 아니다** — `collectUrlCandidatePool`(WU-024)을 **그대로**
   *    부르고 `shopId` 만 갈아 넣는다(출처 배지를 가르기 위한 유일한 차이).
   * 🟢 **중복은 HTTP 를 쓰지 않는다** — 이미 자동검색/붙여넣기로 찾아진 URL 이면
   *    `ALREADY_CANDIDATE` 로 빠진다(아래 집합이 `transientPools` 까지 본다).
   * 🔴 호출부가 `SAME` 만 넘긴다 — 과거 `DIFFERENT` 는 여기 오지 않는다.
   */
  if (input.reviewedSameUrls && input.reviewedSameUrls.length > 0) {
    const alreadyCanonical = new Set<string>();
    for (const r of [...searchResults, ...transientPools]) {
      for (const c of r.candidates) alreadyCanonical.add(canonicalizeProductUrl(c.url).toLowerCase());
    }
    const reviewedPool = await collectUrlCandidatePool({
      urls: input.reviewedSameUrls,
      originUrl: query.sourceUrl,
      maxUrls: MAX_SUPPLIED_CANDIDATE_URLS,
      existingCanonicalUrls: alreadyCanonical,
      /** 🔴 POLICY-GATE-01 — **같은 집합** 이다(생산자별 정책 복제 0). */
      notAvailableDomains,
      /** 🔴 **여기가 이 블록의 전부다** — 산출물의 출처를 가른다. */
      shopId: REVIEWED_SAME_SHOP_ID,
      shopNamePrefix: REVIEWED_SAME_SHOP_NAME,
    });
    reviewedSameMetrics = reviewedPool.metrics;
    /** 🔴 계측을 로그로 내보낸다 — Production 응답은 CTO 가 읽을 수 없다
     *  (메모 `production-payload-is-unreachable`). 기존 두 로그와 같은 규약이다. */
    console.log(
      `[WU-132-reviewed] ${JSON.stringify({
        snapshot: input.snapshotId,
        supplied: reviewedSameMetrics.suppliedUrls,
        accepted: reviewedSameMetrics.acceptedUrls,
        usable: reviewedSameMetrics.usableProductUrls,
        miEligible: reviewedSameMetrics.miEligibleCandidates,
        fetchCalls: reviewedSameMetrics.fetchCalls,
        providerCalls: reviewedSameMetrics.providerCalls,
        dropped: reviewedSameMetrics.dropped.map((d) => d.reason),
      })}`,
    );
    transientPools.push(...reviewedPool.searchResults);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 CORE-2R-4 STEP 2 — **국내 판매처 «목록» 을 직접 뒤져 상세 URL 을 찾는다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 왜 필요한가(CORE-2R-4 §4 가 확정한 A 단계 결함) — 국내 등록부 검색은 게이트 둘
   * (`comparison-search/index.ts:271·278`)에서 **어댑터가 없으면 즉시 `unsupported`**
   * 다. 🔴 그래서 「등록부에 있는데 후보가 한 건도 안 생기는」 샵이 실재하고,
   * CEO 화면의 「국내가격 미표시」가 **B~F 단계가 아니라 그 자리** 에서 났다.
   *
   * 🟢 어댑터를 만들지 않는다 — **이미 있는 1-hop/2-hop 모듈** 을 일시 생산자로 붙인다.
   * 🔴 대상은 **그 조사에서 후보를 한 건도 내지 못한 샵** 뿐이다(후보가 나온 샵을
   *    다시 뒤지면 같은 일을 두 번 한다).
   * 🔴 상한이 셋이다 — 사이트 수 · 사이트당 fetch · 사이트당 상세 URL. 상한에 걸린
   *    것은 `metrics.skippedOverLimit` 에 **남긴다**(조용히 버리지 않는다).
   * 🔴 산출은 **URL 뿐** 이고, 후보 생성은 기존 `collectUrlCandidatePool` 이 한다
   *    (WU-132 가 `shopId` 만 갈아 끼운 그 패턴 그대로 · 새 fetch/판정 코드 0).
   */
  let domesticListingMetrics: DomesticListingPoolMetrics | null = null;
  let domesticListingUrlMetrics: UrlCandidatePoolMetrics | null = null;
  let domesticListingPriceEnrichCalls = 0;
  const domesticListingEvidence: GeminiTransientEvidence[] = [];
  /** 🔴 호출부가 켜지 않으면 **한 줄도 돌지 않는다**(`candidateUrls` 와 같은 규약). */
  if (input.domesticListingHop) {
    /** 🟢 그 조사에서 **후보를 낸** 국내 호스트 — 이 샵들은 다시 뒤지지 않는다. */
    const producedCandidates = new Set<string>();
    for (const r of [...p0Results, ...otherResults]) {
      if (r.status === "ok" && r.candidates.length > 0) producedCandidates.add(r.domain.trim().toLowerCase());
    }
    const hopSites = allSources
      .filter((s) => !producedCandidates.has(s.domain.trim().toLowerCase()))
      /**
       * 🔴🔴 CORE-2R-7 — **포털/오픈마켓을 뺀 전문몰만 본다**(CPO 승인 ⒝).
       *    🟢 새 분류 규칙 0 — 등록부의 `sourceType` 과 메모
       *       `portal-scraping-blocked-by-terms` 의 **기존 판단** 을 그대로 쓴다.
       *    🔴 이 한 줄이 없으면 상한이 포털 6곳을 먼저 먹고 **정답 샵이 잘린다**
       *       (그것이 CEO Production FAIL 의 실제 원인이었다).
       */
      .filter((s) => isListingHopTarget(s))
      .filter((s) => s.url && /^https?:\/\//i.test(s.url))
      /** 🔴 **결정적 순서** — 같은 입력이면 같은 사이트를 본다(P0 → P1 → P2 → 도메인). */
      .sort((a, b) => a.priority.localeCompare(b.priority) || a.domain.localeCompare(b.domain))
      .map((s) => ({ domain: s.domain, entryUrl: s.url }));
    /**
     * 🔴 브랜드 표기는 **기존 데이터** 로만 만든다 — `dna.brand.value` 와
     *    `lookupBrandAlias`(실측 등록 · 브랜드당 1개). 🔴 번역/음역을 **만들지 않는다**.
     */
    const brandTerms = [input.dna.brand.value, lookupBrandAlias(input.dna.brand.value || undefined)].filter(
      (t): t is string => typeof t === "string" && t.trim().length > 0,
    );
    if (hopSites.length > 0 && brandTerms.length > 0) {
      const listingPool = await collectDomesticListingUrls({
        sites: hopSites,
        code: input.dna.brandModelCode,
        brandTerms,
        maxSites: MAX_LISTING_HOP_SITES,
      }).catch((e: unknown) => {
        /** 🔵 AI-SEARCH-STABILITY-01 — 조용히 삼키면 「국내 후보 0건」의 원인을 가를 수 없다(로그만 · 동작 불변). */
        console.warn(
          `[CORE-2R4-listing-error] ${JSON.stringify({
            snapshot: input.snapshotId,
            error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : String(e).slice(0, 200),
          })}`,
        );
        return null;
      });
      domesticListingMetrics = listingPool?.metrics ?? null;
      if (domesticListingMetrics) {
        /** 🔴 계측을 로그로 내보낸다 — Production 응답은 CTO 가 읽을 수 없다
         *  (메모 `production-payload-is-unreachable`). 기존 세 로그와 같은 규약이다. */
        console.log(
          `[CORE-2R4-listing] ${JSON.stringify({
            snapshot: input.snapshotId,
            supplied: domesticListingMetrics.suppliedSites,
            visited: domesticListingMetrics.visitedSites,
            skipped: domesticListingMetrics.skippedOverLimit,
            httpCalls: domesticListingMetrics.httpCalls,
            detailUrls: domesticListingMetrics.detailUrls,
            providerCalls: domesticListingMetrics.providerCalls,
            outcomes: domesticListingMetrics.outcomes.map((o) => ({
              d: o.domain,
              s: o.source,
              n: o.detailUrls.length,
              note: o.note,
            })),
          })}`,
        );
      }
      if (listingPool && listingPool.urls.length > 0) {
        /** 🔴 중복은 HTTP 를 쓰지 않는다 — 이미 후보인 URL 은 `ALREADY_CANDIDATE` 로 빠진다. */
        const alreadyCanonical = new Set<string>();
        for (const r of [...searchResults, ...transientPools]) {
          for (const c of r.candidates) alreadyCanonical.add(canonicalizeProductUrl(c.url).toLowerCase());
        }
        const listingCandidates = await collectUrlCandidatePool({
          urls: listingPool.urls,
          originUrl: query.sourceUrl,
          maxUrls: MAX_SUPPLIED_CANDIDATE_URLS,
          existingCanonicalUrls: alreadyCanonical,
          /** 🔴 POLICY-GATE-01 — **같은 집합** 이다(생산자별 정책 복제 0). */
          notAvailableDomains,
          /** 🔴 **여기가 이 블록의 전부다** — 산출물의 출처를 가른다. */
          shopId: DOMESTIC_LISTING_SHOP_ID,
          shopNamePrefix: DOMESTIC_LISTING_SHOP_NAME,
        });
        domesticListingUrlMetrics = listingCandidates.metrics;
        transientPools.push(...listingCandidates.searchResults);
      }
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 🟢🟢🟢 SEARCH-PROVIDER-07 — **외부 Search Provider 를 «상품당 1회» 부른다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * CPO 확정(2026-10-27) — Query 는 `"{MODEL_CODE}"` 하나이고 **1 Product = 1 Search** 다.
   * 근거는 SPRINT-05/06 실측 — 상품명이 들어간 영어 질의는 국내가 **구조적으로 0** 이었고
   * **품번 정확 일치만** 상품 4개 전부에서 국내와 해외를 **같이** 냈다.
   *
   * 🟢 **새 생산자 코드가 거의 없다** — 검색은 `collectWebSearchUrls`(URL 만 돌려준다)가,
   *    후보 생성은 **기존 `collectUrlCandidatePool`** 이 한다(CORE-2R-4 와 같은 패턴).
   * 🔴 **2차 Search 를 만들지 않는다** — 결과가 적어도, 국내만/해외만 나와도 **다시 부르지
   *    않는다**(CPO §7 특히 금지). 그래서 이 블록에 재시도·fallback 분기가 **없다**.
   * 🔴 **MI 를 연결하지 않는다** — 산출은 기존 후보 파이프라인에 합류할 뿐이다.
   */
  let webSearchMetrics: WebSearchPoolMetrics | null = null;
  let webSearchUrlMetrics: UrlCandidatePoolMetrics | null = null;
  let webSearchPriceEnrichCalls = 0;
  const webSearchEvidence: GeminiTransientEvidence[] = [];
  /**
   * 🔵🔵🔵 **IDENTITY-EVIDENCE-API-UI-1** — 원상품 ↔ 후보 **정체성 증거 대조**(읽기 전용).
   *
   * 🔴 **집계 입력이 아니다.** `transientEvidenceSink`(= 가격 축 적재 입력)와 **다른 배열** 이고
   *    `computeMarketIntelligence` 에 **넘기지 않는다** ⟹ 가격/판정 오염 경로가 **없다**.
   * 🔴 후보 하나당 한 줄이고 `candidateUrl` 로 **연결이 명확** 하다(CPO 계약 경계 6).
   */
  const identityEvidenceRows: NonNullable<
    DomesticPriceCheckResult["identityEvidence"]
  >["candidates"] = [];
  /**
   * 🔵 DIP-01 — ⑧ 게이트가 버린 후보. 🔴 위 여섯과 **다른 타입** 이고(좁다) MI 입력에
   *    **합치지 않는다**. 출처는 행마다 `source` 로 들고 다닌다(배열을 가르지 않는 이유 —
   *    이 배열은 집계에 쓰이지 않으므로 출처별 분리가 비용 보고를 왜곡하지 않는다).
   */
  const weakCandidateEvidence: WeakCandidateEvidence[] = [];
  /** 🔵 4-G — 정식 링크로 승격하지 않은(또는 근거 확인 대기) 등록부 후보. */
  const sellerConfirmationEvidence: SellerConfirmationEvidence[] = [];
  if (input.webSearch) {
    const pool = await collectWebSearchUrls({
      /**
       * 🔴 질의 재료는 **운영 identity 그대로** 다. 🔴 여기서 문자열을 조립하지 않는다 —
       *    Query owner 는 `buildDiscoverySearchQuery` 하나다.
       */
      /**
       * 🔴🔴 QUERY-ARCH-01 — **재료를 비워 보내지 않는다.**
       *
       * 여기가 `productName`/`color` 를 **null 로 보내고 있었다** ⟹ 조립기를 아무리
       * 고쳐도 쓸 재료가 없어 질의가 **품번 하나** 로 쪼그라들었다(E2E-HISTORY-10 이
       * 「10건 중 8건 `NO_MODEL_CODE`」로 그 결과를 실측했다).
       *
       * 🔵🔵 SPRINT4-GATE-01 — **그 칸 옮기기가 이제 «함수 하나» 다**
       *    (`webSearchIdentityFromDna`). 🔴 여기에 인라인으로 두면 하니스가 그 블록을
       *    **베껴야** 하고, 베낀 하니스는 위 사고를 **다시 못 본다**. 🟢 이제 운영과
       *    하니스가 **같은 함수** 를 부른다(Gate C1 「실제 전달값」).
       * 🔴 **여기서 문자열을 조립하지 않는다** — Query owner 는 여전히
       *    `buildDiscoverySearchQuery` 하나다.
       * 🔴 **지어내지 않는다** — 전부 `input.dna` 가 원본에서 실제로 읽은 값이다.
       * 🔴 `size`/`ageRange`/**시장** 은 **보내지 않는다**(Market neutrality · leaf 주석).
       */
      identity: webSearchIdentityFromDna(input.dna, query.sourceUrl),
    });
    webSearchMetrics = pool.metrics;
    /** 🔴 계측을 로그로 내보낸다 — Production 응답은 CTO 가 읽을 수 없다
     *  (메모 `production-payload-is-unreachable`). 기존 네 로그와 같은 규약이다.
     *  🔴 **토큰은 찍지 않는다** — 아래 칸에 토큰이 들어갈 자리가 없다. */
    console.log(
      `[SP07-websearch] ${JSON.stringify({
        snapshot: input.snapshotId,
        query: webSearchMetrics.query,
        searches: webSearchMetrics.searches,
        /**
         * 🔵 SEARCH-SUPPLY — **페이지별 수를 로그에 싣는다.** 🔴 Production 응답은
         *    CTO 가 읽을 수 없으므로(메모 `production-payload-is-unreachable`) 이 줄이
         *    「page1 → page2 → 중복제거」를 확인하는 **유일한 경로** 다.
         */
        pages: webSearchMetrics.pagesReturned,
        perPage: webSearchMetrics.organicPerPage,
        organic: webSearchMetrics.organicResults,
        skipped: webSearchMetrics.skipped,
        failed: webSearchMetrics.failed,
        /**
         * 🔵 SEARCH-FAILURE-OBSERVABILITY-01 — **실패 계열을 한 줄에서 가른다.**
         * 🔴 message/body/URL/토큰은 **싣지 않는다** — 종류만 남긴다.
         */
        errorName: webSearchMetrics.errorName,
        errorStatus: webSearchMetrics.errorStatus,
        errorCode: webSearchMetrics.errorCode,
        timeout: webSearchMetrics.timeout,
        elapsedMs: webSearchMetrics.elapsedMs ?? null,
        partial: webSearchMetrics.partial ?? null,
        runStatus: webSearchMetrics.runStatus ?? null,
      })}`,
    );
    if (pool.urls.length > 0) {
      /** 🔴 중복은 HTTP 를 쓰지 않는다 — 이미 후보인 URL 은 `ALREADY_CANDIDATE` 로 빠진다. */
      const alreadyCanonical = new Set<string>();
      for (const r of [...searchResults, ...transientPools]) {
        for (const c of r.candidates) alreadyCanonical.add(canonicalizeProductUrl(c.url).toLowerCase());
      }
      const webCandidates = await collectUrlCandidatePool({
        urls: pool.urls,
        originUrl: query.sourceUrl,
        maxUrls: MAX_SUPPLIED_CANDIDATE_URLS,
        existingCanonicalUrls: alreadyCanonical,
        /** 🔴 POLICY-GATE-01 — **같은 집합** 이다(생산자별 정책 복제 0). */
        notAvailableDomains,
        /** 🔴 **여기가 이 블록의 전부다** — 산출물의 출처를 가른다. */
        shopId: WEB_SEARCH_SHOP_ID,
        shopNamePrefix: WEB_SEARCH_SHOP_NAME,
      });
      webSearchUrlMetrics = webCandidates.metrics;
      /**
       * 🔴🔴🔴 E2E-05 — **여기가 운영에서 «침묵하던» 구간이다.**
       *
       * `judgeDomesticCandidate` 가 `NO_CANDIDATES` 를 내면 **로그 없이 `continue`** 하고
       * (아래 `if (judgement.kind === "NO_CANDIDATES") continue;`) 후보 0인 샵도 조용하다.
       * 그래서 「Search 는 10건을 가져왔는데 화면은 0」일 때 **그 사이를 볼 수가 없었고**,
       * 실제로 E2E-03·E2E-04 가 그 공백 위에서 **두 번 잘못된 원인을 짚었다.**
       *
       * 🟢 **새로 계산하는 값이 0 이다** — 윗줄이 이미 만든 `metrics` 를 찍을 뿐이다.
       *    형제 생산자 셋(`WU-132` · `CORE-2R4` · `WU-130`)은 처음부터 찍고 있었다.
       * 🔴 토큰이 들어갈 칸이 없다 · 외부 호출 0 · 동작 변화 0.
       */
      console.log(
        `[SP07-pool] ${JSON.stringify({
          snapshot: input.snapshotId,
          supplied: webCandidates.metrics.suppliedUrls,
          accepted: webCandidates.metrics.acceptedUrls,
          usable: webCandidates.metrics.usableProductUrls,
          miEligible: webCandidates.metrics.miEligibleCandidates,
          fetchCalls: webCandidates.metrics.fetchCalls,
          overLimit: webCandidates.metrics.notFetchedOverLimit.length,
          /** 🔴 「왜 빠졌는가」를 **도메인과 함께** 남긴다 — 수만으로는 원인이 안 보인다. */
          dropped: webCandidates.metrics.dropped.map((d) => {
            let host = d.url;
            try {
              host = new URL(d.url).hostname;
            } catch {
              /* 🔴 못 파싱하면 **원문 그대로** 남긴다 — 조용히 버리지 않는다. */
            }
            return `${host}:${d.reason}`;
          }),
          /** 🟢 실제로 후보가 된 host(= 판정 루프에 들어가는 집합). */
          hosts: webCandidates.searchResults.map(
            (r) => `${r.domain}:${r.status === "ok" ? r.candidates.length : r.status}`,
          ),
        })}`,
      );
      transientPools.push(...webCandidates.searchResults);
    }
  }

  if (isGeminiDiscoveryEnabled()) {
    /* ① 🟢 **결정적 후보가 이미 있으면 부르지 않는다.**
     *    바로 위 `foundVeryHighInP0` 와 **같은 조건** 이다 — 새 threshold 가 아니다.
     *    🔴 국내 경로가 very_high 를 냈다면 Gemini 를 부를 이유가 없다. */
    const deterministicHit = searchResults.some((r) =>
      r.status === "ok" ? r.candidates.some((c) => c.matchLevel === "very_high") : false,
    );
    /* ② 🟢 **같은 상품을 같은 날 다시 부르지 않는다.**
     *    🔴 전체 경로가 아니라 **Gemini 블록만** 막는다 — `skipIfCheckedToday` 를
     *       켜면 국내 재확인 자체가 막히고 그것은 **기존 제품 동작 변경** 이다
     *       (「지금 확인」 route 는 그 플래그를 쓰지 않는다). 여기서는 읽기만 한다.
     *    🔴 그래서 셀러가 「가격 다시 확인」을 여러 번 눌러도 Gemini 비용은 하루 1회다. */
    const checkedToday = deterministicHit ? false : await hasObservationToday(input.snapshotId, "DOMESTIC_SHOP");

    if (deterministicHit) geminiSkipReason = "DETERMINISTIC_HIT";
    else if (checkedToday) geminiSkipReason = "ALREADY_CHECKED_TODAY";

    /* 🔴 MI-018 §5 — **발화를 세려면 찍혀야 한다.** 비용 최적화의 효과를 나중에
     * 세기 위한 최소 로그 한 줄이다(기존 `[H-3-11]` 규약과 같은 형태).
     * 🟢 flag 분기 «안» 이라 OFF 면 한 줄도 찍히지 않는다 — 기존 동작 불변.
     * 🔴 스키마·DB·UI 를 건드리지 않는다. 🔴 `null` 은 「부를 예정」이다. */
    console.log(
      `[MI-016-gate] snapshot=${input.snapshotId} skip=${geminiSkipReason ?? "NONE"} ` +
        `veryHigh=${deterministicHit} checkedToday=${checkedToday}`,
    );
  }

  if (isGeminiDiscoveryEnabled() && geminiSkipReason === null && !input.savedRecheckOnly) {
    const existingUrls = new Set<string>();
    for (const r of searchResults) {
      for (const c of r.candidates) existingUrls.add(normalizeCandidateUrl(c.url));
    }
    const pool = await collectGeminiCandidatePool({
      dna: input.dna,
      scopedDomains: allSources.map((s) => s.domain),
      categoryScopes: input.categoryScopes ?? null,
      maxCandidates: 3,
      targetUsable: 3,
      /**
       * 🔴🔴 WU-023 §2 — **상한을 파라미터가 직접 지키게 한다.**
       *    전에는 `2` 였고, 실제로 1 call 이 된 이유는 `buildPrimaryQuery` 가
       *    **1개짜리 배열** 을 만들어 `.slice(0, max(1, maxQueries))` 에 걸리는
       *    것뿐이었다(gemini-candidate-pool.ts:248-255). 즉 **배열 길이가** 상한을
       *    지키고 파라미터는 지키지 않았다 — Primary 가 2개를 내면 조용히 2 call 이 된다.
       * 🟢 `1` 로 못박아 **어느 쪽이 바뀌어도 상품당 1 call** 이 되게 한다.
       */
      maxQueries: 1,
      existingNormalizedUrls: existingUrls,
      /** 🔴 POLICY-GATE-01 — Gemini 경로도 **같은 집합** 을 쓴다(flag OFF 라 오늘 효과 0). */
      notAvailableDomains,
    });
    geminiMetrics = pool.metrics;
    /**
     * 🔴🔴 WU-023 §1/§11 — **계측값을 로그로 내보낸다.**
     *
     * 왜 필요한가: `geminiMetrics` 는 POST `/check` 응답으로 **브라우저까지만** 간다
     * (:1329). Production 화면은 로그인 뒤이고 CTO 는 브라우저를 몰 수 없어서,
     * 그대로 두면 §11 의 「추정하지 않고 **실제 계측값만** 보고한다」를 **충족할 수 없다.**
     * 🟢 기존 `[MI-016-gate]` 와 같은 규약의 한 줄이고 flag 분기 «안» 이라 OFF 면 안 찍힌다.
     * 🔴 계산을 하지 않는다 — pool 이 낸 값을 **그대로** 옮긴다(비용 추정 금지).
     * 🔴 `groundingQueryTexts` 는 길어서 **개수만** 여기 찍고 본문은 응답에 남긴다.
     */
    console.log(
      `[MI-023-metrics] ${JSON.stringify({
        snapshot: input.snapshotId,
        model: geminiMetrics.model,
        geminiCalls: geminiMetrics.geminiCalls,
        queriesUsed: geminiMetrics.queriesUsed,
        groundingQueries: geminiMetrics.groundingQueries,
        groundingQueryTextCount: geminiMetrics.groundingQueryTexts.length,
        inputTokens: geminiMetrics.inputTokens,
        outputTokens: geminiMetrics.outputTokens,
        thoughtsTokens: geminiMetrics.thoughtsTokens,
        totalTokens: geminiMetrics.totalTokens,
        primaryQueryLevel: geminiMetrics.primaryQueryLevel,
        primaryQueryTokenCount: geminiMetrics.primaryQueryTokenCount,
        discoveredUrls: geminiMetrics.discoveredUrls,
        usableProductUrls: geminiMetrics.usableProductUrls,
        miEligibleCandidates: geminiMetrics.miEligibleCandidates,
        resolveCalls: geminiMetrics.resolveCalls,
        fetchCalls: geminiMetrics.fetchCalls,
        outcomes: geminiMetrics.outcomes,
        earlyStopped: geminiMetrics.earlyStopped,
        failureDetails: geminiMetrics.failureDetails,
      })}`,
    );
    /* 🔴🔴 **점수를 매겨서** 넣는다. 처음엔 `factsFromProductUrl` 산출을 그대로
     *    넣었는데 그것이 틀렸다 — 국내 경로는 `searchDomesticShops` «안에서»
     *    `withConfidence` 를 부른다(comparison-search/index.ts:197). 그래서 국내
     *    후보에는 `matchLevel`·`crossSellerVerdict`·`confidence` 가 이미 있다.
     *    🔴 점수 없는 후보를 그대로 넘기면 바로 아래 게이트가 틀린 값을 읽는다:
     *       `isEvidenceEvaluationWorthwhile` 가 `candidates[0].matchLevel !== "low"`
     *       를 보는데 `undefined !== "low"` 는 **참** 이라 게이트가 공짜로 열리고,
     *       `selectDomesticCandidate` 는 순서/등급을 근거로 고른다.
     *    🟢 같은 함수를 같은 query 로 부르므로 **국내 후보와 동일한 자** 를 쓴다. */
    transientPools.push(...pool.searchResults);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 🔴 일시 후보 **공통** 소비 — 생산자가 둘이어도 이 구간은 하나다(WU-024)
   * ══════════════════════════════════════════════════════════════════════════
   * 🟢 `transientPools` 가 비면 **한 번도 돌지 않는다** → flag OFF + URL 미공급이면
   *    기존 동작과 완전히 같다. */
  for (const r of transientPools) {
    /* 🔴 010R §8 — 자기참조를 **가격 보강 «전»** 에 뺀다. 그러지 않으면 자기
     * 자신의 상세 페이지에 HTTP 가격 요청을 낭비한다. 🟢 008A 로 닫힌
     * `/collections/` 접두사 케이스가 여기서 걸린다. */
    const notSelf = r.candidates.filter((c) => !isSelfReferenceCandidate(query.sourceUrl, c.url));
    const scored = withConfidence(query, notSelf);
    /* 🟢 010R — **기존 owner 로** 가격을 확인한다(price-source-adapter.ts:243).
     * 새 수집기를 만들지 않았다. 상한도 그 함수가 가진 것을 쓴다
     * (matchLevel very_high/high · 샵당 MAX_DETAIL_CONFIRMATIONS_PER_SHOP).
     * 🔴 실패/없음은 `priceStatus: "PRICE_UNAVAILABLE"` 로 돌아온다(fail-soft). */
    let priced = scored;
    const isUrlPool = r.shopId === TRANSIENT_URL_SHOP_ID;
    /** 🔴 WU-132 — 재투입 경로의 HTTP 를 **Gemini 칸에 더하지 않는다**(출처가 섞인다). */
    const isReviewedPool = r.shopId === REVIEWED_SAME_SHOP_ID;
    /** 🔴 CORE-2R-4 — 국내 목록 탐색 경로도 **자기 칸** 으로 센다. */
    const isListingPool = r.shopId === DOMESTIC_LISTING_SHOP_ID;
    /** 🔴 SEARCH-PROVIDER-07 — 웹 검색 경로도 **자기 칸** 으로 센다(유일한 유료 경로). */
    const isWebSearchPool = r.shopId === WEB_SEARCH_SHOP_ID;
    try {
      priced = await enrichCandidatePrices(scored, r.domain, query);
      /** 🔴 **다섯 경로의 HTTP 를 합산하지 않는다** — 비용 보고가 출처를 잃는다. */
      if (isUrlPool) urlCandidatePriceEnrichCalls += 1;
      else if (isReviewedPool) reviewedSamePriceEnrichCalls += 1;
      else if (isListingPool) domesticListingPriceEnrichCalls += 1;
      else if (isWebSearchPool) webSearchPriceEnrichCalls += 1;
      else geminiPriceEnrichCalls += 1;
    } catch {
      /* 🔴 가격 보강 실패가 가격확인 전체를 깨뜨리지 않는다 — 점수만 있는
       * 후보로 계속 간다(그러면 priceKrw 가 null 이라 집계에서 빠진다). */
    }
    searchResults.push({ ...r, candidates: priced });
  }
  // H-3-6에서 루프 안에서 매 반복 재계산하던 것을 H-3-9에서 loop 밖으로 뺐다 — result에
  // 의존하지 않는 순수 파생값이라 동작은 동일하다(성능/가독성 정리).
  //
  // MATCHING-2.0-INTEGRATION-1 — 라이브 라우트는 설명문에 코드가 없을 때 원본 URL의
  // 앞머리 조각까지 본다(P-10-F). 저장 경로만 설명문 하나만 보고 있었고, 그래서
  // Bobo 공식몰이 원본인 상품(/products/b226ac114-…)에서도 foreignModelCode가
  // null이 되어 품번 비교가 시작조차 못 했다 — 방향이 바뀌면 결과가 달라지던
  // 자리다. 새 추출기를 만들지 않는다: dna.brandModelCode가 이미 그 규칙으로
  // 채워진 값이다(resolveBrandModelCode).
  const foreignModelCode = extractForeignModelCode(input.description) ?? input.dna.brandModelCode;

  /* 🔴 MI-GEMINI-005 ⑤ — **가상 샵은 등록부에 없다.**
   * `recordDomesticSourceCheckAttempt` 는 `domestic_price_sources.id` 를 키로
   * 쓰고, `upsertDomesticProductLink` 의 `source_id` 는 그 표를 가리키는 FK 다
   * (선행 WU 실측). 즉 가상 id 를 그대로 넘기면 **쓰기가 터지거나 쓰레기 행이
   * 남는다.** 그래서 둘 다 **건너뛴다** — 「일시 Candidate Pool」의 핵심 조건이다.
   * 🟢 판정(`withConfidence` / `judgeDomesticCandidate`)은 그대로 돈다.
   */
  const recordCheckAttempt = (shopId: string, outcome: Parameters<typeof recordDomesticSourceCheckAttempt>[1]): void => {
    /** 🔴🔴 WU-024 — 일시 샵이 **둘** 이 됐으므로 가드를 술어 하나로 모았다
     *  (`isTransientShopId`, 등록부에 없는 id 전부). 🔴 두 가드(여기 + 아래 upsert
     *  앞)가 **같은 술어** 를 봐야 한다 — 갈라지면 FK 없는 id 가 저장으로 흘러간다. */
    if (isTransientShopId(shopId)) return;
    void recordDomesticSourceCheckAttempt(shopId, outcome);
  };

  for (const result of searchResults) {
    if (result.status === "error") {
      sourceErrors.push(`${result.shopName}: ${result.error ?? "검색 실패"}`);
      /** 🔵 ACCESS-STATE — 차단(`errorKind: BLOCKED`)은 «접근 제한» 으로 따로 센다(일시 샵 제외). */
      if (result.errorKind === "BLOCKED" && !isTransientShopId(result.shopId)) accessBlockedShops.push(result.shopName);
      // N-4.18-M STEP M-8 — fetch/parser 예외를 같은 catch로 묶어 던지므로 더
      // 세분화된 코드(FETCH_FAILED 등)를 추측하지 않고 실제 예외 메시지만 남긴다.
      recordCheckAttempt(result.shopId, { code: "SEARCH_ERROR", message: result.error ?? "검색 실패" });
      continue;
    }
    if (result.status === "unsupported") continue; // 파서 자체가 없음 — 실제 요청을 보내지 않았으므로 "확인"으로 기록하지 않는다
    // GOLF-01.5 축 C(CEO 지시, 2026-09-16) — 자격증명이 없어 요청을 보내지 않은
    // 소스도 같은 이유로 "확인"이 아니다. 🔴 NO_RESULT 로 기록하면
    // last_error_code 가 "찾지 못함"이 되어, 키만 넣으면 풀릴 일이 "그 사이트에
    // 그 상품이 없다"로 DB 에 굳는다.
    if (result.status === "not_configured") continue;
    if (result.candidates.length === 0) {
      recordCheckAttempt(result.shopId, "NO_RESULT");
      continue;
    }

    recordCheckAttempt(result.shopId, "OK");

    /**
     * P0-A.30.2 ㉠(CEO 결정, 2026-09-20) — **E1 관측. 링크를 만들지 않는다.**
     *
     * 🔴 아래 가드보다 «먼저» 선다. 그게 이 배선의 목적이다 — 가드는 「가격에
     *    쓸 만한 후보인가」를 묻고, 여기는 「눈으로 볼 가치가 있는가」를 묻는다.
     *    E1 후보(교차판매처 SIMILAR 이상)는 대부분 가드에서 떨어지기 때문에,
     *    가드 뒤에 두면 Vision 은 영영 애매한 구간을 못 본다(P0-A.30 실측:
     *    가드를 통과한 3쌍이 «전부 포레포레» 였다).
     *
     * 🔴 이 블록은 가격 경로에 «아무것도» 하지 않는다. 링크를 만들지 않고,
     *    matchType 도 priceTier 도 건드리지 않으며, 예외가 나도 삼켜서
     *    가격 조사를 멈추지 않는다. 기본값은 «꺼짐» 이다.
     */
    if (visionGateMode === "E1_TEST" && snapshotThumbnailUrl) {
      const e1 = pickE1Candidate(result.candidates);
      if (e1?.imageUrl) {
        await observeE1Candidate({
          snapshotId: input.snapshotId,
          sourceId: result.shopId,
          shopDomain: result.domain,
          candidate: e1,
          originImageUrl: snapshotThumbnailUrl,
          callCount: visionCallCount,
        });
      }
    }

    /**
     * MI-REAL-05(CEO 지시, 2026-09-20) — **원본과 «같은 listing» 인 후보를 뺀다.**
     *
     * 실측(MI-REAL-04 #5): 원본이 `foretforet.com/shop/shopdetail.html?branduid=10278273`
     * 이고 후보도 «같은 branduid» 였다. 본문 해시까지 같았고(차이는 검색 추적
     * 파라미터뿐), 그래서 「국내 경쟁가격 ₩70,000」이 자기 자신의 가격이 됐다.
     *
     * 🔴 여기가 자리인 이유: 점수(scoreCandidateMatch)도 선택 규칙
     *    (selectDomesticCandidate)도 건드리지 않고, **선택에 들어가는 목록에서만**
     *    뺀다. 남은 후보의 순서·confidence·판정은 전과 완전히 같다.
     *
     * 🔴 `recordDomesticSourceCheckAttempt(OK)` «뒤» 에 둔다. 그 사이트는 실제로
     *    응답했다 — 자기참조를 거절한 것을 「그 사이트에 그 상품이 없다」(NO_RESULT)로
     *    DB 에 굳히면 안 된다(위 GOLF-01.5 주석과 같은 이유).
     */
    /**
     * 🔴 MI-P0-02c ② — 판정 «전체» 를 `judgeDomesticCandidate` 하나로 부른다.
     *    그 함수는 바로 위에 있고, 여기 있던 구간을 그대로 옮긴 것이다 —
     *    사본이 아니라 유일한 자리다. 로직은 한 줄도 바뀌지 않았다.
     *
     * 🔴 게이트 로그(MI-REAL-12 Track B)는 «여기» 남는다 — 로그 문장과 칸 이름을
     *    바꾸지 않기 위해 판정 함수가 `observed` 로 필요한 값만 돌려준다.
     */
    const judgement = await judgeDomesticCandidate({
      domain: result.domain,
      candidates: result.candidates,
      sourceUrl: query.sourceUrl,
      foreignModelCode,
      foreignColor: input.dna.color,
      fetchModelCode: (url) => {
        domesticModelCodeFetchCount += 1;
        return fetchDomesticModelCode(result.domain, url);
      },
      verifiedSameUrlKeys: input.verifiedSameUrlKeys,
    });
    if (judgement.selfReferenceExcluded > 0) {
      console.log(
        `[MI-REAL-05] self-reference excluded (${result.domain}): ${judgement.selfReferenceExcluded}건 · origin=${query.sourceUrl}`,
      );
    }
    if (judgement.kind === "NO_CANDIDATES") continue;
    /**
     * 🔵 DIP-01 — 선언을 **DROPPED 분기 위로 옮겼다**(순수 이동 · 로직 0 변경).
     *    버려지는 후보도 출처 배지가 필요하고, 출처를 가르는 owner 는 **하나** 여야
     *    한다 — 여기서 복제하면 생산자가 늘 때 두 곳이 어긋난다.
     */
    const evidenceSource: GeminiTransientEvidence["source"] =
      result.shopId === TRANSIENT_URL_SHOP_ID
        ? "SELLER_URL"
        : result.shopId === OVERSEAS_AUTO_SHOP_ID
          ? "OVERSEAS_AUTO"
          : /** 🔴 WU-132 — 네 번째 출처. 「그 외는 Gemini」로 두지 않는다. */
            result.shopId === REVIEWED_SAME_SHOP_ID
            ? "REVIEWED_SAME"
            : /** 🔴 CORE-2R-4 — 다섯 번째 출처(국내 목록 탐색). */
              result.shopId === DOMESTIC_LISTING_SHOP_ID
              ? "DOMESTIC_LISTING"
              : /** 🔴 SEARCH-PROVIDER-07 — 여섯 번째 출처(웹 검색 · 유일한 유료 경로). */
                result.shopId === WEB_SEARCH_SHOP_ID
                ? "WEB_SEARCH"
                : "GEMINI_DISCOVERY";
    if (judgement.kind === "DROPPED") {
      const o = judgement.observed;
      console.log(
        `[MI-REAL-12] ${JSON.stringify({
          gate: judgement.gate,
          sourceDomain: result.domain,
          candidateUrl: o.candidate.url,
          candidateSku: o.candidate.sku ?? null,
          candidateMatchLevel: o.candidate.matchLevel ?? null,
          crossSellerVerdict: o.candidate.crossSellerVerdict ?? null,
          worthwhile: judgement.gate === "NOT_MATCHED",
          ...(judgement.gate === "NOT_MATCHED"
            ? { orderedRank: o.orderedRank, modelCodeEvidence: o.modelCodeEvidence, matchType: o.initialMatchType }
            : { foreignModelCode, candidateCount: judgement.candidateCount }),
          dropGate: judgement.gate,
        })}`,
      );
      /**
       * 🔵🔵🔵 DIP-01 — **여기서 후보가 «사라지고» 있었다.** 위 `console.log` 는
       *    Vercel 런타임 로그로만 남고 셀러에게는 아무것도 가지 않았다.
       *
       * 🔴 되살리는 것은 **표시뿐** 이다 — 판정 **0** · 가격 집계 **0** · 추가 HTTP **0**
       *    (`fetchDomesticModelCode` 를 여전히 부르지 않는다 = 비용 게이트의 원래 목적 유지).
       * 🔴 값은 **전부 이미 계산돼 있던 것** 이다 — 지어낸 칸이 하나도 없다.
       * 🔴 `priceTier` 를 **만들지 않았다**(타입에 칸이 없다) ⟹ MI 집계에 들어갈 경로가
       *    **구조적으로** 없다.
       * 🔴 `market` 은 **운영 owner** 를 그대로 부른다 — 여기서 추측하지 않는다.
       */
      weakCandidateEvidence.push({
        dropGate: judgement.gate,
        source: evidenceSource,
        fromRegistry: !isTransientShopId(result.shopId),
        domain: result.domain,
        title: o.candidate.title,
        imageUrl: o.candidate.imageUrl ?? null,
        soldOut: o.candidate.soldOut ?? null,
        discoveredUrl: o.candidate.url,
        crossSellerVerdict: o.candidate.crossSellerVerdict ?? null,
        confidence: o.candidate.confidence ?? null,
        matchReasons: o.candidate.matchReasons ?? [],
        /** 🔴 WU-031 — `String(obj)` 는 `"[object Object]"` 다. **값** 을 꺼낸다. */
        crossSellerBlockers: (o.candidate.crossSellerBlockers ?? []).map((b) =>
          typeof b === "string" ? b : b.blocker,
        ),
        crossSellerConflicts: (o.candidate.crossSellerConflicts ?? []).map((c) =>
          typeof c === "string" ? c : c.conflict,
        ),
        priceAmount: o.candidate.price?.amount ?? null,
        priceCurrency: o.candidate.price?.currency ?? null,
        priceStatus: o.candidate.priceStatus ?? null,
        ...classifyCandidateMarket({
          domain: result.domain,
          currency: o.candidate.price?.currency ?? null,
          isRegisteredDomesticShop: registeredDomains.has(result.domain.trim().toLowerCase()),
          marketEvidence: o.candidate.marketEvidence ?? null,
        }),
      });
      continue;
    }
    const {
      best,
      domesticModelCode,
      matchType,
      verified: finalVerified,
      matchReasons: finalMatchReasons,
      matchTruth: finalMatchTruth,
    } = judgement;

    /**
     * ════════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 V8 PART 6 — **집계 자격 근거를 «한 번» 계산해 두 경로가 같이 쓴다**
     * ════════════════════════════════════════════════════════════════════════════
     *
     * 🔴🔴 CPO 요구: 「**transient 와 영속 링크의 자격 판단이 동일해야 한다**」.
     *    전에는 transient 쪽에서만 계산했고(아래 `domesticAggregationBasis`), 영속
     *    링크는 저장하지 않아 `market-intelligence` 가 **읽는 쪽에서 다시 계산** 했다.
     *    그런데 그 재계산은 `axes` 를 받을 수 없어(영속 칸이 없다) **같은 입력이 아니었다**
     *    — 「브랜드+품번+상품명」 보류 후보가 두 경로에서 다른 자격을 받는 자리다.
     * 🟢 그래서 **같은 산출을 둘 다 쓴다** — 아래 transient 와 upsert 가 이 값을 참조한다.
     * 🔴 식을 두 번 적지 않는다(§4-D 중복 상태 금지).
     */
    const ceoConfirmedSameForShop =
      (input.verifiedSameUrlKeys != null && input.verifiedSameUrlKeys.includes(reviewKey(best.url))) ||
      (input.ceoSameUrlKeys != null && input.ceoSameUrlKeys.includes(reviewKey(best.url)));
    const ceoConfirmedDifferentForShop =
      input.ceoDifferentUrlKeys != null && input.ceoDifferentUrlKeys.includes(reviewKey(best.url));
    /**
     * 🔵 S2-1 산출 그대로다 — 🔴 복제 계산 0 · `matchReasons` 문자열 **읽지 않는다**.
     * 🟢 `best.crossSellerAxes` 는 D-SAME-02 가 배선한 **근거축 그대로** 다 —
     *    영속 경로가 그 축을 볼 수 있는 **유일한 자리** 가 여기다(저장 후에는 칸이 남는다).
     */
    /**
     * 🔵🔵 IDENTITY-MI-CONSISTENCY-01 ③(CPO 승인 2026-12-24) — **가격 자격의 사람 SAME 은 스냅샷 한정** 이다.
     *    상품코드 단위 재사용(`ceoSameUrlKeys`)은 분류·노출 축이고 가격 자격 입력이 아니다(CORE-2AA).
     *    🔴 그래서 집계 근거에는 `verifiedSameUrlKeys` 만 넘긴다 — 아래 확인 행·노출 칸은 그대로 둘 다 본다.
     */
    const priceEligibleSameForShop =
      input.verifiedSameUrlKeys != null && input.verifiedSameUrlKeys.includes(reviewKey(best.url));
    const aggregationProvenance = resolveDomesticAggregationProvenance({
      matchTruth: finalMatchTruth,
      verified: finalVerified,
      ceoConfirmedSame: priceEligibleSameForShop,
      ceoConfirmedDifferent: ceoConfirmedDifferentForShop,
      axes: best.crossSellerAxes,
      /** 🔴 MI-STOCK-CODE-01 — 브랜드 미확인/불일치면 품번이 맞아도 집계 자격 없음(후보는 유지). */
      judgementBlockers: best.crossSellerBlockers,
      /** 🔵 CORE SPRINT 3 STEP 4-F — 브랜드+상품명 SAME ⟹ 셀러 확인 전 NAME_ONLY. */
      identityBasis: best.crossSellerIdentityBasis ?? null,
      /** 🔵 세션 4 — 판정이 돌았으면 NAME_ONLY 는 정확한 상품명 근거(BRAND_NAME)일 때만. */
      crossSellerVerdict: best.crossSellerVerdict ?? null,
    });

    /* 🔴🔴 MI-GEMINI-005 ⑤ — **여기서 멈춘다.** Gemini 후보는 판정까지만 쓰고
     * `domestic_product_links` 에 **남기지 않는다**(§5 「영구 DB 저장 금지」·
     * §19 「외부 URL 장기 보관 금지」). 🔴 그래서 flag ON 이어도 Gemini 후보는
     * `linksCreatedOrUpdated` 를 **올리지 않는다** — 보고에서 그 수를 Gemini
     * 성과로 읽지 않기 위해 이 자리를 명시한다.
     *
     * 🔴🔴 **Vision «앞» 이다.** 처음엔 upsert 바로 앞에 뒀는데 그 사이에 Vision
     *    블록이 있었다 — `findCachedVisionEvidence(snapshotId, result.shopId, ...)`
     *    가 **가상 shopId 로 DB 를 뒤지고**, 캐시가 없으면 `runVisionEvidence` 가
     *    **실제 외부 모델을 호출** 한다. 저장도 안 할 후보에 그 비용을 쓰고
     *    (host 가 달라도 shopId 가 같으니) 캐시 키까지 오염시킨다.
     * 🟢 판정은 이 줄 «위» 에서 이미 끝났다 — Vision 은 upsert 입력일 뿐이고
     *    matchType·verified·matchTruth·priceTier 에 들어가지 않는다(아래 주석). */
    if (isTransientShopId(result.shopId)) {
      /* 🟢 **버리기 전에 근거만 들고 나온다.** 저장은 여전히 하지 않는다 —
       * 아래 continue 가 upsert 와 관측 기록을 전부 건너뛴다.
       *
       * 🔴🔴 WU-024 — 가드는 **술어** 가 되고(일시 샵 둘 다 막는다), 담는 **배열은
       *    출처별로 가른다.** 「웹 검색이 찾았다」와 「사람이 URL 을 줬다」를 한 배열에
       *    담으면 화면·보고서가 그 구분을 잃는다(§7). 🔴 판정은 둘이 **완전히 같은
       *    함수** 를 통과했다 — 출처별 판정 규칙은 **0** 이다. */
      /**
       * 🔴🔴 WU-130 — 출처가 **셋** 이 됐다. 🔴 「그 외는 Gemini」로 두지 않고
       *    **세 id 를 각각 적는다** — 생산자가 늘 때 조용히 엉뚱한 배열에 담기면
       *    보고가 거짓이 된다(기본값 쪽으로 흘러들어도 타입이 잡아 주지 않는다).
       */
      /** 🟢 담을 배열을 **이름 있는 변수** 로 고른다 — 가드 소스 검사가 push 자리를
       *  안정적으로 지목할 수 있어야 한다(테스트가 그 앵커를 쓴다). */
      const transientEvidenceSink =
        evidenceSource === "SELLER_URL"
          ? urlCandidateEvidence
          : evidenceSource === "OVERSEAS_AUTO"
            ? overseasAutoEvidence
            : evidenceSource === "REVIEWED_SAME"
              ? reviewedSameEvidence
              : evidenceSource === "DOMESTIC_LISTING"
                ? domesticListingEvidence
                : evidenceSource === "WEB_SEARCH"
                  ? webSearchEvidence
                  : geminiEvidence;
      /**
       * 🔵 IDENTITY-EVIDENCE-API-UI-1 — 판정이 고른 **그 후보** 와 원상품을 대조한다.
       * 🔴 새 계산/네트워크 0 — 두 facts 의 `evidence` 칸을 **읽을** 뿐이다.
       */
      if (best.facts) {
        /**
         * 🔵🔵 UIED-02 — **네 영역을 한 후보 줄에 세운다**(CPO 승인 §H ①).
         * 🔴 새 수집 0 · 새 HTTP 0 · 새 추출기 0 — `query.facts`/`best.facts` 를 **읽을** 뿐이다.
         *    (바로 아래 sink 의 `brand`/`modelCode` 와 **같은 객체** 다 · FINAL-03 선례)
         */
        const candidateDescription = best.facts.description;
        identityEvidenceRows.push({
          candidateUrl: best.url,
          domain: result.domain,
          structured: {
            origin: {
              brand: query.facts?.brand ?? null,
              modelCode: query.facts?.brandModelCode ?? null,
              title: query.facts?.title ?? null,
            },
            candidate: {
              brand: best.facts.brand ?? null,
              modelCode: best.facts.brandModelCode ?? null,
              title: best.facts.title ?? null,
            },
          },
          description: {
            /** 🔴 원문 그대로 · `null` 과 `""` 를 구분해 보존한다. */
            raw: candidateDescription ?? null,
            length: candidateDescription?.length ?? 0,
            state:
              candidateDescription == null
                ? "NOT_MEASURED"
                : candidateDescription.length === 0
                  ? "MISSING"
                  : "PRESENT",
          },
          ...summarizeIdentityEvidence(query.facts, best.facts),
        });
      }
      /**
       * 🔵 S2-1 — 사람 확정 두 값을 **한 번만** 계산한다.
       *
       * 🔴 아래 두 칸(`ceoConfirmedSame`·`ceoConfirmedDifferent`)과 집계 자격이
       *    **같은 값** 을 봐야 한다. 식을 두 번 적으면 한쪽만 바뀌는 날이 온다.
       */
      /** 🔵 V8 PART 6 — 식을 **밖에서 한 번** 계산한다(영속 경로가 같은 값을 쓴다). */
      const bestCeoConfirmedSame = ceoConfirmedSameForShop;
      const bestCeoConfirmedDifferent = ceoConfirmedDifferentForShop;
      transientEvidenceSink.push({
        source: evidenceSource,
        identifierEvidence: best.identifierEvidence ?? null,
        domain: result.domain,
        /**
         * 🔴🔴 WU-028 — **상품명을 같이 들고 나온다.** 화면이 판매처(domain)만 보여
         *    줘서 셀러가 「그 판매처의 «무엇» 이 117,000원인가」를 링크를 열어야만
         *    알 수 있었다(CPO Production 화면 검토 ②).
         * 🟢 판정이 고른 **바로 그 후보** 의 제목이다 — 새로 만들거나 가공하지 않는다.
         */
        title: best.title,
        /**
         * 🔵🔵 MI-IDENTITY-REVIEW-FINAL-03 ② — **후보 원값 두 칸.**
         * 🟢 바로 위 `identityEvidenceRows` 가 쓰는 **같은 객체**(`best.facts`)다 —
         *    새 수집 0 · 새 HTTP 0 · 새 추출기 0.
         * 🔴 `?? null` — 없으면 **「확인 불가」** 다(지어내지 않는다 · CPO 명시).
         */
        brand: best.facts?.brand ?? null,
        ...(best.brandEvidenceSource ? { brandEvidenceSource: best.brandEvidenceSource } : {}),
        modelCode: best.facts?.brandModelCode ?? null,
        /** 🔴 원문 그대로 · 없으면 `null`(「없다」로 바꾸지 않는다). */
        description: best.facts?.description ?? null,
        /**
         * 🔴 WU-132 ④ — **후보가 들고 온 그 이미지** 다. 새로 받지 않는다(HTTP 0) ·
         *    다른 상품 사진으로 대체하지 않는다 · 없으면 `null`.
         */
        imageUrl: best.imageUrl ?? null,
        /** 🔴 WU-132 ② — 실측값 그대로. `null` 을 「판매중」으로 바꾸지 않는다. */
        soldOut: best.soldOut ?? null,
        /** 🔵 SPRINT 5 — 사이즈 선택지(없으면 null · 판정/집계 입력 아님). */
        sizes: listedSizeOptions(best.facts?.evidence),
        /** 🔵 SPRINT 14 — 재고 근거(있을 때만 · 판정/국내 집계 입력 아님). */
        availabilityEvidence: best.availabilityEvidence ?? null,
        discoveredUrl: best.url,
        matchTruth: finalMatchTruth,
        verified: finalVerified,
        /**
         * 🔵 MI-KR-PRICE-TIER-01 — **아래 `priceTierWithVerifiedSame` 과 «같은 술어»** 다.
         *    🔴 그래서 「가격 자격은 올랐는데 화면 분류는 안 올랐다」가 **구조적으로**
         *       생기지 않는다(두 곳이 같은 집합·같은 키 함수를 본다).
         */
        ceoConfirmedSame: bestCeoConfirmedSame,
        /**
         * 🔴🔴 **CEO 가 「다른 상품」이라 한 후보** — CPO §4: 「같은 타상품을 다시 SAME
         *    또는 PRESUMED_SAME 으로 노출하지 않는다」. 🔴 충돌 키는 이 집합에 **없다**
         *    (리더가 빼 둔다) ⟹ 뒤집힌 판단이 후보를 영구히 지우지 않는다.
         */
        ceoConfirmedDifferent: bestCeoConfirmedDifferent,
        /**
         * 🔴 복제 계산하지 않는다 — 운영 owner 를 그대로 부른다.
         * 🔴🔴 CORE-2AA — 그 산출 «위에» 가격 자격만 덮는다(`matchTruth`/`verified` 불변).
         *    자격 집합이 비면 **`priceTierFromLink` 값 그대로** 다 ⟹ 기존 동작 불변.
         */
        priceTier: priceTierWithVerifiedSame({
          url: best.url,
          /** 🔵 CORE SPRINT 3 후속 — 증거 등급은 verdict 를 함께 읽는다(축 합계 SAME·PRESUMED 의 matchTruth 는 SIMILAR). */
          autoTier: priceTierFromLink({
            matchTruth: finalMatchTruth,
            verified: finalVerified,
            crossSellerVerdict: best.crossSellerVerdict ?? null,
          }),
          verifiedSameUrlKeys: input.verifiedSameUrlKeys,
        }),
        /**
         * 🔵🔵 S2-1 — **집계 자격 근거**. 🔴 복제 계산 0 — 판정기가 낸 값만 넘긴다
         *    (`matchReasons` 문자열을 읽지 않는다 · CPO v5 금지).
         * 🟢 `best.crossSellerAxes` 는 D-SAME-02 가 배선한 **근거축 그대로** 다.
         */
        /** 🔵 V8 PART 6 — **영속 경로와 같은 산출** 이다(위에서 한 번 계산했다). */
        domesticAggregationBasis: aggregationProvenance.basis,
        matchType,
        crossSellerVerdict: best.crossSellerVerdict ?? null,
        confidence: best.confidence ?? null,
        matchReasons: finalMatchReasons,
        /**
         * 🔴🔴 WU-031 — **`String(obj)` 는 `"[object Object]"` 다.** WU-024 가 이 두 줄을
         *    그렇게 썼고, 그 문자열이 셀러 화면의 **「보류 근거」로 그대로 출력되고
         *    있었다**(GeminiTransientCandidates 가 이 배열을 읽는다).
         *
         * 🟢 실제 모양은 `{ blocker }` / `{ conflict }` 객체다(types.ts:95) — 그 **값**
         *    을 꺼낸다. 🔴 판정에는 영향이 없다(이 칸은 표시 전용이고, 보류 자체는
         *    `compareCrossSellerProducts` 가 이미 verdict 에 반영했다).
         * 🔴 하위호환 — 문자열이 들어오던 경로가 있어도 그대로 통과시킨다.
         */
        crossSellerBlockers: (best.crossSellerBlockers ?? []).map((b) =>
          typeof b === "string" ? b : b.blocker,
        ),
        crossSellerConflicts: (best.crossSellerConflicts ?? []).map((c) =>
          typeof c === "string" ? c : c.conflict,
        ),
        priceAmount: best.price?.amount ?? null,
        priceCurrency: best.price?.currency ?? null,
        /** 🔴 KRW 만 국내 가격 증거가 된다 — 환산하지 않는다(위 타입 주석). */
        priceKrw:
          best.priceStatus === "VERIFIED_CURRENT" && best.price?.currency === "KRW"
            ? best.price.amount
            : null,
        priceStatus: best.priceStatus ?? null,
        /**
         * 🔴🔴 MI-020 §4 — 시장을 **같이 닫는다.** 이것 없이 해외 가격을 MI 로 올리면
         *    그 자리에서 또 시장을 추측하게 된다(WU-019R 이 그 공백을 찾았다).
         * 🔴 등록부 소속은 KR 근거가 **아니라 충돌 감지용** 이다 — `bobochoses.com`
         *    (등록부 「Bobo Choses Korea(공식)」)의 가격 증거가 **EUR** 였던 실측 때문이다.
         */
        ...classifyCandidateMarket({
          domain: result.domain,
          currency: best.price?.currency ?? null,
          isRegisteredDomesticShop: registeredDomains.has(result.domain.trim().toLowerCase()),
          /**
           * 🔴🔴 CORE-2R-4 STEP 3/4 — **그 상품 페이지가 스스로 적은 판매자 사실.**
           *    🟢 `factsFromProductUrl` 의 HTML 경로가 **이미 받은 본문** 에서 읽어 둔 값이고
           *       여기서는 **넘기기만** 한다(추가 HTTP **0** · 새 판정 **0**).
           *    🔴 이 칸 하나로 KR 이 되지 않는다 — **강한 증거 2개 «그리고» KRW** 다.
           */
          marketEvidence: best.marketEvidence ?? null,
        }),
      });
      continue;
    }

    /**
     * P0-A.29-B(CEO 승인 ㉮, 2026-09-19) — Vision 을 «관측 데이터 수집기» 로만 부른다.
     *
     * 🔴 이 값은 아래 upsert 의 어떤 판정 칸에도 들어가지 않는다. matchType ·
     *    matchConfidence · verified · matchTruth 는 이 줄보다 «먼저» 확정돼 있고,
     *    priceTierFromLink 는 여전히 matchTruth·verified 만 읽는다. 가격은 한 칸도
     *    움직이지 않는다 — 그게 이번 단계의 조건이었다.
     *
     * 호출 조건(CEO §3):
     *   · 구조적으로 즉시 제외되지 않은 후보 — 여기까지 왔다는 것이 곧 그 뜻이다
     *     (matchType === "NOT_MATCHED" 는 위에서 continue 했고, MODEL_CODE ·
     *      COMPOSITION · AUDIENCE · CATEGORY 충돌은 crossSellerVerdict 가
     *      "CONFLICT" 로 말해 준다)
     *   · 양쪽 이미지가 실제로 있을 것
     *   🔴 BRAND_MISMATCH 는 진입 가능이다 — 그것이 P0-A.29-A 의 목적이었다.
     *
     * 비용(CEO §9): 같은 쌍을 「가격 다시 확인」마다 다시 부르지 않는다.
     * findCachedVisionEvidence 가 (스냅샷, 소스) 로 기존 행을 찾고 프롬프트 판 ·
     * 모델 · 이미지 URL 이 «전부» 같을 때만 재사용한다.
     */
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 CORE SPRINT 3 STEP 4-G — **정식 링크 저장 경계**(CPO 확정 · 결정 C)
     * ══════════════════════════════════════════════════════════════════════════
     *    정식 링크(`domestic_product_links`)는 **서버의 최종 판정이 SAME** 일 때만 만든다(품번 근거만으로 우회 금지 · CPO 4-G 검수).
     *    🔴 HOLD(PRESUMED_SAME·SIMILAR·UNKNOWN)는 저장하지 않고 「판매자 확인 필요」 임시 후보로 보낸다.
     *    🔴 EXCLUDE(CONFLICT)는 저장하지 않는다(진단 구역 weak 로만 남긴다).
     *    🔴 셀러가 이미 SAME 이라 했어도 **이번 재수집·재판정이 SAME 이 아니면** 링크를 만들지 않는다(1-4).
     *    🔴 Vision(유료) «앞» 이다 — 저장하지 않을 후보에 비용을 쓰지 않는다.
     *    🟢 기존 HOLD 행은 건드리지 않는다(삭제·백필 0) — 이 분기는 **신규 upsert** 만 막는다.
     */
    const exclusionText = (basis: string) =>
      (DOMESTIC_AGGREGATION_EXCLUSION_REASON as Record<string, string | null>)[basis] ?? "판매자 확인 전에는 국내 시장가에 반영하지 않습니다";
    const confirmationRow = (linkStatus: SellerConfirmationEvidence["linkStatus"], identityStatus: SellerConfirmationEvidence["identityStatus"], reason: string): SellerConfirmationEvidence => ({
      dropGate: linkStatus === "NOT_LINKED" ? "HOLD_NOT_LINKED" : "SAME_PENDING_CONFIRMATION",
      source: "DOMESTIC_REGISTRY",
      domain: result.domain,
      title: best.title,
      imageUrl: best.imageUrl ?? null,
      soldOut: best.soldOut ?? null,
      discoveredUrl: best.url,
      crossSellerVerdict: best.crossSellerVerdict ?? null,
      confidence: best.confidence ?? null,
      matchReasons: finalMatchReasons,
      crossSellerBlockers: (best.crossSellerBlockers ?? []).map((b) => (typeof b === "string" ? b : b.blocker)),
      crossSellerConflicts: (best.crossSellerConflicts ?? []).map((c) => (typeof c === "string" ? c : c.conflict)),
      priceAmount: best.price?.amount ?? null,
      priceCurrency: best.price?.currency ?? null,
      priceStatus: best.priceStatus ?? null,
      ...classifyCandidateMarket({
        domain: result.domain,
        currency: best.price?.currency ?? null,
        isRegisteredDomesticShop: registeredDomains.has(result.domain.trim().toLowerCase()),
        marketEvidence: best.marketEvidence ?? null,
      }),
      linkStatus,
      identityStatus,
      exclusionReason: reason,
      brand: best.facts?.brand ?? null,
      modelCode: best.facts?.brandModelCode ?? null,
      sellerConfirmedSame: ceoConfirmedSameForShop,
      verifiedAt: new Date().toISOString(),
    });
    /**
     * 🔵 PERMANENT-LINK-TRUTH-GATE-01 — 최종 `matchTruth` 를 함께 넘긴다(막는 방향만).
     *    판정 SAME + 최종 CONFLICT 는 아래 첫 갈래(EXCLUDE · 링크 없음 · 확인 대기 행 없음)로 간다.
     */
    if (!isPermanentLinkAllowed({ crossSellerVerdict: best.crossSellerVerdict ?? null, matchTruth: finalMatchTruth })) {
      if (best.crossSellerVerdict === "CONFLICT" || finalMatchTruth === "CONFLICT") {
        /** 🔴 진단 행은 WeakCandidateEvidence 칸만 싣는다 — 셀러 확인 칸(linkStatus 등)은 넣지 않는다. */
        const { linkStatus: _l, identityStatus: _i, exclusionReason: _e, brand: _b, modelCode: _m, sellerConfirmedSame: _s, verifiedAt: _v, ...weakOnly } =
          confirmationRow("NOT_LINKED", "HOLD", "");
        weakCandidateEvidence.push({ ...weakOnly, dropGate: "EXCLUDE_NOT_LINKED" });
      } else {
        sellerConfirmationEvidence.push(
          confirmationRow(
            "NOT_LINKED",
            "HOLD",
            ceoConfirmedSameForShop
              ? "판매자가 동일상품으로 확인했지만 이번 서버 재판정이 «보류» 입니다 — 정식 동일상품으로 등록하지 않았습니다"
              : "동일상품 근거가 아직 부족합니다 — 판매자 확인 후 서버가 다시 판정합니다",
          ),
        );
      }
      continue;
    }
    if (!qualifiesForDomesticPriceAggregation(aggregationProvenance.basis) && aggregationProvenance.basis !== "SELLER_DIFFERENT") {
      sellerConfirmationEvidence.push(
        confirmationRow("LINKED_PENDING_CONFIRMATION", "SAME", exclusionText(aggregationProvenance.basis)),
      );
    }

    let visionEvidence: VisionEvidence | undefined;
    const foreignImageUrl = input.dna.imageUrls[0] ?? null;
    const domesticImageUrl = best.imageUrl ?? null;
    if (best.crossSellerVerdict !== "CONFLICT" && foreignImageUrl && domesticImageUrl) {
      const refs = [foreignImageUrl, domesticImageUrl];
      const cached = await findCachedVisionEvidence(input.snapshotId, result.shopId, refs);
      // 🔴 실패하면 undefined 그대로 둔다. 「같다」로도 「다르다」로도 읽지 않는다.
      visionEvidence = cached ?? (await runVisionEvidence(foreignImageUrl, domesticImageUrl)) ?? undefined;
    }

    const upsertResult = await upsertDomesticProductLink({
      snapshotId: input.snapshotId,
      sourceId: result.shopId,
      vision: visionEvidence,
      externalUrl: best.url,
      matchedBrand: best.brand ?? null,
      matchedTitle: best.title,
      /**
       * P0-A.8 MATCHING MEASUREMENT ONLY(CEO 승인, 2026-09-18) — 🔴 판정을 바꾸지
       * 않는다. 바로 위 :496 과 :529 가 **이미 쓰고 있는 그 값**을 저장 칸에도
       * 옮길 뿐이다(새로 계산하지 않는다 — 두 번 계산하면 두 값이 갈라진다).
       *
       * 왜: A/B/C 후보안이 전부 이 값을 입력으로 쓰는데 70행 중 복원되는 행이
       * 0건이었다. 그리고 오늘 국내 비교가격을 공급하는 EXACT 14개가 **전부**
       * 품번 한 축으로 서 있다(품번 근거 아닌 EXACT = 0건). 그 14개가 실제로
       * SAME 이었는지 PRESUMED_SAME 이었는지 모르는 채로는 어느 안도 못 고른다.
       *
       * 🔴 undefined 면 그대로 넘긴다 — 저장 계층이 칸 자체를 빼고, "UNKNOWN"으로
       *    메우지 않는다. 없는 판정을 지어내지 않는 것이 이 작업의 전부다.
       */
      crossSellerVerdict: best.crossSellerVerdict,
      /**
       * 🔵🔵 V8 PART 6 — **집계 자격 근거를 영속 칸에 적는다**(migration 084).
       * 🔴 여기서 계산하지 않는다 — 위에서 **한 번** 구한 값 그대로다(transient 와 동일).
       * 🔴 084 미적용 환경에서는 저장 계층이 이 칸을 **빼고** 저장한다(폴백 · 링크 저장 우선).
       */
      /**
       * 🔴🔴 세션 5 — **저장 경계**: `AXIS_SCORE` 는 084 check 에 없다 ⟹ `null` 로 적는다(위장 금지 · 낡은 CODE_CONFIRMED 를 남기지 않는다).
       *    읽는 쪽(market-intelligence)은 `null` 이면 matchTruth 폴백 ⟹ TEXT_CONFIRMED ⟹ 집계 제외.
       */
      aggregationBasis: storableAggregationBasis(aggregationProvenance.basis),
      aggregationBasisSource: aggregationProvenance.source,
      /**
       * MATCHING-FIX-01 Phase C — 여기 세 칸은 지금까지 null 하드코딩이었다
       * (전수 70링크에서 0/70). 판정을 바꾸지 않고 «판정에 쓴 값»을 그대로 적는다.
       *
       * 🔴 추측해서 채우지 않는다. 각 칸의 출처는 하나씩 정해져 있고, 그 출처가
       *    비어 있으면 그대로 null 이다:
       *      matchedModelName    **판정(compareModelCode)에 실제로 들어간 국내측
       *                          코드 그 값**. 도메인 추출기가 상세에서 읽어낸
       *                          값이 있으면 그것이고(없는 도메인은 null),
       *                          없으면 후보 사실 묶음의 브랜드 품번이다.
       *                          🔴 판매처 자신의 재고번호(facts.sellerSku)는
       *                          «넣지 않는다» — 판정이 본 적 없는 값을 근거 칸에
       *                          적으면 이 칸이 다시 추측이 된다. 두 값을 같은
       *                          칸에 섞지 않는다는 원칙(product-facts.ts:578-584)
       *                          이 여기에도 그대로 적용된다.
       *      matchedColor        후보 원문이 말한 색상(facts.colorText). 색을
       *                          제목에서 «추론»하지 않는다.
       *      externalProductId   그 판매처 안에서 이 상품을 가리키는 식별자
       *                          (URL slug). 우리가 만든 값이 아니라 판매처가
       *                          붙인 값이다.
       */
      matchedModelName: domesticModelCode ?? best.facts?.brandModelCode ?? null,
      matchedColor: best.facts?.colorText ?? null,
      externalProductId: best.facts?.urlSlug ?? null,
      matchType,
      matchConfidence: best.confidence,
      matchReasons: finalMatchReasons,
      verified: finalVerified,
      // P-10 STEP 4(대표님/CPO 지시, 2026-08-30) — decideCandidateEvidence()가
      // 이미 계산한 값을 그대로 저장한다(재계산 없음).
      matchTruth: finalMatchTruth,
    });
    if (upsertResult.ok) linksCreatedOrUpdated += 1;
    else sourceErrors.push(`${result.shopName}: 링크 저장 실패 — ${upsertResult.error}`);
  }

  // STEP 2 — P-19-B Sprint 7(CPO 지시, 2026-09-02) — "🟢 동일상품 확인"뿐 아니라
  // "🟡 비교상품"(식별자 없이 브랜드+텍스트만 강하게 유사)도 국내 유사 시장가격
  // 참고용으로 가격을 재조회한다(이전에는 verified===true인 EXACT 링크만
  // 대상이었다). CONFLICT/INSUFFICIENT_EVIDENCE(priceTierFromLink === "EXCLUDED")는
  // 여전히 가격 데이터 어디에도 쓰지 않는다 — market-intelligence.ts가
  // sourceRefId→priceTierFromLink(link) 매핑으로 EXACT/COMPARISON 두 버킷을
  // 분리 집계한다(summarizeDomesticMarketSplit).
  /**
   * 🔵 SAVED-CANDIDATE-RECHECK — 저장 후보 재확인은 영구 링크 가격 재조회(아래 루프 · 판매처 HTTP +
   *    DOMESTIC_SHOP 관측 기록)를 하지 않는다. 승인 범위는 `candidate_reviews` URL 하나다.
   */
  const links = input.savedRecheckOnly
    ? []
    : (await listDomesticProductLinks(input.snapshotId)).filter(
        (l) => l.status === "ACTIVE" && priceTierFromLink(l) !== "EXCLUDED",
      );
  const sourceById = new Map(allSources.map((s) => [s.id, s]));
  const observations: Parameters<typeof recordPriceObservations>[0] = [];

  for (const link of links) {
    const source = sourceById.get(link.sourceId);
    if (!source) continue;
    const priceResult = await refreshDomesticProductPrice(source.domain, link.externalUrl);
    // N-4.18-Q3 PART E-1(대표님 지시, 2026-08-27: "price=null + soldOut=true도
    // price_observations에 기록") — 이전엔 priceResult.price가 있을 때만
    // 관측치를 저장해서, RULII가 "완전 품절이라 가격조차 없음"(price=null,
    // soldOut=true, status="UNAVAILABLE")을 정확히 판정해도 그 정보 자체가
    // DB에 통째로 버려지는 실제 버그가 있었다(운영상 "동일상품은 존재하지만
    // 지금은 품절"이라는 중요한 정보). status가 OK든 UNAVAILABLE이든, 가격이
    // 있거나 soldOut===true로 확인됐으면 저장한다 — 둘 다 없으면(예: ERROR,
    // 또는 UNAVAILABLE인데 soldOut도 null) 저장할 실체가 없으므로 스킵한다.
    const hasPrice = priceResult.status === "OK" && Boolean(priceResult.price);
    const hasConfirmedSoldOut = priceResult.soldOut === true;
    if (hasPrice || hasConfirmedSoldOut) {
      // domestic_price_sources.currency는 항상 KRW — 가격을 못 찾았어도
      // 통화 자체는 안다(국내 소스이므로).
      const observedCurrency = priceResult.price?.currency ?? source.currency;
      /**
       * P0-B FINAL FIX(CEO 지시, 2026-09-20) — **환율을 모르면 원화를 만들지 않는다.**
       *
       * 이 줄은 지금까지 `priceKrw: priceResult.price?.amount` 였다. 통화를
       * «보지 않고» 금액을 그대로 원화 칸에 넣는다는 뜻이고, 통화가 KRW가
       * 아닌 순간 그것은 환율 1을 조용히 적용한 값이 된다. SELLER_ORIGIN
       * 경로는 같은 사고를 PRICE-ACCURACY-REGRESSION-1.1(51758aa, 2026-09-11)
       * 에서 convertToKrwStrict로 이미 막았는데, 국내 경로만 남아 있었다.
       *
       * 🔴 오늘 이 가드가 바꾸는 행은 0건이다. 등록된 국내 소스 12곳이 전부
       *    currency=KRW이고, Production의 DOMESTIC_SHOP 관측 250건도 전부
       *    KRW다(2026-09-20 실측). 즉 이것은 «관측된 오류의 수정»이 아니라
       *    «같은 모양의 사고가 남아 있던 마지막 자리»를 닫는 것이다.
       *    refreshDomesticProductPrice의 bobochoses.com 분기는 Shopify
       *    /ko-kr JSON이 말하는 통화를 그대로 돌려주므로, 그 분기가 살아나는
       *    날 이 줄이 환율 1을 적는 자리가 된다.
       *
       * 여기서 환율을 «구하지» 않는 이유: 이 경로에는 exchange_rate 자체가
       * 없다(항상 null로 저장된다). 없는 환율을 이 자리에서 새로 만들면
       * 국내 관측에 두 번째 FX 소스가 생긴다 — computeKrwAmount 하나로
       * 모으기로 한 P-4-DATA-7 불변조건 3을 깨는 일이다. 그래서 여기서는
       * 「원화로 말할 수 없다」만 남긴다.
       *
       * price_amount와 currency는 그대로 보존된다(바로 아래 두 줄). 가격을
       * 버리는 것이 아니라, 원화라고 «주장»하지 않는 것이다. price_krw가
       * null인 행은 기존 규칙대로 최저가/평균에서 제외되고
       * (price-history.ts의 `priceKrw != null` 필터), 남는 것이 없으면
       * 기존 priceMarketBasis="UNRESOLVED"가 그대로 뜬다 — 새 상태를
       * 만들지 않는다.
       */
      const priceKrw =
        priceResult.price != null && observedCurrency.toUpperCase() === "KRW" ? priceResult.price.amount : null;
      observations.push({
        snapshotId: input.snapshotId,
        source: "DOMESTIC_SHOP",
        sourceLabel: source.name,
        sourceProductUrl: link.externalUrl,
        sourceRefId: source.id,
        currency: observedCurrency,
        priceAmount: priceResult.price?.amount ?? null,
        priceKrw,
        // N-4.18-G STEP G-1/G-3(대표님 지시, 2026-08-25) — 실측된 사이트(RULII)만
        // 값이 있고, 나머지는 undefined→null로 저장된다(추측 없음).
        salePriceKrw: priceResult.salePriceKrw ?? null,
        originalPriceKrw: priceResult.originalPriceKrw ?? null,
        soldOut: priceResult.soldOut ?? null,
        // DOMESTIC-SHIPPING-03(CEO 지시, 2026-09-16) — 🔴 바로 위 세 줄과 «같은
        // 모양, 같은 규칙»이다: 배송 정책을 실측한 사이트(foretforet.com)만 값이
        // 오고, 나머지 5개 어댑터는 undefined → null로 저장된다(추측 없음).
        //
        // 🔴 P0-C STEP 2(CEO 승인, 2026-09-20) — 이 자리의 규칙이 «좁아졌다».
        //
        //    여기 있던 문장은 「shippingCostAmount는 여기서도 넘기지 않는다」였고,
        //    그 이유는 포레포레의 「3,000원」이 「70,000원 미만일 때만」이기
        //    때문이었다. 그 판단은 «(조건)» 라벨에 대해서는 지금도 그대로 옳다.
        //
        //    바뀐 것은 실측이다. 2026-09-20에 같은 판매처에서 «(고정)» 라벨과
        //    「주문금액에 상관없이 배송비가 3,500원」이라는 문장을 확인했다.
        //    그건 조건이 없는 배송비이고, 그때는 금액 칸이 비어 있는 것이 오히려
        //    아는 것을 모른다고 적는 일이 된다.
        //
        //    🔴 이 줄은 여전히 «해석하지 않는다». 어댑터가 (고정)+숫자 하나를
        //    동시에 확인했을 때만 값이 오고, 그 외에는 undefined → null이다.
        //    FLAT과 금액의 동반은 ForetforetShippingPolicy 유니온이 타입으로
        //    보장하므로, 금액 없는 FLAT이 저장 계층에 도달해 배치를 통째로
        //    거절시키는 일은 여기서 생길 수 없다.
        shippingPolicyStatus: priceResult.shippingPolicyStatus ?? null,
        shippingPolicyNote: priceResult.shippingPolicyNote ?? null,
        shippingCostAmount: priceResult.shippingCostAmount ?? null,
      });
    } else if (priceResult.status === "ERROR") {
      sourceErrors.push(`${source.name} 가격 재조회 실패: ${priceResult.error ?? "알 수 없는 오류"}`);
    }
  }

  const saveResult = await recordPriceObservations(observations);
  if (!saveResult.ok) sourceErrors.push(`가격 저장 실패: ${saveResult.error}`);

  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵 **SPRINT 2 — 실행 기록을 «여기서» 낸다**(CPO 구현 방향 ⑥)
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **왜 검색 직후가 아니라 여기인가** — 상세 확인(`domesticModelCodeFetchCount`)은
   *    판정 루프 안에서 올라간다. 검색 직후에 적으면 그 칸이 **항상 0** 이고,
   *    CEO 완료 조건의 「상세 페이지 요청 수」가 **거짓으로 0** 이 된다.
   * 🔴 로그로 내보내는 이유 — Production 화면은 로그인 뒤라 CTO 가 응답을 읽을 수
   *    없다(메모 `production-payload-is-unreachable`). 기존 `[WU-130-overseas]` ·
   *    `[MI-016-gate]` 와 **같은 규약** 이고 **계산하지 않는다**(수집기가 낸 값을 옮긴다).
   */
  const stageSummary = stageCollector.records.length > 0 ? stageCollector.summary() : null;
  const domesticStageMetrics = stageSummary
    ? {
        ...stageSummary,
        p0Records: p0StageRecordCount,
        laterRecords: stageCollector.records.length - p0StageRecordCount,
        detailModelCodeFetches: domesticModelCodeFetchCount,
      }
    : null;
  if (domesticStageMetrics) {
    console.log(
      `[SPRINT2-stage] ${JSON.stringify({
        snapshot: input.snapshotId,
        ...domesticStageMetrics,
        /** 🔴 칸별 기록을 **그대로** 싣는다 — 「어느 단계에서 멈췄는가」는 합계로 알 수 없다. */
        records: stageCollector.records.map((r) => ({
          domain: r.domain,
          termIndex: r.termIndex,
          calls: r.providerCalls,
          added: r.newCandidates,
          primaryHits: r.primaryIdentityHits,
          /**
           * 🔴 **「검색 결과가 나왔다」와 「정상적인 상품 발견」을 같은 줄에서 가른다**
           *    (CPO 2026-11-16). `added` 는 전자이고 이것이 후자다 —
           *    목록 링크·이미지 없음은 **발견으로 세지 않는다**.
           */
          verify: r.verification,
          ms: r.elapsedMs,
          stopped: r.stoppedAfter,
        })),
      })}`,
    );
  }

  return {
    linksCreatedOrUpdated,
    pricesRecorded: saveResult.ok ? saveResult.count : 0,
    sourceErrors,
    accessBlockedShops,
    domesticModelCodeFetchCount,
    domesticStageMetrics,
    /** 🔴 flag OFF 면 `null` — 「Gemini 0회」가 아니라 「경로가 안 돌았다」다(§7). */
    geminiMetrics,
    /** 🔴 같은 원칙 — flag OFF 면 `null`, 켰는데 후보가 없으면 `[]`. */
    geminiEvidence: geminiMetrics === null ? null : geminiEvidence,
    /** 🔴 WU-024 — 같은 원칙. URL 을 공급받지 않았으면 `null`(「후보 0」이 아니다). */
    urlCandidateEvidence: urlCandidateMetrics === null ? null : urlCandidateEvidence,
    urlCandidateMetrics,
    /** 🔴 WU-130 — 같은 원칙. 그 경로가 돌지 못했으면 `null`(「후보 0」이 아니다). */
    overseasAutoEvidence: overseasAutoMetrics === null ? null : overseasAutoEvidence,
    overseasAutoMetrics,
    /** 🔴 WU-132 — 같은 원칙. 재투입할 URL 이 없었으면 `null`(「후보 0」이 아니다). */
    reviewedSameEvidence: reviewedSameMetrics === null ? null : reviewedSameEvidence,
    reviewedSameMetrics,
    /** 🔴 WU-132 — 재투입 경로의 가격 보강 HTTP 수. 다른 두 칸과 **합산하지 않는다**. */
    reviewedSamePriceEnrichCalls,
    /** 🔴 CORE-2R-4 — 같은 원칙. 목록 탐색이 돌지 않았으면 `null`(「후보 0」이 아니다). */
    domesticListingEvidence: domesticListingMetrics === null ? null : domesticListingEvidence,
    domesticListingMetrics,
    domesticListingUrlMetrics,
    domesticListingPriceEnrichCalls,
    /** 🔴 SP-07 — 같은 원칙. 호출부가 안 켰으면 `null`(「후보 0」이 아니다). */
    webSearchEvidence: webSearchMetrics === null ? null : webSearchEvidence,
    /**
     * 🔵🔵 **IDENTITY-EVIDENCE-API-UI-1 — 응답 계약 ⒜**(CPO 승인 2026-11-08).
     * 🔴 **읽기 전용 표시 데이터** 다 — DB/schema 변경 0 · 기존 칸 삭제·의미 변경 0 ·
     *    가격/추천/SAME 판정과 **섞지 않는다** · Matcher 근거로 쓰지 않는다.
     * 🔴 후보가 하나도 판정되지 않았으면 `[]` 다(「증거 없음」이 아니라 「대조 대상 없음」).
     */
    /**
     * 🔴 UIED-02 ⑥ — `observedAt` 은 **이 응답이 관측한 시각 하나** 다.
     *    값별 시각은 운영이 보관하지 않는다(`ProductFacts` 에 시각 칸이 없다).
     */
    identityEvidence: { candidates: identityEvidenceRows, observedAt: new Date().toISOString() },
    /**
     * 🔵 DIP-01 — ⑧ 게이트가 버린 후보. 🔴 `[]` 는 「버려진 후보가 없다」이고
     *    「경로가 안 돌았다」가 아니다 — 이 배열은 **항상** 돈다(모든 생산자 공통 경로).
     */
    weakCandidateEvidence,
    sellerConfirmationEvidence,
    webSearchMetrics,
    webSearchUrlMetrics,
    webSearchPriceEnrichCalls,
    /** 🔴 010R §6 — Gemini 가격 보강 HTTP 호출 수(국내 검색과 분리). */
    geminiPriceEnrichCalls,
    urlCandidatePriceEnrichCalls,
    /** 🔴 016 — 건너뛴 이유. 「0 회」와 구분한다. */
    geminiSkipReason,
    /** 🔴 016 ⑥ — Vision 호출 수. Discovery 와 **합산하지 않는다**. */
    visionCalls: visionCallCount.n,
  };
}
