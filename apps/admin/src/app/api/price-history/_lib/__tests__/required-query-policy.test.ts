import { describe, expect, it, vi } from "vitest";
import type { ProductIdentity } from "@commerce/crawler/src/discovery-core/types";
import { buildRequiredInfoQuery } from "@commerce/crawler/src/discovery-core/query-planner";
import { collectWebSearchUrls } from "../web-search-pool";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **AI Search 검색 조건·질의 구성 최종 확정**(CEO·CPO 2026-12-07)
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵 허용 — `brand AND (productCode OR productName)`
 * 🔵 질의에 들어가는 정보도 **그 셋뿐** — 🔴 color · facts · `SELLER_SIGNAL` **제외**
 *
 * 🔴 HTTP 0 · DB 0 · provider 는 **스파이** 로 주입해 호출 횟수를 센다.
 * 🔴 「에러가 안 났다」를 「호출 0」으로 읽지 않는다.
 */

const SIGNAL = "국내해외 동일상품 판매처";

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
  } as ProductIdentity;
}

const spy = () => vi.fn(async () => ["https://shop.example/products/a"]);

/** 🟢 실제 생성 질의를 **보고서에 싣기 위해** 출력한다(증거 보존). */
async function run(p: Partial<ProductIdentity>) {
  const search = spy();
  const r = await collectWebSearchUrls({ identity: identity(p), search, token: "dummy" });
  // eslint-disable-next-line no-console
  console.log(
    `[q] ${JSON.stringify(p)}\n    → skipped=${r.metrics.skipped} calls=${search.mock.calls.length} query=${JSON.stringify(r.metrics.query)}`,
  );
  return { r, calls: search.mock.calls.length, query: r.metrics.query };
}

describe("A. 검색 허용 — 세 조합", () => {
  it("A-1 🟢 브랜드 + 품번", async () => {
    const { r, calls, query } = await run({ brand: "Bobo Choses", productCode: "B226AC009" });
    expect(r.metrics.skipped).toBeNull();
    expect(calls).toBe(1);
    expect(query).toContain("Bobo Choses");
    expect(query).toContain("B226AC009");
  });

  it("A-2 🟢 브랜드 + 상품명", async () => {
    const { r, calls, query } = await run({ brand: "Bobo Choses", productName: "Hug Hairy Monster T-shirt" });
    expect(r.metrics.skipped).toBeNull();
    expect(calls).toBe(1);
    expect(query).toContain("Bobo Choses");
    /** 🟢 상품명 유래 토큰이 실렸다(정규화·기능어 제거는 owner 정책 그대로). */
    expect(query?.toLowerCase()).toContain("hug");
  });

  it("A-3 🟢 브랜드 + 품번 + 상품명", async () => {
    const { r, calls, query } = await run({
      brand: "Bobo Choses",
      productCode: "B226AC009",
      productName: "Hug Hairy Monster T-shirt",
    });
    expect(r.metrics.skipped).toBeNull();
    expect(calls).toBe(1);
    expect(query).toContain("B226AC009");
    expect(query?.toLowerCase()).toContain("hug");
  });
});

describe("B. 검색 차단 — provider 호출 0", () => {
  it("B-1 🔴 브랜드만 → NO_PRODUCT_IDENTIFIER", async () => {
    const { r, calls } = await run({ brand: "Bobo Choses" });
    expect(r.metrics.skipped).toBe("NO_PRODUCT_IDENTIFIER");
    expect(calls).toBe(0);
    expect(r.metrics.query).toBeNull();
    /** 🔴 정상 skip 이므로 **실패가 아니다**. */
    expect(r.metrics.failed).toBe(false);
  });

  it("B-2 🔴 브랜드 + 색상/facts 만 → 여전히 차단(부수 정보는 대체 불가)", async () => {
    const { r, calls } = await run({ brand: "Bobo Choses", color: "Grey Melange", size: "4Y", season: "AW26" });
    expect(r.metrics.skipped).toBe("NO_PRODUCT_IDENTIFIER");
    expect(calls).toBe(0);
  });

  it("B-3 🔴 품번·상품명은 있고 브랜드가 없음 → NO_BRAND 가 우선", async () => {
    const a = await run({ productCode: "B226AC009" });
    expect(a.r.metrics.skipped).toBe("NO_BRAND");
    expect(a.calls).toBe(0);

    const b = await run({ productName: "Hug Hairy Monster T-shirt" });
    expect(b.r.metrics.skipped).toBe("NO_BRAND");
    expect(b.calls).toBe(0);
  });

  it("B-4 🔴 상품 유형 단독은 상품 특정 정보가 아니다", async () => {
    const { r, calls } = await run({ brand: "Bobo Choses", productType: "T-shirt" });
    expect(r.metrics.skipped).toBe("NO_PRODUCT_IDENTIFIER");
    expect(calls).toBe(0);
  });
});

describe("C. 질의 구성 — 세 필드에서만 유래한다", () => {
  it("C-1 🔴🔴 color/facts 가 질의에 **들어가지 않는다**", async () => {
    const { query } = await run({
      brand: "Bobo Choses",
      productCode: "B226AC009",
      productName: "Hug Hairy Monster T-shirt",
      color: "Grey Melange",
    });
    expect(query).not.toContain("Grey");
    expect(query?.toLowerCase()).not.toContain("melange");
  });

  it("C-2 🔴🔴 `SELLER_SIGNAL` 이 질의에 **들어가지 않는다**", async () => {
    const { query } = await run({ brand: "Bobo Choses", productCode: "B226AC009" });
    expect(query).not.toContain(SIGNAL);
    expect(query).not.toContain("판매처");
  });

  it("C-3 🟢 질의는 brand/code/상품명 유래 토큰 **만** 으로 구성된다", () => {
    const q = buildRequiredInfoQuery(
      identity({
        brand: "Bobo Choses",
        productCode: "B226AC009",
        productName: "Hug Hairy Monster T-shirt",
        color: "Grey Melange",
        size: "4Y",
        season: "AW26",
      }),
    );
    /** 🟢 owner 가 계산한 `parts` 로 **역산** 해 단언한다(문자열을 손으로 안 만든다). */
    const allowed = new Set(
      [q.parts.brand ?? "", q.parts.code ?? "", ...q.parts.design]
        .flatMap((s) => s.replace(/"/g, "").split(/\s+/))
        .filter(Boolean)
        .map((w) => w.toLowerCase()),
    );
    for (const w of (q.text ?? "").replace(/"/g, "").split(/\s+/).filter(Boolean)) {
      expect(allowed.has(w.toLowerCase()), `질의에 허용 밖 토큰: ${w}`).toBe(true);
    }
    /** 🔴 facts 는 parts 에 **있어도** 질의에 실리지 않는다 — 그것이 이 정책이다. */
    expect(q.text).not.toBeNull();
  });

  it("C-4 🔴 owner 가 자격 미달에 `null` 을 낸다 — 색상만으로는 벗어나지 못한다", () => {
    expect(buildRequiredInfoQuery(identity({ brand: "Bobo Choses" })).text).toBeNull();
    expect(buildRequiredInfoQuery(identity({ brand: "Bobo Choses", color: "Grey" })).text).toBeNull();
    expect(buildRequiredInfoQuery(identity({ productCode: "B226AC009" })).text).toBeNull();
  });
});

describe("D. 국내·해외 공통 · 기존 계약 보존", () => {
  it("D-1 🟢 적용 지점은 **한 곳** 이고 시장 분기가 없다", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(import.meta.dirname, "../web-search-pool.ts"), "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      "",
    );
    expect(src.match(/buildRequiredInfoQuery\(/g)?.length).toBe(1);
    /** 🔴 시장별 분기를 넣으면 국내·해외가 다른 정책을 쓴다. */
    expect(src).not.toMatch(/market\s*===\s*"KR"/);
  });

  it("D-2 🟢 Provider 미설정은 기존 계약 그대로", async () => {
    const r = await collectWebSearchUrls({
      identity: identity({ brand: "Bobo Choses", productCode: "B226AC009" }),
      token: "",
    });
    expect(r.metrics.skipped).toBe("NOT_CONFIGURED");
    expect(r.metrics.failed).toBe(false);
  });

  it("D-3 🟢 실제 provider 오류는 **failed: true** 로 남는다", async () => {
    const r = await collectWebSearchUrls({
      identity: identity({ brand: "Bobo Choses", productCode: "B226AC009" }),
      search: async () => {
        throw new Error("boom");
      },
      token: "dummy",
    });
    expect(r.metrics.failed).toBe(true);
    expect(r.metrics.skipped).toBeNull();
  });

  it("D-4 🔴 상품당 1회 — 차단되면 0회, 허용되면 1회뿐", async () => {
    const blocked = await run({ brand: "Bobo Choses" });
    const allowed = await run({ brand: "Bobo Choses", productCode: "B226AC009" });
    expect(blocked.calls).toBe(0);
    expect(allowed.calls).toBe(1);
    expect(allowed.r.metrics.searches).toBe(1);
  });
});
