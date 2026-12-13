/**
 * 🔵 MI-CANDIDATE-FIRST-PASS(CPO 승인 2026-12-13) — 상세 페이지를 열기 «전» 목록 정보로 후보를 1차 분류한다.
 *
 * PASS    브랜드 호환 · 상품 유형 일치 · 영문 상품명 일치
 * HOLD    브랜드 호환(또는 미확인) · 상품 유형 일치 · 상품명 미확인(한글 음역 등) — 🔴 정답이 여기 있을 수 있다(Jasmina 실측)
 * EXCLUDE 브랜드 불일치 또는 상품 유형이 «둘 다 확인되고» 다름
 * 🔴 유형을 확인할 수 없는 후보는 추측으로 통과시키지 않는다(detailWorthy=false).
 * 🔴 코드 체계가 다른 품번은 이 단계에서 비교하지 않는다(매핑 미승인 · 불일치로도 쓰지 않는다).
 * 🔴 판정·가격·집계 입력이 아니다 — 상세 수집 «대상과 순서» 에만 쓴다.
 */
import type { ComparisonCandidate, ComparisonQuery } from "./types";

export type FirstPassClass = "PASS" | "HOLD" | "EXCLUDE";
export interface FirstPassResult {
  cls: FirstPassClass;
  detailWorthy: boolean;
  /** 상세 수집 우선순위(높을수록 먼저). 판정 점수가 아니다. */
  priority: number;
  reasons: string[];
}

const TYPE_WORDS: readonly (readonly [string, string])[] = [
  ["윈드브레이커", "jacket"], ["코트", "coat"], ["자켓", "jacket"], ["재킷", "jacket"], ["원피스", "dress"], ["블라우스", "blouse"],
  ["팬츠", "pants"], ["바지", "pants"], ["스커트", "skirt"], ["가디건", "cardigan"], ["스웨터", "sweater"], ["니트", "sweater"],
  ["조끼", "vest"], ["레깅스", "leggings"], ["양말", "socks"], ["타이즈", "socks"], ["비니", "hat"], ["모자", "hat"], ["버킷", "hat"],
  ["파우치", "bag"], ["토트백", "bag"], ["힙색", "bag"], ["가방", "bag"], ["티셔츠", "tee"], ["수영복", "swim"],
  ["점프수트", "jumpsuit"], ["롬퍼", "jumpsuit"], ["반바지", "shorts"],
  ["raincoat", "jacket"], ["coat", "coat"], ["manteau", "coat"], ["jacket", "jacket"], ["dress", "dress"], ["robe", "dress"],
  ["blouse", "blouse"], ["trouser", "pants"], ["pants", "pants"], ["skirt", "skirt"], ["cardigan", "cardigan"], ["sweater", "sweater"],
  ["vest", "vest"], ["legging", "leggings"], ["sock", "socks"], ["tights", "socks"], ["beanie", "hat"], ["pouch", "bag"],
  ["bag", "bag"], ["t-shirt", "tee"], ["swim", "swim"], ["jumpsuit", "jumpsuit"], ["shorts", "shorts"],
];

/** 제목 끝 코드(`-LM26KACOA0300CRM`)는 유형어 판별에서 뺀다. */
export function productTypeOf(text: string | null | undefined): string | null {
  const s = (text ?? "").replace(/-[A-Z0-9]{6,20}\s*$/, "").toLowerCase();
  for (const [w, t] of TYPE_WORDS) if (s.includes(w)) return t;
  return null;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z가-힣]/g, "");
function brandCompatible(a: string | undefined, b: string | null | undefined): boolean | null {
  const x = norm(a), y = norm(b);
  if (!x || !y) return null;
  return x.includes(y) || y.includes(x);
}

/** 원본 상품명의 첫 고유 단어(영문 4자 이상) — 예: 「Jasmina Coat」 → jasmina. */
function originNameToken(title: string): string | null {
  const w = (title.match(/[A-Za-z]{4,}/g) ?? []).map((t) => t.toLowerCase()).find((t) => productTypeOf(t) === null);
  return w ?? null;
}

/** 상품 단위 코드(`GRI-W26-R0300`)의 시즌을 후보 제목 표기(`AW26`/`SS26`)로. */
function seasonLabel(code: string | null | undefined): string | null {
  const m = /-([WS])(\d{2})-/.exec(code ?? "");
  return m ? `${m[1] === "W" ? "AW" : "SS"}${m[2]}` : null;
}

/**
 * 후보 제목이 라인을 «명시» 할 때만 읽는다. 「Baby Blue」 같은 색상명은 라인이 아니다(포레포레 104건 실측 4건).
 * 둘 다 나오거나 아무것도 없으면 null(추측하지 않는다).
 */
export function candidateLineOf(title: string): "KID" | "BABY" | null {
  const t = title.toLowerCase().replace(/baby\s+(blue|pink|yellow|green|rose|lilac|mint)/g, "");
  const baby = /베이비|\bbabies\b|\bbaby\b|\binfant\b/.test(t);
  const kid = /키즈|\bkids?\b/.test(t);
  return baby === kid ? null : baby ? "BABY" : "KID";
}

export function classifyCandidateFirstPass(query: ComparisonQuery, c: ComparisonCandidate): FirstPassResult {
  const reasons: string[] = [];
  const brand = brandCompatible(query.brand, c.brand);
  if (brand === false) return { cls: "EXCLUDE", detailWorthy: false, priority: 0, reasons: ["브랜드 불일치"] };
  const ot = query.facts?.categoryText ? productTypeOf(query.facts.categoryText) ?? productTypeOf(query.title) : productTypeOf(query.title);
  const ct = productTypeOf(c.title);
  if (ot && ct && ot !== ct) return { cls: "EXCLUDE", detailWorthy: false, priority: 0, reasons: [`상품 유형 충돌 ${ot}↔${ct}`] };
  const cl = candidateLineOf(c.title);
  if (query.originProductLine && cl && cl !== query.originProductLine) {
    return { cls: "EXCLUDE", detailWorthy: false, priority: 0, reasons: [`라인 충돌 ${query.originProductLine}↔${cl}`] };
  }
  const typeSame = !!ot && ot === ct;
  const nameTok = originNameToken(query.title);
  const nameHit = !!nameTok && c.title.toLowerCase().includes(nameTok);
  const season = seasonLabel(query.originProductLevelCode);
  const seasonHit = !!season && c.title.includes(season);
  const slugTokens = (query.sourceUrl ? (query.sourceUrl.split("/").pop() ?? "").toLowerCase().split(/[-_]/) : []).filter(
    (t) => t.length >= 4 && t !== nameTok && productTypeOf(t) === null,
  );
  const lowerTitle = c.title.toLowerCase();
  const slugHits = slugTokens.filter((t) => lowerTitle.includes(t)).length;
  if (brand === null) reasons.push("브랜드 확인 불가");
  reasons.push(typeSame ? `유형 ${ot} 일치` : "유형 확인 불가");
  if (nameHit) reasons.push(`영문 상품명 ${nameTok} 포함`);
  const cls: FirstPassClass = brand === true && typeSame && nameHit ? "PASS" : "HOLD";
  return {
    cls,
    detailWorthy: typeSame,
    priority: (nameHit ? 1 : 0) + (seasonHit ? 1 : 0) + slugHits,
    reasons,
  };
}
