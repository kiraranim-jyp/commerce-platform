"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { backfillCanonicalProduct, type CanonicalProduct, type PlatformId } from "@commerce/shared";
/* 🔴 P5.6 FINAL — 상세설명·태그를 채우는 공용 함수(셀러 수정값은 덮지 않는다). */
import { seedSeoContent } from "@commerce/content";
import type { ProductDetailOverride } from "@commerce/listing";
import type { CategoryProfileId, CategorySelection } from "@commerce/category";
import type { MarketCategoryOption } from "@/app/api/market-categories/route";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import type { ProductSnapshot } from "@/app/api/snapshots/_lib/types";
import type { PipelineFailure } from "@/app/api/pipeline/response.types";
import { CommerceWorkspace } from "./CommerceWorkspace";
import { ImageCard } from "./ImageCard";
import { ImageUsageTable } from "./ImageUsageTable";
import { PreviewModal } from "./PreviewModal";
import { ProcessingReportView } from "./ProcessingReport";
import { ProgressPanel } from "./ProgressPanel";
import { readPipelineSSEStream } from "./sse";
import { WorkflowPanel } from "./commerce/WorkflowPanel";
import { MARKET_SIGNAL_NOT_STARTED, resolveWorkflow } from "./commerce/workflow";
import { isStaleSnapshotResponse, resolveSnapshotSaveAction } from "./snapshot-save-guard";
import {
  SAVE_CONFLICT_BACKUP_KEY,
  isUnchangedSincePersisted,
  revisionFromWorkspace,
  snapshotPayloadSignature,
  type SaveConflictState,
} from "./stale-save-lock";
/** 🔴 CORE-2C — 북마크 1클릭 핸드오프. 규칙 owner 는 그 파일 하나다(사본 금지). */
import { parseSuppliedUrlsParam, SUPPLIED_URL_PARAM } from "./supplied-url-handoff";
/** 🔴 CORE-2D — 그 북마크릿을 셀러에게 전달하는 최소 UI(검색 UI 0 · 후보 목록 0). */
/** 🔵 UX-CONSOLIDATION ① — 셀러 화면에서 «숨김». 되살리려면 이 import 와 아래 한 줄을 복구한다. */
// import { SmartSearchBookmarklet } from "./SmartSearchBookmarklet";
import type { PipelineProgressEvent, PipelineResponse, TabKey, WorkspaceItem } from "./types";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { downloadWorkspaceZip, resizeToSquare } from "./zip";
import { isReadonlyVerifySearch, withReadonlyVerify } from "@/lib/readonly-verify";

export default function PipelinePage() {
  const [url, setUrl] = useState("");
  /**
   * MARKET-CATEGORY-1(CEO 확정, 2026-09-15) — "상품 검색 시작 시 대상 카테고리를
   * 셀러가 직접 선택한다." 설정 화면이 아니라 **검색을 시작하는 이 자리**에서
   * 묻는다. 필수값이라 고르기 전에는 검색이 시작되지 않는다.
   *
   * 이 값은 화면에 남는 장식이 아니다 — saveSnapshotToServer()가 스냅샷
   * workspace에 실어 보내고, /api/snapshots가 분석 직후 국내 조사
   * (runDomesticPriceCheckForNewSnapshot)에 그대로 넘겨서 sourceFitsScopes가
   * 뒤질 판매처를 좁히는 데 쓴다. "지금 확인"(/api/price-history/check)도 저장된
   * 같은 값을 읽으므로 첫 조사와 재확인이 같은 곳을 뒤진다.
   */
  const [marketCategoryId, setMarketCategoryId] = useState<CategoryProfileId | "">("");
  /** 목록은 카탈로그 실측이다(GET /api/market-categories). 이름 상수를 화면에
   * 복사해 두지 않는다 — 소스가 0개인 카테고리는 서버가 available=false로
   * 내려주고, 사이트가 카탈로그에 들어오면 코드 변경 없이 선택 가능해진다. */
  const [marketCategories, setMarketCategories] = useState<MarketCategoryOption[]>([]);
  /** 고른 카테고리가 실제로 조사 가능한가. 목록을 아직 못 받았거나(빈 배열)
   * 준비중 카테고리가 들어와 있으면 false — 검색을 시작하지 않는 근거다. */
  const isSelectedCategoryReady = marketCategories.some(
    (category) => category.id === marketCategoryId && category.available,
  );
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/market-categories");
        const data = (await res.json()) as { ok?: boolean; categories?: MarketCategoryOption[] };
        if (data?.ok && Array.isArray(data.categories)) setMarketCategories(data.categories);
      } catch {
        // 목록을 못 받으면 선택지가 비어 있고, 필수값이라 검색이 시작되지 않는다.
        // 고를 수 없는 카테고리를 임의로 지어내 보여주지 않는다 — 그러면 셀러가
        // 고른 값이 조사 대상과 무관해진다.
      }
    })();
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* MARKET-RESEARCH-ERROR-UX-01 — 서버가 «분류한» 실패. 있으면 raw 대신 이것을
     보여준다(해결 방법 + 재시도 가능 여부까지). 없으면 예전 동작 그대로다. */
  const [failure, setFailure] = useState<PipelineFailure | null>(null);
  const [result, setResult] = useState<PipelineResponse | null>(null);
  // product는 CommerceWorkspace가 아니라 여기서 소유한다(controlled) — 이미지 카드의
  // 원본/누끼 후보 전환(swapVariant)이 등록 화면에도 그대로 반영되려면 두 UI가 같은
  // state를 공유해야 한다. CommerceWorkspace는 이 값을 그대로 받아 렌더링만 한다.
  const [product, setProduct] = useState<CanonicalProduct | null>(null);
  // P-13C-2 NEXT Sprint 8(CPO 지시, 2026-09-01) — 백그라운드 캐시 확보 fetch의
  // .then()/.finally()는 클로저라서 그 시점의 최신 product를 모른다(리액트
  // state는 비동기 콜백 안에서 항상 "그 렌더 시점" 값으로 고정돼 있다).
  // ref는 항상 최신값을 동기적으로 담고 있어서, "응답이 왔을 때 사용자가 이미
  // 다른 상품으로 넘어갔는지"를 정확히 판단할 수 있다.
  const productRef = useRef<CanonicalProduct | null>(null);
  useEffect(() => {
    productRef.current = product;
  }, [product]);
  // P-13C-2 NEXT Sprint 2(CPO 지시, 2026-09-01) — 백그라운드 categoryRecommendationCache
  // 확보 요청이 아직 응답을 못 받은 동안 true. CommerceWorkspace의 쿠팡 탭
  // 자동 하이드레이트 effect가 이 값을 보고, 캐시가 아직 도착 전인데 "캐시
  // 없음"으로 오판해 실 API를 부르는 레이스를 막는다.
  const [categoryCachePriming, setCategoryCachePriming] = useState(false);
  // P-18(CPO 지시, 2026-09-01) — 최초 스냅샷 생성 직후 자동으로 쏘는
  // POST /api/price-history/check가 아직 응답 전인 동안 true. 위
  // categoryCachePriming과 완전히 같은 목적/생명주기(같은 isFirstInsert
  // 블록에서 true로 켜고, 같은 stale-guard로 false로 끈다) — 새 패턴을
  // 만들지 않고 그대로 옆에 나란히 둔다. DomesticPriceIntelligencePanel이
  // 이 값을 받아 "확인 중" 로딩 상태를 보여주고, false로 전환되면 자기
  // 데이터를 다시 읽는다.
  const [priceCheckPriming, setPriceCheckPriming] = useState(false);
  /**
   * 🔴🔴 WU-082 — **자동 1회차 응답을 버리지 않는다.**
   *
   * 원인(실측): 아래 POST /api/price-history/check 는 `.catch`/`.finally` 만 달려
   * 있고 **body 를 읽지 않았다**. 그래서 그 응답의 국내/해외 참고 축(transient)이
   * **통째로 버려졌고**, 패널은 GET 경로만 그리는데 GET 은 transient 를 넘기지
   * 않는다(WU-049/056 주석). ⟹ 셀러가 「🔄 다시 분석」을 **누르기 전까지**
   * 국내 가격비교가 화면에 **존재하지 않았다**.
   *
   * 🟢 **새 호출 0 · 새 API 0** — 이미 보내던 요청의 응답을 한 번 읽을 뿐이다.
   * 🔴 판정/가격/집계를 만들지 않는다. 서버가 낸 값을 그대로 패널로 내린다.
   */
  const [autoCheckResult, setAutoCheckResult] = useState<unknown>(null);
  const [items, setItems] = useState<WorkspaceItem[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<TabKey>("original");
  const [representativeId, setRepresentativeId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set());
  const [retryCounts, setRetryCounts] = useState<Record<string, number>>({});
  const [currentProgress, setCurrentProgress] = useState<PipelineProgressEvent | null>(null);
  const [progressLog, setProgressLog] = useState<PipelineProgressEvent[]>([]);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  // P0-UI Sprint — 기본은 판매자용 단순 화면. 켜면 JSON/ZIP/원본 URL/Payload/개발
  // 로그 등 전에는 항상 보이던 것들이 다시 보인다(기능을 지운 게 아니라 기본 노출만
  // 바꿨다). CartPilot UI 2.0부터 토글은 설정 페이지 맨 아래로 옮겼고, 여기서는
  // localStorage에 저장된 값을 마운트 시 읽기만 한다(브라우저/세션 넘어서도 유지).
  const [developerMode, setDeveloperMode] = useState(false);
  useEffect(() => {
    try {
      setDeveloperMode(window.localStorage.getItem("cartpilot:developerMode") === "true");
    } catch {
      // localStorage 접근 불가(프라이빗 브라우징 등) — 기본값 false 유지.
    }
  }, []);
  // Sprint A-6(작업4 — 등록 소요시간 측정) — CPO 요구사항: "URL 입력 → 등록
  // 완료" 총 시간. URL 제출(runPipeline 시작) 시점을 여기서 잡아 CommerceWorkspace로
  // 내려보낸다 — 등록 자체는 CommerceWorkspace가 처리하므로 종료 시점은 그쪽에서 잰다.
  const [analysisStartedAt, setAnalysisStartedAt] = useState<number | null>(null);
  // Sprint A-9(작업6 — CEO 실측: "쿠팡 탭에서 배송 수정하다가 뒤로가기하면
  // 랜딩으로 돌아간다") — 분석 결과(product/items 등)는 전부 이 컴포넌트의
  // useState에만 있고 어디에도 저장되지 않았다. 이 페이지를 벗어났다 브라우저
  // 뒤로가기로 돌아오면(다른 관리자 화면을 잠깐 봤다거나) 컴포넌트가 처음부터
  // 다시 마운트돼서 크롤링/이미지 처리를 처음부터 다시 해야 했다. sessionStorage에
  // 스냅샷을 저장해뒀다가 마운트 시 있으면 그걸로 복원한다 — 탭을 닫으면 사라지고
  // (영구 저장이 아니다), 새 URL을 분석하거나 "새 상품 분석"을 누르면 지워진다.
  const WORKSPACE_STORAGE_KEY = "cartpilot-pipeline-workspace-v1";
  const [hydrated, setHydrated] = useState(false);
  // "최근 작업"(product_snapshots) — sessionStorage(이 브라우저 탭 한정)와 별개로
  // DB에도 저장해서 다른 탭/기기에서도 "최근 작업" 목록에서 이어할 수 있게 한다.
  // id가 없으면(첫 저장 전) POST가 insert, 있으면 update로 동작한다(upsert 패턴 —
  // api/snapshots/_lib/snapshot.ts 참고).
  const [snapshotId, setSnapshotId] = useState<string | null>(null);
  /**
   * 상품 정체성(`products.id`). 🔴 WU-058 — 원래 ③ 소싱 선택이 부른
   * `/api/products/[productId]/…` 의 키다(03-C-PRE 가 DTO 에 노출했다).
   *
   * 🔴 `null` 은 「후보가 없다」가 아니라 «정체성이 아직 없다» 는 뜻이다. 그
   * 상태의 문구는 `computeMasterReady()` 가 이미 갖고 있다 — 지어내지 않는다.
   */
  const [productId, setProductId] = useState<string | null>(null);
  // P-13C-2 NEXT P0 재조사(2026-09-01, 코드 추적으로 확인 — 실 API 호출 없이 발견) —
  // saveSnapshotToServer()는 "최초 insert vs 이후 update"를 snapshotId state의
  // 클로저 값으로 판단한다. 디바운스 effect가 2번째로 트리거되는 게(예: 배경
  // category-recommendation fetch의 setProduct 호출) 첫 POST 응답이 snapshotId를
  // 갱신하기 전이면, 두 번째 호출도 snapshotId를 여전히 null로 보고 또 insert를
  // 시도한다 — 스냅샷 2개 생성 + 배경 category-recommendation도 2번 실행(실 API
  // 중복 호출)로 이어진다. ref는 응답 받는 즉시 동기적으로 갱신해서 이 클로저
  // 지연을 없앤다.
  const snapshotIdRef = useRef<string | null>(null);
  useEffect(() => {
    snapshotIdRef.current = snapshotId;
  }, [snapshotId]);
  // 위 ref만으로는 "두 호출이 동시에 아직 null을 보고 있는" 진짜 동시성 레이스는
  // 못 막는다(둘 다 응답 전이므로 ref도 아직 null) — 그래서 insert 진행 중에는
  // 새 시도를 큐에 넣고, 끝난 뒤 한 번만 재실행한다(누락 방지, 중복 insert 방지).
  const creatingSnapshotRef = useRef(false);
  const pendingSaveRetryRef = useRef(false);
  /**
   * 🔴🔴 STALE-SAVE-LOCK(CPO 승인 2026-12-20) — 저장 안전장치 다섯.
   *   revision        이 화면이 «보고 고친» 내용 버전. 저장마다 `baseRevision` 으로 보낸다.
   *                   🔴 state 로도 둔다 — 세션 복원 캐시에 같이 남아야 새로고침 뒤에도 맞다.
   *   updateInFlight  update 는 한 번에 하나 — 겹치면 두 번째가 «자기 저장» 과 충돌한다.
   *   persistedSig    마지막으로 저장(또는 불러온) 내용의 서명 — 같으면 저장하지 않는다.
   *   captureBaseline 복원 직후 화면 내용을 «저장된 것» 으로 기록하라는 표시.
   *   saveConflict    충돌 — 자동 저장을 멈추고 셀러에게 고르게 한다.
   */
  const revisionRef = useRef<number | null>(null);
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const setRevision = (next: number | null) => {
    revisionRef.current = next;
    setSavedRevision(next);
  };
  const updateInFlightRef = useRef(false);
  const persistedSigRef = useRef<string | null>(null);
  const captureBaselineRef = useRef(false);
  const [saveConflict, setSaveConflict] = useState<SaveConflictState | null>(null);
  const saveConflictRef = useRef<SaveConflictState | null>(null);
  // P-13C-2 NEXT Sprint 5-A(CPO 지시, 2026-09-01) — 위 세 방어장치는 "같은 상품
  // 세션 안에서" 두 번째 insert가 겹치는 것만 막는다. "새 상품 분석"(resetWorkspace)
  // 으로 상품 A에서 상품 B로 넘어가면 얘기가 다르다: A의 POST는 이미 네트워크에
  // 나가 있어서 취소할 수 없다 — ref를 단순히 false/null로 되돌리는 것만으로는
  // A의 응답이 "늦게" 도착했을 때 B의 snapshotId/categoryCachePriming을 덮어쓰거나,
  // A의 finally가 stale closure로 (B가 아니라) A의 예전 product/items를 다시
  // 저장하는 걸 막지 못한다. 세대 토큰으로 "이 요청이 시작될 때의 세션"과
  // "지금 세션"이 같은지 확인해서, 다르면 응답 처리 전체(성공 반영 + finally
  // 정리)를 완전히 건너뛴다 — A의 뒤늦은 완료는 B에 대해 아무 일도 하지 않는다.
  const sessionGenerationRef = useRef(0);
  // Sprint B-1(CPO 지시) — 스냅샷과 1:1로 생기는 사람이 읽을 수 있는 작업번호
  // ("JOB-260819-001"). 스냅샷 최초 저장(insert) 응답에서만 받고, 이후
  // 업데이트에서는 서버가 그대로 유지한다(재발급 없음).
  const [jobKey, setJobKey] = useState<string | null>(null);
  /** B-3(CPO 지시: "이미 등록된 상품을 다시 보기 → 현재 설정과 실제 등록
   * 이력을 구분해서 표시") — REGISTERED 상태면 아래 미리보기가 "현재 설정"
   * 기준 재계산이라는 걸 알리고, 실제 등록 시 제출된 값(registration_attempts)
   * 을 보러 갈 수 있는 링크를 보여준다. */
  const [snapshotStatus, setSnapshotStatus] = useState<"IN_PROGRESS" | "REGISTERED" | null>(null);
  // N-3.12 Phase 2 P0① — CommerceWorkspace가 mirror-up(onCategoryMappingsChange)으로
  // 알려주는 카테고리 선택 상태. null이면 "아직 CommerceWorkspace가 마운트 전"이거나
  // "복원할 저장값이 없음" — 이 경우 CommerceWorkspace가 자체 기본값을 쓴다.
  const [categoryMappings, setCategoryMappings] = useState<Record<PlatformId, CategorySelection> | null>(null);
  /* PRODUCT-INFO-UX-06 — 상품별 상세페이지 override. categoryMappings 와 «같은»
     방식으로 다룬다: CommerceWorkspace 가 주인이고 여기로 미러링해서 스냅샷
     workspace(jsonb)에 저장한다. 🔴 새 컬럼을 만들지 않았다. */
  const [detailOverride, setDetailOverride] = useState<ProductDetailOverride | undefined>(undefined);

  /** items에는 상세/원본/누끼후보 3장 분량의 base64 data URI가 다 들어있어서
   * (1500x2000 JPG 기준 장당 수백 KB~1MB대) 5장만 있어도 sessionStorage
   * 용량(보통 5~10MB)을 쉽게 넘긴다 — 그러면 setItem이 조용히
   * QuotaExceededError를 던지고 catch에서 삼켜져서 아예 저장이 안 됐다(실측
   * 확인). 무거운 data URI(originalDataUrl/detailDataUrl/alternateDataUrl)는
   * 빼고 공개 URL(Supabase Storage에 업로드된 detailPublicUrl/
   * alternatePublicUrl — 마켓플레이스 등록에도 어차피 이 값을 쓴다)과
   * 메타데이터만 남긴다. */
  function stripHeavyDataUrls(source: WorkspaceItem[]): WorkspaceItem[] {
    return source.map((item) => ({
      ...item,
      originalDataUrl: null,
      detailDataUrl: item.detailPublicUrl ?? item.detailDataUrl,
      alternateDataUrl: item.alternatePublicUrl ?? null,
    }));
  }

  useEffect(() => {
    void (async () => {
      // "최근 작업" 목록에서 "이어서 작업"을 누르면 ?resume={id}로 진입한다 —
      // sessionStorage 복원보다 우선한다(DB가 항상 최신 저장 상태를 갖고 있고,
      // 다른 탭/기기에서 이어할 수도 있어야 하므로).
      try {
        const resumeId = new URLSearchParams(window.location.search).get("resume");
        if (resumeId) {
          const res = await fetch(withReadonlyVerify(`/api/snapshots/${resumeId}`, window.location.search));
          const data = (await res.json()) as { ok: boolean; snapshot?: ProductSnapshot };
          if (data.ok && data.snapshot) {
            const ws = data.snapshot.workspace;
            setSnapshotId(data.snapshot.id);
            setProductId(data.snapshot.productId ?? null);
            setJobKey(data.snapshot.jobKey ?? null);
            setSnapshotStatus(data.snapshot.status);
            setUrl(ws.url);
            setResult({
              metadata: ws.pipelineResponse.metadata,
              items: ws.items,
              report: ws.pipelineResponse.report,
              storageNote: ws.pipelineResponse.storageNote,
              canonicalProduct: ws.canonicalProduct,
            });
            /* ══ 🔴 P5.6 FINAL(CPO FAIL ③, 2026-10-09) — **저장된 상품도 채운다.** ══

               CPO: 「상품정보에서 태그 원본을 못 가져옴」. 생성 지점에는 이미
               `seedSeoContent` 가 꽂혀 있었는데(canonical-product.ts), 그것은
               «새로 만드는» 상품만 지난다. **이미 저장된 스냅샷** 은 `keywords: []`
               그대로이고 source 가 ORIGINAL 이라, 열어도 비어 있었다 —
               CEO 가 본 상품이 그것이다.

               🔴 복원 지점이 제자리다. `backfillCanonicalProduct` 가 「옛 스냅샷에
                  없던 칸을 메우는」 바로 그 함수이고, 그 바로 뒤에 한 겹 통과시킨다.
               🔴 shared 에 넣지 않았다 — `backfillCanonicalProduct` 는
                  `@commerce/shared` 이고 생성기는 `@commerce/content` 다.
                  shared → content 의존을 만들면 그 방향이 거꾸로다.
               🔴 셀러 수정값(USER_EDITED)은 덮지 않고 멱등이다 — 같은 스냅샷을
                  여러 번 열어도 태그가 늘지 않는다(가드가 센다). */
            setProduct(seedSeoContent(backfillCanonicalProduct(ws.canonicalProduct)).product);
            setItems(ws.items);
            setThumbnails(ws.thumbnails ?? {});
            setRepresentativeId(ws.representativeId);
            setCategoryMappings(ws.categoryMappings ?? null);
            setDetailOverride(ws.detailOverride ?? undefined);
            // MARKET-CATEGORY-1 — 이어서 작업/재오픈 때도 이 상품을 어느
            // 카테고리로 조사했는지 그대로 복원한다(없으면 이 기능 이전 스냅샷).
            setMarketCategoryId(ws.marketCategoryProfileId ?? "");
            /** 🔴 STALE-SAVE-LOCK — DB 에서 읽은 버전이 이 화면의 기준이다. 불러온 내용은 저장하지 않는다. */
            setRevision(revisionFromWorkspace(ws));
            captureBaselineRef.current = true;
            setHydrated(true);
            /**
             * ════════════════════════════════════════════════════════════════
             * 🔴🔴 CORE-2C — **북마크 1클릭으로 넘어온 후보 URL 을 여기서 받는다**
             * ════════════════════════════════════════════════════════════════
             *
             * CPO 채택(2026-10-23). CORE-2B 가 상품 3개에서
             * 「사용자 브라우저 검색 → `candidateUrls[]` → 서버 수신」을 증명했고,
             * 빠진 것이 **이 한 곳** 이었다.
             *
             * 🔴 **자리가 여기인 이유** — 북마크릿은 **새 탭** 에 착지하고 그 탭의
             *    `sessionStorage` 는 비어 있다. 그래서 `?resume={id}` 로 스냅샷이
             *    복원된 **직후** 여야 `snapshotId` 를 안다.
             * 🔴 **`resume` 없이 `candidateUrls` 만 오면 아무것도 하지 않는다** —
             *    「최근 상품」으로 넘겨짚으면 엉뚱한 상품에 가격 후보가 붙는다.
             * 🟢 호출 모양은 **기존 자동 1회차와 같다**(:478) — 새 API·새 state 0.
             *    응답도 같은 `setAutoCheckResult` 로 흘려보낸다(WU-082 가 깐 길).
             * 🔴 **새 UI 0 · 셀러 입력칸 복구 0 · MI/가격/threshold 변경 0.**
             */
            const suppliedUrls = parseSuppliedUrlsParam(window.location.search);
            if (suppliedUrls.length > 0) {
              /** 🔴 한 번 쓰고 **URL 에서 지운다** — 새로고침 때 같은 조사를 또 돌리지 않는다.
               *  🟢 `resume` 을 지우는 기존 패턴과 같은 모양이다(resetWorkspace 참고). */
              try {
                const current = new URL(window.location.href);
                current.searchParams.delete(SUPPLIED_URL_PARAM);
                window.history.replaceState(null, "", current.toString());
              } catch {
                /* no-op — URL 정리에 실패해도 아래 조사는 그대로 진행한다. */
              }
              setPriceCheckPriming(true);
              void fetch("/api/price-history/check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ snapshotId: data.snapshot.id, candidateUrls: suppliedUrls }),
              })
                .then(async (checkRes) => {
                  if (!checkRes.ok) return;
                  const checkJson: unknown = await checkRes.json();
                  setAutoCheckResult(checkJson);
                })
                .catch(() => {
                  /* 실패해도 화면 동작에 영향 없다 — 기존 「다시 분석」으로 재시도 가능하다. */
                })
                .finally(() => {
                  setPriceCheckPriming(false);
                });
            }
            return;
          }
        }
      } catch {
        // 이어서 작업 복원 실패 — 아래 sessionStorage 복원으로 폴백한다.
      }

      try {
        const raw = sessionStorage.getItem(WORKSPACE_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as {
            url?: string;
            result?: PipelineResponse | null;
            product?: CanonicalProduct | null;
            items?: WorkspaceItem[];
            thumbnails?: Record<string, string>;
            representativeId?: string | null;
            categoryMappings?: Record<PlatformId, CategorySelection>;
            detailOverride?: ProductDetailOverride;
            marketCategoryProfileId?: CategoryProfileId;
            snapshotId?: string;
            productId?: string;
            jobKey?: string;
            /** 🔴 STALE-SAVE-LOCK — 없으면(이 기능 이전 세션) 기준 버전을 모른다 ⟹ 첫 저장은 충돌한다. */
            revision?: number;
          };
          if (saved.result && saved.product) {
            /**
             * 🔵 E-6 — 복원한 화면은 **기존 스냅샷의 화면** 이다. 이 ID 를 먼저 세워야
             *    다음 저장이 update 로 간다(없으면 insert = 빈 중복 스냅샷).
             */
            if (typeof saved.snapshotId === "string" && saved.snapshotId) {
              snapshotIdRef.current = saved.snapshotId;
              setSnapshotId(saved.snapshotId);
              setProductId(saved.productId ?? null);
              setJobKey(saved.jobKey ?? null);
              setRevision(typeof saved.revision === "number" ? saved.revision : null);
            }
            /** 🔴 STALE-SAVE-LOCK — 복원한 화면은 «새 편집이 아니다». 바뀌기 전에는 저장하지 않는다. */
            captureBaselineRef.current = true;
            setUrl(saved.url ?? "");
            setMarketCategoryId(saved.marketCategoryProfileId ?? "");
            setResult(saved.result);
            setProduct(backfillCanonicalProduct(saved.product));
            setItems(saved.items ?? []);
            setThumbnails(saved.thumbnails ?? {});
            setRepresentativeId(saved.representativeId ?? null);
            setCategoryMappings(saved.categoryMappings ?? null);
            setDetailOverride(saved.detailOverride ?? undefined);
          }
        }
      } catch {
        // sessionStorage가 막혀있거나(프라이빗 브라우징 등) 저장된 값이 깨져있으면
        // 그냥 랜딩부터 시작한다 — 복원은 "되면 좋은" 편의 기능이지 필수 경로가 아니다.
      }
      setHydrated(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 분석이 끝난 뒤(product/items가 채워진 뒤)에만, 값이 바뀔 때마다 스냅샷을
  // 갱신한다. hydrated 이전에는 저장하지 않는다 — 복원 직후 빈 초기값으로
  // 방금 불러온 세션을 덮어쓰는 사고를 막기 위해서다.
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (result && product) {
        sessionStorage.setItem(
          WORKSPACE_STORAGE_KEY,
          JSON.stringify({
            url,
            result,
            product,
            items: stripHeavyDataUrls(items),
            thumbnails,
            representativeId,
            categoryMappings,
            marketCategoryProfileId: marketCategoryId || undefined,
            /**
             * 🔵 E-6(2026-12-20) — **어느 스냅샷의 화면인지** 같이 남긴다.
             * 🔴 빠져 있어서 새로고침·재진입 복원 뒤 2초 저장이 「최초 저장」(insert)으로 돌아
             *    직전 상품의 빈 스냅샷이 하나 더 생겼다(운영 실측 4건 · 검색 기록 없음 · JOB 번호 새로 발급).
             */
            snapshotId: snapshotIdRef.current ?? snapshotId ?? undefined,
            productId: productId ?? undefined,
            jobKey: jobKey ?? undefined,
            revision: savedRevision ?? undefined,
          }),
        );
      } else {
        sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
      }
    } catch {
      // 용량 초과(QuotaExceededError) 등 — 복원 기능만 못 쓸 뿐 화면 동작에는
      // 영향 없게 조용히 무시한다.
    }
    /* 🔴 exhaustive-deps disable 을 «지웠다». PRODUCT-INFO-UX-06 에서
       detailOverride 를 deps 에 넣으면서 목록이 완전해졌고, 그때부터 이 주석이
       「불필요한 disable」 경고를 냈다(lint 57W). 억제가 필요 없으면 억제를
       남기지 않는다 — 남아 있으면 다음 사람이 「여기 뭔가 빠져 있다」고 읽는다. */
  }, [hydrated, url, result, product, items, thumbnails, representativeId, categoryMappings, marketCategoryId, detailOverride, snapshotId, productId, jobKey, savedRevision]);

  /**
   * 🔴 STALE-SAVE-LOCK — 저장 내용 한 벌. 저장 요청과 «무변경 판정(서명)» 이 같은 값을 본다.
   * (예전에는 fetch 본문 안에 바로 적혀 있었다 — 내용은 한 글자도 바꾸지 않았다.)
   */
  function buildSnapshotPayload() {
    if (!result || !product) return null;
    const representative = items.find((item) => item.id === representativeId);
    return {
      sourceUrl: url,
      title: product.title.value || null,
      thumbnailUrl: representative?.detailPublicUrl ?? null,
      workspace: {
        url,
        pipelineResponse: { metadata: result.metadata, report: result.report, storageNote: result.storageNote },
        canonicalProduct: product,
        items: stripHeavyDataUrls(items),
        thumbnails,
        representativeId,
        activeTab: "source",
        developerMode,
        platformSettings: {},
        categoryMappings: categoryMappings ?? undefined,
        detailOverride,
        // MARKET-CATEGORY-1 — 셀러가 고른 조사 카테고리. 이 필드가 서버에
        // 도착해야 분석 직후 국내 조사와 이후 "지금 확인"이 같은 사이트
        // 집합을 뒤진다(api/snapshots/route.ts 참고).
        marketCategoryProfileId: marketCategoryId || undefined,
      },
    };
  }

  async function saveSnapshotToServer(options?: { force?: boolean }) {
    if (!result || !product) return;
    /** 🔵 READONLY-VERIFY-02 — 검증 모드(`?verify=readonly`)는 스냅샷을 저장하지 않는다(보기 전용). */
    if (isReadonlyVerifySearch(window.location.search)) return;
    /** 🔴 STALE-SAVE-LOCK ③ — 충돌 중에는 자동 저장하지 않는다(셀러가 고른 «지금 화면으로 저장» 만 통과). */
    if (saveConflictRef.current && !options?.force) return;
    // P-13C-2 NEXT P0 재조사 — isFirstInsert는 함수 시작 시점에 ref에서 한 번만
    // 읽는다(state가 아니라 ref라서 다른 진행 중인 호출과 동기적으로 최신값을
    // 공유한다). 이 값이 이 함수 실행 내내 "이번 호출이 insert인지 update인지"의
    // 유일한 기준이다 — 아래 finally에서도 같은 값을 그대로 재사용한다.
    const isFirstInsert = snapshotIdRef.current === null;
    // P-13C-2 NEXT Sprint 5-A(CPO 지시) — 이 호출이 시작되는 시점의 "세션"을
    // 기록해둔다. 응답이 돌아왔을 때 resetWorkspace()로 세대가 바뀌어 있으면
    // (사용자가 그 사이 "새 상품 분석"을 눌렀으면) 이 응답은 이제 화면에 있는
    // 상품과 무관한 이전 상품(A)의 것이다 — 아래에서 이 값과 비교해 그런
    // 경우 응답 처리 전체를 건너뛴다.
    const startGeneration = sessionGenerationRef.current;
    /**
     * 🔴 STALE-SAVE-LOCK — update 는 한 번에 하나. 앞 저장이 떠 있는 동안 또 보내면
     *    둘 다 같은 `baseRevision` 을 들고 가서 **두 번째가 자기 저장과 충돌한다.**
     *    끝난 뒤 «최신 화면» 으로 한 번 더 저장한다(아래 finally — `saveLatestRef`).
     */
    if (!isFirstInsert && updateInFlightRef.current) {
      pendingSaveRetryRef.current = true;
      return;
    }
    const payload = buildSnapshotPayload();
    if (!payload) return;
    const signature = snapshotPayloadSignature(payload);
    /** 🔴 STALE-SAVE-LOCK ② — 마지막으로 저장(또는 불러온) 내용과 같으면 보내지 않는다. */
    if (!isFirstInsert && !options?.force && isUnchangedSincePersisted(signature, persistedSigRef.current)) return;
    const saveAction = resolveSnapshotSaveAction(isFirstInsert, creatingSnapshotRef.current);
    if (saveAction.kind === "queue-retry") {
      // 다른 insert가 이미 진행 중 — 지금 트리거된 변경사항은 버리지 않고,
      // 그 insert가 끝난 뒤 한 번 더 저장을 시도한다(아래 finally 참고).
      pendingSaveRetryRef.current = true;
      return;
    }
    if (saveAction.kind === "insert") {
      creatingSnapshotRef.current = true;
    } else {
      updateInFlightRef.current = true;
    }
    try {
      const res = await fetch("/api/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: snapshotIdRef.current ?? undefined,
          ...payload,
          /** 🔴 STALE-SAVE-LOCK — update 는 «보고 고친» 버전을 같이 보낸다(없으면 서버가 막는다). */
          baseRevision: isFirstInsert ? undefined : (revisionRef.current ?? undefined),
        }),
      });
      /* 🔴 인라인 타입을 넓힌다 — 서버 응답(toSnapshot)에는 이미 productId 가
         실려 있는데 타입이 좁아서 «버려지고» 있었다. API 는 고치지 않는다. */
      const data = (await res.json()) as {
        ok: boolean;
        conflict?: boolean;
        snapshot?: { id: string; jobKey?: string | null; productId?: string | null; workspace?: unknown };
      };
      if (isStaleSnapshotResponse(startGeneration, sessionGenerationRef.current)) {
        // Sprint 5-A — 이 요청을 쏜 뒤 사용자가 "새 상품 분석"으로 넘어갔다.
        // DB에는 이미 저장됐을 수 있지만(그건 되돌리지 않는다 — 삭제는 별도
        // 문제다), 지금 화면(새 상품 B)의 snapshotId/캐시/priming 등 어떤
        // 상태도 이 응답으로 건드리지 않는다. 아래 finally도 같은 이유로
        // creatingSnapshotRef/pendingSaveRetryRef를 건드리지 않는다(그 refs는
        // 이미 resetWorkspace()가 B를 위해 초기화해뒀다).
        return;
      }
      /**
       * 🔴🔴 STALE-SAVE-LOCK ③ — **충돌.** 서버는 DB 를 건드리지 않았다(최신 저장본이 살아 있다).
       *    지금 화면 내용은 버리지 않는다 — 이 탭에 백업하고, 자동 저장을 멈춘 뒤
       *    셀러가 「최신 저장본 불러오기」 / 「지금 화면으로 저장」 중 고르게 한다.
       */
      if (res.status === 409 && data.conflict) {
        const conflictId = snapshotIdRef.current ?? data.snapshot?.id ?? "";
        try {
          sessionStorage.setItem(
            SAVE_CONFLICT_BACKUP_KEY,
            JSON.stringify({ snapshotId: conflictId, at: new Date().toISOString(), payload }),
          );
        } catch {
          /* 용량 초과 등 — 화면의 state 는 그대로 남아 있으므로 내용은 아직 잃지 않았다. */
        }
        const nextConflict: SaveConflictState = {
          snapshotId: conflictId,
          latestRevision: revisionFromWorkspace(data.snapshot?.workspace),
          at: new Date().toISOString(),
        };
        saveConflictRef.current = nextConflict;
        setSaveConflict(nextConflict);
        return;
      }
      if (data.ok && data.snapshot) {
        /** 🔴 STALE-SAVE-LOCK — 서버가 매긴 새 버전과 «방금 저장한 내용» 이 이 화면의 새 기준이다. */
        setRevision(revisionFromWorkspace(data.snapshot.workspace));
        persistedSigRef.current = signature;
      }
      if (data.ok && data.snapshot && isFirstInsert) {
        // 응답이 도착한 이 순간 동기적으로 ref부터 채운다 — setSnapshotId(state)는
        // 다음 렌더까지 반영이 늦어질 수 있어서, 그 사이에 또 다른
        // saveSnapshotToServer() 호출이 시작되면(아래 finally의 재시도 포함) 여전히
        // null을 보고 두 번째 insert를 시도할 수 있다. ref는 지연이 없다.
        snapshotIdRef.current = data.snapshot.id;
        setSnapshotId(data.snapshot.id);
        /* 🔴 첫 저장에서 Product 정체성이 «발급» 된다. */
        setProductId(data.snapshot.productId ?? null);
        // Sprint B-1 — 최초 insert 응답에만 새 job_key가 실려 온다(서버가 그
        // 시점에 한 번만 채번한다) — 이후 update 응답에도 같은 값이 오지만
        // 여기서는 최초 1회만 세팅하면 충분하다(같은 snapshotId로 계속
        // upsert되므로 값이 바뀌지 않는다).
        setJobKey(data.snapshot.jobKey ?? null);
        // P-13C-2 STEP3-B(CPO 승인) — 스냅샷이 "처음" 생기는 이 순간에만 1회
        // 호출한다. 이후 이미지/가격/상세페이지 수정으로 saveSnapshotToServer()가
        // 다시 실행돼도(위 useEffect 의존성 배열 참고) snapshotId가 이미 있어
        // 이 블록 자체를 다시 타지 않는다 — Resolver 재호출 원천 차단. 화면
        // 렌더링을 막지 않도록 await하지 않는다(void).
        // STEP3-B-UI 버그수정(2026-09-01) — DB에는 저장되지만 이 fetch의 응답이
        // 그동안 버려지고 있어서, 같은 세션에서 쿠팡 탭을 열면 브라우저 메모리의
        // product 상태가 방금 확보한 캐시를 전혀 모른 채 실시간 재조회를 또
        // 시도했다. 응답의 cache를 setProduct로 반영해서 재조회를 막는다.
        // P-13C-2 NEXT Sprint 2(CPO 지시) — 이 요청이 아직 안 끝난 동안
        // categoryCachePriming을 true로 켜서, 사용자가 그 사이 쿠팡 탭을
        // 열어도 CommerceWorkspace가 "캐시 없음"으로 오판해 실 API를
        // 부르지 않고 기다리게 한다.
        setCategoryCachePriming(true);
        // P-13C-2 NEXT Sprint 8(CPO 지시) — 이 fetch가 떠 있는 동안 사용자가
        // "새 상품 분석"으로 완전히 다른 상품으로 넘어가면, 이 응답이 늦게
        // 도착했을 때 지금 화면의 새 product에 엉뚱한(이전 상품의) 캐시를
        // 덮어씌우면 안 된다 — 그래서 이 요청을 쏜 시점의 sourceUrl을
        // 캡처해뒀다가, 응답이 왔을 때 여전히 같은 상품인지 확인한다.
        const requestedForSourceUrl = product.sourceUrl;
        void fetch(`/api/snapshots/${data.snapshot.id}/category-recommendation`, { method: "POST" })
          .then(async (res) => {
            const body = (await res.json().catch(() => null)) as { cache?: CanonicalProduct["categoryRecommendationCache"] } | null;
            if (body?.cache) {
              setProduct((prev) =>
                prev && prev.sourceUrl === requestedForSourceUrl ? { ...prev, categoryRecommendationCache: body.cache } : prev,
              );
            }
          })
          .catch(() => {
            // 실패해도 화면에 영향 없음 — 사용자가 쿠팡 탭을 열면 기존 자동 fetch가
            // 캐시 없음을 확인하고 평소대로 동작한다(P-13C-2 STEP3-B-4).
          })
          .finally(() => {
            // Sprint 8 — priming 해제도 같은 이유로 상품이 이미 바뀌었으면 건너뛴다
            // (건너뛰지 않으면 새 상품이 자기 자신의 priming 중인데 이전 상품의
            // finally가 뒤늦게 false로 꺼버릴 수 있다). productRef는 최신 product를
            // 항상 가리키는 ref다(아래 선언 참고) — 클로저 안에서 setState 콜백
            // 없이 "지금 이 순간의 product"를 동기적으로 읽기 위해 필요하다.
            if (productRef.current?.sourceUrl === requestedForSourceUrl) {
              setCategoryCachePriming(false);
            }
          });
        // P-18(CPO 지시, 2026-09-01) — "상품 하나 분석하면 최소 한 번은 가격
        // 컨설팅 데이터가 자동으로 완성되어야 한다." 위 category-recommendation과
        // 완전히 같은 위치(isFirstInsert 블록, 최초 스냅샷 생성 성공 시에만 1회)에
        // 같은 stale-guard 패턴(requestedForSourceUrl)으로 건다 — 새 보호장치를
        // 만들지 않고 이미 검증된 것을 그대로 재사용한다. 탭 이동/리렌더/새로고침은
        // saveSnapshotToServer()의 isFirstInsert 블록 자체를 다시 타지 않으므로
        // (snapshotIdRef가 이미 채워짐) 자동으로 재호출되지 않는다.
        setPriceCheckPriming(true);
        void fetch("/api/price-history/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ snapshotId: data.snapshot.id }),
        })
          /** 🟢 WU-082 — 응답을 **읽는다**. stale-guard 는 아래 finally 와 같은 기준이다. */
          .then(async (res) => {
            if (!res.ok) return;
            const json: unknown = await res.json();
            if (productRef.current?.sourceUrl === requestedForSourceUrl) setAutoCheckResult(json);
          })
          .catch(() => {
            // 실패해도 화면 동작에는 영향 없음 — DomesticPriceIntelligencePanel의
            // 기존 "재확인" 버튼으로 판매자가 수동 재시도할 수 있다.
          })
          .finally(() => {
            if (productRef.current?.sourceUrl === requestedForSourceUrl) {
              setPriceCheckPriming(false);
            }
          });
      }
    } catch {
      // 저장 실패해도 화면 동작에는 영향 없다 — sessionStorage가 로컬 캐시로
      // 계속 동작하고, 다음 변경 때 다시 저장을 시도한다.
    } finally {
      // Sprint 5-A — 이 finally도 세대가 바뀌었으면(위 return과 같은 이유) A가
      // B를 위해 이미 초기화된 refs를 다시 건드리지 않는다. false를 정직하게
      // 대입하는 것조차 B의 진행 중인 상태를 잘못 끄는 부작용이 될 수 있다
      // (B가 지금 막 자기 자신의 insert를 진행 중이라면).
      if (isFirstInsert && !isStaleSnapshotResponse(startGeneration, sessionGenerationRef.current)) {
        creatingSnapshotRef.current = false;
        if (pendingSaveRetryRef.current) {
          // 이 insert가 진행되는 동안 큐에 쌓인 변경사항이 있었다 — 이제
          // snapshotIdRef가 채워졌으니(성공 시) 이 재시도는 정상적으로 update로
          // 처리된다(실패했다면 여전히 null이라 update가 아니라 insert 재시도가
          // 되지만, creatingSnapshotRef가 이미 false라서 새 요청이 정상 진행된다).
          pendingSaveRetryRef.current = false;
          void saveSnapshotToServer();
        }
      }
      /** 🔴 STALE-SAVE-LOCK — update 도 끝나면 잠금을 풀고, 그 사이 쌓인 변경을 «최신 화면» 으로 저장한다. */
      if (!isFirstInsert && !isStaleSnapshotResponse(startGeneration, sessionGenerationRef.current)) {
        updateInFlightRef.current = false;
        if (pendingSaveRetryRef.current) {
          pendingSaveRetryRef.current = false;
          void saveLatestRef.current?.();
        }
      }
    }
  }
  /** 🔴 STALE-SAVE-LOCK — finally 의 재시도는 «그때의» 클로저가 아니라 최신 렌더의 함수를 부른다. */
  const saveLatestRef = useRef<((options?: { force?: boolean }) => Promise<void>) | null>(null);
  saveLatestRef.current = saveSnapshotToServer;

  /**
   * 🔴 STALE-SAVE-LOCK ② — 복원 직후 화면 내용을 «이미 저장된 것» 으로 기록한다.
   *    복원과 `hydrated` 는 같은 렌더에 반영되므로 이 effect 가 보는 값이 곧 복원된 값이다.
   *    그래서 그 뒤 실제로 바뀌기 전까지 2초 자동 저장이 아무것도 보내지 않는다.
   */
  useEffect(() => {
    if (!hydrated || !captureBaselineRef.current) return;
    captureBaselineRef.current = false;
    const payload = buildSnapshotPayload();
    if (payload) persistedSigRef.current = snapshotPayloadSignature(payload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  /** 🔴 STALE-SAVE-LOCK ③ — 충돌 복구 두 갈래. 둘 다 셀러가 고른다(자동 선택 0). */
  function loadLatestAfterConflict() {
    const id = saveConflictRef.current?.snapshotId ?? snapshotIdRef.current;
    if (!id) return;
    try {
      /* 예전 화면이 다시 복원되지 않게 복원 캐시만 지운다 — 충돌 백업은 남긴다. */
      sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch {
      /* no-op */
    }
    window.location.assign(`/pipeline?resume=${encodeURIComponent(id)}`);
  }
  function overwriteAfterConflict() {
    const conflict = saveConflictRef.current;
    if (!conflict) return;
    /** 🔴 셀러가 명시적으로 고른 덮어쓰기 — DB 의 최신 버전 «위에» 지금 화면을 저장한다. */
    setRevision(conflict.latestRevision);
    saveConflictRef.current = null;
    setSaveConflict(null);
    void saveLatestRef.current?.({ force: true });
  }

  // sessionStorage는 이 브라우저 탭 한정 캐시고, "최근 작업" 목록/다른 탭·기기
  // 복원은 DB에 저장돼 있어야 가능하다 — 같은 트리거(hydrated 이후 값이 바뀔 때)에
  // DB 저장도 얹되, 편집 중 키 입력마다 API를 부르지 않도록 2초 디바운스한다.
  useEffect(() => {
    if (!hydrated || !result || !product) return;
    const timer = setTimeout(() => {
      void saveSnapshotToServer();
    }, 2000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, url, result, product, items, representativeId, categoryMappings]);

  async function precomputeThumbnails(newItems: WorkspaceItem[]) {
    const entries = await Promise.all(
      newItems
        .filter((item): item is WorkspaceItem & { detailDataUrl: string } =>
          Boolean(item.detailDataUrl),
        )
        .map(async (item) => [item.id, await resizeToSquare(item.detailDataUrl, 800)] as const),
    );
    setThumbnails((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
  }

  async function runPipeline() {
    // MARKET-CATEGORY-1 — 필수값. 버튼 disabled만으로 막지 않는다(키보드 Enter·
    // 프로그램 호출로도 여기 들어올 수 있고, 카테고리 없이 시작한 검색은 어느
    // 사이트를 뒤졌는지 나중에 설명할 수 없는 결과를 남긴다).
    if (!marketCategoryId) {
      setError("시장조사 카테고리를 먼저 선택해 주세요.");
      return;
    }
    // 준비중(조사 사이트 0곳) 카테고리로는 시작하지 않는다. option이 disabled라
    // 사람은 고를 수 없지만 select.value는 프로그램으로 넣을 수 있고, 그렇게
    // 시작된 검색은 "아무 데도 안 뒤진" 결과를 "비교상품 없음"으로 보여준다.
    if (!isSelectedCategoryReady) {
      setError("아직 조사 사이트가 등록되지 않은 카테고리입니다 — 다른 카테고리를 선택해 주세요.");
      return;
    }
    setAnalysisStartedAt(Date.now());
    setLoading(true);
    setError(null);
    setFailure(null);
    setResult(null);
    setProduct(null);
    setItems([]);
    setThumbnails({});
    setRepresentativeId(null);
    setPreviewId(null);
    setSelectedId(null);
    setRetryCounts({});
    setCurrentProgress(null);
    setProgressLog([]);
    setDetailsExpanded(false);

    try {
      const response = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        // 스트림이 시작되기 전에 실패한 경우(예: url 누락)만 여기로 온다 — 일반 JSON 응답.
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? `요청에 실패했습니다 (HTTP ${response.status}).`);
        return;
      }

      for await (const event of readPipelineSSEStream(response)) {
        if (event.type === "progress") {
          setCurrentProgress(event);
          setProgressLog((prev) => [...prev, event]);
        } else if (event.type === "error") {
          setError(event.error);
          setFailure(event.failure ?? null);
        } else if (event.type === "complete") {
          setResult(event);
          /* 🔴 P5.6 FINAL(CPO FAIL ③) — 수집 직후 경로. 서버의
             `buildCanonicalProduct` 가 이미 통과시키지만, 여기서 한 번 더 지나도
             «멱등» 이라 값이 늘지 않는다. 두 입구(수집·복원)가 같은 규칙을 보게
             둔다 — 한쪽만 지나면 어느 쪽으로 들어왔는지에 따라 화면이 달라진다. */
          setProduct(seedSeoContent(event.canonicalProduct).product);
          setItems(event.items);
          setRepresentativeId(event.items.find((item) => item.isRepresentative)?.id ?? null);
          await precomputeThumbnails(event.items);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "알 수 없는 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function retryItem(item: WorkspaceItem) {
    if (!item.originalDataUrl) return;

    setRetryingIds((prev) => new Set(prev).add(item.id));
    setRetryCounts((prev) => ({ ...prev, [item.id]: (prev[item.id] ?? 0) + 1 }));
    try {
      const response = await fetch("/api/pipeline/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataUrl: item.originalDataUrl,
          fileName: item.fileName,
          type: item.type,
        }),
      });
      const data = (await response.json()) as { item?: WorkspaceItem; error?: string };
      if (!response.ok || !data.item) {
        setError(data.error ?? "재실행에 실패했습니다.");
        return;
      }

      const updated = data.item;
      setItems((prev) => prev.map((existing) => (existing.id === updated.id ? updated : existing)));
      if (updated.detailDataUrl) {
        const square = await resizeToSquare(updated.detailDataUrl, 800);
        setThumbnails((prev) => ({ ...prev, [updated.id]: square }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "재실행 중 오류가 발생했습니다.");
    } finally {
      setRetryingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  function resetWorkspace() {
    try {
      sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
      // Sprint A-10(작업6) — CommerceWorkspace가 마지막 탭을 기억하는 별도 키.
      // 새 상품 분석을 시작하면 이전 상품에서 열려 있던 탭(예: 쿠팡)이 새
      // 상품에 그대로 이어지면 안 되므로 같이 지운다.
      sessionStorage.removeItem("cartpilot-pipeline-tab-v1");
      // ?resume={id}로 들어왔던 경우 새 상품 분석을 시작하면 URL에서 지운다 —
      // 남겨두면 새로고침 시 방금 리셋한 화면이 다시 그 스냅샷으로 복원돼버린다.
      const url = new URL(window.location.href);
      if (url.searchParams.has("resume")) {
        url.searchParams.delete("resume");
        window.history.replaceState(null, "", url.toString());
      }
    } catch {
      // no-op — 세션 스토리지가 막혀있어도 리셋 자체는 계속 진행한다.
    }
    // P-13C-2 NEXT Sprint 5-A(CPO 지시, 2026-09-01) — 이전 상품(A)의
    // saveSnapshotToServer() POST가 아직 네트워크에 떠 있을 수 있다(취소 불가).
    // 세대를 올려서 그 응답이 나중에 도착해도 "다른 세션의 응답"으로 무시되게
    // 만들고(saveSnapshotToServer의 startGeneration 비교), 지금 이 자리에서는
    // 새 상품(B)이 곧바로 자기 몫의 insert를 시작할 수 있도록 A가 남긴 lock을
    // 즉시 푼다 — 이 두 가지가 함께 있어야 "B가 A 때문에 영원히 대기"하는
    // 교착과 "A의 뒤늦은 응답이 B를 덮어쓰는" 오염을 둘 다 막는다.
    sessionGenerationRef.current += 1;
    snapshotIdRef.current = null;
    creatingSnapshotRef.current = false;
    pendingSaveRetryRef.current = false;
    /** 🔴 STALE-SAVE-LOCK — 버전·잠금·서명·충돌은 상품마다 새로 시작한다. */
    setRevision(null);
    updateInFlightRef.current = false;
    persistedSigRef.current = null;
    captureBaselineRef.current = false;
    saveConflictRef.current = null;
    setSaveConflict(null);
    setCategoryCachePriming(false);
    setSnapshotId(null);
    setProductId(null);
    setJobKey(null);
    setSnapshotStatus(null);
    setUrl("");
    // MARKET-CATEGORY-1 — 새 상품은 새로 고른다. 이전 상품의 카테고리를 그대로
    // 물려주면 셀러가 안 고른 값으로 조사가 돌고, 그 사실이 화면 어디에도
    // 안 적힌다(CEO: 검색 시작 시 직접 선택한다).
    setMarketCategoryId("");
    setLoading(false);
    setError(null);
    setResult(null);
    setProduct(null);
    setItems([]);
    setThumbnails({});
    setRepresentativeId(null);
    setPreviewId(null);
    setSelectedId(null);
    setRetryingIds(new Set());
    setRetryCounts({});
    setCurrentProgress(null);
    setProgressLog([]);
    setDetailsExpanded(false);
    /**
     * ══════════════════════════════════════════════════════════════════════════
     * 🔴🔴 WU-029 — **여기 빠져 있던 것들이 A 의 값을 B 로 흘려보내고 있었다.**
     * ══════════════════════════════════════════════════════════════════════════
     *
     * `categoryMappings`(채널별 카테고리 선택)와 `detailOverride`(상품별 상세페이지
     * override)는 **상품마다 다른 값** 이고, `saveSnapshotToServer` 가 그 둘을
     * **스냅샷 workspace 에 저장** 한다. 즉 리셋하지 않으면
     *
     *     A 분석 → 카테고리/상세 지정 → 「새 상품 분석」 → B 분석
     *     → **B 의 스냅샷에 A 의 값이 저장된다**
     *
     * 가 된다. 🔴 화면만 더러워지는 것이 아니라 **서버 기록이 오염** 된다.
     *
     * 🔴 `failure`/`analysisStartedAt` 도 같은 성질이다 — A 의 실패 배너와 시작
     *    시각이 B 화면에 남아 경과 시간이 틀리게 보인다.
     * 🟢 반대로 `marketCategories`(선택지 목록)·`hydrated`·`developerMode` 는
     *    **상품에 속한 값이 아니므로 그대로 둔다** — 지우면 B 가 목록을 다시
     *    받아올 때까지 카테고리를 고를 수 없다.
     */
    setCategoryMappings(null);
    setDetailOverride(undefined);
    setFailure(null);
    setAnalysisStartedAt(null);
    setPriceCheckPriming(false);
    setActiveTab("original");
  }

  /** CommerceWorkspace는 product가 항상 있다고 가정하고 업데이터를 호출한다(그 컴포넌트가
   * 렌더링될 때는 이미 product가 null이 아니므로) — page.tsx의 product state는 로딩 중엔
   * null일 수 있어서 그 차이를 여기서 좁혀준다. */
  function updateProduct(updater: (prev: CanonicalProduct) => CanonicalProduct) {
    setProduct((prev) => (prev ? updater(prev) : prev));
  }

  /** ⭐ 토글이 기존엔 representativeId(카드 UI 표시용 로컬 state)만 바꾸고
   * product.images에는 전혀 반영되지 않던 버그를 여기서 같이 고친다 — 대표 이미지를
   * 바꿔도 실제 등록 payload가 계속 이전 이미지를 대표로 썼던 문제였다. Mission 3의
   * swapVariant와 같은 원칙: UI 표시(representativeId)와 등록 데이터(product.images)를
   * 반드시 같은 액션 안에서 함께 갱신한다. */
  function setRepresentative(itemId: string) {
    setRepresentativeId(itemId);
    updateProduct((prev) => ({
      ...prev,
      images: prev.images.map((img) => ({ ...img, isRepresentative: img.id === itemId })),
    }));
  }

  function toggleImageUsage(itemId: string, field: "useInProductGallery" | "useInDescription") {
    updateProduct((prev) => ({
      ...prev,
      images: prev.images.map((img) => (img.id === itemId ? { ...img, [field]: !img[field] } : img)),
    }));
  }

  /** N-3.19(CPO 지시: "삭제 = 상품 등록에서 제외") — 예전엔 별도 excludedIds
   * Set이 있어서 카드에 회색 처리만 하고 실제 등록 payload(product.images의
   * useInProductGallery)는 전혀 안 바뀌는 버그가 있었다("삭제했는데 실제
   * 등록에는 들어간다"). source-of-truth를 하나로 합친다 — 이 토글이 바로
   * useInProductGallery를 뒤집는다. */
  function moveImage(id: string, direction: "up" | "down") {
    updateProduct((prev) => {
      const idx = prev.images.findIndex((img) => img.id === id);
      if (idx === -1) return prev;
      const swapWith = direction === "up" ? idx - 1 : idx + 1;
      if (swapWith < 0 || swapWith >= prev.images.length) return prev;
      const nextImages = [...prev.images];
      [nextImages[idx], nextImages[swapWith]] = [nextImages[swapWith], nextImages[idx]];
      return { ...prev, images: nextImages };
    });
  }

  const [addingImage, setAddingImage] = useState(false);

  /** CEO 지시(2026-08-24, CPO 부재중): "이미지는 내가 추가/제거 할 수 있어야
   * 해". 크롤링이 못 가져온 이미지를 상품정보 탭에서 바로 올린다 — 배경제거/
   * JPG 표준화 같은 파이프라인 처리는 거치지 않고, 업로드된 원본 URL을 그대로
   * originalUrl/detailPublicUrl 양쪽에 쓴다(마켓플레이스 payload가 실제로 읽는
   * 값이 detailPublicUrl이므로 반드시 공개 URL이어야 한다 — data URI 아님). */
  async function addImage(file: File) {
    setAddingImage(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/pipeline/upload-image", { method: "POST", body });
      const data = (await res.json()) as { ok: boolean; url?: string; error?: string };
      if (!data.ok || !data.url) {
        alert(data.error ?? "이미지 업로드에 실패했습니다.");
        return;
      }
      const url = data.url;
      const dims = await new Promise<{ width: number; height: number }>((resolve) => {
        const img = new window.Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({ width: 0, height: 0 });
        img.src = url;
      });
      const id = crypto.randomUUID();
      const newItem: WorkspaceItem = {
        id,
        fileName: file.name,
        type: "PRODUCT",
        status: "success",
        originalDataUrl: url,
        originalWidth: dims.width,
        originalHeight: dims.height,
        originalBytes: file.size,
        detailDataUrl: url,
        detailPublicUrl: url,
        outputWidth: dims.width,
        outputHeight: dims.height,
        fileSize: file.size,
        isRepresentative: false,
        isJPEG: file.type === "image/jpeg",
        processingTimeSec: 0,
      };
      const wasEmpty = (product?.images.length ?? 0) === 0;
      setItems((prev) => [...prev, newItem]);
      setThumbnails((prev) => ({ ...prev, [id]: url }));
      updateProduct((prev) => ({
        ...prev,
        images: [
          ...prev.images,
          {
            id,
            originalUrl: url,
            selectedVariant: "ORIGINAL",
            isRepresentative: wasEmpty,
            useInProductGallery: true,
            useInDescription: true,
            classification: "PRODUCT",
          },
        ],
      }));
      if (wasEmpty) setRepresentativeId(id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "이미지 업로드에 실패했습니다.");
    } finally {
      setAddingImage(false);
    }
  }

  /** 위 addImage와 짝 — 완전히 배열에서 빼는 하드 삭제다(N-3.19의 "등록에서
   * 제외" 토글과 별개). 대표 이미지를 지우면 남은 첫 이미지를 새 대표로
   * 승격한다(대표가 아예 없는 상태로 남지 않도록). */
  function removeImage(id: string) {
    if (!product) return;
    if (!window.confirm("이 이미지를 삭제하시겠습니까?")) return;
    const wasRepresentative = product.images.find((img) => img.id === id)?.isRepresentative ?? false;
    const remaining = product.images.filter((img) => img.id !== id);
    const newRepresentativeId = wasRepresentative ? (remaining[0]?.id ?? null) : representativeId;
    setItems((prev) => prev.filter((item) => item.id !== id));
    setThumbnails((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setProduct((prev) =>
      prev
        ? {
            ...prev,
            images: prev.images
              .filter((img) => img.id !== id)
              .map((img) =>
                wasRepresentative && img.id === newRepresentativeId ? { ...img, isRepresentative: true } : img,
              ),
          }
        : prev,
    );
    setRepresentativeId(newRepresentativeId);
  }

  /** PRODUCT는 원본/배경제거 후보 두 변형을 함께 갖고 있다 — detailDataUrl과
   * alternateDataUrl을 맞바꿔서 이 카드가 어느 쪽을 대표로 쓸지 사용자가 고를 수 있게 한다.
   * 카드 표시(items)만 바꾸고 끝나면 안 된다 — product.images의 selectedVariant도
   * 반드시 같이 갱신해야 등록 화면(SmartStore/Coupang Preview)과 실제 payload에
   * 이 선택이 반영된다. UI가 URL을 직접 등록 데이터에 꽂아넣지 않고, 항상
   * selectedVariant라는 단일 필드를 통해서만 어떤 이미지가 쓰일지 결정한다. */
  async function swapVariant(id: string) {
    const item = items.find((existing) => existing.id === id);
    if (!item?.alternateDataUrl || !item.alternateKind) return;
    const newVariant = item.alternateKind;
    const swapped: WorkspaceItem = {
      ...item,
      detailDataUrl: item.alternateDataUrl,
      outputWidth: item.alternateWidth,
      outputHeight: item.alternateHeight,
      fileSize: item.alternateBytes,
      usedOriginal: item.alternateKind === "ORIGINAL",
      alternateDataUrl: item.detailDataUrl,
      alternateWidth: item.outputWidth,
      alternateHeight: item.outputHeight,
      alternateBytes: item.fileSize,
      alternateKind: item.usedOriginal ? "ORIGINAL" : "PROCESSED",
    };
    setItems((prev) => prev.map((existing) => (existing.id === id ? swapped : existing)));
    setProduct((prev) =>
      prev
        ? {
            ...prev,
            images: prev.images.map((img) =>
              img.id === id ? { ...img, selectedVariant: newVariant } : img,
            ),
          }
        : prev,
    );
    if (swapped.detailDataUrl) {
      const square = await resizeToSquare(swapped.detailDataUrl, 800);
      setThumbnails((prev) => ({ ...prev, [id]: square }));
    }
  }

  const counts: Record<TabKey, number> = {
    original: items.length,
    thumbnail: items.length,
    detail: items.length,
  };

  const previewItem = items.find((item) => item.id === previewId) ?? null;
  const canDownload = !loading && items.length > 0 && retryingIds.size === 0;
  const started = loading || result !== null;
  /**
   * UX 2.1(CEO 지시, 2026-09-11) — 수집이 끝나기 전 구간의 작업 Flow.
   *
   * CommerceWorkspace는 결과가 도착해야 마운트되므로, 그 전까지 화면 맨 위를
   * 이 값이 책임진다. 같은 resolveWorkflow()를 쓰고, 결과가 도착하는 순간
   * 아래 CommerceWorkspace가 그리는 Flow로 바통을 넘긴다 — 두 개가 동시에
   * 화면에 있는 순간은 없다(아래 렌더 조건 참고). ②③④의 입력은 아직
   * 아무것도 시작되지 않았다는 사실 그대로다: 시작도 안 한 작업을 진행
   * 중으로 표시하지 않는다.
   */
  const collectingWorkflow = resolveWorkflow({
    collection: {
      running: loading,
      percent: currentProgress?.percent ?? 0,
      productReady: false,
      imageCount: items.length,
      failedImageCount: items.filter((item) => item.status === "failed").length,
    },
    market: MARKET_SIGNAL_NOT_STARTED,
    /* 수집이 끝나기 전에는 Product 정체성도 후보도 없다 — 「정체성이 없다」가
       아니라 「아직 조회하지 않았다」다. 둘을 섞지 않는다. */
    prepare: {
      productInfoOk: false,
      productInfoMissing: null,
      optionGroupCount: 0,
      imageCount: 0,
      detailReady: false,
      // 수집이 끝나기 전에는 원본 가격 자체가 아직 없다 — 판매가가 "정해졌다"고
      // 말할 근거가 없으므로 없는 값을 지어내지 않는다(③ 전체가 어차피
      // UPCOMING이라 이 값이 화면에 드러나지도 않는다).
      priceResolved: false,
      priceKrw: null,
      requiredFieldBlockingCount: 0,
    },
    register: { channels: [] },
  });

  return (
    <>
      <PageHeader
        title="상품 등록"
        subtitle="AI가 해외 상품 정보를 분석하고 국내 판매에 필요한 정보를 준비합니다."
        /**
         * 🔴🔴 WU-029 — 이 화면에서만 머리글을 붙여 둔다. 결과가 세로로 길어서
         *    「새 상품 분석」이 스크롤 밖으로 사라지던 자리다(연속 등록 루프가
         *    끊기던 유일한 원인). 🟢 버튼을 새로 만들지 않았다.
         */
        sticky
        actions={
          started ? (
            <div className="flex items-center gap-3">
              {/* Sprint B-1(CPO 지시) — "에러 발생 시 Job Key 하나만 전달하면
               * 전체 흐름을 찾을 수 있게" — 작업 화면 어디서든 항상 보이는
               * 위치에 둔다. 아직 저장 전(분석 직후, 2초 debounce 이전)에는
               * null이라 표시하지 않는다 — 지어내지 않는다. */}
              {jobKey && (
                <span className="rounded-full bg-surface px-3 py-1 text-xs font-mono text-text-tertiary shadow-subtle">
                  {jobKey}
                </span>
              )}
              <Button variant="secondary" size="sm" onClick={resetWorkspace} disabled={loading}>
                새 상품 분석
              </Button>
            </div>
          ) : undefined
        }
      />
      {/* N-3.16 잔여3(CPO 지시: "실제 /pipeline에 1360px 기준 적용 — 단, 전체
          화면을 무조건 1360px로 강제하지 말고 브라우저가 넓어질 때 좌우
          여백이 자연스럽게 생기는 구조로") — 예전 A-9 지시("Wing처럼 거의
          전체화면")로 xl(1800px)까지 넓혔던 걸 되돌린다. PageContainer는
          이미 mx-auto + max-w라 이 값을 넘으면 자동으로 좌우 여백이 생기고,
          그 아래에서는 화면 폭에 맞춰 줄어든다(강제 고정 아님). 랜딩(!started)은
          기존과 동일하게 size="md"(1200px) 유지. */}
      <PageContainer size={started ? "editor" : "md"} className="min-w-0 py-10">
      {/* B-3(CPO 지시: "이미 등록된 상품을 다시 보기 → 현재 설정과 실제 등록
       * 이력을 구분해서 표시") — 아래 미리보기는 항상 "지금 설정" 기준으로
       * 다시 계산된다(등록 당시 값이 얼려져 있지 않음). 등록 완료 상품을
       * 다시 열었을 때만 이 사실을 알리고, 실제 제출된 값은 등록 이력에서
       * 확인하게 한다. */}
      {started && snapshotStatus === "REGISTERED" && snapshotId && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning">
          <p>
            이 상품은 이미 등록 완료 상태입니다. 아래 미리보기는 <b>현재 설정</b> 기준으로 다시 계산된
            내용이며, 실제 등록 시 제출된 내용과 다를 수 있습니다.
          </p>
          <Link
            href={`/admin/registrations?snapshotId=${snapshotId}`}
            className="shrink-0 rounded-md border border-warning/40 bg-surface px-3 py-1.5 text-xs font-medium text-warning hover:bg-warning-soft"
          >
            실제 등록 이력 보기 →
          </Link>
        </div>
      )}
      {!started ? (
        <>
          {/* CPO 2차 재실측 지시 — Hero 메인 문구(eyebrow/headline/description)를
              완전히 없애는 방식으로 width 문제를 풀면 안 된다: 상품등록은
              "무엇을 해야 하는지"를 3초 안에 알려줘야 하는 진입 화면이다.
              PageHeader("상품 등록" + 기능 위치 안내)와 이 Hero(가치 제안 +
              무엇을 입력해야 하는지)는 역할이 다르므로 병합하지 않는다.
              Hero 콘텐츠 전체는 넓어진 xl App 폭과 무관하게 max-w-[1000px]
              (960~1040px 권장 범위)로 별도 고정한다. */}
          <div className="mx-auto max-w-[1000px] py-8 text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              원가부터 마진까지, 꼼꼼하게 따져드립니다
            </p>
            <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-text-primary md:text-4xl">
              해외 상품을 판매 가능한 상품으로
              <br />
              가장 빠르게 준비하는 방법
            </h2>
            <p className="mx-auto mt-4 max-w-[720px] text-sm leading-relaxed text-text-secondary">
              URL 하나를 입력하면 따져 AI가 상품 정보, 이미지, 카테고리, 콘텐츠를 분석하고
              국내 판매 등록을 준비합니다.
            </p>

            {/* Sprint A-9(작업7 — CEO 지시: "이제 쿠팡 연결 테스트는 끝났습니다.
                랜딩에서는 삭제해주세요. 실제 등록 시 등록 버튼에서만 체크하면
                됩니다.") — 여기서 하던 연결 확인은 삭제한다. CommerceWorkspace가
                쿠팡 탭에서 등록 직전(confirmListing)에 이미 독립적으로 다시
                확인한다(등록 직전 최종 재확인이 이 화면의 사전 확인보다 더
                정확하다 — 그 사이에 토큰이 만료될 수도 있으므로). */}
            {/* MARKET-CATEGORY-1(CEO 확정, 2026-09-15) — "상품 검색 시작 시 대상
                카테고리를 셀러가 직접 선택한다." URL 칸보다 **위**에 둔다: 무엇을
                조사할지가 어디를 붙여넣을지보다 먼저 정해지는 값이라서다.
                설정 화면에서 고르는 구조가 아니고, [카테고리 변경] 오버라이드
                버튼도 만들지 않는다(이번 지시 범위).
                소스가 0개인 카테고리는 서버가 available=false로 내려주고 여기서
                선택 불가 + "준비중"으로 표시된다 — 고르게 해 놓고 조사 대상이
                0곳이 되는 화면(= "국내 비교상품 없음"이라고 거짓말하는 화면)을
                만들지 않기 위해서다.

                GOLF-01.5 축 B(CEO 지시, 2026-09-16) — 이름을 "대상 카테고리"에서
                "시장조사 카테고리"로 가른다. 이 값이 정하는 것은 **어느 국내·해외
                판매처를 뒤질 것인가** 하나뿐인데, "대상"이라는 말은 등록 카테고리로도
                읽힌다 — 실제로 이 화면에서 [대상 카테고리] 골프용품을 보고 "커머스
                등록도 이 카테고리로 나가는 것 아니냐"는 판정이 나왔다. 두 카테고리는
                코드에서 이미 완전히 갈라져 있고(이 값은 등록 추천 경로에 한 번도
                전달되지 않는다), 남아 있던 혼동은 이름뿐이었다. 아래 한 줄이
                "등록 카테고리는 채널이 따로 추천한다"는 사실을 그 자리에서 말한다. */}
            <div className="mx-auto mt-8 flex max-w-[960px] flex-col gap-2 rounded-xl border border-border bg-surface p-2 shadow-subtle">
              <label className="flex flex-col gap-1 px-4 pt-2 text-left sm:flex-row sm:items-center sm:gap-3 sm:pt-1">
                <span className="shrink-0 text-xs font-medium text-text-secondary">
                  시장조사 카테고리 <span className="text-error">*</span>
                </span>
                <select
                  value={marketCategoryId}
                  onChange={(e) => setMarketCategoryId(e.target.value as CategoryProfileId | "")}
                  aria-label="시장조사 카테고리"
                  disabled={loading}
                  className="flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none disabled:opacity-60"
                >
                  <option value="">카테고리를 선택하세요</option>
                  {marketCategories.map((category) => (
                    <option key={category.id} value={category.id} disabled={!category.available}>
                      {category.available
                        ? `${category.label} · 조사 대상 ${category.sourceCount}곳`
                        : `${category.label} · 준비중(조사 사이트 없음)`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="px-4 text-left text-[11px] text-text-tertiary">
                조사할 국내·해외 판매처를 고르는 값입니다. 스마트스토어·쿠팡·롯데ON에 등록할 카테고리는 등록
                화면에서 채널마다 따로 추천합니다.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/product/123"
                  aria-label="상품 URL"
                  disabled={loading}
                  className="flex-1 rounded-md border-0 bg-transparent px-4 py-3.5 text-sm text-text-primary focus:outline-none disabled:opacity-60"
                />
                <button
                  onClick={runPipeline}
                  disabled={loading || !url || !isSelectedCategoryReady}
                  className="flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3.5 text-sm font-medium text-white shadow-subtle transition-colors hover:bg-primary-hover disabled:opacity-40"
                >
                  상품 분석 →
                </button>
              </div>
            </div>
          </div>

          <div className="mx-auto mt-10 max-w-[1000px] border-t border-border pt-6">
            <p className="text-xs font-medium text-text-tertiary">
              따져가 자동으로 처리합니다
            </p>
            <ul className="mt-3 grid grid-cols-1 gap-2 text-left text-sm text-text-secondary sm:grid-cols-2 lg:grid-cols-3">
              {[
                "상품 정보 추출",
                "카테고리 분석",
                "이미지 최적화 (JPG 표준화)",
                "상품명·설명 생성",
                "국내 판매 정보 준비",
              ].map((feature) => (
                <li key={feature} className="flex items-center gap-2">
                  <span className="text-success">✓</span>
                  {feature}
                </li>
              ))}
            </ul>
          </div>

          <div className="mx-auto mt-6 max-w-[1000px] border-t border-border pt-6">
            <p className="text-xs font-medium text-text-tertiary">지원 플랫폼</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {/* 🔵 출시 정리(2026-12-23) — 실제로 연결된 세 채널만 보여준다(11번가는 미지원). */}
              {["스마트스토어", "쿠팡", "롯데ON"].map((platform) => (
                <span
                  key={platform}
                  className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-text-secondary shadow-subtle"
                >
                  {platform}
                </span>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* UX 2.1 — 수집 중에도 셀러가 보는 흐름은 같은 4단계 하나다.
              결과가 도착하면(result && product) 아래 CommerceWorkspace가
              같은 컴포넌트를 이어서 그리므로, 이 블록은 그때 사라진다 —
              진행 표시가 두 개 겹치는 순간을 만들지 않는다.
              수집이 중간에 실패하면(loading=false, result=null) 아예 그리지
              않는다: 멈춘 ●를 계속 돌려두면 그건 거짓말이고, 그 경우 셀러가
              읽어야 할 것은 아래 오류 문구다. */}
          {loading && !(result && product) && <WorkflowPanel workflow={collectingWorkflow} />}

          {/* 세부 진행률과 개발 로그. 단계 판정은 하지 않는다(위 Flow가 한다).
              수집이 끝난 뒤에는 Developer Mode에서만 남는다 — 끝난 진행 목록이
              화면에 계속 앉아 있으면 그것도 "아직 뭔가 돌고 있나"로 읽힌다. */}
          {(loading || (progressLog.length > 0 && developerMode)) && (
            <ProgressPanel current={currentProgress} log={progressLog} developerMode={developerMode} />
          )}
        </>
      )}

      {saveConflict && (
        /* 🔴 STALE-SAVE-LOCK ③ — 다른 탭·기기·서버가 먼저 저장했다. 지금 화면은 저장하지 않았고
           이 탭에 백업돼 있다. 어느 쪽을 남길지는 셀러가 고른다. */
        <div className="mt-4 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm" data-testid="save-conflict">
          <p className="font-medium text-warning">이 상품이 다른 곳에서 먼저 저장돼, 지금 화면의 변경은 저장하지 않았습니다.</p>
          <p className="mt-1 text-xs text-text-secondary">
            최신 저장본을 불러오거나, 지금 화면 내용으로 다시 저장할 수 있습니다. 지금 화면 내용은 이 탭에 백업돼 있습니다.
          </p>
          <div className="mt-2.5 flex gap-2">
            <Button variant="secondary" size="sm" onClick={loadLatestAfterConflict}>
              최신 저장본 불러오기
            </Button>
            <Button variant="secondary" size="sm" onClick={overwriteAfterConflict}>
              지금 화면으로 저장
            </Button>
          </div>
        </div>
      )}

      {error && (
        /* ══ MARKET-RESEARCH-ERROR-UX-01 (CEO 실측 2026-10-04) ═══════════════
           🔴 여기에 서버 raw 문구가 그대로 찍혔다 — Zalando 분석 실패 때
           `page.goto: Timeout 30000ms exceeded … waiting until
           "domcontentloaded"` 가 셀러 화면에 떴다.
           이제 서버가 분류해서 내려주고, 화면은 ①무슨 일인지 ②무엇을 하면
           되는지 ③다시 시도할 수 있는지 셋을 갈라 말한다.
           🔴 재시도는 기존 runPipeline() 을 그대로 부른다 — 새 retry 시스템을
           만들지 않았다. */
        <div className="mt-4 rounded-md border border-error/20 bg-error-soft p-3 text-sm">
          <p className="font-medium text-error">
            {failure?.kind === "TIMEOUT" ? "⚠️ " : ""}
            {error}
          </p>
          {failure?.resolution && <p className="mt-1 text-xs text-text-secondary">{failure.resolution}</p>}
          {failure?.retryable && (
            <Button variant="secondary" size="sm" className="mt-2.5" onClick={runPipeline} disabled={loading}>
              다시 시도
            </Button>
          )}
        </div>
      )}

      {result && product && (
        <div className="mt-6 space-y-6">
          <CommerceWorkspace
            product={product}
            /* 🔴 WU-149 STEP 1 — 여기 있던 `marketCategoryProfileId` prop 을 **뺐다**.
               그 값을 받던 유일한 소비자가 셀러 화면의 `ComparisonShopSearch`(해외 후보
               연구 표)였고 그 표를 제거했다.
               🟢 **엔진 경로는 그대로다** — 같은 값이 위 스냅샷 저장 payload
               (`marketCategoryProfileId: marketCategoryId || undefined`)로 서버에 가고,
               서버가 `resolveMarketCategoryScopes` 로 조사 대상을 거른다. */
            onUpdateProduct={updateProduct}
            items={items}
            thumbnails={thumbnails}
            representativeId={representativeId}
            onPreviewImage={(id) => {
              setSelectedId(id);
              setPreviewId(id);
            }}
            onSetRepresentative={setRepresentative}
            onToggleGalleryUsage={(id) => toggleImageUsage(id, "useInProductGallery")}
            onToggleDescriptionUsage={(id) => toggleImageUsage(id, "useInDescription")}
            onMoveImage={moveImage}
            onAddImage={addImage}
            onRemoveImage={removeImage}
            addingImage={addingImage}
            developerMode={developerMode}
            analysisStartedAt={analysisStartedAt}
            snapshotId={snapshotId}
            /* 상품 정체성(`products.id`). 🔴 소싱 UI 는 WU-058 에서 제거됐다. */
            productId={productId}
            jobKey={jobKey}
            initialCategoryMappings={categoryMappings ?? undefined}
            onCategoryMappingsChange={setCategoryMappings}
            initialDetailOverride={detailOverride}
            onDetailOverrideChange={setDetailOverride}
            categoryCachePriming={categoryCachePriming}
            priceCheckPriming={priceCheckPriming}
            autoCheckResult={autoCheckResult}
          />

          {/*
            ══════════════════════════════════════════════════════════════════
            🔵🔵🔵 UX-CONSOLIDATION ① — **「🔎 AI 검색으로 후보 찾기」를 «숨긴다»**
            ══════════════════════════════════════════════════════════════════

            🔴 CEO 지시(2026-11-14) — 쓰지 않는 도구가 셀러 화면 맨 아래에 남아 있다.
               판매자 화면에서 **그 영역 전체**(설명 문구 + 북마크 버튼)를 치운다.

            🔴🔴 **삭제가 아니라 노출 제거다**(지시서 §1 「검색 로직이나 API 를 임의로
               삭제하지 않는다」). 🟢 그래서 **컴포넌트·파서·`candidateUrls` 경계·
               API 를 한 글자도 건드리지 않았다** — 렌더 한 줄만 뺐다.
               WU-130 ③ 이 「붙여넣기 입력」에 쓴 것과 **같은 방식** 이다.
            🟢 되돌리는 법도 같다 — 아래 한 줄을 되살리면 그대로 돌아온다:
               `<SmartSearchBookmarklet snapshotId={snapshotId} productTitle={...} />`
            🔴 국내·해외 소싱 후보 조회(`/check` · MI · 집계)에는 **영향 0** 이다 —
               그 경로는 이 컴포넌트를 거치지 않는다(계약이 잠근다).
          */}

          {/* P0-UI Epic 1 — JSON/ZIP/원본 URL/처리 리포트 등은 판매자가 매일 볼
           * 필요가 없는 개발자 정보다. Developer Mode를 껐으면 이 섹션 자체가
           * 화면에 없다(토글 버튼도 안 보인다) — 대표이미지 관리는 이미
           * "원본" 탭의 ImageInlineEditor로 옮겨졌으니 여기 안 보여도 기능
           * 손실이 없다. */}
          {developerMode && (
          <section className="rounded-lg border border-border bg-surface shadow-subtle">
            <button
              type="button"
              onClick={() => setDetailsExpanded((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3 text-left text-sm font-medium text-text-secondary"
            >
              <span>상세 정보 (이미지 원본, 처리 리포트, ZIP 다운로드)</span>
              <span className="text-text-tertiary">{detailsExpanded ? "접기 ▲" : "펼치기 ▼"}</span>
            </button>

            {detailsExpanded && (
              <div className="space-y-6 border-t border-border p-5">
                <WorkspaceTabs active={activeTab} counts={counts} onChange={setActiveTab} />

                {product && <ImageUsageTable product={product} items={items} />}

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {(product?.images ?? []).map((image, index) => {
                    const item = items.find((existing) => existing.id === image.id);
                    if (!item) return null;
                    return (
                      <ImageCard
                        key={item.id}
                        item={item}
                        tab={activeTab}
                        thumbnailDataUrl={thumbnails[item.id]}
                        isRepresentative={representativeId === item.id}
                        useInProductGallery={image.useInProductGallery}
                        useInDescription={image.useInDescription}
                        isSelected={selectedId === item.id}
                        retrying={retryingIds.has(item.id)}
                        retryCount={retryCounts[item.id] ?? 0}
                        onPreview={() => {
                          setSelectedId(item.id);
                          setPreviewId(item.id);
                        }}
                        onRetry={() => retryItem(item)}
                        onSetRepresentative={() => setRepresentative(item.id)}
                        onToggleGalleryUsage={() => toggleImageUsage(item.id, "useInProductGallery")}
                        onToggleDescriptionUsage={() => toggleImageUsage(item.id, "useInDescription")}
                        onMoveUp={index > 0 ? () => moveImage(item.id, "up") : undefined}
                        onMoveDown={index < (product?.images.length ?? 0) - 1 ? () => moveImage(item.id, "down") : undefined}
                        onSwapVariant={item.alternateDataUrl ? () => swapVariant(item.id) : undefined}
                      />
                    );
                  })}
                </div>

                <div>
                  <button
                    onClick={() =>
                      result &&
                      downloadWorkspaceZip(
                        items,
                        new Set((product?.images ?? []).filter((img) => !img.useInProductGallery).map((img) => img.id)),
                        result.metadata,
                        result.report,
                      )
                    }
                    disabled={!canDownload}
                    className="rounded-md border border-border px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-background disabled:opacity-40"
                  >
                    ZIP 다운로드 (원본 + 썸네일 800×800 + 상세 + metadata.json + report.json)
                  </button>
                </div>

                <ProcessingReportView report={result.report} />

                <p className="rounded-md bg-warning-soft p-3 text-xs text-warning">
                  {result.storageNote}
                </p>
              </div>
            )}
          </section>
          )}
        </div>
      )}

      {previewItem && <PreviewModal item={previewItem} onClose={() => setPreviewId(null)} />}
      </PageContainer>
    </>
  );
}
