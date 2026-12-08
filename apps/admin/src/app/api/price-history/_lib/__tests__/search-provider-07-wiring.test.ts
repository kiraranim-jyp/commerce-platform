import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildDiscoverySearchQuery } from "@commerce/crawler/src/discovery-core/query-planner";
import type { ProductIdentity } from "@commerce/crawler/src/discovery-core/types";
import { describe, expect, it, vi } from "vitest";
import { stripComments } from "@/app/pipeline/commerce/__tests__/source-text";
import { isTransientShopId, TRANSIENT_SHOP_IDS, WEB_SEARCH_SHOP_ID } from "../transient-candidates";
import { collectWebSearchUrls, MAX_SEARCHES_PER_PRODUCT } from "../web-search-pool";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🟢🟢🟢 DISCOVERY-SEARCH-PROVIDER-07 — **Single Query 운영 배선 계약**
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * CPO 확정(2026-10-27). 🔴 이 파일이 지키는 것은 **여섯** 이다:
 * ```
 * ① Query 는 `"{MODEL_CODE}"` **하나** 이고 owner 도 하나다
 * ② **1 Product = 1 Search** — 재시도·2차 질의·fallback 이 **없다**
 * ③ 「못 물어봤다」와 「결과 없다」를 **가른다**(실패를 0 으로 적지 않는다)
 * ④ 산출은 **일시 후보** 다 — `TRANSIENT_SHOP_IDS` 에 들어가 저장이 끊긴다
 * ⑤ 출처가 **여섯 번째 값** 으로 갈린다(유일한 유료 경로를 섞지 않는다)
 * ⑥ 🔴 **MODEL_CODE → SAME 이 아니다** — 판정 로직에 품번 지름길이 생기지 않는다
 * ```
 */

const LIB = join(__dirname, "..");
const src = (f: string) => stripComments(readFileSync(join(LIB, f), "utf8").replace(/\r\n/g, "\n"));

function identity(p: Partial<ProductIdentity>): ProductIdentity {
  return {
    brand: null,
    productName: null,
    productType: null,
    genderAge: null,
    color: null,
    size: null,
    season: null,
    productCode: null,
    sourceUrl: "",
    sourceSite: null,
    sourceCountry: null,
    market: null,
    ...p,
  };
}

describe("SP-07 §① Query — owner 는 하나이고 모양이 고정이다", () => {
  /**
   * 🔴🔴 **QUERY-ARCH-01(2026-10-28)에서 이 두 계약이 «의도적으로» 뒤집혔다.**
   *
   * 아래 원래 문구는 「품번이 있으면 정확히 `"{MODEL_CODE}"`」 · 「품번이 없으면
   * 질의를 만들지 않는다」였다. 🔴 E2E-HISTORY-10 이 그 설계의 대가를 실측했다 —
   * **히스토리 상품 10건 중 8건에서 Search 가 «실행되지 않았다»**(`NO_MODEL_CODE`).
   *
   * 🟢 그래서 CPO 가 품번 중심 Query 를 폐기하고 **복합 Query 하나** 로 바꿨다.
   *    계약을 **지우지 않고 방향을 뒤집어** 남긴다 — 되돌아가면 여기가 FAIL 한다.
   */
  it("🔵 품번이 있으면 **품번을 쓰되 단독으로 쓰지 않는다**", () => {
    const only = buildDiscoverySearchQuery(identity({ productCode: "B226AC010" }))!;
    expect(only).toContain('"B226AC010"');
    /** 🔴 브랜드·상품명·색상이 있으면 **질의에 같이 들어간다**(전에는 버려졌다). */
    const rich = buildDiscoverySearchQuery(
      identity({ productCode: "B226AC010", brand: "Bobo Choses", productName: "Booty Ghosts", color: "Grey" }),
    )!;
    expect(rich).toContain('"B226AC010"');
    expect(rich).toContain('"Bobo Choses"');
    expect(rich).toContain("Booty");
    expect(rich, "품번 하나로 쪼그라들면 E2E-HISTORY-10 의 결함으로 되돌아간다").not.toBe('"B226AC010"');
  });

  it("🔵 품번이 **없어도** 질의가 선다 — 단, 재료가 전무하면 만들지 않는다", () => {
    const q = buildDiscoverySearchQuery(identity({ brand: "Bobo Choses", productName: "Booty Ghosts" }));
    expect(q, "품번 없는 상품에서 Search 가 0 이 된다").not.toBeNull();
    expect(q!).toContain('"Bobo Choses"');
    /** 🔴 브랜드도 상품명도 없으면 **여전히** 만들지 않는다(신호만 남기지 않는다). */
    expect(buildDiscoverySearchQuery(identity({ productCode: "   " }))).toBeNull();
  });

  it("🔴 검색 생산자는 질의 문자열을 **직접 조립하지 않는다**(owner 하나)", () => {
    const code = src("web-search-pool.ts");
    /**
     * 🔵 2026-12-07 — 운영 owner 가 **`buildRequiredInfoQuery`**(필수 파라미터 정책)로
     *    교체됐다. 🔴 성질은 **그대로** 다 — 조립은 planner 안에서만 한다.
     */
    expect(code).toContain("buildRequiredInfoQuery");
    /** 🔴 품번을 따옴표로 감싸는 코드가 이 파일에 **또** 있으면 owner 가 둘이 된다. */
    expect(code).not.toMatch(/`"\$\{[^}]*code[^}]*\}"`/i);
  });
});

describe("SP-07 §② 1 Product = 1 Search", () => {
  it("상한 상수가 **1** 이다", () => {
    expect(MAX_SEARCHES_PER_PRODUCT).toBe(1);
  });

  it("성공해도 실패해도 검색 호출은 **정확히 1회** 다", async () => {
    let calls = 0;
    const ok = await collectWebSearchUrls({
      /**
       * 🔵 **브랜드가 AI Search 진입 필수조건이다**(CEO·CPO 확정 2026-12-07) — 그래서
       *    이 fixture 에 브랜드가 들어왔다. 🔴 지우면 `NO_BRAND` 로 **검색이 돌지 않는다**
       *    (그 상태는 **정상 skip** 이고 `failed: false` 다 — 실패로 읽지 않는다).
       * 🔴 질의 자체는 **품번 단독** 이다 — 브랜드는 **진입 조건** 이고 검색어가 아니다.
       */
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      search: async () => {
        calls += 1;
        return ["https://shop.example/products/a"];
      },
    });
    expect(calls).toBe(1);
    expect(ok.metrics.searches).toBe(1);
    expect(ok.urls).toEqual(["https://shop.example/products/a"]);

    calls = 0;
    const bad = await collectWebSearchUrls({
      /**
       * 🔵 **브랜드가 AI Search 진입 필수조건이다**(CEO·CPO 확정 2026-12-07) — 그래서
       *    이 fixture 에 브랜드가 들어왔다. 🔴 지우면 `NO_BRAND` 로 **검색이 돌지 않는다**
       *    (그 상태는 **정상 skip** 이고 `failed: false` 다 — 실패로 읽지 않는다).
       * 🔴 질의 자체는 **품번 단독** 이다 — 브랜드는 **진입 조건** 이고 검색어가 아니다.
       */
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      search: async () => {
        calls += 1;
        throw new Error("boom");
      },
    });
    /** 🔴 **재시도가 없다** — 실패해도 한 번이다. */
    expect(calls).toBe(1);
    expect(bad.metrics.failed).toBe(true);
  });

  it("🔴 결과가 적어도 **2차 질의를 만들지 않는다** — 코드에 fallback 분기가 없다", async () => {
    const queries: string[] = [];
    await collectWebSearchUrls({
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses", productName: "Booty Ghosts" }),
      search: async (q) => {
        queries.push(q);
        return [];
      },
    });
    /**
     * 🔴 **검색은 여전히 «한 번» 이다**(QUERY-ARCH-01 §2-1). 바뀐 것은 질의의 «내용»
     *    뿐이고 **개수가 아니다** — 그래서 길이 1 을 그대로 단언한다.
     */
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain('"B226AC010"');
    expect(queries[0]).toContain('"Bobo Choses"');
    /** 🔴 소스에도 2차 검색 어휘가 없어야 한다(나중에 조용히 생기는 자리다). */
    const code = src("web-search-pool.ts");
    for (const w of ["retry", "fallback", "secondQuery", "widen"]) {
      expect(code.toLowerCase(), w).not.toContain(w.toLowerCase());
    }
  });
});

describe("SP-07 §③ 「못 물어봤다」와 「결과 없다」를 가른다", () => {
  /**
   * ════════════════════════════════════════════════════════════════════════════
   * 🔵🔵🔵 **브랜드는 AI Search «진입 조건» 이다**(CEO·CPO 확정 2026-12-07)
   * ════════════════════════════════════════════════════════════════════════════
   *
   * 🔴🔴 **이 절의 이전 계약(「브랜드만 있어도 검색한다」)은 폐기됐다.** 그 계약은
   *    QUERY-ARCH-01 시점의 정책이고, 지금은 **브랜드가 필수** 다. 🔴 그 폐기를
   *    「계약을 느슨하게 했다」로 읽지 않는다 — **조건이 하나 늘었다**.
   *
   * 🔵 CEO 원칙 — 「원상품 JSON 에서 브랜드를 확인할 수 없으면 **사용자에게 안내하고
   *    AI Search 를 패스한다**」. 🔴 **품번이 있다는 이유로 우회하지 않는다**(CPO 명시).
   *
   * 🟢 **유지되는 것과 바뀌는 것을 가른다**:
   * ```
   * 유지  질의는 **품번 단독** · 1 Product = 1 Search · 품번 없는 fallback 금지
   * 바뀜  **브랜드가 없으면 그 전에 멈춘다**(검색어에 브랜드를 «넣는» 것이 아니다)
   * ```
   *
   * 🔴 **가드 우선순위**(CPO 확정) — ① `NO_BRAND` → ② `NO_MODEL_CODE` →
   *    ③ `NOT_CONFIGURED` → ④ 검색 실행. 🔴 그리고 **skip 은 실패가 아니다**(`failed:false`).
   */
  it("🔵 브랜드가 없으면 품번이 있어도 `NO_BRAND` 다 — 진입 조건이다", async () => {
    /** 🔴 전 정책에서는 이 입력이 검색을 돌렸다. 이제는 **묻지 않는다**. */
    const noBrand = await collectWebSearchUrls({
      identity: identity({ productCode: "B226AC010" }),
      search: async () => ["x"],
    });
    expect(noBrand.metrics.skipped).toBe("NO_BRAND");
    expect(noBrand.metrics.searches).toBe(0);
    expect(noBrand.urls).toEqual([]);
    /** 🔴 **정상 skip 이므로 실패가 아니다** — 실패로 적으면 화면이 오류로 읽는다. */
    expect(noBrand.metrics.failed).toBe(false);
  });

  /**
   * 🔴🔴 **이 계약은 세 번 뒤집혔다 — 이력을 남긴다**(다음 사람이 다시 흔들지 않게):
   * ```
   * ① QUERY-ARCH-01   품번 없어도 검색      (품번 필수 철회)
   * ② 2026-12-07 ⒜    브랜드만 있어도 검색   🔴 CPO 가 **자기 정정으로 폐기**
   * ③ 2026-12-07 최종  **brand AND (code OR productName)**   ← 지금 이것이다
   * ```
   * 🔵 ②를 폐기한 이유 — `"Bobo Choses" 국내해외 동일상품 판매처` 는 **브랜드 판매처
   *    검색** 이고 **특정 상품의 동일상품 후보 검색이 아니다**(CPO 문장).
   * 🔴 그래서 지금은 **차단** 을 단언한다. 기대값을 낮춘 것이 아니라 **정책이 반대** 다.
   */
  it("🔵 브랜드만 있으면 질의가 서도 «검색하지 않는다» — 상품 특정 정보가 없다", async () => {
    /**
     * 🔴🔴 **입력을 명시한다**(CPO 요구) — `identity()` 는 **모든 칸을 null 로** 채우므로
     *    이 입력에는 **브랜드 하나뿐** 이다(productName · productType · color · size ·
     *    season · productCode **전부 null**). ⟹ 「브랜드 외 상품정보가 질의를 만들었다」가
     *    **아니고**, 문자 그대로 **브랜드 단독** 으로 질의가 선다.
     */
    const search = vi.fn(async () => ["x"]);
    const r = await collectWebSearchUrls({ identity: identity({ brand: "Bobo Choses" }), search });
    expect(r.metrics.skipped).toBe("NO_PRODUCT_IDENTIFIER");
    /** 🔴🔴 **provider 를 부르지 않는다** — 개수로 단언한다(「에러가 없다」가 아니다). */
    expect(search).toHaveBeenCalledTimes(0);
    expect(r.metrics.searches).toBe(0);
    /** 🔴 정상 skip 이므로 **실패가 아니다**. */
    expect(r.metrics.failed).toBe(false);
    /** 🔴 질의를 **만들지도 않는다** — 남겨 두면 다음 사람이 그것을 쓴다. */
    expect(r.metrics.query).toBeNull();
  });

  it("🔵 둘 다 있으면 검색이 1회 돈다 — 그리고 그때만 돈다", async () => {
    const ok = await collectWebSearchUrls({
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      search: async () => ["x"],
    });
    expect(ok.metrics.skipped).toBeNull();
    expect(ok.metrics.searches).toBe(1);

    /** 🔴 아무 재료도 없으면 **브랜드 축이 먼저** 막는다(우선순위 ①). */
    const none = await collectWebSearchUrls({ identity: identity({}), search: async () => ["x"] });
    expect(none.metrics.skipped).toBe("NO_BRAND");
    expect(none.metrics.searches).toBe(0);
    expect(none.urls).toEqual([]);
  });

  it("🔴 토큰이 없으면 `NOT_CONFIGURED` — **「결과 0」이 아니다**", async () => {
    /** 🔵 브랜드·품번이 **둘 다 있는** 상태에서만 Provider 설정을 묻는다(가드 우선순위 ③). */
    const r = await collectWebSearchUrls({
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      token: "",
    });
    expect(r.metrics.skipped).toBe("NOT_CONFIGURED");
    expect(r.metrics.searches).toBe(0);
    expect(r.metrics.failed).toBe(false);

    /**
     * 🔴🔴 **브랜드가 없으면 `NO_BRAND` 가 «먼저» 다**(가드 우선순위 ①).
     * 🟢 토큰도 없는 상태인데 `NOT_CONFIGURED` 가 아니라 `NO_BRAND` 가 나와야 한다 —
     *    「설정이 없어서 못 물었다」와 「물을 자격이 없다」는 **다른 사유** 다.
     */
    const noBrand = await collectWebSearchUrls({
      identity: identity({ productCode: "B226AC010" }),
      token: "",
    });
    expect(noBrand.metrics.skipped).toBe("NO_BRAND");
    expect(noBrand.metrics.failed).toBe(false);
  });

  it("🔴 실패는 `failed: true` 로 남는다 — 빈 결과와 **구별된다**", async () => {
    const failed = await collectWebSearchUrls({
      /**
       * 🔵 **브랜드가 AI Search 진입 필수조건이다**(CEO·CPO 확정 2026-12-07) — 그래서
       *    이 fixture 에 브랜드가 들어왔다. 🔴 지우면 `NO_BRAND` 로 **검색이 돌지 않는다**
       *    (그 상태는 **정상 skip** 이고 `failed: false` 다 — 실패로 읽지 않는다).
       * 🔴 질의 자체는 **품번 단독** 이다 — 브랜드는 **진입 조건** 이고 검색어가 아니다.
       */
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      search: async () => {
        throw new Error("HTTP 500");
      },
    });
    const empty = await collectWebSearchUrls({
      /**
       * 🔵 **브랜드가 AI Search 진입 필수조건이다**(CEO·CPO 확정 2026-12-07) — 그래서
       *    이 fixture 에 브랜드가 들어왔다. 🔴 지우면 `NO_BRAND` 로 **검색이 돌지 않는다**
       *    (그 상태는 **정상 skip** 이고 `failed: false` 다 — 실패로 읽지 않는다).
       * 🔴 질의 자체는 **품번 단독** 이다 — 브랜드는 **진입 조건** 이고 검색어가 아니다.
       */
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      search: async () => [],
    });
    expect(failed.metrics.failed).toBe(true);
    expect(empty.metrics.failed).toBe(false);
    expect(failed.urls).toEqual(empty.urls);
    /** 🔴 **URL 이 같아도 상태가 다르다** — 그 차이가 사라지면 거짓 결론이 난다. */
    expect(failed.metrics).not.toEqual(empty.metrics);
  });

  it("🔴 토큰이 로그/반환값에 **실리지 않는다**", async () => {
    const r = await collectWebSearchUrls({
      /**
       * 🔵 **브랜드가 AI Search 진입 필수조건이다**(CEO·CPO 확정 2026-12-07) — 그래서
       *    이 fixture 에 브랜드가 들어왔다. 🔴 지우면 `NO_BRAND` 로 **검색이 돌지 않는다**
       *    (그 상태는 **정상 skip** 이고 `failed: false` 다 — 실패로 읽지 않는다).
       * 🔴 질의 자체는 **품번 단독** 이다 — 브랜드는 **진입 조건** 이고 검색어가 아니다.
       */
      identity: identity({ productCode: "B226AC010", brand: "Bobo Choses" }),
      token: "SECRET-TOKEN-VALUE",
      search: async () => [],
    });
    expect(JSON.stringify(r)).not.toContain("SECRET-TOKEN-VALUE");
    const code = src("web-search-pool.ts");
    /** 🔴 오류 본문/응답 URL 을 찍으면 토큰이 새어 나간다(토큰이 쿼리스트링에 있다). */
    expect(code).not.toContain("console.log");
    expect(code).not.toContain("res.url");
  });
});

describe("SP-07 §④⑤ 일시 후보 · 출처 분리", () => {
  it("웹 검색 샵 id 가 **저장 차단 집합** 에 있다", () => {
    expect(TRANSIENT_SHOP_IDS.has(WEB_SEARCH_SHOP_ID)).toBe(true);
    expect(isTransientShopId(WEB_SEARCH_SHOP_ID)).toBe(true);
    /** 🔴 집합 전수 — 숫자만 고쳐 통과하는 길을 막는다. */
    for (const id of TRANSIENT_SHOP_IDS) expect(isTransientShopId(id)).toBe(true);
  });

  it("🔴 출처가 **여섯 번째 값** 으로 갈린다 — 「그 외는 Gemini」로 두지 않는다", () => {
    const code = src("run-domestic-price-check.ts");
    expect(code).toContain('"WEB_SEARCH"');
    expect(code).toContain("WEB_SEARCH_SHOP_ID");
    expect(code).toContain("webSearchEvidence");
    /** 🔴 유료 경로의 HTTP 를 다른 칸에 합산하지 않는다. */
    expect(code).toContain("webSearchPriceEnrichCalls");
  });

  it("🔴 **후보 생성 코드를 새로 만들지 않았다** — 기존 pool 을 그대로 쓴다", () => {
    const pool = src("web-search-pool.ts");
    for (const w of ["factsFromProductUrl", "withConfidence", "enrichCandidatePrices", "classifyUrlShape"]) {
      expect(pool, w).not.toContain(w);
    }
    const runner = src("run-domestic-price-check.ts");
    /** 🟢 웹 검색 URL 은 기존 `collectUrlCandidatePool` 로 들어간다. */
    expect(runner).toMatch(/shopId: WEB_SEARCH_SHOP_ID/);
  });
});

describe("SP-07 §⑥ 🔴🔴 Search 와 Identity 를 섞지 않는다", () => {
  it("검색 생산자에 판정 어휘가 **하나도 없다**", () => {
    const code = src("web-search-pool.ts");
    for (const w of ["SAME", "DIFFERENT", "matchTruth", "priceTier", "crossSeller", "verdict"]) {
      expect(code, w).not.toContain(w);
    }
  });

  it("🔴 Query owner 파일도 **판정을 하지 않는다**", () => {
    const planner = stripComments(
      readFileSync(
        join(LIB, "../../../../../../../packages/crawler/src/discovery-core/query-planner.ts"),
        "utf8",
      ).replace(/\r\n/g, "\n"),
    );
    for (const w of ["matchTruth", "priceTier", "SAME_MIN_AXES", "crossSeller"]) {
      expect(planner, w).not.toContain(w);
    }
  });
});

describe("SP-07 §호출부 — 켜는 곳이 «하나» 다", () => {
  /**
   * 🔴🔴 **이 계약이 비용을 지킨다.** `runDomesticPriceCheck` 호출부는 넷이고
   *    그중 **셋은 일괄/자동 경로** 다(스냅샷 생성 · 가격 재확인 · 일괄 트리거).
   *    거기서 켜지면 검색 과금이 **상품 수만큼** 곱해진다.
   */
  const CALLERS = [
    { file: "../check/route.ts", on: true },
    { file: "./trigger-domestic-price-check.ts", on: false },
    { file: "./run-price-check.ts", on: false },
    { file: "../../snapshots/route.ts", on: false },
  ] as const;

  it("`webSearch: true` 는 **「지금 확인」 라우트 하나** 에만 있다", () => {
    for (const c of CALLERS) {
      const code = stripComments(readFileSync(join(LIB, c.file), "utf8").replace(/\r\n/g, "\n"));
      if (c.on) expect(code, c.file).toContain("webSearch: true");
      else expect(code, `${c.file} 가 유료 검색을 켰다`).not.toContain("webSearch");
    }
  });

  /**
   * 🔴🔴🔴 E2E-05 — **공급 구간이 운영에서 침묵하면 안 된다.**
   *
   * `judgeDomesticCandidate` 의 `NO_CANDIDATES` 는 **로그 없이 `continue`** 한다.
   * SP-07 이 pool 지표를 안 찍던 동안 「Search 10건 → 화면 0」의 **사이가 보이지 않았고**,
   * E2E-03·E2E-04 가 그 공백 위에서 **두 번 잘못된 원인을 짚었다.**
   * 🟢 형제 생산자 셋(WU-132 · CORE-2R4 · WU-130)은 처음부터 찍고 있었다 —
   *    이 계약이 그 **비대칭** 을 막는다.
   */
  it("🔴🔴 웹 검색 경로는 **Search 지표와 pool 지표를 둘 다** 로그로 남긴다", () => {
    const runner = stripComments(
      readFileSync(join(LIB, "./run-domestic-price-check.ts"), "utf8").replace(/\r\n/g, "\n"),
    );
    expect(runner, "검색 지표 로그가 없다").toContain("[SP07-websearch]");
    expect(runner, "pool 지표 로그가 없다 — 공급 구간이 다시 침묵한다").toContain("[SP07-pool]");
    const at = runner.indexOf("[SP07-pool]");
    const block = runner.slice(at, at + 1200);
    /**
     * 🔴 **왜 빠졌는지** 가 없으면 숫자만 남아 원인을 못 가른다.
     * 🔴 **칸 이름(`k:`)으로** 본다 — 1차에 `k` 만 봤더니 `metrics.dropped.map` 이
     *    매칭돼서 **칸을 지워도 통과** 했다(변이 P2 가 잡았다).
     */
    for (const k of ["supplied", "accepted", "usable", "miEligible", "dropped", "hosts"]) {
      expect(block, `[SP07-pool] 에 ${k} 칸이 없다`).toContain(`${k}:`);
    }
    /** 🔴 토큰이 로그로 새지 않는다(이 경로의 유일한 비밀값). */
    expect(block).not.toContain("token");
  });
});
