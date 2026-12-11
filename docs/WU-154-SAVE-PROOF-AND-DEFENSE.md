# WU-154 — 국내 사람 판정 실측 · `resolveOrigin` 방어

> 🔴 **DB 쓰기 0 · DB 조회 0 · 분석 실행 0 · migration 0 · 외부 호출 0 ·
> Push/PR/Merge/배포 0 · 사용자 worktree 접근 0 · 보호 29건 해시 29/29 불변.**
> 운영 변경은 **1 파일**(`candidate-reviews/route.ts` 의 `resolveOrigin`) 뿐이다.

---

## 1. 결론 한 줄

> **STEP 4 는 닫혔다(방어 구현·검증 완료). STEP 1 은 대상 1건을 특정해 계약으로 고정했다.
> STEP 2·3 은 CEO 의 클릭 한 번을 기다린다 — 그리고 그 뒤의 DB 확인에는 CPO 결정 하나가
> 더 필요하다(§7).**

---

## 2. 🟢 STEP 4 — `resolveOrigin` 방어 (구현 완료)

### 2-1. 원인은 추정이 아니다 — 같은 클래스가 **운영에서 측정된 적이 있다**

```
IPES-D §2 실측(2026-11-06 · `product-identity-dna.ts:resolveIdentifier` 주석 원문):
  운영 스냅샷 **619건 중 `modelName` 키가 아예 없는 것 44건**
  ⟹ `product.modelName.value` 가 TypeError 로 던져 `buildProductIdentityDna` 가 실패
  ⟹ 🔴 그 44건은 **후보 발견이 한 건도 돌지 않았다**
  🟢 그 칸은 optional 접근으로 고쳐졌다
```

🔴 **그러나 남은 칸이 있다**(전수 확인 · `backfillCanonicalProduct` 가 **메우지 않는** 것):

| 칸 | 던지는 위치 | backfill 이 메우나 |
|---|---|---|
| `brand` | `buildProductIdentityDna` | ❌ |
| `color` | `buildProductIdentityDna` | ❌ |
| `title` | `buildProductIdentityDna` | ❌ |
| `price` | 🔴 **`backfillCanonicalProduct` 자신**(`raw.price.value`) | ❌ |
| `images`·`titleKo`·`sku`·`modelName` | — | 🟢 메움/옵셔널 |

### 2-2. 호출부 전수 — `resolveOrigin` 은 **비대칭** 이었다

```
🟢 try 안  check/route.ts:301 · :332 · :440 · :880 · trigger-domestic-price-check.ts:70
🔴 보호 0  **candidate-reviews/route.ts:35 (resolveOrigin)**  ← 이번에 막았다
🔴 보호 0  check/route.ts:985(`originForEligibility`) · SourceDataView.tsx:132(클라이언트)
           ⟹ 🔴 **이번 범위가 아니다**(CPO 가 `resolveOrigin` 으로 한정했다) · 보고만 한다
```

🔴 `resolveOrigin` 이 특별한 이유 — 그 route 의 **GET 과 POST 가 둘 다** 그것을 먼저 부른다
⟹ 던지면 **📚 이력 복원과 셀러 판정 저장이 같은 500 으로 동시에** 죽는다.

### 2-3. 고친 것 — 최소 수정 (운영 코드 **8줄** · 나머지는 주석)

```
✅ 스냅샷 없음 → 그대로 `null` → **404 동작 불변**
✅ 해석 성공 → **한 글자도 바뀌지 않는다**(같은 owner · 같은 대문자화)
✅ 해석이 던지면 → `{ originCode: null }` = **「모른다」** 로 두고 두 경로를 살린다
🔴 **조용히 삼키지 않는다** — `console.warn` 에 **스냅샷 id + 원인 메시지**
🔴 **다른 원상품으로 대체하지 않는다** — DB `sku` 폴백 **없음**
   (그것이 CPO 가 두 번 정정한 「DB `sku` ≠ 운영 `brandModelCode`」 혼용이다)
🔴 **식별 정책 변경 0** — `buildProductIdentityDna` 는 **그대로** 다
   (그 함수를 optional 로 바꾸면 44건류 스냅샷의 **후보 발견 산출** 이 함께 바뀐다 ⟹ 금지)
🔴 **대가를 적는다** — `originCode` 가 null 이면 이력 조회가 **snapshot 축만** 쓴다 ⟹
   `origin_code` 로만 매달린 과거 GT 는 그 스냅샷에서 보이지 않는다. 🟢 저장은 정상이다
```

### 2-4. 검증 — **운영 route 를 직접 부른다**(함수 단독 호출이 아니다)

🔴 이 결함의 본질이 「한 함수가 던지면 **둘이 같이** 죽는다」이므로 **route 핸들러**를 불렀다.
인증·스냅샷·데이터 계층만 stub 이고 **route 와 `resolveOrigin` 은 운영 코드 그대로** 다.

| | 단언 | 결과 |
|---|---|---|
| A-1 | 정상 입력 → GET **200** · `originCode = "B226AC009"`(제목에서 · DB `sku` 아님) · 경고 0 | 🟢 |
| A-2 | 정상 입력 → POST 저장이 **같은 품번** 으로 호출된다 | 🟢 |
| A-3 | 스냅샷 없음 → GET·POST **둘 다 404** · 데이터 계층 호출 0 · 경고 0 | 🟢 |
| B-1 | `color`/`brand`/`title`/`price` **각각** 없어도 GET **200** · `originCode` null | 🟢 ×4 |
| B-2 | 같은 네 경우에 **판정 저장이 된다**(origin_code null) | 🟢 ×4 |
| B-3 | 경고에 `snapshot=…` 과 사유가 **남는다** | 🟢 |
| B-4 | `sku` 가 있어도 **폴백하지 않는다**(`"SHOP-SKU-0001"` 아님) | 🟢 |
| C-1 | 레거시에서도 잘못된 입력은 **여전히 400** · 저장 호출 0 · 경고 0 | 🟢 |

🔴 **음성 대조 5종 전부 FAIL → 바이트 동일 복구**
```
N1 catch 가 다시 던진다(= 수정 이전 동작)  → **10 FAIL**  ← 결함이 실재했다는 직접 증거
N2 경고 제거(조용히 삼킨다)                → 1 FAIL (+ WU-153 G-1 1 FAIL = 둘이 같이 잡는다)
N3 DB `sku` 폴백                           → 9 FAIL (+ WU-153 G-1 = 합 10 FAIL)
N4 스냅샷 없음을 방어로 뭉갠다             → 1 FAIL
N5 성공 경로의 대문자화 제거               → 2 FAIL
```

🟡 **기존 계약 1건이 FAIL 했고 «의도된 변경» 이라 갱신·강화했다** —
WU-153 `G-1` 이 「라우트에 `try` 가 **없다**」를 사실로 잠가 뒀다. 🟢 뒤집힌 것이
**수정의 증거** 이고, 새 단언은 **네 가지를 같이** 본다(try · 경고 · `originCode: null` ·
`sku` 폴백 금지 · 404 축 보존). 🔴 소스 앵커는 행동을 증명하지 못하므로 §2-4 가 본체다.

---

## 3. 🔵 STEP 1 — CEO 테스트 대상 **1건** (계약으로 고정)

```
snapshot_id     4b55fdf3-68e1-4ced-b0b9-edcfeb25bf66
원상품          Hug Hairy Monster T-Shirt by Bobo Choses
                origin_brand "Bobo Choses" · 🟢 origin_sku **"B226AC009"**(채워져 있다)
후보            [[보보쇼즈] Hug Hairy Monster T-shirt **#226AC009**]
                https://www.donokids.com/shop/shopdetail.html?branduid=3362785&type=x&current_category=058
                donokids.com · **₩88,000** · priceStatus **VERIFIED_CURRENT**
시스템 판정     verdict **PRESUMED_SAME** · truth **TEXT_CONFIRMED** · tier **COMPARISON**
                blockers **["BRAND_UNCONFIRMED"]** · source **DOMESTIC_LISTING**
현재 사람 판정  🟢 **없다**(null) — 그래서 「새 저장」을 증명할 수 있다
```

🟢 **고른 이유 넷** — ⒜ KR · 미판정 ⒝ **화면 축(`sku`)이 채워져 있다** ⟹ WU-153 F1 과
섞이지 않는다 ⒞ tier 가 `COMPARISON` 이라 **검토 대기에 선다**(`EXACT` 는 「확정 SAME」으로
빠진다) ⒟ 그것이 **①(품번 표기 차이)의 바로 그 후보** 다 — 한 번의 클릭이 두 질문에 답한다.

🟢 **운영 선택기로 확인했다** — 그 스냅샷의 저장 행을 복원해 `selectReviewQueue(…, "KR",
화면 축)` 에 넣으면 **그 URL 이 대기열에 있다**(D-2).

### 🟢 `?resume=` 은 분석을 돌리지 않는다 (확인했다)

```
page.tsx 의 `/api/price-history/check` 호출은 **둘** 이고 둘 다 게이트 뒤다 —
  ⒜ :306  `if (suppliedUrls.length > 0)`  (북마크릿 `candidateUrls` 가 있을 때만)
  ⒝ :530  `isFirstInsert` 블록 (최초 스냅샷 생성 1회)
🟢 그리고 복원은 **GET** 이 한다 — `[snapshotId]/route.ts:32  restoreSavedCandidates: true`
⟹ 🟢 **`?resume=` 으로 열면 분석 없이 후보가 선다**(CPO 「분석 실행 금지」를 지킬 수 있다)
```

### 🟡 CEO 가 할 일 — **클릭 한 번**

```
① 열기   https://ttaejyo.vercel.app/pipeline?resume=4b55fdf3-68e1-4ced-b0b9-edcfeb25bf66
② 찾기   「📊 시장 판매 판단」 → `▸ 검토 대기 후보 N건` 펼치기 → 🇰🇷 국내 구역
         → **donokids.com** · 제목에 `#226AC009` · ₩88,000
③ 누르기 동일상품 / 유사 / 다름 / 보류 중 **대표님 판단으로 하나**  — 🔴 **한 번만**
④ 보기   그 버튼 옆 저장 상태가 **「저장됨」** 이 되는가 (「저장 중」·「실패」가 아닌가)
⑤ 새로고침(F5) 뒤 **그 선택이 남아 있는가**
🔴🔴 **「🔄 다시 분석」을 누르지 않습니다** — 그것이 분석 실행이고 CPO 가 금지했습니다.
🔴 다른 후보·다른 상품은 누르지 않습니다(승인 범위는 이 1건입니다).
```

---

## 4. STEP 2 — 운영 DB 저장 확인 🔴 **아직 못 했다 (CEO 클릭 대기)**

CEO 가 ③을 하기 전에는 **잴 것이 없다**. 🔴 「저장된다」로 미리 적지 않는다.

🟢 지금까지 확정된 것(WU-153) — 저장 함수는 운영 함수 직접 호출에서 정상이다
(UPDATE 는 사람 칸 넷뿐 · INSERT 는 `reviewKey` 로 접힘 · 23505 복구 · `source` 위장 0).
🔴 **운영 DB 왕복은 그 증거에 포함되지 않는다.**

---

## 5. STEP 3 — 재진입 확인 🔴 **아직 못 했다 (같은 이유)**

🟢 코드 축에서 **예상되는 결과는 이미 확정돼 있다**(WU-153 §6 · 계약으로 잠김):
```
human verdict  🟢 복원된다 (`toSavedCandidateRows` → `ceoConfirmedSame`)
tier           🔴 **저장값 그대로**(`COMPARISON`) — 재진입이 EXACT 를 만들지 않는다
EXACT 승격     🔴 **일어나지 않는다**(그 파일에 `priceTierWithVerifiedSame` 참조 0)
               ⟹ CPO ② 「자동 승격 불허」와 **일치** 한다
```
🔴 **그것을 「확인됐다」로 적지 않는다** — ④⑤의 화면 결과로 확인한다.

---

## 6. MI CASE 변화 ⚪ **미실행 / 미검증**

분석 실행이 금지되어 있으므로 측정하지 않았다. 🔴 추정치도 적지 않는다.

---

## 7. 🔴🔴 CPO 결정 1건 — **STEP 2 의 DB 확인 수단이 없다**

```
읽기 전용 DB 접속의 owner 는 `packages/database/.env` 다(메모 규약).
🔴 그 파일은 **사용자 체크아웃에만 있다** — 내 격리 worktree(`C:\wta3`)에는 없고,
   CPO 가 **사용자 worktree 접근을 금지** 했다.
🔴 그리고 그 env 를 **복사해 달라고 요청하지 않는다**(기존 메모 규약).
```

🟡 선택지 셋 — 🔴 **CTO 는 하나도 실행하지 않았다**:
```
⒜ CPO 가 **읽기 전용 질의 1회** 에 한해 사용자 체크아웃 실행을 허용한다
   (쓰기 0 · 파일 변경 0 · 아래 질의 그대로):
     select snapshot_id, candidate_url, source, human_verdict, human_note, reviewed_at,
            system_verdict, match_truth, price_tier, price_status, blockers, match_reasons,
            candidate_title, candidate_domain, market, price_amount, price_currency, last_seen_at
       from candidate_reviews
      where snapshot_id = '4b55fdf3-68e1-4ced-b0b9-edcfeb25bf66';
   🟢 그 한 질의가 D 표의 여섯 항목(저장 여부 · system 보존 · 중복 행 · 다른 snapshot 오염)을
      **한 번에** 답한다.
⒝ **화면 축 증거만** 받는다 — ④「저장됨」 + ⑤ F5 뒤 유지.
   🔴 그것은 「행이 생겼다」를 증명하지만 **「system_* 가 보존됐다」는 증명하지 못한다**.
⒞ 1회용 토큰 + probe route — 🔴 **배포가 필요하므로 금지 범위** 다.
```

---

## 8. 완료 보고 표 (CPO 지정 10항)

| 확인 항목 | 보고 |
|---|---|
| 국내 후보 화면 | 🟡 대상 1건 **특정·계약 고정** · 대기열 진입 **운영 선택기로 확인** · 🔴 실제 렌더는 CEO 확인 대기 |
| 사람 판정 제출 | 🔴 **미실행** — CEO 클릭 대기 |
| 운영 DB 저장 | 🔴 **미확인** — §7 결정 필요 |
| 기존 system 필드 | 🟢 **코드 축 PASS**(UPDATE payload 넷뿐 · 변이 M1 이 잡는다) · 🔴 운영 왕복 미확인 |
| 재진입 | 🟢 **코드 축 PASS**(human verdict 복원) · 🔴 운영 미확인 |
| EXACT | 🟢 **자동 승격 없음**(계약으로 잠김 · CPO ② 와 일치) |
| MI CASE | ⚪ **미실행 / 미검증** |
| `resolveOrigin` | 🟢 **원인·수정·회귀 완료** — §2 |
| 운영 영향 | 🟢 **DB 쓰기 0건** |
| Git | HEAD `072ec0fb` → 이 커밋 · 운영 **1 파일** + 테스트 2 + 문서 1 · 작업트리 **clean** · 미push |

---

## 9. 회귀 · 타입

```
신규 계약   17 (A 3 · B 10 · C 1 · D 3)  wu154-resolve-origin-defense.test.ts
갱신 계약   WU-153 G-1 (의도된 뒤집힘 · 5 단언으로 강화)
음성 대조   **5종 전부 FAIL → 복구**(N1 이 10 FAIL — 결함 실재 증거)
관련 회귀   11 files / **181 passed · 0 failed**
typecheck   **14 = 기준선**(다섯 선재 파일 · 내 파일 0)
fixtures    합성 해시 **불변** · 보호 29건 **29/29 불변**
선재 FAIL   `mce01 C-2`(115↔112) — CPO 결정대로 **분리 기록** · 손대지 않았다
```

---

## 10. 🔴 측정 불가 (0 으로 적지 않는다)

```
① 운영에 `brand`/`color`/`title`/`price` 가 없는 스냅샷이 **몇 건인가** —
   덤프에 canonicalProduct 가 없다. 🟢 같은 클래스의 선례는 **44/619**(modelName).
② 이 방어가 운영에서 **실제로 발화한 적이 있는가** — 로그를 읽어야 안다(배포 후).
③ 국내 사람 판정이 운영에서 저장되는가 — **CEO 클릭 + §7 결정** 뒤에 답한다.
④ 보호하지 않은 두 호출부(check/route:985 · SourceDataView:132)의 영향 —
   🔴 범위 밖이라 **재지 않았다**.
```
