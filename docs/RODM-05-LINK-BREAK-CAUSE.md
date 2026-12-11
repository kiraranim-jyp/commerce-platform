# RODM-05 — 2026-10-15 국내 링크 단절 원인 조사 (코드·배포 기록)

> 🔴 **운영 DB 접속 0 · SELECT 0 · 신규 질의 0 · 코드 수정 0 · 테스트 변경 0 ·
> 대표님 주 작업 디렉터리 접근 0**(`.vercel/project.json` 도 읽지 않았다 — CLI 로 찾았다) ·
> Push·PR·Merge·배포 0 · 보존 브랜치 해시 불변.
> 🟢 증거는 ⒜ 레포 git 이력 ⒝ 운영 코드 읽기 ⒞ Vercel CLI 배포 목록 셋뿐이다.

## ① 기준선 (RODM-01~04 · 재측정하지 않았다)

```
마지막 국내 링크   2026-10-15 15:29 **UTC** = 2026-10-16 **00:29 KST**
마지막 국내 관측   2026-10-29 00:55 UTC (= 10-08 링크의 재확인 · 506.5h 뒤)
국내 관측 280건 전부 링크 존재 · P1 링크 0 · 링크 보유 스냅샷 중 searchRun 0/90
Funnel 계측 시작 2026-11-03 ⟹ 10-15~11-03 전환 구간 관측 불가
🔴 시각 해석 — 측정 SQL 은 세션 TimeZone(Supabase 기본 **UTC**)으로 렌더했다.
   KST 비교 시 **+9시간** 해야 한다. 이 문서는 둘을 같이 적는다
```

## ② `upsertDomesticProductLink` 호출 그래프 — **운영 호출부는 하나다**

```
정의  apps/admin/.../domestic-price-sources/_lib/domestic-product-link.ts:271
호출  apps/admin/.../price-history/_lib/run-domestic-price-check.ts:2594   ← **유일**
      (그 외 전수는 주석 또는 테스트 mock)

진입 경로
  listDomesticPriceSources(workspaceId)            :1437   ← 등록부 행 + ws 설정
   → searchDomesticShops(p0Sources)                :1560
   → searchDomesticShops(otherSources)             :1581
   → const searchResults = [...p0, ...other, ...overseasAuto]  :1619
   → for (const result of searchResults)           :2201
   → upsertDomesticProductLink(...)                :2594
🔴 transientPools 는 이 루프에 **들어가지 않는다**(별 배열 · :2143 루프에서 가격만 보강)
```

### 2201 → 2594 사이의 이탈 전수 (주석 제외)

| 줄 | 조건 | 결과 |
|---|---|---|
| 2202→2207 | `result.status === "error"` | continue |
| 2209 | `result.status === "unsupported"` | continue (어댑터 부재) |
| 2214 | `result.status === "not_configured"` | continue |
| 2215→2217 | `result.candidates.length === 0` | continue |
| 2288 | `judgement.kind === "NO_CANDIDATES"` | continue |
| 2309→2365 | `judgement.kind === "DROPPED"` | continue (⑧ `EVIDENCE_NOT_WORTHWHILE`) |
| **2389→2561** | **`isTransientShopId(result.shopId)`** | continue — 🔴 **구조적 차단** |
| 2594 | — | **upsert** |

## ③ 10-15 전후 커밋 타임라인 (main = production branch)

| main 반영(KST / UTC) | 커밋 | 성격 |
|---|---|---|
| 10-15 23:16 / 14:16 | `6c7d4385` release(024-026) | transient 생산자 + SSRF·DNS rebinding |
| 10-16 00:15 / 15:15 | `8bc633e4` feat(028) | 일시 후보 표시 |
| **10-16 00:29 / 15:29** | — | 🔴 **마지막 국내 링크 생성** |
| 10-16 00:56 / 15:56 | `986980ff` fix(029) | 🟢 **UI 만**(page.tsx·Panel·PageHeader) |
| 10-16 09:47 / 00:47 | `447ee20c` feat(030) | 요약 블록(runner 무변경) |
| 10-16 10:45 / 01:45 | `e813ef60` fix(031) | runner 18줄 — 🟢 **표시 문자열만**(`String(obj)` → 값) |

🔴 `54fe6541`·`d28708f2`·`36f19557` 는 **main 에 없다**(브랜치 전용) — 배포 경계는 release 커밋이다.

### 🔴🔴 그래서 선두 가설이 **반증된다**
```
가설 — 「024-026(transient 가드·SSRF)이 링크를 막았다」
반증 — 그 release 는 링크보다 **73분 먼저** main 에 들어갔고, **그 뒤에 링크가 생겼다**
      (빌드 소요는 2~3분이다 ⟹ 배포가 73분 지연됐다고 보기 어렵다)
추가 — 그 가드는 **등록부 샵을 막지 않는다.** 마지막 링크는 **AUTO_SCRAPE(등록부)** 였다
```

## ④ Producer 별 persistence 경로 비교

| producer | shopId 출처 | 도입 | 10-15 당시 | 현재 |
|---|---|---|---|---|
| **REGISTRY** | `domestic_price_sources.id` (실 uuid) | 이전부터 | 🟢 **도달 가능** | 🟢 **구조적으로 도달 가능** |
| `__url_candidates__` | 상수 | **10-15** | 🔴 2389 차단 | 🔴 차단 |
| `__gemini_discovery__` | 상수 | 이전 | 🔴 차단 | 🔴 차단 |
| `__overseas_auto__` | 상수 | 10-20 | ⚪ **없었다** | 🔴 차단 |
| `__reviewed_same__` | 상수 | 10-20 | ⚪ 없었다 | 🔴 차단 |
| `__domestic_listing__` | 상수 | **10-24** | ⚪ 없었다 | 🔴 차단 |
| `__web_search__` | 상수 | **10-27** | ⚪ 없었다 | 🔴 차단 |

🟢 Q12 가 이를 뒷받침한다 — 링크 **90/90** 이 `AUTO_SCRAPE`(58) + `AUTO_API`(32) **등록부** 산출이다.
🔴🔴 **그러므로 10-15 당시 upsert 에 도달할 수 있었던 producer 는 «등록부 하나» 다.**

## ⑤ 「판정까지 갔는데 링크가 안 되는」 경로

```
⒜ transient 생산자 **7종 전부** — 2389 가드(판정을 통과해도 저장 0)
⒝ 등록부라도 ⑧ `DROPPED` — 2309→2365 (WU-130 실측: 등록부 후보 15/5 전건 DROPPED)
⒞ 등록부 `NO_CANDIDATES` · `candidates 0` — 2288 · 2215
⒟ `unsupported`(어댑터 부재 · 26/34) · `not_configured` · `error`
🟢🟢 **보류(PRESUMED_SAME)는 차단 사유가 «아니다»** — Q7 이 증명한다:
   `REVIEW_REQUIRED/SIMILAR` **18건** · `REVIEW_REQUIRED/TEXT_CONFIRMED` 5건이
   실제로 저장돼 있다 ⟹ 링크 표는 **SAME 전용이 아니다**
   ⟹ 🔴 「78건이 보류라서 링크가 안 생겼다」는 **틀린 설명이다**
```

## ⑥ Production 배포 시점 — 🔴 **미확인**

```
🟢 Vercel CLI 는 인증돼 있다(scope `truck-grease-reservation` · project `ttaejyo`)
🔴 Production 배포 **3건** 만 남아 있다 — 5d · 5d · 16d(≈2026-11-25)
🔴 `--next` 로 2026-11-20 이전을 조회하면 **0건** ⟹ **10-15 는 조회 범위 밖**
⟹ 🔴 **배포 시점 미확인.** main commit 시각은 **push 시각이 아니다** —
   Preview·Push·Merge 를 Production 배포로 간주하지 않았다(CPO 명시)
```

## ⑦ 입증 / 유력 / 미확인

### 🟢 입증된 사실
```
① 운영 upsert 호출부는 **하나**(:2594)이고 그 앞 가드는 **7개** 다
② 10-15 당시 도달 가능한 producer 는 **등록부 하나** 였다(링크 90/90 이 등록부 산출)
③ transient 가드는 **10-15 에 신설** 됐고 **등록부를 막지 않는다**
④ 링크보다 «뒤» 에 main 에 들어간 커밋 셋(029·030·031)은 **UI/표시만** 바꾼다
   — upsert 경로·가드·판정 **변경 0**
⑤ 등록부 경로는 **현재도 구조적으로 살아 있다**(1437→1560/1581→1619→2201→2594)
⑥ 보류 판정은 링크 차단 사유가 아니다(저장된 비-SAME 링크 23건이 반례)
```

### 🟡 유력 가설 (입증 아님)
```
⒜ **기회 소멸** — 등록부 링크는 ①AUTO_* + 어댑터 보유 샵이 ②그 상품 후보를 내고
   ③⑧ 게이트를 통과할 때만 생긴다. 현재 ②③이 막힌다(WU-114 후보 0 · WU-130 전건 DROPPED).
   🔴 그것이 **분석 대상 상품이 바뀌어서** 인지 **경로가 열화돼서** 인지는 가를 수 없다
⒝ **점진적 감소** — Q12 는 절벽이 아니라 꼬리다(09-05 34건 → 09-22 5 → 10-08 4 → 10-15 2).
   이전 최대 공백 14일(09-23~10-06) · 지금 **57일** ⟹ 중단은 실재하나 기전은 미확정
🔴 둘 중 어느 것도 코드 변경과 연결되지 않는다
```

### 🔴 미확인
```
① **원인** — 시간창 안에 구조적으로 막는 변경이 **없다**
② **Production 배포 시각** — Vercel 조회 범위 밖(§6)
③ 10-16~11-02 에 분석이 **몇 번 돌았는지** — 그 구간 스냅샷에 searchRun 이 없다(계측 전)
④ 등록부 샵별 응답 결과(ok/unsupported/후보 수)의 **시계열** — 남는 칸이 없다
⑤ ⑧ 게이트가 등록부 후보를 버린 **건수의 시계열**
```

## ⑧ 원인 확정 여부 — 🔴 **원인 미확정**

> 마지막 링크 생성 시점(2026-10-16 00:29 KST)과 **인과적으로 연결되는 코드 변경을
> 찾지 못했다.** 시간창에 들어오는 main 커밋 셋은 전부 UI·표시 변경이고, 선두 가설이던
> 024-026 은 **링크보다 먼저 배포 경계를 지났으며 그 뒤에 링크가 생겼다**(반증).
> 🔴 임의 수정하지 않았다.

## ⑨ 최소 계측안 — 🟢 **이미 만들어져 보존돼 있다**

```
🔵 필요한 칸은 DFI-01 이 공백으로 확정한 그것과 **정확히 같다**:
   ⒜ **등록부 경로 계수** — shopsByKind{REGISTRY, TRANSIENT} · registryPassed · transientBlocked
   ⒝ **꼬리 셋** — linksUpserted · priceFetchAttempted · observationsCreated
   ⒞ **게이트별 탈락** — drops{SEARCH_ERROR · UNSUPPORTED_NO_ADAPTER · NOT_CONFIGURED ·
      NO_CANDIDATE · JUDGEMENT_<gate> · LINK_SOURCE_MISSING}
🟢 구현체는 브랜치 `d3-funnel-only`(`17d651cc`)에 있고 운영 2파일 · 영속 0 이다
🔴 그것을 **영속화할지** 는 CPO 결정이다(이번에 하지 않았다). 영속화 없이는
   Vercel 런타임 로그가 라이브 테일뿐이라 **다음 중단도 사후에 못 본다**
🔴 계측을 켜도 **과거 10-15 는 복원되지 않는다** — 앞으로의 중단만 잡는다
```

## ⑩ 변경 파일 0 · 운영 영향 0

```
운영 코드 0 · 테스트 0 · DB 0 · 스키마 0 · 권한 0 · 매칭/threshold/CASE 0 ·
transient 영속화 0 · 어댑터·provider 0 · 배포 0 · Push/PR/Merge 0
이 WU 가 더한 파일 = 이 문서 하나
```
