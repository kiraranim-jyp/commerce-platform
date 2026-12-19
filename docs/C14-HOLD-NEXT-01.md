# C14-HOLD-NEXT-01 — C14 보류 확정 · 기록된 실제 페이지 근거로 사람 SAME 실제 회복 측정 (2026-12-16)

> 기준 커밋 `da25521c`.
> 🔴 운영 코드 변경 **0** · Production DB 0 · 배포 0 · 판정 규칙·별칭·threshold 변경 0.
> 🔴 `bobochoses.co.jp` · `kihanan.com` 접근 재시도 0 · 환경 허용 요청 0 · `C14_LIVE` 하니스 실행 0(보존).
> 측정 하니스: `apps/admin/src/app/api/price-history/_lib/__tests__/kids-recorded-evidence-recovery.test.ts`

## A. C14 상태 확정

- C14 = **HOLD(PRESUMED_SAME)** · 차단 사유 `SOURCE_BRAND_UNCONFIRMED`(원본 브랜드 미확인).
- 원본 vendor 「AW26」은 브랜드로 인정하지 않는다(시즌 코드).
- 「BOBOCHOSES ボボショーズ」 별칭 추가 0.
- 「BOBO CHOSES Japan」 국가 접미사 처리·치환 0.
- 원본 HTML 미확보 · `Organization.name` 미측정. 복구 성공으로 보고하지 않는다.
- 이번 재판정에서도 C14 는 그대로다(아래 표).

## B. 조사 대상과 실제 확보된 증거

- 새 네트워크 접근 없이 **저장소에 이미 있는 실제 fetch 기록** 을 찾았다:
  - `docs/identity-gt-master/STEP4-EVIDENCE.json`(IDENTITY-GT-EVIDENCE-MASTER-REVIEW-01 Step 4)
  - 후보 70곳을 **운영 추출기로 실제 fetch** 한 기록이다. HTML 바이트 수 · fetch 경로 · 필드 17개의 수집 상태(A 수집됨 / B 있으나 미수집 / C 사이트에 없음 / D 수집 실패) · 수집값 · 출처 자리가 있다.
  - 🔴 HTML 원문 자체는 저장돼 있지 않다. 운영 추출기가 그 원문에서 **읽어 낸 값** 이 기록돼 있다.
- KIDS 평가 fixture 의 후보 정보는 그보다 **이전 추출** 이다. 그래서 일부 칸이 비어 있었다(예: C27 브랜드).
- 활성 90쌍(라벨 22 + 파생 68) **전부** 이 기록과 URL 로 짝지어졌다.
  - 사람 SAME 9건 중 8건은 fetch OK, **S3-1 은 그 기록에서도 fetch 실패(UNREACHABLE)** ⟹ 미측정.

### 사람 SAME 9건 — 기록된 실제 페이지 근거

| 쌍 | 기록(fetch) | 브랜드 칸 | 품번 칸 | 결과 |
|---|---|---|---|---|
| S1/C27 beaumonde | OK · HTML 120,709B | **A 「Bobo Choses」**(KIDS fixture 는 비어 있음) | C 사이트에 없음(품번은 제목에 「B226AC010」) | 🟢 **PRESUMED_SAME → SAME · 집계 INCLUDED** |
| S3/C11 bobochoses.co.jp/ja | OK · Shopify JSON | B 있으나 미수집(vendor = 시즌 코드 「SS26」 · MI-034) | A 「B126AI018」 | 변화 없음 · `CANDIDATE_BRAND_UNCONFIRMED` |
| S3/C37 bobochoses.co.jp | OK · Shopify JSON | B(같은 이유) | A 「B126AI018」 | 변화 없음 · `CANDIDATE_BRAND_UNCONFIRMED` |
| S6/C14 kihanan | OK · Shopify JSON | A 「BOBOCHOSES ボボショーズ」(vendor) | C | 변화 없음 · HOLD(원본 브랜드 미확인) |
| S1/S1-1 rboutique | OK · HTML 613,307B | A 「BOBO CHOSES」(JSON-LD) | **C 사이트에 없음** | 변화 없음 · SIMILAR |
| S2/S2-1 stockmann | OK · HTML 352,384B | A 「BOBO CHOSES」(JSON-LD) | **C 사이트에 없음** | 변화 없음 · SIMILAR |
| S3/S3-1 stadtlandkind | 🔴 UNREACHABLE | D | D | **미측정** |
| S1/S1-4 kolkid | OK · Shopify JSON | A | C | 변화 없음 · `FIT`(관측된 차이 — 정보 누락 아님) |
| S1/S1-7 bobochoses.com | OK · Shopify JSON | A | A 「B226AB046」 | 변화 없음 · CONFLICT(키즈↔베이비 라인 품번) |

후보 정보 누락의 원인(D-2 · D-3):
- **후보 브랜드 누락 3건**
  - C27: 이전 추출의 문제였다. 현재 추출기는 읽는다 ⟹ **회복.**
  - C11 · C37: 페이지 브랜드 칸이 시즌 코드라 기존 규칙이 거부한다. 추출 결함이 아니다 ⟹ 기존 규칙으로는 회복 불가.
- **후보 품번 누락 3건**
  - S1-1 · S2-1: 품번이 **페이지에 없다**(C). 추출이 놓친 것이 아니다.
  - S3-1: 수집 실패 ⟹ 미측정.
  - 남는 경로는 브랜드+상품명이다. 상세설명(「Long-sleeved T-shirt …」 등)은 운영 판정 연결이 금지된 근거라 쓰지 않았다(헌장 §5-D).

## C. 실제 회복 — 기존 판정 규칙 그대로

방법:
- 기록에서 **A(운영 추출기가 실제로 읽은 값)** 인 브랜드·품번 칸만 후보에 반영했다. B/C/D 는 아무것도 바꾸지 않는다.
- 원본 쪽은 바꾸지 않는다.
- 같은 갱신을 사람 DIFFERENT 와 파생 쌍에도 똑같이 적용해 거짓 SAME 을 함께 셌다.

| 지표 | 전 | 후 |
|---|---:|---:|
| 사람 SAME 재현 | 8 / 17 | **9 / 17** |
| 사람 SAME 회복 | — | **S1/C27**(SAME · 품번 근거 · 국내 집계 INCLUDED) |
| 사람 SAME 손실 | — | **0** |
| 라벨 쌍 거짓 SAME | 1(S1/S1-6) | **0** |
| 새 거짓 SAME(라벨 + 파생 90쌍) | — | **0** |

- 🟢 **S1/S1-6(사람 DIFFERENT · 「반팔이고 컬러 다름」)이 바로잡혔다.**
  - 기존 유일한 거짓 SAME 이었다.
  - 실제 페이지 기록에 품번 「B226AC141」이 있었고, 원본 B226AC010 과 충돌해 CONFLICT · 집계 제외가 됐다.
- 근거가 갱신된 쌍은 16개다. 판정이 바뀐 것은 위 두 쌍뿐이다.

### 회복 건수 구분(CPO 요구)

| 구분 | 건수 | 대상 |
|---|---:|---|
| **실제 회복**(기록된 실제 페이지 근거 + 기존 추출기 + 기존 판정 규칙) | **1** | C27 |
| 회복 가능하나 근거 없음 / 정책 대상 | 0 | — |
| 미측정 | 1 | S3-1(fetch 실패) |
| 회복 불가(기존 규칙상) | 7 | C11·C37(페이지 브랜드 칸 = 시즌 코드) · C14(원본 브랜드 HOLD) · S1-1·S2-1(페이지에 품번 없음 · 상품명 일부 일치) · S1-4(FIT) · S1-7(품번 충돌) |

- 🔴 직전 보고의 반사실 상한(8→12)은 성과로 세지 않는다. 이번 숫자는 실제 근거만이다.

## D. CPO 확인이 필요한 점 하나(구현 0)

> 🟢 **결정됨(2026-12-16)** — CPO 가 C27 회복 1건을 인정했다. 근거는 `PAGE_TITLE_ALIAS` 로 기록한다(`docs/C27-EVIDENCE-CLASSIFICATION-01.md`).

- C27 의 브랜드 근거는 **브랜드 칸이 아니라 상품명 자리** 다.
  - `og:title` 「**보보쇼즈** 26FW …」를 기존 등록 별칭(WU-151 「보보쇼즈」)으로 읽었다. 운영 추출기(`product-url-facts.ts`)의 현재 동작 그대로다.
- 2026-12-13 결정(「제목의 브랜드는 페이지 확인이 아니다」)은 **접두 없는 품번 정규화(LEADING_B)** 에 대한 것이다.
  - C27 은 품번 「B226AC010」이 제목에 글자 그대로 있어 그 정규화를 쓰지 않는다 ⟹ **직접 해당하지 않는다.**
  - 다만 「상품명 자리의 별칭으로 읽은 브랜드」를 페이지 브랜드 확인으로 볼지는 CPO 판단 범위다. 그 판단에 따라 C27 회복 1건의 인정 여부가 갈린다.

## E. 미측정

- S3-1(기록에서도 fetch 실패)
- C14 원본 HTML · `Organization.name`
- 기록의 HTML 원문(값만 저장돼 있다)
- 기록 이후 페이지가 바뀌었는지

## F. 검증

- 새 측정 테스트 3건 통과:
  - E-1 근거 범위
  - E-2 실제 회복·거짓 SAME
  - E-3 기록의 성질 — A 가 아닌 칸은 값이 비어 있다
- 변이:
  - 「품번 칸 갱신 끄기」 → 1 FAIL(S1-6 교정이 사라진다)
  - 「A 외 상태도 허용」 → 통과. 기록의 비-A 칸이 전부 비어 있기 때문이다(E-3 이 그 성질을 잠근다)
- Production 변경 없음.
