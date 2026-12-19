import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProductIdentityDna } from "@commerce/shared";
import { buildCompositeDiscoveryQuery } from "@commerce/crawler/src/discovery-core/query-planner";
import { lookupBrandAlias } from "@commerce/crawler/src/comparison-search/brand-alias";
import { webSearchIdentityFromDna } from "../web-search-pool";

/**
 * 🔵 KIDS MI SPRINT 13 — 한글 브랜드 별칭 A/B/C 실험(CPO·CEO 승인 2026-12-17 · 54회 · 약 $0.49 상한).
 *
 * A 운영 질의 그대로(`buildCompositeDiscoveryQuery` ← `webSearchIdentityFromDna` ← `buildProductIdentityDna`)
 * B A + 별칭(따옴표 없음)      C A + `"별칭"`
 * 🔴 운영 질의 코드는 바꾸지 않는다 — B·C 는 이 하니스 안에서만 문자열을 덧붙인다.
 * 🔴 실제 호출은 `S13_LIVE=1` 일 때만. 토큰은 코드·로그에 없다(네트워크 비밀로 프록시가 헤더를 넣는다).
 * 🔴 「국내」는 근사(도메인 `.kr` 또는 한글 제목)다. 「품번 포함」은 SAME 판정이 아니다.
 *    판매처 페이지 fetch 와 Identity 판정은 이 실행 환경 네트워크로 할 수 없어 미측정이다.
 */
const LIVE = process.env.S13_LIVE === "1";
const FIX = join(__dirname, "fixtures");
const OUT_DIR = process.env.S13_OUT_DIR ?? join(__dirname, "fixtures");

/** 원상품 6개 — 운영 스냅샷 canonicalProduct 추림(`search-provider-11-code-rate.json`) 인덱스. 영구 제외 브랜드 0. */
const PICK: { idx: number; label: string }[] = [
  { idx: 6, label: "BOBO-AC009" },
  { idx: 0, label: "BOBO-AC041" },
  { idx: 79, label: "BOBO-SWIMCAP" },
  { idx: 82, label: "PEPE-LULU" },
  { idx: 119, label: "EMILE-IRIS" },
  { idx: 62, label: "KONGES-JODY" },
];
const REPS = 3;
const MAX_SEARCHES = 54;
const PAGE_USD = 0.0045;
const MAX_USD = 0.49;
const MAX_PAGES_PER_QUERY = 2;

type Product = Record<string, unknown> & { brand: { value: string }; sourceUrl: string };
const PRODUCTS = (JSON.parse(readFileSync(join(FIX, "search-provider-11-code-rate.json"), "utf8")) as { products: Product[] }).products;

export function buildVariants(p: Product) {
  /** 🟢 search-provider-11-funnel 과 같은 보정 — 추린 칸에 modelName 이 없으면 빈 값으로 둔다. */
  const product = (p.modelName ? p : { ...p, modelName: { value: "", source: "REQUIRED", confidence: 0 } }) as never as { sourceUrl: string };
  const dna = buildProductIdentityDna(product as never);
  const identity = webSearchIdentityFromDna(dna, product.sourceUrl);
  const a = buildCompositeDiscoveryQuery(identity).text;
  const alias = lookupBrandAlias(identity.brand ?? undefined) ?? null;
  return { a, alias, b: a && alias ? `${a} ${alias}` : null, c: a && alias ? `${a} "${alias}"` : null, code: dna.brandModelCode ?? null };
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
type Hit = { url: string; title?: string; description?: string };

describe("SPRINT 13 A/B — 질의 생성(호출 0)", () => {
  it("6개 원상품 전부 A 가 만들어지고 B·C 는 A 에 별칭만 덧붙인다", () => {
    for (const { idx, label } of PICK) {
      const v = buildVariants(PRODUCTS[idx]!);
      expect(v.a, label).toBeTruthy();
      expect(v.alias, label).toBeTruthy();
      expect(v.b).toBe(`${v.a} ${v.alias}`);
      expect(v.c).toBe(`${v.a} "${v.alias}"`);
      expect(v.a).not.toContain(v.alias!);
    }
  });
});

describe("SPRINT 13 A/B — 실제 검색(승인 범위 54회)", () => {
  it.runIf(LIVE)(
    "A/B/C × 6 원상품 × 3회 — 비용 상한·중단 조건을 코드로 지킨다",
    async () => {
      const variants = PICK.map(({ idx, label }) => ({ label, ...buildVariants(PRODUCTS[idx]!) }));
      const runs: unknown[] = [];
      let searches = 0;
      let pages = 0;
      let errors = 0;
      const stopped = new Set<string>();
      const stopLog: string[] = [];

      const search = async (q: string) => {
        /**
         * 🔴 토큰 — 환경변수 `APIFY_API_TOKEN` 이 있으면 운영과 같은 방식(쿼리 `token`)으로 보낸다.
         *    없으면 네트워크 비밀(프록시가 헤더를 넣는다)용 자리표시자를 보낸다. 🔴 URL·토큰은 기록하지 않는다.
         */
        const token = (process.env.APIFY_API_TOKEN ?? "").trim();
        const endpoint = "https://api.apify.com/v2/acts/apify~google-search-scraper/run-sync-get-dataset-items";
        const res = await fetch(
          token ? `${endpoint}?token=${encodeURIComponent(token)}` : endpoint,
          {
            method: "POST",
            headers: token ? { "Content-Type": "application/json" } : { "Content-Type": "application/json", Authorization: "Bearer placeholder" },
            body: JSON.stringify({ queries: q, maxPagesPerQuery: MAX_PAGES_PER_QUERY, resultsPerPage: 20, languageCode: "ko", saveHtml: false, saveHtmlToKeyValueStore: false }),
            signal: AbortSignal.timeout(90_000),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const items = (await res.json()) as { organicResults?: Hit[] }[];
        return { perPage: items.map((i) => (i.organicResults ?? []).length), hits: items.flatMap((i) => i.organicResults ?? []) };
      };

      for (let rep = 1; rep <= REPS; rep++) {
        for (const v of variants) {
          for (const kind of ["A", "B", "C"] as const) {
            if (stopped.has(kind)) continue;
            const q = kind === "A" ? v.a : kind === "B" ? v.b : v.c;
            if (!q) continue;
            if (searches >= MAX_SEARCHES || (pages + MAX_PAGES_PER_QUERY) * PAGE_USD > MAX_USD) {
              stopLog.push(`BUDGET_STOP before ${v.label}/${kind}/rep${rep}`);
              break;
            }
            searches++;
            try {
              const { perPage, hits } = await search(q);
              pages += Math.max(perPage.length, 1);
              const seen = new Set<string>();
              const uniq = hits.filter((h) => typeof h.url === "string" && !seen.has(h.url) && seen.add(h.url));
              const isKr = (h: Hit) => /\.kr$/.test(host(h.url)) || /[가-힣]/.test(h.title ?? "");
              const txt = (h: Hit) => `${h.url} ${h.title ?? ""} ${h.description ?? ""}`.toUpperCase();
              const withCode = (h: Hit) => (v.code ? txt(h).includes(v.code.toUpperCase()) : false);
              runs.push({
                rep, label: v.label, kind, query: q, perPage, results: uniq.length,
                kr: uniq.filter(isKr).length, krCode: uniq.filter((h) => isKr(h) && withCode(h)).length,
                overseas: uniq.filter((h) => !isKr(h)).length, overseasCode: uniq.filter((h) => !isKr(h) && withCode(h)).length,
                hits: uniq.map((h) => ({ url: h.url, host: host(h.url), title: h.title ?? null, kr: isKr(h), code: withCode(h) })),
              });
            } catch (e) {
              errors++;
              runs.push({ rep, label: v.label, kind, query: q, error: e instanceof Error ? `${e.name}:${e.message}` : "unknown" });
            }
            if (searches >= 6 && errors / searches > 0.3) {
              stopLog.push(`ERROR_RATE_STOP ${errors}/${searches}`);
              rep = REPS + 1;
              break;
            }
          }
        }
        /** 🔴 중단 조건 — 1회차가 끝나면 해외 근사 지표(해외 결과 중 품번 포함)가 A 의 절반 이하인 변형을 멈춘다. */
        if (rep === 1) {
          const sum = (k: string) =>
            (runs as { rep: number; kind: string; overseasCode?: number; overseas?: number }[])
              .filter((r) => r.rep === 1 && r.kind === k)
              .reduce((a, r) => a + (r.overseasCode ?? 0), 0);
          for (const k of ["B", "C"]) {
            if (sum(k) <= sum("A") / 2) {
              stopped.add(k);
              stopLog.push(`OVERSEAS_STOP ${k}: overseasCode ${sum(k)} <= A ${sum("A")}/2`);
            }
          }
        }
      }

      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(
        join(OUT_DIR, "kids-sprint13-alias-ab-raw.json"),
        JSON.stringify({ capturedAt: new Date().toISOString(), actor: "apify/google-search-scraper", searches, pages, estUsd: +(pages * PAGE_USD).toFixed(4), errors, stopLog, variants: variants.map(({ label, a, b, c, alias, code }) => ({ label, a, b, c, alias, code })), runs }, null, 1),
      );
      expect(searches).toBeLessThanOrEqual(MAX_SEARCHES);
      expect(pages * PAGE_USD).toBeLessThanOrEqual(MAX_USD);
    },
    60 * 60_000,
  );
});
