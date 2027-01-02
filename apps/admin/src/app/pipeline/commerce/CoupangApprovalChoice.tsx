/**
 * 🔵 COUPANG-APPROVAL-CHOICE-01/02(CEO 2027-01-02) — 쿠팡 등록 방식: 임시저장(기본) ↔ 바로 승인 요청.
 *
 * 한 값(CommerceWorkspace 의 state)을 «두 자리» 가 같이 보여준다 — 등록 준비 카드의 [등록 시작] 위,
 * 그리고 판매 전 최종 확인 창. 🔴 두 자리가 동시에 마운트되므로 라디오 `name` 을 자리마다 다르게 준다
 * (같으면 브라우저가 두 그룹을 하나로 묶어 한쪽 체크가 다른 쪽을 지운다).
 */
export function CoupangApprovalChoice({
  requestApproval,
  onChange,
  name,
  testId,
}: {
  requestApproval: boolean;
  onChange: (requestApproval: boolean) => void;
  name: string;
  testId: string;
}) {
  return (
    <fieldset className="rounded-md border border-border bg-background p-3" data-testid={testId}>
      <legend className="px-1 text-xs font-medium text-text-tertiary">쿠팡 등록 방식</legend>
      <label className="mt-1 flex items-start gap-2 text-xs text-text-primary">
        <input
          type="radio"
          name={name}
          data-coupang-approval="saved"
          checked={!requestApproval}
          onChange={() => onChange(false)}
        />
        <span>
          <span className="font-medium">임시저장</span>
          <span className="block text-[11px] text-text-secondary">
            쿠팡 판매자센터(WING)에서 확인한 뒤 직접 승인 요청합니다. 그 전에는 판매되지 않습니다.
          </span>
        </span>
      </label>
      <label className="mt-2 flex items-start gap-2 text-xs text-text-primary">
        <input
          type="radio"
          name={name}
          data-coupang-approval="request"
          checked={requestApproval}
          onChange={() => onChange(true)}
        />
        <span>
          <span className="font-medium">바로 승인 요청</span>
          <span className="block text-[11px] text-text-secondary">
            등록과 동시에 쿠팡에 판매 승인을 요청합니다. 승인되면 바로 판매가 시작될 수 있습니다.
          </span>
        </span>
      </label>
    </fieldset>
  );
}
