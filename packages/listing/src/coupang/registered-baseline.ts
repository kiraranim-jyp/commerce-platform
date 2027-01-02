/**
 * ════════════════════════════════════════════════════════════════════════════
 * COUPANG-UPDATE-IMPLEMENT-01 — **baseline 은 GET 이다. Master 가 아니다.**
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 쿠팡 수정은 «부분 수정이 아니라 전체 교체» 다. 공식 안내 원문 —
 *
 *   「상품 조회 API 를 이용하여 조회된 JSON 전문에서 **원하는 값만 수정 후,
 *     전체 JSON 전문을 전송**하여 수정이 가능합니다.」
 *
 * 그래서 이 파일의 규칙은 하나다 —
 *
 *   🔴 **GET 응답을 재구성하지 않는다. 고칠 칸만 «덮어쓴다».**
 *
 * ── 🔴 왜 Master 에서 payload 를 다시 만들면 안 되는가 ────────────────────
 * 실측(COUPANG-UPDATE-CAPABILITY-01): GET 은 우리가 보낸 공식 필드를 100%
 * 돌려주고, **거기에 27칸을 더 얹어서** 준다 — `sellerProductItemId` ·
 * `status` · `certifications` · `productOrigin` · `mdId` … 전부 쿠팡이 관리하는
 * 값이다. 빌더는 그 칸들을 만들지 못한다.
 *
 * 전체 교체인데 만들지 못하는 칸을 빼고 보내면 **그 칸들이 지워진다.**
 * 「Master → payload 재생성 → PUT」이 금지인 이유가 그것이다(CPO 확정).
 *
 * ── 🔴 그래서 이 파일은 «타입을 좁히지 않는다» ────────────────────────────
 * `Record<string, unknown>` 위에서 다룬다. 우리가 아는 칸만 인터페이스로 적으면
 * 모르는 칸이 타입에서 사라지고, 그 다음 누군가 「타입에 있는 것만 보내면
 * 되겠지」라고 읽는다. 모르는 칸을 «모르는 채로 그대로» 나르는 것이 요점이다.
 */

/** 쿠팡 GET 응답의 `data`. 🔴 우리가 이름을 아는 칸은 읽기 편하라고 적을 뿐,
 *  «그 칸만 있다는 뜻이 아니다» — 나머지는 index signature 로 보존된다. */
export interface CoupangRegisteredProduct {
  sellerProductId?: number | string | null;
  status?: string | null;
  statusName?: string | null;
  items?: CoupangRegisteredItem[];
  [key: string]: unknown;
}

export interface CoupangRegisteredItem {
  sellerProductItemId?: number | string | null;
  vendorItemId?: number | string | null;
  itemName?: string | null;
  salePrice?: number | null;
  maximumBuyCount?: number | null;
  [key: string]: unknown;
}

/* ════════════════════════════════════════════════════════════════════════════
   상태 게이트 — 실측한 범위 밖으로 나가지 않는다
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 🔴 우리가 수정을 «확인한» 상태는 임시저장 하나뿐이다.
 *
 * 실측(4건)에서 우리 쿠팡 상품은 전부 `status: "SAVED"`(임시저장)였고,
 * **승인된 상품은 한 건도 없다.** 그리고 공식 문서상 승인 후에는 규칙이 다르다 —
 * 가격·재고가 별도 API 로 갈라지고, 승인 이력이 있는 옵션은 삭제할 수 없다.
 *
 * 그래서 이 상수는 「쿠팡이 SAVED 만 수정을 허용한다」는 뜻이 «아니다».
 * **「우리가 SAVED 까지만 확인했다」** 는 뜻이다. 둘을 섞으면 다음 사람이
 * 「쿠팡 제약이니 어쩔 수 없다」고 읽고, 확인을 넓힐 생각을 하지 않게 된다.
 */
export const COUPANG_UPDATABLE_STATUS = "SAVED";

/**
 * 🔵 COUPANG-DENIED-FIX-01(CEO 2027-01-02) — **승인반려(`DENIED`) 도 임시저장과 같은 규칙으로 고친다.**
 *
 * 반려 상품은 «한 번도 승인되지 않았다» — 승인 이력이 있는 옵션·분리된 가격/재고 API 같은
 * 승인 후 규칙이 걸릴 자리가 없다. 운영 실측: 쿠팡 16522023188 이 등록 직후 「쿠팡 셀러 시스템」
 * 의 자동 검사(검색태그 20자)로 반려됐고, 반려 상태로는 고칠 길이 없었다.
 * 🔴 승인된 상품(`APPROVED` 등)은 여전히 막는다 — 그쪽은 재 본 적이 없다.
 */
export const COUPANG_UPDATABLE_STATUSES: readonly string[] = [COUPANG_UPDATABLE_STATUS, "DENIED"];

export type CoupangUpdateGate =
  | { allowed: true; status: string }
  /** 🔴 왜 막혔는지 «구분해서» 말한다 — 「안 된다」와 「모른다」는 다른 사실이다. */
  | { allowed: false; reason: "NO_BASELINE" | "STATUS_UNKNOWN" | "STATUS_NOT_SAVED"; status: string | null };

/**
 * 이 상품을 지금 수정해도 되는가.
 *
 * 🔴 모르는 것은 전부 막는다. 상태를 읽지 못했는데 통과시키면, 승인된 상품에
 * 임시저장용 규칙을 적용하게 된다 — 그쪽은 우리가 재 본 적이 없다.
 */
export function coupangUpdateGate(baseline: CoupangRegisteredProduct | null | undefined): CoupangUpdateGate {
  if (!baseline || typeof baseline !== "object") {
    return { allowed: false, reason: "NO_BASELINE", status: null };
  }
  const status = typeof baseline.status === "string" ? baseline.status.trim() : "";
  if (!status) return { allowed: false, reason: "STATUS_UNKNOWN", status: null };
  if (!COUPANG_UPDATABLE_STATUSES.includes(status)) {
    return { allowed: false, reason: "STATUS_NOT_SAVED", status };
  }
  return { allowed: true, status };
}

/* ════════════════════════════════════════════════════════════════════════════
   Overlay — 「고친 것만」 덮는다
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 셀러가 실제로 고친 것. 🔴 «고치지 않은 칸은 키 자체가 없다» —
 * `undefined` 를 넣어 「비우기」를 표현하지 않는다. 그 둘이 같은 모양이면
 * 「안 건드렸다」가 「지워라」로 읽히는 날이 온다.
 */
export interface CoupangProductEdits {
  /** 상품명. 🔴 `sellerProductName` 과 `displayProductName` 둘 다에 걸린다. */
  name?: string;
  /** 옵션별 수정. 키는 `sellerProductItemId` 문자열이다. */
  items?: Record<string, CoupangItemEdits>;
}

export interface CoupangItemEdits {
  /** 🔵 COUPANG-DENIED-FIX-01 — 검색태그 «전체» 를 이 값으로 바꾼다. */
  searchTags?: string[];
  /** 🔵 COUPANG-DENIED-FIX-01 — 고시 칸 이름 → 새 내용. 🔴 baseline 에 «있는» 칸만 바뀐다(추가 0). */
  notices?: Record<string, string>;
  salePrice?: number;
  /** 🔴 쿠팡의 재고 자리는 `maximumBuyCount` 다(S-17 에서 확정된 기존 매핑). */
  maximumBuyCount?: number;
}

/**
 * 🔴 UPDATE 전문에서 «의도적으로» 빼는 칸 — **그리고 이 하나뿐이다.**
 *
 * 빼는 이유는 「없어도 된다」가 아니라 **「쿠팡이 다시 만든다」** 다(DN-02 실측).
 * 우리가 값을 채우면 그 값이 그대로 저장되면서 브랜드 접두어와 정규화가 사라지고,
 * 그것은 돌아오지 않는다. 그래서 «비워서» 쿠팡이 만들게 한다.
 *
 * ── 🔴 이 목록을 넓히지 않는다 ───────────────────────────────────────────
 * 여기 한 칸을 더하는 것은 「그 칸이 사라져도 좋다」고 선언하는 것이다. 전체
 * 교체 방식에서 그 선언은 곧 «그 값을 지운다» 는 뜻이다. 넓히려면 그 칸도
 * 「쿠팡이 다시 만든다」를 **Production 실측으로** 보여야 한다.
 *
 * 형제 테스트가 이 목록의 «내용» 과 «길이» 를 둘 다 고정한다.
 */
export const COUPANG_INTENTIONAL_OMISSIONS = ["displayProductName"] as const;

export type CoupangIntentionalOmission = (typeof COUPANG_INTENTIONAL_OMISSIONS)[number];

/** `sellerProductItemId` 를 «문자열로» 다룬다 — 숫자로 비교하면 정밀도에서 샌다. */
export function itemKeyOf(item: CoupangRegisteredItem): string | null {
  const raw = item.sellerProductItemId;
  if (raw === null || raw === undefined) return null;
  const key = String(raw).trim();
  return key.length > 0 ? key : null;
}

/**
 * baseline + 고친 것 → PUT 으로 보낼 전문.
 *
 * 🔴 하는 일이 «덮어쓰기» 하나뿐인 것이 이 함수의 정의다.
 *   · baseline 의 모든 칸을 그대로 나른다(모르는 칸 포함).
 *   · `items` 는 **순서도 개수도 그대로** 둔다 — 배열에서 빠지면 쿠팡은 그
 *     옵션을 «삭제» 한다(공식). 여기서 옵션을 지우는 길은 만들지 않는다.
 *   · `sellerProductItemId` 가 없는 옵션은 건드리지 않는다. 그 값이 없으면
 *     쿠팡이 «새 옵션 추가» 로 읽는다(공식) — 수정 경로에서 그 일이 일어나면 안 된다.
 *
 * 🔴 우리 «비공식» 필드(`displayCategoryPath`·`complianceFieldResults`·
 * `priceIsEstimate`)는 애초에 baseline 에 없다. 쿠팡이 저장한 적이 없기 때문이다.
 * 그러니 여기서 더할 일도 없다 — 더하면 우리가 만든 칸을 쿠팡에 흘리는 것이다.
 */
export function applyCoupangEdits(
  baseline: CoupangRegisteredProduct,
  edits: CoupangProductEdits,
): CoupangRegisteredProduct {
  const next: CoupangRegisteredProduct = { ...baseline };

  if (edits.name !== undefined) {
    next.sellerProductName = edits.name;
    /* ══════════════════════════════════════════════════════════════════════
       🔴 COUPANG-DISPLAY-NAME-03 — **노출명은 우리가 만들지 않는다.**

       Production 실측으로 확정된 계약(docs/COUPANG-DISPLAY-NAME-0{2,3}.md):

           displayProductName = brand + " " + normalize(generalProductName)
                                ↑ 쿠팡이 만든다
           키를 «보내지 않으면» 쿠팡이 다시 만든다(DN-02)
           그 입력은 sellerProductName 이 «아니라» generalProductName 이다(DN-03)

       예전에는 여기서 `displayProductName` 을 상품명으로 «덮었다». 그러면 쿠팡이
       등록 때 붙인 브랜드 접두어와 정규화가 사라지고 **다시 돌아오지 않는다**
       (실제로 Production 상품 하나에서 그렇게 잃었고, DN-02 에서 복구했다).

       🔴 `normalize()` 규칙은 «모른다»(pepe 상품에서 " - " 하나가 줄었다).
       모르는 규칙을 흉내 내면 나머지에서 조용히 틀린 이름이 나간다. 그래서
       만들지 않고 «빼서» 쿠팡이 만들게 한다 — 노출명 생성 책임을 우리가
       가져오지 않는다는 것이 이번 실측의 가장 중요한 결론이다.
    ══════════════════════════════════════════════════════════════════════ */
    next.generalProductName = edits.name;
    delete next.displayProductName;
  }

  const itemEdits = edits.items;
  if (itemEdits && Array.isArray(baseline.items)) {
    next.items = baseline.items.map((item) => {
      const key = itemKeyOf(item);
      const patch = key ? itemEdits[key] : undefined;
      if (!patch) return item;
      const nextItem: CoupangRegisteredItem = { ...item };
      if (patch.salePrice !== undefined) nextItem.salePrice = patch.salePrice;
      if (patch.maximumBuyCount !== undefined) nextItem.maximumBuyCount = patch.maximumBuyCount;
      if (patch.searchTags !== undefined) nextItem.searchTags = [...patch.searchTags];
      if (patch.notices && Array.isArray(item.notices)) {
        const overrides = patch.notices;
        nextItem.notices = (item.notices as Record<string, unknown>[]).map((n) => {
          const name = typeof n.noticeCategoryDetailName === "string" ? n.noticeCategoryDetailName : "";
          return name in overrides ? { ...n, content: overrides[name] } : n;
        });
      }
      return nextItem;
    });
  }

  return next;
}
