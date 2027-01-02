"use client";

import { useState } from "react";
import type { CanonicalProduct } from "@commerce/shared";
import {
  BULK_REFERENCE_FIELDS,
  describeBulkReferencePlan,
  planProductBulkReference,
  type BulkReferenceField,
} from "@commerce/listing";
import { InfoTip } from "./registration-fields";

/** P-6 P1(CEO 지시, 2026-08-29) — "기본정보에서 값을 불러오지 못한 항목들을
 * 셀러가 하나씩 처리하지 않도록" 개선. 기존에는 이 9개 필드(N-3.45 화이트리스트,
 * reference-eligibility.ts) 각각의 "상세페이지 참조로 등록" 버튼이 스마트스토어
 * 탭 안에 개별로만 있었다 — 누락 항목이 여러 개면 사용자가 그 탭까지 가서
 * 하나씩 눌러야 했다. 이 패널은 "기본정보" 탭(SourceDataView 바로 아래)에서
 * 누락 항목을 한 번에 모아 보여주고, 체크한 항목만 일괄로 참조 처리한다.
 *
 * "누락"의 기준은 PlatformPreview.tsx의 ReferenceEligibleFieldRow가 이미 쓰는
 * 기준과 동일하다 — source==="REQUIRED"(값이 아직 없다는 뜻, emptyField()의
 * 기본값). 새 판단 기준을 만들지 않는다(단일 소스 원칙 유지).
 *
 * KC 인증정보(certificationType/childCertification)는 NOTICE_REFERENCE_ELIGIBLE_FIELDS
 * 화이트리스트에 애초에 없으므로 이 패널에는 절대 나타나지 않는다(N-3.45 STEP10
 * 영구 가드가 여기서도 그대로 적용된다 — 별도 체크 불필요, 화이트리스트를
 * 벗어난 필드를 순회하지 않는다). */

const FIELD_LABEL: Record<BulkReferenceField, string> = {
  itemName: "품명",
  /* DELTA-B(CEO 판정, 2026-09-15) — 이 패널이 다루는 것은 **고시정보** 쪽
     모델명뿐이다. 여기서 «상세페이지 참조»로 채워지는 자리가 정확히 그것이고,
     「네이버 쇼핑 카탈로그 모델명」은 이 패널로는 끝내 채워지지 않는다. 그냥
     "모델명"이라고 적어 두면 셀러는 체크 한 번으로 둘 다 끝났다고 믿는다. */
  modelName: "고시정보 모델명",
  weight: "중량",
  material: "소재",
  color: "색상",
  careInstructions: "세탁방법/취급주의",
  recommendedAge: "사용연령",
  importer: "수입사명",
};

/**
 * 🔵 DETAIL-REF-BULK-01(CEO 2027-01-02) — 원산지도 «비어 있으면» 일괄 「상세페이지 참조」에 넣는다.
 *
 * 원산지는 위 8개(고시 화이트리스트)와 «다른» 자리다 — 값이 비면 스마트스토어가 「원산지 직접입력」을
 * 요구하며 등록을 막는다. 셀러가 직접 「상세페이지 참조」를 적었을 때 세 채널 등록이 통과했다
 * (2027-01-01 운영 실측: 스마트스토어 13927285636). 그 «같은 값» 을 넣는다 — 새 규칙이 아니다.
 * 🔴 값이 있으면 건드리지 않는다(기존 값 보존 원칙 그대로).
 */
export const ORIGIN_DETAIL_REFERENCE_VALUE = "상세페이지 참조";

export function isOriginMissing(product: Pick<CanonicalProduct, "countryOfOrigin">): boolean {
  return !product.countryOfOrigin?.value?.trim();
}

export function MissingFieldsBulkPanel({
  product,
  onBulkApply,
}: {
  product: CanonicalProduct;
  onBulkApply: (fields: BulkReferenceField[], options?: { origin?: boolean }) => void;
}) {
  /* ══ URGENT ②ⓐ (CPO 확정, 2026-10-03) ═══════════════════════════════════
     🔴 여기 있던 것: NOTICE_REFERENCE_ELIGIBLE_FIELDS(9개)를 직접 순회해서
     **제조사도 일괄 참조 대상**이었다. 참조를 넣으면 resolveManufacturer 의
     5단 폴백이 «멈춘다»(DETAIL_REFERENCE 분기) — 브랜드 관리·판매자 기본값에
     더 정확한 제조사가 있는데 참조가 그것을 덮는다. 체크박스로 «고르는» 경우에도
     위험은 같다(CPO: "체크박스 방식이라고 해서 이 위험이 달라지지 않는다").

     그래서 대상을 BULK_REFERENCE_FIELDS(8개 = 화이트리스트 − manufacturer)로
     바꾼다. 🔴 목록을 여기서 또 적지 «않는다» — 그 상수가 화이트리스트에서
     빼서 만들어지므로 둘이 갈라지지 않는다.
     🔴 제조사의 «개별» 「상세페이지 참조」 선택은 그대로다(PlatformPreview 의
     ReferenceEligibleFieldRow). 없앤 것은 «일괄» 경로 하나다.
     🔴 KC 필드는 애초에 화이트리스트에 없어 여기 올 수 없다(N-3.45 영구 가드). */
  const missingFields = BULK_REFERENCE_FIELDS.filter((key) => product[key].source === "REQUIRED");
  const originMissing = isOriginMissing(product);
  const [checked, setChecked] = useState<Set<BulkReferenceField>>(new Set());
  const [originChecked, setOriginChecked] = useState(false);
  /* 🔴 새 상태 «체계» 를 만든 것이 아니다 — 방금 누른 결과 한 줄을 담는 칸이다. */
  const [lastResult, setLastResult] = useState<string | null>(null);

  // 누락 항목이 없으면(전부 값이 있거나 이미 참조 처리됨) 패널 자체를 숨긴다 —
  // "처리할 게 없는데 빈 패널이 보이는" 혼란을 막는다.
  if (missingFields.length === 0 && !originMissing) return null;

  const allChecked = missingFields.every((f) => checked.has(f)) && (!originMissing || originChecked);

  function toggle(field: BulkReferenceField) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  }

  function toggleAll() {
    setChecked(allChecked ? new Set() : new Set(missingFields));
    setOriginChecked(!allChecked && originMissing);
  }

  const selectedCount = checked.size + (originMissing && originChecked ? 1 : 0);

  function apply() {
    if (selectedCount === 0) return;
    onBulkApply(Array.from(checked), { origin: originMissing && originChecked });
    setChecked(new Set());
    setOriginChecked(false);
  }

  /* ══ URGENT ② (CPO 확정, 2026-10-03) — 「버튼 한 번」 ═══════════════════
     체크박스로 고르는 기존 경로는 «그대로» 둔다(개별 선택 유지 지시). 이 버튼은
     그 위에 하나를 더하는 것이고, 하는 일은 planProductBulkReference 가 정한다 —
     여기서 규칙을 다시 쓰지 «않는다»(빈 칸만 · 기존값 보존 · 멱등 · 8개 한정).
     🔴 적용은 기존 onBulkApply(setProduct 일괄) 를 그대로 쓴다. 개별 state
     업데이트를 새로 만들지 않는다. */
  const bulkPlan = planProductBulkReference(product);

  const applyAllCount = bulkPlan.applied.length + (originMissing ? 1 : 0);

  function applyAll() {
    if (applyAllCount === 0) return;
    onBulkApply(bulkPlan.applied, { origin: originMissing });
    setChecked(new Set());
    setOriginChecked(false);
    const base = bulkPlan.applied.length > 0 ? describeBulkReferencePlan(bulkPlan) : "";
    setLastResult([base, originMissing ? "원산지 적용" : ""].filter(Boolean).join(" · "));
  }

  return (
    <section className="rounded-lg border border-border p-4 text-sm">
      {/* REWORK-11 ⑤(CEO 지시, 2026-09-15: "설명으로 화면을 채우지 마라") —
          제목 + **한 줄** + 항목 목록. 여기 있던 4줄짜리 정책 설명(값을 지어내지
          않는다 · 등록 시점 표기 · 되돌리는 법)은 지워진 것이 아니라 ⓘ로 접혔다. */}
      <h3 className="text-base font-medium">
        불러오지 못한 항목 ({missingFields.length + (originMissing ? 1 : 0)}개)
        {/* REWORK-12 ⑤(CEO 판정, 2026-09-15) — 138자 → 43자. "무엇인지"만 남긴다. */}
        <InfoTip text="상세페이지에 이미 나와 있는 정보를 «상세페이지 참조»로 한 번에 등록합니다." />
      </h3>
      <p className="mt-1 text-xs text-text-secondary">원본 페이지에서 값을 확인하지 못한 등록 정보입니다.</p>

      <div className="mt-3 space-y-1.5">
        <label className="flex items-center gap-2 border-b border-border pb-1.5 text-xs font-medium text-text-secondary">
          <input type="checkbox" checked={allChecked} onChange={toggleAll} />
          전체 선택
        </label>
        {originMissing && (
          <label className="flex items-center gap-2 py-0.5 text-sm" data-bulk-field="countryOfOrigin">
            <input type="checkbox" checked={originChecked} onChange={() => setOriginChecked((v) => !v)} />
            원산지
          </label>
        )}
        {missingFields.map((field) => (
          <div key={field}>
            <label className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" checked={checked.has(field)} onChange={() => toggle(field)} />
              {FIELD_LABEL[field]}
            </label>
            {/* REWORK-8 ①(CEO 지시, 2026-09-15) — 이 패널에서 «참조»가 **절반만**
                통하는 필드가 하나 있다. 모델명은 고시정보 쪽만 대체되고 네이버
                쇼핑 카탈로그 모델명은 비어 있는 채로 남아 등록을 계속 막는다
                (REWORK-6 확정). 지금까지 이 줄은 다른 8개와 똑같이 생겨서,
                체크하고 적용한 셀러는 "처리했다"고 믿은 채 막다른 길로 갔다.
                🔴 문구만 고치는 게 아니다 — 같은 화면의 「Source Data」에 실제
                입력칸을 만들었고(SourceDataView), 이 줄은 그리로 보낸다. */}
            {/* REWORK-11 ⑤ — 여기 있던 4줄짜리 경고가 ⓘ로 접혔다. 화면에 남는
                것은 한 줄과 ⓘ 하나이고, 글자는 툴팁에 그대로 있다. */}
            {field === "modelName" && (
              <p className="ml-6 text-[11px] text-warning">
                ⚠ 이 체크로는 「고시정보 모델명」만 채워집니다
                {/* REWORK-12 ⑤ — 162자 → 53자. 이 체크가 **무엇을 채우고 무엇을
                    못 채우는지**만 남긴다(가는 길은 위 경고 한 줄이 이미 말한다). */}
                <InfoTip text="모델명은 두 가지입니다 — 「고시정보 모델명」만 채워지고 「네이버 쇼핑 카탈로그 모델명」은 별도 값입니다." />
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={applyAll}
          disabled={applyAllCount === 0}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          상세페이지 참조 전체 적용
        </button>
        <button
          type="button"
          onClick={apply}
          disabled={selectedCount === 0}
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-secondary disabled:opacity-50"
        >
          선택 {selectedCount}건 상세페이지 참조로 일괄 등록
        </button>
      </div>
      {lastResult && <p className="mt-2 text-xs text-text-secondary">{lastResult}</p>}
    </section>
  );
}
