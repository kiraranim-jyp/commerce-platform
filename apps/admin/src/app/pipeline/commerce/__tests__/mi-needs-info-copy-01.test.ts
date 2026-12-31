/**
 * 🔵 MI-NEEDS-INFO-COPY-01(CPO 승인 2026-12-31) — `NEEDS_INFO` 머리말이 «실제 부족 항목» 을 말한다.
 *
 * 🔴 실측 결함 — 644db3b8 · 6cf3e50e 는 원가(EUR 65 · EUR 80)가 확정돼 있었는데 원본 재고가
 *    미확인이라 ORIGIN-STOCK-GATE 가 `NEEDS_INFO` 를 냈고, 화면은 「원가 정보 필요」라고 말했다.
 * 🔴 표시 전용 — 판정 코드 · 게이트 · MI 계산은 바뀌지 않는다(이 파일은 그 경계도 잠근다).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  needsInfoFactsFromResponse,
  resolveSellVerdictCopy,
} from "../DomesticPriceIntelligencePanel";
import {
  NEEDS_INFO_COST_AND_STOCK_TITLE,
  NEEDS_INFO_COST_TITLE,
  NEEDS_INFO_SOLD_OUT_TITLE,
  NEEDS_INFO_STOCK_TITLE,
  needsInfoCopy,
} from "../judgement-summary";

type Resp = Parameters<typeof needsInfoFactsFromResponse>[0];
function resp(p: {
  costPriceKrw: number | null;
  costUnresolvedReason?: "SOURCE_PRICE_NOT_VERIFIED" | "SOURCE_SOLD_OUT" | "SOURCE_PRICE_STALE" | "SOURCE_PRICE_MISSING" | null;
  originStock?: "AVAILABLE" | "SOLD_OUT" | "UNCONFIRMED" | null;
  arrivalBlocked?: boolean;
}): Resp {
  return {
    currentPrice: {
      sellingPriceKrw: null,
      costPriceKrw: p.costPriceKrw,
      costBasis: "ORIGIN_FX",
      costUnresolvedReason: p.costUnresolvedReason ?? null,
      originStock: p.originStock ?? null,
      /** 원가가 «측정» 된 상품만 입력을 가진다(요약 카드 「해외 구매원가」 행과 같은 조건). */
      costInput: p.costPriceKrw != null && !p.costUnresolvedReason ? { amount: 65, currency: "EUR", exchangeRate: 1413 } : null,
    },
    arrivalCostGate: p.arrivalBlocked ? { blocked: true, items: [{ id: "x", label: "관부가세", reason: "미확정" }] } : undefined,
  } as Resp;
}
const title = (r: Resp) => resolveSellVerdictCopy("CONDITIONAL", "NEEDS_INFO", needsInfoFactsFromResponse(r))?.title;

describe("NI-1 상태별 머리말", () => {
  it("① 원가 미확정 → 「원가 정보 필요」", () => {
    expect(title(resp({ costPriceKrw: null, costUnresolvedReason: "SOURCE_PRICE_MISSING", originStock: "AVAILABLE" }))).toBe(NEEDS_INFO_COST_TITLE);
  });
  it("② 🔴 원가 확정 + 재고 미확인 → 「해외 재고 확인 필요」(644db3b8 · 6cf3e50e 모양)", () => {
    expect(title(resp({ costPriceKrw: 91845, originStock: "UNCONFIRMED" }))).toBe(NEEDS_INFO_STOCK_TITLE);
    expect(title(resp({ costPriceKrw: 91845, originStock: null }))).toBe(NEEDS_INFO_STOCK_TITLE);
  });
  it("② 원가 확정 + 원본 확인 30일 초과 → 「해외 재고 확인 필요」", () => {
    expect(title(resp({ costPriceKrw: null, costUnresolvedReason: "SOURCE_PRICE_STALE", originStock: "AVAILABLE" }))).toBe(
      NEEDS_INFO_COST_AND_STOCK_TITLE,
    );
  });
  it("③ 원본 품절 → 「해외 상품 품절」", () => {
    expect(title(resp({ costPriceKrw: null, costUnresolvedReason: "SOURCE_SOLD_OUT", originStock: "SOLD_OUT" }))).toBe(NEEDS_INFO_SOLD_OUT_TITLE);
    expect(title(resp({ costPriceKrw: 50000, originStock: "SOLD_OUT" }))).toBe(NEEDS_INFO_SOLD_OUT_TITLE);
  });
  it("④ 복수 부족(원가 + 재고) → 둘 다 말한다", () => {
    expect(title(resp({ costPriceKrw: null, costUnresolvedReason: "SOURCE_PRICE_MISSING", originStock: "UNCONFIRMED" }))).toBe(
      NEEDS_INFO_COST_AND_STOCK_TITLE,
    );
  });
  it("④ 도착원가 항목 미확정도 원가 부족이다", () => {
    expect(title(resp({ costPriceKrw: 91845, originStock: "AVAILABLE", arrivalBlocked: true }))).toBe(NEEDS_INFO_COST_TITLE);
    expect(title(resp({ costPriceKrw: 91845, originStock: "UNCONFIRMED", arrivalBlocked: true }))).toBe(NEEDS_INFO_COST_AND_STOCK_TITLE);
  });
  it("행동 문구도 부족 항목을 따른다", () => {
    expect(needsInfoCopy({ costMissing: false, stock: "UNKNOWN" })?.action).toBe("원본 판매처의 재고를 확인하세요");
    expect(needsInfoCopy({ costMissing: false, stock: "SOLD_OUT" })?.action).toBe("다른 구매처를 확인하세요");
  });
});

describe("NI-2 경계 — 표시만 바뀐다", () => {
  it("사실이 없으면(구버전 호출) 기존 「원가 정보 필요」 그대로", () => {
    expect(resolveSellVerdictCopy("CONDITIONAL", "NEEDS_INFO")?.title).toBe("원가 정보 필요");
    expect(resolveSellVerdictCopy("CONDITIONAL", "NEEDS_INFO", null)?.title).toBe("원가 정보 필요");
  });
  it("부족 항목이 없으면 기존 문구로 돌아간다(새 상태를 지어내지 않는다)", () => {
    expect(title(resp({ costPriceKrw: 91845, originStock: "AVAILABLE" }))).toBe("원가 정보 필요");
  });
  it("🔴 다른 코드는 사실이 있어도 바뀌지 않는다(판정을 덮지 않는다)", () => {
    const f = needsInfoFactsFromResponse(resp({ costPriceKrw: 91845, originStock: "UNCONFIRMED" }));
    expect(resolveSellVerdictCopy("RECOMMENDED", "READY", f)?.title).toBe("판매 추천");
    expect(resolveSellVerdictCopy("CONDITIONAL", "MARKET_OPPORTUNITY", f)?.title).toBe("국내 판매 사례 확인 필요");
    expect(resolveSellVerdictCopy("NOT_RECOMMENDED", "HOLD", f)?.title).toBe("판매 비추천");
    expect(resolveSellVerdictCopy(null, "NEEDS_INFO", f)).toBeNull();
  });
  it("tone 은 CAUTION 그대로(색·위계 불변)", () => {
    const f = needsInfoFactsFromResponse(resp({ costPriceKrw: 91845, originStock: "UNCONFIRMED" }));
    expect(resolveSellVerdictCopy("CONDITIONAL", "NEEDS_INFO", f)?.tone).toBe("CAUTION");
  });
});

describe("NI-3 배선 — 판정 표시 셋이 같은 사실을 넘긴다", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const PANEL = strip(readFileSync(join(__dirname, "../DomesticPriceIntelligencePanel.tsx"), "utf8"));
  const WS = strip(readFileSync(join(__dirname, "../../CommerceWorkspace.tsx"), "utf8"));
  it("Panel 요약 · 단계 메시지 · 보고 콜백", () => {
    expect(PANEL).toContain("representativeVerdict?.code ?? null, needsInfoFactsFromResponse(data))?.title");
    expect(PANEL).toContain("data?.representativeVerdict?.code ?? null, needsInfoFactsFromResponse(data))?.title");
    expect(PANEL).toContain("onRepresentativeVerdictChange?.(data?.representativeVerdict?.code ?? null, needsInfoFactsFromResponse(data));");
  });
  it("Workspace 좌우 둘 다 같은 사실", () => {
    expect(WS.match(/resolveSellVerdictCopy\(sellVerdict, representativeCode, needsInfoFacts\)/g)?.length).toBe(2);
  });
});
