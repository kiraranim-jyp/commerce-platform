/**
 * 🔵 MI-CANDIDATE-IDENTIFIER-EVIDENCE(CPO 승인 2026-12-13) — 후보 식별자를 «출처별로» 보존한다.
 *
 * 실측(포레포레 Louise Misha 104건): 페이지 JSON-LD Product 의 `mpn` = 제목 끝 코드(LM26KACOA0300CRM) ·
 * `sku` = 매장 내부번호(040000077813) · gtin 없음. 🔴 셋은 서로 다른 사실이라 한 칸에 섞지 않는다.
 *
 * 🔴 이 값은 «증거 보존» 전용이다 — 판정(Identity)·가격·D1 집계 어디에도 입력되지 않는다.
 * 🔴 페이지에 없는 값은 만들지 않는다(없으면 항목 자체가 없다).
 */
export type CandidateIdentifierKind =
  | "CANDIDATE_TITLE_CODE"
  | "CANDIDATE_PAGE_MPN"
  | "CANDIDATE_PAGE_SKU"
  | "CANDIDATE_PAGE_BARCODE";

export interface CandidateIdentifierEvidence {
  kind: CandidateIdentifierKind;
  /** 정리한 값(앞뒤 공백만 제거). */
  value: string;
  /** 페이지에 있던 그대로의 원문. */
  raw: string;
  sourceUrl: string;
  /** 어떻게 읽었는가 — 예: `JSONLD_PRODUCT.mpn` · `TITLE_TRAILING_CODE`. */
  method: string;
  observedAt: string;
}

const TITLE_TRAILING_CODE_RE = /-([A-Z0-9]{6,20})$/;

/** 제목 끝의 `-CODE` 를 «제목 코드» 로만 남긴다(제조사 품번이라 주장하지 않는다). */
export function titleCodeEvidence(title: string, sourceUrl: string, observedAt: string): CandidateIdentifierEvidence | null {
  const m = TITLE_TRAILING_CODE_RE.exec(title.trim());
  if (!m) return null;
  return { kind: "CANDIDATE_TITLE_CODE", value: m[1], raw: m[0], sourceUrl, method: "TITLE_TRAILING_CODE", observedAt };
}

const JSON_LD_RE = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
const BARCODE_KEYS = ["gtin13", "gtin", "gtin14", "gtin12", "gtin8"] as const;

function scalar(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "string" && v.trim()) return v;
  return null;
}

function productNodes(data: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    const t = o["@type"];
    if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) out.push(o);
    if (o["@graph"]) visit(o["@graph"]);
  };
  visit(data);
  return out;
}

/**
 * 페이지 JSON-LD Product 의 mpn · sku · gtin* 를 각각 다른 kind 로 읽는다.
 * 🔴 Product 노드가 둘 이상이면(목록·추천 섞임) 어느 것이 이 상품인지 모르므로 읽지 않는다.
 */
export function extractPageIdentifierEvidence(html: string, sourceUrl: string, observedAt: string): CandidateIdentifierEvidence[] {
  const products: Record<string, unknown>[] = [];
  for (const m of html.matchAll(JSON_LD_RE)) {
    try {
      products.push(...productNodes(JSON.parse(m[1])));
    } catch {
      /* 깨진 JSON-LD 는 건너뛴다 */
    }
  }
  if (products.length !== 1) return [];
  const p = products[0];
  const out: CandidateIdentifierEvidence[] = [];
  const push = (kind: CandidateIdentifierKind, raw: string | null, method: string) => {
    if (raw == null) return;
    const value = raw.trim();
    if (value) out.push({ kind, value, raw, sourceUrl, method, observedAt });
  };
  push("CANDIDATE_PAGE_MPN", scalar(p.mpn), "JSONLD_PRODUCT.mpn");
  push("CANDIDATE_PAGE_SKU", scalar(p.sku), "JSONLD_PRODUCT.sku");
  for (const k of BARCODE_KEYS) push("CANDIDATE_PAGE_BARCODE", scalar(p[k]), `JSONLD_PRODUCT.${k}`);
  return out;
}

/** kind+value 가 같은 항목은 처음 것 하나만 남긴다(출처 기록은 덮지 않는다). */
export function mergeIdentifierEvidence(
  a: readonly CandidateIdentifierEvidence[] | undefined,
  b: readonly CandidateIdentifierEvidence[] | undefined,
): CandidateIdentifierEvidence[] | undefined {
  const all = [...(a ?? []), ...(b ?? [])];
  if (all.length === 0) return undefined;
  const seen = new Set<string>();
  return all.filter((e) => {
    const k = `${e.kind}|${e.value}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
