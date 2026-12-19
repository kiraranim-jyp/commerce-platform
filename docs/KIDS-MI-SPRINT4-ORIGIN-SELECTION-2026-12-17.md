# KIDS MI SPRINT 4 — 검증 원상품 선정안 (2026-12-17)

- CPO 추가 지시 「검증 원상품 자동 선정」의 결과다. **선정·조사만** 했다.
- 운영 코드 변경 0 · 커밋 0 · DB 0 · 네트워크 0.
- 🔴 **전부 저장소 기록 기준이다.** 현재 판매 여부 · 현재 가격 · 페이지 접근 가능 여부는 **하나도 확인하지 못했다** ⟹ 「판매 중」으로 표시한 상품은 없다.
- 🔴 최종 선정은 CPO 몫이다. 아래는 CTO 제안이다.

## 0. 방법

- 저장소 JSON 기록(fixture · 측정 산출 · docs)에서 8개 브랜드의 상품 URL 을 모았다. 영구 제외 브랜드는 걸렀다.
- **같은 상품 묶기**: 제조사 품번을 키로 묶었다. 품번은 둘 중 하나에서 찾았다.
  - 기록의 품번 칸 — smallable `AAA…` 같은 판매처 SKU 는 품번으로 보지 않는다.
  - URL·상품명 안의 브랜드 품번 형식: Konges `ks######` · Wynken `WK##?##` · TAO `[sf]#####-###` · Mini Rodini 10자리 · Pèpè `01195-…`.
- **동명 판매처**: 품번 없이 같은 상품명으로 기록된 판매처. 🔴 같은 상품인지는 판정 전이다(색상 차이 포함) — 「후보」로만 센다.
- 국내 판매처(.kr · cafe24 · checkanddot)는 따로 표시했다.

## 1. 브랜드별 집계

| 브랜드 | 상품(묶은 뒤) | 제조사 품번 있음 | 선정 |
|---|---:|---:|---|
| Konges Sløjd | 16 | 4 | 2 |
| The Animals Observatory | 19 | 6 | 3 |
| Wynken | 9 | 3 | 2 |
| Pèpè | 10 | 3 | 2 |
| Mini Rodini | 10 | 6 | 2(신뢰도 낮음) |
| Louise Misha | 4 | **0** | **0** — 품번 없음(smallable SKU 만) |
| Liewood | 3 | **0** | **0** — 품번 없음(smallable SKU 만) |
| Bonpoint | 1 | **0** | **0** — 품번 없음(smallable SKU 만) |

- 🔴 **선정 11개다(16~24 목표 미달).** 규칙 9(억지로 채우지 않는다)에 따랐다.
- 품번이 없는 세 브랜드는 원상품 URL 을 새로 확보해야 검증할 수 있다.

## 2. 브랜드별 선정

표기: ✅ 기록 있음 · ❌ 기록 없음. 가격 · 사이즈는 «기록» 여부다(현재 값 아님).

### Konges Sløjd

| 순위 | 원상품 URL | 상품명 | 제조사 품번 | 가격 | 사이즈 | 후보 판매처 |
|---|---|---|---|---|---|---|
| 1 | kongessloejd.com/en-us/products/ks105721-jody-teddy-onesie-grs-teddy-fleece-swan | Jody Teddy Onesie – Swan | **KS105721**(공식몰 URL) | ❌ | ❌ | 공식몰 다지역(.com en-us·en-gb · .be) + 동명 해외 mudpie-sf · helloarchie · shoppeballoo · junioredition · shopcrushboutique · 🇰🇷 **luksusbaby.kr**(Swan) |
| 2 | kongessloejd.com/products/ks105720-jody-teddy-jacket-grs-teddy-fleece-swan | Jody Teddy Jacket – Swan | **KS105720**(공식몰 URL) | ❌ | ❌ | 공식몰 1 · 동명 판매처 기록 없음 |

- **선정 이유**: 1위는 이번 목록에서 **판매처가 가장 많고 국내 판매처까지 있다**. 국내 시장가와 해외 소싱가를 같은 상품으로 비교할 수 있는 유일한 후보다.
- **검증 가능**: 공식몰 품번 · 다판매처 동일상품 판정 · 국내/해외 가격 비교.
- **미확인**: 가격 · 사이즈 · 재고 전부.
- 🔴 **주의**: KS105721 은 **색상 공통 스타일 번호**다(swan · erba stripe · cerise · amarena 가 같은 번호). 색상은 Swan 으로 고정해야 한다. 다른 색 판매처는 동일상품(SAME)이 아니라 옵션 차이로 다뤄야 한다.
- **신뢰도**: 식별 **상** · 소싱 비교 **상**(판매처 수) · 가격 **미확인**.

### The Animals Observatory

| 순위 | 원상품 URL | 상품명 | 제조사 품번 | 가격 | 사이즈 | 후보 판매처 |
|---|---|---|---|---|---|---|
| 1 | theanimalsobservatory.com/en-gb/products/brown-pupfish-t-shirt-f26100-162-dw | Brown Pupfish T-shirt | **F26100-162**(공식몰 URL) | ❌ | ❌ | 공식몰 지역별 3(en-kr · en-gb · en-us) + 동명 junioredition(Brown · 2 URL) · 🇰🇷 **m.checkanddot.com**(soft brown) |
| 2 | theanimalsobservatory.com/en-us/products/raw-white-pupfish-t-shirt-s26001-221-dw | Raw White Pupfish T-Shirt | **S26001-221** | ❌ | ❌ | 공식몰 지역별 3(en-lt · en-us · en-kr) |
| 3 | theanimalsobservatory.com/en-us/products/deep-blue-pupfish-t-shirt-s26001-234-dw | Deep Blue Pupfish T-Shirt | **S26001-234** | ❌ | ❌ | 공식몰 1 + 동명 zalando.it(deep blue) |

- **선정 이유**:
  - 1위는 국내 판매처가 있고, 공식몰이 **같은 상품을 지역별 URL 로** 판다. 그래서 해외 통화 문제(P1: 접속 위치에 따라 통화가 바뀜)를 직접 시험할 수 있다.
  - 2·3위는 같은 라인의 다른 색이다(식별 축 대조군).
- **미확인**: 가격 · 사이즈 · 재고.
- 🔴 **주의**:
  - zalando 의 「Pupfish **Unisex** T-shirt(THV26G02E)」는 **성인/유니섹스일 수 있다**. 키즈↔성인 제외 규칙(D2) 시험 대상이지, 동일상품 후보로 단정하지 않는다.
  - junioredition 「Grey Heather」는 색이 다르다.
- **신뢰도**: 식별 **상** · 소싱 비교 **중** · 가격 **미확인**.

### Wynken

| 순위 | 원상품 URL | 상품명 | 제조사 품번 | 가격 | 사이즈 | 후보 판매처 |
|---|---|---|---|---|---|---|
| 1 | junioredition.com/products/mixed-media-jacket-in-blue-mix-by-wynken | Mixed Media Jacket – Blue Mix | **WK21W97**(기록 품번 칸) | ❌ | ✅ 4~14 Years(6) | junioredition(Ecru Mix) · 공식몰 wynken.co.uk(Ecru Mix) · nickis.com(7400851022 · 다색) |
| 2 | junioredition.com/en-kr/collections/wynken/products/double-deerstalker-cap-in-blue-soft-tan-by-wynken | Double Deerstalker Cap – Blue/Soft Tan | **WK21A165** | ❌ | ❌ | 동명 junioredition 1 |

- **선정 이유**: 1위는 **품번과 사이즈가 둘 다 기록된 유일한 의류 후보**다. 사이즈 호환성 판정을 실제 데이터로 시험할 수 있다.
- 🔴 **주의**: 다른 판매처는 Ecru Mix 라 **색이 다르다**. Blue Mix 를 파는 판매처는 추가 탐색이 필요하다.
- 2위는 모자라 의류 사이즈 체계 대조군이다.
- **신뢰도**: 식별 **상** · 소싱 비교 **중**(같은 색 판매처 미확인) · 가격 **미확인**.

### Pèpè

| 순위 | 원상품 URL | 상품명 | 제조사 품번 | 가격 | 사이즈 | 후보 판매처 |
|---|---|---|---|---|---|---|
| 1 | junioredition.com/en-kr/products/lulu-t-bar-shoes-in-vernice-nero-by-pepe | Lulu T Bar Shoes – Vernice Nero | **01195-VERNICE-NERO** | ✅ GBP 119 | ✅ EU 28 · 29 | thefrontshop.com(style 1195 · 색 vernice fard) |
| 2 | junioredition.com/en-kr/products/lulu-t-bar-shoes-in-tobacco-by-pepe | Lulu T Bar Shoes – Tobacco | **01195-NEVADA-TOBACCO** | ❌ | ❌ | 동명 junioredition |

- **선정 이유**: 1위는 품번 · 가격 · 사이즈가 **모두 기록된 유일한 후보**다.
- 🔴 **주의**:
  - 1위는 **이미 활성 GT 원본 S5** 다. 새 브랜드 검증이 아니라 기존 기준선 재확인용이다.
  - 신발이라 KIDS 의류 범위 경계에 있다.
  - thefrontshop 은 같은 스타일이지만 다른 색이다.
- **신뢰도**: 식별 **상** · 소싱 비교 **하**(같은 색 다른 판매처 미확인).

### Mini Rodini

| 순위 | 원상품 URL | 상품명 | 제조사 품번 | 가격 | 사이즈 | 후보 판매처 |
|---|---|---|---|---|---|---|
| 1 | junioredition.com/collections/mini-rodini/products/violas-puffer-jacket-in-blue-by-mini-rodini | Violas Puffer Jacket – Blue | 26710102(기록 칸 · 🔴 8자리라 형식이 다른 MR 품번과 다르다) | ❌ | ❌ | 동명 houseofkids.com(「Violas aop Winter jacket」 · 같은 상품인지 불명) |
| 2 | junioredition.com/en-kr/collections/mini-rodini/products/elephant-shrew-chenille-sweatshirt-in-pink-by-mini-rodini | Elephant Shrew Chenille Sweatshirt – Pink | 2672013228 | ❌ | ❌ | 없음 |

- **선정 이유**: 품번이 있는 상품이 전부 junioredition 단일 판매처다. 소싱 비교 가치는 낮고 **식별 축 확인용**이다.
- **신뢰도**: 식별 **중** · 소싱 비교 **하**.

## 3. 통합 우선 검증 순서(제안)

| 순서 | 상품 | 이유 |
|---|---|---|
| 1 | Konges KS105721 Jody Teddy Onesie Swan | 판매처 최다 · **국내 판매처 있음** ⟹ 「국내 시장가 ↔ 해외 최저 소싱가」를 같은 상품으로 볼 수 있는 유일한 후보 |
| 2 | TAO F26100-162 Brown Pupfish | 국내 판매처 있음 · 공식몰 지역별 URL ⟹ 통화 문제(P1) 시험 |
| 3 | Wynken WK21W97 Mixed Media Jacket | 품번 + 사이즈 기록 ⟹ 사이즈 호환성 실데이터 시험 |
| 4 | TAO S26001-234 Deep Blue Pupfish | zalando(성인/유니섹스 가능) ⟹ 키즈↔성인 제외 규칙(D2) 시험 |
| 5 | Pèpè 01195-VERNICE-NERO | 기존 S5 기준선 재확인 |
| 6 | Konges KS105720 · TAO S26001-221 · Wynken WK21A165 | 같은 라인 대조군 |
| 7 | Mini Rodini 2건 | 단일 판매처 — 식별 확인용 |

## 4. 공통 미확인 항목

- 선정 11개 전부: **현재 가격 · 현재 재고 · 페이지 접근 가능 여부 · 기록 시각**.
- 판매처별 배송비 · 관세·부가세 · 정상가/세일가: 수집 경로가 없거나 미확정이다(Sprint 4 §4).
- 동명 판매처가 같은 상품인지: 판정 전이다.

## 5. 다음 단계에 필요한 것

1. **CPO**: 위 선정안 확정(또는 조정).
2. **실제 페이지 접근 수단**: 선정 상품의 현재 가격 · 사이즈 · 재고를 확인하려면 필요하다.
3. **품번 없는 세 브랜드(Louise Misha · Liewood · Bonpoint)**: 원상품 URL 을 새로 확보해야 한다.

## 6. 확정(2026-12-17)

- 위 11개 선정안과 §3 검증 순서로 **확정**됐다.
- 실제 검증은 다음 순서로 한다. 🔴 각 단계는 **실제 페이지 접근 수단이 생긴 뒤** 실행한다.
  1. 상품마다 원상품 페이지(HTML·공개 JSON)를 수집하고 메타데이터를 보존한다(URL · 시각 · 방식 · 상태 · SHA256).
  2. 기존 추출기로 오프라인 재생한다: 브랜드·상품명·품번·가격·통화·사이즈·재고, 필드별 수집 상태 포함.
  3. 국내·해외 후보 페이지도 같은 방식으로 수집하고, 공통 판정 엔진으로 SAME/DIFFERENT/UNCERTAIN 을 낸다.
  4. 소싱 평가(`evaluateOverseasSourcing`)로 공식·참고·제외 후보를 나누고, 원본보다 싼 후보 수를 센다.
- 🔴 이 환경은 판매처 페이지 접근이 종료된 상태이고, 환경 허용 요청을 반복하지 않는다(C14-HOLD-NEXT-01) ⟹ 1~4는 **대기**다.

## 7. KIDS-MI-S4-EXECUTION-01 — 실행 환경 확정 (2026-12-17)

### A. 승인된 실행 환경 확인 (읽기 전용 조회만)

| 확인 대상 | 결과 |
|---|---|
| 현재 클라우드 환경 | `Default` 1개 · network `limited` · allowed_hosts **0개** (패키지 레지스트리·MCP 만 허용) |
| 다른 클라우드 환경 | **없음** (`list_environments` 1건) |
| 연결 가능한 사용자 컴퓨터 폴더 | **없음** (`list_computer_folders` → folders 0 · cannot_be_used 0) |
| 승인된 브라우저 자동화·수집 환경 | **없음** |

⟹ **판매처 페이지에 접근 가능한 승인 환경은 존재하지 않는다.**
🔴 새 환경 생성·네트워크 허용 요청·프록시 우회는 하지 않았다. CEO 수동 HTML 수집도 요청하지 않는다.

### B. 실제 검증 — 11개 전부 미측정

| # | 원상품 | 수집 | 추출 | 후보 판정 | 소싱 평가 |
|---|---|---|---|---|---|
| 1~11 | §6 확정 순서 그대로 | **UNREACHABLE(실행 환경 없음)** | 미측정 | 미측정 | 미측정 |

원문 파일·SHA256 은 **생성되지 않았다**(수집 0건). 성공으로 추정하지 않는다.

### 스프린트 검증 한계 (오프라인 결과 기준으로 확정)

| 축 | 확정된 것 | 미측정 |
|---|---|---|
| 동일상품 해외 판매처 | 기록 데이터(S1·S2)에서 공식 후보 확인 — S1 scoutandcokids GBP 37 · S2 thefrontshop USD 58 · scoutandcokids GBP 37 | 신규 11개 상품 |
| 사이즈 호환 | 규칙 구현·오프라인 검증 완료 | 운영 해외 후보 사이즈 배선(별도 단위) |
| 판매처별 실제 가격 | 기록 시점 표시가 | 현재가 |
| 배송·관세·부가세·수수료 | 실제/추정/계산불가 분리 구현 · KIDS 관세·부가세 **확인 필요**(null) | 공식 세율 근거 |
| 원본 대비 비용 절감 | 기록 데이터에서 원본보다 싼 해외 공식 후보 **0건** | 신규 11개 상품 |

⟹ 「해외 소싱이 원본보다 싸다」는 **증명되지 않았다.** 다음 실행 기회는 승인된 접근 환경이 생길 때다.
