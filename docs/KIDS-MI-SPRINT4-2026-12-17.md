# KIDS MI SPRINT 4 — 다중 브랜드 검증 준비 · 소싱 비용 근거 (2026-12-17)

- 기준 커밋 `eb8a7693`. 🔴 커밋·push·merge·배포·DB 변경 **없음**(CPO 지시).
- 네트워크로 실제 판매처 페이지에 접근하지 않았다(접근 종료 상태 유지 · 재시도 금지).

## 1. STEP 0 — 기존 변경 보존(검증 완료)

| 항목 | 값 |
|---|---|
| branch / HEAD | `claude/tender-goodall-fe18pb` / `eb8a7693512609a5e36a4cf0888d593d5a3ea075` · origin 대비 0/0 |
| staged | 없음 |
| patch | `preserve-2026-12-17d/tracked.patch` 19,278B · SHA256 `ef1b83cd…aceb921` |
| 묶음 | `preserve-2026-12-17d.tar.gz` · SHA256 `6d9ea341…714744b` |
| 복구 테스트 | 깨끗한 임시 worktree(HEAD)에 `git apply --check` → 적용 → 미추적 파일 복사 ⟹ `git status` 가 현재 작업트리와 **완전히 같다**(12항목). 임시 worktree 는 제거했다 |
| 한계 | 🔴 보존 위치가 세션 scratchpad 다. 컨테이너가 회수되면 사라진다. 저장소 밖의 지속 저장소는 이 환경에 없다 — 지속 보존은 별도 브랜치 커밋뿐이고 그것은 승인 사안이다 |

## 2. STEP 1 — 브랜드별 원상품 URL 후보(저장소 기록만 · 🔴 CTO 가 확정하지 않음)

- 방법: 저장소의 JSON 기록(fixture · 측정 산출 · docs)에서 브랜드가 URL·상품명·브랜드 칸에 나오는 상품 URL 을 모았다.
- 영구 제외 브랜드는 걸렀다. 쿼리 문자열을 떼고 중복을 합쳤다.
- 🔴 **기록에 수집 시각이 없다.** 🔴 **현재 판매 여부·접근 가능 여부는 확인하지 못했다.**
- 🔴 smallable 의 `AAA…` 는 **판매처 SKU** 이고 제조사 품번이 아니다.

| 브랜드 | 기록 URL | 상품 URL | 가격 기록 | 품번 기록 | 사이즈 기록 |
|---|---:|---:|---:|---:|---:|
| Mini Rodini | 12 | 11 | 0 | 7 | 0 |
| Louise Misha | 4 | 4 | 0 | 3 | 0 |
| Pèpè | 9 | 9 | 1 | 2 | 1 |
| Wynken | 10 | 8 | 0 | 4 | 2 |
| Konges Sløjd | 40 | 20 | 1 | 1 | 1 |
| The Animals Observatory | 31 | 23 | 1 | 0 | 1 |
| Liewood | 3 | 3 | 0 | 3 | 0 |
| Bonpoint | 1 | 1 | 0 | 1 | 0 |

브랜드별 상위 후보(기록 정보가 많은 순 · 최대 3개):

| 브랜드 | URL | 상품명 | 품번 | 가격 | 사이즈 |
|---|---|---|---|---|---|
| Mini Rodini | folkberlin.com/products/gingham-woven-trousers | Karierte Webhose, besonders weich, 116 - | - | - | - |
| Mini Rodini | junioredition.com/collections/mini-rodini/products/elephant-shrew-aop-tee-in-bei | Elephant Shrew Tee in Beige by Mini Rodi | 2672012913 | - | - |
| Mini Rodini | junioredition.com/collections/mini-rodini/products/violas-puffer-jacket-in-blue- | Violas Puffer Jacket in Blue by Mini Rod | 26710102 | - | - |
| Louise Misha | smallable.com/en/product/astrid-organic-cotton-jacket-cream-louise-misha-381712 | Astrid Organic Cotton Jacket / Cream | AAA1620718 (판매처 SKU) | - | - |
| Louise Misha | smallable.com/en/product/dalila-reversible-fur-coat-carreaux-framboise-louise-mi | Dalila Reversible Fur Coat Carreaux / Fr | AAA1822268 (판매처 SKU) | - | - |
| Louise Misha | smallable.com/en/product/tender-coat-cream-louise-misha-434534 | Tender coat / Cream | AAA1822293 (판매처 SKU) | - | - |
| Pèpè | junioredition.com/en-kr/products/lulu-t-bar-shoes-in-vernice-nero-by-pepe | Lulu T Bar Shoes in Vernice Nero by PèPè | 01195-VERNICE-NERO | 119 GBP | Size:2 |
| Pèpè | junioredition.com/en-kr/products/lulu-t-bar-shoes-in-tobacco-by-pepe | Lulu T Bar Shoes in Tobacco by PèPè | 01195-NEVADA-TOBACCO | - | - |
| Pèpè | thefrontshop.com/products/pepe-style-1195-vernice-fard | 더프론트샵 | - | - | - |
| Wynken | junioredition.com/collections/wynken/products/mixed-media-jacket-in-ecru-mix-by- | Mixed Media Jacket in Ecru Mix by Wynken | WK21W97 | - | 6개 |
| Wynken | junioredition.com/products/mixed-media-jacket-in-blue-mix-by-wynken | Mixed Media Jacket in Blue Mix by Wynken | - | - | 6개 |
| Wynken | nickis.com/products/wynken-jacke-mixed-media-mehrfarbig-7400851022 | Jacke Mixed Media Mehrfarbig | - | - | - |
| Konges Sløjd | junioredition.com/en-kr/collections/konges-slojd-baby-clothing/products/jody-ted | Jody Teddy Onesie in Erba Stripe by Kong | - | 139500 KRW | Size:5 |
| Konges Sløjd | junioredition.com/en-kr/collections/all-sale/products/spotty-short-sleeve-polo-i | Short Sleeve Polo in Stripie Stripe by K | KS105090 | - | - |
| Konges Sløjd | kongessloejd.com/products/ks105720-jody-teddy-jacket-grs-teddy-fleece-swan | JODY TEDDY JACKET - swan | - | - | - |
| The Animals Observatory | junioredition.com/collections/the-animals-observatory/products/pupfish-kid-t-shi | 타오 26FW Pupfish Kid T-Shirt The Animals  | - | 38 EUR | Size:5 |
| The Animals Observatory | theanimalsobservatory.com/en-us/products/deep-blue-pupfish-t-shirt-s26001-234-dw | Deep Blue Pupfish T-Shirt | - | - | - |
| The Animals Observatory | theanimalsobservatory.com/en-kr/products/brown-pupfish-t-shirt-f26100-162-dw | Brown Pupfish T-shirt | - | - | - |
| Liewood | smallable.com/en/product/max-hearts-recycled-fiber-uv-protection-swimsuit-pink-l | Max Hearts Recycled Fiber UV Protection  | AAA1725660 (판매처 SKU) | - | - |
| Liewood | smallable.com/en/product/nolan-pandas-recycled-fiber-sherpa-jacket-beige-liewood | Nolan Pandas Recycled Fiber Sherpa Jacke | AAA1725870 (판매처 SKU) | - | - |
| Liewood | smallable.com/en/product/nolan-sherpa-jacket-recycled-fiber-hearts-pink-liewood- | Nolan Sherpa Jacket Recycled Fiber Heart | AAA1725878 (판매처 SKU) | - | - |
| Bonpoint | smallable.com/en/product/lilibet-fleurie-embroidered-dress-ecru-bonpoint-419597 | Lilibet Fleurie Embroidered Dress / Ecru | AAA1769665 (판매처 SKU) | - | - |
➡ **CEO 결정 필요** — 브랜드당 원상품 2~3개 선택. 원상품이 정해지면 실제 페이지 접근 수단이 필요하다.

## 3. STEP 2 — 사이즈 호환성(구현)

| 상태 | 뜻 | 처리 |
|---|---|---|
| `COMPATIBLE` | 정규화 후 같은 사이즈 표기가 하나 이상 있다 | 공식 후보 가능 |
| `NO_OVERLAP_FOUND` | 둘 다 있는데 겹치는 표기가 없다 | 참고 후보 — 🔴 체계가 달라 못 맞춘 것일 수 있어 불일치로 단정하지 않는다 |
| `UNKNOWN` | 한쪽이라도 사이즈 정보가 없다 | 참고 후보 — 호환으로 보지 않는다 |

- 정규화: years/yrs/ans/jahre → y · months/mths/mois/monate → m · 공백 제거.
- 🔴 사이즈별 재고(그 사이즈를 지금 살 수 있는가)는 수집되지 않는다.
- 🔴 **운영 배선 한계** — 해외 후보 증거 레코드에 사이즈가 실리지 않는다.
  - 그래서 운영 MI 에서는 해외 후보 전부가 「사이즈 호환 미확인」 참고 후보가 된다(CPO §4-3 그대로).
  - 레코드에 사이즈를 싣는 것은 후보 증거 계약 변경이라 이번 범위에서 하지 않았다 — **다음 구현 단위 후보**.
- 기록 대입(실제 수집 사이즈 칸 사용):
  - S1 scoutandcokids GBP 37 · S2 thefrontshop USD 58 · S2 scoutandcokids GBP 37 은 사이즈 호환 확인 ⟹ 공식 후보 유지.
  - 원본보다 싼 공식 후보: **0**.

## 4. STEP 3 — 비용 근거

| 비용 | 조사 결과 | 상태 |
|---|---|---|
| 정상가/세일가 | 후보 기록은 표시가 하나(`variants[0].price` · JSON-LD offers.price). Shopify `compare_at_price` 는 수집·보존되지 않는다 | UNKNOWN |
| 판매처별 배송비 | 수집 경로 없음. 셀러 기본값을 모든 판매처에 같이 쓴다 | ESTIMATED(공통값) |
| 관세·부가세 | `KIDS_FASHION` 정책 「확인 필요」 유지. 공식 출처 조회 시도 — 이 환경의 웹 검색은 미국 결과만 돌려줘 **관세청·국가법령정보센터 원문을 확보하지 못했다**(미국 HTS 자료만 나왔다) | 확인 필요(계산 불가) |
| 결제·환전·구매대행·검수 | 수집 경로 없음 | UNKNOWN |

- 🔴 세율을 정하지 않았다. 0 으로 채우지 않았다. 「최저 도착 원가」 표현을 쓰지 않았다.
- 관세·부가세 확정에 필요한 확인 항목(관세사·세무 확인 대상):
  - HS 6111(영유아)/6209 · 6109 등 품목분류
  - 원산지별 세율 · FTA 원산지 증빙
  - 과세가격(운임·보험료 포함 여부)
  - 부가세 과세표준
  - 소액면세·목록통관
  - 개인/사업자 수입 차이 · 매입세액 공제

## 5. STEP 4 — CASE

- 공식 CASE **불변**(계약 C-2).
- 소싱 CASE 병행:
  - 공식 소싱 후보가 없거나 원본이 최저면 두 CASE 의 원가가 같다.
  - 세금 미확정이면 근거 칸이 `PRODUCT_PRICE_TAX_UNKNOWN` 이다.
- 공식 후보 · 참고 후보(재고 미확인 · 사이즈 미확인) · 제외 후보를 분리한다.

## 6. 검증

| 항목 | 결과 |
|---|---|
| `kids-same-sourcing.test.ts` | 29/29 |
| 변이 Z1 사이즈 미확인을 호환으로 | 1 FAIL |
| 변이 Z2 정규화 제거 | 3 FAIL |
| 이전 변이 R1~R5 | 유지 |
| 전체 회귀 | 실패 20파일/57건 — 기준선과 완전 동일 · 새 실패 0 |
| typecheck | admin 0 · crawler 5(기준선) |
| build | 성공 |

## 7. 완료 판정

| 조건 | 상태 |
|---|---|
| A 기존 변경 보호 | 🟢(단, 지속 저장소 없음) |
| B 다중 브랜드 실제 검증 | 🔴 대기 — CEO 원상품 선택 + 실제 페이지 접근 수단 |
| C 옵션·가격 | 🟡 사이즈 호환 판정 구현 · 운영 후보에 사이즈 미배선 · 정상가/세일가 미수집 |
| D 비용 | 🟡 계산 불가 보존 · 공식 세율 근거 미확보 · 판매처 배송비 미수집 |
| E CASE | 🟢 공식 불변 · 소싱 병행 · 참고 분리 |
| F 품질 | 🟢 테스트 29/29 · 변이 전부 감지 · 회귀 새 실패 0 · typecheck 기준선 · build 성공 |
