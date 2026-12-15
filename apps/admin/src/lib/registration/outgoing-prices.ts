/**
 * 🔴🔴 TRUST-01F STEP 5 — «실제 전송 payload» 에서 기본가·옵션별 가격을 꺼낸다(순수).
 *
 * 등록 가격 게이트는 화면이 보낸 listing 값이 아니라 **외부로 나가는 그 payload** 를 본다.
 * 그래서 채널마다 payload 스키마에서 직접 읽는다:
 *   스마트스토어  originProduct.salePrice(기본가) + optionCombinations[].price(«차액») ⟹ 옵션 절대가 = 기본가 + 차액
 *   쿠팡          items[].salePrice(옵션별 절대가). item ↔ variant 대응은 빌더가 `product.variants` 순서 그대로
 *                 만든다(build-payload.ts variantSlots) ⟹ 같은 순서 + itemName 옵션 접미사까지 같아야 대응한다.
 *   롯데ON        spdLst[0].itmLst[].slPrc(옵션별 절대가) + itmOptLst(옵션 tuple)
 * 🔴 대응을 확신할 수 없으면 `ok:false` — 게이트가 막는다(추정 금지).
 */
import type { OutgoingOptionPrice } from "./price-confirmation";

export type OutgoingPrices =
  | { ok: true; basePriceKrw: number | null; basePriceInPayload: boolean; options: OutgoingOptionPrice[] }
  | { ok: false; reason: "PAYLOAD_SHAPE_UNKNOWN" | "ITEM_VARIANT_MAPPING_FAILED" };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/* ───────────── 스마트스토어 ───────────── */
interface NaverLike {
  originProduct?: {
    salePrice?: unknown;
    detailAttribute?: {
      optionInfo?: {
        optionCombinationGroupNames?: Record<string, unknown>;
        optionCombinations?: { optionName1?: string; optionName2?: string; optionName3?: string; optionName4?: string; price?: unknown }[];
      };
    };
  };
}

export function extractNaverOutgoingPrices(payload: unknown): OutgoingPrices {
  const p = payload as NaverLike | null;
  if (!p?.originProduct) return { ok: false, reason: "PAYLOAD_SHAPE_UNKNOWN" };
  const base = num(p.originProduct.salePrice);
  const info = p.originProduct.detailAttribute?.optionInfo;
  const combos = info?.optionCombinations ?? [];
  const groups = info?.optionCombinationGroupNames ?? {};
  const groupName = (i: number) => {
    const v = groups[`optionGroupName${i}`];
    return typeof v === "string" ? v : "";
  };
  const options: OutgoingOptionPrice[] = combos.map((c) => {
    const optionValues: Record<string, string> = {};
    for (const i of [1, 2, 3, 4] as const) {
      const value = c[`optionName${i}`];
      if (typeof value === "string" && value.trim()) {
        // 🔴 그룹명이 없는 값은 «식별 불가» — 빈 키로 넣으면 정규화가 버리므로 표식 키를 남겨 매칭을 실패시킨다.
        optionValues[groupName(i) || `__unnamed_group_${i}__`] = value;
      }
    }
    const delta = num(c.price);
    return { optionValues, priceKrw: base != null && delta != null ? base + delta : null };
  });
  return { ok: true, basePriceKrw: base, basePriceInPayload: true, options };
}

/* ───────────── 쿠팡 ───────────── */
interface CoupangLike {
  items?: { itemName?: unknown; salePrice?: unknown; priceUnresolvedReason?: unknown }[];
}
interface VariantLike {
  id: string;
  optionValues: Record<string, string>;
}

export function extractCoupangOutgoingPrices(
  payload: unknown,
  product: { variants?: VariantLike[] | null },
  title: string,
): OutgoingPrices {
  const items = (payload as CoupangLike | null)?.items;
  if (!Array.isArray(items) || items.length === 0) return { ok: false, reason: "PAYLOAD_SHAPE_UNKNOWN" };
  const variants = product.variants ?? [];
  const price = (it: (typeof items)[number]) => (it.priceUnresolvedReason != null ? null : num(it.salePrice));
  if (variants.length === 0) {
    if (items.length !== 1) return { ok: false, reason: "ITEM_VARIANT_MAPPING_FAILED" };
    return { ok: true, basePriceKrw: price(items[0]), basePriceInPayload: true, options: [] };
  }
  if (items.length !== variants.length) return { ok: false, reason: "ITEM_VARIANT_MAPPING_FAILED" };
  const options: OutgoingOptionPrice[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const v = variants[i];
    const suffix = Object.values(v.optionValues ?? {}).join(", ");
    const expectedName = suffix ? `${title} - ${suffix}` : title;
    // 🔴 순서 + 이름 두 축이 모두 맞아야 이 item 이 그 variant 의 것이다.
    if (items[i].itemName !== expectedName) return { ok: false, reason: "ITEM_VARIANT_MAPPING_FAILED" };
    options.push({ variantId: v.id, optionValues: v.optionValues ?? {}, priceKrw: price(items[i]) });
  }
  return { ok: true, basePriceKrw: null, basePriceInPayload: false, options };
}

/* ───────────── 롯데ON ───────────── */
interface LotteOnLike {
  spdLst?: { itmLst?: { itmOptLst?: { optNm?: unknown; optVal?: unknown }[]; slPrc?: unknown }[] }[];
}

export function extractLotteOnOutgoingPrices(payload: unknown): OutgoingPrices {
  const spd = (payload as LotteOnLike | null)?.spdLst;
  if (!Array.isArray(spd) || spd.length !== 1) return { ok: false, reason: "PAYLOAD_SHAPE_UNKNOWN" };
  const items = spd[0].itmLst;
  if (!Array.isArray(items) || items.length === 0) return { ok: false, reason: "PAYLOAD_SHAPE_UNKNOWN" };
  const withOptions = items.filter((it) => Array.isArray(it.itmOptLst) && it.itmOptLst.length > 0);
  if (withOptions.length === 0) {
    if (items.length !== 1) return { ok: false, reason: "ITEM_VARIANT_MAPPING_FAILED" };
    return { ok: true, basePriceKrw: num(items[0].slPrc), basePriceInPayload: true, options: [] };
  }
  if (withOptions.length !== items.length) return { ok: false, reason: "ITEM_VARIANT_MAPPING_FAILED" };
  const options = items.map((it) => {
    const optionValues: Record<string, string> = {};
    for (const o of it.itmOptLst ?? []) {
      if (typeof o.optNm === "string" && typeof o.optVal === "string") optionValues[o.optNm] = o.optVal;
    }
    return { optionValues, priceKrw: num(it.slPrc) };
  });
  return { ok: true, basePriceKrw: null, basePriceInPayload: false, options };
}
