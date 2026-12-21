import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ExternalCallBlockedError,
  assertExternalCallAllowed,
  externalCallDecision,
} from "@commerce/shared";

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 V8 PART 1-C — **외부 호출 시도 0건을 증명한다**(네트워크 **0**)
 * ════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 고치는 위험 — Preview 에는 DB·로그인이 없는데 **실제 커머스 자격증명은 있다**(v7 실측)
 *    ⟹ 코드를 한 번 돌리면 실제 등록·수정·크롤링·유료 호출이 날 수 있다.
 * 🔴 이 파일은 **두 축** 을 같이 본다 — ⒜ 정책 술어 ⒝ **배선**(owner 가 실제로 그것을 부르는가).
 *    ⒝ 가 없으면 정책만 통과하고 호출은 그대로 나간다(WU-110 이 기록한 함정).
 */

const REPO = path.join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..");
/** 🔴 주석을 벗기고 본다 — 헌장 §5. */
const strip = (s: string) =>
  s.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
const read = (rel: string) => strip(readFileSync(path.join(REPO, rel), "utf8"));


/**
 * 🔵 V9 — 저장소 전체에서 **허용 플래그를 쓰는 파일** 을 찾는다.
 * 🔴 정규식을 쓰지 않는다(이 트랙에서 두 번 깨진 자리) — 단순 문자열 포함으로 본다.
 */
function scanForOptIn(root: string): string[] {
  const SKIP = new Set(["node_modules", ".git", ".next", "dist", "coverage", ".turbo"]);
  const hits: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const abs = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, r);
      else if (/\.(ts|tsx|mjs|cjs|js|json)$/.test(e.name)) {
        if (readFileSync(abs, "utf8").includes("ALLOW_EXTERNAL_")) hits.push(r);
      }
    }
  };
  for (const top of ["apps", "packages", "scripts"]) walk(path.join(root, top), top);
  return hits;
}

const ENV_KEYS = [
  "VERCEL_ENV",
  /** 🔵 V9 — CI 도 기본 거부 대상이다(CPO 결정 ②). */
  "CI",
  "ALLOW_EXTERNAL_COMMERCE_API",
  "ALLOW_EXTERNAL_APIFY",
  "ALLOW_EXTERNAL_GEMINI",
] as const;
let saved: Record<string, string | undefined> = {};
beforeEach(() => {
  saved = {};
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("V8 A. 정책 술어", () => {
  it("A-1 🔴 Vercel **preview** 에서는 셋 다 **거부** 된다", () => {
    process.env.VERCEL_ENV = "preview";
    for (const kind of ["COMMERCE_API", "APIFY", "GEMINI"] as const) {
      const d = externalCallDecision(kind);
      expect(d.allowed).toBe(false);
      /** 🟢 셀러·운영자가 읽는 문장이다 — 무엇을 왜 막았는지 말한다. */
      expect(d.reason).toContain("호출하지 않습니다");
    }
  });

  it("A-2 🔴 Vercel **development** 배포도 거부된다", () => {
    process.env.VERCEL_ENV = "development";
    expect(externalCallDecision("COMMERCE_API").allowed).toBe(false);
  });

  it("A-3 🟢 **production** 은 허용된다(기존 승인된 운영 경로 유지)", () => {
    process.env.VERCEL_ENV = "production";
    for (const kind of ["COMMERCE_API", "APIFY", "GEMINI"] as const) {
      expect(externalCallDecision(kind).allowed).toBe(true);
    }
  });

  it("A-4 🔴🔴 **로컬도 기본 거부** 다(V9 에서 뒤집혔다 · CPO 결정 ②)", () => {
    /**
     * 🔴 V8 은 여기서 「정책 비활성」이었다 — 로컬·CI 에서 실수로 실제 호출이 날 수 있었다.
     * 🟢 지금은 거부가 기본이고, 열려면 **그 실행에** 플래그를 준다.
     */
    expect(process.env.VERCEL_ENV).toBeUndefined();
    for (const kind of ["COMMERCE_API", "APIFY", "GEMINI"] as const) {
      expect(externalCallDecision(kind).allowed, kind).toBe(false);
    }
    expect(externalCallDecision("APIFY").reason).toContain("로컬");
  });

  it("A-5 🔴 **CI 도 기본 거부** 다 — 그리고 메시지가 CI 라고 말한다", () => {
    process.env.CI = "true";
    for (const kind of ["COMMERCE_API", "APIFY", "GEMINI"] as const) {
      expect(externalCallDecision(kind).allowed, kind).toBe(false);
    }
    expect(externalCallDecision("GEMINI").reason).toContain("CI 환경");
  });

  it("A-6 🔴 허용 플래그는 **종류별** 이다 — 하나로 셋을 열 수 없다", () => {
    process.env.VERCEL_ENV = "preview";
    process.env.ALLOW_EXTERNAL_GEMINI = "1";
    /** 🟢 측정 축(Gemini·Apify)은 승인된 라이브 측정이 쓰므로 어디서든 opt-in 된다. */
    expect(externalCallDecision("GEMINI").allowed).toBe(true);
    expect(externalCallDecision("COMMERCE_API").allowed).toBe(false);
    expect(externalCallDecision("APIFY").allowed).toBe(false);
  });

  it("A-6b 🔴🔴 **커머스는 공유 환경에서 플래그로도 열리지 않는다**(별도 보호)", () => {
    /**
     * 🔴 CPO: 「실제 상품 등록·수정은 별도 보호 유지」. 공유 Preview·CI 에서 열리면
     *    실제 상품이 바뀌는 사고가 **환경변수 하나** 가 된다.
     */
    process.env.ALLOW_EXTERNAL_COMMERCE_API = "1";
    for (const env of ["preview", "development"]) {
      process.env.VERCEL_ENV = env;
      delete process.env.CI;
      const d = externalCallDecision("COMMERCE_API");
      expect(d.allowed, env).toBe(false);
      expect(d.reason, env).toContain("로도 열 수 없습니다");
    }
    delete process.env.VERCEL_ENV;
    process.env.CI = "1";
    expect(externalCallDecision("COMMERCE_API").allowed).toBe(false);
  });

  it("A-6c 🟢 커머스 opt-in 은 **개발자 기계에서만** 열린다", () => {
    expect(process.env.VERCEL_ENV).toBeUndefined();
    expect(process.env.CI).toBeUndefined();
    process.env.ALLOW_EXTERNAL_COMMERCE_API = "1";
    expect(externalCallDecision("COMMERCE_API").allowed).toBe(true);
    /** 🔴 그래도 다른 두 종류는 여전히 닫혀 있다. */
    expect(externalCallDecision("APIFY").allowed).toBe(false);
  });

  it("A-7 🔴 `=1` 이 아닌 값은 허용이 아니다", () => {
    process.env.VERCEL_ENV = "preview";
    for (const v of ["true", "yes", "0", "", " "]) {
      process.env.ALLOW_EXTERNAL_APIFY = v;
      expect(externalCallDecision("APIFY").allowed).toBe(false);
    }
  });

  it("A-8 🔴🔴 **자격증명 존재 여부로 결정하지 않는다** — 정책이 키를 읽지 않는다", () => {
    const SRC = read("packages/shared/src/external-call-policy.ts");
    for (const key of [
      "COUPANG_ACCESS_KEY",
      "COUPANG_SECRET_KEY",
      "SMARTSTORE_CLIENT_ID",
      "SMARTSTORE_CLIENT_SECRET",
      "NAVER_API_ACCESS_KEY",
      "APIFY_API_TOKEN",
      "GEMINI_API_KEY",
    ]) {
      expect(SRC).not.toContain(key);
    }
  });

  it("A-9 🔴 차단은 **던진다** — `undefined` 는 「프록시 없음 = 직접 연결」이라 우회가 된다", () => {
    process.env.VERCEL_ENV = "preview";
    expect(() => assertExternalCallAllowed("COMMERCE_API")).toThrow(ExternalCallBlockedError);
    try {
      assertExternalCallAllowed("APIFY");
    } catch (e) {
      expect(e).toBeInstanceOf(ExternalCallBlockedError);
      expect((e as ExternalCallBlockedError).kind).toBe("APIFY");
    }
  });

  it("A-10 🟢 허용되면 던지지 않는다", () => {
    process.env.VERCEL_ENV = "production";
    expect(() => assertExternalCallAllowed("GEMINI")).not.toThrow();
  });
});

describe("V8 B. 배선 — owner 가 실제로 그 술어를 부른다", () => {
  /** 🔴 **커머스 채널 셋** — 각 파일의 모든 외부 호출이 지나는 dispatcher 안에 있어야 한다. */
  const CHANNELS = [
    ["apps/admin/src/app/api/coupang/_lib/client.ts", "coupangProxyDispatcher"],
    ["apps/admin/src/app/api/naver/_lib/client.ts", "naverProxyDispatcher"],
    ["apps/admin/src/app/api/lotteon/_lib/client.ts", "lotteOnProxyDispatcher"],
  ] as const;

  for (const [rel, fn] of CHANNELS) {
    it(`B-1 ${fn} 이 **dispatcher 를 돌려주기 전에** 차단한다`, () => {
      const SRC = read(rel);
      const at = SRC.indexOf(`async function ${fn}(`);
      expect(at).toBeGreaterThan(-1);
      const body = SRC.slice(at, SRC.indexOf("}", at));
      expect(body).toContain('assertExternalCallAllowed("COMMERCE_API")');
      /** 🔴 `return` «앞» 이어야 한다 — 뒤면 호출이 이미 나간 뒤다. */
      expect(body.indexOf('assertExternalCallAllowed("COMMERCE_API")')).toBeLessThan(body.indexOf("return"));
    });
  }

  it("B-2 Apify 실제 호출 owner 가 차단한다", () => {
    const SRC = read("apps/admin/src/app/api/price-history/_lib/web-search-pool.ts");
    expect(SRC).toContain('assertExternalCallAllowed("APIFY")');
    /** 🔴 실제 POST «앞» 이어야 한다. */
    /** 🔵 E-2 — 실제 첫 호출은 `RUNS_ENDPOINT` POST 다(run-sync 폐지). */
    expect(SRC.indexOf("await fetch(`${ENDPOINT}")).toBe(-1);
    expect(SRC.indexOf("`${RUNS_ENDPOINT}?")).toBeGreaterThan(-1);
    expect(SRC.indexOf('assertExternalCallAllowed("APIFY")')).toBeLessThan(SRC.indexOf("`${RUNS_ENDPOINT}?"));
  });

  it("B-3 Gemini owner **셋** 이 전부 차단한다", () => {
    for (const rel of [
      "apps/admin/src/app/api/price-history/_lib/vision-evidence.ts",
      "packages/crawler/src/discovery-core/google-discovery.ts",
      "packages/image/src/providers/classifier/gemini.provider.ts",
    ]) {
      expect(read(rel)).toContain('assertExternalCallAllowed("GEMINI")');
    }
  });

  it("B-4 🔴 정책은 **한 파일** 이 소유한다 — 판단을 복제하지 않는다", () => {
    /**
     * 🔴 owner 들은 **술어를 부르기만** 한다. `VERCEL_ENV` 를 직접 읽어 같은 판단을
     *    재구현하면 둘이 갈라진다(CPO: 중복 guard 금지).
     */
    for (const rel of [
      "apps/admin/src/app/api/coupang/_lib/client.ts",
      "apps/admin/src/app/api/naver/_lib/client.ts",
      "apps/admin/src/app/api/lotteon/_lib/client.ts",
      "apps/admin/src/app/api/price-history/_lib/web-search-pool.ts",
      "apps/admin/src/app/api/price-history/_lib/vision-evidence.ts",
      "packages/crawler/src/discovery-core/google-discovery.ts",
      "packages/image/src/providers/classifier/gemini.provider.ts",
    ]) {
      expect(read(rel)).not.toContain("ALLOW_EXTERNAL_");
      expect(read(rel)).not.toContain("PREVIEW_BLOCK_EXTERNAL_CALLS");
    }
  });

  it("B-6 🟢 listing 실행기는 **우리 API 만** 부른다 — 그래서 guard 를 거친다", () => {
    /**
     * 🔴 1-A 조사에서 `packages/listing` 의 실행기가 `COUPANG_*`·`SMARTSTORE_*` 어휘를
     *    들고 있어 **별도 외부 호출 경로** 인지 확인했다.
     * 🟢 결과: 그 파일들의 `fetch` 는 전부 **상대 경로 `/api/...`**(우리 라우트)다 ⟹
     *    외부 호출은 결국 guard 를 지나는 채널 client 에서만 난다.
     * 🔴 그래서 거기에 guard 를 **복제하지 않았다**. 이 계약이 그 전제를 잠근다 —
     *    누군가 실행기에서 외부 호스트를 직접 부르면 FAIL 한다.
     */
    for (const rel of [
      "packages/listing/src/executors/coupang.executor.ts",
      "packages/listing/src/executors/smartstore.executor.ts",
    ]) {
      const SRC = read(rel);
      const calls = SRC.match(/fetch\(\s*["'`][^"'`]+/g) ?? [];
      expect(calls.length, rel).toBeGreaterThan(0);
      for (const c of calls) {
        expect(c, `${rel} ${c}`).toMatch(/fetch\(\s*["'`]\/api\//);
      }
    }
  });

  it("B-5 🟢 **일반 상품 페이지 크롤링은 이 정책의 대상이 아니다**", () => {
    /**
     * 🔴 CPO 목록은 커머스 API · Apify · Gemini 셋이다. 상품 페이지 fetch 까지 막으면
     *    MI 측정 경로가 통째로 죽는다 — 그 축은 기존 SSRF 가드가 본다.
     */
    for (const rel of [
      "packages/crawler/src/comparison-search/product-url-facts.ts",
      "packages/crawler/src/comparison-search/index.ts",
    ]) {
      expect(read(rel)).not.toContain("assertExternalCallAllowed");
    }
  });
});

describe("V9 D. 예외는 **실행 단위** 로만 준다", () => {
  it("D-1 🔴🔴 **전역 허용이 없다** — opt-in 을 쓰는 파일이 선언된 둘뿐이다", () => {
    /**
     * 🔴 CPO V9: 「기본 정책을 느슨하게 바꾸는 방식은 금지」. 가장 쉬운 위반이
     *    **공용 setup 파일이나 vitest config 에서 플래그를 켜는 것** 이다 —
     *    그러면 전수 회귀가 「외부 호출 0」을 증명하지 못한다.
     * 🟢 그래서 **쓰는 자리를 전수로 고정** 한다. 새 파일이 켜면 이 계약이 FAIL 한다.
     */
    const ALLOWED_FILES = [
      /** 이 계약 파일 자신 — 정책을 재는 곳이다. */
      "apps/admin/src/app/api/price-history/_lib/__tests__/v8-external-call-policy.test.ts",
      /** 🟢 Gemini 호출 «모양» 을 fetch 스텁으로 재는 측정 경계 **셋**(V9 PART 1). */
      "packages/crawler/src/discovery-benchmark/__tests__/p54c-google-discovery.test.ts",
      "packages/crawler/src/discovery-benchmark/__tests__/mi-p0-02-whitelist.test.ts",
      "apps/admin/src/app/api/price-history/_lib/__tests__/mi-gemini-005-negative.test.ts",
      /** 🟢 E-2 — Apify 비동기 실행·abort·부분 회수 «모양» 을 fetch 스텁으로 잰다(네트워크 0). */
      "apps/admin/src/app/api/price-history/_lib/__tests__/p1-e2-search-budget.test.ts",
      /** 🟢 롯데ON 리다이렉트 진단·쿠키 유지 «모양» 을 undici fetch 스텁으로 잰다(네트워크 0 · 2026-12-22). */
      "apps/admin/src/app/api/lotteon/__tests__/redirect-diagnostics.test.ts",
      "apps/admin/src/app/api/lotteon/__tests__/cookie-redirect.test.ts",
      "apps/admin/src/app/api/lotteon/__tests__/lotteon-403-source.test.ts",
      /** 정책 owner 자신. */
      "packages/shared/src/external-call-policy.ts",
    ];
    const found = scanForOptIn(REPO).sort();
    expect(found).toEqual([...ALLOWED_FILES].sort());
  });

  it("D-2 🔴 vitest 설정이 허용 플래그를 켜지 않는다", () => {
    for (const rel of ["apps/admin/vitest.config.ts"]) {
      const SRC = read(rel);
      expect(SRC).not.toContain("ALLOW_EXTERNAL_");
      /** 🔴 `env:`·`setupFiles` 로 조용히 켜는 길도 막는다. */
      expect(SRC).not.toContain("PREVIEW_BLOCK_EXTERNAL_CALLS");
    }
  });
});

describe("V8 C. 차단/정상 시나리오 (네트워크 0)", () => {
  it("C-1 🔴 커머스 등록·수정 시도 → **차단**(fetch 에 도달하지 않는다)", async () => {
    process.env.VERCEL_ENV = "preview";
    const { callCoupangApi } = await import("../../../coupang/_lib/client");
    /**
     * 🔴 자격증명은 **가짜** 다 — 그런데도 fetch 에 닿지 않는다는 것이 이 단언의 요지다
     *    (정책이 키를 보지 않는다 · A-8 과 같은 축).
     */
    const fake = { accessKey: "x", secretKey: "y", vendorId: "z" } as Parameters<typeof callCoupangApi>[0];
    await expect(
      callCoupangApi(fake, {
        method: "POST",
        path: "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products",
      }),
    ).rejects.toBeInstanceOf(ExternalCallBlockedError);
  });

  it("C-1b 🔴 상품 **수정**(PUT) 시도 → 차단", async () => {
    process.env.VERCEL_ENV = "preview";
    const { callCoupangApi } = await import("../../../coupang/_lib/client");
    const fake = { accessKey: "x", secretKey: "y", vendorId: "z" } as Parameters<typeof callCoupangApi>[0];
    await expect(
      callCoupangApi(fake, { method: "PUT", path: "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products" }),
    ).rejects.toBeInstanceOf(ExternalCallBlockedError);
  });

  it("C-1c 🔴 LotteON 경로 — **차단되지만 「네트워크 오류」로 포장된다**(사실 그대로 적는다)", async () => {
    process.env.VERCEL_ENV = "preview";
    const { callLotteOnApi } = await import("../../../lotteon/_lib/client");
    const res = await callLotteOnApi("apikey-x", { method: "GET", path: "/test/path" });
    /**
     * 🔴 이 채널의 owner 는 **예외를 삼켜** `{ok:false, step:"NETWORK_ERROR"}` 로 바꾼다
     *    (`request()` 의 try/catch). 🟢 **호출은 나가지 않는다** — 그것이 요점이다.
     * 🔴 그래서 「ExternalCallBlockedError 가 호출부까지 올라온다」로 적지 않는다.
     *    대신 **차단 사유가 메시지에 실려 있는지** 를 단언한다.
     */
    expect(res.ok).toBe(false);
    expect("step" in res ? res.step : "").toBe("NETWORK_ERROR");
    expect("message" in res ? res.message : "").toContain("호출하지 않습니다");
  });

  it("C-1d 🔴 SmartStore(Naver) 토큰 발급 시도 → 차단(이쪽도 **포장된다**)", async () => {
    process.env.VERCEL_ENV = "preview";
    const { issueNaverAccessToken } = await import("../../../naver/_lib/client");
    const res = await issueNaverAccessToken({
      clientId: "client-x",
      /** 🔴 bcrypt salt 모양이어야 서명 단계를 지나 dispatcher 까지 간다(가짜 값이다). */
      clientSecret: "$2a$04$abcdefghijklmnopqrstuv",
    });
    /**
     * 🔴🔴 **1차에 내가 틀렸다** — `rejects` 로 단언했는데 이 owner 도 LotteON 처럼
     *    예외를 삼켜 `{ok:false, step:"NETWORK_ERROR"}` 로 바꾼다(전수 회귀가 잡았다).
     * 🟢 **호출은 나가지 않는다** — `causeChain` 이 그것을 이름으로 적는다.
     */
    expect(res.ok).toBe(false);
    expect("step" in res ? res.step : "").toBe("NETWORK_ERROR");
    expect("message" in res ? res.message : "").toContain("호출하지 않습니다");
    const chain = ("causeChain" in res ? res.causeChain : []) ?? [];
    expect(chain.join(" ")).toContain("ExternalCallBlockedError");
  });

  it("C-1e 🟢 **production 에서는 그 경로가 정책에 막히지 않는다**(기능 회귀 0)", () => {
    /**
     * 🔴 네트워크를 쓰지 않는다 — 정책 술어만 본다. 「막히지 않는다」를 실제 호출로
     *    증명하려면 **실제 커머스 API 를 부르게 되고**, 그것이 이 WU 가 금지한 행위다.
     */
    process.env.VERCEL_ENV = "production";
    expect(externalCallDecision("COMMERCE_API").allowed).toBe(true);
  });

  it("C-2 🟢 **내부 조회는 정상** — 정책이 DB·순수 함수를 막지 않는다", async () => {
    process.env.VERCEL_ENV = "preview";
    const { resolveDomesticAggregationBasis, qualifiesForDomesticPriceAggregation } = await import(
      "../domestic-price-aggregation-basis"
    );
    const basis = resolveDomesticAggregationBasis({ matchTruth: "EXACT_IDENTIFIER" });
    expect(qualifiesForDomesticPriceAggregation(basis)).toBe(true);
  });
});
