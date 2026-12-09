/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 **D16-B — 복합 키(`source_url_key` + `canonical_url_key`) 계약**
 *        (CPO 승인 2026-12-10 · 격리 구현·테스트까지 · **S5 조회 전환 미승인**)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * CPO 필수 검증 여덟을 이 파일이 덮는다:
 *   ① A 사례 그룹 유지        ② B 사례 분리        ③ dry-run 분리 1 · 합침 0
 *   ④ 네 write 경로 원자성    ⑤ W3 3층 폴백 실동작  ⑥ NULL 한 건 → UNKNOWN
 *   ⑦ 한도 1000 · D16-C 선필터 · 기존 UNKNOWN 유지
 *   ⑧ product_id 연결 · 카테고리 캐시 · AI Search · 판정 기준 불변
 *
 * 🔴 ④⑦⑧ 은 **소스 앵커** 다 — 행동 테스트가 「그 줄이 있는가」를 못 보기 때문이다
 *    (WU-110 교훈: 판정 함수를 직접 부르면 배선이 끊겨도 통과한다).
 * 🔴 소스 검사는 **주석을 벗기고** 한다(이 저장소에서 여덟 번 걸린 함정).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeSourceUrlKey } from "../category-recommendation-cache";
import {
  buildSiblingKeys,
  canonicalSourceUrlOf,
  siblingKeyColumns,
  siblingKeysMatch,
  siblingKeysOfRow,
} from "../snapshot-sibling-keys";
import type { SiblingKeys } from "../snapshot-sibling-keys";
import { compareGroupings, compareGroupsByKey } from "../../../../../../scripts/d16b-backfill";
import type { BackfillRow } from "../../../../../../scripts/d16b-backfill";

/* ── 소스 읽기 (주석 제거) ─────────────────────────────────────────────────── */
const LIB = path.resolve(__dirname, "..");
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end < 0 ? src.length : end + 2;
      continue;
    }
    if (src[i] === "/" && src[i + 1] === "/") {
      const end = src.indexOf("\n", i);
      i = end < 0 ? src.length : end;
      continue;
    }
    out += src[i];
    i++;
  }
  return out;
}
const SNAPSHOT_SRC = stripComments(readFileSync(path.join(LIB, "snapshot.ts"), "utf8"));
const ATTEMPTS_SRC = stripComments(readFileSync(path.join(LIB, "attempts-summary.ts"), "utf8"));
const KEYS_SRC = stripComments(readFileSync(path.join(LIB, "snapshot-sibling-keys.ts"), "utf8"));

/* ── 실제 D15 B 사례의 두 URL (DB 실측 2026-12-10) ─────────────────────────── */
const B_SOURCE_URL =
  "https://www.junioredition.com/collections/misha-and-puff-sale/products/voyage-dress-in-bright-sky-blossom-plaid-by-misha-puff";
const B_CANON_DRESS = B_SOURCE_URL;
const B_CANON_SANDAL = "https://www.junioredition.com/products/t-bar-sandals-in-cuoio-by-pepe-shoes";

const ws = (canonicalSourceUrl: string | null) => ({
  canonicalProduct: canonicalSourceUrl === null ? {} : { sourceUrl: canonicalSourceUrl },
});
const row = (id: string, sourceUrl: string, canon: string | null, workspaceId = "WS"): BackfillRow => ({
  id,
  source_url: sourceUrl,
  workspace_id: workspaceId,
  workspace: ws(canon),
});

/* ════════════════════════════════════════════════════════════════════════════
   ① 키 생성 — 정규화 owner 를 재사용한다
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ① 키 생성", () => {
  it("A-1 두 키가 computeSourceUrlKey 와 «글자 그대로» 같다 (owner 재사용)", () => {
    const u = "https://A.Example.com/en-kr/products/x?utm_source=z";
    const c = "https://a.example.com/products/y";
    const k = buildSiblingKeys(u, ws(c));
    expect(k.sourceUrlKey).toBe(computeSourceUrlKey(u));
    expect(k.canonicalUrlKey).toBe(computeSourceUrlKey(c));
  });

  it("A-2 빈 값·공백은 키가 아니라 null 이다 (「URL 없는 행들」이 형제가 되면 안 된다)", () => {
    for (const bad of ["", "   ", null, undefined]) {
      expect(buildSiblingKeys(bad, ws(null)).sourceUrlKey).toBeNull();
    }
    expect(buildSiblingKeys("https://a.com/products/x", ws("")).canonicalUrlKey).toBeNull();
    expect(buildSiblingKeys("https://a.com/products/x", ws("  ")).canonicalUrlKey).toBeNull();
  });

  it("A-3 canonical 은 «평문 문자열» 만 받는다 — ProvenanceField 모양은 null", () => {
    /* 🔴 실측: 678/678 이 평문 string 이다. `{value}` 로 읽으면 전건 null 이 되는
       그 오류를 이 계약이 양방향으로 잠근다. */
    expect(canonicalSourceUrlOf({ canonicalProduct: { sourceUrl: "https://a.com/products/x" } })).toBe(
      "https://a.com/products/x",
    );
    expect(canonicalSourceUrlOf({ canonicalProduct: { sourceUrl: { value: "https://a.com/products/x" } } })).toBeNull();
    expect(canonicalSourceUrlOf({ canonicalProduct: {} })).toBeNull();
    expect(canonicalSourceUrlOf({})).toBeNull();
    expect(canonicalSourceUrlOf(null)).toBeNull();
    expect(canonicalSourceUrlOf("https://a.com")).toBeNull();
  });

  it("A-4 로케일·쿼리·대소문자를 정규화가 흡수한다 (새 규칙 0)", () => {
    const base = buildSiblingKeys("https://a.com/products/x", ws(null)).sourceUrlKey;
    expect(buildSiblingKeys("https://a.com/en-kr/products/x", ws(null)).sourceUrlKey).toBe(base);
    expect(buildSiblingKeys("https://A.COM/products/x?utm_source=q", ws(null)).sourceUrlKey).toBe(base);
  });

  it("A-5 실제 B 사례 — KEY 1 은 같고 KEY 2 는 다르다", () => {
    const dress = buildSiblingKeys(B_SOURCE_URL, ws(B_CANON_DRESS));
    const sandal = buildSiblingKeys(B_SOURCE_URL, ws(B_CANON_SANDAL));
    expect(sandal.sourceUrlKey).toBe(dress.sourceUrlKey);
    expect(sandal.canonicalUrlKey).not.toBe(dress.canonicalUrlKey);
  });

  it("A-6 DB 컬럼 모양은 두 칸이 «항상 같이» 나온다", () => {
    const cols = siblingKeyColumns(buildSiblingKeys("https://a.com/products/x", ws(null)));
    expect(Object.keys(cols).sort()).toEqual(["canonical_url_key", "source_url_key"]);
  });

  it("A-7 저장된 행에서 읽을 때 빈 문자열은 null 로 읽는다", () => {
    expect(siblingKeysOfRow({ source_url_key: "", canonical_url_key: "" })).toEqual({
      sourceUrlKey: null,
      canonicalUrlKey: null,
    });
    expect(siblingKeysOfRow({})).toEqual({ sourceUrlKey: null, canonicalUrlKey: null });
  });

  it("A-8 🔴 상품명·브랜드·상품코드·product_id 를 키에 넣지 않는다 (CPO 명시)", () => {
    for (const forbidden of ["title", "brand", "productCode", "product_id", "productId"]) {
      expect(KEYS_SRC).not.toContain(forbidden);
    }
  });
});

/* ════════════════════════════════════════════════════════════════════════════
   ② 판정 — `siblingKeysMatch` 가 유일한 자리다
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ② 판정", () => {
  const K = (s: string | null, c: string | null): SiblingKeys => ({ sourceUrlKey: s, canonicalUrlKey: c });

  it("B-1 네 분기", () => {
    expect(siblingKeysMatch(K("k", "c"), K("k", "c"))).toBe(true); /* 둘 다 같다 */
    expect(siblingKeysMatch(K("k", "c"), K("k", "d"))).toBe(false); /* KEY2 충돌 → 가른다 */
    expect(siblingKeysMatch(K("k", "c"), K("k", null))).toBe(true); /* 비대칭 → 묶는다 */
    expect(siblingKeysMatch(K("k", null), K("k", null))).toBe(true); /* 둘 다 없음 → 묶는다 */
    expect(siblingKeysMatch(K("k", "c"), K("j", "c"))).toBe(false); /* KEY1 다르다 */
    expect(siblingKeysMatch(K(null, "c"), K("k", "c"))).toBe(false); /* KEY1 없음 */
    expect(siblingKeysMatch(K("k", "c"), K(null, "c"))).toBe(false);
  });

  it("B-2 🟢 구조적 보장 — match 면 KEY 1 이 반드시 같다 (조합 전수)", () => {
    const keys = [null, "k1", "k2"];
    const canons = [null, "c1", "c2"];
    let checked = 0;
    for (const s1 of keys)
      for (const c1 of canons)
        for (const s2 of keys)
          for (const c2 of canons) {
            checked++;
            if (siblingKeysMatch(K(s1, c1), K(s2, c2))) {
              expect(s1).toBe(s2);
              expect(s1).not.toBeNull();
            }
          }
    expect(checked).toBe(81);
  });

  it("B-3 🟢 대칭이다 (a~b 면 b~a) — 조합 전수", () => {
    const keys = [null, "k1", "k2"];
    const canons = [null, "c1", "c2"];
    for (const s1 of keys)
      for (const c1 of canons)
        for (const s2 of keys)
          for (const c2 of canons)
            expect(siblingKeysMatch(K(s1, c1), K(s2, c2))).toBe(siblingKeysMatch(K(s2, c2), K(s1, c1)));
  });

  it("B-4 🔴 비추이 모양이 «실재한다» — canonical 부재가 섞이면 그룹이 성립하지 않는다", () => {
    /* 🔴 그래서 backfill 이 그룹 수치를 내기 «전에» 추이성을 검사한다(아래 C-4). */
    expect(siblingKeysMatch(K("k", "c1"), K("k", null))).toBe(true);
    expect(siblingKeysMatch(K("k", null), K("k", "c2"))).toBe(true);
    expect(siblingKeysMatch(K("k", "c1"), K("k", "c2"))).toBe(false);
  });
});

/* ════════════════════════════════════════════════════════════════════════════
   ③ 전수 대조 — A 유지 / B 분리 / 합침 0
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ③ 전수 대조", () => {
  it("C-1 ① A 사례 — 같은 상품을 반복 분석한 그룹은 «유지» 된다", () => {
    const rows = [
      row("a1", "https://a.com/products/x", "https://a.com/products/x"),
      row("a2", "https://a.com/en-kr/products/x", "https://a.com/products/x"),
      row("a3", "https://a.com/products/x?utm_source=q", "https://a.com/products/x"),
    ];
    const g = compareGroupsByKey(rows);
    expect(g.beforeGroups).toBe(1);
    expect(g.keptGroups).toBe(1);
    expect(g.splitGroups).toBe(0);
    expect(compareGroupings(rows).merged).toBe(0);
    expect(compareGroupings(rows).split).toBe(0);
  });

  it("C-2 ② B 사례 — 오염된 한 행만 갈라지고 «분리 1 그룹» 이다", () => {
    const rows = [
      row("b1", B_SOURCE_URL, B_CANON_DRESS),
      row("b2", B_SOURCE_URL, B_CANON_DRESS),
      row("bad", B_SOURCE_URL, B_CANON_SANDAL),
    ];
    const g = compareGroupsByKey(rows);
    expect(g.beforeGroups).toBe(1);
    expect(g.splitGroups).toBe(1);
    expect(g.keptGroups).toBe(0);
    const s = compareGroupings(rows);
    expect(s.merged).toBe(0);
    expect(s.split).toBe(3); /* 🔴 주체 축은 3 — 그룹 축 1 과 숫자가 다르다 */
    expect(s.splitDetails.find((d) => d.id === "bad")?.after).toBe(0);
  });

  it("C-3 ③ 🟢 합침은 구조적으로 0 — 무작위 모양 전수에서도 0", () => {
    const urls = ["https://a.com/products/x", "https://a.com/products/y", "https://b.com/products/x"];
    const canons: (string | null)[] = [null, "https://a.com/products/x", "https://b.com/products/z"];
    const rows: BackfillRow[] = [];
    let n = 0;
    for (const u of urls) for (const c of canons) rows.push(row(`r${n++}`, u, c));
    expect(rows).toHaveLength(9);
    expect(compareGroupings(rows).merged).toBe(0);
  });

  it("C-4 🔴 workspace 가 다르면 형제가 아니다 (남의 등록 이력으로 막지 않는다)", () => {
    const rows = [
      row("w1", "https://a.com/products/x", "https://a.com/products/x", "WS-A"),
      row("w2", "https://a.com/products/x", "https://a.com/products/x", "WS-B"),
    ];
    expect(compareGroupsByKey(rows).beforeGroups).toBe(0);
    expect(compareGroupings(rows).kept).toBe(2);
  });

  it("C-5 🔴 비추이 그룹을 «감지한다» — 감지 못 하면 그룹 수치가 거짓이 된다", () => {
    const rows = [
      row("t1", "https://a.com/products/x", "https://a.com/products/c1"),
      row("t2", "https://a.com/products/x", null),
      row("t3", "https://a.com/products/x", "https://a.com/products/c2"),
    ];
    expect(compareGroupsByKey(rows).nonTransitiveGroups.length).toBeGreaterThan(0);
  });
});

/* ════════════════════════════════════════════════════════════════════════════
   ④ write 경로 원자성 — 소스 앵커
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ④ write 원자성", () => {
  it("D-1 키 생성기는 하나다 — snapshot.ts 가 computeSourceUrlKey 를 «직접» 부르지 않는다", () => {
    expect(SNAPSHOT_SRC).toContain("buildSiblingKeys");
    expect(SNAPSHOT_SRC).toContain("siblingKeyColumns");
    expect(SNAPSHOT_SRC).not.toContain("computeSourceUrlKey");
  });

  it("D-2 네 경로가 전부 키를 «같은 문장» 에 싣는다 — 키만 쓰는 별도 문장이 없다", () => {
    /* 🔴 `.update({ source_url_key` 나 `.update({ canonical_url_key` 로 시작하는
       문장이 있으면 키를 따라 쓰는 두 번째 문장이 생긴 것이다 — 부분 기록의 자리. */
    expect(SNAPSHOT_SRC).not.toContain(".update({ source_url_key");
    expect(SNAPSHOT_SRC).not.toContain(".update({ canonical_url_key");
    expect(SNAPSHOT_SRC).not.toContain(".insert({ source_url_key");
    /* W1 · W2 · W4 각각 키 객체를 전개한다 */
    expect(SNAPSHOT_SRC).toContain("runUpdate(updateKeys)");
    expect(SNAPSHOT_SRC).toContain("...insertKeys,");
    expect(SNAPSHOT_SRC).toContain("...dupKeys");
  });

  it("D-3 🔴 W4(duplicate)는 원본의 «저장된 키» 를 복제하지 않는다", () => {
    expect(SNAPSHOT_SRC).not.toContain("source.source_url_key");
    expect(SNAPSHOT_SRC).not.toContain("source.canonical_url_key");
    expect(SNAPSHOT_SRC).toContain("buildSiblingKeys(source.source_url, source.workspace)");
  });

  it("D-4 🔴 saveSnapshotSearchRun 은 canonicalProduct 를 쓰지 않는다 (키가 낡지 않는 근거)", () => {
    const at = SNAPSHOT_SRC.indexOf("export async function saveSnapshotSearchRun");
    expect(at).toBeGreaterThan(0);
    const body = SNAPSHOT_SRC.slice(at);
    expect(body).not.toContain("canonicalProduct");
    /* 🟢 그 함수는 읽은 값을 전개하고 searchRun 한 칸만 덮는다 */
    expect(body).toContain("...current, searchRun");
  });

  it("D-5 W1 의 canonical 키는 «실제로 쓰는» workspace 에서 뽑는다", () => {
    expect(SNAPSHOT_SRC).toContain("buildSiblingKeys(input.sourceUrl, workspaceToWrite)");
  });

  it("D-6 바닥 층(L3)의 필드 집합은 `row` 그대로다 — 키를 넣지 않는다", () => {
    expect(SNAPSHOT_SRC).toContain("insertOnce(row)");
    expect(SNAPSHOT_SRC).not.toContain("insertOnce({ ...row, ...insertKeys })");
  });
});

/* ════════════════════════════════════════════════════════════════════════════
   ⑦⑧ 불변 — 소스 앵커
   ════════════════════════════════════════════════════════════════════════════ */
describe("D16-B ⑦⑧ 불변", () => {
  it("G-1 🔴 복합 키 조회는 «배선하지 않았다» — 운영 호출부가 부르지 않는다", () => {
    const libFiles = ["attempts-summary.ts", "snapshot.ts"];
    for (const f of libFiles) {
      const src = stripComments(readFileSync(path.join(LIB, f), "utf8"));
      const calls = src.split("resolveSameSourceSnapshotIdsByCompositeKey(").length - 1;
      /* 선언부(`export async function …(`)만 1회 등장해야 한다 */
      expect(calls).toBeLessThanOrEqual(1);
    }
    expect(ATTEMPTS_SRC).toContain("export async function resolveSameSourceSnapshotIdsByCompositeKey(");
  });

  it("G-2 운영 경로(`resolveSameSourceSnapshotIds`)의 규약이 그대로다", () => {
    expect(ATTEMPTS_SRC).toContain("const SOURCE_SCAN_LIMIT = 1000");
    expect(ATTEMPTS_SRC).toContain("rows.length >= SOURCE_SCAN_LIMIT");
    /* 🔴 D16-C 선필터 유지 */
    expect(ATTEMPTS_SRC).toContain("sourceUrlHostFilter(sourceUrl)");
    expect(ATTEMPTS_SRC).toContain('query.ilike("source_url", "%" + hostFilter + "%")');
    /* 🔴 운영 경로의 최종 비교는 여전히 source_url 정규화다(복합 키로 바꾸지 않았다) */
    expect(ATTEMPTS_SRC).toContain("computeSourceUrlKey(row.source_url) === key");
  });

  it("G-3 복합 키 경로도 한도 1000 과 포화 UNKNOWN 규약을 그대로 쓴다", () => {
    const at = ATTEMPTS_SRC.indexOf("export async function resolveSameSourceSnapshotIdsByCompositeKey(");
    const body = ATTEMPTS_SRC.slice(at);
    expect(body).toContain(".limit(SOURCE_SCAN_LIMIT)");
    expect(body).toContain("rows.length >= SOURCE_SCAN_LIMIT");
    expect(body).toContain("countMissingSiblingKeyRows");
    /* 🔴 그 경로는 host 선필터가 «필요 없다» — 정확 일치가 더 좁다 */
    expect(body).not.toContain("sourceUrlHostFilter");
  });

  it("G-4 🔴 product_id 연결 복구·카테고리 캐시·판정 기준을 건드리지 않았다", () => {
    expect(ATTEMPTS_SRC).not.toContain("findSiblingChannelConnections");
    /* 복합 키에 product_id 를 쓰지 않는다 */
    const at = ATTEMPTS_SRC.indexOf("export async function resolveSameSourceSnapshotIdsByCompositeKey(");
    expect(ATTEMPTS_SRC.slice(at)).not.toContain("product_id");
  });

  it("G-5 migration 085 초안이 NOT NULL·DEFAULT·UNIQUE·트리거를 걸지 않는다", () => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../../../../../../../packages/database/prisma/migrations_manual/085_snapshot_sibling_keys.sql"),
      "utf8",
    );
    const body = sql
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(body).toContain("add column if not exists source_url_key text");
    expect(body).toContain("add column if not exists canonical_url_key text");
    expect(body.toLowerCase()).not.toContain("not null");
    expect(body.toLowerCase()).not.toContain("default");
    expect(body.toLowerCase()).not.toContain("unique");
    expect(body.toLowerCase()).not.toContain("create trigger");
    expect(body.toLowerCase()).not.toContain("generated always");
  });

  it("G-6 backfill 기본값이 «읽기 전용» 이다 — --apply 는 --i-know 없이 거부된다", () => {
    const src = stripComments(
      readFileSync(path.resolve(__dirname, "../../../../../../scripts/d16b-backfill.ts"), "utf8"),
    );
    expect(src).toContain('has("--i-know")');
    expect(src).toContain('.is("source_url_key", null)');
    /* 🔴 쓰기 문장이 아예 없다(이 승인 범위에서 구현하지 않았다) */
    expect(src).not.toContain(".update(");
    expect(src).not.toContain(".upsert(");
  });

  it("G-7 🔴 스크립트가 «import 만으로» 실행되지 않는다 (테스트가 DB 를 찌르지 않는 근거)", () => {
    /* 🔴 이 가드가 풀리면 계약 파일이 이 모듈을 import 하는 순간 `main()` 이 돌고
       `getSupabaseAdmin()` 까지 간다 ⟹ 회귀가 운영 DB 를 찌르게 된다. */
    const src = stripComments(
      readFileSync(path.resolve(__dirname, "../../../../../../scripts/d16b-backfill.ts"), "utf8"),
    );
    expect(src).toContain('process.argv[1].includes("d16b-backfill")');
    expect(src).toContain("void main()");
    /* 🔴 조건 없이 부르는 모양이 없어야 한다 */
    expect(src).not.toContain("\r\nvoid main();");
    expect(src).not.toContain("\nawait main();");
  });
});
