import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { backfillCanonicalProduct, buildProductIdentityDna } from "@commerce/shared";
import { getSnapshot, getSnapshotRaw } from "../../../snapshots/_lib/snapshot";
import { isReadonlyVerify } from "@/lib/readonly-verify";
import {
  isHumanVerdict,
  listCandidateReviews,
  saveHumanVerdict,
  type CandidateContextInput,
  type ReviewSource,
} from "../../_lib/candidate-review";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * WU-131 — **후보 검토 이력 / 셀러 판단** API
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **판정을 하지 않는다.** MI 산출(`system_*`)은 읽어서 그대로 돌려주고,
 *    사람 판단(`human_verdict`)만 쓴다. 둘은 서로 덮지 않는다.
 * 🔴 가격은 **표시용** 으로만 실린다 — 집계·판정·alert 에 들어가지 않는다(§13).
 * 🔴 인증·소유권은 기존 경로와 **같은 함수** 를 쓴다(`requireUser` + `getSnapshot`) —
 *    새 보안 규칙을 만들지 않는다.
 */

/**
 * 🔴🔴 **원상품 축이 둘인 이유.** 과거 Human GT 중에는 원상품 snapshot 이 **없던** 것이
 *    있다(WU-131 §2 — B226AC010 21건). 그 행들은 `origin_code` 로만 매달려 있으므로,
 *    지금 열린 스냅샷의 **품번** 을 같이 넘겨야 그 이력이 화면에 올라온다.
 * 🟢 품번은 **새로 계산하지 않는다** — 운영 `buildProductIdentityDna` 가 낸 값을 읽는다.
 */
/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔴🔴🔴 WU-154 STEP 4 — **칸이 «없는» 스냅샷에서 이 함수가 던지면 저장과 복원이
 *    «동시에» 죽는다.** 그래서 여기만 막는다.
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 재현 가능한 근거(추정이 아니다):
 * ```
 * IPES-D §2 실측(2026-11-06) — 운영 스냅샷 **619건 중 `modelName` 키가 아예 없는
 *   것 44건** ⟹ `product.modelName.value` 가 TypeError 로 던져
 *   `buildProductIdentityDna` 자체가 실패했다(그 44건은 후보 발견이 0 이었다).
 *   🟢 그 칸은 optional 접근으로 고쳐졌다 — 🔴 그러나 **남은 칸이 있다**:
 *     backfill 이 메우지 «않는» `brand` · `color` · `title`,
 *     그리고 `backfillCanonicalProduct` 자신이 읽는 `raw.price.value`.
 * ```
 * 🔴 이 route 의 GET/POST 는 **둘 다** 이 함수를 먼저 부른다 ⟹ 던지면
 *    ⒜ 📚 이력 복원이 죽고 ⒝ 셀러 판정 **저장도** 죽는다(같은 500).
 *
 * 🔴🔴 **하는 일과 하지 않는 일을 가른다**:
 * ```
 * ✅ 스냅샷이 없으면 그대로 `null` → 404 (**동작 불변**)
 * ✅ 해석에 성공하면 **한 글자도 바뀌지 않는다**(같은 owner · 같은 대문자화)
 * ✅ 해석이 던지면 `originCode: null` = **「모른다」** 로 두고 경로를 살린다
 * 🔴 오류를 **조용히 삼키지 않는다** — 스냅샷 id 와 메시지를 로그에 남긴다
 * 🔴 **다른 원상품으로 대체하지 않는다** — DB `sku` 칸을 폴백으로 끌어오지 않는다
 *    (그것이 CPO 가 두 번 정정한 「DB `sku` ≠ 운영 `brandModelCode`」 혼용이다)
 * 🔴 식별 정책을 바꾸지 않는다 — `buildProductIdentityDna` 는 **그대로** 다
 *    (그 함수를 optional 로 바꾸면 44건류 스냅샷의 **후보 발견 산출** 이 함께 바뀐다 ⟹
 *     이 WU 의 범위가 아니다 · CPO 금지)
 * ```
 * 🔴 **대가를 적는다** — `originCode` 가 `null` 이면 아래 조회가 **snapshot 축만** 쓴다
 *    ⟹ `origin_code` 로만 매달린 과거 GT 이력은 그 스냅샷에서 **보이지 않는다**.
 *    🟢 그래도 「화면이 통째로 500」보다 낫고, **저장은 정상 동작** 한다.
 */
async function resolveOrigin(snapshotId: string, workspaceId: string, readonly = false) {
  /** 🔵 READONLY-VERIFY-02 — 검증 모드는 열람 시각을 갱신하지 않는 같은 조회(getSnapshotRaw)를 쓴다. */
  const snapshot = readonly ? await getSnapshotRaw(snapshotId, workspaceId) : await getSnapshot(snapshotId, workspaceId);
  if (!snapshot) return null;
  try {
    const product = backfillCanonicalProduct(snapshot.workspace.canonicalProduct);
    const dna = buildProductIdentityDna(product);
    /** 🔴 대문자로 맞춘다 — fixture 의 GT 는 `B226AC009` 처럼 대문자이고 URL 은 소문자다. */
    return { originCode: dna.brandModelCode ? dna.brandModelCode.toUpperCase() : null };
  } catch (error) {
    console.warn(
      `[candidate-review] 원상품 품번 해석 실패(snapshot=${snapshotId}):`,
      error instanceof Error ? error.message : String(error),
    );
    return { originCode: null };
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ snapshotId: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { snapshotId } = await params;

  const origin = await resolveOrigin(snapshotId, auth.user.workspaceId, isReadonlyVerify(request));
  if (!origin) {
    return NextResponse.json({ ok: false, error: "스냅샷을 찾을 수 없습니다." }, { status: 404 });
  }

  const reviews = await listCandidateReviews({
    snapshotId,
    originCode: origin.originCode,
    workspaceId: auth.user.workspaceId,
  });
  /**
   * 🟢 「판단이 있는 것」과 「본 적만 있는 것」을 **가른다** — 화면이 두 구역을 그린다.
   * 🔴 개수를 합치지 않는다. 합치면 「검토 이력 N건」이 거짓이 된다.
   */
  return NextResponse.json({
    ok: true,
    originCode: origin.originCode,
    reviews,
    reviewedCount: reviews.filter((r) => r.humanVerdict != null).length,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ snapshotId: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { snapshotId } = await params;

  /**
   * 🔵 D3 — **타입을 믿지 않고 하나씩 검사한다.** 클라이언트가 보낸 값이고,
   *    DB 에 그대로 들어가는 칸이라 모양이 틀리면 조용히 거짓 데이터가 된다.
   * 🔴 모르는 칸은 **넘기지 않는다**(`undefined`) — `null` 로 덮어쓰지 않기 위해서다.
   */
  const sanitizeCandidateContext = (raw: unknown): CandidateContextInput | undefined => {
    if (!raw || typeof raw !== "object") return undefined;
    const c = raw as Record<string, unknown>;
    const str = (k: string) => (typeof c[k] === "string" && c[k] ? (c[k] as string) : undefined);
    const num = (k: string) => (typeof c[k] === "number" && Number.isFinite(c[k]) ? (c[k] as number) : undefined);
    const arr = (k: string) =>
      Array.isArray(c[k]) ? (c[k] as unknown[]).filter((v): v is string => typeof v === "string") : undefined;
    const out: CandidateContextInput = {
      domain: str("domain"),
      title: str("title"),
      market: str("market"),
      imageUrl: str("imageUrl"),
      priceAmount: num("priceAmount"),
      priceCurrency: str("priceCurrency"),
      priceStatus: str("priceStatus"),
      systemVerdict: str("systemVerdict"),
      matchTruth: str("matchTruth"),
      priceTier: str("priceTier"),
      blockers: arr("blockers"),
      matchReasons: arr("matchReasons"),
    };
    return Object.values(out).some((v) => v !== undefined) ? out : undefined;
  };

  const body = (await request.json().catch(() => null)) as
    | {
        candidateUrl?: unknown;
        humanVerdict?: unknown;
        humanNote?: unknown;
        source?: unknown;
        /**
         * 🔵🔵 D3(STAGE 2) — **후보 맥락.** 🔴 국내 후보는 seen 행이 없어(079 `source`
         *    CHECK) 사람이 누르면 **맨몸 행** 이 생겼다 ⟹ 재진입에서 판단 근거가 사라졌다.
         * 🔴 **선택 인자다** — 없으면 오늘 동작 그대로.
         */
        candidate?: unknown;
      }
    | null;

  const candidateUrl = typeof body?.candidateUrl === "string" ? body.candidateUrl.trim() : "";
  if (!candidateUrl) {
    return NextResponse.json({ ok: false, error: "candidateUrl이 필요합니다." }, { status: 400 });
  }
  /** 🔴 네 상태 **밖** 의 값을 저장하지 않는다 — DB check 가 막기 «전» 에 여기서 막는다. */
  if (!isHumanVerdict(body?.humanVerdict)) {
    return NextResponse.json(
      { ok: false, error: "humanVerdict는 SAME/SIMILAR/DIFFERENT/UNDECIDED 중 하나여야 합니다." },
      { status: 400 },
    );
  }

  const origin = await resolveOrigin(snapshotId, auth.user.workspaceId);
  if (!origin) {
    return NextResponse.json({ ok: false, error: "스냅샷을 찾을 수 없습니다." }, { status: 404 });
  }

  const saved = await saveHumanVerdict({
    snapshotId,
    originCode: origin.originCode,
    workspaceId: auth.user.workspaceId,
    candidateUrl,
    humanVerdict: body.humanVerdict,
    humanNote: typeof body?.humanNote === "string" ? body.humanNote : null,
    source: typeof body?.source === "string" ? (body.source as ReviewSource) : undefined,
    /**
     * 🔵 D3 — **검증한 값만** 내려보낸다. 🔴 지어내지 않는다(모르는 칸은 넘기지 않는다).
     * 🔴 `source` 는 여기서도 **바꾸지 않는다** — 위장 금지(D4 는 CPO 사안).
     */
    candidate: sanitizeCandidateContext(body?.candidate),
  });
  if (!saved) {
    return NextResponse.json({ ok: false, error: "판단을 저장하지 못했습니다." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, review: saved });
}
