import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { backfillCanonicalProduct, buildProductIdentityDna } from "@commerce/shared";
/**
 * 🔴 MI-P0-05-A3B — **원본가 재확인 owner 는 이미 있다.** 새로 만들지 않는다.
 *    `extractShopifyHandle` 이 null 이면 HTTP 0 으로 `NOT_APPLICABLE` 을 준다.
 */
import { verifySourcePriceDirect } from "@commerce/crawler";
import { BOUNDARY_STAGE_DROP_REASONS, INPUT_STAGE_DROP_REASONS } from "../_lib/url-candidate-pool";
import { computeMarketAlert, type AlertCategory } from "@commerce/pricing";
import { resolveMarketCategoryScopes } from "../../domestic-price-sources/_lib/category-scope";
import { getSnapshot, saveSnapshotSearchRun } from "../../snapshots/_lib/snapshot";
import { isPaidWebSearchAllowed, resolveSearchSkipReason } from "../_lib/check-invocation";
import { computeMarketIntelligence, attachDerivedKrw } from "../_lib/market-intelligence";
import { fetchShopifyJsStock } from "@commerce/crawler/src/shopify-js-stock";
import { isCandidateInMiList } from "@/app/pipeline/commerce/candidate-eligibility";
import { openAlertIfNotActive, resolveAlertsNotIn } from "../_lib/price-alerts";
import {
  MAX_SUPPLIED_CANDIDATE_URLS,
  runDomesticPriceCheck,
  type GeminiTransientEvidence,
  type WeakCandidateEvidence,
} from "../_lib/run-domestic-price-check";
import { runPriceCheck } from "../_lib/run-price-check";
/** 🔴 WU-131 — 후보 «이력» 의 생산자. `domestic_product_links` 와 **다른 표** 다. */
/** 🔴 WU-132 ⑥ — 그 이력을 **다음 조회의 입력으로** 되돌리는 읽기 경로. */
import {
  listReviewedSameUrls,
  listSnapshotVerifiedSameKeys,
  listCeoJudgmentsForReuse,
  type CeoJudgmentReuse,
  recordSeenCandidates,
  recordReviewedSameCarryover,
  listSnapshotCandidateReviews,
  recordStockEvidence,
  reviewKey,
} from "../_lib/candidate-review";

/**
 * 🔴 요청 payload 경계 — 상한(`MAX_SUPPLIED_CANDIDATE_URLS`)보다 넉넉하게 받되
 *    무한히 받지 않는다. 초과분은 pool 이 `notFetchedOverLimit` 으로 **보고** 한다
 *    (조용히 버리지 않는다). 🔴 URL 길이도 막는다 — 로그/메모리 폭주 방지.
 */
const MAX_CANDIDATE_URL_PAYLOAD = MAX_SUPPLIED_CANDIDATE_URLS * 5;
const MAX_CANDIDATE_URL_LENGTH = 2048;

/**
 * N-4.01 Part I(대표님 지시) — 수동 "지금 확인" 트리거. daily cron
 * (/api/cron/daily-price-check)과 같은 runPriceCheck()를 그대로 호출한다.
 *
 * N-4.07 2차 — 국내 편집샵 동일상품 매칭+가격 관측(runDomesticPriceCheck)도 같이
 * 실행한다. 국내 파이프라인 실패가 해외 원가/네이버 결과를 지우면 안 되므로
 * try/catch로 격리하고, 실패해도 원래 result에 domesticShop 필드만 에러로
 * 채워서 반환한다(전체 실패로 만들지 않는다 — PART U 원칙과 동일).
 */

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 STEP1-POOL-METRICS — 후보 «수집» 단계 집계(CPO 승인 2026-12-06)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **값을 새로 세지 않는다.** 네 생산자의 `UrlCandidatePoolMetrics` 는 이미
 *    만들어져 `domesticShop` 까지 와 있다 — 여기서는 **읽어서 숫자로 접는다**.
 * 🔴 **URL 원문을 싣지 않는다** — `dropped[]`/`notFetchedOverLimit[]` 는 **길이만** 쓴다.
 *
 * ── 🔴 산식은 네 단이다(CTO 가 코드 증가 지점 전수로 검증 · CPO 확정) ────────────
 * ```
 * S1  supplied         = extractionPassed + dropInput
 * S2  extractionPassed = accepted + dropBoundary
 * S3  accepted         = usable + dropFetch + overLimit
 * S4  usable           = miEligible + DUPLICATE_CANDIDATE
 * ```
 * 🔴 CPO 가 처음 제시한 2단 산식은 **성립하지 않는다** — ⒜ `supplied` 가 중복을
 *    포함하는데 입력단 `DUPLICATE` 가 거기서 빠지고 ⒝ `overLimit` 가 `dropped` 에
 *    **들어가지 않으며** ⒞ `usable → miEligible` 사이에 후보단 중복이 **또** 있다.
 * 🔴🔴 **어긋나면 보정하지 않는다** — `mismatch` 에 차이를 적어 **드러낸다**.
 */
const POOL_METRICS_SCHEMA_VERSION = 1;

/**
 * 🔴🔴 **단계별 사유 집합을 이 파일에 적지 않는다.** `case-01-input-observation` A-2 가
 *    「라우트는 후보 URL 을 세지도 **분류하지도** 않는다 — 입력 경계는 pool 이 소유한다」를
 *    잠근다. 🟢 그래서 어휘는 `url-candidate-pool` 에서 **가져온다**(집계만 여기서 한다).
 * 🔴 1차 구현이 그 배열을 여기 두었다가 그 계약이 **FAIL** 했다 — 가드가 맞았고,
 *    가드를 풀지 않고 **상수를 소유 파일로 옮겼다**.
 */

/** 🔴 생산자 이름 ↔ `domesticShop` 의 계측 칸. 🟢 네 생산자 전수다. */
const POOL_METRIC_KEYS: readonly (readonly [string, string])[] = [
  ["WEB_SEARCH", "webSearchUrlMetrics"],
  ["SELLER_URL", "urlCandidateMetrics"],
  ["REVIEWED_SAME", "reviewedSameMetrics"],
  ["DOMESTIC_LISTING", "domesticListingUrlMetrics"],
];

interface PoolMetricsShape {
  suppliedUrls?: unknown;
  acceptedUrls?: unknown;
  usableProductUrls?: unknown;
  miEligibleCandidates?: unknown;
  fetchCalls?: unknown;
  notFetchedOverLimit?: unknown;
  dropped?: unknown;
  dropInputTotal?: unknown;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const len = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

export function candidatePoolStats(shop: Record<string, unknown>): Record<string, unknown> | null {
  const byProducer: Record<string, unknown> = {};
  const dropReasons: Record<string, number> = {};
  const mismatch: Record<string, number> = {};
  let present = 0;

  for (const [producer, key] of POOL_METRIC_KEYS) {
    const m = shop[key] as PoolMetricsShape | null | undefined;
    /** 🔴 `null` = 그 생산자 경로가 **돌지 않았다**. 「0」으로 적지 않는다. */
    if (!m || typeof m !== "object") continue;
    present += 1;

    const supplied = num(m.suppliedUrls);
    const accepted = num(m.acceptedUrls);
    const usable = num(m.usableProductUrls);
    const miEligible = num(m.miEligibleCandidates);
    const overLimit = len(m.notFetchedOverLimit);
    const dropInput = num(m.dropInputTotal);
    const droppedTotal = len(m.dropped);

    /** 🟢 사유별 건수 — **URL 은 버리고 reason 만** 센다. */
    const rows = Array.isArray(m.dropped) ? (m.dropped as { reason?: unknown }[]) : [];
    const own: Record<string, number> = {};
    for (const r of rows) {
      const reason = typeof r?.reason === "string" ? r.reason : "UNKNOWN_REASON";
      own[reason] = (own[reason] ?? 0) + 1;
    }

    /**
     * 🔵 `DUPLICATE` 를 **저장 키에서만** 가른다(CPO 승인) —
     *    입력단 총계에서 다른 입력단 사유를 빼면 입력단 중복이 남는다.
     * 🔴 운영 코드의 `reason: "DUPLICATE"` 값은 **바꾸지 않았다**.
     * 🔴 음수면 **보정하지 않고** `mismatch` 에 적는다.
     */
    const inputOther = INPUT_STAGE_DROP_REASONS.reduce((a, k) => a + (own[k] ?? 0), 0);
    const dupInput = dropInput - inputOther;
    const dupTotal = own.DUPLICATE ?? 0;
    const dupCandidate = dupTotal - Math.max(dupInput, 0);
    if (dupInput < 0) mismatch[`${producer}.DUPLICATE_INPUT_NEGATIVE`] = dupInput;
    if (dupCandidate < 0) mismatch[`${producer}.DUPLICATE_CANDIDATE_NEGATIVE`] = dupCandidate;

    for (const [reason, n] of Object.entries(own)) {
      if (reason === "DUPLICATE") continue;
      dropReasons[reason] = (dropReasons[reason] ?? 0) + n;
    }
    dropReasons.DUPLICATE_INPUT = (dropReasons.DUPLICATE_INPUT ?? 0) + Math.max(dupInput, 0);
    dropReasons.DUPLICATE_CANDIDATE = (dropReasons.DUPLICATE_CANDIDATE ?? 0) + Math.max(dupCandidate, 0);

    /** 🔴 S1~S4 검증 — 어긋난 차이를 **숨기지 않는다**. */
    const dropBoundary = BOUNDARY_STAGE_DROP_REASONS.reduce((a, k) => a + (own[k] ?? 0), 0);
    const dropFetch = droppedTotal - dropInput - dropBoundary - dupCandidate;
    const s1 = supplied - (supplied - dropInput) - dropInput;
    const s2 = supplied - dropInput - accepted - dropBoundary;
    const s3 = accepted - usable - dropFetch - overLimit;
    const s4 = usable - miEligible - dupCandidate;
    if (s1 !== 0) mismatch[`${producer}.S1`] = s1;
    if (s2 !== 0) mismatch[`${producer}.S2`] = s2;
    if (s3 !== 0) mismatch[`${producer}.S3`] = s3;
    if (s4 !== 0) mismatch[`${producer}.S4`] = s4;

    byProducer[producer] = {
      supplied,
      accepted,
      usable,
      miEligible,
      fetchCalls: num(m.fetchCalls),
      overLimit,
      dropInput,
      droppedTotal,
      /** 🟢 「이미 다른 생산자가 확보한 후보」 — 🔴 **실제 손실이 아니다**(CPO §4-4 ②). */
      alreadyCandidate: own.ALREADY_CANDIDATE ?? 0,
    };
  }

  /** 🔴 네 생산자 모두 null 이면 **칸을 만들지 않는다** — 「0」과 「안 돌았다」를 가른다. */
  if (present === 0) return null;
  return {
    v: POOL_METRICS_SCHEMA_VERSION,
    byProducer,
    dropReasons,
    ...(Object.keys(mismatch).length > 0 ? { mismatch } : {}),
  };
}

export async function POST(request: Request) {
  // BETA-SECURITY-2 §11/§12 — 크롤러와 외부 API를 돌리는 경로다. 인증과
  // 소유권 검사가 없으면 남의 스냅샷으로 비용을 발생시킬 수 있다.
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as
    | { snapshotId?: string; candidateUrls?: unknown; invocation?: unknown }
    | null;
  const snapshotId = body?.snapshotId;
  /** 🔴 SPRINT 12 — `/today` 일괄 확인만 유료 웹 검색을 끈다(opt-out · 태그 없으면 기존 동작). */
  const paidWebSearchAllowed = isPaidWebSearchAllowed(body?.invocation);
  if (!snapshotId) {
    return NextResponse.json({ ok: false, error: "snapshotId가 필요합니다." }, { status: 400 });
  }

  /**
   * 🔴🔴 WU-024 — **Registry 밖 후보 URL 의 공급 진입점.**
   *
   * 🔴 여기서 하는 것은 **모양 검사뿐** 이다. 「공개 호스트인가 · 상품 페이지인가 ·
   *    자기참조인가 · 중복인가」는 `collectUrlCandidatePool` 의 입력 경계가 판단하고
   *    **이유까지 남긴다**(두 곳에서 같은 판단을 하면 갈라진다).
   * 🔴 상한 상수는 `run-domestic-price-check` 가 소유한다 — 이 라우트가 **그 값을
   *    import** 한다(두 곳이 다른 상한을 갖지 않는다).
   * 🔴 저장되지 않는다 — 이 URL 은 `domestic_product_links` 에도 등록부에도 가지 않는다.
   */
  let candidateUrls: string[] | undefined;
  if (body?.candidateUrls !== undefined) {
    if (!Array.isArray(body.candidateUrls)) {
      return NextResponse.json({ ok: false, error: "candidateUrls는 배열이어야 합니다." }, { status: 400 });
    }
    /** 🔴 요청 자체의 크기를 막는다(상한 자체는 아래 pool 이 적용하고 초과분을 «보고» 한다). */
    if (body.candidateUrls.length > MAX_CANDIDATE_URL_PAYLOAD) {
      return NextResponse.json(
        { ok: false, error: `candidateUrls는 최대 ${MAX_CANDIDATE_URL_PAYLOAD}개까지 보낼 수 있습니다.` },
        { status: 400 },
      );
    }
    candidateUrls = body.candidateUrls
      .filter((u): u is string => typeof u === "string")
      .map((u) => u.trim())
      .filter((u) => u.length > 0 && u.length <= MAX_CANDIDATE_URL_LENGTH);
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵 CASE-01 — **여기 있던 임시 입력 계측(`[CASE-01-INPUT]`)은 «제거됐다».**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🟢 **그 계측은 할 일을 끝냈다.** CASE-01 의 원인이 ①공급이 아니라 **②수집** 으로
   *    확정됐다 — `global.trenbe.com` 이 운영 `CHROME_UA` 에 **HTTP 429** 를 주고,
   *    도메인 limiter 의 429 backoff 재시도가 **10초 타임아웃을 넘겨** 수집이 죽는다
   *    (실측 사유 `TimeoutError`). 국내 상세 URL · 품번 · JSON-LD 를 다 갖춘 후보가
   *    그래서 MI 판정에 도달하지 못했다. ⟹ **MI 매칭 결함이 아니었다.**
   *
   * 🟢 그래서 **영구 관측기는 다른 자리에 남았다**(이 라우트가 아니다):
   * ```
   * [PLAIN-HTML-FAIL]   shopify-product-json.ts — 수집 실패의 «사유» (HTTP_429 · TimeoutError …)
   * [WU-024-urlpool]    run-domestic-price-check — 주경로 탈락을 **host:reason** 으로
   * [SP07-pool]         형제 생산자 — 같은 모양(두 생산자를 계약이 같이 본다)
   * ```
   * 🔴 **이 자리에 로그를 되살리지 않는다** — ①(브라우저 AI Search 원문)은 서버에서
   *    구조적으로 측정불가이고, 그 공백을 로그로 메우는 것은 **임시 수단** 이었다.
   *    🔴 그리고 이 라우트는 **판정을 하지 않는다**(입력 경계는 pool 소유 · `wu-024`).
   * ── 아래는 제거된 계측의 설계 기록이다(다시 필요해지면 그 조건을 먼저 본다) ──
   *
   * 🔴🔴 **왜 이 자리인가.** AI Search 는 **사용자 브라우저에서** 일어나고 서버는
   *    `candidateUrls[]` **만** 받는다(`pipeline/page.tsx:309`). 그리고 검색 원문을
   *    저장하는 칸이 **코드에 없다**(전수 grep 0 · WU-102 와 같은 결론).
   *    ⟹ 「국내 상세 URL 이 검색 결과에 있었는가」를 볼 수 있는 **유일한 지점이 여기** 다.
   *    그것이 없어서 CASE-01 의 ①이 측정불가였다.
   *
   * 🔴 **URL 원문을 찍지 않는다** — 담는 것은 **개수와 «성질»** 뿐이다:
   * ```
   * total     받은 개수        kr   국내 신호(`.kr`) 개수   hosts   고유 호스트 수
   * ```
   * 🔴 URL · 상품명 · 사용자·워크스페이스 식별자 **전부 넣지 않는다**(로그는 고객 데이터
   *    저장소가 아니다 · MI-CASE-INPUT 에서 CPO 가 고정한 그 기준 그대로).
   * 🔴 **임시 계측이다** — 원인이 확정되면 계약과 함께 제거한다(MI-CASE-INPUT 선례).
   *
   * ── 🔴🔴 **URL «분류» 는 여기서 하지 않는다 — 가드가 그것을 막았고 가드가 맞다** ──
   * ```
   * 1차 구현이 `classifyUrlShape` 를 이 자리에서 불러 detail/listing 을 셌다.
   * `wu-024-url-candidate-pool` 계약이 **FAIL** 했다 —
   *    「🔴 라우트가 «판정» 을 하지 않는다 — **입력 경계는 pool 이 소유한다**」
   * 🟢 가드를 풀지 않고 **분류를 뺐다.** 그리고 그것이 더 정확하다 —
   *    상세/목록 분류의 «실제» 결과는 `collectUrlCandidatePool` 의 산출
   *    (`metrics.dropped` · accepted/usable)이고, 라우트가 따로 세면 **두 벌** 이 된다.
   * ⟹ 이 자리는 **「무엇이 들어왔는가」** 만 센다. 「어떻게 분류됐는가」는 pool 축이다.
   * ```
   */

  const snapshot = await getSnapshot(snapshotId, auth.user.workspaceId);
  if (!snapshot) {
    return NextResponse.json({ ok: false, error: "스냅샷을 찾을 수 없습니다." }, { status: 404 });
  }

  const product = backfillCanonicalProduct(snapshot.workspace.canonicalProduct);

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 WU-132 ⑥ — **이전에 「동일상품」으로 판단한 후보를 다시 넣는다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * WU-118 이 측정한 공백이 이것이다 — 사람이 SAME 이라 한 URL 은 재투입하면
   * **19/19 가 후보로 살아남는데** 운영에 **되돌려 넣는 경로가 0** 이었다. 그래서
   * 매번 검색부터 시작하고, 같은 질문(「왜 또 못 찾나」)이 반복됐다.
   *
   * 🔴 `SAME` **만** 고른다(과거 DIFFERENT 자동 편입 금지 · CPO 명시).
   * 🔴 사람 판단을 MI 판정으로 **쓰지 않는다** — 넘기는 것은 **URL 뿐** 이고
   *    SAME/DIFFERENT 는 기존 판정기가 페이지를 열어 **처음부터 다시** 낸다.
   * 🔴 실패해도 가격확인을 멈추지 않는다(알림·이력과 같은 격리 원칙).
   * 🔴 상한은 붙여넣기 경로와 **같은 상수** 다 — 재투입이 fetch 비용이기 때문이다.
   */
  let reviewedSameUrls: string[] = [];
  try {
    const dnaForReuse = buildProductIdentityDna(product);
    reviewedSameUrls = await listReviewedSameUrls({
      snapshotId,
      originCode: dnaForReuse.brandModelCode ? dnaForReuse.brandModelCode.toUpperCase() : null,
      workspaceId: auth.user.workspaceId,
      limit: MAX_SUPPLIED_CANDIDATE_URLS,
    });
  } catch {
    /* 🔴 이력 조회 실패가 가격확인 자체를 깨뜨리지 않는다. */
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 CORE-2AA — **가격 자격 입력.** 위 재투입과 «범위가 다른» 별개 질의다
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **CPO 가 범위를 고정했다**(2026-10-25) — 「스냅샷 + 후보 URL 한정 ·
   *    URL 전역 SAME 으로 만들지 않습니다」. 그래서 `originCode` 를 **넘기지 않는다**
   *    (위 재투입은 넘긴다 — 그쪽 위험은 fetch 비용뿐이다).
   * 🔴 실패해도 가격확인을 멈추지 않는다 — 빈 집합이면 **오늘 동작 그대로** 다.
   * 🔴 verdict 문자열은 이 라우트로 **올라오지 않는다**(리더가 URL 키만 돌려준다).
   */
  /**
   * 🔵🔵🔵 MI-HUMAN-JUDGMENT-PERSISTENCE-01 — **스냅샷을 넘어 기억한다**(CPO 2026-11-24).
   *
   * 🔴 위 가격 자격 질의(`listSnapshotVerifiedSameKeys`)와 **범위가 다르다** —
   *    이쪽은 **원상품 식별자**(`origin_code`) 축을 쓴다. 🔴 URL 단독 전역은 아니다.
   * 🔴 실패해도 가격확인을 멈추지 않는다 — 빈 집합이면 **오늘 동작 그대로** 다.
   */
  let ceoReuse: CeoJudgmentReuse = { sameKeys: [], differentKeys: [], conflictKeys: [] };
  try {
    const dnaForCeo = buildProductIdentityDna(product);
    ceoReuse = await listCeoJudgmentsForReuse({
      snapshotId,
      originCode: dnaForCeo.brandModelCode ? dnaForCeo.brandModelCode.toUpperCase() : null,
      workspaceId: auth.user.workspaceId,
    });
  } catch {
    /* 🔴 재사용 조회 실패는 «감점» 이 아니다 — 자동 판정 그대로 간다. */
  }

  let verifiedSameKeys: string[] = [];
  try {
    verifiedSameKeys = await listSnapshotVerifiedSameKeys({
      snapshotId,
      workspaceId: auth.user.workspaceId,
    });
  } catch {
    /* 🔴 자격 조회 실패는 «감점» 이 아니다 — 자동 tier 그대로 간다. */
  }

  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 MI-P0-05-A3B(CPO 승인, 2026-12-06) — **저장된 원가를 그대로 재사용하지 않는다.**
   * ════════════════════════════════════════════════════════════════════════════
   *
   * A3 는 **새 추출** 에서 통화 불일치 응답의 가격을 거부한다. 그런데 이 라우트는
   * 추출을 다시 하지 않고 **DB 에 저장된 `canonicalProduct.price`** 를 그대로
   * `runPriceCheck` 에 넘긴다 — 그래서 **이미 오염된 값이 매번 다시 원가가 된다**.
   *
   * 실측(snapshot `680131b2` · 2026-11-10): 저장값이 `270400 EUR` 였고
   * `run-price-check` 의 폴백이 그것을 `ORIGIN_FX` 로 만들어 원가가
   * **407,617,184원**(환율 1507.46)이 됐다. 같은 스냅샷의 `en-de` 관측은 **EUR 135** 다.
   * 🔴 그 값의 통화는 **EUR 로 저장돼 있어** A3 의 불일치 검사를 **통과한다** ⟹
   *    A3 를 배포해도 이 라우트가 그것을 **영구히 재생산** 한다.
   *
   * ── 그래서 무엇을 하는가 ──────────────────────────────────────────────────
   * 🟢 **새 규칙을 만들지 않는다.** 원본가 재확인 owner 는 이미 있다 —
   *    `verifySourcePriceDirect`(comparison-search/index.ts). 그 함수는 로케일을
   *    벗긴 URL 로 조회하므로 **A3 가드를 통과** 하고, 가격이 없으면
   *    `PRICE_UNAVAILABLE` 을 돌려준다. 그 결과만 읽는다.
   * 🔴 임계값·자릿수 판정·통화 추론을 **추가하지 않는다.**
   *
   * ── 확인되지 않으면 그 값을 «원가 근거» 로 쓰지 않는다 ────────────────────
   * 🔴🔴 **금액·통화를 0 으로 바꾸지 않는다**(MI-P0-05-A3B-R1 · CPO 결정 2026-12-06).
   *    `run-price-check` 의 자격 게이트(`originalPriceAmount > 0 && originalCurrency`)가
   *    `ORIGIN_FX` **그리고** `KR_MARKET`·`MARKET_PROBE` 블록을 **함께** 지배한다 ⟹
   *    0 을 넘기면 **그 상품의 시장 관측이 전부 사라진다**(1차 구현의 부작용 · 불수용).
   * 🟢 그래서 금액·통화는 **그대로** 넘기고 `skipOriginFxObservation` 로
   *    **ORIGIN_FX 생성만** 막는다 ⟹ 원가는 **UNKNOWN** · 시장 관측은 **정상 수집**.
   *    🟢 CPO 문장 그대로 — 「독립적으로 수집 가능한 시장 관측까지 중단해서는 안 된다」.
   *
   * ── 비-Shopify 는 한 글자도 바뀌지 않는다 ─────────────────────────────────
   * 🟢 `verifySourcePriceDirect` 는 `extractShopifyHandle` 이 null 이면 **HTTP 0** 으로
   *    `NOT_APPLICABLE` 을 돌려준다 ⟹ 그때는 저장값을 그대로 쓰고 플래그도 **끈다**.
   * 🔴 DB 전수 192건의 비-Shopify 폴백(smallable 124 · tennis-warehouse 27 등)은
   *    **그 경로를 타므로 영향이 없다.**
   */
  const storedPrice = { amount: product.price.value.amount, currency: product.price.value.currency };
  const originVerification = await verifySourcePriceDirect(product.sourceUrl).catch(() => ({
    status: "PRICE_UNAVAILABLE" as const,
    price: null,
    regularPrice: null,
  }));
  /**
   * 🟢 금액·통화는 **확인된 값** 또는 **저장값** 이다 — 0 이 되는 경로가 없다.
   * 🔴 원가 자격은 금액이 아니라 **플래그** 가 가른다(아래 `skipOriginFxObservation`).
   */
  const originPriceInput =
    originVerification.status === "VERIFIED_CURRENT" && originVerification.price
      ? { amount: originVerification.price.amount, currency: originVerification.price.currency }
      : storedPrice;
  /** 🔴 원본가를 **확인하지 못했을 때만** ORIGIN_FX 를 막는다(`NOT_APPLICABLE` 은 기존 동작). */
  const skipOriginFxObservation = originVerification.status === "PRICE_UNAVAILABLE";
  /** 🔵 MI-ORIGIN-VERIFY-LOCALE — 경로별 검증 기록(요청 URL · 시장 · 통화 · 가격 · 채택). 비밀값 0. */
  if ("attempts" in originVerification && originVerification.attempts?.length) {
    console.log(`[ORIGIN-VERIFY] ${JSON.stringify({ status: originVerification.status, attempts: originVerification.attempts })}`);
  }
  if (skipOriginFxObservation) {
    /** 🔵 거부 사유와 빈도만 남긴다 — 🔴 가격 원문·전체 URL·상품명은 적지 않는다. */
    let host = "(unparsed)";
    try {
      host = new URL(product.sourceUrl).hostname;
    } catch {
      /* 🔴 못 파싱해도 사유는 남긴다. */
    }
    console.warn(
      `[ORIGIN-FX-STORED-PRICE-REJECTED] ${JSON.stringify({
        host,
        storedCurrency: storedPrice.currency,
        reason: "SOURCE_PRICE_NOT_VERIFIED",
        stage: "PRICE_HISTORY_CHECK",
        originFxSkipped: true,
        /** 🟢 시장 관측은 **멈추지 않는다** — 그 사실을 로그에도 적는다. */
        marketObservationsKept: true,
      })}`,
    );
  }

  const result = await runPriceCheck({
    snapshotId,
    sourceUrl: product.sourceUrl,
    originalPriceAmount: originPriceInput.amount,
    originalCurrency: originPriceInput.currency,
    sourceMarketCountry: product.sourceMarketCountry ?? null,
    skipOriginFxObservation,
  });

  let domesticShop;
  try {
    domesticShop = await runDomesticPriceCheck({
      snapshotId,
      // GLOBAL-MARKET ③-2 — 이 판매자가 켜 둔 편집샵만 검색한다.
      workspaceId: auth.user.workspaceId,
      dna: buildProductIdentityDna(product),
      description: product.description.value || undefined,
      // TTAEJYO 2.0 — 이 상품 카테고리에 맞는 편집샵만 뒤진다. 스냅샷을 통째로
      // 갖고 있는 경로라 breadcrumb/권장연령까지 근거로 쓸 수 있다(검색 라우트는
      // 그 둘이 없어 더 자주 null이 된다 — 판정 함수는 둘이 같은 것을 쓴다).
      //
      // MARKET-CATEGORY-1(CEO 확정, 2026-09-15) — 셀러가 상품 검색 시작 시 고른
      // 카테고리가 스냅샷에 남아 있으면 그것이 이긴다. "지금 확인"이 첫 조사와
      // **같은 사이트 집합**을 뒤지게 하는 자리다 — 여기가 자동 추정으로 되돌아가면
      // 같은 상품의 1차 조사와 재확인이 서로 다른 곳을 뒤진 결과를 나란히 보여준다.
      categoryScopes: resolveMarketCategoryScopes(product, snapshot.workspace.marketCategoryProfileId),
      /** 🔴 WU-024 — 안 보내면 `undefined` 이고 그 경로는 **한 줄도 돌지 않는다**(기존 동작). */
      candidateUrls,
      /** 🔴 WU-132 ⑥ — 비어 있으면 그 경로도 **한 줄도 돌지 않는다**(기존 동작 유지). */
      reviewedSameUrls: reviewedSameUrls.length > 0 ? reviewedSameUrls : undefined,
      /**
       * 🔴🔴 CORE-2AA — **가격 자격만** 넘긴다(발견 입력과 다른 칸 · 다른 범위).
       *    비어 있으면 `priceTierFromLink` 산출 그대로다 ⟹ 기존 국내 수집 결과 불변.
       */
      verifiedSameUrlKeys: verifiedSameKeys.length > 0 ? verifiedSameKeys : undefined,
      /** 🔵 CEO 확정 재사용 — 🔴 **분류·노출 축** 이다(가격 자격 식 불변). */
      ceoSameUrlKeys: ceoReuse.sameKeys.length > 0 ? ceoReuse.sameKeys : undefined,
      ceoDifferentUrlKeys: ceoReuse.differentKeys.length > 0 ? ceoReuse.differentKeys : undefined,
      /**
       * 🔴🔴 CORE-2R-4 STEP 2 — **여기서만 켠다.** 셀러가 「지금 확인 / 🔄 다시 분석」을
       *    누른 경로다. 🔴 일괄 cron(`trigger-domestic-price-check`)은 **켜지 않는다** —
       *    그쪽은 전 상품을 매일 돌아 사이트당 HTTP 가 상품 수만큼 곱해진다.
       */
      domesticListingHop: true,
      /**
       * 🟢🟢🟢 SEARCH-PROVIDER-07 — **여기서만 켠다.** 「지금 확인 / 🔄 다시 분석」 경로다.
       *    🔴 일괄 cron(`trigger-domestic-price-check`)은 **켜지 않는다** — 이 경로는
       *       **외부에 과금** 되고(검색 1회당) 전 상품을 매일 돌면 상품 수만큼 곱해진다.
       *    🔴 상품당 **정확히 1회** 다 — 재시도도 2차 질의도 없다(CPO 계약).
       */
      webSearch: paidWebSearchAllowed,
    });
  } catch (error) {
    domesticShop = {
      linksCreatedOrUpdated: 0,
      pricesRecorded: 0,
      sourceErrors: [error instanceof Error ? error.message : "국내 가격비교 확인 실패"],
    };
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-FUNNEL-PERSIST-01 — **생산자 × 시장 funnel 을 «한 번» 계산한다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **왜 이 자리로 올라왔나 — 계측이 거짓 블로커를 만들었다.**
   * ```
   * `candidate_reviews` 는 **세 생산자만** 받는다(OVERSEAS_AUTO · GEMINI · SELLER_URL).
   * 🔴 국내 후보를 «실제로 만드는» 둘(WEB_SEARCH · DOMESTIC_LISTING)은 079 의
   *    `source` CHECK 가 금지해서 그 표에 **들어갈 수 없다**(아래 `seen` 주석).
   * ⟹ 그 표를 전수로 세면 🇰🇷 는 **구조적으로 0 에 가깝게** 나온다.
   * 🔴 실제로 2026-11-05 전수가 「국내 후보 총 1행」을 냈고 그것이
   *    **「국내 공급이 비어 있다」는 블로커 판정** 으로 올라갔다. 🔴 그 판정의 근거는
   *    제품 사실이 아니라 **계측의 맹점** 이다(헌장 §5-B 「측정불가 ≠ 0」 그 자리).
   * ```
   * 🟢 그래서 **이미 있는 관측 칸**(`workspace.searchRun` · jsonb · migration 0)에
   *    생산자 × 시장 funnel 을 같이 남긴다. 🔴 **schema 0 · 새 표 0 · 새 enum 0.**
   * 🔴 그리고 **같은 값을 두 번 계산하지 않는다** — 아래 `[C06R-*]` 로그가 쓰던
   *    `PRODUCERS`/`all`/`cut` 을 여기로 올려 **저장과 로그가 한 산출을 공유** 한다.
   *    (로그만 있던 때는 Vercel 보존 창 밖에서 그 숫자가 사라졌다 — 실측 24시간에 1건.)
   *
   * 🔴 **관측 전용** — 판정 0 · 가격 0 · 응답 0 · UI 0 · Search 0 · Identity 0.
   * 🔴 `market` 은 운영 `classifyCandidateMarket` 산출을 **그대로** 쓴다(복제 0).
   */
  const PRODUCERS: ReadonlyArray<
    readonly [string, readonly GeminiTransientEvidence[] | null | undefined]
  > = [
    ["WEB_SEARCH", domesticShop.webSearchEvidence],
    ["DOMESTIC_LISTING", domesticShop.domesticListingEvidence],
    ["OVERSEAS_AUTO", domesticShop.overseasAutoEvidence],
    ["SELLER_URL", domesticShop.urlCandidateEvidence],
    ["GEMINI", domesticShop.geminiEvidence],
    ["REVIEWED_SAME", domesticShop.reviewedSameEvidence],
  ];
  const all: Array<{ p: string; e: GeminiTransientEvidence }> = [];
  for (const [p, arr] of PRODUCERS) for (const e of arr ?? []) all.push({ p, e });
  /** 🔴 시장 한 칸의 단계표 — 「후보 있음」과 「SAME/PRESUMED + 가격」을 **뭉치지 않는다**. */
  const cut = (m: string): Record<string, number> => {
    const rows = all.filter(({ e }) => e.market === m);
    const same = rows.filter(({ e }) => e.crossSellerVerdict === "SAME");
    const presumed = rows.filter(({ e }) => e.crossSellerVerdict === "PRESUMED_SAME");
    return {
      candidates: rows.length,
      SAME: same.length,
      PRESUMED_SAME: presumed.length,
      SIMILAR: rows.filter(({ e }) => e.crossSellerVerdict === "SIMILAR").length,
      CONFLICT: rows.filter(({ e }) => e.crossSellerVerdict === "CONFLICT").length,
      withPrice: rows.filter(({ e }) => e.priceAmount != null).length,
      sameOrPresumedWithPrice: same
        .concat(presumed)
        .filter(({ e }) => e.priceAmount != null).length,
    };
  };
  /**
   * 🔴 생산자 × 시장 교차 — 「국내가 **어느 생산자** 에서 왔나」를 가른다.
   *    이것이 없으면 「국내 1건」을 보고도 WEB_SEARCH 인지 목록 hop 인지 알 수 없다.
   */
  const producerMarketCut = (
    arr: readonly GeminiTransientEvidence[] | null | undefined,
  ): Record<string, number> => {
    const xs = arr ?? [];
    return {
      KR: xs.filter((e) => e.market === "KR").length,
      OVERSEAS: xs.filter((e) => e.market === "OVERSEAS").length,
      UNKNOWN_MARKET: xs.filter((e) => e.market !== "KR" && e.market !== "OVERSEAS").length,
    };
  };

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 SEARCH-RUN-OBSERVABILITY-02 — **실행 관측값을 스냅샷에 남긴다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 그 전까지 이 값은 **응답과 Vercel tail 로그에만** 살았다 ⟹ 로그 창이 지나가면
   *    「Search 가 왜 실패했는가」를 **사람에게 재실행시켜야** 확인할 수 있었다.
   *
   * 🔴 **상품 사실이 아니다** — `workspace.searchRun` 은 「마지막 분석 실행의 Search
   *    실행 관측값」이다(CPO 확정). 🔴 `canonicalProduct` 등 다른 칸은 건드리지 않는다.
   * 🔴🔴 **보안** — 토큰·Authorization·cookie·URL·response body·오류 message 전문을
   *    **싣지 않는다.** 아래 칸은 전부 `web-search-pool` 이 이미 안전하게 정규화한 값이다.
   * 🔴 **fail-soft** — 저장이 실패해도 분석 결과를 죽이지 않는다(await 하되 throw 0).
   */
  try {
    const shop = domesticShop as Record<string, unknown>;
    const m = (shop.webSearchMetrics ?? null) as Record<string, unknown> | null;
    const count = (key: string): number =>
      Array.isArray(shop[key]) ? (shop[key] as unknown[]).length : 0;
    await saveSnapshotSearchRun(snapshotId, auth.user.workspaceId, {
      at: new Date().toISOString(),
      /** 🔵 SPRINT 12 — 검색을 안 돌린 이유(새 기록부터 · 과거 기록 소급 0). */
      searchSkipReason: resolveSearchSkipReason({
        paidWebSearchAllowed,
        poolSkipped: (m as { skipped?: string | null } | null)?.skipped ?? null,
      }),
      search: m
        ? {
            /**
             * ════════════════════════════════════════════════════════════════
             * 🔵🔵🔵 SPRINT4-GATE-01 — **보낸 질의 «원문» 을 같이 남긴다**
             * ════════════════════════════════════════════════════════════════
             *
             * 🔴 **왜** — 저장된 관측값에 **질의가 없어서**, 「운영이 실제로 무슨
             *    질의를 보냈는가」를 확인하려면 **Vercel tail 로그 창(1시간)** 안에
             *    들어가야 했다. 그 창이 지나가면 **사람에게 재실행을 요구** 하게 된다
             *    — SEARCH-RUN-OBSERVABILITY-02 가 없애려고 만든 그 루프다.
             *    실측: Gate C1 에서 질의를 증명할 수 있는 운영 실행이 **24시간에 1건**
             *    뿐이었다(로그 보존 한계). 🟢 이 칸 하나로 그 증명이 영속된다.
             * 🔴🔴 **보안** — 이 문자열은 `web-search-pool` 이 만든 질의이고
             *    **토큰이 들어갈 자리가 없다**(토큰은 URL 에만 실리고 이 칸에 오지 않는다).
             *    🔴 그래서 「URL·본문·message 를 싣지 않는다」는 계약은 **그대로** 다.
             */
            query: m.query ?? null,
            searches: m.searches ?? null,
            pages: m.pagesReturned ?? null,
            perPage: m.organicPerPage ?? null,
            organic: m.organicResults ?? null,
            failed: m.failed ?? null,
            errorName: m.errorName ?? null,
            errorStatus: m.errorStatus ?? null,
            errorCode: m.errorCode ?? null,
            timeout: m.timeout ?? null,
            /** 🔵 E-2 — 소요 시간 · 부분 회수 · 실행 상태(이름만). 토큰 자리 없음. */
            elapsedMs: m.elapsedMs ?? null,
            partial: m.partial ?? null,
            runStatus: m.runStatus ?? null,
          }
        : null,
      /**
       * 🟢 **공급원별 후보 수** — 「국내가 WEB_SEARCH 였나 등록부였나」를 가른다.
       * 🔴🔴 MI-FUNNEL-PERSIST-01 — **여섯 전수** 다. 넷만 적던 때는 `SELLER_URL`/
       *    `REVIEWED_SAME` 이 낸 후보가 관측값에서 **사라져** 합이 맞지 않았다.
       */
      producers: {
        WEB_SEARCH: count("webSearchEvidence"),
        OVERSEAS_AUTO: count("overseasAutoEvidence"),
        DOMESTIC_LISTING: count("domesticListingEvidence"),
        GEMINI: count("geminiEvidence"),
        SELLER_URL: count("urlCandidateEvidence"),
        REVIEWED_SAME: count("reviewedSameEvidence"),
      },
      /** 🔴 판정 전 탈락 — 「후보가 없었다」와 「만들었는데 버렸다」를 가른다. */
      weakDropped: count("weakCandidateEvidence"),
      /**
       * 🔵🔵 MI-FUNNEL-PERSIST-01 — **국내/해외/미확정 단계표를 영속화한다.**
       * 🔴 「국내도 해외도 아님」을 **0 으로 뭉개지 않는다**(`UNKNOWN_MARKET`).
       */
      funnel: {
        KR: cut("KR"),
        OVERSEAS: cut("OVERSEAS"),
        UNKNOWN_MARKET: cut("UNKNOWN"),
      },
      /** 🔴 생산자 × 시장 — 국내 후보의 **출처** 가 여기서만 보인다. */
      producerMarkets: Object.fromEntries(
        PRODUCERS.map(([p, arr]) => [p, producerMarketCut(arr)]),
      ),
      /**
       * ════════════════════════════════════════════════════════════════════════
       * 🔵🔵🔵 STEP1-POOL-METRICS — **후보 «수집» 단계표를 영속화한다**(CPO 승인 2026-12-06)
       * ════════════════════════════════════════════════════════════════════════
       *
       * 🔴🔴 **왜 필요한가**(실측) — AI Search 성공 실행 37건이 organic **205** 를 냈는데
       *    `WEB_SEARCH` 후보 등록은 **65** 였다. 단순 차이 **140**. 그런데 그 140 이
       *    ⒜ 이미 다른 생산자가 확보한 중복(`ALREADY_CANDIDATE`)인지 ⒝ 상품 페이지가
       *    아니어서 올바르게 걸린 것(상품 페이지 아님)인지 ⒞ 진짜 손실인지
       *    **사후에 알 방법이 없었다** — 단계별 수치가 메모리에만 있고 DB 에 없었다.
       *
       * 🔴🔴 **`weakDropped` 와 섞지 않는다.** 그 칸은 **MI 판정 «뒤»** 의 DROPPED 이고
       *    이 블록은 **판정 «전» 수집** 이다. 합산하면 「후보 손실」이 두 배로 보인다.
       *
       * ── 🔴 저장하지 않는 것 ──────────────────────────────────────────────────
       * ```
       * ❌ URL 원문 — `dropped[]`·`notFetchedOverLimit[]` 의 문자열을 **싣지 않는다**
       *    (CPO §4-3 · DB 용량과 개인정보 통제) ⟹ **건수만** 센다
       * ❌ 새 테이블 · 새 DB 호출 — 이 `saveSnapshotSearchRun` **한 번** 안에 들어간다
       * ❌ 추가 HTTP — 값은 전부 **이미 계산돼 있던** 것이다
       * ```
       *
       * 🔴 과거 호환 — 이 칸이 없는 `searchRun` 은 그대로 유효하다(읽는 쪽이 옵셔널로 본다).
       *    그래서 **스키마 버전 `v`** 를 같이 적는다 — 「계측이 없었다」와 「0 이었다」를 가른다.
       */
      candidatePool: candidatePoolStats(shop),
      /**
       * 🔵 ACCESS-STATE(CPO 2026-12-27 · C) — 보안 확인으로 검색하지 못한 국내 판매처 «이름» 만 남긴다
       *    (URL·본문 0). 🔴 「후보 없음」과 가르기 위한 칸이다 — 화면이 「확인하지 못했다」고 말한다.
       */
      domesticAccess: {
        blockedShops: Array.isArray(shop.accessBlockedShops) ? (shop.accessBlockedShops as string[]).slice(0, 20) : [],
      },
    });
  } catch {
    /** 🔴 관측 저장 실패가 분석을 죽이지 않는다. */
  }

  // N-4.18-K STEP K-2/K-4/K-9(대표님 지시, 2026-08-26: "알림을 만들기 위해
  // 다시 전체 검색하지 않는다", "같은 상태가 유지되는 동안은 최초 1회만") —
  // 이 라우트(수동 "지금 확인" 또는 daily cron)가 실제로 가격을 재조회한
  // 시점에만 알림을 갱신한다. 새 검색을 추가로 하지 않고, 방금 계산한
  // computeMarketIntelligence()의 sellerAction/변화값을 그대로 재사용한다.
  // price_alerts 테이블이 아직 없으면(마이그레이션 039 미실행) openAlertIfNotActive/
  // resolveAlertsNotIn이 조용히 no-op이므로 이 블록이 실패해도 위 result는
  // 그대로 반환된다.
  /**
   * 🔴🔴 WU-049 — **MI 가 낸 해외 참고가격을 응답에 싣는다.**
   *
   * 지금까지 `intelligence` 는 `computeMarketAlert` 를 부르는 데만 쓰이고 **버려졌다**.
   * 그래서 MI 가 이미 계산한 `candidateOverseasPrice` 를 화면이 **영원히 볼 수 없었다**
   * (WU-049 추적: GET 경로는 transient 를 안 넘겨 항상 비어 있다).
   *
   * 🟢 **새로 계산하지 않는다** — 이미 만든 값을 한 칸 더 내보낼 뿐이다.
   * 🔴 국내 최저가·판매판정·등록 payload 는 한 글자도 건드리지 않는다.
   */
  let intelligence: Awaited<ReturnType<typeof computeMarketIntelligence>> = null;
  try {
    /* 🔴 MI-GEMINI-009 — 방금 돈 Gemini 판정 근거를 **런타임으로** 넘긴다.
     *    저장하지 않았으므로 DB 에서는 읽을 수 없다(§5). 🔴 아래 계산에 영향이
     *    없는 별도 칸으로만 실린다 — Gemini 가 기존 판정을 바꾸지 않는다. */
    /**
     * ══════════════════════════════════════════════════════════════════════
     * 🔴🔴 WU-039 — **직접 공급한 URL 후보도 같은 자리로 넘긴다.**
     * ══════════════════════════════════════════════════════════════════════
     *
     * WU-024 가 transient 싱크를 **둘로 갈랐는데**(`geminiEvidence` ↔
     * `urlCandidateEvidence` — 화면이 「웹 검색」과 「직접 입력」을 구분해야 해서),
     * 여기서는 **`geminiEvidence` 만** 넘기고 있었다. 그래서 직접 입력한 후보는
     * SAME 이고 가격이 `VERIFIED_CURRENT` 여도 **가격비교에 영원히 들어가지
     * 못했다**(WU-038 실측: 입력 5 → MI SAME 4 → VERIFIED 3 → 가격비교 **0**).
     *
     * 🟢 **저장은 하지 않는다.** `market-intelligence.ts:239` 가 받는 것은
     *    런타임 배열이고 `price_observations`/`domestic_product_links` 에
     *    쓰지 않는다 — Registry 도 `source_id` FK 도 건드리지 않는다.
     * 🟢 **환산도 하지 않는다.** `market !== "KR"` 이면 해외 축(`overseasEvidence`)
     *    으로 가고 통화별로만 모인다(WU-020 §2).
     * 🟢 **미검증 가격은 들어가지 못한다.** `priceKrw` 는
     *    `priceStatus === "VERIFIED_CURRENT" && currency === "KRW"` 일 때만 채워지고
     *    (run-domestic-price-check.ts), null 이면 `droppedNoPrice` 로 빠진다.
     *
     * 🔴 **응답의 두 배열은 그대로 둔다** — 화면의 출처 구분(WU-028)을 깨지 않는다.
     *    합치는 것은 **MI 입력 한 곳** 뿐이다.
     */
    /**
     * 🔴🔴 WU-130 — **해외 자동검색 후보도 같은 자리로 넘긴다.**
     *
     * 그 후보들은 지금까지 화면(`/api/comparison/search`)에서만 살아서 MI 의 해외 금액
     * 집계(`candidateOverseasPrice`)에 **한 번도 들어가지 못했다** — 「🧾 해외 동일상품
     * 참고가격」이 셀러가 URL 을 붙여넣을 때만 채워진 이유다.
     *
     * 🟢 **저장 0 · 환산 0 · 새 계산 0** — 위 두 배열과 완전히 같은 성질이다
     *    (`market !== "KR"` 이면 해외 축으로 가고 통화별로만 모인다 · WU-020 §2).
     * 🔴 **응답의 세 배열은 그대로 둔다** — 화면의 출처 구분(WU-028)을 깨지 않는다.
     *    합치는 것은 **MI 입력 한 곳** 뿐이다.
     */
    /**
     * 🔴🔴 WU-132 — **재투입 후보도 같은 자리로 넘긴다.** 그러지 않으면 이전에
     *    동일상품으로 확인한 판매처의 가격이 집계에 **영원히 못 들어간다** —
     *    그것이 이 재투입의 목적이다. 🟢 저장 0 · 환산 0 · 새 계산 0(위 셋과 동일).
     */
    /**
     * 🔴🔴 CORE-2R-4 — **국내 목록 탐색 후보도 같은 자리로 넘긴다.** 그러지 않으면
     *    우리가 직접 찾아낸 국내 판매처의 가격이 집계에 **영원히 못 들어간다** —
     *    그것이 이 생산자의 목적이다. 🟢 저장 0 · 환산 0 · 새 계산 0(위 넷과 동일).
     */
    const transientEvidence =
      domesticShop.geminiEvidence ||
      domesticShop.urlCandidateEvidence ||
      domesticShop.overseasAutoEvidence ||
      domesticShop.reviewedSameEvidence ||
      domesticShop.domesticListingEvidence ||
      /**
       * 🟢🟢 SEARCH-PROVIDER-07 — **웹 검색 후보도 같은 자리로 넘긴다.** 그러지 않으면
       *    유료 검색으로 찾아낸 판매처의 가격이 집계에 **영원히 못 들어간다** —
       *    그것이 이 생산자의 목적이다. 🟢 저장 0 · 환산 0 · 새 계산 0(위 다섯과 동일).
       */
      domesticShop.webSearchEvidence
        ? [
            ...(domesticShop.geminiEvidence ?? []),
            ...(domesticShop.urlCandidateEvidence ?? []),
            ...(domesticShop.overseasAutoEvidence ?? []),
            ...(domesticShop.reviewedSameEvidence ?? []),
            ...(domesticShop.domesticListingEvidence ?? []),
            ...(domesticShop.webSearchEvidence ?? []),
          ]
        : null;
    /**
     * 🔵 SPRINT 17 — 저장된 재고 근거만 미리 읽는다(후보 복원이 아니다 · 분모·응답 모양 불변).
     *    실패하면 빈 맵 — 저장 근거 없이 분석은 그대로 돈다.
     */
    const savedStockRecords = await listSnapshotCandidateReviews({ snapshotId, workspaceId: auth.user.workspaceId })
      .then((rows) => new Map(rows.flatMap((r) => (r.stockEvidence ? [[reviewKey(r.candidateUrl), r.stockEvidence] as const] : []))))
      .catch(() => new Map());
    intelligence = await computeMarketIntelligence(
      snapshotId,
      auth.user.workspaceId,
      transientEvidence,
      /**
       * 🔵 KIDS MI SPRINT 16 — 해외 SAME 재고 확인(Shopify `.js` · 후보당 1회 · 재시도 0).
       * 🔴 이 POST 한 곳에서만 넘긴다 — GET 재진입은 네트워크를 만들지 않는다.
       */
      { overseasStockProbe: (url, sizes, observedAt) => fetchShopifyJsStock(url, sizes, observedAt), savedStockRecords },
    );
    if (intelligence) {
      const alert = computeMarketAlert({
        sellerAction: intelligence.sellerAction,
        domesticChange: intelligence._alertInputs.domesticChange,
        originChange: intelligence._alertInputs.originChange,
      });
      const stillActive: AlertCategory[] = alert ? [alert.category] : [];
      if (alert) {
        await openAlertIfNotActive({
          snapshotId,
          category: alert.category,
          severity: alert.severity,
          title: alert.title,
          detail: alert.detail,
        });
      }
      await resolveAlertsNotIn(snapshotId, stillActive);
    }
  } catch {
    // 알림 갱신 실패가 가격 확인 자체의 성공/실패를 뒤집지 않는다(PART U 원칙).
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴 WU-131 — **이번에 본 후보를 「검토 이력」으로 남긴다.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 지금까지 후보는 transient 라 **검색이 끝나면 사라졌다** — 다음 조회에 다시
   * 걸리지 않으면 셀러가 이전에 본 후보를 **영영 다시 볼 수 없었다**(WU-131 §2 ⒞).
   *
   * 🟢 **`domestic_product_links` 에 쓰지 않는다** — 그 표는 가격·판정 경로이고
   *    일시 샵 가드가 여전히 막는다. 여기는 **별 표**(`candidate_reviews`)다.
   * 🔴 **사람 판단을 건드리지 않는다** — `recordSeenCandidates` 는 `human_verdict` 를
   *    쓰지 않으므로 이미 판단한 후보가 재조회로 **초기화되지 않는다**.
   * 🔴 실패해도 가격확인 결과를 뒤집지 않는다(알림 갱신과 같은 격리 원칙).
   * 🔴 가격은 **표시용** 으로만 실린다 — 집계·판정·alert 에 들어가지 않는다.
   */
  /**
   * 🔴🔴 WU-132 — **`reviewedSameEvidence` 는 여기에 «넣지 않는다».**
   *
   * 이유가 둘이고 둘 다 데이터 사실이다:
   * ```
   * ⒜ 그 행은 **이미 이 표에 있다** — 재투입 URL 의 출처가 바로 이 표다.
   * ⒝ 🔴 `source` check constraint 에 `REVIEWED_SAME` 이 **없다**(079 migration).
   *    기존 값(SELLER_URL 등)으로 적으면 upsert 가 그 행의 **원래 출처를 덮어쓴다** —
   *    「이 후보가 어디서 처음 왔는가」가 영구히 사라진다.
   * ```
   * 🔴 그래서 **쓰지 않는다**(새 enum 값 추가 = migration 이고 이번 범위 밖이다).
   * 🟢 화면에서 잃는 것은 없다 — 그 후보는 이번 조회의 「🔁 이전 확인 후보」 구역에
   *    **새 판정과 함께** 서고, 📚 이력 구역에도 그 행이 그대로 있다.
   */
  /**
   * 🔵🔵 CORE-2R-4 — **[2026-11-06 정정] `domesticListingEvidence` 는 이제 «넣는다».**
   *
   * 🔴 전까지 넣지 않은 이유는 079 `source` check constraint 가 다섯 값뿐이고
   *    `DOMESTIC_LISTING` 이 **없었기** 때문이다(기존 값으로 적으면 「이 후보가 어디서
   *    처음 왔는가」가 영구히 거짓이 된다 — upsert 가 덮는다).
   * 🟢 **migration 082 가 그 둘을 승인했다**(CPO 안 ⓒ) ⟹ 아래 `seen` 이 **자기 이름으로**
   *    적는다. 🔴 `REVIEWED_SAME` 은 여전히 승인 밖이다(위 WU-132 주석 그대로 유효).
   */
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 CORE-E2E-CLOSE-06R — **최초 분석 1회를 Production 에서 «잴 수 있게» 한다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 CPO §6 의 표(Search → Crawl → Evidence → SAME/PRESUMED → Price · **국내/해외
   *    분리**)를 현재 배포 코드로는 **절반만** 채울 수 있다:
   * ```
   * 🟢 [SP07-websearch] query·searches·organic·skipped   🟢 [SP07-pool] supplied·usable
   * 🟢 [CORE-2R4-listing] 국내 목록 hop                   🟢 [WU-130-overseas] 해외 등록부
   * 🔴 **국내/해외 분리 없음**(pool 로그에 `market` 칸 0)
   * 🔴 **SAME/PRESUMED 분포 없음**(`[MI-REAL-12]` 는 **DROPPED 만** 찍는다)
   * 🔴 **가격 확인 수 없음**
   * ```
   * 🔵🔵 **[2026-11-06 정정] DB 로 보완할 수 «있게» 됐다** — 그때는 아래 `seen` 이
   *    **세 생산자만** 담았고(`webSearchEvidence`·`domesticListingEvidence` 가 빠져 있었다)
   *    079 `source` CHECK 가 그 값을 금지했다. 🟢 **migration 082** 가 그 둘을 승인해
   *    이제 `seen` 이 **다섯** 을 담는다 ⟹ 국내 후보의 URL·제목·판정이 **영속된다**.
   * 🔴 아래 로그 블록은 **그대로 둔다** — 영속은 「승인된 후보 행」이고, 이 로그는
   *    `weakCandidateEvidence`·탈락 단계까지 포함한 **funnel 관측** 이라 범위가 다르다.
   *
   * 🟢 그래서 **읽기 전용 로그 한 블록** 만 더한다 — 제품 동작 **0**:
   *    판정 0 · 가격 0 · 저장 0 · 응답 0 · UI 0 · Search 0 · Identity 0 · schema 0.
   * 🔴 내부 토큰은 **서버 로그** 에만 쓴다 — 금지 대상은 Production **UI** 다.
   * 🔴 계측이 실패해도 **등록/가격 경로를 깨뜨리지 않는다**(try 로 감싼다).
   */
  try {
    /* eslint-disable no-console */
    /**
     * 🔴🔴 MI-FUNNEL-PERSIST-01 — `PRODUCERS`/`all`/`cut` 은 **위로 올라갔다**.
     *    같은 산출을 저장(`workspace.searchRun.funnel`)과 로그가 **공유** 한다 —
     *    두 벌로 계산하면 둘이 갈라지고 어느 쪽이 사실인지 알 수 없게 된다.
     */
    /** 🔴 생산자별 건수 — 뭉쳐 적으면 어느 축이 끊겼는지 알 수 없다. */
    console.log(
      `[C06R-producers] ${JSON.stringify({
        snapshot: snapshotId,
        byProducer: Object.fromEntries(PRODUCERS.map(([p, a]) => [p, (a ?? []).length])),
        weakDropped: (domesticShop.weakCandidateEvidence ?? []).length,
      })}`,
    );
    console.log(
      `[C06R-funnel] ${JSON.stringify({
        snapshot: snapshotId,
        KR: cut("KR"),
        OVERSEAS: cut("OVERSEAS"),
        UNKNOWN_MARKET: cut("UNKNOWN"),
      })}`,
    );
    /** 🔴 한 줄씩 — 어느 후보가 어느 칸에서 멈췄는지 **뭉치지 않는다**. */
    for (const { p, e } of all) {
      console.log(
        `[C06R-row] ${String(e.market)} | ${e.domain} | ${p} | v=${String(e.crossSellerVerdict)}` +
          ` | truth=${String(e.matchTruth)} | tier=${String(e.priceTier)}` +
          ` | ${String(e.priceAmount ?? "-")} ${String(e.priceCurrency ?? "")}` +
          ` | ${String(e.priceStatus)} | blk=${JSON.stringify(e.crossSellerBlockers)}`,
      );
    }
    /* eslint-enable no-console */
  } catch {
    /* 🔴 계측 실패가 등록/가격 경로를 깨뜨리지 않는다 — 읽기 전용 블록이다. */
  }

  try {
    const dna = buildProductIdentityDna(product);
    /**
     * 🔵🔵 **migration 082 가 국내 둘을 열었다**(CPO 승인 2026-11-06 안 ⓒ).
     *
     * 🔴 전까지 국내 생산자는 **돌고 있었는데 행이 버려졌다** — 079 `source` CHECK 가
     *    `WEB_SEARCH`·`DOMESTIC_LISTING` 을 담지 못하고, `workspace.searchRun` 은
     *    **집계만** 담았다(URL·제목을 싣는 것은 O-1 보안 계약이 금지한다).
     *    ⟹ 「국내 후보가 없다」도 「국내 검색이 안 돈다」도 **사실이 아니었다**.
     * 🔴 **출처를 위장하지 않는다** — 각 배열은 **자기 이름으로만** 적는다. 기존 값으로
     *    적으면 upsert 가 그 후보의 「어디서 처음 왔는가」를 **영구히 덮는다**.
     * 🔴 `reviewedSameEvidence` 는 **넣지 않는다** — 082 가 승인하지 않았고, 그 후보의
     *    행은 **이미 이 표에 있다**(재투입 URL 의 출처가 바로 이 표다).
     * 🟢 O-1 은 **그대로** 다 — `searchRun` 에는 여전히 숫자만 남는다.
     */
    const seen = [
      ...(domesticShop.webSearchEvidence ?? []).map((e: GeminiTransientEvidence) => ({ e, source: "WEB_SEARCH" as const })),
      ...(domesticShop.domesticListingEvidence ?? []).map((e: GeminiTransientEvidence) => ({ e, source: "DOMESTIC_LISTING" as const })),
      ...(domesticShop.overseasAutoEvidence ?? []).map((e: GeminiTransientEvidence) => ({ e, source: "OVERSEAS_AUTO" as const })),
      ...(domesticShop.geminiEvidence ?? []).map((e: GeminiTransientEvidence) => ({ e, source: "GEMINI" as const })),
      ...(domesticShop.urlCandidateEvidence ?? []).map((e: GeminiTransientEvidence) => ({ e, source: "SELLER_URL" as const })),
    ];
    if (seen.length > 0) {
      await recordSeenCandidates({
        snapshotId,
        originCode: dna.brandModelCode ? dna.brandModelCode.toUpperCase() : null,
        workspaceId: auth.user.workspaceId,
        candidates: seen.map(({ e, source }) => ({
          candidateUrl: e.discoveredUrl,
          candidateDomain: e.domain,
          candidateTitle: e.title,
          priceAmount: e.priceAmount,
          priceCurrency: e.priceCurrency,
          market: e.market,
          /** 🟢 MI 산출을 **그대로** 보관한다 — 가공하지 않는다. */
          systemVerdict: e.crossSellerVerdict,
          matchTruth: e.matchTruth,
          priceTier: e.priceTier,
          blockers: [...e.crossSellerBlockers, ...e.crossSellerConflicts],
          /**
           * 🔵🔵 CANDIDATE-UX-REFINE-04 B — **재진입 복원용 세 칸**(migration 081).
           * 🔴 지어내지 않는다 — 운영 evidence 가 든 값을 **그대로** 옮긴다.
           * 🔴 `matchReasons` 는 **보관 전용** 이다(셀러 카드엔 안 나간다 · `-02`/`-03`) —
           *    `isModelCodeOnlyReference` 게이트 입력이라 없으면 재진입에서
           *    「🟡 품번 충돌 · 참고」 군이 사라진다.
           */
          priceStatus: e.priceStatus,
          soldOut: e.soldOut,
          matchReasons: e.matchReasons,
          /** 🔵 SPRINT 6(migration 086) — 사이즈 선택지 원문 그대로(없으면 null). 재진입 복원용. */
          sizes: e.sizes ?? null,
          source,
        })),
      });
    }
    /**
     * 🔵🔵 WEAK-EVIDENCE-KEEP(CPO 2026-12-27 · D) — **약한 후보로 탈락한 검색 결과도 «검토용 Evidence» 로 남긴다.**
     *    전에는 응답에만 실려 화면(운영에서 숨김 패널)과 함께 사라졌다 — 실측 1차 10개에서 44건 ·
     *    그중 국내 판매처 약 7건(Repetto 한국 공식몰 포함)이 흔적 없이 사라졌다.
     * 🔴🔴 **동일상품 인정이 아니다** — `priceTier`·`matchTruth` 를 **만들지 않는다**(null).
     *    ⟹ 복원 시 `savedCandidateRowsToEvidence` 가 tier 없는 행을 **건너뛴다** = 국내·해외 가격 집계 0.
     * 🔴 판정값은 MI 가 이미 낸 것 그대로(`crossSellerVerdict`) · 승격 0.
     * 🔴 **없는 행만 넣는다**(`onlyMissing`) — 같은 URL 의 정식 판정 행·사람 판정을 덮지 않는다.
     * 🔴 출처를 위장하지 않는다 — 등록부 판매처는 `DOMESTIC_REGISTRY`, 일시 생산자는 자기 이름.
     *    재투입(`REVIEWED_SAME`)은 이미 이 표에 있는 행이라 넣지 않는다.
     */
    const weakSeen = ((domesticShop.weakCandidateEvidence ?? []) as WeakCandidateEvidence[]).flatMap((w) => {
      const source = w.fromRegistry
        ? ("DOMESTIC_REGISTRY" as const)
        : w.source === "WEB_SEARCH" || w.source === "DOMESTIC_LISTING" || w.source === "OVERSEAS_AUTO" || w.source === "SELLER_URL"
          ? w.source
          : w.source === "GEMINI_DISCOVERY"
            ? ("GEMINI" as const)
            : null;
      if (!source || !w.discoveredUrl) return [];
      return [{
        candidateUrl: w.discoveredUrl,
        candidateDomain: w.domain,
        candidateTitle: w.title,
        imageUrl: w.imageUrl,
        priceAmount: w.priceAmount,
        priceCurrency: w.priceCurrency,
        market: w.market,
        systemVerdict: w.crossSellerVerdict,
        matchTruth: null,
        priceTier: null,
        blockers: [...(w.crossSellerBlockers ?? []), ...(w.crossSellerConflicts ?? [])],
        priceStatus: w.priceStatus,
        soldOut: w.soldOut,
        matchReasons: w.matchReasons,
        source,
      }];
    });
    if (weakSeen.length > 0) {
      await recordSeenCandidates({
        snapshotId,
        originCode: dna.brandModelCode ? dna.brandModelCode.toUpperCase() : null,
        workspaceId: auth.user.workspaceId,
        candidates: weakSeen,
        onlyMissing: true,
      });
    }
    /** 🔵 E-5 — 후보 한 건 → 이력 행. 재투입 이어쓰기용(위 일반 기록과 같은 칸 · 같은 순서). */
    const toSeenInput = (e: GeminiTransientEvidence) => ({
          candidateUrl: e.discoveredUrl,
          candidateDomain: e.domain,
          candidateTitle: e.title,
          priceAmount: e.priceAmount,
          priceCurrency: e.priceCurrency,
          market: e.market,
          /** 🟢 MI 산출을 **그대로** 보관한다 — 가공하지 않는다. */
          systemVerdict: e.crossSellerVerdict,
          matchTruth: e.matchTruth,
          priceTier: e.priceTier,
          blockers: [...e.crossSellerBlockers, ...e.crossSellerConflicts],
          /**
           * 🔵🔵 CANDIDATE-UX-REFINE-04 B — **재진입 복원용 세 칸**(migration 081).
           * 🔴 지어내지 않는다 — 운영 evidence 가 든 값을 **그대로** 옮긴다.
           * 🔴 `matchReasons` 는 **보관 전용** 이다(셀러 카드엔 안 나간다 · `-02`/`-03`) —
           *    `isModelCodeOnlyReference` 게이트 입력이라 없으면 재진입에서
           *    「🟡 품번 충돌 · 참고」 군이 사라진다.
           */
          priceStatus: e.priceStatus,
          soldOut: e.soldOut,
          matchReasons: e.matchReasons,
          /** 🔵 SPRINT 6(migration 086) — 사이즈 선택지 원문 그대로(없으면 null). 재진입 복원용. */
          sizes: e.sizes ?? null,
    });
    /**
     * 🔵🔵 E-5 — **재투입(사람 SAME) 후보를 이 스냅샷에도 남긴다.**
     * 🔴 그 스냅샷에 **없는 행만**(`onlyMissing`) · 출처는 사람이 확정한 행의 **원래 source** ·
     *    🔴 사람 판정은 **복사하지 않는다**(시스템 판정만 저장 → 승격 0). 상세는 owner 주석.
     */
    const reviewed = (domesticShop.reviewedSameEvidence ?? []) as GeminiTransientEvidence[];
    if (reviewed.length > 0) {
      await recordReviewedSameCarryover({
        snapshotId,
        originCode: dna.brandModelCode ? dna.brandModelCode.toUpperCase() : null,
        workspaceId: auth.user.workspaceId,
        candidates: reviewed.map((e) => toSeenInput(e)),
      });
    }
  } catch {
    /* 🔴 이력 저장 실패가 가격확인 자체의 성공/실패를 뒤집지 않는다(PART U 원칙). */
  }

  /**
   * 🔵🔵 KIDS MI SPRINT 17 — 이번 분석에서 확인한 재고 근거를 저장한다(migration 087 · 이력 저장 «뒤» — 행이 먼저 있어야 한다).
   * 🔴 기존 스냅샷 행에만 쓴다(새 행 0) · 실패·칸 없음은 분석 결과를 바꾸지 않는다.
   */
  try {
    const toPersist = intelligence?._stockRecordsToPersist ?? {};
    if (Object.keys(toPersist).length > 0) {
      const r = await recordStockEvidence({ snapshotId, records: toPersist });
      if (r.skipped || r.noRow > 0) console.warn(`[check] 재고 근거 저장 — 갱신 ${r.updated} · 대상 행 없음 ${r.noRow} · 건너뜀 ${r.skipped ?? "-"}`);
    }
  } catch {
    /* 🔴 재고 근거 저장 실패가 가격확인 결과를 뒤집지 않는다. */
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-KRW-DERIVED-PIPELINE-WIRING-1 §2-2 — **화면이 읽는 6배열에 환산값을 붙인다**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **고치는 결함.** 후보 카드는 `domesticShop.overseasAutoEvidence` 등 **runner 가
   *    만든 배열** 을 읽는데, 그 배열들이 `attachDerivedKrw` 를 거치지 않아 전건
   *    `priceKrwDerived === undefined` ⟹ 화면이 **「원화 환산 불가」만** 띄웠다.
   *    (MI 반환의 `geminiEvidence`·`savedCandidateRows` 에만 붙어 있었다 — **다른 배열** 이다)
   *
   * 🔴 **여기서 환율을 조회하지 않는다.** MI 가 이미 환산한 **URL → KRW 지도** 를 받아
   *    «붙이기만» 한다 ⟹ 환산 owner 는 **MI 하나** 로 유지된다.
   * 🔴 **runner 를 고치지 않는다** — 그 파일은 환율을 모른다(owner 둘 금지).
   * 🔴 **원본 `priceAmount`·`priceCurrency` 는 불변** 이다(`attachDerivedKrw` 가 spread 뒤
   *    파생 칸 하나만 더한다). 지도에 없으면 **`null`**(0 으로 만들지 않는다).
   * 🟢 **행마다 1회** — 각 배열을 한 번씩만 통과시킨다(중복 환산 경로 없음).
   * 🔴 대상은 위 `PRODUCERS` 6개와 **같은 집합** 이다 — 하나라도 빠지면 그 생산자의
   *    후보만 조용히 환산 없이 화면에 선다(계약이 그것을 FAIL 로 잡는다).
   */
  const krwByUrl = new Map<string, number>(
    Object.entries(intelligence?.candidateKrwByUrl ?? {}),
  );
  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-CANDIDATE-QUALITY-01 — **후보 목록을 «서버에서» 거른다.**
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **CPO 지적** — MCE-01/02 는 **화면 게이트** 에만 있었다. 「단순히 화면에서
   *    숨기는 것으로 완료하지 않는다」(§2) ⟹ **응답 후보 목록에서 제거** 한다.
   *
   * 🔴🔴 **경계 — 가격 집계 입력은 한 글자도 바꾸지 않는다.**
   * ```
   * MI 집계 입력   `transientEvidence`(위 :460~480) → computeMarketIntelligence
   *                🟢 **거르지 않는다** — 시장가격·recommendedPrice·집계 불변(CPO §4)
   * 응답 후보 목록  아래 여섯 배열 → 화면
   *                🔴 **여기서만** 거른다
   * 발굴 원본      🟢 보존 — 런너 산출을 지우지 않는다(순수 필터)
   * ```
   * 🔴 「확인 불가」도 목록에는 넣지 않는다 — CEO 가 `apron dress` 를 **다시 판정하게
   *    만든** 그 자리다(CPO §1-2 「CEO 판정을 우선한다」). 🟢 그 수는 아래에 남는다.
   */
  /**
   * 🔴🔴🔴 **운영 Identity owner 를 «부른다» — DB 칸을 읽지 않는다.**
   *    1차 구현이 `product.sku?.value`(= **DB 원본 칸**)를 넘겼다. 🔴 그것은 CPO 가
   *    **두 번** 정정한 그 혼용이다(DB `sku` ≠ 운영 `brandModelCode`).
   * 🟢 운영 값의 owner 는 `buildProductIdentityDna` → `resolveBrandModelCode` 이고
   *    **이 route 가 이미 그 함수를 쓴다**(:155 · :200 · :611). 같은 값을 쓴다.
   * 🟢 순수 함수다 — 추가 HTTP 0 · 수집 0.
   */
  const originDna = buildProductIdentityDna(product);
  const originForEligibility = {
    brand: originDna.brand?.value ?? null,
    modelCode: originDna.brandModelCode ?? null,
    title: originDna.title ?? null,
  };
  const keepInList = (e: GeminiTransientEvidence): boolean =>
    isCandidateInMiList({
      originBrand: originForEligibility.brand,
      originModelCode: originForEligibility.modelCode,
      originTitle: originForEligibility.title,
      candidateBrand: e.brand ?? null,
      candidateBrandSource: e.brandEvidenceSource ?? null,
      candidateModelCode: e.modelCode ?? null,
      candidateTitle: e.title ?? null,
      /** 🟢 MCQ-02 — 운영 품번 확인 건초더미의 한 칸(`confirmBrandCodeInEvidence`). */
      candidateUrl: e.discoveredUrl ?? null,
      candidateDescription: e.description ?? null,
      conflicts: e.crossSellerBlockers ?? null,
    });
  const filterList = (xs: GeminiTransientEvidence[] | null | undefined) =>
    xs == null ? xs : xs.filter(keepInList);
  /** 🟢 **몇 건이 왜 빠졌는지** 를 응답에 남긴다 — 「조용히 사라졌다」로 두지 않는다. */
  const allSixBefore = [
    ...(domesticShop?.webSearchEvidence ?? []),
    ...(domesticShop?.domesticListingEvidence ?? []),
    ...(domesticShop?.overseasAutoEvidence ?? []),
    ...(domesticShop?.urlCandidateEvidence ?? []),
    ...(domesticShop?.geminiEvidence ?? []),
    ...(domesticShop?.reviewedSameEvidence ?? []),
  ];
  const candidateListFilter = {
    before: allSixBefore.length,
    kept: allSixBefore.filter(keepInList).length,
    removed: allSixBefore.length - allSixBefore.filter(keepInList).length,
  };

  const domesticShopWithKrw = domesticShop
    ? {
        ...domesticShop,
        webSearchEvidence: attachDerivedKrw(filterList(domesticShop.webSearchEvidence), krwByUrl),
        domesticListingEvidence: attachDerivedKrw(filterList(domesticShop.domesticListingEvidence), krwByUrl),
        overseasAutoEvidence: attachDerivedKrw(filterList(domesticShop.overseasAutoEvidence), krwByUrl),
        urlCandidateEvidence: attachDerivedKrw(filterList(domesticShop.urlCandidateEvidence), krwByUrl),
        geminiEvidence: attachDerivedKrw(filterList(domesticShop.geminiEvidence), krwByUrl),
        reviewedSameEvidence: attachDerivedKrw(filterList(domesticShop.reviewedSameEvidence), krwByUrl),
        /** 🔵 거른 건수 — 🔴 화면이 그 사실을 말할 수 있어야 한다. */
        candidateListFilter,
      }
    : domesticShop;

  return NextResponse.json({
    ...result,
    domesticShop: domesticShopWithKrw,
    /**
     * 🔴 **참고 축이다.** 통화별 최저가만 담고 환산하지 않는다.
     *    값이 없으면 `null` — 「0건」으로 적지 않는다.
     */
    overseasReference: intelligence?.candidateOverseasPrice ?? null,
    /**
     * 🔵 KIDS MI SPRINT 16 — 해외 판매처 원가 검토(이번 분석의 재고 확인 근거 포함).
     *    🔴 GET 은 재고 확인을 하지 않으므로 화면은 이 값을 «이번 분석» 동안 우선한다(저장 안 됨).
     */
    sourcingCost: intelligence?.sourcingCost ?? null,
    /**
     * 🔴🔴 WU-056 — **국내 축도 같은 자리로 내보낸다.**
     *
     * WU-055 가 국내 가격 evidence 를 `VERIFIED_CURRENT` 까지 올렸지만, 집계는
     * 화면에 닿지 않았다 — 패널이 POST 직후 `loadPriceHistory()`(GET)로 덮어쓰고
     * GET 경로는 transient 를 넘기지 않기 때문이다(Panel:2093 · WU-049 와 같은 구조).
     *
     * 🟢 **새 계산 0** — MI 가 이미 만든 값을 한 칸 더 내보낼 뿐이다.
     * 🔴 `domesticCompetition`(권위 집계)·판매판정·국내 최저가는 **건드리지 않는다**.
     *    이 칸은 「이번 확인으로 들어온 국내 가격」만 담는 **참고 축** 이다.
     */
    domesticReference: intelligence?.candidateDomesticPrice ?? null,
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 REFERENCE-PRICE-PROFITABILITY-**POST-WIRING-1**(CPO 승인 A · 2026-11-09)
     * ══════════════════════════════════════════════════════════════════════════
     *
     * 🔴🔴 **바로 위 `domesticReference` 와 «같은 수명·같은 통로» 다.** 그것이 A 안의
     *    전부다 — 화면에 「국내 참고가격 KRW 88,000」이 **뜨는 그 순간** 그 가격 기준
     *    예상 마진도 같이 뜬다. 🟢 둘이 **항상 같이 있거나 같이 없다** ⟹ 모순이 없다.
     *
     * 🔴 **왜 GET 이 아니라 여기인가.** GET 은 `geminiEvidence` 를 **null 로** 부른다
     *    (B3-04 격리 · `[snapshotId]/route.ts`) ⟹ `domesticTransientRecords` 가 비어
     *    `referenceProfitability.marginPercent` 가 **항상 null** 이다. 그 사실을
     *    `reference-profitability-production-wiring-1` 이 실측으로 고정해 뒀다.
     * 🟢 **B3-04 를 건드리지 않았다** — 복원분을 집계에 넣지 않는다. 바뀐 것은
     *    「POST 가 **이미 계산한** 값을 한 칸 더 내보낸다」 하나다(WU-056 과 같은 모양).
     *
     * 🟢🟢 **`domesticReference` 와 «같은 후보 집합» 임이 구조로 보장된다** — MI 안에서
     *    둘 다 **같은 변수**(`domesticCandidatePriceSummary`)에서 나온다(계약이 문다).
     * 🔴 `null` = 참고가격이나 원가가 없다 ⟹ 받는 쪽은 **영역을 만들지 않는다**
     *    (없는 수익성을 지어내지 않는다).
     * 🔴 **판매 판정·추천가·CASE A~D 와 무관하다** — 이 칸은 어느 계산의 입력도 아니다.
     */
    referenceProfitability: intelligence?.referenceProfitability ?? null,
    /**
     * 🔵 MI-CONSISTENCY-01 ① — 국내 후보별 MI 가격 집계 자격. 🔴 이 응답은 MI 칸을 «골라» 싣는다 —
     *    빠뜨리면 분석 직후 화면이 MI 와 다른 국내 가격대를 그린다(배포 후 Production 실측으로 발견).
     */
    domesticPriceEligibility: intelligence?.domesticPriceEligibility ?? null,
    /**
     * ══════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 MI-SELLER-MARKET-COMPARISON-A §4 — **국내 ↔ 해외 최저 ↔ 차액**
     * ══════════════════════════════════════════════════════════════════════
     *
     * 🔴🔴 이 칸은 서버에서 **계산만 되고 아무도 읽지 않았다**(소비처 0). 그래서
     *    셀러 화면에 「두 가격의 차이」가 **존재한 적이 없다**. 이 줄이 그 경로를 연다.
     * 🔴 **파생 정보다** — `sellerAction`·CASE·추천가격·`referenceProfitability` 는
     *    이 값을 **읽지 않는다**(판정에 섞지 않는다 · CPO 명시).
     * 🔴 한쪽이라도 없으면 **`null`** 이다 — 「0원 차이」로 오인시키지 않는다.
     */
    marketKrwComparison: intelligence?.marketKrwComparison ?? null,
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔵🔵🔵 **IDENTITY-EVIDENCE-API-UI-1 — 응답 계약 ⒜**(CPO 승인 2026-11-08)
     * ══════════════════════════════════════════════════════════════════════════
     *
     * 원상품 ↔ 후보의 **정체성 증거 대조**를 화면이 읽을 수 있게 최상위로 올린다.
     *
     * 🔴 **읽기 전용 표시 데이터** 다 — CPO 계약 경계 6항을 그대로 지킨다:
     * ```
     * ① API 응답에만 추가      DB/workspace schema 변경 **0**
     * ② 기존 칸               삭제·의미 변경 **0**(위 칸들은 한 글자도 안 바뀐다)
     * ③ 중복 복제 금지         `ComparisonCandidate.facts` 를 통째로 베끼지 않는다 —
     *                         **축별 상태 + 그 축의 값/출처/충돌 근거** 만 담는다
     * ④ 가격/추천/SAME 과 혼합  **0**(이 칸에 금액·tier·verdict 가 없다)
     * ⑤ Matcher 근거 아님      계약 P2 유지(비교 함수는 evidence 를 읽지 않는다)
     * ⑥ 연결 명확             후보 한 줄 = `candidateUrl` 하나(여러 후보가 섞이지 않는다)
     * ```
     * 🔴 `null` = **그 경로가 돌지 않았다**(국내 확인을 안 했다) ·
     *    `{candidates: []}` = **돌았는데 대조 대상이 0** 이다. 둘을 섞지 않는다.
     */
    identityEvidence: domesticShop?.identityEvidence ?? null,
  });
}
