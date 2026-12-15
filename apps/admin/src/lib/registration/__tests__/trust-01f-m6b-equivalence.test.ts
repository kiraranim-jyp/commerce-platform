/**
 * TRUST-01F 마감 스프린트 G — M6b 「등가 변이」 증명.
 *
 * 배경: STEP 5~7 커밋(26e281e)의 `matchOutgoingOptions` 는 같은 조건을 «두 줄» 로 검사했다.
 *   ⒜ hits = (tuple 일치 && variantId 일치) ; if (hits.length !== 1) 차단
 *   ⒝ if (tuple 일치 개수 !== 1) 차단                     ← 정규화 충돌
 *   M6b 는 ⒜ 를 `hits.length < 1` 로 바꿨는데 어떤 테스트도 실패하지 않았다.
 *   hits 는 tuple 일치 집합의 «부분집합» 이므로 hits ≥ 2 ⟹ tuple 일치 ≥ 2 ⟹ ⒝ 가 이미 차단한다.
 *   ⟹ 그 변이는 «등가 변이» 였다(판정이 바뀌는 입력이 존재하지 않는다).
 *
 * 이 파일이 내는 근거 셋:
 *   ① 옛 구현 ≡ 옛 구현+M6b — 무작위 입력 전수에서 결과가 «한 번도» 다르지 않다(등가 변이의 실증)
 *   ② 옛 구현 ≡ 새 구현(중복 제거판) — 리팩터가 판정을 바꾸지 않았다
 *   ③ 새 구현에서는 같은 위치의 변이(`sameTuple.length < 1`)가 «다른 결과» 를 낸다 — 이제 살아 있는 가드다
 *   그리고 무작위가 아닌 고정 반례로 ③ 의 입력 모양을 박아 둔다.
 */
import { describe, expect, it } from "vitest";
import {
  matchOutgoingOptions,
  normalizeOptionValues,
  type ConfirmedOptionPrice,
  type OutgoingOptionPrice,
} from "../price-confirmation";

type Result = ReturnType<typeof matchOutgoingOptions>;
const tupleKey = (v: Record<string, string>) => JSON.stringify(normalizeOptionValues(v));

/** 26e281e 의 구현 그대로(주석 제외). `m6b` 이면 ⒜ 를 `< 1` 로 바꾼 변이. */
function legacyMatch(outgoing: OutgoingOptionPrice[], confirmed: ConfirmedOptionPrice[], m6b = false): Result {
  const used = new Set<ConfirmedOptionPrice>();
  const pairs: { outgoing: OutgoingOptionPrice; confirmed: ConfirmedOptionPrice }[] = [];
  for (const o of outgoing) {
    const key = tupleKey(o.optionValues);
    if (key === "{}") return { ok: false };
    const hits = confirmed.filter((k) => tupleKey(k.optionValues) === key && (o.variantId ? k.variantId === o.variantId : true));
    if (m6b ? hits.length < 1 : hits.length !== 1) return { ok: false };
    if (confirmed.filter((k) => tupleKey(k.optionValues) === key).length !== 1) return { ok: false };
    if (used.has(hits[0])) return { ok: false };
    used.add(hits[0]);
    pairs.push({ outgoing: o, confirmed: hits[0] });
  }
  return { ok: true, pairs };
}

/** 현재 구현에 같은 자리 변이(`sameTuple.length !== 1` → `< 1`)를 넣은 사본. */
function currentWithM6b(outgoing: OutgoingOptionPrice[], confirmed: ConfirmedOptionPrice[]): Result {
  const used = new Set<ConfirmedOptionPrice>();
  const pairs: { outgoing: OutgoingOptionPrice; confirmed: ConfirmedOptionPrice }[] = [];
  for (const o of outgoing) {
    const key = tupleKey(o.optionValues);
    if (key === "{}") return { ok: false };
    const sameTuple = confirmed.filter((k) => tupleKey(k.optionValues) === key);
    if (sameTuple.length < 1) return { ok: false };
    const hit = sameTuple[0];
    if (o.variantId && hit.variantId !== o.variantId) return { ok: false };
    if (used.has(hit)) return { ok: false };
    used.add(hit);
    pairs.push({ outgoing: o, confirmed: hit });
  }
  return { ok: true, pairs };
}

/** 결과 비교 — ok 와, ok 면 (전송 인덱스 → 확정 인덱스) 대응까지 같아야 «같은 판정» 이다. */
function signature(r: Result, outgoing: OutgoingOptionPrice[], confirmed: ConfirmedOptionPrice[]): string {
  if (!r.ok) return "BLOCK";
  return "OK:" + r.pairs.map((p) => `${outgoing.indexOf(p.outgoing)}>${confirmed.indexOf(p.confirmed)}`).join(",");
}

/** 결정적 PRNG(mulberry32) — 재현 가능해야 증거다. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 충돌·중복·공백·NFD·id 불일치가 «자주» 나오도록 작은 값 공간에서 뽑는다. */
const VALUES = ["Red", " Red", "Red ", "Blue", "카키", "카키".normalize("NFD"), "", "M", "L"];
const KEYS = ["color", "size", " color"];
const IDS = [null, "v1", "v2", "v3"];

function genCase(r: () => number) {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const tuple = () => {
    const n = Math.floor(r() * 3); // 0~2 축
    const o: Record<string, string> = {};
    for (let i = 0; i < n; i++) o[pick(KEYS)] = pick(VALUES);
    return o;
  };
  const confirmed: ConfirmedOptionPrice[] = Array.from({ length: Math.floor(r() * 5) }, () => ({
    variantId: pick(IDS) ?? "vx",
    optionValues: tuple(),
    finalKrw: 10000,
  })) as ConfirmedOptionPrice[];
  const outgoing: OutgoingOptionPrice[] = Array.from({ length: Math.floor(r() * 5) }, () => {
    // 절반은 확정 옵션을 «베껴» 실제 대응이 생기게 한다
    if (confirmed.length && r() < 0.5) {
      const c = pick(confirmed);
      return { variantId: r() < 0.5 ? c.variantId : pick(IDS), optionValues: { ...c.optionValues }, priceKrw: 10000 };
    }
    return { variantId: pick(IDS), optionValues: tuple(), priceKrw: 10000 };
  });
  return { outgoing, confirmed };
}

const N = 50_000;

describe("G · M6b 등가 변이 증명(시드 고정 무작위 50,000건)", () => {
  it("① 옛 구현과 옛 구현+M6b 는 모든 입력에서 같은 판정이다 — 등가 변이", () => {
    const r = rng(20261215);
    let blocked = 0;
    let multiHit = 0;
    for (let i = 0; i < N; i++) {
      const { outgoing, confirmed } = genCase(r);
      const a = signature(legacyMatch(outgoing, confirmed), outgoing, confirmed);
      const b = signature(legacyMatch(outgoing, confirmed, true), outgoing, confirmed);
      expect(b, `case ${i}`).toBe(a);
      if (a === "BLOCK") blocked++;
      if (
        outgoing.some(
          (o) => confirmed.filter((k) => tupleKey(k.optionValues) === tupleKey(o.optionValues) && (o.variantId ? k.variantId === o.variantId : true)).length >= 2,
        )
      )
        multiHit++;
    }
    // 생성기가 실제로 「hits ≥ 2」 모양을 만들었다는 증거 — 이 입력이 0 이면 증명이 공허하다
    expect(multiHit).toBeGreaterThan(1000);
    expect(blocked).toBeGreaterThan(0);
    expect(blocked).toBeLessThan(N);
  });

  it("② 옛 구현과 새(중복 제거) 구현은 모든 입력에서 같은 판정이다 — 리팩터 무변경", () => {
    const r = rng(77);
    let okCount = 0;
    for (let i = 0; i < N; i++) {
      const { outgoing, confirmed } = genCase(r);
      const a = signature(legacyMatch(outgoing, confirmed), outgoing, confirmed);
      const b = signature(matchOutgoingOptions(outgoing, confirmed), outgoing, confirmed);
      expect(b, `case ${i}`).toBe(a);
      if (a.startsWith("OK")) okCount++;
    }
    expect(okCount).toBeGreaterThan(1000); // 통과 판정도 충분히 비교됐다
  });

  it("③ 새 구현에서 같은 자리 변이(`< 1`)는 판정을 바꾼다 — 이제 살아 있는 가드다", () => {
    const r = rng(4242);
    let diff = 0;
    for (let i = 0; i < N; i++) {
      const { outgoing, confirmed } = genCase(r);
      const a = signature(matchOutgoingOptions(outgoing, confirmed), outgoing, confirmed);
      const b = signature(currentWithM6b(outgoing, confirmed), outgoing, confirmed);
      if (a !== b) {
        diff++;
        expect(a).toBe("BLOCK"); // 변이는 «통과 방향» 으로만 틀어진다(차단 누락)
      }
    }
    expect(diff).toBeGreaterThan(0);
  });

  it("③-고정 반례 — 정규화로 같아지는 확정 옵션 둘(Red / ' Red ')에 전송 1개: 현재 구현 차단 · 변이 통과", () => {
    const confirmed = [
      { variantId: "v1", optionValues: { color: "Red" }, finalKrw: 10000 },
      { variantId: "v2", optionValues: { color: " Red " }, finalKrw: 12000 },
    ] as ConfirmedOptionPrice[];
    const outgoing: OutgoingOptionPrice[] = [{ variantId: null, optionValues: { color: "Red" }, priceKrw: 10000 }];
    expect(matchOutgoingOptions(outgoing, confirmed).ok).toBe(false);
    expect(currentWithM6b(outgoing, confirmed).ok).toBe(true);
    // 옛 구현은 ⒝ 줄이 같은 입력을 막았다 — 그래서 옛 M6b 가 살아남았다
    expect(legacyMatch(outgoing, confirmed).ok).toBe(false);
    expect(legacyMatch(outgoing, confirmed, true).ok).toBe(false);
  });
});
