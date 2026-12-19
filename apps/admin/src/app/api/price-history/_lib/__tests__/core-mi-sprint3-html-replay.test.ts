import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProductFacts } from "@commerce/shared";
import { factsFromProductUrl } from "@commerce/crawler";
import { brandsCompatible } from "@commerce/crawler/src/comparison-search/cross-seller";
import { extractShopifyHandle } from "@commerce/crawler/src/shopify-product-json";
import { ACTIVE_SAME05_PAIRS, isExcludedFromActiveEvaluation } from "./active-evaluation-scope";
import { SAME05_ORIGIN_FACTS } from "./core-same05-gt";
import { judge } from "./sprint-identity-judge";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵 CORE MI SPRINT 3 — **실제 HTML 재생 하니스**(CPO 2026-12-16 · 네트워크 0)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **무엇을 재는가** — 정상 사용자 브라우저에서 확보한 판매처 페이지를 **운영 추출기
 *    (`factsFromProductUrl`) 에 그대로 먹여** 필드별 Evidence 와 운영 판정 경로의 결과를
 *    기록 facts(Sprint 2 의 입력) 와 비교한다. `fetch` 만 갈아 끼우고 판정 코드는 한 줄도
 *    바꾸지 않는다.
 * 🔴 **자료가 없으면 측정하지 않는다** — `capture` 가 비어 있는 항목은 `NOT_FETCHED`
 *    (측정 불가)로 남는다. 「SOURCE_ABSENT」로도 「0」으로도 적지 않는다.
 * 🔴 **CTO 실행 환경은 판매처에 닿지 않는다**(프록시 차단 · CPO 결정: 우회 금지).
 *    그래서 자료는 사용자 브라우저에서 오고, 이 파일은 그 자료의 **무결성(SHA-256)** 과
 *    **민감정보 부재** 를 먼저 확인한 뒤에만 재생한다.
 * 🔴 **특정 URL/GT ID 예외를 운영 코드에 넣지 않는다** — 이 파일은 측정만 한다.
 */

/**
 * 🔴 운영 가드의 **DNS 단계만** 이 테스트에서 대신한다 — 이 샌드박스는 판매처 이름을 풀지 못한다.
 *    URL 모양 검사(`classifyOutboundUrl`)는 **실제 함수 그대로** 돈다. `fetch` 가 재생 stub 이라
 *    실제 연결은 일어나지 않는다. 운영 코드 변경 0.
 */
vi.mock("@commerce/crawler/src/utils/outbound-guard", async (orig) => {
  const actual = await orig<typeof import("@commerce/crawler/src/utils/outbound-guard")>();
  return {
    ...actual,
    assertPublicOutboundTarget: async (raw: string) => {
      const shape = actual.classifyOutboundUrl(raw);
      return shape.ok ? { ok: true, url: shape.url, addresses: ["203.0.113.10"] } : shape;
    },
  };
});

const DIR = join(__dirname, "fixtures", "sprint3-html");
const FIX = join(__dirname, "fixtures");

type Capture = {
  capturedAt: string;
  method: "HTML_SOURCE" | "BROWSER_SAVE" | "RENDERED_DOM";
  pageState: "OK" | "SOLD_OUT" | "REDIRECTED" | "ERROR" | "BLOCKED";
  collector: string;
  files: { candidateHtml: string; candidateShopifyJson?: string; originHtml?: string };
  sha256: Record<string, string>;
  sensitiveRemoved: string;
};
type Entry = {
  gtId: string;
  searchId: string;
  humanGt: string;
  originUrl: string;
  candidateUrl: string;
  capture: Capture | null;
};
const MANIFEST = JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")) as { entries: Entry[] };
const ENTRIES = MANIFEST.entries;
const CAPTURED = ENTRIES.filter((e) => e.capture !== null);

/** GT 원본(수정 0) — 매니페스트 URL 이 «그 쌍» 의 URL 인지 대조하는 기준. */
const WU059 = JSON.parse(readFileSync(join(FIX, "wu-059-gt-facts.json"), "utf8")) as {
  origins: Record<string, { canonicalProduct: { sourceUrl: string } }>;
  candidates: Record<string, { searchId: string; url: string; humanGt: string }>;
};
const WU068 = JSON.parse(readFileSync(join(FIX, "wu-068-new-gt.json"), "utf8")) as Record<
  string,
  { id: string; searchId: string; url: string; gt: string }
>;
function gtRow(id: string): { searchId: string; url: string; human: string } {
  const a = WU059.candidates[id];
  if (a) return { searchId: a.searchId, url: a.url, human: a.humanGt };
  const b = Object.values(WU068).find((r) => r.id === id)!;
  return { searchId: b.searchId, url: b.url, human: b.gt };
}

/** 쿠키·세션·인증 흔적 — 자료에 있으면 재생 입력으로 쓰지 않는다(CPO §3-3). */
const SECRET_RE = /(set-cookie|document\.cookie\s*=|authorization\s*:\s*bearer|_shopify_s=|sessionid=|access_token["':=])/i;

const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

/** 재생용 fetch — 확보 자료만 돌려준다. 없는 자원은 404(지어내지 않는다). */
function stubReplay(e: Entry): string[] {
  const calls: string[] = [];
  const c = e.capture!;
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    const isJson = /\/products\/[^/?#]+\.json(?:$|\?)/.test(url);
    const file = isJson ? c.files.candidateShopifyJson : c.files.candidateHtml;
    if (!file) return new Response("", { status: 404 });
    const res = new Response(readFileSync(join(DIR, file)), {
      status: 200,
      headers: { "content-type": isJson ? "application/json" : "text/html; charset=utf-8" },
    });
    /** 운영은 `response.url || url` 로 도착지를 본다 — 확보 시점 페이지 상태가 리다이렉트가 아니면 요청 URL 그대로. */
    Object.defineProperty(res, "url", { value: url });
    return res;
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

/** 원문에 그 값이 «있는가» — 대소문자·공백을 무시한 포함 검사(추출기가 아니라 대조용). */
const compact = (s: string) => s.toLowerCase().replace(/[\s_\-]+/g, "");
function sourceHas(html: string, needles: string[]): boolean {
  const h = compact(html);
  return needles.some((n) => h.includes(compact(n)));
}

type FieldState = "PRESENT_AND_CAPTURED" | "SOURCE_PRESENT_COLLECTOR_MISSING" | "SOURCE_ABSENT" | "NOT_FETCHED";
function state(fetched: boolean, inSource: boolean, captured: boolean): FieldState {
  if (!fetched) return "NOT_FETCHED";
  if (captured) return "PRESENT_AND_CAPTURED";
  return inSource ? "SOURCE_PRESENT_COLLECTOR_MISSING" : "SOURCE_ABSENT";
}

describe("① 입력 목록 계약 — URL 은 GT 에서 왔고 제외 브랜드는 없다", () => {
  it("M-1 대상은 정확히 6건이고 URL·사람 판정이 GT 원본과 글자까지 같다", () => {
    expect(ENTRIES.map((e) => e.gtId)).toEqual(["C11", "C37", "C14", "S1-1", "S2-1", "S3-1"]);
    for (const e of ENTRIES) {
      const g = gtRow(e.gtId);
      expect(e.candidateUrl, e.gtId).toBe(g.url);
      expect(e.searchId, e.gtId).toBe(g.searchId);
      expect(e.originUrl, e.gtId).toBe(WU059.origins[g.searchId].canonicalProduct.sourceUrl);
      expect(e.humanGt, e.gtId).toBe(g.human);
      expect(e.humanGt).toBe("SAME");
    }
  });

  it("M-2 여섯 건 모두 활성 평가 범위 안이다(제외 브랜드 술어 통과 · 활성 27쌍 소속)", () => {
    const active = new Set(ACTIVE_SAME05_PAIRS.map((p) => p.id));
    for (const e of ENTRIES) {
      expect(active.has(e.gtId), e.gtId).toBe(true);
      expect(isExcludedFromActiveEvaluation({ originBrand: null, candidate: null, url: e.candidateUrl }), e.gtId).toBe(false);
    }
  });

  it("M-3 확보 자료는 메타데이터가 다 있고 SHA-256 이 맞으며 인증·세션 흔적이 없다", () => {
    for (const e of CAPTURED) {
      const c = e.capture!;
      expect(c.capturedAt, e.gtId).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(["HTML_SOURCE", "BROWSER_SAVE", "RENDERED_DOM"]).toContain(c.method);
      expect(["OK", "SOLD_OUT", "REDIRECTED", "ERROR", "BLOCKED"]).toContain(c.pageState);
      expect(c.collector.length, e.gtId).toBeGreaterThan(0);
      expect(typeof c.sensitiveRemoved, e.gtId).toBe("string");
      for (const f of Object.values(c.files).filter(Boolean) as string[]) {
        const p = join(DIR, f);
        expect(existsSync(p), `${e.gtId} ${f}`).toBe(true);
        const buf = readFileSync(p);
        expect(sha256(buf), `${e.gtId} ${f} 무결성`).toBe(c.sha256[f]);
        expect(SECRET_RE.test(buf.toString("utf8")), `${e.gtId} ${f} 인증·세션 흔적`).toBe(false);
      }
    }
  });

  it("M-4 Shopify 후보는 운영이 JSON 을 먼저 읽는다 — 어느 건에 JSON 자료가 필요한지 고정한다", () => {
    const needJson = ENTRIES.filter((e) => extractShopifyHandle(e.candidateUrl) !== null).map((e) => e.gtId);
    console.log("[S3] Shopify JSON 경로 후보:", needJson.join(", "));
    expect(needJson).toEqual(["C11", "C37", "C14", "S1-1", "S3-1"]);
  });
});

describe("② 실제 HTML 재생 — 운영 추출기 → 운영 판정 경로", () => {
  it("R-0 하니스 자체 점검(🔴 측정값 아님) — 재생 fetch 가 운영 추출기에 실제로 연결된다", async () => {
    /** 합성 최소 페이지 — 배선 확인용. 이 결과를 어떤 표에도 넣지 않는다. */
    const html = `<html><head><title>X tee</title><meta property="og:title" content="X tee"></head><body></body></html>`;
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      const res = new Response(html, { status: 200, headers: { "content-type": "text/html" } });
      Object.defineProperty(res, "url", { value: url });
      return res;
    });
    const r = await factsFromProductUrl("https://www.stockmann.ee/et-ee/x-tee/1-1.html");
    expect(calls.length).toBeGreaterThan(0);
    expect(r.status).toBe("OK");
    expect(r.candidate?.facts?.title ?? r.candidate?.title).toContain("X tee");
  });

  it("R-1 여섯 건 필드별 Evidence 와 판정 — 자료 없는 건은 NOT_FETCHED(측정 불가)", async () => {
    const table: Record<string, unknown>[] = [];
    for (const e of ENTRIES) {
      const origin = SAME05_ORIGIN_FACTS.get(e.searchId)!;
      const recorded = ACTIVE_SAME05_PAIRS.find((p) => p.id === e.gtId)!.facts;
      const before = await (async () => {
        vi.stubGlobal("fetch", async () => {
          throw new Error("S3: 상세 fetch 측정 불가");
        });
        const j = await judge(origin, recorded, new URL(e.candidateUrl).hostname);
        vi.unstubAllGlobals();
        return j;
      })();
      if (!e.capture) {
        table.push({ id: e.gtId, 자료: "미확보", brand: "NOT_FETCHED", code: "NOT_FETCHED", title: "NOT_FETCHED", 기존판정: before.verdict, 재생판정: "측정 불가" });
        continue;
      }
      const html = readFileSync(join(DIR, e.capture.files.candidateHtml), "utf8");
      const calls = stubReplay(e);
      const r = await factsFromProductUrl(e.candidateUrl);
      vi.unstubAllGlobals();
      const f = (r.candidate?.facts ?? null) as ProductFacts | null;
      const fetched = r.status === "OK";
      const code = origin.brandModelCode;
      const after = f
        ? await (async () => {
            vi.stubGlobal("fetch", async () => {
              throw new Error("S3: 상세 fetch 측정 불가");
            });
            const j = await judge(origin, f, new URL(e.candidateUrl).hostname);
            vi.unstubAllGlobals();
            return j;
          })()
        : null;
      table.push({
        id: e.gtId,
        자료: e.capture.method,
        경로: r.fetchPath,
        상태: r.status,
        요청: calls.length,
        brand: state(fetched, sourceHas(html, ["bobo choses", "bobochoses", "ボボショーズ", "보보쇼즈"]), Boolean(f?.brand)),
        code: code ? state(fetched, sourceHas(html, [code]), Boolean(f?.brandModelCode)) : "원상품 품번 없음",
        title: state(fetched, true, Boolean(f?.title)),
        기존판정: before.verdict,
        재생판정: after?.verdict ?? null,
        재생집계: after?.eligibility ?? null,
      });
    }
    console.log("[S3] 재생 표\n" + JSON.stringify(table, null, 1));
    expect(table).toHaveLength(6);
    /** 🔴 자료가 없는 건이 「측정됨」으로 섞이지 않는다. */
    for (const row of table) if (row.자료 === "미확보") expect(row.재생판정).toBe("측정 불가");
    console.log(`[S3] 확보 ${CAPTURED.length}/6 · 측정 불가 ${6 - CAPTURED.length}/6`);
  });
});

describe("③ C14 — 추출 문제와 브랜드 표기 정규화 문제를 가른다(운영 변경 0)", () => {
  it("B-1 현재 운영 비교기의 실측 — 공백 없는 「BOBOCHOSES」와 가타카나 단독은 등록된 표기가 아니다", () => {
    const got = Object.fromEntries(
      ["Bobo Choses", "BOBO CHOSES", "BOBOCHOSES", "BOBOCHOSES ボボショーズ", "ボボショーズ", "보보쇼즈", "BOBO CHOSES ボボショーズ"].map(
        (b) => [b, brandsCompatible("Bobo Choses", b)],
      ),
    );
    expect(got).toEqual({
      "Bobo Choses": true,
      "BOBO CHOSES": true,
      BOBOCHOSES: false,
      "BOBOCHOSES ボボショーズ": false,
      ボボショーズ: false,
      보보쇼즈: true,
      "BOBO CHOSES ボボショーズ": true,
    });
  });

  it("B-2 C14 의 기록 브랜드가 정확히 그 «공백 없는» 표기다 — 추출은 됐고 비교가 막는다", () => {
    const c14 = ACTIVE_SAME05_PAIRS.find((p) => p.id === "C14")!;
    expect(c14.facts.brand).toBe("BOBOCHOSES ボボショーズ");
    expect(brandsCompatible("Bobo Choses", c14.facts.brand!)).toBe(false);
  });

  it("B-3 반사실 — 「공백 무시 동일」을 넣었다면 무엇이 열리는가(운영에 넣지 않았다)", () => {
    /** 양쪽 브랜드가 다 있는 활성 쌍 중 지금은 불일치인데 공백 무시로 맞는 쌍 — 다른 쌍을 건드리는가. */
    const opened: string[] = [];
    let bothKnown = 0;
    for (const p of ACTIVE_SAME05_PAIRS) {
      const a = SAME05_ORIGIN_FACTS.get(p.searchId)?.brand;
      const b = p.facts.brand;
      if (!a || !b) continue;
      bothKnown += 1;
      if (brandsCompatible(a, b)) continue;
      const ca = compact(a);
      const cb = compact(b);
      if (cb.startsWith(ca) || ca.startsWith(cb)) opened.push(p.id);
    }
    console.log(`[S3] 양쪽 브랜드 있는 활성 쌍 ${bothKnown} · 공백 무시로 새로 맞는 쌍: ${JSON.stringify(opened)}`);
    expect(opened).toEqual([]);
    /** 🔴 C14 는 원상품 브랜드가 공백이라 위 분모에 없다 — 두 문제가 «겹쳐» 있다(F-3 · F-4 와 같은 사실). */
    expect(SAME05_ORIGIN_FACTS.get("S6")?.brand ?? null).toBeFalsy();
    const c14 = ACTIVE_SAME05_PAIRS.find((p) => p.id === "C14")!.facts.brand!;
    expect(compact(c14).startsWith(compact("Bobo Choses"))).toBe(true);
  });
});

describe("④ C11·C37 — 기존 회수 경로(STAGE 7-5)는 실제 HTML 로 검증된 적이 없다", () => {
  it("V-1 기록 facts 는 회수 경로 이전 기록이다 — 브랜드 공백 · 품번은 있다", () => {
    for (const id of ["C11", "C37"]) {
      const f = ACTIVE_SAME05_PAIRS.find((p) => p.id === id)!.facts;
      expect(f.brand, id).toBeNull();
      expect(f.brandModelCode, id).toBe("B126AI018");
    }
  });
  /** 🔴 회수 경로(og:site_name == JSON-LD Organization.name)의 실제 발화 여부는 R-1 재생 표에서만 잰다 — 자료 전에는 「측정 불가」. */
});
