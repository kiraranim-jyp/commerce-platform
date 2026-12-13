/**
 * 🔵 MI-ORIGIN-REQUIRED-INFO-GATE(CPO 승인 2026-12-13) — 국내 검색 «전» 원본 필수정보 3개를 확인한다.
 *
 * 필수 = 브랜드 · 상품명 · 검증된 상품 단위 품번.
 * 🔴 상품 단위 품번 인정 규칙이 있는 브랜드(현재 Louise Misha 하나)에만 적용한다 — 규칙이 없으면 null(기존 흐름 그대로).
 * 🔴 사이즈별 SKU·바코드·상품명 일부로 품번을 대신하지 않는다 · 값을 지어내지 않는다.
 */
import type { ProductIdentityDna } from "@commerce/shared";

export type RequiredItemStatus = "CAPTURED" | "MISSING" | "AMBIGUOUS";
export type OriginGateStatus = "PASS" | "FAIL" | "HOLD";

export interface OriginRequiredInfoGate {
  status: OriginGateStatus;
  items: { brand: RequiredItemStatus; title: RequiredItemStatus; productLevelCode: RequiredItemStatus };
  productLevelCode: string | null;
  ruleId: string;
  /** 사용자에게 그대로 보여줄 안내(검색을 하지 않은 이유). PASS 면 null. */
  notice: string | null;
}

const LABEL = { brand: "브랜드", title: "상품명", productLevelCode: "상품 품번" } as const;
const WORD: Record<RequiredItemStatus, string> = { CAPTURED: "확인됨", MISSING: "확인되지 않음", AMBIGUOUS: "여러 값이라 확정할 수 없음" };

export function evaluateOriginRequiredInfo(dna: Pick<ProductIdentityDna, "brand" | "title" | "productLevelCode">): OriginRequiredInfoGate | null {
  const code = dna.productLevelCode;
  if (!code) return null;
  const items = {
    brand: (dna.brand?.value ?? "").trim() ? "CAPTURED" : "MISSING",
    title: (dna.title ?? "").trim() ? "CAPTURED" : "MISSING",
    productLevelCode: code.status === "CAPTURED" ? "CAPTURED" : code.status === "AMBIGUOUS" ? "AMBIGUOUS" : "MISSING",
  } as OriginRequiredInfoGate["items"];
  const vals = Object.values(items);
  const status: OriginGateStatus = vals.includes("MISSING") ? "FAIL" : vals.includes("AMBIGUOUS") ? "HOLD" : "PASS";
  const notice =
    status === "PASS"
      ? null
      : [
          "원본 상품의 필수정보를 확인할 수 없어 국내 상품 비교를 진행하지 않았습니다.",
          ...(Object.keys(items) as (keyof typeof items)[]).map((k) => `- ${LABEL[k]}: ${WORD[items[k]]}`),
          "원본 상품의 품번이 확인되는 URL 또는 상품정보를 제공해 주세요.",
        ].join("\n");
  return { status, items, productLevelCode: code.status === "CAPTURED" ? code.value : null, ruleId: code.ruleId, notice };
}
