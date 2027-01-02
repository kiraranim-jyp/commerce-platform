import {
  DEFAULT_KC_EXEMPTION_TEXT,
  isComplianceCritical,
  isCoupangSearchTagLength,
  itemKeyOf,
  kcSettingsTextConflictsWithProduct,
  type CoupangProductEdits,
  type CoupangRegisteredItem,
} from "@commerce/listing";

/** 🔵 COUPANG-DENIED-FIX-01 — 등록된 쿠팡 상품에서 바로잡을 것을 정한다(전송 0). 쓰는 곳: `compliance-fix` 라우트. */
export interface ComplianceFixChange {
  itemKey: string;
  field: "searchTags" | "notice";
  before: string;
  after: string;
}

/** 순수 함수 — 무엇을 바꿀지만 정한다(전송 0). */
export function planCoupangComplianceFix(
  items: readonly CoupangRegisteredItem[],
  ageGroup: string | undefined,
): { edits: CoupangProductEdits; changes: ComplianceFixChange[] } {
  const itemEdits: NonNullable<CoupangProductEdits["items"]> = {};
  const changes: ComplianceFixChange[] = [];
  for (const item of items) {
    const key = itemKeyOf(item);
    if (!key) continue;
    const patch: NonNullable<CoupangProductEdits["items"]>[string] = {};

    const tags = Array.isArray(item.searchTags) ? (item.searchTags as unknown[]) : null;
    if (tags) {
      const kept = tags.filter((t): t is string => typeof t === "string" && isCoupangSearchTagLength(t));
      if (kept.length !== tags.length) {
        patch.searchTags = kept;
        for (const t of tags) {
          if (typeof t === "string" && !isCoupangSearchTagLength(t)) {
            changes.push({ itemKey: key, field: "searchTags", before: t, after: "" });
          }
        }
      }
    }

    const notices = Array.isArray(item.notices) ? (item.notices as Record<string, unknown>[]) : [];
    for (const n of notices) {
      const name = typeof n.noticeCategoryDetailName === "string" ? n.noticeCategoryDetailName : "";
      const content = typeof n.content === "string" ? n.content : "";
      if (name && isComplianceCritical(name) && kcSettingsTextConflictsWithProduct(content, ageGroup)) {
        patch.notices = { ...(patch.notices ?? {}), [name]: DEFAULT_KC_EXEMPTION_TEXT };
        changes.push({ itemKey: key, field: "notice", before: content, after: DEFAULT_KC_EXEMPTION_TEXT });
      }
    }

    if (Object.keys(patch).length > 0) itemEdits[key] = patch;
  }
  return { edits: Object.keys(itemEdits).length > 0 ? { items: itemEdits } : {}, changes };
}
