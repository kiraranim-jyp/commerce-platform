# 🪪 전략 자료 **우선 기준** — 한 장 카드 (2026-12-11)

> 🟢🟢 **문서들이 스스로 관계를 적어 뒀다 — 판정이 필요 없다.** 아래는 **명문 근거**다.
> 🔴 CTO 가 만든 순위가 아니다.

---

## §1 🔴 명문 근거 세 줄 — 이것이 우선순위의 전부다

```
① docs/START-HERE.md:2320
   「🔵🔵🔵 **최상위 기준** `docs/STANDARD-V1.md` — 충돌하면 **표준이 이긴다** ·
     조항은 CTO 가 안 고친다」

② CLAUDE.md:631
   「🔴🔴 **이 헌장(§12 포함)·START-HERE·메모리가 표준과 충돌하면 «표준» 이 이긴다.**」

③ docs/NEXT-SESSION-B38.md:320 · :2460  — **보호 문서 수정 금지** 목록
   `docs/START-HERE.md` · `docs/STANDARD-V1.md` · `CLAUDE.md` · `docs/CEO-GT-LEDGER-…md`
   🔵 즉 **B38 이(그 안의 §0-ARCH01 포함) 그 넷을 자기보다 위로 «스스로» 인정했다**
```

🔵 **그래서 「STANDARD-V1 ↔ §0-ARCH01 중 누가 위냐」는 이미 닫혀 있다** —
ARCH01 은 B38 **안의 절**이고, B38 이 STANDARD-V1 을 **고치지 못하는 보호 문서로 선언**했다.
🔴 ARCH01 의 「최상위 전략 기준」은 **규범의 최상위가 아니라 «작업 선택»의 최상위** 다.

---

## §2 🟢 두 축으로 보면 충돌이 사라진다 — **층이 다르다**

| 질문 | 답하는 문서 | 성격 |
|---|---|---|
| **무엇이 옳은가**(규범) | `docs/STANDARD-V1.md` | 🔵🔵🔵 **최상위 · 충돌 시 승** |
| **무엇을 만드는가**(전략·아키텍처) | `§0-ARCH01` · `§0-ARCH03` (B38 안) | 작업 선택의 최상위 |
| **어떻게 일하는가**(운영) | `CLAUDE.md` + `§0-EXEC01` | 절차·금지·테스트 기준 |
| **지금 무엇을**(좌표) | `docs/START-HERE.md` → `B38 §0-NOW` | 유일한 진입점 → 활성 좌표 |
| **동일상품을 어떻게 가르는가** | `docs/CEO-GT-LEDGER-2026-11-08.md` | 🔴 **보호 문서**(CEO 원문) |
| **과거에 무엇이 있었나** | `MEMORY.md` · `docs/ARCHIVE-CLOSED-WU.md` | 🔴 기록 전용 |

🔴 **섞으면 틀리는 지점** — ARCH01 이 「이 작업을 해라」고 해도 **그 방법이 표준을 어기면
표준이 이긴다**. 반대로 표준은 **무엇을 먼저 할지 정해 주지 않는다**(그건 ARCH01/좌표다).

---

## §3 🔵 충돌 해결 순서 — 위에서 아래로 본다

```
1. docs/STANDARD-V1.md                    규범 최상위 (START-HERE·헌장이 명문으로 인정)
     └ 근거 자료 docs/STANDARD-V1-INPUT-CURRENT-BEHAVIOUR.md
2. docs/CEO-GT-LEDGER-2026-11-08.md        CEO 동일상품 판단 원문 (보호 문서)
3. CLAUDE.md                               작업 헌장 — §12 가 「현재 상태」의 유일한 출처
     🔴 「현재 스프린트·착수점·금지사항」은 §12 가 이기고, MEMORY 는 과거 기록 전용
        (CLAUDE.md:6390 — 「충돌하면 → §12 가 우선」)
4. docs/START-HERE.md                      유일한 진입점 (좌표를 «지정» 한다)
5. docs/NEXT-SESSION-B38.md                §0-NOW(현재 좌표) · §0-ARCH01/03 · §0-EXEC01
6. MEMORY.md · docs/ARCHIVE-CLOSED-WU.md   🔴 기록 전용 — 지시로 읽지 않는다
```

🔴 **보호 문서 넷은 CTO 가 고치지 않는다** — `STANDARD-V1` · `START-HERE` ·
`CLAUDE.md` · `CEO-GT-LEDGER`. 🟢 변경은 CPO 산출물이다.

---

## §4 🟡 CPO 복원 보조 자료 — **정본이 아니다**

이번에 만든 셋은 **읽고 버리는 복원용** 이고 위 §3 의 어느 칸에도 끼지 않는다.

```
docs/CPO-CATCHUP-2026-09-TO-12.md               147줄 · 3분   9월→12월 · 낡은 전제 9
docs/CPO-SAME-PRODUCT-AND-PERSISTENCE-RULES.md  233줄 · 10분  판정 기준 · 저장 규칙(코드 실측)
docs/CPO-STRATEGY-DIRECTION-2026-12-11.md       270줄 · 10분  CPO 최근 지시 원문
docs/CPO-DOC-PRECEDENCE.md                      이 문서       우선 기준 한 장
🔴 이 넷이 정본과 충돌하면 **정본이 이긴다.** 복원이 끝나면 §3 만 쓴다
```

---

## §5 🔵 한 줄 요약

> **규범은 `STANDARD-V1`, 좌표는 `START-HERE` → `B38 §0-NOW`, 그 사이의 모든 문서는
> 충돌 시 위 순서로 양보한다. 보호 문서 넷은 CTO 가 고치지 않는다.**

🔴 이 문서가 바꾼 것 — 코드 0 · 테스트 0 · DB 0 · 정본 문서 0.
