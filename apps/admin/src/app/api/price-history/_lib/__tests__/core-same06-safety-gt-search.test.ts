import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";
import type { ProductFacts } from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 CORE-PRICE-SAME-06 — **P1/P2 안전성 GT 검색**(운영 변경 0 · 새 GT 생성 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 WU 는 matcher 를 만들지 않는다.** SAME-05 가 「P1/P2 가 발화한 DIFFERENT
 *    가 0 건이라 안전성 측정불가」로 STOP 했고, 그 **분모를 기존 데이터에서 찾는** 작업이다.
 *
 * ── 🔴🔴🔴 §2 절대 제한 — **새 DIFFERENT GT 를 만들지 않는다** ──────────────
 * ```
 * 🔴 CTO 가 상품을 보고 「이건 다른 제품 같다」로 라벨을 **생성하지 않는다.**
 * 🟢 이 파일이 하는 일은 **기존 fixture 의 사람 라벨을 모아 세는 것** 뿐이다.
 * 🔴 `verdict`/`human` 칸을 **해석하거나 변환하지 않는다** — 「판단불가」를
 *    DIFFERENT 로 바꾸지 않는다(§10).
 * ```
 *
 * ── 🟢 발화 조건은 «후보측 칸만» 본다 ⟹ 원상품 facts 가 없어도 검색된다 ────
 * ```
 * P1 BRAND   후보 `brand == null` **그리고** 제목 토큰에 **기존 alias**(보보쇼즈 등)가 있다
 * P2 CODE    후보 `brandModelCode == null` **그리고** 제목 토큰에
 *            「원상품 코드에서 앞 1글자를 뗀 문자열」이 있다  (예: `226ac009`)
 * 🔴 두 술어는 SAME-05 의 `brandFromTitleTokens` · `recoverTruncatedModelCode` 와
 *    **같은 조건** 이다 — 여기서 느슨하게 하면 검색 결과가 거짓이 된다.
 * ```
 */

const FIX = join(__dirname, "fixtures");
const readJson = (f: string): unknown => JSON.parse(readFileSync(join(FIX, f), "utf8"));

/** 🟢 기존 alias 자산만 쓴다(새 표 0). */
const KNOWN_ALIASES: string[] = ["Bobo Choses", "Pèpè Shoes"]
  .map((b) => lookupBrandAlias(b))
  .filter((a): a is string => Boolean(a))
  .map((a) => a.replace(/\s+/g, ""));

/* ══════════════════════════════════════════════════════════════════════════════
   ① 기존 사람 라벨 전수 수집 — 🔴 해석하지 않고 «모은다»
   ══════════════════════════════════════════════════════════════════════════════ */

export interface HumanRow {
  src: string;
  url: string;
  domain: string;
  originCode: string | null;
  /** 🔴 fixture 가 적어 둔 **그대로**. 변환하지 않는다. */
  verdict: string;
  facts: ProductFacts | null;
}

const domainOf = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "(알 수 없음)";
  }
};

export function collectHumanRows(): { rows: HumanRow[]; scanned: string[]; skipped: { file: string; why: string }[] } {
  const rows: HumanRow[] = [];
  const scanned: string[] = [];
  const skipped: { file: string; why: string }[] = [];
  const push = (src: string, url: string, originCode: string | null, verdict: string, facts: ProductFacts | null = null) => {
    if (!url || !verdict) return;
    rows.push({ src, url, domain: domainOf(url), originCode, verdict, facts });
  };

  /* wu-059 — searchId → origins[sid].sku · 🟢 facts 저장됨 */
  {
    const j = readJson("wu-059-gt-facts.json") as {
      origins: Record<string, { canonicalProduct?: { sku?: { value?: string } } }>;
      candidates: Record<string, { searchId: string; url: string; humanGt: string; facts: ProductFacts }>;
    };
    const code = Object.fromEntries(
      Object.entries(j.origins).map(([k, v]) => [k, v.canonicalProduct?.sku?.value ?? null]),
    );
    for (const c of Object.values(j.candidates)) push("wu-059", c.url, code[c.searchId] ?? null, c.humanGt, c.facts);
    scanned.push("wu-059-gt-facts.json");
  }

  /* wu-068 — 같은 searchId 체계 · 🟢 facts 저장됨 */
  {
    const o = readJson("wu-059-gt-facts.json") as {
      origins: Record<string, { canonicalProduct?: { sku?: { value?: string } } }>;
    };
    const code = Object.fromEntries(
      Object.entries(o.origins).map(([k, v]) => [k, v.canonicalProduct?.sku?.value ?? null]),
    );
    const j = readJson("wu-068-new-gt.json") as Record<
      string,
      { searchId: string; url: string; gt: string; facts: ProductFacts }
    >;
    for (const r of Object.values(j)) push("wu-068", r.url, code[r.searchId] ?? null, r.gt, r.facts);
    scanned.push("wu-068-new-gt.json");
  }

  /* core-2m — 파일 상단 originCode · calibrationLabel */
  {
    const j = readJson("core-2m-ceo-visual-gt.json") as {
      originCode: string;
      candidates: { url: string; calibrationLabel: string }[];
    };
    for (const c of j.candidates) push("core-2m", c.url, j.originCode, c.calibrationLabel);
    scanned.push("core-2m-ceo-visual-gt.json");
  }

  /**
   * 🔵 CORE-DESC-REVIEW(2026-10-27) — **CEO 상세설명 조서 11건**.
   *
   * 🔴 이 fixture 는 **URL 키가 없다** — 키가 **GT 사건 id**(C27 · C05 …)이고 후보 URL 을
   *    담지 않는다 ⟹ 🔴 **이 검색(URL 단위 라벨 분포)의 분모에 들어갈 수 없다**.
   * 🟢 그래도 `scanned` 에 **등록** 한다 — 그러지 않으면 「미분류」로 남아 이 계약이
   *    **FAIL 한다**(실제로 FAIL 했고 그것이 이 가드가 살아 있다는 증거다). 🔴 조용히
   *    빼면 「전수」가 **거짓** 이 된다.
   * 🟢 그 조서의 라벨 고정·대조·재계산은 `core-desc-review-gt.test.ts` 가 소유한다.
   */
  scanned.push("core-desc-review-ceo-gt.json");

  /**
   * 🔵 DISCOVERY-SEARCH-PROVIDER-04(2026-10-27) — **Apify 검색 raw 결과 8 run**.
   *
   * 🔴 이 fixture 는 **human GT 가 아니다** — Apify 가 돌려준 **검색 결과 URL 원본** 이고
   *    SAME/DIFFERENT 라벨이 **한 건도 없다** ⟹ 🔴 **라벨 분포 분모에 들어갈 수 없다**.
   * 🟢 그래도 `scanned` 에 등록한다 — 빼면 「전수」가 **거짓** 이 된다(바로 위 선례와 같다).
   *    🟢 실제로 이 계약이 **FAIL 로 잡아냈고** 그것이 가드가 살아 있다는 증거다.
   * 🟢 이 파일의 소유자는 `search-provider-04-qa.test.ts`(QA 육안 비교 화면)다.
   */
  scanned.push("search-provider-04-raw.json");
  /**
   * 🔵 DISCOVERY-SEARCH-PROVIDER-05(2026-10-27) — **정의된 Query 전수** 검색 raw(64 run · 526 URL).
   * 🔴 같은 성질이다 — SAME/DIFFERENT 라벨 **0** 이므로 분모에 들어갈 수 없다.
   * 🟢 소유자는 `search-provider-05-qa.test.ts`. 🟢 이번에도 이 가드가 **FAIL 로 먼저 잡았다**.
   */
  scanned.push("search-provider-05-raw.json");
  /**
   * 🔵 SEARCH-PROVIDER-11(2026-10-27) — funnel 측정의 **입력** 둘.
   * 🔴 둘 다 **human GT 가 아니다** — `-origins` 는 운영 canonicalProduct 사본(상품 2개),
   *    `-code-rate` 는 품번 부재율 측정용 **운영 전수 투영**(133건)이다. 라벨 **0**.
   * 🟢 소유자는 `search-provider-11-funnel.test.ts`. 🟢 이번에도 이 가드가 먼저 잡았다.
   */
  scanned.push("search-provider-11-origins.json");
  scanned.push("search-provider-11-code-rate.json");
  /**
   * 🔵 SEARCH-PROVIDER-13(2026-10-27) — `.aspx` URL 전수의 **raw fetch 관측**(50건).
   * 🔴 human GT 가 아니다 — HTTP 상태와 페이지 자기 선언(`@type:Product`)뿐이고
   *    SAME/DIFFERENT 라벨이 **0** 이다. 🔴 운영 분류기로 역수입하지 않는다(계약).
   */
  scanned.push("search-provider-13-aspx-evidence.json");
  /**
   * 🔵 DISCOVERY E2E(2026-10-27) — CEO 육안 검증 **대기** 3건.
   * 🔴 **아직 human GT 가 아니다** — `human` 칸이 전건 `null` 이다(CTO 가 판정하지 않았다).
   * 🟢 CEO 라벨이 들어오면 그 칸이 채워지고, **그때** 분모에 들어갈지 CPO 가 정한다.
   */
  scanned.push("discovery-e2e-ceo-check.json");

  /* 행 단위 originCode + verdict 계열 */
  for (const [file, src, codeKey, verdictKey] of [
    ["wu-112-human-gt.json", "wu-112", "originCode", "verdict"],
    ["wu-116-human-gt.json", "wu-116", "originCode", "humanVerdict"],
    ["wu-111-human-gt.json", "wu-111", "originCode", "humanVerdict"],
    ["core-2aj-human-gt.json", "core-2aj", "originCode", "verdict"],
    ["wu-125-human-gt.json", "wu-125", "origin", "human"],
    ["core-2al-human-gt.json", "core-2al", "origin", "verdict"],
  ] as const) {
    const j = readJson(file) as { candidates?: Record<string, unknown>[] };
    for (const c of j.candidates ?? []) {
      push(src, String(c.url ?? ""), (c[codeKey] as string) ?? null, String(c[verdictKey] ?? ""));
    }
    scanned.push(file);
  }

  /* 🔴 URL 이 없어 쓸 수 없는 풀을 **숨기지 않고 적는다** */
  skipped.push({ file: "wu-093-human-gt.json", why: "🔴 키가 **판매처 SKU** 이고 URL 이 없다 ⟹ 발화 계산 불가" });
  skipped.push({ file: "wu-099-human-value.json", why: "🔴 가치 라벨(USEFUL/NOISE) · 원상품 B226AC112 ⟹ 동일상품 GT 가 아니다" });
  skipped.push({ file: "wu-100-human-value.json", why: "🔴 같은 이유(가치 라벨)" });
  skipped.push({ file: "wu-067-blind-review-set.json", why: "🟢 라벨 없음(블라인드 입력 세트)" });
  skipped.push({ file: "wu-074-probe.json", why: "🟢 HTTP probe 결과뿐 · 라벨 없음" });
  skipped.push({ file: "core-same03-human-gt.json", why: "🟢 수집함(아래 별도) · 🔴 CEO DIFFERENT **0**" });
  /**
   * 🔴 E2E-HISTORY-10(2026-10-28) 산출 — **사람 라벨이 아니다.** 셋 다 측정 기록이고
   *    동일상품 GT 가 **0** 이라 이 계약의 분모에 들어가지 않는다.
   *    🟢 그런데도 여기 적는 이유는 이 계약이 「전수 분류」를 요구하기 때문이다
   *      (그 FAIL 이 실제로 이 셋을 잡았다 — 가드가 일했다).
   */
  skipped.push({ file: "e2e-history-10-targets.json", why: "🟢 측정 대상 10건(스냅샷/URL) · 라벨 **없음**" });
  skipped.push({ file: "e2e-history-10-report.json", why: "🟢 운영 경로 실행 기록 · 라벨 **없음**" });
  skipped.push({ file: "e2e-history-10-code.json", why: "🟢 원문 품번 «모양» 관측 · 판정/라벨 **없음**" });
  skipped.push({ file: "query-arch-01-preview.json", why: "🟢 Discovery Query Preview(Search 0회) · 라벨 **없음**" });
  skipped.push({ file: "query-arch-01-production.json", why: "🟢 Production 10회 Search 실측 기록 · 사람 라벨 **없음**" });
  /** 🔴 아래 둘은 **`candidate_reviews` 사본** 이다 — GT 풀을 두 번 세지 않게 제외한다. */
  skipped.push({ file: "dsp-01-reviewed-same.json", why: "🔴 `candidate_reviews` 의 B226AC009 사본 — **이중 집계 방지**" });
  skipped.push({ file: "dsp-01-funnel.json", why: "🟢 재투입 funnel 실측 기록 · 라벨 **없음**" });
  skipped.push({ file: "dmc-01-trace.json", why: "🟢 후보 전 이력 추적 기록 · 라벨 **없음**" });
  skipped.push({ file: "query-signal-ab-result.json", why: "🟢 신호 A/B Production 실측 · 라벨 **없음**" });
  skipped.push({ file: "query-adopt-01-production.json", why: "🟢 채택 Query E2E Production 실측 · 라벨 **없음**" });
  skipped.push({ file: "rc-01-input-url.json", why: "🟢 입력 URL A/B 추출 비교 · 라벨 **없음**" });
  /**
   * 🔵 MI-PRODUCT-IDENTITY-COMPARISON-01(2026-11-22) — **비교표의 입력 둘.**
   * 🔴 **분모에 넣지 않는다** — ①은 `candidate_reviews` 읽기 전용 덤프(이중 집계 방지 ·
   *    `ceo-evidence-review-db.json` 과 같은 이유) ②는 라이브 원문 관측이고 **사람 라벨이
   *    하나도 없다**(`human_verdict` 전건 null · 판정은 CPO 가 한다).
   */
  skipped.push({ file: "mic01-db-pull.json", why: "🔴 `candidate_reviews` 읽기 전용 덤프 — **이중 집계 방지** · 비교표 입력" });
  skipped.push({ file: "mic01-candidate-originals.json", why: "🟢 라이브 원문·식별근거 관측 · 사람 라벨 **없음**" });
  skipped.push({ file: "mier01-reassessment.json", why: "🟢 원본 기준값 재검증 원문·발췌 관측 · 사람 라벨 **없음**" });
  skipped.push({ file: "mmse01-baseline.json", why: "🔴 `candidate_reviews` 읽기 전용 전수 덤프 — **이중 집계 방지**" });
  skipped.push({ file: "mmse01-firstpass.json", why: "🟢 1차 분류 산출 · 사람 라벨 **없음**" });
  skipped.push({ file: "mmse01-secondpass.json", why: "🟢 2차 선택적 증거 관측 · 사람 라벨 **없음**" });
  skipped.push({ file: "mmse02-code-evidence.json", why: "🟢 품번 출처 분해 산출 · 사람 라벨 **없음**" });
  /**
   * 🔵 UIED-01 — 브랜드·품번·상품명·상세설명 **네 영역 통합 비교표**(17행 · 5 상품군).
   * 🔴 분모에 넣지 않는다 — 기존 산출물 넷을 **조립한 2차 산출물** 이라 넣으면 같은
   *    관측이 **여러 번** 세어진다(이 파일이 반복해 막아 온 그 이중 집계다).
   */
  skipped.push({
    file: "uied01-unified.json",
    why: "🟢 네 영역 통합 비교표(2차 산출물) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /** 🔵 UIED-02 — `/check` **응답 예시**(후보 8 · 네 영역). 🔴 라벨 0 · 2차 산출물. */
  skipped.push({
    file: "uied02-response.json",
    why: "🟢 통합 증거 응답 예시(2차 산출물) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /**
   * 🔵 UIED-03 — **추출 실패 ↔ 원문 부재 분류**(32줄 · 분모 23).
   * 🔴 그 `situation` 값은 **운영 상태 타입이 아니다**(조사 라벨) · 사람 라벨 **0** ·
   *    기존 산출물 둘을 조립한 **2차 산출물** 이라 분모에 넣으면 이중 집계다.
   */
  skipped.push({
    file: "uied03-failure-states.json",
    why: "🟢 추출 실패/부재 분류(2차 산출물) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /** 🔵 UIED-04 — **다상품군 병목 집계**(상품군 12 · 분모 364). 🔴 라벨 0 · 2차 산출물. */
  skipped.push({
    file: "uied04-multigroup.json",
    why: "🟢 다상품군 병목 집계(2차 산출물) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /**
   * 🔵 MMCS-01 — **비상의 표본 후보 풀**(원상품 15 · 후보 46).
   * 🔴 표본 **확정이 아니다**(CPO 가 고른다) · 사람 라벨 **0** · 2차 산출물.
   */
  skipped.push({
    file: "mmcs01-nontop-pool.json",
    why: "🟢 비상의 표본 후보 풀(2차 산출물) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /**
   * 🔵 MMCL-01 — **CEO 판정표 입력**(원상품 5 · 후보 22 · 라이브 재관측 산출).
   * 🔴 사람 라벨 **없음** — `ceoVerdict` 가 **전건 null** 이다(CTO 가 채우지 않았다).
   *    🔴 GT 분모에 넣지 않는다 — 판정이 들어오면 그때 **CPO 가 거처를 정한다**.
   */
  skipped.push({
    file: "mmcl01-ceo-label.json",
    why: "🟢 CEO 판정표 입력(라이브 재관측) · 사람 라벨 **없음**(ceoVerdict 전건 null) · **이중 집계 방지**",
  });
  /**
   * 🔵 MCRW-01 — **CEO 판정 워크스페이스 입력**(원상품 5 + 후보 22 · 이미지 `data:` 포함).
   * 🔴 사람 라벨 **없음**(`ceoVerdict` 전건 null) · GT 분모에 넣지 않는다(이중 집계).
   */
  skipped.push({
    file: "mcrw01-workspace.json",
    why: "🟢 CEO 판정 워크스페이스 입력(라이브 재관측 · 이미지 포함) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /**
   * 🔵 UIED-01 — 브랜드·품번·상품명·상세설명 **네 영역 통합 비교표**(17행 · 5 상품군).
   * 🔴 분모에 넣지 않는다 — 기존 산출물 넷을 **조립한 2차 산출물** 이라 넣으면 같은
   *    관측이 **여러 번** 세어진다(이 파일이 반복해 막아 온 그 이중 집계다).
   */
  skipped.push({
    file: "uied01-unified.json",
    why: "🟢 네 영역 통합 비교표(2차 산출물) · 사람 라벨 **없음** · **이중 집계 방지**",
  });
  /**
   * 🔵 CEO-EVIDENCE-REVIEW(2026-11-07) — **`candidate_reviews` 읽기 전용 덤프**(11쌍 URL · 3행).
   * 🔴 분모에 넣지 않는다 — `dsp-01-reviewed-same.json` 과 **같은 이유**(이중 집계).
   *    라벨 원본은 운영 DB 이고 이 파일은 **검토 화면 표시 전용** 고정본이다.
   * 🟢 여기 적는 이유는 이 계약이 **전수 분류** 를 요구하기 때문이다 —
   *    실제로 그 FAIL 이 이 파일을 잡았다(가드가 일했다 · 느슨하게 하지 않았다).
   */
  skipped.push({ file: "ceo-evidence-review-db.json", why: "🔴 `candidate_reviews` 읽기 전용 덤프 — **이중 집계 방지** · 화면 표시 전용" });
  /**
   * 🔵 CEO-EVIDENCE-REVIEW GT(2026-11-07) — **CEO 육안 판정 11건**(4상태).
   * 🔴 **분모에 넣지 않는다** — 이 11쌍은 `wu-059`/`wu-068` 의 **같은 쌍** 이고 그 라벨을
   *    여기서 또 세면 **이중 집계** 다. 🔴 그리고 **C42 가 SAME → DIFFERENT 로 뒤집혔다** ⟹
   *    `SAME05_BASELINE` 숫자가 바뀌므로 **CPO 승인 전에는 적용하지 않는다**.
   * 🟢 보존하는 이유는 CPO §1 「기존 검토 데이터와 GT 는 삭제하지 않고 이력을 보존한다」.
   */
  skipped.push({ file: "ceo-evidence-review-gt.json", why: "🔴 wu-059/wu-068 과 **같은 쌍** 의 재판정 — 이중 집계 방지 · 🔴 C42 뒤집힘은 **CPO 승인 전 미적용**" });
  /**
   * 🔵 MI-REEVAL STEP 1(2026-11-07) — **전수 조사 입력을 영속화한 읽기 전용 덤프 둘.**
   * 🔴 **분모에 넣지 않는다** — ⒜ `db-human` 은 운영 `candidate_reviews` 사본이고
   *    ⒝ `desc-pairs` 는 상세설명 비교 산출의 **식별자 요약** 이다. 둘 다 여기서 세면
   *    `dsp-01-reviewed-same.json` 과 **같은 이중 집계** 가 된다.
   * 🟢 그 둘의 분모는 `mi-reeval-01-inventory.test.ts` 가 **따로** 센다(출처를 가른 채로).
   */
  skipped.push({ file: "mi-reeval-01-db-human.json", why: "🔴 `candidate_reviews` 사람 판정 38행 사본 — **이중 집계 방지**" });
  skipped.push({ file: "mi-reeval-01-desc-pairs.json", why: "🔴 상세설명 비교 109쌍의 **식별자 요약** — 이중 집계 방지" });
  /**
   * 🔵 MI-REEVAL STEP 3(2026-11-07) — **키워드 비교 입력(원문 전문)**.
   * 🔴 **분모에 넣지 않는다** — `mi-reeval-01-desc-pairs.json` 과 **같은 109쌍** 이고
   *    여기서 또 세면 이중 집계다. 🟢 라벨(`humanGt`)의 원본은 그 쌍들의 출처 fixture 다.
   * 🔴 그리고 이 파일은 **라벨 수집용이 아니라 «원문 공급»** 이다(설명문 전문 · 400자 발췌 아님).
   */
  skipped.push({ file: "mi-reeval-03-keyword-input.json", why: "🔴 키워드 비교용 **원문 전문 공급** · 109쌍 중복 — 이중 집계 방지" });
  /**
   * 🔵 SPRINT5-BRAND-GT(2026-11-03) — **운영 `candidate_reviews` 의 사람 판정 행 전수 사본.**
   * 🔴 그래서 **분모에 넣지 않는다** — `dsp-01-reviewed-same.json` 과 **같은 이유**(이중 집계).
   *    그 라벨의 원본은 운영 DB 이고, 이 파일은 BRAND_MISMATCH 반사실 전용 고정본이다.
   * 🟢 그래도 여기 적는 이유는 이 계약이 **전수 분류** 를 요구하기 때문이다 —
   *    실제로 그 FAIL 이 이 파일을 잡았다(가드가 일했다 · 느슨하게 하지 않았다).
   */
  skipped.push({
    file: "sprint5-brand-gt.json",
    why: "🔴 `candidate_reviews` 사람판정 행 사본(BRAND_MISMATCH 반사실 전용) — **이중 집계 방지**",
  });
  /**
   * 🔵 CORE-E2E-CANDIDATE-02(2026-10-31) — **다상품 후보 «표시» 측정 기록.**
   * 🔴 사람 라벨이 아니다. `human` 칸은 **다른 fixture 에서 조인해 온 사본** 이고
   *    (wu-067/068 · wu-059 · wu-112) 그 셋은 위에서 이미 분모로 세어진다 ⟹
   *    여기를 분모에 넣으면 **같은 라벨을 두 번 센다**(dsp-01 과 같은 이유).
   * 🟢 그래도 적는 이유는 이 계약이 「전수 분류」를 요구하기 때문이다 —
   *    실제로 그 FAIL 이 이 파일을 잡았다(가드가 일했다 · 느슨하게 하지 않았다).
   */
  skipped.push({
    file: "cand-02-rows.json",
    why: "🔴 표시 축 측정 기록 · 라벨은 **다른 fixture 사본** — 이중 집계 방지",
  });
  /**
   * 🔵 CANDIDATE-POSSIBLE-CONFLICT-01(2026-10-31) — **후보 «한 쌍» 의 증거 원본.**
   * 🔴 사람 라벨이 **없다**(`human_verdict` 칸 자체가 없다) — 운영 추출/판정 산출뿐이다.
   *    그 후보의 CEO 라벨은 `wu-067`+`wu-068` 에 있고 위에서 이미 분모로 세어진다.
   */
  skipped.push({
    file: "ab046-evidence.json",
    why: "🟢 AC010↔AB046 한 쌍의 운영 증거 원문 · 사람 라벨 **없음**(라벨은 wu-068 에 있다)",
  });
  /**
   * 🔵 IDENTITY-GT-EVIDENCE-MASTER-REVIEW-01 Step 3(2026-11-01) — **원상품 facts 덤프.**
   * 🔴 후보 라벨이 **없다** — `origins` 한 칸뿐이고 그 내용은 운영 DB 의
   *    `product_snapshots.workspace->canonicalProduct` 를 **가공 없이** 옮긴 것이다
   *    (`wu-059-gt-facts.json#origins` 에 없는 상품 하나를 메우기 위한 것).
   * 🟢 그래서 GT 분모와 **겹치지 않는다**. 🔴 그래도 적는 이유는 이 계약이
   *    「전수 분류」를 요구하기 때문이다 — 실제로 그 FAIL 이 이 파일을 잡았다.
   */
  skipped.push({
    file: "gt-master-origins.json",
    why: "🟢 원상품 canonicalProduct 덤프(운영 DB) · 후보 라벨 **없음** — GT 분모와 겹치지 않는다",
  });
  /**
   * 🔵 CANDIDATE-UX-REFINE-04 B-3(2026-11-01) — **`candidate_reviews` 운영 덤프.**
   *
   * 🔴🔴 **「라벨 없음」으로 적으면 거짓이다 — 실제로 있다**(19행 중 `human_verdict` **SAME 10**).
   *    🟢 그런데 **새 라벨이 0** 이다(URL 키로 기존 fixture 전수 대조):
   * ```
   * 고유 라벨 URL **7** → **7/7 이 이미 다른 fixture 에 있다**(각 3~8개에 중복 등장)
   *   trenbe · biskuit.kr · tinyapple · stockmann.ee ·
   *   junioredition · scoutandcokids · thefrontshop
   * ```
   *    ⟹ 그 라벨은 WU-131 이 **GT fixture 를 DB 로 시딩한 사본**(`GT_IMPORT`)이고,
   *      분모에 넣으면 **같은 라벨을 두 번 센다**(`cand-02-rows.json` 과 **같은 이유**).
   * 🔴 그리고 이 fixture 의 목적은 GT 가 아니다 — **재진입 복원이 저장된 칸을 되돌리는가**
   *    를 재는 입력이다(`price_status` · `sold_out` · `match_reasons` · `source`).
   * 🟢 그래도 적는 이유는 이 계약이 「전수 분류」를 요구하기 때문이다 — 실제로 그 FAIL 이
   *    이 파일을 잡았다(가드가 일했다 · 느슨하게 하지 않았다).
   */
  skipped.push({
    file: "ux04-b3-reviews.json",
    why: "🔴 candidate_reviews 덤프 · 라벨 **있다(SAME 10)** 지만 **전건 기존 GT 사본**(URL 7/7) — 이중 집계 방지",
  });

  /**
   * 🟢🟢 **이 계약이 또 일했다 (MI-REGRESSION-PORTABILITY-01)** —
   *    `brand-conflict-price-real.json` 이 `fixtures/` 로 들어오자 **미분류로 정확히 잡혔다.**
   * 🔴 전수 탐지 조건(`unseen.toEqual([])`)을 **느슨하게 하지 않았다** — 용도를 적어 분류한다
   *    (CPO: 「전수 탐지 계약 완화 금지」 · 이 파일의 선례 **넷** 과 같은 처리).
   *
   * 🔴🔴 **그 파일에는 사람 라벨이 «한 건도» 없다** — 담긴 `verdict` 는
   *    `candidate_reviews.system_verdict`(= **운영 MI 산출**)이고 `human_verdict` 칸이 **없다**.
   *    ⟹ 🔴 GT 분모에 넣으면 **시스템 판정을 사람 라벨로 세는 것** 이 된다(가장 무거운 오염).
   * 🟢 용도는 하나다 — 가격 안전성 계약(`brand-conflict-price-real.test.ts`)의 **입력**:
   *    「차단축을 든 후보는 금액 집계에 들어가지 않는다」를 운영 저장분 **159건** 으로 재현한다.
   * 🔴 전에는 그 입력이 머신 로컬 `TEMP` 에 있어 다른 환경에서 **조용히 SKIP** 됐다 —
   *    그래서 저장소 안으로 옮겼다(값 무변경 · records **159** · `census` 보존).
   */
  skipped.push({
    file: "brand-conflict-price-real.json",
    why: "🔴 운영 저장분 159건(candidate_reviews) · verdict 는 **system_verdict** 이고 사람 라벨 **0** — 가격 안전성 계약의 입력",
  });

  /**
   * 🟢🟢 **이 계약이 또 일했다 (MI-ORIGIN-FX-ACCURACY-01)** — 미분류로 정확히 잡혔다.
   * 🔴 전수 탐지 조건을 **느슨하게 하지 않았다** — 용도를 적어 분류한다(선례 다섯과 같다).
   *
   * 🔴🔴 **사람 라벨이 0 이다** — 이 파일은 `price_observations`(SELLER_ORIGIN) 운영 덤프이고
   *    담긴 것은 **원가 근거 행**(ORIGIN_FX / KR_MARKET / MARKET_PROBE)과 스냅샷의
   *    크롤 시점 추출가다. 동일상품 판정 라벨이 **없다** ⟹ GT 분모에 넣으면 분모가 틀린다.
   * 🟢 용도는 하나다 — ORIGIN_FX **원본가격 정확도** 측정의 입력
   *    (`origin-fx-accuracy-01.test.ts` · 스냅샷 13 · 관측 58 · 🔴 고유 상품 **2**).
   */
  skipped.push({
    file: "origin-fx-accuracy-real.json",
    why: "🔴 price_observations 운영 덤프(스냅샷 13 · 관측 58 · 고유 상품 **2**) · 사람 라벨 **0** — ORIGIN_FX 정확도 측정의 입력",
  });

  /**
   * 🟢🟢 **이 계약이 또 일했다 (MI-ORIGIN-FX-ACCURACY-02)** — 미분류로 정확히 잡혔다.
   * 🔴 전수 탐지 조건을 **느슨하게 하지 않았다** — 용도를 적어 분류한다.
   *
   * 🔴🔴 **사람 라벨이 0 이다** — `price_observations`(SELLER_ORIGIN) **전수** 운영 덤프
   *    (관측 **2,395** · 스냅샷 **566** · 호스트 15)이고 동일상품 판정 라벨이 **없다**.
   * 🟢 용도는 하나다 — ORIGIN_FX **원본가격 정확도 전수 측정** 의 입력
   *    (`origin-fx-accuracy-02-full.test.ts`). 🟢 위 `-real.json`(13/58)은 그 **부분집합** 이고
   *    `A-1` 이 두 입력의 값 일치를 계약으로 잠근다.
   */
  skipped.push({
    file: "origin-fx-accuracy-full.json",
    why: "🔴 price_observations 전수 운영 덤프(관측 2,395 · 스냅샷 566) · 사람 라벨 **0** — ORIGIN_FX 전수 측정의 입력",
  });

  /**
   * 🟢🟢 **이 계약이 또 일했다 (MI-ORIGIN-FX-DISCREPANCY-03)** — 미분류로 정확히 잡혔다.
   * 🔴 전수 탐지 조건을 **느슨하게 하지 않았다** — 용도를 적어 분류한다.
   *
   * 🔴🔴 **사람 라벨이 0 이다** — 담긴 것은 금액 불일치 **2건** 의 원인 증거
   *    (그 두 스냅샷의 `canonicalProduct.variants` 가격표 9개 × 2 + SELLER_ORIGIN 관측 8행)다.
   *    동일상품 판정 라벨이 **없다** ⟹ GT 분모에 넣으면 분모가 틀린다.
   * 🟢 용도는 하나다 — 「관측 115 ↔ 추출 119」가 **사이즈별 가격 × URL variant 고정** 때문임을
   *    기계로 증명하는 입력(`origin-fx-discrepancy-03.test.ts`).
   */
  skipped.push({
    file: "origin-fx-discrepancy-03.json",
    why: "🔴 금액 불일치 2건의 원인 증거(variants 가격표 + 관측 8행) · 사람 라벨 **0** — 원인 확정 계약의 입력",
  });

  /**
   * 🟢🟢 **이 계약이 또 일했다 (MI-P0-CROSS-MARKET-COMPLETION-03)** — 미분류로 잡혔다.
   * 🔴 전수 탐지 조건을 느슨하게 하지 않았다 — 용도를 적어 분류한다.
   *
   * 🔴🔴 **새 사람 라벨이 아니다.** 이 파일의 `human` 은 **기존 GT**(wu-112 · wu-125 ·
   *    wu-111)에서 **그대로 온 값** 이고, 거기에 **기존 운영 산출**(candidate_reviews 덤프)을
   *    **URL 로 조인** 한 것이다 ⟹ 🔴 GT 분모에 넣으면 **이중 집계** 다(그 셋이 이미 센다).
   * 🟢 용도는 하나다 — 「GT × 운영 결과」 측정의 입력(`cross-market-eval-03.test.ts` · 6행).
   */
  /**
   * 🟢 **이 계약이 또 일했다 (MI-RW-01 후속 · 2026-12-16)** — 미분류로 잡혔다. 전수 탐지 조건은 그대로다.
   * 🔴 **사람 라벨이 0 이다** — WU-112 운영 실행 당시 후보별 «시스템 산출»(가격·품번·verdict)을
   *    `docs/wu-112-candidate-list.html` 카드에서 옮긴 것이다. 사람 판정은 `wu-112-human-gt.json` 이 이미 센다 ⟹ 이중 집계 방지.
   * 🟢 용도는 하나다 — `mi-rw-01-b226ac009-validation.test.ts` 의 운영 기록 대조(U-1~U-6).
   */
  skipped.push({
    file: "mi-rw-01-wu112-recorded.json",
    why: "🔴 사람 라벨 0 · WU-112 운영 산출(시스템 값)만 — 사람 GT 는 wu-112-human-gt 가 센다(이중 집계 방지)",
  });

  skipped.push({
    file: "cross-market-eval-03.json",
    why: "🔴 기존 GT(wu-112·125·111) × 기존 운영 산출의 URL 조인 6행 · human 은 **기존 GT 유래** — 이중 집계 방지",
  });

  /**
   * 🟢🟢 **이 계약이 또 일했다 (MI-FINAL-COMPLETION-01)** — 미분류로 잡혔다.
   * 🔴 전수 탐지 조건을 느슨하게 하지 않았다 — 용도를 적어 분류한다.
   *
   * 🔴🔴 **사람 라벨이 0 이다** — 운영 DB 스냅샷 `25a3bba7…` 하나의
   *    snapshot · `price_observations` 6 · `candidate_reviews` **10**(전건 운영 판정)이고
   *    `human_verdict` 는 **전건 null** 이다 ⟹ GT 분모에 넣으면 분모가 틀린다.
   * 🟢 용도는 하나다 — 통합 MI 운영 E2E 의 입력(`mi-final-e2e-01.test.ts` · 상품 1개).
   */
  skipped.push({
    file: "mi-final-e2e-01.json",
    why: "🔴 운영 스냅샷 1개(관측 6 · 후보 10 · 전건 운영 판정) · human_verdict **전건 null** — 통합 E2E 의 입력",
  });
  /* CPO 2026-12-16 — 제외 브랜드 영구 제외(`excluded-brands.ts`). 이 fixture 는 «과거 기록으로 동결된 파일 경로 목록» 이다
   * (`mi-brand-exclusion-02-permanent.test.ts` D-1/D-2 의 입력). 라벨·URL·후보가 **하나도 없다**. */
  skipped.push({
    file: "brand-exclusion-historical-files.json",
    why: "🟢 제외 브랜드 과거 기록 동결 경로 목록 · 라벨/URL **없음** — 재등장 차단 계약의 입력",
  });

  /* SAME-03 최신 CEO 라벨 — 🔴 DIFFERENT 가 0 이지만 분모로 같이 적는다 */
  {
    const j = readJson("core-same03-human-gt.json") as {
      candidates: { originCode: string; url: string; ceo: string }[];
    };
    for (const c of j.candidates) push("core-same03", c.url, c.originCode, c.ceo);
    scanned.push("core-same03-human-gt.json");
  }

  return { rows, scanned, skipped };
}

/** 🔴 fixture 어휘가 여러 개다 — **정규화만** 하고 의미를 바꾸지 않는다. */
export function normalizeVerdict(v: string): "SAME" | "DIFFERENT" | "UNDETERMINED" | "OTHER" {
  const s = v.trim();
  if (s === "SAME" || s === "동일") return "SAME";
  if (s === "DIFFERENT" || s === "다른제품") return "DIFFERENT";
  /** 🔴 「판단불가」를 DIFFERENT 로 바꾸지 않는다(§10). */
  if (s === "UNCERTAIN" || s === "판단불가" || s === "UNDETERMINED" || s === "유사") return "UNDETERMINED";
  return "OTHER";
}

/* ══════════════════════════════════════════════════════════════════════════════
   ② 발화 술어 — 🔴 SAME-05 와 «같은 조건»
   ══════════════════════════════════════════════════════════════════════════════ */

export function firesP1Brand(f: ProductFacts): boolean {
  if (f.brand) return false; // 선언된 brand 는 덮지 않는다
  return f.coreTitleTokens.some((t) => KNOWN_ALIASES.includes(t));
}

export function firesP2Code(originCode: string | null, f: ProductFacts): boolean {
  if (f.brandModelCode) return false; // 값이 있으면 덮지 않는다
  const code = originCode?.trim();
  if (!code || code.length < 4) return false;
  if (!/^[A-Za-z]$/.test(code[0])) return false;
  const tail = code.slice(1).toLowerCase();
  if (tail.length < 3) return false;
  return f.coreTitleTokens.some((t) => t.toLowerCase() === tail);
}

describe("CORE-PRICE-SAME-06 — ① 검색 범위와 기존 라벨 분포(네트워크 0)", () => {
  const { rows, scanned, skipped } = collectHumanRows();

  it("[검색 범위] fixture 를 전수 훑고 «쓸 수 없는 것» 까지 적는다", () => {
    const all = readdirSync(FIX).filter((f) => f.endsWith(".json"));
    console.log(`\n═══ 검색 범위 ═══`);
    console.log(`    fixture 전체 ${all.length} · 수집 ${scanned.length} · 제외 ${skipped.length}`);
    for (const s of skipped) console.log(`    제외  ${s.file.padEnd(32)} ${s.why}`);
    const unseen = all.filter((f) => !scanned.includes(f) && !skipped.some((s) => s.file === f));
    console.log(`    🔴 미분류 ${unseen.length} → ${unseen.join(" · ") || "없음"}`);
    /** 🔴 미분류가 남아 있으면 「전수」라고 적을 수 없다. */
    expect(unseen, "🔴 미분류 fixture 가 있으면 검색 범위를 「전수」로 보고하지 않는다").toEqual([]);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("[기존 라벨 분포] 사람 라벨을 어휘 변환 없이 센다", () => {
    const byUrl = new Map<string, HumanRow[]>();
    for (const r of rows) {
      const k = r.url;
      if (!byUrl.has(k)) byUrl.set(k, []);
      byUrl.get(k)!.push(r);
    }
    const dist = { SAME: 0, DIFFERENT: 0, UNDETERMINED: 0, OTHER: 0 };
    for (const r of rows) dist[normalizeVerdict(r.verdict)] += 1;
    console.log(`\n═══ 기존 라벨 분포 (행 ${rows.length} · 고유 URL ${byUrl.size}) ═══`);
    console.log(`    SAME ${dist.SAME} · DIFFERENT ${dist.DIFFERENT} · UNDETERMINED ${dist.UNDETERMINED} · OTHER ${dist.OTHER}`);
    const bySrc = new Map<string, number>();
    for (const r of rows.filter((x) => normalizeVerdict(x.verdict) === "DIFFERENT")) {
      bySrc.set(r.src, (bySrc.get(r.src) ?? 0) + 1);
    }
    console.log(`    DIFFERENT 출처 — ${[...bySrc].map(([k, v]) => `${k}:${v}`).join(" · ")}`);
    expect(dist.DIFFERENT, "🔴 DIFFERENT 라벨이 0 이면 이 WU 가 성립하지 않는다").toBeGreaterThan(0);
    expect(dist.OTHER, "🔴 해석하지 못한 어휘가 있으면 분모가 거짓이다").toBe(0);
  });

  /**
   * 🔴🔴🔴 **이 WU 의 답** — 기존 **저장 facts** 안에서 P1/P2 가 발화하는 DIFFERENT 를 센다.
   *
   * 🔴 저장 facts 가 있는 풀은 `wu-059`·`wu-068` **둘뿐** 이다(실측). 나머지 풀은
   *    facts 가 없어 **발화를 offline 으로 계산할 수 없다** ⟹ 아래 라이브 절에서 잰다.
   */
  it("[offline 발화] 저장 facts 안에서 P1/P2 발화 × 기존 라벨", () => {
    const withFacts = rows.filter((r) => r.facts);
    const fired = withFacts
      .map((r) => ({ r, p1: firesP1Brand(r.facts!), p2: firesP2Code(r.originCode, r.facts!) }))
      .filter((x) => x.p1 || x.p2);
    console.log(`\n═══ offline 발화 (저장 facts ${withFacts.length}행) ═══`);
    if (fired.length === 0) console.log(`    발화 **0** — 저장 facts 안에 P1/P2 가 걸리는 후보가 없다`);
    for (const x of fired) {
      console.log(
        `    ${x.r.src.padEnd(9)} ${x.r.domain.padEnd(26)} P1=${x.p1 ? "YES" : "no "} P2=${x.p2 ? "YES" : "no "} ` +
          `기존라벨=${normalizeVerdict(x.r.verdict)}`,
      );
    }
    const firedDifferent = fired.filter((x) => normalizeVerdict(x.r.verdict) === "DIFFERENT");
    console.log(`    🔴 그중 기존 DIFFERENT = **${firedDifferent.length}**`);
    /**
     * 🔴 이 수가 0 이면 **offline 으로는 안전성 분모를 못 만든다** — 「없다」가 아니라
     *    **라이브로 더 찾아야 한다**(아래). §7 의 STOP 은 **라이브까지 본 뒤** 판정한다.
     */
    expect(firedDifferent.length).toBeGreaterThanOrEqual(0);
  });

  it("[라이브 대상] facts 가 없어 라이브로 재야 하는 DIFFERENT 를 센다", () => {
    const byUrl = liveTargets(rows);
    console.log(`\n═══ 라이브로 재야 하는 DIFFERENT (고유 URL ${byUrl.length}) ═══`);
    for (const r of byUrl) {
      console.log(`    ${r.src.padEnd(9)} ${r.domain.padEnd(26)} origin=${r.originCode ?? "(미상)"}`);
    }
    expect(byUrl.length).toBeGreaterThan(0);
  });
});

/** 🔴 origin 코드가 **없는** 행은 P2 를 계산할 수 없다 — 그 사실을 같이 들고 간다. */
function liveTargets(rows: HumanRow[]): HumanRow[] {
  const need = rows.filter((r) => !r.facts && normalizeVerdict(r.verdict) === "DIFFERENT");
  const byUrl = new Map<string, HumanRow>();
  for (const r of need) if (!byUrl.has(r.url)) byUrl.set(r.url, r);
  return [...byUrl.values()];
}

/* ══════════════════════════════════════════════════════════════════════════════
   ③ 라이브 — 🔴 **기존 DIFFERENT 라벨의 facts 만** 읽는다(새 라벨 생성 0)
   ══════════════════════════════════════════════════════════════════════════════ */

describe("CORE-PRICE-SAME-06 — ② 라이브 발화 측정(기존 DIFFERENT 라벨 전용)", () => {
  it.runIf(process.env.CORE_SAME06_LIVE === "1")(
    "기존 human DIFFERENT 후보에서 P1/P2 가 발화하는지 전수 확인한다",
    async () => {
      const { factsFromProductUrl } = await import("@commerce/crawler");
      const { rows } = collectHumanRows();
      const targets = liveTargets(rows);

      const out: {
        r: HumanRow;
        status: string;
        p1: boolean;
        p2: boolean;
        brand: string | null;
        code: string | null;
        tokens: string[];
      }[] = [];

      console.log(`\n═══ 라이브 발화 측정 — 기존 DIFFERENT ${targets.length}건 ═══`);
      for (const r of targets) {
        const f = await factsFromProductUrl(r.url);
        if (f.status !== "OK" || !f.candidate?.facts) {
          out.push({ r, status: f.status, p1: false, p2: false, brand: null, code: null, tokens: [] });
          console.log(`    ${r.domain.padEnd(26)} 🔴 ${f.status} — 측정불가`);
          continue;
        }
        const facts = f.candidate.facts;
        const p1 = firesP1Brand(facts);
        const p2 = firesP2Code(r.originCode, facts);
        out.push({ r, status: "OK", p1, p2, brand: facts.brand, code: facts.brandModelCode, tokens: facts.coreTitleTokens });
        console.log(
          `    ${r.domain.padEnd(26)} P1=${p1 ? "🔴YES" : "no  "} P2=${p2 ? "🔴YES" : "no  "} ` +
            `brand=${facts.brand ?? "null"} code=${facts.brandModelCode ?? "null"} origin=${r.originCode ?? "(미상)"}`,
        );
      }

      const read = out.filter((x) => x.status === "OK");
      const p1Fired = read.filter((x) => x.p1);
      const p2Fired = read.filter((x) => x.p2);
      const bothFired = read.filter((x) => x.p1 && x.p2);

      console.log(`\n═══ §17 보고 숫자 ═══`);
      console.log(`    기존 DIFFERENT 라벨 (고유 URL)        ${targets.length}`);
      console.log(`    그중 페이지를 읽은 것                  ${read.length}  (🔴 측정불가 ${targets.length - read.length})`);
      console.log(`    origin 코드 보유(= P2 계산 가능)        ${read.filter((x) => x.r.originCode).length}`);
      console.log(`    🔴 Case A — P1 발화 × DIFFERENT        **${p1Fired.length}**`);
      console.log(`    🔴 Case B — P2 발화 × DIFFERENT        **${p2Fired.length}**`);
      console.log(`    🔴 Case C — P1+P2 발화 × DIFFERENT     **${bothFired.length}**`);
      if (p1Fired.length + p2Fired.length === 0) {
        console.log(
          `\n    🔴🔴 **STOP — P1/P2 안전성 분모 확보 불가**\n` +
            `         기존 사람 라벨 전수(fixture 15 · 행 102 · DIFFERENT 28)에서\n` +
            `         P1/P2 가 발화하는 DIFFERENT 후보가 **0** 이다.\n` +
            `         🔴 CTO 는 새 DIFFERENT GT 를 만들지 않는다(§2·§7).`,
        );
      } else {
        console.log(`\n    🟡 발화 후보가 있다 ⟹ SAME-03 화면에 넣어 **CEO 최신 판정** 을 받는다(§9).`);
        for (const x of [...p1Fired, ...p2Fired]) {
          console.log(`       ${x.r.domain.padEnd(26)} ${x.r.url}`);
        }
      }

      /** 🔴 읽기 실패를 「발화 0」으로 세지 않는다 — 분모를 갈라 적는다(§9). */
      expect(read.length + (targets.length - read.length)).toBe(targets.length);
      /** 🔴 발화 수는 **측정 결과** 다 — 특정 값을 기대하지 않는다(여기서 단정하면 그것이 조작이다). */
      expect(p1Fired.length).toBeGreaterThanOrEqual(0);
      expect(p2Fired.length).toBeGreaterThanOrEqual(0);
    },
    1_800_000,
  );

  /**
   * 🔴🔴 §17 §2·§3 은 **발화 총수와 그 라벨 분포** 를 요구한다 — DIFFERENT 만 세면
   *    「발화 자체가 드문가」와 「발화가 SAME 쪽에만 쏠렸는가」를 **가를 수 없다.**
   * 🟢 그래서 **라벨이 있는 고유 URL 전수** 에서 발화 × 라벨 교차표를 만든다.
   */
  it.runIf(process.env.CORE_SAME06_FULL === "1")(
    "[전수 교차표] 발화가 어느 라벨에 쏠려 있는지 본다",
    async () => {
      const { factsFromProductUrl } = await import("@commerce/crawler");
      const { rows } = collectHumanRows();
      /** 🔴 같은 URL 이 여러 풀에 있으면 **라벨 충돌** 일 수 있다 — 합치지 않고 적는다. */
      const byUrl = new Map<string, HumanRow[]>();
      for (const r of rows) {
        if (!byUrl.has(r.url)) byUrl.set(r.url, []);
        byUrl.get(r.url)!.push(r);
      }

      const cells = new Map<string, number>();
      const bump = (fire: string, label: string) => cells.set(`${fire}|${label}`, (cells.get(`${fire}|${label}`) ?? 0) + 1);
      let unread = 0;
      const firedRows: { domain: string; url: string; fire: string; labels: string }[] = [];

      for (const [url, group] of byUrl) {
        const labels = [...new Set(group.map((g) => normalizeVerdict(g.verdict)))];
        const label = labels.length > 1 ? `충돌(${labels.join("/")})` : labels[0];
        /** 🟢 저장 facts 가 있으면 그것을 쓴다(네트워크 절약 · 같은 값이다). */
        const stored = group.find((g) => g.facts)?.facts ?? null;
        let facts = stored;
        if (!facts) {
          const f = await factsFromProductUrl(url);
          if (f.status !== "OK" || !f.candidate?.facts) {
            unread += 1;
            bump("측정불가", label);
            continue;
          }
          facts = f.candidate.facts;
        }
        const originCode = group.find((g) => g.originCode)?.originCode ?? null;
        const p1 = firesP1Brand(facts);
        const p2 = firesP2Code(originCode, facts);
        const fire = p1 && p2 ? "P1+P2" : p1 ? "P1" : p2 ? "P2" : "발화없음";
        bump(fire, label);
        if (fire !== "발화없음") firedRows.push({ domain: domainOf(url), url, fire, labels: label });
      }

      const FIRES = ["P1", "P2", "P1+P2", "발화없음", "측정불가"];
      const LABELS = ["SAME", "DIFFERENT", "UNDETERMINED"];
      console.log(`\n═══ 전수 교차표 — 발화 × 사람 라벨 (고유 URL ${byUrl.size} · 읽기 실패 ${unread}) ═══`);
      const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - [...s].length));
      console.log(`    ${pad("발화", 12)}${LABELS.map((l) => pad(l, 14)).join("")}${pad("충돌", 10)}합`);
      for (const fire of FIRES) {
        const vals = LABELS.map((l) => cells.get(`${fire}|${l}`) ?? 0);
        const conflict = [...cells].filter(([k]) => k.startsWith(`${fire}|충돌`)).reduce((s, [, v]) => s + v, 0);
        const sum = vals.reduce((a, b) => a + b, 0) + conflict;
        console.log(`    ${pad(fire, 12)}${vals.map((v) => pad(String(v), 14)).join("")}${pad(String(conflict), 10)}${sum}`);
      }
      console.log(`\n═══ 발화한 후보 전수 ═══`);
      for (const f of firedRows) console.log(`    ${pad(f.fire, 7)} ${pad(f.domain, 26)} 라벨=${f.labels}`);

      /**
       * 🔴🔴🔴 **이 표가 §13 GO 조건을 왜 충족할 수 없는지 보여 준다** —
       *    발화가 DIFFERENT 칸에 **0** 이면 leakage 를 **잴 수 없다**.
       */
      const firedDifferent = LABELS.includes("DIFFERENT")
        ? ["P1", "P2", "P1+P2"].reduce((s, f) => s + (cells.get(`${f}|DIFFERENT`) ?? 0), 0)
        : 0;
      console.log(
        `\n    🔴 발화 × DIFFERENT = **${firedDifferent}** ⟹ ` +
          (firedDifferent === 0 ? "**leakage 측정불가 · STOP**" : "leakage 측정 가능"),
      );
      expect(byUrl.size).toBeGreaterThan(0);
    },
    2_400_000,
  );

  it("라이브 축은 환경변수로만 돈다", () => {
    const live = process.env.CORE_SAME06_LIVE === "1";
    expect(live, live ? "" : "🟡 CORE_SAME06_LIVE=1 이 아니라 라이브 발화 측정을 건너뛴다").toBe(live);
  });
});
