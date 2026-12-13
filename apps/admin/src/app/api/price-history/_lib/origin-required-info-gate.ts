/**
 * 🔵 MI-ORIGIN-REQUIRED-INFO-GATE(CPO 승인 2026-12-13 · 2차 보완) — 국내 검색 «전» 원본 필수정보 3개를 확인한다.
 *
 * 필수 = 브랜드 · 상품명 · 검증된 상품 단위 품번.
 * 🔴 적용 여부는 «원본 URL 의 규칙» 으로 정한다(현재 Louise Misha 하나). DNA 에 코드 칸이 없어도 게이트를 건너뛰지 않는다
 *    — 칸이 없으면 NOT_FETCHED(수집 안 됨)로 보고 검색하지 않는다. 규칙이 없는 브랜드만 null(기존 흐름).
 * 🔴 브랜드 «확보» = 값이 규칙의 표준 브랜드명과 같을 때. 값만 있고 다르면(예: 라인명 "LM WOMEN") UNVERIFIED.
 *    `dna.brand.confident` 는 쓰지 않는다 — 그 칸은 «정제 규칙이 HIGH 로 바꿨는가» 이고, 원본 그대로 깨끗한
 *    "Louise Misha" 는 false 다(카탈로그 vendor 6건). 기존 신뢰도 정책은 바꾸지 않는다.
 * 🔴 사이즈별 SKU·바코드·상품명 일부로 품번을 대신하지 않는다 · 값을 지어내지 않는다 · 후보 브랜드를 보지 않는다.
 */
import type { ProductIdentityDna } from "@commerce/shared";
import { productLevelCodeRuleFor } from "../../pipeline/product-level-code-rules";

export type RequiredItemStatus = "CAPTURED" | "MISSING" | "UNVERIFIED" | "AMBIGUOUS" | "NOT_FETCHED" | "EXTRACTION_FAILED";
/** PASS 검색 진행 · FAIL 필수정보 없음 · HOLD 값은 있으나 확정 불가 · NOT_VERIFIED 수집이 안 돼 확인 못 함 */
export type OriginGateStatus = "PASS" | "FAIL" | "HOLD" | "NOT_VERIFIED";

export interface OriginRequiredInfoGate {
  status: OriginGateStatus;
  items: { brand: RequiredItemStatus; title: RequiredItemStatus; productLevelCode: RequiredItemStatus };
  productLevelCode: string | null;
  ruleId: string;
  /** 사용자에게 그대로 보여줄 안내(검색을 하지 않은 이유). PASS 면 null. */
  notice: string | null;
}

const LABEL = { brand: "브랜드", title: "상품명", productLevelCode: "상품 품번" } as const;
const WORD: Record<RequiredItemStatus, string> = {
  CAPTURED: "확인됨",
  MISSING: "확인되지 않음",
  UNVERIFIED: "값은 있으나 브랜드로 확인되지 않음",
  AMBIGUOUS: "여러 값이라 확정할 수 없음",
  NOT_FETCHED: "원본에서 수집되지 않음(다시 분석하면 확인될 수 있음)",
  EXTRACTION_FAILED: "표기는 있으나 형식을 읽을 수 없음",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9가-힣]/g, "");

export function evaluateOriginRequiredInfo(
  dna: Pick<ProductIdentityDna, "sourceUrl" | "brand" | "title" | "productLevelCode">,
): OriginRequiredInfoGate | null {
  const rule = productLevelCodeRuleFor(dna.sourceUrl);
  if (!rule) return null;
  const code = dna.productLevelCode ?? null;
  const brandValue = (dna.brand?.value ?? "").trim();
  const items: OriginRequiredInfoGate["items"] = {
    brand: !brandValue ? "MISSING" : norm(brandValue) === norm(rule.brand) ? "CAPTURED" : "UNVERIFIED",
    title: (dna.title ?? "").trim() ? "CAPTURED" : "MISSING",
    productLevelCode:
      code === null
        ? "NOT_FETCHED"
        : code.status === "ABSENT"
          ? "MISSING"
          : code.status,
  };
  const vals = Object.values(items);
  const status: OriginGateStatus = vals.includes("MISSING")
    ? "FAIL"
    : vals.includes("NOT_FETCHED")
      ? "NOT_VERIFIED"
      : vals.every((v) => v === "CAPTURED")
        ? "PASS"
        : "HOLD";
  const notice =
    status === "PASS"
      ? null
      : [
          "원본 상품의 필수정보를 확인할 수 없어 국내 상품 비교를 진행하지 않았습니다.",
          ...(Object.keys(items) as (keyof typeof items)[]).map((k) => `- ${LABEL[k]}: ${WORD[items[k]]}`),
          "원본 상품의 품번이 확인되는 URL 또는 상품정보를 제공해 주세요.",
        ].join("\n");
  return {
    status,
    items,
    productLevelCode: code?.status === "CAPTURED" ? code.value : null,
    ruleId: code?.ruleId ?? rule.id,
    notice,
  };
}
