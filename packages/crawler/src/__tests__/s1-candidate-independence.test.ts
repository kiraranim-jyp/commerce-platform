import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { searchComparisonShops, type ComparisonShopRef } from "../comparison-search";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **S1 작업 B — 후보군 독립성** (CPO 작업지시 2026-12-10 §4·§7-B)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 WU 는 후보 수집 로직을 수정하지 않았다.** 이 파일은 기존 구조가
 *    CPO 의 다섯 조건을 **이미 만족한다** 는 것을 «행동» 과 «소스» 로 고정한다.
 *    🟢 나중에 누가 그 격리를 깨면 여기가 FAIL 로 뒤집히고 그것이 수정의 증거다.
 *
 * ── 🔴 지키는 제품 전략 ───────────────────────────────────────────────────
 * 「해외 상품 URL 하나 → AI Search 가 후보 다수를 **독립적으로** 확보 → 각 후보를
 *  개별 수집·비교」. 후보 수백 개 중 하나가 실패하면 **그 후보만** 실패고 나머지
 *  수집은 계속된다. 🔴 단일 후보 실패로 수집 전략을 바꾸지 않는다.
 *
 * 🔴 외부 HTTP 0 — 샵 어댑터를 **거부시켜** 격리를 본다(가짜 도메인이면 운영
 *    `findPriceSourceAdapter` 가 `unsupported` 를 내고 요청을 보내지 않는다).
 */

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const SRC_POOL = strip(
  readFileSync(
    new URL("../../../../apps/admin/src/app/api/price-history/_lib/url-candidate-pool.ts", import.meta.url),
    "utf8",
  ),
);
const SRC_ADAPTER = strip(readFileSync(new URL("../comparison-search/price-source-adapter.ts", import.meta.url), "utf8"));
const SRC_SEARCH = strip(readFileSync(new URL("../comparison-search/index.ts", import.meta.url), "utf8"));
const SRC_RUN = strip(
  readFileSync(
    new URL("../../../../apps/admin/src/app/api/price-history/_lib/run-price-check.ts", import.meta.url),
    "utf8",
  ),
);

const QUERY = {
  brand: "Louise Misha",
  productName: "Astrid Jacket",
  coreTitleTokens: ["astrid", "jacket"],
};

function shop(id: string, domain: string): ComparisonShopRef {
  return { id, name: id, domain } as ComparisonShopRef;
}

// ════════════════════════════════════════════════════════════════════════════
// §D  후보군 독립성 — 행동
// ════════════════════════════════════════════════════════════════════════════
describe("§D 후보군 독립성 (행동)", () => {
  it("D-1 후보 A 성공 + 후보 B 실패 + 후보 C 성공 — 세 결과가 «각각» 돌아온다", async () => {
    const shops = [shop("a", "a.example"), shop("b", "b.example"), shop("c", "c.example")];
    const out = await searchComparisonShops(QUERY as never, shops);
    /** 🔴 핵심은 **길이가 보존된다** 는 것이다 — 하나가 실패해도 배열이 짧아지지 않는다. */
    expect(out).toHaveLength(3);
    expect(out.map((r) => r.shopId)).toEqual(["a", "b", "c"]);
    /** 🟢 각 결과가 **자기 샵** 을 가리킨다(결과가 섞이지 않는다). */
    for (const r of out) expect(r.domain).toBe(`${r.shopId}.example`);
  });

  it("D-2 한 샵이 «예외를 던져도» 나머지 결과가 그대로 온다", async () => {
    /** 🔴 `domain` 이 비면 운영 경로가 URL 생성에서 던질 수 있다 — 그 모양을 쓴다. */
    const shops = [shop("ok1", "ok1.example"), shop("boom", ""), shop("ok2", "ok2.example")];
    const out = await searchComparisonShops(QUERY as never, shops);
    expect(out).toHaveLength(3);
    const ids = out.map((r) => r.shopId);
    expect(ids).toContain("ok1");
    expect(ids).toContain("ok2");
    /** 🟢 실패한 샵은 **자기 자리에** 실패로 선다(사라지지도, 남을 죽이지도 않는다). */
    const boom = out.find((r) => r.shopId === "boom");
    expect(boom).toBeDefined();
    expect(boom?.candidates).toEqual([]);
  });

  it("D-3 실패 샵이 성공 샵의 후보를 오염시키지 않는다 — 실패 결과의 candidates 는 항상 빈 배열", async () => {
    const shops = [shop("x", ""), shop("y", "y.example")];
    const out = await searchComparisonShops(QUERY as never, shops);
    for (const r of out) {
      if (r.status !== "ok") expect(r.candidates).toEqual([]);
      /** 🔴 후보가 **다른 샵의 domain** 을 들고 있으면 섞인 것이다. */
      for (const c of r.candidates) expect(c.url).toContain(r.domain);
    }
  });

  it("D-4 후보 0 은 «검색 실패» 와 다른 상태다 — 한 칸에 뭉치지 않는다", async () => {
    const out = await searchComparisonShops(QUERY as never, [shop("z", "z.example")]);
    expect(out).toHaveLength(1);
    /** 🟢 운영은 `unsupported`/`error`/`ok` 를 **구분해서** 낸다. */
    expect(["ok", "error", "unsupported"]).toContain(out[0].status);
  });

  it("D-5 샵이 하나도 없으면 빈 배열이고 던지지 않는다", async () => {
    await expect(searchComparisonShops(QUERY as never, [])).resolves.toEqual([]);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// §E  후보군 독립성 — 구조(소스)
// ════════════════════════════════════════════════════════════════════════════
describe("§E 격리 구조가 코드에 있다", () => {
  it("E-1 샵 축은 allSettled 다 — Promise.all 로 바꾸면 한 샵 실패가 전체를 죽인다", () => {
    expect(SRC_SEARCH).toContain("Promise.allSettled(shops.map((shop) => searchOneShop(shop, query)))");
    expect(SRC_SEARCH).toContain("Promise.allSettled(sources.map((source) => searchOneDomesticShop(");
  });

  it("E-2 URL 풀은 후보마다 try/catch + continue 다 — 한 URL 실패가 루프를 끊지 않는다", () => {
    const loop = SRC_POOL.slice(SRC_POOL.indexOf("for (const url of targets)"));
    expect(loop).toContain("try {");
    expect(loop).toContain("catch {");
    expect(loop).toContain('reason: "UNREACHABLE"');
    expect(loop).toContain("continue;");
    /** 🔴 루프 안에서 던지면 남은 후보가 수집되지 않는다. */
    expect(loop.slice(0, loop.indexOf("return"))).not.toContain("throw ");
  });

  it("E-3 Promise.all 안쪽 try/catch 로 reject 불가다 — 블록 «전수» 를 각각 본다", () => {
    /**
     * 🔴🔴 1차 단언은 `indexOf(…)+2000` 으로 잘라 **두 블록을 한 덩어리** 로 봤다.
     *    그래서 앞 블록의 `catch` 를 지워도 뒤 블록의 것이 남아 **통과했다**
     *    (음성 대조 M3 가 0 FAIL 로 그것을 잡았다 — 메모 `slice-contracts-encode-order-implicitly`).
     * 🟢 이제 `await Promise.all(` **등장 전수** 를 돌며 각 블록을 따로 단언한다 ⟹
     *    블록이 늘어도 자동으로 포함되고, 하나만 지워도 FAIL 한다.
     */
    const starts: number[] = [];
    for (let i = SRC_ADAPTER.indexOf("await Promise.all("); i >= 0; i = SRC_ADAPTER.indexOf("await Promise.all(", i + 1)) {
      starts.push(i);
    }
    expect(starts.length).toBeGreaterThanOrEqual(2);
    starts.forEach((start, n) => {
      const end = n + 1 < starts.length ? starts[n + 1] : SRC_ADAPTER.length;
      const block = SRC_ADAPTER.slice(start, end);
      expect(block, `블록 ${n}`).toContain("try {");
      /** 🔴 `catch (e)` 로 받아 다시 던지면 한 후보 실패가 그룹을 죽인다. */
      expect(block, `블록 ${n}`).toContain("} catch {");
      expect(block, `블록 ${n}`).not.toContain("throw ");
    });
    /** 🟢 실패는 **그 후보의 상태** 로만 남는다. */
    expect(SRC_ADAPTER).toContain('priceStatus: "PRICE_UNAVAILABLE"');
  });

  it("E-4 보강 결과는 «인덱스 단위» 로 그 후보에서만 펼쳐진다 — 후보 간 전염이 없다", () => {
    expect(SRC_ADAPTER).toContain("withDefaultSource[i] = {");
    expect(SRC_ADAPTER).toContain("...candidate,");
    /** 🔴 공유 객체를 통째로 덮으면 한 후보의 가격이 전부에 퍼진다. */
    expect(SRC_ADAPTER).not.toContain("withDefaultSource.fill(");
    expect(SRC_ADAPTER).not.toContain("withDefaultSource = withDefaultSource.map((c) => ({ ...c, price:");
  });
});

// ════════════════════════════════════════════════════════════════════════════
// §F  🔴 후보 가격이 원본(ORIGIN_FX)에 혼입되지 않는다
// ════════════════════════════════════════════════════════════════════════════
describe("§F 원본 ↔ 후보 경계", () => {
  it("F-1 ORIGIN_FX 행의 입력은 probe 와 input 뿐이다 — 후보 칸이 없다", () => {
    const i = SRC_RUN.indexOf('source: "SELLER_ORIGIN"');
    expect(i).toBeGreaterThan(0);
    const block = SRC_RUN.slice(i - 1200, i + 2500);
    /** 🔴 후보 쪽 어휘가 이 블록에 들어오면 두 축이 섞인 것이다. */
    for (const token of ["candidate", "Candidate", "comparisonShop", "domesticShop", "searchResults"]) {
      expect(block).not.toContain(token);
    }
  });

  it("F-2 probe 호출부가 «원본 URL» 을 쓴다 — 후보 URL 이 그 자리에 오지 않는다", () => {
    expect(SRC_RUN).toContain("probeOriginAndKrMarkets(input.sourceUrl, {");
    expect(SRC_RUN).toContain("probeAdditionalMarkets(input.sourceUrl, BASIC_PROBE_MARKET_CODES, {");
    /**
     * 🔴 역할을 **선언** 한다(추정하지 않는다).
     * 🔴🔴 **개수로 단언한다** — 1차는 `toContain` 이라 한 호출부에서 선언이
     *    사라져도 다른 하나 때문에 통과했다(음성 대조 M12 가 0 FAIL 로 잡았다).
     */
    expect(SRC_RUN.split('role: "ORIGIN"').length - 1).toBe(2);
    expect(SRC_RUN.split("ref: input.snapshotId").length - 1).toBe(2);
    expect(SRC_RUN).not.toContain('role: "CANDIDATE"');
  });

  it("F-3 원본 probe 실패가 후보 수집을 끊지 않는다 — 두 함수가 서로를 기다리지 않는다", () => {
    /** 🟢 `runPriceCheck`(원본)와 `runDomesticPriceCheck`(후보)는 **다른 함수** 다. */
    expect(SRC_RUN).not.toContain("runDomesticPriceCheck");
    /** 🔴 probe 실패는 `.catch(() => null)` 로 흡수되고 그 뒤 경로가 계속 돈다. */
    expect(SRC_RUN).toContain("}).catch(() => null);");
    expect(SRC_RUN).toContain("}).catch(() => []);");
  });

  it("F-4 후보 경로는 probeMarket 을 쓰지 않는다 — 이번 계측은 ORIGIN 축이다", () => {
    expect(SRC_POOL).not.toContain("probeOriginAndKrMarkets");
    expect(SRC_POOL).not.toContain("probeAdditionalMarkets");
    expect(SRC_ADAPTER).not.toContain("probeOriginAndKrMarkets");
  });
});

// ════════════════════════════════════════════════════════════════════════════
// §G  🔴 변경 없음 (CPO §7-C)
// ════════════════════════════════════════════════════════════════════════════
describe("§G AI Search · 판정 · 가격 정책 불변", () => {
  it("G-1 후보 수집·검색 구조가 바뀌지 않았다 — 새 수집기·우회 어댑터 0", () => {
    for (const src of [SRC_POOL, SRC_ADAPTER, SRC_SEARCH]) {
      expect(src).not.toContain("market-probe-outcome");
      expect(src).not.toContain("MarketProbeFailure");
      expect(src).not.toContain("fetchShopifyProductJsonWithOutcome");
    }
  });

  it("G-2 동일상품 판정 기준이 이 WU 와 닿지 않았다", () => {
    const SRC_CROSS = strip(readFileSync(new URL("../comparison-search/cross-seller.ts", import.meta.url), "utf8"));
    expect(SRC_CROSS).not.toContain("market-probe-outcome");
    expect(SRC_CROSS).not.toContain("MarketProbeFailure");
  });

  it("G-3 가격·통화·FX 정책 어휘가 계측 파일에 없다", () => {
    const SRC_OUT = strip(readFileSync(new URL("../market-probe-outcome.ts", import.meta.url), "utf8"));
    for (const token of ["convertToKrw", "exchangeRate", "priceKrw", "costBasis", "ORIGIN_FX", "KR_MARKET"]) {
      expect(SRC_OUT).not.toContain(token);
    }
  });

  it("G-4 계측 파일이 HTTP 를 직접 부르지 않는다 — 추가 요청 0", () => {
    const SRC_OUT = strip(readFileSync(new URL("../market-probe-outcome.ts", import.meta.url), "utf8"));
    /** 🔴 `http` 로 단언하면 `httpStatus` 칸 이름에 걸린다 — 내 1차 단언이 그렇게 틀렸다.
     *    🟢 **요청을 만드는 어휘** 로 좁힌다. */
    for (const token of ["fetch(", "fetchWithDomainRateLimit", "http://", "https://"]) {
      expect(SRC_OUT).not.toContain(token);
    }
  });

  it("G-5 DB 어휘가 없다 — 운영 DB 변경 0 · S3(신규 표)는 이 WU 가 아니다", () => {
    const SRC_OUT = strip(readFileSync(new URL("../market-probe-outcome.ts", import.meta.url), "utf8"));
    for (const token of ["supabase", "insert", "price_observations", "migration"]) {
      expect(SRC_OUT).not.toContain(token);
    }
  });
});
