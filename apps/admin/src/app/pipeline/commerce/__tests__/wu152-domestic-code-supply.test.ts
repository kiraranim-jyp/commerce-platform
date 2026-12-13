/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 WU-152 — **국내 상품 품번 공급 경로: 손실 지점을 «실제 저장분» 으로 고정한다**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **운영 코드 변경 0 · DB 0 · 네트워크 0 · 산출물 쓰기 0.** 이 파일은 **측정 고정** 이다.
 *
 * 입력은 운영 `candidate_reviews` **실제 덤프** 다 —
 * `fixtures/mmse01-baseline.json`(381행 / 122스냅샷 / read-only · 가공 0).
 * 🔴 이 파일은 그 fixture 를 **읽기만** 한다(쓰기 0 · 그 파일은 보호 대상 29건 중 하나다).
 *
 * ── 🔴🔴 WU-150/151 의 결론 하나를 «정정» 한다 ─────────────────────────────────
 * ```
 * WU-150 B-1 · WU-151 S-1 은 「국내 복원 후보가 자격 게이트에 막혀 검토 대기가 빈다」였다.
 * 🔴 그 단언의 입력은 **내가 손으로 쓴 제목**(「보보쇼즈 허그 헤어리 몬스터 티셔츠」)이고
 *    영문 식별어도 품번도 없었다 ⟹ 그 fixture 에서는 EXCLUDED 가 **맞다**.
 * 🟢 그러나 **실제 저장분의 국내 제목은 영문 상품명을 그대로 들고 있다**
 *    (「[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]」) ⟹ 자격은 **통과한다**.
 * ⟹ 🔴 「자격 게이트가 국내를 막는다」는 **실제 데이터에서 성립하지 않는다**(아래 Q-2·Q-3).
 * ```
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildProductIdentityDna } from "@commerce/shared/src/product-identity-dna";
import {
  extractCodeLikeSlugSegment,
  extractCodeLikeTitleToken,
  extractLabeledProductCode,
  extractUrlSlug,
} from "@commerce/shared/src/product-facts";
import { confirmBrandCodeInEvidence } from "@commerce/crawler/src/comparison-search/domestic-identifiers";
import { evaluateCandidateEligibility } from "../candidate-eligibility";
import { selectReviewQueue } from "../mi-same-candidates";
import { toSavedCandidateRows } from "../../../api/price-history/_lib/saved-candidate-rows";
import type { CandidateReviewRow } from "../../../api/price-history/_lib/candidate-review";

const FIXTURE = path.join(
  process.cwd(),
  "src/app/api/price-history/_lib/__tests__/fixtures/mmse01-baseline.json",
);

interface Dump {
  rows: Array<Record<string, unknown>>;
  bySnapshot: Array<Record<string, unknown>>;
}
const dump = (): Dump => JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as Dump;

/**
 * 🔴 **품번은 지어내지 않는다** — 운영이 판정근거 문장에 적어 둔 값을 그대로 읽는다
 *    (「… 품번증거=unavailable (해외 **B226AC009** ↔ 국내 없음) …」).
 */
const codeOf = (r: Record<string, unknown>): string | null => {
  const m = ((r.match_reasons as string[] | null) ?? []).join(" ").match(/해외 ([A-Z0-9-]{4,20}) /);
  return m ? m[1]! : null;
};

/** 🟢 원상품 품번의 owner 는 운영 `buildProductIdentityDna` 다 — DB `sku` 칸이 아니다. */
const originOf = (s: Record<string, unknown>) => {
  const d = buildProductIdentityDna({
    title: { value: (s.origin_title as string) ?? "" },
    brand: { value: (s.origin_brand as string) ?? "" },
    color: { value: "" },
    description: { value: (s.origin_desc as string) ?? "" },
    sku: { value: (s.origin_sku as string) ?? "" },
    images: [],
    sourceUrl: (s.source_url as string) ?? "",
  } as never);
  return { brand: d.brand?.value ?? null, modelCode: d.brandModelCode ?? null, title: d.title ?? null };
};

const toReviewRow = (r: Record<string, unknown>): CandidateReviewRow => ({
  candidateUrl: r.candidate_url as string,
  candidateDomain: (r.candidate_domain as string) ?? null,
  candidateTitle: (r.candidate_title as string) ?? null,
  imageUrl: (r.image_url as string) ?? null,
  priceAmount: r.price_amount == null ? null : Number(r.price_amount),
  priceCurrency: (r.price_currency as string) ?? null,
  market: (r.market as string) ?? null,
  systemVerdict: (r.system_verdict as string) ?? null,
  matchTruth: (r.match_truth as string) ?? null,
  priceTier: (r.price_tier as string) ?? null,
  blockers: (r.blockers as string[]) ?? [],
  priceStatus: (r.price_status as string) ?? null,
  soldOut: (r.sold_out as boolean) ?? null,
  matchReasons: (r.match_reasons as string[]) ?? [],
  humanVerdict: (r.human_verdict as never) ?? null,
  humanNote: null,
  source: r.source as never,
  firstSeenAt: r.last_seen_at as string,
  lastSeenAt: r.last_seen_at as string,
  reviewedAt: null,
});

const krRows = () => dump().rows.filter((r) => r.market === "KR");

describe("WU-152 ① 국내 원천에 품번이 있는가", () => {
  it("Q-1 국내 41행 — 품번은 «제목에 있다». 다만 34행이 「접두 1글자 생략」 꼴이다", () => {
    const kr = krRows();
    expect(kr.length).toBe(41);
    let full = 0;
    let dropped = 0;
    let unreadable = 0;
    for (const r of kr) {
      const code = codeOf(r);
      if (!code) { unreadable++; continue; }
      const hay = `${(r.candidate_title as string) ?? ""} ${(r.candidate_url as string) ?? ""}`.toUpperCase();
      if (new RegExp(`(?<![A-Z0-9])${code}(?![A-Z0-9])`).test(hay)) full++;
      else if (new RegExp(`(?<![A-Z0-9])${code.slice(1)}(?![A-Z0-9])`).test(hay)) dropped++;
    }
    /** 🔴 **A(「원천에 품번이 없다」)는 성립하지 않는다** — 40/41 이 제목·URL 에 품번을 들고 있다. */
    expect(full).toBe(6);
    expect(dropped).toBe(34);
    expect(unreadable).toBe(1);
    expect(full + dropped).toBe(40);
  });

  it("Q-1b 같은 품번인데 «표기» 가 둘이고 운영 판정이 갈린다", () => {
    const kr = krRows();
    const dono = kr.find((r) => String(r.candidate_domain).includes("donokids"))!;
    const vividFull = kr.filter((r) => String(r.candidate_domain).includes("vividvia"));
    expect(String(dono.candidate_title)).toContain("#226AC009");
    expect(vividFull.length).toBe(6);
    for (const v of vividFull) expect(String(v.candidate_title)).toContain("B226AC009");
    /** 🟢 CONTROL — 품번을 «온전히» 적은 국내 판매처에서 운영이 EXACT 를 **실제로 낸다**. */
    const exact = vividFull.filter((v) => v.price_tier === "EXACT");
    expect(exact.length).toBe(1);
    expect(exact[0]!.match_truth).toBe("STRONG_IDENTIFIER");
    expect(exact[0]!.system_verdict).toBe("SAME");
    /** 🔴 생략 꼴은 「국내 없음」으로 적히고 tier 가 COMPARISON 에 멈춘다. */
    expect(dono.price_tier).toBe("COMPARISON");
    expect(dono.match_truth).toBe("TEXT_CONFIRMED");
    expect(((dono.match_reasons as string[]) ?? []).join(" ")).toContain("품번증거=unavailable");
    expect(((dono.match_reasons as string[]) ?? []).join(" ")).toContain("국내 없음");
  });

  it("Q-1c 🔴🔴 **품번 공급은 «필요조건» 이고 «충분조건» 이 아니다** — exact 6 → EXACT 1", () => {
    const vivid = krRows().filter((r) => String(r.candidate_domain).includes("vividvia"));
    /** 🟢 여섯 행 **전부** 품번 증거가 이미 `exact` 다 — 품번 축은 충족돼 있다. */
    for (const v of vivid) {
      expect(((v.match_reasons as string[]) ?? []).join(" ")).toContain("품번증거=exact");
    }
    const byTier = vivid.reduce<Record<string, number>>((a, v) => {
      a[v.price_tier as string] = (a[v.price_tier as string] ?? 0) + 1;
      return a;
    }, {});
    expect(byTier).toEqual({ EXACT: 1, COMPARISON: 5 });
    /**
     * 🔴🔴 **멈추는 이유는 품번이 아니라 «브랜드 축» 이다** — 5행 전부 `BRAND_MISMATCH` 다.
     *    ⟹ 🔴 품번을 34행에 공급해도 그 34행이 **EXACT 가 된다고 단정할 수 없다**.
     *    🔴 그 축(BRAND)은 WU-080 에서 **REJECT · CLOSED** 다 — 이 WU 에서 열지 않는다.
     */
    for (const v of vivid.filter((x) => x.price_tier === "COMPARISON")) {
      expect(v.blockers).toEqual(["BRAND_MISMATCH"]);
      expect(v.match_truth).toBe("TEXT_CONFIRMED");
    }
    expect(vivid.find((v) => v.price_tier === "EXACT")!.blockers).toEqual([]);
  });
});

describe("WU-152 ②③ 추출 축과 확인 축을 가른다", () => {
  it("Q-2 **추출 축** — 기존 추출기 셋은 `#226AC009` 를 «거부한다»(의도된 가드)", () => {
    const t = "[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]";
    const u = "https://www.donokids.com/shop/shopdetail.html?branduid=3362785&type=x&current_category=058";
    /** 🔴 `226AC009` 는 **숫자로 시작** 한다 ⟹ WU-095 의 「숫자 시작은 재고번호」 가드가 거부한다. */
    expect(extractCodeLikeTitleToken(t)).toBeNull();
    expect(extractLabeledProductCode(t)).toBeNull();
    expect(extractCodeLikeSlugSegment(extractUrlSlug(u))).toBeNull();
    /** 🟢 온전한 품번은 같은 추출기가 읽는다 — 추출기 결함이 아니라 **표기 차이** 다. */
    expect(extractCodeLikeTitleToken("보보쇼즈 26FW Hug Hairy Monster T-shirt B226AC009 - VIVIDVIA"))
      .toBe("B226AC009");
  });

  it("Q-3 **확인 축** — 운영 `confirmBrandCodeInEvidence` 가 생략 꼴에서 null 이다", () => {
    const f = {
      title: "[[보보쇼즈] Hug Hairy Monster T-shirt #226AC009]",
      url: "https://www.donokids.com/shop/shopdetail.html?branduid=3362785",
      sku: null,
    };
    expect(confirmBrandCodeInEvidence("B226AC009", f)).toBeNull();
    /** 🔴 **반사실** — needle 을 생략 꼴로 바꾸면 «같은 함수» 가 확인한다 ⟹ 손실 지점은 **E** 다. */
    expect(confirmBrandCodeInEvidence("226AC009", f)).toBe("226AC009");
    /** 🟢 온전 표기는 현행에서도 확인된다. */
    expect(
      confirmBrandCodeInEvidence("B226AC009", {
        title: "보보쇼즈 26FW Hug Hairy Monster T-shirt B226AC009 - VIVIDVIA",
        url: null,
        sku: null,
      }),
    ).toBe("B226AC009");
  });

  it("Q-3b 전 분모 반사실 — 회복 34 · **전부 KR** · 해외 flip 0 · 🔴 사람 라벨 교차 0", () => {
    const rows = dump().rows;
    let curHit = 0;
    let flip = 0;
    const flipMarket: Record<string, number> = {};
    const flipLabeled: Record<string, number> = {};
    for (const r of rows) {
      const code = codeOf(r);
      if (!code) continue;
      const f = { title: (r.candidate_title as string) ?? null, url: (r.candidate_url as string) ?? null, sku: null };
      if (confirmBrandCodeInEvidence(code, f) != null) { curHit++; continue; }
      if (code.length >= 4 && confirmBrandCodeInEvidence(code.slice(1), f) != null) {
        flip++;
        const mk = (r.market as string) ?? "(null)";
        flipMarket[mk] = (flipMarket[mk] ?? 0) + 1;
        const hv = (r.human_verdict as string) ?? "(미라벨)";
        flipLabeled[hv] = (flipLabeled[hv] ?? 0) + 1;
      }
    }
    expect(curHit).toBe(34);
    expect(flip).toBe(34);
    /** 🟢 **해외 경로 영향 0** — 이 분모에서 뒤집히는 행은 전부 국내다. */
    expect(flipMarket).toEqual({ KR: 34 });
    /**
     * 🔴🔴 **그러나 FP 는 «측정 불가» 다** — 34건 전부 사람 라벨이 없다.
     *    🔴 「FP 0」으로 적지 않는다(이 단언이 그 금지를 고정한다).
     */
    expect(flipLabeled).toEqual({ "(미라벨)": 34 });
  });
});

describe("WU-152 ④ 자격·검토 대기 — 실제 저장분으로 다시 잰다", () => {
  it("Q-4 🔴 자격 게이트는 국내를 «막지 않는다» — 41/41 ELIGIBLE", () => {
    const d = dump();
    const bySnap = new Map(d.bySnapshot.map((s) => [s.snapshot_id as string, s]));
    const tally: Record<string, number> = {};
    const why: Record<string, number> = {};
    for (const r of krRows()) {
      const s = bySnap.get(r.snapshot_id as string);
      if (!s) continue;
      const origin = originOf(s);
      const e = evaluateCandidateEligibility({
        originBrand: origin.brand,
        originModelCode: origin.modelCode,
        originTitle: origin.title,
        candidateBrand: null,
        candidateModelCode: null,
        candidateTitle: (r.candidate_title as string) ?? null,
        candidateUrl: (r.candidate_url as string) ?? null,
        candidateDescription: null,
        conflicts: (r.blockers as string[]) ?? null,
      });
      tally[e.eligibility] = (tally[e.eligibility] ?? 0) + 1;
      why[e.reasons.join("+")] = (why[e.reasons.join("+")] ?? 0) + 1;
    }
    expect(tally).toEqual({ ELIGIBLE: 41 });
    /**
     * 🔵 MI-STOCK-CODE-01 STEP 2(CPO 조건부 승인 2026-12-13) — Q-1 이 센 「접두 1글자 생략」 **34행** 이
     *    품번 앞 `B` 정규화(브랜드 일치 조건)로 `CODE_LINK` 를 얻었다. 정규화 전 값:
     *    NAME_LINK 34 · CODE_LINK+NAME_LINK 6 · BRAND_LINK+CODE_LINK 1.
     */
    expect(why["NAME_LINK"]).toBeUndefined();
    expect(why["CODE_LINK+NAME_LINK"]).toBe(40);
    expect(why["BRAND_LINK+CODE_LINK"]).toBe(1);
  });

  it("Q-5 🔴 검토 대기도 «빈 것이 아니다» — 복원 경로로 40건이 선다", () => {
    const d = dump();
    const bySnap = new Map(d.bySnapshot.map((s) => [s.snapshot_id as string, s]));
    const bySnapRows = new Map<string, Array<Record<string, unknown>>>();
    for (const r of d.rows) {
      const k = r.snapshot_id as string;
      if (!bySnapRows.has(k)) bySnapRows.set(k, []);
      bySnapRows.get(k)!.push(r);
    }
    let withOrigin = 0;
    let withoutOrigin = 0;
    let snapshots = 0;
    for (const [sid, rows] of bySnapRows) {
      const s = bySnap.get(sid);
      if (!s || !rows.some((r) => r.market === "KR")) continue;
      snapshots++;
      const restored = toSavedCandidateRows(rows.map(toReviewRow)) as never[];
      withOrigin += selectReviewQueue(restored, "KR", originOf(s)).length;
      withoutOrigin += selectReviewQueue(restored, "KR").length;
    }
    expect(snapshots).toBe(35);
    /** 🔴🔴 **자격 인자를 넘겨도 한 건도 줄지 않는다** ⟹ 그 게이트는 현재 병목이 아니다. */
    expect(withOrigin).toBe(40);
    expect(withoutOrigin).toBe(40);
    /** 🟢 41 → 40 의 차이는 **EXACT 1건이 「확정 SAME」으로 빠지는 것** 이다(검토 불필요). */
    expect(krRows().filter((r) => r.price_tier === "EXACT").length).toBe(1);
  });
});
