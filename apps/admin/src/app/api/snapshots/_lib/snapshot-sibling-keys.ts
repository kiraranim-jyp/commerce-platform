/* 🔴 D16-B — 「같은 상품인가」 판정을 새로 만들지 않는다. 정규화 owner 는
   `computeSourceUrlKey` 하나이고 이 파일은 그 함수를 **두 입력에** 적용할 뿐이다. */
import { computeSourceUrlKey } from "./category-recommendation-cache";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D16-B — 형제 판정의 복합 키 «두 개»**
 *        (CPO 확정 2026-12-10 · D15 오차단 + D16 조회 절벽의 공통 해결)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **왜 두 개인가** — D15 실측: 같은 `source_url` 을 가진 스냅샷 78개 중
 *    **1개 그룹이 서로 다른 상품** 이었다(`source_url` = Misha&Puff 드레스 ↔
 *    `canonicalProduct.sourceUrl` = Pepe 샌들). `source_url` 단독으로는 그 둘을
 *    가를 수 없고, 가르지 못하면 **한쪽의 등록 성공이 다른 쪽을 차단** 한다.
 *
 * 🔴 **복합 키에 넣지 «않는» 것**(CPO 명시) — 상품명 · 브랜드 · 상품 코드 ·
 *    `product_id`. 반사실 실측에서 그 셋이 정상 반복 분석을 **갈라 버렸다**
 *    (브랜드 2 · 상품명 7 · `product_id` **77**). 🔴 그리고 이 키는 **상품의
 *    영구 고유 ID 가 아니다** — 「두 URL 이 일치하는가」만 본다.
 *
 * 🔴 **`findSiblingChannelConnections` 의 `product_id` 연결 복구는 불변** 이다 —
 *    그것은 「연결이 끊긴 등록을 사람이 되잇는」 다른 축이다.
 *
 * ── 폴백 ───────────────────────────────────────────────────────────────────
 * canonical URL 이 **없거나 못 읽히면** KEY 2 는 `null` 이고 **KEY 1 단독** 으로
 * 판정한다(= 현행 동작). 🔴 비대칭 쌍(한쪽만 canonical 보유)은 **묶는다** —
 * 가르면 「모르는 것을 다른 상품이라 단정」하는 것이고, 그 방향은 **중복 등록을
 * 여는** 쪽이다. 아래 `siblingKeysMatch` 가 그 규칙의 유일한 owner 다.
 *
 * 🟢 **구조적 보장** — 아래 함수는 KEY 1 이 같을 때만 true 를 낼 수 있다 ⟹
 *    복합 키 그룹은 현행(KEY 1 단독) 그룹의 **부분집합** 이다 ⟹ 🟢 **새로 합쳐지는
 *    그룹이 생길 수 없다**(「합침 0」이 측정 결과가 아니라 **정의** 다).
 */
export interface SiblingKeys {
  /** `computeSourceUrlKey(product_snapshots.source_url)` — 빈 값은 `null` 이다. */
  sourceUrlKey: string | null;
  /** `computeSourceUrlKey(workspace.canonicalProduct.sourceUrl)` — 없으면 `null`. */
  canonicalUrlKey: string | null;
}

/** 🔴 빈 문자열을 키로 쓰지 않는다 — `computeSourceUrlKey("")` 는 `""` 를 돌려주고,
 *  그것을 키로 두면 「URL 이 없는 행들」이 서로 형제가 된다. */
function toKey(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const key = computeSourceUrlKey(trimmed);
  return key ? key : null;
}

/**
 * `workspace.canonicalProduct.sourceUrl` 을 읽는다.
 *
 * 🔴 **`ProvenanceField` 가 아니라 평문 문자열이다**(DB 전수 확인 2026-12-10:
 *    678행 중 677행이 `source_url` 과 동일한 평문). 🔴 `->>'value'` 로 읽으면
 *    **전건 null** 이 되고 그러면 KEY 2 가 영구히 폴백이 된다(실제로 한 번 틀렸다).
 * 🔴 객체가 와도 추측해서 파고들지 않는다 — 문자열이 아니면 `null` 이다.
 */
export function canonicalSourceUrlOf(workspace: unknown): string | null {
  if (!workspace || typeof workspace !== "object") return null;
  const canonical = (workspace as { canonicalProduct?: unknown }).canonicalProduct;
  if (!canonical || typeof canonical !== "object") return null;
  const raw = (canonical as { sourceUrl?: unknown }).sourceUrl;
  return typeof raw === "string" ? raw : null;
}

/** 저장·조회 양쪽이 쓰는 **단일** 키 생성기. 🔴 호출부에서 키를 손으로 만들지 않는다. */
export function buildSiblingKeys(
  sourceUrl: string | null | undefined,
  workspace: unknown,
): SiblingKeys {
  return {
    sourceUrlKey: toKey(sourceUrl),
    canonicalUrlKey: toKey(canonicalSourceUrlOf(workspace)),
  };
}

/** 저장된 행에서 키를 읽는다(계산하지 않는다) — 조회 경로가 쓰는 모양. */
export function siblingKeysOfRow(row: {
  source_url_key?: string | null;
  canonical_url_key?: string | null;
}): SiblingKeys {
  const s =
    typeof row.source_url_key === "string" && row.source_url_key ? row.source_url_key : null;
  const c =
    typeof row.canonical_url_key === "string" && row.canonical_url_key
      ? row.canonical_url_key
      : null;
  return { sourceUrlKey: s, canonicalUrlKey: c };
}

/**
 * 두 행이 **같은 상품인가**. 🔴 이 파일의 유일한 판정 지점이다.
 *
 * ```
 * KEY 1 둘 중 하나라도 없다            → false  (모르는 것을 형제로 만들지 않는다)
 * KEY 1 이 다르다                      → false
 * KEY 2 가 «둘 다» 있고 다르다          → **false**  ← D15 B 사례가 갈리는 유일한 자리
 * 그 밖(비대칭 · 둘 다 없음)            → true   (묶는다 = 현행 동작)
 * ```
 */
export function siblingKeysMatch(a: SiblingKeys, b: SiblingKeys): boolean {
  if (!a.sourceUrlKey || !b.sourceUrlKey) return false;
  if (a.sourceUrlKey !== b.sourceUrlKey) return false;
  if (a.canonicalUrlKey && b.canonicalUrlKey) return a.canonicalUrlKey === b.canonicalUrlKey;
  return true;
}

/** DB 컬럼 이름으로 바꿔 쓰기 문장에 넣는 모양. 🔴 두 칸은 **항상 같이** 간다 —
 *  한 칸만 쓰면 「부분 기록」이 되고 조회가 조용히 틀려진다. */
export function siblingKeyColumns(keys: SiblingKeys): {
  source_url_key: string | null;
  canonical_url_key: string | null;
} {
  return { source_url_key: keys.sourceUrlKey, canonical_url_key: keys.canonicalUrlKey };
}
