# 📐 동일상품 비교 기준 · 저장 규칙 — **코드에서 읽은 현재 값** (2026-12-11)

> 🔵 **용도** — 「동일상품을 무엇으로 같다고 보는가」와 「무엇이 저장되는가」를
> 기억이 아니라 **운영 코드의 실제 값** 으로 복원한다.
> 🔴 모든 숫자·어휘는 파일·줄 번호와 함께 적었다. **추정값이 없다.**
> 🔴 이 문서는 **규범의 사본** 이고 규범 자체가 아니다 — 충돌하면 `docs/STANDARD-V1.md`.

---

# 1부. 동일상품 비교 기준

## §1-1 🔵 판정은 **네 층** 을 거친다 (섞으면 틀린다)

```
① crossSellerVerdict   판매처 간 «동일성» 판정   SAME / PRESUMED_SAME / SIMILAR / UNKNOWN / CONFLICT
                       (types.ts:98)
② matchTruth           식별 «근거의 등급»        EXACT_IDENTIFIER / STRONG_IDENTIFIER /
                       (match-truth-rank.ts:28) TEXT_CONFIRMED / SIMILAR / CONFLICT / INSUFFICIENT_EVIDENCE
③ priceTier            «가격 집계 자격»          EXACT / COMPARISON / REFERENCE / EXCLUDED
                       (domestic-product-link.ts:84)
④ 화면 표시 등급        셀러가 읽는 말            「동일상품 확인」 · 「동일상품 아님」 …
🔴 ①②③④ 는 **서로 번역되지 않는다.** 예: `PRESUMED_SAME`(①) 은 `COMPARISON`(③)이 되어
   금액 집계에 들어갈 수 있지만 **동일상품 확정이 아니다**
```

## §1-2 🟢 축(axis)은 **아홉** 이다 — 점수를 하나로 뭉개지 않는다

`cross-seller.ts:196` 의 `CrossSellerAxis`:

```
TITLE · MODEL_CODE · CATEGORY · COLOR · MATERIAL · FIT · AUDIENCE · SIZE · IMAGE
```

🔵 설계 주석 원문:
> 「어떤 축이 몇 점씩 근거가 됐는지. **점수 하나로 뭉개지 않는다** — 『왜 91%인가』가
> 아니라 **『무슨 근거로 같다고 봤는가』를 사람이 읽을 수 있어야 한다.**」

🔴 **BRAND 는 축이 아니라 «게이트» 다** — 점수를 주지 않고 **확인/미확인/불일치** 로
판정을 막는다(blocker `BRAND_UNCONFIRMED` · `BRAND_MISMATCH`).

## §1-3 🔴 문턱 — **실제 값**

| 상수 | 값 | 위치 |
|---|---:|---|
| `SAME_MIN_AXES` | **5** | `cross-seller.ts:268` |
| `PRESUMED_SAME_MIN_AXES` | **3** | `:269` |
| `IDENTIFIER_AXIS_POINTS`(품번 일치 가점) | **3** | `:284` |
| `STRONG_TITLE_OVERLAP` | **0.5** | `:285` |

🔵 설계 주석 원문:
> 「일치는 흔하다. 서로 다른 축에서 **최소 `SAME_MIN_AXES`개가 동시에 맞을 때만**」
> 「그 점수도 **혼자서는** `SAME_MIN_AXES` 에 닿지 못한다」
> 「등급 규칙은 하나만 남는다 — **보류 없음 · 브랜드 확인 · 축 합계 `SAME_MIN_AXES`**」

🔴🔴 **이 네 숫자는 변경 금지다**(CPO 상시 금지 · 8축 CLOSED).

## §1-4 🔴 blocker / conflict 어휘 — **전수 13**

`cross-seller.ts` 에서 실제로 쓰이는 것 전부:

```
BRAND_MISMATCH · BRAND_UNCONFIRMED · MODEL_CODE · MODEL_CODE_AGE_LINE ·
COLOR_VARIANT · NO_TITLE_OVERLAP · MATERIAL · GARMENT_FORM · AUDIENCE_LINE ·
CATEGORY · SIZE_SYSTEM · FIT · IMAGE
```

🔵 성격이 다른 둘을 구분한다:
```
🔴 차단형 — 그 축이 **모순** 을 보였다(COLOR_VARIANT · MODEL_CODE · MATERIAL …)
🟡 미확인형 — 증거가 **없다**(BRAND_UNCONFIRMED · NO_TITLE_OVERLAP)
🟢 비차단형 — 관측만 한다(SIZE_SYSTEM — 사이즈 라인 차이는 **SAME 을 막지 않는다**)
```

## §1-5 🔵🔵 **CEO 의 동일상품 판단 기준** (헌장 §5-D · 원문 `docs/CEO-GT-LEDGER-2026-11-08.md`)

| 우선순위 | 기준 | 적용 |
|---|---|---|
| 핵심 식별 1 | **브랜드 + 품번** 일치 | 동일상품 판단의 핵심 조합 |
| 핵심 식별 2 | **상품명 + 품번** 일치 | 영문·한글 상품명 차이도 고려 |
| 보완 검토 | 브랜드·품번·상품명 누락/불일치 | 🔴 그 항목 **하나만으로 다른 상품이라 단정하지 않는다** |
| 상세정보 | 상세설명 · **사양 표** · 속성 | 키워드·속성을 추출해 추가 비교 |
| 보조 근거 | 소재 · 이미지 | 🔴 **단독 확정 근거로 승격하지 않는다** |
| 판단 유보 | 증거 부족·충돌 | 🔴 **SAME 확정 금지** · SIMILAR/PRESUMED_SAME 유지 |

🔴🔴 **「100%」의 정의** — **브랜드+품번 «또는» 상품명+품번이 «함께» 일치하는 핵심 조합**.
🔴 브랜드 단독 일치나 **품번처럼 보이는 문자열 하나**로 100% 판정을 하지 않는다.

🔵 **CEO 원장에서 복원된 판단 축 다섯**:
```
① 상세정보의 **사양 표**(제목에 품번이 없고 표에만 있던 사례)
② 영문·한글 상품명 차이 + **제목 내 품번**
③ **소재 + 상품명**, 이미지 근거
④ **키즈 ↔ 베이비 라인 차이** — 🔴 무조건 DIFFERENT 로 단정하지 않는다
⑤ 근거 부족 시 **유사 노출 또는 제거 허용**
🔴 ③의 이미지 축은 표준 §2.2 가 SAME 정원에서 제외한다 ⟹ 반영은 **표준 개정 사안**
```

## §1-6 🔴 상세설명 — **추출은 됐고 «판정 반영» 은 막혀 있다**

```
🟢 추출 구현  brand-description-evidence.ts(302줄) · product-name-description-evidence.ts(310줄)
             — **관찰 전용**
🔴 운영 SAME 판정 «반영»  **연결되지 않았고 계약이 잠근다**
   (`brand-1-description-evidence.test.ts:257` — 운영 owner 소스에 그 함수명이 있으면 FAIL)
🔴 금지 사유  COLOR_VARIANT / FIT 가 «다른 표기» 를 «다른 상품» 으로 읽어 **정밀도 손실**
🟡 재개 조건  **GT 정밀도 재측정** 하나
🔴 「추출 완료·정책상 미사용」으로 뭉개지 않는다 —
   **「분석 기능은 구현돼 있으나 운영 판정에 연결되지 않은 상태」** 로 적는다
```

## §1-7 🔴🔴 **여덟 보호축 CLOSED** — 다시 파지 않는다

```
COLOR · TITLE · MODEL_CODE · LINE · MARKET · PRICE · LANGUAGE · BRAND
⟹ 여덟 축 **전부** 에서 「완화하면 Human DIFFERENT 가 같이 열린다」가 **측정됐다**
   (WU-063~080 · CPO CLOSED 2026-10-18)
🔴 「게이트가 너무 엄격하다」로 읽지 않는다 · 🔴 이 축을 다시 파는 WU 를 만들지 않는다
🔴 국내 recall 은 **현 구조의 한계로 «확정»** 됐다
```

## §1-8 🔵 단계별 검색 · 조기 종료 (CEO 확정 · 헌장 §5-D-2)

```
1차  **브랜드 + 제조사 품번**          ← 항상 먼저(저비용)
2차  **상품명 키워드**                 ← 🔴 1차 동일 후보가 **정확히 0** 일 때만
3차  상세설명·사양표·소재·색상·시즌·규격·이미지  ← 🔴 1차·2차 **모두** 0 일 때만
조기 종료  동일 후보 **3~5개** 확보 ⟹ **즉시 종료**(실제 provider 호출까지 멈춘다)
🔴 1개 이상이면 다음 단계로 **넘어가지 않는다** · 유사상품은 동일상품 수량에 **포함하지 않는다**
```

---

# 2부. 저장 규칙

## §2-1 🔴🔴 저장되는 표는 **넷**, 그리고 **각각 다른 것을 뜻한다**

| 표 | 무엇인가 | 누가 쓰는가 |
|---|---|---|
| `product_snapshots` | 원상품 + `workspace` jsonb(분석 결과·`searchRun` 계측) | 분석 |
| `domestic_product_links` | **국내 판매처 영구 링크**(snapshot_id, source_id UNIQUE) | `upsertDomesticProductLink` |
| `price_observations` | 가격 관측(`SELLER_ORIGIN` / `DOMESTIC_SHOP` / `NAVER_SHOPPING`) | 가격 수집 |
| `candidate_reviews` | **사람의 후보 검토 이력**(079) | 셀러/CEO 판단 |

## §2-2 🔴🔴 **일시(transient) 후보는 «절대» 영구 저장되지 않는다**

`transient-candidates.ts` 의 `TRANSIENT_SHOP_IDS` — **일곱**:

```
__gemini_discovery__ · __url_candidates__ · __overseas_auto__ · __reviewed_same__ ·
__domestic_listing__ · __web_search__   (+ 집합 상수 자체)
🔴 `isTransientShopId(shopId)` 가 `upsertDomesticProductLink` **앞** 에서 끊는다
   (run-domestic-price-check.ts:2389 → 2561 continue)
🔴 생산자를 추가하면서 **집합에 빼먹으면 DB 로 흘러간다** — 계약이 집합 전수를 돌려 잠근다
```

🔵 **그래서 「후보가 많아도 링크는 안 생긴다」가 설계다** — 버그가 아니다.

## §2-3 🟢 영구 링크에 도달하는 조건 — 가드 **일곱**을 전부 통과해야 한다

`run-domestic-price-check.ts` 의 `2201` 루프 → `2594` upsert:

| 줄 | 탈락 조건 |
|---|---|
| 2202 | 검색 `error` |
| 2209 | `unsupported` (어댑터 없음 — 등록부 34 중 **26곳**) |
| 2214 | `not_configured` |
| 2215 | 후보 **0** |
| 2288 | 판정 `NO_CANDIDATES` |
| 2309 | 판정 `DROPPED`(⑧ `EVIDENCE_NOT_WORTHWHILE` — 비용 게이트) |
| **2389** | **`isTransientShopId`** — 🔴 구조적 차단 |
| 2594 | **upsert** |

🔴🔴 **운영 호출부는 이 한 곳뿐이다.** 🟢 등록부(REGISTRY) 경로만 여기 도달한다.

🟢🟢 **중요 — 저장은 「SAME 전용」이 아니다.** 실측 90건 중
`REVIEW_REQUIRED/SIMILAR` **18** · `REVIEW_REQUIRED/TEXT_CONFIRMED` **5** 등
**비-SAME 링크 23건** 이 저장돼 있다. ⟹ 🔴 「보류라서 링크가 안 생긴다」는 **틀린 설명**.

## §2-4 🔵 사람 판단 저장 — `candidate_reviews`(079)

```
사람 칸    human_verdict  CHECK ('SAME' | 'SIMILAR' | 'DIFFERENT' | 'UNDECIDED')
           human_note · reviewed_at
시스템 칸  system_verdict · match_truth · price_tier · blockers(jsonb)
출처       source CHECK ('OVERSEAS_AUTO' | 'DOMESTIC_REGISTRY' | 'SELLER_URL' |
                         'GEMINI' | 'GT_IMPORT')
키         부분 UNIQUE 둘 — (snapshot_id, candidate_url) / (origin_code, candidate_url)
           🔴 URL 키는 `canonicalizeProductUrl`(식별 파라미터 보존)
```

🔴🔴 **불변식 둘**:
```
① **사람 판정과 시스템 판정은 서로 덮지 않는다**
   (seen 경로에 `human_verdict` 0 · save 경로에 `system_*` 0 — 계약이 양방향 잠금)
② 이 값은 **MI·가격·알림·등록 payload 에 들어가지 않는다**
```

🔴 **알려진 공백** — `source` CHECK 에 **`WEB_SEARCH`·`DOMESTIC_LISTING`·`REVIEWED_SAME` 가
없다**(그 셋은 10-24·10-27·10-20 에 생긴 생산자다). ⟹ 🔴 **현재 국내 생산자의 후보는
이 표에 담기지 않는다.** 🔴 CTO 가 고치지 않았다 — schema 변경이라 CPO/CEO 결정이다.

## §2-5 🔴 가격 관측 저장 규칙

```
source 값   SELLER_ORIGIN(원상품/원가) · DOMESTIC_SHOP(국내 판매처) · NAVER_SHOPPING
🔴 「해외 경쟁 판매처 가격」을 담는 source 값이 **없다**
🔴 `SELLER_ORIGIN` 에 얹으면 **원가가 오염된다** — 금지(계약이 잠금)
🔴 품절 관측은 **원가가 아니다** — `sold_out` 을 보는 술어 하나로 통일돼 있다
🟢 국내 관측은 **링크에 전적으로 종속** 이다(실측 280/280) ⟹ 링크 없으면 관측 0
```

## §2-6 🔴 저장하지 않는 것 (상시 금지)

```
외부 URL 영구 저장(일시 후보)        ❌   transient → 영구 링크 승격        ❌
PRESUMED_SAME 을 국내 최저가 경로에 영속화  ❌ (CPO 결정 A · 2026-12-11)
사람 판정으로 시스템 판정 덮기        ❌   가격 추적 시스템                 ❌
판정 없는 후보에 `priceTier` 지어내기  ❌ (이 트랙에서 세 번 걸린 행위)
```

---

## §3 🔵 한 장 요약 — CPO 가 외워야 할 다섯 줄

```
① 축은 **아홉**, 문턱은 **SAME 5 / PRESUMED_SAME 3**, 품번 가점 **3**. 변경 금지
② BRAND 는 축이 아니라 **게이트** 다. blocker 어휘는 **13** 이고 차단/미확인/비차단이 다르다
③ CEO 기준의 「100%」는 **브랜드+품번 «또는» 상품명+품번** 이다. 단독 일치는 아니다
④ 일시 후보 **7종** 은 **구조적으로 저장되지 않는다**. 저장은 **등록부 경로 하나** 다
⑤ 저장은 SAME 전용이 **아니다**(비-SAME 링크 23건 실재). 🔴 단 **보류의 영속화는 HOLD** 다
```

🔴 **이 문서가 바꾸지 않은 것** — 코드 0 · 테스트 0 · DB 0 · 판정 0 · 배포 0.
