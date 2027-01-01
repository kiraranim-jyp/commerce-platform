/**
 * 🔵 REGISTRATION-FIXES-01 (CEO 2027-01-01 「결함 먼저 고쳐」 · 아동의류 실등록에서 나온 결함 + 같은 날 긴급 둘)
 *
 * ① 쿠팡 구매옵션(색상)이 「상세페이지 참조」면 등록 전에 막는다 — 쿠팡이 실제로 거절했다(attempt 2b2a062a)
 * ② 상세설명에서 색상·소재를 읽는다(「Light heather grey sweatshirt. Organic Cotton 100%.」)
 * ③ 스마트스토어 판매자 태그 — 원본 Shopify 태그(drop-1 · children · BoboChoses)를 그대로 보내지 않는다
 * ④ 실패 뒤 재시도 버튼 · ⑤ KC 신고 표시 · ⑥ 쿠팡 옵션 수(검색태그 개수였다) · 「확인 전용」 배지
 * ⑦ 새 상품 분석 — 카테고리 선택칸 제거 · 읽기 전용 주소에서 시작해도 저장·시장분석이 돈다
 * ⑧ 이미지 — 추천상품 카드(sisun.com pdp_product_card/groobee)를 상품 사진으로 가져오지 않는다
 * ⑨ 국내 쇼핑몰(한국어 페이지) 원상품의 원화 가격을 버리지 않는다
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildComplianceReport } from "../../../../../../../packages/listing/src/coupang/compliance-report";
import type { ComplianceFieldResult } from "../../../../../../../packages/listing/src/coupang/build-payload";
import { naverSafeSellerTagTexts } from "../../../../../../../packages/listing/src/naver/seller-tags-update";
import { buildRegistrationReport } from "../../../../../../../packages/listing/src/registration-report";
import { extractColor, extractMaterial } from "../../../../../../../packages/crawler/src/description-facts";
import { scoreAndFilter } from "../../../../../../../packages/crawler/src/scoring";
import { computeChecklistReadiness } from "../readiness";

const ROOT = join(__dirname, "../../../../../../..");
const src = (rel: string) =>
  readFileSync(join(ROOT, rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

function field(over: Partial<ComplianceFieldResult>): ComplianceFieldResult {
  return {
    fieldName: "색상",
    value: "전체 상품 상세페이지 참조",
    source: "PLACEHOLDER",
    critical: false,
    kind: "ATTRIBUTE",
    confidence: 0.1,
    ...over,
  } as ComplianceFieldResult;
}

describe("① 쿠팡 구매옵션 자리표시자는 등록을 막는다", () => {
  it("channelRejects 자리표시자 → verdict FAIL · 필수 · 상품정보 묶음(법적 KC 가 아니다)", () => {
    const report = buildComplianceReport([field({ channelRejects: true })], []);
    expect(report.verdict).toBe("FAIL");
    expect(report.userInputNeeded[0]?.reasonCode).toBe("CRITICAL");
    const readiness = computeChecklistReadiness([], { categoryId: "1", categoryPath: "x" } as never, [], report);
    const item = readiness.items.find((i) => i.label?.includes?.("색상") || i.hint?.includes?.("색상"));
    expect(item?.required).toBe(true);
    expect(item?.group).toBe("PRODUCT_INFO");
  });

  it("음성 — 실제 값이 있으면 막지 않는다 · 일반 자리표시자(channelRejects 없음)는 WARNING 그대로", () => {
    expect(buildComplianceReport([field({ channelRejects: true, source: "PRODUCT_FIELD", value: "그레이" })], []).verdict).toBe("PASS");
    expect(buildComplianceReport([field({})], []).verdict).toBe("WARNING");
  });
});

describe("② 상세설명에서 색상·소재를 읽는다", () => {
  const desc = "Light heather grey sweatshirt. Organic Cotton 100%. Loose fit. Responsibly made in Portugal.";
  it("실측 문장", () => {
    expect(extractColor(desc)).toBe("Light heather grey");
    expect(extractMaterial(desc)).toBe("Organic Cotton 100%");
    expect(extractMaterial("Beige sweatshirt. Cotton 66%, Organic Cotton 34%")).toBe("Cotton 66%, Organic Cotton 34%");
  });
  it("음성 — 할인 문구를 소재로 읽지 않는다", () => {
    expect(extractMaterial("50% off everything cotton")).toBeUndefined();
  });
});

describe("③ 스마트스토어 판매자 태그", () => {
  it("원본 Shopify 태그(하이픈 · 영문 금칙어 · 브랜드)는 빠지고 한글 태그는 남는다", () => {
    const out = naverSafeSellerTagTexts(["drop-1", "children", "Kid", "BoboChoses", "아동맨투맨", "유아 티셔츠"], "Bobo Choses");
    expect(out).toEqual(["아동맨투맨", "유아 티셔츠"]);
  });
  it("배선 — 네이버 payload 가 그 필터를 쓴다", () => {
    expect(src("packages/listing/src/naver/build-payload.ts")).toContain("naverSafeSellerTagTexts(product.keywords.value, product.brand.value)");
  });
});

describe("④⑤⑥ 등록 화면 표시", () => {
  it("④ 실패 뒤 재시도 버튼이 항상 있다(재시도 불가 오류 포함)", () => {
    const s = src("apps/admin/src/app/pipeline/commerce/ListingSection.tsx");
    expect(s).toContain('data-testid="listing-retry-after-fix"');
    expect(s).toContain("값을 고친 뒤 다시 등록");
  });
  it("⑤ KC 신고(인증 대상 아님)를 미리보기와 확인창이 «확인되지 않음» 으로 말하지 않는다", () => {
    expect(src("apps/admin/src/app/pipeline/commerce/NaverPayloadPreview.tsx")).toContain("naver-kc-declared-excluded");
    expect(src("apps/admin/src/app/pipeline/commerce/ListingConfirmationModal.tsx")).toContain("smartstoreKcDeclaration");
  });
  it("⑥ 쿠팡 옵션 수는 items 개수다(검색태그 개수가 아니다)", () => {
    const item = { images: [{}], searchTags: ["a", "b", "c", "d", "e", "f", "g", "h"] };
    const report = buildRegistrationReport({
      status: "SUBMITTED",
      externalProductId: "1",
      durationMs: 1,
      payload: { sellerProductName: "x", items: [item, item, item, item, item, item] },
    } as never);
    expect(report.outcome === "SUCCESS" && report.optionCount).toBe(6);
  });
  it("⑥ 「확인 전용」 배지가 없다", () => {
    expect(src("apps/admin/src/app/pipeline/CommerceWorkspace.tsx")).not.toContain("PreviewBadge");
  });
});

describe("⑦ 새 상품 분석", () => {
  const page = src("apps/admin/src/app/pipeline/page.tsx");
  it("카테고리 선택칸이 없고 URL 만으로 시작한다", () => {
    expect(page).not.toContain('aria-label="시장조사 카테고리"');
    expect(page).not.toContain("시장조사 카테고리를 먼저 선택해 주세요");
    expect(page).toContain("disabled={loading || !url}");
  });
  it("🔴 읽기 전용 주소에서 시작하면 그 표시를 지운다(안 지우면 저장·시장분석이 영원히 안 돈다)", () => {
    const run = page.slice(page.indexOf("async function runPipeline()"), page.indexOf('fetch("/api/pipeline"'));
    expect(run).toContain("isReadonlyVerifySearch(here.search)");
    expect(run).toContain("here.searchParams.delete(READONLY_VERIFY_PARAM)");
    expect(run).toContain("window.history.replaceState");
  });
});

describe("⑧ 추천상품 카드 이미지를 가져오지 않는다(sisun.com 실측)", () => {
  const big = { width: 1079, height: 1499, source: "dom-scan" as const };
  it("pdp_product_card · groobee · model_card 는 빠지고 갤러리는 남는다", () => {
    const { images } = scoreAndFilter(
      [
        { ...big, url: "https://image.sisun.com/upload/goods/G2026091100009_038_5.JPG", context: " swiper-slide pdpmainswiper pdp_main_img", siblingCount: 1 },
        { ...big, url: "https://image.sisun.com/upload/goods/G2025082700031_035_1.jpg", context: " pdp_product_card__thumb pdp_product_card swiper-slide groobeepatterndiv" },
        { ...big, url: "https://image.sisun.com/upload/goods/G2026091100013_014_1.jpg", context: " pdp_product_card__thumb swiper-wrapper groobeediv" },
        { ...big, url: "https://image.sisun.com/upload/model/QB_175cm.jpg", context: " pdp_model_card__thumb pdp_model_card pdp_size_guide__models" },
      ],
      { minWidth: 200, minHeight: 200 },
    );
    const urls = images.map((i) => i.url);
    expect(urls.some((u) => u.includes("G2026091100009"))).toBe(true);
    expect(urls.some((u) => u.includes("G2025082700031") || u.includes("G2026091100013") || u.includes("model/"))).toBe(false);
  });
  it("쿼리로 상품을 구분하는 사이트 — 같은 경로라도 goods_code 가 다르면 다른 페이지 링크다", () => {
    const s = src("packages/crawler/src/strategies/dom-scan.strategy.ts");
    expect(s).toContain("anchor.searchParams");
    expect(s).toContain("mine !== null && mine !== value");
  });
});

describe("⑨ 국내 쇼핑몰 원화 가격", () => {
  const s = src("packages/crawler/src/universal-extractor.ts");
  it("한국어 페이지 + 시장 경로 없음 + 등록 해외 소스 아님 → 원화를 버리지 않는다", () => {
    expect(s).toContain("expectedCurrency === null && isKoreanLanguagePage(html) && !hasMarketLocalePath(url)");
    expect(s).toContain('const localizedToMarketplace = got === "KRW" && !domesticKoreanSource;');
  });
  it("🔴 정규식에 제어문자(0x08)가 없다", () => {
    expect(readFileSync(join(ROOT, "packages/crawler/src/universal-extractor.ts"), "utf8").includes("\b")).toBe(false);
  });
});

describe("⑦ 카테고리 후보 동점 — 공용이 하나면 그것을 고른다", async () => {
  const { pickAutoCategory } = await import("../category-auto-pick");
  const c = (name: string, confidence = 0.8) =>
    ({ id: name, name, path: ["유아동", name], platform: "lotteon", confidence, reason: [], source: "rule", isVerifiedPlatformCode: true }) as never;
  it("남아/여아/공용 동점 → 공용", () => {
    expect((pickAutoCategory([c("남아 맨투맨티"), c("여아 맨투맨티"), c("유아동 공용 맨투맨티")], { isCoupang: false }) as { name: string } | null)?.name).toBe("유아동 공용 맨투맨티");
  });
  it("음성 — 공용이 없으면 고르지 않는다 · 1위가 앞서면 1위", () => {
    expect(pickAutoCategory([c("남아 맨투맨티"), c("여아 맨투맨티")], { isCoupang: false })).toBeNull();
    expect((pickAutoCategory([c("남아 맨투맨티", 0.9), c("유아동 공용 맨투맨티")], { isCoupang: false }) as { name: string }).name).toBe("남아 맨투맨티");
  });
});

describe("⑧-2 배너·기획전·할부 안내 이미지를 가져오지 않는다(sisun.com 운영 재분석 실측)", () => {
  const big = { width: 1079, height: 1499, source: "dom-scan" as const };
  it("/upload/banner/ · /wbanner/ · /upload/promotion/ · installmentPopup 은 빠지고 갤러리는 남는다", () => {
    const { images } = scoreAndFilter(
      [
        { ...big, url: "https://image.sisun.com/upload/goods/G2026091100009_038_6.JPG", context: " swiper-slide pdpmainswiper", siblingCount: 1 },
        { ...big, url: "https://sisun.com/upload/banner/pc_3dep_outer[1].jpg", context: " gnb_banner" },
        { ...big, url: "https://sisun.com/wbanner/abc.jpg", context: " x" },
        { ...big, url: "https://image.sisun.com/upload/promotion/co_thumb[321].jpg", context: " x" },
        { ...big, url: "https://image.sisun.com/upload/smartEditor/a96c.png", context: " pdp_popup__body pdp_popup modal-overlay#installmentpopup" },
      ],
      { minWidth: 200, minHeight: 200 },
    );
    expect(images.map((i) => i.url)).toEqual(["https://image.sisun.com/upload/goods/G2026091100009_038_6.JPG"]);
  });
  it("음성 — 파일명에 banner 가 «들어 있을 뿐» 인 상품 사진은 폴더 규칙으로 빼지 않는다", () => {
    const { images } = scoreAndFilter(
      [{ ...big, url: "https://cdn.example.com/products/spring-banner-dress-1.jpg", context: " product-gallery", siblingCount: 3 }],
      { minWidth: 200, minHeight: 200 },
    );
    expect(images).toHaveLength(1);
  });
});

describe("⑧-3 팝업·로고·배너·쿠폰·타임딜 영역 이미지를 가져오지 않는다(croket.co.kr 운영 실측)", () => {
  const big = { width: 1440, height: 1920, source: "dom-scan" as const };
  const run = (cands: { url: string; context: string; siblingCount?: number }[]) =>
    scoreAndFilter(cands.map((c) => ({ ...big, ...c })), { minWidth: 200, minHeight: 200 }).images.map((i) => i.url);
  it("상품 갤러리·상세 이미지는 남고 쿠폰 팝업·앱 팝업·로고·이벤트 배너·타임딜은 빠진다", () => {
    expect(
      run([
        { url: "https://img.croketglobal.net/item/thumbnail/11c3.jpg", context: " img img-wrapper photo-thumbnail photo-list section-photo", siblingCount: 1 },
        { url: "https://shop-phinf.pstatic.net/2026/B226AC036_1.jpg", context: " se-module-image-link se-module se-section-image" },
        { url: "https://img.croketglobal.net/manage/etc/ce19.webp", context: " img__new_signup img__wrapper new_signup_popup__wrapper cmodal-front" },
        { url: "https://before-images-local.croketglobal.net/local/appPopUp/coupon_finish_app.png", context: " box-white popup-paper cmodal-front" },
        { url: "https://img.croketglobal.net/manage/etc/d073.webp", context: " logo__img logo__wrapper brand_info__container" },
        { url: "https://img.croketglobal.net/manage/evt/9491.png", context: " img event__banner main-img section-photo" },
        { url: "https://before-images-img.croketglobal.net/time_deal/x.png", context: " product-time-deal__banner product-time-deal__main" },
      ]),
    ).toEqual(["https://img.croketglobal.net/item/thumbnail/11c3.jpg", "https://shop-phinf.pstatic.net/2026/B226AC036_1.jpg"]);
  });
  it("음성 — 단어가 «포함» 됐을 뿐인 영역(catalogo · bannerless-gallery 아님)은 빼지 않는다", () => {
    expect(run([{ url: "https://cdn.example.com/p/1.jpg", context: " catalogo-gallery product-media", siblingCount: 3 }])).toHaveLength(1);
  });
});

describe("⑧-4 사이트 검색창 안의 광고 이미지(sisun se_search_box 실측)", () => {
  it("검색창 영역 이미지는 빠진다", () => {
    const { images } = scoreAndFilter(
      [
        { url: "https://image.sisun.com/upload/goods/G2026091100009_038_7.JPG", width: 1079, height: 1499, context: " swiper-slide pdpmainswiper", siblingCount: 1, source: "dom-scan" },
        { url: "https://sisun.com/resources/images/common/sch_bn.png", width: 400, height: 492, context: " se_sch_bn se_search_left se_search_box search_wrap", source: "dom-scan" },
      ],
      { minWidth: 200, minHeight: 200 },
    );
    expect(images.map((i) => i.url)).toEqual(["https://image.sisun.com/upload/goods/G2026091100009_038_7.JPG"]);
  });
});
