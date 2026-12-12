import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractLabeledProductCode } from "@commerce/shared/src/product-facts";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 S1 / D-CODE-M (CPO 승인 2026-12-12) — **가격 숫자가 품번이 되지 않는다**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 고치는 것은 **주석이 약속했는데 코드에 없던 두 가드** 하나다:
 * ```
 * ① Contract M  — 라벨 코드가 **복수이고 서로 다르면** null
 * ② 통화 가드    — 값이 **숫자만** 이고 그 뒤에 **통화 표기** 가 붙으면 그 값은 품번이 아니다
 * ```
 * 🔴🔴 **CPO 가 그은 선을 이 파일이 지킨다** — 「일반적인 숫자형 품번까지 일괄 차단하지
 *    않는다」. 그래서 `Product code 88000`(통화 없음)은 **여전히 품번이다**(B-2).
 *    🔴 그 단언이 이 WU 의 **과잉 차단 방지선** 이고, 지우면 안 된다.
 * 🔴 라벨 어휘를 **넓히지 않았다** — `Model code` · `상품코드` 는 지금도 읽지 않는다(B-5).
 * 🔴 판정·threshold·blocker·가격 자격·운영 데이터는 **건드리지 않았다**(B-7 이 그것을 본다).
 *
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 **이 파일은 `describe.skip` 이다 — 그 이유가 S1 의 중요한 발견이다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 착수 후에 **구현이 이미 존재한다는 것을 찾았다**(헌장 §4-D 「착수 전 기존 구현 확인」을
 * 내가 늦게 지켰다). 그 구현은 **커밋되지 않은 사용자 작업물** 이다:
 * ```
 * 사용자 worktree  packages/shared/src/product-facts.ts (+128/-4 · 미커밋)
 *   `extractLabeledProductCodes()` → `LabeledProductCode { label, value }[]`
 *   `CODE_FOLLOWED_BY_CURRENCY = /^\s*(?:원|₩|won\b)/i`   ← 통화 가드
 *   `distinct.length > 1 → null`                          ← Contract M
 * 🟢 그리고 그 구현의 주석이 **숫자 품번을 허용하는 이유를 실측으로** 들고 있다 —
 *    「숫자만 버리기」를 시도했더니 PèPè 실제 품번 `01325` 가 죽어 **7건 FAIL** 했다.
 * ⟹ 🔴 **내 구현은 중복 개발이었다.** 되돌렸다(CPO 최우선 원칙 · §4-D ④).
 * ```
 * 🔴 **그러나 저장소(git)에는 그 가드가 없다.** Production 은 저장소에서 빌드되므로
 *    **Production 에도 없다**(그 미커밋 파일 때문에 과거 Vercel 빌드가 실제로 실패했다 —
 *     `origin-description-evidence.ts` 머리 주석의 기록).
 * 🔴 **CTO 는 사용자 파일을 커밋하지 않는다**(헌장 §4-D) ⟹ 커밋 여부는 소유자/CPO 결정.
 *
 * 🟢 그래서 아래 경계 계약을 **지우지 않고 skip 으로** 남긴다. 가드가 저장소에 들어오는
 *    순간 맨 아래 **자기만료 계약이 FAIL** 해서 「skip 을 풀어라」를 알린다.
 * 🔴 실질 차이 **1건** 은 그때 같이 판정해야 한다 — 소유자 쪽 통화 목록이 `원|₩|won`
 *    셋이라 `Product code 120 EUR` 을 **품번 "120" 으로 통과시킨다**(내 안은 막았다).
 *    🔴 CTO 가 고르지 않는다 — 그 확장은 **수집 규칙 변경** 이다.
 * 🟡 내 안의 전문은 `docs/project-management/reports/D-CODE-M-proposed.patch` 에 있다
 *    (**적용하지 않았다** · 음성대조 M1·M2 는 각각 FAIL 로 확인했다).
 */

const SHARED = path.join(
  __dirname, "..", "..", "..", "..", "..", "..", "..", "..",
  "packages", "shared", "src", "product-facts.ts",
);
/** 🔴 주석을 벗기고 본다 — 주석의 낱말을 코드로 읽지 않는다(이 트랙의 함정). */
const bare = (): string =>
  readFileSync(SHARED, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/[^\n]*$/gm, " ");

const BASE = { title: "Hug Hairy Monster T-Shirt by Bobo Choses", url: "https://x.test/products/a" };

describe.skip("S1 D-CODE-M — 통화·복수 가드(경계 사례)", () => {
  it("B-1 🟢 **정상 품번은 전건 보존** 된다 — 과잉 차단이 없다", () => {
    for (const [text, code] of [
      ["Relaxed fit tee. 100% Organic Cotton. Product code B226AC009 AW26 Made in Portugal.", "B226AC009"],
      ["Double Deerstalker Cap by Wynken. Product code WK21A165", "WK21A165"],
      ["Sweatshirt. Article code AW26MS185", "AW26MS185"],
      ["Jacket. Product code BJ87", "BJ87"],
      ["Trousers. Product code SS25-250", "SS25-250"],
      ["Article code: 01195-VERNICE-NERO.", "01195-VERNICE-NERO"],
    ] as const) {
      expect(extractLabeledProductCode(text), text).toBe(code);
    }
  });

  it("B-2 🔴🔴 **숫자만인 품번을 일괄 차단하지 않는다**(CPO 명시) — 통화가 없으면 품번이다", () => {
    expect(extractLabeledProductCode("Product code 88000")).toBe("88000");
    expect(extractLabeledProductCode("Product code 88000 units made in Portugal.")).toBe("88000");
    /** 🟢 글자가 섞인 숫자열도 그대로다. */
    expect(extractLabeledProductCode("Product code 1200abc")).toBe("1200abc");
  });

  it("B-3 🔴 통화 표기가 붙은 숫자는 품번이 아니다 — 여섯 모양", () => {
    for (const text of [
      "Product code 88000₩",
      "Product code 88000 won",
      "Product code 88000 KRW",
      "Product code 88000 원",
      "Product code 120 EUR",
      "Article code 120€",
    ]) {
      expect(extractLabeledProductCode(text), text).toBeNull();
    }
  });

  it("B-4 🔴 Contract M — 복수의 «서로 다른» 라벨 코드면 null · 같은 값 반복은 그 값", () => {
    expect(extractLabeledProductCode("Product code B226AC009. Article code B226AC033.")).toBeNull();
    expect(extractLabeledProductCode("Product code B226AC009. Article code B226AC009.")).toBe("B226AC009");
    /** 🟢 대소문자만 다른 반복은 **한 값** 으로 보고 **원문을 그대로** 돌려준다(대문자화 금지). */
    expect(extractLabeledProductCode("Product code b226ac009 and Article code B226AC009.")).toBe("b226ac009");
  });

  it("B-5 🔴 라벨 어휘를 넓히지 않았다 — `Model code` · `상품코드` 는 읽지 않는다", () => {
    expect(extractLabeledProductCode("Model code B226AC009")).toBeNull();
    expect(extractLabeledProductCode("상품코드 B226AC009")).toBeNull();
    /** 🔴 라벨이 아예 없으면 모양만으로 승격하지 않는다(기존 D-3 불변). */
    expect(extractLabeledProductCode("Relaxed fit tee B226AC009 made in Portugal.")).toBeNull();
    expect(extractLabeledProductCode(null)).toBeNull();
  });

  it("B-6 🟢 가격 문장이 **같은 설명문에 섞여 있어도** 품번은 살아남는다", () => {
    expect(extractLabeledProductCode("Price: 88000₩. Product code B226AC009.")).toBe("B226AC009");
    /** 🔴 거꾸로, 라벨 뒤가 통화뿐이면 품번은 **없다**(가격을 품번으로 승격하지 않는다). */
    expect(extractLabeledProductCode("Product code 88000₩. Free shipping.")).toBeNull();
  });

  it("B-7 🔴 운영 경로에서도 같다 — 그리고 CPO 가 유지한 네 칸은 여전히 비어 있다", () => {
    const bad = productFactsFromListing({ ...BASE, description: "Product code 88000₩" });
    expect(bad.brandModelCode).toBeNull();
    const ok = productFactsFromListing({
      ...BASE,
      description: "Loose fit. 100% Organic Cotton. Sizes 2-3Y 4-5Y. Product code B226AC009",
    });
    expect(ok.brandModelCode).toBe("B226AC009");
    expect(ok.materialText).toBeNull();
    expect(ok.fitText).toBeNull();
    expect(ok.ageRangeText).toBeNull();
    expect(ok.sizeLabels).toEqual([]);
    /** 🔴 판매처 SKU 는 여전히 품번으로 가지 않는다(D-8 불변). */
    const sku = productFactsFromListing({ ...BASE, sellerSku: "76A7D-320-01", description: "No labelled code." });
    expect(sku.brandModelCode).toBeNull();
  });

  it("B-8 🔴 소스 단언 — 두 가드가 **실제로 그 함수 안에** 있다(배선 보호)", () => {
    const body = bare();
    const at = body.indexOf("export function extractLabeledProductCode");
    expect(at, "🔴 owner 함수가 없다").toBeGreaterThan(0);
    const fn = body.slice(at, body.indexOf("\n}", at));
    /** ① 전역 스캔이 있어야 복수를 «볼» 수 있다 — 비전역 exec 한 번이면 첫 일치만 본다. */
    expect(fn, "🔴 전역 스캔이 사라졌다 — 복수 가드가 발화하지 못한다").toContain('"gi"');
    /** ② 복수면 버린다. */
    expect(fn, "🔴 Contract M 가드가 사라졌다").toContain("distinct.size !== 1");
    /** ③ 숫자만 + 통화일 때만 버린다(조건을 넓히면 숫자형 품번이 일괄 차단된다). */
    expect(fn, "🔴 통화 가드가 사라졌다").toContain("CURRENCY_FOLLOWS_VALUE_RE");
    expect(fn, "🔴 숫자만 조건이 사라졌다 — 과잉 차단 위험").toContain("LABELED_CODE_IS_DIGITS_ONLY");
    /** 🔴 대문자화로 값을 바꾸지 않는다 — 중복 «판별» 에만 쓴다. */
    expect(fn, "🔴 반환값을 대문자로 바꾸면 안 된다").not.toContain("return value.toUpperCase()");
  });
});

/** 🔵 **자기만료 계약** — 가드가 저장소에 들어오면 이 단언이 FAIL 하고, 그때 위 skip 을 푼다. */
describe("S1 D-CODE-M — 자기만료 계약(저장소 기준)", () => {
  it("S-1 🔴 저장소의 라벨 품번 추출기에는 **아직** 두 가드가 없다", () => {
    const body = bare();
    const at = body.indexOf("export function extractLabeledProductCode");
    expect(at, "🔴 owner 함수가 사라졌다").toBeGreaterThan(0);
    const fn = body.slice(at, body.indexOf("\n}", at));
    expect(
      /currency/i.test(fn) || fn.includes("distinct"),
      "🟢 가드가 저장소에 들어왔다 — 위 describe.skip 을 describe 로 바꾸고 이 계약을 지운다",
    ).toBe(false);
    /** 🔴 그 사실의 «영향» 도 같이 적는다 — 지금은 가격 숫자가 품번으로 들어올 수 있다. */
    expect(extractLabeledProductCode("Product code 88000₩")).toBe("88000");
    expect(extractLabeledProductCode("Product code B226AC009. Article code B226AC033.")).toBe("B226AC009");
  });
});
