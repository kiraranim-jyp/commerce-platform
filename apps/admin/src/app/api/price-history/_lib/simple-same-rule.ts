/**
 * 🔵🔵 MI-SIMPLE-SAME-01(CEO 결정 2026-12-31) — **최소 동일상품 규칙.**
 *
 * 「원본 필수값(브랜드 · 품번)이 후보 정보에 있는가」 하나로 동일을 판정한다.
 *   동일 = 브랜드 일치 + 품번 일치
 *   품번 일치 = 같은 문자열, 또는 앞 영문 1글자만 빠진 형태(B226AC009 ↔ 226AC009) — 이때는 상품명도 같아야 한다
 *
 * 🔴 이 규칙으로 동일이 되면 국내 가격 집계의 기존 차단 넷(품번 B 누락 · 사람 판정 분석 1건 한정 ·
 *    30일 경과 · 등록부 밖 판매처)을 적용하지 않는다(CEO 지시). 해외는 원가 후보가 된다.
 * 🔴 지키는 것 — 사람이 DIFFERENT 로 판정한 후보 · 제외 브랜드(Main Story 등)는 이 규칙으로도 동일이 아니다.
 * 🔴 순수 함수다(네트워크 · DB 0). 기존 데이터 검증: CEO 판정 31건과 대조해 틀린 동일 0건.
 */
import { isExcludedCandidate, isExcludedOriginBrand, lookupBrandAlias } from "@commerce/crawler";

export interface SimpleSameOrigin {
  brand: string | null | undefined;
  /** 제조사 품번(정규화 전). 없으면 원본 URL 에서 찾는다. */
  code: string | null | undefined;
  title: string | null | undefined;
  sourceUrl: string | null | undefined;
}

export interface SimpleSameCandidate {
  title: string | null | undefined;
  url: string | null | undefined;
  domain?: string | null;
  brand?: string | null;
}

export type SimpleSameResult =
  | { same: true; via: "CODE" | "CODE_PREFIX_DROPPED"; code: string }
  | { same: false };

function fold(s: string | null | undefined): string {
  return (s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function squash(s: string): string {
  return fold(s).replace(/[^0-9a-z가-힣]/g, "");
}

function looksLikeCode(tok: string): boolean {
  const t = tok.replace(/-/g, "");
  if (t.length < 6 || t.length > 16) return false;
  const digits = (t.match(/[0-9]/g) ?? []).length;
  const letters = (t.match(/[a-z]/gi) ?? []).length;
  return digits >= 2 && letters >= 1 && /^[a-z0-9]+$/i.test(t);
}

/** 원본 품번 — 명시 값이 품번 모양이면 그것, 아니면 원본 상품 URL 마지막 칸의 품번 모양 토큰. */
export function resolveSimpleOriginCode(origin: SimpleSameOrigin): string | null {
  const given = (origin.code ?? "").replace(/-/g, "").trim();
  if (given && looksLikeCode(given)) return given.toUpperCase();
  const path = (origin.sourceUrl ?? "").split(/[?#]/)[0]!.replace(/\/+$/, "");
  const slug = path.slice(path.lastIndexOf("/") + 1);
  for (const tok of slug.split(/[-_]/)) if (looksLikeCode(tok)) return tok.toUpperCase();
  return null;
}

const NAME_STOP = new Set(["by", "the", "and", "for", "with", "kids", "baby", "new"]);

function nameTokens(title: string, brand: string): string[] {
  const b = new Set(fold(brand).split(/\s+/));
  return [...new Set((fold(title).match(/[a-z]{3,}/g) ?? []).filter((t) => !NAME_STOP.has(t) && !b.has(t)))];
}

function brandPresent(brand: string, c: SimpleSameCandidate): boolean {
  const hay = squash(`${c.brand ?? ""} ${c.title ?? ""} ${c.url ?? ""} ${c.domain ?? ""}`);
  if (hay.includes(squash(brand))) return true;
  const alias = lookupBrandAlias(brand);
  return alias != null && (c.title ?? "").includes(alias);
}

export function judgeSimpleSame(origin: SimpleSameOrigin, c: SimpleSameCandidate): SimpleSameResult {
  const brand = (origin.brand ?? "").trim();
  if (!brand || isExcludedOriginBrand(brand)) return { same: false };
  if (isExcludedCandidate({ brand: c.brand ?? null, url: c.url ?? null, title: c.title ?? null })) return { same: false };
  const code = resolveSimpleOriginCode(origin);
  if (!code) return { same: false };
  if (!brandPresent(brand, c)) return { same: false };
  const hay = squash(`${c.title ?? ""} ${c.url ?? ""}`);
  if (hay.includes(code.toLowerCase())) return { same: true, via: "CODE", code };
  const dropped = /^[A-Z][0-9]/.test(code) ? code.slice(1) : null;
  if (dropped && hay.includes(dropped.toLowerCase())) {
    const toks = nameTokens(origin.title ?? "", brand);
    /** 낱말 단위로 비교한다 — 「shirt」가 「sweatshirt」 안에 있다고 같은 이름이 아니다. */
    const words = new Set(fold(c.title).match(/[a-z]{3,}/g) ?? []);
    const hit = toks.filter((t) => words.has(t)).length;
    if (toks.length > 0 && hit >= Math.max(1, Math.ceil(toks.length / 2))) {
      return { same: true, via: "CODE_PREFIX_DROPPED", code };
    }
  }
  return { same: false };
}
