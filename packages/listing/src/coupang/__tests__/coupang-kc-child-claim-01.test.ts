import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveProductSignals } from "@commerce/category";
import {
  buildCoupangCompliance,
  DEFAULT_KC_EXEMPTION_TEXT,
  kcSettingsTextConflictsWithProduct,
  type CoupangCategoryMeta,
} from "../build-payload";

/**
 * 🔴 COUPANG-KC-CHILD-CLAIM-01(CEO 2027-01-02)
 *
 * 운영 실측 — Settings 의 KC 문구 「KC인증 어린이제품 공급자적합성확인」이 성인 남성
 * 폴로(쿠팡 16522023188)의 고시 「인증/허가 사항」에 그대로 실렸다. 그리고 최종 확인
 * 창은 «다른» 문장(코드 기본값)을 보여줬다 — 미리보기가 그 설정값을 안 넘겼다.
 */

const META: CoupangCategoryMeta = {
  attributes: [],
  noticeCategories: [
    {
      noticeCategoryName: "기타 재화",
      noticeCategoryDetailNames: [
        { noticeCategoryDetailName: "인증/허가 사항", required: "MANDATORY" },
        { noticeCategoryDetailName: "기타 추가 정보", required: "MANDATORY" },
      ],
    },
  ],
};

const CHILD_TEXT = "KC인증 어린이제품 공급자적합성확인";

const kc = (ctx: Record<string, unknown>) =>
  buildCoupangCompliance(
    META,
    { productName: "x", contactNumber: "010-0000-0000", ...ctx },
    { optionGroups: [] },
  ).noticeResults.find((r) => r.fieldName === "인증/허가 사항")!;

const productLike = (title: string, extra: Record<string, unknown> = {}) =>
  ({
    title: { value: title, source: "ORIGINAL", confidence: 1 },
    description: { value: "", source: "ORIGINAL", confidence: 1 },
    brand: { value: "", source: "ORIGINAL", confidence: 1 },
    recommendedAge: { value: "", source: "REQUIRED", confidence: 0 },
    breadcrumbPath: [],
    sourceUrl: "https://example.com/products/x",
    ...extra,
  }) as never;

describe("① 성인 상품에는 「어린이제품」 인증 주장을 싣지 않는다", () => {
  it("adult + 어린이 문구 → 코드 기본값(면제 문구)", () => {
    const r = kc({ kcExemptionText: CHILD_TEXT, productAgeGroup: "adult" });
    expect(r.value).toBe(DEFAULT_KC_EXEMPTION_TEXT);
    expect(r.source).toBe("DEFAULT_VALUE");
  });

  it("운영 실상품 제목(Sergio Tacchini Men's Racchetto Polo) 은 adult 로 읽힌다", () => {
    const sig = resolveProductSignals(
      productLike("Sergio Tacchini Men's Racchetto Polo", {
        brand: { value: "Sergio Tacchini", source: "ORIGINAL", confidence: 1 },
        sourceUrl: "https://www.tennis-warehouse.com/Sergio_Tacchini_Mens_Racchetto_Polo/descpage-STMRPWH3.html",
      }),
    );
    expect(sig.ageGroup).toBe("adult");
    expect(kc({ kcExemptionText: CHILD_TEXT, productAgeGroup: sig.ageGroup }).value).toBe(
      DEFAULT_KC_EXEMPTION_TEXT,
    );
  });
});

describe("② 모르면 바꾸지 않는다 — 어린이·미상 상품은 판매자 문구 그대로", () => {
  it.each(["kids", "baby", "teen", "unknown", undefined])("ageGroup=%s → Settings 문구", (age) => {
    const r = kc({ kcExemptionText: CHILD_TEXT, productAgeGroup: age });
    expect(r.value).toBe(CHILD_TEXT);
    expect(r.source).toBe("SETTINGS_DEFAULT");
  });

  it("adult 라도 어린이 주장이 없는 판매자 문구는 그대로", () => {
    const r = kc({ kcExemptionText: "KC 인증 대상 아님(구매대행)", productAgeGroup: "adult" });
    expect(r.value).toBe("KC 인증 대상 아님(구매대행)");
  });

  it("상품별 직접 입력(USER_INPUT)은 이 규칙과 무관하게 이긴다", () => {
    const r = kc({
      kcExemptionText: CHILD_TEXT,
      productAgeGroup: "adult",
      userOverrides: { "인증/허가 사항": "직접 입력한 문구" },
    });
    expect(r.value).toBe("직접 입력한 문구");
    expect(r.source).toBe("USER_INPUT");
  });

  it("술어 단위", () => {
    expect(kcSettingsTextConflictsWithProduct(CHILD_TEXT, "adult")).toBe(true);
    expect(kcSettingsTextConflictsWithProduct(CHILD_TEXT, "kids")).toBe(false);
    expect(kcSettingsTextConflictsWithProduct(undefined, "adult")).toBe(false);
    expect(kcSettingsTextConflictsWithProduct("KC마크 없이", "adult")).toBe(false);
  });
});

describe("③ 두 호출부가 «같은» 입력을 넘긴다 — 화면 == payload", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const payloadSrc = strip(readFileSync(join(__dirname, "../build-payload.ts"), "utf8"));
  const wsSrc = strip(
    readFileSync(
      join(__dirname, "../../../../../apps/admin/src/app/pipeline/CommerceWorkspace.tsx"),
      "utf8",
    ),
  );

  it("등록 경로(buildCoupangItem)가 상품 ageGroup 을 넘긴다", () => {
    const i = payloadSrc.indexOf("const compliance = buildCoupangCompliance(");
    const block = payloadSrc.slice(i, payloadSrc.indexOf("{ optionGroups, variant }", i));
    expect(block).toContain("productAgeGroup: resolveProductSignals(product).ageGroup");
  });

  it("KC 분기가 술어를 거친다", () => {
    expect(payloadSrc).toMatch(
      /const fromSellerSettings = kcSettingsTextConflictsWithProduct\(\s*context\.kcExemptionText,\s*context\.productAgeGroup,?\s*\)\s*\?\s*undefined/,
    );
  });

  it("미리보기(CommerceWorkspace)가 Settings 문구와 ageGroup 을 넘긴다", () => {
    const i = wsSrc.indexOf("return buildCoupangCompliance(");
    const block = wsSrc.slice(i, wsSrc.indexOf("{ optionGroups: product.optionGroups", i));
    expect(block).toContain("kcExemptionText: coupangKcSettingsText");
    expect(block).toContain("productAgeGroup: resolveProductSignals(product).ageGroup");
    expect(wsSrc).toContain('fetch("/api/settings/seller-settings")');
  });
});
