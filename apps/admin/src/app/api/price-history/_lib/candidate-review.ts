import {
  combineStockRecords,
  parseStockEvidenceRecord,
  sizesFromShopifyStock,
  stockRecordBasis,
  type StockEvidenceRecord,
} from "./overseas-stock-probe";
import { restoreStoredCandidateUrl } from "@/lib/restore-stored-url";
import { canonicalizeProductUrl } from "@commerce/crawler";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-131 — **후보 검토 이력** 의 데이터 계층 (운영에 «없던» 계층)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **판정기가 아니다.** 이 파일은 점수도 verdict 도 가격도 만들지 않는다 —
 *    MI 가 낸 값을 `system_*` 로 **그대로 보관** 하고, 사람이 누른 값을
 *    `human_verdict` 에 **따로** 둔다. 🔴 둘은 서로 덮지 않는다(그 불일치가 GT 다).
 *
 * 🔴 **가격은 표시용** 이다 — 집계·판정·alert 에 들어가지 않는다(WU-131 §13).
 * 🔴 **URL 정규화기를 새로 만들지 않았다** — `canonicalizeProductUrl`(WU-009C)을 쓴다.
 *    그 함수는 추적/검색 파라미터만 걷고 **식별 파라미터는 보존** 한다(국내 Cafe24 계열이
 *    `?branduid=` 로 상품을 가르므로 쿼리를 통째로 버리면 다른 상품이 한 행으로 접힌다).
 */

/** 🔴 네 상태뿐이다 — DB check constraint 와 **같은 어휘** 다(갈라지면 저장이 터진다). */
export const HUMAN_VERDICTS = ["SAME", "SIMILAR", "DIFFERENT", "UNDECIDED"] as const;
export type HumanVerdict = (typeof HUMAN_VERDICTS)[number];

export function isHumanVerdict(v: unknown): v is HumanVerdict {
  return typeof v === "string" && (HUMAN_VERDICTS as readonly string[]).includes(v);
}

/**
 * 🔴 출처. DB check constraint 와 **같은 집합** 이다 — 갈라지면 저장이 23514 로 터진다.
 *
 * 🔵 **일곱이다** — 079 의 다섯 + migration **082** 가 더한 국내 둘
 *    (`WEB_SEARCH` · `DOMESTIC_LISTING` · CPO 승인 2026-11-06 안 ⓒ).
 * 🔴 이름을 지어내지 않았다 — `run-domestic-price-check` 의 evidence 라벨이고
 *    `workspace.searchRun.producers` 의 키와도 **같은 문자열** 이다.
 * 🔴 `REVIEWED_SAME`(여섯째 생산자)은 **승인되지 않았다** — 그 후보의 행은 이미 이 표에
 *    있고, 기존 값으로 적으면 upsert 가 **원래 출처를 덮는다**.
 */
export type ReviewSource =
  | "OVERSEAS_AUTO"
  | "DOMESTIC_REGISTRY"
  | "SELLER_URL"
  | "GEMINI"
  | "GT_IMPORT"
  | "WEB_SEARCH"
  | "DOMESTIC_LISTING";

export interface CandidateReviewRow {
  candidateUrl: string;
  candidateDomain: string | null;
  candidateTitle: string | null;
  imageUrl: string | null;
  priceAmount: number | null;
  priceCurrency: string | null;
  market: string | null;
  systemVerdict: string | null;
  matchTruth: string | null;
  priceTier: string | null;
  blockers: string[];
  /** 🔵 CANDIDATE-UX-REFINE-04 B — 재진입 복원용(migration 081). null 은 **모른다** 다. */
  priceStatus: string | null;
  soldOut: boolean | null;
  matchReasons: string[];
  /** 🔵 SPRINT 6(migration 086) — 후보 사이즈 선택지 원문. null 은 **미수집**(칸이 없는 DB 포함). */
  sizes?: string[] | null;
  /** 🔵 SPRINT 17(migration 087) — 재고 근거 레코드. 값이 있을 때만 칸이 선다(없음·칸 없는 DB·모양 불일치 = 칸 없음). */
  stockEvidence?: StockEvidenceRecord;
  humanVerdict: HumanVerdict | null;
  /** 🔵 D2 — 사람이 적은 판단 근거. 🔴 Identity 정책 입력이 **아니다**(보존·복원 전용). */
  humanNote: string | null;
  source: ReviewSource;
  firstSeenAt: string;
  lastSeenAt: string;
  reviewedAt: string | null;
}

/** 🟢 「이번에 본 후보」를 남길 때 쓰는 입력. 🔴 `humanVerdict` 는 **여기 없다** —
 *  사람 판단은 오직 `saveHumanVerdict` 로만 들어간다(자동 경로가 GT 를 쓰지 못하게). */
export interface SeenCandidateInput {
  candidateUrl: string;
  candidateDomain?: string | null;
  candidateTitle?: string | null;
  imageUrl?: string | null;
  priceAmount?: number | null;
  priceCurrency?: string | null;
  market?: string | null;
  systemVerdict?: string | null;
  matchTruth?: string | null;
  priceTier?: string | null;
  blockers?: string[];
  /**
   * 🔵🔵🔵 CANDIDATE-UX-REFINE-04 B — **재진입 복원에 필요한 세 칸**(migration 081).
   *
   * 🔴 없으면 재진입 화면이 최초 화면과 **다른 말** 을 한다:
   * ```
   * priceStatus   없으면 isPriceConfirmed=false ⟹ **모든 가격이 P2** 로 떨어진다
   * soldOut       판매여부 세 상태를 복원하지 못한다(null 은 「판매중」이 아니다)
   * matchReasons  🔴 isModelCodeOnlyReference 가 **길이를 게이트** 로 쓴다 ⟹ 없으면
   *               재진입에서 **「🟡 품번 충돌 · 참고」 군이 통째로 사라진다**(CPO ⒜)
   * ```
   * 🔴 `matchReasons` 는 **보관 전용** 이다 — 셀러 카드엔 표시하지 않는다(`-02`/`-03`).
   */
  priceStatus?: string | null;
  soldOut?: boolean | null;
  matchReasons?: string[];
  /** 🔵 SPRINT 6(migration 086) — 후보 사이즈 선택지 원문(`listedSizeOptions` 산출 그대로). 없으면 null. */
  sizes?: string[] | null;
  source: ReviewSource;
}

/**
 * 🔴 식별 키 — 호출부가 **각자 정규화하지 않는다**(두 곳이 갈라지면 같은 후보가 두 행이 된다).
 * 🟢 소문자로 맞춘다 — host 대문자 차이로 행이 갈리지 않게.
 */
export function reviewKey(rawUrl: string): string {
  return canonicalizeProductUrl(rawUrl).toLowerCase();
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const toRow = (r: any): CandidateReviewRow => ({
  candidateUrl: r.candidate_url,
  candidateDomain: r.candidate_domain ?? null,
  candidateTitle: r.candidate_title ?? null,
  imageUrl: r.image_url ?? null,
  priceAmount: r.price_amount == null ? null : Number(r.price_amount),
  priceCurrency: r.price_currency ?? null,
  market: r.market ?? null,
  systemVerdict: r.system_verdict ?? null,
  matchTruth: r.match_truth ?? null,
  priceTier: r.price_tier ?? null,
  blockers: Array.isArray(r.blockers) ? r.blockers : [],
  /** 🔴 없으면 `null`/`[]` 다 — 「확인됨」으로 **추정하지 않는다**(backfill 금지와 같은 원칙). */
  priceStatus: r.price_status ?? null,
  soldOut: typeof r.sold_out === "boolean" ? r.sold_out : null,
  matchReasons: Array.isArray(r.match_reasons) ? r.match_reasons : [],
  /** 🔴 문자열 배열이고 비어 있지 않을 때만 — 그 외(없음·칸 없는 DB·빈 배열)는 null(미수집). */
  sizes:
    Array.isArray(r.candidate_sizes) && r.candidate_sizes.length > 0 && r.candidate_sizes.every((x: unknown) => typeof x === "string")
      ? r.candidate_sizes
      : null,
  ...((rec) => (rec ? { stockEvidence: rec } : {}))(parseStockEvidenceRecord(r.stock_evidence)),
  humanVerdict: isHumanVerdict(r.human_verdict) ? r.human_verdict : null,
  /**
   * 🔵 D2(STAGE 2) — **사람이 적은 근거를 돌려준다.** 🔴 그 전까지 이 칸은 저장은
   *    가능했지만 **읽히는 경로가 없어서** 재진입에서 사라졌다(실측 note 보유 0/38).
   */
  humanNote: typeof r.human_note === "string" ? r.human_note : null,
  source: r.source,
  firstSeenAt: r.first_seen_at,
  lastSeenAt: r.last_seen_at,
  reviewedAt: r.reviewed_at ?? null,
});

/**
 * 🔵 CANDIDATE-UX-REFINE-04 B-3 — **DB 행 → 도메인 행 변환기를 계약에 노출한다.**
 *
 * 🔴 왜 export 하는가 — 복원 계약이 **운영 `candidate_reviews` 의 실제 행**(read-only
 *    덤프)을 입력으로 쓴다. 그 행을 테스트가 **손으로 다시 변환하면** 변환 규칙이
 *    두 벌이 되고(특히 `price_amount` 는 numeric 이라 **문자열** 로 온다) 하니스가
 *    조용히 운영과 다른 값을 재게 된다 — 이 트랙이 여러 번 밟은 함정이다.
 * 🔴 **동작은 한 글자도 바뀌지 않았다**(같은 함수에 이름만 붙였다).
 */
export const candidateReviewRowFromDb = toRow;

/**
 * 이 원상품의 검토 이력 **전부**.
 *
 * 🔴🔴 축이 **둘** 이다 — 지금 화면의 `snapshotId` «그리고» 과거 GT 의 `originCode`.
 *    후자가 없으면 **snapshot 이 생기기 전에 사람이 판단한 것** 이 영원히 안 보인다
 *    (WU-131 §2 가 찾은 그 공백이다).
 * 🔴 workspace 가 다르면 돌려주지 않는다 — 단 `GT_IMPORT` 행은 운영 공용이라
 *    `workspace_id` 가 null 이고 그 경우는 통과시킨다.
 */
export async function listCandidateReviews(input: {
  snapshotId: string;
  originCode: string | null;
  workspaceId: string;
}): Promise<CandidateReviewRow[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const ors = [`snapshot_id.eq.${input.snapshotId}`];
  if (input.originCode) ors.push(`origin_code.eq.${input.originCode}`);
  const { data, error } = await supabase
    .from("candidate_reviews")
    .select("*")
    .or(ors.join(","))
    .order("last_seen_at", { ascending: false });
  if (error) {
    console.warn("[candidate-review] 조회 실패:", error.message);
    return [];
  }
  return (data as any[])
    .filter((r) => r.workspace_id == null || r.workspace_id === input.workspaceId)
    .map(toRow);
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-UX-REFINE-04 B-3 — **재진입 복원 전용 리더.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **`listCandidateReviews` 를 재사용하지 «않는다». 범위가 다르다**:
 * ```
 * listCandidateReviews  snapshot_id **OR** origin_code  — 📚 이력 화면용(넓다)
 * 이 함수              snapshot_id **만**              — 재진입 복원용(좁다)
 * ```
 * 🔴 왜 좁혀야 하는가 — 복원 행은 화면의 **가격비교 블록을 그리는 입력** 이 된다
 *    (`buildMarketJudgement` → 🇰🇷/🌎 금액). `origin_code` 축을 쓰면 **다른 스냅샷에서
 *    본 후보의 금액** 이 이 상품의 가격 판단 화면에 선다 ⟹ CPO 가 CORE-2AA 에서
 *    금지한 「URL 전역」과 **같은 사고** 다(바로 위 `listSnapshotVerifiedSameKeys` 가
 *    같은 이유로 자기 질의를 따로 들고 있다 — 그 선례를 그대로 따른다).
 * 🔴 그래서 `listCandidateReviews` 에 필터를 더하지 않는다 — 그 함수는 `snapshot_id` 를
 *    돌려주지 않아 **사후 필터가 구조적으로 불가능** 하다(이 파일이 이미 적어 둔 사실).
 *
 * 🔴 **판정하지 않는다 · 가공하지 않는다.** 저장된 행을 그대로 돌려준다 —
 *    `human_verdict` 로 거르지도 않고(사람이 아직 안 본 후보도 화면에 서야 한다),
 *    `price_tier` 가 null 이라고 버리지도 않는다(B3-02 · 운영 실측 18/124 행).
 */
export async function listSnapshotCandidateReviews(input: {
  snapshotId: string;
  workspaceId: string;
}): Promise<CandidateReviewRow[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("candidate_reviews")
    .select("*")
    /** 🔴 **`origin_code` 축을 쓰지 않는다** — 위 블록의 이유다. */
    .eq("snapshot_id", input.snapshotId)
    .order("last_seen_at", { ascending: false });
  if (error) {
    console.warn(`[candidate-review] 복원 조회 실패(${error.code}):`, error.message);
    return [];
  }
  return (data as any[])
    /** 🔴 다른 workspace 의 행은 쓰지 않는다 — 단 운영 공용(GT) 행은 통과(이 파일의 공통 규약). */
    .filter((r) => r.workspace_id == null || r.workspace_id === input.workspaceId)
    .map(toRow);
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 CORE-2AA — **가격 자격 전용 리더.** 범위가 아래 재투입과 «다르다»
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **CPO 가 범위를 고정했다**(2026-10-25):
 * ```
 * 「사람 판정의 효력 범위 → **스냅샷 + 후보 URL** 한정.
 *   URL 전역 SAME 으로 만들지 않습니다. 같은 URL 이 다른 원상품에서는 다른
 *   상품일 수 있기 때문입니다.」
 * ```
 *
 * 🔴🔴 **그래서 `listReviewedSameUrls` 를 재사용하지 «않는다».** 두 축의 범위가 다르다:
 * ```
 * 재투입(아래)      snapshot_id **OR** origin_code   — 범위가 «넓다»
 *                   ⟹ 위험이 **fetch 비용** 뿐이다(판정은 페이지를 다시 열어 새로 낸다)
 * 가격 자격(이 함수) snapshot_id **만**              — 범위가 «좁다»
 *                   ⟹ 위험이 **오판** 이다(그 금액이 셀러의 가격 판단에 들어간다)
 * ```
 * 🔴 두 함수를 합치면 범위가 **넓은 쪽으로** 끌려간다 ⟹ CPO 가 금지한
 *    「URL 전역 SAME」이 조용히 생긴다. 그래서 **질의를 따로 둔다**
 *    (`listCandidateReviews` 는 `snapshotId` 를 돌려주지 않아 사후 필터도 불가능하다).
 *
 * 🔴 **`SAME` 만** 자격을 얻는다 — CPO 확정:
 * ```
 * SAME → VERIFIED_SAME   ·   DIFFERENT → EXCLUDED   ·   UNCERTAIN/UNDECIDED → EXCLUDED
 * ```
 * 🔴 `SIMILAR` 도 **자격이 없다**(「유사상품을 형성대에 섞지 않는다」 · CORE-2U).
 *
 * 🔴 돌려주는 것은 **정규화된 URL 키 집합** 이다 — verdict 문자열을 밖으로 내보내지
 *    않는다(그것이 나가면 하류가 사람 판단을 MI 라벨처럼 쓰게 된다).
 */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-HUMAN-JUDGMENT-PERSISTENCE-01 — **CEO 판정을 «스냅샷 밖에서도» 기억한다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **CPO 가 운영 원칙을 바꿨다**(2026-11-24): 「snapshot 이 달라졌다고 기존 CEO
 *    판정을 **잃어버리는 구조 금지**」 · 「이미 확정된 판단을 단순히 새 snapshot 이라는
 *    이유로 다시 CEO 에게 묻지 않는다」.
 * 🔴 그러나 **URL 단독 전역 매칭도 금지** 다 — 같은 URL 이라도 원상품이 다를 수 있다.
 * 🟢 그래서 축은 **원상품 식별자** 다 — `snapshot_id` **OR** `origin_code`
 *    (= 운영 `brandModelCode`). 🔴 **새 표도 새 질의 모양도 만들지 않았다** —
 *    `listCandidateReviews` 가 **이미 쓰는 그 OR 축** 이다(§3 「기존 기능 최대 재사용」).
 *
 * 🔴🔴 **충돌은 «자동 적용하지 않는다»**(CPO §3·§6). 같은 후보 키에 서로 다른 판정이
 *    있으면 어느 쪽도 적용하지 않고 **재검토 대상** 으로 돌려준다 — 실측 근거가 있다:
 *    `villagekids.co.uk/.../pale-blue-3d-logo-t-shirt` 에 `DIFFERENT` 와 `SAME` 이
 *    **둘 다 실재** 하고, C06 은 **DIFFERENT → SAME** 으로 뒤집힌 쌍이다.
 *    🔴 과거 판단으로 자동 차단하면 그 후보가 **영구히 사라진다**.
 *
 * 🔴 **가격 «자격» 식은 건드리지 않는다** — 그 축(`listSnapshotVerifiedSameKeys`)은
 *    CPO 가 스냅샷 한정으로 고정했고 이번 지시 §9 가 「가격 자격 불변」을 요구한다.
 *    🟢 이 리더가 바꾸는 것은 **분류·노출** 축이다.
 * 🔴 `SIMILAR`/`UNDECIDED` 는 **SAME 으로도 DIFFERENT 로도 쓰지 않는다**(CPO §4).
 */
export interface CeoJudgmentReuse {
  /** 🟢 CEO 가 **동일상품으로 확정** 한 후보 키(정규화된 `reviewKey`). */
  sameKeys: string[];
  /** 🟢 CEO 가 **다른 상품으로 확정** 한 후보 키. 🔴 자동 SAME 보다 **우선** 한다. */
  differentKeys: string[];
  /** 🔴 판정이 **엇갈리는** 후보 키 — 어느 쪽도 적용하지 않고 사람이 다시 본다. */
  conflictKeys: string[];
}

export async function listCeoJudgmentsForReuse(input: {
  snapshotId: string;
  /** 🔴 **운영 `brandModelCode`** 다 — DB `sku` 칸과 혼용하지 않는다. 없으면 `null`. */
  originCode: string | null;
  workspaceId: string;
}): Promise<CeoJudgmentReuse> {
  const empty: CeoJudgmentReuse = { sameKeys: [], differentKeys: [], conflictKeys: [] };
  const supabase = getSupabaseAdmin();
  if (!supabase) return empty;
  const ors = [`snapshot_id.eq.${input.snapshotId}`];
  /** 🟢 **원상품 식별자 축** — 이것이 「새 스냅샷에서도 기억한다」를 만든다. */
  if (input.originCode) ors.push(`origin_code.eq.${input.originCode}`);
  const { data, error } = await supabase
    .from("candidate_reviews")
    .select("candidate_url, human_verdict, workspace_id, origin_code, snapshot_id")
    .or(ors.join(","));
  if (error) {
    console.warn("[candidate-review] CEO 판정 재사용 조회 실패:", error.message);
    return empty;
  }
  /** 🔴 한 후보 키에 **어떤 판정들이** 있었는지 모은다(덮어쓰지 않는다). */
  const byKey = new Map<string, Set<string>>();
  for (const r of data as any[]) {
    if (r.workspace_id != null && r.workspace_id !== input.workspaceId) continue;
    if (typeof r.candidate_url !== "string" || !r.candidate_url) continue;
    const v = r.human_verdict;
    if (v !== "SAME" && v !== "DIFFERENT") continue;
    const key = reviewKey(r.candidate_url);
    if (!byKey.has(key)) byKey.set(key, new Set());
    byKey.get(key)!.add(v);
  }
  const out: CeoJudgmentReuse = { sameKeys: [], differentKeys: [], conflictKeys: [] };
  for (const [key, set] of byKey) {
    if (set.size > 1) out.conflictKeys.push(key);
    else if (set.has("SAME")) out.sameKeys.push(key);
    else if (set.has("DIFFERENT")) out.differentKeys.push(key);
  }
  return out;
}

export async function listSnapshotVerifiedSameKeys(input: {
  snapshotId: string;
  workspaceId: string;
}): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("candidate_reviews")
    .select("candidate_url, human_verdict, workspace_id, snapshot_id")
    /** 🔴 **`origin_code` 축을 쓰지 않는다** — 그것이 CPO 가 막은 「URL 전역」이다. */
    .eq("snapshot_id", input.snapshotId)
    .eq("human_verdict", "SAME");
  if (error) {
    console.warn("[candidate-review] 가격 자격 조회 실패:", error.message);
    return [];
  }
  const keys = new Set<string>();
  for (const r of data as any[]) {
    /** 🔴 다른 workspace 의 판단은 쓰지 않는다 — 단 운영 공용(GT) 행은 통과(위 규약과 동일). */
    if (r.workspace_id != null && r.workspace_id !== input.workspaceId) continue;
    if (typeof r.candidate_url !== "string" || !r.candidate_url) continue;
    keys.add(reviewKey(r.candidate_url));
  }
  return [...keys];
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 WU-132 ⑥ — **셀러가 「동일상품」이라 한 URL 만** 돌려준다 (재투입 입력)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 왜 필요한가 — WU-118 이 측정했다: 사람이 SAME 이라 한 URL 을 다시 넣으면
 * **19/19 가 후보로 살아남는다**(파이프라인이 그 URL 을 버리지 않는다). 없던 것은
 * **그 URL 을 다음 조회의 입력으로 되돌리는 경로** 하나였다.
 *
 * 🔴 **`SAME` 만** 고른다. 과거 `DIFFERENT`/`SIMILAR`/`UNDECIDED` 는 **넣지 않는다**
 *    (CPO 금지 — 「과거 DIFFERENT 는 자동 편입 금지」).
 * 🔴 **사람 판단을 MI 판정으로 위조하지 않는다.** 이 함수가 돌려주는 것은 **URL 뿐**
 *    이고, 그 URL 이 동일상품인지는 기존 판정기가 페이지를 열어 **처음부터 다시** 낸다.
 * 🔴 **새 질의를 만들지 않는다** — 이력 조회 owner(`listCandidateReviews`)를 그대로
 *    쓴다(두 곳이 갈라지면 화면의 이력과 재투입 대상이 달라진다).
 * 🔴 상한을 받는다 — 재투입이 fetch 비용이므로 호출부가 그 값을 소유한다.
 */
export async function listReviewedSameUrls(input: {
  snapshotId: string;
  originCode: string | null;
  workspaceId: string;
  limit: number;
}): Promise<string[]> {
  if (input.limit <= 0) return [];
  const rows = await listCandidateReviews(input);
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.humanVerdict !== "SAME") continue;
    /** 🔴 저장 키와 **같은 정규화기** 로 접는다 — 두 축(snapshot/originCode)에서
     *  같은 URL 이 두 행으로 올 수 있다(부분 유니크가 둘이다 · WU-131 계약 ⒝). */
    const key = reviewKey(r.candidateUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    /** 🔵 URL-RESTORE-01 — 저장 키는 소문자다. **열 주소** 만 고도몰 `goodsNo` 를 되돌린다(저장값 불변). */
    urls.push(restoreStoredCandidateUrl(r.candidateUrl));
    if (urls.length >= input.limit) break;
  }
  return urls;
}


/**
 * 「이번 조회에서 본 후보」를 남긴다(= 📚 이력의 생산자).
 *
 * 🔴🔴 **사람 판단을 건드리지 않는다.** `human_verdict`/`reviewed_at` 을 쓰지 않으므로
 *    이미 판단한 후보가 재조회로 **초기화되지 않는다**(이 함수의 가장 중요한 성질).
 * 🟢 `last_seen_at` 만 갱신한다 — 「언제 마지막으로 보였나」가 화면에 필요하다.
 * 🔴 실패해도 **throw 하지 않는다** — 이력 저장 실패가 가격확인 자체를 깨뜨리지 않는다.
 */
/* ═══════ 🔴🔴🔴 WU-141-R1 STEP 4 — **「저장 실패」의 원인은 `ON CONFLICT` 였다** ═══════
 *
 * 🔴🔴 **운영 DB 실측(2026-10-21 · `scripts/wu-141-review-save-probe.mjs`)**:
 * ```
 * 079 의 유니크는 **부분(partial) 인덱스 둘** 이다 —
 *   candidate_reviews_snapshot_url_key  on (snapshot_id, candidate_url) WHERE snapshot_id is not null
 *   candidate_reviews_origin_url_key    on (origin_code, candidate_url) WHERE snapshot_id is null …
 * 그런데 이 파일은 `.upsert(…, { onConflict: "snapshot_id,candidate_url" })` 를 썼다.
 * PostgREST 는 그것을 `ON CONFLICT (snapshot_id, candidate_url) DO UPDATE` 로 번역하고,
 * 🔴 Postgres 는 **부분 인덱스를 술어 없이 추론하지 못한다** ⟹ 실측 결과:
 *    ⒜ 앱과 같은 문장               → **42P10** 「no unique or exclusion constraint
 *                                     matching the ON CONFLICT specification」
 *    ⒝ `… WHERE snapshot_id is not null` 을 같이 준 문장 → 🟢 성공
 * ⟹ 🔴🔴 **쓰기 경로가 WU-131 이후 «한 번도» 성공하지 못했다.** 네 판단 전부 실패이고
 *    (CEO 가 본 그것) 📚 이력(`recordSeenCandidates`)도 **조용히** 0 을 돌려주고 있었다
 *    (그 함수는 throw 하지 않는다 ⟹ 화면이 아무 말도 하지 않았다).
 * ```
 * 🟢 **고치는 방법으로 schema 를 바꾸지 않았다.** 부분 유니크 둘은 WU-131 이 계약으로
 *    잠근 설계이고(「UNIQUE 를 candidate_url 단독으로 두지 않는다」), 운영 schema 변경은
 *    STOP 조건에 가깝다. 🔴 그래서 **문장 모양만** 바꿨다 —
 *    `조회 → 있으면 update / 없으면 insert`, 그리고 **경쟁 삽입은 `23505` 로 받아 갱신**.
 * 🟢 부분 유니크 인덱스의 **방어는 그대로 살아 있다**(무결성을 느슨하게 하지 않았다).
 */
const UNIQUE_VIOLATION = "23505";

/**
 * 그 스냅샷에서 같은 후보 URL 의 행 id. 🔴 **키 축은 `(snapshot_id, candidate_url)`** 이고
 * 그것이 079 의 부분 유니크 인덱스와 같은 축이다(새 키를 만들지 않는다).
 */
async function findReviewId(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  snapshotId: string,
  key: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("candidate_reviews")
    .select("id")
    .eq("snapshot_id", snapshotId)
    .eq("candidate_url", key)
    .maybeSingle();
  if (error) {
    console.warn(`[candidate-review] 기존 행 조회 실패(${error.code}):`, error.message);
    return null;
  }
  return (data as { id?: string } | null)?.id ?? null;
}

/**
 * 🔵 SPRINT 6 — migration 086(`candidate_sizes`)이 아직 적용되지 않은 DB 에서 쓰기가 통째로 실패하지 않게 한다.
 * 🔴 판별은 «그 칸 이름» 이 오류 문구에 있을 때만 — 다른 오류는 재시도하지 않는다(실패는 그대로 실패).
 */
const SIZES_COLUMN = "candidate_sizes";
export function isMissingSizesColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (error.code === "PGRST204" || error.code === "42703") && String(error.message ?? "").includes(SIZES_COLUMN);
}
export function withoutSizesColumn<T extends Record<string, unknown>>(row: T): Omit<T, typeof SIZES_COLUMN> {
  const { [SIZES_COLUMN]: _drop, ...rest } = row;
  return rest;
}

/**
 * 🔵🔵 KIDS MI SPRINT 17 — 재고 근거 저장(`stock_evidence` · migration 087).
 *
 * 🔴 저장 대상은 «이 스냅샷의 기존 행» 뿐이다(`snapshot_id` + 정규화 URL — 복원 GET 과 같은 축).
 *    행을 새로 만들지 않는다(출처를 지어내지 않는다 · 082 가 승인하지 않은 출처 포함).
 * 🔴 DB 의 기존 값과 다시 합친다(`combineStockRecords` · 수집 시각 기준) — 중복 실행·순서가 바뀐 실행에도 최신이 이긴다.
 * 🔴 사람 판단·다른 칸은 쓰지 않는다(`stock_evidence` 한 칸만 갱신).
 * 🔴 087 미적용 DB 는 그 칸 오류만 조용히 건너뛴다(이력·분석은 그대로) · 실패해도 throw 하지 않는다.
 */
const STOCK_COLUMN = "stock_evidence";
export function isMissingStockColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (error.code === "PGRST204" || error.code === "42703") && String(error.message ?? "").includes(STOCK_COLUMN);
}

export async function recordStockEvidence(input: {
  snapshotId: string;
  records: Readonly<Record<string, StockEvidenceRecord>>;
}): Promise<{ updated: number; noRow: number; skipped: "NO_CLIENT" | "NO_COLUMN" | "LOOKUP_FAILED" | null }> {
  const supabase = getSupabaseAdmin();
  const byKey = new Map<string, StockEvidenceRecord>();
  for (const [url, rec] of Object.entries(input.records)) {
    const k = reviewKey(url);
    byKey.set(k, combineStockRecords(byKey.get(k) ?? null, rec)!);
  }
  if (byKey.size === 0) return { updated: 0, noRow: 0, skipped: null };
  if (!supabase) return { updated: 0, noRow: byKey.size, skipped: "NO_CLIENT" };
  const { data, error } = await supabase
    .from("candidate_reviews")
    .select("id, candidate_url, stock_evidence")
    .eq("snapshot_id", input.snapshotId)
    .in("candidate_url", [...byKey.keys()]);
  if (error) {
    if (isMissingStockColumn(error)) return { updated: 0, noRow: 0, skipped: "NO_COLUMN" };
    console.warn(`[candidate-review] 재고 근거 대상 조회 실패(${error.code}):`, error.message);
    return { updated: 0, noRow: 0, skipped: "LOOKUP_FAILED" };
  }
  const rows = (data ?? []) as { id: string; candidate_url: string; stock_evidence: unknown }[];
  let updated = 0;
  const found = new Set<string>();
  for (const row of rows) {
    const next = byKey.get(row.candidate_url);
    if (!next) continue;
    found.add(row.candidate_url);
    const merged = combineStockRecords(parseStockEvidenceRecord(row.stock_evidence), next);
    /**
     * 🔵 P1-B E-3 — 이번 확인이 읽은 변형 옵션(옵션 축 하나)을 사이즈 선택지로 같이 남긴다.
     *    🔴 근거가 없으면(실패·다축) 칸을 건드리지 않는다 — null 로 덮지 않는다.
     */
    const probedSizes = merged ? sizesFromShopifyStock(stockRecordBasis(merged)) : null;
    const patch: Record<string, unknown> = { [STOCK_COLUMN]: merged };
    if (probedSizes) patch[SIZES_COLUMN] = probedSizes;
    let { error: upErr } = await supabase.from("candidate_reviews").update(patch).eq("id", row.id);
    if (upErr && isMissingSizesColumn(upErr)) {
      ({ error: upErr } = await supabase.from("candidate_reviews").update({ [STOCK_COLUMN]: merged }).eq("id", row.id));
    }
    if (upErr) {
      if (isMissingStockColumn(upErr)) return { updated, noRow: 0, skipped: "NO_COLUMN" };
      console.warn(`[candidate-review] 재고 근거 저장 실패(${upErr.code}):`, upErr.message);
      continue;
    }
    updated++;
  }
  return { updated, noRow: byKey.size - found.size, skipped: null };
}

export async function recordSeenCandidates(input: {
  snapshotId: string;
  originCode: string | null;
  workspaceId: string;
  candidates: readonly SeenCandidateInput[];
  /**
   * 🔵 E-5 — **없는 행만 넣는다**(이미 있는 행은 갱신하지 않는다). 재투입 후보를 새 스냅샷에
   *    남길 때 쓴다 — 같은 스냅샷에 이미 있는 행의 **출처를 덮지 않기** 위해서다.
   */
  onlyMissing?: boolean;
}): Promise<number> {
  const supabase = getSupabaseAdmin();
  if (!supabase || input.candidates.length === 0) return 0;
  const now = new Date().toISOString();
  /** 🔴 같은 요청 안에서 같은 키가 둘이면 upsert 가 터진다 — 먼저 접는다. */
  const byKey = new Map<string, SeenCandidateInput>();
  for (const c of input.candidates) {
    const k = reviewKey(c.candidateUrl);
    if (!byKey.has(k)) byKey.set(k, c);
  }
  const rows = [...byKey.entries()].map(([key, c]) => ({
    workspace_id: input.workspaceId,
    snapshot_id: input.snapshotId,
    origin_code: input.originCode,
    candidate_url: key,
    candidate_domain: c.candidateDomain ?? null,
    candidate_title: c.candidateTitle ?? null,
    image_url: c.imageUrl ?? null,
    price_amount: c.priceAmount ?? null,
    price_currency: c.priceCurrency ?? null,
    market: c.market ?? null,
    system_verdict: c.systemVerdict ?? null,
    match_truth: c.matchTruth ?? null,
    price_tier: c.priceTier ?? null,
    blockers: c.blockers ?? [],
    /**
     * 🔵 CANDIDATE-UX-REFINE-04 B (migration 081) — 🔴 **지어내지 않는다.**
     *    값이 없으면 `null` 로 둔다 — 재진입에서 안전측(P2 · 판매여부 확인불가)으로
     *    표시되는 것이 「확정이라고 거짓말하는 것」보다 낫다.
     */
    price_status: c.priceStatus ?? null,
    sold_out: c.soldOut ?? null,
    match_reasons: c.matchReasons ?? null,
    /** 🔵 SPRINT 6(migration 086) — 없으면 null(빈 배열로 만들지 않는다). */
    candidate_sizes: c.sizes && c.sizes.length > 0 ? c.sizes : null,
    source: c.source,
    last_seen_at: now,
  }));
  /**
   * 🔴 같은 이유로 `upsert` 를 쓸 수 없다(위 블록의 42P10 실측). 🟢 **키 조회 한 번** 으로
   *    기존/신규를 가른 뒤, 신규는 **한 번에 insert** 하고 기존만 갱신한다.
   * 🔴🔴 갱신 payload 에 `human_verdict`/`human_note`/`reviewed_at` 이 **없다** —
   *    이력 기록이 **셀러 판단을 덮지 않는다**(WU-131 의 가장 중요한 성질 · 계약으로 잠김).
   */
  const keys = rows.map((r) => r.candidate_url);
  const { data: existing, error: lookupError } = await supabase
    .from("candidate_reviews")
    .select("id, candidate_url")
    .eq("snapshot_id", input.snapshotId)
    .in("candidate_url", keys);
  if (lookupError) {
    console.warn(`[candidate-review] 이력 조회 실패(${lookupError.code}):`, lookupError.message);
    return 0;
  }
  const idByKey = new Map<string, string>();
  for (const r of (existing ?? []) as { id: string; candidate_url: string }[]) {
    idByKey.set(r.candidate_url, r.id);
  }

  let written = 0;
  const fresh = rows.filter((r) => !idByKey.has(r.candidate_url));
  if (fresh.length > 0) {
    let { error } = await supabase.from("candidate_reviews").insert(fresh);
    /** 🔵 SPRINT 6 — 086 미적용 DB 하위호환: 사이즈 칸만 빼고 한 번 더 쓴다(다른 칸은 그대로). */
    if (isMissingSizesColumn(error)) ({ error } = await supabase.from("candidate_reviews").insert(fresh.map(withoutSizesColumn)));
    if (error) {
      /** 🔴 경쟁 삽입(`23505`)은 다음 조회에서 갱신되므로 이력 하나를 잃는 것이 전부다. */
      console.warn(`[candidate-review] 이력 신규 저장 실패(${error.code}):`, error.message);
    } else {
      written += fresh.length;
    }
  }
  for (const row of input.onlyMissing ? [] : rows) {
    const id = idByKey.get(row.candidate_url);
    if (!id) continue;
    /** 🔴 `workspace_id`/`snapshot_id`/`candidate_url` 는 키라서 **다시 쓰지 않는다**. */
    const { workspace_id: _w, snapshot_id: _s, candidate_url: _u, ...observed } = row;
    let { error } = await supabase.from("candidate_reviews").update(observed).eq("id", id);
    if (isMissingSizesColumn(error)) ({ error } = await supabase.from("candidate_reviews").update(withoutSizesColumn(observed)).eq("id", id));
    if (error) {
      console.warn(`[candidate-review] 이력 갱신 실패(${error.code}):`, error.message);
      continue;
    }
    written += 1;
  }
  return written;
}

/**
 * 🔵 D3(STAGE 2) — 클라이언트가 보낸 **후보 맥락**. 🔴 전부 선택 칸이고
 *    `undefined` 면 **열에 실리지 않는다**(기존 값을 덮지 않기 위해서다).
 */
export interface CandidateContextInput {
  domain?: string;
  title?: string;
  market?: string;
  imageUrl?: string;
  priceAmount?: number;
  priceCurrency?: string;
  priceStatus?: string;
  systemVerdict?: string;
  matchTruth?: string;
  priceTier?: string;
  blockers?: string[];
  matchReasons?: string[];
}

/** 🔴 값이 **있는 칸만** 컬럼으로 만든다 — 없는 칸을 `null` 로 적지 않는다. */
function candidateContextColumns(c?: CandidateContextInput): Record<string, unknown> {
  if (!c) return {};
  const out: Record<string, unknown> = {};
  const put = (col: string, v: unknown) => {
    if (v !== undefined) out[col] = v;
  };
  put("candidate_domain", c.domain);
  put("candidate_title", c.title);
  put("market", c.market);
  put("image_url", c.imageUrl);
  put("price_amount", c.priceAmount);
  put("price_currency", c.priceCurrency);
  put("price_status", c.priceStatus);
  put("system_verdict", c.systemVerdict);
  put("match_truth", c.matchTruth);
  put("price_tier", c.priceTier);
  put("blockers", c.blockers);
  put("match_reasons", c.matchReasons);
  return out;
}

/**
 * 🔵 LAST-SEEN-AT-VERDICT-GUARD v2(CPO 보완 지시 2026-12-25) — **판정 클릭은 «가격 관측 행» 을 만들지 않는다.**
 *
 * 🔴 행이 없을 때 판정이 새 행을 만들면 `last_seen_at`(NOT NULL)이 DB 기본값 `now()` 로 채워진다.
 *    그 행에 화면이 보낸 가격을 실으면 «확인하지 않은 가격이 방금 관측된 것» 이 된다(30일 기준 우회).
 * 🟢 그래서 새 행에는 **가격 칸을 싣지 않는다** — 그 행의 `last_seen_at` 은 «가격 없는 행» 의 시각이 되어
 *    가격 근거로 쓰이지 않는다. 가격·관측 시각은 실제 재관측 경로(`recordSeenCandidates`)만 채운다.
 * 🟢 후보 식별 맥락(도메인·제목·시장·이미지 등)은 그대로 싣는다 — 맨몸 행 방지(D3)는 유지된다.
 */
const PRICE_OBSERVATION_COLUMNS = ["price_amount", "price_currency", "price_status"] as const;

export function verdictInsertContextColumns(c?: CandidateContextInput): Record<string, unknown> {
  const cols = candidateContextColumns(c);
  for (const k of PRICE_OBSERVATION_COLUMNS) delete cols[k];
  return cols;
}

/**
 * 셀러 판단을 저장한다.
 *
 * 🔴🔴 **기존 행의 `system_*` 를 쓰지 않는다** — MI 산출을 사람 판단으로 덮지 않는 것이
 *    이 WU 의 계약이다(UPDATE 경로는 `verdictFields` 뿐이다).
 * 🟢 후보 행이 아직 없으면(이력보다 먼저 눌린 경우) 만들면서 넣는다 —
 *    🔵 D3 부터는 그때 **후보 맥락도 같이** 심는다(맨몸 행 방지).
 */
export async function saveHumanVerdict(input: {
  snapshotId: string;
  originCode: string | null;
  workspaceId: string;
  candidateUrl: string;
  humanVerdict: HumanVerdict;
  humanNote?: string | null;
  source?: ReviewSource;
  /**
   * 🔵🔵 D3(STAGE 2) — **새 행이 생길 때 맥락을 같이 심는다.**
   *
   * 🔴 왜 — 국내 후보는 `recordSeenCandidates` 가 **기록하지 못한다**(079 `source`
   *    CHECK 가 `WEB_SEARCH`/`DOMESTIC_LISTING` 을 금지) ⟹ 사람이 누르면 이 함수가
   *    **INSERT** 로 가고 `domain`/`market`/`title`/`system_*` 이 **전부 null** 인
   *    **맨몸 행** 이 남았다(STAGE 1 실측 4건 · 그중 하나가 `biskuit.kr`).
   *    그러면 재진입에서 「내가 왜 이걸 SAME 이라 했는지」를 **영영 못 본다**.
   *
   * 🔴🔴 **UPDATE 경로에는 쓰지 않는다** — WU-131 양방향 계약(사람 판단 ↔ 시스템 판정은
   *    서로 덮지 않는다)을 지킨다. 행이 이미 있으면 그 `system_*` 는 **운영 산출** 이고
   *    클라이언트 값으로 덮는 것이 바로 그 계약 위반이다.
   * 🔴 `source` 는 **바꾸지 않는다**(위장 금지 · migration 금지 · D4 는 CPO 사안).
   */
  candidate?: CandidateContextInput;
}): Promise<CandidateReviewRow | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const now = new Date().toISOString();
  const key = reviewKey(input.candidateUrl);

  /**
   * 🔴 **셀러 판단만 쓴다** — `system_*` 칸은 **건드리지 않는다**(WU-131 양방향 계약).
   *    insert 경로에서도 그 칸들을 넣지 않으므로 사람 판단이 MI 산출을 덮지 않는다.
   */
  const verdictFields = {
    human_verdict: input.humanVerdict,
    human_note: input.humanNote ?? null,
    reviewed_at: now,
    /**
     * 🔵 LAST-SEEN-AT-VERDICT-GUARD(CPO 승인 2026-12-25) — 🔴 **`last_seen_at` 을 쓰지 않는다.**
     *    이 칸은 국내 가격 30일 신선도의 입력(관측 시각)이다. 판정 클릭은 가격을 다시 보지 않으므로
     *    여기서 갱신하면 오래된 가격이 «방금 관측» 처럼 신선해진다(30일 기준 우회). 판정 시각은 `reviewed_at` 하나다.
     *    관측 시각은 가격을 실제로 다시 본 경로(`recordSeenCandidates`)만 바꾼다.
     */
  };

  const existingId = await findReviewId(supabase, input.snapshotId, key);
  if (existingId) {
    const { data, error } = await supabase
      .from("candidate_reviews")
      .update(verdictFields)
      .eq("id", existingId)
      .select("*")
      .maybeSingle();
    if (error) {
      console.warn(`[candidate-review] 판단 갱신 실패(${error.code}):`, error.message);
      return null;
    }
    return data ? toRow(data) : null;
  }

  const { data, error } = await supabase
    .from("candidate_reviews")
    .insert({
      workspace_id: input.workspaceId,
      snapshot_id: input.snapshotId,
      origin_code: input.originCode,
      candidate_url: key,
      source: input.source ?? "SELLER_URL",
      /**
       * 🔵 D3 — **INSERT 에서만** 맥락을 심는다(위 주석). 🔴 `undefined` 인 칸은
       *    객체에 **실리지 않으므로** 기존 기본값/`null` 을 덮지 않는다.
       */
      ...verdictInsertContextColumns(input.candidate),
      ...verdictFields,
    })
    .select("*")
    .maybeSingle();
  if (!error) return data ? toRow(data) : null;

  /**
   * 🔴 **경쟁 삽입** — 조회와 삽입 사이에 `recordSeenCandidates` 가 같은 키를 넣었으면
   *    부분 유니크 인덱스가 `23505` 로 막는다(그 방어는 **그대로 유지** 한다).
   * 🟢 그때는 한 번 더 찾아 **갱신** 한다 — 셀러의 클릭을 잃지 않는다.
   */
  if (error.code === UNIQUE_VIOLATION) {
    const raced = await findReviewId(supabase, input.snapshotId, key);
    if (raced) {
      const { data: updated, error: updateError } = await supabase
        .from("candidate_reviews")
        .update(verdictFields)
        .eq("id", raced)
        .select("*")
        .maybeSingle();
      if (!updateError) return updated ? toRow(updated) : null;
      console.warn(`[candidate-review] 경쟁 삽입 후 갱신 실패(${updateError.code}):`, updateError.message);
      return null;
    }
  }
  console.warn(`[candidate-review] 판단 저장 실패(${error.code}):`, error.message);
  return null;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 E-5(2026-12-20) — **사람이 확정한 동일상품을 새 스냅샷에도 남긴다**
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 원인 — 재투입(`REVIEWED_SAME`) 후보는 **다른 스냅샷** 의 사람 SAME 기록에서 온다
 *    (`originCode` 축). 그런데 저장은 「그 행은 이미 이 표에 있다」는 전제로 **건너뛰었다**.
 *    🔴 그 전제는 **같은 스냅샷** 에서만 참이다 ⟹ 새 스냅샷에는 행이 없어 GET 재진입이
 *    첫 분석보다 근거를 적게 보여줬다(운영 실측 E-5).
 * 🟢 그래서 — **그 스냅샷에 없는 행만** 넣는다(`onlyMissing`). 출처는 사람이 확정한 그 행의
 *    **원래 source** 그대로다(`REVIEWED_SAME` 은 check constraint 에 없고 migration 은 범위 밖).
 * 🔴🔴 **사람 판정은 복사하지 않는다** — `human_verdict` 칸을 쓰지 않으므로 새 행의 판정은
 *    이번 분석의 **시스템 판정** 그대로다 ⟹ HOLD·EXCLUDE·DIFFERENT 가 SAME 으로 승격되지 않는다.
 * 🔴 출처를 모르는 URL(이번 실행 사이 기록이 바뀐 경우)은 **적지 않는다** — 지어내지 않는다.
 */
export async function recordReviewedSameCarryover(input: {
  snapshotId: string;
  originCode: string | null;
  workspaceId: string;
  candidates: readonly Omit<SeenCandidateInput, "source">[];
  /** 🟢 테스트 주입점 — 운영은 비워 두고 사람 SAME 기록에서 원래 출처를 읽는다. */
  entries?: readonly { url: string; source: ReviewSource }[];
}): Promise<number> {
  if (input.candidates.length === 0) return 0;
  const entries =
    input.entries ??
    (await listReviewedSameEntries({
      snapshotId: input.snapshotId,
      originCode: input.originCode,
      workspaceId: input.workspaceId,
      limit: 200,
    }));
  const sourceByKey = new Map(entries.map((e) => [reviewKey(e.url), e.source] as const));
  const carried: SeenCandidateInput[] = [];
  for (const c of input.candidates) {
    const source = sourceByKey.get(reviewKey(c.candidateUrl));
    if (!source) continue;
    carried.push({ ...c, source } as SeenCandidateInput);
  }
  if (carried.length === 0) return 0;
  return recordSeenCandidates({
    snapshotId: input.snapshotId,
    originCode: input.originCode,
    workspaceId: input.workspaceId,
    candidates: carried,
    onlyMissing: true,
  });
}

/**
 * 🔵 E-5(2026-12-20) — 재투입 URL 과 **그 후보가 처음 온 출처** 를 같이 돌려준다.
 *    🔴 출처를 지어내지 않는다 — 사람이 SAME 으로 확정한 **그 행의 source** 그대로다.
 *    순서·중복 규칙·상한은 `listReviewedSameUrls` 와 **같다**(그 함수가 이것을 부른다).
 */
export async function listReviewedSameEntries(input: {
  snapshotId: string;
  originCode: string | null;
  workspaceId: string;
  limit: number;
}): Promise<{ url: string; source: ReviewSource }[]> {
  if (input.limit <= 0) return [];
  const rows = await listCandidateReviews(input);
  const urls: { url: string; source: ReviewSource }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.humanVerdict !== "SAME") continue;
    /** 🔴 저장 키와 **같은 정규화기** 로 접는다 — 두 축(snapshot/originCode)에서
     *  같은 URL 이 두 행으로 올 수 있다(부분 유니크가 둘이다 · WU-131 계약 ⒝). */
    const key = reviewKey(r.candidateUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push({ url: r.candidateUrl, source: r.source });
    if (urls.length >= input.limit) break;
  }
  return urls;
}
