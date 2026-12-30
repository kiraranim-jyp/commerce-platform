# D-ALIAS-1 · D-BRAND-VENDOR-1 전체 영향 측정 + 기준 데이터 63쌍 재측정 (2026-12-30)

> CPO 승인 — **조사·측정 전용.** 코드·별칭 사전·정규화 규칙·Identity 기준·국내 가격 적격성 변경 **0**.
> Production DB 쓰기 **0**(DB 지문 34개 테이블 전후 변경 0) · 유료 검색 **0** · 신규 분석 **0**.
> 외부 호출: 후보 상품 페이지 **34회 GET**(운영 추출 함수 `factsFromProductUrl` · 후보 브랜드 값이 DB 에 저장되지 않아서 필요했다).
> 측정 하니스는 임시 파일로 돌리고 **삭제했다**(커밋 0).

## 0. 결론

| 항목 | 판정 |
|---|---|
| D-ALIAS-1 결함 실재 | **FAIL** — 비교 단계에서 거짓 `BRAND_MISMATCH` 6행 · 한글 검색어 미생성 5개 스냅샷 |
| D-ALIAS-1 실제 판매 판단 오류 | **PASS** — 오판 0 · 후보 유실 0 · 가격 적격성/MI 최종 변화 0 |
| D-ALIAS-1 검색 재현율 영향 | **NOT VERIFIED** — 재검색(외부 비용) 없이는 잴 수 없다 |
| D-BRAND-VENDOR-1 결함 실재 | **FAIL** — `LM WOMEN` 9개 상품의 검색어·브랜드 비교 입력이 라인명 |
| D-BRAND-VENDOR-1 실제 판매 판단 오류 | **PASS**(관측 범위) — 저장 후보 3건 전부 무관 상품 · 치환 반사실 변화 0 |
| D-BRAND-VENDOR-1 후보 유실 | **NOT VERIFIED** — 9/9 후보 0, 재검색 없이는 원인 분리 불가 |
| 63쌍 재측정 · 회귀 | **PASS** — 오판 증가 0 · 기존 대비 변화 2건(둘 다 사람 SAME → EXACT 개선) |
| 63쌍으로 수정 효과 증명 | **NOT VERIFIED** — 63쌍에 Konges·louisemisha 원상품이 **없다**(무회귀만 증명) |

## 1. D-ALIAS-1 — Konges Sløjd 표기

### 1-1 발생 빈도 (Production 원상품 799개 스냅샷 전수)

| 원상품 brand 값 | 스냅샷(=고유 상품) | 등록부 별칭 | 상태 |
|---|---|---|---|
| `Konges Slojd Clothing` | 12 (08-04~08-11) | 「콩제슬래드」 | 정상 |
| `Konges Sløjd` | **4** (12-27~28, 최신) | 없음 | 🔴 D-ALIAS-1 |
| `Konges Sløjd Clothing` | **1** (08-28) | 없음 | 🔴 D-ALIAS-1 |
| `Konges Sløjd Summer 26 Drop 1` | 2 (08-11) | 없음 | 별 결함(시즌 꼬리 미제거) |

출처는 전부 junioredition.com — 같은 사이트가 시기별로 `ø`/`o` 를 다르게 적는다.

### 1-2 차이가 생기는 위치 (운영 함수 직접 호출)

- 별칭 조회 `lookupBrandAlias`·`isKnownProductBrand` — NFKD + 결합 발음기호 제거만 한다. `ø` 는 분해되지 않는 글자라 `Konges Sløjd` → 별칭 **null**.
- Identity 브랜드 비교 `brandsCompatible("Konges Sløjd", x)` — `Konges Slojd` · `Konges Slojd Clothing` · 「콩제슬래드」 **전부 false**. (`Clothing` 꼬리는 `resolveBrandIdentity` 가 이미 떼어낸다 — 막는 것은 `ø` 하나다.)
- 리포에 `ø→o` 매핑이 이미 있다(`brand-resolver.ts normalizeBrandKey` · 집계 전용) — 비교 경로는 그것을 쓰지 않는다.
- 화면 관련성 `titleCarriesOriginBrand` — 「[콩제슬래드]…」 제목에 **true**(표기 차이를 이미 접는다) ⟹ UI 영향 0.

### 1-3 단계별 영향

| 단계 | 영향 |
|---|---|
| ① 브랜드 추출 | 사이트 원문 차이(추출기 결함 아님) |
| ② 검색어 생성 | 🔴 5개 스냅샷에서 한글 질의·목록 탐색 별칭·등록부 폴백이 **생성되지 않는다** · 재현율 효과 **NOT VERIFIED** |
| ③ 후보 수집 | 0 — 웹 검색은 영문 질의로 돌았다(foretforet 국내 후보도 수집됨) |
| ④ 후보 저장 | 0 — BRAND_MISMATCH 는 «보류» blocker 이고 제외가 아니다 |
| ⑤ 관련성 판정 | 0 |
| ⑥ Identity | 🔴 거짓 `BRAND_MISMATCH` **6행 / 4개 스냅샷** — folkberlin 4(후보 brand `Konges Slojd`) · foretforet 2(`KONGES SLOJD`) |
| ⑦ 국내 가격 적격성 | 0 |
| ⑧ MI 최종 | 0 |

### 1-4 반사실 — `ø` 접기만 적용(측정 전용 · 코드 변경 아님)

| 스냅샷 | 후보 | 현재 | 접기 후 | 남는 blocker |
|---|---|---|---|---|
| d5a8cff3 2 Pack Heart Jacquard | folkberlin 「2 Pack Jacquard Socks 'Anchor'」 | PRESUMED_SAME | PRESUMED_SAME | MATERIAL |
| fe938e8c Luc Overalls | folkberlin 「Ace Romper 'Blue Stripe'」 | PRESUMED_SAME | PRESUMED_SAME | NO_TITLE_OVERLAP · GARMENT_FORM |
| a5c1b394 Nuka Jacket Coeur Amour | foretforet 「[콩제슬래드]NUKA 자켓_AMOUR JAZZY」 | SIMILAR | SIMILAR | (없음 · 축 부족) |
| a5c1b394 | folkberlin 「Jody Mittens 'Coeur Eclipse'」 | SIMILAR | SIMILAR | NO_TITLE_OVERLAP |
| cbe143f6 Ditzy Dress | foretforet 「[콩제슬래드]쉬나 리본 원피스」 | SIMILAR | SIMILAR | NO_TITLE_OVERLAP |
| cbe143f6 | folkberlin 「Doll Stroller, Ditzy Dot」 | SIMILAR | SIMILAR | NO_TITLE_OVERLAP · MATERIAL |

판정 변화 **0/6**. 상품명이 서로 다르다(양말 vs 양말 다른 무늬 · 롬퍼 vs 멜빵바지 · 장갑 vs 재킷 · 유모차 vs 원피스).
🔴 foretforet NUKA 자켓은 같은 모델명·다른 무늬명이다 — 사람 판정이 없으므로 **NOT VERIFIED**(동일상품으로 단정하지 않는다).

## 2. D-BRAND-VENDOR-1 — 판매사 라인명

### 2-1 발생 빈도 (한 사이트 안에서 브랜드 값이 갈리는 호스트 전수)

| 호스트 | brand 값 | 스냅샷 | 상태 |
|---|---|---|---|
| louisemisha.com | `LM WOMEN` | **9** (12-27~28) | 🔴 D-BRAND-VENDOR-1 |
| louisemisha.com | `LM KID GIRLS` | 2 (11-10 · 12-13) | 별칭 등록(12-13) **이전** 생성분 · 현재 규칙상 해결 |
| louisemisha.com | `Louise Misha` | 8 | 정상(7건은 `VENDOR_LINE_ALIAS` 적용) |
| liewood.com | `LIEWOOD LIVING` 6 · `LIEWOOD WEAR` 2 | 8 | Identity 영향 0(`brandsCompatible(…, "Liewood")` true) · 검색어 문자열 차이만 |

그 외 799개 스냅샷에서 같은 모양(브랜드몰 vendor = 하위 라인명) **0건**.

### 2-2 단계별 영향 (`LM WOMEN` 9개)

| 단계 | 영향 |
|---|---|
| ① 브랜드 추출 | 🔴 Shopify vendor 의 여성 라인명이 브랜드로 저장 |
| ② 검색어 생성 | 🔴 9/9 질의가 `"LM WOMEN" … 국내해외 동일상품 판매처` · 한글 별칭 null |
| ③ 후보 수집 | 9/9 국내·해외 후보 0 — 원인(라인명 vs 실제 공급 없음) **NOT VERIFIED** |
| ④ 후보 저장 | 저장 후보 3건(부츠·크롭 재킷·원피스) — 전부 무관 상품 |
| ⑤⑥ 관련성·Identity | `brandsCompatible("LM WOMEN","Louise Misha")` false · 치환 반사실 판정 변화 **0/2** |
| ⑦⑧ 가격 적격성·MI | 0 |

🔴 맥락 — CPO 가 2026-12-13 에 `LM WOMEN` 을 별칭 대상에서 **의도적으로 제외**했다(아동 라인 넷만 승인 · `vendor-line-brand-alias.ts`). 여성 라인은 현재 카테고리(아동의류) 밖이다 ⟹ 수정 여부는 **범위 결정**이다.

## 3. 측정 중 새로 본 것 (수정 안 함)

- **D-BRAND-ESCAPE(신규 후보)** — kids-world.com 후보 브랜드가 `Konges Sløjd` **이스케이프 문자열 그대로** 다(「Konges Sløjd 멜빵바지 … 뤽 블루 스트라이프」 · 원상품 Luc Overalls). `ø` 접기로도 풀리지 않는다 · 판정 UNKNOWN. 후보 브랜드가 DB 에 저장되지 않아 빈도 **NOT VERIFIED**(관측 1건).
- 시즌 꼬리 미제거 — `Konges Sløjd Summer 26 Drop 1` 2 · `Misha & Puff Winter 25` 3 · `Misha & Puff Fall 26 Drop 2` 1.

## 4. 기준 데이터 63쌍 재측정 (현재 Production 판정 함수 · 오프라인)

- 입력: WU-068 통합 GT — 기존 51(UNCERTAIN 1 제외) + 신규 19(UNCERTAIN 6 제외) = **63**(사람 SAME 37 · DIFFERENT 26). 원본·정답 변경 0.
- UNCERTAIN **7쌍은 NOT VERIFIED** 로 분리(정답 임의 지정 0).

| 판정 | 사람 SAME | 사람 DIFFERENT |
|---|---|---|
| SAME | 18 | **2** (C06 · S1-6 — 기존 알려진 오판) |
| PRESUMED_SAME(보류) | 8 | 8 |
| SIMILAR | 9 | 7 |
| CONFLICT | 2 | 8 |
| UNKNOWN | 0 | 1 |

| 가격 tier | 사람 SAME | 사람 DIFFERENT |
|---|---|---|
| EXACT | 16 | 2 |
| COMPARISON | 16 | 16 |
| REFERENCE | 0 | 2 |
| EXCLUDED(후보 제외) | 5 | 6 |

- EXACT 정밀도 16/18 = **88.9%** · 재현율 16/37 = **43.2%**.
- WU-068 기록 대비 바뀐 쌍 **2** — C10 trenbe · C34 cissywears(둘 다 사람 SAME · COMPARISON → EXACT). 회귀 **0**.
- 브랜드 blocker 가 붙은 쌍 15 — 전부 다른 원인(샵 이름 「비스킷」을 브랜드로 적음 · 브랜드 누락). D-ALIAS-1 / D-BRAND-VENDOR-1 해당 **0**.
- `ø` 접기 반사실을 63쌍 전체에 적용 — 변화 **0쌍**.

## 5. 수정 필요 여부와 예상 영향 (CPO 판정용)

| 결함 | 최소 수정 후보 | 기대 효과 | 위험 | CTO 의견 |
|---|---|---|---|---|
| D-ALIAS-1 | 비교·별칭 조회에서 `ø` 등 비분해 글자만 접기(접미사 규칙 없이 · 기존 `normalizeBrandKey` 매핑 재사용) | 거짓 BRAND_MISMATCH 6행 제거 · 5개 상품에 한글 질의 생성(재현율 **NOT VERIFIED**) | 63쌍 변화 0 · P0-A.23 접미사 사고와 다른 축 | 낮은 위험·낮은 관측 효과 — 승인 시 구현 가능 |
| D-BRAND-VENDOR-1 | `VENDOR_LINE_BRAND_ALIASES` 에 `LM WOMEN` 추가 | 9개 상품 검색어·비교 입력 정상화 | 여성 라인은 현재 카테고리 밖 · 12-13 CPO 제외 결정과 충돌 | 범위 결정 사안 — CPO |
| D-BRAND-ESCAPE | 후보 브랜드 JSON 이스케이프 해제 | 미측정 | 미측정 | 빈도부터 잰다 |

## 6. 한계

- 후보 브랜드 값이 DB 에 저장되지 않아 34개 후보 페이지를 **지금 시점** 으로 다시 읽었다. 저장된 판정 재현 27/34(차이 7건은 전부 다른 브랜드 후보의 SIMILAR↔PRESUMED_SAME · 브랜드 blocker 는 34/34 재현).
- 검색 재현율 효과는 재검색 없이 잴 수 없다(외부 비용) ⟹ NOT VERIFIED.
