import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-137 — **빠른 경로가 전략이 채운 칸을 버리지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴🔴 **이 계약이 생긴 이유 — WU-134 가 운영에서 발화하지 않았다.**
 * ```
 * WU-134 는 shopifySiteStrategy 가 `siteBrandName` 을 채우고
 * canonical-product 가 그것으로 거부된 브랜드(vendor "AW26")를 복구하게 만들었다.
 * 🔴 그런데 `universalExtract` 의 **빠른 경로**(`tryFastPath`)가 productData 를
 *    칸 하나씩 손으로 옮기면서 그 칸을 빠뜨렸다 ⟹ 운영 「새 상품 분석」
 *    (`/api/pipeline` → universalExtract)에서 복구가 **한 번도 돌지 않았다.**
 * 🔴 실측: WU-134 배포(18:24 KST) 뒤 20시 스냅샷도 brand="" · B226AC009 16/16 전건.
 * 🔴🔴 WU-134 의 라이브 테스트가 `shopifySiteStrategy.extract` 를 **직접** 불러
 *    「전략은 채운다」까지만 증명했다 — **WU-110 이 기록한 그 함정의 재발** 이다.
 * ```
 *
 * 🔴🔴🔴 **그리고 이 계약 자신이 한 번 뚫렸다(2026-12-09 · 이 파일의 두 번째 판).**
 * ```
 * 1판의 A-3 은 「전략이 채우는 칸 전수가 여기에도 있어야 한다」고 **적어 놓고**
 * 실제로는 **손으로 쓴 일곱 칸** 만 검사했다 ⟹ 🔴 그 사이 **다섯 칸이 버려지는
 * 동안 이 가드가 통과했다**(available · priceValidity · priceRawText ·
 * manufacturer · selectedVariant). 셋은 prestashop 전략이 실제로 채우는 칸이다.
 * 🟢 그래서 수정 방향을 바꿨다 — 칸을 **하나 더 적는** 대신 리터럴을 **전개(spread)**
 *    로 만들어 「빠뜨릴 수 있는 모양」 자체를 없앴다.
 * 🔴 이 파일은 그 «모양» 을 지키고, **칸이 실제로 살아 나오는지는** 짝 계약
 *    `fast-path-carries-every-field.test.ts` 가 운영 경로를 통과시켜 단언한다.
 *    소스 단언만으로는 칸 손실을 못 잡는다는 것이 위 사고의 교훈이다.
 * ```
 * 🔴 네트워크 0.
 */

const SRC = readFileSync(path.join(__dirname, "..", "universal-extractor.ts"), "utf8");
/** 🔴 주석을 벗긴다 — 주석에 적힌 칸 이름을 배선으로 읽으면 가드가 거짓 통과한다(헌장 §5). */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

/** 🔴 좌표를 추측하지 않는다 — 그 리터럴만 자른다. */
function fastPathLiteral(src: string): string {
  const start = src.indexOf("async function tryFastPath");
  expect(start).toBeGreaterThan(-1);
  const at = src.indexOf("const productData: ExtractedProductData = {", start);
  expect(at).toBeGreaterThan(-1);
  const end = src.indexOf("\n  };", at);
  expect(end).toBeGreaterThan(at);
  return src.slice(at, end);
}

describe("WU-137 — tryFastPath 가 전략 결과를 전수 옮긴다", () => {
  it("🔴🔴 A-1 전략 결과를 **전개** 로 옮긴다 — 칸을 손으로 적지 않는다", () => {
    const body = fastPathLiteral(CODE);
    expect(body).toContain("...siteResult.productData");
  });

  it("🔴 A-2 브랜드를 **여기서 정하지 않는다** — 복구 판단은 canonical-product 소관이다", () => {
    const body = fastPathLiteral(CODE);
    /** 🔴 이 경로에 브랜드 규칙 어휘가 들어오면 owner 가 둘이 된다. */
    for (const forbidden of ["resolveBrandName", "extractSiteBrandName", "og:site_name", "Organization"]) {
      expect(body, forbidden).not.toContain(forbidden);
    }
  });

  it("🔴🔴 A-3 손복사 줄이 **하나도** 없다 — 그 모양이 칸을 빠뜨린 원인이다", () => {
    /**
     * 🔴 1판은 「있어야 하는 칸」을 손으로 열거했고 그래서 **빠진 칸을 볼 수 없었다.**
     *    이 판은 반대로 **「손복사 줄이 있으면 FAIL」** 로 뒤집는다 — 열거할 것이 없으니
     *    칸이 늘어도 이 가드가 낡지 않는다.
     * 🟢 예외는 `options` 하나다. 그 칸은 타입에서 **필수** 라 `?? []` 가 필요하다.
     */
    const body = fastPathLiteral(CODE);
    const handCopied = [...body.matchAll(/^\s*([A-Za-z_][\w]*)\s*:\s*siteResult\.productData\.\1\b/gm)]
      .map((m) => m[1])
      /** 🟢 `options` 만 예외 — 타입에서 **필수** 칸이라 `?? []` 가 필요하다. */
      .filter((field) => field !== "options");
    expect(handCopied, `손복사 줄: ${handCopied.join(", ")}`).toEqual([]);
    expect(body).toMatch(/options:\s*siteResult\.productData\.options\s*\?\?\s*\[\]/);
  });

  it("🔴🔴 A-4 옵션 축의 「같은 문」이 전개보다 **아래** 에 있다", () => {
    /** 🔴 위로 올라가면 전개가 원본 축을 들여보내 P5.6 Phase 1 게이트를 건너뛴다.
     *    🟢 그 효과는 짝 계약의 B-4 가 **동작으로** 단언한다. */
    const body = fastPathLiteral(CODE);
    const spreadAt = body.indexOf("...siteResult.productData");
    const gateAt = body.indexOf("...normalizeOptionModel(");
    expect(spreadAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(spreadAt);
  });

  it("🟢 A-5 느린 경로는 추출기를 그대로 쓴다 — 칸을 손으로 옮기지 않는다", () => {
    /** 🟢 그래서 그 경로에는 이 버그가 **없었다**(빠른 경로를 타는 사이트만 걸렸다). */
    expect(CODE).toContain("extractProductData(html, page)");
  });

  it("🔴 A-6 `ExtractedProductData` 에 brand 복구 칸이 선언돼 있다", () => {
    const ext = readFileSync(path.join(__dirname, "..", "product-data-extractor.ts"), "utf8");
    expect(ext).toMatch(/siteBrandName\?:\s*string/);
  });

  it("🔴🔴 A-7 짝 계약이 **존재한다** — 소스 단언만 남기지 않는다", () => {
    /** 🔴 이 파일만 남고 행동 계약이 지워지면 2026-12-09 의 사고 모양으로 되돌아간다. */
    const pair = path.join(__dirname, "fast-path-carries-every-field.test.ts");
    expect(existsSync(pair), pair).toBe(true);
    const code = readFileSync(pair, "utf8");
    expect(code).toContain("universalExtract");
    for (const field of ["priceValidity", "priceRawText", "available"]) {
      expect(code, field).toContain(field);
    }
  });
});
