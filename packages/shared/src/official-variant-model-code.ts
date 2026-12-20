/**
 * 🔵 ORIGIN-MODEL-CODE-01(CPO 승인 2026-12-20) — **브랜드 공식몰** 의 사이즈별 SKU 에서
 * 반복되는 제조사 품번 부분을 읽는다. 순수 함수 · 네트워크 0.
 *
 * 실측(louisemisha.com · Jasmina Coat): 설명·제목·URL 어디에도 품번이 없고, 품번은
 * 사이즈별 SKU `GRI-W26-R0300-CR.PINK-S-CR.FLOW-B.-03Y-103939` … 의 **공통 앞부분** 에만 있다.
 * 그 결과 원상품 품번이 null 이 되어, 제목에 `GRI-W26-R0300` 을 적은 국내 판매처(littleluna)까지
 * 「유사·낮은 일치」로 떨어졌다.
 *
 * 🔴 규칙 — 하나라도 어긋나면 **품번 미확인(null)** 이다:
 * ① 공식몰일 때만 — 사이트가 두 자리에 같이 적은 자기 이름(`siteBrandName`)이 원상품 브랜드와 같다.
 *    일반 판매처의 자체 SKU(예: junioredition `DB1-2`)를 제조사 품번으로 쓰지 않는다.
 * ② SKU 가 서로 다른 것이 2개 이상이고 전부 `-` 로 나뉜다.
 * ③ 공통 앞 «구획» 만 쓴다(문자 단위로 자르지 않는다) — SKU 전체를 품번으로 쓰지 않는다.
 * ④ 모든 변형에 똑같이 붙은 옵션값(=색상)이 공통부 끝에 있으면 그 구획을 뗀다.
 * ⑤ 남은 값의 마지막 구획에 숫자가 없으면(색상 단어로 끝나면) 모른다.
 */

export interface VariantSkuEntry {
  sku: string;
  /** 변형의 옵션 표기(예: `03Y / Cr.pink S-cr.flow B.`). 모르면 null. */
  optionTitle: string | null;
}

export type OfficialVariantModelCodeReason =
  | "NOT_OFFICIAL_SITE"
  | "TOO_FEW_VARIANTS"
  | "NO_COMMON_PREFIX"
  | "COLOR_SUFFIX_UNRESOLVED"
  | "NOT_CODE_SHAPE";

export type OfficialVariantModelCodeResult =
  | { code: string; basis: "COMMON_SKU_PREFIX"; variantCount: number }
  | { code: null; reason: OfficialVariantModelCodeReason };

/** 이름 비교용 — 대소문자·악센트·공백·기호를 지운다. */
export function normalizeBrandForOfficialMatch(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]/g, "");
}

const segmentsOf = (value: string): string[] =>
  value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .split("-")
    .filter((s) => s.length > 0);

/** 모든 변형에 똑같이 붙은 옵션 조각(= 그 상품 페이지의 고정 색상 등). */
function constantOptionParts(entries: readonly VariantSkuEntry[]): string[] {
  const titled = entries.map((e) => e.optionTitle?.trim() ?? "");
  if (titled.some((t) => t.length === 0)) return [];
  const parts = titled.map((t) => t.split(" / ").map((p) => p.trim()).filter(Boolean));
  return parts[0].filter((p) => parts.every((ps) => ps.some((q) => q.toUpperCase() === p.toUpperCase())));
}

export function deriveOfficialVariantModelCode(input: {
  brand: string | null | undefined;
  siteBrandName: string | null | undefined;
  variants: readonly VariantSkuEntry[];
}): OfficialVariantModelCodeResult {
  const brand = normalizeBrandForOfficialMatch(input.brand);
  const site = normalizeBrandForOfficialMatch(input.siteBrandName);
  if (!brand || !site || brand !== site) return { code: null, reason: "NOT_OFFICIAL_SITE" };

  const entries = input.variants.filter((v) => v.sku.trim().length > 0);
  const distinct = [...new Set(entries.map((v) => v.sku.trim().toUpperCase()))];
  if (distinct.length < 2) return { code: null, reason: "TOO_FEW_VARIANTS" };

  const split = distinct.map(segmentsOf);
  if (split.some((s) => s.length < 2)) return { code: null, reason: "NO_COMMON_PREFIX" };
  const common: string[] = [];
  for (let i = 0; i < split[0].length; i += 1) {
    const seg = split[0][i];
    if (!split.every((s) => s[i] === seg)) break;
    common.push(seg);
  }
  /** 🔴 공통부가 어떤 SKU 전체와 같으면 「변하는 꼬리」가 없다는 뜻 — 분리 근거가 없다. */
  if (common.length < 2 || split.some((s) => s.length <= common.length)) {
    return { code: null, reason: "NO_COMMON_PREFIX" };
  }

  let code = common;
  for (const part of constantOptionParts(entries)) {
    const tail = segmentsOf(part);
    if (tail.length === 0 || tail.length >= code.length) continue;
    const at = code.length - tail.length;
    if (tail.every((t, i) => code[at + i] === t)) code = code.slice(0, at);
  }

  const last = code[code.length - 1] ?? "";
  if (!/\d/.test(last)) return { code: null, reason: "COLOR_SUFFIX_UNRESOLVED" };
  const joined = code.join("-");
  if (code.length < 2 || joined.length < 5 || joined.length > 30 || !/[A-Z]/.test(joined)) {
    return { code: null, reason: "NOT_CODE_SHAPE" };
  }
  return { code: joined, basis: "COMMON_SKU_PREFIX", variantCount: distinct.length };
}
