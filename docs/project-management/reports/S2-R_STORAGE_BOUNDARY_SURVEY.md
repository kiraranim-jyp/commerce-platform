# S2-R1~R5 — 저장 경계 읽기 전용 조사

**기준일** 2026-12-12 · **지시** CPO 작업지시서 **v4 PART 7** · **수행** CTO
**성격** 🔴 **읽기 전용 조사** — 코드 변경 **0** · DB 접속 **0** · 외부 호출 **0** · migration **0**

---

## 0. 한 줄 결론

> 🟢 **「후보 탐색 데이터를 정식 상품 데이터로 저장하지 않는다」는 이미 코드로 지켜진다** —
> 막는 것은 **두 겹의 일시 샵 가드** 이고, 그 뒤의 **정식/참고 구분은 «행» 이 아니라 «tier»**
> 가 한다.
> 🔴 그래서 PART 7 의 「어긋나는 저장 동작」은 **하나 남아 있고 그것은 결함이 아니라 정책
> 질문** 이다 — **`PRESUMED_SAME`(=`TEXT_CONFIRMED`) 행이 영속 테이블에 남고 tier
> `COMPARISON` 으로 가격 축에 들어간다.** 🔴 **CTO 가 고치지 않았다**(D1 정책 · CPO 판정).

---

## 1. S2-R1 — 저장 경계 owner 전수

영속 쓰기(`.insert/.upsert/.update/.delete`)를 하는 운영 파일은 **테스트 제외 25개** 이고,
그중 **동일상품·후보·가격 축** 에 닿는 것은 **다섯** 이다.

| owner | 테이블 | 무엇을 저장하는가 | 후보 탐색 데이터가 들어가는가 |
|---|---|---|---|
| `snapshots/_lib/snapshot.ts` | `product_snapshots` | **정식 상품**(원상품) | 🟢 **아니다** — 후보 칸이 없다 |
| `domestic-price-sources/_lib/domestic-product-link.ts` | `domestic_product_links` | 원상품 ↔ 국내 판매처의 **판정된 관계** | 🟡 **판정된 후보만**(§2) |
| `price-history/_lib/price-observations` | `price_observations` | 가격 관측 | 🟡 링크에 **종속**(sourceRefId) |
| `price-history/_lib/price-alerts.ts` | `price_alerts` | 변화 알림 | 🟡 국내 축 경유 |
| `price-history/_lib/candidate-review.ts` | `candidate_reviews` | **사람 판정 이력** | 🟢 의도된 저장(WU-131) |

🔴 **`comparison_shops`·`domestic_price_sources` 는 등록부(설정)** 이고 후보 데이터가 아니다.
🔴 `products/[productId]/sourcing-candidates/*` 는 **소싱 backend 보존 구간** 이고 UI 호출부가
**0** 이다(§12 보존 지시) — 이번 조사에서 **건드리지 않았다**.

---

## 2. S2-R2 — 후보 «비저장» 축: 두 겹의 가드 (실측 위치)

```
run-domestic-price-check.ts:2197   if (isTransientShopId(shopId)) return;      ← 시도 기록 앞
run-domestic-price-check.ts:2389   if (isTransientShopId(result.shopId)) { … continue; }
                                                                              ← upsert 앞
run-domestic-price-check.ts:187    그 사실을 적은 주석(계약의 근거)
```

🟢 그래서 **일시 생산자 넷**(`__gemini_discovery__` · `__url_candidates__` ·
`__overseas_auto__` · `__reviewed_same__`)의 산출물은 **영속 테이블에 도달할 경로가 구조적으로
없다**. 🔵 이것이 PART 7 의 요구를 이미 충족하는 지점이다.

🔴 **두 가드가 필요한 이유** — 하나는 「시도 기록」(`recordDomesticSourceCheckAttempt`),
하나는 「관계 저장」(`upsertDomesticProductLink`)이다. 한쪽만 두면 **다른 쪽으로 흘러간다**.

---

## 3. S2-R3 — 「동일상품만 저장」 경계 대조 🔴 **여기서 갈린다**

### 3-1. 저장 자격 (행이 생기는 조건)

```
① 일시 샵이 아니다                     (§2 가드)
② matchType !== "NOT_MATCHED"          (그 앞의 continue)
⟹ 🔴 **SIMILAR · PRESUMED_SAME 후보도 행이 생긴다**
```

### 3-2. 정식/참고 자격 (tier 가 가른다 · `priceTierFromLink` :86)

| `matchTruth` | tier | 가격 축에서의 뜻 |
|---|---|---|
| `EXACT_IDENTIFIER` · `STRONG_IDENTIFIER` | **EXACT** | 🟢 동일상품 |
| `TEXT_CONFIRMED` | **COMPARISON** | 🟡 **참고** — 그런데 금액 집계에 들어간다 |
| `SIMILAR` | REFERENCE | 관측만 |
| `CONFLICT` · `INSUFFICIENT_EVIDENCE` | **EXCLUDED** | 🟢 금액에서 제외(WU-062) |

🔴🔴 **그래서 PART 7 문장과 실제 동작의 차이는 «한 칸» 이다** — 「동일상품 판정이 완료된
결과만」을 **tier EXACT 로 읽으면** `COMPARISON` 행이 어긋나고, **「판정이 끝난 관계」로
읽으면** 어긋나지 않는다.
🔵 **D1 정책은 후자에 가깝다** — 「브랜드+상품명 → 동일상품 100% 인정 **+ 집계 제외**」가
있고, 그 「집계 제외」를 실제로 하는 칸이 지금 **없다**(COMPARISON 이 집계에 든다).
🔴 **이것이 S2 의 진짜 구현 범위** 이고 **CPO 판정 사안** 이다. CTO 는 바꾸지 않았다.

🟡 분모(S1 실측 재사용 · 다시 재지 않았다) — KR 41행 중 **확정 1 · 추정 34 · 미달 6 ·
CEO 확정 0**. ⟹ 🔴 추정을 일괄 제외하면 **KRW 관측이 1건만 남아 가격대가 사라진다.**
그래서 「일괄 제외」는 D1 의 뜻이 아니다(S1 보고 §2 결론 유지).

---

## 4. S2-R4 — 이중 집계 경계

```
domesticCompetition      DB 후보(영속 링크) + 등록부 후보가 합쳐진 **권위 집계**
candidateDomesticPrice   일시 후보의 **참고 집계** — market-intelligence.ts:1581·1585
🟢 두 칸은 **서로 다른 칸** 이고 주석이 그 경계를 적고 있다(:461 · :686 · :696 · :1610)
🔴 일시 후보를 sink 에 넣으면 **두 칸이 같은 가격을 두 번** 센다 ⟹ 계약 E-3 가 그것을 잠근다
```
🟢 **이번 조사에서 이중 집계를 만드는 경로는 발견되지 않았다**(새 sink 호출부 0).

---

## 5. S2-R5 — 기존 계약과의 대조

🟢 이 경계를 **지키는 계약이 이미 있다** — `wu-097-sink-boundary`(6건) · `mi-022` ·
`wu-130` 계열 · `matching-2.0-integration`(저장→집계 사슬) · `candidate-reviews` 계열.
🔴 그래서 **S2 구현은 새 계약을 세우는 일이 아니라 기존 계약의 «한 칸»을 바꾸는 일** 이다.

---

## 6. 구현 범위와 변경 파일 (🔴 제안 · 승인 전 착수 금지)

| 범위 | 변경 파일 | 성격 |
|---|---|---|
| S2-1 `COMPARISON` 의 **금액 집계 자격** 분리 | `market-intelligence.ts`(집계 입력) · `candidate-market.ts` | 🔴 **가격 정책** — CPO 판정 |
| S2-2 D1 「집계 제외」 칸 신설 | `domestic-product-link.ts`(tier 소비처) | 🔴 계약 다수 동시 갱신 |
| S2-3 근거축 분리(D-SAME-02)와 **같이** 해야 하는 부분 | `attach-match-truth.ts` · 후보 계약 | 🟡 PART 5 와 **한 묶음** |

🔴 **S2-1 을 단독으로 하면 화면의 국내 가격대가 사라진다**(§3-2 분모) ⟹ 🔵 **D-SAME-02
근거축이 먼저 서야** 「무엇을 왜 빼는지」를 화면이 말할 수 있다. **순서는 PART 5 → PART 7** 이다.

---

## 7. 이번 조사에서 하지 않은 것

🔴 DB 조회 **0**(S1 실측 숫자를 재사용했고 다시 재지 않았다) · 운영 코드 변경 **0** ·
저장 동작 변경 **0** · 새 표본 수집 **0** · fixture 추가 **0**.
🔴 **PART 7 의 「수정한다」를 실행하지 않은 이유** — 어긋남이 확정된 것은 **§3-2 한 칸** 이고
그것은 **D1 가격 정책** 이다(CPO 가 PART 5·PART 6 에서 「형성대 구조를 불필요하게 바꾸지
않는다」·「운영 데이터 일괄 수정 금지」로 이미 선을 그었다).
