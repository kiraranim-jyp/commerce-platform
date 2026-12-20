export * from "./category-path";
export * from "./color-option-sanity";
export * from "./country-flag";
export * from "./official-variant-model-code";
export * from "./error-codes";
export * from "./image-types";
export * from "./product-facts";
export * from "./brand-identity";
export * from "./product-identity-dna";
export * from "./product-types";
/* NEXT-04d Phase A — product-types 뒤에 온다. master-product 는 그 파일의
   타입에서 «파생» 될 뿐이라 반대 방향 의존이 없다. */
export * from "./master-product";
/* Commerce-6 C-2E — 원본 재고 «사실» 해석. 세 채널이 같은 함수 하나를 본다.
   listing 이 아니라 여기 있는 이유: marketplace 어댑터도 써야 하는데 그쪽은
   listing 을 import 하지 않는다(넣으면 순환이 된다). 그리고 이것은 등록의
   성질이 아니라 «상품의 사실» 이다. */
export * from "./source-stock";
/* 장기 스프린트 S-16 — 택배사 Common 하나 + 채널 Mapping. 🔴 채널마다 칸을
   만들지 않는다(Commerce 30개면 택배사 30칸이 된다). */
export * from "./common-carrier";
/* 장기 스프린트 S-20/21/22 — 필드 상태 표준 · 값의 출처 · 공통 Readiness.
   🔴 새 채널을 붙일 때의 «순서» 를 타입으로 고정한다. */
export * from "./field-requirement";
export * from "./common-field";
export * from "./common-confirmation";
// MARKET-RESEARCH-ERROR-UX-01 — 외부 사이트 장애를 셀러의 말로 바꾸는 공통 분류.
export * from "./extraction-failure";
export * from "./korean-discovery-query";
/* 🔵 V8 PART 1 — **Preview 에서 실제 외부 API 를 부르지 않는다**(CPO 결정 ①).
   🔴 여기 있는 이유: 차단 대상 owner 가 `apps/admin`(채널 client) «그리고»
   `packages/crawler`·`packages/image`(Gemini) 양쪽에 있고, 둘 다 shared 를 본다.
   정책을 한 파일이 소유하려면 이 자리뿐이다 — 복제하면 둘이 갈라진다. */
export * from "./external-call-policy";
/* 🔵 V8 PART 6 — 국내 가격 집계 «자격 근거» 어휘(타입 전용).
   🔴 판단은 app 의 해석기가 소유한다 — 여기 있는 이유는 저장 계층과 crawler
   테스트가 같은 어휘를 봐야 하고 crawler 의 rootDir 이 app 파일을 거부해서다. */
export * from "./domestic-aggregation-basis";
