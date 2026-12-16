import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { universalExtract } from "@commerce/crawler";
import { fetchPlainHtmlWithFinalUrlDetailed } from "@commerce/crawler/src/shopify-product-json";
import { extractSiteBrandName } from "@commerce/crawler/src/site-brand-name";
import { resolveBrandName } from "@commerce/crawler/src/brand-resolver";
import { launchChromium } from "@commerce/crawler/src/browser-launcher";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵 C14-ORIGIN-HTML-RECOVERY-01 — 실제 페이지 재생 하니스(🔴 기본 SKIP · `C14_LIVE=1` 일 때만)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 이 세션에서는 실행하지 못했다 — 네트워크 정책이 bobochoses.co.jp · kihanan.com 을 막는다
 *    (프록시 403 · 사이트 응답 아님 · 환경 변경 요청은 거절됨). 호스트가 허용된 환경에서
 *    `C14_LIVE=1` 로 한 번 돌리면 아래가 전부 나온다. 🔴 우회·인증·쿠키 0.
 *
 *  ① 운영 fetch 경로(fetchPlainHtmlWithFinalUrlDetailed) — 상태·최종 URL·HTML 원문 보존
 *  ② Shopify 공개 상품 JSON(`.json`) — vendor 원문
 *  ③ 정상 브라우저(운영 launchChromium) JavaScript 실행 후 DOM
 *  ④ 두 HTML 각각에서 og:site_name · Organization.name · Product.brand · 사이트 이름 회수 결과
 *  ⑤ 운영 원본 추출(universalExtract) — productData.brand · siteBrandName
 *  산출물: `artifacts/c14-origin/` (raw-response.html · rendered-dom.html · product.json · report.json)
 */

const LIVE = process.env.C14_LIVE === "1";
const ORIGIN = "https://bobochoses.co.jp/products/b226ac117-b-c-embossed-tracksuit-jacket";
const CANDIDATE = "https://kihanan.com/products/drop2-2026aw-bobochoses-b-c-embossed-tracksuit-jacket-b226ac117";
const OUT = join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..", "artifacts", "c14-origin");

const ogSiteName = (html: string) =>
  /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ??
  /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i.exec(html)?.[1] ??
  null;

function jsonLdNames(html: string): { organization: string[]; productBrand: string[] } {
  const organization: string[] = [];
  const productBrand: string[] = [];
  for (const b of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(b[1]);
    } catch {
      continue;
    }
    const root = parsed as { "@graph"?: unknown };
    const nodes = Array.isArray(parsed) ? parsed : Array.isArray(root["@graph"]) ? (root["@graph"] as unknown[]) : [parsed];
    for (const n of nodes as { "@type"?: unknown; name?: unknown; brand?: unknown }[]) {
      const types = Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]];
      if (types.includes("Organization") && typeof n.name === "string") organization.push(n.name);
      if (types.includes("Product")) {
        const brand = n.brand as { name?: unknown } | string | undefined;
        const v = typeof brand === "string" ? brand : typeof brand?.name === "string" ? brand.name : null;
        if (v) productBrand.push(v);
      }
    }
  }
  return { organization, productBrand };
}

const fieldsOf = (html: string) => ({
  ogSiteName: ogSiteName(html),
  ...jsonLdNames(html),
  siteBrandName: extractSiteBrandName(html),
});

describe.skipIf(!LIVE)("C14 원본/후보 실제 페이지 재생(C14_LIVE=1)", () => {
  it("원본·후보 HTML · 렌더 DOM · Shopify JSON · 운영 추출 결과를 산출물로 남긴다", async () => {
    mkdirSync(OUT, { recursive: true });
    const report: Record<string, unknown> = { capturedAt: new Date().toISOString(), origin: ORIGIN, candidate: CANDIDATE };

    const raw = await fetchPlainHtmlWithFinalUrlDetailed(ORIGIN);
    report.rawFetch = raw.ok ? { ok: true, finalUrl: raw.finalUrl, bytes: raw.html.length } : raw;
    if (raw.ok) {
      writeFileSync(join(OUT, "raw-response.html"), raw.html);
      report.rawFields = fieldsOf(raw.html);
    }

    try {
      const res = await fetch(`${ORIGIN}.json`);
      const body = res.ok ? ((await res.json()) as { product?: { vendor?: string; product_type?: string; tags?: string } }) : null;
      report.shopifyJson = { status: res.status, vendor: body?.product?.vendor ?? null, vendorResolution: resolveBrandName(body?.product?.vendor ?? undefined) ?? null };
      if (body) writeFileSync(join(OUT, "product.json"), JSON.stringify(body, null, 2));
    } catch (e) {
      report.shopifyJson = { error: String(e) };
    }

    try {
      /** 🟢 운영 크롤러의 브라우저 실행기 그대로(별도 설치·옵션 0). */
      const browser = await launchChromium();
      const pageObj = await browser.newPage();
      const resp = await pageObj.goto(ORIGIN, { waitUntil: "networkidle", timeout: 60_000 });
      const dom = await pageObj.content();
      await browser.close();
      writeFileSync(join(OUT, "rendered-dom.html"), dom);
      report.rendered = { status: resp?.status() ?? null, bytes: dom.length, fields: fieldsOf(dom) };
    } catch (e) {
      report.rendered = { error: String(e) };
    }

    const extracted = await universalExtract(ORIGIN);
    report.universalExtract = { brand: extracted.productData.brand ?? null, siteBrandName: extracted.productData.siteBrandName ?? null };

    try {
      const res = await fetch(`${CANDIDATE}.json`);
      const body = res.ok ? ((await res.json()) as { product?: { vendor?: string } }) : null;
      report.candidateShopifyJson = { status: res.status, vendor: body?.product?.vendor ?? null };
    } catch (e) {
      report.candidateShopifyJson = { error: String(e) };
    }

    writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
    console.log("[C14-LIVE]", JSON.stringify(report, null, 2));
    expect(report.capturedAt).toBeTruthy();
  }, 180_000);
});
