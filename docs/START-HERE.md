# ▶ MASTER HANDOFF — 스마트스토어 상품자동등록

> 🔵🔵🔵 **[2026-12-12 · CEO 확정] 최상위 기준은 이 문서가 아니다.**
> ① `docs/TTAEJYO_핵심_제품전략_전체플로우_2026-12-16.md` — **제품 전략·우선순위 1~11 · 전체 플로우 · 스프린트 현황**(2026-12-12 기준안을 그대로 포함하고 12-16 진행현황·운영기준을 더한 최신본 · CPO 지정 기준 문서)
> ② `docs/SPRINT-BOARD.md` — **진행 상태판**(현재 S1) · `docs/sprints/SPRINT-0X-*.md`
> 🔴 아래 본문의 「활성 실행 좌표」·`NEXT-SESSION-B38.md` 는 **그 시점의 기록** 이다 —
> 기술 조사가 필요할 때만 여는 **근거 문서** 로 읽는다(정책·우선순위는 ①② 가 이긴다).
> 🟢 본문은 **한 줄도 지우지 않았다** — 이 블록만 더한다(S1 · CPO 지시 9).


> 🔴🔴🔴 **이 문서가 유일한 진입점이다.** 세 페이지(CPO · CTO · CEO) **전부** 이것을 먼저 읽는다.
> 🔴 **페이지가 바뀌어도 프로젝트 상태는 초기화되지 않는다.** 과거 조사·결정을 다시 읽지 않는다.
> 🔴 **두 번째 진입 문서를 만들지 않는다** — 둘이 되면 서로 다른 말을 한다(이 트랙에서 실제로 났다).
> 🟢 종료된 WU 상세는 `docs/ARCHIVE-CLOSED-WU.md` 와 `docs/HANDOFF-WU-*.md` 에 있고
> **막혔을 때만 해당 절 하나** 를 연다.
>
> 🔵🔵🔵 **[2026-11-24] 현재 «활성 실행 좌표» = `docs/NEXT-SESSION-B38.md` 의 `§0-NOW` 하나다.**
> 🔴 새 페이지는 **그 절만** 읽고 바로 실행한다(재조사 금지 · 아래 본문은 **근거 기록** 이다).
> 🔴 그 문서는 **두 번째 진입점이 아니다** — 진입점은 이 문서 하나이고 그것은 **현재 실행 좌표** 다.
> 🟢 지금 상태: `MCQ-02.1` 배포 완료(`5d9802e4`) · 다음 한 수 = **상품군별 «유효» 후보 확보량 측정**.

---

## 🟢🟢 [해결됨 2026-11-06 · `fbbbac33`] LIFECYCLE — **ⓐ 와 ⓑ 가 «둘 다» 집행됐다**

```
🟢 ⓐ `searchRun` 보존 — `83e70ee5`(셀러 편집이 그 칸을 더는 지우지 않는다)
🟢 ⓑ 국내 후보 «행» 영속 — migration **082** + 배선 **`fbbbac33`**
⟹ 🔴 **아래 「구현하지 않았다」·「CTO 가 고르지 않았다」는 «그 시점의» 상태다.**
   CPO 가 ⓒ(=ⓑ)로 승인했고 집행됐다 — 아래는 **근거 기록** 으로만 읽는다.
🟢 그리고 후보 행은 `searchRun` 이 **아니라** `candidate_reviews` 로 갔다 ⟹
   O-1 보안 계약(「searchRun 은 숫자만 담는다」)이 **그대로 유지** 된다.
```

<details><summary>🔴 [근거 보존] 당시 실측 — searchRun 에 후보 행을 넣으면 사라진다</summary>

```
🟢 `saveSnapshotSearchRun`(snapshot.ts:439) — 읽고 **`searchRun` 한 칸만** 덮는다(안전)
🔴🔴 그러나 `POST /api/snapshots` → `saveSnapshot({ workspace: body.workspace })` 는
   `body.id` 가 있으면 **UPDATE** 다 — **클라이언트가 보낸 workspace 로 통째 덮는다**.
   그 파일 주석이 스스로 적어 뒀다 — 「그 뒤의 **모든 편집 저장은** 받은 id 를 실어 update 로 온다」
⟹ 🔴 `searchRun` 에 국내 후보 행을 넣으면 **셀러가 상품을 한 번 편집하는 순간 사라진다**
🔴 그래서 CPO 조건(「보존을 보장할 수 없다면 임의 구현하지 말고 최소 변경안을 보고」)대로
   **구현하지 않았다.**
```

🟡 **최소 변경안 셋 (🔴 CTO 가 고르지 않았다)**
```
🟢 ⓐ `saveSnapshot` 의 update 경로가 **`searchRun` 을 보존** 하게 한다
     (클라이언트 workspace 에 그 칸이 없으면 기존 값을 살린다) · migration **0** · 운영 1파일
     🔴 단 「전체 덮어쓰기」의 의미를 바꾸므로 **회귀 범위를 먼저 재는 것이 선행** 이다
   ⓑ 후보 행을 `candidate_reviews` 에 넣는다 — 🔴 079 `source` CHECK 확장(**migration**)
   ⓒ 별도 관측 테이블 — 🔴 migration · 이 트랙의 금지축
🟢 제 제안은 **ⓐ** 다 — migration 0 이고 원인을 그 자리에서 고친다.
```

</details>

---

## ▶▶ NEXT SESSION — **이 블록만 읽고 바로 시작한다**(2026-11-07 · PHASE 2 종료)

### 🔵🔵🔵 **0-FROZEN. 이 작업 묶음은 «닫혔다» — 세 기준으로만 이어간다**(CPO 확정 2026-11-16)

🔴🔴 **이 블록이 0-NOW 보다 먼저다.** 아래 0-NOW 의 「SPRINT 2 … CPO 검토 대기」 같은
문장은 **그 시점의 기록** 이고, 현재 좌표는 **이 블록** 이다.

```
① 재개 위치        `docs/START-HERE.md` **§0-NOW**(이 문서 · 바로 아래)
② 최종 동결 기준    `docs/HANDOFF-P0-MI-ACCURACY-RECOVERY.md` **§D-sxA**
                  🔴 CPO 가 닫은 것이 **전수 표** 로 있다 — 그 표 밖을 열지 않는다
③ 재개 선행 조건    🔴 **실제 상품 설명문 «원문» 을 확보할 수 있는 방법과 조건부터 확인**
                  🔴 원문 확보 **전에는** 추출 규칙 수정 · 상세설명 운영 연결 **금지**
                  🟢 현재 원문은 **없다**(fixture 가 옮기지 않았고 과거 산출은 세션 임시 디렉터리)
```

🔴🔴🔴 **[정정 이력 2026-11-16 · CPO 승인] 위 ③ 의 「원문은 없다」는 «폐기» 한다**
🔴 위 문장을 지우지 않고 남긴다 — 그것이 어떤 전제에서 동결됐는지 다음 세션이 알아야 한다.

```
🔴 틀린 전제   「실제 설명문 원문이 없다」
🟢 정확한 표현  **B군에는 원문이 있지만, CPO 동결 기준인 A군 33쌍에는 후보 원문이 없다**

원문 거처(실측) — `apps/admin/.../fixtures/mi-reeval-03-keyword-input.json`(커밋 `269d9b22`)
  🟢 그 fixture 가 **설명문 전문** 을 들고 있다(원본 92/109 · 후보 98/109 · 양쪽 82/109)
  🔴 「없다」가 참인 것은 **`mi-reeval-01-desc-pairs.json`** 뿐이다(그것은 불리언만 옮겼다)
  🟢 원본측은 운영 DB 와 **27/27 바이트 동일**(`product_snapshots.workspace
     ->canonicalProduct->description->>value` · 662/668 보유 · p50 247자)
  🔴 후보측 원문을 담는 **DB 칸은 0개** 다(migration 전수 · `candidate_reviews` ·
     `ceo_judgments` · `workspace.searchRun` 전부 없음) ⟹ transient 다

집합 분리 — 🔴 **합산하지 않는다**(`A∩B = 0`)
  B군 109  GT 36 · 양쪽 전문 82 ⟹ 🟢 **GT∩양쪽전문 = 16** (HTTP 0 으로 검증 가능)
  A군  33  GT 33/33 · 🔴 **후보 원문 0/33** ⟹ 수집에 **32 GET** 필요(wconcept 1건 robots 차단)
```

🔵 **CPO 결정(2026-11-16)** — ⒜ B군 GT **16쌍 오프라인 검증 «승인»** ⒝ A군 32건 HTTP 수집
**«불승인»**(16쌍 결과를 보고 다시 결정) ⒞ 추출 규칙 변경 · 가드 기본 ON · verdict 재계산 ·
상세설명 운영 연결 · SPRINT 3 — **전부 금지/동결 유지**.
🔴 **16쌍 결과가 좋아도 A군 33 의 미측정 문제는 해결되지 않는다**(CPO 명시).

🟢 **그 16쌍 검증은 실행 완료** — 산출물 `docs/MI-B16-FULLTEXT-EXTRACTION.json` ·
하니스 `apps/admin/.../__tests__/b16-fulltext-extraction.test.ts`(7/7 PASS) ·
운영 코드 **0** · HTTP **0** · DB 쓰기 **0** · STEP5/6/7 내용 변경 **0**.

🔴 **다음 세션 CTO 작업 원칙**(CPO 지정 · 7항)
```
① 첫 작업은 **설명문 원문 확보 가능성 조사** 다(구현이 아니다)
② 기존 구현과 **측정 산출물을 먼저 확인** 한다(§4-D · 이 트랙에서 「이미 있다」가 반복됐다)
③ 숫자에는 **분모와 측정 범위** 를 반드시 명시한다
④ **기존 owner 재사용** 여부와 **독립 재집계 가능성** 을 구분한다
⑤ 확인하지 않은 내용은 **추정으로 표시** 한다
⑥ 좌표 · 부분집합 · 규칙 입력을 확인하기 **전에 결론부터 단언하지 않는다**
⑦ 임시 파일은 삭제 후 **절대경로로 존재 여부까지** 확인한다
🟢 메모리 `report-needs-method-and-reproducibility` 가 ③~⑦ 의 예방법을 들고 있다
```

🔴 **동결 — 운영 정책 그대로**(CTO 가 바꾸지 않는다)
```
SAME 판정 변경 **없음** · 상세설명 운영 연결 **동결** · 추출 가드 **기본 OFF** ·
verdict 재계산 **불승인** · SPRINT 3 **보류**
```

🔴 **다시 조사하지 않는다** — GT 정밀도 재측정 · blocker × GT 교차표 · 신규 증거 4건 유형별 ·
경계 후보 · verdict 영향 경로는 **전부 완료** 다(산출물 STEP5 · STEP6 · **STEP7** · 계약 4파일).

---

### 🔵🔵🔵 **0-ROADMAP. 전체 제품 전략 — 상시 고정**(CPO 확정 2026-11-16 · 🔴 매 세션 작업 «전» 에 읽는다)

🔴🔴 **이 절은 스프린트와 무관하게 항상 유효하다.** 아래 절들이 회전해도 **남는다**.
🔴 새 진입 문서를 만들지 않는다 — 이 문서가 **유일한 진입점** 이다.

> **최종 제품 목표 — 해외 상품 URL 하나를 입력하면 한국에서 판매할 가치가 있는지
> «신뢰할 수 있게» 판단하는 시스템.**

🔵🔵🔵 **[우선순위 정정 2026-11-16 · CPO] 지금은 «KIDS 기존 자산 재검증» 이 최우선이다**
🔴 아래 PHASE 2~5(상품군 확대 등)는 **삭제하지 않는다 — 후속 단계로 유지** 한다.
🔴 그러나 **현재 우선순위는 아래 7단계** 이고, 충돌하면 **이것이 이긴다**.

```
① **KIDS 기존 테스트 기반 MI 정확도 개선**            ← 🔵 **지금 여기**
② KIDS 상세설명 기반 핵심 식별 전략 검증·안정화
③ KIDS 에서 MI 전체 흐름 검증
④ 실제 상품군 확대(WOMEN_FASHION · FASHION_ACCESSORIES · HOME_LIFESTYLE)
⑤ 카테고리 엔진 개선      ⑥ MI 통합 안정화      ⑦ 추가 커머스 채널 확장

🔴🔴 **KIDS 검증 전에 새 카테고리 확대를 착수하지 않는다**(CPO 확정).
🔴 과거 테스트를 **새로 만들지 않는다** — 이미 한 수십 건의 테스트와 **CEO 육안 판단 자료**
   부터 찾아 **재사용** 하는 것이 첫 작업이다.
🔵🔵🔵 **상시 고정 전략 7항**(CPO 확정 2026-11-16 · 🔴 스프린트와 무관하게 유효)
```
① 🔴 **모든 후보의 100% 판별이 목표가 아니다**
② 🔵 목표는 **국내 3~5개 · 해외 3~5개의 «신뢰할 수 있는» 동일상품 증거 확보** 다
   🔴 SIMILAR · PRESUMED_SAME 은 **확정 SAME 수량에 포함하지 않는다**
③ 기존 **KIDS 테스트 + CEO 육안 판단 자료를 우선 활용** 한다(새로 만들지 않는다)
④ 🔵 **육안 판단의 «근거» 를 재사용 가능한 식별 규칙으로 만든다**(결과만 보고 추정하지 않는다)
⑤ 🔴 **baseline 재현 실패** 와 **육안 판단 데이터 활용 가능성** 을 혼동하지 않는다
⑥ 🔴 KIDS 검증이 끝나기 전 **새 카테고리 확대를 시작하지 않는다**
⑦ 🔴 **CPO 가 단계별로 판단한 뒤** CTO 가 다음 단계로 진행한다(선행 구현 금지)
🔵 3단계 검색·조기 종료 원칙은 **CLAUDE.md §5-D-2** 그대로 유지한다
```

### 🔵🔵🔵 **MI 핵심 상품 동일성 판단 — CEO 확정 전략**(2026-11-17 · 🔴 모든 MI 작업의 **우선 기준**)

🔴🔴 **이 절이 아래 절들보다 «먼저» 다.** MI 는 **100% 자동 판정을 목표로 하지 않는다.**

> 자동으로 확인할 수 있는 것은 **자동으로**, 부족한 것은 **상세설명으로 보완**,
> 그래도 애매한 것은 **CEO 가 빠르게 판단** 하게 만들고, 그 판단을 **다음 상품에 재사용** 한다.

```
STEP 1  기본 상품정보 — **브랜드 + 제조사 품번 + 상품명**
        🟢 이것으로 판단되면 **불필요한 추가 분석을 하지 않는다**
STEP 2  부족·불일치면 **후보 상세설명** 확인 —
        브랜드 · 제조사 모델코드 · 상품명 · 번역/현지어/별칭 · 기타 식별 근거
        🟢 충분한 동일성 근거가 확인되면 **SAME 판단 가능**
STEP 3  🔴 그래도 애매하면 **자동 DIFFERENT 처리·무조건 제외 금지** ⟹ **CEO 판단 요청**
        제공: 원상품·후보 정보 · 상세설명 · **이미지** · 차이점
STEP 4  SAME / SIMILAR / DIFFERENT / PRESUMED_SAME 를 **구분** 하고
        판정 근거와 CEO 판단을 **재사용 가능한 데이터로 보존** 한다
```

🔵🔵🔵 **[기준 수정 2026-11-17 · CPO 확정] 품번은 «필수 조건» 이 아니다**
🔴🔴 **브랜드와 상품명이 명확히 일치하는 상품을 품번이 없다는 이유로 배제하지 않는다.**
품번은 **강력한 식별정보 중 하나**이고 **배제 조건이 아니다.**

| 확보된 정보 | 처리 |
|---|---|
| **브랜드 MATCH + 상품명 MATCH** | 🟢 **동일상품 판단**(품번 불필요) |
| **품번 MATCH 만** | 🟡 **상세설명·기타정보 확인 대상** |
| **품번 MATCH + 상세설명에서 브랜드 MATCH** | 🟢 **동일상품 판단 가능** |
| 브랜드·상품명·품번 **일부 불일치(충돌)** | 🔴 상세설명·기타 대조 → 애매하면 **CEO 검토** |
| 판단 근거 **자체가 없음** | **정보 부족** |

🟢 **109건 재분류 실측**(`docs/MI-KIDS-TRIAGE-V2.json` · 새 threshold·정규식 **0**)
```
            v1(품번 필수)                    v2(품번 비필수)
JUDGEABLE          11        →        **23**   🟢 GT: SAME 5 · null 18 ·
                                              **DIFFERENT 0 · SIMILAR 0** (오판 0)
NEEDS_DETAIL_CHECK  —        →         **6**   🔵 GT: **SAME 6**(전부) ⟹ 이 경로가
                                              실제 동일상품을 담고 있다
CEO_REVIEW          7        →          7      GT: SAME 1 · DIFFERENT 2 · SIMILAR 1 · null 3
INSUFFICIENT       91        →        **73**
이동  INSUFFICIENT → JUDGEABLE **12** · INSUFFICIENT → NEEDS_DETAIL_CHECK **6**
🔵 품번 «없이» 판단 가능해진 **12** = CPO 가 센 **10**(`axisStatus.BRAND=MATCH`)
   + **2**(STEP3 브랜드 키워드 공유 · 🟢 둘 다 **GT SAME**)
```

🔴 **판단 원칙**
```
① 100% 자동 판정을 위해 **과도한 추출 규칙·threshold 를 먼저 만들지 않는다**
② 상세설명은 핵심 정체성의 **중요한 보완 근거** 다(폐기 금지)
③ 🔴 **코드 하나만으로 무조건 동일상품 처리하지 않는다**
④ **정보 누락 ↔ 실제 상품 차이** 를 구분한다(7상태 어휘는 아래 절)
⑤ 🔵🔵 **동일상품 여부 ↔ 가격 비교 적합성은 «별개» 다**
   실증 — `bornyesterdaykids` 는 **상/하의 세트**: CEO 「상의는 동일상품이지만 하의가
   포함돼 **가격 비교에는 부적합**」 ⟹ `UNCERTAIN`(`core-2m-ceo-visual-gt.json`)
⑥ 애매한 상품은 **CEO 검토 대상으로 제공** 하고, 그 결과로 자동 판단 범위를 넓힌다
```

🔴🔴 **반영할 때 반드시 같이 지킬 «기존 동결» 둘** — 새 전략이 이것을 덮지 않는다:
```
⒜ 🔴 **이미지는 CEO 검토 화면에 «표시» 하는 것이고 SAME 판정 근거로 승격하는 것이 아니다**
   `docs/STANDARD-V1.md:109` — IMAGE 는 **「SAME 정원에서 제외 · 보조 근거로 보존」** 이다
   ⟹ 이미지를 SAME 축에 넣는 것은 **표준 개정 사안** 이다(CTO 가 임의로 하지 않는다)
⒝ 🔴 **CEO 판정 재사용은 «SAME 만» 이다** — `human_verdict='SAME'` 만 두 경로에서 쓰인다
   (`listReviewedSameUrls` 발견 축 · `listSnapshotVerifiedSameKeys` 가격 자격 축)
   🔴 **DIFFERENT / SIMILAR / UNDECIDED 재사용은 CPO 명시 금지**(「과거 DIFFERENT 자동 편입 금지」)
   🟢 2026-11-07 확정 — **표시는 승인 · 자동 차단은 불승인**
🔴 그리고 **최신 CEO 판정이 과거 라벨을 대체한다**(`core-2m` `historicalConflicts` ·
   실증 `m.luxboy` DIFFERENT → **SAME** 「브랜드 + 품번 동일로 판단 가능」)
🔴 CEO UI 에는 **「다름」 버튼이 없었다** — 「유사」는 내부 calibration 에서 `DIFFERENT` 로 매핑된다
```

🔴 **CTO 작업 원칙** — 기존 데이터·기능 **먼저 재사용** · 기본정보로 해결되는 사례에 상세 분석 **금지** ·
추출 정확도만 올리는 **세부 반복 금지** · 애매한 사례 **무조건 제외 금지** ·
🔴 **CEO 판단과 시스템 판단을 섞지 않고 «차이를 보존»** 한다.

---

### 🔵🔵🔵 **PRESUMED_SAME 원인 해소 — 상시 전략**(CPO 확정 2026-11-16 · 🔴 일회성 분석이 아니다)

```
🔴 **PRESUMED_SAME 은 «포기하는 결과» 가 아니다.** 원인을 분석하고 해결 가능한 것을 먼저 해소한다
🔴 **건수를 보고하는 것으로 작업을 끝내지 않는다** — 원인 → 해소 → SAME 증거 증가까지 간다
① 제목·기본 데이터에서 핵심 정보가 **누락/불일치** 하면 **후보 상세설명** 을 확인한다
② 상세설명에서 **브랜드 · 제조사 모델코드 · 상품명** 을 찾아 **원상품과 비교** 한다
③ 영문·한글·현지어·번역·별칭·축약 표기를 고려한다
④ 🔴🔴 **누락과 충돌을 구분한다** — 일곱 상태로 가른다:
   `NOT_PRESENT` · `NOT_COLLECTED` · `NOT_EXTRACTED` · `TRANSLATION_VARIANT` ·
   `MATCH` · `CONFLICT` · `UNKNOWN`
   🔴 데이터가 없다는 이유로 **불일치로 판단하지 않는다** ·
   🔴 키워드가 있다는 이유만으로 **일치로 판단하지 않는다**
⑤ 기존 **CEO 육안 판정 · KIDS 자산을 재사용** 한다(새로 만들지 않는다)
⑥ 상세설명 분석 결과는 **근거와 출처를 보존** 한다
⑦ SAME / PRESUMED_SAME / SIMILAR / DIFFERENT 를 **구분** 한다
⑧ PRESUMED_SAME 중 **근사 상품은 별도 노출 가능성** 을 검토한다(판정 ↔ 노출 분리)
⑨ 🔴 기존 **가격·수익성 정책은 유지** 한다(PRESUMED_SAME 은 수익성 계산 제외 유지)
🔵 원인 원장·복원 가능성 = HANDOFF **§D-sxF** · 산출물 `MI-KIDS-PRESUMED-ROOTCAUSE.json` ·
   `MI-KIDS-PRESUMED-RESTORATION.json`
```

🔵🔵 **CPO 단계별 검토 자료 = `docs/MI-KIDS-CPO-COMPARISON-REVIEW.md`**(§A~§G · 신규 2026-11-16)
   🔴 **REVIEW 1~5 는 CPO 가 순서대로 검토** 한다 — 현재 **REVIEW 1 대기** 다
   🟢 전수 per-pair 자료 = 같은 이름의 `.json`(109행) · 숫자 계약 `kids-cpo-review-contract`(9/9)

🟢 자산 위치와 측정 결과 = `docs/HANDOFF-P0-MI-ACCURACY-RECOVERY.md` **§D-sxC**
🟢 baseline 재현 실패 13건 원인 확정 = 같은 문서 **§D-sxD**
   🔴🔴 **지금 verdict 수준에서 측정 가능한 GT SAME 분모는 «7/18» 이다**(측정불가 11) —
      그보다 큰 분모로 정확도를 말하지 않는다
🔵 다음 한 수 = **CPO 결정 둘** — ⒜ baseline 행 선택 규칙(2건 즉시 회복 · 코드 0)
   ⒝ 나머지 11건의 시스템 판정 재산출 승인 여부(HTTP 또는 오프라인 재판정 · 현재 **둘 다 불승인**)
```

```
우선순위(고정)  MI 정확도 → 실제 상품군 확대 → 카테고리 엔진 → MI 통합 안정화 → 추가 커머스
🔴 개발 우선순위는 **기능 구현량이 아니라 「실제 상품에서 올바르게 판단하는가」** 다

PHASE 1  MI 정확도        국내 동일상품 매칭 · 해외 현지 가격/통화 · 원본가격 ORIGIN_FX ·
                         MI CASE 및 수익성 결과 검증            ← 🔵 **지금 여기**
PHASE 2  실제 상품군 확대  WOMEN_FASHION · FASHION_ACCESSORIES · HOME_LIFESTYLE
                         🔴 실제 상품을 넣어 전체 분석 흐름의 «실패» 를 확인한다
PHASE 3  카테고리 엔진     🔴 PHASE 2 에서 확인된 **블로커만 최소 수정**
PHASE 4  MI 통합 안정화    검색 · 동일상품 판정 · 국내외 가격 · 수익성 · CASE · Radar · 등록 준비 전체
PHASE 5  커머스 채널 확장  🟢 스마트스토어·쿠팡 실제 등록은 **이미 검증됨** ·
                         🔴 추가 채널은 MI·상품군 검증 **이후**
```

🔴🔴 **상세설명 전략은 PHASE 1 의 핵심 작업 «중 하나» 다** — 전체 제품 전략을 대체하는
별도 프로젝트가 **아니다**. 정의와 현재 상태는 `docs/HANDOFF-P0-MI-ACCURACY-RECOVERY.md` **§D-sxB**.

---

### 🔵🔵🔵 **0-CHECKLIST. 새 세션 필수 확인 — 🔴 통과하지 못하면 구현을 시작하지 않는다**

🔴 CPO 확정(2026-11-16). **코드 작업 «전» 에** 아래를 확인하고 **먼저 보고** 한다.

```
확인할 것 일곱
  ① 이 문서의 **동결 사항**(§0-FROZEN)과 **현재 진행**(§0-NOW)
  ② `docs/HANDOFF-P0-MI-ACCURACY-RECOVERY.md` 최신 상태(**§D-sxA 동결표 · §D-sxB 전략**)
  ③ CEO 전략 원문과 승인된 기준(`CLAUDE.md` §5-D · §5-D-2 · `docs/CEO-GT-LEDGER-*` **읽기 전용**)
  ④ Git **HEAD / origin / worktree** 상태
  ⑤ 이전 완료 작업과 현재 미해결 작업
  ⑥ 이번 작업의 **전략적 목적 + 위 로드맵상 위치**
  ⑦ 동결·불승인 사항과 **재조사 금지 경계**

착수 전 보고에 반드시 넣을 것 다섯
  ① 전체 제품 전략상 **현재 위치**
  ② 이번 작업이 해결하려는 **제품 수준의 문제**
  ③ **이전 작업과 중복되지 않는 이유**
  ④ 이미 확인된 사실 ↔ **미해결 질문**
  ⑤ **승인된 범위**와 **금지된 변경**
```

🔴 **이전에 끝난 작업을 다시 시작하려면 «새로운 미해결 질문과 근거» 를 제시해야 한다.**
🔴 그리고 **기존 산출물은 읽기 전용** 으로 다룬다 — 새 결과는 별도 파일에 쓰고, 기존 파일에
쓰기가 발생하면 **내용이 같아도 그 사실을 보고** 한다(§D-sxA 정정 이력).

---

### 🔵 **0-NOW. 현재 좌표**(2026-11-16 갱신 · 🔴 아래 0-STRATEGY 보다 «이것이» 최신이다)

🔵🔵🔵 **[최신 2026-11-20 · 이 블록보다 «이것이» 최신이다] 현재 좌표 = `docs/NEXT-SESSION-B38.md` 하나다.**
🔴 새 세션은 그 문서의 **STEP 1**(`junioredition.com × B226AC033` 의 blockers·축별 판정 추출)부터 시작한다 — **재조사 금지** · 그 문서가 아래와 충돌하면 **그 문서가 이긴다**.

🔵🔵 **[최신 좌표 2026-11-16 · B16 완료] 다음 한 수는 «CPO 검토 1회» 다 — CTO 작업 없음**
```
직전 완료  B군 GT **16쌍** 전문 추출 검증(CPO 선택 ①) ⟹ `docs/MI-B16-FULLTEXT-EXTRACTION.json`
핵심 결과  ⒜ **DESIGN 축이 GT 를 가장 깨끗하게 가른다** — SAME **6/6 MATCH** ↔
              DIFFERENT **MATCH 0** (MISMATCH 6 · UNKNOWN 3)
          ⒝ GT SAME 6쌍에서 **MISMATCH 가 전 축 0** (참 SAME 에 거짓 충돌 없음)
          ⒞ 🔴 보조 축은 변별력이 낮다 — DIFFERENT 9쌍에서 COLOR·MATERIAL·PRODUCT_TYPE
              이 각각 **MATCH 5** 다 ⟹ 그 축만으로 SAME 을 올리면 안 된다는 직접 증거
          ⒟ 창(≤84자)은 전문의 **최저 11.9%** 만 덮는다(후보측 p50 81.7%) ⟹
              **과소추출(놓친 근거)은 창으로 검증 불가** 가 수치로 확정됐다
          ⒠ 가드 ON 은 **11/16 쌍** 을 바꿨다 — 🟢 거짓 증거 제거(「sweatshirt」 안의
              거짓 「tshirt」 5쌍 · SLEEVE_FORM 허위 1면 신호 4쌍) ·
              🔴 **올바른 방향 신호 상실 2쌍**(GT DIFFERENT 의 PRODUCT_TYPE MISMATCH→UNKNOWN)
          🔴 ⒠ 때문에 가드 ON 을 「개선」으로 적지 않는다 — CPO 「거짓 증거 제거는 진전이지만
             SAME 안전성 향상을 뜻하지 않는다」가 **이 분모에서 재현됐다**
한계      🔴 분모 **16**(모집단 대표 아님 · 정밀도/재현율 일반화 금지) ·
          🔴 **A군 33 은 여전히 미측정**(후보 원문 0/33) · A∩B = 0 ⟹ 대체 불가
다음      🔵 **CPO 검토 1회** → A군 32건 HTTP 수집 여부 재결정(현재 **불승인**)
          🔴 CTO 선제 착수 금지 · 추출 규칙 · 가드 기본값 · verdict · SPRINT 3 전부 동결
```

```
HEAD / Production  197f7fc6  **Ready**(빌드 로그 확인) · root 200 ·
                   /today 307(정상 인증) · origin/main 0/0 · 작업트리 기준선 유지
회귀  11,154 passed / 880 files · typecheck 0 · build 0
🟡 사전 존재 실패  golf01-wire-page-chain 3건 (MI 무관 · 기준선)
🟡 실행 간 불안정 1건  `coupang/notice-regression` — 3회 중 **2차에서만** 실패 ·
                   단독 7/7 PASS · 🔴 운영 트리가 동일한 1·3차는 통과 ⟹ 내 변경 아님 · 원인 미규명

[2026-11-15~16 배포 4건]
5ede3633  📚 후보 검토 이력을 셀러 화면에서 내림 — 내부 검토 자료로 분리(CPO 정정)
d8be99dd  축 B — 예상 마진 근거에서 PRESUMED_SAME 제외 (MARGIN-BASIS-SPLIT-01)
64599a66  sellability·representativeVerdict — 추정 근거로 확정 판매가능 승격 차단
de359e2f  MI-UI-CONSISTENCY-01 P0-A — 같은 통화가 한 화면에서 두 형식으로 뜨던 것 하나로

[🔵🔵🔵 MI 판단 기준 — 상시 규칙 · CLAUDE.md §5-D 에 «고정 등록» 됨(2026-11-16)]
  🔴 모든 MI 작업은 그 절을 먼저 읽는다. 여기 요약만 둔다(원문은 §5-D · 사례는
     `docs/CEO-GT-LEDGER-2026-11-08.md` · 🔴 복제 원장 금지)
  핵심 식별  **브랜드+품번** 또는 **상품명+품번** 이 «함께» 일치 ⟹ 그것이 「100%」다
            🔴 브랜드 단독·품번처럼 보이는 문자열 하나로 100% 판정 금지
  보완      누락/불일치는 그 하나로 DIFFERENT 단정 금지 → **상세설명·사양 표** 추가 검토
  보조      소재·이미지는 보존하되 **단독 확정 근거로 승격 금지**(이미지는 표준 §2.2 가 제외)
  라인      키즈↔베이비는 무조건 DIFFERENT 아님(CEO 「동일 및 유사로 봐도 됨」)
  유보      증거 부족·충돌 ⟹ SAME 확정 금지
  🔴 추출 ≠ 판정 반영 — 상세설명 증거는 **구현돼 있으나 운영 판정에 연결되지 않은 상태** ·
     연결 금지 사유 = COLOR_VARIANT/FIT 정밀도 손실 · 재개 조건 = **GT 정밀도 재측정 하나**
  🔴 브랜드 alias 개선을 MI 정확도 개선의 중심 과제로 삼지 않는다
  🔴 네 표본을 합산하지 않는다 — CEO 원장 9 · human GT 39 · 국내 PRESUMED 33 · 골든(미집계)
  🔵 진행 위치 — `docs/HANDOFF-P0-MI-ACCURACY-RECOVERY.md`(§D-ter CPO 결정표 · §D-qu 전략)

[🔵🔵🔵 최상위 MI 전략 — **단계별 검색 · 조기 종료**(CEO 확정 2026-11-16)]
  🔴 전문은 **CLAUDE.md §5-D-2** · CEO 승인 없이 변경 금지
  > 검색 결과 200개를 **모두 정밀 분석하지 않는다.** 성공 기준은 분석량이 아니라
  > **유효한 동일·유사 상품과 가격 근거를 빠르게 확보** 하는 것이다
  1차 **브랜드+제조사 품번**(저비용 필드) → 2차 **상품명 키워드**(🔴 1차 0일 때만)
  → 3차 **상세설명·사양표·소재·색상·시즌·이미지**(🔴 1·2차 «모두» 0일 때만)
  종료 동일 후보 **3~5개 ⟹ 즉시 종료** · **1개 이상이면 다음 단계 금지** ·
     🔴 유사상품을 동일상품 수량에 포함하지 않는다
  🔴 조기 종료는 **실제 provider 호출·수집까지** 멈춰야 한다(UI 표시만은 불충족)
  🔴 완료 보고 조건 — 「구현했다」가 아니라 **「확보 시점에 나머지가 멈췄다」를 실행 기록으로**
     (검색 요청 수 · 상세 페이지 요청 수 · 단계별 소요 시간)

[현재 실행 순서 — CPO 지정]
  ① 전략 문서 반영  🟢 **완료**(CLAUDE.md §5-D-2 · 이 블록 · HANDOFF §D-qu)
  ② SPRINT 0 기존 구현 전수 확인  🟢 **완료(정정 반영)** — HANDOFF **§D-sx**
  ③ SPRINT 0 · 1 · **2**  🟢🟢 **전부 완료 · 배포 `5d560002`**
     🔵 SPRINT 2 실행 기록 전문 = HANDOFF **§D-sx3**(🔴 결정 원문은 §D-sx2 그대로 보존)
     🟢🟢 **착수 전 확인이 바꾼 것** — CEO 조기 종료의 **정지 조건은 이미 구현돼 있었다**
          (`comparison-search/index.ts` 샵 사다리 · `crossSellerVerdict === "SAME"` ·
           자기참조 제외) ⟹ **멈춤 로직을 새로 만들지 않았다**(CPO ③④ 가 이미 지켜진다)
     🟢 새로 생긴 것 — ⒜ **1차 식별 신호**(브랜드 «그리고» 품번 · **관측 전용**)
          ⒝ **단계별 비용 계측**(`[SPRINT2-stage]` · 칸별 provider 호출·후보·신호·소요시간·멈춤)
     🔴 **제약 3건(구현으로 우회하지 않았다 · 보고에 그대로 실었다)**
          ⒜ `:1412` 조기 종료 시점에 **SAME verdict 가 없다**(판정은 676줄 뒤) ⟹
             현 구조에서 「실제 SAME 수」 조기 종료 **불가**
          ⒝ `foundVeryHighInP0` 는 **되살리지 않았다**(WU-095 는 의도된 수정)
          ⒞ 샵은 `allSettled` 로 **동시 출발** ⟹ 조기 종료가 샵 «안» 에서만 성립한다.
             샵 «사이» 는 **수집↔판정 교대** 구조 변경이고 **CPO 불허(⒜)**
     🔴 MI 판정 0 · threshold 0 · 8축 0 · SAME 기준 0 · 가격 정책 0 · Registry 0 · DB 0 · UI 0
     결정  ⒝ 채택 · 수집↔판정 교대(⒜) **불허**
          🟢 brand+품번 일치 = **강한 식별 신호**(검색 우선순위·후보 식별 전용)
          🔴 그것만으로 **SAME 이라 부르거나 조기 종료 충족으로 간주 금지**
          🔴 실제 SAME = `judgeDomesticCandidate` 결과만 · SIMILAR·PRESUMED 제외
     제약  :1412 조기 종료 시점에 **SAME verdict 가 없다**(판정은 :2087) ⟹
          🔴 현 구조에서 「실제 SAME 수」 조기 종료 **불가** ⟹ **제약으로 보고**
          🔴 `foundVeryHighInP0` 는 사실상 죽어 있다(실측 전건 low) · **되살리지 않는다**
     기준선 HTTP 6 · 상세 0 · 429 0 · 1,320ms · 후보 looxloo 5 / 나머지 0
     진행  🟢 SPRINT 2 **완료·배포** → 후속·재실측 → GT 재측정 → 제한 검증 →
          🟢🟢 **CPO 최종 판정 완료 · 작업 묶음 CLOSED**(2026-11-16 · 위 **0-FROZEN** 참조)
          🔴 스프린트 내부 세부 검토 요청 **금지**(CPO 확정)
  ④ SPRINT 3~7  🔴 미착수 · 🔵 **CPO 가 SPRINT 2 결과를 보고 결정한다**(CTO 선제 착수 금지)
     🔴 CPO 판정이 필요한 것 **하나** — 위 제약 ⒞(샵 «사이» 조기 종료)를 열 것인가.
        그것을 열면 「수집↔판정 교대」이고 CPO 가 SPRINT 2 에서 불허한 그 구조 변경이다

[🟢🟢 B226AC038 라이브 계측 — **실행 완료**(2026-11-16 · 승인 HTTP 6 중 **4** 사용)]
  🔵 전문 HANDOFF **§D-sx5** · 원본 `docs/SPRINT2-LIVE-AC038-2026-11-16.json` · 배포 `e3ae9883`
  🟢 CONTROL — 원상품을 운영과 **같은 owner** 로 세웠다(DB 스냅샷 `a4fd7939` →
     backfillCanonicalProduct → buildProductIdentityDna) ⟹ **품번 `B226AC038` 복원됨**
     🔴 저장된 canonicalProduct 에는 그 칸이 **없다**(DNA 가 파생한다) — 「null 이니 품번이
        없다」로 읽으면 틀린다
  🔵 결과 — **정상 발견 0** · PRESUMED_SAME **1**(vividvia) · 미도달 **5**
     🔴 그 5 를 한 숫자로 적지 않는다 — 🟢 올바른 차단 **2**(james-basile·stitch-house 목록) ·
        🔴 **오차단 1**(nordstrom `/s/…` **상품 상세** 가 NOT_PRODUCT_PAGE · 요청조차 안 했다) ·
        🔴 도달 실패 **1**(junioredition UNREACHABLE · 2 HTTP) · 🟡 오통과 **1**(coupleshot
        목록이 모양 게이트를 통과해 HTTP 1 을 쓰고 NO_FACTS 로 걸렸다)
  🔵 생존 후보 vividvia — 품번 **exact** 인데 브랜드가 「보보쇼즈」라 **BRAND_MISMATCH** ⟹
     1차 식별 신호 **false** · verdict **PRESUMED_SAME**(SAME 아님) ·
     이미지 **존재 자체가 없어 검증 불가**(일치 여부 `UNVERIFIED_BY_CTO`) ·
     링크 **PRODUCT_PAGE 정상** · 가격 **KRW 138,000 VERIFIED_CURRENT**
  🔴🔴 대표님 제보 두 건 **둘 다 재현** — 이미지(우리 추출이 못 읽는다 · 🔴 「사이트 오류」와
     **미분리**) · 링크(목록이 모양 게이트를 통과한다 · 🟢 NO_FACTS 가 막았다)
  🔴 고치지 않았다 — brand alias 확대(금지축) · `classifyUrlShape`(WU-052 HOLD) ·
     SAME 정책/임계값 **0** · 이미지·링크 오류를 SAME 근거로 **쓰지 않았다**
  🟢🟢 **그 둘은 CPO 승인으로 «닫혔다»** — 배포 `beea5b59`(아래 블록)

[🟢🟢 SPRINT 2 후속 조치 — **①② 구현·배포 완료**(2026-11-16 · `beea5b59` · HTTP 0)]
  🔵 전문 HANDOFF **§D-sx6**. 🔴 둘 다 「완화」가 아니라 **거짓 신호 제거** 다.
  ① **URL 오차단** `classifyUrlShape` 에 `/s/<하이픈 슬러그>/<숫자 id>` 추가
     🔴 토큰에 `s` 를 **넣지 않았다** — 넣으면 `/s/sale`·`/s/search` 가 상품이 되고
        그것이 CPO 가 승인하지 않겠다고 한 부작용이다(SPRINT-02 `c` 사고와 같은 종류)
     🟢 `PRODUCT_ITEM_ID_SUFFIX` 와 같은 설계로 **셋 동시** 요구 · 도메인 조건 **0**
     🟡 미측정 위험 — 「하이픈 카테고리 + 숫자 꼬리」 목록은 표본에 **없었다**(있으면 통과 ·
        🟢 그때도 `NO_FACTS` 가 2층으로 막는다 · 실측에서 coupleshot 이 그렇게 걸렸다)
  ② **한글 브랜드 표기** `brandsCompatible` 에서 **기존 등록부 재사용**
     🔴 CPO 세 질문의 답 — ⒜ alias 는 검색어 **외에도** `facts.brand` 생산·관찰에 쓰인다
        ⒝ cross-seller 비교에는 **연결 안 돼 있었다**(`resolveBrandIdentity` 는 shared ·
           등록부는 crawler ⟹ **구조적으로 못 본다**) ⒞ 🟢 연결 **가능**(같은 패키지)
     🔴 **추출은 건드리지 않았다** — `facts.brand` 는 판매처가 적은 값 그대로다
     🔴 1차 판정이 참이면 등록부를 **보지 않는다** · 한쪽이라도 모르면 **그대로 불일치**
     🔴 신규 alias **0**(등록부 4건 그대로) · 음역 추론 **0** · 품번 단독 SAME 승격 **0**
  🟢 계약 **29**(양성 4 · 🔴 **음성 12** · 구조 보존 5) · 음성 대조 **M12 7F · M13 6F · M14 1F**
     → 바이트 동일 복구 · 회귀 **11,079 passed · 실패 3 = 기준선** ⟹ 🟢🟢 **false SAME 0**
  🟡 **미측정 1건** — 이 둘이 vividvia 를 **SAME 까지 올리는지는 재지 않았다**
     (재측정은 HTTP 가 필요하고 승인 범위 밖) 🟢 단 blocker `BRAND_MISMATCH` 는 사라진다 ·
     🔴 fixture 근거로는 축 4개 MATCH 에서도 baseline 이 **PRESUMED_SAME** 이었다
  🔵 **다음 = CPO 검토 1회** → SPRINT 3 결정(🔴 CTO 선제 착수 금지)

[🔴 (실행 전 기록 · 보존) 선행 확인 — 블로커 둘은 **URL 수신으로 해소됐다**]
  🔵 기준 상품 확정  Bobo Choses **Hidden Monster Sweatshirt · B226AC038**(CPO)
     검증 축 넷 — A 동일상품 식별 · B **이미지 일치** · C **링크 정확성** · D 가격/판매상태
  🟢 **CPO 가 지시한 「후보 수 ↔ 검증 통과 수 분리」는 구현·배포됐다**(`14dad602`) —
     `verifyDomesticCandidates` 가 링크(`classifyUrlShape`) · 이미지 유무 · 가격확인을
     칸별로 센다. 🔴 「이미지 **일치**」는 세지 않는다(사람 축 · CTO 가 판정하면 반칙)
  🔴🔴 **블로커 둘 — 둘 다 실측으로 확인했다(추측 아님)**
     ⒜ **지시서의 6개 URL 이 없다.** B226AC038 로 저장소 전수 → URL 은 **하나뿐** 이고
        그것은 «원상품» 이다(`bobochoses.com/en-kr/products/b226ac038-hidden-monster-sweatshirt`).
        판매처 URL 들은 **다른 상품** 이다 — vividvia 에 있는 것은 **B226AC009** ·
        coupleshot 은 `branduid` 만 · nordstrom 은 **Sergio Tacchini 목록** ·
        stitchhouse **0** · jamesxbasile **0**. 🔴 URL 을 **지어내지 않았다**
     ⒝ **국내 2곳은 등록부 검색으로 도달 불가다.** 국내 어댑터 전수 **8**
        (bobochoses · chocoel · deuxbebe · foretforet · littleluna · looxloo · rulii ·
         skysport[TENNIS]) ⟹ 아동 실효 **6**. 🔴 `vividvia.com` · `coupleshot.com` 은
        어댑터가 **없다** ⟹ `findPriceSourceAdapter === null` → `unsupported` →
        **요청을 한 번도 보내지 않는다**(WU-115 확정) ⟹ 그 둘은 **URL 을 받아야만** 들어온다
  🔵 **승인만 있으면 한 번에 끝난다 — CPO 가 고를 둘**
     ① **URL 6개 전달** ⟹ `candidateUrls` 경로로 6곳 전수 검증(A~D 전 축) ·
        예상 HTTP = **6**(URL 당 1 · 상세 재조회 없음)
     ② **URL 없이 운영 경로만** ⟹ 원상품 B226AC038 → 국내 등록부 6곳 검색 ·
        예상 HTTP = **6**(SPRINT 1 기준선과 동일) · 🔴 단 지시서의 그 6곳은 **못 본다**
     🔴 ①+② 둘 다면 HTTP **12**. 🔴 「HTTP 1회」를 요청 1건으로 읽으면 어느 쪽도 불가능하다
        (SPRINT 1 도 6회였다) ⟹ **숫자로 승인해 주셔야 실행한다**

[🔴🔴 SPRINT 1 전제 — **한글 검색어는 «이미» 구현돼 있다**(중복 구현 금지)]
  운영 국내 경로 `run-domestic-price-check.ts:1276`
    searchTerms = [...englishTerms, ...**koreanQuery.queries**]   🟢 영문 + 한글
  owner `packages/shared/src/korean-discovery-query.ts:81`(128줄) ·
    거부 게이트 **`NO_BRAND_ALIAS`** · **`NO_IDENTIFYING_TOKEN`**
  🔴 내 1차 보고(「국내는 전부 영문」)는 **오보고** 였다 — 호출 경로를 안 봤다(§4-D)
  🔴 CPO 구분 — 「기능이 있다」 ≠ 「국내 후보를 충분히 만든다」. 국내 67 · SAME 1 **원인 미확정**
  🔵 **SPRINT 1 = 구현이 아니라 «계측»** (HTTP 0 · DB 쓰기 0 · 관찰 호출만)
     산출물 ① 두 거부 사유 실제 분포 ② 그것이 설명하는 범위와 **한계**
            ③ 패널 경로(`domestic-price-sources/search/route.ts:181` · **영문 전용**)가
              실제 국내 검색 기능인지 호출 근거
     🔴 관찰 입력이 **운영 호출과 동일한지 검증** — 보충한 입력을 운영 발생률로 적지 않는다
     🔴 alias 부족으로 결론이 나도 **자동 진행 금지** — CPO 판단 사항
  🔴 금지 — alias 등록부 확대 · `index.ts:263`(**해외**)에 한글 투입 ·
     `buildCrossSellerSearchQueries` 를 한글 생성 목적으로 변경

[🔴 S1-1 GET — **보류**(CEO 전략 확정에 따라 2026-11-16 전환)]
  🟢 URL 은 **확보됐다**(내 「확보 불가」 보고는 **오보고** 였다 — fixture 에 있었다):
     `https://www.rboutique.com/products/booty-ghosts-cotton-t-shirt-bobo-choses-38533`
     출처 `fixtures/wu-112-human-gt.json:9` · originCode **B226AC010** · verdict SAME
     🟢 원장 대조 일치 — `Sku: 38533` ↔ URL 끝 `-38533`
  🔴 **실행 금지** — 기존 HTTP 승인을 현재 실행 승인으로 해석하지 않는다 ·
     상세설명은 **1·2차 모두 0일 때만** 고려한다(3차 단계) · URL·fixture 증거는 보존
  🟡 리다이렉트 기록 — `en-us` → **`en-sk`**(`wu-074-probe.json`) ⟹ 승인 시 명세에 반영
  🔴 S2-1 GET 보류 · title 관찰 후순위 · 상세설명 운영 연결 금지 · axes/threshold 변경 금지

[P0 고정 — CPO 2026-11-16]  AI Search 국내·해외 동일상품 후보 수집 → 화면 노출
  ① 후보 수집  ② 국내/해외 동일·유사 비교  ③ 후보별 증거·사유 기록
  ④ CPO 검토 + CEO 육안 반영  ⑤ 국내·해외 «동일 템플릿» 노출
🔴 마진·판매판정·채널등록은 ①~⑤ 이전에 우선순위를 가져가지 않는다

[CEO 화면 미해결 4]  후보 오탐 · 동일상품 누락 · 국내↔해외 템플릿 불일치 · 장문 텍스트
  오탐   🟢🟢 **P0 ③ 측정 완료 · 코드 변경 0 이 정답**(2026-11-16 · DB 실측 · 재조사 금지)
         🔴 「19건 중 13(68%)」의 **분모를 확정했다** — 그것은 **PRESUMED 군** 수치다:
         ```
         군 × 사람판정 (candidate_reviews · human_verdict 있는 행 **39**)
           LIKELY(sys SAME)        3 → human SAME 3 · DIFFERENT **0**  🟢 오탐 0
           PRESUMED(PRESUMED_SAME) 19 → SAME 5 · SIMILAR 1 · DIFF **13**  (68%)
           sys ∅ (GT 시딩 행)      17 → 🔴 군 재현 불가 = **측정불가**(0 아님)
         ```
         🟢 **화면 라벨이 데이터와 일치한다** — `CANDIDATE_GROUP_LABEL` 은
            「🟢 동일상품 가능성 **높음**」 ↔ 「🟡 동일상품 **추정**」이고
            🔴 **어디에도 「동일상품」이라고 단정하는 라벨이 없다**(`ccl-01` 이 잠금)
         🟢🟢 **그리고 그 13건은 «금액» 에 닿지 않는다 — 두 축 전부 구조적으로 막힌다**:
         ```
         A 가격 가이드   buildMarketJudgement 가 `transientDisplayTier(row) !== "SAME"`
                        에서 continue ⟹ 🔴 PRESUMED 는 **진입 자체가 불가능**
         B 참고가격      candidate-market.ts 의 **5단 자격 퍼널** —
                        EXCLUDED → verdict → **blockers** → 금액 → priceStatus
                        실측: 그 13건은 `NO_TITLE_OVERLAP` **11/13** ·
                        `BRAND_MISMATCH` 10/13 · `VERIFIED_CURRENT` **0/13**
                        ⟹ 가격 있는 11건 전부 **blockers 단계에서** 탈락 · 2건은 금액 없음
         대조군         참고가격에 실제로 들어가는 PRESUMED **3건**(GBP 37×2 · GBP 58)은
                        **전부 human SAME** ⟹ 🟢 **오포함 0 · 정밀도 3/3**
         ```
         ⟹ 🔴 남은 것은 **「목록에 보일 것인가」 하나** 이고 그것은 CPO 가 이미 정한
            **Recall 교환 정책** 이다(판정·금액 결함이 아니다)
         🟡 관측 1(고치지 않았다) — 퍼널 마지막 줄이 `priceStatus != null && !== VERIFIED`
            라 **`null` 은 통과한다**(GBP 37×2 가 그 경로). 이 분모에서 오포함은 없었지만
            「모르는 것을 통과시킨다」 모양이다 ⟹ CPO 판정 사안
  누락   공급 축 — 국내 어댑터 8 · enabled 7 · 🔴 bobochoses.com 비활성 ·
         링크 없는 560건의 **48%(269)가 Bobo Choses**
  템플릿 🟢 조사 완료 · **P0-A 부분 해결**(`de359e2f`) — CONTROL(두 시장 동일 입력)이
         갈랐다: **구조는 이미 통일** 돼 있다(`MarketColumn`·`MarketBlock` 둘 다 공유 ·
         `MarketBlock` 은 `["KR","OVERSEAS"].map()`). 🔴 남은 비대칭은 **셋**:
         ⒜ 🟢 **고쳤다** — 금액 형식(`KRW 88000` ↔ `KRW 88,000`)
         ⒝ 🟢🟢 **CPO 판정 CLOSED — 현 구조 유지**(2026-11-16 · 다시 열지 않는다)
            「국내 동일상품 확인 가격」 **제목이 이미 금액의 의미를 전달한다** ⟹
            🔴 SUMMARY 에 DETAIL 의 `headLabel` 을 **끌어올리지 않는다** ·
            🔴 해외에 중복 라벨을 **추가하지 않는다** · 🔵 국내 SAME 데이터가 실제로
            확보된 뒤 화면에서 의미가 전달되는지 확인한다(**라벨보다 데이터가 우선**)
            ── 아래는 그때의 조사 근거(기록 보존) ──
            `headLabel` 의 렌더 자리
            (`price-guide-headline-label`)가 `MarketBlock` **DETAIL** 분기인데 운영은
            `variant="SUMMARY"` **하나만** 넘긴다(`MarketPriceComparison:1007`) ⟹
            해외는 라벨이 headline **문자열 안** 이라 살고(「최저 확인가 GBP 37」)
            국내 BAND 는 **「무엇인지」를 말하지 않는다**. `MSRUX-1 D` 가 접힘을 지울 때
            같이 죽은 것이다(메모 `hiding-a-panel-kills-independent-features-inside-it`)
            🔴 SUMMARY 에서 `headLabel` 을 그냥 그리면 해외 쪽이 1차 금지 리터럴
               (「통화가 여러 개라…」)을 끌고 올라온다 ⟹ 문구 결정이 필요하다
         ⒞ 🟢🟢 **CPO 판정 CLOSED — WU-148 유지**(2026-11-16 · 다시 열지 않는다)
            국내=**동일상품의 확인 가격대** · 해외=**최저 소싱 가격** ⟹ 표시하는 가격의
            **의미가 다르다**. 🔴 두 제목을 억지로 동일하게 만들지 않는다.
            🔵 **화면 구조와 표현 규칙은 통일하되 가격의 «의미» 는 구분한다**(CPO 문장)
         🟡 그리고 **DETAIL 분기 전체가 죽은 코드** 다(`price-guide-counts`·`-note`·
            `market-empty-*`·`SAME_CHECK_HEADING`·국내 `statusLine`/`note`/`scope`).
            🔴 삭제는 범위 밖이라 **하지 않았다**(CPO 결정)
  장문   🟢 조사 완료 · **코드 변경 0 이 정답** — 1차 화면 실측(운영과 같은 props ·
         서버 빌더 `@commerce/pricing` 산출 주입):
         MI 구역 **353자 · 최장 문단 50자** / StageBody **547자 · 최장 61자** /
         ActionCenter **112자 · 최장 33자**. `sellingGuidance` 3문장은 **접힘 안** 이라
         1차에 서지 않는다 ⟹ `MSRUX-1 D` + `CORE-2AO-R2` 가 이미 닫았다
         🟢🟢 **CPO 판정 CLOSED — 현 단계 제거 보류**(2026-11-16 · 다시 열지 않는다)
            계약 3건이 보호하고 있고 **1차 장문 문제는 이미 해결된 것으로 확인됐다** ⟹
            🔴 지금 계약을 뒤집을 근거가 부족하다. 🔵 **재개 조건 하나** — 실제 CEO 화면
            확인에서 **그 문구가 판단을 방해한다** 가 확인되면 **계약과 함께** 수정한다
            ── 그 후보 2건(기록 보존) ──
            「동일상품 여부는 시스템이 판단합니다 …」(53자 · StageBody:423) ·
            「결론은 화면 맨 위 「📊 시장 판매 판단」 하나입니다」(30자 · :395)
            (계약 — `product-tab-first-screen:446-447` · `uxc-7-market-progress:115` ·
             `wu-149-seller-decision-only:155-156`)

[🔴🔴🔴 사고 — BBKR 2-GET 시간 게이트 위반(2026-11-16 · CPO 사고 판정)]
  실행 **08:43:29 KST** / 승인 **20:23:29 KST** ⟹ **11시간 40분 전** 에 HTTP 2회가 나갔다
  원인 ① 게이트 상수를 손계산(`1763296409` = **2025**년) ② 🔴 게이트를 «실행해서»
       검증해 그 실행이 곧 위반이 됐다(검증·실행 경로 미분리)
  결과 Suggest **200**(품번으로 공개 endpoint 조회 1건) · Detail **429 실패**
  🔴 해석 제한 — 「**공개 검색 endpoint 품번 조회 성공**」까지다. 국내 공급 가능성·재고·
     통화·가격·SKU **확정 아님**. 「5~10초 간격」은 **미검증 가설**
  🔴 CPO 결정 — 예산 **소진** · 추가 Suggest/Detail **금지** · Detail 재요청 **미승인** ·
     어댑터 재활성화·배포 **금지**
  🟢 후속 조치 완료(외부 요청 0) — 전문 `docs/BBKR-2GET-EVIDENCE-2026-11-16.md` §4-B~4-D
     `bbkr-preflight.sh`(HTTP 수단 0) + `bbkr-verify-separation.sh`(정적 단언 · 변이 FAIL 확인)
     실행 스크립트는 **삭제하지 않고** `.INCIDENT-DO-NOT-RUN` 으로 보존
  🔴 **다음 승인 요청 시** 요청 간격 포함 실행계획 + 비네트워크 dry-run 결과를 **먼저** 낸다

[🟢🟢 국내 공급 경로 — **이미 전부 구현돼 있다**(2026-11-16 · 기존 자료·DB 읽기만 · 재조사 금지)]
  코드   DOMESTIC 어댑터 **8**(looxloo·bobochoses·rulii·skysport·deuxbebe·littleluna·
         chocoel·foretforet) · 🔴 레지스트리에 `enabled` 플래그가 **없다**(grep 0) ⟹
         🟢 `bobochoses.com` 은 **코드상 살아 있다**(ALWAYS_READY · `searchBoboChosesKorea` ·
         `priceSource:"detail"` 강제) ⟹ 🔴 **「어댑터 재활성화」는 코드 작업이 아니다**
  DB     `domestic_price_sources` **35행** 중 `enabled=false` 는 **bobochoses.com 하나**
         `workspace_domestic_shop_settings` — bobochoses **ws_enabled=false × 6 workspace 전부**
         ⟹ 🔴🔴 **이중으로 꺼져 있다** · 실효 owner 는 **ws 설정** 이라
            **카탈로그만 켜도 안 켜진다**([[manual-means-uninvestigated-not-uncollectable]])
  🟢 지금 돌아가는 국내 AUTO_SCRAPE 아동의류 **6곳** — chocoel · deuxbebe · foretforet ·
     littleluna · looxloo · rulii (+ skysport = TENNIS)
  🔴 bobochoses 의 전략은 **AUTO_API**(나머지는 AUTO_SCRAPE) — 내가 쏜 suggest endpoint 와 같은 성질
  🟡 **CPO 승인 요청 사안** — 그 7행(카탈로그 1 + ws 6)을 켤 것인가. 🔴 CTO 는 켜지 않았다

[🔴 재조사 금지]  검색어 전달 경로 · brandModelCode 추출 · 품번 1순위 · 축 A 영향 ·
  SAME 점수 계약(SAME_MIN_AXES 5 · IDENTIFIER 3점) · 집계 자격 계약 · 색상 입력 계약

[🔴 미측정으로 남은 것]  computeSellerAction 의 domesticBasis 미수령 ·
  「PRESUMED 아닌 COMPARISON」 보존(운영 0건 · 합성 계약만) · 라이브 null verdict 비율
```

### 🔵🔵🔵 **0-STRATEGY. CPO 전략 기준선이 재정렬됐다**(CPO 확정 2026-11-07)

🔴🔴 **개별 CTO 작업의 완료 여부에 끌려가지 않는다.** 이 절이 우선순위의 기준이다.

```
🎯 **해외 상품 URL 하나를 입력하면, 한국에서 이 상품을 판매할 만한지
   신뢰할 수 있는 근거와 판단을 제공한다.**  ← 최우선 목표 = **MI 판단 정확도**

우선순위  P0 ① 국내 동일상품 매칭 정확도  ② 해외 현지 가격·통화 정확도
             ③ 원본가격 ORIGIN_FX 정확도   ④ MI CASE·수익성 판단 검증
          P1 ⑤ WOMEN_FASHION 실제 상품군   ⑥ FASHION_ACCESSORIES  ⑦ HOME_LIFESTYLE
             ⑧ 카테고리 엔진 최소 보완
          P2 ⑨ 추가 커머스 채널
🔴 스마트스토어·쿠팡 등록은 **실제 등록까지 확인된 영역** 이다 — 현재 스프린트에서
   등록 기능을 **확장하지 않는다**.

실행 순서  1 Smallable 현지통화 후속(`a0b3c08`)  🟢 **종료**(아래 §0-PHASE2)
           2 **국내 가격 매칭 정확도**           ← 🔵 **여기가 다음이다**
           3 해외 가격 비교 확대  4 원본가격 검증  5 MI CASE·수익성 검증
           6 카테고리 확대(WOMEN_FASHION 먼저)  7 커머스 채널 확장

🔴 CPO 판단 원칙 7 — ⒜ **실제 상품 검증 우선**(기능 구현 완료만으로 PASS 아님)
   ⒝ **Precision 우선**(검색 결과 부족을 이유로 매칭 기준을 낮추지 않는다)
   ⒞ **가격의 출처와 통화 검증**(숫자를 가져왔다 ≠ 올바른 가격을 가져왔다)
   ⒟ **근거 없는 판정 금지**(데이터 없으면 UNKNOWN / 데이터 없음)
   ⒠ **최소 수정**(실제 상품 테스트에서 확인된 블로커만)
   ⒡ **운영과 Shadow 분리**(Shadow 성과를 운영 성과로 보고하지 않는다)
   ⒢ **승인 없는 범위 확장 금지**(CTO 가 발견한 문제라도 우선순위 무관하면 백로그)
🔴 보고를 받으면 CPO 가 먼저 확인한다 — ① 스프린트 목표와 일치 ② 실제 상품에서 검증
   ③ 운영 변경이 승인 범위 안.
🟡 백로그 유지(현재 P0 제외) — 등록가격 · 010 migration.
```

### 🟢🟢 **0-PHASE2. 실행 순서 1 — `a0b3c08` = 🟢🟢 CLOSED**(CPO 승인 2026-11-07)

🔵 전문 `docs/PHASE2-SMALLABLE-LOCAL-CURRENCY-VERDICT.md`(10절). 🔴 **재조사 금지 · 운영 변경 0.**

```
🟢🟢 **CPO 최종 판정 — `a0b3c08` CLOSED.** 「미완료 구현이 아니라, Smallable 에서는
   현지통화 관측이 **구조적으로 불가능** 하고 다른 판매처에서는 **이미 작동한다** 는
   사실을 확인한 작업」(CPO 문장).
🔴🔴 **다시 열지 않는다** — 아래가 전부 CPO 확정이다:
   Smallable 현지통화 구현 **중단 확정** · `market_country` 의미 변경 **금지** ·
   §F 금지 해제 **불승인** · 운영 코드 변경 **0 유지** · 조사·계약·검증 결과 **보존** ·
   문서 삭제/기존 완료 기록 수정 **없음**
🟢 계약 10건이 그 CLOSED 를 **기계로 지킨다**
   (`packages/crawler/src/__tests__/phase2-market-currency-is-not-site-fx.test.ts`)
🟡 후속 **둘** — ⒜ 글로벌 시장 카드 문구(작업지시서 **제출 완료 · CPO 승인 대기** ·
   `docs/WORKORDER-GLOBAL-MARKET-CURRENCY-NOTE.md`) ⒝ 백로그(`docs/BACKLOG-P1.md`)
```

```
🔵 **CPO 질문의 답 — 아니다. JP 조회 결과는 JPY 가 아니다**
   DB 전수 `market_code='jp'` **62행 전건 EUR · JPY 0행** · 라이브 `?currency=EUR&country=JP` → **EUR 54**
🔴🔴🔴 **그런데 JPY 를 요청해도 그것은 「일본 시장가」가 아니다** — 이것이 이 WU 의 답이다
            EUR      JPY        USD          JPY/EUR  JP 186.630 · KR 186.633 · US 186.642
   JP        54     10,078       63          편차 **0.006%** · 단일 환율 구간 **비어 있지 않다**
   KR        49      9,145       57          USD/EUR 도 단일 환율로 설명된다
   US        53      9,892       62          ⟹ **하나의 환율표가 격자 전부를 설명한다**
   ⟹ 🔴 `?currency=` 는 **표시 계층** 이고 그 값은 **사이트 자체 환산** 이다.
      저장하면 a0b3c08 §2 가 **절대 금지** 한 「€81 → 환율 → ¥13,365」와 **같은 산술** 이다
   🟢 운영 코드가 처음부터 그렇게 적어 뒀다(`smallable-market-probe.ts:28-30`)
   🔴 통화를 **안 주는** 길도 닫혀 있다 — `?country=JP` → **KRW 91,108**(egress 가 정한다)
🟢🟢 **현지통화 관측은 다른 경로에서 «이미» 작동한다**(운영 DB `MARKET_PROBE` 전수)
   `louisemisha.com` en-jp **JPY** 외 **6통화** · `junioredition.com` **3통화** ·
   `bobochoses.com` en-us **USD** ↔ `www.smallable.com` **1통화(EUR)**
   ⟹ 🔴 「전부 EUR 이다」는 **Smallable 한 판매처의 성질** 이고 제품 결함이 아니다
🔴🔴 **PHASE 1 의 「① market_country 채우기」를 정정했다 — 효과 0 · 의미 충돌**
   글로벌 시장 카드는 그 칸을 **읽지 않는다**(입력 4칸) · `global-market.ts:44` 가 **읽기를 금지** ·
   그 칸은 「시장의 국가」가 아니라 **「판매처가 자기에 대해 선언한 국가」** 다
   (`market-probe-result.ts:27-30` 이 그 채우기를 **명시 금지**) ⟹ **구현하지 않았다**
🔴 **판정 = STOP(구현 0)** — 완료 조건 1·2 는 Smallable 에서 **구조적 달성 불가** ·
   3·4·5 는 **이미 충족** · 달성 가능한 판매처에서는 **이미 달성**
🟢 그래서 산출은 코드가 아니라 **계약** 이다 — 신규 **10건** + 변이 **M1~M3 전부 FAIL → 복구**
   (`phase2-market-currency-is-not-site-fx.test.ts` · 네트워크 0)
🔴 전수검토 10축 전부 기록(⑨ 「§F 를 연다」도 **금지로 적었다** — 🔴 열어도 효과가 없다)
🔴 내 1차 하니스 판정이 **틀렸다** — 편차 임계값 0.5% 가 USD 를 「시장별 독립」으로 오판했다
   (정수 반올림 잡음). 🟢 **단일 환율 구간 교집합** 으로 고치고 그 오판을 **계약 C-2 로 남겼다**
🟢 CPO 판정 셋 **전부 내려왔다** — ① **CLOSED 승인** ② **문구 정책 승인**(🔴 단 작업지시서
   승인 전 운영 코드 변경 금지) ③ **백로그 등록**(🟢 그중 BL-1 은 **등록 즉시 닫혔다** —
   「원본가 행 부재」가 **내 측정 오류** 였다: `snapshot_id` 축으로 세니 `ORIGIN_FX` **63행 실재** ·
   `source_product_url` 이 **전건 null** 이라 URL 축 질의가 못 센 것이다 · 🟢 그것이 설계대로다)
```

### 🟢🟢 **0-WORKORDER. 글로벌 시장 카드 문구 — CPO 승인 · 구현 완료**(2026-11-07)

🔵 전문 `docs/WORKORDER-GLOBAL-MARKET-CURRENCY-NOTE.md`(머리에 집행 결과). 🔴 **재조사 금지.**

```
🟢 운영 **2 파일** — `global-market.ts`(`currencyNote` + `buildCurrencyNote`) ·
   `DomesticPriceIntelligencePanel.tsx`(줄 목록 **앞** 에 렌더 · `GlobalMarketCardView` **export**)
🟢 문구 — 「가격 기준 통화 **{관측 통화}** · 배송국가를 지정해 조회한 가격입니다(현지통화 가격이 아닙니다)」
   🔴 통화는 **리터럴이 아니다**(관측에서 온다 · M3 가 1 FAIL 로 잠근다)
   🔴 「배송 가능/배송국가별」 어휘 **0** · 환율·환산 어휘 **0** · 판매처 지목 **0**
🟢 발화 조건 — 지역 ≥2 **AND** 통화 1종 **AND** 통화 완전(CPO 추가 조건 = 계약 A-6)
   🔴 금액이 **있는** 관측만 본다(`—` 줄의 통화를 근거로 삼지 않는다 · A-7)
🟢 **실제 운영 데이터 — 발화 1 / 비발화 7**(판매처 8곳 · 조합 21건)
   발화 `www.smallable.com`(지역 4 · 통화 1) ·
   비발화 통화 여러 종 **3**(louisemisha 6통화 — **en-jp JPY 가 진짜 현지통화**) +
         `en-int` 단독으로 지역 0 **4**
   🔴 **호스트 이름이 운영 코드에 없다** — 조건이 데이터에서 계산된다(E-1 이 단언)
🟢 계약 **24**(순수 14 · **마운트 DOM 6** · 운영 데이터 4) · 음성대조 **M1~M5 전부 FAIL → 복구**
   🔴🔴 **M4(렌더 배선 절단)에서 순수 축이 전건 통과했다** — 두 축을 같이 둔 이유의 직접 증거
🔴🔴 **회귀가 «두 CPO 결정의 충돌» 을 잡았다**(2 FAIL · `global-market.test.ts:192·238`)
   2026-09-13 결정이 카드의 **설명 줄**(`note`·`invariant`)을 지웠고, 내 `currencyNote` 가
   **그 가족** 이다. 🟢 새 결정이 이기되 **가드를 풀지 않고 강화** 했다 —
   칸 수 정확히 4 · 지워진 칸 이름 여전히 0 · 🔴 **`MIXED_CURRENCY` 에서 `null` 단언**
   (「무조건 서는 설명문」 금지) · :238 은 키 프록시를 **실제 성질** 로 교체(집계 이름 0 ·
   줄 밖 금액 0 · 문구에 숫자 0) · 🟢 **M5 로 그 강화가 센지 확인**(1 FAIL)
🔴 **CEO 확인 1회로만 닫힌다** — 실제 따져 화면은 CTO 가 볼 수 없다(「Production UI PASS」 금지)
🔴 승인 범위 밖 **전부 0** — 데이터 모델 · 수집 · 시장 통화 판정 · `market_country` · 환산
```

```
🟢 데이터 흐름·표시 위치 **확인 완료** — `data.sellerGlobalMarkets` →
   `buildGlobalMarketCard`(Panel:3469) → `GlobalMarketHint`(본문 한 줄 `ⓘ 글로벌 시장 가격 ▸`)
   → **팝오버** → `GlobalMarketCardView` → `GlobalMarketRowView`(`🇫🇷 프랑스 €75.00 ≈ ₩116,742`)
🔴🔴 **CPO 권장 문구에서 둘을 바꿔 올렸다**(승인 요청 2건):
   ⒜ 「Smallable」·「€81.00」 줄 **제외** — 카드 입력이 `observations` **4칸뿐** 이고
      판매처명·대표금액 칸이 **없다**. 그 입력을 뚫는 것은 최소 UI 가 아니고
      `global-market.ts` 가 **의도적으로 막아 둔 자리** 다(원가·국내 비교상품 재유입 경로)
   ⒝ 「배송국가별 가격」 → **「배송국가를 지정해 조회한 가격」** — CPO 원칙
      「배송 가능 여부가 검증되지 않았다면 배송 가능하다고 표현하지 않는다」 준수 ·
      🔴 **BL-2(배송 가능 국가 가드 부재)가 아직 열려 있다** ⟹ 우리는 JP 배송을 **모른다**
🔴🔴 **무조건 표시는 거짓이 된다** — 같은 카드가 **현지통화를 말하는 판매처** 가 실재한다
   (`louisemisha.com` en-jp **JPY** 6통화 · `bobochoses.com` en-us **USD** · junioredition 3통화)
🟢 그래서 **발화 조건을 관측 데이터에서 유도** 했다 — 「시장 **지역** ≥2 인데 **통화가 1종**」
   (지역은 카드가 이미 쓰는 `parseMarketRegion` · `en-int` 는 지역 아님) ·
   🟢 운영 DB 전수 검증 — 판매처 **8곳 중 Smallable 하나에만** 걸린다 ·
   🟢 **호스트 목록 0 · 등록부 0 · 하드코딩 0**(§F 준수 · Main Story 교훈)
🟢 예상 변경 — 운영 **2 파일 · 약 +25줄** · 계약 **A1~A5 · B1~B3 · C1~C2** · 변이 **M1~M4**
```

### 🟢🟢 **0-CEO-LOOP. CEO 판단 재사용 — `083` 적용 + 쓰기 경로 «완료»**(2026-11-07)

🔵 감사 `docs/CEO-JUDGMENT-REUSE-AUDIT.md` · 설계 `docs/CEO-JUDGMENT-REUSE-DESIGN.md`(8절).
🔴 **설계·조사·Shadow 만** — 운영 판정 0 · 자동 차단 0 · GT 원본 0 · **migration 0** · DB 쓰기 0.

```
🟢🟢 **CPO 진단을 둘 정정했다**(CPO 가 수락) —
   ① CEO 판단 재사용은 **0 이 아니다** — `SAME` 이 **두 경로** 에서 쓰인다:
      `listReviewedSameUrls`→`__reviewed_same__`(**발견**) · `listSnapshotVerifiedSameKeys`(**가격 자격**)
      🔴 DIFFERENT/SIMILAR/UNDECIDED 재사용은 **전건 0** 이고 그것은 **CPO 가 명시한 금지** 다
   ② `ceoAxes` 는 비었지만(**0/11**) `ceoNote` 에 축 근거가 **10/11** 에 있다 ⟹
      「근거가 없다」가 아니라 **「구조화되지 않았다」** 다 · 🔴 단 고유 note 는 **5개**(그룹별)

🟢 **①(C42·C50 별도 CEO GT) 구현 완료** — `__tests__/ceo-gt-latest.ts` · 계약 **14 passed** ·
   변이 **M1~M4 전부 FAIL → 복구**(최신으로 접기 · ceoAxes 추론 · 그룹 분배 · C50 분모 포함)
   🔴 `SAME05_BASELINE` **불변**(A-1) · `wu-059` 원본 **불변**(A-2) · `CEO_RELABEL` 에 C06 만(A-3)
   🟢 충돌 **정확히 둘** — `C50 DIFFERENT→UNDECIDED` · `C42 SAME→DIFFERENT`(prior 와 latest **둘 다** 보존)

🔴🔴 **DB 실측이 설계를 바꾼 사실 셋**
   ⒜ **`human_note` 가 DB 에 전건 0** — CEO 산문 근거는 **fixture 에만** 있다
      ⟹ 「원문 메모를 항상 보존」이 **지금 성립하지 않는다**(쓰는 경로가 없다)
   ⒝ **같은 URL 에 사람 판단이 이미 충돌** 한다(`villagekids…pale-blue-3d-logo` → `DIFFERENT | SAME`)
      🔴 그런데 `candidate_reviews` 에 **버전·이력 칸이 0** 이다 ⟹ 덮어쓰면 뒤집힘이 안 보인다
   ⒞ 같은 URL 에 행이 **최대 39** 다(부분 유니크 둘) ⟹ 🔴 **FK 를 `candidate_reviews.id` 로 걸면
      한 판단이 흩어진다** ⟹ 새 표는 **URL 키로 조회만** 잇는다(FK 없음)

🟡 ERD 제출 — `ceo_judgments`(version · supersedes_id · raw_note) + `ceo_judgment_axes`
   (축별 **행** 이라 0축도 저장 가능 · 🟢 **행 없음=미입력 / state=UNKNOWN=확인 불가** 로 구분)
   🔴 migration 번호는 **083** 이고 **파일을 만들지 않았다**(승인 전 생성은 밀린 migration 이 된다)
🟡 입력 UX — 🔴 실측 **전체 판정 11/11 vs 축 라디오 0/110** ⟹ 「라디오를 더 잘 만든다」가 답이 아니다.
   제안: 필수는 전체 판정 하나 · **판단을 가른 축만** 골라서 구조화 · 원문 메모 **항상** 보존
🟢🟢 **CPO 판정 내려왔다 — 넷 다 결정됐다**(2026-11-07):
   ① migration `083` **작성 승인 / 적용 보류** ② 쓰기 경로 **설계·구현 승인** ·
   11쌍 적재는 **명세 선행** ③ S1-6 은 **`decision_context`**(🔴 새 축 금지) ·
   ④ 과거 DIFFERENT **표시 전용 승인**(🔴 자동 차단·검색 제외 **불승인**)

🟢 **집행 완료** — `083_ceo_judgments.sql` **작성**(적용 0) ·
   이관 명세 `docs/CEO-GT-IMPORT-SPEC.md` · 계약 **16 passed**(변이 M1~M4 FAIL→복구)
   🟢 충돌 검사 실측 — 표·인덱스 이름 **충돌 0**
🔴🔴 **그 검사가 밀린 migration 둘을 찾았다** — `078`(commerce_egress_events) ·
   `081`(candidate_reviews.analysis_state) 산출물이 **DB 에 없다**.
   🟢 운영 코드 소비처 **0** 이라 런타임 결함은 아니다 · 🔴 **083 을 먼저 적용해도
   되는지 CPO 판정 필요**
🔴🔴 **CPO ②(쓰기 경로)는 «지금 구현할 수 없다»** — `083` 미적용이라 **쓸 표가 없다**
   ⟹ 설계까지만 했다(구현 0). 선행조건은 **083 적용 승인 하나** 다
🟡 **CPO ④(표시 UI)는 083 과 무관하고 바로 구현 가능** — 읽는 것이 기존
   `candidate_reviews`(사람 판단 **38행** · `villagekids` 충돌 1건 포함) ·
   🔵 좌표는 `CEO-JUDGMENT-REUSE-DESIGN.md` **§3-2**(조인 키·산출 모양·금지) ·
   🔴 용량 판단(§4-C)으로 **다음 세션** 에 넘긴다 — **재조사 0 으로 들어간다**
🟢🟢 **CPO 가 그 셋을 이미 결정했다 — 다시 질문으로 올리지 않는다**(CPO 명시 2026-11-07):
   ⒜ 그룹 메모 = **`raw_note` 비우고 `review_key` 로 그룹 식별**(개별 쌍 복제 금지 · 083 변경 0)
      🔴 단 **개별 메모가 확인되는 2건(C27·C50)만** `raw_note` 에 기록한다
   ⒝ 과거 판단 = **`WU-059` 를 version 1 로 보존 · 최신을 후속 버전** (**13행** 계획 유지)
      🔴 **선행 확인 1건** — `WU-059` 출처가 **실제 사람 판단** 인지 확인한다
         (자동 판정값을 사람 판단으로 이관하면 안 된다 · CPO 명시) · 🔴 **미확인**
   ⒞ 밀린 migration = 🟢 **없다**(내 보고가 틀렸다 · 078·081 전부 실재)
🔴🔴 **보안 결함을 하나 찾아 고쳤다**(CPO 수정 방향 승인) — `grant select` 두 줄만 적었는데
   실효 권한은 `anon` 에 **TRUNCATE 포함 14건** 이었다(Supabase **DEFAULT PRIVILEGES** 가 자동 부여) ·
   🔴 **RLS 는 TRUNCATE 를 막지 못한다** ⟹ 두 표 한정 `revoke` 넷으로 **anon 0 · authenticated SELECT 1**
   🔴 그 구멍은 계약 **D-2** 의 한계다 ⟹ 🔵 **BL-3 로 분리**(CPO: 083 에 끼워넣지 않는다)
🟢🟢🟢 **`083` DB 적용 «완료» — 2026-11-07**(CPO 승인 · 🔴 **다시 적용하지 않는다**)
   표 **2** · RLS **true×2** · 정책 **0**(기본 거부) · `anon` **0건** · `authenticated` **SELECT 만** ·
   `service_role` bypassrls=true(서버 전용 · owner `supabase-admin.ts` 하나) · 클라이언트 접근 **0**
   🔴 승인 범위 밖 불변 실측 — `candidate_reviews` 칸 24 · 행 200 · 사람 판단 38 ·
      `ceo_judgments` **0행**(GT_IMPORT 적재 0) · `pg_default_acl` 24(전역 변경 0)

🟢🟢🟢 **CEO 판단 «쓰기 경로» 완료 — `1defe49c`**(CPO 완료 승인 2026-11-07)
   🔴🔴 **완료 범위는 «본문 한정» 이다**(CPO 확정 경계 · 🔴 **소급 확대 금지**):
   ```
   🟢 완료    판단 **본문 저장** · **append-only 버전 이력**(`version` · `supersedes_id`)
   🔴 미완료  **축 저장** · 축 `state` CHECK **실제 INSERT 거부 검증** · 축 INSERT **원자성**
   🟡 별도 승인 RPC migration **084** · `GT_IMPORT` **13행**(미승인 · 적재 **0행**) ·
             과거 DIFFERENT **표시 UI** · **BL-3**
   🔴 나중에 축 기능을 더해도 **이번 구현을 「축 저장까지 완료」로 적지 않는다.**
   ```
   🔴 **축을 뺀 이유**(범위 ⒞) — Supabase JS 에 트랜잭션 API 가 **없고** apps/admin 은
      Prisma 를 들일 수 없다(계약이 금지 · 의존성 0) · RPC 는 **추가 migration** ⟹
      보상 삭제는 **원자적이 아니고** 「축 없는 판단」이 남아 083 의 **「축 미입력 ↔ 확인 불가」**
      구분을 깨뜨린다 ⟹ 🟢 **그 경로 자체를 만들지 않았다**(계약 D-2 가 잠근다)
   🟢 운영 코드 **2파일**(`_lib/ceo-judgment.ts` · `[snapshotId]/ceo-judgments/route.ts`) ·
      추가 3(계약 19 · 범위 문서 · DB 검증 스크립트) · **기존 파일 수정 0**
   🟢 재사용(사본 0) — `requireUser` · `getSnapshot` · **`reviewKey`** · `getSupabaseAdmin`
   🟢 DB 실측 **10항 PASS** — version 1·2 보존 · 동일 내용 재제출 **새 버전** ·
      같은 version **23505 거부** · 임의 verdict **23514 거부** · 메모 미입력 **null** ·
      정리 후 잔여 **0**
   🔴 **데이터 보호는 두 사실이다** — ⒜ 검증 데이터는 전용 키로 쓰고 **지웠다**(잔여 0)
      ⒝ 기존 사람 판단 **38건** · `candidate_reviews` **200행** 은 🔴 **변경 0 이고,
      그것은 「원상복구」가 아니다 — 검증 스크립트가 그 표를 «읽지도 않는다»**
   🟢 회귀 **809 files / 10,370 passed / 0 failed** · typecheck 0 · build exit 0 ·
      신규 route 인증 없는 요청 **401**

🔴🔴🔴 **표시 UI 는 «보류» 다 — CPO 가 방향을 되돌렸다**(2026-11-07)
```
🔴 CPO: 「지금은 과거 DIFFERENT 표시 UI 나 **다른 보조 기능으로 넘어갈 시점이 아니다**.」
🟢 그 조사 결과는 **버리지 않는다** — `MI-MATCH-ACCURACY-RESUME-PLAN.md` **§H** 에 보존.
🔴 **duplicate key 수정도 지금 하지 않는다**(CPO 명시).
🔴 화면 단계는 **CEO 확인·승인 이후** 별도 작업이다.
```
```

---

### 🔵🔵🔵 **0-PRIORITY. 변하지 않는 목표와 «고정된» 작업 순서**(CPO 재고정 2026-11-07)

🔴🔴 **CPO 가 영구 기억을 쓸 수 없다** ⟹ 이 절이 그 역할을 한다. **지우지 않는다.**

```
🎯 **해외 상품 URL 을 입력하면 MI 가 실제 동일 상품을 «더 많이, 더 정확하게» 찾아내는 것.**
   🔴 대표님 육안 판단은 과거 기록이 아니라 **매칭 정확도를 개선하는 기준** 이다.
   🔴 **화면은 목표가 아니다** — 검증된 MI 개선 결과를 전달하는 **수단** 이다.

작업 순서(고정)
  ① 육안 판단 조건의 **MI 반영**(사람 판단 ↔ 비교 증거 연결)
  ② **동일 상품 발견 성능 검증**(SAME 추가 발견 · FP · FN · 신규 증거)
  ③ **CEO 보고 및 확인** ← 🔴 **여기서 대기한다**
  ④ CEO 승인 **이후에만** 화면 구현
🔴 CTO 는 **검증 완료를 임의로 선언하거나 다음 단계에 착수하지 않는다.**
🔴 **Shadow 결과만으로 운영 개선을 주장하지 않는다.**

🔴 검증 원칙 9 — SAME 수 증가 ≠ 개선 · FP 증가를 감수한 FN 감소 ≠ 성공 ·
   **신규 증거 ↔ 상태 승격 구분** · 분모 합산 금지 · `GT_CONFLICT`/`UNDECIDED` 임의 확정 금지 ·
   누락 증거는 **UNKNOWN** · **가격을 동일성 증거로 쓰지 않는다** ·
   Shadow ≠ 운영 성능 · **임계값 완화로 매칭 수를 부풀리지 않는다**

🔴 CEO 승인 전 금지 — 운영 임계값 · 매칭 판정 로직 · 관찰 동의어 REGISTRY 승격 ·
   무조건 SAME 승격 · 가격 적격성 조건 · 검색 후보 자동 제외/차단 ·
   **과거 DIFFERENT 표시 UI** · `GT_IMPORT` 13행 · migration 추가/재적용 · 승인 범위 밖 파일

🔴 [낡음] 이전 좌표 = `docs/MI-MATCH-ACCURACY-RESUME-PLAN.md` A~G — **제출·검토 완료** 됐다.
```

### 🟢🟢🟢 **현재 좌표 (2026-11-09 갱신 ⑥) — UNIFIED-UX-1 ①③④⑥⑧ 배포 · 남은 것은 ②⑦**

```
Production   **a826240e** Ready(빌드 로그 Commit: a826240 = HEAD · HTTP 200)
Git          origin/main 0/0 · 미커밋 **40건 보존**(39 + START-HERE)
직전 작업     🟢 UNIFIED-UX-1 **④⑧ 구현·배포** — 후보 카드가 「참고가격에 썼는가」를 말한다
다음          🔵 **UNIFIED-UX-1 ②⑦** — 🔴 착수 좌표는 아래 §0-SC2(조사 0 · 바로 구현)
```

### 🟢🟢 **0-SC2. UNIFIED-UX-1 — 닫힌 것과 남은 것**(`a826240e`)

```
🟢 ① 후보 ID 대조      CLOSED — 「합계 3건」은 성립하지 않는다(분모가 겹친다)
🟢 ② 88,000 추적       CLOSED — 판매처(domain) 단위라 **이미 추적 가능** · 화면이 안 적었을 뿐
🟢 ③ 세 집계 분리      CLOSED — 계약 `sourcing-candidate-count-denominators-1`(5건)
🟢 ④ 국내·해외 통일    CLOSED — **이미 같은 카드** 였다(`MarketColumn` 하나 ·
                       `mi-candidate-row` 하나) ⟹ 다시 만들지 않고 **계약 U-1 로 잠갔다**
🟢 ⑥ 판단 근거 연결    기존 `▸ 근거 확인` 그대로(신규 0)
🟢 ⑧ 포함/제외 구분    **구현** — `mi-candidate-price-use` 한 줄(접힘 **밖**)
                       「참고가격에 반영」 / 「참고가격 제외 — 상품 차이가 확인됨」
                       🔴 「모른다」면 줄을 만들지 않는다 · 내부 토큰 노출 0
🔴 ② 카드 5칸 제한     **미착수**
🔴 ⑦ 선택 UI 제거(⒝)  **미착수**
```

🔴🔴 **②⑦ 을 이 세션에 하지 않은 이유** — 그 UI 를 단언하는 계약이 **46 파일** 이다(실측).
한 세션에 완결 불가로 판단해 **착수하지 않았다**(CPO 조건: 「완결할 수 없다면 clean 으로
중단하고 미완료 범위를 보고」). 🟢 작업트리 **clean**.

### 🔵🔵🔵 **0-DEDUP. 다음 세션 1번 작업 = `JUDGEMENT-DEDUP-1`**(CPO 승인 2026-11-09)

🟢🟢 **재구현하지 않는다.** 구현과 신규 계약이 `docs/JUDGEMENT-DEDUP-1.patch` 에 있다
(clean 에서 `git apply --check` **PASS 확인됨** · 2 파일 · +43/-20 · +170).
```bash
git apply docs/JUDGEMENT-DEDUP-1.patch
```

🔵 **CPO 확정 설계**(실측에 맞춰 수정됐다):
```
접힘 밖   우리 판단 **등급** + **「확인 필요」 경고 한 줄**
접힘 안   **긍정적인** 상세 판단 근거
🔴 같은 경고 문구가 두 영역에 **중복 표시 금지**
🟢 목적 변경이 아니다 — 실제 데이터 구조에서 중복을 **구조적으로** 없애는 방법이다.
   `candidateWarningLines` 는 **언제나 최대 한 줄** 을 낸다(사유를 `·` 로 합친다)
   ⟹ 「핵심 1 + 상세 N」 분할은 **성립하지 않는다**(죽은 코드가 된다).
```

🔴 **갱신할 기존 계약 6건 / 3 파일** — testid 가 `mi-candidate-warning`(접힘 **안**) →
**`mi-candidate-judgement-basis`**(접힘 **밖**)로 옮겨졌다. 🔴 **삭제·약화 금지**:
```
cand-02                   R2-06 · R2-08 (+ 801·804·825 줄의 warn 필터)
core-ux-rebuild-01        UXR-C-1 「경고 줄은 evidence 안에만」
stage2-evidence-recovery  D1-5 「카드가 그 줄을 실제로 그린다」
🟢 옮기는 방향 — 「**밖에 하나 · 안에 0**」을 **같은 강도로** 단언한다.
```

🔴🔴 **변이 D1 의 분모 함정을 기억한다** — 접힘은 **긍정 근거가 있을 때만** 선다.
`matchReasons` 없는 fixture 로는 **중복을 측정조차 못 한다**(실제로 D1 이 그래서
**통과** 했다). 🟢 패치의 신규 계약은 그 분모를 **이미 고쳐** 놓았다.

🟡 실행 순서(CPO) — ①패치+`--check` ②계약 6건 갱신 ③밖 1·안 0 단언 ④국내·해외
**접힘/펼침 둘 다** DOM ⑤D1·D2 변이 재검증 ⑥회귀·typecheck·build ⑦선별 커밋·배포.
🔴 배포 뒤 **CPO 2차 검수** 를 받는다 — CEO 검수는 그 뒤다.

### 🔴🔴 **0-SC3. [종료] ②⑤⑦ — 배포 완료**(`e3183254`)

🟢 아래 기록은 **그 시점의 중단 사유** 다 — ②⑤⑦ 은 계약 19건 갱신 후 **배포됐다**.

🟢🟢 **다음 세션은 설계·구현을 다시 하지 않는다.** 동작하는 구현 **과 신규 계약 6건** 이
`docs/UNIFIED-UX-1-STEP-2-7.patch` 에 있다 — **그대로 적용하면 된다**:
```bash
git apply docs/UNIFIED-UX-1-STEP-2-7.patch   # 🟢 clean 상태에서 --check PASS 확인됨
```
```
패치 내용(3 파일)
  MarketPriceComparison.tsx                 +74 / -8   ② ⑤ ⑦ 구현
  mi-same-candidates.ts                     +12        「우리 판단」 어휘 3
  __tests__/sourcing-candidate-unified-ux-1 +74        🔵 **신규 계약 V-1~V-6**
🔴🔴 **1차 패치에는 V 블록이 빠져 있었다**(소스 둘만 담았다) — 그대로였으면 CPO 4단계
   「신규 계약 13개 재검증」이 **성립하지 않는다**(6건이 아예 없다). 🟢 그 구멍을 메웠다.
🟢 적용 직후 기대값 — 그 파일 **13 passed**(U 7 + V 6).
```

```
🟢 구현한 것(검증됨 · 계약 13/13 PASS · 변이 V1·V2 각 2 FAIL → 복구)
   ② 기본 카드 **다섯 칸**(이미지·상품명·사이트명·링크·가격) — 등급을 기본 칸에서 뺐다
   ⑤ 「우리 판단」 영역 신설 `mi-candidate-judgement`
      「우리 판단: 동일상품 추정」 + 「판단 근거: …」(사람의 말만 · 내부 토큰 0)
   ⑦ `<CandidateSelect>` · `<CandidateNoteChoices>` **호출 제거**
      🟢 human_verdict 는 **읽기 전용** 으로 표시(`mi-candidate-human-verdict`)
      🔴 `use-candidate-review.ts` · POST · DB **변경 0**(데이터 39건 보존)
   🟢 typecheck 0 · build exit 0

🔴🔴 **멈춘 이유 — 기존 계약 19건 / 8 파일이 FAIL 한다**(예고한 46-파일 반경이 터졌다).
   전부 **의도된 방향 전환** 이라 「갱신·강화」가 필요하고, 그 작업을 안전하게 끝낼
   용량이 없어 **되돌렸다**(CPO 조건: 「완결 못 하면 clean 으로 중단하고 보고」).
```

🔴 **갱신해야 할 계약 8 파일**(이름까지 적는다 — 다시 찾지 않게):
```
core-e2e-close-05-manual-recheck   R-7 「선택 → 기존 저장 경로」
pp-01-possible-conflict            PP-09 「🟡 품번 충돌 · 참고」로 그린다
sprint3-p4-count-chain             UXR-SELLER-05 「후보마다 «선택» 이 있다」
stage2-evidence-recovery           D2-3 「내 판단」은 근거 접힘 «안» 에 있다
ux04-b3-restore-render             ⒝-3 「등급이 가격보다 **앞**」 · ⒞-3 카드 구조 동일
(+ 3 파일 · 전체 19건)
🔴 **약화 금지** — 전부 「선택 UI 가 있다」·「등급이 가격 앞」을 보던 단언이다.
   뜻을 바꾸지 말고 **새 자리**(「우리 판단」 영역 · 읽기 전용 표시)를 보도록 옮긴다.
🔴 `ux04-b3 ⒝-3` 은 **DOM 순서 계약** 이라 특히 조심한다 — 등급이 가격 «뒤» 로 갔다.
```

🔴🔴 **그리고 보고에 반드시 적는다** — ⑦이 들어가면 **새 사람 판정 입력이 끊기고
GT 신규 누적이 중단** 된다(CPO 인정). 소비자 둘: `listReviewedSameUrls`(재투입) ·
`listSnapshotVerifiedSameKeys`(가격 자격). 「계속 누적된다」로 적지 않는다.

#### [참고] ②⑦ 원래 착수 좌표
```
⑦ 제거 대상  `CandidateSelect`(MarketPriceComparison :2035 부근 · 4버튼
             `mi-select-*`) · `CandidateNoteChoices`(:2102 부근 · `mi-candidate-note`)
   🔴 둘 다 `api`(=`reviewApi`) 가 없으면 **이미 렌더되지 않는다**(WU-081 규약)
      ⟹ 가장 작은 변경은 **그 둘을 읽기 전용 표시로 바꾸는 것** 이다
   🟢 ⒝ 조건 — 기존 `human_verdict` 는 **보존·표시**(판단 근거 옆 참고 한 줄)
   🔴 삭제 금지 — `use-candidate-review.ts` · POST `candidate-reviews` · DB
🔴🔴 **그리고 보고에 반드시 적는다** — 선택 UI 가 사라지면 **새 사람 판정 입력이 끊긴다**
   ⟹ **GT 누적도 중단** 이다(CPO 명시). 「계속 누적된다」로 적지 않는다.
   그 두 소비자: `listReviewedSameUrls`(재투입) · `listSnapshotVerifiedSameKeys`(가격 자격).
② 카드 5칸   현재 순서 = 이미지 → 등급 → 가격 → 상품명 → 판매처 → 근거 → 링크
   🟡 「등급」은 **우리 판단** 이라 CPO 목업의 「우리 판단 및 근거」에 해당한다
      ⟹ 제거 대상인지 **CPO 확인이 필요하다**(5칸에는 없지만 ⑥이 요구한다)
🔴 금지 — 가격 집계 공식·제외 조건 변경 0 · 후보 데이터 삭제 0 · Matcher/Identity/GT 0
```

```
Production   **1c3d5eb7** Ready — 🟢 **CEO 화면에서 참고 수익성 상자 확인됨**
             (「예상 마진 10% · 근거 1곳 · 제외 관측 차이 1곳」) ⟹ POST-WIRING-1 효과 발화
Git          origin/main 0/0 · 미커밋 **39건 보존**(명시 staging · 선별 커밋 유지)
직전 작업     🟢 UNIFIED-UX-1 **①②③ 종료**(조사 · 운영 변경 0)
다음          🔵 **UNIFIED-UX-1 ④~⑧**(UI 통일) — 🔴 그 전에 **CPO 판정 1건**(아래 §0-SC)
```

### 🔵🔵🔵 **0-SC. `SOURCING-CANDIDATE-UNIFIED-UX-1` — ①②③ 답 + ④~⑧ 착수 좌표**

🔴 **다시 조사하지 않는다.** 계약 `sourcing-candidate-count-denominators-1` 이 분모를 고정했다.

#### ①②③ — 🔴 **CPO 가 읽은 「합계 3건」은 성립하지 않는다**(분모가 겹친다)
```
「국내 소싱 후보 2곳」  = selectCandidateList(rows,"KR").length        후보 전체
「참고가격 … 확인 1곳」 = summarize(...).byCurrency.KRW.count          금액 자격 통과
「동일상품 확인 0곳」   = selectMiSameCandidates(...).priced.length    SAME 축
⟹ 확인 1곳은 **후보 2곳의 부분집합** 이다 — **후보 2 = 가격 쓴 1 + 제외 1**(합계 **2**).
   D-1 이 `확인 + 관측차이제외 === 후보수` 를 **운영 함수로** 단언한다.
🟡 **그러나 CPO 지적의 본질은 맞다** — 화면이 그 포함/제외를 **후보 옆에서** 말하지 않는다.
🟢 ② 추적은 **이미 가능하다**(D-4) — 집계가 **판매처(domain) 단위** 로 접으므로 참고가격을
   낸 후보와 제외된 후보를 역추적할 수 있다. 🔴 **화면이 안 적을 뿐** 이다.
🟢 ③ 분리 확인 — 동일상품 0곳이어도 가격 관측은 있고(D-2), PRESUMED_SAME 이라고 가격을
   버리지 않는다(D-3). 버리는 기준은 **verdict 가 아니라 blocker** 다.
```

#### 🔴🔴 **CPO 판정 요청 1건 — ⑦(동일상품 선택 UI 제거)이 «두 운영 경로» 의 입력을 끊는다**
```
human_verdict === "SAME" 가 현재 **두 생산자** 에 들어간다(코드 실측):
  ⒜ listReviewedSameUrls   → reviewedSameUrls   → **후보 재투입**(발견)
  ⒝ listSnapshotVerifiedSameKeys → verifiedSameUrlKeys → 🔴 **가격 자격**(CORE-2AA)
🔴 UI 를 지우면 **새 입력이 끊긴다**(기존 39건은 그대로 작동한다 · SAME 23 · DIFF 15 · SIM 1).
🔴 그리고 CPO 3순위 「후보 검토 → GT 누적 → MI 개선」의 **입력 경로** 가 이것 하나다.
🟡 선택지 — ⒜ 지시대로 **UI 제거**(GT 누적 중단 수용) ⒝ **선택 UI 만** 없애고
   「동일/다름」을 **다른 자리**(예: 판단 근거 옆 한 줄)로 옮긴다 ⒞ 제거 보류.
🔴 **CTO 가 고르지 않았다** — 「임의 우회하지 말고 중단 보고」 지시에 따른다.
```

#### ④~⑧ 착수 좌표 — 🔴 **조사 없이 바로 들어간다**
```
owner 파일  MarketPriceComparison.tsx(MarketColumn·격자) · GeminiTransientCandidates.tsx
            (후보 카드) · use-candidate-review.ts(검토 API) · mi-same-candidates.ts(어휘)
선택기 셋   selectCandidateList(목록) · selectMiSameCandidates(가격축) ·
            selectPresumedCandidates(추정축)  🔴 **가격축 정책은 변경 0**(CPO ⑨)
카드 5칸    이미지 · 상품명 · 사이트 · 링크 · 가격  + 판단 근거 **연결**(별도 선택 UI 0)
🔴🔴 영향 범위 실측 — 그 UI 를 단언하는 계약 파일 **46개**. ⟹ 한 세션에 끝낼 수 없다고
   판단해 **착수하지 않았다**(§4-C 「작업트리를 더럽힌 채 끊기는 것이 가장 나쁘다」).
🟢 clean 상태다 — 다음 세션은 **위 판정 1건만 받고** 바로 구현에 들어간다.
```

### 🔴🔴🔴 **0-RPW. 그 전에 «내가 틀린 방식» 을 적는다 — 이것이 이 구간의 핵심 교훈**

```
🔴 AXIS-1 을 「구현·배포 완료」로 보고했는데 **CEO 화면에 그 영역이 없었다**(UI FAIL).
   계약 29건이 **전부 초록** 이었다. 이유:
   ⟹ 🔴🔴 **계약이 «운영에 없는 상태» 를 그려 놓고 재고 있었다.**
      서버 산출을 **GET fixture 에 손으로 얹어** 「값이 오면 그린다」까지만 증명했고,
      **「값이 오는가」를 한 번도 재지 않았다.** 운영 GET 은 그 칸이 **항상 null** 이다.
🟢 그래서 셀러 화면 하니스에 **POST 경로**(`autoCheckResult`)를 더했다 —
   그 하니스는 지금까지 **GET 만** 그려서 「POST 응답에만 있는 값」을 **재현조차 못 했다.**
🔴 **일반 규칙**: 새 칸을 화면에 올릴 때 ① 그 칸이 **어느 응답** 에 실리는지 ②
   화면이 **어느 응답** 을 읽는지 **둘을 맞춰 본다.** fixture 로 값을 얹는 순간
   그 질문이 **사라진다.**
```

### 🟢🟢 **0-RP. 참고가격 기준 예상 수익성 — 설계부터 화면까지**(`de9b75da` → `1c3d5eb7`)

🔵 설계 전문 `docs/REFERENCE-PRICE-PROFITABILITY-AXIS-1-DESIGN.md`. 🔴 **재조사 금지.**

🔴🔴 **고친 것은 「가격은 보이는데 팔아서 남는지는 모른다」는 상태다**:
```
화면   「🇰🇷 국내 참고가격 KRW 88,000 · 확인 1곳」                ← 가격은 있다
화면   「국내 동일상품 가격 근거가 없어 수익성을 판단할 수 없습니다」 ← 수익성은 모른다
원인   tier COMPARISON ⟹ domesticBasis !== "EXACT" ⟹ marketCase **D**
🔴 그 줄(`price-recommendation.ts`)은 **동결** 이고 한 글자도 안 바꿨다 —
   대신 **축을 하나 더** 뒀다(CPO ③ 별도 축 신설).
```

```
🟢 서버  `packages/pricing/src/reference-profitability.ts`(순수 함수 하나)
   🔴 타입에 **verdict·recommendation·action 칸이 없다**(CPO 경계 ①을 타입으로 강제)
   🔴 공식 **사본 0** — `marginPercentAt`(기존 owner · **export 만** 추가)
🟢 통로  **POST `/check` 응답**(`domesticReference` 의 짝 · 같은 수명)
   🔴🔴 **GET 에서 읽지 않는다** — GET 은 `geminiEvidence` 를 null 로 부르므로
      그 칸이 **항상 null** 이다(B3-04 격리). `??` 로 이으면 POST 값이 GET 의 null 로 덮인다
🟢 화면  「참고가격 기준 예상 수익성」 **별도 상자**(1차 · `reference-profitability`)
   「예상 마진 N%」 + **전제 두 줄** + 「근거 N곳 · 제외 …」
   🔴 금지 어휘(추천/비추천/낮추/경쟁력/적정가/권장) **0** · 금액(₩) **0**
🔴 불변(측정) — marketCase · finalVerdict · recommendedPriceKrw **0** · tier 승격 0 ·
   금액 재집계 0 · 환산 0 · **B 금액 비노출 유지** · DB 0 · schema 0 · B3-04 유지
🟢 실데이터 — DB 실측: donokids.com **KRW 88,000**(COMPARISON · KR ·
   system_verdict PRESUMED_SAME · match_truth TEXT_CONFIRMED · **human_verdict null**) ·
   원가 ORIGIN_FX **₩67,290** ⟹ **예상 마진 23.5% · 근거 1곳 · 제외 0곳**
🟢 계약 **40**(순수/배선 + 전 구간 마운트 DOM) · 변이 **M1~M10 · N1~N5 전부 FAIL → 복구** ·
   회귀 **1014 files / 10,675 passed · 0 failed** · typecheck **0** · build **exit 0**
🟡 **재진입(F5·`?resume=`) 한계는 CPO 가 승인했다** — 그때는 **참고가격 블록도 같이**
   사라진다 ⟹ 둘이 **항상 같이 있거나 같이 없다**(화면 모순 0). B3-04 확장은 별도 검토.
```

🔴 **그 밖에 내가 틀린 것 넷**(같은 자리를 다시 밟지 않게):
```
⒜ `unverifiedCount` = 「가격이 **없다**」가 **아니라** 「금액은 있는데 확인만 안 됐다」
   (금액 없는 행은 그 카운터 **앞에서** 빠진다 · `candidate-market.ts` 「순서가 의미다」)
⒝ 렌더 하니스에 **내 `SNAPSHOT_ID`** 를 써서 GET stub 이 어긋났다 — 화면이
   「시장 조사를 마치지 못했습니다」를 말했고 **제품 결함처럼 보였다.**
⒞ 변이 **M1(Workspace prop 제거)이 통과** — 하니스가 그 조립을 **복제** 한다.
   운영 배선은 **소스 앵커** 로 따로 문다(C-4·C-5·C-6).
⒟ 변이 **N5(deps 제거)도 통과** — 같은 렌더에서 다른 deps 도 바뀌어 memo 가 어차피
   재계산된다. 🔴 **deps 누락은 행동 축으로 안 잡힌다** ⟹ 소스 앵커(W4-4b).
```

🟡 **CEO Production 실화면 검수 — 질문은 네 줄이다**(`/pipeline` → 상품 → 📊 가격 분석):
```
① 「참고가격 기준 예상 수익성」 상자가 **보이는가**(1차 · 접힘 밖)
② 그 안에 「예상 마진 N%」와 **전제 두 줄** 이 같이 있는가
③ 그 상자가 **판매 판단과 섞여 보이지 않는가**(다른 상자로 읽히는가)
④ 「근거 N곳」이 적혀 있는가
🔴 FAIL — 추천/비추천 같은 말을 하거나 · 금액(₩)을 또 적거나 · 판매 판단과 한 상자로 보이면.
🔴 **「국내 판매 사례 확인 필요」와 「EXACT 근거 없음」은 그대로 남는 것이 정상이다** —
   그 둘은 **기존 판정** 이고 이번 작업이 바꾸지 않았다(CPO 승인 범위).
🟡 상자가 **안 보이면** 먼저 「🔄 다시 분석」을 한 번 눌러 주십시오 — 이 값은 참고가격과
   **같은 수명**(POST)이라 재진입 직후에는 둘 다 없는 것이 **설계된 동작** 입니다.
```

### 🟢🟢 **0-RP. REFERENCE-PRICE-PROFITABILITY-AXIS-1 — 구현·배포**(`de9b75da`)

🔵 설계 전문 `docs/REFERENCE-PRICE-PROFITABILITY-AXIS-1-DESIGN.md`. 🔴 **재조사 금지.**

🔴🔴 **고친 것은 「가격은 보이는데 팔아서 남는지는 모른다」는 상태다**:
```
화면   「🇰🇷 국내 동일상품 확인 가격 KRW 88,000」            ← 가격은 있다
화면   「국내 시장가격이 확인되지 않아 … 판단할 수 없습니다」  ← 수익성은 모른다
원인   tier COMPARISON ⟹ domesticBasis !== "EXACT" ⟹ marketCase **D**
🔴 그 줄(`price-recommendation.ts`)은 **동결** 이고 한 글자도 안 바꿨다 —
   대신 **축을 하나 더** 뒀다(CPO ③ 「별도 축 신설」).
```

```
🟢 신규  `packages/pricing/src/reference-profitability.ts`(순수 함수 하나)
   computeReferenceProfitability() → { basis:"REFERENCE_PRICE", marginPercent,
     meetsTargetMargin, targetMarginPercent, sellerCount, excluded* }
   🔴 타입에 **verdict·recommendation·action 칸이 없다** — CPO 경계 ①을 타입으로 강제
   🔴 공식 **사본 0** — `marginPercentAt`(기존 owner · **export 만** 추가)을 그대로 부른다
🟢 화면  「참고가격 기준 예상 수익성」 **별도 상자**(1차 · `reference-profitability`)
   「예상 마진 N%」 + **전제 두 줄**(「동일상품으로 확정된 가격이 아닙니다」 ·
   「판매 여부 판단에 반영되지 않습니다」) + 「근거 N곳 · 제외 …」
   🔴 금지 어휘(추천/비추천/낮추/경쟁력/적정가/권장) **0** · 금액(₩) **0**
🔴 불변(측정) — marketCase · finalVerdict · recommendedPriceKrw **0** · tier 승격 0 ·
   금액 재집계 0 · 환산 0 · **B 금액 비노출 동결 유지** · DB 0 · schema 0
🟢 실데이터 — DB 실측 snapshot `7b16eecc`: donokids.com **KRW 88,000**(COMPARISON ·
   market KR) · 원가 ORIGIN_FX **₩67,290** ⟹ **예상 마진 23.5% · 근거 1곳 · 제외 0곳**
   🔴 근거 수·제외 수는 **운영 집계기 산출** 이다(내가 적은 상수가 아니다)
🟢 계약 신규 **29**(순수/배선 19 + **마운트 DOM 10**) · 변이 **M1~M7 · M8b · M9 · M10
   전부 FAIL → 바이트 복구**(흔적 0) · 회귀 **1013 files / 10,656 passed · 0 failed** ·
   typecheck **0** · build **exit 0**
🟢 기존 계약 **1건 갱신·강화** — `wu-056` 「MI 가 국내 transient 집계를 낸다」가
   **인라인 호출 리터럴** 을 보고 있었다. 뜻을 바꾸지 않고 ⒜호출 ⒝응답 칸
   ⒞**「그 호출이 하나뿐」**(새로 문다)으로 쪼갰다.
```

🔴🔴 **내가 틀린 것 셋 — 다음 세션이 같은 자리를 밟지 않게 적는다**:
```
⒜ `unverifiedCount` 를 「가격이 **없다**」로 읽어 fixture 를 틀렸다. 실제는
   **「금액은 있는데 확인만 안 됐다」** 다 — 금액이 없는 행은 그 카운터 **앞에서** 빠진다
   (`candidate-market.ts` 의 「순서가 의미다」 주석). 🟢 계약 D-5 가 그 의미를 고정했다.
⒝ 렌더 하니스에 **내 `SNAPSHOT_ID`** 를 써서 GET stub 이 어긋났고, 화면이
   「시장 조사를 마치지 못했습니다」를 말했다 — **제품 결함처럼 보였다.**
   🔴 id 는 **조립 owner(`seller-surface-composition`)의 것** 을 쓴다.
⒞ 🔴🔴 변이 **M1(Workspace prop 제거)이 «통과» 했다** — 셀러 화면 하니스가 그 조립을
   **복제** 하므로 **운영 파일의 배선 제거를 못 본다**. 🟢 운영 배선 소스 앵커 셋
   (C-4 Workspace · C-5 패널 생산+deps · C-6 하니스 드리프트 금지)을 더해 잠갔다.
   ⟹ **「마운트 DOM 계약이 있으니 배선도 잡힌다」는 거짓이다**(WU-110 교훈의 UI 판본).
```

🟡 **CEO Production 실화면 검수 — 질문은 네 줄이다**(`/pipeline` → 상품 → 📊 가격 분석):
```
① 「참고가격 기준 예상 수익성」 상자가 **보이는가**(1차 · 접힘 밖)
② 그 안에 「예상 마진 N%」와 **전제 두 줄** 이 같이 있는가
③ 그 상자가 **판매 판단과 섞여 보이지 않는가**(다른 상자로 읽히는가)
④ 「근거 N곳」이 적혀 있는가
🔴 FAIL 기준 — 그 상자가 **추천/비추천 같은 말** 을 하거나, 금액(₩)을 **또** 적거나,
   판매 판단 문구와 **한 상자로** 보이면 FAIL 이다.
🟢 「국내 EXACT 가 없다」는 **여전히 사실** 이고 이 WU 는 그것을 바꾸지 않았다 —
   바뀐 것은 **그 상태에서도 수익성 비율을 말한다** 는 것 하나다.
```

### 🟢🟢 **0-WF. workflow 단계 메시지 — «런타임» 검증 완료**(`a19c7db6` · 운영 코드 **0**)

🔴🔴 **CPO 지적이 맞았고 그대로 받아들였다** — M14 는 **소스 앵커** 였고 그것을 workflow
**런타임 출력** PASS 로 확대 해석할 수 없다. 🔴 원인: 그 하니스가 `WorkflowPanel` 을
**마운트하지 않았다.**

```
🟢 연결한 경로(운영과 같은 모양 · `CommerceWorkspace:785·3565`)
   Panel `onMarketSignalChange` → `marketSignal` state → `resolveWorkflow({market})`
   → `step.summary` 「분석 완료 · {verdictLabel}」 → **`WorkflowPanel`**(화면 최상단)

🔴🔴 그 과정에서 **하니스의 거짓 fixture 를 지웠다** — `resolveWorkflow` 에
   `verdictLabel: "조건부 판매"` 를 **손으로 적어** 두고 있었다. 그것이 이 하니스를
   운영과 갈라 놓아 **「문구가 바뀌었는지」를 구조적으로 측정 불가** 하게 만들고 있었다.
   🟢 이제 **패널이 보고한 값** 을 그대로 넘긴다.

🔵 런타임 단언 넷 — 🔴 **기대값을 resolver 에서 가져오지 않았다**(CPO 금지 · 글자로 적었다)
   MARKET_OPPORTUNITY → 「국내 판매 사례 확인 필요」
   REVIEW_PRICE       → 「판매가격 조정 필요」
   NEEDS_INFO         → 「원가 정보 필요」
   HOLD               → 「판매 비추천」
   🔴 그리고 각 상태에서 **「조건부 판매」가 남아 있지 않은 것** 도 같이 단언한다

🟢🟢 **M15 가 2 → 5 FAIL 로 강화됐다**(런타임 4 + 소스 1) — 직전에는 **소스 1 뿐** 이었다.
   ⟹ CPO 가 지적한 구멍이 닫혔다.
🔵 블록 순서 기대값이 **WORKFLOW → SUMMARY → CONCLUSION → GRID** 로 늘었다 —
   WU-140-R1 의 「결론은 `WorkflowPanel` **보다 뒤**」 계약과 **일치** 한다.
```

🟢 하니스 **34** · 조사 **6** · 회귀 **833 files / 10,625 passed · 0 failed** ·
typecheck **0** · build **exit 0** · 배포 **Ready**(Commit 대조 일치).

### 🟢🟢 **0-IMPL. SELLER-UX-IMPLEMENTATION-1 — 구현 완료**(`9a232c52`)

🔵 운영 **5 파일** · 계약 **4 파일**. 🔴 **표시 전용 — 내부 변경 0**(동결축 전수 준수:
`SELLER_FACING_MAP` · 내부 verdict 의미 · `READY` 조건 · 국내 EXACT 자격 · `PRESUMED_SAME` ·
matcher/threshold/GT · CASE A/B/C/D · 가격 계산 · A/B 표시 계약 · 후보 저장 · 등록 payload).

```
🔴🔴 ① **다섯 번째 consumer 가 resolver 를 «우회» 하고 있었다**(조사가 찾은 자리)
   `Panel` 의 `marketSignal.verdictLabel` 이 `FINAL_VERDICT_COPY` 를 **직접** 읽고,
   그 값이 `workflow.ts:494·506` → **단계 메시지**(「분석 완료 · …」)가 된다.
   ⟹ 요약·ActionCenter 가 「원가 정보 필요」라 해도 **그 줄만 「조건부 판매」** 로 남았다
   🔴 **CEO 가 「문구가 그대로다」라고 본 이유 중 하나** 다 ⟹ 🟢 공통 owner 하나로 돌렸다
🟢 ② 세 verdict 분리 + **다음 행동**
   MARKET_OPPORTUNITY → 「국내 판매 사례 확인 필요」 / 「국내 시장가격을 직접 확인하세요」
   REVIEW_PRICE       → 「판매가격 조정 필요」      / 「판매가격을 조정하세요」
   NEEDS_INFO         → 「원가 정보 필요」          / 「상품 원가와 비용을 입력하세요」
   🔴 `READY`·`HOLD` 는 **결론** 이라 행동 지시를 넣지 않았다 · tone 전부 `CAUTION` 유지
   🟢 ActionCenter 의 늘 같던 안내문이 **판정이 요구하는 행동** 을 말한다
🟢 ③ 가격 근거 모순 해소 — 「확인되지 않아…」를 **B 도 없고 rows 가격도 없을 때만** 세운다
   🔴 POST 를 GET 집계 owner 로 **승격하지 않았다**(표시 게이트용 불리언 하나)
🟢 ④ 분모 설명을 1차에서 내렸다 — 「▸ 왜 없나요?」 접힘으로 **이동**(삭제 0)
```

🔵🔵 **전후 실측(같은 하니스·같은 fixture)**
```
결론 영역 1차        393 → **245자**  (−38%)
화면 전체 1차        598 → **448자**  (−25%)
후보 있을 때 결론 1차 235 → **182자**  (−23%) · 🟢 모순 문장 **소멸** · 가격 근거는 **남음**
판정 문구           「조건부 판매」 → **「판매가격 조정 필요」**(REVIEW_PRICE fixture)
ActionCenter        「🇰🇷 … 근거 보기 →」 → **「판매가격을 조정하세요」**
```

🔴 **갱신한 기존 계약 둘** — `mi-review-match ①-e`(「나머지 셋은 기존 문구 그대로」가 바로
CEO FAIL 의 원인이라 **반대 방향으로 뒤집었다**) · `core-ux-rebuild UXR-O-1`(`market-price-basis`
를 엄격 전순서 목록에서 뺐다 — ③ 승인으로 **조건부로 서므로** 목록에 두면 정상이 FAIL 한다).

🔴 **내가 만든 거짓 fixture 를 ③ 분리가 드러냈다** — `NOT_RECOMMENDED + REVIEW_PRICE` 는
`SELLER_FACING_MAP[REVIEW_PRICE] = CONDITIONAL` 이라 **서버가 만들 수 없는 조합** 이다
(`NOT_RECOMMENDED` 의 유일한 출처는 `HOLD`). 🟢 `HOLD` 로 고치고 **「분리는 CONDITIONAL
코드에만」** 불변식을 계약으로 박았다 — 안 박으면 tone 이 덮여 **비추천 CTA 게이트가 조용히 죽는다**.

🔴 **내 테스트의 동어반복도 잡았다** — 상태별 루프가 기대값을 **같은 resolver** 에서 읽어
M10(분리 되돌리기)이 **2 FAIL 만** 났다. 🟢 확정 어휘를 **글자로** 단언해 **5 FAIL** 로 강화했다.

🟢 **검증** — 하니스 **30** · 조사 **6** · 음성대조 **M10 5F · M11 4F · M12 1F · M13 1F ·
M14 1F**(🔴 M14 는 **소스 축만** 잡았다 — 단계 메시지는 이 하니스가 마운트하지 않는다)
→ 전부 **바이트 복구 · 흔적 0** · 회귀 **833 files / 10,621 passed · 0 failed** ·
typecheck **0** · build **exit 0** · 배포 **Ready**(Commit 대조 일치).

🟡 **CEO Action — 실화면 1회 · 질문 셋**
```
① 판매 판단이 **상품 상태에 맞는 말** 을 하는가(「조건부 판매」 대신 「원가 정보 필요」 등)
② 그 옆/아래에 **다음에 할 일** 이 적혀 있는가(ActionCenter)
③ 결론 영역이 **짧아졌고** 「없습니다」가 **여러 번 반복되지 않는가**
🔴 정상인데 FAIL 로 보이기 쉬운 것 — ⒜ 「판매 추천」이 안 나오는 것은 **국내 EXACT 0**
   때문이고 **동결축** 이다(이번 범위 밖) ⒝ 「왜 없나요?」가 접혀 있는 것이 **의도** 다
```

### 🔴 [낡음] 현재 좌표 (2026-11-09) — UI 개선 완료 판정 «취소» · 원인 조사 완료

```
Production   **3c7fa173** · (운영 코드는 `40bb52c7` 그대로 · 이번 커밋은 조사 산출만)
Git          origin/main 0/0 · 미커밋 **39건 보존**
🔴 CPO 판정  **Production UI FAIL**(2026-11-09) — 이전 「검수 대기」는 **취소** 됐다
             사유: 기존과 달라진 게 없고 · 불필요한 정보가 여전히 많고 · 계속 「조건부 판매」
🔴 그리고    **「Render 기준선 PASS」·「배포 PASS」를 셀러 화면 개선으로 읽지 않는다**(CPO 명시)
직전 작업     🟢 **SELLER-UX-GAP-INVESTIGATION-1 완료**(조사 전용 · 운영 코드 **0**)
             전문 `docs/SELLER-UX-GAP-INVESTIGATION-1.md`(8절) · 🔴 **재조사 금지**
다음          🟡 **CPO 가 제품 정책 + 목표 화면을 먼저 확정** 한다 → 그 뒤 구현
             🔴 CTO 는 그때까지 코드를 만지지 않는다
```

### 🔴🔴 **0-GAP. 조사 결론 — 둘 다 «표시» 문제가 아니다**(재조사 금지)

```
① 복잡함  화면이 복잡한 것은 데이터가 «많아서» 가 아니다 —
          **「데이터가 없다」를 1차에서 여섯 번** 말한다.
          실측 후보 0건 → 결론 1차 **393자** / 후보 3건 → **235자**(더 짧다)
          1차 598자 중 **393자(66%)를 결론 영역 하나** 가 소유 · testid 24 중 22가 그 파일
          🔴 국내/해외 **분모 설명 두 줄은 글자가 완전히 같고** 둘이 90자(1차의 23%)
          🟢 상단 요약은 **이미 79자** 다 — 요약이 길어서 복잡한 것이 아니다
② 조건부  **판정 구조** 다. `SELLER_FACING_MAP` 이 6코드 → 3코드로 압축하고
          **REVIEW_PRICE · MARKET_OPPORTUNITY · NEEDS_INFO 셋이 전부 「조건부 판매」** 다
          (`MI-REVIEW-MATCH-DISPLAY-1` 은 그중 **REVIEW_MATCH 하나만** 갈랐다)
          🔴 「판매 추천」은 `READY` 하나이고 READY 는 **두 경로 모두**
             `domesticBasis === "EXACT"` 를 요구한다 ⟹ 국내 EXACT 가 **0**(WU-138 동결축)
             이므로 **구조적으로 불가능** 하다
          🔴 셋은 **요구 행동이 서로 다르다**(시세 직접 확인 / 가격 조정 / 원가 입력)
             ⟹ 「다음에 무엇을 하면 되는가」가 **답되지 않는다**
```

🔴🔴 **CPO 판정 필요 2건**(CTO 가 고치지 않았다)
```
⒜ **1차 모순** — 「국내 시장가격이 확인되지 않아…」와 「🇰🇷 국내 동일상품 확인 가격
   KRW 88,000」이 **같은 1차에 동시에** 선다. 🔴 **`40bb52c7`(직전 내 작업)이 만들었다** —
   앞 문장은 B(서버 `domesticCompetition`), 뒤 문장은 `buildPriceGuide(POST transient rows)`
   를 본다. 🟡 최소안 = 그 문장을 **B 도 null 이고 rows 도 빌 때만** 세운다(집계 변경 0)
⒝ **라벨 분리** — 「조건부 판매」가 요구 행동이 다른 **셋** 을 덮는다 ⟹ 정책 결정
```

🔴 **계약 ↔ 전략 충돌 일곱** 은 그 문서 §5 에 있다. 그중 셋(`SELLER_FACING_MAP` 압축 ·
READY 의 EXACT 요구 · 국내 EXACT 0)은 **CPO/CEO 정책** 이고 국내 EXACT 는 **동결축** 이다.
🔴 **측정불가** — 운영 representative 분포는 **저장되지 않는 계산값** 이라 재측정 안 했다
(우선순위 **6 「판정 분포 측정 WU」** 의 일 · WU-021 의 2026-10-13 값을 현재로 쓰지 않는다).

### 🟡 [낡음] 현재 좌표 (2026-11-08 갱신 ③) — 결론 영역이 «근거의 자리» 가 됐다

```
Production   **40bb52c7** · Ready   (빌드 로그 Commit: 40bb52c = HEAD · HTTP 200)
Git          origin/main 0/0 · 미커밋 **39건 보존**(START-HERE 포함 · 일괄 staging 안 했다)
직전 작업     🟢🟢 **MI-PRICE-BASIS-DISPLAY-1 + ⒝ CLOSED**(CPO 검수 통과 · 아래 §0-BASIS)
CTO 할 일     🔴 **없다** — 코드/기능/계약을 만지지 않는다
다음 작업     🟡 **CEO Production 실화면 검수 1회**(아래 §0-CEO 세 질문) →
             UI PASS 확정 → 🔵 우선순위 **5 조사 성능 / 6 판정 분포**(CPO 지정)
```

### 🔴🔴🔴 **0-FREEZE. A/B 가격 표시는 «동결» 됐다 — 다시 조사하지 않는다**(CPO 확정 2026-11-08)

```
🔴🔴 **CPO 최종 결정 — B 시장가격 «금액» 은 노출하지 않는다.** 계약 셋을 **유지** 한다:
   `UX-04-c` · `core-next-step4 B-6` · `core-next-step4 C-4`
🔴 사유(CPO 문장) — 「A 는 셀러가 **실제로 설정할** 권장 판매가격이고 B 는 **관찰된 참고
   근거** 다. 첫 화면에서 두 금액을 나란히 보여주면 셀러에게 **다시 판매가격 선택 부담** 을
   줄 수 있다.」 ⟹ 그 셋은 그 위험을 막기 위해 확정된 계약이다.

확정된 표시 정책
   A — 권장 판매가격        금액 표시 **+** 설정 CTA
   B — 국내 시장 참고가격    **근거 라벨 + 목표마진 판단**(금액 없음)
   상세 근거               기존 계약대로 **B 금액 비노출**

🔴🔴 **다음 작업에서 A/B 가격 «산출» 이나 «표시 계약» 을 다시 조사·재설계하지 않는다**
   (CPO 명시 동결). 🔴 재검토는 **별도 UX 변경 제안 + CEO 승인** 이 있을 때만이다.
🔴 그러므로 §0-BASIS 의 「🟡 CPO 판정 1건 대기」는 **닫혔다** — 그 블록은 **근거 기록** 이다.
```

### 🟡 **0-CEO. CEO Action — 실화면 1회 · 질문은 «셋» 이다**(CPO 지정)

```
어디     Production(`40bb52c7` 배포본) → 상품 하나를 열어 **상품정보 탭** 의
         「📊 가격 분석」 영역과 그 **위** 의 상품 판단 요약 · **오른쪽** Action Center
무엇     ① 🟢 **상단 요약과 Action Center 에 판매 판정이 남아 있는가?**
         ② 🟢 **결론 영역은 판정을 반복하지 않고 «가격 근거» 를 보여주는가?**
         ③ 🟢 **CASE D(국내 시장가격 미확인)에서 그 영역이 비어 있지 않고
              「판단할 수 없습니다」를 설명하는가?**
🔴 정상인데 FAIL 로 보이기 쉬운 것 둘 —
   ⒜ 결론 영역에 「판매 추천/비추천」이 **없는 것이 이번 변경의 목적** 이다(중복 제거)
   ⒝ 「국내 시장 참고가격 **기준**」 옆에 **금액이 없는 것도 정상** 이다(위 §0-FREEZE)
🔴 CTO 는 이 화면을 볼 수 없다 — **UI PASS 는 CEO 확인으로만** 닫힌다.
```

### 🟢🟢 **0-BASIS. MI-PRICE-BASIS-DISPLAY-1 + ⒝ — CLOSED**(`40bb52c7`)

🔵 운영 **2 파일** · 계약 **3 파일**. 🔴 집계·판정·산출·등록 **전부 0.**

```
🟢 ⒝ 판정 중복 제거 — 표현 위치가 **셋 → 둘** 이 됐다
   요약 🟢 유지 · Action Center 🟢 유지 · **결론 영역 🔴 제거**
   🔴 **정책이 폐기된 게 아니다** — 1차 전체 순서(판단 → 권장가 A → 근거)는 **그대로** 다
      (판단은 결론 영역 **위** 의 요약 블록이 말한다)
   🟢 `sellVerdictCopy` prop 은 **살아 있다** — ③ 비추천 CTA 게이트가 그 값을 쓴다
🟢 그 자리에 **가격 전제 한 줄** — 「국내 시장 참고가격 기준 · 목표마진 달성 가능/어려움」
   🔴 **새 판정 owner 0** — A 가 목표마진 반영가이므로 `B < A` = 미달이 **산술적으로** 참
   🟢 상세에는 A/B 전제를 글로 적었다(A = 원가+목표마진 · B = 관측값)
```

🔴🔴 **구현 중 내가 만든 결함을 계약이 잡았다 — 기록한다**
```
1차 구현은 `marketPriceKrw == null` 이면 그 줄을 **만들지 않았다.** 그런데 판정 머리말을
뺀 자리가 **바로 거기** 라서 **B 가 없는 CASE D(가장 흔한 상태)에서 결론 영역 첫 줄이
통째로 비었다.** 🟢 계약 둘이 FAIL 로 잡았고, CPO 판단 원칙 ⒟(데이터 없으면 UNKNOWN)에
따라 「국내 시장가격이 확인되지 않아 목표마진 달성 여부를 판단할 수 없습니다」로 고쳤다.
🔴 「달성 가능」으로도 「어렵다」로도 적지 않는다. ⟹ 교훈: **판정을 빼면 그 자리를 채운다**
   (「뺐다」와 「빈 자리를 뒀다」는 다른 것이다 · `wu-058` 의 번호 교훈과 같은 계열).
```

🟡🟡 **CPO 판정 1건 — B 의 «금액» 을 열 것인가**
```
🔴 CPO 예시는 B 금액(₩88,000)을 포함했는데 **계약 셋이 그것을 막는다**:
   `UX-04-c`(1차 ₩ 는 A 줄 하나뿐) · `core-next-step4 B-6`(시장 금액에 ₩ 없음) ·
   `core-next-step4 C-4`(상세에서도 금액은 A 자리 하나)
🔴 셋 다 **CPO 확정 WU 둘** 에서 나왔고 사유가 적혀 있다 — 「둘을 나란히 두면 셀러가
   **어느 쪽에 팔아야 하나** 를 다시 고른다」(CPO FAIL 조건).
⟹ 🔴 **CTO 가 임의로 열지 않았다**(§4-B D). 현재는 **라벨 + 판단** 만 있고 금액은 없다.
🟡 열려면 그 계약 셋을 **같이 개정** 해야 한다 ⟹ CPO 결정.
```

🟢 **갱신한 기존 계약 다섯**(전부 ⒝ 승인 범위 · 🔴 항목 수와 엄격한 전순서는 **불변**)
```
UX-01-a   순서 목록의 `market-sell-verdict` → **`market-price-basis`**
UX-01-b   🟢 **양방향 강화** — 「이 영역에 판정이 없다」 + 「그 자리에 근거가 선다」
          + 「`sellVerdictCopy` prop 은 살아 있다」(게이트가 죽지 않았다)
UX-01-d   1차 목록의 판정 머리말 → **가격 근거 라벨**(항목 수 넷 그대로)
UX-02-a   🟢 **owner 축으로 옮겼다** — 화면 수를 세는 대신 ⒜ resolver 호출 **둘** 이상
          ⒝ 이 영역에 문구 **사본 0** 을 본다 ⟹ **일관성 계약은 유지된다**(CPO 명시)
UXR-O-1   순서 목록 같은 교체(항목 여덟 그대로)
```

🟢 **검증** — 하니스 **22 passed** · 음성대조 **M8(가격 근거 제거) 6 FAIL · M9(판정줄
되살리기) 2 FAIL** → 전부 **바이트 복구 · 흔적 0** · 회귀 **832 files / 10,607 passed ·
0 failed** · typecheck **0** · build **exit 0** · 배포 **Ready**(Commit 대조 일치).
🔴 **내 단언이 틀리고 코드가 맞은 것 하나** — 판단 문구를 정규식 `/목표마진 (…)/` 으로
단언했는데 실제는 「목표마진**을** 달성할 수 있습니다」라 **조사** 때문에 FAIL 했다
⟹ 문구를 **owner 에서 읽도록** 고쳤다(이 트랙 함정 ⑥의 7번째).

### 🟢🟢 **0-UX2. MI-INVESTIGATION-STATE-UX-2 — ①③④ 구현 · ② 보류**(`deec1d41`)

🔵 운영 **5 파일**(배선 3 + 문구 owner 2) · 테스트 2. 🔴 **집계·판정·산출 변경 0.**

```
🟢 ④ 조사 상태 **넷으로 갈랐다** — 조사 중 / 재조회 중 / 실패 / 미조회
   🔴 전까지 결론 영역은 `rows`(결과)만 받아 **진행과 부재를 구별할 수 없었다** ⟹
      자동 1회차가 **돌고 있는 동안에도** 「후보 조회 결과가 아직 없습니다」를 말했다
   🟢 **새 계산 0** — 패널이 이미 들고 있는 `autoChecking`·`loading`·`data === null`
      (= 기존 `loadFailed` 술어 **그대로**)에서 파생해 칸 하나로 올려보낸다
   🔴 순서가 정책이다 — **진행 중이면 실패로 적지 않는다**(아직 모른다)
   🔴 블록의 **렌더 조건은 안 바꿨다**(`canRecheck && !checkRan`) — R2 STEP 4 가 CPO 결정이다
🟢 ③ 비추천 CTA — `tone === "STOP"` 이면 「이 가격으로 설정」을 **내리고 이유를 말한다**
   🔴 기존 두 조건(핸들러 없음 · A 없음)은 **불변** · **세 번째 조건만** 더했다
   🟢 그래서 기존 계약(기본 fixture = `CONDITIONAL`)이 전부 그대로 통과한다
   🔴 **편집 길은 남는다** — A 숫자 · ⓘ · 「가격 수정 →」 전부 유지(CPO 「삭제 금지」)
🟢 ① 1차 문장이 **세는 기준** 을 말한다 — 「이번 조사에서 수집한 후보 중에는 …
   요약의 「비교 판매처」와 세는 기준이 다릅니다」 ⟹ 집계 변경 **0**(POST 승격 0 · GET owner 유지)
   🔴 설명문 **줄을 늘리지 않았다**(`UX-06-a` 1줄 · `UX-06-b` 1차 25%)
```

🟡🟡 **CPO 판정 1건 — ② 판정 중복 제거는 «구현하지 않았다»**
```
지시   「결론 영역: 판정 반복 대신 국내외 가격 근거」(= 결론에서 판정 줄 제거)
🔴 충돌  `CORE-UX-SELLER-01` 이 **CPO 확정(2026-10-26)** 으로 1차 순서를 못박았다:
        「① 판매판단 → ② 권장가 A + [이 가격으로 설정] → ③ 근거 → ④ ⓘ」
        그리고 **2026-11-02 「FINAL UX REBUILD」** 가 그 순서를 한 번 더 확정했다
🔴 깨지는 계약 **여섯** — `UX-01-a`(엄격 전순서) · `UX-01-b`(판단이 근거보다 먼저) ·
   `UX-01-d`(다섯이 1차) · `UX-02-a`(세 화면이 같은 글자) · `UX-02-b` · `UX-02-e`
🔴 그리고 ActionCenter 의 판정 줄은 **P-32**(판매판정을 등록 준비와 나란히)에 걸린다
⟹ 🔴 §4-B D 대로 **임의 구현하지 않고** 분석만 올렸다. 🟢 현재 상태를 계약으로 고정했다 —
   CPO 가 승인하면 그 단언이 **FAIL 로 뒤집히고 그것이 변경의 증거** 다
🟡 CPO 가 고를 것 — ⒜ ② 를 승인하고 CORE-UX-SELLER-01 을 **개정** 한다
   ⒝ 판정은 요약·ActionCenter 둘만 두고 결론에서만 뺀다(계약 여섯 중 셋만 갱신)
   ⒞ 현상 유지(중복 셋 · 단 같은 resolver 라 모순은 없다)
```

🔴 **내 범위 초과를 하나 되돌렸다** — `MARKET_EMPTY_NO_CANDIDATE` 도 같이 고쳤다가
`wu-140 B-1` · `wu-145 D-3` 이 리터럴 「찾지 못했습니다」로 **FAIL** 했다. 🟢 그 상수는
**접힘 안** 이고 ① 의 모순은 **1차 문장** 에 있었다 ⟹ **원문 복구**(계약 수정 **0**).

🟢 **검증** — 하니스 **21 passed**(기준선 12 + 신규 9) · 음성대조 **M5(4분기 되돌리기) 2 FAIL ·
M6(STOP 게이트 제거) 1 FAIL · M7(Workspace 배선 제거) 1 FAIL** → 전부 **바이트 복구 · 흔적 0** ·
회귀 **832 files / 10,606 passed · 0 failed** · typecheck **0** · build **exit 0**.
🔴🔴 **M7 이 중요하다** — 배선을 끊어도 **행동 계약 20개가 전부 통과** 했고 **소스 앵커만**
잡았다(WU-110 교훈의 반복) ⟹ 하니스는 `CommerceWorkspace` 를 마운트하지 않으므로
**다섯 자리**(타입 · useMemo · deps · Workspace · 영역 prop)는 **소스 축으로** 지킨다.

### 🟢🟢 **0-HARNESS. SELLER-SURFACE-RENDER-HARNESS-1 — CLOSED**(운영 코드 **0**)

🔵 산출 **2 파일**(둘 다 테스트) · 🔴 **운영 코드·API·DB·MI·가격·등록 변경 0** · 배포 영향 0.
```
apps/admin/src/app/pipeline/commerce/__tests__/seller-surface-composition.ts        (조립)
apps/admin/src/app/pipeline/commerce/__tests__/seller-surface-render-harness-1.test.ts (기준선)
```

🔴🔴 **먼저 — 「선례를 제자리에서 넓힌다」를 «하지 않았고» 그 이유가 중요하다**
```
지시   `product-tab-composition.ts` 를 셀러 표면 전체로 넓힌다
🔴 실측 그 파일의 `regionsOf(html)` 이 `const [mi, stage, aside] = root.children` —
       **위치로 분해** 한다. 격자 밖 두 블록을 그 트리 앞에 더하면 `mi` 가 요약을,
       `stage` 가 MI 를 가리켜 **그 함수를 쓰는 테스트 15개가 조용히 다른 영역을 단언** 한다
🟢 그래서 **조립만 새 파일** 이고 fixture·규약·읽기도구는 그 파일에서 **import** 한다
   (`makeProduct` · `PROFIT` · `RATES` · `ROUNDING_UNIT` · `productionData` · `withDomesticComparable`)
   ⟹ 선례 트리는 **한 글자도 바뀌지 않았다**(회귀 0). 「맨바닥 금지」는 지켰다
```

🟢🟢 **이 하니스가 선례와 다른 단 둘** — 이것이 WU 의 핵심이다
```
① 패널을 **outer** 로 마운트한다(`DomesticPriceIntelligencePanel`)
   선례는 `MiPanelView`(inner)라 `presentation="HIDDEN"` 게이트를 **건너뛴다**
🟢 운영에서 `HIDDEN` 은 **훅을 전부 돌린 뒤** `return null`(패널 :2843) ⟹ 콜백은 발화한다
   ⟹ 🟢 **「패널은 화면에 없는데 격자 밖 블록이 그 공급으로 찬다」를 처음으로 재현했다**
② 격자 **밖** 두 블록이 있다 — 요약 슬롯 · 결론 영역(= 셀러가 보는 전부)
```

🔵🔵 **기준선 덤프(5상태 · 관측) — 개선 뒤 «같은 하니스·같은 fixture» 로 전후를 비교한다**
```
상태      요약 1차 노출(발췌)                              결론 1차 노출(발췌)
CASE D    조건부 판매 · ₩115,200 추천 판매가격             판매 판단 🟡 조건부 판매 · 🇰🇷 0곳 · 🌎 0곳
REVIEW_   **동일상품 확인 필요** · ₩115,200                판매 판단 🟡 **동일상품 확인 필요**
 MATCH
CASE A    판매 추천 · ₩115,200 · 🟢 동일상품 비교 3곳      판매 판단 🟢 판매 추천 · 🇰🇷 **0곳**
CASE B    **판매 비추천** · ₩115,200                      판매 판단 🔴 **판매 비추천**
로딩      조건부 판매 · ₩115,200                          (같음)
🟢 블록 순서 **5상태 전부 `SUMMARY → CONCLUSION → GRID`** · 🟢 「Market Intelligence」 **0건**
```

🔴🔴🔴 **기준선이 드러낸 관측 넷 — 🔴 이번에 «고치지 않았다»(개선 ②③④ 범위 · CPO 지정 대기)**
```
⒜ 🔴🔴 **CASE A 에서 두 블록이 «다른 숫자» 를 말한다** — 요약은 「🟢 동일상품 · 비교 판매처
   **3곳**」, 바로 아래 결론 영역은 「🇰🇷 국내 동일상품 확인 **0곳**」.
   🟢 원인은 **집계 owner 가 둘** 이다 — 요약은 서버 `domesticMarketSplit`,
      결론은 `marketComparison.rows`(= POST `/check` transient). GET 은 transient 를 안 싣는다
   🔴 이것이 개선 ②의 실체다(「조사중 ↔ 가격없음 ↔ 실패」를 가르는 일과 같은 뿌리)
⒝ 🔴 **판정이 1차 화면에 «세 번» 나온다** — 요약 헤드라인 · 결론 영역 · ActionCenter.
   🟢 세 곳이 **같은 resolver** 를 쓰므로 «모순» 은 아니다(M3 가 그것을 잠근다)
⒞ 🔴 **「판매 비추천」인데 「이 가격으로 설정」 버튼이 선다**(CASE B) — 권장가 A 는 원가 기반이라
   판정과 무관하다. 🟡 의도인지 아닌지는 **CPO 판단** 이고 CTO 가 고르지 않았다
⒟ 🔴 결론 영역이 5상태 전부에서 「이 화면에는 후보 조회 결과가 아직 없습니다 —
   『🔄 다시 분석』을 누르면 가져옵니다」를 말한다(`rows = null`) ⟹ 개선 ②의 그 문구다
```

🔴 **내 단언이 틀리고 코드가 맞은 것 둘 — 그대로 적는다**(이 트랙 함정 ⑥의 5·6번째)
```
① 「응답 실패면 ₩115,200 이 서지 않아야 한다」 → **FAIL**. 🔴 **A 는 원가 기반** 이고
   (`resolveListingPrice(product …)`) MI 응답과 무관하다 ⟹ 🟢 선 것이 **설계대로** 다
   (메모 `recommended-price-is-cost-based-a-not-market-b`) ⟹ 단언을 **「A 는 선다 ·
   시장 숫자는 0곳」** 으로 뒤집었다
② 1차에 ActionCenter 가 「⏳ 시장 분석 중」이라 **「요약과 ActionCenter 가 어긋난다」로 적을
   뻔했다** → 🔴 **하니스 flush 부족** 이었다(패널이 GET → 파생 → 보고로 사이클을 여럿 돈다).
   🟢 flush 5회로 고치니 둘이 **같은 판정** 을 말한다 ⟹ **거짓 발견이 될 자리였다**
🔴 그리고 선택자도 틀렸다 — `.grid` 가 결론 영역 **안쪽** 격자를 먼저 잡았다 ⟹ **식별자** 로 바꿨다
🟢 typecheck 가 `Record<string, unknown>` 캐스트 2건을 **TS2352 로 잡았다** ⟹ 칸을 타입에서 읽는다
```

🟢 **검증** — 하니스 **12 passed** · 음성대조 **M1(공급 배선 제거) 2 FAIL · M2(HIDDEN→FULL) 1 FAIL ·
M3(resolver 공유 끊기) 1 FAIL · M4(블록 순서 뒤집기) 1 FAIL** → 전부 **바이트 복구 · 흔적 0** ·
회귀 **832 files / 10,597 passed · 0 failed** · typecheck **0**(🔴 「baseline 10」은 낡았다) · build **exit 0**.

🔴 **「Production UI PASS」로 적지 않는다** — 실제 따져 화면은 CTO 가 볼 수 없다. 이것은
**마운트 DOM** 축이고 최종 확인은 CEO 1회다(헌장 §6).

🔴🔴🔴 **먼저 읽는다 — 왜 배포를 다섯 번 했는데 CEO 화면이 그대로였나**
```
증명의 축을 **바꿔치기** 했다:
  「소스에 그 식이 있다」          → 코드 연결만 증명
  「컴포넌트를 따로 띄우니 나온다」  → 그 컴포넌트의 독립 동작만 증명
  ⟹ 🔴 둘 다 **「셀러 화면이 그렇게 보인다」를 증명하지 않는다**
🔴 이 저장소에 **`CommerceWorkspace` 를 마운트하는 하니스가 하나도 없다**(실측):
   `core-2ao-r1-screen-dump`(이름이 「화면 실측」) → **MarketPriceComparison 하나**
   `core-e2e-close-01-seller-surface`(이름이 「셀러 표면」) → **GeminiTransientCandidates 하나**
   `seller-candidate-cards-1` · `seller-judgement-summary-2` · `mi-review-match-display-1`
   ⟹ 전부 **컴포넌트 단독 + 소스 앵커**
🔴 그리고 `MiPanelView` 는 운영에서 **마운트되지 않는다**(`presentation="HIDDEN"`) —
   그 안을 고치고 「개선했다」고 적으면 **화면은 0 이다**
```

### 🔵 다음 세션 1번 작업 — SELLER-SURFACE-RENDER-HARNESS-1

```
🟢 **맨바닥에서 만들지 않는다** — 선례가 이미 있다:
   `apps/admin/src/app/pipeline/commerce/__tests__/product-tab-composition.ts`
   그 파일 머리 주석이 **이번과 똑같은 실패 셋** 과 해법을 적어 뒀다 —
   「`CommerceWorkspace` 가 실제로 조립하는 그 트리를 **같은 순서·같은 컴포넌트·같은 prop** 으로
     다시 조립한다」 · fixture 규약 「숫자를 지어내지 않는다 · 수익성은 제품 함수가 낸다」
🔵 할 일 = 그 하니스를 **셀러 표면 전체** 로 넓힌다(격자 밖 요약 · 결론 영역 · ActionCenter)

덤프할 것 ① 요약 블록이 실제로 서는가 ② 판매 판단 **문구** ③ `representativeVerdict.code` **실제 값**
         ④ 추천 판매가격 ⑤ 국내외 가격 분석 ⑥ 후보 검토·가격 설정 영역
🔴 안전장치(CPO 명시)
   ⚠️ **보이는 요소만** 센다 — 닫힌 `<details>` 의 자식도 **DOM 에는 있다**
      (문자열 존재를 「표시 성공」으로 세면 이번 실패가 그대로 재발한다)
   ⚠️ 요약 ↔ ActionCenter 가 **같은 판정** 인지 대조
   ⚠️ 로딩/무데이터 상태를 **따로** 검증
   ⚠️ **REVIEW_MATCH 가 아니면 resolver 가 발화하지 않는다** 는 것도 단언
🔴 함정
   · `.test.tsx` 는 vitest 가 **수집하지 않는다** → `.test.ts` + `createElement`
   · `globalThis.IS_REACT_ACT_ENVIRONMENT = true` 필요
   · 패널이 `HIDDEN` 이라 데이터가 **콜백으로** 흐른다 ⟹ 하니스가 그 콜백을 **실제로 돌려야** 화면이 찬다
     (`onMarketComparisonChange` · `onJudgementSummaryChange` · `onSellerVerdictChange` ·
      `onRepresentativeVerdictChange`)
🔵 끝내는 법 — **「전」 덤프를 기준선으로 커밋** 하고, 그 뒤에야 ②③④⑤ 에 들어간다.
   개선 뒤 **같은 하니스·같은 fixture** 로 다시 떠서 **전후 차이** 를 보고한다.
```

### 🔴 그 하니스 «뒤» 작업 순서(CPO 확정 · 전부 미착수)

```
② 조사 중 가격 표시 문구   POST=transient / GET=집계 owner · 🔴 POST 승격은 범위 밖
                          조사중 ↔ 가격없음 ↔ 실패를 **갈라서** 말한다
③ A/B 가격 전제 표시       추천가 A(`recommendedPriceKrw`) ↔ 시장가 B(recommendation) **의미 분리**
④ STEP C 화면 재배치       가격 분석 **4필드**(사이트 · 링크 · 동일/유사 · 가격) ·
                          🔴 `CandidateSelect`·`CandidateNoteChoices`·`candidate_reviews` **보존**
                          좌표 `MarketColumn:1909` → `mi-candidate-row:2099`
⑤ 직렬 처리 성능           `run-domestic-price-check.ts` 에 `Promise.all` **0건**(전 구간 직렬)
                          🔴 외부 rate-limit·차단 축 · 무제한 동시요청 금지
⑥ 판정 분포 측정 WU        🔴 `marketCase` 는 **저장되지 않는 계산값** · `pg` 미설치(prisma 전용)
```

### 🟢 이번 세션에 배포된 것(재구현 금지)

```
6140b237  상품 판단 요약을 격자 밖 최상단에 **처음 연결**(그 전엔 죽은 렌더였다)
217c4665  소싱 후보 카드 셀러 화면 제거(컴포넌트·데이터·검토 기능 **보존**)
2cf58932  요약 개편 + 🔴 **가격 owner 정정** — `recommendedPriceKrw`(= 판매 가격 설정과 같은 변수)
d0792f10  **MI-SELLER-POLICY-A** — CASE B(목표마진 미달) → **판매 비추천**(CEO 승인 정책 변경)
527c5495  **MI-REVIEW-MATCH-DISPLAY-1** — REVIEW_MATCH → **「동일상품 확인 필요」**(표시 전용 resolver)
🔴 다섯 다 **코드/테스트/배포 PASS** 이고 **Production UI 는 미확인** 이다
```

### 🔴 영구 금지 / 동결 (CEO 승인 없이 변경 0)

```
matcher · threshold · GT 및 평가 분모 · Identity/Probe 축 · 가격 산출 공식 ·
국내외 동일상품 판별 기준 · **PRESUMED_SAME 의 EXACT 승격**(WU-066 precision 91.7→55.6% 폐기) ·
출처 일곱 축 · 후보 검토 저장 구조 · 커머스 등록 payload ·
🔴🔴 **A/B 가격 표시 계약**(CPO 동결 2026-11-08 · §0-FREEZE) — `UX-04-c` ·
`core-next-step4 B-6` · `C-4` 셋을 유지한다. **B 금액 노출은 별도 UX 제안 + CEO 승인** 사안이고
**다시 조사·재설계하지 않는다**
🔴 기존 미커밋 **39건** 을 수정·삭제·일괄 staging 하지 않는다(`git reset --hard`/`clean` 금지)
```

### 🔴 이 트랙이 반복해서 밟은 함정 (착수 전에 읽는다)

```
① 칸 이름을 **추측** 했다 — 이번 세션에만 5회(`displayState`·`verdict`·`price`·
   `landedCostKrw`·`feePercent`) ⟹ **타입에서 읽는다**
② 소스 앵커의 **slice 구간** 을 잘못 잡아 변이를 못 잡았다(deps 누락이 통과)
③ `indexOf` 가 **-1** 일 때 비교가 참이 되어 「제거」를 못 잡았다 ⟹ 존재 단언 먼저
④ `??` 와 `||` 혼용 구문 오류로 **3개 파일이 로드조차 안 됐다** ⟹ **Test Files 실패 수** 를 같이 본다
⑤ 일괄 치환으로 테스트를 고치려다 명제가 뒤섞였다 ⟹ **Edit 로 한 건씩**
⑥ 🔴 **내 단언이 틀리고 코드가 맞은 적이 4회** — FAIL 을 먼저 「코드 버그」로 읽지 않는다
```

### 🔵 [이전] 현재 좌표 (2026-11-08) — **STEP 2 닫힘 · 다음은 STEP 3+4**

```
① 품번 라벨 확장                 🟢 완료
② BRAND-0 / BRAND-1             🟢 완료
③ PRODUCT-NAME-1                🟢 완료
④ COMMON-EVIDENCE-1             🟢 완료
⑤ IDENTITY-EVIDENCE-API-UI-1    🟢 **완료·배포** `d1223d14`
⑥ SELLER-COMPARISON-UI-1 ①      🟢 **완료·배포** `038aacdb`(근거 대조 셀러 화면 숨김)
⑦-1 STEP 1+2 후보 카드          🟢 **완료·배포** `cb2294d7`(격자 밖 최상단)
⑦-2 STEP 2 잔여 추천 요약        🟢 **완료·배포** `6140b237`  ← 🔴 아래 「전제 정정」을 먼저 읽는다
⑦-3 STEP 3+4 하단 숨김          🟢 **일괄 숨김안 철회 · CLOSED**(운영 코드 0 · 전 기능 보존)
⑧ CEO Product 화면 확인          🟢 **완료**(2026-11-08) — 그 결과로 ⑨ 가 열렸다
⑨ SELLER-DECISION-UI-1          🟡 **진행 중** — ⒜ 배포 `217c4665` · ⒟ **이미 배선돼 있다**
   ⒝ 상품 판단 요약 전면 개편      🟢 **완료·배포 `2cf58932`** — 가격 owner 정정 포함
   ⒞ 가격 분석 4필드 재구성        🔴 **착수 전**(🔴 CPO 별도 승인 필요)
⑩ **MI-SELLER-POLICY-A**         🟢 **완료·배포 `d0792f10`** — CEO 승인 **제품 정책 변경**
   🔴 marketCase **B** → 「조건부 판매」 → **「판매 비추천」**(목표마진 미달이면 추천 안 한다)
   🟢 A·C·D 판정 **0** · 공식 **0** · 추천가 A 경로 **0** · 🔴 분포 **측정불가**(아래)
⑪ CEO Product 재확인             🟡 **다음 한 수**
🔴 그 전에는 다음 MI 전략 단계로 넘어가지 않는다
```

🔴🔴 **⑦ 은 CPO 가 «⒝ 로 확정» 했다 — 다시 설계하지 않는다**:
```
🔴 기존 후보 카드를 **줄이지 않는다**(계약 7+ 파일이 그 칸들을 잠근다 · WU-091 사고 방지)
🟢 **새 셀러 카드를 만들고** 기존 상세 구역은 **flag 숨김** 한다(삭제 아님)
🔴🔴 **WU-091 네 조건은 새 카드에도 예외 없이 유지** 한다(CPO 명시 · 사진·가격·URL 보다 우선):
   ① 기본 접힘 ② 「동일상품 없음」 먼저 ③ **행마다 판정 라벨** ④ 「가격비교에 사용되지 않습니다」
🔴 그 예외는 **정보를 늘리는 것이 아니라** 셀러가 후보를 동일상품으로 오인하지 않게 하는 안전장치다
```

🔵 **그 WU 의 코드 좌표(재조사 금지)**:
```
ProductJudgementSummary          DomesticPriceIntelligencePanel.tsx **:3807**  ← 요약 기존 owner
TransientCandidateSections       **:2748** 정의 · **:4340** 렌더(후보 구역 **넷**)
ReviewHistorySection             **:3079**
숨김 선례 둘                      `isSuppliedUrlInputVisible`(:2721) ·
                                 `isIdentityEvidenceVisibleToSeller`(증분 ① · 그 바로 아래)
🔴 숨김은 **상수가 아니라 함수** 다 — 하니스가 「켜면 배선이 산다」를 마운트로 증명해야 한다
🔴 최상단 배치는 **격자 «밖»** 이어야 한다(WU-140-R1 — 「기둥 안 맨 위」 ≠ 「화면 맨 위」)
🔴 단계 번호는 `resolveWorkflow` 가 **배열 순서에서 파생** 한다(WU-058 — 하드코딩 금지)
🔴 환산 금지 — 해외는 원문 통화(`overseas-reference.ts`)
```

🔴 **갱신해야 할 계약 표면(실측)** — 「판단 근거」 **28** · 「MI 상세 분석」 **9** ·
「시장 가격 비교」 **6** · `MARKET_JUDGEMENT_TITLE` **6** · `gt-verdict` **7** ·
`gt-blockers` **3** · `core-e2e-close-01-seller-surface`(셀러 표면) · `wu-130 F-3/F-4` ·
`mi-022` · `wu-056r1` · `wu-136/140/145/146/149` · `candidate-list-ui-01`.
🔴 **약화·삭제 금지** — 숨김으로 처리하고 **양방향 음성 대조**(숨김 ↔ 삭제)로 잠근다.

### 🟢🟢 **STEP 2 잔여 CLOSED — 배포 `6140b237`**(2026-11-08)

🔴🔴🔴 **먼저 — 지시서 전제가 반증됐다. 다음 페이지가 이것을 다시 「중복 제거」로 읽지 않게 적는다**:
```
지시서  「요약이 `MiPanelView` 안에서 그려져 후보 카드와 **중복 노출** 중 ⟹ 위로 옮긴다」
실측    CommerceWorkspace 는 패널을 `presentation="HIDDEN"` 으로만 렌더한다(전수 **1곳**) ·
        패널은 `if (presentation === "HIDDEN") return null` 을 **`<MiPanelView>` 앞** 에서 한다
        ⟹ 🔴 `MiPanelView` 는 **운영에서 한 번도 마운트되지 않는다**
        ⟹ 🔴 그 안의 `<ProductJudgementSummary>` 는 **죽은 렌더** 였다
⟹ 🔴🔴 **중복이 아니라 «부재» 였다 — 셀러는 상품 판단 요약을 «본 적이 없다».**
   그래서 이것은 「이동」이 아니라 **「처음 연결」** 이다.
⟹ 🔴 CPO ⒜ 의 글자(「`MiPanelView` 에서 두 번째 콜백」)는 **발화할 수 없었다**
   (마운트되지 않는 컴포넌트의 effect 는 영원히 돌지 않는다).
🟢 ⒜ 가 지키려던 제약 셋은 **그대로 지켰다** — ① Workspace 재계산 0 ② 요약 owner 하나
   ③ `MarketComparisonInput` 계약 불변. 바뀐 것은 **콜백 발화 주체** 하나이고, 그 자리는
   `HIDDEN` 에서도 훅이 전부 도는 **바깥 패널** 이다(첫 번째 콜백과 같은 컴포넌트·같은 ref 패턴).
```
🟢 구현 — 신규 순수 함수 **`buildJudgementSummaryInput`**(패널 모듈 최상위 · 조립 owner 하나) ·
`onJudgementSummaryChange`(두 번째 채널) · Workspace `judgementSummary` state +
격자 **밖** `seller-judgement-summary-slot`(**요약 → 후보 카드** 순서 · 게이트 공유 ·
`null` 이면 아무것도 그리지 않는다) · MiPanelView 의 죽은 렌더와 **읽히지 않는 지역 변수** 제거.
🟢 입력 타입을 `Pick<PriceHistoryResponse, …>` 로 **좁혔다** — 하니스가 거대 fixture 를
`as never` 로 가리는 길을 막는다(WU-092 교훈).
🔴 matcher · threshold · 8축 · GT · 가격 · 추천 판정 · 수집 · MI 산출 · 환산 · API · DB **변경 0**.
🟢 하니스 **22** · 음성대조 **M1~M8 전부 FAIL → 바이트 복구**(md5 일치 · 흔적 0) ·
회귀 **829 files / 10,552 passed · 0 failed** · typecheck **0** · build exit **0**.

🔴🔴 **이 WU 가 잡은 내 오류 셋 — 다음 페이지가 같은 함정을 밟지 않게 적는다**:
```
⒜ 소스 앵커가 **호출 인자 구간까지** slice 해서 **deps 누락(M4)을 못 잡았다**(통과했다)
   ⟹ 🔴 deps 를 볼 때는 `}),` **뒤부터** 자른다. 인자와 deps 는 **따로** 센다
⒝ 위치 단언이 슬롯이 **없을 때**(`indexOf` = -1) **통과했다**(M2)
   ⟹ 🔴 `toBeLessThan` 앞에 **존재 단언**(`toBeGreaterThan(-1)`)을 먼저 세운다
⒞ 🔴 **내 단언이 틀리고 코드가 맞았다** — 「근거 없으면 블록이 서지 않는다」가 FAIL.
   빈 요약도 **같은 모양으로 세우는 것이 기존 설계** 다(조건부로 사라지면 읽는 순서가 빈다)
   ⟹ 단언을 「블록은 서되 **판정을 지어내지 않는다**」로 바꾸고 **더 강하게** 세웠다
```
🔴 **기존 계약 3건이 FAIL 했고 의도된 이동이라 갱신·강화했다**(약화·삭제 0) —
`mi-ux-final` · `product-tab-first-screen` 의 「비교 판매처 3곳」이 그 트리에서 **0** 이 됐다.
🔴🔴 **「0 이니까 검사하지 않는다」가 되지 않게** 그 하나를 `seller-judgement-summary-2`(②-a2)가
**조립 owner 를 직접 렌더해** 센다 — 두 파일을 같이 읽어야 **정보 손실 0** 이 증명된다.
`wu-130 D-5` 는 출처 **여섯 전부** 를 세도록 강화했다.

🔴 **측정불가(PASS 로 적지 않는다)** — ⒜ Production 실화면은 **CTO 가 볼 수 없다**(CEO 1회로만 닫힌다)
⒝ 🔴 **「이동 전후 요약 동일성」은 측정 불가** 다 — 이동 전 상태가 **렌더 0** 이었다.
   🟢 대신 더 강한 것을 증명했다 — **조립 owner 가 하나** 이므로 두 값이 갈라질 자리가 없다.

### 🔵🔵🔵 **SELLER-DECISION-UI-1 — ⒜ 배포 `217c4665` · 다음은 ⒝**(2026-11-08)

🟢 **CEO 가 실화면을 확인했고 제품 목표가 한 줄로 고정됐다**:
> 원본 URL 하나 → **①팔지 말지 ②얼마에 팔지** 를 상단에서 끝내고 → **국내/해외 가격으로 확인** →
> **내 판매가 확정** → 커머스 개별 등록. 🔴 셀러에게 MI 의 복잡성을 보여주지 않는다.

```
⒜ 소싱 후보 카드 제거      🟢 **완료·배포 `217c4665`**
   🔴 뺀 것은 **렌더 하나** 다 — 컴포넌트 파일 · WU-091 계약 · `rows` 배선 ·
      `mi-candidate-list` · 검토 저장 경로 · 출처 일곱 축 **전부 보존**
   🟢 계약을 **양방향** 으로 잠갔다(④-a 제거 · ④-b 삭제 아님 · ④-c 배선 생존)
⒟ 판매 가격 설정           🟢 **이미 배선돼 있다 — 구현할 것이 없다**
   `MarketPriceComparison` 이 `onApplyRecommendedPrice`(:763·:766) ·
   `finalPriceKrw` · `onConfirmPriceKrw` · `onOpenPriceEditor` 를 **이미 받는다**
   Workspace owner = **`updateSalePriceKrw`**(:3786 부근) ⟹ 확인만 하면 된다
⒝ 상품 판단 요약 전면 개편   🔴 **다음 한 수** ← 🔴🔴 **계약 충돌 1건이 먼저다**(바로 아래)
⒞ 가격 분석 4필드 재구성     🔴 착수 전
```

🔴🔴🔴 **⒝ 착수 전에 반드시 읽는다 — 보호 계약이 «금액» 을 금지한다**
```
`wu-141-r3-price-owner.test.ts`
  C-2-a  buildJudgementSummary 산출 rows 에 **금액 정규식 금지**
         (/\d{1,3},\d{3}|₩|KRW|GBP|EUR|USD|€|\$|£/)
  C-2-b  **마운트 DOM 에도 없다** — 뷰가 prop 을 직접 찍는 길까지 막는다
  C-2-c  제거한 **폴백 경로**(일시 후보 가격을 「비교 가격」으로 올리던 길)가 되살아나지 않는다
🔴 그런데 CPO/CEO 는 요약에 **추천 판매가격** 을 요구한다 ⟹ **정면 충돌** 이다.
🟢 그 계약의 «이유» 를 읽으면 양립 가능하다 — 금지의 근거는 「요약이 ④ 와 **다른** 숫자를
   말하면 그 즉시 신뢰가 깨진다」이지 「숫자를 쓰지 마라」가 아니다.
🟡 **CPO 승인(2026-11-08) — ①~④ 채택**:
   ① 요약이 말하는 금액은 **추천 판매가격 하나** 로 제한한다
   ③ **폴백 금지 유지** — 후보/집계 금액으로 대체하지 않는다(C-2-c 그대로)
   ④ C-2-a/b 를 「금액 금지」 → **「추천 판매가격 «외» 의 금액 금지 + 그 값이 판매 가격
      설정의 값과 같다」** 로 **갱신·강화** 한다(🔴 약화·삭제 금지)
```

### 🔵🔵🔵 **MI-SELLER-POLICY-A CLOSED — 배포 `d0792f10`**(2026-11-08 · CEO 승인 정책 변경)

```
🔴🔴 **제품 정책이 바뀌었다** — 손실 여부만으로 판매 가능성을 판단하지 않는다.
전   CASE B → REVIEW_PRICE → CONDITIONAL   「손실 없이 판매 가능」
후   CASE B → **HOLD** → **NOT_RECOMMENDED** 「현재 시장가격으로는 목표마진 달성 불가」
🟢 바뀌지 않은 것 — CASE **A·C·D** 판정 0 · `targetPrice`/`landedCost`/`netProfitAt`
   **공식 0** · 추천가 **A(`recommendedPriceKrw`) 경로 0** · 🔴 추천가를 시장 최저가로
   낮춰 표시하지 않는다(CEO 명시 금지 · 계약 ①-e)
🔴🔴 **문구를 갈랐다** — `VERDICT_COPY.HOLD` 는 「예상 수익이 **마이너스**」라 말하는데
   B 는 손실이 **아니다** ⟹ `MARGIN_SHORTFALL_DESCRIPTION` 으로 덮어쓴다(어휘 owner 1)
🟢 계약 신규 **9**(CEO 사례를 운영 함수 사슬로 재현) + 기존 **3 갱신**(약화 0) ·
   음성 **P1 5 FAIL · P2 3 FAIL** → 바이트 복구 ·
   pricing **562 passed** · admin **830 files / 10,571 passed · 0 failed** · tsc 0 · build 0
```

🔴🔴 **측정불가 — 0 으로 적지 않는다**:
```
「전체 상품 중 몇 건이 CONDITIONAL → NOT_RECOMMENDED 로 바뀌는가」 = **측정하지 못했다**
이유  `marketCase` 는 **저장되지 않는 계산값** 이라 스냅샷마다 MI 재계산이 필요하고,
      이 저장소에 **postgres 클라이언트가 없다**(prisma 전용 · `pg` 미설치)
🟢 확정된 것은 **전이 규칙** 이다 — CASE **B 만** 바뀌고 A/C/D 는 그대로다
🟡 분포가 필요하면 **별도 측정 WU** 가 필요하다(스냅샷 전수 MI 재계산 하니스)
```

### 🟢🟢 **⒝ CLOSED — 배포 `2cf58932`**(2026-11-08)

```
🟢 헤드라인 신설 — **판매 판단 + 추천 판매가격**(요약에서 금액을 말하는 **유일한 자리**)
🟢 rows 재구성 — 판매 판단 / 국내 가격 분석 / 해외 가격 분석 / 핵심 판단 이유 (**금액 0**)
🔴🔴 가격 owner = **`recommendedPriceKrw`** — Workspace 가 `MarketPriceComparison` 에
   넘기는 **같은 변수** 를 요약에도 그대로 넘긴다 ⟹ 동일성이 **구조적** 이다(재계산 0)
🟢 계약 강화 — `wu-141-r3 C-2`(a 유지 · b 보강 · **b2·d 신설**) ·
   `core-next-step4 D-6`(숫자 프록시 → **「전부 같은 변수」 성질 단언**) · `wu-030` 갱신
🟢 음성 5축 전부 FAIL → 바이트 복구 · 회귀 **829 / 10,561 · 0 failed** · tsc 0 · build 0
🔴 matcher · threshold · GT · 가격 **산출** · 검토 저장 · 등록 payload **변경 0**
```

🔴 **⒝ 에서 계약이 잡은 내 오류 넷**(다음 세션이 같은 함정을 밟지 않게 적는다):
```
⒜ 등급으로 «대체» 했더니 **출처 건수가 사라졌다**(`wu-030` 이 잡았다) ⟹ **둘을 잇는다**
⒝ 🔴 **일괄 치환으로 테스트를 고치려다** 두 줄이 한 줄로 합쳐진 것을 놓쳤다 ⟹ Edit 로만
⒞ 🔴 `?? 와 || 혼용` 구문 오류로 **3개 파일이 로드조차 안 됐다** — 「0 failed」로 읽힐 뻔했다
   ⟹ **Test Files 실패 수** 를 Tests 수와 **같이** 본다
⒟ 🔴 내 단언이 틀리고 구현이 맞았다 — 해외 입력이 **금액뿐** 이면 줄을 **안 만드는** 것이 맞다
```

### 🔵 [기록] ⒝ 착수 전 — **owner 가 «틀렸다»는 CTO 자기정정(실측)**
🔴 아래는 **판정 근거** 다(위 절이 현재 상태다):
```
🔴 내 직전 보고가 「`recommendation.recommendedPrice` == `market-recommended-price-amount`」
   라고 적었고 CPO 가 그것을 owner 로 확정했다. **그 등식이 성립하지 않는다.**
🟢 실측 — `MarketPriceComparison` 은 **서로 다른 두 prop** 을 받는다:
   `marketPriceKrw`       ← marketComparison.marketPriceKrw ← **recommendation.recommendedPrice**
                            (CommerceWorkspace:3778 · 🔴 「추천 판매가」로 **표시되지 않는다**)
   `recommendedPriceKrw`  ← **Workspace `resolveListingPrice(...)`**(CommerceWorkspace:2019)
                            (CommerceWorkspace:3773)
   🔴 화면의 `market-recommended-price-amount`(:744) 가 찍는 값과
      `onApplyRecommendedPrice`(→ `updateSalePriceKrw`)가 **적용하는 값** 은 **둘 다
      `recommendedPriceKrw`** 다 — `recommendation.recommendedPrice` 가 **아니다**.
⟹ 🔴 CPO 지시 두 줄이 **서로 모순** 이다:
   「owner = recommendation.recommendedPrice」 ↔ 「판매 가격 설정의 값과 동일해야 한다」
⟹ 🟢 **안전 목적(동일성)을 지키는 owner 는 하나뿐** 이다:
   **`recommendedPriceKrw`(Workspace `resolveListingPrice`)**
   🟢 그것은 **새 계산이 아니다** — 이미 `MarketPriceComparison` 에 넘어가는 **그 변수** 다.
      요약에 **같은 변수를 그대로** 넘기면 동일성이 **구조적으로** 보장된다(우연 일치 아님).
   🔴 그러면 가격만 Workspace prop 으로 들어오고 나머지는 패널 콜백으로 온다 —
      🟢 그것은 **재계산이 아니라 렌더 prop** 이다(CPO 「Workspace 재계산 금지」와 충돌 없음).
🟡 **CPO 확인 필요** — owner 를 `recommendedPriceKrw` 로 정정 승인하면 **조사 없이 바로 구현** 한다.
```

🔵 **그 다음 구현 좌표(확정 · 재조사 금지)**
```
입력   `JudgementSummaryInput` 에 `recommendedPriceKrw?: number | null` 추가
렌더   `ProductJudgementSummary` 에 **헤드라인 한 줄**(판매 판단 + 추천 판매가격) 추가
       🔴 금액은 그 자리 **하나** 뿐이다(rows 에는 금액 0 — C-2-a 유지)
배선   `CommerceWorkspace:3708` 의 `<ProductJudgementSummary {...judgementSummary} />` 에
       `recommendedPriceKrw={recommendedPriceKrw}` 를 더한다(= :3773 과 **같은 변수**)
rows   판매 판단 / 국내 가격 분석 / 해외 가격 분석 / 핵심 판단 이유
       🔴 기존 라벨 「시장 판단」을 바꾸면 `wu-141-r3 C-2-a` 가 FAIL 한다(의도된 갱신 대상)
음성   ① 다른 후보 금액으로 대체 ② 판매 가격 설정과 다른 값 ③ 추천가 없을 때 후보가 노출
       ④ 요약에 다른 금액 추가 ⑤ 조립 owner 중복 — **다섯 전부 FAIL 해야 한다**
```

🔵 **⒞ 좌표(재조사 금지)** — 가격 분석 4필드는 **`MarketColumn`**(`MarketPriceComparison.tsx:1909`)
의 `mi-candidate-row`(**:2099**) 안에서 정리한다. 표시 허용 = **사이트명 · 사이트 링크 ·
동일/유사 판단 · 가격(원 통화)** 넷. 🔴 국내/해외 구분 유지 · 🔴 환산 0 · 🔴 동일≠유사 ·
🔴 판단 불가를 동일로 적지 않는다 · 🔴 내부 Evidence·상세는 **삭제가 아니라 기본 노출에서만** 제외.
🔴 그 행 안에 **`CandidateSelect`·`CandidateNoteChoices`(검토 저장)가 같이 있다 — 지우지 않는다.**

### 🟢 **[직전] STEP 3+4 — 일괄 숨김안 철회 · CLOSED**(2026-11-08 · 운영 코드 **0**)

🔴🔴 **CTO 가 구현하지 않았다.** 승인된 대상 목록이 **화면에 없는 컴포넌트** 를 가리키고,
실제 owner 는 **결론 영역 안** 이며 그 안에 **셀러 판단 저장 UI** 가 같이 들어 있었다.
🟢 아래 실측이 그 근거이고 **CPO 가 그것을 받아 일괄 숨김안을 철회했다**(바로 아래 판정 절).
🟢 전부 **실측** 이다 — 다음 세션은 **재조사하지 않는다**.

```
① 🔴🔴 승인 대상 ⒜ `TransientCandidateSections` 는 **숨겨도 화면이 안 바뀐다**
   렌더 지점이 **전수 1곳**(`DomesticPriceIntelligencePanel.tsx:4520`)이고 그 자리는
   `MiPanelView` «안» 이다 ⟹ 운영에서 **마운트되지 않는다**(STEP 2 가 확정한 사실).
   ⟹ 🔴 그 숨김의 화면 효과는 **0** 이다.

② 🔴🔴 승인된 「난점」이 **성립하지 않는다**
   `core-e2e-close-01-seller-surface:125` 는 `GeminiTransientCandidates` 를 **직접**
   마운트한다(`:85 createElement(GeminiTransientCandidates, props)` · 입력 `ROWS`).
   ⟹ 🔴 패널·Workspace 를 숨겨도 그 단언은 **한 글자도 영향받지 않는다.**
   ⟹ 🔴 「`gt-verdict` 가 0 이 된다」는 **일어나지 않는다**(계약 갱신 불필요).

③ 🟢 **셀러가 실제로 보는 owner 는 `MarketPriceComparison` 하나다**(결론 영역)
   하단 중복 후보   `mi-candidate-list`(**:2018** `<details>`) · 행 `mi-candidate-row`(:2099)
                    🔴 둘 다 `MarketColumn`(**:1909**) 안 = `market-blocks`(:583) 안
   가격 판단 기준    `price-basis`(**:956** `<details>` · `price-detail-fold`(:838) 안)
   MI 상세 분석      `market-evidence-fold`(**:1044** `<details>`)
   🔴 「판매자/가격 Evidence」는 **owner 가 모호하다** — 이 이름에 1:1 대응하는
      `data-testid`/구역이 **없다**(후보 `price-detail-fold` / `market-detail-blocks`).
      ⟹ 🔴 **CTO 가 고르지 않았다**(어느 드릴다운을 남기는가는 제품 결정이다).

④ 🔴🔴🔴 **그 중복 목록 «안» 에 셀러 판단 저장 UI 가 있다 — 숨기면 그 기능이 사라진다**
   `mi-candidate-list` 안 → `<CandidateSelect>` · `<CandidateNoteChoices>`
   = **WU-131 후보 검토 저장 경로**(동일/유사/다름/보류 → `candidate_reviews`)
   ⟹ 🔴 그것을 숨기면 **CPO 3순위**(「후보 검토 → GT 누적 → MI 개선」)가 화면에서 닫힌다.
   ⟹ 🔴 그리고 표준 §0.3 절대불변 ⑦ **「판매자에게 근거 공개」** 와 정면으로 만난다.
```

### 🟢🟢🟢 **CPO 판정 완료(2026-11-08) — 일괄 숨김안 «철회» · 전 기능 보존**

🔴🔴 **STEP 3+4 의 기존 승인(일괄 숨김)은 철회됐다.** 🔴 **지금 새 숨김 작업은 승인되지 않는다.**
🟢 포기가 아니라 **범위 재설정** 이다 — 「제품 기능을 보존하면서 실제로 불필요한 정보만 줄인다」.

```
⒜ 🟢 **확정 — 하단 후보 목록(`mi-candidate-list`)은 «유지»**
   새 카드가 최상단 · 기존 목록이 아래에 있는 **현재 구조를 유지** 한다.
   🔴 목록 숨김 **승인하지 않음** · 🔴 검토 저장 UI 이전도 **현 단계 승인하지 않음**
⒝ 🟢 **확정 — 「판매자/가격 Evidence」는 이번 숨김 대상에서 «제외»**
   🔴 owner 가 특정되지 않았으므로 **추측으로 숨기지 않는다**(향후 별도 판단)
⒞ 🟢 **확정 — `price-basis` · `market-evidence-fold` 도 «유지»**
   🔴 둘 다 이미 접혀 있어 「첫 화면 단순화」라는 실익이 **입증되지 않았다**
   🟡 영구 결정은 아니다 — **실제 셀러 화면 확인 후** 필요성을 다시 평가한다
```

🔴🔴 **임의로 제거·숨기지 않는다(보존 필수 목록)**:
```
CandidateSelect · CandidateNoteChoices · 동일/유사/다름/보류 판단 ·
`candidate_reviews` 저장 경로 · 후보별 가격 및 근거 · 출처 **일곱 축** ·
가격 판단 기준 · MI 상세 분석
🔴 이것은 가격 비교 상세정보가 아니라 **셀러 검토 → GT 누적 → MI 개선** 의 핵심 수집 경로다
🔴 표준 §0.3 절대불변 ⑦ 「판매자에게 근거 공개」와 충돌하는 방향은 **승인되지 않는다**
```

🟡 **추후 검토 — 실제 Production 화면을 «셀러 관점» 으로 본 뒤에만 범위를 정한다**:
```
① 상단 요약 ↔ 후보 카드의 정보 중복   ② 하단 후보 목록의 사용 빈도와 검토 저장 필요성
③ 가격·MI 상세 영역의 실제 사용성      ④ 「판매자/가격 Evidence」의 정확한 렌더 owner
🔴 그 전에는 **어떤 영역도 추측으로 숨기지 않는다.**
```

🟢 **확정된 것 — 다시 조사하지 않는다**: 숨김 선례 둘(`isSuppliedUrlInputVisible` ·
`isIdentityEvidenceVisibleToSeller` · 🔴 **상수가 아니라 함수**) · 출처 **일곱 축** 보존 계약
(`wu-130 F-3`) · 양방향 음성 대조(숨김 해제 → FAIL · 배선 삭제 → FAIL) · 갱신 후보 표면
(「판단 근거」 28 · 「MI 상세 분석」 9 · 「시장 가격 비교」 6 · `MARKET_JUDGEMENT_TITLE` 6 ·
`candidate-list-ui-01`). 🔴 금지 — matcher · threshold · 8축 · GT · 가격 로직 · 새 MI 전략.

### 🔵 [낡음] STEP 2 잔여 착수 좌표 — **닫혔다. 다시 조사하지 않는다**
```
🔴 아래 좌표/설계 비교는 **종료된 판정 근거** 다(위 절이 이긴다).

🔴 `judgementSummaryInput`(패널 **:3804**)이 **패널 내부 state 8+** 에 의존한다 —
   hasAnyData · sellerDecision · domesticEvidence · overseasMarketEvidence ·
   urlCandidateEvidence · geminiEvidence · overseasAutoEvidence · reviewedSameEvidence ·
   domesticListingEvidence · webSearchEvidence
   ⟹ 🔴 **Workspace 에서 다시 계산하면 안 된다**(사본이 생기고 둘이 갈린다).

🟢🟢 **올려 보내는 길이 이미 있다 — 새 패턴 0**(WU-132 ① 선례):
   패널 `onMarketComparisonChange`(:1989 · effect :2022) → Workspace `setMarketComparison`(:3938)
   Workspace state `marketComparison: MarketComparisonInput | null`(**:827**)
🔵 그래서 구현은 **그 계약에 칸 하나를 더하는 것** 이다(WU-130 주석이 「거기에 칸 둘을 더했다」고
   적어 둔 그 자리 · 패널 :1807) — `judgementSummary` 를 그 payload 에 싣는다.

🔴🔴 **②번 전제가 틀렸다 — 경계를 확정했다(이번 세션 실측)**
   `judgementSummaryInput`(**:3804**)은 **`MiPanelView`(:3124) «안»** 에 있고,
   전달 채널 owner `marketComparisonInput`(**:2162**)은 **바깥 패널** 에 있다.
   그 값이 쓰는 `hasAnyData`(**:3445**) · `sellerDecision` · `domesticEvidence` ·
   `overseasMarketEvidence` 는 **MiPanelView 의 지역 값/props** 다.
   ⟹ 🔴 :2162 에서 그 payload 를 **만들 수 없다**(그 값들이 거기 없다).
🟢🟢 **CPO 판정 완료(2026-11-08) — ⒜ 두 번째 콜백으로 확정. 설계 선택은 끝났다.**
   ```
   MiPanelView(계산 owner 유지 · :3804)
     ├─ onJudgementSummaryChange  → Workspace state → ProductJudgementSummary
     └─ onMarketComparisonChange  → marketComparison → SellerCandidateCards  (기존 · 불변)
   🔴 Workspace 에서 **재계산 0** · `marketComparisonInput` 계약 **불변** ·
      새 콜백은 **요약 객체 전달만** 담당 · 요약 데이터 owner 를 **둘로 만들지 않는다**
   ```
🔴 **추가 잠금(CPO 명시)** — 두 콜백이 각각 발화하는지만 보지 말고,
   **같은 분석 사이클에서 요약과 후보가 서로 다른 시점 값으로 섞이지 않는지** 도 단언한다
   (비동기 갱신 순서가 다르면 화면의 요약과 후보가 불일치한다).
🔴 그리고 effect deps 누락 · stale state **부정 테스트** 를 반드시 넣는다(이 파일 4회 사고).

🔴 [해소됨] 아래 ⒜/⒝ 비교는 **판정 근거 기록** 이다 — 다시 고르지 않는다:🔵 그래서 ② 는 **둘 중 하나** 이고 **CPO 판정 사안** 이다:
   ⒜ `MiPanelView` 에서 **두 번째 콜백**(`onJudgementSummaryChange`)으로 올린다 —
      🟢 `onMarketComparisonChangeRef` 와 **같은 패턴**(:2254 · 새 패턴 0) ·
      🔴 전달 채널이 둘이 된다
   ⒝ `MiPanelView` 가 그 객체를 **바깥 패널로 올려** `marketComparisonInput` 에 합친다 —
      🟢 채널 하나 유지 · 🔴 중간 state 가 하나 늘고 effect deps 가 늘어난다
🔴 어느 쪽이든 **계산 위치는 `MiPanelView` 에 그대로 둔다**(사본 0 · 재계산 0).
🔵 실행 순서(조사 없이 바로)
   ① `MarketComparisonInput` 에 `judgementSummary` 칸 추가(옵셔널)
   ② 패널 :3804 의 값을 그 payload 에 실어 보낸다(계산 위치 **그대로** · 사본 0)
   ③ Workspace 에서 `<ProductJudgementSummary {...marketComparison.judgementSummary} />` 를
      **후보 카드 슬롯 «위»** 에 렌더(격자 밖 · `seller-candidates-slot` 앞)
   ④ 🔴 패널 :3826 의 렌더를 **제거**(중복 금지) — 🔴 계산은 남긴다
   ⑤ 마운트 DOM — 요약 index < 카드 index · 둘 다 격자/WorkflowPanel 사이
   ⑥ 🔴 이동 전후 **요약 내용 동일성** 을 단언한다(텍스트 비교)
🔴 함정 — effect deps 누락(이 파일이 **네 번** 밟았다) · 「기둥 안 ≠ 화면 맨 위」(WU-140-R1) ·
   Workspace 소스에 `/sourcing/i` 금지(WU-058 · 이번에 걸렸다)
```
🟢 **직전 두 배포(재조사 금지)**
```
d1223d14  원본↔후보 근거 대조 — API `identityEvidence` + Product 화면 · 최소 의존 폐쇄 **12 파일**
038aacdb  그 영역을 **셀러 화면에서 숨김**(기능 보존 · S1 1F · S2 2F 로 양방향 잠금)
기준선     BRAND-0 15 · BRAND-1 22 · PRODUCT-NAME-1 19 · Q-4 11 · COMMON-EVIDENCE-1 18 ·
          API 12 · UI **23**  ⟹ 합계 **120**
회귀       827 files / **10,510 passed · 0 failed** · typecheck 0 · 미커밋 **39건**(보존)
```

🟢 BRAND-0 산출(재조사 금지) — `brand-0-wu080-reject.test.ts` **15건** ·
   fixture `brand-0-wu080-cf3.json`(WU-080 BRAND blocker **14쌍**) ·
   캐시 **0** · 네트워크 **0** · 운영 코드 **0** · 음성대조 **M1 4F · M2 5F · M3 1F · M4 4F · M5 3F**.

---

### 🔵 **다음 한 수 = 실행 순서 2 「국내 가격 매칭 정확도」 — 착수 좌표 «확인 완료»**

🔵 좌표 전문 `docs/NEXT-WU-DOMESTIC-MATCH-ACCURACY-COORDS.md`. 🔴 **재조사 금지 · 측정 0.**

```
🔴🔴 **두 축을 하나로 보고하면 틀린다 — owner·분모가 다르다**
   축 A 판정 구분    `compareCrossSellerProducts`(cross-seller.ts) · 기준선 **STEP 6**
   축 B 가격 적격성  `summarizeCandidateOverseasPrices`(candidate-market.ts) ·
                    기준선 **STAGE 7-2 — 33쌍 금액 자격 12/18(66.7%)**
   🟢 **둘 다 기준선이 이미 있다 ⟹ 재측정이 아니라 «확장» 이다**
🔴🔴🔴 **용어 함정 — 시스템에 `DIFFERENT` verdict 가 «없다»**
   실제 타입은 `SAME | PRESUMED_SAME | SIMILAR | UNKNOWN | CONFLICT`(cross-seller.ts:77) ·
   `DIFFERENT` 는 **사람 GT 어휘** 다 ⟹ 🔴 「SIMILAR = DIFFERENT」로 매핑하지 않는다
   (SIMILAR 중 사람 SAME 이 실재한다 · STEP 6 FN 12 에 SIMILAR 3)
🟢 **적격성은 5조건이고 «순서가 의미» 다**(candidate-market.ts)
   ① :418 tier EXCLUDED ② :430 verdict ∉ {SAME, PRESUMED_SAME} ③ :444 blockers ∩
   {BRAND_MISMATCH · NO_TITLE_OVERLAP · SAME_SELLER_DISTINCT_LISTING} ④ :448 금액 없음
   ⑤ :462 priceStatus ≠ VERIFIED_CURRENT
   🔴 ③ 집합을 넓히는 안은 **이미 반사실로 시험됐고 현재 집합이 이겼다**(:287-295) —
      전체 `hasObservedDifference` 는 **사람 SAME 1건을 잃는다**(FIT · S1-4) · 다시 열지 않는다
   🔴 `null` 은 막지 않는다 · `BRAND_UNCONFIRMED` 는 ③에 **없다**(그 사유 4건이 사람 SAME)
   🔴🔴 그 집합·순서 변경은 **제품 정책** 이다(:265·:307 명시)
🟡 새로 할 일 후보 **둘**(🔴 CTO 가 고르지 않았다 · 둘 다 **측정** 이고 구현 아님) —
   ⒜ 축 A·B 를 **같은 분모로 조인**(「verdict 는 맞았는데 금액에서 빠진」 수를 분리) ·
   ⒝ **국내 축 분모를 따로 찍는다**(위 둘은 **해외 후보 중심** 이다)
🔴 금지 — threshold 완화 · 보류 승격 운영 반영 · Shadow 를 운영 성과로 보고 ·
   두 축 합산 · GT 덮어쓰기 · 5조건 임의 변경 · 8축 재개방
🔴 STEP 6 은 **폐기되지 않았다** — 「매칭 정확도 개선의 **후속 검증 항목**」이고
   `B-shadow-v2` 는 v1 과 **분리 보존** · **운영 반영은 별도 승인 전까지 금지**
🟡 CEO Evidence Review 11쌍은 **CEO 판단 대기 상태 유지**.
```

---

### 🟢 **0-STEP6. MI 재평가 STEP 1~6 — 종료 · CPO 판정 대기**(기준선으로만 쓴다)

```
🔵 git clean · 0/0 · Production **200** (`/today` 307 · `/api/*` 401 = 정상)
   회귀 **10,290 passed / 0 failed** · typecheck **0** · build **exit 0**
   🔴 STEP 6 은 **운영 변경 0**(Shadow 전용) ⟹ Production 동작은 `21d4a5fa` 그대로다

🟢🟢 **MI 재평가 STEP 1~6 «전부 종료» — CPO 판정 대기**(전문 아래 둘 · 🔴 재조사 금지)
   `docs/MI-REEVAL-STEP5-SHADOW.md` · `docs/MI-REEVAL-STEP6-HOLD-AND-COLOR.md`
   🔴🔴 **결론 하나로 적는다 — 기존 MI 의 약점은 «놓친 SAME» 이고 «거짓 SAME» 이 아니다**
      기준선 33쌍(확정 27) `TP 6 · FP 1 · FN 12 · TN 8` / 22쌍 `TP 5 · FP 1 · FN 12 · TN 4`
      FN 12 = PRESUMED_SAME **8** + SIMILAR **3** + CONFLICT **1**
   🔴🔴 **STEP 6-A — 무조건 승격은 과거 저하 조건을 «재현» 했다**(그래서 전부 위험)
      셋 모두 승격 ⟹ 33쌍 FP **1 → 8** · FN 0 / 22쌍 FP **1 → 4** · FN 0
      🟢 그 재현을 **계약으로 고정** 했다(FP 가 안 늘면 FAIL — 과거 측정과 조용히 어긋나지 않게)
      🟡 조건부(보류 + 품번 일치)는 **22쌍에서만 통과**(FP 1 유지 · FN 12→9 · 승격 5건)
         🔴 그중 **C19·C20 이 Main Story** 라 33쌍에서는 FP 3 이 된다
   🔴🔴 **V1 회수 7건이 «둘» 로 갈렸다** — **상태 승격 3**(C11·C48·C37 · 근거 증가 0 ·
      셋 다 `BRAND_UNCONFIRMED`) / **신규 증거 4**(C27·C14·S1-1·S1-4 · 후보측 품번 공백을
      원문에서 확인) 🟢 후자는 `confirmBrandCodeInEvidence` 와 **같은 축**(과거 4/4 · FP 0) 이고
      🔴 금지된 「판매처 코드를 `brandModelCode` 로 승격」과 **다른 축** 이다
   🟢 **STEP 6-B — folkberlin COLOR 거짓 일치 제거**(Shadow 한정 · 기본 OFF)
      🔴 원인이 CPO 진단보다 넓었다 — 후보 설명문의 `Gray` **4회가 전부 브랜드/인명**
         (`Gray Label` ×3 **+ 창업자 `Emily Gray`** ⟸ 표지 명사 사전으로는 **못 막는다**)
      🟢 그래서 **선언된 색상 자리**(`Colour: Blue Moon`)를 읽는 방식으로 고쳤다
      🟢 A군 33쌍 **0쌍 변경**(STEP 5 보존 · 계약) · B군 **3 (쌍,축) 전부 COLOR** ·
         COLOR MATCH 61→60 · MISMATCH 14→13 · UNKNOWN 29→31 · 정당한 grey/blue **보존**
   🔴 **단어 경계 결함을 찾았고 «적용하지 않았다»** — `embroide**red**`→red ·
      `elas**tan**e`→tan. 켜면 **A군 4쌍**(C20·C25·S3-2·S6-1)이 바뀌어 승인 범위를 넘는다
   🔴 금지 전수 준수 — 운영 matcher/extractor/Identity/alias/GT/DB/schema/검색 **변경 0** ·
      네트워크 **0** · DB 쓰기 **0** · precision/recall/F1/점수/확률 **산출 0**(계약)

🔴🔴 **다음 한 수 = CPO 판정 «넷» 이다**(CTO 가 고르지 않았다 · 보고서 §E)
   ① 보류 승격을 운영에 반영할 것인가 — 🟡 CTO 권고는 **「신규 증거 4건 축만 따로 검증」**
   ② 상태 승격 3건(C11·C48·C37)을 허용할 것인가 — 🔴 `BRAND_UNCONFIRMED` 완화는 WU-080 REJECT 축
   ③ 단어 경계 결함을 고칠 것인가 — 🟡 CTO 권고는 **고치는 쪽**(A군 4쌍 갱신 동반)
   ④ `B-shadow-v2` 를 이후 기준으로 쓸 것인가(현재 v1/v2 **두 열로** 보존)

🟢🟢 **Main Story 한정 취급 제외 — 구현·배포 «완료»**(CEO 결정 2026-11-07 · CPO 승인 §1~§3)
   ① `runDomesticPriceCheck` 진입점 — 원상품 brand 가 Main Story 면 **검색 전** 종료(HTTP 0)
   ② `judgeDomesticCandidate` — 자기참조 제외 **옆** 에서 후보 제외(생산자 여섯을 덮는 유일 choke point)
   ③ 화면 — 서버 문구를 **접힘 밖** 에 렌더(`brand-excluded-notice` · 「후보 없음」과 다른 칸)
   🟢 술어는 **선언된 brand 칸의 정규화 완전 일치** 다 ⟹ Story · Story Loris · Storybook ·
      Main Storybook · Mainstory Kids **전부 안전**. 🔴 한계 — 「Main Story Kids」는 안 걸린다
   🟢 다른 브랜드 영향 **0**(계약) · alias 등록부 **불변** · `SAME05_BASELINE` **불변**(계약)
   🟢 전수 영향 범위 **33쌍 중 6**(검토 5 + `S4-1` human UNCERTAIN) — 다시 재지 않는다
   🟢 계약 **16** · 음성대조 **M1~M5 전부 FAIL → 복구** · 변이 잔재 0

🟡 [대기 중 · 위 판정 넷보다 뒤다] CPO §5 「404 상태 분리·재분류」 조사 — 🔴 **미착수** ·
   전역 404 필터는 **승인되지 않았다**. 항목·현황은 `docs/CTO-HANDOVER-NEXT.md` §0 하나다.

🟡🟡 **CEO Action — 화면 1회**: `docs/ceo-evidence-review.html` 을 브라우저로 열고
   11쌍을 SAME / SIMILAR / DIFFERENT / UNDECIDED 로 판단 → **JSON 내보내기** 로 전달.
   🟢 필드 전수 목록 `docs/CEO-EVIDENCE-REVIEW-FIELDS.md` · 생성기
      `ceo-evidence-review-build.test.ts`(`CEO_EVIDENCE_REVIEW=1` · **네트워크 0**)
   🔴 **대상은 11쌍이다**(지시서의 「6쌍」을 정정) · 원본 **6**(S1~S6)에 후보 11이 붙는다
   🔴 재생성 전 `ceo-evidence-review-dump.mjs`(DB 읽기 전용) 를 먼저 돌린다
   🔴🔴 **`docs/core-desc-evidence-review.html` 을 덮어쓰지 않는다** —
      후보 상세설명의 **유일한 저장 출처** 다(fixture 의 `facts.description` 은 **0/11**)
   🟢 화면 실측 — 원본 설명문 11/11 · 후보 10/11 · 원본 이미지 11/11 · 후보 9/11 ·
      `candidate_reviews` 2/11(verdict 1) · 운영 판정 재현 11/11 · 비교 항목 25 · CEO 축 10

🟢🟢 **상세설명 비교 트랙은 «끝났다»** — 전문 `docs/MI-DESC-COMPARE-REPORT.md`(10절) ·
   쌍별 표 `docs/MI-DESC-COMPARE-PAIRS.md`(109쌍 전수). 🔴 **재조사 금지.**

🔴🔴🔴 **결론 — 레버는 「상세설명 수집」이 아니다**
   ① 비교가능 **82쌍** 에서 원문이 «운영이 모르던» 정보를 준 것은 **3건**
      (BRAND 2 · MODEL_CODE 1) · 🔴 그중 설명문 출처는 **2건** 이고 **둘 다 독일어 · 약한 근거**
   ② 🟢🟢 개선 가능 **12건** 의 근거는 **이미 운영 안에 있었다** — 「PRESUMED_SAME → 품번
      일치로 강한 동일」 **6/6** 이 `운영 품번 보유=true` 인데 보조 축 blocker 로 막혔다
      (`MATERIAL`×3 · `COLOR_VARIANT` · `FIT`+`BRAND_UNCONFIRMED` · `NO_TITLE_OVERLAP`)
      ⟹ 🔴 CPO 규칙 「핵심 식별정보는 보조 차이로 덮지 않는다」가 **코드에서 안 지켜지는 자리**
   ③ 🟢 안전 — GT 12쌍에서 **오포함 0 · 누락 0** · 최초 SAME 7 중 상세설명 반증 **0**
   🔴 `FIRST_JUDGMENT_ERROR` **0** · 분모 GT **12** 라 「정확도 개선」으로 적지 않는다

🔴🔴 **CPO 판정 «셋» 이 다음 한 수를 막고 있다**(보고서 §10)
   ① **우선순위 1번을 열 것인가** — 핵심 식별 일치 시 보조 축 blocker 가중치(**matcher 변경**)
   ② 품번 충돌 안내 등급 — 안 A(다른 상품) ↔ 안 B(브랜드·형태 같으면 유사상품) · 차이 **3쌍** · 🔴 N=1
   ③ 표본 확대 — GT 분모가 **12** 다(🔴 GT 신규 판정은 **보류** 상태)

🟡 [보류 · 착수하지 않는다] GT 확대 — 전문 `docs/MI-BRAND-STEP3AGT-GT-TARGETS.md`
   판정 단위 **21 조합**(🔴 58 행이 아니다) · 신규 완료 **0** · 조건 ③(선노출) 미충족 ·
   조건 ②⑦ 충돌(21 조합이 전부 기존 행 ⟹ 해석 A/B 를 CPO 가 고른다) ·
   판매처명 브랜드 자리 **4**(넓은 기준) / 게이트 발화 **0** ⟹ 안전성 미입증 유지 ·
   🔴 소요시간 추정치는 단위가 58→21 로 바뀌어 **무효** 다

🟢 **다시 재지 않는 분모 — 전부 다르다**
   행 **190** · 고유 후보 URL **95** · 고유 원상품 URL **27** · 고유 (원상품,후보) 쌍 **109** ·
   설명문 둘 다 확보 **82** · GT 보유 쌍 36 / 비교가능 16 / **baseline 재현 12** ·
   BRAND 누락 **62** · GT 확대 대상 **21 조합** · `candidate_reviews` 행 **190** · GT 행 **38**
   🔴 이 숫자들을 **합산하지 않는다**

🟢 **끝난 STEP(재실행 금지)** — ① Contract P2 계약 **21건**(`contract-p2-evidence-isolation.test.ts`) ·
   ② beaumonde 원문 확인 · 2.5 재분류 **62건** · 3A shadow 전수 · 3A-R 게이트 둘 수정(조사 10/10) ·
   3A-M 수동 판독 **12건**(ATTRIBUTED 9/9 · 과소추출 1)
🔴 **STEP 3B 는 계속 보류** — 독일어 지시사 귀속 · 상점 큐레이션 ↔ 상품 귀속 · 게이트 필요성
```
🔴 [끝난 지시 · 기록] ① **Contract P2 보호 계약** ← 🔴 반드시 ③ «보다 먼저»
   `compareCrossSellerProducts` · `compareModelCode` · `deriveMatchTruth` ·
   `priceTierFromLink` 가 신규 `evidence` 를 **읽지 않는다**(참조 0)를 계약으로 잠근다.
   🟢 이미 실측됐다 — cross-seller.ts · match-truth.ts · model-code.ts 에서
      `description`/`evidence` 참조 **0** · `product-facts.ts:801` 이 P2 를 선언한다.
   🔴 이 계약 없이 ③ 을 열면 다음 사람이 그것을 판정에 연결한다.
② **C15 «클래스» 대체 사례 확인** — `beaumonde.co.kr/goods/goods_view.php?goodsNo=1000014021`
   (title 「**보보쇼즈** 26FW … B226AC010」 · humanGt **SAME** · facts.brand **null**)
   🔴 **C15 자체가 아니다** — 같은 유형의 **대체** 사례다(CPO 명시). 원문 검증 완료로 쓰지 않는다.
   🔴 C15 는 C-코드↔URL 매핑이 리포에 **없어** 특정 불가(기록 기반 판정과 구분).
③ **브랜드 증거 수집 구현** — DESCRIPTION 출처 증거 추가 · **판매처명 제외** ·
   불명확하면 **UNKNOWN**. 🔴 matcher 에 **연결하지 않는다**.
④ **화면 5상태** — 브랜드 확인 / 설명문에서 발견 / 판매처명으로 제외 / 표기 불명확 / 미확인
   🟢 `CANDIDATE-LIST-UI-01` 의 **⒜ 어휘 분리** 방식을 그대로 쓴다(그 선택이 72 계약을 보호했다).
⑤ 회귀 + 기존 결과 ↔ 신규 표시 비교 보고.
```
🔴🔴 **절대 바꾸지 않는 원칙 6**(CPO 확정) — ⒜ 브랜드 증거와 동일상품 판정은 **별개** 다
⒝ **`UNKNOWN` 은 `MISMATCH` 가 아니다** ⒞ **판매처명은 제조사 브랜드 증거가 아니다**
⒟ 다국어 alias 를 **승인 없이 판정에 연결하지 않는다** ⒠ 신규 evidence 가 기존
SAME/SIMILAR 결과를 **바꾸지 않는다** ⒡ 기존 **GT·운영 판정 수정 0**.

🟢 **승인 범위 = 증거 수집 + 별도 표시까지.** 🔴 **미승인** — matcher · Identity ·
   BRAND 판정 정책 변경 · alias 운영 반영 · 임계값.

🟢 **조사 산출(재조사 금지)** — `%TEMP%/mi-url-evidence/` step1~step4 JSON/CSV ·
   스크립트 `mi-url-evidence-dump` · `mi-brand-evidence-survey` · `mi-brand-shadow-sim` ·
   라이브 하니스 `mi-url-evidence-live.test.ts`(기본 SKIP · `MI_URL_EVIDENCE=1`)
```
확정된 사실 — BRAND 부재 146 = **추출누락 62** + 올바른 불일치 63 + 원상품부재 20 + 미확인 1
             품번 증거 출처는 **DESCRIPTION 71 · TITLE 3**(설명문이 이미 주 공급원)
             Shadow Sim — CONFIRMED_MATCH 61 · MISMATCH **0** · 기존 SAME 차단 **0/45**
🔴 GT 분모 **6** · `CONFIRMED_MISMATCH` 0(판별력 미측정) · 국내 후보 **1건**(P0 측정 불가)
```

🟡🟡 **다음 한 수 = 후보 카드 «화면 배선» 하나다**(CPO 승인 ①⒜·②·③ 집행 완료)
```
🔴🔴 **먼저 알아야 할 사실** — `seller-probability.ts`(표현 계층)는
   **화면 소비처가 «0» 이다**(`.tsx` 전수 grep · 쓰는 곳은 분석 스크립트 5종뿐).
   ⟹ UI 작업의 실체는 「라벨 조정」이 아니라 **쓰이지 않는 계층을 화면에 연결** 하는 것이다.

🟢 **의미 계층은 닫혔다**(`4550d50c` · 계약 17 · 변이 3종) — 그대로 호출만 하면 된다:
   resolveSellerDisplay({result, conflicts, imageEvidence})
     → LIKELY_SAME 「동일상품 가능성 높음」 · LIKELY_SIMILAR 「유사상품」
       NEEDS_REVIEW 「검토 필요」 · LIKELY_DIFFERENT 「다른 상품일 수 있음」
   CODE_FIELD_LABEL — 품번 세 칸(원상품 품번 / 일치 확인 / 판매처 자체 코드)
🟢 셀러 4상태 저장은 **이미 가능** — `HUMAN_VERDICTS` 에 SIMILAR 가 있다(migration 0).

🔴 **표면을 전수로 먼저 센다** — 이 저장소에서 한 장만 고쳐 UX FAIL 이 **세 번** 났다
   (메모 `owner-in-the-work-order-is-not-the-whole-screen`). 후보를 그리는 `.tsx` 는
   `MarketPriceComparison` · `GeminiTransientCandidates` · `CandidateComparison` ·
   `DomesticShopSearch` · `ComparisonShopSearch` 가 1차 후보다.
🔴 화면 축은 **마운트 DOM** 으로만 완료 선언한다(Render PASS ≠ 소스 PASS).
🔴 CPO 범위 — **표시 계층만** 이다. 판정 로직·임계값·가격 eligibility·GT **변경 0**.
```

🟢 **끝난 것** — Evidence 기준 확정(`docs/MLS2-FINAL-EVIDENCE-STANDARD.md` 16절) ·
   확장 후보군 180행 전수 적용(HIGH 48 · POSSIBLE 33 · CONFLICTED 91 · INSUFFICIENT 8) ·
   CPO 제출 비교표 3종(`%TEMP%\mi-p0-02\mls2-*.tsv` · `mls2-HIGH48-review.html`)

🟢🟢🟢 **[2026-11-06 해결] 「국내 후보의 행이 없다」 — 그 블로커가 닫혔다**
```
🟢 migration **082** 가 `source` 에 WEB_SEARCH·DOMESTIC_LISTING 을 더했고(적용·검증 완료),
   `fbbbac33` 이 생산자를 **배선** 했다 — `check/route.ts` 의 `seen` 이 이제 **다섯** 을 담는다.
🟢 라이브 DB 제약 실측 — 일곱 값 전부 들어 있다(CHECK 정의 직접 확인).
🟢 O-1 은 **유지** 된다 — 후보 행은 `candidate_reviews` 로 가고 `searchRun` 은 숫자만 담는다.
🟢 계약 4건(D3-4 · A-6 · I-7 · I-8 · B-1)은 **느슨해지지 않고 방향만 틀었다** —
   「그 값을 쓰지 말라」 → **「자기 이름으로만 적어라」**(SQL↔TS 양방향 대조 · 배열↔라벨 쌍 단언).
🟢 변이 3종 전부 FAIL → 바이트 복구(M1 출처위장 · M2 두줄제거 · M3 searchRun URL 유입).
```

🔴🔴 **그런데 저장은 «아직 비어 있다» — 0 을 「공급 0」으로 읽지 않는다**
```
실측(2026-11-06 · 배선 후) — candidate_reviews 기준선 **180행 / URL 90 / GT 38 불변** ·
   source 분포 OVERSEAS_AUTO 156 · GT_IMPORT 17 · SELLER_URL 7 ·
   🔴 **WEB_SEARCH 0 · DOMESTIC_LISTING 0**
🟢 이유는 하나다 — **배선 이후 분석 실행이 «아직 0회»** 다(소급 backfill 은 하지 않았다 ·
   그 URL·제목은 재수집해야 생기고 **사이트 재접속은 금지** 다).
🟢 생산자는 전부터 돌고 있었다 — searchRun 9건에서 **WEB_SEARCH 10 · DOMESTIC_LISTING 3**.
🔴 그 9건 중 **검색 실패 3**(SearchTimeoutError) — 그 0 은 **측정불가** 다.
```

🟡🟡 **다음 한 수 = 인증된 분석 «1회» 다 — 🔴 CTO 가 할 수 없다**
```
🔴 CTO 는 그 실행을 일으킬 수 없다(실측):
   · Production `/api/price-history/check` → **401**(인증 미들웨어)
   · 로컬 `recordSeenCandidates` → `getSupabaseAdmin()` 이 **SUPABASE_SERVICE_ROLE_KEY** 를
     요구하고 그 키는 **로컬에 없다**(`.env.example` 의 placeholder 뿐)
🟡 **CEO Action — 딱 1회**: `/pipeline` → 아동의류 상품 하나 → **「새 상품 분석」**
   🟢 그것만으로 국내 후보 행이 `candidate_reviews` 에 쌓인다(그 뒤는 CTO 가 읽을 수 있다).
🔵 그 뒤 CTO 가 바로 할 일 — `node packages/database/scripts/mi-screen-readiness.mjs`
   로 국내 행을 읽어 **STEP 6 국내외 비교표** 를 CPO 에게 제출하고 **정지**.
🔴 **두 구간을 같은 분모로 세지 않는다** — 배선 이전 180행에는 국내 둘이 없다.
```

🔴🔴 **STEP 5(후보 상세설명 Evidence)는 선행 판정 대기 — CTO 가 고르지 않았다**
```
`candidate_reviews` **24칸에 후보 상세설명/HTML 칸이 없다**(확정) ⟹ 현재 저장분으로는
돌릴 수 없고, 그 데이터는 후보 페이지를 다시 열어야 생긴다(= **금지된 사이트 재접속**).
🟡 CPO 판정 둘 — ⒜ 상세설명 저장 칸 신설(**migration**) ⒝ 다음 분석 수집분부터 사용
```

🔴 **재구현 금지(이미 있다)** — `seller-probability.ts`(표현 계층) ·
   `korean-discovery-query.ts` · 분석 스크립트 5종(`packages/database/scripts/mls2-*.mjs`)
🔴 **다시 돌아가지 않는다** — 429 조사 · 개별 사이트 추출 · Evidence 기준 재설계 ·
   후보 재수집(CPO 가 전부 금지했다)
```

---

## ▶ [직전] 2026-11-06 · MLS2 FINAL

```
🔵 **현재 좌표** — MLS2 FINAL SPRINT. HEAD `ae9a47d8` 배포됨 · git clean · 0/0
   STEP 2(한글 질의 생성기) 🟢 완료 · 승인 기준 셋 `49c1dde4` `809d9d22` `ae9a47d8`

🔴🔴 **STEP 1(B226AC009 운영 재분석)이 «외부 요인» 으로 막혔다 — 측정불가다**
```
`shopifySiteStrategy.extract(bobochoses.com/en-kr/products/b226ac009-…)` → **null**
직접 확인 — 그 URL **HTTP 429** · `.json` 도 **429**(레이트리밋)
🟢 내가 박아 둔 **열화 게이트가 발화해 측정을 거부했다** — 「후보 0」으로 찍지 않았다
   (메모 `degraded-live-run-is-not-a-zero` · `origin-brand-recovery-fails-intermittently`)
🔴 **「국내 후보 0」·「발견 실패」로 적지 않는다** — 원상품 추출이 애초에 안 됐다
```
🟢🟢 **[갱신 `49b1e7d4`] 하니스가 더 이상 한 URL 에 종속되지 않는다** — `MI_ORIGIN_CODE`
   로 파일럿 원상품을 고른다(CEO GT 보유 6상품: AC009 23 · AC033 6 · AC110 4 ·
   AC036 2 · AC170 2 · AC073 1). 🔴 429 는 **간헐적** 이고 요청마다 갈린다(실측).

🟡 **다음 세션의 첫 명령 — 준비 단계 없이 그대로 실행한다**
   ① `MI_ORIGIN_CODE=b226ac033 npx tsx packages/database/scripts/domestic-funnel-dump.mjs`
   ② `cd apps/admin && MI_INTEGRATION=1 MI_ORIGIN_CODE=b226ac033 npx vitest run \
        src/app/api/price-history/_lib/__tests__/mi-integration-live.test.ts --testTimeout=900000`
      🔴 「원상품 추출 실패(열화)」면 **품번을 바꿔 ①②를 다시** 돈다(6상품을 돌려 본다)
      🔴 전부 실패하면 **거기서 멈추고 그 사실만** 보고한다(우회 · UA 변조 · 재시도 루프 금지)
   ③ 그 산출로 STEP 3(고확률 ↔ CEO GT 대조 · 🔴 근거 없는 행은 **분모에서 제외**)
   ④ STEP 4 가격 자격 · ⑤ 후보 상세 Evidence 화면 배선 · ⑥ AC033/AC110 확장
🔴 **분류 함수는 이미 있다** — `seller-probability.ts`(표현 계층) · 재구현 금지
🔴 대조 스크립트도 있다 — `packages/database/scripts/mls2-probability-vs-gt.mjs`
```

---

## ▶ [직전] 2026-11-06 · IPES

```
🔵 **현재 좌표** — IPES(IDENTICAL PRODUCT EVIDENCE STANDARD) 트랙
   PHASE A~B 🟢 **제출 완료** `docs/IPES-STEP2-CPO-EVIDENCE-DOSSIER.md` (`1e936d0b`)
   PHASE C   🔵 **CPO 가 기준을 확정했다**(핵심 Evidence 5 · 보조 5 · 판정 보존 8항)
   PHASE D   🟢 **구현·측정·배포 완료** `ef65e33b`  ← 지금 여기
   PHASE E   🟢 **전수 619 스냅샷으로 같이 쟀다**(파일럿만 재지 않았다)

🟢🟢 **PHASE D 가 닫은 것 — 「상세설명 품번이 검색까지 가는가」의 답**
   해외 쿼리엔 **이미 닿고 있었다** 386/575 · 🔴 **국내 샵 쿼리만 0/575** 였다
   원인 둘 — ① `buildDomesticShopQuery` 가 `brandModelCode` 를 안 읽었다
              (🔴 그 함수 주석이 선언한 **Style Code 단계가 구현에 없었다** ⟹ 복원)
            ② `modelName` 칸이 **없는** 44건에서 DNA 가 터져 **발견이 0** 이었다
   🟢 실측 — 국내 쿼리 변화 **0 → 81** · DNA 성공 **575 → 619** ·
            B226AC009 국내 쿼리 **"B226AC009"**
   🔴 판정 축 변경 **0**(임계값 · 8축 · blocker · 가격 자격 · GT · Registry · schema)

🟡 **다음 한 수 = CEO 화면 확인 1회 + CPO 판정 1건**
   CEO — `/pipeline` → B226AC009 **「새 상품 분석」**(🔴 기존 스냅샷은 옛 쿼리로 수집됐다)
         질문 하나: **「국내 후보가 이제 보이는가」**
   CPO — 국내 쿼리에서 `sku`(판매처 재고번호일 수 있다)가 `brandModelCode` 보다 1순위인
         것이 맞는가. 🔴 CTO 가 바꾸지 않고 **계약으로 현행을 잠갔다**
🔴 **AI Search 20→40 확대는 별도 건** 이다(CPO 명시 · 이 트랙과 섞지 않는다)
🔴 **이미지 OCR 은 운영 미지원** 이다 — 「지원한다」로 적지 않는다(텍스트 축과 분리 기록)
```

---

## ▶ [직전] 2026-11-05 · MI 통합 스프린트

```
🔵🔵🔵 **최상위 기준** `docs/STANDARD-V1.md` — 충돌하면 **표준이 이긴다** · 조항은 CTO 가 안 고친다
🔵 **현재 스프린트** = CPO 「MI 통합 완성 스프린트」(개별 PHASE 검토 방식 **폐기**)
   목표 한 줄 — **「해외 URL 하나로 국내외 후보 + Evidence + 동일상품 가격을 한 화면에」**
   🔴🔴 **Smallable·FIT·COLOR 같은 개별 항목에 전체를 끌려가지 않는다**(CPO 명시)

🔴🔴🔴 **[정정 2026-11-05 · MI-FUNNEL-PERSIST-01] 「국내 공급이 비어 있다」는 블로커 판정은
   «계측의 맹점» 이었다. 그 문장을 더 이상 쓰지 않는다.**
```
🔴 근거였던 전수(`candidate_reviews` · 스냅샷 64 · 🇰🇷 1행)는 **세 생산자만** 담는 표다 —
   OVERSEAS_AUTO · GEMINI · SELLER_URL
🔴 국내 후보를 «실제로 만드는» 둘은 그 표에 **구조적으로 들어갈 수 없다** —
   **WEB_SEARCH** · **DOMESTIC_LISTING** (079 `source` CHECK 가 다섯 값뿐)
   🟢 `check/route.ts` 의 `seen` 주석이 **그 사실을 이미 적어 두고 있었다**(:424~427)
⟹ 🔴🔴 그 「🇰🇷 1행」은 **국내 공급량이 아니다**(헌장 §5-B 「측정불가 ≠ 0」 그 자리)
```
🟢🟢 **영속 관측값(`workspace.searchRun`)이 반대 사실을 들고 있었다 — 같은 날 N=6**
```
생산자 합   WEB_SEARCH **6** · DOMESTIC_LISTING **3** · OVERSEAS_AUTO 25 · GEMINI 0
            (🔴 그 9건은 `candidate_reviews` 에 **한 건도** 없다)
DOMESTIC_LISTING 이 후보를 낸 실행   **3 / 6**
🔴 Search 실패 축   failed **2/6** · timeout **2/6** (SearchTimeoutError)
```
⟹ 🟢 **국내 생산자는 운영에서 «발화한다».** ⟹ 🔴 **「공급 배선」은 이번 작업이 아니었다.**

🔴🔴 **그래서 ②의 「재조사 금지 사실」 두 줄이 낡았다 — 코드로 반증했다**
```
❌ 「`/check` body 에 `candidateUrls` 가 없으면 국내가 돌지 않는다」(WU-126)
❌ 「자동 1회차는 `{snapshotId}` 만 보내므로 국내 생산자가 안 돈다」
🟢 사실 — `check/route.ts:176·183` 이 `domesticListingHop: true` · `webSearch: true` 를
   **하드코딩** 한다 ⟹ body 가 `{snapshotId}` 뿐이어도 국내 두 생산자는 **돈다**
🟢 그리고 여섯 생산자 **전부** 가 `computeMarketIntelligence` 입력으로 합쳐진다(:344)
🟢 등록부 26/34 어댑터 부재(WU-115)는 **여전히 참** 이고, 그래서 국내는 어댑터가 아니라
   **목록 hop + 웹검색** 으로 공급된다(CORE-2R-4 · SP07) — 그 둘이 위 숫자를 만든 것이다
```

🔵 **이번 세션이 한 것 — 계측을 고쳤다(제품 동작 0)**
```
🟢 `workspace.searchRun` 에 **생산자 × 시장 단계표** 를 영속화(`funnel` · `producerMarkets`)
   · 생산자 **넷 → 여섯** · `weakDropped` 추가 · 🔴 **migration 0 · 새 표 0 · 새 enum 0**
🟢 저장과 `[C06R-*]` 로그가 **한 산출을 공유** 한다(두 벌 계산 금지 · 계약 S-1)
🟢 `mi-screen-readiness.mjs` 가 **자기 맹점을 선언** 하고 ②를 같이 읽는다(계약 B-2)
🔴 판정 0 · 가격 0 · 응답 0 · UI 0 · Search 0 · Identity 0 · schema 0 · Registry 0
```

🟢🟢 **[측정 완료 2026-11-05 · DOMESTIC-FUNNEL `e4c9de27`] CPO A 축은 «열려 있다»**
```
라이브(운영 함수 · 목록 hop · 원상품 B226AC009):
  donokids.com · market **KR** · **88,000 KRW** · basis REGISTERED_SHOP_AND_KRW
⟹ 🟢 국내 후보는 생기고 **KR 로 분류되고 가격까지 붙는다** — 「분류 연결부」 결함 **0**
🔴 재현 — `node packages/database/scripts/domestic-funnel-dump.mjs` →
   `DOMESTIC_FUNNEL=1 npx vitest run ...domestic-funnel-live.test.ts`
```
🔴🔴 **그 측정이 공급 쪽 결함 하나를 찾았다 — CORE-2R-7 의 전제가 반증됐다**
```
등록부 **35** → 전문몰 **21** → visited **14**(상한) → 상세 URL **1** → 후보 **1**
🔴 `MAX_LISTING_HOP_SITES = 14` 가 **7곳을 잘랐다**(kidikidi · kream · **littleluna.co.kr** ·
   nokimore · ocokorea · ssg) — 🔴 littleluna 는 WU-116 이 **₩117,000 을 관측한** 샵이다
🔴 그 상수 주석은 「대상 수는 **12~13** 이라 상한은 **백스톱**」이라 적었다 ⟹ 등록부가 21 로
   늘어 **백스톱이 실제 커터가 됐다**(그 WU 가 「6 이 정답 샵을 잘랐다」로 고친 함정의 재발)
🔵 **상한을 바꾸지 않았다** — HTTP 44 → 약 65 이고 표준 §8 ⟹ **CPO 결정**(상수 한 줄)
🟢 visited 14 탈락 — NO_BRAND_BLOCK 9 · NO_BRAND_LISTING 2 · BRAND_LISTING_NO_CODE 1 ·
   ROBOTS_DISALLOW_ALL 2 · 후보를 낸 곳은 donokids 하나
```

🟢🟢 **[CPO 결정 집행 완료 2026-11-05 · 배포 `5ee26ed3`] 셋 다 닫혔다**
```
① MAX_LISTING_HOP_SITES **14 → 21** (승인) — visited 14 → **21** · 잘림 **0곳** ·
   HTTP 44 → **61**. 🔴🔴 **추가 후보는 0 이다** — 열린 7곳은 전부 브랜드 미표기/robots/
   미도달이다(littleluna = `NO_BRAND_BLOCK`). ⟹ 🔴 「상한을 열어 ₩117,000 을 회수했다」로
   **적지 않는다**(그 금액은 **다른 생산자** 산출이고 목록 hop 은 그 샵에 도달 못 한다).
   🟢 얻은 것은 **구조적 잘림 제거** 이고 🔴 이 상품 수율 이득은 **0** 이다.
   🟡 등록부에 `kream.co.kr` **중복 2행** — 21칸 중 하나를 낭비한다(정리 대상 · 사실 기록).
② **후보 상세 Evidence 영역** (승인 · 노출 위치 구분) — 카드는 **간결함 유지**,
   접힘 `▸ 판단 근거` 에 「같다고 본 점 / 다른 점·확인 필요 / 출처」.
   🟢 **새 어휘 0 · 새 모듈 0** — 운영이 이미 쓴 접두어(`근거:` / `보류:`)를 **고르기만** 한다
   🔴 내부 진단은 **차단** — `판정방법:` · `판정근거:` · **`모델명 유사도 %`**(WU-094 자기모순)
   🔴 기본 접힘 · 근거 0 이면 **「확인된 근거 없음」을 적는다** · 상세는 blocker **전수**
③ `candidate_reviews` `source` enum — **보류 유지**(migration 079 그대로 · 국내 후보가
   `SELLER_URL` 로 기록되는 출처 한계는 **알려진 한계** 로 유지)
```

🟢🟢 **[B/C 축 실측 완료 2026-11-05 · `63f46401`] 기다리지 않고 «운영 러너로» 쟀다**
```
🟢 재현 — `node packages/database/scripts/domestic-funnel-dump.mjs` →
   `MI_INTEGRATION=1 npx vitest run ...mi-integration-live.test.ts`
   🟢 러너가 `query`/`withConfidence`/`judgeDomesticCandidate` 를 **스스로** 부른다
      ⟹ 🔴 수작업 판정이 **구조적으로 불가능** 하다(임의 쿼리 0 · 과금 0)

🇰🇷 국내 donokids.com  **PRESUMED_SAME · COMPARISON · 88,000 KRW · VERIFIED_CURRENT**
   ⟹ 🟢🟢 **B·C 축 PASS** — 국내 후보가 판정까지 가고 가격까지 붙는다
   🔴 그 행 `market` 이 **UNKNOWN** 인 것은 **하니스 한계** 다(로컬 `registrySources:0`) —
      등록부 집합을 주면 **KR**(`REGISTERED_SHOP_AND_KRW` · `e4c9de27` 실측)
      🔴 「국내 후보가 KR 로 분류되지 않는다」로 **적지 않는다**
🌎 해외 6건  market=OVERSEAS 3 · SAME/PRESUMED 3 · 가격 3 · tier 자격 3
   junioredition GBP 58(품번 일치 · VERIFIED) · designerkidswear CAD 260 · folkberlin EUR 39
   🔴 3건은 `.com`+KRW 라 UNKNOWN — WU-051 설계대로 **올바른 차단**
```
🔴🔴 **그리고 진짜 발견 — 해외 후보 6 중 «5건이 다른 브랜드» 인데 전부 가격 자격을 얻는다**
```
Bobo Choses ↔ Lacoste · STONE ISLAND JUNIOR · Gray Label · Petite Maison · Piccoli & Co™
🔴 6/6 PRESUMED_SAME + tier COMPARISON ⟹ 그중 **다른 브랜드 2건**(Stone Island CAD 260 ·
   Gray Label EUR 39)이 **해외 소싱 가격대에 들어간다**
🟢🟢 이것은 **STAGE 4-G 가 이미 원인 확정한 기전** 이다 — `cross-seller.ts:1309` PRESUMED
   분기가 **blocker 를 안 보고** 문턱 3점이 아동의류 Generic 축(상품군·색상·대상)으로
   **자동 충족**. 🔴 운영 FP 9건에 **신규 5건 독립 재현**(표본 원상품 1 · 생산자 1)
🔴 **고치지 않았다** — Identity 문턱/blocker·가격 자격은 CPO 동결 ⟹ **CPO 판정 사안**
🟢 단 ②의 Evidence 상세가 그 사실을 **화면에서 말한다**
   (「다른 점 — 브랜드 Bobo Choses ↔ STONE ISLAND JUNIOR」) ⟹ ②의 가치가 실측으로 증명됐다
```
🟢 **Evidence 실제 데이터 PASS** — 일치 근거 **7/7** · 불일치 **7/7** · 둘 다 없음 **0** ·
   내부 진단 누출 **0**(전수 단언). 🟢 진짜 동일상품은 근거가 **일곱 축** 으로 선다.
🔴 **화면 축 덤프는 아직 없다** — 재실행에서 원상품 추출이 막혀 **열화 게이트가 측정을
   거부** 했다(같은 호스트를 더 두드리지 않았다) ⟹ 그 한 칸은 **측정불가** 로 남는다.

🟢🟢 **[CPO §2 종결 2026-11-05 · `2e7b0070`] 브랜드 충돌은 «이미» 가격 자격을 막는다**
```
🔴 **직전 보고 정정** — 「다른 브랜드 2건이 해외 소싱 가격대에 들어간다」는 **과장이었다.**
   `tier === COMPARISON` 을 근거로 썼는데 tier 는 **관측/분류** 이고 **가격 자격이 아니다.**
🟢 `PRICE_DISQUALIFYING_BLOCKERS` 에 **`BRAND_MISMATCH` 가 이미 있고**(STAGE 7-2),
   전달도 이미 있다(`blockers: e.crossSellerBlockers` 해외·국내 **둘 다** · 계약 C-1 `toBe(2)`),
   기준 레코드가 **`PRESUMED_SAME`** 이라 그 경로가 **이미 시험되고 있었다**.
   ⟹ 🟢 **누락된 차단 없음 ⟹ 정책/코드 변경 0**

운영 전수 증명(`candidate_reviews` 가격 보유 **159건** → 운영 집계기):
  금액 집계 **55** · 상품차이 제외 **101** · BRAND_MISMATCH **89건 → 집계 0건**
  🟢 PRESUMED_SAME + BRAND_MISMATCH 도 **0건** · 🟢 관측(count·byMarket)은 **전건 유지**
  🟢 BRAND_UNCONFIRMED 는 막지 않는다 · 🟢 과차단 없음 · 🟢 CONFLICT 는 verdict 축에서 막힌다
🔴 **측정불가** — 「브랜드 충돌 **그리고** 품번 일치」 표본이 운영에 **0건**(PASS 로 적지 않는다)
🟡 **부수 관측** — junioredition GBP 8100·8800·15100·15200·30200 = `81.00→8100` **소수점
   유실 ×100 패턴** 추정. 🔴 단정 금지 — 그 행은 `priceStatus=null`(낡은 저장분)이고 운영
   집계 입력은 **live transient evidence** 이지 `candidate_reviews` 가 **아니다** ⟹ 화면 유입
   **미확인**. 가격 파서는 WU-079 REJECT 축 ⟹ **CPO 판정 사안**
🔴 그 `byCurrency` 범위를 **화면 값으로 읽지 않는다**(여러 스냅샷을 몰아 넣은 값이다)
```
🟢 **회귀가 외부 HTTP 에 의존하던 것을 고쳤다** — `p54c1` 의 `live PageProbe` 가 게이트 없이
   회귀에서 실제 HTTP(`junioredition`·`littleluna`)를 쳤다(전체 1 failed ↔ 고립 18/18 PASS).
   🟢 `P54C1_LIVE=1` 게이트 한 줄 · 단언/URL/기대값 **무변경** ⟹ 회귀 결정론 확보.

🟢🟢🟢 **[B 축 운영 실측 완료 2026-11-05] 기다린 그 1회가 «스스로» 돌았다 — 국내가 연결됐다**
```
🟢 `node packages/database/scripts/mi-screen-readiness.mjs` 한 명령 · funnel 보유 **3/9**
   (🔴 배포 전/후가 섞여 있다 — **같은 표로 집계하지 않는다**)

■ Bobo Choses Pop sweatshirt (2026-11-05 01:57Z · post-deploy)
  producers        WEB_SEARCH **4** · OVERSEAS_AUTO 6 · DOMESTIC_LISTING 0
  producerMarkets  WEB_SEARCH → **KR 1** · OVERSEAS 1 · UNKNOWN 2
                   OVERSEAS_AUTO → KR 0 · OVERSEAS 6
  funnel.KR        후보 **1** · **SAME 1** · withPrice **1** · SAME/PRESUMED+가격 **1**
  funnel.OVERSEAS  후보 7 · SAME 1 · PRESUMED 6 · withPrice 7
  search           organic 10 · failed false
⟹ 🟢🟢 **국내 축이 운영에서 KR 분류 → SAME → 가격까지 전부 연결됐다**
⟹ 🟢 그리고 그 국내 후보의 출처는 **WEB_SEARCH** 다(`producerMarkets` 가 그것을 말한다 —
   이 칸을 더한 이유가 정확히 이것이다). 🔴 목록 hop 은 그 실행에서 0 이다
■ Bonjour 2건  WEB_SEARCH **0** → 🇰🇷 **0** · 한 건은 search **failed true**(organic 0)
⟹ 🟡 n=3 에서 **「WEB_SEARCH 가 국내를 공급한다」** 가 보인다. 🔴 단정하지 않는다(n=3)
⟹ 🔴 그래서 Search 실패(**3/9**)는 **국내 축을 0 으로 만드는** 축이다 — §8 동결이라 보고만
```
🔴🔴 **`sameOrPresumedWithPrice` 를 «가격 자격» 으로 읽지 않는다** — 그것은 「가격을 들고
   있다」이고 `byCurrency` 진입(= `BRAND_MISMATCH` 등 차단 통과)은 **집계 단계의 별 사실** 이다.
   🔴 내가 그 둘을 섞어 CPO 에게 **거짓 결론을 한 번 올렸다**(tier 를 자격으로 읽었다).

🟢🟢 **[GBP ×100 가둠 완료] 권위 테이블에는 «0건» 이다 — 집계 유입이 구조적으로 없다**
```
🟢 `price_observations`(가격 집계·판정·알림의 권위 입력) 외화 **>1000 → 0건**
   GBP 14~210 · EUR 20~180 · USD 27~566 · CAD 84~300 · JPY 2,980~39,900 · KRW 26,000~385,000
🟢 코드 추적 — `savedCandidateRows`(= `candidate_reviews` 복원)는 등장이 **셋**(주석·계산·
   **반환**)뿐이고 집계 입력 루프(`for (const e of geminiEvidence ?? [])` → `overseasEvidence`
   → `summarizeCandidateOverseasPrices`)에 **닿지 않는다** ⟹ 가격 형성대 유입 **불가**
🟡 남은 유일한 노출면 = **재진입 후보 카드 표시** 뿐이고, 그 행은 `priceStatus = null` 이라
   화면이 **「판매판정 미반영」** 을 붙인다(확정 가격으로 읽히지 않는다)
🔴 파서는 **고치지 않았다**(WU-079 REJECT 축) ⟹ 영향 범위가 확인됐으니 **CPO 판정**
```

🔵🔵 **남은 것은 둘이고 둘 다 CTO 권한 밖이다 — 기능 개발은 CPO 가 종료했다**
   ① 🔴 **실제 셀러 화면 검수(CEO)** — `/pipeline` → 상품 분석 → 📊 시장 판매 판단 →
      후보의 **`▸ 판단 근거`** 펼침. 🔴 HTTP 200/307/401·마운트 DOM 으로 UI PASS 를 적지 않는다
      🔵 **CEO 확인 항목 8**(CPO 확정 2026-11-05) —
        ⑴ 원상품 정보가 정확한가 ⑵ 국내/해외 후보가 **구분되어** 표시되는가
        ⑶ 동일상품 · 동일상품 **추정** · 유사상품이 구분되는가
        ⑷ 국내 동일상품 가격과 **해외 소싱 가격** 이 구분되는가 ⑸ 판매자·출처가 표시되는가
        ⑹ Evidence 의 **일치 근거 ↔ 불일치 근거** 를 이해할 수 있는가
        ⑺ **확인되지 않은 가격** 이 확정 가격처럼 보이지 않는가 ⑻ 최종 판매가격 결정 흐름이 자연스러운가
      🟡 **즉시 버그로 처리하지 않는 넷**(설계상 정상일 수 있다 · CPO §2-C) —
        PRESUMED_SAME 후보 다수 표시 · 국내 후보 **0건** 인 분석 · 「가격 확인 필요」 표시 ·
        **브랜드가 다른 후보가 검색 결과에 보이는 것**
        🔴🔴 단 **후보 «노출» 과 가격 «집계 자격» 은 반드시 갈라 판단한다**(그 혼동이 이 트랙의 오류였다)
      🔵 **검수 결과는 여섯으로 가른다**(CPO §2-D) — 정상 동작 / UX 개선 / 기능 결함 /
        데이터 수집 / Identity 정책 / 가격 자격. 🔴 CEO 지적을 **기존 정책·운영 데이터와 대조** 한다
   ② 🟡 **GBP ×100 파서** — 영향 범위는 위에서 가둬졌다(집계 0 · 표시만) ⟹ CPO 판정
   🔴 금지 — threshold/8축 완화 0 · 후보 노출 축소 0 · Registry/어댑터 신설 0 ·
      `candidate_reviews` `source` enum 확대 0 · 가격 파서 0 · 검색 provider/질의/재시도 0

🟢🟢 **끝난 것 — 재구현 금지**(전부 배포 · push 0/0)
   가격 자격 **5조건**(tier ≠ EXCLUDED · verdict 적격 · 금액 · priceStatus · blocker 3)
   `00ce755d` UNVERIFIED 분리 · `f38aae43` 가격 자격 분리 · `bca20f46` 확정 문구 ·
   `2ee66cef` 브랜드 배선(verdict SAME 6/17→**8/17** · FP 0) · `99b56bb7` FIT 기록 ·
   `374658b5` 표준 연결 · `94327ee9` §14 · `64fb8fd5` PHASE 0 · `e7b5b301` PHASE 1 실측 ·
   `0a28ed63` 전수 측정(🔴 그 결론은 **위에서 정정됐다**) · **MI-FUNNEL-PERSIST-01 계측 복구**

🟡 **Smallable — 테스트 사이트 하나로 내려놨다**(CPO 지시 · 전체를 막지 않는다)
   🟢 시장 관측은 **정상 저장** 된다(248행 = 4시장 × 62 · `market_code` fr/kr/us/jp ·
      금액 실제 다름 49/50/53/54) · 🔴 비어 있는 건 `market_country` 와 `currency`(전건 EUR)
   🟢 라이브 실측 — 요청 통화가 **실제로 먹는다**(EUR 54 / **JPY 10,078** / USD 62 / KRW 82,673) ·
      통화 미지정이면 **egress 가 정한다**(KRW 91,108)
   🟢 ① `market_country` 채우기는 **정책 충돌 0** (probe 가 `?country=XX` 를 스스로 요청 =
      관측된 사실 · 검증 함수 `readSmallableRequestedCountry` 이미 있음)
   🔵 ② 현지통화는 **CPO 결정 대기**(§F 하드코딩 금지와 충돌 · ⒜열기 ⒝포기 ⒞선언하는 사이트만)
   🔴 `smallable-market-probe.ts:284` 통화 재확인 가드 **유지**(지우지 않는다)

🔴 금지(표준 §8 · 그대로)  Identity SAME/PRESUMED_SAME 기준 · 점수/blocker · 사람 GT ·
  `DIFFERENT`↔`CONFLICT` 의미 · FIT 무조건 정규화 · AC↔AB · COLOR_VARIANT 분류 ·
  가격 자격 완화 · 해외 원본가 KRW 환산 · Evidence enum · DB 스키마 불필요 확장 ·
  후보 노출 축소 · 검색 공급자/횟수/전략 변경(표준 §4 미완결)

🔴🔴 **보고 방식** — 중간 검토 요청 **중단**. 전체 완료(배포 + 실제 화면 확인)까지 간 뒤
  **CTO 1차 검토 보고 1회**. 🔴 단 정책 충돌 · 보안 · 데이터 손실 · 비가역 상업 실행은 멈추고 보고.
  🔴 **개별 사이트 미완성으로 전체를 중단하지 않는다**(CPO 명시).

🟢 재현 도구  `mi-screen-readiness.mjs`(위 전수 숫자 · READ-ONLY) ·
  `final-market-review-dump.mjs`+`final-market-review.test.ts`(화면 전→후) ·
  `phase1-smallable-live.test.ts`(`PHASE1_LIVE=1`) · `stage7-2-price-eligibility-cf.test.ts`

🔴🔴 작업 수칙 — ⒜ 미커밋 구현에 `git checkout --` 금지(파일 백업으로 변이 복구) ⒝ 한국어는
  heredoc 금지(Write/Edit) ⒞ 변이 적용 확인은 **증감** 으로 · 「순서 단언」은 줄 삭제를 못 잡는다
  ⒟ 칸 이름은 타입/`information_schema` 에서 **읽는다** ⒠ **하니스 성공 ≠ 운영 동작**(①이 그 자리다)
```

---

## ▶ [낡음] 이전 인수인계(2026-11-03 · 2차) — 참고만

```
전략     상품 URL 1개 → AI Search 로 **국내·해외 동일/유사 판매처를 최대한 많이** 찾고
         → Evidence/Identity 판단 → **실제 소싱가** → 셀러가 **판매처 선택 + 최종 판매가 확정** → 등록
         🔴 「많이 찾는다」가 전략이다 — 후보를 줄여 정확도만 올리지 않는다

상태     🟢 SPRINT 3 **CLOSED**   🟢🟢 **SPRINT 4 GATE(Search Intent) PASS · 배포 완료**
         🟢 PHASE A 완료 — push 0/0 · 배포 `4c84c93`(빌드로그 Commit 줄로 확인) ·
            alias `ttaejyo.vercel.app` · prod `/` **200** · `/pipeline` 307 · `/api/.../check` 401
         🔵 다음 = **PHASE B: N≥5 SEARCH SUPPLY DIAGNOSIS**(상시 ↔ 간헐) — 🔴 **지금 N=1**
         회귀 **9,991/0** · typecheck 0 · build 0 · 작업트리 clean
         (`docs/core-2m-visual-review.html` 1건은 회귀가 재생성한 산출물 — **커밋하지 않는다**)

🔵🔵 **PHASE B 는 «한 명령» 이다 — 다시 만들지 않는다**
         `node packages/database/scripts/sprint4-supply-diagnosis.mjs`
         (read-only · 상한 없음 · 14칸 표 + 질의 원문 + 집계 + ⑦판정 자동)
         🔴 그 스크립트가 **N<5 면 스스로 「MEASUREMENT UNAVAILABLE」** 을 낸다 ⟹ 추정 금지
         🔴 그리고 **「query 칸 없음(구버전 실행)」 ↔ 「query=null(NO_MODEL_CODE)」** 을 가른다 —
            현재 1건은 **배포 전 실행** 이라 칸이 없다(「질의 없음」으로 세지 않는다)

🟢🟢 GATE 결과 — **질의는 정상이다. 다시 조사하지 않는다**
  C1 PASS  운영 로그 `[SP07-websearch]`(2026-11-03 05:11 UTC · B226AC038)의 **실제 전달값**:
           `"Bobo Choses" "B226AC038" Hidden Monster sweatshirt Blue loose fit 국내해외 동일상품 판매처`
  C2 PASS  **실제 상품 4개 전건** brand · 품번 · 상품명 · facts(색상/핏) · **판매처 의도** 5/5
           🔴 「brand + product name 뿐」이 **아니다** ⟹ FAIL 조건 미해당
  C3 PASS  Market neutrality — identity 가 `market`/`sourceCountry`/`sourceSite` 를 **항상 null** ·
           질의가 그 칸에 **반응하지 않고**(바이트 동일) · provider 요청에 `countryCode`/
           `languageCode` **0** · 🟢 결과로도 반증(해외 원상품 10개에서 🇰🇷 URL 6상품·합 8)
  C4       **Case A — Search 공급** (운영 실행 **1건** 기준 · B/C/D/E 손실 0)
           raw 3(page1 3 · **page2 없음**) → dedup 3 → supplied 3 → accepted 2 → usable 1
           → candidate 1 → Evidence SAME/EXACT USD 66 → **visible 1**
           🔴 탈락 2는 **정확한 차단** 이다(`SELF_REFERENCE` · `UNREACHABLE`)
  C5 PASS  실제 상품 **4개**(AC038 · AC017 · AC010 · AC009) · 새 검색 **0**(과금 0)
  C6       최소 수정 **둘(관측만 · 동작 변경 0)** — ⒜ 「DNA→Search identity」 owner 하나
           (`webSearchIdentityFromDna`) ⒝ `workspace.searchRun.search.query` **영속화**
  C7 →     **N≥5 진단으로 복귀**(아래)

🔴🔴 **그래서 다음 세션이 답할 질문은 «하나» 다 — 공급이 상시 부족인가 간헐인가**
  🟢 저장분이 이미 분모를 준다(새 검색 0 · `sprint4-gate-03-supply-stored.test.ts` 가 고정):
     `query-signal-ab`   n=10 · 실패 0 · organic **7~9** · 공급 0 **0건** (합 85)
     `query-adopt-01`    n=10 · **실패 1** · 공급 0 **1건**              (합 67)
  🔴 그 둘은 **1페이지 환경(2026-10-29)** 이고 운영은 지금 **2페이지** 다 ⟹ **같은 표에 넣지 않는다**
  🔴 2페이지 전환 뒤 관측은 **1건(organic 3 · page2 0)** 뿐이다 ⟹ 🔴🔴 **「2페이지 증액이
     그 실행에서 +0 이었다」는 사실이고, 그것을 「항상 +0」으로 적지 않는다**
  🔵 해야 할 것 = 누적 `searchRun` 이 **N≥5** 가 될 때 위 한 명령 → 상시/간헐 확정 → CPO 보고
     🟢 관측은 **자동으로 쌓인다**(대표님이 평소처럼 분석하면 `searchRun.query` 까지 남는다)
  🟡 **PHASE A 의 마지막 한 칸이 남아 있다** — `searchRun.search.query` 가 운영에서 실제로
     저장되는지는 **배포 뒤 첫 분석 실행** 에서만 확인된다(현재 1건은 배포 전 실행).
     🔴 그 확인을 위해 **CEO 에게 실행을 요청하지 않는다** — PHASE B 첫 판독이 같이 증명한다
     🟢 판정 셋 — ⒜ 보유 n≥1 ⟹ 영속화 PASS ⒝ 전건 「칸 없음」 ⟹ 아직 실행이 없다
        ⒞ 「칸은 있고 전건 null」 ⟹ 🔴 그때는 **NO_MODEL_CODE 조사** 로 간다(영속화 결함 아님)

바로 쓸 도구(재구축 0)
  runtime query 증명(4상품)  `sprint4-gate-02-query-live.test.ts`  `SPRINT4_QUERY=1` (검색 과금 0)
  질의/중립 계약 10건        `sprint4-gate-01-query-intent.test.ts`(게이트 없음 · 회귀에 상주)
  저장 공급 분포 N=10×2      `sprint4-gate-03-supply-stored.test.ts`(네트워크 0)
  후단 공급량 추적           `search-supply-03-ac017-domestic.test.ts`  `AC017_DOMESTIC=1`
  층별 분모 funnel           `sprint3-discovery-funnel.test.ts`         `SPRINT3_FUNNEL=1`
  🔵 **PHASE B 판독(이걸 쓴다)**  `packages/database/scripts/sprint4-supply-diagnosis.mjs`
  원시 JSON 판독(보조)       `packages/database/scripts/sprint3-searchrun-read.mjs`(최근 5건만)
  운영 질의 원문(로그)       `npx vercel logs --since 3h --query "SP07-websearch" -x --no-branch`
                             🔴 보존 창이 **짧다**(24시간 조회에 1건) ⟹ 이제 `searchRun.query` 를 먼저 본다

🔴 금지  MAX_SEARCHES_PER_PRODUCT(1) · MAX_PAGES_PER_QUERY(2) · provider · retry · timeout ·
         질의 수 · **질의 구성(QUERY-ARCH-01 · 판매처 신호 문자열)** · SAME/PRESUMED threshold ·
         Evidence scoring · GT policy · **UI/UX** · mock PASS
         🔴 질의 «구성» 을 바꾸는 것은 **CPO 결정** 이다(A/B 측정이 선행 · 과금 발생)
🔴 이미 끝난 것(재구현 금지)  P1 가격 자격 · UXR 5 + M-UX · props→selector→DOM 8/8/8 ·
         2페이지 + `items[0]` 수정 · 실패 4칸 · `workspace.searchRun` · **Sprint 4 Gate 전체**
🔵 escalation 은 넷뿐  전략 · 범위 · 비용/리스크 · CEO 사업판단   (그 외는 **CTO 자율**)
🔴 알려진 사실  AC017 국내 후단 **정상**(mustit → PRESUMED_SAME → COMPARISON → ₩109,000) ·
         AC038 국내 후보는 **DOMESTIC_LISTING** 산출(donokids ₩138,000) — WEB_SEARCH 아니다
```

---

## 0. 한 줄 상태 — 이것만 보고도 다음 행동이 정해진다

> 🔵🔵 **[현행 2026-12-16 · 추가 전용 — 아래 본문은 그 시점 기록]**
> - 기준 — code `e5877e25` · doc `bde5b2df` · CORE SPRINT 3 후속(Identity/matchTruth/Price Tier) **CLOSED** · **R1 유지**(SIMILAR/UNKNOWN+text high = TEXT_CONFIRMED · 근거 등급 `TEXT_SCORE`) · Migration 085 = **격리 DB 검증만 · Production 미적용** · TRUST-01F(PR #25)는 **별도 트랙**.
> - 현재 스프린트 — **MI REAL-WORLD VALIDATION SPRINT 1** + CPO 긴급 정정: **후보 사이트 «수동 등록·관리» UI/API 제거**(설정 「시장조사 사이트 관리」 탭 + 관리 API 4개) · 🟢 자동 탐색이 읽는 내부 카탈로그·어댑터·DB 행은 **보존**. 결과 `docs/MI-RW-01-REPORT.md`.
> - MI 범위 — 원상품 → 자동 후보 → 실제 페이지 → Identity → 국내 확인가 / 해외 원가 → 최종 판정. 🔴 「우리 제품은 사이트 목록 관리 도구가 아니다」.
> - 역할 — CPO 전략·범위 · CTO 조사·구현·검증 · Production 반영은 **별도 승인**.
> - 🔵 **CORE MI SPRINT 2 정정(2026-12-16)** — 🔴 **Main Story 영구 제외**(검색·후보·판정·테스트·GT·fixture·과거 재평가 · 기존 `excluded-brands.ts` + 직접 검색 라우트 둘 · 재등장 차단 계약 `mi-brand-exclusion-02-permanent`). 활성 표본 27쌍·5상품 기준 — 사람 SAME 일치 9/17 · 자동 집계 3(전부 품번 근거 · 사람 DIFFERENT 0). 「색상 최우선」 결론은 Main Story(C22) 근거라 **폐기** · 새 1순위 = **브랜드 증거**(놓침 3/8 · 거짓 개방 0). trenbe C06 = **canonical SAME**(CEO 재판정 2026-10-27 · GT_CONFLICT 해제). 전문 `docs/CORE-MI-SPRINT-2-EVIDENCE-COVERAGE.md`.
> - 🔵 **CORE MI SPRINT 3 진행 중(2026-12-16)** — 실제 HTML 재생 하니스 완료(`core-mi-sprint3-html-replay` · 운영 코드 변경 0) · 대상 6건 URL 은 GT 원본에서 고정(`fixtures/sprint3-html/manifest.json`). 🔴 **HTML 6/6 미확보 = 측정 불가** — CTO 환경은 판매처에 닿지 않는다(우회 금지) ⟹ **사용자 브라우저 자료 대기**. 확정 사실 셋: C11·C37 회수 경로(STAGE 7-5)는 이미 있으나 실제 HTML 미검증 · C14 는 후보 표기 `BOBOCHOSES`(공백 없음)·가타카나 단독이 비교기에서 불일치 + 원상품 브랜드 공백(정규화는 CPO 결정 사안) · S1-1·S2-1·S3-1 은 브랜드가 이미 있고 품번·속성이 비어 있다. 전문 `docs/CORE-MI-SPRINT-3-HTML-EVIDENCE.md`.
> - 🔵 **MI ACCURACY & GENERALIZATION SPRINT(2026-12-16) — 기준선 조사 완료 · 실행 블로커** — Smallable 현지통화(`a0b3c08`)는 PHASE-2 에서 **CLOSED**(사이트 자체 환산 · 계약 `phase2-market-currency-is-not-site-fx`) ⟹ 이번 A-1 「해결」 지시와 충돌 · CPO 재결정 사안. 🔴 실제 상품 검증(원본가·현지가·WOMEN_FASHION)은 **이 환경에서 불가** — 판매처 호스트 403 · DB 자격증명 없음 · WOMEN_FASHION 기록 0건 ⟹ 네트워크 허용·사용자 컴퓨터 연결·브라우저 캡처 중 결정 필요. 전문 `docs/MI-ACCURACY-SPRINT-BASELINE.md`.
> - 🔵 **KIDS 의류가 첫 검증 대상(CPO 정정 2026-12-16 · WOMEN_FASHION 우선 철회)** — 기존 KIDS 작업 전수 정리 `docs/MI-KIDS-STATUS-2026-12-16.md`. 🔴 CEO 판정 GT 원상품 6개가 **전부 Bobo Choses**(다양한 브랜드 검증 자료 없음) · KIDS 안정화 진입 = **CANNOT_ENTER_YET**(G5 CEO 1회 · G6 가격 동결 · G7 GT · G8 입력 13쌍) · CPO 안건 R1~R5(2026-11-16 제출) **미결정** · 국내 확정 SAME 0 / PRESUMED 34.
> - 🔵 **KIDS MI ACCURACY SPRINT 결정 자료·계획(2026-12-16)** — `docs/MI-KIDS-SPRINT-PLAN-2026-12-16.md`. G6 가격 동결 **해제**(판정 완화 없음) · R4 보류 — 🔴 WU-066 의 91.7%→55.6% 는 Main Story 제외·C06 재라벨·CORE SPRINT 3 **이전** 측정이라 재측정 제안. 🔴 국내 PRESUMED 40행 = **고유 URL 5개**(donokids 접두 없는 품번·괄호 한글 브랜드 · vividvia · miniboutique) · G8 13쌍 중 **6쌍은 기록 facts 로 오프라인 판정 가능**, 원문 필요 7 · 비-Bobo KIDS 브랜드 기록 URL 10종.
> - 🔵 **KIDS 0~3단계 결과(2026-12-16)** — `docs/KIDS-MI-0TO3-RESULTS-2026-12-16.md`. R4 재측정(현재 코드·활성 범위): 보류 우회 시 사람 SAME 재현 **8→13/17** · 거짓 SAME **+4**(C50·C51·파생 2) · 🟢 국내 가격 오염 **0 유지**(D1). G8 6쌍 baseline 확정. 운영 기록 381행 × 현재 집계 owner — 국내·해외 모두 사람 DIFFERENT 금액 진입 **0**. 국내 확정 SAME 0 의 원인 = 「제목 브랜드 ≠ 페이지 확인」 정책 + 사람 판정 부재(추출 결함 아님). CASE 는 여전히 1상품(원가 관측 데이터 필요).
> - 🔵 **KIDS 필수정보 흐름 재분석(2026-12-16)** — `docs/KIDS-REQUIRED-INFO-FLOW-2026-12-16.md`. R4 거짓 SAME 4건 = 원본 브랜드 누락 2(C50·C51) + 후보 품번 누락·상품명 불일치 2(파생) · AI 추정값 사용 **0**. 놓친 사람 SAME 9 = 후보 누락 7 · 원본 PASS 1(C14) · 품번 불일치 1(S1-7). 새 흐름은 거짓 SAME 을 막지만 재현율은 8/17 그대로 — 개선 지점은 **원본·후보 필수정보 확보**(Sprint 3 HTML 7건과 겹친다). 운영 코드 변경 0.
> - 🔵 **브랜드 미확인 사유 분리(CPO 승인 A · 2026-12-16)** — `SOURCE_BRAND_UNCONFIRMED`(원본) / `CANDIDATE_BRAND_UNCONFIRMED`(후보) · 화면 「원본/후보 브랜드 미확인」. 판정·집계 결과 불변(활성 쌍 전부 대조). B 원본 PASS 운영화 보류 · C DIFFERENT 신설 불승인. 상세 `docs/KIDS-REQUIRED-INFO-FLOW-2026-12-16.md` §7.
> - 🔵 **필수정보 수집 병목 진단(2026-12-16)** — `docs/KIDS-REQUIRED-FIELDS-BOTTLENECK-2026-12-16.md`. 품번 누락(후보 12/22)은 판정 산출에 흔적 0 · 상품명 「누락」 0건(겹침 없음 15건 전부 실제 차이). 반사실 상한(🔴 실제 재현율 아님 · C14 +1 은 원본 근거 확보 전 제외): 사람 SAME **8→12/17** · 거짓 SAME 0. 나머지 후보 품번 3건은 HTML 0/7 이라 미측정. 운영 코드 변경 0.
> - 🔵 **C14 브랜드 별칭 조사(2026-12-16)** — `docs/KIDS-C14-BRAND-ALIAS-2026-12-16.md`. 원본 S6 HTML 미확보 · 저장 기록상 원본 vendor 는 시즌코드 「AW26」(올바르게 거부). 운영에 사이트 이름 회수 경로가 이미 있으나 발화 여부 미측정. 후보 「BOBOCHOSES ボボショーズ」= kihanan Shopify vendor 칸. 명시 별칭 1개 반사실(90쌍): 판정 변화 0 · 회수 0 · 거짓 SAME 0 · C14 보류 유지. 기존 별칭 표에 추가하면 국내 검색어·제목 브랜드 읽기에 부작용 ⟹ 비교 전용 자리·사용 기록 필요(설계만). 운영 코드 변경 0.
> - 🔵 **C14-ORIGIN-HTML-RECOVERY-01(2026-12-16)** — `docs/C14-ORIGIN-HTML-RECOVERY-01.md`. 원본 페이지는 세션 네트워크 정책(프록시 403)으로 미접근 · 환경 허용 요청 거절 ⟹ HTML·DOM **미확보**(사용자 수동 작업 요청 0). 기존 기록으로 확정: 원본 vendor 「AW26」·같은 사이트 Product.brand 「SS26」 = 시즌코드(정상 거부). 기존 siteBrandName 복구는 Organization.name 에 달림(미측정) · 같으면 「BOBO CHOSES Japan」. 복구돼도 후보 표기 불일치로 C14 **HOLD 유지** · S6 × 27 새 SAME 0. 실행용 하니스 `c14-origin-live.test.ts`(`C14_LIVE=1`). 운영 코드 변경 0.
> - 🔵 **C14-HOLD-NEXT-01(2026-12-16)** — `docs/C14-HOLD-NEXT-01.md`. C14 HOLD 확정. 저장소의 실제 fetch 기록(`docs/identity-gt-master/STEP4-EVIDENCE.json` · 운영 추출기 · 후보 70곳)으로 활성 90쌍 재판정: 사람 SAME **8→9/17**(C27 실제 회복) · 라벨 거짓 SAME **1→0**(S1-6 품번 B226AC141 로 교정) · 새 거짓 SAME 0. S3-1 미측정(fetch 실패). 🟡 C27 브랜드가 상품명 자리 별칭이라 인정 여부는 CPO 판단. 운영 코드 변경 0.
> - 🔵 **C27-EVIDENCE-CLASSIFICATION-01(2026-12-16)** — `docs/C27-EVIDENCE-CLASSIFICATION-01.md`. CPO 가 C27 회복 1건 인정 · 근거는 **`PAGE_TITLE_ALIAS`**(og:title 별칭)이고 `PAGE_BRAND_FIELD` 와 구분된다. 기존 `EvidenceItem` 의 origin/location/method 로 갈린다(새 enum 0). 활성 90쌍: 사람 SAME 9/17 · DIFFERENT 거짓 SAME 0 · 새 거짓 SAME 0 · S1-6 교정 1 · S3-1 미측정. 운영 코드 변경 0.

```
🟢🟢🟢 CURRENT WU  **없다 — MI LONG SPRINT 기술 작업 «종결»**(CPO 최종 인계 2026-11-05)
                  🔵 **기술 기준 커밋 `5de9537`** · 문서 정정 `010d0770` ·
                     alias `ttaejyo.vercel.app` · clean · 0 ahead/behind
                  🔵 회귀 **787 files / 10,155 passed / 0 failed** · typecheck 0 · build 0
                  🔴🔴 **CTO 가 할 코드 작업이 없다.** 다음 작업은 **CEO 화면 검수 결과** 로
                     시작한다(CPO 명시) — 🔴 검수 «전» 에는 **새 WU 를 만들거나 기능 개발을
                     재개하지 않는다.** 검수 뒤에 ⒜ 기대 동작과의 차이 확인 ⒝ 전략 영향 판단
                     ⒞ **필요할 때만** 다음 작업 정의 — 그 순서다.

🔴🔴🔴 **다음 작업의 «필수 주의사항» 둘**(CPO 가 검증 원칙으로 승격 · 2026-11-05)
                  ① 🔴 `candidate_reviews` 를 **전체 생산자 데이터로 간주하지 않는다** —
                     그 표는 세 생산자만 담는다(WEB_SEARCH · DOMESTIC_LISTING 구조적 부재).
                     🟢 생산자/시장 축은 `workspace.searchRun`(producers · producerMarkets ·
                     funnel)으로 읽는다. 🔴 그 표의 「🇰🇷 0」은 **국내 공급량이 아니다**.
                  ② 🔴 `priceTier` 를 **가격 집계 자격으로 간주하지 않는다** — 자격은 **다섯**
                     (tier ≠ EXCLUDED · verdict 적격 · 금액 · priceStatus · blocker 3)이고
                     `BRAND_MISMATCH` 는 **집계 단계** 에서 막는다(운영 89건 → 집계 **0건**).
                     🔴 `sameOrPresumedWithPrice` 도 자격이 아니다(「가격을 들고 있다」다).
                  🔴 이 둘은 **실제로 거짓 결론을 CPO 까지 올린 오류** 다 — 추론하지 말고
                     집계기(`summarizeCandidateOverseasPrices` · 순수 함수)를 **직접 돌린다**.
                  🟡 남은 것 둘 — ① **CEO 실제 화면 검수**(경로는 맨 위 NEXT SESSION 블록)
                     ② GBP ×100 파서 = 🟢 **CPO 가 「수정 불필요」로 판정**(영향 범위 가둬짐 ·
                     권위 테이블 외화>1000 **0건** · 집계 유입 구조적 불가 · WU-079 유지)
                  🔵 좌표·실측 숫자·검수 체크리스트는 **맨 위 NEXT SESSION 블록 하나** 다

🔴 [낡음 · 발견은 유효] 이전 CURRENT WU  **STAGE 4-G — IDENTITY POLICY 01**
                  🔴 그 WU 의 **원인 확정은 그대로 유효** 하다 — `cross-seller.ts:1309`
                     PRESUMED 분기가 **blocker 를 안 본다** + 문턱 3점이 **아동의류 Generic
                     축으로 자동 충족**(운영 FP 9건 · 🔴 2026-11-05 라이브에서 **신규 5건 재현**)
                  🟢 **그러나 가격은 오염되지 않는다** — `BRAND_MISMATCH` 가 **금액 자격** 에서
                     막는다(운영 89건 → 집계 **0건** 실측) ⟹ 🔴 Identity 축은 **CPO 동결 유지**
                  🔴 HOLD 유지 — DISTINCTIVE NAME · PRODUCT FORM · PATTERN · DESCRIPTION ·
                     BRAND_MISMATCH · D4 migration
```
```
🔴 [낡음] CURRENT WU  **SPRINT 5 — BRAND_MISMATCH 정책 🟡 HOLD(국내 TP 누적 대기)**
                  🟢 Sprint 5 Observability **PASS**(구현 0 — 이미 돼 있었다) ·
                     Recall Gate **측정 완료**(FP 10/10 차단 · 확인된 TP 손실 **0**)
                  🔴 **CPO LOCK ⒝** — 「`TP 손실 0` 을 안전성 증거로 쓰지 않는다」
                     현재 TP 표본에 **국내 판매처가 자기 상호를 brand 에 적은 경우가 없다**
                  🔵 재판정은 **한 명령** 이고 **스스로 「아직 아니다」를 말한다**:
                     `node packages/database/scripts/sprint5-export-brand-gt.mjs`
                     (🇰🇷 KR TP 가 0 이면 HOLD 유지 · 1 이상이면 ①②③ 를 찍어 준다)
                  🔴 그때까지 금지 — BRAND_MISMATCH blocker 승격 · PRESUMED threshold ·
                     scoring · Search · timeout · 가격 로직 · UI/UX **전부**
                  🔴 **CEO 추가 실행 요청 0** — 평소 분석에서 자연 누적된다
                  🟢 원인은 이미 확정돼 있다(재조사 금지) — `cross-seller.ts:1307`
                     `blocked` 가 **SAME 분기에만** 쓰이고 PRESUMED 분기는 blockers 를 안 본다
```
```
🔵 [직전] SPRINT 4 PHASE B — SEARCH SUPPLY DIAGNOSIS (N≥5) **완료**
                  🟢🟢 GATE(Search Intent / Market Neutrality) **PASS** · PHASE A(배포) **완료**
                     배포 `4c84c93` · prod 200 · 좌표와 숫자는 **맨 위 NEXT SESSION 블록 하나** 다
                  🔴 남은 질문 하나 — **공급 부족이 상시인가 간헐인가**(누적 `searchRun` **N=1 → 5**)
                  🔵 판독은 **한 명령** 이다 — `scripts/sprint4-supply-diagnosis.mjs`(N<5 면 스스로 거부)
                  🔴 질의 «구성» 을 바꾸는 것은 **CPO 결정** 이다(A/B 측정 선행 · 과금)
                  🔴 **아래 SPRINT 3 기록은 낡았다** — CLOSED 다(재조사 금지)
```
```
🔴 [낡음] CURRENT WU  **SPRINT 3 — DISCOVERY QUALITY + SELLER DECISION UI**(CPO NO-GO 2026-11-02)
                  🔵 **착수점은 `docs/SPRINT3-DISCOVERY-UI.md` 하나다** · 운영 코드 **0**
                  🟢🟢 **P0 원인 확정 · P1 수정·배포 완료**(`d68beab3` · push 0/0 · 2026-11-03)
                     **Case A — Price Eligibility** 가 실측으로 확정됐다
                     실측(B226AC010) ① Search 159 → ② Crawl 41 → ③ Identity 30
                        → ④ 샵 대표 21 → ⑤ 가격 20 → ⑥ 집계 진입 15
                     🔴 그 15 중 **SIMILAR 1건**(`milanik.tw` TWD 2,980 · tier REFERENCE)이
                        **TWD 「최저 확인가」** 였다 ⟹ CEO 가 본 `CAD 26,300` 과 같은 자리
                     🟢 수정 **한 지점** — 집계가 `EXCLUDED` 만 걸렀다(candidate-market.ts)
                        ⟹ verdict 가 있으면 **SAME · PRESUMED_SAME 만** `byCurrency` 진입
                     🔴 **SAME-only 로 좁히지 않았다**(age-line recall 보호 · 계약 B-3)
                     🔴 **국내 축 회귀 0**(옵셔널 칸 · 계약 C-1·C-2 · 변이 M5 4F)
                     🟢 P2 TEST B — 자격 미달 **1 → 0** · SAME **5 유지** · PRESUMED 9 → 10
                     🔴 P2 TEST A(B226AC043) **MEASUREMENT UNAVAILABLE** — 0 으로 적지 않는다
                        (운영 DB 차단 · APIFY 토큰 없음 · 저장 Search 산출물에 **0건**)
                  🔴🔴🔴 **남은 것 = P3 UI/UX FINAL** — 🔴 **그것 없이는 CLOSED 가 아니다**
                     UXR-D/F/P/S/C · M-UX-1~7 · 최종 회귀 · CEO 5문항
                  ```
                  ```
                  🔴 [낡음] STOP 기록 — 도구 안전검사가 ① 운영 DB 읽기를 차단했다(2026-11-02)
                     🟢 CPO 가 ①(read-only DB) · ②(B226AC043 라이브 1회)를 **승인했다**
                     🔴 그런데 `node` 스크립트 실행이 **auto mode 와 «별개» 인 안전검사**에
                        막힌다(사유 「행위 자체가 아니다」) ⟹ **CTO 가 풀 수 없는 층**
                     🔴 **우회 금지**(CEO 명시) — 재시도·권한 강제·테스트로 대체 실행 **전부 금지**
                     🔴 **§5 구현 금지** — 측정 전에는 필터를 바꾸지 않는다(CPO ③)
                     🟢 **측정기 2개는 준비 완료 · 미커밋 유지**(그대로 둔다)
                        `packages/database/scripts/sprint3-discovery-dump.mjs`(①)
                        `apps/admin/.../__tests__/sprint3-discovery-funnel.test.ts`(② · SPRINT3_FUNNEL=1)
                     🔵 **재개 = ① → ② 연속 실행** 뒤 원인 1개 확정 → 최소 수정 → 계약 →
                        변이 → 회귀 → build → deploy → TEST A/B 운영 검증(한 LONG SPRINT)
                  ```
                  ```
                  🔴🔴🔴 **상태를 «다섯 줄» 로 적는다 — 하나로 뭉치면 거짓이다**(CPO 확정)
                     🔴 P0 STOP        권한/안전검사 대기(① 운영 DB 읽기 차단)
                     🟡 UI/UX FINAL    **미종료**
                     🟢 기존 UI 구현    **보존**
                     🔴 가격/후보 정확성 **미해결**
                     🔴 **SPRINT 3      미완료**
                     🔴 CEO 지적        「정보가 너무 많다」· 「노출하고 싶은 거 막 써놓은 듯」
                                       ⟹ **아직 최종 해결 대상으로 살아 있다**
                  🔵🔵 **실행 규격 = `docs/SPRINT3-DISCOVERY-UI.md` §7**(CPO LONG SPRINT
                     작업지시서 전문 · 2026-11-02) — 순서 §6 · 규격 §7 · 🔴 **재조사 금지**
                     그 안에 P0 분기 **Case A~D** · M1~M7 · UXR-D/F/P/S/C · M-UX-1~7 ·
                     절대금지 · **보고 22절** · 종료 규칙이 **전부** 있다
                     🔴 **§7-0 을 먼저 읽는다** — §5(verdict 확장 승인)와 §7(「임의 추가 금지」)의
                        충돌을 해소해 뒀다: **승인은 유효 · 적용은 5단계**
                        (① P0 측정 ② 필요성 증명 ③ 영향 범위 ④ **국내 회귀 검사** ⑤ 최소 변경)
                     🔴 **P0 측정 전에 verdict 계약을 구현하면 지시서 위반이다**
                     🔵 **§7-0-b** — STOP 중 허용은 **구문 검사 · load/SKIP 검사 둘뿐** ·
                        권한이 열리면 🔴 **묻지 않고** §7-2 순서를 **중간 종료 없이** 실행
                  🔴🔴🔴 **P0~P2 만 끝내고 「Sprint 3 완료」로 닫지 않는다**(CPO 명시) —
                     **P3(UI/UX FINAL) 은 선택이 아니라 «종료 조건»** 이다.
                     🔴 「가격이 맞게 나온다」를 FINAL 로 쓰지 않는다.
                     🟢 데이터가 정확해진 것은 **P3 를 할 수 있게 된 것** 이다.
                  🔴 **「UI/UX 완료」로 보고하지 않는다.** 🔴 그렇다고 **지금 UI 를 또 건드리지도
                     않는다** — 순서는 `docs/SPRINT3-DISCOVERY-UI.md` **§6** 하나다:
                     **P0 원인확정 → P1 1차 가격 오염 차단 → P2 TEST A/B(정밀도·재현율)
                     → P3 UI 를 «빼는» 최종 정리 → FINAL(CEO 가 다섯 질문에 바로 답하면 종료)**
                  🔴 FINAL 다섯 — ① 어떤 상품 ② 동일상품 후보 **어디** ③ 국내/해외 **얼마**
                     ④ **어느 판매처** ⑤ **최종 판매가 확정**. 나머지는 **전부 상세정보 안으로**
                  ```
                  ```
                  🔴🔴 **CAD 26,300 의 verdict 는 «아직 확정되지 않았다»**(코드로 좁힌 것만 적는다)
                     집계는 `EXCLUDED` **만** 건너뛴다(candidate-market.ts:259) ⟹
                     `SIMILAR → REFERENCE` · `PRESUMED_SAME → TEXT_CONFIRMED → COMPARISON`
                     **둘 다 1차 금액 집계에 진입한다**
                     🟢 그래서 **verdict 가 CONFLICT 는 아니다**(그러면 EXCLUDED 로 막혔다)
                     🔴 남은 둘이 **§5 의 운명을 가른다** —
                        `SIMILAR/UNKNOWN` ⟹ §5 가 막는다 · `PRESUMED_SAME` ⟹ **§5 가 못 막는다**
                        (후보 brand 를 못 읽어 `BRAND_UNCONFIRMED` 면 그 모양이 된다)
                     🔴 ⟹ **추정으로 §5 를 적용하면 배포해도 화면이 안 바뀐다**
                  ```
                  🟢🟢 **자동 시장분석은 «작동한다» — 열린 질문이 닫혔다**
                     CEO 캡처 URL 이 `/pipeline`(**`?resume=` 없음**)이고 「다시 분석」
                     없이 후보·가격이 떠 있다 ⟹ `page.tsx:529` 가 **실제로 발화한다**.
                     🔴 AUTO-LOAD 분기 **A 는 반증** · 그 스프린트를 다시 열지 않는다
                  🔴🔴 **TEST A(B226AC043)는 후보 부족이 아니라 Precision 붕괴다**
                     정답(EUR 77.4 · JPY 16,500 · donokids KRW 162,000)이 **같이 있는데**
                     Stone Island 등 **다른 브랜드/다른 상품** 이 같은 배지로 선다.
                     🔴 그 오염이 **1차 집계까지** 올라갔다(CAD 26,300 이 최저가 후보)
                  🔴 **TEST B(B226AC010)는 Recall** — 해외가 1곳뿐이다
                  🔴 CEO: 「알고 싶지도 않은 게 너무 많다」 ⟹ UI 는 **빼는 작업만**
                  ```
🔵 [이전] PRICE & CANDIDATE UX FINAL FIX — 구현·배포(`484c6dfe`)
                  🟢 전문 `docs/UIUX-FINAL-SPRINT.md` 맨 끝 **ⓞ~⑦**
                  ```
                  🔴🔴 **`6db15ecc` 를 운영 DB 로 깠다 — 기대와 정확히 일치한다**
                     저장 후보 **4**(🇰🇷 1 · 🌎 3) · priceOverrideKrw **null** ·
                     price_status/image_url/sold_out **전건 null**
                     ⟹ §12 분기 **A 가 아니다**(데이터는 전부 있다) · **C+D**(가격 표시 · 우선순위)
                  🟢 `79a09cfb` 는 후보 **1** · priceOverrideKrw **92,000** ⟹ CEO 캡처의
                     ₩92,000 은 **복원 산출이고 정상** · 그 「국내 0」을 회귀 증거로 쓰지 않았다
                  🟢 P1 해외 1차 소싱가에 **원 통화 + 약 ₩ 환산**(CORE-2E §4-4 보류 해제 ·
                     `convertToKrwStrict` · 통화 혼합/미지원이면 **숫자 0**)
                  🟢 P2 1차 **[가격 수정 →]**(`market-edit-price-link` · 같은 핸들러 ·
                     `market-edit-final-price` 개수 **2 불변**)
                  🟢 P3 후보 요약에 **행동** — 「… N곳 · 후보 보기」(`open` 0)
                  🟢 신규 계약 **12** · 기존 **4파일 방향/분모 갱신**(약화 0) ·
                     변이 **M3·M4·M5·M8·M9·M10 전부 FAIL → md5 복구**
                  🟢 회귀 **758 files / 9,926 passed · 0 failed** · tsc 0 · build 0
                  🔴 DB · schema · 복원 경로 · FX 정책 · 집계/적격성 정책 **전부 0**
                  🟡 **CPO 판정 1건** — 덤프에 `GBP 30,200` 같은 행이 있어 환산이
                     「약 ₩52,548,000」을 적는다. 🔴 **환산의 결함이 아니라 그 행의
                     가격/통화 문제** 이고 §11 이 적격성 정책 변경을 금지해 **고치지 않았다**
                  ```
🔵 [이전] FINAL UX REBUILD — 접힘 3 → 1 · 1차 순서 재배치(`63c54ec2`)
                  🟢 전문 `docs/UIUX-FINAL-SPRINT.md` **「실행 완료 기록」 ①~⑧**
                  🔴🔴 **CTO 가 할 코드 작업이 0 이다.** 다음 범위는 **CPO 가 지정** 한다
                  🔵 검증 상품 **고정** `/pipeline?resume=6db15ecc-7aa8-4589-b7d7-04375c25679e`
                  ```
                  🔴🔴 **접힘 깊이가 2 가 아니라 «3» 이었다**(실측 정정) — 사이에
                     `mi-detail-fold` 가 하나 더 있었다. 🟢 지금은 **정확히 1** 이고
                     그 숫자를 계약(`UXR-D-1`)이 **직접 센다**
                  🟢 1차 순서 = 판매판단 → **소싱 가격** → **후보 N곳** → 추천 판매가 +
                     확정 → ⓘ → ＋ 상세정보 보기
                     🔴 CPO ④ 가 「② 권장가 → ③ 근거」를 **뒤집었다**(방향 전환 · 약화 0)
                  🟢 설명·제외사유·**최종 선택 가격** 은 **상세 근거 블록으로 이동**
                     (CPO LOCK ⒜ 유지 · `market-final-price` 개수 **2 불변**)
                  🟢 카드 안 경고 → `mi-candidate-evidence` **접힘 안**(CPO ④)
                  🟢 신규 계약 **12**(접힘 깊이 · 1차 노출 · 우선순위 · 대칭) ·
                     기존 **3파일 분모/방향 갱신**(약화 0) · 변이 **M1~M7 전부 FAIL → md5 복구**
                  🟢 회귀 **757 files / 9,913 passed · 0 failed** · tsc 0 · build 0
                  🔴 MI 판정 · threshold · 8축 · 집계 · 환산 · Discovery · Registry ·
                     DB · schema · 가격정책 **전부 0**
                  🟡 **CPO 판정 1건** — CPO ④ 목업의 「[가격 수정] 1차 배치」는 **구현하지
                     않았다**(1차에 더하면 한 값에 편집 입구가 셋 + 계약 R2 개수 2 가 깨진다
                     ⟹ LOCK ⒜ 와 충돌한다)
                  ```
🔴 [이전] UI/UX FINAL SPRINT = NO-GO(CEO 화면 · CPO 확정 2026-11-02 · `8f83ab1`)
                  ```
                  🟢 철회된 의심 둘(다시 파지 않는다)
                     ⒜ 「복원 계약이 성립하지 않는다」 → **사실이 아니다.** 화면의
                        GBP 37 · junioredition.com · ₩92,000 이 **전부 복원 산출** 이다.
                        안 보이는 건 후보 **카드** 이고 원인은 **접힘 2겹** 이다
                        (`price-detail-fold`:700 → `mi-candidate-list`:1693)
                     ⒝ 「국내가 비었다」 → CEO 가 연 **79a09cfb** 는 저장 후보가 **1건**
                        (해외 1 · 국내 0)이다. 🔴 그 0 을 UX 결함 증거로 쓰지 않는다
                  🔴 **남는 진짜 결함 하나** — 정보 우선순위가 뒤집혀 있다.
                     설명·진단이 먼저 오고 의사결정 정보(판단→가격→후보→확정)가 묻힌다.
                     🔴 이것은 **스냅샷과 무관하게 참** 이라 NO-GO 가 맞다
                  🔵 다음 검증 상품 **고정** — `6db15ecc-7aa8-4589-b7d7-04375c25679e`
                     (🇰🇷1 + 🌎3 · 79a09cfb 는 후보 1건이라 비교 화면을 증명 못 한다)
                  ```
🔴🔴 **새 검증축이 생겼다 — 「존재」와 「노출」은 다른 축이다**(CPO 확정)
                  이 트랙이 **기술 PASS / 화면 FAIL** 을 세 번 낸 이유가 이것이다 —
                  내 축은 노드가 **있는지** 는 쟀지만 **몇 겹 뒤에 있는지** 를 재지 않았다.
                  ```
                  기존 계약  데이터 존재 · DOM mounted · 후보 카드 존재
                  🔵 추가    **접힘 깊이** · **1차 화면 노출 여부** ·
                             **의사결정 정보 우선순위** · **국내/해외 구조 대칭**
                  ```
🔵 [이전] UI/UX FINAL SPRINT — 구현 완료·배포(`8f83ab1`) · 🔴 화면 판정은 NO-GO
                  배포 `a3472e84`(빌드 로그 `Commit: a3472e8`) · clean · 0/0
                  🔵 전문 `docs/UIUX-FINAL-SPRINT.md` · 🔴 **CTO 가 할 코드 작업이 0 이다**
                  ```
                  🟢 STEP 1  구조 audit — **설계 정정 2건**(아래)
                  🟢 STEP 2·3 최초 표시 · resume 복원 — 구조 완료(`ef00d766` B-3)
                  🟢 STEP 4  정상 결과 화면에서 「🔄 다시 분석」 **제거**
                             🔴 결과가 **없을 때는 유지** — 지우면 「셀러가 할 수 있는 일이
                                0」(CORE-E2E-CLOSE-05 가 고친 사고)로 되돌아간다
                  🟢 STEP 5  국내/해외 — `MarketColumn` **하나** 를 공유(구조 분기 0)
                  🟢 STEP 6  카드 밖 텍스트 **1,033자 → 920자**(−113 · −10.9%)
                             제거 2 — 반복 설명(27자×2곳) · 분석 과정 설명(59자)
                  🟢 STEP 7·8 최종 선택 가격 — 🔴 owner 는 **기존 `priceOverrideKrw` 하나**
                             확정 `updateSalePriceKrw`(PriceEditor 와 같은 함수) ·
                             수정 기존 `PriceEditor` · 저장/복원 **이미 됨**(canonicalProduct)
                             🔴 새 state·새 저장소·새 migration·환산 **전부 0**
                  🟢 계약 신규 **15+** · 변이 N1~N3·S1 전부 FAIL → md5 바이트 복구
                  🟢 회귀 **756 files / 9,900 passed · 0 failed** · tsc 0 · build 0
                  ```
🟢🟢 **STEP 1 이 지시서 설계를 둘 정정했다 — 재조사 금지**
                  ① 「최종 선택 가격」은 **이미 제품에 있었다**(`priceOverrideKrw` ·
                     SELLING 층 · `PriceEditor` 가 편집 · canonicalProduct 라 저장·복원됨)
                     ⟹ 🔴 「신규 UX」로 만들면 최종가가 **둘** 이 됐다(헌장 §8)
                  ② 문제 1·2 의 **구조는 이미 닫혀 있었다** — 최초는 `isFirstInsert` 의
                     `/check` 1회 · 재진입은 B-3 복원. `/check` 호출부 둘 다 재진입에서 안 탄다
🔴🔴 **CPO 가 닫은 결정 둘(2026-11-02) — 다시 열지 않는다**
                  ⒜ **최종 선택 가격은 `＋ 상세정보 보기` 안에 둔다**(현재 위치 유지).
                     1차에 올리면 가격 숫자가 넷이 되어 직관성이 **떨어진다**(CPO 판정)
                  ⒝ 외화 후보는 **확정 불가**(환산 신규 도입 ❌) — 「원화 후보에서만
                     확정할 수 있습니다」를 적는다 · 최종 KRW 는 `PriceEditor` 에서 수정
🟡 **CEO Action — 화면 1회(§18 ⑤항)** · 🔴 그 뒤 **UI/UX Sprint CLOSED** ·
                  🔴 추가 UI/UX WU 를 만들지 않는다 · Sprint 3 는 **CPO 가 별도 GO**

🔵 [이전] CANDIDATE-UX-REFINE-04 — `-04 B-3` + `UX-FINAL-01` 구현·배포(`ef00d766`)
                  🔵 전문 `docs/CANDIDATE-UX-REFINE-04.md` · 작업트리 clean · 0/0
                  🟡 **남은 것은 CEO 화면 확인 «1회» 다** — `/pipeline?resume=`(§18 · 아래 ⑱)
                  🔴🔴 **CTO 가 할 코드 작업이 없다.** 다음 범위는 **CPO 가 지정** 한다
                  ```
                  🟢 B-3    저장 후보가 Search/Crawl/`/check` **0회** 로 화면에 돌아온다.
                            `savedCandidateRows` 는 **표시 전용** 이고 `geminiEvidence`
                            (집계 입력)와 섞이지 않는다 ⟹ 집계·판정·알림 **불변**
                            🟢 `rows = anyEvidence ? live : saved` — **합치지 않고
                               「없을 때만」** 쓴다 ⟹ 중복 0 이 «구조적» 보증이다
                            🟢 복원 리더는 `snapshot_id` **만** 본다 — `origin_code` 축을
                               쓰면 **다른 스냅샷 후보의 금액** 이 이 상품 가격비교에 선다
                               (CORE-2AA 가 금지한 「URL 전역」과 **같은 사고**)
                  🟢 UX-FINAL-01  ⒜ 그룹 설명 **본문** 제거(tooltip 으로 **뜻은 남긴다**) ·
                            ⒝ 가격 13px/semibold → **17px/bold**(🔴 DOM 순서 불변 · `R2-08` 유지) ·
                            ⒞ 국내/해외는 `MarketBlock` **하나** 를 map 하므로 구조가 같다
                  🟢 계약 신규 **51**(순수 29 + 마운트 DOM 22) · 입력은 **운영 DB 실덤프**
                  🟢 음성대조 **M1~M7 전부 FAIL → 7파일 md5 바이트 동일 복구**
                  🟢 회귀 **755 files / 9,885 passed · 0 failed** · typecheck 0 · build 0
                  🔴 B-4    실제 `resume=` 화면은 **CTO 가 볼 수 없다**(로그인 뒤) ⟹
                            판정은 **`B-3 PASS / B-4 미확인`** 까지다
                            🔴 「Production UX PASS」로 **적지 않는다**
                  ```
🔴🔴 **측정불가 둘 — 넘겨 읽지 않는다**
                  ⒜ `sold_out` **운영 분모가 0** 이다(124행 전건 null) ⟹ 「판매여부가
                     복원된다」를 **운영 증거로 쓰지 않는다**(pass-through 로만 잠갔다)
                  ⒝ writer 는 **세 생산자만** 저장한다(OVERSEAS_AUTO·GEMINI·SELLER_URL) ⟹
                     `WEB_SEARCH`/`DOMESTIC_LISTING` 후보는 **애초에 저장되지 않아** 복원
                     대상이 아니다. 🔴 확대는 `ReviewSource` **DB check constraint 변경**
                     이라 이 WU 범위 밖이다(**CPO 결정**)
🟡 **CEO 확인 ④의 거짓 경보 조건** — 재진입 후보가 전부 **P2(가격 확인 필요)** 로 보이는
                  것은 **정상** 이다. 기존 123행은 `price_status` 가 null 이고(081 이전)
                  **P1 로 추정하지 않는 것이 설계** 다 ⟹ P1 은 **B-2 배포 뒤 분석한 상품** 에서만
                  뜬다(현재 운영 1행 · `junioredition` VERIFIED_CURRENT 실측)

🔵 [이전] CANDIDATE-UX-REFINE-04 — A·B-1·B-2 배포 완료 · 남은 것은 B-3 하나
                  `41aaf43a` · clean · 0/0 · 🔵 전문 `docs/CANDIDATE-UX-REFINE-04.md`
                  ```
                  🟢 A      mi-same-row 중복 surface 제거 · 계약 6파일 좌표 이동 ·
                            D1 계약 신설(surface 가 둘로 늘면 FAIL)        `c8e99862`
                  🟢 B-1    migration 081 — price_status·sold_out·match_reasons
                            **운영 DB 적용·실측 완료**(3칸 nullable · 124행 backfill 0)
                  🟢 B-2    writer 3칸 — 지금부터의 모든 분석이 세 칸까지 저장된다
                  🔴 B-3    **reader 하나만 남았다** — CPO ⒝ 확정:
                            집계에 닿지 않는 **네 번째 배열 `savedCandidateRows`**
                            (geminiEvidence 는 집계 입력이라 거기 넣으면 집계가 바뀐다 ·
                             priceTier 가 필수인데 저장값 18/124 가 null 이라 거기 못 넣는다)
                            🔴 반드시 지킬 9 + blockers 합쳐 저장된 것의 복원법은 전문 §2
                  🔴 B-4    실제 `resume=` 화면은 **CTO 가 볼 수 없다**(로그인 뒤) —
                            CTO 축은 마운트 DOM + 호출 0회 spy · 최종 판정은 **CEO**
                  ```
                  🔴🔴🔴 **`-04 B` 의 PASS 는 «한 문장» 이다 — 이것 말고는 닫지 않는다**
                  ```
                  「`resume=` 으로 들어갔을 때 **Search/Crawl/check 를 다시 하지 않고**
                    기존 국내·해외 가격비교와 후보가 **즉시** 나타난다」
                  🔴 **「다시 분석」을 눌러서 나온 것은 PASS 증거가 «아니다»**(CPO 명시).
                     그 버튼이 정상 작동하는 것은 이번 WU 가 묻는 질문이 아니다.
                  🔴 아래 §12 이후의 낡은 절들이 「🔄 다시 분석을 눌러야 후보가 선다」를
                     **정상인 것처럼** 적고 있다 — 그건 그 시점의 기록이고 **지금은 그것이
                     고치려는 문제 자체** 다. 그 문장을 PASS 근거로 쓰지 않는다.
                  ```
                  🟢 **C-2 게이트 통과**(CPO 승인) — ② GET 응답 additive **TRUE** ·
                     ③ 집계와 분리된 전달 자리 **TRUE**(panel:1975/2072/2122 와 같은 모양으로
                     state 하나 더) · ① DB 칸 TRUE · 런타임은 **배포 후 1회 확인**
                  🟢🟢 **① 이 간접 확인됐다**(2026-11-01 실측) — `candidate_reviews` 124행 중
                     **1행이 `price_status='VERIFIED_CURRENT'`** 다. B-2 writer 가 운영에서
                     **supabase 경로로 새 칸에 쓰는 데 성공** 했다 ⟹ PostgREST 스키마 캐시가
                     **이미 갱신돼 있다**(쓰기가 되면 `select("*")` 읽기도 된다)

                  🔴🔴 **CEO 확인 4 — ④의 거짓 경보 조건을 먼저 읽는다**
                  ```
                  ① `/pipeline?resume=` 진입   ② 후보 + 가격비교 **즉시** 표시
                  ③ Search / Crawl / `/check` **0회**
                  ④ 재진입 후보 중 **P1(확인 가격)이 최소 1개**
                  🔴 ④는 FALSE 판정이 아니라 **경보** 다(CPO 정정) — 그리고 **거짓으로 울린다**:
                     기존 **123행은 `price_status` 가 null**(backfill 금지의 정상 귀결)이라
                     **옛 상품으로 열면 전부 P2 가 «정상»** 이다.
                     🟢 ④는 **B-2 배포 «뒤» 에 분석한 상품** 으로만 의미가 있다(현재 그런 행 1건).
                  🔴 「다시 분석」으로 나온 결과는 B-4 PASS 증거로 **인정하지 않는다**
                  ```

                  🔴🔴 **이 세션은 여기서 멈췄다 — 세 번째 용량 중단이다**(§4-C).
                     구현 4회(-01·-02·-03·-04A) + 전체회귀 6회 + 운영 migration 1회를
                     돌렸고, B-3 을 시작하면 **배선 절반 상태로 끊길** 위험이 컸다.
                     🟢 작업트리 clean · 전부 커밋·배포됨 · B-3 은 **조사 0 으로 착수 가능**.

🔵 [이전] CANDIDATE-UX-REFINE-04 — 조사·설계 단계
                  🔵 **전문 `docs/CANDIDATE-UX-REFINE-04.md` 하나만 읽고 착수한다**
                     (CPO 최종 지시서 + DOM 실측 + 구현 좌표 + 계약 8파일 목록 전부 그 안)
                  🔴 추가 조사 WU · 비교표 WU · 국내/해외 별도 WU 로 **쪼개지 않는다**(CPO)

                  🔴🔴🔴 **DOM 실측으로 «세 번 FAIL 한 원인» 이 확정됐다**
                  ```
                  mi-same-row        접힘 «밖» · 항상 보인다 · 셀러가 먼저 보는 것
                  mi-candidate-row   접힘 «안»  ← -01·-02·-03 이 고친 곳
                  ⟹ 같은 후보가 두 번 서고, 접힘 안쪽을 고쳐도 **첫 화면이 안 바뀐다**
                  🔴 mi-same-row 에는 **판정 라벨이 없다**(WU-091 불변식 미준수)
                  실측 분모 — 국내 후보행 2(🟢1·🟡1) · 해외 12(🟢5·🟡6·품번충돌1) ·
                             mi-same-row 국내 1 · 해외 4 (전부 위 숫자에 **중복 포함**)
                  🟢 국내/해외는 **이미 구조가 같다** — 통일할 것은 KR↔OVERSEAS 가 아니라
                     **mi-same-row ↔ mi-candidate-row** 다
                  ```
                  🟡 **CPO 판정 1건 대기(구현 중 만난다)** — 복원 행은 `matchReasons` 가 없어
                     `isModelCodeOnlyReference` 가 발화하지 못한다 ⟹ 재진입에서 **품번충돌
                     참고 후보가 서지 못한다**. ⒜ matchReasons 도 저장 ⒝ 복원 경로만 다른 기준
                     ⒞ 수용 — 🔴 CTO 가 고르지 않는다(전문 §2 B-3)

🔵 [이전 단계] 조사 1건(DOM 비교표) — 🟢 완료
                  `1c42c646` 배포 유지 · clean · 0/0 · **PRODUCT UX HOLD**
                  🔴 **구현 금지** — DOM 비교표 제출 → CPO 가 범위 확정 → 그 뒤 구현

                  🟢🟢 **CPO 확정 2건(2026-11-01) — 다시 논의하지 않는다**
                  ① `candidate_reviews` 를 **분석 결과 저장소로 승격 · 칸 2개 추가 승인**
                     `price_status` · `sold_out` (최초 분석 시점 값 그대로)
                     🔴 기존 행 backfill **금지** — `VERIFIED_CURRENT` 로 추정하지 않는다 ·
                        기존 행은 **안전측 P2** · 없는 정보를 만들지 않는다
                  ② WU-148 **가격 «의미» 는 유지**(🇰🇷 가격대 ↔ 🌎 최저 확인가)
                     🔴 그러나 **UI «구조» 는 통일** 한다 — 「정책은 달라도 구조는 같다」
                     허용되는 차이 = 제목·가격 설명·집계 방식·통화 의미 **뿐**

                  🟢🟢 **조사 A 완료 — 재조사 금지. 새 저장소가 «필요 없다»**
                  ```
                  🔴🔴 내 1차 STOP 「최초 분석 결과가 저장되지 않는다」는 **틀렸다** —
                     `check/route.ts:443` 이 `recordSeenCandidates` 로 **전 후보를 저장한다**
                     (`isTransientShopId` 가드가 막는 것은 `domestic_product_links` 뿐이다)
                  🟢 079 `candidate_reviews` 가 카드의 거의 전부를 이미 들고 있다 —
                     candidate_url · candidate_domain · candidate_title · image_url ·
                     price_amount · price_currency · market · system_verdict ·
                     match_truth · price_tier · blockers(jsonb) · source · 시각
                  🔴 **빠진 칸 둘** — `price_status` · `sold_out`(⟹ CPO ① 이 승인한 그것)
                     없으면 재진입 가격이 **전부 P2 로 떨어진다**(화면 둘이 다른 말을 한다)
                  🟢 정책 영향 — §12-0 「외부 URL 영구 저장 ❌」은 **WU-131 이 이미 열었고
                     운영 중** · WU-119 「담을 칸이 없다」는 **더 이상 사실이 아니다**(079) ·
                     WU-059 는 **client** 영속화 금지라 **무관**(이건 서버 DB 복원) ·
                     transient 저장 금지 불변식은 **그대로 유지**
                  ⟹ 남은 구현 = **칸 2개 + GET 재진입 복원 배선** 뿐이다(좁다)
                  ```
                  🟢 **조사 B 코드 축 완료** — 후보 **카드** 는 이미 완전 공통
                     (`MarketColumn` + `market` prop · Korea/Overseas 전용 컴포넌트 **0**)
                     🔴 다른 것은 카드가 아니라 **그 위 「가격 요약 블록」** 이고
                        그것이 WU-148 이 의도적으로 가른 자리다

                  🔴🔴 **남은 단 하나 — 실제 DOM 비교표**(CPO §5 · 표 없이 보고 금지)
                  ```
                  🔴 기존 덤프 하니스 `core-2ao-r1-screen-dump` 는 **국내/해외 칸을
                     마운트하지 않는다**(실측 0건) ⟹ **새 하니스가 필요하다**
                  🟢 준비는 끝나 있다 — 그대로 쓰면 된다:
                     마운트  `MarketPriceComparison` ({rows, snapshotId})
                     입력    `cand-02-rows.json`(실측) + `ab046-evidence.json`(실측 POSSIBLE)
                             🔴 ab046 을 **배열 앞** 에 두고 같은 URL 의 fixture 행을 뺀다
                                (selectCandidateList 가 tier 검사 «전» 에 seen.add 한다)
                     덤프    `[data-testid="mi-same-domestic"]` ↔ `"mi-same-overseas"`
                             두 서브트리의 testid 출현 «순서» 와 textContent 를 나란히
                     표 **10행**(CPO 확정 · 🔴 이것만 본다 · 늘리지 않는다)
                       섹션 제목 · 설명 문구 · 가격 요약 · 후보 카드 · 판정 라벨 ·
                       가격 상태 · 경고 · 선택 버튼 · 링크 · 기타 텍스트
                     열 — 국내 실제 DOM / 해외 실제 DOM / 공통·차이 / 통일 필요
                  🔴 끝나면 하니스를 **지운다**(임시 파일을 커밋하지 않는다)
                  🔴🔴 **표를 내고 «거기서 끝낸다» — 이어서 코딩하지 않는다**(CPO 명시).
                     CPO 가 표를 보고 KEEP / REMOVE / MERGE / MOVE 를 확정한 뒤
                     **최종 지시서 «하나»** 로 A(재진입 복원) + B(UI 통일·정보량 축소)를 같이 연다
                  ```
                  🔴🔴 **기준 화면이 바뀌었다 — owner 하나가 아니라 «화면 전체» 다**(CPO)
                     `-01 → -02 → -03` 처럼 **후보 카드를 하나씩** 고치는 방식으로 가지 않는다.
                     세 번 UX FAIL 한 원인이 그것이다 — 지시서가 owner 를 지정해도
                     🔴 **「그게 화면의 전부인가」를 CTO 가 먼저 확인한다.**

🔵 [직전] CANDIDATE-UX-REFINE-03 — 구현 GO · 실제 화면 미확인
                  판정 — `-01` 구현 GO / **UX FAIL** · `-02` 구현 GO / **UX FAIL** ·
                  Production **HOLD**. 문제는 **기능 부족이 아니라 정보 과잉** (CPO).
                  방향 — **더 넣지 않고 70~80% 를 «뺀다».** 후보 영역은 「설명하는 UI」가
                  아니라 **「선택하는 UI」** 다.
                  카드에 남길 **9** — 이미지 · 판정 · 상품명 · 가격 · 가격상태 · 판매처 ·
                  (있을 때만) 확인 필요 **1줄** · 선택 · 판매처 보기
                  카드에서 **전부 제거** — matchReasons · evidence 산문 · 분석 설명 ·
                  점수 · 일치율 · URL 분석 · 이미지 분석 설명 · 내부 정책 문구 ·
                  🔴 **후보 영역 제목 아래 설명문도 없앤다**(제목만 두고 바로 카드)
                  경고 3단 — 평상시 **없음** / 주의 **⚠ 확인 필요** / 중요 **⚠ 품번 충돌**

                  🔴🔴🔴 **`-03` 지시서 «전» 에 반드시 볼 것 — 표면이 «여섯» 이다**
                  ```
                  -01·-02 는 **한 장의 카드만** 고쳤다. 같은 성격의 후보 카드가 여러 벌 있다:
                  🟢 MarketPriceComparison      mi-candidate-list  ← 내가 고친 «유일한» 곳
                  🔴 GeminiTransientCandidates  gt-reasons (matchReasons 3 + blockers 2)
                  🔴 CandidateComparison        summarizeReasons(matchReasons)
                  🔴 ComparisonShopSearch       matchReasons
                  🔴 DomesticShopSearch         matchReasons
                  🔴 DomesticPriceIntelligencePanel  matchReasons 상세 목록
                  🔴🔴 그리고 GeminiTransientCandidates **하나가 화면 구역 9개** 를 소유한다 —
                     🔎 웹 검색 · 🔗 직접 입력 · 🌎 해외 자동검색 · 🔁 이전 확인 재검증 ·
                     🧭 국내 목록 탐색 · 🛰 AI 검색 · 🧪 증거 부족 · 🇰🇷 국내 후보 검토 ·
                     📚 이전에 확인한 후보
                  ⟹ 🔴 **`-03` 이 또 MarketPriceComparison 만 고치면 세 번째로 FAIL 한다**
                  🔴 어느 구역이 «지금 화면에» 서는지는 stageFocus·flag 로 갈리고
                     **CTO 는 로그인 화면을 볼 수 없다** ⟹ 확정은 CEO 화면으로만 된다
                  ```

🔵 [직전] CANDIDATE-UX-REFINE-02 — 구현 GO · UX FAIL
                  `568b7d3c` 배포 완료 · clean · 0/0 · 🔴 **CTO 추가 코딩 금지**(CPO)
                  🟢 구현 · 기존 회귀 · typecheck/build · negative guards = **GO**
                  🟢 P1 12 · P2 3 확인   🟡 **P3 0 = 측정불가**(PASS 아님)
                  🟡 **blocker 분모 1** — 「다양한 blocker UX 검증」으로 **확대 금지**
                  🔴 Production UX = **미확인** ⟹ 최종 판정 **HOLD**

                  🔴🔴 **CEO 확인 ②는 지금 «공허하게» 통과한다 — 먼저 알아야 한다**
                  ```
                  cross-seller.ts:1307  const blocked = blockers.length > 0;
                                        if (!blocked && … ) return "SAME";
                  ⟹ **SAME 은 blockers 가 비어야만 나온다**
                  ⟹ 「🟢 동일상품 가능성 높음 + ⚠ 브랜드 불일치」는 **구조적으로 불가능**
                  🟢 -01 에서 CEO 가 본 그 모순은 blocker 가 아니라 **matchReasons 진단
                     문자열** 이었고 -02 가 그 경로를 끊었다 ⟹ ②의 실질 확인 대상은
                     **「진단 문장이 사라졌는가」** 다
                  🟢🟢 **[닫힘 · 읽기 확인 결과 = A]** 「🟢 + ⚠ 품번 충돌」도 **불가능하다**
                     ① cross-seller:1001 `conflicts>0` → **early return CONFLICT**(점수 계산 0)
                     ② 유일한 예외 `skipConflictReturn`(age-line·MODEL_CODE 하나)도
                        :966 에서 **`MODEL_CODE_AGE_LINE` blocker 를 실제로 push** 한다
                        ⟹ :1307 `blocked=true` ⟹ SAME 진입 불가(🔴 주석이 아니라 코드로 확인)
                     ③ match-truth:175 `crossSeller==="CONFLICT" → "CONFLICT"`(무조건 이긴다) ·
                        :177 `modelCode==="conflict" → "CONFLICT"` · 앞의 조기반환도 **SIMILAR**
                     ④ `transientDisplayTier` → CONFLICT/SIMILAR 는 `LIKELY_TIERS` 에 없다
                     🟢 실측 교차확인 — ab046(conflicts MODEL_CODE)은 **POSSIBLE** (R2-06)
                  🔴 **단 그 보장은 전부 «상류» 에 있다** — `transientDisplayTier` 는
                     `matchTruth` 를 그대로 믿으므로, 상류가 바뀌어
                     `conflicts>0 + matchTruth=EXACT_IDENTIFIER` 가 생기면 **UI 는 LIKELY 로
                     그린다**(UI 자체 방어 없음). 지금은 상류가 막아 A 가 성립한다
                  ```
                  🟡 CEO 가 볼 다섯 — ① 카드 첫 1초(판정→가격→판매처) ② 진단 문장 소멸
                     ③ P2 가 P1 과 다르게 ④ POSSIBLE 이 참고로 읽힘 ⑤ **선택용 카드로 보이는가**
                  🔴 직관적이면 GO · 아니면 **그 화면에서 발견된 문제만** 으로 `-03` 정의

🔵 [직전] CANDIDATE-UX-REFINE-02 구현 — 🔴 CPO 작업지시서 대기 · CTO 코딩 금지
                  🟢 `-01` 은 배포 유지(`9cde06a0`) · **revert 하지 않는다**(CPO 확정)
                  🔴 `-01` 판정 — 구현/계약/회귀 **GO** · 실제 화면 UX **FAIL**
                     「기능은 들어갔지만 상품 소싱 의사결정 UI 가 아니다」(CPO)

                  🔴🔴 **`-02` 정책이 «이미» 확정됐다 — 다시 논의하지 않는다**(CPO ⒞ + 보완)
                  ```
                  matchReasons → **내부 진단용** · 🔴 셀러 카드에 쓰지 않는다
                  카드에는 blockers/conflicts 를 「⚠ 확인 필요」로만 **제한 표시**
                  🔴 긍정 축(✓ 브랜드 일치 …)을 **만들지 않는다** — 실존 blocker 를
                     숨길 수 있다. 그것은 **별도 데이터 WU** 다
                  🔴 기본 **접힘 유지** — 「후보를 많이 보여주는 것」 ≠ 「전부 동일상품」
                     접힌 줄에서도 「국내 3곳 · 해외 6곳」은 보인다
                  카드 우선순위 ① 동일 가능성 ② 가격 ③ 판매처 ④ 확인 필요 ⑤ 선택
                  목표 = 셀러가 후보 영역을 열었을 때 **3초 안에** 「살 만한가」 판단
                  ```
                  🔴🔴 **`-02` 착수 «전» 에 반드시 볼 것 — 검증 분모가 비어 있다**
                  ```
                  cand-02-rows.json 에 blockers · conflicts · matchReasons **칸 자체가 없다**
                    ⟹ 「⚠ 확인 필요」는 그 fixture 로 **한 번도 렌더되지 않는다**
                    🔴 「0건」이 아니라 **측정불가** 다(§5-B)
                  같은 fixture 의 display — LIKELY 6 · PRESUMED 7 · **POSSIBLE 0**
                    ⟹ 「🟡 품번 충돌 · 참고」 카드 문구도 그 fixture 로는 측정 못 한다
                  🟢 `-01` 이 같은 함정에 빠졌다 — matchReasons 고유값 **0** 이라
                     판단근거 블록이 계약 9건 **어디에도 안 걸렸다**
                  ⟹ 🔴 `-02` 는 **fixture 보강이 선행** 이거나, 그 축을 «구성된 행» 으로
                     재고 **그 사실을 보고서에 적는다**
                  ```
                  🔴 **`matchReasons` 를 데이터에서 지우지 않는다** — `isModelCodeOnlyReference`
                     가 그 **길이를 게이트 입력으로** 쓴다(비면 POSSIBLE 군이 사라진다).
                     「카드에서 뺀다」 ≠ 「타입에서 뺀다」
                  🟢 `cand-01` 은 matchReasons 를 **입력으로만** 쓴다(화면 단언 0)
                     ⟹ 카드에서 제거해도 그 계약은 **안 깨진다**
                  🔴 **「3상태 전체 PASS」로 확대하지 않는다**(CPO 문장 그대로) —
                     **P1/P2 는 실제 DOM 검증 완료 · P3 은 «구성된 fixture» 로만 계약 검증**
                  🔴 CEO 가 볼 것은 **딱 4개** — 시장명 · 후보 수 · CandidateSelect ·
                     **P2 가 P1 과 다르게 보이는가**(`€40` 만이면 FAIL · 아래 두 줄이어야 한다:
                     `€40` + 「판매처 표시가 · 상세 검증 전」)
                  🟡 그 결과만 가져오면 CPO 가 최종 **GO / HOLD / NO-GO** 를 낸다 —
                     🔴 **설계회의를 다시 열지 않는다**  clean · 0/0
                  🔵 **직전 «코드» 커밋 `8a48a61f`**(배포 완료 · 소싱 후보 UI/UX 7건)
                     🔴 이 자리에 `HEAD` 해시를 적지 않는다 — §0 을 고치는 커밋이
                        자기 해시를 모르므로 **항상 한 커밋 낡는다**(실제로 두 번 났다)
                  🟡 **남은 것은 CEO 화면 확인 1회다** — CTO 가 할 코드 작업이 없다
                     🔴 실제 따져 화면은 **CTO 가 볼 수 없다**(로그인 뒤) ⟹ 제가 쓴 축은
                        **마운트 DOM** 이고 「Production UI PASS」로 적지 않았다
                  🟢 회귀 753 files / **9,818 passed · 0 failed** · tsc 0 · build 0
                  🟢 계약 신규 **9**(UX-01~09) · 음성대조 M1 1F · M2 1F · M3 2F → 복구
                  🔴 **계약은 5개가 아니라 6개였다** — `core-e2e-close-03` B-2 가
                     「가격 미확인」을 기대해 FAIL(의도된 어휘 변경) ⟹ 양방향 강화
                  🔴 **가드가 내 설계를 두 번 잡았고 둘 다 가드가 맞았다**(전문 §실행 기록)
                     ⒜ 등급 라벨을 그룹 헤더로 «옮겼다» → `ccl-01-H`·`pp-01 PP-09` 2건 FAIL
                        (「행마다 판정 라벨」은 WU-091 불변식) ⟹ 헤더에 **다른 testid**
                     ⒝ `cand-02` 의 `not.toContain(Record)` 가 **동어반복으로 통과** 했다
                        🔴 `not.toContain` 은 `any` 를 받아 **typecheck 도 안 막는다**
                  🟢 **CPO GO 완료 · 범위 LOCK · owner 좌표 확정**
                  🔵 전문 `docs/CANDIDATE-UX-REFINE-01.md` ← **이것만 읽고 바로 코딩한다**
                  ```
                  순수 UI 7건 — U1 섹션제목「{시장} 소싱 후보 N곳」 · U2 그룹 보조설명 ·
                  U3 그룹제목+후보수+여백 · U4 카드순서(이미지→등급→가격→상품명→판매처→
                  근거→링크) · U5 **가격 3상태** · U6 tooltip 3종 · U7 빈 상태
                  owner — mi-same-candidates.ts(U1·U2·U6·U7 + priceState 어댑터) ·
                          MarketPriceComparison.tsx **market prop** + `mi-candidate-list`(U3·U4·U5)
                  계약 **5** — ccl-01 · pp-01 · cand-01 · wu-132 · **cand-02**
                  ```
                  🔴🔴 **CPO 확정 3건(2026-11-01) — 전문 §1 · §2-A · §5 가 기준이다**
                  ⒜ `MarketColumn` 은 국내·해외 **공유** 다 ⟹ U1/U7 은 **시장별 Record** ·
                     `market: "KR"|"OVERSEAS"` prop 추가(선례 `PRICE_GUIDE_TITLE:738`)
                     🔴 한 줄로 두면 **🇰🇷 국내 칸에 「해외」가 뜬다**
                  ⒝ U5 는 **3상태** — P1 확인됨 `priceText` · P2 금액있음/미검증
                     `priceText` **+「판매처 표시가 · 상세 검증 전」** · P3 「가격 확인 필요」
                     🔴 **P2 를 P1 처럼 취급하지 않는다**(셀러가 확정가로 오인한다) ·
                     🔴 숨기지도 않는다(WU-111 실측 반증 · 통화 축이 사라진다) ·
                     🟢 owner 는 기존 `isPriceConfirmed` 하나(`priceState` 는 **어댑터**)
                  ⒞ 계약은 **5개** 다 — `cand-02` 를 빼면 `CANDIDATE_LIST_HEADING` 을 Record 로
                     바꾸는 순간 `not.toContain(객체)` 가 되어 **가드가 동어반복으로 죽는다**
                     🔴 `CANDIDATE_LIST_EMPTY` **식별자 이름·위치 유지**(close-03:232 소스 앵커)
                     🔴 `priceText` · `PRICE_UNKNOWN_TEXT` · 가격 집계/eligibility **변경 0**
                  🔴 **조사 0 으로 시작한다** · 🔴 **범위 확장 금지** —
                     Identity · 가격 · Market · Search · Crawl · Registry · transient ·
                     snapshot · 자동분석 · **[다시 분석]** · **접힘(mi-022/WU-136)** ·
                     SIMILAR · cap · P1 **전부 동결**
                  🔴 분모 — AW26MS185 도달 **3** · B226AC009 도달 **14** ·
                     **33 은 8상품 합계**(개별 상품 화면에 쓰지 않는다)
                  🔴 판단 근거 — `matchReasons` **그대로** + blocker 실재 시에만
                     `blocker-text.ts` · 🔴 새 판정 문장 생성 금지(`wu-130 F-4`)

🟢 [직전 CLOSED]  **IDENTITY-GT-EVIDENCE-MASTER-REVIEW-01 — Step 3·4·5 CLOSED**(`49755451`)
                  🔴 **그 트랙은 닫혔다 — 다시 분석하지 않는다**(§26)
                  Step 5 전문 `docs/IDENTITY-GT-MASTER-01-STEP5.md` (분석만 · 코드 0)
                  🟢🟢🟢 **처음으로 «분리 가능한» 축이 나왔다** — MODEL_CODE conflict 6건:
                     **AC↔AB**(kids↔baby 라인) → CEO **SAME 4/4**
                     **AC↔AC**(같은 라인·다른 번호) → CEO **DIFFERENT 2/2**
                     ⟹ 라인 비차단 완화는 DIFFERENT 2건의 **사정거리 밖** 이다
                     🟢 WU-070 L4(26쌍 False SAME 0) · WU-112(N=3→**4**) 와 정합
                     🔴 장치가 **둘**(conflict + MODEL_CODE_AGE_LINE) · **반사실 미실시**
                  🟢 blocker **15/18 이 증거를 «갖고» 막았다** ⟹ threshold 완화 근거 없음
                  🔴 정책 후보 — 근거 있는 것은 **P1(라인 비차단) · P2(후보측 brand 수집)**
                     둘뿐. P3~P7 은 측정이 「효과 0」 또는 「순손실」을 말한다
                  🔴 **CPO 가 F 표의 P1/P2 를 판정해야 다음이 열린다**
                  🔴 Step 4 의 숫자 셋은 Step 5 에서 **정정됐다**(그 문서 머리 포인터)
                  ─── 이하 Step 3·4 ───
                  🟢 Step 3·4 CLOSED (`6a8782a3`)
                  Step 4 전문 `docs/IDENTITY-GT-MASTER-01-STEP4.md` ·
                  산출 `STEP4-EVIDENCE.json`(70×17 전수) · `STEP4-TABLE.md`(CPO §6 표)
                  🟢🟢 **핵심 — blocker 18건 중 13건은 증거를 «갖고» 막았다**(A) ⟹
                     🔴 **threshold 완화로 풀 문제가 아니다**(CPO 경고 실측 확인)
                  🔴 「쓸 수 있었는데 못 쓴」 인과 일치는 **1건**(bobochoses.co.jp / brand)
                  🔴 B 230 은 **세 종류** 다 — STRUCT 73 · DERIVED 51 · **FAIL 106**
                     🔴 칸이 있는데 A 0/70 인 필드 둘 — `age` · `sellerSku`
                     🔴 `composition` 은 **51/51 이 제목에 없다** ⟹ 그 축이 발화 못 한다
                  🔴 CEO SAME 34 중 `modelCode` **21 이 사이트에 없다**(C · 입력 부재)
                  🔴 **CPO 판정 5건 대기** — STEP4 문서 §12
                  ─── 이하 Step 3 ───
                  전문 `docs/IDENTITY-GT-MASTER-01-STEP3.md` · 산출 `docs/identity-gt-master/STEP3-REPLAY.json`
                  🔴 **분모 LOCK** — 생성기 행 **80** · 고유 (상품,URL) **70** · 상품 **8**
                     CEO SAME 43 · DIFFERENT 24 · REVIEW 10 · CONFLICT 3  (CPO 승인 `2b431fbf`)
                  🟢 Step 3 실측 — 공급 69 · 도달 **33** · 표시 29 · 가격 10 · 미도달 **37**
                  🔴 미도달은 **네 축으로 갈려 있다** — facts없음 1 · URL풀 14 · **샵당1건 15** · 판정 7
                     ⟹ 🔴 「Identity 가 37건을 버렸다」로 **읽지 않는다**(30 은 판정 «이전»)
                  🟢🟢 **DIFFERENT-FP 0**(분모 **8** · 22 아니다) · 🔴 **SAME-FN 12/23**
                  🔴 **CPO 판정 5건 대기** — 그 문서 §9(trenbe 라벨 상충 · 분모 80↔70 ·
                     AC157 측정불가 · FP 분모 8 · 샵당1건 15 의 분류)

NEXT              🔴 **CPO 가 Step 5 §F 의 P1 / P2 를 판정한다 — 그 전에 CTO 는 코드를 만지지 않는다**
                  P1  품번 **라인 차이(AC↔AB)** 를 conflict/blocker 에서 제외
                      근거 6건 · SAME 회수 **최대 4** · 이 분모에서 DIFFERENT 위험 **0**
                      🔴 conflict 와 `MODEL_CODE_AGE_LINE` **두 장치를 같이** 바꿔야 한다
                  P2  후보측 brand 수집 보강(`shopify.vendor` 미수집 **1건**)
                      🔴 WU-080 이 REJECT 한 것은 **원상품측** 이다 — 같은 축인지 확인 필요
                  🟢 GO 면 CTO 의 다음 일은 **P1 반사실 측정**(70 후보 전체 영향)이고
                     그 결과로만 구현을 판단한다
                  🔴 CPO ①③ 판정은 유지 — `sellerSku`·`age` 현상 유지 · B 를 C 로 바꾸지 않는다
                  🔴 Search · Price · UI · Registry 재진입 금지 · GT 수정 금지 · 분모 재계산 금지

🔴 **아래 블록은 [직전] WU 다**(CANDIDATE-CAP-AND-LABEL-01) — 좌표가 아니다.
```

```
🔵🔵🔵 전략   **가격 형성의 주인은 Registry 가 아니라 «비교 가능한 후보» 다**(CPO 2026-10-28)
             판단 기준 = 「등록된 사이트인가?」 ❌ →
             「AI Search 가 발견 → **원본과 동일/유사한가** → 가격을 확보할 수 있는가」
             🔴 카테고리별 **사이트 목록 확대는 전제에서 제거** · 🔴 비교가 **가격보다 먼저**
             🟢 **이미 그렇다** — AI Search/URL 풀은 Registry 를 **참조하지 않는다**(WU-024)
             🟢 POLICY-GATE-01 과 **충돌 없음** — 「등록 요구 제거」 ↔ 「약관 금지 준수」는 다른 축
             🔴🔴 **CPO 판정 1건 대기** — 「UNKNOWN 은 가격 편입 금지」 ↔ 「danawa 가격은
                형성대에 쓸 수 있다」가 코드에서 **서로 다른 답** 이다(부록 AJ-3)
                선택지 ⒜ 현행 유지 ⒝ **제3의 축**(시장 미확정 동일상품 가격) ⒞ KR 증거 확대(🔴 WU-077 순손실)

CURRENT WU   **CANDIDATE-CAP-AND-LABEL-01 — 🟢🟢 구현·배포 완료**(CPO 판정 2건 집행)
             🔴 CPO 가 고정한 **둘만** 바꿨다. 운영 **2 파일** · 그 밖은 전부 0.

             🟢 **① 공급 상한 `MAX_SUPPLIED_CANDIDATE_URLS` 10 → 20**
                🔴 10 은 비용 보호가 아니라 **좋은 후보를 버리는 제품 제약** 이었다 —
                   S1 공급 19 중 **9건이 열리지도 않았고** 그 안에 human SAME 4건.
                🔴 상한은 생산자 **넷이 공유** 한다(붙여넣기 · 재투입 · 국내목록 · 웹검색) —
                   생산자별로 쪼개지 않았다(기존 설계 유지 · 「두 곳이 다른 상한을 갖지 않는다」).
                🟡 **비용 축은 갈라 적는다** — 재투입은 실측(5상품 중 S1 하나만 상한 포화) ·
                   나머지 세 생산자는 로컬에서 **측정불가**(APIFY·service-role 부재).

             🟢 **② 후보 배지를 verdict 별로 분리**(군 둘 → **셋** · Recall 유지)
             ```
             SAME · SAME_MODEL_OPTION_DIFF → LIKELY    🟢 동일상품 가능성 높음
             PRESUMED_SAME                 → PRESUMED  🟡 동일상품 추정      ← 신설
             SIMILAR + Evidence            → POSSIBLE  🟡 유사상품 · 참고     ← 문구 교체
             CONFLICT · 판정없음 · Evidence 없는 UNKNOWN → 표시 제외(불변)
             ```
                🔴 **후보를 줄이지 않았다** — 바뀐 것은 **군과 말** 뿐이다(CPO: 「불확실성을
                   정확히 보여주는 방향」). 🔴 `PRESUMED` 에 Evidence 조건을 **달지 않았다**
                   (CPO 표가 그 조건을 `SIMILAR` 에만 달았다 — 달면 후보가 줄어든다).
                🔴 `SAME_MODEL_OPTION_DIFF` 는 🟢 군에 **그대로** 뒀다 — CPO 표가 그 등급을
                   따로 말하지 않았고 「추정」이 아니라 **식별 확인된 옵션 차이** 다(새 군 0).

             🟢🟢 **상한 20 실측 — 「올렸으니 늘었다」로 적지 않는다**(전후 같은 조건)
             ```
             상품                   도달      표시      가격     미fetch
             S1 B226AC010           7 → 8    4 → 6    2 → 3    9 → 0
             S3 B126AI018           1 → 1    1 → 1    0 → 0    0 → 0
             S4 AW26MS185           3 → 3    3 → 3    1 → 1    0 → 0
             S5 01195-VERNICE-NERO  0 → 0    0 → 0    0 → 0    0 → 0
             S6 B226AC117           3 → 3    3 → 3    1 → 1    0 → 0
             합계                  14 →15   11 →13    4 → 5
             ```
             🔴 **S1 의 잘렸던 9건 중 후보로 도달한 것은 5** 다(human SAME 4 · DIFFERENT 1).
                미도달 4 = `REDIRECTED_AWAY` 1 · `DUPLICATE` 2 · 목록 URL 1 ⟹ **올바른 탈락**.
                🟢 그 DIFFERENT 1건(junioredition)은 `CONFLICT` 로 **표시 제외** 됐다.
             🔴🔴 **행 수는 +1 뿐이다**(7→8) — 리스트는 **샵당 대표 1건** 이라 새로 열린 URL
                여럿이 같은 샵이다. 「후보 5건이 늘었다」로 적지 않는다.

             🟢🟢🟢 **그런데 더 중요한 것은 «정확도» 가 바뀐 것이다 — 샵 대표가 뒤집혔다**
             ```
             tinyapple.net   상한 10  human DIFFERENT · CONFLICT · 표시 X · USD 53
                             상한 20  human **SAME** · SAME · 🟢 표시 · USD 58
             ```
                🔴 상한 10 이 그 샵의 **진짜 동일상품**(`…-heather-grey`)을 **열어 보지도
                   못해서**, 같은 샵의 다른 리스팅(스웨트셔츠 · human DIFFERENT)이 대표로 섰다.
                🟢 WU-113 이 고친 그 모양과 **같은 계열** 이고, 이번 원인은 **상한** 이었다.
             🟢 새 판매처 **1곳** — `billsstore.com.au`(human SAME · SAME · AUD 73 · 가격 O).

             🔴 **가격 정책은 변경 0 이고 실측이 그것을 보여준다** —
                `tinyapple` 은 SAME 인데 `UNVERIFIED_SEARCH` 라 집계 밖 ·
                `rboutique`/`kolkid` 는 `PRESUMED_SAME` 이라 집계 밖(🟡 추정으로 **표시만**).

             🟢 계약 **10 신규**(`ccl-01-cap-and-label`) · 변이 **N1~N6 전부 FAIL → 바이트 복구**
             🟢 기존 계약 **2건 갱신**(약화 아님) — `wu-024`(상한 리터럴 10 → **20**) ·
                `cand-01 CAND-02`(PRESUMED_SAME 기대값 `LIKELY` → **`PRESUMED`** + 「`LIKELY` 가
                아니다」를 **추가** 해 둘을 다시 합치는 회귀를 막았다)
             🟢 회귀 **751 files / 9,779 passed / 0 failed** · tsc **0** · build **0**
             🔴 Identity threshold **0** · 8축 **0** · `matchTruth`/`priceTier` **0** ·
                가격 집계 **0** · `SIMILAR` 표시 정책 **0** · Search/Query/Apify/Registry/adapter **0**

NEXT         🟡🟡 **CEO 화면 확인 1회 → 그 뒤 다상품 실제 상품 검증으로 복귀**(CPO 지시).

             🔴🔴 **CTO 가 운영 DB 로 확인한 제약 셋 — 모르고 열면 «기술적 이유로» FAIL 한다**
             ```
             ⒜ 🔴 **B226AC010 은 운영 스냅샷이 없다**(전수 조회 · WU-133 과 같은 결과)
                ⟹ tinyapple 교정(DIFFERENT→SAME)을 보여준 **그 상품은 열 수 없다**
             ⒝ 🔴 **그냥 열면 후보 영역이 아예 안 뜬다** — 재진입은 `/check` 를 돌리지
                않아 `rows = null` 이다(CORE-E2E-CLOSE-05 가 확정한 그 모양)
                ⟹ **「🔄 다시 분석」을 눌러야** 후보가 선다
             ⒞ 🔴 **「🟡 유사상품 · 참고」는 안 뜰 것이다** — 측정 5상품에서 `SIMILAR`
                발화가 **0** 이다 ⟹ CEO 가 눈으로 확인할 수 있는 배지는 **둘** 이고,
                셋째는 계약(CCL-01-D·F·H)으로만 잠겨 있다. 「안 보여서 FAIL」이 아니다
             ```
             🟢 **CTO 추천 대상 — `Bubble Sweatshirt in Grey Melange by Main Story`**
                (sku `AW26MS185` · 운영 스냅샷 **있다** · 최근 IN_PROGRESS)
                실측 배지 🟢 1 + 🟡 추정 2 · 가격 1 · **국내(KR) 행 포함**
                🔴 그 숫자를 **약속하지 않는다** — 운영은 Search 로 후보를 만들고
                   CTO 측정은 재투입이라 **판매처·금액이 다를 수 있다**
             🟡 대안 — `Hug Hairy Monster T-shirt`(후보 이력 SAME 3건 보유 ⟹ 재투입으로
                후보가 **확실히** 선다). 🔴 AC009 는 CPO 가 **측정** 에서 뺀 상품이고
                이건 **화면 확인** 이라 쓸 수 있다 — 쓸지는 CPO 판단.

             순서 — `/today → 그 상품 열기 → 📊 가격 분석 → 🔄 다시 분석 → 후보 영역`
             확인할 것 — ① 🟢 와 🟡 **추정** 이 **다른 말** 로 보이는가
             ② 「🟡 동일상품 추정」을 「확정」으로 읽히지 않는가
             ③ 가격이 있는 후보가 후보 리스트에 **같이** 있는가
             🔴 「후보가 늘었는가」는 확인 대상이 **아니다** — 행 수는 +1 이고 바뀐 것은
                **정확도와 말** 이다. 🔴 국내 후보 수 · Search 품질도 **아니다**.
             🔴 Search · Registry · Identity · 가격정책을 **다시 열지 않는다**(CPO 명시).

[낡음]       **CORE-E2E-CANDIDATE-02 — 측정 완료**(아래 CAP-AND-LABEL 이 그 판정 2건을 집행했다)
             🔴 질문은 하나였다 — 「이미 찾아낸 후보를 화면이 후보군으로 보여주고,
                가격이 있는 후보를 그 안에서 함께 보여주는가」. **다섯 상품에서 그렇다.**

             🟢 **방법 ⒜ 재투입**(새 Search 0 · Registry 0 · Identity 0 · 가격정책 0 · CEO 조작 0)
                원상품 DNA owner 를 **저장 canonicalProduct** 로 뒀다 — `/check` 의 owner 둘
                (`backfillCanonicalProduct` → `buildProductIdentityDna`)과 **같은 경로** 다.
                🔴 `dsp-01`/`wu-142` 의 `shopifySiteStrategy.extract` 는 **「새 상품 분석」 경로** 라
                   이 WU 가 보는 재진입 경로가 아니다(그리고 brand 공백에 측정이 흔들린다).

             🟢 **분모 — B226AC009 를 뺀 원상품 5개**(`wu-067`/`wu-068` · `wu-059` · `wu-112` 조인)
             ```
             상품                      공급  도달  표시  가격  PRICE⊆DISPLAY
             S1 B226AC010              19    7     4     2    🟢 PASS
             S3 B126AI018               4    1     1     0    🔴 측정불가(분모0)
             S4 AW26MS185               6    3     3     1    🟢 PASS
             S5 01195-VERNICE-NERO      1    0     0     0    🔴 측정불가(행0)
             S6 B226AC117(sku 공란)      8    3     3     1    🟢 PASS
             ```
             🟢🟢 **불변식 `priced ⊆ list` 위반 0** — 유효 분모 **상품 3/5 · 가격 후보 4건**
                (선택기 축 **그리고** 마운트 DOM 축 **둘 다** 에서 단언)
             🔴🔴 **분모 0 을 PASS 로 적지 않는다** — S3·S5 는 **측정불가** 다(§5-B).
                1차 출력이 그 둘을 PASS 로 찍었고 그것이 「돌았다 = 통과」다 ⟹ 고쳤다

             🟢 **그 외 실측**
                · 🇰🇷 국내 SAME 이 **가격까지** 섰다 — S1 `beaumonde.co.kr` KRW **83,600**(VERIFIED)
                · 표시 > 가격이 **전 상품**(4>2 · 3>1 · 3>1) ⟹ 가격 미확인 후보가 **버려지지 않는다**
                · 🟢 CONFLICT 제외 작동 — S1 3건(junioredition · tinyapple · bobochoses) 리스트 **부재**
                · 🔴 S6 원상품 **brand 공백**(sku 공란) ⟹ 그 상품 판정 숫자는 그 전제 아래 읽는다

             🟡🟡 **CPO 판정 2건 — CTO 가 고치지 않았다**
                ① **운영 상한 `MAX_SUPPLIED_CANDIDATE_URLS = 10` 이 S1 의 19 중 9 를 자른다**
                   🔴 그 9 에 **human SAME 4건**(rboutique · tinyapple · eraldo · cissywears ·
                   billsstore)이 있다 ⟹ 「후보 없음」이 아니라 **비용 상한** 이다(공급/비용 정책)
                ② **human DIFFERENT 3건이 후보 리스트에 선다** — S4 donokids · S4 junioredition ·
                   S6 ladida(전부 `PRESUMED_SAME`). 🟢 리스트는 「동일상품 **가능성**」이라
                   정책 위반이 아니다. 🔴 그러나 「🟢 동일상품 가능성 높음」 배지를 달고 선다

             🔴 **S5 는 후보가 통째로 사라졌다** — 유일 후보 1건이 `REDIRECTED_AWAY`(WU-075 의 의도된
                방어) ⟹ 행 0. 🔴 「표시가 실패했다」가 아니라 **그 상품으로는 표시 축을 못 쟀다**

             🟢 계약 **12 신규**(선택기 축 5 · 마운트 DOM 7) · 변이 **M1~M6 전부 FAIL → 바이트 복구**
             🔴🔴 **내 변이가 내 가드 구멍 둘을 찾았다**(M2 가 1차에 **통과** 했다) —
                ⒜ `priced ⊆ list` 는 표시 축을 **좁히는** 회귀에 둔감하다(가격 후보는 정의상
                   가격이 확인된 행이다) ⟹ 🟢 **CAND-02-K** 신설(「가격 미확인 후보도 선다」 · CPO §4-A)
                ⒝ 기대값을 `selectCandidateList` 로 세워 **동어반복** 이었다(그 함수를 좁히면
                   기대값도 같이 좁는다) ⟹ 🟢 **실측에 얼어 있는 `display` 칸** 으로 교체
             🟢 기존 계약 **1건이 내 fixture 를 잡았다** — `core-same06` 의 「fixture 전수 분류」 ⟹
                느슨하게 하지 않고 **이중 집계 방지** 사유로 등록했다(미분류 0)
             🟢 회귀 **750 files / 9,769 passed / 0 failed** · tsc **0** · build **0**

             🔴 이 결과로 Search · Registry · Identity · 가격정책을 **다시 열지 않는다**(CPO 명시).
             🟡 열려 있는 것은 위 **판정 2건**(후보 상한 · 리스트 배지)이고 둘 다 제품 정책이다.
             🔴 「국내 후보가 왜 적은가」로 되돌아가지 않는다 — 이 WU 는 **표시 축** 을 닫았다.

[낡음]       **CORE-E2E-CLOSE-05 — 배포 완료**(`11724de5` · 🟡 「🔄 다시 분석」은 **보조 기능** 이고
             CPO 가 **본선으로 인정하지 않았다** — 본선은 최초 분석에서 후보가 공급되는 것)
             🔴🔴🔴 **CEO Production FAIL 의 원인은 UI 가 아니라 «재진입 공급» 이었다**:
             ```
             기존 분석 결과 재진입
               → page.tsx:529 POST /check 는 `isFirstInsert` 블록 «안» 에만 있다 ⟹ 안 돈다
               → GET 은 transient 를 싣지 않는다 ⟹ rows = null
               → checkRan=false ⟹ MarketPriceComparison 이 **return null**
               → 📊 가격비교가 통째로 사라진다
               → 🔴 복구 버튼(`recheckNow`)은 HIDDEN 패널 안이라 **셀러가 할 일이 0**
             ```
             🟢 마운트 DOM 으로 재현했다 — `rows=null` → 영역 **부재** ·
                `rows=[PRESUMED]` → MPC·MarketBlock·`mi-presumed-area`·선택·`88,000` **전부 선다**
                ⟹ 🔴 **CLOSE-03/04 의 UI 는 맞았고 입력이 비어 있었다**(그 둘이 만든 결함 아님)
             🟢 **CPO 결정 ⒝ — 수동 「🔄 다시 분석」**(자동 `/check` 는 비용 정책상 금지)
                패널의 **기존 `recheckNow`** 를 `marketComparisonInput`(이미 있는 공급 채널)에
                실어 결론 영역으로 올려보낸다 — `/check` 새 구현 0 · 새 API 0 · 새 배선 0
             🔴🔴 **참조 고정이 필수다** — 함수 선언을 memo deps 에 넣으면
                publish → `setState` → 렌더 … **무한 루프** 다. `recheckNowRef` +
                `stableRecheck`(파일의 기존 ref 패턴 재사용 · 계약 D-3 · 변이 M9 가 잠근다)
             🟢 §4 — 재조회 수단이 있으면 **영역이 사라지지 않는다**.
                🔴 「후보가 없습니다」로 적지 않는다(미조회 ≠ 부재) · 진행 중 **잠금 둘**
             🔴 **변경 0** — Identity · 가격 정책 · Search · 두 선별기 · 후보 표시 정책 ·
                `presentation="HIDDEN"` · MI 패널 재노출 · Registry · 저장 로직 복제
             🟢 계약 **12 신규** · 변이 **M1~M13 전부 FAIL → 바이트 복구** ·
                회귀 **746 / 9,740 passed / 0 failed** · tsc 0 · build 0
             🔴 기존 계약 **2건 갱신**(약화 아님 · M11~M13 로 확인) —
                `wu-130 F-5`(CPO §4 가 지시한 예외 · 지키는 성질이 **둘** 로 늘었다) ·
                `wu-132 C-2`(`slice(0,400)` 임의 창 → **JSX 요소 전체**)
             🟡🟡 **CEO 육안 1회 → CORE-E2E 최종 GO**(CPO 선언) — **기존 상품을 다시 열어서**
                `📊 가격 분석 → 🔄 다시 분석 → 후보 → 가격 → 선택`
                🔴 「새 상품 분석」을 하지 않아도 된다 — 그것이 이 WU 의 목적이다

[낡음]       **CORE-E2E-CLOSE-04 — 배포 완료**(`41565653` · 🟢 후보 선택)
             🟢🟢🟢 **마지막 구멍이 닫혔다 — 셀러가 후보를 «고를» 수 있다.**
                WU-152 가 패널을 `HIDDEN`(→ `return null`)으로 둔 뒤 그 안의 선택 UI 가
                사라졌고 결론 영역은 그 저장 핸들러에 **닿을 수 없었다**.
             🟢 **복제하지 않고 옮겼다**(CPO §3·§4) — `MiPanelView` 의 `useState` 셋 +
                `loadReviewHistory` + `handleDomesticReview` → **`use-candidate-review.ts`**
                의 `useCandidateReview` 하나. 🔴 `_lib/candidate-review.ts`(서버)와 이름이
                겹쳐 `use-` 접두를 붙였다. 🔴 패널은 그것을 **쓴다** —
                `enabled: presentation !== "HIDDEN"` 로 꺼서 **활성 owner 가 하나** 다
                (이력 GET 중복 0)
             🟢 선택 UI 는 공용 `<CandidateSelect>` **한 벌** — SAME 행과 보류 행이 같은 것을
                쓴다. 어휘 owner 는 `HUMAN_REVIEW_BUTTON`/`SAVE_STATE_TEXT` 하나
                (DB check constraint 와 **같은 어휘**)
             🔴 `SIMILAR` 는 두 선별기 어디에도 들지 못해 선택 UI 가 **구조적으로** 안 선다
             🔴 `PRESUMED_SAME` 선택은 **SAME 승격이 아니다**(CPO §6) — 판정은 그대로 남는다
             🔴 **변경 0** — 새 저장 API · POST 중복 구현 · 워크스페이스 저장 state ·
                `presentation="HIDDEN"` · WU-152 · 가격 집계 · 두 선별기 · Identity ·
                Search · Candidate Pool · Crawl · Evidence
             🟢 계약 **12 신규** · 변이 **M1~M11 전부 FAIL → 바이트 복구** ·
                회귀 **745 / 9,728 passed / 0 failed** · tsc 0 · build 0
             🔴 기존 계약 **5건 앵커를 새 owner 로 옮겼다**(성질 무변경 · 약화 아님) —
                `wu-131 D-7/D-8` · `wu-132 D-4` · `core-e2e-close-01 E9` · `wu-141-r3 C-6-b`
                🟢 변이 M9~M11 이 1 FAIL 씩 내어 **공짜가 아님** 을 확인했다
                🔴 `wu-132 D-4` 는 「개수」가 아니라 **「형태」** 로 센다 — owner 주석이
                   금지를 설명해 단순 개수가 3 이 됐다(아홉 번째 그 함정)
             🟡🟡 **CEO 육안 1회 → CORE-E2E 최종 GO**(CPO 선언) —
                `/pipeline → 상품 → 📊 가격 분석 → ＋ 상세정보 보기 → ▸ MI 상세 분석`
                ① 후보가 보이는가 ② 가격이 보이는가 ③ **고를 수 있는가**
                🔴 보류 구역은 **접혀 있다** — 펼치면 「유력 후보」로 읽힌다(WU-091 ①)
                🔴 **Production UI PASS 로 적지 않는다** — CTO 는 그 화면을 볼 수 없다

[낡음]       **CORE-E2E-CLOSE-03 — 배포 완료**(`96a9eb16` · 🟢 후보+가격 노출)
             🟢🟢 **CEO FAIL 이 닫혔다** — 후보와 가격이 **결론 영역에서 보인다.**
                패널을 되살리지 않았다(WU-152 유지 · `presentation="HIDDEN"` 무변경).
                `selectPresumedCandidates`(신규 · **표시 전용**) → `MarketColumn` 의
                `mi-presumed-area`(**기본 접힘** · 상품명 · 판매처 · **실제 URL** ·
                가격/통화 · 없으면 「가격 미확인」 · 「위 가격 집계에는 들어가지 않습니다」)
             🔴 **변경 0** — `selectMiSameCandidates`(가격 집계 선별기) · 판정 · 가격 집계 ·
                Search · 공급 배선 · 패널 복구 · `candidate_reviews`
             🟢 `selectMiSameCandidates` 의 **거짓 주석을 정정했다**(아래 「깨진 전제」)
             🟢 계약 **14 신규**(마운트 DOM) · 변이 **N1~N9 전부 FAIL → 바이트 복구** ·
                회귀 **744 / 9,716 passed / 0 failed** · tsc 0 · build 0 · 배포 **Ready**
                🔴 N2·N3 는 1차에 **변이 좌표가 틀려** 통과했다(`priceText(row)` 첫 등장이
                   SAME 행) — 고유 좌표로 다시 걸어 둘 다 FAIL 확인. 미적용을 통과로 읽지 않았다
             🔴🔴 **기존 계약 2건 «범위 정정» — CPO 판정 대기**(약화 아님 · 변이 N9 로 확인)
                `wu-141-r3 C-1-d` 「두 금액이 **어디에도**」 → 「**가격 축에**」
                   ⒜ `SIMILAR` 금액은 **여전히 화면 어디에도** 금지(한 글자도 안 넓어졌다)
                   ⒝ `PRESUMED` 금액은 `mi-presumed-area` **안에만** — 걷어낸 화면엔 없어야
                      한다(전에는 집계 누출과 후보 표시를 **구분하지 못했다**)
                `core-2r5 A-2` 화면 전체 1회 → **집계 축** 1회(1차 층 단언 무변경)
             🔴🔴 **③ 선택은 배선하지 않았다**(CEO 3질문 중 하나) — 코드 위치로 확정:
                선택 state·저장(`handleDomesticReview`·`reviewSaveState`·`reviewHistory`·
                `candidate-reviews` POST)은 **전부 `MiPanelView`:3145 소유** 이고
                `MarketPriceComparison`·`CommerceWorkspace` 에 그 state 가 **0** 이다(전수 grep)
                ⟹ ⒜ 핸들러를 **밖으로 들어올리기**(구조 변경) ⒝ 패널 복구(🔴 계약 3건 깨진다)
                🟡 **CPO 결정 하나** — ⒜ 를 다음 WU 로 열 것인가(새 저장 로직 0 · 기존 POST 재사용)
             🟡 **CEO 육안 1회** — `/pipeline → 상품 → 📊 가격 분석 → ＋ 상세정보 보기
                → ▸ MI 상세 분석 → 「동일상품 가능성이 있는 후보 N곳」`
                질문은 **①②** 둘이다(③ 선택은 아직 없다)
                🔴 **「접혀 있는 것」은 FAIL 이 아니다** — 펼치면 「유력 후보」로 읽혀
                   2026-09-19 사고가 되돌아온다(WU-091 ①)
                🔴 **Production UI PASS 로 적지 않는다** — CTO 는 그 화면을 볼 수 없다

[낡음]       **CORE-E2E-CLOSE-02 — 원인 확정**(🟢 위에서 수정·배포됐다)
             🔴🔴🔴 **CEO FAIL 의 원인은 한 줄이다** —
                `CommerceWorkspace.tsx:3849  presentation="HIDDEN"` (WU-152)
                → `DomesticPriceIntelligencePanel:2442  return null`
                ⟹ 그 패널 **안** 의 `TransientCandidateSections`(후보 행 · 가격 · 선택)이
                   **같이 죽었다**. 메모 `hiding-a-panel-kills-independent-features-inside-it`
             🔴🔴 **전제가 깨져 있었다**(코드가 글자로 적어 둔 그 전제) —
                `mi-same-candidates.ts  selectMiSameCandidates` 주석:
                「SAME 이 아니면 이 영역에 오지 않는다. **사라지는 것은 아니다 —**
                 **MI 패널의 출처별 후보 구역이 «모든 행» 을 그대로 그린다**」
                ⟹ 🔴 그 구역이 WU-152 로 없어졌으므로 결론 영역이 그리는 것은
                   `SAME + 판매중 + 가격확인` 뿐이고 **PRESUMED_SAME 8건과 그 가격이
                   어디에도 없다**. 그것이 CEO 가 본 빈 화면이다
             🔴 **내 1차 수정을 되돌렸다** — HIDDEN 에서 후보 구역을 돌려주게 했더니
                WU-152 계약이 **3건 FAIL** 했고 그중 하나는 CEO 지시를 글자로 들고 있다:
                「🔴 HIDDEN 인데 MI 패널이 무언가를 그렸다」(빈 문자열이어야 한다) ·
                「커머스 탭에서 MI 표시 금지」 · DOM 크기 예산 초과
                ⟹ 🔴 **계약을 약화하지 않고 revert** 했다(작업트리 clean)
             🟡 **다음 세션의 좁은 설계(조사 0 · 바로 구현)**
                🔴 패널을 되살리지 않는다(WU-152 유지) ·
                🟢 **결론 영역(`MarketPriceComparison`)이 후보 행을 그린다** —
                   그 컴포넌트는 이미 셀러 화면에 있고 `rows` 를 **이미 받는다**(:134·:199)
                🔴 `selectMiSameCandidates` 의 가격 집계 선별(SAME+판매중+가격확인)은
                   **건드리지 않는다** — 별도 하위 구역에 `PRESUMED_SAME` 행을 세운다
                   (가격 축 유입 0 · 정책 변경 0 · DIP-01 의 그 모양)
                🔴 선택 저장 배선은 `MiPanelView` 소유다(`handleDomesticReview`) ⟹
                   그 핸들러를 끌어올리는 것이 유일한 배선 작업이다(typecheck 가 확인)
                🔴 넘지 말 것 — 커머스 탭 노출 금지 · DOM 예산 · HIDDEN=빈 화면
[낡음]       **CORE-E2E-CLOSE-01** — 🟡 **코드 PASS · CEO 화면 확인 1회만 남았다**
             🔴🔴 **Audit 트랙 종료**(CPO LOCK) — TEXT_CONFIRMED · blocker · 소매길이 ·
                Identity threshold · Registry · adapter · Search provider **전부 재논의 금지**
             【STEP 1 경로 확인 — 코드 읽기】 사슬이 연결돼 있다
                `/check:183 webSearch:true` → `runner:1556` → `collectWebSearchUrls`
                → `buildDiscoverySearchQuery`(Query Planner) → pool → Crawl → Evidence
                → `judgeDomesticCandidate`(Identity) → `priceTierFromLink`(Price) → MI → UI
                → UI 선택 POST `/api/price-history/[id]/candidate-reviews`
             【STEP 3~5 숫자 — 실측(새 Search 0 · 기존 Production 산출 + 재측정)】
                products 2 · searches **1/상품**(retry 0 · variation 0 · split 0)
                후보(샵 대표) **23** · SAME **11** · PRESUMED_SAME **8**
                가격 보유 **20/20** · 가격 자격 **18** · 🇰🇷 **3** · 🌎 **16**
             【STEP 6/7 — 마운트 DOM 으로 닫았다 · 계약 9】
                🟢 보인다 — 판매처 · 상품명 · URL(링크) · 판정 라벨 · 가격 · 통화 ·
                   국내/해외 · **가격 없는 후보도 「가격 미확인」으로 남는다**
                🔴 숨는다 — matchTruth · TEXT_CONFIRMED · priceTier · COMPARISON ·
                   blocker 토큰 전수 · matchLevel · Apify · WEB_SEARCH · provenance **0건**
                🟢 선택된다 — 버튼 렌더 + 클릭이 콜백 발화 + `candidate-reviews` 배선
                🔴 `onReview` 없으면 선택 UI **0** (기존 구역 불변 · WU-081)
             🟢 변이 **N1~N4 전부 FAIL → 복구**(환산 · 「0원」 · verdict 토큰 노출 · 저장 끊기)
                🔴 N3 1차는 **내 변이 설계 오류**(렌더 안 되는 상수) — 렌더 자리로 바꿔 재확인
             🟢 회귀 **743 / 9,702 passed / 0 failed** · tsc 0 · build 0
             🟡🟡 **남은 것은 CEO 육안 1회** — `/pipeline → B226AC009 → 새 분석`
                ① 후보가 좋은가 ② 가격이 붙었는가 ③ 선택할 수 있는가
                🔴 **Production UI PASS 로 적지 않는다** — CTO 는 그 화면을 볼 수 없다
[낡음]       **PP-01 CLOSED** — 🟡 **PARTIALLY_SEPARABLE** · 정책 결정은 CPO
             🟢 계측만 · 운영 **0** · Search **0** · Crawl **0** · 정책 **0**
             【TEXT_CONFIRMED 7건 전수】(샵 대표 분모)
                biskuit.kr        SAME       code B226AC009  blk BRAND_MISMATCH+NO_TITLE_OVERLAP  ₩88,000
                cissywears.com    SAME       code null       blk AUDIENCE_LINE                    £33
                kids21.com        SAME       code null       blk AUDIENCE_LINE                    S$70
                🔴 m.luxboy.com   DIFFERENT  code B226AC009  blk NO_TITLE_OVERLAP                 ₩59,000
                kolkid.ca         SAME       code null       blk AUDIENCE_LINE                    C$56
                rboutique.com     SAME       code null       blk (없음)                           $44
                billsstore.com.au SAME       code null       blk AUDIENCE_LINE                    ₩70,000
             🔴🔴🔴 **누출과 가장 가까운 정답을 기존 Evidence 로 가를 수 없다**
                biskuit(SAME) ↔ luxboy(DIFFERENT) — code **둘 다 B226AC009** ·
                color/material/fit **둘 다 null** · images 둘 다 1 · market 둘 다 KR
                🔴 blocker 수 2 ↔ 1 · 근거 수 2 ↔ 3 ⟹ **둘 다 역방향**(정답이 더 약하다)
                🔴 실제로 가른 것은 제목의 **「긴팔」** 하나 = **새 축**(소매 길이) ·
                   WU-123/125 가 「N=2 · 일반화 금지」로 닫은 자리 · GARMENT_FORM 미발화
             🟡 **부분 분리 하나** — 조건 「`NO_TITLE_OVERLAP` 없음」
                SAME 유지 **5/6** · SAME 손실 **1** · DIFFERENT 누출 **0**
                🔴 그런데 잃는 1건이 `biskuit.kr` ₩88,000 = **국내 유일한 정답 가격** ·
                   국내 TEXT_CONFIRMED 는 그 둘뿐 ⟹ **국내 가격 축이 빈다**
             🟢 계약 **7**(PP-C1~C8) · 변이 **N1~N6 전부 FAIL → 복구**
                🔴 내 가드가 **또 뚫렸다**(N1) — 1600자 슬라이스에 D 표가 섞여
                   `r.human` 이 거기서 발견됐다 ⟹ 🟢 **A 블록만** 자르도록 강화
             🟢 회귀 **742 / 9,693 passed / 0 failed** · tsc 0 · build 0
             🟡 **CPO 결정 — 선택지 셋(trade-off 가 숫자로 나왔다)**
                ① 현상 유지         정답 17 · 누출 1 · 🇰🇷 가격 유지
                ② NO_TITLE_OVERLAP 제외  정답 16 · 누출 **0** · 🔴 🇰🇷 가격 ₩88,000 손실
                ③ STRONG 만 허용    정답 11 · 누출 0 · 🔴 TEXT_CONFIRMED 정답 6 손실
[낡음]       **MT-01 CLOSED** — 🟢 **결정축 확정: `matchTruth`** · 정책 결정은 CPO
             🟢 계측만 · 운영 코드 **0** · Search **0** · Crawl **0** · 정책 **0**
             【B. matchTruth × human × 가격】 분모 **23**(샵 대표만 · 나머지는 matchTruth 없음)
                STRONG_IDENTIFIER  11 · hSAME 11 · hDIFF 0 · 금액 11 · **자격 11** ·
                                   자격률 100% · SAME정밀 **100%** · 누출 **0%**   🟢
                TEXT_CONFIRMED      7 · hSAME  6 · hDIFF 1 · 금액  7 · **자격  7** ·
                                   자격률 100% · SAME정밀  **86%** · 누출 **14%**  🟡
                CONFLICT            5 · hSAME  3 · hDIFF 1 · 금액  5 · **자격  0** ·
                                   자격률   0% · SAME정밀   75% · 누출  25%       🟢 전부 차단
             🔴🔴🔴 **PE-01A 의 반증이 «확증» 됐다** — 같은 blocker 가 matchTruth 로 갈린다:
                `TEXT_CONFIRMED + AUDIENCE_LINE` 4 → 자격 **4**(전부 허용)
                `CONFLICT       + AUDIENCE_LINE` 2 → 자격 **0**(전부 차단)
                ⟹ 「AUDIENCE_LINE 8 중 4 만 자격」의 원인은 **blocker 가 아니다**
             🔴 누출 1건 전 칸 — `m.luxboy.com` · PRESUMED_SAME · **TEXT_CONFIRMED** ·
                COMPARISON · elig=true · [NO_TITLE_OVERLAP] · ₩59,000 · human DIFFERENT
                🔴 같은 조합에 `biskuit.kr`(human SAME · ₩88,000) ⟹ precision **1/2**
                   ⟹ 그 조합을 끊어도 **순이득이 아니다**
             🟢 CONFLICT **10건 → 가격 자격 0**(COMPOSITION 1건 포함) = 세트 보호 유지
             🟡 **분모 주의** — blocker 표(전 행)와 matchTruth 표(샵 대표만)는 분모가 다르다
                `MODEL_CODE_AGE_LINE` 4 → **2** · `AUDIENCE_LINE` 8 → **6**(샵 대표 기준)
             🟢 계약 **8**(MT-P1~P8) · 변이 **N1~N6 전부 FAIL → 복구**
             🟢 회귀 **741 / 9,686 passed / 0 failed** · tsc 0 · build 0
             🟡 **다음 = CPO 가격 정책 결정** — 선택지는 `matchTruth` 단위다:
                ① `STRONG_IDENTIFIER` 만 허용 → 누출 0 · 🔴 TEXT_CONFIRMED 정답 6 손실
                ② 현상 유지(둘 다 허용) → 정답 17 · 🔴 누출 1
                ③ 조건부 — 🔴 CTO 가 설계하지 않았다(정책)
[낡음]       **PE-01A CLOSED** — 🔴🔴 **blocker 는 가격 자격의 결정자가 아니다**(반증)
             🟢 계측만 · 운영 코드 **0** · Search **0** · 가격/Identity 정책 **0**
             【측정 기준 LOCK】 Recovery = `JUDGED(샵 대표)` AND verdict SAME/PRESUMED
                baseline **17/25 (68%)** → 현재 **19/25 (76%)**
                🔴 `72%`(18/25)는 내 **오프라인 스크립트**(정의 B · stopAt 무시) 값이었다 —
                   하니스 산출이 아니다. 정의 B 21/25(84%)는 **보조 참고값**
             【가격 — 두 축 LOCK】 `priceAmountPresent` ≠ `priceEligible`
                SAME/PRESUMED **20** · 금액 **20** · 🔴 **가격 자격 18**
                🔴 `19/19 → 20/20` 은 **서로 다른 두 하니스** 값을 나란히 적은 것(내 오류) —
                   같은 하니스로는 **18 → 20** 이고, 늘어난 2 는 **tier EXCLUDED** 라
                   **실제 가격 축은 불변** 이다
             【blocker × human × 가격 자격】 (SAME/PRESUMED 전수 · 새 Search 0)
                (blocker 없음)                12  hSAME 12  hDIFF 0  금액 12  **자격 12**
                AUDIENCE_LINE                  8   hSAME  8  hDIFF 0  금액  8  **자격  4** 🟡
                MODEL_CODE_AGE_LINE            4   hSAME  3  hDIFF 1  금액  4  **자격  0** 🔴
                NO_TITLE_OVERLAP               2   hSAME  1  hDIFF 1  금액  2  **자격  2** 🔴
                SAME_SELLER_DISTINCT_LISTING   2   hSAME  2  hDIFF 0  금액  2  **자격  0**
                BRAND_MISMATCH                 1   hSAME  1  hDIFF 0  금액  1  **자격  1**
             🔴🔴🔴 **반증** — 같은 blocker 안에서 자격이 갈린다(AUDIENCE_LINE 8 → 4) ⟹
                결정자는 `matchTruth`(→ `priceTierFromLink`)이고 **blocker 가 아니다**.
                「blocker 별 허용/제외」 정책은 **이 데이터에서 성립하지 않는다**
             🟢 누출 1건의 출처 확정 — **`NO_TITLE_OVERLAP`**(m.luxboy ₩59,000) ·
                🔴 단 같은 blocker 의 다른 1건은 **human SAME** ⟹ precision 1/2(순이득 아님)
             🟢 `COMPOSITION`(세트)은 verdict CONFLICT 라 **분모에 없다** = 가격 유입 **0**
             🟢 계약 **7**(P1·P2·P2-b·P3~P6) · 변이 **N1~N6 전부 FAIL → 복구**
                🔴 내 가드가 **두 번 뚫렸다**(N5·N6) — 둘 다 보고 줄을 **slice** 해 강화
             🟢 회귀 **740 / 9,678 passed / 0 failed** · tsc 0 · build 0
             🟡 **다음 = CPO 가격 정책 결정** — 🔴 blocker 축이 아니라 **`matchTruth` 축** 이다
[낡음]       **AGE-LINE-POLICY-01 구현 완료** — 🟢 recovery 17→19 · 누출 불변 1
             🔵 CPO GO 범위 그대로 — **품번 보호 전역 해제 0**. 조건 **셋** 이고 전부 필요:
                ① `modelCode === "conflict"`  ② 충돌이 **MODEL_CODE 하나뿐**
                ③ **연령 어휘를 뺀** `coreTitleTokens` **완전 일치**(부분·fuzzy ❌)
                🟢 「연령 어휘인가」는 기존 owner `resolveAudienceLine` 이 판단(새 사전 0)
             🔴🔴 **AB/AC 를 SAME 으로 만들지 않았다** — `MODEL_CODE_AGE_LINE` blocker 를
                세워 **보류(PRESUMED_SAME) 이하** 로 묶는다. 충돌은 **그대로 적힌다**
                (셀러가 「품번이 다르다」를 잃지 않는다) · `tier` 는 **EXCLUDED 유지**
                ⟹ 🟢 **가격 축 미유입** 이 이 정책의 안전 경계다
             【실측 · 새 Search 0】 Human SAME 25
                SAME 11 → **11**(불변) · PRESUMED 6 → **8**(+2) · CONFLICT 3 → **1**
                recovery **17/25 → 19/25 (68% → 76%)**
                🟢 Human DIFFERENT 누출 **1 → 1**(불변) · 가격 **20/20(100%)** · 🇰🇷 3 불변
                🔴 `cemarose.ca` 는 토큰에 `light` 가 하나 더 많아 **예외 미발화**(설계대로)
             🔴🔴 **리포가 이 구조를 전에 반려했었다**(CORE-2AO · `core-2an` AN-0) —
                그 기록이 「깨진 계약 **넷** 을 먼저 설명하라」고 요구한다. 🟢 이번 구현에서
                그 넷은 **전부 통과** 한다(쌍 C · 96칸 EXCLUDED · WU-143 A-1 · CONFLICT 우선)
             🟢 계약 신규 **10** · 변이 **N1~N6 전부 FAIL → 복구** · 기존 계약 **6건 갱신·강화**
             🟢 회귀 **739 / 9,671 passed / 0 failed** · tsc 0 · build 0
             🟡 **②(blocker PRESUMED 가격 제외)는 CPO HOLD** — 현재 표본에서 순손실
[낡음]       **AGE-LINE-01 CLOSED** — 🔴 **기술 수정 0 · 정책 결정 2건만 남았다**
             🟢 측정 완료 · **새 Search 0** · 운영 코드 **변경 0** · 계약 10 신설
             【baby 라인 9건이 «세 부류» 로 완전히 갈린다】
             ① 🔴 품번이 읽힌 **4건** → `CONFLICT` · reason 이 **「충돌: 모델코드」 한 줄뿐**
                `bobochoses.com`(공식몰) AB040/AB046 · `junioredition` · `cemarose.ca`
                🔴🔴 그 후보들의 form·color·material·fit·**coreTitleTokens 가 전부 일치** 한다
                   (공식몰은 material 이 **글자 그대로 동일**) — 다른 것은 품번 하나다
                🔴🔴 그런데 `reasons` 에 **「근거」가 0개** 다 ⟹ 품번 충돌이 나면
                   **다른 축을 세지 않는다**. 그것이 「과도함」의 실체다
                🟢 junioredition 설명문이 스스로 적는다 — 「… **Product code B226AB040**」
                ⟹ **§16 STOP A**(품번 보호 전역 제거 필요) · CTO 가 열지 않았다
             ② 🟡 품번 null **4건** → **이미 `PRESUMED_SAME` + 가격 보유** = 살아 있다
                blocker `AUDIENCE_LINE`(「보류: 연령 라인 CHILD ↔ BABY」)
                🟢🟢 **같은 reasons 안에 모순이 있다** — 「관측: 사이즈 체계 AGE ↔ MONTH —
                   **사이즈 라인 차이이고 같은 모델로 본다**」. 두 축이 같은 사실을 다르게 본다
                🔴 WU-143 이 `AUDIENCE_LINE` 제거를 시도했고 **false SAME 13건** 이 났다
             ③ 🟢 **1건은 CONFLICT 가 정답** — `bornyesterdaykids` 는 제목이
                「… T-shirt **& Denim Pants Set**」 = **세트 상품** 이다(COMPOSITION)
             ⟹ 🟢🟢 **기술적 false negative = 0**
             🔴🔴 **§8/§9 가격 제외는 «순손실» 이라 구현하지 않았다**(실측)
                제외 대상 7 중 **6건이 human SAME** · DIFFERENT 는 1건뿐
                제외하면 KRW 후보가 **1건** 만 남는다(₩88,000·₩70,000 정답이 같이 사라진다)
                blocker 종류로 갈라도 — AUDIENCE_LINE 5(전부 SAME) · NO_TITLE_OVERLAP 2(1/2)
             🟢 baseline 불변 — recovery 18/25(72%) · kids 14/16(88%) · 가격 19/19
             🟡 **CPO/CEO 정책 결정 2건** ① AC↔AB 품번 ② blocker PRESUMED 가격 제외
             🟢 회귀 739 / 9,668 passed / 0 failed · tsc 0 · build 0
[낡음]       **DIF-03 CLOSED** — 🔴 **기술적 후보 손실 0 · 남은 것은 AC↔AB 정책 하나**
             🔴🔴 **내 DIF-02 숫자가 틀렸고 내가 잡았다** — `NOT_IN_POOL 9` 중 **7건이
                손실이 아니었다**. 운영은 사이트 canonical(`/products/<handle>`)을 후보로
                싣는데 GT 는 `/en-kr/collections/…` 라 raw 매칭이 어긋났다.
                ⟹ 하니스 키를 **판매처+handle** 로 교체(운영 코드 0 · CPO §3-C).
             【FUNNEL 보정】 GT 37 → 풀 35/37 → ⑧ 통과 32 → 샵 대표 23
                NOT_IN_POOL **2** — REDIRECTED_AWAY 1(WU-075 의도) · UNREACHABLE 1(외부)
                ⟹ 🟢🟢 **기술적 candidate loss(CASE B) = 0**
             【Human SAME recovery】 25건 → **18/25 (72%)**
                🟢 같은 라인 kids/AC  16건 → **14/16 (88%)**
                🔴 다른 라인 baby/AB   9건 → **4/9 (44%)**  ← 손실이 전부 여기 있다
                baby 손실 5 전수 = **CONFLICT**(MODEL_CODE 4 · COMPOSITION 1)
             🔴🔴 **CPO §12 STOP 조건 성립** — recovery 개선의 유일한 레버가 AC↔AB 다
                ⟹ 코드 수정 0 · **CEO/CPO 정책 결정으로 올린다**
             🟡 누출 1 — `m.luxboy.com` PRESUMED_SAME · blocker `NO_TITLE_OVERLAP` ·
                KR ₩59,000 VERIFIED. 🔴 최소 방어안은 **「blocker 있는 PRESUMED 를
                금액 집계에서 제외」**(WU-123/125 가 이미 설계) — 🔴 가격 집계 변경이라 §10 LOCK
             🟢 가격 — SAME/PRESUMED **18/18 (100%)** · VERIFIED 16 · 🇰🇷 3 · 🌎 14
             🟢 회귀 737 / 9,658 passed / 0 failed · tsc 0 · build 0
[낡음]       **DISCOVERY-IDENTITY-FUNNEL-02** — 🔴 **Identity 수정 조건 불성립 · STOP**
             🟢 측정 완료 · **새 Search 0**(입력 = CEO 가 이미 라벨한 GT URL 44건)
             【FUNNEL】 GT 44 → 풀 35 → ⑧ 통과 32 → 샵 대표 **23**
                멈춘 칸 — NOT_IN_POOL 9 · GATE_DROPPED 3 · NOT_SHOP_BEST 9 · JUDGED 23
             【Human SAME recovery】 🔴 **판매처(호스트) 단위가 정직한 분모** 다
                URL 단위   26 → SAME 7 + PRESUMED 6 = **13/26 (50%)**
                판매처 단위 17곳 → SAME 6 + PRESUMED 4 = **10/17 (59%)**
                손실 7곳 — GATE_DROPPED 2 · **CONFLICT 2** · NOT_IN_POOL 2 · NOT_SHOP_BEST 1
             🔴🔴 **지배 원인 = MODEL_CODE conflict (AC ↔ AB 라인)** · 실측 확인
                `bobochoses.com`(**공식몰**) b226**ab**040 / b226**ab**046 · lvl very_high
                `cemarose.ca` · `junioredition.com` 도 같은 축
                ⟹ 여는 것 = **품번 보호 해체**(WU-069/070 측정) ⟹ §13 **STOP**
             🟢 GATE_DROPPED 2 는 **DIP-01 이 이미 보존** 한다(화면에 선다 · 가격엔 0)
             🟢 Negative — Human DIFFERENT 11 중 누출 **1**(m.luxboy PRESUMED ₩59,000)
             🟢 가격 — SAME/PRESUMED **18건 중 금액 18/18(100%)** · VERIFIED 16 ·
                🇰🇷 3 · 🌎 14  ⟹ **STEP 4(가격 부착) 구조는 이미 성립** 한다
             🔴 Identity/threshold/8축/Query/Search/MI/Registry **변경 0**
             🟡 **CPO 결정 1건** — 「AC ↔ AB 라인 차이를 동일상품으로 볼 것인가」
             🟡 CEO 확인 1회 — DIP-01 「🧪 증거 부족으로 판정하지 못한 후보」 화면
[낡음]       **DISCOVERY-IDENTITY-PRICE-01 STEP 1~3** — 🟢 구현·회귀 완료 · 배포 대기
             🔴🔴 STEP 1 Funnel 실측(10상품 · **새 Search 0** · 기존 산출물 재사용)
                Search 10/10 · organic **67** · accepted **31** · usable/MI자격 **18**
                🔴 **AI Search 출처 최종 후보 4/18 (-14 · 78%)**  ← 최대 손실
                최종 후보(전 producer) **33** · 가격 **33/33** ·
                SAME 7 · PRESUMED 26 · **SIMILAR 0 · CONFLICT 0 · UNKNOWN 0**
             🔴🔴 STEP 2 병목 = ⑧ `isEvidenceEvaluationWorthwhile` (운영 함수 실측)
                SIMILAR·UNKNOWN·CONFLICT·판정없음 → **전부 DROPPED**(matchLevel=low 일 때)
                AI Search 후보 matchLevel 은 **전건 low**(WU-088 64/64)
                ⟹ 「SIMILAR 0」은 데이터가 아니라 **게이트의 성질** 이다
             🟢 STEP 3 수정 — `WeakCandidateEvidence`(좁은 타입 · 7번째 배열)
                🔴 비용 그대로(추가 HTTP **0**) · 게이트 완화 **0** · threshold **0**
                🔴 `priceTier`·`priceKrw`·`matchTruth`·`verified` **칸 자체가 없다**
                   ⟹ MI/가격 집계에 **타입 수준으로** 못 들어간다
                🟢 화면 = 「🧪 증거 부족으로 판정하지 못한 후보」(기본 접힘 · 맨 뒤 ·
                   행마다 판정 라벨 · 「가격 비교·판매 판단에 쓰이지 않습니다」)
             🟢 계약 **21**(소스 10 + 마운트 DOM 11) · 변이 **M1~M8 전부 FAIL → 복구**
             🟢 회귀 **737 files / 9,658 passed / 0 failed** · tsc 0 · build 0
             🔴🔴 **계약이 내 결함을 배포 전에 잡았다** — `checkRan` 에 `weak` 가 없어
                **후보가 전부 버려진 상품에서는 구역째 사라졌다**(= 고치려던 그 모양)
             🟡 **다음 = STEP 4**(배포 → 따져 화면 E2E) · CEO 확인 1회
[낡음]       **E2E-ROOTCAUSE-FIX-02 STEP 1** — 🔴 **7번째는 오추출이었다 · 수정 완료**
             🔴🔴 STEP 1 판정 = **7번째 INVALID** (CPO 가 요구한 그 검증)
                snapshot `0306c272-…` · title `Sergio Tacchini Men's Magro Long **Sleeve1**`
                → code **`SLEEVE1`** · source **title**(내가 추가한 축) · labeled=false
                ⟹ 제목 오타가 만든 **「단어+숫자1」** 이고 품번이 아니다
             🟢 **그 사례만** 고쳤다(CPO §3 「전체 규칙을 흔들지 않는다」) —
                제목 축에 **「숫자 ≥ 2」** 조건 추가(사전 0 · 사이트 분기 0)
                `SLEEVE1`(숫자 1) 차단 · `AW26MS185`(5) · `B226AC009`(6) **유지**
             🟢 분모 **7 → 6 복귀** · 그 6 은 전부 **설명문 라벨** 출처(실측)
             🟢 1순위 성과는 그대로 — Little Luna `code = AW26MS185` ·
                Query 에 **"AW26MS185"** 식별자로 포함
             🔴 대가(적어 둔다) — 숫자가 **정확히 하나** 인 진짜 품번은 놓친다
                (「모르면 UNKNOWN」 방향 · 거짓 품번은 충돌 오판을 만든다)
             🔴 **STEP 2~6 미실행** — Cafe24 price=null · material=FW26 ·
                color="Our Grey" · Track B/C 후보 funnel · 따져 화면
             🔴 내 실수 — `toBe(6)` 일괄 치환이 무관한 **비용 상한**까지 바꿨다(되돌림) ·
                커밋/스크립트에서 백틱을 쉘이 **두 번** 치환했다(파일로 써서 해결)
[낡음]       **E2E-ROOTCAUSE-FIX-01**
[낡음]       **E2E-ROOTCAUSE-FIX-01** — 🟡 PARTIAL · **1순위만 구현**(CPO 우선순위)
             🟢🟢 **제목에서 품번을 읽는다** — Little Luna `code: null → AW26MS185`
                Query 에 **"AW26MS185"** 가 식별자(따옴표)로 들어간다(실측)
             🟢 새 모양 규칙 **0** — slug 축과 같은 규칙(6~20자 · 영숫자 · 글자+숫자 ·
                숫자시작 금지) ⟹ `8Y`·`FW26`·`2026` 이 **구조적으로** 빠진다
             🟢 우선순위 계약 = **라벨 → 제목 → slug**(기존 값 덮어쓰기 금지 · 소스로 잠금)
             🔴🔴 **2·3순위는 못 했다**(세션 용량) — Cafe24 `price = null` ·
                `material = FW26`(시즌) · `color = "Our Grey"` 는 **그대로 남아 있다**
             🔴🔴 **기존 벤치마크 셋에서 「품번 보유 6 → 7」** 이 됐다(의도된 증가) —
                🔴 **그 7번째가 어느 스냅샷이고 값이 옳은지는 «미검증»** 이다.
                   계약에 그대로 적어 뒀다. **다음 작업의 첫 항목.**
             🔴 Track B/C(후보 funnel)도 **미실행** — 재료는 `query-adopt-01-production.json`
             🔴 내 실수 1 — `toBe(6)` 일괄 치환이 **무관한 비용 상한까지** 바꿨다(되돌림)
             🟢 전문 `docs/HANDOFF-E2E-ROOTCAUSE-01.md`(Track A 원인) + 아래 커밋
[직전]       **E2E-ROOTCAUSE-01 Track A**
[낡음]       **E2E-ROOTCAUSE-01 Track A** — 🟡 PARTIAL · 운영 코드 변경 **0**
             🔴🔴 **「한글 URL 이라 못 읽는다」는 반증됐다** — Little Luna 는
                shape PRODUCT_PAGE · 디코딩 정상 · HTML OK · 이미지 **18** ·
                제목/브랜드/색상 확보 · Query **생성됨**
             🔴 진짜 결함 넷(전부 **일반 계층** · 사이트 전용 아님 · **고치지 않았다**)
                ① Little Luna **price = null** ② **제목에 `AW26MS185` 가 있는데
                   brandModelCode = null**(생산자가 설명문 라벨+slug 둘뿐)
                ③ material 에 **시즌코드 `FW26`** ④ color 에 **`Our Grey`**
             🟡 가장 큰 레버 = ② — E2E-HISTORY-10 의 「8/10 NO_MODEL_CODE」 owner 다
                🔴 제목에서 품번을 읽는 것은 **Identity 입력 변경** ⟹ CPO 판정
             🔴 Track B/C(후보 funnel)는 **미실행**(세션 용량) — 🟢 재료는 이미 있다:
                `query-adopt-01-production.json`(같은 10상품 전 단계)
                ⟹ Main Story 는 거기서 🇰🇷 3 · 🌎 3 · **miniboutique SAME/EXACT** 를 냈다
                   「동일/유사가 거의 없다」는 그 상품에선 **사실이 아니다**
             🟢 전문 `docs/HANDOFF-E2E-ROOTCAUSE-01.md`
[직전]       **QUERY-ADOPT-01**
[낡음]       **QUERY-ADOPT-01** — 🟡 **PARTIAL** · 운영 Query **채택·배포 완료**
             🟢 운영 신호 = **「국내해외 동일상품 판매처」**(CPO 채택 · A/B 실측 근거)
                구조·개수 불변 · **1 Product = 1 Search** 유지 · Preview **10/10**
             🟢 Production E2E **10/10 Search** · raw 67 → evidence **33**
                SAME **7** · PRESUMED 26 · 🇰🇷 **4** · 🌎 29 · **UNKNOWN 0**
             🟢🟢 **국내 축이 처음으로 끝까지 갔다** — Main Story `miniboutique.co.kr`
                **KRW 117,000 · SAME · tier EXACT · market KR** (URL+판매처+가격+판정이
                한 후보 객체에) · 국내 참고가격 3건(deuxbebe·donokids·miniboutique)
             🟢 **재투입 누락을 고쳤고 즉시 발화** — Bobo Choses 재투입 10 → evidence 6 → 🇰🇷 ₩88,000
             🟢 **`117` 결함 사라짐** — domesticLowestKrw = **117000**(deuxbebe 수정+오염행 삭제 확인)
             🔴 한계 — Bobo/Mini rodini raw **0**(SP-10 실행 간 변동 · A/B 땐 85>74) ·
                테니스 5 중 4 가 evidence 0(**Candidate/Crawl 축** · 이번 범위 아님) ·
                해외 집계 상한 오염(12,700 GBP)은 그대로(WU-111 · 가격 정책)
             🟢 1회용 토큰/라우트 **폐기 완료**(env 0 · 소스 참조 0 · HTTP 404 미사용)
             🟡 **CEO Action 1회** — Main Story 화면: ₩117,000 · miniboutique 동일상품 ·
                그 행에 URL/판매처/가격이 같이 있는가
             🟢 전문 `docs/HANDOFF-QUERY-ADOPT-01.md`
[직전]       **QUERY-SIGNAL-AB**
[낡음]       **QUERY-SIGNAL-AB** — 🟢 **측정 완료** · 운영 Query **변경 0**(A 유지)
             🔴 **「테스트 2」는 이번 이전에 실행된 적이 없다**(내가 만든 적 없음)
                🟡 가까운 변종은 SP-09/10 의 `S-C`「국내외 판매처」 —
                   국내 Evid 1→7 이지만 **Crawl 17→8 · 한 상품 해외 0** 이었다
             🟢 두 조건 **모두 10/10 Search** · failed 0 · skipped 0 · 1P=1S 유지
             raw 후보   테스트1 **74** ↔ 테스트2 **85** (+11)
                       🔴 Mini rodini 는 0 → **9**(테스트1 에서 organic 0 이었다)
             🇰🇷 URL    테스트1 **1**(관측범위 하한) ↔ 테스트2 **8**(전수 · 6개 상품)
                       🔴 그 8 중 11st·kream 은 **NOT_AVAILABLE 정책 차단** ·
                          11st/lfmall 일부는 **검색 결과 페이지** ⟹ 「국내 후보 8」 아님
                       🟢 상품 상세로 보이는 것 — miniboutique · croket ·
                          **sergiotacchini.co.kr**(브랜드 한국 공식몰)
             🔴 분모 비대칭 — 테스트1 은 투영이라 🇰🇷 가 **하한** 이다(raw 74↔85 는 대등)
             🔴 SP-10 변동(같은 질의 URL 겹침 3~30%)이 유효 ⟹ **1회 관측** 이다
             🔴 **CTO 가 운영 Query 를 바꾸지 않았다** — Crawl~Identity 를 안 돌렸고
                SP-09/10 의 반대 증거가 있다 ⟹ **채택은 CPO 결정**
             🟢 1회용 토큰/라우트 **폐기 완료**(env 0 · 소스 참조 0 · HTTP 404 미사용)
             🟢 전문 `docs/HANDOFF-QUERY-SIGNAL-AB.md`
[직전]       **DISCOVERY-TO-MI-CANONICAL-01**
[낡음]       **DISCOVERY-TO-MI-CANONICAL-01** — 🟡 **PARTIAL** · 운영 코드 변경 **0**
             🟢🟢 **① AI Search 목록 → ② MI SAME 목록 → ③ 가격/판매처** 가 닫혔다
                B226AC009: 후보 **4** → crawl 3 → evidence 3 → **SAME 3**
                (PRESUMED 0 · SIMILAR 0 · DIFFERENT 0 · UNKNOWN 0 · 보류/충돌 **0**)
             🟢 **후보가 준 단계는 하나뿐** — ④ crawl 에서 `UNREACHABLE` 1건.
                ②③⑤⑥⑦ 손실 **0** ⟹ **비교→MI SAME 은 손실이 없다**
             🟢 §11 근거 확보 — 「품번 완전 일치 → EXACT_IDENTIFIER」까지 운영 문장 그대로
             🟢 해외 축은 **끝까지** 간다 — SAME 3 → URL 3 → 가격 3 → GBP 37 · USD 58
             🔴 **PASS 5 만 못 넘는다** — AI Search 가 **국내 URL 0건** 이라 분모가 0
                (owner = Search 축 · §10 이 Query 동결 ⟹ **CPO 가 별도 WU 로 지정**)
             🔴 PASS 7 — 따져 화면 **CEO 확인 미완**(CTO 는 그 칸을 볼 수 없다)
             🟢🟢 §4~§6 확인 — 국내/해외가 **이미 한 집합** 이다(같은 evidence 타입 ·
                같은 가격 함수 · `market === "KR"` 한 줄로만 갈린다) ⟹ 별도 모델 **불필요**
             🟢 전문 `docs/HANDOFF-DISCOVERY-TO-MI-CANONICAL-01.md`
[직전]       **DOMESTIC-SAME-PROVIDER-01**
[낡음]       **DOMESTIC-SAME-PROVIDER-01** — 🟡 **PARTIAL**
             🔴🔴 **CPO 한 질문의 답 = 아직 NO** — AI Search 가 B226AC009 에서
                **국내 URL 을 0건** 냈다(organic 4 전부 해외) ⟹ 표시할 것이 없었다
             🟢🟢 **그런데 파이프라인은 준비돼 있다** — 재투입 축에서 그 모양이 실제로 난다
                `biskuit.kr` = URL + **₩88,000** + PRESUMED_SAME + KR + VERIFIED_CURRENT
                (CEO 가 본 ₩88,000 의 근거가 바로 그 후보다 · 숫자만 뜬 게 아니다)
             🔴 국내 2건 중 하나가 `m.luxboy.com ₩59,000` 이고 **human DIFFERENT** 다 ⟹
                국내 참고가격을 **최저가** 로 잡으면 틀린 상품이 이긴다(WU-077 그 모양 · 미수정)
             🟢 탈락 15건 중 **한국 TLD 0** ⟹ pool/policy/crawl/evidence/market/price
                어디에서도 **국내 후보를 잃지 않는다**
             🔴🔴 **분모 정정** — human SAME 18 중 **한국 TLD 는 `biskuit.kr` 하나** 다
                ⟹ 「과거에 국내가 여러 개」가 아니라 **애초에 1~2** 였다
             🟢🟢 **국내/해외는 이미 같은 데이터 모델** — 둘 다 `GeminiTransientEvidence` ·
                가격 함수도 같은 함수 · 갈리는 건 `market === "KR"` 한 줄 ⟹ 국내 전용 모델 **불필요**
             🟢 owner 맵 확정 — 화면 「국내 참고가격」 = `candidateDomesticPrice`(일시),
                `domesticLowestPriceKrw` = `price_observations`(영속) · **다른 칸**(통합은 CPO 승인)
             🟢 §13 **수정 완료** — `deuxbebe.ts` 캡처 `([0-9][0-9,]*)` ·
                117,000→117000 · 134,000원→134000 · 품절→null · 변이 2 FAIL ·
                오염 관측 **1행 삭제**(정상 2행 확인 후 · 잔존 0)
             🟡 CPO 결정 — ① AI Search 국내 URL 0 을 열려면 **별도 WU**(§14 Query 동결)
                ② 국내 참고가격의 **최저가 선별**(₩59,000 틀린 상품 ↔ ₩88,000 정답)
             🟢 전문 `docs/HANDOFF-DOMESTIC-SAME-PROVIDER-01.md`
[직전]       **CANDIDATE-SYNC-01**
[낡음]       **CANDIDATE-SYNC-01** — 🟡 **PARTIAL** · 운영 변경 = **UI 문구 한 자리**
             🔴🔴 **국내 후보 1건의 원인 = Search coverage + «내 하니스 누락»**
                Bobo Choses: raw 4 → pool 4 → policy 4 → crawl 4 → evidence 3 → DOM 5
                WEB_SEARCH 3행은 **전부 해외** · 🇰🇷 1건은 DOMESTIC_LISTING 산출
                ⟹ pool/policy/crawl/market/price/UI 에서 **잃은 국내 후보 0**
             🔴🔴🔴 **§17 1회용 라우트가 `reviewedSameUrls` 재투입을 빠뜨렸다** —
                DB 실측 `candidate_reviews` origin_code=B226AC009 · SAME **13행** 존재
                ⟹ 「후보 1건」은 **내 하니스 수치** 다. CEO 가 「🔄 다시 분석」을 누르면
                   `/check` 가 그 13을 재투입한다(**코드 변경 불필요**)
             🔴🔴 **`117` 의 정체 = Production 가격 쓰기 결함** (원인 한 줄까지 특정)
                `price_observations` DEUXBEBE 같은 URL — 10-08 **117,000** · 10-28 **117**
                `deuxbebe.ts:47` `([0-9]+)` 가 **콤마를 못 받아** `117,000` → `117`
                🟢 국내 목록 탐색 경로는 같은 상품을 117,000 으로 **정확히** 읽었다
                🔴 **고치지 않았다**(Site adapter 금지) ⟹ **CPO GO 필요** ·
                   저장된 `117` 행도 같이 정리해야 한다(최저가를 그 행이 이긴다)
             🟢 owner 분리 확정 — 화면 「국내 참고가격」 = `candidateDomesticPrice`(일시),
                `domesticLowestPriceKrw` = `price_observations`(영속) · **다른 칸**
             🟢 의미 충돌 제거 — 「…국내 판매처는 **없습니다**」 → **「국내 가격 참고값」**
                🔴 1차에 문장 셋을 다 뺐는데 **내 owner 판단이 틀렸다** → note/scope 복귀
                🟢 기존 계약 4파일이 그 과잉 제거를 잡았다(약화 0 · 문자열만 교체)
             🟡 CEO Action 1회 — B226AC009 화면: 부정문 없는지 · 후보 몇 건 서는지
             🟢 전문 `docs/HANDOFF-CANDIDATE-SYNC-01.md`
[직전]       **QUERY-ARCH-01 §17~§20**(Production Search 10/10)
[낡음]       **QUERY-ARCH-01 §17~§20** — 🟡 **PARTIAL** · 운영 로직 변경 **0**
             🟢🟢 **Production Search 10/10** · 전건 `searches:1` · failed **0** · skipped **0**
                ⟹ `1 Product = 1 Search` 가 Production 에서 지켜졌다
             🟢 funnel — organic **74** → accepted 31 → usable 19 → MI자격 18 →
                Evidence **31**(OVERSEAS_AUTO 19 · WEB_SEARCH 9 · DOMESTIC_LISTING 3)
                SAME **6** · PRESUMED_SAME 25 · 🇰🇷 **4** · 🌎 25 · UNKNOWN 2
             🟢🟢 **AI Search 가 국내 후보를 낸 첫 사례** — Main Story `miniboutique.co.kr`
                KR ₩117,000 VERIFIED · 국내 참고가격 3건(deuxbebe·donokids 포함)
             🟢 **API 31 → Client 31 → mounted DOM 31 · 소실 0**(Production 실제 행으로 검증)
             🔴 남은 한 칸 = **§20 CEO 화면 확인(NO)** — CTO 는 로그인 뒤 화면을 볼 수 없다
             🔴 발견한 결함 셋(전부 **고치지 않았다**) — ⒈ UNVERIFIED 금액이 해외 집계
                상한을 오염(12,700 GBP 등 · WU-111 구조) ⒉ Main Story `domesticLowestKrw`
                가 **117**(후보집계는 117,000 · 다른 분모 · MI 금지) ⒊ Racchetto Polo 에서
                **원상품 호스트가 후보로** 섰다(자기참조 계약 구멍 여부 **미측정**)
             🟢 1회용 토큰/라우트 **폐기 완료**(§10 ⑥⑦⑧⑨ · env 0건 · 소스 참조 0)
             🟡 CEO Action 1회 — Main Story · Bobo Choses 두 상품 화면 확인
             🟢 전문 `docs/HANDOFF-QUERY-ARCH-01-PRODUCTION.md`
[직전]       **QUERY-ARCH-01 §15/§16**(Query Preview 10/10) · **E2E-HISTORY-10**
             🟢🟢 **Query 생성 2/10 → 10/10** — `NO_MODEL_CODE → Search 0` 닫혔다
             🔴 진짜 원인은 조립기가 아니라 **재료** 였다 — 운영 호출부가
                `productName/color/productType: null` 을 넘기고 있었다(두 곳 다 고침)
             🟢 설계 = BRAND + [CODE] + 디자인 코어≤4 + 사실≤3 + 「동일상품 판매처」
                (SP-09 가 실측한 신호 · 🔴 SP-08 이 NO-GO 한 **긴 자연어 목적문 아님**)
             🔴 **이 조합 자체는 미측정** 이고 SP-10 이 잰 실행 간 URL 겹침은 3~30% 다
             🔴 §17 10회 Search 는 CTO 불가 — APIFY 토큰 Production 전용 Encrypted
             🟡 CPO 결정 ① §17 개시 여부 ② fit/`100%` 보일러플레이트 제거 여부
             🟢 전문 `docs/HANDOFF-QUERY-ARCH-01.md`
[직전]       **E2E-HISTORY-10** — 🔴 **FAIL** · 코드 변경 **0**(측정·계약 전용)
             대상 = 아동 5(브랜드·호스트 **전부 다름**) + 테니스 5(🔴 브랜드 1·호스트 1 뿐)
             🟢 ① 원본 상품정보 확정 **10/10**(제목·브랜드·색상·가격 전건)
             🔴🔴 ② AI Search 가 **10건 중 8건에서 «실행되지 않는다»**(`NO_MODEL_CODE`)
                — Query owner 가 **품번 전용**(query-planner.ts:97) 이고
                  품번 생산자가 **둘뿐**(라벨 설명문 · URL slug · dna.ts:144)
             🔴 그런데 **품번이 없는 상품이 아니다** — 원문에 모양이 있다
                (BOSS `HB-J53497-10P` · Mini rodini `V276025-9848` · 테니스 `STS226M50459` …)
             🔴 따져 화면 도달 **아동 0/5 · 테니스 0/5** — 후보 탐색이 시작조차 안 된다
             🟡 CPO 결정 셋 — ⒜ Query 축 확대(🔴 주석이 명시 금지) ⒝ **품번 생산자 확대**
                ⒞ 현행 유지(🔴 테니스는 영구 후보 0). **CTO 가 고르지 않았다**
             🟡 CEO Action — `/pipeline` 에서 **2건만** 「🔄 다시 분석」 1회씩
                (Bobo Choses B226AC009 · Main Story AW26MS185 · 🔴 나머지 8건은 눌러도 Search 0)
             🟢 전문 `docs/HANDOFF-E2E-HISTORY-10.md`
[직전]       **MARKET-ATTRIB-01** — 🟢 조사 완료 · **코드 변경 0**
             🟢 `UNKNOWN+KRW` 를 국내로 올릴 **일반 증거 경로가 이미 있고 배선돼 있다**
                (`MarketEvidence` 강한 3 + 종합기 · **강한 2 + KRW = 사실 셋** · WU-020 §4 유지)
             🔴 **danawa 는 그 길로도 KR 이 안 된다** — 원문에 `사업자등록`·`통신판매`·
                `개인통관` **각 0회**(정규식 실패가 아니라 **서빙 HTML 에 없다**)
             🟢 반례도 0 — `junioredition/en-kr`(KRW 61회) **강한 신호 0** ⟹ 보호 유지
             🟡 CPO 선택 — ⒜ 현행 유지 ⒝ 「가격비교 사이트는 판매처가 아니다」 명시
                ⒞ 증거 축 확대 🔴 **지금 제안하지 않는다**(WU-063/077 로 되돌아간다)
[직전]       **E2E-CLOSE-01** — 🟡 **PARTIAL · 사슬은 닫혔다 · 남은 것은 «정책»**
             🔴🔴 POLICY-GATE-01 «이후» funnel(같은 9 URL) —
             `supplied 9 → accepted 3(정책 차단 **4**) → usable 1 → miEligible 1`
             남은 host = **danawa 하나** 이고 그것은 `market=UNKNOWN` ⟹ 🇰🇷 구역이 아니라
             「🛰 AI 검색 후보」에 선다 ⟹ **🇰🇷 구역 후보 = 0**(버그 아님 · 약관 귀결)
             🔴 **`11st` 이 그 실행의 유일한 KR 후보였는데 우리 정책이 막았다**
             🟢 사슬은 전부 잠겼다 — response(E2E-06) · state/rows(E2E-04) ·
                **바깥패널→MiPanelView(이번 추가 · 변이 H1)** · 렌더러→DOM(변이 D1)
             🔴 `MiPanelView` **전체 마운트는 못 했다** — 운영 응답 fixture 를 추측하다
                두 번 터뜨려 멈췄다(그 홉은 **소스 축** 으로만 잠금)
             🟡🟡 **CPO 판정 하나로 모인다** — 국내 대형 마켓이 대부분 `NOT_AVAILABLE` 이라
                AI Search 가 국내를 찾아와도 **열 수 있는 곳이 거의 없다**
                ⒜ 그 분류를 재검토할 것인가 ⒝ 국내는 등록부 경로만 쓰고 AI Search 는 해외 축으로
[직전]       **BROWSER-FALLBACK-03** — 🟡 PARTIAL (CEO 가 올린 **실제 Farfetch HTML**)
             🟢 ProductGroup 인식 · `title` · `sku 37620037-6` · `breadcrumbPath` 확보
             🔴🔴 **`price = null`** — 실제 Farfetch 는 `offers.priceSpecification[]` 이고
                우리 추출기는 **그 모양을 안 읽는다**(가격비교가 목적인데 그 값이 빈다)
             🔴 `brand` · `description` · `color` 전부 null — **부모 ProductGroup 칸이 버려진다**
                (Junior Edition 에서도 **같은 결함 재현**)
             🔴 `B226AC009` 는 화면 문구가 **「Brand style ID」** 라 기존 라벨 정규식
                (`product|article code`)에 **안 걸린다** — 새 parser 만들지 않았다
             🔴🔴 **BF-02 의 「Farfetch 46 USD」를 철회했다** — 내가 손으로 만든 fixture 가
                `offers.price` 모양이어서 생긴 **거짓 양성** 이었다
             🟡 CPO 판정 셋 — ⒜ priceSpecification ⒝ 부모 칸 보존 ⒞ 품번 라벨 확장
                🔴 셋 다 **운영 원상품 경로에도 영향** 이 있다
[직전]       **BROWSER-FALLBACK-02** — 🟡 PARTIAL(junioredition 실제 HTML)
             🟢 실제 HTML(junioredition 826KB)을 **기존 추출기**에 넣으니
                `title` 🟢 · `sku` 🟢 · `price 68,600 KRW` 🟢 (schema 변경 **0**)
             🟢 `ProductGroup + hasVariant` 는 **이미 지원**(N-3.54) — 새 추출기 불필요
             🟡 `brand`·`description` 은 빈다(variant 노드를 돌려주는 탓으로 **추정** · 미확정)
             🔴 **farfetch 전체 HTML 로는 한 번도 못 돌렸다** — 서버 403 · CTO 브라우저 0
             🔴🔴 **내 1차 보고 두 문장을 철회했다** — 없는 칸(`name`)을 읽고
                「추출 실패」·「다른 상품을 집었다」로 적었다(typecheck 가 잡았다)
[직전]       **BROWSER-FALLBACK-01** — 🔴 현재 북마클릿은 **Case A**(URL 만 전달 · 서버 재fetch)
             🔴🔴 현재 북마클릿은 **Case A** 다 — `a[href]` 만 긁어 **URL 목록을 내비게이션**
             으로 넘기고 **서버가 그 URL 을 다시 fetch** 한다 ⟹ 403 을 전혀 건드리지 않는다
             🔴 서버에 **데이터를 받는 입구가 없다**(`candidateUrls` 뿐 · route 전수 0)
             🟡 Case B 는 **구조적으로 가능**(순수 추출기 `extractFromJsonLd` 가 이미 있다)
                — 🔴 단 **미검증** 이고 farfetch 는 **JSON-LD 부재**로 그마저 막힐 가능성
             🔴 V1·V2(브라우저 접근·DOM 읽기)는 **CTO 가 측정할 수 없다**(브라우저 0)
[직전]       **POLICY-GATE-01** — 🟢 **정책 비대칭 해소·배포**
             「수집 가능 여부는 **어디서 발견했는가** 가 아니라 **어떤 사이트인가**」(CPO)
             🟢 술어 **owner 하나**(`isCollectionBlocked`) · 생산자 **5곳 배선** · 등록부 경로 불변
             🔴 **`NOT_AVAILABLE` 만** 막는다 — `MANUAL`(=미조사)까지 막으면 danawa 가 사라진다
             🔴 Search 는 **안 막는다** — 발견은 남고 `COLLECTION_NOT_AVAILABLE` 로 **사유 기록**
             🔴 그 결과 **11st 1건이 후보에서 빠진다 — 그것이 의도다**(회귀로 읽지 않는다)
             🟢 변이 **G1~G6 전부 FAIL** · 회귀 9,573 · typecheck 0 · build 0
[직전]       **E2E-08** — 🟡 403 복구 **HOLD**(실질 상한 1~2건) · 그 조사에서 위 비대칭을 발견
[직전]       **E2E-07** — 🟢 입구 손실 `raw 9 → usable 2` · 최대 손실 **403 5건(71%)**
             403 5건 중 **3건(gmarket ×2 · coupang)은 우리 등록부가 이미 `NOT_AVAILABLE`**
             (= 약관으로 수집 대상 아님) ⟹ 「뚫기」는 기술이 아니라 **약관 결정**
             farfetch 는 200 이어도 **JSON-LD 없음**(JS 렌더) ⟹ 실질 복구 상한 **1~2건**
             🔴🔴 **`11st.co.kr` 도 NOT_AVAILABLE 인데 AI Search 경로가 크롤해 후보를 만들었다** —
             `collection_strategy` 게이트가 **등록부 검색에만** 걸리고 URL 풀에는 안 걸린다
             🟢 추천 = **E(미복구)** + 정책 비대칭 먼저 판정 · 🔴 **구현 0 · 운영 코드 0**
[직전]       **E2E-07** — 🟢 입구 손실 `raw 9 → usable 2` · 최대 손실 **403 5건(71%)**
             `raw 9 → PRODUCT_PAGE 7 → accepted 7 → usable **2** → miEligible 2`
             🔴🔴 **단일 최대 손실 = 403 · 5건(최종 손실의 71%)** —
             gmarket ×2 · coupang · farfetch · babyshop (🇰🇷추정 3건 포함)
             🟢 **검색 결과에 국내 후보는 6/9 로 충분했다** ⟹ **Query 문제가 아니다**
             🔴 403 은 **세기만 했다** — UA·Cookie·Proxy·브라우저·retry **전부 0**(SP-13 유지)
             🟡 403 대응은 **제품/기술 의사결정** — CTO 가 열지 않는다(CPO 판정)
[직전]       **E2E-06** — 🟢🟢 재주입으로 response 까지 직접 증명(CASE A)
             저장된 Search 결과를 **운영 runner 에 재주입**(mock 은 검색 호출 하나뿐) ⟹
             `supplied 9 → accepted 7 → usable 2 → miEligible 2` ·
             **`webSearchEvidence = array(2)`**(11st `KR` · danawa `UNKNOWN`) = **CASE A**
             ⟹ 🔴 UI 도 response 도 아니다. CEO 화면의 0 은 **그 실행의 공급** 이다
             🔴 CPO 전제 정정 — 그 `JUDGED` 는 **CEO 09:44 실행의 값이 아니다**(분모 다름)
             🔴 **danawa 는 market UNKNOWN** 이라 🇰🇷 구역이 아니라 「🛰 AI 검색 후보」에 선다
NEXT         🔵 **CTO 가 할 일이 없다** — 다음 실행 1회의 `[SP07-pool]` 이 공급을 그대로 말한다
             🔴 그 1회를 **만들지 않는다**(`1 Product = 1 Search`) · 재실행으로 때우지 않는다
             🔵 전략은 **docs/DISCOVERY-STRATEGY-LOCK.md** 에 고정됐다(세션 바뀌어도 남는다)
CEO ACTION   🔵🔵 **있다** — docs/DISCOVERY-E2E-02-SCREEN-CHECK.md **부록** 대로
             현재 배포본에서 **「새 상품 분석」 «1회»** · 볼 것은 셋뿐
             (① 🇰🇷 국내 후보가 행으로 보이는가 + **「AI 검색」 출처 표시** ② 해외 후보 유지
              ③ 국내 참고가격 · 해외 최저 소싱가 정상)
             🔴🔴 **같은 상품을 다시 분석하지 않는다** — `1 Product = 1 Search` 를
             우리가 먼저 깨는 일이다(CPO 정정 · CTO 의 「한 번 더 돌리면 된다」는 **철회됐다**)
CLOSED       UX-01 · UX-02 · SAME-01 · SAME-02 · STEP 5 ·
             **SAME-03**(화면 + CEO GT 10/10) · **SAME-04**(FN 3건 원인 확정) ·
             **DESC-EVIDENCE-01**(provenance + 6축 + probe 4축 · 운영 2경로 배선) ·
             **IMAGE-EVIDENCE-01**(공급 32/32 · 판별 실증 · GO) ·
             **IMAGE-EVIDENCE-02**(C22 공급 0→1 · 정규화 Evidence · READY) ·
             **FINAL-VISUAL-01**(QA X-Ray · 운영 UI 격리 · 운영 파일 변경 0) ·
             **SEARCH-PROVIDER-02/03/04**(URL 분류기 2줄 · Query 폭 · Q2/Q3) ·
             **SEARCH-PROVIDER-05**(Q1~Q8 + Planner 8축 전수 64회 · 526 URL · 운영 배선 0) ·
             **SEARCH-PROVIDER-06**(목적형 I-1~I-3 · 🔴 상품명 영어 Query 는 국내 0 · 품번 축만 섞인다) ·
             **SEARCH-PROVIDER-07**(🟢 단일 Query 운영 배선 · 1 Product = 1 Search · MI 미연결) ·
             **SEARCH-PROVIDER-08**(목적 문구 PoC · 🔴 효과는 「목적」이 아니라 「한국어」 · 구현 0) ·
             **SEARCH-PROVIDER-09**(판매처 Signal PoC · 🟢 품번 없어도 Search 0 아님 · 구현 0) ·
             **SEARCH-PROVIDER-10**(안정성 2회 관측 · 🔴 URL 겹침 3~30% · 국내 82%가 한 상품 · HOLD) ·
             **SEARCH-PROVIDER-11**(파이프라인 전수 · 🔴 원상품 47%가 품번 없음 · 입구 손실 44%) ·
             **SEARCH-PROVIDER-12**(🔴🔴 입구 손실의 절반이 **우리 분류기** · 1-hop 은 이미 작동) ·
             **SEARCH-PROVIDER-13**(`-item-{id}.aspx` 상품 분류 · UNKNOWN→PRODUCT 50 · 오분류 0 · 🔴 회수 0) ·
             **SEARCH-PROVIDER-14**(직접 vs 1-hop 분리 · 1-hop 증분 Evidence **4**(+6%) · 오염 0) ·
             **DISCOVERY E2E**(Search 1회 → 후보 3 → 전부 PRESUMED_SAME · 🔴 사람 확인 0/3 ⟹ **HOLD**) ·
             **DISCOVERY E2E-03**(🔴 **단독으로는 닫히지 않았다** — E2E-04 가 이어서 닫는다)
Git          clean · origin/main 0/0 · Production / 200
회귀         **719 files / 9,561 passed / 0 failed / 153 skipped** · typecheck 0 · build 0
```

🔴🔴🔴 **E2E-04 가 남기는 영구 교훈 — 「배선했다」를 「보인다」로 쓰지 않는다**
```
패널의 evidence 소비처는 **넷** 이다(둘이 아니다):
  ① marketComparisonInput.rows      → 📊 시장 판단(집계)
  ② <TransientCandidateSections>    → **후보 카드(화면 행)**
  ③ buildMarketJudgement([...])     → MI 패널 가격 판단
  ④ judgementSummaryInput.transient → 요약 문장
🔴 E2E-03 은 ①만 고쳤다 ⟹ 집계는 움직이는데(`comparisonSellers 2`) **화면 행은 0** 이었다.
🟢 이제 계약이 **runner 결과 타입에서 생산자를 전수로 뽑아** ①~④ 와 🇰🇷 합집합 · 출처 배지까지 본다.
🔴 그리고 **소스 계약으로 완료를 선언하지 않는다** — 마운트 DOM 축을 같이 둔다(헌장 §5).
```

🔴 **CTO 가 할 코드 작업이 없다.** 다음은 **CPO 판정** 이다 — matcher 를 CTO 가 열지 않는다.
🔴 **용어는 여섯뿐** — MEASURED / CLOSED / HOLD / REJECT / 측정불가 / STOP.
🟢 종료된 WU 상세·정합표·과거 측정은 전부 `docs/ARCHIVE-CLOSED-WU.md` 에 있다(막혔을 때만 연다).

---

## 0-A. 🔵🔵🔵 **SPRINT AUTONOMY RULE**(CPO 확정 2026-11-03) · 🔴 모든 Sprint 에 적용

🔴🔴 **CPO 가 운영 방식을 정정했다** — 「조사 → 확인 → 구현 → 확인 → 계약 → 확인 → 배포 →
확인」은 **Sprint 구조가 아니다.** 그 방식이 개발 속도를 떨어뜨리고 **CPO 가 전략을 볼
시간을 없앴다.**

```
🟢 올바른 구조
   CPO 가 **Sprint 목표·완료 조건·범위·금지·품질 기준·보고 형식** 을 **한 번에** 정의한다
        ↓
   CTO 가 **완료 조건을 충족할 때까지 자율 실행** 한다
        (조사 → 설계 → 구현 → 계약 → mutation → regression → typecheck → build → deploy
         → 실제 운영 측정)
        ↓
   **Sprint 완료 보고 1회**
        ↓
   CPO 가 **제품/전략 종합 판단** → 다음 Sprint 선정
```

🔴 **CTO 가 묻지 않는 것**(중간 검토 요청 금지):
```
❌ 「이 위치가 맞습니까」 ❌ 「이 방식으로 진행할까요」 ❌ 「계약을 먼저 만들까요」
❌ 「다음 단계로 갈까요」 ❌ 「운영 실행을 해볼까요」(배포 «전»)
🟢 중간에 발견되는 **기술적 선택은 CTO 가 합리적으로 결정** 한다.
```

🔴 **escalation 은 여섯 가지일 때만**(전략을 바꾸는 것):
```
제품 전략 · 사용자 경험 «원칙» · 비용 정책 · Search 정책 자체 ·
Identity/가격 «판정» 정책 · **Sprint 범위를 벗어나는 변경**
```

🔴🔴 **그러나 용량 보고는 «질문이 아니다»** — 한 세션에 완료 조건까지 못 가면 §4-C 대로
**clean 지점에서 멈추고 좌표를 남긴다**(작업트리를 더럽힌 채 끊기는 것이 가장 나쁘다).

### 🔵 Sprint 완료 보고 — **10절**(CPO 가 판단할 수 있는 자료여야 한다)

```
① Sprint 목표   ② 실제 완료 내용   ③ 변경 파일/commit/deploy   ④ 테스트 및 품질
⑤ **실제 운영 측정 결과**   ⑥ Before → After   ⑦ **전략적으로 무엇이 해결됐는가**
⑧ 아직 남은 문제   ⑨ 다음 Sprint 에서 해야 할 것   ⑩ **CTO 가 제안하는 개선안**
🔴 「코드 완료 보고」가 아니다 — ⑤⑦⑩ 이 빠지면 CPO 가 전략 판단을 할 수 없다.
```

---

## 0-B. 🔵🔵🔵 **「그래서 지금 뭐 하고 있고 다음에 뭐 하지?」 — 일곱 칸으로 답한다**

🔴 **CEO 가 페이지마다 다시 묻지 않게 하기 위한 절이다**(CPO 확정 2026-11-02).
🔴 보고할 때 이 일곱 칸을 **같이** 갱신한다 — 하나만 고치면 다음 페이지가 과거를 읽는다.

```
[전략]      원상품 1개 → AI Search 로 국내/해외 **동일·유사 판매처를 최대한 많이** 찾고
            → Evidence/Identity 로 판단 → **실제 소싱가** 를 붙여
            → 셀러가 **판매처 선택 + 최종 판매가 확정** → 등록
            🔴 우리가 만드는 것이 **아닌** 것 — 100% 동일상품 판정기 · 완벽한 크롤러 ·
               완벽한 가격 DB · **후보를 줄여 정확도만 올리는 시스템**
            🟢 철학 — 「정답을 주는 것이 아니라 **좋은 후보를 많이** 찾아 가격·근거와 함께
               보여주고 **셀러의 판단을 돕는다**」
[현재 단계]  🟢🟢 **SPRINT 3 — CLOSED**(CPO 판정 2026-11-03) ·
            🔵 **다음 = SPRINT 4 — Search Supply Diagnosis**
            ```
            🟢 Sprint 3 가 해결한 것(한 줄씩)
               관측 불가능 → **관측 가능**(실패 4칸: name·status·code·timeout)
               로그 의존   → **Snapshot 영속**(`workspace.searchRun`)
               공급원 불명 → **생산자별 측정**(WEB_SEARCH·OVERSEAS_AUTO·DOMESTIC_LISTING·GEMINI)
               가격 혼입   → **자격 기반 차단**(SIMILAR 가 최저 확인가가 되던 경로)
               UI 의심     → **근거로 부정**(props 8 → selector 8 → DOM 8)
            🔴 CEO 화면 확인은 **CPO 가 대신 판정** 했다 — 추가 요구 없음
            ```
            🔴🔴 **SPRINT 4 에는 «선행 Gate» 가 붙었다**(CPO 2026-11-03) —
               `SEARCH INTENT / CANDIDATE SUPPLY GATE` 를 **먼저** 통과시킨다.
            ```
            핵심 질문 하나 — 🔴 AI Search 가 「상품을 검색」하고 있는가, 아니면
              **「이 상품과 동일/유사한 상품의 국내·해외 «판매처» 를 찾는 검색」** 인가.
              `brand + product name` 뿐이면 **FAIL**.
            C1 **runtime 최종 query** 를 코드 경로와 함께 증명(선언값이 아니라 실제 전달값)
            C2 query 에 식별정보 + **국내·해외 동일상품 판매처 탐색 의도** 포함 PASS/FAIL
            C3 **Market neutrality** — 입력 URL 이 국내/해외라고 Search 시장을 제한하지 않는다
            C4 `query → raw → parsed → dedup → producer → candidate → evidence → visible`
               각 단계 공급량 추적 · Case A~E(Search/parser/producer/Evidence/UI)로 가른다
            C5 **실제 상품 3개 이상** — 🔴 새 CEO 실행 요청 **0**(누적 `searchRun`·기존 저장 사용)
            C6 문제면 **원인 + 최소 수정 범위** 특정   C7 정상이면 **N≥5 진단으로 복귀**
            C8 Sprint 3 회귀 **불변**
            🔴 금지 — MAX_*·provider·retry·timeout·질의 수 · SAME/PRESUMED threshold ·
               Evidence scoring · GT policy · **UI/UX** (층을 섞지 않는다)
            🟢 PASS 면 그대로 ↓ 아래 목표로 복귀 · FAIL 이면 **SEARCH QUERY INTENT CORRECTION**
            ```
            🔵 **SPRINT 4 본목표 = 「Search 공급 부족이 상시인가 간헐인가」를 데이터로 판정**
            ```
            기준  `searchRun` 누적 **N ≥ 5** · pages · organic · perPage · 실패 여부 ·
                  공급원 분포  🟢 추가 운영 실행 요청 **0**(셀러 분석 때마다 자동 누적)
            판정 후 분기 — 상시 부족 → provider/parameter · 간헐 → retry/timeout/안정성 ·
                          정상 범위 → **Search 를 건드리지 않고 다음 병목으로**
            🔴 지금은 **아무것도 다시 뜯지 않는다**(Search 파라미터 재조정 = 범위 초과)
            🔴 첫 관측(B226AC038) — failed false · pages 1 · perPage [3] · organic 3 ·
               WEB_SEARCH 1 · OVERSEAS_AUTO 4 · DOMESTIC_LISTING 1 ⟹ **N=1 · 판정 보류**
            ```
[이전 단계]  SPRINT 3 — P3 구현·계약 완료
            🔴🔴 **P3 는 «빼는 작업» 이 아니었다 — 측정이 그 이유를 말한다**
            내가 1차에서 지목한 둘이 **전부 기존 결정** 이었다:
              ⒜ 「국내 가격과 해외 소싱가를 기준으로 …」 → CPO 가 **한 줄로 줄여 고정** ·
                 계약 **둘** 이 「설명문 == 1줄」로 잠가 뒀다
              ⒝ 「현재 확인된 정보만으로는 …」 → **WU-130 ②** 가 「조회하지 않았다」로
                 읽히는 것을 막기 위해 일부러 넣었다(지우면 더 나쁜 오독)
            🔴🔴 그리고 **내 1차 진단이 하니스 산물이었다** — 기존 `firstScreen()` 이
               닫힌 `<details>` 를 **통째로 제거** 해 `<summary>` 까지 지웠다 ⟹
               「🌎 칸이 빈칸」·「②에 답 못함」·「비대칭」 **셋 다 거짓** 이었다
               🟢 실제 1차 = 「**해외 소싱 후보 4곳 · 후보 보기**」가 보인다
            🟢 ⟹ P3 산출물 = **그 상태를 계약으로 잠근 것**(운영 코드 **0**)
[완료]      **P0 Case A** · **P1 Price Eligibility** · Contract **14** · Mutation **M1~M7** ·
            **P2 TEST B**(자격 미달 1 → 0 · SAME 5 유지) · Regression **9,940/0** ·
            Typecheck **0** · Build **0** · **Push** · **Deploy**(`d68beab3`·`f59bba76` · 0/0)
            🟢 그 전 자산 — 후보 저장(`candidate_reviews`) · Identity 6상태 · 국내·해외 가격
            배선 · 추천가 · `priceOverrideKrw`(**최종가 owner · 새로 만들지 않는다**) ·
            통화 환산/환산불가 · **re-entry 복원**(재진입에 Search/Crawl 재실행 0)
[미해결]    🟡 **CEO 5문항 하나만 남았다**(Q1~Q5 · 실제 따져 화면)
            🟢 P3 ✅ · UXR-D/F/P/S/C ✅(마운트 DOM 8 PASS) · M-UX ✅(4종 적용·FAIL·복구) ·
               최종 Regression ✅ **9,948/0** · typecheck ✅ 0 · build ✅ 0
            🔴 TEST A(B226AC043) **MEASUREMENT UNAVAILABLE** — 0 으로 적지 않는다
[현재 STOP] **없다.** 🔴 단 **TEST A(B226AC043)는 `MEASUREMENT UNAVAILABLE`** —
            운영 DB/APIFY 접근 불가 · 🔴 **0 으로 처리하지 않는다**
[다음 CTO]  🔵🔵 **P0~P2 를 다시 조사하지 않는다. START-HERE 에서 바로 P3 로 진입한다.**
            P3 UI/UX FINAL → UXR 5 → M-UX 7 → Full Regression → Typecheck → Build
            → Deploy → Production evidence → **CEO 5문항** → **SPRINT 3 CLOSE**
            🔴 **다시 설계하지 않는다 — 구현 → 계약 → 변이 → 회귀까지 끝낸다.**
            🔴 P3 불변 — 국내/해외 `MarketColumn` **대칭** · 소싱가/추천가/최종가 **분리** ·
               외화 원가격 + KRW 환산 · **환산 불가 시 숫자 생성 금지** ·
               `priceOverrideKrw` **유지** · 후보 상세 **fold ≤ 1** ·
               `mi-candidate-list` **`open` 금지** · 정상 최초 결과에서 **`[다시 분석]` 을
               데이터 노출의 전제조건으로 만들지 않는다** · **새 price state/store 금지**
            🟡 작업트리 `docs/core-2m-visual-review.html` 은 **회귀가 재생성한 산출물** 이다 —
               🔴 CTO 변경물이 아니므로 **커밋하지 않고 제외** 한다
[그 다음]   🔴 Sprint 3 CLOSED **전에는 넘어가지 않는다**. 그 뒤 순서는
            STEP 2 **Seller Decision** → STEP 3 **Registration** → STEP 4 **운영 자동화**
            (대량/반복 등록 · 실패 재처리 · 상태관리 · 가격변경 · 업데이트 · 모니터링)
            🔴 즉 「찾아주는 시스템」 → **「판단해서 등록하는 시스템」** 으로 가는 것이고
               **새 기능을 마구 더하는 단계가 아니다**
```

### 🔴🔴 CTO 가 코드로 확인한 **정정 둘** — 이 전제로 측정하면 틀린다

```
① 「후보 cap 20 확보」 → 🔴 **그런 상수는 없다.** 실제로 있는 20 은 둘이고 **뜻이 다르다**:
     `MAX_SUPPLIED_CANDIDATE_URLS = 20`(run-domestic-price-check:277) = **셀러가 공급한 URL 상한**
     `RESULTS_PER_PAGE = 20`(web-search-pool:46)                      = **검색 페이지 크기**
   ⟹ 🔴 「후보 «표시» cap 20」으로 읽으면 **TEST B(Recall)의 원인을 cap 으로 오진** 한다
② 「AB↔AC age-line 무조건 DIFFERENT 정책 폐기」 → 🟡 **절반만 사실이다**
   🟢 `AGE-LINE-POLICY-01`(cross-seller.ts:983~) 이 **조기 반환을 건너뛴다** —
      단 조건 **셋 전부**(충돌이 MODEL_CODE «하나뿐» · 품번 충돌 · 연령어휘 뺀 coreTitle **완전일치**)
   🔴 **그러나 SAME 으로 승격되지 않는다** — `MODEL_CODE_AGE_LINE` blocker 를 세워
      **보류(PRESUMED_SAME) 이하** 로 남고, `MODEL_CODE` 충돌은 **언제나 적힌다**
   🔴🔴 **그래서 이것이 지금 P0 와 직접 만난다**:
      age-line 후보는 **PRESUMED_SAME → TEXT_CONFIRMED → tier COMPARISON → 집계 진입** 이다
      ⟹ P1 에서 자격을 **`SAME` 만** 으로 좁히면 **CPO 가 일부러 열어 둔 그 recall 을 닫는다**
      ⟹ 🔴 「국내 가격 축 회귀 금지」와 **같은 성질의 함정** 이다(§7-6 와 같이 읽는다)
```

---

## 1. PROJECT RESUME — 페이지를 옮길 때 이것만 붙인다

```
[PROJECT RESUME] 따져(TTAEJYO) — 스마트스토어 상품자동등록

진입점     docs/START-HERE.md  ← **이것만 읽고 시작한다**(과거 세션 내용을 붙이지 않는다)
CURRENT    CORE-DESC-EVIDENCE-01 — 지시서 **§9-Y 에 고정** · 🔴 **조사 없이 구현부터** 간다
역할       이 페이지는 [ CPO / CTO / CEO ] 중 하나다
금지       matcher · threshold · 8축 · priceTier · domesticReference · 국내가격 pipeline ·
           A/B 가격 · 셀러 UI · description 연결 · image scoring — **전부 변경 0**
재조사 금지  SAME-01 STEP 1·2·2-R 결론 · UX owner · A/B 정책 · STEP 5 · 8축
용어       MEASURED / CLOSED / HOLD / REJECT / 측정불가 / STOP — 이 여섯만 쓴다
```

🔴 **전체 역사를 복사하지 않는다.** 위 10줄이면 새 페이지가 이어서 일할 수 있다.
🔴 종료된 것은 `docs/ARCHIVE-CLOSED-WU.md` 에 있고 **막혔을 때만** 해당 절 하나를 연다.

---

## 2. 역할

| | 하는 일 | 🔴 하지 않는 일 |
|---|---|---|
| **CEO** | 실제 서비스 화면 사용 · 최종 UI/UX 판단 · 등록 결과 확인 | 코드 · Git · 아키텍처 · 중간 디버깅 |
| **CPO** (GPT) | 전략 · 우선순위 · 정책 · 작업지시 · 결과 판정 · STOP/HOLD/CLOSED · **세션 간 결론 연결** | 코드 설계 강요 |
| **CTO** (Claude) | 조사 → 구현 → 계약 → 변이 → 회귀 → typecheck → build → Git → deploy → 증거 보고 | 정책 결정 · 범위 임의 확장 |

🔴 **CTO 는 기술적으로 결정 가능한 것을 CPO 에게 반복 선택시키지 않는다.**
🔴 단 **제품 정책·전략 판단은 CPO 에게** 올린다. 🔴 **CEO 에게 「다음에 뭘 할까요」를 묻지 않는다.**

---

## 3. 🔴🔴 재조사 금지 프로토콜 — 새 페이지가 가장 먼저 읽는다

새 페이지는 **이 순서로만** 시작한다:

```
① MASTER HANDOFF 읽기 → ② §0 한 줄 상태 → ③ §11 CLOSED/HOLD/금지 → ④ §9 구현
```

**금지 행동 6**:

```
❌ 과거 작업 다시 조사            ❌ CLOSED 된 WU 재검토
❌ 이미 검증된 owner 재조사        ❌ 기존 정책을 새로 추론
❌ 과거와 결과가 다르다는 이유만으로 재실험
❌ 이전 페이지의 측정을 처음부터 반복
```

🟢 **reopen 은 CPO 가 「이 결론을 다시 검증한다」고 명시할 때만** 한다.

### 🔴 실제로 발생하면 안 되는 네 문장 (CEO 지목)

```
❌ 「국내가격이 왜 COMPARISON 인가요? 다시 조사해볼게요」      → 이미 조사됐다(§11)
❌ 「description 을 연결하면 정보가 많아지니 구현해볼까요?」    → CASE C 로 닫혔다(§10)
❌ 「B 가 88,000 이니 권장 판매가격도 88,000 으로 하죠」        → A/B 정책 확정(§6)
❌ 「판매판단은 한 곳만 두는 게 깔끔하니 오른쪽을 지웁니다」    → 「결론은 하나, 표현 위치는 둘」(§9)
```

---

## 4. NORTH STAR

이 제품은 **후보 검색 결과를 많이 보여주는 시스템이 아니다.**

```
상품 1개 입력 → 동일상품 후보 탐색 → MI 가 SAME 판정
→ SAME 상품의 판매상태/가격 확보 → 셀러에게 판매 여부와 판매가격 판단 근거 제공
```

| ❌ 중요하지 않다 | ✅ 중요하다 |
|---|---|
| 후보가 몇 개인가 | **동일상품 2~3개의 가격** |
| 유사상품·AI 결과 개수 | 🇰🇷 국내 **참고가격** · 🌎 해외 **최저 소싱가** |
| 셀러가 후보를 하나씩 판단 | **MI 판매판단 + 권장 판매가격 + 실제 판매가격 설정** |

🔴 **SIMILAR · DIFFERENT · UNDECIDED 는 seller surface 에 노출하지 않는다.**
🔴 셀러가 직접 SAME/SIMILAR 를 판단하지 않는다 — **MI 가 한다.**

**셀러가 5초 안에 답을 얻어야 한다**: 「팔아도 되는가 → 얼마에 팔면 되는가 → 왜 이 가격인가」

### 🔵 최종 방향 — 🔴 **아직 «열리지 않았다»**(CPO 확정 2026-10-24)

```
국내 시장가격 → 해외 최저 소싱가 → 비용/배송/세금/수수료 → 목표마진
             → 추천 판매가격 → 판매 여부
```

🔴🔴 **이 문장을 착수 승인으로 읽지 않는다.** `CLAUDE.md §00-B` 의 가격 보류가 그대로
유효하고 **추천 판매가 · 마진 · 예상수익 «계산» 은 §7 ABSOLUTE FREEZE 에 남아 있다.**
그 범위는 **CPO 가 따로 지정** 한다. 🟢 지금 열려 있는 입력은 **원가 한 칸** 이고, 화면은
그것이 비었다는 사실만 말한다(「🧾 현재 판단」).

### 🔴🔴 이 두 문장을 같은 말로 쓰지 않는다

```
동일상품 «확정»  = MI 가 엄격하게 SAME 으로 확정한 수   ← 🟢 **0 이어도 정상이다**
참고가격        = 동일상품으로 «보이는» 후보에서 확보한 실제 판매가격
⟹ 「MI 가 아직 확정하지 못했지만 **시장가격 정보는 확보했다**」는 상태를 숨기지 않는다
```

---

## 5. MARKET RULE

🔴 국내/해외는 **검색/MI 파이프라인을 분리하지 않는다.** 공통이다:

```
원상품 → 후보 수집 → MI SAME 판정 → 판매상태 → 가격 추출
```

**차이는 «최종 가격 해석» 만이다.**

```
🇰🇷 국내   SAME 0 → 가격대 없음 · SAME 1 → **가격대 확정 불가** · SAME 2~3 → **시장 가격대**
          🔴 평균 · 추천가격 계산 금지
🌎 해외   같은 통화 → **최저 확인가** · 여러 통화 → **통화별로 각각**
          🔴 환산 금지 · 🔴 통화가 다른 숫자를 서로 비교하지 않는다
```

---

## 6. 🔴🔴 가격 정책 A / B — 절대 혼동 금지

```
A = 권장 판매가격   «내가 얼마에 팔 것인가»   — 원가 기반 · 사용자에게 보여주는 값
    landed cost → fee → target margin → **suggestedPriceKrw**   (기존 계산 그대로)
    owner: CommerceWorkspace.tsx:1996 `recommendedPriceKrw`

B = 국내 시장가격   «시장에서 얼마에 팔리고 있는가»   — **근거** 다
    화면 명칭 「🇰🇷 국내 참고가격」 · owner: marketComparison.domesticReference
```

🔴 **금지 3** — B 를 권장 판매가격으로 사용 · A/B 를 합친 새 추천가격 생성 ·
「국내 최저가 = 권장 판매가격」으로 변경.

🟢 실측 기준선(재계산 금지) — 착지원가 ₩230,721 · **A ₩295,796** · **B ₩258,000**
(marketCase B · Net 0.6%) · 셀러 확정가 ₩295,800 ⟹ **셀러가 A 를 그대로 적용했다.**

---

## 7. ABSOLUTE FREEZE

```
MI 판정축 · SAME threshold · 8축 · crossSellerReserved · discovery algorithm ·
Registry · adapter · price_alerts · DB schema · Gemini/API 비용 구조 ·
추천 판매가격 계산 · 마진 계산 · 통화 환산 · 새 후보 검색 알고리즘 ·
새 seller candidate UI · 국내 SAME 판정축 개선
```

🔴🔴 **국내 SAME = 0 을 이번 WU 에서 해결하려 하지 않는다** — 별도 WU 다.
🟢 근거는 측정돼 있다: 첫 divergence 는 **공급**(국내 6·4 : 해외 30·25)이고 어댑터 게이트는
국내 0/2 · 해외 3/22 로 양쪽을 거의 같게 막는다. **재조사 금지.**

---

## 8. ALREADY DONE — 재구현하면 하나인 것을 둘로 쪼갠다

```
Seller Decision      최종 owner **하나**(`seller-decision`)
Price owner          시장가격 숫자를 여러 영역에서 중복 표시하지 않는다
Price interpretation 🇰🇷 가격대 · 🌎 최저 확인가 · 통화별 · 환산 0 · 추천 0
MI blocker           1차 **건수만** · 사유는 `▸ MI 상세 분석`(2차) — 삭제가 아니라 이동
후보 접힘             모든 후보 구역이 `candidate-fold`(기본 접힘 · `open` 금지)
STEP 4               권장 판매가격 A 1차 노출 + **ⓘ 가격 계산 기준 앵커 복구**(배포 `6fe1b0bf`)
```

### SAME_PRICE_CAP = 3 — 🔴 가격 «계산» 에만 적용

```
🔴 SAME **건수를 3개로 잘라 숨기지 않는다** — 「동일상품 확인 5곳」은 그대로 표시한다
🟢 가격 계산에 쓰는 데이터만 **통화별 최대 3개**(GBP 3 · USD 3 · EUR 3 …)
🔴🔴 전역 3개로 자르면 통화가 섞여 **「최저 확인가」가 거짓** 이 된다
```

🟢 계약·변이는 이미 검증됐다(`wu-148-market-price-signal` D) — **재사용하고 재구현하지 않는다.**

---

> 🔵 **[현행 2026-12-16]** 다음 한 수 — MI-RW-01 의 막힘은 **Identity 근거 공백(브랜드·품번·색상 미판독 → 보류)** 이다(B226AC009 운영 기록: 후보 12 · 가격 12 · 국내 1(biskuit KRW 88,000) — 1차의 「facts 6 → 가격 1」은 기록 보존 한계로 정정). 실시간 페이지·DB 검증은 승인 범위 밖(CPO 2026-12-16: DB 접근 요청 금지 · 취소된 네트워크 요청 재시도 금지) ⟹ 미검증으로 남긴다 — 전문 `docs/MI-RW-01-REPORT.md`.

## 9. 🟢🟢 **CORE-PRICE-SAME-03 — 화면 구현 «완료» · CEO 판정 대기**

> 🟢 산출물 **`docs/core-same03-domestic-review.html`**(4.35MB · 자립형 · 원격 이미지 0).
> 🔴 변경 — matcher **0** · threshold **0** · priceTier **0** · domesticReference **0** ·
> 가격 pipeline **0** · **셀러 UI 0** · 운영 파일 **0**(전부 `__tests__` + `docs/`).
> 🔴 **CTO 가 판정하지 않았다** — 라디오 10 × 3 전부 미선택(`checked` 속성 0).

### 🟢 실측 결과 — **국내 후보 10 / 원상품 2**

```
🇰🇷 B226AC009  biskuit.kr          PRESUMED_SAME  COMPARISON  **국내가격 포함** · BRAND_MISMATCH+NO_TITLE_OVERLAP
              donokids.com        PRESUMED_SAME  COMPARISON  미포함(KRW 88,000 · 🔴 등록부 미조회) · BRAND_UNCONFIRMED
              global.trenbe.com   **SAME**       **EXACT**   미포함(USD 80 · 해외 통화) · 보류 0 · 🔴 CEO 라벨 **충돌**
              m.luxboy.com        PRESUMED_SAME  COMPARISON  미포함(KRW 59,000 · 🔴 등록부 미조회) · 🔴 CEO 라벨 **충돌**
              miniboutique.co.kr  **UNREACHABLE** — 측정불가(🔴 빼지 않고 표시했다)
🇰🇷 B226AC010  beaumonde.co.kr(목록) SIMILAR      EXCLUDED    미포함 · NO_TITLE_OVERLAP+BRAND_UNCONFIRMED
              beaumonde.co.kr(상세) **SAME**     **EXACT**   **국내가격 포함** · 보류 0
              kream.co.kr         **UNREACHABLE** — 측정불가(🔴 실행 간 OK ↔ UNREACHABLE 로 갈린다)
              luksusbaby.kr(1)    **REDIRECTED_AWAY** — 측정불가
              luksusbaby.kr(2)    CONFLICT       EXCLUDED    미포함 · 반증 COLOR
⟹ 페이지 읽기 **7/10** · 이미지 **7/10** · 국내 참고가격 포함 **2** · 과거 판정 충돌 **2**
```

### 🔴🔴🔴 지시서를 **실측으로 정정한 것 셋** — 다시 조사하지 않는다

```
① 「wu-059/067/074 는 originCode 가 없다」  → 🟢 **틀렸다. 전부 증명 가능하게 매핑된다**
   `wu-059.origins[searchId].canonicalProduct.sku.value` 가 그 맵이고,
   🟢 **증명 두 축** 으로 잠갔다 — 원상품 제목 **6/6 일치**(59↔67) ·
   같은 후보 id 가 세 파일에서 **같은 URL 19/19**. 🔴 증명이 깨지면 조인을 **쓰지 않는다**
② 「wu-116 kream.co.kr = AC009」          → 🔴 **AC010 이다**(fixture 가 그렇게 적어 뒀다)
③ 「국내 도메인 11개」                     → 🔴 **분모가 섞여 있었다.** 그 11 에는
   ⒜ 다른 원상품(wconcept → S6 트랙수트)과 ⒝ **가치 라벨**(`wu-099/100` ·
   USEFUL/NOISE · 원상품 **B226AC112**)의 도메인이 들어 있다 —
   `miniboutique` · `mustit` · `littleluna` 가 **거기서만** 나온다
   ⟹ 🟢 동일상품 GT + 원상품 확정 + 국내 = **후보 10 · 도메인 8**
🔴 그리고 「miniboutique 가 KRW 88,000 의 출처」도 **정정한다** — 실측 88,000 은
   **biskuit.kr**(국내 참고가격에 실제로 들어간다)과 **donokids.com** 이고,
   miniboutique 는 **읽히지 않아 가격이 없다**
```

### 🔴🔴 측정불가 / 한계 — **넘겨 읽지 않는다**

```
⒜ 🔴🔴 **이 화면은 국내 판매처 등록부를 조회할 수 없다**(service-role 키 없음) ⟹
   `classifyCandidateMarket` 의 「등록부 + KRW」·「판매자 증거 + KRW」 분기가 **발화하지 않는다**.
   그래서 **KRW 후보 둘**(donokids 88,000 · luxboy 59,000)의 「KR 아님」은 **측정불가** 다 —
   🟢 화면이 그 문장을 **직접** 말한다(「운영에서는 KR 로 확정될 수 있습니다(측정불가)」)
⒝ 🔴 페이지 읽기가 **실행 간 갈린다** — `kream.co.kr` 이 한 실행에서 OK(CONFLICT/COLOR),
   다음 실행에서 UNREACHABLE 이었다. 🔴 「그 사이트를 읽을 수 없다」로 적지 않는다
⒞ 🔴 후보 `imageUrl` 은 추출 경로에서 **하드코딩 null** 이라 **IMAGE 축이 계산되지 않는다** ⟹
   화면의 사진은 `og:image`/JSON-LD 보충이고 **판정에 쓰이지 않았다**(화면에 적었다)
⒟ 🔴 **실제 따져 화면이 아니다** — 이 산출물은 `docs/` 자립형 HTML 이고 셀러 UI 연결 **0**
```

### 🔴🔴 화면이 **드러낸** 것 — 「CEO 가 SAME 이라 봤는데 왜 막혔는가」

```
🟢 `global.trenbe.com` 은 **SAME/EXACT** 이고 보류가 **0** 이다 — 그런데 **CEO 라벨이
   충돌** 한다(wu-112/111 SAME ↔ wu-059 DIFFERENT) ⟹ 🔴 **이 한 건이 이번 판정의 핵심** 이다
🟢 `beaumonde.co.kr` 상세는 **SAME/EXACT + 국내가격 포함** 이다 ⟹ 🔴 「국내 SAME 0」은
   **AC009 에 대한 문장** 이고 AC010 에서는 성립하지 않는다(섹션을 섞어 읽지 않는다)
🔴 반증(`CONFLICT`)을 만난 후보는 `axes: []` 로 **조기 종료** 되어 나머지 축이
   **계산조차 되지 않는다** ⟹ 화면이 `NOT_AVAILABLE` + 「조기 종료」로 **UNKNOWN 과 가른다**
```

### 🟢 변경 파일 — 운영 **0**

```
신규  __tests__/core-same03-inventory.ts        인벤토리·원상품 조인 증명(순수 · 네트워크 0)
신규  __tests__/core-same03-evidence.ts         8축 읽기(순수 · MI 변경 0)
신규  __tests__/core-same03-inventory.test.ts   계약 **20**(CI 상주 · 네트워크 0)
신규  __tests__/core-same03-review-dom.test.ts  **마운트 DOM** 계약(jsdom · 네트워크 0)
신규  __tests__/core-same03-domestic-review-build.test.ts  화면 생성(🔴 `CORE_SAME03_LIVE=1` 로만)
신규  docs/core-same03-domestic-review.html     **CEO 판정 화면**
🔴 `core-2m` 빌더와 그 산출물은 **한 글자도 건드리지 않았다** — 그 파일의 「내부 토큰 0」
   계약과 이 WU 의 「내부 결과 노출」 요구가 **충돌** 하므로 **파일을 둘로 갈랐다**
🟢 변이 **M1~M11 전부 FAIL → 복구**(두 모듈 **바이트 동일** 확인 · 잔여 `MUTATION` 0)
🔴🔴 **변이가 내 계약 셋을 뚫었고 셋 다 메웠다** — ⒜ 원상품 미상 가드가 **발화한 적이 없었다**
   (합성 행으로 직접 찔러 잠갔다) ⒝ 「측정불가를 빼지 않았다」가 **이미 빠진 것을 못 본다**
   (인벤토리 수 ↔ 화면 수 대조로 바꿨다) ⒞ 등록부 경고 대조가 **`0 === 0` 으로 통과**
   (발화 단언 `> 0` 을 앞에 세웠다)
```


---

## 9-B. 🟢🟢 **CORE-PRICE-SAME-04 — CEO GT 10/10 + FN 3건 원인 확정**(운영 변경 0)

### 🔴🔴🔴 분모를 먼저 적는다 — **precision 은 측정불가** 다

```
CEO 라벨   동일 **5** · 판단불가 **5** · **다른제품 0**
⟹ 🔴 「시스템 SAME 인데 사람은 다르다」 분모가 **0** 이므로 **precision 을 측정할 수 없다**.
   🔴 「오포함 0」을 정밀도 근거로 쓰지 않는다 — 분모가 없는 0 이다.
🟢 재현율 — CEO 동일 5 중 system SAME 확정 **2** · 보류(PRESUMED_SAME) **3**
🟢 국내 참고가격 진입 — CEO 동일 5 중 **2**(biskuit · beaumonde)
🔴 판단불가 5 의 성질 — **읽기 실패 3** + 목록 URL 1 + 이미지 부족 1 ⟹ **판정 실패가 아니다**
🔴 사유 **3/10 은 근거 측정불가** — 입력 사유 네 건이 글자 그대로 같았다(붙여넣기) ⟹
   donokids · m.luxboy · beaumonde 의 「무엇을 보고 판단했는가」를 그 후보 서술로 쓰지 않는다
라벨 고정 `fixtures/core-same03-human-gt.json`(**URL 키** · WU-095 교훈)
```

### 🟢 FN 3건 — **실측 trace**(운영 함수 그대로 · 복제 계산은 교차검증했다)

`cross-seller.ts:1202` → `if (!blocked && brandOk && corePoints >= SAME_MIN_AXES) return "SAME"`

| 후보 | brand | 품번 | TITLE | corePoints | 보류 | **실패 조건 수** |
|---|---|---|---|---:|---|---:|
| biskuit.kr | 🔴 **「비스킷」**(판매처명) | exact | 🔴 겹침 0 | **4** | BRAND_MISMATCH · NO_TITLE_OVERLAP | **3** |
| m.luxboy.com | 🟢 BOBO CHOSES | exact | 🔴 겹침 0 | **5** ✓ | NO_TITLE_OVERLAP | 🔴🔴 **1** |
| donokids.com | 🔴 **null** | 🔴 **null** | 🟢 +2 | **3** | BRAND_UNCONFIRMED | **3** |
| 🟢 trenbe(baseline) | BOBO CHOSES | exact | +1 | 6 | 없음 | 0 |
| 🟢 beaumonde(baseline) | Bobo Choses | exact | +1 | 5 | 없음 | 0 |

🔴🔴 **「축 하나를 열면 3건이 산다」는 거짓이다** — `m.luxboy.com` 만 **단일 차단** 이고
나머지 둘은 **세 조건이 동시에** 실패한다. 🟢 복제식(`corePoints`·`brandOk`)은 운영
verdict 와 **5/5 대조 통과** 했다(틀린 복제로 원인을 적지 않았다).

### 🔴🔴 원인 분류 — **CEO 근거는 페이지에 «있다». 칸까지 오지 않는다**

```
① biskuit    EXTRACTION + NORMALIZATION + AXIS
   raw HTML 에 보보쇼즈 **26** · B226AC009 **21** · BOBO CHOSES **3** ⟹ 공급은 있다
   🔴 그런데 brand 칸 = **「비스킷」**(판매처가 그 자리에 자기 이름을 적었다)
      ⟹ `:807 brandKnown` 참 · `:808 brandOk` **거짓** → `:835 BRAND_MISMATCH`
      🟢 WU-080 이 「extractor 가 명시된 자리를 정직하게 읽었다(결함 아님)」로 닫은 그 모양
   🔴 제목이 **한글 음역만** 이다 — [보보쇼즈·허그·헤어리·몬스터·티셔츠] ↔ [hug·hairy·monster·shirt]
      ⟹ jaccard **0** → `:929 NO_TITLE_OVERLAP` (WU-078 이 음역 축을 REJECT 로 닫았다)
② m.luxboy   🔴🔴 **AXIS 단일** (근본은 SUPPLY)
   brand ✓ · 품번 exact ✓ · brandOk ✓ · corePoints **5** ✓ ⟹ **NO_TITLE_OVERLAP 하나** 가 막는다
   🔴 원인은 그 페이지 제목에 **상품명이 없다** — 「보보쇼즈(BOBO CHOSES) 키즈 긴팔티셔츠
      B226AC009 | SINCE 2002 … 럭스보이」 = 브랜드 + 카테고리 + 품번 + 판매처 홍보문뿐
③ donokids   EXTRACTION + SUPPLY + AXIS
   🔴 brand **null** — 페이지엔 보보쇼즈 10 · BOBO CHOSES 3 이 있고 **breadcrumb 에도** 있다
      (`categoryText = "BOBO CHOSES (대) > F/W 2026 (중)"`) ⟹ brand extractor 가 **제목·breadcrumb 를
      읽지 않는다** → `:1122 BRAND_UNCONFIRMED`
   🔴 품번 **null** — 그 페이지는 **`#226AC009`** 로 적는다(「B」가 없다 · raw 에 `B226AC009` **0회**)
      ⟹ `modelCode = unavailable` → MODEL_CODE 축 **0점**(baseline 둘은 +3)
   🟢 제목 축은 **정상 작동** 했다(+2 hug/hairy/monster) — 영문 상품명을 같이 적기 때문이다
🔴 MATCH_TRUTH **0건** · PRICE_TIER **0건** — `TEXT_CONFIRMED`(`match-truth.ts:233`
   `crossSellerReserved`)와 `COMPARISON`(`domestic-product-link.ts:88`)은 **PRESUMED_SAME 의
   정상 귀결** 이다. 🟢 가격 축은 이미 통과한다(biskuit 이 국내 참고가격에 들어간다)
🔴 luxboy·donokids 의 국내 미포함은 priceTier 가 아니라 **market UNKNOWN** 이고,
   그 판정은 **등록부 미조회 때문에 측정불가** 다(운영에서는 KR 일 수 있다)
```

### 🔴🔴🔴 **CPO 판정 1건 — 코드 주석의 전제가 CEO 라벨로 반증됐다**

```
`cross-seller.ts:802-804` 가 적어 둔 경고:
  「🔴 알려진 의존 — `m.luxboy.com` 은 품번 exact 인데 human **DIFFERENT** 다.
    C3 를 켜면 그 쌍을 막는 것이 **NO_TITLE_OVERLAP 하나** 가 되므로
    그 축을 완화하는 변경과 **절대 같이** 가면 안 된다」
🔴🔴 그 전제의 「human DIFFERENT」가 **이번 CEO 라벨에서 「동일」로 뒤집혔다.**
   그리고 그 주석이 예고한 상태가 **실측으로 그대로 재현** 됐다 — 막는 것이 그 축 하나다.
🔴 **CTO 는 열지 않았다.** 완화의 안전성을 **이 표본으로 증명할 수 없다** —
   「다른제품 0」이라 WU-063~080 이 측정한 「완화 = Human DIFFERENT 동반 개방」의
   위험을 **잴 분모가 없다**. ⟹ 재개 조건은 §10 의 **「GT 기반 정밀도 재측정 WU」** 와 같다.
```

🟢 **COLOR 반증은 이 표본에서 오차단하지 않았다** — 유일한 COLOR 반증(`luksusbaby` t-shirt)의
CEO 라벨이 **판단불가** 다(동일이 아니다) ⟹ 🔴 COLOR 완화 근거로 쓰지 않는다.

---

## 9-C. 🟡🟡 **CORE-PRICE-SAME-05 — STEP 1~4 반사실 측정 완료 · 구현 «전» STOP**

> 🔴 운영 코드 **0**(matcher · threshold · 8축 · priceTier · 가격 pipeline · 셀러 UI 전부 0).
> 🔴 §11 STEP 5(통합)의 전제 — 「P0/P1/P2 가 **각각 안전성을 통과** 했을 때만」 — 가
> **충족되지 않았다.** 그래서 통합하지 않고 STOP 한다.

### 🔴🔴🔴 핵심 — **분모가 둘로 갈려 있고, 그래서 §12 를 충족할 수 없다**

```
안전성(DIFFERENT) 분모   GT 33쌍  SAME 17 · DIFFERENT 10 · UNCERTAIN 6  (wu-059 + wu-068 저장 facts · 네트워크 0)
효과(제목 문제) 분모      SAME-03 FN 3건                                 🔴 **DIFFERENT 0**
🔴 두 분모를 합치면 「recall 올랐고 leakage 없다」가 **서로 다른 표본의 말** 이 된다.
```

### 🟢 baseline (STEP 1 · 계약으로 고정)

```
TP 5/17 · FN **12** · DIFFERENT 방어 8/10 · 🔴 **FP 2** · UNCERTAIN 6(시스템 SAME 0)
🔴🔴 **baseline FP 는 0 이 아니라 2 다** — 이미 알려진 False EXACT 둘이다:
   C06 `global.trenbe.com`(WU-060) · S1-6 `www.tinyapple.net`(WU-068)
   ⟹ §12 기준은 「FP 0」이 아니라 **「2 에서 늘지 않는다」** 다
🔴 FN 12 의 원인 — BRAND_UNCONFIRMED **5** · MODEL_CODE 반증 **3** · FIT 1 · 기타 3
🔴🔴 **P0 축(`NO_TITLE_OVERLAP`)이 막는 FN = 0 / 12** ⟹ 이 GT 로 P0 효과를 못 잰다
```

### 🔴🔴 STEP 2·3·4 반사실 — **안전성 분모에서 「발화 자체가 0」이다**

| 축 | 발화한 쌍 | SAME Δ | FP Δ | 판정 |
|---|---|---:|---:|---|
| P0 TITLE 음역 | **1** (`C27` beaumonde · human **SAME**) | +0 | +0 | 🔴 **leakage 측정불가** |
| P2 MODEL_CODE 복원 | **0** | +0 | +0 | 🔴 **측정불가**(발화 0) |
| P1 BRAND 보강 | **1** (`C27` · human **SAME**) | +0 | +0 | 🔴 **leakage 측정불가** |

🔴🔴 **DIFFERENT 쌍에서 발화한 반사실이 «하나도 없다»** ⟹ `FP +0` 은 **「leakage 가
없다」가 아니라 「측정할 기회가 0 이었다」** 다(§9 측정불가 규칙).
🟢 원인은 데이터다 — DIFFERENT 10 중 **한글 토큰 보유가 1**(C22)이고, 품번 절단형은 **0** 이다.

### 🟡 효과 분모 — FN 3건(라이브 · 운영 순서)

| 후보 | baseline | P0 단독 | P2 단독 | P1 단독 | **셋 통합** |
|---|---|---|---|---|---|
| biskuit.kr | PRESUMED_SAME | PRESUMED_SAME | PRESUMED_SAME | PRESUMED_SAME | 🔴 PRESUMED_SAME |
| m.luxboy.com | PRESUMED_SAME | PRESUMED_SAME | PRESUMED_SAME | PRESUMED_SAME | 🔴 PRESUMED_SAME |
| donokids.com | PRESUMED_SAME | PRESUMED_SAME | PRESUMED_SAME | PRESUMED_SAME | 🟢🟢 **SAME** |
| | | **0/3** | **0/3** | **0/3** | **1/3** |

🔴🔴🔴 **CPO 전제가 반증됐다** — 「가장 효과가 큰 `NO_TITLE_OVERLAP` 부터」였는데
**P0 단독 효과가 0/3** 이다. 🟢 유일한 회복(`donokids`)은 **P1+P2**(brand+code)에서 나온다.

```
🔴 biskuit 가 안 되는 이유 — brand 가 **「비스킷」(판매처명)으로 «선언»** 돼 있고,
   §6 이 「inferred 가 declared 를 이기게 하지 말라」고 했으므로 **덮지 않았다**
   ⟹ BRAND_MISMATCH 가 남아 `blocked` 가 유지된다
🔴 luxboy 가 안 되는 이유 — 그 페이지 제목에 **상품명이 아예 없다**(브랜드+카테고리+
   품번+홍보문) ⟹ **음역할 대상이 없다.** 🔴 **이것은 SUPPLY 문제이고 matcher 로 못 푼다**
🟢 donokids 가 되는 이유 — brand 보강(보보쇼즈→Bobo Choses)이 `brandOk` 를 열고,
   품번 복원(`#226AC009`→`B226AC009`)이 MODEL_CODE +3 을 줘 corePoints **6 ≥ 5**
```

### 🟢 통과한 안전 게이트(§10·§12 필수)

```
🟢 필수 안전 케이스 — **품번 exact + human DIFFERENT 2건**(`C19`·`C20` junioredition ·
   품번 재사용 실례)이 **모든 축·모든 모드에서 non-SAME 유지**
🟢 새 FP **0**(FP 2 → 2) · 기존 TP 유지(5 → 5)
🟢 P2 는 **후보 코드가 null 일 때만** 발화한다 ⟹ 값이 있는 후보를 덮지 않아
   `AC042↔AC043` 충돌 보호가 **한 글자도 안 바뀐다**(전수 단언)
🟢 음역 표는 **관측된 3토큰**(허그·헤어리·몬스터) + **기존 `lookupBrandAlias` 역방향** 뿐 —
   새 번역 사전 **0**(§4 금지 준수 · 계약으로 잠금)
```

### 🔴🔴 그래서 **구현하지 않았다** — 통합을 막는 것은 둘

```
① §11 STEP 5 가 「각 축이 **안전성을 통과** 했을 때만 통합」이라 했고,
   P1/P2 의 안전성은 **통과가 아니라 측정불가** 다(DIFFERENT 발화 0)
② §12 중요 — 「SAME recall 개선 **과** DIFFERENT leakage 없음」이 **동시** 여야 하는데
   그 둘이 **서로 다른 분모** 에서만 나온다
🔴 그리고 WU-164(CPO 2026-10-22)가 같은 축을 「leakage 1건이라도 생기면 NO-GO」로
   닫았고, WU-078 은 음역 축을 **종료** 했다 — 그 REJECT 사유를 **반증할 분모가 없다**
```

### 🔵 이것을 열려면 필요한 것 **하나**

```
🔴 **한글 제목 후보가 포함된 DIFFERENT GT** — 지금 GT 의 DIFFERENT 10 은 9 가 영문-영문이다.
🟢 그 GT 가 있으면 P0/P1/P2 의 leakage 를 **같은 분모** 에서 재서 §12 를 충족할 수 있다.
🔴 **CTO 가 새 DIFFERENT fixture 를 만들지 않았다**(§8 금지) — CEO 육안 라벨이 필요하다.
🟡 가장 값싼 경로 — SAME-03 화면에 **국내 후보를 더 넣어 CEO 가 「다른제품」을 라벨** 한다
   (그 화면과 하니스는 이미 있다 · `CORE_SAME03_LIVE=1`).
```

### 🟢 재사용 하니스(네트워크 0 · CI 상주)

```
core-same05-gt.ts              GT 적재 · 운영 판정 호출 · 집계(모듈)
core-same05-gt-baseline  5     baseline 고정 · FN 원인 분포 · 필수 안전 케이스
core-same05-counterfactual 7   축별 반사실 · **발화 확인 단언** · 필수 안전 케이스 전 모드
🔴 라이브 효과 축은 `CORE_SAME05_LIVE=1` 로만 (FN 3건)
```

🔴 **내 하니스 결함 넷을 측정이 잡았다**(그대로 보고했으면 전부 거짓 결론이었다) —
⒜ baseline FP 를 0 으로 단언(실제 **2**) ⒝ 반사실 발화를 0 으로 단언(실제 title 1 · brand 1)
⒞ 발화 쌍을 DIFFERENT 로 단언(실제 **SAME** ⟹ leakage 측정불가가 드러났다)
⒟ `all` 모드에서 **음역이 brand 추론보다 먼저** 돌아 브랜드 토큰을 없앴다
   ⟹ 「셋을 합쳐도 SAME 0」이라는 거짓이 될 자리였다(**brand → code → title** 로 고정).

---

## 9-D. 🔴🔴 **CORE-PRICE-SAME-06 — STOP: P1/P2 안전성 분모 확보 불가**(운영 변경 0)

> 🔴 §7 의 STOP 조건이 **전수 검색으로 확정** 됐다. 새 DIFFERENT GT 를 **만들지 않았다**(§2).
> 🔴 운영 코드 **0** · 새 fixture **0** · matcher **0**.

### 🟢 검색 범위 — **fixture 15개 전수 · 미분류 0**

```
수집 10 · 제외 6(이유를 각각 적었다) · 🔴 미분류 **0**(계약으로 단언)
제외 사유 — wu-093 **URL 없음**(SKU 키) · wu-099/100 **가치 라벨**(원상품 B226AC112) ·
            wu-067 라벨 없음 · wu-074 probe 전용
수집 결과 — 행 **102** · 고유 URL **70**
기존 라벨 — SAME **60** · DIFFERENT **28** · UNDETERMINED **14** · 해석 실패 **0**
DIFFERENT 출처 — wu-059:7 · wu-112:6 · core-2al:6 · wu-125:4 · wu-068:3 · core-2m:1 · wu-116:1
```

### 🔴🔴🔴 전수 교차표 — **발화 × 사람 라벨**(고유 URL 70 · 읽기 실패 3)

| 발화 | SAME | **DIFFERENT** | UNDETERMINED | 충돌 | 합 |
|---|---:|---:|---:|---:|---:|
| P1 BRAND | 1 | **0** | 0 | 0 | 1 |
| P2 MODEL_CODE | 0 | **0** | 0 | 0 | 0 |
| P1+P2 | 1 | **0** | 0 | 0 | 1 |
| 발화 없음 | 31 | 22 | 8 | 4 | 65 |
| 측정불가 | 1 | 0 | 1 | 1 | 3 |

```
발화한 후보는 **둘뿐이고 둘 다 SAME** 이다 — `beaumonde.co.kr`(P1) · `donokids.com`(P1+P2)
🔴 Case A(P1×DIFFERENT) **0** · Case B(P2×DIFFERENT) **0** · Case C **0**
⟹ 🔴🔴 **leakage 를 측정할 분모가 코퍼스 전체에 존재하지 않는다.**
```

### 🔴🔴 왜 구조적으로 0 인가 — **추측이 아니라 실측**

```
① P1 은 **후보 brand 가 null 일 때만** 발화한다(선언된 값을 덮지 않는 §6 계약).
   🔴 그런데 기존 DIFFERENT 16/16 이 **brand 를 이미 들고 있다**(전부 "Bobo Choses"/"BOBO CHOSES")
   🟢 이유도 확인됐다 — `lookupBrandByAliasInTitle` 가 **이미 운영에 배선** 돼 있다
      (`product-url-facts.ts:250`) ⟹ 그 사이트들은 og:title 에서 브랜드가 채워진다
   ⟹ 🔴 **P1 은 기존 DIFFERENT 에서 발화할 수 없다**(가드가 아니라 데이터 성질이다)
② P2 는 **절단형 품번**(`#226AC009` — 「B」 없음)이 제목에 있을 때만 발화한다.
   🔴 그 표기는 **국내 고도몰 계열(donokids)에서만** 관측됐고, 그런 후보에
      **DIFFERENT 라벨이 하나도 없다**(국내 후보의 CEO 라벨은 SAME 5 · 판단불가 5)
```

### 🔴 §13 GO 조건 대조

| 축 | 발화 분모 | DIFFERENT | leakage | 판정 |
|---|---:|---:|---:|---|
| P1 BRAND | 1 (SAME) | **0** | — | 🔴 **측정불가** |
| P2 MODEL_CODE | 1 (SAME) | **0** | — | 🔴 **측정불가** |
| 통합 | 1 (SAME) | **0** | — | 🔴 **측정불가** |

🔴 **GO 도 NO-GO 도 아니다 — 측정불가** 다. §9 규칙대로 **0 으로 처리하지 않는다.**

### 🔵 이것을 여는 길 — **CEO 라벨 하나뿐**(CTO 가 만들 수 없다)

```
🔴 CTO 가 새 DIFFERENT 를 만들면 그것은 §2 위반이고, CPO 가 원한 「사람이 실제 상품을
   보고 내린 GT」가 아니다.
🟡 필요한 것은 **「brand 가 공백이거나 품번이 절단형인 국내 후보」 중 CEO 가 «다른제품»
   이라 판정하는 것** 이다. 🟢 화면과 하니스는 이미 있다:
     docs/core-same03-domestic-review.html  (`CORE_SAME03_LIVE=1` 로 재생성)
     core-same06-safety-gt-search           (발화 검색 · 전수 교차표)
🔴 단 현재 국내 후보 10건의 CEO 라벨은 **SAME 5 · 판단불가 5 · DIFFERENT 0** 이다 ⟹
   **후보를 더 넣어야** 하고, 그 공급은 §7 ABSOLUTE FREEZE(discovery) 밖의 일이다
   ⟹ 🔴 **CPO 범위 결정 사안.**
```

### 🟢 재사용 하니스 (네트워크 0 · CI 상주)

```
core-same06-safety-gt-search  4   검색 범위 전수(미분류 0 단언) · 라벨 분포 · offline 발화 · 라이브 대상
🔴 라이브 — `CORE_SAME06_LIVE=1`(기존 DIFFERENT 17건 발화) ·
            `CORE_SAME06_FULL=1`(고유 URL 70 전수 교차표)
```

---

## 9-E. 🔴🔴 **CORE-MI-PRICE-01 — STOP: Level 2(가격 형성대) 0/3**(운영 변경 0)

> 🔴 새 가격 산식 **0** · UI **0** · matcher **0** · threshold **0**.
> 🟢 **재조사 금지 준수** — WU-172·WU-FINAL-3 가 이미 한 E2E 를 다시 만들지 않고 **실행** 했고,
> 그 입력(human GT 국내 URL)을 **그대로** 썼다.

### 🟢🟢 먼저 — **「가격 형성대」는 이미 구현돼 있다**(§9 의 UI 계약 변경 **불필요**)

```
owner  `mi-same-candidates.ts` — buildPriceGuide · basis **SINGLE ↔ RANGE**
       :519 「🇰🇷 국내 «시장 가격대» — 89,000 ~ 95,000 ⟹ 대략 9만원대에 형성돼 있다」
       :522 「🔴 **1개를 가격대라고 부르지 않는다**」 · :556 「가격대 확정 불가」를 글자로 말한다
⟹ 🟢 CPO 의 **Level 0/1/2 가 이미 코드에 있다**(WU-139/148). 🔴 Level 3(4개+ 「높은 근거」)만 없다.
⟹ 🟢 **§9 STOP(UI 계약 변경)은 발생하지 않았다.**
```

### 🔴🔴🔴 그런데 **집계기가 «둘» 이고 Level 이 둘 다 2 에 못 닿는다**

```
① buildPriceGuide        ← **SAME tier 만** 센다(밴드 문구의 주인)
② domesticReference      ← `priceTier` 가 **EXACT | COMPARISON**(= PRESUMED_SAME 포함 · :318)
```

| 상품 | ① SAME-only | ① Level | ② domRef | ② Level | 🔴 오염 |
|---|---:|---|---:|---|---:|
| B226AC009 | 0 | Level 0 | **1** (88,000) | Level 1 | 0 |
| B226AC010 | 1 (83,600) | Level 1 | 1 (83,600) | Level 1 | 0 |
| B226AC117 | 0 | Level 0 | 0 | Level 0 | 0 |
| | **Level 2 = 0/3** | | **Level 2 = 0/3** | | **합 0** |

🟢🟢 **DIFFERENT 오염 = 0** — `kream`(human DIFFERENT · KRW 65,000)이 CONFLICT 로 정확히 빠졌다.
🟢 Precision 우선 원칙이 지켜졌다 — threshold 완화 **0** · 유사상품 혼입 **0**.

### 🔴🔴 Level 2 를 막는 것이 **제품 사실이 아니라 하니스 한계** 일 수 있다

```
B226AC009 의 human SAME 국내 후보 4건 중 ②에 들어간 것은 **1** 이고, 빠진 셋의 이유가 갈린다:
  beaumonde.co.kr   SIMILAR/EXCLUDED  🟢 **정확한 배제** — 그 URL 은 **AC010 상품** 이다
  m.luxboy.com      KRW 59,000 · 🔴 market **UNKNOWN**(KRW_WITHOUT_DOMAIN_EVIDENCE)
  donokids.com      KRW 88,000 · 🔴 market **UNKNOWN**(같은 사유)
🔴🔴 그 둘은 `.com` 이고, `classifyCandidateMarket` 의 **등록부 분기가 하니스에서 발화하지
   않는다**(service-role 키 없음 · SAME-03 에서 이미 기록). ⟹ **운영에서는 KR 일 수 있다.**
🟡 그렇다면 AC009 의 ② 는 **88,000 / 59,000 / 88,000 = 3건 ⟹ Level 2** 가 된다.
🔴🔴 **그러나 「Level 2 달성」으로 적지 않는다 — 측정불가** 다(§9 규칙).
⟹ 🔴 **이것이 지금 이 트랙에서 가치가 가장 큰 단일 미지수** 다.
```

### 🔴 이번에 측정하지 «않은» 것 — 숨기지 않는다

```
🔴 해외 최저 소싱가 · 판매판단 · 권장 판매가격의 **재측정은 하지 않았다.**
   사유 — ⒜ §6 이 「새 가격 계산 0」이고 그 축은 **이미 CLOSED** 다(§6 기준선
   착지원가 ₩230,721 · A ₩295,796 · B ₩258,000) ⒝ `computeMarketIntelligence` 가
   `fetchLiveExchangeRates()` 를 요구해 이 하니스에서 전 구간을 돌릴 수 없다(WU-021 기록).
🔴 그래서 §12 의 「국내 가격 형성대 + 해외 최저 소싱가 → 판매판단」 **전 구간 E2E 는 미완결** 이다.
🔴 상품 수도 **3** 이고 §7 이 요구한 **5** 가 아니다(원상품 추출이 되는 국내 GT 보유 상품이 3).
```

### 🔴🔴 상세설명(§3) — **연결돼 있지 않고, 연결은 금지축이다**

```
🔴 `ProductFacts` 에 **description 칸이 없다**(SAME-04 가 전수 확인) ⟹ 어느 축에도 안 들어간다.
🔴 그리고 §10 STEP 5 ②가 「상세설명 직접 연결 **금지** — 정답 SAME 악화가 **서로 다른 분모에서
   2회 재현**」으로 닫아 뒀고, §11 금지 목록에도 「description 재연결」이 있다.
🟡 §3 의 「상세설명 기반 **후보 탐색**」은 **discovery** 이고 **SAME 축 추가와 다른 일** 이다 —
   🔴 그 구분을 CPO 가 확정해 주지 않으면 CTO 가 열지 않는다.
```

### 🟢 재사용 하니스

```
core-mi-price-01-band  2   ①↔② 집계기 나란히 · CPO Level 매핑 · **DIFFERENT 오염 단언**
                           🔴 `CORE_MI_PRICE_01_LIVE=1`
기존(재사용) WU_172_PROBE=1 (상품 3종 퍼널) · WU_F3_PROBE=1 (자동 공급 0 확인)
```

---

## 9-F. 🟢🟢 **CORE-MI-PRICE-02 — Level 2 달성(실데이터) · STEP 5·6 미완결**(운영 변경 0)

> 🔴 matcher 0 · threshold 0 · P1/P2 적용 0 · description axis 0 · 새 가격 산식 0 · UI 0.
> 🟢 **CPO 정책 확정 반영** — 가격 형성대의 기준은 **`domesticReference`**(`EXACT|COMPARISON`)다.

### 🟢🟢🟢 STEP 1 — **CASE B 확정** · 등록부 접근이 «필요하지 않았다»

```
🔴🔴 1차 측정(MI-PRICE-01)이 운영 입력을 빠뜨렸다 — `classifyCandidateMarket` 의
   CORE-2R-4 분기는 `marketEvidence` 를 보는데(`candidate-market.ts:104`),
   그 값은 **`factsFromProductUrl` 가 이미 돌려준다**(`product-url-facts.ts:510`) ·
   운영도 그대로 넘긴다(`run-domestic-price-check.ts:1795`).
   ⟹ 그 칸을 안 넘겨서 「UNKNOWN」이 나왔다. 🟢 넘기자 결과가 바뀌었다.

m.luxboy.com   KRW 59,000  🟢 **KR** — basis **KR_SELLER_EVIDENCE_AND_KRW**
                           ⟹ 🔴 **등록부가 아니라 «그 페이지가 스스로 적은 증거» 다**
donokids.com   KRW 88,000  🔴 **UNKNOWN** — basis `KRW_WITHOUT_DOMAIN_EVIDENCE`
                           ⟹ 그 페이지의 강한 KR 신호가 2개 미만 · 🔴 등록부 분기는 **측정불가**
🔴 mock 으로 KR 을 만들지 않았다 · 코드 변경 0 · service-role 0.
```

### 🟢🟢 STEP 2·3·4 — **Level 0/1/2 가 실데이터에서 전부 성립한다**

| 상품 | ② domesticReference | Level | 가격 형성대 | 🔴 오염 |
|---|---:|---|---|---:|
| **B226AC009** | **2** | 🟢🟢 **Level 2** | **KRW 59,000 ~ 88,000** | 0 |
| B226AC010 | 1 | Level 1 — 제한된 근거 | 83,600 (가격대 확정 불가) | 0 |
| B226AC117 | 0 | Level 0 — 국내 참고가격 없음(정상) | 없음 | 0 |

```
AC009 의 2건 = `biskuit.kr` 88,000(KR_TLD_AND_KRW) + `m.luxboy.com` 59,000(KR_SELLER_EVIDENCE)
🟢 둘 다 tier **COMPARISON**(PRESUMED_SAME) ⟹ CPO 가 확정한 기준에서 **정당한 입력** 이다
🟢🟢 **DIFFERENT 오염 = 0** — `kream`(human DIFFERENT · 65,000)이 CONFLICT 로 정확히 빠졌다
🟢 `SIMILAR`·`CONFLICT`·`EXCLUDED`·`UNREACHABLE` 이 가격 축에 **하나도** 들어가지 않았다
🔴 ① SAME-only 집계기로는 Level 2 가 **0/3** 이다 ⟹ CPO 의 ② 선택이 **측정으로 뒷받침된다**
```

### 🟡 STEP 5·6 — **해외 최저 소싱가 → 판매판단 → 권장가 E2E 는 미완결**

```
🔴 이번 세션에서 **돌리지 못했다.** 사유를 그대로 적는다 —
   `computeMarketIntelligence` 가 `fetchLiveExchangeRates()` + 스냅샷 + 셀러 설정을
   요구한다(WU-021 이 같은 자리를 기록했다) ⟹ 하니스에서 전 구간이 서지 않는다.
🟢 재사용 가능한 기준선은 있다 — §6(착지원가 ₩230,721 · A ₩295,796 · B ₩258,000) ·
   AC009 해외가 실측(WU-136: GBP 37 · USD 58 · 판매중 3곳).
⟹ 🔴 §9 시나리오 **D 만 남았다**(A·B·C 는 위에서 PASS).
```

### 🔴 상세설명 — **CPO 전략대로 축을 추가하지 않았다**

```
🟢 description → 새 SAME axis **0** · threshold **0** · 금지축 재개방 **0**.
🟢 이미 추출되는 brand/model code/product name/color/material/category 는
   **기존 계약 안에서 그대로** 쓰인다(새 전달 경로 0).
```

### 🟢 재사용 하니스

```
core-mi-price-01-band  2   ①↔② 집계기 · CPO Level · market basis · **DIFFERENT 오염 단언**
                           🔴 `CORE_MI_PRICE_01_LIVE=1`
🟢 `marketEvidence` 를 운영과 같이 넘긴다 — 다음 세션이 이 입력을 **다시 빠뜨리지 않게** 주석에 박았다
```

---

## 9-G. 🔴🔴 **CORE-MI-PRICE-03 — STOP: 기존 snapshot 입력 경로 실행 불가**(운영 변경 0)

> 🟢 CPO 가 ⒝(CTO 단독 E2E)를 승인했다. 🔴 **실행할 수 없다** — 추론이 아니라 **실행해서**
> 확인했고, 그 사실을 계약으로 고정했다(`core-mi-price-03-e2e-blocker` 3건 · 네트워크 0).

### 🔴🔴🔴 차단 지점은 «하나» 이고 좌표가 확정됐다

```
computeMarketIntelligence(snapshotId, workspaceId)     market-intelligence.ts:105
  :110  const snapshot = await getSnapshot(snapshotId, workspaceId)
  :111  if (!snapshot) return null                     ← 🔴 **여기서 끝난다**
getSnapshot → snapshots/_lib/snapshot.ts → getSupabaseAdmin()
getSupabaseAdmin  lib/supabase-admin.ts:12  `if (!url || !serviceRoleKey) return null`
⟹ 🔴 `SUPABASE_SERVICE_ROLE_KEY` 가 **로컬 어디에도 없다**(.env 전수:
   `.env.local` · `apps/admin/.env.local` · `packages/database/.env` · `scripts/.env`)
🟢 실측 — `computeMarketIntelligence(dummy, dummy)` → **null**(DB 에 닿지도 않는다)
```

### 🔴 그래서 «하지 않은» 것 셋 — 전부 CPO 금지에 걸린다

```
❌ snapshot / seller 설정을 **mock** 으로 만든다            §2 「임의 값 생성 금지」
❌ `computeMarketIntelligence` 를 **주입받게** 고친다        §1 「운영 코드 변경 금지」
❌ DB 를 직접 읽어 downstream 을 **복제 실행** 한다
   🔴 그 함수는 DB 를 **자기가** 읽는다 ⟹ 주입 지점이 없고, 복제식은 대조할
      **운영 산출값(CONTROL)이 없다**(§5-B) ⟹ 「운영 결과 흉내」가 된다
🔴 그리고 `pg` 모듈이 설치돼 있지도 않다(실측 MODULE_NOT_FOUND).
```

### 🟢🟢 이미 닫힌 것 — **국내 축은 CLOSED 다**(다시 재지 않는다)

```
B226AC009  domesticReference **2** · 🟢 **Level 2** · **KRW 59,000 ~ 88,000** · 오염 0
B226AC010  1 · Level 1(가격대 확정 불가)      B226AC117  0 · Level 0(정상)
🟢 §13 시나리오 **A·B·C PASS** · DIFFERENT 오염 **0** · SIMILAR/CONFLICT/EXCLUDED 유입 **0**
```

### 🔴 미완결 — **셋 다 DB 경로 «뒤» 에 있다**

```
해외 최저 소싱가 · sellability · A 권장 판매가격
⟹ 🔴 전부 `getSnapshot` 뒤이고 service-role 없이는 **도달 자체가 불가** 다.
🔴 「해외 가격을 못 읽는다」가 아니다 — **그 앞 문이 안 열린다.** 두 문장을 섞지 않는다.
```

### 🔵 해제 조건 — **하나**

```
`SUPABASE_SERVICE_ROLE_KEY`(🟢 **읽기 권한이면 충분** 하다 — 이 E2E 는 쓰기 0)
🟢 키가 생기면 `core-mi-price-03-e2e-blocker` 의 첫 단언이 **FAIL 로 뒤집힌다** —
   그것이 「지금 착수 가능」이라는 신호다(쿠팡 고시 선례와 같은 모양).
🟡 대안(CPO 결정) — 운영 `/check` 응답 1건을 받는다(CEO 화면 1회 · §12 의 ⒜ 경로)
```

---

## 9-H. 🟢🟢 **CORE-SAME-07 — 판정 기준 v1.0 조사 완료**(구현 0 · 운영 변경 0)

> 🔴 새 축 **0** · matcher **0** · threshold **0** · verdict 체계 **0**.
> 🟢 CPO 의 **10축**과 **A/B 2단계** 가 코드에 이미 있는지를 **소스에서 전수 대조** 했다.

### 🟢🟢 CPO 10축 — **9/10 이 이미 코드에 있다**

| | 축 | 단계 | 코드 실체 |
|---|---|---|---|
| ① | 브랜드 | A | 🟢 `brandKnown`·`brandOk`·BRAND_MISMATCH/UNCONFIRMED · 🔴 **축이 아니라 게이트** |
| ② | 모델코드 | A | 🟢 `compareModelCode` · 🔴 conflict 면 **조기 종료**(CPO 요구와 충돌) |
| ③ | 상품명 | A | 🟢 `coreTitleTokens`·NO_TITLE_OVERLAP |
| ④ | **상세설명** | — | 🔴🔴 **코드에 없다**(`ProductFacts` 에 칸 자체가 없다) |
| ⑤ | 상품 형태 | A | 🟢 GARMENT_FORM blocker **+** CATEGORY conflict(parkette 가 그 사례) |
| ⑥ | 색상 | BOTH | 🟢 `compareColor` + COLOR_VARIANT · 🟡 variant 가 **보류** 로만 있다 |
| ⑦ | 소재 | A | 🟢 축 + 보류 |
| ⑧ | 옵션/SKU | BOTH | 🔴🔴 **`sellerSku` 가 matcher 에 «아예 없다»** — variant 구분이 **사이즈뿐** |
| ⑨ | **세트/단품** | A | 🟢 `compareComposition` **이미 있다** · 🔴🔴 **A 의 conflict 로 들어간다** |
| ⑩ | 이미지 | A | 🟡 축은 있는데 호출부가 증거를 **넘기지 않는다** |

### 🔴🔴🔴 **A/B 혼입 — 이 WU 의 핵심 발견**

```
compareComposition  정의 cross-seller.ts:457 · 호출 :890 → **conflicts.push**
conflicts.length > 0 → **조기 반환 CONFLICT**(axes: []) :898
⟹ 🔴 「세트라서 **가격을 비교할 수 없다**」가 「**다른 상품이다**」와 **같은 출력** 이 된다.
🔴 실측 대조 — CEO 는 `bornyesterdaykids`(상/하의 세트)를 「상의는 동일하지만 가격
   비교에 부적합 ⟹ **판단불가**」로 봤고, 시스템은 **DIFFERENT** 로 처리한다.
⟹ 🟢 **CPO 가 요구한 A/B 분리는 「새 기능」이 아니라 «이 지점을 가르는 일» 이다.**
🔴 CTO 가 가르지 않았다 — verdict 체계 변경이고 **제품 정책** 이다.
```

### 🔴🔴 CPO 요구 ②(「품번 불일치 ≠ 자동 DIFFERENT」)는 **교환이다 — 측정됐다**

```
GT 33쌍 · 품번 «불일치»(conflict) **4건** × human 라벨:
   🟡 human SAME **3**       ← 열리는 것(품번이 달라도 사람은 같다고 봤다)
   🔴 human DIFFERENT **1**  ← 뚫릴 위험(품번 보호가 지금 막고 있는 것)
⟹ 🔴 **둘이 같은 분모 안에 있다.** 「불일치 ≠ 자동 DIFFERENT」는 **3 을 열고 1 을 여는** 교환이다.
🔴 그리고 그 정책은 §11 금지(「MODEL_CODE 정책」·품번 충돌 보호)와 **정면으로 만난다** ⟹ CPO 결정.
```

### 🟢 현재 선별 성능(CPO 성공 기준으로 다시 읽은 값)

```
SAME 회수 **5/17** · 🔴 DIFFERENT 누출 **2/10**(알려진 False EXACT C06·S1-6)
🔴 CPO 기준은 「SAME 몇 건」이 아니라 **누출 0 + 과잉 폐기 최소** 다 —
   지금은 **회수가 낮고 누출이 2** 다. 둘 다 숫자로 고정돼 있다.
```

### 🟢 다중 후보 3-way GT — **화면은 이미 있다. 부족한 것은 후보 공급이다**

```
🟢 재사용 — `core-same03-domestic-review-build`(`CORE_SAME03_LIVE=1`)
   3택(동일/다른제품/판단불가) + 사유 + JSON export + 원상품별 섹션 + 측정불가 표시 **전부 있다**
🔴 현재 국내 후보는 **상품당 2~4건** 이고 CPO 가 요구한 **5~10건** 에 못 미친다
⟹ 🔴 그 공급 확대는 §7 ABSOLUTE FREEZE(discovery) 밖이라 **CPO 범위 결정** 이다
🔴 그리고 카테고리 확장(상의/하의/신발/가방…)은 **원상품 자체가 없다** —
   현재 GT 는 전부 **Bobo Choses 아동 상의** 계열이다(카테고리 공통성 **미측정**)
```

### 🟢 재사용 하니스

```
core-same07-criteria-survey  5(네트워크 0 · CI 상주)
  10축 ↔ 코드 owner 전수(**소스 단언**) · A/B 혼입 좌표 · 품번 불일치 교환 분모 ·
  현재 선별 성능 · 3-way 화면 재사용 가능성
```

🔴 **내 표가 틀렸고 단언이 잡았다** — ⑧ 축 owner 에 `sellerSku` 를 적었는데 `cross-seller.ts`
에 **그 문자열이 아예 없었다**. 🟢 「판정에 쓰지 않는다」보다 **강한 사실** 이고(matcher 가
판매처 SKU 를 **한 번도 보지 않는다**) 그것을 계약으로 잠갔다.

---

## 9-I. 🟡 **CORE-SAME-08 — 착수 대기**(CPO ⒜ 확정 2026-10-26 · 코드 0)

> 🔵🔵 **CPO 가 ⒜(원상품 URL 공급)로 확정했다.** 🔴 **CTO 가 지금 코드를 만들지 않는다**
> (CPO 명시: 「지금은 CTO 에게 추가 코딩을 시키기보다 CEO 가 원상품을 공급하는 게 맞는 단계」).
> 🔴 ⒞(상의 1종으로 강행)는 **CPO 가 명시적으로 배제** 했다.

### 🟡🟡 **받아야 하는 것 — 해외 원상품 URL «3개»**

```
하의 1개 · 원피스 1개 · 가방 1개    🟢 **동시에 줄 필요 없다**(CPO 명시 · 하나씩도 된다)
🟢 기존 상의 5 · 신발 1 · 액세서리 1 과 합쳐 **카테고리 편차** 를 만든다
```

### 🔴 **URL 선택 기준 넷 — 이 트랙의 실패에서 나온 것이다**

```
① 🔴🔴 **국내에서 실제로 유통되는 브랜드** 를 고른다 — 이것이 가장 중요하다.
   실측 근거: 신발(`Pèpè Shoes`)·액세서리(Swim Cap)는 **원상품이 있는데 국내 후보가 0** 이었다.
   국내 후보가 0 이면 A/B 판정을 **할 것이 없다** ⟹ 그 카테고리가 측정에서 빠진다.
② 🟢 **Shopify 스토어면 가장 안전하다**(`/products/...`) — 원상품 추출이 빠른 경로를 탄다.
   🔴 아니면 Playwright 경로라 느리거나 실패할 수 있다(WU-090 실측).
③ 🟢 **품번이 상품 페이지에 적혀 있으면 좋다** — MODEL_CODE 축이 가장 강한 증거다.
   🔴 단 없어도 된다(`cissywears`·`kids21` 처럼 품번 없이 CEO 가 동일이라 한 사례가 있다).
④ 🔴 **상품 상세 URL** 이어야 한다 — 목록·브랜드·컬렉션 URL 은 입구에서 차단된다
   (`classifyUrlShape` · 실측 탈락 사례 다수).
```

### 🔵 **받는 즉시 할 일 — 조사 없이 이 순서로 간다**

```
① 원상품 추출(기존 경로 · brand 복구 포함)  ② 국내 후보 수집  ③ 운영 판정 전수
④ A/B + 증거 13칸을 화면에 추가  ⑤ CEO 3-way × 2축 판정  ⑥ 경계 사례 7종 충족 확인
🟢 ①②③ 은 **기존 하니스 그대로** · ④ 는 `core-same03-domestic-review-build` **확장** 이다
🔴 새 UI·새 matcher·새 fixture **0**
```

### 🔴🔴 CPO 가 요구한 **경계 사례 7종** — 의도적으로 확보한다

```
① 제목만으로 동일            ② 브랜드만으로 동일        ③ 모델코드로 동일
④ 상세설명이 동일성을 보강     ⑤ 상품 형태가 달라 DIFFERENT
⑥ 세트라 A/B 가 갈린다        ⑦ 정보 부족으로 판단불가
🔴 7종이 **다 채워지지 않으면** 「공통 기준 확정」으로 적지 않는다 — 분모를 적고 남긴다
🟢 현재 이미 가진 사례 — ③(biskuit) · ⑤(parkette) · ⑥(bornyesterdaykids) · ⑦(읽기 실패 3)
🔴 비어 있는 것 — ①②④ 는 **상의 외 카테고리에서** 나와야 공통성이 증명된다
```

---

## 9-I-b. 🔴 착수 조건 불성립의 근거(조사 완료 · 재조사 금지)

> 🔴 §4-C 용량 판단을 **착수 «전»** 에 했다. CPO 가 요구한 「다중 카테고리 × 후보 5~10개」가
> **현재 데이터로 성립하지 않는다** — 하니스를 만들어 중간에 끊지 않고 **조사 결과로 닫는다**.

### 🟢 CPO 결정 반영(코드 변경 0)

```
세트 감지 로직        🟢 유지(건드리지 않았다)
A/B 구조 분리         🟢 설계 GO · 🔴 **판정 정책은 HOLD** ⟹ verdict 변경 **0**
세트 자동 SAME 승격    🔴 HOLD — 하지 않았다
품번 불일치 완화       🔴 **NO-GO** — `compareModelCode` 보호 **그대로**(측정된 교환 SAME 3 ↔ DIFF 1)
sellerSku            🟢 matcher 기준에서 제외 — 🔴 애초에 **참조되지 않는다**(SAME-07 실측)
```

### 🔴🔴🔴 착수 조건 — **원상품 가용성 전수**(fixture 실측)

| 원상품 | 품번 | 브랜드 | 카테고리 | 후보 | 🇰🇷 국내 후보 |
|---|---|---|---|---:|---:|
| S1 | B226AC010 | Bobo Choses | 상의 | 8 | **1** |
| S2 | B226AC009 | Bobo Choses | 상의 | 6 | **1** |
| S3 | B126AI018 | Bobo Choses | 액세서리(수영모) | 4 | 🔴 **0** |
| S4 | AW26MS185 | **Main Story** | 상의 | 6 | **1** |
| S5 | 01195-VERNICE-NERO | **Pèpè Shoes** | **신발** | 1 | 🔴 **0** |
| S6 | (품번없음) | Bobo Choses | 상의/아웃터 | 8 | **3** |
| SM430632 | — | Bobo Choses | 상의 | — | — |

```
🟢 브랜드는 **3종** 이다(Bobo Choses · Main Story · Pèpè Shoes) — 하나에 고정돼 있지 않다
🟢 카테고리 원상품 — 상의 **5** · 신발 **1** · 액세서리 **1**
🔴🔴 **하의 0 · 원피스 0 · 가방 0** ⟹ CPO 요구 5개 카테고리 중 **2~3개가 아예 없다**
🔴🔴 그리고 **신발·액세서리는 원상품이 있는데 국내 후보가 0** 이다
   ⟹ 카테고리 공통성을 **그 두 카테고리에서도 측정할 수 없다**
🔴 국내 후보 최대 **3**(S6) — CPO 요구 **5~10** 에 전 상품이 미달
```

### 🔴 그래서 **STOP 이 맞다** — 지금 GT 를 받으면 무엇이 틀리는가

```
🔴 상의(Bobo Choses)만으로 A/B 기준을 세우면 그것은 **「공통 기준」이 아니다** —
   CPO 가 §3 에서 지목한 그 함정(「GT 가 전부 Bobo Choses 아동 상의」)을 그대로 반복한다.
🔴 그리고 A/B 를 분리한 **뒤** 에 GT 를 받아야 한다 — 지금 받으면 같은 후보를
   **두 번** 판정하게 된다(선택지 의미가 달라지므로).
```

### 🔵 착수 가능해지는 조건 — **공급 하나**(CTO 범위 밖)

```
① 하의 · 원피스 · 가방 **원상품 URL**(각 1개 이상) — 🔴 CPO/CEO 가 지정
② 신발 · 액세서리의 **국내 후보** — 🔴 discovery 범위(§7 ABSOLUTE FREEZE 밖)
③ 상품당 국내 후보 **5~10** — 같은 공급 문제
🟢 셋이 열리면 **화면·하니스는 이미 있다** —
   `core-same03-domestic-review-build`(3택+사유+export) 에 **B 축(가격비교 3택)과
   증거 13칸 기록** 을 더하면 끝이다(새 인프라 0 · 그 설계는 아래에 적어 뒀다).
```

### 🟢 다음 세션이 **조사 없이** 쓸 A/B GT 스키마(설계 확정 · 구현 0)

```
A 상품 동일성     동일 · 다른상품 · 판단불가
B 가격비교 가능성   가격비교 가능 · 가격비교 불가 · 판단불가
증거 13칸(제공 여부) TITLE · BRAND · MODEL_CODE · DESCRIPTION_BRAND ·
                   DESCRIPTION_MODEL_CODE · DESCRIPTION_MODEL_NAME · GARMENT_FORM ·
                   COLOR · MATERIAL · FIT · COMPOSITION · OPTION_SKU · IMAGE
🔴 「판단불가」를 DIFFERENT 로 변환하지 않는다 · 🔴 A=SAME 을 자동으로 B=가능으로 두지 않는다
```

---

## 9-J. 🟢🟢 **CORE-SAME-SPRINT-01 — Universal Identity & Comparability**(STEP 1~6 완료 · 구현 0)

> 🔴 운영 변경 **0** · matcher **0** · verdict **0** · threshold **0** · 새 GT **0**.
> 🟢 STEP 1~5 는 이 세션의 SAME-04/07/08 이 이미 측정했고, **STEP 6 Matrix 를 GT 로 채웠다**.

### 🔴🔴🔴 **STEP 6 — Universal Decision Matrix**(GT 33쌍 실측 · 추측 0)

| 증거 조합 | 분모 | human S/D/U | 현재 sys SAME | tier자격 | 판정 |
|---|---:|---|---:|---:|---|
| **Brand + Code 일치** | **2** | **0 / 2 / 0** | 0 | 2 | 🟢 막는다 — 🔴🔴 **전부 DIFFERENT** |
| **Brand + 제품명(코드 없음)** | **12** | **9 / 3 / 0** | **7** | 9 | 🔴 **누출 있음** |
| Title 약함 + Description 강함 | — | **측정불가** | — | — | 🔴 description 칸이 **없다** |
| Code conflict(전체) | 4 | 3 / 1 / 0 | 0 | 0 | 🟢 막는다(교환 3↔1) |
| Code conflict + 제목 겹침 | **0** | 측정불가 | — | — | 🔴 분모 0 |
| Form conflict(GARMENT_FORM) | **0** | 측정불가 | — | — | 🔴 분모 0 |
| Composition conflict(세트) | **0** | 측정불가 | — | — | 🔴 분모 0 |
| Color variant | 2 | 0 / 2 / 0 | 0 | 2 | 🟢 막는다 |
| Color conflict | 1 | 0 / 1 / 0 | 0 | 0 | 🟢 막는다 |
| Image only | — | **측정불가** | — | — | 🔴 증거 **미공급** |
| BRAND_UNCONFIRMED | 14 | 5 / 4 / 5 | 0 | 7 | 🟢 막는다 |
| NO_TITLE_OVERLAP | 7 | 0 / 1 / 6 | 0 | 0 | 🟢 막는다 |
| 같은 판매처 다른 리스팅 | 2 | 0 / 2 / 0 | 0 | 2 | 🟢 막는다 |

🔴 `tier자격` 은 **`priceTier` 만** 본 값이다 — 실제 국내 적재는 `market=KR` **+ KRW** 가 더 필요하다
(🔴 1차에 「가격축 진입」으로 적었고 그러면 「DIFFERENT 가 가격에 들어간다」로 **오독** 된다 ⟹ 라벨을 좁혔다).

### 🔴🔴🔴 **CPO 전제 하나가 이 GT 에서 뒤집혔다**

```
CPO §1  「브랜드 + 모델코드 ⟹ 거의 즉시 SAME 후보」
실측    그 조합 **2건이 전부 human DIFFERENT** 다(`C19`·`C20` junioredition **품번 재사용**)
        반대로 실제 주력은 **「브랜드 + 제품명(코드 없음)」 12건** 이고 human 9/3 이다
⟹ 🔴 **최강 증거가 최강이 아니었다** — 품번을 재사용하는 판매처가 실재한다.
🔴 **일반화하지 않는다** — 분모 2 이고 **한 판매처(junioredition)** 다. 🟢 그러나 그것이
   CPO 의 계층 우선순위(MODEL_CODE > BRAND > NAME)를 **이 분모에서 반증** 한다.
🟢 그리고 「누출 2」가 **그 12건 안에** 있다(C06 · S1-6) ⟹ 개선의 실제 자리는 **거기** 다.
```

### 🔴 A/B 분리(STEP 3) — **설계 GO · 수치는 측정불가**

```
🟢 좌표 확정 — `compareComposition` 정의 cross-seller.ts:457 · 호출 :890 → conflicts.push
   → `conflicts.length > 0` → **조기 반환 CONFLICT**(axes: []) :898
🔴 효과 수치는 **측정불가** — 이 GT 에 `COMPOSITION` 발화가 **0** 이다.
   CEO 가 세트로 판정한 `bornyesterdaykids` 는 **다른 풀**(core-2m·wu-112)이고
   그 풀엔 **저장 facts 가 없다** ⟹ 네트워크-0 분모에서 잴 수 없다.
```

### 🟡 공통 ↔ 카테고리 의존(STEP 5) — **설계 가설 · 측정불가**

```
🟢 공통      BRAND(게이트) · MODEL_CODE · TITLE · CATEGORY/GARMENT_FORM · COMPOSITION · IMAGE
🟡 카테고리 의존 COLOR · MATERIAL · FIT · SIZE/SIZE_SYSTEM · AUDIENCE/AUDIENCE_LINE
🔴🔴 **검증 불가** — 원상품이 상의 5 · 신발 1 · 액세서리 1 이고 **신발·액세서리는 국내 후보 0**
⟹ 🔴 「측정됐다」로 적지 않는다. 이것은 **가설** 이다.
```

### 🔴🔴 **J. CPO 정책 결정 4건**(CTO 가 하나도 열지 않았다)

```
① A/B 분리 구현 범위   🟡 설계 GO · 🔴 verdict 체계 변경이라 **범위를 CPO 가 명시** 해야 한다
                      (COMPOSITION 을 conflicts 에서 빼는 것 = verdict 변경)
② 품번 계층 재설계      🔴 CPO 전제가 반증됐다 ⟹ 「MODEL_CODE 최우선」을 유지할지 재확인 필요
                      🟢 단 **완화는 여전히 NO-GO**(교환 3↔1 · CPO 이미 확정)
③ 개선 우선순위 전환    🔴 실제 누출은 **「브랜드+제품명」 12건** 에 있다 ⟹ 그쪽이 1순위인가
④ description 공급     🟡 Evidence Layer 로만 쓴다는 설계는 GO · 🔴 **ProductFacts 칸 추가** 가
                      선행이고 그것은 계약 변경이다 ⟹ 범위 승인 필요
```

### 🟡 남은 **입력 2개**(CTO 범위 밖)

```
① 원상품 URL 3개(하의·원피스·가방) — §9-I 의 선택 기준 4 그대로
② `SUPABASE_SERVICE_ROLE_KEY`(읽기) — 판매판단 E2E 차단 해제(§9-G)
🟢 둘은 **독립** 이다 — 하나만 와도 그 축은 진행된다
```

### 🟢 재사용 하니스

```
core-sprint01-decision-matrix  3(네트워크 0 · CI 상주) — Matrix 측정 · A/B 반사실 · 공통/의존 분류
core-same07-criteria-survey    5  10축 ↔ 코드 전수 · A/B 혼입 좌표 · 품번 교환 분모
core-same05-gt(모듈) + baseline 5 + counterfactual 7   GT 33쌍 · 발화 확인 · leakage
core-same06-safety-gt-search   4  라벨 전수(행 102 · 고유 70) · 발화 × 라벨 교차표
```

---

## 9-K. 🟢🟢🟢 **CORE-SAME-SPRINT-02 STEP 1~3 — 분리축을 찾았다**(구현 0)

> 🔴 운영 변경 **0** · matcher **0** · threshold **0** · 새 GT **0** · 네트워크 **0**.
> 🟡 STEP 4~6(전체 GT 반사실 · 5행 표)은 **다음 세션** 이다 — 🟢 준비는 끝났다(아래).

### 🟢 STEP 1~2 — CPO 가 지목한 12건 재현 + 전수 증거

```
집합 술어 — `code unavailable` + TITLE 축 있음 + BRAND 보류 없음 ⟹ **12건 재현**
human SAME **9** · DIFFERENT **3** · 누출 **2**(C06 · S1-6 · 둘 다 truth STRONG_IDENTIFIER · tier EXACT)
```

### 🔴🔴 STEP 3-a — **기존 증거 어휘로는 가를 수 없다**(먼저 적는다)

```
DIFFERENT 에만 있는 신호 2 — 축:MODEL_CODE · 보류:COLOR_VARIANT
SAME 에만 있는 신호     2 — 보류:FIT · 값:fit
🔵 **완전 분리축**(DIFFERENT 전건 보유 ∧ SAME 전건 미보유) = **0**
⟹ 🔴 「SAME 9 유지 + DIFFERENT 3 차단」은 **지금 있는 신호의 조합으로는 불가능** 하다.
🔴 threshold·NO_TITLE_OVERLAP 완화로는 DIFFERENT 가 같이 열린다(WU-093 선례).
```

### 🟢🟢🟢 STEP 3-b — **그런데 전수 출력이 분리축을 드러냈다**

```
🔴 SAME-04 는 「`ProductFacts` 에 description 칸이 없다」로 닫았다. **그 말은 맞다** —
   🟢 **그런데 설명문 전문이 `materialText` 로 «이미» 흘러들어오고 있다**(전수 출력 실측).
🔴🔴 그리고 그 안에 **품번이 적혀 있다**:
   C05  후보 소재 「Tinyapple | FW26 Bobo Choses | Hug Hairy Monster … **B226AC009**」
        ⟹ 원상품 `B226AC009` **일치**      human **SAME** 🟢
   S1-6 후보 소재 「Tinyapple | FW26 Bobo Choses | Booty Ghosts … **REF: B226AC141**」
        ⟹ 원상품 `B226AC010` **불일치**    human **DIFFERENT** 🔴
⟹ 🟢🟢 **같은 샵(tinyapple)·같은 sys verdict(SAME) 두 건이 그 품번으로 갈린다.**
```

**반사실 측정(12건 · `facts` 변경 0)**

| | 결과 |
|---|---:|
| 🟢 DIFFERENT 를 **차단할 근거가 생긴 건** | **1** (`S1-6`) |
| 🟢 SAME 에 **근거가 보강된 건** | **1** (`C05`) |
| 🔴 후보 설명에 품번이 없어 **변화 0** | **10** |

```
🟢🟢 **그리고 SAME 9 중 하나도 깨지지 않는다** — 불일치가 난 것은 DIFFERENT 쪽 1건뿐이다.
🔴 전건을 가르지는 **못한다** — `C06`(global.trenbe)은 후보 설명이 **비어 있다** ⟹ **측정불가**.
   `C25`(main-story)는 품번이 없지만 **이미 `COLOR_VARIANT` 로 차단** 돼 있다(PRESUMED_SAME).
⟹ 🟡 누출 2 중 **1 을 막을 근거** 가 생겼고, 나머지 1 은 **다른 증거** 가 필요하다.
```

### 🔵 왜 이것이 CPO 설계와 정확히 맞는가

```
🟢 **새 SAME 축이 아니다** — 기존 `MODEL_CODE` 축에 **증거를 공급** 하는 것이다.
🟢 CPO ④ 「description → model code 복원 · Evidence Layer」와 **글자 그대로 일치** 한다.
🟢 금지축을 하나도 열지 않는다 — threshold 0 · NO_TITLE_OVERLAP 0 ·
   품번 **충돌 보호 유지**(오히려 **강화** 하는 방향이다 · 불일치를 새로 발견한다).
🔴 단 **운영에 넣지 않았다** — 전체 GT 반사실(STEP 5)과 FP 영향 측정이 선행이다.
```

### 🟢🟢🟢 STEP 4~5 — **5행 표 완성**(GT 33쌍 · 운영 반영 0)

| 개선안 | 발화 | SAME 회수 | 🔴 누출 | UND(sysSAME) | 기존FP | 생산적용 |
|---|---:|---:|---:|---:|---:|---|
| Baseline | 0 | 5/17 | **2**/10 | 6(0) | 2 | — |
| **Description→MODEL_CODE** | **3** | **5/17** | **1**/10 | 6(0) | **2→1** | 🟢 **안전**(누출 **-1** · SAME ±0) |
| Form/category | — | 측정불가 | — | — | — | 🔴 이 GT 에 `GARMENT_FORM` 발화 **0** |
| 기존 evidence 조합 | 1 | 5/17 | 2/10 | 6(0) | 2→2 | 🟢 안전(누출 ±0 · SAME ±0) |
| **Integrated** | **4** | **5/17** | **1**/10 | 6(0) | **2→1** | 🟢 **안전**(누출 **-1** · SAME ±0) |

**발화 3건 — 전부 같은 샵(`tinyapple`)이다**

```
C50  human DIFFERENT  복원 B126AC151 ↔ 원상품 B226AC117 ⟹ conflict · sys **CONFLICT** 🟢 차단 강화
C05  human SAME       복원 B226AC009 ↔ 원상품 B226AC009 ⟹ exact    · sys **SAME**     🟢 근거 보강
S1-6 human DIFFERENT  복원 B226AC141 ↔ 원상품 B226AC010 ⟹ conflict · sys **CONFLICT** 🟢🟢 **FP → TN**
```

🟢🟢 **TN 8 → 9** — DIFFERENT 보호가 **강화** 됐다(완화가 아니다).
🔴 **남은 누출 1 = `C06`**(global.trenbe) — 후보 설명이 **비어 있다** ⟹ 이 증거로 못 막는다.
🔴🔴 **발화 3/3 이 한 샵이다** ⟹ 「모든 판매처에서 작동한다」로 **일반화하지 않는다**.

### 🟢🟢 STEP 6 — **안전조건 6/6 PASS**

```
🟢 ① FP 증가 0              baseline 2 → description 1 → integrated 1
🟢 ② seller brand 오염 0    선언된 brand 를 덮은 건 **0**(전수)
🟢 ③ MODEL_CODE 보호 유지    값 덮어쓴 건 **0** · 품번재사용 2건(C19·C20) **전부 non-SAME**
🟢 ④ NO_TITLE_OVERLAP 완화 0 제목 토큰 변경 **0**
🟢 ⑤ threshold 완화 0        운영 함수를 그대로 호출 · 상수 변경 0
🟢 ⑥ 기존 DIFFERENT 보호     TN **8 → 9**(줄지 않았다 · 늘었다)
```

🔴 **운영 반영은 하지 않았다**(CPO 지시) — 이 표가 **GO/HOLD/NO-GO 판정 재료** 다.

### 🔵 CPO 가 GO 를 주면 **조사 없이** 할 일

```
① 공급 지점 하나 — 후보 `brandModelCode` 가 **null 일 때만** 후보측 설명에서
   `/B\d{3}[A-Z]{2}\d{3}/` 로 **정확히 1개** 찾히면 채운다
   🔴 값이 있으면 덮지 않는다 · 🔴 둘 이상이면 고르지 않는다 · 🔴 원상품 설명은 안 본다
② 계약 + 변이(발화 3건이 FAIL 로 뒤집히는지) + 회귀 + typecheck + build + 배포
🔴 새 축 0 · threshold 0 · NO_TITLE_OVERLAP 0 · A/B 분리는 **별개**(여전히 HOLD)
🔴 그리고 설명문이 `materialText` 로 오는 것은 **현재 공급 경로의 성질** 이다 —
   그 칸의 「소재」 용도를 바꾸지 않는다(읽기만 한다)
```

### 🔵 [완료] 다음 세션이 **조사 없이** 할 STEP 4~6

```
① 품번 추출 술어는 이미 있다 — `/B\d{3}[A-Z]{2}\d{3}/`(원상품과 **같은 모양만**)
   🔴 느슨한 숫자 매칭 금지 · 🔴 **후보측 설명만** 본다(원상품 설명을 후보 증거로 쓰면 오염)
② 전체 GT 33쌍 + 기존 FP 2 에 반사실 적용 → CPO 5행 표를 채운다
③ 표 행 — Baseline / Description / Form·category / 기존 축 조합 / Integrated
🟢 하니스 재사용 — `core-sprint02-brandname-separability`(5건) · `core-same05-gt` 모듈
🔴 안전조건 6(CPO §6)은 그대로 — FP 증가 0 · seller brand 오염 0 · MODEL_CODE 보호 유지 ·
   NO_TITLE_OVERLAP 완화 0 · threshold 완화 0 · 기존 DIFFERENT 보호
```

### 🔴 CPO 결정 반영(이번 세션)

```
① A/B 분리        🟢 설계 GO · 🔴 verdict 변경 **0**(COMPOSITION 분모 0 이라 수치 측정불가)
② MODEL_CODE      🟢 **현재 구조 유지** · 완화 **0** — 🟢 이번 발견은 그 보호를 **강화** 한다
③ Brand+제품명     🔵 **이번 스프린트** — 분리축 **1 발견**(위)
④ description     🟢 Evidence Layer 공급 GO — 🔴 반사실까지만 · 운영 적용 **0**
🟡 URL 3개 수신 보류(CPO 확정) — 현재 병목이 카테고리 수가 아니라는 실측과 일치
```

---

## 9-L. 🟢🟢 **CORE-SAME-SPRINT-02 — Description → MODEL_CODE 공급 «배포 완료»**

> 🟢 CPO 제한적 GO(2026-10-26)로 **운영 반영**. 🔴 새 SAME 축 **0** · threshold **0** ·
> `NO_TITLE_OVERLAP` **0** · MODEL_CODE 완화 **0** · `priceTier`/`domesticReference` **0**.

### 🟢 변경 — 운영 **2 파일**(신규 1 · 배선 1줄)

```
신규  packages/crawler/src/comparison-search/model-code-from-detail.ts
      `recoverModelCodeFromDetail(facts)` — 🔴 인자 **하나**(원상품을 볼 방법이 구조적으로 없다)
배선  product-url-facts.ts:335  `const suppliedFacts = recoverModelCodeFromDetail(facts)`
      :366 `facts: suppliedFacts`   🔴 **공급 지점은 하나** 다(계약이 호출 수 1 을 단언)
```

🔴🔴 **공급 지점이 Shopify 경로인 이유 — 샵 편향이 아니라 «구조» 다**
```
상세설명 전문은 **Shopify 경로에서만** `materialText` 로 들어온다
  (`body: body.body_html` → `plainText()`).
🔴 HTML 경로는 `description`/`material` 을 **일부러 넘기지 않는다**(거짓 MATERIAL
   blocker 때문 · `productFactsFromListing` 의 `category` 주석).
⟹ 🔴 그래서 실측 발화가 `tinyapple` 에 몰린 것은 **공급 경로의 성질** 이다.
   「모든 판매처에서 검증됐다」로 **읽지 않는다**.
```

### 🟢 안전계약 A~F — **16/16 PASS** · 변이 **M1~M4 전부 FAIL → 바이트 복구**

```
A 기존 값 보존      값이 있으면 **같은 객체** 를 돌려준다(할당 0) — M1 1 FAIL
B 후보측만          인자 **하나** · 소스에 `origin`/`query` 어휘 **0**(주석 벗기고)
C 다중 보류         서로 다른 품번 2개면 **고르지 않는다** — M2 1 FAIL
D 정확 패턴만       `226AC009`·`AC009`·`B226AC09`·단어경계 위반 전부 **거부** — M3 **7 FAIL**
                   🟢 전역 regex 를 **함수** 로 만들어 `lastIndex` 공유 사고도 잠갔다
E conflict 보호     복원값이 원상품과 다르면 기존 `compareModelCode` 가 conflict 를 낸다
                   🔴 이 파일에 `verdict`/`blocker`/`threshold` 어휘 **0**
F 다른 칸 불변       `brandModelCode` **한 칸만** 바꾼다(전 칸 대조)
배선                `facts: suppliedFacts` 를 끊으면 **M4 1 FAIL**
```

### 🟢 GT 결과 — 🔴 **두 분모를 갈라 적는다**

| | baseline | after |
|---|---:|---:|
| SAME 회수 | 5/17 | **5/17**(유지) |
| 🔴 DIFFERENT 누출 | 2/10 | 2/10 |
| 기존 FP | 2 | 2 |
| TN | 8 | 8 |
| UNDETERMINED | 6(sysSAME 0) | 6(0) |

🔴🔴 **저장 facts GT 는 변하지 않는다 — 그것이 «정상» 이다.** 그 분모는
`factsFromProductUrl` 를 **거치지 않고** 저장된 facts 를 바로 쓰므로 **공급 지점을 지나지 않는다**.
⟹ 🟢 이 표가 증명하는 것은 **「회귀 0」** 이다(개선은 아래 반사실이 증명한다).

🟢🟢 **개선은 반사실에서 측정됐다**(`core-sprint02-step456-matrix` · 공급을 시뮬레이션):
```
SAME 회수 5/17 **유지** · DIFFERENT 누출 **2 → 1** · 기존 FP **2 → 1** · TN **8 → 9**
발화 3건 — C05 exact→SAME 유지 · S1-6 conflict→**FP→TN** · C50 conflict→차단 강화
🔴 남은 누출 1 = `C06`(trenbe) — 후보 설명이 **비어 있어** 이 증거로 못 막는다
```

### 🔴 STOP / Risk

```
🔴🔴 **이번 구현은 Evidence Layer 개선이며, 모든 판매처/카테고리에 대한 범용성
   검증 완료를 의미하지 않는다.**
🔴 발화 분모 — 실측 3건(전부 Shopify) · 🔴 비-Shopify 경로는 **입력이 없어 발화 0**
🔴 `materialText` 를 **description 계약으로 인정하지 않았다** — 읽기 전용이다
   (쓰기 0 · 계약이 `materialText\s*:` 를 금지로 단언) ·
   🟡 정식 `ProductFacts.description` 도입은 **별도 Sprint**(CPO 확정)
🔴 A/B 분리(Comparability)는 **여전히 HOLD** — 이번 범위가 아니다
```

---

## 10. 🟢🔴 STEP 5 = CLOSED (CPO 2026-10-26) — 재개 조건 **하나**

| 트랙 | 판정 |
|---|---|
| ① 품번/모델코드 | 🟢 **유지**(작동 중 · exact 3/4) |
| ② 상세설명 직접 연결 | 🔴🔴 **금지** — 정답 SAME 악화가 **서로 다른 분모에서 2회 재현** |
| ③ 상세 브랜드 단서 | 🔴 근거 부족(`descBrandEvidence` 1/8) |
| ③-b 품번→브랜드(C3) | 🟡 **HOLD**(AC009 이득 0 · 위험 0) |
| ④ 이미지 | 🟡 **HOLD**(후보 `imageUrl` 하드코딩 null · 공급 owner 없음) |
| ⑤ 국내가격 SAME 자격 | 🔴🔴 **HOLD** |

### 🔵 재개 조건 — 구현 WU 가 아니라 **「GT 기반 정밀도 재측정 WU」** 다

```
WU-063~080 의 GT 를 기준으로 **COLOR/FIT 축을 완화했을 때**
  ⒜ SAME precision 이 실제로 개선되는가   ⒝ HUMAN DIFFERENT 가 **함께 열리지 않는가**
🔴 안전한 축이 확인되기 전까지 **현재 운영 MI 를 보존** 한다.
🟢 재사용 하니스 — `core-step5-evidence-c3-gt`(27쌍) · `core-step5-e2-description-evidence`(8쌍) ·
   `core-step5-domestic-lineage`(AC009 live). 🔴 셋 다 **발화 단언** 을 들고 있다
   (반사실이 안 돌면 FAIL · 「변화 0 = 안전」 금지).
```

### 🔴🔴 이 트랙의 전략 결론 — **순서를 뒤집지 않는다**

> **국내가격을 더 많이 가져오는 것이 목표가 아니다.** 먼저 「같은 상품」이라는 증거가
> 신뢰할 수 있어야 하고, **그 다음에** 그 상품의 국내가격만 가격 판단에 쓴다.

🔴 뒤집으면 WU-063~080 이 쌓은 SAME 개선을 무너뜨린다(여덟 축 전수 측정).

---

## 11. CLOSED / HOLD / 금지 — 원장

```
🟢 CLOSED   가격 축(자격만 주면 기존 집계기가 작동 · 국내 59,000~88,000 ·
            해외 EUR 35~40 / GBP 33 / USD 56 · leakage 0) — **더 파지 않는다**(CPO)
            STEP 5 · CORE-2S/2T/2U-A/2V/2W/2X/2Y/2Z/2AA/2AC/2AO · WU-130~152 ·
            여덟 보호축(COLOR·TITLE·MODEL_CODE·LINE·MARKET·PRICE·LANGUAGE·BRAND)

🟡 HOLD     SI-3(품번 없는 후보에서만 발화 · 운영 미적용) · C3 · 이미지 축 ·
            국내가격 SAME 자격 · 소재 어휘 정규화 ·
            CPO 판정 2건 — ⒜ 후보측 brand null 시 BRAND_UNCONFIRMED
                          ⒝ 고도몰 `set_goods_price` 판매가 필드

🔴 금지     SAME-only / EXACT-only 가격 필터 · 국내가격 수집 로직 변경 ·
            priceTierFromLink 변경 · COLOR/FIT blocker 완화 · description 재연결 ·
            AUDIENCE_LINE 완화 · GARMENT_FORM 조건 추가 · SAME_MIN_AXES ·
            corePoints 산식 · TITLE partial 점수 · crossSellerReserved · threshold
```

🔴 **SAME 축에서 확정된 사실** — CEO 가 SAME 으로 확정한 **8개** 를 자동 MI 가 회복하지
못하는 원인은 **전부 blocker/conflict** 다(점수 부족은 1건뿐). CORE-2X 가 증거 레버 C0~C6
전수에서 **0/8** 을 측정했다(STOP-C). ⟹ 다음 범위는 **CPO 가 지정** 한다.

🔴 **SI-3 의 사정거리가 구조적으로 좁다** — 공식몰 AB/AC **108/108 이 MODEL_CODE conflict**
로 조기 반환(axes: [])되어 TITLE 축이 **계산조차 되지 않는다** ⟹ SI-3 은 발화할 수 없다.

🔴 **「국내 SAME 0」은 MI 문제가 «아니다»**(WU-150 · 재조사 금지) — B226AC009 국내 URL 7개 중
**5개는 페이지를 읽을 수 없고**(403 ×2 · SPA ×1 · 목록 ×2), 읽히는 1개(보몽드)는 **품번까지
맞춰 놓고 「brand 칸 하나」로 보류** 된다. 🟢 SKU 는 사라지지 않았다 —
`brandModelCode="B226AC009"` 가 MI 까지 정상 전달된다.

### 🟢 CI 상주 회귀 (네트워크 0 · 믿고 쓸 것)

```
core-2aa 17  국내 가격 회귀(KRW 59,000~88,000 · 3곳 · sellerKey dedupe)
core-2af  4  WU-143 false SAME 5쌍 — SI-1/2/3 재발 0/5
core-2ab  3  PLAIN_HTML 빈 칸 다섯 + Shopify 비대칭
core-2ac  8  parity 세 칸 범위(🔴 소재는 «채우지 않는다» 가 계약이다)
core-2ad  5  corePoints 산식 바이트 고정     core-2ae 5  AUDIENCE_LINE 발화 경로
core-2ag  4  표본 출처 / SI-3 정의          core-2ah 3  GT 합집합   core-2ai 4  반례 모양
core-same03-inventory  20  원상품 조인 **증명**(제목 6/6 · id→URL 19/19) · 분모 둘 ·
                           충돌 2건 · 가치라벨 fixture 격리 · 8축 읽기
core-same03-review-dom  2  생성된 검토 화면 **마운트 DOM**(jsdom · 섹션 2 · 라디오 미선택)
🔴 라이브 축은 환경변수로만 — CORE2Z/2AB/2AC/2AD/2AE/2AF/2AG/2AH/2AI_LIVE=1 ·
   **CORE_SAME03_LIVE=1**(검토 화면 재생성)
```

---

## 12. CONTRACT / SAFETY — 이 숫자를 다시 조사하지 않는다

```
handleRequestPriceReview     9 refs
marketEvidence               7 refs
PRICE_COMPARISON_ANCHOR_ID   4 refs   🔴 WU-141-R3 **보존 계약** — 지우지 않는다
PRICE_CALCULATION_ANCHOR_ID          🔴 STEP 4 가 되살린 앵커 — 지우지 않는다
```

🔴 계약은 그 구역의 **«존재» 를 글자로 단언** 한다 ⟹ 제거하면 「없다」로 **방향을 뒤집어**
다시 쓴다. 🔴 약화가 아니다 — 「seller 화면에 없다」 **그리고** 「backend/API 는 **살아 있다**」를
**같이** 단언한다. 🔴🔴 **계약을 지워서 테스트를 통과시키지 않는다.**

### 🔴 제거 계약엔 보존 단언을 «같이» 둔다

「없다」만 쓰면 다음 사람이 엔진까지 지운다. 금지 어휘는 전면 리터럴이 아니라 **범위/개수** 로
단언한다(필수 부정문이 리터럴 금지에 걸린 적이 **세 번** 있다 — 「평균은 부정문으로만」).

---

## 13. IMPLEMENTATION ORDER — 코드 변경 후 중단하지 않는다

```
1 좌표 확인(§9)  2 §7 freeze 재확인  3 구현  4 영향 계약 갱신(삭제로 우회 금지)
5 **targeted tests**   ← 🔴 전체 회귀보다 먼저
6 **mutation**         (전부 FAIL 해야 한다 · 실행 후 **바이트 복구**)
7 **2-product E2E**    (B226AC009 · B226AC010)
8 full regression   9 typecheck   10 build   11 deploy   12 production check   13 보고 1회
```

🔴 순서를 뒤집지 않는다 — 전체 회귀를 먼저 돌리면 **내 계약이 틀렸는지, 기존 계약이
깨졌는지** 를 가를 수 없다.

---

## 14. TEST RULE — 분모를 반드시 적는다

```
**680 files / 9,231 passed / 0 failed / 140 skipped**   ← 기준선(apps/admin · CORE-PRICE-SAME-03 후)
   🟢 직전 677/9,208 에서 **+3 files / +23 tests** = 이번 WU 가 더한 계약 전부
      (inventory 20 · DOM 2 · 라이브 게이트 1 · 🔴 라이브 생성 본편은 **skip** 된다)
typecheck PASS (0)      build PASS (exit 0)
🔴 라이브 네트워크 하니스 **2건이 병렬에서 간헐 FAIL · 단독 PASS** —
   `p54c1-grounding-redirect`(CPO 가 합산 제외한 baseline) ·
   `core-2m-visual-review-build`(외부 사이트 의존 · `packages/` 변경 0)
🟢 **그 둘이 같이 통과한 실행이 이 기준선이다**(그래서 직전 기록 675/9,180 보다 +1/+1)
🔴 숨기지 않는다 — 다음 실행에서 9,180 이 나오면 **회귀가 아니라 그 2건의 간헐 실패** 다
```

🔴 **기존 테스트를 통과시키려고 수정하지 않는다** — 기능 정책이 바뀐 경우에만 계약을
**의도적으로** 갱신한다. 🔴 소스 문자열 검사는 **주석을 벗기고** 한다.
🔴 화면은 **마운트한 DOM** 으로만 완료 선언한다(Render PASS ≠ 소스 PASS).

---

## 15. 🔴🔴 REPORT RULE — 중간 보고 없음 · 최종 1회 · **마지막 절은 필수**

```
1 목적        2 변경        3 실제 결과     4 회귀
5 변경 금지 영역 준수       6 Git          7 Deploy
8 STOP / Risk              9 CEO Action

+ 변경 파일 · 테스트 분모 · typecheck · build · Production 상태

🔴🔴 **마지막은 반드시 이것이다 (CEO 지시 · 생략 금지)**
   ▸ 현재 프로젝트가 **어디까지 왔는가**
   ▸ 다음에 **정확히 무엇을 해야 하는가**
```

🔴 「이번 세션에서 무엇을 했는가」보다 **「지금 좌표 + 다음 한 수」** 가 중요하다.
🔴 그리고 보고가 끝나면 **이 문서의 §0 과 §9 를 같이 갱신** 한다 — 갱신하지 않으면
다음 페이지가 다시 과거로 되돌아간다.

---

## 16. DEPLOY → PRODUCTION CHECK

```
git fetch origin --quiet ; git status ; git rev-list --left-right --count origin/main...HEAD
🔴 종료 보고에 clean 여부 **와** ahead/behind 숫자를 같이 적는다
배포 후 확인  /  ·  인증 redirect  ·  Seller Decision route  ·  상품 상세/판단 화면
🔴 「Deployment successful」만 적지 않는다 · 🔴 401/307 을 route 증거로 쓰지 않는다
🔴 `main` push 가 Production 배포를 부른다 · `vercel --prod` CLI 는 쓰지 않는다
```

---

## 17. STOP RULE

**아래일 때만** 안전 종료한다:

```
코드 변경 «전» 예상치 못한 구조적 위험 발견 · production destructive action 필요 ·
business/security policy 승인 필요 · 기존 freeze 를 깨야만 해결 가능
```

🔴 그 외에는 **코드 변경 → 검증 → 배포까지 계속 진행한다.**
🔴🔴 「코드 변경 후 세션이 부족할 것 같다」로 **중간 중단하지 않는다** —
**착수 «전» 에 범위를 잡고 끝까지 닫는다**(§4-C 용량 판단은 WU 단위다).

---

## 18. CEO RULE + 현재 CEO Action

CEO 는 코드·계약·commit 을 검토하지 않는다. **배포 전에는 아무것도 요청하지 않는다.**
배포 뒤 **최종 테스트 1회** 만 요청하고, 형식은 **넷** 이다:

```
테스트 URL:      테스트 상품:      테스트 순서:      예상 결과:
```

### 🟡🟡🟡 **CEO Action ⑥ — FINAL UX REBUILD 화면 확인(1회)** ← **지금 이것**

🔴 **묻는 것이 바뀌었다.** 직전(⑤)은 「기능이 도는가」였고 지금은 **「첫 화면이 판단
화면인가」** 다 — CPO 가 NO-GO 를 낸 사유가 **정보 우선순위** 하나였기 때문이다.

```
테스트 URL   https://ttaejyo.vercel.app/pipeline?resume=6db15ecc-7aa8-4589-b7d7-04375c25679e
테스트 상품   Hug Hairy Monster T-shirt (Bobo Choses B226AC009)
             🟢 저장 후보 **4곳**(🇰🇷 국내 1 · 🌎 해외 3) · SAME 2 · 추정 2 — 운영 DB 실측
테스트 순서   ⒜ 위 URL 로 **바로** 들어간다 — 🔴 **[다시 분석] 을 누르지 않는다**
             ⒝ 「📊 가격 분석」을 **펼치지 않은 채** 위에서 아래로 한 번 읽는다
             ⒞ 「🇰🇷 국내 후보 N곳」 / 「🌎 해외 후보 N곳」을 **한 번** 펼친다
             ⒟ 후보 카드에서 **[이 가격으로 확정]** 을 누른다
             ⒠ `＋ 상세정보 보기` 를 펼쳐 「최종 선택 가격」이 바뀌었는지 본다
```

🔴🔴 **판정 질문은 하나다** — 「추가 설명 없이 **어디가 동일상품이고 얼마이며 어느
판매처를 선택하고 얼마를 확정하면 되는지** 가 바로 이해되는가?」

```
🟢 ⒝ 에서 이 순서로 보여야 한다
   판매 판단 → 소싱 가격(🇰🇷 | 🌎) → 「후보 N곳」 → 추천 판매가 + [최종 판매가격에 적용]
   → ⓘ 가격 계산 기준 → ＋ 상세정보 보기
🟢 ⒞ 는 **한 번만** 펼쳐야 후보 카드가 나와야 한다(전에는 **세 번** 이었다)
🔴 거짓 경보(전부 정상이다 · FAIL 로 보고하지 않는다)
   ⒜ 후보 카드가 처음부터 펼쳐져 있지 «않은» 것 — 펼쳐 두면 「유력 후보」로 읽히고
      그것이 2026-09-19 사고의 기전이다(의도된 설계)
   ⒝ 「최종 선택 가격」이 **＋ 상세정보 보기 안** 에 있는 것 — CPO LOCK ⒜ 다
      (1차에 올리면 가격 숫자가 넷이 되어 직관성이 떨어진다는 그 판정)
   ⒞ 후보가 전부 「판매처 표시가 · 상세 검증 전」로 보이는 것(기존 상품에서 정상)
   ⒟ 재진입 후보 수가 최초 분석보다 적을 수 있는 것(저장 생산자 셋 · CPO 범위 밖)
   ⒠ 카드의 「⚠ 확인 필요」가 **▸ 근거 확인** 안에 들어간 것(CPO 가 지시한 이동)
```

🔴 **FAIL 조건** — 첫 화면에 설명·진단 문장이 다시 앞으로 오거나, 후보를 보려고
**두 번 이상** 펼쳐야 하거나, 「어디서 얼마에」가 한눈에 안 보이면 **FAIL** 이다.

<details>
<summary>🔴 [낡음] CEO Action ⑤ — 직전 Sprint 의 확인표(참고용 · 지금 쓰지 않는다)</summary>

```
테스트 순서   ⒜ 같은 URL · ⒝ `＋ 상세정보 보기` 를 펼친다
             ⒞ 🇰🇷 국내 칸의 후보에서 [이 가격으로 확정] ⒟ [가격 수정 →]
```

**예상 결과 — 🔵 CPO 가 «셋» 으로 좁혔다**(2026-11-02 · 전체 재검증 불필요)

```
① 첫 화면     보자마자 **판단 → 가격 → 선택** 순서로 읽힌다
              🔴 분석 방법론·점수·내부 판정 설명이 그 앞을 막으면 **FAIL**
② 국내/해외   **레이아웃이 완전히 같다**. 달라도 되는 것은 **제목 · 가격 의미 · 통화** 뿐이고
              🔴 **카드 구조 자체가 달라지면 FAIL**
③ 후보 카드   🟢/🟡 판정 → **원본 가격** → **약 ₩ 환산가격** → [이 가격으로 확정]
              → 상세보기(근거) · 확정했으면 「최종 선택 가격 ₩XX,XXX」 + [가격 수정]
```

🔴 판정은 단순하다 — **YES → `UI/UX FINAL SPRINT CLOSED`** ·
**NO → CEO 가 지적한 화면 문제만 1회 수정**. 🔴 새 기능·새 WU **추가 금지**.

🔴🔴 **정상인데 FAIL 로 보이기 쉬운 것 다섯 — 먼저 읽어 주십시오**

```
⒜ 후보 **4곳 전부** 가 「판매처 표시가 · 상세 검증 전」로 보인다 → **정상** 입니다.
   그 상품은 가격 검증상태를 저장하기 **전** 에 분석된 것입니다(운영 실측 price_status 0건).
   확정 가격(P1)은 **이번 배포 뒤 새로 분석한 상품** 에서만 뜹니다.
⒝ 🔵🔵 **[낡음 — CLOSE-3 에서 해소됐습니다]** 전에는 「확정은 원화 후보만」이었고
   그 문구가 떴습니다. 🟢 **지금은 외화 후보도 확정됩니다**(`GBP 37 → 약 ₩64,380 →
   그 원화값으로 확정`). ⟹ 🔴 **확정 버튼이 후보 4곳 전부에 보이는 것이 정상** 입니다.
   🟡 단 **환율을 모르는 통화** 면 숫자를 만들지 않고 「원화 환산 불가」/「환율 정보가
   없어 확정할 수 없습니다」가 뜹니다 — 그것도 **정상** 입니다(지어내지 않는 설계).
⒞ 「최종 선택 가격」이 **접힘을 펼쳐야** 보인다 → **정상** 입니다(CPO 가 현재 위치 유지로 확정).
⒟ 🇰🇷 국내 「동일상품 확인 0곳」 → **정상** 입니다. 억지로 동일상품을 만들지 않는 정책입니다.
⒠ 🔴 **재진입 후보가 최초 분석보다 «적을» 수 있습니다** — 저장되는 출처가 셋
   (해외 자동검색 · 웹 검색 · 직접 입력)이라 「AI 검색」·「국내 목록 탐색」으로만 나온
   후보는 복원 대상이 **아닙니다**(운영 124행이 그 셋뿐 · 실측).
   🔵🔵 **CPO 확정(2026-11-02) — 이것을 UI/UX Sprint 의 실패 사유로 보지 않습니다.**
   저장 producer 범위의 한계이고 **별도의 Discovery/후보 저장 전략 문제** 입니다.
   🔴 지금 건드리면 UI/UX Sprint 가 다시 Discovery Sprint 로 번집니다 — 건드리지 않습니다.
```

</details>

### 🟢 **[완료] CEO Action ③ — 국내 후보 10건 판정**(2026-10-26 수신 10/10 · §9-B)

🔴 **다시 하지 않는다.** 라벨은 `fixtures/core-same03-human-gt.json` 에 고정됐다.

```
파일        docs/core-same03-domestic-review.html   ← 브라우저로 **그냥 열면 된다**
            (자립형 · 로그인 0 · 네트워크 0 · 사진이 **파일 안에** 들어 있다)
무엇을      원상품 **둘**(B226AC009 · B226AC010) 각각의 국내 후보를
            [동일] / [다른제품] / [판단불가] 로 고르고 **사유 한 줄**
끝나면      맨 아래 **[판정 결과 복사하기]** → 그 JSON 을 붙여 주십시오
```

🔴🔴 **섹션을 넘어 비교하지 마십시오** — 원상품이 둘이고, 섞으면 비교가 거짓이 됩니다.
🔴 **가장 중요한 두 건**(과거 판정이 서로 달랐습니다 · 화면에 🔴 로 표시돼 있습니다):
`global.trenbe.com` · `m.luxboy.com`. 이 둘은 **반드시** 봐 주십시오.

🔴 **정상인데 FAIL 로 보이기 쉬운 것 넷**:
⒜ **측정불가 3건**(miniboutique · kream · luksusbaby) — 저희가 그 **페이지를 읽지 못한** 것이고
  「상품이 없다」가 아닙니다. 사진이 없으면 **판단불가** 가 정답입니다
⒝ `PASS` / `FAIL` 배지는 **시스템의 상태** 일 뿐이고 **정답이 아닙니다** — 대표님 판정이 기준입니다
⒞ `beaumonde.co.kr` 이 **두 줄** 인 것 — 하나는 **목록 페이지** 이고 하나는 상품 상세입니다(다른 URL)
⒟ 「조기 종료」라고 적힌 후보 — 반증을 먼저 만나서 **나머지 축을 계산하지 않은** 것이고,
  점수가 낮아서가 아닙니다

### 🟡🟡 **CEO Action ① — 한 글자 답변**(이것이 STEP 3 착수 여부를 가른다)

> 🔴 **새 상품을 다시 테스트하지 않는다.** 과거 실제 상품 검증 때 biskuit / luxboy 같은
> 후보를 SAME / DIFFERENT 로 판단하면서 **실제로 무엇을 눈으로 보고 판단했는지** 만 묻는다.

```
A. 상품 사진/이미지
B. 상세페이지의 색상·소재·핏 등의 정보
C. 둘 다
D. 둘 다 아니고 상품명/품번/브랜드만
```

🔵 **답에 따라 CTO 가 할 일이 정해진다**(CPO 확정):
```
A 또는 C  →  **STEP 3 IMAGE evidence 측정** 착수(측정 전용 · 구현 0)
B         →  image STEP 3 **보류** · description 은 **REJECT 유지** · 다른 공급선 검토
D         →  image·description 둘 다 보류 · **새 evidence 공급 조사**를 별도 WU 로
```

### 🟡 CEO Action ② — **화면 1회**(UX01 + STEP 4 를 한 번에)

🔵 **UX01 확인 9항** — `/pipeline` 에서 아무 상품 1개(「새 상품 분석」 또는 「🔄 다시 분석」):

```
[ ] 왼쪽 📊 영역에 **판매판단** 이 보인다
[ ] 오른쪽 Action Center 가 **그대로** 있다
[ ] 왼쪽/오른쪽 판매판단이 **동일하다**
[ ] 권장 판매가격 **₩A** 가 눈에 띈다
[ ] **[이 가격으로 설정]** 이 직관적이다
[ ] 🇰🇷 국내 참고가격이 **시장 근거** 로 이해된다
[ ] 🌎 해외 최저 소싱가가 명확하다
[ ] **ⓘ** 를 누르면 **A 의 가격 계산 기준** 이 열린다
[ ] 국내가격 B 를 권장 판매가격 A 로 **오해하지 않는다**
```

🔴 **세 질문에 즉시 답할 수 있어야 한다** — 「팔아도 돼?」 → 판매판단 · 「얼마에 팔아?」 →
권장 판매가격 · 「왜 그 가격이야?」 → 근거 + 계산 기준. **답이 안 나오면 UX01 FAIL** 이다.

### 🟡 같이 보는 것 — **STEP 4 화면**

```
테스트 URL   https://ttaejyo.vercel.app/pipeline   (로그인 필요)
테스트 상품   아무 상품 1개 — 「새 상품 분석」 또는 「🔄 다시 분석」
테스트 순서   ① 맨 위 「📊 가격 분석」 ② 「💡 판매가격 가이드」의 **권장 판매가격 ₩…**
             ③ **「ⓘ 가격 계산 기준 보기」를 누른다**
             ④ 바로 아래 계산 상세(원본가 → 환율 → 착지원가 → 수수료 → 마진)가 펼쳐지는가
             ⑤ 「＋ 상세정보 보기」의 「국내 시장가격에 맞추면 예상 마진 …」 한 줄
예상 결과     🟢 ①~⑤ 가 **한 화면에서** 끝난다 · 🟢 권장 판매가격 금액이 **한 번만** 뜬다
FAIL 기준     ③ 을 눌렀는데 아무 일도 없으면 FAIL · 권장 판매가격이 **두 번** 뜨면 FAIL
```

🔴 **정상인데 FAIL 로 보이기 쉬운 것 셋**:
⒜ 🇰🇷 가 「확인 1곳」이고 「가격대」가 아닌 것 — **1건을 가격대라 부르지 않는 것이 정책**(§5)
⒝ 「수익성 판단 보류 — 매입 원가를 입력하면 …」 — 원가는 셀러 입력이고 **UNKNOWN ≠ 실패**
⒞ 🌎 가 `GBP 37` 처럼 ISO 코드인 것 — **환산 금지 계약** 이고 ₩ 는 권장 판매가격에만 쓴다

🔴🔴 **작업 중 아래를 묻지 않는다 — 전부 이미 결정된 범위다**:

```
「legacy UI 를 제거할까요?」  「flag 로 숨길까요?」      「A/B 중 어떤 방식이?」
「국내 SAME 도 같이 고칠까요?」「Registry 를 늘릴까요?」  「adapter 를 추가할까요?」
「Gemini 를 다시 켤까요?」    「계약을 어떻게 바꿀까요?」「CEO 가 중간 테스트해볼까요?」
```

---

## 19. 세 페이지 운영 방식

| 페이지 | 역할 | 🔴 하지 않는 것 |
|---|---|---|
| **① CPO — MASTER / 전략** | 전략 · 정책 · WU 지정 · 보고 판정 · STOP/HOLD/CLOSED | 코드 직접 수정 |
| **② CTO — EXECUTION** | 조사 · 구현 · 계약 · 변이 · 회귀 · Git · deploy · 보고 | 정책 결정 · 범위 확장 |
| **③ CEO — QA / SCREEN** | Production 결과 · 실제 화면 · 캡처 · 최종 PASS/FAIL | 코드 임의 수정 |

🟢 **CEO 화면 피드백은 ① 로 가져가** 다음 WU 결정에 쓴다.
🔴 **세 페이지 모두 세션 시작에 이 문서를 읽고, 끝에 §0/§9 를 갱신한다.**

---

## 20. 실행 명령 (복붙)

```bash
# 회귀 — 🔴 출력을 파일로 받는다(실패 이름을 놓치지 않기 위해)
cd apps/admin && npx vitest run > /tmp/reg.txt 2>&1; grep -nE "FAIL |AssertionError" /tmp/reg.txt

# typecheck · build — 🔴 grep 종료코드를 tsc 의 것으로 읽지 않는다(파일로 받는다)
cd .. && npx tsc -p apps/admin/tsconfig.json --noEmit
cd apps/admin && npm run build

# 배포 확인
npx vercel ls --yes | grep -A1 "Age "
```

🔴 **변이는 `python3` 없이 `Edit` 로만** 한다(이 환경에 python3 이 없어 「적용 실패」가
「통과」로 읽힌 적이 있다 · 적용 여부를 `grep -c` 로 확인한다).
🔴 **미커밋 구현을 `git checkout` 으로 되돌리지 않는다** — 백업 후 **바이트 대조** 로 확인한다.

---

## 21. 아카이브 — 막혔을 때만 연다

```
docs/ARCHIVE-CLOSED-WU.md   종료된 WU 상세 45절   🔴 진입점이 아니다
docs/HANDOFF-WU-*.md         개별 WU 전문          🔴 해당 절 하나만 읽는다
CLAUDE.md §12                과거 결론 모음        🔴 작업 좌표가 아니다
```

🔴 **그 문서들의 「지금 여기」·「착수점」·「CEO 확인 대기」는 그때의 상태다.**
현재 좌표는 **이 문서 §0** 하나다.

---

## FINAL PRINCIPLE

> 이 프로젝트에서 가장 중요한 것은 **더 많은 기능을 만드는 것이 아니라,
> 이미 검증된 기능을 다시 깨지 않고 연결하는 것** 이다.

```
CLOSED = 닫힌 것      HOLD = 보류된 것
금지   = 건드리지 않는 것   CURRENT WU = 지금 할 것
```

🔴 **과거 작업을 다시 시작하지 않는다.** CPO 가 reopen 하지 않는 한 이전 단계는 **그대로
사실로 취급** 한다.

🔴 **후보를 많이 보여주는 것이 목적이 아니다.** 동일상품을 정확히 찾아 **2~3개의 가격
근거** 로 셀러가 「팔아도 되는가 → 얼마에 팔 것인가 → 왜 그런가」를 한 화면에서 판단하게
하는 것이 목적이다.

---

## 9-M. 🟢🟢 **CORE-SAME-SPRINT-03 — `ProductFacts.description` 정식화 «배포 완료»**

🔴 **판정 변경 0.** threshold · `SAME_MIN_AXES` · 8축 · `NO_TITLE_OVERLAP` · BRAND · COLOR ·
`priceTier` · `domesticReference` · 가격 파이프라인 · 셀러 UI — **전부 변경 0**.
🔴 새 `DESCRIPTION` 축 **0** · 새 blocker/conflict **0** · 「설명이 있다/유사하다 → SAME」 **0**.

### 고친 것 — 「우회」가 실제로 무엇이었는가

```
BEFORE  보강기가 facts.**materialText** 를 raw text 로 읽었다
        🔴 그 칸은 **소재 축(compareMaterial)의 입력** 이다. 설명문이 거기 있던 이유는
           seller-facts.ts:200 의 `material = parse(description).length > 0 ? description : null`
           ⟹ 「소재 조성이 파싱될 때만 설명문 전문을 담는다」는 **우연한 우회** 였다
AFTER   `ProductFacts.description`(optional · Evidence Layer 정식 칸) 신설 ·
        Shopify 경로가 공급(`description: description || null`) · 보강기는 **그 칸만** 읽는다
🔴 `description ?? materialText` **alias 폴백 없음**(CPO §4 금지 · 음성계약으로 잠금)
```

🟢 **부수 효과(설계된 것)** — 「소재 조성이 파싱되지 **않는** 설명문」에서도 품번을 읽는다.
BEFORE 는 그 경우 `materialText === null` 이라 **구조적으로 못 읽었다**.

🔴 **`material` 대입 조건은 한 글자도 바꾸지 않았다**(CPO §5). 그 칸을 「소재 구절」로 좁히는
것은 **`compareMaterial` 의 분모 변경** 이라 이 Sprint 범위가 아니다 ⟹ **별도 CPO 판정 사안**.
🔴 HTML 일반 경로는 `description` 을 **일부러 비운다** — 추정해서 채우지 않는다(계약 C).

### 🟢🟢 하니스에서 «복제식» 을 제거했다 — 이것이 이번 회차의 가장 중요한 발견

```
🔴 core-sprint02-step456-matrix 가 codesIn(facts.materialText) 를 **자기가 다시 구현** 했다
   ⟹ 운영이 정식 칸으로 옮겨가도 **FAIL 하지 않는다**(§5-B 가 경고한 바로 그 자리)
🟢 이제 운영 `recoverModelCodeFromDetail` 을 **그대로 부른다** —
   운영을 되돌리면(description → sellerSku) 그 하니스가 **1 FAIL** 한다(실측)
🟢 숫자는 **동일** — 발화 3 · SAME 회수 5/17 · 누출 1/10 · 기존 FP 2→1 · TN 8→9 · 안전조건 6/6
```

🔴🔴 **저장 GT 는 «옛 계약» 이다 — 숨기지 않는다.** 그 fixture 는 `description` 이 생기기
**전** 스냅샷이라 그 칸이 없다. 그래서 하니스에서만 원문을 정식 칸으로 **승격** 해 운영 함수에
넘긴다. 🔴 **측정용 승격이고 운영 폴백이 아니다.** ⟹ 위 숫자는 「**description 이 공급되는
경로에서** 이렇게 된다」는 뜻이고 「저장된 전체 후보에서 지금 이렇다」가 **아니다**.

### 증거

```
계약 16 → **22**(신규 6) — Contract B 음성계약(같은 글을 materialText 에 넣으면 **읽지 않는다**) ·
  Contract G(읽는 칸 하나 · `materialText` 어휘가 코드에 **없다**) · Shopify 공급 배선 ·
  `material` 조건 불변 · HTML 경로 미주입 · 소재조성 없는 설명문에서 품번 읽기
음성대조  M1(우회 복원) **8 FAIL** · M3(alias 폴백) **2 FAIL** ·
          M2(Shopify 공급 끊기) **1 FAIL** · M4(소재 축 조건 변경) **1 FAIL** → **바이트 복구**
회귀 692 files / **9,303 passed · 0 failed · 140 skipped** · typecheck **0** · build exit **0**
배포 `793bd099` · 작업트리 clean · origin/main **0 / 0** · Production `/` **200**
```

### 🔴 측정불가 / 넘겨 읽지 않는 것

```
⒜ **description coverage 를 재지 않았다** — 전체 후보 중 이 칸이 실제로 채워지는 비율은
   **미측정** 이다. 0% 도 100% 도 아니다 ⟹ CPO 판단 대기
⒝ 공급은 **Shopify 경로뿐** 이다 — 「모든 판매처/카테고리에서 검증됐다」로 **읽지 않는다**
⒞ 저장 GT 숫자(SAME 5/17 · FP 1)는 **승격한 입력** 기준이다(위 설명)
⒟ 🔴 회귀 중 `docs/core-2m-visual-review.html` 이 라이브 재생성되며 국내 biskuit 후보의
   공식 품번이 `없음 → B226AC009` 로 바뀐 것이 관측됐다. 🔴 **내 변경이 원인이라 단정하지
   않는다** — 그 후보는 Cafe24(**HTML 경로**)이고 보강기는 Shopify 경로에만 있으며, 같은
   diff 에 **사이트 내용 변화** 도 함께 있다. ⟹ 범위 밖 산출물이라 **커밋에서 제외** 했다
```

🔵 **다음 좌표** — CPO 가 지정한 순서는 ① description 정식화(**완료**) → ② evidence coverage
측정 → ③ 필요한 evidence 만 Identity 에 연결 → ④ Comparability(A/B) → ⑤ 가격 형성대 →
⑥ 판매판단. 🔴 **CTO 가 ②를 임의로 시작하지 않는다.**

---

## 9-N. 🟢🟢 **CORE-SAME-SPRINT-04 — Evidence Coverage 측정**(측정 only · 운영 변경 **0**)

🔴 **production code change 0.** test-only 하니스 1파일
(`core-sprint04-evidence-coverage.test.ts`). matcher · threshold · `NO_TITLE_OVERLAP` ·
MODEL_CODE conflict · material parser · `priceTier` · `domesticReference` ·
HTML 경로 description 공급 — **전부 변경 0**(CPO §11 금지 1~8 전수 준수).

### 🔴🔴 분모를 «둘» 로 갈랐다 — 섞으면 측정이 틀린다

```
분모 A  저장 facts **33** — 🔴 `description` 이 생기기 «전» 스냅샷이다
        ⟹ 그 칸의 0 은 **계약 버전** 문제이고 「coverage 0%」가 **아니다**
분모 B  라이브 재수집(운영 `factsFromProductUrl`) — 🟢 **이것이 coverage 다**
🔴 candidate rows **33** ↔ unique URL **33** ↔ facts 확보 **26** 을 같은 줄에 적지 않는다
```

### 공급 경로별 description coverage (URL 단위 · facts 확보분)

| 공급 경로 | URL | facts O | desc 있음 | desc 없음 | coverage |
|---|---:|---:|---:|---:|---:|
| SHOPIFY_JSON | 20 | 20 | 19 | 1 | **95.0%** |
| PLAIN_HTML | 13 | 6 | 0 | 6 | **0.0%** 🟢 설계대로 |
| 전체 | 33 | 26 | 19 | 7 | **73.1%** |

🔴 facts 미확보 **7**(`REDIRECTED_AWAY` 5 · `UNREACHABLE` 2)은 **coverage 분모에서 뺐다** —
「description 없음」으로 세지 않는다(측정불가).

### Evidence coverage matrix (분모 B = 26)

```
TITLE 100.0 · BRAND 84.6 · CATEGORY/FORM 76.9 · IMAGE(URL만) 76.9 ·
DESCRIPTION 73.1 · MATERIAL 61.5 · COLOR 53.8 · MODEL_CODE 46.2 · FIT 26.9 ·
OPTION/SKU **0.0** · COMPOSITION **측정불가**(`ProductFacts` 에 칸이 없다)
```

🔴 `COMPOSITION` 은 `compareMaterial` 이 **그 자리에서 파싱** 해 쓰고 facts 에 보존되지
않는다 ⟹ 공급 여부를 읽을 수 없다. 🔴 `OPTION/SKU`(`sellerSku`)는 0% 지만 **matcher 가
읽지 않으므로 병목이 아니다**(SPRINT-01 실측 — 그 어휘가 `cross-seller.ts` 에 **없다**).

### description → MODEL_CODE 추출 3층

```
① description 있음        19/26 (73.1%)
② 그중 품번 «포함»          5/19 (**26.3%**)
③ 그중 «단일» 품번          5/5  (복수 0 ⟹ Contract C 포기 **0건**)
```

### 🔴🔴 하니스 결함 둘 — 둘 다 거짓 결론 직전이었다

```
⒜ `facts` 를 **최상위** 에서 읽어 **전건 null** ⟹ 「coverage 측정불가」가 될 뻔했다.
   실제 자리는 **`candidate.facts`** 다(칸 이름 추측 — 이 트랙의 반복 실수).
   🟢 발화 단언(`readable.length > 0`)이 잡았다
⒝ 라이브 산출에서 「보강 «전» 비어 있음」을 세어 **0/19** 이 나왔다 ⟹ 「발화 0」으로
   적었으면 **거짓** 이다. 그 산출은 **이미 `recoverModelCodeFromDetail` 이 적용된 뒤** 라
   **역산이 불가능** 하다. 🟢 그래서 Q4 는 **분모 A(보강 전)** 에서만 답했다
```

### Q1~Q7 — 실측값

```
Q1 전체 description coverage      **73.1%**(19/26 · facts 확보분) · 🔴 전수 아님(GT 33 URL)
Q2 어느 경로에 집중되는가          **SHOPIFY_JSON 95.0%** · PLAIN_HTML **0.0%**
Q3 description 중 품번 포함         **26.3%**(5/19)
Q4 품번 있는데 기존 코드 비어 있음   **3/4**(분모 A · SPRINT-02 발화 3건과 **일치**)
Q5 extraction 실패 패턴            🔴 품번이 **애초에 없다**(14/19 = 73.7%) ·
                                  보조 관측 — 「매우 짧음(<120)」 6건 · markup 잔존 **0**
Q6 가장 큰 공급 공백               🔴 **PLAIN_HTML 의 description 0%**(구조적) ·
                                  matcher 가 «쓰는» 축 중에서는 **FIT 26.9% · MODEL_CODE 46.2%**
Q7 다음 대상을 객관적으로 하나?     🟡 **예 — 단 CPO 선택이다**(아래)
```

### 🔴🔴 대표성 — 「tinyapple 3건」을 일반화하지 않는다

발화 호스트 분포가 **`tinyapple.net` 3 (100%)** 다. **한 호스트에 몰려 있다** ⟹
「Shopify 전체에서 이 비율로 발화한다」로 **적지 않는다**.

### 증거

```
회귀 693 files / **9,304 passed · 0 failed · 140 skipped** · typecheck **0** · build exit **0**
🔴 직전 실행에서 **1 failed 가 한 번** 났고 재실행에서 **재현되지 않았다**. 🔴 이름을
   특정하지 못했다 — 「일시 실패」로 단정하지 않고 **미규명** 으로 적는다
   (이번 변경은 test-only 이고 운영 영향 0 이다)
HTTP 33 회(read-only) · 운영 변경 **0** · 작업트리 clean · origin/main **0 / 0**
```

### 🟡 CPO 판단 대기 — §13 네 선택지 중

```
🔵 데이터가 가리키는 것 — **B(공급 경로 확장 검토)** 와 **C(핵심 정보 부족)** 가 동시에 성립한다
   B 근거  PLAIN_HTML **0%**(13 URL 중 6 읽힘 · 전건 0) ⟹ 국내 Cafe24 계열이 그 경로다
   C 근거  description 이 있어도 품번 포함은 **26.3%** 뿐이다
🔴 D(Image/Option)는 **아니다** — IMAGE 는 URL 76.9% 이고 OPTION 은 matcher 가 안 읽는다
🔴 **CTO 가 고르지 않았다.** 그리고 금지 7(HTML 경로 임의 공급)이 B 를 막고 있어
   **CPO 가 그 금지를 열어야** 진행된다
```

**STOP — CORE-SAME-SPRINT-04 Evidence Coverage 측정 완료 / 다음 Evidence Layer 우선순위 CPO 판단 대기**

---

## 9-O. 🟢🟢 **CORE-SAME-SPRINT-05 — HTML description 공급 가능성**(측정 · 구현 **0**)

🔴 **production code change 0.** test-only 하니스 1파일(`core-sprint05-html-description.test.ts`).
CPO 금지 **16항 전수 준수** — SAME threshold · `NO_TITLE_OVERLAP` · MODEL_CODE conflict ·
BRAND · TITLE · 새 axis · description similarity · material parser · `materialText` 의미 ·
`priceTier` · `domesticReference` · A/B 가격 · IMAGE scoring · OPTION/SKU · category matcher.

### 분모 (🔴 섞지 않는다)

```
candidate rows 33 · unique URL 33 · facts 확보 **26/33**
SHOPIFY_JSON 20(facts 20) · PLAIN_HTML 13(facts **6**)
🔴 facts 미확보 **7** — REDIRECTED_AWAY 5 · UNREACHABLE 2 ⟹ **별도 분모**(없음으로 세지 않는다)
```

### PLAIN_HTML description 4분류 (분모 = facts 확보 6)

| 분류 | 수 | 호스트 · 근거 |
|---|---:|---|
| `FOUND_AND_EXTRACTABLE` | **4** | rboutique(JSON-LD) · stockmann(JSON-LD) · stadtlandkind(meta) · wconcept(meta) |
| `FOUND_BUT_UNSAFE` | 2 | beaumonde「너무 짧다(9자)」 · donokids「제목과 사실상 같다」 |
| `NOT_FOUND` | **0** | — |
| `ACCESS_UNAVAILABLE` | 7 | facts 미확보분 |

🟢 source 별 — **JSON-LD `Product.description` 3/6(50.0%)** · meta 5/6(83.3%) · og 5/6(83.3%).
🔴 `@type === "Product"` 가 아닌 description(BreadcrumbList·Organization·WebPage)은 **읽지 않았다**.

### 🔴🔴 비교표 — `description` 을 «두 행» 으로 갈랐다(1차 표가 거짓이었다)

| Evidence | SHOPIFY_JSON | PLAIN_HTML | 전체 |
|---|---:|---:|---:|
| facts | 20/20 (100.0%) | 6/13 (46.2%) | 26/33 (78.8%) |
| **description(현재공급)** | 19/20 (95.0%) | **0/6 (0.0%)** | 19/26 (73.1%) |
| description(후보상한) | 19/20 (95.0%) | **6/6 (100%)** | 25/26 (96.2%) |
| 후보 품번(상한) | 5/20 (25.0%) | 1/6 (16.7%) | 6/26 (23.1%) |
| brand | 18/20 (90.0%) | 4/6 (66.7%) | 22/26 (84.6%) |
| model code | 12/20 (60.0%) | **0/6 (0.0%)** | 12/26 (46.2%) |
| category/form | 18/20 (90.0%) | 2/6 (33.3%) | 20/26 (76.9%) |
| color | 13/20 (65.0%) | 1/6 (16.7%) | 14/26 (53.8%) |
| material | 16/20 (80.0%) | **0/6 (0.0%)** | 16/26 (61.5%) |
| fit | 7/20 (35.0%) | **0/6 (0.0%)** | 7/26 (26.9%) |
| image URL | 20/20 (100.0%) | **0/6 (0.0%)** | 20/26 (76.9%) |

🔴 1차 표는 후보 폴백만 써서 PLAIN_HTML 을 **6/6** 으로 적었다 ⟹ 「HTML 도 이미 공급된다」는
**거짓 결론 직전** 이었다.

### Q1~Q6 — 실측

```
Q1 HTML description 공급 가능?   🟢 **4/6**(facts 확보분) · 🔴 URL 전체로는 **4/13**
Q2 가장 신뢰할 수 있는 source?    🟢 **JSON-LD `Product.description`**(3/6 · 스키마가 스스로
                                「그 상품의 설명」이라 말하는 칸) · meta 는 2건에서 **UNSAFE** 로 걸렸다
Q3 Evidence 회복량?              🟢 MODEL_CODE 없음 → 단일 품번 **1/4**(wconcept `B224AC128`) ·
                                BRAND 없음 → 설명문 존재 1/4 · 🔴 나머지 축은 **측정 범위 밖**
Q4 구조적 차이?                   🔴 **PLAIN_HTML 은 model code · material · fit · image 가 전부 0** 이고
                                facts 확보율도 46.2% 다 ⟹ 공백이 **description 하나가 아니다**
Q5 Identity 정책을 건드리는가?     🟢 **아니다** — 공급은 `ProductFacts` 한 칸이고 matcher 는 그 칸을
                                읽지 않는다(SPRINT-03 계약). 🔴 단 품번 회복은 **conflict 를 만들 수 있다**
                                (wconcept 품번이 원상품과 다르면 차단이 **강해진다** · SPRINT-02 와 같은 모양)
Q6 다음 우선순위 하나?            🟡 **CPO 선택** — 아래
```

### 🔴🔴 하니스 결함 셋 — 셋 다 거짓 결론 직전이었다

```
⒜ `fetchPlainHtmlWithFinalUrl` owner 경로가 §12 기록과 달랐다(실제 `src/shopify-product-json`)
⒝ 비교표 description 행이 후보를 포함해 **거짓 100%** 였다
⒞ 🔴 **내 materialText 단언이 틀렸다** — 「값이 같으면 계약 B 위반」으로 썼으나
   계약 B 는 「**값이 같아질 수 있으나 같은 칸이 아니다**」다(Shopify 는 정상적으로 같다).
   🟢 「그 칸이 **변하지 않았다**」로 고쳤다 — PLAIN_HTML material **0/6 불변**
```

### STOP 조건 점검 — 🟢 하나도 발생하지 않았다

```
body 전체 사용 ❌ · 상품 description 과 일반 텍스트 구분 불가 ❌(4분류가 2건을 UNSAFE 로 걸렀다) ·
materialText 오염 ❌(0/6) · seller/title/breadcrumb 혼입 ❌(판정 규칙이 막는다) ·
matcher 결과 변화 ❌(운영 변경 0) · MODEL_CODE conflict 약화 ❌ · matcher 정책 변경 필요 ❌
```

### 증거

```
회귀 693 files / **9,304 passed · 0 failed · 141 skipped** · typecheck **0** · build exit **0**
HTTP — `factsFromProductUrl` 33 + PLAIN_HTML 원문 6 (read-only) · 운영 변경 **0**
작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음(test-only)
```

### 🟡 CPO production 적용 판단 대기

```
🔵 구현을 **하지 않았다** — CPO 최종 STOP 문구가 「production 적용 판단 대기」다
🟢 적용한다면 범위는 좁다 — `ListingProductLike` 에 `description?` 추가 + htmlPath 가
   **이미 받아 둔 HTML** 에서 JSON-LD `Product.description` 을 읽어 넘긴다(**추가 HTTP 0**)
🔴 그때 결정해야 할 것 둘 — ⒜ meta description 을 **포함할지**(2건이 UNSAFE 였다 ·
   JSON-LD 만 쓰면 3/6) ⒝ 품번 회복이 **conflict 를 만드는 것**을 수용할지(안전 방향이지만
   SAME 이 늘지 않는다)
🔴 **CTO 가 고르지 않았다.**
```

**STOP — CORE-SAME-SPRINT-05 Universal Evidence Supply 측정 완료 / CPO production 적용 판단 대기**

---

## 9-P. 🟢🟢 **CORE-SAME-SPRINT-06 — PLAIN_HTML Evidence Supply Integration**(배포)

🔴 **새 SAME 축 0 · 새 matcher 0 · meta 0 · 추가 HTTP 0.** CPO 금지 14항 전수 준수 —
`NO_TITLE_OVERLAP` · SAME threshold · BRAND · MODEL_CODE conflict policy · material parser ·
FIT · COLOR · CATEGORY · COMPOSITION · IMAGE scoring · OPTION/SKU · `priceTier` ·
`domesticReference` · A/B 가격 **전부 변경 0**. 🔴 `materialText` 의미 **불변**.

### 구현 (운영 4파일)

```
(신규) jsonld-product-description.ts  JSON-LD **@type=Product 의 description 만**
seller-facts.ts      ListingProductLike.description? + listing facts 공급
                     🔴 materialText 는 **계속 null**(계약 B)
product-url-facts.ts htmlPath 가 **이미 받아 둔 HTML** 에서 공급(추가 HTTP **0**)
                     + 기존 `recoverModelCodeFromDetail` **재사용**(새 정책 0)
```

### 공급 실측

```
PLAIN_HTML URL 13 · facts 확보 6 · **description 공급 3/6**
  🟢 donokids 53자 · rboutique 136자 · stockmann 398자
  🔴 미공급 3 — beaumonde · stadtlandkind · wconcept (**JSON-LD Product.description 부재**)
🔴 SPRINT-05 의 `FOUND_AND_EXTRACTABLE 4` 와 다르다 — 그 2건은 **meta 기반** 이었고
   CPO ⒜ 가 meta 를 **HOLD** 했다 ⟹ **JSON-LD 기준으로는 3** 이다
```

### 🟢🟢 Identity 영향 matrix — **CPO STOP 게이트 통과**

| 효과 | 건수 |
|---|---:|
| human SAME → SAME 유지 | **5** |
| human SAME → 이탈 | **0** |
| human DIFFERENT → 차단 유지 | **9** |
| 🔴 **human DIFFERENT → SAME** | **0** ← 합격선 |
| system SAME→비SAME / 비SAME→SAME | 0 / **0** |
| MODEL_CODE conflict | **5 → 5**(보호 불변) · PLAIN_HTML code 판정 변화 **0/6** |

### 🔴🔴 「변화 0」을 «안전» 으로만 적지 않는다 — **효과도 0** 이다

공급된 3건의 description 에 **품번이 없다** ⟹ 회복 **0**. 🔴 SPRINT-05 가 본 유일한 회복
후보(wconcept `B224AC128`)는 **meta** 에 있었고 JSON-LD 가 없어 **공급되지 않았다**.
🟢 발화 단언(`supplied > 0`)이 통과했으므로 「공급이 안 돼서 0」은 **아니다**.

### 🔴🔴 음성 대조가 «계약 공백» 을 찾았다 — 이 Sprint 의 가장 중요한 기록

```
`@type === "Product"` 게이트를 **지워도 기존 계약이 하나도 FAIL 하지 않았다**
🔴 소스 문자열 계약은 **배선** 을 보고 **동작** 을 보지 않는다(WU-110 과 같은 자리)
🟢 그래서 **행동 계약 15건** 을 신설했다(`core-sprint06-jsonld-description`) —
   WebPage · Organization · BreadcrumbList · CollectionPage 의 description 을 **읽지 않는다**
변이 — N1 게이트 제거 **5 FAIL** · N2 배선 끊기 **2 FAIL** ·
       N3 meta 폴백 **1 FAIL** · N4 소재 칸 오염 **3 FAIL** → **바이트 복구**(적용 확인 포함)
```

### 🟢 기존 계약 둘이 이 변경을 잡았고 «지우지 않고 강화» 했다

```
core-2ab AB-S2  금지 목록에서 `description` **하나만** 빼고 body/html/plainText 는 **유지**
                (이 함수는 **원문을 파싱하지 않는다**) + `materialText: null` 단언 **추가**
                🟢 그 계약의 실패 메시지가 「비대칭이 해소됐는지 다시 측정한다」였다 —
                   SPRINT-04/05 가 실제로 측정했고 이번에 그 자리가 열렸다
core-2ac AC-4   **material 금지는 그대로** 두고 description 은 **source 를 못 박았다**
core-sprint02   「공급 지점 하나」 → **「경로마다 하나」**(둘 · 각 하나)
```

### 증거

```
회귀 694 files / **9,320 passed · 0 failed · 142 skipped** · typecheck **0** · build exit **0**
배포 Ready · Production `/` **200** · 작업트리 clean · origin/main **0 / 0**
```

### 🟡 CPO 판정 대기

```
🟢 성공 기준 10 — 1~8 전부 성립(후보 식별 기준 · 분류 근거 · 공급 가능 · materialText 불변 ·
   matcher 결과 불변 · conflict 보호 불변 · 회귀 악화 0 · URL/host/path 분모)
🔴 **그러나 Evidence 회복은 0 이다.** 「JSON-LD 기반 공급의 안전성이 검증됐다」까지가
   이번 판정 범위다(CPO 문장) — 「HTML 공급이 끝났다」가 **아니다**
🟡 다음 결정 재료 — ⒜ meta 를 열면 +2 공급(그중 1건이 품번 보유) · 🔴 단 SPRINT-05 에서
   meta 는 **2/5 UNSAFE** 였다 ⒝ 공급 3/6 의 분모가 작다(표본 확대) ⒞ C(핵심 정보 부족)로 이동
🔴 **CTO 가 고르지 않았다.**
```

**STOP — CORE-SAME-SPRINT-06 PLAIN_HTML Evidence Supply Integration 완료 / Identity 영향 검증 후 CPO 판정 대기**

---

## 9-Q. 🟢🟢 **CORE-SAME-SPRINT-07 — Evidence Utility Prioritization**(측정 only · 운영 **0**)

🔴 **production code change 0 · 네트워크 0.** matcher 정책 · threshold · `NO_TITLE_OVERLAP` ·
MODEL_CODE conflict · 새 axis · category matcher · description similarity · meta 공급 ·
`priceTier` · `domesticReference` · A/B 가격 — **전부 변경 0**.

### 🟢🟢 설계 — **ablation**(이 Sprint 의 핵심)

```
각 Evidence 칸을 **양쪽(원상품·후보) 다** 비워 판정 변화를 본다
⟹ 「matcher 가 실제로 읽는가(B)」와 「판정 효과(C)」가 **한 번에** 나온다
🔴 한쪽만 비우면 「한쪽 없음」 분기를 타서 **둘을 구별할 수 없다**
   (`brandKnown = Boolean(x.brand && y.brand)` 가 그 모양이다)
🔴 **역방향을 추정하지 않는다** — 「공급을 늘리면 SAME +N」은 이 측정으로 **나오지 않는다**
   (없는 값을 지어내야 한다)
```

### 표 (GT 33 · human SAME 17 · DIFFERENT 10 · UNCERTAIN 6 · baseline SAME **5** · FP **2**)

| Evidence | 공급(후보) | 발화 | matcher | 비웠을때 SAME | 비웠을때 FP |
|---|---:|---:|---|---:|---:|
| TITLE | 33/33 | 33 | 🟢 쓴다 | **0 (-5)** | 0 (-2) |
| BRAND | 24/33 | 30 | 🟢 쓴다 | **0 (-5)** | 0 (-2) |
| MODEL_CODE | 9/33 | 33 | 🟢 쓴다 | **6 (+1)** | 1 (-1) |
| COLOR | 15/33 | 32 | 🟢 쓴다 | 3 (-2) | 2 (+0) |
| MATERIAL | 16/33 | 33 | 🟢 쓴다 | 4 (-1) | 2 (+0) |
| FIT | 7/33 | 28 | 🟢 쓴다 | **6 (+1)** | 2 (+0) |
| CATEGORY/FORM | 19/33 | 33 | 🔴 변화0 | 5 (+0) | 2 (+0) |
| IMAGE(URL) | 21/33 | 33 | 🔴 변화0 | 5 (+0) | 2 (+0) |
| DESCRIPTION | **0/33** | 33 | 🔴 변화0 | 5 (+0) | 2 (+0) |
| OPTION/SKU | 0/33 | 25 | 🔴 변화0 | 5 (+0) | 2 (+0) |
| COMPOSITION | 측정불가 | — | 측정불가 | 측정불가 | 측정불가 |

🔴 **읽는 법** — 이 표는 **「비웠을 때」** 다. SAME 이 **줄면** 그 Evidence 가 SAME 을 **지탱** 한다.

🔴🔴 **TITLE · BRAND 를 비우면 SAME 이 «전멸»(5→0)** ⟹ 둘은 **SAME 의 필수 관문** 이다.
🔴🔴 **MODEL_CODE · FIT 는 비울 때 SAME 이 «늘어난다»(+1)** ⟹ 현재 분모에서 그 축들은
**SAME 을 막는 쪽** 으로 작동한다(품번 conflict 3 · FIT blocker 1).

### ① FN blocker 분포 재집계 (FN = 12 · 중복 집계 · 🔴 과거 분류를 복사하지 않았다)

```
**BRAND_UNCONFIRMED 5** · (blocker 0) **3** · conflict:MODEL_CODE **3** · FIT 1
MODEL_CODE 비교 — unavailable **6** · exact **3** · conflict **3**
🔴 「(blocker 0) 3」은 blocker 없이 SAME 이 안 된 것 ⟹ **축 수 부족**(SAME_MIN_AXES)
🔴 「exact 3」은 **품번이 정확히 일치하는데도** SAME 이 아니다 ⟹ 다른 관문이 막는다
```

### ② safety

```
🔴 이 Sprint 에서 「DIFFERENT → SAME = 0」은 **합격선이 아니다** — ablation 은
   **일부러 약화** 하는 측정이라 누출이 나오는 것이 **정상이고 정보** 다.
🟢 실측 — 최대 누출 증가 **+0**(약화해도 FP 가 늘지 않았다) · 구현이 없으므로 운영 누출 **0**
```

### 🔴🔴 하니스 결함 — 그대로 보고했으면 무의미한 분포였다

```
`blockers`/`conflicts` 를 **문자열 배열로 추측** 해 `.map(String)`·`Object.keys` 를 썼고
**`[object Object]` 6 · `conflict:0` 3** 이 나왔다.
🟢 타입에서 읽어 고쳤다 — 실제는 `{blocker, detail}[]` · `{conflict, detail}[]`
   (`cross-seller.ts:194-195`). 🔴 이 트랙의 「칸 모양 추측」 반복 실수다.
```

### 🟡 추천 — 정확히 **1개**: `C. BRAND evidence quality`

```
① FN 최대 단일 blocker = **BRAND_UNCONFIRMED 5/12 (41.7%)**
② ablation — BRAND 를 비우면 SAME **5 → 0** ⟹ **모든 SAME 이 그 관문을 지난다**
③ 공급률 **24/33** ⟹ 9건 공백이 곧 UNCONFIRMED 분모다
🔴 **MODEL_CODE 를 1순위로 고르지 않은 이유** — 그 축은 비울 때 SAME 이 **늘어난다**(+1)
   ⟹ 공급을 늘리면 conflict 가 늘 위험이 **측정됐다**(SPRINT-06 도 같은 방향 · 회복 0)
🔴 **TITLE 은 공급 33/33 로 포화** ⟹ 「공급」 개선 대상이 아니다(normalization 은 **정책**)
🔴 이 추천은 **BRAND 완화가 아니다**(WU-080 CPO REJECT 유지) — **공급/품질** 축이다
```

### 🔴 측정불가 (0% 로 적지 않는다)

```
COMPOSITION — `ProductFacts` 에 칸이 **없다**(compareMaterial 이 그 자리에서 파싱)
IMAGE scoring — 이 경로에 **없다**(URL 공급만 쟀다 · 별도 트랙)
DESCRIPTION 효과 — 저장 facts 공급 **0/33** ⟹ 이 분모에서 **발화 불가**
「공급 증가 → SAME 증가」 — **역방향 전부 측정불가**
```

### 증거

```
회귀 695 files / **9,323 passed · 0 failed · 142 skipped** · typecheck **0** · build exit **0**
운영 변경 **0** · 네트워크 **0** · 작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음
```

**STOP — CORE-SAME-SPRINT-07 Evidence Utility 측정 완료 / 다음 Evidence Layer 1개 우선순위 CPO 판정 대기**

---

## 9-R. 🔴🔴 **CORE-SAME-SPRINT-08 — BRAND Evidence Quality / 🔴 STOP**(운영 변경 **0**)

🔴 **measurement-first · production code change 0 · 네트워크 0.** BRAND gate ·
`BRAND_MISMATCH` · `BRAND_UNCONFIRMED` 통과 규칙 · threshold · `NO_TITLE_OVERLAP` ·
MODEL_CODE conflict · 새 axis · seller name 승격 · 사전 확대 · fuzzy/substring ·
`priceTier` · `domesticReference` · A/B 가격 — **전부 변경 0**. 🔴 `WU-080 REJECT` 유지.

### 🟢 실제 BRAND source hierarchy (가설이 아니라 **코드에서 읽었다**)

```
PLAIN_HTML  `brandFromHtml`(product-url-facts.ts:244) 순서대로
  ① meta og:brand  ② meta product:brand  ③ JSON-LD "brand".name
  ④ og:title → **등록부 alias**(`lookupBrandByAliasInTitle` · WU-151)  ⑤ microdata → null
SHOPIFY     `productFactsFromShopifyProduct`(seller-facts.ts:190)
  ① `brandFromTitleByClause(title ∩ vendor)` ② 검증된 vendor ③ `OFFICIAL_STORE_BRANDS` → null
```

### 🔴🔴 Step 1 — `BRAND_UNCONFIRMED` 5건이 **전부 `BRAND_MISSING`** 이고 **절반이 원상품 공백**

| 건 | host | 비어 있는 쪽 | 근거 |
|---|---|---|---|
| C27 | beaumonde.co.kr | 후보 | title 에 「보보쇼즈」가 **있다** |
| C11 | bobochoses.co.jp | 후보 | title 에 브랜드가 없다 |
| C37 | bobochoses.co.jp | 후보 | C11 과 같은 상품 |
| C48 | bobochoses.com | 🔴 **원상품** | 후보엔 "Bobo Choses" 있다 |
| C14 | kihanan.com | 🔴 **원상품** | 후보엔 "BOBOCHOSES ボボショーズ" 있다 |

🔴 「후보 공급 문제」로 적을 수 없다 — **2/5 가 원상품 공백** 이고 그것을 메우는 것은
WU-080 이 **악화로 측정해 REJECT** 했다(SAME 4 더 막힘 · DIFFERENT 2 열림).

### 🔴🔴🔴 Step 4 결정적 측정 — brand 를 **채워도 SAME 이 안 된다**

등록부에 「보보쇼즈」 alias 가 **이미 있다**(`brand-alias.ts:42`) ⟹ counterfactual A 가 C27 을 채웠다.

```
전  PRESUMED_SAME   blockers [BRAND_UNCONFIRMED]   conflicts []
후  PRESUMED_SAME   blockers []                    conflicts []   ← 🔴 **blocker 가 전부 사라졌다**
```

⟹ 🔴🔴 **남은 관문은 blocker 가 아니라 «축 수»** 다(`corePoints >= SAME_MIN_AXES`).
🟢 SPRINT-07 의 「(blocker 0) **3**」과 **같은 모양** 이다.
🔴 축 수를 올리는 것은 **threshold 변경** 이고 **CPO 금지** 다.

### 결정 매트릭스 (baseline SAME 5/17 · FP 2/10)

| BRAND source | 발화 | SAME 회복 | 🔴 DIFF→SAME | SAME 손실 | Production |
|---|---:|---:|---:|---:|---|
| 현재 baseline | 0 | 5/17 | +0 | 0 | — |
| A 등록부 alias → 후보 title | **1** | **+0** | **+0** | 0 | 🔴 **효과 0** |
| B 원상품 brand 투사 | — | 금지 | — | — | 🔴 WU-080 REJECT |
| C domain → brand | — | 금지 | — | — | 🔴 계약이 2 FAIL 로 잠근다 |
| D seller/store name 승격 | — | 금지 | — | — | 🔴 CPO 명시 금지 |

⟹ 🔴🔴 **production 후보가 «없다». 구현 0 · STOP.**

### 🟡 Step 3 — seller/store 오염 의심 **7/33** 인데 **전부 공식몰** 이다

```
bobochoses.com ×3 · main-story.com ×2 · kids21.com ×2
🔴 그 호스트에서는 **호스트 라벨 == 브랜드가 정답** 이다(WU-076 이 같은 것을 기록했다)
⟹ 🟢 **진짜 오염은 0** 이고 내 술어가 **공식몰을 오탐** 한다
🔴 알려진 음역 사례(biskuit 「비스킷」)는 **이 분모에 0건** 이다(다른 GT)
🔴 「오염 7」은 **하한** 이다 — 음역/번역 상점명은 이 술어로 잡히지 않는다
```

### 최종 질문 5

```
1 원인?            🔴 **전부 BRAND_MISSING** · 2/5 는 **원상품** 공백
2 seller 오염?      🟢 **진짜 0**(의심 7 은 전부 공식몰 · 하한)
3 가장 안전한 source? 🟡 **A**(등록부 alias · 새 사전 0 · 누출 0) — 🔴 단 **효과 0**
4 그 source 의 누출?  🟢 **0건**(발화 1 · DIFF→SAME +0)
5 production 가치?   🔴 **없다** — brand 를 채워도 **축 수** 에서 막힌다
```

### 증거

```
회귀 696 files / **9,326 passed · 0 failed · 142 skipped** · typecheck **0** · build exit **0**
운영 변경 **0** · 네트워크 **0** · 작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음
CPO GO 기준 10 — ①~⑨ 전부 측정됨 · ⑩ **추천할 source 가 없다** ⟹ **STOP**
```

### 🔵 다음 좌표 — 데이터가 가리키는 곳이 **바뀌었다**

```
🔴 BRAND 는 **필요조건이지만 충분조건이 아니다** — 고쳐도 SAME 이 늘지 않는다
🟢 남은 병목은 **축 수** 이고, 그것을 늘리는 길은 **threshold 가 아니라 다른 Evidence 공급** 이다
🟡 SPRINT-07 공급률이 그 후보를 말한다 — FIT **7/33** · COLOR **15/33** · MATERIAL **16/33** ·
   CATEGORY **19/33**. 🔴 단 ablation 에서 CATEGORY 는 **효과 0** 이고 FIT 는 **막는 쪽** 이었다
🔴 **CTO 가 다음 범위를 고르지 않았다** — CPO 판정 사안이다
```

**STOP — CORE-SAME-SPRINT-08 BRAND Evidence Quality 측정 완료 / Production 적용 여부 CPO 판정 대기**

---

## 9-S. 🔴🔴 **CORE-SAME-SPRINT-09 — Universal Identity Evidence Chain**(측정 · 운영 **0**)

🔴 **운영 변경 0 · 네트워크 0.** threshold · `SAME_MIN_AXES` · `NO_TITLE_OVERLAP` ·
MODEL_CODE conflict · BRAND policy · 새 axis — **전부 변경 0**.

### 🔴🔴 STEP 1 — 현재 구조는 **「계층」이 아니라 「점수 누적」** 이다

```
① conflicts > 0 → **CONFLICT**(점수를 보기 «전» early return · axes 계산 0)
② blockers 0 ∧ brandOk ∧ **corePoints ≥ SAME_MIN_AXES** → SAME
③ totalPoints ≥ PRESUMED_SAME_MIN_AXES → PRESUMED_SAME  ④ ≥1 SIMILAR  ⑤ UNKNOWN
🔴 `cross-seller.ts:1197` 주석 — 「품번이 일치해도 여기를 지나간다. **예외가 없다**」
```
🟢 **CPO 가 지적한 긴장이 코드로 확인됐다.**

### 🔴🔴🔴 그 예외는 **과거에 있었고 CEO 가 폐기했다** — MATCHING-3.1(CEO 지시 2026-09-14)

`cross-seller.ts:36` 원문:
> 「여기에는 원래 `if (identifierConfirmed) return "SAME"` 한 줄이 있었다 … 그 전제가
> 실측 데이터에서 깨진다. junioredition.com 은 서로 다른 두 상품에 **글자 하나까지 같은
> Product Code** 를 적는다」

```
Minnie Newborn Body / Onesie             둘 다 KS106168-P05261
Bubble Sweatshirt Grey/Graystone/Conker  둘 다 **AW26MS185**
Giulia Flower Sandals 3색                전부 01325
🔴 세 세트 모두 **같은 브랜드 안** 이다 ⟹ **BRAND 를 더해도 그 반례는 막히지 않는다**
```

### 🔴🔴🔴 STEP 2 — 그 반례가 **현재 GT 안에 그대로** 있다

| 건 | brand | code | human | 현재 verdict | 막는 것 |
|---|---|---|---|---|---|
| C19 | Main Story ↔ Main Story | AW26MS185 ↔ 동일 | **DIFFERENT** | PRESUMED_SAME | `SAME_SELLER_DISTINCT_LISTING` |
| C20 | 동일 | 동일 | **DIFFERENT** | PRESUMED_SAME | `COLOR_VARIANT` + 위 |

```
BRAND 호환 ∧ MODEL_CODE exact 인 쌍 = **2/33** 이고 **둘 다 human DIFFERENT** 다
⟹ 🔴🔴 CPO 규칙을 적용하면 **False SAME +2** · 회복되는 human SAME **0**
🟢 현재 그 둘을 막는 것은 **SAME_SELLER_DISTINCT_LISTING**(MATCHING-3.1 이 같이 만든 보호)
```

### 🟢 STEP 3 — Evidence Chain 단계별 (human SAME 17 의 **실제 분포**)

| 단계 | 쌍 | 현재 SAME | human 분포 |
|---|---:|---:|---|
| ③ BRAND만(code 없음) | 13 | 7 | SAME **9** · DIFF 3 · UNC 1 |
| ⑤ 둘 다 없음 | 11 | 0 | SAME 2 · DIFF 4 · UNC 5 |
| ⑥ CODE conflict | 4 | 0 | SAME **3** · DIFF 1 |
| ④ CODE만(brand 없음) | 3 | 0 | SAME **3** |
| ①② BRAND+CODE exact | 2 | 0 | **DIFF 2** |

🔴🔴 **CPO 가 「100% SAME」이라 한 칸에 human SAME 이 «0건» 이다.**
human SAME 17 은 ③(9) · ⑥(3) · ④(3) · ⑤(2) 에 흩어져 있다.

🟡 그래서 체인에서 **실제로 가치가 있는 지점은 ①② 가 아니다** — **④(brand 공백 3건 전부
human SAME)** 와 **⑥(품번 충돌이 human SAME 3건을 막는다)** 다.
🔴 단 ④는 SPRINT-08 이 측정한 자리(원상품 brand 공백 = **WU-080 REJECT**) · ⑥은 **CPO 금지**
(conflict 완화) ⟹ **CTO 가 열지 않았다**.

### 알려진 사례 추적

```
biskuit · luxboy   🔴 **이 GT 에 없다**(측정불가)
donokids   C22  DIFF · SIMILAR        · BRAND_UNCONFIRMED
beaumonde  C27  SAME · PRESUMED_SAME  · BRAND_UNCONFIRMED  ← SPRINT-08 의 그 건
main-story C42  SAME · **SAME** 🟢    / C25 DIFF · PRESUMED_SAME · COLOR_VARIANT
junioredition S1-5  DIFF · **CONFLICT** 🟢(품번 충돌이 올바르게 막았다)
```

### 🔴 분모 주의 · 하니스 결함

```
🔴 이 GT 는 품번이 **9/33** 뿐이라 「강한 증거」 쌍이 **2건** 밖에 없다 ⟹
   그 2건으로 **전수 위험도를 일반화하지 않는다**
🔴 하니스 — 템플릿 리터럴에 **백틱을 중첩** 해 transform 실패(이 트랙의 그 함정) · 🟢 고쳤다
🟢 회귀 697 files / **9,329 passed · 0 failed · 142 skipped** · typecheck 0 · build exit 0
작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음
```

### 🟡 CPO 판정 대기 — 이번에 올리는 것은 **정책 충돌** 하나다

```
🔴 「BRAND + MODEL_CODE exact ⟹ SAME」은 **신규 정책이 아니라 CEO 가 폐기한 규칙의 복구** 다.
   그 복구는 이 GT 에서 **False SAME +2**(C19 · C20)를 만들고 **SAME 회복은 0** 이다.
🟡 그러므로 CPO 가 고를 것은 둘 중 하나다 —
   ⒜ 그 규칙을 **「같은 판매처가 아닐 때만」** 으로 좁힌다(C19/C20 은 **같은 판매처** 다)
      🔴 그러면 이 GT 에서 발화 분모가 **0** 이 되어 **효과도 위험도 측정불가** 가 된다
   ⒝ 규칙을 **복구하지 않고** 현재 점수 누적 구조를 유지한다(= MATCHING-3.1 유지)
🔴 **CTO 가 고르지 않았다.** 그리고 어느 쪽도 **CEO 지시를 되돌리는 판단** 이라 CPO→CEO 사안이다
```

**STOP — CORE-SAME-SPRINT-09 Identity Evidence Chain 측정 완료 / Evidence hierarchy ↔ MATCHING-3.1 충돌 CPO 판정 대기**

---

## 9-T. 🟢 **CORE-SAME-SPRINT-10 — Description Evidence Chain**(측정 · 운영 **0**)

🔴 **운영 변경 0.** `identifierConfirmed → SAME` 복구 ❌ · `SAME_MIN_AXES` ❌ ·
`NO_TITLE_OVERLAP` ❌ · MODEL_CODE conflict ❌ · seller name → brand ❌ ·
COLOR/MATERIAL 축 승격 ❌ · IMAGE scoring ❌ · 🔴 **MATCHING-3.1 유지**(SPRINT-09 판정).

### 🔴🔴 라이브 재수집이 **필수**였다

```
저장 facts 의 `description` = **0/33**(SPRINT-03 이전 스냅샷) ⟹ 그 분모로 재면
**언제나 0** 이고 그것은 제품 사실이 아니다.
🟢 운영 `factsFromProductUrl` 로 다시 수집했다(CPO 「operating path 에서 다시 확인」).
```

### 공급 분해 — GT 33 · 라이브 facts **26** · 🔴 제외 7(분모 밖)

| 항목 | 값 |
|---|---:|
| description 존재 | **22/26 (84.6%)** |
| 그중 MODEL_CODE 단일 존재 | **5/22 (22.7%)** |
| 그중 BRAND 존재(등록부 alias) | **0/22 (0.0%)** 🔴 발화 0 ⟹ **측정불가** |
| 둘 다 존재 | 0/22 |

### 🟢 실제 recovery(**운영 경로** · 추정 아님) — MODEL_CODE **5/26**

```
C50  tinyapple      B126AC151  [human DIFFERENT]
C05  tinyapple      B226AC009  [human SAME]
C06  global.trenbe  B226AC009  [human DIFFERENT]  ← §12 가 적은 **현행 False EXACT** 그 건
S1-5 junioredition  B226AC141  [human DIFFERENT]
S1-6 tinyapple      B226AC141  [human DIFFERENT]
```

### 🟢🟢 Identity 효과 — **Precision > Recall 전략과 정확히 일치**

| 단계 | SAME 회복 | 🔴 DIFF→SAME | SAME 손실 | conflict |
|---|---:|---:|---:|---:|
| BEFORE (description 없음) | 5/16 | +0 | 0 | 2 |
| **AFTER-① code recovery(운영)** | 5/16 (+0) | **-1** | **0** | **5** |
| AFTER-② + brand recovery(CF) | 5/16 (+0) | -1 (①대비 0) | 0 | 5 |

🟢 **SAME 을 늘리지 않고 DIFFERENT 누출을 1건 «더 막는다»** · SAME 손실 **0**.
🟢 conflict **2 → 5**(+3)은 **보호가 강해지는 방향** 이다(SPRINT-02/06 과 같은 모양).

### 🔴 BRAND recovery 는 **측정불가**

```
등록부 alias(브랜드당 1개 · 「보보쇼즈」)가 description 에 **한 번도 걸리지 않았다**(0/22)
🔴 「효과 0」이 아니라 **발화 0** 이다 ⟹ 「description 에서 brand 를 찾으면 된다/안 된다」를
   **둘 다 적지 않는다**. 🔴 사전 확대는 CPO 금지이므로 **열지 않았다**.
```

### 증거

```
🔴 typecheck 가 하니스를 잡았다 — `lookupBrandByAliasInTitle` 은 `string | undefined` 다
   (`?? null` 누락 · baseline 0 과 비교해 포착) · 🟢 고쳤다
🟢 회귀 697 files / **9,329 passed · 0 failed · 143 skipped** · typecheck **0** · build exit **0**
HTTP 33 회(read-only) · 운영 변경 **0** · 작업트리 clean · origin/main **0 / 0** · Deploy 없음
```

### 🟡 CPO 판정 대기

```
🟢 **이미 배포된 description → MODEL_CODE recovery 의 가치가 «운영 경로에서» 확인됐다** —
   SPRINT-06 이 「효과 0」이라 적은 것은 **PLAIN_HTML 3건** 기준이었고, 이번 분모
   (Shopify 포함 26)에서는 **DIFFERENT 보호 -1 · conflict +3** 이 측정됐다
🔴 **SAME 회복은 여전히 0** 이다 ⟹ description 은 **recall 레버가 아니라 precision 레버** 다
🟡 그러므로 다음 선택지 — ⒜ Evidence Chain 을 여기서 닫고 **Comparability(A/B)** 로 간다
   ⒝ BRAND recovery 를 재려면 **alias 등록부 확대**가 필요하고 그것은 **CPO 금지 해제** 사안이다
🔴 **CTO 가 고르지 않았다.**
```

**STOP — CORE-SAME-SPRINT-10 Description Evidence Chain 측정 완료 / 다음 범위 CPO 판정 대기**

---

## 9-U. 🔴🔴 **CORE-MI-COMP-01 — Identity → Comparability 분리 실측**(운영 **0**)

🔴 **운영 변경 0 · 새 enum 0 · 가격 계산식 0.** threshold ❌ · BRAND+CODE shortcut ❌ ·
MODEL_CODE conflict ❌ · `NO_TITLE_OVERLAP` ❌ · alias 확대 ❌ · COLOR/MATERIAL 축 ❌ ·
IMAGE scoring ❌ · A/B 통합 ❌ · 🔴 **MATCHING-3.1 유지**.

### 🔴🔴🔴 먼저 — `PRICE_COMPARABLE` 은 운영 코드에 **없다**

```
전수 grep — 나오는 두 곳은 naver `registered-change.ts` 와 내 SPRINT-01 «하니스» 다
🟢 Comparability 의 **운영 owner 는 `DomesticPriceTier`** 이고 그 파일 주석(:59-62)이
   의미를 **직접** 말한다:
     EXACT      「가격비교 허용」     ⟹ COMPARABLE
     COMPARISON 「제한적 가격 참고」   ⟹ COMPARABLE(제한적)
     REFERENCE  「경쟁상품 참고」     ⟹ UNDETERMINED(재조회엔 남는다 · :74)
     EXCLUDED   「가격비교 제외」     ⟹ NOT_COMPARABLE
🔴 그래서 **새 enum 을 만들지 않고** 그 축을 읽었다
```

### 8칸 표 (라이브 **26** · 🔴 제외 7 · 운영 lineage 그대로)

| Identity | Comparability | 후보 | 국내자격 | 국내 KRW | human 분포 |
|---|---|---:|---:|---:|---|
| SAME | COMPARABLE | 6 | 0 | — | SAME 5 · **DIFFERENT 1** |
| DIFFERENT | NOT_COMPARABLE | 5 | 0 | — | DIFFERENT 3 · SAME 2 |
| UNDETERMINED | COMPARABLE | 11 | **1** | **83,600** | SAME 7 · **DIFFERENT 4** |
| UNDETERMINED | NOT_COMPARABLE | 4 | 0 | — | DIFFERENT 2 · SAME 2 |

🔴 빈 칸 넷(`SAME∧NOT_COMPARABLE` · `SAME∧UND` · `DIFFERENT∧COMPARABLE` · `UND∧UND`)은
**구조적으로 비어 있다** — 아래가 그 이유다.

### 🔴🔴🔴 Q1 — 「SAME 이면 비교 가능한가」는 **질문이 성립하지 않는다**

```
system SAME **6/6 전부 COMPARABLE** 이고 그것은 우연이 아니다 —
`priceTierFromLink` 는 `matchTruth` 의 **1:1 함수** 이고 `matchTruth` 는 `verdict` 에서 파생된다
⟹ 🔴🔴 **Comparability 가 Identity 의 «파생값» 이고 독립 축이 아니다**
⟹ 🔴 「세트 ↔ 단품」·「동일 모델 다른 구성」을 가를 **술어가 코드에 없다**(8축에 0)
```

### 🟢 Q2 — 운영은 DIFFERENT 를 가격 축에 **넣지 않는다**

```
system DIFFERENT ∧ COMPARABLE = **0** · 🟢 **human DIFFERENT ∧ 국내 가격 자격 = 0**
```

### 🔴🔴 Q3 — UNDETERMINED 15 중 **11 이 COMPARABLE** 이다

```
그중 **human DIFFERENT 4건** 이 들어 있다 ⟹ WU-123/125 가 지적한 **그 모양** 이다
  (`PRESUMED_SAME` → matchTruth `TEXT_CONFIRMED` → tier **COMPARISON**)
🔴 **CTO 가 승격하지 않았다** — 「현재 운영이 그렇게 한다」는 **관측** 이다
```

### 🔴🔴 국내 가격 형성대는 이 분모에서 **만들어지지 않는다**

```
국내 자격 **1/26**(KRW 83,600) ⟹ `buildPriceGuide` 에서 **SINGLE** 이고
「가격대」가 아니다(WU-139 계약) ⟹ 🔴 sellability · 권장 판매가격까지는 **연결 측정 불가**
```

### 🔴 측정불가 · 하니스 결함

```
🔴 세트/구성 축 — `bornyesterdaykids` 행이 이 GT 에 **0건** 이고 운영에 그 술어가 **없다**
🔴 하니스 둘 — ⒜ `classifyCandidateMarket` owner 를 crawler 로 추측(**실제 apps/admin**)
   ⒝ 입력 모양을 `price` 로 추측(**실제 `currency`·`isRegisteredDomesticShop`·`marketEvidence`**)
   🟢 둘 다 타입에서 읽어 고쳤다. 🔴 `isRegisteredDomesticShop` 은 **false** —
      등록부를 못 읽는 하니스에서 true 를 넣으면 **KR 을 «만들어» 측정이 거짓이 된다**
🟢 회귀 697 files / **9,329 passed · 0 failed · 144 skipped** · typecheck 0 · build exit 0
작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음
```

### 🟡 CPO 판정 대기 — 이번에 올리는 것은 **구조 사실** 하나다

```
🔴 **A/B 를 분리하려면 «새 축» 이 필요하다** — 현재 `priceTier` 는 Identity 의 파생이라
   그 안에서 「동일상품이지만 가격 비교 부적합」을 **표현할 자리가 없다**
🟡 선택지 — ⒜ Comparability 를 **별도 필드로 신설**(세트/구성/옵션 축이 필요하고 그것은
   **새 Evidence** 다) ⒝ 현재 구조를 유지하고 **UNDETERMINED∧COMPARABLE 11건** 을 먼저 좁힌다
   (그 11 안에 human DIFFERENT 4 가 있다 · WU-123/125 의 최소안이 그 자리다)
🔴 **CTO 가 고르지 않았다.** ⒝ 는 **가격 집계 변경** 이라 §00-B 보류에 걸린다
```

**STOP — CORE-MI-COMP-01 Comparability 측정 완료 / CPO 판정 대기**

---

## 9-V. 🟡 **CORE-DESC-REVIEW — 상세설명 증거 조서**(CEO 확인 대기 · 운영 **0**)

🔴🔴 **Comparability 구현을 «멈췄다»**(CPO 정정) — 「데이터에 맞춰 전략을 바꾸는 게 아니라
**CEO 가 실제 상품에서 확인한 Evidence 를 기준으로** 데이터를 제대로 추출하게 만든다」.
🔴 운영 변경 **0** · 판정 **0** · 추출기 수정 **0** · 새 축 **0**.

### 🟡🟡 CEO Action — **딱 1회**

```
https://claude.ai/code/artifact/c25d189e-ab42-42ba-8040-655e49b7dd7c
(사본: docs/core-desc-evidence-review.html · 자립형 60KB)
대상 **11건** — C27 · C05 · C06 · C19 · C20 · C50 · S1-5 · S1-6 · C22 · C42 · C25
```

사건마다 **상세설명 전문이 원상품 ↔ 후보 나란히** 있고, 묻는 것은 여섯이다:

```
① 브랜드 ② 품번 ③ 상품 형태 ④ 색상·소재 ⑤ 세트/구성 을 **상세설명만으로** 알 수 있는가
🔴 ⑥ **동일상품이라고 판단되는 «결정적 문구» 가 어디에 있는가**(그 문장을 알려 주십시오)
```

### 🔴🔴 화면에 «한계» 를 먼저 적었다 — 이것이 이 작업의 핵심이다

```
⒜ **현재 BRAND 추출기는 상세설명을 읽지 않는다**(SPRINT-08 코드 추적) ⟹
   SPRINT-10 의 「설명에서 브랜드 0/22」는 **효과 0 이 아니라 읽는 경로가 없다는 뜻** 이다
⒝ **형태·색상·소재·세트 구성도 상세설명에서 추출하는 경로가 0** 이다 ⟹
   빈 칸을 「그 상품에 없다」로 읽지 않는다
⒞ 🔴 CPO 가 지목한 **biskuit · luxboy · bornyesterdaykids 는 이 묶음에 없다**
   (SPRINT-09 실측) — 화면에 **명시** 했다. 「없는 것」을 조용히 빼면 분모를 잘못 읽는다
```

### 증거

```
🟢 후보 상세설명 공급 **10/11** · 원상품 **11/11** · 빈 칸 1(그 1칸도 「못 읽었다」로 표시)
🔴 **CTO 는 판정을 한 칸도 채우지 않았다** — 계약으로 단언(`judgedByCto`/`"ceo":` 부재)
🟢 라이브 재수집(HTTP 15) · 실패 시 저장 스냅샷으로 내려가고 **어느 쪽인지 카드에 적는다**
🟢 번호 ①→⑥ 은 **CPO 가 고정한 Evidence 사슬** 이고 후보 쪽 빈 행은 **줄을 그어** 표시한다
   ⟹ 사슬이 어디서 끊기는지 한눈에 보인다(11/11 사건에서 발화 · 실측)
🟢 회귀 697 files / **9,329 passed · 0 failed · 145 skipped** · typecheck 0
작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음(운영 코드 0)
```

### 🔵 다음 — **CEO 답을 받은 뒤에** 설계한다

```
🟡 CEO 가 「상세설명에 브랜드·품번·특징이 다 있다」고 하면 ⟹
   **Description Parser → Structured Evidence → 기존 Identity** 를 만든다
   🔴 새 DESCRIPTION 축을 더하는 것이 **아니다** — 설명문을 **기존 칸으로 분해 공급** 한다
🔴 **CTO 가 먼저 시작하지 않는다.** 그리고 Comparability 는 그 뒤다
```

### 🟢🟢 **입력 보강**(CEO 지적 반영 · 운영 0)

🔴🔴 1차 조서는 **질문만 있고 답할 자리가 없었다** — CEO 지적이 맞았다. 붙인 것:

```
① 사건마다 선택 입력 **18개** — 다섯 문항 × 예/아니오/모름 **+ 최종 판정**
② 🔴 **⑥ 결정적 문구는 «자유 입력»** — 선택지로 대신할 수 없는 질문이다
③ 🟢🟢 **「선택한 문장 담기」** — 상세설명에서 **드래그한 문장을 그대로** 담는다
   🔴 **그 사건 카드 «안» 에서 고른 것만** 받는다(다른 사건 문장이 섞이면 증거 오염)
④ **적는 즉시 저장** · 다시 열면 복원 ⟹ 11건을 한 번에 안 보셔도 된다
⑤ 하단 고정 바 — 진행 수 + **「답변 복사」**(JSON)
   🔴 자동 복사가 막히면 **블록을 띄워 선택해 둔다**(권한/CSP 로 답이 갇히지 않게)
```

🔴 **localStorage 근거** — 이것은 **검증용 artifact** 다. §12 금지 계약은 운영 패널
(`DomesticPriceIntelligencePanel` 의 transient 참고가격)에 대한 것이고 이 화면이 아니다.
🟢 그 칸은 **여기서 한 글자도 읽지 않는다**.

```
🟢 입력 계약 **7건** — 라디오 **198**(=11×18) · textarea **11** · 「문장 담기」 **11** ·
   저장/복사/진행/대체경로 존재 · 사건 식별자가 입력 이름에 들어간다
🟢 음성대조 — D1(자유 입력 제거) **1 FAIL** · D3(문장 담기 제거) **1 FAIL** → **바이트 복구**
🔴 D2(저장 제거)는 **치환이 적용되지 않아 미검증** 이다 — 그 회차의 FAIL 을
   **계약 발화로 세지 않는다**(적용 확인 없는 변이는 증거가 아니다)
🔴 또 **백틱 중첩으로 transform 이 깨졌다 — 이 트랙 세 번째** ·
   🟢 script 블록에 「backtick 쓰지 않는다」를 주석으로 박았다
```

**STOP — CORE-DESC-REVIEW 조서 게시 + 입력 보강 완료 / CEO 답변 1회 대기**

---

## 9-W. 🟢🟢 **CEO 조서 11/11 수신 · GT 고정**(2026-10-27 · 운영 **0**)

🔴 fixture `fixtures/core-desc-review-ceo-gt.json` — **CEO 답을 그대로** 담았다
(CTO 가 해석해 고치지 않았고 **미응답도 미응답으로** 남겼다 · 키는 **사건 id**).

### 🔴🔴🔴 CPO 가 Sprint 를 쓰기 **전**에 알아야 할 정정 하나 — **C06 이 뒤집혔다**

```
C06(global.trenbe.com)  기존 GT **DIFFERENT** → 이번 조서 **SAME**
🔴 §12 는 그 건을 「현행 **False EXACT** 1건 · precision 11/12」로 적고 WU-060 이
   원인까지 확정했다 ⟹ 🔴 **그 「False EXACT」는 사실이 아니다**
🟢 운영 판정이 **SAME** 이고 CEO 도 SAME 이므로 **그 판정이 옳았다**
⟹ 🔴🔴 **FP 2 → 1 · SAME 회복 5/17 → 6/18**(운영 판정 불변 · 라벨만 반영)
   **SPRINT-07 · 09 · 10 이 쓴 FP 분모 2 가 1 로 바뀐다** — 낡은 분모로 설계하면 틀린다
🟢 C06 의 품번은 **unavailable** ⟹ **품번 없이 올바른 SAME** 이 실증됐다
🟢 나머지 10건은 기존 GT 와 **전부 일치**(뒤집힘 1건뿐)
```

### 🔴🔴 핵심 — 상세설명 Evidence 가 **충분해도** DIFFERENT 가 나온다

브랜드·품번·형태·색상소재를 **전부** 얻은 사건 **8건** 중 CEO 판정 **DIFFERENT 6건**:

| 건 | CEO 가 적은 이유 |
|---|---|
| C50 | 「전혀 다른 제품이지만 상세설명에 정보가 다 있다」 |
| C19 · C20 | 「품번이 동일하나 다른 제품 / 컬러가 다르다 — **이미지 확인** 해야 한다」 |
| C25 | 「동일제품 그러나 컬러가 다름」 |
| S1-5 · S1-6 | 「동일 디자인이나 **긴팔 ↔ 반팔**」 |

⟹ 🔴 **「DESCRIPTION 점수 하나를 SAME 에 더하는」 설계는 성립하지 않는다**(계약으로 단언).

### 🟢 그 밖에 확정된 것 셋

```
🟢 **품번은 필수조건이 아니다** — 설명에서 품번을 못 얻었는데 SAME 인 사건 **2건**(C27 · C42)
🔴 **CEO 가 「이미지 확인 필요」라 직접 적은 사건 3건** — C22 · C19 · C20
   ⟹ 🟢 「IMAGE 는 마지막 검증층」이 **육안으로도 확인됐다**. 그 3건이 **다음 단계의 분모** 다
🔴 **C27 은 상세설명이 아니라 «상품명» 에 브랜드·품번이 있었다**(설명 기준 둘 다 no)
   ⟹ 🔴 Evidence source 는 **TITLE 과 DESCRIPTION 을 따로** 봐야 한다
🔴 미응답 **1칸** — `S1-5.set`. 「아니오」로 바꾸지 않았다
```

### 🟢🟢 내가 전에 만든 계약이 이 fixture 추가를 **잡았다**

```
`core-same06` 의 「fixture 를 전수 훑고 **미분류가 있으면 FAIL**」이 발화했다.
🟢 조용히 빼지 않고 **등록 + 한계 명시** 했다 — 이 조서는 **URL 키가 없어**
   그 URL 단위 검색의 분모에 **들어갈 수 없다**(키가 사건 id 다).
```

### 증거

```
🟢 계약 **4**(고정 · 대조 · 재계산 · 핵심) · 회귀 698 files / **9,333 passed · 0 failed** ·
   typecheck **0** · 운영 변경 **0** · 작업트리 clean · origin/main **0 / 0**
```

### 🔵 다음 — **CPO 가 Sprint 를 쓴다**(CTO 선제 구현 **0**)

```
🟡 CPO 가 닫은 GO 넷 — ① 상세설명은 충분한 Evidence source ② 구조화 추출 ③ BRAND+CODE 는
   단독 결정자가 아니다 ④ 텍스트가 충돌하면 **IMAGE 가 마지막 검증층**
🔴 그리고 CPO 가 명시했다 — 「CTO 에 새 구현을 던지기보다 **전체 구현 Sprint 를 한 번에 작성**」
   ⟹ 🔴 **CTO 는 시작하지 않는다.** 이번 회차에 한 것은 **GT 고정과 분모 정정** 뿐이다
🔴 그 Sprint 는 **FP 1**(2 가 아니다)을 기준선으로 써야 한다
```

**STOP — CEO 조서 11/11 고정 완료 / `DESCRIPTION → Structured Evidence` 구현 Sprint CPO 작성 대기**

---

## 9-X. 🔴🔴 **기준선 정정을 «코드에» 반영**(2026-10-27 · 운영 변경 **0**)

🔴 `CORE-DESC-EVIDENCE-01` 의 **구현 전 선행 작업** 이다. 🔴 운영 변경 **0** · matcher **0** ·
threshold **0**. 바뀐 것은 **GT 라벨 한 건과 그 기준선** 이다.

### 🟢 C06 재라벨을 코드에 반영 — `core-same05-gt.ts` 의 `CEO_RELABEL`

```
🔴 **원본 fixture 를 고치지 않았다**(`wu-059-gt-facts.json` 은 역사 기록 · CPO: 「이전
   Sprint 의 FP 2 는 **역사적 측정값으로만** 취급」)
🟢 나중 라벨을 **위에 얹고** 출처를 `src` 에 잇는다(`wu-059+desc-review`) —
   어느 조서가 덮었는지 **추적 가능** 하다
```

### 🔴🔴🔴 **CPO 기준선 숫자 둘이 틀렸고 실측으로 정정했다**

| | CPO 가 적은 값 | 🟢 실측 |
|---|---:|---:|
| GT 총 | 33 | 33 ✅ |
| Human SAME | 18 | 18 ✅ |
| **Human DIFFERENT** | 10 | **9** 🔴 정정 |
| **Human UNCERTAIN** | 5 | **6** 🔴 정정 |
| FP | 1 | 1 ✅ |
| SAME 회복 | — | **6/18** |

🔴 산술이 그렇다 — C06 이 DIFFERENT → SAME 이므로 **DIFFERENT 가 1 줄고 UNCERTAIN 은
변하지 않는다**. **18 + 9 + 6 = 33**.
🟢 `SAME05_BASELINE` 상수를 신설했다 — 하니스가 각자 리터럴로 적으면 기준선이 바뀔 때
**조용히 낡는다**(이번에 실제로 8개 파일이 그랬다).

### 🟢🟢 낡은 기준선을 쓰던 곳 **전수** 가 FAIL 로 드러났다 — 8 파일 / 12 단언

```
core-same05-gt-baseline · core-same05-counterfactual · core-same07-criteria-survey ·
core-sprint02-step456-matrix · core-sprint07-evidence-utility · core-sprint08-brand-evidence ·
core-sprint02-brandname-separability · core-desc-review-gt
🟢 **의도된 발화** 이고 숨기지 않고 전부 갱신했다
```

### 🔴🔴 CPO 의 SPRINT-02 전제도 바뀌었다

```
「Brand + 제품명 12건 = SAME **9** / DIFFERENT **3**」  →  **SAME 10 / DIFFERENT 2**
   (C06 이 그 집합에 있었다)
그 집합의 누출도 **C06+S1-6 둘 → S1-6 하나** 다(baseline FP 1 과 일치)
⟹ 🔴 **「C06 이 FP 다」를 쓰는 서술은 전부 낡았다**
```

🟢 `core-desc-review-gt` 의 두 단언은 **방향을 뒤집어** 갱신했다 — 「뒤집힘이 있다」에서
**「이제 뒤집힘이 0 이다(= 정정이 반영됐다)」** 로. 🔴 그 단언이 깨지면 **GT 소스와 조서가
어긋난 것** 이다(둘 중 하나가 낡았다).

### 증거

```
🟢 회귀 698 files / **9,333 passed · 0 failed · 145 skipped** · typecheck **0** · build exit **0**
운영 변경 **0** · 작업트리 clean · origin/main **0 / 0** · 🔴 Deploy 없음
```

### 🔵 다음 — `CORE-DESC-EVIDENCE-01` **구현**(기준선이 이제 코드에 있다)

```
🟡 CPO 가 §6 에 범위를, §7 에 성공기준 10개를 이미 고정했다 ⟹ **조사 없이 구현부터** 간다
🔴 기준선은 **GT 33 / SAME 18 / DIFFERENT 9 / UNCERTAIN 6 / FP 1 / SAME 회복 6/18**
🔴 이미지 검증 분모는 **C22 · C19 · C20 = 3건**(CEO 가 직접 「이미지 확인 필요」라 적었다)
🔴 guardrail — **Evidence 가 늘었다는 이유만으로 SAME 이 늘어나는 것을 성공으로 보지 않는다**
🔴 §4-C 용량 판단 — 이 Sprint 는 `ProductFacts` provenance 계약 + 추출기 6 + matcher 연결 +
   계약/음성대조/회귀 다. **한 세션에 끝까지 가지 못하면** 안전 종료 지점까지 가고 clean handoff
```

**STOP — 기준선 정정 완료 / `CORE-DESC-EVIDENCE-01` 구현 착수 가능**

---

## 9-Y. 🔵🔵🔵 **`CORE-DESC-EVIDENCE-01` 착수점 — 조사하지 말고 «구현부터» 간다**

🔴🔴 **다음 세션은 이 절만 읽고 바로 코드를 쓴다.** 조사·설계는 **끝났다**(§9-S ~ §9-X).
🔴 §4-C — 이 Sprint 는 **한 덩어리** 다: 계약 → 추출기 → provenance → matcher 연결 →
변이 → 회귀 → 보고 **1회**. **중간 보고 금지.**

### 전략 좌표 — 이 Sprint 가 **어디** 인가

```
SOURCE → **[ Evidence Layer ]** → Identity → Comparability → Domestic Price
       → Sellability → Price A/B → Registration
🔴 이번은 **Evidence Layer «만»** 이다. matcher 를 똑똑하게 만드는 Sprint 가 **아니다**.
```

### 🔴 절대 변경 금지 (CPO §2 전수)

```
Identity      SAME/DIFFERENT/UNDETERMINED 정책 · **MATCHING-3.1** · SAME threshold ·
              PRESUMED_SAME · MODEL_CODE conflict 보호 · `brand+modelCode → SAME` ·
              same-seller conditional shortcut · 기존 blocker 정책
Comparability `DomesticPriceTier` · EXACT/COMPARISON/REFERENCE/EXCLUDED ·
              `priceTierFromLink` · `matchTruth` · 국내 가격 집계 · `buildPriceGuide`
Price         Price A · Price B · 권장 판매가격 식 · 국내 참고가격 표시 정책
UI            seller UI · 가격 입력 · 등록 · 기존 운영 패널
Image         scoring · matcher · threshold · 자동판정 — **이번 Sprint 에 0**
```

### 🔴 기준선 — **코드에 있다**(`SAME05_BASELINE` · `core-same05-gt.ts`)

```
GT 33 · Human SAME **18** · DIFFERENT **9** · UNCERTAIN **6** · FP **1** · SAME 회복 **6/18**
🔴 과거의 `FP 2 / DIFFERENT 10 / UNCERTAIN 5` 는 **역사적 측정값** 이다 — 기준선이 아니다
🔴 하니스는 **그 상수를 import** 한다(리터럴로 적으면 조용히 낡는다 · 8파일 선례)
```

### 구현 순서 (그대로 따른다)

```
① `ProductFacts` 에 **provenance 를 담을 자리** — 🔴 optional 로(breaking change 0)
   목표 모양 — `{ value, source }` · source ∈ { TITLE, DESCRIPTION } · 확장 가능하게
   🔴 **기존 칸(brand/brandModelCode/…)의 타입을 바꾸지 않는다** — 옆에 둔다
② DESCRIPTION 추출기 — BRAND · MODEL_CODE · PRODUCT_NAME · FORM/CATEGORY · COLOR · MATERIAL
   🟢 **MODEL_CODE 는 `recoverModelCodeFromDetail` 을 그대로 재사용**(Contract A~G 유지)
   🟡 FIT · COMPOSITION · SET · OPTION/SKU 는 **추출 가능성만 측정** — matcher 축 승격 **0**
③ TITLE 추출기를 **별도 source 로** — 🔴 C27 이 그 이유다(설명엔 없고 **상품명에** 있었다)
④ matcher 연결은 **마지막에만** — 그리고 「Evidence 증가 ≠ SAME 증가」를 보고에 적는다
```

### 🔴 parser 가 읽어야 하는 실제 표현 (CEO 조서 원문에서 왔다)

```
BRAND        「Brand : BOBO CHOSES」 · 「Bobo Choses」 · 「브랜드 : 보보쇼즈」
MODEL_CODE   「B226AC009」 · 「26FW B226AC009」 · 「SKU : 26FW B226AC009」
PRODUCT_NAME 「Product Name : Bobo Choses Kids Hug Hairy Monster Long Sleeve T-Shirt」
FORM         「T-shirt」 · 「Long Sleeve T-Shirt」 · 「Sweatshirt」
COLOR        「Light Blue」 · 「Conker Stripe」
MATERIAL     「100% Organic Cotton」 · 「Cotton」
```

### 🔴🔴 반드시 보호할 CEO GT 반례 (fixture `core-desc-review-ceo-gt.json` 11건)

| 건 | 지켜야 하는 것 |
|---|---|
| **C06** | 품번 `unavailable` 인데 **SAME** — 품번 없이 올바른 SAME 이 가능하다 |
| **C27** | **TITLE** 에 브랜드·품번(설명엔 없다) → SAME — **source 분리의 이유** |
| **C42** | 품번 **없음** → SAME — 품번 필수화 **금지** |
| **C19 · C20 · C22** | 강한 text evidence 인데 **DIFFERENT** → **IMAGE 필요**(다음 Sprint 분모) |
| **C50** | BRAND+CODE+FORM+COLOR/MAT 전부 있는데 **DIFFERENT** — **score 기반 SAME 금지** |
| **C25** | 동일 디자인 · 컬러 차이 → DIFFERENT — Identity ↔ Comparability 혼합 금지 |
| **S1-5 · S1-6** | 동일 디자인 · **긴팔↔반팔** → DIFFERENT — 형태/구성 Evidence 의 근거 |

🔴 `S1-5.set` 은 **CEO 미응답** 이다 — `yes`/`no` 로 **채우지 않는다**(계약이 그것을 잠근다).

### 🔴 변이 M1~M6 (CPO §12 — 「잘못된 shortcut 을 넣으면 반드시 잡힌다」)

```
M1 DESCRIPTION 추출 배선 제거      → 관련 계약 FAIL
M2 TITLE source 제거               → **C27** 계약 FAIL
M3 설명문 MODEL_CODE recovery 제거 → description-code 계약 FAIL
M4 provenance 제거                 → source 계약 FAIL
M5 description score → SAME 삽입   → **금지 계약** FAIL
M6 brand+modelCode → SAME 삽입     → **C19/C20/C22/C50** 반례 계약 FAIL
🔴 변이는 **Edit 로** 적용하고 **`grep -c` 로 적용을 확인** 한다(이 트랙에서 네 번 틀렸다)
🔴 템플릿 리터럴 안에 **backtick 을 쓰지 않는다**(세 번 transform 이 깨졌다)
```

### 회귀 기준선

```
698 files / **9,333 passed** / 0 failed / 145 skipped · typecheck **0** · build **0**
🔴 파일 수·skip 수가 달라지면 **이유를 보고** 한다
```

### 🔴 STOP 조건 (하나라도 나오면 확장하지 말고 보고)

```
기존 field 의미 변경 필요 · MODEL_CODE shortcut 요구 · threshold 변경 필요 ·
MATCHING-3.1 수정 필요 · **C06 이 다시 DIFFERENT** · C19/C20/C22/C50 이 text 만으로 SAME ·
TITLE provenance 소실 · DESCRIPTION provenance 소실 · price/comparability 변경 필요 ·
IMAGE 구현 필요 · **테스트를 약화해야 통과**
```

### 🔴🔴 성공 정의 — **SAME 을 늘리는 것이 아니다**

> 상품 원문의 정보를 **TITLE 과 DESCRIPTION 에서 구조화 Evidence 로 보존** 하고,
> 그 **출처를 추적 가능** 하게 만들면서, 기존 Identity/Comparability/Price 전략을
> **한 글자도 훼손하지 않는 것**.

🔴 **Evidence 가 늘었다는 이유만으로 SAME 이 늘어나면 그것은 실패다.**

### 🔵 이 Sprint 뒤 — **IMAGE**(C22 · C19 · C20 3건으로만)

```
Text Evidence 충분 → Identity        Text Evidence 충돌/애매 → **IMAGE 검증**
🔴 이번 Sprint 에서 IMAGE 는 **구현하지 않는다**
```

**STOP — `CORE-DESC-EVIDENCE-01` 착수점 고정 완료 / 다음 세션이 조사 없이 구현 시작**

---

## 9-Z. 🟢🟢 **`CORE-DESC-EVIDENCE-01` — Evidence Layer 구현·배포 완료**(2026-10-27)

🔴🔴 **성공 정의를 먼저 적는다 — 「SAME 을 늘린 것」이 아니다.**
원문의 사실을 **TITLE / DESCRIPTION 두 출처로 갈라** 보존하고, 기존 Identity ·
Comparability · Price 를 **한 글자도 건드리지 않은 것** 이 성공이다.
🟢 **matcher verdict / tier 변화 = 0**(저장 GT 33 전수 계약 + 라이브 26건 실측).

```
① `ProductFacts.evidence?` **optional** 추가 — 기존 칸 타입/의미 변경 **0**(계약 P1~P4)
   `EvidenceItem { value, source }` · source ∈ { TITLE, DESCRIPTION } · 축마다 **배열**
   🔴 배열인 이유 — 같은 축을 두 원문이 말하면 하나만 남길 때 **출처가 사라진다**
② 추출기 `product-evidence.ts` — Identity 6축(BRAND · MODEL_CODE · PRODUCT_NAME ·
   FORM · COLOR · MATERIAL) + 🟡 **관측 전용 4축**(FIT · COMPOSITION · SET · OPTION_SKU)
   🟢 **기존 owner 재사용** — `extractDetailModelCodes` · `resolveGarmentForms` ·
      `parseMaterialComposition` · `extractColor*` · `extractFitPhrase` · 등록부 alias
   🔴 **새로 쓴 것은 「라벨이 붙은 값」 읽기뿐**(조서 원문 `Brand :` · `Color :` · `SKU :`)
③ 운영 배선 **2경로**(Shopify :338 · HTML :504) — `attachProductEvidence(recover…)`
   🔴 개수(=2)로 계약을 걸었다 — 한 경로만 배선하면 비-Shopify 에서 조용히 사라진다
```

### 🟢 라이브 coverage(운영 `factsFromProductUrl` · GT 33 → **facts 26** · 🔴 제외 7)

| 축 | 전체 | TITLE | DESCRIPTION | 🔴 DESCRIPTION 에서만 |
|---|---:|---:|---:|---|
| BRAND | 2/26 (7.7%) | 1 | 1 | **1** (C06) |
| MODEL_CODE | 9/26 (34.6%) | 3 | 7 | **6** |
| PRODUCT_NAME | 26/26 (100%) | 26 | 1 | 0 |
| FORM | 21/26 (80.8%) | 20 | 17 | **1** |
| COLOR | 15/26 (57.7%) | 4 | 14 | **11** |
| MATERIAL | 16/26 (61.5%) | **0** | 16 | **16** |

🟡 관측 전용 — FIT 8/26 · COMPOSITION 16/26 · SET **0/26** · OPTION_SKU 1/26.
🟢 `description` 존재 **22/26 (84.6%)** — SPRINT-10 과 **한 자리도 다르지 않다**(교차 확인).

```
🟢🟢 **두 출처를 가른 것이 값을 한다** — MATERIAL 은 TITLE 에서 **0/26** 이고 전부
   설명문에서만 나온다. COLOR 도 11건이 설명문 전용이다 ⟹ 출처를 뭉갰으면
   「상품명만으로 충분하다」는 **거짓 결론** 이 나왔을 자리다.
🟢 C27 이 운영 경로에서 **그대로 재현됐다** — `beaumonde.co.kr` · description **없음** ·
   BRAND:TITLE + MODEL_CODE:TITLE ⟹ 「설명엔 없고 상품명에 있다」가 **표현 가능해졌다**
🔴 BRAND 2/26 은 **등록부 alias 의 한계** 다 — 「보보쇼즈」는 걸리고 영문 「Bobo Choses」는
   alias 에 **없다**. 🔴 「description 에서 brand 를 못 읽는다」로 적지 않는다 —
   **사전 확대가 SPRINT-08 HOLD** 라 열지 않았다(발화 조건 미충족 · 측정불가)
🔴 C22 의 `#AW26MS185` 는 **승인 품번 패턴 밖** 이라 읽지 않았다(새 패턴 = CPO 판정)
```

### 🔴 변이 M1~M6 — 전부 FAIL → 바이트 복구(적용은 `grep -c` 로 확인)

```
M1 DESCRIPTION 추출 배선 제거      **5 FAIL**
M2 TITLE source 제거               **3 FAIL**
M3 설명문 MODEL_CODE recovery 제거 **1 FAIL**
M4 provenance 제거(출처 단일화)     **4 FAIL**
M5 description rich → SAME         🔴 **1차 0 FAIL** → 계약 보강 후 **1 FAIL**
M6 brand + modelCode → SAME        **2 FAIL** (C19 · C20)
```

🔴🔴 **M5 가 1차에 뚫렸고 그 이유를 적는다** — 내 계약 쌍이 **형태 충돌** 이라
`cross-seller.ts:895` 에서 **조기 반환** 됐고, 점수 자리에 넣은 shortcut 이 **실행조차
되지 않았다**. 🟢 「충돌이 없어 점수 로직까지 가는」 쌍(계약 7-b2)을 더해 잠갔다.
🔴 이 트랙이 네 번째 겪는 **「단언 좌표가 틀렸다」** 다.

🔴 **내가 틀린 것 하나 더** — 계약 8-b 를 「관측 전용 축 이름이 비교 모듈에 없다」로
썼다가 FAIL 했다. `FIT`·`COMPOSITION`·`SET` 은 **이 Sprint 이전부터** `cross-seller.ts`
에 있던 축 이름이다(실측 5·2·1) ⟹ 🟢 **코드가 맞고 내 단언이 틀렸다.** 이름을 옮기지
않고(같은 개념을 가리킨다) **승격 «경로»**(import)를 잠그는 쪽으로 고쳤다.

### 증거

```
계약 신규 **27**(순수 · 네트워크 0) · 라이브 측정 1(env `CORE_DESC_EVIDENCE_LIVE=1`)
회귀 **699 files / 9,360 passed / 0 failed / 146 skipped**(기준선 698/9,333/145 대비
     +1 file · +27 tests · +1 skip — **전부 이 WU 산출물로 설명된다**)
typecheck **0** · build exit **0** · 운영 파일 **3**(shared 1 · crawler 2)
🔴 matcher · threshold · MATCHING-3.1 · priceTier · domesticReference · 국내가격 ·
   A/B 가격 · 셀러 UI · IMAGE — **전부 변경 0**
```

### 🔴 다음(CPO 판정 · CTO 가 고르지 않았다)

```
⒜ Evidence 를 **Comparability** 축으로 넘길 것인가(🔴 Identity 와 합치지 않는다)
⒝ **IMAGE** — C19 · C20 · C22 셋이 「text 는 완비인데 DIFFERENT」 분모다
⒞ BRAND alias 확대(🔴 SPRINT-08 HOLD 해제 사안) — 지금은 2/26 이 그 한계다
```

**STOP — `CORE-DESC-EVIDENCE-01` 구현·검증·배포 완료 / 다음 범위 CPO 지정**

---

## 9-AA. 🟢🟢 **`CORE-IMAGE-EVIDENCE-01` — 이미지 Evidence 실현 가능성 = GO**(2026-10-27)

🔴🔴 **image matcher 를 만들지 않았다.** threshold · score · `IMAGE → SAME/DIFFERENT` ·
Comparability · price · priceTier · seller UI · 등록 payload — **전부 변경 0**.
보존한 것은 **대표 이미지 URL 1개** 이고 그 값은 **어떤 판정에도 들어가지 않는다**.

### 🟢 STEP 1 — 공급(운영 `factsFromProductUrl` · 실측)

| 건 | 경로 | imageUrls | 접근 |
|---|---|---:|---|
| 원상품 S4 (Grey Melange) | fixture | 7 | 200 |
| C42 human **SAME** | SHOPIFY_JSON | 6 | 200 |
| C19 DIFFERENT | SHOPIFY_JSON | 6 | 200 |
| C20 DIFFERENT | SHOPIFY_JSON | 8 | 200 |
| C25 DIFFERENT | SHOPIFY_JSON | 5 | 200 |
| **C22** DIFFERENT | **PLAIN_HTML** | 🔴 **0** | — |

🟢 **접근 32/32 (100%)** · 전부 `image/jpeg` · 실패율 **0** · 대표(0번)가 **전건 상품 정면컷**.
🔴 **C22 의 0 은 「페이지에 이미지가 없다」가 아니다** — 페이지에 상품 이미지가 **있고**
(`/shopimages/DONOKIDS/026002000008.jpg` · HTTP 200 · 310KB) **PLAIN_HTML 경로가 수집하지
않는다**(`og:image` 도 0건). 🔴 **고치지 않았다** — 추출기 변경은 이 WU 범위 밖이다.

### 🟢🟢 STEP 2 — 이미지가 **실제로** 차이를 설명한다(CTO 육안 · 🔴 GT 가 아니다)

```
원상품 Grey Melange  회색 + **파란** MAIN STORY MMXVII 프린트
C42  human SAME       **같은 상품**(회색 + 파란 프린트) · 🟢 이미지가 SAME 을 지지한다
C19  DIFFERENT        **보라/크림 가로 줄무늬** · 프린트 없음 ⟹ 한눈에 다른 상품
C20  DIFFERENT        🔴🔴 **네이비 + 노란 프린트**
C25  DIFFERENT        🔴🔴 **네이비 + 노란 프린트**(C20 과 같은 상품)
C22  DIFFERENT        페이지 이미지 = **C19 와 같은 Conker Stripe 줄무늬**
```

🔴🔴🔴 **이 WU 의 가장 중요한 발견 — 텍스트가 «적극적으로» 오해를 유발한다**:
```
「Graystone」은 **회색이 아니라 네이비** 다(C20 · C25 실물 확인).
⟹ COLOR 축이 「Grey Melange」 ↔ 「Graystone」을 글자로 비교하면 **겹쳐 보인다**.
⟹ 🟢 이미지는 그 둘을 **즉시** 가른다(색거리 **156~157**).
🔴 즉 C19/C20/C22 는 「텍스트가 부족한」 사례가 아니라 **「텍스트가 틀리게 비슷한」** 사례다.
```

### 🟢 STEP 3 — 자동화 «가능성» 측정(🔴 도입 결정 아님 · 새 의존성 **0**)

🟢 `sharp@0.34.5` 가 **이미 설치돼 있다**(`packages/image` 의존성) ⟹ 추가 설치 0 으로 실측했다.

| 원상품 대비 | dHash | **dHash(trim)** | aHash(trim) | 색거리 |
|---|---:|---:|---:|---:|
| **C42 (human SAME)** | 26 | 🟢 **3** | 1 | 🟢 **0** |
| C19 DIFFERENT | 14 | **16** | 5 | 33 |
| C20 DIFFERENT | 11 | **17** | 5 | **157** |
| C25 DIFFERENT | 27 | **17** | 5 | **156** |
| C22(페이지) DIFFERENT | 24 | **20** | 5 | 24 |

```
🟢 **trim-dHash 가 깨끗하게 갈린다** — SAME **3** ↔ DIFFERENT **16~20**
🟢 같은 상품 · 다른 판매처 사진  C19 ↔ C22페이지 = trim-dHash **4** · aHash **0**
🟢 같은 색 variant · 다른 판매처 C20 ↔ C25     = trim-dHash **2** · 색거리 **2**
🟢 안정성 0 · 비용 **80ms/장** · 평균 **350KB**
```

🔴🔴 **그런데 전처리가 답을 뒤집는다 — 이것을 먼저 적는다**:
```
**trim 없이** 재면 C42(human SAME)가 **26** 이고 C20(DIFFERENT)이 **11** 이다 ⟹ **역전**.
원인은 판매처마다 **크롭·여백·종횡비** 가 다르기 때문이다
(원상품 1200x1200 ↔ main-story 3333x5000).
⟹ 🔴 「pHash 를 쓰면 된다」가 아니라 **「trim 같은 정규화가 «필수» 다」** 가 측정 결과다.
```

🔴 **dHash 는 회색조** 라 **밝기가 같은 두 색** 은 못 가른다 ⟹ 색거리와 **같이** 써야 한다.
🔴 그리고 이 표본은 **한 상품군(Main Story Bubble Sweatshirt) · SAME쌍 3 · DIFFERENT쌍 4** 다
⟹ 🔴 **임계값을 정하지 않았다**(정할 분모가 아니다).

### 🔴 계약 I1~I6 + 변이

```
I1 IMAGE evidence 가 source 를 잃지 않는다(axis IMAGE · source IMAGE · **대표 1장**)
I2 이미지가 없어도 TITLE/DESCRIPTION 증거 **불변** · 없으면 축 자체가 **없다**(C22 상태)
I3 🟢 추출기에 `fetch`/`http`/`sharp` **0** ⟹ 이미지 접근 실패가 판정에 **닿을 수 없다**
I4 🔴 **이미지 URL 이 완전히 같아도 SAME 이 아니다** · GT 33 전수 verdict/tier **변화 0**
I5 C19 **PRESUMED_SAME** · C20 **PRESUMED_SAME** · C22 **SIMILAR** — 셋 다 **불변**
I6 배선 제거 변이 **5 FAIL** · `IMAGE → SAME` 변이 **1 FAIL** → 바이트 복구
```

🔴 **기존 계약 하나가 FAIL 했고 «의도된 변경» 이라 갱신·강화했다** — `계약 8-c` 가 관측 전용
축을 **개수(4)** 로 세고 있었다(이제 5). 🟢 느슨하게 하지 않고 **구성원 전체를 단언** 하도록
바꿨다 ⟹ 이제 아무 축이나 끼워 넣으면 거기서 잡힌다.

### 증거

```
계약 신규 **19**(I1~I6) · 회귀 **700 files / 9,379 passed / 0 failed / 147 skipped**
(직전 기준선 699/9,360/146 대비 **+1 file · +19 tests · +1 skip** — 전부 이 WU 산출물)
typecheck **0** · build exit **0** · HTTP 33회(read-only) · 운영 파일 **2**
🔴 matcher · threshold · MATCHING-3.1 · priceTier · Comparability · price · UI — **변경 0**
```

### 🔴 STOP 조건 9개 — **하나도 발생하지 않았다**

```
①verdict 변경 0  ②score/threshold 불요  ③shortcut 불요  ④consumer 안 깨짐(optional)
⑤crawler 대규모 변경 불요(단 🟡 C22 는 PLAIN_HTML 수집 보강이 **필요** · 별도 사안)
⑥비용 80ms/350KB — 허용 범위  ⑦판별 **가능** 했다  ⑧false positive 위험은 **전처리**
   에 달려 있다(측정됨 · 임계값 미정)  ⑨price/comparability 변경 0
```

### 🔵 다음(🔴 CTO 가 고르지 않았다 · CPO §16 규칙)

```
GO ⟹ **IMAGE Evidence production integration 설계**
🔴 그 WU 가 반드시 안고 가야 할 측정 결과 셋 —
   ⒜ **정규화(trim)가 없으면 답이 뒤집힌다**
   ⒝ **dHash 단독 금지** — 색거리와 같이 본다
   ⒞ **C22 류(PLAIN_HTML) 공급 보강** 이 없으면 그 경로는 영원히 이미지가 0 이다
🔴 임계값은 **더 큰 분모에서** 정한다 — 이 표본(한 상품군)으로 고정하지 않는다
```

**STOP — `CORE-IMAGE-EVIDENCE-01` 조사 완료 / `IMAGE EVIDENCE = GO` / 다음 범위 CPO 지정**

---

## 9-AB. 🟢🟢 **`CORE-IMAGE-EVIDENCE-02` — 공급 보강 + 정규화 Evidence**(2026-10-27)

🔴🔴 **threshold 를 만들지 않았다.** 저장소 어디에도 「dHash < X → SAME」이 **없다**.
matcher · MATCHING-3.1 · Identity · Comparability · price · priceTier · 추천가 ·
seller UI · AI/embedding — **전부 변경 0**.

### 🟢 A. PLAIN_HTML 이미지 공급 — **C22 가 0 → 1**(운영 경로 실측)

```
원인  htmlPath 가 `productFactsFromListing` 에 **이미지를 한 장도 넘기지 않았다**
해결  `jsonLdProductImages(html)` — 🟢 `description` 과 **같은 JSON-LD 블록** 을 읽는다
      (LD 파서는 **이 파일 하나** · 새 파서 0 · **추가 HTTP 0**)
🔴 `<img>` 태그 ❌  C22 페이지 img **39개** 중 대다수가 **추천상품 썸네일**(`*_represent`)
🔴 `og:image` ❌    C22 에는 **아예 없다**(실측 0건)
🟢 결과  C19 6 · C20 8 · **C22 0 → 1** · C25 5 · C42 6   (운영 `factsFromProductUrl`)
🟢 그 1장이 **C19 와 같은 Conker Stripe** 상품컷이다(CTO 육안 + 정규화 거리 **4**)
```

### 🟢 B. 정규화 — `computeVisualSignature`(`packages/image` · sharp **재사용** · 새 dep 0)

```
orientation(EXIF) → trim → 규격 resize → { rawDHash · normalizedDHash · aHash · color }
🔴 **정규화 전/후를 둘 다** 낸다 — 하나로 합치면 어느 쪽을 보는지 알 수 없다
🔴 digest = `d1:<normalizedDHash>:<r,g,b>` — **binary 를 저장하지 않는다**
🔴 decode 실패는 **던진다**(호출부가 삼킨다 · 0 을 지어내지 않는다)
```

### 🟢 C. control set 재측정 — 01 과 **한 자리도 다르지 않다**

| 원상품 대비 | raw | **normalized** | 색거리 |
|---|---:|---:|---:|
| **C42 human SAME** | 26 | 🟢 **3** | **0** |
| C19 DIFFERENT | 14 | 16 | 33 |
| C20 DIFFERENT | 11 | 17 | **157** |
| C25 DIFFERENT | 27 | 17 | **156** |
| C22 DIFFERENT | 24 | 20 | 24 |

```
🟢 같은 상품·다른 판매처  C19 ↔ C22   raw 18 → **norm 4**
🟢 같은 color variant     C20 ↔ C25   raw 32 → **norm 2**
🟢 정규화 후 SAME **3** < DIFFERENT 최소 **16** ⟹ **분리된다**
🔴🔴 raw 로 재면 C42(SAME) **26** > C20(DIFFERENT) **11** — **여전히 역전한다**
   ⟹ 정규화는 선택이 아니라 **전제** 다
실패 **0/6** · 평균 **350KB** · 🔴 **822 ms/장**(디코드 4패스 — 01 의 80ms 는 1패스였다)
```

🔴 **표본은 한 상품군이다**(SAME쌍 1 · DIFFERENT쌍 4) ⟹ **threshold 를 정하지 않았다.**

### 🔴 계약 I7~I12 + 변이 M7~M10

```
I7  원본 URL 보존 · 대표는 **칸으로** 표시 · digest 는 짧은 문자열(binary 0)
I8  normalized representation 생성   I9  종횡비 달라도 정규화가 **차이를 줄인다**
I10 trim 전/후 분리 · 규격 상수 하나  I11 decode/정규화 실패가 facts 를 안 깨뜨린다
I12 GT 33 verdict·tier **불변** · 🔴 **모든 상품에 같은 digest 를 줘도 SAME 이 아니다**
M7 공급 배선 제거 **1 FAIL** · M8 정규화 제거 **2 FAIL** ·
M9 IMAGE→SAME **3 FAIL** · M10 IMAGE→DIFFERENT **2 FAIL** → 전부 바이트 복구
```

🔴 **기존 계약 하나가 FAIL 했고 «의도된 변경» 이라 갱신·강화했다** — 01 의 `I1-a` 가
`{value, source}` 만 단언하고 있었다(이제 `representative` 까지). 🔴 **단일 파일
실행으로는 안 보였고 전체 회귀가 잡았다** — 그래서 전체 회귀를 생략하지 않는다.

### 🔴 구조 변경 둘(숨기지 않는다)

```
① `apps/admin/vitest.config.ts` 에 **packages/image** 추가 — 그 패키지엔 러너가 없었고
   🔴 **sharp 가 거기에만 설치돼 있어** apps/admin 에서 import 하면 죽는다(실측).
   🟢 config 주석의 기존 원칙(「러너를 또 만들지 않는다」) 그대로 따랐다
② `packages/image` 에 **vitest devDependency** 추가 — crawler·shared·pricing·listing
   **넷 다 이미 그렇게 돼 있다**(이 패키지만 테스트가 없어서 빠져 있었다).
   🔴 AI/embedding 의존성이 **아니다** · lockfile 변경 **4줄**
```

### 증거

```
회귀 **702 files / 9,406 passed / 0 failed / 148 skipped**
(직전 700/9,379/147 대비 **+2 files · +27 tests · +1 skip** — 전부 이 WU 산출물)
typecheck admin **0** · image **0** · build exit **0** · 운영 파일 **4** + 신규 **1**
```

### 🔵 다음(🔴 CTO 가 고르지 않았다)

```
이제 처음으로 「어느 정도의 차이를 SAME/DIFFERENT Evidence 로 볼 것인가」를 검토할 수 있다.
🔴 그때 반드시 안고 가야 할 것 셋 —
   ⒜ **정규화 없이는 순서가 뒤집힌다**(raw 에서 재현됨)
   ⒝ **dHash 단독 금지** — 색을 같이 본다(Grey Melange ↔ Graystone 색거리 157)
   ⒞ **표본이 한 상품군** 이다 — threshold 는 더 큰 분모에서 정한다
🔴 822 ms/장 · 350KB 는 **후보마다 이미지를 받는 설계의 비용** 이다(현재 운영 배선 0)
```

**STOP — `CORE-IMAGE-EVIDENCE-02` 완료 / `IMAGE NORMALIZED EVIDENCE = READY` / 다음은 CPO**

---

## 9-AC. 🟢🟢 **`CORE-FINAL-VISUAL-01` — TEST/QA X-Ray 화면 + 운영 UI 격리**(2026-10-27)

🔴🔴🔴 **운영 파일 변경 «0» 이다.** 이번 WU 의 `git status` 는 **전부 신규 파일** 이었다 —
matcher · MATCHING-3.1 · Identity · Comparability · 국내 참고가격 · 해외 최저 소싱가 ·
MI · 권장 판매가격 · 등록 payload **한 줄도 건드리지 않았다**.

### 🟢 핵심 — **기존 판단을 다시 만들지 않는다**(CPO §2 · §7 · §8)

```
URL        → 기존 `factsFromProductUrl`(운영 경로 그대로)  → 기존 evidence → **설명만**
snapshotId → 기존 `computeMarketIntelligence`(운영 GET 과 **같은 함수**) → **상태만 분류**
⟹ 이 WU 가 «계산» 하는 Identity · 가격 · MI · 권장가가 **하나도 없다**.
```

### 🟢 화면 둘

```
🔵 TEST/QA  `/qa/evidence`  + `POST /api/qa/evidence`(requireUser 그대로)
   ① 기존 판단 결과 — READY / LIMITED / HOLD + **막힌 이유**
   ② 원본(URL · TITLE · DESCRIPTION)   ③ 상품명 구조(BRAND·SEASON·FORM·NAME·CODE·SLEEVE)
   ④ 한/영 의미 분석 · 동의어 묶음      ⑤ 축 10개 Evidence(+ **source** · **recovered**)
   ⑥ IMAGE(개수 · 대표 · 정규화 · digest)  ⑦ **이 화면의 한계**
🔴 운영 화면  내부 Evidence **0** — 격리 계약이 `app/**.tsx` 전수(qa 제외)를 훑어 잠근다
```

### 🔴🔴 가장 중요한 설계 — **동의어가 «차이» 를 지우지 않는다**

```
🟢 같게 읽는다   T-shirt · T shirt · Tee · Tee Shirt · 티셔츠   (기존 어휘 owner 그대로)
🔴 갈라서 읽는다 Long Sleeve ≠ Short Sleeve · T-shirt ≠ Sweatshirt · Top ≠ SHIRT
🔴🔴 **소매 길이를 보는 판정 축은 이 저장소에 «없다»**(WU-124 확정) ⟹ 화면은 그것을
   **관측값** 으로 적고 **「판정 축 아님」을 같이 적는다**. S1-5·S1-6(긴팔↔반팔 DIFFERENT)이
   왜 텍스트로 안 갈리는지를 CEO 가 화면에서 바로 본다.
🔴 그리고 **셔츠↔티셔츠를 같게 읽는 기존 정책** 도 화면이 숨기지 않고 적는다.
```

### 🔴 HOLD 는 «이유» 없이 만들지 않는다 (CPO §9 · §12)

```
READY    전 단계가 기존 값을 냈다
LIMITED  PRESUMED_SAME 등 **기존 정책상 제한된 상태**
HOLD     기존 파이프라인이 값을 내지 못했다 — 🔴 **그 사유를 반드시 적는다**
⟹ CASE A(사람도 못 함 · 수정 안 함) ↔ CASE B(사람은 함 · 개선 대상)를 **가를 수 있다**
```

### 증거 — 계약 **28**(L1~L10 + 격리 3 + READY/HOLD 5 + 마운트 DOM 2)

```
L1 synonym 표시 🟢   L2 한/영 분석 🟢   L3 T-shirt/Sweatshirt/Top 과동일화 금지 🟢
L4 긴팔/반팔 구분 🟢(원문이 안 말하면 **null** — 지어내지 않는다)
L5 TITLE/DESCRIPTION 출처 유지 🟢 + **recovered 품번 구분** 🟢
L6 기존 DESCRIPTION 추출 불변 🟢   L7 IMAGE 표시 🟢
L8 설명기 ↔ matcher **양방향 import 0** · GT 33 verdict/tier **불변** 🟢
L9 C19·C20·C22·C50 SAME 아님 🟢    L10 C06·C27·C42 + 기준선 불변 🟢
격리 운영 `.tsx` 전수에서 QA 모듈·내부 어휘 **0**  ·  QA 화면에서는 **보인다**(삭제 아님)
🟢 마운트 DOM 2건 — 소스 문자열이 아니라 **실제 렌더** 로 확인(헌장 §5)
회귀 **703 files / 9,434 passed / 0 failed / 148 skipped**(직전 702/9,406/148 대비
**+1 file · +28 tests**) · typecheck **0** · build **0**(`/qa/evidence` · `/api/qa/evidence` 생성 확인)
```

🔴 **내 단언이 또 한 번 틀렸고 적는다** — 격리 금지어에 `provenance` 를 넣었더니
`AIContentPanel.tsx` 가 FAIL 했다. 그 파일의 `ProvenanceBadge` 는 **이 Sprint 이전부터
있던 「AI 콘텐츠 출처」 배지** 이고 Evidence provenance 와 **다른 개념** 이다 ⟹ 🟢 코드가
맞고 단언이 틀렸다. 금지어를 **이 Sprint 의 식별자** 로 좁혔다(느슨하게가 아니라 정확하게).

### 🔵🔵 CEO Action — 배포된 TEST 화면에서 실제 상품 확인

```
https://ttaejyo.vercel.app/qa/evidence   (로그인 필요)
① 상품 URL 을 넣는다 → 시스템이 **무엇을 읽었는지** 를 본다
② 스냅샷 ID 를 넣으면 **기존 판단**(Identity · 국내가 · 해외가 · MI · 권장가)과
   READY/LIMITED/HOLD + **막힌 이유** 가 같이 나온다
🔴 확인할 것 — 상품명/상세정보/브랜드/품번을 제대로 읽었는가 · 한글↔영문이 맞는가 ·
   긴팔↔반팔이 유지되는가 · 색상/소재/형태 · 이미지 · **최종 판단이 실제 상품과 맞는가**
🔴 문제를 찾으면 **그 사례 하나만** 알려 주시면 됩니다 — 전체 재설계를 하지 않습니다
```

🔴 **Risk / 아직 검증 못 한 것** — ⒜ 🔴 **실제 따져 화면은 CTO 가 볼 수 없다**(로그인 뒤) ⟹
화면 축은 **마운트 DOM** 이고 「Production UI PASS」로 적지 않는다 ⒝ snapshotId 경로는
**service-role/DB 가 필요** 해 CTO 로컬에서 실행하지 못했다(코드 경로는 운영 GET 과 같은
함수다) ⒞ 한글 형태 어휘는 **관측된 것만** 담았다 — 없는 말은 대응되지 않고 그것이 정상이다.

**STOP — `CORE-FINAL-VISUAL-01` 완료 / `EXISTING JUDGMENT = REUSED` · `MI VISUAL VALIDATION = READY`**

---

## 9-AD. 🔴🔴 **DISCOVERY CORE — 전략 LOCK 고정 · `HOLD`(blocker = B)**(2026-10-27)

🔵🔵🔵 **전략은 이제 `docs/DISCOVERY-STRATEGY-LOCK.md` 에 있다.**
🔴 Discovery 관련 작업을 시작하는 **모든 새 세션/페이지는 그 문서를 먼저** 읽는다.
🔴 §0 이 회전해도 **그 파일은 남는다** — 이번에 전략을 잃어버린 원인이 그것이었다.

### 최종 제품 흐름(변경 금지)

```
상품 URL → Query Planner → **자동 Search** → Candidate URLs → Crawl → Evidence
→ Identity → 국내 참고가격 → 해외 최저 소싱가 → MI → 판매판단 → 등록
🔴 사용자는 Discovery 과정에 **개입하지 않는다**. 북마크릿은 **임시 수단** 이지 최종 구조가 아니다.
```

### 🔴 STEP 1~2 결과 — 막힌 칸은 **하나** 다

| 칸 | 상태 | 위치 |
|---|---|---|
| A Query Planner | 🟢 **동작**(순수 · HTTP 0) | `discovery-core/query-planner.ts` |
| **B Search Execution** | 🔴🔴 **없다 — BLOCKER** | 서버측 실행자 **0건**(전수 grep) |
| C Candidate URL | 🟢 | `url-candidate-pool.ts` |
| D~I Crawl · Evidence · Identity · 국내가 · 해외가 · MI | 🟢 | 기존 pipeline |

🔴 **실행수단 전수 검토(실측)** — 유료 API **미도입** · Gemini **flag OFF**(402 실측) ·
DuckDuckGo 서버 파싱 **403**(Origin 헤더 · 실측) · 소매처 직접은 **Registry 상한**(WU-007 증분 0/6) ·
북마크릿은 **최종 구조 아님**. ⟹ 🔴 **비용 0 으로 서비스가 스스로 검색할 수단이 없다.**

🔴 **「CTO 의 WebSearch 로 됐다」를 근거로 쓰지 않는다** — 그것은 개발자 도구이고
배포된 서비스의 capability 가 아니다(과거 `cto-websearch` 표기 주의).

### 🟢 이번에 «한» 것(STEP 3 은 조건 불성립이라 하지 않았다)

```
🟢 QA X-Ray 에 **Discovery 단계** 추가 — 생성된 검색어 목록 + **실행자 부재(BLOCKED)** 를 적는다
   🔴 `buildDiscoveryQuerySet` 은 **순수 함수** 다 ⟹ 이 배선이 검색을 **실행하지 않는다**
   🟢 계약이 그 사실을 잠근다 — 실행자가 생기면 그 계약이 FAIL 하고 **그것이 열렸다는 증거** 다
🔴 Registry 확대 0 · Adapter 0 · Gemini 0 · 유료 API 0 · Identity/MI/가격 변경 0
```

### 🔴 전략을 잃어버린 지점(재발 방지)

```
CONFIRMED = C + D (부분 E)
  C 채택 전략 둘이 **실행 불가** 라 실제로 도는 등록부 경로로 모든 WU 가 수렴했다
  D 이전 측정이 **등록부를 분모** 로 삼았고 그것이 다음 WU 의 출발점이 됐다
  E START-HERE §0 에 **Discovery 전략 줄이 없었다**
🟢 ⟹ `DISCOVERY-STRATEGY-LOCK.md` 를 만들어 §0 과 **분리해** 고정했다
```

### 증거

```
회귀 **703 files / 9,435 passed / 0 failed / 148 skipped**(직전 703/9,434 대비 **+1 test**)
typecheck **0** · build **0** · 운영 변경 = QA 경로 **3 파일**(운영 셀러 화면 **0**)
```

**STOP — `DISCOVERY CORE = HOLD` · blocker **B(Search Execution)** / 다음은 Search Provider 결정**
