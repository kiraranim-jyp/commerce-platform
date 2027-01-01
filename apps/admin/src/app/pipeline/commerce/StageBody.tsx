"use client";

import { useState } from "react";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { readinessStateToLevel, type ReadinessLevel } from "./readiness-state";
import type { RegistrationChannel } from "./registration-channels";
import type { CommerceId } from "./commerce-registry";
import {
  PREPARE_SURFACE_LABEL,
  prepareSurfaceOf,
  type PrepareSurface,
  type StageFocus,
} from "./stage-focus";
import { SUB_STEP_ICON, type SubStep, type SubStepStatus, type Workflow } from "./workflow";

/**
 * UX 2.2(CEO 지시, 2026-09-11) — 본문의 주인공은 상단 Flow의 현재 단계가 정한다.
 *
 * ── 이 컴포넌트가 없앤 화면 ──────────────────────────────────────────────
 * 예전 상품정보 탭은 단계와 무관하게 언제나 같은 순서로 전부 펼쳐져 있었다:
 *   MI → 국내 가격비교 → 해외 가격비교 → 이미지 → Source Data → 필수정보 → …
 * 상단이 "③ 등록 준비"라고 말해도 본문은 ②의 근거들을 전부 원래 크기로 들고
 * 있었고, 끝난 단계가 지금 할 일보다 더 넓은 자리를 차지했다.
 *
 * ── 이 컴포넌트가 하는 일 ────────────────────────────────────────────────
 * 단계마다 **딱 하나**를 크게 놓고 나머지는 접는다. 접는 것이지 지우는 것이
 * 아니다 — 모든 섹션은 같은 화면에서 한 번의 클릭으로 열린다(정보 삭제 없음).
 *
 * ── 이 컴포넌트가 하지 않는 일 ───────────────────────────────────────────
 * 1. 단계를 판정하지 않는다(workflow.ts). 무게를 정하지도 않는다(stage-focus.ts).
 * 2. 섹션의 내용을 만들지 않는다 — 무거운 작업 UI는 전부 CommerceWorkspace가
 *    이미 만들어 ReactNode로 넘겨준다. 그래야 핸들러/상태 소유권이 지금처럼
 *    한 곳에 남고, 여기서 같은 편집기의 두 번째 사본이 생기지 않는다.
 */
export interface StageSurfaces {
  /** 상품명·브랜드·옵션·상세설명 편집기(Source Data). */
  source: React.ReactNode;
  /** 이미지 편집기. */
  images: React.ReactNode;
  /**
   * UX 2.5(CEO 지시, 2026-09-11) — 판매가격 확정 카드(PriceEditor).
   *
   * 이 자리에 **노드 하나**로 들어온다는 점이 중요하다. 아래에서 이 값은
   * 두 위치(③ 체크리스트에서 펼친 자리 / "언제든 열어볼 수 있는 것"의 접힘)에
   * 쓰이지만, 두 자리가 동시에 그려지지 않도록 서로 배타적으로 막혀 있고
   * 실제 PriceEditor 엘리먼트는 CommerceWorkspace가 한 번만 만든다 — 화면에
   * 확정 카드가 두 벌 생기면 같은 상품이 위아래에서 다른 판매가를 말한다.
   *
   * MI/PRICE-1(CEO 지시, 2026-09-12) — 이 노드에 계산 사슬은 더 이상 없다.
   * 상세 계산은 MI ③ 💰 수익성의 접힘 하나에만 있고, 여기 남은 것은 "권장가를
   * 최종가로 확정할 것인가"뿐이다.
   */
  price: React.ReactNode;
  /** 채널별 필수 정보 일괄 처리 패널. */
  required: React.ReactNode;
}

/**
 * UX 2.5 — 가격 계산기로 데려갈 때 쓰는 스크롤 앵커.
 *
 * CommerceWorkspace가 surfaces.price 노드에 직접 붙이므로, 체크리스트에서
 * 펼쳤든 아래 접힘에서 열었든 같은 id가 따라다닌다(자리마다 다른 앵커를 두면
 * 어느 쪽이 열렸는지에 따라 스크롤이 조용히 실패한다).
 */
export const PRICE_SURFACE_ANCHOR_ID = "price-surface";

export function StageBody({
  focus,
  workflow,
  surfaces,
  archive,
  channels,
  onGoToChannel,
  commerceSelector,
  commerceRunner,
  openPriceSurfaceRequest = 0,
  onApplyPrice,
}: {
  focus: StageFocus;
  workflow: Workflow;
  surfaces: StageSurfaces;
  /* 🔴🔴 WU-149 STEP 1/6 — 여기 있던 `marketEvidence` 슬롯과
     `openMarketEvidenceRequest` 카운터를 **지웠다**.

     그 슬롯이 들고 있던 것은 `DomesticShopSearch`·`ComparisonShopSearch` 둘,
     즉 **셀러에게 후보 연구 과정을 보여주는 화면** 이었다. 그리고 그 둘을 감싼
     「📊 시장 가격 비교」 접힘은 「📊 시장 판매 판단」과 **같은 시장 가격을 두 번째로**
     말하는 영역이었다 ⟹ 가격 owner 가 둘이 된다(CPO §9).
     🟢 셀러가 보는 가격/판단 영역은 이제 **「📊 시장 판매 판단」 하나** 다. */
  /** 변경 이력·백로그처럼 단계와 무관한 기록. 항상 맨 아래 접힘. */
  archive: React.ReactNode;
  /** 🔵 SELLER-PRICE-APPLY-01 — 판매가 «적용» 한 번(상품 판매가 = 모든 커머스 기본가). */
  onApplyPrice?: (amountKrw: number) => void;
  channels: RegistrationChannel[];
  /** N-05-A — ③ 등록 준비 맨 위의 「등록할 커머스」 선택기. 없으면 그리지 않는다. */
  commerceSelector?: React.ReactNode;
  /** N-05-C — ④ 커머스 등록의 실행 줄. 🔴 여기에는 체크박스를 다시 세우지 않는다. */
  commerceRunner?: React.ReactNode;
    /*
   * REWORK-4 §1(CEO 지시, 2026-09-14) — 여기 있던 `commerceManagement` 슬롯이
   * 사라졌다. 상품정보 탭의 「🛒 커머스 관리정보」 접힘을 통째로 없앤다.
   *
   * 🔴 **저장을 지운 것이 아니다.** CanonicalProduct.lotteOnChannelInfo는 그대로
   * 남아 있고(c451e79가 "탭을 옮기면 롯데ON 입력이 전부 사라지던" 버그를 고친
   * 그 저장이다), 롯데ON 탭이 지금까지와 똑같이 그 값을 읽고 쓴다. 없어진 것은
   * **상품정보 화면에서 그 값을 한 번 더 읽어주던 자리** 하나뿐이다 —
   * 커머스 값을 보는 곳은 그 채널 탭 하나여야 한다는 이번 통일의 결론이다.
   */
  /** 채널 화면으로 데려간다. 등록을 여기서 실행하지 않는다 — 등록 게이트는
   * 지금까지와 같이 그 화면 하나가 책임진다(ActionCenter와 같은 원칙). */
  onGoToChannel: (id: CommerceId) => void;
  /**
   * UX 2.5 — "가격을 보여달라"는 요청이 바깥에서 올 때마다 1씩 올라가는 값.
   *
   * 불리언이 아니라 카운터인 이유: 같은 요청이 두 번 올 수 있기 때문이다
   * (판단 카드의 [가격/마진 확인]을 닫았다가 다시 누르는 경우). 불리언이면
   * 두 번째 클릭에서 값이 그대로라 아무 일도 일어나지 않는다.
   */
  openPriceSurfaceRequest?: number;
}) {
  /**
   * ③에서 지금 펼쳐 작업 중인 항목. **이 상태가 여기 있는 이유**는 아래 접힘
   * 목록이 같은 값을 봐야 하기 때문이다 — 셀러가 "이미지"를 골라 편집기를 펼쳤는데
   * 아래에 "이미지 ▾" 섹션이 그대로 남아 있으면 같은 편집기가 한 화면에 두 벌
   * 뜬다. 어느 쪽이 진짜인지 알 수 없어지는 그 상태가 UX 2.2가 없애려는 것이다.
   *
   * null이면 "손볼 것이 있는 첫 항목"이 펼쳐진다(workflow.ts가 정한 순서 그대로).
   */
  const [pickedKey, setPickedKey] = useState<string | null>(null);

  /**
   * UX 2.5 — 가격 계산기를 여는 길은 ③ 체크리스트 말고도 있다: ② 시장 판단
   * 카드의 [가격/마진 확인], 해외 가격비교의 같은 버튼, 상단 Flow의 "판매가격"
   * 항목. 그런데 현재 단계가 ③이 아니면 위 체크리스트 자체가 그려지지 않아
   * pickedKey만으로는 열 방법이 없다 — 그때는 아래 "언제든 열어볼 수 있는 것"에
   * 있는 같은 노드를 대신 펼친다. 두 경로 모두 결국 같은 편집기 하나를 연다.
   *
   * useEffect가 아니라 렌더 중 동기화인 이유는 이 저장소의 다른 파생 state
   * (PriceEditor의 LiveNumberField 등)와 같다 — 한 번 더 그리는 대신 이번
   * 렌더에서 바로 맞춘다.
   */
  const [priceOpen, setPriceOpen] = useState(false);
  const [syncedPriceRequest, setSyncedPriceRequest] = useState(openPriceSurfaceRequest);
  if (openPriceSurfaceRequest !== syncedPriceRequest) {
    setSyncedPriceRequest(openPriceSurfaceRequest);
    setPriceOpen(true);
    setPickedKey("price");
  }

  /* 🔴 WU-149 STEP 6 — 여기 있던 `marketEvidenceOpen` 동기화를 지웠다(열 접힘이 없다). */

  const prepareSubSteps = focus.main === "PREPARE" ? workflow.current.subSteps : [];
  const activePrepareKey =
    pickedKey != null && prepareSubSteps.some((s) => s.key === pickedKey)
      ? pickedKey
      : defaultHighlightKey(prepareSubSteps);
  /** 아래 접힘 목록에서 빼야 하는 작업면 — 지금 위에서 펼쳐 쓰고 있는 것. */
  const expandedSurface: PrepareSurface | null =
    focus.main === "PREPARE" && activePrepareKey != null ? prepareSurfaceOf(activePrepareKey) : null;

  return (
    <div className="space-y-4">
      {focus.main === "COLLECTION" && <CollectionStage workflow={workflow} images={surfaces.images} />}

      {focus.main === "MARKET" && <MarketStage workflow={workflow} />}

      {/* 🔴 ③의 본문. 새 Stepper 를 만들지 않았으므로 단계 전환이 그대로
          이 본문을 고른다 — 화면에 진행 표시가 둘이 되지 않는다. */}

      {focus.main === "PREPARE" && (
        <PrepareStage
          subSteps={prepareSubSteps}
          headline={workflow.current.headline}
          activeKey={activePrepareKey}
          onPick={setPickedKey}
          surfaces={surfaces}
          channels={channels}
          onGoToChannel={onGoToChannel}
          commerceSelector={commerceSelector}
          onApplyPrice={onApplyPrice}
        />
      )}

      {/* 🔴 ④ 에는 선택기를 «복제하지 않는다». ③ 은 「어디에 등록할 것인가」,
          ④ 는 「고른 곳에 실제로 등록한다」 — 같은 체크박스가 두 번 서면 셀러는
          「여기서 다시 골라야 하나」로 읽는다(CPO 지시 D). */}
      {focus.main === "REGISTER" && (
        <RegisterStage
          workflow={workflow}
          channels={channels}
          onGoToChannel={onGoToChannel}
          commerceRunner={commerceRunner}
        />
      )}

      {/* ── 이 단계에서 주인공이 아닌 것들 ──────────────────────────────
          전부 남아 있고 전부 한 번의 클릭으로 열린다. 제목에 무엇이 들어
          있는지 한 줄로 적어서 "열어봐야 아는" 접힘을 만들지 않는다.

          UX 2.4(CEO 지시, 2026-09-11) — 이 묶음에 이름을 붙인다. 지금까지는
          접힌 섹션들이 위 단계 패널과 아무 구분 없이 이어져서, 이미지·Source
          Data가 "지금 해야 할 일"과 같은 층위로 보였다. 한 줄짜리 머리말이
          "여기부터는 이 단계의 일이 아니다"를 말한다 — 접힘/내용은 그대로다. */}
      <div className="space-y-2">
        <p className="px-1 text-[11px] font-medium uppercase tracking-wide text-text-tertiary">
          이 단계의 일은 아니지만 언제든 열어볼 수 있는 것
        </p>
        {/* UX 2.5(CEO 지시, 2026-09-11) — 가격은 ③의 항목이지만, 어느 단계에서도
            열 수 있어야 한다: 셀러가 가격을 다시 보고 싶어지는 순간은 대개 ②
            판단 카드를 읽은 직후지 ③에 들어와 있을 때가 아니다. 위에서 이미
            펼쳐 쓰고 있으면(expandedSurface === "PRICE") 여기 또 두지 않는다 —
            이미지와 같은 규칙이고, 이유도 같다(계산기가 두 벌 뜨면 안 된다). */}
        {expandedSurface !== "PRICE" && (
          <CollapsibleSection
            title={PREPARE_SURFACE_LABEL.PRICE}
            /* MI/PRICE-1 — 요약이 계산 사슬을 다시 적지 않는다. 이 카드가 묻는
               것은 "얼마로 팔 것인가" 하나이고, 그 값이 어떻게 나왔는지는 MI
               ③ 💰 수익성이 답한다. */
            summary="권장 판매가격을 확인하고 최종 판매가격을 확정합니다 · 여기서 정한 한 값이 모든 채널의 기본 판매가가 됩니다"
            open={priceOpen}
            onToggle={setPriceOpen}
          >
            {surfaces.price}
          </CollapsibleSection>
        )}
        {/**
         * 🔴🔴🔴 WU-149 STEP 6 — **여기 있던 「📊 시장 가격 비교」 접힘을 제거했다.**
         *
         * 🔴 그 접힘은 「📊 시장 판매 판단」(결론 영역)과 **같은 시장 가격을 두 번째로**
         *    말했다 — 열면 국내/해외 후보 표가 서고 셀러는 그 숫자와 위 결론 중 어느
         *    것이 진짜인지 알 수 없었다. 그것이 CPO §9 가 지목한 **중복 가격 영역** 이다.
         * 🟢 가격 owner 는 이제 하나다 — `MarketPriceComparison`(「📊 시장 판매 판단」).
         * 🔴 **여기에 두 번째 가격/후보 영역을 다시 만들지 않는다**(`wu-149 M3`).
         */}
        {/* ③에서 이미지 항목을 펼쳐 작업 중이면 여기 또 두지 않는다 —
            같은 편집기가 한 화면에 두 번 뜨면 어느 쪽이 진짜인지 알 수 없다. */}
        {focus.main !== "COLLECTION" && expandedSurface !== "IMAGES" && (
          <CollapsibleSection
            title={PREPARE_SURFACE_LABEL.IMAGES}
            summary={focus.images === "EDIT" ? "등록용 이미지 선택·정렬" : "판단·등록에 쓰는 참고 이미지"}
          >
            {surfaces.images}
          </CollapsibleSection>
        )}
        {/* Source Data는 어느 단계에서도 기본 접힘이다(UX 2.2 명시 지시). */}
        {expandedSurface !== "SOURCE" && (
          <CollapsibleSection
            title={PREPARE_SURFACE_LABEL.SOURCE}
            summary="원본 사이트에서 추출한 값 — 직접 수정할 수 있습니다"
          >
            {surfaces.source}
          </CollapsibleSection>
        )}
        {/* REWORK-4(CEO 지시, 2026-09-14) — **빠져 있던 한 자리를 채운다.**

            price·images·source는 전부 "③의 작업면이지만 어느 단계에서도 열 수
            있는 것"으로 여기 접힘을 하나씩 갖고 있었는데, required만 없었다.
            그래서 「불러오지 못한 항목 … 상세페이지 참조로 일괄 등록」 패널에
            도달하는 길이 **③에서 그 체크리스트 항목을 펼쳤을 때 하나뿐**이었다
            (PrepareWorkSurface의 surface === "REQUIRED" 분기).

            그 하나뿐인 길이 이번에 닫혔다: ③ 체크리스트에서 카테고리 항목이
            빠지면서 ④로 넘어가는 창이 넓어졌고, "카테고리 미확정 + 필수정보부족
            0"인 상품은 곧바로 ④에 서기 때문에 ③ 체크리스트 자체가 그려지지
            않는다. 그런데 그 상태에서도 이 패널이 다룰 항목(품명·모델명·중량…
            source === "REQUIRED")은 그대로 남아 있다 — 채널 readiness가 세는
            blockingCount와 이 패널이 세는 누락 항목은 애초에 다른 값이다.

            새 설계를 만들지 않는다. 위 price/source와 **같은 규칙**을 그대로
            적용한다: ③에서 지금 펼쳐 쓰고 있으면 여기 두지 않는다(같은 패널이
            한 화면에 두 벌 뜨면 어느 쪽 체크박스가 진짜인지 알 수 없다).

            🔴 대상 필드는 한 건도 줄이지 않는다 — 무엇을 보여줄지는 지금까지와
            같이 MissingFieldsBulkPanel 자신이 NOTICE_REFERENCE_ELIGIBLE_FIELDS로
            정한다. KC/인증이 "상세페이지 참조"로 대체되지 않는 성질도 그대로다
            (그 화이트리스트에 애초에 없다 — N-3.45 STEP10 영구 가드).
            처리할 항목이 없으면 패널이 스스로 null을 돌려주므로 빈 접힘이
            남지도 않는다. */}
        {expandedSurface !== "REQUIRED" && (
          <CollapsibleSection
            title={PREPARE_SURFACE_LABEL.REQUIRED}
            summary="원본에서 불러오지 못한 등록 정보 — 상세페이지에 이미 나와 있다면 «상세페이지 참조»로 한 번에 처리합니다"
          >
            {surfaces.required}
          </CollapsibleSection>
        )}
        {/* REWORK-4 §1(CEO 지시, 2026-09-14) — 여기 있던 「🛒 커머스 관리정보」
            접힘을 **화면에서** 없앴다. 채널 관리값(롯데ON 고시·인증·배송 번호,
            채널 전용 판매가)을 읽는 자리는 그 채널 탭 하나여야 한다 — 상품정보가
            같은 값을 한 번 더 읽어주면 "어느 화면이 진짜인가"가 다시 생긴다.

            🔴 저장은 그대로다. CanonicalProduct.lotteOnChannelInfo도, 그 값을
            읽고 쓰는 롯데ON 탭도 한 줄도 바뀌지 않았다(three-layer-realign.test.ts
            증명 2·6이 그 사실을 계속 지킨다). 지운 것은 화면 한 자리다. */}
        {archive}
      </div>
    </div>
  );
}

/**
 * ③에서 기본으로 펼쳐 둘 항목. 손볼 것이 있는 첫 항목이고, 없으면 첫 항목이다.
 * workflow.ts가 이미 만든 순서를 그대로 쓴다 — 여기서 우선순위를 다시 정하지
 * 않는다(카테고리가 맨 앞인 이유도 그쪽 주석에 근거가 남아 있다).
 */
function defaultHighlightKey(subSteps: SubStep[]): string | null {
  return (
    subSteps.find((s) => s.status === "ATTENTION")?.key ??
    subSteps.find((s) => s.status === "RUNNING")?.key ??
    subSteps[0]?.key ??
    null
  );
}

/* ────────────────────────────── ① 상품 수집 ────────────────────────────── */

/**
 * 수집 중 화면은 page.tsx가 담당하므로(결과 도착 전) 여기까지 오는 경우는
 * 드물다. 그래도 비워두지 않는다 — 단계가 넷인데 본문이 셋만 알고 있으면
 * 언젠가 "상단은 ①인데 본문이 비어 있다"가 된다.
 */
function CollectionStage({ workflow, images }: { workflow: Workflow; images: React.ReactNode }) {
  return (
    <StagePanel index={1} title="상품 수집" headline={workflow.current.headline}>
      <ol className="space-y-1">
        {workflow.current.subSteps.map((sub) => (
          <li key={sub.key} className="flex items-start gap-1.5 text-xs">
            <span className={`w-3 shrink-0 ${SUB_ICON_CLASS[sub.status]}`} aria-hidden>
              {SUB_STEP_ICON[sub.status]}
            </span>
            <span className={sub.status === "RUNNING" ? "font-medium text-text-primary" : "text-text-secondary"}>
              {sub.label}
              {sub.message && <span className="ml-1 text-text-tertiary">{sub.message}</span>}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 border-t border-border pt-3">{images}</div>
    </StagePanel>
  );
}

/* ────────────────────────────── ② 시장 판단 ────────────────────────────── */

/**
 * ②의 주인공은 MI 카드다. 그 카드는 이 아래가 아니라 **이 컴포넌트 위**에
 * 있다(CommerceWorkspace가 탭 분기 밖에서 한 번만 마운트한다 — 쿠팡 탭이
 * 복원된 세션에서도 분석이 돌아야 하기 때문이다). 여기서는 그 판단의 근거를
 * 이어서 놓는다: 국내 → 해외 가격비교. 이미지가 이 위로 올라오는 일은 없다.
 *
 * ── UX 2.4(CEO 지시, 2026-09-11) — 결론과 근거의 경계를 조인다 ────────────
 * 지금까지 이 패널은 MI 카드와 **똑같은 껍데기**(같은 테두리·같은 "지금 단계"
 * 머리말)를 쓰고 있었다. 그래서 국내 가격비교·해외 가격비교가 판단의 근거가
 * 아니라 판단과 나란한 또 하나의 결론처럼 읽혔다 — 그 아래 이미지·Source Data
 * 까지 같은 무게로 이어지면서 "결론이 어디였지?"가 다시 생긴다.
 *
 * 그래서 이 블록은 스스로를 근거라고 부르고(제목), 위 카드가 결론이라는 사실을
 * 머리말에서 직접 말한다. 내용·컴포넌트·데이터는 한 줄도 바뀌지 않는다 —
 * 바뀌는 것은 이 덩어리가 자기를 무엇이라고 소개하는가뿐이다.
 */
/**
 * 🔴🔴🔴 WU-149 STEP 1/6 — **이 단계의 본문에서 후보 연구 UI 가 사라졌다.**
 *
 * 🔴 전에는 이 자리에 `marketEvidence` 슬롯(국내/해외 후보 표 둘)이 있었다. 그래서
 *    ② 시장 판단 단계의 본문이 **후보 조사 화면** 이었고, 셀러는 결론을 읽은 뒤 다시
 *    후보를 하나씩 보며 **스스로 판단** 해야 했다(CPO 가 지목한 그 구조).
 * 🟢 이제 이 단계의 결론·근거는 **화면 맨 위 「📊 시장 판매 판단」 하나** 에 모여 있다
 *    (동일상품 수 · 판매상태 · 가격 · 🇰🇷 시장 가격대 / 🌎 통화별 최저 확인가).
 * 🔴 **여기에 가격 숫자나 후보 목록을 다시 세우지 않는다** — 세우는 순간 가격 owner 가
 *    둘이 되고 그것이 이 WU 가 없앤 상태다(`wu-149 M1`·`M3`).
 * 🟢 단 **빈 단계로 두지 않는다**(`wu-058` 「단계마다 본문 하나」) — 이 패널은 결론이
 *    어디 있는지 한 줄로 말한다.
 */
/**
 * ══════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 UXC-진행 — **96초 동안 «무엇을 하는지» 를 보여준다**(CEO 지시 2026-11-14)
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 실측 — 신규 상품 분석이 **약 96초** 걸리는데(03:48:29 → 03:50:05) 그동안 셀러는
 *    「한국 시장 가격을 조회하고 있습니다…」 **한 줄** 만 봤다.
 *
 * 🔴🔴 **원인은 「진행 표시가 없다」가 아니라 «그 자리에 없다» 였다** — 단계 목록
 *    (`workflow.current.subSteps`)은 **① 상품 수집(`CollectionStage`)에서만** 그려졌고
 *    ② 시장 판단에는 아예 없었다.
 *
 * 🟢 그래서 **새로 만들지 않는다**(CPO 「불필요한 재설계 금지」) — ① 이 쓰는 **같은
 *    배열 · 같은 아이콘 · 같은 상태 어휘** 를 여기서도 그린다.
 * 🔴 **가짜 진행률 0 · 임의 타이머 0 · 자동 증가 퍼센트 0** — 상태는 전부 실제 신호
 *    (`priceProbeDone` · `domesticProbeDone` · `domesticDataFound` …)에서 온다.
 * 🔴 **모르는 단계를 「진행 중」으로 꾸미지 않는다** — `keepSingleRunning` 이 RUNNING 을
 *    하나로 유지하고, 조회는 끝났는데 결과가 없으면 `DONE_NO_DATA`(「없다」는 사실)다.
 * 🟢 완료되면 같은 목록이 그대로 **최종 상태** 가 된다(별도 완료 화면을 만들지 않는다).
 */
function MarketStage({ workflow }: { workflow: Workflow }) {
  return (
    <StagePanel
      index={2}
      title="시장 판단"
      headline="결론은 화면 맨 위 「📊 시장 판매 판단」 하나입니다"
      badge="결론"
    >
      {/** 🟢 ① 과 **같은 모양** 이다 — 사본이 아니라 같은 데이터·같은 렌더 규칙. */}
      <ol data-testid="market-stage-steps" className="space-y-1">
        {workflow.current.subSteps.map((sub) => (
          <li
            key={sub.key}
            data-testid="market-stage-step"
            data-status={sub.status}
            className="flex items-start gap-1.5 text-xs"
          >
            <span className={`w-3 shrink-0 ${SUB_ICON_CLASS[sub.status]}`} aria-hidden>
              {SUB_STEP_ICON[sub.status]}
            </span>
            <span
              className={
                sub.status === "RUNNING" ? "font-medium text-text-primary" : "text-text-secondary"
              }
            >
              {sub.label}
              {sub.message && <span className="ml-1 text-text-tertiary">{sub.message}</span>}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-2 rounded-md border border-dashed border-border bg-background/40 p-2">
        <p className="text-[11px] text-text-tertiary">
          동일상품 여부는 시스템이 판단합니다 — 셀러가 확인할 것은 위 영역의 판매상태와 가격 근거입니다
        </p>
      </div>
    </StagePanel>
  );
}

/* ───────────────────────────── ③ 등록 준비 ────────────────────────────── */

function PrepareStage({
  subSteps,
  headline,
  activeKey,
  onPick,
  surfaces,
  channels,
  onGoToChannel,
  commerceSelector,
  onApplyPrice,
}: {
  subSteps: SubStep[];
  headline: string;
  /** 지금 펼쳐 둔 항목. 상태는 StageBody가 갖는다(아래 접힘 목록과 같은 값을 봐야 한다). */
  activeKey: string | null;
  onPick: (key: string) => void;
  surfaces: StageSurfaces;
  channels: RegistrationChannel[];
  onGoToChannel: (id: CommerceId) => void;
  /** N-05 QA FIX(CPO 확정, 2026-09-23) — 「등록할 커머스」. 없으면 그리지 않는다. */
  commerceSelector?: React.ReactNode;
  onApplyPrice?: (amountKrw: number) => void;
}) {
  const doneCount = subSteps.filter((s) => s.status === "DONE" || s.status === "DONE_NO_DATA").length;

  return (
    <StagePanel
      index={3}
      title="등록 준비"
      headline={headline}
      badge={`${doneCount}/${subSteps.length} 확인 완료`}
    >
      {/* 🔴 준비 항목보다 «먼저» 묻는다. 어디에 팔지 정해야 무엇을 채워야 하는지가
          정해진다 — 준비를 다 끝낸 ④ 에서 처음 고르는 것은 순서가 뒤집힌 것이다
          (CPO 확정, 2026-09-23). */}
      {commerceSelector && <div className="mb-3">{commerceSelector}</div>}
      <ul className="space-y-1.5">
        {subSteps.map((sub) => {
          const active = sub.key === activeKey;
          return (
            <li key={sub.key}>
              <button
                type="button"
                onClick={() => onPick(sub.key)}
                className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                  active ? "border border-primary bg-primary-soft" : "border border-transparent hover:bg-background"
                }`}
              >
                <span className={`w-3 shrink-0 ${SUB_ICON_CLASS[sub.status]}`} aria-hidden>
                  {SUB_STEP_ICON[sub.status]}
                </span>
                <span className={active ? "font-semibold text-text-primary" : "text-text-secondary"}>
                  {sub.label}
                  {sub.message && (
                    <span className={`ml-1 font-normal ${sub.status === "ATTENTION" ? "text-warning" : "text-text-tertiary"}`}>
                      {sub.message}
                    </span>
                  )}
                </span>
              </button>
              {sub.quickAction && onApplyPrice && (
                <div className="ml-5 mt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid={`prepare-quick-action-${sub.key}`}
                    onClick={() => onApplyPrice(sub.quickAction!.amountKrw)}
                    className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-white hover:bg-primary-hover"
                  >
                    {sub.quickAction.label}
                  </button>
                  <span className="text-[10px] text-text-tertiary">수수료가 다른 커머스는 각 커머스 화면에서 가격을 고칠 수 있습니다</span>
                </div>
              )}
              {/* 고른 항목의 **실제 작업 UI**가 바로 여기서 열린다. 다른 화면으로
                  보내지 않는다 — "어디서 고치지?"가 이 단계의 전부였다. */}
              {active && (
                <div className="mt-2 rounded-md border border-border bg-background p-3">
                  <PrepareWorkSurface
                    subStepKey={sub.key}
                    surfaces={surfaces}
                    channels={channels}
                    onGoToChannel={onGoToChannel}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </StagePanel>
  );
}

function PrepareWorkSurface({
  subStepKey,
  surfaces,
  channels,
  onGoToChannel,
}: {
  subStepKey: string;
  surfaces: StageSurfaces;
  channels: RegistrationChannel[];
  onGoToChannel: (id: CommerceId) => void;
}) {
  const surface = prepareSurfaceOf(subStepKey);
  if (surface === "IMAGES") return <>{surfaces.images}</>;
  // UX 2.5 — 가격은 여기서 "채널로 가세요" 안내를 하지 않는다. 카테고리와 달리
  // 채널이 고를 것이 없기 때문이다(값이 하나뿐이다) — 계산기를 그대로 연다.
  if (surface === "PRICE") return <>{surfaces.price}</>;
  if (surface === "REQUIRED") {
    return (
      <div className="space-y-3">
        {surfaces.required}
        <ChannelJumpList
          channels={channels}
          note="채널마다 요구하는 필수 항목이 달라서, 남은 항목은 해당 채널 화면에서 확인합니다."
          onGoToChannel={onGoToChannel}
        />
      </div>
    );
  }
  // 3층 구조 재정렬(CEO 확정, 2026-09-14) — "카테고리" 작업면이 여기서 사라졌다.
  // ③ 체크리스트에 카테고리 항목 자체가 없어졌기 때문이다(workflow.ts 참고):
  // 상품 수준은 커머스 카테고리 확정 여부를 묻지 않는다. 카테고리를 고르는 곳은
  // 지금도 예전과 같이 각 채널 탭 하나씩이고, 그 게이트도 그대로 남아 있다.
  return <>{surfaces.source}</>;
}

/* ──────────────────────────── ④ 커머스 등록 ───────────────────────────── */

function RegisterStage({
  workflow,
  channels,
  onGoToChannel,
  commerceRunner,
}: {
  workflow: Workflow;
  channels: RegistrationChannel[];
  onGoToChannel: (id: CommerceId) => void;
  commerceRunner?: React.ReactNode;
}) {
  const byId = new Map(channels.map((c) => [String(c.id), c]));
  return (
    <StagePanel index={4} title="커머스 등록" headline={workflow.current.headline}>
      {/* 고른 곳에 «실제로 등록하는» 줄. 무엇을 고를지는 ③ 에서 이미 정했다. */}
      {commerceRunner && <div className="mb-2">{commerceRunner}</div>}
      <div className="space-y-2">
        {workflow.current.subSteps.map((sub) => {
          const channel = byId.get(sub.key);
          const level: ReadinessLevel | null = channel?.state ? readinessStateToLevel(channel.state) : null;
          const comingSoon = channel?.availability === "COMING_SOON";
          return (
            <div
              key={sub.key}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5 ${
                sub.status === "RUNNING" ? "border-primary bg-primary-soft" : "border-border bg-background"
              }`}
            >
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                  {level && <span className={`h-2 w-2 rounded-full ${LEVEL_DOT_CLASS[level]}`} aria-label={level} />}
                  {sub.label}
                </p>
                <p className="text-[11px] text-text-tertiary">
                  {sub.message ?? "등록할 수 있습니다"}
                  {channel && channel.blockingCount > 0 && (
                    <span className="ml-1 text-warning">
                      · 확인 {channel.blockingCount}건{channel.provisional ? " (사전 점검)" : ""}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={comingSoon || sub.target == null}
                onClick={() => sub.target && onGoToChannel(sub.target as CommerceId)}
                title={comingSoon ? "다음 스프린트에 제공될 예정입니다" : undefined}
                className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  comingSoon || sub.target == null
                    ? "cursor-not-allowed border border-border text-text-tertiary"
                    : sub.status === "RUNNING"
                      ? "bg-primary text-white hover:bg-primary-hover"
                      : "border border-primary text-primary hover:bg-primary-soft"
                }`}
              >
                {comingSoon ? "준비중" : `${sub.label} 화면 열기 →`}
              </button>
            </div>
          );
        })}
      </div>
      {/* 버튼이 바로 등록하지 않는다는 사실을 숨기지 않는다(Action Center와 같은 문구). */}
      <p className="mt-2 text-[10px] text-text-tertiary">채널 화면에서 최종 확인 후 등록됩니다.</p>
    </StagePanel>
  );
}

/* ──────────────────────────────── 공통 조각 ─────────────────────────────── */

/** 단계 본문의 껍데기. 어느 단계를 보고 있는지를 본문 자체가 다시 말한다 —
 * 상단 Flow까지 눈을 올리지 않아도 "지금 ③을 하고 있다"가 읽혀야 한다. */
function StagePanel({
  index,
  title,
  headline,
  badge,
  children,
}: {
  index: number;
  title: string;
  headline: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-primary/30 bg-surface p-4 shadow-subtle">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
            지금 단계 · {index}. {title}
          </p>
          <p className="text-sm font-medium text-text-primary">{headline}</p>
        </div>
        {badge && (
          <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[11px] text-text-secondary">
            {badge}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

/** 채널로 건너가는 작은 목록. 등록 버튼이 아니라 "그 화면을 연다"는 이동이다. */
function ChannelJumpList({
  channels,
  note,
  onGoToChannel,
}: {
  channels: RegistrationChannel[];
  note?: string;
  onGoToChannel: (id: CommerceId) => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {channels.map((channel) => {
          const soon = channel.availability === "COMING_SOON";
          return (
            <button
              key={channel.id}
              type="button"
              disabled={soon}
              onClick={() => onGoToChannel(channel.id)}
              title={soon ? "다음 스프린트에 제공될 예정입니다" : undefined}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                soon
                  ? "cursor-not-allowed border border-border text-text-tertiary"
                  : "border border-primary text-primary hover:bg-primary-soft"
              }`}
            >
              {channel.label} 화면 열기 →
            </button>
          );
        })}
      </div>
      {note && <p className="mt-1.5 text-[10px] text-text-tertiary">{note}</p>}
    </div>
  );
}

const SUB_ICON_CLASS: Record<SubStepStatus, string> = {
  DONE: "text-success",
  DONE_NO_DATA: "text-text-tertiary",
  RUNNING: "animate-pulse text-primary",
  UPCOMING: "text-text-tertiary",
  ATTENTION: "text-warning",
};

const LEVEL_DOT_CLASS: Record<ReadinessLevel, string> = {
  GREEN: "bg-success",
  YELLOW: "bg-warning",
  RED: "bg-error",
};
