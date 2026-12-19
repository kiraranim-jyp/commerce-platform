# KIDS MI SPRINT 15 — Shopify 재고 근거 진단 (2026-12-17)

🔴 측정 전용 — 운영 코드 변경 0 · 네트워크 0 · 추가 HTML/JSON 요청 0 · DB 0 · commit/push/deploy 0.
테스트: `apps/admin/src/app/api/price-history/_lib/__tests__/kids-sprint15-shopify-stock.test.ts`(6).

## 1. 같은 SAME 10건
| | 판매처 |
|---|---|
| 재고 확인 3(전부 판매중) | scoutandcokids ×2 · thefrontshop |
| 미확인 7 | tinyapple ×2 · cissywears · billsstore · kids21 · global.trenbe · bobochoses(공식) |
10건 전부 `SHOPIFY_JSON` 경로 — HTML 을 받지 않으므로 SPRINT 14 의 HTML 근거가 닿지 않는다.

## 2. 미확인이 생기는 정확한 코드 지점
- 후보 경로는 `/products/{handle}.json` **하나만** 부른다(`product-url-facts.ts`). `.js` 는 원본 경로의 2차 시도(`fetchShopifyProductJs`)에만 있다.
- 판정 owner `shopifyVariantStockState`(`packages/crawler/src/shopify-product-json.ts:105`)는 `inventory_management` · `inventory_policy` · `inventory_quantity` **셋만** 본다.
- 7곳의 기록된 모양(WU-136 실측: 관리 `"shopify"` · 수량 칸 없음 · backorder 아님) → 규칙상 `null`. 🟢 **판정 결함이 아니라 근거 부재다** — 모르는 것을 모른다고 적고 있다.

## 3. 남은 근거 하나 — 변형의 `available` 칸
- 저장된 Shopify 응답(`.js` 형식) 전부에 변형별 `available` 이 있다. 수량을 주지 않는 bobochoses 도 `available` 은 준다.
- 🟢 **의미 검증(CONTROL)** — 수량을 함께 주는 junioredition(활성 브랜드)에서 변형별 `available` == (수량 > 0 또는 backorder) **71/71 일치**.
- 🔴 현재 판정은 이 칸을 **읽지 않는다**(테스트로 고정 · 읽게 바꾸면 2 FAIL).
- 🔴 **측정불가** — 후보 경로가 받는 `.json` 응답에 `available` 이 있는지는 저장 기록에 없다(WU-136 은 관리·수량 칸만 셌다 · 7곳의 원 응답 미보존). `.json` 에 없다면 `.js` 를 추가로 받아야 하고 그것은 후보당 HTTP +1 이다.

## 4. 상품 단위 ↔ 옵션 단위
- 상품 단위 = 판매 가능 변형이 하나라도 있으면 판매중(P-12A). 후보 경로는 옵션을 고르지 않는다.
- ~~잠재 위험(bobochoses B226AD013 XS 실례)~~ 🔴 **§8 에서 정정** — 그 fixture 는 변형을 `sku`·`available` 만 남긴 축약본이라 실제 매장 응답 모양이 아니다. 「재고 추적 칸 없는 변형을 판매 가능으로 읽는다」는 **식의 성질** 로만 유효하다.

## 5. 우선순위 · 불변
- 후보 경로에서 Shopify 수량 근거와 HTML 근거는 **같은 후보에 같이 생기지 않는다**(JSON 경로는 HTML 을 받지 않음). 겹치는 곳은 해외 원가 맵 하나이고 `soldOut ?? HTML 근거` — 수량 우선(SPRINT 14 변이 M4 로 고정).
- Identity · 국내 가격 집계 · 판정 규칙 변경 0.

## 6. 판정 — **HOLD(근거 확보 필요)**
미확인 7건을 줄이는 유일한 근거는 `available` 이고, 후보 경로 응답에 그 칸이 있는지가 **측정되지 않았다**.
- ⒜ `.json` 에 `available` 이 있다면 — 추가 HTTP 0 으로 읽을 수 있다. 최소안: `shopifyVariantStockState` 에서 수량 근거가 없을 때만 `available` 을 쓰고, 재고 추적 칸 없는 변형의 `available: false` 도 품절로 읽는다(§4 위험 동시 해소).
- ⒝ 없다면 — `.js` 1회 추가(후보당 +1 HTTP · 유료 아님)가 필요하다.
- 둘을 가르는 것은 7곳 `.json` 응답을 **읽기 전용 GET 으로 1회** 보는 것이다 → 네트워크 승인 사안. 승인 전 구현하지 않는다.

## 7. SPRINT 15A — 읽기 전용 GET 7회 실행 결과(CPO 승인 2026-12-18)
조건: 운영 경로와 동일(`origin + /products/{handle}.json` · `Accept: application/json` · 운영 UA · 쿠키/인증 0 · 10초 · 재시도 0).

| # | 판매처 | 시각(UTC) | 결과 |
|---|---|---|---|
| 1 | tinyapple(booty ghosts) | 2026-12-18T07:01:12Z | 🔴 세션 프록시 거부(CONNECT 403 · 허용 목록 밖) |
| 2 | cissywears | 07:01:12Z | 🔴 동일 |
| 3 | billsstore | 07:01:12Z | 🔴 동일 |
| 4 | kids21 | 07:01:12Z | 🔴 동일 |
| 5 | global.trenbe | 07:01:13Z | 🔴 동일 |
| 6 | tinyapple(hug hairy monster) | 07:01:13Z | 🔴 동일 |
| 7 | bobochoses 공식몰 | 07:01:13Z | 🔴 동일 |

- 7회 전부 **우리 쪽 실행 환경의 네트워크 허용 목록** 에서 막혔다 — 판매처 서버에 도달하지 않았다(HTTP 상태 없음 · 응답 본문 0바이트 · SHA256 대상 없음).
- 🔴 판매처의 차단이나 「`available` 없음」으로 읽지 않는다 — **측정불가 유지**.
- 재요청 0(지시 준수). 허용 목록 변경·우회·새 환경 생성 0.
- 판정 — HOLD 유지. 측정하려면 판매처 호스트 6개(`www.tinyapple.net` · `cissywears.com` · `www.billsstore.com.au` · `kids21.com` · `global.trenbe.com` · `bobochoses.com`)의 허용 목록 추가와 재시도 7회에 대한 승인이 필요하다.

## 8. SPRINT 15B — 오프라인 정리(CPO 지시 2026-12-18 · 네트워크 0 · 운영 코드 0)
🔴 허용 목록 변경·재요청 **불승인** — `.json` 의 `available` 은 «이번 세션에서» 측정불가 그대로다.

### 8-1. 저장 `.js` fixture 정리 — 🔴 먼저 정정
| 묶음 | 파일 | 변형 | 변형 칸 |
|---|---|---|---|
| bobochoses 완전 구조 | b226ab043 · b226ab048 | 12 | id · option1~3 · sku · `available` · `inventory_management`("shopify") · 수량 **없음** |
| bobochoses **축약본** | b226ac018 · ac042 · ac043 · ac049 · ac112 · ac114 · ad013 | 41 | 🔴 `sku` · `available` **만** — id·옵션값·재고관리 칸이 잘려 있다 |
| junioredition(활성 브랜드) | 13 | 56 | id · option1~3 · sku · `available` · `inventory_management` · `inventory_policy` · `inventory_quantity` |
- 축약본 7개는 설명·식별 테스트용으로 들어온 것(커밋 `46963431`)이라 **재고 구조 측정에 쓰지 않는다**.
- 🔴 **SPRINT 15 §4 의 「옵션 단위 위험 실례(B226AD013 XS)」를 정정한다** — 축약본의 모양이었다. 실제 매장 응답에서 그 변형이 재고 추적 칸을 갖는지는 모른다(완전 구조 bobochoses 2개는 `"shopify"` 를 갖는다). 테스트 제목도 「식의 성질」로 고쳤다(단언 불변).
- 옵션 대응: 완전 구조 15파일 · 68변형 전부 `id` 와 `option1` 이 있다(옵션 1축 — bobochoses 「Clothing size」 · junioredition 「Size」). 판매 가능·불가 변형이 섞인 상품: junioredition 7 · 축약본 1.

### 8-2. `.json` ↔ `.js` 구조 차이 — 저장소 근거
- 🟢 **기존 실측 기록이 있다** — `packages/crawler/src/shopify-product-json.ts:78` 주석: 「N-4.18-Q2 P0-3 — 실측 확인(2026-08-26): `/products/{handle}.json` 에는 `available` 불리언이 없다(컬렉션 목록 `/collections/{handle}/products.json` 에만 있음)」. 🔴 몇 개 매장을 쟀는지는 기록이 없다(표본 크기 미상).
- 타입도 같은 사실을 반영한다 — `ShopifyJsonVariant`(`.json`)에 `available` 칸 없음 · `ShopifyJsVariant`(`.js`)는 `price` 만 선언(`.js` 경로는 변형 재고를 쓰지 않는다).
- `.json` 이 주는 것: 가격·`price_currency`·`inventory_management`·`inventory_policy`·(매장에 따라) `inventory_quantity`. `.js` 가 주는 것: 센트 단위 가격(통화 없음)·변형별 `available`.
- 🟡 `suggest.json`(검색 제안)도 `available` 을 준다 — 단 **상품 단위**(실측 기록 `docs/BBKR-2GET-EVIDENCE-2026-11-16.md`). 현재 `shopify-suggest.ts` 는 그 값을 읽지 않는다.
- ⟹ SPRINT 15 §6 의 선택지 ⒜(`.json` 에서 공짜로 읽기)는 **기존 기록과 충돌** 한다. 남는 길은 ⒝ `.js` 1회 추가 · ⒞ 이미 받는 `suggest.json` 의 상품 단위 값(그 경로로 들어온 후보에 한해) 둘이다 — 🔴 둘 다 별도 승인 사안.

### 8-3. `available` 도입 시 영향(완전 구조 15파일 · 68변형 · 오프라인 반사실)
| | 변화 |
|---|---|
| 변형 단위 | 56 불변 · **12 변화**(bobochoses 12변형 `null` → 판매 가능) |
| 상품 단위 | 13 불변 · **2 변화(`null` → 판매중)** · 판매중↔품절 뒤집힘 **0** |
| 수량 있는 매장(junioredition) | 변화 0 — `available` == 수량 판정 71/71(활성 브랜드 전 변형) |
- 🔴 공유 판정 함수(`shopifyVariantStockState`)는 원본 경로(옵션 선택·가격 변형 선택·원본 판매여부)도 쓴다. 지금 그 경로들이 받는 `.json` 에는 `available` 이 없으므로 **함수에 칸만 더하면 운영 효과 0** 이다 — 효과는 `available` 을 담은 응답을 **공급할 때만** 생긴다.
- 🔴 이 표본은 2개 매장뿐이다. 「junioredition 에서 일치」를 Shopify 전체 의미 보증으로 쓰지 않는다(CPO 지적).

### 8-4. 정책 제안 — 판매 가능 옵션과 품절 옵션이 섞인 상품
1. **우선순위(유지)** — 수량(`inventory_quantity`) 또는 backorder(`continue`)가 있으면 그것이 이긴다. `available` 은 수량 근거가 **없을 때만** 쓰는 보조 근거다. SPRINT 14 의 「Shopify 수량 > HTML 근거」도 그대로.
2. **변형 단위 충돌** — 수량과 `available` 이 어긋나면 그 변형은 UNKNOWN(관측 0/71 · 규칙만 둔다).
3. **상품 단위(유지 · P-12A)** — 판매 가능 변형이 하나라도 있으면 판매중. 단 「판매중(일부 옵션 품절 N/M)」으로 옵션 사실을 **같이** 남긴다. 🔴 옵션의 품절을 상품 품절로, 옵션 하나의 판매중을 «원하는 사이즈 판매중» 으로 확대하지 않는다.
4. **옵션이 지정된 경우**(원본 경로 옵션 선택) — 그 변형 하나만 본다. 지정 변형이 품절이면 상품이 판매중이어도 그 선택은 품절.
5. **재고 추적 칸이 없는 변형** — 현재 식은 「추적 안 함 = 구매 가능」이다. `available: false` 가 «함께 온다면» Shopify 가 계산한 값이 추론보다 직접적이므로 품절로 읽는 것을 제안한다(🔴 실제 응답에서 그 모양이 관측된 적은 없다 — 축약본 정정).
6. 근거 표시는 「수집 당시」로 — HTML 근거와 같은 원칙.

### 8-5. 판정
HOLD 유지 · UNKNOWN 유지가 올바른 동작. 재개 조건은 ⒝ 또는 ⒞ 의 승인과 실제 응답 근거 확보.

## 9. SPRINT 15C — `suggest.json` 재고 근거 연결 조사(CPO 지시 · 오프라인 · 운영 코드 0)

### 9-1. 실제 호출 경로
- 단일 호출 함수 `searchShopifySuggest`(`packages/crawler/src/comparison-search/shopify-suggest.ts`) — `/search/suggest.json?q=…&resources[type]=product&resources[limit]=5`.
- 호출부 둘: ⒜ `shopifySuggestAdapter` — 해외 등록부 11개 도메인(junioredition · nickis · isolabellakids · petitemaisonkids · shoppiccoliandco · kidswearcollective · kidsatelier · designerkidswear · kidbizkid · villagekids · folkberlin) ⒝ `bobochoses-kr.ts`(bobochoses.com · 국내 등록부 「Bobo Choses Korea」 — 헌장 기록상 비활성).
- 그 뒤 해외 어댑터는 `enrichCandidatePrices` 가 상위 후보의 `.json` 상세를 받아 `soldOut` 을 채운다(수량 근거 경로 — 기존 우선순위 그대로).

### 9-2. 응답 필드와 후보 연결 구조
- 저장된 실제 응답 3건(fixture 2 · 각 상품 5개 = 10행 · `docs/BBKR-2GET-EVIDENCE-2026-11-16.md` 1행): 상품마다 `available`(불리언) · `handle` · `url`(`?_pos=…&_psq=…` 검색 문맥 포함) · `vendor` · `body` · `type` · `tags` · `variants`.
- 🔴 **`variants` 는 10/10 빈 배열** — 변형 단위 재고는 이 응답에 없다. `available` 은 **상품 단위뿐**.
- 연결 방식: 응답 상품 1개 → 후보 1개(`url = https://{domain}{p.url}`). 즉 `available` 은 «그 상품 객체 자신» 의 값이고, 다른 후보와 맞추는 조인 단계가 없다.
- 🔴 **폐기 지점** — 응답 타입 `ShopifySuggestResponse` 에 `available` 칸이 선언되어 있지 않고, 변환(`products.map`)이 선언된 칸만 옮긴다 ⟹ 값은 **수신 직후 버려진다**. 저장 0 · `candidate_reviews` 0.
- 의미 확인: `.js` fixture 와 같은 상품 2개(b226ac049 · b226ac114) — 상품 단위 `available` 2/2 일치. 🔴 둘 다 `true` 라 `false` 의 의미는 관측 0.

### 9-3. 적용 범위 — 같은 28건 · SAME 10건
| | 결과 |
|---|---|
| 미확인 7곳 중 suggest 해외 어댑터 도메인 | **0** (tinyapple · cissywears · billsstore · kids21 · trenbe 전부 목록 밖) |
| bobochoses.com(미확인 1건 · B226AC117) | suggest 를 쓰는 건 국내 `bobochoses-kr` 어댑터뿐이고 등록부 비활성 · 이 후보는 AI/GT URL 로 들어와 `.json` 으로 수집됐다(suggest 경유 0) |
| 28건 중 suggest 도메인 후보 | 5(junioredition 2 — 이미 수량으로 확인 · bobochoses.com 3 — suggest 경유 아님) |
| 온전한 fixture 15개 오프라인 반사실 | 연결 가능 **0** — 그 15개 상품의 suggest 응답이 저장돼 있지 않다 |
⟹ **SAME 10건의 재고 미확인 7건 중 suggest 로 해소되는 것: 0(확인) · 가설상 최대 1(bobochoses, 비활성 어댑터를 켜고 그 검색이 해당 상품을 돌려줄 때만).**

### 9-4. 오탐 가능성
- 연결 자체는 1:1(같은 응답 객체)이라 **다른 상품의 값이 붙을 구조적 위험은 낮다**. 위험은 suggest 결과를 **다른 생산자의 후보에 handle 로 붙일 때** 생긴다(로케일 경로 `/en-kr/` · 검색 문맥 쿼리 · 같은 handle 의 다른 매장) → 그 조인은 만들지 않는 것이 맞다.
- 상품 단위 `true` 는 「어떤 옵션이 판매 가능」일 뿐이다 — 원하는 사이즈의 판매 가능으로 쓰면 오탐이다(정책 4·6).
- 응답 하나에 서로 다른 상품이 최대 5개 온다(저장 fixture 2건 모두 handle 5개가 전부 다르다). 판정(Identity)을 거쳐 SAME 이 된 후보에만 의미가 있고, 판정 전 suggest 상품의 `available` 은 근거로 쓰지 않는다.

### 9-5. MI · Identity · 국내 가격 집계 영향
- 현재 영향 0(값이 버려지므로). 도입하더라도 SPRINT 14 경계를 그대로 쓴다: `soldOut` 기록 0 · 별도 근거 칸 · 해외 원가 비교만 읽음 · 수량 근거 우선 · Identity 입력 0.
- 🔴 `bobochoses-kr` 은 **국내** 어댑터다 — 여기에 근거를 붙이면 국내 후보에 실리므로 국내 집계 경계를 다시 검증해야 한다.
- 영속화는 `candidate_reviews` 에 칸이 없어 migration 이 필요하다 → 금지 범위.

### 9-6. 판정 — **활용하지 않는다(부정적 결과)**
- 현재 병목(SAME 10건 중 재고 미확인 7건)에 대한 효과가 **0** 이다. 미확인 판매처가 suggest 어댑터 밖에 있고, 응답에 변형 재고가 없으며, `false` 의 의미도 관측되지 않았다.
- 구현 가능 여부: 기술적으로는 타입에 칸 하나 + 1:1 전달로 가능(추가 HTTP 0). 🔴 그러나 효과 0 이라 **구현하지 않는 것을 권고**. 다시 열 조건: suggest 어댑터 도메인에서 재고 미확인 SAME 이 실제로 관측될 때.

## 10. SPRINT 15D — 재고 미확인 SAME 7건 수집 병목 정리(오프라인 · 네트워크 0 · 코드 0)
🟢 SPRINT 15C 종료(CPO) — suggest `available` 은 도입하지 않는다.

### 10-1. 7건 — 판매처 · 수집 경로 · URL 구조
| 원본 | 판매처 | 유입 생산자 | 수집 경로 | URL | 기록된 사이즈 | 가격 |
|---|---|---|---|---|---|---|
| S1 | tinyapple(Booty Ghosts) | `REVIEWED_SAME` | Shopify `.json` 1회 | `/products/{handle}` | 2-3Y·4-5Y·6-7Y | USD 58 · 미검증 |
| S1 | cissywears | `REVIEWED_SAME` | `.json` 1회 | 〃 | 2-3y·4-5y·6-7y | GBP 37 · 검증 |
| S1 | billsstore | `REVIEWED_SAME` | `.json` 1회 | 〃 | 3M·6M·9M | AUD 73 · 검증 |
| S2 | kids21 | `REVIEWED_SAME` | `.json` 1회 | 〃 | 9·12·18 Months | SGD 70 · 검증 |
| S2 | global.trenbe | `REVIEWED_SAME` | `.json` 1회 | 〃 | 없음 | USD 80 · 가격 없음 |
| S2 | tinyapple(Hug Hairy Monster) | `REVIEWED_SAME` | `.json` 1회 | 〃 | 2-3Y·4-5Y·6-7Y | USD 58 · 검증 |
| S6 | bobochoses 공식몰 | `REVIEWED_SAME` | `.json` 1회 | 〃 | 2-3Y·4-5Y·6-7Y | EUR 120 · 검증 |
- 7건 전부 사람이 SAME 으로 확인한 URL 의 재투입이고, 전부 Shopify 이며, 로케일 경로·쿼리 없는 표준 상품 URL 이다.

### 10-2. 기존 저장 데이터에 남은 재고 관련 필드
- 🔴 **없다** — 기록(`STEP4-EVIDENCE.json`)의 칸은 브랜드·품번·제목·…·사이즈·가격까지이고 재고 칸이 없다. 판정 결과(`soldOut: null`)만 남았고 원 `.json` 응답은 보존되지 않았다.
- 사이즈는 옵션 값으로 6/7 남아 있다 — 사이즈별 재고는 없다.

### 10-3. `.json` 수량 미확인의 원인
- WU-136 실측(2026-10-20 · 같은 `.json`)이 **5/6 호스트** 를 덮는다 — tinyapple · cissywears · trenbe · kids21 · bobochoses: `inventory_management` = `"shopify"` · `inventory_quantity` 칸 없음. billsstore 는 미측정.
- 판정식으로 역산하면 `null` 이 나온 7건은 **모든 변형이** 재고 추적 중 · backorder 아님 · 수량 없음이다(하나라도 아니었다면 판매중/품절이 나왔다).
- ⟹ 판정 결함이 아니라 **매장이 공개 `.json` 에 수량을 싣지 않는다** 가 원인이다.

### 10-4. `.js` 추가 요청 시 얻을 수 있는 것 · 호출 수
- 같은 매장 근거가 하나 있다 — bobochoses 완전 구조 `.js` 2개(ab043 · ab048): 관리 `"shopify"` · 수량 없음(= `.json` 과 같은 모양)인데 **변형별 `available` 이 있다**. 즉 bobochoses 는 `.js` 로 정확히 빠진 칸을 얻는다(매장 단위 근거 · 표본 2).
- 나머지 5개 매장의 `.js` 모양은 저장소에 근거가 없다(미측정).
- 호출 수: 재고만 보면 **후보당 `.js` 1회 = 7회**(`/meta.json` 불필요 — 그 호출은 `.js` 가격의 통화용). 아래 10-5 에 따라 **필요한 것은 3회** 다.

### 10-5. 효과 상한 — 7건을 전부 「판매중」으로 확인했다고 가정(오프라인 반사실)
| 판매처 | 지금 | 판매중 확인 시 |
|---|---|---|
| cissywears | 참고 | **공식** |
| tinyapple(Hug Hairy Monster) | 참고 | **공식** |
| bobochoses | 참고 | **공식** |
| tinyapple(Booty Ghosts) | 제외 — 가격 미검증 | 제외 그대로 |
| global.trenbe | 제외 — 가격 미검증 | 제외 그대로 |
| billsstore | 제외 — 환율 없음(AUD) | 제외 그대로 |
| kids21 | 제외 — 환율 없음(SGD) | 제외 그대로 |
- ⟹ 재고 근거로 바뀔 수 있는 것은 **최대 3건(참고 → 공식)** 이다. 나머지 4건은 재고와 무관하게 가격·환율 때문에 제외다.
- 🔴 반대로 품절로 확인되면 그 3건은 참고에서도 빠진다(오히려 정확해진다).
- 🔴 이 측정은 테스트용 고정 환율(`FIXED_RATES_TO_KRW`)을 썼다 — 운영 실시간 환율에 AUD·SGD 가 있는지는 미측정. 있다면 그 2건은 「환율」이 아니라 재고가 다시 관건이 된다.

### 10-6. 사이즈별 재고 기여
- `.js` 변형은 `option1`(사이즈)과 `available` 을 같이 준다(완전 구조 fixture 68/68) → 기록된 사이즈 목록과 대응하면 **사이즈별 판매 가능** 을 표시할 수 있다.
- 🔴 단 원가 비교의 공식/참고 분류는 **상품 단위** 다 — 사이즈별 재고는 셀러 표시 개선이지 분류 변화가 아니다. trenbe 는 사이즈 기록이 없어 대응 불가.

### 10-7. 판단 재료(CPO)
- 추가 요청의 가치는 「7회」가 아니라 **「3회 → 최대 3건 공식 전환」** 이다(bobochoses 1건은 같은 매장 `.js` 근거로 결과가 나올 가능성이 높고, 나머지 2건은 미측정).
- 네트워크 실행에는 판매처 호스트 허용(현재 세션 차단 실측 — SPRINT 15A)이 선행돼야 한다.
- 가격·환율로 제외된 4건은 재고 요청으로 해결되지 않는다 — 별도 병목이다.

## 11. SPRINT 15E — 우선 3곳 추가 요청 전 확정(오프라인 · 네트워크 0 · 코드 0)
대상(CPO 선정): cissywears · tinyapple(Hug Hairy Monster) · bobochoses(B226AC117) — 재고 확인 시 참고 → 공식이 가능한 3건.

### 11-1. `.js` ↔ `.json` URL 대응
| 판매처 | 기존 `.json`(수집됨) | 재고용 `.js`(미실행) |
|---|---|---|
| cissywears | `https://cissywears.com/products/bobo-choses-booty-ghosts-t-shirt.json` | 같은 경로 `.js` |
| tinyapple | `https://www.tinyapple.net/products/bobo-choses-hug-hairy-monster-t-shirt-light-blue.json` | 같은 경로 `.js` |
| bobochoses | `https://bobochoses.com/products/b226ac117-b-c-embossed-tracksuit-jacket.json` | 같은 경로 `.js` |
- 규칙: `origin + /products/{handle}.js` — handle 은 기존 `extractShopifyHandle` 그대로(3건 모두 로케일 경로·쿼리 없음).
- 🔴 기존 `fetchShopifyProductJs` 는 `.js` 앞에 `/meta.json` 을 한 번 더 부른다(가격 통화용). **재고만 보면 불필요** — 판매처당 1회로 충분.

### 11-2. 변형 ↔ 저장 사이즈 연결
- `.js` 변형은 `id` · `option1` · `options[]` · `title` · `available` 을 준다(완전 구조 fixture 68/68).
- 저장 기록은 사이즈 **문자열만** 있고 variant ID 가 없다(cissywears 「2-3y | 4-5y | 6-7y」 · tinyapple 「2-3Y | 4-5Y | 6-7Y」 · bobochoses 「2-3Y | 4-5Y | 6-7Y」).
- ⟹ 연결은 **같은 매장 응답 안의 옵션 값 문자열 완전 일치** 로만 한다(대소문자 포함 그대로 · 같은 상품 데이터라 일치가 예상되지만 같은 상품의 `.json`/`.js` 쌍은 저장소에 없어 **미검증**). 일치하지 않는 사이즈는 UNKNOWN.
- 🔴 옵션 축이 둘 이상(사이즈+색)이면 문자열 하나로 변형을 특정할 수 없다 → 그 사이즈는 UNKNOWN(이번 3건은 기록상 사이즈 1축).

### 11-3. `available` ↔ 수량·backorder 충돌
- CPO 확정 정책 그대로: ① 수량 또는 `continue` 가 있으면 그것 ② 없을 때만 `available` ③ 같은 변형에서 어긋나면 UNKNOWN ④ 상품 단위 = 판매 가능 변형 ≥1 ⑤ 사이즈 표시는 변형 단위 ⑥ 재고 추적 없음 + `available:false` 해석은 보류(UNKNOWN).
- 이 3곳의 `.json` 은 수량이 없으므로(WU-136 실측 3/3 — 세 매장 모두 관리 "shopify" · 수량 칸 없음) 실제로 쓰이는 것은 ②.

### 11-4. 실패 처리 — 전부 UNKNOWN 유지
| 상황 | 처리 |
|---|---|
| HTTP 비정상(404·403 등) | UNKNOWN · 사유 보존 |
| 429 | 🔴 운영 `fetchWithDomainRateLimit` 는 **429 에 1회 재시도 + 직접 경로 재시도** 가 들어 있다 — 「1회」 조사라면 그 헬퍼를 쓰지 않거나 재시도를 끈 호출을 써야 한다. 결과는 UNKNOWN |
| 빈 응답·JSON 파싱 실패·`variants` 없음 | UNKNOWN |
| `available` 이 불리언이 아님 | 그 변형 UNKNOWN |
| 리다이렉트로 다른 handle 도착 | UNKNOWN(다른 상품 값 연결 금지) |
| 세션 네트워크 차단(15A 실측) | 실행 불가 — 허용 목록이 선행 조건 |

### 11-5. 비용 영향(같은 28건 · 기록 기준)
- 후보 28 중 Shopify `.json` 경로 23 · 그중 재고 미확인 **17**.
- 배치 위치에 따라 추가 요청이 갈린다:
  - ⒜ 수집 단계(판정 전)에 넣으면 **+17**(Shopify 경로 요청 23 → 40 · +74%) — 판정에서 버려질 후보까지 부른다
  - ⒝ 판정 뒤 「해외 SAME + 재고 미확인」에만 → **+7**
  - ⒞ 거기에 「가격 검증 + 환율 있음」까지 걸면 → **+3** = 실제로 분류가 바뀔 수 있는 후보만
- 유료 호출 0 · Apify 0. 지연은 도메인당 최소 간격·동시 2 규칙을 그대로 탄다.
- 🟢 권고 배치는 ⒞ — 효과가 있는 곳에만 요청한다.

### 11-6. 「공식 후보」 ≠ 「실제 구매 가능」
공식 조건 = SAME + 판매중 확인 + 가격 검증 + 환율. 공식이어도 **확인되지 않는 것**:
- 원하는 사이즈 재고(공식은 상품 단위 — 사이즈는 11-2 로만 보인다)
- 한국 배송 가능 여부(수집 칸·코드 0 · SPRINT 14 측정 0)
- 실제 배송비·관세·수수료(원가 6항목 완비 0/22 · SPRINT 8)
- 수집 시점 이후 변화(「수집 당시」 근거)
⟹ 화면 문구는 「공식 비교 후보」까지이고 「구매 가능 확정」으로 쓰지 않는다.

### 11-7. 판정
- 3곳 모두 요청 URL·파싱·연결·실패 처리가 정해졌다. 실행에 남은 선행 조건은 **판매처 호스트 3개 허용**(`cissywears.com` · `www.tinyapple.net` · `bobochoses.com`)과 **재시도 없는 1회 요청** 승인이다.
- 기대값: bobochoses 는 같은 매장 `.js` 근거가 있어 결과가 나올 가능성이 높고, 나머지 2곳은 미측정.
