/**
 * 🔵 SOURCING-CANDIDATE-UNIFIED-UX-1 ⑧ — 🔴 **금액 자격 술어의 owner 는 하나다.**
 *    집계기(`candidate-market.ts`)가 읽는 **그 집합** 을 화면도 읽는다(사본 0).
 */
import type { DomesticAggregationBasis } from "@commerce/shared";
import { isPriceDisqualifiedByObservedDifference } from "@/lib/price-disqualifying-blockers";
import { PRICE_DISQUALIFYING_BLOCKERS } from "@/lib/price-disqualifying-blockers";
/**
 * 🔵 MI-DOMESTIC-PRICE-CANDIDATE-CONSISTENCY-1 — 🔴 **판정 자격 집합도 owner 가 하나다.**
 *    집계기(`candidate-market.ts`)가 읽는 **그 집합** 을 화면도 읽는다(사본 0).
 */
import { isExcludedFromRepresentativeOverseasPrice, isPriceIneligibleByVerdict } from "@/lib/price-eligible-verdicts";
import {
  domesticMatchDisplay,
  identityMatchDisplay,
  tierDisplay,
  type MatchDisplay,
  type MatchDisplayTier,
} from "./match-display";
import type { MatchTruth } from "@commerce/crawler/src/comparison-search/match-truth";
import type { GeminiTransientRow } from "./GeminiTransientCandidates";
/**
 * 🔴 CORE-2S — **타입만** 가져온다. 이 파일은 참고가격을 **계산하지 않는다** —
 *    MI 가 이미 낸 집계(`candidateDomesticPrice` · `candidateOverseasPrice`)를
 *    「있는가 / 몇 곳인가 / 통화가 몇 개인가」로 **읽기만** 한다(환산 0 · 합산 0).
 */
import type { OverseasPriceSummary } from "./overseas-reference";
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 CORE-2AO-R1 — **CORE-2W §4-C 의 「결론에도 금액」을 «닫는다».**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CEO Production 실측 — 같은 `KRW 88,000` 이 **두 군데** 떴다:
 * ```
 * ① 🇰🇷 블록        「국내 참고가격  KRW 88,000 · 확인 1곳」      ← 금액 owner
 * ② 💡 판매 판단    「국내 참고가격은 KRW 88,000 으로 확인됐습니다」 ← CORE-2W 가 연 자리
 * ```
 * 🔴 CPO 판정(2026-10-26): 「`판매 판단` 안의 ₩88,000 숫자 제거 — **상단 가격 블록이
 *    이미 보여주므로 중복하지 않음**」 · 「숫자가 아니라 **판단 문장만**」.
 * 🟢 그래서 `referenceAmountSummary` 를 **이 파일에서 더 쓰지 않는다** — import 를
 *    지우는 것이 「결론은 금액을 만들지 않는다」의 **구조적 보증** 이다(문구 검사가
 *    아니라 **쓸 수 있는 함수가 없다**).
 * 🔴 그 함수 자체는 **지우지 않았다** — 🇰🇷/🌎 블록이 쓰는 **유일한 금액 owner** 다.
 */
import { OVERSEAS_REFERENCE_TITLE } from "./overseas-reference";
/** 🔴 WU-133 — 축의 «말» 은 별 모듈이 소유한다(가드를 엄격하게 유지하기 위해 · 그 파일 머리 주석). */
import { isCandidateInMiList } from "./candidate-eligibility";
import { candidateRelevance, isWeakCandidateRow } from "./candidate-relevance";
import { blockerText } from "./blocker-text";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-132 ①② — **MI 가 낸 후보를 「가격 비교에 쓸 것」과 「사람이 볼 것」으로 가른다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **판정하지 않는다.** 이 파일에는 점수도 verdict 도 threshold 도 없다 —
 *    MI 가 이미 낸 `matchTruth`/`crossSellerVerdict`/`priceStatus`/`soldOut` 를
 *    **읽어서 거르기만** 한다. 🔴 새 판단축을 만들면 그 순간 화면과 판정기가
 *    서로 다른 답을 낸다(`match-display.ts` 의 `mayShowCandidate` 주석과 같은 원칙).
 *
 * ── 🔴🔴 이 파일이 생긴 이유 (WU-132 전수검토의 핵심 사실) ──────────────────
 * ```
 * 「📊 시장 가격 비교」의 두 패널(DomesticShopSearch · ComparisonShopSearch)은
 * **클라이언트가 자기 검색을 돌려** `mayShowCandidate` 로 거른다 ⟹ /check 의
 * **MI verdict 를 한 번도 보지 않는다.** 그래서 「MI 가 SAME 이라 판정한 후보」가
 * 가격 비교 영역에 **구조적으로 닿지 못했다.**
 * 🟢 이 파일은 그 영역에 **MI 산출을 공급** 하기 위한 선별기다 — 영역 추가가 아니다.
 * ```
 *
 * ── 🔴 CPO ② 가 요구한 세 축 ───────────────────────────────────────────────
 * ```
 * ① SAME        MI 가 동일상품이라 판정했는가            ← tier === "SAME"
 * ② 현재 판매중  지금 팔고 있는가                        ← soldOut !== true
 * ③ 가격확인     그 숫자를 보여줘도 되는가               ← priceStatus VERIFIED_CURRENT
 * ```
 */

/**
 * 🔴 후보 하나의 **표시 등급**. 🟢 owner 둘(`domesticMatchDisplay` · `tierDisplay`)을
 *    그대로 부른다 — 어휘를 새로 만들지 않는다.
 *
 * 🔴 `matchTruth` 가 **먼저** 다(`GeminiTransientCandidates.verdictDisplay` 와 같은
 *    순서). 그 값이 없으면 교차판매처 판정값이 `MatchDisplayTier` 와 **글자가 같아**
 *    같은 owner 가 말로 바꿔 준다. 🔴 둘 다 없으면 **판정이 없다**(`null`) —
 *    「UNKNOWN」으로 지어내지 않는다.
 */
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-KR-PRICE-TIER-01 — **가격 형성대의 «분류 우선순위»**(CPO 승인 2026-11-24)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * ```
 * 1순위  CEO 직접 확정 SAME            → **확정** 형성대 (시스템 PRESUMED 여도 우선)
 * 2순위  CEO 확정 없음 + 시스템 SAME     → **확정** 형성대
 * 2순위  CEO 확정 없음 + PRESUMED_SAME  → **추정** 형성대 (§5.2 5조건 통과 시)
 *        DIFFERENT / UNKNOWN · 5조건 미통과 → **제외**
 * ```
 * 🔴 **승격이 아니다** — `matchTruth`·`verified`·`priceTier` 를 바꾸지 않고 화면 라벨도
 *    기존 판정 그대로다. 바뀌는 것은 **어느 형성대에 집계되는가** 하나다.
 * 🔴 **중복 금지** — 1순위에 든 후보는 추정 그룹에 **오지 않는다**(두 술어가 배타다).
 */
export function isCeoConfirmedSame(row: GeminiTransientRow): boolean {
  return row.ceoConfirmedSame === true;
}

/**
 * 🔴🔴 **CEO 가 「다른 상품」이라 확정했다** — 자동 판정보다 **우선** 한다(CPO §4).
 *    🔴 그래서 확정·추정 **어느 형성대에도** 들어가지 않고, MI 후보 목록에도 서지 않는다.
 * 🔴 **엇갈린 판정은 이 값이 false** 다(리더가 충돌 키를 빼 둔다) ⟹ 뒤집힌 판단이
 *    후보를 영구히 지우지 않는다(C06 이 그 반례다 · DIFFERENT → SAME 으로 바뀌었다).
 */
export function isCeoConfirmedDifferent(row: GeminiTransientRow): boolean {
  return row.ceoConfirmedDifferent === true;
}

/** 🔵 **확정** 형성대 입장 — CEO 확정 **또는** 시스템 SAME. */
export function isConfirmedSameForPrice(row: GeminiTransientRow): boolean {
  /** 🔴 **CEO DIFFERENT 가 먼저다** — 자동 SAME 이어도 들어오지 못한다. */
  if (isCeoConfirmedDifferent(row)) return false;
  return isCeoConfirmedSame(row) || transientDisplayTier(row) === "SAME";
}

/**
 * 🔵 **§5.2 가격 자격 5조건** — 🔴 표준 조항을 **그대로** 옮겼고 완화하지 않았다.
 *    🟢 ⑤의 집합은 운영 owner `PRICE_DISQUALIFYING_BLOCKERS` 를 **재사용** 한다
 *       (새 목록을 만들면 가격 정책이 둘로 갈린다).
 *    🔴 저장분은 blockers 와 conflicts 가 **합쳐져** 있으므로 둘을 같이 본다.
 */
export function passesPriceEligibility(row: GeminiTransientRow): boolean {
  const tier = transientDisplayTier(row);
  if (row.priceTier === "EXCLUDED") return false;
  if (tier !== "SAME" && tier !== "PRESUMED_SAME") return false;
  const amount = row.priceAmount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return false;
  if (!row.priceCurrency) return false;
  if (row.priceStatus === "UNVERIFIED_SEARCH") return false;
  const marks = [...(row.crossSellerBlockers ?? []), ...(row.crossSellerConflicts ?? [])];
  if (marks.some((b) => PRICE_DISQUALIFYING_BLOCKERS.has(b))) return false;
  return true;
}

/**
 * 🔵 **추정** 형성대 입장 — 🔴 **CEO 확정이 «없는»** PRESUMED_SAME 만이다.
 *    🔴 `isConfirmedSameForPrice` 와 **동시에 참이 될 수 없다**(중복 집계 0).
 */
export function isPresumedSameForPrice(row: GeminiTransientRow): boolean {
  /** 🔴 CEO DIFFERENT 는 추정에도 오지 않는다(CPO §4 「다시 노출하지 않는다」). */
  if (isCeoConfirmedDifferent(row)) return false;
  if (isConfirmedSameForPrice(row)) return false;
  if (transientDisplayTier(row) !== "PRESUMED_SAME") return false;
  return passesPriceEligibility(row);
}

export function transientDisplayTier(row: GeminiTransientRow): MatchDisplayTier | null {
  /** 🔵 CORE SPRINT 3 세션 3 — Identity(crossSellerVerdict) 먼저(match-display.ts `identityMatchDisplay`). */
  if (row.matchTruth) return identityMatchDisplay(row.matchTruth as MatchTruth, row.crossSellerVerdict).tier;
  const verdict = row.crossSellerVerdict;
  if (verdict && (DISPLAYABLE_TIERS as readonly string[]).includes(verdict)) {
    return verdict as MatchDisplayTier;
  }
  return null;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE-E2E-CLOSE-03 — **동일 «가능성» 후보**(SAME 이 아닌 것)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 CEO 육안 FAIL: 「국내/해외 후보와 가격이 화면에 없다」. 원인은 WU-152 가
 *    MI 패널을 `HIDDEN` 으로 두면서 그 안의 **출처별 후보 구역** 이 함께 사라진 것
 *    이고(CORE-E2E-CLOSE-02), 결론 영역은 `selectMiSameCandidates` 로 **SAME 만**
 *    그리므로 `PRESUMED_SAME` 후보와 그 가격이 **어디에도 없었다**.
 *
 * 🔴🔴🔴 **`selectMiSameCandidates` 를 한 글자도 바꾸지 않았다**(CPO §3·§6).
 *    그 함수는 **가격 집계 축의 선별기** 다 — 거기에 PRESUMED 를 넣으면 가격
 *    정책이 바뀐다. 🟢 그래서 **별도 선택기** 를 세워 **표시 전용** 으로 쓴다.
 *
 * 🔴 승격하지 않는다 — 화면에는 **기존 판정 그대로** 적힌다(PRESUMED 는 PRESUMED).
 * 🔴 가격이 없어도 **버리지 않는다** — 화면이 「가격 미확인」이라고 적는다(CPO §4).
 * 🔴 `SAME` 은 이 배열에 **오지 않는다** — 위 구역과 **같은 행이 두 번** 서지 않는다.
 */
export function selectPresumedCandidates(
  rows: readonly GeminiTransientRow[] | null | undefined,
  market: "KR" | "OVERSEAS",
): GeminiTransientRow[] {
  const out: GeminiTransientRow[] = [];
  if (!rows || rows.length === 0) return out;
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.market !== market) continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
    /** 🔴 등급은 **운영 owner** 가 낸 값이다(`transientDisplayTier`) — 복제 계산 0. */
    if (transientDisplayTier(row) !== "PRESUMED_SAME") continue;
    out.push(row);
  }
  return out;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-EVIDENCE-VISIBILITY-01 — **후보 리스트는 «하나» 다**
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 CEO 가 지목한 모순: 「동일하다고 **가격은 뜨는데** 후보군 리스트가 안 보인다」.
 *    원인은 공급도 Identity 도 아니고 **같은 Candidate 를 두 기준으로 걸러낸 것** 이다:
 * ```
 * 가격 축   selectMiSameCandidates   = SAME + 판매중 + VERIFIED_CURRENT
 * 표시 축   selectPresumedCandidates = PRESUMED_SAME **만**
 * ⟹ 🔴 SIMILAR 은 **어디에도 없고**, SAME 인데 품절/가격미확인이면 가격 축에서
 *       빠지면서 표시 축에도 없다 ⟹ 후보가 **사라진다**
 * ```
 *
 * 🟢 그래서 **표시용 단일 선택기** 를 세운다(CPO §3·§5).
 * 🔴🔴 **불변식(CPO §7 CAND-07)** — `selectMiSameCandidates(...).priced` 의 모든 행은
 *    이 배열에 **반드시 있다**. 코드로 보장되는 이유: 여기서는 **품절·가격상태로
 *    걸러내지 않는다**(등급만 본다) 그리고 `priced` 는 **SAME** 이고 SAME 은 A 군이다.
 *
 * 🔴🔴🔴 **가격 «집계» 정책은 한 글자도 바꾸지 않는다**(CPO §4-B·§8) —
 *    `selectMiSameCandidates` 는 그대로다. 「후보군을 넓히는 것」과 「가격 집계를
 *    넓히는 것」은 **다른 일** 이다.
 */
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-CAP-AND-LABEL-01 — **군이 둘에서 «셋» 이 됐다**(CPO 2026-10-31)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 실측이 문제를 드러냈다(CORE-E2E-CANDIDATE-02) — `PRESUMED_SAME` 이 `SAME` 과
 *    **같은 군** 이라 화면이 둘을 「🟢 동일상품 가능성 높음」으로 **똑같이** 말했다.
 *    그래서 사람이 DIFFERENT 라 한 후보 3건이 그 배지를 달고 섰다
 *    (S4 donokids · S4 junioredition · S6 ladida — 전부 `PRESUMED_SAME`).
 *
 * 🔴🔴🔴 **CPO 가 고른 길은 「후보를 숨기는 것」이 아니다** —
 * > 「후보를 줄이는 게 아니라 셀러에게 **불확실성을 정확히** 보여주는 방향」
 *    ⟹ 🟢 **Recall 유지 · 표현만 verdict 에 맞게 분리.**
 *
 * 🔴 그래서 바뀌지 않는 것 — Identity threshold **0** · 8축 **0** ·
 *    가격 집계(`selectMiSameCandidates`) **0** · `SIMILAR` 표시 정책 **0** ·
 *    제외 집합(`CONFLICT` · 판정없음 · Evidence 없는 `UNKNOWN`) **0**.
 */
export type CandidateListGroup = "LIKELY" | "PRESUMED" | "POSSIBLE";

/**
 * 🟢 A 군 — **식별자로 확인된 동일상품.** 반드시 리스트에 선다(가격 없으면 「가격 미확인」).
 * 🔴 `SAME_MODEL_OPTION_DIFF` 는 여기 **그대로 둔다** — CPO 표가 그 등급을 **따로 말하지
 *    않았고**, 그것은 「추정」이 아니라 **같은 모델의 옵션 차이**(식별 확인됨)다.
 *    🔴 임의로 새 군을 만들지 않았다 — 분리가 필요하면 CPO 가 지정한다.
 */
const LIKELY_TIERS: readonly string[] = ["SAME", "SAME_MODEL_OPTION_DIFF"];
/**
 * 🟡 **새 군 — 추정.** `PRESUMED_SAME` 은 리스트에 **그대로 서지만**(Recall 유지)
 * 🔴 `SAME` 과 **같은 말을 쓰지 않는다.** 그것이 이 WU 가 고친 전부다.
 */
const PRESUMED_TIERS: readonly string[] = ["PRESUMED_SAME"];
/**
 * ══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 IDENTITY-CANDIDATE-VISUAL-REVIEW-01 — **`SIMILAR` 를 후보군에서 뺀다**(CPO ⒝)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **빈 배열이다.** 전에는 `["SIMILAR"]` 였고 그 등급이 C 군으로 섰다.
 *
 * ── 🔴 왜 «SIMILAR 만» 빼고 C 군 자체는 남기는가 (CPO 확정) ────────────────
 * 처음 지시는 「후보 리스트 = SAME + PRESUMED_SAME」이었다. 🔴 글자대로 하면 C 군이
 * 통째로 사라지는데 **실측에서 C 군의 내용이 그것이 아니었다**:
 * ```
 * 도달 33 중 C 군 **3건** — `SIMILAR` **0건** ·
 *   품번만 충돌한 참고 후보(`isModelCodeOnlyReference`) **3건**
 *   그중 🔴 **CEO SAME 2건** — cemarose.ca CAD 56 · bobochoses.com EUR 35(가격 보유)
 * ```
 * 🔴🔴 C 군을 통째로 지우면 **가격 있는 CEO SAME 2건이 화면에서 사라진다** — 그것은
 *    같은 지시서가 **FAIL 로 규정한 모양** 이다(§11). 🟢 CPO 가 그 실측을 보고
 *    ⒝(「`SIMILAR` 판정만 제외 · `POSSIBLE` 일괄 제외 금지」)로 확정했다.
 *
 * 🔴 **재분류하지 않았다** — `SIMILAR` 를 올리지도, 품번충돌 후보를 `SIMILAR` 로
 *    내리지도 않았다(CPO 명시). 바뀐 것은 **UI 필터 하나** 다.
 * 🔴 `UNKNOWN` 은 전에도 등급만으로는 안 들어왔고 **지금도 안 들어온다**.
 * 🟢 아래 `isModelCodeOnlyReference` 분기는 **그대로** 다(CANDIDATE-POSSIBLE-CONFLICT-01 보존).
 */
const POSSIBLE_TIERS: readonly string[] = [];

/**
 * 🔴🔴 **「Evidence 가 사실상 없는 UNKNOWN」을 가른다**(CPO §4-C).
 *    🟢 새 점수를 만들지 않는다 — **운영이 이미 낸 칸** 이 있는지만 본다.
 *    🔴 `matchTruth` 는 Identity 가 **증거를 보고** 낸 값이다. 그것이 있으면
 *       「판단할 근거가 있었다」가 참이고, 없으면 등급의 출처가 verdict 하나다.
 */
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-POSSIBLE-CONFLICT-01 — **품번만 충돌한 «참고» 후보**(CPO 2026-10-31)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 실제 후보 하나로 판정된 **좁은 예외** 다 — `B226AB046`(bobochoses.com).
 * ```
 * 원상품 B226AC010  Booty Ghosts **Long Sleeve** T-Shirt   KIDS  2-3Y~12-13Y
 * 후보   B226AB046  Booty Ghosts T-shirt                   BABY  3M~24M
 * 일치   브랜드 · 색상(heather grey) · 소재(organic cotton 100%) · 카테고리 ·
 *        원산지(Portugal) · 시즌(AW26) · 핵심 상품명(booty ghosts shirt)
 * 충돌   MODEL_CODE 하나뿐 (blockers 는 **빈 배열**)
 * ```
 * 🔴 **CEO GT 가 소매 길이 차이를 DIFFERENT 로 판단한 전례가 있다** ⟹ `SAME` 계열
 *    승격 **금지**. 🟢 그러나 버리기엔 증거가 너무 일치한다 ⟹ **참고 후보로 살린다.**
 *
 * ── 🔴 Identity 를 건드리지 않는다 ─────────────────────────────────────────
 * verdict 는 **`CONFLICT` 그대로** 다. threshold 0 · 8축 0 · `matchTruth` 0 ·
 * `MODEL_CODE` conflict 제거 0 · AB↔AC 일반 SAME 처리 0 · baby/kids 일반 SAME 0.
 * 🔴 **소매 길이 축(SLEEVE_LENGTH)을 만들지 않았다**(CPO §5 금지).
 *
 * ── 🟢 CPO §2 의 네 조건을 «운영 산출» 로 번역했다(문자열 파싱 0) ──────────
 * ```
 * CPO 조건            이 술어가 보장하는 방식
 * brand match        BRAND_MISMATCH·BRAND_UNCONFIRMED 는 **blockers** 에 실린다 ⟹ 빈 blockers
 * title overlap      NO_TITLE_OVERLAP 도 **blockers** 다              ⟹ 빈 blockers
 * category match     CATEGORY 충돌은 **conflicts** 에 실린다          ⟹ conflicts 가 MODEL_CODE 하나
 * 추가 Evidence 충분  운영이 이미 적은 `matchReasons` 가 비어 있지 않다 + 제목이 있다
 * ```
 * 🔴 그래서 §6 의 제외 목록이 **구조적으로** 지켜진다 — 복수 conflict(길이>1) ·
 *    `COMPOSITION`/`CATEGORY` 충돌(conflicts) · `BRAND_MISMATCH`(blockers) ·
 *    Evidence 없는 후보(`matchReasons` 빈 배열) 전부 여기서 떨어진다.
 * 🔴 **「CONFLICT 면 다 보여준다」가 아니다.**
 */
const MODEL_CODE_CONFLICT = "MODEL_CODE";

function isModelCodeOnlyReference(row: GeminiTransientRow): boolean {
  const conflicts = row.crossSellerConflicts ?? [];
  /** 🔴 **유일한** 명시적 충돌이 품번일 때만. 하나라도 더 있으면 참고 후보가 아니다. */
  if (conflicts.length !== 1 || conflicts[0] !== MODEL_CODE_CONFLICT) return false;
  /** 🔴 blockers 가 하나라도 있으면 브랜드/제목겹침이 확인되지 않은 것이다. */
  if ((row.crossSellerBlockers?.length ?? 0) > 0) return false;
  /** 🔴 「상당한 공통 Evidence」의 최소 조건 — 제목이 있고 판정 이유가 적혀 있다. */
  return Boolean(row.title) && (row.matchReasons?.length ?? 0) > 0;
}

/**
 * 🔴🔴 **충돌 토큰은 «두 배열» 에 흩어져 있다** — 저장분 복원 경로가
 *    blocker 를 `crossSellerConflicts` 에 합쳐 넣는다(`saved-candidate-rows.ts:149`).
 *    🔴 한쪽만 보면 저장된 후보의 충돌을 **못 본다**.
 */
function identityConflictTokens(row: GeminiTransientRow): string[] {
  return [...(row.crossSellerBlockers ?? []), ...(row.crossSellerConflicts ?? [])];
}

function hasIdentityEvidence(row: GeminiTransientRow): boolean {
  if (row.matchTruth) return true;
  /** 🟢 제목이 있고 판정 이유가 하나라도 적혔으면 셀러가 눈으로 가릴 수 있다. */
  return Boolean(row.title) && (row.matchReasons?.length ?? 0) > 0;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-P0-CROSS-MARKET-COMPLETION-01 D — **「전체」 축을 «파생» 으로 신설한다**
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **고치는 문제** — 이 선택기는 시장을 **둘** 로만 갈랐다(`"KR" | "OVERSEAS"`).
 *    그런데 후보의 시장은 **셋** 이다 — `classifyCandidateMarket` 이 증거가 일치할
 *    때만 KR/OVERSEAS 를 단정하고 그 밖은 **`UNKNOWN`** 으로 둔다(통화 단독 결정 금지).
 *    ⟹ 🔴 **시장을 확정하지 못한 후보는 두 리스트 «어디에도» 서지 않았다.**
 *    실측 선례(WU-140 ④) — `beaumonde.co.kr` 은 human SAME 인 `.kr` 인데 **가격이
 *    없어 market UNKNOWN** 이라 🇰🇷 칸이 「후보를 찾지 못했습니다」라고 **거짓** 을 말했다.
 *    그때는 **문장 하나로** 메웠고, 이번에 **축으로** 닫는다.
 *
 * 🟢 **CPO 가 고정한 목표 구조가 셋이다** — **All / Domestic / Overseas.**
 *    「전체」는 국내·해외의 **합이 아니라 상위 집합** 이다(시장 미확정분을 포함한다).
 *
 * 🔴🔴 **정책을 한 글자도 바꾸지 않는다** — 이것은 «표시 범위» 축이다:
 * ```
 * 등급(`transientDisplayTier`)        그대로   — 복제 계산 0
 * 제외 규칙(CONFLICT · Evidence 없는 UNKNOWN)  그대로
 * SAME 기준 · 가격 적격성 · 환산 · 금액 집계   그대로(이 파일은 금액을 만들지 않는다)
 * `row.market` 값 자체                그대로   — 재분류 0 · 「UNKNOWN 을 KR 로」 금지
 * 기존 KR/OVERSEAS 호출의 산출         🟢 **불변**(아래 `rowInScope` 가 같은 조건을 쓴다)
 * ```
 * 🔴 **`UNKNOWN` 을 어느 시장으로도 «승격» 하지 않는다.** 전체 리스트에 서는 것과
 *    「국내다/해외다」라고 말하는 것은 다른 일이다.
 */
export type CandidateListScope = "ALL" | "KR" | "OVERSEAS";

/**
 * 🟢 범위 술어 — 🔴 분기가 둘로 갈리지 않게 **한 군데** 에 둔다.
 * 🔴 `"ALL"` 은 **필터를 걸지 않는다**(시장 미확정 후보를 포함하는 것이 이 축의 목적이다).
 */
export function rowInScope(row: GeminiTransientRow, scope: CandidateListScope): boolean {
  return scope === "ALL" ? true : row.market === scope;
}

/**
 * 🔵🔵 MI-CANDIDATE-ELIGIBILITY-01 · INTAKE-ELIGIBILITY(CPO 승인 2026-12-27) — **원상품과의 연결 자격.**
 * 🔴 owner 는 `candidate-eligibility` 하나다 — 검토 대기와 소싱 후보 목록이 **같은 술어** 를 쓴다
 *    (두 벌이면 같은 후보를 두 목록이 다르게 말한다 — 실측: 검토 대기 0건인데 후보 목록에 Hugo Boss 재킷).
 */
/**
 * 🔵 WEAK-EVIDENCE-KEEP(CPO 2026-12-27 · D ④) — **자격 술어가 판단할 수 없는 국내 행.**
 * 🔴 자격 술어는 한국어 음역(「보보쇼즈 허그 헤어리 몬스터」)을 영문 원상품과 잇지 못한다(WU-150 실측:
 *    복원 국내분 전건 `GENERIC_TOKENS_ONLY`). 그 «판단 불가» 를 「무관」으로 취급해 검토 대기에서 지우면
 *    진짜 국내 동일상품(사람 SAME)이 사람에게 닿지 않는다 ⟹ 해외가 아닌 행 + 한글 제목이면 검토 대기에 남긴다.
 * 🔴 **검토 대기 진입만** 이다 — 판정·가격 집계·동일상품 인정과 무관하다.
 */
export function isUnjudgeableKoreanTitle(row: GeminiTransientRow): boolean {
  return row.market !== "OVERSEAS" && /[가-힣]/.test(row.title ?? "");
}

export function rowPassesOriginEligibility(
  row: GeminiTransientRow,
  origin: { brand?: string | null; modelCode?: string | null; title?: string | null },
): boolean {
  return isCandidateInMiList({
    originBrand: origin.brand ?? null,
    originModelCode: origin.modelCode ?? null,
    originTitle: origin.title ?? null,
    candidateBrand: row.brand ?? null,
    candidateModelCode: row.modelCode ?? null,
    candidateTitle: row.title ?? null,
    /** 🟢 MCQ-02 — 운영 품번 확인 건초더미의 한 칸(`confirmBrandCodeInEvidence`). */
    candidateUrl: row.discoveredUrl ?? null,
    /** 🟢 제목이 손상돼도 **설명 원문** 으로 살아날 수 있다(coupleshot 실측). */
    candidateDescription: row.description ?? null,
    conflicts: identityConflictTokens(row),
  });
}

/**
 * 🔵 CANDIDATE-EVIDENCE-VISIBILITY-01 — **셀러가 보는 후보 리스트.**
 *
 * 🔴 제외(C 군): `CONFLICT` · 등급을 못 낸 행 · Evidence 없는 `UNKNOWN`.
 * 🔴 **승격하지 않는다** — 각 행의 판정은 그대로 남고 `group` 만 더한다.
 * 🔴 같은 URL 은 한 번만(기존 두 선택기와 같은 규칙).
 */
/** 🔵 MI-SIMPLE-SAME-02(CEO 결정 2026-12-31) — 해외 후보 목록은 최대 10곳만 보여준다. */
export const OVERSEAS_LIST_MAX = 10;

/**
 * 🔵 MI-SIMPLE-SAME-02 — 해외 목록 우선순위: 재고 판매중 확인 → 재고 미확인 → 품절, 같은 단계 안에서는 원화 환산가가 싼 순.
 *    목록이 `max` 를 넘을 때만 정렬해 상위 `max` 곳을 돌려준다(전체 수는 호출부가 따로 센다). 🔴 판정 · 집계는 바꾸지 않는다(표시 순서와 개수만).
 */
export function capOverseasCandidateList<T extends { row: { soldOut?: boolean | null; priceKrwDerived?: number | null } }>(
  list: readonly T[],
  max: number = OVERSEAS_LIST_MAX,
): T[] {
  /** 10곳 이하면 기존 순서 그대로(CEO 지시 — 많을 때만 줄인다). */
  if (list.length <= max) return [...list];
  const stockRank = (s: boolean | null | undefined) => (s === false ? 0 : s === true ? 2 : 1);
  const price = (p: number | null | undefined) => (typeof p === "number" && Number.isFinite(p) && p > 0 ? p : Number.POSITIVE_INFINITY);
  return [...list]
    .sort((a, b) => stockRank(a.row.soldOut) - stockRank(b.row.soldOut) || price(a.row.priceKrwDerived) - price(b.row.priceKrwDerived))
    .slice(0, max);
}

export function selectCandidateList(
  rows: readonly GeminiTransientRow[] | null | undefined,
  market: CandidateListScope,
  /**
   * 🔵 INTAKE-ELIGIBILITY — 원상품을 받으면 «동일상품 추정» 군에 검토 대기와 같은 자격 검사를 건다.
   * 🔴 선택 인자다 — 안 넘기면 동작 불변. 🔴 판정(verdict)·가격 집계는 바꾸지 않는다.
   */
  origin?: { brand?: string | null; modelCode?: string | null; title?: string | null } | null,
): Array<{ row: GeminiTransientRow; group: CandidateListGroup }> {
  const out: Array<{ row: GeminiTransientRow; group: CandidateListGroup }> = [];
  if (!rows || rows.length === 0) return out;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!rowInScope(row, market)) continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
    /** 🔴 등급은 **운영 owner** 가 낸 값이다(`transientDisplayTier`) — 복제 계산 0. */
    const tier = transientDisplayTier(row);
    if (!tier) continue;
    if (LIKELY_TIERS.includes(tier)) {
      out.push({ row, group: "LIKELY" });
      continue;
    }
    /**
     * 🔵 CANDIDATE-CAP-AND-LABEL-01 — **추정은 서지만 말이 다르다.**
     * 🔴 `hasIdentityEvidence` 를 **요구하지 않는다** — CPO 표가 Evidence 조건을
     *    `SIMILAR` 에만 달았고, 여기에 더하면 **후보가 줄어든다**(Recall 유지가 원칙).
     */
    if (PRESUMED_TIERS.includes(tier)) {
      /**
       * 🔵 INTAKE-ELIGIBILITY — 원상품과 연결 근거가 없는 «해외» 추정(다른 브랜드·일반 상품)은 세우지 않는다.
       * 🔴🔴 **해외 행에만 건다.** 자격 술어는 한국어 음역(「보보쇼즈 허그 헤어리 몬스터」)을 영문 원상품과
       *    잇지 못한다(WU-150 실측: 복원 국내분 전건 `GENERIC_TOKENS_ONLY`). 국내에 걸면 **진짜 국내 동일상품**
       *    (donokids·biskuit — 사람 SAME)이 목록에서 사라진다 ⟹ 국내·시장 미확정 행은 기존 동작 그대로.
       */
      if (origin && row.market === "OVERSEAS" && !rowPassesOriginEligibility(row, origin)) continue;
      out.push({ row, group: "PRESUMED" });
      continue;
    }
    if (POSSIBLE_TIERS.includes(tier) && hasIdentityEvidence(row)) {
      out.push({ row, group: "POSSIBLE" });
      continue;
    }
    /**
     * 🔵 CANDIDATE-POSSIBLE-CONFLICT-01 — **품번만 충돌한 참고 후보**(CPO §2·§7).
     * 🔴 `SIMILAR` 과 **같은 참고 영역** 에 둔다(새 군을 만들지 않았다 · CPO §7).
     * 🔴 verdict 는 `CONFLICT` 그대로이고 **가격 축에는 들어가지 않는다**
     *    (`selectMiSameCandidates` 는 `SAME` 만 본다 — 한 글자도 바꾸지 않았다).
     */
    if (tier === "CONFLICT" && isModelCodeOnlyReference(row)) {
      out.push({ row, group: "POSSIBLE" });
      continue;
    }
    /** 🔴 그 밖의 `CONFLICT` · Evidence 없는 `UNKNOWN` 은 **주 리스트에 오지 않는다**. */
  }
  return out;
}

/**
 * 🟢 리스트의 말 — 🔴 내부 토큰(tier·matchTruth)을 글자로 쓰지 않는다(CPO §6).
 *
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-UX-REFINE-01 U1 — **시장별이다**(CPO 확정 2026-11-01)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 `MarketColumn`(MarketPriceComparison.tsx)은 **국내·해외가 공유하는 컴포넌트** 다.
 *    한 줄짜리 상수로 두면 🇰🇷 국내 칸에 「해외 소싱 후보」가 뜬다 — **화면이 거짓말한다.**
 * 🟢 그래서 `Record` 로 갈랐다. 🔴 **새 패턴이 아니다** — 이 파일의 `PRICE_GUIDE_TITLE`
 *    이 이미 같은 모양이다(같은 문제를 같은 방법으로 푼다).
 * 🔴 「N곳」은 여기 넣지 않는다 — 개수는 화면에서 `list.length` 로 **파생** 한다.
 *    상수에 넣으면 그 숫자가 실제 행 수와 조용히 갈라진다.
 */
export const CANDIDATE_LIST_HEADING: Record<CandidateListScope, string> = {
  /**
   * 🔴 **「전체 = 국내 + 해외」로 읽히게 쓰지 않는다** — 시장을 확정하지 못한 후보가
   *    여기에만 서기 때문이다. 그래서 「시장 구분 없이」를 말에 담는다.
   * 🔴 기존 두 문장은 **글자 그대로 유지** 한다(계약이 그 글자를 본다).
   */
  ALL: "전체 소싱 후보",
  KR: "국내 소싱 후보",
  OVERSEAS: "해외 소싱 후보",
};
/**
 * 🔴 **시장명을 넣지 않는다.** 국내·해외가 **같은 문장** 을 쓴다 —
 *    CPO: 「국내와 해외를 일부러 다르게 만들지 않는다」.
 */
export const CANDIDATE_LIST_NOTE = "원상품과 같거나 같을 가능성이 높은 판매처입니다.";
/**
 * 🔵 CANDIDATE-CAP-AND-LABEL-01 — **CPO 가 글자를 고정했다.**
 * 🔴 「🟡 유사 · 동일상품 가능성 있음」이 **「🟡 유사상품 · 참고」로 바뀌었다** —
 *    전 문구는 `SIMILAR` 에까지 「동일상품 가능성」을 말해서 세 등급이 **한 덩어리** 로 읽혔다.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * 🔵🔵 IDENTITY-CANDIDATE-VISUAL-REVIEW-01 — **C 군의 «말» 도 같이 고쳐야 한다**
 * ══════════════════════════════════════════════════════════════════════════
 * 🔴 `SIMILAR` 를 빼자 C 군에 남는 것은 **품번만 충돌한 참고 후보** 뿐이다.
 *    그 상태에서 「🟡 **유사상품** · 참고」를 그대로 두면 **화면이 거짓말한다** —
 *    🔴 실측으로 그 자리에 **CEO SAME 2건**(가격 보유)이 있고, 그것을 「유사상품」이라
 *    적으면 **이번 WU 의 목적(CEO 육안 재판단)을 망가뜨린다**.
 * 🟢 CPO 문장을 그대로 쓴다 — 「`POSSIBLE` 은 유사상품이라는 의미가 아니라 **품번 충돌이
 *    있지만 후보로 살려놓은 상태**」.
 * 🔴 「동일상품」을 넣지 않는다 — 그 금지는 `ccl-01` 이 잠근 것이고 **풀지 않았다**
 *    (품번이 충돌한 상태에서 「동일상품」이라 적는 것은 과한 단정이다).
 */
export const CANDIDATE_GROUP_LABEL: Record<CandidateListGroup, string> = {
  LIKELY: "🟢 동일상품 가능성 높음",
  PRESUMED: "🟡 동일상품 추정",
  POSSIBLE: "🟡 품번 충돌 · 참고",
};
/**
 * 🔵 CANDIDATE-UX-REFINE-01 U2 — **그룹의 «뜻» 을 한 줄로 적는다.**
 *
 * 🔴 `CANDIDATE_GROUP_LABEL` 은 **한 글자도 바꾸지 않는다**(`ccl-01` 이 세 글자와
 *    부정 단언 둘을 잠갔다). 이 상수는 그 **옆에 서는 설명** 이다.
 * 🟢 U6 tooltip 이 **이 값을 그대로 재사용** 한다 — 두 벌을 만들면 갈라진다.
 * 🔴 `POSSIBLE` 문장에 「동일상품」·「유사상품」을 쓰지 않는다 —
 *    품번이 충돌한 상태에서 「동일상품」은 과한 단정이고(`ccl-01` 금지),
 *    「유사상품」은 그 군의 실제 내용이 아니다(실측으로 CEO SAME 2건이 거기 있었다).
 */
/**
 * 🔵 U3 — **그룹 렌더 순서의 owner.**
 *
 * 🔴 `selectCandidateList` 의 push 순서를 화면에서 **복제하지 않는다** — 복제하면
 *    한쪽만 바뀌었을 때 둘이 조용히 갈라진다. 🟢 순서를 **한 곳에서** 선언한다.
 * 🔴 「🟢 유력 → 🟡 추정 → 🟡 품번충돌」은 셀러가 **먼저 볼 것이 위에** 오는 순서다.
 */
export const CANDIDATE_GROUP_ORDER: readonly CandidateListGroup[] = [
  "LIKELY",
  "PRESUMED",
  "POSSIBLE",
];

export const CANDIDATE_GROUP_NOTE: Record<CandidateListGroup, string> = {
  LIKELY: "상품 정보가 강하게 일치하는 후보입니다.",
  PRESUMED:
    "핵심 정보는 상당히 일치하지만 일부 정보가 확인되지 않아 동일상품으로 추정한 후보입니다.",
  POSSIBLE: "상품 정보는 참고할 가치가 있지만 품번이 달라 별도로 확인해야 하는 후보입니다.",
};

/**
 * 🔴 「후보가 없다」와 「조회하지 않았다」는 다른 사실이다(WU-130 ② 유지).
 * 🔵 U7 — 🔴 **시장별이다**(U1 과 같은 이유 · 공유 컴포넌트).
 * 🔴 **식별자 이름을 바꾸지 않는다** — `core-e2e-close-03-presumed-area.test.ts` 가
 *    이 이름을 **소스 텍스트 앵커** 로 써서 구간을 자른다. 이름/위치를 옮기면
 *    「구역이 사라졌다」가 아니라 **slice 경계가 깨져** 모호한 FAIL 이 난다.
 */
export const CANDIDATE_LIST_EMPTY: Record<CandidateListScope, string> = {
  /** 🔴 전체가 비면 **국내·해외도 반드시 비어 있다**(상위 집합이므로) — 그 말을 섞지 않는다. */
  ALL: "소싱 후보가 없습니다",
  KR: "국내 소싱 후보가 없습니다",
  OVERSEAS: "해외 소싱 후보가 없습니다",
};

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-IDENTITY-REVIEW-COMPLETION-01 P0-4 — **사람이 볼 «비교목록표»**
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **고치는 문제** — 위 `selectCandidateList`(셀러용)에는 **제외 규칙** 이 있다:
 *    `CONFLICT` · 등급을 못 낸 행 · Evidence 없는 `UNKNOWN` 은 **주 리스트에 오지 않는다**.
 *    그 규칙은 셀러 화면에서 **맞다**(2026-09-19 「유력 후보 5건」 사고의 방지 장치).
 *    🔴 그런데 **CPO·CEO 가 직접 판단해야 하는 후보가 정확히 그 제외분** 이다
 *    ⟹ 지금은 그 후보를 **사람이 볼 창구가 없다.**
 *
 * 🟢 그래서 **별도 선택기** 를 둔다 — 같은 `rows` · 같은 판정값 · **승격 0**.
 * 🔴 셀러용 `selectCandidateList` 를 **한 글자도 바꾸지 않았다**(그 화면은 그대로다).
 * 🔴 **판정을 바꾸지 않는다** — `crossSellerVerdict`·`matchTruth`·`priceTier` 는 **그대로**
 *    남고 `reasons`(왜 검토 대상인가)만 더한다. SAME 기준·차단 조건·가격 **0 변경**.
 */
export type ReviewReason =
  | "UNKNOWN_VERDICT"
  | "HOLD_FOR_REVIEW"
  | "BLOCKED"
  | "EVIDENCE_CONFLICT"
  | "IDENTITY_INCOMPLETE"
  /** 🔵 MI-SELLER-VERDICT-TO-PRICE-01 — 판정 SAME 이지만 근거가 상품명/여러 특징뿐이라 국내 가격 집계가 판매자 확인을 기다린다. */
  | "SELLER_CONFIRMATION";

/** 🟢 사람이 읽는 말 — 🔴 내부 토큰(tier·matchTruth)을 글자로 쓰지 않는다. */
export const REVIEW_REASON_LABEL: Record<ReviewReason, string> = {
  UNKNOWN_VERDICT: "판단 불가",
  HOLD_FOR_REVIEW: "추가 확인 필요",
  BLOCKED: "자동 판정 차단",
  EVIDENCE_CONFLICT: "근거 충돌",
  IDENTITY_INCOMPLETE: "핵심 식별정보 부족",
  SELLER_CONFIRMATION: "판매자 확인 필요(국내 가격 반영 대기)",
};

/**
 * 🔵🔵 MI-SELLER-VERDICT-TO-PRICE-01 — **판매자 확인으로 국내 가격 집계가 열리는 제외 사유.**
 *    서버 owner(`domesticAggregationEligibility`)의 SELLER_CONFIRMATION_REQUIRED 와 같은 두 근거다.
 *    🔴 이 사유로 검토 대기에 세우는 것은 **입구** 뿐이다 — 판정·자격은 서버가 다음 조회에서 다시 낸다.
 */
const SELLER_CONFIRMABLE_EXCLUSIONS: ReadonlySet<string> = new Set(["BASIS_NAME_ONLY", "BASIS_AXIS_SCORE"]);
export function awaitsSellerConfirmation(row: GeminiTransientRow): boolean {
  return row.market === "KR" && SELLER_CONFIRMABLE_EXCLUSIONS.has(row.domesticPriceExclusion ?? "");
}

/** 🔴 보류 등급 — **기존 집합을 재사용** 한다(새 등급 어휘 0). */
const REVIEW_HOLD_TIERS: readonly MatchDisplayTier[] = ["PRESUMED_SAME", "SIMILAR"];

/**
 * 🟢 **핵심 식별정보가 부족한가** — 브랜드·품번·상품명 셋 중 **둘 이상** 을 모르면 그렇다.
 * 🔴 행이 들고 있는 것으로만 판단한다 — 추론·추정 **0**.
 * 🔴 「근거가 적혔는가」로 본다(`matchReasons`) — 판정기가 그 축을 **실제로 본 흔적** 이다.
 */
export function identityIncomplete(row: GeminiTransientRow): boolean {
  const reasons = row.matchReasons ?? [];
  const hasTitle = Boolean(row.title && row.title.trim().length > 0);
  const mentions = (needle: string) => reasons.some((r) => r.includes(needle));
  const known = [hasTitle, mentions("브랜드"), mentions("품번") || mentions("상품코드")].filter(Boolean).length;
  return known <= 1;
}

/**
 * 🟢 **비교목록표** — 판단이 어려운 후보를 **누락 없이** 모은다.
 *
 * 등록 대상(CPO §5) — ① `UNKNOWN` ② `PRESUMED_SAME`·`SIMILAR` 보류
 * ③ 차단 사유 보유 ④ 근거 충돌(🔴 품번 충돌 `CONFLICT` 가 여기 든다) ⑤ 식별정보 부족.
 * 🔴 제외 — 확정 `SAME`(자동 판정이 끝났다) · **근거가 하나도 없는 행**(사람이 볼 것이 없다).
 *
 * 🔴 같은 URL 은 한 번만 · `scope` 는 `CandidateListScope` 를 **그대로** 쓴다(전체/국내/해외 공용).
 */
export function selectReviewQueue(
  rows: readonly GeminiTransientRow[] | null | undefined,
  scope: CandidateListScope = "ALL",
  /**
   * 🔵🔵 MI-CANDIDATE-ELIGIBILITY-01 — **원상품을 받으면 진입 자격을 본다.**
   *
   * 🔴 **선택 인자다** — 안 넘기면 **동작이 한 글자도 바뀌지 않는다**(기존 호출부 불변).
   * 🔴🔴 왜 필요한가 — CEO 실측(22건)에서 Versace·Diesel·Ralph Lauren 이
   *    검토 대기에 섰다. 그 후보의 「근거」는 **상품군·색상·대상** 같은 일반 축뿐이다.
   * 🟢 그 판단은 이 파일이 하지 않는다 — `candidate-eligibility` 하나가 owner 다
   *    (🔴 두 벌로 만들면 후보 표와 검토 대기가 **다른 답** 을 낸다).
   */
  origin?: { brand?: string | null; modelCode?: string | null; title?: string | null } | null,
): Array<{ row: GeminiTransientRow; reasons: ReviewReason[] }> {
  const out: Array<{ row: GeminiTransientRow; reasons: ReviewReason[] }> = [];
  if (!rows || rows.length === 0) return out;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!rowInScope(row, scope)) continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
    /** 🔴 등급은 **운영 owner** 가 낸 값이다 — 복제 계산 0. */
    /**
     * 🔵 REVIEW-ENTRY-01(CPO 승인 2026-12-28) — **사람이 이미 판정한 후보는 «검토 대기» 가 아니다.**
     *    전에는 이 선택기가 사람 판정을 보지 않아 보류·유사 후보가 SAME/DIFFERENT 저장 뒤에도 남았다.
     *    🔴 판정 자체(가격 적격성·MI)는 바꾸지 않는다 — 검토 대기 목록(상세·목록 배지 공통)에서만 빠진다.
     */
    if (isCeoConfirmedSame(row) || isCeoConfirmedDifferent(row)) continue;
    const tier = transientDisplayTier(row);
    /**
     * 🟢 확정 SAME 은 자동 판정이 끝났다 — 검토 대기에 넣지 않는다.
     * 🔵 MI-SELLER-VERDICT-TO-PRICE-01 — 🔴 **예외 하나**: 서버가 국내 가격 집계를 «판매자 확인 대기» 로 뺀
     *    SAME(상품명/여러 특징 근거)은 판매자가 확정할 입구가 이 자리 말고는 없다(화면이 「확정하면 반영」을 안내한다).
     */
    const sellerConfirmation = tier === "SAME" && awaitsSellerConfirmation(row);
    if (tier === "SAME" && !sellerConfirmation) continue;
    /**
     * 🔴🔴 **근거가 아예 없는 행은 넣지 않는다 — 이 줄이 빠져 기존 계약이 FAIL 했다.**
     *
     * `core-e2e-close-04 S-3`(「근거 없는 SIMILAR 은 행도 서지 않는다」 · CPO §4-C)와
     * `core-e2e-close-05 R-6` 이 그것을 문다. 🟢 그 가드가 맞다 — `matchTruth` 도
     * `matchReasons` 도 없는 후보는 **사람이 비교할 것이 없다**(화면에 세우면 노이즈다).
     * 🔴 그리고 그것이 이 선별기 머리 주석이 이미 적어 둔 규칙이다(「근거가 하나도
     *    없는 행은 제외」) — 1차 구현의 `IDENTITY_INCOMPLETE` 가 그 행을 **되살렸다**.
     * 🟢 술어를 **새로 만들지 않았다** — 같은 파일의 `hasIdentityEvidence` 하나다.
     */
    if (!hasIdentityEvidence(row)) continue;
    /**
     * 🔴🔴 **진입 자격 — 원상품이 주어졌을 때만 본다.**
     *    🔴 「확인 불가」는 **거르지 않는다**(술어가 `EXCLUDED` 만 막는다) —
     *       원문을 못 받은 것을 「무관」으로 취급하면 CPO §2 를 어긴다.
     */
    if (origin && !rowPassesOriginEligibility(row, origin) && !isUnjudgeableKoreanTitle(row)) continue;
    /**
     * 🔵 CANDIDATE-RELEVANCE-01(CPO 2026-12-28) — 약한 후보는 «관련성 최소 기준» 을 넘어야 검토 대기에 선다.
     *    🔴 저장(D)은 그대로 · 판정·가격 집계 무관 · 정식 판정 행은 이 줄을 타지 않는다.
     */
    if (isWeakCandidateRow(row) && candidateRelevance(row, origin) === "EXCLUDE") continue;

    const reasons: ReviewReason[] = [];
    if ((row.crossSellerConflicts?.length ?? 0) > 0) reasons.push("EVIDENCE_CONFLICT");
    if ((row.crossSellerBlockers?.length ?? 0) > 0) reasons.push("BLOCKED");
    if (tier && REVIEW_HOLD_TIERS.includes(tier)) reasons.push("HOLD_FOR_REVIEW");
    if (tier === "UNKNOWN" || tier === null) reasons.push("UNKNOWN_VERDICT");
    if (identityIncomplete(row)) reasons.push("IDENTITY_INCOMPLETE");
    if (sellerConfirmation) reasons.push("SELLER_CONFIRMATION");

    /** 🔴 근거가 하나도 없으면 넣지 않는다 — 🟢 넷 중 하나라도 있으면 **반드시 선다**(누락 0). */
    if (reasons.length === 0) continue;
    out.push({ row, reasons });
  }
  return out;
}

/** 🟢 비교목록표의 말 — 🔴 셀러 화면의 글자를 재사용하지 않는다(용도가 다르다). */
export const REVIEW_QUEUE_HEADING = "검토 대기 후보";
export const REVIEW_QUEUE_NOTE =
  "자동으로 동일상품을 확정하지 못한 후보입니다. 브랜드·품번·상품명과 판정 사유를 보고 직접 판단할 수 있습니다.";
export const REVIEW_QUEUE_EMPTY = "검토 대기 후보가 없습니다";

/* ═══════════════════════════════════════════════════════════════════════════════
   🔵🔵🔵 MI-IDENTITY-REVIEW-COMPLETION-02 — **나란히 비교** 의 어휘와 입력
   ═══════════════════════════════════════════════════════════════════════════════

   🔴 왜 여기냐 — `selectReviewQueue` 와 **같은 owner** 여야 비교표의 말과 선택기가
      갈라지지 않는다(REV-01 이 같은 이유로 라벨을 이 파일에 뒀다).
   🔴🔴 **이 블록은 «표시» 전용이다.** 아래 값 중 어떤 것도 판정·집계·가격에
      입력되지 않는다 — `selectReviewQueue` 는 이 타입을 **인자로 받지 않는다**.
   ═══════════════════════════════════════════════════════════════════════════════ */

/**
 * 🟢 **원상품 쪽 식별 세 칸.** 🔴 화면이 **이미 아는 값** 만 담는다(지어내지 않는다).
 *
 * 🔴 `modelCode` 의 출처는 `CanonicalProduct.sku` 다 — 🔴🔴 그래서 라벨이
 *    **「품번(SKU)」** 이다. 「제조사 품번」으로 단정하지 않는다(§5-D-2 의 그 주의:
 *    판매처 SKU 를 제조사 품번으로 오인하지 않는다).
 * 🔴 값이 없으면 `null` — **빈 문자열을 넣지 않는다**(「없다」와 「모른다」가 섞인다).
 */
export interface OriginIdentity {
  brand: string | null;
  modelCode: string | null;
  title: string | null;
  /** 🔴 **상세설명 원문.** 표시 근거 추출에만 쓴다(운영 SAME 판정 연결 0 · CPO 2회 거부). */
  description?: string | null;
}

/** 🟢 비교표의 세 줄 이름 — 🔴 CEO 판단 기준(§5-D)의 **핵심 식별 조합** 과 같은 순서다. */
export const REVIEW_COMPARE_AXES = ["BRAND", "MODEL_CODE", "TITLE"] as const;
export type ReviewCompareAxis = (typeof REVIEW_COMPARE_AXES)[number];
export const REVIEW_COMPARE_AXIS_LABEL: Record<ReviewCompareAxis, string> = {
  BRAND: "브랜드",
  /** 🔴 「제조사 품번」이라 적지 않는다 — 출처가 `sku` 다. */
  MODEL_CODE: "품번(SKU)",
  TITLE: "상품명",
};

export const REVIEW_ORIGIN_COLUMN = "원상품";
export const REVIEW_CANDIDATE_COLUMN = "후보";
/**
 * 🔴 **시장을 확정하지 못한 후보의 구역 이름.** 🔴 「국내」·「해외」로 **옮겨 적지 않는다**
 *    (`classifyCandidateMarket` 은 증거가 일치할 때만 단정한다 — 승격 금지).
 * 🟢 그 구역이 있어야 **합이 전체** 가 된다 ⟹ 검토 대기에서 **누락이 0** 이다.
 */
export const REVIEW_UNRESOLVED_MARKET_HEADING = "시장 미확정 후보";
/** 🟢 원문 확인 통로 — 🔴 「동일상품」·「확정」 같은 판정 어휘를 쓰지 않는다. */
export const REVIEW_OPEN_PAGE_TEXT = "판매처 페이지 열기";
/** 🔴 값이 **화면에 도달하지 않은 것** 과 「판매처에 없다」를 가른다. */
export const REVIEW_VALUE_UNKNOWN = "확인 불가";
/**
 * 🔴🔴 **후보 쪽 브랜드·품번 «원값» 은 지금 응답에 없다.** 행 계약
 *    (`GeminiTransientRow`)에 그 칸이 **없고**(서버 `GeminiTransientEvidence` 도 없다)
 *    이번 범위는 화면 배선이라 **응답 계약을 바꾸지 않았다**(새 API 0 · CPO 금지).
 * 🟢 그래서 후보 쪽은 **판정이 이미 낸 축 문장** 을 그대로 보여준다 — 그 문장이
 *    「브랜드 A ↔ B」·「품번 exact」처럼 **두 값을 같이 들고 있다**(WU-013 실측).
 * 🔴 빈 칸을 「후보에 브랜드가 없다」로 읽히게 두지 않는다 — 이 문장이 그것을 막는다.
 */
export const REVIEW_CANDIDATE_VALUE_NOT_IN_RESPONSE =
  "후보 쪽 원값은 이번 응답에 없습니다 — 아래 판정 근거 문장으로 확인하십시오";


/**
 * 🔁 `REVIEW_QUEUE_EMPTY` 와 **다른 문장** 이다 — 조회가 아직 돌지 않았을 때.
 * 🔴 「후보 없음」과 「조회 안 함」을 같은 말로 만들지 않는다(WU-130 ② 계약).
 */
export const REVIEW_QUEUE_NOT_CHECKED = "아직 조회하지 않았습니다";

/**
 * 🔴 「조회하지 않았다」로 읽히지 않게 **왜** 없는지를 적는다.
 *
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-INVESTIGATION-STATE-UX-2 ① — **이 문장이 1차의 모순 지점이다**(CPO 최우선)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 기준선 덤프(CASE A) — **같은 1차 화면** 이 이렇게 말했다:
 * ```
 * 요약   「🟢 동일상품 · 비교 판매처 **3곳**」      ← 서버 `domesticMarketSplit`(GET 저장 집계)
 * 결론   「… 판매처를 **찾지 못했습니다**」         ← 이번 조사의 transient `rows`(POST)
 * ```
 * 🔴 셀러는 한 화면을 읽으므로 **모순으로 읽힌다.** 그런데 **둘 다 참** 이다 — 분모가 다르다
 *    (GET 은 transient 를 싣지 않는다 · `rows = null`).
 * 🟢 CPO 확정 — 「두 숫자를 억지로 일치시키지 않는다 · **각 숫자의 의미를 분리** 한다」:
 *    비교 판매처 수 = 비교 대상으로 **수집된 후보 수** / 동일상품 확인 수 = **검증된 가격 근거 수**.
 * 🔴 그래서 **집계를 한 글자도 바꾸지 않고**(POST 승격 금지 · GET owner 유지) 이 문장이
 *    **자기 범위** 를 말한다. 🔴 설명문 **줄을 늘리지 않았다**(`UX-06-a` 1줄 · `UX-06-b` 25%).
 * 🔴 「동일상품이 없다」로 단정하지도 않는다 — **부재와 미발견은 다르다**(WU-091 어휘 계약).
 */
export const CANDIDATE_LIST_EMPTY_NOTE =
  "이번 조사에서 수집한 후보 중에는 같은 상품으로 판단할 수 있는 판매처가 없습니다 — 요약의 「비교 판매처」와 세는 기준이 다릅니다.";
/**
 * 🔵 SELLER-UX-IMPLEMENTATION-1 ④ — 위 문장을 **1차에서 내리면서** 그 자리에 남는 토글 라벨.
 * 🔴 「왜」를 묻는 셀러만 열게 한다 — 문장을 **지운 것이 아니다**(CPO 「상세 보존」).
 */
export const CANDIDATE_LIST_EMPTY_WHY_SUMMARY = "▸ 왜 없나요?";

/** 🔴 `MatchDisplayTier` 와 글자가 같은 값만 등급으로 받는다 — 모르는 값은 지어내지 않는다. */
export const DISPLAYABLE_TIERS = [
  "SAME",
  "SAME_MODEL_OPTION_DIFF",
  "PRESUMED_SAME",
  "SIMILAR",
  "UNKNOWN",
  "CONFLICT",
] as const;

/** 🟢 등급 → 배지 문구. owner 가 들고 있는 말을 그대로 돌려준다(사본 0). */
export function transientDisplay(row: GeminiTransientRow): MatchDisplay | null {
  const tier = transientDisplayTier(row);
  return tier ? tierDisplay(tier) : null;
}

/**
 * 🔴🔴 **② 현재 판매중인가.**
 *
 * 🔴 `=== false`(판매중 확인) 가 아니라 **`!== true`(품절 확인된 것만 제외)** 다.
 *    이유는 두 가지이고 둘 다 측정된 사실이다:
 * ```
 * ⒜ 운영 가격 집계 owner 가 그 규칙이다 — `price-history.ts` 의 summarizeFrom 은
 *    **품절을 뺀다**(「팔 수 없는 가격은 경쟁가격이 아니다」). 여기서 더 센 규칙을
 *    만들면 화면과 집계가 다른 집합을 말한다.
 * ⒝ 🔴 실측: 국내 관측 `sold_out` 은 **true 가 0행 · null 113행** 이다(헌장 §12).
 *    `=== false` 를 요구하면 가격 비교가 **구조적으로 항상 비어 있다** — 그건
 *    「판매중만 보여준다」가 아니라 「아무것도 안 보여준다」다.
 * ```
 * 🔴 그래서 화면은 `null` 을 **「판매중」이라고 적지 않는다** — 「재고 확인불가」다.
 */
export function isNotSoldOut(row: GeminiTransientRow): boolean {
  return row.soldOut !== true;
}

/**
 * 🔴🔴 **③ 가격을 숫자로 보여줘도 되는가.**
 *
 * 🟢 owner 는 `derivePriceStatus`(match.ts) 이고 그 값이 `VERIFIED_CURRENT` 일 때만
 *    상세 페이지에서 **실제로 확인한** 가격이다(P-4-DATA-4 의 절대 원칙 그대로).
 * 🔴 `UNVERIFIED_SEARCH` 를 승격하지 않는다 — 그건 「판매처 표시가」다.
 */
export function isPriceConfirmed(row: GeminiTransientRow): boolean {
  return row.priceStatus === "VERIFIED_CURRENT" && row.priceAmount != null && !!row.priceCurrency;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-UX-REFINE-01 U5 — **가격은 «3상태» 다**(CPO ⒜ 확정 2026-11-01)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * > 「가격을 최대한 보여주되, 그 가격이 얼마나 믿을 만한지를 셀러가
 * >  **카드 하나만 보고** 바로 알 수 있게 한다.」
 *
 * 🔴🔴 **2분법(있다/없다)으로 두면 한 상태가 새어 나가고 그것이 셀러에게 가장 해롭다.**
 * ```
 * 후보 카드가 쓰는 `priceText`(GeminiTransientCandidates.tsx)는 **priceStatus 를 보지 않는다**
 *   ⟹ 「금액은 있는데 상세 검증 전」인 행이 **확정가와 똑같이** 보인다
 *   ⟹ 셀러가 그 숫자로 판매가를 정한다
 * 🔴 그리고 같은 화면의 다른 두 패널은 그 숫자를 **숨긴다**
 *    (`CandidateComparison` · `ComparisonShopSearch` 가 `isPriceDisplayable` 을 쓴다)
 *   ⟹ 한 화면이 **서로 다른 말** 을 하고 있었다(헌장 §12 의 WU-111 모순이 선 그 칸이다)
 * ```
 * 🔴 **숨기는 안은 CPO 가 제외했다** — WU-111 실측으로 반증됐다. 숨기면 Human SAME 인
 *    `EUR 40` 이 사라져 **그 통화 축이 통째로 없어진다**(순손실).
 * 🟢 그래서 **보여주고 · 상태를 붙인다.**
 *
 * ── 🔴 이 함수는 «새 가격 판정» 이 아니다 ──────────────────────────────────────
 * **owner 는 위 `isPriceConfirmed` 하나** 이고 이것은 그 값을 UI 상태로 바꾸는 **어댑터** 다.
 * 🔴 그래서 여기서 `priceStatus` 를 **직접 비교하지 않는다**
 *    (`row.priceStatus === "VERIFIED_CURRENT"` 금지). 비교하면 같은 규칙이 **두 벌** 이 되고
 *    둘이 갈라지는 순간 화면과 가격 축이 다른 말을 한다 — 이 트랙이 반복해 맞은 함정이다.
 *
 * ── 세 상태는 상호배타 · 전수다 ───────────────────────────────────────────────
 * ```
 * NONE       금액 또는 통화가 없다                          → 「가격 확인 필요」
 * CONFIRMED  isPriceConfirmed                               → priceText 만
 * UNVERIFIED 나머지(금액·통화는 있다)                        → priceText + 상태 한 줄
 *            🔴 `priceStatus` 가 null/undefined 인 **구버전 행도 여기** 다
 *               (`price-truth.ts` 의 「구버전 데이터는 안전측」 원칙과 같은 방향)
 * ```
 */
export function priceState(row: GeminiTransientRow): "CONFIRMED" | "UNVERIFIED" | "NONE" {
  if (row.priceAmount == null || !row.priceCurrency) return "NONE";
  return isPriceConfirmed(row) ? "CONFIRMED" : "UNVERIFIED";
}

/** 🔴 금액 자체가 없을 때. 「0원」·「-」로 적지 않는다. */
export const CANDIDATE_PRICE_UNKNOWN = "가격 확인 필요";
/**
 * 🟢 **글자를 지어내지 않았다** — `priceStatusText`(GeminiTransientCandidates.tsx)가
 *    `UNVERIFIED_SEARCH` 에 이미 쓰는 어휘다. 그래서 같은 상품의 다른 패널과 **말이 일치한다.**
 * 🔴 `PRICE_UNKNOWN_TEXT`("가격 미확인")를 고치지 않는다 — 그 글자는 **다른 화면의 것** 이고
 *    계약 둘(`mi-022` · `wu-028`)이 잠갔다. 이 WU 의 5개 계약 **밖** 이다.
 */
export const CANDIDATE_PRICE_UNVERIFIED = "판매처 표시가 · 상세 검증 전";

/** 🔴 사진이 없으면 **없다고 적는다** — 대체 사진을 넣지 않는다(WU-132 ④). */
/**
 * 🔵 UIRD-6 — **「NO IMAGE」**(CPO 승인 2026-11-18).
 * 🔴 「대체 «사진» 금지」(WU-132 ④)는 그대로다 — 바뀌는 것은 **글자** 뿐이고
 *    다른 상품 사진으로 메우지 않는다.
 */
export const CANDIDATE_IMAGE_NONE = "NO IMAGE";
/**
 * 🔵🔵 UIRD-6 — **후보 이미지 칸의 «같은» 크기 규칙.**
 *
 * 🔴🔴 고친 결함 — 「없음」 분기가 `<p className="mb-1 text-[11px] …">` 로
 *    **크기 클래스를 아예 갖고 있지 않았다** ⟹ 이미지가 있는 행과 없는 행의 높이가
 *    달라 카드가 흔들렸다. 🟢 상수를 **하나** 로 둬 세 상태(성공·실패·없음)가 같아진다.
 * 🔴 사본을 만들지 않는다 — 한쪽만 고쳐지면 다시 벌어진다.
 */
export const MI_CANDIDATE_IMAGE_BOX = "h-20 w-20 rounded border border-border/40";
export const MI_CANDIDATE_IMAGE_MISSING =
  `${MI_CANDIDATE_IMAGE_BOX} flex items-center justify-center text-[11px] text-text-tertiary`;
/** 🟢 링크의 말. 🔴 도메인을 두 번 적지 않는다(판매처 줄이 이미 그것을 말한다). */
export const CANDIDATE_LINK_TEXT = "판매 페이지 열기";
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 FINAL UX REBUILD — **카드 안의 「근거」 접힘 라벨**(CPO 목표 화면 2026-11-02)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO: 「`matchReasons` · `blockers` · 내부 판정 문구는 **기본 화면에서 제거**
 *    (근거 안으로)」. 🟢 카드가 기본으로 말하는 것은 **등급 · 가격 · 판매처 · 확정** 이고
 *    「⚠ 확인 필요」류는 이 접힘 **안** 에서만 보인다.
 * 🔴 **지우지 않는다** — `candidateWarningLines` 와 `mi-candidate-warning` testid 는
 *    그대로이고(React 는 닫힌 `details` 의 자식도 렌더한다) 계약이 계속 그 값을 읽는다.
 * 🔴 확인할 것이 **없으면** 이 접힘은 **서지 않는다** — 빈 틀을 만들지 않는다.
 */
export const CANDIDATE_EVIDENCE_FOLD_LABEL = "근거 확인";
/**
 * 🔵🔵 PRICE & CANDIDATE UX FINAL FIX §5 — **「후보가 있다」가 아니라 「후보를 볼 수 있다」.**
 *
 * 🔴 CEO 화면에서 요약이 「해외 소싱 후보 1곳」 뿐이라 **셀러가 할 행동이 안 보였다.**
 * 🟢 그래서 요약 줄에 **행동** 을 붙인다. 🔴 `open` 을 붙이지 않는다(WU-091 ①) —
 *    바뀌는 것은 **그 접힘을 열 수 있다는 사실을 말하는 것** 뿐이다.
 */
export const CANDIDATE_LIST_OPEN_HINT = "후보 보기";
/**
 * 🔵🔵🔵 PRICE & CANDIDATE UX FINAL FIX §3·§4 — **해외 1차 소싱가의 원화 환산.**
 *
 * 🔴🔴 **CORE-2E §4-4 가 보류했던 그 표시다**(이 파일 위쪽 블록). 그때 CPO 는 「허용」만
 *    했고 CTO 가 **밀지 않았다** — ⒜ `convertToKrw` 가 모르는 통화를 그대로 KRW 로 만들어
 *    `CAD 64 → 약 ₩64` 라는 **거짓 숫자** 를 냈고 ⒝ 계약 6건이 그 영역에 `₩` 를 금지했다.
 * 🟢 이번 지시서 §4 가 그 두 조건을 **직접 지정** 했다 — `convertToKrwStrict`(모르는 통화는
 *    **숫자를 만들지 않는다**) + 「원화 환산 불가」 문구. ⟹ 보류가 풀렸다.
 * 🔴 **통화가 섞이면 그리지 않는다** — 최저가를 하나로 고를 수 없기 때문이다(WU-148).
 */
export const SUMMARY_PRICE_KRW_PREFIX = "약 ";
export const SUMMARY_PRICE_KRW_UNAVAILABLE = "원화 환산 불가";

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CANDIDATE-UX-REFINE-02 — **카드는 «확인할 것» 만 말한다**(CPO ⒞ 2026-11-01)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **`matchReasons` 를 쓰지 않는다. 이것이 `-02` 의 핵심이다.**
 *
 * ── 왜 끊었나 — `-01` 이 «실제 화면» 에서 FAIL 한 원인 ──────────────────────
 * `matchReasons` 는 셀러용 설명이 아니라 **내부 진단 로그** 다. 운영이 넣는 것:
 * ```
 * 모델명 유사도 0%                   ← 진단 퍼센트(그 값 자체가 버그 신호로 기록돼 있다)
 * 색상 일치 / 색상 **불일치**         ← 🔴 긍정과 부정이 섞인다
 * 브랜드 일치 / 브랜드 **불일치**      ← 🔴
 * 옵션 구성 강하게 일치 — 보조 근거(단독으로 승격시키지 않음)  ← 내부 «정책» 설명
 * ```
 * 🔴🔴 그래서 🟢「동일상품 가능성 높음」 카드 안에 **「브랜드 불일치」가 같이 설 수 있었다**
 *    — 카드가 **스스로 모순** 됐다. CEO 가 본 「분석 결과처럼 보인다」가 이것이다.
 *
 * ── 🔴 반대(긍정만 고르기)는 **더 위험하다** — CPO 가 명시적으로 금지했다 ────
 * 「`✓ 브랜드 일치`」로 긍정문만 추리면 **실존하는 blocker 가 카드에서 사라진다**
 * ⟹ 「전부 ✓ 인데 실제로는 막혀 있는 카드」가 생긴다(2026-09-19 사고 방향).
 * 🔴 축별 positive evidence 를 운영이 **독립 필드로 주지 않는다** ⟹ **별도 데이터 WU** 다.
 *
 * ── 🔴🔴 그러나 «데이터» 에서는 절대 빼지 않는다 ────────────────────────────
 * `matchReasons` 는 **POSSIBLE 군의 게이트 입력** 이다 — `isModelCodeOnlyReference`
 * 가 그 **길이** 를 본다. 필드를 지우면 **🟡 품번 충돌 군이 통째로 사라진다.**
 * 🔴 **「카드에서 뺀다」 ≠ 「타입에서 뺀다」.**
 *
 * ── 그래서 이 함수가 내는 것 ────────────────────────────────────────────────
 * 🟢 `blockers` + `conflicts` **만** — 「셀러가 무엇을 확인해야 하는가」.
 * 🔴 문장을 발명하지 않는다 — 말의 owner 는 `blocker-text.ts` 이고 모르는 토큰은
 *    「기타 사유」로 묶는다(영문 내부 토큰을 화면에 내보내지 않는다).
 * 🔴 **없으면 빈 배열이다** — 「✓ 모든 정보 일치」·「검증 완료」를 **만들지 않는다**
 *    (CPO §9). 등급 라벨이 이미 판단 결과를 말한다.
 */
export function candidateWarningLines(row: GeminiTransientRow): string[] {
  const tokens = [...(row.crossSellerBlockers ?? []), ...(row.crossSellerConflicts ?? [])];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tokens) {
    const text = blockerText(t);
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  if (out.length === 0) return [];
  return [`${CANDIDATE_WARNING_PREFIX} ${out.join(" · ")}`];
}

/** 🔴 「확인 필요」라고만 적으면 무엇을 확인할지 모른다 — 사유를 뒤에 붙인다. */
export const CANDIDATE_WARNING_PREFIX = "⚠ 확인 필요:";

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 D1 — **긍정 근거를 «다시» 보이게 한다**(CPO STAGE 2 승인 2026-11-03)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **새 기능이 아니라 «복구» 다.** 운영은 그 근거를 **이미 계산해 저장하고** 있었는데
 *    (`matchReasons`) 화면이 **보류(blocker)만** 그렸다 ⟹ 카드가 「확인 필요」만 말하고
 *    **왜 같다고 봤는지는 한 줄도 말하지 않았다**(STAGE 1 조사 결과).
 *
 * 🟢 **데이터는 이미 접두어로 갈라져 있다** — 운영이 그렇게 적는다:
 * ```
 * 근거: 상품군 TOP↔TOP · 근거: 색상 BLUE · 근거: 대상 KIDS      ← 🟢 여기만 쓴다
 * 보류: 브랜드 Bobo Choses ↔ Hugo Boss                        ← 기존 ⚠ 줄이 담당
 * 판정방법: CROSS_SELLER_AXES … · 판정근거: 교차판매처=PRESUMED_SAME …  ← 🔴 **제외**
 * ```
 * 🔴 **내부 판정 어휘를 이 영역에 들이지 않는다**(`wu-130 F-4` 와 충돌한다) — 그래서
 *    **접두어 하나로만** 통과시키고 `판정방법:`/`판정근거:` 는 **명시적으로 버린다**.
 * 🔴 **재판정하지 않는다** — 이미 있는 문자열을 고르기만 한다(점수·threshold·verdict **0**).
 * 🔴 접두어는 **떼어서** 보여준다 — 셀러에게 「근거:」라는 말은 중복이다.
 * 🔴 없으면 **빈 배열** 이다 — 「모두 일치」 같은 말을 **만들지 않는다**.
 */
const EVIDENCE_PREFIX = "근거: ";
/** 🔴 이 접두어는 **들이지 않는다**(내부 정책 설명). */
const INTERNAL_REASON_PREFIXES = ["판정방법:", "판정근거:"] as const;

export function candidateEvidenceLines(row: GeminiTransientRow): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of row.matchReasons ?? []) {
    const line = String(raw).trim();
    if (INTERNAL_REASON_PREFIXES.some((p) => line.startsWith(p))) continue;
    if (!line.startsWith(EVIDENCE_PREFIX)) continue;
    const text = line.slice(EVIDENCE_PREFIX.length).trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  if (out.length === 0) return [];
  return [`${CANDIDATE_EVIDENCE_PREFIX} ${out.join(" · ")}`];
}

/** 🟢 긍정 근거 줄의 머리말 — 보류(⚠)와 **눈으로 갈라져야** 한다. */
export const CANDIDATE_EVIDENCE_PREFIX = "✓ 확인된 근거:";

/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 D2(STAGE 2-R) — **「내 판단」은 글쓰기가 아니라 «선택» 이다**(CPO 확정 2026-11-03)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 1차 구현은 **결론 카드에 자유 입력칸** 을 뒀고 계약 `core-2s D-3` 가 FAIL 했다.
 *    CPO 가 그 자리를 **`후보 → 근거 확인` 영역** 으로 옮기고 **선택형** 으로 고정했다:
 *    「셀러에게 다시 조사·분석·장문의 글쓰기를 요구하는 UX 가 되어서는 안 된다.」
 *
 * 🔴 **자유 텍스트를 «필수» 로 만들지 않는다** — 그래서 이 화면에 `<input>` 이 **없다**
 *    (그 계약은 그대로 살아 있고 이 구현이 그것을 지킨다).
 * 🔴 **시스템 판정 어휘가 아니다** — 이 목록은 **사람이 본 것** 이고 `verdict`/`threshold`/
 *    `matchTruth`/`blocker` 로 **자동 변환되지 않는다**(audit trail 전용).
 * 🔴 그래서 `BRAND_MISMATCH` 같은 **내부 토큰을 쓰지 않는다** — 사람의 말로 적는다.
 */
export const HUMAN_NOTE_SECTION_LABEL = "👤 내 판단";
export const HUMAN_NOTE_OPTIONS = [
  "브랜드가 다름",
  "상품명이 다름",
  "품번/모델코드가 다름",
  "상세설명이 다름",
  "기타",
] as const;

/** 🔴 왜 그 후보가 가격비교에서 빠졌는가. 🟢 **조용히 버리지 않는다**(한 줄로 적는다). */
export type MiSameExclusion =
  | "NOT_SAME"
  | "SOLD_OUT"
  | "PRICE_UNCONFIRMED"
  | "SELLER_CONFIRMATION_REQUIRED"
  /** 🔵 세션 5 — 동일상품(SAME)이지만 근거가 축 점수뿐(`AXIS_SCORE`) · 셀러 확인 전 제외. */
  | "AXIS_SCORE_SELLER_CONFIRMATION_REQUIRED";

export interface MiSameSelection {
  /** 🟢 가격비교에 올릴 후보 — 세 축을 **전부** 통과한 것만. */
  priced: GeminiTransientRow[];
  /**
   * 🔴 **SAME 인데 ②③ 에서 빠진 후보.** 「동일상품이 없다」와 「동일상품인데 지금
   *    가격을 확인하지 못했다」는 **다른 사실** 이라 화면이 둘을 가려 말해야 한다.
   */
  sameButExcluded: { row: GeminiTransientRow; reason: Exclude<MiSameExclusion, "NOT_SAME"> }[];
}

/**
 * 후보 배열 → 세 묶음.
 *
 * 🔴 **시장을 추측하지 않는다.** `market` 은 운영 `classifyCandidateMarket` 산출이고,
 *    `UNKNOWN` 은 국내로도 해외로도 세지 않는다(WU-020 §4 · 기존 계약 그대로).
 * 🔴 중복 URL 은 **접는다** — 네 생산자가 같은 판매처를 낼 수 있고, 접지 않으면
 *    셀러가 「판매처가 두 곳」으로 읽는다.
 */
export function selectMiSameCandidates(
  rows: readonly GeminiTransientRow[] | null | undefined,
  market: "KR" | "OVERSEAS",
): MiSameSelection {
  const out: MiSameSelection = { priced: [], sameButExcluded: [] };
  if (!rows || rows.length === 0) return out;
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.market !== market) continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
    /**
     * 🔴 SAME 이 아니면 **이 영역에 오지 않는다.**
     *
     * 🔴🔴🔴 **CORE-E2E-CLOSE-03 — 여기 적혀 있던 약속이 깨져 있었다. 정정한다.**
     *    원문: 「사라지는 것은 아니다 — MI 패널의 출처별 후보 구역이 모든 행을
     *    그대로 그린다」. 🔴 그런데 **WU-152 가 그 패널을 `HIDDEN` 으로 뒀고**
     *    (`CommerceWorkspace.tsx` `presentation="HIDDEN"` → `return null`)
     *    그 구역이 **함께 사라졌다** ⟹ `PRESUMED_SAME` 후보와 그 가격이
     *    **화면 어디에도 없었다.** 그것이 CEO 육안 FAIL 의 원인이다.
     *    (메모 `hiding-a-panel-kills-independent-features-inside-it` 의 그 함정.)
     *
     * 🟢 지금은 **같은 결론 영역 안의 별도 구역** 이 그 행을 그린다 —
     *    `selectPresumedCandidates`(이 파일 · **표시 전용**) → `MarketColumn` 의
     *    `mi-presumed-area`. 🔴 **이 함수는 그대로다** — 여기에 PRESUMED 를
     *    넣으면 **가격 집계 정책이 바뀐다**(CPO §3 금지).
     * 🔴 그리고 두 선택기는 **행이 겹치지 않는다**(한쪽 SAME · 한쪽 PRESUMED) ⟹
     *    같은 행이 두 구역에 복제되지 않는다(WU-081 금지 유지 · 계약 A-1).
     */
    if (transientDisplayTier(row) !== "SAME") continue;
    /**
     * 🔵🔵 CORE SPRINT 3 STEP 4-F(CPO 결정 B) — **동일상품(SAME) 이지만 국내 가격 집계 자격은 아직 없다.**
     *    브랜드+상품명 SAME(`NAME_ONLY`)은 셀러 확인 전 국내 시장가에 넣지 않는다 — 서버 집계
     *    (`qualifiesForDomesticPriceAggregation`)와 **같은 근거 칸** 을 읽는다(복제 판정 0).
     * 🔴 행은 SAME 으로 남는다 — 「동일상품이 아니다」가 아니라 「셀러 확인 필요」다.
     */
    if (market === "KR" && row.domesticAggregationBasis === "NAME_ONLY" && !isCeoConfirmedSame(row)) {
      out.sameButExcluded.push({ row, reason: "SELLER_CONFIRMATION_REQUIRED" });
      continue;
    }
    /**
     * 🔵🔵 세션 5(CPO 최종 판정 A-6·A-8) — **축 점수 근거 SAME** 도 셀러 확인 전 국내 시장가에 넣지 않는다.
     *    서버 집계(`qualifiesForDomesticPriceAggregation`)와 같은 근거 칸을 읽는다 — 화면 ↔ 서버 결과 일치(D).
     *    🔴 행은 SAME 으로 남는다 — 사유만 «축 점수» 로 가른다(SAME 과 제외 사유를 구분 표시).
     */
    if (market === "KR" && row.domesticAggregationBasis === "AXIS_SCORE" && !isCeoConfirmedSame(row)) {
      out.sameButExcluded.push({ row, reason: "AXIS_SCORE_SELLER_CONFIRMATION_REQUIRED" });
      continue;
    }
    if (!isNotSoldOut(row)) {
      out.sameButExcluded.push({ row, reason: "SOLD_OUT" });
      continue;
    }
    if (!isPriceConfirmed(row)) {
      out.sameButExcluded.push({ row, reason: "PRICE_UNCONFIRMED" });
      continue;
    }
    out.priced.push(row);
  }
  return out;
}

/* ──────────────────────────────── 화면 문구 ────────────────────────────────
 * 🔴 문구는 **여기 하나** 다 — 두 곳에 적으면 갈라진다(MATCHING-UNIFY-1 과 같은 이유).
 */

/**
 * 🔴🔴 WU-132 ③ — **가격 비교 영역은 화면에 «하나» 다.**
 *    WU-130 ④ 가 MI 패널 안에 만든 `unified-price-comparison` 은 **제거됐고**,
 *    그 안에 있던 두 참고가격 블록이 이 영역으로 옮겨 왔다(복제 아님 · 이동).
 */
export const MI_SAME_AREA_TITLE = "📊 동일상품 가격 비교";
export const MI_SAME_AREA_NOTE =
  "우리 MI 가 동일상품으로 판정하고, 지금 판매중이며, 상세 페이지에서 가격을 확인한 후보만 비교합니다.";
/**
 * 🔴 셋 중 하나라도 못 지킨 후보는 **여기 오지 않는다** — 그 사실을 영역이 직접 말한다.
 *
 * 🔴🔴 **두 번째 문장이 중요하다.** 같은 영역 안의 참고가격 집계는 **유사상품까지
 *    포함한 참고 축**(tier `EXACT|COMPARISON`)이라 **동일상품 행이 0 인데 참고가격
 *    숫자는 있는** 모양이 실제로 나온다(E2E 실측: S2 는 참고 축에 KRW 88,000 이
 *    있는데 SAME 판정은 0건이었다). 🔴 그 차이를 화면이 말하지 않으면 셀러는
 *    **그 숫자를 「동일상품 가격」으로 읽는다** — 그것이 2026-09-19 사고의 기전이다.
 */
/**
 * 🔴 CORE-2S §5-⑥ — **「눈으로 확인하세요」를 지웠다**(`pendingNote` 와 같은 이유).
 *    🟢 **두 번째 문장은 한 글자도 바꾸지 않았다** — 그 문장이 「참고가격과 이 목록의
 *       건수가 다를 수 있다」를 말하고, 그것이 2026-09-19 사고를 막는 핵심이다.
 */
export const MI_SAME_AREA_SCOPE =
  "이 목록은 동일상품으로 «확정» 된 후보만 담습니다 — 그래서 위의 「참고가격」과 건수가 다를 수 있습니다. 확정되지 않은 후보는 아래 검토 구역에 그대로 남아 있습니다.";
export const MI_SAME_DOMESTIC_HEADING = "🇰🇷 국내";
export const MI_SAME_OVERSEAS_HEADING = "🌎 해외";
/** 🔴 「국내에 동일상품이 없다」로 적지 않는다 — 부재와 미발견은 다르다(WU-091 어휘 계약). */
export const MI_SAME_EMPTY = "동일상품으로 판정되고 가격까지 확인된 후보가 아직 없습니다.";
/**
 * 🔵 CORE-E2E-CLOSE-03 — **「동일 가능성」 구역의 말.**
 * 🔴 「동일상품」이라고 **단정하지 않는다** — 판정은 보류이고 선택은 셀러가 한다.
 * 🔴 내부 토큰(`PRESUMED_SAME`)을 글자로 쓰지 않는다.
 */
export const MI_PRESUMED_HEADING = "동일상품 가능성이 있는 후보";
/**
 * 🔵🔵🔵 CORE-E2E-CLOSE-05 — **재조회의 말.** 어휘 owner 는 여기 하나다.
 *
 * 🔴 「🔄 다시 분석」은 **이미 쓰는 표현** 이다(MI 패널의 그 버튼) — 새 어휘를
 *    만들지 않았다(CPO §2 「기존 「다시 분석」 표현이 있다면 그것을 재사용한다」).
 * 🔴 「후보가 없습니다」로 적지 않는다 — **미조회와 부재는 다른 사실** 이다.
 * 🔴 실패를 성공처럼 적지 않는다 — 실패 문장의 owner 는 패널의 `recheckResult` 다.
 */
export const MARKET_RECHECK_BUTTON = "🔄 다시 분석";
/** 🔴 「없다」가 아니라 **「아직 가져오지 않았다」** 다. 셀러가 할 행동을 같이 적는다. */
export const MARKET_RECHECK_EMPTY =
  "이 화면에는 후보 조회 결과가 아직 없습니다 — 「🔄 다시 분석」을 누르면 가져옵니다.";
/** 🔴 진행 중을 **가짜 진행률** 로 그리지 않는다(패널 주석이 적어 둔 그 규칙). */
export const MARKET_RECHECK_BUSY = "다시 분석하고 있습니다…";
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-INVESTIGATION-STATE-UX-2 ④ — **「조사 중」과 「결과 없음」은 다른 사실이다**
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 기준선 덤프(`seller-surface-render-harness-1`)가 잡은 사실 — 자동 1회차 조사가
 *    **돌고 있는 동안에도** 결론 영역이 `MARKET_RECHECK_EMPTY`(「후보 조회 결과가 아직
 *    없습니다」)를 말했다. 조사 중인데 **「없다」고 단정** 하는 것이고, 셀러는 그것을
 *    「조사가 끝났고 결과가 없다」로 읽는다.
 * 🟢 그래서 상태를 **넷으로** 가른다 — 조사 중 / 미조회 / 실패 / 결과 있음.
 *    🔴 `MARKET_RECHECK_EMPTY` 는 이제 **「미조회」 전용** 이다(어휘 owner 변경 0 · 의미 축소).
 * 🔴 **새 판정·새 집계가 아니다** — 패널이 «이미» 들고 있는 `autoChecking`/`loading`/
 *    `data === null`(= 기존 `loadFailed` 술어 그대로)을 올려보내 **표시만** 가른다.
 */
export const MARKET_RECHECK_INVESTIGATING = "시장을 조사하고 있습니다…";
/**
 * 🔴 **「결과가 없다」로 적지 않는다** — 조사가 끝나지 못한 것이다(그 둘은 다른 사실이다).
 * 🔴 원인을 단정하지 않는다(네트워크/서버/권한을 가를 근거가 화면에 없다) · 할 일만 가리킨다.
 */
export const MARKET_RECHECK_FAILED = "시장 조사를 마치지 못했습니다 — 「🔄 다시 분석」을 눌러 주세요.";
/** 🔴 이 구역이 **가격 집계에 쓰이지 않는다** 는 사실을 적는다(WU-091 ④ 규약). */
export const MI_PRESUMED_SCOPE =
  "셀러가 직접 확인할 후보입니다. 위 가격 집계에는 들어가지 않습니다.";

/** 🔴 제외 사유를 **셀러의 말** 로. 내부 토큰(`UNVERIFIED_SEARCH`)을 노출하지 않는다. */
export const MI_SAME_EXCLUSION_TEXT: Record<Exclude<MiSameExclusion, "NOT_SAME">, string> = {
  SOLD_OUT: "품절 — 현재 판매중이 아니라 가격 비교에서 제외했습니다",
  PRICE_UNCONFIRMED: "가격 확인 필요 — 상세 페이지에서 현재가를 확인하지 못했습니다",
  SELLER_CONFIRMATION_REQUIRED:
    "동일상품(브랜드+상품명 일치) — 품번 근거가 없어 판매자 확인 후 국내 시장가에 반영합니다",
  AXIS_SCORE_SELLER_CONFIRMATION_REQUIRED:
    "동일상품(여러 특징 일치) — 품번·정확한 상품명이 확인되지 않아 판매자 확인 후 국내 시장가에 반영합니다",
};

/* ───────────── 🔴🔴 WU-136 화면 문구 — **셀러의 말** 로만 적는다 ─────────────
 * 🔴 영역을 **새로 만들지 않았다**(CPO §A) — 같은 영역의 제목과 순서를 바꿨다.
 * 🔴 내부 토큰(`VERIFIED_CURRENT` · `PRESUMED_SAME` · tier · blocker)은 이 영역에
 *    **한 글자도** 노출되지 않는다. 기술 데이터는 지우지 않고 **접어** 둔다(§E).
 */
/**
 * 🔴🔴 **CORE-2AO-R2 — 「시장 판매 판단」 → 「가격 분석」**(CPO 2026-10-26).
 *    이 영역이 1차에서 하는 일이 **가격 세 덩어리를 보여주는 것** 으로 좁아졌다
 *    ⟹ 제목이 그 일을 말해야 한다. 「판매 판단」은 **결론 영역의 이름**
 *    (`MARKET_RESULT_HEADING`)이고 그것은 이제 **상세 안** 에 있다.
 */
export const MARKET_JUDGEMENT_TITLE = "📊 가격 분석";
export const MARKET_JUDGEMENT_NOTE =
  "이 상품이 지금 어디서 얼마에 팔리고 있는지부터 봅니다. 동일상품 판정은 그 판단을 위한 중간 단계입니다.";

/** 🔴 결론 한 줄. 넷을 **다른 문장** 으로 적는다 — 「없다」로 뭉치지 않는다. */
export const MARKET_VERDICT_TEXT: Record<MarketVerdict, string> = {
  NO_SAME: "동일상품으로 판정된 판매처가 아직 없습니다.",
  SAME_BUT_NONE_ON_SALE:
    "동일상품은 확인됐지만 현재 판매중인 판매처를 확인하지 못했습니다 — 품절이거나 판매여부를 확인할 수 없는 곳입니다.",
  ON_SALE_NO_PRICE: "동일상품이 판매중인 것은 확인됐지만 현재 가격을 확인할 수 없습니다.",
  ON_SALE: "동일상품이 현재 판매중입니다.",
};

/** 🟢 판매처 표의 머리 — **셀러가 읽는 네 칸**(CPO §C). */
export const MARKET_TABLE_HEADERS = ["시장", "판매처", "판매상태", "현재가격"] as const;

/** 🔴 판매상태를 **세 개의 다른 말** 로. 「모른다」를 「판매중」으로 적지 않는다. */
export const SALE_STATE_TEXT: Record<SaleState, string> = {
  ON_SALE: "🟢 판매중",
  SOLD_OUT: "🔴 품절",
  UNKNOWN: "⚪ 판매여부 확인불가",
};

export const MARKET_LABEL: Record<"KR" | "OVERSEAS" | "UNKNOWN", string> = {
  KR: "🇰🇷 국내",
  OVERSEAS: "🌎 해외",
  UNKNOWN: "❔ 미확정",
};

/* ═══════ 🔴🔴 WU-139 — **가격을 못 가져온 후보를 «버리지 않는다»** (CPO 전략 수정) ═══════
 *
 * 🔴 CPO: 「동일상품은 최대한 정확하게. **가격을 못 가져오는 판매처는 버리지 않는다** —
 *    링크를 보여주고 셀러가 직접 확인하게 한다. **확인된 가격 1~2개만 있어도** 그것을
 *    기준으로 적정 판매가격대를 안내한다. 목적은 『모든 가격 수집』이 아니라
 *    **『셀러가 판매가를 결정할 근거』** 다.」
 *
 * 🔴🔴 **그래서 MI 는 한 글자도 완화하지 않는다** — 판정은 그대로 엄격하고, 바뀌는 것은
 *    **가격 축의 부분 성공을 허용** 하는 것뿐이다(CPO ①②③ 분리).
 *
 * 🔴🔴🔴 **1건을 「시장 평균가」처럼 적지 않는다**(CPO 명시 금지). 그래서 아래
 *    `PriceGuide.basis` 가 **SINGLE ↔ RANGE 를 가른다** — 문장이 달라야 한다.
 */

/** 🔴 「없다 / 1건 기준 / 가격대」를 **다른 말** 로 적기 위한 축. */
export type PriceGuideBasis = "NONE" | "SINGLE" | "RANGE";

/**
 * 🔴🔴 WU-149 — **가격 판단에 쓰는 동일상품 상한**(통화별).
 *
 * 🔴 CPO North Star: 「SAME 1개 = 최소 기준 · 2개 = 가격대 형성 · **3개 = 신뢰도 충분** ·
 *    4·5·20개는 **비례 가치 없음**」. ⟹ 🟢 제품 목표가 **2~3개** 이므로 그 상한을 코드가 들고 있다.
 * 🔴 **수집·판정에는 적용하지 않는다** — 이 상한은 **가격 계산** 전용이다(`buildPriceGuide`).
 */
export const SAME_PRICE_CAP = 3;

export interface PriceGuide {
  market: "KR" | "OVERSEAS";
  /** 동일상품으로 판정된 판매처 수(가격 유무와 **무관**). */
  sameCount: number;
  onSaleCount: number;
  /** 🟢 가격을 확인한 곳. */
  pricedCount: number;
  /** 🔴 **버리지 않는다** — 링크를 주는 곳. */
  unpricedCount: number;
  byCurrency: MarketPriceRange[];
  /**
   * 🔵🔵🔵 MI-DOMESTIC-PRICE-AXIS-01 — **독립 판매자 수**(도메인 기준).
   *
   * 🔴🔴 **`pricedCount` 와 다르다.** 그쪽은 `discoveredUrl` 로 접은 **후보 수** 이고,
   *    한 판매처가 URL 둘을 들고 있으면 **2 로 센다** ⟹ 「판매자 2곳」으로 읽히면
   *    **거짓 분모** 다(CPO §3 「후보 row 수를 독립 판매자 수로 표시하지 않는다」).
   * 🟢 그래서 **도메인으로 한 번 더** 접은 수를 따로 들고 간다.
   * 🔴 이 값이 **범위 표시의 조건** 이다 — 1곳이면 「단일 관측」이고 「가격대」가 아니다.
   */
  independentSellerCount: number;
  basis: PriceGuideBasis;
  /**
   * 🔵 MI-CONSISTENCY-01 ① — 동일상품이고 가격도 확인됐지만 **MI 가격 집계에서 제외된** 판매처.
   * 🔴 가격대·건수 계산에 들어가지 않는다 — 화면이 사유와 함께 **따로** 보여준다.
   */
  excludedFromPrice: { domain: string; url: string; amount: number; currency: string; reason: string }[];
}

/**
 * 🔴 한 시장의 가격 가이드. **집계를 새로 만들지 않는다** — `buildMarketJudgement` 가
 *    이미 낸 `sellers` 를 시장으로 나눠 센다(판정 0 · threshold 0 · 환산 0).
 * 🔴 **품절은 가격 축에서 빼고**(팔 수 없는 가격은 기준가가 아니다) **미확인은 남긴다**
 *    (빼면 그 통화 축이 사라져 셀러가 기준가를 아예 못 본다 · WU-136 과 같은 규칙).
 */
export function buildPriceGuide(j: MarketJudgement, market: "KR" | "OVERSEAS"): PriceGuide {
  const mine = j.sellers.filter((s) => s.market === market);
  const priced = mine.filter((s) => s.price != null && s.sale !== "SOLD_OUT");
  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-149 STEP 3/4 — **가격 판단에 쓰는 동일상품은 «통화별 3개» 까지다**
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴 CPO: 「4번째·5번째·10번째 SAME 을 찾는 것을 제품 목표로 삼지 않는다」 ·
   *    「**출력/가격 계산의 상한을 3개로 둔다**」 · 🔴 「검색 오케스트레이션 자체를
   *    뜯어고치지 않는다」(그것이 이 코드베이스에서 **가장 안전한 최소 변경** 이다).
   *
   * ── 🔴🔴 왜 «통화별» 인가 — 전역 3개로 자르면 **가격 신호가 틀어진다** ───────────
   * ```
   * 전역으로 금액 오름차순 3개를 고르면 **통화를 섞어 숫자를 비교** 하게 된다
   * (GBP 37 < USD 58 ?). 그 비교는 환산 없이는 **무의미** 하고, 환산은 금지다.
   * ⟹ 🔴 그러면 USD 축이 통째로 떨어져 「최저 확인가」가 **거짓** 이 될 수 있다.
   * 🟢 그래서 **통화 안에서만** 오름차순 3개를 남긴다 — 각 통화의 **최저가가 항상 보존**
   *    된다(🌎 「최저 확인가」의 전제). 🇰🇷 가격대는 **확인된 하위 3곳 기준** 이 된다.
   * ```
   * 🟢 「전체 시장 가격대가 아니다」는 이미 `PRICE_GUIDE_RANGE_NOTE` 가 말한다(WU-139) —
   *    그래서 상한을 둬도 셀러가 그 범위를 시장 전체로 읽지 않는다.
   * 🔴 **건수는 자르지 않는다** — `sameCount`·`onSaleCount`·`pricedCount`·`unpricedCount` 는
   *    **관측된 사실** 이고 CPO STEP 10 이 「현재 결과를 숨기지 말고 정확히 표시」를 요구한다.
   *    ⟹ 상한은 **가격 «계산»** 에만 적용된다(판정 0 · 수집 0 · MI 0).
   */
  const byCur = new Map<string, MarketSeller[]>();
  for (const s of priced) {
    const cur = (s.price as { currency: string }).currency;
    byCur.set(cur, [...(byCur.get(cur) ?? []), s]);
  }
  const byCurrencyMap = new Map<string, MarketPriceRange>();
  for (const [currency, list] of byCur) {
    /** 🔴 **통화 안에서만** 정렬한다 — 그래야 그 통화의 최저가가 반드시 남는다. */
    const used = [...list]
      .sort((a, b) => (a.price as { amount: number }).amount - (b.price as { amount: number }).amount)
      .slice(0, SAME_PRICE_CAP);
    const amounts = used.map((s) => (s.price as { amount: number }).amount);
    byCurrencyMap.set(currency, {
      currency,
      lowest: Math.min(...amounts),
      highest: Math.max(...amounts),
      n: used.length,
      onSale: used.filter((s) => s.sale === "ON_SALE").length,
      /**
       * 🔵 §3 — **최저 후보의 서버 환산값을 «고른다».** 환산 호출 **0**.
       * 🟢 `used` 는 바로 위에서 **금액 오름차순으로 정렬** 됐으므로 `used[0]` 이
       *    그 통화의 최저가 후보다 ⟹ `Math.min` 과 **같은 후보** 를 가리킨다.
       * 🔴 서버가 환산하지 못했으면 `null` 이다(0 으로 만들지 않는다).
       */
      lowestKrw: used[0]?.row.priceKrwDerived ?? null,
      /** 🔵 §1 — **같은 `used[0]`** 이다 ⟹ `lowest`·`lowestKrw`·`lowestUrl` 이 한 후보를 가리킨다. */
      lowestUrl: used[0]?.row.discoveredUrl ?? null,
    });
  }
  const byCurrency = [...byCurrencyMap.values()].sort((a, b) => a.currency.localeCompare(b.currency));
  /**
   * 🔴 **표본 하나를 가격대라고 부르지 않는다.** 한 통화 안에 둘 이상이고 금액이
   *    실제로 다를 때만 `RANGE` 다 — 같은 금액 둘은 「가격대」가 아니다.
   */
  /**
   * 🔵🔵🔵 **독립 판매자 수** — 도메인으로 접는다(CPO §3).
   * 🔴 호스트를 못 읽으면 **버리지 않고** URL 을 키로 쓴다(그 후보가 사라지면 분모가 준다).
   */
  const sellerKey = (s: MarketSeller): string => {
    const raw = s.row.domain ?? "";
    if (raw.trim().length > 0) return raw.trim().toLowerCase();
    try {
      return new URL(s.row.discoveredUrl).host.toLowerCase();
    } catch {
      return s.row.discoveredUrl;
    }
  };
  const independentSellerCount = new Set(priced.map(sellerKey)).size;
  /**
   * 🔴 **표본 하나를 가격대라고 부르지 않는다.** 한 통화 안에 둘 이상이고 금액이
   *    실제로 다를 때만 `RANGE` 다 — 같은 금액 둘은 「가격대」가 아니다.
   *
   * 🔵🔵 **MI-DOMESTIC-PRICE-AXIS-01 — 조건이 하나 더 붙었다: 독립 판매자 ≥ 2.**
   *    🔴 CPO §3: 「독립 판매자 근거가 **2곳 이상일 때만** 가격 형성 범위를 표시한다.
   *       1곳뿐이면 범위가 형성된 것처럼 표현하지 말고 **단일 관측 가격** 으로 구분한다」.
   *    🔴 전까지 한 판매처의 **URL 둘** 이 금액만 다르면 「가격대」가 됐다 — 그것은
   *       **한 곳의 두 리스팅** 이고 시장 가격대가 아니다.
   */
  const basis: PriceGuideBasis =
    priced.length === 0
      ? "NONE"
      : independentSellerCount >= 2 && byCurrency.some((c) => c.n >= 2 && c.highest > c.lowest)
        ? "RANGE"
        : "SINGLE";
  return {
    market,
    sameCount: mine.length,
    onSaleCount: mine.filter((s) => s.sale === "ON_SALE").length,
    pricedCount: priced.length,
    /** 🔵 MI-CONSISTENCY-01 ① — 집계 제외된 «확인 가격» 은 「가격 미확인」이 아니다 — 따로 센다. */
    unpricedCount: mine.filter((s) => s.price == null && s.priceExcluded == null).length,
    excludedFromPrice: mine.flatMap((s) =>
      s.priceExcluded == null
        ? []
        : [
            {
              domain: s.row.domain,
              url: s.row.discoveredUrl,
              amount: s.priceExcluded.amount,
              currency: s.priceExcluded.currency,
              reason: s.priceExcluded.reason,
            },
          ],
    ),
    byCurrency,
    independentSellerCount,
    basis,
  };
}

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-OVERSEAS-SOURCING-OBSERVATION-DISPLAY-01 — **관측 품질을 «숨기지 않는다»**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 CPO 가 **감추지 말라고 지목한 셋** 이 실측에서 나왔다(§5.2 통과 해외 90행):
 * ```
 * ① `junioredition.com` 하나가 **67/90(74%)** — 「최저가」가 사실상 한 판매처의 가격이다
 * ② 같은 GBP 묶음에 **15,200 · 15,100** 이 있다(원화를 GBP 로 적은 모양)
 * ③ 수집 시점이 **14일 초과 88/105** 다
 * ```
 * 🔴🔴🔴 **임의 임계값을 만들지 않았다**(CPO §2 「비정상 가격 제외 기준을 임의로 만들지
 *    말고」). 이 함수는 **아무 행도 제외하지 않는다** — `byCurrency` 의 `lowest/highest` 를
 *    **그대로 드러내** 셀러가 관측 폭을 보게 한다. 🟢 그리고 기존 상한 규칙(통화별 하위 3개 ·
 *    WU-149)이 **최저값을 항상 보존** 하므로 극단값은 **애초에 최저가가 될 수 없다** —
 *    실측에서도 15,200 은 **최댓값** 이다. ⟹ 제외 규칙이 **필요하지 않다**.
 * 🔴 그래서 「비정상」이라고 **판정하지 않는다** — 적는 것은 **관측 폭(배수)** 이라는 사실뿐이다.
 *
 * 🔴 이 함수가 **하지 않는** 것: 판정 변경 · 가격 제외 · 환산 · 추천가 · blocker · 수집.
 */
export interface ObservationQuality {
  /** 가격이 확인된 관측 수(= `PriceGuide.pricedCount` 와 같은 분모). */
  observationCount: number;
  independentSellerCount: number;
  /** 🔴 편중 — 가장 많은 관측을 낸 판매처와 그 비중. 관측 0 이면 null. */
  topSeller: { domain: string; count: number; sharePercent: number } | null;
  /** 🔴 품절 여부를 **확인하지 못한** 판매처 수. 「판매중」으로 세지 않는다. */
  purchasabilityUnknownCount: number;
  /** 🔴 원화 환산 근거가 **없는** 통화(환율 미확보). 그 통화는 원화로 적지 않는다. */
  fxMissingCurrencies: string[];
  /** 🟢 마지막 수집 시점(ISO). 🔴 전달 경로에 값이 없으면 null — 지어내지 않는다. */
  lastCollectedAt: string | null;
  /** 🔴 기준 시점에서 14일을 넘긴 관측 수. 🔴 시점을 모르는 행은 **세지 않는다**. */
  staleCount: number;
  /** 수집 시점을 아예 모르는 관측 수(= `staleCount` 의 분모 밖). */
  collectedAtUnknownCount: number;
  /** 🔴 같은 통화 안의 관측 폭. **판정이 아니라 사실** 이다(배수 = highest / lowest). */
  spreads: { currency: string; lowest: number; highest: number; ratio: number }[];
}

/** 🔴 14일은 **CPO 가 지목한 기준** 이다(「14일 초과 데이터 여부」) — 내가 고른 값이 아니다. */
export const OBSERVATION_STALE_DAYS = 14;

/**
 * 🔵🔵 **관측 품질의 «말» 은 여기가 owner 다**(화면에 두 벌로 적지 않는다).
 *
 * 🔴🔴 **금지 어휘를 쓰지 않는다**(CPO §3) — 「최저가」·「구매 가능 최저가」·「추천 소싱가」.
 * 🔴 「비정상」이라고 **판정하지 않는다** — 관측 폭(배수)을 **사실로** 적는다.
 * 🔴 근거가 없는 줄은 **만들지 않는다**(0 이면 그 문장이 없다 · 거짓 안심 금지).
 */
export const PURCHASABILITY_UNKNOWN_NOTE = "구매 가능 여부는 확인되지 않았습니다";
export function observationQualityNotes(q: ObservationQuality): string[] {
  if (q.observationCount === 0) return [];
  const out: string[] = [];
  out.push(`관측 ${q.observationCount}건 · 독립 판매처 ${q.independentSellerCount}곳`);
  /** 🔴 **편중** — 판매처가 둘 이상인데 한 곳이 과반이면 그 사실을 적는다. */
  if (q.topSeller != null && q.independentSellerCount >= 2 && q.topSeller.sharePercent >= 50)
    out.push(
      `관측이 ${q.topSeller.domain} 한 곳에 ${q.topSeller.sharePercent}% 몰려 있습니다(${q.topSeller.count}/${q.observationCount})`,
    );
  /** 🔴 판매처가 **하나** 면 「편중」이 아니라 **표본이 하나** 라고 적는다. */
  if (q.independentSellerCount === 1)
    out.push("한 판매처의 관측만 있습니다 — 시장 가격으로 읽지 마세요");
  if (q.purchasabilityUnknownCount > 0)
    out.push(`${PURCHASABILITY_UNKNOWN_NOTE}(${q.purchasabilityUnknownCount}곳)`);
  if (q.fxMissingCurrencies.length > 0)
    out.push(`환율 근거가 없어 원화로 환산하지 않은 통화 — ${q.fxMissingCurrencies.join(" · ")}`);
  if (q.staleCount > 0)
    out.push(`${OBSERVATION_STALE_DAYS}일이 지난 관측 ${q.staleCount}건이 섞여 있습니다`);
  if (q.collectedAtUnknownCount > 0)
    out.push(`수집 시점을 확인할 수 없는 관측 ${q.collectedAtUnknownCount}건`);
  for (const s of q.spreads)
    /**
     * 🔴🔴 **금액 형식 owner 를 재사용한다** — `amountText` 다. 1차 구현이 날 숫자를
     *    적어 `88000` 이 화면에 섰고 기존 계약 `mi-uic-01`(「한 화면에 형식이 둘이 아니다」)
     *    이 **2 FAIL** 로 잡았다. 🟢 가드를 풀지 않고 **owner 를 썼다**.
     */
    out.push(`${s.currency} 관측 폭 ${amountText(s.lowest)} ~ ${amountText(s.highest)}(${s.ratio}배)`);
  return out;
}

export function buildObservationQuality(
  j: MarketJudgement,
  market: "KR" | "OVERSEAS",
  nowIso: string,
): ObservationQuality {
  const mine = j.sellers.filter((s) => s.market === market);
  /** 🟢 가격 축의 분모를 `buildPriceGuide` 와 **같은 조건** 으로 둔다(두 수가 갈리면 거짓이다). */
  const priced = mine.filter((s) => s.price != null && s.sale !== "SOLD_OUT");
  const keyOf = (s: MarketSeller): string => {
    const raw = s.row.domain ?? "";
    if (raw.trim().length > 0) return raw.trim().toLowerCase();
    try {
      return new URL(s.row.discoveredUrl).host.toLowerCase();
    } catch {
      return s.row.discoveredUrl;
    }
  };
  const perSeller = new Map<string, number>();
  for (const s of priced) perSeller.set(keyOf(s), (perSeller.get(keyOf(s)) ?? 0) + 1);
  const top = [...perSeller.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;

  /**
   * 🔴 **환율 미확보는 「통화별」로 적는다.** 한 통화 안에서도 행마다 환산값이 있을 수
   *    있으므로(행 단위 보강), **그 통화의 어느 행에도 환산값이 없을 때만** 미확보다.
   * 🟢 환산 owner 는 `priceKrwDerived`(`attachDerivedKrw`)이고 **여기서 환산하지 않는다**.
   */
  const curSeen = new Map<string, boolean>();
  for (const s of priced) {
    const cur = (s.price as { currency: string }).currency;
    /**
     * 🔴🔴 **`KRW` 는 환산 대상이 아니다.** 1차 구현이 그것을 빼지 않아 국내 블록에
     *    「환율 근거가 없어 원화로 환산하지 않은 통화 — KRW」라는 **거짓 경고** 가 떴다.
     *    🟢 기존 계약 `mi-uic-01` 의 마운트 DOM 단언이 그 문장을 드러냈다.
     */
    if (cur === "KRW") continue;
    const hasKrw = typeof s.row.priceKrwDerived === "number" && Number.isFinite(s.row.priceKrwDerived);
    curSeen.set(cur, (curSeen.get(cur) ?? false) || hasKrw);
  }
  const fxMissingCurrencies = [...curSeen.entries()]
    .filter(([, has]) => !has)
    .map(([cur]) => cur)
    .sort();

  const stamps = priced
    .map((s) => s.row.collectedAt ?? null)
    .filter((v): v is string => typeof v === "string" && v.length > 0);
  const nowMs = Date.parse(nowIso);
  const staleMs = OBSERVATION_STALE_DAYS * 24 * 60 * 60 * 1000;
  const staleCount = Number.isFinite(nowMs)
    ? stamps.filter((v) => {
        const t = Date.parse(v);
        return Number.isFinite(t) && nowMs - t > staleMs;
      }).length
    : 0;

  return {
    observationCount: priced.length,
    independentSellerCount: perSeller.size,
    topSeller:
      top == null
        ? null
        : {
            domain: top[0],
            count: top[1],
            sharePercent: Math.round((top[1] / priced.length) * 100),
          },
    /** 🔴 `SOLD_OUT` 이 아니면서 `ON_SALE` 도 아닌 것 = **모른다**. */
    purchasabilityUnknownCount: priced.filter((s) => s.sale !== "ON_SALE").length,
    fxMissingCurrencies,
    lastCollectedAt: stamps.length === 0 ? null : stamps.slice().sort().at(-1) ?? null,
    staleCount,
    collectedAtUnknownCount: priced.length - stamps.length,
    spreads: observedSpreads(priced),
  };
}

/**
 * 🔴🔴 **`j.byCurrency` 를 쓰지 않는다** — 그 값은 **시장 필터 «전»** 집계라 🌎 폭에
 *    🇰🇷 통화가 섞인다(내 1차 구현이 그랬다). 🟢 그리고 `buildPriceGuide` 의 `byCurrency`
 *    는 **통화별 하위 3개 상한** 이 걸린 값이라 **관측 폭을 줄여 말한다** ⟹ 품질 경고에는
 *    상한 «전» 의 전수 폭을 쓴다(그래야 15,200 같은 극단값이 화면에서 사라지지 않는다).
 * 🔴 **판정하지 않는다** — 배수는 사실이고 「비정상」이라는 말은 쓰지 않는다(제외도 0).
 */
function observedSpreads(
  priced: MarketSeller[],
): { currency: string; lowest: number; highest: number; ratio: number }[] {
  const byCur = new Map<string, number[]>();
  for (const s of priced) {
    const p = s.price as { amount: number; currency: string };
    byCur.set(p.currency, [...(byCur.get(p.currency) ?? []), p.amount]);
  }
  return [...byCur.entries()]
    .map(([currency, amounts]) => {
      const lowest = Math.min(...amounts);
      const highest = Math.max(...amounts);
      return { currency, lowest, highest, ratio: Math.round((highest / lowest) * 10) / 10 };
    })
    .filter((x) => x.highest > x.lowest)
    .sort((a, b) => b.ratio - a.ratio);
}

/**
 * 🔴 **동일상품 «수» 의 말.** 🔴 WU-145 — owner 를 상수로 뺐다. 이 말은 두 곳이 쓴다
 *    (`priceGuideCountNote` · `marketEmptyNote` 의 0곳 머리) ⟹ 손으로 두 벌 적으면
 *    한쪽만 고치는 날이 오고, 그때 셀러는 **같은 축을 다른 이름으로** 보게 된다.
 */
/**
 * ══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-SELLER-RESULT-UX-REFINE-1 A-② — **「확인」 ⟹ 「확정」**
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 「동일상품 **확인** 0곳」은 「확인해 봤다」로도 읽혀서 **0 의 뜻이 흐렸다**(CPO 지적).
 *    🟢 이 숫자는 **동일상품으로 «확정» 된 판매처 수** 다 ⟹ 그 말을 그대로 쓴다.
 * 🔴 **분모는 바뀌지 않는다** — `buildPriceGuide` 의 `sameCount`(= `displayTier SAME`
 *    후보, URL 단위 중복 제거) 그대로다. 🔴 위 「반영 판매처」와 **다른 지표** 이고
 *    합치지 않는다(CPO A 명시).
 * 🔴 **`SAME_PRICE_LABEL`(「동일상품 확인 가격」)은 그대로 둔다** — 그 말은 «가격» 축의
 *    이름이고 이 상수는 «건수» 축의 이름이다. 둘을 한 번에 바꾸면 가격 어휘 계약
 *    (`wu-145` D-1)이 **다른 사실** 까지 같이 흔든다.
 */
export const SAME_CONFIRMED_COUNT_LABEL = "동일상품 확정";

/**
 * ══════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CPO 판정(2026-11-11) — **이 숫자의 단위는 「건」 이다**
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 🔴 `buildPriceGuide` 의 `sameCount` 는 **URL 단위로 중복 제거된 «후보» 수** 다 —
 *    **판매처 수가 아니다**(같은 판매처의 리스팅 둘이면 2 다).
 * 🔴 CPO 결정: **분모를 판매처 단위로 바꾸지 않는다**(집계·기존 계약 변경 금지) ⟹
 *    바꾸는 것은 **표시 단위 하나** 다 — 「N곳」 ⟹ **「N건」**.
 * 🔴 `PRESUMED_SAME` 을 확정으로 **승격하지 않는다** — SAME 판정 범위는 그대로다.
 * 🟢 단위를 **상수로** 들고 있는 이유: 이 말이 **세 곳**(건수 줄 · 빈 상태 머리 ·
 *    1차 요약)에서 나온다. 리터럴로 두면 한 곳만 고치는 날이 오고, 그때 같은 축이
 *    「N곳」과 「N건」으로 갈린다(이 저장소가 반복해 막아 온 「owner 둘」).
 */
export const SAME_CONFIRMED_COUNT_UNIT = "건";
/** 🟢 세는 자리마다 **이 함수 하나** 를 쓴다(짝이 어긋날 길이 없다). */
export function sameConfirmedCountText(n: number): string {
  return `${SAME_CONFIRMED_COUNT_LABEL} ${n}${SAME_CONFIRMED_COUNT_UNIT}`;
}

/** 🔴 그 숫자들을 **셀러의 말** 로. 「동일상품 확정」과 「가격 확인」을 가른다. */
export function priceGuideCountNote(g: PriceGuide): string {
  const parts = [
    sameConfirmedCountText(g.sameCount),
    `판매중 확인 ${g.onSaleCount}곳`,
    `가격 확인 ${g.pricedCount}곳`,
  ];
  if (g.unpricedCount > 0) parts.push(`가격 확인 필요 ${g.unpricedCount}곳`);
  return parts.join(" · ");
}

/**
 * 🔴🔴 **기준가격 문장.** `basis` 에 따라 **다른 말** 을 쓴다 —
 *    1건을 「가격대」나 「평균」으로 적으면 CPO 가 금지한 그 거짓이 된다.
 * 🔴 통화 **환산 0** · 추천가를 **계산하지 않는다**(그 수식은 원가·수수료 축이고
 *    §00-B 가격 보류다 — 지어내면 셀러가 그 숫자로 가격을 정한다).
 */
export function priceGuideHeadline(g: PriceGuide): string | null {
  if (g.basis === "NONE") return null;
  return g.byCurrency
    .map((c) =>
      c.n >= 2 && c.highest > c.lowest
        ? `${c.currency} ${c.lowest} ~ ${c.highest}`
        : `${c.currency} ${c.lowest}`,
    )
    .join(" · ");
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 WU-145 ① — **셀러 화면의 가격 어휘는 «하나» 다** (CPO 확정 2026-10-22)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **「시장 참고가격」을 쓰지 않는다**(CPO 명시 금지). 이유는 취향이 아니라 **충돌** 이다:
 * ```
 * `MI_SAME_AREA_SCOPE` 가 「참고가격」을 **이미 다른 뜻** 으로 쓴다 —
 * 그쪽은 **유사상품까지 포함한 참고 축**(`domestic-reference` · `🧾 해외 동일상품
 * 참고가격`)이고, 그 블록들의 제목은 `wu-056r1` 계약이 **글자로 잠그고 있다**.
 * ⟹ 1차 결론에 「시장 참고가격」을 쓰면 **같은 말이 두 뜻** 이 된다.
 * ```
 * 🟢 그래서 1차 결론의 말은 **「동일상품 확인 가격」** 하나로 고정하고, 2차(`mi-detail-fold`)
 *    안의 **참고가격 블록은 한 글자도 건드리지 않는다** — 두 말을 **섞지 않는다**.
 *
 * 🔴 라벨 owner 를 **상수 하나** 로 둔다 — 두 시장 제목을 손으로 두 벌 적으면
 *    한쪽만 고치는 날이 온다(`MARKET_LABEL` 이 생긴 그 이유).
 */
export const SAME_PRICE_LABEL = "동일상품 확인 가격";
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-SELLER-MARKET-COMPARISON-A — **국내 ↔ 해외 비교 세 줄의 어휘**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **새 어휘 가족을 만들지 않는다** — 위 `SAME_PRICE_LABEL`(「동일상품 확인 가격」)과
 *    같은 자격을 가리키므로 그 말을 **그대로 이어** 쓴다.
 * 🔴🔴 **자격 범위를 라벨이 말한다**(CPO §2). 해외 최저가는 아무 후보의 최저가 아니다 —
 *    서버 퍼널 다섯을 **전부 통과** 한 후보 중의 최저다:
 * ```
 * ① 「동일상품 아님」(EXCLUDED) 제외      ② verdict ∈ {SAME, PRESUMED_SAME}
 * ③ 관측된 차이(가격 부적격 blocker) 제외  ④ 금액 있음
 * ⑤ 가격 확인됨(VERIFIED_CURRENT)        ⑥ 원화 환산 가능
 * ```
 * 🔴 그래서 「해외 최저가」라고만 적지 않는다 — 카드 목록에 **더 싼 후보가 보여도**
 *    그것이 위 자격을 못 넘으면 이 숫자가 아니고, 그 차이를 셀러가 오해한다.
 */
export const COMPARE_DOMESTIC_LABEL = `국내 ${SAME_PRICE_LABEL}`;
export const COMPARE_OVERSEAS_LABEL = `해외 ${SAME_PRICE_LABEL} 최저`;
/**
 * 🔴🔴🔴 **차액 어휘를 여기에 두지 않는다** (CPO 전략 정정 2026-11-10)
 *
 * 1차에 `COMPARE_DIFF_LABEL`(「국내 − 해외 차이」)과 방향 문구 셋을 만들었다가
 * **전부 제거했다.** 🔴 CPO: 「차액을 계산해 셀러의 **판매 결정을 유도** 하지 않는다 —
 * 가격 정보는 **정확하게 제공** 하고 **판매 판단은 MI** 가 담당한다.」
 * 🔴 그래서 이 파일은 국내·해외 가격을 **나란히 부르는 말** 까지만 소유한다.
 * 🔴 다시 만들지 않는다 — 차액이 필요해 보이면 그것은 **판단 채널(CASE·MI)** 의 일이다.
 */
/** 🔴 위 퍼널을 한 줄로 — 「무엇의 최저인지」를 화면이 직접 말한다. */
export const COMPARE_SCOPE_NOTE =
  "해외 값은 동일상품으로 확인되고 가격까지 확인된 후보 중 원화 환산이 가능한 최저가입니다.";
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 CORE-2AO-R1 — **해외 제목의 owner 는 «이것» 이다**(내가 틀린 자리를 고쳤다)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 CORE-2AO 가 「해외에서 **동일상품** 주장을 뺀다」를 받고 `OVERSEAS_REFERENCE_TITLE`
 *    을 바꿨다. **그 상수는 화면에 뜨는 자리가 아니었다** — CEO 캡처에 그대로
 *    「해외 동일상품 확인 가격」이 남았다. 두 상수가 **같은 슬롯의 두 상태** 를 그린다:
 * ```
 * 🌎 MarketBlock
 *   sameCount === 0 → <OverseasReferencePrice>   제목 = OVERSEAS_REFERENCE_TITLE
 *   sameCount  > 0 → price-guide-overseas        제목 = PRICE_GUIDE_TITLE.OVERSEAS  ← 뜨는 쪽
 * ```
 * 🔴 B226AC009 는 해외 SAME **4** 라 **아래쪽만** 뜬다 ⟹ 내 수정이 발화하지 않았다.
 *    (WU-145 가 「자리가 **둘** 이었다」를 적어 둔 그 함정의 **재발** 이다.)
 * 🟢 그래서 **두 상태가 한 이름을 공유하도록 owner 를 하나로 묶었다** — 한쪽만 고치는
 *    길이 **구조적으로 없다**. 🔴 그리고 그것이 의미상으로도 맞다: 두 분모 **모두**
 *    `COMPARISON` 을 포함할 수 있어 **「동일상품」이라고 단정할 수 없다**.
 * 🔴 🇰🇷 는 **건드리지 않았다**(CPO: 「`국내 참고가격`이라는 명칭은 유지 → 정상」).
 */
/**
 * 🔴🔴 **CORE-2AO-R2 — 아이콘이 `💰` 에서 «시장 깃발» 로 바뀌었다.**
 *    1차에서 `MARKET_LABEL`(「🌎 해외」)을 빼면서 **시장 아이콘이 화면에서 사라졌다**
 *    (배포 전 계약이 잡았다). 🟢 CPO 목업이 「🇰🇷 국내 참고가격 / 🌎 해외 최저 소싱가」
 *    이므로 **제목이 그 아이콘을 들고 있는 것** 이 맞다.
 * 🔴 `OverseasReferencePrice` 의 기본 아이콘 **🧾 는 건드리지 않았다**(`wu-056r1` 계약).
 */
export const PRICE_GUIDE_TITLE: Record<"KR" | "OVERSEAS", string> = {
  KR: `🇰🇷 국내 ${SAME_PRICE_LABEL}`,
  OVERSEAS: `🌎 ${OVERSEAS_REFERENCE_TITLE}`,
};

/* ═══════════ 🔴🔴🔴 WU-146 ② — **「💡 판매 판단」은 «상태별» 결론이다** ═══════════
 *
 * 🔴 CPO(2026-10-22): 「**동일상품 3곳 / 가격 USD 58** 만 보여주는 것은 «데이터 표시» 다.
 *    우리가 필요한 것은 **셀러 판단을 돕는 결론**」.
 * 🔴🔴 WU-145 의 한 줄은 **상태와 무관하게 같은 말** 이었다(「확인된 동일상품 가격을
 *    기준으로 … 참고할 수 있습니다」) ⟹ 가격이 하나든 셋이든 국내가 0 이든 **똑같이** 적혔다.
 *    그래서 그 문장은 결론이 아니라 **안내문** 이었다. 이 함수가 그것을 갈랐다.
 *
 * 🔴 **금지(CPO 명시)** — 「시장 평균」·「적정 판매가」·「권장 판매가」를 쓰지 않는다.
 *    우리가 가진 것은 **시장 기준가격** 이고 셀러의 원가·수수료·마진이 **없다**(§00-B).
 * 🔴 통화를 **환산해 하나로 합치지 않는다**(「GBP 37 / USD 58」로 **나란히** 적는다).
 * 🔴 **가격 숫자를 새로 집계하지 않는다** — `j.byCurrency`(화면이 이미 쓰는 그 값)를
 *    읽는다. 그래야 「seller-facing price owner = 1」(STEP 7-1)이 유지된다.
 */

/**
 * 🔴🔴🔴 **이름이 `sellerDecision` 이 «아닌» 이유 — 회귀가 잡았다.**
 *
 * 1차 구현을 `sellerDecision` 이라 불렀고 `wu-130` **F-4** 가 FAIL 했다:
 * 「통합은 **표시만** 이다 — 집계/판정/알림 어휘가 그 영역에 없다」.
 * 🔴 **그 가드가 맞았다** — `sellerDecision` 은 **이미 판매판정 owner 의 어휘** 다:
 * ```
 * market-intelligence.ts:846        const sellerDecision = buildSellerDecision({ … })  → finalVerdict
 * packages/pricing/…/unified-price-decision.ts   sellerDecisionStateFromUnifiedDecision
 * packages/pricing/representative-seller-decision.ts · seller-action.ts  computeSellerAction
 * ```
 * ⟹ 같은 이름이 **두 개의 다른 것**(실제 판매판정 ↔ 결론 «문장» 생성기)을 가리키면,
 *    다음 사람이 이 표시 영역에서 **판정이 일어난다고 읽는다**. 그것이 그 가드가 막는 것이다.
 * 🟢 그래서 **가드를 느슨하게 하지 않고 이름을 이 파일의 어휘 가족** 으로 옮겼다 —
 *    `MARKET_JUDGEMENT_TITLE` · `MARKET_JUDGEMENT_NOTE` · `buildMarketJudgement` ·
 *    `market-judgement` 가 이미 그 가족이다(WU-133 이 `blocker-text.ts` 를 따로 만든 그 선례).
 * 🔴 **DOM 이름(`data-testid="seller-decision"`)은 그대로 둔다** — 그것은 셀러가 보는
 *    「💡 판매 판단」의 이름이고 CPO 의 말이다. 가드가 보는 것은 **코드 어휘** 다.
 */
/**
 * 🔴🔴🔴 CORE-2S §5-② — **`NO_SAME_WITH_REFERENCE` 가 새로 생겼다. 그 이유를 적는다.**
 *
 * 🔴 전까지 상태가 셋이라, 「SAME 0」이면 참고가격이 **있어도** 결론이
 *    「아직 동일상품으로 확정된 판매처가 없습니다」로 끝났다. ⟹ CEO 화면의 바로 그 모양이다 —
 *    **🇰🇷 블록에 `KRW 88,000` 이 떠 있는데 결론은 그 숫자를 한 글자도 말하지 않았다.**
 * 🔴🔴 그것이 §2 가 지목한 모순이다: 「국내 참고가격 **1곳**」 ↔ 「동일상품 확정 **0곳**」은
 *    **모순이 아니라 서로 다른 두 축** 이고, 결론이 그 둘을 **같이** 말해야 한다.
 * 🟢 **판정을 바꾸지 않았다** — `PRESUMED_SAME → SAME` 승격 0 · threshold 0 · 집계 0.
 *    바뀐 것은 **이미 만든 참고가격 집계의 «존재» 를 결론이 읽는다** 는 것뿐이다.
 * 🔴 그리고 그 상태는 `PRICED`(= SAME 가격 확인)와 **반드시 달라야** 한다 —
 *    참고가격은 **확정 가격이 아니다**(유사상품까지 포함한 참고 축 · `MI_SAME_AREA_SCOPE`).
 */
export type MarketDecisionKind = "NO_SAME" | "NO_SAME_WITH_REFERENCE" | "SAME_NO_PRICE" | "PRICED";

export interface MarketDecisionLines {
  kind: MarketDecisionKind;
  /** 🔴 **문장 배열** 이다 — 한 문장에 몰아넣으면 셀러가 읽지 않는다(CPO 예시도 2줄). */
  lines: string[];
}

/**
 * 🔴 산문용 시장 이름. 🔴 `MARKET_LABEL` 과 **다른 자리** 인 이유 — 그쪽은 **뱃지**
 *    (「🇰🇷 국내」)라 이모지를 들고 있고, 문장 안에 넣으면 「🇰🇷 국내에서 동일상품
 *    판매가가 확인됩니다」가 된다. 🟢 두 쓰임이 달라서 둘이고, **둘 다 상수** 다.
 */
const MARKET_PLAIN_NAME: Record<"KR" | "OVERSEAS", string> = { KR: "국내", OVERSEAS: "해외" };

/* ═══════ 🔴🔴🔴 WU-148 — **시장이 다른 것은 «검색» 이 아니라 «가격 해석» 이다** ═══════
 *
 * 🔴 CPO(2026-10-22): 「국내와 해외의 차이는 **검색 시스템이 아니라 가격 해석** 이다」
 * ```
 * 🇰🇷 국내   «시장 가격대»     — 89,000 ~ 95,000 ⟹ 「대략 9만원대에 형성돼 있다」
 * 🌎 해외   «최저 확인가»     — 어디에서 얼마에 가장 싸게 팔리는가
 * ```
 * 🔴 **1개를 가격대라고 부르지 않는다**(STEP 4 명시) — 「가격대 확정 불가」로 적는다.
 * 🔴 **환산 0** — 통화를 섞어 하나의 숫자로 만들지 않는다.
 */

/** 🔴 국내 가격 신호의 **상태**. 1건과 가격대를 **다른 말** 로 적기 위한 축이다. */
export type PriceBandKind = "NONE" | "SINGLE" | "BAND";

export interface DomesticPriceBand {
  kind: PriceBandKind;
  /** 🔴 통화를 **지어내지 않는다** — 국내라고 KRW 로 단정하지 않는다(관측값을 쓴다). */
  currency: string | null;
  lowest: number | null;
  highest: number | null;
  n: number;
}

/**
 * 🔴🔴 **국내는 「최저가 하나」가 아니라 «가격대» 다**(CPO STEP 4).
 *
 * 🔴 **새 집계를 만들지 않는다** — `buildPriceGuide(j,"KR")` 가 이미 낸 `byCurrency` 를 읽는다.
 * 🔴🔴 **통화가 둘 이상이면 «가격대를 만들지 않는다»** — 그러려면 환산이 필요하고
 *    환산은 금지다(`overseas-reference` 계약). 그 경우 **가장 건수가 많은 통화** 도
 *    고르지 않는다 — 🟢 **단일 통화일 때만** 가격대를 말한다(정직한 상한).
 */
export function domesticPriceBand(g: PriceGuide): DomesticPriceBand {
  if (g.byCurrency.length !== 1) {
    return { kind: "NONE", currency: null, lowest: null, highest: null, n: 0 };
  }
  const c = g.byCurrency[0];
  /** 🔴 **같은 금액 둘은 가격대가 아니다**(WU-139 B-2 와 같은 규칙). */
  const kind: PriceBandKind = c.n >= 2 && c.highest > c.lowest ? "BAND" : "SINGLE";
  return { kind, currency: c.currency, lowest: c.lowest, highest: c.highest, n: c.n };
}

/** 🔴 「가격대 확정 불가」를 **글자로** 말한다 — 1건을 가격대처럼 읽히게 두지 않는다. */
export const PRICE_BAND_UNDETERMINED = "가격대 확정 불가";
export const DOMESTIC_BAND_LABEL = "국내 시장 가격대";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 MI-UI-CONSISTENCY-01 P0-A — **같은 통화가 한 화면에서 두 형식으로 떴다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CONTROL 실측(두 시장에 **구조적으로 동일한** 입력을 넣은 마운트 DOM):
 * ```
 * 🇰🇷 국내 블록   「KRW 88000 ─ 95000」   ← 이 함수       🔴 구분자 없음
 * 🇰🇷 국내 참고가격「KRW 88,000」          ← overseas-reference.ts:237  🟢 구분자 있음
 * ```
 *    ⟹ **같은 화면 · 같은 통화 · 같은 성격의 금액** 인데 형식이 다르다.
 * 🔴 해외가 멀쩡해 «보였던» 이유는 규칙이 달라서가 아니라 **금액이 작아서** 다
 *    (`GBP 37` 은 구분자가 들어갈 자리가 없다) ⟹ 같은 결함이 두 함수에 있었다.
 *
 * 🟢 **새 포맷터를 만들지 않는다** — 이 영역의 금액 형식 owner 는
 *    `overseas-reference.ts:237-240`(`${currency} ${lo.toLocaleString("ko-KR")}`)이고
 *    그 모양을 그대로 쓴다.
 * 🔴🔴 `formatKrwAmount`·`formatOriginAmount`(mi-headline.ts)를 **쓰지 않는다** —
 *    둘 다 `₩` 를 낸다. 이 영역 전체에 `₩` 를 금지하는 계약이 **6건** 있다
 *    (`wu-141-r3` C-1-b · `wu-144` F · `wu-145` B-3 · `wu-146` 1-b · `wu-148` B-2 ·
 *     `wu-139` B-5) ⟹ ISO 코드 형식(`KRW 88,000`)을 유지한다.
 * 🔴 **집계·분모·판정·환산 변경 0** — 숫자 자체는 한 글자도 바뀌지 않는다.
 */
function amountText(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

export function domesticBandText(b: DomesticPriceBand): string | null {
  if (b.kind === "NONE" || b.currency == null || b.lowest == null) return null;
  if (b.kind === "SINGLE") return `${b.currency} ${amountText(b.lowest)} · ${PRICE_BAND_UNDETERMINED}`;
  return `${b.currency} ${amountText(b.lowest)} ─ ${amountText(b.highest ?? b.lowest)}`;
}

/**
 * 🔴🔴🔴 **해외는 «최저 확인가» 다** — 그런데 **통화가 섞이면 최저를 고를 수 없다.**
 *
 * 🔴 CPO 예시(「최저 USD 58」)는 **단일 통화 가정** 이다. 🔴 그러나 실측 S1 은
 *    **CAD 64 · GBP 37 · USD 58 세 통화** 다 — 거기서 「GBP 37 이 최저」라고 적으면
 *    **거짓** 이다(비교하려면 환산이 필요하고 환산은 금지다).
 * 🟢 그래서 **통화별 최저** 를 적는다. 통화가 하나면 그것이 곧 「최저 확인가」다.
 * 🔴 **새 집계 0** — `byCurrency[].lowest` 가 이미 그 값이다.
 */
/**
 * 🔵🔵🔵 **MI-OVERSEAS-SOURCING-OBSERVATION-DISPLAY-01 — 명칭이 바뀌었다**(CPO 확정).
 *
 * 🔴🔴 전까지 「최저 **확인**가」였다. 그 말은 **구매 가능성을 확인했다** 는 뜻으로 읽힌다 —
 *    그런데 실측에서 `sold_out` 이 **90/90 전건 「모름」** 이다(§5.2 통과 해외 전수).
 *    ⟹ 🔴 그 라벨은 우리가 **갖고 있지 않은 근거** 를 주장한다.
 * 🟢 그래서 CPO 가 **「수집 최저 관측가」** 로 고정했다 — 「우리가 수집해서 관측한
 *    값 중 최저」까지만 말한다. 🔴 「구매 가능 최저가」·「추천 소싱가」로 바꾸지 않는다.
 */
/**
 * 🔵🔵 **MI-OVERSEAS-LABEL-CONSISTENCY-01 — 「해외」를 뺀다**(CPO 결정 ⒝ · 2026-11-25).
 *
 * 🔴 이 라벨은 **제목이 「🌎 해외 최저 소싱가」인 블록 «안»** 에 선다 ⟹ 「해외」를 두면
 *    한 블록에서 **그 말이 두 번** 나온다(실측 덤프가 그것을 드러냈다).
 * 🔴🔴 **제목은 건드리지 않았다** — `OVERSEAS_REFERENCE_TITLE` 은 CEO 확정 상수이고
 *    소비처 **28곳** · `wu-056r1` 계약이 그 글자에 묶여 있다(CPO 유지 결정).
 */
export const OVERSEAS_LOWEST_LABEL = "수집 최저 관측가";
export const OVERSEAS_LOWEST_PER_CURRENCY_NOTE =
  "통화가 여러 개라 하나의 최저가로 합치지 않습니다 — 통화별 수집 최저 관측가입니다.";

export function overseasLowestText(g: PriceGuide): string | null {
  if (g.byCurrency.length === 0) return null;
  /** 🔴 MI-UI-CONSISTENCY-01 — 국내와 **같은 형식 owner** 를 쓴다(위 `amountText` 주석). */
  return g.byCurrency.map((c) => `${c.currency} ${amountText(c.lowest)}`).join(" · ");
}

/** 🟢 통화가 하나일 때만 「최저 확인가 X」라고 **단정** 할 수 있다. */
export function overseasHasSingleCurrency(g: PriceGuide): boolean {
  return g.byCurrency.length === 1;
}

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 CORE-2E §4-4 — **원화 보조 표시를 «구현했다가 되돌렸다».** 이유를 남긴다.
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * CPO 는 「`GBP 37 (약 ₩XX,XXX)` 형태를 **허용한다**」고 했다 — **요구가 아니라 허용** 이다.
 * 🟢 실제로 구현해 마운트 DOM 까지 붙였고, **두 가지가 동시에 드러나 되돌렸다**:
 *
 * ```
 * 🔴🔴 ① **거짓 숫자가 나온다.** 실측 — `CAD 64` → **「약 ₩64」**.
 *    `convertToKrw` 는 주석이 명시한 대로 「알 수 없는 통화는 변환하지 않고 원래
 *    금액을 그대로 KRW 로 취급」 한다(`pricing/currency.ts:24`). 고정표에 **CAD 가
 *    없어서** 64 CAD 가 **₩64** 로 셀러 화면에 떴다. 🔴 「약」을 붙여도 그것은 거짓이다.
 *    🟡 안전한 쪽은 `convertToKrwStrict`(모르는 통화 → `null`)지만, 그러면 **통화마다
 *       보이는 줄이 달라진다** — 그것은 **가격 표시 정책** 이다.
 * 🔴 ② **기존 계약 6건이 그 영역 전체에 `₩` 를 금지한다** — `wu-141-r3` C-1-b ·
 *    `wu-144` F · `wu-145` B-3 · `wu-146` 1-b · `wu-148` B-2 · `wu-139` B-5.
 *    그 금지들은 「seller-facing 가격 숫자의 owner 는 **하나**」와 「통화를 **합치지
 *    않는다**」를 지킨다. 🔴 **「허용」 한 줄로 그 여섯을 풀지 않았다.**
 * ```
 *
 * 🔵 **CPO 판정 사안** — 넣으려면 ⒜ `convertToKrwStrict` 로 바꿔 미지원 통화는
 *    **표시하지 않고** ⒝ 그 여섯 앵커를 **성질 기반** 으로 갱신해야 한다.
 * 🔴 §10 의 PASS 기준에 이 표시는 **없다** ⟹ CTO 가 임의로 밀지 않았다.
 */

/**
 * 🔴🔴 **시장 블록의 가격 한 줄 — owner 하나.**
 *
 * 🔴 전까지 두 시장이 `priceGuideHeadline`(통화별 범위) **하나** 를 같이 썼다 ⟹
 *    국내에도 「범위」가, 해외에도 「범위」가 나왔다. 🔴 CPO 가 가른 해석
 *    (국내=가격대 · 해외=최저 확인가)이 **화면에 반영되지 않았다**.
 * 🟢 이 함수가 그 분기를 **한 곳에서** 소유한다 — 호출부(MarketBlock)는 분기하지 않는다.
 * 🔴 가격이 없으면 `null` — 호출부가 「확인된 가격이 아직 없습니다」를 쓴다(기존 계약).
 */
/**
 * 🔵🔵 MI-KR-PRICE-TIER-01 — **추정 가격 형성대 한 줄.**
 *
 * 🔴 **확정 금액과 합치지 않는다** — 별도 문장이고 **「추정」을 글자로** 말한다
 *    (CPO §4 「추정 가격은 추정임을 명확히 표시한다」).
 * 🔴 **환산 0 · 통화 혼합 0** — 통화별로만 적는다(표준 §5.4).
 * 🔴 근거가 없으면 **줄을 만들지 않는다**(`null`).
 */
export const PRESUMED_PRICE_LABEL = "동일상품 추정 가격대";
export const PRESUMED_PRICE_NOTE =
  "동일상품으로 «추정» 된 판매처의 가격입니다 — 확정 가격대와 합산하지 않습니다.";

export function presumedPriceLine(g: PriceGuide): string | null {
  if (g.byCurrency.length === 0) return null;
  const parts = g.byCurrency.map((r) =>
    r.lowest === r.highest
      ? `${r.currency} ${r.lowest.toLocaleString("ko-KR")}`
      : `${r.currency} ${r.lowest.toLocaleString("ko-KR")} ~ ${r.highest.toLocaleString("ko-KR")}`,
  );
  return `${PRESUMED_PRICE_LABEL} ${parts.join(" · ")} (${g.pricedCount}곳)`;
}

export function marketPriceHeadline(g: PriceGuide): string | null {
  if (g.market === "KR") return domesticBandText(domesticPriceBand(g));
  const lowest = overseasLowestText(g);
  return lowest == null ? null : `${OVERSEAS_LOWEST_LABEL} ${lowest}`;
}

/** 🔴 그 한 줄이 **무엇인지** 를 셀러에게 말한다 — 숫자만 두면 「최저」인지 「가격대」인지 모른다. */
export function marketPriceHeadlineLabel(g: PriceGuide): string | null {
  if (g.market === "KR") {
    const b = domesticPriceBand(g);
    return b.kind === "BAND" ? DOMESTIC_BAND_LABEL : null;
  }
  return overseasHasSingleCurrency(g) ? null : OVERSEAS_LOWEST_PER_CURRENCY_NOTE;
}

/**
 * 🔴🔴🔴 **셀러가 첫 화면에서 읽는 «결론».**
 *
 * 🔴 「동일상품이 없다」·「국내 판매처 없음」·「시장에 없음」을 **쓰지 않는다**(STEP 3).
 *    `SAME = 0` 의 뜻은 **「현재 MI 가 동일상품으로 확정한 후보가 0 개」** 이고
 *    **시장 부재가 아니다**(WU-091 어휘 계약 · 계약이 글자로 잠근다).
 * 🔴 국내 0 의 「해외를 기준으로 참고」 문장은 **해외에 실제 가격이 있을 때만** 쓴다
 *    (CPO 명시 — 없는데 쓰면 그것이 바로 「없는 데이터를 기준으로 만들기」다).
 */
/**
 * 🔴 MI 가 이미 낸 **두 참고가격 집계**(`candidateDomesticPrice` ·
 *    `candidateOverseasPrice`). 🔴 이 파일은 그것을 **계산하지 않는다** —
 *    「있는가 · 몇 곳인가 · 통화가 몇 개인가」만 읽는다(금액을 꺼내지 않는다).
 */
export interface MarketReferencePrices {
  domestic?: OverseasPriceSummary | null;
  overseas?: OverseasPriceSummary | null;
}

/**
 * 🔴 **`count > 0` 만 보고 「가격이 있다」로 적지 않는다.** 통화 칸이 비어 있으면
 *    화면의 참고가격 블록도 **렌더되지 않는다**(`buildOverseasReference` 가 `null`) ⟹
 *    결론만 「가격이 확인됐습니다」라고 말하면 **없는 숫자를 가리키는 거짓** 이 된다.
 * 🟢 그래서 그 컴포넌트와 **같은 조건** 을 쓴다(술어를 두 벌로 두지 않는다).
 */
export function hasReferencePrice(s?: OverseasPriceSummary | null): boolean {
  return !!s && s.count > 0 && Object.keys(s.byCurrency ?? {}).length > 0;
}

/** 🔴 참고가격이 선 **시장 이름**. 순서는 화면과 같다(🇰🇷 국내 → 🌎 해외). */
export function referenceMarkets(refs?: MarketReferencePrices): string[] {
  const out: string[] = [];
  if (hasReferencePrice(refs?.domestic)) out.push(MARKET_PLAIN_NAME.KR);
  if (hasReferencePrice(refs?.overseas)) out.push(MARKET_PLAIN_NAME.OVERSEAS);
  return out;
}

/** 🔴 통화 **개수** 만 센다 — 금액을 꺼내지 않는다(그 숫자 owner 는 참고가격 블록이다). */
export function referenceCurrencyCount(refs?: MarketReferencePrices): number {
  const cur = new Set<string>();
  for (const s of [refs?.domestic, refs?.overseas]) {
    if (!hasReferencePrice(s)) continue;
    for (const c of Object.keys((s as OverseasPriceSummary).byCurrency)) cur.add(c);
  }
  return cur.size;
}

/** 🟢 그 집계가 **몇 곳** 기준인가 — 「한 곳뿐이라 가격대가 아니다」를 말하기 위해서다. */
export function referenceSellerCount(s?: OverseasPriceSummary | null): number {
  return hasReferencePrice(s) ? (s as OverseasPriceSummary).count : 0;
}

/**
 * 🔴🔴 CORE-2S — **`refs` 는 «옵셔널» 이다.** 주지 않으면 **동작이 전과 똑같다**
 *    (WU-140 이 `countPendingCandidates(rows, market?)` 에 쓴 그 선례 그대로) ⟹
 *    기존 호출부·계약이 한 줄도 바뀌지 않는다.
 */
export function marketDecisionLines(
  j: MarketJudgement,
  refs?: MarketReferencePrices,
): MarketDecisionLines {
  /** 🟢 시장별 수치는 **기존 owner** 가 낸다 — 여기서 다시 세지 않는다. */
  const kr = buildPriceGuide(j, "KR");
  const os = buildPriceGuide(j, "OVERSEAS");

  if (j.sellers.length === 0) {
    /**
     * 🔴🔴🔴 **여기가 CEO 화면의 모순이 살던 자리다.**
     *    SAME 0 이면 참고가격이 **있어도** 결론이 「없습니다」로 끝났다 —
     *    바로 위 🇰🇷 블록에 `KRW 88,000` 이 떠 있는데 말이다.
     * 🟢 이제 **그 둘을 한 결론에서 같이** 말한다. 🔴 승격 0 · 집계 0 · 금액 출력 0
     *    (금액은 참고가격 블록이 **유일한 owner** 다 — 여기서 숫자를 또 적으면
     *    「가격 숫자 중복 금지」 계약을 깬다).
     */
    const markets = referenceMarkets(refs);
    if (markets.length === 0) {
      return {
        kind: "NO_SAME",
        /** 🔴 「없다」로 끝내지 않는다 — **어디서 볼 수 있는지** 까지 말한다. */
        lines: [
          "아직 동일상품으로 확정된 판매처가 없습니다.",
          "확인된 후보와 보류 사유는 아래 상세 근거에서 볼 수 있습니다.",
        ],
      };
    }
    const where = markets.join("·");
    /**
     * 🔴🔴 CORE-2AO-R1 — **금액을 적지 않는다**(CORE-2W §4-C 를 닫았다 · 이 파일 머리).
     *    🟢 「확인됐다」는 사실은 그대로 말한다 — 사라진 것은 **숫자뿐** 이고
     *       그 숫자는 바로 위 🇰🇷 블록이 **유일한 owner** 로 들고 있다.
     */
    return {
      kind: "NO_SAME_WITH_REFERENCE",
      lines: [
        hasReferencePrice(refs?.domestic)
          ? `${MARKET_PLAIN_NAME.KR} 참고가격이 확인됐습니다.`
          : `${where}에서 같은 상품으로 보이는 판매처의 가격은 확인됐습니다.`,
        `다만 현재 동일상품으로 확정된 판매처는 없어, 동일상품 가격으로 확정하지 않습니다.`,
        `지금의 시장가격 판단 근거는 위 ${where} 블록의 참고가격입니다.`,
      ],
    };
  }

  if (j.byCurrency.length === 0) {
    return {
      kind: "SAME_NO_PRICE",
      /** 🔴 가격을 **지어내지 않는다** — 링크로 보내는 것이 정확한 답이다(WU-139). */
      lines: [
        "동일상품은 확인됐지만 확인된 판매가가 아직 없습니다.",
        "아래 판매처 목록의 링크에서 직접 확인할 수 있습니다.",
      ],
    };
  }

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 WU-148 — **시장별로 «다른 해석» 을 말한다** (CPO STEP 1/4/5/9)
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 전까지는 두 시장을 **한 문장** 으로 뭉쳐(「{국내·해외} 동일상품 가격이
   *    확인됩니다」) **같은 해석** 을 적었다. 🔴 그런데 셀러가 두 시장에서 묻는 질문이
   *    **다르다**(CPO):
   * ```
   * 🇰🇷 국내  「이 상품은 국내에서 대략 얼마에 형성돼 있나」  → **시장 가격대**
   * 🌎 해외  「어디에서 얼마에 가장 싸게 팔리나」            → **최저 확인가**
   * ```
   * 🟢 그래서 **시장마다 한 줄씩** 적는다. 🔴 집계는 **하나도 새로 만들지 않았다** —
   *    `buildPriceGuide` 가 이미 낸 `byCurrency` 를 두 해석기가 읽는다.
   * 🔴 **「약 9만원대」를 만들지 않았다** — 그 말은 금액을 만원 단위로 **버림** 해야
   *    나오고, 가격대가 89,000~105,000 이면 **거짓** 이 된다(새 반올림 규칙 = 새 정책).
   *    🟢 그래서 **관측된 숫자를 그대로** 적는다.
   */
  const lines: string[] = [];

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴🔴🔴 CORE-2AO-R1 — **결론은 «해석» 만 말한다. 금액은 위 블록이 말했다.**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴 전까지 이 블록이 `GBP 37 · USD 58` 과 `KRW 88,000` 을 **그대로 다시** 적었다.
   *    바로 위 🇰🇷/🌎 블록이 같은 숫자를 들고 있으므로 셀러 화면에 **같은 금액이 두 번**
   *    떴고, 그것이 CEO 가 FAIL 로 지목한 모양이다(CPO: 「상단 가격 블록이 이미
   *    보여주므로 중복하지 않음」).
   * 🟢 **지운 것은 숫자뿐이고 «의미» 는 한 줄도 잃지 않았다**:
   * ```
   * 🇰🇷 BAND    가격대가 있다        → 🌟 그 사실은 블록 헤드라인 + `headLabel` 이 말한다
   * 🇰🇷 SINGLE  1건이라 가격대 아님   → **남긴다**(블록만으로는 셀러가 「가격대」로 읽는다)
   * 🇰🇷 NONE    통화가 섞여 못 합친다 → **남긴다**(환산 금지의 «이유» 다)
   *            🔴 `pricedCount > 0` 안이라 `NONE` 은 「가격 없음」이 **아니다**
   *               (`PriceBandKind` 에 `MIXED` 라는 값은 **없다** — typecheck 가 잡았다)
   * 🌎 단일통화  최저 확인가          → 블록 헤드라인이 **그 문장 그대로** 말한다
   * 🌎 혼합통화  하나로 안 합친다      → **남긴다**(`OVERSEAS_LOWEST_PER_CURRENCY_NOTE`)
   * ```
   * 🔴 집계·판정·통화 분리 규칙은 **한 글자도** 바뀌지 않았다 — `buildPriceGuide` ·
   *    `domesticPriceBand` · `overseasHasSingleCurrency` 는 그대로 호출된다.
   */
  if (kr.pricedCount > 0) {
    const band = domesticPriceBand(kr);
    if (band.kind === "SINGLE") {
      /** 🔴 **1개를 가격대라고 부르지 않는다**(CPO STEP 4 명시). */
      lines.push(`${MARKET_PLAIN_NAME.KR}는 확인된 가격이 1건이라 가격대를 말하지 않습니다.`);
    } else if (band.kind === "NONE") {
      /** 🔴 통화가 섞였다 — **환산해서 가격대를 만들지 않는다.** */
      lines.push(`${MARKET_PLAIN_NAME.KR} 확인 가격의 통화가 여러 개라 하나의 가격대로 합치지 않았습니다.`);
    }
  }

  /**
   * 🔴🔴 **해외 줄은 «아예» 세우지 않는다.** 통화가 섞였을 때의 말
   *    (`OVERSEAS_LOWEST_PER_CURRENCY_NOTE`)은 🌎 블록의 `marketPriceHeadlineLabel`
   *    이 **이미 그 자리에서** 말한다 ⟹ 결론이 또 적으면 **같은 문장이 두 번** 뜬다.
   * 🔴 이것은 추측이 아니라 **배포 전 마운트 DOM 실측으로 잡았다**
   *    (`core-2ao-r1-screen-dump` · 1차 구현에서 실제로 두 번 떴다).
   * 🟢 「합치지 않는다」는 성질은 **한 글자도 잃지 않았다** — owner 가 하나가 됐을 뿐이다.
   */

  /** 🔴 **가격을 못 가져온 동일상품을 숨기지 않는다** — 그 사실도 결론의 일부다. */
  const unpriced = kr.unpricedCount + os.unpricedCount;
  if (unpriced > 0) {
    lines.push("동일상품은 확인됐지만 일부 판매처의 가격은 직접 확인이 필요합니다.");
  }

  /**
   * 🔴🔴 국내 0 의 말. **「국내 동일상품이 없습니다」가 아니다**(CPO 금지).
   * 🔴 그리고 **해외에 실제 가격이 있을 때만** 이 문장을 쓴다 — 조건이 그 자리다.
   */
  if (kr.sameCount === 0 && os.pricedCount > 0) {
    /**
     * ══════════════════════════════════════════════════════════════════════
     * 🔴🔴🔴 CORE-2V — **위에 `KRW 88,000` 이 있는데 여기서 「국내 가격 없음」을 말했다**
     * ══════════════════════════════════════════════════════════════════════
     *
     * 🔴 CEO 캡처 실측 — 🇰🇷 블록은 「국내 참고가격 **KRW 88,000** · 확인 1곳」을 말하고
     *    바로 아래 「💡 판매 판단」이 **「현재 확인된 국내 동일상품 가격은 없습니다」** 를
     *    말했다. 🔴 **기술적으로는 참** 이다(「동일상품」 가격은 실제로 없다) —
     *    그러나 셀러는 **「국내 가격이 없다」** 로 읽는다. 그것이 CPO 문제 ①·④ 다.
     * 🟢 그래서 **참고가격이 있으면 그 사실을 말한다** — `refs` 는 CORE-2S 가 이미
     *    이 함수에 넣어 둔 인자다(새 배선 0 · 집계 0 · 금액 출력 0).
     * 🔴 금액을 **적지 않는다** — 금액 owner 는 🇰🇷/🌎 블록 하나다(숫자 중복 금지).
     */
    if (hasReferencePrice(refs?.domestic)) {
      /**
       * 🔴🔴🔴 CORE-2AO-R1 — **CORE-2W §4-C 가 연 「결론에도 금액」을 여기서 닫는다.**
       *
       * 🔴 CORE-2W 의 요구(「88,000 이 사라지거나 『가격 없음』으로 뒤집히면 FAIL」)는
       *    **여전히 지켜진다** — 금액은 **바로 위 🇰🇷 블록** 에 그대로 있고, 이 줄은
       *    「확인됐다」를 말한다. 🔴 **「가격이 없습니다」로 뒤집지 않았다**(§6 금지 그대로).
       * 🟢 사라진 것은 **중복된 숫자 하나** 다(CPO 2026-10-26 · CEO 캡처 FAIL).
       */
      lines.push(
        `${MARKET_PLAIN_NAME.KR} 참고가격이 확인됐습니다.`,
        "다만 현재 동일상품으로 확정된 국내 판매처는 없어, 동일상품 가격으로 확정하지 않습니다.",
      );
    } else {
      lines.push(
        "현재 확인된 국내 동일상품 가격은 없습니다.",
        "해외에서 확인된 동일상품 가격을 기준으로 참고할 수 있습니다.",
      );
    }
  }
  return { kind: "PRICED", lines };
}
/** 🔴 **1건을 시장 평균처럼 읽히게 두지 않는다**(CPO 명시 금지). */
export const PRICE_GUIDE_SINGLE_NOTE = "확인 가능한 가격 1건 기준입니다 — 시장 평균가가 아닙니다.";
export const PRICE_GUIDE_RANGE_NOTE = "현재 확인된 판매가 범위입니다 — 전체 시장 가격대가 아닙니다.";
/** 🔴 가격이 없는 SAME 후보를 **버리지 않는다** — 링크를 준다. */
export const PRICE_LINK_TEXT = "🔗 가격 확인";
/** 🔴 「가격을 못 가져왔다」와 「동일상품이 없다」는 다른 문장이다. */
export const PRICE_GUIDE_EMPTY = "확인된 가격이 아직 없습니다 — 아래 판매처에서 직접 확인할 수 있습니다.";

/**
 * 🔴🔴 CPO WU-136 §3 — **「시장 전체 판매처」로 읽히게 두지 않는다.**
 *
 * 우리가 셀 수 있는 것은 「**발견된 SAME 후보 중 판매여부를 확인할 수 있었고 실제
 * 판매중으로 확인된 곳**」 이다. 🔴 판매여부 신호가 현재 **Shopify 경로에서만** 확정되므로
 * (실측 2/9) 이 숫자는 **시장을 대표하지 않는다.** 🟢 그래서 국내/해외 분해 줄에도
 * **「판매중 확인 —」을 붙인다** — 수식어 없는 「🇰🇷 0곳 · 🌎 3곳」은 시장 전체로 읽힌다.
 */
export const ON_SALE_SPLIT_PREFIX = "판매중 확인";

/** 🔴 「판매중 N곳」은 **ON_SALE 만** 센 숫자다 — 그 사실을 화면이 같이 말한다. */
export function onSaleCountNote(j: MarketJudgement): string {
  const parts: string[] = [`판매중 확인 ${j.onSaleCount}곳`];
  if (j.unknownCount > 0) parts.push(`판매여부 확인불가 ${j.unknownCount}곳`);
  if (j.soldOutCount > 0) parts.push(`품절 ${j.soldOutCount}곳`);
  return parts.join(" · ");
}

/** 🔴 시장가격 한 줄. **통화별로만** 적고 환산하지 않는다. */
export function priceRangeText(r: MarketPriceRange): string {
  const range = r.lowest === r.highest ? `${r.lowest}` : `${r.lowest} ~ ${r.highest}`;
  return `${r.currency} ${range}`;
}

/**
 * 🔴🔴 그 가격이 **어떤 집합의 가격인지** 를 같이 적는다.
 *    실측(2026-10-20): 호스트 7/9 가 재고 칸을 공개하지 않아 **미확인** 이다 —
 *    그 숫자를 「N곳에서 판매중」으로 읽히게 두면 모르는 것을 판매중으로 만든다.
 */
export function priceRangeScope(r: MarketPriceRange): string {
  return r.onSale === r.n ? `${r.n}곳 · 전부 판매중 확인` : `${r.n}곳 · 그중 판매중 확인 ${r.onSale}곳`;
}

/**
 * 🔴 유사·보류 후보 구역은 **접는다**(삭제가 아니다 · CPO §D).
 *
 * 🔴 접힘의 «말» 은 **각 구역의 기존 머리 문구를 그대로 쓴다**(「🇰🇷 국내 후보 검토」 ·
 *    「🌎 해외 자동검색 후보」 · 「🔁 이전 확인 후보 재검증」 · 「🔗 직접 확인한 판매처」).
 *    넷을 「추가 검토 후보」 하나로 바꾸면 **출처가 사라진다** — 그 출처는 WU-130 이
 *    「생산자가 늘 때 조용히 엉뚱한 배열에 담긴다」를 막기 위해 세운 축이고
 *    계약으로 잠겨 있다. 🟢 CPO 가 요구한 성질(「셀러 시야에서 치운다」)은 **접힘**
 *    자체가 만족한다 ⟹ 라벨 상수를 **따로 두지 않았다**(쓰지 않는 상수를 남기지 않는다).
 */
/** 🔴 기술 데이터는 **접는다**(삭제가 아니다 · CPO §E). */
export const MI_DETAIL_FOLD_LABEL = "MI 상세 분석";
/**
 * 🔴🔴 CORE-2V §8 — **결론과 «근거 수치» 를 가르는 접힘의 이름.**
 *    🔴 「MI 상세 분석」과 **다른 이름** 이다 — 그쪽은 **내부 판정 축** 이고 이쪽은
 *       셀러가 볼 수 있는 **판매처·가격 근거** 다(둘을 한 이름으로 묶으면 셀러가
 *       「내부 분석」으로 읽고 아예 열지 않는다).
 */
export const MARKET_EVIDENCE_FOLD_LABEL = "판매처·가격 근거";

/* ──────────────── 🔴🔴 WU-133 — 「왜 비었나」를 화면이 말한다 ────────────────
 *
 * WU-133 전수 추적이 찾은 것: 사람이 SAME 이라 확인한 13건 중 **판정까지 간 7건이
 * 전부 보류(PRESUMED_SAME 5)/충돌(CONFLICT 2)** 이고, 그래서 가격비교가 **0건** 이다.
 *
 * 🔴 그런데 WU-132 의 화면은 「동일상품으로 판정되고 가격까지 확인된 후보가 아직
 *    없습니다」만 말했다. **그 아래에 가격까지 확보된 후보 7건이 서 있는데** 말이다 —
 *    셀러에게는 「아무것도 못 찾았다」로 읽히고, 그것은 **거짓** 이다.
 * 🟢 그래서 **이미 계산된 보류 사유를 세어** 한 줄로 적는다. 🔴 집계 0 · 판정 0 ·
 *    완화 0 — 읽어서 말하는 것이 전부다.
 */

export interface PendingSummary {
  /** 가격까지 확보됐는데 **SAME 이 아니라서** 비교에 못 들어간 후보 수. */
  count: number;
  /** 사유별 건수 — 많은 것부터. 🔴 「없음」을 지어내지 않는다(빈 배열이면 사유 미기록). */
  reasons: { text: string; n: number }[];
}

/**
 * 🔴 **가격은 있는데 SAME 이 아닌 후보** 를 사유별로 센다.
 *
 * 🔴 함수 이름이 `summarize…` 가 **아닌 이유** — 이 저장소에서 `summarize` 는
 *    **금액 집계** 의 어휘이고(`summarizeCandidateOverseasPrices` ·
 *    `summarizeDomesticMarketSplit` · `summarizeFrom`), 가격 영역에 그 어휘가
 *    들어오지 못하게 하는 계약(`wu-130 F-4`)이 있다. 🟢 이 함수는 **건수를 센다** —
 *    돈을 더하지 않는다. 그래서 이름도 그렇게 둔다(가드를 느슨하게 하지 않는다).
 *
 * 🔴 `soldOut === true` 는 **세지 않는다** — 그건 「팔지 않는다」이고 「판정이 보류됐다」와
 *    다른 사실이다(둘을 한 숫자로 뭉치면 셀러가 할 행동이 달라진다).
 * 🔴 시장이 확정되지 않은 후보도 **센다**(전역 호출일 때) — 그 후보도 「아래에 서 있는데
 *    비교에 없는」 것이다.
 *
 * ── 🔴🔴 WU-140 — **`market` 인자가 생겼다. 이것은 「UI 수정」이 아니다** ───────────
 * ```
 * CPO: 「`countPendingCandidates` 에 market 인자를 추가하는 것은 단순 UI 수정이 아니라
 *       **상태 의미를 정확히 만드는 핵심 수정**」.
 * 🔴 전역으로만 셀 수 있던 동안 화면은 「🇰🇷 국내가 비었다」의 **이유를 말할 수 없었다** —
 *    ⒜ 그 시장에서 후보를 못 찾은 것과 ⒝ 후보는 있는데 판정이 보류된 것이 **같은 빈 칸**
 *    으로 보였다. 셀러가 할 행동이 전혀 다른데 화면이 같은 말을 한 것이다.
 * 🟢 바뀐 것은 **필터 한 줄** 이다 — 집계 0 · 판정 0 · threshold 0 · 완화 0.
 * 🔴 `market` 을 **주지 않으면 동작이 전과 똑같다**(전역 집계) — 기존 호출부 불변.
 * 🔴 `market` 을 주면 `UNKNOWN` 시장 후보는 **어느 쪽에도 들어가지 않는다**(WU-020 §4 ·
 *    「시장을 추측하지 않는다」). 그래서 전역 합계가 두 시장의 합보다 클 수 있고,
 *    그것이 **정확한 상태** 다.
 * ```
 */
export function countPendingCandidates(
  rows: readonly GeminiTransientRow[] | null | undefined,
  market?: "KR" | "OVERSEAS",
): PendingSummary {
  if (!rows || rows.length === 0) return { count: 0, reasons: [] };
  const seen = new Set<string>();
  const freq = new Map<string, number>();
  let count = 0;
  for (const row of rows) {
    if (market != null && row.market !== market) continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
    if (transientDisplayTier(row) === "SAME") continue;
    if (!isNotSoldOut(row)) continue;
    if (!isPriceConfirmed(row)) continue;
    count += 1;
    const tokens = [...(row.crossSellerBlockers ?? []), ...(row.crossSellerConflicts ?? [])];
    for (const t of new Set(tokens.map(blockerText))) freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  return {
    count,
    reasons: [...freq.entries()]
      .map(([text, n]) => ({ text, n }))
      .sort((a, b) => b.n - a.n || a.text.localeCompare(b.text)),
  };
}

/**
 * 🔴🔴 WU-140 — **그 시장에서 후보를 «몇 곳» 봤는가.** 판정·가격과 **무관** 하다.
 *
 * 🔴 이 숫자가 없으면 「후보를 못 찾았다」와 「후보는 봤는데 판정이 안 됐다」를 가를 수
 *    없다. 🔴 그리고 `countPendingCandidates` 로는 **가를 수 없다** — 그 함수는
 *    「가격까지 확인된」 후보만 세므로, 가격이 없는 보류 후보가 5곳 있어도 **0** 이다.
 *    그 0 을 「후보 없음」으로 적으면 **거짓** 이다(그 거짓이 이 함수가 생긴 이유다).
 * 🔴 URL 중복은 접는다 — 네 생산자가 같은 판매처를 낼 수 있다(선별기와 같은 규칙).
 */
export function countMarketCandidates(
  rows: readonly GeminiTransientRow[] | null | undefined,
  market: "KR" | "OVERSEAS",
): number {
  if (!rows || rows.length === 0) return 0;
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.market !== market) continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
  }
  return seen.size;
}

/**
 * 🔴 「이 시장에 동일상품이 없다」로 적지 않는다 — **부재와 미발견은 다르다**(WU-091 어휘 계약).
 *
 * 🔵 MI-INVESTIGATION-STATE-UX-2 ① — 🔴 **이 상수는 «건드리지 않았다».**
 *    1차에서 요약과 모순되는 문장은 `CANDIDATE_LIST_EMPTY_NOTE`(1차) 이고 **이것은
 *    `＋ 상세정보 보기` 접힘 안** 이다(기준선 덤프로 확인). 한 번 바꿔 봤더니
 *    `wu-140 B-1` · `wu-145 D-3` 둘이 리터럴 「찾지 못했습니다」로 FAIL 했고,
 *    🔴 **그 변경은 ① 이 요구한 자리가 아니었다**(내 범위 초과) ⟹ 되돌렸다.
 */
export const MARKET_EMPTY_NO_CANDIDATE = "아직 이 시장에서 비교할 후보를 찾지 못했습니다.";
/**
 * 🔴🔴🔴 CORE-2S §5-⑥ — **셀러에게 «조사 업무» 를 돌려주지 않는다.**
 *
 * 🔴 전 문구는 「**아래 후보 검토 구역에서 사진으로 확인해 주세요**」였다 — 그것은
 *    셀러에게 **동일상품 판정을 시키는 말** 이고, 이 제품의 North Star 와 정면으로
 *    충돌한다(START-HERE §4 NORTH STAR: 「셀러가 직접 SAME/SIMILAR 를 판단하지 않는다 — MI 가 한다」).
 *    🔴 WU-154 가 같은 이유로 「URL 을 찾아 넣는」 입력칸을 폐기했는데, **같은 요구가
 *    문장으로 남아 있었다**(그 계약은 `MarketPriceComparison.tsx` 소스만 보므로
 *    이 상수 파일의 문장을 잡지 못했다).
 * 🟢 그래서 「**어디서 볼 수 있는지**」만 말한다 — WU-133 이 고친 거짓말(「아무것도
 *    못 찾았다」로 읽히는 화면)은 그대로 막히고, 일을 떠넘기는 말만 사라진다.
 * 🔴 상수 owner 는 하나다 — 계약(`wu-140`)이 이 상수를 import 해서 보므로 문구를
 *    두 벌로 적으면 그 계약이 조용히 통과한다.
 */
export const MARKET_EMPTY_REVIEW_HINT = "확인한 후보와 보류 사유는 아래 「MI 상세 분석」에 있습니다.";
/**
 * 🔴🔴🔴 CORE-2S §5-② — **「동일상품 확인」은 «가격» 과 다른 축이다.**
 *
 * 🔴 CEO 화면의 핵심 혼동이 이것이다 — 「국내 참고가격 **1곳**」과 「동일상품 확정
 *    **0곳**」이 **모순이 아닌데** 한 블록에 수식어 없이 나란히 서면 셀러가
 *    「0 이니까 가격도 없는 것」으로 읽는다.
 * 🟢 그래서 블록 안에서 **축의 이름을 붙여** 가른다 — 위는 돈(💰/🇰🇷/🧾), 아래는 판정(🔎).
 * 🔴 판정을 **새로 만들지 않는다** — 라벨 한 줄이고 숫자는 기존 `marketEmptyNote` 가 낸다.
 */
export const SAME_CHECK_HEADING = "🔎 동일상품 확인";

/**
 * 🔴🔴🔴 WU-140 ③ — **그 시장이 빈 «이유» 를 말한다**(CPO: 네 상태를 구분해야 한다).
 *
 * ```
 * ⒜ 검색 자체가 안 됨          후보 0          → MARKET_EMPTY_NO_CANDIDATE
 * ⒝ SAME 판정 대기·보류         후보 N · SAME 0 → 「N곳을 찾았지만 …」 (+ 사유)
 * ⒞ SAME 이지만 가격 확인 필요   → 가격 가이드가 말한다(`priceGuideCountNote` + 🔗)
 * ⒟ 가격 확인 완료             → 가격 가이드가 말한다(`priceGuideHeadline`)
 * ```
 * 🔴 ⒞⒟ 는 이 함수가 말하지 않는다 — 그 둘은 **가격 가이드 블록의 소관** 이고,
 *    여기서 또 적으면 같은 사실이 두 곳에서 갈린다.
 * 🔴 사유를 **지어내지 않는다** — `reasons` 가 비면 사유 절을 **아예 쓰지 않는다**.
 *
 * ── 🔴🔴🔴 WU-145 ①② — **숫자는 남기고 «사유 어휘» 를 2차로 내린다** ──────────────
 * ```
 * 🔴 CPO STEP 3: 「MI blocker 는 **기본 노출 없음** · 후보 조사는 **2차 근거로 격리**」.
 *    전까지 이 문장이 1차 화면에 **「주요 사유 — 브랜드 미확인 5 · 품번 충돌 2」** 를 찍었다.
 * 🔴🔴 그런데 **지우면 WU-133 이 고친 거짓말이 되돌아온다** — 「아무것도 못 찾았다」로
 *    읽히는 그 화면이다. ⟹ 🟢 **삭제가 아니라 «이동» 이다**(CPO 명시):
 *      1차  보류 **건수** 까지                      ← 지금 이 함수
 *      2차  사유 분포(`pendingReasonNote`)          ← `▸ MI 상세 분석` 안
 * 🔴 그리고 **머리에 「동일상품 확인 0곳」을 붙인다**(CPO ② 1차 레이아웃). 전까지 이
 *    블록은 `sameCount === 0` 일 때 **건수 줄 자체가 없어서**(가격 가이드가 안 선다)
 *    셀러가 「0 곳」이라는 **숫자를 못 봤다** — 빈 칸과 0 은 다른 사실이다.
 * ```
 * 🔴 **금지 문구 셋은 여기서도 쓰지 않는다** — 「국내에서는 판매되지 않습니다」·
 *    「국내 시장 가격이 없습니다」·「국내는 USD 58 정도입니다」(CPO ② · 계약이 잠근다).
 */
export function marketEmptyNote(
  candidateCount: number,
  pending: PendingSummary,
  /**
   * 🔴🔴🔴 CORE-2U-A §3·§6·§7 — **참고가격이 «이미 섰으면» 후보 수를 또 말하지 않는다.**
   *
   * 🔴 CPO: 「셀러에게는 숫자가 여러 개 나오면 안 된다 … `국내 가격 1곳` · `동일상품
   *    가격 0곳` · `유사상품 참고가격 1곳` 이렇게 나오면 **실패** 다」(§7) ·
   *    「**후보 개수와 가격 evidence 개수를 동일한 의미처럼 표시**」 금지(§6).
   * 🔴🔴 그런데 **후보 수를 늘 지우면 WU-133 이 고친 거짓말이 되돌아온다** —
   *    「아무것도 못 찾았다」로 읽히는 그 화면이다. 🟢 그 거짓말은 **참고가격이 없을 때만**
   *    위험하다(가격이 서 있으면 화면이 이미 「KRW 88,000 · 확인 N곳」을 말한다).
   * ⟹ 🟢 그래서 **조건부** 로 가른다 — 넘기지 않으면 **동작이 전과 똑같다**(기존 호출부 불변).
   */
  hasReferencePriceShown?: boolean,
  /**
   * ════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 STAGE 7-3 — **「가격으로 비교할 수 있는 판매처가 0」은 «새 상태» 다**(CPO 확정)
   * ════════════════════════════════════════════════════════════════════════
   *
   * 🔴 **실측이 이 칸을 만들었다**(B226AC043 · 스냅샷 `0ddfc719`):
   * ```
   * 후보 5건이 **전부 판정됐고**(PRESUMED_SAME) **가격도 있었다**. 그런데
   * STAGE 7-1(가격 미확인) · 7-2(상품 차이)로 **전건이 금액 자격을 잃어** 금액 블록이
   * 서지 않는다(`lines.length === 0 → null` · 기존 계약 · 🟢 CPO 가 **유지** 로 확정).
   * 🔴 그때 아래 ⒝ 문장은 「후보 5곳을 찾았지만 아직 **동일상품으로 판정된 곳이 없습니다**」
   *    인데 그것은 **거짓이다** — 판정은 됐고 **가격 자격** 에서 빠진 것이다.
   * ```
   * 🟢 그래서 CPO 가 문구를 **확정했다**(`MARKET_EMPTY_NO_COMPARABLE_PRICE`) —
   *    ⒜ 후보는 계속 노출 ⒝ 확인되지 않은 가격을 동일상품 가격으로 표시하지 않음
   *    ⒞ **다른 상품이라고 단정하지 않음** ⒟ 셀러가 직접 확인할 수 있도록 유지.
   * 🔴 넘기지 않으면(`undefined`) **동작이 한 글자도 바뀌지 않는다**(기존 호출부 불변).
   */
  priceDisqualifiedCount?: number,
): string {
  /** 🔴 **0 을 숫자로 말한다** — 「동일상품 확인 N곳」 축을 두 블록이 **같은 말** 로 쓴다. */
  const head = sameConfirmedCountText(0);
  if (candidateCount === 0) return `${head} — ${MARKET_EMPTY_NO_CANDIDATE}`;
  /**
   * 🟢 CORE-2U-A — 가격이 **이미** 1차에 섰으면 **상태 한 줄로 끝낸다**(숫자 하나 원칙).
   *    🔴 사유·후보 수·보류 수는 **지우지 않는다** — `▸ MI 상세 분석` 이 그대로 들고 있다.
   */
  if (hasReferencePriceShown) return `${head} — ${SAME_NOT_CONFIRMED_SHORT}`;
  /**
   * 🔵 STAGE 7-3 — **가격 자격을 «잃은» 후보가 있으면 그 사실을 말한다.**
   *    🔴 「판정된 곳이 없다」고 적지 않는다 — 판정은 됐다(그것이 거짓이 되는 자리다).
   *    🔴 「다른 상품이다」로도 적지 않는다 — 셀러가 확인할 것을 가리킨다.
   */
  if ((priceDisqualifiedCount ?? 0) > 0) return `${head} — ${MARKET_EMPTY_NO_COMPARABLE_PRICE}`;
  /**
   * 🔴 **건수는 1차에 남긴다**(그것이 ⒜ 와 ⒝ 를 가르는 사실이다) · **사유 어휘는 2차로**.
   * 🔴 사유를 지어내지 않듯 **보류 0 이면 그 절도 쓰지 않는다**.
   */
  const held = pending.count > 0 ? ` 그중 판정 보류·충돌 ${pending.count}곳입니다.` : "";
  return (
    `${head} — 후보 ${candidateCount}곳을 찾았지만 아직 동일상품으로 판정된 곳이 없습니다.${held} ` +
    MARKET_EMPTY_REVIEW_HINT
  );
}

/** 🟢 CORE-2U-A — 참고가격이 이미 선 블록에서 쓰는 **짧은 상태 문장**(후보 수 노출 0). */
export const SAME_NOT_CONFIRMED_SHORT = "아직 동일상품으로 확정된 판매처가 없습니다.";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 STAGE 7-3 — **CPO 가 «글자까지» 확정한 문구**(2026-11-04)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **이 문장을 바꾸지 않는다.** CPO 가 B226AC043 상태(가격 비교 가능 금액 0 ·
 *    후보는 실재)의 문구로 직접 확정했다. 계약이 **글자 그대로** 단언한다.
 * 🔴 그 네 조건이 이 문장 안에 들어 있다 —
 *    「아직 없습니다」(단정 아님) · 「후보 상품의 가격과 상품 정보를 확인해 주세요」
 *    (셀러가 직접 확인) · 후보 숨김 **0** · 「다른 상품」 단정 **0**.
 */
export const MARKET_EMPTY_NO_COMPARABLE_PRICE =
  "동일상품 가격으로 비교할 수 있는 판매처가 아직 없습니다. 후보 상품의 가격과 상품 정보를 확인해 주세요.";

/**
 * 🔴🔴🔴 WU-140 — **시장이 «확정되지 않은» 후보를 조용히 없애지 않는다.**
 *
 * ── 🔴 이것은 가정이 아니라 **실측** 이다 (WU-138 하니스 · 2026-10-21) ─────────
 * ```
 * B226AC010 의 `www.beaumonde.co.kr` 은 **사람이 SAME 이라 한 `.kr` 후보** 인데
 * **가격이 없어서** 시장 축이 `UNKNOWN` 으로 남는다(WU-077 의 ⒞ 「가격 자체가 없다」).
 * ⟹ 🔴 그 후보는 `buildPriceGuide` 의 두 시장 어디에도 **들어가지 않는다**
 *    (WU-020 §4 · 「시장을 추측하지 않는다」 — 그 계약은 **옳고 유지한다**).
 * 🔴 그런데 그러면 🇰🇷 블록이 「후보를 찾지 못했습니다」라고 말한다 — **한국 도메인
 *    후보가 실재하는데** 말이다. 그것은 화면이 거짓말하는 것이다.
 * ```
 * 🟢 그래서 **한 문장** 을 더한다. 🔴 시장을 **지어내지 않고**(UNKNOWN 을 KR 로 올리지
 *    않는다) 「세지 않았다」는 사실과 **어디서 볼 수 있는지** 를 말한다.
 * 🔴 새 영역 **0** · 집계 **0** · 판정 **0** — 이미 있는 행을 **세어 적는** 것이 전부다.
 */
export function countUnresolvedMarketCandidates(
  rows: readonly GeminiTransientRow[] | null | undefined,
): number {
  if (!rows || rows.length === 0) return 0;
  const seen = new Set<string>();
  for (const row of rows) {
    /** 🔴 `KR`/`OVERSEAS` 가 **아닌 모든 것** 이다 — `UNKNOWN` · null · undefined 포함. */
    if (row.market === "KR" || row.market === "OVERSEAS") continue;
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
  }
  return seen.size;
}

/** 🔴 「없다」와 「모른다」를 같은 말로 적지 않는다. */
export function marketUnresolvedNote(n: number): string | null {
  if (n <= 0) return null;
  return (
    `국내·해외 중 어디인지 확인하지 못한 후보 ${n}곳은 위 두 블록에 세지 않았습니다 — ` +
    `아래 상세 근거와 후보 검토 구역에서 볼 수 있습니다.`
  );
}

/**
 * 🟢 ③ 구간의 머리. 🔴 결론(verdict)은 시장 블록의 **요약** 이므로 그 뒤에 온다(CPO 확정 순서).
 *
 * 🔴 **WU-146 에서 문구가 바뀌었다** — 「판매·가격 판단 결과」는 **표의 제목처럼** 읽혔다.
 *    CPO 가 고정한 말은 **「💡 판매 판단」** 이고, 그 아래가 «결론» 이다(데이터 표시가 아니다).
 * 🟢 상수라 소비처(화면 1 · 계약 1)가 자동으로 따라온다.
 */
export const MARKET_RESULT_HEADING = "💡 판매 판단";

/* ═══════════════ 🔴🔴 WU-136 — **판매여부가 1순위다** (CPO 재정의) ═══════════════
 *
 * 🔴 CPO: 「셀러가 원상품 URL 을 넣는 이유는 **이 상품을 팔아도 되는가** 다.
 *    `SAME` 은 목적이 아니라 그 판단을 하기 위한 **중간 판정** 이다.」
 *    ⟹ 화면 순서가 **① 판매중인가 → ② 몇 곳 → ③ 얼마 → ④ 팔 가치** 로 고정됐다.
 *
 * ── 🔴🔴 실측이 설계를 한 번 뒤집었다 (2026-10-20 · Shopify 공개 JSON · 호스트 9) ──
 * ```
 * inventory_management  9/9 가 "shopify"
 * inventory_quantity    **2곳만** 돌려준다(thefrontshop · junioredition)
 * ⟹ 운영 `isVariantAvailable` 의 `inventory_quantity ?? 0` 을 후보에 그대로 쓰면
 *    **7곳이 「품절」로 떨어진다** — 「모른다」를 「0」으로 취급하는 그 행위다.
 * 🟢 그래서 생산자는 `shopifyVariantAvailability`(boolean | null)를 쓰고,
 *    여기서는 그 **세 상태를 그대로** 받는다. 🔴 모르는 것을 판매중으로 만들지 않는다.
 * ```
 */

/** 🔴 **세 상태** 다. `UNKNOWN` 을 `ON_SALE` 로도 `SOLD_OUT` 으로도 접지 않는다. */
export type SaleState = "ON_SALE" | "SOLD_OUT" | "UNKNOWN";

/**
 * 🟢 운영이 낸 `soldOut`(boolean | null)을 **읽어서** 세 상태로 옮긴다.
 * 🔴 `null` 은 **판매여부를 확인하지 못한 것** 이고, 그 자리는 `UNKNOWN` 이다 —
 *    「품절」이 아니다(사이트가 재고 칸을 공개하지 않는 경우가 실측 7/9 다).
 */
export function saleState(row: GeminiTransientRow): SaleState {
  if (row.soldOut === true) return "SOLD_OUT";
  if (row.soldOut === false) return "ON_SALE";
  return "UNKNOWN";
}

/** 🟢 셀러가 읽는 **판매처 한 줄**. 🔴 값은 전부 운영 산출이다(지어낸 칸 0). */
export interface MarketSeller {
  row: GeminiTransientRow;
  /** 🔴 운영 `classifyCandidateMarket` 산출을 그대로. `UNKNOWN` 을 국내로 세지 않는다. */
  market: "KR" | "OVERSEAS" | "UNKNOWN";
  sale: SaleState;
  /** 🔴 `VERIFIED_CURRENT` 만. 그 외는 `null` 이고 화면이 「가격 확인 필요」로 적는다. */
  price: { amount: number; currency: string } | null;
  /**
   * 🔵 MI-CONSISTENCY-01 ① — **확인된 가격이 있지만 MI 가격 집계에서 빠진** 국내 판매처.
   * 🔴 이때 `price` 는 `null` 이다(가격 축에 들어가지 않는다) — 그러나 금액은 버리지 않고
   *    여기 둔다. 화면이 「집계 제외 · 사유」로 **숨기지 않고** 보여준다.
   */
  priceExcluded?: { amount: number; currency: string; reason: string } | null;
}

/**
 * 🔵🔵 MI-CONSISTENCY-01 ① — **서버 MI 의 국내 가격 집계 자격을 후보 행에 붙인다.**
 *
 * 🔴 화면 가격 블록과 MI 국내 최저가가 **같은 집합** 을 쓰게 하는 유일한 통로다.
 *    판정(tier·verdict)은 건드리지 않는다 — `domesticPriceExclusion` 칸 하나만 더한다.
 * 🔴 `eligibility` 가 없으면(구 응답) **입력 그대로** 돌려준다(기존 동작 불변).
 * 🔴 국내(`market === "KR"`) 행 가운데 MI 가 집계에 넣었다고 기록한 URL 만 자격이 있다.
 *    MI 가 제외 사유를 적은 URL 은 그 사유를, 아예 평가하지 않은 URL 은 `NOT_EVALUATED` 를 받는다
 *    (MI 가 넣지 않은 가격을 화면이 국내 시장가로 세지 않는다).
 */
export interface DomesticPriceEligibility {
  eligibleUrls: readonly string[];
  excluded: readonly { url: string; domain: string; reason: string }[];
}
export function applyDomesticPriceEligibility<T extends GeminiTransientRow>(
  rows: readonly T[] | null | undefined,
  eligibility: DomesticPriceEligibility | null | undefined,
): T[] | null {
  if (rows == null) return null;
  if (!eligibility) return [...rows];
  const eligible = new Set(eligibility.eligibleUrls.map((u) => u.trim()));
  const reasonByUrl = new Map(eligibility.excluded.map((x) => [x.url.trim(), x.reason] as const));
  return rows.map((r) => {
    if (r.market !== "KR") return r;
    const key = r.discoveredUrl?.trim() ?? "";
    if (eligible.has(key)) return { ...r, domesticPriceExclusion: null };
    return { ...r, domesticPriceExclusion: reasonByUrl.get(key) ?? "NOT_EVALUATED" };
  });
}

/** 🔵 MI-CONSISTENCY-01 ① — 제외 사유를 셀러 문장으로. 🔴 내부 코드를 그대로 노출하지 않는다. */
export function domesticPriceExclusionText(reason: string): string {
  switch (reason) {
    case "NOT_REGISTERED":
      return "국내 판매처 등록부에 없는 판매처라 국내 최저가 계산에서 제외했습니다";
    case "GLOBAL":
      return "해외 판매처로 등록된 곳이라 국내 최저가 계산에서 제외했습니다";
    case "DISABLED":
      return "비활성화된 판매처라 국내 최저가 계산에서 제외했습니다";
    case "REGISTRY_UNAVAILABLE":
      return "판매처 등록부를 확인하지 못해 국내 최저가 계산에서 제외했습니다";
    case "NOT_EVALUATED":
      return "국내 최저가 계산에 포함되지 않은 후보입니다";
    case "STALE_OVER_30_DAYS":
      return "관측 후 30일이 지나 현재 국내 최저가 계산에서 제외했습니다(과거 참고가격)";
    default: {
      /**
       * 🔵 MI-EXCLUSION-REASON-UI-PARITY-01 — 서버는 근거 부족 제외를 `BASIS_<근거>` 로 보낸다
       *    (market-intelligence `domesticPriceEligibility.excluded`). 그 근거별로 서버 사유
       *    (`DOMESTIC_AGGREGATION_EXCLUSION_REASON`)와 같은 뜻을 적는다 — 판매자 확인으로 열리는 근거는
       *    「확인하면 반영될 수 있다」를 함께 알린다. 🔴 모르는 근거는 기존 문구 그대로(지어내지 않는다).
       */
      const basis = reason.startsWith("BASIS_") ? reason.slice("BASIS_".length) : null;
      if (basis && Object.prototype.hasOwnProperty.call(BASIS_EXCLUSION_TEXT, basis)) {
        return BASIS_EXCLUSION_TEXT[basis as ExcludedAggregationBasis];
      }
      return "식별 근거가 부족해 국내 최저가 계산에서 제외했습니다";
    }
  }
}

/** 집계에서 빠지는 근거 — `CODE_CONFIRMED`·`SELLER_CONFIRMED` 는 자격이라 제외 사유가 없다. */
type ExcludedAggregationBasis = Exclude<DomesticAggregationBasis, "CODE_CONFIRMED" | "SELLER_CONFIRMED">;

/** 판매자가 동일상품으로 확정하면 열리는 근거에 붙는 안내(판매처·30일 조건은 그대로 적용된다). */
export const SELLER_CONFIRM_OPENS_TEXT = "판매자가 동일상품으로 확정하면 국내 가격 계산에 반영될 수 있습니다";

/**
 * 🔵 MI-EXCLUSION-REASON-UI-PARITY-01 — 근거별 제외 문구. 서버 사유와 뜻이 같다(계약 테스트가 대조한다).
 * 🔴 판정·자격은 바꾸지 않는다 — 문장만 서버의 실제 사유를 따른다.
 */
const BASIS_EXCLUSION_TEXT: Readonly<Record<ExcludedAggregationBasis, string>> = {
  NAME_ONLY: `상품명만 일치해 품번 확인 또는 판매자 확정 전에는 국내 최저가 계산에서 제외했습니다 — ${SELLER_CONFIRM_OPENS_TEXT}`,
  AXIS_SCORE: `여러 특징이 일치하지만 품번·정확한 상품명이 확인되지 않아 판매자 확인 전에는 국내 최저가 계산에서 제외했습니다 — ${SELLER_CONFIRM_OPENS_TEXT}`,
  NOT_SAME: "동일상품 근거가 확인되지 않아 국내 최저가 계산에서 제외했습니다",
  SELLER_DIFFERENT: "판매자가 다른 상품으로 확정해 국내 최저가 계산에서 제외했습니다",
};

/** 통화별 시장가격. 🔴 **환산하지 않는다** — 합계 칸이 없다(`overseas-reference` 계약과 같은 축). */
/**
 * 🔵🔵 MI-CODE-03 C — 서버 `domesticPriceEvidence` 그대로(가공 0).
 *    `included` = 현재 국내 가격 집계에 들어간 판매처(요약의 판매처 수와 같은 집합) ·
 *    `linkReference` = 현재 집계에서 빠진 저장 링크 가격(과거 참고가격 · 지우지 않는다).
 */
export interface DomesticPriceEvidenceItemView {
  sellerLabel: string;
  url: string | null;
  priceKrw: number;
  checkedAt: string | null;
  ageDays: number | null;
  origin: "SAVED_LINK" | "CANDIDATE" | "NAVER";
}
/** 서버 `DomesticLinkReferenceReason` 그대로. */
export type DomesticLinkReferenceReasonView = "STALE" | "NOT_SAME_VERDICT" | "SELLER_INELIGIBLE" | "BASIS_INSUFFICIENT";
export type DomesticLinkReferenceView = DomesticPriceEvidenceItemView & {
  reasons: readonly DomesticLinkReferenceReasonView[];
  sourceEligibility?: string | null;
};
export interface LastSearchView {
  at: string | null;
  failed: boolean;
  /** 🔵 SEARCH-INCOMPLETE-01 — 시간 초과로 일부만 실행됐다(과거 서버 응답엔 칸 없음 = false). */
  incomplete?: boolean;
  httpStatus: number | null;
  candidates: { KR: number; OVERSEAS: number };
  /** 🔵 ACCESS-STATE — 접근 제한으로 검색하지 못한 국내 판매처 수(없으면 0 · 과거 기록은 칸 없음). */
  domesticAccessBlocked?: number;
}
export interface DomesticPriceEvidenceView {
  included: readonly DomesticPriceEvidenceItemView[];
  linkReference: readonly DomesticLinkReferenceView[];
  /** 서버가 실어 보낸 마지막 후보 검색 요약. undefined = 서버가 보내지 않았다(문장 없음) · null = 기록 없음. */
  lastSearch?: LastSearchView | null;
}

/** KST 날짜(YYYY-MM-DD). 읽을 수 없으면 null. */
function kstDate(iso: string | null): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * 🔵 DOMESTIC-EVIDENCE-CONTINUITY-01 — 후보 목록이 비었을 때 «왜» 를 사실대로 가른다.
 *    「후보 없음」 은 검색이 정상 실행되고 그 시장 후보가 0 일 때만 말한다.
 *    🔴 검색 실패·기록 없음을 「후보 없음」 으로 적지 않는다(부재 ≠ 미확인).
 */
export function lastSearchEmptyText(lastSearch: LastSearchView | null | undefined, market: "KR" | "OVERSEAS"): string | null {
  if (lastSearch === undefined) return null;
  const label = market === "KR" ? "국내" : "해외";
  if (lastSearch === null) return `저장된 후보 검색 기록이 없어 ${label} 후보가 실제로 없는지는 확인되지 않았습니다.`;
  const d = kstDate(lastSearch.at);
  const when = d ? `마지막 후보 검색(${d})` : "마지막 후보 검색";
  const n = lastSearch.candidates[market];
  if (lastSearch.failed) {
    const tail = n > 0 ? ` 같은 조사에서 다른 경로로 모은 ${label} 후보 ${n}건은 저장된 후보가 아니라 이 목록에 없습니다.` : "";
    return `${when}이 실패해 ${label} 후보가 실제로 없는지는 확인되지 않았습니다.${tail}`;
  }
  /**
   * 🔵 ACCESS-STATE(CPO 2026-12-27 · C) — 국내 판매처가 접근을 제한했으면 「후보를 찾지 못했다」고 말하지 않는다.
   *    🔴 그 판매처는 «확인하지 못했다» — 국내 동일상품이 없다는 뜻이 아니다.
   */
  const blocked = market === "KR" ? (lastSearch.domesticAccessBlocked ?? 0) : 0;
  const blockedTail = blocked > 0 ? ` 국내 판매처 ${blocked}곳은 접근이 제한돼 확인하지 못했습니다 — 국내 동일상품이 없다는 뜻은 아닙니다.` : "";
  /**
   * 🔵 SEARCH-INCOMPLETE-01 — 시간 초과로 일부만 실행된 검색을 「정상 실행 · 후보 없음」 으로 적지 않는다.
   *    🔴 부재 ≠ 미확인 — 끝까지 돌지 못한 검색은 «없다» 의 근거가 아니다.
   */
  if (lastSearch.incomplete === true) {
    const got = n > 0 ? ` 그 사이 ${label} 후보 ${n}건을 모았지만 저장된 동일상품 후보가 아니라 이 목록에 없습니다.` : "";
    return `${when}이 시간 안에 끝나지 않아 일부만 실행됐습니다 — ${label} 후보가 실제로 없는지는 확인되지 않았습니다.${got}${blockedTail}`;
  }
  if (n > 0) return `${when}에서 ${label} 후보 ${n}건을 모았지만, 저장된 동일상품 후보가 아니라 이 목록에 없습니다.${blockedTail}`;
  if (blocked > 0) return `${when}에서 ${label} 후보를 찾지 못했습니다.${blockedTail}`;
  return `${when}은 정상 실행됐고 ${label} 후보를 찾지 못했습니다.`;
}

/** 경과일 문구 — 모르면 적지 않는다. */
function evidenceAgeText(ageDays: number | null): string {
  if (ageDays == null) return "";
  return ageDays === 0 ? " · 오늘 확인" : ` · ${ageDays}일 전 확인`;
}

/** 🔵 MI-CODE-03 — 현재 집계에 들어간 «저장 링크» 판매처 한 줄(후보 행에는 없는 출처라 따로 적는다). */
export function domesticSavedLinkIncludedText(x: DomesticPriceEvidenceItemView): string {
  return `저장된 판매처 ${x.sellerLabel} ₩${x.priceKrw.toLocaleString("ko-KR")}${evidenceAgeText(x.ageDays)} — 국내 가격 집계에 포함`;
}

/** 🔵 MI-CODE-03 — 과거 참고가격 한 줄. 🔴 현재 시장가격·마진이 아니라는 사실을 같은 줄에 적는다. */
/** 등록부 자격 → 셀러 문장(내부 토큰을 노출하지 않는다). */
const SOURCE_INELIGIBLE_TEXT: Record<string, string> = {
  DISABLED: "국내 가격 비교에 쓰지 않도록 꺼 둔 판매처라",
  NOT_REGISTERED: "등록되지 않은 판매처라",
  GLOBAL: "해외 판매처로 분류된 판매처라",
  REGISTRY_UNAVAILABLE: "판매처 등록 정보를 확인하지 못해",
};

export function domesticLinkReferenceText(x: DomesticLinkReferenceView): string {
  /**
   * 🔵 DOMESTIC-EVIDENCE-RECOVERY-01 — 판매처 자격 · 식별 근거 사유. 있으면 그것이 첫 사유다.
   *    🔴 30일이 지나지 않았으면 「과거」라고 적지 않는다(현재 관측인데 집계 자격이 없는 것이다).
   */
  const seller = x.reasons.includes("SELLER_INELIGIBLE");
  const basis = x.reasons.includes("BASIS_INSUFFICIENT");
  if (seller || basis) {
    const parts: string[] = [];
    if (seller) parts.push(SOURCE_INELIGIBLE_TEXT[x.sourceEligibility ?? ""] ?? "국내 가격 비교 자격이 없는 판매처라");
    if (basis) parts.push("동일상품 근거가 가격 비교 기준에 못 미쳐");
    if (x.reasons.includes("NOT_SAME_VERDICT")) parts.push("동일상품으로 확정되지 않았고");
    if (x.reasons.includes("STALE")) parts.push("관측 후 30일이 지나");
    const label = x.reasons.includes("STALE") ? "과거 참고가격" : "참고가격";
    return `${label} ${x.sellerLabel} ₩${x.priceKrw.toLocaleString("ko-KR")}${evidenceAgeText(x.ageDays)} — ${parts.join(" ")} 현재 시장가격·마진에는 반영되지 않습니다`;
  }
  const notSame = x.reasons.includes("NOT_SAME_VERDICT");
  const stale = x.reasons.includes("STALE");
  const why =
    notSame && stale
      ? "동일상품으로 확정되지 않았고 관측 후 30일이 지나"
      : notSame
        ? "동일상품으로 확정되지 않은 판정이라"
        : "관측 후 30일이 지나";
  return `과거 참고가격 ${x.sellerLabel} ₩${x.priceKrw.toLocaleString("ko-KR")}${evidenceAgeText(x.ageDays)} — ${why} 현재 시장가격·마진에는 반영되지 않습니다`;
}

export interface MarketPriceRange {
  currency: string;
  lowest: number;
  highest: number;
  /** 그 통화에 든 판매처 수. */
  n: number;
  /** 🔴 그중 **판매중이 확인된** 곳. 「n 곳에서 판매중」으로 읽히지 않게 같이 적는다. */
  onSale: number;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-UNIFIED-MARKET-PRICE-COMPARISON-1 §3 — **`lowest` 의 서버 환산 KRW**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **이 파일은 환산을 «하지 않는다».** 이 값은 서버가 후보 행에 실어 보낸
   *    `row.priceKrwDerived` 를 **고른 것** 이다(지시서 §3 「클라이언트는 선택·정렬만」).
   *    ⟹ 위 주석의 「환산하지 않는다 · 합계 칸이 없다」는 **그대로 유효** 하다 —
   *      합계 칸이 생긴 것이 아니고 **최저 1건의 파생값** 이 실린 것이다.
   * 🔴 `null` = 서버가 환산하지 못했다(환율 미확보 · 모르는 통화) ⟹ 화면은
   *    **숫자를 만들지 않고** 「원화 환산 불가」를 적는다.
   * 🔴 `lowest`(원본 금액)를 **대체하지 않는다** — 둘은 같이 쓰인다.
   */
  lowestKrw: number | null;
  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 MI-SELLER-MARKET-COMPARISON-A §1 — **`lowest` 가 «어느 후보» 인지**
   * ══════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **왜 필요한가.** 요약이 「USD 40.6」이라 적고 카드에는 「USD 41」이 보여
   *    CEO·CPO 가 **데이터 불일치로 읽었다.** 그런데 그때 그것이 「같은 후보인데 금액이
   *    다른 것」인지 「서로 다른 후보」인지 **산출물로는 가릴 수 없었다** — 이 집계가
   *    최저를 고르고 **그 후보가 누구인지 버렸기** 때문이다.
   * 🟢 `used[0]` 은 **이미 손에 쥐고 있다**(바로 위에서 금액 오름차순 정렬했다)
   *    ⟹ 비용 0 · 새 집계 0 · **금액 변경 0**(고르기만 한다 · `lowestKrw` 와 같은 모양).
   * 🔴 이 저장소의 후보 식별자는 **URL 하나** 다(별도 `candidateId` 칸이 없다 —
   *    dedupe · 환산 지도 · React key · 사람 판정이 전부 그 키를 쓴다).
   * 🔴 **표시용이 아니다.** 「무엇의 최저인지」를 데이터로 되짚기 위한 칸이다.
   */
  lowestUrl: string | null;
}

/**
 * 🔴 셀러에게 할 **한 문장의 결론**. 넷을 섞지 않는다(CPO §G 가 요구한 예외 처리).
 * ```
 * NO_SAME                 동일상품 판정이 아직 없다
 * SAME_BUT_NONE_ON_SALE   동일상품은 있는데 **판매중이 확인된 곳이 없다**
 * ON_SALE_NO_PRICE        판매중은 확인됐는데 **가격을 확인하지 못했다**
 * ON_SALE                 판매중 + 가격 확인 ⟹ 비교 가능
 * ```
 */
export type MarketVerdict = "NO_SAME" | "SAME_BUT_NONE_ON_SALE" | "ON_SALE_NO_PRICE" | "ON_SALE";

export interface MarketJudgement {
  /** SAME 후보 전수(URL 중복 접음). 🟢 **판매중 → 미확인 → 품절** 순으로 정렬돼 있다. */
  sellers: MarketSeller[];
  onSaleCount: number;
  soldOutCount: number;
  unknownCount: number;
  domesticOnSale: number;
  overseasOnSale: number;
  /** 가격 축의 분모 — 가격이 확인됐고 **품절이 아닌** 판매처. */
  pricedSellers: MarketSeller[];
  byCurrency: MarketPriceRange[];
  verdict: MarketVerdict;
}

const SALE_ORDER: Record<SaleState, number> = { ON_SALE: 0, UNKNOWN: 1, SOLD_OUT: 2 };

/**
 * 🔴🔴 **판매여부를 가격보다 «먼저» 계산한다**(CPO §B).
 *
 * 🔴 판정하지 않는다 — `transientDisplayTier` · `saleState` · `isPriceConfirmed` 는
 *    전부 **운영 산출을 읽는** 술어다. threshold 0 · 새 축 0 · 집계 완화 0.
 * 🔴 `SIMILAR`/`PRESUMED_SAME`/`CONFLICT` 는 **들어오지 않는다**(CPO §B 그대로).
 * 🔴 **품절은 가격에서 뺀다** — 「팔 수 없는 가격은 경쟁가격이 아니다」(운영
 *    `summarizeFrom` 과 같은 방향). 🔴 그러나 **미확인은 빼지 않는다** —
 *    빼면 그 통화 축이 사라져 셀러가 시장가를 **아예 못 본다**(WU-111 에서 측정된 손실).
 *    🟢 대신 `onSale` 을 같이 실어 화면이 **「그중 판매중 확정 N곳」을 말한다**.
 */
export function buildMarketJudgement(
  rows: readonly GeminiTransientRow[] | null | undefined,
  /**
   * 🔵 MI-KR-PRICE-TIER-01 — 입장 술어를 **인자로** 받는다(기본값은 **확정** 형성대).
   *    🔴 인자를 주지 않으면 **기존 동작 그대로** 다 — 단 「SAME」의 정의에 **CEO 직접
   *    확정** 이 더해졌다(CPO 1순위). 🟢 집계 식은 **한 벌** 이라 두 형성대가 갈리지 않는다.
   */
  accept: (row: GeminiTransientRow) => boolean = isConfirmedSameForPrice,
): MarketJudgement {
  const sellers: MarketSeller[] = [];
  const seen = new Set<string>();
  for (const row of rows ?? []) {
    if (seen.has(row.discoveredUrl)) continue;
    seen.add(row.discoveredUrl);
    if (!accept(row)) continue;
    const market = row.market === "KR" || row.market === "OVERSEAS" ? row.market : "UNKNOWN";
    const confirmed = isPriceConfirmed(row)
      ? { amount: row.priceAmount as number, currency: row.priceCurrency as string }
      : null;
    /** 🔵 MI-CONSISTENCY-01 ① — MI 가 국내 가격 집계에서 뺀 행은 가격 축에서도 뺀다(금액은 보존). */
    const exclusion = market === "KR" ? (row.domesticPriceExclusion ?? null) : null;
    sellers.push({
      row,
      market,
      sale: saleState(row),
      price: exclusion != null ? null : confirmed,
      priceExcluded: exclusion != null && confirmed != null ? { ...confirmed, reason: exclusion } : null,
    });
  }
  sellers.sort((a, b) => SALE_ORDER[a.sale] - SALE_ORDER[b.sale]);

  const onSale = sellers.filter((s) => s.sale === "ON_SALE");
  const pricedSellers = sellers.filter((s) => s.price != null && s.sale !== "SOLD_OUT");

  const byCurrencyMap = new Map<string, MarketPriceRange>();
  for (const s of pricedSellers) {
    const p = s.price as { amount: number; currency: string };
    const cur = byCurrencyMap.get(p.currency);
    if (!cur) {
      byCurrencyMap.set(p.currency, {
        currency: p.currency,
        lowest: p.amount,
        highest: p.amount,
        n: 1,
        onSale: s.sale === "ON_SALE" ? 1 : 0,
        /** 🔵 §3 — 서버 파생값을 **고른다**(환산 0). */
        lowestKrw: s.row.priceKrwDerived ?? null,
        /** 🔵 §1 — 그 최저 후보의 **식별자**(URL). 금액과 **같은 행** 에서 가져온다. */
        lowestUrl: s.row.discoveredUrl ?? null,
      });
      continue;
    }
    /**
     * 🔵🔵 §3 — **`lowest` 와 `lowestKrw` 는 «같은 후보» 를 가리켜야 한다.**
     *
     * 🔴 그래서 `Math.min` 을 비교문으로 바꿨다 — `Math.min` 은 「바뀌었는가」를
     *    알려주지 않아서 환산값을 **짝지을 수 없다**. 🟢 `lowest`·`highest` 의
     *    **결과는 한 글자도 바뀌지 않는다**(같은 최소/최대).
     * 🔴 짝을 안 맞추면 「GBP 37 인데 약 ₩120,000」처럼 **다른 후보의 환산값** 이 붙는다.
     */
    if (p.amount < cur.lowest) {
      cur.lowest = p.amount;
      cur.lowestKrw = s.row.priceKrwDerived ?? null;
      /** 🔵 §1 — 최저가 바뀌면 **식별자도 같이** 옮긴다(셋이 한 후보를 가리켜야 한다). */
      cur.lowestUrl = s.row.discoveredUrl ?? null;
    }
    cur.highest = Math.max(cur.highest, p.amount);
    cur.n += 1;
    if (s.sale === "ON_SALE") cur.onSale += 1;
  }

  const verdict: MarketVerdict =
    sellers.length === 0
      ? "NO_SAME"
      : onSale.length === 0
        ? "SAME_BUT_NONE_ON_SALE"
        : pricedSellers.length === 0
          ? "ON_SALE_NO_PRICE"
          : "ON_SALE";

  return {
    sellers,
    onSaleCount: onSale.length,
    soldOutCount: sellers.filter((s) => s.sale === "SOLD_OUT").length,
    unknownCount: sellers.filter((s) => s.sale === "UNKNOWN").length,
    domesticOnSale: onSale.filter((s) => s.market === "KR").length,
    overseasOnSale: onSale.filter((s) => s.market === "OVERSEAS").length,
    pricedSellers,
    byCurrency: [...byCurrencyMap.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    verdict,
  };
}

/**
 * 🔴🔴 그 사실을 적는 문장. **「없다」로 끝내지 않는다.**
 *
 * 🔴 「동일상품」이라고 **단정하지 않는다** — 「판정이 보류됐다」가 정확한 말이고,
 *    그 판단은 셀러가 아래 검토 구역에서 눈으로 한다(⑤ 의 입력이 그것이다).
 */
export function pendingNote(summary: PendingSummary): string | null {
  if (summary.count === 0) return null;
  /**
   * 🔴🔴🔴 WU-145 ① — **사유 어휘가 이 문장에서 빠졌다. 지워진 것이 «아니다».**
   *
   * 🔴 CPO STEP 3: 「MI blocker 는 **기본 노출 없음**」. 전까지 이 한 줄이 1차 화면에
   *    **「주요 사유 — 브랜드 미확인 5 · 품번 충돌 2」** 까지 찍었고, 그래서 셀러가 가장
   *    먼저 읽는 영역이 **MI 내부 축의 이름** 으로 채워졌다.
   * 🟢 사유는 `pendingReasonNote` 가 **그대로** 들고 2차(`▸ MI 상세 분석`)에 선다 —
   *    **건수와 「어디서 보는지」는 1차에 남긴다**(그래야 WU-133 이 고친 거짓말,
   *    즉 「아무것도 못 찾았다」로 읽히는 화면이 되돌아오지 않는다).
   */
  /**
   * 🔴🔴🔴 CORE-2S §5-⑥ — **「사진으로 확인하고 판단해 주세요」를 지웠다.**
   *
   * 🔴 그 꼬리는 셀러에게 **동일상품 판정을 시키는 말** 이고, WU-154 가 입력칸을
   *    폐기한 것과 **같은 종류의 요구** 다(「시스템이 동일상품을 찾아서 판단해주는
   *    시스템」 — CPO). 🔴 그 계약은 `MarketPriceComparison.tsx` **소스만** 봤기 때문에
   *    상수 파일에 있던 이 문장을 **잡지 못했다**(`MARKET_EMPTY_REVIEW_HINT` 와 같은 자리).
   * 🟢 **건수는 그대로 남는다** — 그것이 WU-133 이 고친 거짓말(「아무것도 못 찾았다」)을
   *    막는 사실이고, 바뀐 것은 **「어디서 볼 수 있는지」만 말한다** 는 것뿐이다.
   */
  return (
    `가격까지 확인됐지만 동일상품 판정이 보류·충돌된 후보가 ${summary.count}건 있습니다 — ` +
    `사유와 후보 목록은 아래 「MI 상세 분석」에 있습니다.`
  );
}

/**
 * 🔴🔴 WU-145 ① — **2차(MI 상세)에서 그 «사유 분포» 를 말한다.**
 *
 * 🔴 이 함수가 생긴 이유는 「사유를 지우지 않기 위해서」다 — CPO 지시는 **이동** 이고
 *    삭제가 아니다. 🔴 MI 추적용 정보라 **한 건도 줄이지 않는다**(정렬·건수 그대로).
 * 🔴 사유를 **지어내지 않는다** — `reasons` 가 비면 **null**(없는 말을 적지 않는다).
 * 🟢 내부 토큰은 들어오지 않는다 — `blockerText` 가 이미 셀러의 말로 바꿨다
 *    (WU-056 의 `EXCLUDED` 누출 재발 방지 · `blocker-text.ts` 가 그 owner 다).
 */
export function pendingReasonNote(summary: PendingSummary): string | null {
  if (summary.count === 0 || summary.reasons.length === 0) return null;
  return `주요 사유 — ${summary.reasons.map((r) => `${r.text} ${r.n}`).join(" · ")}`;
}

/* ═══════ 🔴🔴🔴 CORE-2S §5-③ — **「그 가격이 왜 그 가격인가」를 화면이 말한다** ═══════
 *
 * 🔴 CPO: 「셀러가 **『이 가격이 왜 나온 거지?』라는 질문을 하지 않아도** 되도록
 *    출처/기준을 이해할 수 있어야 한다」(§8 PASS 5).
 * 🔴🔴 지금 화면에는 그 영역이 **없다.** 가격 숫자와 「동일상품 0곳」만 있어서, 셀러는
 *    **그 숫자가 어떤 집합의 가격인지** 를 알 수 없다(그것이 2026-09-19 사고의 기전과
 *    같은 모양이다 — 숫자는 보이는데 그 숫자의 **성질** 이 화면에 없다).
 *
 * ── 🔴 세 가지를 «하지 않는다» ────────────────────────────────────────────────
 * ```
 * ❌ 금액을 적지 않는다      — 금액 owner 는 참고가격 블록/가격 가이드 **하나** 다
 *                              (적으면 `core-2r5 A-2`「KRW 88,000 은 화면에 1회」가 깨진다)
 * ❌ 내부 토큰을 적지 않는다  — `COMPARISON`·`PRESUMED_SAME`·`EXACT`·tier·blocker 0
 * ❌ 상태와 무관한 안내문을 만들지 않는다 — WU-146 이 지운 그 모양이다. 아래 네 줄은
 *                              **전부 조건부** 이고, 조건이 없으면 영역 자체가 서지 않는다
 * ```
 * 🔴 그리고 **「가격 계산 기준」과 다른 이름** 이다 — 그 말은 ③ 수익성의
 *    `ⓘ 가격 계산 기준`(`DomesticPriceIntelligencePanel:3767`)이 **이미 소유** 하고
 *    있다. 두 구역이 같은 이름을 쓰면 셀러가 한 구역으로 읽는다(`wu-056r1` 의 기전).
 */
export const PRICE_BASIS_HEADING = "💡 가격 판단 기준";

/** 🟢 가격의 **출처**. 🔴 「검색 목록의 표시가가 아니다」가 이 줄의 핵심이다. */
export const PRICE_BASIS_SOURCE_LINE =
  "이 화면의 가격은 판매처 상세 페이지에서 확인한 금액입니다 — 검색 목록의 표시가가 아닙니다.";
/** 🟢 SAME 가격이 있을 때 — 가장 강한 근거다. */
export const PRICE_BASIS_SAME_LINE = "동일상품으로 판정된 판매처의 가격을 기준으로 씁니다.";
/**
 * 🔴🔴 SAME 이 없을 때 — **이 줄이 CEO 화면의 「왜 88,000 인가」에 답한다.**
 *    🔴 「유사상품」이라는 등급 어휘를 쓰지 않는다(`TIER_LABEL` 의 말이고 내부 축이다) —
 *       셀러의 말로 **「같은 상품으로 보이는」** 이라고 적는다.
 */
/**
 * 🔴🔴🔴 CORE-2W §4-B — **이 문장이 「동일상품 가격을 기준으로 쓴다」와 충돌했다.**
 *
 * 🔴 CEO 캡처 실측 — 🇰🇷 에 「국내 참고가격 KRW 88,000」이 떠 있는데 바로 아래
 *    「💡 가격 판단 기준」이 **「동일상품으로 판정된 판매처의 가격을 기준으로 씁니다」**
 *    만 말했다. 원인은 그 둘이 **배타적 분기** 였던 것이다(`sameHasPrice ? A : B`) —
 *    해외에 SAME 가격이 있으면 `A` 가 이기고 **국내 참고가격의 «성질» 이 사라졌다**.
 * 🟢 이제 **둘 다 말한다**(아래 함수) — 축이 둘이면 설명도 둘이다.
 * 🔴 핵심은 하나다: **참고가격 ≠ SAME 가격.**
 */
export const PRICE_BASIS_REFERENCE_LINE =
  "국내 참고가격은 판매처 상세 페이지에서 확인한 실제 표시 가격입니다 — 동일상품 확정 가격과는 별도로 참고합니다.";
/** 🔴 환산 금지를 **셀러에게도** 말한다 — 안 적으면 두 통화를 비교해도 되는 줄 안다. */
export const PRICE_BASIS_CURRENCY_LINE =
  "통화가 다른 가격은 환산하지 않고 통화별로 따로 적습니다.";
/**
 * 🔴 **한 곳을 가격대로 읽히게 두지 않는다**(`PRICE_BAND_UNDETERMINED` 와 같은 축).
 * 🔴 **국내 전용** 이다 — 「가격대」는 🇰🇷 의 해석이고 🌎 는 「최저 확인가」다
 *    (START-HERE §5 MARKET RULE). 두 시장 판매처를 합쳐 세면 그 규칙이 섞인다.
 */
export const PRICE_BASIS_SINGLE_SELLER_LINE =
  "국내는 확인된 판매처가 한 곳이라 가격대가 아니라 참고가격 한 건입니다.";

/**
 * 🔴 **가격이 하나도 없으면 빈 배열** 이다 — 호출부가 영역을 **아예 세우지 않는다**.
 *    (없는 기준을 설명하는 칸을 만들지 않는다 · 이 저장소가 반복해 막아 온 「빈 틀」)
 */
export function priceBasisLines(
  j: MarketJudgement,
  refs?: MarketReferencePrices,
): string[] {
  const sameHasPrice = j.byCurrency.length > 0;
  const refMarkets = referenceMarkets(refs);
  if (!sameHasPrice && refMarkets.length === 0) return [];

  const lines = [PRICE_BASIS_SOURCE_LINE];
  /**
   * 🔴🔴🔴 CORE-2W §4-B — **배타적 분기(`? :`)를 «둘 다» 로 바꿨다.**
   *
   * 🔴 전까지 `sameHasPrice ? SAME_LINE : REFERENCE_LINE` 이었다 ⟹ 해외에 SAME 가격이
   *    있으면 SAME_LINE 이 이기고 **국내 참고가격의 성질 설명이 사라졌다**. 그래서 셀러가
   *    「88,000 은 동일상품 가격인가?」를 **화면만 보고 알 수 없었다**(CPO 지적 그대로).
   * 🟢 축이 **둘이면 설명도 둘** 이다 — 어느 쪽도 다른 쪽을 지우지 않는다.
   * 🔴 순서는 **SAME 먼저 · 참고 나중** 이다(확정된 것이 더 강한 근거다).
   */
  if (sameHasPrice) lines.push(PRICE_BASIS_SAME_LINE);
  if (refMarkets.length > 0) lines.push(PRICE_BASIS_REFERENCE_LINE);

  /** 🔴 통화 개수는 **두 축을 합쳐** 센다 — SAME 축과 참고 축이 다른 통화일 수 있다. */
  const currencies = new Set<string>(j.byCurrency.map((c) => c.currency));
  for (const s of [refs?.domestic, refs?.overseas]) {
    if (!hasReferencePrice(s)) continue;
    for (const c of Object.keys((s as OverseasPriceSummary).byCurrency)) currencies.add(c);
  }
  if (currencies.size >= 2) lines.push(PRICE_BASIS_CURRENCY_LINE);

  /**
   * 🔴 「한 곳뿐」은 **참고 축에서만** 적는다 — SAME 축의 1건은
   *    `PRICE_GUIDE_SINGLE_NOTE`(「… 시장 평균가가 아닙니다」)가 **이미** 말한다.
   *    두 곳에서 같은 사실을 적으면 그것이 중복이다.
   */
  if (!sameHasPrice && referenceSellerCount(refs?.domestic) === 1) {
    lines.push(PRICE_BASIS_SINGLE_SELLER_LINE);
  }
  return lines;
}

/* ═══ 🔴🔴🔴 CORE-2S §5-⑤ — **「원가가 없다」를 「데이터가 없다」로 보이게 두지 않는다** ═══
 *
 * 🔴 CPO: 「원가 없으면 **『수익성 판단 보류 · 원가 입력 필요』** · 🔴 「데이터 없음」처럼
 *    보이지 않게 한다(**UNKNOWN ≠ 실패**)」(§5-⑤).
 * 🔴🔴 지금 화면은 시장가격을 다 찾아 놓고도 최종 판단이 `UNKNOWN` 으로 끝난다 —
 *    셀러에게는 「아무것도 못 했다」로 읽히는데 **사실은 한 칸만 비어 있다**.
 *
 * 🔴 **계산하지 않는다** — 추천 판매가 · 마진 · 예상 수익을 만들지 않는다(§3 금지).
 *    이 함수가 하는 일은 **「무엇이 비어 있는지」 한 줄로 말하는 것** 이 전부다.
 * 🔴 그리고 **가격이 있을 때만** 말한다 — 가격도 없는 상태에서 「원가를 입력하세요」는
 *    순서가 틀린 요구다(그때의 결론은 `marketDecisionLines` 가 이미 말한다).
 */
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 CORE-2AO ⒝ — **이 영역이 「판매가격 판단」 이라고 말한다**(CPO 확정 2026-10-25)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🟢 CPO 가 요구한 최종 화면은 「🇰🇷 국내 참고가격 → 🌎 해외 최저 소싱가 →
 *    💡 **판매가격 판단**」이다. 🔴 전 제목(「🧾 현재 판단」)은 **무엇을 판단하는지**
 *    를 말하지 않아 셀러가 그 영역의 목적을 읽을 수 없었다.
 * 🔴 **추천 판매가를 계산하지 않는다**(CPO §5) — 이 영역은 **근거를 모아 두는 자리** 다.
 */
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 CORE-2AO-R2 — **첫 화면 = 판단 · 상세 화면 = 근거**(CPO 확정 2026-10-26)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CPO: 「셀러가 첫 화면에서 알아야 할 건 **3개뿐** 이다 — ① 국내 얼마에 팔리는가
 *    ② 해외에서 얼마에 가져올 수 있는가 ③ 그래서 얼마를 기준으로 팔면 되는가.
 *    나머지는 전부 `＋ 상세정보 보기` 안으로」.
 * 🔴 그래서 이 영역의 1차 문구는 **한 줄** 이다 — 「판단」이 아니라 **「가이드」** 다
 *    (우리가 가격을 정해 주지 않는다는 뜻을 이름이 들고 있다).
 * 🟢 **지운 문장은 하나도 없다** — `PRICE_DECISION_COST_AXIS`(배송비·관부가세·수수료·
 *    목표마진)와 원가 보류 두 줄은 **상세로 옮겼다**(`costHoldLines`).
 */
export const NEXT_STEP_HEADING = "💡 판매가격 가이드";
/**
 * 🔴 **한 줄이다.** CPO 가 준 문장 그대로 — 셀러가 보자마자 「그래서 얼마에 팔지」로
 *    들어가게 하는 것이 이 줄의 유일한 목적이다.
 * 🔴 추천가·마진·예상수익을 **계산하지 않는다**(§00-B 가격 보류 그대로).
 */
export const PRICE_GUIDE_ONE_LINER =
  "국내 가격과 해외 소싱가를 기준으로 판매가격을 결정해 보세요.";
/** 🔴 `＋ 상세정보 보기` — 1차에서 내린 모든 근거가 이 뒤에 산다(삭제가 아니라 이동). */
export const PRICE_DETAIL_FOLD_LABEL = "상세정보 보기";
/**
 * 🔴🔴 **가격이 있으면 «항상» 서는 줄.** 원가 유무와 무관하다 —
 *    셀러가 지금 무엇을 가지고 무엇을 더해야 하는지를 한 문장으로 말한다.
 * 🔴 「동일상품 가격」이라고 적지 않는다 — 국내 분모에 `COMPARISON` 이 들어 있다
 *    (CPO: 「국내 참고가격과 동일상품 가격 근거를 같은 의미로 쓰지 않는다」).
 */
export const PRICE_DECISION_BASIS =
  "국내 참고가격과 해외 최저 소싱가를 함께 확인해 판매가격을 판단할 수 있습니다.";
/** 🔴 계산하지 않는 것을 **먼저** 말한다 — 이 줄이 없으면 위 숫자가 「판매가」로 읽힌다. */
export const PRICE_DECISION_COST_AXIS =
  "배송비·관부가세·수수료·목표마진은 별도로 반영해야 최종 판매가격이 됩니다.";
export const COST_REQUIRED_NOTE =
  "수익성 판단 보류 — 매입 원가를 입력하면 위 시장가격을 기준으로 예상 수익을 계산합니다.";
/** 🔴🔴 **이 줄이 「실패로 보이는 것」을 막는다.** 지우면 UNKNOWN 이 다시 실패로 읽힌다. */
export const COST_REQUIRED_SCOPE =
  "시장가격을 찾지 못한 것이 아닙니다 — 원가가 아직 없어서 수익 계산만 남은 상태입니다.";

/**
 * 🟢 가격이 **있을 때만** 선다. 그 외에는 **빈 배열**(칸을 만들지 않는다).
 * 🔴🔴 **CORE-2AO-R2 — 1차는 «한 줄» 이다.** 전까지 이 함수가 2~4줄을 냈고 그것이
 *    CEO 가 「첫 화면에 설명이 너무 많다」로 지목한 덩어리의 일부였다.
 * 🟢 나머지 세 줄은 **사라지지 않았다** — `costHoldLines` 로 옮겨 상세에서 선다.
 */
export function nextStepLines(hasMarketPrice: boolean): string[] {
  return hasMarketPrice ? [PRICE_GUIDE_ONE_LINER] : [];
}

/**
 * 🔴 상세(`＋ 상세정보 보기`)에서 서는 **비용 축** 줄들 — 글자 불변.
 *    ① 무엇을 더해야 하는가 ② 원가가 없으면 그 사실(두 줄).
 * 🔴 **계산 0** — 이 줄들은 「무엇이 비어 있는지」만 말한다.
 */
/** 🔴 MI-COST-BASIS-GUARD — 원본가를 확인하지 못해 원가를 확정하지 않았다는 사실(한국 표시가는 원가가 아니다). */
/** 🔵 MI-CODE-01 — 최신 원본 관측이 품절이라 원가를 인정하지 않았다는 사실(과거 가격으로 대체하지 않는다). */
export const COST_SOURCE_SOLD_OUT_NOTE =
  "원본 상품이 최근 확인에서 품절이라 소싱 원가를 확정하지 않았습니다 — 구매 가능 여부가 확인될 때까지 판매가격·마진은 반영되지 않습니다";

/** 🔵 ORIGIN-COST-FRESHNESS-01(CEO 결정 A) — 원본 가격 확인이 30일을 넘었다. 과거 가격은 참고로만 남는다. */
export const COST_SOURCE_STALE_NOTE =
  "원본 가격 확인이 30일을 넘어 소싱 원가를 확정하지 않았습니다 — 가격 확인을 다시 실행해 최신 가격이 확인될 때까지 판매가격·마진은 반영되지 않습니다";

/** 🔵 MI-QUALITY-STEP4-B — 원본 가격 근거가 아예 없다(관측 없음 · 저장가 무효 · 가격·환율 누락). */
export const COST_SOURCE_MISSING_NOTE =
  "원본 가격을 확인할 근거가 없어 소싱 원가를 확정하지 않았습니다 — 원본 가격이 확인될 때까지 판매가격·마진은 반영되지 않습니다";

export const COST_SOURCE_UNVERIFIED_NOTE =
  "원본 가격을 확인하지 못해 소싱 원가를 확정하지 않았습니다 — 한국 표시가는 원가로 쓰지 않습니다";

export function costHoldLines(
  hasMarketPrice: boolean,
  costPriceKrw?: number | null,
): string[] {
  if (!hasMarketPrice) return [];
  if (costPriceKrw != null) return [PRICE_DECISION_COST_AXIS];
  return [PRICE_DECISION_COST_AXIS, COST_REQUIRED_NOTE, COST_REQUIRED_SCOPE];
}

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 SOURCING-CANDIDATE-UNIFIED-UX-1 ⑧ — **후보 카드가 「참고가격에 썼는가」를 말한다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **CEO 화면의 실제 불만이 이것이다.** 화면이 이렇게 서 있었다:
 * ```
 * 「국내 참고가격 KRW 88,000 · 확인 1곳」   ← 어느 후보인지 안 적는다
 * 「국내 소싱 후보 2곳」                     ← 나머지 하나가 왜 빠졌는지 안 적는다
 * ```
 * 🟢 **분모는 이미 맞다**(계약 `sourcing-candidate-count-denominators-1` D-1 —
 *    후보 2 = 가격 쓴 1 + 제외 1 · 합계 3이 **아니다**). 빠진 것은 **표시** 하나다.
 *
 * 🔴 **새 규칙을 만들지 않는다** — 자격 술어는 집계기와 **같은 owner**
 *    (`@/lib/price-disqualifying-blockers`)를 쓰고, 가격 공식·제외 조건은 **변경 0** 이다.
 * 🔴 상태를 **셋으로** 가른다 — 「썼다」·「제외」·「모른다」. 🔴 「모른다」를 「제외」로
 *    적지 않는다(가격이 없거나 미확인이면 애초에 분모가 아니다).
 */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-OVERSEAS-PRICE-CANDIDATE-CONSISTENCY-1 — **네 번째 상태가 왜 필요한가**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **화면의 가격 owner 가 «분기» 한다**(`MarketBlock`):
 * ```
 * sameCount === 0 → <OverseasReferencePrice>  = 서버 집계(SAME **+ 추정** 포함)
 * sameCount  > 0 → price-guide-*              = `buildPriceGuide` (**SAME 전용**)
 * ```
 * 🔴 두 분기의 **제목이 같다**(`PRICE_GUIDE_TITLE` 이 `OVERSEAS_REFERENCE_TITLE` 을 포함).
 *    ⟹ SAME 이 하나 생기는 순간 **추정 후보의 가격이 화면에서 조용히 빠진다.**
 *
 * 🔴🔴 **운영 DB 실측(2026-11-11 · 읽기 전용)이 그 모순을 확정했다** —
 *    스냅샷 `25a3bba7…`(B226AC033 Bobo Choses Pop sweatshirt):
 * ```
 * bonbonverona.it   EUR 62 · EXACT      · SAME         · VERIFIED · blockers []        → 화면에 선다
 * junioredition.com GBP 58 · COMPARISON · PRESUMED_SAME · VERIFIED · blockers [MATERIAL]
 *                   🔴 카드는 「참고가격에 반영」 · 서버 집계는 **담는다**
 *                   🔴 그런데 화면은 SAME 전용으로 분기 ⟹ **GBP 축 자체가 사라진다**
 * ```
 * ⟹ 🔴 그 「반영」이 **거짓** 이다(CPO 원칙 ⑧ — 「카드 상태가 거짓을 말하지 않도록」).
 *
 * 🟢 그래서 **상태를 하나 더 둔다** — 「제외」가 아니다. 「제외」는 **상품 차이가 관측된**
 *    것이고, 이것은 **집계 범위** 이야기다(추정 후보는 다른 상품이라는 관측이 없다).
 * 🔴 집계·분모·자격 조건 **변경 0** — 바뀌는 것은 **그 카드가 말하는 사실** 하나다.
 */
export type CandidatePriceUse =
  | "USED"
  | "EXCLUDED_OBSERVED_DIFFERENCE"
  | "SAME_AXIS_ONLY"
  | "DOMESTIC_NOT_AGGREGATED"
  | "NOT_PRICED";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 MI-DOMESTIC-PRICE-CANDIDATE-CONSISTENCY-1 — **집계의 «첫» 게이트가 빠져 있었다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 ⑧ 가 집계기의 게이트를 **넷 중 둘만** 베꼈다. 집계기(`candidate-market.ts`
 *    `summarizeCandidateOverseasPrices`)의 순서는 이렇다:
 * ```
 * ① priceTier === "EXCLUDED"            → continue      ← 🔴 이 줄이 여기 없었다
 * ② verdict 가 자격 집합 밖              → continue      ← 🔴 이 줄도 없었다(해외 축)
 * ③ 관측된 차이(blockers)               → continue
 * ④ 금액 없음 / priceStatus 미확인       → continue
 * ```
 * 🔴 그래서 **「품번 충돌 · 참고」 군의 후보**(`CANDIDATE_GROUP_LABEL.POSSIBLE` ·
 *    `isModelCodeOnlyReference`)가 **가격과 신뢰도를 갖고 있으면** 카드가
 *    **「참고가격에 반영」** 이라 적었다. 🔴 그런데 그 후보의 `matchTruth` 는
 *    `CONFLICT` 이고 `priceTierFromLink` 가 그것을 **`EXCLUDED`** 로 내므로
 *    **집계기는 ①에서 그 금액을 버린다** ⟹ **카드가 거짓을 말한다.**
 * 🔴 그 군은 가상의 모양이 아니다 — `CANDIDATE-POSSIBLE-CONFLICT-01` 이
 *    **실제 후보**(`b226ab046` · bobochoses.com)로 열어 둔 자리이고, 그 주석이
 *    「실측으로 그 자리에 **CEO SAME 2건(가격 보유)**」이라고 적어 뒀다.
 *
 * ── 🔴 고친 것과 고치지 «않은» 것 ─────────────────────────────────────────
 * 🟢 고친 것은 **표시 상태 하나** 다 — 집계·분모·자격 조건·tier·verdict·판정은
 *    **한 글자도** 바뀌지 않았다(`candidate-market.ts` 변경 **0**).
 * 🔴 **새 상태·새 문구를 만들지 않았다** — 집계기의 ①도 ③도 「상품 차이가 관측됐다」
 *    는 같은 사실이고(품번이 다르다는 관측), 그 말은 CPO 가 이미 고정했다.
 * 🔴 후보를 **숨기지 않는다** — 카드는 그대로 서고 바뀌는 것은 그 한 줄이다.
 *
 * 🔴 **순서는 집계기와 다르고, 그것이 의도다.** 「금액 없음/미확인」을 **먼저** 본다 —
 *    집계기 순서를 그대로 베끼면 가격이 **없는** 후보에까지 「참고가격 제외」가 서고,
 *    그것이 이 함수가 금지한 「**「모른다」를 「제외」로 적는다**」 그 자체다.
 */
/** 🔴 집계기 ①의 그 값. 🟢 tier 이름은 이 층이 이미 쓰는 어휘다(`TIER_LABEL.EXCLUDED`). */
const PRICE_EXCLUDED_TIER = "EXCLUDED";

/** 🟢 집계기가 금액을 세는 조건과 **같은 게이트** 를 본다(사본 아님 · 같은 술어 재사용). */
export function candidatePriceUse(
  row: {
    priceAmount?: number | null;
    priceStatus?: string | null;
    priceTier?: string | null;
    market?: string | null;
    crossSellerVerdict?: string | null;
    crossSellerBlockers?: string[];
    matchTruth?: string | null;
    domesticPriceExclusion?: string | null;
  },
  /**
   * 🔵 MI-OVERSEAS-PRICE-CANDIDATE-CONSISTENCY-1 — **화면의 가격 owner 가 SAME 전용인가.**
   * 🔴 값의 owner 는 호출부다 — `buildPriceGuide(judgement, market).sameCount > 0` 이고
   *    그것이 `MarketBlock` 의 분기 조건과 **같은 식** 이다(사본 아님 · 같은 함수).
   * 🟢 넘기지 않으면(`undefined`) **동작이 한 글자도 바뀌지 않는다**(기존 호출부 보호).
   */
  opts?: { sameOnlyPriceAxis?: boolean },
): CandidatePriceUse {
  /** 🔴 금액이 없으면 **제외가 아니다** — 분모에 들어간 적이 없다. */
  if (row.priceAmount == null || !Number.isFinite(row.priceAmount)) return "NOT_PRICED";
  /** 🔴 「금액은 있는데 확인만 안 됐다」도 금액 집계 밖이다(집계기의 `unverifiedCount`). */
  if (row.priceStatus != null && row.priceStatus !== "VERIFIED_CURRENT") return "NOT_PRICED";
  /**
   * 🔴 집계기 ① — **동일상품 금액이 아니라고 관측된 tier** 는 금액에 들어가지 않는다.
   * 🔴 `null`/`undefined` 는 **막지 않는다** — tier 를 모르는 행(낡은 저장분)을
   *    「제외」로 적으면 다시 「모른다 → 제외」가 된다.
   */
  if (row.priceTier === PRICE_EXCLUDED_TIER) return "EXCLUDED_OBSERVED_DIFFERENCE";
  /**
   * 🔴🔴 집계기 ② — **verdict 자격. 단 «해외 축에만» 있다.**
   *
   * 🔴 생산자가 둘이고 싣는 칸이 다르다(`market-intelligence.ts`) —
   *    국내 `domesticTransientRecords.push` 는 **verdict 를 싣지 않고**(계약
   *    `sprint3-p1 D-2` 가 그 비대칭을 **의도로** 잠갔다) 해외 `overseasEvidence.push`
   *    는 싣는다. 집계기의 `r.verdict != null` 가드 때문에 **국내 참고가격은 이
   *    게이트를 보지 않는다.**
   * 🔴 그래서 국내에도 적용하면 **반대 방향으로 거짓** 이 된다 — 집계에 **들어간**
   *    금액을 카드가 「제외」라 적는다(= CEO 화면의 「확인 1곳」을 지우는 방향).
   * 🟢 집합 owner 는 `@/lib/price-eligible-verdicts` **하나** 다(집계기가 읽는 그 집합).
   * 🔴 `null` 은 막지 않는다 — 집계기의 `!= null` 가드와 **같은 방향** 이다.
   */
  if (row.market !== "KR" && isPriceIneligibleByVerdict(row.crossSellerVerdict)) {
    return "EXCLUDED_OBSERVED_DIFFERENCE";
  }
  if (isPriceDisqualifiedByObservedDifference(row.crossSellerBlockers)) {
    return "EXCLUDED_OBSERVED_DIFFERENCE";
  }
  /**
   * 🔵 MI-SELLER-DECISION-CARD-02 — **국내 집계 자격은 서버가 낸다**(`applyDomesticPriceEligibility` 가 붙인 사유).
   * 🔴 Production 실측(ca64ef5d): 등록부 외 판매처라 국내 최저가에서 빠진 후보 카드가 「참고가격에 반영」이라 적었다.
   * 🔴 `undefined`(자격 정보 없음)는 막지 않는다 — 기존 호출부 동작 불변.
   */
  if (row.market === "KR" && row.domesticPriceExclusion != null) return "DOMESTIC_NOT_AGGREGATED";
  /**
   * 🔵 MI-QUALITY-STEP4-A — 집계기의 같은 자리(차이·금액·확인 «뒤») · **해외 축만**(국내는 verdict 를 안 싣는다).
   * 🔴 「제외 — 상품 차이」가 아니다 — 차이는 관측되지 않았고 숫자 범위가 확정 후보로 좁혀졌을 뿐이다.
   */
  if (row.market !== "KR" && isExcludedFromRepresentativeOverseasPrice(row.crossSellerVerdict)) return "SAME_AXIS_ONLY";
  /**
   * 🔴🔴 **마지막이다 — 순서가 의미다.** 위 네 게이트(금액·신뢰도·tier·verdict·관측차이)를
   *    **전부 통과한 뒤** 이므로 이 상태는 「집계 자격은 있는데 **지금 화면의 숫자가
   *    SAME 전용이라 그 숫자에는 없다**」를 정확히 가리킨다.
   * 🔴 위로 올리면 「가격 미확인」·「상품 차이」를 이 말로 덮어 **사유가 사라진다.**
   * 🟢 `transientDisplayTier` 는 **운영 산출을 읽는** 술어다(판정 0 · 승격 0).
   */
  if (opts?.sameOnlyPriceAxis && transientDisplayTier(row as GeminiTransientRow) !== "SAME") {
    return "SAME_AXIS_ONLY";
  }
  return "USED";
}

/**
 * 🔴 **사람의 말** 이다 — 내부 토큰(`BRAND_MISMATCH` 등)을 화면에 노출하지 않는다.
 * 🔴 「추천/비추천」 어휘 **0** — 이 줄은 **사실 하나** 만 적는다.
 */
export const CANDIDATE_PRICE_USE_LABEL: Record<CandidatePriceUse, string | null> = {
  USED: "참고가격에 반영",
  EXCLUDED_OBSERVED_DIFFERENCE: "참고가격 제외 — 상품 차이가 확인됨",
  /**
   * 🔵 MI-OVERSEAS-PRICE-CANDIDATE-CONSISTENCY-1 — 🔴 **「제외」라 적지 않는다.**
   *    상품 차이가 관측된 것이 **아니고**, 위 가격 숫자의 **범위** 가 동일상품 확정
   *    후보로 좁혀져 있다는 사실이다. 🔴 「추정/보류」 같은 **판정 어휘를 쓰지 않는다** —
   *    등급은 카드의 그룹 배지(`CANDIDATE_GROUP_LABEL`)가 이미 말한다.
   */
  SAME_AXIS_ONLY: "위 가격에는 미반영 — 동일상품으로 확인된 후보만 집계",
  /** 🔵 MI-SELLER-DECISION-CARD-02 — 사유 문장은 국내 판매처 목록(`domesticPriceExclusionText`)이 이미 말한다. */
  DOMESTIC_NOT_AGGREGATED: "국내 최저가 계산에서 제외 — 제외 사유는 국내 판매처 목록에서 확인하세요",
  /** 🔴 `null` = **줄을 만들지 않는다**(없는 상태를 적지 않는다). */
  NOT_PRICED: null,
};

/**
 * 🔵 UNIFIED-UX-1 ②⑥ — **「우리 판단」 영역의 어휘**(CPO 목업 그대로).
 * 🔴 「추천/비추천」 어휘 **0** · 내부 토큰 **0** — 사실만 적는다.
 */
export const CANDIDATE_JUDGEMENT_PREFIX = "우리 판단:";
export const CANDIDATE_JUDGEMENT_BASIS_PREFIX = "판단 근거:";
/**
 * 🔵 ⑦⒝ — 사람 판정은 **참고 표시** 다.
 * 🔴 「확정」·「선택」 어휘를 쓰지 않는다 — 셀러에게 고르라고 하지 않기 때문이다.
 */
export const HUMAN_VERDICT_REFERENCE_PREFIX = "이전에 사람이 확인함:";
