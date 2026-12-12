# WU-153 — 국내 사람 판정 «저장 경로» 검증

> 🔴 **운영 코드 변경 0 · DB 쓰기 0 · DB 조회 0 · 분석 실행 0 · 외부 호출 0 ·
> migration 0 · Push/PR/Merge/배포 0 · 사용자 worktree 접근 0.**
> 브랜치 `rodm-01-readonly-measurement` · 기준 HEAD `34f13f1a` · 작업트리 clean 에서 시작.

---

## 1. 결론 한 줄

> **저장 경로는 설계대로 작동한다. 그런데 그 앞단에서 후보 하나가 «화면의 원상품 품번 칸»
> 때문에 검토 대기에서 빠지고, 뒤단에서 사람 판정이 가격 tier 로 반영되려면 «다음 분석 1회»
> 가 필요하다.**

🔴 그리고 **국내 후보에 사람 판정이 저장된 적이 한 번도 없다**(운영 덤프 0/88 · 2026-11-19 기준).
🔴 그것이 「경로 결함」인지 「아직 안 눌렀다」인지는 **이 덤프로 가를 수 없다**(§11).

---

## 2. 🔴🔴🔴 STEP 1 정정 — 검토 대기는 **40 이 아니라 39** 다

WU-152 가 「검토 대기 40건」을 적었다. 🔴 **그 숫자는 운영 화면의 축이 아니다.**

```
저장·이력 축   candidate-reviews/route.ts `resolveOrigin`
               → buildProductIdentityDna(product).brandModelCode
                 (resolveBrandModelCode: ⒜ 설명 라벨 → ⒝ 제목 → ⒞ URL slug)
화면 자격 축   CommerceWorkspace:3783  originIdentity.modelCode = **product.sku?.value**
               → MarketPriceComparison  originForEligibility.modelCode
               → selectReviewQueue → evaluateCandidateEligibility(originModelCode)
```

🔴 `sku` 가 비면 화면 축은 **null** 이고 `CODE_LINK` 게이트가 발화하지 않는다 —
**후보 제목에 원상품 품번이 그대로 적혀 있어도** 그렇다.

| 축 | 자격 | 검토 대기(KR) |
|---|---|---|
| dna 축(WU-152) | `{ELIGIBLE: 41}` | **40** |
| 🔴 **화면 축(운영)** | `{ELIGIBLE: 40, EXCLUDED: 1}` | **39** |
| 자격 인자 미전달 | — | 40 |

🔴 **그 1건의 정체**(H-3 · 실제 운영 행):
```
후보 제목   [BOBO CHOSES]T-Shirt - **B226AC009** - 미니부띠끄 miniboutique
화면이 읽는 origin_sku   **""**(빈 문자열)
운영 Identity owner      dna.brandModelCode = **B226AC009**
⟹ 자격 사유가 **BRAND_ONLY_NO_IDENTITY + BRAND_LINK** → **EXCLUDED**
   (「브랜드만 같고 품번·상품명·상세설명 연결 근거가 없습니다」)
```

🔴 **분모를 적는다** — `origin_sku` 공백 스냅샷 **122 중 79(64.8%)** ·
KR 후보 보유 스냅샷 **35 중 9** · 그 9개의 KR 행 **10**.
🟢 **그런데 현재 피해는 1건이다** — 나머지 9건은 `NAME_LINK`(영문 상품명)로 통과한다.
🔴 「64.8% 가 막힌다」로 적지 않는다.

🔴 **CTO 가 고치지 않았다** — 선택기에 넘기는 칸을 바꾸면 **자격 산출이 바뀐다** ⟹
CPO §5(판정 정책 변경 금지)와 인접한 결정이다. 🔴 그리고 CommerceWorkspace 주석이
`sku` 를 고른 이유를 적어 뒀다(「제조사 품번으로 단정하지 않는다」) — 그 판단을 뒤집지 않았다.

🟢 **마운트 DOM 축은 그대로 PASS** 다 — WU-152 D-1(실제 저장 제목으로 검토 대기 영역 ·
판정 버튼 렌더)은 유효하다. 바뀐 것은 **건수** 다.

---

## 3. STEP 2 — 화면이 요청을 «구성» 하는가 🟢 PASS

```
CandidateSelect(MarketPriceComparison:2584)
  → api.onReview(row.discoveredUrl, v, { candidate: reviewContextOf(row) })
  → useCandidateReview.onReview
     ① 낙관적 칠하기 → ② 🔴 `if (!snapshotId) return;` (fetch «앞») →
     ③ POST /api/price-history/{id}/candidate-reviews
        body = { candidateUrl, humanVerdict, humanNote?, candidate? } — **네 칸**
     ④ 실패하면 **되돌리고** `ERROR` 를 화면이 말한다
배선  CommerceWorkspace `snapshotId={snapshotId}` → `useCandidateReview(snapshotId)`
      → `<ReviewQueueSection … api={reviewApi} />`   🟢 `enabled:false` 없음
```

🔴 **`reviewContextOf` 는 여섯 칸만 보낸다** — `domain · title · market · imageUrl ·
priceAmount · priceCurrency`. 판정 칸(`systemVerdict`·`matchTruth`·`priceTier`·
`blockers`·`matchReasons`·`priceStatus`)은 **보내지 않는다**.
🟢 그것이 맞다 — 그 값의 owner 는 운영 산출이고 화면이 만들어 보내면 안 된다.
🔴 **대가** 는 §4 의 A-3 에 있다(INSERT 로 «처음 생기는» 행은 복원 재료가 빈다).

---

## 4. STEP 3·4 — 입력 검증과 저장 동작 🟢 PASS (비파괴)

🔴 **supabase 를 stub 으로 바꿔 운영 함수를 «직접» 불렀다** — 네트워크·DB 에 닿지 않는다.
그 선택의 이유: WU-131 의 핵심 계약은 **UPDATE payload 의 칸 목록** 으로만 증명된다.

| 단언 | 결과 |
|---|---|
| 400 게이트 둘이 `saveHumanVerdict` **앞** 에 있다 | 🟢 |
| 네 상태(`SAME/SIMILAR/DIFFERENT/UNDECIDED`) 밖은 거절 | 🟢 |
| 기존 행 → **UPDATE** · payload **정확히 넷**(`human_verdict`·`human_note`·`reviewed_at`·`last_seen_at`) | 🟢 |
| UPDATE 에 `system_*`·`price_tier`·`blockers`·`source`·`market` **없음** | 🟢 |
| 기존 행 있으면 **INSERT 가 돌지 않는다**(행이 둘이 되지 않는다) | 🟢 |
| 신규 → **INSERT** · `candidate_url` 이 `reviewKey` 로 접힌다(`srsltid` 제거) | 🟢 |
| `source` 기본값 **SELLER_URL** · 호출부가 주면 `DOMESTIC_LISTING` 그대로(위장 0) | 🟢 |
| 경쟁 삽입 **23505** → 재조회 후 UPDATE(셀러 클릭을 잃지 않는다) | 🟢 |

🔴 **A-3 — INSERT 행은 «반쪽» 이다.** 화면이 여섯 칸만 보내므로 그 행에는
`price_status`·`match_reasons`·`price_tier`·`system_verdict`·`match_truth` 가 **없고**
`sold_out` 은 **보낼 칸 자체가 없다**(`CandidateContextInput` 에 없다).
🟢 운영에서는 보통 `recordSeenCandidates` 가 행을 먼저 만들어 두므로 **UPDATE 경로** 다 —
그 사실은 §6 이 운영 덤프로 잰다.

---

## 5. STEP 5 — 실제 DB 쓰기 🟢 0

`git status` clean(새 테스트 1건만 untracked) · DB 조회 0 · 외부 호출 0 ·
🟢 보호 29건 **해시 29/29 불변**(WU-152 복원 기준 `docs/WU-152-RESTORE-HASHES.txt`) ·
🟢 fixtures/preserved 전체 **합성 해시 불변**(측정 전후 동일).

---

## 6. STEP 6 — `listSnapshotVerifiedSameKeys` → EXACT 승격

```
POST /check:200  listSnapshotVerifiedSameKeys({snapshotId, workspaceId})
                   .eq("snapshot_id") · .eq("human_verdict","SAME")  🔴 origin_code 축 없음
                   다른 workspace 버림 · 운영 공용(null)은 통과 · 키는 **reviewKey 정규화**
  → runner:2512  priceTierWithVerifiedSame({url, autoTier, verifiedSameUrlKeys})
                   🟢 순수함수 · 단조(**내리지 않는다**) · 같은 정규화기로 접어 비교
  → runner:2491  ceoConfirmedSame — **같은 집합·같은 키 함수** (화면 분류와 어긋나지 않는다)
  → recordSeenCandidates  그 **승격된 tier** 가 DB 에 저장된다
```

🟢 위 전부 비파괴로 단언됐다(E-1 ~ E-4).

🔴🔴 **그런데 재진입 경로는 승격하지 않는다** (E-3):
```
toSavedCandidateRows   ceoConfirmedSame: r.humanVerdict === "SAME"   🟢 복원된다
                       priceTier: r.priceTier                        🔴 **저장값 그대로**
                       (그 파일에 `priceTierWithVerifiedSame` 참조 **0**)
⟹ 셀러가 「동일상품」을 누른 «직후» 재진입하면
   사람 판정은 복원되는데 **가격 tier 는 다음 분석 1회까지 안 바뀐다.**
```
🔴 이것이 구조적 결함인지 의도된 분리인지는 **CPO 판정 사안** 이다 — 저장분 경로는
「값을 만들지 않는다」가 그 파일의 계약이고, 승격은 「값을 만드는 것」에 가깝다.
🟢 지금 상태를 계약으로 **잠갔다** — 고치면 E-3 의 마지막 두 단언이 **FAIL 로 뒤집힌다**(수정의 증거).

---

## 7. STEP 7 — MI CASE 변화 ⚪ **NOT TESTED** (CPO 지시대로)

실제 저장과 재분석이 승인되기 전까지 측정하지 않는다. 🔴 추정치도 적지 않는다.

---

## 8. 🔴 운영 실측 — 국내 후보에 사람 판정이 **0건** 이다

운영 `candidate_reviews` 읽기 전용 덤프(381행 / 122 스냅샷 / **2026-10-20 ~ 2026-11-19**):

```
국내 생산자 행(WEB_SEARCH 54 + DOMESTIC_LISTING 34) = **88**
  🟢 보존 재료가 **전부 있다** — title 88/88 · domain 88/88 · system_verdict 88/88 ·
     price_tier 88/88 · price_status 88/88 · match_reasons 88/88
  🔴🔴 human_verdict **0/88**
market KR = **41** → human_verdict **0/41**
사람 판정 보유 **39행** 의 출처 — OVERSEAS_AUTO 17 · SELLER_URL 5 · GT_IMPORT 17
                        시장 — OVERSEAS 17 · null 22 · 🔴 **KR 0**
```

🟢 **migration 082 는 적용돼 있다** — 그 행들이 존재하는 것이 직접 증거다
(079 의 `source` CHECK 는 `WEB_SEARCH`/`DOMESTIC_LISTING` 을 담지 못한다).
🔴 **그래서 낡은 주석 둘을 정정해야 한다** — `use-candidate-review.ts:44-49` 와
`candidate-review.ts:601` 의 「079 CHECK 가 국내를 금지해 기록 경로가 막혀 있다」는
**더 이상 사실이 아니다**(주석만 · 동작은 영향 없음 · 🔴 이번에 고치지 않았다).

---

## 9. 🔴 발견 목록 — 등급을 갈라 적는다

| | 발견 | 등급 | 고쳤나 |
|---|---|---|---|
| F1 | 화면 자격 축(`sku`)이 운영 Identity 축(`dna.brandModelCode`)과 다르다 ⟹ 검토 대기 **40 → 39** | 🔴 **배선 결함** | ❌ CPO 사안 |
| F2 | 저장 경로(검증·UPDATE·INSERT·23505)는 설계대로 동작한다 | 🟢 정상 | — |
| F3 | 국내 후보에 사람 판정 **0/88**(2026-11-19 기준) | 🔴 **측정불가 분기** | ❌ |
| F4 | 재진입 경로가 EXACT 승격을 하지 않는다(사람 판정 → tier 는 **다음 분석 1회** 필요) | 🟡 판정 사안 | ❌ |
| F5 | `SavedCandidateRow` 타입에 `ceoConfirmed*` **선언이 없다**(값은 JSON 으로만 산다) | 🟡 **구조적 취약** | ❌ |
| F6 | `resolveOrigin` 이 `buildProductIdentityDna` 를 try 없이 부른다 ⟹ `color` 없는 레거시 스냅샷에서 GET/POST **500** | 🔴 **구조적 위험** | ❌ |
| F7 | 주석 둘이 낡았다(「079 CHECK 가 국내를 금지」) | 🟢 문서 | ❌ |
| F8 | 라이브 경로에서 복원 키가 어긋날 수 있다(`row.discoveredUrl` 원시 ↔ 이력 키 정규화) | 🟡 상한만 측정 | ❌ |

🔴 **F5 의 의미** — 값은 응답이 JSON 이라 화면까지 **살아서 간다**
(클라이언트 타입 `GeminiTransientRow` 가 그 칸을 알고 소비자는 `mi-same-candidates.ts:100`).
🔴 그러나 생산자 타입이 모르므로, 누군가 `SavedCandidateRow` 로 타입을 적고 `.map()` 으로
칸을 옮기면 **사람 판정이 조용히 사라진다** — WU-137 의 그 함정이다.
🟢 typecheck 가 내 하니스에서 그것을 **먼저 잡았다**(그래서 찾았다).

🔴 **F8 의 상한** — provider 원시 산출 고유 URL 중 `reviewKey(u) !== u` 인 것이 **다수**
(`?srsltid=` 등 추적 파라미터). 🔴 「라이브 행이 실제로 어느 꼴을 들고 있는가」는
분석 실행 없이 **측정 불가** 다 ⟹ 발생 건수가 아니라 **어긋날 수 있는 상한** 이다.
🟢 저장분 경로는 어긋나지 않는다(표시 행의 키가 저장 키 그대로다 · D-3).

---

## 10. 완료 조건 7항 판정

| | 항목 | 판정 |
|---|---|---|
| 1 | 실제 화면에서 검토 대기 후보 표시 재확인 | 🟡 **PARTIAL / 정정** — 영역·버튼 PASS · 건수는 **39**(40 이 아니다) |
| 2 | `CandidateSelect` 가 실제 요청을 구성한다 | 🟢 **PASS** |
| 3 | POST API 입력 검증·저장 로직 | 🟢 **PASS** |
| 4 | 운영 함수 직접 호출 하니스로 비파괴 검증 | 🟢 **PASS** (계약 27 · 변이 13) |
| 5 | 실제 DB 쓰기 금지 | 🟢 **PASS** — 쓰기 0 · 해시 불변 |
| 6 | `listSnapshotVerifiedSameKeys` + EXACT 승격 경로 | 🟡 **PARTIAL** — 질의·순수함수·키 축 PASS · **재진입 미승격 발견** · 운영 발화 **미실측** |
| 7 | 최종 MI CASE 변화 | ⚪ **NOT TESTED** (CPO 지시) |

---

## 11. 🔴 측정 불가 — 0 으로 적지 않는다

```
① 「국내 사람 판정 0/88」이 **사용 부재인지 경로 결함인지** — 가를 수 없다.
   🟢 좁혀진 것: 082 적용됨 · CHECK 가 막지 않는다 · 저장 함수는 stub 에서 정상 ·
      대기열·버튼은 렌더된다 ⟹ 🔴 남은 후보는 ⒜ 아직 누르지 않았다
      ⒝ 덤프 시한(2026-11-19) «뒤» 에 배선이 바뀌었다 ⒞ 브라우저 단계 실패
      (로그인 뒤 화면은 CTO 가 볼 수 없다).
② 운영에서 `priceTierWithVerifiedSame` 이 **실제로 발화한 적이 있는가** — 분석 실행 없이 불가.
③ `color` 없는 레거시 스냅샷이 운영에 **몇 건인가** — 덤프에 canonicalProduct 가 없다.
④ 라이브 행의 `discoveredUrl` **실제 꼴** — 분석 실행 없이 불가.
⑤ 덤프 시한 **2026-11-19 이후** 의 모든 운영 상태.
```

---

## 12. 회귀 · 타입 · 변이

```
신규 계약   27 (A 5 · B 3 · C 2 · D 3 · E 4 · F 4 · G 2 · H 4)
            apps/admin/src/app/api/price-history/_lib/__tests__/wu153-human-verdict-save-path.test.ts
음성 대조   **13종 전부 FAIL → 바이트 동일 복구**
            M1 UPDATE 에 맥락 주입 · M2 저장 키 정규화 제거 · M3 source 위장 ·
            M4 23505 처리 제거 · M5 식별자 가드 무력화 · M6a 자격 키 정규화 제거 ·
            M6b 다른 workspace 수용 · M7 비교 키 정규화 제거 · M8 저장 핸들러 제거 ·
            M9 화면이 판정 칸 전송 · M10 humanVerdict 가드 제거 ·
            M11 브랜드만 맞는 후보 통과 · M12 대기열 자격 게이트 제거
관련 회귀   10 files / **164 passed · 0 failed**
typecheck   **14 = 기준선**(다섯 선재 파일 · 🔴 내 파일 **0**)
작업트리    clean · `origin/main...HEAD` = **0  16**(미push)
```

🔴🔴 **내 단언이 한 번 동어반복이었고 변이가 잡았다** — A-2 가 「저장 키가 정규화된다」를
**이미 정규화형인 운영 URL** 로 단언해서 M2(정규화 제거)가 **통과했다**.
🟢 추적 파라미터를 붙인 입력으로 바꿔 M2 가 **1 FAIL** 이 됐다.

🔴 **선재 결함 1건(이번 WU 와 무관 · CPO 결정대로 분리 기록)**
```
mce01-candidate-eligibility C-2  「원상품 품번 해석 수」 expected **115** / actual **112**
owner `385cce28`(origin/main · 2026-10-29) · 내 변경은 운영 `.ts` **0건**
⟹ WU-153 회귀 집계에서 **분리** 한다. 수정 승인 없음.
```

---

## 13. 🔵 CPO 결정 요청 — 🔴 **CTO 는 하나도 실행하지 않았다**

```
① **F1** — 화면이 선택기에 넘기는 원상품 품번을 운영 Identity owner
   (`dna.brandModelCode`)로 바꿀 것인가. 🔴 자격 산출이 바뀐다(검토 대기 39 → 40) ·
   🔴 `sku` 를 고른 기존 이유(「제조사 품번으로 단정하지 않는다」)와 충돌 여부를 CPO 가 가른다.
② **F4** — 재진입 경로의 EXACT 승격을 열 것인가(저장분 경로에 `priceTierWithVerifiedSame`
   을 적용), 아니면 「다음 분석 1회 필요」를 **의도된 분리** 로 확정할 것인가.
③ **F6** — `resolveOrigin` 에 방어를 넣을 것인가(그 500 은 저장과 복원을 **동시에** 죽인다).
④ **F3** — 「국내 판정 0건」을 가르기 위해 **무엇을 허용할 것인가**:
   ⒜ CEO 가 실제 화면에서 국내 후보 1건을 눌러 본다(운영 쓰기 1행 · 되돌리기 가능)
   ⒝ 아무것도 하지 않고 「미사용」으로 둔다.
   🔴 CTO 는 ⒜ 를 실행할 수 없다(로그인 뒤 화면).
```

🔴 **다음 단계로 ② 표기 차이 표시(CPO 채택)를 열려면 이 WU 의 F1 이 먼저다** —
그 화면이 「원상품 품번」으로 무엇을 보여줄지가 **같은 칸** 에서 나온다.
