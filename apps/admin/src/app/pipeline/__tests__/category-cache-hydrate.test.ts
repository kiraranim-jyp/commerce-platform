import { describe, expect, it } from "vitest";
import { CATEGORY_RULES_VERSION } from "@commerce/category";
import { resolveCategoryCacheAction } from "../category-cache-hydrate";

/**
 * P-13C-2 STEP3-B-UI 야간 버그수정(2026-09-01) STEP D — CPO가 지정한 6개
 * 회귀 케이스. 이 중 D-3(READY+REJECT+candidates:[])이 CPO가 최우선으로
 * 의심한 "캐시 없음으로 오판하는지"를 직접 검증한다. 실측 결과 이 판단
 * 로직 자체는 처음부터 맞았고(별도 조사로 확인 — 실제 버그는 page.tsx가
 * 서버 응답을 버려서 캐시가 애초에 client state에 도달하지 못한 것),
 * 그래도 회귀 방지를 위해 6개 케이스를 전부 고정한다.
 */
describe("resolveCategoryCacheAction", () => {
  it("D-1: READY + AUTO_SELECT — candidates를 그대로 hydrate하고 재조회하지 않는다", () => {
    const action = resolveCategoryCacheAction({
      sourceUrlKey: "k",
      rulesVersion: CATEGORY_RULES_VERSION,
      status: "READY",
      candidates: [{ categoryCode: 100, categoryName: "티셔츠", score: 98 }],
      resolverDecision: "AUTO_SELECT",
      similarityScore: 98,
      evidence: [],
      resolvedAt: "2026-09-01T00:00:00.000Z",
    });
    expect(action.kind).toBe("hydrate");
    if (action.kind !== "hydrate") throw new Error("unreachable");
    expect(action.candidates).toHaveLength(1);
    expect(action.candidates[0]?.id).toBe("100");
    expect(action.resolverDecision).toEqual({ decision: "AUTO_SELECT", score: 98 });
  });

  it("D-2: READY + RECOMMEND — candidates를 hydrate한다", () => {
    const action = resolveCategoryCacheAction({
      sourceUrlKey: "k",
      rulesVersion: CATEGORY_RULES_VERSION,
      status: "READY",
      candidates: [
        { categoryCode: 200, categoryName: "원피스", score: 80 },
        { categoryCode: 201, categoryName: "치마", score: 55 },
      ],
      resolverDecision: "RECOMMEND",
      similarityScore: 80,
      evidence: ["title match"],
      resolvedAt: "2026-09-01T00:00:00.000Z",
    });
    expect(action.kind).toBe("hydrate");
    if (action.kind !== "hydrate") throw new Error("unreachable");
    expect(action.candidates).toHaveLength(2);
    expect(action.resolverDecision).toEqual({ decision: "RECOMMEND", score: 80 });
  });

  it("D-3(★최우선): READY + REJECT + candidates:[] — 캐시 없음으로 오판하지 않고 hydrate로 처리해 재조회를 막는다", () => {
    const action = resolveCategoryCacheAction({
      sourceUrlKey: "k",
      rulesVersion: CATEGORY_RULES_VERSION,
      status: "READY",
      candidates: [],
      resolverDecision: "REJECT",
      similarityScore: null,
      evidence: [],
      resolvedAt: "2026-09-01T00:00:00.000Z",
    });
    expect(action.kind).toBe("hydrate");
    if (action.kind !== "hydrate") throw new Error("unreachable");
    expect(action.candidates).toEqual([]);
    expect(action.resolverDecision).toEqual({ decision: "REJECT", score: 0 });
  });

  it("D-4: 캐시 없음(undefined) — fetch로 실제 API를 호출해야 한다", () => {
    const action = resolveCategoryCacheAction(undefined);
    expect(action.kind).toBe("fetch");
  });

  it("D-5: FAILED — 자동 재시도(fetch)로 빠지지 않고 실패로 처리한다", () => {
    const action = resolveCategoryCacheAction({
      sourceUrlKey: "k",
      rulesVersion: CATEGORY_RULES_VERSION,
      status: "FAILED",
      failureReason: "쿠팡 서버 오류",
      resolvedAt: "2026-09-01T00:00:00.000Z",
    });
    expect(action.kind).toBe("failed");
    if (action.kind !== "failed") throw new Error("unreachable");
    expect(action.traceLine).toContain("쿠팡 서버 오류");
  });

  it("D-6: PENDING — 동시 호출 방지를 위해 자동 재호출(fetch)하지 않는다", () => {
    const action = resolveCategoryCacheAction({ sourceUrlKey: "k",
      rulesVersion: CATEGORY_RULES_VERSION, status: "PENDING" });
    expect(action.kind).toBe("pending");
  });

  /**
   * P-13C-2 NEXT Sprint 2(CPO 지시, 2026-09-01) — 야간 조사에서 실측 재현된
   * 잔여 레이스: page.tsx의 백그라운드 캐시 확보 요청이 아직 안 끝난 상태를
   * priming=true로 넘긴다. 이때는 cache가 undefined든 뭐든 무조건
   * "waiting"이어야 한다 — "캐시 없음"(fetch)으로 오판하면 그 시점에 실
   * API가 호출되고, 곧이어 캐시가 도착해도 CommerceWorkspace의 ref가 이미
   * 잠겨서 다시는 재평가되지 않는다(D-8이 그 잠금 회피 계약을 검증한다).
   */
  it("D-7: priming=true — 캐시가 undefined여도 fetch로 오판하지 않고 waiting으로 기다린다", () => {
    const action = resolveCategoryCacheAction(undefined, true);
    expect(action.kind).toBe("waiting");
  });

  it("D-8: priming=true — 이미 READY 캐시가 있어도 우선 waiting을 반환한다(호출 측이 ref를 잠그지 않게)", () => {
    const action = resolveCategoryCacheAction(
      {
        sourceUrlKey: "k",
      rulesVersion: CATEGORY_RULES_VERSION,
        status: "READY",
        candidates: [{ categoryCode: 100, categoryName: "티셔츠", score: 98 }],
        resolverDecision: "AUTO_SELECT",
        similarityScore: 98,
        evidence: [],
        resolvedAt: "2026-09-01T00:00:00.000Z",
      },
      true,
    );
    expect(action.kind).toBe("waiting");
  });

  it("D-9: priming=false(기본값) — 기존 D-1~D-6과 동일하게 동작한다(회귀 없음)", () => {
    const action = resolveCategoryCacheAction(undefined, false);
    expect(action.kind).toBe("fetch");
  });

  it("D-7(CATEGORY-QUALITY-02): 이전 규칙 버전(또는 버전 없음)으로 만든 추천은 재사용하지 않고 새로 추천한다", () => {
    const old = {
      sourceUrlKey: "k",
      status: "READY" as const,
      candidates: [{ categoryCode: 1, categoryName: "니트", score: 98 }],
      resolverDecision: "AUTO_SELECT" as const,
      similarityScore: 98,
      evidence: [],
      resolvedAt: "2026-12-31T00:00:00.000Z",
    };
    expect(resolveCategoryCacheAction(old).kind).toBe("fetch");
    expect(resolveCategoryCacheAction({ ...old, rulesVersion: "old" }).kind).toBe("fetch");
    expect(resolveCategoryCacheAction({ ...old, rulesVersion: CATEGORY_RULES_VERSION }).kind).toBe("hydrate");
  });
});
