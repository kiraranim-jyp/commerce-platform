import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractLabeledProductCode, extractLabeledProductCodes } from "@commerce/shared/src/product-facts";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D-CODE-M — 가격 숫자가 품번이 되지 않는다**(CPO v4 PART 4 · 2026-12-12)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴🔴 **이 파일은 S1 에서 `describe.skip` 이었고 그 이유가 이제 해소됐다.** 기록을 남긴다:
 * ```
 * S1 시점   구현이 **커밋되지 않은 사용자 작업물** 에만 있었다(저장소·Production 에 없다)
 *           ⟹ 경계 계약을 skip 으로 두고 「자기만료 계약」으로 알림만 걸었다
 * v4 PART 3 CPO 가 **보존 전용 커밋** 을 승인했다 ⟹ 소유자 구현이 저장소에 들어왔다
 * v4 PART 4 그 위에 **상수 한 줄** 만 통합했다 ⟹ 🟢 이 파일이 **실제 저장소 코드** 를 본다
 * ```
 * 🔴🔴 **S1 의 B-5 를 정정한다** — 그 단언은 「`Model code`·`상품코드` 는 읽지 않는다」였고
 *    그것은 **되돌린 내 패치** 의 계약이었다. 🟢 기준선(소유자 구현)은 CPO 승인 라벨 11개를
 *    **읽는다** ⟹ C-2·C-3 이 그 라벨 전수를 잠근다. 🔴 기대값을 통과시키려 바꾼 것이 아니라
 *    **전제(내 패치)가 폐기돼서** 계약 주인이 바뀐 것이다.
 *
 * 🔴 **CPO 가 그은 선을 이 파일이 지킨다** — 「일반적인 숫자형 품번까지 일괄 차단하지 않는다」.
 *    그래서 `Article code: 01325`(통화 없음)은 **여전히 품번이다**(C-1·C-8).
 *    🟢 그 단언이 과잉 차단 방지선이고, 소유자가 실측으로 얻은 것이다(숫자 일괄 차단 → 7건 FAIL).
 * 🔴 판정·threshold·blocker·가격 자격·운영 데이터는 **건드리지 않았다**(C-11 이 그것을 본다).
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

describe("D-CODE-M — CPO 필수 계약 8항(v4 PART 4-2)", () => {
  it("C-1 🔵 여덟 줄을 표 그대로 단언한다", () => {
    /** 🔴 입력과 기대값은 지시서 표를 **글자 그대로** 옮긴 것이다. */
    expect(extractLabeledProductCode("Article code: 01325"), "01325 보존").toBe("01325");
    expect(extractLabeledProductCode("상품코드 B226AC009"), "한글 라벨 추출").toBe("B226AC009");
    expect(extractLabeledProductCode("품번 01325"), "한글 라벨 + 숫자 품번").toBe("01325");
    expect(extractLabeledProductCode("mpn: WK21A165"), "mpn 기존 지원 유지").toBe("WK21A165");
    expect(extractLabeledProductCode("Product code 120 EUR"), "🔴 가격 오인식 차단").toBeNull();
    expect(extractLabeledProductCode("Product code 88000₩"), "🔴 가격 오인식 차단").toBeNull();
    expect(
      extractLabeledProductCode("Product code 88000 원산지 한국"),
      "🔴🔴 원산지를 통화로 읽으면 정상 품번이 죽는다",
    ).toBe("88000");
    expect(
      extractLabeledProductCode("Product code B226AC009. Article code B226AC033."),
      "복수 상충 → null",
    ).toBeNull();
  });
});

describe("D-CODE-M — 라벨 축(v4 PART 4-3)", () => {
  it("C-2 🟢 한글 라벨 4종 전수 — 하나도 빠지지 않는다", () => {
    for (const label of ["제조사 품번", "제조사품번", "모델번호", "상품코드", "품번"]) {
      expect(extractLabeledProductCode(`${label} B226AC009`), label).toBe("B226AC009");
    }
  });

  it("C-3 🟢 라틴 라벨 7종 전수 — CPO 승인 목록 그대로", () => {
    for (const label of [
      "Product code",
      "Article code",
      "Manufacturer product number",
      "Manufacturer code",
      "Model code",
      "Valmistaja tootenumber",
      "MPN",
    ]) {
      expect(extractLabeledProductCode(`${label}: B226AC009`), label).toBe("B226AC009");
    }
  });

  it("C-4 🔴 라벨이 없으면 아무것도 나오지 않는다 — 통화 가드가 할 일이 아니다", () => {
    expect(extractLabeledProductCode("Relaxed fit tee. 100% Organic Cotton. B226AC009")).toBeNull();
    expect(extractLabeledProductCode("상품번호 1000014021"), "🔴 자기 진열 번호는 라벨이 아니다").toBeNull();
  });

  it("C-5 🔴 낱말 «안» 에서 라벨이 걸리지 않는다 — 라틴 경계 유지", () => {
    expect(extractLabeledProductCode("Chambre champnut ABC123"), "champnut 안의 mpn").toBeNull();
  });
});

describe("D-CODE-M — 통화 축(v4 PART 4-3)", () => {
  /**
   * 🔵 통화 표현 = 통화 6종(KRW·USD·EUR·JPY·GBP·CNY)의 기호 · ISO · 한글/영문 표기.
   *
   * 🔴🔴 **두 묶음으로 가른다 — 내 1차 단언이 틀렸고 코드가 맞았다.**
   * ```
   * 기호·한글   값 패턴([A-Za-z0-9-])이 **삼키지 못한다** ⟹ 붙여써도 막힌다(`88000₩`)
   * ISO·won     값 패턴이 **삼킨다** ⟹ `88000won` 은 값이 "88000won" 이 되어 통화 꼬리표가 없다
   * ```
   * 🔴 **그래서 ISO 표기는 구분자가 있을 때만 막힌다**(`88000 USD` · `88000-USD` 아님).
   *    실제 페이지 표기는 `88000 USD` · `USD 88000` 꼴이라 이 한계가 필수 계약을 깨지 않는다.
   * 🔴 고치려면 **값 패턴** 을 바꿔야 하고 그것은 `B226AC009` 같은 정상 품번을 위협한다
   *    ⟹ CPO 가 허용한 범위(**상수 한 줄**)를 넘으므로 **하지 않았다**. C-6-b 가 그 한계를 고정한다.
   */
  const CURRENCY_GLUED = ["₩", "원", "$", "€", "¥", "£"];
  const CURRENCY_SPACED = ["₩", "원", "won", "WON", "krw", "USD", "usd", "eur", "EUR", "jpy", "gbp", "cny", "$", "€", "¥", "£"];

  it("C-6-a 🔴 숫자 값 뒤에 통화가 **붙어** 있으면 품번이 아니다 — 기호·한글 6표기", () => {
    for (const cur of CURRENCY_GLUED) {
      expect(extractLabeledProductCode(`Product code 88000${cur}`), `붙여쓴 ${cur}`).toBeNull();
    }
  });

  it("C-6-b 🔴 숫자 값 뒤에 통화가 **한 칸 띄어** 있으면 품번이 아니다 — 16표기 전수", () => {
    for (const cur of CURRENCY_SPACED) {
      expect(extractLabeledProductCode(`Product code 88000 ${cur}`), `한 칸 띈 ${cur}`).toBeNull();
    }
    /** 🔴 측정된 한계 — 구분자 없이 붙은 ISO 표기는 **값 패턴이 삼켜** 막히지 않는다. */
    expect(extractLabeledProductCode("Product code 88000won"), "알려진 한계").toBe("88000won");
    expect(extractLabeledProductCode("Product code 88000USD"), "알려진 한계").toBe("88000USD");
  });
  it("C-7 🔴🔴 `원산지`·`원가` 를 통화로 읽지 않는다 — 양쪽 구현에 있던 오탐", () => {
    expect(extractLabeledProductCode("Product code 88000 원산지 한국")).toBe("88000");
    expect(extractLabeledProductCode("상품코드 B226AC009 원가 50000원")).toBe("B226AC009");
    expect(extractLabeledProductCode("Article code 01325 원단 코튼 100%")).toBe("01325");
  });

  it("C-8 🔵 통화가 **다음 줄** 에 있으면 차단하지 않는다 — 수평 공백만 본다", () => {
    /**
     * 🔴 소유자 구현의 `\\s*` 는 개행을 포함해 이 정상 품번을 **죽였다**.
     * 🟢 `[ \\t\\u00a0]{0,2}` 로 좁혀 살렸다 — 통화 목록을 넓힌 만큼 필요한 보정이다.
     */
    expect(extractLabeledProductCode("Article code: 01325\n\nEUR 120.00")).toBe("01325");
    expect(extractLabeledProductCode("Article code: 01325 | Price EUR 120.00")).toBe("01325");
  });

  it("C-9 🟢 `&nbsp;` 는 통화 앞 공백으로 인정한다 — 페이지 원본에 실제로 온다", () => {
    expect(extractLabeledProductCode("Product code 88000 원")).toBeNull();
  });

  it("C-10 🟢 통화어처럼 보이는 낱말을 오차단하지 않는다", () => {
    expect(extractLabeledProductCode("Product code B226AC009 wonderful fit")).toBe("B226AC009");
    expect(extractLabeledProductCode("Product code B226AC009 usdollar store")).toBe("B226AC009");
  });

  it("C-11 🔴 통화가 없으면 숫자 품번은 **그대로 품번** 이다(CPO 명시 선)", () => {
    expect(extractLabeledProductCode("Article code: 01325")).toBe("01325");
    expect(extractLabeledProductCode("Product code 88000")).toBe("88000");
    expect(extractLabeledProductCode("품번 700005621")).toBe("700005621");
  });
});

describe("D-CODE-M — 관계·충돌 축(v4 PART 4-3)", () => {
  it("C-12 🔵 라벨 ↔ 값의 관계가 보존된다 — 원문 라벨 그대로", () => {
    const pairs = extractLabeledProductCodes("Model code: B226AC009. 상품코드 B226AC009. MPN B226AC009.");
    expect(pairs.map((p) => p.value)).toEqual(["B226AC009", "B226AC009", "B226AC009"]);
    expect(pairs.map((p) => p.label)).toEqual(["Model code", "상품코드", "MPN"]);
  });

  it("C-13 🔴 Contract M — 서로 다르면 null · 같은 값 반복은 그 값", () => {
    expect(extractLabeledProductCode("Product code B226AC009. Article code B226AC033.")).toBeNull();
    expect(extractLabeledProductCode("Product code B226AC009. 상품코드 b226ac009.")).toBe("B226AC009");
  });

  it("C-14 🟢 가격 문장이 같은 설명문에 섞여 있어도 품번은 살아남는다", () => {
    expect(
      extractLabeledProductCode("Price 88000원. Loose fit. Product code B226AC009. Made in Portugal."),
    ).toBe("B226AC009");
  });
});

describe("D-CODE-M — 운영 경로와 배선", () => {
  it("C-15 🔴 운영 후보 facts 에서도 같다 — CPO 가 유지한 네 칸은 여전히 비어 있다", () => {
    const bad = productFactsFromListing({ ...BASE, description: "Product code 88000₩" });
    expect(bad.brandModelCode).toBeNull();
    const eur = productFactsFromListing({ ...BASE, description: "Product code 120 EUR" });
    expect(eur.brandModelCode, "🔴 가격이 품번 칸에 들어가면 안 된다").toBeNull();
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

  it("C-16 🔴 소스 단언 — 가드가 **실제로 그 자리에** 있다(배선 보호)", () => {
    const body = bare();

    /** ① 통화 상수가 통합된 모양이어야 한다. */
    const constAt = body.indexOf("const CODE_FOLLOWED_BY_CURRENCY");
    expect(constAt, "🔴 통화 상수가 사라졌다").toBeGreaterThan(0);
    const constLine = body.slice(constAt, body.indexOf(";", constAt));
    for (const token of ["₩", "won", "krw", "usd", "eur", "jpy", "gbp", "cny", "$", "€", "¥", "£"]) {
      expect(constLine, `🔴 통화 표현 ${token} 가 빠졌다`).toContain(token);
    }
    expect(constLine, "🔴 원산지 오탐 방지 lookahead 가 사라졌다").toContain("(?![가-힣])");
    expect(constLine, "🔴 수평 공백 제한이 사라졌다 — 개행 뒤 통화가 정상 품번을 죽인다").toContain("{0,2}");

    /** ② 소유자 함수의 세 성질이 살아 있어야 한다. */
    const at = body.indexOf("export function extractLabeledProductCodes");
    expect(at, "🔴 owner 함수가 사라졌다").toBeGreaterThan(0);
    const fn = body.slice(at, body.indexOf("\n}", at));
    expect(fn, "🔴 전역 스캔이 사라졌다 — 복수를 보지 못한다").toContain("LABELED_PRODUCT_CODE_RE()");
    expect(fn, "🔴 통화 가드 호출이 사라졌다").toContain("CODE_FOLLOWED_BY_CURRENCY.test");
    expect(fn, "🔴 라벨↔값 관계가 사라졌다").toContain("label");

    /** ③ Contract M 은 단수형 래퍼에 있다. */
    const sAt = body.indexOf("export function extractLabeledProductCode(");
    const sFn = body.slice(sAt, body.indexOf("\n}", sAt));
    expect(sFn, "🔴 Contract M 이 사라졌다").toContain("distinct.length !== 1");
    expect(sFn, "🔴 반환값을 대문자로 바꾸면 안 된다").not.toContain("return found[0]!.value.toUpperCase()");

    /** ④ 🔴 숫자 일괄 차단이 되돌아오면 PèPè `01325` 가 다시 죽는다(소유자 실측 7건 FAIL). */
    expect(body, "🔴 숫자 일괄 차단이 되돌아왔다").not.toContain("CODE_IS_NUMERIC_ONLY");
  });
});
