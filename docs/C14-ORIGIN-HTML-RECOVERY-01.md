# C14-ORIGIN-HTML-RECOVERY-01 — C14 원본 HTML 자동 확보 및 브랜드 추출 경로 검증 (2026-12-16)

> 🔴 운영 코드 변경 **0** · Production DB 0 · 배포 0 · 별칭 변경 0 · 판정 기준 변경 0.
> 🔴 사용자에게 브라우저 작업·HTML 저장을 요청하지 않는다(CPO 지시). 직전 보고에서 요청한 것은 잘못이었다.

## 1. 실제 페이지 접근 결과

| 경로 | 결과 | 원인 |
|---|---|---|
| 운영 fetch 경로와 같은 HTTP 요청(curl · 브라우저 UA) | 🔴 실패 | 이 세션의 네트워크 프록시가 `bobochoses.co.jp:443` 연결을 거부했다(HTTP 403 · `no rule or network setting allows this host`). **사이트가 거부한 것이 아니다** — 요청이 사이트까지 가지 않았다 |
| 정상 브라우저 자동화(운영 `launchChromium`) | 🔴 같은 이유로 불가 | 브라우저도 같은 프록시로 나간다. 같은 호스트를 다른 클라이언트로 반복 시도하지 않았다 |
| 공개 metadata · Shopify 공개 상품 JSON(`.json`) | 🔴 같은 이유로 불가 | 같은 호스트다 |
| 환경 변경(두 호스트 허용 · 개인 환경) | 🔴 **사용자가 거절** | 거절 결정을 다른 경로로 우회하지 않았다(외부 대리 조회 도구 등 미사용) |
| 기존 수집 기록·저장 원본 레코드 | 🟢 **사용** | 아래 §5 의 근거는 전부 여기서 나왔다 |

- 캡처 시각 기록: 2026-12-16T22:46:51Z 첫 시도 → 프록시 403.
- CAPTCHA·사이트 차단·인증 경계는 **만나지 않았다**(사이트에 닿지 않았다).

## 2~4. HTML 확보 결과 · 렌더링 DOM · 두 HTML 차이

- 🔴 **원본 HTML 파일 없음 · 렌더링 DOM 파일 없음.** 파일이 있다고 보고하지 않는다.
- 서버 HTML 과 JavaScript 실행 후 DOM 의 차이는 **미측정** 이다.
- 🟢 대신 **한 번에 전부 산출하는 하니스** 를 만들어 두었다:
  - 파일: `apps/admin/src/app/api/price-history/_lib/__tests__/c14-origin-live.test.ts`
  - 기본 SKIP · `C14_LIVE=1` 로만 실행한다.
  - 호스트가 허용된 환경에서 한 번 돌리면 아래가 모두 `artifacts/c14-origin/` 에 남는다. 쿠키·인증·우회 0.

  | 산출 | 내용 |
  |---|---|
  | `raw-response.html` | 운영 fetch 경로 원문 + 상태·최종 URL |
  | `rendered-dom.html` | 운영 브라우저 실행기로 JavaScript 실행 후 DOM |
  | `product.json` | Shopify 공개 상품 JSON(vendor 원문) |
  | `report.json` | 두 HTML 각각의 og:site_name · Organization.name · Product.brand · 사이트 이름 회수 결과, 운영 원본 추출(`universalExtract`)의 brand · siteBrandName, 후보 kihanan vendor 원문 |

## 5. 브랜드 관련 필드별 원문 값과 출처 — 기존 기록 기준

| 필드 | 값 | 출처 | 분류 |
|---|---|---|---|
| Shopify vendor(원본 S6 상품) | 「AW26」 | 원본 S6 저장 기록 `brandResolution.raw` | 값은 있으나 **브랜드 근거로 인정 불가**(시즌 코드 · 기존 규칙이 거부) |
| Product JSON-LD brand(같은 사이트 다른 상품) | 「SS26」 | MI-034 실측(C11·C37 · `bobochoses.co.jp`) | 값은 있으나 **브랜드 근거로 인정 불가**(시즌 코드) |
| og:site_name(같은 사이트) | 「BOBO CHOSES Japan official site」 | MI-034 실측 | 실제 페이지에 존재(사이트 단위 값) · 🔴 원본 S6 페이지에서는 미확인 |
| JSON-LD Organization.name | — | **기록 없음** | **수집 실패(미측정)** |
| Shopify 태그 · 상품명 | `aw26, branded, children …` · 「B.C. Embossed tracksuit jacket」 | 원본 S6 저장 기록 | 브랜드 이름 **없음** |
| 화면에 표시되는 브랜드(DOM 텍스트) | — | — | **미측정** |

- 원본 브랜드가 비어 있는 직접 원인은 확정이다:
  - 페이지의 브랜드 칸(vendor)에 시즌 코드 「AW26」이 있다.
  - 기존 `SEASON_CODE` 규칙이 그것을 **올바르게** 거부했다.
  - AI 추정값으로 채운 것은 없다.
- 🔴 사이트 이름이 Bobo Choses 라는 이유만으로 브랜드를 확정하지 않았다.

## 6. 기존 `siteBrandName` 복구 경로 — 코드와 실행 결과

경로(전부 기존 코드 · 변경 0):

```
universalExtract → Shopify 빠른 경로
  → fillRejectedBrand(shopify.site-strategy.ts) — vendor 가 있고 · 거부됐고 · 아직 값이 없을 때만
     같은 상점 메모 → 없으면 상품 HTML 을 «추가로» 한 번 받는다(fetchPlainHtml)
  → extractSiteBrandName(site-brand-name.ts)
     og:site_name 과 JSON-LD Organization.name 이 같을 때만 · resolveBrandName 을 통과해야 한다
  → canonical-product.ts — vendor 가 거부됐을 때만 그 값을 브랜드로 쓴다
```

오프라인 재현(운영 함수 그대로 · `c14-origin-brand-scenarios.test.ts`):

| 조건(Organization.name) | 기존 경로 결과 |
|---|---|
| og:site_name 과 같다(「BOBO CHOSES Japan official site」) | **「BOBO CHOSES Japan」**(「official site」만 제거 · 신뢰도 LOW) |
| 다르다(예: 「Bobo Choses」) | **null** — 「모르면 채우지 않는다」 · 저장 기록의 빈 브랜드와 같은 모양 |
| 없다 | **null** |

- 진입 조건(vendor 거부)은 충족된다. 복구 성공 여부는 **Organization.name 하나** 에 달려 있고, 그 값이 기록에 없어 **미측정** 이다.
- 🟡 복구가 실패할 수 있는 또 하나의 기록된 원인: WU-173 이 같은 상품(B226AC117)을 `bobochoses.com` 에서 5회 실측했다.
  - 추가 HTML fetch 가 429 로 막혀 복구 성공이 2/5 였다(3상품 합계 3/15).
  - HTML 이 오면 og:site_name == Organization.name 은 **항상** 있었다.
  - 🔴 `.co.jp` 에서의 같은 현상은 미측정이다.
- 결론 — 세 분류 중 현재 확정 가능한 것:
  - 「페이지 자체에 인정 가능한 브랜드 칸 근거가 없다」 — vendor·Product.brand 는 시즌 코드. **확정.**
  - 「사이트 단위 근거로 기존 코드가 복구할 수 있는가」 — Organization.name 에 달림. **미측정.**

## 7. C14 원본 브랜드 복구 가능 여부 · 8. C14 최종 판정

- 복구가 **된다고 가정해도** C14 는 회복되지 않는다(오프라인 실측):
  - 복구 값 「BOBO CHOSES Japan」 ↔ 후보 「BOBOCHOSES ボボショーズ」 = **불일치**(`brandsCompatible` false).
  - C14 판정: PRESUMED_SAME · `BRAND_MISMATCH` · 집계 제외.
  - 별칭은 적용하지 않았다(CPO 금지).
- 복구가 안 되면 지금 그대로다: PRESUMED_SAME · `SOURCE_BRAND_UNCONFIRMED`.
- ⟹ **C14 최종 판정: HOLD(PRESUMED_SAME) 유지.** 변경 없음.

## 9. 기존 활성 쌍 회귀 영향

- 운영 코드 변경이 없으므로 운영 판정은 그대로다.
- 복구 값을 S6 원본에 넣은 반사실(S6 × 활성 후보 27 전부): **새 SAME 0.**
  - C50·C51(사람 DIFFERENT)은 보류·집계 제외 그대로다.
  - C48(사람 SAME)은 SAME 그대로다.
- 시즌 코드(AW26·SS26)는 여전히 브랜드로 쓰이지 않는다(R-1).
- Main Story 재포함 0.

## 10. 운영 코드 변경이 필요한가 — 판단(구현 0)

- 지금 확정된 사실만으로는 **필요한 운영 변경이 없다.**
  - 원본 쪽은 기존 경로가 설계대로 동작하는 중이고, 결과는 페이지 데이터(Organization.name)에 달려 있다.
- 실제 페이지를 읽은 뒤 Organization.name 이 og:site_name 과 같다고 확인되면 두 가지가 남는다. 둘 다 **CPO 판단 대상** 이다:
  1. 복구 값의 「Japan」 접미사 처리. 브랜드 이름 정제 규칙 변경이다.
  2. 후보 표기 「BOBOCHOSES ボボショーズ」 인식. 비교 전용 별칭 설계다(직전 보고 §4).
- 429 로 인한 간헐 실패(WU-173)는 기존 HOLD 과제다.

## 11. 검증

- 오프라인 시나리오 테스트 4건 통과. 실제 페이지 하니스는 기본 SKIP(1).
- 타입체크: admin 오류 0.
- 변이: 「두 자리 일치 조건」을 끄면 1 FAIL → 원상 복구.
- 전체 회귀·커밋·원격 상태는 최종 보고에 적는다.

## 12. Production 변경

없음. 배포 0 · DB 0 · Migration 085 0.

## 남은 대체 경로 — 사용자 수동 작업 아님

- 이 세션에서 쓸 수 있는 자동 경로는 모두 시도했다.
- 남은 것은 **네트워크 정책 결정 하나** 다. `bobochoses.co.jp` · `kihanan.com` 을 허용한 환경에서 `C14_LIVE=1` 하니스를 한 번 돌리면 §2~§6 의 미측정 칸이 모두 채워진다.
- 환경 허용 여부는 CPO/사용자의 정책 판단이다. CTO 가 다른 경로로 우회하지 않는다.
