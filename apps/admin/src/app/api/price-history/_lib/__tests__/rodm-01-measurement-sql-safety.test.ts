import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * 🔵🔵🔵 RODM-01 — **측정 SQL 이 읽기 전용이고 원문을 내지 않는다**(계약)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 `docs/rodm-01-domestic-measurement.sql` 은 **아직 실행되지 않았다.**
 *    운영 DB 접속 0 · SELECT 실행 0. 이 파일은 그 **초안의 안전 성질** 만 잠근다.
 * 🔴 **왜 필요한가** — 그 SQL 은 승인 뒤 운영 DB 에 그대로 붙여 돌릴 문서다.
 *    나중에 누가 한 줄을 고쳐 `UPDATE` 나 URL 칸을 섞으면 **운영 데이터가 바뀌거나
 *    원문이 밖으로 나간다.** 리뷰만으로는 그것을 막지 못한다.
 * 🔴 운영 코드 변경 0 · 네트워크 0 · DB 0.
 */

const ROOT = join(__dirname, "..", "..", "..", "..", "..", "..", "..", "..");
const SQL_PATH = "docs/rodm-01-domestic-measurement.sql";
const RAW = readFileSync(join(ROOT, SQL_PATH), "utf8");

/**
 * 🔴 **주석을 벗긴다**(헌장 §5). 이 파일이 특히 그렇다 — 머리 주석이
 *    「INSERT/UPDATE/DELETE … 0」과 「CREATE POLICY」를 **글자로** 적는다.
 *    벗기지 않으면 금지 문장 검사가 **거짓 FAIL** 한다.
 */
const SQL = RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");

describe("RODM-01 §A — 읽기 전용", () => {
  it("A-1 🔴 쓰기·DDL 문장이 **하나도 없다**", () => {
    const forbidden = [
      "insert", "update", "delete", "upsert", "truncate", "merge",
      "grant", "revoke", "vacuum", "analyze", "copy", "call", "refresh",
    ];
    for (const kw of forbidden) {
      expect(new RegExp(`\\b${kw}\\b`, "i").test(SQL), `금지 문장: ${kw}`).toBe(false);
    }
    /** 🔴 DDL — `create`/`alter`/`drop` 은 **어떤 형태로도** 없어야 한다. */
    for (const kw of ["create", "alter", "drop"]) {
      expect(new RegExp(`\\b${kw}\\s+\\w`, "i").test(SQL), `DDL: ${kw}`).toBe(false);
    }
    /** 🔴 트랜잭션 제어도 쓰지 않는다 — 읽기만 하므로 필요가 없다. */
    for (const kw of ["begin", "commit", "rollback", "savepoint", "set role", "set session"]) {
      expect(SQL.toLowerCase().includes(kw), `트랜잭션/세션 제어: ${kw}`).toBe(false);
    }
  });

  it("A-2 🟢 모든 문장이 `SELECT` 또는 `WITH` 로 시작한다", () => {
    const statements = SQL.split(";").map((s) => s.trim()).filter(Boolean);
    expect(statements.length).toBeGreaterThanOrEqual(12);
    for (const st of statements) {
      expect(/^(select|with)\b/i.test(st), `문장이 SELECT/WITH 로 시작하지 않는다: ${st.slice(0, 60)}`).toBe(true);
    }
  });
});

describe("RODM-01 §B — 원문을 내지 않는다", () => {
  it("B-1 🔴 URL · 제목 · 상호명 · 도메인 칸이 **등장조차 하지 않는다**", () => {
    for (const col of [
      "external_url",
      "source_product_url",
      "matched_title",
      "matched_brand",
      "matched_color",
      "matched_model_name",
      "source_label",
      "external_product_id",
      "thumbnail_url",
      "domain",
    ]) {
      expect(SQL.includes(col), `원문/식별 칸이 SQL 에 들어왔다: ${col}`).toBe(false);
    }
    /**
     * 🔴 `select *` 금지 — 칸이 늘어나면 **조용히** 원문이 섞여 나온다.
     *    🟢 `count(*)` 는 집계이므로 허용된다(여기서 걸리지 않도록 `*` 앞의 문맥을 본다).
     */
    expect(/select\s+\*/i.test(SQL)).toBe(false);
    /** 🟢 `base.*` 같은 CTE 전체 투사도 금지한다 — 같은 이유다. */
    expect(/\b\w+\.\*/.test(SQL.replace(/count\(\*\)/gi, ""))).toBe(false);
  });
});

describe("RODM-01 §C — 분모와 fan-out", () => {
  it("C-1 🔴 두 기간을 **각자** 명시한다 — 합산하지 않는다", () => {
    expect(SQL).toContain("2026-11-05T00:00:00Z");
    expect(SQL).toContain("2026-12-07T00:00:00Z");
    /** 🔴 기간 축은 `searchRun.at` 이다 — `updated_at` 을 기간 조건으로 쓰지 않는다. */
    expect(/updated_at\s*(>=|>|<|<=)/i.test(SQL), "updated_at 을 기간 축으로 썼다").toBe(false);
    expect(SQL).toContain("'searchRun' ->> 'at'");
  });

  it("C-2 🔴🔴 관측은 **사전 집계** 한다 — 세 표를 한 번에 조인해 행을 세지 않는다", () => {
    /** 🟢 사전 집계 CTE 둘이 있다. */
    expect(SQL).toMatch(/link_agg AS \(/);
    expect(SQL).toMatch(/obs_agg AS \(/);
    /**
     * 🔴 `price_observations` 를 **직접** `join` 하는 자리가 없어야 한다 —
     *    있으면 링크 N × 관측 M 으로 두 수가 같이 부풀어 오른다.
     */
    expect(/join\s+price_observations/i.test(SQL), "관측을 직접 조인했다").toBe(false);
    expect(/join\s+domestic_product_links/i.test(SQL), "링크를 직접 조인했다").toBe(false);
  });

  it("C-3 🔴 NULL · 고아를 0 으로 치환하지 않고 **각자** 센다", () => {
    /** 🔴 작업지시서가 말한 「snapshot_id NULL」과 실제 위험인 dangling 을 **둘 다** 센다. */
    expect(SQL).toContain("snapshot_id_null");
    expect(SQL).toContain("dangling_snapshot");
    expect(SQL).toMatch(/NOT EXISTS \(SELECT 1 FROM product_snapshots/);
    /** 🟢 결측도 자기 칸으로 센다. */
    expect(SQL).toContain("price_krw_null");
    expect(SQL).toContain("price_amount_null");
    /** 🟢 「계측 없음」과 「0」을 가른다. */
    expect(SQL).toContain("candidatepool_key_present");
    expect(SQL).toContain("candidatepool_v1");
  });

  it("C-4 🔴 측정할 수 없는 것을 측정하는 «척» 하지 않는다", () => {
    /** 🔴 `price_status` 는 `price_observations` 에 없다 ⟹ 그 표에서 구하려 하면 안 된다. */
    expect(SQL.includes("price_status"), "없는 칸을 조회한다").toBe(false);
    /** 🔴 `candidate_reviews` 는 국내 두 생산자를 담지 못한다 ⟹ 국내 분모로 쓰지 않는다. */
    expect(SQL.includes("candidate_reviews"), "국내 분모로 못 쓰는 표를 조회한다").toBe(false);
    /** 🔴 네 표만 읽는다 — 권한 설계와 1:1 이어야 한다. */
    const tables = ["product_snapshots", "domestic_product_links", "price_observations", "domestic_price_sources"];
    const found = [...SQL.matchAll(/\bfrom\s+([a-z_]+)/gi)].map((m) => m[1].toLowerCase());
    for (const t of new Set(found)) {
      if (["link_agg", "obs_agg", "base", "scoped", "runs", "link_by_source"].includes(t)) continue;
      expect(tables, `권한 목록 밖의 표를 읽는다: ${t}`).toContain(t);
    }
  });
});

describe("RODM-02 §D — 기간 가드와 전제 검증 (PGlite 검증 결과를 계약으로 잠근다)", () => {
  it("D-1 🔴🔴 기간 가드는 **정규식 «과»** `pg_input_is_valid` 를 **둘 다** 쓴다", () => {
    /**
     * 🔴 왜 둘인가 — PGlite 실측에서 각자 혼자서는 뚫렸다.
     * ```
     * 정규식만             → `2026-02-30T00:00:00.000Z` 가 통과하고 캐스트가 **질의를 죽였다**
     * pg_input_is_valid 만 → `'now'`·`'infinity'` 가 **true** 를 받고 실제로 캐스트된다
     * ```
     */
    const guards = [...SQL.matchAll(/CASE WHEN[\s\S]{0,900}?THEN[\s\S]{0,120}?::timestamptz END/g)]
      .map((m) => m[0]);
    expect(guards.length, "기간 가드가 없다").toBeGreaterThanOrEqual(8);
    for (const g of guards) {
      expect(g, `정규식이 빠진 가드: ${g.slice(0, 60)}`).toMatch(/~\s*'\^\[0-9\]\{4\}/);
      expect(g, `pg_input_is_valid 가 빠진 가드: ${g.slice(0, 60)}`).toContain("pg_input_is_valid");
    }
    /** 🔴 느슨한 정규식(월·시 범위를 검사하지 않는 것)으로 되돌아가지 않는다. */
    expect(SQL).not.toMatch(/\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}T\[0-9\]\{2\}/);
    expect(SQL).toContain("(0[1-9]|1[0-2])");
  });

  it("D-2 🔵 `Q0` 가 **첫 질의** 이고 `server_version_num` 을 첫 칸으로 낸다", () => {
    const statements = SQL.split(";").map((x) => x.trim()).filter(Boolean);
    expect(statements[0]).toContain("current_setting('server_version_num')");
    expect(statements[0]).toContain("at_other");
    /** 🔴 Q0 는 PG13 에서도 파싱돼야 한다 — `pg_input_is_valid`(PG16+)를 쓰지 않는다. */
    expect(
      statements[0].includes("pg_input_is_valid"),
      "Q0 가 PG16+ 함수를 쓰면 PG15 에서 버전조차 못 읽는다",
    ).toBe(false);
  });

  it("D-3 🔴 숫자 캐스트는 **전부** 타입 가드를 갖는다", () => {
    /**
     * 🔴 PGlite 에서 `weakDropped: "x"` 가 Q3b 를 죽였다 — 그때 가드가 빠져 있었다.
     * 🔴 그리고 이 계약이 Q3·Q4 의 **고정 키 캐스트 12개** 를 잡았다(실행 검증은 그걸
     *    못 잡았다 — fixture 가 그 자리에 늘 숫자를 넣었다). 두 축이 서로를 보완한다.
     * 🔴 **정규식을 쓰지 않는다** — 스크립트로 쓰다 `[^\n]` 의 백슬래시가 소실돼 이 파일이
     *    구문 오류가 됐다(이 트랙 세 번째). 줄로 나눈다.
     */
    const casts = SQL.split("\n").filter((l) => l.includes("::numeric"));
    expect(casts.length).toBeGreaterThan(0);
    const unguarded = casts.filter((line) => {
      const at = SQL.indexOf(line);
      const around = SQL.slice(Math.max(0, at - 320), at + 320);
      return !around.includes("jsonb_typeof");
    });
    expect(unguarded, `타입 가드 없는 numeric 캐스트: ${unguarded.join(" | ").slice(0, 200)}`).toEqual([]);
  });
});
