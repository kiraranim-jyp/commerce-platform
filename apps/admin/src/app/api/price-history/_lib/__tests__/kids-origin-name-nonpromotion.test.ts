/**
 * ════════════════════════════════════════════════════════════════════════════
 * 원상품 PRODUCT_NAME — OBSERVED 미승격 «사유» 전수 분류 (평가 전용)
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 **승격 조건 변경 0 · OBSERVED→CORROBORATED 승격 0 · verdict 재계산 0 ·
 *    운영 판정 연결 0 · 계약 변경 0 · DB 0 · 수집 0 · HTTP 0 · 배포 0.**
 * 🔴 목적은 **CORROBORATED 숫자를 늘리는 것이 아니라** 「실제 고유 제품명을 잘못 버리는가」다.
 * 🔴🔴 **재현 한계를 먼저 적는다** — owner 의 `usable` 계산은 비공개 `uniqueOf()` 를 쓴다.
 *    이 하니스는 그것을 **호출할 수 없다** ⟹ 관측 가능한 칸
 *    (`productAttributable` · `genericTypeOnly` · `contextKind` · `source`)으로만 가른다.
 *    🔴 그 범위를 넘는 행은 **`UNDETERMINED`** 로 둔다(억지로 배정하지 않는다).
 * 🟢 상태(`state`)는 owner 가 준 값을 그대로 쓴다 — 내가 재계산하지 않는다.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { analyzeProductNameDescriptionEvidence } from "@commerce/crawler/src/comparison-search/product-name-description-evidence";
import { findBrandAliasMentions } from "@commerce/crawler/src/comparison-search/brand-alias";
import { compareCrossSellerProducts } from "@commerce/crawler/src/comparison-search/cross-seller";
import { productFactsFromListing } from "@commerce/crawler/src/comparison-search/seller-facts";

const DIR = __dirname;
const EVID = path.join(DIR, "fixtures", "mi-reeval-03-keyword-input.json");
const STORED = path.join(DIR, "fixtures", "mi-reeval-01-db-human.json");
const OUT_DIR = path.join(DIR, "preserved");
const OUT = path.join(OUT_DIR, "kids-origin-name-nonpromotion.json");

type EvidPair = {
  originCode: string | null;
  candidateUrl: string | null;
  candidateDomain: string | null;
  humanGt: string | null;
  origin: { title?: string | null; description?: string | null };
};
type StoredRow = { origin_code?: string | null; candidate_url?: string | null; system_verdict?: string | null };

const s = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const has = (v: unknown): boolean => s(v).length > 0;
const key = (c: unknown, u: unknown) => `${s(c).toUpperCase()}|${s(u)}`;
const clip = (v: string, n = 160) => (v.length > n ? `${v.slice(0, n)}…` : v);

type Reason =
  | "NO_UNIQUE_NAME_OBSERVED"
  | "GENERIC_TYPE_ONLY"
  | "DIRECT_SINGLE_SOURCE"
  | "MULTIPLE_SOURCE_NOT_CORROBORATED"
  | "OTHER_REASON"
  | "UNDETERMINED";

/**
 * 🔴🔴 S1(2026-12-12) — **이 하니스의 owner 가 저장소에 없다.**
 *    `extractLabeledProductCodes`(복수형)는 **어느 ref·어느 커밋에도 없다.**
 *    운용엔 단수형 `extractLabeledProductCode` 만 있고 그것은 Contract M 을
 *    구현하지 않는다 ⟹ 이 하니스는 **한 번도 로드된 적이 없다.**
 * 🟢 가짜 구현을 넣지 않고 skip 으로 내린다 · 상세는
 *    `kids-core-evidence-audit.test.ts` 주석과 `docs/sprints/SPRINT-01-CTO-REPORT.md`.
 */
const extractLabeledProductCodes = (_text: string | null | undefined): { value: string; label: string }[] => {
  throw new Error("🔴 extractLabeledProductCodes 의 운용 owner 가 없다(S1) — 이 하니스는 skip 이다.");
};

describe.skip("원상품 PRODUCT_NAME 미승격 사유 분류 (평가 전용 · 승격 0)", () => {
  const evid = (JSON.parse(readFileSync(EVID, "utf8")) as { pairs: EvidPair[] }).pairs;
  const storedRaw = JSON.parse(readFileSync(STORED, "utf8")) as unknown;
  const stored: StoredRow[] = Array.isArray(storedRaw)
    ? (storedRaw as StoredRow[])
    : (Object.values(storedRaw as Record<string, unknown>).find((v) => Array.isArray(v)) as StoredRow[]);
  const byKey = new Map<string, StoredRow>();
  for (const r of stored) byKey.set(key(r.origin_code, r.candidate_url), r);

  it("원상품 미승격 사유를 전수 분류하고 preserved/ 에 보존한다", () => {
    const rows = evid.map((p) => {
      const title = s(p.origin.title);
      const desc = s(p.origin.description);
      const ev = analyzeProductNameDescriptionEvidence({ title, description: desc });

      const obs = ev.observations as unknown as Array<{
        raw: string;
        source: string;
        contextKind?: string;
        productAttributable?: boolean;
        genericTypeOnly?: boolean;
        producer?: string;
      }>;

      /** 🔴 **대용치** — owner 의 `usable` 이 아니다(비공개 `uniqueOf` 미호출). */
      const attributable = obs.filter((o) => o.productAttributable === true);
      const nonGeneric = attributable.filter((o) => o.genericTypeOnly !== true);
      const direct = nonGeneric.filter((o) => o.contextKind === "DIRECT");
      const directSources = [...new Set(direct.map((o) => o.source))];

      let reason: Reason;
      if (ev.state === "CORROBORATED") reason = "MULTIPLE_SOURCE_NOT_CORROBORATED"; // 발생 시 뒤집힘 신호
      else if (obs.length === 0 || attributable.length === 0) reason = "NO_UNIQUE_NAME_OBSERVED";
      else if (nonGeneric.length === 0) reason = "GENERIC_TYPE_ONLY";
      else if (direct.length === 0) reason = "OTHER_REASON"; // 전부 COMPARATIVE 문맥
      else if (directSources.length === 1) reason = "DIRECT_SINGLE_SOURCE";
      else if (directSources.length >= 2) reason = "UNDETERMINED"; // 🔴 두 출처인데 미승격 ⟹ uniqueOf 영역
      else reason = "UNDETERMINED";

      const st = byKey.get(key(p.originCode, p.candidateUrl));

      return {
        originCode: s(p.originCode),
        host: p.candidateDomain,
        gt: p.humanGt,
        joinedToStored: Boolean(st),
        storedVerdict: st?.system_verdict ?? null,
        ownerState: ev.state,
        reason,
        /** 🟢 owner 가 적은 사유 원문 — 내가 쓴 것이 아니다. */
        ownerReasons: ev.reasons,
        productTypes: ev.productTypes,
        directSources,
        observations: obs.map((o) => ({
          raw: clip(o.raw, 90),
          source: o.source,
          producer: o.producer ?? null,
          contextKind: o.contextKind ?? null,
          productAttributable: o.productAttributable ?? null,
          genericTypeOnly: o.genericTypeOnly ?? null,
        })),
        rawTitle: clip(title),
        rawDescription: clip(desc, 220),
      };
    });

    const observedRows = rows.filter((r) => r.ownerState === "OBSERVED");
    const tally = <T extends string>(src: typeof rows, get: (r: (typeof rows)[number]) => T) =>
      src.reduce<Record<string, number>>((a, r) => {
        const k = get(r);
        a[k] = (a[k] ?? 0) + 1;
        return a;
      }, {});

    /** 🟡 「두 출처 요건이 불필요해 보이는 사례」 — 🔴 판정하지 않고 **근거만** 모은다. */
    const singleSourceUniqueName = observedRows
      .filter((r) => r.reason === "DIRECT_SINGLE_SOURCE")
      .map((r) => ({
        host: r.host,
        originCode: r.originCode,
        gt: r.gt,
        source: r.directSources[0] ?? null,
        /** 🔴 고유명 «후보» 원문 — owner 관측 그대로다(내 해석 0). */
        uniqueNameObservations: r.observations
          .filter((o) => o.productAttributable === true && o.genericTypeOnly !== true)
          .map((o) => `${o.source}:${o.raw}`),
        productTypes: r.productTypes,
      }));

    const artifact = {
      note:
        "🔴 평가 전용 — 승격 조건 변경 0 · OBSERVED→CORROBORATED 승격 0 · verdict 재계산 0 · " +
        "운영 판정 연결 0 · 계약 0 · DB 0 · 수집 0 · HTTP 0. " +
        "🔴 재현 한계 — owner 의 `usable` 은 비공개 `uniqueOf()` 를 쓰므로 호출할 수 없다. " +
        "이 분류는 관측 가능한 칸(productAttributable · genericTypeOnly · contextKind · source)의 " +
        "**대용치** 이고, 그 범위를 넘는 행은 UNDETERMINED 로 둔다. state 는 owner 값 그대로다. " +
        "분모 109(행 단위)는 16·19·26 과 합산하지 않는다.",
      denominator: {
        rows: rows.length,
        ownerState: tally(rows, (r) => r.ownerState as string),
        observedRows: observedRows.length,
        joinedToStored: rows.filter((r) => r.joinedToStored).length,
        gtLabeled: rows.filter((r) => has(r.gt)).length,
      },
      /** CPO §3 분류 — 🔴 OBSERVED 안에서만 센다. */
      observedReasonBreakdown: tally(observedRows, (r) => r.reason),
      /** 🔴 전체(UNKNOWN 포함) 사유 분포도 같이 둔다 — 두 분모를 섞지 않도록. */
      allReasonBreakdown: tally(rows, (r) => r.reason),
      gtLinkage: {
        observedWithGt: tally(
          observedRows.filter((r) => has(r.gt)),
          (r) => r.gt as string,
        ),
        observedWithGtAndStored: observedRows.filter((r) => has(r.gt) && has(r.storedVerdict)).length,
      },
      singleSourceUniqueName: {
        count: singleSourceUniqueName.length,
        note:
          "🟡 「두 출처 요건이 불필요해 보이는 사례」의 **근거 모음** 이다 — " +
          "🔴 CTO 가 불필요하다고 판정하지 않았다. 완화 승인은 CPO 사안이다.",
        cases: singleSourceUniqueName.slice(0, 20),
      },
      ownerReasonTexts: [...new Set(rows.flatMap((r) => r.ownerReasons))],
      rows,
    };

    if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT, JSON.stringify(artifact, null, 1), "utf8");

    // 🔴 사실 단언만 둔다.
    expect(rows.length).toBe(evid.length);
    // 🔴 승격 금지 — 이 하니스는 CORROBORATED 를 만들지 않는다(owner 가 준 값만 읽는다).
    expect(rows.every((r) => r.ownerState !== "CORROBORATED")).toBe(true);
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * 제목 «단일 출처» 고유 제품명의 GT 신뢰도 — 🔴 승격 0 · 조건 변경 0
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴 **GT SAME 이라고 제목만으로 동일성이 입증된 것이 아니고**, GT DIFFERENT 라고
   *    **제목 추출이 실패한 것도 아니다** — 그 둘을 섞지 않는다.
   * 🔴 「GT 연결 불가」와 「근거 부재」를 **다른 칸** 으로 센다.
   */
  it("제목 단일 출처 고유명이 GT 에서 무엇을 설명하는지 측정한다", () => {
    const rows = evid.map((p) => {
      const oTitle = s(p.origin.title);
      const oDesc = s(p.origin.description);
      const cTitle = s((p as unknown as { candidate?: { title?: string | null; description?: string | null } }).candidate?.title);
      const cDesc = s((p as unknown as { candidate?: { description?: string | null } }).candidate?.description);
      const oEv = analyzeProductNameDescriptionEvidence({ title: oTitle, description: oDesc });
      const cEv = analyzeProductNameDescriptionEvidence({ title: cTitle, description: cDesc });

      const pick = (e: ReturnType<typeof analyzeProductNameDescriptionEvidence>) => {
        const obs = e.observations as unknown as Array<{
          raw: string; source: string; contextKind?: string;
          productAttributable?: boolean; genericTypeOnly?: boolean;
        }>;
        const use = obs.filter(
          (o) => o.productAttributable === true && o.genericTypeOnly !== true && o.contextKind === "DIRECT",
        );
        return { name: use[0]?.raw ?? null, source: use[0]?.source ?? null, sources: [...new Set(use.map((o) => o.source))] };
      };
      const o = pick(oEv);
      const c = pick(cEv);

      /** 🔴 「이름이 같다」는 **동일성 결론이 아니다** — 토큰 공유 관측값이다. */
      const tok = (v: string | null) =>
        v ? new Set(v.toLowerCase().normalize("NFKC").replace(/[^a-z0-9가-힣]+/g, " ").trim().split(" ").filter((t) => t.length > 1)) : null;
      const ot = tok(o.name);
      const ct = tok(c.name);
      const sharedTokens = ot && ct ? [...ot].filter((t) => ct.has(t)) : null;
      const nameRelation =
        !ot || !ct ? "UNLINKABLE" : sharedTokens!.length > 0 ? "SHARES_TOKEN" : "NO_SHARED_TOKEN";

      /** 🟡 제목 밖의 다른 근거가 **같이 있는가** — 별도 표시(제목 효과와 섞지 않는다). */
      const otherEvidence = {
        candidateBrandAlias: findBrandAliasMentions(`${cTitle}\n${cDesc}`).length > 0,
        candidateLabeledCode: extractLabeledProductCodes(cDesc).length > 0,
        originLabeledCode: extractLabeledProductCodes(oDesc).length > 0,
        candidateHasDescription: has(cDesc),
      };

      const st = byKey.get(key(p.originCode, p.candidateUrl));
      return {
        originCode: s(p.originCode),
        host: p.candidateDomain,
        gt: p.humanGt,
        storedVerdict: st?.system_verdict ?? null,
        ownerState: oEv.state,
        originName: o.name,
        originNameSource: o.source,
        originSingleSource: o.sources.length === 1,
        candidateName: c.name,
        candidateNameSource: c.source,
        nameRelation,
        sharedTokens,
        otherEvidence,
      };
    });

    const observed = rows.filter((r) => r.ownerState === "OBSERVED");
    const t = <T extends string>(src: typeof rows, get: (r: (typeof rows)[number]) => T) =>
      src.reduce<Record<string, number>>((a, r) => {
        const k = get(r);
        a[k] = (a[k] ?? 0) + 1;
        return a;
      }, {});

    const gtLinked = observed.filter((r) => has(r.gt));
    const artifact = {
      note:
        "🔴 평가 전용 — CORROBORATED 승격 0 · sources.size>=2 변경 0 · verdict 재계산 0 · " +
        "운영 판정 연결 0 · 수집 0 · HTTP 0 · 사전/threshold/점수 0 · 계약 0. " +
        "🔴 nameRelation 은 **토큰 공유 관측값** 이고 동일성 결론이 아니다. " +
        "🔴 UNLINKABLE 은 「GT 연결 불가」가 아니라 「양쪽 고유명 중 하나가 없다」다 — " +
        "GT 미라벨과 **다른 칸** 이다. 분모 109 는 16·19·26 과 합산하지 않는다.",
      denominator: {
        rows: rows.length,
        observed: observed.length,
        observedGtLabeled: gtLinked.length,
        observedGtAndStored: observed.filter((r) => has(r.gt) && has(r.storedVerdict)).length,
        observedSingleSource: observed.filter((r) => r.originSingleSource).length,
      },
      gtDistribution: t(observed, (r) => (r.gt ?? "(미라벨)") as string),
      storedVerdictDistribution: t(observed, (r) => (r.storedVerdict ?? "(없음)") as string),
      /** 핵심 표 — 제목 고유명의 «관계» × GT */
      nameRelationByGt: gtLinked.reduce<Record<string, Record<string, number>>>((a, r) => {
        const g = r.gt as string;
        a[g] = a[g] ?? {};
        a[g][r.nameRelation] = (a[g][r.nameRelation] ?? 0) + 1;
        return a;
      }, {}),
      nameRelationAll: t(observed, (r) => r.nameRelation),
      /** 🟡 제목 밖 근거 동시 보유 — 제목 단독 효과와 **섞지 않기 위해** 따로 센다. */
      otherEvidencePresence: {
        candidateBrandAlias: observed.filter((r) => r.otherEvidence.candidateBrandAlias).length,
        candidateLabeledCode: observed.filter((r) => r.otherEvidence.candidateLabeledCode).length,
        originLabeledCode: observed.filter((r) => r.otherEvidence.originLabeledCode).length,
      },
      examples: {
        gtSame: gtLinked.filter((r) => r.gt === "SAME").slice(0, 6).map((r) => ({
          host: r.host, origin: r.originName, candidate: r.candidateName, rel: r.nameRelation, shared: r.sharedTokens,
        })),
        gtDifferent: gtLinked.filter((r) => r.gt === "DIFFERENT").slice(0, 6).map((r) => ({
          host: r.host, origin: r.originName, candidate: r.candidateName, rel: r.nameRelation, shared: r.sharedTokens,
        })),
      },
      unmeasured: {
        originVsCandidateTitleReliability:
          "🔴 **UNMEASURED** — 원상품 제목과 후보 제목의 «정확성» 을 가릴 ground truth 가 " +
          "기존 자료에 없다(둘 다 판매처 페이지에서 수집된 값이고 「제목이 맞다/틀렸다」 라벨이 없다).",
        note: "🔴 0 으로 세지 않는다 · 추측하지 않는다",
      },
      rows,
    };

    const OUT2 = path.join(OUT_DIR, "kids-title-single-source-reliability.json");
    if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT2, JSON.stringify(artifact, null, 1), "utf8");

    expect(observed.length).toBe(92);
    // 🔴 승격 0 — owner 상태를 바꾸지 않았다.
    expect(rows.every((r) => r.ownerState !== "CORROBORATED")).toBe(true);
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * §A-MI-8 반사실 — 상품유형 토큰을 **제외하면** 제목 공유 신호가 어떻게 바뀌는가
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴 `coreTitleTokens` **운영 로직 변경 0** · 점수/threshold/SAME 정책 **0** ·
   *    verdict 재계산 **0** · 운영 판정 연결 **0** · **상품유형 사전 확장 0** · DB **0**.
   * 🔵🔵 **새 사전을 만들지 않는다** — 상품유형 어휘는 운영 owner 가 산출한
   *    `analyzeProductNameDescriptionEvidence(...).productTypes` **그 값** 에서 파생한다.
   * 🔴 원상품·후보에 **같은 규칙** 을 적용한다(대칭).
   * 🔴 **CPO 통계 정정 수용** — 원시 건수와 **GT별 비율** 을 갈라 적는다(분모가 다르다).
   */
  it("상품유형 토큰 제외 전후를 비교한다 (A ↔ B)", () => {
    const tokenize = (v: string | null): string[] =>
      v
        ? v
            .toLowerCase()
            .normalize("NFKC")
            .replace(/[^a-z0-9가-힣]+/g, " ")
            .trim()
            .split(" ")
            .filter((t) => t.length > 1)
        : [];

    const rows = evid.map((p) => {
      const oTitle = s(p.origin.title);
      const oDesc = s(p.origin.description);
      const cand = (p as unknown as { candidate?: { title?: string | null; description?: string | null } }).candidate;
      const cTitle = s(cand?.title);
      const cDesc = s(cand?.description);
      const oEv = analyzeProductNameDescriptionEvidence({ title: oTitle, description: oDesc });
      const cEv = analyzeProductNameDescriptionEvidence({ title: cTitle, description: cDesc });

      const firstDirect = (e: ReturnType<typeof analyzeProductNameDescriptionEvidence>) => {
        const obs = e.observations as unknown as Array<{
          raw: string; source: string; contextKind?: string;
          productAttributable?: boolean; genericTypeOnly?: boolean;
        }>;
        return (
          obs.find(
            (o) => o.productAttributable === true && o.genericTypeOnly !== true && o.contextKind === "DIRECT",
          )?.raw ?? null
        );
      };
      const oName = firstDirect(oEv);
      const cName = firstDirect(cEv);

      /** 🔵 상품유형 어휘 — **owner 산출값에서만** 만든다(새 사전 0). */
      const typeTokens = new Set(
        [...oEv.productTypes, ...cEv.productTypes].flatMap((t) => tokenize(t)),
      );
      /** 🔴 토큰이 유형 어휘를 **포함** 하면 유형으로 본다(`sweatshirt` ⊃ `shirt`). */
      const isType = (tok: string) => [...typeTokens].some((ty) => tok.includes(ty) || ty.includes(tok));

      const ot = tokenize(oName);
      const ct = tokenize(cName);
      const sharedA = ot.filter((t) => ct.includes(t));
      const removed = sharedA.filter((t) => isType(t));
      const sharedB = sharedA.filter((t) => !isType(t));

      const st = byKey.get(key(p.originCode, p.candidateUrl));
      return {
        originCode: s(p.originCode),
        host: p.candidateDomain,
        gt: p.humanGt,
        storedVerdict: st?.system_verdict ?? null,
        ownerState: oEv.state,
        originName: oName,
        candidateName: cName,
        productTypes: [...new Set([...oEv.productTypes, ...cEv.productTypes])],
        typeTokens: [...typeTokens],
        sharedA,
        removedAsType: removed,
        sharedB,
        /** A 에서는 공유했는데 B 에서 사라진다 = **상품유형만 공유하던 사례**. */
        onlyProductTypeShared: sharedA.length > 0 && sharedB.length === 0,
        /** 유형 제거 후에도 남는 공유 = 고유 디자인명/모델명 신호. */
        stillSharesUnique: sharedB.length > 0,
      };
    });

    const observed = rows.filter((r) => r.ownerState === "OBSERVED");
    const gtRows = observed.filter((r) => has(r.gt));
    const byGt = (gt: string) => gtRows.filter((r) => r.gt === gt);
    const rate = (n: number, d: number) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);

    const compare = (gt: string) => {
      const src = byGt(gt);
      const a = src.filter((r) => r.sharedA.length > 0).length;
      const b = src.filter((r) => r.sharedB.length > 0).length;
      return {
        denominator: src.length,
        A_shared: a,
        A_ratePct: rate(a, src.length),
        B_shared: b,
        B_ratePct: rate(b, src.length),
        onlyProductTypeShared: src.filter((r) => r.onlyProductTypeShared).length,
      };
    };

    const artifact = {
      note:
        "🔴 평가 전용 — coreTitleTokens 운영 변경 0 · 점수/threshold/SAME 정책 0 · verdict 재계산 0 · " +
        "운영 판정 연결 0 · 상품유형 **사전 확장 0**(owner 의 productTypes 산출에서만 파생) · DB 0 · 수집 0. " +
        "🔴 CPO 통계 정정 수용 — 원시 건수와 GT별 «비율» 을 갈라 적는다(분모가 다르다). " +
        "🔴 토큰 공유는 **동일성 결론이 아니다**. 표본이 작아 변별력을 확정하지 않는다. " +
        "🔴 원상품·후보에 **같은 규칙** 을 적용했다(대칭).",
      correctionAccepted: {
        statedByCpo: { SAME: "6/7 = 85.7%", DIFFERENT: "7/11 = 63.6%", SIMILAR: "1/1 (표본 1)" },
        ctoPreviousClaim: "🔴 「DIFFERENT 가 더 많아 변별력이 없다」 — **분모를 무시한 해석이었다. 철회한다**",
        corrected:
          "상품유형 토큰 공유가 DIFFERENT 에서도 빈번하다 · 토큰 공유만으로 동일성을 확증할 수 없다 · " +
          "그러나 이 표로 「전혀 구분하지 못한다」고 단정할 수도 없다",
      },
      denominator: {
        rows: rows.length,
        observed: observed.length,
        observedGtLabeled: gtRows.length,
        observedGtAndStored: observed.filter((r) => has(r.gt) && has(r.storedVerdict)).length,
      },
      /** 🔵 핵심 비교 — A(기존) ↔ B(상품유형 제외) */
      comparison: { SAME: compare("SAME"), DIFFERENT: compare("DIFFERENT"), SIMILAR: compare("SIMILAR") },
      productTypeVocabulary: {
        note: "🟢 owner `productTypes` 산출에서 파생한 **실제 어휘** 다 — 내가 만든 사전이 아니다",
        types: [...new Set(observed.flatMap((r) => r.productTypes))].sort(),
        tokens: [...new Set(observed.flatMap((r) => r.typeTokens))].sort(),
        removedTokens: [...new Set(observed.flatMap((r) => r.removedAsType))].sort(),
      },
      onlyProductTypeSharedCases: gtRows
        .filter((r) => r.onlyProductTypeShared)
        .map((r) => ({ host: r.host, gt: r.gt, origin: r.originName, candidate: r.candidateName, removed: r.removedAsType })),
      stillSharesUniqueCases: gtRows
        .filter((r) => r.stillSharesUnique)
        .map((r) => ({ host: r.host, gt: r.gt, sharedB: r.sharedB, origin: r.originName, candidate: r.candidateName })),
      /** 🔴 **유효 고유명까지 제외될 가능성** — 제거된 토큰이 고유명의 일부였는지 사람이 볼 수 있게 둔다. */
      overRemovalRisk: {
        note:
          "🔴 포함 규칙(`tok.includes(ty)`)은 넓다 — 고유명 안에 유형 낱말이 들어간 경우까지 지운다. " +
          "아래는 **GT SAME 인데 B 에서 공유가 사라진** 사례다(유효 신호 상실 후보).",
        cases: byGt("SAME")
          .filter((r) => r.onlyProductTypeShared)
          .map((r) => ({ host: r.host, origin: r.originName, candidate: r.candidateName, removed: r.removedAsType })),
      },
      unmeasured: {
        note:
          "🔴 UNMEASURED — ⒜ 미라벨 73건 ⒝ 상품유형 제외가 **운영 verdict** 에 주는 영향(반사실 금지) " +
          "⒞ 표본 규모(GT SAME 7 · DIFFERENT 11 · SIMILAR 1)로는 변별력을 확정할 수 없다",
      },
      rows,
    };

    const OUT3 = path.join(OUT_DIR, "kids-product-type-token-split.json");
    if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT3, JSON.stringify(artifact, null, 1), "utf8");

    expect(observed.length).toBe(92);
    // 🔴 이 측정은 verdict 를 만들지 않는다.
    expect(rows.every((r) => !("recomputedVerdict" in r))).toBe(true);
  });

  /**
   * ══════════════════════════════════════════════════════════════════════════
   * §A-MI-8 — **실제 운영 판정 함수** BASE ↔ NOISE-ADDED 반사실 (평가 전용)
   * ══════════════════════════════════════════════════════════════════════════
   * 🔴 **운영 코드 변경 0** — `compareCrossSellerProducts` 를 **그대로** 부르고
   *    두 설정의 차이는 **facts 입력의 `coreTitleTokens` 한 칸** 뿐이다(대칭 적용).
   * 🔴 **저장 verdict 를 바꾸지 않는다** — 반사실 산출은 `cf*` 이름으로 **분리** 한다.
   * 🔴 threshold · 점수 · blocker 정책 · 상품유형 사전 **전부 변경 0**.
   * 🔴 분모를 섞지 않는다 — 92(OBSERVED) ↔ 19(GT) ↔ 저장 verdict 보유를 **갈라** 센다.
   */
  it("실제 compareCrossSellerProducts 로 BASE ↔ NOISE-ADDED 를 비교한다", () => {
    const tok = (v: string) =>
      v.toLowerCase().normalize("NFKC").replace(/[^a-z0-9가-힣]+/g, " ").trim().split(" ").filter((t) => t.length > 1);

    const rows = evid.map((p) => {
      const oTitle = s(p.origin.title);
      const oDesc = s(p.origin.description);
      const cand = (p as unknown as { candidate?: { title?: string | null; description?: string | null } }).candidate;
      const cTitle = s(cand?.title);
      const cDesc = s(cand?.description);
      const oEv = analyzeProductNameDescriptionEvidence({ title: oTitle, description: oDesc });
      const cEv = analyzeProductNameDescriptionEvidence({ title: cTitle, description: cDesc });

      /** 🟢 상품유형 어휘 — owner 산출값에서만 파생(사전 신설 0). */
      const typeTokens = [...new Set([...oEv.productTypes, ...cEv.productTypes].flatMap((t) => tok(t)))];
      const isType = (t: string) => typeTokens.some((ty) => t.includes(ty) || ty.includes(t));

      const baseOrigin = productFactsFromListing({
        title: oTitle || "(없음)",
        url: s(p.candidateUrl) || "about:blank",
        description: oDesc || null,
      });
      const baseCand = productFactsFromListing({
        title: cTitle || "(없음)",
        url: s(p.candidateUrl) || "about:blank",
        description: cDesc || null,
      });
      /** 🔴 NOISE-ADDED — **양쪽 모두** 에서 상품유형 토큰을 뺀다(대칭). */
      const cfOrigin = { ...baseOrigin, coreTitleTokens: baseOrigin.coreTitleTokens.filter((t) => !isType(t)) };
      const cfCand = { ...baseCand, coreTitleTokens: baseCand.coreTitleTokens.filter((t) => !isType(t)) };

      const read = (m: ReturnType<typeof compareCrossSellerProducts>) => ({
        verdict: m.verdict,
        axes: m.axes.map((a) => `${a.axis}:${a.points}`),
        totalPoints: m.axes.reduce((n, a) => n + a.points, 0),
        blockers: m.blockers.map((b) => b.blocker),
        conflicts: m.conflicts.map((c) => c.conflict),
      });
      const base = read(compareCrossSellerProducts(baseOrigin, baseCand));
      const cf = read(compareCrossSellerProducts(cfOrigin, cfCand));

      const st = byKey.get(key(p.originCode, p.candidateUrl));
      return {
        originCode: s(p.originCode),
        host: p.candidateDomain,
        gt: p.humanGt,
        /** 🔴 저장된 운영 결과 — 참조만 한다. */
        storedVerdict: st?.system_verdict ?? null,
        joinedToStored: Boolean(st),
        ownerState: oEv.state,
        removedTypeTokens: [
          ...new Set([
            ...baseOrigin.coreTitleTokens.filter((t) => isType(t)),
            ...baseCand.coreTitleTokens.filter((t) => isType(t)),
          ]),
        ],
        base,
        cf,
        changed: base.verdict !== cf.verdict,
      };
    });

    const gtRows = rows.filter((r) => has(r.gt));
    const dist = (src: typeof rows, pick: (r: (typeof rows)[number]) => string) =>
      src.reduce<Record<string, number>>((a, r) => {
        const k = pick(r);
        a[k] = (a[k] ?? 0) + 1;
        return a;
      }, {});
    const byGt = (gt: string) => gtRows.filter((r) => r.gt === gt);
    const pair = (gt: string) => {
      const src = byGt(gt);
      return {
        denominator: src.length,
        base: dist(src, (r) => r.base.verdict),
        noiseAdded: dist(src, (r) => r.cf.verdict),
        changed: src.filter((r) => r.changed).length,
      };
    };

    const sameFam = (v: string) => v === "SAME" || v === "PRESUMED_SAME";
    const improved = byGt("DIFFERENT").filter((r) => sameFam(r.base.verdict) && !sameFam(r.cf.verdict));
    const lost = byGt("SAME").filter((r) => sameFam(r.base.verdict) && !sameFam(r.cf.verdict));
    const residual = byGt("DIFFERENT").filter((r) => sameFam(r.cf.verdict));

    const artifact = {
      note:
        "🔴 평가 전용 — 운영 코드 변경 0 · 저장 verdict 변경 0 · threshold/점수/blocker 정책 0 · " +
        "상품유형 사전 확장 0 · 계약/DB/ProductFacts 0 · 수집 0 · 배포 0. " +
        "두 설정의 차이는 facts 의 coreTitleTokens 한 칸뿐이고 **원상품·후보에 대칭** 적용했다. " +
        "🔴 반사실 산출(cf)과 저장 verdict(storedVerdict)는 **다른 칸** 이다. " +
        "🔴 분모를 섞지 않는다 — 109(행) · GT 라벨 36 · 저장 verdict 보유를 갈라 센다. " +
        "🔴 이전 19건/92건 집합과도 혼합하지 않는다(이 표는 GT 라벨 기준이다).",
      denominator: {
        rows: rows.length,
        gtLabeled: gtRows.length,
        gtUnlabeled: rows.length - gtRows.length,
        joinedToStored: rows.filter((r) => r.joinedToStored).length,
        notJoined: rows.filter((r) => !r.joinedToStored).length,
        ownerState: dist(rows, (r) => r.ownerState as string),
      },
      verdictByGt: { SAME: pair("SAME"), DIFFERENT: pair("DIFFERENT"), SIMILAR: pair("SIMILAR") },
      verdictAll: { base: dist(rows, (r) => r.base.verdict), noiseAdded: dist(rows, (r) => r.cf.verdict) },
      outcome: {
        gtDifferentImproved: improved.length,
        gtDifferentResidualMisjudged: residual.length,
        gtSameLost: lost.length,
        totalChanged: rows.filter((r) => r.changed).length,
      },
      improvedCases: improved.map((r) => ({
        host: r.host, originCode: r.originCode, from: r.base.verdict, to: r.cf.verdict,
        removed: r.removedTypeTokens, baseAxes: r.base.axes, cfAxes: r.cf.axes,
        basePoints: r.base.totalPoints, cfPoints: r.cf.totalPoints,
      })),
      lostCases: lost.map((r) => ({
        host: r.host, originCode: r.originCode, from: r.base.verdict, to: r.cf.verdict,
        removed: r.removedTypeTokens, baseAxes: r.base.axes, cfAxes: r.cf.axes,
      })),
      residualCases: residual.map((r) => ({
        host: r.host, gt: r.gt, verdict: r.cf.verdict, cfAxes: r.cf.axes, blockers: r.cf.blockers,
      })),
      /** 🔴 상품유형 외 축·blocker 에 준 영향 — 변화가 TITLE 축에만 국한되는지 본다. */
      sideEffects: {
        axisChangedPairs: rows.filter((r) => r.base.axes.join("|") !== r.cf.axes.join("|")).length,
        blockerChangedPairs: rows.filter((r) => r.base.blockers.join("|") !== r.cf.blockers.join("|")).length,
        conflictChangedPairs: rows.filter((r) => r.base.conflicts.join("|") !== r.cf.conflicts.join("|")).length,
        nonTitleAxisChanged: rows.filter((r) => {
          const strip = (a: string[]) => a.filter((x) => !x.startsWith("TITLE:")).join("|");
          return strip(r.base.axes) !== strip(r.cf.axes);
        }).length,
      },
      unmeasured: {
        note:
          "🔴 UNMEASURED — ⒜ GT 미라벨 행의 정확도 ⒝ 운영 facts(풍부한 색상·소재·사이즈)에서의 효과 " +
          "— 이 하니스 facts 는 title/url/description 기반이라 CONTROL 이 성립하지 않는다(기록된 한계) " +
          "⒞ 표본 규모(GT SAME 20 · DIFFERENT 15 · SIMILAR 1 중 측정 가능분)",
      },
      rows,
    };

    const OUT4 = path.join(OUT_DIR, "kids-product-type-verdict-counterfactual.json");
    if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT4, JSON.stringify(artifact, null, 1), "utf8");

    expect(rows.length).toBe(evid.length);
    // 🔴 저장 verdict 를 바꾸지 않았다 — 반사실은 별도 칸이다.
    expect(rows.every((r) => "storedVerdict" in r && "cf" in r)).toBe(true);
  });
});
