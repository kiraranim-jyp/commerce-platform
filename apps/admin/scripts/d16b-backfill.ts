/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D16-B backfill — 기본값이 «읽기 전용» 이다**
 *        (CPO 승인 2026-12-10 — 스크립트 작성·dry-run 까지 · **`--apply` 미승인**)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **SQL 로 계산할 수 없다** — 정규화가 JS(`computeSourceUrlKey` =
 *    `normalizeUrl` + `stripShopifyLocalePrefix`)다. 그래서 스크립트다.
 *    🔴 생성 컬럼/트리거로 SQL 에 **복제하지 않는다** — 복제하면 한쪽만 느슨해진다.
 *
 * 🔴 **키 계산을 이 파일에서 다시 만들지 않는다.** 운영과 **같은** `buildSiblingKeys`
 *    를 부른다(계약이 그 호출을 잠근다).
 *
 * ── 모드 셋 ────────────────────────────────────────────────────────────────
 *   (기본) --dry-run   읽기만 · 전수 대조 리포트 · 🟢 **DB 쓰기 0**
 *          --verify    저장된 키 == 지금 계산한 키 전건 대조 · 쓰기 0
 *          --apply     🔴 쓴다. `--i-know` 를 **같이** 주지 않으면 거부한다
 *   🔴 인자 없이 실행하면 절대 쓰지 않는다(기본값이 안전).
 *
 * ── 데이터 소스 둘 ─────────────────────────────────────────────────────────
 *   --rows <file.json>   행 배열을 파일에서 읽는다(자격증명 없이 dry-run 가능)
 *   (기본)                `getSupabaseAdmin()` — 운영 쓰기 경로와 **같은** 클라이언트
 *   🔴 CTO 로컬에는 service-role 키가 없어 두 번째 경로는 **실행되지 않는다** —
 *      그것이 이 스크립트가 운영 DB 를 건드릴 수 없다는 구조적 근거다.
 *
 * ── 멱등 · 중단 복구 ───────────────────────────────────────────────────────
 *   🟢 키는 입력의 **순수 함수** 다 ⟹ 같은 행을 몇 번 써도 같은 값이다.
 *   🟢 대상 선정이 `source_url_key is null` 이므로 **그 조건 자체가 재개 조건** 이다
 *      (진행 파일이 사라져도 안전하다 — 커서는 속도용이고 정확성용이 아니다).
 *   🔴 배치 경계에서만 쓴다 ⟹ 부분 배치가 남지 않는다.
 *   🔴 중단된 상태 자체가 안전해야 한다 ⟹ 조회 경로의 NULL 사전 검사가 그것을
 *      보장한다(`countMissingSiblingKeyRows` → UNKNOWN → BLOCKED_UNKNOWN).
 */
import { readFileSync } from "node:fs";
import { buildSiblingKeys, siblingKeysMatch, siblingKeysOfRow } from "@/app/api/snapshots/_lib/snapshot-sibling-keys";
import type { SiblingKeys } from "@/app/api/snapshots/_lib/snapshot-sibling-keys";

const BATCH = 1000;

export interface BackfillRow {
  id: string;
  source_url: string | null;
  workspace_id: string | null;
  workspace: unknown;
  source_url_key?: string | null;
  canonical_url_key?: string | null;
}

export interface GroupDiff {
  /** 현행(KEY 1 단독) 기준 형제 집합이 그대로 유지된 주체 수. */
  kept: number;
  /** 복합 키에서 **갈라진** 주체 수(= 현행 형제 중 일부가 빠진다). */
  split: number;
  /** 🔴 복합 키에서 **새로 합쳐진** 주체 수. 구조적으로 0 이어야 한다. */
  merged: number;
  /** 갈라진 주체의 상세(보고용). */
  splitDetails: { id: string; before: number; after: number; droppedIds: string[] }[];
  /** 🔴 합쳐진 주체의 상세. 하나라도 있으면 중단 사유다. */
  mergedDetails: { id: string; before: number; after: number; addedIds: string[] }[];
}

/**
 * 🔴 **전수 대조의 유일한 owner.** 「현행」은 운영 함수와 **같은 술어** 로 센다 —
 *    같은 workspace 안에서 `computeSourceUrlKey(source_url)` 가 같은 행.
 * 🟢 host 선필터와 1000 창은 모델에 넣지 않는다: D16-C 가 **형제 집합 불일치 0** 을
 *    전수로 증명했고(선필터), 실측 최대가 283/1000 이라 창이 포화하지 않는다(창).
 *    🔴 그 두 사실이 깨지면 이 모델도 같이 깨진다 — 숨기지 않고 적는다.
 */
export function compareGroupings(rows: BackfillRow[]): GroupDiff {
  const keys = new Map<string, SiblingKeys>();
  for (const row of rows) keys.set(row.id, buildSiblingKeys(row.source_url, row.workspace));

  const sameWorkspace = (a: BackfillRow, b: BackfillRow) =>
    /* 🔴 운영 규칙 그대로 — workspace 가 있으면 그 안에서만 본다. 옛 행(null)은 URL 만 본다. */
    !a.workspace_id || !b.workspace_id || a.workspace_id === b.workspace_id;

  const out: GroupDiff = { kept: 0, split: 0, merged: 0, splitDetails: [], mergedDetails: [] };
  for (const subject of rows) {
    const sk = keys.get(subject.id)!;
    if (!sk.sourceUrlKey) continue;
    const before: string[] = [];
    const after: string[] = [];
    for (const other of rows) {
      if (other.id === subject.id) continue;
      if (!sameWorkspace(subject, other)) continue;
      const ok = keys.get(other.id)!;
      if (!ok.sourceUrlKey) continue;
      if (ok.sourceUrlKey === sk.sourceUrlKey) before.push(other.id);
      if (siblingKeysMatch(sk, ok)) after.push(other.id);
    }
    const beforeSet = new Set(before);
    const afterSet = new Set(after);
    const dropped = before.filter((id) => !afterSet.has(id));
    const added = after.filter((id) => !beforeSet.has(id));
    if (added.length > 0) {
      out.merged++;
      out.mergedDetails.push({ id: subject.id, before: before.length, after: after.length, addedIds: added });
    } else if (dropped.length > 0) {
      out.split++;
      out.splitDetails.push({ id: subject.id, before: before.length, after: after.length, droppedIds: dropped });
    } else {
      out.kept++;
    }
  }
  return out;
}

/** 저장된 키 == 지금 계산한 키 인가(`--verify`). 🔴 NULL 은 «불일치가 아니라» 미계산이다. */
export function verifyRows(rows: BackfillRow[]): { checked: number; mismatch: number; missing: number; details: string[] } {
  let checked = 0;
  let mismatch = 0;
  let missing = 0;
  const details: string[] = [];
  for (const row of rows) {
    const stored = siblingKeysOfRow(row);
    const fresh = buildSiblingKeys(row.source_url, row.workspace);
    if (stored.sourceUrlKey === null) {
      missing++;
      continue;
    }
    checked++;
    if (stored.sourceUrlKey !== fresh.sourceUrlKey || stored.canonicalUrlKey !== fresh.canonicalUrlKey) {
      mismatch++;
      if (details.length < 20) details.push(row.id);
    }
  }
  return { checked, mismatch, missing, details };
}

/**
 * 🔴 CPO 완료 기준은 **그룹 축** 이다(「A 77개 유지 / B 1개 분리」). 주체 축(`GroupDiff`)
 *    과 숫자가 다르다 — B 그룹은 멤버가 4라 주체 축에서는 4로 센다. **둘 다 낸다.**
 *
 * 🔴🔴 **`siblingKeysMatch` 는 일반적으로 «추이적이지 않다»** — canonical 이 없는 행이
 *    섞이면 A(x) ~ B(null) ~ C(y) 인데 A ~ C 가 아니다. 그러면 「그룹」이라는 말 자체가
 *    성립하지 않는다. 🟢 현재 모집단에서는 canonical 부재가 **0** 이라 추이적이고,
 *    아래 검사가 그 전제를 **매번 확인** 한다. 🔴 깨지면 그룹 수치를 내지 않는다.
 */
export function compareGroupsByKey(rows: BackfillRow[]): {
  beforeGroups: number;
  splitGroups: number;
  keptGroups: number;
  nonTransitiveGroups: string[];
  splitGroupKeys: string[];
} {
  const keys = new Map<string, SiblingKeys>();
  for (const row of rows) keys.set(row.id, buildSiblingKeys(row.source_url, row.workspace));
  /* 🔴 운영 규칙 그대로 — workspace 가 있으면 그 안에서만 묶는다. */
  const buckets = new Map<string, BackfillRow[]>();
  for (const row of rows) {
    const k = keys.get(row.id)!;
    if (!k.sourceUrlKey) continue;
    const bucket = `${row.workspace_id ?? "(null)"}::${k.sourceUrlKey}`;
    const list = buckets.get(bucket);
    if (list) list.push(row);
    else buckets.set(bucket, [row]);
  }
  let beforeGroups = 0;
  let splitGroups = 0;
  let keptGroups = 0;
  const nonTransitiveGroups: string[] = [];
  const splitGroupKeys: string[] = [];
  for (const [bucket, members] of buckets) {
    if (members.length < 2) continue;
    beforeGroups++;
    /* 복합 키로 다시 묶는다(union-find 없이 — 멤버 수가 작다). */
    const parts: BackfillRow[][] = [];
    for (const m of members) {
      const mk = keys.get(m.id)!;
      const hit = parts.find((part) => siblingKeysMatch(keys.get(part[0].id)!, mk));
      if (hit) hit.push(m);
      else parts.push([m]);
    }
    /* 🔴🔴 추이성 확인 — **두 방향 다** 본다.
       ⒜ 같은 조각 안의 모든 쌍은 서로 match 여야 한다
       ⒝ 🔴 **다른 조각의 쌍은 match 가 아니어야 한다** — 이쪽을 빼먹으면
          A(c1) ~ B(null) ~ C(c2) 모양을 «감지하지 못한다»(계약 C-5 가 잡았다).
          B 가 조각 1 에 들어가는데 조각 2 의 C 와도 match 라 「그룹」이 성립하지 않는다. */
    let transitive = true;
    for (let i = 0; i < parts.length; i++) {
      for (const a of parts[i]) {
        for (const b of parts[i]) {
          if (a.id !== b.id && !siblingKeysMatch(keys.get(a.id)!, keys.get(b.id)!)) transitive = false;
        }
        for (let j = 0; j < parts.length; j++) {
          if (i === j) continue;
          for (const b of parts[j]) {
            if (siblingKeysMatch(keys.get(a.id)!, keys.get(b.id)!)) transitive = false;
          }
        }
      }
    }
    if (!transitive) nonTransitiveGroups.push(bucket);
    if (parts.length > 1) {
      splitGroups++;
      splitGroupKeys.push(bucket);
    } else {
      keptGroups++;
    }
  }
  return { beforeGroups, splitGroups, keptGroups, nonTransitiveGroups, splitGroupKeys };
}

function summarize(rows: BackfillRow[]) {
  let keyed = 0;
  let noSourceKey = 0;
  let noCanonical = 0;
  for (const row of rows) {
    const k = buildSiblingKeys(row.source_url, row.workspace);
    if (!k.sourceUrlKey) noSourceKey++;
    else keyed++;
    if (!k.canonicalUrlKey) noCanonical++;
  }
  return { total: rows.length, keyed, noSourceKey, noCanonical };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const has = (f: string) => argv.includes(f);
  const valueOf = (f: string) => {
    const i = argv.indexOf(f);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const apply = has("--apply");
  const verify = has("--verify");

  if (apply && !has("--i-know")) {
    console.error("🔴 --apply 는 --i-know 를 같이 주지 않으면 거부한다. (CPO 승인 없이 실행 금지)");
    process.exit(2);
  }

  const rowsFile = valueOf("--rows");
  let rows: BackfillRow[];
  if (rowsFile) {
    rows = JSON.parse(readFileSync(rowsFile, "utf8")) as BackfillRow[];
    console.log(`[source] 파일 ${rowsFile} — ${rows.length}행 (🟢 DB 접속 0)`);
  } else {
    /* 🔴 운영 경로. CTO 로컬에는 service-role 키가 없어 여기서 멈춘다. */
    const { getSupabaseAdmin } = await import("@/lib/supabase-admin");
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      console.error("🔴 Supabase 미설정 — 운영 경로를 쓸 수 없다. dry-run 은 --rows <file.json> 으로 한다.");
      process.exit(3);
    }
    const { data, error } = await supabase
      .from("product_snapshots")
      .select("id, source_url, workspace_id, workspace, source_url_key, canonical_url_key")
      /* 🔴 **재개 조건이자 대상 조건** 이다 — 이미 채운 행은 다시 쓰지 않는다. */
      .is("source_url_key", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(BATCH);
    if (error) {
      console.error("🔴 조회 실패:", error.message);
      process.exit(4);
    }
    rows = (data ?? []) as BackfillRow[];
    console.log(`[source] DB — ${rows.length}행 (source_url_key is null · 배치 ${BATCH})`);
  }

  if (verify) {
    const v = verifyRows(rows);
    console.log(`[verify] 대조 ${v.checked} · 불일치 ${v.mismatch} · 미계산(NULL) ${v.missing}`);
    if (v.mismatch > 0) {
      console.error("🔴 불일치가 있다 — 그 수치를 보고하고 멈춘다:", v.details.join(", "));
      process.exit(5);
    }
    return;
  }

  const s = summarize(rows);
  console.log(`[dry-run] 대상 ${s.total} · 키 계산 성공 ${s.keyed} · 실패 ${s.noSourceKey} · canonical 부재 ${s.noCanonical}`);
  const gk = compareGroupsByKey(rows);
  if (gk.nonTransitiveGroups.length > 0) {
    console.error(`🔴 비추이 그룹 ${gk.nonTransitiveGroups.length} — 「그룹」 수치를 내지 않는다:`, gk.nonTransitiveGroups.slice(0, 5).join(", "));
    process.exit(8);
  }
  console.log(`[dry-run] **그룹 축**(CPO 기준) — 현행 그룹(크기≥2) ${gk.beforeGroups} · 유지 ${gk.keptGroups} · **분리 ${gk.splitGroups}**`);
  for (const k of gk.splitGroupKeys) console.log(`  분리 그룹: ${k}`);
  const g = compareGroupings(rows);
  console.log(`[dry-run] **주체 축** — 유지 ${g.kept} · 분리 ${g.split} · **합침 ${g.merged}**`);
  for (const d of g.splitDetails) console.log(`  분리 ${d.id} : 형제 ${d.before} → ${d.after} (빠짐 ${d.droppedIds.join(",")})`);
  for (const d of g.mergedDetails) console.log(`  🔴 합침 ${d.id} : 형제 ${d.before} → ${d.after} (추가 ${d.addedIds.join(",")})`);
  if (g.merged > 0) {
    console.error("🔴 합침이 0 이 아니다 — 중복 차단이 넓어진다. 중단한다.");
    process.exit(6);
  }

  if (!apply) {
    console.log("🟢 dry-run 종료 — DB 쓰기 0. (--apply 는 CPO 승인 사안이다)");
    return;
  }
  console.error("🔴 --apply 는 이 승인 범위에서 구현하지 않았다(CPO 미승인). 쓰기 경로를 두지 않았다.");
  process.exit(7);
}

if (process.argv[1] && process.argv[1].includes("d16b-backfill")) {
  void main();
}
